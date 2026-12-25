import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated as CoreAnimated, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  FadeIn,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { CardFan, MonthCalendar, YearCoin, storyColors, storyPalette } from '@/components/recap/story-art';
import { ThemedText } from '@/components/themed-text';
import { Pressable } from '@/components/ui/pressable';
import { WafraMark } from '@/components/wafra-logo';
import { BandFigure } from '@/components/ui/band/band-figure';
import { EButton } from '@/components/ui/band/e-button';
import { StatTile } from '@/components/ui/band/stat-tile';
import { BAND_GUTTER, BandIconButton } from '@/components/ui/band-scaffold';
import { BankAvatar } from '@/components/ui/bank-avatar';
import { CoinDisc, ghostTone } from '@/components/ui/coins/coin-disc';
import { COIN_RISE, COIN_STAGGER, nativeDriver, useAnimatedNumber } from '@/components/ui/coins/coin-motion';
import { GrowBar } from '@/components/ui/grow-bar';
import { MerchantAvatar } from '@/components/ui/merchant-avatar';
import { YourPattern } from '@/components/ui/your-pattern';
import { CoinColors, Fonts, bandPalette, type BandId, type BandPalette } from '@/constants/theme';
import { useAppActive } from '@/hooks/use-app-active';
import { useBandScheme } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { spokenAmounts, useMoneyFormat, type MoneyFormat } from '@/hooks/use-money-format';
import { useMotionPreference } from '@/hooks/use-reduced-motion';
import { regionalCivilDate } from '@/lib/date-time-locale';
import { monthLabel, shiftMonthKey, shortDate, weekdayName } from '@/lib/format';
import { filledCoins, shareOf } from '@/lib/coin-math';
import { type LedgerMoneySpec } from '@/lib/ledger-money';
import { leadWithSign, moneyCodeRun } from '@/lib/money-code-run';
import { tapped } from '@/lib/haptics';
import { alignEnd, getLanguage, isRTL, t } from '@/lib/i18n';
import { spendingShare, spendingShareLabel } from '@/lib/reference-presentation';
import { recapWords, type RecapWords } from '@/lib/recap-copy';
import { RECAP_TIME_BUCKETS, type RecapSnapshot } from '@/lib/recap';

const STORY_MS = 7_000;

/**
 * Larger Text caps for the story's display type, following the iOS ramp
 * (Large Title grows 1.76x at the largest size while Body grows 3.1x). Body
 * copy and labels in the story are not capped.
 */
const STORY_TITLE_MAX = 1.75;
const STORY_TITLE_SMALL_MAX = 2;

/** Strength of the band's text colour per category rank on the share bar. */
const RANK_OPACITY = [0.92, 0.7, 0.5, 0.36, 0.28] as const;
const REST_OPACITY = 0.16;

/** The cover's row of coins, and when the first one rises: as the total arrives. */
const COVER_COINS = 5;
const COVER_COIN_DELAY = 140;

type SceneKey = keyof typeof RECAP_SCENE_BANDS;

/** The underlying Wafra palette supplies each scene's currency and control styles. */
export const RECAP_SCENE_BANDS = {
  intro: 'home',
  cover: 'home',
  where: 'spending',
  return: 'spending',
  time: 'flow',
  shift: 'bills',
  category: 'bills',
  account: 'accounts',
  rhythm: 'flow',
  highlight: 'spending',
  final: 'home',
} satisfies Record<string, BandId>;

/**
 * The cards a snapshot has, in story order. A card is only there when the
 * period has what it shows: no invented merchant, account or time of day.
 */
export function recapScenes(snapshot: RecapSnapshot): SceneKey[] {
  const scenes: SceneKey[] = ['intro', 'cover'];
  if (snapshot.topMerchants.length > 0) scenes.push('where');
  if (snapshot.returnMerchant) scenes.push('return');
  if (snapshot.topCategories.length > 0) scenes.push('category');
  if (snapshot.categoryShift) scenes.push('shift');
  if (snapshot.spendingCount > 0) scenes.push('rhythm');
  if (snapshot.timedCount > 0) scenes.push('time');
  if (snapshot.mostUsedAccount) scenes.push('account');
  if (snapshot.descriptor.kind === 'year' || snapshot.largestPurchase) scenes.push('highlight');
  scenes.push('final');
  return scenes;
}

const moneyLabel = ({ formatMinorUnits }: MoneyFormat['say'], fils: number, moneySpec: LedgerMoneySpec) => {
  const figure = formatMinorUnits(Math.abs(fils), moneySpec);
  // A hidden figure hides its sign too.
  return leadWithSign(fils < 0 && /\d/.test(figure) ? '−' : '', moneyCodeRun(figure, moneySpec.currency, getLanguage()));
};
const moneySaid = (format: MoneyFormat, fils: number, moneySpec: LedgerMoneySpec) => spokenAmounts(moneyLabel(format.say, fils, moneySpec));

type SceneProps = { snapshot: RecapSnapshot; moneySpec: LedgerMoneySpec; palette: BandPalette; w: RecapWords; compact: boolean };

function storyDates({ from, to }: RecapSnapshot) {
  if (from.slice(0, 4) === to.slice(0, 4)) return `${shortDate(from)} – ${shortDate(to)}`;
  return `${shortDate(from)} ${from.slice(0, 4)} – ${shortDate(to)} ${to.slice(0, 4)}`;
}

function StoryIntro({ snapshot, name, w, compact }: SceneProps & { name: string | null }) {
  const language = useLanguage();
  const { width, height } = useWindowDimensions();
  const { descriptor } = snapshot;
  const annual = descriptor.kind === 'year';
  const title = annual ? descriptor.label : regionalCivilDate(descriptor.key + '-01', language, { month: 'long' });
  const stamp = annual ? descriptor.through ? w.yearSoFar : w.yearComplete : descriptor.key.slice(0, 4);
  const size = annual ? Math.min((width - 48) * 0.39, height * 0.18, 166)
    : Math.min((width - 56) / (Math.max(5, title.length) * 0.64), 90);
  const Artwork = annual ? YearCoin : MonthCalendar;
  return <View testID={annual ? 'recap-year-intro' : 'recap-month-intro'} style={styles.poster}>
    <ThemedText accessibilityRole="header" type="title" style={styles.posterName}>
      {annual ? w.yearTitle(name) : w.monthTitle(name)}
    </ThemedText>
    <ThemedText numberOfLines={1} allowFontScaling={false} adjustsFontSizeToFit
      style={[styles.posterYear, { fontSize: size, lineHeight: size * (annual ? 1.06 : 1.35), letterSpacing: -size * (annual ? 0.07 : 0.045) }]}>
      {title}
    </ThemedText>
    <View style={styles.stamp}>
      <ThemedText type="smallBold" style={styles.stampText}>{stamp}</ThemedText>
    </View>
    <View style={styles.coinArt}>
      <Artwork width={Math.min(width - 16, height * (compact ? 0.46 : 0.5), 440)} />
    </View>
    <ThemedText type="smallBold" style={styles.posterDate}>{storyDates(snapshot)}</ThemedText>
  </View>;
}

