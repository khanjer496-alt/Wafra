/**
 * Home v3's hero on the ink band: "Spent in <Month>" as the band's one big
 * figure, a small chip with the trend against the same days of last month,
 * the month's spending as a thin line, and In · Net under it. Every amount
 * comes from the shared projections (summarizeMonth, home-hero.ts); nothing
 * here adds money up.
 *
 * - Tap the heading to change the reporting period across screens.
 * - Three ranked categories are visible. Tap the amount or See all to expand
 *   the list, or a category or daily bar to inspect its payments.
 * - Swipe it sideways (or the chevron, or the increment/decrement actions):
 *   the card turns over (rotateY) to last month and back. Local to Home; the
 *   app's period does not change.
 * - The line draws itself once and the trend arrow flips into place, on one
 *   native-driven clock, after Home can be seen.
 * - It leans a few degrees with the phone when this build has the motion
 *   sensor (use-device-tilt.ts).
 *
 * Reduce Motion or a screen reader: everything in place, turns are instant,
 * no tilt. Decorative drawings are hidden from assistive tech; the card
 * speaks "Spent in October, AED 1,234.00, up 12% versus the same days of
 * September. In AED …. Net …".
 */
import { SpringPressable } from '@/components/ui/spring-pressable';
import { tapped } from '@/lib/haptics';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { HomeSparkline } from '@/components/home/home-sparkline';
import { ThemedText } from '@/components/themed-text';
import { BandFigure, figureEms } from '@/components/ui/band/band-figure';
import { HomeCategoryBreakdown } from '@/components/home/home-category-breakdown';
import { HomeWeekBars, HomeWeekChange } from '@/components/home/home-week-bars';
import { COIN_RISE_CURVE, coinTrack, nativeDriver, useCoinClock, useCoinRun, type CoinCurve, type CoinNode, type CoinRun } from '@/components/ui/coins/coin-motion';
import { Icon } from '@/components/ui/icon';
import { Fonts, MaxContentWidth, type BandPalette } from '@/constants/theme';
import { useAppActive } from '@/hooks/use-app-active';
import { useDeviceTilt } from '@/hooks/use-device-tilt';
import { useMotionPreference } from '@/hooks/use-reduced-motion';
import { useMoneyFormat } from '@/hooks/use-money-format';
import { homeCopy } from '@/lib/home-copy';
import { adjacentSpendRanges, type HeroMonthSeries, type recentSpending } from '@/lib/home-hero';
import { isRTL } from '@/lib/i18n';
import type { MonthSummary } from '@/lib/insights';
import { type LedgerMoneySpec } from '@/lib/ledger-money';
import type { Period } from '@/lib/period';
import { homeSummaryCopy } from '@/lib/reference-copy';
import type { Budget, CategoryId } from '@/lib/types';

export interface HeroMonth {
  key: string;
  /** "October" (with its year when it is not this year's). */
  name: string;
  /** The month its trend compares against, named the same way. */
  comparedName: string;
  /** The month's summarizeMonth: Spent, In and the categories. */
  summary: MonthSummary;
  series: HeroMonthSeries;
}

type Face = 'current' | 'previous';

/** The card's inner padding; the figure fits the band less this on each side. */
const PAD = 16;
const BAND_GUTTER = 20;
/** The line opens over this long, easing out. */
const LINE_MS = 650;
/** The trend arrow flips in once the line is most of the way across. */
const ARROW_AT = 380;
/** A sideways drag past this turns the card. */
const SWIPE_DISTANCE = 48;
/** Half a turn each way (edge-on in the middle, where the face changes). */
const HALF_TURN_MS = 100;

/** An ease-out from 0 to 1 over `ms`, as a coin-clock curve (sampled, thinned by eye). */
function easeOutCurve(ms: number): CoinCurve {
  const steps = 10;
  const times: number[] = [];
  const values: number[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    times.push(Math.round(t * ms));
    values.push(1 - (1 - t) ** 3);
  }
  return { times, values, restMs: ms };
}
const LINE_CURVE = easeOutCurve(LINE_MS);

