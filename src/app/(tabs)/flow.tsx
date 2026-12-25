import { Pressable } from '@/components/ui/pressable';
import { useCategoryCatalog } from '@/hooks/use-category-catalog';
/** Spending owns categories, their limits, transactions and the former Stats insights. */
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions, type ScrollView } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useLocalSearchParams } from 'expo-router';
import { useRouter } from '@/hooks/use-app-router';
import { CaptureRefreshControl } from '@/components/capture-refresh-control';
import { ThemedText } from '@/components/themed-text';
import { TransactionRow } from '@/components/transaction-row';
import { EntryDetailSheet } from '@/components/entry-detail-sheet';
import { MerchantSpendingLink } from '@/components/merchant-spending-link';
import { LimitSheet } from '@/components/limit-sheet';
import { PeriodSheet } from '@/components/period-sheet';
import { SpendingOverview, spendingCopy, type CategoryFilter } from '@/components/spending/spending-overview';
import { SpendingMerchants, SpendingTrends } from '@/components/spending/spending-trends';
import { SpendingCalendar } from '@/components/spending/spending-calendar';
import { SpendingCategoriesBand, SpendingCompareBand } from '@/components/spending/spending-band';
import { BAND_GUTTER, BandScaffold } from '@/components/ui/band-scaffold';
import { BandFigure } from '@/components/ui/band/band-figure';
import { BandSegmented } from '@/components/ui/band/band-segmented';
import { EButton } from '@/components/ui/band/e-button';
import { GlyphTile } from '@/components/ui/band/glyph-tile';
import { LimitStatusBar } from '@/components/ui/band/status-bar';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Icon } from '@/components/ui/icon';
import { Money } from '@/components/ui/money';
import { SearchField } from '@/components/ui/search-field';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { useMoneyLocaleKey } from '@/hooks/use-ledger-money';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useReportingClock } from '@/hooks/use-today';
import { useMoneyFormat } from '@/hooks/use-money-format';
import { useShowAmountsAction } from '@/hooks/use-show-amounts-action';
import { categoryTrend, dayOfWeekSpend, monthComparison, spendingThroughDay, topMerchants } from '@/lib/analytics';
import { assistantCopy } from '@/lib/assistant-copy';
import { everydayBandCopy } from '@/lib/everyday-band-copy';
import { ledgerTypicalMinor, monthEndISO, monthKey, monthLabel, monthStartISO, shiftMonthKey, shortDateWithYear, toISODate } from '@/lib/format';
import { summarizeForeignActivity } from '@/lib/fx-summary';
import { tapped } from '@/lib/haptics';
import { summarizeMonth } from '@/lib/insights';
import { internalTransferIdsForState, isIncome, isSpending, liveAccountIds } from '@/lib/ledger';
import { displayNumberConventions } from '@/lib/ledger-money';
import { ledgerCurrencyCode } from '@/lib/markets';
import { inPeriod, periodLabel, periodRange, periodScanWindow, previousPeriod } from '@/lib/period';
import { usePeriod } from '@/lib/period-context';
import { periodDayProgress } from '@/lib/period-pace';
import { spendingTrendsCopy } from '@/lib/reference-copy';
import { spendingDailyView } from '@/lib/spending-daily';
import { monthEndForecast, spendingChanges } from '@/lib/spending-outlook';
import { spendingCategoryRows, spendingShare, spendingShareLabel } from '@/lib/reference-presentation';
import { useStoreSelector } from '@/lib/store';
import { historyStatusOnly } from '@/lib/store-selection';
import { t, tf } from '@/lib/i18n';
import { createPreviewSearch } from '@/lib/transaction-filter';
import { merchantSpendingHref } from '@/lib/merchant-spending';
import type { CategoryId, Transaction } from '@/lib/types';
import { transferActivityCopy } from '@/lib/transfer-activity-copy';
import { duplicateTransactionIds, isListedExternalTransfer } from '@/lib/transfer-activity';
import { isTransferCandidate } from '@/lib/transfer-reconciliation';
import { withIosTabGate } from '@/components/ios-tab-gate';

type ViewMode = 'categories' | 'compare' | 'calendar';
/**
 * Calendar replaced Activity (it always held the calendar and the filtered
 * list) and Compare replaced Trends. Old `view` links keep working.
 */
const VIEW_ALIASES: Record<string, ViewMode> = {
  categories: 'categories', compare: 'compare', calendar: 'calendar', activity: 'calendar', trends: 'compare',
};
const viewFromParam = (value: unknown): ViewMode | null => VIEW_ALIASES[String(value)] ?? null;
// This ScrollView is a preview. The full ledger is virtualized in Transactions.
const ACTIVITY_PREVIEW_LIMIT = 8;
const shortMonthLabel = (key: string) => monthLabel(key, true).replace(/\s+\d{4}$/, '');

