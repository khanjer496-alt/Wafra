import React, { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useLocalSearchParams } from 'expo-router';
import { useRouter } from '@/hooks/use-app-router';
import {
  AccessibilityInfo,
  ActivityIndicator,
  // Core Animated for the paid stamp (paint only, native
  // driver); Reanimated stays the rows' entering animation.
  Animated as CoreAnimated,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { CaptureRefreshControl } from '@/components/capture-refresh-control';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { BillDetailSheet } from '@/components/bill-detail-sheet';
import { CardDetailSheet } from '@/components/card-detail-sheet';
import { LedgerCurrencySheet } from '@/components/ledger-currency-sheet';
import {
  BillsGroupFilter,
  BillsSegmentControl,
  type BillsGroupFilterValue,
  type BillsSegment,
} from '@/components/bills/bills-segment-control';
import { BillsTimeline } from '@/components/bills/bills-timeline';
import { PaymentAgenda } from '@/components/bills/payment-agenda';
import { paymentGroupFor, type PaymentAgendaItem, type PaymentGroup } from '@/lib/reference-presentation';
import { ThemedText } from '@/components/themed-text';
import { CategoryChips } from '@/components/ui/category-chips';
import { ConfirmSheet } from '@/components/ui/confirm-sheet';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { MerchantAvatar } from '@/components/ui/merchant-avatar';
import { BandScaffold, type BandNav } from '@/components/ui/band-scaffold';
import { BandFigure } from '@/components/ui/band/band-figure';
import { COIN_POP, nativeDriver, useAnimatedNumber } from '@/components/ui/coins/coin-motion';
import { EButton } from '@/components/ui/band/e-button';
import { TextField } from '@/components/ui/text-field';
import { Motion, Radius, Spacing, type BandPalette } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { useScreenEntering } from '@/hooks/use-screen-entering';
import { useTheme } from '@/hooks/use-theme';
import { useToday } from '@/hooks/use-today';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useMotionPreference } from '@/hooks/use-reduced-motion';
import { billsForMonth } from '@/lib/bills';
import { openDues, recentlySettledDues } from '@/lib/cards';
import { useCategoryCatalog } from '@/hooks/use-category-catalog';
import { useMoneyFormat } from '@/hooks/use-money-format';
import { useShowAmountsAction } from '@/hooks/use-show-amounts-action';
// Shown even while amounts are hidden: this figure is about to be recorded.
import { monthKey, parseAmountWithMoneySpec, shortDate, toISODate } from '@/lib/format';
import { runAfterFirstFrames, type DeferredWork } from '@/lib/after-first-frames';
import { historyImportIncomplete } from '@/lib/history-import';
import { internalTransferIdsForState, liveAccountIds } from '@/lib/ledger';
import { billLogoScope, subscriptionLogoScope } from '@/lib/merchant-logo-scope';
import { openAgendaSummary, windowAgendaSummary } from '@/lib/money-places-band';
import { moneyPlacesWords } from '@/lib/money-places-copy';
import { paymentAgendaCopy } from '@/lib/reference-copy';
import { measureRuntimeOperation, recordRuntimeOperation } from '@/lib/runtime-performance';
import {
  activeSubscriptions,
  billCommitments,
  cancelledByUser,
  isCancelledByUser,
  isSubscriptionDismissed,
  subscriptionKey,
  subscriptionLabel,
  subscriptionMatchesBill,
  subscriptionCancellationDate,
  detectSubscriptions,
  detectSubscriptionsCooperatively,
  daysUntilNext,
  fixedCommitments,
  otherCommitments,
  peekSubscriptionDetection,
  stoppedSubscriptions,
  subscriptionDetectionRunning,
  subscriptionsMonthlyEquivalent,
  trueSubscriptions,
  withoutCancelled,
  type Subscription,
} from '@/lib/subscriptions';
import { useStoreActions, useStoreSelector } from '@/lib/store';
import { billForAgendaOccurrence, billRecurrence, futureAnnualBillAgendaItems } from '@/lib/upcoming-bills';
import { allAgendaItems, upcomingWindowItems, type AgendaRecurrence } from '@/lib/upcoming-window';
import { historyStatusOnly } from '@/lib/store-selection';
import type { Account, Bill, CategoryId, Transaction } from '@/lib/types';
import { tapped } from '@/lib/haptics';
import { t, tf } from '@/lib/i18n';
import { withIosTabGate } from '@/components/ios-tab-gate';


/**
 * A confirmation waiting on the user, or null.
 *
 * Every committing action on this screen — marking a bill paid, deleting a
 * reminder, dropping a subscription, marking one cancelled — used to be gated
 * by `Alert.alert` with the store call inside a button's `onPress`. On
 * react-native-web that method is empty, so the alert never drew and the store
 * call was unreachable: buttons that did nothing at all, in silence. The work
 * lives in `onConfirm` and is handed to a sheet that is actually drawn.
 */
type Confirmation = {
  question: string;
  body: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
};

/** The next-charge view uses the last actual debit, never its monthly equivalent. */
export function recurringChargePresentation(sub: Subscription): { amountFils: number; estimated: boolean } {
  return {
    amountFils: sub.lastAmountFils,
    estimated: sub.status !== 'stopped' && !sub.paymentHistory && sub.cadence !== 'as-needed',
  };
}

/**
 * iOS native tabs mount every tab at launch, so a hidden Bills can have its
 * recurring answer ready before the first tap. It waits this long after the
 * ledger last changed (an import's pages keep resetting it), then for running
 * interactions, so launch and capture keep the JS thread first.
 */
export const IOS_HIDDEN_RECURRENCE_PREWARM_MS = 1_500;
/** "Next 30 days" is a window, and its label is a promise about it. */
const UPCOMING_WINDOW_DAYS = 30;

// "No fixed schedule" and "Stopped" on All had no cap: a long history drew
// every recurring row (avatar, texts, pressable) in one commit, the slowest
// step on the tab. Page them like PaymentAgenda pages its rows.
const RECURRING_PAGE_SIZE = 12;

// A capture can replace the sets even when the accounts and transfers that
// were excluded from the projection are unchanged.
function sameIds(a: Set<string>, b: Set<string>) {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const id of a) if (!b.has(id)) return false;
  return true;
}

function cadenceLabel(cadence: Subscription['cadence']): string {
  return cadence === 'weekly'
    ? t('cadenceWeekly')
    : cadence === 'biweekly'
      ? t('cadenceBiweekly')
      : cadence === 'monthly'
        ? t('cadenceMonthly')
        : cadence === 'quarterly'
          ? t('cadenceQuarterly')
          : cadence === 'yearly'
            ? t('cadenceYearly')
            : t('cadenceAsNeeded');
}

function scheduleWhen(days: number): string {
  if (days === 0) return t('today');
  if (days === 1) return t('tomorrow');
  if (days === 2) return t('scheduleInTwoDays');
  if (days <= 10) return tf('scheduleInFewDays', { days });
  return tf('scheduleInManyDays', { days });
}

/**
 * A "Price went up" note ending in an up arrow: this charge costs more than it
 * did. Still, so the timeline stays the screen's one moving part. The note's
 * words are what is read and spoken; the arrow is decoration.
 */
function PriceUpNote({ color, background, testID, children }: { color: string; background: string; testID?: string; children: React.ReactNode }) {
  return (
    <View testID={testID} style={[styles.priceUp, { backgroundColor: background }]}>
      {children}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Icon name="arrow-up" size={12} color={color} />
      </View>
    </View>
  );
}

/** How long a paid stamp stays before it lifts away. */
const STAMP_HOLD = 1400;

/**
 * "Paid" stamped over the screen for a moment after a bill is recorded as
 * paid: it scales in with a slight turn and settles, then fades. The payment
 * is already booked when it appears (the stamp never holds the state change
 * back); the agenda and the band's total say the same afterwards. Under
 * Reduce Motion it simply shows, then goes.
 */
