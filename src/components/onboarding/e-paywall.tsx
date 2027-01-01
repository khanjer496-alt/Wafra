/**
 * E9 · The paywall (ink), with the person's pattern behind it.
 *
 * It sells exactly what Pro gates — capture that runs by itself — tied to
 * what they just set up (their watched category's limit, their reminders),
 * and it is honest about the trial: Wafra's own free days from first launch,
 * no card, and at the end automatic capture pauses, nothing is charged and
 * the ledger stays (purchases.ts). No "we remind you" step: the app sends no
 * trial-ending reminder, so none is promised.
 *
 * Plans come from the real billing layer (Superwall via useWafraBilling):
 * the storefront's own price strings, the same purchase call, legal-link and
 * outcome handling as the Pro screen. A plan the store did not return is
 * shown as unavailable, never at a guessed price. The free option
 * is always there and never needs the store: it is pinned with Restore under
 * the scroll, so it is whole on every phone, while the purchase button stays
 * after its price, terms and legal links. On a short screen, or at larger
 * text, everything above that button is drawn tighter (useTightPaywall).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Easing, Linking, Platform, StyleSheet, useWindowDimensions, View, type ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  E_GUTTER, EBody, EHeadline, EStepFrame, ETextAction, fitPatternTile, paywallPatternTile, useTightPaywall,
} from '@/components/onboarding/e-frame';
import { STEP_ARRIVE_DELAY_MS, useStepPhase } from '@/components/onboarding/e-motion';
import { PATTERN_MOSAIC_TOP } from '@/components/onboarding/e-pattern';
import { useWafraBilling, type ProPlanOffer, type ProPurchaseOutcome } from '@/components/superwall-billing-context';
import { ThemedText } from '@/components/themed-text';
import { EButton } from '@/components/ui/band/e-button';
import { Icon } from '@/components/ui/icon';
import { CoinToken } from '@/components/ui/coins/coin-token';
import { COIN_MOVE, COIN_RISE, nativeDriver, useAnimatedNumber } from '@/components/ui/coins/coin-motion';
import { PatternMosaic } from '@/components/ui/pattern-mosaic';
import { Pressable } from '@/components/ui/pressable';
import { BandLayout, PatternPalette, type BandPalette } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useMotionPreference } from '@/hooks/use-reduced-motion';
import { t, tf } from '@/lib/i18n';
import { trialTimeline } from '@/lib/onboarding-e';
import { freeCaptureCopy } from '@/lib/free-capture-copy';
import { onboardingECopy } from '@/lib/onboarding-e-copy';
import { compactPattern, patternSize, type PatternTile } from '@/lib/pattern';
import { configuredPublicUrl } from '@/lib/public-links';
import { PLAN_ORDER, planChargeTimingKey, planLabel, planPeriod, subscribeLabel } from '@/lib/pro-plans';
import { useCheckoutUsage, usePlayPriceRefresh } from '@/hooks/use-checkout-usage';
import { billingStore, proUsableOnThisDevice, type ProPlan } from '@/lib/purchases';

/** How strongly the pattern shows behind the paywall's words, per scheme. */
const BACKDROP_LIGHT = 0.42;
const BACKDROP_DARK = 0.62;
export function paywallBackdropOpacity(scheme: 'light' | 'dark'): number {
  return scheme === 'dark' ? BACKDROP_DARK : BACKDROP_LIGHT;
}
/** The backdrop's top, under the safe area: just below the header's 52pt row. */
export const PAYWALL_BACKDROP_TOP = 56;

type Notice = { title: string; body: string; tone?: 'neutral' } | null;

/**
 * The Pro screen's purchase rules, for onboarding: refuse before the store is
 * asked when the legal links or the storefront are missing, and report the
 * store's answer literally — a cancellation is not a failure, a deferred
 * approval is not a purchase.
 */
