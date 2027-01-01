import { AppState as RNAppState, I18nManager, Platform } from 'react-native';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { getLocales, useCalendars, useLocales } from 'expo-localization';
import { randomUUID } from 'expo-crypto';
import { isAutomaticFounderProBuild } from '@/lib/founder-pro';
import { isScopedSubscriptionKey } from '@/lib/subscriptions';

import { MoneyLocaleProvider } from '@/hooks/use-ledger-money';
import { appStoreMustBeLive, createStorePauseBoundary } from '@/lib/store-pause';
import {
  createSelection,
  createStoreHandle,
  shallowEqual,
  type PublishingStoreHandle,
  type StoreHandle,
} from '@/lib/store-selection';

import {
  earlierCards,
  markCardsDistinct,
  mergeDuplicateAccounts,
  mergeRenewedCard,
  removeDeclinedTransactions,
  repairCardPaymentAccounts,
  repairDuplicateStatements,
} from '@/lib/accounts';
import { cleanupGeneratedExports } from '@/lib/share-text';
import { cancelLocalSemanticBackgroundWork } from '@/lib/local-semantic-background-policy';
import { isValidBackupState } from '@/lib/backup-validation';
import { isRealISODate } from '@/lib/calendar-date';
import { billsForMonth } from '@/lib/bills';
import {
  applyTransferDecision,
  applyTransferDecisionBatch,
  isTransferCandidate,
  isTransferInertTransaction,
  normalizeTransferLinks,
  reconcileTransfers,
  reconciliationInternalIds,
  transferFingerprint,
  TRANSFER_NORMALIZATION_VERSION,
} from '@/lib/transfer-reconciliation';
import type { TransferDecisionRequest, TransferDecisionBatchRequest } from '@/lib/transfer-reconciliation-types';
import { daysInMonth, getMonthStartDay, monthStartISO, setMonthStartDay as applyMonthStartDay, toISODate, transactionTime } from '@/lib/format';
import { setDateTimeLocale } from '@/lib/date-time-locale';
import { loadAmountPrivacy } from '@/lib/amount-privacy';
import { getThemePreference, setThemePreference as applyThemePreference } from '@/lib/theme-preference';
import { detectLanguage, getLanguage, setLanguage, t } from '@/lib/i18n';
import {
  resolveUiLanguage,
  type LanguagePreference,
} from '@/lib/system-language';
import {
  countryFromDeviceRegions,
  dateOrderForCountry,
  migrateCountryState,
  normalizeCountryCode,
  parserMarketForCountry,
  setActiveCountry,
} from '@/lib/country';
import {
  canSelectMarket,
  detectLaunchMarketFromAlert,
  detectLaunchMarketFromSender,
  getActiveMarket,
  pinnedLedgerCurrencyCode,
  ledgerCurrencyExponent,
  marketCurrencyCode,
  setActiveMarket,
  setLedgerCurrency as setGlobalLedgerCurrency,
} from '@/lib/markets';
import {
  generateSeedAccounts,
  generateSeedCardDues,
  generateSeedTransactions,
  SEED_ACCOUNTS,
  SEED_BILLS,
  SEED_BUDGETS,
} from '@/lib/seed';
import { applyHealPatch, healPatch } from '@/lib/heal';
import {
  guessCategory,
  normalizeServiceName,
  PARSER_BACKFILL_VERSION,
  parseSms,
} from '@/lib/sms-parser';
import { countsInTotals, internalTransferIdsForState, isSpending, liveAccountIds, primeInternalTransferIds } from '@/lib/ledger';
import { accountsLabelledWithBank, sanitizeKnownBanks, singleKnownBank } from '@/lib/known-banks';
import { categorySupportsType, getCategory, readMerchantCategoryOverride, scopedMerchantOverrideKey } from '@/lib/categories';
import { categoryAssignmentAllowed, prepareCustomCategory, sanitizeCustomCategoryCatalog,
  type CreateCustomCategoryResult } from '@/lib/custom-categories';
import { BNPL_CATEGORY_REPAIR_VERSION, bnplRepairNeedsParser, repairBnplCategories } from '@/lib/bnpl-category-repair';
import { rulesOfOldNames } from '@/lib/renamed-shop-rules';
import { canonicalCaptureSourceKey } from '@/lib/capture-source-identity';
import { reconcileReviewSourceBindings, reviewAfterRestore, type ReviewSourceBinding } from '@/lib/review-source-bindings';
import {
  createLedgerPersistence,
  LedgerResetError,
  type LedgerPersistence,
} from '@/lib/ledger-persistence';
import { markLaunchPhase } from '@/lib/launch-performance';
import {
  ledgerMoneySpec,
  ledgerStateHasMoney,
  migrateLegacyLedgerMoney,
  deviceMoneyLocale,
  setDisplayMoneyLocale,
  type LedgerMoneySpec,
} from '@/lib/ledger-money';
import { possibleReviewAccount, reviewInstrumentFor } from '@/lib/review-account';
import { alikeAnswer, askedMoney, nameInTitle, plainAnswer } from '@/lib/review-answer';
import {
  planReviewPromotion,
  reviewPromotionFxNeed,
  recordedPaymentBinding,
  walletDuplicateBinding,
  type PromoteReviewAlertInput,
  type ReviewPromotionFailure,
} from '@/lib/review-promotion';
import {
  applePayAccountOfRecordedDuplicate,
  applePayCardOfReview,
  applePayReceiptOfRecordedDuplicate,
  currentApplePayCardLinks,
  forgetApplePayCardLink,
  holdsApplePayReceipt,
  normalizeApplePayCardLinks,
  planLinkedApplePayPosts,
  rememberApplePayCardLink,
  type ApplePayReceiptBinding,
  type LinkedApplePayOptions,
} from '@/lib/apple-pay-card-links';
import {
  admitPreparedReviewAlerts,
  recordPossibleDuplicatesPosted,
  recordRemovedNotificationObservations,
  type ReviewAdmissionMode,
  reviewRetentionReceipts,
  reviewClaimSourceKeys,
  type ReviewStageReceipt,
  emptyAlertReviewTray,
  normalizeAlertReviewTray,
  stripReviewShareCandidates,
  resolveReviewAlert as resolveAlertReviewItem,
  type ReviewEntry,
  isPossibleTransactionReview,
  isUniversalReviewAlert,
  type PossibleTransactionSource,
  type ReviewResolutionOutcome,
  waitingReviews,
} from '@/lib/alert-review-tray';
import { accountBalanceFils, isCapturedRow } from '@/lib/balances';
import { applyBillEdit, type BillEdit } from '@/lib/money-places';
import { mergeImportedCardDues } from '@/lib/cards';
import { announcedAmount, APPLE_PAY_REVIEW_SOURCE_KEY, isStatementCaptureSource, reconcileCaptureDuplicates, withoutCaptureText } from '@/lib/dedupe';
import { reconcilePaymentFlows } from '@/lib/payment-flow';
import {
  applyMaterializedImportBatch,
  assertImportBatchMoney,
  materializeImportBatch,
  type MaterializedImportBatch,
} from '@/lib/ledger-import';
import { migrateLegacyState, stateStorage } from '@/lib/state-storage';
import {
  emptyPrivateAlertFormatStore,
  isValidPrivateAlertFormatStore,
  normalizePrivateAlertFormatStore,
  PRIVATE_ALERT_FORMAT_MAX_TEMPLATES,
  removePrivateAlertFormat,
  type ConfirmedLayoutFormat,
  type LayoutAnswer,
  type PrivateAlertFormat,
  type PrivateAlertFormatStore,
  type StoredAlertFormat,
} from '@/lib/private-alert-formats';
import {
  activatePrivateAlertFormats,
  answerWaitingByLayout,
  canSavePrivateAlertFormat,
  confirmAlertLayout,
  erasePrivateAlertFormatKey,
  invalidatePrivateAlertFormats,
  matchingPrivateAlertFormats,
  prepareTaughtPrivateAlertFormat,
} from '@/lib/private-alert-format-runtime';
import { buildPrivateTeachingInput, privateTeachingChoices } from '@/lib/private-alert-teaching';
import type { LayoutDraft } from '@/lib/confirmed-layout';
import { emptyTemplateInductionStore, normalizeTemplateInductionStore } from '@/lib/template-induction';
import {
  activateTemplateInduction,
  activeTemplateInduction,
  applyTemplateInductionUpdate,
  forgetLearnedFormats,
  invalidateTemplateInduction,
  labelTemplateInduction,
  linkTaughtTemplateInduction,
  rejectTemplateInduction,
  setTemplateInductionPersister,
  type TemplateInductionUpdate,
} from '@/lib/template-induction-runtime';
import type { UniversalMoney } from '@/lib/universal-types';
import { activateSharedAlertFormats } from '@/lib/shared-alert-format-active';
import { setAlertFormatSharingActive, mayPrepareSharedFormat, whileSavingFormatChoice } from '@/lib/shared-alert-format-share';
import { eraseSharingCredential } from '@/lib/shared-alert-format-submit';
import { demoteLibraryRows, emptyFormatLibraryStore, normalizeFormatLibraryStore } from '@/lib/format-library';
import {
  activateFormatLibrary, applyFormatLibrarySync, eraseFormatLibraryInstallSecret, FORMAT_LIBRARY_URL, invalidateFormatLibrary,
  type FormatLibrarySyncResult,
} from '@/lib/format-library-runtime';
import {
  abortUsageUploads, budgetUsage, clearedUsageCounts, dropUsageDays, emptyUsageCountsStore, finishProgress, stageProgress, normalizeUsageCountsStore, personUsage,
  recordedUsage, reviewPromotionUsage, stampUsageAttempt, transactionsUsage, usageCountsAllowed, type UsageDelta,
} from '@/lib/usage-counts';
import {
  emptySharedAlertFormatState,
  normalizeSharedAlertFormatState,
} from '@/lib/shared-alert-format-sync';
import type { SharedAlertFormat } from '@/lib/shared-alert-formats';
import {
  setBestEffortAutoPostEnabled,
  tombstonesForRemoved,
} from '@/lib/best-effort-autopost';
import {
  recordStorageFailure,
  storageReadFailureMayRetry,
  type StorageFailure,
  type StorageOp,
} from '@/lib/storage-diagnostics';
import { waitForAndroidBackgroundCaptureIdle } from '@/lib/android-live-background-api';
import { bankNotificationAdmissionExpiresAt } from '@/lib/trusted-bank-notification-packages';
import { overrideAppliesTo } from '@/lib/uncategorised';
import { applyBillAliasToTransactions, billAliasKey, validBillAlias } from '@/lib/bill-alias';
import { DELETIONS_KEPT_SINCE_PARSER, forgetDeletedCaptures, normalizeDeletedCaptures, rememberDeletedCaptures } from '@/lib/deleted-captures';
import { backupFileTime } from '@/lib/backup-reminder';
import {
  createHistoryImportProgress,
  historyImportIncomplete,
  requestHistoryImportRun,
  normalizeHistoryImportProgress,
  type HistoryImportProgress,
} from '@/lib/history-import';
import { applyInboxCatchUp, displacedFromReview, normalizeInboxCatchUp } from '@/lib/inbox-catch-up';
import type { FxUpdate } from '@/lib/fx';
import { cachedReferenceQuote, loadReferenceQuote } from '@/lib/fx-rates';
import {
  buildDeferredOnboardingPlan,
  mergeDeferredOnboardingPlan,
  normalizePreferredName,
  onboardingIncomeBasis,
} from '@/lib/onboarding';

import {
  isLocalCaptureQualificationCandidate,
  mergeIosCaptureWarningState,
  mergeLocalCaptureQualifications,
  normalizeIosCaptureWarningState,
  normalizeLocalCaptureQualifications,
  sanitizeGoalIds,
  type Account,
  type AndroidCaptureSources,
  type AppState,
  type ApplePayCardLink,
  type Bill,
  type BillAlias,
  type Budget,
  type CardDue,
  type CategoryId,
  type CustomCategory,
  type CustomCategoryId,
  type Goal,
  type GoalId,
  type ImportBatchInput,
  type IosCaptureWarningState,
  type LocalCaptureDeclineQualificationMapping,
  type LocalCaptureQualificationCandidate,
  type LocalCaptureQualificationReceipt,
  type LocalCaptureReviewQualificationCandidate,
  type OnboardingPlanPreferences,
  type OnboardingProfile,
  type ProConfirmation,
  type Transaction,
  type TransactionType,
  type StatementCoverageEntry,
} from '@/lib/types';
import { clearWidgetSnapshot, setAppPrivacy } from '../../modules/wafra-widgets';
import { removeStoredLogoSearchResults, setLogoLookupsAllowed } from '@/lib/logo-cache-lifecycle';
import { invalidateWidgetSnapshotSync, requestWidgetSnapshotSync } from '@/lib/widget-sync';
import { settleConfirmedAlert } from '@/lib/wallet-tap-pairs';

export type { ImportBatchInput } from '@/lib/types';

export class ClearAllError extends Error {
  readonly stage: 'erase' | 'initialize' | 'cleanup';
  readonly original: unknown;

  constructor(stage: 'erase' | 'initialize' | 'cleanup', original: unknown) {
    super(stage === 'erase'
      ? 'The encrypted ledger could not be erased.'
      : stage === 'initialize'
        ? 'The ledger was erased but secure storage could not be reinitialized.'
        : 'The ledger was erased but auxiliary captured data could not be cleared.');
    this.name = 'ClearAllError';
    this.stage = stage;
    this.original = original;
  }
}

export class ReviewPromotionError extends Error {
  readonly reason: ReviewPromotionFailure;
  /** 'possible-duplicate': the stored row this may already be, when it is not an Apple Pay one. */
  readonly transactionId?: string;

  constructor(reason: ReviewPromotionFailure, transactionId?: string) {
    super(`Review alert could not be added: ${reason}`);
    this.name = 'ReviewPromotionError';
    this.reason = reason;
    this.transactionId = transactionId;
  }
}

export type StorageRecoveryState =
  | 'preserved'
  | 'erased-initialize'
  | 'erased-cleanup'
  | null;

const STORAGE_KEY = 'wafra/state/v1';
// Keep the grant separate from ledger JSON. Older builds could carry unknown
// fields from an edited backup into that JSON. Erase destroys both together.
const PRODUCT_ACTIVITY_KEY = `${STORAGE_KEY}:product-activity:v1`;
const PRODUCT_ACTIVITY_NATIVE = Platform.OS === 'android' || Platform.OS === 'ios';
/**
 * Version of launch-only persisted cleanup after parser/account migration.
 * Bump when removeDeclinedTransactions, capture dedupe, or payment-flow
 * reconciliation changes in a way that needs one full existing-ledger pass.
 */
// 2: payment-flow folds a biller's own receipt into the bank's row for the
// same payment, so stored e&-style duplicates fold once at launch.
export const HYDRATION_FINALIZE_VERSION = 2;

const EMPTY_STATE: AppState = {
  privateAlertFormats: emptyPrivateAlertFormatStore(),
  templateInduction: emptyTemplateInductionStore(),
  usageCounts: emptyUsageCountsStore(),
  formatLibrary: emptyFormatLibraryStore(),
  // Undefined means the user has never consented to contributing bank wording.
  sharedAlertFormats: emptySharedAlertFormatState(),
  customCategories: [],
  hydrated: false,
  ledgerMoney: null,
  reviewTray: emptyAlertReviewTray(),
  localCaptureQualifications: [],
  iosCaptureWarning: null,
  accounts: [],
  transactions: [],
  budgets: [],
  bills: [],
  cardDues: [],
  statementCoverage: [],
  goals: [],
  onboardingPlan: null,
  onboardingProfile: null,
  onboardingCurrencyEvidence: null,
  merchantOverrides: {},
  billAliases: {},
  accountHints: {},
  trustedNotificationPackages: [],
  notSubscriptions: [],
  cancelledSubscriptions: {},
  lastScanTs: 0,
  historyImport: null,
  onboarded: false,
  userName: 'there',
  appLock: false,
  onlineLogosEnabled: false,
  hideWidgetAmountsWhenLocked: true,
  monthStartDay: 1,
  themePreference: 'system',
  pro: false,
  founderPro: false,
  privateMode: false,
  shareProductActivity: false,
  captureOptOut: false,
  // iPhone notifications start off. Onboarding turns this on only after the
  // user explicitly grants visible notification permission; Android keeps its
  // existing default because this launch fix is specific to the iOS consent
  // gap and should not silently change Android behaviour.
  dailySummary: Platform.OS === 'ios' ? false : true,
  trialStartTs: 0,
  marketId: '',
  country: '',
  language: '',
  languagePreference: 'system',
  knownBanks: [],
};

/** The phone's Region, preferring expo-localization (iOS keeps Region apart from language). */
function deviceCountry(): string {
  let region: string | null | undefined;
  let locale: string | undefined;
  try { region = getLocales()[0]?.regionCode; } catch { region = null; }
  try { locale = Intl.DateTimeFormat().resolvedOptions().locale; } catch { locale = undefined; }
  return countryFromDeviceRegions([region, locale]);
}