function PaidStamp({ title, palette, onDone }: { title: string; palette: BandPalette; onDone: () => void }) {
  const motion = useMotionPreference();
  const still = motion.reducedMotion || !motion.ready;
  const enter = useAnimatedNumber(still ? 1 : 0);
  const leave = useAnimatedNumber(1);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    if (still) {
      enter.setValue(1);
      leave.setValue(1);
      const timer = setTimeout(() => doneRef.current(), STAMP_HOLD + Motion.appear);
      return () => clearTimeout(timer);
    }
    const run = CoreAnimated.sequence([
      CoreAnimated.spring(enter, { toValue: 1, ...COIN_POP, useNativeDriver: nativeDriver }),
      CoreAnimated.delay(STAMP_HOLD),
      CoreAnimated.timing(leave, { toValue: 0, duration: Motion.change, useNativeDriver: nativeDriver }),
    ]);
    run.start(({ finished }) => {
      if (finished) doneRef.current();
    });
    return () => {
      run.stop();
      enter.setValue(1);
    };
  }, [enter, leave, still]);
  const stampMotion = useMemo(() => ({
    opacity: CoreAnimated.multiply(
      enter.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
      leave,
    ),
    transform: [
      { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
      { rotate: enter.interpolate({ inputRange: [0, 1], outputRange: ['-12deg', '0deg'] }) },
    ],
  }), [enter, leave]);
  const paid = t('paid');
  // Said once, the same way on iOS and Android; the drawing itself is hidden.
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(`${title}: ${paid}`);
  }, [paid, title]);
  return (
    <View style={styles.stampLayer}>
      <CoreAnimated.View testID="bills-paid-stamp" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={[styles.stamp, { backgroundColor: palette.selected, borderColor: palette.onSelected }, stampMotion]}>
        <View style={[styles.stampCheck, { borderColor: palette.onSelected }]}>
          <Icon name="check" size={18} color={palette.onSelected} />
        </View>
        <View style={styles.stampText}>
          <ThemedText type="smallBold" style={{ color: palette.onSelected }}>{paid}</ThemedText>
          <ThemedText type="meta" style={{ color: palette.onSelected }}>{title}</ThemedText>
        </View>
      </CoreAnimated.View>
    </View>
  );
}

/**
 * One recurring row, memoised so a segment tap, sheet or form keystroke on
 * the Bills screen does not re-render every row. `language` is a prop only so
 * a language switch still re-renders the copy read through t()/tf().
 */
