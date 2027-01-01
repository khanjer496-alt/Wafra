/**
 * Two pipes, one UX.
 *
 * Android reads the SMS inbox on device and never touches the network. iOS
 * cannot read SMS at all, so a personal Message automation passes each new
 * Received Message to Wafra's App Intent. The protected native queue is drained
 * and parsed locally. A separately configured relay may still supply legacy or
 * supplemental imports. These mechanisms have different failure modes, but
 * every screen above this file receives `ScannedSms[]` and applies the same
 * buildImportPlan() — same deduplication, card mapping and transfer detection.
 *
 * The one thing the durable capture executor must honour is `commit()`.
 * Android has nothing to commit — the inbox is still the inbox. A relay queue
 * row remains until the phone says it has it, so relay `commit()` is what stops
 * the same supplemental transaction arriving forever. It runs only after the
 * batch is persisted; a crash before that costs a duplicate sync, not a lost
 * transaction. The local iOS coordinator owns the equivalent native boundary.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- These dependencies are
 * resolved only inside iOS-gated helpers so the shared collector remains
 * import-safe on Android, web, and pure-logic test runtimes. */
import type { ProofOutcome } from '@/lib/template-induction-runtime';
import type { WafraLiveCaptureNativeModule } from '../../modules/wafra-live-capture';
import {
  isSmsScanningAvailable,
  hasSmsPermission,
  scanInbox,
  waitForFreePhone,
  type DeclinedSms,
  type ScannedSms,
} from '@/lib/auto-import';
import {
  BACKGROUND_RELAY_ERASE_PENDING_KEY,
  backgroundRelayStorage,
} from '@/lib/background-relay-storage';
import {
  ackRelay,
  getRelayConfig,
  isRelayPlatform,
  isRelayRevokedError,
  syncRelay,
} from '@/lib/relay';
import { PARSER_BACKFILL_VERSION, PARSER_VERSION } from '@/lib/sms-parser';
import { roomForMoneyReviews, type ReviewEntry } from '@/lib/alert-review-tray';
import {
  collectLegacyReviewSourceKeys,
  withoutRecordedReviews,
  type ReviewSourceBinding,
} from '@/lib/review-source-bindings';
import type { AppState } from '@/lib/types';
import { historyImportIncomplete, type HistoryImportProgress } from '@/lib/history-import';
import { nextInboxCatchUp, type InboxCatchUpChange } from '@/lib/inbox-catch-up';
import { measureRuntimeOperation } from '@/lib/runtime-performance';
import { canonicalCaptureSourceKey } from '@/lib/capture-source-identity';
import { inboxNamesFor } from '@/lib/inbox-names';

export type CaptureSource = 'sms' | 'push' | 'relay' | 'none';

