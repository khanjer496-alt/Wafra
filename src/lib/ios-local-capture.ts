import type { WafraLiveCaptureNativeModule } from '../../modules/wafra-live-capture';

import { isCaptureTimestamp } from '@/lib/ios-capture-health';

import type { CaptureLedgerAdapter } from '@/lib/capture-executor';
import { buildImportPlan, type ImportPlan } from '@/lib/import-plan';
import { createLaunchAlertSession, type LaunchAlertSession } from '@/lib/launch-alert-parser';
import { createConfirmedLayoutSession } from '@/lib/confirmed-layout-session';
import { createAiAlertReviewSession, type AiAlertReviewOptions } from '@/lib/ai-alert-reader';
import { createPrivateAlertFormatSession, type PrivateAlertFormatSessionOptions } from '@/lib/private-alert-format-runtime';
import {
  emptyAlertReviewTray,
  isUniversalReviewAlert,
  partitionReviewsByCapacity,
  requiresReviewRetention,
  reviewCaptureBacklog,
  reviewReceiptSettled,
  reviewSourceKeyOf,
  settleReviewStage,
  type ReviewEntry,
  type ReviewSourceReceipt,
  type ReviewStageReceipt,
} from '@/lib/alert-review-tray';
import { mayBeSamePurchase } from '@/lib/apple-pay-card-links';
import { isApplePayWalletRow, saidAmount } from '@/lib/dedupe';
import { migrateLegacyLedgerMoney } from '@/lib/ledger-money';
import { settleWalletNearMatches } from '@/lib/wallet-near-match';
import { createRepaymentMessageCheck, planNotificationRepayments, resolveRepaymentAccounts, savedRepaymentIds } from '@/lib/ios-notification-repayments';
import { createIosNotificationReplayGuard } from '@/lib/ios-notification-replay';
import { carrierRedeliveryIndexesOf } from '@/lib/auto-import';
import { bestEffortAutoPostEnabled } from '@/lib/best-effort-autopost';
import { rulesOfOldNames } from '@/lib/renamed-shop-rules';
import { getActiveCountry } from '@/lib/country';
import {
  convertCurrencyConflictRow,
  currencyConflictFxNeed,
  currencyConflictReview,
  localMessageCarrierFacts,
  parseLocalMessageRecord,
  parseLocalMessageRecordWithAi,
  parseLocalMessageRecordWithPrivateFormat,
  parseLocalMessageRecordConfirmed,
  parseLocalMessageRecordPossible,
  withRecordLayout,
  parseLocalApplePayRecord,
  preflightLocalMessageRecord,
  walletRepeatReview,
  type LocalMessageParseOutcome,
  type LocalApplePayParseOutcome,
} from '@/lib/local-message-record';
import {
  isLocalCaptureQualificationCandidate,
  normalizeLocalCaptureQualifications,
  type AppState,
  type LocalCaptureDeclineQualificationMapping,
  type LocalCaptureQualificationCandidate,
  type LocalCaptureReviewQualificationCandidate,
} from '@/lib/types';

const PAGE_SIZE = 50;
/** Twice auto-import.ts CARRIER_DUPLICATE_MS: the fold window plus its balance trail. */
const CARRIER_MEMORY_MS = 20 * 60_000;
const CARRIER_MEMORY_CAP = 2000;
const MAX_PAGES = 40;
/** Native bound on held records one drain may page past (MAX_PAGES * PAGE_SIZE). */
const MAX_EXCLUDED_RECORDS = 2000;
const MAX_APPLE_PAY_PAGES = 4;

interface IosLocalCaptureOutcome {
  scanned: number;
  imported: number;
  reviews: number;
  declined: number;
  ignored: number;
  invalid: number;
  firstCapturedAt: number | null;
  retirement: 'not-needed' | 'complete' | 'retry-needed';
  /** Refused reviews remain in the native queue; retry after Review has room. */
  deferredReviews?: number;
  /** Unsupported payloads and reviews without durable space stay native. */
  deferredApplePay?: number;
  /** Apple Pay reviews among deferredApplePay that wait only for Review space. */
  deferredApplePayReviews?: number;
  /**
   * Declines and informational facts (statements, bill reminders) acknowledged
   * as ignored because their own launch-market currency conflicts with the
   * stored ledger money. Conflicting money-moving rows are never counted here:
   * they become durable Review items instead. Never imported.
   */
  currencyConflicts?: number;
}

interface IosLocalCaptureCoordinator {
  drain(): Promise<IosLocalCaptureOutcome>;
  retryRetirementIfNeeded(): Promise<'not-needed' | 'complete' | 'retry-needed'>;
}

interface CoordinatorInput {
  native: WafraLiveCaptureNativeModule;
  ledger: CaptureLedgerAdapter;
  retireShortcutCapture: () => Promise<'not-needed' | 'complete'>;
  /** Wall clock for record expiry checks; tests pin it to their fixture date. */
  now?: () => number;
  /** Test/runtime injection; the source-grounded reader remains Review-only. */
  aiReview?: AiAlertReviewOptions & { maxInferences?: number };
  privateFormatReview?: PrivateAlertFormatSessionOptions;
  /**
   * Dated reference rate for a launch-market purchase on a ledger kept in
   * another currency. Resolves null when no rate is available (offline,
   * Private Mode); the purchase then stays a Review item as before. Absent:
   * every such purchase goes to Review.
   */
  fxQuote?: (base: string, quote: string, date: string) => Promise<{
    base: string; quote: string; rate: number; date: string;
  } | null>;
  /**
   * Posts captured Apple Pay reviews whose Wallet card the user linked to an
   * account (store.postLinkedApplePay). Returns the posted review ids; every
   * other item is staged for Review as before. Absent: everything is Review.
   */
  postLinkedApplePay?: (items: ReviewEntry[]) => { posted: string[]; durable: Promise<void> };
}

/** Distinct pair/day rate lookups one page may make; the rest wait in Review. */
const MAX_FX_LOOKUPS_PER_PAGE = 8;

interface SharedCoordinatorEntry {
  input: CoordinatorInput;
  coordinator: IosLocalCaptureCoordinator;
}

interface PageRecord {
  serialized: string;
  sourceIndex: number;
  preflight: NonNullable<ReturnType<typeof preflightLocalMessageRecord>>;
}

// Coordinator instances can be recreated as hooks/dependencies change. Each
// instance owns exact joining for its callers, while this resolving tail only
// serializes different instances so one can never borrow another's result or
// dependency set. Both fulfillment and rejection release the next waiter.
let drainQueueTail: Promise<void> = Promise.resolve();
const sharedCoordinators = new WeakMap<
  CaptureLedgerAdapter['getState'],
  SharedCoordinatorEntry
>();

const sameLedgerAdapter = (
  left: CaptureLedgerAdapter,
  right: CaptureLedgerAdapter,
): boolean => left.getState === right.getState &&
  left.getStateGeneration === right.getStateGeneration &&
  left.importBatch === right.importBatch &&
  left.ensureDurable === right.ensureDurable &&
  left.setMarket === right.setMarket &&
  left.stageReviewAlerts === right.stageReviewAlerts;

const captureOptedOut = (ledger: CaptureLedgerAdapter): boolean =>
  ledger.getState().captureOptOut === true;

const yieldBetweenPages = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

const MARKET_CURRENCY = { AE: 'AED', SA: 'SAR' } as const;

/**
 * The stored accounting currency, read before any market alignment. A legacy
 * ledger derives it from its current marketId, so it must never be re-read
 * after setMarket. Unreadable money metadata keeps the prior behaviour.
 */
const storedLedgerCurrency = (state: AppState): string | null => {
  try {
    return migrateLegacyLedgerMoney(state)?.currency ?? null;
  } catch {
    return null;
  }
};

const planHasChanges = (plan: ImportPlan): boolean =>
  plan.txCount > 0 || plan.dueCount > 0 || plan.healedCount > 0 ||
  plan.newAccountCount > 0 || (plan.batch.newBills?.length ?? 0) > 0;