/** Independent controls outside the flip gesture and the category disclosure. */
export function HomeSpendShortcuts({ band, language, largeText, period, totals, onSelect, onReset,
  currentMonth, onCustom }: {
  band: BandPalette;
  language: string;
  largeText: boolean;
  period: Period;
  totals: ReturnType<typeof recentSpending>;
  onSelect: (period: Period) => void;
  onReset: () => void;
  currentMonth: string;
  onCustom: () => void;
}) {
  const { width, fontScale } = useWindowDimensions();
  const words = homeCopy(language);
  const labels = homeSummaryCopy[language === 'ar' ? 'ar' : 'en'];
  const available = Math.min(width, MaxContentWidth) - BAND_GUTTER * 2;
  const recent = (['day', 'week'] as const).map(id => {
    const range = totals[id].period;
    const active = period.mode === 'range' && period.from === range.from && period.to === range.to;
    return {
      id, active, title: id === 'day' ? labels.today : labels.thisWeek,
      apply: active ? onReset : () => onSelect(range),
      hint: active ? words.resetSpendFilter : words.applySpendFilter,
    };
  });
  const currentYear = Number(currentMonth.slice(0, 4));
  const filters: {
    id: 'day' | 'week' | 'month' | 'year' | 'custom';
    label: string; title?: string; hint?: string; active: boolean; apply: () => void;
  }[] = [
    ...recent.map(item => ({
      id: item.id, label: item.id === 'day' ? item.title : words.sevenDays, active: item.active,
      apply: item.apply, hint: item.hint, title: item.title,
    })),
    { id: 'month', label: words.month, active: period.mode === 'month' && period.key === currentMonth, apply: onReset },
    { id: 'year', label: words.year, active: period.mode === 'year' && period.year === currentYear,
      apply: () => onSelect({ mode: 'year', year: currentYear }) },
    { id: 'custom', label: words.custom, active: !recent.some(item => item.active) && (period.mode === 'range' || period.mode === 'all'
      || (period.mode === 'year' && period.year !== currentYear) || (period.mode === 'month' && period.key !== currentMonth)),
      apply: onCustom },
  ];
  const compactRow = available / Math.max(fontScale, 1) < 320 && !largeText;
  return <View style={styles.filters}>
      {filters.map(filter => <SpringPressable animatedFeedback tapHaptic opacityTo={0.7} scaleTo={0.94} key={filter.id}
        testID={filter.id === 'day' || filter.id === 'week' ? `home-spend-${filter.id}` : `home-quick-${filter.id}`}
        accessibilityRole="button" accessibilityLabel={filter.title ?? filter.label} accessibilityHint={filter.hint}
        accessibilityState={{ selected: filter.active }} aria-pressed={filter.active} onPress={filter.apply}
        style={[styles.filter, compactRow && styles.compactFilter,
          { backgroundColor: filter.active ? band.tile : 'transparent' }]}>
        <ThemedText type="smallBold" style={[compactRow && styles.compactLabel, { flexShrink: 1, color: filter.active ? band.accentOnBand : band.onBand }]}>
          {filter.label}
        </ThemedText>
      </SpringPressable>)}
  </View>;
}