function FlowScreen() {
  const { formatAED, formatCompactAED, say } = useMoneyFormat();
  const { categoryLabel, catalog } = useCategoryCatalog();
  useMoneyLocaleKey();
  const decimalMark = displayNumberConventions().decimal;
  // Design language E: Spending wears the clay band in both schemes.
  const band = useBand('spending'); const language = useLanguage(); const router = useRouter();
  const largeText = useLargeTextLayout();
  const params = useLocalSearchParams<{ view?: string; filter?: string }>();
  // Only what Spending draws. Import progress changes only the status-only
  // object, and only when the status itself does.
  const state = useStoreSelector(({ state: s }) => ({
    transactions: s.transactions, accounts: s.accounts, budgets: s.budgets,
    transferInternalIds: s.transferInternalIds, transferNormalizationVersion: s.transferNormalizationVersion,
    historyImport: historyStatusOnly(s.historyImport),
    // The foreign-activity summary reads the ledger currency from module state.
    ledgerMoney: s.ledgerMoney, marketId: s.marketId,
  }));
  const { period, setPeriod } = usePeriod();
  const w = spendingCopy[language === 'ar' ? 'ar' : 'en'];
  const words = everydayBandCopy(language);
  const transferWords = transferActivityCopy(language);
  const [view, setView] = useState<ViewMode>(viewFromParam(params.view) ?? 'categories');
  const requestedFilter = period.mode === 'month' && (params.filter === 'limited' || params.filter === 'unlimited' || params.filter === 'all')
    ? params.filter : undefined;
  const [filter, setFilter] = useState<CategoryFilter>(requestedFilter ?? 'all');
  const [query, setQuery] = useState('');
  const appliedQuery = useDeferredValue(query);
  const [periodOpen, setPeriodOpen] = useState(false);
  const [limitFor, setLimitFor] = useState<CategoryId | 'new' | null>(null);
  const [category, setCategory] = useState<CategoryId | null>(null);
  const [categoryHistoryEndKey, setCategoryHistoryEndKey] = useState<string | null>(null);
  const [entry, setEntry] = useState<Transaction | null>(null);
  // The Trends chart owns a stable six-month viewport while a user inspects
  // individual months. Without a separate anchor, tapping an older bar makes
  // that month the new end of the window, so the newest month disappears.
  const [trendWindowEndKey, setTrendWindowEndKey] = useState<string | null>(null);
  useEffect(() => {
    const next = viewFromParam(params.view);
    if (!next) return;
    setTrendWindowEndKey(null);
    setView(next);
  }, [params.view]);
  const [calendarDay, setCalendarDay] = useState<string | null>(null);
  const [calendarMonth, setCalendarMonth] = useState<string | undefined>(undefined);
  useEffect(() => { setFilter('all'); setCalendarDay(null); setCalendarMonth(undefined); }, [period]);
  // A plain tab visit drops the route params and should keep the person's selection.
  useEffect(() => { if (requestedFilter) setFilter(requestedFilter); }, [period, requestedFilter]);

  // The tab retains its scroll offset. Land an explicit Home budget link
  // at the breakdown, even when the summary alone fills a large-text screen.
  const scrollRef = useRef<ScrollView>(null);
  const categoryBottom = useRef(0);
  const budgetPending = useRef(false);
  const revealBudget = useCallback(() => {
    if (!budgetPending.current || !scrollRef.current || categoryBottom.current <= 0) return;
    scrollRef.current.scrollTo({ y: categoryBottom.current, animated: false });
    budgetPending.current = false;
    router.setParams({ view: undefined, filter: undefined });
  }, [router]);
  useFocusEffect(useCallback(() => {
    if (params.view !== 'categories' || requestedFilter !== 'limited' || view !== 'categories' || filter !== 'limited') return;
    // A mounted tab may already be measured. On cold entry onLayout
    // can arrive after this frame, so keep the request until then.
    const frame = requestAnimationFrame(() => {
      budgetPending.current = true;
      revealBudget();
    });
    return () => {
      budgetPending.current = false;
      cancelAnimationFrame(frame);
    };
  }, [params.view, requestedFilter, view, filter, revealBudget]));
  // Home's card and See all open every category from the top. The request is
  // spent once it lands, so the next tap is a fresh one whatever was chosen here.
  useFocusEffect(useCallback(() => {
    if (params.view !== 'categories' || params.filter !== 'all' || view !== 'categories' || filter !== 'all') return;
    const frame = requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      router.setParams({ view: undefined, filter: undefined });
    });
    return () => cancelAnimationFrame(frame);
  }, [params.view, params.filter, view, filter, router]));

  const live = useMemo(() => liveAccountIds(state.accounts), [state.accounts]);
  const internal = internalTransferIdsForState(state);
  // Transfers that still count as spending but are listed on the Transfers
  // screen instead of here. The test is row-local (no transfer graph on a tab)
  // and matches getTransferActivity membership exactly for spending rows.
  const hasTransferSpending = useMemo(() => {
    if (view !== 'calendar') return false;
    let duplicates: ReadonlySet<string> | undefined;
    const { start, end } = periodScanWindow(state.transactions, period);
    for (let i = start; i < end; i++) {
      const tx = state.transactions[i];
      if (!inPeriod(tx.date, period) || !isTransferCandidate(tx) || !isSpending(tx, live, internal)) continue;
      duplicates ??= duplicateTransactionIds(state.transactions);
      if (isListedExternalTransfer(tx, duplicates)) return true;
    }
    return false;
  }, [view, state.transactions, live, internal, period]);
  const summary = useMemo(() => summarizeMonth(state.transactions, period, live, internal), [state.transactions, period, live, internal]);
  const foreign = useMemo(() => view === 'categories'
    ? summarizeForeignActivity(
        state.transactions,
        (tx) => live.has(tx.accountId) && !internal.has(tx.id) && inPeriod(tx.date, period),
        ledgerCurrencyCode(),
      )
    : null,
    [view, state.transactions, period, live, internal, state.ledgerMoney, state.marketId]);
  const rows = useMemo(() => spendingCategoryRows(summary, state.budgets, period.mode === 'month'), [summary, state.budgets, period.mode]);
  const accountById = useMemo(() => new Map(state.accounts.map((a) => [a.id, a])), [state.accounts]);
  const [clock] = useReportingClock();
  const todayISO = toISODate(clock);
  const key = period.mode === 'month' ? period.key : monthKey(todayISO);
  const trendWindowAnchorKey = trendWindowEndKey ?? key;
  const setViewMode = (next: ViewMode) => {
    if (next === view) return;
    setTrendWindowEndKey(null);
    setView(next);
    // Tabs stay mounted. Once a person moves away from a linked view,
    // the next tap on that same Home link must be a fresh request.
    if (params.view) router.setParams({ view: undefined });
  };
  const chooseFilter = (next: CategoryFilter) => {
    if (next === filter) return;
    setFilter(next);
    if (params.filter) router.setParams({ filter: undefined });
  };
  const openCategory = (id: CategoryId) => {
    // Keep the visible six-month window anchored to the month the user opened.
    // Previously every bar tap moved the window itself, so tapping Aug while
    // viewing May–Oct replaced Oct with older months and made "back to latest"
    // impossible from the chart.
    setCategoryHistoryEndKey(key);
    setCategory(id);
  };
  const closeCategory = () => {
    setCategory(null);
  };
  // "Day 12 of 30" only while the selected money month is running. The
  // period's own first/last day (salary-day aware), never the calendar month.
  const pace = period.mode === 'month'
    ? periodDayProgress(monthStartISO(period.key), monthEndISO(period.key), todayISO) : null;
  const runningDay = pace?.day ?? null;
  const forecast = useMemo(() => monthEndForecast(state.transactions, period, todayISO, live, internal),
    [state.transactions, period, todayISO, live, internal]);
  const showChanges = view !== 'calendar';
  const changes = useMemo(() => showChanges ? spendingChanges(state.transactions, period, todayISO, live, internal) : null,
    [showChanges, state.transactions, period, todayISO, live, internal]);
  const merchants = useMemo(() => showChanges ? topMerchants(state.transactions, period, 8, live, internal) : [],
    [showChanges, state.transactions, period, live, internal]);
  const openMerchant = (name: string) => router.push(merchantSpendingHref(name));
  const selectedCategory = category === null ? null : rows.find((r) => r.category === category) ?? null;
  // The former Stats category history remains available in the relevant category detail.
  const categoryHistoryAnchor = categoryHistoryEndKey ?? key;
  const categoryHistory = useMemo(() => category ? categoryTrend(state.transactions, category, 6, categoryHistoryAnchor, live, internal) : [],
    [category, state.transactions, categoryHistoryAnchor, live, internal]);
  const categoryHistoryMax = Math.max(1, ...categoryHistory.map((month) => month.fils));
  const categorySpentFils = selectedCategory?.spentFils ?? 0;
  // The same share and label the category list prints, so the sheet can never
  // say "0%" beside a row that says "0.4%" for the same category and period.
  const categoryShareLabel = spendingShareLabel(spendingShare(categorySpentFils, summary.expenseFils), language);
  const categoryHistoryAverage = categoryHistory.length > 0
    ? Math.round(categoryHistory.reduce((total, month) => total + month.fils, 0) / categoryHistory.length)
    : 0;
  const categoryLatestKey = categoryHistory.at(-1)?.key ?? categoryHistoryAnchor;
  const categoryCanReturnToLatest = period.mode === 'month'
    && key !== categoryLatestKey
    && categoryHistory.some((month) => month.key === key);
  // A running month is set against the same first days of the earlier months
  // (as Compare does), never against whole months: on the 8th, eight days
  // against thirty always read as a fall.
  const categorySameDays = useMemo(
    () => category && runningDay !== null ? spendingThroughDay(state.transactions, categoryHistory.map((month) => month.key), runningDay, live, internal, category) : null,
    [category, runningDay, categoryHistory, state.transactions, live, internal]);
  const categoryCompare = period.mode === 'month'
    ? monthComparison(categoryHistory, key, categorySpentFils, categorySameDays) : null;
  const categoryMonthDeltaPercent = categoryCompare?.previousDeltaPercent ?? null;
  const categoryPreviousKey = categoryCompare?.previousKey ?? null;
  const categoryAverageDeltaPercent = categoryCompare && categoryCompare.averageFils > 0 ? categoryCompare.averageDeltaPercent : null;
  const categoryInsight = categoryAverageDeltaPercent == null
    ? `${w.average} ${formatAED(categoryHistoryAverage)}`
    : categoryCompare?.sameDays && pace
      ? Math.abs(categoryAverageDeltaPercent) <= 4
        ? w.nearAverageSameDays(pace.day)
        : categoryAverageDeltaPercent > 0
          ? w.aboveAverageSameDays(categoryAverageDeltaPercent, pace.day)
          : w.belowAverageSameDays(Math.abs(categoryAverageDeltaPercent), pace.day)
      : Math.abs(categoryAverageDeltaPercent) <= 4
        ? w.nearAverage
        : categoryAverageDeltaPercent > 0
          ? w.aboveAverage(categoryAverageDeltaPercent)
          : w.belowAverage(Math.abs(categoryAverageDeltaPercent));

  // The calendar counts exactly the rows the list below keeps: transfer
  // candidates drop out only when the Transfers screen lists them.
  const dailyView = useMemo(() => {
    if (view !== 'calendar') return null;
    let duplicates: ReturnType<typeof duplicateTransactionIds> | undefined;
    return spendingDailyView(state.transactions, period, live, internal, (transaction) => {
      if (!isTransferCandidate(transaction)) return true;
      duplicates ??= duplicateTransactionIds(state.transactions);
      return !isListedExternalTransfer(transaction, duplicates);
    }, { todayISO, monthKey: calendarMonth });
  }, [view, period, state.transactions, live, internal, todayISO, calendarMonth]);
  const calendarDays = dailyView?.days ?? [];
  const searchingCalendar = view === 'calendar' && !!appliedQuery.trim();
  const previewSearch = useMemo(() => searchingCalendar
    ? createPreviewSearch(language, state.accounts, catalog) : null,
    [searchingCalendar, language, state.accounts, catalog]);

  // Detailed analysis and activity sorting run only in the view that needs them.
  // A selected day or a calendar page narrows the scan. Keep the row checks
  // below for snapshots where the full ledger isn't in newest-first order.
  const sortedActivity = useMemo(() => {
    if (view !== 'calendar') return [];
    const matches = previewSearch?.({ query: appliedQuery, todayISO, decimalMark,
      amountCurrency: state.ledgerMoney?.currency, amountExponent: state.ledgerMoney?.exponent });
    const out: Transaction[] = [];
    const { start, end } = periodScanWindow(state.transactions, calendarDay !== null
      ? { mode: 'range', from: calendarDay, to: calendarDay }
      : dailyView?.paged ? { mode: 'range', from: dailyView.from, to: dailyView.to } : period);
    let duplicates: ReadonlySet<string> | undefined;
    for (let i = start; i < end; i++) {
      const tx = state.transactions[i];
      if (!inPeriod(tx.date, period)) continue;
      if (dailyView?.paged && calendarDay === null && (tx.date < dailyView.from || tx.date > dailyView.to)) continue;
      if (!isSpending(tx, live, internal)) continue;
      if (isTransferCandidate(tx)) {
        if (!duplicates) duplicates = duplicateTransactionIds(state.transactions);
        if (isListedExternalTransfer(tx, duplicates)) continue;
      }
      if (calendarDay !== null && tx.date !== calendarDay) continue;
      if (matches && !matches(tx)) continue;
      out.push(tx);
      if (out.length >= ACTIVITY_PREVIEW_LIMIT) break;
    }
    return out;
  }, [view, state.transactions, live, internal, period, appliedQuery, previewSearch, todayISO,
    decimalMark, state.ledgerMoney, calendarDay, dailyView]);
  const activity = sortedActivity;
  const analysis = useMemo(() => {
    if (view !== 'compare') return null;
    const keys = Array.from({ length: 6 }, (_, i) => shiftMonthKey(trendWindowAnchorKey, i - 5));
    const buckets = new Map(keys.map((key) => [key, { key, incomeFils: 0, expenseFils: 0 }]));
    const { start } = periodScanWindow(state.transactions, keys[keys.length - 1]!);
    const { end } = periodScanWindow(state.transactions, keys[0]!);
    for (let i = start; i < end; i++) {
      const tx = state.transactions[i];
      const txMonth = monthKey(tx.date);
      const bucket = buckets.get(txMonth); if (!bucket) continue;
      if (isIncome(tx, live, internal)) bucket.incomeFils += tx.amountFils;
      else if (isSpending(tx, live, internal)) bucket.expenseFils += tx.amountFils;
    }
    return { months: [...buckets.values()],
      previousName: (() => { const previous = previousPeriod(period); return previous ? periodLabel(previous) : null; })(),
      weekdays: dayOfWeekSpend(state.transactions, period, live, internal),
      // The running month's chip: the same first days of it and the month before.
      // Worked out whichever month is selected, since a finger sliding along
      // the bars can reach the running one.
      sameDays: (() => {
        const running = monthKey(todayISO);
        const day = periodDayProgress(monthStartISO(running), monthEndISO(running), todayISO)?.day;
        if (day === undefined || !buckets.has(running)) return null;
        const previousKey = shiftMonthKey(running, -1);
        const totals = spendingThroughDay(state.transactions, [previousKey, running], day, live, internal);
        return { key: running, previousKey, currentFils: totals.get(running) ?? 0, previousFils: totals.get(previousKey) ?? 0 };
      })() };
  }, [view, trendWindowAnchorKey, state.transactions, period, live, internal, todayISO]);

  const currentPeriodName = periodLabel(period);
  const spentLabel = pace ? words.spentThisMonth : words.spentIn(currentPeriodName);
  const openAssistant = () => router.push({ pathname: '/assistant', params: { question: assistantCopy.spendingChangedQuestion } });
  const selectedDay = calendarDay ? calendarDays.find((day) => day.dateISO === calendarDay) ?? null : null;
  const dayHeading = calendarDay
    ? new Date(`${calendarDay}T12:00:00Z`).toLocaleDateString(language === 'ar' ? 'ar-AE' : 'en-GB',
      { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
    : dailyView?.paged ? `${words.calendarRecent} · ${monthLabel(dailyView.monthKey, true)}` : words.calendarRecent;
  const trendsWords = spendingTrendsCopy[language === 'ar' ? 'ar' : 'en'];
  const comparisonLabel = changes ? periodLabel(changes.previous) : null;
  const rise = changes?.biggest;
  const riseTitle = trendsWords.biggestIncrease;
  const riseDetail = rise ? `${trendsWords.vs} ${comparisonLabel} · ${words.fixedLeftOut}` : '';
  const estimateLabel = forecast && trendsWords.forecastBy(shortDateWithYear(forecast.to));

  // Reserve the search target (and the eye while amounts are hidden) and the
  // nav gaps. Let wide date ranges wrap inside the chip instead of pushing
  // an action off-screen.
  const showAmounts = useShowAmountsAction();
  const { width } = useWindowDimensions();
  const availableWidth = Math.min(width, MaxContentWidth) - 2 * BAND_GUTTER;
  const periodWidth = availableWidth - (1 + showAmounts.length) * (44 + Spacing.two) - Spacing.two;
  const estimateAmount = forecast ? formatAED(forecast.projected) : '';
  const estimateScale = Math.max(1, availableWidth / (Math.max(1, estimateAmount.length) * 11));
  const periodPill = <Pressable testID="spending-period" accessibilityRole="button" accessibilityLabel={words.choosePeriod(currentPeriodName)}
    onPress={() => { tapped(); setPeriodOpen(true); }} style={({ pressed }) => [styles.periodChip,
      { backgroundColor: band.tile, maxWidth: periodWidth, opacity: pressed ? 0.7 : 1 }]}>
    <ThemedText inControl type="smallBold" style={{ color: band.onBand, flexShrink: 1 }}>{currentPeriodName}</ThemedText>
    <Icon name="chevron-down" size={16} color={band.onBand} />
  </Pressable>;
  const bandContent = <View style={styles.band} onLayout={({ nativeEvent: { layout } }) => {
    categoryBottom.current = view === 'categories' ? layout.y + layout.height : 0;
    revealBudget();
  }}>
    <View style={styles.periodSummary} testID="spending-period-summary">
      {periodRange(period) ? <ThemedText type="meta" style={{ color: band.onBandSecondary }}>{periodRange(period)}</ThemedText> : null}
      <BandFigure testID="spending-total" palette={band} label={words.totalSpent} fils={summary.expenseFils} />
      {forecast && <View testID="spending-forecast" style={styles.estimate} accessible accessibilityRole="text"
        accessibilityLabel={`${estimateLabel}, ${say.formatAED(forecast.projected)}. ${trendsWords.forecastMethod}`}>
        <ThemedText type="meta" style={{ color: band.onBandSecondary }}>{estimateLabel}</ThemedText>
        <ThemedText type="smallBold" tabular maxFontSizeMultiplier={estimateScale}
          style={{ color: band.onBand, flexShrink: 1 }}>{estimateAmount}</ThemedText>
      </View>}
      {!forecast && view === 'compare' && pace && pace.day < pace.of && <ThemedText type="meta" style={{ color: band.onBandSecondary }}>
        {trendsWords.forecastHistory}
      </ThemedText>}
    </View>
    <BandSegmented palette={band} label={words.spendingViews} value={view} onChange={setViewMode} testID="spending-views"
      segments={[
        { value: 'categories', label: w.categories, testID: 'spending-view-categories' },
        { value: 'compare', label: w.compare, testID: 'spending-view-compare' },
        { value: 'calendar', label: w.calendar, testID: 'spending-view-calendar' },
      ]} />
    {view === 'categories' && <SpendingCategoriesBand palette={band} label={spentLabel} totalFils={summary.expenseFils}
      paceLabel={null} rows={rows} showFigure={false} />}
    {view === 'compare' && analysis && <SpendingCompareBand palette={band} comparison={changes?.comparison ?? null}
      otherName={pace ? analysis.previousName : comparisonLabel} partial={!!pace} paceDay={pace?.day ?? null}
      noiseFloorFils={ledgerTypicalMinor(50)} />}
    {view === 'calendar' && <View style={styles.dailyBlock}>
      {dailyView?.paged ? <View style={styles.dailyPager} testID="spending-daily-pager">
        <Pressable testID="spending-daily-previous" accessibilityRole="button"
          accessibilityLabel={words.previousMonth} disabled={!dailyView.previousMonthKey} accessibilityState={{ disabled: !dailyView.previousMonthKey }}
          onPress={() => { if (dailyView.previousMonthKey) { tapped(); setCalendarMonth(dailyView.previousMonthKey); setCalendarDay(null); } }}
          style={({ pressed }) => [styles.pagerAction, { opacity: !dailyView.previousMonthKey ? 0.35 : pressed ? 0.7 : 1 }]}>
          <Icon name="chevron-left" size={20} color={band.onBand} />
        </Pressable>
        <ThemedText type="smallBold" style={{ color: band.onBand }}>{monthLabel(dailyView.monthKey, true)}</ThemedText>
        <Pressable testID="spending-daily-next" accessibilityRole="button"
          accessibilityLabel={words.nextMonth} disabled={!dailyView.nextMonthKey} accessibilityState={{ disabled: !dailyView.nextMonthKey }}
          onPress={() => { if (dailyView.nextMonthKey) { tapped(); setCalendarMonth(dailyView.nextMonthKey); setCalendarDay(null); } }}
          style={({ pressed }) => [styles.pagerAction, { opacity: !dailyView.nextMonthKey ? 0.35 : pressed ? 0.7 : 1 }]}>
          <Icon name="chevron-right" size={20} color={band.onBand} />
        </Pressable>
      </View> : null}
      <SpendingCalendar palette={band} periodLabel={currentPeriodName} days={calendarDays}
        todayISO={todayISO} selected={calendarDay} onSelect={setCalendarDay} />
    </View>}
  </View>;

  return <>
    <BandScaffold band="spending" tabbed testID="reference-spending-screen" contentStyle={styles.sheet} scrollRef={scrollRef}
      nav={{ title: t('tabFlow'), trailing: periodPill, actions: [
        ...showAmounts,
        // The full search, with its field at the top of its own page: nothing here can cover it.
        { icon: 'search', label: w.search, onPress: () => router.push('/transactions?type=expense&focus=search'), testID: 'spending-search' },
      ] }}
      refreshControl={<CaptureRefreshControl />}
      bandContent={bandContent}>
      {view === 'categories' && rise && filter === 'all' && <Pressable testID="spending-biggest-increase" accessibilityRole="button"
        accessibilityLabel={`${riseTitle}. ${categoryLabel(rise.category, language)}. ${trendsWords.more} ${say.formatAED(rise.deltaFils)}. ${riseDetail}.`}
        accessibilityHint={trendsWords.compareCategories}
        onPress={() => setViewMode('compare')}
        style={({ pressed }) => [styles.highlight, { backgroundColor: band.card, opacity: pressed ? 0.7 : 1 }]}>
        <View style={styles.highlightBody}>
          <ThemedText type="meta" style={{ color: band.textSecondary }}>{riseTitle}</ThemedText>
          <View style={[styles.estimate, largeText && styles.stack]}>
            <ThemedText type="smallBold">{categoryLabel(rise.category, language)}</ThemedText>
            <Money fils={rise.deltaFils} type="smallBold" sign="auto" color={band.tint} />
          </View>
          <ThemedText type="meta" style={{ color: band.textSecondary }}>{riseDetail}</ThemedText>
        </View>
        {!largeText && <Icon name="chevron-right" size={17} color={band.textSecondary} />}
      </Pressable>}
      {view === 'categories' && <SpendingOverview totalFils={summary.expenseFils}
        rows={rows} monthScoped={period.mode === 'month'} filter={filter} onFilter={chooseFilter}
        onCategory={openCategory} onNewLimit={() => setLimitFor('new')}
        assistantSlot={<View testID="spending-ask-wafra" style={styles.assistantAction}>
          <EButton palette={band} variant="quiet" icon="spark" label={w.explain} onPress={openAssistant} style={styles.quiet} />
        </View>} />}
      {view === 'categories' && merchants.length > 0 && <SpendingMerchants merchants={merchants.slice(0, 3)}
        totalFils={summary.expenseFils} periodLabel={currentPeriodName} onMerchant={openMerchant} />}
      {view === 'categories' && <MerchantSpendingLink />}
      {view === 'categories' && foreign && foreign.transactions.length > 0 && (
        <Pressable
          testID="foreign-spending-entry"
          accessibilityRole="button"
          accessibilityLabel={`${t('foreignSpending')}. ${say.formatAED(foreign.totalLocalFils)}`}
          onPress={() => router.push('/currency')}
          style={[styles.foreignEntry, largeText && styles.foreignEntryStacked, { borderColor: band.rule }]}>
          <View style={styles.foreignCopy}>
            <ThemedText type="smallBold">{t('foreignSpending')}</ThemedText>
            <ThemedText type="meta" style={{ color: band.textSecondary }}>
              {tf('foreignActivityCaption', {
                count: foreign.transactions.length,
                s: foreign.transactions.length === 1 ? '' : 's',
                currencies: foreign.groups.length,
                ending: foreign.groups.length === 1 ? 'y' : 'ies',
              })}
            </ThemedText>
          </View>
          <ThemedText type="smallBold" tabular style={largeText && styles.foreignAmountStacked}>{formatAED(foreign.totalLocalFils)}</ThemedText>
          {largeText ? null : <Icon name="chevron-right" size={16} color={band.textSecondary} />}
        </Pressable>
      )}
      {view === 'calendar' && <View style={styles.activity} testID="spending-activity">
        <View style={[styles.dayHeading, largeText && styles.stack]}>
          <ThemedText type="smallBold" accessibilityRole="header" style={styles.sectionTitle} testID="spending-day-heading">{dayHeading}</ThemedText>
          {selectedDay ? <View testID="spending-day-total"><Money fils={selectedDay.fils + selectedDay.fixedFils} type="smallBold" /></View> : null}
        </View>
        {calendarDay ? <Pressable accessibilityRole="button" onPress={() => { tapped(); setCalendarDay(null); }}
          style={({ pressed }) => [styles.clearDay, pressed && { opacity: 0.7 }]}
          testID="spending-day-clear">
          <ThemedText type="meta" style={{ color: band.tint }}>{trendsWords.calendarAll}</ThemedText>
        </Pressable> : null}
        <SearchField palette={band} label={w.search} placeholder={w.searchHint} value={query} onChangeText={setQuery} />
        {hasTransferSpending && <View style={styles.transferNote}>
          <ThemedText type="meta" style={{ color: band.textSecondary }}>{transferWords.activityCountsNote}</ThemedText>
          <EButton palette={band} variant="quiet" icon="repeat" label={transferWords.viewAll} onPress={() => router.push('/transfers')} style={styles.quiet} />
        </View>}
        <View style={[styles.group, { borderColor: band.rule }]}>
          {activity.slice(0, ACTIVITY_PREVIEW_LIMIT).map((tx) => <TransactionRow key={tx.id} transaction={tx}
            account={accountById.get(tx.accountId)} onPress={setEntry} internal={internal.has(tx.id)} />)}
          {activity.length === 0 && <ThemedText type="meta" style={[styles.empty, { color: band.textSecondary }]}>{w.noResults}</ThemedText>}
        </View>
        <EButton palette={band} variant="secondary" label={w.allActivity}
          onPress={() => router.push(`/transactions?type=expense${query.trim() ? `&q=${encodeURIComponent(query.trim())}` : ''}`)} />
      </View>}
      {view === 'compare' && analysis && <>
        <View testID="spending-ask-wafra" style={styles.assistantAction}>
          <EButton palette={band} variant="quiet" icon="spark" label={w.explain} onPress={openAssistant} style={styles.quiet} />
        </View>
        <SpendingTrends months={analysis.months} merchants={merchants} totalFils={summary.expenseFils} movers={changes?.movers ?? []}
          weekdays={analysis.weekdays} comparisonLabel={comparisonLabel} previousName={comparisonLabel}
          scrollRef={scrollRef} selectedKey={key} periodLabel={currentPeriodName} currentName={currentPeriodName} sameDays={analysis.sameDays}
          onMonth={(monthKey) => {
            if (monthKey === key) return;
            setTrendWindowEndKey((anchor) => anchor ?? trendWindowAnchorKey);
            setPeriod({ mode: 'month', key: monthKey });
          }}
          onMerchant={openMerchant}
          onCategory={openCategory} />
      </>}
    </BandScaffold>
    <PeriodSheet visible={periodOpen} onClose={() => setPeriodOpen(false)} onApply={() => setTrendWindowEndKey(null)} />
    <EntryDetailSheet transaction={entry} band="spending" onClose={() => setEntry(null)} />
    <BottomSheet
      visible={category !== null}
      onClose={closeCategory}
      palette={band}
      title={category ? categoryLabel(category, language) : ''}
      subtitle={currentPeriodName}
      closeVariant="plain"
      headerLeading={category ? <GlyphTile category={category} palette={band} size={40} /> : undefined}>
      {category && <View style={styles.categoryDetail}>
        <View style={styles.categoryHero}>
          <BandFigure fils={categorySpentFils} palette={band} size="large" color={band.text} secondaryColor={band.textSecondary}
            inlineCurrency />
          <View style={styles.categoryHeroMeta}>
            <ThemedText type="meta" style={{ color: band.textSecondary }}>
              {categoryShareLabel} {w.share}
            </ThemedText>
            {categoryMonthDeltaPercent != null && categoryPreviousKey ? (
              <ThemedText type="meta" testID="category-month-delta" style={{ color: band.textSecondary }}>
                {categoryMonthDeltaPercent > 0 ? '↑ ' : categoryMonthDeltaPercent < 0 ? '↓ ' : ''}
                {categoryCompare?.sameDays
                  ? w.vsSameDays(Math.abs(categoryMonthDeltaPercent), shortMonthLabel(categoryPreviousKey))
                  : `${Math.abs(categoryMonthDeltaPercent)}% ${w.vs} ${shortMonthLabel(categoryPreviousKey)}`}
              </ThemedText>
            ) : null}
          </View>
          <View style={[styles.categoryLimitPill, { borderColor: band.rule, backgroundColor: band.card }]}>
            <ThemedText inControl type="meta" style={{ color: band.textSecondary }}>
              {selectedCategory?.limitFils != null
                ? `${formatAED(selectedCategory.limitFils, { decimals: false })} · ${t('monthlyLimit')}`
                : w.noLimit}
            </ThemedText>
          </View>
          {selectedCategory?.limitFils != null ? <LimitStatusBar spentMinor={categorySpentFils}
            limitMinor={selectedCategory.limitFils} palette={band} testID="category-limit-bar" /> : null}
        </View>
        <View style={styles.categoryHistory} testID="category-history">
          <View style={[styles.categoryHistoryHeader, largeText && styles.categoryHistoryHeaderStacked]}>
            <ThemedText type="smallBold">{w.lastSixMonths}</ThemedText>
            <View style={[styles.categoryHistoryHeaderRight, largeText && styles.categoryHistoryHeaderStacked]}>
              {categoryCanReturnToLatest ? <Pressable
                accessibilityRole="button"
                accessibilityLabel={w.latest}
                onPress={() => { tapped(); setPeriod({ mode: 'month', key: categoryLatestKey }); }}
                hitSlop={6}
                style={({ pressed }) => [styles.categoryLatestButton, {
                  backgroundColor: pressed ? band.card : 'transparent',
                  borderColor: band.rule,
                }]}>
                <ThemedText inControl type="meta" style={{ color: band.tint }}>{w.latest}</ThemedText>
              </Pressable> : null}
              <ThemedText type="meta" style={[styles.shrinkText, { color: band.textSecondary }]}>
                {w.average} {formatAED(categoryHistoryAverage)}
              </ThemedText>
            </View>
          </View>
          {/* At the accessibility sizes six columns cannot hold a month name
              each, so the same six months become a list: name and exact
              amount, with the bar drawn horizontally underneath. */}
          {largeText ? <View style={styles.categoryHistoryList}>
            {categoryHistory.map((month) => {
              const selected = month.key === key;
              return <Pressable key={month.key} accessibilityRole="button" testID={`category-history-month-${month.key}`}
                accessibilityLabel={`${monthLabel(month.key)}. ${say.formatAED(month.fils)}`}
                accessibilityState={{ selected }}
                onPress={() => { tapped(); setPeriod({ mode: 'month', key: month.key }); }}
                style={({ pressed }) => [styles.categoryHistoryItem, {
                  backgroundColor: selected ? band.card : pressed ? band.card : 'transparent',
                }]}>
                <ThemedText type={selected ? 'smallBold' : 'small'}>{monthLabel(month.key)}</ThemedText>
                <Money fils={month.fils} type={selected ? 'smallBold' : 'small'} />
                <View style={[styles.categoryHistoryTrack, { backgroundColor: band.rule }]}>
                  <View style={{ height: '100%', borderRadius: 3, backgroundColor: band.tint, opacity: selected ? 1 : 0.5,
                    width: `${month.fils <= 0 ? 0 : Math.max(2, month.fils / categoryHistoryMax * 100)}%` }} />
                </View>
              </Pressable>;
            })}
          </View> : <View style={styles.categoryBars}>
            {categoryHistory.map((month) => {
              const selected = month.key === key;
              const barHeight = month.fils <= 0 ? 3 : Math.max(8, Math.round(month.fils / categoryHistoryMax * 72));
              return <Pressable key={month.key} accessibilityRole="button" testID={`category-history-month-${month.key}`}
                accessibilityLabel={`${monthLabel(month.key)}. ${say.formatAED(month.fils)}`}
                accessibilityState={{ selected }}
                onPress={() => { tapped(); setPeriod({ mode: 'month', key: month.key }); }}
                hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                pressRetentionOffset={12}
                style={({ pressed }) => [styles.categoryBarColumn, {
                  backgroundColor: selected ? band.card : 'transparent',
                  opacity: pressed ? 0.7 : 1,
                }]}>
                <View style={styles.categoryBarPlot}>
                  <View style={styles.categoryBarValueSlot}>
                    {selected ? <ThemedText type="micro" tabular>{formatCompactAED(month.fils)}</ThemedText> : null}
                  </View>
                  <View style={[styles.categoryBar, {
                    height: barHeight,
                    backgroundColor: selected ? band.tint : band.rule,
                  }]} />
                </View>
                <ThemedText type="micro" style={{ color: selected ? band.text : band.textSecondary }}>
                  {shortMonthLabel(month.key)}
                </ThemedText>
              </Pressable>;
            })}
          </View>}
        </View>
        <View testID="category-ask-wafra" style={[styles.categoryInsight, { backgroundColor: band.card, borderColor: band.rule }]}>
          <View style={styles.categoryInsightCopy}>
            <Icon name="spark" size={16} color={band.tint} />
            <ThemedText type="meta" style={styles.categoryInsightText}>{categoryInsight}</ThemedText>
          </View>
          <EButton palette={band} variant="quiet" size="compact" label={w.askWafra} onPress={() => {
            const question = assistantCopy.categoryChangedQuestion(categoryLabel(category, 'en'));
            closeCategory();
            router.push({ pathname: '/assistant', params: { question } });
          }} style={styles.categoryAskButton} />
        </View>
        <EButton palette={band} label={w.details} testID="category-details"
          onPress={() => { const id = category; closeCategory(); router.push(`/transactions?type=expense&category=${id}`); }} />
        {period.mode === 'month' && <EButton palette={band} variant="quiet" testID="category-limit"
          label={selectedCategory?.limitFils != null ? w.manage : w.setLimit}
          onPress={() => { setLimitFor(category); closeCategory(); }} />}
      </View>}
    </BottomSheet>
    <LimitSheet category={limitFor === 'new' ? null : limitFor} open={limitFor !== null} monthKey={key} onClose={() => setLimitFor(null)} />
  </>;
}
const styles = StyleSheet.create({
  periodSummary: { gap: 8 },
  estimate: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 9, rowGap: 2 },
  highlight: { borderRadius: 18, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  highlightBody: { flex: 1, minWidth: 0, gap: 3 },
  dailyBlock: { gap: 8 },
  dailyPager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  pagerAction: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  periodChip: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 22, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8 },
  band: { gap: 18 },
  sheet: { gap: 16 },
  sectionTitle: { fontSize: 17, lineHeight: 24 },
  assistantAction: { alignSelf: 'flex-start', maxWidth: '100%' },
  quiet: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 0, paddingVertical: 6 },
  stack: { flexDirection: 'column', alignItems: 'flex-start' },
  foreignEntry: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 10 },
  foreignCopy: { flex: 1, minWidth: 0, gap: 2 },
  // At the accessibility sizes the total drops under the caption and the
  // disclosure chevron goes, so the caption has the row's full width.
  foreignEntryStacked: { flexWrap: 'wrap' },
  foreignAmountStacked: { flexBasis: '100%' },
  activity: { gap: 14 },
  dayHeading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  clearDay: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginTop: -8 },
  group: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 0 },
  transferNote: { gap: 4 },
  empty: { paddingVertical: 24 },
  categoryDetail: { gap: 14 },
  categoryHero: { gap: 8, paddingTop: 2 },
  categoryHeroMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  categoryLimitPill: { alignSelf: 'flex-start', minHeight: 30, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center', paddingHorizontal: 10 },
  categoryHistory: { gap: 8, paddingTop: 2 },
  categoryHistoryHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  categoryHistoryHeaderRight: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 8, flexShrink: 1, minWidth: 0 },
  categoryHistoryHeaderStacked: { flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'flex-start' },
  shrinkText: { flexShrink: 1 },
  categoryLatestButton: { minHeight: 32, minWidth: 52, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  categoryBars: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  categoryHistoryList: { gap: 4 },
  categoryHistoryItem: { minHeight: 48, gap: 4, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 8 },
  categoryHistoryTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  categoryBarColumn: { flex: 1, minWidth: 44, minHeight: 128, borderRadius: 10, alignItems: 'center', justifyContent: 'flex-end', gap: 5, paddingHorizontal: 2, paddingVertical: 3 },
  categoryBarPlot: { height: 98, alignItems: 'center', justifyContent: 'flex-end' },
  categoryBarValueSlot: { height: 20, alignItems: 'center', justifyContent: 'center' },
  categoryBar: { width: 24, borderRadius: 7 },
  categoryInsight: { gap: 4, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, paddingVertical: 10 },
  categoryInsightCopy: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  categoryInsightText: { flex: 1, minWidth: 0 },
  categoryAskButton: { alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 0, paddingVertical: 6 },
});

// iOS: NativeTabs mounts every tab at launch and never freezes them; see ios-tab-gate.tsx.
export default withIosTabGate(FlowScreen);
