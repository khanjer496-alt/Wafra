import { requireOptionalNativeModule } from 'expo-modules-core';

import { PRO_ENTITLEMENT_PRODUCT_IDS, proProductIdsForPlatform, PRO_SKUS, type ProPlan, type ProPlanOffer } from '@/lib/purchases';
import { renewalGraceMs } from '@/lib/renewal-grace';
import type { ProConfirmation } from '@/lib/types';

export interface AndroidPlaySubscriptionSnapshot {
  status: 'active' | 'inactive' | 'unknown';
  activeProductIds: string[];
  pendingProductIds: string[];
  responseCode: number | null;
  needsAcknowledgement?: boolean;
}

interface PlayBillingModule {
  querySubscriptions(): Promise<unknown>;
  acknowledgeSubscriptions?(): Promise<unknown>;
  queryProPrices?(): Promise<unknown>;
  purchaseQuotedPro?(fields: Record<string, string>): Promise<unknown>;
}

const proProducts = new Set(PRO_ENTITLEMENT_PRODUCT_IDS);
let native: PlayBillingModule | null = null;
try {
  native = requireOptionalNativeModule<PlayBillingModule>('WafraPlayBilling');
} catch {
  // An older binary or a non-Android runtime has no fresh query seam.
}

export function isAndroidPlayBillingAvailable(): boolean {
  return typeof native?.querySubscriptions === 'function';
}

export function isAndroidPlayBillingAcknowledgementAvailable(): boolean {
  return typeof native?.acknowledgeSubscriptions === 'function';
}

export function isAndroidPlayCatalogAvailable(): boolean {
  return typeof native?.queryProPrices === 'function' && typeof native.purchaseQuotedPro === 'function';
}

export interface AndroidPlayQuote {
  offer: ProPlanOffer;
  purchase: () => Promise<'purchased' | 'cancelled' | 'pending' | 'failed' | 'unavailable'>;
}

/** Play did not answer a price read. Only Play's own response code is kept. */
export interface AndroidPlayPriceFailure { responseCode: number }

const PLAY_FAILURE_CODES = [-3, -2, -1, 1, 2, 3, 4, 5, 6, 7, 8, 12];
/** Failures that say Play could not be reached, rather than what it decided. */
const PLAY_CONNECTION_CODES = new Set([-3, -1, 2, 6, 12]);
export const isPlayConnectionFailure = (code: number | null): boolean =>
  code !== null && PLAY_CONNECTION_CODES.has(code);

/** PlayCatalog enforces the exact base plan, no promotions and the renewal
 * period in native code. Keep the original micros for revalidation on tap.
 * Only the displayed offer leaves the provider, never the purchase callback.
 * A failed read returns its code, or null when there is none (older binaries). */
export async function queryAndroidPlayQuotes(): Promise<AndroidPlayQuote[] | AndroidPlayPriceFailure | null> {
  const bridge = native;
  if (!bridge?.queryProPrices || !bridge.purchaseQuotedPro) return null;
  const rows = await bridge.queryProPrices();
  if (rows && typeof rows === 'object' && !Array.isArray(rows)) {
    const { responseCode } = rows as Record<string, unknown>;
    return typeof responseCode === 'number' && PLAY_FAILURE_CODES.includes(responseCode) ? { responseCode } : null;
  }
  const ids = proProductIdsForPlatform('android');
  if (!Array.isArray(rows) || rows.length > ids.length) return null;
  const quotes: AndroidPlayQuote[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') return null;
    const { productId, priceString, currencyCode, priceMicros } = row;
    if (typeof productId !== 'string' || !ids.includes(productId) ||
        quotes.some(quote => quote.offer.productId === productId) ||
        typeof priceString !== 'string' || !priceString.trim() ||
        typeof currencyCode !== 'string' || !/^[A-Z]{3}$/.test(currencyCode) ||
        typeof priceMicros !== 'string' || !/^[1-9]\d*$/.test(priceMicros) ||
        !Number.isSafeInteger(Number(priceMicros))) return null;
    const plan = (Object.keys(PRO_SKUS) as ProPlan[]).find(key => PRO_SKUS[key] === productId.split(':')[0]);
    if (!plan) return null;
    quotes.push({
      offer: { plan, productId, priceString, currencyCode, price: Number(priceMicros) / 1_000_000 },
      async purchase() {
        const result = await bridge.purchaseQuotedPro!({ productId, priceString, currencyCode, priceMicros });
        return result === 'purchased' || result === 'cancelled' || result === 'pending' || result === 'unavailable'
          ? result : 'failed';
      },
    });
  }
  return quotes;
}

