import { useCategoryCatalog } from '@/hooks/use-category-catalog';
import { useLocalSearchParams } from 'expo-router';
import { useRouter } from '@/hooks/use-app-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  findNodeHandle,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { BandTextField } from '@/components/add-band-field';
import { BAND_GUTTER, BandScaffold } from '@/components/ui/band-scaffold';
import { BandChip } from '@/components/ui/band/band-chip';
import { BandSegmented } from '@/components/ui/band/band-segmented';
import { EButton } from '@/components/ui/band/e-button';
import { Icon } from '@/components/ui/icon';
import { AmountKeypad, KeypadAmountDisplay } from '@/components/ui/amount-keypad';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { CategoryChips } from '@/components/ui/category-chips';
import { CoinToken } from '@/components/ui/coins/coin-token';
import { nativeDriver, useAnimatedNumber } from '@/components/ui/coins/coin-motion';
import { ChoiceSheet } from '@/components/ui/choice-sheet';
import { ConfirmSheet } from '@/components/ui/confirm-sheet';
import { LedgerCurrencySheet, suggestedLedgerCurrency } from '@/components/ledger-currency-sheet';
import { ScreenScaffold } from '@/components/ui/screen-scaffold';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { Fonts, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useTheme } from '@/hooks/use-theme';
import { applyKeypadKey, keypadDisplay, keypadMinorUnits, keypadTextFromMinor, type KeypadKey } from '@/lib/amount-keypad';
import { categorySupportsType } from '@/lib/categories';
import { parseAmountToFils, parseAmountWithMoneySpec, shortDate, toISODate } from '@/lib/format';
import { committed, tapped } from '@/lib/haptics';
import { t as tUi, tf as tfUi } from '@/lib/i18n';
import { accountDisplayName } from '@/lib/ledger';
import { useStore } from '@/lib/store';
import { sharesAlertFormats, mayOfferConfirmedShape } from '@/lib/shared-alert-format-share';
import { submitShapeAnonymously } from '@/lib/shared-alert-format-submit';
import { cachedReferenceQuote, convertWithReferenceQuote, loadReferenceQuote, quoteFitsDay } from '@/lib/fx-rates';
import { displayNumberConventions, formatMinorUnits, formatMinorUnitsForInput, ledgerMoneySpec } from '@/lib/ledger-money';
import { motionAndroidCopy } from '@/lib/motion-android-copy';
import { categoryAdvisor } from '@/lib/on-device-category';
import { everydayBandCopy } from '@/lib/everyday-band-copy';
import { accountMatchesInstrument, matchReviewAccount, reviewInstrumentFor } from '@/lib/review-account';
import { reviewTemplateRuleFor, type PromoteReviewAlertInput } from '@/lib/review-promotion';
import { applePayReviewAccountDefault } from '@/lib/apple-pay-card-links';
import { isUniversalReviewAlert, type ReviewAlert, type ReviewEntry, type UniversalReviewAlert } from '@/lib/alert-review-tray';
import { reviewAlertCopy } from '@/lib/review-alert-copy';
import { transferActivityCopy } from '@/lib/transfer-activity-copy';
import { UniversalReviewFields, UniversalReviewFacts, isOrdinaryUniversalPosting, reviewMoneyChoices } from '@/components/universal-review-fields';
import type { UniversalInstrument, UniversalMoney } from '@/lib/universal-types';
import { suggestUniversalCategory } from '@/lib/universal-categorization';
import type { CategoryId, TransactionType } from '@/lib/types';

type WebGroupAriaProps = {
  'aria-labelledby': string;
  'aria-describedby'?: string;
  'aria-invalid': boolean;
};


/**
 * How long typing must pause before the category advisor is asked about the
 * merchant. The advisor answers from rules first and only then may consult
 * the on-device model; either way it runs once per pause, never per key.
 */
const SUGGESTION_DEBOUNCE_MS = 600;

/** A single scrolling chip row that never steals a tap from an open keyboard. */
const CHIP_SCROLL = {
  horizontal: true,
  showsHorizontalScrollIndicator: false,
  keyboardShouldPersistTaps: 'handled',
} as const;

/** Quick dates offered on a manual entry, in days before today. */
const DATE_OFFSETS = ['0', '1', '2', '3'] as const;
/** The saved-expense coin: its size and how long it takes to fall into Save and fade. */
const SAVE_COIN = 16;
const SAVE_COIN_MS = 360;

const isApplePaySource = (item: ReviewEntry): boolean =>
  item.channel === 'push' && /^apple_pay_review_source_[a-f0-9]{32}$/.test(item.sourceKey);

function validReviewDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function reviewMajorAmount(item: ReviewAlert): string {
  const { minorUnits, exponent } = item.amount;
  if (exponent === 0) return minorUnits;
  const padded = minorUnits.padStart(exponent + 1, '0');
  const split = padded.length - exponent;
  return `${padded.slice(0, split)}.${padded.slice(split)}`;
}

function defaultReviewTitle(item: ReviewAlert): string {
  if (item.family === 'cash-withdrawal') return 'ATM withdrawal';
  if (item.family === 'refund') return 'Refund';
  if (item.family === 'fee') return 'Bank fee';
  if (item.family === 'utility') return 'Bill payment';
  if (item.family === 'transfer') {
    return item.direction === 'credit' ? 'Incoming transfer' : 'Outgoing transfer';
  }
  if (item.family === 'recurring-payment') return 'Card payment';
  return 'Card payment';
}