const RecurringRow = React.memo(function RecurringRow({
  sub, index, now, tracked, largeText, language, enter, onOpen, onLongPress,
}: {
  sub: Subscription;
  index: number;
  now: Date;
  tracked: boolean;
  largeText: boolean;
  language: string;
  enter: ReturnType<typeof useScreenEntering>;
  onOpen: (sub: Subscription) => void;
  onLongPress: (sub: Subscription) => void;
}) {
  const { formatAED, say } = useMoneyFormat();
  const theme = useTheme();
  const w = moneyPlacesWords(language);
  const i = index;
  const charge = recurringChargePresentation(sub);
  const chargeLabel = t(charge.estimated ? 'recurringEstimatedCharge' : 'recurringLastCharge');
  const next = daysUntilNext(sub, now);
  const paymentObservedThisMonth = monthKey(sub.lastChargedISO) === monthKey(now);
  const schedule =
    sub.status === 'stopped'
      ? tf('stoppedLast', { date: shortDate(sub.lastChargedISO) })
      : sub.paymentHistory
        ? tf(
            paymentObservedThisMonth ? 'recurringPaidObserved' : 'recurringLastPaidObserved',
            {
              date: shortDate(sub.lastChargedISO),
              cadence: cadenceLabel(sub.cadence),
            },
          )
        : sub.cadence === 'as-needed'
          ? tf('asNeededScheduleList', { date: shortDate(sub.lastChargedISO) })
          : next >= 0
            ? tf('cadenceScheduleList', {
                cadence: cadenceLabel(sub.cadence),
                date: shortDate(sub.nextExpectedISO),
                when: scheduleWhen(next),
              })
            : tf('cadenceExpectedAgo', {
                cadence: cadenceLabel(sub.cadence),
                days: -next,
              });
  return (
    <Animated.View
      entering={enter(FadeInDown.delay(Math.min(i, 8) * 40).duration(300))}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${subscriptionLabel(sub)}. ${schedule}. ${chargeLabel}: ${say.formatAED(charge.amountFils, { decimals: false })}`}
        onPress={() => onOpen(sub)}
        onLongPress={() => { tapped(); onLongPress(sub); }}
        style={({ pressed }) => [
          styles.row,
          largeText && styles.rowLarge,
          i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.cardBorder },
          pressed && { backgroundColor: theme.backgroundSelected },
        ]}>
        <View style={[styles.recurringIdentity, largeText && styles.rowIdentityLarge]}>
          <MerchantAvatar title={sub.title} category={sub.category} lookup={subscriptionLogoScope(sub)} size={32} />
          <View style={styles.rowInfo}>
            <View style={styles.rowTitleLine}>
              <ThemedText type="smallBold" numberOfLines={largeText ? undefined : 1} style={styles.rowTitle}>
                {subscriptionLabel(sub)}
              </ThemedText>
              {sub.priceIncreased && (
                <PriceUpNote color={theme.warning} background={theme.goldSoft} testID={`bills-price-up-nudge-${subscriptionKey(sub)}`}>
                  <ThemedText type="micro" style={[styles.priceUpText, { color: theme.warning }]}>{w.priceWentUp}</ThemedText>
                </PriceUpNote>
              )}
            </View>
            {/* The schedule owns the body width and wraps rather than
                truncating, so the next-charge date survives a long merchant
                name. The cadence is named here ONCE. */}
            <ThemedText type="meta" themeColor="textSecondary" numberOfLines={largeText ? undefined : 2}>
              {sub.priceIncreased ? `${schedule} · ${w.wasPrice(formatAED(sub.priorTypicalFils, { decimals: false }))}` : schedule}
            </ThemedText>
          </View>
        </View>
        <View style={[styles.rowRight, largeText && styles.rowFigureLarge]}>
          <View style={styles.recurringAmount}>
            <ThemedText type="smallBold" tabular>
              {formatAED(charge.amountFils, { decimals: false })}
            </ThemedText>
            <ThemedText type="nano" themeColor="textTertiary">
              {chargeLabel}
            </ThemedText>
          </View>
          {tracked ? (
            <ThemedText type="nano" themeColor="textTertiary" numberOfLines={1}>
              {t('tracked')}
            </ThemedText>
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );
});

function BillsScreen() {
  const { formatAED, say, exact } = useMoneyFormat();
  const theme = useTheme();
  const largeText = useLargeTextLayout();
  const language = useLanguage();
  const w = moneyPlacesWords(language);
  const enter = useScreenEntering();
  // Only what Bills reads, so scans, progress and unrelated settings do not
  // re-render the whole payment agenda.
  const state = useStoreSelector(({ state: s }) => ({
    transactions: s.transactions, accounts: s.accounts, bills: s.bills, cardDues: s.cardDues,
    monthStartDay: s.monthStartDay, hydrated: s.hydrated,
    notSubscriptions: s.notSubscriptions, cancelledSubscriptions: s.cancelledSubscriptions, ledgerMoney: s.ledgerMoney,
    transferInternalIds: s.transferInternalIds, transferNormalizationVersion: s.transferNormalizationVersion,
    historyImport: historyStatusOnly(s.historyImport),
  }));
  const {
    addBill, deleteBill, markBillPaid, setNotSubscription, setSubscriptionCancelled, setLedgerMoney, getStateGeneration,
  } = useStoreActions();
  /**
   * The screen that answers "is this card settled?" can now go and find out.
   *
   * Paying a credit card and coming straight here to check is the single most
   * likely reason this tab is open, and until now nothing on it could ask the
   * inbox for the payment SMS — the scan lived on Home. A user who paid
   * AED 5,645 off a FAB card saw the card still listing AED 5,645 owing, with
   * no gesture on this screen able to change that. The scan runs from
   * CaptureRefreshControl below, which re-renders on its own.
   */

  const now = useToday();
  const todayISO = toISODate(now);
  // Recurrence is day-based. Reusing the same Date for the whole day prevents
  // every native foreground/resume from invalidating a full-ledger projection.
  const recurrenceToday = useMemo(() => new Date(`${todayISO}T12:00:00`), [todayISO]);

  const [agendaView, setAgendaView] = useState<BillsSegment>('upcoming');
  const words = { unscheduled: t('refUnscheduled'), stopped: t('refStopped'), fewer: t('refHideStopped'), more: t('refShowStopped') };
  const [detail, setDetail] = useState<Subscription | null>(null);
  // A due is a question about one card, not a reason to leave the Bills tab.
  // The card sheet itself records payments (Record a payment).
  const [cardDetail, setCardDetail] = useState<Account | null>(null);
  // Inside All: the payment types that used to be their own tabs.
  const [groupFilter, setGroupFilter] = useState<BillsGroupFilterValue>('everything');
  // This tab stays mounted. Opening the Home total must show all upcoming
  // payments even if the previous visit was filtered to e.g. credit cards.
  const { view } = useLocalSearchParams<{ view?: string }>();
  const router = useRouter();
  useFocusEffect(useCallback(() => {
    if (view !== 'upcoming') return;
    setAgendaView('upcoming');
    setGroupFilter('everything');
    router.setParams({ view: undefined });
  }, [view, router]));
  const [selectedBill, setSelectedBill] = useState<{ id: string; dueISO: string } | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [showStopped, setShowStopped] = useState(false);
  const [adderVisible, setAdderVisible] = useState(false);
  const [title, setTitle] = useState('');
  const [amountText, setAmountText] = useState('');
  const [dueDayText, setDueDayText] = useState('');
  const [category, setCategory] = useState<CategoryId>('utilities');
  const [currencySheetVisible, setCurrencySheetVisible] = useState(false);
  const [nativeRecurringResult, setNativeRecurringResult] = useState<{
    generation: number;
    currency: string | undefined;
    value: Subscription[];
    transactions: Transaction[];
    notSubscriptions: string[];
    day: string;
    liveAccounts: Set<string>;
    internal: Set<string>;
  } | null>(null);
  const [otherLimit, setOtherLimit] = useState(RECURRING_PAGE_SIZE);
  const [stoppedLimit, setStoppedLimit] = useState(RECURRING_PAGE_SIZE);
  // The subscription just marked cancelled, until undone or replaced.
  const [cancelNotice, setCancelNotice] = useState<{ key: string; label: string } | null>(null);
  // The bill just recorded as paid, stamped over the screen for a moment.
  const [paidStamp, setPaidStamp] = useState<{ id: string; title: string } | null>(null);
  // A payment just confirmed, until the store shows whether it was booked.
  const [stampAsked, setStampAsked] = useState<{ billId: string; month: string; title: string } | null>(null);
  const openAdder = useCallback(() => setAdderVisible(true), []);

  // Design language E: Bills wears the ochre band (ink text in light, light
  // text on the deepened ochre in dark — both from the band tokens).
  const { expenseCategories } = useCategoryCatalog();
  const band = useBand('bills');
  useEffect(() => {
    if (!stampAsked) return;
    // The dispatch is synchronous, so this render already holds its answer.
    const booked = state.bills.some((b) => b.id === stampAsked.billId && b.paidMonths.includes(stampAsked.month));
    if (booked) setPaidStamp({ id: `${stampAsked.billId}-${stampAsked.month}`, title: stampAsked.title });
    setStampAsked(null);
  }, [stampAsked, state.bills]);
  const showAmounts = useShowAmountsAction();
  const billsNav: BandNav = {
    title: t('billsTitle'),
    actions: [...showAmounts, {
      label: t('newReminder'),
      icon: 'plus',
      onPress: openAdder,
      testID: 'bills-add',
    }],
  };

  // Card projections read accounts, transactions and statements, not the
  // frequently changing import-progress or review-status fields.
  const dues = useMemo(() => measureRuntimeOperation('bills-open-dues', () => openDues(state, now)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.accounts, state.transactions, state.cardDues, now]);
  // Recently-paid history is invisible in Next 30 days (and in the
  // subscription/utility filters). Do not make the first Bills tap replay
  // historical card settlement just to immediately filter those rows away.
  // All computes it when the user actually asks for that history.
  const needsPaidCards = agendaView === 'all' && (groupFilter === 'everything' || groupFilter === 'cards');
  const paidCards = useMemo(() => needsPaidCards
    ? measureRuntimeOperation('bills-paid-cards', () => recentlySettledDues(state, now))
    : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [needsPaidCards, state.accounts, state.transactions, state.cardDues, now]);
  const liveAccounts = useMemo(() => liveAccountIds(state.accounts), [state.accounts]);
  const internal = measureRuntimeOperation('bills-transfer-scope', () => internalTransferIdsForState(state));
  // Paint a matching result from reminders, Ask or an earlier visit on the
  // first frame. A changed ledger keeps its last answer during the refresh.
  const cachedRecurring = useMemo(
    () => Platform.OS !== 'web'
      ? peekSubscriptionDetection(state.transactions, state.notSubscriptions, recurrenceToday, liveAccounts, internal)
      : null,
    [state.transactions, state.notSubscriptions, recurrenceToday, liveAccounts, internal],
  );
  // A refresh may keep the previous answer within this ledger only. A reset,
  // account archive, changed transfer scope, currency switch or new day
  // invalidates it immediately, even if the next scan is still in flight.
  const generation = getStateGeneration();
  const currency = state.ledgerMoney?.currency;
  const previous = useMemo(() => nativeRecurringResult &&
    nativeRecurringResult.generation === generation && nativeRecurringResult.currency === currency &&
    nativeRecurringResult.day === todayISO &&
    (state.transactions.length === 0) === (nativeRecurringResult.transactions.length === 0) &&
    sameIds(nativeRecurringResult.liveAccounts, liveAccounts) && sameIds(nativeRecurringResult.internal, internal)
    ? nativeRecurringResult : null,
  [nativeRecurringResult, generation, currency, todayISO, state.transactions.length, liveAccounts, internal]);
  const recurringFresh = cachedRecurring !== null || (previous !== null &&
    previous.transactions === state.transactions && previous.notSubscriptions === state.notSubscriptions);
  const hasRecurringResult = previous !== null || cachedRecurring !== null;
  const [checkFailed, setCheckFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const rememberRecurring = useCallback((value: Subscription[]) => {
    startTransition(() => setNativeRecurringResult({
      value, generation, currency, transactions: state.transactions, notSubscriptions: state.notSubscriptions,
      day: todayISO, liveAccounts, internal,
    }));
  }, [generation, currency, state.transactions, state.notSubscriptions, todayISO, liveAccounts, internal]);
  useFocusEffect(useCallback(() => {
    if (cachedRecurring && previous?.value !== cachedRecurring) rememberRecurring(cachedRecurring);
  }, [cachedRecurring, previous, rememberRecurring]));
  // A previous result may predate a "Not a subscription" choice; never show a
  // merchant the user has just dismissed while the refresh runs.
  const nativeRecurring = useMemo(() => {
    if (cachedRecurring) return cachedRecurring;
    if (!previous) return null;
    if (previous.notSubscriptions === state.notSubscriptions) return previous.value;
    const dismissed = new Set(state.notSubscriptions.map((title) => title.trim().toLowerCase()));
    return previous.value.filter((sub) => !isSubscriptionDismissed(sub, dismissed));
  }, [cachedRecurring, previous, state.notSubscriptions]);

  // Whether the focused job below owns the analysis. A ref, not useIsFocused,
  // so focus changes do not re-render the screen.
  const focusedRef = useRef(false);
  useFocusEffect(useCallback(() => {
    focusedRef.current = true;
    return () => { focusedRef.current = false; };
  }, []));

  // iOS: prepare the FIRST answer while the tab is hidden, so the first switch
  // to Bills shows the finished agenda instead of "Checking recurring
  // payments…" and then replacing it a moment later. Once any answer exists
  // it stays visible while a changed ledger is refreshed on focus, so a hidden
  // tab never re-scans the whole ledger after each capture. Not during an
  // unfinished history import either: its pages keep changing the ledger, and
  // the import owns the JS thread. Android mounts tabs on first visit and
  // freezes hidden ones, so it keeps the focused path.
  const historyRunning = historyImportIncomplete(state.historyImport);
  // Nor on an empty ledger: the tabs mount under onboarding, and an answer
  // computed before the first import would stand as the first result, so a
  // later first visit would show final-looking totals without renewals.
  const ledgerEmpty = state.transactions.length === 0;
  useEffect(() => {
    if (Platform.OS !== 'ios' || ledgerEmpty || hasRecurringResult || historyRunning) return;
    let cancelled = false;
    let task: DeferredWork | null = null;
    const transactions = state.transactions;
    const notSubscriptions = state.notSubscriptions;
    const delay = setTimeout(() => {
      task = runAfterFirstFrames(() => {
        // The focused job is already running (or will join this one).
        if (cancelled || focusedRef.current) return;
        const projectionStartedAt = Date.now();
        void detectSubscriptionsCooperatively(
          transactions, notSubscriptions, recurrenceToday, liveAccounts, internal, () => cancelled,
        ).then((value) => {
          recordRuntimeOperation('bills-projection-prewarm', Date.now() - projectionStartedAt);
          if (cancelled || value === null) return;
          rememberRecurring(value);
        }, () => {
          // Failed prewarming establishes no answer. The focused path can
          // retry, and no state is published if this hidden view was removed.
        });
      });
    }, IOS_HIDDEN_RECURRENCE_PREWARM_MS);
    return () => {
      cancelled = true;
      clearTimeout(delay);
      task?.cancel();
    };
  }, [ledgerEmpty, hasRecurringResult, historyRunning, state.transactions, state.notSubscriptions, recurrenceToday, liveAccounts, internal, rememberRecurring]);

  // Changing a filter doesn't change the ledger. Keep one job for every
  // view that needs it, even when the user switches views before first paint.
  const awaitingLedger = !state.hydrated || (ledgerEmpty && state.historyImport?.status === 'running');
  const scanNeeded = Platform.OS !== 'web' && !awaitingLedger && !ledgerEmpty && !recurringFresh &&
    !(agendaView === 'all' && groupFilter === 'cards');
  useFocusEffect(useCallback(() => {
    if (!scanNeeded) return;
    setCheckFailed(false);
    const transactions = state.transactions;
    const notSubscriptions = state.notSubscriptions;
    // Focus can change without a render or new ledger. A scan that finished
    // while we were away would otherwise leave the memoized miss in place.
    const completed = peekSubscriptionDetection(transactions, notSubscriptions, recurrenceToday, liveAccounts, internal);
    if (completed) {
      rememberRecurring(completed);
      return;
    }

    let cancelled = false;
    let task: DeferredWork | undefined;
    const startProjection = () => {
      const projectionStartedAt = Date.now();
      void detectSubscriptionsCooperatively(
        transactions, notSubscriptions, recurrenceToday, liveAccounts, internal, () => cancelled,
      ).then((value) => {
        recordRuntimeOperation('bills-projection', Date.now() - projectionStartedAt);
        if (cancelled) return;
        if (value === null) { setCheckFailed(true); return; }
        rememberRecurring(value);
      }, () => {
        // Keep any valid previous result. Stop the spinner without claiming
        // an unknown first answer is an empty list of renewals.
        if (!cancelled) setCheckFailed(true);
      });
    };

    // Like Home, run only the first bounded slice after paint. Further
    // slices yield to navigation inside the shared detector.
    if (subscriptionDetectionRunning(transactions, notSubscriptions, recurrenceToday, liveAccounts, internal)) {
      startProjection();
    } else {
      task = runAfterFirstFrames(startProjection, { delayMs: 0, idle: false });
    }
    return () => {
      cancelled = true;
      task?.cancel();
    };
    // A retry deliberately restarts this focus effect with identical ledger inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanNeeded, retryCount, state.transactions, state.notSubscriptions,
    recurrenceToday, liveAccounts, internal, rememberRecurring]));
  // The same live/internal pair every other screen that adds money up passes.
  // Without it a charge on an archived card reconciles a bill to "Paid" while
  // Flow's Total out never moves.
  const rows = useMemo(
    () => measureRuntimeOperation(
      'bills-manual',
      () => billsForMonth(state.bills, state.transactions, now, liveAccounts, internal),
    ),
    // billsForMonth reads the salary-day setting through monthKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.bills, state.transactions, now, liveAccounts, internal, state.monthStartDay],
  );
  const selectedReminder = useMemo(
    () => billForAgendaOccurrence(state.bills, state.transactions, selectedBill, now, liveAccounts, internal),
    // Keep the open sheet in the same reporting month as its row.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.bills, state.transactions, selectedBill, now, liveAccounts, internal, state.monthStartDay],
  );
  const detected = useMemo(
    () => Platform.OS !== 'web'
      ? nativeRecurring ?? []
      : detectSubscriptions(state.transactions, state.notSubscriptions, now, liveAccounts, internal),
    [nativeRecurring, state.transactions, state.notSubscriptions, now, liveAccounts, internal],
  );
  // A subscription the user said they cancelled leaves upcoming renewals and
  // every total here — until a later charge says it is still being paid.
  const cancelled = state.cancelledSubscriptions;
  const subs = useMemo(
    () => withoutCancelled(activeSubscriptions(trueSubscriptions(detected)), cancelled),
    [detected, cancelled],
  );
  const stopped = useMemo(
    () => withoutCancelled(stoppedSubscriptions(trueSubscriptions(detected)), cancelled),
    [detected, cancelled],
  );
  const cancelledList = useMemo(() => cancelledByUser(trueSubscriptions(detected), cancelled), [detected, cancelled]);
  const monthlySubscriptionsFils = useMemo(
    () => subscriptionsMonthlyEquivalent(detected, cancelled),
    [detected, cancelled],
  );
  const allCommitments = useMemo(
    () => withoutCancelled(activeSubscriptions(fixedCommitments(detected)), cancelled),
    [detected, cancelled],
  );
  // A car loan filed under "Utilities & fixed bills" reads as a bug even when
  // the detection is right, so repayments get their own block.
  const loans = useMemo(
    () => allCommitments.filter((s) => s.category === 'loan'),
    [allCommitments],
  );
  // And so does a grocer. "Everything that recurs and is not a subscription"
  // was one bucket wearing the utilities heading, which is how a fish shop and
  // a furniture store came to be listed as monthly bills.
  const commitments = useMemo(
    () => billCommitments(allCommitments).filter((s) => s.category !== 'loan'),
    [allCommitments],
  );
  const otherRepeats = useMemo(() => otherCommitments(allCommitments), [allCommitments]);
  const isTracked = (sub: Subscription) => state.bills.some((bill) => subscriptionMatchesBill(sub, bill));
  const subByAgendaId = useMemo(
    () => new Map<string, Subscription>(
      [...subs, ...loans, ...commitments].map((sub) => [`sub-${subscriptionKey(sub)}`, sub]),
    ),
    [subs, loans, commitments],
  );

  const agendaItems = useMemo<PaymentAgendaItem[]>(() => measureRuntimeOperation('bills-agenda-items', () => {
    const accountNames = new Map(state.accounts.map((a) => [a.id, a.name]));
    const items: PaymentAgendaItem[] = dues.map(({ due, daysLeft, remainingFils }) => ({
      id: `card-${due.id}`, title: accountNames.get(due.accountId) ?? t('card'), category: 'other',
      kind: 'card', accountId: due.accountId, dateISO: due.dueDate, daysLeft, amountFils: remainingFils, estimated: false, paid: false,
    }));
    // A statement with nothing on it was never a payment: no "Paid AED 0" row.
    for (const { due, daysLeft } of paidCards) if (due.totalDueFils > 0) items.push({
      id: `card-${due.id}`, title: accountNames.get(due.accountId) ?? t('card'), category: 'other',
      kind: 'card', accountId: due.accountId, dateISO: due.dueDate, daysLeft, amountFils: due.totalDueFils, estimated: false, paid: true,
    });
    for (const { bill, status, dueISO, daysLeft } of rows) items.push({
      id: `bill-${bill.id}`, title: bill.title, displayLabel: subscriptionLabel({ title: bill.title, billIdentity: bill.importIdentity }),
      category: bill.category, kind: 'bill', dateISO: dueISO, logoScope: billLogoScope(bill),
      group: subs.some((sub) => subscriptionMatchesBill(sub, bill))
        ? 'subscriptions' : undefined,
      daysLeft, amountFils: bill.amountFils, estimated: false, paid: status === 'paid',
      accountName: bill.accountId ? accountNames.get(bill.accountId) : undefined,
    });
    for (const sub of [...subs, ...loans, ...commitments]) {
      if (sub.cadence === 'as-needed' || state.bills.some((bill) => subscriptionMatchesBill(sub, bill))) continue;
      // An observed past charge is not proof the next one is payable or late.
      const charge = recurringChargePresentation(sub);
      items.push({ id: `sub-${subscriptionKey(sub)}`, title: sub.title, displayLabel: subscriptionLabel(sub), category: sub.category,
        kind: 'recurring', dateISO: sub.nextExpectedISO, daysLeft: daysUntilNext(sub, now), logoScope: subscriptionLogoScope(sub),
        group: sub.group === 'subscription' ? 'subscriptions' : undefined,
        amountFils: charge.amountFils, estimated: true, paid: false });
    }
    return items;
  }), [dues, paidCards, rows, subs, loans, commitments, state.accounts, state.bills, now]);

  // Next 30 days: everything unpaid that falls due inside the window,
  // including what is already late, and each time a repeating payment falls
  // due inside it (a weekly charge four or five times; a bill paid this month
  // again when next month's due date is near). Later items stay in All.
  const windowed = useMemo(() => {
    const billById = new Map(state.bills.map((bill) => [bill.id, bill]));
    const recurrenceOf = (item: PaymentAgendaItem): AgendaRecurrence | null => {
      if (item.kind === 'bill') {
        const bill = billById.get(item.id.slice(5));
        return bill ? billRecurrence(bill) : null;
      }
      if (item.kind !== 'recurring') return null;
      const cadence = subByAgendaId.get(item.id)?.cadence;
      // Every scheduled cadence repeats in the window (fortnightly and
      // quarterly included); only as-needed charges have no date to repeat on.
      return cadence && cadence !== 'as-needed' ? { cadence } : null;
    };
    const futureAnnual = futureAnnualBillAgendaItems(state.bills, state.transactions, now, liveAccounts, internal, UPCOMING_WINDOW_DAYS);
    return upcomingWindowItems([...agendaItems, ...futureAnnual], recurrenceOf, todayISO, UPCOMING_WINDOW_DAYS);
  }, [agendaItems, state.bills, state.transactions, subByAgendaId, todayISO, now, liveAccounts, internal]);
  const selectedAgendaGroup = useMemo<PaymentGroup | undefined>(() => {
    if (agendaView !== 'all' || groupFilter === 'everything') return undefined;
    return groupFilter;
  }, [agendaView, groupFilter]);
  // All is every row any window holds, plus everything later: its total is
  // never smaller than Next 30 days' (upcoming-window.ts).
  const everyAgendaItem = useMemo(() => allAgendaItems(agendaItems, windowed), [agendaItems, windowed]);
  const visibleAgendaItems = useMemo(
    () => agendaView === 'upcoming'
      ? windowed
      : selectedAgendaGroup
        ? everyAgendaItem.filter((item) => paymentGroupFor(item) === selectedAgendaGroup)
        : everyAgendaItem,
    [agendaView, windowed, everyAgendaItem, selectedAgendaGroup],
  );
  const includePaidAgenda = agendaView !== 'upcoming';
  // A missing recurring result means unknown, not zero. Card-only history
  // is already complete without recurrence; known reminders remain usable.
  const needsAnalysis = awaitingLedger || scanNeeded;
  const canShowSummary = !awaitingLedger && (!scanNeeded || hasRecurringResult);
  const recurrencePending = awaitingLedger || (!canShowSummary && !checkFailed);
  const refreshing = scanNeeded && hasRecurringResult && !checkFailed;
  const agendaWords = paymentAgendaCopy[language === 'ar' ? 'ar' : 'en'];
  const summary = useMemo(() => {
    const label = agendaView === 'upcoming'
      ? w.next30Total
      : groupFilter === 'subscriptions'
        ? t('billsSubscriptionsTotal')
        : groupFilter === 'utilities'
          ? t('billsUtilitiesTotal')
          : groupFilter === 'cards'
            ? t('billsCardsTotal')
            : t('billsAllTotal');
    // Paid rows are history in All; only what is still open is "due". The
    // window counts from today: what is already late is said beside it.
    return agendaView === 'upcoming'
      ? { label, ...windowAgendaSummary(visibleAgendaItems) }
      : { label, ...openAgendaSummary(visibleAgendaItems), overdueFils: 0, overdueCount: 0 };
  }, [agendaView, groupFilter, visibleAgendaItems, w.next30Total]);
  // Cards and saved reminders are already payable. The detector may add
  // renewals or reclassify a reminder, so show a labelled subtotal only in
  // the unfiltered views. Keep unknown amounts distinct from a confirmed zero.
  const showKnown = state.hydrated && !canShowSummary && summary.count > 0 &&
    (agendaView === 'upcoming' || groupFilter === 'everything');
  // "7 payments · 1 is an estimate" under the band figure, then anything late.
  const summaryQualifier = [
    w.paymentsCount(summary.count),
    summary.estimated > 0 ? w.estimatesCount(summary.estimated) : null,
    summary.overdueCount > 0 ? w.plusPastDue(formatAED(summary.overdueFils)) : null,
  ].filter(Boolean).join(' · ');
  const subscriptionItems = useMemo(
    () => windowed.filter((item) => paymentGroupFor(item) === 'subscriptions'),
    [windowed],
  );
  const billAndCardItems = useMemo(
    () => windowed.filter((item) => paymentGroupFor(item) !== 'subscriptions'),
    [windowed],
  );

  /**
   * Whether "Remind me" can honestly be offered for this subscription.
   *
   * Weekly cannot. `paidMonths` is keyed by money month and `billsForMonth`
   * returns one row per bill, so a charge that lands four times a month has
   * nowhere to live — and filing AED 40 a WEEK as a monthly reminder of AED 40
   * understates it by 4.33x, which is the same class of error as the yearly
   * case below in the opposite direction. An affordance that can only produce
   * a wrong number is worse than no affordance.
   */
  // Fortnightly and quarterly charges cannot become a monthly Bill either: a
  // monthly reminder would state them at about 2.2x and 1/3 of the real money.
  const remindable = (sub: Subscription): boolean =>
    sub.cadence === 'monthly' || sub.cadence === 'yearly';

  /**
   * The reminder a subscription becomes.
   *
   * `sub.lastAmountFils` is the latest RAW charge and `Bill` was monthly-only, so an
   * Amazon Prime renewal of AED 310 a YEAR was filed as AED 310 a MONTH and
   * restated at twelve times the money in the Reminders list and in every
   * notification derived from it. `yearlyOnISO` is what confines it to the one
   * month it actually falls in; see types.ts.
   */
  const billFromSubscription = (sub: Subscription): Omit<Bill, 'id' | 'paidMonths'> => ({
    title: sub.title,
    ...(sub.billIdentity ? { importIdentity: sub.billIdentity } : {}),
    // A plan whose own charges may not be searched makes a reminder that may
    // not be either, identity or not: "Kofi Mensah" stays a letter avatar.
    ...(sub.logoScope === 'search' ? {} : { logoScope: 'on-device' as const }),
    category: sub.category,
    amountFils: sub.lastAmountFils,
    dueDay: Number(sub.nextExpectedISO.slice(8)),
    yearlyOnISO: sub.cadence === 'yearly' ? sub.nextExpectedISO : undefined,
    autoDetected: true,
  });

  /**
   * Exactly what `saveBill` will accept — asked once so the button cannot
   * offer what the handler refuses.
   *
   * The disabled test used to be `!dueDayText`, which is true of "45", "0" and
   * "12.5". Those left the Save button at full opacity and the tap silently did
   * nothing, with the sheet still open and no reason given.
   */
  const draftDueDay = Number(dueDayText);
  const draftAmountFils = state.ledgerMoney
    ? parseAmountWithMoneySpec(amountText, state.ledgerMoney)
    : null;
  const draftValid =
    Boolean(title.trim()) &&
    Boolean(draftAmountFils) &&
    dueDayText.trim() !== '' &&
    Number.isInteger(draftDueDay) &&
    draftDueDay >= 1 &&
    draftDueDay <= 31;

  const saveBill = () => {
    if (!draftValid || !draftAmountFils) return;
    addBill({ title: title.trim(), category, amountFils: draftAmountFils, dueDay: draftDueDay });
    setTitle('');
    setAmountText('');
    setDueDayText('');
    setAdderVisible(false);
  };

  const onPay = (billId: string, dueISO: string) => {
    const occurrence = billForAgendaOccurrence(state.bills, state.transactions,
      { id: billId, dueISO }, now, liveAccounts, internal);
    if (!occurrence || occurrence.status === 'paid') return;
    const bill = occurrence.bill;
    // `state.accounts[0]` is the raw, UNFILTERED list, so index 0 can be an
    // archived account — and an expense booked there is excluded by
    // `liveAccountIds`/`isSpending`, so an AED 450 DEWA bill flipped to "Paid"
    // while Flow's Total out never moved. Prefer the account the user pinned to
    // the bill, then the first one still in play; the raw first account is kept
    // only as the last resort where EVERY account is archived, because a
    // "Mark paid" that quietly does nothing is worse than one that books the
    // expense where the user can still see it.
    const accountId =
      bill.accountId ?? state.accounts.find((a) => !a.archived)?.id ?? state.accounts[0]?.id;
    if (!accountId) return;
    setConfirmation({
      question: tf('markBillPaidTitle', { title: bill.title }),
      body: tf('billRecordsExpense', { amount: exact.formatAED(bill.amountFils, { decimals: false }) }),
      confirmLabel: t('markPaid'),
      onConfirm: () => {
        markBillPaid(billId, monthKey(dueISO), {
          type: 'expense',
          amountFils: bill.amountFils,
          category: bill.category,
          accountId,
          title: bill.title,
          date: todayISO,
          source: 'manual',
        });
        // The stamp follows the booking, never stands in for it: the store can
        // refuse (already paid, a captured payment landed, a changed amount),
        // so it is shown only once the bill's month reads as paid.
        setStampAsked({ billId, month: monthKey(dueISO), title: bill.title });
      },
    });
  };

  const onLongPressBill = (billId: string, billTitle: string) => {
    setConfirmation({
      question: t('deleteReminderTitle'),
      body: tf('deleteReminderBody', { title: billTitle }),
      confirmLabel: t('delete'),
      destructive: true,
      onConfirm: () => deleteBill(billId),
    });
  };

  // Stable (the store's setter is a useCallback), so the memoised recurring
  // rows are not re-rendered by it.
  const onDismissSub = useCallback((sub: Subscription) => {
    setConfirmation({
      question: t('notASubscriptionQ'),
      body: tf('removeSubscriptionBody', { title: subscriptionLabel(sub) }),
      confirmLabel: t('remove'),
      destructive: true,
      onConfirm: () => setNotSubscription(subscriptionKey(sub), true),
    });
  }, [setNotSubscription]);

  // "I cancelled it" — reversible, dated, and different from "never a
  // subscription": its history stays, and a later charge brings it back.
  const onMarkCancelled = (sub: Subscription) => {
    setConfirmation({
      question: w.markCancelledQuestion(subscriptionLabel(sub)),
      body: w.markCancelledBody,
      confirmLabel: w.markCancelled,
      onConfirm: () => {
        setSubscriptionCancelled(subscriptionKey(sub), todayISO);
        setCancelNotice({ key: subscriptionKey(sub), label: subscriptionLabel(sub) });
      },
    });
  };
  const undoCancelled = (key: string) => {
    setSubscriptionCancelled(key, null);
    setCancelNotice(null);
  };

  const openCardDetail = (account: Account | null) => {
    if (account) tapped();
    setCardDetail(account);
  };

  const openRecurringDetail = useCallback((sub: Subscription) => {
    tapped();
    setDetail(sub);
  }, []);

  const closeCardDetail = () => {
    setCardDetail(null);
  };

  // Stable identity for the memoised PaymentAgenda; reads the latest values.
  const agendaOpenRef = useRef<(item: PaymentAgendaItem) => void>(() => {});
  agendaOpenRef.current = (item) => {
    if (item.kind === 'card') {
      const id = item.id.slice(5);
      const due = state.cardDues.find((due) => due.id === id);
      if (due) openCardDetail(state.accounts.find((a) => a.id === due.accountId) ?? null);
    } else if (item.kind === 'bill') {
      tapped();
      setSelectedBill({ id: (item.repeatOf ?? item.id).slice(5), dueISO: item.dateISO });
    } else {
      const id = item.repeatOf ?? item.id;
      const sub = detected.find((sub) => `sub-${subscriptionKey(sub)}` === id);
      if (sub) openRecurringDetail(sub);
    }
  };
  const onOpenAgendaItem = useCallback((item: PaymentAgendaItem) => agendaOpenRef.current(item), []);

  // A manual reminder hides its detected counterpart. Carry over a price
  // change only when there is one matching plan and the displayed amount
  // is its latest observed debit. A reminder amount alone proves no rise.
  const trackedPriceChanges = useMemo(() => {
    const changes = new Map<string, Subscription>();
    for (const sub of subs) {
      if (!sub.priceIncreased) continue;
      const matches = rows.filter(({ bill }) => subscriptionMatchesBill(sub, bill));
      if (matches.length !== 1) continue;
      const { bill } = matches[0]!;
      if (bill.amountFils !== sub.lastAmountFils || subs.some(other => other !== sub && subscriptionMatchesBill(other, bill))) continue;
      if (sub.cadence === (bill.yearlyOnISO ? 'yearly' : 'monthly')) changes.set(`bill-${bill.id}`, sub);
    }
    return changes;
  }, [subs, rows]);
  const agendaPriceChange = useCallback((item: PaymentAgendaItem) => {
    if (item.paid) return undefined;
    const id = item.repeatOf ?? item.id;
    const sub = item.kind === 'bill' ? trackedPriceChanges.get(id) : subByAgendaId.get(id);
    if (!sub?.priceIncreased || !(sub.priorTypicalFils > 0) || !(sub.lastAmountFils > sub.priorTypicalFils)) return undefined;
    return `${w.wasPrice(formatAED(sub.priorTypicalFils))} · ${w.priceWentUp}`;
  }, [subByAgendaId, trackedPriceChanges, w, formatAED]);
  const renderAgendaMeta = useCallback((item: PaymentAgendaItem) => {
    const change = agendaPriceChange(item);
    if (!change) return null;
    return (
      <PriceUpNote color={theme.warning} background={theme.goldSoft} testID={`bills-price-up-nudge-${item.id}`}>
        <ThemedText type="smallBold" style={[styles.priceUpText, { color: theme.warning }]} testID={`bills-price-up-${item.id}`}>
          {change}
        </ThemedText>
      </PriceUpNote>
    );
  }, [agendaPriceChange, theme.warning, theme.goldSoft]);

  // A known service that has gone quiet: "Likely stopped", and the one
  // action that says so for certain.
  const renderStoppedRow = (sub: Subscription, i: number) => (
    <View key={subscriptionKey(sub)} testID={`bills-stopped-${subscriptionKey(sub)}`}
      style={[styles.row, largeText && styles.rowLarge,
        i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: band.rule }]}>
      <Pressable accessibilityRole="button"
        accessibilityLabel={`${subscriptionLabel(sub)}. ${w.likelyStopped}. ${w.lastChargedOn(shortDate(sub.lastChargedISO))}`}
        onPress={() => openRecurringDetail(sub)}
        style={({ pressed }) => [styles.recurringIdentity, largeText && styles.rowIdentityLarge, pressed && { opacity: 0.7 }]}>
        <MerchantAvatar title={sub.title} category={sub.category} lookup={subscriptionLogoScope(sub)} size={40} />
        <View style={styles.rowInfo}>
          <ThemedText type="smallBold" numberOfLines={largeText ? undefined : 1}>{subscriptionLabel(sub)}</ThemedText>
          <ThemedText type="meta" themeColor="textSecondary">
            {`${w.likelyStopped} · ${w.lastChargedOn(shortDate(sub.lastChargedISO))}`}
          </ThemedText>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`${w.markCancelled}: ${subscriptionLabel(sub)}`}
        testID={`bills-mark-cancelled-${subscriptionKey(sub)}`}
        onPress={() => onMarkCancelled(sub)} hitSlop={4}
        style={({ pressed }) => [styles.pill, { borderColor: band.rule,
          backgroundColor: band.card, opacity: pressed ? 0.75 : 1 }]}>
        <ThemedText type="smallBold">{w.markCancelled}</ThemedText>
      </Pressable>
    </View>
  );

  const renderRecurringRow = (sub: Subscription, i: number) => (
    <RecurringRow
      key={subscriptionKey(sub)}
      sub={sub}
      index={i}
      now={now}
      tracked={isTracked(sub)}
      largeText={largeText}
      language={language}
      enter={enter}
      onOpen={openRecurringDetail}
      onLongPress={onDismissSub}
    />
  );

  return (
    <>
      <BandScaffold
        band="bills"
        tabbed
        testID="bills-screen"
        nav={billsNav}
        refreshControl={<CaptureRefreshControl />}
        contentStyle={largeText ? styles.headerLarge : undefined}
        scrollProps={{ showsVerticalScrollIndicator: false }}
        bandContent={(
          <View style={styles.bandBody}>
            <BillsSegmentControl segment={agendaView} onChange={setAgendaView} palette={band} />
            {recurrencePending && !showKnown && <View testID="bills-summary-pending"
              accessibilityLiveRegion="polite" accessibilityState={{ busy: true }} style={styles.pendingSummary}>
              <ThemedText type="small" style={{ color: band.onBandSecondary }}>{summary.label}</ThemedText>
              <View style={[styles.amountPlaceholder, { backgroundColor: band.onBand }]} />
              <View style={styles.pendingStatus}>
                <ActivityIndicator color={band.onBand} />
                <ThemedText type="smallBold" style={{ color: band.onBand, flexShrink: 1 }}>{t('billsCheckingRecurring')}</ThemedText>
              </View>
            </View>}
            {(canShowSummary || showKnown) && <BandFigure
              testID={showKnown ? 'bills-known-summary' : 'bills-summary'}
              label={showKnown ? (agendaView === 'upcoming' ? agendaWords.knownUpcoming : agendaWords.knownOpen) : summary.label}
              fils={summary.totalFils}
              decimals
              qualifier={summaryQualifier}
              palette={band} />}
            {scanNeeded && checkFailed && <View style={styles.pendingStatus} accessibilityLiveRegion="polite">
              <ThemedText type="small" style={{ color: band.onBand, flexShrink: 1 }}>
                {hasRecurringResult ? agendaWords.refreshFailed : agendaWords.checkFailed}
              </ThemedText>
              <Pressable accessibilityRole="button" testID="bills-retry"
                style={({ pressed }) => [styles.noticeAction, pressed && { opacity: 0.7 }]}
                onPress={() => { tapped(); setRetryCount(count => count + 1); }}>
                <ThemedText type="smallBold" style={{ color: band.onBand }}>{agendaWords.retry}</ThemedText>
              </Pressable>
            </View>}
            {(refreshing || (showKnown && recurrencePending)) && <ThemedText
              testID={showKnown ? 'bills-summary-pending' : 'bills-refreshing'} type="meta" accessibilityLiveRegion="polite"
              accessibilityState={{ busy: true }}
              style={{ color: band.onBandSecondary }}>{t('billsCheckingRecurring')}</ThemedText>}
            {agendaView === 'upcoming' && canShowSummary && <BillsTimeline items={windowed} todayISO={todayISO} palette={band} />}
          </View>
        )}>
        {/* Only while it is still cancelled: Still paying, or a new charge, ends it. */}
        {cancelNotice && cancelled?.[cancelNotice.key] && (
          <View accessibilityLiveRegion="polite" testID="bills-cancel-notice"
            style={[styles.notice, { borderColor: band.rule, backgroundColor: band.card }]}>
            <ThemedText type="small" style={styles.rowInfo}>{w.markedCancelled(cancelNotice.label)}</ThemedText>
            <Pressable accessibilityRole="button" accessibilityLabel={`${w.undo}: ${cancelNotice.label}`}
              onPress={() => undoCancelled(cancelNotice.key)}
              style={({ pressed }) => [styles.noticeAction, pressed && { opacity: 0.7 }]}>
              <ThemedText type="smallBold" style={{ color: band.tint }}>{w.undo}</ThemedText>
            </Pressable>
          </View>
        )}
        {recurrencePending && visibleAgendaItems.length === 0 && <View testID="bills-list-pending"
          accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {[0, 1, 2].map(index => <View key={index} style={styles.row}>
            <View style={[styles.placeholderIcon, { backgroundColor: theme.backgroundSelected }]} />
            <View style={styles.rowInfo}>
              <View style={[styles.placeholderTitle, { backgroundColor: theme.backgroundSelected }]} />
              <View style={[styles.placeholderDate, { backgroundColor: theme.backgroundSelected }]} />
            </View>
          </View>)}
        </View>}
        {agendaView === 'upcoming' ? <>
          {(subscriptionItems.length > 0 || stopped.length > 0) && <View style={styles.block} testID="bills-subscriptions">
            <View style={styles.blockHeader} accessible accessibilityRole="header"
              accessibilityLabel={w.subscriptionsTotalA11y(say.formatAED(monthlySubscriptionsFils))}>
              <ThemedText type="heading" style={styles.blockTitle}>{w.subscriptions}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {w.perMonth(formatAED(monthlySubscriptionsFils))}
              </ThemedText>
            </View>
            {subscriptionItems.length > 0 && <PaymentAgenda
              items={subscriptionItems}
              accounts={state.accounts}
              includePaid={false}
              showNote={billAndCardItems.length === 0}
              upcomingFrom={todayISO}
              renderMeta={renderAgendaMeta}
              spokenMeta={agendaPriceChange}
              onOpen={onOpenAgendaItem} />}
            {stopped.slice(0, stoppedLimit).map(renderStoppedRow)}
            {stopped.length > stoppedLimit && <EButton
              palette={band}
              variant="quiet"
              label={tf('showMoreRecurring', { count: stopped.length - stoppedLimit })}
              onPress={() => setStoppedLimit((limit) => limit + RECURRING_PAGE_SIZE)} />}
          </View>}
          {(billAndCardItems.length > 0 || (!needsAnalysis && subscriptionItems.length === 0)) && <View style={styles.block} testID="bills-and-cards">
            {billAndCardItems.length > 0 && <ThemedText type="heading" accessibilityRole="header" style={styles.blockTitle}>{w.billsAndCards}</ThemedText>}
            <PaymentAgenda
              items={billAndCardItems}
              accounts={state.accounts}
              includePaid={false}
              upcomingFrom={todayISO}
              onAdd={openAdder}
              renderMeta={renderAgendaMeta}
              spokenMeta={agendaPriceChange}
              onOpen={onOpenAgendaItem} />
          </View>}
        </> : <>
          <BillsGroupFilter value={groupFilter} onChange={setGroupFilter} palette={band} />
          {(!needsAnalysis || visibleAgendaItems.length > 0) && <PaymentAgenda
            items={visibleAgendaItems}
            accounts={state.accounts}
            includePaid={includePaidAgenda}
            group={selectedAgendaGroup}
            onAdd={!selectedAgendaGroup ? openAdder : undefined}
            renderMeta={renderAgendaMeta}
            spokenMeta={agendaPriceChange}
            onOpen={onOpenAgendaItem} />}
          {groupFilter === 'everything' && otherRepeats.length > 0 && <View style={[styles.referenceGroup, { borderColor: band.rule, backgroundColor: band.card }]}>
            <ThemedText type="heading" accessibilityRole="header">{words.unscheduled}</ThemedText>
            {otherRepeats.slice(0, otherLimit).map(renderRecurringRow)}
            {otherRepeats.length > otherLimit && <EButton
              palette={band}
              variant="quiet"
              label={tf('showMoreRecurring', { count: otherRepeats.length - otherLimit })}
              onPress={() => setOtherLimit((limit) => limit + RECURRING_PAGE_SIZE)} />}
          </View>}
          {(groupFilter === 'everything' || groupFilter === 'subscriptions') && stopped.length > 0 && <>
            <EButton palette={band} variant="quiet" label={showStopped ? words.fewer : words.more}
              onPress={() => setShowStopped(!showStopped)} />
            {showStopped && <View style={[styles.referenceGroup, { borderColor: band.rule, backgroundColor: band.card }]}>
              <ThemedText type="heading" accessibilityRole="header">{words.stopped}</ThemedText>
              {stopped.slice(0, stoppedLimit).map(renderRecurringRow)}
              {stopped.length > stoppedLimit && <EButton
                palette={band}
                variant="quiet"
                label={tf('showMoreRecurring', { count: stopped.length - stoppedLimit })}
                onPress={() => setStoppedLimit((limit) => limit + RECURRING_PAGE_SIZE)} />}
            </View>}
          </>}
          {(groupFilter === 'everything' || groupFilter === 'subscriptions') && cancelledList.length > 0 &&
            <View style={[styles.referenceGroup, { borderColor: band.rule, backgroundColor: band.card }]} testID="bills-cancelled">
              <ThemedText type="heading" accessibilityRole="header">{w.cancelledByYou}</ThemedText>
              {cancelledList.map((sub, i) => {
                const on = subscriptionCancellationDate(sub, cancelled);
                return (
                  <View key={subscriptionKey(sub)} style={[styles.row, largeText && styles.rowLarge,
                    i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: band.rule }]}>
                    <Pressable accessibilityRole="button" accessibilityLabel={`${subscriptionLabel(sub)}. ${w.cancelledByYou}`}
                      onPress={() => openRecurringDetail(sub)}
                      style={({ pressed }) => [styles.recurringIdentity, largeText && styles.rowIdentityLarge, pressed && { opacity: 0.7 }]}>
                      <MerchantAvatar title={sub.title} category={sub.category} lookup={subscriptionLogoScope(sub)} size={32} />
                      <View style={styles.rowInfo}>
                        <ThemedText type="smallBold" numberOfLines={largeText ? undefined : 1}>{subscriptionLabel(sub)}</ThemedText>
                        {on && <ThemedText type="meta" themeColor="textSecondary">{w.cancelledOn(shortDate(on))}</ThemedText>}
                      </View>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={w.stillPayingA11y(subscriptionLabel(sub))}
                      testID={`bills-still-paying-${subscriptionKey(sub)}`}
                      onPress={() => undoCancelled(subscriptionKey(sub))} hitSlop={4}
                      style={({ pressed }) => [styles.pill, { borderColor: band.rule,
                        backgroundColor: band.sheet, opacity: pressed ? 0.75 : 1 }]}>
                      <ThemedText type="smallBold">{w.stillPaying}</ThemedText>
                    </Pressable>
                  </View>
                );
              })}
            </View>}
        </>}
      </BandScaffold>

      {/* One detail sheet for recurring charges and reminders alike (also
          Home's). Bills hands it the actions that commit through the
          confirmations this screen draws. */}
      {detail && (
        <BillDetailSheet
          subscription={detail}
          onClose={() => setDetail(null)}
          footer={(
            <View style={styles.detailActions}>
              {!isTracked(detail) &&
                detail.status !== 'stopped' &&
                !isCancelledByUser(detail, cancelled) &&
                remindable(detail) && (
                  <EButton
                    palette={band}
                    testID="bill-detail-remind"
                    label={t('remindMe')}
                    style={styles.detailPrimary}
                    onPress={() => {
                      addBill(billFromSubscription(detail));
                      setDetail(null);
                    }}
                  />
                )}
              <Button
                variant="ghost"
                labelColor={theme.expense}
                label={t('notASubscription')}
                style={styles.detailQuiet}
                onPress={() => {
                  const sub = detail;
                  setDetail(null);
                  onDismissSub(sub);
                }}
              />
            </View>
          )}
        />
      )}

      {/* Manual reminder detail */}
      {selectedReminder && (
        <BillDetailSheet
          bill={selectedReminder}
          onClose={() => setSelectedBill(null)}
          footer={(
            <View style={styles.detailActions}>
              {selectedReminder.status !== 'paid' && (
                <EButton
                  palette={band}
                  testID="bill-detail-mark-paid"
                  label={t('markPaid')}
                  style={styles.detailPrimary}
                  onPress={() => {
                    const reminder = selectedReminder;
                    setSelectedBill(null);
                    onPay(reminder.bill.id, reminder.dueISO);
                  }}
                />
              )}
              <Button
                variant="ghost"
                labelColor={theme.expense}
                label={t('delete')}
                style={styles.detailQuiet}
                onPress={() => {
                  const reminder = selectedReminder;
                  setSelectedBill(null);
                  onLongPressBill(reminder.bill.id, reminder.bill.title);
                }}
              />
            </View>
          )}
        />
      )}

      {/* Add reminder sheet */}
      <BottomSheet
        visible={adderVisible}
        onClose={() => setAdderVisible(false)}
        title={t('newReminder')}
        footer={(
          <Button
            label={t('saveReminder')}
            disabled={!draftValid}
            onPress={saveBill}
          />
        )}>
        <TextField
          label={t('reminderNamePlaceholder')}
          accessibilityLabel={t('reminderNamePlaceholder')}
          value={title}
          onChangeText={setTitle}
          placeholder={t('reminderNamePlaceholder')}
        />

        {!state.ledgerMoney && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('chooseLedgerCurrency')}
            onPress={() => setCurrencySheetVisible(true)}
            style={[styles.currencyChoice, { borderColor: theme.controlBorder, backgroundColor: theme.backgroundElement }]}>
            <View style={styles.currencyChoiceCopy}>
              <ThemedText type="smallBold">{t('chooseLedgerCurrency')}</ThemedText>
              <ThemedText type="meta" themeColor="textTertiary">{t('ledgerCurrencyRequiredHint')}</ThemedText>
            </View>
            <Icon name="chevron-right" size={16} color={theme.textSecondary} />
          </Pressable>
        )}

        <View style={[styles.inputRow, largeText && styles.inputRowLarge]}>
          <View style={styles.fieldColumn}>
            <TextField
              numeric
              label={t('amount')}
              value={amountText}
              onChangeText={setAmountText}
              placeholder={t('amount')}
              leading={(
                <ThemedText type="smallBold" themeColor="textSecondary">
                  {state.ledgerMoney?.currency ?? '—'}
                </ThemedText>
              )}
            />
          </View>
          <View style={[styles.fieldColumn, styles.dayField]}>
            <TextField
              numeric
              label={t('day')}
              value={dueDayText}
              onChangeText={setDueDayText}
              placeholder="1-31"
            />
          </View>
        </View>

        <CategoryChips createType="expense"
          categories={expenseCategories}
          selected={category}
          onToggle={setCategory}
        />
      </BottomSheet>
      {/* The card's own sheet records payments (Record a payment); Bills does
          not file one from here. */}
      <CardDetailSheet
        account={cardDetail}
        onClose={closeCardDetail}
      />
      <LedgerCurrencySheet
        visible={currencySheetVisible}
        value={state.ledgerMoney?.currency ?? null}
        onClose={() => setCurrencySheetVisible(false)}
        onSelect={setLedgerMoney}
      />
      {paidStamp && <PaidStamp key={paidStamp.id} title={paidStamp.title} palette={band} onDone={() => setPaidStamp(null)} />}
      {/* Mounted only while there is something to confirm, so the entry
          animation runs on every open rather than once per screen. */}
      {confirmation && (
        <ConfirmSheet
          visible
          onClose={() => setConfirmation(null)}
          question={confirmation.question}
          body={confirmation.body}
          confirmLabel={confirmation.confirmLabel}
          destructive={confirmation.destructive}
          onConfirm={confirmation.onConfirm}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  pendingSummary: { minHeight: 94, justifyContent: 'center', gap: 12 },
  pendingStatus: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  amountPlaceholder: { width: '55%', maxWidth: 232, height: 38, borderRadius: 10, opacity: 0.14 },
  placeholderIcon: { width: 40, height: 40, borderRadius: 20 },
  placeholderTitle: { width: '68%', height: 14, borderRadius: 7 },
  placeholderDate: { width: '37%', height: 10, borderRadius: 5, marginTop: 6 },
  bandBody: { gap: Spacing.three },
  referenceGroup: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 22, padding: 14, gap: 6 },
  headerLarge: { alignItems: 'stretch' },
  block: { gap: Spacing.one },
  blockHeader: {
    minHeight: 44, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between',
    gap: Spacing.one, paddingTop: Spacing.one, paddingBottom: Spacing.one,
  },
  blockTitle: { flexShrink: 1 },
  notice: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.three,
    paddingHorizontal: Spacing.three, paddingVertical: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.sheet, marginBottom: Spacing.two,
  },
  noticeAction: { minHeight: 44, minWidth: 80, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.two, flexShrink: 0 },
  // 36pt plus the 4pt hit slop each side keeps the 44pt target.
  pill: {
    minHeight: 36, justifyContent: 'center', paddingHorizontal: 14,
    borderRadius: Radius.full, borderWidth: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 11,
  },
  rowLarge: { flexDirection: 'column', alignItems: 'stretch', gap: Spacing.two },
  recurringIdentity: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowIdentityLarge: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', width: '100%' },
  rowFigureLarge: { maxWidth: '100%', marginStart: 0, alignSelf: 'flex-end', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: Spacing.two },
  rowInfo: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  rowTitle: {
    flexShrink: 1,
  },
  rowRight: {
    alignItems: 'flex-end',
    gap: 2,
    marginStart: Spacing.two,
    // Never let the Remind me pill claim more than a third of the row.
    maxWidth: '38%',
  },
  // Last debit plus an explicit estimate/observed label; never a monthly equivalent.
  recurringAmount: {
    flexShrink: 0,
    alignItems: 'flex-end',
  },
  // Wraps inside the meta line at large text rather than running past it.
  priceUp: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 7 },
  priceUpText: { flexShrink: 1 },
  // Over the screen, never in the way of a touch.
  stampLayer: { ...StyleSheet.absoluteFillObject, pointerEvents: 'none', alignItems: 'center', justifyContent: 'center', padding: Spacing.four },
  stamp: {
    maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: Spacing.two,
    paddingVertical: Spacing.two, paddingStart: Spacing.two, paddingEnd: Spacing.four,
    borderRadius: Radius.full, borderWidth: 2,
  },
  stampCheck: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  stampText: { flexShrink: 1, gap: 0 },
  inputRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  currencyChoice: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  currencyChoiceCopy: { flex: 1, minWidth: 0, gap: 2 },
  inputRowLarge: { flexDirection: 'column' },
  fieldColumn: { flex: 1 },
  dayField: { flex: 0.6 },
  // One primary E button, then the quiet destructive choice under it.
  // One row: the primary at the end, the way out at the start. When they
  // cannot share a line the primary's line comes first, each label whole.
  detailActions: { flexDirection: 'row-reverse', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  detailQuiet: { flexGrow: 1, flexShrink: 1, maxWidth: '100%', paddingHorizontal: Spacing.three },
  detailPrimary: { flexGrow: 2, flexShrink: 1, flexBasis: 'auto', alignSelf: 'auto', maxWidth: '100%' },
});

// iOS: NativeTabs mounts every tab at launch and never freezes them; see ios-tab-gate.tsx.
export default withIosTabGate(BillsScreen);
