import { ComplimentaryRefresh } from '@/components/complimentary-refresh';
import {
  SuperwallProvider,
  usePlacement,
  useSuperwall,
  type CustomCallback,
  type CustomCallbackResult,
  type SubscriptionStatus,
} from 'expo-superwall';
import { useLocales } from 'expo-localization';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import {
  WafraBillingContext,
  unavailableBilling,
  type PlayDiagnostic,
  type ProPlanOffer,
  type ProPurchaseOutcome,
  type SuperwallBillingStatus,
  type WafraBillingValue,
} from '@/components/superwall-billing-context';
import { runAfterFirstFrames } from '@/lib/after-first-frames';
import {
  androidPlayConfirmation,
  isAndroidPlayBillingAvailable,
  isAndroidPlayBillingAcknowledgementAvailable,
  isAndroidPlayCatalogAvailable,
  isPlayConnectionFailure,
  playConfirmationDue,
  queryAndroidPlayQuotes,
  queryAndroidPlaySubscriptions,
  recoverAndroidPlayAcknowledgements,
  type AndroidPlaySubscriptionSnapshot,
  type AndroidPlayQuote,
} from '@/lib/android-play-billing';
import {
  entitlementSnapshot,
  syncStoreCaptureEntitlement,
  type EntitlementSnapshot,
} from '@/lib/billing';
import { billingLocaleIdentifier } from '@/lib/billing-locale';
import {
  publishIosCaptureStatusRefresh,
  setIosLocalCaptureEntitlementLease,
  subscribeIosCaptureEntitlementReset,
} from '@/lib/capture';
import { observeProductActivity, productActivityAllowed } from '@/lib/product-activity';
import {
  ENTITLEMENT_ID,
  localCaptureEntitlementLease,
  proOffersFromProducts,
  proProductIdsForPlatform,
  proUsableOnThisDevice,
} from '@/lib/purchases';
import { useStore } from '@/lib/store';
import type { OnboardingFocus, OnboardingIntention, OnboardingTracking } from '@/lib/types';

export const SUPERWALL_PLACEMENTS = {
  pro: 'pro_upgrade',
  onboarding: 'onboarding',
  postImportPro: 'post_import_pro',
} as const;

const IOS_API_KEY = process.env.EXPO_PUBLIC_SUPERWALL_IOS_API_KEY?.trim() ?? '';
const ANDROID_API_KEY = process.env.EXPO_PUBLIC_SUPERWALL_ANDROID_API_KEY?.trim() ?? '';

function platformApiKey(): string {
  if (Platform.OS === 'ios') return IOS_API_KEY;
  if (Platform.OS === 'android') return ANDROID_API_KEY;
  return '';
}

function LocalCaptureLeaseSync() {
  const { state } = useStore();

  const syncLocalCaptureLease = useCallback(() => {
    if (!state.hydrated || Platform.OS !== 'ios') return;
    const lease = localCaptureEntitlementLease({
      founderPro: state.founderPro,
      trialStartTs: state.trialStartTs,
    });
    if (!lease) return;
    void setIosLocalCaptureEntitlementLease(lease.expiresAtMs, lease.lifetime)
      .then((applied) => {
        if (applied) publishIosCaptureStatusRefresh();
      })
      .catch(() => {
        // The optional native module failing closed must not crash the ledger.
      });
  }, [state.founderPro, state.hydrated, state.trialStartTs]);

  useEffect(() => {
    syncLocalCaptureLease();
  }, [syncLocalCaptureLease]);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    return subscribeIosCaptureEntitlementReset(syncLocalCaptureLease);
  }, [syncLocalCaptureLease]);

  return null;
}

function hasPro(status: SubscriptionStatus): boolean {
  return status.status === 'ACTIVE' &&
    status.entitlements.some((entitlement) => entitlement.id === ENTITLEMENT_ID);
}

function statusLabel(status: SubscriptionStatus): SuperwallBillingStatus {
  if (status.status === 'UNKNOWN') return 'unknown';
  return hasPro(status) ? 'active' : 'inactive';
}

type AndroidMoneyAction = { session: number };

// Only retry reads. Never repeat a checkout, an SDK restore, or an ACK here.
const pauseForPlay = () => new Promise<void>(resolve => setTimeout(resolve, 650));

/** Why a price read failed, beside play_catalog_error; nothing when Play gave no usable code. */
function playPriceFailure(code: number | null): Parameters<PlayDiagnostic> {
  if (code === 3 || code === -2) return ['play_catalog_error', 'play_catalog_unavailable'];
  if (code === 4 || code === 5) return ['play_catalog_error', 'play_catalog_refused'];
  if (isPlayConnectionFailure(code)) return ['play_catalog_error', 'play_catalog_connection'];
  return ['play_catalog_error'];
}

