import { canReviewCreditRefusal, completedDebitBesideCredit as splitDebitBesideCredit, hasUnsettledCreditToken, mentionsCredit, informationalCreditReview } from '@/lib/credit-settlement-guards';
import { createAiAlertReviewSession } from '@/lib/ai-alert-reader';
import { createPrivateAlertFormatSession, type PrivateAlertFormatSessionOptions } from '@/lib/private-alert-format-runtime';
import { canEnrichPrivateFormatReview, privateAlertFormatPosting, privateAlertFormatReviewEvent } from '@/lib/private-alert-format-review';
import { admitPossibleTransaction, isIncompleteReviewEvent, possibleTransactionEvent } from '@/lib/possible-transaction';
import { balanceProvenPosting, createTemplateInductionSession, proofOutcomesOf, type ProofOutcome } from '@/lib/template-induction-runtime';
import type { InductionMessage } from '@/lib/template-induction';
import { libraryPatternIdOf } from '@/lib/format-library';
import { noteFormatLibraryContradiction, takeFormatLibraryOutcomes } from '@/lib/format-library-runtime';
import { requestConsent } from '@/lib/consent-prompt';
import { withAndroidCaptureConsent } from '@/lib/android-capture-disclosure';
import { AppState as RNAppState, Keyboard, Linking, PermissionsAndroid, Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import NotificationReader from '../../modules/notification-reader';
import SmsReader, { type InboxSms } from '../../modules/sms-reader';
import type { UniversalAlertReview } from '@/lib/alert-market-detection';
import { buildCandidateShareShape } from '@/lib/shared-alert-format-share';
import {
  prepareLaunchReviewAlert,
  prepareReviewAlert,
  prepareUniversalReviewAlert,
  isUniversalReviewAlert,
  REVIEW_ALERT_TTL_MS,
  type PossibleTransactionSource,
  type ReviewEntry,
  type ReviewAlert,
  type UniversalReviewAlert,
} from '@/lib/alert-review-tray';
import { financeAppSender, isFinanceTitle, WALLET_TAP_APPS, tellsOfPayment, walletInside } from '@/lib/finance-app-identity';
import { opensBareLine, readNoticeTitle } from '@/lib/notice-heading';
import { toISODate } from '@/lib/format';
import { bodyPrint, CARD_PAYMENT_PAIR_MS, SAME_EVENT_MS, sameOrAdjacentDate, statedBalanceInText, type CaptureChannel } from '@/lib/dedupe';
import { canonicalCaptureSourceKey } from '@/lib/capture-source-identity';
import { createConfirmedLayoutSession, type LayoutSource } from '@/lib/confirmed-layout-session';
import { isBnplProviderSource } from '@/lib/bnpl-providers';
import { isUnpostedCardBalanceClaim, isCompletedCardBalanceReceipt, blankWordLinkPrompts } from '@/lib/principal-posting-guards';
import {
  completedDebitBesideCredit,
  debitBesideRefusedCreditNote,
  hasOwnMovementStatusSentence,
  nonPostingReason,
  hasOnlyUnsettledCredit,
  parseForeignAwaitingRate,
  parseSms,
  PARSER_VERSION,
  STRUCTURAL_TITLES,
  type NonPostingReason,
  type ParsedSms,
} from '@/lib/sms-parser';
import {
  asCheckableCardBill,
  createLaunchAlertSession,
  hasPersonalMessagePrefix,
  hasBankAlertMoneyHint,
  hasGenericBankAlertContext,
  inspectGenericBankEventForReview,
  paymentToldAlone,
  withToldSide,
  isToldElsewhere,
  isContradictedAlert, settledPaymentForReview,
  inspectSupplementaryReversal,
  isChatMessage,
  isDoubtedUnderHeading,
  isHeldLaunchMovement,
  isUnaccountableLaunchSender,
  noticeWithoutTown,
  type LaunchAlertSession,
} from '@/lib/launch-alert-parser';
import { hasUniversalInstitutionSender } from '@/lib/alert-institution-grammars';
import {
  inspectUnparsedLaunchAlert,
  launchOutcomeStated,
  normalizeUnparsedLaunchTemplate,
} from '@/lib/unparsed-launch-alert';
import {
  isBankNotificationCaptureAvailable,
  trustedBankNotificationMarket,
  trustedBankNotificationSender,
} from '@/lib/trusted-bank-notification-packages';
import type { DeclinedSms, ScannedSms } from '@/lib/import-plan';
import type { InboxNames } from '@/lib/inbox-names';
import { iosRepaymentEvidence } from '@/lib/ios-repayment-evidence';
import { resolveRepaymentAccounts } from '@/lib/ios-notification-repayments';
import type { Account, Transaction } from '@/lib/types';
import { ledgerMoneySpec } from '@/lib/ledger-money';
import { parsedObligationReviewEvent, parsedTransactionReviewEvent } from '@/lib/parsed-review-event';
import {
  MARKETS,
  bankIdentityForName,
  detectLaunchMarketFromAlert,
  detectLaunchMarketFromSender,
  pinnedLedgerCurrencyCode,
  withMarketPackForParsing,
} from '@/lib/markets';
import { inspectUniversalBankEvent } from '@/lib/universal-parser';
import { dateOrderForCountry, getActiveCountry } from '@/lib/country';
import { bestEffortAutoPostEnabled, decideBestEffortAutoPost, isSafeCardRepaymentReviewSource, isNotAutoPostableMoney, isOffer, isCheckingMarker, isUnforgeableSmsSender } from '@/lib/best-effort-autopost';
import { suggestUniversalCategory } from '@/lib/universal-categorization';
import { missingUniversalField, type UniversalBankEvent } from '@/lib/universal-types';
import { certifyUniversalTemplate } from '@/lib/universal-template-certification';
import { isGulfNeighbourMarket } from '@/lib/gulf-neighbour-alerts';
import { latamOwnTransferTitle, latamPolicySource } from '@/lib/latam-alert-templates';
import type { ReviewSourceBinding } from '@/lib/review-source-bindings';
import { captureTrace, captureTraceEnabled } from '@/lib/capture-trace';
import { measureRuntimeOperation } from '@/lib/runtime-performance';
import { noteTouch, waitForForegroundHistoryIdle, waitForUntouchedScreen } from '@/lib/foreground-history-priority';
import { oldestPage } from '@/lib/inbox-pages';
import { canCollectLocalSemanticShadow, queueLocalSemanticParserShadow, buildLocalParserSemanticWindow } from '@/lib/local-semantic-shadow';
import { eligibleLocalReviewEvent, localReviewAdvisor } from '@/lib/local-semantic-review';
import { mergeAiReviewEvent, sanitizeUniversalReviewEvent } from '@/lib/generic-review-entry';

const DEFAULT_PAGE_SIZE = 1_000;
const MAX_PAGE_SIZE = 2_000;
const MAX_REVIEW_CANDIDATES = 50;

interface AndroidNotificationImportDiagnostics {
  attemptedAt: number;
  captured: number;
  autoParsed: number;
  review: number;
  declined: number;
  ignored: number;
  unresolved: number;
  unresolvedTrustedBank: number;
  unresolvedVerifiedFinance: number;
  unresolvedFinancialCandidate: number;
  unresolvedParserMiss: number;
  unresolvedReviewRefusal: number;
  /** Source-free template-certification outcomes from the last native drain. */
  certificationAutomatic: number;
  semanticGeneralized: number;
  certificationReview: number;
  certificationNeverPost: number;
  certificationAdapterRequired: number;
  /** Counts by code-owned certification id only; never message-derived text. */
  certificationTemplates: Record<string, number>;
  /** Market/family buckets only; never merchant, amount, account or source text. */
  semanticGeneralizedFamilies: Record<string, number>;
  acknowledgementPlanned: number;
  acknowledged: number;
}

/** A capture path's settlement-proof result for one message (readProvenPosting). */
interface ProvenNote {
  posted: ParsedSms | null;
  note: Partial<InductionMessage>;
}

let latestAndroidNotificationImportDiagnostics: AndroidNotificationImportDiagnostics | null = null;

/** Source-free last-drain counters for tester diagnostics. */
export const getAndroidNotificationImportDiagnostics = (): AndroidNotificationImportDiagnostics | null =>
  latestAndroidNotificationImportDiagnostics
    ? { ...latestAndroidNotificationImportDiagnostics }
    : null;
// Cheap superset of currencies the worldwide reviewer can currently ground.
// It avoids running fourteen market packs over ordinary personal SMS, while
// false positives merely reach the review module and are refused there.
/**
 * Parsing is synchronous JavaScript, but phone speeds and message shapes vary
 * too much for one fixed row count. Yield when a slice consumes a frame-sized
 * time budget, with a row-count ceiling for fast clocks/devices. This keeps
 * the exact ordered result while avoiding 40+ timer turns per 1,000 simple
 * alerts on a fast phone.
 *
 * The budget was briefly 1ms with a 2-row ceiling. That made the timer turn,
 * not the parser, the dominant cost: ~50 yields per 100-row page at 40ms each
 * is two seconds of wall clock per page for a few milliseconds of parsing, and
 * a 20,000-message inbox became twenty minutes of sustained low-grade jank.
 * The contract test pins this band (4-12ms, 33-96 rows) and the scheduling
 * test counts the exact yields a 950-row page makes; stay inside both.
 */
const PARSE_TIME_BUDGET_MS = 4;
const MAX_PARSE_SLICE_SIZE = 64;
// A zero-delay timer yields the call stack but immediately competes for the
// next JS turn again. Real-phone profiling on CPH2653 showed mqt_v_js pinned
// at ~100% for roughly 50 seconds during parser migration. Foreground history
// is maintenance work: after each frame-sized slice, leave one frame for
// input/render work before the next. Background history keeps the fast path.
// This is a scheduling window, not a measured phone constant; confirm with
// EXPO_PUBLIC_WAFRA_CAPTURE_TRACE=1 page timings on the target device.
const FOREGROUND_PARSE_YIELD_MS = 16;
// Some Android providers insert one SMS twice. Collapse only byte-identical,
// same-sender, consecutive inbox rows delivered less than one second apart.
const EXACT_PROVIDER_DUPLICATE_MS = 1_000;
/** [newer] is the provider row right after [older] (newest-first order). */
const isExactProviderDuplicate = (newer: InboxSms, older: InboxSms): boolean =>
  newer.id === older.id + 1 &&
  newer.date >= older.date &&
  newer.date - older.date <= EXACT_PROVIDER_DUPLICATE_MS &&
  newer.address === older.address &&
  newer.body === older.body;
/**
 * A carrier can also deliver one SMS twice minutes apart — a retry after a
 * missed delivery report — and the provider stores both as ordinary rows with
 * unrelated ids, so the adjacent-row rule above never sees them. Byte-identical
 * text from one sender is NOT enough to call them one message on its own: two
 * genuine charges of the same amount at the same shop read identically too,
 * and so does a double tap or a merchant charging twice in the same minute.
 * They are folded only inside this window AND only when the body carries
 * something two real charges cannot share (hasCarrierDuplicateIdentity). A
 * plain hh:mm is deliberately not enough. Everything else is left as before.
 *
 * The fold only ever declines an incoming copy within one scan. It never
 * emits a retirement, so a row already in the ledger is never removed by it.
 */
const CARRIER_DUPLICATE_MS = 10 * 60_000;
/**
 * An explicit transaction date and time at SECOND precision. This is the rule
 * the Android notification re-post guard uses, and it must stay identical:
 * NotificationCaptureStore.TRANSACTION_DATETIME_RE (kotlin-regex.test.js
 * compares the two sources). Seconds are what separate a second delivery of
 * one alert from two real charges inside one minute.
 */
export const CARRIER_DUPLICATE_DATETIME_RE =
  new RegExp(String.raw`\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\s+\d{1,2}:\d{2}:\d{2}\b`);
/**
 * A running-balance FIGURE after a balance label. The balance moves with
 * every charge, so two real charges cannot share it. Only an amount-shaped
 * figure counts (currency code or two decimals), and never "balance
 * transfer", so an offer footer that is identical on every alert does not.
 */
const CARRIER_DUPLICATE_BALANCE_RE =
  /\b(?:(?:avl|avail(?:able)?|current|curr|ledger|closing|remaining)\.?\s*)?bal(?:ance)?\b(?!\s*transfer)[^0-9٠-٩\n]{0,20}?(?:(?:AED|Dhs?|SAR|SR|QAR|KWD|BHD|OMR|EGP|INR|PKR|PHP|USD|EUR|GBP|CAD|AUD|JPY|CNY|CHF|TRY|GHS|د\.إ|ر\.س|درهم|ريال)\s*[0-9٠-٩][0-9٠-٩,٬]*(?:[.٫][0-9٠-٩]{1,3})?|[0-9٠-٩][0-9٠-٩,٬]*[.٫][0-9٠-٩]{2}(?![0-9٠-٩])|[0-9٠-٩][0-9٠-٩,٬]*(?:[.٫][0-9٠-٩]{1,3})?\s*(?:AED|SAR|QAR|KWD|BHD|OMR|USD|EUR|GBP|د\.إ|ر\.س|درهم|ريال))|رصيد[^0-9٠-٩\n]{0,20}?(?:(?:AED|SAR|د\.إ|ر\.س|درهم|ريال)\s*[0-9٠-٩][0-9٠-٩,٬]*(?:[.٫][0-9٠-٩]{1,3})?|[0-9٠-٩][0-9٠-٩,٬]*[.٫][0-9٠-٩]{2}(?![0-9٠-٩])|[0-9٠-٩][0-9٠-٩,٬]*\s*(?:AED|SAR|د\.إ|ر\.س|درهم|ريال))/i;

/** Whether an identical copy of [body] can only be the same posting. */
export const hasCarrierDuplicateIdentity = (body: string): boolean =>
  CARRIER_DUPLICATE_DATETIME_RE.test(body) || CARRIER_DUPLICATE_BALANCE_RE.test(body);

/**
 * A UAE ADVERTISING SENDER. The UAE regulator requires promotional SMS to
 * carry an "AD-" sender prefix ("AD-ADCB", "AD-noon"), and a transactional
 * alert may not use one. In a real 30k-message UAE inbox none of 1,242 AD-
 * messages was a movement, yet 212 offers ("earn up to AED 500 cashback...")
 * reached Review. Such a message is ignored before parsing: no row, no
 * Review. Elsewhere "AD-" is an operator/circle code on ordinary alerts
 * (India's "AD-HDFCBK"), so the decision reads the SENDER, never the
 * person's country: the name after the prefix must itself be a UAE launch
 * bank or a UAE telco. Other advertisers keep their ordinary handling.
 */
const UAE_TELCO_SENDER = /^(?:e&(?:\s*money)?|etisalat|du|virgin\s*mobile(?:\s*uae)?)$/i;
/** The launch bank sender patterns, anchored: the WHOLE name must be the bank's. */
let uaeBankSenderNames: RegExp[] | null = null;
export const isUaeAdvertisingSender = (sender: string | undefined): boolean => {
  const raw = typeof sender === 'string' ? sender.trim() : '';
  const named = /^AD-(.+)$/i.exec(raw)?.[1]?.trim();
  if (!named) return false;
  // Exact, never a prefix: "AD-HSBCIN" is HSBC India and "AD-ENBDIN" an
  // Indian header, both real alerts; only "AD-HSBC", "AD-ENBD" are UAE.
  uaeBankSenderNames ??= (MARKETS.find((market) => market.id === 'AE')?.banks ?? [])
    .map((bank) => new RegExp(`^(?:${bank.re.source})$`, 'i'));
  return uaeBankSenderNames.some((name) => name.test(named)) || UAE_TELCO_SENDER.test(named);
};

/**
 * The facts the carrier fold decides on, one per delivered copy. The fold
 * never needs the text itself, so the iPhone drain can supply these after its
 * source has been cleared: `copyKey` is equal exactly for byte-identical
 * bodies from one sender, and null when the body carries nothing two real
 * charges could not share (hasCarrierDuplicateIdentity).
 */
export interface CarrierCopyFacts {
  /** The sender, or an opaque key that is equal exactly when senders are. */
  sender: string;
  copyKey: string | null;
  date: number;
  /** The running balance the body states; read only when a cluster needs it. */
  balance: () => number | undefined;
}

/**
 * Indexes of [rows] that are later carrier re-deliveries of an earlier row in
 * the same list: same sender, byte-identical identity-bearing body, within
 * CARRIER_DUPLICATE_MS of the copy that is kept. The EARLIEST copy of each
 * cluster is the one kept, whatever order the rows arrive in, because that is
 * the copy an earlier scan is most likely to have stored already; keeping the
 * later one would then import it beside the stored row.
 */
export const carrierRedeliveryIndexesOf = (rows: readonly CarrierCopyFacts[]): Set<number> => {
  const skipped = new Set<number>();
  const byKey = new Map<string, number[]>();
  rows.forEach((row, index) => {
    if (row.copyKey === null) return;
    const key = `${row.sender}\u0000${row.copyKey}`;
    const bucket = byKey.get(key);
    if (bucket) bucket.push(index);
    else byKey.set(key, [index]);
  });
  // Every stated balance per sender, in delivery order. An identical body
  // whose balance the SAME sender contradicted in between is a new movement
  // that returned the balance to the same figure (credit 375 -> 1,275.93,
  // debit 375 -> 900.93, credit 375 -> 1,275.93 again), never a re-delivery.
  let balances: Map<string, { date: number; index: number; balance: number }[]> | null = null;
  const balanceMovedBetween = (sender: string, from: number, fromIndex: number, to: number, toIndex: number,
    balance: number): boolean => {
    if (!balances) {
      balances = new Map();
      rows.forEach((row, index) => {
        const stated = row.balance();
        if (stated === undefined) return;
        const list = balances!.get(row.sender) ?? [];
        list.push({ date: row.date, index, balance: stated });
        balances!.set(row.sender, list);
      });
    }
    return (balances.get(sender) ?? []).some((entry) =>
      entry.balance !== balance &&
      (entry.date > from || (entry.date === from && entry.index > fromIndex)) &&
      (entry.date < to || (entry.date === to && entry.index < toIndex)));
  };
  for (const indexes of byKey.values()) {
    if (indexes.length < 2) continue;
    indexes.sort((a, b) => rows[a].date - rows[b].date || a - b);
    let kept = indexes[0];
    const balance = rows[kept].balance();
    for (const index of indexes.slice(1)) {
      if (rows[index].date - rows[kept].date <= CARRIER_DUPLICATE_MS &&
        !(balance !== undefined && balanceMovedBetween(rows[index].sender, rows[kept].date, kept,
          rows[index].date, index, balance))) skipped.add(index);
      else kept = index;
    }
  }
  return skipped;
};

/** carrierRedeliveryIndexesOf over raw provider/receiver rows. */
export const carrierRedeliveryIndexes = (
  rows: readonly { address: string; body: string; date: number }[],
): Set<number> => carrierRedeliveryIndexesOf(rows.map((row) => ({
  sender: row.address,
  copyKey: typeof row.body === 'string' && hasCarrierDuplicateIdentity(row.body) ? row.body : null,
  date: row.date,
  balance: () => statedBalanceInText(row.body),
})));

interface ParseYieldState {
  startedAt: number;
  parsed: number;
}

function yieldToUi(): Promise<void> {
  if (RNAppState?.currentState !== 'active') {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }
  return waitForForegroundHistoryIdle(FOREGROUND_PARSE_YIELD_MS);
}

/** Between two messages read behind the scenes (inbox-catch-up.ts). */
const CATCH_UP_REST_MS = 60;
/** How often work that waits for the phone looks whether it is free. */
const PHONE_IN_USE_CHECK_MS = 1_000;

/**
 * For work nobody waits for: it rests, and does not go on while a finger was
 * just on the screen, somebody types, or Wafra is not in front at all.
 */
export async function waitForFreePhone(): Promise<void> {
  // Nothing tells of an app state: there is no screen here to keep smooth.
  if (!RNAppState?.currentState) return yieldToUi();
  for (;;) {
    await waitForUntouchedScreen(CATCH_UP_REST_MS);
    const away = RNAppState.currentState !== 'active';
    if (!away && Keyboard?.isVisible?.() !== true) return;
    await new Promise<void>((resolve) => setTimeout(resolve, PHONE_IN_USE_CHECK_MS));
    // The first moments after the return belong to the screen.
    if (away && RNAppState.currentState === 'active') noteTouch();
  }
}

const createParseYieldState = (): ParseYieldState => ({ startedAt: Date.now(), parsed: 0 });

function parseYieldDue(state: ParseYieldState, hasMore: boolean): boolean {
  state.parsed += 1;
  if (!hasMore) return false;
  // With a headless execution lease there is no visible frame to render.
  // Reduce timer/bridge turns off-screen, but immediately restore the 4ms
  // interactive budget when the user returns. Parsing and order do not change.
  const background = RNAppState?.currentState === 'background';
  const withinCount = state.parsed < (background ? MAX_PARSE_SLICE_SIZE * 4 : MAX_PARSE_SLICE_SIZE);
  const withinTime = Date.now() - state.startedAt < (background ? PARSE_TIME_BUDGET_MS * 4 : PARSE_TIME_BUDGET_MS);
  return !withinCount || !withinTime;
}

function resetParseYieldState(state: ParseYieldState): void {
  state.startedAt = Date.now();
  state.parsed = 0;
}

export function isSmsScanningAvailable(): boolean {
  return Platform.OS === 'android' && SmsReader != null;
}

/** Android's explicit Notification access plus Wafra's local admission choice. */
export function hasBankNotificationAccess(): boolean {
  if (Platform.OS !== 'android' || !NotificationReader) return false;
  try {
    return isBankNotificationCaptureAvailable(NotificationReader.isAvailable?.() === true) &&
      NotificationReader.isEnabled?.() === true;
  } catch {
    return false;
  }
}

/** Android's system-level Notification access, independent of Wafra's local admission lease. */
export function hasBankNotificationSystemAccess(): boolean {
  if (Platform.OS !== 'android' || !NotificationReader) return false;
  try {
    return isBankNotificationCaptureAvailable(NotificationReader.isAvailable?.() === true) &&
      NotificationReader.hasSystemAccess?.() === true;
  } catch {
    return false;
  }
}

/** Open Android's Notification access screen. The user must approve this system permission. */
export async function openBankNotificationAccessSettings(options: {
  onAccepted?: () => Promise<boolean>;
  skipSettingsIfGranted?: boolean;
} = {}): Promise<boolean> {
  const reader = NotificationReader;
  if (Platform.OS !== 'android' || !reader ||
    !isBankNotificationCaptureAvailable(reader.isAvailable?.() === true)) return false;
  try {
    return await withAndroidCaptureConsent('bank-notifications', async () => {
      if (options.onAccepted && !await options.onAccepted()) return false;
      if (options.skipSettingsIfGranted && hasBankNotificationSystemAccess()) return true;
      return reader.openSettings?.() === true;
    });
  } catch {
    return false;
  }
}

/** Older binaries remain usable; only new modules emit this source-free hint. */
export function subscribeInboxChanges(listener: () => void): () => void {
  if (!isSmsScanningAvailable()) return () => {};
  const subscription = SmsReader?.addListener?.('onInboxChanged', listener);
  return () => subscription?.remove();
}

const SMS_HISTORY_DISCLOSURE_KEY = 'wafra.android.sms-history-disclosure.v1';
const SMS_HISTORY_DISCLOSURE_VERSION = '1';

/** OS permission alone is not evidence that this installation saw the disclosure. */
async function hasSmsSystemPermission(): Promise<boolean> {
  if (!isSmsScanningAvailable()) return false;
  return PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_SMS);
}