export function HomeHero({ band, moneySpec, language, largeText, period, choosePeriod, onPeriod, todayISO, onSelect, current, running = true, previous, onWantPrevious, budgets,
  warning, hold, week, onDay, onCategory }: {
  week: ReturnType<typeof recentSpending> | null;
  onDay: (iso: string) => void;
  onCategory: (category: CategoryId, selection: Period) => void;
  band: BandPalette;
  moneySpec: LedgerMoneySpec;
  language: string;
  largeText: boolean;
  period: Period;
  choosePeriod: string;
  onPeriod: (selection: Period) => void;
  todayISO: string;
  onSelect: (period: Period) => void;
  current: HeroMonth;
  /** The current face is the running month (not a past month chosen in Spending). */
  running?: boolean;
  /** Last month, computed only once the person asks for it (onWantPrevious). */
  previous: HeroMonth | null;
  onWantPrevious: () => void;
  budgets: readonly Budget[];
  /** This month's spending is over last month's pace: the chip wears the warning colour. */
  warning: boolean;
  /** Home cannot be seen yet (splash, App Lock, background): motion waits. */
  hold: boolean;
}) {
  const { formatMoneyText, say } = useMoneyFormat();
  const words = homeCopy(language);
  const { width, fontScale } = useWindowDimensions();
  const motion = useMotionPreference();
  const active = useAppActive();
  const live = motion.ready && active && !hold;
  const still = motion.reducedMotion;
  const rtl = isRTL();
  const [face, setFace] = useState<Face>('current');
  const [expanded, setExpanded] = useState(false);
  // A turn asked for before last month was computed waits for it.
  const [pending, setPending] = useState<Period | null>(null);
  const monthly = period.mode === 'month';
  const ranges = adjacentSpendRanges(period, todayISO);
  const front = !(face === 'previous' && previous);
  const month = front ? current : previous!;
  const otherName = front ? previous?.name ?? current.comparedName : current.name;

  // ── The first reveal: the line opens, then the arrow flips in. ──
  const clock = useCoinClock();
  const revealed = useRef(false);
  const hasLine = current.series.cumulative.length > 0;
  const reveal = useMemo((): { line: CoinNode; arrow: CoinNode; run: CoinRun | null; held: boolean } => {
    if (still || revealed.current) return { line: new Animated.Value(1), arrow: new Animated.Value(1), run: null, held: false };
    if (!live) return { line: new Animated.Value(0), arrow: new Animated.Value(0), run: null, held: true };
    const run = clock.reserve(Math.max(LINE_MS, ARROW_AT + COIN_RISE_CURVE.restMs));
    return {
      line: coinTrack(clock.value, run.base, 1, hasLine ? [{ at: 0, from: 0, to: 1, curve: LINE_CURVE }] : []),
      arrow: coinTrack(clock.value, run.base, 1, [{ at: hasLine ? ARROW_AT : 0, from: 0, to: 1, curve: COIN_RISE_CURVE }]),
      run, held: false,
    };
    // `revealed` is read when the motion state changes, never as a trigger.
  }, [clock, live, still, hasLine]);
  useEffect(() => { if (!reveal.held) revealed.current = true; }, [reveal]);
  useCoinRun(clock, reveal.run, live);
  // Last month's face is drawn in place: only the first reveal moves.
  const staticDone = useMemo(() => new Animated.Value(1), []);

  // ── The turn between months. ──
  const turn = useMemo(() => new Animated.Value(0), []);
  const turning = useRef<Animated.CompositeAnimation | null>(null);
  useEffect(() => {
    setFace('current');
    setPending(null);
    setExpanded(false);
    return () => {
      // Invalidate first. Stopping the native driver can itself deliver a
      // completion, even after a newer period has already been selected.
      turning.current = null;
      turn.setValue(0);
    };
  }, [period, turn]);
  const towardPrevious = rtl ? -1 : 1;
  const runTurn = (to: Face) => {
    if (turning.current) return;
    const sign = to === 'previous' ? towardPrevious : -towardPrevious;
    if (still || !live) {
      turn.setValue(0);
      setFace(to);
      return;
    }
    const out = Animated.timing(turn, { toValue: sign, duration: HALF_TURN_MS, easing: Easing.in(Easing.quad), useNativeDriver: nativeDriver });
    turning.current = out;
    out.start(({ finished }) => {
      if (turning.current !== out) return;
      if (!finished) {
        turning.current = null;
        turn.setValue(0);
        return;
      }
      setFace(to);
      turn.setValue(-sign);
      const back = Animated.timing(turn, { toValue: 0, duration: HALF_TURN_MS + 30, easing: Easing.out(Easing.quad), useNativeDriver: nativeDriver });
      turning.current = back;
      back.start(() => { if (turning.current === back) turning.current = null; });
    });
  };
  const show = (to: Face) => {
    if (to === face || turning.current) return;
    tapped();
    if (to === 'previous' && !previous) {
      onWantPrevious();
      setPending(period);
      return;
    }
    runTurn(to);
  };
  useEffect(() => {
    if (pending === period && previous) {
      setPending(null);
      runTurn('previous');
    }
    // runTurn reads the latest refs; only the arrival of last month starts it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, previous, period]);
  // The pan handlers are made once; they read the latest values through this.
  const latest = useRef({ face, show, still, live, width });
  latest.current = { face, show, still, live, width };
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) =>
      Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
    onPanResponderGrant: () => { if (latest.current.face === 'current') onWantPrevious(); },
    onPanResponderMove: (_event, gesture) => {
      const { still: reduced, live: moving, width: wide } = latest.current;
      if (reduced || !moving || turning.current) return;
      turn.setValue(Math.max(-0.3, Math.min(0.3, gesture.dx / Math.max(1, wide))));
    },
    onPanResponderRelease: (_event, gesture) => {
      const { face: shown, show: go } = latest.current;
      const toward = gesture.dx * towardPrevious;
      if (Math.abs(gesture.dx) >= SWIPE_DISTANCE && toward > 0 && shown === 'current') { go('previous'); return; }
      if (Math.abs(gesture.dx) >= SWIPE_DISTANCE && toward < 0 && shown === 'previous') { go('current'); return; }
      if (!turning.current) Animated.spring(turn, { toValue: 0, useNativeDriver: nativeDriver, overshootClamping: true }).start();
    },
    onPanResponderTerminate: () => {
      if (!turning.current) turn.setValue(0);
    },
    onPanResponderTerminationRequest: () => false,
  }), [turn, towardPrevious, onWantPrevious]);

  // ── The lean with the phone, and the turn, on one transform. ──
  const tilt = useDeviceTilt(hold);
  const cardMotion = useMemo(() => ({
    transform: [
      { perspective: 900 },
      { rotateX: tilt.x.interpolate({ inputRange: [-90, 90], outputRange: ['-90deg', '90deg'] }) },
      { rotateY: Animated.add(turn.interpolate({ inputRange: [-1, 1], outputRange: [-90, 90] }), tilt.y)
        .interpolate({ inputRange: [-180, 180], outputRange: ['-180deg', '180deg'] }) },
    ],
  }), [tilt, turn]);

  const toggle = () => { tapped(); setExpanded(value => !value); };

  // ── Words and figures. ──
  const trend = month.series.trend;
  const spent = month.summary.expenseFils;
  const income = month.summary.incomeFils;
  const net = income - spent;
  // The sign sits with the digits ("AED −12.00"), as the month line speaks it.
  const spoken = (fils: number, signed = false) => `${moneySpec.currency} ${signed && fils < 0 ? '−' : ''}${say.formatMinorUnits(Math.abs(Math.round(fils)), moneySpec, { decimals: true })}`;
  const shown = (fils: number) => formatMoneyText(Math.abs(Math.round(fils)), moneySpec, { decimals: true });
  const previousName = trend ? month.comparedName : null;
  const trendSpoken = trend && previousName ? words.spokenTrend(trend.direction, trend.percent, previousName, trend.partial) : null;
  const today = period.mode === 'range' && period.from === todayISO && period.to === todayISO;
  const label = monthly ? words.spentIn(month.name) : today ? words.spentToday
    : week ? words.spentWeek : words.spentForPeriod(month.name);
  const showFlow = income !== 0 || !ranges;
  const heroSpoken = !showFlow ? `${label}${words.comma} ${spoken(spent)}` : words.spokenHero(`${label}${words.comma} ${spoken(spent)}`, trendSpoken, spoken(income), spoken(net, true));
  const innerWidth = Math.max(1, Math.min(width, MaxContentWidth) - BAND_GUTTER * 2 - PAD * 2);
  const incomeText = shown(income);
  const netText = `${net < 0 ? '−' : net > 0 ? '+' : ''}${shown(net)}`;
  // A cell can wrap to its own row. Keep even the larger amount and its
  // currency together when the system text scale exceeds the whole row.
  const flowScale = Math.max(1, innerWidth / (16 * Math.max(1, figureEms(incomeText), figureEms(netText))));
  const showMonthName = !largeText && innerWidth / Math.max(1, fontScale) >= 280;
  const stackDates = largeText || innerWidth / Math.max(1, fontScale) < (language === 'ar' ? 410 : 345);
  const weekDates = week && <ThemedText testID="home-week-dates" type="meta"
    style={{ color: band.onBandSecondary }}>{month.name}</ThemedText>;
  const chipWarning = front && warning;
  const trendColor = trend?.direction === 'down' ? band.accentOnBand : band.onBand;

  // Kept from the earlier Home: browser suites wait on reference-home-summary
  // and read home-spending-total / home-income-summary / home-net-summary.
  return <Animated.View testID="reference-home-summary" {...(monthly ? pan.panHandlers : {})} style={[styles.card, { backgroundColor: band.tile }, cardMotion]}>
    <View style={styles.head}>
      <Pressable testID="home-period-filter" accessibilityRole="button" accessibilityLabel={`${choosePeriod}, ${month.name}`}
        onPress={() => { tapped(); onPeriod(front ? period : { mode: 'month', key: month.key }); }}
        style={({ pressed }) => [styles.periodTarget, { opacity: pressed ? 0.6 : 1 }]}>
        <ThemedText type="smallBold" testID="home-hero-label" maxFontSizeMultiplier={innerWidth < 280 ? 2 : 2.6}
          style={{ flexShrink: 1, color: band.onBand }}>{label}</ThemedText>
        <Icon name="chevron-down" size={16} color={band.accentOnBand} />
      </Pressable>
      {monthly && <Pressable testID={front ? 'home-hero-previous' : 'home-hero-current'} accessibilityRole="button"
        accessibilityLabel={front ? words.showMonth(otherName) : words.backTo(current.name)}
        onPress={() => show(front ? 'previous' : 'current')}
        style={({ pressed }) => [styles.monthTarget, { opacity: pressed ? 0.6 : 1 }]}>
        <View style={[styles.monthChip, { backgroundColor: band.band }]}>
          {front && <Icon name="chevron-left" size={16} color={band.onBand} />}
          {showMonthName && <ThemedText type="meta" style={{ color: band.onBand }}>{otherName}</ThemedText>}
          {!front && <Icon name="chevron-right" size={16} color={band.onBand} />}
        </View>
      </Pressable>}
      {!stackDates && weekDates}
      {ranges && <View style={styles.rangeNav}>
        {(['previous', 'next'] as const).map(direction => {
          const destination = ranges[direction];
          const back = direction === 'previous';
          const name = ranges.days === 1 ? (back ? words.previousDay : words.nextDay) : (back ? words.previousWeek : words.nextWeek);
          return <Pressable key={direction} testID={`home-range-${direction}`} accessibilityRole="button"
            accessibilityLabel={name} disabled={!destination} accessibilityState={{ disabled: !destination }}
            onPress={() => { if (destination) { tapped(); onSelect(destination); } }}
            style={({ pressed }) => [styles.rangeTarget, { opacity: !destination ? 0.3 : pressed ? 0.6 : 1 }]}>
            <Icon name={back ? 'chevron-left' : 'chevron-right'} size={18} color={band.onBand} />
          </Pressable>;
        })}
      </View>}
    </View>
    {stackDates && weekDates}
    <Pressable testID="home-hero-card" accessibilityRole="button" accessibilityLabel={heroSpoken}
      accessibilityHint={expanded ? words.heroHintExpanded : monthly ? words.heroHintCollapsed : words.byCategory}
      accessibilityState={{ expanded }} aria-expanded={expanded}
      // Named actions, not increment/decrement: those reach VoiceOver only on an
      // adjustable control, and this card is a button (it opens the categories).
      accessibilityActions={!monthly ? undefined : front ? [{ name: 'previousMonth', label: words.showMonth(otherName) }]
        : [{ name: 'currentMonth', label: words.backTo(current.name) }]}
      onAccessibilityAction={(event) => {
        if (!monthly) return;
        if (event.nativeEvent.actionName === 'previousMonth') show('previous');
        else if (event.nativeEvent.actionName === 'currentMonth') show('current');
      }}
      onPress={toggle} style={({ pressed }) => [styles.body, pressed && { opacity: 0.82 }]}>
      <BandFigure testID="home-spending-total" fils={spent} moneySpec={moneySpec} palette={band} size="hero" decimals inlineCurrency fitInset={PAD * 2} />
      {trend && previousName ? <View style={[styles.trendRow, largeText && styles.stack]}>
        <View testID="home-hero-trend" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
          style={styles.trend}>
          <TrendChip direction={trend.direction} percent={trend.percent} flip={front ? reveal.arrow : staticDone}
            warning={chipWarning} band={band} color={trendColor} live={live && !still} sameLabel={words.aboutSame} />
          <ThemedText type="meta" style={[styles.qualifier, { color: band.onBandSecondary }]}>
            {trend.partial ? words.versusSameDays(previousName) : words.versusMonth(previousName)}
          </ThemedText>
        </View>
      </View> : null}
      {(month.series.cumulative.at(-1) ?? 0) > 0 ? <HomeSparkline testID="home-hero-line" cumulative={month.series.cumulative} monthDays={month.series.monthDays}
        ceiling={trend?.previousFils ?? 0}
        width={innerWidth} color={band.accentOnBand} dotColor={band.onBand}
        progress={front ? reveal.line : staticDone} /> : null}
    </Pressable>
    {week && <>
      <HomeWeekChange band={band} moneySpec={moneySpec} language={language} delta={week.deltaFils} />
      <HomeWeekBars band={band} moneySpec={moneySpec} language={language} largeText={largeText} totals={week} onDay={onDay} />
    </>}
    {showFlow && <View testID="home-hero-flow" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
        style={[styles.flow, largeText && styles.stack]}>
        <View style={styles.flowCell}>
          <ThemedText type="meta" style={{ color: band.onBandSecondary }}>{words.inLabel}</ThemedText>
          <ThemedText testID="home-income-summary" accessibilityLabel={`${words.inLabel}${words.comma} ${spoken(income)}`}
            maxFontSizeMultiplier={flowScale} style={[styles.flowValue, { color: band.onBand }]}>{incomeText}</ThemedText>
        </View>
        <View style={styles.flowCell}>
          <ThemedText type="meta" style={{ color: band.onBandSecondary }}>{words.netLabel}</ThemedText>
          <ThemedText testID="home-net-summary" accessibilityLabel={`${words.netLabel}${words.comma} ${spoken(net, true)}`}
            maxFontSizeMultiplier={flowScale} style={[styles.flowValue, { color: net > 0 ? band.accentOnBand : band.onBand }]}>{netText}</ThemedText>
        </View>
    </View>}
    <HomeCategoryBreakdown summary={month.summary} budgets={budgets} band={band} moneySpec={moneySpec}
      monthScoped={!front || period.mode === 'month'}
      language={language} largeText={largeText} expanded={expanded} onToggle={toggle}
      onCategory={category => onCategory(category, front ? period : { mode: 'month', key: month.key })}
      empty={front && running ? words.noSpendingYet : words.noSpendingIn(month.name)} />
  </Animated.View>;
}