export interface CaptureResult {
  parsed: ScannedSms[];
  /** Sanitized global alerts. They are review evidence, never import rows. */
  reviewCandidates: ReviewEntry[];
  reviewSourceBindings?: ReviewSourceBinding[];
  /**
   * Timestamps of messages this collection read and refused as declines, so
   * the planner can retire rows an older parser booked from them.
   *
   * Android only, and it is not an omission on the other pipe. The relay
   * parses server-side and discards Message Content before sealing the row
   * (server/src/index.ts), so there is no body on this device to test and
   * nothing to re-read once a queue row is acknowledged — the same reason
   * there is no relay equivalent of the parser-version re-read below. Always
   * `[]` there, which makes the sweep a no-op rather than a wrong answer.
   */
  declined: DeclinedSms[];
  /** Earlier marked rows this collection's balances proved or contradicted (ScanResult.proofOutcomes). */
  proofOutcomes?: ProofOutcome[];
  /** Newest message timestamp seen, for the next incremental scan. */
  newestTs: number;
  /** Rows the platform actually yielded, including safe refusals. */
  scannedCount?: number;
  /** Rows yielded by Android's inbox provider, excluding push/delivery buffers. */
  inboxScannedCount?: number;
  /** Android reached the end of the inbox after starting at the beginning. */
  historicalReread?: boolean;
  /** Hand an incomplete parser migration to the existing resumable owner. */
  historyImport?: HistoryImportProgress;
  /** What this collection left to read behind the scenes, or has read of it. */
  inboxCatchUp?: InboxCatchUpChange;
  /**
   * PARSER_VERSION whose recent-window re-read this collection completed; the
   * executor stamps it with the batch. See PARSER_RECOVERY_WINDOW_MS.
   */
  recentRereadParserVersion?: number;
  /**
   * Wafra reads these messages by itself, so the planner leaves out what the
   * person deleted (deleted-captures.ts). An ordinary scan can meet one too:
   * what was added while Wafra was closed is still ahead of the scan mark. A
   * full re-read they ask for is not collected here and brings everything back.
   */
  automaticReread?: true;
  /** Strong per-alert evidence for the launch-tested UAE/Saudi parser pack. */
  detectedLaunchMarket: 'AE' | 'SA' | null;
  source: CaptureSource;
  /** Acknowledge collected rows. Safe to call when there is nothing to ack. */
  commit: (deferredReviewSourceKeys?: readonly string[]) => Promise<void>;
  /** Inbox review evidence omitted by bounded collection must be re-read. */
  deferredInboxReviews?: boolean;
  /** When the messages of that evidence came. */
  deferredInboxReviewTimes?: readonly number[];
  /** Inbox reviews omitted through a claim that must survive cursor completion. */
  skippedKnownInboxReviewSourceKeys?: readonly string[];
  /** Native queue rows need a durability flush even when planning is a no-op. */
  requiresDurableCommit?: boolean;
  /**
   * The platform can capture, but the user has not finished setting it up —
   * on iOS that means no paired relay. Screens use this to offer the setup
   * flow instead of reporting "up to date" over a pipe that is not connected.
   */
  needsSetup: boolean;
}

const NOOP = async () => {};

/**
 * How far back the one-time re-read after a parser release reaches.
 *
 * The routine Android scan starts after lastScanTs, so every message is parsed
 * exactly once, by whichever parser was installed when it arrived. When that
 * parser sent it to Review and Review lost it, or refused it outright, nothing
 * ever read it again: an owner's salary credit, routed to Review by the older
 * parser and absent from both Review and the ledger, was still missing after
 * installing v54, which reads it as Salary, because the cursor was past it.
 *
 * So under a new PARSER_VERSION this far back is read once more, through the
 * normal pipeline: rows already in the ledger match their exact source
 * identity (and the cross-channel guard), Review decisions keep their
 * tombstones, and only messages with no outcome at all are added. Two weeks
 * are a few hundred messages, so they are read behind the scenes, a page at a
 * time (inbox-catch-up.ts): as part of the scan they kept a new payment out of
 * the ledger for minutes. A full-history repair remains
 * PARSER_BACKFILL_VERSION's job. It also covers a message a stale cursor
 * skipped.
 */
export const PARSER_RECOVERY_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

const iosCaptureStatusListeners = new Set<() => void>();
const iosCaptureEntitlementResetListeners = new Set<() => void>();

/** Subscribe to a source-free request to reread native capture health. */
export const subscribeIosCaptureStatusRefresh = (listener: () => void): (() => void) => {
  iosCaptureStatusListeners.add(listener);
  return () => iosCaptureStatusListeners.delete(listener);
};

/** Publish no payload: every observer must reread its own source-free status. */
export const publishIosCaptureStatusRefresh = (): void => {
  for (const listener of iosCaptureStatusListeners) {
    try {
      listener();
    } catch {
      // One screen must never make a completed durable capture fail.
    }
  }
};

/** Subscribe to a source-free notice that native erase removed its leases. */
export const subscribeIosCaptureEntitlementReset = (listener: () => void): (() => void) => {
  iosCaptureEntitlementResetListeners.add(listener);
  return () => iosCaptureEntitlementResetListeners.delete(listener);
};

const publishIosCaptureEntitlementReset = (): void => {
  for (const listener of iosCaptureEntitlementResetListeners) {
    try {
      listener();
    } catch {
      // Erase has already succeeded; one lease observer cannot undo it.
    }
  }
};