const earliestObservedAt = (
  outcomes: readonly LocalMessageParseOutcome[],
  kind: LocalMessageParseOutcome['kind'],
): number | null => {
  const timestamps = outcomes.flatMap((outcome) => {
    if (outcome.kind !== kind) return [];
    if (outcome.kind === 'parsed' || outcome.kind === 'declined') {
      return outcome.row.smsTs === undefined ? [] : [outcome.row.smsTs];
    }
    if (outcome.kind === 'review') return [outcome.item.observedAt];
    return [];
  });
  return timestamps.length > 0 ? Math.min(...timestamps) : null;
};

type ParsedOutcome = Extract<LocalMessageParseOutcome, { kind: 'parsed' }>;

/** A purchase alert that could repeat a Wallet purchase (not a statement row). */
const walletRepeatCandidate = (row: ParsedOutcome['row']): boolean =>
  row.kind === 'transaction' && row.type === 'expense' && !row.transferHint &&
  Number.isSafeInteger(row.smsTs) && Number.isSafeInteger(row.amountFils) &&
  (row.captureSource === undefined || row.captureSource === 'shortcut');

/** Apple Pay rows: unbound Wallet rows and rows already bound to one bank alert. */
const isWalletPurchaseRow = (row: AppState['transactions'][number]): boolean =>
  (isApplePayWalletRow(row) || row.walletBound === true) && row.type === 'expense' &&
  Number.isFinite(row.ts);

/** The planner's own window for a possible Apple Pay duplicate (import-plan.ts). */
const WALLET_REPEAT_NEAR_MS = 10 * 60_000;

/**
 * The closest Wallet purchase of the same amount this alert may describe: any
 * merchant within ten minutes, or a merchant that does not clearly differ
 * within three days (bank alerts can arrive late; a question is cheap).
 *
 * The three days are for an alert the Wallet row has not had yet. A row
 * already bound to its bank text has that text: a later TEXT of the same
 * amount at the same shop is the next purchase, and holding it back made a
 * daily habit ask twice a day (the text, then the tap beside the waiting
 * text). So beside a bound row a text is compared for ten minutes only. A
 * bank-app notification keeps the three days there: the row may never have
 * had its notification, banks re-post them hours later, and a bound row is
 * outside the rules that recognise a re-post.
 */
function nearestWalletRow(
  state: AppState,
  row: ParsedOutcome['row'],
): AppState['transactions'][number] | undefined {
  if (!walletRepeatCandidate(row)) return undefined;
  let best: AppState['transactions'][number] | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const transaction of state.transactions ?? []) {
    if (!isWalletPurchaseRow(transaction) || !saidAmount(transaction, row.amountFils)) continue;
    const distance = Math.abs(transaction.ts! - row.smsTs!);
    const same = transaction.walletBound === true && row.channel !== 'push'
      ? distance <= WALLET_REPEAT_NEAR_MS
      : mayBeSamePurchase(distance, transaction.title, row.merchant);
    if (distance < bestDistance && same) {
      best = transaction;
      bestDistance = distance;
    }
  }
  return best;
}

/** Dry-run plans one page may spend looking for would-be second rows. */
const MAX_WALLET_REPEAT_PLANS = 3;

/**
 * Parsed purchase alerts the planner would post as a NEW row although an
 * Apple Pay purchase they may describe is already in the ledger, on any
 * account. Exact duplicates, strict Wallet bindings and the planner's own
 * possible-duplicate reviews are left to the planner; only a would-be second
 * row is diverted, with the source key the planner gave it. A same-page copy
 * that deduped against a diverted alert is checked by the next dry run.
 * Bounded: if the dry runs fail or do not settle, every remaining candidate
 * asks rather than risk a second row.
 */
function divertWalletRepeats(
  outcomes: readonly LocalMessageParseOutcome[],
  state: AppState,
  now: Date,
): { index: number; walletRowId: string; smsKey?: string }[] {
  const candidates = new Map<number, string>();
  outcomes.forEach((outcome, index) => {
    const wallet = outcome.kind === 'parsed' ? nearestWalletRow(state, outcome.row) : undefined;
    if (wallet) candidates.set(index, wallet.id);
  });
  if (candidates.size === 0) return [];
  const diverted = new Map<number, string | undefined>();
  let settled = false;
  for (let round = 0; round < MAX_WALLET_REPEAT_PLANS; round += 1) {
    const remaining = outcomes.flatMap((outcome, index) =>
      outcome.kind === 'parsed' && !diverted.has(index) ? [outcome.row] : []);
    let plan: ImportPlan;
    try {
      plan = buildImportPlan(remaining, state, state.lastScanTs, now, []);
    } catch {
      break;
    }
    const posted = plan.batch?.transactions ?? [];
    let found = false;
    for (const index of candidates.keys()) {
      if (diverted.has(index)) continue;
      const row = (outcomes[index] as ParsedOutcome).row;
      const posting = posted.find((transaction) => transaction.type === 'expense' &&
        transaction.amountFils === row.amountFils && transaction.ts === row.smsTs &&
        !isApplePayWalletRow(transaction));
      if (!posting) continue;
      diverted.set(index, posting.smsKey);
      found = true;
    }
    if (!found) { settled = true; break; }
  }
  if (!settled) {
    for (const index of candidates.keys()) if (!diverted.has(index)) diverted.set(index, undefined);
  }
  return [...diverted.entries()].sort(([left], [right]) => left - right)
    .map(([index, smsKey]) => ({ index, walletRowId: candidates.get(index)!, ...(smsKey ? { smsKey } : {}) }));
}

const sourceFreePageError = (message: string): Error => {
  const error = new Error(message);
  error.name = 'IosLocalCaptureError';
  return error;
};

const readLedgerGeneration = (ledger: CaptureLedgerAdapter): number => {
  if (!ledger.getStateGeneration) {
    throw sourceFreePageError('Local capture ledger generation is unavailable');
  }
  let generation: number;
  try {
    generation = ledger.getStateGeneration();
  } catch {
    throw sourceFreePageError('Local capture ledger generation is unavailable');
  }
  if (!Number.isSafeInteger(generation) || generation < 0) {
    throw sourceFreePageError('Local capture ledger generation is invalid');
  }
  return generation;
};

const requireLedgerGeneration = (
  ledger: CaptureLedgerAdapter,
  expected: number,
): void => {
  if (readLedgerGeneration(ledger) !== expected) {
    throw sourceFreePageError('Local capture ledger was replaced during the page');
  }
};

const exactQualificationIds = (
  value: unknown,
  candidates: readonly LocalCaptureQualificationCandidate[],
  expectedCount: number,
  label: 'review' | 'decline',
): string[] => {
  if (!Array.isArray(value) || value.length !== expectedCount) {
    throw sourceFreePageError(`Local capture ${label} qualification receipt was refused`);
  }
  const candidateIds = new Set(candidates.map((candidate) => candidate.id));
  const ids = new Set<string>();
  for (const id of value) {
    if (typeof id !== 'string' || ids.has(id) || !candidateIds.has(id)) {
      throw sourceFreePageError(`Local capture ${label} qualification receipt was refused`);
    }
    ids.add(id);
  }
  return [...ids];
};

const exactDeclineQualificationMappings = (
  value: unknown,
  candidates: readonly LocalCaptureQualificationCandidate[],
  expectedIds: readonly string[],
  state: AppState,
  plan: ImportPlan,
): LocalCaptureDeclineQualificationMapping[] => {
  if (!Array.isArray(value) || value.length !== expectedIds.length) {
    throw sourceFreePageError('Local capture decline qualification mapping was refused');
  }
  const candidateById = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  const expected = new Set(expectedIds);
  const localIds = new Set<string>();
  const removedIds = new Set<string>();
  const mappings: LocalCaptureDeclineQualificationMapping[] = [];
  const planUpdates = plan.batch.updates ?? [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw sourceFreePageError('Local capture decline qualification mapping was refused');
    }
    const mapping = entry as Record<string, unknown>;
    const keys = Object.keys(mapping).sort();
    const localRecordId = mapping.localRecordId;
    const removedTransactionId = mapping.removedTransactionId;
    if (keys.length !== 2 || keys[0] !== 'localRecordId' ||
      keys[1] !== 'removedTransactionId' ||
      typeof localRecordId !== 'string' || !expected.has(localRecordId) ||
      localIds.has(localRecordId) ||
      typeof removedTransactionId !== 'string' || removedTransactionId.length === 0 ||
      removedIds.has(removedTransactionId)) {
      throw sourceFreePageError('Local capture decline qualification mapping was refused');
    }
    const qualification = candidateById.get(localRecordId);
    const rows = state.transactions.filter((row) => row.id === removedTransactionId);
    const updates = planUpdates.filter((update) => update.id === removedTransactionId);
    if (!qualification || qualification.kind !== 'decline' || rows.length !== 1 ||
      updates.length !== 1 || updates[0].remove !== true) {
      throw sourceFreePageError('Local capture decline qualification mapping was refused');
    }
    localIds.add(localRecordId);
    removedIds.add(removedTransactionId);
    mappings.push({ qualification: { ...qualification, kind: 'decline' }, removedTransactionId });
  }
  if (localIds.size !== expected.size) {
    throw sourceFreePageError('Local capture decline qualification mapping was refused');
  }
  return mappings;
};

