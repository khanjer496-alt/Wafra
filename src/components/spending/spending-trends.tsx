import { Pressable } from '@/components/ui/pressable';
import { useCategoryCatalog } from '@/hooks/use-category-catalog';
import { spendingCopy, spendingTrendsCopy as copy } from '@/lib/reference-copy';
import { spendingShare, spendingShareLabel } from '@/lib/reference-presentation';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions, type ScrollView } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS, useSharedValue } from 'react-native-reanimated';
import { ThemedText } from '@/components/themed-text';
import { GlyphTile } from '@/components/ui/band/glyph-tile';
import { MerchantAvatar } from '@/components/ui/merchant-avatar';
import { Money } from '@/components/ui/money';
import { GrowBar } from '@/components/ui/grow-bar';
import { Icon } from '@/components/ui/icon';
import { useHoldInPlace } from '@/hooks/use-hold-in-place';
import { useTheme } from '@/hooks/use-theme';
import { useBand } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { useLedgerMoney } from '@/hooks/use-ledger-money';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { HIDDEN_AMOUNT, useMoneyFormat, type MoneyFormat } from '@/hooks/use-money-format';

import { ledgerWholeMajor, monthLabel, weekdayShort } from '@/lib/format';
import { tapped } from '@/lib/haptics';
import { isRTL } from '@/lib/i18n';
import {
  displayNumberConventions,
  type LedgerMoneySpec,
  wholeMajorUnits,
} from '@/lib/ledger-money';
import { leadWithSign } from '@/lib/money-code-run';
import type { CategoryMover, MerchantStat } from '@/lib/analytics';
import type { CategoryId } from '@/lib/types';

/**
 * Compact axis label — 12.4k, 1.2M — for the peak reference on the trends
 * chart. Whole major units at the ledger's own exponent (AED /100, JPY /1,
 * KWD /1000), with the device's decimal mark ("1,2k" on a German phone).
 */
function shortAmount(fils: number, spec: LedgerMoneySpec | null): string {
  const value = spec ? wholeMajorUnits(fils, spec) : ledgerWholeMajor(fils);
  const abs = Math.abs(value);
  const decimal = displayNumberConventions().decimal;
  const fixed = (n: number, digits: number) => n.toFixed(digits).replace('.', decimal);
  if (abs >= 1_000_000) return `${fixed(value / 1_000_000, abs >= 10_000_000 ? 0 : 1)}M`;
  if (abs >= 1_000) return `${fixed(value / 1_000, abs >= 10_000 ? 0 : 1)}k`;
  return `${value}`;
}

type MonthFlow = { key: string; incomeFils: number; expenseFils: number };
type Props = {
  months: readonly MonthFlow[];
  selectedKey: string;
  merchants: readonly MerchantStat[];
  /** Full period spending, independent of the top-three or top-eight cutoff. */
  totalFils: number;
  movers: readonly CategoryMover[];
  weekdays: readonly number[];
  periodLabel: string;
  comparisonLabel: string | null;
  /** Short names for the two sides, e.g. "Sep 2026" and "Aug 2026". */
  currentName?: string;
  previousName?: string | null;
  /**
   * The running month and the one before, both cut to the same first days
   * (`spendingThroughDay`): the selected month's chip compares these instead
   * of a part month with a whole one.
   */
  sameDays?: { key: string; previousKey: string; currentFils: number; previousFils: number } | null;
  onMonth: (key: string) => void;
  /** The page this sits in, to keep the chart still when a month is chosen on it. */
  scrollRef?: React.RefObject<ScrollView | null>;
  onMerchant: (name: string) => void;
  onCategory: (id: CategoryId) => void;
};