const iosVersionMajor = (): number => {
  const { Platform } = require('react-native') as typeof import('react-native');
  const value = Platform.Version;
  if (typeof value === 'number') return Math.trunc(value);
  const parsed = Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Resolve the optional module only on a runtime that can execute its App Intents. */
export const getIosCaptureNativeModule = (): WafraLiveCaptureNativeModule | null => {
  const { Platform } = require('react-native') as typeof import('react-native');
  if (Platform.OS !== 'ios' || iosVersionMajor() < 16) return null;
  const { requireOptionalNativeModule } = require('expo') as typeof import('expo');
  return requireOptionalNativeModule<WafraLiveCaptureNativeModule>('WafraLiveCapture');
};

/** Explicit native admission control. Clearing an app preference never calls this with true. */
export const setIosCaptureEnabled = async (enabled: boolean): Promise<boolean> => {
  const { Platform } = require('react-native') as typeof import('react-native');
  if (Platform.OS !== 'ios' || iosVersionMajor() < 16) return false;
  const native = getIosCaptureNativeModule();
  if (!native) throw new Error('iOS live capture module is unavailable');
  await native.setCaptureEnabled(enabled);
  return true;
};

/**
 * Turning automatic capture back on in Settings used to clear the opt-out but
 * leave the native admission flag off, so the user's automation kept hitting
 * "capture is off" until they found and re-ran setup. When this phone already
 * completed a current capture setup and has access, re-admit capture directly.
 * Returns true when native capture is on afterwards; false means setup (or
 * Pro) is still needed and the caller should route there.
 */
export const resumeIosCaptureIfSetUp = async (): Promise<boolean> => {
  const native = getIosCaptureNativeModule();
  if (!native) return false;
  const status = await native.getCaptureStatus();
  if (status.enabled === true) return true;
  const recorded = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0;
  // Builds that bundle Capture v3 need its proof; an older v1 proof is the
  // upgrade case setup still has to walk through (resolveIosSetupReadiness).
  const messageProof = native.getMessageShortcutURL
    ? status.setupProofVersion === 3
    : status.setupProofVersion === 1 || status.setupProofVersion === 3;
  const setUp = messageProof ||
    recorded(status.notificationSetupProofAt) || recorded(status.applePaySetupProofAt);
  if (!setUp || status.entitled !== true) return false;
  await native.setCaptureEnabled(true);
  publishIosCaptureStatusRefresh();
  return true;
};

/**
 * The per-charge banner the capture automations post on iPhone. Null when this
 * binary predates the preference, so the caller can hide the switch.
 */
export const getIosInstantAlertsEnabled = async (): Promise<boolean | null> => {
  const native = getIosCaptureNativeModule();
  if (!native?.getInstantAlertsEnabled) return null;
  return native.getInstantAlertsEnabled();
};

export const setIosInstantAlertsEnabled = async (enabled: boolean): Promise<void> => {
  const native = getIosCaptureNativeModule();
  if (!native?.setInstantAlertsEnabled) throw new Error('iOS charge alerts are unavailable');
  await native.setInstantAlertsEnabled(enabled);
};

/**
 * Persist the installation's exact local grant for the App Intent process.
 * A founder grant is lifetime; a trial grant carries its original absolute
 * end, so opening the app again cannot slide the deadline forward.
 */
export const setIosLocalCaptureEntitlementLease = async (
  expiresAtMs: number | null,
  lifetime: boolean,
): Promise<boolean> => {
  const { Platform } = require('react-native') as typeof import('react-native');
  if (Platform.OS !== 'ios' || iosVersionMajor() < 16) return false;
  if (
    lifetime !== (expiresAtMs === null) ||
    (expiresAtMs !== null && (!Number.isFinite(expiresAtMs) || expiresAtMs < 0))
  ) throw new Error('Invalid local capture entitlement lease');
  const native = getIosCaptureNativeModule();
  if (!native) throw new Error('iOS live capture module is unavailable');
  return native.setLocalCaptureEntitlementLease(expiresAtMs, lifetime);
};

/**
 * Apply one verified store/Superwall answer with its request timestamp. Native storage owns
 * the monotonic compare, so a late async response cannot resurrect or shorten
 * a newer subscription lease.
 */
export const setIosStoreCaptureEntitlementLease = async (
  expiresAtMs: number | null,
  lifetime: boolean,
  verifiedAtMs: number,
): Promise<boolean> => {
  const { Platform } = require('react-native') as typeof import('react-native');
  if (Platform.OS !== 'ios' || iosVersionMajor() < 16) return false;
  if (
    (!lifetime && expiresAtMs !== null && (!Number.isFinite(expiresAtMs) || expiresAtMs < 0)) ||
    (lifetime && expiresAtMs !== null) ||
    !Number.isFinite(verifiedAtMs) ||
    verifiedAtMs < 0
  ) throw new Error('Invalid store capture entitlement lease');
  const native = getIosCaptureNativeModule();
  if (!native) throw new Error('iOS live capture module is unavailable');
  return native.setStoreCaptureEntitlementLease(expiresAtMs, lifetime, verifiedAtMs);
};

/** Idempotent native queue cleanup used inside the store's retryable erase boundary. */
export const eraseIosCaptureStore = async (): Promise<void> => {
  const { Platform } = require('react-native') as typeof import('react-native');
  if (Platform.OS !== 'ios' || iosVersionMajor() < 16) return;
  const native = getIosCaptureNativeModule();
  if (!native) throw new Error('iOS live capture module is unavailable');
  const { invalidateIosNativeParserContext } = require('@/lib/ios-native-parser-context') as
    typeof import('@/lib/ios-native-parser-context');
  invalidateIosNativeParserContext(native);
  try {
    await native.eraseAll();
  } finally {
    // A late pre-erase native call must not suppress the next hydrated sync.
    invalidateIosNativeParserContext(native);
  }
  publishIosCaptureEntitlementReset();
};

class SmsHistoryUnavailableError extends Error {
  readonly code = 'ERR_SMS_HISTORY_UNAVAILABLE';

  constructor() {
    super('SMS history was unavailable during parser migration');
    this.name = 'SmsHistoryUnavailableError';
  }
}

/**
 * The staging queue key. background-relay.ts owns every write to it and
 * declares the same literal as its own QUEUE_KEY; contracts.test.js asserts
 * the two agree, because a silent divergence here would clear nothing and the
 * queue would simply grow until MAX_LOCAL_ROWS started dropping the oldest
 * rows on the floor.
 */
const STAGED_ROWS_KEY = 'wafra/background-relay/v1';

interface StagedRows {
  rows: ScannedSms[];
  /** The exact bytes `rows` was parsed from, so the commit can clear only those. */
  snapshot: string | null;
}

function parseStagedRows(raw: string | null): ScannedSms[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw) as unknown;
    if (!Array.isArray(value)) return [];
    return value.filter(
      (row): row is ScannedSms =>
        !!row &&
        typeof row === 'object' &&
        typeof (row as Partial<ScannedSms>).merchant === 'string' &&
        Number.isSafeInteger((row as Partial<ScannedSms>).amountFils),
    );
  } catch {
    return [];
  }
}