/** Effective app access requires both the OS grant and this disclosure version. */
export async function hasSmsPermission(): Promise<boolean> {
  if (!await hasSmsSystemPermission()) return false;
  try {
    return await SecureStore.getItemAsync(SMS_HISTORY_DISCLOSURE_KEY) === SMS_HISTORY_DISCLOSURE_VERSION;
  } catch {
    return false;
  }
}

/**
 * READ_SMS is enough for catch-up after Wafra opens; RECEIVE_SMS is what lets
 * Android deliver the real-time SMS_RECEIVED edge while Wafra is backgrounded.
 * Keep the two facts separate so diagnostics/UI cannot call catch-up access
 * "live capture ready" when the delivery permission is actually missing.
 */
export async function hasSmsDeliveryPermission(): Promise<boolean> {
  if (!isSmsScanningAvailable()) return false;
  return SmsReader?.hasLiveSmsConsent?.() === true &&
    PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECEIVE_SMS);
}

export async function requestSmsPermission(options: { onDisclosureDeclined?: () => void } = {}): Promise<boolean> {
  if (!isSmsScanningAvailable()) return false;
  if (await hasSmsPermission()) return true;
  // Foreground history and live delivery have separate consent.
  let accepted = false;
  const granted = await withAndroidCaptureConsent('sms-history', async () => {
    accepted = true;
    await SecureStore.setItemAsync(SMS_HISTORY_DISCLOSURE_KEY, SMS_HISTORY_DISCLOSURE_VERSION);
    // Upgrades/manual system grants still need the disclosure, but no redundant OS prompt.
    if (await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_SMS)) return true;
    const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_SMS);
    return result === PermissionsAndroid.RESULTS.GRANTED;
  });
  if (!accepted) options.onDisclosureDeclined?.();
  return granted;
}

/** Open Wafra's Android app-details page, including restricted-access controls. */
export async function openSmsPermissionSettings(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await withAndroidCaptureConsent('sms-history', async () => {
    await SecureStore.setItemAsync(SMS_HISTORY_DISCLOSURE_KEY, SMS_HISTORY_DISCLOSURE_VERSION);
    await Linking.openSettings();
    return true;
  });
}

/** Withdrawal never requires accepting a grant disclosure. This does not read SMS. */
export async function openSmsRevocationSettings(): Promise<void> {
  if (Platform.OS === 'android') await Linking.openSettings();
}

/** Stable native error boundary; never inspect or expose platform error text. */
export function isSmsInboxAccessError(error: unknown): boolean {
  return typeof error === 'object' && error !== null &&
    'code' in error && (
      (error as { code?: unknown }).code === 'ERR_SMS_INBOX_ACCESS' ||
      (error as { code?: unknown }).code === 'ERR_SMS_HISTORY_UNAVAILABLE'
    );
}

export async function requestSmsDeliveryPermission(
  translate: (key: 'instantSmsDisclosureTitle' | 'instantSmsDisclosureBody' | 'cancel' | 'enableAction') => string,
  stillEnabled: () => boolean = () => true,
): Promise<boolean> {
  if (!isSmsScanningAvailable() || !SmsReader?.setLiveSmsConsent) return false;
  if (!stillEnabled()) return false;
  if (await hasSmsDeliveryPermission()) return stillEnabled();
  // A previous OS grant may have been revoked. Clear stale consent before any fresh choice.
  if (SmsReader.hasLiveSmsConsent?.() && !SmsReader.setLiveSmsConsent(false)) return false;
  const accepted = await requestConsent({
    androidCapture: 'sms-live',
    question: translate('instantSmsDisclosureTitle'),
    body: translate('instantSmsDisclosureBody'),
    cancelLabel: translate('cancel'),
    confirmLabel: translate('enableAction'),
  });
  if (!accepted || !stillEnabled()) return false;
  const permission = PermissionsAndroid.PERMISSIONS.RECEIVE_SMS;
  const granted = await PermissionsAndroid.check(permission) ||
    (await PermissionsAndroid.request(permission)) === PermissionsAndroid.RESULTS.GRANTED;
  return granted && stillEnabled() && SmsReader.setLiveSmsConsent(true);
}

export type { CaptureChannel } from '@/lib/dedupe';

export type { ScannedSms, DeclinedSms, ImportPlan } from '@/lib/import-plan';
export { buildImportPlan } from '@/lib/import-plan';

interface InboxScanCursor {
  beforeDateMs: number;
  beforeId: number;
}

interface ScanInboxOptions {
  /** Resolve each end of a repayment against existing, unambiguous accounts. */
  repaymentAccounts?: readonly Account[];
  /** Read only existing settlement evidence, and only on a qualified repayment. */
  repaymentHistory?: readonly SavedRepayment[];
  /** Ready local formats advise Review only; parser-version repair always disables them. */
  privateFormatReview?: PrivateAlertFormatSessionOptions;
  /** Read the bank-app queue without requiring or advancing the SMS inbox. */
  notificationOnly?: boolean;
  /** Packages explicitly learned after the user confirmed a review candidate. */
  learnedNotificationPackages?: readonly string[];
  /** A closed-app wake: template induction reads an existing device key and never creates one. */
  headless?: boolean;
  /** Resume strictly before this lossless Android provider date/id pair. */
  cursor?: InboxScanCursor | null;
  /** Omit for the existing complete scan; history import uses one page. */
  maxInboxPages?: number;
  /**
   * Android provider rows per page. Ordinary capture stays at 1,000; the
   * resumable first-history owner may use a larger bounded page to reduce
   * expensive encrypted-ledger checkpoints without changing cursor safety.
   */
  pageSize?: number;
  /** Exact old source hashes currently retained by the authoritative ledger/tray. */
  legacyReviewSourceKeys?: readonly string[];
  /** Existing Review claims. The executor must flush and guard their generation before ACK. */
  knownReviewSourceKeys?: readonly string[];
  /**
   * Bound bank-app queue work for short headless Android wakes. Foreground
   * drains omit this and keep the existing "read every retained row" behavior.
   */
  maxNotificationRows?: number;
  /** How many more questions about money Review can take. Left out, every queued notice is read. */
  roomInReview?: number;
  /**
   * False only for reads of text messages alone: the event-driven SMS headless
   * wake, the first history, and what is read again behind the scenes. Ordinary
   * foreground scans keep draining both local sources exactly as before.
   */
  includeNotificationQueue?: boolean;
  /**
   * Parser-version history repair only. Skip rows that cannot possibly produce
   * a ledger result before invoking the expensive regional/worldwide grammar.
   * Routine live capture keeps its broader review behavior unchanged.
   */
  historyRepair?: boolean;
  /** Reads a text copied from another phone under the number the ledger knows it by (inbox-names.ts). */
  inboxNames?: InboxNames;
  /**
   * Only a page of the messages up to this time, the oldest (inbox-pages.ts),
   * and the bank-app notices that came no later than the page ends. The result
   * says where more follow (ScanResult.pageEnd).
   */
  oldestPageUntilMs?: number;
  /** Only the messages of exactly these times: their question waited for room in Review. */
  messageTimes?: readonly number[];
  /**
   * Messages read again behind the scenes (inbox-catch-up.ts). It rests longer,
   * and while the phone is in use. They are older than what the balance proofs
   * have seen: nothing is noted for a proof, nor added on the word of one that
   * is still to come.
   */
  readAgain?: boolean;
}

export interface ScanResult {
  parsed: ScannedSms[];
  /**
   * Sanitized global alerts that the launch parser refused but the worldwide
   * inspector can ground strongly enough for review. These never enter
   * `parsed`, so this scanner cannot auto-import them.
   */
  reviewCandidates: ReviewEntry[];
  /** Transient, source-attested identity migrations; never a persisted payload. */
  reviewSourceBindings?: ReviewSourceBinding[];
  /**
   * Body-free identities of non-posting alerts and proven provider duplicates.
   *
   * A non-posting message yields no ParsedSms and used to end here: the `if (p)`
   * below dropped it, and with it the only proof left anywhere that the alert
   * an older parser had booked as a real expense says the money never moved.
   * `raw` on the stored row cannot substitute — retention is recent, and the
   * user this was written for has 59 such rows and no bodies. So the timestamp
   * (and nothing else) is carried to buildImportPlan, which uses it to retire
   * the row. See DeclinedSms in import-plan.ts for the guards on that.
   */
  declined: DeclinedSms[];
  /**
   * Earlier rows this pass's balances settled: a "Checking" (or still
   * pending) row proven, or a "Checking" / balance-proven row contradicted (a
   * decline of the same money, or a balance continuing from before it).
   * Body-free; buildImportPlan confirms or removes the matching marked row.
   */
  proofOutcomes?: ProofOutcome[];
  /** Timestamp of the newest message seen, for incremental scans. */
  newestTs: number;
  /** Rows yielded specifically by Android's SMS inbox provider. */
  inboxScannedCount: number;
  /** The inbox provider reached a real end-of-history page. */
  inboxHistoryComplete: boolean;
  /** Cursor for the next bounded page, null only at the real history end. */
  nextCursor: InboxScanCursor | null;
  /** When the last message of the one page came that was asked for (oldestPageUntilMs), where more follow it. */
  pageEnd?: number | null;
  scannedCount: number;
  /** Strong launch-pack evidence observed while parsing this scan. */
  detectedLaunchMarket: 'AE' | 'SA' | null;
  /** Retire native notification rows only after ledger/review durability. */
  commit: (deferredReviewSourceKeys?: readonly string[]) => Promise<void>;
  /** The bounded collector omitted inbox reviews; do not advance their cursor. */
  deferredInboxReviews?: boolean;
  /** When the messages of those reviews came. */
  deferredInboxReviewTimes?: number[];
  /** Inbox outcomes omitted using current Review claims; revalidate before cursor completion. */
  skippedKnownInboxReviewSourceKeys?: readonly string[];
  /** Queue ACK requires a flush even when every candidate deduplicated. */
  requiresDurableCommit?: boolean;
  /**
   * Messages this scan read and set aside as promotions (bank-app offers,
   * cashback/discount texts with no completed-payment wording). Counted only:
   * the classification that skips them is unchanged. Absent on scans that
   * never ran (non-Android).
   */
  promotionsSkipped?: number;
}

/** One transaction a running scan has just parsed, as display facts only. */
interface ScanFoundPreview {
  merchant: string;
  category: import('@/lib/types').CategoryId;
  type: import('@/lib/types').TransactionType;
  /** Minor units of `currency`, exactly as parsed. */
  amountMinor: number;
  currency: string;
  /** What the logo rule reads (merchantLogoScope); present only when set. */
  isTransfer?: true;
  viaProcessor?: import('@/lib/types').PaymentProcessor;
  cardPurchase?: true;
}

/**
 * Optional third argument to scanInbox's onProgress. Additive: callers that
 * take (scanned, found) are unaffected. Nothing here carries message text,
 * senders or provider ids.
 */
export interface ScanProgressDetail {
  promotionsSkipped: number;
  /** Date of the oldest inbox message read so far; null before the first page. */
  oldestInboxDateMs: number | null;
  /** Up to three most recently parsed transactions, newest parse first. */
  recentFound: readonly ScanFoundPreview[];
}

const NOOP_SCAN_COMMIT = async () => {};

/**
 * How many messages the Android SMS inbox holds dated at or after
 * max(sinceMs, atOrAfterMs), from a read-only COUNT-style provider query that
 * reads no message bodies or senders. Null when unknown: another platform, an
 * older native build without the query, no permission, or a provider error.
 * Callers must then show an indeterminate indicator, never a guessed total.
 */
export async function countInboxMessages(sinceMs: number, atOrAfterMs = 0): Promise<number | null> {
  if (Platform.OS !== 'android' || typeof SmsReader?.getInboxCount !== 'function') return null;
  try {
    if (!await hasSmsPermission()) return null;
    const count = await SmsReader.getInboxCount(sinceMs, atOrAfterMs);
    return Number.isSafeInteger(count) && count >= 0 ? count : null;
  } catch {
    return null;
  }
}

/** Best-effort locale region. Routing treats it only as supporting evidence. */
function deviceRegionHint(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale ?? null;
  } catch {
    return null;
  }
}

const DATABASE_KEY_NAME = 'wafra.database.key.v1';
const REVIEW_IDENTITY_DOMAIN = 'wafra.alert-review-identity.v1';
const REVIEW_TEMPLATE_DOMAIN = 'wafra.alert-review-template.v1';

class ReviewIdentityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReviewIdentityError';
  }
}

type ExpoDigest = {
  CryptoDigestAlgorithm: { SHA256: unknown };
  digestStringAsync(algorithm: unknown, data: string): Promise<string>;
  digest?(algorithm: unknown, data: Uint8Array): Promise<ArrayBuffer>;
};