const persistedQualificationIds = (
  state: AppState,
  candidates: readonly LocalCaptureQualificationCandidate[],
  now: number,
): string[] => {
  const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  const matched: string[] = [];
  for (const receipt of normalizeLocalCaptureQualifications(
    state.localCaptureQualifications,
    now,
  )) {
    const candidate = byId.get(receipt.id);
    if (!candidate) continue;
    if (receipt.kind !== candidate.kind || receipt.observedAt !== candidate.observedAt) {
      throw sourceFreePageError('Local capture qualification receipt does not match its record');
    }
    matched.push(receipt.id);
  }
  return matched;
};

const uniqueQualificationCandidates = (
  candidates: readonly LocalCaptureQualificationCandidate[],
): void => {
  const ids = new Set<string>();
  for (const candidate of candidates) {
    if (!isLocalCaptureQualificationCandidate(candidate) || ids.has(candidate.id)) {
      throw sourceFreePageError('Local capture qualification candidate is invalid');
    }
    ids.add(candidate.id);
  }
};

const earliestQualification = (
  candidates: readonly LocalCaptureQualificationCandidate[],
  ids: ReadonlySet<string>,
): number | null => {
  const timestamps = candidates
    .filter((candidate) => ids.has(candidate.id))
    .map((candidate) => candidate.observedAt);
  return timestamps.length > 0 ? Math.min(...timestamps) : null;
};

type ReviewRetentionMap = Map<string, ReviewSourceReceipt['outcome']>;
const reviewRetentionKey = (item: ReviewEntry): string => reviewSourceKeyOf(item);
interface ReviewStageRecord { items: readonly ReviewEntry[]; receipt: ReviewStageReceipt }
/**
 * Re-read every stage call's OWN receipt. Call this synchronously right before
 * the acknowledgement decision: no await may sit between the read and the
 * native ACK, so a later writer cannot slip in. A receipt without retention()
 * defers; a kept outcome is never downgraded by another stage's entry.
 */
function currentReviewRetention(stages: readonly ReviewStageRecord[]): ReviewRetentionMap {
  const target: ReviewRetentionMap = new Map();
  for (const { items, receipt } of stages) {
    const settled: readonly ReviewSourceReceipt[] = receipt.retention
      ? receipt.retention()
      : items.map(item => ({ sourceKey: reviewRetentionKey(item), outcome: 'deferred' as const }));
    for (const entry of settled) {
      const prior = target.get(entry.sourceKey);
      if (reviewReceiptSettled(prior)) continue;
      target.set(entry.sourceKey, entry.outcome);
    }
  }
  return target;
}
/** Only the item's own settled receipt (pending, resolved or expired) releases it; evicted never does. */
function reviewRetentionKept(map: ReviewRetentionMap, item: ReviewEntry): boolean {
  const outcome = map.get(reviewRetentionKey(item));
  return reviewReceiptSettled(outcome);
}

