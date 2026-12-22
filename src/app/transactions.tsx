import { useLocalSearchParams } from 'expo-router';
import { useRouter } from '@/hooks/use-app-router';
import { runAfterFirstFrames, runSoon } from '@/lib/after-first-frames';
import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { ThemedText } from '@/components/themed-text';
import { EntryDetailSheet, type EntryDetailMode } from '@/components/entry-detail-sheet';
import { SwipeRow, type SwipeAction } from '@/components/swipe-row';
import { TransactionRow } from '@/components/transaction-row';
import { ConfirmSheet } from '@/components/ui/confirm-sheet';
import { Chip } from '@/components/ui/controls';
import { ActionIconButton } from '@/components/ui/action-icon-button';
import { TransactionFilterSheet } from '@/components/transaction-filter-sheet';
import { BAND_GUTTER, BandScaffold, useBandBottomInset } from '@/components/ui/band-scaffold';
import { BandChip } from '@/components/ui/band/band-chip';
import { EButton } from '@/components/ui/band/e-button';
import { Icon } from '@/components/ui/icon';
import { TextField } from '@/components/ui/text-field';
import { Fonts, Radius, Spacing, type BandPalette } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { useMoneyLocaleKey } from '@/hooks/use-ledger-money';
import { useTheme } from '@/hooks/use-theme';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { spokenAmounts, useMoneyFormat } from '@/hooks/use-money-format';
import { isRegisteredCategory } from '@/lib/categories';
import { friendlyDate, monthKey, shortDateWithYear, toISODate } from '@/lib/format';
import { periodLabel, periodRange } from '@/lib/period';
import { usePeriod } from '@/lib/period-context';
import { displayNumberConventions } from '@/lib/ledger-money';
import {
  accountDisplayName,
  cachedTransferReconciliationForState,
  corroboratingTransferIdsForState,
  internalTransferIdsForState,
  isTransfer as isLedgerTransfer,
  isUnassignedIncome,
  liveAccountIds,
  transferReconciliationForState,
  transferReconciliationForStateInSlices,
  UNASSIGNED_INCOME_ACCOUNT_ID,
  UNASSIGNED_TRANSACTION_ACCOUNT_ID,
} from '@/lib/ledger';
import { createTransactionFilterIndex, projectTransactionFilter, transactionSearchAccounts, type TransactionFilters as Filters } from '@/lib/transaction-filter';
import { TRANSACTION_SOURCE_KINDS, transactionSource, type TransactionSourceKind } from '@/lib/transaction-source';
import { transactionsWords } from '@/lib/transactions-copy';
import { getTransferActivity, transferPartnerIds } from '@/lib/transfer-activity';
import { transferActivityCopy } from '@/lib/transfer-activity-copy';
import { keepEqualSeparation, type TransferSeparation } from '@/lib/transfer-separation';
import { cachedTransferGraph, isTransferCandidate, mayHaveTransferActivity, transferDeclined, transferOwnership, TRANSFER_NORMALIZATION_VERSION, withTransferRowCache } from '@/lib/transfer-reconciliation';
import { useStoreActions, useStoreSelector } from '@/lib/store';
import { historyStatusOnly } from '@/lib/store-selection';
import type { Account, CategoryId, Transaction } from '@/lib/types';
import { t, tf, type StringKey } from '@/lib/i18n';

const NO_IDS: ReadonlySet<string> = new Set();

const DEFAULT_FILTERS: Filters = {
  type: null,
  accountId: null,
  categories: new Set(),
  datePreset: 'selected', // follow the app-wide reporting period by default
  dateFrom: null,
  dateTo: null,
  minFils: null,
  sort: 'newest',
  maxFils: null,
  sources: new Set<TransactionSourceKind>(),
  kind: null,
};
const SEARCH_FILTERS: Filters = { ...DEFAULT_FILTERS, datePreset: 'all' };

type TypeChip = 'all' | 'spending' | 'income' | 'transfers' | 'review';
const TYPE_CHIPS: readonly TypeChip[] = ['all', 'spending', 'income', 'transfers', 'review'];
const chipOf = (filters: Filters): TypeChip => filters.kind === 'transfers' ? 'transfers'
  : filters.kind === 'review' ? 'review'
    : filters.type === 'expense' ? 'spending' : filters.type === 'income' ? 'income' : 'all';
/** One chip is one filter: direction chips set `type`, the others set `kind`. */
const withChip = (filters: Filters, chip: TypeChip): Filters => ({
  ...filters,
  type: chip === 'spending' ? 'expense' : chip === 'income' ? 'income' : null,
  kind: chip === 'transfers' ? 'transfers' : chip === 'review' ? 'review' : null,
});

interface DaySection {
  key: string;
  date?: string;
  totalFils: number;
  data: Transaction[];
}

const transactionKey = (transaction: Transaction) => transaction.id;

/**
 * The search field set on the ink band: a 48pt pill in the band's own tone,
 * light text, the search glyph at its start and a clear control at its end.
 * The label is spoken; the placeholder names what it matches.
 */
function BandSearchField({ palette, value, onChangeText, onSubmit, busy, label, placeholder, clearLabel, arabic }: {
  palette: BandPalette;
  value: string;
  onChangeText: (value: string) => void;
  onSubmit: () => void;
  busy: boolean;
  label: string;
  placeholder: string;
  clearLabel: string;
  arabic: boolean;
}) {
  return <View style={[styles.bandSearch, { backgroundColor: palette.tile }]}>
    {busy ? <ActivityIndicator size="small" color={palette.onBandSecondary} style={styles.searchProgress} />
      : <Icon name="search" size={18} color={palette.onBandSecondary} strokeWidth={2} />}
    <TextInput
      accessibilityLabel={label}
      value={value}
      onChangeText={onChangeText}
      inputMode="search"
      returnKeyType="search"
      placeholder={placeholder}
      placeholderTextColor={palette.onBandSecondary}
      selectionColor={palette.onBand}
      autoCorrect={false}
      onSubmitEditing={onSubmit}
      style={[styles.bandSearchInput, { color: palette.onBand, fontFamily: arabic ? Fonts.arabic : Fonts.sans,
        textAlign: arabic ? 'right' : 'left' }]}
    />
    {value.length > 0 ? <Pressable accessibilityRole="button" accessibilityLabel={clearLabel} hitSlop={8}
      onPress={() => onChangeText('')} style={styles.bandSearchClear}>
      <Icon name="close" size={16} color={palette.onBand} strokeWidth={2.2} />
    </Pressable> : null}
  </View>;
}

type TransferSeparationState = Parameters<typeof transferReconciliationForState>[0];

const NO_PARTNERS: ReadonlyMap<string, string> = new Map();
const NO_SEPARATION: TransferSeparation = { separateTransferIds: NO_IDS, reviewTransferIds: NO_IDS, pendingTransferIds: NO_IDS,
  separatedPartnerIds: NO_PARTNERS };