async function readBackgroundRelayRows(): Promise<ScannedSms[]> {
  return parseStagedRows(await backgroundRelayStorage.getItem(STAGED_ROWS_KEY));
}

async function readStagedRows(): Promise<StagedRows> {
  if (await backgroundRelayStorage.getItem(BACKGROUND_RELAY_ERASE_PENDING_KEY)) {
    return { rows: [], snapshot: null };
  }
  // The snapshot is taken BEFORE the rows, never after. A push wake landing
  // between the two reads leaves `rows` a superset of `snapshot`, so the
  // compare-and-swap in the commit refuses and the queue survives to be
  // re-imported — a duplicate sync, which buildImportPlan() fingerprints away.
  // Reading the rows first would produce the opposite: a snapshot newer than
  // what was imported, a compare that passes, and rows deleted from the phone
  // that no ledger ever saw.
  const snapshot = await backgroundRelayStorage.getItem(STAGED_ROWS_KEY);
  return { rows: await readBackgroundRelayRows(), snapshot };
}

/**
 * Retire exactly the staged rows this import read, and nothing a background
 * wake has appended since. background-relay's own clearBackgroundRelayRows
 * export deletes the whole key unconditionally and must not be called from an
 * import commit, whatever it looks like it is for: the review step
 * between the read and the commit is long enough for a wake to append rows,
 * acknowledge them to the relay, and have them dropped here.
 */