function useOnboardingCheckout(enabled: boolean, onPurchased: () => void) {
  const { billing, prices } = useCheckoutUsage(useWafraBilling(), 'paywall_onboarding', enabled && proUsableOnThisDevice());
  const store = billingStore();
  const billingRef = useRef(billing);
  billingRef.current = billing;
  // Onboarding skips this step on an iPhone that cannot run automatic capture
  // (onboarding-gate); if it is ever drawn there, it still offers nothing.
  const checkoutReady = proUsableOnThisDevice() && billing.available && billing.configured;
  const [offers, setOffers] = useState<ProPlanOffer[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [plan, setPlan] = useState<ProPlan>('yearly');
  const [busy, setBusy] = useState<'purchase' | 'restore' | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const latch = useRef(false);
  const request = useRef(0);
  const legalReady = configuredPublicUrl('privacyPolicyUrl') !== null && configuredPublicUrl('termsOfUseUrl') !== null;

  const load = useCallback(async () => {
    if (!enabled || !checkoutReady) { setState('unavailable'); return; }
    const id = ++request.current;
    setState('loading');
    setOffers([]);
    const loaded = await billingRef.current.fetchProOffers().catch(() => [] as ProPlanOffer[]);
    if (id !== request.current) return;
    prices(loaded);
    setOffers(loaded);
    setState(loaded.length > 0 ? 'ready' : 'unavailable');
    setPlan((current) => loaded.some((offer) => offer.plan === current) ? current
      : PLAN_ORDER.find((candidate) => loaded.some((offer) => offer.plan === candidate)) ?? current);
  }, [checkoutReady, enabled, prices]);

  useEffect(() => {
    void load();
    return () => { request.current += 1; };
  }, [load]);
  usePlayPriceRefresh(enabled && checkoutReady && !busy && state === 'unavailable', load);

  const selected = state === 'ready' ? offers.find((offer) => offer.plan === plan) ?? null : null;

  const purchase = async () => {
    if (latch.current) return;
    setNotice(null);
    if (!legalReady) { setNotice({ title: t('purchaseUnavailable'), body: t('purchaseLegalMissingBody') }); return; }
    if (!checkoutReady) {
      setNotice({ title: t('purchaseUnavailable'), body: billing.configurationError ? t('purchaseFailedBody') : t(store === 'appStore' ? 'playOnlyBodyIos' : 'playOnlyBody') });
      return;
    }
    if (!selected) { setNotice({ title: t('priceUnavailable'), body: t('priceUnavailableBody') }); return; }
    latch.current = true;
    setBusy('purchase');
    let outcome: ProPurchaseOutcome;
    try {
      outcome = await billing.purchasePro(selected.productId, selected);
    } catch {
      outcome = 'failed';
    } finally {
      latch.current = false;
      setBusy(null);
    }
    if (outcome === 'cancelled') { setNotice({ title: '', body: t('purchaseNotCompleted'), tone: 'neutral' }); return; }
    if (outcome === 'purchased') { onPurchased(); return; }
    if (outcome === 'pending') { setNotice({ title: t('purchasePendingTitle'), body: t('purchasePendingBody') }); return; }
    if (outcome === 'unavailable') {
      if (store === 'play') {
        setOffers([]);
        setState('unavailable');
      }
      setNotice({ title: t('purchaseUnavailable'), body: t(store === 'appStore' ? 'playOnlyBodyIos' : 'playOnlyBody') });
      return;
    }
    setNotice({ title: t('purchaseFailed'), body: t('purchaseFailedBody') });
  };

  const restore = async () => {
    if (latch.current) return;
    setNotice(null);
    if (!checkoutReady) { setNotice({ title: t('restoreFailed'), body: t('restoreFailedBody') }); return; }
    latch.current = true;
    setBusy('restore');
    let restored: boolean | null;
    try {
      restored = await billing.restorePro();
    } catch {
      restored = null;
    } finally {
      latch.current = false;
      setBusy(null);
    }
    if (restored === null) setNotice({ title: t('restoreFailed'), body: t('restoreFailedBody') });
    else if (!restored) setNotice({ title: t('noPurchaseFound'), body: t('noPurchaseFoundBody') });
    else onPurchased();
  };

  return { checkoutReady, offers, state, plan, setPlan, selected, busy, notice, setNotice, purchase, restore, load };
}

function PlanCard({ offer, plan, selected, onPress, palette, tight }: {
  offer: ProPlanOffer | null;
  plan: ProPlan;
  selected: boolean;
  onPress: () => void;
  palette: BandPalette;
  tight: boolean;
}) {
  const label = planLabel(plan);
  const period = planPeriod(plan);
  const largeText = useLargeTextLayout();
  if (!offer) {
    return <View accessible accessibilityLabel={`${label}. ${t('priceUnavailable')}`}
      style={[styles.plan, tight && styles.planTight, styles.planWrap, { borderColor: palette.rule }]} testID={`onboarding-plan-${plan}-unavailable`}>
      <ThemedText type="smallBold" style={{ color: palette.text }}>{label}</ThemedText>
      <ThemedText type="meta" style={{ color: palette.textSecondary }}>{t('priceUnavailable')}</ThemedText>
    </View>;
  }
  return <Pressable accessibilityRole="radio" accessibilityState={{ selected, checked: selected }}
    accessibilityLabel={`${label} · ${offer.priceString} ${period}`} testID={`onboarding-plan-${plan}`}
    onPress={onPress}
    style={({ pressed }) => [styles.plan, tight && styles.planTight, largeText && styles.planStack, {
      borderColor: selected ? palette.statusOk : palette.rule,
      borderWidth: selected ? 2 : 1.5,
      backgroundColor: selected ? palette.statusOkSoft : palette.card,
      opacity: pressed ? 0.7 : 1,
    }]}>
    <View style={[styles.radio, { borderColor: selected ? palette.accent : palette.textSecondary,
      backgroundColor: selected ? palette.accent : 'transparent' }]}>
      {selected ? <Icon name="check" size={15} color={palette.onAccent} strokeWidth={2.6} /> : null}
    </View>
    <ThemedText type="smallBold" style={{ color: palette.text }}>{label}</ThemedText>
    {/* The rest of the row: sized to its own words it came out a hair too narrow, and a short price broke onto two lines. */}
    <View style={[styles.price, largeText && styles.priceStack]}>
      <ThemedText type="smallBold" tabular style={[styles.priceAmount, { color: palette.text }]}>{offer.priceString}</ThemedText>
      <ThemedText type="meta" style={{ color: palette.textSecondary }}>{period}</ThemedText>
    </View>
  </Pressable>;
}

/**
 * What the decoration draws, in a 46 × 50 box: the category tile at the bottom
 * start, two coins already resting at its foot (the tray), and room above the
 * tile for the next coin to fall through in plain sight.
 */
const DROP_TILE = 30;
const DROP_COIN = 12;
const DROP_ROOM = 20;
const TRAY_COIN = 12;
const KEEPS_WIDTH = 46;
const KEEPS_HEIGHT = DROP_ROOM + DROP_TILE;
/** The falling coin starts wholly above the tile and lands centred on its face. */
const COIN_START = (DROP_TILE - DROP_COIN) / 2;
const COIN_FALL = DROP_ROOM + (DROP_TILE - DROP_COIN) / 2;
/** One coin's fall, its sinking into the tile, then a rest before the next. */
const FALL_MS = 620;
const SINK_MS = 240;
const REST_MS = 1500;
/** The still frame (Reduce Motion, paused, in the background): the next coin poised above the tile. */
const STILL = 0.2;
/** Where it sits: inside the 52pt top row, clear of the backdrop that starts 56pt down. */
const KEEPS_TOP = 3;
/**
 * Nothing watched: an example tile, the "other" category's glyph. It names
 * no category of theirs and carries no figure.
 */
const EXAMPLE_TILE: PatternTile = { key: 'watch:example', group: 'watch', kind: 'glyph', col: 0, row: 0,
  color: 'sand', mark: 'green', category: 'other', order: 0 };

/**
 * What Pro keeps doing, as a quiet loop in the header's corner: a coin
 * falls onto their own watched category's tile (the one in their pattern)
 * and sinks into it, one at a time, beside the coins it has already taken —
 * the way each alert lands by itself. Decoration only: hidden
 * from assistive tech, untouchable, a fixed size so nothing around it moves.
 * It holds still under Reduce Motion or a screen reader, while a purchase or
 * restore is busy, and while the app is not in the foreground; core Animated
 * on the native driver, stopped when it unmounts.
 */
export function KeepsGoing({ tile, paused }: { tile: PatternTile | null; paused: boolean }) {
  const { ready, reducedMotion } = useMotionPreference();
  const drop = useAnimatedNumber(STILL);
  const sink = useAnimatedNumber(0);
  const dip = useAnimatedNumber(0);
  useEffect(() => {
    const rest = () => { drop.setValue(STILL); sink.setValue(0); dip.setValue(0); };
    if (reducedMotion || !ready || paused) { rest(); return; }
    let loop: Animated.CompositeAnimation | null = null;
    const start = () => {
      if (loop) return;
      drop.setValue(0);
      sink.setValue(0);
      dip.setValue(0);
      loop = Animated.loop(Animated.sequence([
        Animated.timing(drop, { toValue: 1, duration: FALL_MS, easing: Easing.in(Easing.quad), useNativeDriver: nativeDriver }),
        // The coin lands on the tile's face and sinks into it; the tile takes it with a small dip.
        Animated.parallel([
          Animated.timing(sink, { toValue: 1, duration: SINK_MS, easing: Easing.in(Easing.quad), useNativeDriver: nativeDriver }),
          Animated.sequence([
            Animated.timing(dip, { toValue: 1, duration: 90, useNativeDriver: nativeDriver }),
            Animated.spring(dip, { toValue: 0, ...COIN_RISE, useNativeDriver: nativeDriver }),
          ]),
        ]),
        Animated.delay(REST_MS),
        Animated.timing(drop, { toValue: 0, duration: 0, useNativeDriver: nativeDriver }),
        Animated.timing(sink, { toValue: 0, duration: 0, useNativeDriver: nativeDriver }),
      ]));
      loop.start();
    };
    const stop = () => {
      loop?.stop();
      loop = null;
      rest();
    };
    if (AppState.currentState !== 'background') start();
    const subscription = AppState.addEventListener('change', (next) => { if (next === 'active') start(); else stop(); });
    return () => {
      subscription.remove();
      stop();
    };
  }, [dip, drop, paused, ready, reducedMotion, sink]);
  const paint = useMemo(() => ({
    coin: {
      opacity: Animated.multiply(
        drop.interpolate({ inputRange: [0, 0.08, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
        sink.interpolate({ inputRange: [0, 1], outputRange: [1, 0], extrapolate: 'clamp' })),
      transform: [
        { translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [0, COIN_FALL] }) },
        { scale: sink.interpolate({ inputRange: [0, 1], outputRange: [1, 0.4], extrapolate: 'clamp' }) },
      ],
    },
    tile: {
      transform: [
        { translateY: dip.interpolate({ inputRange: [0, 1], outputRange: [0, 3] }) },
        { scale: dip.interpolate({ inputRange: [0, 1], outputRange: [1, 0.95] }) },
      ],
    },
  }), [dip, drop, sink]);
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
    style={styles.keepsGoing} testID="onboarding-paywall-keeps-going">
    <Animated.View style={[styles.dropTile, paint.tile]} testID="onboarding-paywall-keeps-going-tile">
      <PatternMosaic tiles={[tile ?? EXAMPLE_TILE]} tile={DROP_TILE} compact accessibilityLabel="" />
    </Animated.View>
    {/* The tray: coins this tile has already taken, resting at its foot. */}
    <View style={[styles.trayCoin, { start: DROP_TILE - TRAY_COIN / 2 }]}><CoinToken size={TRAY_COIN} /></View>
    <View style={[styles.trayCoin, { start: DROP_TILE + TRAY_COIN / 3 }]}><CoinToken size={TRAY_COIN} /></View>
    {/* Drawn last, over the tile: the coin falls in plain sight and lands on the tile's face. */}
    <Animated.View style={[styles.dropCoin, paint.coin]} testID="onboarding-paywall-keeps-going-coin">
      <CoinToken size={DROP_COIN} />
    </Animated.View>
  </View>;
}

/**
 * The backdrop arriving from the pattern reveal (same ink band, no wipe):
 * it starts where the reveal's mosaic stood (PATTERN_MOSAIC_TOP), at full
 * strength, and once the reveal's words have gone it rises the difference and
 * dims into its place behind the paywall's words. Read once, when the paywall
 * appears. Where the paywall draws the pattern smaller than the reveal did
 * (`revealScale` over 1), it also shrinks to its own size from the reveal's,
 * held at the corner the words start from. Otherwise (Reduce Motion, a screen
 * reader, or from anywhere else) it is simply dimmed in its place and fades
 * with the step.
 */
function useBackdropSettle(fromPattern: boolean, dim: number, revealScale: number, rtl: boolean) {
  const { ready, reducedMotion } = useMotionPreference();
  const [settling] = useState(() => fromPattern && ready && !reducedMotion);
  const settle = useAnimatedNumber(settling ? 0 : 1);
  useEffect(() => {
    if (!settling) return;
    const run = Animated.sequence([Animated.delay(STEP_ARRIVE_DELAY_MS),
      Animated.spring(settle, { toValue: 1, ...COIN_MOVE, useNativeDriver: nativeDriver })]);
    run.start();
    return () => { run.stop(); settle.setValue(1); };
  }, [settle, settling]);
  return useMemo(() => ({
    settling,
    place: { transform: [{ translateY: settle.interpolate({ inputRange: [0, 1],
      outputRange: [PATTERN_MOSAIC_TOP - PAYWALL_BACKDROP_TOP, 0] }) }] },
    dimming: {
      opacity: settling ? settle.interpolate({ inputRange: [0, 1], outputRange: [1, dim], extrapolate: 'clamp' }) : dim,
      ...(settling && revealScale !== 1 ? {
        transformOrigin: rtl ? 'right top' : 'left top',
        transform: [{ scale: settle.interpolate({ inputRange: [0, 1], outputRange: [revealScale, 1] }) }],
      } : null),
    },
  }), [dim, revealScale, rtl, settle, settling]);
}

export function PaywallStep({ tiles, watchedCategory, remindersOn, trialDays, trialStartTs = 0, captureOn, onFinish, onBack, onClose, preview, finishing,
  arrivedFrom = null }: {
  tiles: readonly PatternTile[];
  /** The first watched category's name, if they set a limit. */
  watchedCategory: string | null;
  /** Whether notifications for reminders were allowed. */
  remindersOn: boolean;
  /** Whole free days left (trialDaysLeft), 0 when the trial is over. */
  trialDays: number;
  trialStartTs?: number;
  /** Whether automatic capture is actually on for this person right now. */
  captureOn: boolean;
  /** Leave onboarding: after a purchase, a restore, or the free days. */
  onFinish: () => void;
  onBack?: () => void;
  onClose?: () => void;
  /** The Settings preview never buys. */
  preview: boolean;
  finishing: boolean;
  /**
   * The step this one arrived from, while it is still fading (the gate's
   * leaving step). From the pattern reveal, the backdrop starts as that
   * step's mosaic — same place, full strength — and settles up into its
   * dimmed place, so the picture never vanishes and comes back.
   */
  arrivedFrom?: string | null;
}) {
  const language = useLanguage();
  const words = onboardingECopy(language);
  const band = useBand('home');
  const { width } = useWindowDimensions();
  const tight = useTightPaywall();
  // Packed as Home's header draws it, so the backdrop is the picture they will land on.
  const backdrop = compactPattern(tiles);
  const tile = paywallPatternTile(width, backdrop.rows, tight);
  const backdropSize = patternSize(tile, Math.max(2, Math.round((tile * 6) / 52)), backdrop.columns, backdrop.rows);
  const watchTile = tiles.find((item) => item.group === 'watch') ?? null;
  const insets = useSafeAreaInsets();
  // The step layer's fade (in the gate), so the drawings outside the frame arrive and leave with it.
  const phase = useStepPhase();
  const checkout = useOnboardingCheckout(!preview, onFinish);
  // After the checkout's own state (its hooks keep their order).
  const dim = paywallBackdropOpacity(band.scheme);
  // Restore is tapped on the row pinned under the scroll, and its answer lands up in the offer; the note after a
  // cancelled purchase lands under the button. Either can be below the visible part, so the offer is scrolled to
  // its end, where the answer, the legal links and the purchase button are all in view. At the accessibility
  // sizes that row is in the scroll too, below the answer, and nothing moves.
  const scroll = useRef<ScrollView>(null);
  const { reducedMotion } = useMotionPreference();
  const largeText = useLargeTextLayout();
  const showAnswer = () => { if (!largeText) scroll.current?.scrollToEnd({ animated: !reducedMotion }); };
  const backdrop_ = useBackdropSettle(arrivedFrom === 'pattern', dim, fitPatternTile(width, 52) / tile, language === 'ar');
  const now = Date.now();
  const freePeriod = freeCaptureCopy(trialStartTs, language, now);
  const timeline = trialTimeline(freePeriod.endAtMs !== null && freePeriod.endAtMs <= now ? 0 : trialDays);
  const freeStatus = freePeriod.endLabel ? words.freeUntil(freePeriod.endLabel) : freePeriod.status;
  const store = billingStore();
  const privacyUrl = configuredPublicUrl('privacyPolicyUrl');
  const termsUrl = configuredPublicUrl('termsOfUseUrl');
  const colors = PatternPalette[band.scheme].fill;
  const sheetActions = { ...band, onBand: band.text };
  const busy = checkout.busy !== null || finishing;
  // Free access runs from first launch. This button never starts a new three-day period.
  const freeLabel = timeline.length > 0 ? words.keepFree : words.continueFree;
  const captureStatus = captureOn ? words.trialTodayBody : words.trialTodayBodyOff;
  // Without a Pro button (the web, a store that is not there), the free way on
  // is the screen's one action, so it is drawn as one rather than as a link.
  const proShown = checkout.state !== 'unavailable';
  const openLegal = (url: string) => {
    void Linking.openURL(url).catch(() => checkout.setNotice({ title: t('legalLinkFailed'), body: t('legalLinkFailedBody') }));
  };
  return <View style={styles.root}>
    {/* Both drawings sit outside EStepFrame, so they take the step's own fade (phase.paint): they
        arrive with the words, after the pattern step's mosaic has gone, and leave with them. */}
    <Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
      style={[styles.behind, { top: insets.top + PAYWALL_BACKDROP_TOP },
        backdrop_.settling && !phase.leaving ? backdrop_.place : phase.paint]} testID="onboarding-paywall-backdrop">
      <View style={styles.behindFrame}>
        {/* Dimmed behind the words; the dark band needs more of it for the tiles to stay visible. */}
        <Animated.View style={backdrop_.dimming} testID="onboarding-paywall-backdrop-dim">
          <PatternMosaic tiles={tiles} tile={tile} compact accessibilityLabel="" />
        </Animated.View>
      </View>
    </Animated.View>
    {/* In the header's own room, beside the back control and above the backdrop: out of the
        scrolling column, so the price, plans, terms and buttons sit exactly where they would without it. */}
    <Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
      style={[styles.behind, { top: insets.top + KEEPS_TOP }, phase.paint]} testID="onboarding-paywall-corner">
      <View style={[styles.keepsFrame, onClose ? styles.keepsBesideClose : null]}>
        {/* A bank alert becomes a categorized entry. Decorative marks only,
            never an amount or a bank identity. The coin uses the existing motion preferences. */}
        <View style={styles.captureScene} testID="onboarding-capture-scene">
          <View style={[styles.alertCard, { backgroundColor: band.tile, borderColor: band.bandRule }]}>
            <View style={[styles.bankStamp, { backgroundColor: colors.ochre }]}>
              <Icon name="bank" size={16} color={band.band} />
            </View>
            <View style={styles.alertLines}>
              <View style={[styles.alertLine, { width: 26, backgroundColor: band.onBand }]} />
              <View style={[styles.alertLine, { width: 17, backgroundColor: band.onBandSecondary }]} />
            </View>
          </View>
          <View style={styles.route}>
            {[0, 1, 2].map((n) => <View key={n} style={[styles.dot, { backgroundColor: band.bandMark }]} />)}
            <Icon name="chevron-right" color={band.accentOnBand} size={15} strokeWidth={2.4} />
          </View>
          <KeepsGoing tile={watchTile} paused={busy} />
        </View>
      </View>
    </Animated.View>
    <EStepFrame palette={band} step={null} onBack={onBack} onClose={onClose} backDisabled={busy} testID="onboarding-paywall"
      contentStyle={{ paddingTop: backdropSize.height + (tight ? 12 : 18), gap: tight ? 6 : 8 }} pinActions="footer" scrollRef={scroll}
      footer={<View style={proShown ? styles.freeRow : styles.freeColumn}>
        {proShown ? <ETextAction palette={band} label={freeLabel} onPress={onFinish} disabled={busy} style={styles.freeAction}
          testID="onboarding-paywall-free" />
          : <EButton palette={band} color={{ fill: band.accent, text: band.onAccent }} label={freeLabel}
            onPress={onFinish} disabled={busy} testID="onboarding-paywall-free" />}
        {Platform.OS !== 'web' && !preview ? <ETextAction palette={band} label={t('restorePurchase')}
          onPress={() => void checkout.restore()} disabled={busy} style={styles.freeAction} testID="onboarding-paywall-restore" /> : null}
      </View>}>
      <EHeadline palette={band} size={tight ? 30 : 34}>{words.paywallTitle}</EHeadline>
      <EBody palette={band} style={[styles.summary, tight && styles.summaryTight]}>{words.paywallBody(watchedCategory, remindersOn)}</EBody>
      {timeline.length > 0 ? <View style={[styles.timeline, { backgroundColor: band.tile }]} accessible
        accessibilityLabel={`${words.trialTimelineLabel}. ${words.trialToday}: ${captureStatus} ${freeStatus} ${words.afterFree}`}
        testID="onboarding-trial-timeline">
        <ThemedText type="smallBold" style={[styles.fine, { color: band.accentOnBand }]}>{freeStatus}</ThemedText>
        <ThemedText type="meta" style={[styles.fine, { color: band.onBand }]}>{`${captureStatus} ${words.afterFree}`}</ThemedText>
      </View> : <ThemedText type="small" style={{ color: band.onBand }}>{`${freePeriod.status} ${freePeriod.after}`}</ThemedText>}
      <View style={[styles.offer, { backgroundColor: band.sheet }]} testID="onboarding-offer">
        <View style={styles.offerHeader}>
          <ThemedText type="heading" accessibilityRole="header" style={[styles.offerName, { color: band.text }]}>
            {t('wafraPro')}
          </ThemedText>
          <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.shapes}>
            <View style={[styles.quarter, { backgroundColor: colors.ochre }]} />
            <View style={[styles.circle, { backgroundColor: colors.clay }]} />
            <View style={[styles.half, { backgroundColor: colors.green }]} />
          </View>
        </View>
        {checkout.state === 'loading' ? <View style={styles.loading} testID="onboarding-plans-loading">
          <ThemedText type="meta" accessibilityLiveRegion="polite" style={{ color: band.textSecondary }}>{t('priceLoading')}</ThemedText>
        </View>
          : checkout.state === 'ready' ? <>
            <View style={styles.plans} accessibilityRole="radiogroup" testID="onboarding-plans">
              {PLAN_ORDER.map((plan) => <PlanCard key={plan} plan={plan} palette={band} tight={tight}
                offer={checkout.offers.find((offer) => offer.plan === plan) ?? null}
                selected={checkout.plan === plan} onPress={() => checkout.setPlan(plan)} />)}
            </View>
            {checkout.selected ? <ThemedText type="meta" style={[styles.terms, { color: band.textSecondary }]}>
              {tf(planChargeTimingKey(checkout.plan), { price: checkout.selected.priceString })}
              {' '}
              {store === 'appStore' ? t('subscriptionRenewalTermsIos') : store === 'play' ? t('subscriptionRenewalTermsAndroid') : t('proStoreConfirmsPrice')}
            </ThemedText> : null}
          </> : <View testID="onboarding-plans-unavailable">
            <ThemedText type="meta" style={{ color: band.textSecondary }}>
              {checkout.checkoutReady ? t('priceUnavailableBody') : t(store === 'appStore' ? 'playOnlyBodyIos' : 'playOnlyBody')}
            </ThemedText>
          </View>}
        {checkout.checkoutReady && checkout.state !== 'loading' && checkout.offers.length < PLAN_ORDER.length
          ? <ETextAction palette={sheetActions} label={t('retryPrices')}
            onPress={() => void checkout.load()} disabled={busy || preview} testID="onboarding-plans-retry" />
          : null}
        {checkout.notice && checkout.notice.tone !== 'neutral' ? <View accessibilityRole="alert" accessibilityLiveRegion="polite"
          onLayout={showAnswer} style={[styles.notice, { backgroundColor: band.card }]} testID="onboarding-paywall-notice">
          <ThemedText type="smallBold" style={{ color: band.text }}>{checkout.notice.title}</ThemedText>
          <ThemedText type="meta" style={{ color: band.textSecondary }}>{checkout.notice.body}</ThemedText>
        </View> : null}
        {privacyUrl || termsUrl ? <View style={styles.legal}>
          {privacyUrl ? <Pressable accessibilityRole="link" accessibilityLabel={t('privacyPolicy')}
            onPress={() => openLegal(privacyUrl)} style={styles.legalLink}>
            <ThemedText type="meta" style={{ color: band.text }}>{t('privacyPolicy')}</ThemedText>
          </Pressable> : null}
          {termsUrl ? <Pressable accessibilityRole="link" accessibilityLabel={t('termsOfUse')}
            onPress={() => openLegal(termsUrl)} style={styles.legalLink}>
            <ThemedText type="meta" style={{ color: band.text }}>{t('termsOfUse')}</ThemedText>
          </Pressable> : null}
        </View> : null}
        {proShown ? <EButton palette={band}
          color={{ fill: band.accent, text: band.onAccent }}
          label={checkout.busy === 'purchase' ? t('purchaseInProgress') : checkout.selected
            ? subscribeLabel(checkout.selected.plan, checkout.selected.priceString) : t('priceLoading')}
          onPress={() => void checkout.purchase()} disabled={busy || preview || !checkout.selected} busy={checkout.busy === 'purchase'}
          testID="onboarding-paywall-pro" /> : null}
        {proShown && checkout.notice?.tone === 'neutral' ? <ThemedText type="meta" testID="onboarding-paywall-purchase-note"
          accessibilityLiveRegion="polite" onLayout={showAnswer} style={[styles.purchaseNote, { color: band.textSecondary }]}>
          {checkout.notice.body}</ThemedText> : null}
      </View>
    </EStepFrame>
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, width: '100%' },
  behind: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  // EStepFrame's own column (560 wide at most, its gutter), so the backdrop starts where the words start.
  behindFrame: { width: '100%', maxWidth: 560, paddingHorizontal: E_GUTTER, alignItems: 'flex-start' },
  keepsGoing: { width: KEEPS_WIDTH, height: KEEPS_HEIGHT },
  keepsFrame: { width: '100%', maxWidth: 560, paddingHorizontal: E_GUTTER, alignItems: 'flex-end' },
  // The close control (the Settings preview) keeps the end corner; the drawing sits just inside it.
  keepsBesideClose: { paddingEnd: E_GUTTER + 44 },
  dropCoin: { position: 'absolute', top: 0, start: COIN_START },
  dropTile: { position: 'absolute', top: DROP_ROOM, start: 0 },
  trayCoin: { position: 'absolute', top: KEEPS_HEIGHT - TRAY_COIN },
  captureScene: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  alertCard: { flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 12, borderWidth: 1,
    padding: 6, paddingEnd: 10, transform: [{ rotate: '-5deg' }] },
  bankStamp: { width: 24, height: 24, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  alertLines: { gap: 5 },
  alertLine: { height: 3, borderRadius: 2 },
  route: { flexDirection: 'row', gap: 3, alignItems: 'center' },
  dot: { height: 3, width: 3, borderRadius: 2 },
  offer: { marginHorizontal: -12, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14,
    borderRadius: BandLayout.sheetRadius, gap: 6, marginTop: 4 },
  offerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 2 },
  offerName: { flexShrink: 1 },
  shapes: { flexDirection: 'row', gap: 3 },
  circle: { height: 18, width: 18, borderRadius: 9 },
  quarter: { height: 18, width: 18, borderTopStartRadius: 18 },
  half: { height: 18, width: 18, borderTopEndRadius: 9, borderBottomEndRadius: 9 },
  freeRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-evenly' },
  // The longest pair ("Continue without Pro", "Restore purchase") still shares one row on a 360pt phone.
  freeAction: { paddingHorizontal: 8 },
  freeColumn: { paddingTop: 8 },
  summary: { fontSize: 16, lineHeight: 22 },
  summaryTight: { fontSize: 15, lineHeight: 20 },
  // As wide as the offer below it, its words on the same edge as the headline's.
  timeline: { marginHorizontal: -12, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, gap: 2 },
  fine: { fontSize: 13, lineHeight: 18 },
  // Half a point under `meta`: on a 390pt phone the terms keep to four lines, without a last word on a fifth.
  terms: { fontSize: 12.5, lineHeight: 17 },
  // Reserve room for both plans and the renewal notice while Superwall fetches prices.
  loading: { minHeight: 180, justifyContent: 'center', alignItems: 'center' },
  plans: { flexDirection: 'column', gap: 6 },
  plan: { width: '100%', minHeight: 48, flexDirection: 'row', alignItems: 'center',
    borderRadius: 16, paddingHorizontal: 14, paddingVertical: 7, gap: 10, borderWidth: 1.5 },
  planTight: { minHeight: 44 },
  planWrap: { flexWrap: 'wrap', justifyContent: 'space-between' },
  planStack: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
  price: { flexGrow: 1, flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: 5, maxWidth: '100%',
    alignItems: 'baseline', justifyContent: 'flex-end' },
  priceStack: { flexGrow: 0, flexDirection: 'column', alignItems: 'flex-start' },
  priceAmount: { fontSize: 17, lineHeight: 22 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  purchaseNote: { textAlign: 'center' },
  notice: { borderRadius: 16, padding: 14, gap: 4 },
  legal: { flexDirection: 'row', flexWrap: 'wrap', gap: 24, justifyContent: 'center', marginVertical: -4 },
  legalLink: { minHeight: 44, maxWidth: '100%', flexShrink: 1, justifyContent: 'center' },
});