type StoryMerchant = Pick<RecapSnapshot['topMerchants'][number], 'title' | 'category' | 'logoScope'>;

function StoryLogo({ merchant, size }: { merchant: StoryMerchant; size: number }) {
  const initial = Array.from(merchant.title.trim())[0]?.toUpperCase() ?? '–';
  const fallback = <View style={[styles.initial, { width: size, height: size, borderRadius: size * 0.26 }]}>
    <ThemedText inControl allowFontScaling={false} style={[styles.initialText, { fontSize: size * 0.48, lineHeight: size * 0.7 }]}>
      {initial}
    </ThemedText>
  </View>;
  return <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
    <MerchantAvatar key={merchant.title} title={merchant.title} category={merchant.category}
      lookup={merchant.logoScope} size={size} plate fallback={fallback} />
  </View>;
}

function previousLabelOf({ descriptor }: RecapSnapshot) {
  return descriptor.kind === 'month' ? monthLabel(shiftMonthKey(descriptor.key, -1)) : String(descriptor.year - 1);
}

/** A row amount on a band: Geist Mono like every row amount in the app. */
function MoneyText({ fils, moneySpec, color }: { fils: number; moneySpec: LedgerMoneySpec; color: string }) {
  const format = useMoneyFormat();
  return <ThemedText type="smallBold" tabular style={{ color }}>{moneyLabel(format, fils, moneySpec)}</ThemedText>;
}

/** The small plain label over a card's headline: what the card shows. */
function CardLabel({ text, palette }: { text: string; palette: BandPalette }) {
  return <ThemedText type="small" style={{ color: palette.onBandSecondary }}>{text}</ThemedText>;
}

/** A count in a stat tile: Geist SemiBold, tabular digits. */
function CountTile({ label, value, palette, stacked, testID }: {
  label: string; value: number | string; palette: BandPalette; stacked: boolean; testID?: string;
}) {
  return <StatTile palette={palette} label={label} testID={testID} accessibilityLabel={`${label}, ${value}`}
    style={stacked && styles.tileStacked}>
    <ThemedText maxFontSizeMultiplier={STORY_TITLE_SMALL_MAX} numberOfLines={2}
      style={[styles.tileCount, { color: palette.onBand }]}>{value}</ThemedText>
  </StatTile>;
}

/** An amount in a stat tile, fitted to the tile's width. */
function MoneyTile({ label, fils, meta, moneySpec, palette, stacked, testID }: {
  label: string; fils: number; meta?: string; moneySpec: LedgerMoneySpec; palette: BandPalette; stacked: boolean; testID?: string;
}) {
  const format = useMoneyFormat();
  const { width } = useWindowDimensions();
  // BandFigure fits to (width - 40 - fitInset): leave it one tile's inner width.
  const tileInner = stacked ? width - BAND_GUTTER * 2 - 28 : (width - BAND_GUTTER * 2 - 10) / 2 - 28;
  return <StatTile palette={palette} label={label} meta={meta} testID={testID} style={stacked && styles.tileStacked}
    accessibilityLabel={[label, moneySaid(format, fils, moneySpec), meta].filter(Boolean).join(', ')}>
    <BandFigure fils={fils} moneySpec={moneySpec} palette={palette} size="medium" inlineCurrency
      fitInset={Math.max(0, width - 40 - tileInner)} />
  </StatTile>;
}

function TileRow({ children, stacked, testID }: { children: React.ReactNode; stacked: boolean; testID?: string }) {
  return <View testID={testID} style={[styles.tileRow, stacked && styles.tileRowStacked]}>{children}</View>;
}

/**
 * The period's money in as a short row of coins, with the share that went out
 * drawn in gold and rising in one after another under the cover's title as
 * the total arrives below it; the rest stay as empty places. No money in, or
 * nothing spent, and there is no row: the coins only ever stand for a real
 * share. Decorative: the figures are written and spoken beside it, so the row
 * is hidden from assistive tech, and Reduce Motion (or a running screen
 * reader) shows it in place.
 */
function CoverCoins({ spendFils, incomeFils, palette, width }: {
  spendFils: number;
  incomeFils: number;
  palette: BandPalette;
  width: number;
}) {
  const motion = useMotionPreference();
  if (!(incomeFils > 0) || !(spendFils > 0)) return null;
  const spent = filledCoins(shareOf(spendFils, incomeFils), COVER_COINS);
  const ghost = ghostTone(palette.band, palette.onBand);
  return <View testID="recap-cover-coins" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
    style={styles.coverCoins}>
    {Array.from({ length: COVER_COINS }, (_, index) => index < spent
      ? <CoverCoin key={index} index={index} width={width} ready={motion.ready} reducedMotion={motion.reducedMotion} />
      : <CoinDisc key={index} testID={`recap-cover-ghost-${index}`} width={width} tone={ghost} shine={false} />)}
  </View>;
}

function CoverCoin({ index, width, ready, reducedMotion }: { index: number; width: number; ready: boolean; reducedMotion: boolean }) {
  const rise = useAnimatedNumber(reducedMotion ? 1 : 0);
  const risen = useRef(false);
  // Read when the rise starts, not a dependency: the stagger never restarts a coin.
  const wait = useRef(COVER_COIN_DELAY + index * COIN_STAGGER);
  useEffect(() => {
    if (reducedMotion) {
      risen.current = true;
      rise.setValue(1);
      return;
    }
    // Hold still until the screen-reader state is known (see use-reduced-motion).
    if (!ready || risen.current) return;
    risen.current = true;
    const move = CoreAnimated.sequence([
      CoreAnimated.delay(wait.current),
      CoreAnimated.spring(rise, { toValue: 1, ...COIN_RISE, useNativeDriver: nativeDriver }),
    ]);
    move.start();
    // Interrupted, a coin lands in its place rather than hanging half-risen.
    return () => {
      move.stop();
      rise.setValue(1);
    };
  }, [ready, reducedMotion, rise]);
  const paint = useMemo(() => ({
    opacity: rise.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
    transform: [
      { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) },
      { scale: rise.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) },
    ],
  }), [rise]);
  return <CoreAnimated.View testID={`recap-cover-coin-${index}`} style={paint}>
    <CoinDisc width={width} shadow={CoinColors.side} />
  </CoreAnimated.View>;
}