async function clearStagedRows(snapshot: string | null): Promise<void> {
  await backgroundRelayStorage.removeItemIfUnchanged(STAGED_ROWS_KEY, snapshot);
}

const EMPTY: CaptureResult = {
  parsed: [],
  reviewCandidates: [],
  declined: [],
  newestTs: 0,
  detectedLaunchMarket: null,
  source: 'none',
  commit: NOOP,
  needsSetup: false,
};

function relayLaunchMarket(
  rows: readonly ScannedSms[],
  fallback?: string | null,
): 'AE' | 'SA' | null {
  const fallbackMarket = fallback === 'AE' || fallback === 'SA' ? fallback : null;
  const markets = new Set<'AE' | 'SA'>();
  for (const row of rows) {
    if (row.market === 'AE' || row.market === 'SA') markets.add(row.market);
    else if (fallbackMarket) markets.add(fallbackMarket);
  }
  if (markets.size > 1) {
    throw new Error('Relay page contains more than one ledger currency');
  }
  if (markets.size === 1) return [...markets][0];
  return null;
}

/** What every read of the phone's own messages knows of the ledger. */
const inboxContext = (state: AppState, knownReviewSourceKeys: readonly string[] | undefined) => ({
  legacyReviewSourceKeys: measureRuntimeOperation('capture-source-keys', () => collectLegacyReviewSourceKeys(state)),
  repaymentAccounts: state.accounts,
  repaymentHistory: state.transactions,
  knownReviewSourceKeys,
});

/**
 * Collect whatever has arrived since the last scan. Android rechecks app
 * disclosure acceptance and OS access; the caller owns prompting,
 * because only it knows whether this is an interactive refresh or a silent
 * background sync.
 */