export default function AddTransactionScreen() {
  const { categoryLabel, getCategory, expenseCategories, incomeCategories } = useCategoryCatalog();
  const theme = useTheme();
  const { width, height, fontScale } = useWindowDimensions();
  // Design language E: adding is a capture flow and wears the green band.
  const band = useBand('flow');
  const router = useRouter();
  const toast = useToast();
  const params = useLocalSearchParams<{ reviewId?: string | string[] }>();
  const reviewId = Array.isArray(params.reviewId) ? params.reviewId[0] : params.reviewId;
  const { state, getStateSnapshot, getStateGeneration, addTransaction, setLedgerMoney, promoteReviewAlert, dismissReviewAlert, setShareAlertFormats, teachPossibleTransaction } = useStore();
  const reviewItem = reviewId
    ? state.reviewTray.pending.find((item) => item.id === reviewId) ?? null
    : null;
  const genericItem = reviewItem && isUniversalReviewAlert(reviewItem) ? reviewItem : null;
  const applePayItem = genericItem && isApplePaySource(genericItem);
  const registeredItem = reviewItem && !isUniversalReviewAlert(reviewItem) ? reviewItem : null;
  const event = genericItem?.event;
  const rememberedReview = reviewItem ? reviewTemplateRuleFor(state, reviewItem) : null;
  const reviewBinding = useRef(reviewItem ? { sourceKey: reviewItem.sourceKey, observedAt: reviewItem.observedAt } : null);
  const reviewDirection = event?.direction ?? registeredItem?.direction;
  const reviewFamily = event?.family ?? registeredItem?.family;
  const reviewInstrument = reviewItem ? reviewInstrumentFor(reviewItem) : null;
  const ordinaryPosting = !event || isOrdinaryUniversalPosting(event);


  const reviewType: TransactionType = rememberedReview?.type ??
    (reviewDirection === 'credit' ? 'income' : 'expense');
  const categorySuggestion = event ? suggestUniversalCategory(event, { overrides: state.merchantOverrides }) : null;
  const reviewCategory: CategoryId | null = categorySuggestion && !categorySuggestion.needsReview
    ? categorySuggestion.category : reviewFamily === 'utility'
      ? 'utilities'
      : reviewFamily === 'cash-withdrawal'
        ? 'cash-withdrawal'
        : null;
  const universalFallbackTitle = event ? tUi(event.family === 'purchase' || event.family === 'recurring-payment'
    ? 'genericCardPayment'
    : event.family === 'transfer' ? 'reviewAlertPossibleTransfer'
      : event.family === 'cash-withdrawal' ? 'reviewAlertPossibleCash'
        : event.family === 'refund' ? 'reviewAlertPossibleRefund'
          : event.family === 'fee' ? 'reviewAlertPossibleFee'
            : event.family === 'utility' ? 'reviewAlertPossibleUtility'
              : 'newTransaction') : '';
  const explicitMerchantTitle = event?.merchant.evidence === 'explicit'
    ? event.merchant.value?.trim() ?? ''
    : '';
  const reviewTitle = rememberedReview?.title?.trim() || (event
    ? explicitMerchantTitle || universalFallbackTitle
    : registeredItem ? defaultReviewTitle(registeredItem) : '');
  const matchedAccount = reviewItem ? matchReviewAccount(state.accounts, reviewItem, reviewInstrument) : null;

  const [type, setType] = useState<TransactionType>(reviewType);
  const [directionConfirmed, setDirectionConfirmed] = useState(!event || event.direction === 'debit' || event.direction === 'credit');
  const [selectedMoney, setSelectedMoney] = useState<UniversalMoney | null>(() => {
    if (!event) return null;
    if (event.amount.evidence === 'explicit' && event.amount.value) return event.amount.value;
    const choices = reviewMoneyChoices(event);
    return choices.length === 1 ? choices[0] : null;
  });
  const [selectedInstrument, setSelectedInstrument] = useState<UniversalInstrument | null>(reviewInstrument ?? null);
  const [amountText, setAmountText] = useState('');
  /** Currency on the receipt for a manual entry; null = the ledger's own. */
  const [spendCurrency, setSpendCurrency] = useState<string | null>(null);
  const [spendSheetVisible, setSpendSheetVisible] = useState(false);
  const [currencySheetVisible, setCurrencySheetVisible] = useState(false);
  const suggestedCurrency = useMemo(suggestedLedgerCurrency, []);
  const [category, setCategory] = useState<CategoryId | null>(
    rememberedReview ? rememberedReview.category as CategoryId : reviewItem
      // A new entry starts with no category: a preselected Groceries was
      // saved as Groceries whenever nobody changed it.
      ? reviewCategory && categorySupportsType(reviewCategory, reviewType) ? reviewCategory : 'other' : null,
  );
  // A captured Apple Pay purchase with no other default starts on the account
  // where the bank's alert for it already sits, or else on its card's linked
  // account (applePayReviewAccountDefault). Only a starting choice, computed
  // once: the picker stays visible, and confirming still asks "Already
  // recorded?" when that alert is there.
  const [accountId, setAccountId] = useState(() =>
    reviewItem ? (rememberedReview?.accountId ?? matchedAccount?.id ?? '') ||
      (applePayItem ? applePayReviewAccountDefault(state, genericItem) ?? '' : '')
      : state.accounts[0]?.id ?? '',
  );
  const [title, setTitle] = useState(reviewTitle);
  const [dayOffset, setDayOffset] = useState(0);
  const observedReviewDate = reviewItem ? toISODate(new Date(reviewItem.observedAt)) : '';
  const explicitReviewDate = event?.transactionDate.evidence === 'explicit'
    ? event.transactionDate.value
    : null;
  const [reviewDate, setReviewDate] = useState(
    explicitReviewDate && validReviewDate(explicitReviewDate) ? explicitReviewDate : observedReviewDate,
  );
  const [betweenOwnAccounts, setBetweenOwnAccounts] = useState(
    rememberedReview?.betweenOwnAccounts ?? false,
  );
  const reviewDirectionKnown = reviewDirection === 'credit' || reviewDirection === 'debit';
  const [saving, setSaving] = useState(false);
  const [showValidation, setShowValidation] = useState(false);
  const [accountPickerOpen, setAccountPickerOpen] = useState(false);
  const [accountSearch, setAccountSearch] = useState('');
  const amountRef = useRef<TextInput>(null);
  const categoryRef = useRef<View>(null);
  const accountRef = useRef<View>(null);
  const reviewDateRef = useRef<TextInput>(null);
  const [confirmingInformationDismiss, setConfirmingInformationDismiss] = useState(false);
  const [informationItem] = useState<UniversalReviewAlert | null>(() => genericItem && !ordinaryPosting ? genericItem : null);
  const [informationDismissFailed, setInformationDismissFailed] = useState(false);
  const [duplicateReview, setDuplicateReview] = useState<{
    item: ReviewEntry; generation: number; input: PromoteReviewAlertInput;
  } | null>(null);
  const [duplicateDismissFailed, setDuplicateDismissFailed] = useState(false);
  const [confirmingSeparate, setConfirmingSeparate] = useState(false);
  const [separateFailed, setSeparateFailed] = useState(false);
  const separateAttempted = useRef(false);
  const separateInFlight = useRef(false);
  const duplicateDismissAttempted = useRef(false);
  const duplicateDismissInFlight = useRef(false);
  const informationDismissInFlight = useRef(false);
  const informationDismissActive = useRef(true);
  const informationDismissAttempted = useRef(false);
  const informationGeneration = useRef(getStateGeneration());
  const informationRouteId = useRef(reviewId);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  // Manual entries type their amount on an in-app keypad. The system keyboard
  // stays one tap away ("Type the amount") and is where a screen reader user
  // starts, because TalkBack and VoiceOver already drive it well.
  const [typingAmount, setTypingAmount] = useState(false);
  const [keypadText, setKeypadText] = useState('');
  const [keyFade, setKeyFade] = useState(0);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [advisedCategory, setAdvisedCategory] = useState<CategoryId | null>(null);
  const reducedMotion = useReducedMotion();
  // A saved expense drops a coin into the Save button as the sheet closes (SaveCoin).
  // 1 is "landed": the coin is hidden until a save succeeds.
  const coinDrop = useAnimatedNumber(1);
  const coinRun = useRef<Animated.CompositeAnimation | null>(null);
  useEffect(() => () => coinRun.current?.stop(), []);
  const manualEntry = !reviewItem;
  informationRouteId.current = reviewId;
  useEffect(() => {
    informationDismissActive.current = true;
    return () => { informationDismissActive.current = false; };
  }, []);
  useEffect(() => {
    // Decided once, when the form opens; after that the mode is the user's.
    if (!manualEntry || typeof AccessibilityInfo.isScreenReaderEnabled !== 'function') return;
    let current = true;
    AccessibilityInfo.isScreenReaderEnabled()
      .then((on) => { if (current && on) setTypingAmount(true); })
      .catch(() => {});
    return () => { current = false; };
  }, [manualEntry]);

  const categories = type === 'expense' ? expenseCategories : incomeCategories;
  const manualMoneySpec = state.ledgerMoney;
  // Foreign spending is entered in the receipt's currency and converted on
  // save with a dated reference rate; the original stays on the row.
  const foreignSpec = !reviewItem && manualMoneySpec && spendCurrency &&
    spendCurrency !== manualMoneySpec.currency ? ledgerMoneySpec(spendCurrency) : null;
  const entrySpec = foreignSpec ?? manualMoneySpec ?? null;
  // The keypad's canonical string converts through its own exact helper; only
  // text typed on the system keyboard goes through the locale-aware parser.
  const amountFils = reviewItem
    ? parseAmountToFils(amountText)
    : !typingAmount ? (entrySpec ? keypadMinorUnits(keypadText, entrySpec.exponent) : null)
      : foreignSpec ? parseAmountWithMoneySpec(amountText, foreignSpec)
        : manualMoneySpec ? parseAmountWithMoneySpec(amountText, manualMoneySpec) : null;
  const reviewRouteInvalid = !!reviewId && (!reviewItem || reviewItem.expiresAt <= Date.now());
  const sourceChanged = !!genericItem && (reviewBinding.current?.sourceKey !== genericItem.sourceKey ||
    reviewBinding.current?.observedAt !== genericItem.observedAt);
  // A foreign amount is converted at promotion; only the same currency at a
  // different exponent (unrepresentable) is still a mismatch.
  const moneyMatchesLedger = !selectedMoney || !state.ledgerMoney ||
    state.ledgerMoney.currency !== selectedMoney.currency ||
    state.ledgerMoney.exponent === selectedMoney.exponent;
  const selectedMoneyForeign = !!selectedMoney && !!state.ledgerMoney &&
    state.ledgerMoney.currency !== selectedMoney.currency;
  const registeredMoneyForeign = !!registeredItem && !!state.ledgerMoney &&
    state.ledgerMoney.currency !== registeredItem.amount.currency;
  const genericReady = !event || (ordinaryPosting && !sourceChanged && !!selectedMoney &&
    /^[1-9]\d*$/.test(selectedMoney.minorUnits) && moneyMatchesLedger && directionConfirmed &&
    title.trim().length > 0 && title.trim().length <= 80 &&
    (event.instrument.evidence !== 'ambiguous' || selectedInstrument !== null));
  const canSave = !saving && !!accountId && !!category && !reviewRouteInvalid && genericReady &&
    (!!reviewItem || !!manualMoneySpec) &&
    (reviewItem ? validReviewDate(reviewDate) : !!amountFils);
  const amountInvalid = showValidation && !reviewItem && !amountFils;
  const categoryInvalid = showValidation && !category;
  const accountInvalid = showValidation && !accountId;
  const categoryLabelId = 'add-transaction-category-label';
  const categoryErrorId = 'add-transaction-category-error';
  const accountLabelId = 'add-transaction-account-label';
  const accountErrorId = 'add-transaction-account-error';
  const categoryWebAriaProps: WebGroupAriaProps = {
    'aria-labelledby': categoryLabelId,
    'aria-describedby': categoryInvalid ? categoryErrorId : undefined,
    'aria-invalid': categoryInvalid,
  };
  const accountWebAriaProps: WebGroupAriaProps = {
    'aria-labelledby': accountLabelId,
    'aria-describedby': accountInvalid ? accountErrorId : undefined,
    'aria-invalid': accountInvalid,
  };

  const date = useMemo(() => {
    if (reviewItem) return reviewDate;
    const d = new Date();
    d.setDate(d.getDate() - dayOffset);
    return toISODate(d);
  }, [dayOffset, reviewDate, reviewItem]);

  const copy = motionAndroidCopy(state.language);
  const titleForAdvice = title.trim();
  const merchantOverrides = state.merchantOverrides;
  const adviceLanguage = state.language === 'ar' ? 'ar' : 'en';
  useEffect(() => {
    if (!manualEntry || type !== 'expense' || titleForAdvice.length < 2) {
      setAdvisedCategory(null);
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      categoryAdvisor.suggest({
        merchant: titleForAdvice, appLanguage: adviceLanguage, overrides: merchantOverrides,
        cancelled: () => !current,
      }).then((advice) => {
        if (current) setAdvisedCategory(advice.kind === 'none' ? null : advice.category);
      }).catch(() => { if (current) setAdvisedCategory(null); });
    }, SUGGESTION_DEBOUNCE_MS);
    return () => { current = false; clearTimeout(timer); };
  }, [adviceLanguage, manualEntry, merchantOverrides, titleForAdvice, type]);
  // Rank the last 90 days from this entry's opening ledger. Saving changes
  // frequency ranks while router.back() removes this screen; reordering the
  // same native ScrollView children in that batch can tear down Android Fabric.
  // A new entry gets the latest ledger; direction changes still rerank here.
  const suggestionHistory = useRef<typeof state.transactions | null>(null);
  if (suggestionHistory.current === null && state.hydrated) {
    suggestionHistory.current = state.transactions;
  }
  const transactions = suggestionHistory.current ?? state.transactions;
  const usualCategories = useMemo(() => {
    if (!manualEntry) return [] as CategoryId[];
    const since = new Date();
    since.setDate(since.getDate() - 90);
    const floor = toISODate(since);
    const counts = new Map<CategoryId, number>();
    for (const row of transactions) {
      if (row.type !== type || row.date < floor || row.category === 'other') continue;
      counts.set(row.category, (counts.get(row.category) ?? 0) + 1);
    }
    return [...counts.entries()]
      .filter(([id]) => categorySupportsType(id, type))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id]) => id);
  }, [manualEntry, transactions, type]);
  const suggestedCategories = [...new Set([
    ...(advisedCategory && categorySupportsType(advisedCategory, type) ? [advisedCategory] : []),
    ...usualCategories,
  ])].slice(0, 3);

  const pressKey = (key: KeypadKey) => {
    if (!entrySpec) return;
    const next = applyKeypadKey(keypadText, key, entrySpec.exponent);
    if (next === keypadText) return;
    setKeypadText(next);
    // Only an added character fades in; deleting one simply removes it.
    if (key !== 'backspace') setKeyFade((value) => value + 1);
  };
  const switchAmountMode = () => {
    tapped();
    if (typingAmount) {
      setKeypadText(entrySpec ? keypadTextFromMinor(amountFils, entrySpec.exponent) : '');
      setKeyFade(0);
      setTypingAmount(false);
      return;
    }
    setAmountText(entrySpec && amountFils ? formatMinorUnitsForInput(amountFils, entrySpec) : '');
    setTypingAmount(true);
  };
  const conventions = displayNumberConventions();
  const amountShown = entrySpec
    ? keypadDisplay(keypadText, (whole) => formatMinorUnits(Number(whole), { ...entrySpec, exponent: 0 }),
      conventions.decimal)
    : '0';
  const dateLabels = [tUi('today'), tUi('yesterday'), tUi('twoDaysAgo'), tUi('threeDaysAgo')];
  // A matched account can be changed directly from the review summary.
  const showAccountGroup = !reviewItem || !matchedAccount || event?.instrument.evidence === 'ambiguous' ||
    matchedAccount.id !== accountId;
  const reviewAccount = reviewItem ? state.accounts.find(account => account.id === accountId) : null;
  const accountFact = reviewAccount && !showAccountGroup ? (
    <Pressable testID="review-matched-account" accessibilityRole="button"
      accessibilityLabel={`${tUi('account')}: ${accountDisplayName(reviewAccount)}`}
      accessibilityHint={tUi('reviewAlertChooseAccount')}
      style={[styles.reviewFact, { minHeight: 44, flexDirection: 'row', alignItems: 'center' }]} onPress={() => setAccountPickerOpen(true)}>
      <View style={{ flex: 1 }}>
        <ThemedText type="meta" themeColor="textSecondary">{tUi('account')}</ThemedText>
        <ThemedText type="small">{accountDisplayName(reviewAccount)}</ThemedText>
      </View>
      <Icon name="chevron-down" size={16} color={theme.textSecondary} />
    </Pressable>
  ) : null;
  const accountChoices = reviewItem
    ? state.accounts.filter(account => !account.archived && accountMatchesInstrument(account, selectedInstrument))
    : state.accounts;
  /**
   * The account picker trigger: a chip in a manual entry's detail row, a full
   * labelled field in a review. Either opens the same searchable sheet; the
   * old inline list rendered every account as a 52pt row and ate the page
   * for people with 30-40 saved cards.
   */
  const accountGroup = (variant: 'chip' | 'field') => {
    const selected = state.accounts.find((a) => a.id === accountId) ?? null;
    const borderColor = accountInvalid ? theme.expense : selected ? selected.color : theme.controlBorder;
    const chip = variant === 'chip';
    // The chip is a hand-entered transaction's; only a review is an alert.
    const chooseAccount = chip ? copy.manualEntryChooseAccount : tUi('reviewAlertChooseAccount');
    return (
      <View
        ref={accountRef}
        collapsable={false}
        accessibilityLabel={tUi('account')}
        accessibilityLabelledBy={accountLabelId}
        accessibilityHint={chooseAccount}
        {...(Platform.OS === 'web' ? accountWebAriaProps : {})}
        style={chip ? styles.chipGroup : styles.fieldBlock}>
        <ThemedText type={chip ? 'meta' : 'small'} themeColor="textSecondary" nativeID={accountLabelId}>
          {tUi('account')}
        </ThemedText>
        {accountChoices.length > 0 ? (
          <Pressable
            testID="account-picker-trigger"
            accessibilityRole="button"
            accessibilityLabel={selected
              ? chip ? copy.accountChipSpoken(accountDisplayName(selected)) : `${tUi('account')}: ${accountDisplayName(selected)}`
              : chooseAccount}
            accessibilityHint={chooseAccount}
            onPress={() => setAccountPickerOpen(true)}
            style={({ pressed }) => [
              chip ? styles.chip : styles.accountTrigger,
              {
                borderColor,
                backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement,
              },
            ]}>
            {selected ? <>
              <View style={[styles.accountDot, { backgroundColor: selected.color }]} />
              {/* Never cut short: the chip row wraps, so a long account
                  name takes its own line (and wraps under Larger Text). */}
              <ThemedText type="small" style={chip ? styles.chipText : styles.accountTriggerName}>
                {accountDisplayName(selected)}
              </ThemedText>
            </> : <ThemedText type="small" themeColor="textSecondary" style={chip ? styles.chipText : styles.accountTriggerName}>
              {chip ? copy.accountChoose : chooseAccount}
            </ThemedText>}
            <Icon name="chevron-down" size={16} color={theme.textSecondary} />
          </Pressable>
        ) : null}
        {!chip && accountInvalid && (
          <ThemedText
            type="meta"
            themeColor="expense"
            nativeID={accountErrorId}
            accessibilityLiveRegion="polite"
            selectable>
            {tUi('reviewAlertChooseAccount')}
          </ThemedText>
        )}
        {!chip && accountChoices.length === 0 && (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/wallet', { preserveTabHistory: true })}
            style={styles.emptyAccountAction}>
            <ThemedText type="small" style={{ color: theme.primary }}>
              {tUi('reviewAlertCreateAccount')}
            </ThemedText>
          </Pressable>
        )}
      </View>
    );
  };

  const switchType = (t: TransactionType) => {
    setType(t);
    setDirectionConfirmed(true);
    const suggestion = event ? suggestUniversalCategory(event, { type: t, overrides: state.merchantOverrides }) : null;
    setCategory(reviewItem ? suggestion && !suggestion.needsReview ? suggestion.category : 'other'
      : t === 'expense' ? 'groceries' : 'salary');
  };

  /**
   * Called only after the ledger accepted the expense, just before the sheet
   * closes; it never waits or holds navigation. The drop runs on the native
   * driver while the sheet slides away. Nothing under Reduce Motion or a
   * screen reader, nothing for income.
   */
  const dropCoin = () => {
    if (type !== 'expense' || reducedMotion) return;
    coinRun.current?.stop();
    coinDrop.setValue(0);
    coinRun.current = Animated.timing(coinDrop, { toValue: 1, duration: SAVE_COIN_MS, useNativeDriver: nativeDriver });
    coinRun.current.start();
  };

  const save = async () => {
    if (!canSave || !accountId || !category) return;
    committed();
    if (reviewItem) {
      const saveGeneration = getStateGeneration();
      setSaving(true);
      const input: PromoteReviewAlertInput = {
        reviewId: reviewItem.id,
        type,
        title: title.trim() || reviewTitle,
        category,
        accountId,
        date: reviewDate,
        betweenOwnAccounts,
        ...(genericItem && selectedMoney && reviewBinding.current ? { universal: {
          confirmed: true as const, postingStatus: 'posted' as const, amount: selectedMoney,
          expectedSourceKey: reviewBinding.current.sourceKey,
          expectedObservedAt: reviewBinding.current.observedAt,
          ...(selectedInstrument ? { instrument: selectedInstrument } : {}),
        } } : {}),
      };
      // A Possible transaction's message, held for teaching only until the add settles.
      const possibleSource = genericItem?.possible ?? null;
      try {
        const outcome = await promoteReviewAlert(input);
        // "Teach once": the reading confirmed here teaches this sender's format.
        // Never blocks or fails the save; the payee is taught only when the
        // title is words of the message itself.
        if (outcome === 'added' && possibleSource && selectedMoney) {
          void teachPossibleTransaction({ source: possibleSource, observedAt: reviewItem.observedAt, amount: selectedMoney,
            direction: type === 'income' ? 'credit' : 'debit', merchant: title.trim() || null }).catch(() => false);
        }
        // Fire-and-forget: sharing never blocks or fails the save, and only a
        // reading confirmed unchanged is shared. Nothing is logged.
        if (outcome === 'added' && genericItem?.shareShape && selectedMoney) {
          try {
            const shape = genericItem.shareShape;
            const confirmed = { amountMinor: Number(selectedMoney.minorUnits), currency: selectedMoney.currency,
              direction: (type === 'income' ? 'credit' : 'debit') as 'credit' | 'debit' };
            const consent = getStateSnapshot();
            if (mayOfferConfirmedShape(genericItem, confirmed, consent)) {
              void submitShapeAnonymously(shape,
                () => getStateGeneration() === saveGeneration ? getStateSnapshot() : null, setShareAlertFormats);
            }
          } catch { /* sharing never affects the save */ }
        }
        dropCoin();
        toast.show(tUi('reviewAlertAdded'), { tone: 'success' });
        router.back();
      } catch (error) {
        // Any review the ledger refuses as a possible Apple Pay duplicate
        // (Wallet vs bank row, or bank alert vs Wallet row) opens the explicit
        // choice, bound to this exact item, generation and submitted input.
        if (typeof error === 'object' && error !== null && 'name' in error && error.name === 'ReviewPromotionError' &&
          'reason' in error && error.reason === 'possible-duplicate' && getStateGeneration() === saveGeneration &&
          informationRouteId.current === reviewItem.id && reviewBinding.current?.sourceKey === reviewItem.sourceKey &&
          reviewBinding.current?.observedAt === reviewItem.observedAt) {
          duplicateDismissAttempted.current = false;
          separateAttempted.current = false;
          setDuplicateDismissFailed(false);
          setSeparateFailed(false);
          setConfirmingSeparate(false);
          setDuplicateReview({ item: reviewItem, generation: saveGeneration, input });
        } else {
          const rateMissing = typeof error === 'object' && error !== null && 'reason' in error &&
            error.reason === 'fx-rate-unavailable';
          toast.show(tUi(rateMissing ? 'fxRateUnavailable' : 'reviewAlertAddFailed'), { tone: 'error' });
        }
      } finally {
        setSaving(false);
      }
      return;
    }
    if (!amountFils) return;
    if (foreignSpec && manualMoneySpec) {
      // Only two currency codes and the day are requested; Private Mode
      // uses a rate already known on this device or none at all.
      setSaving(true);
      try {
        const current = getStateSnapshot();
        const quote = current.privateMode
          ? cachedReferenceQuote(foreignSpec.currency, manualMoneySpec.currency, date, current.transactions)
          : await loadReferenceQuote(foreignSpec.currency, manualMoneySpec.currency, date,
            { transactions: current.transactions });
        const conversion = quoteFitsDay(quote, date) ? convertWithReferenceQuote(
          { currency: foreignSpec.currency, minorUnits: amountFils, exponent: foreignSpec.exponent },
          manualMoneySpec.currency, manualMoneySpec.exponent, quote,
        ) : null;
        if (!conversion) {
          toast.show(tUi('fxRateUnavailable'), { tone: 'error' });
          return;
        }
        addTransaction({
          type,
          amountFils: conversion.amountFils,
          ...conversion.fields,
          category,
          accountId,
          title: title.trim() || categoryLabel(getCategory(category)),
          date,
          source: 'manual',
        });
        dropCoin();
        router.back();
      } finally {
        setSaving(false);
      }
      return;
    }
    addTransaction({
      type,
      amountFils,
      category,
      accountId,
      title: title.trim() || categoryLabel(getCategory(category)),
      date,
      source: 'manual',
    }, state.ledgerMoney ? undefined : manualMoneySpec ?? undefined);
    dropCoin();
    router.back();
  };

  const focusGroup = (ref: React.RefObject<View | null>) => {
    const node = findNodeHandle(ref.current);
    if (node !== null) AccessibilityInfo.setAccessibilityFocus(node);
  };

  const focusFirstInvalid = () => {
    if (!reviewItem && !amountFils) {
      amountRef.current?.focus();
      return;
    }
    if (!category) {
      focusGroup(categoryRef);
      return;
    }
    if (!accountId) {
      focusGroup(accountRef);
      return;
    }
    if (reviewItem && !validReviewDate(reviewDate)) {
      reviewDateRef.current?.focus();
    }
  };

  const onSavePress = () => {
    if (!canSave) {
      setShowValidation(true);
      if (genericItem) toast.show(tUi(sourceChanged || reviewRouteInvalid ? 'genericSourceChanged'
        : !moneyMatchesLedger ? 'genericCurrencyMismatch' : 'genericCompleteFields'), { tone: 'warning' });
      focusFirstInvalid();
      return;
    }
    void save();
  };

  // Preserve captured facts after an optimistic dismissal removes the row.
  // A failed durable write must never expose an empty add form.
  if (duplicateReview && reviewId === duplicateReview.item.id) {
    const captured = duplicateReview.item;
    const capturedWallet = isApplePaySource(captured);
    const capturedEvent = isUniversalReviewAlert(captured) ? captured.event : null;
    const samePending = () => {
      const current = getStateSnapshot().reviewTray.pending.find(item => item.id === captured.id);
      return !!current && isUniversalReviewAlert(current) === isUniversalReviewAlert(captured) &&
        current.sourceKey === captured.sourceKey && current.observedAt === captured.observedAt &&
        current.expiresAt > Date.now();
    };
    const boundToThisReview = () => informationRouteId.current === captured.id &&
      getStateGeneration() === duplicateReview.generation && captured.expiresAt > Date.now();
    const canResolveDuplicate = () => {
      if (!boundToThisReview() || separateAttempted.current) return false;
      const tray = getStateSnapshot().reviewTray;
      if (tray.pending.some(item => item.id === captured.id)) return samePending();
      // Only this already-confirmed attempt can retry its own failed write.
      return duplicateDismissAttempted.current && tray.tombstones.some(item =>
        item.sourceKey === captured.sourceKey && item.outcome === 'duplicate');
    };
    // The separate-purchase override writes at most once: only after the
    // user's explicit confirmation, never after an "Already recorded" attempt,
    // never retried, and only for the same pending source in the same ledger
    // generation the user was shown.
    const canAddSeparate = () => boundToThisReview() && !duplicateDismissAttempted.current &&
      !separateAttempted.current && samePending();
    const valid = canResolveDuplicate();
    const separateAvailable = canAddSeparate();
    const stillPending = getStateSnapshot().reviewTray.pending.some(item =>
      item.id === captured.id && item.sourceKey === captured.sourceKey && item.observedAt === captured.observedAt);
    const canKeep = !saving &&
      ((!duplicateDismissAttempted.current && !separateAttempted.current) || stillPending || !valid);
    const keepInReview = () => {
      if (canKeep && !duplicateDismissInFlight.current && !separateInFlight.current) router.back();
    };
    const resolveDuplicate = async () => {
      if (duplicateDismissInFlight.current || separateInFlight.current || !canResolveDuplicate()) return;
      duplicateDismissInFlight.current = true;
      duplicateDismissAttempted.current = true;
      setConfirmingSeparate(false);
      setDuplicateDismissFailed(false);
      setSaving(true);
      try {
        // On the Apple Pay capture itself this also tells the ledger which
        // account was chosen, so its Wallet card can be remembered there when
        // the bank's own alert for the purchase is on that account.
        await dismissReviewAlert(captured.id, 'duplicate',
          capturedWallet ? { recordedOnAccountId: duplicateReview.input.accountId } : undefined);
        if (informationDismissActive.current && canResolveDuplicate()) router.back();
      } catch {
        if (informationDismissActive.current) setDuplicateDismissFailed(true);
      } finally {
        duplicateDismissInFlight.current = false;
        if (informationDismissActive.current) setSaving(false);
      }
    };
    const addSeparate = async () => {
      if (separateInFlight.current || duplicateDismissInFlight.current || !canAddSeparate()) return;
      separateInFlight.current = true;
      separateAttempted.current = true;
      setSaving(true);
      try {
        await promoteReviewAlert({ ...duplicateReview.input, reviewId: captured.id,
          separatePurchase: { confirmed: true, expectedSourceKey: captured.sourceKey,
            expectedObservedAt: captured.observedAt } });
        if (informationDismissActive.current && informationRouteId.current === captured.id &&
          getStateGeneration() === duplicateReview.generation) {
          toast.show(tUi('reviewAlertAdded'), { tone: 'success' });
          router.back();
        }
      } catch {
        if (informationDismissActive.current) setSeparateFailed(true);
      } finally {
        separateInFlight.current = false;
        if (informationDismissActive.current) {
          setConfirmingSeparate(false);
          setSaving(false);
        }
      }
    };
    const confirming = confirmingSeparate && separateAvailable;
    const actions = confirming ? <View style={{ gap: Spacing.two }}>
      <Pressable testID="apple-pay-confirm-separate" accessibilityRole="button"
        accessibilityLabel={tUi('duplicateSeparateConfirm')} disabled={saving}
        accessibilityState={{ disabled: saving, busy: saving }} onPress={() => void addSeparate()}
        style={[styles.saveBtn, { backgroundColor: theme.primary }]}>
        <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>{saving ? tUi('savingSecurely')
          : tUi('duplicateSeparateConfirm')}</ThemedText>
      </Pressable>
      <Pressable testID="apple-pay-cancel-separate" accessibilityRole="button" accessibilityLabel={tUi('cancel')}
        disabled={saving} accessibilityState={{ disabled: saving }}
        onPress={() => { if (!separateInFlight.current) setConfirmingSeparate(false); }}
        style={[styles.saveBtn, { opacity: saving ? 0.4 : 1 }]}>
        <ThemedText type="smallBold">{tUi('cancel')}</ThemedText>
      </Pressable>
    </View> : <View style={{ gap: Spacing.two }}>
      <Pressable testID="apple-pay-already-recorded" accessibilityRole="button"
        accessibilityLabel={duplicateDismissFailed ? tUi('applePayReviewRetry') : tUi('applePayReviewRecorded')}
        disabled={saving || !valid} accessibilityState={{ disabled: saving || !valid, busy: saving }}
        onPress={() => void resolveDuplicate()} style={[styles.saveBtn, { backgroundColor: theme.primary }]}>
        <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>{saving ? tUi('savingSecurely')
          : duplicateDismissFailed ? tUi('applePayReviewRetry') : tUi('applePayReviewRecorded')}</ThemedText>
      </Pressable>
      <Pressable testID="apple-pay-add-separate" accessibilityRole="button"
        accessibilityLabel={tUi('duplicateAddSeparate')} disabled={saving || !separateAvailable}
        accessibilityState={{ disabled: saving || !separateAvailable }}
        onPress={() => { if (canAddSeparate()) setConfirmingSeparate(true); }}
        style={[styles.saveBtn, { opacity: saving || !separateAvailable ? 0.4 : 1 }]}>
        <ThemedText type="smallBold">{tUi('duplicateAddSeparate')}</ThemedText>
      </Pressable>
      <Pressable testID="apple-pay-keep-review" accessibilityRole="button" disabled={!canKeep}
        accessibilityState={{ disabled: !canKeep }} onPress={keepInReview}
        style={[styles.saveBtn, { opacity: canKeep ? 1 : 0.4 }]}>
        <ThemedText type="smallBold">{valid ? tUi('applePayReviewKeep') : tUi('close')}</ThemedText>
      </Pressable>
    </View>;
    const sheetTitle = capturedWallet ? tUi('applePayReviewTitle') : tUi('reviewAlertAddTitle');
    const merchant = capturedEvent?.merchant.value;
    return <>
      <ScreenScaffold testID="apple-pay-duplicate-review" headerMode="inline" contentStyle={styles.content}
        header={{ title: sheetTitle, back: { label: tUi('back'), onPress: keepInReview, disabled: !canKeep } }}>
        {valid && capturedEvent ? <UniversalReviewFacts event={capturedEvent} includeAmount /> : null}
      </ScreenScaffold>
      <BottomSheet visible onClose={keepInReview} title={sheetTitle} footer={actions}>
        <View style={{ gap: Spacing.three }}>
          <ThemedText type="subtitle" accessibilityRole="header">{confirming
            ? tUi('duplicateSeparateConfirmTitle') : tUi('applePayReviewQuestion')}</ThemedText>
          <ThemedText type="small">{confirming ? tUi('duplicateSeparateConfirmBody')
            : capturedWallet ? tUi('applePayReviewBody') : tUi('reviewAlertMatchesApplePay')}</ThemedText>
          {valid && merchant ? <ThemedText type="smallBold">{merchant}</ThemedText> : null}
          {!valid || duplicateDismissFailed ? <ThemedText testID="apple-pay-duplicate-save-error"
            accessibilityRole="alert" themeColor="expense">
            {valid ? tUi('applePayReviewFailed') : tUi('genericSourceChanged')}</ThemedText> : null}
          {separateFailed ? <ThemedText testID="apple-pay-separate-save-error" accessibilityRole="alert"
            themeColor="expense">{tUi('duplicateSeparateFailed')}</ThemedText> : null}
        </View>
      </BottomSheet>
    </>;
  }

  // Dismissal removes the pending row before its encrypted write resolves.
  // Keep this read-only detail visible on failure so Retry can persist the
  // same explicit dismissal instead of exposing a blank transaction form.
  if (informationItem) {
    const words = reviewAlertCopy[state.language === 'ar' ? 'ar' : 'en'];
    const family = informationItem.event.family;
    const titleKey = family === 'statement' ? 'genericStatement' : family === 'balance' ? 'genericBalanceUpdate'
      : family === 'card-payment' ? 'genericCardPayment' : family === 'bill' ? 'genericBill' : 'genericReviewTitle';
    const canDismissInformation = () => {
      if (informationRouteId.current !== informationItem.id || informationItem.expiresAt <= Date.now() ||
        getStateGeneration() !== informationGeneration.current) return false;
      const current = getStateSnapshot().reviewTray.pending.find(item => item.id === informationItem.id);
      // A failed optimistic write can remove our own row in memory. Only that
      // same confirmed attempt may retry persistence without a pending row.
      if (!current) return informationDismissAttempted.current;
      return isUniversalReviewAlert(current) && !isOrdinaryUniversalPosting(current.event) &&
        current.sourceKey === informationItem.sourceKey && current.observedAt === informationItem.observedAt &&
        current.expiresAt > Date.now();
    };
    const informationValid = canDismissInformation();
    const dismissInformation = async () => {
      if (informationDismissInFlight.current || !canDismissInformation()) return;
      informationDismissInFlight.current = true;
      informationDismissAttempted.current = true;
      setInformationDismissFailed(false);
      setSaving(true);
      try {
        await dismissReviewAlert(informationItem.id, 'dismissed');
        if (informationDismissActive.current && canDismissInformation()) {
          toast.show(tUi('reviewAlertDismissed'), { tone: 'info' });
          router.back();
        }
      } catch {
        if (informationDismissActive.current) setInformationDismissFailed(true);
      } finally {
        informationDismissInFlight.current = false;
        if (informationDismissActive.current) setSaving(false);
      }
    };
    return (
      <>
        <ScreenScaffold testID="informational-review" headerMode="inline" header={{ title: tUi(titleKey),
          back: { label: tUi('close'), icon: 'close', onPress: () => router.back(), disabled: saving } }} contentStyle={styles.content}>
          <ThemedText type="small" themeColor="textSecondary">{words.informationHint}</ThemedText>
          {informationValid && <UniversalReviewFacts event={informationItem.event} includeAmount />}
          {informationValid && ['statement', 'balance', 'card-payment', 'bill'].includes(family) && <Pressable accessibilityRole="button"
            disabled={saving} accessibilityState={{ disabled: saving }}
            style={[styles.saveBtn, { backgroundColor: theme.primary }]}
            onPress={() => router.push(family === 'balance' ? '/(tabs)/wallet' : family === 'bill' ? '/(tabs)/bills' : '/cards')}>
            <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>{tUi(family === 'balance'
              ? 'genericOpenWallet' : family === 'bill' ? 'genericOpenBills' : 'genericOpenCards')}</ThemedText>
          </Pressable>}
          {!informationValid || informationDismissFailed ? <ThemedText accessibilityRole="alert" themeColor="expense">
            {tUi(informationValid ? 'reviewAlertDismissFailed' : 'genericSourceChanged')}</ThemedText> : null}
          {saving ? <ThemedText accessibilityLiveRegion="polite">{words.dismissing}</ThemedText> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={informationDismissFailed ? words.retryDismiss : words.dismissAlert}
            disabled={saving || !informationValid} accessibilityState={{ disabled: saving || !informationValid, busy: saving }}
            style={[styles.saveBtn, { borderWidth: StyleSheet.hairlineWidth, borderColor: theme.cardBorder }]}
            onPress={() => informationDismissFailed ? void dismissInformation() : setConfirmingInformationDismiss(true)}>
            <ThemedText type="smallBold">{informationDismissFailed ? words.retryDismiss : words.dismissAlert}</ThemedText>
          </Pressable>
        </ScreenScaffold>
        <ConfirmSheet visible={confirmingInformationDismiss && informationValid} onClose={() => setConfirmingInformationDismiss(false)}
          question={tUi('reviewAlertDismissQuestion')} body={tUi('reviewAlertDismissBody')}
          confirmLabel={tUi('dismiss')} destructive onConfirm={() => void dismissInformation()} />
      </>
    );
  }

  // Manual entry in design language E: the green band holds what is being
  // written (Expense / Income, the merchant and suggested categories).
  // The amount sits beside its keypad; on a very short scaled viewport it
  // stays with the pinned Save action while the keys can scroll.
  // A captured alert keeps its review on the sheet.
  const bandWords = everydayBandCopy(state.language);
  // The same wording as the entry sheet's "What is this?", by direction.
  const ownAccountAnswers = transferActivityCopy(state.language === 'ar' ? 'ar' : 'en').answers;
  const ownAccountLabel = type === 'income' ? ownAccountAnswers.in.own : ownAccountAnswers.out.own;
  const arabic = state.language === 'ar';
  const entryCurrency = foreignSpec?.currency ?? state.ledgerMoney?.currency ?? '—';
  // Accessibility text needs independent space for the keys and any error.
  const pinKeypadAmount = !reviewItem && !typingAmount &&
    (fontScale >= 1.6 || height / Math.max(fontScale, 1) < 220);
  const amountError = amountInvalid ? (foreignSpec
    ? tfUi('amountInCurrency', { currency: foreignSpec.currency }) : tUi('amountInLedgerCurrency')) : undefined;
  const keypadAmount = !reviewItem && !typingAmount ? <View style={styles.bandAmount}>
    {!pinKeypadAmount ? <ThemedText type="small" style={{ color: theme.textSecondary }}>{bandWords.amountLabel}</ThemedText> : null}
    <KeypadAmountDisplay
      // The same ref the typed field uses, so the protected
      // focusFirstInvalid() reaches the amount in either mode.
      ref={amountRef}
      testID="amount-display"
      currency={entryCurrency}
      text={amountShown}
      empty={keypadText === ''}
      fadeKey={keyFade}
      animate={!reducedMotion}
      fitWidth={Math.max(1, Math.min(width, MaxContentWidth) - 2 * BAND_GUTTER)}
      fontScale={fontScale}
      invalid={amountInvalid}
      spokenLabel={keypadText === '' ? copy.amountEmptySpoken
        : copy.amountSpoken(foreignSpec?.currency ?? state.ledgerMoney?.currency ?? '', amountShown)}
      errorText={pinKeypadAmount ? undefined : amountError}
    />
  </View> : null;
  const manualBand = reviewItem ? undefined : <View style={styles.band}>
    <BandSegmented palette={band} label={bandWords.entryType} value={type} onChange={switchType} testID="add-type"
      segments={[{ value: 'expense', label: tUi('expenseLabel'), testID: 'add-type-expense' },
        { value: 'income', label: tUi('incomeLabel'), testID: 'add-type-income' }]} />
    <View style={styles.amountTools}>
      {state.ledgerMoney ? (
        <Pressable
          testID="spend-currency-trigger"
          accessibilityRole="button"
          accessibilityLabel={`${tUi('spendCurrencyTitle')}: ${foreignSpec?.currency ?? state.ledgerMoney.currency}`}
          accessibilityHint={tUi('spendCurrencyHint')}
          onPress={() => setSpendSheetVisible(true)}
          style={({ pressed }) => [styles.bandPill, {
            backgroundColor: foreignSpec ? band.selected : band.tile, opacity: pressed ? 0.75 : 1,
          }]}>
          <ThemedText type="smallBold" style={{ color: foreignSpec ? band.onSelected : band.onBand }}>
            {foreignSpec?.currency ?? state.ledgerMoney.currency}</ThemedText>
          <Icon name="chevron-down" size={16} color={foreignSpec ? band.onSelected : band.onBand} />
        </Pressable>
      ) : <View />}
      <Pressable
        testID="amount-mode-toggle"
        accessibilityRole="button"
        accessibilityLabel={typingAmount ? copy.keypadUseKeypad : copy.keypadTypeInstead}
        onPress={switchAmountMode}
        style={styles.modeToggle}>
        <ThemedText type="small" style={[styles.underline, { color: band.onBand }]}>
          {typingAmount ? copy.keypadUseKeypad : copy.keypadTypeInstead}
        </ThemedText>
      </Pressable>
    </View>
    {state.ledgerMoney && foreignSpec ? (
      <ThemedText testID="foreign-manual-note" type="meta" style={{ color: band.onBandSecondary }}>
        {tfUi('foreignManualNote', { ledger: state.ledgerMoney.currency, currency: foreignSpec.currency })}
      </ThemedText>
    ) : null}
    <BandTextField
      palette={band}
      testID="add-merchant-field"
      label={tUi('descriptionOptional')}
      accessibilityLabel={tUi('descriptionOptionalA11y')}
      value={title}
      onChangeText={setTitle}
      placeholder={type === 'expense' ? tUi('expenseExample') : tUi('incomeExample')}
      arabic={arabic}
    />
    {suggestedCategories.length > 0 ? <View style={styles.suggestRow}>
      <ThemedText type="meta" style={{ color: band.onBandSecondary }}>{bandWords.suggested}</ThemedText>
      <ScrollView {...CHIP_SCROLL} testID="suggested-categories"
        accessibilityLabel={copy.suggestedCategories} contentContainerStyle={styles.chipScroll}>
        {suggestedCategories.map((id) => {
          const meta = getCategory(id);
          return <BandChip key={id} testID={`suggested-category-${id}`} palette={band} icon={meta.icon}
            label={categoryLabel(meta)} selected={category === id}
            accessibilityHint={copy.suggestedCategorySpoken(categoryLabel(meta))}
            onPress={() => { tapped(); setCategory(id); }} />;
        })}
      </ScrollView>
    </View> : null}
  </View>;

  return (
    <>
    <BandScaffold
      band="flow"
      keyboardAware
      presentedAsModal
      testID="add-transaction-screen"
      nav={{
        close: () => router.back(),
        title: tUi(applePayItem ? 'applePayReviewHeader' : reviewItem ? 'genericReviewTitle' : 'newTransaction'),
      }}
      scrollProps={{ keyboardShouldPersistTaps: 'handled' }}
      contentStyle={styles.content}
      bandContent={manualBand}
      footer={(
        <View>
          {pinKeypadAmount ? <View testID="pinned-keypad-amount" style={{ paddingBottom: Spacing.two }}>{keypadAmount}</View> : null}
          {genericItem?.shareShape && sharesAlertFormats(state) ? (
            <View testID="share-format-notice" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center',
              gap: 6, paddingBottom: Spacing.two }}>
              <ThemedText type="meta" themeColor="textSecondary" style={{ flexShrink: 1 }}>{tUi('shareFormatNotice')}</ThemedText>
              <Pressable testID="share-format-turn-off" accessibilityRole="button" accessibilityLabel={tUi('shareFormatTurnOff')}
                disabled={saving} style={{ minHeight: 44, justifyContent: 'center' }}
                onPress={() => {
                  setShareAlertFormats(false)
                    .then(() => AccessibilityInfo.announceForAccessibility(tUi('shareFormatTurnedOff')))
                    .catch(() => toast.show(tUi('shareFormatsSaveFailed'), { tone: 'error' }));
                }}>
                <ThemedText type="meta" style={{ color: theme.primary }}>{tUi('shareFormatTurnOff')}</ThemedText>
              </Pressable>
            </View>
          ) : null}
          <EButton
            palette={band}
            size={pinKeypadAmount ? 'compact' : 'regular'}
            label={tUi(saving ? 'savingSecurely' : genericItem ? 'genericConfirmAdd' : reviewItem ? 'reviewAlertAdd' : 'saveTransaction')}
            onPress={onSavePress}
            // save() gives the commit haptic itself.
            haptic="none"
            disabled={saving || reviewRouteInvalid}
            testID="add-save"
          />
          <SaveCoin progress={coinDrop} />
        </View>
      )}>
      {/* A captured alert asks only what Wafra genuinely does not know. If the
          bank already supplied debit/credit direction, do not make the person
          reconfirm it. A manual entry chooses its type on the band. */}
      {(reviewItem && !reviewDirectionKnown) ? <View style={[styles.segment, { backgroundColor: theme.backgroundSelected }]}>
              {(['expense', 'income'] as TransactionType[]).map((t) => {
                const active = type === t && directionConfirmed;
                const color = t === 'expense' ? theme.expense : theme.income;
                return (
                  <Pressable
                    key={t}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={t === 'expense' ? tUi('expenseLabel') : tUi('incomeLabel')}
                    onPress={() => switchType(t)}
                    style={[
                      styles.segmentItem,
                      active && { backgroundColor: theme.card, borderColor: color },
                    ]}>
                    <ThemedText
                      type="smallBold"
                      style={{ color: active ? color : theme.textSecondary }}>
                      {t === 'expense' ? `− ${tUi('expenseLabel')}` : `+ ${tUi('incomeLabel')}`}
                    </ThemedText>
                  </Pressable>
                );
              })}
      </View> : null}

      {event && !directionConfirmed ? <ThemedText type="small" themeColor="textSecondary">{tUi('genericChooseDirection')}</ThemedText> : null}
      {sourceChanged ? <ThemedText type="small" themeColor="textSecondary">{tUi('genericSourceChanged')}</ThemedText> : null}
      {!moneyMatchesLedger ? <ThemedText type="small" themeColor="textSecondary">{tUi('genericCurrencyMismatch')}</ThemedText> : null}
      {(selectedMoneyForeign || registeredMoneyForeign) && state.ledgerMoney ? (
        <ThemedText testID="review-foreign-conversion" type="small" themeColor="textSecondary">
          {tfUi('foreignReviewConversionNote', { ledger: state.ledgerMoney.currency })}
        </ThemedText>
      ) : null}
      {/* A manual-only first run has no bank alert to establish accounting
          currency. Require one explicit choice instead of inheriting the
          parser pack's fallback currency. The phone region is only a hint. */}
      {!reviewItem && !state.ledgerMoney && (
        <View style={styles.fieldBlock}>
          <ThemedText type="small" themeColor="textSecondary">{tUi('ledgerCurrencyTitle')}</ThemedText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tUi('chooseLedgerCurrency')}
            onPress={() => setCurrencySheetVisible(true)}
            style={({ pressed }) => [
              styles.currencyPicker,
              { borderColor: state.ledgerMoney ? theme.primary : theme.controlBorder,
                backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
            ]}>
            <View style={styles.currencyPickerCopy}>
              <ThemedText type="smallBold">{tUi('chooseLedgerCurrency')}</ThemedText>
              <ThemedText type="meta" themeColor="textTertiary">
                {suggestedCurrency
                  ? tfUi('currencyPhoneSuggestion', { currency: suggestedCurrency })
                  : tUi('ledgerCurrencyRequiredHint')}
              </ThemedText>
            </View>
            <Icon name="chevron-right" size={17} color={theme.textSecondary} />
          </Pressable>
        </View>
      )}

      {/* Amount */}
      {event && genericItem ? (
        <View style={styles.reviewSummary} testID="generic-review-summary">
          <ThemedText type="meta" themeColor="textSecondary">
            {tUi(event.family === 'purchase' ? 'reviewAlertPossiblePurchase'
              : event.family === 'transfer' ? 'reviewAlertPossibleTransfer'
                : event.family === 'cash-withdrawal' ? 'reviewAlertPossibleCash'
                  : event.family === 'refund' ? 'reviewAlertPossibleRefund'
                    : event.family === 'fee' ? 'reviewAlertPossibleFee'
                      : event.family === 'utility' ? 'reviewAlertPossibleUtility'
                        : event.family === 'recurring-payment' ? 'reviewAlertPossibleRecurring' : 'genericReviewTitle')}
          </ThemedText>
          {explicitMerchantTitle ? <ThemedText type="heading">{explicitMerchantTitle}</ThemedText> : null}
        <UniversalReviewFields event={event} money={selectedMoney} onMoneyChange={setSelectedMoney}
          instrument={selectedInstrument} onInstrumentChange={(value) => {
            setSelectedInstrument(value);
            setAccountId(matchReviewAccount(state.accounts, genericItem, value)?.id ?? '');
          }}
          date={reviewDate} onDateChange={setReviewDate} observedDate={toISODate(new Date(genericItem.observedAt))}
          observedDateLabel={applePayItem ? tUi('applePayReviewUseDate') : tUi(genericItem.channel === 'paste' ? 'genericUsePasteDate' : 'genericUseMessageDate')} />
          <View style={[styles.reviewFacts, { borderColor: theme.cardBorder }]}>
            {accountFact}
            {explicitReviewDate && validReviewDate(explicitReviewDate) ? <View style={styles.reviewFact}>
              <ThemedText type="meta" themeColor="textSecondary">{tUi('genericTransactionDate')}</ThemedText>
              <ThemedText type="small">{shortDate(explicitReviewDate)}</ThemedText>
            </View> : null}
            <View style={styles.reviewFact}>
              <ThemedText type="meta" themeColor="textSecondary">{tUi('source')}</ThemedText>
              <ThemedText type="small">{applePayItem ? tUi('applePayReviewSource') : tUi('genericUnverifiedIssuer')}</ThemedText>
            </View>
            <View style={styles.reviewFact}>
              <ThemedText type="meta" themeColor="textSecondary">{applePayItem ? tUi('applePayReviewObserved') : tUi('reviewAlertObservedDate')}</ThemedText>
              <ThemedText type="small">{shortDate(observedReviewDate)}</ThemedText>
            </View>
          </View>
        </View>
      ) : registeredItem ? (
        <View style={styles.reviewSummary} testID="registered-review-summary">
          <ThemedText type="smallBold">
            {tUi(registeredItem.direction === 'debit' ? 'reviewAlertMoneyOut' : 'reviewAlertMoneyIn')}
          </ThemedText>
          <View style={styles.amountWrap}>
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.currency}>
              {registeredItem.amount.currency}
            </ThemedText>
            <ThemedText type="title" tabular style={styles.reviewAmount}>
              {reviewMajorAmount(registeredItem)}
            </ThemedText>
          </View>
          {rememberedReview?.title?.trim() ? <ThemedText type="smallBold">{rememberedReview.title.trim()}</ThemedText> : null}
          <View style={[styles.reviewFacts, { borderColor: theme.cardBorder }]}>
            <View style={styles.reviewFact}>
              <ThemedText type="meta" themeColor="textSecondary">{tUi('source')}</ThemedText>
              <ThemedText type="small">{registeredItem.institution.replace(/-/g, ' ')}</ThemedText>
            </View>
            {registeredItem.instrument?.last4 ? <ThemedText type="small" themeColor="textSecondary">
              {tfUi(registeredItem.instrument.kind === 'card' ? 'reviewAlertCardEnding'
                : registeredItem.instrument.kind === 'account' ? 'reviewAlertAccountEnding' : 'reviewAlertWalletEnding',
              { last4: registeredItem.instrument.last4 })}
            </ThemedText> : null}
            {accountFact}
            <View style={styles.reviewFact}>
              <ThemedText type="meta" themeColor="textSecondary">{tUi('reviewAlertObservedDate')}</ThemedText>
              <ThemedText type="small">{shortDate(observedReviewDate)}</ThemedText>
            </View>
          </View>
        </View>
      ) : typingAmount ? (
        <TextField
          ref={amountRef}
          label={foreignSpec ? tfUi('amountInCurrency', { currency: foreignSpec.currency }) : tUi('amountInLedgerCurrency')}
          value={amountText}
          onChangeText={setAmountText}
          numeric
          placeholder="0"
          autoFocus
          invalid={amountInvalid}
          errorText={amountInvalid ? (foreignSpec
            ? tfUi('amountInCurrency', { currency: foreignSpec.currency }) : tUi('amountInLedgerCurrency')) : undefined}
          leading={(
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.currency}>
              {foreignSpec?.currency ?? state.ledgerMoney?.currency ?? '—'}
            </ThemedText>
          )}
          style={[styles.amountInput, { color: theme.text, fontFamily: state.language === 'ar' ? Fonts.arabicBold : Fonts.sansSemi }]}
        />
      ) : null}
      {/* Category grid */}
      {reviewFamily === 'transfer' && (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: betweenOwnAccounts }}
                accessibilityLabel={ownAccountLabel}
                onPress={() => setBetweenOwnAccounts((value) => !value)}
                style={[styles.transferChoice, { borderColor: theme.controlBorder }]}>
                <Icon
                  name={betweenOwnAccounts ? 'check' : 'repeat'}
                  size={18}
                  color={betweenOwnAccounts ? theme.primary : theme.textSecondary}
                />
                <ThemedText type="small">{ownAccountLabel}</ThemedText>
              </Pressable>
      )}

      {/* One row for the three things a manual entry still needs: what it
          was, when, and which account. Each chip opens its own picker. The
          row wraps rather than scrolls: a sideways row hid the account chip
          past the screen edge ("Emirat…"). */}
      {!reviewItem ? <View testID="add-detail-chips" style={styles.chipRowWrap}>
        <View style={styles.chipRow}>
        <View
          ref={categoryRef}
          collapsable={false}
          accessibilityLabel={tUi('category')}
          accessibilityLabelledBy={categoryLabelId}
          accessibilityHint={copy.manualEntryChooseCategory}
          {...(Platform.OS === 'web' ? categoryWebAriaProps : {})}
          style={styles.chipGroup}>
          <ThemedText type="meta" themeColor="textSecondary" nativeID={categoryLabelId}>
            {tUi('category')}
          </ThemedText>
          <Pressable
            testID="category-picker-trigger"
            accessibilityRole="button"
            accessibilityLabel={category ? copy.categoryChipSpoken(categoryLabel(getCategory(category))) : tUi('category')}
            accessibilityState={{ expanded: categoryPickerOpen }}
            onPress={() => setCategoryPickerOpen(true)}
            style={({ pressed }) => [styles.chip, {
              borderColor: categoryInvalid ? theme.expense : band.rule,
              backgroundColor: pressed ? band.rule : band.card,
            }]}>
            {category && <Icon name={getCategory(category).icon} size={16} color={theme.textSecondary} />}
            <ThemedText type="small" style={styles.chipText}>
              {category ? categoryLabel(getCategory(category)) : tUi('category')}
            </ThemedText>
            <Icon name="chevron-down" size={16} color={theme.textSecondary} />
          </Pressable>
        </View>
        <View style={styles.chipGroup}>
          <ThemedText type="meta" themeColor="textSecondary">{tUi('when')}</ThemedText>
          <Pressable
            testID="date-picker-trigger"
            accessibilityRole="button"
            accessibilityLabel={copy.dateChipSpoken(dateLabels[dayOffset] ?? dateLabels[0])}
            accessibilityState={{ expanded: datePickerOpen }}
            onPress={() => setDatePickerOpen(true)}
            style={({ pressed }) => [styles.chip, {
              borderColor: band.rule,
              backgroundColor: pressed ? band.rule : band.card,
            }]}>
            <Icon name="calendar" size={16} color={theme.textSecondary} />
            <ThemedText type="small" numberOfLines={1}>{dateLabels[dayOffset] ?? dateLabels[0]}</ThemedText>
            <Icon name="chevron-down" size={16} color={theme.textSecondary} />
          </Pressable>
        </View>
        {accountGroup('chip')}
        </View>
        {categoryInvalid && (
          <ThemedText
            type="meta"
            themeColor="expense"
            nativeID={categoryErrorId}
            accessibilityLiveRegion="polite"
            selectable>
            {copy.manualEntryChooseCategory}
          </ThemedText>
        )}
        {accountInvalid && (
          <ThemedText
            type="meta"
            themeColor="expense"
            nativeID={accountErrorId}
            accessibilityLiveRegion="polite"
            selectable>
            {copy.manualEntryChooseAccount}
          </ThemedText>
        )}
        {state.accounts.length === 0 && (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/wallet', { preserveTabHistory: true })}
            style={styles.emptyAccountAction}>
            <ThemedText type="small" style={{ color: theme.primary }}>
              {tUi('reviewAlertCreateAccount')}
            </ThemedText>
          </Pressable>
        )}
      </View> : null}

      {/* A review asks for an account only when the alert did not already
          settle it: kept as its own labelled field, as before. */}
      {reviewItem && showAccountGroup ? accountGroup('field') : null}

      {!reviewItem && !typingAmount ? (
        <View testID="manual-amount-keypad" style={styles.keypadEntry}>
          {pinKeypadAmount && amountError ? <ThemedText testID="keypad-amount-error" type="meta"
            themeColor="expense" accessibilityRole="alert" accessibilityLiveRegion="polite">{amountError}</ThemedText> : null}
          {!pinKeypadAmount ? keypadAmount : null}
          <AmountKeypad
            palette={band}
            exponent={entrySpec?.exponent ?? 2}
            decimalMark={conventions.decimal}
            disabled={!entrySpec}
            onKey={pressKey}
            labels={{ keypad: copy.keypadLabel, decimal: copy.keypadDecimal, backspace: copy.keypadDelete }}
          />
        </View>
      ) : null}


    </BandScaffold>
    <LedgerCurrencySheet
      visible={currencySheetVisible}
      value={state.ledgerMoney?.currency ?? null}
      onClose={() => setCurrencySheetVisible(false)}
      onSelect={setLedgerMoney}
    />
    <LedgerCurrencySheet
      visible={spendSheetVisible}
      value={foreignSpec?.currency ?? state.ledgerMoney?.currency ?? null}
      onClose={() => setSpendSheetVisible(false)}
      onSelect={(code) => {
        setSpendCurrency(code === state.ledgerMoney?.currency ? null : code);
        setAmountText('');
        // A different currency can have a different exponent (JPY 0, KWD 3):
        // start the keypad afresh rather than reinterpret the old digits.
        setKeypadText('');
      }}
      title={tUi('spendCurrencyTitle')}
      body={tfUi('spendCurrencyBody', { ledger: state.ledgerMoney?.currency ?? '' })}
    />
    <ChoiceSheet
      visible={datePickerOpen}
      onClose={() => setDatePickerOpen(false)}
      title={tUi('when')}
      options={DATE_OFFSETS.map((offset, index) => ({ value: offset, label: dateLabels[index] }))}
      value={String(dayOffset) as (typeof DATE_OFFSETS)[number]}
      onSelect={(value) => setDayOffset(Number(value))}
    />
    <BottomSheet
      visible={categoryPickerOpen}
      onClose={() => setCategoryPickerOpen(false)}
      title={tUi('category')}
      testID="category-picker-sheet">
      <View accessibilityRole="radiogroup" accessibilityLabel={tUi('category')}>
        <CategoryChips createType={type}
          categories={categories}
          selected={category}
          onToggle={(value) => { setCategory(value); setCategoryPickerOpen(false); }}
          layout="wrap"
        />
      </View>
    </BottomSheet>
    <BottomSheet
      visible={accountPickerOpen}
      onClose={() => { setAccountPickerOpen(false); setAccountSearch(''); }}
      title={tUi('account')}
      testID="account-picker-sheet">
      <View accessibilityRole="radiogroup" accessibilityLabel={tUi('account')} style={styles.pickerContent}>
        <TextField
          label={tUi('searchLabel')}
          value={accountSearch}
          onChangeText={setAccountSearch}
          placeholder={tUi('searchAccounts')}
          autoCorrect={false}
        />
        <View style={styles.pickerList}>
          {accountChoices
            .filter((a) => {
              const needle = accountSearch.trim().toLocaleLowerCase();
              return !needle || accountDisplayName(a).toLocaleLowerCase().includes(needle);
            })
            .map((a) => {
              const active = accountId === a.id;
              return (
                <Pressable
                  key={a.id}
                  accessibilityRole="radio"
                  accessibilityLabel={accountDisplayName(a)}
                  accessibilityState={{ checked: active }}
                  aria-checked={active}
                  onPress={() => { setAccountId(a.id); setAccountPickerOpen(false); setAccountSearch(''); }}
                  style={({ pressed }) => [
                    styles.pickerRow,
                    {
                      borderColor: theme.cardBorder,
                      backgroundColor: active ? `${a.color}22` : pressed ? theme.backgroundSelected : 'transparent',
                    },
                  ]}>
                  <View style={[styles.accountDot, { backgroundColor: a.color }]} />
                  <ThemedText type="small" style={styles.pickerRowName} numberOfLines={2}>{accountDisplayName(a)}</ThemedText>
                  {active && <Icon name="check" size={18} color={theme.primary} strokeWidth={2.4} />}
                </Pressable>
              );
            })}
        </View>
      </View>
    </BottomSheet>
    </>
  );
}

