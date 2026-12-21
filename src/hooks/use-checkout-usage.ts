import { useCallback, useEffect, useMemo, useRef } from 'react';
import { AppState, Platform } from 'react-native';

import type { ProPlanOffer, WafraBillingValue } from '@/components/superwall-billing-context';
import { productActivityAllowed, reportCheckoutStep } from '@/lib/product-activity';
import { isProActive, PRO_SKUS } from '@/lib/purchases';
import { useStoreSelector } from '@/lib/store';
import { usageCountsAllowed, usageDay, type CheckoutCounter } from '@/lib/usage-counts';

type Surface = 'paywall_onboarding' | 'paywall_screen' | 'paywall_sheet';
type Count = (...keys: CheckoutCounter[]) => void;

/** A customer can leave to sign in to Play or reconnect. Only refresh a
 * missing catalog on return, never a purchase, restore or working offer. */
export function usePlayPriceRefresh(needed: boolean, load: () => Promise<unknown>) {
  useEffect(() => {
    if (!needed || Platform.OS !== 'android') return;
    let away = AppState.currentState === 'background';
    const listener = AppState.addEventListener('change', next => {
      if (next === 'background') away = true;
      if (next !== 'active' || !away) return;
      away = false;
      void load();
    });
    return () => listener.remove();
  }, [needed, load]);
}

/** Observe only calls that pass the UI's action latch. Never send an SDK
 * object or change a return value, rejected promise or entitlement. */
export function observeCheckout(source: WafraBillingValue, count: Count): WafraBillingValue {
  return {
    ...source,
    fetchProOffers: () => source.fetchProOffers(count),
    async purchasePro(productId, displayed) {
      const sku = productId.split(':')[0];
      if (sku === PRO_SKUS.yearly) count('checkout_yearly');
      if (sku === PRO_SKUS.weekly) count('checkout_weekly');
      try {
        const outcome = await source.purchasePro(productId, displayed);
        count(`checkout_${outcome}`);
        return outcome;
      } catch (error) {
        count('checkout_failed');
        throw error;
      }
    },
    async restorePro() {
      count('restore_started');
      try {
        const active = await source.restorePro(count);
        count(active === null ? 'restore_failed' : active ? 'restore_active' : 'restore_empty');
        return active;
      } catch (error) {
        count('restore_failed');
        throw error;
      }
    },
  };
}

export function useCheckoutUsage(source: WafraBillingValue, surface: Surface, visible: boolean) {
  const { record, allowed, activity, afterTrial } = useStoreSelector(({ state, recordUsageCounts }) => ({
    record: recordUsageCounts, allowed: usageCountsAllowed(state),
    activity: productActivityAllowed(state),
    afterTrial: state.trialStartTs > 0 && !isProActive(state),
  }));
  // Changing consent must not cause another offer fetch. The reducer checks
  // current consent too, including when a native sheet returns much later.
  const current = useRef(false);
  current.current = allowed;
  const count = useCallback<Count>((...keys) => {
    try {
      for (const key of keys) if (key !== surface) reportCheckoutStep(key);
      if (current.current) record({ day: usageDay(Date.now()), events: [],
        activity: Object.fromEntries(keys.map((key) => [key, 1])) });
    } catch { /* Counting must not interrupt checkout or restore. */ }
  }, [record, surface]);
  // A cold visit may show Pro before the SDK has started. Report only a
  // currently visible surface once the opted-in runtime is available.
  const activityViewed = useRef(false);
  useEffect(() => {
    if (!visible) activityViewed.current = false;
    if (visible && activity && source.configured && !activityViewed.current) {
      activityViewed.current = true;
      reportCheckoutStep(surface);
    }
  }, [activity, source.configured, surface, visible]);
  const viewed = useRef(false);
  const unavailable = useRef(false);
  useEffect(() => {
    if (!visible) return;
    if (!viewed.current) {
      viewed.current = true;
      if (afterTrial) count(surface, 'paywall_after_trial');
      else count(surface);
    }
    if (!unavailable.current && (!source.available || source.configurationError || source.storeQueryUnavailable)) {
      unavailable.current = true;
      count('billing_unavailable');
    }
  }, [visible, surface, afterTrial, count, source.available, source.configurationError, source.storeQueryUnavailable]);
  const prices = useCallback((offers: ProPlanOffer[]) => {
    if (!visible) return;
    const weekly = offers.some((o) => o.plan === 'weekly');
    const yearly = offers.some((o) => o.plan === 'yearly');
    count(weekly && yearly ? 'prices_both' : weekly ? 'prices_weekly_only' : yearly ? 'prices_yearly_only' : 'prices_missing');
  }, [count, visible]);
  // Keep the observer that started an action through its result. A success
  // may itself hide the paywall before the purchase promise settles.
  const billing = useMemo(() => (allowed || activity) && visible ? observeCheckout(source, count) : source,
    [source, allowed, activity, visible, count]);
  return { billing, prices };
}