function CoverScene({ snapshot, moneySpec, palette, w, compact, name }: SceneProps & { name: string | null }) {
  const large = useLargeTextLayout();
  const change = snapshot.spendChangePercent;
  const descriptor = snapshot.descriptor;
  const incomeOnly = !snapshot.spendingCount;
  const previousLabel = previousLabelOf(snapshot);
  const netLabel = !snapshot.incomeCount || !snapshot.netFils ? w.net : snapshot.netFils > 0 ? w.cashSurplus : w.cashDeficit;
  // The comparison is only there when the previous period had spending.
  const line = change === null ? w.spent
    : change === 0 ? w.spentSame(previousLabel)
      : change < 0 ? w.spentLess(Math.abs(change), previousLabel)
        : w.spentMore(change, previousLabel);
  return <View testID="recap-cover" style={styles.scene}>
    <YourPattern tile={compact || large ? 24 : 32} gap={4} testID="recap-cover-pattern" />
    <View style={styles.heading}>
      <ThemedText accessibilityRole="header" maxFontSizeMultiplier={STORY_TITLE_SMALL_MAX}
        style={[compact ? styles.compactTitle : styles.storyTitle, { color: palette.onBand }]}>
        {change === null || incomeOnly ? incomeOnly ? w.incomeOnly : w.youSpent : w.coverTitle(name, descriptor.label)}
      </ThemedText>

      <CoverCoins spendFils={snapshot.totalSpendFils} incomeFils={snapshot.totalIncomeFils} palette={palette}
        width={compact || large ? 26 : 32} />
    </View>
    <View style={styles.coverFigure}>
      {incomeOnly ? <BandFigure testID="recap-income-total" fils={snapshot.totalIncomeFils} moneySpec={moneySpec} palette={palette} />
        : <BandFigure testID="recap-spend-total" fils={snapshot.totalSpendFils} moneySpec={moneySpec} palette={palette} size="hero" />}
      {change === null || incomeOnly
        ? <CardLabel text={storyDates(snapshot)} palette={palette} />
        : <ThemedText testID={change !== null ? 'recap-spend-change' : undefined} maxFontSizeMultiplier={STORY_TITLE_SMALL_MAX}
          style={[styles.coverLine, compact && styles.coverLineCompact, { color: palette.onBand }]}>{line}</ThemedText>}
    </View>
    {incomeOnly ? <TileRow stacked={large}>
      <CountTile palette={palette} stacked={large} label={w.incomeCount} value={snapshot.incomeCount} />
      <MoneyTile palette={palette} moneySpec={moneySpec} stacked={large} label={w.spentLabel} fils={snapshot.totalSpendFils} />
    </TileRow> : <View style={styles.tiles}>
      <TileRow stacked={large} testID="recap-spend-counts">
        <CountTile palette={palette} stacked={large} label={w.payments} value={snapshot.spendingCount} />
        <CountTile palette={palette} stacked={large} label={w.merchants} value={snapshot.merchantCount} />
      </TileRow>
      <TileRow stacked={large} testID="recap-money-in-net">
        <MoneyTile palette={palette} moneySpec={moneySpec} stacked={large} label={w.moneyIn} fils={snapshot.totalIncomeFils} />
        <MoneyTile palette={palette} moneySpec={moneySpec} stacked={large} label={netLabel}
          fils={snapshot.incomeCount ? Math.abs(snapshot.netFils) : snapshot.netFils} />
      </TileRow>
    </View>}
  </View>;
}

/** Four time-of-day bars. Counts, never money; payments without a clock time are left out. */
function TimeOfDay({ snapshot, palette, w, compact }: Omit<SceneProps, 'moneySpec'>) {
  const large = useLargeTextLayout();
  const barHeight = large ? 100 : compact ? 150 : 210;
  const max = Math.max(1, ...RECAP_TIME_BUCKETS.map((bucket) => snapshot.timeOfDay[bucket]));
  const leaders = RECAP_TIME_BUCKETS.filter((bucket) => snapshot.timeOfDay[bucket] === max);
  // A tie has no single "most"; the headline then says only what the bars show.
  const top = leaders.length === 1 ? leaders[0] : null;
  return <View testID="recap-time-of-day" style={styles.timeBlock}>
    <ThemedText accessibilityRole="header" maxFontSizeMultiplier={STORY_TITLE_SMALL_MAX}
      style={[compact ? styles.compactTitle : styles.storyTitle, { color: palette.onBand }]}>{top ? w.timeHeadline(w[top]) : w.timeTitle}</ThemedText>
    <View style={[styles.timeBars, large && styles.wrap]}>
      {RECAP_TIME_BUCKETS.map((bucket, index) => {
        const count = snapshot.timeOfDay[bucket];
        const lead = count === max && count > 0;
        return <View key={bucket} testID={`recap-time-${bucket}`} style={[styles.timeColumn, large && styles.wideTime]} accessible accessibilityRole="image"
          accessibilityLabel={w.timeBar(w[bucket], count)}>
          <ThemedText type="meta" style={[styles.tabularSans, { color: lead ? palette.onBand : palette.onBandSecondary }]}>{count}</ThemedText>
          <View style={[styles.timeTrack, { height: barHeight }]}>
            <GrowBar axis="height" size={count / max * barHeight} delay={index * 50}
              style={[styles.timeBar, { backgroundColor: lead ? palette.accent : palette.bandMark }]} />
          </View>
          <ThemedText type="meta" numberOfLines={large ? 2 : 1} adjustsFontSizeToFit={!large} minimumFontScale={0.8}
            style={[styles.timeLabel, { color: lead ? palette.onBand : palette.onBandSecondary }]}>{w[bucket]}</ThemedText>
        </View>;
      })}
    </View>
    <ThemedText testID="recap-time-caption" type="meta" style={{ color: palette.onBandSecondary }}>
      {w.timedBase(snapshot.timedCount)}
    </ThemedText>
  </View>;
}