const sha256 = async (data: string): Promise<string> => {
  // The test harness intentionally stubs only Crypto's random-byte surface.
  // Cast at this private seam while production calls Expo SDK 55's documented
  // digest/digestStringAsync/CryptoDigestAlgorithm API directly.
  const digest = Crypto as unknown as ExpoDigest;
  // Android hashes BYTES. expo-modules-core (SDK 55) converts every String
  // argument on Android with env->NewStringUTF(utf8.c_str()), which stops at
  // the first NUL, and the review identity joins its fields with U+0000: on a
  // device every Android review hashed only its constant domain prefix, so all
  // reviews got ONE id and the tray refused all but the first (Android RC 396
  // F1). A typed array crosses the bridge intact, and SHA-256 of the UTF-8
  // bytes is exactly what digestStringAsync computes where strings survive, so
  // the identity is the documented one and iOS keeps its existing path.
  if (Platform.OS === 'android' && typeof digest.digest === 'function' && typeof TextEncoder === 'function') {
    const bytes = new Uint8Array(await digest.digest(digest.CryptoDigestAlgorithm.SHA256, new TextEncoder().encode(data)));
    let hex = '';
    for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
    return hex;
  }
  return digest.digestStringAsync(digest.CryptoDigestAlgorithm.SHA256, data);
};

/**
 * Stable, device-bound identity for one Android capture.
 *
 * The SQLCipher database key is already random, THIS_DEVICE_ONLY, and deleted
 * by the ledger's cryptographic erase. A domain-separated derivative keys this
 * local fingerprint, so a copied tombstone cannot be tested against guessed
 * bank messages offline. No second key or erase path is introduced.
 */
export async function reviewCaptureIdentity(
  source: string,
  sender: string,
  observedAt: number,
  channel: CaptureChannel,
  databaseKey: string,
  digestString: (data: string) => Promise<string> = sha256,
): Promise<{ id: string; sourceKey: string; templateKey: string } | null> {
  if (!/^[0-9a-f]{64}$/i.test(databaseKey)) return null;
  const material = [
    channel,
    String(observedAt),
    bodyPrint(sender.normalize('NFKC')),
    bodyPrint(source.normalize('NFKC')),
  ].join('\u0000');
  const identityKey = await digestString(`${REVIEW_IDENTITY_DOMAIN}\u0000${databaseKey}`);
  const digest = await digestString(`${identityKey}\u0000${material}`);
  const template = normalizeUnparsedLaunchTemplate(source);
  const templateIdentityKey = await digestString(`${REVIEW_TEMPLATE_DOMAIN}\u0000${databaseKey}`);
  const templateDigest = await digestString([
    templateIdentityKey,
    bodyPrint(sender.normalize('NFKC')),
    template,
  ].join('\u0000'));
  if (!/^[0-9a-f]{64}$/i.test(digest) || !/^[0-9a-f]{64}$/i.test(templateDigest)) return null;
  return {
    sourceKey: `arc1_${digest}`,
    id: `ari1_${digest}`,
    templateKey: `art1_${templateDigest}`,
  };
}

/**
 * Reuse only the two key derivations within ONE inbox scan. All source and
 * template fingerprints still run independently and remain byte-identical.
 * Nothing is cached at module scope, so a later scan/erase cannot reuse keys.
 * The cache admits exactly two constant inputs, never SMS bodies or senders.
 */
export function createReviewIdentitySession(databaseKey: string) {
  const permitted = new Set([
    `${REVIEW_IDENTITY_DOMAIN}\u0000${databaseKey}`,
    `${REVIEW_TEMPLATE_DOMAIN}\u0000${databaseKey}`,
  ]);
  const derivations = new Map<string, Promise<string>>();
  const digestString = (data: string): Promise<string> => {
    if (!permitted.has(data)) return sha256(data);
    const cached = derivations.get(data);
    if (cached) return cached;
    const pending = sha256(data);
    derivations.set(data, pending);
    // Do not poison a scan's retry after a transient native-crypto failure.
    void pending.catch(() => {
      if (derivations.get(data) === pending) derivations.delete(data);
    });
    return pending;
  };
  return (source: string, sender: string, observedAt: number, channel: CaptureChannel) =>
    reviewCaptureIdentity(source, sender, observedAt, channel, databaseKey, digestString);
}

type KeyedReviewIdentity = NonNullable<Awaited<ReturnType<typeof reviewCaptureIdentity>>>;
const ANDROID_PROVIDER_ID_RE = /^a(?:0|[1-9]\d{0,39})$/;

async function bindProviderReviewIdentity(
  legacy: KeyedReviewIdentity,
  sourceEventId?: string,
): Promise<KeyedReviewIdentity> {
  if (!sourceEventId || !ANDROID_PROVIDER_ID_RE.test(sourceEventId)) return legacy;
  const providerDigest = await sha256([
    REVIEW_IDENTITY_DOMAIN, 'provider', legacy.id, sourceEventId,
  ].join('\u0000'));
  if (!/^[0-9a-f]{64}$/i.test(providerDigest)) throw new ReviewIdentityError('Encrypted review identity is invalid');
  return {
    ...legacy,
    id: `ari1_${providerDigest}`,
    sourceKey: `android_message_review_source_${sourceEventId}`,
  };
}

type SourceFreeReviewCandidate =
  | Omit<ReviewAlert, 'id' | 'sourceKey' | 'templateKey'>
  | Omit<UniversalReviewAlert, 'id' | 'sourceKey'>;

interface SourceFreeReviewIdentity {
  id: string;
  sourceKey: string;
  templateKey?: string;
}

type SourceFreeRefusedAlertDecision =
  | { kind: 'declined'; reason: NonPostingReason }
  | { kind: 'review'; candidate: SourceFreeReviewCandidate }
  | { kind: 'ignored'; reason: 'promotion' | 'non-financial' | 'unrecognized' };

// An unresolved encrypted push row remains in the native queue on purpose so
// a future parser can recover it. Retrying the same parser miss on every tab
// foreground is different: it burns CPU without adding evidence. Keep only the
// opaque native id for this JS process, and clear the set whenever the parser
// context changes. A process restart or app/parser update naturally retries.
const unresolvedNotificationIdsThisSession = new Set<string>();
let unresolvedNotificationSessionKey = '';
// The same for a notice whose question found no room in Review: it waits in
// the queue, and is read again once Review has room for it.
const notificationIdsWithoutRoom = new Set<string>();
/** Of those, the most that one scan reads again. */
const WAITING_NOTICES_STEP = 24;

/** Discard legacy messaging notifications before parsing, for every SMS permission state. */
export const SMS_APP_PACKAGES: ReadonlySet<string> = new Set([
  'com.google.android.apps.messaging',
  'com.samsung.android.messaging',
  'com.android.mms',
  'com.android.messaging',
  'com.oneplus.mms',
  'com.microsoft.android.smsorganizer',
  'com.truecaller',
]);
export const CHAT_APP_PACKAGES: ReadonlySet<string> = new Set([
  'com.whatsapp',
  'com.whatsapp.w4b',
  'org.telegram.messenger',
  'org.thoughtcrime.securesms',
  'com.facebook.orca',
  'com.viber.voip',
  'jp.naver.line.android',
  'com.tencent.mm',
  'com.imo.android.imoim',
  'com.botim.im',
]);
export const MESSAGING_APP_PACKAGES: ReadonlySet<string> =
  new Set([...SMS_APP_PACKAGES, ...CHAT_APP_PACKAGES]);

const OFFER_PHRASE = /\b(?:get|earn|save|enjoy|redeem)\b.{0,100}\b(?:cashback|discount|offers?|off)\b/i;
/** "Purchase of AED 45.00 at NOON with Card 1234. Get AED 20 off your next order": what was paid is told before the offer. */
const MOVEMENT_TOLD = /\b(?:purchase|payment|transaction|txn|transfer|withdrawal|refund|deposit|pos|sent|received|bought|withdrawn|withdrew|transferred|refunded|deposited)\b/i;
const MONEY_TOLD = /(?:\b[A-Z]{3}|[$€£₹])\s?\d|\d[\d,]*\.\d{2}(?!\d)|\d\s?(?:[A-Z]{3}\b|[$€£₹])/;
const isPromotionalBankPush = (source: string): boolean => {
  const offer = OFFER_PHRASE.exec(source);
  return !!offer && !/\b(?:has been used|was used|spent|charged|debited|credited|paid|completed|posted)\b/i.test(source) &&
    !(MOVEMENT_TOLD.test(source.slice(0, offer.index)) && MONEY_TOLD.test(source.slice(0, offer.index)));
};

// A regional transaction parser can legitimately refuse a non-posting bank
// fact that still belongs in Review (balance/limit/statement/bill). Those
// bounded shapes keep the universal informational fallback. A bare amount plus
// status/reference prose has no additional market/role evidence and is the
// expensive repeated miss we leave encrypted for a future parser instead.
const KNOWN_BANK_UNIVERSAL_INFO_HINT =
  /\b(?:available|current|remaining)\s+(?:balance|limit)|\b(?:credit\s+limit|statement|minimum\s+(?:amount\s+)?due|total\s+(?:amount\s+)?due|amount\s+due|bill\s+due|payment\s+due)\b|رصيد|حد\s+ائتمان|كشف|مستحق/iu;

/**
 * A parsed notification from an unconfirmed Android package is strong enough
 * to show the user a bounded Review proposal, but never strong enough to write
 * money automatically. Reconstruct only structured parser facts; no raw source
 * text or sender survives this boundary.
 */
export function parsedFinancialCandidateReview(
  parsed: Omit<ParsedSms, 'raw'>,
  observedAt: number,
): SourceFreeReviewCandidate | null {
  const event = parsedTransactionReviewEvent(parsed) ?? parsedObligationReviewEvent(parsed);
  if (!event) return null;
  const prepared = prepareUniversalReviewAlert({
    id: 'capture_probe_id_0001',
    sourceKey: 'capture_probe_key_001',
    observedAt,
    channel: 'push',
    event,
  });
  if (!prepared) return null;
  const { id: _id, sourceKey: _sourceKey, ...candidate } = prepared;
  return candidate;
}

/**
 * Preserve grounded money from a trusted/verified bank notification even when
 * neither parser can prove enough semantics for automatic posting.
 *
 * Unknown direction/status/family are valid Universal Review states: the UI
 * asks the user instead of silently inventing a transaction. This is the safe
 * terminal path for terse OEM/bank-app push formats such as a bare amount plus
 * reference text. Previously those rows stayed encrypted in the native queue
 * forever and diagnostics reported unresolvedParserMiss=1.
 */
function universalEventReviewCandidate(
  event: UniversalBankEvent,
  observedAt: number,
  channel: CaptureChannel = 'push',
): SourceFreeReviewCandidate | null {
  const prepared = prepareUniversalReviewAlert({
    id: 'capture_probe_id_0001',
    sourceKey: 'capture_probe_key_001',
    observedAt,
    channel,
    event,
  });
  if (!prepared) return null;
  const { id: _id, sourceKey: _sourceKey, ...candidate } = prepared;
  return candidate;
}

const AUTOMATIC_UNIVERSAL_FAMILIES = new Set<UniversalBankEvent['family']>([
  'purchase', 'refund', 'cash-withdrawal', 'fee', 'utility', 'recurring-payment', 'transfer',
]);

const sameWords = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
/** No name at all, or one that may be cut out of the place where a notice's heading ends and its text begins. */
const isNamedAtTheSeam = (merchant: string, title: string, text: string): boolean => {
  const at = text.trim().toLowerCase().indexOf(merchant.toLowerCase());
  return STRUCTURAL_TITLES.has(merchant) || sameWords(merchant, title) || (at >= 0 && at <= 2) ||
    title.toLowerCase().endsWith(merchant.toLowerCase().split(/\s/u)[0]);
};
const SUM_FOLLOWS = /^(?::|\s+(?:\p{Sc}|\p{L}{1,3}\.?)?\s?\p{Nd})/u;
/** Titles that leave open who was paid. "Bank fee", "ATM withdrawal" say it all. */
const NAMES_NOBODY = new Set(['Account debit', 'Payment', 'Refund', 'Incoming transfer', 'Outgoing transfer']);
/**
 * The same money read twice, with its heading and without. A text that is whole by itself names its shop best. Where it
 * knows none, the heading's name stays: "Starbucks" over "£4.35", "You paid foodpanda" over "Rs. 1,495.00 from your card".
 * A transfer stays one, unless the text says it is a salary.
 */
const betterNamed = (titled: ParsedSms, alone: ParsedSms, title: string, text: string): ParsedSms => {
  const same = titled.kind === 'transaction' && alone.kind === 'transaction' && alone.type === titled.type &&
    alone.amountFils === titled.amountFils && alone.currency === titled.currency &&
    (alone.merchant === 'Salary' || alone.transferHint === titled.transferHint);
  if (!same || (STRUCTURAL_TITLES.has(titled.merchant) && !NAMES_NOBODY.has(titled.merchant))) return titled;
  // "Tesco" over "£24.99 on Barclays ••1234", "REWE" over "-24,99 € Lebensmittel": read together, the whole heading is the
  // shop, and what the text names is the bank, the town or the pot. "تمت عملية الدفع" ("the payment is done") is none.
  if (sameWords(titled.merchant, title) && !tellsOfPayment(title)) return titled;
  const told = { ...alone, date: titled.date ?? alone.date, card: titled.card ?? alone.card };
  if (!STRUCTURAL_TITLES.has(alone.merchant)) {
    // "BRITISH GAS took £96.00", "CFE por $743.00": the small words behind the name are the sentence's.
    const rest = alone.merchant.startsWith(titled.merchant) ? alone.merchant.slice(titled.merchant.length) : '';
    return /^(?:\s+\p{Ll}[\p{Ll}\p{M}]*)+$/u.test(rest) ? titled : told;
  }
  if (STRUCTURAL_TITLES.has(titled.merchant) ||
    // …and "提醒" out of "入账提醒" is no name but "reminder".
    (title.toLowerCase().includes(titled.merchant.toLowerCase()) && readNoticeTitle(titled.merchant) !== '') ||
    // "Нафтогаз: 1 284,37 грн", "PLN Prabayar Rp100.000 untuk …": a shop with its amount.
    (text.trimStart().startsWith(titled.merchant) && SUM_FOLLOWS.test(text.trimStart().slice(titled.merchant.length)))) return titled;
  // "Πληρωμή ΔΕΗ" over "Η πληρωμή 87,43 € …": the name ends where the heading ends.
  const kept = /(?<!\S)\p{Lu}[\p{Lu}\p{M}\d&.-]+$/u.exec(title)?.[0];
  return kept && title !== title.toUpperCase() && titled.merchant.startsWith(`${kept} `) ? { ...titled, merchant: kept } : told;
};

/**
 * Convert one source-grounded worldwide event into the same structured row the
 * legacy launch parser emits. This is intentionally stricter than Review:
 * unknown direction/status, ambiguous money and statement/bill facts remain
 * review-only. Transfer rows are allowed only after template certification and
 * retain transferHint so uncertain ownership is excluded from exact totals.
 * Currency comes from ISO metadata, never a country default.
 */
function parsedUniversalPosting(
  event: UniversalBankEvent,
  /** What was read, and the whole alert the row keeps. */
  told: string,
  source: string,
  overrides: Record<string, import('@/lib/types').CategoryId>,
  market?: string | null,
): ParsedSms | null {
  if (event.decision !== 'review' || event.status !== 'posted' ||
      (event.direction !== 'debit' && event.direction !== 'credit') ||
      !AUTOMATIC_UNIVERSAL_FAMILIES.has(event.family) ||
      event.amount.evidence !== 'explicit' || !event.amount.value) return null;

  if ((event.family === 'refund' && event.direction !== 'credit') ||
      (event.family !== 'refund' && event.family !== 'transfer' && event.direction !== 'debit')) return null;

  const spec = ledgerMoneySpec(event.amount.value.currency);
  if (!spec || spec.exponent !== event.amount.value.exponent ||
      !/^[1-9]\d{0,39}$/.test(event.amount.value.minorUnits)) return null;
  let minor: bigint;
  try { minor = BigInt(event.amount.value.minorUnits); } catch { return null; }
  if (minor <= 0n || minor > BigInt(Number.MAX_SAFE_INTEGER)) return null;

  const type = event.direction === 'credit' ? 'income' : 'expense';
  const suggestion = event.family === 'transfer'
    ? { category: 'other' as import('@/lib/types').CategoryId, merchant: '', needsReview: false }
    : suggestUniversalCategory(event, {
        type,
        overrides,
        market: market ?? undefined,
      });
  const explicitMerchant = event.merchant.evidence === 'explicit'
    ? event.merchant.value?.trim() ?? ''
    : '';
  const fallbackTitle = event.family === 'refund' ? 'Refund'
    : event.family === 'cash-withdrawal' ? 'ATM withdrawal'
      : event.family === 'fee' ? 'Bank fee'
        : event.family === 'utility' ? 'Utility payment'
          : event.family === 'recurring-payment' ? 'Recurring payment'
            : event.family === 'transfer'
              ? event.direction === 'credit' ? 'Incoming transfer' : 'Outgoing transfer'
            : 'Card purchase';
  // Transfer ownership is a separate reconciliation question. Preserve a
  // structural title so the ledger keeps this row in the unresolved-transfer
  // bucket until it can prove own vs external; a recipient name must not turn a
  // transfer into ordinary spending merely because merchant extraction found it.
  // A LatAm card-bill payment or own-account move keeps its own-product title.
  const merchant = event.family === 'transfer'
    ? latamOwnTransferTitle(told) ?? fallbackTitle
    : suggestion.merchant || explicitMerchant || fallbackTitle;
  const instrument = event.instrument.evidence === 'explicit' ? event.instrument.value : null;
  const card = instrument?.last4
    ? {
        last4: instrument.last4,
        kind: instrument.kind === 'account' ? 'account' as const : 'unknown' as const,
      }
    : null;
  return {
    kind: 'transaction',
    type,
    amountFils: Number(minor),
    currency: spec.currency,
    merchant,
    date: event.transactionDate.evidence === 'explicit' ? event.transactionDate.value : null,
    dueDay: null,
    minDueFils: null,
    card,
    reference: null,
    transferHint: event.family === 'transfer',
    snapshotFils: null,
    snapshotKind: null,
    categoryGuess: suggestion.category,
    categoryDeliberate: !suggestion.needsReview,
    // Yape's receipt check never reaches the stored excerpt.
    raw: latamPolicySource(told) === told ? latamPolicySource(source) : latamPolicySource(told),
  };
}

