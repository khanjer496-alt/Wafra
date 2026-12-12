/**
 * Store-entitlement helpers for Wafra Pro.
 *
 * Superwall owns the storefront purchase/restore flow and subscription status.
 * This module deliberately stays free of the runtime Superwall bridge so its
 * entitlement arithmetic can be tested without loading a native module.
 */
import { Platform } from 'react-native';
import type { CustomerInfo, SubscriptionStatus } from 'expo-superwall';

import {
  publishIosCaptureStatusRefresh,
  setIosStoreCaptureEntitlementLease,
} from '@/lib/capture';
import { ENTITLEMENT_ID, PRO_ENTITLEMENT_PRODUCT_IDS, PRO_SKUS } from '@/lib/purchases';

/**
 * A verified store answer mirrored into the app and the iOS App Intent gate.
 * `null` from `entitlementSnapshot` means the store answer is still unknown;
 * callers must preserve their cached value rather than interpreting it as free.
 */
export interface EntitlementSnapshot {
  active: boolean;
  requestDateMs: number;
  /**
   * Deadline for the out-of-process iOS capture gate: the storefront deadline,
   * plus STORE_CAPTURE_RENEWAL_GRACE_MS while the plan is set to renew in good
   * standing. Purchased Wafra Pro is not lifetime.
   */
  expirationDateMs: number | null;
}

/**
 * If Superwall has confirmed Pro but transaction detail has not arrived yet,
 * grant the out-of-process iOS capture extension only a bounded lease. A later
 * customer-info update replaces it with the exact storefront expiration.
 */
export const STORE_CAPTURE_FALLBACK_LEASE_MS = 25 * 60 * 60 * 1000;

/**
 * The storefront expiration of an auto-renewing plan is the end of the current
 * period. Apple renews in the background, but Wafra only learns that the next
 * time it runs, so a capture lease ending exactly there switched iPhone capture
 * off at every renewal until the app was opened, and every message in between
 * was refused. A plan set to renew with no billing problem keeps capture for
 * this long past the period end; the next launch or foreground replaces the
 * lease with the renewed deadline, or clears it on a confirmed inactive answer.
 * A cancelled plan (willRenew false) or one in billing retry gets no grace.
 * So a subscriber keeps capture as long as Wafra is opened at least once in
 * the grace after each renewal; a message refused after that is not kept.
 */
export const STORE_CAPTURE_RENEWAL_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The same grace for the weekly plan: one whole period.
 *
 * It used to be two days, so that a subscriber who turned renewal off after
 * the lease was written could not keep iPhone capture for a second, unpaid
 * week. But the phone only learns of a renewal when Wafra is opened, so two
 * days meant a paying weekly subscriber lost capture, and every message that
 * arrived meanwhile, unless they opened Wafra within two days of each weekly
 * renewal. Seven days asks for one opening per paid week. What the longer
 * grace can cost is bounded: a plan cancelled after the lease was written, on a
 * phone where Wafra is then not opened, captures for at most one more week, and
 * the next opening ends it (a confirmed inactive answer clears the lease).
 */
export const STORE_CAPTURE_WEEKLY_RENEWAL_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The grace for the yearly plan: thirty days.
 *
 * A yearly plan renews once a year, so seven days asked the subscriber to open
 * Wafra in one particular week of the year or lose capture, and every message
 * meanwhile, until they next did. Someone who looks at Wafra once or twice a
 * month would be caught by it. Thirty days asks for one opening in the month
 * after the renewal. The cost is bounded the same way as for the weekly plan:
 * a plan cancelled after the lease was written, on a phone where Wafra is then
 * never opened, captures for at most thirty more days, and the next opening
 * ends it.
 */
export const STORE_CAPTURE_YEARLY_RENEWAL_GRACE_MS = 30 * 24 * 60 * 60 * 1000;

function renewalGraceMs(productId: string): number {
  if (productId === PRO_SKUS.weekly) return STORE_CAPTURE_WEEKLY_RENEWAL_GRACE_MS;
  if (productId === PRO_SKUS.yearly) return STORE_CAPTURE_YEARLY_RENEWAL_GRACE_MS;
  return STORE_CAPTURE_RENEWAL_GRACE_MS;
}

const PRO_PRODUCT_IDS = new Set<string>(PRO_ENTITLEMENT_PRODUCT_IDS);

function futureExpirationMs(info: CustomerInfo | null, nowMs: number): number | null {
  if (!info) return null;
  let latest: number | null = null;
  for (const subscription of info.subscriptions) {
    if (!PRO_PRODUCT_IDS.has(subscription.productId) || !subscription.isActive || subscription.isRevoked) {
      continue;
    }
    if (!subscription.expirationDate) continue;
    const expiration = Date.parse(subscription.expirationDate);
    if (!Number.isFinite(expiration) || expiration <= nowMs) continue;
    const renews = subscription.willRenew === true && subscription.isInBillingRetryPeriod !== true;
    const candidate = renews ? expiration + renewalGraceMs(subscription.productId) : expiration;
    latest = latest === null ? candidate : Math.max(latest, candidate);
  }
  return latest;
}

/**
 * Convert Superwall's three-state subscription model into Wafra's conservative
 * local entitlement snapshot. UNKNOWN intentionally returns null: offline or
 * unresolved store state is not proof that a paying customer stopped paying.
 */
export function entitlementSnapshot(
  status: SubscriptionStatus,
  customerInfo: CustomerInfo | null,
  verifiedAtMs: number = Date.now(),
): EntitlementSnapshot | null {
  if (!Number.isFinite(verifiedAtMs) || verifiedAtMs < 0) return null;
  if (status.status === 'UNKNOWN') return null;

  const active =
    status.status === 'ACTIVE' &&
    status.entitlements.some((entitlement) => entitlement.id === ENTITLEMENT_ID);

  if (!active) {
    return { active: false, requestDateMs: verifiedAtMs, expirationDateMs: null };
  }

  const exactExpiration = futureExpirationMs(customerInfo, verifiedAtMs);
  return {
    active: true,
    requestDateMs: verifiedAtMs,
    expirationDateMs: exactExpiration ?? verifiedAtMs + STORE_CAPTURE_FALLBACK_LEASE_MS,
  };
}

/** Mirror a confirmed store answer into the out-of-process iOS App Intent gate. */
export async function syncStoreCaptureEntitlement(
  snapshot: EntitlementSnapshot,
): Promise<boolean> {
  if (Platform.OS !== 'ios') return true;
  const applied = await setIosStoreCaptureEntitlementLease(
    snapshot.active ? snapshot.expirationDateMs : null,
    false,
    snapshot.requestDateMs,
  );
  if (applied) publishIosCaptureStatusRefresh();
  return applied;
}

/** Store-owned page where the current customer can manage or cancel renewal. */
export async function subscriptionManagementUrl(): Promise<string | null> {
  if (Platform.OS === 'ios') return 'https://apps.apple.com/account/subscriptions';
  if (Platform.OS === 'android') return 'https://play.google.com/store/account/subscriptions';
  return null;
}