/** Ranked by money, independently of the repeat visits that follow. */
function WhereWhenScene({ snapshot, moneySpec, palette, w, compact }: SceneProps) {
  const format = useMoneyFormat();
  const large = useLargeTextLayout();
  const top = snapshot.topMerchants[0];
  if (!top) return null;
  const metaWith = (from: MoneyFormat['say']) => `${w.paymentsCount(top.count)} · ${moneyLabel(from, top.spendFils, moneySpec)}`;
  return <View testID="recap-where-when" style={styles.scene}>
    <ThemedText type="title" accessibilityRole="header" style={[compact ? styles.compactTitle : styles.storyTitle, styles.centerText, { color: palette.onBand }]}>
      {w.topShops}
    </ThemedText>
    <View testID="recap-top-merchant" accessible accessibilityRole="text"
      accessibilityLabel={`${w.merchant}: ${top.title}. ${metaWith(format.say)}`} style={styles.merchantFeature}>
      <View style={styles.heroLogo}>
        <StoryLogo merchant={top} size={compact ? 96 : 122} />
        <View style={styles.first}><ThemedText type="smallBold" style={styles.firstText}>#1</ThemedText></View>
      </View>
      <ThemedText type="title" style={[styles.cardTitle, styles.centerText, { color: palette.onBand }]}>{top.title}</ThemedText>
      <ThemedText type="default" style={[styles.centerText, { color: palette.onBand }]}>{metaWith(format)}</ThemedText>
    </View>
    {snapshot.topMerchants.length > 1 && <View testID="recap-runners-up">
      {snapshot.topMerchants.slice(1).map((merchant, index) =>
        <View key={merchant.key}
          style={[styles.merchantRow, { borderTopColor: palette.bandRule }]}>
          <ThemedText type="smallBold" style={[styles.tabularSans, { color: palette.onBandSecondary }]}>
            #{snapshot.topMerchants.findIndex((row) => row.spendFils === merchant.spendFils) + 1}
          </ThemedText>
          <StoryLogo merchant={merchant} size={44} />
          <View style={[styles.flex, large && styles.merchantWide]}>
            <ThemedText type="smallBold" style={{ color: palette.onBand }}>{merchant.title}</ThemedText>
            <ThemedText type="meta" style={{ color: palette.onBandSecondary }}>{w.paymentsCount(merchant.count)}</ThemedText>
          </View>
          <MoneyText fils={merchant.spendFils} moneySpec={moneySpec} color={palette.onBand} />
        </View>)}
    </View>}
  </View>;
}

function ReturnScene({ snapshot, moneySpec, palette, w, compact }: SceneProps) {
  const row = snapshot.returnMerchant;
  const language = useLanguage();
  if (!row) return null;
  return <View testID="recap-return" style={styles.scene}>
    <ThemedText type="title" accessibilityRole="header" style={[compact ? styles.compactTitle : styles.storyTitle, { color: palette.onBand }]}>
      {w.returnTitle}
    </ThemedText>
    <View style={styles.heading}>
      <StoryLogo merchant={row} size={96} />
      <ThemedText type="title" style={[styles.cardTitle, { color: palette.onBand }]}>{row.title}</ThemedText>
      <ThemedText type="heading" style={{ color: palette.onBand }}>{w.returnDays(row.days)}</ThemedText>
    </View>
    {snapshot.descriptor.kind === 'year' && <View style={styles.heading}>
      <CardLabel text={w.paidMonths} palette={palette} />
      <View testID="recap-return-months" style={styles.stamps}>
        {row.months.map((key) => <View key={key} style={[styles.monthStamp, { backgroundColor: palette.onBand }]}>
          <ThemedText type="smallBold" style={{ color: palette.band }}>
            {regionalCivilDate(key + '-01', language, { month: 'short' })}
          </ThemedText>
        </View>)}
      </View>
    </View>}
    <BandFigure label={w.paymentsCount(row.count)} fils={row.spendFils} moneySpec={moneySpec} palette={palette} />
  </View>;
}

function ShiftScene({ snapshot, moneySpec, palette, w, compact }: SceneProps) {
  const shift = snapshot.categoryShift;
  if (!shift) return null;
  const max = Math.max(shift.currentFils, shift.previousFils);
  const rows = [
    { period: previousLabelOf(snapshot), amount: shift.previousFils },
    { period: snapshot.descriptor.label, amount: shift.currentFils },
  ];
  return <View testID="recap-shift" style={styles.scene}>
    <View style={styles.heading}>
      <CardLabel text={w.biggestChange} palette={palette} />
      <ThemedText accessibilityRole="header" type="title" style={[compact ? styles.compactTitle : styles.storyTitle, { color: palette.onBand }]}>
        {shift.label}
      </ThemedText>
    </View>
    <BandFigure fils={Math.abs(shift.deltaFils)} moneySpec={moneySpec} palette={palette}
      qualifier={shift.deltaFils > 0 ? w.up : w.down} />
    {rows.map(({ period, amount }, index) => <View key={period} style={styles.heading}>
      <View style={styles.yearLabel}>
        <CardLabel text={period} palette={palette} />
        <MoneyText fils={amount} moneySpec={moneySpec} color={palette.onBand} />
      </View>
      <View style={[styles.shiftBar, { backgroundColor: palette.tile }]}>
        <GrowBar axis="width" size={amount / max * 100} delay={index * 80}
          style={[styles.shiftBar, { backgroundColor: index ? palette.accent : palette.bandMark }]} />
      </View>
    </View>)}
  </View>;
}

function CategoryScene({ snapshot, moneySpec, palette, w, compact }: SceneProps) {
  const top = snapshot.topCategories[0];
  const { width } = useWindowDimensions();
  const percentSize = Math.min(compact ? 56 : 84, (width - 48) / 4.6);
  const rows = snapshot.topCategories;
  const language = useLanguage();
  const share = (amount: number) => spendingShareLabel(spendingShare(amount, snapshot.totalSpendFils), language);
  // Size the segments in minor units. Rounding each label first can invent a remainder.
  const rest = snapshot.totalSpendFils - rows.reduce((sum, row) => sum + row.spendFils, 0);
  return <View testID="recap-categories" style={styles.scene}>
    {top && <View style={styles.heading}>
      <ThemedText maxFontSizeMultiplier={1.3} style={[styles.bigPercent, { color: palette.onBand, fontSize: percentSize, lineHeight: percentSize * 1.15 },
        // Drawn from the right, tight spacing would let the sign run over the edge.
        language === 'ar' && { letterSpacing: 0 }]}>{share(top.spendFils)}</ThemedText>
      <ThemedText type={compact ? "default" : "heading"} style={{ color: palette.onBand }}>{w.categoryShare}</ThemedText>
      <ThemedText accessibilityRole="header" type="title" style={[compact ? styles.compactTitle : styles.storyTitle, { color: palette.onBand }]}>{top.label}</ThemedText>
    </View>}
    <View testID="recap-category-share" accessible accessibilityRole="image"
      accessibilityLabel={`${w.categoryShares}: ${rows.map((row) => `${row.label} ${share(row.spendFils)}`).join(', ')}`}
      style={styles.shareStack}>
      {rows.map((row, index) => <View key={row.category} style={[styles.shareSegment, {
        flex: row.spendFils, backgroundColor: palette.onBand, opacity: RANK_OPACITY[index] ?? REST_OPACITY,
      }]} />)}
      {rest > 0 ? <View style={[styles.shareSegment, { flex: rest, backgroundColor: palette.onBand, opacity: REST_OPACITY }]} /> : null}
    </View>
    <View style={styles.categoryList}>
      {rows.map((row, index) =>
        <View key={row.category}
          style={[styles.categoryRow, { borderTopColor: palette.bandRule }]}>
          <View style={[styles.rankSquare, { backgroundColor: palette.onBand, opacity: RANK_OPACITY[index] ?? REST_OPACITY }]} />
          <ThemedText type="smallBold" style={[styles.flex, styles.categoryName, { color: palette.onBand }]}>{row.label}</ThemedText>
          <ThemedText type="meta" tabular style={{ color: palette.onBandSecondary }}>{share(row.spendFils)}</ThemedText>
          <MoneyText fils={row.spendFils} moneySpec={moneySpec} color={palette.onBand} />
        </View>)}
    </View>
  </View>;
}