export async function collectNewMessages(
  state: AppState,
  options: { notificationOnly?: boolean; knownReviewSourceKeys?: readonly string[] } = {},
): Promise<CaptureResult> {
  // An Android runtime permission can remain granted after the user turns
  // capture off inside Wafra, so the durable app preference must stop before
  // the inbox reader is called. Private Mode is a different promise on
  // Android (structured local parsing with raw text dropped); on iOS it still
  // blocks the non-local relay entirely.
  if (state.captureOptOut || (state.privateMode && isRelayPlatform())) return EMPTY;

  if (isSmsScanningAvailable()) {
    const notificationOnly = options.notificationOnly === true;
    if (!notificationOnly && !await hasSmsPermission()) return EMPTY;
    // The routine scan reads only what arrived since last time. That is right
    // for a normal refresh and wrong after a parser change: a message is
    // imported once and can never arrive again, so every improvement would
    // apply to the future only, and the card payments already in the ledger
    // would stay filed as spending forever. When the parser has moved on,
    // re-read everything — existing rows are recognized by fingerprint and
    // healed in place, not duplicated.
    const reread = !notificationOnly && (state.parserVersion ?? 0) < PARSER_BACKFILL_VERSION;
    // Parser-version migrations are handled by the resumable history job when
    // one is present. Keep routine foreground capture incremental so it does
    // not race the history coordinator through the same inbox.
    const fullHistoricalReread = reread && state.historyImport == null;
    // Once per parser release, the recent window is read again (see
    // PARSER_RECOVERY_WINDOW_MS). A full-history read covers it anyway.
    const recentRereadDue = !notificationOnly && !historyImportIncomplete(state.historyImport) &&
      (state.recentRereadParserVersion ?? 0) < PARSER_VERSION;
    const sinceMs = notificationOnly || fullHistoricalReread || state.lastScanTs <= 0
      ? 0
      : state.lastScanTs + 1;
    // `declined` is the other half of that re-read. A decline the old parser
    // booked as an expense cannot be healed into anything — the money never
    // moved — so the row has to be retired, and the proof is the message
    // still sitting in the inbox at that exact millisecond. The scan is the
    // only place that proof exists. The default covers a stubbed scanInbox.
    const {
      parsed,
      reviewCandidates: scannedReviewCandidates = [],
      deferredInboxReviews,
      deferredInboxReviewTimes,
      skippedKnownInboxReviewSourceKeys,
      reviewSourceBindings = [],
      declined = [],
      proofOutcomes = [],
      newestTs,
      inboxScannedCount = 0,
      inboxHistoryComplete = false,
      scannedCount = 0,
      detectedLaunchMarket = null,
      nextCursor = null,
      pageEnd = null,
      requiresDurableCommit = false,
      commit,
    } = await scanInbox(
      sinceMs,
      state.merchantOverrides,
      undefined, undefined, { ...inboxContext(state, options.knownReviewSourceKeys),
        inboxNames: inboxNamesFor(state),
        ...(fullHistoricalReread
          // The first page brings newest activity forward. Older pages belong
          // to the durable, resumable history coordinator, not one giant refresh.
          ? { maxInboxPages: 1, pageSize: 128 }
          // One page of what is new, from the scan mark on. After a long time
          // away more follow, each saved before the next (inbox-catch-up.ts).
          : { oldestPageUntilMs: Date.now() + 60_000 }),
        roomInReview: roomForMoneyReviews(state.reviewTray, Date.now()),
        notificationOnly,
        learnedNotificationPackages: state.trustedNotificationPackages },
    );
    // A parser migration is only complete when Android actually yielded the
    // history it was asked to re-read. Some OEM restricted-access layers keep
    // READ_SMS looking granted but return an empty provider cursor. Calling
    // that a successful zero-change scan stamps the backfill receipt and strands all
    // older Fishbasket/Fbinter/Nazemhome receipts forever. An established SMS
    // ledger proves that zero rows is not a credible full-history result.
    // A re-read meets messages the ledger already booked. When the current
    // parser would park one of those in Review, the ledger row IS its outcome;
    // offering it again invites the same money to be added twice.
    const reviewCandidates = recentRereadDue
      ? withoutRecordedReviews(scannedReviewCandidates, state.transactions, state.deletedCaptures?.alerts)
      : scannedReviewCandidates;
    const hasStoredInboxHistory = state.transactions.some(
      (row) => row.source === 'sms' && row.viaPush !== true,
    );
    if (fullHistoricalReread && inboxScannedCount === 0 && hasStoredInboxHistory) {
      throw new SmsHistoryUnavailableError();
    }
    if (fullHistoricalReread && !inboxHistoryComplete && !nextCursor) {
      throw new SmsHistoryUnavailableError();
    }
    const migrationTime = Date.now();
    const catchUp: InboxCatchUpChange = {};
    if (!notificationOnly && !fullHistoricalReread && (pageEnd !== null) !== (state.inboxCatchUp?.unread === true)) {
      catchUp.unread = pageEnd !== null;
    }
    // The last reader had come as far as the scan mark. What is newer is this
    // one's first read; of what it read, the last two weeks are read again. A
    // mark from before them leaves nothing of that.
    const recentSinceMs = Math.max(0, migrationTime - PARSER_RECOVERY_WINDOW_MS);
    const nothingToReread = state.lastScanTs < recentSinceMs;
    if (recentRereadDue && !fullHistoricalReread && !nothingToReread &&
      (state.inboxCatchUp?.again?.parserVersion ?? 0) < PARSER_VERSION) {
      catchUp.again = { sinceMs: recentSinceMs, untilMs: state.lastScanTs, parserVersion: PARSER_VERSION };
    }
    // scanInbox starts newestTs at its inclusive query lower bound. On an
    // empty incremental read that is lastScanTs + 1, not an observed message.
    // Persisting it made every idle refresh rewrite the ledger and advanced
    // the watermark without evidence. Real inbox refusals and queued captures
    // still advance normally; a completed reread still carries its receipt.
    const emptyScan = inboxScannedCount === 0 && scannedCount === 0 &&
      parsed.length === 0 && declined.length === 0 && reviewCandidates.length === 0 &&
      reviewSourceBindings.length === 0 && proofOutcomes.length === 0;
    return {
      parsed,
      reviewCandidates,
      deferredInboxReviews,
      deferredInboxReviewTimes,
      skippedKnownInboxReviewSourceKeys,
      reviewSourceBindings,
      declined,
      proofOutcomes,
      // Push rows carry their own event timestamp. Never use them to skip SMS
      // that may appear later when READ_SMS is granted again.
      newestTs: notificationOnly || emptyScan ? state.lastScanTs : newestTs,
      inboxScannedCount,
      scannedCount,
      historicalReread: fullHistoricalReread && inboxHistoryComplete,
      ...(recentRereadDue && (fullHistoricalReread ? inboxHistoryComplete : nothingToReread)
        ? { recentRereadParserVersion: PARSER_VERSION } : {}),
      ...(Object.keys(catchUp).length > 0 ? { inboxCatchUp: catchUp } : {}),
      ...(notificationOnly ? {} : { automaticReread: true as const }),
      ...(fullHistoricalReread && !inboxHistoryComplete && nextCursor ? { historyImport: {
        status: 'paused' as const, cursor: nextCursor, scanned: scannedCount,
        found: parsed.length + reviewCandidates.length, startedAt: migrationTime,
        updatedAt: migrationTime, error: null, automatic: true as const,
      } } : {}),
      detectedLaunchMarket,
      source: notificationOnly ? 'push' : 'sms',
      requiresDurableCommit,
      commit,
      needsSetup: false,
    };
  }

  // Note there is no relay equivalent of the re-read above, and there cannot
  // be: the relay drops the message text after producing either a parsed row
  // or a sanitized review row, then deletes that row once acknowledged.
  // Nothing is kept to re-read. A parser fix therefore reaches iOS from the
  // next message onward, while Android heals its history. That asymmetry is a
  // consequence of the retention promise, not an oversight.

  if (isRelayPlatform()) {
    // A headless wake may already have collected and acknowledged rows while
    // the UI process was not running. They live in SQLCipher until the normal
    // import boundary durably folds them into the ledger.
    const staged = await readStagedRows();
    // What this pipe can still deliver when the network half of it is not
    // usable: whatever a wake already wrote to disk, retired the same
    // conditional way, and otherwise an honest "not connected".
    const stagedOnly = (): CaptureResult => {
      if (staged.rows.length > 0) {
        const newestTs = staged.rows.reduce(
          (max, p) => Math.max(max, p.smsTs ?? 0),
          state.lastScanTs,
        );
        return {
          parsed: staged.rows,
          reviewCandidates: [],
          // No body ever reached this device; see CaptureResult.declined.
          declined: [],
          newestTs,
          detectedLaunchMarket: relayLaunchMarket(staged.rows, state.marketId),
          source: 'relay',
          commit: async () => {
            await clearStagedRows(staged.snapshot);
          },
          needsSetup: false,
        };
      }
      return { ...EMPTY, source: 'relay', needsSetup: true };
    };
    const cfg = await getRelayConfig();
    // getRelayConfig() already answers null for a credential the relay has
    // refused, so a device revoked before this scan started never reaches the
    // network at all.
    if (!cfg || cfg.setupState === 'paired') return stagedOnly();
    // Revoked DURING this scan is the same outcome one tick later. syncRelay()
    // has stamped the stored credential by the time it throws, so degrade to
    // the branch above rather than propagating: this call has an interactive
    // caller behind it, and an exception there is a spinner that clears with
    // nothing said. Anything else — offline, 5xx, a malformed page — still
    // throws, because those are conditions a retry can fix and must not be
    // reported as "you are no longer set up".
    const queued = await syncRelay(cfg).catch((error: unknown) => {
      if (isRelayRevokedError(error)) return null;
      throw error;
    });
    if (!queued) return stagedOnly();
    const { parsed, reviewCandidates = [], ids, testIds, reviewIds = [], reviewSourceKeysById } = queued;
    const collected = [...staged.rows, ...parsed];
    const detectedLaunchMarket = relayLaunchMarket(collected, cfg.market);
    const newestTs = collected.reduce((max, p) => Math.max(max, p.smsTs ?? 0), state.lastScanTs);
    return {
      parsed: collected,
      reviewCandidates,
      // No body ever reached this device; see CaptureResult.declined.
      declined: [],
      newestTs,
      detectedLaunchMarket,
      source: 'relay',
      commit: async (deferredReviewSourceKeys = []) => {
        // The setup probe is addressed to /ios-setup and to nobody else.
        // syncRelay() reports its id in BOTH `ids` and `testIds` — it does have
        // to be acknowledged eventually, but only by the screen that is polling
        // for it. The tab shell's CaptureOwner mounts useAutoImport(true, false)
        // underneath that flow, so this
        // scan runs while the user is still on step 3, and acking the whole
        // `ids` array here made "Run test" time out on a correctly configured
        // phone. The retry it offers is byte-identical, so the relay's replay
        // receipt suppresses it and refreshes its own expiry — every attempt
        // extended the block. background-relay.ts reserves these ids the same
        // way; this is the second of the three collectors, not a special case.
        const reserved = new Set(testIds);
        if (deferredReviewSourceKeys.length > 0) {
          const deferred = new Set(deferredReviewSourceKeys.map(key => canonicalCaptureSourceKey(key)));
          const reviewsBySource = new Map(reviewCandidates.map(item => [item.sourceKey, item]));
          for (const id of reviewIds) {
            const sourceKey = reviewSourceKeysById?.get(id);
            const review = sourceKey ? reviewsBySource.get(sourceKey) : undefined;
            // An older adapter without identity mapping cannot prove which
            // review was retained. Keep those sealed rows for a safe retry.
            if (!sourceKey || !review || deferred.has(canonicalCaptureSourceKey(sourceKey, review.observedAt))) reserved.add(id);
          }
        }
        const acknowledge = ids.filter((id) => !reserved.has(id));
        if (acknowledge.length > 0) await ackRelay(cfg, acknowledge);
        await clearStagedRows(staged.snapshot);
      },
      needsSetup: false,
    };
  }

  return EMPTY;
}