/**
 * The coin a saved expense drops into the Save button: it falls from above the
 * button onto its top edge, sinks in and fades. The sheet is already closing,
 * so it is drawn where it can still be seen (the Save button the person just
 * pressed) rather than over a category field that may be scrolled away.
 * Decorative and hidden from assistive tech; the toast and the new row say
 * what was saved.
 */
function SaveCoin({ progress }: { progress: Animated.Value }) {
  const paint = useMemo(() => ({
    opacity: progress.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' }),
    transform: [
      { translateY: progress.interpolate({ inputRange: [0, 0.7, 1], outputRange: [-34, 0, 6], extrapolate: 'clamp' }) },
      { scale: progress.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0.55], extrapolate: 'clamp' }) },
    ],
  }), [progress]);
  return <Animated.View testID="add-save-coin" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
    style={[styles.saveCoin, paint]}>
    <CoinToken size={SAVE_COIN} />
  </Animated.View>;
}

const styles = StyleSheet.create({
  saveCoin: { position: 'absolute', top: 0, start: 0, end: 0, alignItems: 'center', pointerEvents: 'none' },
  content: {
    gap: Spacing.three + 4,
  },
  band: { gap: 16 },
  bandAmount: { gap: 2 },
  bandPill: { minHeight: 44, borderRadius: 22, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 },
  underline: { textDecorationLine: 'underline' },
  suggestRow: { gap: 8 },
  segment: {
    flexDirection: 'row',
    borderRadius: 26,
    padding: 4,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.two + 2,
    minHeight: 48,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  reviewSummary: { gap: Spacing.two },
  reviewFacts: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.three, gap: Spacing.three },
  reviewFact: { gap: Spacing.one },
  amountWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  currency: {
    fontSize: 18,
  },
  currencyPicker: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  currencyPickerCopy: { flex: 1, minWidth: 0, gap: 2 },
  amountInput: {
    fontSize: 40,
    fontFamily: Fonts.sansSemi,
    minWidth: 0,
    flexShrink: 1,
    textAlign: 'center',
    padding: 0,
  },
  reviewAmount: { fontSize: 36, fontFamily: Fonts.sansSemi },
  transferChoice: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.three,
  },
  fieldBlock: {
    gap: Spacing.two,
  },
  accountTrigger: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three - 2,
    paddingVertical: Spacing.two,
    borderRadius: Radius.control,
    borderWidth: 1.5,
  },
  accountTriggerName: { flex: 1, minWidth: 0 },
  accountDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  pickerContent: { gap: Spacing.three - 2, maxHeight: 480 },
  pickerList: { gap: 0 },
  pickerRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three - 4,
    paddingHorizontal: Spacing.three - 4,
    paddingVertical: Spacing.two + 2,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  pickerRowName: { flex: 1, minWidth: 0 },
  emptyAccountAction: {
    minHeight: 44,
    alignSelf: 'flex-start',
    justifyContent: 'center',
  },
  keypadEntry: { gap: Spacing.three },
  amountTools: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  // Shrinks beside the currency pill so a long label (Arabic, larger text)
  // wraps instead of running off the band.
  modeToggle: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: Spacing.one,
    flexShrink: 1,
    minWidth: 0,
  },
  chipRowWrap: { gap: Spacing.two },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.two, rowGap: Spacing.two + 2 },
  chipScroll: { gap: Spacing.two, paddingEnd: Spacing.two },
  chipGroup: { gap: Spacing.one, maxWidth: '100%', flexShrink: 1 },
  chip: {
    minHeight: 44,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one + 2,
    paddingHorizontal: Spacing.three - 2,
    borderRadius: 22,
    borderWidth: 1.5,
  },
  chipText: { flexShrink: 1 },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.two,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    borderRadius: Radius.md + 2,
    paddingVertical: Spacing.three + 2,
  },
});