function AccountScene({ snapshot, moneySpec, palette, w, compact }: SceneProps) {
  const large = useLargeTextLayout();
  const { width } = useWindowDimensions();
  const row = snapshot.mostUsedAccount;
  if (!row) return null;
  const isCard = row.account.kind === 'card' || !!row.account.cardType;
  return <View testID="recap-account" style={styles.scene}>
    <ThemedText type="title" accessibilityRole="header" style={[compact ? styles.compactTitle : styles.storyTitle, { color: palette.onBand }]}>
      {isCard ? w.goToCard : w.goToAccount}
    </ThemedText>
    {isCard && <View style={styles.centered}>
      <CardFan width={Math.min(width - 40, compact ? 260 : 340)} />
    </View>}
    <View style={styles.heading}>
      <BankAvatar account={row.account} size={compact || large ? 52 : 64} />
      <ThemedText maxFontSizeMultiplier={STORY_TITLE_SMALL_MAX} numberOfLines={2}
        style={[styles.cardTitle, { color: palette.onBand }]}>{row.label}</ThemedText>
    </View>
    <TileRow stacked={large} testID="recap-account-tiles">
      <CountTile palette={palette} stacked={large} label={w.payments} value={row.count} />
      <MoneyTile palette={palette} moneySpec={moneySpec} stacked={large} label={w.spentLabel} fils={row.spendFils} />
    </TileRow>
  </View>;
}

function RhythmScene({ snapshot, moneySpec, palette, w, compact }: SceneProps) {
  const large = useLargeTextLayout();
  const { width, fontScale } = useWindowDimensions();
  const busiest = snapshot.busiestWeekday;
  const title = busiest ? weekdayName(busiest.day) : w.weekdays;
  const max = Math.max(1, ...snapshot.weekdayCounts);
  const barHeight = compact ? 110 : 164;
  const daySize = Math.min(54, (width - 48) / (Math.max(7, title.length) * 0.6 * Math.min(1.4, Math.max(1, fontScale))));
  return <View testID="recap-rhythm" style={styles.scene}>
    <View style={styles.heading}>
      {busiest && <ThemedText type="heading" style={{ color: palette.onBand }}>{w.topDay}</ThemedText>}
      <ThemedText accessibilityRole="header" type="display" maxFontSizeMultiplier={1.4}
        style={[compact ? styles.compactTitle : styles.storyTitle, busiest && { fontSize: daySize, lineHeight: daySize * 1.2 }, { color: palette.accent }]}>
        {title}
      </ThemedText>
      {busiest && <CardLabel text={w.paymentsCount(busiest.count)} palette={palette} />}
    </View>
    <View testID="recap-weekdays" style={[styles.dayTape, large && styles.wrap]}>
      {snapshot.weekdayCounts.map((count, day) => {
        const lead = count === max;
        return <View key={day} accessible accessibilityRole="image" accessibilityLabel={w.timeBar(weekdayName(day), count)}
          style={[styles.timeColumn, large && styles.dayCellLarge]}>
          <ThemedText type="smallBold" style={{ color: lead ? palette.accent : palette.onBand }}>{count}</ThemedText>
          {!large && <View style={[styles.timeTrack, { height: barHeight }]}>
            <GrowBar axis="height" size={count / max * barHeight} delay={day * 40}
              style={[styles.dayBar, { backgroundColor: lead ? palette.accent : palette.bandMark }]} />
          </View>}
          <ThemedText type="meta" maxFontSizeMultiplier={1.5} adjustsFontSizeToFit numberOfLines={1}
            style={{ color: lead ? palette.accent : palette.onBand }}>{w.dayShort(day)}</ThemedText>
        </View>;
      })}
    </View>
    <TileRow stacked={large}>
      <CountTile palette={palette} stacked={large} label={w.spendingDays} value={snapshot.spendingDays} />
      <MoneyTile palette={palette} moneySpec={moneySpec} stacked={large} label={w.average} fils={snapshot.averagePurchaseFils} />
    </TileRow>
  </View>;
}