/**
 * One source-free refusal policy shared by Android inbox capture and iOS local
 * capture. Source and sender are consumed only while inspecting; neither can
 * appear in the returned decision.
 */
function inspectSourceFreeRefusedAlertCore(input: {
  source: string;
  sender: string;
  observedAt: number;
  channel: CaptureChannel;
  session: Pick<LaunchAlertSession, 'inspect'>;
  existingInspection?: UniversalAlertReview | null;
  /** Known launch-bank package identity makes worldwide fallback unnecessary. */
  skipUniversalFallback?: boolean;
  /** Internal collector context: the primary debit is already accepted. Never authorizes it. */
  acceptedExpense?: ParsedSms;
  /** The parser read this alert as income that is added unless Review has a question about it. */
  readAsIncome?: boolean;
}, reportsPayment: boolean): SourceFreeRefusedAlertDecision {
  const reviewEvent = (text: string, market?: string | null) =>
    inspectGenericBankEventForReview(text, input.sender, market, undefined, input.readAsIncome, input.observedAt);
  // A footer made of link WORDS only ("If not you, tap here to block your card") names no address, so it cannot be a
  // phishing link; the debit above it must reach Review, never be dropped. It is blanked for this inspection only:
  // posting still refuses the original text, and a footer that names a real URL stays refused.
  const source = blankWordLinkPrompts(input.source);
  // BNPL provider restatement (see bnpl-providers.ts): the bank's
  // card alert is the transaction, so this source never earns a Review card.
  if (isBnplProviderSource(input.sender)) return { kind: 'ignored', reason: 'non-financial' };
  const alone = paymentToldAlone(input.source, input.sender);
  if (alone) {
    const asked = inspectSourceFreeRefusedAlertCore({ ...input, source: alone }, reportsPayment);
    if (asked.kind === 'review') return asked;
  }
  // An explicit non-credit/future balance claim must not acquire actionable
  // money through an unparsed-template fallback. This is no ledger deletion.
  if (isUnpostedCardBalanceClaim(source)) return { kind: 'ignored', reason: 'non-financial' };
  const reason = nonPostingReason(source);
  // A refused payment and a security code are remembered as such: the row an older version made of one is taken back.
  if (isOffer(source) || isToldElsewhere(source, input.sender, input.observedAt)) {
    return reason ? { kind: 'declined', reason } : { kind: 'ignored', reason: 'non-financial' };
  }
  // A debit whose own decline, failure, cancellation or reversal is a separate sentence did not stand. As for "… was
  // declined" in one sentence there is nothing to review; another refusal reason keeps its own outcome.
  if ((reason === null || reason === 'pending-processing' || reason === 'declined') && hasOwnMovementStatusSentence(input.source)) {
    return { kind: 'declined', reason: 'declined' };
  }
  if ((reason === null || reason === 'pending-processing' || reason === 'declined') &&
    completedDebitBesideCredit(input.source, { sender: input.sender }) && !/https?:\/\/|www\./iu.test(input.source)) {
    const accepted = input.acceptedExpense?.kind === 'transaction' && input.acceptedExpense.type === 'expense';
    const pair = completedDebitBesideCredit(input.source, { sender: input.sender })!;
    const note = inspectSupplementaryReversal(input.source, input.sender);
    let event = accepted ? note : note ? reviewEvent(pair.debit) : null;
    if (!accepted && event) event = { ...event, decision: 'review', status: 'informational', direction: 'debit',
      issues: [...new Set([...event.issues, 'unsettled-credit-not-posting'])] };
    const review = event ? prepareUniversalReviewAlert({ id: 'capture_probe_id_0001', sourceKey: 'capture_probe_key_001',
      observedAt: input.observedAt, channel: input.channel, event }) : null;
    if (review) {
      const { id: _id, sourceKey: _sourceKey, ...candidate } = review;
      return { kind: 'review', candidate };
    }
  }
  // #238 (oracle D1): a purchase beside a refund note of another figure, which the pair proof above cannot read, reaches
  // Review as that purchase (its figure and direction) instead of an amount-free credit or nothing. Retention, not
  // authority: like the unaccepted pair above it is informational, so it is never posted, never income and never booked by
  // one tap. UAE/Saudi: the regional parser's facts for the debit sentence; elsewhere the generic reading of it.
  if (reason === null && !/https?:\/\/|www\./iu.test(input.source) && !hasPersonalMessagePrefix(input.source, input.sender)) {
    const besideNoteMarket = detectLaunchMarketFromAlert(source, input.sender);
    let debit: UniversalBankEvent | null = null;
    if (besideNoteMarket) {
      const parsed = withMarketPackForParsing(besideNoteMarket, () =>
        debitBesideRefusedCreditNote(input.source, { sender: input.sender, observedAt: input.observedAt }));
      debit = parsed ? parsedTransactionReviewEvent(parsed) : null;
    } else {
      const read = (clause: string) => reviewEvent(clause);
      const postedDebit = (event: UniversalBankEvent | null) => event?.direction === 'debit' && event.status === 'posted' &&
        event.amount.evidence === 'explicit' ? event : null;
      const letters = (text: string) => text.replace(/[^\p{L}]/gu, '');
      const pair = splitDebitBesideCredit(input.source, clause => !!postedDebit(read(clause)));
      const event = pair ? postedDebit(read(pair.debit)) : null;
      const note = pair ? read(pair.credit) : null;
      // Every other part is the note, about other money: no dropped status sentence, no recap of this purchase.
      if (pair && event && note?.amount.evidence === 'explicit' && note.amount.value?.minorUnits !== event.amount.value?.minorUnits &&
        letters(input.source.replace(pair.debit, ' ')) === letters(pair.credit) &&
        !/\b(?:this|the|your)\s+(?:transaction|purchase|payment)\b/iu.test(pair.credit)) debit = event;
    }
    const review = debit?.direction === 'debit' && debit.amount.evidence === 'explicit' ? prepareUniversalReviewAlert({
      id: 'capture_probe_id_0001', sourceKey: 'capture_probe_key_001', observedAt: input.observedAt, channel: input.channel,
      event: { ...debit, decision: 'review', status: 'informational',
        issues: [...new Set([...debit.issues, 'unsettled-credit-not-posting'])] } }) : null;
    if (review) {
      const { id: _id, sourceKey: _sourceKey, ...candidate } = review;
      return { kind: 'review', candidate };
    }
  }
  // An unsettled credit is financial evidence, not confirmation authority.
  // Prefer its typed informational Review before the legacy refusal/template path.
  if (canReviewCreditRefusal(source, reason) && hasBankAlertMoneyHint(source) &&
    !(input.channel === 'push' && isPromotionalBankPush(source))) {
    const event = reviewEvent(input.source);
    const heldMoney = event?.issues.includes('unsettled-credit-not-posting') || hasOnlyUnsettledCredit(input.source) ||
      hasUnsettledCreditToken(input.source) || mentionsCredit(input.source);
    const review = heldMoney && event?.decision === 'review' && event.status === 'informational' ? prepareUniversalReviewAlert({
      id: 'capture_probe_id_0001', sourceKey: 'capture_probe_key_001',
      observedAt: input.observedAt, channel: input.channel, event,
    }) : null;
    if (review) {
      const { id: _id, sourceKey: _sourceKey, ...candidate } = review;
      return { kind: 'review', candidate };
    }
  }
  if (reason) return { kind: 'declined', reason };
  // A generic amount detector can read "Get AED 50 cashback on your next
  // purchase" as a posted purchase. The launch parser already refused it;
  // never turn a bank-app offer into an actionable spending review.
  if (input.channel === 'push' && isPromotionalBankPush(source)) {
    return { kind: 'ignored', reason: 'promotion' };
  }
  if (!reportsPayment && !hasBankAlertMoneyHint(source) &&
    !hasGenericBankAlertContext(source, input.sender)) {
    return { kind: 'ignored', reason: 'non-financial' };
  }

  // A launch-bank purchase in a currency the offline table cannot price
  // (NGN, ISK, UZS ...) waits in Review in its own currency until a dated
  // rate converts it at promotion. It is never dropped, even when the
  // worldwide fallback below is skipped or cannot read the template.
  const launchMarket = detectLaunchMarketFromAlert(source, input.sender);
  const awaitingRate = launchMarket
    ? withMarketPackForParsing(launchMarket, () => parseForeignAwaitingRate(source, undefined, {
        sender: input.sender, observedAt: input.observedAt,
      }))
    : null;
  if (awaitingRate) {
    const { raw: _raw, ...facts } = awaitingRate;
    const candidate = parsedFinancialCandidateReview(facts, input.observedAt);
    if (candidate) return { kind: 'review', candidate: { ...candidate, channel: input.channel } };
  }

  // A UAE/Saudi credit held for a phone, e-mail or generic sender, or a blank
  // sender without an own tail, waits in Review with its amount filled in.
  // Scam wording is still refused. It is never dropped: a genuine incoming
  // transfer read from iPhone History has no sender at all.
  if (launchMarket && isUnaccountableLaunchSender(input.sender)) {
    const credit = withMarketPackForParsing(launchMarket, () => parseSms(source, undefined, {
      sender: input.sender, observedAt: input.observedAt,
    }));
    if (credit && isHeldLaunchMovement(source, input.sender, credit)) {
      const { raw: _raw, ...facts } = credit;
      const candidate = parsedFinancialCandidateReview(facts, input.observedAt);
      if (candidate) return { kind: 'review', candidate: { ...candidate, channel: input.channel } };
    }
  }

  // Prefer typed settlement Review over a generic purchase/income draft. No
  // amount, direction or card identity is invented; missing fields stay open.
  if (isSafeCardRepaymentReviewSource(source) ||
    (isCompletedCardBalanceReceipt(source) && !isNotAutoPostableMoney(source))) {
    const event = reviewEvent(source);
    const review = event?.family === 'card-payment' && (event.status === 'posted' || event.status === 'unknown') ? prepareUniversalReviewAlert({
      id: 'capture_probe_id_0001', sourceKey: 'capture_probe_key_001',
      observedAt: input.observedAt, channel: input.channel, event,
    }) : null;
    if (review) {
      const { id: _id, sourceKey: _sourceKey, ...candidate } = review;
      return { kind: 'review', candidate };
    }
  }
  const inspection = input.existingInspection ?? input.session.inspect(source, input.sender);
  const prepared = inspection
    ? prepareReviewAlert({
        id: 'capture_probe_id_0001',
        sourceKey: 'capture_probe_key_001',
        observedAt: input.observedAt,
        channel: input.channel,
        inspection,
      })
    : null;
  // A globally routed or ambiguous result has already been judged by the
  // global inspector. The launch fallback is only for alerts with no route.
  const launchReview = inspection === null
    ? inspectUnparsedLaunchAlert(source, input.sender)
    : null;
  const reviewPrepared = prepared ?? (launchReview?.outcome === 'review'
    ? prepareLaunchReviewAlert({
        id: 'capture_probe_id_0001',
        sourceKey: 'capture_probe_key_001',
        observedAt: input.observedAt,
        channel: input.channel,
        review: launchReview.review,
      })
    : null);
  if (!reviewPrepared) {
    // A curated UAE/Saudi Android package already established the market. If
    // the mature regional parser and its launch-review fallback both refused
    // the alert, running the eight-language generic parser cannot improve
    // issuer routing and can be very expensive on rich OEM notification text.
    // Leave the encrypted row unresolved for a future parser instead.
    if (input.skipUniversalFallback) return { kind: 'ignored', reason: 'unrecognized' };
    // A Gulf-neighbour route reads its own currency spellings for the amount.
    const event = reviewEvent(source,
      inspection?.route.decision === 'single' ? inspection.route.market : null);
    // The only place the text and the generic reading meet: keep a value-free
    // shape (never the text) so confirming the reading unchanged can share it.
    const share = event ? buildCandidateShareShape(source, input.sender, event) : null;
    const universal = event ? prepareUniversalReviewAlert({
      id: 'capture_probe_id_0001',
      sourceKey: 'capture_probe_key_001',
      observedAt: input.observedAt,
      channel: input.channel,
      event,
      ...(share ?? {}),
    }) : null;
    if (!universal) return { kind: 'ignored', reason: 'unrecognized' };
    const { id: _id, sourceKey: _sourceKey, ...candidate } = universal;
    return { kind: 'review', candidate };
  }
  const {
    id: _id,
    sourceKey: _sourceKey,
    templateKey: _templateKey,
    ...candidate
  } = reviewPrepared;
  return { kind: 'review', candidate };
}

/** Last-line authority guard also covers registered templates and enrichment. */
function guardIncomingReview(source: string, decision: SourceFreeRefusedAlertDecision, hold: boolean): SourceFreeRefusedAlertDecision {
  if (decision.kind !== 'review' || !hold) return decision;
  const candidate = decision.candidate;
  if (candidate.kind === 'universal') {
    if (candidate.event.direction !== 'credit' && !(candidate.event.direction === 'unknown' && mentionsCredit(source))) return decision;
    return { kind: 'review', candidate: { ...candidate, event: informationalCreditReview(source, candidate.event) } };
  }
  if (candidate.direction !== 'credit') return decision;
  const amount = { value: candidate.amount, evidence: 'explicit' as const, spans: [], alternatives: [], issues: [] };
  const event: UniversalBankEvent = { version: 1, decision: 'review', family: candidate.family,
    status: 'informational', direction: 'credit', amount,
    statementTotal: missingUniversalField(), minimumDue: missingUniversalField(), balance: missingUniversalField(),
    creditLimit: missingUniversalField(), merchant: missingUniversalField(), transactionDate: missingUniversalField(),
    dueDate: missingUniversalField(), statementDate: missingUniversalField(), instrument: candidate.instrument
      ? { value: candidate.instrument, evidence: 'explicit', spans: [], alternatives: [], issues: [] } : missingUniversalField(),
    observations: [{ role: 'transaction', field: amount }], issues: ['unsettled-credit-not-posting'] };
  const prepared = prepareUniversalReviewAlert({ id: 'capture_probe_id_0001', sourceKey: 'capture_probe_key_001',
    observedAt: candidate.observedAt, channel: candidate.channel, event });
  if (!prepared) return { kind: 'ignored', reason: 'unrecognized' };
  const { id: _id, sourceKey: _sourceKey, ...free } = prepared;
  return { kind: 'review', candidate: free };
}

export function inspectSourceFreeRefusedAlert(
  input: Parameters<typeof inspectSourceFreeRefusedAlertCore>[0],
): SourceFreeRefusedAlertDecision {
  const hold = hasUnsettledCreditToken(input.source) || hasOnlyUnsettledCredit(input.source);
  const launchMarket = detectLaunchMarketFromAlert(input.source, input.sender);
  // UAE and Saudi alerts keep the refusals of their own grammar.
  const settled = input.skipUniversalFallback || launchMarket ? null : settledPaymentForReview(input.source, input.sender);
  const decision = guardIncomingReview(input.source,
    inspectSourceFreeRefusedAlertCore(settled === null ? input : { ...input, source: settled }, settled !== null), hold);
  // "عملية شراء ملغاة بقيمة 50.00 درهم …": no reader can draft it, but the bank has said what became of it. That is remembered.
  const outcome = launchMarket && decision.kind === 'ignored' && decision.reason !== 'promotion' ? launchOutcomeStated(input.source, launchMarket) : null;
  return outcome ? { kind: 'declined', reason: outcome === 'waiting' ? 'pending-processing' : 'declined' } : decision;
}

/** Attach an opaque identity only after review admission has removed source. */
export function identifySourceFreeReviewAlert(
  candidate: SourceFreeReviewCandidate,
  identity: SourceFreeReviewIdentity,
): ReviewEntry | null {
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(identity.id) ||
    !/^[A-Za-z0-9_-]{16,128}$/.test(identity.sourceKey) ||
    (identity.templateKey !== undefined &&
      !/^[A-Za-z0-9_-]{16,128}$/.test(identity.templateKey))) {
    return null;
  }
  if ('kind' in candidate && candidate.kind === 'universal') {
    return { ...candidate, id: identity.id, sourceKey: identity.sourceKey };
  }
  return { ...candidate, ...identity };
}

export const shouldReviewParsedIncome = (parsedAlert: ParsedSms): boolean =>
  parsedAlert.type === 'income' && !parsedAlert.transferHint &&
  parsedAlert.categoryGuess === 'other' && !parsedAlert.categoryDeliberate;

type AndroidRepayment = {
  row: ParsedSms & { repaymentFundingId?: string; repaymentFundingTs?: number };
  review: boolean;
  cardId?: string;
};
type SavedRepayment = Pick<Transaction, 'source' | 'accountId' | 'cardPaymentSide' | 'captureInstrument' |
  'cashOutAccountId' | 'amountFils' | 'date' | 'ts' | 'smsKey' | 'userEdited' | 'captureSource'>;
const REPAYMENT_MIDNIGHT_WINDOW_MS = 2 * 60 * 60_000;

/**
 * A bank app can re-post with a new clock after Android's native suppression
 * period. Hold uncertain copies beyond the planner's pairing windows, even
 * when the alert arrived shortly before midnight and the copy after it.
 */