/** The same ranking and denominator on Categories, Compare and the full directory. */
export function SpendingMerchants({ merchants, totalFils, periodLabel, onMerchant }:
  Pick<Props, 'merchants' | 'totalFils' | 'periodLabel' | 'onMerchant'>) {
  const { say } = useMoneyFormat();
  const lang = useLanguage() === 'ar' ? 'ar' : 'en';
  const w = copy[lang];
  const theme = useTheme();
  const large = useLargeTextLayout();
  const moneySpec = useLedgerMoney();
  return <View style={styles.section} testID="spending-merchants">
    <View style={styles.compareBarHead}>
      <ThemedText type="smallBold" accessibilityRole="header" style={styles.sectionTitle}>{w.merchants}</ThemedText>
      <ThemedText type="meta" themeColor="textSecondary">{periodLabel}</ThemedText>
    </View>
    {merchants.map(m => {
      const share = `${spendingShareLabel(spendingShare(m.totalFils, totalFils), lang)} ${spendingCopy[lang].share}`;
      const amount = moneySpec ? say.formatMoneyText(m.totalFils, moneySpec) : say.formatAED(m.totalFils);
      const count = lang === 'ar'
        ? m.count === 1 ? 'عملية واحدة' : m.count === 2 ? 'عمليتان' : m.count <= 10 ? `${m.count} عمليات` : `${m.count} عملية`
        : m.count === 1 ? '1 transaction' : `${m.count} ${w.records}`;
      return <Pressable key={m.title} testID="spending-merchant" accessibilityRole="button"
        accessibilityLabel={`${m.title}, ${amount}, ${share}, ${count}`}
        onPress={() => onMerchant(m.title)} style={({ pressed }) => [styles.row, large && styles.rowStacked, styles.rule,
          { borderColor: theme.cardBorder, backgroundColor: pressed ? theme.backgroundSelected : 'transparent' }]}>
        <MerchantAvatar title={m.title} category={m.category} lookup={m.logoScope} size={36} />
        <View style={[styles.grow, large && styles.growStacked]}>
          <ThemedText type="smallBold">{m.title}</ThemedText>
          <ThemedText type="meta" themeColor="textSecondary">{count}</ThemedText>
        </View>
        <View style={[styles.change, large && styles.changeStacked]}>
          <Money fils={m.totalFils} type="smallBold" />
          <ThemedText type="meta" tabular testID="spending-merchant-share" themeColor="textSecondary">{share}</ThemedText>
        </View>
      </Pressable>;
    })}
    {merchants.length === 0 && <ThemedText type="meta" themeColor="textSecondary" style={styles.empty}>{w.noMerchants}</ThemedText>}
  </View>;
}

/** The month a finger at `x` is over, mirrored in Arabic; -1 before the chart is measured. */
function monthAt(x: number, width: number, count: number, rtl: boolean): number {
  'worklet';
  if (width <= 0 || count === 0) return -1;
  return Math.max(0, Math.min(count - 1, Math.floor((rtl ? width - x : x) / width * count)));
}

/**
 * Six months of income and spending, and the selected month's figures.
 *
 * A finger can also slide along the bars: the highlight and the figures under
 * the chart follow it with a tick per month, and letting go selects the month.
 * Only this panel moves with the finger. The period belongs to the whole app,
 * and every total on the screen is worked out again when it changes, so it
 * changes once, at the end.
 */