async function boundedPlayRead<T>(read: () => Promise<T>, timeoutMs = 8000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([read(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('PLAY_READ_TIMEOUT')), timeoutMs);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

function unresolvedPlayOwnership(): AndroidPlaySubscriptionSnapshot {
  return { status: 'unknown', activeProductIds: [], pendingProductIds: [], responseCode: null };
}

const ONBOARDING_FOCUS = new Set<OnboardingFocus>(['spending', 'bills', 'cashflow', 'overview']);
const ONBOARDING_TRACKING = new Set<OnboardingTracking>(['none', 'bank-apps', 'spreadsheet', 'finance-app']);
const ONBOARDING_INTENTION = new Set<OnboardingIntention>([
  'control',
  'spend-intentionally',
  'stay-ahead',
  'build-buffer',
]);

function onboardingFocus(value: unknown): OnboardingFocus | null {
  return typeof value === 'string' && ONBOARDING_FOCUS.has(value as OnboardingFocus)
    ? value as OnboardingFocus
    : null;
}

function onboardingTracking(value: unknown): OnboardingTracking | null {
  return typeof value === 'string' && ONBOARDING_TRACKING.has(value as OnboardingTracking)
    ? value as OnboardingTracking
    : null;
}

function onboardingIntention(value: unknown): OnboardingIntention | null {
  return typeof value === 'string' && ONBOARDING_INTENTION.has(value as OnboardingIntention)
    ? value as OnboardingIntention
    : null;
}

/**
 * `request-callback` variable keys are editor-state identifiers. When the Flow
 * uses `replaceNodeIdsWithNames`, those keys become node names rather than the
 * semantic names `focus`, `tracking` and `intention`. Keep this seam resilient
 * to harmless editor renames by accepting an explicit semantic key first and
 * then locating the value by its closed enum.
 */
function onboardingCallbackValue<T>(
  variables: Record<string, unknown>,
  key: string,
  parse: (value: unknown) => T | null,
): T | null {
  const explicit = parse(variables[key]);
  if (explicit) return explicit;
  for (const value of Object.values(variables)) {
    const parsed = parse(value);
    if (parsed) return parsed;
  }
  return null;
}

function SuperwallRuntime({ onValue }: {
  /** Receives every billing value (null once this runtime unmounts); the provider above hands it to the app. */
  onValue?: (value: WafraBillingValue | null) => void;
}) {
  const { state, getStateSnapshot, ensureDurable, setOnboardingProfile, setPro } = useStore();
  // Attribute writes replace the SDK's `user` snapshot even when its values
  // are unchanged. Subscribing to that snapshot and depending on the whole
  // store in a writing effect creates an endless native write/event loop.
  const {
    isConfigured, configurationError, subscriptionStatus, customerInfo,
    setEventTrackingBehavior, getPresentationResult, registerPlacement,
    getCustomerInfo, getEntitlements, restorePurchases, dismiss,
    products, purchase,
  } = useSuperwall((sdk) => ({
    isConfigured: sdk.isConfigured,
    configurationError: sdk.configurationError,
    subscriptionStatus: sdk.subscriptionStatus,
    customerInfo: sdk.customerInfo,
    setEventTrackingBehavior: sdk.setEventTrackingBehavior,
    getPresentationResult: sdk.getPresentationResult,
    registerPlacement: sdk.registerPlacement,
    getCustomerInfo: sdk.getCustomerInfo,
    getEntitlements: sdk.getEntitlements,
    restorePurchases: sdk.restorePurchases,
    dismiss: sdk.dismiss,
    products: sdk.products,
    purchase: sdk.purchase,
  }));
  const proPlacement = usePlacement();
  const currentPro = useRef(state.pro);
  const latestSnapshot = useRef<EntitlementSnapshot | null>(null);
  const applyGeneration = useRef(0);
  /** Revision of the last store answer handed to the native gate this session. */
  const lastRevision = useRef(0);
  /** Settles when the most recently started apply has landed. */
  const applyInFlight = useRef<Promise<unknown>>(Promise.resolve());
  /** Bind each displayed price to its checkout path. A recovered Play quote
   * must bypass the same failed SKU lookup when the customer taps Buy. */
  const checkouts = useRef(new Map<string, AndroidPlayQuote>());
  /** Counts offer fetches, so a superseded one cannot replace the ids above. */
  const offersGeneration = useRef(0);
  const androidQueryGeneration = useRef(0);
  const androidMoneyAction = useRef<AndroidMoneyAction | null>(null);
  const androidSdkRestoring = useRef(false);
  const androidSessionGeneration = useRef(0);
  const acknowledgementSession = useRef({ generation: 0, key: {} });
  const androidRefreshDeferred = useRef(false);
  const billingReady = useRef(state.hydrated && isConfigured);
  const mounted = useRef(true);
  const [androidSubscriptionStatus, setAndroidSubscriptionStatus] = useState<SuperwallBillingStatus>('unknown');
  currentPro.current = state.pro;
  billingReady.current = state.hydrated && isConfigured;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      offersGeneration.current += 1;
      checkouts.current.clear();
      androidQueryGeneration.current += 1;
      androidSessionGeneration.current += 1;
    };
  }, []);

  const refreshAndroid = useCallback(async (
    action: AndroidMoneyAction | null = null,
    restore?: { report?: PlayDiagnostic },
  ): Promise<AndroidPlaySubscriptionSnapshot> => {
    const unresolved = unresolvedPlayOwnership();
    if (!mounted.current || !billingReady.current ||
        (action && action.session !== androidSessionGeneration.current)) return unresolved;
    if (androidMoneyAction.current !== action) {
      if (!action && androidMoneyAction.current) androidRefreshDeferred.current = true;
      return unresolved;
    }
    const generation = ++androidQueryGeneration.current;
    const isCurrent = () => mounted.current && billingReady.current &&
      generation === androidQueryGeneration.current && androidMoneyAction.current === action &&
      (!action || action.session === androidSessionGeneration.current);
    const started = Date.now();
    let snapshot = await queryAndroidPlaySubscriptions().catch(() => unresolved);
    if (!isCurrent()) return unresolved;
    // A native timeout already costs 12 seconds. Don't queue a second timeout.
    // A successful empty answer is authoritative, including after a restore.
    if (action && snapshot.status === 'unknown' && Date.now() - started < 4000 &&
        (snapshot.responseCode === null ? !!restore : isPlayConnectionFailure(snapshot.responseCode))) {
      await pauseForPlay();
      if (!isCurrent()) return unresolved;
      snapshot = await queryAndroidPlaySubscriptions().catch(() => unresolved);
      if (!isCurrent()) return unresolved;
      if (snapshot.status !== 'unknown') restore?.report?.('play_restore_recovered');
    }
    if (snapshot.status === 'unknown' && restore) {
      const code = snapshot.responseCode;
      restore.report?.(code === 3 || code === -2 ? 'play_restore_unavailable'
        : isPlayConnectionFailure(code) ? 'play_restore_connection' : 'play_restore_unknown');
    }
    setAndroidSubscriptionStatus(snapshot.status);
    if (snapshot.status !== 'unknown') {
      const active = snapshot.status === 'active';
      // The plan and the time of Play's answer set how long capture runs while
      // Wafra is closed, so they are saved even when Pro itself did not change.
      const confirmation = androidPlayConfirmation(snapshot);
      if (active !== currentPro.current || (confirmation && playConfirmationDue(getStateSnapshot(), confirmation))) {
        currentPro.current = active;
        setPro(active, confirmation);
      }
    }
    if (snapshot.status === 'active' && snapshot.needsAcknowledgement !== false &&
        isAndroidPlayBillingAcknowledgementAvailable()) {
      const session = androidSessionGeneration.current;
      if (acknowledgementSession.current.generation !== session) {
        acknowledgementSession.current = { generation: session, key: {} };
      }
      const recoveryKey = acknowledgementSession.current.key;
      const isStillEntitled = () => mounted.current && billingReady.current && currentPro.current &&
        session === androidSessionGeneration.current;
      // setPro updates the store synchronously; ensureDurable persists that grant
      // before Play is told it was delivered. Recovery stays off the UI's await path.
      void ensureDurable().then(() => {
        if (isStillEntitled()) return recoverAndroidPlayAcknowledgements(isStillEntitled, recoveryKey);
      }).catch(() => { /* Do not ACK content that could not be saved locally. */ });
    }
    return snapshot;
  }, [ensureDurable, getStateSnapshot, setPro]);

  const finishAndroidAction = useCallback((action: AndroidMoneyAction) => {
    if (androidMoneyAction.current !== action) return;
    androidMoneyAction.current = null;
    if (androidRefreshDeferred.current) {
      androidRefreshDeferred.current = false;
      void refreshAndroid();
    }
  }, [refreshAndroid]);

  const finishRemoteOnboarding = useCallback(async (
    callback: CustomCallback,
  ): Promise<CustomCallbackResult> => {
    if (callback.name !== 'wafra_onboarding_handoff') {
      return { status: 'failure', data: { reason: 'unsupported_callback' } };
    }
    const callbackVariables = (callback.variables ?? {}) as Record<string, unknown>;
    const focus = onboardingCallbackValue(callbackVariables, 'focus', onboardingFocus);
    const tracking = onboardingCallbackValue(callbackVariables, 'tracking', onboardingTracking);
    const intention = onboardingCallbackValue(callbackVariables, 'intention', onboardingIntention);
    if (!focus || !tracking || !intention) {
      return { status: 'failure', data: { reason: 'invalid_onboarding_answers' } };
    }

    // Durable seam between the remotely editable value journey and Wafra's
    // native name/capture setup. `remote-handoff` is intentionally a persisted
    // state: a process death after dismissal returns to the local name surface
    // rather than replaying the Superwall questionnaire.
    setOnboardingProfile({
      v: 1,
      stage: 'remote-handoff',
      focus,
      tracking,
      intention,
      startedAt: state.onboardingProfile?.startedAt ?? Date.now(),
    });
    try {
      await ensureDurable();
    } catch {
      return { status: 'failure', data: { reason: 'onboarding_handoff_not_durable' } };
    }

    // These preferences stay on the device; billing does not need targeting attributes.
    void dismiss().catch(() => {});
    return { status: 'success', data: { next: 'native_name_then_capture' } };
  }, [ensureDurable, setOnboardingProfile, state.onboardingProfile?.startedAt, dismiss]);

  const onboardingPlacement = usePlacement({
    onCustomCallback: finishRemoteOnboarding,
  });

  const storeQueryAvailable = Platform.OS !== 'android' || isAndroidPlayBillingAvailable();

  /**
   * Mirror one store answer into the native capture gate and the Pro flag.
   *
   * `refused`: the native gate turned the answer down, so neither the flag nor
   * the capture lease changed. `superseded`: a newer answer started while this
   * one was in flight and decides instead. Neither is proof that Pro is on;
   * a caller that tells the customer anything must look at where the phone
   * ended up (verifyProEntitlement).
   *
   * The gate orders answers by their revision (the time they were taken) and
   * refuses one that is not later than the answer it holds. Two different
   * answers taken in the same millisecond would therefore collide, the second
   * being refused whatever it says, so each apply carries a revision strictly
   * later than the one before it.
   */
  const applySnapshot = useCallback((
    snapshot: EntitlementSnapshot | null,
  ): Promise<'applied' | 'superseded' | 'refused' | 'unknown'> => {
    if (!snapshot) return Promise.resolve('unknown' as const);
    const generation = ++applyGeneration.current;
    const requested = Number.isFinite(snapshot.requestDateMs) ? snapshot.requestDateMs : Date.now();
    const revision = Math.max(requested, lastRevision.current + 1);
    lastRevision.current = revision;
    const stamped = revision === snapshot.requestDateMs ? snapshot : { ...snapshot, requestDateMs: revision };
    const landed = (async () => {
      let nativeAccepted = true;
      try {
        nativeAccepted = await syncStoreCaptureEntitlement(stamped);
      } catch {
        // Billing state can still update. The native capture extension fails closed
        // until a build containing the expected App Intent module is installed.
        nativeAccepted = true;
      }
      if (generation !== applyGeneration.current) return 'superseded' as const;
      if (!nativeAccepted) return 'refused' as const;
      latestSnapshot.current = stamped;
      if (stamped.active === currentPro.current) return 'applied' as const;
      currentPro.current = stamped.active;
      setPro(stamped.active);
      return 'applied' as const;
    })();
    applyInFlight.current = landed.catch(() => undefined);
    return landed;
  }, [setPro]);

  useEffect(() => {
    if (!state.hydrated || !isConfigured) {
      offersGeneration.current += 1;
      checkouts.current.clear();
      androidQueryGeneration.current += 1;
      androidSessionGeneration.current += 1;
      setAndroidSubscriptionStatus('unknown');
      return;
    }
    if (Platform.OS === 'android') {
      // SDK callbacks are refresh signals, not a fresh Play ownership answer.
      // In particular, a failed SDK query must not revoke a cached subscriber.
      void refreshAndroid();
      return;
    }
    void applySnapshot(entitlementSnapshot(
      subscriptionStatus,
      customerInfo,
      Date.now(),
    ));
  }, [
    applySnapshot,
    state.hydrated,
    customerInfo,
    isConfigured,
    refreshAndroid,
    subscriptionStatus,
  ]);

  const refresh = useCallback(async () => {
    if (!isConfigured) return;
    if (Platform.OS === 'android') {
      await refreshAndroid();
      return;
    }
    try {
      // `UNKNOWN` is a real state. Never synthesize INACTIVE from an empty or
      // partial entitlement fetch during foreground refresh.
      await getCustomerInfo();
    } catch {
      // Unreachable store/configuration is UNKNOWN, not evidence of cancellation.
    }
  }, [getCustomerInfo, isConfigured, refreshAndroid]);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    return subscribeIosCaptureEntitlementReset(() => {
      const snapshot = latestSnapshot.current;
      if (snapshot) void applySnapshot(snapshot);
      else void refresh();
    });
  }, [applySnapshot, refresh]);

  const pendingOptOut = useRef(false);
  const disableActivity = useCallback(() => {
    pendingOptOut.current = true;
    void setEventTrackingBehavior('none').then(() => {
      pendingOptOut.current = false;
    }, () => {
      if (pendingOptOut.current) console.warn('[Superwall] Activity opt-out needs a retry');
    });
  }, [setEventTrackingBehavior]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') return;
      if (pendingOptOut.current) disableActivity();
      void refresh();
    });
    return () => subscription.remove();
  }, [refresh, disableActivity]);

  const activity = productActivityAllowed(state);
  useEffect(() => {
    if (!isConfigured || !state.hydrated) return;
    if (!activity || !productActivityAllowed(getStateSnapshot())) {
      disableActivity();
      return;
    }
    pendingOptOut.current = false;
    let live = true;
    const allowed = () => live && productActivityAllowed(getStateSnapshot());
    const ready = setEventTrackingBehavior('all').then(() => true, () => {
      if (live) disableActivity();
      return false;
    });
    const stop = observeProductActivity(async placement => {
      try {
        if (!allowed() || !await ready || !allowed()) return;
        // Reserved analytics placements have no campaigns. Skip anything
        // the server could present, including unfamiliar native results.
        const result = await getPresentationResult(placement);
        if ((result as { type?: string })?.type === 'PlacementNotFound' && allowed()) {
          await registerPlacement(placement);
        }
      } catch { /* Analytics must never affect navigation or checkout. */ }
    });
    return () => {
      live = false;
      stop();
      disableActivity();
    };
  }, [activity, state.hydrated, isConfigured, getStateSnapshot, disableActivity, setEventTrackingBehavior, getPresentationResult, registerPlacement]);

  // The ONE placement parameter Wafra sends: the saved app language, exactly "en" or "ar".
  // It is a setting, not personal data, and it lets the onboarding Flow choose the Arabic
  // pages after an in-session language change (the SDK's localeIdentifier is fixed at
  // configure time). No market, source, focus, intention, platform or user attribute is sent.
  const placementLanguage: 'en' | 'ar' = state.language === 'ar' ? 'ar' : 'en';

  const presentProPaywall = useCallback(async () => {
    if (!isConfigured) throw new Error('SUPERWALL_NOT_CONFIGURED');
    await proPlacement.registerPlacement({
      placement: SUPERWALL_PLACEMENTS.pro,
      params: { language: placementLanguage },
    });
  }, [
    proPlacement,
    placementLanguage,
    isConfigured,
  ]);

  const presentOnboardingFlow = useCallback(async () => {
    if (!isConfigured) throw new Error('SUPERWALL_NOT_CONFIGURED');
    await onboardingPlacement.registerPlacement({
      placement: SUPERWALL_PLACEMENTS.onboarding,
      params: { language: placementLanguage },
    });
  }, [
    onboardingPlacement,
    placementLanguage,
    isConfigured,
  ]);

  /**
   * Verify iOS `pro` through the SDK after checkout or restore.
   *
   * A completed transaction is not an entitlement: a product that is not
   * attached to `pro` in Superwall charges successfully and grants nothing.
   * Both iOS actions resolve through this verification so neither
   * can unlock Pro on the strength of a receipt alone.
   */
  const verifyProEntitlement = useCallback(async (): Promise<boolean> => {
    const [info, entitlements] = await Promise.all([
      getCustomerInfo(),
      getEntitlements(),
    ]);
    const active = entitlements.active.some((item) => item.id === ENTITLEMENT_ID);
    const resolved: SubscriptionStatus = active
      ? { status: 'ACTIVE', entitlements: entitlements.active }
      : { status: 'INACTIVE' };
    // Put the verified answer in place. Another answer can overtake it while it
    // is in flight: the SDK publishes customer info before the new status, and
    // the effect above then applies the status React still holds. That older
    // answer must not stand, so once it has landed the verified one is applied
    // again, until it lands itself or the gate refuses it.
    const verified = entitlementSnapshot(resolved, info, Date.now());
    let outcome = await applySnapshot(verified);
    for (let attempt = 0; outcome === 'superseded' && attempt < 3; attempt += 1) {
      await applyInFlight.current;
      outcome = await applySnapshot(verified);
    }
    // What the customer is told must match where the phone ended up. The store
    // says Pro, but Pro is not on (the gate refused the answer, or it was
    // overtaken every time): checkout must say "not confirmed" and Restore
    // "not checked", never "active".
    if (active && !currentPro.current) throw new Error('PRO_ENTITLEMENT_NOT_APPLIED');
    return active;
  }, [applySnapshot, getCustomerInfo, getEntitlements]);

  const restorePro = useCallback(async (report?: PlayDiagnostic): Promise<boolean | null> => {
    if (!isConfigured || !storeQueryAvailable) return null;
    if (Platform.OS === 'android') {
      if (androidMoneyAction.current) return null;
      const action = { session: androidSessionGeneration.current };
      androidMoneyAction.current = action;
      androidQueryGeneration.current += 1;
      try {
        // Timing out the wait doesn't cancel the SDK. Until it settles,
        // subsequent restores can only recheck Play, and checkout must wait.
        if (!androidSdkRestoring.current) {
          await boundedPlayRead(async () => {
            androidSdkRestoring.current = true;
            try {
              await restorePurchases();
            } finally {
              androidSdkRestoring.current = false;
            }
          }).catch(() => { /* Play can still recover an owned plan. */ });
        }
        const snapshot = await refreshAndroid(action, { report });
        return snapshot.status === 'unknown' ? null : snapshot.status === 'active';
      } finally {
        finishAndroidAction(action);
      }
    }
    try {
      const restored = await restorePurchases();
      if (restored.result === 'failed') return null;
      return await verifyProEntitlement();
    } catch {
      return null;
    }
  }, [finishAndroidAction, isConfigured, refreshAndroid, restorePurchases, storeQueryAvailable, verifyProEntitlement]);

  /**
   * The prices Wafra's own Pro screen shows. Every figure comes from the
   * device's storefront; a plan the store does not return is
   * simply absent rather than advertised at a price nobody will be charged.
   */
  const fetchProOffers = useCallback(async (report?: PlayDiagnostic): Promise<ProPlanOffer[]> => {
    const generation = (offersGeneration.current += 1);
    // A replacement lookup invalidates old prices immediately, including when
    // the store becomes unavailable or the latest request fails.
    checkouts.current.clear();
    if (!isConfigured || !storeQueryAvailable) return [];
    // An iPhone that cannot run automatic capture has nothing Pro could switch
    // on: no plan is offered there, so none can be bought.
    if (!proUsableOnThisDevice()) return [];
    const android = Platform.OS === 'android';
    const direct = android && isAndroidPlayCatalogAvailable();
    const current = () => mounted.current && billingReady.current && generation === offersGeneration.current;
    const read = () => products(proProductIdsForPlatform());
    const started = Date.now();
    for (let attempt = 0; attempt < (android ? 2 : 1); attempt++) {
      if (!current()) return [];
      try {
        // Superwall Android 2.7.24 caches a failed product ID for the
        // process. Repeating the same lookup can fail without asking Play.
        // On a supporting binary use the retry for a fresh SUBS query.
        if (attempt && direct) {
          const asked = Date.now();
          let quotes = await boundedPlayRead(queryAndroidPlayQuotes);
          if (!current()) return [];
          // As for ownership: ask once more after a quick connection failure.
          // A read that timed out already cost six seconds.
          if (quotes && !Array.isArray(quotes) && quotes.responseCode !== -3 &&
              isPlayConnectionFailure(quotes.responseCode) && Date.now() - asked < 4000) {
            await pauseForPlay();
            if (!current()) return [];
            quotes = await boundedPlayRead(queryAndroidPlayQuotes);
            if (!current()) return [];
          }
          if (!Array.isArray(quotes)) {
            report?.(...playPriceFailure(quotes?.responseCode ?? null));
            return [];
          }
          if (!quotes.length) {
            report?.('play_catalog_empty');
            return [];
          }
          checkouts.current = new Map(quotes.map(quote => [quote.offer.productId, quote]));
          report?.('play_prices_recovered');
          return quotes.map(({ offer }) => offer);
        }
        const catalog = await (android ? boundedPlayRead(read, direct ? 4000 : 8000) : read());
        if (!current()) return [];
        const offers = proOffersFromProducts(catalog);
        if (offers.length) {
          checkouts.current = new Map(offers.map(offer => [offer.productId, {
            offer, purchase: async () => (await purchase(offer.productId)).type,
          }]));
          if (attempt) report?.('play_prices_recovered');
          return offers;
        }
        // An incompatible SKU, intro offer or period stays blocked. Never
        // substitute a display price or a different base plan.
        if (catalog.length) {
          if (android) report?.('play_catalog_rejected');
          return [];
        }
        if (!android || attempt || (!direct && Date.now() - started >= 4000)) {
          if (android) report?.('play_catalog_empty');
          return [];
        }
      } catch {
        if (!current()) return [];
        if (!android || attempt || (!direct && Date.now() - started >= 4000)) {
          if (android) report?.('play_catalog_error');
          return [];
        }
      }
      if (Date.now() - started < 4000) await pauseForPlay();
    }
    return [];
  }, [isConfigured, products, purchase, storeQueryAvailable]);

  /** Native checkout: the store's own sheet, opened from Wafra's Pro screen. */
  const purchasePro = useCallback(async (
    productId: string,
    displayed: ProPlanOffer,
  ): Promise<ProPurchaseOutcome> => {
    if (!isConfigured || !storeQueryAvailable) return 'unavailable';
    // The last line before the store: never charge a device Pro cannot serve.
    if (!proUsableOnThisDevice()) return 'unavailable';
    // Only a product from the most recent offer fetch may be bought. A price
    // response that arrived late, or a plan the store has since stopped
    // returning, must not be able to authorize a charge against a figure the
    // screen is no longer showing.
    const checkout = checkouts.current.get(productId);
    const android = Platform.OS === 'android';
    if (!checkout || displayed !== checkout.offer) return 'unavailable';
    if (android && (androidMoneyAction.current || androidSdkRestoring.current)) return 'unavailable';
    const action = android ? { session: androidSessionGeneration.current } : null;
    if (action) {
      androidMoneyAction.current = action;
      // A query started before checkout cannot revoke the new purchase later.
      androidQueryGeneration.current += 1;
    }
    try {
      let result: Awaited<ReturnType<typeof checkout.purchase>> | null = null;
      try {
        result = await checkout.purchase();
      } catch {
        // SDK failure is not an ownership answer. The Play query remains safe.
      }
      if (result === 'unavailable') {
        if (checkouts.current.get(productId) === checkout) checkouts.current.clear();
        return result;
      }
      const playSnapshot = action ? await refreshAndroid(action) : null;
      if (result === 'cancelled') return result;
      // Deferred approval (Ask to Buy, a pending Play payment). Nothing is
      // entitled yet and nothing has failed; the store finishes it later.
      if (result === 'pending') return 'pending';
      if (result !== 'purchased') return 'failed';
      if (playSnapshot) {
        const sku = productId.split(':')[0];
        if (playSnapshot.pendingProductIds.includes(sku)) return 'pending';
        return playSnapshot.status === 'active' && playSnapshot.activeProductIds.includes(sku)
          ? 'purchased' : 'unconfirmed';
      }
      try {
        return (await verifyProEntitlement()) ? 'purchased' : 'unconfirmed';
      } catch {
        return 'unconfirmed';
      }
    } finally {
      if (action) finishAndroidAction(action);
    }
  }, [finishAndroidAction, isConfigured, refreshAndroid, storeQueryAvailable, verifyProEntitlement]);

  const value = useMemo<WafraBillingValue>(() => ({
    available: true,
    configured: isConfigured && storeQueryAvailable,
    storeQueryUnavailable: !storeQueryAvailable,
    configurationError: configurationError,
    subscriptionStatus: Platform.OS === 'android' ? androidSubscriptionStatus : statusLabel(subscriptionStatus),
    paywallStatus: proPlacement.state.status,
    onboardingFlowStatus: onboardingPlacement.state.status,
    fetchProOffers,
    purchasePro,
    presentProPaywall,
    presentOnboardingFlow,
    restorePro,
    refresh,
  }), [
    fetchProOffers,
    onboardingPlacement.state.status,
    presentOnboardingFlow,
    presentProPaywall,
    proPlacement.state.status,
    purchasePro,
    refresh,
    restorePro,
    configurationError,
    isConfigured,
    subscriptionStatus,
    androidSubscriptionStatus,
    storeQueryAvailable,
  ]);

  useEffect(() => {
    onValue?.(value);
  }, [onValue, value]);
  // Unmounted (Erase everything un-hydrates the store): its last value must
  // not stand in for the next runtime's.
  useEffect(() => () => onValue?.(null), [onValue]);

  return null;
}