function androidRepaymentReplay(history: readonly SavedRepayment[], scanned: readonly ScannedSms[]) {
  let saved: SavedRepayment[] | undefined;
  let provisional: SavedRepayment[] | undefined;
  let providerKeys: Set<string> | undefined;
  let read = 0;
  const earlier: ScannedSms[] = [];
  return (payment: AndroidRepayment, at: number, channel: CaptureChannel, sourceEventId?: string) => {
    const { row, cardId } = payment;
    const day = row.date ?? toISODate(new Date(at));
    const recent = (date?: string | null, ts?: number) => date === day ||
      (!!date && ts !== undefined && Math.abs(at - ts) <= REPAYMENT_MIDNIGHT_WINDOW_MS && sameOrAdjacentDate(date, day));
    const outsideWindow = (side?: Transaction['cardPaymentSide'], ts?: number) =>
      ts === undefined || Math.abs(at - ts) > (side === row.cardPaymentSide ? SAME_EVENT_MS : CARD_PAYMENT_PAIR_MS);
    saved ??= history.filter(item => item.source === 'sms' && item.cardPaymentSide);
    let candidates = saved;
    if (channel !== 'push') {
      // Android notifications have a provisional s{time}-{amount} key.
      // Two different retained SMS identities are independent occurrences.
      provisional ??= saved.filter(item => !item.captureSource && /^s\d+-\d+$/.test(item.smsKey ?? ''));
      if (!provisional.length) return false;
      if (sourceEventId) {
        providerKeys ??= new Set(saved.flatMap(item => item.smsKey?.startsWith('h') ? [item.smsKey] : []));
        if (providerKeys.has(canonicalCaptureSourceKey(`h${sourceEventId}`, at))) return false;
      }
      candidates = provisional;
    }
    for (const prior of candidates) {
      if (prior.accountId !== cardId && !(prior.userEdited &&
          prior.captureInstrument?.last4 === row.card?.last4)) continue;
      // The original Android capture key survives an amount or date edit.
      const original = prior.userEdited ? /^s(\d{10,13})-(\d+)$/.exec(prior.smsKey ?? '') : null;
      if (prior.amountFils !== row.amountFils && Number(original?.[2]) !== row.amountFils) continue;
      if (!recent(prior.date, prior.ts) &&
          (!original || !recent(toISODate(new Date(Number(original[1]))), Number(original[1])))) continue;
      if (prior.userEdited) return true;
      if (prior.cashOutAccountId && row.repaymentFundingId && prior.cashOutAccountId !== row.repaymentFundingId) continue;
      if (outsideWindow(prior.cardPaymentSide, prior.ts)) return true;
    }
    if (channel !== 'push') return false;
    // SMS is read first. Check both those rows and earlier notifications in
    // the current page before any of them has a persistent transaction ID.
    for (; read < scanned.length; read++) {
      if (scanned[read].kind === 'cardPayment') earlier.push(scanned[read]);
    }
    return earlier.some(prior => prior.amountFils === row.amountFils && recent(prior.date, prior.smsTs) &&
      prior.card?.last4 === row.card?.last4 &&
      (!prior.bankHint || bankIdentityForName(prior.bankHint) === bankIdentityForName(row.bankHint)) &&
      (!prior.repaymentFundingId || !row.repaymentFundingId || prior.repaymentFundingId === row.repaymentFundingId) &&
      outsideWindow(prior.cardPaymentSide, prior.smsTs));
  };
}

/**
 * Keep the native package or SMS sender as independent evidence. A bank name
 * in notification copy cannot promote a finance app, change banks, or turn
 * the bank funding a payment into the issuer of the receiving card.
 */
function androidRepayment(
  parsed: ParsedSms | null, text: string, sender: string, at: number,
  accounts: readonly Account[] | undefined, push?: { title: string; trusted: boolean },
): AndroidRepayment | null {
  // A card bill that carries the check marker is an ordinary row: it settles no statement and can be undone.
  const bankTransfer = parsed?.kind === 'transaction' && parsed.transferHint && !parsed.bestEffort && parsed.type === 'expense' &&
    (parsed.merchant === 'Card payment' || parsed.cardPaymentSide === 'debit');
  if (!parsed || (!bankTransfer && parsed.kind !== 'cardPayment')) return null;
  // A provider-backed receipt is resolved here only for checking a prior
  // notification. Preserve ordinary SMS admission and its provider identity.
  if (!push && (!accounts || parsed.bestEffort || (!bankTransfer && !parsed.cardPaymentSide))) return null;
  const row: ParsedSms = bankTransfer ? { ...parsed, kind: 'cardPayment', cardPaymentSide: 'debit' } : parsed;
  const hold = !push && row.cardPaymentSide === 'receipt' ? null : { row, review: true };
  if (push && (!push.trusted || !accounts || parsed.bestEffort)) return hold;
  const title = push?.title.trim() ?? '';
  const plainTitle = /^(?:bank alert|payment received|(?:credit )?card (?:payment|repayment)|debit alert)$/i;
  // Preserve every word of the alert unless the title is precisely a known
  // label. In particular, never strip a pending/failed status or second sum.
  const source = title && !plainTitle.test(title) ? `${title}\n${text}` : text;
  const evidence = iosRepaymentEvidence(source, parsed, at) ??
    iosRepaymentEvidence(`${sender}: ${source}`, parsed, at);
  if (!evidence) {
    // A confirmed SMS payment instruction may omit the funding account. It
    // can keep its established card-only path, without gaining a bank link.
    return push || bankTransfer || /\b(?:debited|deducted) from\b/i.test(text) ? hold : null;
  }
  if ((/^payment received$/i.test(title) && evidence.side !== 'receipt') ||
      (/^debit alert$/i.test(title) && evidence.side !== 'debit')) return hold;
  const reportingBank = evidence.side === 'debit' ? evidence.fundingBank : evidence.issuer;
  const known = MARKETS.find(market => market.currency.code === parsed.currency)?.banks
    .find(bank => bank.name === reportingBank);
  if (!known || !(known.name.toLowerCase() === sender.toLowerCase() ||
      new RegExp(`^(?:${known.re.source})$`, 'i').test(sender))) return hold;
  const endpoints = resolveRepaymentAccounts(evidence, accounts ?? []);
  if (!endpoints?.card.bankName) return hold;
  if (evidence.side === 'receipt') {
    return { row: push ? { ...row, bankHint: endpoints.card.bankName } : row, review: false, cardId: endpoints.card.id };
  }
  if (!endpoints.bank) return hold;
  return { review: false, cardId: endpoints.card.id, row: {
    ...row, bankHint: endpoints.card.bankName, repaymentFundingId: endpoints.bank.id,
    ...(evidence.eventTs === undefined ? {} : { repaymentFundingTs: evidence.eventTs }),
    merchant: `Card •${evidence.cardLast4} payment`,
    // This balance belongs to the bank, never to the card.
    snapshotKind: null, snapshotFils: null,
  } };
}

/** One bank may send several messages in the same millisecond. */
const MESSAGES_PER_TIME = 8;
const messagesAt = async (reader: NonNullable<typeof SmsReader>, times: readonly number[]): Promise<InboxSms[]> => {
  const messages: InboxSms[] = [];
  for (const at of [...times].sort((a, b) => b - a)) {
    messages.push(...await reader.getInboxSms(at, at, Number.MAX_SAFE_INTEGER, MESSAGES_PER_TIME));
  }
  return messages;
};

/**
 * Reads the inbox from `sinceMs` to now in pages (full history when sinceMs = 0)
 * and parses every message. onProgress fires per page for UI feedback.
 */
