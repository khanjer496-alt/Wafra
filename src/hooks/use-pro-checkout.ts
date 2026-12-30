/**
 * The Pro checkout, shared by the Pro screen and the in-context Pro sheet.
 *
 * Moved verbatim out of pro.tsx so the sheet that opens over Settings runs
 * the SAME storefront path — the same offers fetch, the same single-flight
 * latch, the same literal reading of the store's answer — rather than a
 * second copy that could drift. Superwall stays the storefront seam: it
 * supplies the localized prices, runs the platform checkout sheet, restores
 * purchases and answers for the `pro` entitlement. Every price shown is the
 * string the device's own store returned; a plan the store does not return
 * is unavailable, never advertised at a guessed figure.
 *
 * The four action bodies (buySelectedPlan, restore, manage, openLegal) are
 * fingerprinted in scripts/test/workflows/protected-handlers.json.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';

import {
  useWafraBilling,
  type ProPlanOffer,
  type ProPurchaseOutcome,
} from '@/components/superwall-billing-context';
import { useCheckoutUsage, usePlayPriceRefresh } from '@/hooks/use-checkout-usage';
import { subscriptionManagementUrl } from '@/lib/billing';
import { t } from '@/lib/i18n';
import { billingStore, hasNonTrialAccess, proUsableOnThisDevice, trialDaysLeft, yearlySavingPercent, type ProPlan } from '@/lib/purchases';
import { proCopy } from '@/lib/pro-copy';
import { PLAN_ORDER } from '@/lib/pro-plans';
import { configuredPublicUrl } from '@/lib/public-links';
import { useStore } from '@/lib/store';

export type BillingAction = 'purchase' | 'restore' | 'manage' | null;
export type OfferState = 'loading' | 'ready' | 'unavailable';

export function useProCheckout(surface: 'paywall_screen' | 'paywall_sheet' = 'paywall_screen', visible = true) {
  const { state } = useStore();
  const source = useWafraBilling();
  const [billingAction, setBillingAction] = useState<BillingAction>(null);
  const [offers, setOffers] = useState<ProPlanOffer[]>([]);
  const [offerState, setOfferState] = useState<OfferState>('loading');
  const [selectedPlan, setSelectedPlan] = useState<ProPlan>('yearly');
  // `tone: 'neutral'` is the calm one-line answer to a cancelled purchase (no title, no alert styling); the
  // surfaces draw it under the buy button, and every other notice keeps its titled alert box.
  const [notice, setNotice] = useState<{ title: string; body: string; tone?: 'neutral' } | null>(null);
  const offerRequest = useRef(0);
  // `billingAction` is React state, so it is not visible to a second tap that
  // lands in the same frame. A money action needs a guard that closes on the
  // first call, not on the next render.
  const actionLatch = useRef(false);
  const trial = trialDaysLeft(state);
  const entitled = hasNonTrialAccess(state);
  const privacyPolicyUrl = configuredPublicUrl('privacyPolicyUrl');
  const termsOfUseUrl = configuredPublicUrl('termsOfUseUrl');
  const legalReady = privacyPolicyUrl !== null && termsOfUseUrl !== null;
  const store = billingStore();
  // An iPhone that cannot run automatic capture has nothing Pro could switch
  // on. No plan is fetched or shown there and the surfaces say why instead.
  const sellable = proUsableOnThisDevice();
  const { billing, prices } = useCheckoutUsage(source, surface, visible && sellable && !entitled);
  const checkoutReady = sellable && billing.available && billing.configured;
  // A launch that has not configured the storefront yet (it waits for Home to
  // settle) configures it now: this screen needs prices.
  const configureNow = sellable && billing.available && !billing.configured ? billing.configureNow : undefined;
  useEffect(() => { configureNow?.(); }, [configureNow]);

  // Read through a ref so a new billing snapshot (a status refresh, a customer
  // info event) cannot restart a price fetch that is already in flight.
  const billingRef = useRef(billing);
  billingRef.current = billing;

  const loadOffers = useCallback(async (): Promise<ProPlanOffer[] | null> => {
    if (!visible || entitled || !checkoutReady) {
      setOfferState('unavailable');
      return [];
    }
    const request = ++offerRequest.current;
    setOfferState('loading');
    // Drop what the last fetch returned before asking again. A price left on
    // screen while its refresh is in flight is a price the CTA could still
    // charge, and the storefront it came from may no longer be this one.
    setOffers([]);
    const loaded = await billingRef.current.fetchProOffers().catch(() => [] as ProPlanOffer[]);
    if (request !== offerRequest.current) return null;
    prices(loaded);
    setOffers(loaded);
    setOfferState(loaded.length > 0 ? 'ready' : 'unavailable');
    setSelectedPlan((current) =>
      loaded.some((offer) => offer.plan === current) ? current : loaded[0]?.plan ?? current);
    return loaded;
  }, [checkoutReady, entitled, prices, visible]);

  useEffect(() => {
    void loadOffers();
    return () => { offerRequest.current += 1; };
  }, [loadOffers]);
  usePlayPriceRefresh(visible && checkoutReady && !entitled && !billingAction && offerState === 'unavailable', loadOffers);

  const selectedOffer = offerState === 'ready'
    ? offers.find((offer) => offer.plan === selectedPlan) ?? null
    : null;
  const missingPlans = PLAN_ORDER.filter(
    (plan) => !offers.some((offer) => offer.plan === plan));
  // From the two prices this storefront returned; null hides the badge.
  const savingPercent = offerState === 'ready' ? yearlySavingPercent(offers) : null;

  /**
   * The primary button while the store has returned no plan. It used to stay "Get Wafra Pro" and answer a tap
   * with the same "price unavailable" text the panel above it already showed, which read as a dead button. It
   * now says what it will do (load the prices again), shows progress, and when the store still returns nothing
   * it says so plainly. It never reaches the purchase path: with no store price there is nothing to charge.
   */
  const ctaMode: 'buy' | 'retry' | 'loading' = selectedOffer || !checkoutReady
    ? 'buy'
    : offerState === 'loading' ? 'loading' : 'retry';
  const retryOffers = useCallback(async () => {
    setNotice(null);
    const loaded = await loadOffers();
    if (loaded !== null && loaded.length === 0) {
      const copy = proCopy(state.language);
      setNotice({ title: copy.pricesStillUnavailable, body: copy.pricesStillUnavailableBody });
    }
  }, [loadOffers, state.language]);

  /**
   * The one action that can charge money. It refuses before the store is asked
   * when the required legal links or the storefront itself are missing, and it
   * reports the store's answer literally: a cancellation is not a failure, a
   * deferred approval is not a purchase, and a completed transaction that the
   * `pro` entitlement has not confirmed says so rather than claiming Pro.
   */
  const buySelectedPlan = useCallback(async () => {
    if (actionLatch.current) return;
    setNotice(null);
    if (!legalReady) {
      setNotice({ title: t('purchaseUnavailable'), body: t('purchaseLegalMissingBody') });
      return;
    }
    if (!checkoutReady) {
      setNotice({
        title: t('purchaseUnavailable'),
        body: billing.configurationError ? t('purchaseFailedBody') : t(store === 'appStore' ? 'playOnlyBodyIos' : 'playOnlyBody'),
      });
      return;
    }
    if (!selectedOffer) {
      setNotice({ title: t('priceUnavailable'), body: t('priceUnavailableBody') });
      return;
    }
    actionLatch.current = true;
    setBillingAction('purchase');
    let outcome: ProPurchaseOutcome;
    try {
      outcome = await billing.purchasePro(selectedOffer.productId, selectedOffer);
    } finally {
      actionLatch.current = false;
      setBillingAction(null);
    }
    if (outcome === 'cancelled') {
      setNotice({ title: '', body: t('purchaseNotCompleted'), tone: 'neutral' });
      return;
    }
    if (outcome === 'purchased') {
      setNotice({ title: t('proPurchaseSuccessTitle'), body: t('proPurchaseSuccessBody') });
      return;
    }
    if (outcome === 'pending') {
      setNotice({ title: t('purchasePendingTitle'), body: t('purchasePendingBody') });
      return;
    }
    if (outcome === 'unavailable') {
      // Play may have changed its quote during the final price check. The
      // next action can only reload prices, never retry this purchase.
      if (store === 'play') {
        setOffers([]);
        setOfferState('unavailable');
      }
      setNotice({ title: t('purchaseUnavailable'), body: t(store === 'appStore' ? 'playOnlyBodyIos' : 'playOnlyBody') });
      return;
    }
    setNotice({ title: t('purchaseFailed'), body: t('purchaseFailedBody') });
  }, [billing, checkoutReady, legalReady, selectedOffer, store]);

  const restore = async () => {
    if (actionLatch.current) return;
    setNotice(null);
    if (!checkoutReady) {
      setNotice({ title: t('restoreFailed'), body: t('restoreFailedBody') });
      return;
    }
    actionLatch.current = true;
    setBillingAction('restore');
    let restored: boolean | null;
    try {
      restored = await billing.restorePro();
    } finally {
      actionLatch.current = false;
      setBillingAction(null);
    }
    if (restored === null) {
      setNotice({ title: t('restoreFailed'), body: t('restoreFailedBody') });
    } else if (!restored) {
      setNotice({ title: t('noPurchaseFound'), body: t('noPurchaseFoundBody') });
    } else {
      setNotice({ title: t('proRestoreSuccessTitle'), body: t('proRestoreSuccessBody') });
    }
  };

  const manage = async () => {
    if (actionLatch.current) return;
    setNotice(null);
    actionLatch.current = true;
    setBillingAction('manage');
    const url = await subscriptionManagementUrl();
    try {
      if (!url || !(await Linking.canOpenURL(url))) {
        setNotice({ title: t('manageSubscriptionFailed'), body: t(store === 'appStore' ? 'manageSubscriptionFailedBodyIos' : 'manageSubscriptionFailedBody') });
        return;
      }
      await Linking.openURL(url);
    } catch {
      setNotice({ title: t('manageSubscriptionFailed'), body: t(store === 'appStore' ? 'manageSubscriptionFailedBodyIos' : 'manageSubscriptionFailedBody') });
    } finally {
      actionLatch.current = false;
      setBillingAction(null);
    }
  };

  const openLegal = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      setNotice({ title: t('legalLinkFailed'), body: t('legalLinkFailedBody') });
    }
  };

  return {
    state,
    billing,
    billingAction,
    offers,
    offerState,
    selectedPlan,
    setSelectedPlan,
    selectedOffer,
    missingPlans,
    savingPercent,
    notice,
    trial,
    entitled,
    privacyPolicyUrl,
    termsOfUseUrl,
    store,
    sellable,
    checkoutReady,
    loadOffers,
    ctaMode,
    retryOffers,
    buySelectedPlan,
    restore,
    manage,
    openLegal,
  };
}

export type ProCheckout = ReturnType<typeof useProCheckout>;