function HighlightScene({ snapshot, moneySpec, palette, w, compact }: SceneProps) {
  const format = useMoneyFormat();
  const large = useLargeTextLayout();
  if (snapshot.descriptor.kind === 'year' && snapshot.monthlySeries.length) {
    const incomeOnly = snapshot.spendingCount === 0;
    const months = snapshot.monthlySeries.map((m) => ({ ...m, amount: incomeOnly ? m.incomeFils : m.spendFils }));
    const max = Math.max(1, ...months.map((m) => m.amount));
    // A partial month stays in the chart but cannot win the comparison.
    const closed = months.filter((m) => m.complete);
    const high = Math.max(...closed.map((m) => m.amount));
    const min = Math.min(...closed.map((m) => m.amount));
    const highs = closed.filter((m) => m.amount === high);
    const lows = closed.filter((m) => m.amount === min);
    return <View testID="recap-highlight" style={styles.scene}>
      <View style={styles.heading}>
        <CardLabel text={incomeOnly ? w.moneyIn : w.spentLabel} palette={palette} />
        <ThemedText accessibilityRole="header" type="title" style={[compact ? styles.compactTitle : styles.storyTitle, { color: palette.onBand }]}>
          {w.monthly}
        </ThemedText>
      </View>
      {highs.length === 1 && high > 0 && <TileRow stacked={large}>
        <MoneyTile palette={palette} moneySpec={moneySpec} stacked={large} label={w.highest} meta={highs[0].label} fils={high} />
        {min > 0 && min < high && lows.length === 1 && <MoneyTile palette={palette} moneySpec={moneySpec} stacked={large}
          label={w.quietest} meta={lows[0].label} fils={min} />}
      </TileRow>}
      <View testID="recap-year-bars" style={styles.yearBars}>
        {months.map((month, index) => <View key={month.key} testID={`recap-year-month-${month.key}`}
          style={styles.yearColumn} accessible accessibilityRole="image"
          accessibilityLabel={`${monthLabel(month.key)}, ${moneySaid(format, month.amount, moneySpec)}`}>
          <View style={[styles.yearLabel, large && styles.yearLabelStacked]}>
            <ThemedText type="meta" style={{ color: palette.onBandSecondary }}>{monthLabel(month.key)}</ThemedText>
            <ThemedText type="meta" tabular style={[styles.yearAmount, { color: palette.onBand }]}>
              {moneyLabel(format, month.amount, moneySpec)}
            </ThemedText>
          </View>
          <View style={[styles.yearBarTrack, { backgroundColor: palette.tile }]}>
            <GrowBar axis="width" delay={index * 35} size={Math.max(0, month.amount) / max * 100}
              style={[styles.yearBar, { backgroundColor: month.complete && month.amount === high ? palette.accent : palette.bandMark }]} />
          </View>
        </View>)}
      </View>
    </View>;
  }
  const purchase = snapshot.largestPurchase;
  if (!purchase) return null;
  const share = Math.round(purchase.amountFils / snapshot.totalSpendFils * 100);
  return <View testID="recap-highlight" style={styles.scene}>
    <ThemedText type="title" accessibilityRole="header" style={[compact ? styles.compactTitle : styles.storyTitle, { color: palette.onBand }]}>{w.biggest}</ThemedText>
    <View style={styles.bigPurchase}>
      <View style={styles.bigPurchaseTop}>
        <StoryLogo merchant={purchase} size={compact || large ? 84 : 112} />
        <ThemedText type="meta" style={{ color: palette.onBandSecondary }}>{shortDate(purchase.date)}</ThemedText>
      </View>
      <ThemedText maxFontSizeMultiplier={STORY_TITLE_MAX} numberOfLines={2}
        style={[styles.cardTitle, { color: palette.onBand }]}>{purchase.title}</ThemedText>
      <BandFigure fils={purchase.amountFils} moneySpec={moneySpec} palette={palette} size="hero" />
      {share > 0 && share < 100 && <ThemedText type="heading" style={{ color: palette.onBand }}>
        {w.purchaseShare(share)}
      </ThemedText>}
    </View>
  </View>;
}

function FinaleScene({ snapshot, moneySpec, palette, w, compact }: SceneProps) {
  const format = useMoneyFormat();
  const annual = snapshot.descriptor.kind === 'year';
  // Label, what is drawn, and what is said when that differs (a hidden amount).
  const money = (label: string, fils: number): [string, string, string] =>
    [label, moneyLabel(format, fils, moneySpec), moneySaid(format, fils, moneySpec)];
  const facts: [string, string, string?][] = [money(w.spentLabel, snapshot.totalSpendFils)];
  facts.push(money(w.moneyIn, snapshot.totalIncomeFils), money(w.net, snapshot.netFils));
  if (snapshot.spendingCount) {
    facts.push([w.payments, String(snapshot.spendingCount)], [w.merchants, String(snapshot.merchantCount)],
      [w.recordedQuietDays, String(snapshot.noSpendDays)]);
    if (snapshot.topCategories[0]) facts.push([w.categories, snapshot.topCategories[0].label]);
  } else {
    facts.push([w.incomeCount, String(snapshot.incomeCount)]);
  }
  return <View testID="recap-final" style={styles.scene}>
    <View style={styles.heading}>
      {snapshot.topMerchants.length > 0 && <View style={styles.logoLine}>
        {snapshot.topMerchants.map((merchant) => <StoryLogo key={merchant.key} merchant={merchant} size={48} />)}
      </View>}
      <ThemedText accessibilityRole="header" maxFontSizeMultiplier={STORY_TITLE_MAX}
        style={[compact ? styles.compactTitle : styles.storyTitle, styles.centerText, { color: palette.onBand }]}>
        {annual ? w.yearFinale : w.monthFinale}
      </ThemedText>
      <ThemedText type="small" style={[styles.centerText, { color: palette.onBandSecondary }]}>
        {snapshot.descriptor.kind === 'year' && snapshot.descriptor.through ? w.yearSoFar + ' · ' : ''}
        {storyDates(snapshot)}
      </ThemedText>
    </View>
    <View style={styles.receipt}>
      {facts.map(([label, value, said], index) => <View key={label} accessible accessibilityRole="text" accessibilityLabel={`${label}, ${said ?? value}`}
        style={[styles.finalFact, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.bandRule }]}>
        <ThemedText type="meta" style={{ color: palette.onBandSecondary }}>{label}</ThemedText>
        <ThemedText type="smallBold" tabular style={[styles.finalValue, { color: palette.onBand, textAlign: alignEnd() }]}>{value}</ThemedText>
      </View>)}
    </View>
  </View>;
}