export async function scanInbox(
  sinceMs: number,
  overrides: Record<string, import('@/lib/types').CategoryId>,
  onProgress?: (scanned: number, found: number, detail?: ScanProgressDetail) => void,
  regionHint: string | null = deviceRegionHint(),
  options: ScanInboxOptions = {},
): Promise<ScanResult> {
  if (Platform.OS !== 'android' || (!options.notificationOnly && !SmsReader)) {
    return {
      parsed: [], reviewCandidates: [], declined: [], newestTs: sinceMs,
      inboxScannedCount: 0, inboxHistoryComplete: false, scannedCount: 0,
      nextCursor: null,
      detectedLaunchMarket: null,
      commit: NOOP_SCAN_COMMIT,
    };
  }

  const rest = options.readAgain ? waitForFreePhone : yieldToUi;
  const tracing = captureTraceEnabled();
  const traceStarted = tracing ? Date.now() : 0;
  captureTrace('inbox:start');
  const parsed: (ParsedSms & {
    smsTs: number;
    sender: string;
    channel: CaptureChannel;
    sourceEventId?: string;
  })[] = [];
  const reviewCandidates: ReviewEntry[] = [];
  const replay = androidRepaymentReplay(options.repaymentHistory ?? [], parsed);
  const aiReviewSession = createAiAlertReviewSession(options.historyRepair ? { enabled: false } : {});
  const privateFormatSession = createPrivateAlertFormatSession({ ...options.privateFormatReview, historyRepair: options.historyRepair });
  // Balance-chain template induction (template-induction.ts): every bank
  // message this pass reads is noted in memory; at the end the pass replays
  // them in time order and the balances may prove a format. It never posts
  // here: an induced format auto-adds only through readLearnedPosting, and
  // only messages received after it was made.
  const inductionSession = createTemplateInductionSession({ enabled: !options.historyRepair,
    currency: pinnedLedgerCurrencyCode(), country: getActiveCountry(), createKey: !options.headless });
  const noteInduction = (body: string, sender: string, observedAt: number, booked: ParsedSms | null,
    proven: ProvenNote | null = null) => {
    if (options.historyRepair || options.readAgain || !hasBankAlertMoneyHint(body)) return;
    // A balance-proven or "Checking" row is not a rule's label: it never anchors induction.
    // Nor is a row a shared-library pattern added: another phone's claim must not become this phone's evidence.
    const ruled = booked && !proven?.posted && !libraryPatternIdOf(booked.learnedFormatId) ? booked : null;
    const label = ruled?.kind === 'transaction' && Number.isSafeInteger(ruled.amountFils) && ruled.amountFils > 0
      ? { amountMinor: String(ruled.amountFils), currency: ruled.currency, direction: ruled.type === 'income' ? 'credit' as const : 'debit' as const }
      : null;
    inductionSession.note({ source: body, sender: sender || null, observedAt, label, ...(proven?.note ?? {}) });
  };
  /**
   * Settlement from structure, and add first, check after, for a message no
   * rule and no learned format added (template-induction-runtime
   * balanceProvenPosting). `strong`: an OS-verified bank-app package, or a
   * sender ID only a registered business can use in this country. A message
   * the person already answered in Review keeps that answer.
   */
  const readProvenPosting = async (body: string, ts: number, sender: string, channel: CaptureChannel,
    inspection: UniversalAlertReview | null, strong: boolean, sourceEventId?: string, told = body, doubted = false): Promise<ProvenNote | null> => {
    if (options.historyRepair || !hasBankAlertMoneyHint(body)) return null;
    const proven = await balanceProvenPosting({ session: launchSession, induction: inductionSession, source: body, told, sender,
      observedAt: ts, inspection, strong, ledgerCurrency: pinnedLedgerCurrencyCode() });
    const note: Partial<InductionMessage> = {
      ...(proven.reading ? { reading: proven.reading } : {}),
      ...(strong ? { strong: true } : {}),
      ...(proven.settleable ? {} : { settleable: false }),
      ...(proven.declines ? { declines: proven.declines } : {}),
    };
    let posted = doubted || (proven.checking && options.readAgain) ? null : proven.parsed;
    if (posted) {
      const legacy = await identifyCapture(body, sender, ts, channel);
      const identity = legacy ? await bindProviderReviewIdentity(legacy, sourceEventId) : null;
      if (!identity || knownReviewSourceKeys.has(canonicalCaptureSourceKey(identity.sourceKey, ts)) ||
        knownReviewSourceKeys.has(canonicalCaptureSourceKey(legacy!.sourceKey, ts))) posted = null;
    }
    return { posted, note: { ...note, ...(posted && proven.checking ? { checking: true } : {}) } };
  };
  const deferredInboxReviewTimes: number[] = [];
  const reviewSourceBindings: ReviewSourceBinding[] = [];
  // Balance proofs and "Checking" outcomes this pass found for earlier rows.
  const proofOutcomes: ProofOutcome[] = [];
  const requestedLegacySources = new Set((options.legacyReviewSourceKeys ?? [])
    .filter((value) => /^arc1_[0-9a-f]{64}$/.test(value)));
  const bindingPairs = new Set<string>();
  const noteSourceBinding = (
    legacy: KeyedReviewIdentity,
    identity: KeyedReviewIdentity,
    observedAt: number,
  ) => {
    if (!requestedLegacySources.has(legacy.sourceKey) || identity.sourceKey === legacy.sourceKey) return;
    const pair = `${legacy.sourceKey}\u0000${identity.sourceKey}`;
    if (bindingPairs.has(pair)) return;
    bindingPairs.add(pair);
    reviewSourceBindings.push({
      legacyId: legacy.id, legacySourceKey: legacy.sourceKey,
      id: identity.id, sourceKey: identity.sourceKey, observedAt,
    });
  };
  const reviewSourceKeys = new Set<string>();
  const knownReviewSourceKeys = new Set((options.knownReviewSourceKeys ?? []).map(key => canonicalCaptureSourceKey(key)));
  const skippedKnownInboxReviewSourceKeys = new Set<string>();
  const reviewDiscoveredAt = Date.now();
  let databaseKeyPromise: Promise<string | null> | null = null;
  const databaseKey = (): Promise<string | null> => {
    databaseKeyPromise ??= SecureStore.getItemAsync(DATABASE_KEY_NAME);
    return databaseKeyPromise;
  };
  // Create lazily: a normal parsed/ignored message never requests key access.
  let identitySession: ReturnType<typeof createReviewIdentitySession> | null = null;
  const identifyCapture = async (
    source: string, sender: string, observedAt: number, channel: CaptureChannel,
  ) => {
    const key = await databaseKey();
    if (!key) throw new ReviewIdentityError('Encrypted review identity is unavailable');
    identitySession ??= createReviewIdentitySession(key);
    return identitySession(source, sender, observedAt, channel);
  };
  const declined: DeclinedSms[] = [];
  // Display counters for a watched scan. They never change what is imported.
  let promotionsSkipped = 0;
  let oldestInboxDateMs: number | null = null;
  const progressDetail = (): ScanProgressDetail => {
    const recentFound: ScanFoundPreview[] = [];
    for (let i = parsed.length - 1; i >= 0 && recentFound.length < 3; i--) {
      const row = parsed[i];
      if (row.kind !== 'transaction') continue;
      recentFound.push({
        merchant: row.merchant, category: row.categoryGuess, type: row.type,
        amountMinor: row.amountFils, currency: row.currency,
        ...(row.transferHint ? { isTransfer: true as const } : {}),
        ...(row.viaProcessor ? { viaProcessor: row.viaProcessor } : {}),
        ...(row.cardPurchase ? { cardPurchase: true as const } : {}),
      });
    }
    return { promotionsSkipped, oldestInboxDateMs, recentFound };
  };
  const notificationIds = new Set<string>();
  // Native IDs name observations; several observations can resolve to one
  // Review source. Only ACK those whose source survives the bounded collector.
  const notificationReviewSources = new Map<string, string>();
  let notificationImportStats: AndroidNotificationImportDiagnostics | null = null;
  const launchSession = createLaunchAlertSession({ overrides, regionHint });
  // Collection also includes native I/O and deliberate UI yields. Record the
  // synchronous parser work separately so wall-clock waits cannot masquerade
  // as parser CPU in a tester diagnostic. Tags contain no message content.
  const inspectWorldwide: typeof launchSession.inspect = (...args) =>
    measureRuntimeOperation('capture-inspect', () => launchSession.inspect(...args));
  const parseLaunchAlert: typeof launchSession.parse = (...args) =>
    measureRuntimeOperation('capture-parse', () => launchSession.parse(...args));
  // What the person confirmed in Review about messages worded like one of these is asked before any rule reads it, and a
  // question keeps the layout of its message so that the answer can teach it (confirmed-layout-session.ts).
  const layoutSession = createConfirmedLayoutSession(launchSession, {
    enabled: !options.historyRepair && options.privateFormatReview?.enabled !== false,
    cancelled: options.privateFormatReview?.cancelled,
  });
  /** A message the person already answered in Review ("Not a transaction"), or one still waiting there, keeps that answer: it is never auto-added. */
  const isAnsweredInReview = async (body: string, sender: string, ts: number, channel: CaptureChannel, sourceEventId?: string): Promise<boolean> => {
    const legacy = await identifyCapture(body, sender, ts, channel);
    if (!legacy) return true;
    const identity = await bindProviderReviewIdentity(legacy, sourceEventId);
    return knownReviewSourceKeys.has(canonicalCaptureSourceKey(identity.sourceKey, ts)) ||
      knownReviewSourceKeys.has(canonicalCaptureSourceKey(legacy.sourceKey, ts));
  };
  /** The row a confirmed layout gives this message, marked "Auto-added — check". Balances that contradict the layout keep it from being added this way. */
  const readConfirmed = async (told: LayoutSource, body: string, channel: CaptureChannel, sourceEventId?: string): Promise<ParsedSms | null> => {
    const row = await layoutSession.read(told);
    return row && !await inductionSession.vetoes(body, told.sender || null, told.observedAt) &&
      !await isAnsweredInReview(body, told.sender, told.observedAt, channel, sourceEventId) ? row : null;
  };
  const textLayout = (sms: { body: string; address: string; date: number }): LayoutSource =>
    ({ source: sms.body, sender: sms.address, author: { kind: 'text', sender: sms.address }, observedAt: sms.date });
  /**
   * Called only where the launch parser returned null. Declines keep their
   * existing healing fingerprint and stop there. Every other refusal may be
   * inspected, but only `prepareReviewAlert` can emit a source-free candidate;
   * OTPs, offers, balances, failed/future activity and ambiguous money vanish.
   */
  const inspectRefused = async (
    body: string,
    ts: number,
    sender: string,
    channel: CaptureChannel,
    existingInspection: UniversalAlertReview | null = null,
    sourceEventId?: string,
    pushSource?: {
      packageName: string;
      sourceClass: 'trusted-bank' | 'play-finance' | 'financial-candidate';
    },
    parsedFallback?: SourceFreeReviewCandidate | null,
    skipUniversalFallback = false,
    /** Only for alerts NO parser read (`!p`); never for a parsed row under review. */
    aiEligible = false,
    notificationId?: string,
    /** The parser read an obligation that this transport may only review. */
    preferParsedFallback = false,
    acceptedExpense?: ParsedSms,
    readAsIncome = false,
    /** The message as it is read; `body` stays its identity. */
    told = body,
    /** The same for its layout: how a later message worded like this one will be compared. */
    layoutSource: LayoutSource = textLayout({ body, address: sender, date: ts }),
  ): Promise<SourceFreeRefusedAlertDecision> => {
    const holdIncomingOriginal = hasUnsettledCreditToken(body) || hasOnlyUnsettledCredit(body);
    let decision = inspectSourceFreeRefusedAlert({
      source: told,
      sender,
      observedAt: ts,
      channel,
      session: launchSession,
      existingInspection,
      skipUniversalFallback,
      acceptedExpense,
      readAsIncome,
    });
    if (preferParsedFallback && parsedFallback && decision.kind === 'review') {
      decision = { kind: 'review', candidate: parsedFallback };
    }
    if (decision.kind === 'ignored' && decision.reason === 'unrecognized' && parsedFallback) {
      decision = { kind: 'review', candidate: parsedFallback };
    }
    // An app nobody can vouch for: what the parser read whole is asked about whole, not as money of an unknown side.
    if (!aiEligible && parsedFallback && 'kind' in parsedFallback && parsedFallback.kind === 'universal' && !isIncompleteReviewEvent(parsedFallback.event) &&
      decision.kind === 'review' && 'kind' in decision.candidate && decision.candidate.kind === 'universal' && isIncompleteReviewEvent(decision.candidate.event)) {
      decision = { kind: 'review', candidate: parsedFallback };
    }
    // "Never miss": a message no parser read (`aiEligible`) that the rules
    // dropped, or left as a Review question without its amount, direction or
    // status, may still be a Possible transaction. Decided before the AI and
    // learned-format prefill below, which may then only fill it in.
    const possibleEligible = aiEligible && !skipUniversalFallback && (!parsedFallback ||
      ('kind' in parsedFallback && parsedFallback.kind === 'universal' && isIncompleteReviewEvent(parsedFallback.event))) &&
      ((decision.kind === 'ignored' && decision.reason !== 'promotion') ||
        (decision.kind === 'review' && 'kind' in decision.candidate && decision.candidate.kind === 'universal' &&
          isIncompleteReviewEvent(decision.candidate.event)));
    // Enrich unfamiliar generic Review while source is still available. The
    // shared session bounds actual inference to one attempt per whole scan.
    const eligibleUniversalFallback = parsedFallback && 'kind' in parsedFallback &&
      parsedFallback.kind === 'universal' && canEnrichPrivateFormatReview(parsedFallback.event);
    if (aiEligible && (!parsedFallback || eligibleUniversalFallback) && !skipUniversalFallback &&
      ((decision.kind === 'ignored' && decision.reason === 'unrecognized') ||
        (decision.kind === 'review' && 'kind' in decision.candidate &&
          decision.candidate.kind === 'universal' && canEnrichPrivateFormatReview(decision.candidate.event)))) {
      const country = getActiveCountry();
      const formatContext = { country, dateOrder: dateOrderForCountry(country) ?? undefined,
        routedMarket: detectLaunchMarketFromAlert(body, sender) ?? detectLaunchMarketFromSender(sender) };
      const learned = await privateFormatSession.read(body, sender, ts, formatContext);
      const learnedEvent = learned ? privateAlertFormatReviewEvent(body, sender, ts, learned, formatContext) : null;
      const aiStillEligible = decision.kind === 'ignored' || (decision.kind === 'review' && 'kind' in decision.candidate &&
        decision.candidate.kind === 'universal' && decision.candidate.event.family === 'unknown');
      const aiEvent = learnedEvent ?? (aiStillEligible ? await aiReviewSession.read(body, sender, ts) : null);
      let aiCandidate: SourceFreeReviewCandidate | null = null;
      try { aiCandidate = aiEvent ? universalEventReviewCandidate(aiEvent, ts, channel) : null; } catch { aiCandidate = null; }
      if (aiCandidate) {
        if (decision.kind === 'review' && 'kind' in decision.candidate &&
            decision.candidate.kind === 'universal' && 'kind' in aiCandidate && aiCandidate.kind === 'universal') {
          decision = { kind: 'review', candidate: { ...decision.candidate,
            event: mergeAiReviewEvent(decision.candidate.event, aiCandidate.event) } };
        } else decision = { kind: 'review', candidate: aiCandidate };
      }
    }
    let possibleSource: PossibleTransactionSource | null = null;
    if (possibleEligible && !(decision.kind === 'review' && 'kind' in decision.candidate &&
        decision.candidate.kind === 'universal' && !isIncompleteReviewEvent(decision.candidate.event) &&
        !decision.candidate.event.issues.includes('ai-proposed') && !decision.candidate.event.issues.includes('learned-format'))) {
      const country = getActiveCountry();
      const proven = await inductionSession.read(body, sender || null);
      const reading = admitPossibleTransaction(told, sender || null, { ledgerCurrency: pinnedLedgerCurrencyCode(), country, observedAt: ts,
        channel, financeApp: pushSource?.sourceClass === 'trusted-bank' || pushSource?.sourceClass === 'play-finance',
        balanceProven: !!proven && (proven.verdict.state === 'trusted' || proven.verdict.state === 'prefill') && !!proven.amountMinor });
      const prior = decision.kind === 'review' && 'kind' in decision.candidate && decision.candidate.kind === 'universal'
        ? decision.candidate.event : null;
      let possible: SourceFreeReviewCandidate | null = null;
      try { possible = reading ? universalEventReviewCandidate(possibleTransactionEvent(reading, prior), ts, channel) : null; }
      catch { possible = null; }
      if (possible) {
        decision = { kind: 'review', candidate: possible };
        possibleSource = { v: 1, text: body, sender: sender || null };
      }
    }
    decision = guardIncomingReview(body, decision, holdIncomingOriginal);
    // A held credit is information, never a question the person can add.
    if (possibleSource && !(decision.kind === 'review' && 'kind' in decision.candidate &&
      decision.candidate.kind === 'universal' && decision.candidate.event.status === 'unknown')) possibleSource = null;
    // Counted, not classified: a text already set aside that reads as an
    // offer (the same wording test the bank-app path uses to skip them) and
    // came from a business sender ID. Letters in the sender mark an
    // alphanumeric business ID; a person texting "20% off" from a phone
    // number is not a bank promotion.
    if (decision.kind === 'ignored' && (decision.reason === 'promotion' ||
      (isPromotionalBankPush(body) && /[A-Za-z]/.test(sender)))) {
      promotionsSkipped += 1;
    }
    if (decision.kind === 'declined') {
      declined.push({
        smsTs: ts,
        sender,
        channel,
        reason: decision.reason,
        sourceEventId,
      });
      return decision;
    }
    if (decision.kind === 'ignored') return decision;
    const legacyIdentity = await identifyCapture(body, sender, ts, channel);
    if (!legacyIdentity) throw new ReviewIdentityError('Encrypted review identity is invalid');
    // Keep exact old/new tuples only when the ledger requested that old hash.
    const identity = await bindProviderReviewIdentity(legacyIdentity, sourceEventId);
    noteSourceBinding(legacyIdentity, identity, ts);
    const identified = identifySourceFreeReviewAlert(decision.candidate, identity);
    if (!identified) throw new ReviewIdentityError('Encrypted review identity is invalid');
    const universal = isUniversalReviewAlert(identified);
    const sourceIdentity = universal
      ? { id: identity.id, sourceKey: identity.sourceKey }
      : identity;
    const reviewPrepared = {
      ...identified,
      ...sourceIdentity,
      ...(pushSource && channel === 'push' ? {
        sourcePackage: pushSource.packageName,
        sourceClass: pushSource.sourceClass,
      } : {}),
      // Discovery is now even when this full scan finds an old Message.
      // Keep event time and its stable identity; only review retention moves.
      expiresAt: Math.max(identified.expiresAt, reviewDiscoveredAt + REVIEW_ALERT_TTL_MS),
      // Encrypted in the tray, on this device only; see UniversalReviewAlert.possible.
      ...(universal && possibleSource ? { possible: possibleSource } : {}),
    };
    if (notificationId) notificationReviewSources.set(notificationId, sourceIdentity.sourceKey);
    if (knownReviewSourceKeys.has(canonicalCaptureSourceKey(sourceIdentity.sourceKey, ts))) {
      if (channel !== 'push') skippedKnownInboxReviewSourceKeys.add(canonicalCaptureSourceKey(sourceIdentity.sourceKey, ts));
      return decision;
    }
    if (reviewSourceKeys.has(sourceIdentity.sourceKey)) return decision;
    reviewSourceKeys.add(sourceIdentity.sourceKey);
    if (isUniversalReviewAlert(reviewPrepared)) {
      const layout = await layoutSession.draft(layoutSource);
      if (layout) reviewPrepared.layout = layout;
    }
    if (isUniversalReviewAlert(reviewPrepared) && eligibleLocalReviewEvent(reviewPrepared.event)) {
      // The persisted tray intentionally has no source/spans. Reinspect while
      // source is in hand, and bind only an exact match to this review entry.
      const inspected = inspectGenericBankEventForReview(told, sender);
      if (inspected && eligibleLocalReviewEvent(inspected) &&
          JSON.stringify(sanitizeUniversalReviewEvent(inspected)) === JSON.stringify(reviewPrepared.event)) {
        const window = buildLocalParserSemanticWindow(told, inspected);
        if (window) void localReviewAdvisor.enqueue(reviewPrepared, inspected, window);
      }
    }

    // Keep the explicit encrypted-identity merge visible to the repository's
    // static safety contract even though the shared helper validated it too.
    if (universal) reviewCandidates.push(reviewPrepared);
    else reviewCandidates.push({ ...reviewPrepared, ...identity });
    // Inbox, delivery and push are collected in different phases. Keep the
    // newest bounded set by event time—not whichever channel happened to run
    // first—so a full inbox cannot crowd out a fresh bank-app alert.
    reviewCandidates.sort((a, b) => a.observedAt - b.observedAt);
    if (reviewCandidates.length > MAX_REVIEW_CANDIDATES) {
      const omitted = reviewCandidates.splice(0, reviewCandidates.length - MAX_REVIEW_CANDIDATES);
      deferredInboxReviewTimes.push(...omitted.filter(item => item.channel !== 'push').map(item => item.observedAt));
    }
    return decision;
  };
  /**
   * "Teach once": a message no parser read that exactly matches a format the
   * person taught in Review is added, marked "Auto-added — check". Validated
   * (Teach screen) and community shapes, and every model reading, stay in
   * Review; see privateAlertFormatPosting.
   */
  const readLearnedPosting = async (body: string, ts: number, sender: string, channel: CaptureChannel,
    sourceEventId?: string): Promise<ParsedSms | null> => {
    if (options.historyRepair) return null;
    const country = getActiveCountry();
    const formatContext = { country, dateOrder: dateOrderForCountry(country) ?? undefined,
      routedMarket: detectLaunchMarketFromAlert(body, sender) ?? detectLaunchMarketFromSender(sender) };
    const match = await privateFormatSession.read(body, sender, ts, formatContext);
    if (!match?.autoAdd) return null;
    const posting = privateAlertFormatPosting(body, sender, ts, match, { ...formatContext, overrides });
    if (!posting) return null;
    // Balances that contradict this template (it reads both ways, or this
    // balance did not move) keep the message in Review, taught or induced.
    if (await inductionSession.vetoes(body, sender || null, ts, match.induced, match.fields)) {
      // A shared-library pattern this phone's own balances contradict is demoted here at once.
      noteFormatLibraryContradiction(match.templateId);
      return null;
    }
    return await isAnsweredInReview(body, sender, ts, channel, sourceEventId) ? null : posting;
  };
  /** Bodies already taken from the inbox, so the delivery buffer cannot re-add them. */
  const inboxBodies = new Set<string>();
  let newestTs = sinceMs;
  let beforeDateMs = options.cursor?.beforeDateMs ?? Date.now() + 60_000;
  let beforeId = options.cursor?.beforeId ?? Number.MAX_SAFE_INTEGER;
  let inboxScannedCount = 0;
  let inboxHistoryComplete = false;
  let nextCursor: InboxScanCursor | null = null;
  let scannedCount = 0;
  let previousInboxSms: InboxSms | null = null;
  let pagesRead = 0;
  const maxInboxPages = options.maxInboxPages === undefined
    ? Number.POSITIVE_INFINITY
    : Math.max(1, Math.floor(options.maxInboxPages));
  // Two is the minimum safe bounded page because resumable pagination keeps
  // one row of overlap at a process boundary for exact-provider dedupe.
  const pageSize = options.pageSize === undefined
    ? DEFAULT_PAGE_SIZE
    : Math.max(2, Math.min(Math.floor(options.pageSize), MAX_PAGE_SIZE));

  // A bank can send push alerts without any SMS. Keep SMS history/cursor work
  // separate so declining READ_SMS does not prevent the user's explicitly
  // granted notification listener from draining its encrypted queue.
  const smsReader = options.notificationOnly ? null : SmsReader;
  let pageEnd: number | null = null;
  for (;;) {
    if (!smsReader) break;
    const readStarted = tracing ? Date.now() : 0;
    let batch: InboxSms[];
    if (options.messageTimes) {
      batch = await messagesAt(smsReader, options.messageTimes);
    } else if (options.oldestPageUntilMs !== undefined) {
      const page = await oldestPage((...query) => smsReader.getInboxSms(...query), sinceMs, options.oldestPageUntilMs, CARRIER_DUPLICATE_MS);
      batch = page.messages;
      pageEnd = page.end;
    } else {
      batch = await smsReader.getInboxSms(sinceMs, beforeDateMs, beforeId, pageSize);
    }
    const oneBatch = options.messageTimes !== undefined || options.oldestPageUntilMs !== undefined;
    captureTrace('page:read', batch.length, tracing ? Date.now() - readStarted : 0, pagesRead + 1);
    if (batch.length === 0) {
      // Android can keep an inbox back and answer with nothing instead of an
      // error. On that word alone nothing that waits is crossed off.
      if (options.readAgain && (await smsReader.getInboxSms(0, Date.now() + 60_000, Number.MAX_SAFE_INTEGER, 1)).length === 0) {
        throw new Error('The SMS inbox gave no messages');
      }
      inboxHistoryComplete = true;
      nextCursor = null;
      break;
    }
    pagesRead += 1;
    inboxScannedCount += batch.length;
    scannedCount += batch.length;
    const pageYield = createParseYieldState();
    const names = options.inboxNames?.(batch);
    // The two duplicate rules compose in one order. A run of adjacent
    // sub-second provider copies is the exact-provider rule's: it keeps the
    // run's NEWEST row (what every ledger stored before the carrier fold
    // existed) and declines the rest below. The carrier fold then sees only
    // those survivors and keeps the earliest of a re-delivery cluster.
    // Folding first had skipped the newest copy while the exact rule declined
    // the older one, so neither posted; re-admitting the newest beside an
    // earlier carrier copy posted two.
    const exactProviderCopies = new Set<number>();
    for (let j = 1; j < batch.length; j++) {
      if (isExactProviderDuplicate(batch[j - 1], batch[j])) exactProviderCopies.add(j);
    }
    if (previousInboxSms && batch.length > 0 && isExactProviderDuplicate(previousInboxSms, batch[0])) {
      exactProviderCopies.add(0);
    }
    const carrierCandidates = batch.flatMap((row, index) => exactProviderCopies.has(index) ? [] : [index]);
    const carrierCopies = new Set([...carrierRedeliveryIndexes(carrierCandidates.map((index) => batch[index]))]
      .map((position) => carrierCandidates[position]));
    const pageStarted = tracing ? Date.now() : 0;
    let traceCheckpoint = pageStarted;
    for (let i = 0; i < batch.length; i++) {
      if (tracing && (i === 0 || Date.now() - traceCheckpoint >= 1000)) {
        traceCheckpoint = Date.now();
        captureTrace('page:progress', i, traceCheckpoint - pageStarted, pagesRead);
      }
      const sms = batch[i];
      const sourceEventId = names?.[i] ?? `a${sms.id}`;
      if (sms.date > newestTs) newestTs = sms.date;
      inboxBodies.add(bodyPrint(sms.body));
      const previous = previousInboxSms;
      previousInboxSms = sms;
      if (previous && isExactProviderDuplicate(previous, sms)) {
        declined.push({
          smsTs: sms.date,
          sender: sms.address,
          channel: 'inbox',
          reason: 'exact-provider-duplicate',
          sourceEventId,
        });
        if (parseYieldDue(pageYield, i + 1 < batch.length)) {
          await rest();
          resetParseYieldState(pageYield);
        }
        continue;
      }
      // A later carrier re-delivery of a copy on this page is declined here
      // and only here: no `declined` record, because that would ask the plan
      // to retire a stored row, and this fold must never remove one.
      if (carrierCopies.has(i)) {
        if (parseYieldDue(pageYield, i + 1 < batch.length)) {
          await rest();
          resetParseYieldState(pageYield);
        }
        continue;
      }
      if (isUaeAdvertisingSender(sms.address)) {
        if (parseYieldDue(pageYield, i + 1 < batch.length)) {
          await rest();
          resetParseYieldState(pageYield);
        }
        continue;
      }
      const launchSenderMarket = detectLaunchMarketFromSender(sms.address, sms.body);
      if (options.historyRepair) {
        // Every production parser path requires explicit money evidence before
        // it can materialize a transaction/card payment. Unknown senders also
        // need bank-alert context; this drops personal conversations carrying
        // prices/currency without weakening global bank support.
        if (!hasBankAlertMoneyHint(sms.body) ||
            (launchSenderMarket === null && !hasGenericBankAlertContext(sms.body, sms.address))) {
          if (parseYieldDue(pageYield, i + 1 < batch.length)) {
            await rest();
            resetParseYieldState(pageYield);
          }
          continue;
        }
      }
      // The sender ID is the ONLY thing that says which bank sent a message —
      // no UAE bank but HSBC names itself in the body — so it is passed INTO
      // the parser, not merely recorded on the row. Three rules need it and
      // cannot be answered from the text: a Sharia-compliant issuer's
      // "Covered Card" is a credit card, a Liv Goal or a Wio Saving Space is
      // the bank's own savings pot rather than a shop, and money moving to the
      // bank's own brand name is moving inside your own bank.
      const worldwide = inspectWorldwide(sms.body, sms.address);
      let provenNote: ProvenNote | null = null;
      // Global SMS sender IDs stay review-first. Sender strings are useful
      // issuer evidence, but unlike an Android package identity they are not a
      // device-installed trust anchor. UAE/Saudi retain their mature automatic
      // parser; other markets use the sanitized worldwide Review path below.
      // Other senders stay review-first unless the one unproven-format policy
      // (best-effort-autopost.ts) proves a completed movement; such a row is
      // marked "Auto-added — check". It never runs for AE/SA senders/routes.
      const confirmed = await readConfirmed(textLayout(sms), sms.body, 'inbox', sourceEventId);
      const reading = confirmed ? null : launchSenderMarket
        ? parseLaunchAlert(sms.body, sms.address, worldwide, launchSenderMarket, sms.date)
        : launchSession.parseUnproven(sms.body, sms.address, worldwide, sms.date);
      const repayment = launchSenderMarket
        ? androidRepayment(reading, sms.body, sms.address, sms.date, options.repaymentAccounts) : null;
      const holdRepayment = repayment && (repayment.review || replay(repayment, sms.date, 'inbox', sourceEventId));
      const p = repayment?.row ?? reading;
      // Local-AI shadow evaluation over SMS history: the deterministic
      // universal fact is built only for money-bearing bodies and its redacted
      // window is queued for later scoring, so the scan never waits on the
      // encoder. It can never replace `p`, review, money, status or direction.
      // The parser-version repair pass at startup is excluded on purpose.
      if (!options.historyRepair && canCollectLocalSemanticShadow() && (p || hasBankAlertMoneyHint(sms.body))) {
        const shadowInspection = inspectGenericBankEventForReview(sms.body, sms.address);
        if (shadowInspection) queueLocalSemanticParserShadow(sms.body, shadowInspection);
      }
      const supplementary = p?.kind === 'transaction' && p.type === 'expense' && !!completedDebitBesideCredit(sms.body, { sender: sms.address });
      const paymentReview = holdRepayment ? parsedFinancialCandidateReview(repayment.row, sms.date) : null;
      const reviewDecision = p && (holdRepayment || shouldReviewParsedIncome(p) || supplementary)
        ? await inspectRefused(
            sms.body, sms.date, sms.address, 'inbox', worldwide, sourceEventId,
            undefined, paymentReview ? { ...paymentReview, channel: 'inbox' } : undefined, false, false,
            undefined, !!holdRepayment, supplementary ? p : undefined, shouldReviewParsedIncome(p),
          )
        : null;
      const reviewed = holdRepayment || (!supplementary && reviewDecision?.kind === 'review');
      if (p && !reviewed) {
        // A parser improvement can turn an old review into a normal parsed
        // row. Attest its old identity before planning, but do no extra source
        // hashing on the ordinary path when there are no old hashes to join.
        if (requestedLegacySources.size > 0) {
          const legacy = await identifyCapture(sms.body, sms.address, sms.date, 'inbox');
          if (!legacy) throw new ReviewIdentityError('Encrypted review identity is invalid');
          if (requestedLegacySources.has(legacy.sourceKey)) {
            noteSourceBinding(legacy, await bindProviderReviewIdentity(legacy, sourceEventId), sms.date);
          }
        }
        parsed.push({
          ...p,
          date: p.kind === 'cardStatement' ? p.date : p.date ?? toISODate(new Date(sms.date)),
          smsTs: sms.date,
          sender: sms.address,
          channel: 'inbox',
          sourceEventId,
        });
      } else if (!p) {
        const learned = confirmed ?? await readLearnedPosting(sms.body, sms.date, sms.address, 'inbox', sourceEventId);
        provenNote = learned ? null : await readProvenPosting(sms.body, sms.date, sms.address, 'inbox', worldwide,
          isUnforgeableSmsSender(sms.address, getActiveCountry()), sourceEventId);
        const posting = learned ?? provenNote?.posted ?? null;
        if (posting) {
          parsed.push({ ...posting, date: posting.date ?? toISODate(new Date(sms.date)), smsTs: sms.date,
            sender: sms.address, channel: 'inbox', sourceEventId });
        } else {
          await inspectRefused(
            sms.body,
            sms.date,
            sms.address,
            'inbox',
            worldwide,
            sourceEventId,
            undefined,
            undefined,
            false,
            true,
          );
        }
      }
      noteInduction(sms.body, sms.address, sms.date, p && !reviewed ? p : provenNote?.posted ?? null, provenNote);
      // The native inbox query is already asynchronous; the expensive part is
      // the regex grammar above after the 1,000 bodies cross the bridge. A
      // timer turn lets React Native present pending frames and input events.
      if (parseYieldDue(pageYield, i + 1 < batch.length)) {
        await rest();
        resetParseYieldState(pageYield);
      }
    }
    captureTrace('page:done', batch.length, tracing ? Date.now() - pageStarted : 0, pagesRead);
    oldestInboxDateMs = batch[batch.length - 1].date;
    onProgress?.(scannedCount, parsed.length, progressDetail());
    const nextBeforeDateMs = batch[batch.length - 1].date;
    const nextBeforeId = batch[batch.length - 1].id;
    if (nextBeforeDateMs === beforeDateMs && nextBeforeId === beforeId) {
      throw new Error('SMS inbox pagination did not advance');
    }
    if (oneBatch || batch.length < pageSize) {
      inboxHistoryComplete = true;
      nextCursor = null;
      break;
    }
    if (pagesRead >= maxInboxPages) {
      // Repeat the last row on the next page by placing its cursor at the row
      // immediately before it. That one-row overlap preserves the adjacency
      // needed to detect a byte-identical OEM provider duplicate split across
      // a process boundary, without persisting raw SMS or a message hash.
      const overlapBoundary = batch[batch.length - 2];
      nextCursor = {
        beforeDateMs: overlapBoundary.date,
        beforeId: overlapBoundary.id,
      };
      break;
    }
    if (RNAppState?.currentState === 'active') {
      await waitForForegroundHistoryIdle(FOREGROUND_PARSE_YIELD_MS);
    }
    beforeDateMs = nextBeforeDateMs;
    beforeId = nextBeforeId;
  }

  // Alerts the delivery receiver caught as they arrived. Usually the inbox
  // query above already found them; this covers the case where a message
  // never reached the SMS provider, and is the hook a live alert hangs off.
  // Duplicates collapse on the date/amount/title fingerprint in the plan.
  if (inboxHistoryComplete && pageEnd === null && !options.readAgain && SmsReader?.getReceived) {
    try {
      const received = await SmsReader.getReceived(sinceMs);
      const deliveryYield = createParseYieldState();
      const carrierCopies = carrierRedeliveryIndexes(received);
      for (let i = 0; i < received.length; i++) {
        const sms = received[i];
        scannedCount += 1;
        if (sms.date > newestTs) newestTs = sms.date;
        // The same carrier double delivery, caught by the receiver twice
        // while the provider kept neither copy.
        if (carrierCopies.has(i)) {
          if (parseYieldDue(deliveryYield, i + 1 < received.length)) {
            await yieldToUi();
            resetParseYieldState(deliveryYield);
          }
          continue;
        }
        // The inbox pass above almost always found this same message. Its
        // copy carries the provider's timestamp and this one carries the
        // carrier's, which differ by seconds — enough for the fingerprint
        // built from that timestamp to call them two different charges. The
        // body is the one thing both copies agree on exactly.
        if (!inboxBodies.has(bodyPrint(sms.body)) && !isUaeAdvertisingSender(sms.address)) {
          const worldwide = inspectWorldwide(sms.body, sms.address);
          let provenNote: ProvenNote | null = null;
          const launchSenderMarket = detectLaunchMarketFromSender(sms.address, sms.body);
          const confirmed = await readConfirmed(textLayout(sms), sms.body, 'delivery');
          const reading = confirmed ? null : launchSenderMarket
            ? parseLaunchAlert(sms.body, sms.address, worldwide, launchSenderMarket, sms.date)
            : launchSession.parseUnproven(sms.body, sms.address, worldwide, sms.date);
          const repayment = launchSenderMarket
            ? androidRepayment(reading, sms.body, sms.address, sms.date, options.repaymentAccounts) : null;
          const p = repayment?.row ?? reading;
          // Retired delivery buffers carry no provider identity. Preserve an
          // unverified repayment's parsed facts in Review, as with bank pushes.
          const heldPayment = p?.kind === 'cardPayment' && (p.bestEffort ||
            (repayment && (repayment.review || replay(repayment, sms.date, 'delivery')))) ? p : null;
          const obligation = heldPayment ? parsedFinancialCandidateReview(heldPayment, sms.date) : null;
          const deliveryFallback = obligation ? { ...obligation, channel: 'delivery' as const } : null;
          const supplementary = p?.kind === 'transaction' && p.type === 'expense' && !!completedDebitBesideCredit(sms.body, { sender: sms.address });
          const reviewDecision = p && (heldPayment || shouldReviewParsedIncome(p) || supplementary)
            ? await inspectRefused(sms.body, sms.date, sms.address, 'delivery', worldwide,
                undefined, undefined, deliveryFallback, false, false, undefined, !!heldPayment, supplementary ? p : undefined,
                shouldReviewParsedIncome(p))
            : null;
          const reviewed = !supplementary && reviewDecision?.kind === 'review';
          if (p && !reviewed && !heldPayment) {
            parsed.push({
              ...p,
              date: p.kind === 'cardStatement' ? p.date : p.date ?? toISODate(new Date(sms.date)),
              smsTs: sms.date,
              sender: sms.address,
              channel: 'delivery',
            });
          } else if (!p) {
            const learned = confirmed ?? await readLearnedPosting(sms.body, sms.date, sms.address, 'delivery');
            provenNote = learned ? null : await readProvenPosting(sms.body, sms.date, sms.address, 'delivery', worldwide,
              isUnforgeableSmsSender(sms.address, getActiveCountry()));
            const posting = learned ?? provenNote?.posted ?? null;
            if (posting) {
              parsed.push({ ...posting, date: posting.date ?? toISODate(new Date(sms.date)), smsTs: sms.date,
                sender: sms.address, channel: 'delivery' });
            } else {
              await inspectRefused(sms.body, sms.date, sms.address, 'delivery', worldwide, undefined, undefined, undefined, false, true);
            }
          }
          noteInduction(sms.body, sms.address, sms.date, p && !reviewed && !heldPayment ? p : provenNote?.posted ?? null, provenNote);
        }
        if (parseYieldDue(deliveryYield, i + 1 < received.length)) {
          await yieldToUi();
          resetParseYieldState(deliveryYield);
        }
      }
      onProgress?.(scannedCount, parsed.length, progressDetail());
    } catch (error) {
      if (error instanceof ReviewIdentityError) throw error;
      // Capture buffer is best-effort; the inbox results stand on their own.
    }
  }

  // Bank-app push notifications captured by the notification listener (banks
  // are shifting from SMS to push). Same parser, same dedupe fingerprints.
  const notificationReader = NotificationReader;
  if ((options.includeNotificationQueue ?? (inboxHistoryComplete || options.notificationOnly === true)) && notificationReader &&
    isBankNotificationCaptureAvailable(notificationReader?.isAvailable?.() === true) &&
    notificationReader?.isEnabled?.()) {
    try {
      // This queue has its own explicit acknowledgement. Always read every
      // retained row: using the ledger watermark here could strand an older
      // unacknowledged notification forever after a newer SMS advances it.
      const retained = await notificationReader.getCaptured(0);
      const notificationLimit = options.maxNotificationRows === undefined
        ? Number.POSITIVE_INFINITY
        : Math.max(1, Math.floor(options.maxNotificationRows));
      const learnedPackages = new Set(options.learnedNotificationPackages ?? []);
      const notificationSessionKey = [
        PARSER_VERSION,
        pinnedLedgerCurrencyCode() ?? 'un-pinned',
        [...learnedPackages].sort().join(','),
      ].join('|');
      if (notificationSessionKey !== unresolvedNotificationSessionKey) {
        unresolvedNotificationSessionKey = notificationSessionKey;
        unresolvedNotificationIdsThisSession.clear();
        notificationIdsWithoutRoom.clear();
      }
      let room = options.roomInReview === undefined ? Number.POSITIVE_INFINITY
        : Math.min(WAITING_NOTICES_STEP, options.roomInReview);
      const captured = retained
        // What came after this page is read with the texts of its own time.
        .filter((row) => (pageEnd === null || row.ts <= pageEnd) && !unresolvedNotificationIdsThisSession.has(row.id) &&
          (!notificationIdsWithoutRoom.has(row.id) || room-- > 0))
        // The queue is oldest first and a bounded read takes its newest rows:
        // alerts waiting for the person stay queued, and must not keep a
        // payment that just arrived from being read.
        .slice(-notificationLimit);
      notificationImportStats = {
        attemptedAt: Date.now(),
        captured: captured.length,
        autoParsed: 0,
        review: 0,
        declined: 0,
        ignored: 0,
        unresolved: 0,
        unresolvedTrustedBank: 0,
        unresolvedVerifiedFinance: 0,
        unresolvedFinancialCandidate: 0,
        unresolvedParserMiss: 0,
        unresolvedReviewRefusal: 0,
        certificationAutomatic: 0,
        semanticGeneralized: 0,
        certificationReview: 0,
        certificationNeverPost: 0,
        certificationAdapterRequired: 0,
        certificationTemplates: {},
        semanticGeneralizedFamilies: {},
        acknowledgementPlanned: 0,
        acknowledged: 0,
      };
      const notificationYield = createParseYieldState();
      for (let i = 0; i < captured.length; i++) {
        const n = captured[i];
        if (typeof n.id !== 'string' || !/^[A-Za-z0-9-]{16,128}$/.test(n.id)) continue;
        const trustedMarket = trustedBankNotificationMarket(n.pkg);
        const knownLaunchBank = trustedMarket === 'AE' || trustedMarket === 'SA';
        // A bank or a wallet by its own name that no known store installed: read like any unknown app, never trusted by its name.
        const unverified = n.sourceClass === 'unverified-finance';
        const nativeSourceClass = unverified ? 'financial-candidate' : n.sourceClass;
        if (nativeSourceClass !== 'trusted-bank' && nativeSourceClass !== 'play-finance' &&
            nativeSourceClass !== 'financial-candidate' && nativeSourceClass !== 'messaging-review') continue;
        scannedCount += 1;
        if (n.ts > newestTs) newestTs = n.ts;
        // An older native module may return a queued messaging row. Never inspect its text.
        if (nativeSourceClass === 'messaging-review' || MESSAGING_APP_PACKAGES.has(n.pkg)) {
          if (notificationImportStats) notificationImportStats.ignored += 1;
          notificationIds.add(n.id);
          if (parseYieldDue(notificationYield, i + 1 < captured.length)) {
            await yieldToUi();
            resetParseYieldState(notificationYield);
          }
          continue;
        }
        const source = `${n.title} ${n.text}`.trim();
        const skipKnownLaunchUniversal =
          knownLaunchBank && !KNOWN_BANK_UNIVERSAL_INFO_HINT.test(source);
        // Unknown Play apps enter native capture only after financial-context and
        // money gates. Before forcing a first-transaction Review, also verify the
        // INSTALLED app's own Android label. A recognized bank alias or explicit
        // banking/finance identity is stronger than notification copy and can
        // establish issuer trust. It still cannot authorize money by itself:
        // worldwide automatic import additionally requires a certified template.
        // Truly ambiguous apps remain review-first.
        const verifiedSender = nativeSourceClass === 'financial-candidate' && !unverified
          ? financeAppSender(n.appLabel ?? '') ?? walletInside(n.appLabel ?? '', source)
          : null;
        const walletTap = unverified ? undefined : WALLET_TAP_APPS.get(n.pkg);
        const sourceClass = nativeSourceClass === 'financial-candidate' && (walletTap || verifiedSender) ? 'play-finance' : nativeSourceClass;
        const learned = sourceClass === 'financial-candidate' && learnedPackages.has(n.pkg);
        const autoAuthorized = sourceClass === 'trusted-bank' || sourceClass === 'play-finance' || learned;
        // Green semantic generalization needs independently verified installed-
        // app identity. A user-learned package may still use an exact Gold
        // certified template, but cannot generalize beyond what was confirmed.
        const semanticGeneralizationAuthorized = sourceClass === 'trusted-bank' ||
          (sourceClass === 'play-finance' && !!verifiedSender && hasUniversalInstitutionSender(verifiedSender));
        const sender = trustedBankNotificationSender(n.pkg) ?? walletTap ?? verifiedSender ??
          (learned ? `${n.pkg} ${n.title}` : '');
        // A BNPL provider app is gated on its PACKAGE: an unlearned candidate
        // is parsed with no sender at all, so the parser cannot see it.
        // "카카오페이" over "한지민님이 내가 보낸 25,000원을 받았어요": the app speaks for itself there.
        const title = n.title?.trim();
        const ownTitle = !!title && (title === n.appLabel?.trim() || isFinanceTitle(title));
        const chat = !ownTitle && isChatMessage(title, n.text);
        if (chat || isPromotionalBankPush(source) || isBnplProviderSource(n.pkg)) {
          if (notificationImportStats) notificationImportStats.ignored += 1;
          if (!chat) promotionsSkipped += 1;
          notificationIds.add(n.id);
          if (parseYieldDue(notificationYield, i + 1 < captured.length)) {
            await yieldToUi();
            resetParseYieldState(notificationYield);
          }
          continue;
        }
        // Curated UAE/Saudi package identity already establishes the launch
        // market. Do not pre-run worldwide routing before the regional parser.
        const worldwide = knownLaunchBank ? null : inspectWorldwide(source, sender);
        // Every admitted financial candidate reaches the parser. UAE/Saudi keep
        // their mature regional grammar as a fast path. A curated, locally
        // verified Play-finance, or previously confirmed package from any other
        // country may then use the universal structured parser in native ISO
        // currency. Gold certified templates auto-import directly; a strongly
        // verified installed app may also use the stricter Green semantic path.
        // Anything incomplete/ambiguous remains Review-first.
        // "Nexi" over "Autorizza il pagamento …", "Movimiento en tu cuenta" over "Has pagado 45,60 €": a bank's bare name
        // or a mere heading is not the beginning of the sentence, and is not read with it. The row keeps the whole text.
        // "Card declined", "Credit posted" and "Пополнение с чужой карты" are no names, and are read.
        const heading = !title || title === n.appLabel?.trim() || hasUniversalInstitutionSender(title) ? ''
          : walletTap || opensBareLine(title, n.text) ? title : readNoticeTitle(title, n.appLabel);
        const told = title && heading !== title && trustedMarket !== 'AE' && trustedMarket !== 'SA' && n.text.trim()
          ? `${heading ? `${heading}: ` : ''}${n.text.trim()}` : source;
        const titled = told === source ? title : undefined;
        const origin = { kind: walletTap ? 'wallet' as const : 'app' as const, title: titled && !ownTitle ? titled : undefined, own: ownTitle || !titled ? title || undefined : undefined };
        const layoutSource: LayoutSource = { source: told, sender, author: { kind: 'app', app: n.pkg }, observedAt: n.ts, channel: origin };
        const confirmed = autoAuthorized ? await readConfirmed(layoutSource, source, 'push') : null;
        const launchRead = confirmed ? null : trustedMarket === 'AE' || trustedMarket === 'SA'
          ? parseLaunchAlert(source, sender, worldwide, trustedMarket, n.ts)
          : parseLaunchAlert(told, sender, worldwide, undefined, n.ts, origin);
        // "Achat" over "Paiement de 45,60 € chez FNAC": where the heading runs into the text, the text alone names the shop.
        const alone = launchRead && titled && !walletTap && trustedMarket !== 'AE' && trustedMarket !== 'SA' &&
          isNamedAtTheSeam(launchRead.merchant, titled, n.text)
          ? parseLaunchAlert(n.text.trim(), sender, worldwide, undefined, n.ts, { kind: 'app' }) : null;
        const launchNamed = launchRead && alone ? betterNamed(launchRead, alone, titled!, n.text) : launchRead;
        const townless = launchNamed?.kind === 'transaction' && launchNamed.type === 'expense' && titled && !walletTap && trustedMarket !== 'AE' && trustedMarket !== 'SA'
          ? noticeWithoutTown(titled, n.text.trim(), launchNamed.merchant) : null;
        const shopRead = townless ? parseLaunchAlert(`${titled}: ${townless}`, sender, worldwide, undefined, n.ts, origin) : null;
        const launchBest = shopRead?.kind === 'transaction' && launchNamed?.kind === 'transaction' && sameWords(shopRead.merchant, titled!) &&
          shopRead.type === launchNamed.type && shopRead.amountFils === launchNamed.amountFils && shopRead.currency === launchNamed.currency
          ? { ...shopRead, raw: launchNamed.raw } : launchNamed;
        // The row keeps the whole notice, but nothing the parser itself left out of it (Yape's receipt check).
        const launchKept = launchBest && launchBest.raw !== source && (launchBest.raw === told || launchBest.raw === n.text.trim())
          ? { ...launchBest, raw: source } : launchBest;
        const launchParsed = launchKept && asCheckableCardBill(launchKept);
        const routedMarket = trustedMarket ??
          (worldwide?.route.decision === 'single' ? worldwide.route.market : null);
        const globalMarket = routedMarket && routedMarket !== 'AE' && routedMarket !== 'SA'
          ? routedMarket
          : null;
        // Keep the full inspected fact for source-free certification metrics,
        // even when it is deliberately non-reviewable (pending/failed/etc.).
        // Review candidates still require event.decision === 'review'.
        const universalInspection = !launchParsed && !confirmed && autoAuthorized
          ? globalMarket
            ? inspectUniversalBankEvent(told, {
              sender,
              market: globalMarket,
              // A routed institution prints its own country's dates.
              dateOrder: dateOrderForCountry(globalMarket) ?? undefined,
            })
            : inspectGenericBankEventForReview(told, sender, undefined, undefined, false, n.ts)
          : null;
        // Local-AI shadow evaluation is deliberately outside import authority.
        // For launch-parser successes, build the same source-grounded universal
        // fact only for aggregate agreement metrics; its result can never
        // replace `launchParsed`, certification, money, status or direction.
        if (canCollectLocalSemanticShadow()) {
          const semanticShadowInspection = universalInspection ?? (
            launchParsed && autoAuthorized ? inspectGenericBankEventForReview(told, sender) : null
          );
          if (semanticShadowInspection) queueLocalSemanticParserShadow(told, semanticShadowInspection);
        }
        const universalEvent = universalInspection?.decision === 'review'
          ? universalInspection
          : null;
        // Qatar, Kuwait, Bahrain and Oman through a recognised institution are
        // decided by decideGulfNeighbourPosting inside parseLaunchAlert, as on
        // SMS: launch grammar or the exact Bank Muscat template, wording and
        // completion guards, under the best-effort setting. Certification and
        // semantic generalization below never post one on their own.
        const gulfNeighbourOwned = isGulfNeighbourMarket(globalMarket) &&
          worldwide?.review?.institution.decision === 'identified' && !!worldwide.review.institution.institution;
        const certification = universalInspection && globalMarket
          ? certifyUniversalTemplate({
              market: globalMarket,
              institution: worldwide?.review?.institution.institution ?? null,
              source: told,
              event: universalInspection,
              rail: worldwide?.review?.rail ?? null,
              allowSemanticGeneralization: semanticGeneralizationAuthorized,
            })
          : null;
        if (notificationImportStats && certification) {
          if (certification.decision === 'automatic') {
            notificationImportStats.certificationAutomatic += 1;
            if (certification.templateId) {
              notificationImportStats.certificationTemplates[certification.templateId] =
                (notificationImportStats.certificationTemplates[certification.templateId] ?? 0) + 1;
            }
          }
          else if (certification.decision === 'semantic-generalized') {
            notificationImportStats.semanticGeneralized += 1;
            if (globalMarket && universalInspection) {
              const bucket = `${globalMarket}:${universalInspection.family}`;
              notificationImportStats.semanticGeneralizedFamilies[bucket] =
                (notificationImportStats.semanticGeneralizedFamilies[bucket] ?? 0) + 1;
            }
          }
          else if (certification.decision === 'never-post') notificationImportStats.certificationNeverPost += 1;
          else if (certification.decision === 'adapter-required') notificationImportStats.certificationAdapterRequired += 1;
          else notificationImportStats.certificationReview += 1;
        }
        // Green semantic generalization is an UNPROVEN format: it posts only
        // through the same best-effort policy (and setting) as every other
        // unproven alert, and carries the "Auto-added — check" marker. The
        // ledger-currency gate below still refuses any foreign row here.
        // Yape's receipt check is neither an OTP nor something to keep.
        const policySource = latamPolicySource(told, { sender });
        const semanticDecision = certification?.decision === 'semantic-generalized' && universalEvent &&
          !gulfNeighbourOwned
          ? decideBestEffortAutoPost({
              source: policySource,
              event: universalEvent,
              enabled: bestEffortAutoPostEnabled(),
              country: getActiveCountry(),
              routedMarket: globalMarket,
              launchSenderMarket: null,
              ledgerCurrency: null,
              ledgerExponent: null,
              observedAt: n.ts,
              formatPrefix: 'semantic',
            })
          : null;
        // "Refund posted" over "Your card was charged $24.86 at …": the text by itself would be a plain purchase.
        const doubtedByHeading = !launchParsed && !!titled && trustedMarket !== 'AE' && trustedMarket !== 'SA' && isDoubtedUnderHeading(told, titled);
        const universalPosting = universalEvent && !gulfNeighbourOwned && !doubtedByHeading &&
          (certification?.decision === 'automatic' || semanticDecision?.outcome === 'post') &&
          // "$24.90 … will automatically be debited from your card": a certified shape holds that sentence as well.
          !isContradictedAlert(policySource, universalEvent, globalMarket, n.ts, semanticDecision?.outcome === 'post' ? semanticDecision.original : undefined)
          ? parsedUniversalPosting(universalEvent, told, source, overrides, routedMarket)
          : null;
        const universalParsed = universalPosting && semanticDecision?.outcome === 'post'
          ? { ...universalPosting, bestEffort: semanticDecision.marker }
          : universalPosting;
        const parsedCurrencies = new Set(parsed.map((row) => row.currency));
        const batchCurrency = parsedCurrencies.size === 1 ? [...parsedCurrencies][0] : null;
        const requiredCurrency = pinnedLedgerCurrencyCode() ?? batchCurrency;
        // A bank-app notification has no exact Message/provider identity.
        // Unverified settlements stay typed Review; its weak observation
        // cannot safely support payment Undo or settlement replay matching.
        const repayment = androidRepayment(launchParsed, n.text, sender, n.ts, options.repaymentAccounts,
          { title: n.title, trusted: knownLaunchBank && nativeSourceClass === 'trusted-bank' });
        const heldPayment = repayment && (repayment.review || (requiredCurrency && requiredCurrency !== repayment.row.currency) ||
          replay(repayment, n.ts, 'push'))
          ? repayment.row : null;
        // A certified template is a PROVEN format: the universal reading of
        // the same alert is not "best effort" and must not carry the marker.
        const launchCandidate = launchParsed?.bestEffort && certification?.decision === 'automatic' &&
          !gulfNeighbourOwned
          ? (({ bestEffort: _marker, ...proven }) => proven)(launchParsed)
          : repayment?.row ?? launchParsed;
        const parsedCandidate = heldPayment ? null : launchCandidate ?? universalParsed;
        // Parser success is not admission to the ledger. A trusted bank-app
        // package may auto-post globally, but only in the ledger's established
        // currency (or the single currency already established by this batch).
        // Apply that rule to BOTH parser paths: launchParsed used to bypass it
        // entirely, so a BNP EUR push could enter an otherwise-AED scan.
        const p = parsedCandidate && (!requiredCurrency || parsedCandidate.currency === requiredCurrency)
          ? parsedCandidate
          : null;
        const pushSource = { packageName: n.pkg, sourceClass } as const;
        const parsedCandidateFallback = heldPayment
          ? parsedFinancialCandidateReview(heldPayment, n.ts)
          : p && !autoAuthorized ? parsedFinancialCandidateReview(p, n.ts) : null;
        const universalCandidateFallback = !p && universalEvent
          ? universalEventReviewCandidate(withToldSide(universalEvent, told, sender, globalMarket), n.ts)
          : null;
        const reviewFallback = parsedCandidateFallback ?? universalCandidateFallback;
        const supplementary = p?.kind === 'transaction' && p.type === 'expense' && autoAuthorized && !!completedDebitBesideCredit(source, { sender });
        let refusal: SourceFreeRefusedAlertDecision | null = p && (shouldReviewParsedIncome(p) || !autoAuthorized || supplementary)
          ? await inspectRefused(
              source, n.ts, sender, 'push', worldwide, undefined, pushSource,
              reviewFallback, skipKnownLaunchUniversal,
              false, n.id, false, supplementary ? p : undefined, shouldReviewParsedIncome(p), told, layoutSource,
            )
          : null;
        const reviewed = !supplementary && refusal?.kind === 'review';
        let handled = false;
        let learnedPush: ParsedSms | null = null;
        let provenNote: ProvenNote | null = null;
        if (p && autoAuthorized && !reviewed) {
          parsed.push({
            ...p,
            date: p.kind === 'cardStatement' ? p.date : p.date ?? toISODate(new Date(n.ts)),
            smsTs: n.ts,
            sender,
            channel: 'push',
            ...(walletTap ? { walletTap: true as const } : {}),
          });
          if (notificationImportStats) notificationImportStats.autoParsed += 1;
          handled = true;
        } else if (!p && !heldPayment && autoAuthorized && (learnedPush = confirmed ?? (sender ? await readLearnedPosting(source, n.ts, sender, 'push') : null))) {
          parsed.push({ ...learnedPush, date: learnedPush.date ?? toISODate(new Date(n.ts)), smsTs: n.ts, sender, channel: 'push', ...(walletTap ? { walletTap: true as const } : {}) });
          if (notificationImportStats) notificationImportStats.autoParsed += 1;
          handled = true;
        } else if (!p && !heldPayment && autoAuthorized && sender && !gulfNeighbourOwned &&
          // The OS names a verified bank app's package: the source cannot be forged.
          // A finance app counts only when its verified identity is a known institution.
          (provenNote = await readProvenPosting(source, n.ts, sender, 'push', worldwide, semanticGeneralizationAuthorized, undefined, told, doubtedByHeading))?.posted) {
          const posted = provenNote.posted!;
          parsed.push({ ...posted, date: posted.date ?? toISODate(new Date(n.ts)), smsTs: n.ts, sender, channel: 'push', ...(walletTap ? { walletTap: true as const } : {}) });
          if (notificationImportStats) notificationImportStats.autoParsed += 1;
          handled = true;
        } else if (!p) {
          refusal = await inspectRefused(
            source,
            n.ts,
            sender,
            'push',
            worldwide,
            undefined,
            pushSource,
            reviewFallback,
            skipKnownLaunchUniversal,
            !heldPayment,
            n.id,
            !!heldPayment,
            undefined,
            false,
            told,
            layoutSource,
          );
          // "حركة على حسابك" over "AED 50.00 at CARREFOUR": the heading is all that tells of an account, and makes it worth a question.
          if (refusal.kind === 'ignored' && refusal.reason === 'unrecognized' && told !== source && !heldPayment) {
            const whole = await inspectRefused(source, n.ts, sender, 'push', worldwide, undefined, pushSource, reviewFallback, skipKnownLaunchUniversal, true, n.id,
              false, undefined, false, source, layoutSource);
            if (whole.kind === 'review') refusal = whole;
          }
        }
        if (refusal?.kind === 'review') {
          if (notificationImportStats) notificationImportStats.review += 1;
          handled = true;
        } else if (refusal?.kind === 'declined') {
          if (notificationImportStats) notificationImportStats.declined += 1;
          handled = true;
        } else if (refusal?.kind === 'ignored' && refusal.reason !== 'unrecognized') {
          if (notificationImportStats) notificationImportStats.ignored += 1;
          handled = true;
        }
        if (!handled && notificationImportStats) {
          notificationImportStats.unresolved += 1;
          if (sourceClass === 'trusted-bank') notificationImportStats.unresolvedTrustedBank += 1;
          else if (sourceClass === 'play-finance') notificationImportStats.unresolvedVerifiedFinance += 1;
          else notificationImportStats.unresolvedFinancialCandidate += 1;
          if (!p) notificationImportStats.unresolvedParserMiss += 1;
          else notificationImportStats.unresolvedReviewRefusal += 1;
          unresolvedNotificationIdsThisSession.add(n.id);
        }
        // Claim the row only when Wafra has a durable/safe outcome. An
        // unresolved money-bearing bank notification used to be ACKed here even
        // though neither the ledger nor Review contained it, making the evidence
        // vanish and leaving diagnostics at queued=0. Keep unrecognized rows in
        // the encrypted queue so parser fixes/diagnostics can retry them.
        if (handled) notificationIds.add(n.id);
        noteInduction(source, sender, n.ts, p && autoAuthorized && !reviewed ? p : provenNote?.posted ?? null, provenNote);
        if (parseYieldDue(notificationYield, i + 1 < captured.length)) {
          await yieldToUi();
          resetParseYieldState(notificationYield);
        }
      }
      if (notificationImportStats) {
        latestAndroidNotificationImportDiagnostics = { ...notificationImportStats };
      }
      onProgress?.(scannedCount, parsed.length, progressDetail());
    } catch (error) {
      if (error instanceof ReviewIdentityError) throw error;
      // Listener data is best-effort; SMS results stand on their own.
    }
  }

  // Oldest-first so account auto-creation sees the earliest occurrence first.
  parsed.sort((a, b) => a.smsTs - b.smsTs);
  reviewCandidates.sort((a, b) => a.observedAt - b.observedAt);
  const retainedReviewSources = new Set(reviewCandidates.map(item => item.sourceKey));
  for (const [id, sourceKey] of notificationReviewSources) {
    if (!retainedReviewSources.has(sourceKey) && !knownReviewSourceKeys.has(sourceKey)) notificationIds.delete(id);
  }
  if (notificationImportStats) {
    notificationImportStats.acknowledgementPlanned = notificationIds.size;
    latestAndroidNotificationImportDiagnostics = { ...notificationImportStats };
  }
  // Advisory: a failed or retired pass only skips learning; capture is unchanged.
  try {
    const { resolved, contradicted } = await inductionSession.finish();
    // A "Checking" row of this very pass is still in `parsed`: settle it here.
    // The rest is the planner's, against the ledger.
    // Rows little-proven library patterns added as "Checking", settled by this phone's own evidence.
    for (const outcome of [...proofOutcomesOf(resolved, contradicted), ...takeFormatLibraryOutcomes()]) {
      const index = parsed.findIndex((row) => row.smsTs === outcome.smsTs && row.kind === 'transaction' &&
        String(row.amountFils) === outcome.amountMinor && row.currency === outcome.currency && isCheckingMarker(row.bestEffort));
      if (index < 0) { proofOutcomes.push(outcome); continue; }
      if (outcome.outcome === 'contradict') parsed.splice(index, 1);
      else { const { bestEffort: _confirmed, ...row } = parsed[index]; parsed[index] = row; }
    }
  } catch { /* evidence is advisory */ }
  captureTrace('inbox:done', scannedCount, tracing ? Date.now() - traceStarted : 0, pagesRead);
  return {
    parsed,
    reviewCandidates,
    deferredInboxReviews: deferredInboxReviewTimes.length > 0,
    deferredInboxReviewTimes,
    skippedKnownInboxReviewSourceKeys: [...skippedKnownInboxReviewSourceKeys],
    reviewSourceBindings,
    declined,
    proofOutcomes,
    newestTs,
    inboxScannedCount,
    inboxHistoryComplete,
    nextCursor,
    pageEnd,
    scannedCount,
    detectedLaunchMarket: launchSession.detectedMarket(),
    requiresDurableCommit: notificationIds.size > 0,
    promotionsSkipped,
    commit: notificationIds.size > 0 && notificationReader
      ? async (deferredReviewSourceKeys = []) => {
          const deferredSources = new Set(deferredReviewSourceKeys);
          const ids: string[] = [];
          for (const id of notificationIds) {
            if (deferredSources.has(notificationReviewSources.get(id) ?? '')) {
              notificationIdsWithoutRoom.add(id);
            } else {
              notificationIdsWithoutRoom.delete(id);
              ids.push(id);
            }
          }
          if (ids.length === 0) return;
          const acknowledged = await notificationReader.ackCaptured(ids);
          if (!acknowledged) throw new Error('Notification capture acknowledgement failed');
          if (notificationImportStats &&
              latestAndroidNotificationImportDiagnostics?.attemptedAt === notificationImportStats.attemptedAt) {
            latestAndroidNotificationImportDiagnostics = {
              ...latestAndroidNotificationImportDiagnostics,
              acknowledged: ids.length,
            };
          }
        }
      : NOOP_SCAN_COMMIT,
  };
}