/**
 * Rows the Transfers screen owns, which of those the reconciler queued for
 * review, and transfer legs still waiting for their other side. The reconciliation itself is cached per stored transfer receipt
 * (transferReconciliationForState); the activity walk on top of it is
 * remembered per ledger so reopening the screen is instant. Once the screen
 * is showing, a ledger change recomputes after interactions settle and keeps
 * the previous answer meanwhile, instead of freezing the list on every edit,
 * capture or history-import page.
 */
let separateTransferCache: {
  transactions: Transaction[]; accounts: Account[]; reconciliation: unknown; value: TransferSeparation;
} | null = null;

// A long, cold graph can block the push for several frames. The internal-id
// receipt alone cannot tell us which rows belong on the Transfers screen.
// Keep the results pending until the shared sliced build has the exact answer.
function computeSeparateTransferIds(state: TransferSeparationState): TransferSeparation | null {
  if (state.transactions.length >= 1000 && Array.isArray(state.transferInternalIds) &&
    state.transferNormalizationVersion === TRANSFER_NORMALIZATION_VERSION) {
    const cached = cachedTransferReconciliationForState(state) ?? cachedTransferGraph(state.transactions, state.accounts);
    return cached ? separationFor(state, cached) : null;
  }
  return separationFor(state, transferReconciliationForState(state));
}

function separationFor(
  state: TransferSeparationState, reconciliation: ReturnType<typeof transferReconciliationForState>,
): TransferSeparation {
  if (!reconciliation) return NO_SEPARATION;
  const { transactions, accounts } = state;
  if (separateTransferCache?.transactions === transactions && separateTransferCache.accounts === accounts &&
    separateTransferCache.reconciliation === reconciliation) {
    return separateTransferCache.value;
  }
  const records = getTransferActivity(transactions, accounts, reconciliation);
  const computed: TransferSeparation = {
    separateTransferIds: new Set(records.map(item => item.transaction.id)),
    reviewTransferIds: new Set(records.filter(item => !item.confirmed).map(item => item.transaction.id)),
    pendingTransferIds: reconciliation.pendingIds,
    // Built here, from the same records and reconciliation as the separation set, so the
    // pairs can only name rows that are separated; remembered with it per ledger.
    separatedPartnerIds: transferPartnerIds(records),
  };
  // An edit replaces the transactions array but rarely changes who is separated:
  // keep the earlier object then, so nothing downstream re-runs for an equal answer.
  const value = keepEqualSeparation(separateTransferCache?.value, computed);
  separateTransferCache = { transactions, accounts, reconciliation, value };
  return value;
}

function useSeparateTransferIds(state: TransferSeparationState) {
  const { transactions, accounts, transferInternalIds, transferNormalizationVersion, historyImport } = state;
  const noTransfers = useMemo(() => transactions.length >= 1000 && Array.isArray(transferInternalIds) &&
    transferInternalIds.length === 0 && transferNormalizationVersion === TRANSFER_NORMALIZATION_VERSION &&
    !mayHaveTransferActivity(transactions), [transactions, transferInternalIds, transferNormalizationVersion]);
  const [separation, setSeparation] = useState(() => noTransfers ? NO_SEPARATION : computeSeparateTransferIds(state));
  const [failed, setFailed] = useState(false);
  const waitingForFirst = useRef(separation === null);
  const importing = historyImport?.status === 'running';
  const scheduled = useRef(false);
  useEffect(() => {
    if (noTransfers) {
      waitingForFirst.current = false;
      scheduled.current = true;
      setSeparation(NO_SEPARATION);
      setFailed(false);
      return;
    }
    // A running history import replaces its page within moments; the page
    // that ends the run (complete, paused or failed) triggers the recompute.
    const visible = waitingForFirst.current;
    if (failed || (importing && !visible)) return;
    let cancelled = false;
    let graph: ReturnType<typeof transferReconciliationForStateInSlices> | null = null;
    const recompute = () => {
      if (cancelled) return;
      const input = { transactions, accounts, transferInternalIds, transferNormalizationVersion, historyImport };
      // A graph not yet cached for this receipt is built in short slices.
      graph = transferReconciliationForStateInSlices(input, (reconciliation) => {
        if (cancelled) return;
        const next = separationFor(input, reconciliation);
        waitingForFirst.current = false;
        // Equal contents keep the same object, and React skips an identical state.
        setSeparation((previous) => keepEqualSeparation(previous, next));
      }, () => {
        if (visible && !cancelled) setFailed(true);
      }, visible ? 'visible' : 'background');
    };
    // The first one waits out the push animation's first frames; a later
    // ledger change (an entry edited here) updates sections and day totals
    // on the next turn, as before.
    const task = scheduled.current ? runSoon(recompute)
      : runAfterFirstFrames(recompute, visible ? { idle: false, delayMs: 0 } : undefined);
    scheduled.current = true;
    return () => { cancelled = true; task.cancel(); graph?.cancel(); };
  }, [transactions, accounts, transferInternalIds, transferNormalizationVersion, historyImport, importing, failed, noTransfers]);
  return { separation: noTransfers ? NO_SEPARATION : separation, noTransfers, failed, retry: () => setFailed(false) };
}