export function RecapStory({ snapshot, moneySpec, name = null, onClose, onDone = onClose }: {
  snapshot: RecapSnapshot;
  moneySpec: LedgerMoneySpec;
  /** The person's own name for the cover; null when the ledger has none. */
  name?: string | null;
  onClose: () => void;
  /** Done on the last card: the story was watched to its end. Closes like `onClose` unless given. */
  onDone?: () => void;
}) {
  const language = useLanguage();
  const w = recapWords(language);
  const scheme = useBandScheme();
  const insets = useSafeAreaInsets();
  const { ready, reducedMotion } = useMotionPreference();
  const active = useAppActive();
  const large = useLargeTextLayout();
  const { width, height } = useWindowDimensions();
  const [position, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const progress = useSharedValue(0);
  const scenes = useMemo(() => recapScenes(snapshot), [snapshot]);
  const index = Math.min(position, scenes.length - 1);
  const current = scenes[index]!;
  const annual = snapshot.descriptor.kind === 'year';
  const base = bandPalette(RECAP_SCENE_BANDS[current], scheme);
  const palette = storyPalette(base, current, annual);
  const compact = large || height < 740 || width < 360;
  const readingYear = annual && current === 'highlight';
  const [viewport, setViewport] = useState(0);
  const [content, setContent] = useState<{ scene: SceneKey; height: number } | null>(null);
  const overflows = content?.scene === current && viewport > 0 && content.height > viewport + 2;
  const manual = reducedMotion || large || readingYear || current === 'intro' || current === 'final' || overflows;

  const next = useCallback(() => {
    if (current === 'intro') setPaused(false);
    setIndex(at => at === index ? Math.min(scenes.length - 1, at + 1) : at);
  }, [current, index, scenes.length]);
  const previous = useCallback(() => {
    setIndex((at) => Math.max(0, Math.min(at, scenes.length - 1) - 1));
  }, [scenes.length]);
  const replay = () => {
    setPaused(false);
    setIndex(0);
  };

  // Native shared-value writes are queued. Reading back the previous
  // card's full bar here could start this card with a zero-duration timer.
  // Keep the reading clock on JS and use the UI value only for drawing.
  const elapsed = useRef(0);
  useEffect(() => {
    elapsed.current = 0;
    progress.value = manual ? 1 : 0;
  }, [current, manual, progress]);
  useEffect(() => {
    if (!ready || !active || manual || paused) return;
    const started = performance.now();
    const duration = Math.max(0, STORY_MS - elapsed.current);
    let running = true;
    const finish = () => {
      if (running) setIndex(at => at === index ? at + 1 : at);
    };
    progress.value = elapsed.current / STORY_MS;
    progress.value = withTiming(1, { duration, easing: Easing.linear }, (finished) => {
      if (finished) runOnJS(finish)();
    });
    return () => {
      running = false;
      elapsed.current = Math.min(STORY_MS, elapsed.current + performance.now() - started);
      cancelAnimation(progress);
    };
  }, [current, index, progress, ready, active, manual, paused]);

  const activeProgress = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.value }] }));
  const rtl = isRTL();
  const navigate = (event: { nativeEvent: { pageX: number } }) => {
    const x = event.nativeEvent.pageX;
    const back = index > 0 && (rtl ? width - x : x) < width * 0.34;
    // Keep Done explicit. A tap in the story should never open a review prompt.
    if (!back && current === 'final') return;
    void tapped();
    if (back) previous();
    else next();
  };

  const props: SceneProps = { snapshot, moneySpec, palette, w, compact };
  const renderScene = () => {
    switch (current) {
      case 'intro': return <StoryIntro {...props} name={name} />;
      case 'cover': return <CoverScene {...props} name={name} />;
      case 'where': return <WhereWhenScene {...props} />;
      case 'return': return <ReturnScene {...props} />;
      case 'category': return <CategoryScene {...props} />;
      case 'shift': return <ShiftScene {...props} />;
      case 'account': return <AccountScene {...props} />;
      case 'rhythm': return <RhythmScene {...props} />;
      case 'time': return <TimeOfDay {...props} />;
      case 'highlight': return <HighlightScene {...props} />;
      case 'final': return <FinaleScene {...props} />;
    }
  };
  const scene = renderScene();
  const kind = snapshot.descriptor.kind;
  const actionColor = { fill: palette.onBand, text: palette.band };
  const nextLabel = current === 'intro' ? reducedMotion || large ? w.viewStory : w.playStory
    : readingYear ? t('continueWord') : w.next;
  return <View testID="recap-story" style={[styles.root, {
    backgroundColor: palette.band, paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 12),
  }]}>
    <StatusBar style={palette.statusBar} />
    <View style={styles.topChrome}>
      <View style={styles.progressRow} accessible={false}>
        {scenes.map((key, i) => <View key={key} style={[styles.progressTrack, { backgroundColor: palette.bandRule }]}>
          {i < index && <View style={[StyleSheet.absoluteFillObject, styles.progressFill, { backgroundColor: palette.onBand }]} />}
          {i === index && <Animated.View style={[StyleSheet.absoluteFillObject, styles.progressFill, {
            backgroundColor: palette.onBand,
            transformOrigin: rtl ? 'right center' : 'left center',
          }, activeProgress]} />}
        </View>)}
      </View>
      <View style={styles.closeRow}>
        {index > 0 && <BandIconButton palette={palette}
          action={{ icon: 'chevron-left', label: t('back'), onPress: previous, testID: `recap-${kind}-previous` }} />}
        <View style={styles.brand} accessible accessibilityRole="text" accessibilityLiveRegion="polite"
          accessibilityLabel={w.position(index + 1, scenes.length)}>
          <WafraMark size={30} color={palette.onBand} />
          <ThemedText type="smallBold" maxFontSizeMultiplier={1.4} style={{ color: palette.onBand, flexShrink: 1 }}>
            {index === 0 ? w.recap : snapshot.descriptor.label}
          </ThemedText>
        </View>
        {!manual && <Pressable testID={`recap-${kind}-pause`} accessibilityRole="button" accessibilityLabel={paused ? w.resume : w.pause}
          style={({ pressed }) => [styles.pause, { backgroundColor: pressed ? palette.tile : 'transparent' }]}
          onPress={() => { tapped(); setPaused(value => !value); }}>
          {paused ? <View style={[styles.playGlyph, { borderLeftColor: palette.onBand }]} /> : <>
            <View style={[styles.pauseBar, { backgroundColor: palette.onBand }]} />
            <View style={[styles.pauseBar, { backgroundColor: palette.onBand }]} />
          </>}
        </Pressable>}
        <BandIconButton palette={palette} action={{ icon: 'close', label: w.close, onPress: onClose, testID: 'recap-close' }} />
      </View>
    </View>
    <View style={styles.touchArea}>
      <ScrollView key={current} testID={`recap-${kind}-scroll`} contentContainerStyle={styles.storyScroll}
        bounces={false} scrollEnabled={overflows}
        onLayout={(event) => setViewport(event.nativeEvent.layout.height)}
        onContentSizeChange={(_, height) => setContent(last =>
          last?.scene === current && last.height === height ? last : { scene: current, height })}>
        <Pressable testID={`recap-${kind}-touch`} haptic="none" accessible={false} focusable={false}
          onPress={navigate} style={({ pressed }) => [styles.storyScroll, pressed && current !== 'final' && { opacity: 0.86 }]}>
          <Animated.View entering={reducedMotion ? undefined : FadeIn.duration(140)}
            style={[styles.storySlide, readingYear && styles.readingSlide]}>
            {scene}
          </Animated.View>
        </Pressable>
      </ScrollView>
      <View style={styles.readingFooter}>
        {current === 'final' ? <>
          <EButton testID="recap-replay" palette={palette} label={w.replay} onPress={replay}
            color={{ fill: palette.tile, text: palette.onBand }} icon="repeat" size="compact" style={styles.storyButton} />
          <View style={styles.finalAction}>
            <EButton testID="recap-done" palette={palette} label={w.done} onPress={onDone} color={actionColor} style={styles.storyButton} />
          </View>
        </> : <EButton testID={`recap-${kind}-next`} palette={palette} label={nextLabel} onPress={next}
          icon={current === 'intro' ? 'play' : undefined} color={actionColor} style={styles.storyButton} />}
      </View>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden' },
  topChrome: { paddingHorizontal: BAND_GUTTER, paddingTop: 8, gap: 8, zIndex: 3 },
  progressRow: { flexDirection: 'row', gap: 4, height: 3 },
  progressTrack: { flex: 1, height: 3, borderRadius: 2, overflow: 'hidden' },
  progressFill: { borderRadius: 2 },
  closeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  touchArea: { flex: 1 },
  scene: { paddingTop: 4, paddingBottom: 8, gap: 16 },
  heading: { gap: 8 },
  flex: { flex: 1, minWidth: 0 },
  tabularSans: { fontVariant: ['tabular-nums'] },
  coverFigure: { gap: 6 },
  coverCoins: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, paddingTop: 6 },
  coverLine: { fontFamily: Fonts.sansSemi, fontSize: 26, lineHeight: 31, letterSpacing: -0.6 },
  coverLineCompact: { fontSize: 22, lineHeight: 27 },
  cardTitle: { fontFamily: Fonts.sansSemi, fontSize: 30, lineHeight: 36, letterSpacing: -0.8 },
  tiles: { gap: 10 },
  tileRow: { flexDirection: 'row', gap: 10 },
  tileRowStacked: { flexDirection: 'column' },
  tileStacked: { flex: 0, flexBasis: 'auto', flexGrow: 0, alignSelf: 'stretch' },
  tileCount: { fontFamily: Fonts.sansSemi, fontVariant: ['tabular-nums'], fontSize: 30, lineHeight: 36, letterSpacing: -0.8 },
  merchantFeature: { gap: 10, alignItems: 'center' },
  heroLogo: { marginVertical: 6, transform: [{ rotate: '-6deg' }] },
  first: { position: 'absolute', end: -16, bottom: -6, backgroundColor: storyColors.sun, paddingHorizontal: 12,
    paddingVertical: 6, borderWidth: 2, borderRadius: 24, borderColor: storyColors.ink, transform: [{ rotate: '12deg' }] },
  firstText: { color: storyColors.ink, fontFamily: Fonts.sansSemi, fontSize: 20, lineHeight: 24 },
  logoLine: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: 8 },
  stamps: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  monthStamp: { borderRadius: 18, paddingHorizontal: 12, paddingVertical: 6 },
  initial: { backgroundColor: storyColors.ink, alignItems: 'center', justifyContent: 'center' },
  initialText: { color: storyColors.paper, fontFamily: Fonts.sansSemi },
  shiftBar: { height: 32, borderRadius: 18 },
  dayBar: { borderRadius: 24 },
  wideTime: { flexBasis: '40%', flexGrow: 1 },
  wrap: { flexWrap: 'wrap' },
  merchantRow: { flexWrap: 'wrap', minHeight: 68, flexDirection: 'row', alignItems: 'center', alignContent: 'center', gap: 10, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 6 },
  timeBlock: { gap: 26 },
  timeBars: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  timeColumn: { flex: 1, alignItems: 'center', gap: 6, minWidth: 0 },
  timeTrack: { alignSelf: 'stretch', justifyContent: 'flex-end', alignItems: 'stretch' },
  timeBar: { borderRadius: 12 },
  timeLabel: { textAlign: 'center' },
  shareStack: { height: 36, flexDirection: 'row', gap: 4, overflow: 'hidden', borderRadius: 18 },
  shareSegment: { minWidth: 2 },
  categoryList: { gap: 0 },
  categoryRow: { minHeight: 52, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', gap: 10, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 6 },
  rankSquare: { width: 12, height: 12, borderRadius: 3 },
  dayTape: { flexDirection: 'row', gap: 5 },
  dayCellLarge: { flexBasis: '22%', flexGrow: 1 },
  bigPurchase: { gap: 16 },
  bigPurchaseTop: { flexWrap: 'wrap', gap: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  storyScroll: { flexGrow: 1 },
  readingSlide: { justifyContent: 'flex-start' },
  poster: { alignItems: 'center', gap: 6 },
  posterName: { color: storyColors.ink, textAlign: 'center', fontFamily: Fonts.sansSemi, fontSize: 29, lineHeight: 35, letterSpacing: -1 },
  posterYear: { alignSelf: 'stretch', color: storyColors.ink, fontFamily: Fonts.sansSemi, writingDirection: 'ltr', textAlign: 'center' },
  stamp: { backgroundColor: storyColors.ink, paddingHorizontal: 18, paddingVertical: 8, borderRadius: 100,
    transform: [{ rotate: '-5deg' }], marginTop: -10 },
  stampText: { textAlign: 'center', color: storyColors.sun, fontSize: 17, lineHeight: 22 },
  coinArt: { marginTop: 18, marginBottom: 6 },
  posterDate: { color: storyColors.ink, textAlign: 'center' },
  storySlide: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: BAND_GUTTER, paddingVertical: 16 },
  compactTitle: { fontFamily: Fonts.sansSemi, fontSize: 28, lineHeight: 33, letterSpacing: -0.9 },
  storyTitle: { fontFamily: Fonts.sansSemi, fontSize: 38, lineHeight: 42, letterSpacing: -1.6 },
  bigPercent: { fontFamily: Fonts.sansSemi, fontSize: 96, lineHeight: 104, letterSpacing: -5 },
  categoryName: { minWidth: 94 },
  centered: { alignSelf: 'center' },
  centerText: { textAlign: 'center' },
  merchantWide: { minWidth: '50%' },
  receipt: { paddingHorizontal: 18, borderRadius: 22, backgroundColor: storyColors.paper, paddingVertical: 12 },
  brand: { flex: 1, gap: 6, paddingHorizontal: 4, flexDirection: 'row', alignItems: 'center' },
  pause: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 },
  pauseBar: { width: 4, height: 16, borderRadius: 2 },
  playGlyph: { borderLeftWidth: 14, borderTopWidth: 9, borderBottomWidth: 9, borderColor: 'transparent' },
  storyButton: { borderRadius: 32 },
  readingFooter: { paddingHorizontal: BAND_GUTTER, paddingVertical: 8, gap: 8 },
  yearBars: { gap: 14 },
  yearColumn: { gap: 6 },
  yearLabel: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 },
  yearLabelStacked: { flexDirection: 'column', alignItems: 'flex-start' },
  yearAmount: { writingDirection: 'ltr', flexShrink: 1 },
  yearBarTrack: { height: 8, width: '100%', borderRadius: 4 },
  yearBar: { height: 8, borderRadius: 4 },
  finalAction: { marginTop: 'auto' },
  finalFact: { minHeight: 42, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', justifyContent: 'space-between', gap: 6, paddingVertical: 8 },
  finalValue: { flexShrink: 1 },
});