/**
 * The trend as a chip: an arrow that flips into place (rotateX on the hero's
 * clock) and the whole-number percentage. Over last month's pace it wears
 * the warning colours; a change while Home is open crossfades on the native
 * driver, and lands at once under Reduce Motion.
 */
function TrendChip({ direction, percent, flip, warning, band, color, live, sameLabel }: {
  direction: 'up' | 'down' | 'same';
  percent: number;
  flip: CoinNode;
  warning: boolean;
  band: BandPalette;
  color: string;
  live: boolean;
  sameLabel: string;
}) {
  const shiftRef = useRef<Animated.Value | null>(null);
  if (!shiftRef.current) shiftRef.current = new Animated.Value(warning ? 1 : 0);
  const shift = shiftRef.current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; shift.setValue(warning ? 1 : 0); return; }
    if (!live) { shift.setValue(warning ? 1 : 0); return; }
    const run = Animated.timing(shift, { toValue: warning ? 1 : 0, duration: 320, useNativeDriver: nativeDriver });
    run.start();
    return () => run.stop();
  }, [warning, live, shift]);
  const arrow = useMemo(() => ({
    transform: [{ perspective: 300 }, { rotateX: flip.interpolate({ inputRange: [0, 1], outputRange: ['90deg', '0deg'] }) }],
  }), [flip]);
  const content = (ink: string) => <>
    {direction === 'same' ? null : <Animated.View style={arrow}>
      <Icon name={direction === 'up' ? 'arrow-up' : 'arrow-down'} size={14} color={ink} strokeWidth={2.4} />
    </Animated.View>}
    <ThemedText type="smallBold" style={[styles.chipText, { color: ink }]}>
      {direction === 'same' ? sameLabel : `${Math.abs(percent)}%`}</ThemedText>
  </>;
  return <View style={styles.chipFrame}>
    <Animated.View style={[styles.chip, { backgroundColor: band.band, opacity: shift.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
      {content(color)}
    </Animated.View>
    <Animated.View testID="home-hero-trend-warning" style={[styles.chip, styles.chipOver, { backgroundColor: band.statusNearSoft, opacity: shift }]}>
      {content(band.statusNear)}
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  filter: { flexGrow: 1, minWidth: 44, minHeight: 44, paddingHorizontal: 5, borderRadius: 16, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 5 },
  compactFilter: { paddingHorizontal: 2 },
  compactLabel: { fontSize: 13 },
  rangeNav: { flexDirection: 'row' },
  rangeTarget: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 24, paddingHorizontal: PAD, paddingTop: 6, paddingBottom: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  periodTarget: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', gap: 5, alignItems: 'center' },
  monthTarget: { minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  monthChip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 16, paddingHorizontal: 9, minHeight: 32 },
  body: { gap: 3 },
  trendRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, minHeight: 28 },
  trend: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  stack: { flexDirection: 'column', alignItems: 'flex-start' },
  qualifier: { flexShrink: 1 },
  chipFrame: { minHeight: 26 },
  chip: { minHeight: 26, borderRadius: 13, paddingHorizontal: 9, flexDirection: 'row', alignItems: 'center', gap: 3 },
  chipOver: { position: 'absolute', top: 0, start: 0, end: 0, bottom: 0 },
  chipText: { fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
  flow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingTop: 4, paddingBottom: 8 },
  flowCell: { gap: 2, alignItems: 'flex-start', flexGrow: 1, flexShrink: 1, minWidth: '46%', maxWidth: '100%' },
  flowValue: { maxWidth: '100%', fontFamily: Fonts.sansSemi, fontSize: 16, lineHeight: 21, fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
});
