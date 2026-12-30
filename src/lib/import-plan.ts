import { alertTextClock, canonicalCaptureSourceKey, isUnboundAndroidSourceKey, isUsableCaptureSourceIdentity, noticeAppOf } from '@/lib/capture-source-identity';
import { cardAccountName, colorForHint, estimatedMinimumFils, type StatementIssueEvidence } from '@/lib/cards';
import {
  bankBrandForName,
  bankFromSender,
  bankIdentityForName,
  bankFromName,
  detectLaunchMarketFromSender,
  getActiveMarket,
  withMarketPackForParsing,
} from '@/lib/markets';
import { singleKnownBank } from '@/lib/known-banks';
import {
  announcedAmount,
  anotherTap,
  bodyPrint,
  CARD_PAYMENT_PAIR_MS,
  captureEventIdentity,
  captureBalanceKey,
  conflictingAlertBalances,
  compatibleCaptureInstrument,
  conflictingStatementTransfers,
  duplicateGuard,
  fromDifferentStatementUploads,
  isApplePayWalletRow,
  isStatementCaptureSource,
  isUntoldTypedRow,
  mergeCaptureInstrument,
  messageObservationIdOf,
  SAME_EVENT_MS,
  saidAmount,
  sameOrAdjacentDate,
  sameMerchantCapture,
  statementUploadOf,
  statementOccurrence,
  statementRowKey,
  statementDescriptorsAgree,
  statedBalanceInText,
  absorbableSourceKey,
  alertsApart,
  MAX_ABSORBED_SOURCE_KEYS,
  tapOf,
  toldSourceKey,
  appsOf,
  heardFrom,
  heardOf,
  withApp,
  type Heard,
  validAbsorbedSourceKeys,
  type CaptureChannel,
  type DuplicateCandidate,
} from '@/lib/dedupe';
import { readBillAlias } from '@/lib/bill-alias';
import {
  appleMessageReviewIdentity,
  asksAboutRefund,
  isSamePaymentReview,
  isUniversalReviewAlert,
  prepareUniversalReviewAlert,
  REVIEW_ALERT_TTL_MS,
  type ReviewEntry,
  type UniversalReviewAlert,
} from '@/lib/alert-review-tray';
import { parsedObligationReviewEvent, parsedTransactionReviewEvent } from '@/lib/parsed-review-event';
import { toISODate } from '@/lib/format';
import { readMerchantCategoryOverride } from '@/lib/categories';
import { canApplySourceDateCorrection, healPatch } from '@/lib/heal';
import { rulesOfOldNames } from '@/lib/renamed-shop-rules';
import { buildTransferEvidence } from '@/lib/transfer-evidence';
import { sameReminder } from '@/lib/bills';
import { isUnassignedTransferAccount, unassignedTransferAccountId } from '@/lib/transfer-reconciliation';
import { pairMessageCopies, saidByLiveKey, saidByReview, saidByRow } from '@/lib/message-copies';
import type { TransferEvidence } from '@/lib/transfer-reconciliation-types';
import { UNASSIGNED_INCOME_ACCOUNT_ID, UNASSIGNED_TRANSACTION_ACCOUNT_ID } from '@/lib/ledger';
import {
  ledgerMoneyMatchesCurrentMetadata,
  ledgerMoneySpec,
  migrateLegacyLedgerMoney,
} from '@/lib/ledger-money';
import {
  completedDebitBesideCredit,
  extractOutgoingTransferParties,
  isNonPostingMessage,
  overrideFitsDirection,
  PARSER_VERSION,
  STRUCTURAL_TITLES,
  type NonPostingReason,
  type ParsedSms,
} from '@/lib/sms-parser';
import { bestEffortCardPaymentObservationKey, bestEffortObservationKey, isCheckingMarker } from '@/lib/best-effort-autopost';
import type { Account, AppState, Bill, CaptureInstrument, CaptureSource, CardDue, DeletedAccount, ImportBatchInput, Transaction, TxHealUpdate } from '@/lib/types';
import type { ProofOutcome } from '@/lib/template-induction-runtime';
import { isWalletTapReview, otherShop, pairWalletTaps, settleWalletTaps, walletPackageOf } from '@/lib/wallet-tap-pairs';
import { awaitsBooking, BOOKED_WITHIN_MS, bookingOf, namesTheShop, nearlySameMoney, sameMoneyOut, type Booking } from '@/lib/booked-payments';
import { DELETIONS_KEPT_SINCE_PARSER, tellsOfDeleted } from '@/lib/deleted-captures';
import { aloneNamesShop, arrivalOf, makesPayments, NOTICE_AND_TEXT_MS, NOTICE_COPY_ORDER, noticeCopy, paysByUpi, saysShopBetter, TOLD_TWICE_MS, TWO_NOTICES_MS, type NoticeCopy, type ToldPayment } from '@/lib/notice-copies';


/**
 * Turning scanned messages into an importable batch.
 *
 * Split out of auto-import.ts for one reason: that file imports react-native
 * and so cannot be transpiled by the test harness. This is the code that
 * decides whether a message the user already has counts as new — the code
 * whose failure mode is the ledger quietly gaining a second copy of a charge
 * — and it had no test at all. dedupe.ts was carved out for exactly this
 * reason and did not go far enough: the fingerprints were tested, the
 * decision that uses them was not.
 *
 * Nothing here touches a native module.
 */

export type ScannedSms = Omit<ParsedSms, 'raw'> & {
  /** Present only when parsing happened locally; relay rows discard the body. */
  raw?: string;
  /** Bounded bank facts retained before native history discards the body. */
  transferEvidence?: TransferEvidence;
  /** Local iOS Messages comparison only. A difference can rule out a duplicate. */
  captureBalanceKey?: string;
  smsTs?: number;
  sender?: string;
  channel?: CaptureChannel;
  /** Read from an Android phone wallet's own alert, not from a bank. See wallet-tap-pairs.ts. */
  walletTap?: true;
  /** The phone-wallet tap this bank alert also stands for (epoch ms). */
  walletTapTs?: number;
  /** Structured settlement side survives server raw-body discard on iOS. */
  cardPaymentSide?: 'debit' | 'receipt';
  /** Verified local debit. The funding bank and receiving card resolved independently. */
  repaymentFundingId?: string;
  /** Bank-stated payment time, independent of delayed Message delivery. */
  repaymentFundingTs?: number;
  /** Local digest of an independently verified payment reference. Never the source text. */
  repaymentReference?: string;
  /** Relay-only origin. It must never be inferred from the wake itself. */
  captureSource?: CaptureSource;
  /** Relay-assigned opaque id of the statement upload a PDF/CSV row came from. */
  statementImportId?: string;
  statementRowIndex?: number;
  /** A card statement summary's printed credit limit (relay statement rows only). */
  creditLimitFils?: number;
  /**
   * Server-bound proof of the exact Shortcut branch and setup generation.
   * Only a marker for this receiving device's current generation may prove
   * automation; manual Shortcut runs intentionally carry no marker.
   */
  captureAutomation?: {
    kind: 'message';
    sourceDeviceId: string;
    generation: string;
  };
  /** Launch pack that produced this body-free relay row. */
  market?: 'AE' | 'SA';
  /**
   * Opaque, locally generated identity for one provider-backed message.
   *
   * The iOS Shortcut hashes the Message GUID before Wafra sees it; Android
   * prefixes the stable inbox row id. Keeping either value in smsKey makes a
   * repeated history import exactly idempotent without persisting the body.
   */
  sourceEventId?: string;
  /** iOS queue observation receipt; independent of exact bank-event identity. */
  notificationObservationId?: string;
  /**
   * iOS live-queue UUID of a Message staged without Apple's GUID. Not an
   * event identity: it marks one delivered Message so dedupe consumes it
   * one-to-one and never merges two live observations with each other.
   */
  messageObservationId?: string;
};

/**
 * A message the scan affirmatively suppressed from ordinary importing.
 *
 * Only identity metadata travels. Most rows are tested against the parser's
 * own `nonPostingReason`; Android can also prove that two consecutive provider
 * rows have byte-identical sender/body evidence. The body is then dropped, so
 * nothing that is not already a fingerprint leaves the scanner.
 *
 * This exists because the evidence for deleting a declined row is at SCAN
 * time and used to be thrown away. `parseSms` returns null for a decline, so
 * the message vanished from `parsed` and the planner never learned that the
 * inbox still holds, at that exact millisecond, an alert saying the money
 * never moved. The ledger migration in accounts.ts can only use a row's
 * STORED `raw`, and raw retention is recent: one real user has 59 decline
 * rows worth AED 89,897 and not one of them carries a body. The inbox does.
 */
export interface DeclinedSms {
  /** The SMS/notification timestamp, the same one `smsKey` is built from. */
  smsTs: number;
  sender?: string;
  channel?: CaptureChannel;
  /**
   * Closed evidence class; optional for older relay/history callers.
   * `exact-provider-duplicate` means Android stored one byte-identical alert
   * twice; it is carried here so older ledgers can retire that exact row id.
   */
  reason?: NonPostingReason | 'exact-provider-duplicate';
  /** Opaque iOS history identity or stable Android provider-row identity. */
  sourceEventId?: string;
  /** Native live-queue UUID, used only for a source-free durable qualification receipt. */
  localRecordId?: string;
}

export interface ImportPlan {
  batch: ImportBatchInput;
  txCount: number;
  newAccountCount: number;
  dueCount: number;
  /** Already-imported rows the parser now reads better (renamed/recategorized). */
  healedCount: number;
  /** Decline candidates that actually admitted a guarded remove update. */
  declineReconciledCount: number;
  /** Exact local queue identities whose decline candidates admitted removal. */
  declineReconciledIds: string[];
  /** One-to-one local queue identity to the exact admitted removed ledger row. */
  declineReconciliations: {
    localRecordId: string;
    removedTransactionId: string;
  }[];
  billDues: ScannedSms[];
  /**
   * Bank alerts withheld from `batch` because they nearly match an unbound,
   * already-recorded Apple Pay (Wallet) row without meeting the strict
   * automatic binding rule, or because their payment may already be there in
   * other words (typedRowFor, noticeCopyFor), or was there until the person
   * deleted it (tellsOfOneDeleted). Every collector must stage `review`
   * durably before it acknowledges or moves past the source. See
   * WalletNearMatch.
   */
  walletNearMatches: WalletNearMatch[];
  /**
   * Messages of before a restored file that does not say what was answered or
   * deleted (AppState.answersUnknownUntil), and that no payment in it accounts
   * for. Staged with walletNearMatches. One Review has no room for is neither
   * added nor lost: the re-read is not over until it was asked.
   */
  unanswered?: UniversalReviewAlert[];
}

/**
 * One bank alert that may describe an Apple Pay purchase, or another payment,
 * already in the ledger. It is neither posted nor bound: the user decides in
 * Review ("Already recorded" / "Keep in Review" / "Add as a separate purchase").
 */
export interface WalletNearMatch {
  /** The exact scanned row passed in (by reference), for queue acknowledgement. */
  row: ScannedSms;
  /** Source-bound review: its canonical source key equals the alert's smsKey. */
  review: UniversalReviewAlert;
  /**
   * The row it overlaps: a stored row's id, or the smsKey of a row this same
   * batch adds. Empty when that row was deleted. Informational; promotion
   * re-checks the ledger.
   */
  walletTransactionId: string;
  /**
   * The posting this alert would otherwise have made. Only for a collector
   * that cannot retain the review (full Review lane): a visible duplicate is
   * recoverable, a dropped charge is not.
   */
  transaction: Omit<Transaction, 'id'>;
  /**
   * Account facts this alert's own resolution learned (balance snapshot,
   * issuer, card type, hints), withheld with it and restored only if the
   * fallback posting is used.
   */
  facts: Pick<ImportBatchInput, 'snapshots' | 'bankNames' | 'cardTypes' | 'newHints'>;
}

/** Source-free failure: callers must not acknowledge a batch that was refused. */
export class ImportMoneyError extends Error {
  constructor() {
    super('Bank alert money does not match ledger currency');
    this.name = 'ImportMoneyError';
  }
}



/**
 * Nothing to import, and nothing learned.
 *
 * lastScanTs stays at 0 on purpose. Advancing the watermark here would mark
 * messages as read that were never actually compared against anything, and
 * a message is only ever offered once.
 */
const OBSERVATION_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A GUID-less iOS live Message: one delivered Message without history identity. */
/**
 * The settlement's biller-account tail (Transaction.billerAccountTail), kept
 * only in its parser shape: four digits. A relay row is not trusted to have
 * produced it, so anything else is dropped rather than stored.
 */
function billerAccountTailOf(p: ScannedSms): string | undefined {
  return typeof p.billerAccountTail === 'string' && /^\d{4}$/.test(p.billerAccountTail)
    ? p.billerAccountTail : undefined;
}

/** Transaction.viaProcessor, kept only as one of its closed values. */
function viaProcessorOf(p: ScannedSms): Pick<Transaction, 'viaProcessor'> {
  return p.viaProcessor === 'paypal' || p.viaProcessor === 'ziina' || p.viaProcessor === 'mamo'
    ? { viaProcessor: p.viaProcessor } : {};
}

/** Transaction.cardPurchase, only on an expense the parser marked. */
function cardPurchaseOf(p: ScannedSms): Pick<Transaction, 'cardPurchase'> {
  return p.cardPurchase === true && p.type === 'expense' ? { cardPurchase: true } : {};
}

function liveMessageObservation(p: ScannedSms): boolean {
  return p.channel !== 'push' && p.sourceEventId === undefined && p.captureSource === undefined &&
    typeof p.messageObservationId === 'string' && OBSERVATION_UUID_RE.test(p.messageObservationId);
}

// This optional comparison belongs only to the body-free local Message
// that produced it. A copy routed through another source loses the comparison.
function invalidBalanceComparison(row: ScannedSms): boolean {
  if (row.captureBalanceKey === undefined) return false;
  const local = liveMessageObservation(row) ||
    (typeof row.sourceEventId === 'string' && /^[a-f0-9]{64}$/.test(row.sourceEventId));
  return !local || row.kind !== 'transaction' || row.channel !== 'inbox' || row.captureSource !== undefined ||
    row.raw !== undefined || typeof row.captureBalanceKey !== 'string' ||
    !/^b1:[a-f0-9]{16}:[a-f0-9]{16}$/.test(row.captureBalanceKey);
}

/**
 * How far past the message a yearless due date may resolve. A statement is
 * due within a cycle of being announced; anything further is a misread.
 */
const YEARLESS_DUE_HORIZON_DAYS = 60;

const DUE_MONTHS: Readonly<Record<string, number>> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function localISO(year: number, month: number, day: number): string | null {
  if (!(month >= 1 && month <= 12 && day >= 1)) return null;
  const date = new Date(year, month - 1, day, 12);
  return date.getMonth() === month - 1 && date.getDate() === day ? toISODate(date) : null;
}

/**
 * The month a yearless due date names, when the body states one beside the
 * parsed due day ("due on 25-Sep", "due on 25 Aug", "due by Sep 25",
 * "due on 25/09"). Read only in the few characters after a due cue, and only
 * when the day there IS the day the parser returned, so an amount such as
 * "1,234.56" or another date elsewhere in the body cannot supply it.
 */
