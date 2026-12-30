import { createContext, useContext } from 'react';

import type { ProPlanOffer } from '@/lib/purchases';
import type { CheckoutCounter } from '@/lib/usage-counts';

/** Optional, closed counters only. Never pass native replies to an observer. */
export type PlayDiagnostic = (...keys: Extract<CheckoutCounter, `play_${string}`>[]) => void;

export type SuperwallBillingStatus = 'unknown' | 'inactive' | 'active';
export type SuperwallPaywallStatus = 'idle' | 'presented' | 'dismissed' | 'skipped' | 'error';

export type { ProPlanOffer };

/**
 * What the store said about one purchase attempt.
 *
 * `unconfirmed` is deliberately separate from `failed`: the transaction
 * completed but the entitlement has not been verified yet, so the screen must
 * not claim Pro and must not claim nothing was charged either.
 */
export type ProPurchaseOutcome =
  | 'purchased'
  | 'unconfirmed'
  | 'cancelled'
  | 'pending'
  | 'failed'
  | 'unavailable';

export interface WafraBillingValue {
  available: boolean;
  configured: boolean;
  /** Distinguish a missing Play bridge from normal asynchronous startup. */
  storeQueryUnavailable?: boolean;
  configurationError: string | null;
  subscriptionStatus: SuperwallBillingStatus;
  paywallStatus: SuperwallPaywallStatus;
  onboardingFlowStatus: SuperwallPaywallStatus;
  /** Storefront-formatted prices for the Pro plans, in Wafra's own screen. */
  fetchProOffers: (report?: PlayDiagnostic) => Promise<ProPlanOffer[]>;
  /** Pass the exact offer rendered by the calling screen, even if another
   * screen has since refreshed the same product ID at a different price. */
  purchasePro: (productId: string, displayed: ProPlanOffer) => Promise<ProPurchaseOutcome>;
  /** Remote campaign surface. Kept for campaigns; /pro does not present it. */
  presentProPaywall: (params?: Record<string, unknown>) => Promise<void>;
  presentOnboardingFlow: () => Promise<void>;
  restorePro: (report?: PlayDiagnostic) => Promise<boolean | null>;
  refresh: () => Promise<void>;
  /**
   * Present while the storefront is waiting to be configured (an onboarded
   * launch configures it after Home has settled): a screen that needs
   * checkout now asks for it at once.
   */
  configureNow?: () => void;
}

export const unavailableBilling: WafraBillingValue = {
  available: false,
  configured: false,
  configurationError: null,
  subscriptionStatus: 'unknown',
  paywallStatus: 'idle',
  onboardingFlowStatus: 'idle',
  fetchProOffers: async () => [],
  purchasePro: async () => 'unavailable',
  presentProPaywall: async () => {},
  presentOnboardingFlow: async () => {},
  restorePro: async () => null,
  refresh: async () => {},
};

export const WafraBillingContext = createContext<WafraBillingValue>(unavailableBilling);

export function useWafraBilling(): WafraBillingValue {
  return useContext(WafraBillingContext);
}