export default function TransactionsScreen() {
  const { formatAED, formatAmount, hidden, exact } = useMoneyFormat();
  const theme = useTheme();
  // Design language E: Transactions is a Home detail and wears the ink band.
  const band = useBand('home');
  const largeText = useLargeTextLayout();
  const { width, fontScale } = useWindowDimensions();
  // Give the search field the full width before its placeholder gets clipped.
  const narrowSearch = width / Math.max(fontScale, 1) < 360;
  const language = useLanguage();
  useMoneyLocaleKey();
  const decimalMark = displayNumberConventions().decimal;
  const transferWords = transferActivityCopy(language);
  const words = transactionsWords(language);
  const tr = useCallback((key: StringKey) => t(key, language), [language]);
  const trf = useCallback(
    (key: StringKey, vars: Record<string, string | number>) => tf(key, vars, language),
    [language],
  );
  const router = useRouter();
  // Only what the list reads; scan timestamps and import progress no longer
  // re-render a 20k-row screen.
  const state = useStoreSelector(({ state: s }) => ({
    transactions: s.transactions, accounts: s.accounts, monthStartDay: s.monthStartDay,
    transferInternalIds: s.transferInternalIds, transferNormalizationVersion: s.transferNormalizationVersion,
    historyImport: historyStatusOnly(s.historyImport), ledgerMoney: s.ledgerMoney, customCategories: s.customCategories,
    checkingCorrections: s.checkingCorrections,
  }));
  const { deleteTransaction, dismissCheckingCorrections } = useStoreActions();
  const { period } = usePeriod();
  const {
    source,
    type: typeParam,
    category: categoryParam,
    merchant: merchantParam,
    q: queryParam,
    account: accountParam,
  } = useLocalSearchParams<{
    source?: string;
    type?: string;
    category?: string;
    merchant?: string;
    q?: string;
    /** `/transactions?account=<id>` from an account: that account, all time. */
    account?: string;
  }>();
  const accountFromLink = typeof accountParam === 'string' && accountParam.trim() ? accountParam.trim() : null;
  // One category, or several — Flow's pooled "N more" slice hands over every
  // category behind it, so the drill-down covers exactly what the row totalled.
  const deepCategories = (categoryParam ?? '')
    .split(',')
    .map((c) => isRegisteredCategory(c.trim(), state.customCategories) ? c.trim() as CategoryId : undefined)
    .filter((c): c is CategoryId => !!c);

  const [query, setQuery] = useState(typeof queryParam === 'string' ? queryParam : '');
  useEffect(() => { if (typeof queryParam === 'string') setQuery(queryParam); }, [queryParam]);
  /**
   * The field updates on every keystroke; the FILTER lags it by a beat.
   *
   * Every character was re-running the predicate over the entire ledger and
   * rebuilding every section, so typing a merchant name did that work once per
   * letter. 140ms is under the threshold where a search feels like it is
   * thinking, and it collapses a nine-letter word into one pass.
   */
  const [appliedQuery, setAppliedQuery] = useState(query);
  useEffect(() => {
    if (!query.trim()) { setAppliedQuery(''); return; }
    const id = setTimeout(() => setAppliedQuery(query), 140);
    return () => clearTimeout(id);
  }, [query]);
  // Insights merchant rows deep-link here scoped to that exact merchant.
  const [merchantFilter, setMerchantFilter] = useState<string | null>(
    typeof merchantParam === 'string' && merchantParam.trim() ? merchantParam.trim() : null,
  );
  const [filters, setFilters] = useState<Filters>(() => ({
    ...DEFAULT_FILTERS,
    // Insights category drill-down deep-links here pre-filtered
    categories: new Set<CategoryId>(deepCategories),
    // Reviewing an SMS import must show everything even if the app is scoped
    // to a past period: the point of that list is "what just arrived".
    //
    // A drill-down is the opposite. It comes from a row that reads
    // "Groceries · 16% · 1,774" or "Talabat · 640" FOR THE SELECTED PERIOD,
    // and landing on all-time rows shows a list that cannot add up to the
    // figure that was tapped — the whole class of bug this app keeps fixing.
    // The category path was corrected first; the merchant path was left
    // all-time and disagreed exactly the same way, by a factor of five on a
    // busy merchant.
    datePreset: source === 'sms' || accountFromLink ? 'all' : 'selected',
    accountId: accountFromLink,
    // Home's In/Out figures deep-link here pre-filtered by type.
    //
    // A category or merchant drill-down carries no type, and both of the rows
    // that produce one are SPENDING-only (insights.ts counts categories under
    // isSpending; analytics.ts's topMerchants likewise). Left unscoped, a
    // refund filed under `groceries` was listed and netted off, so a Flow row
    // of 1,774 opened a header of −1,574.
    type:
      typeParam === 'income' || typeParam === 'expense'
        ? typeParam
        // A merchant profile can explicitly request both spending and credits.
        // Legacy category/merchant links remain spending-only unless requested.
        : typeParam === 'all' ? null : deepCategories.length > 0 || merchantParam
          ? 'expense'
          : null,
  }));
  /**
   * The import toast's "Review" arrives as `?source=sms`, and a route param is
   * not something "Clear all filters" can reset. It used to be read straight
   * out of the URL inside the predicate, so the badge counted zero filters, the
   * Clear button could not clear it, and every non-SMS row stayed hidden with
   * nothing on screen saying why. Held as state, it is an ordinary filter:
   * counted, shown as a chip, and clearable like the rest.
   */
  const [smsOnly, setSmsOnly] = useState(source === 'sms');
  // Rows auto-added from an unverified bank-alert format, still unchecked.
  // `?source=auto-added` (Review's link) opens the list already scoped.
  const [autoAddedOnly, setAutoAddedOnly] = useState(source === 'auto-added');
  const autoAddedCount = useMemo(() => state.transactions.reduce((n, tx) => (tx.bestEffort ? n + 1 : n), 0),
    [state.transactions]);
  const autoAddedActive = autoAddedOnly && autoAddedCount > 0;
  const [sheetVisible, setSheetVisible] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [entryMode, setEntryMode] = useState<EntryDetailMode>('read');
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  // A drill-down must still reconcile to the figure tapped on the previous
  // screen. A search started from the ordinary list can look beyond it.
  const [periodPin, setPeriodPin] = useState<'link' | 'explicit' | null>(() =>
    typeParam || merchantParam || categoryParam || source === 'sms' ? 'link' : null);
  const resultsRef = useRef<SectionList<Transaction, DaySection>>(null);
  // A later account link (same screen, new param) scopes to that account.
  useEffect(() => {
    if (!accountFromLink) return;
    setFilters((current) => current.accountId === accountFromLink ? current
      : { ...current, accountId: accountFromLink, datePreset: 'all' });
  }, [accountFromLink]);
  const pendingFilterFrame = useRef<number | null>(null);
  const listBottom = useBandBottomInset();

  useEffect(() => () => {
    if (pendingFilterFrame.current !== null) cancelAnimationFrame(pendingFilterFrame.current);
  }, []);

  const todayISO = toISODate(new Date());
  const currentKey = monthKey(new Date());

  const activeFilterCount =
    (filters.type || filters.kind ? 1 : 0) +
    (filters.maxFils ? 1 : 0) +
    (filters.sources && filters.sources.size > 0 ? 1 : 0) +
    (filters.accountId ? 1 : 0) +
    (filters.categories.size > 0 ? 1 : 0) +
    (filters.datePreset !== 'selected' ? 1 : 0) +
    (filters.minFils ? 1 : 0) +
    (merchantFilter ? 1 : 0) +
    (smsOnly ? 1 : 0) +
    (autoAddedActive ? 1 : 0);

  const searching = appliedQuery.trim().length > 0;
  const deferredFilters = useDeferredValue(filters);
  // Review and its chip count unchecked entries across the ledger. Widen
  // temporarily, keeping an explicit date choice and every non-date filter.
  const canWiden = period.mode !== 'all' && (!periodPin || (autoAddedActive && periodPin === 'link'));
  const allDates = (searching || autoAddedActive) && canWiden && deferredFilters.datePreset === 'selected';
  const appliedFilters = useMemo<Filters>(() => allDates
    ? { ...deferredFilters, datePreset: 'all' } : deferredFilters, [deferredFilters, allDates]);
  // Filters can open before the typing debounce ends. Preview the field as
  // typed without forcing the list underneath to re-render on the tap.
  const sheetSearching = query.trim().length > 0;
  const sheetAllDates = (sheetSearching || autoAddedActive) && canWiden && filters.datePreset === 'selected';
  // A search can start after scrolling thousands of rows. The first match
  // belongs at the top even when the new result set is still long.
  useEffect(() => {
    resultsRef.current?.getScrollResponder()?.scrollTo({ y: 0, animated: false });
  }, [appliedQuery, autoAddedActive]);
  const { separation, noTransfers, failed, retry } = useSeparateTransferIds(state);
  // Search also matches the account a row belongs to.
  const accountNames = useMemo(() => transactionSearchAccounts(state.accounts), [state.accounts]);
  const ready = separation !== null;
  const filterIndex = useMemo(() => createTransactionFilterIndex(ready ? state.transactions : [], language, accountNames, state.customCategories),
    // monthKey follows the current stored salary-day boundary.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, state.transactions, language, state.monthStartDay, accountNames, state.customCategories]);
  const hasUnassignedIncome = useMemo(() => state.transactions.some(tx => tx.accountId === UNASSIGNED_INCOME_ACCOUNT_ID), [state.transactions]);
  // Only the sources this ledger actually has, in display order.
  const sourceKinds = useMemo(() => {
    const present = new Set<TransactionSourceKind>();
    for (const tx of state.transactions) present.add(transactionSource(tx));
    return TRANSACTION_SOURCE_KINDS.filter((kind) => present.has(kind));
  }, [state.transactions]);
  const liveAccounts = useMemo(() => liveAccountIds(state.accounts), [state.accounts]);
  // Both legs of a move between the user's own accounts, so the arriving one
  // is not painted as income it never was.
  const internal = internalTransferIdsForState(state);
  const corroborating = corroboratingTransferIdsForState(state);
  // Separation reuses the reconciliation cached per stored transfer receipt
  // and stays empty while a history import only has a provisional receipt.
  // Unlike `internal` it may lag one ledger change behind: it recomputes after
  // interactions settle and holds its last answer during a running import.
  const { separateTransferIds, reviewTransferIds, pendingTransferIds, separatedPartnerIds } = separation ?? NO_SEPARATION;
  // The Transfers and Needs review chips, from the predicates the rows and
  // the review screens already use: one pass over the ledger. Only those two chips read the
  // answer (projectTransactionFilter's `kind` checks), so the pass is skipped for every other
  // view; on a 15k-row ledger it was ~40-60 ms of every edit's recompute for nothing.
  const kindNeedsIds = ready && (appliedFilters.kind === 'transfers' || appliedFilters.kind === 'review');
  const { transferIds, reviewIds } = useMemo(() => !kindNeedsIds ? { transferIds: NO_IDS, reviewIds: NO_IDS } : withTransferRowCache(() => {
    const transfers = new Set<string>();
    const review = new Set<string>();
    for (const row of state.transactions) {
      // A row answered "not a transfer" stays a candidate only so Undo is reachable; it is not one.
      if (isLedgerTransfer(row) || internal.has(row.id) || separateTransferIds.has(row.id) ||
        (isTransferCandidate(row) && !transferDeclined(row))) transfers.add(row.id);
      if (row.bestEffort || pendingTransferIds.has(row.id) ||
        isUnassignedIncome(row) || row.accountId === UNASSIGNED_TRANSACTION_ACCOUNT_ID) review.add(row.id);
    }
    return { transferIds: transfers, reviewIds: review };
  }), [kindNeedsIds, state.transactions, internal, separateTransferIds, pendingTransferIds]);

  const accountById = useMemo(
    () => new Map(state.accounts.map((a) => [a.id, a] as const)),
    [state.accounts],
  );
  // Rows keep one stable action builder; the router object itself may not be stable.
  const routerRef = useRef(router);
  routerRef.current = router;
  // Stable, because the memoized list header names the account filter.
  const accountLabelFor = useCallback((id: string) => {
    const account = accountById.get(id);
    return account ? accountDisplayName(account) : tr('incomeAccountReview');
  }, [accountById, tr]);
  // One stable handler for the whole list. An inline `() => setEditing(item)`
  // is a new function per row per render, which defeats TransactionRow's memo
  // and re-renders every visible row on each keystroke in the search field.
  const openEntry = useCallback((tx: Transaction) => {
    Keyboard.dismiss();
    setEntryMode('read');
    setEditing(tx);
  }, []);
  /**
   * Row actions, by swipe or by the screen reader's actions menu. None acts
   * silently: Category opens the entry sheet on its category picker, Transfer
   * opens it to read ("What is this?" for a candidate, one own-account action
   * otherwise), Delete asks first.
   */
  const rowActions = useCallback((tx: Transaction) => {
    const confirmedTransfer = isLedgerTransfer(tx) || internal.has(tx.id) || transferOwnership(tx) === 'own';
    // A declined candidate ("not a transfer") swipes like an ordinary row.
    const candidate = isTransferCandidate(tx) && !transferDeclined(tx);
    const actions: SwipeAction[] = [];
    if (!confirmedTransfer && !candidate) {
      actions.push({ name: 'category', label: words.category, icon: 'receipt', band: 'bills',
        onPress: () => { Keyboard.dismiss(); setEntryMode('category'); setEditing(tx); } });
    }
    if (!confirmedTransfer) {
      actions.push({ name: 'transfer', label: words.transfer, icon: 'repeat', band: 'accounts',
        onPress: () => { Keyboard.dismiss(); setEntryMode('read'); setEditing(tx); } });
    }
    actions.push({ name: 'delete', label: words.delete, icon: 'trash', destructive: true,
      onPress: () => { Keyboard.dismiss(); setDeleting(tx); } });
    return actions;
  }, [internal, words]);
  // One stable action set per row object, so a search keystroke does not hand
  // every visible TransactionRow new props and defeat its memo.
  const rowActionCache = useMemo(() => new WeakMap<Transaction, {
    actions: SwipeAction[];
    spoken: { name: string; label: string }[];
    onAction: (name: string) => void;
  }>(),
  // A new action builder (new transfer scope or language) starts a new cache.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [rowActions]);
  const actionsFor = useCallback((tx: Transaction) => {
    let entry = rowActionCache.get(tx);
    if (!entry) {
      const actions = rowActions(tx);
      entry = { actions, spoken: actions.map(({ name, label }) => ({ name, label })),
        onAction: (name) => actions.find((action) => action.name === name)?.onPress() };
      rowActionCache.set(tx, entry);
    }
    return entry;
  }, [rowActionCache, rowActions]);
  const renderRow = useCallback(
    ({ item, index }: { item: Transaction; index: number }) => {
      const { actions, spoken, onAction } = actionsFor(item);
      return (
        <SwipeRow actions={actions} testID={`transaction-swipe-${item.id}`}>
          <View style={[styles.rowSurface, { backgroundColor: band.sheet }]}>
            <View style={index > 0 ? [styles.rowDivider, { borderTopColor: band.rule }] : undefined}>
              <TransactionRow
                transaction={item}
                account={accountById.get(item.accountId)}
                onPress={openEntry}
                internal={internal.has(item.id)}
                accessibilityActions={spoken}
                onAccessibilityAction={onAction}
              />
            </View>
          </View>
        </SwipeRow>
      );
    },
    [accountById, openEntry, band.rule, band.sheet, internal, actionsFor],
  );

  // A search lists matching transfers inline. Keep the ledger's internal and
  // corroborating sets intact so that finding the row never changes its value.
  const filterOptions = useMemo(() => ({ query: appliedQuery, merchant: merchantFilter, smsOnly,
    bestEffortOnly: autoAddedActive, currentKey, period,
    live: liveAccounts, internal, corroborating, separatedPartnerIds, transferIds, reviewIds,
    separateTransferIds: searching ? NO_IDS : separateTransferIds,
    reviewTransferIds: searching ? NO_IDS : reviewTransferIds,
    searchTransferIds: separateTransferIds, todayISO, decimalMark,
    amountCurrency: state.ledgerMoney?.currency, amountExponent: state.ledgerMoney?.exponent ?? 2 }),
  [appliedQuery, searching, merchantFilter, smsOnly, autoAddedActive, currentKey, period, liveAccounts, internal, corroborating,
    separateTransferIds, reviewTransferIds, separatedPartnerIds, transferIds, reviewIds, todayISO, decimalMark, state.ledgerMoney]);
  // One memoized transfer verdict per row for the whole projection, instead of one per question asked of it.
  const projection = useMemo(() => withTransferRowCache(() => projectTransactionFilter(filterIndex, appliedFilters, filterOptions)),
    [filterIndex, appliedFilters, filterOptions]);
  const { filtered, totalShown, excluded, separatedTransfers } = projection;
  const transferContributes = separatedTransfers.incomeFils > 0 || separatedTransfers.expenseFils > 0;
  const stripDetail = [
    separatedTransfers.expenseFils > 0 ? transferWords.strip.sentInNet(formatAED(separatedTransfers.expenseFils, { decimals: false })) : null,
    separatedTransfers.incomeFils > 0 ? transferWords.strip.receivedInNet(formatAED(separatedTransfers.incomeFils, { decimals: false })) : null,
    separatedTransfers.reviewCount > 0 ? transferWords.strip.needsAnswer(separatedTransfers.reviewCount) : null,
  ].filter(Boolean).join(' · ');
  // A single ordinary row already displays its amount. Keep a separate total
  // only when it conveys different information (for example a transfer excluded
  // from totals or a category filter showing part of a split purchase).
  const singleRow = filtered.length === 1 ? filtered[0] : null;
  const showResultTotal = transferContributes || filtered.length > 1 ||
    (singleRow !== null && Math.abs(totalShown) !== singleRow.amountFils);
  const resultsPending = deferredFilters !== filters || appliedQuery.trim() !== query.trim();
  const submitSearch = () => {
    setAppliedQuery(query);
    Keyboard.dismiss();
  };
  // SectionList prefixes row keys with the section key. A day keeps its rows
  // mounted when a search removes earlier days. Format only visible headers.
  const sections = useMemo<DaySection[]>(() => appliedFilters.sort === 'largest'
    ? [{ key: 'largest', totalFils: totalShown, data: filtered }]
    : projection.days.map(day => ({ ...day, key: day.date })),
  [projection, appliedFilters.sort, filtered, totalShown]);

  const clearFilters = useCallback(() => {
    setPeriodPin(null);
    setMerchantFilter(null);
    setSmsOnly(false);
    setAutoAddedOnly(false);
    setFilters({ ...DEFAULT_FILTERS, categories: new Set() });
  }, []);

  const applyFilters = useCallback((nextFilters: Filters, resetScope: boolean, dateEdited: boolean) => {
    // Closing an Android Modal and projecting a 10k+ row ledger in the same
    // press made the date-filter button feel as if it had not registered. Let
    // the sheet disappear and Android present that frame first. The exact
    // projection the sheet just previewed is cached by the filter index, so in
    // the common case the next render reuses it without another ledger walk.
    setSheetVisible(false);
    const commit = () => {
      pendingFilterFrame.current = null;
      if (resetScope) { setMerchantFilter(null); setSmsOnly(false); setAutoAddedOnly(false); }
      // Automatic widening lasts only as long as the search. A date picked
      // in Filters stays selected, even if it is the dashboard period.
      const automatic = !dateEdited && (sheetAllDates || (resetScope && sheetSearching)) && nextFilters.datePreset === 'all';
      if (dateEdited || resetScope) setPeriodPin(dateEdited && nextFilters.datePreset === 'selected' ? 'explicit' : null);
      setFilters(automatic ? { ...nextFilters, datePreset: 'selected' } : nextFilters);
    };
    if (Platform.OS !== 'android') { commit(); return; }
    if (pendingFilterFrame.current !== null) cancelAnimationFrame(pendingFilterFrame.current);
    pendingFilterFrame.current = requestAnimationFrame(commit);
  }, [sheetAllDates, sheetSearching]);

  // At the default sizes the search field, filter button and type chips sit
  // on the ink band above the sheet. At the accessibility text sizes they fill
  // most of a phone screen on their own: pinned there they left the results a
  // 44pt strip to scroll in, so there they move onto the sheet and scroll away
  // with the list as its first cell.
  const onBand = !largeText;
  const filterActive = activeFilterCount > 0 || (searching && periodPin !== null && period.mode !== 'all');
  // What the empty list says depends on why it is empty.
  const narrowing = activeFilterCount > 0 || appliedQuery.trim().length > 0;
  const ledgerEmpty = state.transactions.length === 0;
  const filterButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr('filtersButton')}
      disabled={!ready}
      accessibilityState={{ selected: filterActive, disabled: !ready }}
      hitSlop={6}
      testID="transactions-filter-button"
      onPress={() => { Keyboard.dismiss(); setSheetVisible(true); }}
      style={({ pressed }) => [
        styles.filterBtn,
        (largeText || narrowSearch) && styles.filterBtnStacked,
        {
          backgroundColor: filterActive
            ? (onBand ? band.selected : band.fill)
            : (onBand ? band.tile : band.card),
          borderColor: onBand || filterActive ? 'transparent' : band.rule,
          opacity: pressed ? 0.72 : 1,
        },
      ]}>
      <Icon
        name="filter"
        size={18}
        color={filterActive ? (onBand ? band.onSelected : band.onFill) : (onBand ? band.onBand : band.text)}
      />
    </Pressable>
  );
  const typeChip = (chip: TypeChip) => <View key={chip} testID={`transactions-chip-${chip}`}>
    {onBand
      ? <BandChip palette={band} label={words[chip]} selected={chipOf(filters) === chip}
        onPress={() => setFilters((current) => withChip(current, chip))} />
      : <Chip label={words[chip]} active={chipOf(filters) === chip}
        onPress={() => setFilters((current) => withChip(current, chip))} />}
  </View>;
  const searchControls = (
    <View style={[styles.searchContainer, !onBand && styles.searchContainerInList]} accessibilityState={{ busy: resultsPending }}>
      <View testID="transaction-search-toolbar" style={[styles.searchToolbar, (largeText || narrowSearch) && styles.searchToolbarLarge]}>
        <View style={largeText || narrowSearch ? styles.searchFieldLarge : styles.searchField}>
          {onBand ? <BandSearchField palette={band} value={query} onChangeText={setQuery}
            onSubmit={submitSearch} busy={resultsPending}
            label={words.searchLabel} placeholder={words.searchHint}
            clearLabel={tr('clearSearch')} arabic={language === 'ar'} /> : <TextField
            label={tr('transactionSearchLabel')}
            accessibilityLabel={words.searchLabel}
            value={query}
            onChangeText={setQuery}
            inputMode="search"
            returnKeyType="search"
            placeholder={words.searchHint}
            autoCorrect={false}
            onSubmitEditing={submitSearch}
            leading={resultsPending ? <ActivityIndicator size="small" color={theme.textSecondary} style={styles.searchProgress} />
              : <Icon name="search" size={17} color={theme.textSecondary} />}
            trailing={query.length > 0 ? (
              <ActionIconButton
                icon="close"
                label={tr('clearSearch')}
                variant="plain"
                onPress={() => setQuery('')}
              />
            ) : undefined}
          />}
        </View>
        {filterButton}
      </View>
      {/* At the accessibility text sizes the chips wrap onto lines rather
          than scrolling most of them off screen sideways. */}
      {largeText ? <View style={[styles.typeChips, styles.typeChipsWrap]}
        accessibilityLabel={words.types} testID="transactions-type-chips">
        {TYPE_CHIPS.map(typeChip)}
      </View> : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.typeChips}
        keyboardShouldPersistTaps="handled" accessibilityLabel={words.types} testID="transactions-type-chips">
        {TYPE_CHIPS.map(typeChip)}
      </ScrollView>}
    </View>
  );
  const scrollingSearchControls = largeText ? searchControls : null;

  const transactionResults = useMemo(() => (
        <GestureHandlerRootView style={styles.gestureRoot}>
        <SectionList
          ref={resultsRef}
          sections={sections}
          keyExtractor={transactionKey}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={[styles.listContent, { paddingBottom: listBottom }]}
          scrollIndicatorInsets={{ top: 0, bottom: listBottom }}
          contentInsetAdjustmentBehavior="never"
          ListHeaderComponent={(
            <View style={styles.controls}>
              {scrollingSearchControls}
              {/* Rows Wafra added as "Checking" and then removed itself because the bank said they did not go through. */}
              {state.checkingCorrections?.length ? (
                <View testID="checking-corrections" accessibilityRole="summary"
                  style={[styles.correctionCard, { backgroundColor: band.card, borderColor: band.rule }]}>
                  <ThemedText type="smallBold">{tr('checkingRemovedTitle')}</ThemedText>
                  {state.checkingCorrections.map((row) => (
                    <ThemedText key={`${row.at}:${row.date}:${row.amountFils}:${row.title}`} type="small" themeColor="textSecondary">
                      {trf('checkingRemovedBody', { title: row.title,
                        amount: `${row.type === 'income' ? '+' : '−'}${formatAmount(row.amountFils, { decimals: true })} ${state.ledgerMoney?.currency ?? ''}`.trim() })}
                    </ThemedText>
                  ))}
                  <EButton palette={band} size="compact" label={tr('checkingRemovedDismiss')} onPress={dismissCheckingCorrections} />
                </View>
              ) : null}
              {filters.accountId ? <View style={styles.chipRow}>
                <Pressable testID="transactions-account-filter" accessibilityRole="button"
                  accessibilityLabel={`${tr('clearFilter')}: ${words.accountFilter(accountLabelFor(filters.accountId))}`}
                  onPress={() => setFilters((current) => ({ ...current, accountId: null }))}
                  style={[styles.merchantChip, { backgroundColor: band.card, borderColor: band.rule }]}>
                  <ThemedText type="small" style={{ color: band.text, fontFamily: Fonts.sansSemi }}>
                    {words.accountFilter(accountLabelFor(filters.accountId))}
                  </ThemedText>
                  <Icon name="close" size={13} color={band.text} />
                </Pressable>
              </View> : null}


              {/* The restrictions that came from the link that opened this screen.
              Both are removable here, which is the only thing that explains an
              otherwise inexplicably short list. */}
              {(merchantFilter || smsOnly || autoAddedCount > 0) && (
                <View style={styles.chipRow}>
                  {merchantFilter && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${tr('clearFilter')}: ${merchantFilter}`}
                      onPress={() => setMerchantFilter(null)}
                      style={[styles.merchantChip, { backgroundColor: band.card, borderColor: band.rule }]}>
                      <ThemedText type="small" style={{ color: band.text, fontFamily: Fonts.sansSemi }}>
                        {merchantFilter}
                      </ThemedText>
                      <Icon name="close" size={13} color={band.text} />
                    </Pressable>
                  )}
                  {smsOnly && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${tr('clearFilter')}: ${tr('smsImportsOnly')}`}
                      onPress={() => setSmsOnly(false)}
                      style={[styles.merchantChip, { backgroundColor: band.card, borderColor: band.rule }]}>
                      <ThemedText type="small" style={{ color: band.text, fontFamily: Fonts.sansSemi }}>
                        {tr('smsImportsOnly')}
                      </ThemedText>
                      <Icon name="close" size={13} color={band.text} />
                    </Pressable>
                  )}
                  {autoAddedCount > 0 && (autoAddedActive ? (
                    <Pressable
                      testID="auto-added-filter-active"
                      accessibilityRole="button"
                      accessibilityLabel={`${tr('clearFilter')}: ${tr('autoAddedFilter')}`}
                      onPress={() => setAutoAddedOnly(false)}
                      style={[styles.merchantChip, { backgroundColor: band.card, borderColor: band.rule }]}>
                      <ThemedText type="small" style={{ color: band.text, fontFamily: Fonts.sansSemi }}>
                        {tr('autoAddedFilter')}
                      </ThemedText>
                      <Icon name="close" size={13} color={band.text} />
                    </Pressable>
                  ) : (
                    <Pressable
                      testID="auto-added-filter"
                      accessibilityRole="button"
                      accessibilityLabel={trf('autoAddedCount', { count: autoAddedCount })}
                      onPress={() => setAutoAddedOnly(true)}
                      style={[styles.merchantChip, { borderWidth: 1, borderColor: theme.warning }]}>
                      <ThemedText type="small" style={{ color: theme.warning, fontFamily: Fonts.sansSemi }}>
                        {trf('autoAddedCount', { count: autoAddedCount })}
                      </ThemedText>
                    </Pressable>
                  ))}
                </View>
              )}

              <View testID="transactions-summary" style={styles.summaryRow}>
            {/* Two stacked lines: what is listed (and what is left out of the
                total), then the net with the way to clear filters. They never
                share a row, so neither is squeezed beside the other. */}
            <View style={styles.summaryStack}>
            <ThemedText testID="transactions-summary-line" type="small" themeColor="textSecondary">
              {trf('transactionsCount', {
                count: filtered.length,
                s: filtered.length === 1 ? '' : 's',
              })}
              {(searching || autoAddedActive) && (appliedFilters.datePreset === 'all' || (appliedFilters.datePreset === 'selected' && period.mode === 'all'))
                ? ` · ${tr('allTime')}`
                : appliedFilters.datePreset === 'selected' && period.mode !== 'all'
                ? // The dates too, when the month is not a calendar month. A
                  // salary month called "Jun 2026" is 25 Jun – 24 Jul, so
                  // every row under that heading is dated JULY. A user read
                  // that screen and concluded their July payments had gone
                  // missing; they were right there, correctly filed.
                  ` · ${periodLabel(period)}${periodRange(period) ? ` (${periodRange(period)})` : ''}`
                : ''}
              {activeFilterCount > 0
                ? ` · ${trf('activeFiltersCount', {
                    count: activeFilterCount,
                    s: activeFilterCount === 1 ? '' : 's',
                  })}`
                : ''}
              {(excluded.transfers > 0 || excluded.movements > 0 || excluded.hidden > 0) && (
                <ThemedText testID="transactions-exclusions" type="small" themeColor="textSecondary">
              {' · '}
              {excluded.transfers > 0
                ? `${trf('transfersExcluded', {
                    count: excluded.transfers,
                    s: excluded.transfers === 1 ? '' : 's',
                  })}`
                : ''}
              {excluded.movements > 0
                ? `${excluded.transfers > 0 ? ' · ' : ''}${trf(
                    excluded.movementKind === 'cash-withdrawal' ? 'cashWithdrawalsExcluded'
                      : excluded.movementKind === 'investing' ? 'investingExcluded'
                        : excluded.movementKind === 'cash-deposit' ? 'cashDepositsExcluded' : 'movementsExcluded',
                    { count: excluded.movements, s: excluded.movements === 1 ? '' : 's' })}`
                : ''}
              {excluded.hidden > 0
                ? `${excluded.transfers > 0 || excluded.movements > 0 ? ' · ' : ''}${trf('hiddenAccountsExcluded', { count: excluded.hidden })}`
                : ''}
                </ThemedText>
              )}
            </ThemedText>
            {(showResultTotal || activeFilterCount > 0) && <View style={styles.netLine}>
              {showResultTotal && <View testID="transactions-net-total" style={styles.netValue}>
                <ThemedText type="small" themeColor="textSecondary">{transferWords.net}</ThemedText>
                <ThemedText
                  type="smallBold"
                  tabular
                  style={{ color: !hidden && totalShown >= 0 ? theme.income : theme.text }}>
                  {hidden ? '' : totalShown >= 0 ? '+' : '−'}
                  {formatAED(Math.abs(totalShown), { decimals: false })}
                </ThemedText>
              </View>}
              {activeFilterCount > 0 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tr('clearAllFilters')}
                  hitSlop={8}
                  onPress={clearFilters}>
                  <ThemedText type="small" style={{ color: theme.primary, fontFamily: Fonts.sansSemi }}>
                    {tr('clearFilter')}
                  </ThemedText>
                </Pressable>
              )}
            </View>}
            </View>
              {separatedTransfers.count > 0 && <Pressable testID="transactions-separated-transfers"
                accessibilityRole="button"
                accessibilityLabel={[transferWords.strip.listed(separatedTransfers.count), spokenAmounts(stripDetail), transferWords.viewAll].filter(Boolean).join('. ')}
                onPress={() => routerRef.current.push('/transfers')}
                style={({ pressed }) => [styles.strip, largeText && styles.stripLarge, { backgroundColor: band.card, borderColor: band.rule, opacity: pressed ? 0.8 : 1 }]}>
                <View style={[styles.stripIcon, { backgroundColor: band.glyphGround }]}>
                  <Icon name="repeat" size={16} color={band.text} />
                </View>
                <View style={[styles.stripText, largeText && styles.stripTextLarge]}>
                  <View style={styles.stripTitle}>
                    <ThemedText type="smallBold">{transferWords.strip.listed(separatedTransfers.count)}</ThemedText>
                    {separatedTransfers.reviewCount > 0 && <View style={[styles.stripDot, { backgroundColor: band.statusNear }]} />}
                  </View>
                  {stripDetail ? <ThemedText type="meta" themeColor="textSecondary">{stripDetail}</ThemedText> : null}
                </View>
                <View testID="transactions-transfers-link" style={styles.stripOpen}>
                  <ThemedText type="small" style={{ color: band.tint, fontFamily: Fonts.sansSemi }}>{transferWords.strip.open}</ThemedText>
                  <Icon name="chevron-right" size={14} color={band.tint} />
                </View>
              </Pressable>}
              </View>
            </View>
          )}
          initialNumToRender={14}
          maxToRenderPerBatch={10}
          updateCellsBatchingPeriod={32}
          windowSize={9}
          removeClippedSubviews={Platform.OS === 'android'}
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled"
          renderSectionHeader={({ section }) => (
            <View style={[styles.sectionHeader, largeText && styles.sectionHeaderLarge]}>
              <ThemedText type="smallBold" accessibilityRole="header" style={styles.sectionTitle}>
                {section.date === undefined ? tr('largestFirst')
                  : (searching || autoAddedActive) && section.date.slice(0, 4) !== todayISO.slice(0, 4)
                    ? shortDateWithYear(section.date) : friendlyDate(section.date, todayISO)}
              </ThemedText>
              {sections.length > 1 && section.data.length > 1 && <View testID="transaction-day-total"
                style={[styles.summaryValue, largeText && styles.summaryValueLarge]}>
                <ThemedText type="meta" themeColor="textSecondary">{tr('transactionDayTotal')}</ThemedText>
              <ThemedText
                type="small"
                tabular
                style={{ color: !hidden && section.totalFils >= 0 ? theme.income : band.textSecondary }}>
                {hidden ? '' : section.totalFils >= 0 ? '+' : '−'}
                {formatAED(Math.abs(section.totalFils), { decimals: false })}
              </ThemedText>
              </View>}
            </View>
          )}
          renderItem={renderRow}
          ListEmptyComponent={
            // "Nothing matches" only while a search or filter narrows the
            // list; a new ledger and an empty period each say what they are.
            separatedTransfers.count > 0 || narrowing ? <View style={styles.empty} testID="transactions-empty-filtered">
              <View style={[styles.emptyIcon, { backgroundColor: band.glyphGround }]}>
                <Icon name={separatedTransfers.count > 0 ? 'repeat' : 'search'} size={24} color={theme.textSecondary} strokeWidth={1.7} />
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {separatedTransfers.count > 0 ? transferWords.strip.listed(separatedTransfers.count) : tr('nothingMatches')}
              </ThemedText>
              {searching && filterActive && !ledgerEmpty &&
                <EButton palette={band} size="compact" label={words.searchAll} onPress={clearFilters} />}
            </View> : <View style={styles.empty} testID={ledgerEmpty ? 'transactions-empty-ledger' : 'transactions-empty-period'}>
              <View style={[styles.emptyIcon, { backgroundColor: band.glyphGround }]}>
                <Icon name={ledgerEmpty ? 'receipt' : 'calendar'} size={24} color={theme.textSecondary} strokeWidth={1.7} />
              </View>
              <ThemedText type="smallBold" style={styles.emptyText}>
                {ledgerEmpty ? words.emptyTitle : words.emptyPeriod(periodLabel(period))}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={styles.emptyText}>
                {ledgerEmpty ? words.emptyBody : words.emptyPeriodBody}
              </ThemedText>
              {ledgerEmpty ? <View style={styles.emptyActions}>
                <EButton palette={band} size="compact" label={words.emptyImport} onPress={() => routerRef.current.push('/statement-import')} />
                <EButton palette={band} size="compact" variant="secondary" label={words.emptyAdd} onPress={() => routerRef.current.push('/add-transaction')} />
              </View> : null}
            </View>
          }
        />
        </GestureHandlerRootView>
  ), [formatAED, formatAmount, hidden, sections, todayISO, listBottom, band, largeText, merchantFilter, smsOnly, autoAddedCount, autoAddedActive, theme, tr, trf, filtered.length,
    appliedFilters.datePreset, searching, filterActive, filters.accountId, period, activeFilterCount, totalShown, showResultTotal, excluded, clearFilters, renderRow,
    separatedTransfers, stripDetail, transferWords, scrollingSearchControls, words, accountLabelFor, narrowing, ledgerEmpty,
    state.checkingCorrections, state.ledgerMoney?.currency, dismissCheckingCorrections]);

  // The open entry's transfer assessment, from the reconciliation the screen
  // already shares (cached per stored receipt; null while a history import
  // holds a provisional one). Only looked up while the sheet is open.
  const sheetAssessment = editing && !noTransfers ? transferReconciliationForState(state)?.byId.get(editing.id) : undefined;

  return (
    <>
      <BandScaffold
        band="home"
        scroll={false}
        testID="transactions-screen"
        contentStyle={styles.sheetContent}
        nav={{
          back: true,
          title: tr('transactionsTitle'),
          actions: [{
            label: tr('addTransactionTitle'),
            icon: 'plus',
            onPress: () => router.push('/add-transaction'),
            testID: 'transactions-add',
          }],
        }}
        bandContent={onBand ? searchControls : undefined}>
        {ready ? transactionResults : <View testID="transactions-preparing" style={styles.empty}
          accessibilityState={{ busy: !failed }} accessibilityLiveRegion="polite">
          <ThemedText type="small" themeColor="textSecondary">
            {failed ? words.loadFailed : tr('filterUpdating')}
          </ThemedText>
          {failed && <EButton palette={band} size="compact" label={tr('historyTryAgain')} onPress={retry} />}
        </View>}
      </BandScaffold>

      {sheetVisible && <TransactionFilterSheet initialFilters={sheetAllDates ? { ...filters, datePreset: 'all' } : filters}
        resetFilters={sheetSearching ? SEARCH_FILTERS : DEFAULT_FILTERS}
        accounts={state.accounts} hasUnassignedIncome={hasUnassignedIncome} index={filterIndex}
        options={query === appliedQuery ? filterOptions : { ...filterOptions, query,
          separateTransferIds: sheetSearching ? NO_IDS : separateTransferIds,
          reviewTransferIds: sheetSearching ? NO_IDS : reviewTransferIds }}
        sourceKinds={sourceKinds}
        onClose={() => setSheetVisible(false)} onApply={applyFilters} />}

      <EntryDetailSheet transaction={editing} initialMode={entryMode} transferAssessment={sheetAssessment}
        onClose={() => { setEditing(null); setEntryMode('read'); }} />
      {deleting ? <ConfirmSheet
        visible
        onClose={() => setDeleting(null)}
        question={tr('deleteThisEntry')}
        body={`${deleting.title} · ${exact.formatAmount(deleting.amountFils)}`}
        confirmLabel={tr('delete')}
        destructive
        onConfirm={() => deleteTransaction(deleting.id)}
      /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  // 36pt plus the 4pt hit slop on each side keeps the 44pt target.
  // The sheet holds the list edge to edge, so a swiped row's actions reach the
  // screen edge; header, section and row cells carry the gutter themselves.
  sheetContent: { paddingHorizontal: 0, paddingTop: Spacing.two },
  // Screen sections have a gap; virtualized header/row/footer cells must not.
  listContent: { gap: 0 },
  searchContainer: { gap: 12 },
  searchProgress: { width: 18, height: 18 },
  // On the sheet at large text: the list header already carries the gutter.
  searchContainerInList: { paddingTop: Spacing.two },
  bandSearch: { minHeight: 48, borderRadius: 24, flexDirection: 'row', alignItems: 'center', gap: 10, paddingStart: 16, paddingEnd: 6 },
  bandSearchInput: { flex: 1, minWidth: 0, fontSize: 17, minHeight: 48, paddingVertical: 10 },
  bandSearchClear: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  filterBtnStacked: { alignSelf: 'flex-end' },
  filterBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controls: {
    gap: Spacing.two,
    paddingBottom: Spacing.one,
    paddingHorizontal: BAND_GUTTER,
  },
  searchToolbar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  searchToolbarLarge: { flexDirection: 'column', alignItems: 'stretch' },
  searchField: { flex: 1, minWidth: 0 },
  searchFieldLarge: { width: '100%' },
  summaryRow: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 2,
  },
  summaryStack: { gap: 2 },
  netLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  netValue: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: Spacing.two },
  strip: { marginTop: Spacing.two, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: Spacing.two,
    padding: Spacing.two, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  // Accessibility text sizes: icon, text and "Open" stack, so the text keeps the full width.
  stripLarge: { flexDirection: 'column', alignItems: 'stretch' },
  stripTextLarge: { flexGrow: 0, flexBasis: 'auto' },
  stripIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  stripText: { flex: 1, minWidth: 0, gap: 2 },
  stripTitle: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stripDot: { width: 7, height: 7, borderRadius: 4 },
  stripOpen: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  summaryValue: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two, minWidth: 0, flexShrink: 1 },
  summaryValueLarge: { flexDirection: 'column', alignItems: 'flex-start' },
  correctionCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.tile,
    padding: Spacing.three,
    gap: Spacing.two,
    marginHorizontal: BAND_GUTTER,
  },
  merchantChip: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 6,
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: Spacing.one + 1,
    borderRadius: Radius.full,
  },
  compactTransferNote: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, flexWrap: 'wrap' },
  sectionHeaderLarge: { flexDirection: 'column', alignItems: 'flex-start' },
  sectionTitle: { fontSize: 16, lineHeight: 22 },
  sectionHeader: {
    paddingHorizontal: BAND_GUTTER,
    flexWrap: 'wrap',
    gap: Spacing.two,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: Spacing.three,
    paddingBottom: Spacing.one,
  },
  rowSurface: { paddingHorizontal: BAND_GUTTER },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  empty: {
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.six,
    paddingHorizontal: BAND_GUTTER,
  },
  emptyText: { textAlign: 'center' },
  emptyActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing.two, marginTop: Spacing.two },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  typeChips: { gap: Spacing.two, paddingVertical: Spacing.one },
  typeChipsWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  gestureRoot: { flex: 1 },
});