let idCounter = 0;
function makeId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now()}-${idCounter}-${Math.floor(Math.random() * 1e6)}`;
}

function mapTransactionsPreservingIdentity(
  transactions: Transaction[],
  mapper: (transaction: Transaction) => Transaction,
): Transaction[] {
  let changed = false;
  const next = transactions.map((transaction) => {
    const mapped = mapper(transaction);
    if (mapped !== transaction) changed = true;
    return mapped;
  });
  return changed ? next : transactions;
}

/**
 * Mark each bank alert with the Apple Pay receipt it also stands for. One
 * receipt per alert and only on a row that is still a plain bank alert: the
 * first binding for a row wins, and a row that already holds a receipt (or
 * is itself a Wallet row) keeps what it has. Returns the same array when
 * nothing changes.
 */
function withApplePayReceipts(
  transactions: Transaction[],
  bindings: readonly ApplePayReceiptBinding[] | undefined,
): Transaction[] {
  const receipts = new Map<string, string>();
  for (const binding of bindings ?? []) {
    if (!receipts.has(binding.id) && APPLE_PAY_REVIEW_SOURCE_KEY.test(binding.applePayReceiptKey)) {
      receipts.set(binding.id, binding.applePayReceiptKey);
    }
  }
  if (receipts.size === 0) return transactions;
  let changed = false;
  const next = transactions.map((transaction) => {
    const receipt = receipts.get(transaction.id);
    if (!receipt || transaction.source !== 'sms' || holdsApplePayReceipt(transaction)) return transaction;
    changed = true;
    return { ...transaction, applePayReceiptKey: receipt };
  });
  return changed ? next : transactions;
}

function sortTxs(transactions: Transaction[]): Transaction[] {
  let alreadySorted = true;
  for (let index = 1; index < transactions.length; index += 1) {
    if (transactions[index - 1].date < transactions[index].date) {
      alreadySorted = false;
      break;
    }
  }
  return alreadySorted
    ? transactions
    : [...transactions].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** The real day of a row whose date does not exist, or null when nothing on it says. */
function dayFromOwnClock(row: Transaction): string | null {
  const clock = transactionTime(row);
  const day = clock && toISODate(clock);
  if (isRealISODate(day)) return day;
  // Typed in by hand, so there is no bank clock. Keep the month the person
  // wrote when it exists: "2026-02-30" was meant for the end of February.
  const month = row.date.slice(0, 7);
  if (isRealISODate(`${month}-01`)) {
    const nearest = Math.min(Math.max(Number(row.date.slice(8)), 1), daysInMonth(month));
    return `${month}-${String(nearest).padStart(2, '0')}`;
  }
  // Otherwise the id still holds the moment the payment was added (`makeId`).
  const added = /^tx-(\d{13})-/.exec(row.id);
  return added ? toISODate(new Date(Number(added[1]))) : null;
}

/**
 * Edit once took any digits in the right shape, so a payment could be saved on
 * "2026-13-45". It then belonged to no month, and one such row made the whole
 * backup impossible to restore. Give it its own day back and leave every other
 * row, and every other kind of bad date, exactly as it is.
 */
export function repairImpossibleDates(transactions: Transaction[]): Transaction[] {
  // Rows are stored by date, so each day needs only one check.
  let real = '';
  const repaired = mapTransactionsPreservingIdentity(transactions, (row) => {
    if (row.date === real) return row;
    if (isRealISODate(row.date)) {
      real = row.date;
      return row;
    }
    const date = /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? dayFromOwnClock(row) : null;
    return date ? { ...row, date } : row;
  });
  return repaired === transactions ? transactions : sortTxs(repaired);
}

/**
 * Insert one row into a newest-first ledger with exactly the result of
 * `sortTxs([row, ...transactions])`, without re-sorting 10k-20k rows.
 *
 * That stable sort keeps the prepended row ahead of every existing row with
 * the same date, so the row lands before the first existing row whose date is
 * not newer. The shortcut applies only when the existing ledger is already
 * ordered; anything else falls back to the full stable sort, whose answer
 * would also reorder existing rows.
 */
function insertSortedTransaction(row: Transaction, transactions: Transaction[]): Transaction[] {
  // The comparator's answer for a non-string date is not a total order the
  // binary search can reproduce; restored/legacy data takes the exact sort.
  if (typeof row.date !== 'string' || transactions.some((transaction) => typeof transaction.date !== 'string')) {
    return sortTxs([row, ...transactions]);
  }
  for (let index = 1; index < transactions.length; index += 1) {
    if (transactions[index - 1].date < transactions[index].date) return sortTxs([row, ...transactions]);
  }
  let low = 0;
  let high = transactions.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (transactions[middle].date > row.date) low = middle + 1;
    else high = middle;
  }
  const next = transactions.slice(0, low);
  next.push(row);
  for (let index = low; index < transactions.length; index += 1) next.push(transactions[index]);
  return next;
}

function applyTransactionEdit(transaction: Transaction, patch: Partial<Transaction>): Transaction {
  // `titleEdited` is the narrow half of `userEdited`: the user replaced the
  // parser's SHOP NAME, as opposed to correcting an amount, a date or an
  // account. Parser-coverage measurement needs that distinction — a hand-typed
  // name must never be scored as a parser naming success, and a row whose date
  // was fixed must not be dropped from the measurement for it.
  const renamed = patch.title !== undefined && patch.title !== transaction.title;
  // Funding comes from an independently observed debit. The editor cannot
  // manufacture it or carry it over to a different payment.
  const { cashOutAccountId: _funding, cashOutDate: _day, cashOutTs: _clock, cardPaymentNotifications: _observations,
    notificationObservationId: _receipt, manualStatementDueDate: _statement, ...changes } = patch;
  // userEdited pins the row: nothing re-parsed may overwrite it later.
  const edited: Transaction = renamed || transaction.titleEdited
    ? { ...transaction, ...changes, userEdited: true, titleEdited: true }
    : { ...transaction, ...changes, userEdited: true };
  // "4.50", and 5.40 with the tip: the other copies of the message, and the tap, still say 4.50.
  if (edited.amountFils !== transaction.amountFils && transaction.source === 'sms' && !isStatementCaptureSource(transaction.captureSource)) {
    const announced = announcedAmount(transaction);
    if (announced === edited.amountFils) delete edited.announcedFils; else edited.announcedFils = announced;
  }
  if ((transaction.cashOutAccountId !== undefined || transaction.cashOutDate !== undefined ||
       transaction.manualStatementDueDate !== undefined) &&
      (edited.amountFils !== transaction.amountFils || edited.type !== transaction.type ||
       edited.accountId !== transaction.accountId || edited.date !== transaction.date ||
       edited.source !== transaction.source ||
       Boolean(edited.isTransfer) !== Boolean(transaction.isTransfer) ||
       edited.cardPaymentSide !== transaction.cardPaymentSide || edited.paymentFlowSide !== transaction.paymentFlowSide)) {
    const { cashOutAccountId: _account, cashOutDate: _date, cashOutTs: _debitClock,
      manualStatementDueDate: _selectedCycle, ...detached } = edited;
    return detached;
  }
  return edited;
}

/**
 * Automatic repairs may discard a poorer duplicate, but they must never
 * rewrite or discard the row the user chose to correct. Restore those rows
 * from the exact objects that entered the migration, including optional
 * fields that a duplicate merge could otherwise add or remove.
 */
export function preserveUserEditedTransactions(
  original: Transaction[],
  migrated: Transaction[],
): Transaction[] {
  const pinned = new Map(original.filter((t) => t.userEdited).map((t) => [t.id, t]));
  if (pinned.size === 0) return migrated;

  const restoredIds = new Set<string>();
  let changed = false;
  const restored = migrated.map((t) => {
    const exact = pinned.get(t.id);
    if (!exact) return t;
    restoredIds.add(t.id);
    if (exact !== t) changed = true;
    return exact;
  });
  for (const [id, exact] of pinned) {
    if (restoredIds.has(id)) continue;
    restored.push(exact);
    changed = true;
  }
  // Persistence uses transaction-array identity as its cheap "did rows change?"
  // signal. A ledger containing any user-edited row must not manufacture a new
  // array on every hydrate when the exact edited objects are already present.
  return changed ? restored : migrated;
}

/** Conservative persisted-capture cleanup shared by every hydration path. */
export function finalizeHydrationTransactions(
  transactions: Transaction[],
  authoritativeOriginal: Transaction[] = transactions,
): Transaction[] {
  return sortTxs(
    preserveUserEditedTransactions(
      authoritativeOriginal,
      reconcilePaymentFlows(reconcileCaptureDuplicates(transactions)),
    ),
  );
}

/** Payer evidence shared with the parser's anonymous-income policy. */
const PERSISTED_INCOME_ORIGINATOR_RE =
  /b\/o\b|\b(?:l\.?l\.?c|ltd\b|limited\b|fze|fzco|dmcc|plc\b|inc\b)/i;

/**
 * Upgrade persisted data whose meaning became clearer in newer parsers.
 *
 * Every transaction transform explicitly treats `userEdited` as immutable.
 * The final hydration reducer protects it again around account repair and
 * conservative capture reconciliation, so this contract does not depend on
 * every future migration author remembering every downstream transform.
 */
interface PersistedMigrationOptions {
  reuseCompletedReparse?: boolean;
  /**
   * The state is a backup whose rows were already repaired by the build that
   * wrote it (see `backupRowsAreFinal`). A restore then gives back exactly the
   * rows that were saved instead of re-running the parser repairs over them.
   */
  restoreRowsExactly?: boolean;
}

/** Drafts are never stored; a validated (Teach screen), taught (Review) or induced (balance-proven) format is. */
const storedPrivateFormat = (format: StoredAlertFormat): boolean =>
  format.status === 'validated' || format.status === 'taught' || format.status === 'induced';

/**
 * "A correction or undo un-learns it": the formats that added these rows,
 * removed from the device. Returns the same store when none did.
 */
const unlearnFormatsOf = (state: AppState, rows: readonly Transaction[]): PrivateAlertFormatStore | undefined => {
  const ids = new Set(rows.flatMap((row) => row.learnedFormatId ? [row.learnedFormatId] : []));
  const current = state.privateAlertFormats;
  if (ids.size === 0 || !current?.templates.some((format) => ids.has(format.id))) return current;
  return { version: 1, templates: current.templates.filter((format) => !ids.has(format.id)) };
};
/**
 * The same un-learning for balance-proven templates: every template linked
 * to those formats (taught or induced) never auto-adds again, and an induced
 * format of the same layout goes with the taught one.
 */
const unlearnInductionOf = (state: AppState, rows: readonly Transaction[]): Pick<AppState, 'privateAlertFormats' | 'templateInduction' | 'formatLibrary'> => {
  const ids = new Set(rows.flatMap((row) => row.learnedFormatId ? [row.learnedFormatId] : []));
  return { ...forgetLearnedFormats({ privateAlertFormats: unlearnFormatsOf(state, rows), templateInduction: state.templateInduction }, ids,
    state.privateAlertFormats),
    // A shared-library pattern whose row was undone or corrected is demoted, and a vote is queued.
    formatLibrary: demoteLibraryRows(state.formatLibrary, rows) };
};

export function migratePersistedState(
  parsed: Partial<Omit<AppState, 'hydrated'>>,
  options?: PersistedMigrationOptions,
): Partial<Omit<AppState, 'hydrated'>> {
  // Captured before any transform runs; see the transfer-receipt check by the
  // return, which uses it to tell "these are still the stored rows" from
  // "these have been rewritten under a receipt that predates them".
  const loadedTransactions = parsed.transactions;
  if (parsed.transactions) parsed.transactions = repairImpossibleDates(parsed.transactions);
  const privateFormats = normalizePrivateAlertFormatStore(parsed.privateAlertFormats);
  parsed.privateAlertFormats = { ...privateFormats, templates: privateFormats.templates.filter(storedPrivateFormat) };
  parsed.templateInduction = normalizeTemplateInductionStore(parsed.templateInduction);
  parsed.usageCounts = normalizeUsageCountsStore(parsed.usageCounts);
  if (typeof parsed.shareUsageCounts !== 'boolean') delete parsed.shareUsageCounts;
  delete parsed.shareProductActivity;
  parsed.formatLibrary = normalizeFormatLibraryStore(parsed.formatLibrary);
  if (typeof parsed.shareMessagePatterns !== 'boolean') delete parsed.shareMessagePatterns;
  if (typeof parsed.shareAlertFormatsV1 !== 'boolean') {
    delete parsed.shareAlertFormatsV1;
    if (parsed.shareAlertFormats === false) parsed.shareAlertFormatsV1 = false;
  }
  delete parsed.shareAlertFormats;
  parsed.sharedAlertFormats = normalizeSharedAlertFormatState(parsed.sharedAlertFormats);
  parsed.ledgerMoney = migrateLegacyLedgerMoney(parsed);
  parsed.reviewTray = normalizeAlertReviewTray(parsed.reviewTray, Date.now());
  if (parsed.shareAlertFormatsV1 === false || parsed.privateMode === true) {
    parsed.reviewTray = stripReviewShareCandidates(parsed.reviewTray);
  }
  parsed.localCaptureQualifications = normalizeLocalCaptureQualifications(
    parsed.localCaptureQualifications,
    Date.now(),
  );
  parsed.iosCaptureWarning = normalizeIosCaptureWarningState(parsed.iosCaptureWarning);
  parsed.knownBanks = sanitizeKnownBanks(parsed.knownBanks);
  parsed.applePayCardLinks = normalizeApplePayCardLinks(parsed.applePayCardLinks);
  parsed.trustedNotificationPackages = Array.isArray(parsed.trustedNotificationPackages)
    ? [...new Set(parsed.trustedNotificationPackages.filter((value): value is string =>
        typeof value === 'string' && value.length <= 255 &&
        /^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$/.test(value),
      ))].slice(-64)
    : [];
  markLaunchPhase('ledger-metadata-complete');
  // `hydrationReparseKey` is the durable receipt that this exact parser/market
  // already repaired the persisted rows. Build 261 still ran the row-local
  // migration below on EVERY launch even when this receipt was current. On a
  // real 14.7k-row ledger that single unnecessary pass cost ~1.1 seconds of
  // foreground JS before Home could render.
  //
  // Trust only the exact revision-2 receipt here. The compatibility logic
  // later in this function may accept an older revision-1 receipt for raw-SMS
  // reparsing, but revision 1 never promised that all row-local transforms had
  // completed. Backup restore never trusts a receipt carried in the file: a
  // backup written before Wafra 1.0.0 is normalized by the receiving build, and
  // one written by 1.0.0 or later is restored exactly as saved because its own
  // build already ran these repairs (`restoreRowsExactly`, issue #262).
  const grammarMarketId = parsed.marketId ?? getActiveMarket().id;
  const reparseKey = JSON.stringify([2, PARSER_BACKFILL_VERSION, grammarMarketId]);
  const persistedRowRepairsAreCurrent = options?.restoreRowsExactly === true ||
    (options?.reuseCompletedReparse === true && parsed.hydrationReparseKey === reparseKey);
  // A merchant rule is keyed on the TITLE, and the parser renames titles.
  //
  // `normalizeServiceName` is how one shop stops arriving under six spellings,
  // and every release adds to it — a2838e4 alone added Shein, Dr. Vranjes,
  // Foot Locker and M.H. Alshaya, which is to say it changed the title the
  // parser produces for messages ALREADY on users' phones. The retitle below
  // then rewrites those rows, and the rule the user set under the old spelling
  // is left keyed on a string nothing carries any more. Three things break at
  // once, and none of them is visible:
  //
  //  - the pin stops reaching the row, so heal — which now runs on pinned rows
  //    at all, since `setMerchantOverride` rightly no longer stamps
  //    `userEdited` — finds the parser's answer disagreeing with the stored
  //    one and overwrites the user's category with it;
  //  - `parserCoverage` keys `decided` on `merchantOverrides[title]`, so the
  //    row moves out of "the user answered this" and into "the parser got it
  //    right" — the user's own answer credited to us, which is precisely the
  //    laundering c79a2d6 was written to remove;
  //  - and every FUTURE message from that shop misses the rule, so the
  //    screen's promise ("future imports from {merchant} will use this
  //    category") quietly stops being true.
  //
  // The fix is to move the rule with the merchant rather than to defend the
  // row: a pin on "www.shein.com" IS a pin on Shein, because the same
  // canonicalisation that renamed the row maps the key onto the same name.
  // Keyed on the merchant, the rule reaches the retitled rows, the new rows,
  // and the coverage figure, all three, without a per-row marker that only
  // rows already in the ledger could ever carry.
  //
  // ADDITIVE AND IDEMPOTENT. The old key is kept — a rescan of an old message
  // can still produce the old title, and `isCandidate` reads the map to decide
  // it has already asked about that merchant — and an existing answer under
  // the canonical key is never overwritten, so a user who has pinned "Shein"
  // directly keeps the answer they gave last. Runs before the transaction
  // transforms below because the retitle, the re-file and the reparse all read
  // this map.
  //
  // AND IT MOVES ONLY ON EVIDENCE ABOUT THIS KEY. `SERVICE_NAMES` matches on
  // substrings, by design — that is how one shop stops arriving under six
  // spellings — so "Shein Wholesale" canonicalises to Shein and "Claudes
  // Diner" to Claude. Run over a TITLE that is what already happens, one row
  // at a time, and the row is in front of the user. Run over a RULE it decides
  // the category of every future row from a merchant the user never named.
  //
  // THE EVIDENCE HAS TO BE ABOUT THE KEY, WHICH IS THE MISTAKE THIS BLOCK MADE
  // ONCE. It used to accept "some parser-owned row is titled with the CANONICAL
  // name" as licence to move `key` there. That is not evidence about `key` at
  // all — it says a genuine Claude row exists, which is the normal case, not a
  // coincidence. So any hand-typed key containing a `SERVICE_NAMES` substring
  // was re-keyed onto the canonical name as soon as the ledger held a real row
  // under it: "claudes diner" → Dining silently re-filed the Claude
  // subscription, removed it from the categorise screen ("already asked"),
  // took every future charge, and had `parserCoverage` report the user had
  // answered for a merchant they never pinned.
  //
  // Two kinds of evidence connect `key` to the canonical name, and nothing
  // else does:
  //
  //  1. A parser-owned row is titled `key` RIGHT NOW. The parser produced that
  //     string, and the retitle below is about to rename it. Direct.
  //  2. The rename already happened in an earlier launch, and a parser-owned
  //     row titled with the canonical name still carries a `raw` message
  //     containing `key`. The message is where the old descriptor came from,
  //     so this links the two strings rather than merely observing both.
  //
  // And a refusal that overrides both: if ANY row carrying `key` is not the
  // parser's — hand-entered, `userEdited`, `titleEdited` — the key is a name
  // the user has written and nothing licenses moving it. `titleEdited` alone
  // cannot carry this: it is a new field, so a row retitled by hand before it
  // existed carries only `userEdited`, which is exactly the shape of the case
  // this refuses.
  //
  // WHAT IS STILL NOT REPAIRED, stated because the last version of this
  // comment claimed more than it did. A ledger already retitled by a release
  // between a2838e4 and this one, whose rows heal then stripped of `raw` (or
  // that never had `raw`, on iOS), has no surviving link between the old key
  // and the new title. Tier 2 finds nothing and the pin stays orphaned: the
  // row keeps whatever category it has and future rows from that shop miss the
  // rule. That is a real loss, and it is the lesser one — the alternative is a
  // rule the user never set, applied silently and permanently to every future
  // charge. A refusal degrades to "the app asks again", which is visible; an
  // invented pin is not. Nothing sound can be reconstructed from a link that
  // two earlier passes destroyed, and a breadcrumb written from here forward
  // cannot reach backwards into it — see the report on 04d6d22.
  //
  // ONE CANONICAL NAME, TWO SPELLINGS, TWO ANSWERS. "One shop pinned under six
  // spellings" is the premise of this whole block, so two keys landing on the
  // same canonical name is expected input, not a corner. Iterating and taking
  // the first writer let JSON key order decide it, which is the order they were
  // first pinned — the OLDER answer winning. There is no timestamp on an
  // override to order by, and a row's `date` is when the shop was visited, not
  // when the user answered, so it cannot stand in for one. So: if the competing
  // keys agree, move the agreed category; if they disagree, move nothing and
  // leave both old keys working. The merchant then has no rule under its new
  // name, reappears on the categorise screen, and the user is asked once —
  // which is the only thing here that actually knows which answer they meant.
  if (parsed.merchantOverrides) {
    const rows = parsed.transactions ?? [];
    const titleOf = (t: Transaction) => t.title.trim().toLowerCase();
    const parserOwned = (t: Transaction) =>
      t.source === 'sms' && !t.userEdited && !t.titleEdited;
    // Every rule below asks "which rows carry this title?". Answering that by
    // scanning the whole ledger once per rule (and lowercasing every title each
    // time) made this launch step cost rules x rows; on a big ledger with many
    // merchant rules that is millions of string operations before Home can
    // render. One lowercased-title index answers each question from its own
    // bucket, in the same row order, with identical results. Built on first use
    // (as the old scans were), so a rule set that never reaches a lookup still
    // never reads a title.
    let rowsByTitle: Map<string, Transaction[]> | null = null;
    const rowsTitled = (title: string): Transaction[] => {
      if (rowsByTitle === null) {
        rowsByTitle = new Map();
        for (const t of rows) {
          const title = titleOf(t);
          const bucket = rowsByTitle.get(title);
          if (bucket) bucket.push(t);
          else rowsByTitle.set(title, [t]);
        }
      }
      return rowsByTitle.get(title) ?? [];
    };
    const rawLower = new Map<Transaction, string>();
    const rawContains = (t: Transaction, needle: string): boolean => {
      if (typeof t.raw !== 'string') return false;
      let lower = rawLower.get(t);
      if (lower === undefined) {
        lower = t.raw.toLowerCase();
        rawLower.set(t, lower);
      }
      return lower.includes(needle);
    };

    // EVERY key that would land on this canonical name votes, whether or not
    // the ledger has evidence for it. A key with no rows left behind it is not
    // a key that has been ruled out — it is one nothing is known about, and
    // dropping it from the vote for lack of evidence hands the canonical name
    // to whichever competing key still has rows, which is "the older answer
    // wins" again in a narrower form. Evidence decides whether the group moves
    // AT ALL; agreement decides what it moves.
    const claims = new Map<string, { categories: Set<CategoryId>; evidenced: boolean }>();
    for (const [key, category] of Object.entries(parsed.merchantOverrides)) {
      const scope = key.match(/^(income|expense):/)?.[1] as TransactionType | undefined;
      const merchantKey = scope ? key.slice(scope.length + 1) : key;
      const canonical = normalizeServiceName(merchantKey);
      if (!canonical) continue;
      const canonicalMerchant = canonical.trim().toLowerCase();
      const canonicalKey = scope ? scopedMerchantOverrideKey(canonicalMerchant, scope) : canonicalMerchant;
      if (canonicalKey === key) continue;
      // An answer the user gave under the canonical name themselves is the
      // most recent thing they said about it, and outranks any re-key.
      if (parsed.merchantOverrides[canonicalKey] !== undefined) continue;

      const under = rowsTitled(merchantKey).filter((t) => !scope || t.type === scope);
      const evidenced =
        // The user has written this name, so it is theirs however it
        // canonicalises. Not evidence — and it still votes, because refusing
        // is cheap and a rule the user never set is not.
        !under.some((t) => !parserOwned(t)) &&
        (under.length > 0 ||
          rowsTitled(canonicalMerchant).some(
            (t) =>
              parserOwned(t) &&
              (!scope || t.type === scope) &&
              rawContains(t, merchantKey),
          ));

      const claim = claims.get(canonicalKey);
      if (claim) {
        claim.categories.add(category);
        claim.evidenced ||= evidenced;
      } else {
        claims.set(canonicalKey, { categories: new Set([category]), evidenced });
      }
    }

    const settled = [...claims]
      .filter(([, c]) => c.evidenced && c.categories.size === 1)
      .map(([canonicalKey, c]) => [canonicalKey, c.categories] as const);
    if (settled.length > 0) {
      const rekeyed = { ...parsed.merchantOverrides };
      for (const [canonicalKey, cats] of settled) {
        rekeyed[canonicalKey] = [...cats][0];
      }
      parsed.merchantOverrides = rekeyed;
    }
  }

  markLaunchPhase('ledger-overrides-complete');
  if (parsed.transactions && !persistedRowRepairsAreCurrent) {
    // Hydration used to walk the complete ledger once for every historical
    // repair below. On a real 15k-row phone that meant seven full JS passes
    // before Home could render. Keep the exact same ordered semantics, but run
    // all row-local transforms inside one identity-preserving pass.
    // Titles repeat heavily (one merchant, hundreds of rows), and both lookups
    // below are pure functions of their string arguments under the market pack
    // that is live for this whole synchronous pass. Memoising them for this
    // pass only turns ~150 regex tests per row into one per distinct title;
    // nothing is retained after the migration returns.
    const serviceNames = new Map<string, string | null>();
    const canonicalServiceName = (title: string): string | null => {
      let canonical = serviceNames.get(title);
      if (canonical === undefined) {
        canonical = normalizeServiceName(title);
        serviceNames.set(title, canonical);
      }
      return canonical;
    };
    const guessedExpenseCategories = new Map<string, CategoryId>();
    const guessExpenseCategory = (title: string): CategoryId => {
      let category = guessedExpenseCategories.get(title);
      if (category === undefined) {
        category = guessCategory(title, 'expense', undefined, title);
        guessedExpenseCategories.set(title, category);
      }
      return category;
    };
    parsed.transactions = mapTransactionsPreservingIdentity(parsed.transactions, (original) => {
      if (original.userEdited || original.source !== 'sms') return original;
      let t = original;

      if (/^\d{4,6}[Xx*•]{2,}\d{4}/.test(t.title)) {
        t = { ...t, title: 'Card payment', isTransfer: true, category: 'other' as const };
      }

      // Income mis-filed into spending categories (a Talabat payout is
      // revenue, not dining): re-file as business/salary.
      if (t.type === 'income' && !['salary', 'business', 'other'].includes(t.category)) {
        t = { ...t, category: 'business' as const };
      }

      // Unify service descriptors so ChatGPT/Claude/Real-Debrid etc. read
      // clearly and group as one subscription.
      const canonical = canonicalServiceName(t.title);
      if (canonical && canonical !== t.title) t = { ...t, title: canonical };

      // Parser versions before T215 filed anonymous incoming money as
      // Business (or even retained a spending category). Structural titles mean
      // no payer was identified. Refile only those exact SMS rows.
      if (
        t.type === 'income' &&
        (t.title === 'Incoming transfer' || t.title === 'Inward remittance') &&
        t.category !== 'salary' &&
        t.category !== 'other' &&
        !(t.raw !== undefined && PERSISTED_INCOME_ORIGINATOR_RE.test(t.raw))
      ) {
        t = { ...t, category: 'other' as const };
      }

      // Older imports marked every inward remittance as a transfer. An unpaired
      // arrival is real income; only ledger pairing can prove own-account motion.
      if (t.type === 'income' && t.title === 'Inward remittance' && t.isTransfer === true) {
        const { isTransfer: _stale, ...income } = t;
        t = income;
      }

      // ATM rows have always carried this exact structural title. Releases
      // before parser v17 could file the machine's mall/street address under a
      // merchant category, so repair every parser-owned expense rather than
      // only rows currently in Other. Hand edits remain authoritative.
      if (!t.isTransfer && t.type === 'expense' && t.title === 'ATM withdrawal' &&
          !readMerchantCategoryOverride(parsed.merchantOverrides, t.title, t.type)) {
        const category = guessCategory(t.title, t.type, parsed.merchantOverrides, t.title);
        if (category !== t.category) t = { ...t, category };
      }

      // Re-file rows stuck in Other: each parser release widens the merchant
      // vocabulary, so imported-as-Other rows get another chance without
      // needing a rescan. User overrides still win.
      if (!t.isTransfer && t.category === 'other' && t.type === 'expense' &&
          !readMerchantCategoryOverride(parsed.merchantOverrides, t.title, t.type)) {
        const guessed = guessExpenseCategory(t.title);
        if (guessed !== 'other') t = { ...t, category: guessed };
      }

      return t;
    });

    markLaunchPhase('ledger-row-transforms-complete');
    // Rows that kept their raw SMS re-parse under the current grammar once
    // per local repair revision. A hand-corrected row is the user's answer, not the
    // parser's, so it remains the exact object supplied to this migration.
    // Released first for the same reason the hydrate branch releases it: this
    // runs over a backup being restored, whose pack is a property of the state
    // arriving, not of the one it replaces.
    setGlobalLedgerCurrency(null);
    if (parsed.marketId) setActiveMarket(parsed.marketId);
    // Saved-row healing and the full-inbox parser migration are two different
    // maintenance jobs on Android. A parser-version bump already creates the
    // resumable history import in `reduceState`; doing another raw-SMS pass here
    // made launch pay for the same grammar twice before Home could render.
    //
    // Keep the exact grammar receipt for platforms that cannot reread an inbox.
    // Android alone may defer a new grammar to its durable paged history job.
    // Backup restore also repairs immediately because the backup cannot assume
    // this installation still has the source inbox that produced it.
    const healedUnderThisGrammar = (receipt: string | undefined): boolean => {
      if (receipt === reparseKey) return true;
      if (typeof receipt !== 'string') return false;
      let prior: unknown;
      try {
        prior = JSON.parse(receipt);
      } catch {
        return false;
      }
      // Revision 1 stored the merchant-override entries too. They never changed
      // existing-row healing, so a receipt for this exact parser + market is
      // equivalent and can be restamped without another pass.
      return Array.isArray(prior) && prior.length === 4 && prior[0] === 1 &&
        Number.isSafeInteger(prior[1]) && Number(prior[1]) >= PARSER_BACKFILL_VERSION &&
        prior[2] === grammarMarketId;
    };
    const completedRepair = healedUnderThisGrammar(parsed.hydrationReparseKey);
    const parserUpgradeWillUseHistory = options?.reuseCompletedReparse === true &&
      Platform.OS === 'android' && parsed.onboarded === true &&
      (parsed.parserVersion ?? 0) < PARSER_BACKFILL_VERSION;
    const mustRepairSynchronously = options?.reuseCompletedReparse !== true ||
      (!completedRepair && !parserUpgradeWillUseHistory);
    if (mustRepairSynchronously) {
      const byOldName = rulesOfOldNames(parsed.merchantOverrides);
      parsed.transactions = parsed.transactions.flatMap((t) => {
        if (t.userEdited || !t.raw || t.source !== 'sms') return [t];
        const p = byOldName(parseSms(t.raw, parsed.merchantOverrides), t.raw);
        // Parser regressions and formats this release does not understand are
        // not evidence that a persisted transaction never happened. Preserve
        // the old row and its raw text for a future rescan instead of deleting
        // the only local record.
        if (!p) return [t];
        if (p.kind === 'billDue' || p.kind === 'cardStatement') {
          // This migration can heal transactions but cannot materialize the
          // CardDue/Bill that now represents this message. Keep the legacy row
          // until a rescan can atomically create that obligation.
          return [t];
        }
        const patch = healPatch(t, p, parsed.merchantOverrides);
        return [patch ? applyHealPatch(t, patch) : t];
      });
    }
    // Android stamps the grammar receipt when it hands the upgrade to durable
    // history so a restart while that job is unfinished does not reintroduce
    // the synchronous launch pass. `parserVersion` remains old until the final
    // history page commits, so the migration itself is still visibly pending.
    parsed.hydrationReparseKey = reparseKey;
  } else if (parsed.transactions) {
    // Keep launch diagnostics phase-complete even when the durable receipt lets
    // us skip the expensive pass. The grammar receipt is already exact, so no
    // parser/global-market mutation is needed on this path.
    markLaunchPhase('ledger-row-transforms-complete');
    // An exactly restored backup carries no receipt of its own. Stamp this
    // build's, or the next launch would run the repairs the restore skipped
    // and change the restored rows after all.
    if (options?.restoreRowsExactly === true) parsed.hydrationReparseKey = reparseKey;
  }
  markLaunchPhase('ledger-reparse-complete');

  // One-time category repair for rows a body-wide BNPL keyword filed as Loan.
  // Hydration trusts its own receipt; a restored pre-1.0.0 backup always runs
  // it, since it is idempotent and the file's receipt describes another
  // installation. Every 1.0.0 build already ran it before writing a backup.
  if (parsed.transactions && options?.restoreRowsExactly !== true && (
    options?.reuseCompletedReparse !== true ||
    (parsed.bnplCategoryRepairVersion ?? 0) < BNPL_CATEGORY_REPAIR_VERSION
  )) {
    // A retained SMS is re-read under THIS ledger's pack, exactly as the raw
    // reparse above does: a Saudi "SAR 300.00" row read under the default AE
    // pack would not match its stored amount and be silently skipped. The
    // hydrate reducer (and restore's captureMarketContext) reinstate the pack
    // and ledger currency afterwards, as they already do for that reparse.
    if (bnplRepairNeedsParser(parsed.transactions)) {
      setGlobalLedgerCurrency(null);
      if (parsed.marketId) setActiveMarket(parsed.marketId);
    }
    parsed.transactions = repairBnplCategories(parsed.transactions, parsed.merchantOverrides);
  }
  if (parsed.transactions) parsed.bnplCategoryRepairVersion = BNPL_CATEGORY_REPAIR_VERSION;

  if (parsed.cardDues?.length && parsed.accounts?.length) {
    // A CardDue can only describe a credit-card statement. Older parsers
    // sometimes left the referenced account untyped or labelled debit; the
    // due is stronger evidence than that fallback. Preserve every statement
    // (including long-overdue, unreplaced ones) and repair the account rather
    // than deleting the only record of money still owed.
    const dueAccountIds = new Set(parsed.cardDues.map((due) => due.accountId));
    parsed.accounts = parsed.accounts.map((account) => {
      if (!dueAccountIds.has(account.id)) return account;
      if (
        account.kind === 'card' &&
        account.cardType === 'credit' &&
        account.snapshotKind !== 'balance'
      ) {
        return account;
      }
      return {
        ...account,
        kind: 'card' as const,
        cardType: 'credit' as const,
        // Legacy credit-card "balance" alerts represented available
        // headroom. Once the card type is authoritative, so is this meaning.
        ...(account.snapshotKind === 'balance' ? { snapshotKind: 'limit' as const } : {}),
      };
    });
  }

  // The transfer receipt read off disk describes the rows that were on disk.
  // Every transform above can rewrite or drop rows — the card-payment pass
  // sets `isTransfer`, the inward-remittance pass clears it, and the heal can
  // flip either — so once any of them has changed the array, the stored id set
  // is a claim about a ledger that no longer exists. Drop it and let hydrate
  // rebuild; the version alone cannot notice this, because none of these
  // transforms is a change to link semantics.
  if (loadedTransactions && parsed.transactions !== loadedTransactions) {
    delete parsed.transferInternalIds;
    delete parsed.hydrationFinalizeVersion;
  }

  return parsed;
}

function captureMarketContext(): () => void {
  const market = getActiveMarket().id;
  const currency = pinnedLedgerCurrencyCode();
  const exponent = ledgerCurrencyExponent();
  return () => {
    setGlobalLedgerCurrency(null);
    setActiveMarket(market);
    setGlobalLedgerCurrency(currency, exponent);
  };
}

/** PARSER_BACKFILL_VERSION of Wafra 1.0.0, the first public release. Fixed on purpose. */
const FIRST_RELEASE_PARSER_BACKFILL_VERSION = 50;

/**
 * Was this backup written by Wafra 1.0.0 or later? A restore must give back
 * exactly what was saved (issue #262): re-running the persisted-row repairs
 * over such a file re-filed SMS rows saved as Other by merchant name.
 *
 * Restore has run those repairs since the first build (942a3f2e, 9e11a787)
 * for a real reason: a file from an older build holds rows that build never
 * repaired — masked card numbers as titles, anonymous income in Business,
 * stale transfer flags, BNPL rows in Loan, a narrower merchant vocabulary.
 * The build that writes a backup has already applied every one of those
 * repairs to its own rows at launch, and they last changed on 25 Sep 2026, so
 * rows from a 1.0.0 or later build need none of them. What a later build adds
 * is parser vocabulary, and a restore keeps the saved answer rather than
 * re-filing it. Only an older file still gets the repairs. (Separately, an
 * Android ledger whose `parserVersion` is behind this build's still starts the
 * device's own history re-read in the reducer, which heals rows from the SMS
 * inbox on that phone; that is the in-place upgrade path, not this migration.)
 *
 * Exports strip the repair receipts, so the build is read from evidence every
 * 1.0.0 file carries:
 *  - `onlineLogosEnabled` / `hideWidgetAmountsWhenLocked` are ledger defaults
 *    since 9b8d47bd (9 Nov 2026), so every 1.0.0 export on either platform
 *    writes them (restore itself ignores their values);
 *  - an Android `parserVersion` of 50 or more proves the whole inbox was
 *    re-read under the 1.0.0 grammar (October 2026) or a later one.
 * A file with neither is treated as older and keeps the full migration.
 */
function backupRowsAreFinal(data: Partial<Omit<AppState, 'hydrated'>>): boolean {
  return typeof data.onlineLogosEnabled === 'boolean' ||
    typeof data.hideWidgetAmountsWhenLocked === 'boolean' ||
    (data.parserVersion ?? 0) >= FIRST_RELEASE_PARSER_BACKFILL_VERSION;
}

/** Validate and migrate an imported backup before it reaches the reducer. */
export function parseBackupForRestore(
  json: string,
): Partial<Omit<AppState, 'hydrated'>> | null {
  const restoreMarket = captureMarketContext();
  try {
    const parsed = JSON.parse(json) as { app?: unknown; version?: unknown; data?: unknown };
    if (
      parsed.app !== 'wafra' ||
      (parsed.version !== undefined && parsed.version !== 1) ||
      typeof parsed.data !== 'object' ||
      parsed.data === null ||
      !('transactions' in parsed.data) ||
      // Checked as the migration below will leave them: a date Edit once let
      // through must not cost the person the whole file.
      !isValidBackupState({ ...parsed.data,
        transactions: repairImpossibleDates(parsed.data.transactions as Transaction[]) })
    ) {
      return null;
    }
    const { lastBackupAt: _own, backupReminderDismissedAt: _dismissed, ...incoming } = parsed.data as Partial<Omit<AppState, 'hydrated'>>;
    const lastBackupAt = backupFileTime((parsed as { exportedAt?: unknown }).exportedAt);
    // Device keys are deliberately absent from portable backups. Even this
    // phone's own old export cannot resurrect an erased local teaching rule.
    return migratePersistedState(
      { ...incoming, privateAlertFormats: emptyPrivateAlertFormatStore(), templateInduction: emptyTemplateInductionStore(),
        usageCounts: emptyUsageCountsStore(), formatLibrary: emptyFormatLibraryStore(), ...(lastBackupAt ? { lastBackupAt } : {}),
        ...(Array.isArray(incoming.reviewAnswers) ? {} : { reviewAnswers: [], ...(incoming.lastScanTs ? { answersUnknownUntil: incoming.lastScanTs } : {}) }) },
      { restoreRowsExactly: backupRowsAreFinal(incoming) },
    );
  } catch {
    return null;
  } finally {
    restoreMarket();
  }
}

type Action =
  | { type: 'setPrivateAlertFormats'; formats: PrivateAlertFormatStore; forgotten?: true }
  | { type: 'applyTemplateInduction'; update: TemplateInductionUpdate }
  | { type: 'createCustomCategory'; category: CustomCategory }
  | { type: 'resolveTransfers'; request: TransferDecisionRequest }
  | { type: 'resolveTransferBatch'; request: TransferDecisionBatchRequest }
  | { type: 'hydrate'; state: Partial<Omit<AppState, 'hydrated'>>; productActivityGranted?: boolean }
  | { type: 'addTransaction'; transaction: Transaction; ledgerMoney?: LedgerMoneySpec }
  | { type: 'editTransaction'; id: string; patch: Partial<Omit<Transaction, 'id'>> }
  | { type: 'deleteTransaction'; id: string }
  | { type: 'answerTaught'; smsKey: string; formatId: string }
  | { type: 'resolveBestEffort'; id: string; outcome: 'confirm' | 'undo' }
  | { type: 'dismissCheckingCorrections' }
  | { type: 'backupMade'; at: number }
  | { type: 'dismissBackupReminder'; at: number }
  | { type: 'setBestEffortAutoPost'; enabled: boolean }
  | { type: 'setShareAlertFormats'; enabled: boolean | undefined }
  | { type: 'setShareUsageCounts'; enabled: boolean }
  | { type: 'setShareProductActivity'; enabled: boolean }
  | { type: 'recordUsageCounts'; delta: UsageDelta }
  | { type: 'usageProgress'; batch: string; day?: string; version?: string }
  | { type: 'usageCountsAttempted'; at: number; batches: Record<string, string> }
  | { type: 'usageCountsSent'; days: string[] }
  | { type: 'setShareMessagePatterns'; enabled: boolean }
  | { type: 'formatLibrarySynced'; result: FormatLibrarySyncResult; now: number }
  | { type: 'setSharedAlertFormats'; etag: string | null; fetchedAt: number; formats: SharedAlertFormat[] }
  | { type: 'touchSharedAlertFormats'; fetchedAt: number }
  | { type: 'clearSharedAlertFormats' }
  | ({
      type: 'importBatch';
      localCaptureQualifications?: LocalCaptureQualificationReceipt[];
    } & MaterializedImportBatch)
  | { type: 'undoBatch'; ids: string[] }
  | { type: 'upsertBudget'; budget: Budget }
  | { type: 'deleteBudget'; category: Budget['category'] }
  | { type: 'addAccount'; account: Account }
  | { type: 'editAccount'; id: string; patch: Partial<Omit<Account, 'id'>> }
  | { type: 'setKnownBanks'; names: string[] }
  | { type: 'setGoals'; goals: GoalId[] }
  | { type: 'deleteAccount'; id: string }
  | { type: 'mergeRenewedCard'; oldId: string; newId: string }
  | { type: 'markCardsDistinct'; id: string }
  | { type: 'addBill'; bill: Bill }
  | { type: 'editBill'; id: string; patch: BillEdit }
  | { type: 'deleteBill'; id: string }
  | { type: 'setAccountBalance'; id: string; fils: number; ts: number }
  | { type: 'setSubscriptionCancelled'; merchant: string; cancelledOn: string | null }
  | { type: 'markBillPaid'; id: string; month: string; transaction: Transaction }
  | { type: 'upsertCardDue'; due: CardDue }
  | { type: 'payCardDue'; id: string; amountFils: number; transaction: Transaction | null; settledAt: string | null }
  | { type: 'setMerchantOverride'; merchant: string; category: CategoryId; applyToExisting: boolean; direction?: TransactionType }
  | { type: 'setBillAlias'; sourceTitle: string; billIdentity: string; alias: BillAlias; applyToExisting: boolean }
  | { type: 'setNotSubscription'; merchant: string; dismissed: boolean }
  | { type: 'reassignAccountHint'; last4: string; accountId: string }
  | { type: 'addGoal'; goal: Goal }
  | { type: 'editGoal'; id: string; patch: Partial<Omit<Goal, 'id'>> }
  | { type: 'deleteGoal'; id: string }
  | { type: 'setOnboardingPlan'; plan: OnboardingPlanPreferences }
  | { type: 'setOnboardingProfile'; profile: OnboardingProfile }
  | { type: 'setUserName'; name: string }
  | {
      type: 'activateOnboardingPlan';
      budgets: Budget[];
      goals: Goal[];
    }
  | { type: 'setAppLock'; enabled: boolean }
  | { type: 'setPrivacyPreferences'; patch: Partial<Pick<AppState, 'onlineLogosEnabled' | 'hideWidgetAmountsWhenLocked'>> }
  | { type: 'setPrivateMode'; enabled: boolean }
  | { type: 'setCaptureOptOut'; enabled: boolean }
  | { type: 'setAndroidCaptureSources'; sources: AndroidCaptureSources }
  | { type: 'recordIosCaptureWarning'; warning: IosCaptureWarningState }
  | { type: 'clearIosCaptureWarning'; expectedWarningId: string | null }
  | { type: 'setHistoryImport'; progress: HistoryImportProgress }
  | { type: 'recordStatementCoverage'; entry: StatementCoverageEntry }
  | { type: 'setDailySummary'; enabled: boolean }
  | { type: 'applyFxUpdates'; updates: FxUpdate[] }
  | { type: 'setMonthStartDay'; day: number }
  | { type: 'setPaydayPlan'; plan: AppState['paydayPlan'] }
  | { type: 'setThemePreference'; preference: string }
  | { type: 'setPro'; pro: boolean; confirmation?: ProConfirmation }
  | { type: 'setComplimentaryIssuedAt'; issuedAt?: number }
  | { type: 'unlockFounderPro' }
  | { type: 'setLedgerMoney'; ledgerMoney: LedgerMoneySpec }
  | { type: 'setMarket'; id: string }
  | { type: 'setCountry'; country: string }
  | { type: 'setUiLanguage'; preference: LanguagePreference; language: 'en' | 'ar' }
  | { type: 'syncSystemLanguage'; language: 'en' | 'ar' }
  | {
      type: 'setReviewTray';
      reviewTray: AppState['reviewTray'];
      /**
       * Identity-only moves. `viaPush`/`walletBound` accompany an "Already
       * recorded" Wallet binding (see walletDuplicateBinding).
       */
      sourceKeyUpdates?: { id: string; smsKey: string; viaPush?: boolean; walletBound?: true }[];
      /** "Already recorded" about any other row: it remembers the message (recordedPaymentBinding). */
      recordedPayment?: NonNullable<ReturnType<typeof recordedPaymentBinding>>;
      localCaptureQualifications?: LocalCaptureQualificationReceipt[];
      learnedNotificationPackage?: string;
      /**
       * "Already recorded" on a captured Apple Pay purchase remembers its
       * Wallet card's account, and the bank alert it repeats takes its
       * receipt (applePayAccountOfRecordedDuplicate).
       */
      applePayCardLinks?: ApplePayCardLink[];
      receiptBindings?: ApplePayReceiptBinding[];
    }
  | {
      type: 'promoteReviewAlert';
      transaction: Transaction;
      counterpartId?: string;
      reviewTray: AppState['reviewTray'];
      ledgerMoney: NonNullable<AppState['ledgerMoney']>;
      learnedNotificationPackage?: string;
      /** A confirmed Apple Pay review remembers its Wallet card's account. */
      applePayCardLinks?: ApplePayCardLink[];
      /** Anonymous usage counts of this confirmation (usage-counts.ts), written with the row. */
      usage?: UsageDelta | null;
    }
  | {
      /**
       * Linked-card Apple Pay purchases settled without Review
       * (apple-pay-card-links.ts): `transactions` are posted; each receipt in
       * `receiptBindings` was already in the ledger as its bank alert, which
       * now remembers it. Either list may be empty, never both.
       */
      type: 'postLinkedApplePay';
      transactions: Transaction[];
      reviewTray: AppState['reviewTray'];
      ledgerMoney: NonNullable<AppState['ledgerMoney']>;
      receiptBindings?: ApplePayReceiptBinding[];
    }
  | { type: 'setApplePayCardLinks'; links: ApplePayCardLink[] }
  | { type: 'setOnboarded' }
  | { type: 'restore'; state: Partial<Omit<AppState, 'hydrated'>> }
  | { type: 'loadDemo'; state: Partial<Omit<AppState, 'hydrated'>> }
  | { type: 'clearAll' }
  | { type: 'blockPersistence' };

/**
 * Money already recorded, as opposed to plans that can be retyped.
 *
 * Transactions, accounts, bills and card dues store observed money. Budgets
 * and goals store planned money. Both are denominated facts: changing the
 * currency label without converting or resetting their integer minor units is
 * still corruption, even before the first bank transaction arrives.
 */
/**
 * Mirror the persisted ledger-money choice into the formatting/parser module.
 *
 * `ledgerMoney` is now the accounting fact even while the ledger is empty. That
 * lets a user choose USD, JPY or KWD once and then create a budget/account/goal
 * before their first transaction without any screen silently falling back to
 * the parser market's AED/SAR. Erase releases it; restore/hydrate reinstates it.
 */
function syncLedgerCurrency(next: AppState): AppState {
  const hasMoney = ledgerStateHasMoney(next);
  if (!hasMoney && next.ledgerMoney) {
    setGlobalLedgerCurrency(next.ledgerMoney.currency, next.ledgerMoney.exponent);
    return next;
  }
  if (!hasMoney) {
    setGlobalLedgerCurrency(null);
    return next;
  }
  const spec = next.ledgerMoney ?? ledgerMoneySpec(marketCurrencyCode(next.marketId));
  if (!spec) throw new Error('Ledger currency is not supported');
  setGlobalLedgerCurrency(spec.currency, spec.exponent);
  return next.ledgerMoney === spec ? next : { ...next, ledgerMoney: spec };
}

/** First money-bearing action on a fresh ledger must follow an explicit choice. */
function requireSelectedLedgerMoney(state: AppState): void {
  if (state.ledgerMoney || ledgerStateHasMoney(state)) return;
  throw new Error('Choose a ledger currency before recording money');
}

/**
 * "Set today's balance" for a bank or cash account.
 *
 * Two different accounts, two different honest answers, and neither touches a
 * transaction:
 *
 *  - An account Wafra hears about from the bank (any captured row, or any
 *    balance snapshot) shows the latest quoted figure, never a running sum —
 *    alert history is partial (balances.ts). The user's figure becomes that
 *    snapshot, stamped `manualSnapshotTs` so it is labelled "Set by you" and
 *    the next newer bank alert replaces it.
 *  - A purely hand-kept account shows opening balance plus its own entries.
 *    A snapshot would freeze it and stop later entries from moving it, so
 *    the opening balance is adjusted instead: every entry stays as it is and
 *    the running figure lands on what the user said.
 *
 * Credit and debit cards are refused: a card owes rather than holds, and its
 * figure comes from statements (cards.ts).
 */
export function reduceSetAccountBalance(state: AppState, id: string, fils: number, ts: number): AppState {
  const account = state.accounts.find((candidate) => candidate.id === id);
  if (!account || account.kind === 'card' || account.cardType !== undefined) return state;
  if (!Number.isSafeInteger(fils) || fils < 0 || !Number.isSafeInteger(ts) || ts <= 0) return state;
  const captured = account.snapshotFils !== undefined || state.transactions.some(
    (transaction) => transaction.accountId === id && isCapturedRow(transaction),
  );
  let patch: Partial<Account>;
  if (captured) {
    patch = { snapshotFils: fils, snapshotKind: 'balance', snapshotTs: ts, manualSnapshotTs: ts };
  } else {
    // The same running figure Accounts shows (balances.ts), less the opening
    // balance it started from: what the user's own entries add up to.
    const recorded = accountBalanceFils(state, id) - account.openingFils;
    // Card payments may have been recorded on a different instrument.
    // Keep the time this running balance was checked without freezing it.
    patch = { openingFils: fils - recorded, ...(account.kind === 'bank' ? { runningBalanceCheckedAt: ts } : {}) };
  }
  if (fils !== 0 || (patch.openingFils ?? 0) !== 0) requireSelectedLedgerMoney(state);
  return {
    ...state,
    accounts: state.accounts.map((candidate) => (candidate.id === id ? { ...candidate, ...patch } : candidate)),
  };
}

export { applyBillEdit, type BillEdit };

/** Keys an object literal must never be given from user-typed merchant names. */
const UNSAFE_RECORD_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

/** Revoke only claims explicitly owned by a removed or financially edited row. */
function reconcileBillPaymentClaims(before: AppState, after: AppState, editedId?: string): AppState {
  if (before.transactions === after.transactions && before.bills === after.bills) return after;
  const linked = before.transactions.filter((row) => row.billPayment);
  if (linked.length === 0) return after;
  const nextById = new Map(after.transactions.map((row) => [row.id, row]));
  const remainingClaims = new Map(after.bills.map(bill => [bill.id, new Set(bill.paidMonths)]));
  const revoked: NonNullable<Transaction['billPayment']>[] = [];
  const detach = new Set<string>();
  for (const previous of linked) {
    const next = nextById.get(previous.id);
    const link = previous.billPayment!;
    const changed = next && previous.id === editedId && (
      next.amountFils !== previous.amountFils || next.type !== previous.type ||
      next.accountId !== previous.accountId || next.date !== previous.date ||
      Boolean(next.isTransfer) !== Boolean(previous.isTransfer)
    );
    if (!next || changed || next.billPayment?.billId !== link.billId || next.billPayment.month !== link.month ||
        !remainingClaims.get(link.billId)?.has(link.month)) {
      revoked.push(link);
      if (next?.billPayment) detach.add(next.id);
    }
  }
  if (revoked.length === 0) return after;
  const transactions: Transaction[] = detach.size ? after.transactions.map((row) => {
    if (!detach.has(row.id)) return row;
    const { billPayment: _link, ...unlinked } = row;
    return unlinked;
  }) : after.transactions;
  // Be defensive about pre-existing duplicate claims: a surviving real
  // expense still owns its claim. New mark-paid actions never create duplicates.
  const stillPaid = new Set(transactions.filter((row) => row.billPayment &&
    row.source === 'manual' && isSpending(row) && row.amountFils > 0)
    .map((row) => JSON.stringify([row.billPayment!.billId, row.billPayment!.month])));
  const bills = after.bills.map((bill) => {
    const months = new Set(revoked.filter((link) => link.billId === bill.id &&
      !stillPaid.has(JSON.stringify([link.billId, link.month]))).map((link) => link.month));
    return months.size ? { ...bill, paidMonths: bill.paidMonths.filter((month) => !months.has(month)) } : bill;
  });
  return { ...after, transactions, bills };
}

/** A removed or edited receipt cannot keep extending an older statement's window. */
function reconcileCardSettlementClaims(before: AppState, after: AppState, editedId?: string): AppState {
  if (before.transactions === after.transactions) return after;
  const owners = new Map(before.cardDues.filter(due => due.settledByTransactionId).map(due => [due.id, due]));
  if (owners.size === 0) return after;
  const rows = new Map(after.transactions.map(row => [row.id, row]));
  const previousEdited = editedId ? before.transactions.find(row => row.id === editedId) : undefined;
  let changed = false;
  const cardDues = after.cardDues.map(due => {
    const prior = owners.get(due.id);
    const owner = due.settledByTransactionId;
    if (!owner || prior?.settledByTransactionId !== owner || prior.settledAt !== due.settledAt) return due;
    const row = rows.get(owner);
    const financialEdit = row && previousEdited?.id === owner && (
      row.amountFils !== previousEdited.amountFils || row.type !== previousEdited.type ||
      row.accountId !== previousEdited.accountId || row.date !== previousEdited.date ||
      Boolean(row.isTransfer) !== Boolean(previousEdited.isTransfer)
    );
    if (row && !financialEdit) return due;
    changed = true;
    const { settledAt: _time, settledByTransactionId: _owner, ...remaining } = due;
    return remaining;
  });
  return changed ? { ...after, cardDues } : after;
}

/** Validate new assignments at the authoritative ingress, never erase orphan history. */
function assertCategoryAssignments(state: AppState, action: Action): void {
  const check = (category: unknown, type: unknown) => {
    // Existing builtin credits/refunds may retain their purchase category.
    // Keep those established semantics; this boundary owns custom references.
    if (typeof category !== 'string' || !category.startsWith('custom:')) return;
    if (!categoryAssignmentAllowed(category, type, state.customCategories)) {
      throw new Error('Choose a registered category for this transaction type');
    }
  };
  const transaction = (row: Transaction) => {
    check(row.category, row.type);
    for (const split of row.splits ?? []) check(split.category, row.type);
  };
  const reviewRules = (tray: AppState['reviewTray']) => {
    for (const rule of tray?.templateRules ?? []) {
      const existing = state.reviewTray?.templateRules?.find((prior) => prior.templateKey === rule.templateKey &&
        prior.category === rule.category && prior.type === rule.type);
      if (!existing) check(rule.category, rule.type);
    }
  };
  switch (action.type) {
    case 'addTransaction': case 'promoteReviewAlert': case 'markBillPaid':
      transaction(action.transaction);
      if (action.type === 'promoteReviewAlert') reviewRules(action.reviewTray);
      break;
    case 'postLinkedApplePay': action.transactions.forEach(transaction); break;
    case 'payCardDue': if (action.transaction) transaction(action.transaction); break;
    case 'editTransaction': {
      const prior = state.transactions.find((row) => row.id === action.id);
      if (!prior) break;
      const edited = applyTransactionEdit(prior, action.patch);
      if (action.patch.category !== undefined || edited.category !== prior.category || action.patch.type !== undefined) check(edited.category, edited.type);
      if (action.patch.splits !== undefined || action.patch.type !== undefined) {
        for (const split of edited.splits ?? []) check(split.category, edited.type);
      }
      break;
    }
    case 'importBatch':
      action.transactions.forEach(transaction);
      action.newBills.forEach((bill) => check(bill.category, 'expense'));
      {
        let priorById: Map<string, Transaction> | undefined;
        for (const patch of action.updates) {
          if (!(typeof patch.category === 'string' && patch.category.startsWith('custom:')) && patch.type === undefined) continue;
          priorById ??= new Map(state.transactions.map((row) => [row.id, row]));
          const prior = priorById.get(patch.id);
          if (prior && !prior.userEdited) check(patch.category ?? prior.category, patch.type ?? prior.type);
        }
      }
      break;
    case 'upsertBudget': check(action.budget.category, 'expense'); break;
    case 'activateOnboardingPlan': action.budgets.forEach((budget) => check(budget.category, 'expense')); break;
    case 'addBill': check(action.bill.category, 'expense'); break;
    case 'editBill': if ('category' in action.patch) check(action.patch.category, 'expense'); break;
    case 'setMerchantOverride': check(action.category, action.direction ?? getCategory(action.category, state.customCategories).type); break;
    case 'setBillAlias': check(action.alias.category, 'expense'); break;
    case 'setReviewTray': reviewRules(action.reviewTray); break;
    default: break;
  }
}

/**
 * Anonymous usage counts (usage-counts.ts) written in the same state, and so
 * the same encrypted write, as the change they count; gated by the switch and
 * Private Mode at that moment. Counting never fails the action.
 */
const withUsage = (state: AppState, delta: UsageDelta | null | undefined): Pick<AppState, 'usageCounts'> | Record<string, never> => {
  const usageCounts = recordedUsage(state, delta);
  return usageCounts ? { usageCounts } : {};
};

/** What the person deletes stays deleted when Wafra re-reads the inbox by itself (deleted-captures.ts). */
const withDeleted = (state: AppState, rows: Transaction[], accounts: Account[] = [], bills: Bill[] = []): Pick<AppState, 'deletedCaptures'> | Record<string, never> => {
  const withEarlier = accounts.flatMap((account) => [account, ...earlierCards(account, state.accountHints)]);
  const deletedCaptures = rememberDeletedCaptures(state.deletedCaptures, rows, withEarlier, Date.now(), bills);
  return deletedCaptures === state.deletedCaptures ? {} : { deletedCaptures };
};
/** A payment added again by hand or from Review is not deleted any more. Imports do the same in ledger-import.ts. */
const withReturned = (state: AppState, rows: Transaction[]): Pick<AppState, 'deletedCaptures'> | Record<string, never> => {
  const deletedCaptures = forgetDeletedCaptures(state.deletedCaptures, rows);
  return deletedCaptures === state.deletedCaptures ? {} : { deletedCaptures };
};

function reducer(state: AppState, action: Action): AppState {
  const restoreMarket = captureMarketContext();
  const month = getMonthStartDay();
  const theme = getThemePreference();
  const language = getLanguage();
  try {
    assertCategoryAssignments(state, action);
    const candidate = reduceState(state, action);
    // A first import or manual entry can select a different currency while
    // the ledger is empty. A saved reserve must never change denomination.
    const nextState = candidate.paydayPlan && candidate.paydayPlan.currency !== candidate.ledgerMoney?.currency
      ? { ...candidate, paydayPlan: undefined } : candidate;
    // A replacement ledger owns its own claims. Matching row ids across a
    // restore is not permission to revoke evidence from the incoming backup.
    const editedId = action.type === 'editTransaction' ? action.id : undefined;
    const reduced = action.type === 'hydrate' || action.type === 'restore' || action.type === 'loadDemo' ? nextState :
      reconcileCardSettlementClaims(state, reconcileBillPaymentClaims(state, nextState, editedId), editedId);
    if (action.type === 'hydrate') markLaunchPhase('ledger-reducer-normalize-start');
    // Transfer reconciliation is synchronous ledger work. Avoid a complete
    // transfer-graph walk when the action cannot change transfer identity.
    const transactionsChanged = reduced.transactions !== state.transactions;
    const accountsChanged = reduced.accounts !== state.accounts;
    // A persisted ledger carrying the current receipt was already normalized
    // before its encrypted write. Re-running the same graph walk on every
    // launch dominated startup on real ledgers, so hydrate trusts that receipt
    // and missing/older receipts fail safe by doing one full pass.
    // ...and only while the rows still are the rows it was written for. The
    // version constant tracks link SEMANTICS, so it says nothing about this
    // launch's repairs: `removeDeclinedTransactions` re-reads stored SMS under
    // the live market pack and can DELETE a row, and the account repairs above
    // can move one, all under an unchanged version. Trusting the receipt
    // through that left the surviving leg of a broken pair marked internal
    // forever — invisible to every total, and self-perpetuating, because the
    // next save wrote the same receipt back. Identity settles it: the hydrate
    // reducer preserves the transactions array when no row changed, so an
    // array that came through untouched is one the receipt still describes.
    const persistedTransferGraphIsCurrent = action.type === 'hydrate' &&
      Array.isArray(reduced.transferInternalIds) &&
      reduced.transactions === action.state.transactions &&
      (
        reduced.transferNormalizationVersion === TRANSFER_NORMALIZATION_VERSION ||
        // Intermediate history pages intentionally persist no final transfer
        // version, but they do persist the last safe provisional id set. A
        // process restart converts `running` to `paused`; rebuilding the full
        // transfer graph here can block Hermes for seconds and be killed before
        // the exact same provisional receipt can ever be saved again. Trust it
        // until the final history page performs canonical reconciliation once.
        historyImportIncomplete(reduced.historyImport)
      );
    // Import owns both its account and transaction changes: intermediate
    // history pages deliberately defer this work, and final/live pages already
    // normalize in applyMaterializedImportBatch. An account snapshot must not
    // bypass that policy. Other account actions still normalize immediately.
    const needsTransferNormalization = action.type !== 'importBatch' &&
      !persistedTransferGraphIsCurrent && (accountsChanged || (
        transactionsChanged && actionMayChangeTransferLinks(state, reduced, action)
      ));
    const transactions = needsTransferNormalization
      ? normalizeTransferLinks(reduced.transactions, reduced.accounts)
      : reduced.transactions;
    // Reconcile the rows that are actually STORED, not the ones that went in.
    // These two passes do not agree, by design: `transfer-reconciliation.ts`
    // lets a row with explicit own-ownership seed the absorption step only
    // while it has no written `transferMatch`, so a reciprocal pair can prove
    // a third, unrelated row is internal on the way in and is correctly
    // excluded from doing so once `normalizeTransferLinks` has written its
    // match. Stamping the earlier answer persisted the wider set: an ordinary
    // payment sharing an amount and a day with a genuine own-account pair was
    // recorded as an internal transfer and dropped out of every total, and the
    // receipt made that stick across relaunches. Reconciling the normalized
    // array reproduces exactly what the screens computed for themselves before
    // this receipt existed. The memo makes it free when nothing normalized.
    const transferReconciliation = needsTransferNormalization
      ? reconcileTransfers(transactions, reduced.accounts)
      : null;
    const normalized = transactions === reduced.transactions ? reduced : { ...reduced, transactions };
    const stamped = needsTransferNormalization && transferReconciliation
      ? {
          ...normalized,
          transferNormalizationVersion: TRANSFER_NORMALIZATION_VERSION,
          transferInternalIds: [...reconciliationInternalIds(transferReconciliation)],
        }
      : normalized;
    // Older private ledgers can have excerpts left by a re-read. First run
    // any required decline repair and decide whether the transfer receipt
    // is current. Removing text must not finalize a paused history import.
    if (action.type === 'hydrate' && stamped.privateMode && stamped.transactions.some(tx => tx.raw !== undefined)) {
      const clean = stamped.transactions.map(withoutCaptureText);
      return syncLedgerCurrency({ ...stamped, transactions: clean });
    }
    return syncLedgerCurrency(stamped);
  } catch (error) {
    restoreMarket();
    applyMonthStartDay(month);
    applyThemePreference(theme);
    setLanguage(language);
    throw error;
  }
}

function transactionNeedsTransferNormalization(transaction: Transaction | undefined): boolean {
  return Boolean(
    transaction &&
      (isTransferCandidate(transaction) ||
        transaction.isTransfer ||
        transaction.transferMatch ||
        transaction.transferDecision ||
        transaction.transferEvidence),
  );
}

/** The prior state's transfer receipt is exact for its rows (see reducer). */
function transferReceiptCurrent(state: AppState): boolean {
  return state.transferNormalizationVersion === TRANSFER_NORMALIZATION_VERSION &&
    Array.isArray(state.transferInternalIds);
}

function actionMayChangeTransferLinks(state: AppState, reduced: AppState, action: Action): boolean {
  switch (action.type) {
    case 'importBatch':
      // applyMaterializedImportBatch already performs canonical normalization.
      return false;
    case 'addTransaction': {
      // A hand-entered purchase is the common case, and re-walking the whole
      // transfer graph for it blocked Hermes for hundreds of milliseconds on a
      // 20k-row ledger. Skip only when the receipt being carried forward is
      // exact, the new row is inert, and its id cannot collide with (and so
      // change the duplicate-id handling of) an existing row.
      const row = action.transaction;
      return !(transferReceiptCurrent(state) && isTransferInertTransaction(row) &&
        !state.transactions.some((transaction) => transaction.id === row.id));
    }
    case 'markBillPaid':
      return true;
    case 'payCardDue':
      return action.transaction !== null;
    case 'editTransaction': {
      const before = state.transactions.find((transaction) => transaction.id === action.id);
      const after = before ? applyTransactionEdit(before, action.patch) : undefined;
      return transactionNeedsTransferNormalization(before) || transactionNeedsTransferNormalization(after);
    }
    case 'deleteTransaction':
      // Every row carrying the id is removed; all of them must be inert.
      return !(transferReceiptCurrent(state) && state.transactions.every((transaction) =>
        transaction.id !== action.id || isTransferInertTransaction(transaction)));
    case 'resolveBestEffort':
      return action.outcome === 'undo';
    case 'setBestEffortAutoPost':
    case 'setShareAlertFormats':
    case 'setShareUsageCounts':
    case 'setShareProductActivity':
    case 'usageProgress':
    case 'recordUsageCounts':
    case 'usageCountsAttempted':
    case 'usageCountsSent':
    case 'setShareMessagePatterns':
    case 'formatLibrarySynced':
    case 'setSharedAlertFormats':
    case 'touchSharedAlertFormats':
    case 'clearSharedAlertFormats':
    case 'setPrivateMode':
    case 'setPrivacyPreferences':
    case 'setAppLock':
    case 'setPaydayPlan':
    case 'setMonthStartDay':
      return false;
    default: {
      // Every other action used to answer "yes", so renaming a merchant with
      // "apply to existing", filing a bill alias or applying FX rates re-ran
      // the full transfer graph — two whole-ledger walks — on every tap of
      // the categorise screen. The same test `editTransaction` applies
      // generalises: the graph can only change if a row was added or
      // removed, or a row that was transfer-relevant before or after the
      // change is not the same object. Store snapshots are immutable, so an
      // untouched row is the same object.
      if (reduced.transactions.length !== state.transactions.length) return true;
      for (let index = 0; index < reduced.transactions.length; index += 1) {
        const prior = state.transactions[index];
        const after = reduced.transactions[index];
        if (prior === after) continue;
        // A row that moved, or one id replaced by another, is a reshaped
        // ledger rather than an edited row. Say yes rather than reason about
        // what pairing depends on order.
        if (prior.id !== after.id) return true;
        if (transactionNeedsTransferNormalization(prior) || transactionNeedsTransferNormalization(after)) {
          return true;
        }
      }
      return false;
    }
  }
}

function reduceState(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'setPrivateAlertFormats':
      if (!state.hydrated || !isValidPrivateAlertFormatStore(action.formats) ||
          !action.formats.templates.every(storedPrivateFormat)) {
        throw new Error('Private bank format could not be saved');
      }
      if (action.forgotten) {
        // The person forgot a format: its layout is never induced again, and
        // an induced twin of it goes too.
        // Forgetting all of them erases the device key the evidence is keyed with.
        if (action.formats.templates.length === 0) {
          return { ...state, privateAlertFormats: action.formats, templateInduction: emptyTemplateInductionStore() };
        }
        const kept = new Set(action.formats.templates.map((row) => row.id));
        const removed = new Set((state.privateAlertFormats?.templates ?? []).flatMap((row) => kept.has(row.id) ? [] : [row.id]));
        return { ...state, ...forgetLearnedFormats({ privateAlertFormats: action.formats, templateInduction: state.templateInduction }, removed,
          state.privateAlertFormats) };
      }
      return { ...state, privateAlertFormats: action.formats };
    case 'applyTemplateInduction':
      return state.hydrated ? { ...state, ...applyTemplateInductionUpdate(state, action.update) } : state;
    case 'createCustomCategory': {
      if (!state.hydrated) return state;
      const result = prepareCustomCategory(action.category.name, action.category.type, state.customCategories ?? [], action.category.id);
      return result.ok ? { ...state, customCategories: [...(state.customCategories ?? []), result.category] } : state;
    }
    case 'resolveTransfers':
      return { ...state, transactions: applyTransferDecision(state.transactions, state.accounts, action.request) };
    case 'resolveTransferBatch':
      return { ...state, transactions: applyTransferDecisionBatch(state.transactions, state.accounts, action.request) };
    case 'hydrate':
    case 'loadDemo':
    case 'restore': {
      // Merge over defaults so states saved by older app versions stay valid.
      const next = { ...EMPTY_STATE, ...action.state, hydrated: true };
      next.shareProductActivity = PRODUCT_ACTIVITY_NATIVE && (action.type === 'hydrate'
        ? action.productActivityGranted === true
        : action.type === 'restore' && state.shareProductActivity === true);
      // A file import is not consent to share names or expose widget amounts.
      // Only local hydration may restore this device's explicit privacy choices.
      if (action.type !== 'hydrate') {
        // Neither a file nor the demo undoes a backup this phone already made.
        const lastBackupAt = Math.max(state.lastBackupAt ?? 0, action.state.lastBackupAt ?? 0);
        if (lastBackupAt) next.lastBackupAt = lastBackupAt;
        if (state.backupReminderDismissedAt) next.backupReminderDismissedAt = state.backupReminderDismissedAt;
      }
      if (action.type === 'restore') {
        // Security settings and interface language belong to this device.
        // Changing language mid-restore also remounts the navigator before durability is known.
        next.appLock = state.appLock;
        next.privateMode = state.privateMode;
        next.language = state.language;
        next.languagePreference = state.languagePreference;
        if (next.privateMode) {
          next.transactions = next.transactions.map(withoutCaptureText);
          next.reviewTray = stripReviewShareCandidates(next.reviewTray);
        }
        next.onlineLogosEnabled = state.onlineLogosEnabled === true;
        next.artworkConsentV1 = state.artworkConsentV1;
        next.hideWidgetAmountsWhenLocked = state.hideWidgetAmountsWhenLocked !== false;
        // Only a file brings answers. An erase that failed puts this same ledger back, and its Review with it.
        if (next.reviewAnswers) next.reviewTray = reviewAfterRestore(next.reviewTray, next, state.transactions, Date.now());
      }
      delete next.reviewAnswers;

      next.privateAlertFormats = action.type === 'hydrate'
        ? normalizePrivateAlertFormatStore(next.privateAlertFormats)
        : emptyPrivateAlertFormatStore();
      next.privateAlertFormats = { ...next.privateAlertFormats,
        templates: next.privateAlertFormats.templates.filter(storedPrivateFormat) };
      // Device-keyed evidence never travels in a file.
      next.templateInduction = action.type === 'hydrate'
        ? normalizeTemplateInductionStore(next.templateInduction) : emptyTemplateInductionStore();
      // Usage counts describe this phone's own capture; a restore keeps this phone's (restoreBackup passes them in).
      next.usageCounts = action.type === 'loadDemo' ? emptyUsageCountsStore() : normalizeUsageCountsStore(next.usageCounts);
      if (typeof next.shareUsageCounts !== 'boolean') delete next.shareUsageCounts;
      if (typeof next.shareMessagePatterns !== 'boolean') delete next.shareMessagePatterns;
      // A restore keeps this phone's own (restoreBackup passes it in): its demotions must survive.
      next.formatLibrary = action.type === 'loadDemo' ? emptyFormatLibraryStore() : normalizeFormatLibraryStore(next.formatLibrary);
      if (typeof next.shareAlertFormatsV1 !== 'boolean') delete next.shareAlertFormatsV1;
      next.sharedAlertFormats = normalizeSharedAlertFormatState(next.sharedAlertFormats);
      next.customCategories = sanitizeCustomCategoryCatalog(next.customCategories);
      // Orphan money keeps its opaque category for honest history. Orphan
      // automation rules cannot keep assigning an unregistered category.
      const retainedCategory = (id: unknown, type: TransactionType) =>
        typeof id !== 'string' || !id.startsWith('custom:') || categoryAssignmentAllowed(id, type, next.customCategories);
      next.merchantOverrides = Object.fromEntries(Object.entries(next.merchantOverrides).filter(([key, id]) =>
        retainedCategory(id, key.startsWith('income:') || (typeof id === 'string' && id.startsWith('custom:income:') && !key.startsWith('expense:')) ? 'income' : 'expense')));
      next.billAliases = Object.fromEntries(Object.entries(next.billAliases).filter(([, alias]) => retainedCategory(alias.category, 'expense')));
      if (next.reviewTray?.templateRules) next.reviewTray = { ...next.reviewTray,
        templateRules: next.reviewTray.templateRules.filter((rule) => retainedCategory(rule.category, rule.type)) };

      if (action.type === 'hydrate' && Platform.OS !== 'web' && isAutomaticFounderProBuild()) next.founderPro = true;
      next.historyImport = normalizeHistoryImportProgress(next.historyImport);
      next.inboxCatchUp = normalizeInboxCatchUp(next.inboxCatchUp);
      if (!next.inboxCatchUp) delete next.inboxCatchUp;
      next.deletedCaptures = normalizeDeletedCaptures(next.deletedCaptures);
      if (!next.deletedCaptures) delete next.deletedCaptures;
      // Set once, at the update: until the re-read ends, `lastScanTs` moves on with every scan.
      if (action.type === 'hydrate' && Platform.OS === 'android' && next.lastScanTs > 0 && next.deletionsUnknownUntil === undefined &&
        (next.recentRereadParserVersion ?? 0) < DELETIONS_KEPT_SINCE_PARSER) next.deletionsUnknownUntil = next.lastScanTs;
      // Optional and code-owned: an unknown or malformed value is dropped, never guessed.
      next.wafraGoals = sanitizeGoalIds(next.wafraGoals);
      if (next.wafraGoals === undefined) delete next.wafraGoals;
      // Parser migrations use the resumable paged history coordinator rather
      // than monopolising the foreground JS thread with a whole-inbox reread.
      if (
        Platform.OS === 'android' &&
        next.onboarded &&
        (next.parserVersion ?? 0) < PARSER_BACKFILL_VERSION &&
        (!next.historyImport || next.historyImport.status === 'complete')
      ) {
        next.historyImport = { ...createHistoryImportProgress(Date.now()), automatic: true };
      }
      next.localCaptureQualifications = normalizeLocalCaptureQualifications(
        next.localCaptureQualifications,
        Date.now(),
      );
      // Month grouping is computed all over the app; sync the global before
      // anything renders against the hydrated state.
      applyMonthStartDay(next.monthStartDay || 1);
      applyThemePreference(next.themePreference);
      // The free Pro trial clock starts the first time the app ever opens.
      if (!next.trialStartTs) next.trialStartTs = Date.now();
      // Country from the device Region, once; the parser pack follows it. A
      // ledger written before `country` existed is migrated here — see
      // migrateCountryState for why its stored AE/SA pack alone is not proof.
      {
        const migrated = migrateCountryState({
          country: next.country,
          marketId: next.marketId,
          onboardingCountry: next.onboardingProfile?.country,
          ledgerCurrency: next.ledgerMoney?.currency ?? null,
          deviceCountry: deviceCountry(),
        });
        next.country = migrated.country;
        next.marketId = migrated.marketId;
      }
      setActiveCountry(next.country);
      setBestEffortAutoPostEnabled(next.bestEffortAutoPost);
      // The incoming state brings its own accounting currency with it, so any
      // pin held by the state being replaced must not veto its pack. A restore
      // of an SAR backup over an AED ledger is exactly that case.
      setGlobalLedgerCurrency(null);
      setActiveMarket(next.marketId);
      if (!next.language) next.language = detectLanguage();
      setLanguage(next.language === 'ar' ? 'ar' : 'en');
      // Older states can carry two rows for one card. Collapse on the way in,
      // once, rather than teaching every screen to tolerate it.
      const accountsMerged = mergeDuplicateAccounts(next);
      if (action.type === 'hydrate') markLaunchPhase('ledger-accounts-complete');
      // Before mergeImportedCardDues, which collapses per (account, due date):
      // moving a phantom copy onto the real card is what lets that collapse
      // see the two rows as the one statement they are.
      const paymentsRepaired = repairDuplicateStatements(
        repairCardPaymentAccounts(accountsMerged),
      );
      if (action.type === 'hydrate') markLaunchPhase('ledger-repairs-complete');
      const exactReparseKey = JSON.stringify([2, PARSER_BACKFILL_VERSION, next.marketId]);
      // Build 262 predates hydrationFinalizeVersion, but every state carrying
      // BOTH of these exact receipts was already persisted after this same
      // decline/dedupe/payment cleanup. Accept that one legacy shape so users do
      // not pay another 700ms maintenance launch just to mint the new receipt.
      // Restore/loadDemo never trust a receipt supplied by external state.
      const legacyFinalizationReceipt = action.type === 'hydrate' &&
        action.state.hydrationFinalizeVersion === undefined &&
        action.state.hydrationReparseKey === exactReparseKey &&
        action.state.transferNormalizationVersion === TRANSFER_NORMALIZATION_VERSION &&
        Array.isArray(action.state.transferInternalIds);
      const finalizationReceiptCurrent = action.type === 'hydrate' &&
        (action.state.hydrationFinalizeVersion === HYDRATION_FINALIZE_VERSION ||
          legacyFinalizationReceipt) &&
        // Account/card repairs can rewrite transaction attribution. A receipt
        // describes the rows that were persisted, so any rewrite invalidates it.
        paymentsRepaired.transactions === next.transactions;
      // A declined transaction moved no money, and no rescan can take one
      // back: healing only ever adds information to a row, and a message the
      // parser now suppresses never reaches the import planner to be swept.
      // Runs AFTER the account repairs (which read `state.transactions` to
      // decide which card has history) and BEFORE finalizeHydrationTransactions,
      // so nothing downstream ever sees a row this proves never happened.
      // Requires the market pack to be live, which setActiveMarket did above:
      // it re-parses stored SMS text.
      const declinesRemoved = finalizationReceiptCurrent
        ? paymentsRepaired
        : removeDeclinedTransactions(paymentsRepaired);
      if (action.type === 'hydrate') markLaunchPhase('ledger-declines-complete');
      const finalized = {
        ...declinesRemoved,
        transactions: finalizationReceiptCurrent
          ? declinesRemoved.transactions
          // Preserve user edits on the surviving account IDs. Pinning the
          // pre-merge rows here would restore deleted funding references.
          : finalizeHydrationTransactions(declinesRemoved.transactions, paymentsRepaired.transactions),
        cardDues: mergeImportedCardDues([], declinesRemoved.cardDues, declinesRemoved.accounts),
        hydrationFinalizeVersion: HYDRATION_FINALIZE_VERSION,
      };
      if (action.type === 'hydrate') markLaunchPhase('ledger-finalize-complete');
      return finalized;
    }
    case 'setComplimentaryIssuedAt':
      return state.complimentaryIssuedAt === action.issuedAt ? state : { ...state, complimentaryIssuedAt: action.issuedAt };
    case 'setPro': {
      if (action.pro && !action.confirmation) return { ...state, pro: true };
      // An ended plan forgets what Play said, so a later cached flag cannot use it.
      const { proProductId: _proProductId, proConfirmedAt: _proConfirmedAt, ...rest } = state;
      return action.pro && action.confirmation
        ? { ...rest, pro: true, proProductId: action.confirmation.productId, proConfirmedAt: action.confirmation.confirmedAt }
        : { ...rest, pro: false };
    }
    case 'unlockFounderPro':
      return state.founderPro ? state : { ...state, founderPro: true };
    case 'setLedgerMoney': {
      const current = migrateLegacyLedgerMoney(state);
      if (ledgerStateHasMoney(state) && current &&
        (current.currency !== action.ledgerMoney.currency ||
          current.exponent !== action.ledgerMoney.exponent)) {
        throw new Error('Ledger currency cannot change after money is recorded');
      }
      return { ...state, ledgerMoney: action.ledgerMoney };
    }
    case 'setMarket':
      if (!setActiveMarket(action.id)) return state;
      return { ...state, marketId: action.id };
    case 'setCountry': {
      const country = normalizeCountryCode(action.country);
      if (!country) return state;
      // An AED/SAR ledger keeps its Gulf pack; see parserMarketForCountry.
      const marketId = parserMarketForCountry(country, {
        marketId: state.marketId,
        ledgerCurrency: state.ledgerMoney?.currency ?? null,
      });
      if (!setActiveMarket(marketId)) return state;
      setActiveCountry(country);
      return {
        ...state,
        country,
        marketId,
        // The onboarding copy follows, so a resumed setup draws the same
        // country the user just chose.
        ...(state.onboardingProfile
          ? { onboardingProfile: { ...state.onboardingProfile, country } }
          : {}),
      };
    }
    case 'setUiLanguage':
      setLanguage(action.language);
      return {
        ...state,
        language: action.language,
        languagePreference: action.preference,
      };
    case 'syncSystemLanguage':
      if ((state.languagePreference ?? 'system') !== 'system') return state;
      setLanguage(action.language);
      return state.language === action.language ? state : { ...state, language: action.language };
    case 'setReviewTray': {
      const sourceKeyUpdates = new Map<string, { id: string; smsKey: string; viaPush?: boolean; walletBound?: true }>();
      for (const update of action.sourceKeyUpdates ?? []) {
        // Match the former find(): the first update for an ID wins.
        if (!sourceKeyUpdates.has(update.id)) sourceKeyUpdates.set(update.id, update);
      }
      const learned = action.learnedNotificationPackage &&
        /^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$/.test(action.learnedNotificationPackage)
        ? [...new Set([...state.trustedNotificationPackages, action.learnedNotificationPackage])].slice(-64)
        : state.trustedNotificationPackages;
      const identified = action.sourceKeyUpdates?.length ? state.transactions.map((transaction) => {
        const update = sourceKeyUpdates.get(transaction.id);
        return update ? {
          ...transaction,
          smsKey: update.smsKey,
          ...(update.viaPush !== undefined ? { viaPush: update.viaPush } : {}),
          ...(update.walletBound === true ? { walletBound: true as const } : {}),
        } : transaction;
      }) : state.transactions;
      const recorded = action.recordedPayment;
      const remembered = recorded ? identified.map((transaction) => transaction.id === recorded.id
        ? applyHealPatch(transaction, { id: recorded.id, absorbedSmsKeys: [recorded.absorbedSmsKey], walletTapTs: recorded.walletTapTs,
          // Whatever this row still waited for, a booking or a word from the bank, has come.
          unbooked: false })
        : transaction) : identified;
      const receipted = action.receiptBindings?.length
        ? withApplePayReceipts(remembered, action.receiptBindings) : remembered;
      const displaced = displacedFromReview(state.reviewTray, action.reviewTray, Date.now());
      return {
        ...state,
        reviewTray: action.reviewTray,
        ...(displaced.length ? { inboxCatchUp: applyInboxCatchUp(state.inboxCatchUp, { waiting: displaced }) } : {}),
        trustedNotificationPackages: learned,
        ...(action.applePayCardLinks ? { applePayCardLinks: normalizeApplePayCardLinks(action.applePayCardLinks) } : {}),
        ...(receipted !== state.transactions ? { transactions: receipted } : {}),
        ...(action.localCaptureQualifications
          ? { localCaptureQualifications: action.localCaptureQualifications }
          : {}),
      };
    }
    case 'recordIosCaptureWarning':
      return { ...state, iosCaptureWarning: action.warning };
    case 'clearIosCaptureWarning':
      return state.iosCaptureWarning?.nativeWarningId === action.expectedWarningId
        ? { ...state, iosCaptureWarning: null }
        : state;
    case 'postLinkedApplePay': {
      const existing = withApplePayReceipts(state.transactions, action.receiptBindings);
      // The tray in this action already records each merged tap as counted.
      // That is only true if its bank alert took the receipt in this same
      // write; otherwise refuse the whole action and let every tap ask.
      for (const binding of action.receiptBindings ?? []) {
        if (!existing.some((row) => row.id === binding.id && row.applePayReceiptKey === binding.applePayReceiptKey)) {
          throw new Error('Apple Pay receipt was not recorded on its bank alert');
        }
      }
      // A tap whose receipt is already on its row (a restored ledger) changes
      // only the tray, which must still be written.
      if (action.transactions.length === 0 && existing === state.transactions &&
        action.reviewTray === state.reviewTray) return state;
      assertImportBatchMoney(state, {
        importMoney: action.ledgerMoney, transactions: action.transactions,
        newAccounts: [], newDues: [], newBills: [], snapshots: {}, updates: [],
      });
      return {
        ...state,
        ledgerMoney: action.ledgerMoney,
        reviewTray: action.reviewTray,
        transactions: action.transactions.length === 0 ? existing : sortTxs([...action.transactions, ...existing]),
        ...withUsage(state, transactionsUsage(action.transactions, Date.now())),
      };
    }
    case 'setApplePayCardLinks':
      return { ...state, applePayCardLinks: normalizeApplePayCardLinks(action.links) };
    case 'promoteReviewAlert': {
      assertImportBatchMoney(state, {
        importMoney: action.ledgerMoney, transactions: [action.transaction],
        newAccounts: [], newDues: [], newBills: [], snapshots: {}, updates: [],
      });
      // The phone wallet may have reported the same purchase already.
      const settled = settleConfirmedAlert(state, action.transaction);
      return {
        ...state,
        ...(action.applePayCardLinks ? { applePayCardLinks: normalizeApplePayCardLinks(action.applePayCardLinks) } : {}),
        ledgerMoney: action.ledgerMoney,
        reviewTray: action.reviewTray,
        trustedNotificationPackages: action.learnedNotificationPackage &&
          /^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$/.test(action.learnedNotificationPackage)
          ? [...new Set([...state.trustedNotificationPackages, action.learnedNotificationPackage])].slice(-64)
          : state.trustedNotificationPackages,
        ...withUsage(state, action.usage),
        ...withReturned(state, [action.transaction]),
        transactions: sortTxs([
          settled.row,
          ...settled.ledger.map((transaction) =>
            transaction.id === action.counterpartId
              ? { ...transaction, isTransfer: true }
              : transaction),
        ]),
      };
    }
    case 'setThemePreference': {
      // Applied here as well as on hydrate, so the palette turns over on the
      // same tick the setting is written rather than on the next launch.
      applyThemePreference(action.preference);
      return { ...state, themePreference: action.preference };
    }
    case 'setPaydayPlan': {
      const { plan } = action;
      if (!state.hydrated || (plan && (!Number.isInteger(plan.day) || plan.day < 1 || plan.day > 31 ||
        !Number.isSafeInteger(plan.reserveFils) || plan.reserveFils < 0 || plan.currency !== state.ledgerMoney?.currency))) return state;
      return { ...state, paydayPlan: plan };
    }
    case 'setMonthStartDay': {
      const day = Math.min(28, Math.max(1, Math.round(action.day) || 1));
      if (day === state.monthStartDay) return state;
      applyMonthStartDay(day);
      // A new array identity for the transactions, deliberately.
      //
      // This setting reshapes every month boundary in the app, but it lives in
      // a module-global that `monthKey` reads at call time — nothing about
      // `state.transactions` changes when it moves. Every figure memoised on
      // `[state.transactions, period]` therefore kept its old value: Home's
      // hero still showed the calendar month's saving while Leaving soon,
      // memoised on `[state]`, had already switched to the salary month. Two
      // panels of one screen, two definitions of "this month", until a
      // transaction was added or the app restarted.
      //
      // Copying the array is what tells those memos the world moved. It is
      // O(n) once, on a setting the user changes approximately never.
      return { ...state, monthStartDay: day, transactions: [...state.transactions] };
    }
    case 'addTransaction': {
      const requestedMoney = action.ledgerMoney;
      if (requestedMoney) {
        const currentMetadata = ledgerMoneySpec(requestedMoney.currency);
        if (!currentMetadata || currentMetadata.exponent !== requestedMoney.exponent ||
          currentMetadata.schemaVersion !== requestedMoney.schemaVersion) {
          throw new Error('Unsupported ledger currency');
        }
        if (ledgerStateHasMoney(state) && state.ledgerMoney &&
          (state.ledgerMoney.currency !== requestedMoney.currency ||
            state.ledgerMoney.exponent !== requestedMoney.exponent)) {
          throw new Error('Ledger currency cannot change after money is recorded');
        }
      }
      return {
        ...state,
        ...(requestedMoney && !ledgerStateHasMoney(state) ? { ledgerMoney: requestedMoney } : {}),
        transactions: insertSortedTransaction(action.transaction, state.transactions),
        ...withUsage(state, transactionsUsage([action.transaction], Date.now())),
        ...withReturned(state, [action.transaction]),
      };
    }
    case 'editTransaction': {
      const index = state.transactions.findIndex((transaction) => transaction.id === action.id);
      if (index < 0) return state;
      const previous = state.transactions[index];
      let edited = applyTransactionEdit(previous, action.patch);
      // Correcting the money a taught format read, while the row is still
      // marked "Auto-added — check", un-learns that format. So does correcting
      // the answer it was learned from.
      const corrected = !!previous.learnedFormatId &&
        (edited.amountFils !== previous.amountFils || edited.type !== previous.type);
      if (corrected) {
        const { learnedFormatId: _unlearned, ...rest } = edited;
        edited = rest;
      }
      const transactions = state.transactions.slice();
      transactions[index] = edited;
      // The ledger is already newest-first. Replacing one row cannot disturb
      // that order unless its posting date actually changed, so do not walk the
      // complete 10k-20k array merely to prove it is still sorted after a title,
      // category, amount, account or transfer edit.
      // A changed amount or direction on an auto-added row is the wrong-money signal (usage-counts.ts).
      const moneyCorrected = edited.amountFils !== previous.amountFils || edited.type !== previous.type;
      return {
        ...state,
        ...(corrected ? unlearnInductionOf(state, [previous]) : {}),
        ...(moneyCorrected && usageCountsAllowed(state)
          ? { usageCounts: personUsage(state.usageCounts, [previous], 'correctedOrDeleted', Date.now()) } : {}),
        transactions: edited.date !== previous.date ? sortTxs(transactions) : transactions,
      };
    }
    case 'deleteTransaction': {
      // Deleting an auto-added row is the same as undoing it: a rescan or
      // history re-read of that alert must not bring it back.
      const removed = state.transactions.filter((t) => t.id === action.id);
      const bestEffortUndone = tombstonesForRemoved(state.bestEffortUndone, removed, state.ledgerMoney?.currency);
      // Deleting a row a taught format added, or the row it was learned from, un-learns that format too.
      const unlearned = unlearnFormatsOf(state, removed);
      return {
        ...state,
        transactions: state.transactions.filter((t) => t.id !== action.id),
        reviewTray: recordRemovedNotificationObservations(state.reviewTray, removed, Date.now()),
        ...withDeleted(state, removed),
        ...(bestEffortUndone ? { bestEffortUndone } : {}),
        ...(unlearned !== state.privateAlertFormats ? unlearnInductionOf(state, removed) : {}),
        ...(usageCountsAllowed(state) ? { usageCounts: personUsage(state.usageCounts, removed, 'correctedOrDeleted', Date.now()) } : {}),
        // A deleted row a shared-library pattern added demotes that pattern.
        ...(removed.some((t) => t.learnedFormatId) ? { formatLibrary: demoteLibraryRows(state.formatLibrary, removed) } : {}),
      };
    }
    case 'answerTaught': {
      // The row an answer in Review made keeps the layout learned from it, so that taking the answer back takes the lesson back.
      const row = state.transactions.find((t) => t.smsKey === action.smsKey);
      return !row || row.bestEffort || row.learnedFormatId === action.formatId ? state
        : { ...state, transactions: state.transactions.map((t) => (t === row ? { ...t, learnedFormatId: action.formatId } : t)) };
    }
    case 'resolveBestEffort': {
      const row = state.transactions.find((t) => t.id === action.id);
      if (!row?.bestEffort) return state;
      if (action.outcome === 'undo') {
        // Removal and tombstone land in one state write, so no rescan can
        // observe the row gone without its tombstone.
        return {
          ...state,
          transactions: state.transactions.filter((t) => t.id !== action.id),
          reviewTray: recordRemovedNotificationObservations(state.reviewTray, [row], Date.now()),
          bestEffortUndone: tombstonesForRemoved(state.bestEffortUndone, [row], state.ledgerMoney?.currency) ??
            state.bestEffortUndone,
          // The bank's other messages about it stay away as well.
          ...withDeleted(state, [row]),
          // An undo of a row a taught format added un-learns that format.
          ...unlearnInductionOf(state, [row]),
          ...(usageCountsAllowed(state) ? { usageCounts: personUsage(state.usageCounts, [row], 'correctedOrDeleted', Date.now()) } : {}),
        };
      }
      // "Looks right" settles the row: its format stays learned and the row
      // no longer links to it, so later edits are the person's own.
      const { bestEffort: _checked, learnedFormatId: _settled, ...confirmed } = row;
      return {
        ...state,
        transactions: state.transactions.map((t) => (t.id === action.id ? confirmed : t)),
        ...(usageCountsAllowed(state) ? { usageCounts: personUsage(state.usageCounts, [row], 'confirmedLater', Date.now()) } : {}),
      };
    }
    case 'dismissCheckingCorrections':
      return state.checkingCorrections?.length ? { ...state, checkingCorrections: undefined } : state;
    case 'backupMade':
      return { ...state, lastBackupAt: action.at };
    case 'dismissBackupReminder':
      return { ...state, backupReminderDismissedAt: action.at };
    case 'setBestEffortAutoPost':
      setBestEffortAutoPostEnabled(action.enabled);
      return { ...state, bestEffortAutoPost: action.enabled };
    case 'setShareAlertFormats':
      // undefined restores "never chose" (default on); only booleans are choices.
      return { ...state, shareAlertFormatsV1: typeof action.enabled === 'boolean' ? action.enabled : undefined,
        ...(action.enabled === false ? { reviewTray: stripReviewShareCandidates(state.reviewTray) } : {}) };
    case 'setShareProductActivity':
      return { ...state, shareProductActivity: PRODUCT_ACTIVITY_NATIVE && state.hydrated && action.enabled === true };
    case 'setShareUsageCounts':
      // Forget every queued count and id. Keep local day and week guards
      // to avoid recounting the same phone when sharing resumes.
      if (action.enabled) return { ...state, shareUsageCounts: true };
      return { ...state, shareUsageCounts: false, usageCounts: clearedUsageCounts(state.usageCounts) };
    case 'recordUsageCounts': {
      // A recording that changes nothing (a second open the same day) keeps the
      // same state: no re-render and no ledger write.
      const usageCounts = recordedUsage(state, action.delta);
      return usageCounts && usageCounts !== state.usageCounts ? { ...state, usageCounts } : state;
    }
    case 'usageProgress': {
      const counts = state.usageCounts;
      if (!counts || !state.hydrated || (action.day && !usageCountsAllowed(state))) return state;
      const usageCounts = action.day ? stageProgress(counts, action.day, action.batch, action.version ?? '') : finishProgress(counts, action.batch);
      return usageCounts === counts ? state : { ...state, usageCounts };
    }
    case 'usageCountsAttempted':
      return state.hydrated ? { ...state, usageCounts: stampUsageAttempt(state.usageCounts, action.at, action.batches) } : state;
    case 'usageCountsSent':
      return state.hydrated ? { ...state, usageCounts: dropUsageDays(state.usageCounts, action.days) } : state;
    case 'setShareMessagePatterns':
      return { ...state, shareMessagePatterns: action.enabled };
    case 'formatLibrarySynced':
      return state.hydrated ? { ...state, formatLibrary: applyFormatLibrarySync(state.formatLibrary, action.result, action.now) } : state;
    case 'setSharedAlertFormats':
      return { ...state, sharedAlertFormats: normalizeSharedAlertFormatState(
        { etag: action.etag, fetchedAt: action.fetchedAt, formats: action.formats }) };
    case 'touchSharedAlertFormats':
      return { ...state, sharedAlertFormats: { ...(state.sharedAlertFormats ?? emptySharedAlertFormatState()), fetchedAt: action.fetchedAt } };
    case 'clearSharedAlertFormats':
      return { ...state, sharedAlertFormats: emptySharedAlertFormatState() };
    case 'importBatch': {
      const applied = applyMaterializedImportBatch(state, action);
      const imported = action.possibleDuplicatesPosted?.length
        ? { ...applied, reviewTray: recordPossibleDuplicatesPosted(applied.reviewTray ?? emptyAlertReviewTray(),
          action.possibleDuplicatesPosted, Date.now()) }
        : applied;
      return action.localCaptureQualifications
        ? { ...imported, localCaptureQualifications: action.localCaptureQualifications }
        : imported;
    }
    case 'undoBatch': {
      const ids = new Set(action.ids);
      // Undoing an import also undoes its auto-added rows for good.
      const undone = state.transactions.filter((t) => ids.has(t.id));
      const bestEffortUndone = tombstonesForRemoved(state.bestEffortUndone, undone, state.ledgerMoney?.currency);
      const unlearned = unlearnFormatsOf(state, undone);
      return {
        ...state,
        transactions: state.transactions.filter((t) => !ids.has(t.id)),
        reviewTray: recordRemovedNotificationObservations(state.reviewTray, undone, Date.now()),
        ...withDeleted(state, undone),
        ...(bestEffortUndone ? { bestEffortUndone } : {}),
        ...(unlearned !== state.privateAlertFormats ? unlearnInductionOf(state, undone) : {}),
        ...(usageCountsAllowed(state) ? { usageCounts: personUsage(state.usageCounts, undone, 'correctedOrDeleted', Date.now()) } : {}),
        ...(undone.some((t) => t.learnedFormatId) ? { formatLibrary: demoteLibraryRows(state.formatLibrary, undone) } : {}),
      };
    }
    case 'upsertBudget': {
      if (action.budget.limitFils !== 0) requireSelectedLedgerMoney(state);
      const others = state.budgets.filter((b) => b.category !== action.budget.category);
      const previous = state.budgets.find((b) => b.category === action.budget.category);
      // Usage counts: a new budget, or a changed limit; saving the same limit again is not an update.
      return { ...state, budgets: [...others, action.budget],
        ...(previous?.limitFils === action.budget.limitFils ? {} : withUsage(state, budgetUsage(!previous, Date.now()))) };
    }
    case 'deleteBudget':
      return { ...state, budgets: state.budgets.filter((b) => b.category !== action.category) };
    case 'addAccount':
      if (action.account.openingFils !== 0 || (action.account.snapshotFils ?? 0) !== 0 ||
        (action.account.creditLimitFils ?? 0) !== 0) requireSelectedLedgerMoney(state);
      return { ...state, accounts: [...state.accounts, action.account] };
    case 'editAccount':
      if ((action.patch.openingFils ?? 0) !== 0 || (action.patch.snapshotFils ?? 0) !== 0 ||
        (action.patch.creditLimitFils ?? 0) !== 0) requireSelectedLedgerMoney(state);
      return {
        ...state,
        accounts: state.accounts.map((a) => (a.id === action.id ? { ...a, ...action.patch } : a)),
      };
    case 'setGoals':
      // Onboarding's "What should Wafra do?". Code-owned ids only; no money.
      return { ...state, wafraGoals: sanitizeGoalIds(action.goals) ?? [] };
    case 'setKnownBanks': {
      // The user's own answer to "Which banks text you?". One bank is an
      // unambiguous label for every account nothing else could name; several
      // are left for the per-account picker.
      const knownBanks = sanitizeKnownBanks(action.names);
      return {
        ...state,
        knownBanks,
        accounts: accountsLabelledWithBank(state.accounts, singleKnownBank(knownBanks)),
      };
    }
    case 'mergeRenewedCard':
      // The bank reissued the card; the user confirmed the two rows are one.
      return mergeRenewedCard(state, action.oldId, action.newId);
    case 'markCardsDistinct':
      return markCardsDistinct(state, action.id);
    case 'deleteAccount': {
      // Auto-added rows removed with the account must not come back on the
      // next rescan either.
      const removed = state.transactions.filter((t) => t.accountId === action.id);
      const bestEffortUndone = tombstonesForRemoved(state.bestEffortUndone, removed, state.ledgerMoney?.currency);
      return {
        ...state,
        reviewTray: recordRemovedNotificationObservations(state.reviewTray, removed, Date.now()),
        ...withDeleted(state, removed, state.accounts.filter((a) => a.id === action.id)),
        ...(bestEffortUndone ? { bestEffortUndone } : {}),
        // A Wallet card linked to this account asks in Review again.
        ...(state.applePayCardLinks?.some((link) => link.accountId === action.id)
          ? { applePayCardLinks: state.applePayCardLinks.filter((link) => link.accountId !== action.id) } : {}),
        accounts: state.accounts.filter((a) => a.id !== action.id),
        transactions: state.transactions.filter((t) => t.accountId !== action.id).map((row) => {
          if (row.cashOutAccountId !== action.id) return row;
          // The card still owns its receipt when the bank account goes away.
          const { cashOutAccountId: _account, cashOutDate: _date, cashOutTs: _debitClock, ...receipt } = row;
          return receipt;
        }),
        cardDues: state.cardDues.filter((d) => d.accountId !== action.id),
        accountHints: Object.fromEntries(
          Object.entries(state.accountHints).filter(([, v]) => v !== action.id),
        ),
      };
    }
    case 'addBill':
      if (action.bill.amountFils !== 0) requireSelectedLedgerMoney(state);
      return { ...state, bills: [...state.bills, action.bill] };
    case 'editBill': {
      const index = state.bills.findIndex((b) => b.id === action.id);
      if (index < 0) return state;
      const edited = applyBillEdit(state.bills[index], action.patch);
      if (!edited || edited === state.bills[index]) return state;
      if (action.patch.amountFils !== undefined) requireSelectedLedgerMoney(state);
      const bills = state.bills.slice();
      bills[index] = edited;
      return { ...state, bills };
    }
    case 'deleteBill':
      return { ...state, bills: state.bills.filter((b) => b.id !== action.id),
        ...withDeleted(state, [], [], state.bills.filter((b) => b.id === action.id)),
        transactions: state.transactions.map((row) => {
          if (row.billPayment?.billId !== action.id) return row;
          const { billPayment: _link, ...unlinked } = row;
          return unlinked;
        }) };
    case 'setAccountBalance':
      return reduceSetAccountBalance(state, action.id, action.fils, action.ts);
    case 'setSubscriptionCancelled': {
      const key = action.merchant.trim().toLowerCase();
      if (!key || UNSAFE_RECORD_KEYS.has(key)) return state;
      const rest: Record<string, string | null> = {};
      for (const [merchant, on] of Object.entries(state.cancelledSubscriptions ?? {})) {
        if (merchant !== key) rest[merchant] = on;
      }
      if (action.cancelledOn === null) return { ...state, cancelledSubscriptions:
        isScopedSubscriptionKey(key) ? { ...rest, [key]: null } : rest };
      if (!/^\d{4}-\d{2}-\d{2}$/.test(action.cancelledOn)) return state;
      return { ...state, cancelledSubscriptions: { ...rest, [key]: action.cancelledOn } };
    }
    case 'markBillPaid': {
      const target = state.bills.find((bill) => bill.id === action.id);
      if (!target || target.paidMonths.includes(action.month)) return state;
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(action.month) ||
        !isSpending(action.transaction) ||
        action.transaction.source !== 'manual' || !Number.isSafeInteger(action.transaction.amountFils) ||
        action.transaction.amountFils <= 0) return state;
      // Capture can land while the confirmation is open. Recheck the same
      // all-bill projection as the screen, including competing payment claims,
      // for the requested money month before recording another expense. A proven
      // subscription renewal can change the projected amount without rewriting
      // the saved baseline; reject confirmations quoting an older projection.
      const current = billsForMonth(state.bills, state.transactions,
        new Date(`${monthStartISO(action.month)}T12:00:00`),
        liveAccountIds(state.accounts), internalTransferIdsForState(state))
        .find((row) => row.bill.id === action.id);
      if (!current || current.status === 'paid' ||
        action.transaction.amountFils !== current.bill.amountFils) return state;
      requireSelectedLedgerMoney(state);
      const bills = state.bills.map((b) =>
        b.id === action.id && !b.paidMonths.includes(action.month)
          ? { ...b, paidMonths: [...b.paidMonths, action.month] }
          : b,
      );
      const transaction = { ...action.transaction, billPayment: { billId: action.id, month: action.month },
        ...(target.importIdentity ? { billIdentity: target.importIdentity } : {}) };
      return { ...state, bills, transactions: sortTxs([transaction, ...state.transactions]) };
    }
    case 'upsertCardDue': {
      if (action.due.totalDueFils !== 0 || action.due.minDueFils !== 0 || action.due.paidFils !== 0) {
        requireSelectedLedgerMoney(state);
      }
      return {
        ...state,
        cardDues: mergeImportedCardDues(state.cardDues, [action.due], state.accounts),
      };
    }
    case 'payCardDue': {
      if (action.amountFils !== 0 || action.transaction) requireSelectedLedgerMoney(state);
      // Full payments already have a statement-owned settlement link. A
      // partial payment needs a receipt-owned target that survives later taps.
      const selected = state.cardDues.find(d => d.id === action.id);
      const receipt = action.transaction;
      const payment = !action.settledAt && selected && receipt?.source === 'manual' &&
        receipt.type === 'income' && receipt.isTransfer === true && receipt.accountId === selected.accountId &&
        receipt.amountFils === action.amountFils
        ? { ...receipt, manualStatementDueDate: selected.dueDate } : receipt;
      const cardDues = state.cardDues.map((d) =>
        d.id === action.id
          ? {
              ...d,
              // "Mark paid" records a transfer AND used to add the same amount
              // here, so the payment counted twice. Since the settled statement
              // could only absorb it once, the surplus spilled onto the next
              // statement and marked it paid without a real payment. The
              // recorded transfer is the single source of truth; paidFils only
              // moves when no transaction backs the payment.
              paidFils: action.transaction ? d.paidFils : d.paidFils + action.amountFils,
              settledAt: action.settledAt ?? d.settledAt,
              settledByTransactionId: action.settledAt ? action.transaction?.id : d.settledByTransactionId,
            }
          : d,
      );
      const transactions = payment
        ? sortTxs([payment, ...state.transactions])
        : state.transactions;
      return { ...state, cardDues, transactions };
    }
    case 'setMerchantOverride': {
      const key = action.merchant.trim().toLowerCase();
      const direction = action.direction ?? getCategory(action.category, state.customCategories).type;
      if (!key || !categorySupportsType(action.category, direction)) return state;
      const ruleKey = scopedMerchantOverrideKey(key, direction);
      const merchantOverrides = { ...state.merchantOverrides, [ruleKey]: action.category };
      // The UI count and the mutation use the same direction-aware predicate.
      // Saving a future rule leaves existing classifications untouched.
      const transactions = action.applyToExisting ? state.transactions.map((transaction) =>
        overrideAppliesTo(transaction, key, direction)
          ? { ...transaction, category: action.category } : transaction) : state.transactions;
      return { ...state, merchantOverrides, transactions };
    }
    case 'setBillAlias': {
      const key = billAliasKey(action.sourceTitle, action.billIdentity);
      const alias = validBillAlias(action.alias.title, action.alias.category);
      if (!key || !alias) return state;
      const billAliases = { ...state.billAliases, [key]: alias };
      const transactions = action.applyToExisting
        ? applyBillAliasToTransactions(state.transactions, action.sourceTitle, action.billIdentity, alias)
        : state.transactions;
      return { ...state, billAliases, transactions };
    }
    case 'setNotSubscription': {
      const key = action.merchant.trim().toLowerCase();
      const rest = state.notSubscriptions.filter((m) => m !== key);
      return { ...state, notSubscriptions: action.dismissed ? [...rest, key] : rest };
    }
    case 'reassignAccountHint':
      return {
        ...state,
        accountHints: { ...state.accountHints, [action.last4]: action.accountId },
      };
    case 'addGoal':
      if (action.goal.targetFils !== 0 || action.goal.savedFils !== 0) requireSelectedLedgerMoney(state);
      return { ...state, goals: [...state.goals, action.goal] };
    case 'editGoal':
      if ((action.patch.targetFils ?? 0) !== 0 || (action.patch.savedFils ?? 0) !== 0) {
        requireSelectedLedgerMoney(state);
      }
      return {
        ...state,
        goals: state.goals.map((g) => (g.id === action.id ? { ...g, ...action.patch } : g)),
      };
    case 'deleteGoal':
      return { ...state, goals: state.goals.filter((g) => g.id !== action.id) };
    case 'setOnboardingPlan':
      return { ...state, onboardingPlan: action.plan };
    case 'setOnboardingProfile':
      return { ...state, onboardingProfile: action.profile };
    case 'setUserName': {
      const userName = normalizePreferredName(action.name);
      return userName && userName !== state.userName ? { ...state, userName } : state;
    }
    case 'activateOnboardingPlan': {
      // React Strict Mode may replay an effect. Clearing the pending plan in
      // the same reducer action makes activation idempotent even then.
      if (!state.onboardingPlan) return state;
      if (action.budgets.some((budget) => budget.limitFils !== 0) ||
        action.goals.some((goal) => goal.targetFils !== 0 || goal.savedFils !== 0)) {
        requireSelectedLedgerMoney(state);
      }
      const merged = mergeDeferredOnboardingPlan(
        state.budgets,
        state.goals,
        action.budgets,
        action.goals,
      );
      return {
        ...state,
        onboardingPlan: null,
        budgets: merged.budgets,
        goals: merged.goals,
      };
    }
    case 'setAppLock':
      return { ...state, appLock: action.enabled };
    case 'setPrivacyPreferences':
      return { ...state, ...action.patch };
    case 'setDailySummary':
      return { ...state, dailySummary: action.enabled };
    case 'setPrivateMode':
      return {
        ...state,
        privateMode: action.enabled,
        ...(action.enabled ? { reviewTray: stripReviewShareCandidates(state.reviewTray) } : {}),
        // The change is immediate and retroactive: no low-confidence message
        // body survives after the switch says local-only.
        transactions: action.enabled
          ? state.transactions.map(withoutCaptureText)
          : state.transactions,
      };
    case 'setCaptureOptOut':
      return { ...state, captureOptOut: action.enabled };
    case 'setAndroidCaptureSources':
      return { ...state, androidCaptureSources: action.sources };
    case 'recordStatementCoverage': {
      const duplicate = state.statementCoverage.find((item) =>
        item.sourceKey === action.entry.sourceKey && item.startDate === action.entry.startDate &&
        item.endDate === action.entry.endDate && item.format === action.entry.format);
      const nextEntry = duplicate ? { ...duplicate, importedAt: action.entry.importedAt } : action.entry;
      const without = duplicate
        ? state.statementCoverage.filter((item) => item.id !== duplicate.id)
        : state.statementCoverage;
      return { ...state, statementCoverage: [...without, nextEntry]
        .sort((a, b) => b.importedAt - a.importedAt).slice(0, 80) };
    }
    case 'setHistoryImport':
      return { ...state, historyImport: action.progress };
    case 'applyFxUpdates': {
      const updates = new Map(action.updates.map((update) => [update.id, update]));
      if (updates.size === 0) return state;
      let changed = false;
      const transactions = state.transactions.map((tx) => {
        const update = updates.get(tx.id);
        // A bank-quoted AED equivalent is final, and so is the amount the
        // person set. A late response from a reference request must never
        // replace it.
        if (!update || tx.fxSource !== 'fallback' || tx.announcedFils !== undefined) return tx;
        changed = true;
        return { ...tx, ...update };
      });
      return changed ? { ...state, transactions } : state;
    }
    case 'setOnboarded':
      return { ...state, onboarded: true };
    case 'clearAll':
      return {
        ...EMPTY_STATE,
        hydrated: true,
        // False only for a ledger that never opened (storage-recovery.tsx):
        // the first screen is where a backup file is restored.
        onboarded: state.onboarded,
        // Erasing ledger data is not consent to restart capture. Android can
        // retain READ_SMS across this in-app erase, so preserve the explicit
        // opt-out or the forced post-erase scan would immediately rebuild the
        // entries the user just deleted.
        captureOptOut: state.captureOptOut,
        // Founder access belongs to this installation, not to ledger data.
        pro: state.pro,
        proProductId: state.proProductId,
        proConfirmedAt: state.proConfirmedAt,
        founderPro: state.founderPro,
        // Erasing a ledger must not mint another local trial on the next
        // hydrate or discard the original absolute entitlement deadline.
        trialStartTs: state.trialStartTs,
        // A capture preference, like the opt-out above; not ledger data.
        bestEffortAutoPost: state.bestEffortAutoPost,
        shareAlertFormatsV1: state.shareAlertFormatsV1,
        // An opt-out of anonymous usage counts survives an erase, like the other capture choices.
        ...(state.shareUsageCounts === false ? { shareUsageCounts: false } : {}),
        // Message pattern sharing is on by default; an explicit opt-out survives an erase.
        ...(state.shareMessagePatterns === false ? { shareMessagePatterns: false } : {}),
        accounts: [SEED_ACCOUNTS[2]],
      };
    case 'blockPersistence':
      return { ...state, hydrated: false };
    default:
      return state;
  }
}

/**
 * Rescan healing: a message that deduped against an existing SMS row but now
 * parses BETTER (named merchant, real category, transfer flag) upgrades that
 * row in place instead of requiring an erase + reimport.
 */
export type { TxHealUpdate } from '@/lib/types';


/** The reading the person confirmed on a Possible transaction card. */
export interface PossibleConfirmationInput {
  expectedAccountId: string;
  money: UniversalMoney;
  direction: 'debit' | 'credit';
  merchant: string | null;
}

/** What the person confirmed on a Possible transaction; see teachPossibleTransaction. */
export interface PossibleTransactionTeaching {
  source: PossibleTransactionSource;
  observedAt: number;
  amount: UniversalMoney;
  direction: 'debit' | 'credit';
  merchant: string | null;
  /** The answer already taught the layout of the whole message: only what read this message until now has to go. */
  byLayout?: boolean;
}

/** What an answered question taught: whether the next message like it is added, and the waiting questions answered with it. */
export interface LearnedFromAnswer {
  learned: boolean;
  alike: string[];
}

interface StoreValue {
  state: AppState;
  /** Latest reducer snapshot, including dispatches React has not rendered yet. */
  getStateSnapshot: () => AppState;
  /** Invalidates in-flight work when restore/erase replaces the whole ledger. */
  getStateGeneration: () => number;
  /**
   * Non-null when persistence has failed in this process.
   *
   * Deliberately NOT part of `AppState`: `persist` writes everything in
   * AppState except `hydrated`, so a storage-failure flag living there would
   * be serialised into the very record whose write just failed.
   *
   * When this is set because HYDRATION failed, the state above was not read
   * from disk and saving is latched off — so `state.onboarded === false` here
   * means "we could not read your ledger", not "you are a new user". A screen
   * that shows onboarding needs to check this before it offers a fresh start.
   */
  storageFailure: StorageFailure | null;
  /**
   * The newest change is on screen but not on this phone: its save failed and
   * none has succeeded since. False while saving is off on purpose (an erase,
   * the recovery screen), where nothing was lost.
   */
  unsavedChange: boolean;
  /** Whether recovery protects an intact ledger or rebuilds after a completed erase. */
  storageRecoveryState: StorageRecoveryState;
  /**
   * True when HYDRATION failed and writes are latched off.
   *
   * Narrower than `storageFailure`, which is also set by a failed save. This
   * is the one that means "what is on screen is not the user's data", and it
   * is what the recovery screen keys on: while it is true, no surface may
   * offer onboarding, a fresh start or sample data, because the first save
   * afterwards would write that over a ledger that is still on the device.
   */
  hydrationFailed: boolean;
  /** A retry is in flight. The recovery screen stays up either way. */
  retryingHydration: boolean;
  /**
   * Read the ledger again. Resolves to whether the read SUCCEEDED — returned
   * rather than left to `hydrationFailed`, because a caller awaiting this has
   * a stale closure over that flag and would have to guess from whether it is
   * still mounted.
   */
  retryHydration: () => Promise<boolean>;
  createCustomCategory: (name: string, type: TransactionType) => CreateCustomCategoryResult;
  addTransaction: (t: Omit<Transaction, 'id'>, ledgerMoney?: LedgerMoneySpec) => void;
  editTransaction: (id: string, patch: Partial<Omit<Transaction, 'id'>>) => void;
  resolveTransfers: (request: Omit<TransferDecisionRequest, 'now'> & { expectedGeneration?: number }) => Promise<void>;
  resolveTransferBatch: (request: Omit<TransferDecisionBatchRequest, 'now'> & { expectedGeneration?: number }) => Promise<void>;
  deleteTransaction: (id: string) => void;
  /** "Looks right" clears the Auto-added marker; "undo" removes the row for good. */
  resolveBestEffort: (id: string, outcome: 'confirm' | 'undo') => void;
  /** The person read the "removed because the bank said it did not go through" notice. */
  dismissCheckingCorrections: () => void;
  /**
   * The person says a backup file made at `madeAt` is saved. Neither phone
   * tells an app whether a share sheet was used or closed, so only their own
   * answer may set this: a wrong "last backup" is worse than none.
   */
  recordBackup: (madeAt: number) => void;
  /** "Not now" on the backup reminder (backup-reminder.ts). */
  dismissBackupReminder: () => void;
  setBestEffortAutoPost: (enabled: boolean) => Promise<void>;
  /** Opt in or out of sharing the shape of formats this person teaches. */
  setShareAlertFormats: (enabled: boolean) => Promise<void>;
  /** "Share anonymous usage counts" (default on). Off also drops unsent counts. */
  setShareUsageCounts: (enabled: boolean) => Promise<void>;
  /** Separate native opt-in. Private Mode suspends sharing regardless of this choice. */
  setShareProductActivity: (enabled: boolean) => Promise<void>;
  /** Add anonymous usage counts (usage-counts.ts); ignored while sharing is off or in Private Mode. */
  recordUsageCounts: (delta: UsageDelta) => void;
  /** With a day, freeze unsent counters. Without one, acknowledge only this batch. */
  updateUsageProgress: (batch: string, day?: string, version?: string) => void;
  /** An upload attempt started: its time and the random batch id of each day sent. */
  markUsageCountsAttempted: (batches: Record<string, string>) => void;
  /** Days the server took (or refused as malformed) are dropped. */
  dropSentUsageCounts: (days: string[]) => void;
  /** "Share anonymous message patterns" (default on). */
  setShareMessagePatterns: (enabled: boolean) => Promise<void>;
  /** Apply a background library sync (format-library-runtime.ts) to the current state. */
  recordFormatLibrarySync: (result: FormatLibrarySyncResult) => void;
  /** Replace the downloaded shared-shape list (re-validated). Persisted best-effort. */
  replaceSharedAlertFormats: (etag: string | null, formats: SharedAlertFormat[]) => void;
  /** A fetch found nothing new: only restart the 24h clock. */
  touchSharedAlertFormats: () => void;
  clearSharedAlertFormats: () => void;
  /**
   * Bulk import. `durable` resolves only after SQLCipher has committed the
   * rows; relay callers must await it before acknowledging the server queue.
   */
  importBatch: (
    input: ImportBatchInput,
    qualifications?: readonly LocalCaptureDeclineQualificationMapping[],
  ) => ImportReceipt;
  /** `mode` 'hold-source' only for a caller that keeps its source on deferral. */
  stageReviewAlerts: (
    items: ReviewEntry[],
    qualifications?: readonly LocalCaptureReviewQualificationCandidate[],
    sourceBindings?: readonly ReviewSourceBinding[],
    mode?: ReviewAdmissionMode,
  ) => ReviewStageReceipt & { qualificationIds: string[] };
  /**
   * `recordedOnAccountId`: only with 'duplicate' on a captured Apple Pay
   * purchase, the account the person had chosen for it. When the ledger holds
   * the bank's alert for that purchase on the same account, the Wallet card
   * is remembered there, so its later purchases settle on their own.
   * `recordedTransactionId`: only with 'duplicate', the row a refused add named
   * (ReviewPromotionError.transactionId). It remembers the message.
   */
  dismissReviewAlert: (
    id: string,
    outcome: ReviewResolutionOutcome,
    options?: { recordedOnAccountId?: string; recordedTransactionId?: string },
  ) => Promise<void>;
  promoteReviewAlert: (input: PromoteReviewAlertInput) => Promise<'added' | 'duplicate'>;
  /**
   * iPhone Apple Pay: post the captured reviews whose Wallet card is linked
   * to an account, planned against the authoritative ledger in this same
   * synchronous turn. A purchase the bank's own alert already recorded is
   * resolved as counted in the same write and is not in `posted`: staging it
   * finds that decision and adds nothing. Everything else not in `posted`
   * belongs in Review as before.
   * Await `durable` before acknowledging the native receipts.
   */
  postLinkedApplePay: (
    items: readonly ReviewEntry[],
    options?: LinkedApplePayOptions,
  ) => { posted: string[]; durable: Promise<void> };
  /** Forget one Wallet card's account; its next purchase asks in Review again. */
  forgetApplePayCardLink: (cardOrPass: string) => Promise<void>;
  /**
   * Flush the current authoritative snapshot to SQLCipher. Relay callers use
   * this before acknowledging a row that deduped against in-memory state.
   */
  ensureDurable: () => Promise<void>;
  addPrivateAlertFormat: (template: PrivateAlertFormat) => Promise<void>;
  /**
   * "Teach once": after the person added a Possible transaction, learn that
   * sender's format from the confirmed reading (status 'taught'), replacing
   * any stored format that read the same message differently. Resolves to
   * whether the format is now learned; never throws for an unteachable one.
   */
  teachPossibleTransaction: (input: PossibleTransactionTeaching) => Promise<boolean>;
  /**
   * After a question was added: remember the layout of its message, so that the next one like it is added without asking, and
   * answer the questions of the same layout that still wait (marked "Auto-added — check"). Never throws: what cannot be
   * learned is asked again next time.
   */
  learnFromAnswer: (item: ReviewEntry, input: PromoteReviewAlertInput) => Promise<LearnedFromAnswer>;
  /**
   * One tap on a Possible transaction: add it with the Add form's defaults,
   * then learn from it. 'needs-details' when no account can be chosen
   * for the person (open the Add form instead); 'learned' when the format is
   * now remembered; the ids of the questions answered with it when there were any.
   */
  confirmPossibleReview: (reviewId: string, confirmation: PossibleConfirmationInput) =>
    Promise<'added' | 'learned' | 'duplicate' | 'needs-details' | { alike: string[] }>;
  removePrivateAlertFormat: (id: string) => Promise<void>;
  clearPrivateAlertFormats: () => Promise<void>;
  undoBatch: (ids: string[]) => void;
  upsertBudget: (b: Budget) => void;
  deleteBudget: (category: Budget['category']) => void;
  addAccount: (a: Omit<Account, 'id'>) => void;
  editAccount: (id: string, patch: Partial<Omit<Account, 'id'>>) => void;
  /** Store which banks text the user; one bank also labels every bank-less account. */
  setKnownBanks: (names: string[]) => void;
  /** Store what the person asked Wafra to do (`wafraGoals`); not savings goals. */
  setGoals: (goals: GoalId[]) => void;
  deleteAccount: (id: string) => void;
  /** Fold a reissued card's predecessor into it (user-confirmed). */
  mergeRenewedCard: (oldId: string, newId: string) => void;
  /** Remember that a suggested reissue link was declined. */
  markCardsDistinct: (id: string) => void;
  addBill: (b: Omit<Bill, 'id' | 'paidMonths'>) => void;
  /** Rename, re-price or move a reminder the user created. Ignored for detected ones. */
  editBill: (id: string, patch: BillEdit) => void;
  deleteBill: (id: string) => void;
  /** "Set today's balance" on a bank or cash account; see `reduceSetAccountBalance`. */
  setAccountBalance: (id: string, fils: number) => void;
  /** Mark a subscription cancelled on an ISO date, or undo that with null. */
  setSubscriptionCancelled: (merchant: string, cancelledOn: string | null) => void;
  markBillPaid: (id: string, month: string, transaction: Omit<Transaction, 'id'>) => void;
  upsertCardDue: (due: Omit<CardDue, 'id'>) => void;
  payCardDue: (id: string, amountFils: number, transaction: Omit<Transaction, 'id'> | null, settled: boolean) => void;
  setMerchantOverride: (merchant: string, category: CategoryId, applyToExisting: boolean, direction?: TransactionType) => void;
  setBillAlias: (sourceTitle: string, billIdentity: string, title: string, category: CategoryId, applyToExisting: boolean) => void;
  setNotSubscription: (merchant: string, dismissed: boolean) => void;
  reassignAccountHint: (last4: string, accountId: string) => void;
  addGoal: (g: Omit<Goal, 'id'>) => void;
  editGoal: (id: string, patch: Partial<Omit<Goal, 'id'>>) => void;
  deleteGoal: (id: string) => void;
  setOnboardingPlan: (plan: OnboardingPlanPreferences) => void;
  setOnboardingProfile: (profile: OnboardingProfile) => void;
  setUserName: (name: string) => void;
  setAppLock: (enabled: boolean) => Promise<void>;
  setPrivacyPreferences: (patch: Partial<Pick<AppState, 'onlineLogosEnabled' | 'hideWidgetAmountsWhenLocked'>>) => Promise<void>;
  setPrivateMode: (enabled: boolean) => Promise<void>;
  setCaptureOptOut: (enabled: boolean) => Promise<void>;
  setAndroidCaptureSources: (sources: AndroidCaptureSources) => Promise<void>;
  recordIosCaptureWarning: (input: IosCaptureWarningState) => { durable: Promise<void> };
  clearIosCaptureWarning: (
    expectedWarningId: string | null,
  ) => { cleared: boolean; durable: Promise<void> };
  setHistoryImportProgress: (progress: HistoryImportProgress) => Promise<void>;
  beginHistoryImport: () => Promise<void>;
  recordStatementCoverage: (entry: Omit<StatementCoverageEntry, 'id'>) => Promise<void>;
  stageStatementCoverage: (entry: Omit<StatementCoverageEntry, 'id'>) => void;
  setDailySummary: (enabled: boolean) => void;
  applyFxUpdates: (updates: FxUpdate[]) => void;
  setMonthStartDay: (day: number) => void;
  setPaydayPlan: (plan: AppState['paydayPlan']) => void;
  setThemePreference: (preference: string) => void;
  setPro: (pro: boolean, confirmation?: ProConfirmation) => void;
  setComplimentaryIssuedAt: (issuedAt?: number) => Promise<void>;
  unlockFounderPro: () => Promise<void>;
  setLedgerMoney: (currency: string) => boolean;
  setMarket: (id: string) => boolean;
  /** Any ISO 3166-1 alpha-2 country, or 'ZZ'. False for anything else. */
  setCountry: (country: string) => boolean;
  setUiLanguage: (language: string) => void;
  setOnboarded: () => void;
  exportBackup: () => string;
  restoreBackup: (json: string) => boolean;
  loadDemoData: () => void;
  /** Cryptographically erase the SQLCipher file/key, then create a blank store. */
  clearAll: (afterErase?: () => Promise<void>) => Promise<void>;
}

const StoreContext = createContext<StoreValue | null>(null);
/** Stable for the provider's lifetime: consumers subscribe instead of re-rendering on every value. */
const StoreHandleContext = createContext<StoreHandle<StoreValue> | null>(null);
const PrivateModeContext = createContext(false);
const OnlineLogosContext = createContext(false);

/**
 * Merchant and bank logos are on by default on every platform, with no prompt,
 * opt-in or switch (owner rule, 28 Nov 2026). Only a saved local-only
 * preference, or a store that has not hydrated yet, stops them. The 1.0.2
 * (431) artworkConsentV1 answer is ignored. Guarded by logos-on-by-default.test.cjs.
 */
export function allowsArtwork(state: Pick<AppState, 'hydrated' | 'privateMode'>): boolean {
  return state.hydrated && !state.privateMode;
}

export interface ImportReceipt {
  ids: string[];
  qualificationIds: string[];
  durable: Promise<void>;
}

function reviewQualificationMap(
  items: readonly ReviewEntry[],
  qualifications: readonly LocalCaptureReviewQualificationCandidate[] | undefined,
): Map<string, LocalCaptureQualificationCandidate & { kind: 'review' }> {
  if (!qualifications || qualifications.length === 0) return new Map();
  if (items.some(isUniversalReviewAlert)) {
    throw new Error('Generic review cannot qualify known-bank automation');
  }
  if (qualifications.length !== items.length) {
    throw new Error('Local capture review qualification mapping is invalid');
  }
  const itemIds = new Set(items.map((item) => item.id));
  const reviewIds = new Set<string>();
  const qualificationIds = new Set<string>();
  const mapped = new Map<string, LocalCaptureQualificationCandidate & { kind: 'review' }>();
  for (const entry of qualifications) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry) ||
      JSON.stringify(Object.keys(entry).sort()) !== JSON.stringify(['qualification', 'reviewId']) ||
      typeof entry.reviewId !== 'string' || !itemIds.has(entry.reviewId) ||
      reviewIds.has(entry.reviewId) ||
      !isLocalCaptureQualificationCandidate(entry.qualification) ||
      entry.qualification.kind !== 'review' ||
      qualificationIds.has(entry.qualification.id)) {
      throw new Error('Local capture review qualification mapping is invalid');
    }
    reviewIds.add(entry.reviewId);
    qualificationIds.add(entry.qualification.id);
    mapped.set(entry.reviewId, entry.qualification);
  }
  if (reviewIds.size !== itemIds.size) {
    throw new Error('Local capture review qualification mapping is invalid');
  }
  return mapped;
}

function attestDeclineQualifications(
  state: AppState,
  batch: MaterializedImportBatch,
  postImportState: AppState,
  mappings: readonly LocalCaptureDeclineQualificationMapping[],
): LocalCaptureQualificationCandidate[] {
  const qualificationIds = new Set<string>();
  const removedTransactionIds = new Set<string>();
  const candidates: LocalCaptureQualificationCandidate[] = [];
  for (const mapping of mappings) {
    if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping) ||
      JSON.stringify(Object.keys(mapping).sort()) !==
        JSON.stringify(['qualification', 'removedTransactionId']) ||
      !isLocalCaptureQualificationCandidate(mapping.qualification) ||
      mapping.qualification.kind !== 'decline' ||
      typeof mapping.removedTransactionId !== 'string' ||
      mapping.removedTransactionId.length === 0 ||
      qualificationIds.has(mapping.qualification.id) ||
      removedTransactionIds.has(mapping.removedTransactionId)) {
      throw new Error('Local capture decline qualification mapping is invalid');
    }
    const matchingRows = state.transactions.filter(
      (transaction) => transaction.id === mapping.removedTransactionId,
    );
    const matchingUpdates = batch.updates.filter(
      (update) => update.id === mapping.removedTransactionId,
    );
    if (matchingRows.length !== 1 || matchingUpdates.length !== 1 ||
      matchingUpdates[0].remove !== true || postImportState.transactions.some(
        (transaction) => transaction.id === mapping.removedTransactionId,
      )) {
      throw new Error('Local capture decline qualification mapping is not admitted');
    }
    qualificationIds.add(mapping.qualification.id);
    removedTransactionIds.add(mapping.removedTransactionId);
    candidates.push(mapping.qualification);
  }
  return candidates;
}

function persistedQualificationIds(
  receipts: readonly LocalCaptureQualificationReceipt[] | undefined,
  candidates: readonly LocalCaptureQualificationCandidate[],
): string[] {
  if (candidates.length === 0) return [];
  const byId = new Map((receipts ?? []).map((receipt) => [receipt.id, receipt]));
  const ids: string[] = [];
  for (const candidate of candidates) {
    const receipt = byId.get(candidate.id);
    if (!receipt || receipt.kind !== candidate.kind ||
      receipt.observedAt !== candidate.observedAt) {
      throw new Error('Local capture qualification was not persisted');
    }
    ids.push(receipt.id);
  }
  return ids;
}

/**
 * The demo ledger.
 *
 * Everything here is DERIVED from one generated transaction list, in seed.ts,
 * rather than written down beside it. The hardcoded version of this function
 * carried a single AED 1,209 card due against a demo card that had actually
 * charged AED 18,060 and never repaid a fils of it — a figure with no relation
 * to the rows on the very next screen. SEED_BILLS moved to seed.ts for the same
 * reason: the bills' due days have to sit two days after the matching debits in
 * the seed's RECURRING table or the demo opens on an overdue row, and that is a
 * fact about the seed, not about the store.
 */
function demoState(): Partial<Omit<AppState, 'hydrated'>> {
  const now = new Date();
  const transactions = generateSeedTransactions(now);
  return {
    // Balances quoted against this ledger, not fixed constants — see
    // generateSeedAccounts.
    accounts: generateSeedAccounts(now, transactions),
    transactions,
    budgets: SEED_BUDGETS,
    bills: SEED_BILLS,
    // Derived from the same statement windows the seed's card payments were
    // written against, so the open due matches what the card actually spent.
    cardDues: generateSeedCardDues(now, transactions),
    // Six months of the demo's own outgoings, roughly 40% of the way there —
    // an AED 20,000 target next to a AED 93,000 bank balance read as a goal
    // already met and left on the screen by mistake.
    goals: [{ id: 'goal-demo', title: 'Emergency fund', emoji: 'target', targetFils: 6_000_000, savedFils: 2_400_000 }],
    onboarded: true,
    userName: 'there',
  };
}

/**
 * Transactions are stored in chunks. Older Android builds used AsyncStorage,
 * where a single row could exceed the cursor limit; current native builds use
 * the same chunk contract inside SQLCipher so migration is exact and writes
 * stay bounded. Meta (small) lives at STORAGE_KEY; rows live at :tx:N keys.
 */
const TX_CHUNK_SIZE = 400;
/** Collapses a burst of dispatches — import, rename, undo — into one write. */
const SAVE_DEBOUNCE_MS = 700;

/**
 * Which end of the ledger chunk 0 is measured from.
 *
 * Chunks exist so a save writes only what changed, and the diff that decides
 * that is BY INDEX. Cutting the array from the head — chunk i is rows
 * [400i, 400i+400) — makes the index of every row a function of how many rows
 * are newer than it, and `sortTxs` keeps the ledger newest-first, so every new
 * transaction lands at index 0 and shifts the entire history down by one.
 * Every chunk body then differs from its stored twin and the whole ledger is
 * rewritten. Measured on a 10,000-row ledger: one captured SMS rewrote 26 of
 * 26 chunks, 1.8MB through SQLCipher, for one 180-byte row.
 *
 * Measuring from the OLDEST row instead — chunk i is the i-th block of 400
 * counting back from the end — makes a row's chunk a function of how many rows
 * are OLDER than it, which an arrival at the head does not change. The same
 * insertion now rewrites one chunk. Everything else about the contract is
 * unchanged: same keys, same size, same count, same meta record.
 *
 * `txChunkOrder` in meta says which layout the chunks on disk are in. Absent
 * means the old head-anchored one — a ledger written by a build before this
 * change — and it is read back in its own layout rather than reinterpreted,
 * so no upgrade re-orders anyone's rows on the way in. The first save that
 * touches transactions rewrites them in the new layout and stamps the marker.
 */
const TX_CHUNK_ORDER = 'oldest-first';

/**
 * Browser E2E exports need a deterministic ledger without restoring the old
 * first-run sample button. Expo inlines EXPO_PUBLIC_* values at bundle time,
 * and scripts/e2e/run.sh is the only caller that sets this flag. Native and
 * production web bundles therefore keep the real empty first-run path.
 */
const E2E_DEMO_LEDGER =
  Platform.OS === 'web' && process.env.EXPO_PUBLIC_WAFRA_E2E_DEMO === '1';

/**
 * `transactions` cut into chunk bodies, chunk 0 holding the OLDEST rows.
 *
 * Exported for the perf suite, which asserts the property the whole scheme
 * rests on: prepending a row leaves every existing body byte-identical.
 */
export function chunkTransactions(transactions: Transaction[]): string[] {
  const bodies: string[] = [];
  for (let end = transactions.length; end > 0; end -= TX_CHUNK_SIZE) {
    bodies.push(JSON.stringify(transactions.slice(Math.max(0, end - TX_CHUNK_SIZE), end)));
  }
  return bodies;
}

function createAppLedgerPersistence(): LedgerPersistence {
  return createLedgerPersistence({
    prefix: STORAGE_KEY,
    chunkSize: TX_CHUNK_SIZE,
    currentChunkOrder: TX_CHUNK_ORDER,
    chunkTransactions,
    storage: stateStorage,
    migrateLegacyState,
  });
}

/**
 * Money display and typed input follow the device Region's number format
 * (decimal and group marks, Indian grouping, unambiguous currency symbol).
 * Applied synchronously during the provider's render so the first frame of
 * every screen below already formats with it; the key makes the call
 * idempotent across renders. expo-localization reports the Region's own
 * separators (iOS Locale.current, Android DecimalFormatSymbols), which win
 * over what the language tag implies, and its Region (`regionCode`), which
 * reports and coverage months read through displayRegion(). useLocales
 * re-renders this provider when the OS settings change (Android can change
 * them without a restart), so the next render adopts them; screens that do
 * not re-render keep their previous figures until they next do.
 */
let appliedMoneyLocaleKey: string | null = null;
function applyDeviceMoneyLocale(locale: Parameters<typeof deviceMoneyLocale>[0]): string {
  const next = deviceMoneyLocale(locale);
  const key = JSON.stringify(next);
  if (key === appliedMoneyLocaleKey) return key;
  appliedMoneyLocaleKey = key;
  setDisplayMoneyLocale(next);
  return key;
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const locales = useLocales();
  const calendars = useCalendars();
  // Published through MoneyLocaleProvider so compiled Money figures, which
  // are memoized on their props, re-format when the device settings change.
  const moneyLocaleKey = applyDeviceMoneyLocale(locales[0]);
  // Apply presentation preferences before children format their first frame.
  // Both Expo hooks update when OS preferences change; the setter invalidates
  // its caches only when these inputs change. No ledger preference is written.
  // Existing compiled date labels adopt this on their next render; changing
  // OS format settings must not remount navigation or replace ledger state.
  setDateTimeLocale({
    languageTag: locales[0]?.languageTag,
    regionCode: locales[0]?.regionCode,
    uses24hourClock: calendars[0]?.uses24hourClock,
  });
  const systemLanguage = resolveUiLanguage('system', locales);
  const persistenceRef = useRef<LedgerPersistence | null>(null);
  if (!persistenceRef.current) persistenceRef.current = createAppLedgerPersistence();
  const persistence = persistenceRef.current;
  const [state, setState] = useState(EMPTY_STATE);
  /**
   * React may batch renders, but capture can deliver two relay batches in the
   * same turn. This ref is the ordered source of truth for every dispatch, so
   * the second batch always reduces over the first even before React renders.
   */
  const authoritativeState = useRef(EMPTY_STATE);
  const authoritativeRevision = useRef(0);
  /** The newest revision whose save failed, or -1 (see `unsavedChange`). */
  const [unsavedRevision, setUnsavedRevision] = useState(-1);
  const stateGeneration = useRef(0);
  const productActivityRevision = useRef(0);
  const dispatch = useCallback((action: Action): AppState => {
    const next = reducer(authoritativeState.current, action);
    const replacesLedger = (
      action.type === 'hydrate' ||
      action.type === 'restore' ||
      action.type === 'loadDemo' ||
      action.type === 'clearAll'
    );
    if (replacesLedger) {
      stateGeneration.current += 1;
      setUnsavedRevision(-1);
    }
    const formatsOwnedByAction = replacesLedger || action.type === 'blockPersistence' || action.type === 'setPrivateAlertFormats' ||
        action.type === 'setPrivateMode' || action.type === 'setCaptureOptOut';
    // An undo, delete or correction of a learned row removed its format in
    // the reducer: retire matches against the old store and use the new one.
    if (!formatsOwnedByAction && next.hydrated && next.privateAlertFormats !== authoritativeState.current.privateAlertFormats) {
      invalidatePrivateAlertFormats();
      activatePrivateAlertFormats(next.privateAlertFormats);
    }
    if (formatsOwnedByAction) {
      invalidatePrivateAlertFormats();
      if (replacesLedger && action.type !== 'clearAll' && next.hydrated) {
        activatePrivateAlertFormats(next.privateAlertFormats);
      }
      // Private Mode permits local parsing. Retire old sessions, then make
      // source-free metadata available to fresh explicit teaching requests.
      if ((action.type === 'setPrivateMode' || action.type === 'setCaptureOptOut') && next.hydrated) {
        activatePrivateAlertFormats(next.privateAlertFormats);
      }
    }
    // Balance-proven evidence follows the ledger it was learned on. A pass's
    // own update is already the runtime's view; anything else replaces it.
    if (!next.hydrated) {
      if (authoritativeState.current.hydrated || replacesLedger) invalidateTemplateInduction();
    } else if (replacesLedger ||
        (next.templateInduction !== authoritativeState.current.templateInduction && next.templateInduction !== activeTemplateInduction())) {
      activateTemplateInduction(next.templateInduction);
    }
    if (replacesLedger ||
        ((action.type === 'setPrivateMode' || action.type === 'setCaptureOptOut') && action.enabled)) {
      cancelLocalSemanticBackgroundWork();
    }
    // Online logos are on by default on every platform; local-only mode stops
    // them. Revoke queued logo work before subscribers can schedule another request.
    setLogoLookupsAllowed(allowsArtwork(next));
    // Older builds persisted Brandfetch search results; their terms forbid that. Remove once per launch.
    if (next.hydrated && !authoritativeState.current.hydrated) void removeStoredLogoSearchResults();
    if ((next.appLock && next.hideWidgetAmountsWhenLocked !== false) !==
        (authoritativeState.current.appLock && authoritativeState.current.hideWidgetAmountsWhenLocked !== false) || replacesLedger) {
      void invalidateWidgetSnapshotSync();
    }
    if (replacesLedger || (usageCountsAllowed(authoritativeState.current) && !usageCountsAllowed(next))) abortUsageUploads();
    authoritativeState.current = next;
    if (Array.isArray(next.transferInternalIds) && (
      next.transferNormalizationVersion === TRANSFER_NORMALIZATION_VERSION ||
      historyImportIncomplete(next.historyImport)
    )) {
      // During an unfinished first-history import the ids are a provisional UI
      // snapshot only. The persisted normalization VERSION is intentionally
      // absent. The final page still forces exact reconciliation; a restart
      // does not, because hydration converts `running` to `paused` and the same
      // provisional snapshot remains the safe cheap answer. Priming the cache
      // here prevents Home/Flow/Bills/Wallet from rebuilding the entire graph.
      primeInternalTransferIds(
        next.transactions,
        next.accounts,
        next.transferInternalIds,
        next.transferNormalizationVersion === TRANSFER_NORMALIZATION_VERSION,
      );
    }
    authoritativeRevision.current += 1;
    setState(next);
    return next;
  }, []);
  const getStateSnapshot = useCallback(() => authoritativeState.current, []);

  // The effective widget guard last applied by THIS process; null until the first run.
  const appliedWidgetGuard = useRef<boolean | null>(null);
  useLayoutEffect(() => {
    if (!state.hydrated || Platform.OS === 'web') return;
    let cancelled = false;
    const guard = state.appLock && state.hideWidgetAmountsWhenLocked !== false;
    // Apply the native guard before republishing widget amounts. A queued
    // snapshot under the old native preference must not be cached as written.
    void setAppPrivacy(state.appLock, state.hideWidgetAmountsWhenLocked !== false).then(async () => {
      if (cancelled) return;
      // Drop the native copy only when the effective guard really changed. On every
      // other launch the native module has already purged any unredacted snapshot
      // while configuring the guard, and clearing here would leave widgets empty
      // until the next publish (and after an unfinished history import, for good).
      const changed = appliedWidgetGuard.current !== null && appliedWidgetGuard.current !== guard;
      appliedWidgetGuard.current = guard;
      if (changed) await invalidateWidgetSnapshotSync();
      if (cancelled) return;
      const current = authoritativeState.current;
      const moneySpec = current.ledgerMoney ?? ledgerMoneySpec(marketCurrencyCode(current.marketId));
      if (!moneySpec) return;
      void requestWidgetSnapshotSync({
        state: current, now: new Date(), language: current.language === 'ar' ? 'ar' : 'en',
        moneySpec,
      }, () => authoritativeState.current === current).done;
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [state.hydrated, state.appLock, state.hideWidgetAmountsWhenLocked, state.privateMode]);

  const getStateGeneration = useCallback(() => stateGeneration.current, []);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [storageFailure, setStorageFailure] = useState<StorageFailure | null>(null);
  const [storageRecoveryState, setStorageRecoveryState] = useState<StorageRecoveryState>(null);
  const storageRecoveryStateRef = useRef<StorageRecoveryState>(null);
  storageRecoveryStateRef.current = storageRecoveryState;
  const eraseCleanupRetry = useRef<(() => Promise<void>) | null>(null);
  const erasedBlankSnapshot = useRef<AppState | null>(null);
  /**
   * The renderable half of ledger-persistence's internal write block.
   *
   * This is deliberately narrower than `storageFailure`, which is also set when
   * an ordinary SAVE fails. The takeover is reserved for an unreadable ledger
   * or an erase workflow that cannot yet prove every local bank-data store is
   * empty and writable.
   */
  const [hydrationFailed, setHydrationFailed] = useState(false);
  const [retryingHydration, setRetryingHydration] = useState(false);
  const retryInFlight = useRef(false);
  /**
   * Supersedes an in-flight hydration. A retry started while the previous read
   * is still running, or an unmount, must not let the older attempt dispatch.
   */
  const hydrationRun = useRef(0);

  useEffect(() => {
    const cleanup = () => { void cleanupGeneratedExports().catch(() => {}); };
    cleanup();
    const subscription = RNAppState.addEventListener('change', (status) => {
      if (status === 'active') cleanup();
    });
    return () => subscription.remove();
  }, []);

  // Keep the native RTL flag in sync with the chosen language (takes effect
  // on the next app start — a React Native constraint).
  useEffect(() => {
    if (!state.hydrated || Platform.OS === 'web') return;
    const wantRTL = state.language === 'ar';
    if (I18nManager.isRTL !== wantRTL) {
      I18nManager.allowRTL(wantRTL);
      I18nManager.forceRTL(wantRTL);
    }
  }, [state.hydrated, state.language]);

  // iOS and Android per-app Language changes are observable through
  // expo-localization. Follow them while Settings is on System; an explicit
  // English/Arabic choice remains pinned.
  useEffect(() => {
    if (!state.hydrated || (state.languagePreference ?? 'system') !== 'system') return;
    dispatch({ type: 'syncSystemLanguage', language: systemLanguage });
  }, [dispatch, state.hydrated, state.languagePreference, systemLanguage]);

  /**
   * Read the ledger and present it — on launch, and again on every retry.
   *
   * This used to be an anonymous IIFE inside the mount effect, which meant the
   * only way to try a second time was to relaunch the app. A read can fail for
   * reasons that go away on their own — the device was still locked, the file
   * was momentarily unavailable — and "force-stop and reopen" is not a
   * recovery instruction to give someone whose ledger is on the line.
   *
   * The contract for the recovery screen is at the bottom: the latch and the
   * failure record are cleared ONLY after a read that actually succeeded, and
   * a read that legitimately finds nothing counts as a success. Everything
   * else leaves both exactly as it found them, so a retry cannot flicker
   * onboarding into view on its way to failing again.
   */
  const hydrate = useCallback(async (): Promise<boolean> => {
    const run = ++hydrationRun.current;
    markLaunchPhase('ledger-load-start');
    const amountPrivacy = loadAmountPrivacy();
    try {
      // A killed-process SMS/push wake can be finishing a short encrypted write
      // at the exact moment the user opens Wafra. Join that event-driven tail
      // before reading so hydration never presents the snapshot from one write
      // behind. This is a no-op when no background capture is running.
      if (Platform.OS === 'android') await waitForAndroidBackgroundCaptureIdle();
      let loaded: Awaited<ReturnType<LedgerPersistence['load']>>;
      try {
        loaded = await persistence.load();
      } catch (firstError) {
        // The native adapter has already retired the failed shared SQLCipher
        // handle before this throw reaches the store. A bounded subset of read
        // failures is transient, so try exactly once on the fresh connection
        // before replacing the app with the recovery takeover.
        const firstFailure = recordStorageFailure('read', firstError);
        if (!storageReadFailureMayRetry(firstFailure) || hydrationRun.current !== run) {
          throw firstError;
        }
        // Give Android one event-loop turn after closeAsync. Persistence stays
        // blocked throughout both reads, so a default/empty snapshot can never
        // overwrite the ledger while recovery is in progress.
        await new Promise<void>((resolve) => setTimeout(resolve, 32));
        if (hydrationRun.current !== run) return false;
        loaded = await persistence.load();
      }
      if (hydrationRun.current !== run) return false;
      // A missing or unreadable choice leaves sharing off without withholding the ledger.
      // A recovery read must not undo a revocation if both attempts to save it failed.
      const productActivityGranted = PRODUCT_ACTIVITY_NATIVE && loaded !== null &&
        await stateStorage.withSnapshotRead?.(() => stateStorage.getItem(PRODUCT_ACTIVITY_KEY)).catch(() => null) === '1' &&
        (productActivityRevision.current === 0 || authoritativeState.current.shareProductActivity === true);
      if (hydrationRun.current !== run) return false;
      markLaunchPhase('ledger-read-complete');
      let next: Partial<Omit<AppState, 'hydrated'>> = E2E_DEMO_LEDGER
        ? demoState()
        : { onboarded: false };
      if (loaded) {
        const parsed = loaded;
        // Pre-onboarding builds stored data without the flag; count them as onboarded.
        if (parsed.onboarded === undefined) parsed.onboarded = true;
        next = migratePersistedState(parsed, { reuseCompletedReparse: true });
      }
      markLaunchPhase('ledger-migration-complete');
      // Known before the first figure is drawn. Reads one word and never rejects.
      await amountPrivacy;
      if (hydrationRun.current !== run) return false;
      // The read SUCCEEDED. This is the only place writes are reopened, and
      // `loaded === null` — a database that is genuinely empty — reaches it
      // exactly like a database full of rows, because "there is nothing here"
      // is a real answer and only a THROW means we failed to get one.
      setHydrationFailed(false);
      setStorageFailure(null);
      setStorageRecoveryState(null);
      dispatch({ type: 'hydrate', state: next, productActivityGranted });
      markLaunchPhase('ledger-load-complete');
      return true;
    } catch (error) {
      if (hydrationRun.current !== run) return false;
      persistence.block();
      /**
       * A storage failure is NOT a first run, and this is the line that used
       * to say it was.
       *
       * `persistence.load()` returns null when there is genuinely nothing stored
       * and throws when the database could not be read. Both landed here and
       * both produced `onboarded: false` — so a phone whose ledger was
       * unreadable was shown onboarding, and then the first debounced save
       * 700ms later wrote a fresh empty state over the data we had just
       * failed to read. A transient read error became permanent data loss.
       *
       * So writes are latched off. The state we are about to present is not
       * derived from what is on disk, and it must never be allowed to replace
       * it. `hydrationFailed` puts the recovery screen over the top of it, so
       * the empty state dispatched here is never offered as onboarding.
       */
      setHydrationFailed(true);
      setStorageFailure(recordStorageFailure('read', error));
      setStorageRecoveryState((current) => current?.startsWith('erased-')
        ? current
        : 'preserved');
      dispatch({ type: 'hydrate', state: { onboarded: false } });
      markLaunchPhase('ledger-load-complete');
      return false;
    }
  }, [dispatch, persistence]);

  // Downloaded public shapes feed the on-device matcher (prefill-only; see
  // private-alert-format-runtime). Cleared while the store is not hydrated.
  const downloadedShapes = state.sharedAlertFormats?.formats;
  useEffect(() => {
    activateSharedAlertFormats(state.hydrated ? downloadedShapes : undefined);
  }, [state.hydrated, downloadedShapes]);

  // Shared-library patterns match on this phone; proofs are recorded only
  // while "Share anonymous message patterns" is on outside Private Mode.
  const formatLibrary = state.formatLibrary;
  const shareMessagePatterns = !!FORMAT_LIBRARY_URL && Platform.OS === 'android' &&
    state.hydrated && state.shareMessagePatterns !== false && state.privateMode !== true;
  useEffect(() => {
    // A pass's own result is already the runtime's view; activation keeps it.
    if (!state.hydrated) invalidateFormatLibrary();
    else activateFormatLibrary(formatLibrary, shareMessagePatterns);
  }, [state.hydrated, formatLibrary, shareMessagePatterns]);

  // Capture code reads the effective consent (never before hydration, never in Private Mode).
  useEffect(() => {
    setAlertFormatSharingActive(state.hydrated && mayPrepareSharedFormat(state));
  }, [state.hydrated, state.shareAlertFormatsV1, state.privateMode]);

  useEffect(() => {
    void hydrate();
    // Bumping the run counter supersedes the in-flight read rather than
    // cancelling it: the same mechanism a retry uses.
    return () => {
      hydrationRun.current += 1;
      invalidatePrivateAlertFormats();
    };
  }, [hydrate]);

  /**
   * Retry the operation that can safely reopen the app, without relaunching.
   *
   * A preserved ledger is read again. After an erase, auxiliary cleanup runs
   * first and reset must durably initialize the blank encrypted ledger. The
   * recovery screen stays up until the relevant operation succeeds.
   */
  const retryHydration = useCallback(async (): Promise<boolean> => {
    if (retryInFlight.current) return false;
    retryInFlight.current = true;
    setRetryingHydration(true);
    try {
      if (storageRecoveryStateRef.current?.startsWith('erased-')) {
        try {
          const cleanup = eraseCleanupRetry.current;
          if (cleanup) {
            await cleanup();
            eraseCleanupRetry.current = null;
            setStorageRecoveryState('erased-initialize');
          }
          const blank = erasedBlankSnapshot.current;
          if (!blank) throw new Error('Blank erase snapshot is unavailable');
          await persistence.reset(() => ({ snapshot: blank, revision: 0 }));
          const { hydrated: _hydrated, ...persistedBlank } = blank;
          dispatch({ type: 'hydrate', state: persistedBlank });
          setHydrationFailed(false);
          setStorageFailure(null);
          setStorageRecoveryState(null);
          return true;
        } catch (error) {
          const cleanupPending = eraseCleanupRetry.current !== null;
          setStorageFailure(recordStorageFailure(cleanupPending ? 'destroy' : 'write', error));
          setStorageRecoveryState(cleanupPending ? 'erased-cleanup' : 'erased-initialize');
          setHydrationFailed(true);
          return false;
        }
      }
      return await hydrate();
    } finally {
      retryInFlight.current = false;
      setRetryingHydration(false);
    }
  }, [dispatch, hydrate, persistence]);

  /**
   * The highest revision a save has DURABLY committed.
   *
   * Import, review and progress writers persist immediately for durability;
   * the render their dispatch causes then reached the debounce below, which
   * wrote the identical snapshot again 700ms later — an extra encrypted
   * transaction per history page and per capture. The timer still arms, but
   * it checks here before writing, so a redundant save is dropped while a
   * FAILED explicit save still leaves this behind and gets its retry.
   */
  const persistedRevision = useRef(-1);
  /** Persist through the deep module; React owns only debounce and UI state. */
  const persist = useCallback((snapshot: AppState): Promise<boolean> => {
    // Captured before the write: a dispatch can land while it is in flight,
    // and that newer revision is not the one this call makes durable.
    const revision = snapshot === authoritativeState.current
      ? authoritativeRevision.current
      : -1;
    const generation = stateGeneration.current;
    const commit = (ok: boolean): boolean => {
      if (ok && revision >= 0) {
        persistedRevision.current = Math.max(persistedRevision.current, revision);
        setUnsavedRevision((unsaved) => (revision >= unsaved ? -1 : unsaved));
      }
      return ok;
    };
    return persistence.save(snapshot).then(commit).catch((error) => {
      setStorageFailure(recordStorageFailure('write', error));
      // An older snapshot (-1), one a newer save already covers, or one from a
      // ledger that has since been replaced leaves nothing unsaved.
      if (generation === stateGeneration.current && revision > persistedRevision.current) {
        setUnsavedRevision((unsaved) => Math.max(unsaved, revision));
      }
      return false;
    });
  }, [persistence]);

  useEffect(() => {
    if (!state.hydrated) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      // An explicit writer already made this exact revision durable.
      if (persistedRevision.current === authoritativeRevision.current) return;
      persist(authoritativeState.current);
    }, SAVE_DEBOUNCE_MS);
  }, [state, persist]);

  // A capture pass's balance-proven evidence and induced formats become
  // durable here, on this device only.
  useEffect(() => {
    return setTemplateInductionPersister(async (update) => {
      if (!authoritativeState.current.hydrated) return;
      const generation = stateGeneration.current;
      const next = dispatch({ type: 'applyTemplateInduction', update });
      if (generation === stateGeneration.current && next.hydrated) await persist(next);
    });
  }, [dispatch, persist]);

  useEffect(() => {
    const pending = state.onboardingPlan;
    if (!pending) return;

    const plan = buildDeferredOnboardingPlan(
      pending,
      state.ledgerMoney?.currency,
      onboardingIncomeBasis(state.transactions),
      state.monthStartDay,
      state.language === 'ar' ? 'ar' : 'en',
    );
    if (!plan) return;
    dispatch({
      type: 'activateOnboardingPlan',
      budgets: plan.budgets,
      goals: plan.goals.map((goal) => ({ ...goal, id: makeId('goal') })),
    });
  }, [
    dispatch,
    state.language,
    state.ledgerMoney?.currency,
    state.monthStartDay,
    state.onboardingPlan,
    state.transactions,
  ]);

  // A debounce that loses the last write when the app is swiped away is a data
  // loss bug, so leaving the foreground flushes immediately.
  useEffect(() => {
    const sub = RNAppState.addEventListener('change', (next) => {
      if (next !== 'background' && next !== 'inactive') return;
      if (!saveTimer.current) return;
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
      persist(authoritativeState.current);
    });
    return () => {
      sub.remove();
      if (saveTimer.current) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
        persist(authoritativeState.current);
      }
    };
  }, [persist]);

  const createCustomCategory = useCallback((name: string, type: TransactionType): CreateCustomCategoryResult => {
    const current = authoritativeState.current;
    if (!current.hydrated) return { ok: false, reason: 'not-ready' };
    const id = `custom:${type}:${randomUUID().replace(/-/g, '')}` as CustomCategoryId;
    const prepared = prepareCustomCategory(name, type, current.customCategories ?? [], id);
    if (!prepared.ok) return prepared;
    const next = dispatch({ type: 'createCustomCategory', category: prepared.category });
    if (next.customCategories?.some((category) => category.id === id)) return { ok: true, id };
    const rejected = prepareCustomCategory(name, type, next.customCategories ?? [], id);
    return rejected.ok ? { ok: false, reason: 'not-ready' } : rejected;
  }, [dispatch]);

  const addTransaction = useCallback((t: Omit<Transaction, 'id'>, ledgerMoney?: LedgerMoneySpec) => {
    const current = authoritativeState.current;
    if (!ledgerStateHasMoney(current) && !current.ledgerMoney && !ledgerMoney) {
      throw new Error('Choose a ledger currency before recording the first manual transaction');
    }
    dispatch({ type: 'addTransaction', transaction: { ...t, id: makeId('tx') }, ledgerMoney });
  }, [dispatch]);

  const editTransaction = useCallback((id: string, patch: Partial<Omit<Transaction, 'id'>>) => {
    dispatch({ type: 'editTransaction', id, patch });
  }, [dispatch]);

  const commitTransferReview = useCallback(async (
    action: Extract<Action, { type: 'resolveTransfers' | 'resolveTransferBatch' }>, expectedGeneration?: number,
  ) => {
    // Let the pressed/saving state render before synchronous reconciliation.
    // Validate after yielding so a restore or live capture cannot be overlooked.
    const generation = expectedGeneration ?? getStateGeneration();
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    if (!authoritativeState.current.hydrated ||
      generation !== getStateGeneration()) {
      throw new Error('Transfer review is out of date');
    }
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const next = dispatch(action);
    if (!await persist(next)) {
      const decisions = action.type === 'resolveTransferBatch' ? action.request.decisions : [action.request];
      const selected = new Set(decisions.flatMap(decision => [...decision.ids, ...(decision.counterpartId ? [decision.counterpartId] : [])]));
      throw Object.assign(new Error('Encrypted ledger write failed'), {
        code: 'transfer-durability',
        expectedFingerprints: Object.fromEntries(next.transactions.filter(row => selected.has(row.id))
          .map(row => [row.id, transferFingerprint(row)])),
      });
    }
  }, [dispatch, getStateGeneration, persist]);

  const resolveTransfers = useCallback((
    request: Omit<TransferDecisionRequest, 'now'> & { expectedGeneration?: number },
  ) => commitTransferReview({ type: 'resolveTransfers', request: { ...request, now: Date.now() } }, request.expectedGeneration), [commitTransferReview]);

  const resolveTransferBatch = useCallback((
    request: Omit<TransferDecisionBatchRequest, 'now'> & { expectedGeneration?: number },
  ) => commitTransferReview({ type: 'resolveTransferBatch', request: { ...request, now: Date.now() } }, request.expectedGeneration), [commitTransferReview]);

  const deleteTransaction = useCallback((id: string) => {
    dispatch({ type: 'deleteTransaction', id });
  }, [dispatch]);

  const dismissCheckingCorrections = useCallback(() => dispatch({ type: 'dismissCheckingCorrections' }), [dispatch]);
  const recordBackup = useCallback((madeAt: number) => dispatch({ type: 'backupMade', at: madeAt }), [dispatch]);
  const dismissBackupReminder = useCallback(() => dispatch({ type: 'dismissBackupReminder', at: Date.now() }), [dispatch]);
  const resolveBestEffort = useCallback((id: string, outcome: 'confirm' | 'undo') => {
    dispatch({ type: 'resolveBestEffort', id, outcome });
  }, [dispatch]);

  const setBestEffortAutoPost = useCallback(async (enabled: boolean) => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const previous = authoritativeState.current.bestEffortAutoPost !== false;
    const next = dispatch({ type: 'setBestEffortAutoPost', enabled });
    const written = await persist(next);
    if (!written) {
      // The switch and the parser must never disagree with what is stored.
      dispatch({ type: 'setBestEffortAutoPost', enabled: previous });
      throw new Error('Auto-add preference could not be saved');
    }
  }, [dispatch, persist]);

  const shareChoiceRevision = useRef(0);
  const setShareAlertFormats = useCallback((enabled: boolean) => whileSavingFormatChoice(async () => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const revision = ++shareChoiceRevision.current;
    const generation = stateGeneration.current;
    const next = dispatch({ type: 'setShareAlertFormats', enabled });
    if (!(await persist(next).catch(() => false))) {
      // A failed opt-out must keep blocking sends in this session. A failed opt-in
      // also fails closed, without undoing a later setting or crossing an erase.
      if (enabled && revision === shareChoiceRevision.current && generation === stateGeneration.current) {
        dispatch({ type: 'setShareAlertFormats', enabled: false });
      }
      throw new Error('Format sharing preference could not be saved');
    }
  }), [dispatch, persist]);

  const usageChoiceRevision = useRef(0);
  const setShareUsageCounts = useCallback(async (enabled: boolean) => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const revision = ++usageChoiceRevision.current;
    const generation = stateGeneration.current;
    const next = dispatch({ type: 'setShareUsageCounts', enabled });
    if (!(await persist(next).catch(() => false))) {
      // Fail closed: an opt-out that did not save still stops counting in this session. A failed
      // opt-in turns it off again, without undoing a later choice or crossing an erase.
      if (enabled && revision === usageChoiceRevision.current && generation === stateGeneration.current) {
        dispatch({ type: 'setShareUsageCounts', enabled: false });
      }
      throw new Error('Usage counts preference could not be saved');
    }
  }, [dispatch, persist]);

  const setShareProductActivity = useCallback(async (enabled: boolean) => {
    const current = authoritativeState.current;
    if (!PRODUCT_ACTIVITY_NATIVE || !current.hydrated ||
        (enabled && (current.privateMode || storageRecoveryStateRef.current))) throw new Error('App activity preference unavailable');
    const revision = ++productActivityRevision.current;
    const generation = stateGeneration.current;
    const isCurrent = () => revision === productActivityRevision.current && generation === stateGeneration.current;
    // Native writes are serialized with each other and erase. Revoke immediately,
    // but never let subscribers see a grant before its own write succeeds.
    if (enabled !== true) dispatch({ type: 'setShareProductActivity', enabled: false });
    if (storageRecoveryStateRef.current) throw new Error('App activity preference could not be saved');
    try {
      await stateStorage.multiSet([[PRODUCT_ACTIVITY_KEY, enabled === true ? '1' : '0']]);
    } catch {
      if (isCurrent()) {
        if (enabled) dispatch({ type: 'setShareProductActivity', enabled: false });
        // A transient write failure must not leave an older grant in force.
        await stateStorage.multiRemove([PRODUCT_ACTIVITY_KEY]).catch(() => {});
      }
      throw new Error('App activity preference could not be saved');
    }
    if (enabled === true && isCurrent()) dispatch({ type: 'setShareProductActivity', enabled: true });
  }, [dispatch]);

  const recordUsageCounts = useCallback((delta: UsageDelta) => {
    if (!authoritativeState.current.hydrated) return;
    dispatch({ type: 'recordUsageCounts', delta });
  }, [dispatch]);

  const updateUsageProgress = useCallback((batch: string, day?: string, version?: string) => {
    dispatch({ type: 'usageProgress', batch, day, version });
  }, [dispatch]);

  const markUsageCountsAttempted = useCallback((batches: Record<string, string>) => {
    if (!authoritativeState.current.hydrated) return;
    dispatch({ type: 'usageCountsAttempted', at: Date.now(), batches });
  }, [dispatch]);

  const dropSentUsageCounts = useCallback((days: string[]) => {
    if (!authoritativeState.current.hydrated) return;
    dispatch({ type: 'usageCountsSent', days });
  }, [dispatch]);

  const setShareMessagePatterns = useCallback(async (enabled: boolean) => {
    const previous = authoritativeState.current.shareMessagePatterns;
    const next = dispatch({ type: 'setShareMessagePatterns', enabled });
    if (!(await persist(next).catch(() => false))) {
      // Fail closed: an opt-out that did not save still stops sending in this session.
      if (enabled) dispatch({ type: 'setShareMessagePatterns', enabled: previous !== false });
      throw new Error('Message pattern sharing preference could not be saved');
    }
  }, [dispatch, persist]);

  const recordFormatLibrarySync = useCallback((result: FormatLibrarySyncResult) => {
    if (!authoritativeState.current.hydrated) return;
    dispatch({ type: 'formatLibrarySynced', result, now: Date.now() });
  }, [dispatch]);

  const replaceSharedAlertFormats = useCallback((etag: string | null, formats: SharedAlertFormat[]) => {
    if (!authoritativeState.current.hydrated) return;
    dispatch({ type: 'setSharedAlertFormats', etag, fetchedAt: Date.now(), formats });
  }, [dispatch]);

  const touchSharedAlertFormats = useCallback(() => {
    if (!authoritativeState.current.hydrated) return;
    dispatch({ type: 'touchSharedAlertFormats', fetchedAt: Date.now() });
  }, [dispatch]);

  const clearSharedAlertFormats = useCallback(() => {
    if (!authoritativeState.current.hydrated) return;
    // fetchedAt is kept so the list is not re-downloaded the instant it is cleared.
    dispatch({ type: 'setSharedAlertFormats', etag: null, fetchedAt: Date.now(), formats: [] });
  }, [dispatch]);

  const importBatch = useCallback((
    input: ImportBatchInput,
    qualifications: readonly LocalCaptureDeclineQualificationMapping[] = [],
  ): ImportReceipt => {
    if (!authoritativeState.current.hydrated) {
      return {
        ids: [],
        qualificationIds: [],
        durable: Promise.reject(new Error('Ledger persistence is blocked')),
      };
    }
    const base = authoritativeState.current;
    try {
      assertImportBatchMoney(base, input);
    } catch (error) {
      return { ids: [], qualificationIds: [], durable: Promise.reject(error) };
    }
    const materialized = materializeImportBatch(input, base, makeId);
    // Ordinary statement/SMS imports carry no decline qualifications. Avoid
    // fully applying the batch once here and then a second time in dispatch.
    const qualificationCandidates = qualifications.length > 0
      ? attestDeclineQualifications(
          base,
          materialized,
          applyMaterializedImportBatch(base, materialized),
          qualifications,
        )
      : [];
    const localCaptureQualifications = qualificationCandidates.length > 0
      ? mergeLocalCaptureQualifications(
          base.localCaptureQualifications,
          qualificationCandidates,
          Date.now(),
        )
      : undefined;
    const qualificationIds = persistedQualificationIds(
      localCaptureQualifications,
      qualificationCandidates,
    );
    const action: Action = {
      type: 'importBatch',
      ...materialized,
      ...(localCaptureQualifications ? { localCaptureQualifications } : {}),
    };
    // React dispatch is intentionally not treated as persistence. Compute the
    // exact next snapshot from the same action and enqueue its encrypted write
    // now, bypassing the ordinary 700 ms UI debounce.
    // A timer armed by an earlier UI action must not enqueue its older
    // snapshot behind this durability write. All future timers read the
    // authoritative ref, and this one is cancelled before the import lands.
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const next = dispatch(action);
    const durable = persist(next).then((written) => {
      if (!written) throw new Error('Encrypted ledger write failed');
    });
    return {
      ids: action.transactions.map((t) => t.id),
      qualificationIds,
      durable,
    };
  }, [dispatch, persist]);

  const addPrivateAlertFormat = useCallback(async (template: PrivateAlertFormat) => {
    const generation = stateGeneration.current;
    if (!authoritativeState.current.hydrated || template?.status !== 'validated' ||
        !(await canSavePrivateAlertFormat(template)) || generation !== stateGeneration.current) {
      throw new Error('Private bank format could not be saved');
    }
    const current = authoritativeState.current.privateAlertFormats ?? emptyPrivateAlertFormatStore();
    const formats: PrivateAlertFormatStore = {
      version: 1,
      templates: [...current.templates.filter(row => row.id !== template.id), template],
    };
    if (!isValidPrivateAlertFormatStore(formats)) throw new Error('Private bank format could not be saved');
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    const next = dispatch({ type: 'setPrivateAlertFormats', formats });
    if (!(await persist(next))) {
      if (generation === stateGeneration.current && authoritativeState.current.privateAlertFormats === formats) {
        const rolledBack = dispatch({ type: 'setPrivateAlertFormats', formats: current });
        if (rolledBack.hydrated) activatePrivateAlertFormats(current);
      }
      throw new Error('Private bank format could not be saved');
    }
    // No pending capture may use an uncommitted teaching rule. A concurrent
    // remove/clear/restore owns the runtime instead of this older writer.
    if (generation === stateGeneration.current && authoritativeState.current.privateAlertFormats === formats &&
        authoritativeState.current.hydrated) activatePrivateAlertFormats(formats);
  }, [dispatch, persist]);

  /** Saves what was learned and hands it to the captures. False, with nothing changed, when the encrypted write failed. */
  const keepFormats = useCallback(async (formats: PrivateAlertFormatStore, before: PrivateAlertFormatStore): Promise<boolean> => {
    const generation = stateGeneration.current;
    if (!isValidPrivateAlertFormatStore(formats) || !formats.templates.every(storedPrivateFormat)) return false;
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    const next = dispatch({ type: 'setPrivateAlertFormats', formats });
    const stillOurs = () => generation === stateGeneration.current && authoritativeState.current.privateAlertFormats === formats;
    if (!(await persist(next))) {
      if (stillOurs()) {
        const rolledBack = dispatch({ type: 'setPrivateAlertFormats', formats: before });
        if (rolledBack.hydrated) activatePrivateAlertFormats(before);
      }
      return false;
    }
    if (stillOurs() && authoritativeState.current.hydrated) activatePrivateAlertFormats(formats);
    return true;
  }, [dispatch, persist]);

  const teachPossibleTransaction = useCallback(async (input: PossibleTransactionTeaching): Promise<boolean> => {
    const generation = stateGeneration.current;
    const snapshot = authoritativeState.current;
    if (!snapshot.hydrated) return false;
    const text = input.source.text;
    const sender = input.source.sender;
    const country = snapshot.country && snapshot.country !== 'ZZ' ? snapshot.country : null;
    const context = { country, dateOrder: dateOrderForCountry(country) ?? undefined,
      routedMarket: detectLaunchMarketFromAlert(text, sender ?? '') ?? detectLaunchMarketFromSender(sender ?? '') };
    const now = Date.now();
    // UAE and Saudi alerts keep their launch parser; a format there would never auto-add.
    if (context.routedMarket === 'AE' || context.routedMarket === 'SA') return false;
    // The person's answer anchors (or contradicts) the balance proofs of this
    // message's template, and through them the rest of this bank's formats.
    try {
      await labelTemplateInduction({ source: text, sender: sender ?? null, observedAt: input.observedAt,
        label: { amountMinor: input.amount.minorUnits, currency: input.amount.currency, direction: input.direction } },
      { currency: pinnedLedgerCurrencyCode() });
    } catch { /* evidence is advisory; teaching continues */ }
    if (generation !== stateGeneration.current || !authoritativeState.current.hydrated) return false;
    // Every stored format that reads this message: confirmed again or corrected.
    const readings = await matchingPrivateAlertFormats(text, sender, input.observedAt, context);
    const disagrees = (fields: { amountMinor: number | string; currency: string; direction: string }) =>
      String(fields.amountMinor) !== input.amount.minorUnits || fields.currency !== input.amount.currency ||
      fields.direction !== input.direction;
    let template: PrivateAlertFormat | null = null;
    const choice = input.byLayout ? undefined : privateTeachingChoices(text, country, sender).money.find((row) => row.selectable && !!row.money &&
      row.money.currency === input.amount.currency && row.money.minorUnits === input.amount.minorUnits &&
      row.money.exponent === input.amount.exponent);
    const merchant = input.merchant && text.indexOf(input.merchant) >= 0 &&
      text.indexOf(input.merchant) === text.lastIndexOf(input.merchant) ? input.merchant : '';
    if (choice && generation === stateGeneration.current) {
      const built = buildPrivateTeachingInput({ source: text, sender: sender ?? '', choiceId: choice.id,
        direction: input.direction, merchant, date: '', country, now });
      const taught = built.ok ? await prepareTaughtPrivateAlertFormat(built.input) : null;
      if (taught?.ok) template = taught.template;
    }
    if (generation !== stateGeneration.current || !authoritativeState.current.hydrated) return false;
    if (template && !(await canSavePrivateAlertFormat(template))) template = null;
    if (generation !== stateGeneration.current || !authoritativeState.current.hydrated) return false;
    // A new taught format replaces every format reading this message. Without
    // one (the layout cannot be taught), only a format that read it
    // differently is un-learned: the correction. One that agreed stays,
    // unless the layout of the whole message now stands in its place: two
    // for one answer would leave the other behind when it is undone.
    const superseded = readings.filter((row) => template || input.byLayout || disagrees(row.fields)).map((row) => row.id);
    if (!template && superseded.length === 0) return false;
    const current = authoritativeState.current.privateAlertFormats ?? emptyPrivateAlertFormatStore();
    const replaced = new Set([...superseded, ...(template ? [template.id] : [])]);
    let kept = current.templates.filter((row) => !replaced.has(row.id));
    // A full store makes room by forgetting its oldest taught format, never a
    // format taught on the Teach screen.
    if (template && kept.length >= PRIVATE_ALERT_FORMAT_MAX_TEMPLATES) {
      const oldestTaught = kept.filter((row) => row.status === 'induced').sort((a, b) => a.updatedAt - b.updatedAt)[0] ??
        kept.filter((row) => row.status === 'taught').sort((a, b) => a.updatedAt - b.updatedAt)[0];
      if (!oldestTaught) return false;
      kept = kept.filter((row) => row !== oldestTaught);
    }
    const formats: PrivateAlertFormatStore = { version: 1, templates: [...kept, ...(template ? [template] : [])] };
    if (!(await keepFormats(formats, current))) return false;
    // Link the taught format to its layout's template, so an undo of a row
    // it adds blocks that template too.
    if (template && formats.templates.some((row) => row.id === template!.id)) {
      try { await linkTaughtTemplateInduction({ source: text, sender: sender ?? null }, template.id, { currency: pinnedLedgerCurrencyCode() }); }
      catch { /* evidence is advisory */ }
    }
    return !!template && formats.templates.some((row) => row.id === template!.id);
  }, [keepFormats]);

  /** Remembers the layout an answered question kept. Null when it teaches nothing or could not be saved. */
  const keepLayout = useCallback(async (draft: LayoutDraft, answer: LayoutAnswer): Promise<ConfirmedLayoutFormat | null> => {
    const generation = stateGeneration.current;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const stored = authoritativeState.current.privateAlertFormats;
      const current = stored ?? emptyPrivateAlertFormatStore();
      const confirmed = await confirmAlertLayout(current, draft, answer, Date.now());
      if (!confirmed || generation !== stateGeneration.current || !authoritativeState.current.hydrated ||
          !confirmed.store.templates.some((row) => row.id === confirmed.layout.id)) return null;
      // Another answer was saved meanwhile: this one is worked out again on top of it.
      if (authoritativeState.current.privateAlertFormats !== stored) continue;
      return await keepFormats(confirmed.store, current) ? confirmed.layout : null;
    }
    return null;
  }, [keepFormats]);

  const removePrivateAlertFormatAction = useCallback(async (id: string) => {
    const generation = stateGeneration.current;
    if (!authoritativeState.current.hydrated) throw new Error('Private bank format could not be removed');
    const current = authoritativeState.current.privateAlertFormats ?? emptyPrivateAlertFormatStore();
    const formats = removePrivateAlertFormat(current, id);
    if (!isValidPrivateAlertFormatStore(formats)) throw new Error('Private bank format could not be removed');
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    // "Forget" also forgets the layout's balance proofs (see the reducer).
    const next = dispatch({ type: 'setPrivateAlertFormats', formats, forgotten: true });
    if (!(await persist(next))) {
      if (generation === stateGeneration.current && authoritativeState.current.privateAlertFormats === formats) {
        const rolledBack = dispatch({ type: 'setPrivateAlertFormats', formats: current });
        if (rolledBack.hydrated) activatePrivateAlertFormats(current);
      }
      throw new Error('Private bank format could not be removed');
    }
    if (generation === stateGeneration.current && authoritativeState.current.privateAlertFormats === formats &&
        authoritativeState.current.hydrated) activatePrivateAlertFormats(formats);
  }, [dispatch, persist]);

  const clearPrivateAlertFormats = useCallback(async () => {
    const generation = stateGeneration.current;
    if (!authoritativeState.current.hydrated) throw new Error('Private bank formats could not be cleared');
    const current = authoritativeState.current.privateAlertFormats ?? emptyPrivateAlertFormatStore();
    const formats = emptyPrivateAlertFormatStore();
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    // Induction evidence is keyed with the same device key: it goes too (reducer).
    const next = dispatch({ type: 'setPrivateAlertFormats', formats, forgotten: true });
    if (!(await persist(next))) {
      if (generation === stateGeneration.current && authoritativeState.current.privateAlertFormats === formats) {
        const rolledBack = dispatch({ type: 'setPrivateAlertFormats', formats: current });
        if (rolledBack.hydrated) activatePrivateAlertFormats(current);
      }
      throw new Error('Private bank formats could not be cleared');
    }
    if (generation === stateGeneration.current && authoritativeState.current.privateAlertFormats === formats) {
      await erasePrivateAlertFormatKey();
      if (generation === stateGeneration.current && authoritativeState.current.privateAlertFormats === formats &&
          authoritativeState.current.hydrated) activatePrivateAlertFormats(formats);
    }
  }, [dispatch, persist]);

  const ensureDurable = useCallback(async () => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const written = await persist(authoritativeState.current);
    if (!written) throw new Error('Encrypted ledger write failed');
  }, [persist]);

  const stageReviewAlerts = useCallback((
    items: ReviewEntry[],
    qualifications?: readonly LocalCaptureReviewQualificationCandidate[],
    sourceBindings?: readonly ReviewSourceBinding[],
    mode: ReviewAdmissionMode = 'bounded',
  ) => {
    const generation = stateGeneration.current;
    let persistedTray: typeof authoritativeState.current.reviewTray | null = null;
    const retention = () => {
      if (generation !== stateGeneration.current || !authoritativeState.current.hydrated || !persistedTray) {
        return items.map(item => ({ sourceKey: item.sourceKey, outcome: 'deferred' as const }));
      }
      const now = Date.now();
      const written = reviewRetentionReceipts(persistedTray, items, now);
      const current = reviewRetentionReceipts(authoritativeState.current.reviewTray, items, now);
      return written.map((entry, index) => {
        const live = current[index];
        if (entry.outcome === 'expired' || live.outcome === 'expired') return { ...entry, outcome: 'expired' as const };
        if (entry.outcome === 'refused') return entry;
        // A newer optimistic write cannot qualify this receipt. Both its own
        // persisted snapshot and the current generation must still carry a claim.
        if ((entry.outcome === 'pending' || entry.outcome === 'resolved') &&
            (live.outcome === 'pending' || live.outcome === 'resolved')) return entry;
        return { ...entry, outcome: 'deferred' as const };
      });
    };
    const retainedSourceKeys = () => {
      if (generation !== stateGeneration.current || !authoritativeState.current.hydrated || !persistedTray) return [];
      const now = Date.now();
      const live = new Set(reviewClaimSourceKeys(authoritativeState.current.reviewTray, now));
      return reviewClaimSourceKeys(persistedTray, now).filter(key => live.has(key));
    };
    if (!authoritativeState.current.hydrated) {
      return { admitted: 0, qualificationIds: [], durable: ensureDurable(), retention, retainedSourceKeys };
    }
    if (items.length === 0 && !sourceBindings?.length) {
      // A scan may have skipped already-known Review identities. Its completion
      // still needs its OWN persisted claims, not a later optimistic snapshot.
      const snapshot = authoritativeState.current;
      const durable = persist(snapshot).then(written => {
        if (!written) throw new Error('Encrypted review-tray write failed');
        persistedTray = snapshot.reviewTray;
      });
      return { admitted: 0, qualificationIds: [], durable, retention, retainedSourceKeys };
    }
    const qualificationByReviewId = reviewQualificationMap(items, qualifications);
    const now = Date.now();
    const rebound = reconcileReviewSourceBindings(authoritativeState.current, sourceBindings ?? [], now);
    // One prune for the whole batch: History staging can carry thousands.
    const batch = admitPreparedReviewAlerts(rebound.reviewTray, items, now, mode);
    const reviewTray = batch.state;
    let admitted = 0;
    const admittedQualifications: LocalCaptureQualificationCandidate[] = [];
    items.forEach((item, index) => {
      if (batch.outcomes[index] !== 'admitted') return;
      admitted += 1;
      const qualification = qualificationByReviewId.get(item.id);
      if (qualification) admittedQualifications.push(qualification);
    });
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const localCaptureQualifications = admittedQualifications.length > 0
      ? mergeLocalCaptureQualifications(
          authoritativeState.current.localCaptureQualifications,
          admittedQualifications,
          now,
        )
      : undefined;
    const qualificationIds = persistedQualificationIds(
      localCaptureQualifications,
      admittedQualifications,
    );
    const next = dispatch({
      type: 'setReviewTray',
      reviewTray,
      ...(rebound.transactionKeyUpdates.length ? { sourceKeyUpdates: rebound.transactionKeyUpdates } : {}),
      ...(localCaptureQualifications ? { localCaptureQualifications } : {}),
    });
    const durable = persist(next).then((written) => {
      if (!written) throw new Error('Encrypted review-tray write failed');
      persistedTray = next.reviewTray;
    });
    return {
      admitted,
      qualificationIds,
      durable,
      retention,
      retainedSourceKeys,
    };
  }, [dispatch, ensureDurable, persist]);

  const dismissReviewAlert = useCallback(async (
    id: string,
    outcome: ReviewResolutionOutcome,
    options?: { recordedOnAccountId?: string; recordedTransactionId?: string },
  ): Promise<void> => {
    // "Already recorded" on a possible Apple Pay duplicate also binds the bank
    // alert's identity to its Wallet row, in the same durable write, so a
    // rescan after the tray record expires still finds it. Identity only.
    const binding = outcome === 'duplicate'
      ? walletDuplicateBinding(authoritativeState.current, id)
      : null;
    const recordedPayment = outcome === 'duplicate' && !binding
      ? recordedPaymentBinding(authoritativeState.current, id, options?.recordedTransactionId)
      : null;
    // "Not a transaction" on a Possible item: its layout's balance proofs
    // never bring it back to Review, and it never auto-adds.
    const answered = authoritativeState.current.reviewTray.pending.find((item) => item.id === id);
    if (outcome === 'dismissed' && answered && isPossibleTransactionReview(answered)) {
      try {
        await rejectTemplateInduction({ source: answered.possible.text, sender: answered.possible.sender },
          { currency: pinnedLedgerCurrencyCode() });
      } catch { /* evidence is advisory */ }
    }
    // The same answer on the Apple Pay capture itself, with the bank's alert
    // on the chosen account, teaches which account that Wallet card pays from.
    const learned = outcome === 'duplicate' && typeof options?.recordedOnAccountId === 'string'
      ? applePayAccountOfRecordedDuplicate(authoritativeState.current, id, options.recordedOnAccountId)
      : null;
    // Whichever account was chosen, the one alert this answer can be about
    // takes the receipt, so no later tap is folded into it.
    const receipt = outcome === 'duplicate' && typeof options?.recordedOnAccountId === 'string'
      ? applePayReceiptOfRecordedDuplicate(authoritativeState.current, id)
      : null;
    const reviewTray = resolveAlertReviewItem(
      authoritativeState.current.reviewTray,
      id,
      outcome,
      Date.now(),
    );
    const next = dispatch({
      type: 'setReviewTray',
      reviewTray,
      ...(binding ? { sourceKeyUpdates: [binding] } : {}),
      ...(recordedPayment ? { recordedPayment } : {}),
      ...(learned ? { applePayCardLinks: rememberApplePayCardLink(
        currentApplePayCardLinks(authoritativeState.current), learned.cardOrPass, learned.accountId, Date.now()) } : {}),
      ...(receipt ? { receiptBindings: [receipt] } : {}),
    });
    if (!await persist(next)) throw new Error('Encrypted review dismissal write failed');
  }, [dispatch, persist]);

  const promoteReviewAlert = useCallback(async (
    input: PromoteReviewAlertInput,
    /** Set when Wafra gives the answer itself (answerAlike): the row carries the mark, and nothing on it is the person's own word. */
    mark?: Pick<Transaction, 'bestEffort' | 'learnedFormatId'>,
  ): Promise<'added' | 'duplicate'> => {
    if (!authoritativeState.current.hydrated) {
      throw new ReviewPromotionError('not-found');
    }
    // Foreign money needs a dated reference rate. Fetch it BEFORE planning so
    // the plan runs synchronously on the latest state; only the two currency
    // codes and the day are sent. No rate: the review stays pending.
    // Private Mode makes no network request; only an already-known rate
    // (memory or a rate this ledger recorded) can convert then.
    const fxNeed = reviewPromotionFxNeed(authoritativeState.current, input);
    const fxQuote = !fxNeed ? null : authoritativeState.current.privateMode
      ? cachedReferenceQuote(fxNeed.base, fxNeed.quote, fxNeed.date, authoritativeState.current.transactions)
      : await loadReferenceQuote(fxNeed.base, fxNeed.quote, fxNeed.date, {
          transactions: authoritativeState.current.transactions,
        });
    if (!authoritativeState.current.hydrated) {
      throw new ReviewPromotionError('not-found');
    }
    const plan = planReviewPromotion(
      authoritativeState.current,
      input,
      makeId('tx'),
      Date.now(),
      fxQuote,
    );
    if (plan.outcome === 'refused') throw new ReviewPromotionError(plan.reason, plan.transactionId);
    if (mark && plan.outcome === 'added') {
      const { userEdited: _edited, titleEdited: _titled, reviewConfirmed: _confirmed, ...row } = plan.transaction;
      plan.transaction = { ...row, ...mark };
    }
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    // Confirming a captured Apple Pay purchase on an account remembers that
    // Wallet card's account, so its later purchases post on their own.
    const reviewed = authoritativeState.current.reviewTray.pending.find((item) => item.id === input.reviewId);
    const walletCard = plan.outcome === 'added' && plan.transaction.type === 'expense' &&
      !input.betweenOwnAccounts ? applePayCardOfReview(reviewed) : null;
    const next = plan.outcome === 'duplicate'
      ? dispatch({ type: 'setReviewTray', reviewTray: plan.reviewTray,
          learnedNotificationPackage: plan.learnedNotificationPackage })
      : dispatch({
          type: 'promoteReviewAlert',
          transaction: plan.transaction,
          counterpartId: plan.counterpartId,
          reviewTray: plan.reviewTray,
          ledgerMoney: plan.ledgerMoney,
          learnedNotificationPackage: plan.learnedNotificationPackage,
          // Counted only as a live capture (usage-counts.ts reviewPromotionUsage).
          usage: reviewPromotionUsage(reviewed, plan.transaction, Date.now()),
          ...(walletCard ? { applePayCardLinks: rememberApplePayCardLink(
            currentApplePayCardLinks(authoritativeState.current), walletCard, plan.transaction.accountId, Date.now()) } : {}),
        });
    if (!await persist(next)) throw new Error('Encrypted review promotion write failed');
    return plan.outcome;
  }, [dispatch, persist]);

  /** Answers the waiting questions whose message has the layout of the one just answered. Whatever is in doubt stays a question. */
  const answerAlike = useCallback(async (layout: ConfirmedLayoutFormat, item: ReviewEntry, input: PromoteReviewAlertInput): Promise<string[]> => {
    const generation = stateGeneration.current;
    const alike: string[] = [];
    if (authoritativeState.current.bestEffortAutoPost === false) return alike;
    for (const waiting of waitingReviews(authoritativeState.current.reviewTray.pending, Date.now())) {
      if (waiting.id === item.id || !isUniversalReviewAlert(waiting) || !waiting.layout) continue;
      const money = await answerWaitingByLayout(layout, waiting.layout, askedMoney(waiting));
      if (generation !== stateGeneration.current || !authoritativeState.current.hydrated) return alike;
      const answer = money && alikeAnswer(authoritativeState.current, waiting, money, layout, { item, input });
      if (!answer) continue;
      try {
        if (await promoteReviewAlert(answer.input, answer.mark) === 'added') alike.push(waiting.id);
      } catch { /* It may be there already, or has no rate for the day: only the person can say. */ }
    }
    return alike;
  }, [promoteReviewAlert]);

  const learnFromAnswer = useCallback(async (item: ReviewEntry, input: PromoteReviewAlertInput): Promise<LearnedFromAnswer> => {
    const amount = input.universal?.amount;
    if (!isUniversalReviewAlert(item) || !amount) return { learned: false, alike: [] };
    const direction = input.type === 'income' ? 'credit' as const : 'debit' as const;
    const name = nameInTitle(input.title);
    const layout = item.layout
      ? await keepLayout(item.layout, { money: amount, direction, own: input.betweenOwnAccounts, title: name }).catch(() => null) : null;
    if (layout) await persist(dispatch({ type: 'answerTaught', smsKey: canonicalCaptureSourceKey(item.sourceKey, item.observedAt), formatId: layout.id })).catch(() => false);
    // Its words are kept only for a Possible transaction: what they prove about this bank's balances is worth having either way.
    const taught = !!item.possible && await teachPossibleTransaction({ source: item.possible, observedAt: item.observedAt, amount, direction,
      merchant: name || null, byLayout: layout !== null }).catch(() => false);
    return { learned: layout !== null || taught, alike: layout ? await answerAlike(layout, item, input).catch(() => []) : [] };
  }, [answerAlike, dispatch, keepLayout, persist, teachPossibleTransaction]);

  const confirmPossibleReview = useCallback(async (
    reviewId: string, confirmation: PossibleConfirmationInput,
  ): Promise<'added' | 'learned' | 'duplicate' | 'needs-details' | { alike: string[] }> => {
    const snapshot = authoritativeState.current;
    const item = snapshot.reviewTray.pending.find((row) => row.id === reviewId);
    if (!snapshot.hydrated || !item || !isPossibleTransactionReview(item) || item.expiresAt <= Date.now()) {
      throw new ReviewPromotionError('not-found');
    }
    const instrument = reviewInstrumentFor(item);
    const accountId = possibleReviewAccount(snapshot.accounts, item)?.id;
    if (!accountId || confirmation.expectedAccountId !== accountId) return 'needs-details';
    const merchant = confirmation.merchant?.trim().slice(0, 80) || null;
    const input: PromoteReviewAlertInput = {
      reviewId, ...plainAnswer(item, confirmation.direction, merchant, snapshot.merchantOverrides), accountId, betweenOwnAccounts: false,
      universal: { confirmed: true, postingStatus: 'posted', amount: confirmation.money,
        expectedSourceKey: item.sourceKey, expectedObservedAt: item.observedAt, ...(instrument ? { instrument } : {}) },
    };
    const outcome = await promoteReviewAlert(input).catch((error: unknown) => {
      // The payment may already be there. The form asks which it is; one tap cannot.
      if (error instanceof ReviewPromotionError && error.reason === 'possible-duplicate') return 'needs-details' as const;
      throw error;
    });
    if (outcome !== 'added') return outcome;
    // Learning never fails the add: a layout that cannot be learned just stays a question next time.
    const { learned, alike } = await learnFromAnswer(item, input);
    return alike.length ? { alike } : learned ? 'learned' : 'added';
  }, [learnFromAnswer, promoteReviewAlert]);

  const postLinkedApplePay = useCallback((
    items: readonly ReviewEntry[],
    options?: LinkedApplePayOptions,
  ) => {
    const current = authoritativeState.current;
    if (!current.hydrated || items.length === 0) return { posted: [], durable: ensureDurable() };
    // Auto-posting is an optimisation over Review, never a gate: any refusal
    // (planner or ledger invariant) leaves every item for Review instead of
    // holding the Apple Pay queue on a purchase that can never post.
    let plan: ReturnType<typeof planLinkedApplePayPosts>;
    try {
      plan = planLinkedApplePayPosts(current, items, Date.now(), () => makeId('tx'), options);
    } catch {
      return { posted: [], durable: ensureDurable() };
    }
    if ((plan.postedIds.length === 0 && plan.mergedIds.length === 0) || !plan.ledgerMoney) {
      return { posted: [], durable: ensureDurable() };
    }
    let next: AppState;
    try {
      next = dispatch({
        type: 'postLinkedApplePay',
        transactions: plan.transactions,
        reviewTray: plan.reviewTray,
        ledgerMoney: plan.ledgerMoney,
        ...(plan.receiptBindings.length ? { receiptBindings: plan.receiptBindings } : {}),
      });
    } catch {
      return { posted: [], durable: ensureDurable() };
    }
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const durable = persist(next).then((written) => {
      if (!written) throw new Error('Encrypted Apple Pay write failed');
    });
    return { posted: plan.postedIds, durable };
  }, [dispatch, ensureDurable, persist]);

  const forgetApplePayCardLinkAction = useCallback(async (cardOrPass: string): Promise<void> => {
    const links = forgetApplePayCardLink(authoritativeState.current.applePayCardLinks, cardOrPass);
    if (links.length === (authoritativeState.current.applePayCardLinks ?? []).length) return;
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const next = dispatch({ type: 'setApplePayCardLinks', links });
    if (!await persist(next)) throw new Error('Encrypted Apple Pay link write failed');
  }, [dispatch, persist]);

  const undoBatch = useCallback((ids: string[]) => {
    dispatch({ type: 'undoBatch', ids });
  }, [dispatch]);

  const upsertBudget = useCallback((budget: Budget) => {
    dispatch({ type: 'upsertBudget', budget });
  }, [dispatch]);

  const deleteBudget = useCallback((category: Budget['category']) => {
    dispatch({ type: 'deleteBudget', category });
  }, [dispatch]);

  const addAccount = useCallback((a: Omit<Account, 'id'>) => {
    dispatch({ type: 'addAccount', account: { ...a, id: makeId('acc') } });
  }, [dispatch]);

  const editAccount = useCallback((id: string, patch: Partial<Omit<Account, 'id'>>) => {
    dispatch({ type: 'editAccount', id, patch });
  }, [dispatch]);

  const deleteAccount = useCallback((id: string) => {
    dispatch({ type: 'deleteAccount', id });
  }, [dispatch]);

  const setKnownBanks = useCallback((names: string[]) => {
    dispatch({ type: 'setKnownBanks', names });
  }, [dispatch]);

  const setGoals = useCallback((goals: GoalId[]) => {
    dispatch({ type: 'setGoals', goals });
  }, [dispatch]);

  const mergeRenewedCardAction = useCallback((oldId: string, newId: string) => {
    dispatch({ type: 'mergeRenewedCard', oldId, newId });
  }, [dispatch]);

  const markCardsDistinctAction = useCallback((id: string) => {
    dispatch({ type: 'markCardsDistinct', id });
  }, [dispatch]);

  const addBill = useCallback((b: Omit<Bill, 'id' | 'paidMonths'>) => {
    dispatch({ type: 'addBill', bill: { ...b, id: makeId('bill'), paidMonths: [] } });
  }, [dispatch]);

  const editBill = useCallback((id: string, patch: BillEdit) => {
    dispatch({ type: 'editBill', id, patch });
  }, [dispatch]);

  const deleteBill = useCallback((id: string) => {
    dispatch({ type: 'deleteBill', id });
  }, [dispatch]);

  const setAccountBalance = useCallback((id: string, fils: number) => {
    dispatch({ type: 'setAccountBalance', id, fils, ts: Date.now() });
  }, [dispatch]);

  const setSubscriptionCancelled = useCallback((merchant: string, cancelledOn: string | null) => {
    dispatch({ type: 'setSubscriptionCancelled', merchant, cancelledOn });
  }, [dispatch]);

  const markBillPaid = useCallback(
    (id: string, month: string, transaction: Omit<Transaction, 'id'>) => {
      dispatch({ type: 'markBillPaid', id, month, transaction: { ...transaction, id: makeId('tx') } });
    },
    [dispatch],
  );

  const upsertCardDue = useCallback((due: Omit<CardDue, 'id'>) => {
    dispatch({ type: 'upsertCardDue', due: { ...due, id: makeId('due') } });
  }, [dispatch]);

  const payCardDue = useCallback(
    (id: string, amountFils: number, transaction: Omit<Transaction, 'id'> | null, settled: boolean) => {
      dispatch({
        type: 'payCardDue',
        id,
        amountFils,
        transaction: transaction ? { ...transaction, id: makeId('tx') } : null,
        settledAt: settled ? new Date().toISOString() : null,
      });
    },
    [dispatch],
  );

  const setMerchantOverride = useCallback(
    (merchant: string, category: CategoryId, applyToExisting: boolean, direction?: TransactionType) => {
      dispatch({ type: 'setMerchantOverride', merchant, category, applyToExisting, direction });
    },
    [dispatch],
  );

  const setBillAlias = useCallback((
    sourceTitle: string,
    billIdentity: string,
    title: string,
    category: CategoryId,
    applyToExisting: boolean,
  ) => {
    const alias = validBillAlias(title, category);
    if (!alias) return;
    dispatch({ type: 'setBillAlias', sourceTitle, billIdentity, alias, applyToExisting });
  }, [dispatch]);

  const setNotSubscription = useCallback((merchant: string, dismissed: boolean) => {
    dispatch({ type: 'setNotSubscription', merchant, dismissed });
  }, [dispatch]);

  const reassignAccountHint = useCallback((last4: string, accountId: string) => {
    dispatch({ type: 'reassignAccountHint', last4, accountId });
  }, [dispatch]);

  const addGoal = useCallback((g: Omit<Goal, 'id'>) => {
    dispatch({ type: 'addGoal', goal: { ...g, id: makeId('goal') } });
  }, [dispatch]);

  const editGoal = useCallback((id: string, patch: Partial<Omit<Goal, 'id'>>) => {
    dispatch({ type: 'editGoal', id, patch });
  }, [dispatch]);

  const deleteGoal = useCallback((id: string) => {
    dispatch({ type: 'deleteGoal', id });
  }, [dispatch]);

  const setOnboardingPlan = useCallback((plan: OnboardingPlanPreferences) => {
    dispatch({ type: 'setOnboardingPlan', plan });
  }, [dispatch]);

  const setOnboardingProfile = useCallback((profile: OnboardingProfile) => {
    dispatch({ type: 'setOnboardingProfile', profile });
  }, [dispatch]);

  const setAppLock = useCallback(async (enabled: boolean) => {
    // Do not show App Lock as enabled before native recents protection exists.
    if (Platform.OS !== 'web') {
      await setAppPrivacy(enabled, authoritativeState.current.hideWidgetAmountsWhenLocked !== false);
    }
    dispatch({ type: 'setAppLock', enabled });
  }, [dispatch]);

  const privacyPreferenceWriteTail = useRef<Promise<void>>(Promise.resolve());
  const setPrivacyPreferences = useCallback((patch: Partial<Pick<AppState, 'onlineLogosEnabled' | 'hideWidgetAmountsWhenLocked'>>) => {
    // A failed older write must not revert a newer privacy choice.
    const write = privacyPreferenceWriteTail.current.then(async () => {
      const previous = authoritativeState.current;
      const generation = stateGeneration.current;
      const rollback: typeof patch = {};
      if (patch.onlineLogosEnabled !== undefined) rollback.onlineLogosEnabled = previous.onlineLogosEnabled === true;
      if (patch.hideWidgetAmountsWhenLocked !== undefined) rollback.hideWidgetAmountsWhenLocked = previous.hideWidgetAmountsWhenLocked !== false;
      if (patch.hideWidgetAmountsWhenLocked !== undefined && Platform.OS !== 'web') {
        await setAppPrivacy(previous.appLock, patch.hideWidgetAmountsWhenLocked !== false);
      }
      const next = dispatch({ type: 'setPrivacyPreferences', patch });
      try {
        if (!(await persist(next))) throw new Error('Privacy preference could not be saved');
      } catch (error) {
        if (generation === stateGeneration.current) {
          // Revoke the logo generation immediately and preserve unrelated edits.
          const restored = dispatch({ type: 'setPrivacyPreferences', patch: rollback });
          if (patch.hideWidgetAmountsWhenLocked !== undefined && Platform.OS !== 'web') {
            await setAppPrivacy(restored.appLock, restored.hideWidgetAmountsWhenLocked !== false);
          }
        }
        throw error;
      }
    });
    privacyPreferenceWriteTail.current = write.catch(() => {});
    return write;
  }, [dispatch, persist]);

  const setDailySummary = useCallback((enabled: boolean) => {
    dispatch({ type: 'setDailySummary', enabled });
  }, [dispatch]);

  const setPrivateMode = useCallback(async (enabled: boolean) => {
    const generation = stateGeneration.current;
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const next = dispatch({ type: 'setPrivateMode', enabled });
    const written = await persist(next);
    if (!written) throw new Error('Private Mode could not be saved');
    const current = authoritativeState.current;
    if (generation === stateGeneration.current && current.hydrated && current.privateMode === enabled &&
        current.privateAlertFormats === next.privateAlertFormats) activatePrivateAlertFormats(current.privateAlertFormats);
  }, [dispatch, persist]);

  const setCaptureOptOut = useCallback(async (enabled: boolean) => {
    const generation = stateGeneration.current;
    if (enabled) {
      if (Platform.OS === 'android') {
        const { default: sms } = await import('../../modules/sms-reader');
        if (sms?.setLiveSmsConsent && !sms.setLiveSmsConsent(false)) throw new Error('Could not disable live SMS');
        const { default: reader } = await import('../../modules/notification-reader');
        if (reader?.isAvailable() === true &&
          !(await reader.setCaptureEnabled(false, 0))) {
          throw new Error('Android notification capture could not be disabled');
        }
      } else if (Platform.OS === 'ios') {
        const { setIosCaptureEnabled } = await import('@/lib/capture');
        await setIosCaptureEnabled(false);
      }
    }
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const next = dispatch({ type: 'setCaptureOptOut', enabled });
    const written = await persist(next);
    if (!written) throw new Error('Capture preference could not be saved');
    const current = authoritativeState.current;
    if (generation === stateGeneration.current && current.hydrated && current.captureOptOut === enabled &&
        current.privateAlertFormats === next.privateAlertFormats) activatePrivateAlertFormats(current.privateAlertFormats);
  }, [dispatch, persist]);

  const setAndroidCaptureSources = useCallback(async (sources: AndroidCaptureSources) => {
    if (Platform.OS !== 'android') return;
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    if (!sources.sms) {
      const { default: sms } = await import('../../modules/sms-reader');
      if (sms?.setLiveSmsConsent && !sms.setLiveSmsConsent(false)) throw new Error('Could not disable live SMS');
    }
    const { default: reader } = await import('../../modules/notification-reader');
    if (reader?.isAvailable() === true) {
      const anySource = sources.sms || sources.notifications;
      const expiresAt = anySource
        ? bankNotificationAdmissionExpiresAt(authoritativeState.current)
        : 0;
      const configured = reader.setSourceConfigurationWithGrant
        ? await reader.setSourceConfigurationWithGrant(sources.notifications, expiresAt,
          anySource ? authoritativeState.current.complimentaryIssuedAt ?? 0 : 0)
        : reader.setSourceConfiguration
        ? await reader.setSourceConfiguration(sources.notifications, expiresAt)
        : await reader.setCaptureEnabled(sources.notifications, sources.notifications ? expiresAt : 0);
      if (!configured) throw new Error('Android capture sources could not be configured');
    }
    const next = dispatch({ type: 'setAndroidCaptureSources', sources });
    const written = await persist(next);
    if (!written) throw new Error('Android capture sources could not be saved');
  }, [dispatch, persist]);

  const recordIosCaptureWarning = useCallback((input: IosCaptureWarningState) => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const warning = mergeIosCaptureWarningState(
      authoritativeState.current.iosCaptureWarning,
      input,
    );
    const next = dispatch({ type: 'recordIosCaptureWarning', warning });
    const durable = persist(next).then((written) => {
      if (!written) throw new Error('iOS capture warning could not be saved');
    });
    return { durable };
  }, [dispatch, persist]);

  const clearIosCaptureWarning = useCallback((expectedWarningId: string | null) => {
    const current = authoritativeState.current.iosCaptureWarning;
    if (!current || current.nativeWarningId !== expectedWarningId) {
      return { cleared: false, durable: Promise.resolve() };
    }
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const next = dispatch({ type: 'clearIosCaptureWarning', expectedWarningId });
    const durable = persist(next).then((written) => {
      if (!written) throw new Error('iOS capture warning recovery could not be saved');
    });
    return { cleared: true, durable };
  }, [dispatch, persist]);

  const setHistoryImportProgress = useCallback(async (progress: HistoryImportProgress) => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const next = dispatch({ type: 'setHistoryImport', progress });
    const written = await persist(next);
    if (!written) throw new Error('History import progress could not be saved');
  }, [dispatch, persist]);

  const beginHistoryImport = useCallback(async () => {
    const existing = normalizeHistoryImportProgress(
      authoritativeState.current.historyImport,
    );
    const progress = existing && existing.status !== 'complete'
      ? { ...existing, status: 'paused' as const, updatedAt: Date.now(), error: null }
      : createHistoryImportProgress(Date.now());
    await setHistoryImportProgress(progress);
    requestHistoryImportRun();
  }, [setHistoryImportProgress]);

  const stageStatementCoverage = useCallback((entry: Omit<StatementCoverageEntry, 'id'>) => {
    dispatch({ type: 'recordStatementCoverage', entry: { ...entry, id: makeId('statement') } });
  }, [dispatch]);

  const recordStatementCoverage = useCallback(async (entry: Omit<StatementCoverageEntry, 'id'>) => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const next = dispatch({ type: 'recordStatementCoverage', entry: { ...entry, id: makeId('statement') } });
    const written = await persist(next);
    if (!written) throw new Error('Statement coverage could not be saved');
  }, [dispatch, persist]);

  const applyFxUpdates = useCallback((updates: FxUpdate[]) => {
    dispatch({ type: 'applyFxUpdates', updates });
  }, [dispatch]);

  const setOnboarded = useCallback(() => {
    dispatch({ type: 'setOnboarded' });
  }, [dispatch]);

  const setUserName = useCallback((name: string) => {
    dispatch({ type: 'setUserName', name });
  }, [dispatch]);

  const setThemePreference = useCallback((preference: string) => {
    dispatch({ type: 'setThemePreference', preference });
  }, [dispatch]);

  const setPaydayPlan = useCallback((plan: AppState['paydayPlan']) => {
    dispatch({ type: 'setPaydayPlan', plan });
  }, [dispatch]);

  const setMonthStartDay = useCallback((day: number) => {
    dispatch({ type: 'setMonthStartDay', day });
  }, [dispatch]);

  const setComplimentaryIssuedAt = useCallback(async (issuedAt?: number) => {
    const before = authoritativeState.current;
    if (!before.hydrated || before.complimentaryIssuedAt === issuedAt) return;
    const next = dispatch({ type: 'setComplimentaryIssuedAt', issuedAt });
    if (!(await persist(next).catch(() => false))) {
      if (issuedAt && authoritativeState.current.complimentaryIssuedAt === issuedAt) {
        dispatch({ type: 'setComplimentaryIssuedAt' });
      }
      throw new Error('Could not persist access state');
    }
  }, [dispatch, persist]);

  const setPro = useCallback((pro: boolean, confirmation?: ProConfirmation) => {
    dispatch({ type: 'setPro', pro, confirmation });
  }, [dispatch]);

  const unlockFounderPro = useCallback(async () => {
    const next = dispatch({ type: 'unlockFounderPro' });
    if (!await persist(next)) throw new Error('Founder Pro grant could not be saved');
  }, [dispatch, persist]);

  const setLedgerMoney = useCallback((currency: string) => {
    const spec = ledgerMoneySpec(currency);
    if (!spec) return false;
    const current = authoritativeState.current;
    const existing = migrateLegacyLedgerMoney(current);
    if (ledgerStateHasMoney(current) && existing &&
      (existing.currency !== spec.currency || existing.exponent !== spec.exponent)) {
      return false;
    }
    dispatch({ type: 'setLedgerMoney', ledgerMoney: spec });
    return true;
  }, [dispatch]);

  const setMarket = useCallback((id: string) => {
    if (!canSelectMarket(id)) return false;
    dispatch({ type: 'setMarket', id });
    return true;
  }, [dispatch]);

  const setCountry = useCallback((country: string) => {
    if (!normalizeCountryCode(country)) return false;
    dispatch({ type: 'setCountry', country });
    return true;
  }, [dispatch]);

  const setUiLanguage = useCallback((preference: string) => {
    const normalized: LanguagePreference = preference === 'en' || preference === 'ar'
      ? preference
      : 'system';
    dispatch({
      type: 'setUiLanguage',
      preference: normalized,
      language: resolveUiLanguage(normalized, locales),
    });
  }, [dispatch, locales]);

  const exportBackup = useCallback(() => {
    // Store entitlements and the local trial clock are not ledger data. They
    // are deliberately excluded so an editable JSON backup cannot mint Pro or
    // restart a trial when it is restored.
    const {
      hydrated: _h,
      pro: _pro,
      founderPro: _founderPro,
      complimentaryIssuedAt: _complimentaryIssuedAt,
      trialStartTs: _trial,
      proProductId: _proProductId,
      proConfirmedAt: _proConfirmedAt,
      // When this phone last made a file, or was told "Not now", is its own.
      lastBackupAt: _lastBackupAt,
      backupReminderDismissedAt: _backupReminderDismissedAt,
      // The questions stay on this phone. When their messages came, and the answers, go along (below).
      reviewTray,
      // Wallet card names stay on this device; a backup carries no card link.
      applePayCardLinks: _applePayCardLinks,
      privateAlertFormats: _privateAlertFormats,
      // Balance-proven evidence is device-keyed and stays on this phone.
      templateInduction: _templateInduction,
      // Counts of this phone's own capture, and its row ids, stay on this phone.
      usageCounts: _usageCounts,
      shareProductActivity: _shareProductActivity,
      // This phone's proofs and downloads stay on this phone.
      formatLibrary: _formatLibrary,
      // A notice about this phone's own capture, not ledger data.
      checkingCorrections: _checkingCorrections,
      // Re-downloadable public data; the consent boolean travels like the other parser prefs.
      sharedAlertFormats: _sharedAlertFormats,
      hydrationReparseKey: _hydrationReparseKey,
      hydrationFinalizeVersion: _hydrationFinalizeVersion,
      bnplCategoryRepairVersion: _bnplCategoryRepairVersion,
      artworkConsentV1: _artworkConsentV1,
      // Keep onlineLogosEnabled and hideWidgetAmountsWhenLocked in the file:
      // restore ignores their values, but they mark it as written by 1.0.0 or
      // later, which restores its rows exactly (backupRowsAreFinal).
      ...rest
    } = authoritativeState.current;
    // A taught format's id is device-keyed; a backup carries no format link.
    const data = rest.transactions.some((row) => row.learnedFormatId)
      ? { ...rest, transactions: rest.transactions.map(({ learnedFormatId: _learned, ...row }) => row) } : rest;
    // By number, time and amount, never a word: the next phone reads the same messages and must not ask or add them again.
    // An arc1_ name is made with this phone's own key and says nothing elsewhere.
    const reviewAnswers = (reviewTray?.tombstones ?? []).filter(({ outcome, sourceKey }) => !sourceKey.startsWith('arc1_') &&
      (outcome === 'added' || outcome === 'dismissed' || outcome === 'duplicate'));
    // The next phone reads those messages itself and asks again.
    const inboxCatchUp = reviewTray?.pending.length
      ? applyInboxCatchUp(rest.inboxCatchUp, { waiting: displacedFromReview(reviewTray, emptyAlertReviewTray(), Date.now()) }) : undefined;
    return JSON.stringify({ app: 'wafra', version: 1, exportedAt: new Date().toISOString(),
      data: { ...data, ...(inboxCatchUp ? { inboxCatchUp } : {}), reviewAnswers } });
  }, []);

  const restoreBackup = useCallback((json: string): boolean => {
    const restored = parseBackupForRestore(json);
    if (!restored) return false;
    // Older backups may still contain these fields. The current store answer
    // wins regardless of what the file says. Read from the authoritative
    // snapshot: the rendered `state` is at most one batch behind it, and
    // depending on it recreated this callback on every ledger change.
    const current = authoritativeState.current;
    const safeState = {
      ...restored,
      pro: current.pro,
      founderPro: current.founderPro,
      complimentaryIssuedAt: current.complimentaryIssuedAt,
      trialStartTs: current.trialStartTs,
      proProductId: current.proProductId,
      proConfirmedAt: current.proConfirmedAt,
      reviewTray: current.reviewTray,
      captureOptOut: current.captureOptOut,
      bestEffortAutoPost: current.bestEffortAutoPost,
      // Consent belongs to this phone's owner, like the other capture prefs.
      shareAlertFormatsV1: current.shareAlertFormatsV1,
      sharedAlertFormats: current.sharedAlertFormats,
      shareUsageCounts: current.shareUsageCounts,
      usageCounts: current.usageCounts,
      shareMessagePatterns: current.shareMessagePatterns,
      formatLibrary: current.formatLibrary,
      // A backup written before goals existed keeps this phone's answers.
      wafraGoals: restored.wafraGoals ?? current.wafraGoals,
      localCaptureQualifications: current.localCaptureQualifications,
      iosCaptureWarning: current.iosCaptureWarning,
      applePayCardLinks: current.applePayCardLinks ?? [],
    };
    try {
      dispatch({ type: 'restore', state: safeState });
      return true;
    } catch {
      // Rejected normalization leaves both the ledger and process preferences intact.
      return false;
    }
  }, [dispatch]);

  const loadDemoData = useCallback(() => {
    dispatch({
      type: 'loadDemo',
      state: {
        ...demoState(),
        pro: authoritativeState.current.pro,
        proProductId: authoritativeState.current.proProductId,
        proConfirmedAt: authoritativeState.current.proConfirmedAt,
        founderPro: authoritativeState.current.founderPro,
        complimentaryIssuedAt: authoritativeState.current.complimentaryIssuedAt,
        trialStartTs: authoritativeState.current.trialStartTs,
        ...(authoritativeState.current.shareUsageCounts === false ? { shareUsageCounts: false } : {}),
        ...(authoritativeState.current.shareMessagePatterns === false ? { shareMessagePatterns: false } : {}),
      },
    });
  }, [dispatch]);

  const clearAll = useCallback(async (captureCleanup?: () => Promise<void>) => {
    // The widgets show a copy of a few figures outside the app. Clear that
    // native copy first, before any erase step that can throw or crash: on
    // TestFlight 192 an erase that failed part-way left the Home widget showing
    // the erased money until the next launch. It is cleared again after the
    // erase (below) in case an in-flight snapshot write lands in between.
    clearWidgetSnapshot();
    // Each cleanup step records its failure under its own closed-vocabulary
    // op before rethrowing, so a failed erase names the step. The first record
    // of an error is the one kept, so the generic 'destroy' records below reuse it.
    const step = async (op: StorageOp, run: () => unknown) => {
      try {
        await run();
      } catch (error) {
        recordStorageFailure(op, error);
        throw error;
      }
    };
    const afterErase = async () => {
      if (Platform.OS === 'android') {
        await step('destroy:complimentary', async () => {
          const { complimentaryDevice } = await import('@/lib/complimentary-device');
          await complimentaryDevice.clear();
        });
      }
      await step('destroy:private-format-key', () => erasePrivateAlertFormatKey());
      await step('destroy:sharing-credential', () => eraseSharingCredential());
      await step('destroy:format-library-secret', () => eraseFormatLibraryInstallSecret());
      await step('destroy:capture-queue', () => captureCleanup?.());
      await step('destroy:exports', () => cleanupGeneratedExports({ eraseAll: true }));
      // Widgets hold a copy of a few figures; erasing the ledger erases those too.
      clearWidgetSnapshot();
      // Error-screen and failed-save marks sit beside the ledger. Two small numbers never fail an erase.
      await import('@/lib/usage-faults').then((faults) => faults.clearFaultNotes()).catch(() => {});
    };
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }

    const previousState = authoritativeState.current;
    // Supersede an initial/retry hydration before it can put the old ledger
    // back after this reset has claimed the encrypted lifecycle.
    hydrationRun.current += 1;
    // reset() closes its internal write latch synchronously, before this
    // dispatch can arm a fresh debounced save of the blank state.
    // The erase target is fixed before destruction. The blocked hydrated flag
    // below makes capture refuse work until reset and inbox cleanup complete.
    const blankState = reducer(authoritativeState.current, { type: 'clearAll' });
    erasedBlankSnapshot.current = blankState;
    const resetOperation = persistence.reset(() => ({
      snapshot: blankState,
      revision: 0,
    }));
    dispatch({ type: 'clearAll' });
    dispatch({ type: 'blockPersistence' });

    try {
      await resetOperation;
    } catch (error) {
      const resetError = error instanceof LedgerResetError ? error : null;
      const original = resetError?.original ?? error;
      if (resetError?.stage === 'initialize') {
        // Erase succeeded, so restoring the old in-memory ledger would claim
        // data still exists when its encryption key is already gone. Keep the
        // intentional blank state and report only the failed initialization.
        let cleanupError: unknown = null;
        {
          try {
            await afterErase();
          } catch (error) {
            cleanupError = error;
            eraseCleanupRetry.current = afterErase;
          }
        }
        setStorageFailure(recordStorageFailure(cleanupError ? 'destroy' : 'write', cleanupError ?? original));
        // Persistence is still latched closed. Put the recovery surface over
        // the app so no edit can appear successful while writes are refused.
        setHydrationFailed(true);
        setStorageRecoveryState(cleanupError ? 'erased-cleanup' : 'erased-initialize');
        throw new ClearAllError(cleanupError ? 'cleanup' : 'initialize', cleanupError ?? original);
      }

      // Erase failed, so the previous ledger may still be intact. Restore the
      // visible state and leave writes blocked until a successful reload or a
      // later successful reset.
      dispatch({ type: 'restore', state: previousState });
      setStorageFailure(recordStorageFailure('destroy', original));
      setHydrationFailed(true);
      setStorageRecoveryState('preserved');
      eraseCleanupRetry.current = null;
      throw new ClearAllError('erase', original);
    }

    {
      try {
        await afterErase();
      } catch (error) {
        persistence.block();
        eraseCleanupRetry.current = afterErase;
        setStorageFailure(recordStorageFailure('destroy', error));
        setStorageRecoveryState('erased-cleanup');
        setHydrationFailed(true);
        throw new ClearAllError('cleanup', error);
      }
    }

    setHydrationFailed(false);
    setStorageFailure(null);
    setStorageRecoveryState(null);
    eraseCleanupRetry.current = null;
    const { hydrated: _hydrated, ...persistedBlank } = blankState;
    dispatch({ type: 'hydrate', state: persistedBlank });
  }, [dispatch, persistence]);

  const unsavedChange = unsavedRevision >= 0 && state.hydrated && !hydrationFailed;
  const value = useMemo(
    () => ({
      state,
      getStateSnapshot,
      getStateGeneration,
      storageFailure,
      unsavedChange,
      storageRecoveryState,
      hydrationFailed,
      retryingHydration,
      retryHydration,
      createCustomCategory,
      addTransaction,
      editTransaction,
      resolveTransfers,
      resolveTransferBatch,
      deleteTransaction,
      resolveBestEffort,
      dismissCheckingCorrections,
      recordBackup,
      dismissBackupReminder,
      setBestEffortAutoPost,
      setShareAlertFormats,
      setShareUsageCounts,
      setShareProductActivity,
      recordUsageCounts,
      updateUsageProgress,
      markUsageCountsAttempted,
      dropSentUsageCounts,
      setShareMessagePatterns,
      recordFormatLibrarySync,
      replaceSharedAlertFormats,
      touchSharedAlertFormats,
      clearSharedAlertFormats,
      importBatch,
      stageReviewAlerts,
      dismissReviewAlert,
      promoteReviewAlert,
      learnFromAnswer,
      confirmPossibleReview,
      postLinkedApplePay,
      forgetApplePayCardLink: forgetApplePayCardLinkAction,
      ensureDurable,
      addPrivateAlertFormat,
      teachPossibleTransaction,
      removePrivateAlertFormat: removePrivateAlertFormatAction,
      clearPrivateAlertFormats,
      undoBatch,
      upsertBudget,
      deleteBudget,
      addAccount,
      editAccount,
      deleteAccount,
      setKnownBanks,
      setGoals,
      mergeRenewedCard: mergeRenewedCardAction,
      markCardsDistinct: markCardsDistinctAction,
      addBill,
      editBill,
      deleteBill,
      setAccountBalance,
      setSubscriptionCancelled,
      markBillPaid,
      upsertCardDue,
      payCardDue,
      setMerchantOverride,
      setBillAlias,
      setNotSubscription,
      reassignAccountHint,
      addGoal,
      editGoal,
      deleteGoal,
      setOnboardingPlan,
      setOnboardingProfile,
      setUserName,
      setAppLock,
      setPrivacyPreferences,
      setDailySummary,
      setPrivateMode,
      setCaptureOptOut,
      setAndroidCaptureSources,
      recordIosCaptureWarning,
      clearIosCaptureWarning,
      setHistoryImportProgress,
      beginHistoryImport,
      recordStatementCoverage,
      stageStatementCoverage,
      applyFxUpdates,
      setPaydayPlan,
      setMonthStartDay,
      setThemePreference,
      setPro,
      setComplimentaryIssuedAt,
      unlockFounderPro,
      setLedgerMoney,
      setMarket,
      setCountry,
      setUiLanguage,
      setOnboarded,
      exportBackup,
      restoreBackup,
      loadDemoData,
      clearAll,
    }),
    [
      state,
      getStateSnapshot,
      getStateGeneration,
      storageFailure,
      unsavedChange,
      storageRecoveryState,
      hydrationFailed,
      retryingHydration,
      retryHydration,
      createCustomCategory,
      addTransaction,
      editTransaction,
      resolveTransfers,
      resolveTransferBatch,
      deleteTransaction,
      resolveBestEffort,
      dismissCheckingCorrections,
      recordBackup,
      dismissBackupReminder,
      setBestEffortAutoPost,
      setShareAlertFormats,
      setShareUsageCounts,
      setShareProductActivity,
      recordUsageCounts,
      updateUsageProgress,
      markUsageCountsAttempted,
      dropSentUsageCounts,
      setShareMessagePatterns,
      recordFormatLibrarySync,
      replaceSharedAlertFormats,
      touchSharedAlertFormats,
      clearSharedAlertFormats,
      importBatch,
      stageReviewAlerts,
      dismissReviewAlert,
      promoteReviewAlert,
      learnFromAnswer,
      confirmPossibleReview,
      postLinkedApplePay,
      forgetApplePayCardLinkAction,
      ensureDurable,
      addPrivateAlertFormat,
      teachPossibleTransaction,
      removePrivateAlertFormatAction,
      clearPrivateAlertFormats,
      undoBatch,
      upsertBudget,
      deleteBudget,
      addAccount,
      editAccount,
      deleteAccount,
      setKnownBanks,
      setGoals,
      mergeRenewedCardAction,
      markCardsDistinctAction,
      addBill,
      editBill,
      deleteBill,
      setAccountBalance,
      setSubscriptionCancelled,
      markBillPaid,
      upsertCardDue,
      payCardDue,
      setMerchantOverride,
      setBillAlias,
      setNotSubscription,
      reassignAccountHint,
      addGoal,
      editGoal,
      deleteGoal,
      setOnboardingPlan,
      setOnboardingProfile,
      setUserName,
      setAppLock,
      setPrivacyPreferences,
      setDailySummary,
      setPrivateMode,
      setCaptureOptOut,
      setAndroidCaptureSources,
      recordIosCaptureWarning,
      clearIosCaptureWarning,
      setHistoryImportProgress,
      beginHistoryImport,
      recordStatementCoverage,
      stageStatementCoverage,
      applyFxUpdates,
      setPaydayPlan,
      setMonthStartDay,
      setThemePreference,
      setPro,
      setComplimentaryIssuedAt,
      unlockFounderPro,
      setLedgerMoney,
      setMarket,
      setCountry,
      setUiLanguage,
      setOnboarded,
      exportBackup,
      restoreBackup,
      loadDemoData,
      clearAll,
    ],
  );

  const handleRef = useRef<PublishingStoreHandle<StoreValue> | null>(null);
  if (!handleRef.current) handleRef.current = createStoreHandle(value);
  const handle = handleRef.current;
  // Recorded during render so a selector rendering in this same pass reads
  // the value its useStore() siblings see; subscribers that did not render
  // are told after commit, before paint. This assumes a provider render is
  // committed, which holds while store dispatches stay out of startTransition.
  handle.set(value);
  useLayoutEffect(() => {
    handle.notify();
  }, [handle, value]);

  return (
    <MoneyLocaleProvider localeKey={moneyLocaleKey}>
      <OnlineLogosContext.Provider value={allowsArtwork(state)}>
      <PrivateModeContext.Provider value={state.privateMode}>
        <StoreHandleContext.Provider value={handle}>
          <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
        </StoreHandleContext.Provider>
      </PrivateModeContext.Provider>
      </OnlineLogosContext.Provider>
    </MoneyLocaleProvider>
  );
}

/**
 * The whole store. Re-renders on EVERY change, including import progress and
 * scan timestamps. Screens should prefer useStoreSelector/useStoreActions.
 */
export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within StoreProvider');
  return ctx;
}

function useStoreHandle(): StoreHandle<StoreValue> {
  const handle = useContext(StoreHandleContext);
  if (!handle) throw new Error('useStore must be used within StoreProvider');
  return handle;
}

/**
 * Subscribe to part of the store. The component re-renders only when the
 * selection changes; by default one level deep, so
 * `s => ({ transactions: s.state.transactions, accounts: s.state.accounts })`
 * ignores progress, timestamps and every other field.
 */
export function useStoreSelector<T>(
  selector: (store: StoreValue) => T,
  equal: (a: T, b: T) => boolean = shallowEqual,
): T {
  const handle = useStoreHandle();
  const selectRef = useRef<ReturnType<typeof createSelection<StoreValue, T>> | null>(null);
  if (!selectRef.current) selectRef.current = createSelection<StoreValue, T>(equal);
  const select = selectRef.current;
  const snapshot = () => select(handle.get(), selector);
  return useSyncExternalStore(handle.subscribe, snapshot, snapshot);
}

/**
 * Pauses everything below it on the store while `paused` (store-pause.tsx).
 * Private Mode, onboarding, hydration and an erased ledger always pass straight
 * through (appStoreMustBeLive), so a held frame never shows amounts the user
 * just hid or data that was just erased.
 */
export const StorePauseBoundary = createStorePauseBoundary<StoreValue>(
  StoreContext,
  StoreHandleContext,
  appStoreMustBeLive,
);

type StoreFunctionKeys = {
  [K in keyof StoreValue]: StoreValue[K] extends (...args: never[]) => unknown ? K : never;
}[keyof StoreValue];
export type StoreActions = Pick<StoreValue, StoreFunctionKeys>;

const storeActions = new WeakMap<StoreHandle<StoreValue>, StoreActions>();

/**
 * Every store action (and getStateSnapshot/getStateGeneration) with an
 * identity that never changes. Each call forwards to the provider's current
 * implementation, so it behaves exactly as the useStore() member would, and
 * holding it subscribes to nothing.
 */
export function useStoreActions(): StoreActions {
  const handle = useStoreHandle();
  let actions = storeActions.get(handle);
  if (!actions) {
    const forwarded: Record<string, unknown> = {};
    const current = handle.get() as unknown as Record<string, unknown>;
    for (const key of Object.keys(current)) {
      if (typeof current[key] !== 'function') continue;
      forwarded[key] = (...args: unknown[]) =>
        (handle.get() as unknown as Record<string, (...a: unknown[]) => unknown>)[key](...args);
    }
    actions = forwarded as unknown as StoreActions;
    storeActions.set(handle, actions);
  }
  return actions;
}

/** Narrow subscription for list-row artwork; unrelated ledger updates do not rerender every avatar. */
export function useOnlineLogosAllowed(): boolean {
  return useContext(OnlineLogosContext);
}

export function usePrivateMode(): boolean {
  return useContext(PrivateModeContext);
}


// Pure balance math lives in balances.ts so the unit-test harness can load
// it without React; re-exported here so screens keep one import path.
export { accountBalanceFils, netWorthFils, reliableBalanceFils } from './balances';

/** Net worth as of end-of-day on the given ISO date. */
export function netWorthAtDate(state: AppState, dateISO: string): number {
  // Same two rules as netWorthSeries: hidden accounts are not part of net
  // worth, and a transfer between your own accounts moves nothing — including
  // the arriving side, which the bank words like ordinary income and which
  // therefore carries no transfer flag of its own.
  const live = new Set(state.accounts.filter((a) => !a.archived).map((a) => a.id));
  const internal = internalTransferIdsForState(state);
  let total = state.accounts.reduce((sum, a) => (a.archived ? sum : sum + a.openingFils), 0);
  for (const t of state.transactions) {
    if (!countsInTotals(t, live, internal)) continue;
    if (t.date > dateISO) continue;
    total += t.type === 'income' ? t.amountFils : -t.amountFils;
  }
  return total;
}
