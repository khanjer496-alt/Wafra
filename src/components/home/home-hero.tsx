/**
 * Home v3's hero on the ink band: "Spent in <Month>" as the band's one big
 * figure, a small chip with the trend against the same days of last month,
 * the month's spending as a thin line, and In · Net under it. Every amount
 * comes from the shared projections (summarizeMonth, home-hero.ts); nothing
 * here adds money up.
 *
 * - Tap the heading to change the reporting period across screens.
 * - Tap the card: it opens in place to the period's category coins (Spending's
 *   ShareBar) and closes on a second tap.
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
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { HomeSparkline } from '@/components/home/home-sparkline';
import { ThemedText } from '@/components/themed-text';
import { BandFigure, figureEms } from '@/components/ui/band/band-figure';
import { ShareBar } from '@/components/ui/band/share-bar';
import { COIN_RISE_CURVE, coinTrack, nativeDriver, useCoinClock, useCoinRun, type CoinCurve, type CoinNode, type CoinRun } from '@/components/ui/coins/coin-motion';
import { Icon } from '@/components/ui/icon';
import { GrowBar } from '@/components/ui/grow-bar';
import { Fonts, MaxContentWidth, type BandPalette } from '@/constants/theme';
import { useAppActive } from '@/hooks/use-app-active';
import { useCategoryCatalog } from '@/hooks/use-category-catalog';
import { useDeviceTilt } from '@/hooks/use-device-tilt';
import { useLanguage } from '@/hooks/use-language';
import { useMotionPreference } from '@/hooks/use-reduced-motion';
import { CATEGORY_REST, categoryColors } from '@/lib/category-colors';
import { shortDateWithYear } from '@/lib/format';
import { homeCopy } from '@/lib/home-copy';
import { adjacentSpendRanges, type HeroMonthSeries, type recentSpending } from '@/lib/home-hero';
import { isRTL } from '@/lib/i18n';
import type { MonthSummary } from '@/lib/insights';
import { formatMinorUnits, type LedgerMoneySpec } from '@/lib/ledger-money';
import type { Period } from '@/lib/period';
import { homeSummaryCopy } from '@/lib/reference-copy';
import { formatMoneyText } from '@/lib/ui-money-text';
import { spendingCategoryRows, spendingShare, spendingShareLabel } from '@/lib/reference-presentation';
import type { Budget } from '@/lib/types';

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
const HALF_TURN_MS = 150;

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

/** Keep the comparison with whichever chart is showing the week. */
export function HomeWeekChange({ band, moneySpec, language, delta }: {
  band: BandPalette; moneySpec: LedgerMoneySpec; language: string; delta: number | null;
}) {
  if (delta === null) return null;
  return <View testID="home-week-change" style={styles.delta}>
    {delta !== 0 && <Icon name={delta < 0 ? 'arrow-down' : 'arrow-up'} size={14}
      color={delta < 0 ? band.accentOnBand : band.onBand} />}
    <ThemedText type="meta" style={[styles.deltaWords, { color: band.onBandSecondary }]}>
      {homeCopy(language).weeklyChange(formatMoneyText(Math.abs(delta), moneySpec, { decimals: true }), delta)}
    </ThemedText>
  </View>;
}