/**
 * Hydrated with a storefront key, before the SDK is configured: what the
 * runtime itself reports until `isConfigured` (checkout and restore are not
 * offered yet, nothing is claimed about Pro, the stored Pro flag stands).
 */
function configuringBilling(configureNow: () => void): WafraBillingValue {
  return {
    ...unavailableBilling,
    available: true,
    presentProPaywall: async () => { throw new Error('SUPERWALL_NOT_CONFIGURED'); },
    presentOnboardingFlow: async () => { throw new Error('SUPERWALL_NOT_CONFIGURED'); },
    configureNow,
  };
}

/**
 * How long after an onboarded launch's first frames the SDK is configured.
 * Configuring preloads the paywalls (web views built on the main thread) and
 * re-checks entitlements; at launch that landed exactly as Home appeared.
 */
export const SUPERWALL_CONFIGURE_DELAY_MS = 2_000;

/**
 * Native monetization root. Superwall supplies storefront products, checkout,
 * restore and entitlements; Wafra's own `/pro` screen is the purchase UI. The
 * remote `pro_upgrade` paywall stays reachable for campaigns but is not what
 * the app presents when someone asks to subscribe.
 */
export function SuperwallBillingProvider({ children }: { children: React.ReactNode }) {
  const { state } = useStore();
  const deviceRegion = useLocales()[0]?.regionCode;
  const key = platformApiKey();
  // The SDK is not even started on an iPhone that cannot run automatic
  // capture: nothing is sold there, so no checkout, hosted paywall or SDK
  // data collection has any business on that phone.
  const available = state.hydrated && key.length > 0 && proUsableOnThisDevice();
  // First run configures at once (onboarding offers checkout); an onboarded
  // launch waits until Home has settled. Either way it happens once.
  const [configure, setConfigure] = useState(false);
  useEffect(() => {
    if (!available || configure) return;
    if (!state.onboarded) {
      setConfigure(true);
      return;
    }
    const task = runAfterFirstFrames(() => setConfigure(true), { delayMs: SUPERWALL_CONFIGURE_DELAY_MS });
    return () => task.cancel();
  }, [available, configure, state.onboarded]);
  const [runtimeValue, setRuntimeValue] = useState<WafraBillingValue | null>(null);
  useEffect(() => {
    if (!available) setRuntimeValue(null);
  }, [available]);
  const configuring = useMemo(() => configuringBilling(() => setConfigure(true)), []);
  const value = !available ? unavailableBilling : runtimeValue ?? configuring;
  const onConfigurationError = useCallback((error: Error) => {
    if (__DEV__) console.warn('[Superwall] configuration failed', error.message);
  }, []);
  const options = useMemo(() => ({
    // expo-superwall 1.4 configures once and has no runtime locale setter.
    // Read the real region before that configuration; never remount the SDK
    // to update locale. Wafra's own purchase UI follows the saved language.
    localeIdentifier: billingLocaleIdentifier(state.language, deviceRegion),
    // Never start collection while native configuration is pending. The
    // runtime checks the current device grant once it can also revoke it.
    eventTrackingBehavior: 'none' as const,
    isExternalDataCollectionEnabled: false,
    enableExperimentalDeviceVariables: false,
    // iOS must NOT observe: SuperwallKit refuses Superwall.shared.purchase()
    // while this is true, logs "You cannot make purchases using
    // Superwall.shared.purchase(_:) while the SuperwallOption
    // shouldObservePurchases is set to true" and returns `cancelled` without
    // ever calling StoreKit, so Wafra's own Pro button could never buy.
    // Wafra buys and restores through the SDK (purchasePro, restorePro) and
    // nothing here observes purchases made outside it. Android is left as it
    // was: its purchase(productId) has no such refusal (superwall-android
    // 2.7.24, Superwall.kt), and its observe-mode behaviour is not changed in
    // this fix.
    shouldObservePurchases: Platform.OS === 'android',
    paywalls: {
      // Off: preloading builds every campaign paywall's web view on the main
      // thread right after launch. Wafra's own /pro screen is the purchase UI
      // and buys and restores through the store directly (purchase,
      // restorePurchases), so nothing there waits on a preloaded paywall; a
      // campaign or onboarding placement loads its paywall when it is shown.
      shouldPreload: false,
      isHapticFeedbackEnabled: true,
    },
  }), [state.language, deviceRegion]);

  /*
    ONE tree shape for the app below, before and after hydration and before
    and after the SDK is configured. The app used to sit inside
    SuperwallProvider/SuperwallRuntime once `available` turned true and inside
    a bare context provider before, so hydration changed the element type at
    its position and React remounted everything under it (the router, the
    lock, onboarding, toasts) exactly as Home appeared. The SDK now sits beside
    the app and publishes its billing value up; only the value changes.
  */
  return (
    <>
      <LocalCaptureLeaseSync />
      {Platform.OS === 'android' && <ComplimentaryRefresh />}
      {available && configure ? (
        <SuperwallProvider
          apiKeys={{ ios: IOS_API_KEY, android: ANDROID_API_KEY }}
          options={options}
          onConfigurationError={onConfigurationError}>
          <SuperwallRuntime onValue={setRuntimeValue} />
        </SuperwallProvider>
      ) : null}
      <WafraBillingContext.Provider value={value}>
        {children}
      </WafraBillingContext.Provider>
    </>
  );
}