function Cashflow(p: Pick<Props, 'months' | 'selectedKey' | 'sameDays' | 'onMonth'>) {
  const format = useMoneyFormat();
  const theme = useTheme(); const lang = useLanguage(); const large = useLargeTextLayout();
  const moneySpec = useLedgerMoney();
  const moneyLabel = (fils: number, { formatMoneyText, formatAED }: MoneyFormat['say'] = format) => moneySpec
    ? formatMoneyText(Math.round(fils), moneySpec) : formatAED(fils);
  const { months, selectedKey, onMonth } = p;
  /** The month under a sliding finger; null when none is. */
  const [sliding, setSliding] = useState<string | null>(null);
  const shownKey = sliding ?? selectedKey;
  const slideEnded = useRef(0);
  const rtl = isRTL();
  const chartWidth = useSharedValue(0);
  /** The month last reported to JS, by position; -1 while nothing slides. */
  const under = useSharedValue(-1);
  const reach = useCallback((index: number, first: boolean) => {
    const key = months[index]?.key;
    if (!key) return;
    // As on the tab bar: a tick for each month reached, not for the one already selected.
    if (!first || key !== selectedKey) tapped();
    setSliding(key);
  }, [months, selectedKey]);
  const letGo = useCallback((index: number) => {
    slideEnded.current = Date.now();
    setSliding(null);
    const key = months[index]?.key;
    if (key && key !== selectedKey) onMonth(key);
  }, [months, onMonth, selectedKey]);
  const slide = useMemo(() => {
    const follow = (x: number) => {
      'worklet';
      const index = monthAt(x, chartWidth.value, months.length, rtl);
      if (index < 0 || index === under.value) return;
      const first = under.value < 0;
      under.value = index;
      runOnJS(reach)(index, first);
    };
    // Sideways only: an up or down movement is the page's scroll.
    return Gesture.Pan().activeOffsetX([-8, 8]).failOffsetY([-12, 12]).maxPointers(1)
      .onStart((event) => { under.value = -1; follow(event.x); })
      .onUpdate((event) => { follow(event.x); })
      .onFinalize((_event, success) => {
        // A tap never became a slide: the month's own button answers it.
        if (under.value < 0) return;
        const index = success ? under.value : -1;
        under.value = -1;
        runOnJS(letGo)(index);
      });
  }, [chartWidth, letGo, months.length, reach, rtl, under]);
  const { width, fontScale } = useWindowDimensions();
  // Keep compact chart labels only when they fit. The visible detail list
  // below always names every month and both exact amounts.
  const showAllTrendLabels = !large && (Math.min(width, 800) - 146) / 6 >= (lang === 'ar' ? 58 : 32) * fontScale;
  const w = copy[lang === 'ar' ? 'ar' : 'en'];
  const max = Math.max(1, ...months.flatMap((m) => [m.incomeFils, m.expenseFils]));
  const selected = months.find((m) => m.key === shownKey);
  const latest = months.at(-1);
  const canReturnToLatest = !!latest && latest.key !== shownKey;
  const hasActivity = (month: MonthFlow) => month.incomeFils !== 0 || month.expenseFils !== 0;
  const monthDescription = (month: MonthFlow) => hasActivity(month)
    ? `${monthLabel(month.key)}. ${w.income}: ${moneyLabel(month.incomeFils, format.say)}. ${w.spending}: ${moneyLabel(month.expenseFils, format.say)}`
    : `${monthLabel(month.key)}. ${w.noData}`;
  const monthFigures = (month: MonthFlow) => hasActivity(month) ? (
    <View style={[styles.monthFigures, large && styles.stackColumn]}>
      <View style={[styles.monthFigure, large && styles.stackColumn]}><ThemedText type="meta">{w.income}</ThemedText><Money fils={month.incomeFils} type="meta" /></View>
      <View style={[styles.monthFigure, large && styles.stackColumn]}><ThemedText type="meta">{w.spending}</ThemedText><Money fils={month.expenseFils} type="meta" /></View>
    </View>
  ) : <ThemedText type="meta" themeColor="textSecondary">— {w.noData}</ThemedText>;
  // Selected-month net & delta let a Trends viewer read "is this month up or
  // down and by how much" in the same look as the bars. Compare with the
  // immediately previous month in the same six-month window, so a selection at
  // the far left has no comparison and the chip stays hidden rather than
  // showing an implausible +100%.
  const selectedIndex = months.findIndex((m) => m.key === shownKey);
  const previous = selectedIndex > 0 ? months[selectedIndex - 1] : null;
  // A running month is compared with the same days of the month before.
  const like = selected && previous && p.sameDays && p.sameDays.key === selected.key && p.sameDays.previousKey === previous.key
    ? p.sameDays : null;
  const currentExpense = like ? like.currentFils : selected?.expenseFils ?? 0;
  const previousExpense = like ? like.previousFils : previous?.expenseFils ?? 0;
  const deltaFils = selected && previous ? currentExpense - previousExpense : 0;
  const deltaPct = selected && previous && previousExpense > 0
    ? Math.round((deltaFils / previousExpense) * 100) : null;
  return <View style={[styles.panel, { backgroundColor: 'transparent', borderColor: theme.cardBorder }]}>
    <ThemedText type="heading">{w.cashflow}</ThemedText>
    <ThemedText type="meta" themeColor="textSecondary">{w.sixMonths} · {months[0] ? monthLabel(months[0].key, true) : ''} — {months.at(-1) ? monthLabel(months.at(-1)!.key, true) : ''}</ThemedText>
    <View style={styles.chartWrap}>
      {/* The axis is scale decoration (every month's exact figures are in
          the list below the chart); at the accessibility sizes its labels
          cannot fit a 34pt gutter, so the bars take the full width instead. */}
      {!large && <View style={styles.axis} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <ThemedText type="nano" themeColor="textTertiary" style={styles.axisLabel}>{format.hidden ? HIDDEN_AMOUNT : shortAmount(max, moneySpec)}</ThemedText>
        <ThemedText type="nano" themeColor="textTertiary" style={styles.axisLabel}>{format.hidden ? HIDDEN_AMOUNT : shortAmount(max / 2, moneySpec)}</ThemedText>
        <ThemedText type="nano" themeColor="textTertiary" style={styles.axisLabel}>0</ThemedText>
      </View>}
      <View style={styles.chartBody}>
        <View style={styles.grid} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
          <View style={[styles.gridline, { backgroundColor: theme.cardBorder }]} />
          <View style={[styles.gridline, { backgroundColor: theme.cardBorder, opacity: 0.6 }]} />
          <View style={[styles.gridline, { backgroundColor: theme.cardBorderStrong }]} />
        </View>
        <GestureDetector gesture={slide} touchAction="pan-y"><View style={styles.chart} collapsable={false} testID="cashflow-chart"
          onLayout={(event) => { chartWidth.value = event.nativeEvent.layout.width; }}>
          {months.map((month) => {
            const isSelected = month.key === shownKey;
            const inH = Math.max(0, month.incomeFils / max * 100);
            const outH = Math.max(0, month.expenseFils / max * 100);
            return <Pressable key={month.key} haptic="none" accessibilityRole="button"
              testID={`cashflow-month-${month.key}`}
              aria-selected={isSelected}
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={monthDescription(month)}
              onPress={() => {
                // The browser build still clicks the bar a slide began on.
                if (isSelected || sliding !== null || Date.now() - slideEnded.current < 100) return;
                tapped(); onMonth(month.key);
              }}
              hitSlop={{ top: 5, bottom: 5, left: 0, right: 0 }}
              pressRetentionOffset={{ top: 18, bottom: 18, left: 8, right: 8 }}
              style={({ pressed }) => [styles.column, {
                backgroundColor: pressed && !isSelected && sliding === null ? theme.backgroundSelected : 'transparent',
                opacity: pressed && sliding === null ? 0.7 : 1,
              }]}>
              <View style={[styles.barPair, isSelected && { backgroundColor: theme.backgroundSelected, borderRadius: 6 }]}>
                <View style={[styles.bar, styles.barIn, { height: `${inH}%`, backgroundColor: theme.primary, opacity: isSelected || month.incomeFils === 0 ? 1 : 0.85 }]} />
                <View style={[styles.bar, styles.barOut, { height: `${outH}%`, backgroundColor: theme.expenseGraphic, opacity: isSelected || month.expenseFils === 0 ? 1 : 0.7 }]} />
              </View>
              {showAllTrendLabels && <View style={styles.monthLabel}>
                <ThemedText type="nano" themeColor={isSelected ? 'text' : 'textTertiary'}>{monthLabel(month.key, true).split(' ')[0]}</ThemedText>
                <View collapsable={false} style={[styles.nowTick, { backgroundColor: isSelected ? theme.text : 'transparent' }]} />
              </View>}
            </Pressable>;
          })}
        </View></GestureDetector>
      </View>
    </View>
    <View style={styles.legend}>
      <View style={styles.legendItem}><View style={[styles.dot, { backgroundColor: theme.primary }]} /><ThemedText type="meta">{w.income}</ThemedText></View>
      <View style={styles.legendItem}><View style={[styles.dot, { backgroundColor: theme.expenseGraphic }]} /><ThemedText type="meta">{w.spending}</ThemedText></View>
    </View>
    {selected && <View style={[styles.selected, { backgroundColor: theme.backgroundSelected, borderColor: theme.cardBorder }]} accessibilityLiveRegion="polite">
      <View style={styles.selectedHead}>
        <ThemedText type="smallBold">{monthLabel(selected.key)}</ThemedText>
        <View style={styles.selectedHeadActions}>
          {canReturnToLatest && latest ? <Pressable
            accessibilityRole="button"
            accessibilityLabel={w.latest}
            onPress={() => { tapped(); onMonth(latest.key); }}
            hitSlop={6}
            style={({ pressed }) => [styles.latestButton, {
              borderColor: theme.cardBorder,
              backgroundColor: pressed ? theme.background : 'transparent',
            }]}>
            <ThemedText inControl type="meta" style={{ color: theme.primary }}>{w.latest}</ThemedText>
          </Pressable> : null}
          {deltaPct !== null && <View style={[styles.deltaChip, {
            backgroundColor: theme.background,
            borderColor: deltaFils > 0 ? theme.expenseSoftBorder : theme.primaryBorder,
          }]}>
            <Icon name={deltaFils > 0 ? 'arrow-up' : 'arrow-down'} size={12}
              color={deltaFils > 0 ? theme.expenseGraphic : theme.primary} />
            <ThemedText inControl type="meta" tabular themeColor={deltaFils > 0 ? 'expense' : 'income'}>
              {Math.abs(deltaPct)}% {deltaFils > 0 ? w.more : w.fewer}
            </ThemedText>
          </View>}
        </View>
      </View>
      {/* A running month's chip compares the same days; said on its own line so the chip stays short. */}
      {like && previous && deltaPct !== null ? <ThemedText type="meta" themeColor="textSecondary" testID="cashflow-same-days">
        {w.sameDaysOf(monthLabel(previous.key, true).split(' ')[0] ?? '')}</ThemedText> : null}
      {monthFigures(selected)}
      <View style={[styles.selectedNetRow, large && styles.stackColumn]}>
        <ThemedText type="meta" themeColor="textTertiary">{w.net}</ThemedText>
        <Money fils={selected.incomeFils - selected.expenseFils} type="smallBold" sign="auto"
          color={selected.incomeFils - selected.expenseFils < 0 ? theme.expense : theme.income} />
      </View>
    </View>}
    {/* Exact values stay visible for every month, including wide layouts. */}
    <View style={styles.monthDetails} testID="cashflow-month-details">
      {p.months.map((month) => <Pressable key={month.key} haptic="none" testID={`cashflow-detail-${month.key}`}
        accessibilityRole="button" accessibilityLabel={monthDescription(month)}
        aria-selected={month.key === p.selectedKey}
        accessibilityState={{ selected: month.key === p.selectedKey }}
        onPress={() => { if (month.key !== p.selectedKey) { tapped(); onMonth(month.key); } }}
        pressRetentionOffset={12}
        style={[styles.monthDetail, { borderColor: theme.cardBorder }]}>
        <ThemedText type="smallBold">{monthLabel(month.key)}</ThemedText>
        {monthFigures(month)}
      </Pressable>)}
    </View>
    <ThemedText type="meta" themeColor="textTertiary">{w.partial}</ThemedText>
  </View>;
}