/** Independent controls outside the flip gesture and the category disclosure. */
export function HomeSpendShortcuts({ band, moneySpec, language, largeText, period, totals, onSelect, onReset,
  currentMonth, onCustom, masked, dayWidget, weekWidget }: {
  band: BandPalette;
  moneySpec: LedgerMoneySpec;
  language: string;
  largeText: boolean;
  period: Period;
  totals: ReturnType<typeof recentSpending>;
  onSelect: (period: Period) => void;
  onReset: () => void;
  currentMonth: string;
  onCustom: () => void;
  masked: boolean;
  dayWidget: boolean;
  weekWidget: boolean;
}) {
  const { width, fontScale } = useWindowDimensions();
  const words = homeCopy(language);
  const labels = homeSummaryCopy[language === 'ar' ? 'ar' : 'en'];
  const available = Math.min(width, MaxContentWidth) - BAND_GUTTER * 2;
  const stacked = largeText || available / Math.max(1, fontScale) < 240;
  // A detailed widget owns its amount. Its shortcut is still a date filter,
  // independent of opening today's transactions or selecting one bar.
  const recent = (['day', 'week'] as const).map(id => {
    const { period: range, fils } = totals[id];
    const active = period.mode === 'range' && period.from === range.from && period.to === range.to;
    return {
      id, fils, active, title: id === 'day' ? labels.today : labels.thisWeek,
      compact: masked || (id === 'day' ? dayWidget : weekWidget),
      apply: active ? onReset : () => onSelect(range),
      hint: active ? words.resetSpendFilter : words.applySpendFilter,
    };
  });
  const amounts = recent.filter(item => !item.compact);
  const tileWidth = stacked || amounts.length === 1 ? available : (available - 10) / 2;
  const fitInset = width - BAND_GUTTER * 2 - tileWidth + 24;
  const currentYear = Number(currentMonth.slice(0, 4));
  const max = Math.max(...totals.days.map(d => d.fils), 1);
  const dates = useMemo(() => totals.days.map(d => shortDateWithYear(d.iso)),
    // The formatter reads the current language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [totals.days, language]);
  const filters: {
    id: 'day' | 'week' | 'month' | 'year' | 'custom';
    label: string; title?: string; hint?: string; active: boolean; apply: () => void;
  }[] = [
    ...recent.filter(item => item.compact).map(item => ({
      id: item.id, label: item.id === 'day' ? item.title : words.sevenDays, active: item.active,
      apply: item.apply, hint: item.hint, title: item.title,
    })),
    { id: 'month', label: words.month, active: period.mode === 'month' && period.key === currentMonth, apply: onReset },
    { id: 'year', label: words.year, active: period.mode === 'year' && period.year === currentYear,
      apply: () => onSelect({ mode: 'year', year: currentYear }) },
    { id: 'custom', label: words.custom, active: period.mode === 'range' && !adjacentSpendRanges(period, totals.day.period.to),
      apply: onCustom },
  ];
  const unmatched = totals.week.fils - totals.days.reduce((sum, day) => sum + day.fils, 0);
  const narrow = available / Math.max(fontScale, 1) < 320;
  const compactRow = filters.length === 5 && narrow && !largeText;
  return <View style={styles.recent}>
    <View style={styles.filters}>
      {filters.map(filter => <Pressable key={filter.id}
        testID={filter.id === 'day' || filter.id === 'week' ? `home-spend-${filter.id}` : `home-quick-${filter.id}`}
        accessibilityRole="button" accessibilityLabel={filter.title ?? filter.label} accessibilityHint={filter.hint}
        accessibilityState={{ selected: filter.active }} aria-pressed={filter.active} onPress={filter.apply}
        style={({ pressed }) => [styles.filter, compactRow && styles.compactFilter,
          { backgroundColor: filter.active || pressed ? band.tile : 'transparent' }]}>
        {filter.id === 'custom' && !narrow && filters.length === 3 && <Icon name="calendar" size={15} color={band.onBandSecondary} />}
        <ThemedText type="smallBold" style={[compactRow && styles.compactLabel, { flexShrink: 1, color: filter.active ? band.accentOnBand : band.onBand }]}>
          {filter.label}
        </ThemedText>
      </Pressable>)}
    </View>
    {amounts.length > 0 && <View style={[styles.shortcuts, stacked && styles.shortcutsStacked]}>
    {amounts.map(({ id, title, fils, active: selected, apply, hint }) => {
      const fg = selected ? band.onAccent : band.onBand;
      const secondary = selected ? band.onAccent : band.onBandSecondary;
      return <Pressable key={id} testID={`home-spend-${id}`} accessibilityRole="button"
        accessibilityState={{ selected }} aria-pressed={selected}
        accessibilityLabel={`${labels.spending}${words.comma} ${title}${words.comma} ${moneySpec.currency} ${formatMinorUnits(fils, moneySpec, { decimals: true })}`}
        accessibilityHint={hint} onPress={apply}
        style={({ pressed }) => [styles.shortcut, !stacked && styles.grow,
          { backgroundColor: selected ? band.accent : 'transparent', opacity: pressed ? 0.75 : 1 }]}>
        <View style={styles.shortcutHead}>
          <ThemedText type="meta" style={{ flexShrink: 1, color: secondary }}>{title}</ThemedText>
          <Icon name={selected ? 'check' : 'chevron-right'} size={15} color={secondary} />
        </View>
        <BandFigure fils={fils} moneySpec={moneySpec} palette={band} size="medium" decimals inlineCurrency
          fitInset={fitInset} color={fg} secondaryColor={secondary} />
      </Pressable>;
    })}
    </View>}
    {!weekWidget && !masked && <View testID="home-week-chart" style={styles.chart}>
      <View style={styles.columns}>
        {totals.days.map(({ iso, weekday, fils }, index) => {
          const selected = period.mode === 'range' && period.from === iso && period.to === iso;
          const last = index === 6;
          const ink = selected || last ? band.accentOnBand : band.onBandSecondary;
          const name = labels.weekdayFull(weekday);
          return <Pressable key={iso} testID={`home-spend-bar-${iso}`} accessibilityRole="button"
            accessibilityLabel={`${name}${words.comma} ${dates[index]}${words.comma} ${moneySpec.currency} ${formatMinorUnits(fils, moneySpec, { decimals: true })}`}
            accessibilityState={{ selected }} accessibilityHint={words.applySpendFilter}
            onPress={() => onSelect({ mode: 'range', from: iso, to: iso })}
            style={({ pressed }) => [styles.column, { opacity: pressed ? 0.55 : 1,
              backgroundColor: selected ? band.bandRule : 'transparent' }]}>
            <View style={styles.barTrack}>
              <GrowBar axis="height" delay={index * 30} size={fils === 0 ? 2 : Math.max(4, Math.round(fils / max * 38))}
                style={[styles.bar, { backgroundColor: fils === 0 ? band.bandMark : selected || last ? band.accentOnBand : band.onBand,
                  opacity: selected || last ? 1 : 0.68 }]} />
            </View>
            <ThemedText type="micro" maxFontSizeMultiplier={1.6} style={{ color: ink }}>
              {narrow ? Number(iso.slice(8)) : labels.weekday(weekday)}
            </ThemedText>
          </Pressable>;
        })}
      </View>
      {unmatched > 0 && <ThemedText type="meta" style={[styles.deltaWords, { color: band.onBandSecondary }]}>
        {labels.invalidDateTotal(formatMoneyText(unmatched, moneySpec, { decimals: true }))}
      </ThemedText>}
    </View>}
    {!weekWidget && !masked && <HomeWeekChange band={band} moneySpec={moneySpec} language={language} delta={totals.deltaFils} />}
  </View>;
}

export function HomeHero({ band, moneySpec, language, largeText, period, choosePeriod, onPeriod, todayISO, onSelect, current, running = true, previous, onWantPrevious, budgets,
  warning, hold }: {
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
  const [pending, setPending] = useState<Face | null>(null);
  // Reapplying the current period while previewing last month also returns to the front.
  useEffect(() => { setFace('current'); setPending(null); }, [period]);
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
  const turning = useRef(false);
  const towardPrevious = rtl ? -1 : 1;
  const runTurn = (to: Face) => {
    if (turning.current) return;
    const sign = to === 'previous' ? towardPrevious : -towardPrevious;
    if (still || !live) {
      turn.setValue(0);
      setFace(to);
      return;
    }
    turning.current = true;
    Animated.timing(turn, { toValue: sign, duration: HALF_TURN_MS, easing: Easing.in(Easing.quad), useNativeDriver: nativeDriver })
      .start(() => {
        setFace(to);
        turn.setValue(-sign);
        Animated.timing(turn, { toValue: 0, duration: HALF_TURN_MS + 40, easing: Easing.out(Easing.quad), useNativeDriver: nativeDriver })
          .start(() => { turning.current = false; });
      });
  };
  const show = (to: Face) => {
    if (to === face) return;
    if (to === 'previous' && !previous) {
      onWantPrevious();
      setPending('previous');
      return;
    }
    runTurn(to);
  };
  useEffect(() => {
    if (pending === 'previous' && previous) {
      setPending(null);
      runTurn('previous');
    }
    // runTurn reads the latest refs; only the arrival of last month starts it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, previous]);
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

  // ── The categories, opened in place. ──
  const opening = useMemo(() => new Animated.Value(0), []);
  const [categoriesShown, setCategoriesShown] = useState(false);
  const toggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next) setCategoriesShown(true);
    if (still || !live) {
      opening.setValue(next ? 1 : 0);
      if (!next) setCategoriesShown(false);
      return;
    }
    Animated.timing(opening, { toValue: next ? 1 : 0, duration: next ? 240 : 160, easing: Easing.out(Easing.quad),
      useNativeDriver: nativeDriver }).start(({ finished }) => { if (finished && !next) setCategoriesShown(false); });
  };
  const openPaint = useMemo(() => ({
    opacity: opening,
    transform: [
      { translateY: opening.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] }) },
      { scaleY: opening.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) },
    ],
  }), [opening]);

  // ── Words and figures. ──
  const trend = month.series.trend;
  const spent = month.summary.expenseFils;
  const income = month.summary.incomeFils;
  const net = income - spent;
  // The sign sits with the digits ("AED −12.00"), as the month line speaks it.
  const spoken = (fils: number, signed = false) => `${moneySpec.currency} ${signed && fils < 0 ? '−' : ''}${formatMinorUnits(Math.abs(Math.round(fils)), moneySpec, { decimals: true })}`;
  const shown = (fils: number) => formatMoneyText(Math.abs(Math.round(fils)), moneySpec, { decimals: true });
  const previousName = trend ? month.comparedName : null;
  const trendSpoken = trend && previousName ? words.spokenTrend(trend.direction, trend.percent, previousName, trend.partial) : null;
  const label = monthly ? words.spentIn(month.name) : words.spentForPeriod(month.name);
  const heroSpoken = words.spokenHero(`${label}${words.comma} ${spoken(spent)}`, trendSpoken, spoken(income), spoken(net, true));
  const innerWidth = Math.max(1, Math.min(width, MaxContentWidth) - BAND_GUTTER * 2 - PAD * 2);
  const incomeText = shown(income);
  const netText = `${net < 0 ? '−' : net > 0 ? '+' : ''}${shown(net)}`;
  // A cell can wrap to its own row. Keep even the larger amount and its
  // currency together when the system text scale exceeds the whole row.
  const flowScale = Math.max(1, innerWidth / (16 * Math.max(1, figureEms(incomeText), figureEms(netText))));
  const showMonthName = !largeText && innerWidth / Math.max(1, fontScale) >= 280;
  const chipWarning = front && warning;
  const trendColor = trend?.direction === 'down' ? band.accentOnBand : band.onBand;

  // Kept from the earlier Home: browser suites wait on reference-home-summary
  // and read home-spending-total / home-income-summary / home-net-summary.
  return <Animated.View testID="reference-home-summary" {...(monthly ? pan.panHandlers : {})} style={[styles.card, { backgroundColor: band.tile }, cardMotion]}>
    <View style={styles.head}>
      <Pressable testID="home-period-filter" accessibilityRole="button" accessibilityLabel={`${choosePeriod}, ${month.name}`}
        onPress={() => onPeriod(front ? period : { mode: 'month', key: month.key })}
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
      {ranges && <View style={styles.rangeNav}>
        {(['previous', 'next'] as const).map(direction => {
          const destination = ranges[direction];
          const back = direction === 'previous';
          const name = ranges.days === 1 ? (back ? words.previousDay : words.nextDay) : (back ? words.previousWeek : words.nextWeek);
          return <Pressable key={direction} testID={`home-range-${direction}`} accessibilityRole="button"
            accessibilityLabel={name} disabled={!destination} accessibilityState={{ disabled: !destination }}
            onPress={() => { if (destination) onSelect(destination); }}
            style={({ pressed }) => [styles.rangeTarget, { opacity: !destination ? 0.3 : pressed ? 0.6 : 1 }]}>
            <Icon name={back ? 'chevron-left' : 'chevron-right'} size={18} color={band.onBand} />
          </Pressable>;
        })}
      </View>}
    </View>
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
      onPress={toggle} style={styles.body}>
      <BandFigure testID="home-spending-total" fils={spent} moneySpec={moneySpec} palette={band} size="hero" inlineCurrency fitInset={PAD * 2} />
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
      <View testID="home-hero-flow" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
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
      </View>
      <View testID="home-category-disclosure" style={[styles.disclosure, { borderTopColor: band.bandRule }]}>
        <ThemedText type="meta" style={[styles.grow, { color: band.onBand }]}>{words.byCategory}</ThemedText>
        <View style={expanded && styles.up}><Icon name="chevron-down" size={16} color={band.onBand} /></View>
      </View>
    </Pressable>
    {categoriesShown ? <Animated.View testID="home-hero-categories" style={[styles.categories, openPaint]}>
      <HeroCategories summary={month.summary} budgets={budgets} band={band} moneySpec={moneySpec}
        label={words.byCategory} empty={front && running ? words.noSpendingYet : words.noSpendingIn(month.name)} />
    </Animated.View> : null}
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