/**
 * One step of what is read again behind the scenes (inbox-catch-up.ts): the
 * messages whose question waited for room in Review, or a page of the last two
 * weeks. The scan mark stays where it is, and the bank-app queue is not touched.
 */
export async function collectInboxCatchUp(
  state: AppState,
  options: { knownReviewSourceKeys?: readonly string[] } = {},
): Promise<CaptureResult> {
  const { waiting, again } = nextInboxCatchUp(state, Date.now()) ?? {};
  if (!(waiting || again) || state.captureOptOut || !isSmsScanningAvailable() || !await hasSmsPermission()) return EMPTY;
  const scan = await scanInbox(again?.sinceMs ?? 0, state.merchantOverrides, undefined, undefined, {
    ...inboxContext(state, options.knownReviewSourceKeys),
    inboxNames: inboxNamesFor(state),
    ...(again ? { oldestPageUntilMs: again.untilMs } : { messageTimes: waiting }),
    readAgain: true,
    includeNotificationQueue: false,
  });
  // The plan that follows is one piece of work over the whole ledger.
  await waitForFreePhone();
  const next = scan.pageEnd == null ? null : scan.pageEnd + 1;
  return {
    parsed: scan.parsed,
    reviewCandidates: scan.reviewCandidates,
    deferredInboxReviews: scan.deferredInboxReviews,
    deferredInboxReviewTimes: scan.deferredInboxReviewTimes,
    skippedKnownInboxReviewSourceKeys: scan.skippedKnownInboxReviewSourceKeys,
    reviewSourceBindings: scan.reviewSourceBindings,
    declined: scan.declined,
    proofOutcomes: scan.proofOutcomes,
    newestTs: state.lastScanTs,
    inboxScannedCount: scan.inboxScannedCount,
    scannedCount: scan.scannedCount,
    ...(again && next === null ? { recentRereadParserVersion: again.parserVersion } : {}),
    // What the person deleted stays deleted.
    automaticReread: true,
    inboxCatchUp: again ? { read: { from: again, next } } : { reread: waiting },
    detectedLaunchMarket: scan.detectedLaunchMarket,
    source: 'sms',
    commit: scan.commit,
    needsSetup: false,
  };
}

/** True when this build can capture at all, configured or not. */
export function isCaptureAvailable(): boolean {
  if (isSmsScanningAvailable()) return true;
  return getIosCaptureNativeModule() !== null;
}