function yearlessDueMonth(raw: string | undefined, day: number): number | null {
  if (!raw) return null;
  const cue = /\b(?:due|pay(?:ment)?\s+by|before)\b/gi;
  let match: RegExpExecArray | null;
  while ((match = cue.exec(raw))) {
    const tail = raw.slice(match.index + match[0].length, match.index + match[0].length + 32);
    const dayFirst = tail.match(/^[\s:,-]*(?:on\s+|by\s+|date\s*:?\s*)?(\d{1,2})(?:st|nd|rd|th)?[-\s/.]+([A-Za-z]{3,9})\b/i);
    if (dayFirst && Number(dayFirst[1]) === day) {
      const month = DUE_MONTHS[dayFirst[2].slice(0, 3).toLowerCase()];
      if (month) return month;
    }
    const monthFirst = tail.match(/^[\s:,-]*(?:on\s+|by\s+|date\s*:?\s*)?([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/i);
    if (monthFirst && Number(monthFirst[2]) === day) {
      const month = DUE_MONTHS[monthFirst[1].slice(0, 3).toLowerCase()];
      if (month) return month;
    }
    const numeric = tail.match(/^[\s:,-]*(?:on\s+|by\s+|date\s*:?\s*)?(\d{1,2})[/.-](\d{1,2})(?![\d/.-])/i);
    if (numeric && Number(numeric[1]) === day && Number(numeric[2]) >= 1 && Number(numeric[2]) <= 12) {
      return Number(numeric[2]);
    }
  }
  return null;
}

/**
 * A statement whose due date has no year, resolved against when it arrived.
 *
 * The parser returns `date: null` and only `dueDay` for "payment is due on
 * 25-Sep" (SIB) or "due on 25 Aug" (FAB), and the planner used to drop those
 * statements outright, so the card showed nothing owed. The deadline is the
 * next such day on or after the message was observed — a bank announces a bill
 * before it is due — and never more than `YEARLESS_DUE_HORIZON_DAYS` ahead.
 * Without an observation time there is nothing to anchor a year to, and the
 * statement stays dropped.
 */
export function resolveYearlessDueDate(
  p: Pick<ScannedSms, 'date' | 'dueDay' | 'smsTs' | 'raw'>,
): string | null {
  if (p.date) return p.date;
  const day = p.dueDay;
  if (!Number.isInteger(day) || day! < 1 || day! > 31) return null;
  if (!Number.isFinite(p.smsTs) || p.smsTs! <= 0) return null;
  const observed = new Date(p.smsTs!);
  const observedISO = toISODate(observed);
  const horizon = toISODate(new Date(observed.getFullYear(), observed.getMonth(),
    observed.getDate() + YEARLESS_DUE_HORIZON_DAYS, 12));
  const year = observed.getFullYear();
  const month = yearlessDueMonth(p.raw, day!);
  const candidates: (string | null)[] = month
    ? [localISO(year, month, day!), localISO(year + 1, month, day!)]
    : [0, 1, 2, 3].map((ahead) => {
      const anchor = new Date(year, observed.getMonth() + ahead, 1, 12);
      return localISO(anchor.getFullYear(), anchor.getMonth() + 1, day!);
    });
  const resolved = candidates.find((date): date is string => date !== null && date >= observedISO);
  return resolved && resolved <= horizon ? resolved : null;
}

/**
 * A statement total the bank marks as a CREDIT balance ("Total due AED
 * 150.00 CR") is money the bank owes the user, not a bill. The parser reads
 * the figure and drops the marker, so it is checked here against the body: the
 * same figure as the parsed total, immediately followed by CR/Cr (and not the
 * "Cr.Card" abbreviation). A leading minus is not read here: the parser already
 * refuses "AED -150.00", and a hyphen before digits is as often a card mask.
 */
function statementTotalIsCredit(p: Pick<ScannedSms, 'raw' | 'amountFils'>): boolean {
  if (!p.raw) return false;
  const fils = (figure: string) => Math.round(Number(figure.replace(/,/g, '')) * 100);
  for (const [, figure] of p.raw.matchAll(/(\d[\d,]*(?:\.\d{1,3})?)\s*(?:CR|Cr)\b(?!\.?\s*(?:Card|Limit|Lmt|Bal|Balance|Avl|Available))/gi)) {
    if (fils(figure) === p.amountFils) return true;
  }
  return false;
}

function emptyPlan(): ImportPlan {
  return {
    batch: {
      transactions: [],
      newAccounts: [],
      newHints: {},
      newDues: [],
      newBills: [],
      snapshots: {},
      bankNames: {},
      cardTypes: {},
      lastScanTs: 0,
      updates: [],
    },
    txCount: 0,
    newAccountCount: 0,
    dueCount: 0,
    healedCount: 0,
    declineReconciledCount: 0,
    declineReconciledIds: [],
    declineReconciliations: [],
    billDues: [],
    walletNearMatches: [],
  };
}

/**
 * Currency proof for deferred onboarding plans must come from the alert, not
 * the device locale or active parser fallback. A local-currency amount has no
 * `originalCurrency`; a foreign-only charge does, so it cannot silently pin
 * AED/SAR from the current pack.
 */
function confirmedLedgerCurrency(rows: readonly ScannedSms[]): string | undefined {
  const observed = new Set<string>();
  for (const row of rows) {
    if (!ledgerMoneySpec(row.currency)) continue;
    if (row.originalCurrency && row.originalCurrency !== row.currency) continue;
    observed.add(row.currency);
  }
  return observed.size === 1 ? [...observed][0] : undefined;
}

interface SourceIdentityIndex {
  readonly priorBySmsKey: ReadonlyMap<string, Transaction>;
  readonly collidingPriorsBySmsKey: ReadonlyMap<string, readonly Transaction[]>;
}

// History checkpoints preserve the transaction array when no money changed.
// Reuse its source index across those pages instead of validating and indexing
// every retained row again. Healing, edits, restore and new rows replace the
// array, so they cannot reuse stale identities. Weak keys let retired ledger
// snapshots and their indexes be collected together.
const sourceIdentityIndexes = new WeakMap<readonly Transaction[], SourceIdentityIndex>();

// Date repair needs stricter uniqueness than ordinary healing, including
// collisions with manual rows. Pay for this extra index only for date evidence.
const sourceDateCounts = new WeakMap<readonly Transaction[], ReadonlyMap<string, number>>();
function sourceDateCount(transactions: readonly Transaction[], key: string): number {
  let counts = sourceDateCounts.get(transactions);
  if (!counts) {
    const next = new Map<string, number>();
    for (const tx of transactions) {
      const source = tx.smsKey ? canonicalCaptureSourceKey(tx.smsKey, tx.ts) : '';
      if (/^h[a-f0-9]{64}$/.test(source)) next.set(source, (next.get(source) ?? 0) + 1);
    }
    counts = next;
    sourceDateCounts.set(transactions, counts);
  }
  return counts.get(key) ?? 0;
}

function sourceIdentityIndex(transactions: readonly Transaction[]): SourceIdentityIndex {
  const cached = sourceIdentityIndexes.get(transactions);
  if (cached) return cached;
  const priorBySmsKey = new Map<string, Transaction>();
  // Preserve input order in collision buckets: exact healing chooses the first
  // compatible collision, while direct source lookup retains the last row.
  const collidingPriorsBySmsKey = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (!isUsableCaptureSourceIdentity(t.smsKey, t.ts)) continue;
    if (t.smsKey && t.source === 'sms') {
      const sourceKey = canonicalCaptureSourceKey(t.smsKey, t.ts);
      if (isUnboundAndroidSourceKey(sourceKey)) continue;
      const prior = priorBySmsKey.get(sourceKey);
      if (prior) {
        const rows = collidingPriorsBySmsKey.get(sourceKey);
        if (rows) rows.push(t);
        else collidingPriorsBySmsKey.set(sourceKey, [prior, t]);
      }
      priorBySmsKey.set(sourceKey, t);
    }
  }
  const index: SourceIdentityIndex = { priorBySmsKey, collidingPriorsBySmsKey };
  sourceIdentityIndexes.set(transactions, index);
  return index;
}

const WALLET_NEAR_MATCH_MS = 10 * 60_000;

/**
 * Source-bound review identity for a Message whose canonical source key is
 * `smsKey`. Promotion writes `canonical(sourceKey)` as the new row's smsKey,
 * so a later rescan of the same Message finds that row by exact identity.
 */
function walletNearMatchIdentity(smsKey: string): { id: string; sourceKey: string } | null {
  const apple = smsKey.match(/^h([a-f0-9]{64})$/);
  if (apple) return appleMessageReviewIdentity(apple[1]);
  const android = smsKey.match(/^h(a(?:0|[1-9]\d{0,39})t(?:0|[1-9]\d{0,15}))$/);
  if (android) {
    return { id: `android_wallet_review_id_${android[1]}`, sourceKey: `android_message_review_source_${android[1]}` };
  }
  if (/^s\d{10,16}-[1-9]\d{0,15}$/.test(smsKey)) {
    return { id: `wallet_review_id_${smsKey}`, sourceKey: smsKey };
  }
  return null;
}

/** The question about one message this version reads as a payment. About a card payment or a statement it only tells. */
function messageReview(p: ScannedSms, smsKey: string): UniversalReviewAlert | null {
  const identity = walletNearMatchIdentity(smsKey);
  const event = parsedTransactionReviewEvent(p) ?? parsedObligationReviewEvent(p);
  if (!identity || !event || !Number.isSafeInteger(p.smsTs)) return null;
  const review = prepareUniversalReviewAlert({
    ...identity,
    observedAt: p.smsTs!,
    channel: p.channel === 'push' ? 'push' : p.captureSource === 'shortcut' ? 'shortcut' : 'inbox',
    // This version's own question. The next read must not take it for one an older version left behind, and add the payment.
    parserVersion: PARSER_VERSION,
    event,
  });
  // Confirmed, it is still a tap that looks for its bank alert (review-promotion.ts deliveryOf).
  const sourcePackage = walletPackageOf(p);
  return review && sourcePackage ? { ...review, sourcePackage, sourceClass: 'play-finance' } : review;
}

function walletNearMatchReview(
  p: ScannedSms,
  smsKey: string,
  walletTransactionId: string,
  attentionReason: 'possible-apple-pay-duplicate' | 'possible-same-payment' = 'possible-apple-pay-duplicate',
): UniversalReviewAlert | null {
  const review = messageReview(p, smsKey);
  return review ? { ...review, attentionReason, walletTransactionId } : null;
}

/** Marks a guard entry that is a question in Review, not a row. */
const ASKED_PREFIX = 'review:';
/** What a possible same payment says, as the guard compares it with the next copy of its message. */
function askedPayment(item: ReviewEntry, currency: string | undefined): DuplicateCandidate | null {
  if (!isSamePaymentReview(item) || !isUniversalReviewAlert(item)) return null;
  const { amount, direction, instrument, merchant, transactionDate } = item.event;
  if (!amount.value || amount.value.currency !== currency || !Number.isSafeInteger(Number(amount.value.minorUnits))) return null;
  return {
    id: `${ASKED_PREFIX}${item.id}`,
    date: transactionDate.value ?? toISODate(new Date(item.observedAt)),
    amountFils: Number(amount.value.minorUnits),
    title: merchant.value ?? '',
    type: direction === 'credit' ? 'income' : 'expense',
    smsKey: canonicalCaptureSourceKey(item.sourceKey, item.observedAt),
    ts: item.observedAt,
    channel: item.channel === 'push' ? 'push' : 'inbox',
    ...(isWalletTapReview(item) ? { walletTap: true } : {}),
    eventKind: 'transaction',
    ...(instrument.value?.last4 ? { captureInstrument: {
      last4: instrument.value.last4, kind: instrument.value.kind === 'account' ? 'account' as const : 'unknown' as const } } : {}),
  };
}

/**
 * The post-transaction balance/limit an alert states, for duplicate evidence
 * only. The parser's snapshot when it read one; otherwise the bare figure
 * after an "Avl. card bal is 14939.05" label, which names no currency and so
 * never becomes a snapshot. Two otherwise identical alerts stating different
 * figures here are two movements (dedupe.ts statedBalanceFils).
 */
function statedBalanceOf(p: ScannedSms): { statedBalanceFils?: number; alertOnlyBalance?: boolean } {
  if (p.snapshotFils != null && p.snapshotKind && Number.isSafeInteger(p.snapshotFils)) {
    return { statedBalanceFils: p.snapshotFils, alertOnlyBalance: p.snapshotKind !== 'balance' || p.card?.kind === 'credit' };
  }
  const fils = statedBalanceInText(p.raw);
  return fils !== undefined ? { statedBalanceFils: fils, alertOnlyBalance: true } : {};
}

/**
 * Turns parsed messages into a single importable batch:
 * maps card hints to accounts (auto-creating unseen cards), skips duplicates,
 * converts card payments to transfers, and statements to card dues.
 */
export function buildImportPlan(
  parsed: ScannedSms[],
  state: AppState,
  newestTs: number,
  today: Date = new Date(),
  /**
   * Messages this same scan read and the parser refused as declines. Optional
   * and last on purpose: `today` predates it and several callers pass it
   * positionally, and the two capture pipes that cannot supply declines (the
   * relay, which never sees a body, and the onboarding scan, which runs
   * against an empty ledger) are correct with the default.
   */
  declined: DeclinedSms[] = [],
  /**
   * Earlier marked rows the scan's balances proved or contradicted
   * (ScanResult.proofOutcomes): a "Checking" row is confirmed, or a
   * "Checking" or balance-proven row is removed and the person told.
   */
  proofOutcomes: ProofOutcome[] = [],
  /**
   * Wafra started this re-read by itself after an update, so what the person
   * deleted stays deleted (AppState.deletedCaptures). A re-read the person
   * asks for leaves this out: it brings everything back, which is the only way
   * to recover a card deleted by mistake.
   */
  automaticReread = false,
): ImportPlan {
  // A phone wallet's alert and the bank's alert for the same tap are one purchase.
  const taps = state.hydrated ? pairWalletTaps(parsed, state) : null;
  if (taps) {
    // A second tap whose own bank alert is here is no longer asked about: that alert must not be taken for the question's other copy.
    const closing = new Set(taps.told.flatMap(({ question }) => question ?? []));
    const ledger = taps.ledger === state.transactions && !closing.size ? state : { ...state, transactions: taps.ledger,
      ...(closing.size ? { reviewTray: { ...state.reviewTray, pending: state.reviewTray.pending.filter((item) => !closing.has(item)) } } : {}) };
    return settleWalletTaps(planImport(taps.rows, ledger, newestTs, today, declined, proofOutcomes, automaticReread), taps, state);
  }
  return planImport(parsed, state, newestTs, today, declined, proofOutcomes, automaticReread);
}

function planImport(
  parsed: ScannedSms[],
  state: AppState,
  newestTs: number,
  today: Date,
  declined: DeclinedSms[],
  proofOutcomes: ProofOutcome[],
  automaticReread: boolean,
): ImportPlan {
  // Source-free iOS history cannot recover a lost issuer from the sender
  // later. Resolve banks in the batch's proven money system, just as Android
  // does after detecting its inbox market. Do not change device preferences.
  const currency = parsed[0]?.currency;
  const market = currency === 'AED' ? 'AE' : currency === 'SAR' ? 'SA' : undefined;
  if (state.hydrated && market && market !== getActiveMarket().id &&
      parsed.every((row) => row.currency === currency)) {
    const plan = withMarketPackForParsing(market, () =>
      buildImportPlanInMarket(parsed, state, newestTs, today, declined, proofOutcomes, automaticReread));
    if (!plan) throw new ImportMoneyError();
    return plan;
  }
  return buildImportPlanInMarket(parsed, state, newestTs, today, declined, proofOutcomes, automaticReread);
}

function buildImportPlanInMarket(
  parsed: ScannedSms[],
  state: AppState,
  newestTs: number,
  today: Date,
  declined: DeclinedSms[],
  proofOutcomes: ProofOutcome[] = [],
  automaticReread = false,
): ImportPlan {
  // An unhydrated store is not an empty ledger, it is an unknown one — and
  // every duplicate check below is a lookup against `state.transactions`.
  //
  // A user pulled to refresh while AsyncStorage was still loading and the
  // screen was showing zeros. Nothing matched anything, so the whole inbox
  // imported as new; hydration then landed and restored the rows that were
  // already there, on top of the copies just made. Their entire history
  // doubled. The auto-import on Home waits for hydration; pull-to-refresh did
  // not, and neither did the manual importer, so the guard belongs here where
  // every caller has to pass through it.
  if (!state.hydrated) return emptyPlan();

  // An empty incremental read must not rebuild every full-history identity
  // index just to persist its watermark. There are no monetary decisions here.
  if (parsed.length === 0 && declined.length === 0 && proofOutcomes.length === 0) {
    const plan = emptyPlan();
    plan.batch.lastScanTs = newestTs;
    return plan;
  }

  // An Android provider ID without its original timestamp is not portable
  // identity. Refuse the whole input before money, snapshots or cursor effects.
  if ([...parsed, ...declined].some((row) => row.sourceEventId &&
    !isUsableCaptureSourceIdentity(`h${row.sourceEventId}`, row.smsTs))) {
    throw new Error('Native message identity requires a valid original timestamp');
  }
  // Strip untrusted optional evidence before any matching, including the
  // protection for user-edited rows. Keep the original batch intact for retries.
  let originalByClean: Map<ScannedSms, ScannedSms> | undefined;
  for (let i = 0; i < parsed.length; i++) {
    const row = parsed[i];
    if (!invalidBalanceComparison(row)) continue;
    if (!originalByClean) {
      originalByClean = new Map();
      parsed = parsed.slice();
    }
    const { captureBalanceKey: _discard, ...clean } = row;
    originalByClean.set(clean, row);
    parsed[i] = clean;
  }
  const sourceIdentityMatchable = (row: Transaction): boolean =>
    isUsableCaptureSourceIdentity(row.smsKey, row.ts);
  let matchableTransactionsCache: Transaction[] | null = null;
  const matchableTransactions = (): Transaction[] => {
    matchableTransactionsCache ??= state.transactions.filter(sourceIdentityMatchable);
    return matchableTransactionsCache;
  };

  // Currency survives transport as a parser fact. Validate it before account
  // resolution, snapshots, dedupe or healing can change the ledger. Empty
  // ledgers require one explicit launch currency; a mixed batch proves none.
  const storedMoney = migrateLegacyLedgerMoney(state);
  const currencies = new Set(parsed.map((row) => row.currency));
  const singleCurrency = currencies.size === 1 ? [...currencies][0] : undefined;
  const importMoney = storedMoney ?? (singleCurrency ? ledgerMoneySpec(singleCurrency) : null);
  const acceptsImportedMoney = importMoney !== null && ledgerMoneyMatchesCurrentMetadata(importMoney);
  const validMoney = (row: ScannedSms): boolean => acceptsImportedMoney && row.currency === importMoney!.currency &&
    Number.isSafeInteger(row.amountFils) && row.amountFils > 0 &&
    (row.minDueFils == null || (Number.isSafeInteger(row.minDueFils) && row.minDueFils >= 0)) &&
    (row.snapshotFils == null || Number.isSafeInteger(row.snapshotFils));
  if (parsed.some((row) => !validMoney(row))) throw new ImportMoneyError();

  // A full-history scan surfaces statements from years back; only dues still
  // near their pay-by date are live obligations worth tracking.
  const staleDueCutoff = toISODate(new Date(today.getTime() - 45 * 86400000));
  // Three fingerprints, because the same transaction can reach us through
  // three capture channels. See dedupe.ts for why one is not enough.
  const protectedEditedPushConsumed = new Set<string>();
  const protectedReplacementCandidates: DuplicateCandidate[] = [];
  // The generalized duplicate guard builds several complete-ledger indexes
  // (title/time, exact source, cross-channel, statement overlap, card-payment
  // sides). A parser backfill whose exact provider identity already exists does
  // not need any of them. Keep the heavy structure lazy so the common history
  // repair path can heal exact rows without duplicating a 10k+ ledger into
  // temporary Maps on every durable page.
  let guardCache: ReturnType<typeof duplicateGuard> | null = null;
  const guard = (alert?: DuplicateCandidate): ReturnType<typeof duplicateGuard> => {
    if (!guardCache) {
      guardCache = duplicateGuard(matchableTransactions(), true, {
        parserVersion: PARSER_VERSION,
        // This is the final candidate after overrides and account discovery.
        // Keep the full guard for files, repayments, repairs and mixed batches.
        singleAlert: alert && parsed.length === 1 && !declined.length && !proofOutcomes.length &&
          alert.eventKind === 'transaction' && !isStatementCaptureSource(alert.captureSource)
          ? alert : undefined,
        // Cross-file statement overlap needs a resolved source account; a
        // bank name or an unassigned holding cannot establish ownership.
        accountBankIdentity: (accountId) => {
          const bankName = state.accounts.find((account) => account.id === accountId)?.bankName ??
            bankNames[accountId];
          return bankName ? bankIdentityForName(bankName) : undefined;
        },
        unresolvedAccount: (accountId) =>
          accountId === UNASSIGNED_TRANSACTION_ACCOUNT_ID || accountId === UNASSIGNED_INCOME_ACCOUNT_ID ||
          isUnassignedTransferAccount(accountId),
        // A bank-account statement row may meet the debit-card alert for the
        // same purchase; this says which side of that pair an account is.
        accountInstrument: (accountId) => {
          const account = accountAtRef(accountId);
          if (!account) return undefined;
          if (account.kind === 'bank') return 'account';
          if (account.kind !== 'card') return undefined;
          return effectiveCardType(accountId, account) ?? 'card';
        },
      });
      for (const id of protectedEditedPushConsumed) guardCache.consume(id);
      for (const candidate of protectedReplacementCandidates) guardCache.add(candidate);
      // Asked about from the bank app's notice, then its text arrives: one question, not two.
      for (const item of samePaymentReviews) {
        const asked = askedPayment(item, importMoney?.currency);
        if (asked) guardCache.add(asked);
      }
    }
    return guardCache;
  };
  const samePaymentReviews = (state.reviewTray?.pending ?? [])
    .filter((item) => isSamePaymentReview(item) && item.expiresAt > today.getTime());
  // A source-stated bank name is independent of the ledger currency/market.
  // The old active-pack lookup discarded HSBC in SAR ledgers and every named
  // bank outside the launch packs, so the same receipt could not heal/reconcile.
  // This is explicit structured evidence only; an unknown sender is not a bank.
  const bankFromHint = (p: ScannedSms): ReturnType<typeof bankFromName> => {
    const name = p.bankHint?.trim();
    if (!name || name.length > 120 || /[\u0000-\u001f\u007f]/.test(name)) return null;
    return bankBrandForName(name) ?? { name, color: colorForHint(p.card?.last4 ?? '0000') };
  };
  const captureInstrumentOf = (p: ScannedSms): CaptureInstrument | undefined => {
    if (!p.card) return undefined;
    const bank = bankFromHint(p) ?? bankFromSender(p.sender);
    return {
      last4: p.card.last4,
      kind: p.card.kind,
      ...(bank ? { bankIdentity: bankIdentityForName(bank.name) } : {}),
    };
  };
  /**
   * Statement-upload provenance for dedupe: the relay's upload id (validated)
   * and the bank the statement itself named. Empty for every other capture.
   */
  const statementFactsOf = (p: ScannedSms): Pick<DuplicateCandidate, 'statementImportId' | 'statementRowIndex' | 'statementBank'> => {
    const statementImportId = statementUploadOf(p);
    if (!statementImportId) return {};
    const bank = bankFromHint(p);
    return { statementImportId,
      ...(statementRowKey(p) ? { statementRowIndex: p.statementRowIndex } : {}),
      ...(bank ? { statementBank: bankIdentityForName(bank.name) } : {}) };
  };
  /**
   * A statement row may take an existing row's identity only when that row is
   * not a statement row from another upload: two uploads restart their relay
   * clock at midday, so a shared `s{ts}-{amount}` there is a collision between
   * different rows, not a re-read of one. The duplicate guard pairs those.
   */
  const sameStatementUploadOrNone = (prior: Transaction | undefined, p: ScannedSms): Transaction | undefined => {
    if (!prior) return undefined;
    const incomingRow = statementRowKey(p);
    const priorRow = statementRowKey(prior);
    if (incomingRow && priorRow) {
      if (incomingRow !== priorRow) return undefined;
      const incomingType = p.kind === 'cardPayment' ? 'income' : p.type;
      if ((!prior.userEdited && (prior.date !== p.date || prior.amountFils !== p.amountFils || prior.type !== incomingType ||
          !compatibleCaptureInstrument(prior.captureInstrument, captureInstrumentOf(p)) ||
          conflictingStatementTransfers(prior.transferEvidence, p.transferEvidence) ||
          (p.snapshotKind === 'balance' && p.card?.kind !== 'credit' && p.snapshotFils != null &&
            prior.statedBalanceFils != null && p.snapshotFils !== prior.statedBalanceFils))) ||
          (!prior.userEdited && !prior.titleEdited && !statementDescriptorsAgree(prior.title, p.merchant))) {
        throw new Error('Statement row identity conflicts with stored financial facts');
      }
    }
    // A file's synthetic midday clock cannot identify a live message. A
    // retained provider identity may legitimately have been bound to a file
    // row by the one-to-one statement matcher on an earlier import.
    if (p.sourceEventId && prior.smsKey === canonicalCaptureSourceKey(`h${p.sourceEventId}`, p.smsTs)) return prior;
    return fromDifferentStatementUploads(prior, p) ||
      isStatementCaptureSource(prior.captureSource) !== isStatementCaptureSource(p.captureSource)
      ? undefined : prior;
  };
  let protectedEditedPushIndex: Map<string, Transaction[]> | null = null;
  const editedPushKey = (date: string, amountFils: number, type: Transaction['type']) =>
    `${date}|${amountFils}|${type}`;
  const protectedEditedPushFor = (p: ScannedSms, date: string): Transaction | undefined => {
    if (p.channel === 'push' || isStatementCaptureSource(p.captureSource) || !Number.isFinite(p.smsTs)) return undefined;
    if (!protectedEditedPushIndex) {
      const index = new Map<string, Transaction[]>();
      for (const row of state.transactions) {
        if (row.source !== 'sms' || row.viaPush !== true || row.userEdited !== true ||
          isStatementCaptureSource(row.captureSource) || !Number.isFinite(row.ts)) continue;
        // Wallet rows bind only through applePayWalletPriorFor's strict rule, and taps through wallet-tap-pairs.ts.
        if (isApplePayWalletRow(row) || row.walletTap) continue;
        const key = editedPushKey(row.date, row.amountFils, row.type);
        const rows = index.get(key);
        if (rows) rows.push(row);
        else index.set(key, [row]);
      }
      protectedEditedPushIndex = index;
    }
    const incomingInstrument = captureInstrumentOf(p);
    const incomingClock = textClockOf(p);
    let best: Transaction | undefined;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const row of protectedEditedPushIndex.get(editedPushKey(date, p.amountFils, p.type)) ?? []) {
      if (protectedEditedPushConsumed.has(row.id)) continue;
      if (conflictingAlertBalances(row, p)) continue;
      if (!compatibleCaptureInstrument(row.captureInstrument, incomingInstrument)) continue;
      // A user's category/account edit does not erase the alert's evidence.
      // Different stated instants are different purchases, even when their
      // notifications and SMS arrive inside the same two-minute window.
      if (Number.isSafeInteger(row.textClock) && incomingClock !== undefined &&
        row.textClock !== incomingClock) continue;
      if (row.titleEdited !== true && !sameMerchantCapture(row.title, p.merchant)) continue;
      if (anotherTap(tapOf(row), tapOf(p))) continue;
      const distance = Math.abs(row.ts! - p.smsTs!);
      if (distance > 120_000 || distance >= bestDistance) continue;
      best = row;
      bestDistance = distance;
    }
    return best;
  };
  /**
   * The one reviewed Apple Pay (Wallet) row a later bank SMS describes.
   *
   * Wallet's observation UUID cannot identify the bank's message, so this is
   * the only path that may attach an SMS to a Wallet review decision. Every
   * fact must be proven and unambiguous: an outgoing card purchase with an
   * explicit card kind and issuer, exactly one compatible stored card that
   * explicitly matches both and is the account the user chose, the same
   * amount within two minutes, and exactly one unbound Wallet row satisfying
   * all of it. Outside the reviewed UAE and Saudi formats (`bestEffort`) few
   * banks state the kind and the issuer; there the card's digits stand for
   * them, as they do on Android (wallet-tap-pairs.ts), and what is stated must
   * still agree. The shop text is not compared: a bank's descriptor rarely
   * equals Wallet's merchant name, and the same card, amount and two minutes
   * already say it is one purchase. Two Wallet rows that both fit, or
   * anything less, is not bound: the alert asks in Review (walletNearMatchFor)
   * or stays a separate purchase; a visible duplicate is recoverable, a
   * swallowed charge is not.
   *
   * Since the shop text no longer chooses, two bank texts in the same batch
   * that name different shops and both fit one Wallet row are one purchase
   * too many for it: neither is bound and both ask (contestedWalletRows).
   * Which of them is the tap's own text cannot be told, and binding whichever
   * came first would leave the other asking about a purchase that is not its
   * own. Texts with the same shop text keep the earlier behaviour (the first
   * binds); they are one message delivered twice, or two purchases at one
   * shop, and the duplicate rules above already tell those apart. Only texts
   * that themselves fit (card kind and issuer stated, within two minutes)
   * contest, and only within one batch: a text read in a later batch, or one
   * 2 to 10 minutes away, finds the row bound and asks.
   * The binding moves identity only; the user's title, account, category
   * and date are preserved by promoteMatchedHistory for edited rows.
   */
  const boundWalletRows = new Set<string>();
  let walletRowsCache: Transaction[] | null = null;
  /** The unbound Wallet rows a bank text fits on every count but "exactly one". */
  const walletRowsFitting = (p: ScannedSms, ignoreBound: boolean): Transaction[] => {
    if (p.kind !== 'transaction' || p.channel === 'push' || p.type !== 'expense' || !Number.isFinite(p.smsTs) ||
      p.transferHint) return [];
    // A statement row's clock is synthetic; it pairs through the statement rules.
    if (isStatementCaptureSource(p.captureSource)) return [];
    if (!p.card || p.card.kind === 'account') return [];
    walletRowsCache ??= matchableTransactions().filter(isApplePayWalletRow);
    if (walletRowsCache.length === 0) return [];
    const instrument = captureInstrumentOf(p);
    if (!instrument?.last4) return [];
    const cardKind = p.card.kind === 'unknown' ? undefined : p.card.kind;
    // A UAE or Saudi bank says credit or debit and is known by its sender. Elsewhere "card ending 1234" is often all.
    const proven = !p.bestEffort;
    if (proven && (!cardKind || !instrument.bankIdentity)) return [];
    // Count every stored card this suffix could still be; only an explicit
    // different kind or issuer rules one out.
    const compatibleCards = state.accounts.filter((account) =>
      account.kind === 'card' && account.last4 === instrument.last4 &&
      (account.cardType === undefined || cardKind === undefined || account.cardType === cardKind) &&
      (account.bankName === undefined || !instrument.bankIdentity || bankIdentityForName(account.bankName) === instrument.bankIdentity));
    if (compatibleCards.length !== 1) return [];
    const card = compatibleCards[0];
    if (proven && (card.cardType !== cardKind || card.bankName === undefined)) return [];
    return walletRowsCache.filter((row) =>
      (ignoreBound || !boundWalletRows.has(row.id)) &&
      row.type === 'expense' &&
      row.accountId === card.id &&
      saidAmount(row, p.amountFils) &&
      Number.isFinite(row.ts) && Math.abs(row.ts! - p.smsTs!) <= 120_000 &&
      compatibleCaptureInstrument(row.captureInstrument, instrument));
  };
  let contestedWalletRowsCache: Set<string> | null = null;
  const contestedWalletRows = (): Set<string> => {
    if (contestedWalletRowsCache) return contestedWalletRowsCache;
    const shopsByRow = new Map<string, Set<string>>();
    for (const p of parsed) {
      const fitting = walletRowsFitting(p, true);
      if (fitting.length !== 1) continue;
      // A text that is already a row is only being read again; it claims nothing.
      const key = smsKeyOf(p);
      if (key && compatiblePrior(key, p)) continue;
      const shops = shopsByRow.get(fitting[0].id) ?? new Set<string>();
      shops.add((p.merchant ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('en-US'));
      shopsByRow.set(fitting[0].id, shops);
    }
    contestedWalletRowsCache = new Set([...shopsByRow].filter(([, shops]) => shops.size > 1).map(([id]) => id));
    return contestedWalletRowsCache;
  };
  const applePayWalletPriorFor = (p: ScannedSms): Transaction | undefined => {
    const matches = walletRowsFitting(p, false);
    return matches.length === 1 && !contestedWalletRows().has(matches[0].id) ? matches[0] : undefined;
  };
  /**
   * An unbound Wallet row this bank alert may describe although the strict
   * rule above refused to bind it: realistic bank descriptors differ from
   * Wallet's merchant text and SMS delivery can lag by minutes. Prompt-only,
   * so it ignores merchant text, but it still requires the same amount, an
   * outgoing purchase, a ten-minute clock, and either the same resolved
   * account or a card suffix that nothing explicitly contradicts. Bank
   * Messages (native SMS or the relayed Shortcut Message) and bank-app
   * notifications qualify; statement files keep their own duplicate rules.
   */
  let nearWalletRowsCache: Transaction[] | null = null;
  let reviewDecisionKeysCache: Set<string> | null = null;
  const reviewDecisionKeys = (): Set<string> => {
    // A pending review past its expiry that no prune has turned into a
    // tombstone yet is still the user's open decision, not a free alert.
    reviewDecisionKeysCache ??= new Set([
      ...(state.reviewTray?.tombstones ?? [])
        .filter((entry) => entry.expiresAt > today.getTime())
        .map((entry) => canonicalCaptureSourceKey(entry.sourceKey)),
      ...(state.reviewTray?.pending ?? [])
        .filter((entry) => entry.expiresAt <= today.getTime())
        .map((entry) => canonicalCaptureSourceKey(entry.sourceKey)),
    ]);
    return reviewDecisionKeysCache;
  };
  const walletNearMatchFor = (p: ScannedSms, accountId: string | null, smsKey: string): Transaction | undefined => {
    if (p.kind !== 'transaction' || p.type !== 'expense' || p.transferHint ||
      !Number.isFinite(p.smsTs)) return undefined;
    if (p.captureSource !== undefined && p.captureSource !== 'shortcut') return undefined;
    // A review must outlive planning by at least a day. An older alert keeps
    // the previous visible posting rather than an already-expiring review,
    // unless Review still holds a decision for this exact Message (Already
    // recorded, dismissed or expired unreviewed): honour it, never re-post.
    if (p.smsTs! <= today.getTime() - REVIEW_ALERT_TTL_MS + 86_400_000 &&
      !reviewDecisionKeys().has(canonicalCaptureSourceKey(smsKey, p.smsTs))) return undefined;
    // Unbound Wallet rows plus Wallet rows already confirmed against one of
    // this purchase's alerts: its other alert must still ask, not post.
    nearWalletRowsCache ??= matchableTransactions().filter((row) =>
      isApplePayWalletRow(row) || (row.source === 'sms' && row.walletBound === true));
    if (nearWalletRowsCache.length === 0) return undefined;
    const instrument = captureInstrumentOf(p);
    const suffixCompatible = (row: Transaction): boolean => {
      if (!instrument) return false;
      const account = existingAccountById.get(row.accountId);
      if (!account || account.kind !== 'card' || account.last4 !== instrument.last4) return false;
      if (instrument.kind !== 'unknown' && (instrument.kind === 'account' ||
        (account.cardType !== undefined && account.cardType !== instrument.kind))) return false;
      return !instrument.bankIdentity || account.bankName === undefined ||
        bankIdentityForName(account.bankName) === instrument.bankIdentity;
    };
    return nearWalletRowsCache.find((row) =>
      !boundWalletRows.has(row.id) &&
      row.type === 'expense' &&
      saidAmount(row, p.amountFils) &&
      Number.isFinite(row.ts) && Math.abs(row.ts! - p.smsTs!) <= WALLET_NEAR_MATCH_MS &&
      // null: any account (a cheap pre-check before account resolution).
      (accountId === null || row.accountId === accountId || suffixCompatible(row)) &&
      compatibleCaptureInstrument(row.captureInstrument, instrument));
  };
  const walletNearMatches: WalletNearMatch[] = [];
  /**
   * A payment typed in by hand and then read from its message: "Lunch 25.00"
   * on Cash, and that day the bank's "25.00 at POTBELLY". A typed row has no
   * clock and any account, so only the amount, the side and the day (the one
   * the message states, or the one it came) can agree. That proves nothing:
   * the person is asked, once for each message that could be it.
   */
  let typedRowsCache: Map<string, Transaction[]> | null = null;
  const typedRowKey = (date: string, amountFils: number, type: Transaction['type']) => `${date}|${amountFils}|${type}`;
  const askedTypedRows = new Set(samePaymentReviews.map((item) => item.walletTransactionId));
  /** Typed rows this scan found the message of, by its own name. */
  const toldTypedRows = new Set<string>();
  const typedRowFor = (p: ScannedSms, date: string, accountId: string): Transaction | undefined => {
    if (!Number.isFinite(p.smsTs) || (p.captureSource !== undefined && p.captureSource !== 'shortcut')) return undefined;
    if (!typedRowsCache) {
      typedRowsCache = new Map();
      for (const row of state.transactions) {
        if (!isUntoldTypedRow(row)) continue;
        const key = typedRowKey(row.date, row.amountFils, row.type);
        typedRowsCache.set(key, [...(typedRowsCache.get(key) ?? []), row]);
      }
    }
    if (typedRowsCache.size === 0) return undefined;
    const rows = [...new Set([date, toISODate(new Date(p.smsTs!))])]
      .flatMap((day) => typedRowsCache!.get(typedRowKey(day, p.amountFils, p.type)) ?? [])
      .filter((row) => !toldTypedRows.has(row.id));
    // Two coffees typed and two messages: one question about each.
    const free = rows.filter((row) => !askedTypedRows.has(row.id));
    return free.find((row) => row.accountId === accountId) ?? free[0] ?? rows[0];
  };
  /**
   * The rows another app's notice may be about, or that the bank's text may
   * be about after it: PayPal's "Zalando 23.40" and the bank's "-23,40 EUR
   * PayPal Europe" (notice-copies.ts). A row stands for one text, and for one
   * notice of each app.
   */
  interface ToldRow {
    told: ToldPayment;
    stored?: Transaction;
    posting?: Omit<Transaction, 'id'>;
    candidate: DuplicateCandidate | null;
    heard: Heard;
    /** The other alerts of this scan that joined it. */
    also?: ToldPayment[];
  }
  let toldRowsCache: Map<string, ToldRow[]> | null = null;
  const readsNotices = parsed.some((p) => p.channel === 'push' && p.kind === 'transaction');
  /** "Ana received your £20": also a second text may be about a payment that is there. */
  const readsArrivals = parsed.some((p) => p.reachedPayee && p.kind === 'transaction');
  const homeBank = (app: string | undefined): boolean => app !== undefined &&
    (importMoney?.currency === 'AED' || importMoney?.currency === 'SAR') && detectLaunchMarketFromSender(app) !== null;
  /** The app a notice came from, where one app tells of a payment once. The alerts of a UAE or Saudi bank keep their own rules. */
  const tellerOf = (p: ScannedSms): string | undefined => {
    const app = p.channel === 'push' && !p.walletTap ? noticeAppOf(p) : undefined;
    return homeBank(app) ? undefined : app;
  };
  const heardBy = (row: Transaction): Heard => guard().heardOf(row.id) ?? heardOf(row);
  const toldBy = (p: ScannedSms): ToldPayment => {
    const app = p.channel === 'push' ? noticeAppOf(p) : undefined;
    return { at: p.smsTs!, clock: textClockOf(p), notice: p.channel === 'push', app, title: p.merchant, card: captureInstrumentOf(p), tap: tapOf({ ...p, ts: p.smsTs }),
      processor: p.viaProcessor, words: `${p.raw ?? ''} ${p.merchant}`, transfer: p.transferHint === true, out: p.type === 'expense', arrived: p.reachedPayee, homeBank: homeBank(app) };
  };
  // A title the person typed does not say at which shop the phone was tapped.
  const toldByRow = (row: Transaction): ToldPayment => ({
    at: row.ts!, clock: row.textClock, notice: row.viaPush === true, app: row.viaPush ? appsOf(row)[0] : undefined, title: row.walletTap && row.titleEdited ? '' : row.title, processor: row.viaProcessor, tap: tapOf(row),
    words: row.title, card: row.captureInstrument, transfer: row.isTransfer === true, out: row.type === 'expense', homeBank: homeBank(row.viaPush ? appsOf(row)[0] : undefined),
    renamed: row.titleEdited, edited: row.userEdited || row.transferDecision !== undefined,
  });
  const toldRows = (): Map<string, ToldRow[]> => {
    if (toldRowsCache) return toldRowsCache;
    toldRowsCache = new Map();
    const amounts = new Set(parsed.map((p) => p.amountFils));
    for (const row of matchableTransactions()) {
      // The amount the person corrected is not what the other app says.
      const said = [...new Set([row.amountFils, announcedAmount(row)])].filter((amount) => amounts.has(amount));
      if (said.length === 0 || row.source !== 'sms' || !Number.isFinite(row.ts) || !(readsNotices || readsArrivals || row.viaPush === true) ||
        row.walletBound || row.cardPaymentSide || isApplePayWalletRow(row) || isStatementCaptureSource(row.captureSource)) continue;
      const told: ToldRow = { stored: row, candidate: null, heard: heardBy(row), told: toldByRow(row) };
      for (const amountFils of said) noteTold(told, { amountFils, type: row.type });
    }
    return toldRowsCache;
  };
  const noteTold = (row: ToldRow, { amountFils, type }: Pick<Transaction, 'amountFils' | 'type'>): void => {
    const key = `${amountFils}|${type}`;
    toldRows().set(key, [...(toldRows().get(key) ?? []), row]);
  };
  /** Stored rows this scan found the text of, and the card it names. "TfL £4.50" twice in a minute: the second text is the second ticket. */
  const gotText = new Map<string, CaptureInstrument | undefined>();
  const noticeCopyFor = (p: ScannedSms): { row: ToldRow; how: NoticeCopy } | undefined => {
    if (!Number.isFinite(p.smsTs) || isStatementCaptureSource(p.captureSource)) return undefined;
    const told = toldBy(p);
    const app = tellerOf(p);
    const copies = (toldRows().get(`${p.amountFils}|${p.type}`) ?? []).flatMap((row) => {
      // One arrival for each transfer: the next one is about the next.
      const arrival = [row.told, ...(row.also ?? [])].some((first) => first.arrived && told.arrived) ? null : arrivalOf(row.told, told);
      if (arrival) return [{ row, how: arrival, apart: alertsApart(row.told, told) }];
      const { apps, notices, text } = row.heard;
      const id = row.stored?.id ?? '';
      if (!told.notice && (text || gotText.has(id))) return [];
      // One app pays: PhonePe's notice is not about what Google Pay paid.
      if (app && paysByUpi(app) && apps.some((known) => known !== app && paysByUpi(known))) return [];
      // Two texts are two payments, and so are two notices of one app. Its second one may only say that the money has arrived.
      // A slow text is compared with PhonePe's notice, not with that of the bank's app beside it.
      const by = told.notice ? apps.find((known) => known === app) : row.told.notice ? apps.find(makesPayments) : undefined;
      // The bank's app told of this row too. Its text may write the shop differently, and "Boots" may be another payment: the person says.
      const beside = !told.notice && notices.some((at) => at !== row.told.at && Math.abs(at - told.at) <= NOTICE_AND_TEXT_MS);
      return [row.told, ...(by && by === app ? [] : row.also ?? [])].flatMap((first) => {
        const card = first.card ?? gotText.get(id);
        const how = noticeCopy({ ...first, card, ...(by && first === row.told ? { notice: true, app: by } : {}) }, told) ??
          (beside && compatibleCaptureInstrument(card, told.card) ? 'maybe' : null);
        const apart = alertsApart(first, told);
        if (how === null) return [];
        if (how === 'maybe' || !told.notice || (app && apps.length > 0) || notices.length <= Number(row.told.notice)) return [{ row, how, apart }];
        // This row has had its other notice, and nobody knows of which app: one more is for the person to say, within the minute.
        return apart <= TWO_NOTICES_MS ? [{ row, how: 'maybe' as const, apart }] : [];
      });
    });
    return copies.sort((a, b) => NOTICE_COPY_ORDER.indexOf(a.how) - NOTICE_COPY_ORDER.indexOf(b.how) || a.apart - b.apart)[0];
  };
  /** What a second alert teaches a stored row. The store keeps one patch for a row, so it joins the scan's own at the end. */
  const taught: TxHealUpdate[] = [];
  /** Where the money went, from the one alert that says it. What the bank's text called a transfer is that purchase. */
  const shopFrom = (p: ScannedSms, row: Pick<Transaction, 'isTransfer' | 'accountId'>): Partial<TxHealUpdate> => ({
    title: p.merchant, category: p.categoryGuess, ...viaProcessorOf(p), ...cardPurchaseOf(p),
    ...(row.isTransfer && !p.transferHint ? { isTransfer: false,
      ...(isUnassignedTransferAccount(row.accountId) ? { accountId: UNASSIGNED_TRANSACTION_ACCOUNT_ID } : {}) } : {}),
  });
  /** Gives a row what another alert about it says better: one of this scan at once, a stored one at the end. */
  const teach = ({ stored, posting }: Pick<ToldRow, 'stored' | 'posting'>, shop: boolean, lesson: Partial<TxHealUpdate>): void => {
    if (posting) {
      if (shop) { delete posting.viaProcessor; delete posting.cardPurchase; }
      if (lesson.isTransfer === false) delete posting.transferEvidence;
      Object.assign(posting, lesson);
    } else if (stored && !stored.userEdited && !stored.transferDecision) {
      taught.push({ id: stored.id, ...lesson, ...(shop ? { clearLogoMarkers: true as const } : {}), ...(lesson.isTransfer === false ? { clearTransferEvidence: true as const } : {}) });
    }
  };
  /**
   * The bank's text said "A/c debited thru UPI", and PhonePe's notice of the
   * same minute says "Kumar Stores". The text made the row; the shop is from
   * the notice, and its key stays on the row so that no re-read takes it back.
   */
  const teachShopOf = (p: ScannedSms, candidate: DuplicateCandidate): void => {
    if (p.channel !== 'push' || !Number.isFinite(p.smsTs)) return;
    const row = (toldRows().get(`${p.amountFils}|${p.type}`) ?? [])
      .filter(({ told }) => !told.notice && alertsApart(told, { at: p.smsTs! }) <= SAME_EVENT_MS && aloneNamesShop({ title: p.merchant, transfer: p.transferHint === true }, told))
      .sort((a, b) => alertsApart(a.told, { at: p.smsTs! }) - alertsApart(b.told, { at: p.smsTs! }))[0];
    if (!row || row.stored?.titleEdited) return;
    teach(row, true, shopFrom(p, row.stored ?? row.posting!));
    row.told = { ...row.told, title: p.merchant };
    noteAbsorbed({ targetId: row.stored?.id ?? null, candidate: row.candidate, told: true }, candidate);
  };
  /** A payment whose booking may still come (booked-payments.ts). */
  interface OpenPayment {
    told: ToldPayment;
    money: Pick<Transaction, 'amountFils' | 'originalCurrency' | 'originalAmountMinor' | 'fxSource'>;
    stored?: Transaction;
    posting?: Omit<Transaction, 'id'>;
    candidate: DuplicateCandidate | null;
    /** A phone wallet's own word, and no bank has spoken of the payment yet. */
    tap: boolean;
    /** Another alert of this scan may be its booking, and the person will say. A sure one still finds it. */
    asked?: true;
  }
  // UAE and Saudi banks book nothing days later. Their text may only be slow. Nor does a card's approval come days after the tap.
  const SLOW_TEXT_MS = 2 * 60 * 60_000;
  const tapWaitsMs = importMoney?.currency === 'AED' || importMoney?.currency === 'SAR' ? SLOW_TEXT_MS : BOOKED_WITHIN_MS;
  /** An Apple Pay purchase names its card only by the account it was filed under. */
  const cardFiledUnder = (row: Transaction): CaptureInstrument | undefined => {
    const account = existingAccountById.get(row.accountId);
    return account?.kind === 'card' && account.last4 ? { last4: account.last4, kind: account.cardType ?? 'unknown',
      ...(account.bankName ? { bankIdentity: bankIdentityForName(account.bankName) } : {}) } : undefined;
  };
  /**
   * A row as the bank told of it: the person may have written another amount
   * or another name. Every Apple Pay row counts as named by the person, also
   * one that was added by itself, and nearly always it is the shop Apple said.
   */
  const asTold = (row: Transaction): Pick<OpenPayment, 'told' | 'money'> => {
    const applePay = isApplePayWalletRow(row);
    return { told: { ...toldByRow(row), ...(row.titleEdited && !applePay ? { title: '' } : {}), ...(applePay ? { card: row.captureInstrument ?? cardFiledUnder(row) } : {}) },
      money: { ...row, amountFils: announcedAmount(row) } };
  };
  /** A notice's row of before its app was kept. It may be PayPal's, and the bank's word on it still to come. */
  const nameless = (row: Transaction): boolean => row.viaPush === true && !row.noticeApp && !row.unbooked && !row.walletTap &&
    !isApplePayWalletRow(row) && row.ts! > today.getTime() - 3 * BOOKED_WITHIN_MS;
  let openPaymentsCache: OpenPayment[] | null = null;
  const openPayments = (): OpenPayment[] => openPaymentsCache ??= matchableTransactions()
    .filter((row) => row.source === 'sms' && row.type === 'expense' && Number.isFinite(row.ts) &&
      (row.unbooked || row.walletTap || isApplePayWalletRow(row) || nameless(row)))
    .map((row) => { const { told, money } = asTold(row); const old = nameless(row);
      return { told: old ? { ...told, nameless: true as const } : told, money, stored: row, candidate: null, tap: !row.unbooked && !old }; });
  const isOpenFor = (open: OpenPayment): boolean => !open.tap || !open.stored || !boundWalletRows.has(open.stored.id);
  /** Whether an alert is the booking of a payment. One that came with a tap of its own is not about the coffee of an earlier tap. */
  const books = ({ told, money, tap }: Pick<OpenPayment, 'told' | 'money' | 'tap'>, later: ToldPayment, p: ScannedSms): Booking | null => {
    // The phone pays by card, never by transfer.
    if ((p.authorised ? !tap : awaitsBooking(p, later.app)) || (tap && p.transferHint)) return null;
    const exact = sameMoneyOut(money, p);
    if (!(exact || (tap && nearlySameMoney(money, p))) || anotherTap(told.tap, later.tap) || (tap && later.at - told.at > (p.authorised ? SLOW_TEXT_MS : tapWaitsMs))) return null;
    // "Authorised" on Wednesday with no tap; Friday's alert has a tap of its own: it tells of Friday's coffee.
    if (!tap && !told.tap && later.tap && later.at - told.at > SAME_EVENT_MS) return null;
    return bookingOf(told, later, tap);
  };
  /** The payment this alert is the booking of: the oldest one that fits, a sure one before a question. */
  const bookingFor = (p: ScannedSms, within = Number.POSITIVE_INFINITY): { open: OpenPayment; how: Booking } | undefined => {
    if (p.type !== 'expense' || p.walletTap || !Number.isFinite(p.smsTs) || isStatementCaptureSource(p.captureSource) || openPayments().length === 0) return undefined;
    const told = toldBy(p);
    const found = openPayments().filter((open) => isOpenFor(open) && told.at - open.told.at <= within)
      .sort((a, b) => a.told.at - b.told.at)
      .flatMap((open) => { const how = books(open, told, p); return how ? [{ open, how }] : []; });
    return found.find(({ how }) => how === 'booked') ?? found.find(({ open }) => !open.asked);
  };
  const closeOpen = (open: OpenPayment): void => { openPaymentsCache = openPayments().filter((other) => other !== open); };
  const markBooked = (open: OpenPayment): void => {
    closeOpen(open);
    if (open.posting) delete open.posting.unbooked;
    else if (open.stored && !open.tap && !open.told.nameless) taught.push({ id: open.stored.id, unbooked: false });
  };
  /** A booking within two minutes joins its row as a copy (dedupe.ts). That row waits for no other. */
  const markBookedAtOnce = (p: ScannedSms): void => {
    const booking = bookingFor(p, SAME_EVENT_MS);
    if (booking?.how === 'booked') markBooked(booking.open);
  };
  /** The bank's text took this row over, also one the person has edited. It waits for no booking now. */
  const markRowBooked = (id: string, p: ScannedSms): void => {
    const open = p.authorised ? undefined : openPayments().find(({ stored }) => stored?.id === id);
    if (open) markBooked(open);
  };
  /** The bookings that made no row of their own: the row each belongs to, and when and how it was told. */
  interface AnsweredBooking {
    row: OpenPayment; at: number; notice: boolean;
    /** The bank only authorised the payment, and told one way. What it tells both ways may be the next one at that shop. */
    oneWay?: boolean;
    /** It came so soon after the payment that it may be no booking, only a slow word about it: PhonePe's bank, or a bank app that lags its text. */
    early?: Heard;
  }
  let answeredBookingsCache: AnsweredBooking[] | null = null;
  const paysLater = ({ tap, told }: Pick<OpenPayment, 'tap' | 'told'>): boolean => tap || awaitsBooking({ type: 'expense', channel: 'push' }, told.app);
  const answeredBookings = (): AnsweredBooking[] => answeredBookingsCache ??= matchableTransactions().flatMap((row) => {
    if (row.type !== 'expense' || !row.absorbedSmsKeys?.length) return [];
    const all = validAbsorbedSourceKeys(row.absorbedSmsKeys).map((key) => ({ at: Number(/^(?:ha\d+t|s)(\d+)/.exec(key)?.[1]), notice: key.startsWith('s') }));
    const open: OpenPayment = { ...asTold(row), stored: row, candidate: null, tap: row.walletTap === true || isApplePayWalletRow(row) };
    const oneWay = !all.some(({ at, notice }) => notice !== open.told.notice && Math.abs(at - row.ts!) <= SAME_EVENT_MS);
    // One for one: a booking whose other word has come waits for none.
    return all.filter(({ at, notice }) => at - row.ts! > SAME_EVENT_MS && !all.some((other) => other.notice !== notice && Math.abs(other.at - at) <= SAME_EVENT_MS))
      .map(({ at, notice }) => ({ row: open, at, notice, ...(paysLater(open) ? {} : at - row.ts! <= TOLD_TWICE_MS ? { early: heardBy(row) } : { oneWay }) }));
  });
  /** The bank's app and its text told of one booking. The first was answered, so this is not a payment of its own. */
  const bookingCopyFor = (p: ScannedSms): { row: AnsweredBooking['row']; how: Booking } | undefined => {
    const app = p.channel === 'push' ? noticeAppOf(p) : undefined;
    // A new payment by PayPal or PhonePe is no word about the booking of the last one.
    if (p.type !== 'expense' || p.walletTap || !Number.isFinite(p.smsTs) || awaitsBooking(p, app) || makesPayments(app)) return undefined;
    const told = toldBy(p); const teller = { channel: p.channel, app: tellerOf(p) };
    const copy = answeredBookings().find(({ row, at, notice, early }) => {
      if (notice === told.notice || Math.abs(at - told.at) > SAME_EVENT_MS || !sameMoneyOut(row.money, p)) return false;
      // PhonePe's bank has had its word: the next one is the next payment.
      if (appsOf(row.stored ?? {}).some(makesPayments) && heardFrom(early, teller, told.at)) return false;
      // Another shop or another card is another payment, however close: "Costa £4.50", its late notice, and "Boots £4.50".
      const how = bookingOf(row.told, told, row.tap);
      return how === 'booked' || ((how === 'maybe' || (makesPayments(row.told.app) && compatibleCaptureInstrument(row.told.card, told.card))) && !otherShop(row.told.title, told.title));
    });
    if (!copy) return undefined;
    answeredBookingsCache = answeredBookings().filter((other) => other !== copy);
    // A row that has its text already: the next text there is the next payment, or the booking of one only authorised. The person says.
    return { row: copy.row, how: copy.oneWay || heardFrom(copy.early, teller, told.at) ? 'maybe' : 'booked' };
  };
  /** The bank's second word about a booking came to its row another way (dedupe.ts). That booking waits for no other. */
  const closeAnsweredBooking = (id: string | null, p: ScannedSms): void => {
    if (id) answeredBookingsCache = answeredBookings().filter(({ row, at }) => row.stored?.id !== id || Math.abs(at - p.smsTs!) > SAME_EVENT_MS);
  };
  /** A notice names no card. The bank's alert about the same payment does, and its row goes there. */
  const accountFromCopy = (row: Pick<Transaction, 'accountId' | 'captureInstrument'>, p: ScannedSms, resolution: AccountResolution): Partial<TxHealUpdate> =>
    resolution.confident && (row.accountId === UNASSIGNED_TRANSACTION_ACCOUNT_ID || row.accountId === UNASSIGNED_INCOME_ACCOUNT_ID ||
      isUnassignedTransferAccount(row.accountId))
      ? { accountId: resolution.accountId, ...(p.card ? { captureInstrument: mergeCaptureInstrument(captureInstrumentOf(p), row.captureInstrument) } : {}) }
      : {};
  // Existing SMS rows by fingerprint, for rescan healing: a message that
  // dedupes but now parses BETTER upgrades its old row instead of being lost.
  const { priorBySmsKey, collidingPriorsBySmsKey } = sourceIdentityIndex(state.transactions);
  let priorByIdCache: Map<string, Transaction> | null = null;
  const priorById = (): Map<string, Transaction> => {
    if (priorByIdCache) return priorByIdCache;
    const result = new Map<string, Transaction>();
    for (const t of state.transactions) result.set(t.id, t);
    priorByIdCache = result;
    return result;
  };
  let transferRepairCandidatesCache: Map<string, Transaction[]> | null = null;
  const transferRepairKey = (accountId: string, type: Transaction['type'], amountFils: number, date: string) =>
    `${accountId}|${type}|${amountFils}|${date}`;
  // Statement healing must still consider legacy SMS rows that predate
  // portable source identity, but index them once instead of filtering the
  // entire ledger for every incoming statement row.
  const transferRepairCandidates = (): Map<string, Transaction[]> => {
    if (transferRepairCandidatesCache) return transferRepairCandidatesCache;
    const result = new Map<string, Transaction[]>();
    for (const t of state.transactions) {
      if (t.source !== 'sms' || t.userEdited || t.transferDecision || t.splits) continue;
      const key = transferRepairKey(t.accountId, t.type, t.amountFils, t.date);
      const rows = result.get(key);
      if (rows) rows.push(t);
      else result.set(key, [t]);
    }
    transferRepairCandidatesCache = result;
    return result;
  };
  const compatiblePrior = (key: string, p: ScannedSms): Transaction | undefined => {
    const compatible = (t: Transaction) => key.startsWith('h') || (
      (!p.repaymentFundingId || !t.cashOutAccountId || p.repaymentFundingId === t.cashOutAccountId) &&
      (p.kind !== 'transaction' || isStatementCaptureSource(p.captureSource) || !conflictingAlertBalances(t, p)) &&
      compatibleCaptureInstrument(t.captureInstrument, captureInstrumentOf(p)));
    const candidates = collidingPriorsBySmsKey.get(key);
    if (candidates) return candidates.find(compatible);
    const prior = priorBySmsKey.get(key);
    return prior && compatible(prior) ? prior : undefined;
  };
  /**
   * Stable identity for a local SMS across parser money corrections.
   *
   * The legacy key is `s{provider timestamp}-{parsed amount}`. That made a
   * parser-version reread unsafe: correcting an amount (or updating an
   * offline FX fallback) changed the key, so the same retained Message was
   * appended beside its old row. The provider timestamp is the only stable
   * identity older Android rows retained. Use it only when it is unique on
   * both sides, belongs to a local SMS capture, is date-plausible, and retained
   * source text proves identity for any changed amount or direction. Historical Shortcut timestamps
   * are rounded and therefore stay on their GUID-derived `h...` identity.
   */
  const rowTimestamp = (t: Transaction): number | undefined => {
    if (Number.isFinite(t.ts)) return t.ts;
    const match = t.smsKey?.match(/^s(\d+)-/);
    return match ? Number(match[1]) : undefined;
  };
  let rowsByTimestampCache: Map<number, Transaction[]> | null = null;
  // Relay/PDF/CSV rows deliberately carry no raw source text, so they cannot
  // use Android timestamp recovery. Skip building this full-ledger index for
  // statement imports.
  const hasLocalSourceEvidence = parsed.some((row) => row.raw !== undefined);
  const rowsByTimestamp = (): Map<number, Transaction[]> => {
    if (rowsByTimestampCache) return rowsByTimestampCache;
    const result = new Map<number, Transaction[]>();
    if (hasLocalSourceEvidence) {
      for (const t of state.transactions) {
        if (!sourceIdentityMatchable(t) || t.source !== 'sms' || isApplePayWalletRow(t)) continue;
        const ts = rowTimestamp(t);
        if (ts === undefined) continue;
        const bucket = result.get(ts);
        if (bucket) bucket.push(t);
        else result.set(ts, [t]);
      }
    }
    rowsByTimestampCache = result;
    return result;
  };
  const parsedTimestampCounts = new Map<number, number>();
  const androidTimestampCounts = new Map<number, number>();
  for (const p of parsed) {
    if (p.channel !== 'push' && Number.isFinite(p.smsTs) &&
        (!p.sourceEventId || /^a\d+$/.test(p.sourceEventId))) {
      androidTimestampCounts.set(p.smsTs!, (androidTimestampCounts.get(p.smsTs!) ?? 0) + 1);
    }
    if (p.sourceEventId || p.channel === 'push' || !Number.isFinite(p.smsTs)) continue;
    parsedTimestampCounts.set(p.smsTs!, (parsedTimestampCounts.get(p.smsTs!) ?? 0) + 1);
  }
  const stableLocalPrior = (p: ScannedSms): Transaction | undefined => {
    if (p.sourceEventId || p.channel === 'push' || !Number.isFinite(p.smsTs)) return undefined;
    if (parsedTimestampCounts.get(p.smsTs!) !== 1) return undefined;
    const rows = rowsByTimestamp().get(p.smsTs!);
    if (!rows || rows.length !== 1) return undefined;
    const prior = rows[0];
    if (p.repaymentFundingId && prior.cashOutAccountId && p.repaymentFundingId !== prior.cashOutAccountId) return undefined;
    if (!compatibleCaptureInstrument(prior.captureInstrument, captureInstrumentOf(p))) return undefined;
    if (p.kind === 'transaction' && !isStatementCaptureSource(p.captureSource) && conflictingAlertBalances(prior, p)) {
      // The same scan can contain the authoritative provider correction
      // and its delivery copy in either order. The stored comparison has
      // not been updated yet. Require one provider, the exact same body
      // and the original provider id/time, never just an amount and a clock.
      if (!prior.smsKey || !p.raw || !p.sender || p.captureSource || androidTimestampCounts.get(p.smsTs!) !== 2 ||
        prior.type !== p.type || prior.amountFils !== p.amountFils) return undefined;
      const source = canonicalCaptureSourceKey(prior.smsKey, prior.ts);
      return parsed.some(other => other.kind === 'transaction' && !other.captureSource && other.channel !== 'push' &&
        other.smsTs === p.smsTs && other.sender === p.sender && other.type === p.type &&
        other.amountFils === p.amountFils && other.sourceEventId && /^a\d+$/.test(other.sourceEventId) &&
        canonicalCaptureSourceKey('h' + other.sourceEventId, other.smsTs) === source &&
        other.raw && bodyPrint(other.raw) === bodyPrint(p.raw!)) ? prior : undefined;
    }
    const sameBody = p.raw !== undefined && prior.raw !== undefined &&
      bodyPrint(p.raw) === bodyPrint(prior.raw);
    if (p.raw !== undefined && prior.raw !== undefined && !sameBody) return undefined;
    // A clock cannot turn a purchase into a refund or establish its amount.
    // Only retained source evidence can justify a legacy direction/amount correction.
    if ((prior.type !== p.type || prior.amountFils !== p.amountFils) && !sameBody) return undefined;
    const messageDate = Date.parse(`${p.date ?? toISODate(new Date(p.smsTs!))}T12:00:00Z`);
    if (!Number.isFinite(messageDate) || Math.abs(messageDate - p.smsTs!) > 7 * 86400000) {
      return undefined;
    }
    return prior;
  };
  const claimedTransfers = new Set<string>();
  const alreadyFiled = (p: ScannedSms) => {
    const key = statementRowKey(p);
    return !!key && guard().hasStatementOccurrence(key);
  };
  /** A statement can heal one old parser-owned transfer, never arbitrary spend. */
  const statementTransferPrior = (p: ScannedSms, accountId: string): Transaction | undefined => {
    const evidence = p.transferEvidence;
    if (!p.transferHint || evidence?.statement !== true || evidence.attribution !== 'source' || !p.date ||
        alreadyFiled(p)) return undefined;
    const normalizedRef = (value: unknown): string | undefined => typeof value === 'string'
      ? value.replace(/[\s/-]/g, '').toUpperCase() || undefined
      : undefined;
    const incomingRef = normalizedRef(evidence.reference);
    const candidates = (transferRepairCandidates().get(
      transferRepairKey(accountId, p.type, p.amountFils, p.date),
    ) ?? []).filter((candidate) => {
      // Files and previously claimed alerts must pass the one-to-one
      // occurrence matcher. Their generic transfer titles are not identity.
      if (isStatementCaptureSource(candidate.captureSource) || candidate.statementOccurrences?.length ||
          claimedTransfers.has(candidate.id) || conflictingStatementTransfers(evidence, candidate.transferEvidence) ||
          !compatibleCaptureInstrument(candidate.captureInstrument, captureInstrumentOf(p)) ||
          (p.snapshotKind === 'balance' && p.snapshotFils != null && candidate.statedBalanceFils != null &&
            p.snapshotFils !== candidate.statedBalanceFils)) return false;
      const priorRef = normalizedRef(candidate.transferEvidence?.reference);
      const sameReference = !!incomingRef && !!priorRef && incomingRef === priorRef;
      const structurallyTransferLike = candidate.isTransfer === true || STRUCTURAL_TITLES.has(candidate.title.trim()) ||
        /^(?:(?:bank|outgoing|incoming|own account|self|internal) transfer|(?:outward|inward) remittance)$/i.test(candidate.title.trim());
      return sameReference || structurallyTransferLike;
    });
    return candidates.length === 1 ? candidates[0] : undefined;
  };
  const consumedLegacyStatementPayments = new Set<string>();
  /** A statement receipt can correct one old, explicitly named card payment.
   * Never use this exception for an ordinary expense, an ownership decision,
   * another date/amount/card, or ambiguous equal payments. Keep the live id.
   */
  const legacyStatementPaymentPrior = (p: ScannedSms, accountId: string): Transaction | undefined => {
    const instrument = captureInstrumentOf(p);
    if (!isStatementCaptureSource(p.captureSource) || p.kind !== 'cardPayment' ||
        p.cardPaymentSide !== 'receipt' || !p.transferHint || !p.date ||
        instrument?.kind !== 'credit' || !instrument.bankIdentity || alreadyFiled(p)) return undefined;
    const candidates = (transferRepairCandidates().get(
      transferRepairKey(accountId, 'expense', p.amountFils, p.date),
    ) ?? []).filter((row) => !consumedLegacyStatementPayments.has(row.id) &&
      row.isTransfer === true && row.category === 'other' &&
      row.cardPaymentSide === undefined && row.paymentFlowSide === undefined &&
      row.originalCurrency === undefined && row.fxSource === undefined &&
      row.captureInstrument?.kind === 'credit' &&
      row.captureInstrument.bankIdentity === instrument.bankIdentity &&
      row.captureInstrument.last4 === instrument.last4 &&
      /^card(?:\s*•\s*\d{4})?\s+payment$/i.test(row.title.trim()));
    return candidates.length === 1 ? candidates[0] : undefined;
  };
  /** Reverse arrival: a later legacy alert must not undo a statement receipt. */
  const statementPaymentReceiptPrior = (p: ScannedSms, accountId: string): Transaction | undefined => {
    const instrument = captureInstrumentOf(p);
    if (isStatementCaptureSource(p.captureSource) || p.kind !== 'transaction' ||
        p.type !== 'expense' || !p.transferHint || !p.date || p.paymentFlowSide ||
        instrument?.kind !== 'credit' || !instrument.bankIdentity ||
        !/^card(?:\s*•\s*\d{4})?\s+payment$/i.test(p.merchant.trim())) return undefined;
    const candidates = (transferRepairCandidates().get(
      transferRepairKey(accountId, 'income', p.amountFils, p.date),
    ) ?? []).filter((row) => !consumedLegacyStatementPayments.has(row.id) &&
      isStatementCaptureSource(row.captureSource) && row.isTransfer === true &&
      row.cardPaymentSide === 'receipt' && row.category === 'other' &&
      row.originalCurrency === undefined && row.fxSource === undefined &&
      row.captureInstrument?.kind === 'credit' &&
      row.captureInstrument.bankIdentity === instrument.bankIdentity &&
      row.captureInstrument.last4 === instrument.last4);
    return candidates.length === 1 ? candidates[0] : undefined;
  };
  const updates: TxHealUpdate[] = [];
  /** Facts dedupe needs to pair FAB's two alerts of one transfer (ambiguousTransferPairs). */
  const transferPairFactsOf = (p: ScannedSms): Pick<DuplicateCandidate, 'transferSourceAmbiguous' | 'transferCounterparty'> => {
    if (!p.card || isStatementCaptureSource(p.captureSource) || (!p.transferHint && p.transferEvidence === undefined)) return {};
    const evidence = buildTransferEvidence(p, false);
    if (!evidence) return {};
    return {
      ...(evidence.sourceKindAmbiguous === true ? { transferSourceAmbiguous: true } : {}),
      transferCounterparty: { last4: evidence.counterparty?.last4, name: evidence.counterpartyName },
    };
  };
  /** The row each new capture candidate became, for absorbed identities. */
  const postingByCandidate = new Map<DuplicateCandidate, Omit<Transaction, 'id'>>();
  /**
   * FAB's second alert of a transfer was dropped into the row its first alert
   * (or the statement row) is. Keep its identity there, so a re-read of it is
   * the same Message, whatever the person has since done to that row. A typed
   * row keeps the message that told of it the same way.
   */
  const noteAbsorbed = (
    absorbed: ReturnType<ReturnType<typeof duplicateGuard>['takeAbsorbed']>,
    candidate: Pick<DuplicateCandidate, 'smsKey' | 'ts'>,
  ): void => {
    const key = absorbed ? (absorbed.told ? toldSourceKey : absorbableSourceKey)(candidate.smsKey, candidate.ts) : undefined;
    if (!absorbed || !key) return;
    if (absorbed.targetId) {
      const prior = priorById().get(absorbed.targetId);
      if (!prior) return;
      const known = new Set(validAbsorbedSourceKeys(prior.absorbedSmsKeys));
      for (const patch of updates) {
        if (patch.id === absorbed.targetId) for (const pending of patch.absorbedSmsKeys ?? []) known.add(pending);
      }
      if (known.has(key) || known.size >= MAX_ABSORBED_SOURCE_KEYS) return;
      updates.push({ id: absorbed.targetId, absorbedSmsKeys: [key] });
      return;
    }
    const posting = absorbed.candidate ? postingByCandidate.get(absorbed.candidate) : undefined;
    if (!posting) return;
    const keys = posting.absorbedSmsKeys ?? [];
    if (!keys.includes(key) && keys.length < MAX_ABSORBED_SOURCE_KEYS) posting.absorbedSmsKeys = [...keys, key];
  };
  /** The row remembers which app told of it, for the app's next notice is the next payment, and by which one, unless both came at once. */
  const noteTeller = (row: Heard['row'], alert: Pick<DuplicateCandidate, 'app' | 'smsKey' | 'ts'>): void => {
    const posting = typeof row === 'string' ? undefined : postingByCandidate.get(row);
    const stored = typeof row === 'string' ? priorById().get(row) : undefined;
    if (posting) posting.noticeApp = withApp(posting.noticeApp, alert.app);
    else if (stored && alert.app) taught.push({ id: stored.id, noticeApp: alert.app });
    if (Math.abs((posting ?? stored)?.ts! - alert.ts!) > SAME_EVENT_MS) {
      noteAbsorbed({ targetId: stored?.id ?? null, candidate: typeof row === 'string' ? null : row, told: true }, alert);
    }
  };
  /** The phone was tapped for this payment, though another alert of the bank than the tap's own made the row (settleWalletTaps). */
  const noteTap = (row: Heard['row'], walletTapTs: number): void => {
    const posting = typeof row === 'string' ? undefined : postingByCandidate.get(row);
    const stored = typeof row === 'string' ? priorById().get(row) : undefined;
    if (posting) posting.walletTapTs ??= walletTapTs;
    else if (stored && !stored.walletTap && stored.walletTapTs === undefined) taught.push({ id: stored.id, walletTapTs });
  };
  /** A bank's text takes the row of a notice over. What that notice was stays known in the same way. */
  const keepTeller = (notice: Transaction | undefined, p: ScannedSms): Pick<TxHealUpdate, 'noticeApp'> => {
    if (!notice?.viaPush || !notice.noticeApp || homeBank(appsOf(notice)[0])) return {};
    if (Math.abs(notice.ts! - p.smsTs!) > SAME_EVENT_MS) noteAbsorbed({ targetId: notice.id, candidate: null, told: true }, notice);
    return { noticeApp: notice.noticeApp };
  };
  const claimStatementOccurrence = (prior: Transaction, p: ScannedSms): void => {
    const key = statementRowKey(p);
    if (!key || statementRowKey(prior) === key) return;
    let previousPatch: TxHealUpdate | undefined;
    for (let index = updates.length - 1; index >= 0; index -= 1) {
      const patch = updates[index];
      if (patch.id === prior.id && patch.statementOccurrences !== undefined) { previousPatch = patch; break; }
    }
    const claims = previousPatch?.statementOccurrences ?? prior.statementOccurrences ?? [];
    if (claims.some((claim) => `${claim.importId}:${claim.rowIndex}` === key)) return;
    if (claims.length >= 64) throw new Error('Statement occurrence claim capacity exceeded');
    if (!p.date) throw new Error('Statement occurrence requires an explicit source date');
    const claim = statementOccurrence(p.statementImportId!, p.statementRowIndex!, p.date, p.amountFils,
      p.kind === 'cardPayment' ? 'income' : p.type, p.merchant,
      { captureInstrument: captureInstrumentOf(p), transferEvidence: p.transferEvidence, ...statedBalanceOf(p) });
    const next = [...claims, claim];
    guard().claimStatement(prior.id, claim);
    claimedTransfers.add(prior.id);
    if (previousPatch) previousPatch.statementOccurrences = next;
    else updates.push({ id: prior.id, statementOccurrences: next });
  };
  const healFromReparse = (
    smsKey: string | undefined,
    p: ScannedSms,
    resolvedAccountId?: string,
    cardPaymentSide?: 'debit' | 'receipt',
    stablePrior?: Transaction,
  ) => {
    const prior = stablePrior ?? (smsKey ? sameStatementUploadOrNone(compatiblePrior(smsKey, p), p) : undefined);
    // A hand-entered row may explain one bank alert for duplicate prevention,
    // but it is never parser-owned. Do not attach parser roles or move it to a
    // guessed account during a later inbox re-read.
    if (!prior || prior.source !== 'sms') return;
    // Only a retained provider identity can supersede contrary evidence.
    // A later delivery copy must see the updated comparison, even when the
    // person has pinned the category or amount.
    const replacementKey = smsKey?.startsWith('h') && prior.smsKey &&
      canonicalCaptureSourceKey(prior.smsKey, prior.ts) === smsKey &&
      p.kind === 'transaction' && !isStatementCaptureSource(p.captureSource)
      ? p.captureBalanceKey ?? captureBalanceKey(p.raw) : undefined;
    const balanceChanged = replacementKey !== undefined && prior.captureBalanceKey !== replacementKey;
    if (prior.userEdited) {
      if (balanceChanged) updates.push({ id: prior.id, captureBalanceKey: replacementKey });
      return;
    }
    // Older rows predate structured settlement sides. Pass the side resolved
    // from either the parser field or the Android-only raw fallback so a
    // reparse can make persisted one-to-one settlement reconciliation work.
    let patch = healPatch(
      prior,
      cardPaymentSide ? { ...p, cardPaymentSide } : p,
      state.merchantOverrides,
    );
    // A blocked diagnostic excerpt alone is not a financial edit. Replaying
    // an unchanged private ledger must not schedule another full repair.
    if (state.privateMode && typeof patch?.raw === 'string') {
      delete patch.raw;
      if (Object.keys(patch).length === 1) patch = null;
    }
    const accountChanged =
      resolvedAccountId !== undefined && resolvedAccountId !== prior.accountId;
    const instrumentProven =
      resolvedAccountId !== undefined &&
      p.paymentFlowSide === 'receipt' &&
      p.card != null &&
      prior.paymentInstrumentSource !== 'alert';
    const captureInstrument = mergeCaptureInstrument(captureInstrumentOf(p), prior.captureInstrument);
    const captureChanged = captureInstrument !== undefined &&
      JSON.stringify(captureInstrument) !== JSON.stringify(prior.captureInstrument);
    const transferEvidence = buildTransferEvidence(p, resolvedAccountId !== undefined);
    const transferChanged = transferEvidence !== undefined &&
      JSON.stringify(transferEvidence) !== JSON.stringify(prior.transferEvidence);
    const clearTransferEvidence = prior.transferEvidence !== undefined && transferEvidence === undefined;
    // A proven reading of the alert behind an "Auto-added — check" row
    // settles it: the marker goes, the row stays.
    const clearBestEffort = !!prior.bestEffort && !p.bestEffort;
    if (patch || balanceChanged || accountChanged || instrumentProven || captureChanged || transferChanged || clearTransferEvidence ||
      clearBestEffort) {
      updates.push({
        ...(patch ?? { id: prior.id }),
        ...(balanceChanged ? { captureBalanceKey: replacementKey } : {}),
        ...(clearBestEffort ? { clearBestEffort: true as const } : {}),
        ...(accountChanged ? { accountId: resolvedAccountId } : {}),
        ...(instrumentProven ? { paymentInstrumentSource: 'alert' as const } : {}),
        ...(captureChanged ? { captureInstrument } : {}),
        ...(transferChanged ? { transferEvidence } : {}),
        ...(clearTransferEvidence ? { clearTransferEvidence: true as const } : {}),
      });
    }
  };
  const promotedPayments = new Map<string, TxHealUpdate>();
  const promoteMatchedHistory = (
    matchedId: string,
    smsKey: string,
    p: ScannedSms,
    resolvedAccountId?: string,
    cardPaymentSide?: 'debit' | 'receipt',
  ) => {
    const prior = priorById().get(matchedId);
    if (!prior) return;
    // A hand-entered row may explain one bank alert, but the history importer
    // must not rewrite the user's category/direction or attach an SMS identity
    // to a row whose source remains manual.
    if (prior.source !== 'sms') return;
    // The existing row is still indexed by its legacy s-key, so looking it up
    // through the incoming h-key cannot heal it. Build one combined update;
    // the reducer intentionally keeps only the last patch for a row id.
    const patch = prior.userEdited
      ? null
      : healPatch(prior, cardPaymentSide ? { ...p, cardPaymentSide } : p, state.merchantOverrides);
    const accountChanged =
      !prior.userEdited &&
      resolvedAccountId !== undefined &&
      resolvedAccountId !== prior.accountId;
    const identityChanged =
      prior.smsKey !== smsKey || prior.ts !== p.smsTs || prior.viaPush === true;
    const instrumentProven =
      !prior.userEdited &&
      resolvedAccountId !== undefined &&
      p.paymentFlowSide === 'receipt' &&
      p.card != null &&
      prior.paymentInstrumentSource !== 'alert';
    const transferEvidence = !prior.userEdited
      ? buildTransferEvidence(p, resolvedAccountId !== undefined) : undefined;
    const transferChanged = transferEvidence !== undefined &&
      JSON.stringify(transferEvidence) !== JSON.stringify(prior.transferEvidence);
    const clearTransferEvidence = !prior.userEdited && prior.transferEvidence !== undefined && transferEvidence === undefined;
    const clearBestEffort = !!prior.bestEffort && !p.bestEffort;
    if (!patch && !accountChanged && !identityChanged && !instrumentProven && !transferChanged && !clearTransferEvidence &&
      !clearBestEffort) return;
    const promotedBalanceKey = identityChanged && p.kind === 'transaction' ? p.captureBalanceKey ?? captureBalanceKey(p.raw) : undefined;
    const update: TxHealUpdate = {
      ...(patch ?? { id: matchedId }),
      ...(promotedBalanceKey ? { captureBalanceKey: promotedBalanceKey } : {}),
      ...(clearBestEffort ? { clearBestEffort: true as const } : {}),
      ...(accountChanged ? { accountId: resolvedAccountId } : {}),
      ...(instrumentProven ? { paymentInstrumentSource: 'alert' as const } : {}),
      ...(transferChanged ? { transferEvidence } : {}),
      ...(clearTransferEvidence ? { clearTransferEvidence: true as const } : {}),
      ...(prior.userEdited && prior.viaPush && prior.notificationObservationId && prior.cardPaymentSide &&
        cardPaymentSide ? { cardPaymentSide } : {}),
      ...(cardPaymentSide && liveMessageObservation(p) ? { messageObservationId: p.messageObservationId } : {}),
      smsKey,
      ts: p.smsTs,
      ...(textClockOf(p) !== undefined ? { textClock: textClockOf(p) } : {}),
      viaPush: false,
      ...keepTeller(prior, p),
      ...(p.card ? { captureInstrument: mergeCaptureInstrument(
            captureInstrumentOf(p), prior.captureInstrument) } : {}),
    };
    // A GUID-less Message can be followed by its retained copy in this
    // same page. Keep both the observation and any verified funding link.
    if (cardPaymentSide && prior.notificationObservationId) {
      const previous = promotedPayments.get(matchedId);
      if (previous) {
        Object.assign(previous, update);
        return;
      }
      promotedPayments.set(matchedId, update);
    }
    updates.push(update);
  };
  // Text time is evidence/display only; delivery ts and source keys stay intact.
  const textClocks = new Map<ScannedSms, number | null>();
  const textClockOf = (p: ScannedSms): number | undefined => {
    if (p.kind !== 'transaction' || isStatementCaptureSource(p.captureSource)) return undefined;
    if (!textClocks.has(p)) textClocks.set(p, alertTextClock(p.raw, p.date));
    return textClocks.get(p) ?? undefined;
  };
  const smsKeyOf = (p: ScannedSms): string | undefined =>
    p.sourceEventId
      ? canonicalCaptureSourceKey(`h${p.sourceEventId}`, p.smsTs)
      : p.smsTs !== undefined
        ? `s${p.smsTs}-${p.amountFils}`
        : undefined;
  /** Only the reproduced legacy beneficiary-as-source error can cross an
   * instrument mismatch. Provider identity and ordinary dedupe stay strict. */
  const legacyTransferSourcePrior = (p: ScannedSms): Transaction | undefined => {
    if (!p.sourceEventId || !/^a\d+$/.test(p.sourceEventId) || p.channel === 'push' ||
        !Number.isFinite(p.smsTs) || !p.raw || !p.card || p.type !== 'expense' || !p.transferHint) return;
    if (androidTimestampCounts.get(p.smsTs!) !== 1) return;
    const rows = rowsByTimestamp().get(p.smsTs!);
    if (rows?.length !== 1) return;
    const prior = rows[0];
    if (prior.source !== 'sms' || prior.viaPush || prior.smsKey !== `s${p.smsTs}-${p.amountFils}` ||
        (!prior.captureInstrument && !prior.userEdited)) return;
    if (!prior.userEdited && (prior.type !== p.type || prior.amountFils !== p.amountFils || !prior.isTransfer)) return;
    const parties = extractOutgoingTransferParties(p.raw);
    if (!parties?.source || !parties.destination || parties.source.last4 === parties.destination.last4 ||
        p.card.last4 !== parties.source.last4 ||
        (prior.captureInstrument && prior.captureInstrument.last4 !== parties.destination.last4)) return;
    if (prior.raw !== undefined && bodyPrint(prior.raw) !== bodyPrint(p.raw)) return;
    // The old parser got the party wrong, not permission to cross issuers or
    // contradictory instrument kinds that the alerts explicitly established.
    if (prior.captureInstrument && !compatibleCaptureInstrument(
      { ...prior.captureInstrument, last4: parties.source.last4 }, captureInstrumentOf(p),
    )) return;
    // Pre-metadata edited rows have no instrument facts to contradict this
    // exact, unique SMS identity. Its immutable s-key still records the
    // original amount even if the user changed amount, direction or title.
    // Only promote identity: the caller preserves every user-facing field.
    const messageDate = Date.parse(`${p.date ?? toISODate(new Date(p.smsTs!))}T12:00:00Z`);
    if (!Number.isFinite(messageDate) || Math.abs(messageDate - p.smsTs!) > 7 * 86400000) return;
    return prior;
  };
  // Newest bank-quoted balance/limit per account — even from messages whose
  // transaction is already imported (rescans refresh the figures).
  const snapshots: ImportBatchInput['snapshots'] = {};
  // Newest statement-printed credit limit per card (statement summaries only).
  const creditLimits: NonNullable<ImportBatchInput['creditLimits']> = {};
  const hints: Record<string, string> = { ...state.accountHints };
  const newAccounts: Omit<Account, 'id'>[] = [];
  const newHints: Record<string, string> = {};
  const transactions: Omit<Transaction, 'id'>[] = [];
  const newDues: Omit<CardDue, 'id'>[] = [];
  const newBills: Omit<Bill, 'id' | 'paidMonths'>[] = [];
  const billDues: ScannedSms[] = [];
  const fallbackAccountId = state.accounts[0]?.id ?? '';
  const deleted = automaticReread ? state.deletedCaptures : undefined;
  /**
   * Every message 1.0.8 asked about in the last 90 days, whatever became of its question. A question asked since then
   * says nothing about that version: it may stand here because the payment was deleted, so the next read keeps asking,
   * also when Review had no more room for it.
   */
  let askedBeforeCache: Set<string> | null = null;
  const askedBefore = (key: string): boolean => (askedBeforeCache ??= new Set([
    ...(state.reviewTray?.pending ?? []).filter((item) => item.parserVersion < DELETIONS_KEPT_SINCE_PARSER)
      .map((item) => canonicalCaptureSourceKey(item.sourceKey, item.observedAt)),
    ...(state.reviewTray?.tombstones ?? []).filter((entry) => entry.outcome !== 'evicted' || entry.resolvedAt <= (state.deletionsUnknownUntil ?? -1))
      .map((entry) => canonicalCaptureSourceKey(entry.sourceKey)),
  ])).has(key);
  /**
   * A payment that is not in this ledger, although the person may have settled
   * it: they are asked, and nothing is added. On the phone a 1.0.8 file came
   * from it may have been answered or deleted. On this phone 1.0.8 may have
   * added it and the person deleted it: that version kept no list. Not so when
   * it had asked about the message, or when only this version can read it (it
   * says so on the row, and 1.0.8 did remember what was undone of its own). A
   * notice is read once and never again, so one that comes now is new.
   */
  const mayBeSettled = (p: ScannedSms, key: string): boolean => automaticReread && p.smsTs !== undefined && p.channel !== 'push' &&
    (p.smsTs <= (state.answersUnknownUntil ?? -1) ||
      (p.smsTs <= (state.deletionsUnknownUntil ?? -1) && !p.bestEffort && !askedBefore(key)));
  const unanswered: UniversalReviewAlert[] = [];
  const deletedBefore = tellsOfDeleted(state.deletedCaptures, TOLD_TWICE_MS, BOOKED_WITHIN_MS);
  const tellsOfOneDeleted = (p: ScannedSms): boolean => !p.walletTap && Number.isFinite(p.smsTs) && !isStatementCaptureSource(p.captureSource) &&
    deletedBefore({ at: p.smsTs!, amountFils: p.amountFils });
  /** The question about it. Older than a question lives, it is added as before: nobody could answer it any more. */
  const questionAbout = (p: ScannedSms, key: string): UniversalReviewAlert | null => {
    const question = mayBeSettled(p, key) || tellsOfOneDeleted(p) ? messageReview(p, key) : null;
    return question && question.expiresAt > today.getTime() ? question : null;
  };
  /** The person deleted this card or account after the message had already arrived. */
  const deletedSince = (p: ScannedSms, matches: (account: DeletedAccount) => boolean): boolean =>
    p.smsTs !== undefined && deleted?.accounts.some((account) => p.smsTs! <= account.at && matches(account)) === true;
  const existingAccountById = new Map(state.accounts.map((account) => [account.id, account] as const));
  const accountCandidates: Array<{ ref: string; account: Pick<Account, 'kind' | 'cardType' | 'last4' | 'bankName' | 'name'> }> =
    state.accounts.map((account) => ({ ref: account.id, account }));

  // Bank identity per account, learned from SMS sender IDs (existing accounts
  // that predate this get theirs backfilled).
  const bankNames: Record<string, string> = {};
  const cardTypes: NonNullable<ImportBatchInput['cardTypes']> = {};
  type ResolvedCardKind = 'credit' | 'debit' | 'account' | 'unknown';
  interface AccountResolution {
    accountId: string;
    /** False when multiple compatible accounts made attribution unsafe. */
    confident: boolean;
  }
  // The user's sole known bank: names a card nothing else could, and yields
  // to explicit evidence (see matchesCard and the backfill below).
  const soleKnownBankName = singleKnownBank(state.knownBanks)?.name;
  const hintKey = (bankName: string | undefined, last4: string, kind: string) =>
    `${bankName ?? '?'}|${kind}|${last4}`;
  const unassignedCardRef = (
    bankName: string | undefined,
    last4: string,
    kind: ResolvedCardKind,
  ): string =>
    `__unassigned-card__:${bankName ? bankIdentityForName(bankName) : 'unknown'}:${kind}:${last4}`;
  const accountAtRef = (
    ref: string,
  ): Pick<Account, 'kind' | 'cardType' | 'last4' | 'bankName' | 'name'> | undefined => {
    if (/^\d+$/.test(ref)) return newAccounts[Number(ref)];
    return existingAccountById.get(ref);
  };
  const effectiveCardType = (
    ref: string,
    account: Pick<Account, 'cardType'> | undefined = accountAtRef(ref),
  ): Account['cardType'] => cardTypes[ref] ?? account?.cardType;
  const matchesCard = (
    ref: string,
    account: Pick<Account, 'kind' | 'cardType' | 'last4' | 'bankName'> | undefined,
    last4: string,
    kind: ResolvedCardKind,
    bankName: string | undefined,
  ): boolean => {
    if (!account || account.last4 !== last4) return false;
    if (kind === 'account') {
      if (account.kind !== 'bank') return false;
    } else {
      if (account.kind !== 'card') return false;
      const effectiveType = effectiveCardType(ref, account);
      if (kind !== 'unknown' && effectiveType !== undefined && effectiveType !== kind) {
        return false;
      }
    }
    // A missing bank can be learned from this sender. A different known bank
    // cannot: last four digits are not globally unique. The one exception is
    // a label that came from the user's "Which banks text you?" answer when
    // exactly one bank is known: that is a default, not evidence, so an alert
    // that names another bank for the same card corrects it instead of
    // minting a second account.
    return (
      !bankName ||
      !account.bankName ||
      account.bankName === soleKnownBankName ||
      bankIdentityForName(account.bankName) === bankIdentityForName(bankName)
    );
  };
  const isGeneratedUnknownHolding = (
    ref: string,
    account: Pick<Account, 'kind' | 'cardType' | 'last4' | 'bankName' | 'name'>,
    last4: string,
  ): boolean => {
    if (account.kind !== 'card' || effectiveCardType(ref, account) !== undefined) return false;
    const suffixes = [`Card •${last4}`, `بطاقة •${last4}`];
    const prefixes = account.bankName
      ? [account.bankName, bankBrandForName(account.bankName)?.name].filter(
          (name): name is string => Boolean(name),
        )
      : [];
    return [
      ...suffixes,
      ...prefixes.flatMap((prefix) => suffixes.map((suffix) => `${prefix} ${suffix}`)),
    ].includes(account.name.trim());
  };
  /** The source clause said "account/card" for this alert's own tail (transfer-evidence.ts). */
  const ambiguousSourceTail = (p: ScannedSms): boolean => {
    if (p.card?.kind !== 'unknown') return false;
    const parties = p.raw ? extractOutgoingTransferParties(p.raw) : null;
    return (parties?.sourceKindAmbiguous === true && parties.source?.last4 === p.card.last4) ||
      (p.raw === undefined && buildTransferEvidence(p, false)?.sourceKindAmbiguous === true);
  };
  /**
   * Anything suggesting a real card carries this tail at this bank: a typed
   * or batch-minted card among the candidates, a card candidate holding a row
   * that is not such an ambiguous confirmation (or none at all), a stored row
   * on a card instrument with this tail, or any card alert for it in this
   * batch, including untyped ones. An unknown bank is not a different bank.
   */
  const realCardEvidenceMemo = new Map<string, boolean>();
  const realCardEvidence = (
    last4: string,
    bankIdentity: string,
    candidates: Array<{ ref: string; account: Pick<Account, 'kind' | 'cardType' | 'last4' | 'bankName' | 'name'> }>,
  ): boolean => {
    const cards = candidates.filter(({ account }) => account.kind === 'card');
    const memoKey = `${bankIdentity}|${last4}|${cards.map(({ ref }) => ref).join(',')}`;
    const memo = realCardEvidenceMemo.get(memoKey);
    if (memo !== undefined) return memo;
    const sameBank = (other: string | undefined) => !other || other === bankIdentity;
    const ambiguousRow = (row: Transaction) => row.transferEvidence?.sourceKindAmbiguous === true &&
      row.captureInstrument?.kind === 'unknown';
    const cardIds = new Set(cards.map(({ ref }) => ref));
    const rowsOnCards = new Map<string, number>();
    let evidence = cards.some(({ ref, account }) => !existingAccountById.has(ref) || effectiveCardType(ref, account) !== undefined);
    for (const row of evidence ? [] : state.transactions) {
      if (cardIds.has(row.accountId)) {
        rowsOnCards.set(row.accountId, (rowsOnCards.get(row.accountId) ?? 0) + 1);
        if (!ambiguousRow(row)) { evidence = true; break; }
      }
      const instrument = row.captureInstrument;
      if (instrument?.last4 === last4 && instrument.kind !== 'account' && sameBank(instrument.bankIdentity) &&
        !ambiguousRow(row)) { evidence = true; break; }
    }
    evidence ||= cards.some(({ ref }) => !rowsOnCards.has(ref));
    evidence ||= parsed.some((row) => row.card?.last4 === last4 && row.card.kind !== 'account' &&
      !isStatementCaptureSource(row.captureSource) && !ambiguousSourceTail(row) && sameBank(bankIdentityOfRow(row)));
    realCardEvidenceMemo.set(memoKey, evidence);
    return evidence;
  };
  const bankIdentityOfRow = (p: ScannedSms): string | undefined => {
    const bank = bankFromHint(p) ?? bankFromSender(p.sender);
    return bank ? bankIdentityForName(bank.name) : undefined;
  };
  const resolveAccount = (
    p: ScannedSms,
    ambiguousFallbackAccountId?: string,
    refuseAmbiguous = false,
    createMissing = true,
  ): AccountResolution => {
    if (!p.card) {
      const evidence = buildTransferEvidence(p, false);
      // A bank-authenticated masked source is still a real source account even
      // when the message is an own-account transfer. Keep that durable account
      // identity (and its quoted balance) while the transaction itself remains
      // transfer/non-spending. The hash is persisted only as a scoped hint; it
      // is never shown to the user.
      if (evidence?.sourceAccountKey && evidence.sourceBank) {
        const sourceHint = `source-account|${evidence.sourceBank}|${evidence.sourceAccountKey}`;
        const hinted = hints[sourceHint];
        const hintedAccount = hinted ? accountAtRef(hinted) : undefined;
        if (hinted && hintedAccount?.kind === 'bank' && hintedAccount.bankName &&
            bankIdentityForName(hintedAccount.bankName) === evidence.sourceBank) {
          return { accountId: hinted, confident: true };
        }
        if (createMissing) {
          const bank = bankFromHint(p) ??
            bankFromName(evidence.sourceBank) ?? bankFromSender(p.sender);
          const bankName = bank?.name ?? evidence.sourceBank;
          const idx = newAccounts.length;
          newAccounts.push({
            name: `${bankName} Account`,
            kind: 'bank',
            bankName,
            openingFils: 0,
            color: bank?.color ?? colorForHint(evidence.sourceAccountKey.slice(-4)),
          });
          const ref = String(idx);
          accountCandidates.push({ ref, account: newAccounts[idx] });
          hints[sourceHint] = ref;
          newHints[sourceHint] = ref;
          bankNames[ref] = bankName;
          return { accountId: ref, confident: true };
        }
      }
      // A Liv/HSBC/YAP source without four readable terminal digits must not
      // inherit the first saved card. The bank/mask-scoped holding remains
      // explicitly unassigned and never enters the user's Accounts list.
      if (evidence) {
        const priorAccount = ambiguousFallbackAccountId ? accountAtRef(ambiguousFallbackAccountId) : undefined;
        const sameBank = evidence.sourceBank && priorAccount?.bankName &&
          bankIdentityForName(evidence.sourceBank) === bankIdentityForName(priorAccount.bankName);
        // A less specific reread cannot undo an existing compatible bank-side
        // assignment. Repair the demonstrated unrelated-card/issuer fallback,
        // not every older account that this masked alert cannot identify.
        const bankSide = priorAccount?.kind === 'bank' ||
          (priorAccount?.kind === 'card' && priorAccount.cardType === 'debit');
        if (sameBank && bankSide && ambiguousFallbackAccountId) {
          return { accountId: ambiguousFallbackAccountId, confident: false };
        }
        return { accountId: unassignedTransferAccountId(evidence), confident: false };
      }
      // On an empty first scan the old empty-string fallback silently dropped
      // parsed fees, receipts and salaries. Keep a stable unresolved reference
      // until real source evidence or the user identifies an account.
      const priorAccount = ambiguousFallbackAccountId ? accountAtRef(ambiguousFallbackAccountId) : undefined;
      const issuer = bankFromHint(p) ?? bankFromSender(p.sender);
      // A sender identifies an issuer, not one of the user's cards. Preserve
      // user choices and compatible old assignments; repair only a provable
      // cross-bank fallback. New unidentified events get no invented account.
      const wrongIssuer = issuer && priorAccount?.bankName &&
        bankIdentityForName(issuer.name) !== bankIdentityForName(priorAccount.bankName);
      return { accountId: ambiguousFallbackAccountId && (!createMissing || !wrongIssuer)
        ? ambiguousFallbackAccountId : UNASSIGNED_TRANSACTION_ACCOUNT_ID, confident: false };
    }
    const { last4 } = p.card;
    // The parser owns card-kind evidence, including Arabic forms such as
    // Mada. Reinterpreting its structured result from English-only raw-text
    // heuristics silently downgraded explicit Arabic debit cards to unknown.
    const kind = p.card.kind as ResolvedCardKind;
    const sourceKindAmbiguous = ambiguousSourceTail(p);
    // A message that spells out its issuer ("Emirates NBD Credit Card Mini
    // Stmt for Card ending 8575") is STATING the bank; a sender ID only
    // suggests one. That distinction is the only thing that can separate two
    // real cards sharing their last four digits at different banks — one user
    // holds a Liv card and an ENBD card both ending 8575, and payments were
    // settling against the wrong one.
    // THE ACCOUNT SIDE OF A CARD PAYMENT IS SENT BY THE FUNDING BANK. "AED
    // 1,000.00 has been debited from your account XXXX5678 towards payment of
    // Credit Card ending 4321" arrives from Wio when the card is ENBD's; the
    // sender names the account's bank, not the card's issuer. Treating it as
    // the issuer minted a phantom "Wio credit card 4321", posted the payment
    // there and counted it a second time beside the ENBD receipt. Without an
    // issuer stated in the text, match the card by its own identity instead.
    const fundingLeg = !p.bankHint && kind === 'credit' &&
      (p.cardPaymentSide === 'debit' ||
        (p.kind === 'transaction' && p.transferHint === true && p.type === 'expense'));
    const bank = bankFromHint(p) ?? (fundingLeg ? null : bankFromSender(p.sender));
    const scoped = hintKey(bank?.name, last4, kind);
    const noteType = (ref: string) => {
      if (kind === 'account' || kind === 'unknown') return;
      const known = effectiveCardType(ref);
      // A statement or payment's explicit credit evidence is stronger than a
      // purchase alert whose missing type made the parser fall back to debit.
      // Existing cards already carrying this exact type need no reducer patch.
      // Re-emitting unchanged metadata on every normal purchase disabled the
      // incremental-capture fast path and forced a whole-ledger reconciliation
      // for one new row. Keep provisional same-batch refs explicit because
      // later rows in this plan may still upgrade them.
      const existingRef = !/^\d+$/.test(ref);
      if (!existingRef || (kind === 'credit' ? known !== 'credit' : known === undefined)) {
        cardTypes[ref] = kind;
      }
      if (kind === 'credit' && snapshots[ref]?.kind === 'balance') {
        snapshots[ref] = { ...snapshots[ref], kind: 'limit' };
      }
    };
    const resolved = (ref: string, confident = true): AccountResolution => {
      if (confident) {
        hints[scoped] = ref;
        newHints[scoped] = ref;
      }
      // Bank identity is learned only from an unambiguous attribution. A
      // reused legacy holding is deliberately non-confident; stamping the SMS
      // sender onto it would make later resolver passes treat that guess as
      // established identity.
      if (bank && confident) {
        const account = accountAtRef(ref);
        const existingRef = !/^\d+$/.test(ref);
        // Learning a missing issuer is a real mutation. Re-stating the issuer
        // already persisted on this exact account is not.
        if (!existingRef || !account?.bankName || account.bankName === soleKnownBankName) {
          bankNames[ref] ??= bank.name;
        }
      }
      noteType(ref);
      return { accountId: ref, confident };
    };
    const compatible = accountCandidates.filter(({ ref, account }) =>
      matchesCard(ref, account, last4, kind, bank?.name) ||
      (sourceKindAmbiguous && matchesCard(ref, account, last4, 'account', bank?.name)));
    // Explicit type evidence may safely choose the sole account already known
    // to have that type. Untyped candidates remain upgradeable only when no
    // typed account exists.
    const typedCompatible =
      kind === 'credit' || kind === 'debit'
        ? compatible.filter(({ ref, account }) => effectiveCardType(ref, account) === kind)
        : [];
    const eligible = typedCompatible.length > 0 ? typedCompatible : compatible;
    // FAB's "from your account/card XXXX0002" names the account when the
    // ledger already holds that bank's account with that tail and nothing
    // shows a real card there (see realCardEvidence). Otherwise unchanged.
    // New alerts only: a re-read of a stored row keeps the account it is on.
    const ambiguousBank = sourceKindAmbiguous && bank && ambiguousFallbackAccountId === undefined
      ? bankIdentityForName(bank.name) : undefined;
    if (ambiguousBank && eligible.length > 1) {
      const bankIdentity = ambiguousBank;
      const accounts = eligible.filter(({ ref, account }) => existingAccountById.has(ref) && account.kind === 'bank' &&
        !!account.bankName && bankIdentityForName(account.bankName) === bankIdentity);
      if (accounts.length === 1 && !realCardEvidence(last4, bankIdentity, eligible)) return resolved(accounts[0].ref);
    }
    // A legacy last4-only hint cannot distinguish two real same-bank cards.
    // Every hint, including a scoped one, is accepted only when it names the
    // sole compatible account in current state plus this batch.
    const hintKeys = kind === 'unknown' ? [scoped] : [scoped, last4];
    for (const key of hintKeys) {
      const ref = hints[key];
      if (!ref || !matchesCard(ref, accountAtRef(ref), last4, kind, bank?.name)) continue;
      if (eligible.length === 1 && eligible[0].ref === ref) return resolved(ref);
    }
    const existing = eligible.length === 1 ? eligible[0] : undefined;
    if (existing) {
      hints[last4] = existing.ref;
      newHints[last4] = existing.ref;
      return resolved(existing.ref);
    }
    // A reparse of an existing row may learn the PAN while still finding two
    // real compatible cards. Preserve its current account rather than moving
    // it to an arbitrary hinted row or minting a third account solely for a
    // deduped message.
    if (eligible.length > 1 && ambiguousFallbackAccountId !== undefined) {
      return { accountId: ambiguousFallbackAccountId, confident: false };
    }
    if (kind === 'unknown' && eligible.length > 1) {
      const holdings = eligible.filter(({ ref, account }) =>
        isGeneratedUnknownHolding(ref, account, last4));
      if (holdings.length > 0) {
        // Old builds could already have produced several generic buckets.
        // Reuse one stable bucket so every later alert cannot mint another;
        // this is routing, not proof that the legacy rows are one real card.
        const holding = [...holdings].sort((a, b) => a.ref.localeCompare(b.ref))[0];
        return resolved(holding.ref, false);
      }
    }
    if (eligible.length > 1 && refuseAmbiguous) {
      return { accountId: '', confident: false };
    }
    // Explicit evidence still cannot identify one of two real cards that
    // share bank, type and suffix. Preserve a money event against a stable,
    // deliberately non-account ref instead of either guessing a real card or
    // dropping the event while the scan watermark advances. The ref includes
    // only parser-proven identity, is never added to Accounts, and deliberately
    // bypasses resolved() so no hint, bank-name, card-type, or snapshot
    // backfill can turn this staging bucket into an asserted attribution.
    // Statements opt into refuseAmbiguous above because an unattached due is
    // not a ledger event; transactions and card payments must be lossless.
    if ((kind !== 'unknown' || sourceKindAmbiguous) && eligible.length > 1) {
      return {
        accountId: unassignedCardRef(bank?.name, last4, kind),
        confident: false,
      };
    }
    // "•4821" was renewed as "•9932", and the person joined the two (accounts.ts mergeRenewedCard). What still names
    // the old card belongs to the new one: a hint with that very bank, type and number points at it, or one with the number.
    for (const key of [scoped, last4]) {
      const ref = hints[key];
      const renewed = ref === undefined ? undefined : existingAccountById.get(ref);
      if (eligible.length === 0 && renewed?.renewedFrom && renewed.renewedFrom !== ref &&
          (key === scoped || matchesCard(ref, { ...renewed, last4 }, last4, kind, bank?.name))) return resolved(ref);
    }
    // A protected existing row keeps the user's account assignment. Resolve
    // known instruments above so genuine snapshots can still update them,
    // but do not mint an account that no new or healed row will use.
    if (!createMissing) {
      return { accountId: ambiguousFallbackAccountId ?? fallbackAccountId, confident: false };
    }
    // A card the person deleted is not created again by a message that was
    // already there; a newer message still creates it.
    if (deletedSince(p, (account) => matchesCard('', account, last4, kind, bank?.name) ||
        (sourceKindAmbiguous && matchesCard('', account, last4, 'account', bank?.name)))) {
      return { accountId: ambiguousFallbackAccountId ?? '', confident: false };
    }
    // Auto-create; reference by index until the store assigns real ids.
    // When neither sender nor body named the bank, the user's own answer to
    // "Which banks text you?" does, provided it is exactly one bank. An iPhone's
    // notice comes from an app nobody can name, so that answer says nothing of it.
    const label = bank ?? (p.notificationObservationId ? null : singleKnownBank(state.knownBanks));
    const idx = newAccounts.length;
    newAccounts.push({
      name: label
        ? `${label.name} ${cardAccountName(last4, kind)}`
        : cardAccountName(last4, kind),
      kind: kind === 'credit' || kind === 'debit' || kind === 'unknown' ? 'card' : 'bank',
      cardType: kind === 'credit' ? 'credit' : kind === 'debit' ? 'debit' : undefined,
      last4,
      bankName: label?.name,
      openingFils: 0,
      color: label?.color ?? colorForHint(last4),
    });
    const ref = String(idx);
    accountCandidates.push({ ref, account: newAccounts[idx] });
    const confident = eligible.length === 0;
    if (confident) {
      hints[last4] = ref;
      newHints[last4] = ref;
    }
    return resolved(ref, confident);
  };

  const noteSnapshot = (accountRef: string, p: ScannedSms) => {
    if (p.snapshotFils === null || !p.snapshotKind || p.smsTs === undefined || !accountRef) return;
    const knownType = cardTypes[accountRef] ?? accountAtRef(accountRef)?.cardType;
    // When a credit-card purchase omitted the word "credit", the parser saw a
    // debit card and called "Avl Bal" a cash balance. Once account resolution
    // knows the instrument is credit, that figure is available headroom.
    const kind = knownType === 'credit' && p.snapshotKind === 'balance' ? 'limit' : p.snapshotKind;
    const cur = snapshots[accountRef];
    if (!cur || p.smsTs > cur.ts) {
      snapshots[accountRef] = { fils: p.snapshotFils, kind, ts: p.smsTs };
    }
  };

  // Everything account resolution and snapshot noting may write for one row.
  const planCheckpoint = () => ({
    newAccounts: newAccounts.length,
    accountCandidates: accountCandidates.length,
    hints: { ...hints },
    newHints: { ...newHints },
    bankNames: { ...bankNames },
    cardTypes: { ...cardTypes },
    snapshots: { ...snapshots },
  });
  const restoreRecord = <T extends object>(target: T, saved: T) => {
    for (const key of Object.keys(target)) delete (target as Record<string, unknown>)[key];
    Object.assign(target, saved);
  };
  const learnedSince = (checkpoint: ReturnType<typeof planCheckpoint>): WalletNearMatch['facts'] => {
    const changed = <T>(now: Record<string, T>, before: Record<string, T>): Record<string, T> =>
      Object.fromEntries(Object.entries(now).filter(([key, value]) =>
        JSON.stringify(before[key]) !== JSON.stringify(value)));
    return {
      snapshots: changed(snapshots, checkpoint.snapshots),
      bankNames: changed(bankNames, checkpoint.bankNames),
      cardTypes: changed(cardTypes, checkpoint.cardTypes),
      newHints: changed(newHints, checkpoint.newHints),
    };
  };
  const restoreCheckpoint = (checkpoint: ReturnType<typeof planCheckpoint>) => {
    newAccounts.length = checkpoint.newAccounts;
    accountCandidates.length = checkpoint.accountCandidates;
    restoreRecord(hints, checkpoint.hints);
    restoreRecord(newHints, checkpoint.newHints);
    restoreRecord(bankNames, checkpoint.bankNames);
    restoreRecord(cardTypes, checkpoint.cardTypes);
    restoreRecord(snapshots, checkpoint.snapshots);
  };

  const cardPaymentSideOf = (p: ScannedSms): 'debit' | 'receipt' | undefined => {
    if (p.cardPaymentSide) return p.cardPaymentSide;
    if (p.kind !== 'cardPayment' || !p.raw) return undefined;
    if (
      /payment\s+instructions?|(?:debited|deducted)\b[\s\S]*towards?\s+(?:the\s+)?(?:payment|settlement|repayment)/i.test(
        p.raw,
      )
    ) return 'debit';
    if (
      /(?:payment|amount)\b[\s\S]*(?:received|credited)|received\s+(?:your\s+)?payment|has\s+been\s+paid|thank you for (?:your )?payment/i.test(
        p.raw,
      )
    ) return 'receipt';
    return undefined;
  };

  // A notification receipt identifies a queue delivery, not an SMS. Pair one
  // subsequent Message with the proved credit-card settlement before resolving
  // its bank: iOS History and live Messages can put the debit sender's name in
  // bankHint even when the receiving card was issued by another bank.
  let notificationPayments: Map<number, Transaction[]> | undefined;
  const notificationPaymentFor = (
    p: ScannedSms, side: Transaction['cardPaymentSide'], date: string, smsKey: string | undefined,
  ): Transaction | undefined => {
    if (!side || !smsKey || p.channel === 'push' || p.card?.kind !== 'credit' || !Number.isSafeInteger(p.smsTs) ||
        p.bestEffort || p.originalCurrency || p.fxSource || isStatementCaptureSource(p.captureSource) ||
        p.captureSource === 'email') return;
    if (!notificationPayments) {
      notificationPayments = new Map();
      for (const row of matchableTransactions()) {
        if (!row.notificationObservationId || !OBSERVATION_UUID_RE.test(row.notificationObservationId) ||
            row.source !== 'sms' || !row.isTransfer || row.type !== 'income' || !row.cardPaymentSide ||
            row.captureInstrument?.kind !== 'credit' || row.paymentFlowSide || row.transferDecision ||
            row.originalCurrency || row.fxSource || row.bestEffort || isStatementCaptureSource(row.captureSource)) continue;
        // A subsequent SMS can repeat the alert or corroborate the correction.
        const original = row.userEdited ? row.cardPaymentNotifications?.amountFils : undefined;
        for (const amount of original && original !== row.amountFils ? [original, row.amountFils] : [row.amountFils]) {
          const rows = notificationPayments.get(amount) ?? [];
          rows.push(row);
          notificationPayments.set(amount, rows);
        }
      }
    }
    const rows = notificationPayments.get(p.amountFils);
    if (!rows) return;
    const bank = bankIdentityOfRow(p);
    const reference = !p.captureSource && p.repaymentReference && /^[a-f0-9]{64}$/.test(p.repaymentReference)
      ? p.repaymentReference : undefined;
    let match: Transaction | undefined;
    let matchedReference = false;
    let ambiguous = false;
    for (const row of rows) {
      if (row.captureInstrument?.last4 !== p.card.last4) continue;
      const account = existingAccountById.get(row.accountId);
      if (account?.kind !== 'card' || account.cardType !== 'credit' || account.last4 !== p.card.last4) continue;
      const issuer = bankIdentityForName(account.bankName);
      if (row.captureInstrument.bankIdentity && row.captureInstrument.bankIdentity !== issuer) continue;
      if (p.repaymentFundingId && row.cashOutAccountId && row.cashOutAccountId !== p.repaymentFundingId) continue;
      if (bank && issuer !== bank) {
        if (side !== 'debit' || p.repaymentFundingId) continue;
        const funding = row.cashOutAccountId ? existingAccountById.get(row.cashOutAccountId) : undefined;
        if (funding && (funding.kind !== 'bank' || bankIdentityForName(funding.bankName) !== bank)) continue;
      }
      // Without issuer evidence, equal tails at different banks are ambiguous.
      if ((!bank || bank !== issuer) && accountCandidates.some(({ ref, account: other }) =>
        ref !== row.accountId && other.kind === 'card' && other.cardType !== 'debit' && other.last4 === p.card!.last4)) continue;
      if (row.smsKey === smsKey) return row;
      // A delayed Message can corroborate its own bank's notification.
      // Never extend the window using a reference from the other leg.
      const stored = side === 'debit' ? row.cardPaymentNotifications?.debitRef : row.cardPaymentNotifications?.receiptRef;
      if (reference && stored && reference !== stored) continue;
      const sameReference = reference !== undefined && reference === stored;
      const window = sameReference ? 36 * 60 * 60 * 1000
        : side === row.cardPaymentSide ? SAME_EVENT_MS : CARD_PAYMENT_PAIR_MS;
      const at = row.textClock ?? row.ts;
      if (!Number.isSafeInteger(at) || Math.abs(at! - p.smsTs!) > window || !sameOrAdjacentDate(row.date, date)) continue;
      // Bound rows can still identify the issuer on a replay. Never let a
      // second retained Message take their identity. One matching reference
      // outranks nearby equal instalments, but cannot break a reference tie.
      if (matchedReference && !sameReference) continue;
      ambiguous = match !== undefined && matchedReference === sameReference;
      matchedReference = sameReference;
      match = row;
    }
    return ambiguous ? undefined : match;
  };

  const repaymentFunding = (p: ScannedSms, accountId: string, date: string) => {
    if (!p.repaymentFundingId || p.cardPaymentSide !== 'debit' || p.card?.kind !== 'credit' ||
        p.notificationObservationId || p.captureSource || p.originalCurrency || p.fxSource || p.bestEffort) return;
    const bank = existingAccountById.get(p.repaymentFundingId);
    const card = existingAccountById.get(accountId);
    if (bank?.kind !== 'bank' || bank.cardType || bank.archived || /^\d+$/.test(bank.id) ||
        card?.kind !== 'card' || card.cardType !== 'credit' || card.archived || card.last4 !== p.card.last4 ||
        !card.bankName || bankIdentityForName(card.bankName) !== bankIdentityOfRow(p)) return;
    const cashOutTs = p.repaymentFundingTs ?? p.smsTs;
    return {
      cashOutAccountId: bank.id, cashOutDate: date,
      ...(cashOutTs !== undefined && Number.isSafeInteger(cashOutTs) && cashOutTs > 0 &&
        Number.isFinite(new Date(cashOutTs).getTime()) ? { cashOutTs } : {}),
    };
  };
  // One patch per row survives batch application. Add the funding link to
  // the identity promotion or reparse without displacing either correction.
  const linkRepayment = (prior: Transaction, p: ScannedSms, accountId: string, date: string) => {
    if (!p.repaymentFundingId || prior.accountId !== accountId || prior.amountFils !== p.amountFils ||
        prior.cashOutTs !== undefined || prior.userEdited || prior.transferDecision || prior.reviewConfirmed ||
        prior.bestEffort || prior.source !== 'sms' || !prior.cardPaymentSide || prior.paymentFlowSide ||
        prior.type !== 'income' || !prior.isTransfer || prior.originalCurrency || prior.fxSource ||
        isStatementCaptureSource(prior.captureSource)) return;
    const funding = repaymentFunding(p, accountId, date);
    if (!funding) return;
    // The issuer may already have named a bank, without stating the debit
    // time. Complete that link only from the same bank's own debit.
    if (prior.cashOutAccountId && (prior.cashOutAccountId !== funding.cashOutAccountId ||
        funding.cashOutTs === undefined ||
        (prior.cashOutDate && prior.cashOutDate !== date &&
          (prior.cardPaymentSide === 'debit' || prior.cardPaymentNotifications?.debit)))) return;
    const link = { cardId: accountId, amountFils: prior.amountFils, ...funding };
    for (let i = updates.length - 1; i >= 0; i--) {
      if (updates[i].id !== prior.id) continue;
      if (!updates[i].sourceDateCorrection) updates[i].repaymentLink ??= link;
      return;
    }
    updates.push({ id: prior.id, repaymentLink: link });
  };

  // The user's own category rules, re-applied to rows this device did not
  // parse.
  //
  // On Android the rule is honoured inside the parser: scanInbox passes
  // `state.merchantOverrides` to parseSms, and guessCategory returns the
  // user's answer with `deliberate: true`. On iOS the parse happens in the
  // Cloudflare Worker, which calls parseSms with no overrides at all — and it
  // must stay that way. Shipping the user's category vocabulary to the relay
  // would put "talabat → groceries" on a server whose entire design is that it
  // holds nothing about the user and keeps nothing after acknowledgement.
  //
  // So the rule is applied here instead, on arrival. Without it, the entry
  // sheet's "just future" was a permanent no-op on iOS: recategorise Talabat
  // to Groceries and every later Talabat charge still landed in Dining, with
  // the user redoing the same correction forever.
  //
  // The discriminator is `raw`. A locally-parsed row always carries the source
  // text (`ParsedSms.raw` is required, and parseSms always fills it); a relay
  // row cannot, because the Worker discards Message Content before sealing —
  // `ParsedRelayRow` is typed `raw?: never` for exactly that reason. Skipping
  // rows that have it is what keeps Android from being run through a second,
  // redundant lookup on a merchant name the parser has already resolved. Their
  // text is only asked for the shop's older names (renamed-shop-rules.ts).
  //
  // Rows already in the ledger are not this function's business: an override
  // reaches an existing row only through the two paths below that both refuse
  // to touch `userEdited`, which is what the sheet's "just future" means.
  const overrides = state.merchantOverrides ?? {};
  const billAliases = state.billAliases ?? {};
  const byOldName = rulesOfOldNames(overrides);
  const applyMerchantOverride = (p: ScannedSms): ScannedSms => {
    // Bank bill-pay nicknames are not merchant identities. They are learned by
    // the billIdentity-scoped alias pass below; a global merchant override here
    // could turn a Fishbasket utility nickname and a real Fishbasket purchase
    // into the same category.
    if (p.paymentFlowSide === 'receipt') return p;
    if (p.raw !== undefined) return byOldName(p, p.raw);
    // The rule for this direction first: "expense:talabat" is what the sheet saves, "talabat" is an older one.
    const hit = readMerchantCategoryOverride(overrides, p.merchant, p.type);
    if (!hit || hit === p.categoryGuess) return p;
    // The SAME direction check `categoryOf` makes, because this is the same
    // decision taken on the other platform. Without it a Talabat refund
    // arriving over the relay was filed `dining` — a category the entry sheet
    // will not draw for a credit, so the row's real category is invisible to
    // the person who opens it. `overrideFitsDirection` states why.
    if (!overrideFitsDirection(hit, p.type)) return p;
    // `categoryDeliberate` is what the parser sets on an override hit, and it
    // is load-bearing in both directions: it keeps the row out of the
    // low-confidence accuracy report, and it is the flag heal.ts requires
    // before a rescan may correct a stored category that is not `other`.
    //
    // `categoryPinned` is the narrower fact — this category is the USER's, not
    // ours — and heal.ts needs it to know not to treat the row as one the
    // parser learned to read. Set here for the same reason `categoryOf` sets
    // it on the Android path: it is the same pin, applied a step later.
    return { ...p, categoryGuess: hit, categoryDeliberate: true, categoryPinned: true };
  };
  const applyBillAlias = (p: ScannedSms): ScannedSms => {
    if (p.paymentFlowSide !== 'receipt' || !p.billIdentity) return p;
    const alias = readBillAlias(billAliases, p.merchant, p.billIdentity);
    if (!alias) return p;
    // A bill-specific human correction outranks a merchant-wide guess. The
    // payment remains the same event: amount/date/account evidence is untouched.
    return {
      ...p,
      merchant: alias.title,
      categoryGuess: alias.category,
      categoryDeliberate: true,
      categoryPinned: true,
    };
  };

  // Prefer the fuller SMS when a notification and SMS for one event are in
  // the same scan. Processing a slightly-earlier push first used to leave the
  // guard with no persisted id to supersede, so both rows were appended.
  // Seed verified debits first. A same-page issuer receipt pairing
  // against an unsaved payment would otherwise lose the funding endpoint.
  // PhonePe's notice comes before that of the bank's app: a slow text is about it, and the other is beside it.
  const paysFirst = (p: ScannedSms) => makesPayments(noticeAppOf(p));
  // A booking comes after its payment. Wafra opened on Friday reads PayPal's notice of Wednesday together with the bank's text of Thursday.
  const waiting = parsed.filter((p) => p.channel === 'push' && p.kind === 'transaction' && !p.repaymentFundingId && Number.isFinite(p.smsTs) &&
    p.type === 'expense' && (p.walletTap || awaitsBooking(p, noticeAppOf(p))))
    .map((p) => ({ p, first: { told: toldBy(p), money: p, tap: p.walletTap === true } }));
  // The same card, shop and sum a quarter of an hour apart: the text makes that row, and the tap joins it (dedupe.ts). A
  // tap abroad is worth what Wafra's rate says, and the bank's text another sum: that one waits for the tap's row.
  const joinsItself = (tap: ScannedSms, text: ScannedSms) => tap.walletTap === true && text.smsTs! - tap.smsTs! <= TOLD_TWICE_MS && tap.amountFils === text.amountFils &&
    !!tap.card?.last4 && tap.card.last4 === text.card?.last4 && sameMerchantCapture(tap.merchant, text.merchant);
  const [booked, bookings] = [new Set<ScannedSms>(), new Set<ScannedSms>()];
  if (waiting.length > 0) for (const text of parsed) {
    if (text.channel === 'push' || text.kind !== 'transaction' || text.type !== 'expense' || text.repaymentFundingId || !Number.isFinite(text.smsTs) ||
      isStatementCaptureSource(text.captureSource)) continue;
    const own = waiting.filter(({ p, first }) => text.smsTs! - p.smsTs! > SAME_EVENT_MS && !joinsItself(p, text) && books(first, toldBy(text), text) !== null);
    if (own.length > 0) bookings.add(text);
    for (const { p } of own) booked.add(p);
  }
  const scanOrder = [
    ...parsed.filter((p) => p.channel !== 'push' && p.repaymentFundingId),
    ...parsed.filter((p) => p.channel === 'push' && p.repaymentFundingId),
    ...parsed.filter((p) => p.channel !== 'push' && !p.repaymentFundingId && !bookings.has(p)),
    ...parsed.filter((p) => booked.has(p)),
    ...parsed.filter((p) => bookings.has(p)),
    ...parsed.filter((p) => p.channel === 'push' && !p.repaymentFundingId && !booked.has(p) && paysFirst(p)),
    ...parsed.filter((p) => p.channel === 'push' && !p.repaymentFundingId && !booked.has(p) && !paysFirst(p)),
  ];
  const ordered = scanOrder.map(applyMerchantOverride).map(applyBillAlias);
  // Both evidence cleanup and overrides may copy a row. Wallet needs the
  // caller's own object to acknowledge the right queue record.
  const scannedRowOf = new Map(ordered.map((row, index) =>
    [row, originalByClean?.get(scanOrder[index]) ?? scanOrder[index]] as const));

  // An auto-added row the person undid leaves a durable tombstone. A rescan,
  // parser re-read or history import of the same alert must not re-add it:
  // exact source identity always matches; the observation clock matches only
  // another best-effort reading of the same time, currency and amount.
  const undoneBestEffort = new Set(state.bestEffortUndone ?? []);
  // "Not a transaction" in Review is the person's answer about that message. It holds when an update
  // learns to read it, unless a stored row already carries the same message. One that nearly matches a
  // phone-wallet payment keeps its own route below: that never adds by itself, and the tray knows the answer.
  // "Already recorded" and "Added" hold in a re-read of Wafra's own: with no row left, the person deleted it.
  const answeredWith = (...outcomes: string[]) => (state.reviewTray?.tombstones ?? [])
    .filter((entry) => outcomes.includes(entry.outcome) && entry.expiresAt > today.getTime())
    .map((entry) => canonicalCaptureSourceKey(entry.sourceKey));
  const noRowOfItsOwn = new Set(answeredWith('dismissed', ...(automaticReread ? ['duplicate'] : [])));
  // An iPhone message Review asked about live comes back from Message History under Apple's id (message-copies.ts). The
  // person's answer stands for that copy too: "Add" is the row they made, "Not a transaction" and "Already recorded" are
  // no row at all. A question still open waits below for the copy's row, unless it asks about a possible double: then the
  // copy waits with it. A text that was joined to an Apple Pay purchase needs no second question either.
  const liveOnly = (entry: { sourceKey: string; expiresAt: number }) =>
    entry.expiresAt > today.getTime() && !canonicalCaptureSourceKey(entry.sourceKey).startsWith('h');
  const answeredAs = (entry: { sourceKey: string; outcome: string }): { row?: string } | null => {
    if (entry.outcome === 'dismissed' || entry.outcome === 'duplicate') return {};
    const row = entry.outcome === 'added' ? priorBySmsKey.get(canonicalCaptureSourceKey(entry.sourceKey)) : undefined;
    return row ? { row: row.id } : null;
  };
  const historyRows = importMoney === null ? [] : ordered.filter((p) => {
    const key = p.sourceEventId?.length === 64 && (p.kind === 'transaction' || p.kind === 'cardPayment') ? smsKeyOf(p) : undefined;
    return key !== undefined && !compatiblePrior(key, p);
  });
  const joinedLive = new Map(historyRows.length === 0 ? [] : matchableTransactions().filter((row) => row.walletBound).map((row) => [row.smsKey, row.id] as const));
  const askedLive = historyRows.length === 0 ? new Map<ScannedSms, { row?: string; open?: string }>()
    : pairMessageCopies<{ row?: string; open?: string }, ScannedSms>([
      ...[...joinedLive].map(([smsKey, row]) => [{ row }, saidByLiveKey(smsKey, importMoney!)] as const),
      ...(state.reviewTray?.tombstones ?? []).flatMap((entry) => {
        const answer = entry.said && liveOnly(entry) && !joinedLive.has(canonicalCaptureSourceKey(entry.sourceKey)) ? answeredAs(entry) : null;
        return answer ? [[answer, entry.said!] as const] : [];
      }),
      ...(state.reviewTray?.pending ?? [])
        .filter((item) => liveOnly(item) && item.channel !== 'push' && !asksAboutRefund(item))
        .map((item) => [item.attentionReason ? {} : { open: item.sourceKey }, saidByReview(item)] as const),
    ], historyRows.map((p) => [p, saidByRow(p, importMoney!)] as const));

  // Payments the person deleted, when this is a re-read of Wafra's own. They go
  // first and only through the duplicate guard, so a bank's second message about
  // the same payment is recognised exactly as if the payment were still here.
  const deletedKeys = new Set([...Object.keys(deleted?.alerts ?? {}), ...(automaticReread ? answeredWith('added') : [])]);
  const deletedAlerts = new Set(deletedKeys.size === 0 ? [] : ordered.filter((p) => {
    const smsKey = p.kind === 'transaction' || p.kind === 'cardPayment' ? smsKeyOf(p) : undefined;
    if (!smsKey) return false;
    // A row an older version saved knew its message only by time and amount.
    const key = deletedKeys.has(smsKey) ? smsKey : `s${p.smsTs}-${p.amountFils}`;
    // A stored row with this identity is healed below, never treated as deleted.
    if (!deletedKeys.has(key) || compatiblePrior(smsKey, p) || stableLocalPrior(p)) return false;
    return deletedKeys.delete(key); // one entry explains one message
  }));

  for (let p of deletedAlerts.size === 0 ? ordered : [...deletedAlerts, ...ordered.filter((row) => !deletedAlerts.has(row))]) {
    if (undoneBestEffort.size > 0 && p.kind === 'transaction') {
      const undoKey = smsKeyOf(p);
      if ((undoKey && undoneBestEffort.has(undoKey)) ||
        (p.bestEffort && undoneBestEffort.has(bestEffortObservationKey(p.smsTs, p.currency, p.amountFils) ?? ''))) continue;
    }
    if (noRowOfItsOwn.size > 0 && p.kind !== 'billDue') {
      const key = smsKeyOf(p);
      if (key && noRowOfItsOwn.has(key) && !compatiblePrior(key, p) && !walletNearMatchFor(p, null, key)) continue;
    }
    const live = askedLive.get(p);
    if (live && !live.open) {
      if (live.row) {
        promoteMatchedHistory(live.row, smsKeyOf(p)!, p);
        guard().consume(live.row);
      }
      continue;
    }
    if (undoneBestEffort.size > 0 && p.kind === 'cardPayment') {
      // Distinct provider/GUID identities are distinct payments even when
      // their card, amount and clock match. Generic t/s keys may belong to
      // ordinary spending and are never settlement identity.
      if (p.sourceEventId) {
        const exact = smsKeyOf(p);
        if (exact && undoneBestEffort.has(exact)) continue;
      } else if (p.bestEffort) {
        const scoped = bestEffortCardPaymentObservationKey({ ts: p.smsTs, amountFils: p.amountFils,
          captureInstrument: captureInstrumentOf(p), cardPaymentSide: p.cardPaymentSide }, p.currency);
        if (scoped && undoneBestEffort.has(scoped)) continue;
      }
    }
    const date = p.date ?? toISODate(new Date());
    if (p.kind === 'billDue') {
      // Same stale-misread sweep the cardStatement branch does below, and it
      // was missing here — so a reminder the old parser had booked as a real
      // expense stayed in the ledger forever after the parser learned to read
      // it. healPatch cannot help: it rewrites a row, it cannot delete one,
      // and there is no patch that turns an expense into "this never
      // happened". The user who reported it carried twelve AED 775.81 e&
      // charges for bills that were only ever due.
      const staleKey = smsKeyOf(p);
      const misread = (staleKey ? priorBySmsKey.get(staleKey) : undefined) ?? stableLocalPrior(p);
      if (misread && !misread.isTransfer && !misread.userEdited && !misread.transferDecision) {
        updates.push({ id: misread.id, remove: true });
      }
      // A full Android reread and a multi-year iOS history search must not
      // silently resurrect a utility account the user left years ago as a new
      // recurring bill. Only a current reminder becomes a live obligation.
      const historicalBillDate = p.date ?? (
        Number.isFinite(p.smsTs) ? toISODate(new Date(p.smsTs!)) : null
      );
      const staleOrUndatedBill = !historicalBillDate || historicalBillDate < staleDueCutoff;
      // A bill the person deleted is not made again by a reminder that was already there. Nor is one 1.0.8 had made
      // from this reminder and that is gone: it is no payment, so nobody is asked, and the next reminder makes it again.
      const itsBill = (bill: Pick<Bill, 'title' | 'importIdentity'>) =>
        sameReminder(bill, { title: p.merchant, importIdentity: p.billIdentity });
      const deletedBill = deleted?.bills?.some((bill) => p.smsTs !== undefined && p.smsTs <= bill.at && itsBill(bill)) ||
        (staleKey !== undefined && mayBeSettled(p, staleKey) && !state.bills.some(itsBill));
      if (
        p.merchant !== 'Bill payment' &&
        !staleOrUndatedBill && !deletedBill
      ) billDues.push(p);
      continue;
    }
    if (p.kind === 'cardStatement') {
      // A due reminder previously mis-imported as a fake expense gets
      // dropped now that the parser recognizes what it is.
      const staleKey = smsKeyOf(p);
      const misread = (staleKey ? priorBySmsKey.get(staleKey) : undefined) ?? stableLocalPrior(p);
      if (misread && !misread.isTransfer && !misread.userEdited && !misread.transferDecision) {
        updates.push({ id: misread.id, remove: true });
      }
      const dueDate = resolveYearlessDueDate(p);
      if (!dueDate) continue;
      if (dueDate < staleDueCutoff) continue;
      // A credit balance is a statement that says nothing is owed. It is kept
      // (it supersedes the previous statement) at a zero total.
      const creditBalance = statementTotalIsCredit(p);
      const totalDueFils = creditBalance ? 0 : p.amountFils;
      // Issue evidence for payment allocation: the observation time bounds the
      // issue date from above; a bank-stated statement date is exact. The
      // parser states it only when the SMS labels it ("Statement date ...");
      // it is still validated here because relay and backup rows reach this too.
      const statedIssue: unknown = p.statementDate;
      const evidence: StatementIssueEvidence = {};
      if (Number.isFinite(p.smsTs) && p.smsTs! > 0) evidence.observedAt = p.smsTs!;
      if (typeof statedIssue === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(statedIssue) && statedIssue < dueDate) {
        evidence.statementDate = statedIssue;
      }
      const statementBank = bankFromHint(p) ?? bankFromSender(p.sender);
      const bankOnlyCandidates = !p.card && statementBank
        ? accountCandidates.filter(
            ({ ref, account }) =>
              account.kind === 'card' &&
              effectiveCardType(ref, account) === 'credit' &&
              account.bankName !== undefined &&
              bankIdentityForName(account.bankName) ===
                bankIdentityForName(statementBank.name),
          )
        : [];
      // A statement without a PAN is useful only when its authenticated sender
      // identifies exactly one credit card. Otherwise keep it staged rather
      // than inventing a card or turning the quoted due into a transaction.
      if (!p.card && bankOnlyCandidates.length !== 1) continue;
      // Nor may the one card left at a bank inherit the statement of another
      // card the person deleted there since.
      if (!p.card && statementBank && deletedSince(p, (account) => account.cardType === 'credit' &&
        account.bankName !== undefined &&
        bankIdentityForName(account.bankName) === bankIdentityForName(statementBank.name))) continue;
      const bankOnlyAccountId = bankOnlyCandidates[0]?.ref;
      const matchingDues = state.cardDues.filter(
        (due) =>
          due.dueDate === dueDate &&
          // A credit balance supersedes whatever this statement said before,
          // so it finds the earlier reading whatever total that one stored.
          (creditBalance || due.totalDueFils === totalDueFils) &&
          (p.card
            ? matchesCard(
                due.accountId,
                accountAtRef(due.accountId),
                p.card.last4,
                p.card.kind as ResolvedCardKind,
                statementBank?.name,
              )
            : due.accountId === bankOnlyAccountId),
      );
      const dueAccounts = [...new Set(matchingDues.map((due) => due.accountId))];
      // Two matching obligations are already ambiguous; another reminder is
      // not evidence for choosing one or inventing a third card.
      if (dueAccounts.length > 1) continue;
      const checkpoint = staleKey && mayBeSettled(p, staleKey) ? planCheckpoint() : null;
      const accountId = p.card
        ? resolveAccount(p, dueAccounts[0], true).accountId
        : bankOnlyAccountId ?? '';
      if (!accountId) continue;
      // 1.0.8 had made a card from this statement. It is gone, so the person may have deleted it: told, not made again.
      const gone = checkpoint && !existingAccountById.has(accountId) ? questionAbout(p, staleKey!) : null;
      if (gone) {
        restoreCheckpoint(checkpoint!);
        unanswered.push(gone);
        continue;
      }
      noteSnapshot(accountId, p);
      const statedLimit: unknown = p.creditLimitFils;
      if (typeof statedLimit === 'number' && Number.isSafeInteger(statedLimit) && statedLimit > 0 &&
          Number.isFinite(p.smsTs) && (!creditLimits[accountId] || p.smsTs! > creditLimits[accountId].ts)) {
        creditLimits[accountId] = { fils: statedLimit, ts: p.smsTs! };
      }
      const existingDue = matchingDues.find((due) => due.accountId === accountId);
      const improvesMinimum =
        existingDue !== undefined &&
        p.minDueFils !== null &&
        (existingDue.minDueEstimated === true || existingDue.minDueFils !== p.minDueFils);
      const removesWrongMarketEstimate =
        existingDue !== undefined &&
        p.currency === 'SAR' &&
        p.minDueFils === null &&
        existingDue.minDueEstimated === true &&
        existingDue.minDueFils !== 0;
      const removesContradictoryMinimum =
        existingDue !== undefined &&
        p.minDueFils === null &&
        existingDue.minDueFils > existingDue.totalDueFils;
      // A parser-version rescan of an identical obligation is idempotent. A
      // newly authoritative minimum, or removing the old UAE-only 5% fallback
      // from a Saudi due, is the reason to re-offer it to the reducer's
      // monotonic due merge.
      // v47 could retain a contradictory minimum above this exact statement's
      // total. Re-offer the corrected unknown minimum so the merge can repair
      // it without resetting payment evidence or weakening a valid minimum.
      const clearsToCredit = creditBalance && existingDue !== undefined &&
        (existingDue.totalDueFils > 0 || existingDue.minDueFils > 0);
      if (existingDue && !improvesMinimum && !removesWrongMarketEstimate && !removesContradictoryMinimum &&
        !clearsToCredit) continue;
      // The parser reaches this branch only with statement structure and
      // forces card.kind=credit. That is authoritative evidence which upgrades
      // a debit fallback; rejecting it is what stranded real statements.
      const statementDue: Omit<CardDue, 'id'> & StatementIssueEvidence = {
        accountId,
        totalDueFils,
        // 5% is a common UAE card minimum, but it is not this card's minimum
        // unless the bank said so. A Saudi statement gets no UAE-derived
        // placeholder at all. Both remain flagged so nothing quotes an
        // unstated value back as the bank's figure. A credit balance has
        // nothing to pay, so nothing to estimate.
        minDueFils: creditBalance
          ? 0
          : p.minDueFils ?? (p.currency === 'AED' ? estimatedMinimumFils(p.amountFils) : 0),
        minDueEstimated: creditBalance ? undefined : p.minDueFils === null ? true : undefined,
        dueDate,
        paidFils: 0,
        ...evidence,
        // Tells the reducer's monotonic merge that zero is the bank's answer,
        // not a lower reading to be outvoted by the stored debt.
        ...(creditBalance ? { creditBalance: true as const } : {}),
      };
      newDues.push(statementDue);
      continue;
    }
    if (p.kind === 'cardPayment') {
      const smsKey = smsKeyOf(p);
      const cardPaymentSide = cardPaymentSideOf(p);
      if (deletedAlerts.has(p)) {
        // Its card is needed only to recognise the message about the other side.
        const checkpoint = planCheckpoint();
        const { accountId } = resolveAccount(p, '', false, false);
        restoreCheckpoint(checkpoint);
        if (accountId) {
          guard().add({ date, amountFils: p.amountFils, title: p.merchant, type: 'income', smsKey, ts: p.smsTs,
            channel: p.channel, accountId, eventKind: 'cardPayment', cardPaymentSide, captureInstrument: captureInstrumentOf(p) });
        }
        continue;
      }
      const notified = notificationPaymentFor(p, cardPaymentSide, date, smsKey);
      if (notified && cardPaymentSide === 'debit') {
        p = { ...p, bankHint: existingAccountById.get(notified.accountId)?.bankName, sender: undefined };
      }
      const exactPrior = smsKey ? sameStatementUploadOrNone(compatiblePrior(smsKey, p), p) : undefined;
      if (exactPrior) {
        // Admit a date-only correction before account discovery or snapshots;
        // new issuer evidence must not create an unused account as a side effect.
        // A re-import may change this one date only when the parser reproduced
        // the known template error from the exact original Apple Message.
        // Keep this separate from fuzzy healing and from account/role repairs.
        const proof = p.dateRepairFrom && p.date && p.sourceEventId &&
          /^[a-f0-9]{64}$/.test(p.sourceEventId) && p.smsTs !== undefined && exactPrior.captureInstrument
          ? { from: p.dateRepairFrom, to: p.date, sourceKey: `h${p.sourceEventId}`,
              observedAt: p.smsTs, amountFils: p.amountFils, accountId: exactPrior.accountId,
              instrument: { last4: exactPrior.captureInstrument.last4, kind: exactPrior.captureInstrument.kind,
                ...(exactPrior.captureInstrument.bankIdentity ? { bankIdentity: exactPrior.captureInstrument.bankIdentity } : {}) } }
          : undefined;
        if (proof && sourceDateCount(state.transactions, proof.sourceKey) === 1 &&
            p.cardPaymentSide === 'receipt' && exactPrior.captureInstrument && p.card &&
            compatibleCaptureInstrument(exactPrior.captureInstrument, captureInstrumentOf(p)) &&
            canApplySourceDateCorrection(exactPrior, proof)) {
          updates.push({ id: exactPrior.id, sourceDateCorrection: proof });
          continue;
        }
      }
      if (!exactPrior && notified?.viaPush && !notified.smsKey && smsKey && !promotedPayments.has(notified.id)) {
        // Replace only the observation identity. The promotion helper keeps
        // edits pinned and the original row retains its funding account/date
        // and both queue receipts. Index the SMS in this batch so its other
        // leg pairs once and distinct same-side GUIDs remain distinct.
        if (cardPaymentSide === 'receipt' && !notified.userEdited) noteSnapshot(notified.accountId, p);
        promoteMatchedHistory(notified.id, smsKey, p, notified.accountId, cardPaymentSide);
        linkRepayment(notified, p, notified.accountId, date);
        const duplicate = guard();
        duplicate.consume(notified.id);
        duplicate.add({
          date, amountFils: p.amountFils, title: p.merchant, type: 'income',
          smsKey, ts: p.smsTs, channel: p.channel, accountId: notified.accountId,
          eventKind: 'cardPayment', cardPaymentSide, captureInstrument: notified.captureInstrument,
          cashOutAccountId: notified.cashOutAccountId ?? repaymentFunding(p, notified.accountId, date)?.cashOutAccountId,
          ...(liveMessageObservation(p) ? { id: notified.id, liveObservation: true } : {}),
        });
        continue;
      }
      const stablePrior = exactPrior ?? sameStatementUploadOrNone(stableLocalPrior(p), p);
      const prior = stablePrior;
      const checkpoint = smsKey && !prior && mayBeSettled(p, smsKey) ? planCheckpoint() : null;
      const resolution = resolveAccount(p, prior?.accountId);
      const { accountId } = resolution;
      if (!accountId) continue;
      if (resolution.confident) noteSnapshot(accountId, p);
      if (exactPrior) {
        if (isStatementCaptureSource(p.captureSource)) {
          claimStatementOccurrence(exactPrior, p);
          guard().consume(exactPrior.id);
        }
        // Exact retained-message identity is already one-to-one. Do not build
        // the generalized duplicate/cross-channel indexes just to rediscover
        // the same row during a parser backfill.
        healFromReparse(
          smsKey,
          p,
          resolution.confident ? accountId : undefined,
          cardPaymentSide,
          exactPrior,
        );
        linkRepayment(exactPrior, p, accountId, date);
        continue;
      }
      if (!exactPrior && stablePrior) {
        healFromReparse(
          undefined,
          p,
          resolution.confident ? accountId : undefined,
          cardPaymentSide,
          stablePrior,
        );
        linkRepayment(stablePrior, p, accountId, date);
        continue;
      }
      const legacyStatementPayment = resolution.confident
        ? legacyStatementPaymentPrior(p, accountId) : undefined;
      if (legacyStatementPayment) {
        consumedLegacyStatementPayments.add(legacyStatementPayment.id);
        healFromReparse(undefined, p, accountId, cardPaymentSide, legacyStatementPayment);
        claimStatementOccurrence(legacyStatementPayment, p);
        guard().consume(legacyStatementPayment.id);
        continue;
      }
      // A card payment lands as income into the card account.
      const funding = repaymentFunding(p, accountId, date);
      const candidate = {
        date, amountFils: p.amountFils, title: p.merchant,
        type: 'income' as const, smsKey, ts: p.smsTs, channel: p.channel, raw: p.raw,
        captureSource: p.captureSource,
        ...statementFactsOf(p),
        accountId, eventKind: 'cardPayment' as const, cardPaymentSide,
        cashOutAccountId: funding?.cashOutAccountId,
        captureInstrument: captureInstrumentOf(p),
        ...(liveMessageObservation(p) ? { liveObservation: true } : {}),
      };
      const duplicate = guard();
      if (duplicate.has(candidate)) {
        const matchedId = duplicate.takeMatchedId();
        const matchedPrior = matchedId ? priorById().get(matchedId) : undefined;
        if (statementRowKey(p) && matchedPrior) {
          claimStatementOccurrence(matchedPrior, p);
          continue;
        }
        const matchedSide = matchedId
          ? promotedPayments.get(matchedId)?.cardPaymentSide ?? matchedPrior?.cardPaymentSide : undefined;
        const matchedOppositeSettlementSide =
          matchedSide !== undefined &&
          cardPaymentSide !== undefined &&
          matchedSide !== cardPaymentSide;
        if (p.sourceEventId && matchedId && !matchedOppositeSettlementSide) {
          // Preserve the one-to-one live/history pairing in the actual batch.
          // Otherwise h1 is discarded here, h2 reaches the reducer alone and
          // fuzzy reconciliation folds h2 into the still-live row as well.
          promoteMatchedHistory(
            matchedId,
            smsKey!,
            p,
            resolution.confident ? accountId : undefined,
            cardPaymentSide,
          );
          if (matchedPrior?.notificationObservationId && !matchedPrior.smsKey?.startsWith('h')) {
            // Retire the provisional same-side entry too. Otherwise another
            // GUID can take the just-bound identity via a fuzzy title match.
            duplicate.consume(matchedId);
            duplicate.add(candidate);
          } else duplicate.consumeCapture(matchedId);
        }
        // A row imported as a plain expense before this message was
        // recognized as a card payment becomes a transfer now.
        healFromReparse(
          smsKey,
          p,
          resolution.confident ? accountId : undefined,
          cardPaymentSide,
        );
        if (matchedPrior) linkRepayment(matchedPrior, p, accountId, date);
        continue;
      }
      const question = checkpoint ? questionAbout(p, smsKey!) : null;
      if (question) {
        // Its bank's message about the other side needs no second one.
        duplicate.add(candidate);
        restoreCheckpoint(checkpoint!);
        unanswered.push(question);
        continue;
      }
      const payment: Omit<Transaction, 'id'> = {
        type: 'income', // money arriving INTO the card account
        amountFils: p.amountFils,
        category: 'other',
        accountId,
        title: p.merchant,
        date,
        ts: p.smsTs,
        source: 'sms',
        smsKey,
        captureSource: p.captureSource,
        ...statementFactsOf(p),
        ...(p.bestEffort ? { bestEffort: p.bestEffort } : {}),
        cardPaymentSide,
        isTransfer: true,
        captureInstrument: captureInstrumentOf(p),
        ...funding,
        ...(liveMessageObservation(p) ? { messageObservationId: p.messageObservationId, readByParser: PARSER_VERSION } : {}),
      };
      duplicate.add(candidate, payment);
      transactions.push(payment);
      continue;
    }
    // Plain transaction. transferHint = the bank-side leg of a card payment /
    // own-account transfer: keep it for balances, exclude it from spending.
    const smsKey = smsKeyOf(p);
    const exactPrior = smsKey ? sameStatementUploadOrNone(compatiblePrior(smsKey, p), p) : undefined;
    const sourceCorrectionPrior = exactPrior ? undefined : legacyTransferSourcePrior(p);
    const stablePrior = exactPrior ?? sameStatementUploadOrNone(stableLocalPrior(p), p) ?? sourceCorrectionPrior;
    const prior = stablePrior;
    // The event the alert text itself stated (clock to the second, money,
    // card): lets a re-posted bank-app notification, or the SMS about it, be
    // matched however long after the first copy it was delivered. Statement
    // rows carry no source text and keep their own one-to-one matcher.
    const textClock = textClockOf(p);
    const eventIdentity = isStatementCaptureSource(p.captureSource) ? undefined : captureEventIdentity({
      raw: p.raw, amountFils: p.amountFils, type: p.type, currency: p.currency,
      captureInstrument: captureInstrumentOf(p),
    });
    const balanceKey = isStatementCaptureSource(p.captureSource) ? undefined : p.captureBalanceKey ?? captureBalanceKey(p.raw);
    const teller = tellerOf(p);
    const captureCandidate = {
      date, amountFils: p.amountFils, title: p.merchant,
      type: p.type, smsKey, ts: p.smsTs, channel: p.channel, raw: p.raw,
      ...(teller ? { app: teller } : {}),
      ...(textClock !== undefined ? { textClock } : {}),
      captureSource: p.captureSource,
      ...statementFactsOf(p),
      ...(liveMessageObservation(p) ? { liveObservation: true } : {}),
      ...(p.walletTap ? { walletTap: true } : p.walletTapTs !== undefined ? { walletTapTs: p.walletTapTs } : {}),
      eventKind: 'transaction' as const,
      captureInstrument: captureInstrumentOf(p),
      ...(eventIdentity ? { eventIdentity } : {}),
      ...(balanceKey ? { captureBalanceKey: balanceKey } : {}),
      // Differing stated balances prove two movements (see dedupe.ts).
      ...statedBalanceOf(p),
      ...transferPairFactsOf(p),
    };
    if (deletedAlerts.has(p)) {
      guard().add(captureCandidate);
      continue;
    }
    const protectedEditedPush = exactPrior ? undefined : protectedEditedPushFor(p, date);
    if (protectedEditedPush && smsKey) {
      protectedEditedPushConsumed.add(protectedEditedPush.id);
      gotText.set(protectedEditedPush.id, captureInstrumentOf(p));
      markRowBooked(protectedEditedPush.id, p);
      protectedReplacementCandidates.push(captureCandidate);
      // This is deliberately the rare escape hatch that may instantiate the
      // generalized matcher: preserving a user-edited push needs its consumed
      // state reflected immediately so a second genuine SMS cannot reuse it.
      const duplicate = guard();
      duplicate.consume(protectedEditedPush.id);
      duplicate.add(captureCandidate);
      if (p.sourceEventId) {
        promoteMatchedHistory(protectedEditedPush.id, smsKey, p);
      }
      continue;
    }
    if (sourceCorrectionPrior?.userEdited && smsKey) {
      // Promote technical identity only. Resolving a new account first would
      // create an unused account even though the user's assignment is kept.
      promoteMatchedHistory(sourceCorrectionPrior.id, smsKey, p);
      const duplicate = guard();
      duplicate.consume(sourceCorrectionPrior.id);
      duplicate.add(captureCandidate);
      continue;
    }
    // Cross-channel supersession has to run before account resolution because
    // a protected push row may already be the one durable event. Resolving the
    // fuller SMS first can mint an unused account even though the SMS is then
    // deduped against that user-edited push. Exact retained-message identities
    // skip this entirely and stay on the lightweight history fast path.
    if (!exactPrior) {
      const duplicate = guard(captureCandidate);
      const protectedSupersededId = duplicate.supersedes(captureCandidate);
      if (protectedSupersededId && priorById().get(protectedSupersededId)?.userEdited) {
        duplicate.consume(protectedSupersededId);
        gotText.set(protectedSupersededId, captureInstrumentOf(p));
        markRowBooked(protectedSupersededId, p);
        if (p.sourceEventId && smsKey) {
          promoteMatchedHistory(protectedSupersededId, smsKey, p);
        }
        duplicate.add(captureCandidate);
        continue;
      }
    }
    // A proven business receipt without a readable instrument is money in,
    // not permission to attach it to the first (possibly hidden) bank account.
    // Preserve old explicit/user assignments. Only the reproduced partial-mask
    // format can repair an existing fallback through exact source identity.
    const partialAccount = p.raw?.match(/\baccount\s+(?:no\.?|number)?\s*[:#]?\s*([0-9xX*]{4,40})(?![0-9xX*])/i)?.[1];
    const provenPartialMask = !!partialAccount && /[x*][0-9]{1,3}$/i.test(partialAccount);
    const unassignedIncome = !p.card && p.type === 'income' && p.categoryGuess === 'business' &&
      p.categoryDeliberate && !p.transferHint && !prior?.userEdited && !prior?.captureInstrument &&
      (!prior || provenPartialMask || prior.accountId === UNASSIGNED_INCOME_ACCOUNT_ID);
    // A possible Wallet duplicate may be held back below. Resolution must then
    // leave no trace (no new account, learned card facts or balance snapshot)
    // until the alert is actually posted or bound.
    const resolutionCheckpoint = smsKey && !prior && (mayBeSettled(p, smsKey) || tellsOfOneDeleted(p) || walletNearMatchFor(p, null, smsKey))
      ? planCheckpoint() : null;
    const resolution = unassignedIncome
      ? { accountId: UNASSIGNED_INCOME_ACCOUNT_ID, confident: false }
      : resolveAccount(p, prior?.accountId, false, !prior?.userEdited);
    const { accountId } = resolution;
    if (!accountId) continue;
    if (resolution.confident) noteSnapshot(accountId, p);
    const healedAccountId = resolution.confident || unassignedIncome ||
      (!prior?.userEdited && !prior?.captureInstrument && accountId === UNASSIGNED_TRANSACTION_ACCOUNT_ID) ||
      (!prior?.userEdited && isUnassignedTransferAccount(accountId)) ? accountId : undefined;
    if (exactPrior) {
      if (isStatementCaptureSource(p.captureSource)) {
        claimStatementOccurrence(exactPrior, p);
        guard().consume(exactPrior.id);
      }
      healFromReparse(smsKey, p, healedAccountId, undefined, exactPrior);
      continue;
    }
    const duplicate = guard();
    const statementReceipt = resolution.confident ? statementPaymentReceiptPrior(p, accountId) : undefined;
    if (statementReceipt) {
      consumedLegacyStatementPayments.add(statementReceipt.id);
      duplicate.consume(statementReceipt.id);
      continue;
    }
    const statementPrior = !exactPrior && !stablePrior && resolution.confident
      ? statementTransferPrior(p, accountId)
      : undefined;
    if (statementPrior) {
      healFromReparse(undefined, p, accountId, undefined, statementPrior);
      claimedTransfers.add(statementPrior.id);
      claimStatementOccurrence(statementPrior, p);
      duplicate.consume(statementPrior.id);
      continue;
    }
    const accountForMatchedPrior = (matched: Transaction | undefined) =>
      (unassignedIncome || accountId === UNASSIGNED_TRANSACTION_ACCOUNT_ID) &&
        (matched?.captureInstrument || matched?.userEdited)
        ? undefined : healedAccountId;
    if (sourceCorrectionPrior && smsKey) {
      promoteMatchedHistory(sourceCorrectionPrior.id, smsKey, p, healedAccountId);
      duplicate.consume(sourceCorrectionPrior.id);
      duplicate.add({ ...captureCandidate, accountId });
      continue;
    }
    if (!exactPrior && stablePrior) {
      healFromReparse(
        undefined,
        p,
        healedAccountId,
        undefined,
        stablePrior,
      );
      continue;
    }
    const transferEvidence = buildTransferEvidence(p, resolution.confident);
    const candidate = { ...captureCandidate, accountId, transferEvidence: transferEvidence ?? p.transferEvidence };
    if (duplicate.has(candidate)) {
      markBookedAtOnce(p);
      const joined = duplicate.takeJoined();
      if (joined?.newApp) noteTeller(joined.row, candidate);
      if (joined && p.walletTapTs !== undefined) noteTap(joined.row, p.walletTapTs);
      teachShopOf(p, candidate);
      const absorbed = duplicate.takeAbsorbed();
      if (absorbed?.told) closeAnsweredBooking(absorbed.targetId, p);
      noteAbsorbed(absorbed, candidate);
      const notice = absorbed?.told && absorbed.targetId ? priorById().get(absorbed.targetId) : undefined;
      if (notice?.source === 'sms' && !notice.userEdited) taught.push({ id: notice.id, ...accountFromCopy(notice, p, resolution) });
      const matchedId = duplicate.takeMatchedId();
      const matchedPrior = matchedId ? priorById().get(matchedId) : undefined;
      if (p.channel !== 'push') for (const id of [absorbed?.targetId, matchedId]) if (id) gotText.set(id, captureInstrumentOf(p));
      if (statementRowKey(p) && matchedPrior) {
        claimStatementOccurrence(matchedPrior, p);
        continue;
      }
      if (matchedPrior && isUntoldTypedRow(matchedPrior)) {
        // "Shoprite 25.00", typed: this is its message, and tonight's second 25.00 there is not.
        toldTypedRows.add(matchedPrior.id);
        noteAbsorbed({ targetId: matchedPrior.id, candidate: null, told: true }, candidate);
        continue;
      }
      if (p.sourceEventId && matchedId) {
        // Promote the matched live capture to the exact retained-Message key.
        // The next distinct history GUID can then survive reducer hydration.
        promoteMatchedHistory(
          matchedId,
          smsKey!,
          p,
          accountForMatchedPrior(matchedPrior),
        );
        // One stored row is indexed by both title and capture channel. A
        // history match consumes it in both places or h2 can reuse the push
        // index after h1 consumed the title index.
        duplicate.consume(matchedId);
      } else if (p.channel !== 'push' || !updates.some((patch) => patch.id === matchedId && patch.viaPush === false)) {
        // A notice adds nothing to the row that a text of this scan has just taken over.
        // An older notification row can match this authoritative SMS through
        // the duplicate index while having a different timestamp/s-key. Heal
        // the row we actually matched so newly learned accounting roles reach
        // existing ledgers instead of only clean imports.
        healFromReparse(
          smsKey,
          p,
          accountForMatchedPrior(matchedPrior),
          undefined,
          matchedPrior,
        );
      }
      continue;
    }
    // The same charge already in the ledger from a bank-app notification.
    // The SMS is the better read, so it rewrites that row rather than
    // becoming a second one.
    const nearest = duplicate.supersedes(candidate);
    // An open question knows its own text within SAME_EVENT_MS (two minutes). Further away it may be the text of the next
    // "TfL £1.75": asked about beside the same payment, never taken for the first without a word.
    const asked = nearest?.startsWith(ASKED_PREFIX) ? samePaymentReviews.find(({ id }) => nearest === `${ASKED_PREFIX}${id}`) : undefined;
    const unsure = asked && alertsApart({ at: asked.observedAt }, { at: p.smsTs!, clock: textClock }) > SAME_EVENT_MS ? asked.walletTransactionId : undefined;
    const supersededId = unsure ? null : nearest;
    if (supersededId) {
      markBookedAtOnce(p);
      markRowBooked(supersededId, p);
      closeAnsweredBooking(supersededId, p);
      const notice = priorById().get(supersededId);
      if (notice && aloneNamesShop({ title: notice.title, transfer: notice.isTransfer === true }, { title: p.merchant })) {
        // PhonePe said "Kumar Stores", and the text only "debited thru UPI": the row keeps its shop and learns the account.
        teach({ stored: notice }, false, accountFromCopy(notice, p, resolution));
        noteAbsorbed({ targetId: supersededId, candidate: null, told: true }, candidate);
      } else if (!supersededId.startsWith(ASKED_PREFIX) && !notice?.userEdited) {
        const transferEvidence = buildTransferEvidence(p, resolution.confident);
        updates.push({
          id: supersededId,
          ...(balanceKey ? { captureBalanceKey: balanceKey } : {}),
          title: p.merchant,
          category: p.categoryGuess,
          type: p.type,
          ...(accountForMatchedPrior(priorById().get(supersededId)) ? { accountId } : {}),
          ts: p.smsTs,
          ...(textClock !== undefined ? { textClock } : {}),
          smsKey,
          viaPush: false,
          ...keepTeller(notice, p),
          // The bank's text replaced a wallet's own alert: the row now stands on the bank's word.
          ...(priorById().get(supersededId)?.walletTap
            ? { walletTapTs: priorById().get(supersededId)!.ts, ...(p.authorised ? { unbooked: true } : {}) } : {}),
          ...(p.card ? { captureInstrument: mergeCaptureInstrument(
            captureInstrumentOf(p), priorById().get(supersededId)?.captureInstrument) } : {}),
          isTransfer: p.transferHint,
          ...(transferEvidence ? { transferEvidence } : {}),
          ...(priorById().get(supersededId)?.transferEvidence && !transferEvidence
            ? { clearTransferEvidence: true as const } : {}),
          paymentFlowSide: p.paymentFlowSide,
          billIdentity: p.billIdentity,
          billerAccountTail: billerAccountTailOf(p),
          // The superseding reading's markers, and none it does not carry.
          clearLogoMarkers: true,
          ...viaProcessorOf(p),
          ...cardPurchaseOf(p),
          paymentInstrumentSource:
            resolution.confident && p.paymentFlowSide === 'receipt' && p.card
              ? 'alert'
              : undefined,
        });
      }
      // One notification is one charge. Two AED 25 SMS a minute apart used to
      // supersede the SAME push row twice; the store keys patches by id and
      // keeps the last, so the first message's charge was never written at
      // all — AED 25 of spending gone, with no duplicate to hint at it.
      duplicate.consume(supersededId);
      gotText.set(supersededId, captureInstrumentOf(p));
      duplicate.add(candidate);
      continue;
    }
    // Wallet binding is the last identity claim, after every exact, stable,
    // source-correction, protected-push, duplicate and supersede path above
    // has declined this message: one SMS may explain at most one stored row.
    // The resolved card must be the Wallet row's own account, so its balance
    // snapshot above belongs to the same confident resolution.
    const walletPrior = smsKey && resolution.confident ? applePayWalletPriorFor(p) : undefined;
    if (walletPrior && smsKey && walletPrior.accountId === accountId) {
      boundWalletRows.add(walletPrior.id);
      duplicate.add(candidate);
      promoteMatchedHistory(walletPrior.id, smsKey, p);
      // The bound row stays a Wallet purchase for this purchase's other alerts.
      const bindingUpdate = updates[updates.length - 1];
      const bound = { walletBound: true as const, ...(p.authorised ? { unbooked: true } : {}) };
      if (bindingUpdate?.id === walletPrior.id) Object.assign(bindingUpdate, bound);
      else updates.push({ id: walletPrior.id, ...bound });
      if (p.authorised) openPayments().push({ told: toldByRow(walletPrior), money: walletPrior, stored: walletPrior, candidate: null, tap: false });
      continue;
    }
    // An alert whose own resolution minted a new account cannot be one of the
    // Wallet row's existing cards; it posts rather than referencing nothing.
    const mintedAccount = /^\d+$/.test(accountId) && resolutionCheckpoint !== null &&
      Number(accountId) >= resolutionCheckpoint.newAccounts;
    const nearWallet = smsKey && resolutionCheckpoint && !mintedAccount
      ? walletNearMatchFor(p, accountId, smsKey) : undefined;
    const nearWalletReview = nearWallet && smsKey ? walletNearMatchReview(p, smsKey, nearWallet.id) : null;
    const copy = smsKey && !nearWalletReview ? noticeCopyFor(p) : undefined;
    if (copy && copy.how !== 'maybe') {
      const { told, stored, posting } = copy.row;
      const row = stored ?? posting!;
      const shop = saysShopBetter(told, toldBy(p));
      teach(copy.row, shop, { ...(shop ? shopFrom(p, row) : {}), ...accountFromCopy(row, p, resolution) });
      noteAbsorbed({ targetId: stored?.id ?? null, candidate: copy.row.candidate, told: true }, candidate);
      noteTeller(copy.row.heard.row, candidate);
      copy.row.also = [...(copy.row.also ?? []), toldBy(p)];
      // The next text of this scan is of the next payment.
      if (stored && p.channel !== 'push') duplicate.consume(stored.id);
      duplicate.add(candidate, undefined, copy.row.heard);
      markBookedAtOnce(p);
      continue;
    }
    // The second word about a booking is surer than a likeness.
    const bookingCopy = smsKey && !nearWalletReview ? bookingCopyFor(p) : undefined;
    if (bookingCopy?.how === 'booked') {
      const id = bookingCopy.row.stored?.id;
      noteAbsorbed({ targetId: id ?? null, candidate: bookingCopy.row.candidate, told: true }, candidate);
      if (id && p.channel !== 'push') gotText.set(id, captureInstrumentOf(p));
      duplicate.add(candidate);
      continue;
    }
    const booking = smsKey && !nearWalletReview && !copy && !bookingCopy ? bookingFor(p) : undefined;
    if (booking?.how === 'booked') {
      const { open } = booking;
      const row = open.stored ?? open.posting!;
      const shop = namesTheShop(row.title, p.merchant);
      teach(open, shop, { ...(shop ? shopFrom(p, row) : {}), ...accountFromCopy(row, p, resolution) });
      noteAbsorbed({ targetId: open.stored?.id ?? null, candidate: open.candidate, told: true }, candidate);
      const heard = guard().heardOf(open.candidate ?? open.stored!.id);
      answeredBookings().push({ row: open, at: p.smsTs!, notice: p.channel === 'push',
        ...(paysLater(open) || p.smsTs! - open.told.at <= TOLD_TWICE_MS ? {} : { oneWay: !(heard?.text && heard.notices.length > 0) }) });
      markBooked(open);
      duplicate.add(candidate);
      continue;
    }
    const typedRow = smsKey && !nearWalletReview && !copy && !booking ? typedRowFor(p, date, accountId) : undefined;
    /** The row this may be in other words: one typed by hand, one another app's notice made, or one that waits for its booking. */
    const told = copy?.row ?? bookingCopy?.row ?? booking?.open;
    const sameRow = told ? told.stored?.id ?? told.posting?.smsKey : typedRow?.id;
    const sameRowReview = sameRow ? walletNearMatchReview(p, smsKey!, sameRow,
      told?.stored && isApplePayWalletRow(told.stored) ? 'possible-apple-pay-duplicate' : 'possible-same-payment') : null;
    // Low-confidence rows keep their source text so the user can report
    // unrecognized bank formats from Settings → Improve accuracy.
    // Structurally-understood rows (ATM, VAT, transfers...) stay out.
    // `categoryDeliberate` is the difference between "other" as an answer and
    // "other" as a shrug. Brokerages and crypto on-ramps are mapped to other on
    // purpose; without this the report asked the user to send in formats the
    // parser reads perfectly, which is most of what a 177-entry export was.
    const lowConfidence =
      !p.transferHint &&
      p.type === 'expense' &&
      (p.merchant === 'Card purchase' ||
        (p.merchant === 'Account debit' && p.categoryGuess === 'other') ||
        (p.categoryGuess === 'other' &&
          !p.categoryDeliberate &&
          !STRUCTURAL_TITLES.has(p.merchant)));
    const posting: Omit<Transaction, 'id'> = {
      type: p.type,
      amountFils: p.amountFils,
      originalAmountMinor: p.originalAmountMinor,
      originalCurrency: p.originalCurrency,
      ...(p.originalMinorUnits !== undefined && p.originalExponent !== undefined
        ? { originalMinorUnits: p.originalMinorUnits, originalExponent: p.originalExponent } : {}),
      fxRate: p.fxRate,
      ...(p.fxRateDate !== undefined ? { fxRateDate: p.fxRateDate } : {}),
      fxSource: p.fxSource,
      category: p.categoryGuess,
      accountId,
      title: p.merchant,
      date,
      ts: p.smsTs,
      ...(textClock !== undefined ? { textClock } : {}),
      // A cash-account balance the alert stated after this movement; the
      // own-account transfer tier reads it (transfer-reconciliation.ts).
      ...(p.snapshotKind === 'balance' && p.snapshotFils != null && Number.isSafeInteger(p.snapshotFils) &&
        p.card?.kind !== 'credit' ? { statedBalanceFils: p.snapshotFils } : {}),
      source: 'sms',
      captureInstrument: captureInstrumentOf(p),
      ...(p.bestEffort ? { bestEffort: p.bestEffort } : {}),
      // Only a row a taught format added keeps that format's device-keyed id.
      ...(p.bestEffort && typeof p.learnedFormatId === 'string' && /^(?:pf|lb)_[a-f0-9]{64}$/.test(p.learnedFormatId)
        ? { learnedFormatId: p.learnedFormatId } : {}),
      smsKey,
      viaPush: p.channel === 'push' || undefined,
      ...(p.channel === 'push' && !p.walletTap && noticeAppOf(p) ? { noticeApp: noticeAppOf(p) } : {}),
      ...(p.walletTap && p.channel === 'push' ? { walletTap: true as const } : {}),
      ...(p.walletTapTs !== undefined ? { walletTapTs: p.walletTapTs } : {}),
      ...(awaitsBooking(p, p.channel === 'push' ? noticeAppOf(p) : undefined) ? { unbooked: true as const } : {}),
      ...(eventIdentity ? { captureEventIdentity: eventIdentity } : {}),
      ...(balanceKey ? { captureBalanceKey: balanceKey } : {}),
      ...(p.channel === 'push' && p.captureSource === undefined && p.sourceEventId === undefined &&
        typeof p.notificationObservationId === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.notificationObservationId)
        ? { notificationObservationId: p.notificationObservationId } : {}),
      ...(liveMessageObservation(p) ? { messageObservationId: p.messageObservationId, readByParser: PARSER_VERSION } : {}),
      captureSource: p.captureSource,
      ...statementFactsOf(p),
      isTransfer: p.transferHint || undefined,
      transferEvidence,
      paymentFlowSide: p.paymentFlowSide,
      billIdentity: p.billIdentity,
      billerAccountTail: billerAccountTailOf(p),
      ...viaProcessorOf(p),
      ...cardPurchaseOf(p),
      paymentInstrumentSource:
        resolution.confident && p.paymentFlowSide === 'receipt' && p.card
          ? 'alert'
          : undefined,
      // Relay/email/PDF ingestion deliberately discards the source body
      // before this device sees the structured row. Keep a diagnostic excerpt
      // only on Android's local parser path, where one actually exists.
      // A best-effort row never keeps message text: its marker and the
      // structured fields are all the person needs to check it.
      raw: lowConfidence && !p.bestEffort ? p.raw?.slice(0, 300) : undefined,
    };
    const openQuestion = resolutionCheckpoint && !nearWalletReview && !sameRowReview ? questionAbout(p, smsKey!) : null;
    postingByCandidate.set(candidate, posting);
    duplicate.add(candidate, nearWalletReview || sameRowReview || openQuestion ? undefined : posting);
    // Never post a possible second copy of a Wallet purchase silently. The
    // candidate stays in the duplicate guard above, so a same-scan push copy
    // of this alert is not posted either; a distinct alert still is compared
    // on its own identity.
    if (nearWallet && nearWalletReview && resolutionCheckpoint) {
      const facts = learnedSince(resolutionCheckpoint);
      restoreCheckpoint(resolutionCheckpoint);
      walletNearMatches.push({
        row: scannedRowOf.get(p) ?? p,
        review: nearWalletReview,
        walletTransactionId: nearWallet.id,
        transaction: posting,
        facts,
      });
      continue;
    }
    if (sameRow && sameRowReview) {
      if (typedRow) askedTypedRows.add(typedRow.id);
      if (booking) booking.open.asked = true;
      walletNearMatches.push({
        row: scannedRowOf.get(p) ?? p,
        // A first scan reads months of messages. Each gets the full time to be answered.
        review: { ...sameRowReview, expiresAt: Math.max(sameRowReview.expiresAt, today.getTime() + REVIEW_ALERT_TTL_MS) },
        walletTransactionId: sameRow,
        transaction: posting,
        // The card the message names is the person's own card either way; its account stays.
        facts: { snapshots: {}, bankNames: {}, cardTypes: {}, newHints: {} },
      });
      continue;
    }
    if (openQuestion) {
      const facts = learnedSince(resolutionCheckpoint!);
      restoreCheckpoint(resolutionCheckpoint!);
      if (mayBeSettled(p, smsKey!)) unanswered.push(openQuestion);
      // The bank's word on a payment the person deleted. Nobody reads it again, so where Review is full it is added.
      else walletNearMatches.push({ row: scannedRowOf.get(p) ?? p, review: openQuestion, walletTransactionId: '', transaction: posting, facts });
      continue;
    }
    transactions.push(posting);
    if (posting.unbooked || posting.walletTap) {
      openPayments().push({ told: toldBy(p), money: posting, posting, candidate, tap: !posting.unbooked });
    }
    if ((readsNotices || readsArrivals) && Number.isFinite(p.smsTs)) {
      noteTold({ told: toldBy(p), posting, candidate, heard: duplicate.heardOf(candidate)! }, posting);
    }
  }
  for (const { id, ...lesson } of taught) {
    if (Object.keys(lesson).length === 0) continue;
    const own = updates.filter((patch) => patch.id === id && !patch.remove && Object.keys(patch).some((key) => key !== 'id' && key !== 'absorbedSmsKeys' && key !== 'statementOccurrences')).pop();
    const noticeApp = withApp(own?.noticeApp, lesson.noticeApp);
    if (own) Object.assign(own, lesson, noticeApp ? { noticeApp } : {}); else updates.push({ id, ...lesson });
  }
  // The typed row had its own message further on in this scan: the other 25.00 of that day needs no question.
  for (let index = walletNearMatches.length - 1; index >= 0; index -= 1) {
    if (!toldTypedRows.has(walletNearMatches[index].walletTransactionId)) continue;
    transactions.push(...walletNearMatches.splice(index, 1).map((match) => match.transaction));
  }

  // ── Rows an older parser imported from a DECLINE ────────────────────────
  //
  // A declined transaction moved no money, so the row is not a mislabelled
  // expense — it is an event that never happened, and healing (which only ever
  // adds information to a row) has no way to take it back. The two branches
  // above already do exactly this for a bill reminder that was booked as a
  // real expense; a decline is the same shape of mistake with no `p` to hang
  // it off, because a suppressed message parses to null.
  //
  // The join is the SMS timestamp alone — a decline has no parsed amount, so
  // the `s{ts}-{amount}` smsKey cannot be reconstructed from it. Five things
  // stand between that and deleting a row some OTHER message produced:
  //
  //  1. The timestamp is exact, to the millisecond, and it is the phone's own
  //     record of when the message arrived. Two different messages landing on
  //     the same millisecond is the only way a wrong row can be reached at all.
  //  2. A timestamp this scan re-read into something the parser still
  //     understands is off limits. On the full re-read a version bump forces,
  //     `parsed` is the whole inbox, so any live transaction sitting on that
  //     millisecond takes its own timestamp out of play.
  //  3. Exactly one stored row may sit on the timestamp. Two rows cannot both
  //     have come from one decline and nothing here can say which did.
  //  4. The row's own date must be near the message. A stale or reused
  //     timestamp from another era is the only realistic collision, and this
  //     rejects it outright; a week is far wider than the drift between an
  //     alert's stated date and when the bank sent it.
  //  5. If the row kept its source text, that text must itself read as a
  //     decline. This is the guard that protects the class of row the ledger
  //     migration was built around: two genuine purchases whose stored body
  //     carries a masked figure (`THB ····9260.00`) the parser refuses on
  //     purpose. They no longer parse, but they do not read as refusals, and
  //     nothing may delete them.
  //
  // Plus the guards the sweep above uses: never a transfer, never a row the
  // user has edited, never a split (its parts are their own rows), and never a
  // row this device did not import from a message.
  let declineReconciledCount = 0;
  const declineReconciledIds: string[] = [];
  const declineReconciliations: ImportPlan['declineReconciliations'] = [];
  if (declined.length > 0) {
    // Same derivation dedupe.ts uses: prefer the stored timestamp, fall back to
    // the one inside `s{ts}-{amount}` for rows that predate the `ts` column.
    const rowTs = (t: Transaction): number | undefined => {
      if (Number.isFinite(t.ts)) return t.ts;
      const m = t.smsKey?.match(/^s(\d+)-/);
      return m ? Number(m[1]) : undefined;
    };
    const parsedTs = new Set<number>();
    for (const p of parsed) if (p.smsTs !== undefined) parsedTs.add(p.smsTs);
    const rowsByTs = new Map<number, Transaction[]>();
    for (const t of matchableTransactions()) {
      const ts = rowTs(t);
      if (ts === undefined) continue;
      const bucket = rowsByTs.get(ts);
      if (bucket) bucket.push(t);
      else rowsByTs.set(ts, [t]);
    }
    const NEAR_MS = 7 * 86400000;
    const swept = new Set<string>();
    for (const d of declined) {
      if (d.reason === 'exact-provider-duplicate') {
        if (!d.sourceEventId) continue;
        const row = priorBySmsKey.get(canonicalCaptureSourceKey(`h${d.sourceEventId}`, d.smsTs));
        if (!row || swept.has(row.id)) continue;
        // The scanner already proved byte-identical body, sender, adjacent
        // provider ids and sub-second delivery. Preserve anything user-owned,
        // and any row another leg's transfer pairing points at. The parser's
        // own transfer hint (isTransfer) is neither, so a second copy of a
        // parser-flagged transfer is retired like any other.
        if (row.source !== 'sms' || row.userEdited || row.transferDecision || row.splits ||
            row.transferMatch) continue;
        swept.add(row.id);
        updates.push({ id: row.id, remove: true });
        declineReconciledCount += 1;
        if (d.localRecordId) {
          declineReconciledIds.push(d.localRecordId);
          declineReconciliations.push({
            localRecordId: d.localRecordId,
            removedTransactionId: row.id,
          });
        }
        continue;
      }
      if (d.sourceEventId) {
        // Historical Shortcut timestamps are commonly rounded to a second,
        // so timestamp equality is not identity. Only a row imported from the
        // exact same GUID-derived Message may be swept as a prior misparse.
        const row = priorBySmsKey.get(canonicalCaptureSourceKey(`h${d.sourceEventId}`, d.smsTs));
        if (!row || swept.has(row.id)) continue;
        if (row.source !== 'sms') continue;
        if (row.userEdited || row.transferDecision || row.isTransfer || row.splits) continue;
        if (row.raw !== undefined && !isNonPostingMessage(row.raw)) continue;
        swept.add(row.id);
        updates.push({ id: row.id, remove: true });
        declineReconciledCount += 1;
        if (d.localRecordId) {
          declineReconciledIds.push(d.localRecordId);
          declineReconciliations.push({
            localRecordId: d.localRecordId,
            removedTransactionId: row.id,
          });
        }
        continue;
      }
      if (!Number.isFinite(d.smsTs) || parsedTs.has(d.smsTs)) continue;
      const rows = rowsByTs.get(d.smsTs);
      if (!rows || rows.length !== 1) continue;
      const row = rows[0];
      if (swept.has(row.id)) continue;
      if (row.source !== 'sms') continue;
      if (row.userEdited || row.transferDecision || row.isTransfer || row.splits) continue;
      if (Math.abs(Date.parse(`${row.date}T12:00:00Z`) - d.smsTs) > NEAR_MS) continue;
      if (row.raw !== undefined && !isNonPostingMessage(row.raw)) continue;
      swept.add(row.id);
      updates.push({ id: row.id, remove: true });
      declineReconciledCount += 1;
      if (d.localRecordId) {
        declineReconciledIds.push(d.localRecordId);
        declineReconciliations.push({
          localRecordId: d.localRecordId,
          removedTransactionId: row.id,
        });
      }
    }
  }

  // Settlement proofs for rows added earlier (template-induction-runtime
  // ProofOutcome). Only a row Wafra marked itself, still untouched by the
  // person, at that exact observation time and money, and only one: a
  // "Checking" row is confirmed (its mark clears); a "Checking" or
  // balance-proven row a decline or a later balance contradicts is removed,
  // tombstoned and reported (ledger-import applies `contradicted`).
  const ledgerCurrency = state.ledgerMoney?.currency ?? null;
  for (const outcome of proofOutcomes) {
    if (!Number.isFinite(outcome.smsTs) || !/^[1-9]\d{0,15}$/u.test(outcome.amountMinor) || outcome.currency !== ledgerCurrency) continue;
    const marked = state.transactions.filter((t) => t.source === 'sms' && t.ts === outcome.smsTs && t.amountFils === Number(outcome.amountMinor) &&
      !t.userEdited && !t.transferDecision && !t.splits && !!t.bestEffort &&
      (isCheckingMarker(t.bestEffort) || (outcome.outcome === 'contradict' && t.bestEffort.format.startsWith('balance:'))));
    if (marked.length !== 1 || updates.some((u) => u.id === marked[0].id)) continue;
    if (outcome.outcome === 'confirm') updates.push({ id: marked[0].id, clearBestEffort: true });
    else updates.push({ id: marked[0].id, remove: true, contradicted: true });
  }

  // A balance may have been noted while the card kind was still unknown and
  // authoritative credit evidence may have arrived later in the same batch.
  for (const [ref, type] of Object.entries(cardTypes)) {
    if (type === 'credit' && snapshots[ref]?.kind === 'balance') {
      snapshots[ref] = { ...snapshots[ref], kind: 'limit' };
    }
  }

  // A long history can contain many reminders from the same merchant. The
  // most recent one is the current amount/due day; filing the first
  // (chronologically oldest) reminder quietly created stale recurring bills.
  const billImportIdentity = (due: ScannedSms): string | null => {
    // A generic transaction/invoice reference changes each billing cycle. It
    // is dedupe evidence for one alert, never the identity of the obligation;
    // treating it as such creates a second monthly reminder every month.
    return due.billIdentity ?? null;
  };
  const statedBillDate = (due: ScannedSms): string | undefined =>
    due.date && Number.isInteger(due.dueDay) && Number(due.date.slice(8)) === due.dueDay
      ? due.date : undefined;
  const billObservationTime = (due: ScannedSms): number | undefined =>
    Number.isSafeInteger(due.smsTs) && due.smsTs! > 0 ? due.smsTs : undefined;
  const datedUnidentifiedProviders = new Set(billDues
    .filter((due) => !billImportIdentity(due) && statedBillDate(due))
    .map((due) => due.merchant.trim().toLowerCase()));
  const latestUnidentifiedCycle = billDues.reduce((latest, due) => {
    if (billImportIdentity(due)) return latest;
    const merchant = due.merchant.trim().toLowerCase();
    if (datedUnidentifiedProviders.has(merchant) && !statedBillDate(due)) return latest;
    const cycle = due.date?.slice(0, 7) ?? '';
    if (cycle > (latest.get(merchant) ?? '')) latest.set(merchant, cycle);
    return latest;
  }, new Map<string, string>());
  const groupedBillDues = billDues.reduce((groups, due) => {
    // Keep separately referenced accounts distinct when the bank supplies an
    // account/reference identity, while still collapsing monthly repeats.
    const merchant = due.merchant.trim().toLowerCase();
    const identity = billImportIdentity(due);
    const cycle = due.date?.slice(0, 7) ?? '';
    // With no account identity, retain distinct obligations from the newest
    // provider cycle (amount/day are the only structured facts available),
    // but never resurrect the same provider's previous month beside it.
    if (!identity && (cycle !== latestUnidentifiedCycle.get(merchant) ||
        (datedUnidentifiedProviders.has(merchant) && !statedBillDate(due)))) return groups;
    const key = identity
      ? `${merchant}|${identity}`
      : `${merchant}|unidentified|${due.amountFils}|${due.dueDay ?? due.date?.slice(8) ?? ''}`;
    const group = groups.get(key) ?? [];
    group.push(due);
    groups.set(key, group);
    return groups;
  }, new Map<string, ScannedSms[]>());
  const latestBillDues = [...groupedBillDues.values()].map((group) => {
    // A recent reminder for an older bill is still the older cycle. Align
    // batch selection with mergeImportedBills before considering source time.
    const latestDate = group.reduce((latest, due) => {
      const date = statedBillDate(due) ?? '';
      return date > latest ? date : latest;
    }, '');
    const cycle = latestDate ? group.filter((due) => statedBillDate(due) === latestDate) : group;
    const unknownClock = cycle.some((due) => billObservationTime(due) === undefined);
    const latestTime = cycle.reduce((latest, due) => Math.max(latest, billObservationTime(due) ?? 0), 0);
    const newest = cycle.filter((due) => (billObservationTime(due) ?? 0) === latestTime);
    const unresolved = unknownClock ? cycle : newest;
    if (new Set(unresolved.map((due) => due.amountFils)).size > 1) {
      // No batch or new cursor is returned, so capture cannot acknowledge an
      // obligation that was silently omitted. A generic Review lane is not
      // yet part of the planner contract; retain the source for recovery.
      throw new Error('Conflicting bill notices require distinct source timestamps');
    }
    return newest[0];
  });

  for (const due of latestBillDues) {
    const dueDay = due.dueDay ?? (due.date ? Number(due.date.slice(8)) : 0);
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) continue;
    const importIdentity = billImportIdentity(due);
    newBills.push({
      title: due.merchant,
      category: due.categoryGuess,
      amountFils: due.amountFils,
      dueDay,
      autoDetected: true,
      ...(statedBillDate(due) ? { statedDueDate: statedBillDate(due) } : {}),
      ...(billObservationTime(due) !== undefined ? { noticeObservedAt: billObservationTime(due) } : {}),
      ...(importIdentity ? { importIdentity } : {}),
    });
  }

  // A tail shared by different accounts cannot be a new global routing hint.
  // Keep issuer/kind-scoped hints, and leave an older stored hint untouched:
  // its resolver still has to prove a unique compatible account. Without this
  // check the first scan and its replay alternated the same tail between banks.
  const tailCounts = new Map<string, number>();
  for (const { account } of accountCandidates) {
    if (account.last4) tailCounts.set(account.last4, (tailCounts.get(account.last4) ?? 0) + 1);
  }
  for (const key of Object.keys(newHints)) {
    if (/^\d{4}$/.test(key) && (tailCounts.get(key) ?? 0) > 1) delete newHints[key];
  }

  // Questions an older parser left in Review about a message this one read and booked, and those asked in place of a
  // payment that may have been deleted (messageReview), once the person has everything read again. What this version
  // asks beside its own row stays open: the refund named in a purchase alert, a possible Wallet duplicate.
  const asked = new Set((state.reviewTray?.pending ?? [])
    .filter((item) => (item.parserVersion < PARSER_VERSION || isUniversalReviewAlert(item)) && !item.attentionReason && !asksAboutRefund(item))
    .map((item) => canonicalCaptureSourceKey(item.sourceKey, item.observedAt)));
  const settledReviews = [...new Set([...(asked.size === 0 ? [] : ordered.flatMap((p) => {
    const key = p.kind === 'transaction' || p.kind === 'cardPayment' ? smsKeyOf(p) : undefined;
    return key && asked.has(key) && !(p.raw && completedDebitBesideCredit(p.raw, { sender: p.sender })) &&
      (transactions.some((row) => row.smsKey === key || row.absorbedSmsKeys?.includes(key)) || compatiblePrior(key, p) ||
        updates.some((patch) => (patch.smsKey === key || patch.absorbedSmsKeys?.includes(key)) && !patch.remove)) ? [key] : [];
  })), ...[...askedLive].flatMap(([p, { open }]) => {
    if (!open) return [];
    // A row that had a live message of its own is another payment: this question is still about one nobody booked.
    const key = smsKeyOf(p);
    // Asked about again, now as a possible double: one message, one question.
    return walletNearMatches.some((match) => match.transaction.smsKey === key) || transactions.some((row) => row.smsKey === key) || updates.some((patch) => {
      const row = patch.smsKey === key && !patch.remove ? priorById().get(patch.id) : undefined;
      return row !== undefined && messageObservationIdOf(row) === undefined;
    }) ? [open] : [];
  })])];

  return {
    batch: {
      ...(settledReviews.length > 0 ? { settledReviews } : {}),
      transactions,
      newAccounts,
      newHints,
      newDues,
      newBills,
      snapshots,
      bankNames,
      cardTypes,
      ...(Object.keys(creditLimits).length > 0 ? { creditLimits } : {}),
      confirmedLedgerCurrency: confirmedLedgerCurrency(parsed),
      importMoney: importMoney ?? undefined,
      lastScanTs: newestTs,
      updates,
    },
    txCount: transactions.length,
    newAccountCount: newAccounts.length,
    dueCount: newDues.length,
    healedCount: updates.length,
    declineReconciledCount,
    declineReconciledIds,
    declineReconciliations,
    billDues: latestBillDues,
    walletNearMatches,
    ...(unanswered.length > 0 ? { unanswered } : {}),
  };
}

/** Track one reviewed reminder without importing or acknowledging its siblings. */
export function buildTrackedBillBatch(
  reminder: ScannedSms,
  state: AppState,
  today: Date = new Date(),
): ImportBatchInput | null {
  if (reminder.kind !== 'billDue') return null;
  const plan = buildImportPlan([reminder], state, state.lastScanTs, today);
  const bill = plan.batch.newBills?.[0];
  if (!bill) return null;
  return {
    ...emptyPlan().batch,
    importMoney: plan.batch.importMoney,
    confirmedLedgerCurrency: plan.batch.confirmedLedgerCurrency,
    newBills: [bill],
    lastScanTs: state.lastScanTs,
  };
}