/** The month's categories as Spending's coin row, with its legend; plain words when nothing was spent. */
function HeroCategories({ summary, budgets, band, moneySpec, label, empty }: {
  summary: MonthSummary;
  budgets: readonly Budget[];
  band: BandPalette;
  moneySpec: LedgerMoneySpec;
  label: string;
  empty: string;
}) {
  const { categoryLabel } = useCategoryCatalog();
  const language = useLanguage();
  const rows = useMemo(() => spendingCategoryRows(summary, budgets, true), [summary, budgets]);
  const colors = useMemo(() => categoryColors(rows.map((row) => row.category)), [rows]);
  if (!rows.some((row) => row.spentFils > 0)) {
    return <ThemedText type="meta" style={{ color: band.onBandSecondary }}>{empty}</ThemedText>;
  }
  return <ShareBar testID="home-hero-share-bar" palette={band} label={label}
    formatShare={(value) => spendingShareLabel(spendingShare(value, summary.expenseFils), language)}
    formatValue={(fils) => formatMoneyText(Math.round(fils), moneySpec)}
    restColor={CATEGORY_REST} segments={rows.map((row) => ({
      key: row.category, label: categoryLabel(row.category, language), value: row.spentFils, color: colors.get(row.category),
    }))} />;
}

const styles = StyleSheet.create({
  recent: { gap: 8, marginTop: 10 },
  shortcuts: { flexDirection: 'row', gap: 10 },
  chart: { gap: 4 },
  columns: { flexDirection: 'row' },
  column: { flex: 1, minWidth: 0, borderRadius: 12, alignItems: 'center', paddingVertical: 4, gap: 4 },
  barTrack: { height: 38, width: '100%', alignItems: 'center', justifyContent: 'flex-end' },
  bar: { borderRadius: 5, width: '44%', maxWidth: 32 },
  delta: { flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center' },
  deltaWords: { flexShrink: 1, textAlign: 'center' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  filter: { flexGrow: 1, minWidth: 44, minHeight: 44, paddingHorizontal: 5, borderRadius: 16, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 5 },
  compactFilter: { paddingHorizontal: 2 },
  compactLabel: { fontSize: 13 },
  shortcutsStacked: { flexDirection: 'column' },
  shortcut: { minHeight: 60, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, gap: 3 },
  shortcutHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  rangeNav: { flexDirection: 'row' },
  rangeTarget: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 24, paddingHorizontal: PAD, paddingTop: 6, paddingBottom: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  grow: { flex: 1, minWidth: 0 },
  periodTarget: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', gap: 5, alignItems: 'center' },
  monthTarget: { minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' },
  monthChip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 16, paddingHorizontal: 9, minHeight: 32 },
  body: { gap: 6 },
  trendRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, minHeight: 28 },
  trend: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  stack: { flexDirection: 'column', alignItems: 'flex-start' },
  qualifier: { flexShrink: 1 },
  chipFrame: { minHeight: 26 },
  chip: { minHeight: 26, borderRadius: 13, paddingHorizontal: 9, flexDirection: 'row', alignItems: 'center', gap: 3 },
  chipOver: { position: 'absolute', top: 0, start: 0, end: 0, bottom: 0 },
  chipText: { fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
  flow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingVertical: 4 },
  flowCell: { gap: 2, alignItems: 'flex-start', flexGrow: 1, flexShrink: 1, minWidth: '46%', maxWidth: '100%' },
  flowValue: { maxWidth: '100%', fontFamily: Fonts.sansSemi, fontSize: 16, lineHeight: 21, fontVariant: ['tabular-nums'], writingDirection: 'ltr' },
  disclosure: { flexDirection: 'row', alignItems: 'center', minHeight: 40, paddingVertical: 8, gap: 8, borderTopWidth: StyleSheet.hairlineWidth },
  up: { transform: [{ rotate: '180deg' }] },
  categories: { paddingTop: 4, paddingBottom: 12 },
});