/** Drain the native queue through one serialized, durable acknowledgement path. */
export function createIosLocalCaptureCoordinator(
  input: CoordinatorInput,
): IosLocalCaptureCoordinator {
  let instanceInFlight: Promise<IosLocalCaptureOutcome> | null = null;
  let retirementInFlight: Promise<'not-needed' | 'complete' | 'retry-needed'> | null = null;
  const performRetirementRetry = async (): Promise<
    'not-needed' | 'complete' | 'retry-needed'
  > => {
    try {
      if (captureOptedOut(input.ledger)) return 'not-needed';
      const status = await input.native.getCaptureStatus();
      if (captureOptedOut(input.ledger)) return 'not-needed';
      if (!isCaptureTimestamp(status.firstCapturedAt)) return 'not-needed';
      return await input.retireShortcutCapture();
    } catch {
      return 'retry-needed';
    }
  };
  const retryRetirementIfNeeded = (): Promise<
    'not-needed' | 'complete' | 'retry-needed'
  > => {
    if (retirementInFlight) return retirementInFlight;
    const pending = performRetirementRetry();
    retirementInFlight = pending;
    void pending.then(
      () => {
        if (retirementInFlight === pending) retirementInFlight = null;
      },
      () => {
        if (retirementInFlight === pending) retirementInFlight = null;
      },
    );
    return pending;
  };

  /**
   * Carrier re-delivery fold facts (opaque keys, dates, stated balances) for
   * the live app. Held in memory only — never persisted — for twice the fold
   * window, and dropped when the ledger is replaced. A copy that arrives
   * after the app process restarted can still post twice; Android's scan has
   * the same per-scan boundary.
   */
  let carrierMemory: {
    generation: number;
    entries: { id: string; facts: NonNullable<ReturnType<typeof localMessageCarrierFacts>> }[];
  } = { generation: Number.NaN, entries: [] };
  const performDrain = async (): Promise<IosLocalCaptureOutcome> => {
    const totals: Omit<IosLocalCaptureOutcome, 'firstCapturedAt' | 'retirement'> = {
      scanned: 0,
      imported: 0,
      reviews: 0,
      declined: 0,
      ignored: 0,
      invalid: 0,
    };
    // Record identities, so a deferred record re-listed by a later page is
    // counted once.
    const deferredReviewRecords = new Set<string>();
    const currencyConflictRecords = new Set<string>();
    // Source-free carrier facts of recent Messages (see below), carried over
    // from earlier drains of this ledger so a re-delivery folds against its
    // first copy even when the two arrive in different drains.
    const carrierGeneration = readLedgerGeneration(input.ledger);
    if (carrierMemory.generation !== carrierGeneration) {
      carrierMemory = { generation: carrierGeneration, entries: [] };
    }
    let carrierSeen = carrierMemory.entries;
    const stopped = (firstCapturedAt: number | null): IosLocalCaptureOutcome => ({
      ...totals,
      firstCapturedAt,
      retirement: 'not-needed',
    });

    if (captureOptedOut(input.ledger)) return stopped(null);
    readLedgerGeneration(input.ledger);
    if (captureOptedOut(input.ledger)) return stopped(null);
    await input.native.purgeExpired();
    if (captureOptedOut(input.ledger)) return stopped(null);
    const initialStatus = await input.native.getCaptureStatus();
    let firstCapturedAt = isCaptureTimestamp(initialStatus.firstCapturedAt)
      ? initialStatus.firstCapturedAt : null;
    if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);

    let aiGeneration = readLedgerGeneration(input.ledger);
    const aiCancelled = (): boolean => {
      if (captureOptedOut(input.ledger) || input.aiReview?.cancelled?.() || input.privateFormatReview?.cancelled?.()) return true;
      try { return readLedgerGeneration(input.ledger) !== aiGeneration; } catch { return true; }
    };
    // Budget applies to the whole drain, including all its subsequent pages.
    const aiReview = createAiAlertReviewSession({ ...input.aiReview, cancelled: aiCancelled });
    const privateFormats = createPrivateAlertFormatSession({ ...input.privateFormatReview, cancelled: aiCancelled });

    // Older JS must never see a new source it would reject and acknowledge.
    // New binaries expose notification rows only through this opt-in API.
    // When held notification reviews fill a whole page, the Message-only
    // reader continues behind them so SMS capture is never starved by Review.
    let includeNotifications = input.native.notificationCaptureSupported === true &&
      !!input.native.listPendingRecordsIncludingNotifications;
    // Newer binaries let the drain name the records it is holding (reviews
    // waiting for Review space, undescribable money rows) so each later page
    // reaches newer records instead of re-reading the same held page. Held
    // records are never acknowledged here; they stay queued natively.
    const pagePastHeld = includeNotifications &&
      typeof input.native.listPendingRecordsExcluding === 'function';
    const heldRecordIds = new Set<string>();
    for (let pageIndex = 0; pageIndex < MAX_PAGES; pageIndex += 1) {
      const serializedPage = pagePastHeld && heldRecordIds.size > 0 && input.native.listPendingRecordsExcluding
        ? await input.native.listPendingRecordsExcluding(PAGE_SIZE, [...heldRecordIds])
        : includeNotifications && input.native.listPendingRecordsIncludingNotifications
          ? await input.native.listPendingRecordsIncludingNotifications(PAGE_SIZE)
          : await input.native.listPendingRecords(PAGE_SIZE);
      if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
      if (serializedPage.length === 0) break;
      if (serializedPage.length > PAGE_SIZE) {
        throw sourceFreePageError('Local capture page exceeds the native limit');
      }

      // Complete, source-free preflight precedes setMarket, parser staging,
      // ledger planning, review mutation and acknowledgement.
      const now = new Date(input.now?.() ?? Date.now());
      const completePage: PageRecord[] = [];
      for (let sourceIndex = 0; sourceIndex < serializedPage.length; sourceIndex += 1) {
        const serialized = serializedPage[sourceIndex];
        const preflight = preflightLocalMessageRecord(serialized, now);
        if (!preflight) {
          throw sourceFreePageError('Local capture page contains an unreadable record');
        }
        completePage.push({ serialized, sourceIndex, preflight });
      }
      if (new Set(completePage.map((record) => record.preflight.id)).size !== completePage.length) {
        throw sourceFreePageError('Local capture page contains a duplicate record identity');
      }
      const markets = new Set(
        completePage.filter((record) => record.preflight.valid)
          .flatMap((record) => record.preflight.market ?? []),
      );
      const ledgerState = input.ledger.getState();
      const ledgerMarket = ledgerState.marketId;
      const currentMarket = ledgerMarket === 'AE' || ledgerMarket === 'SA'
        ? ledgerMarket
        : null;
      // A ledger that already holds money has a fixed currency. A market
      // whose currency conflicts can never import here, so it must neither
      // select the page ahead of a compatible market nor move marketId.
      const ledgerCurrency = storedLedgerCurrency(ledgerState);
      const conflictsWithLedger = (market: 'AE' | 'SA'): boolean =>
        ledgerCurrency !== null && MARKET_CURRENCY[market] !== ledgerCurrency;
      const validMarkets = completePage.flatMap((record) =>
        record.preflight.valid && record.preflight.market ? [record.preflight.market] : []);
      const pageMarket = currentMarket && markets.has(currentMarket) && !conflictsWithLedger(currentMarket)
        ? currentMarket
        : validMarkets.find((market) => !conflictsWithLedger(market)) ?? validMarkets[0] ?? null;
      // Only conflicting markets remain on this page. Reviews still reach the
      // tray; automatic rows and declines are acknowledged as ignored below.
      const pageCurrencyConflict = pageMarket !== null && conflictsWithLedger(pageMarket);
      const page = completePage.filter((record) =>
        !record.preflight.valid || record.preflight.market === pageMarket || record.preflight.market === null);
      for (const record of completePage) {
        if (page.includes(record)) continue;
        record.serialized = '';
        serializedPage[record.sourceIndex] = '';
      }
      const pageGeneration = readLedgerGeneration(input.ledger);
      aiGeneration = pageGeneration;

      const outcomes: LocalMessageParseOutcome[] = [];
      const reader = createLaunchAlertSession({
            overrides: input.ledger.getState().merchantOverrides ?? {},
            // The persisted "Auto-add alerts from unverified bank formats"
            // setting, as on Android: an unproven format posts only through
            // the one best-effort policy, marked "Auto-added — check"
            // (local-message-record.ts unprovenMessageRow). Off, it is Review.
            bestEffort: { enabled: bestEffortAutoPostEnabled(), country: getActiveCountry() },
            ...(pageMarket ? {
              activeMarket: pageMarket,
              pinnedCurrency: pageMarket === 'AE' ? 'AED' : 'SAR',
            } : {}),
          });
      // The planner gets no text from an iPhone, so a rule under a shop's older name is looked up while there is one.
      const byOldName = rulesOfOldNames(input.ledger.getState().merchantOverrides);
      const session: LaunchAlertSession = {
        ...reader,
        parse: (source, ...rest) => byOldName(reader.parse(source, ...rest), source),
        parseUnproven: (source, ...rest) => byOldName(reader.parseUnproven(source, ...rest), source),
      };
      // What the person confirmed in Review about messages worded like one of these comes before every rule.
      const layouts = createConfirmedLayoutSession(session, { enabled: input.privateFormatReview?.enabled !== false, cancelled: aiCancelled });
      // A carrier can deliver one SMS twice, minutes apart, and the native
      // queue then holds two Messages. Android folds them with
      // carrierRedeliveryIndexes; this is the same rule on the same facts
      // (sender, byte-identical identity-bearing body, ten-minute window,
      // balance not moved in between), the earliest copy kept. A folded copy
      // is acknowledged as ignored and never parsed. The facts are opaque
      // keys and numbers read before the text is cleared, held only for this
      // drain, so the fold also spans its pages. A record re-listed under its
      // own id is never compared with itself.
      const pageIds = new Set(page.map((record) => record.preflight.id));
      carrierSeen = carrierSeen.filter((entry) => !pageIds.has(entry.id));
      const pageCarrier = page.flatMap((record, recordIndex) => {
        if (!record.preflight.valid || record.preflight.source === 'apple-pay') return [];
        const facts = localMessageCarrierFacts(record.serialized, now);
        return facts ? [{ recordIndex, id: record.preflight.id, facts }] : [];
      });
      const carrierRows = [...carrierSeen, ...pageCarrier];
      const carrierSkipped = carrierRedeliveryIndexesOf(carrierRows.map(({ facts }) => ({
        ...facts, balance: () => facts.balance,
      })));
      const carrierCopies = new Set(pageCarrier.flatMap((entry, index) =>
        carrierSkipped.has(carrierSeen.length + index) ? [entry.recordIndex] : []));
      // Keep only what a later copy could still fold against: Messages within
      // the window (plus its balance trail) of the newest one seen.
      const newestCarrierDate = carrierRows.reduce((max, { facts }) => Math.max(max, facts.date), Number.NEGATIVE_INFINITY);
      carrierSeen = carrierRows.filter(({ facts }) => facts.date >= newestCarrierDate - CARRIER_MEMORY_MS)
        .map(({ id, facts }) => ({ id, facts })).slice(-CARRIER_MEMORY_CAP);
      carrierMemory = { generation: carrierGeneration, entries: carrierSeen };
      const replayState = input.ledger.getState();
      const reviewPossibleReplay = createIosNotificationReplayGuard(replayState.transactions ?? [], [
        ...(replayState.reviewTray?.pending ?? []).map(item => item.sourceKey),
        ...(replayState.reviewTray?.tombstones ?? []).filter(item => item.expiresAt > now.getTime())
          .map(item => item.sourceKey),
      ]);
      for (let recordIndex = 0; recordIndex < page.length; recordIndex += 1) {
        const record = page[recordIndex];
        let serialized = record.serialized;
        let outcome: LocalMessageParseOutcome = { kind: 'invalid', milestone: 'none' };
        try {
          if (record.preflight.source === 'apple-pay') {
            // Defensive handling if a native reader ever mixes lanes: an
            // unknown/refused Wallet payload must never become invalid-ACK.
            outcome = parseLocalApplePayRecord(serialized, now);
          } else if (carrierCopies.has(recordIndex)) {
            outcome = { kind: 'ignored', market: record.preflight.market, milestone: 'none' };
          } else if (record.preflight.valid) {
            outcome = await parseLocalMessageRecordConfirmed(serialized, now, record.preflight.market, layouts, aiCancelled) ??
              parseLocalMessageRecord(serialized, now, record.preflight.market, session);
            if (record.preflight.market === null) {
              outcome = await parseLocalMessageRecordWithPrivateFormat(
                serialized, now, null, session, privateFormats, aiCancelled, outcome,
              );
              outcome = await parseLocalMessageRecordWithAi(
                serialized, now, null, session, aiReview, aiCancelled, outcome,
              );
              outcome = await parseLocalMessageRecordPossible(
                serialized, now, null, session, privateFormats, aiCancelled, outcome,
              );
              outcome = await withRecordLayout(serialized, now, null, layouts, outcome);
            }
          }
        } finally {
          // Clear every JavaScript-owned copy before review/import durability
          // can suspend this drain with Message content still reachable.
          serialized = '';
          record.serialized = '';
          serializedPage[record.sourceIndex] = '';
        }
        outcomes.push(outcome);
      }
      if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
      requireLedgerGeneration(input.ledger, pageGeneration);

      // Records whose OWN market conflicts with the stored ledger currency.
      // Converted before replay seeding, planning, and milestones: such a row
      // must not import, reconcile a decline, or prove the Message automation.
      // A money-moving row becomes a durable Review item (shown with its own
      // currency, refused at promotion) and is acknowledged only once that
      // item is retained. A decline or informational fact moves no money and
      // is acknowledged as ignored with the visible count. A record without
      // its own market is never converted.
      const currencyConflictReviewIds = new Set<string>();
      const walletRepeatReviewIds = new Set<string>();
      let convertedConflicts = 0;
      if (pageCurrencyConflict) {
        // A purchase with a dated reference rate is CONVERTED into the ledger
        // currency (original amount, rate, effective date and source kept on
        // the row) instead of waiting in Review for a promotion that used to
        // refuse it. Rates are looked up after the source text is gone; only
        // two currency codes and a day leave the device.
        let ledgerMoney: ReturnType<typeof migrateLegacyLedgerMoney> = null;
        try {
          ledgerMoney = migrateLegacyLedgerMoney(input.ledger.getState());
        } catch {
          ledgerMoney = null;
        }
        const quotes = new Map<string, Awaited<ReturnType<NonNullable<CoordinatorInput['fxQuote']>>>>();
        for (let index = 0; index < outcomes.length; index += 1) {
          const outcome = outcomes[index];
          if (outcome.kind !== 'parsed' || !ledgerMoney || !input.fxQuote) continue;
          const ownMarket = page[index].preflight.market;
          if (ownMarket === null || outcome.market !== ownMarket || !conflictsWithLedger(ownMarket)) continue;
          const need = currencyConflictFxNeed(outcome, ledgerMoney.currency);
          if (!need) continue;
          const key = `${need.base}|${need.quote}|${need.date}`;
          if (!quotes.has(key)) {
            if (quotes.size >= MAX_FX_LOOKUPS_PER_PAGE) continue;
            let quote = null;
            try {
              quote = await input.fxQuote(need.base, need.quote, need.date);
            } catch {
              quote = null;
            }
            quotes.set(key, quote);
            if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
            // The ledger may have been erased, restored or re-denominated
            // while the rate was in flight. Nothing on this page may be
            // converted against a ledger other than the one it was read for.
            requireLedgerGeneration(input.ledger, pageGeneration);
            const after = input.ledger.getState();
            let afterMoney: ReturnType<typeof migrateLegacyLedgerMoney> = null;
            try {
              afterMoney = migrateLegacyLedgerMoney(after);
            } catch {
              afterMoney = null;
            }
            if (!after.hydrated || !afterMoney || afterMoney.currency !== ledgerMoney.currency ||
              afterMoney.exponent !== ledgerMoney.exponent) {
              throw sourceFreePageError('Local capture ledger changed while a rate was loading');
            }
          }
          const converted = convertCurrencyConflictRow(outcome, ledgerMoney, quotes.get(key));
          if (converted) {
            outcomes[index] = converted;
            convertedConflicts += 1;
          }
        }
        for (let index = 0; index < outcomes.length; index += 1) {
          const outcome = outcomes[index];
          if (outcome.kind !== 'parsed' && outcome.kind !== 'declined') continue;
          const ownMarket = page[index].preflight.market;
          if (ownMarket === null || outcome.market !== ownMarket || !conflictsWithLedger(ownMarket)) continue;
          if (outcome.kind === 'parsed' && ledgerMoney && outcome.row.currency === ledgerMoney.currency) continue;
          const recordId = page[index].preflight.id;
          const review = outcome.kind === 'parsed' ? currencyConflictReview(outcome, recordId) : null;
          if (review) {
            currencyConflictReviewIds.add(recordId);
            // Marked for its own bounded Review lane: it can never be posted,
            // so it must never occupy Message review space or wait natively.
            outcomes[index] = isUniversalReviewAlert(review.item)
              ? { ...review, item: { ...review.item, currencyConflict: true as const } }
              : review;
            continue;
          }
          if (outcome.kind === 'parsed' && (outcome.row.kind === 'transaction' || outcome.row.kind === 'cardPayment')) {
            // A money row that cannot be described for Review stays queued.
            outcomes[index] = { kind: 'held', market: null, milestone: 'none' };
            continue;
          }
          currencyConflictRecords.add(recordId);
          outcomes[index] = { kind: 'ignored', market: outcome.market, milestone: 'none' };
        }
      }

      const needsRepaymentReview = createRepaymentMessageCheck(replayState.transactions ?? []);
      // Seed every authoritative SMS before comparing notifications, regardless
      // of native queue order. Source text has already been cleared above.
      for (let index = 0; index < outcomes.length; index += 1) {
        const outcome = outcomes[index];
        if (outcome.kind === 'parsed' && outcome.row.channel !== 'push') {
          if (outcome.repaymentDebit) {
            const endpoints = resolveRepaymentAccounts(outcome.repaymentDebit, input.ledger.getState().accounts);
            if (!endpoints?.bank || !endpoints.card.bankName) {
              outcomes[index] = currencyConflictReview(outcome, page[index].preflight.id) ??
                { kind: 'held', market: null, milestone: 'none' };
              continue;
            }
            outcome.row.bankHint = endpoints.card.bankName;
            outcome.row.repaymentFundingId = endpoints.bank.id;
            outcome.row.repaymentFundingTs = outcome.repaymentDebit.eventTs;
          }
          if (needsRepaymentReview(outcome.row)) {
            outcomes[index] = currencyConflictReview(outcome, page[index].preflight.id) ??
              { kind: 'held', market: null, milestone: 'none' };
            continue;
          }
          reviewPossibleReplay(outcome, page[index].preflight.id);
        }
      }
      for (let index = 0; index < outcomes.length; index += 1) {
        const outcome = outcomes[index];
        if (outcome.kind !== 'parsed' || outcome.row.channel === 'push') {
          outcomes[index] = reviewPossibleReplay(outcome, page[index].preflight.id);
        }
      }
      totals.scanned += outcomes.length;
      totals.invalid += outcomes.filter((outcome) => outcome.kind === 'invalid').length;
      totals.ignored += outcomes.filter((outcome) => outcome.kind === 'ignored').length;
      let parsed = outcomes.flatMap((outcome) =>
        outcome.kind === 'parsed' ? [outcome.row] : []);
      // A reviewable fact is not permission to select a ledger currency.
      // Align only an actual automatic-import page, after source text is gone.
      let restoreMarket: 'AE' | 'SA' | null = null;
      // A conflict page reaches here with parsed rows only when they were
      // converted into the ledger currency above; aligning the parser pack
      // then changes vocabulary only, never the ledger's money.
      if (parsed.length > 0 && pageMarket && (!pageCurrencyConflict || convertedConflicts > 0)) {
        const current = input.ledger.getState();
        if (!current.hydrated) throw sourceFreePageError('Local capture ledger is not hydrated');
        if (current.marketId !== pageMarket) {
          if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
          if (!input.ledger.setMarket || !input.ledger.setMarket(pageMarket)) {
            throw sourceFreePageError('Local capture does not match this ledger currency');
          }
          if (input.ledger.getState().marketId !== pageMarket) {
            throw sourceFreePageError('Local capture ledger currency did not change');
          }
          requireLedgerGeneration(input.ledger, pageGeneration);
          restoreMarket = current.marketId === 'AE' || current.marketId === 'SA' ? current.marketId : null;
        }
      }
      // A bank alert for an Apple Pay purchase already in the ledger (one the
      // user confirmed or a linked card posted) never adds a second row. The
      // planner flags a same-account repeat within ten minutes itself; this
      // also covers a repeat it would post on another or a newly created
      // account, or one that arrives late. Planned against the aligned
      // ledger. Each diverted record is acknowledged only behind its retained
      // Review item; one that cannot be described for Review stays queued.
      const repeats = divertWalletRepeats(outcomes, input.ledger.getState(), now);
      for (const { index, walletRowId, smsKey } of repeats) {
        const outcome = outcomes[index];
        if (outcome.kind !== 'parsed') continue;
        const recordId = page[index].preflight.id;
        const flagged = walletRepeatReview(outcome, recordId, walletRowId, smsKey);
        // No flagged form: an ordinary Review item still asks; never post.
        const review = flagged ?? currencyConflictReview(outcome, recordId);
        outcomes[index] = review ?? { kind: 'held', market: null, milestone: 'none' };
        if (review) walletRepeatReviewIds.add(recordId);
      }
      if (repeats.length > 0) {
        parsed = outcomes.flatMap((outcome) => outcome.kind === 'parsed' ? [outcome.row] : []);
        // Every money row on the page became a question: the parser pack the
        // page selected for posting is not needed.
        if (parsed.length === 0 && restoreMarket && input.ledger.setMarket &&
          input.ledger.getState().marketId === pageMarket) {
          if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
          input.ledger.setMarket(restoreMarket);
          requireLedgerGeneration(input.ledger, pageGeneration);
          restoreMarket = null;
        }
      }
      const declineCandidates = outcomes.flatMap((outcome, index) =>
        outcome.kind === 'declined'
          ? [{
              row: { ...outcome.row, localRecordId: page[index].preflight.id },
              qualification: {
                id: page[index].preflight.id,
                kind: 'decline' as const,
                observedAt: outcome.row.smsTs,
              },
            }]
          : []);
      const declined = declineCandidates.map((candidate) => candidate.row);
      const reviewCandidates = outcomes.flatMap((outcome, index) =>
        outcome.kind === 'review' && outcome.milestone === 'review-candidate' && !isUniversalReviewAlert(outcome.item)
          ? [{
              item: outcome.item,
              qualification: {
                id: page[index].preflight.id,
                kind: 'review' as const,
                observedAt: outcome.item.observedAt,
              },
            }]
          : []);
      // A card notification keeps its non-posting alternative until we can
      // see the ordinary SMS rows that will actually enter this batch.
      const repayments = outcomes.flatMap(outcome => outcome.kind === 'review' && outcome.repayment
        ? [{ payment: outcome.repayment, item: outcome.item }] : []);
      const allUnqualifiedReviews = outcomes.flatMap((outcome) =>
        outcome.kind === 'review' && !outcome.repayment && (outcome.milestone !== 'review-candidate' || isUniversalReviewAlert(outcome.item))
          ? [outcome.item] : []);
      // Legacy-lane admission evicts the oldest review once fifty are pending.
      // This caller can leave its record queued, so refuse instead of evicting
      // an already acknowledged review; the deferred record stays native.
      const { deferred: capacityDeferred } = partitionReviewsByCapacity(
        input.ledger.getState().reviewTray ?? emptyAlertReviewTray(),
        [...reviewCandidates.map((candidate) => candidate.item), ...allUnqualifiedReviews],
        now.getTime(),
      );
      const capacityDeferredItems = new Set(capacityDeferred);
      const capacityDeferredIds = new Set(outcomes.flatMap((outcome, index) =>
        outcome.kind === 'review' && capacityDeferredItems.has(outcome.item)
          ? [page[index].preflight.id] : []));
      const reviews = reviewCandidates
        .filter((candidate) => !capacityDeferredItems.has(candidate.item))
        .map((candidate) => candidate.item);
      const unqualifiedReviews = allUnqualifiedReviews.filter((item) => !capacityDeferredItems.has(item));
      const reviewQualifications: LocalCaptureReviewQualificationCandidate[] =
        reviewCandidates.filter((candidate) => !capacityDeferredItems.has(candidate.item)).map((candidate) => ({
          reviewId: candidate.item.id,
          qualification: candidate.qualification,
        }));
      const allReviewQualifications = reviewCandidates.map((candidate) => candidate.qualification);
      const allDeclineQualifications = declineCandidates.map((candidate) => candidate.qualification);
      uniqueQualificationCandidates(allReviewQualifications);
      uniqueQualificationCandidates(allDeclineQualifications);

      // Each stage call's OWN settled receipt, read after its durable write.
      // Acknowledgement never trusts a later live tray read.
      const pageStages: ReviewStageRecord[] = [];
      let admittedReviews = 0;
      let admittedReviewIds: string[] = [];
      if (reviews.length > 0) {
        if (!input.ledger.stageReviewAlerts) {
          throw sourceFreePageError('Local capture requires review staging');
        }
        if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
        const reviewReceipt = input.ledger.stageReviewAlerts(reviews, reviewQualifications, undefined, 'hold-source');
        await settleReviewStage(reviews, reviewReceipt);
        if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
        requireLedgerGeneration(input.ledger, pageGeneration);
        pageStages.push({ items: reviews, receipt: reviewReceipt });
        if (!Number.isInteger(reviewReceipt.admitted) || reviewReceipt.admitted < 0 ||
          reviewReceipt.admitted > reviews.length) {
          throw sourceFreePageError('Local capture review receipt was refused');
        }
        admittedReviews = reviewReceipt.admitted;
        admittedReviewIds = exactQualificationIds(
          reviewReceipt.qualificationIds,
          allReviewQualifications,
          admittedReviews,
          'review',
        );
      }
      if (unqualifiedReviews.length > 0) {
        if (!input.ledger.stageReviewAlerts) throw sourceFreePageError('Local capture requires review staging');
        if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
        // Generic review can be useful without proving a known-bank automation.
        // It receives no qualification mapping and cannot set firstCapturedAt.
        const receipt = input.ledger.stageReviewAlerts(unqualifiedReviews, undefined, undefined, 'hold-source');
        await settleReviewStage(unqualifiedReviews, receipt);
        if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
        requireLedgerGeneration(input.ledger, pageGeneration);
        pageStages.push({ items: unqualifiedReviews, receipt });
        if (!Number.isInteger(receipt.admitted) || receipt.admitted < 0 ||
          receipt.admitted > unqualifiedReviews.length) throw sourceFreePageError('Local capture review receipt was refused');
        admittedReviews += receipt.admitted;
      }

      // Review staging is the final await before this state read. Planning must
      // always see the latest aligned ledger rather than the alignment snapshot.
      const stateAtPlan = input.ledger.getState();
      if (!stateAtPlan.hydrated || (parsed.length > 0 && pageMarket && stateAtPlan.marketId !== pageMarket)) {
        throw sourceFreePageError('Local capture ledger changed before planning');
      }
      const priorReviewIds = persistedQualificationIds(
        stateAtPlan,
        allReviewQualifications,
        now.getTime(),
      );
      const priorDeclineIds = persistedQualificationIds(
        stateAtPlan,
        allDeclineQualifications,
        now.getTime(),
      );
      let plan: ImportPlan;
      let reconciledDeclineMappings: LocalCaptureDeclineQualificationMapping[];
      try {
        plan = buildImportPlan(
          parsed,
          stateAtPlan,
          stateAtPlan.lastScanTs,
          now,
          declined,
        );
        if (!Number.isInteger(plan.declineReconciledCount) ||
          plan.declineReconciledCount < 0 ||
          plan.declineReconciledCount > declined.length) {
          throw sourceFreePageError('Local capture decline receipt was refused');
        }
        const reconciledDeclineIds = exactQualificationIds(
          plan.declineReconciledIds,
          allDeclineQualifications,
          plan.declineReconciledCount,
          'decline',
        );
        reconciledDeclineMappings = exactDeclineQualificationMappings(
          plan.declineReconciliations,
          allDeclineQualifications,
          reconciledDeclineIds,
          stateAtPlan,
          plan,
        );
      } catch (error) {
        // Nothing on this page was imported or acknowledged. Do not leave a
        // market switch behind that the next page would treat as settled.
        if (restoreMarket && input.ledger.setMarket &&
          input.ledger.getState().marketId === pageMarket) {
          input.ledger.setMarket(restoreMarket);
        }
        throw error;
      }
      const reconciledDeclineQualifications = reconciledDeclineMappings.map(
        (mapping) => mapping.qualification,
      );

      // Messages withheld as possible Apple Pay duplicates. Their Review items
      // are staged in this same synchronous turn as the import below, and each
      // record is acknowledged only once its item is retained. A Review lane
      // that cannot hold one without evicting money keeps the record queued.
      const nearMatchSettlement = settleWalletNearMatches(
        plan, input.ledger.getState().reviewTray, now.getTime(), 'defer');
      const nearMatchRecords = (plan.walletNearMatches ?? []).map((match) => {
        const index = outcomes.findIndex((outcome) => outcome.kind === 'parsed' && outcome.row === match.row);
        if (index < 0) throw sourceFreePageError('Local capture Apple Pay review lost its record');
        return { id: page[index].preflight.id, review: match.review,
          deferred: nearMatchSettlement.deferred.includes(match) };
      });
      // Plan synchronously against the same ledger as the SMS import. Stage
      // unmatched repayments under the same hold-source contract as Wallet.
      const paymentIds = planNotificationRepayments(repayments.map(row => row.payment), stateAtPlan, plan);
      const paymentReviews = repayments.filter(row => !paymentIds.has(row.payment.id)).map(row => row.item);
      const lateReviews = [...nearMatchSettlement.reviews, ...paymentReviews];
      let lateReviewReceipt: ReviewStageReceipt | null = null;
      if (lateReviews.length > 0) {
        if (!input.ledger.stageReviewAlerts) throw sourceFreePageError('Local capture requires review staging');
        if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
        lateReviewReceipt = input.ledger.stageReviewAlerts(lateReviews, undefined, undefined, 'hold-source');
      }

      let imported = 0;
      let importedDeclineIds: string[] = [];
      if (planHasChanges(plan)) {
        if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
        const importReceipt = input.ledger.importBatch(
          plan.batch,
          reconciledDeclineMappings,
        );
        await importReceipt.durable;
        if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
        requireLedgerGeneration(input.ledger, pageGeneration);
        imported = importReceipt.ids.length;
        importedDeclineIds = exactQualificationIds(
          importReceipt.qualificationIds ?? [],
          reconciledDeclineQualifications,
          reconciledDeclineQualifications.length,
          'decline',
        );
        if (parsed.length > 0 && imported === 0) {
          if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
          await input.ledger.ensureDurable();
          if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
          requireLedgerGeneration(input.ledger, pageGeneration);
        }
      } else if (!outcomes.every((outcome, index) =>
        outcome.kind === 'held' || capacityDeferredIds.has(page[index].preflight.id))) {
        // This is load-bearing for ignored/invalid pages and semantic-only
        // duplicates: ACK still waits behind a real encrypted-ledger barrier.
        // A page whose every record stays held changes nothing and ACKs
        // nothing, so it skips the write while the reader pages past it.
        if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
        await input.ledger.ensureDurable();
        if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
        requireLedgerGeneration(input.ledger, pageGeneration);
      }

      if (lateReviewReceipt) {
        await settleReviewStage(lateReviews, lateReviewReceipt);
        if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
        requireLedgerGeneration(input.ledger, pageGeneration);
        pageStages.push({ items: lateReviews, receipt: lateReviewReceipt });
        if (!Number.isInteger(lateReviewReceipt.admitted) || lateReviewReceipt.admitted < 0 ||
          lateReviewReceipt.admitted > lateReviews.length) {
          throw sourceFreePageError('Local capture review receipt was refused');
        }
        totals.reviews += lateReviewReceipt.admitted;
      }

      // Anonymous usage counts: each drained record is read once.
      try { input.ledger.noteDeclined?.(declined); } catch { /* counting never affects capture */ }
      totals.imported += imported;
      totals.reviews += admittedReviews;
      totals.declined += plan.declineReconciledCount;
      totals.ignored += Math.max(0, reviews.length + unqualifiedReviews.length - admittedReviews) +
        Math.max(0, declined.length - plan.declineReconciledCount);

      const qualifyingReviewIds = new Set([...priorReviewIds, ...admittedReviewIds]);
      const qualifyingDeclineIds = new Set([...priorDeclineIds, ...importedDeclineIds]);
      // Notification delivery cannot prove the Message automation or retire
      // its older relay. Keep the existing milestone exclusively for SMS.
      const messageOutcomes = outcomes.filter(outcome =>
        outcome.kind === 'parsed' || outcome.kind === 'declined' ? outcome.row.channel !== 'push'
          : outcome.kind === 'review' ? outcome.item.channel !== 'push' : false);
      const messageIds = new Set(outcomes.flatMap((outcome, index) =>
        messageOutcomes.includes(outcome) ? [page[index].preflight.id] : []));
      const qualifying = [
        earliestObservedAt(messageOutcomes, 'parsed'),
        earliestQualification(allReviewQualifications.filter(value => messageIds.has(value.id)), qualifyingReviewIds),
        earliestQualification(allDeclineQualifications.filter(value => messageIds.has(value.id)), qualifyingDeclineIds),
      ].filter((value): value is number => value !== null);
      if (qualifying.length > 0) {
        const observedAt = Math.min(...qualifying);
        if (firstCapturedAt === null || observedAt < firstCapturedAt) {
          if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
          await input.native.recordFirstCapturedAt(observedAt);
          if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
          requireLedgerGeneration(input.ledger, pageGeneration);
          firstCapturedAt = observedAt;
        }
      }

      // Use the immutable page snapshot, never a fresh list, so an App Intent
      // append that raced this page cannot be removed by its acknowledgement.
      requireLedgerGeneration(input.ledger, pageGeneration);
      if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
      // Read each receipt now: nothing awaits between this read and the ACK.
      const pageRetention = currentReviewRetention(pageStages);
      const persistedPayments = paymentIds.size ? savedRepaymentIds(input.ledger.getState().transactions) : null;
      const deferredReviewIds = new Set(outcomes.flatMap((outcome, index) => {
        if (outcome.kind === 'held') return [page[index].preflight.id];
        if (capacityDeferredIds.has(page[index].preflight.id)) return [page[index].preflight.id];
        if (outcome.kind !== 'review') return [];
        if (outcome.repayment && paymentIds.has(outcome.repayment.id)) {
          // A concurrent edit or normalization may have rejected a link.
          // A successful write alone is not proof that this receipt survived.
          return persistedPayments?.has(outcome.repayment.id) ? [] : [page[index].preflight.id];
        }
        // Notification reviews, currency-conflict money rows, possible Apple
        // Pay repeats and ANY review that carries recoverable money evidence
        // are ACKed only behind their own settled receipt: pending, an explicit
        // user resolution, or an expired source (a terminal, counted loss). An
        // evicted tombstone, a later optimistic write or a missing receipt
        // never qualifies.
        const item = outcome.item;
        if (outcome.item.channel !== 'push' &&
          !currencyConflictReviewIds.has(page[index].preflight.id) &&
          !walletRepeatReviewIds.has(page[index].preflight.id) &&
          !requiresReviewRetention(item)) return [];
        return reviewRetentionKept(pageRetention, item) ? [] : [page[index].preflight.id];
      }));
      for (const record of nearMatchRecords) {
        if (record.deferred || !reviewRetentionKept(pageRetention, record.review)) {
          deferredReviewIds.add(record.id);
          deferredReviewRecords.add(record.id);
        }
      }
      const acknowledgedIds = page.map(record => record.preflight.id).filter(id => !deferredReviewIds.has(id));
      if (acknowledgedIds.length > 0) await input.native.acknowledgeRecords(acknowledgedIds);
      if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
      if (deferredReviewIds.size > 0) {
        // Staged-but-refused reviews were counted as ignored above; reviews
        // deferred before staging never were.
        const stagedDeferred = outcomes.filter((outcome, index) =>
          outcome.kind === 'review' && deferredReviewIds.has(page[index].preflight.id) &&
          !capacityDeferredIds.has(page[index].preflight.id)).length;
        totals.ignored = Math.max(0, totals.ignored - stagedDeferred);
        outcomes.forEach((outcome, index) => {
          if (outcome.kind === 'review' && deferredReviewIds.has(page[index].preflight.id)) {
            deferredReviewRecords.add(page[index].preflight.id);
          }
        });
        for (const id of deferredReviewIds) heldRecordIds.add(id);
        if (pagePastHeld) {
          // The next page names every held record and reaches newer ones.
          if (heldRecordIds.size + PAGE_SIZE > MAX_EXCLUDED_RECORDS) break;
        } else if (acknowledgedIds.length === 0) {
          // Older binary: held records fill this whole page. Continue behind
          // notification rows with the Message-only reader; if Messages
          // themselves wait for Review space, stop and give Wallet its turn.
          if (!includeNotifications) break;
          includeNotifications = false;
        }
      }
      if (pageIndex + 1 < MAX_PAGES) await yieldBetweenPages();
      if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
    }

    if (deferredReviewRecords.size > 0) totals.deferredReviews = deferredReviewRecords.size;
    if (currencyConflictRecords.size > 0) totals.currencyConflicts = currencyConflictRecords.size;
    if (input.native.applePayCaptureSupported === true && input.native.listPendingApplePayRecords) {
      const heldIds = new Set<string>();
      const waitingReviewIds = new Set<string>();
      const seenIds = new Set<string>();
      let unreadableHeld = 0;
      for (let pageIndex = 0; pageIndex < MAX_APPLE_PAY_PAGES; pageIndex += 1) {
        if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
        const generation = readLedgerGeneration(input.ledger);
        const serializedPage = await input.native.listPendingApplePayRecords(PAGE_SIZE);
        if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
        requireLedgerGeneration(input.ledger, generation);
        if (serializedPage.length === 0) break;
        if (serializedPage.length > PAGE_SIZE) throw sourceFreePageError('Apple Pay page exceeds the native limit');
        const now = new Date(input.now?.() ?? Date.now());
        const page: { id: string | null; outcome: LocalApplePayParseOutcome }[] = [];
        for (let index = 0; index < serializedPage.length; index += 1) {
          let serialized = serializedPage[index];
          try {
            const preflight = preflightLocalMessageRecord(serialized, now);
            page.push({ id: preflight?.id ?? null, outcome: parseLocalApplePayRecord(serialized, now) });
          } finally {
            serialized = '';
            serializedPage[index] = '';
          }
        }
        const pageIds = page.flatMap(record => record.id ? [record.id] : []);
        if (new Set(pageIds).size !== pageIds.length) throw sourceFreePageError('Apple Pay page contains a duplicate record identity');
        const unreadable = page.filter(record => record.id === null).length;
        totals.scanned += Math.max(0, unreadable - unreadableHeld);
        unreadableHeld = unreadable;
        for (const id of pageIds) {
          if (!seenIds.has(id)) totals.scanned += 1;
          seenIds.add(id);
        }
        const captured = page.flatMap(record => record.outcome.kind === 'review' ? [record.outcome.item] : []);
        if (!input.ledger.getState().hydrated) throw sourceFreePageError('Apple Pay ledger is not hydrated');
        // A Wallet card the user linked to an account posts on its own; the
        // store re-checks every guard against the authoritative ledger. Its
        // receipts are acknowledged behind the 'added' resolution it records.
        let posted = new Set<string>();
        const applePayStages: ReviewStageRecord[] = [];
        const linkable = captured.filter(item => isUniversalReviewAlert(item) && item.walletCardOrPass !== undefined);
        if (input.postLinkedApplePay && linkable.length > 0) {
          if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
          const receipt = input.postLinkedApplePay(linkable);
          await receipt.durable;
          if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
          requireLedgerGeneration(input.ledger, generation);
          const linkableIds = new Set(linkable.map(item => item.id));
          if (!Array.isArray(receipt.posted) || receipt.posted.some(id => !linkableIds.has(id)) ||
            new Set(receipt.posted).size !== receipt.posted.length) {
            throw sourceFreePageError('Apple Pay posting receipt was refused');
          }
          posted = new Set(receipt.posted);
          totals.imported += posted.size;
        }
        const reviews = captured.filter(item => !posted.has(item.id));
        if (reviews.length > 0) {
          if (!input.ledger.stageReviewAlerts) throw sourceFreePageError('Apple Pay requires review staging');
          if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
          const receipt = input.ledger.stageReviewAlerts(reviews, undefined, undefined, 'hold-source');
          await settleReviewStage(reviews, receipt);
          if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
          requireLedgerGeneration(input.ledger, generation);
          if (!Number.isInteger(receipt.admitted) || receipt.admitted < 0 || receipt.admitted > reviews.length) {
            throw sourceFreePageError('Apple Pay review receipt was refused');
          }
          applePayStages.push({ items: reviews, receipt });
          totals.reviews += receipt.admitted;
        }
        // Also protect duplicate/tombstoned receipts with a durable barrier.
        // No financial planner, market selector or SMS milestone runs here.
        await input.ledger.ensureDurable();
        if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
        requireLedgerGeneration(input.ledger, generation);
        // Read each receipt after the final barrier; no await before the ACK.
        const applePayRetention = currentReviewRetention(applePayStages);
        const ack: string[] = [];
        for (const record of page) {
          if (!record.id) continue;
          const item = record.outcome.kind === 'review' ? record.outcome.item : null;
          // A linked-card posting is acknowledged behind the store's own
          // durable posting receipt; everything else behind its own settled
          // Review receipt (pending, an explicit resolution or an expired source).
          const retained = item && (posted.has(item.id) || reviewRetentionKept(applePayRetention, item));
          if (retained) { ack.push(record.id); heldIds.delete(record.id); waitingReviewIds.delete(record.id); }
          else {
            heldIds.add(record.id);
            if (item) waitingReviewIds.add(record.id);
          }
        }
        totals.deferredApplePay = heldIds.size + unreadableHeld;
        if (waitingReviewIds.size > 0) totals.deferredApplePayReviews = waitingReviewIds.size;
        else delete totals.deferredApplePayReviews;
        if (ack.length === 0) break;
        if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
        requireLedgerGeneration(input.ledger, generation);
        await input.native.acknowledgeRecords(ack);
        if (pageIndex + 1 < MAX_APPLE_PAY_PAGES) await yieldBetweenPages();
      }
    }

    if (captureOptedOut(input.ledger)) return stopped(firstCapturedAt);
    // Presentation only: the records themselves remain in the native queue.
    reviewCaptureBacklog.publish({
      waiting: (totals.deferredReviews ?? 0) + (totals.deferredApplePayReviews ?? 0),
      currencyConflicts: totals.currencyConflicts ?? 0,
    });
    const retirement = await retryRetirementIfNeeded();
    return { ...totals, firstCapturedAt, retirement };
  };

  const drain = (): Promise<IosLocalCaptureOutcome> => {
    if (instanceInFlight) return instanceInFlight;
    const predecessor = drainQueueTail;
    const pending = predecessor.then(performDrain);
    instanceInFlight = pending;
    drainQueueTail = pending.then(
      () => undefined,
      () => undefined,
    );
    void pending.then(
      () => {
        if (instanceInFlight === pending) instanceInFlight = null;
      },
      () => {
        if (instanceInFlight === pending) instanceInFlight = null;
      },
    );
    return pending;
  };

  return { drain, retryRetirementIfNeeded };
}

/**
 * One coordinator per authoritative Store ledger adapter. Multiple mounted
 * surfaces build lightweight adapter objects, but their stable method
 * identities name the same ledger and must join both drains and retirement.
 */
export function getSharedIosLocalCaptureCoordinator(
  input: CoordinatorInput,
): IosLocalCaptureCoordinator {
  const existing = sharedCoordinators.get(input.ledger.getState);
  if (existing && existing.input.native === input.native &&
    existing.input.retireShortcutCapture === input.retireShortcutCapture &&
    existing.input.aiReview === input.aiReview &&
    existing.input.privateFormatReview === input.privateFormatReview &&
    existing.input.postLinkedApplePay === input.postLinkedApplePay &&
    sameLedgerAdapter(existing.input.ledger, input.ledger)) {
    return existing.coordinator;
  }
  const coordinator = createIosLocalCaptureCoordinator(input);
  sharedCoordinators.set(input.ledger.getState, { input, coordinator });
  return coordinator;
}