function unknown(): AndroidPlaySubscriptionSnapshot {
  return { status: 'unknown', activeProductIds: [], pendingProductIds: [], responseCode: null };
}

function productIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > PRO_ENTITLEMENT_PRODUCT_IDS.length ||
      !value.every((item): item is string => typeof item === 'string' && proProducts.has(item))) return null;
  return [...new Set(value)];
}

/** A successful empty Play response revokes access; errors never mean empty. */
export async function queryAndroidPlaySubscriptions(): Promise<AndroidPlaySubscriptionSnapshot> {
  if (!native || !isAndroidPlayBillingAvailable()) return unknown();
  try {
    const result = await native.querySubscriptions();
    if (!result || typeof result !== 'object') return unknown();
    const value = result as Record<string, unknown>;
    // Only a native failed query carries a retry hint. Discard any attached
    // purchase data, IDs and messages. Malformed success replies stay unknown.
    if (value.status === 'unknown' && typeof value.responseCode === 'number' &&
        PLAY_FAILURE_CODES.includes(value.responseCode)) {
      return { ...unknown(), responseCode: value.responseCode };
    }
    if (value.responseCode !== 0 || (value.status !== 'active' && value.status !== 'inactive')) return unknown();
    const activeProductIds = productIds(value.activeProductIds);
    const pendingProductIds = productIds(value.pendingProductIds);
    if (!activeProductIds || !pendingProductIds ||
        (value.status === 'active') !== (activeProductIds.length > 0)) return unknown();
    return { status: value.status, activeProductIds, pendingProductIds, responseCode: 0,
      ...(typeof value.needsAcknowledgement === 'boolean' ? { needsAcknowledgement: value.needsAcknowledgement } : {}),
    };
  } catch {
    return unknown();
  }
}

/**
 * What an "active" answer from Play says about the capture window: which plan,
 * and when Play said so. Someone switching plans can briefly hold two; the one
 * with the longer grace counts, whatever order Play lists them in.
 */
export function androidPlayConfirmation(
  snapshot: AndroidPlaySubscriptionSnapshot,
  nowMs: number = Date.now(),
): ProConfirmation | undefined {
  if (snapshot.status !== 'active') return undefined;
  const held = PRO_ENTITLEMENT_PRODUCT_IDS.filter((id) => snapshot.activeProductIds.includes(id));
  if (held.length === 0) return undefined;
  const productId = held.reduce((best, id) => (renewalGraceMs(id) > renewalGraceMs(best) ? id : best));
  return { productId, confirmedAt: nowMs };
}

const CONFIRMATION_FRESH_MS = 60 * 60 * 1000;

/**
 * Whether Play's answer is worth saving. Wafra asks Play on every return, and
 * each saved answer rewrites the ledger file, so an answer from the last hour
 * stands unless the plan changed. A missing or broken stamp, or one from the
 * future (the clock was moved back), is replaced.
 */
export function playConfirmationDue(
  saved: { proProductId?: string; proConfirmedAt?: number },
  next: ProConfirmation,
): boolean {
  const ageMs = next.confirmedAt - (saved.proConfirmedAt ?? Number.NaN);
  return saved.proProductId !== next.productId || !(ageMs >= 0 && ageMs < CONFIRMATION_FRESH_MS);
}

const acknowledgementRecoveries = new Map<object, Promise<void>>();
const defaultRecoverySession = {};

/** Call only after locally granting and durably saving Pro. Never blocks checkout UI.
 * Each bounded attempt creates a fresh native query (including after an SDK ACK
 * race). Already acknowledged and pending purchases are no-ops in native code.
 */
export function recoverAndroidPlayAcknowledgements(isStillEntitled: () => boolean, session: object = defaultRecoverySession): Promise<void> {
  if (!native?.acknowledgeSubscriptions) return Promise.resolve();
  const existing = acknowledgementRecoveries.get(session);
  if (existing) return existing;
  const recover = async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (!isStillEntitled()) return;
      try {
        const result = await native!.acknowledgeSubscriptions!();
        if (result && typeof result === 'object') {
          const value = result as Record<string, unknown>;
          if (value.responseCode === 0 && (value.status === 'active' || value.status === 'inactive') &&
              productIds(value.activeProductIds) && productIds(value.pendingProductIds)) return;
        }
      } catch {
        // Native failures are retryable, never an entitlement revocation or UI error.
      }
      if (attempt < 2) await new Promise<void>(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
    }
  };
  const recovery = recover().finally(() => { acknowledgementRecoveries.delete(session); });
  acknowledgementRecoveries.set(session, recovery);
  return recovery;
}