/**
 * Spending → Compare, on the sheet. The band above states the comparison in
 * one sentence; here the categories that moved it lead as paired bars, then
 * the six-month income/spending history, top merchants and weekday pattern
 * (the former Trends and Stats content) stay reachable below them.
 */
export function SpendingTrends(p: Props) {
  const format = useMoneyFormat();
  const { categoryLabel } = useCategoryCatalog();
  const theme = useTheme(); const band = useBand('spending'); const lang = useLanguage(); const large = useLargeTextLayout();
  const moneySpec = useLedgerMoney();
  const moneyLabel = (fils: number, { formatMoneyText, formatAED }: MoneyFormat['say'] = format) => moneySpec
    ? formatMoneyText(Math.round(fils), moneySpec) : formatAED(fils);
  const w = copy[lang === 'ar' ? 'ar' : 'en']; const [patterns, setPatterns] = useState(false);
  const weekdayMax = Math.max(1, ...p.weekdays);
  const { anchor, hold } = useHoldInPlace(p.scrollRef, p.selectedKey);
  const { onMonth, selectedKey } = p;
  const chooseMonth = useCallback((key: string) => {
    if (key === selectedKey) return;
    hold(); onMonth(key);
  }, [hold, onMonth, selectedKey]);
  return <View style={styles.root} testID="spending-trends">
    <View style={styles.section} testID="spending-compare">
      {/* The sentence that answers "more or less than last time" sits on the
          band above; the categories that moved it are listed here, each with
          this period's bar in the band tint over the earlier one in the
          secondary text tone, both on the rule-tone track. Colour carries "now" and "then", never a category. */}
      {([['more', p.movers.filter((m) => m.deltaFils > 0)], ['less', p.movers.filter((m) => m.deltaFils < 0)]] as const).map(([kind, list]) =>
        list.length === 0 ? null : <View key={kind} style={styles.compareGroup}>
          <ThemedText type="smallBold" accessibilityRole="header" style={styles.sectionTitle}>{kind === 'more' ? w.spendingMore : w.spendingLess}</ThemedText>
          {list.map((m) => {
            const scale = Math.max(1, m.currentFils, m.previousFils);
            return <Pressable key={m.category} accessibilityRole="button" onPress={() => p.onCategory(m.category)}
              testID={`spending-mover-${m.category}`}
              accessibilityLabel={`${categoryLabel(m.category, lang)}. ${p.periodLabel} ${moneyLabel(m.currentFils, format.say)}. ${p.comparisonLabel ?? ''} ${moneyLabel(m.previousFils, format.say)}. ${m.deltaFils > 0 ? w.more : w.fewer} ${moneyLabel(Math.abs(m.deltaFils), format.say)}`}
              style={({ pressed }) => [styles.compareRow, styles.rule, { borderColor: band.rule, opacity: pressed ? 0.7 : 1 }]}>
              <View style={[styles.compareTop, large && styles.compareTopLarge]}>
                <GlyphTile category={m.category} palette={band} size={34} tone="category" />
                <ThemedText type="smallBold" style={[styles.grow, large && styles.compareNameLarge]}>{categoryLabel(m.category, lang)}</ThemedText>
                <ThemedText type="smallBold" tabular>
                  {leadWithSign(format.hidden ? '' : m.deltaFils > 0 ? '+' : '−', moneyLabel(Math.abs(m.deltaFils)))}</ThemedText>
              </View>
              {([[p.currentName ?? p.periodLabel, m.currentFils, band.tint], [p.previousName ?? p.comparisonLabel ?? '', m.previousFils, band.textSecondary]] as const).map(([label, fils, color], index) =>
                <View key={index} style={styles.compareBarStack}>
                  <View style={[styles.compareBarHead, large && styles.stackColumn]}>
                    <ThemedText type="meta" style={{ color: band.textSecondary }}>{label}</ThemedText>
                    <Money fils={fils} type="meta" />
                  </View>
                  {/* Both bars sit on the rule-tone track, so a period at zero
                      still reads as an empty bar rather than a missing one. */}
                  <View style={[styles.compareTrack, { backgroundColor: band.rule }]}>
                    {/* The earlier period recedes, so the two bars differ by more than shade. */}
                    <GrowBar axis="width" delay={index * 50} size={fils / scale * 100}
                      style={{ height: 10, borderRadius: 5, backgroundColor: color, opacity: index === 0 ? 1 : 0.45 }} />
                  </View>
                </View>)}
            </Pressable>;
          })}
        </View>)}
      {p.movers.length === 0 && <ThemedText type="meta" themeColor="textSecondary" style={styles.empty}>{w.noChange}</ThemedText>}
    </View>

    {/* A month's list of changed categories is longer or shorter than the last
        one's: without this the chart jumps away from the finger that chose it. */}
    <View ref={anchor} collapsable={false}>
      <Cashflow months={p.months} selectedKey={p.selectedKey} sameDays={p.sameDays} onMonth={chooseMonth} />
    </View>

    <SpendingMerchants merchants={p.merchants} totalFils={p.totalFils} periodLabel={p.periodLabel} onMerchant={p.onMerchant} />

    <Pressable accessibilityRole="button" accessibilityState={{ expanded: patterns }} onPress={() => setPatterns(!patterns)} style={styles.disclosure}>
      <ThemedText type="smallBold">{w.patterns}</ThemedText><Icon name={patterns ? 'chevron-down' : 'chevron-right'} size={18} color={theme.textSecondary} />
    </Pressable>
    {patterns && <View style={[styles.panel, { borderColor: theme.cardBorder, backgroundColor: 'transparent' }]}>
      <ThemedText type="meta" themeColor="textSecondary">{p.periodLabel}</ThemedText>
      {p.weekdays.map((fils, day) => <View key={day} style={styles.weekday} accessible accessibilityLabel={`${weekdayShort(day)}, ${moneyLabel(fils, format.say)}`}>
        <View style={[styles.compareBarHead, large && styles.stackColumn]}>
          <ThemedText type="meta">{weekdayShort(day)}</ThemedText>
          <Money fils={fils} type="meta" />
        </View>
        <View style={[styles.weekdayTrack, { backgroundColor: theme.track }]}><View style={{ height: 6, borderRadius: 3, width: `${fils / weekdayMax * 100}%`, backgroundColor: theme.primary }} /></View>
      </View>)}
      <ThemedText type="meta" themeColor="textSecondary">{w.patternsNote}</ThemedText>
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  monthFigures: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  monthFigure: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, flexShrink: 1, maxWidth: '100%' },
  // Label over figure at the accessibility sizes: a row-wrapping pair is sized
  // to its widest content and would push the figure past the screen edge.
  stackColumn: { flexDirection: 'column', alignItems: 'flex-start', gap: 2 },
  monthDetails: { gap: 12 }, monthDetail: { minHeight: 48, gap: 6, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12 },
  root: { gap: 18 }, panel: { paddingVertical: 8, gap: 10 },
  chartWrap: { flexDirection: 'row', gap: 8, marginTop: 4, alignItems: 'flex-start' },
  axis: { width: 34, height: 148, justifyContent: 'space-between', alignItems: 'flex-end' },
  axisLabel: { textAlign: 'right' },
  chartBody: { flex: 1, minWidth: 0, position: 'relative' },
  grid: { position: 'absolute', left: 0, right: 0, top: 0, height: 148, justifyContent: 'space-between' },
  gridline: { height: StyleSheet.hairlineWidth },
  chart: { flexDirection: 'row', gap: 4 },
  column: { flex: 1, minWidth: 0, gap: 6, borderRadius: 8 },
  barPair: { height: 148, alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'center', gap: 3, paddingHorizontal: 3, paddingBottom: 2 },
  bar: { width: '36%' },
  barIn: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barOut: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  monthLabel: { alignItems: 'center', gap: 2 },
  nowTick: { width: 12, height: 2, borderRadius: 1 },
  month: { textAlign: 'center', fontSize: 12, lineHeight: 18 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 18 }, legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  selected: { paddingVertical: 10, paddingHorizontal: 12, gap: 8, borderWidth: 1, borderRadius: 12 },
  selectedHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  selectedHeadActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 6 },
  latestButton: { minHeight: 30, minWidth: 54, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  selectedNetRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 6 },
  deltaChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  section: { gap: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, paddingVertical: 13 }, rule: { borderTopWidth: StyleSheet.hairlineWidth },
  grow: { flex: 1, minWidth: 100, gap: 4 },
  // At the accessibility sizes the avatar sits above the name and the figure
  // below it, so a long merchant name gets the row's full width.
  rowStacked: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'flex-start' },
  growStacked: { flex: 0, flexBasis: 'auto', alignSelf: 'stretch' }, change: { alignItems: 'flex-end', gap: 4, maxWidth: '100%' },
  changeStacked: { alignItems: 'flex-start' },
  sectionTitle: { fontSize: 17, lineHeight: 24 },
  compareGroup: { gap: 2, paddingTop: 10 },
  compareRow: { paddingVertical: 12, gap: 6 },
  compareTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  // Both periods share the full track width. Labels wrap above the bars,
  // so an unusually large amount never changes their relative scale.
  compareTopLarge: { flexWrap: 'wrap' },
  compareNameLarge: { flexBasis: '100%' },
  compareBarStack: { gap: 4 },
  compareTrack: { height: 10, borderRadius: 5, overflow: 'hidden' },
  compareBarHead: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  empty: { paddingVertical: 20 }, disclosure: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48 },
  weekday: { gap: 6 }, weekdayTrack: { width: '100%', height: 6, borderRadius: 3 },
});
