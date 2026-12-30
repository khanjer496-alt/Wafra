import { canonicalCaptureSourceKey } from '@/lib/capture-source-identity';
import type { CategoryId } from '@/lib/types';
import { REVIEW_ALERT_CAP, REVIEW_ALERT_TTL_MS, appleMessageReviewIdentity, isUniversalReviewAlert, prepareUniversalReviewAlert,
  requiresReviewRetention, reviewReceiptReleasesPage, settleReviewStage, type ReviewStageReceipt, type ReviewEntry } from '@/lib/alert-review-tray';
import { createLaunchAlertSession, hasBankAlertMoneyHint } from '@/lib/launch-alert-parser';
import { createConfirmedLayoutSession, type LayoutSource } from '@/lib/confirmed-layout-session';
import type { ParsedSms } from '@/lib/sms-parser';
import { MAX_HISTORICAL_RECORDS, parseHistoricalMessageRecords, type HistoricalMessageRecord } from '@/lib/historical-import';
import { createAiAlertReviewSession, type AiAlertReviewOptions } from '@/lib/ai-alert-reader';
import { createPrivateAlertFormatSession, type PrivateAlertFormatSessionOptions } from '@/lib/private-alert-format-runtime';
import { createTemplateInductionSession } from '@/lib/template-induction-runtime';
import { noteFormatLibraryContradiction } from '@/lib/format-library-runtime';
import { canEnrichPrivateFormatReview, privateAlertFormatPosting, privateAlertFormatReviewEvent } from '@/lib/private-alert-format-review';
import { admitPossibleTransaction, isIncompleteReviewEvent, possibleTransactionEvent } from '@/lib/possible-transaction';
import { activeCountryDateOrder, getActiveCountry } from '@/lib/country';
import { detectLaunchMarketFromAlert, detectLaunchMarketFromSender, pinnedLedgerCurrencyCode } from '@/lib/markets';
import { inspectSourceFreeRefusedAlert } from '@/lib/auto-import';
import { prepareAiEnrichedLocalReview } from '@/lib/local-message-record';
import type { DeclinedSms, ScannedSms } from '@/lib/import-plan';
import type { CompletedHistorySession, WafraHistoryNativeModule } from '../../modules/wafra-message-history/src/WafraMessageHistory.types';
const SESSION_ID_RE = /^[A-Za-z0-9_-]{8,128}$/;
const MAX_CHUNK_RECORDS = 50;
const MAX_SESSION_CHUNKS = Math.ceil(MAX_HISTORICAL_RECORDS / MAX_CHUNK_RECORDS);
// Paged staging is byte-bounded natively. Keep the legacy descriptor contract
// unchanged; every paged chunk still contains at most 50 validated records.
const MAX_PAGED_RECORDS = 1_000_000;
export type IosHistoryImportErrorCode =
  | 'invalid-session'
  | 'session-unavailable'
  | 'invalid-descriptor'
  | 'invalid-chunk'
  | 'record-mismatch'
  | 'duplicate-record'
  | 'record-count-mismatch'
  | 'cancelled'
  | 'native-failure'
  | 'cleanup-failed'
  | 'review-capacity'
  | 'review-expired';

const ERROR_MESSAGES: Record<IosHistoryImportErrorCode, string> = {
  'invalid-session': 'The history session identifier is invalid.',
  'session-unavailable': 'The completed history session is unavailable.',
  'invalid-descriptor': 'The completed history session is inconsistent.',
  'invalid-chunk': 'A history session chunk is invalid.',
  'record-mismatch': 'The history session records are inconsistent.',
  'duplicate-record': 'The history session contains a duplicate record.',
  'record-count-mismatch': 'The history session record count is inconsistent.',
  cancelled: 'The history import was cancelled.',
  'native-failure': 'The history session could not be loaded.',
  'cleanup-failed': 'The history session could not be discarded.',
  'review-capacity': 'History is waiting for Review space. The source session is retained.',
  'review-expired': 'Some Review evidence expired; History has not been completed.',
};

export class IosHistoryImportError extends Error {
  readonly code: IosHistoryImportErrorCode;

  constructor(code: IosHistoryImportErrorCode) {
    super(ERROR_MESSAGES[code]);
    this.name = 'IosHistoryImportError';
    this.code = code;
  }
}

export interface IosHistoryImportSummary {
  found: number;
  attempted: number;
  accepted: number;
  skipped: number;
  parsed: number;
  reviewed: number;
  declined: number;
  ignored: number;
  duplicates: number;
}

export interface LoadedIosHistorySession {
  sessionId: string;
  summary: IosHistoryImportSummary;
  parsed: ScannedSms[];
  reviewCandidates: ReviewEntry[];
  declined: DeclinedSms[];
  /** Re-read bounded chunks at the final discard barrier; no extra payload queue. */
  verifyReviewRetention?: () => Promise<void>;
}

export type IosHistoryReviewStageReceipt = ReviewStageReceipt;

/**
 * Bound a History import's review candidates (sorted oldest first) to the
 * Review lane size by trimming informational candidates only, oldest first.
 * Possible money movements are never trimmed here: lane admission keeps the
 * newest fifty and leaves a durable, counted `evicted` tombstone for each one
 * it cannot keep, so none can vanish uncounted.
 */
export function boundHistoryReviewCandidates(candidates: readonly ReviewEntry[]): ReviewEntry[] {
  let overflow = candidates.length - REVIEW_ALERT_CAP;
  if (overflow <= 0) return [...candidates];
  const trimmed = new Set<ReviewEntry>();
  for (const item of candidates) {
    if (overflow <= 0) break;
    if (!requiresReviewRetention(item)) {
      trimmed.add(item);
      overflow -= 1;
    }
  }
  return candidates.filter((item) => !trimmed.has(item));
}

/**
 * Persist source-free review rows before their protected Message source can be
 * discarded. The native History session stays until every row is settled, so
 * this caller holds its source and stages with strict 'hold-source' admission.
 */
export async function persistIosHistoryReviewCandidates(
  items: ReviewEntry[],
  stage: (items: ReviewEntry[], qualifications?: undefined, bindings?: undefined,
    mode?: 'hold-source') => IosHistoryReviewStageReceipt,
): Promise<number> {
  if (items.length === 0) return 0;
  const receipt = stage(items, undefined, undefined, 'hold-source');
  if (!Number.isSafeInteger(receipt.admitted) ||
    receipt.admitted < 0 || receipt.admitted > items.length ||
    !(receipt.durable instanceof Promise)) {
    throw new IosHistoryImportError('native-failure');
  }
  const outcomes = await settleReviewStage(items, receipt);
  const required = items.filter(requiresReviewRetention);
  for (const item of required) {
    const result = outcomes.find(entry => entry.sourceKey === canonicalCaptureSourceKey(item.sourceKey, item.observedAt));
    // Expired is a terminal, counted loss (its tombstone); History continues.
    // Refused can never be admitted, so it must not stop History either.
    if (!result || !reviewReceiptReleasesPage(result.outcome)) {
      throw new IosHistoryImportError('review-capacity');
    }
  }
  return receipt.admitted;
}

const isNonNegativeInteger = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 0;

const validateSessionId = (sessionId: string): void => {
  if (!SESSION_ID_RE.test(sessionId)) {
    throw new IosHistoryImportError('invalid-session');
  }
};

const validateDescriptor = (
  descriptor: CompletedHistorySession,
): CompletedHistorySession => {
  if (descriptor.paged !== undefined && typeof descriptor.paged !== 'boolean') {
    throw new IosHistoryImportError('invalid-descriptor');
  }
  const maxRecords = descriptor.paged === true ? MAX_PAGED_RECORDS : MAX_HISTORICAL_RECORDS;
  // A page can finish with a short chunk, so ceil(total / 50) is not a bound
  // on the number of chunks produced by a paged source.
  const maxChunks = descriptor.paged === true ? MAX_PAGED_RECORDS : MAX_SESSION_CHUNKS;
  const counts = [
    descriptor.found,
    descriptor.attempted,
    descriptor.accepted,
    descriptor.skipped,
  ];
  if (counts.some((count) => !isNonNegativeInteger(count))) {
    throw new IosHistoryImportError('invalid-descriptor');
  }
  if (
    descriptor.found !== descriptor.attempted ||
    descriptor.found > maxRecords ||
    descriptor.attempted > maxRecords ||
    descriptor.accepted > maxRecords ||
    !Number.isSafeInteger(descriptor.accepted + descriptor.skipped) ||
    descriptor.accepted + descriptor.skipped !== descriptor.attempted
  ) {
    throw new IosHistoryImportError('invalid-descriptor');
  }
  if (
    !Array.isArray(descriptor.chunkIndices) ||
    descriptor.chunkIndices.length > maxChunks ||
    (descriptor.found === 0 && descriptor.chunkIndices.length !== 0) ||
    !descriptor.chunkIndices.every((value, index) => value === index)
  ) {
    throw new IosHistoryImportError('invalid-descriptor');
  }
  return descriptor;
};

const coordinatorFailure = (error: unknown): IosHistoryImportError => {
  if (error instanceof IosHistoryImportError) return error;
  if (
    error !== null &&
    typeof error === 'object' &&
    'name' in error &&
    error.name === 'AbortError'
  ) {
    return new IosHistoryImportError('cancelled');
  }
  return new IosHistoryImportError('native-failure');
};

const failureRequiresDiscard = (failure: IosHistoryImportError): boolean => [
  'session-unavailable',
  'invalid-descriptor',
  'invalid-chunk',
  'record-mismatch',
  'duplicate-record',
  'record-count-mismatch',
].includes(failure.code);

const yieldToEventLoop = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

export async function discardIosHistorySession(
  native: WafraHistoryNativeModule,
  sessionId: string,
): Promise<void> {
  validateSessionId(sessionId);
  try {
    await native.discardSession(sessionId);
  } catch {
    throw new IosHistoryImportError('cleanup-failed');
  }
}

export async function loadIosHistorySession(input: {
  sessionId: string;
  native: WafraHistoryNativeModule;
  overrides: Record<string, CategoryId>;
  onProgress?: (value: { scanned: number; matched: number }) => void;
  now?: Date;
  aiReview?: AiAlertReviewOptions & { maxInferences?: number };
  privateFormatReview?: PrivateAlertFormatSessionOptions;
  /** Review sources already pending or answered: a taught format never auto-adds them. */
  knownReviewSourceKeys?: readonly string[];
  cancelled?: () => boolean;
  /** Stage at most one native chunk at a time; a hold leaves the original session intact. */
  stageReviews?: (items: ReviewEntry[], qualifications?: undefined, bindings?: undefined,
    mode?: 'hold-source') => ReviewStageReceipt;
  /** Internal final-barrier pass: do not duplicate parsed/declined projection arrays. */
  reviewValidationOnly?: boolean;
}): Promise<LoadedIosHistorySession> {
  validateSessionId(input.sessionId);

  try {
    await input.native.purgeExpired();
    const completed = await input.native.getCompletedSession(input.sessionId);
    if (!completed) throw new IosHistoryImportError('session-unavailable');
    const descriptor = validateDescriptor(completed);
    const now = input.now ?? new Date();
    const seen = new Set<string>();
    const launchSession = createLaunchAlertSession({ overrides: input.overrides });
    const cancelled = (): boolean => input.cancelled?.() === true || input.aiReview?.cancelled?.() === true || input.privateFormatReview?.cancelled?.() === true;
    const requireActive = (): void => { if (cancelled()) throw new IosHistoryImportError('cancelled'); };
    requireActive();
    const aiReview = createAiAlertReviewSession({ ...input.aiReview, cancelled });
    const privateFormats = createPrivateAlertFormatSession({ ...input.privateFormatReview, cancelled });
    // What the person confirmed in Review about messages worded like one of these comes before every rule.
    const layouts = createConfirmedLayoutSession(launchSession, { enabled: input.privateFormatReview?.enabled !== false, cancelled });
    // Balance-chain template induction: notes every bank message of this
    // import and learns at the end; past messages are never auto-added by it.
    // Advisory: if it cannot start, the import runs exactly as before.
    let induction: Pick<ReturnType<typeof createTemplateInductionSession>, 'read' | 'vetoes' | 'note' | 'finish'>;
    try {
      induction = createTemplateInductionSession({ enabled: !input.reviewValidationOnly,
        currency: pinnedLedgerCurrencyCode(), country: getActiveCountry(), cancelled });
    } catch {
      induction = { read: async () => null, vetoes: async (_source, _sender, _observedAt, induced = false) => induced, note: () => {}, finish: async () => ({ readings: [], update: null, settlements: [], resolved: [], contradicted: [] }) };
    }
    const parsed: ScannedSms[] = [];
    const reviewCandidates: ReviewEntry[] = [];
    const declined: DeclinedSms[] = [];
    let readRecords = 0;
    let ignored = 0;
    let stagedReviews = 0;

    for (let offset = 0; offset < descriptor.chunkIndices.length; offset += 1) {
      const chunkIndex = descriptor.chunkIndices[offset];
      requireActive();
      const records = await input.native.readChunk(input.sessionId, chunkIndex);
      requireActive();
      if (!Array.isArray(records) || records.length > MAX_CHUNK_RECORDS) {
        throw new IosHistoryImportError('invalid-chunk');
      }
      const part = parseHistoricalMessageRecords(
        records,
        input.overrides,
        now,
        seen,
        launchSession,
      );
      if (part.duplicateCount > 0) {
        throw new IosHistoryImportError('duplicate-record');
      }
      if (part.invalidCount > 0) {
        throw new IosHistoryImportError('record-mismatch');
      }
      // Decode source only after the existing decoder has validated this
      // entire chunk, including duplicate IDs. Never retain a raw-record map.
      const bookedById = new Map(part.parsed.flatMap(row => row.sourceEventId && row.kind === 'transaction' ? [[row.sourceEventId, row] as const] : []));
      const completedIds = new Set([
        ...part.parsed.flatMap(row => row.sourceEventId ?? []),
        ...part.declined.flatMap(row => row.sourceEventId ?? []),
      ]);
      const refusedIds = new Set(part.declined.flatMap(row => row.sourceEventId ?? []));
      const reviewsBySource = new Map(part.reviewCandidates.map((item, index) => [item.sourceKey, index]));
      // Review questions a taught format answered: they become ledger rows.
      const postedReviews = new Set<number>();
      const knownReviewSources = new Set((input.knownReviewSourceKeys ?? []).map((key) => canonicalCaptureSourceKey(key)));
      for (let index = 0; index < records.length; index += 1) {
        let record: HistoricalMessageRecord | null = null;
        try {
          record = JSON.parse(records[index]) as HistoricalMessageRecord;
          try {
            if (typeof record.text === 'string' && hasBankAlertMoneyHint(record.text)) {
              const booked = bookedById.get(record.id);
              const at = Date.parse(record.receivedAt);
              induction.note({ source: record.text, observedAt: at,
                sender: typeof record.sender === 'string' && record.sender.length <= 80 ? record.sender.trim() || null : null,
                label: booked && booked.kind === 'transaction' && Number.isSafeInteger(booked.amountFils) && booked.amountFils > 0
                  ? { amountMinor: String(booked.amountFils), currency: booked.currency, direction: booked.type === 'income' ? 'credit' : 'debit' } : null });
            }
          } catch { /* evidence is advisory */ }
          const identity = appleMessageReviewIdentity(record.id);
          if (!identity) continue;
          const reviewIndex = reviewsBySource.get(identity.sourceKey);
          const existing = reviewIndex === undefined ? undefined : part.reviewCandidates[reviewIndex];
          // Match the decoder's fail-open omission of unsafe optional sender
          // metadata; such a sender never becomes a model routing hint.
          const sender = typeof record.sender === 'string' && record.sender.length > 0 && record.sender.length <= 80 &&
            !/[\u0000-\u001F\u007F-\u009F\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/u.test(record.sender)
            ? record.sender.trim() : '';
          const observedAt = Date.parse(record.receivedAt);
          const id = record.id;
          const rowOf = ({ raw: _raw, ...structured }: ParsedSms): ScannedSms => {
            const day = new Date(observedAt);
            return { ...structured, date: structured.date ?? [day.getFullYear(), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')].join('-'),
              smsTs: observedAt, channel: 'inbox', sourceEventId: id };
          };
          // A message the person already answered in Review, or one still waiting there, keeps that answer.
          const answered = knownReviewSources.has(canonicalCaptureSourceKey(identity.sourceKey, observedAt));
          const told: LayoutSource = { source: record.text, sender, observedAt, author: sender ? { kind: 'text', sender } : { kind: 'unsigned' } };
          const confirmed = answered || refusedIds.has(id) ? null : await layouts.read(told);
          requireActive();
          if (confirmed && !await induction.vetoes(record.text, sender || null, observedAt).catch(() => true)) {
            const booked = part.parsed.findIndex((row) => row.sourceEventId === id);
            if (booked >= 0) part.parsed[booked] = rowOf(confirmed);
            else part.parsed.push(rowOf(confirmed));
            if (reviewIndex !== undefined) postedReviews.add(reviewIndex);
            else if (booked < 0) part.ignoredCount -= 1;
            continue;
          }
          requireActive();
          if (completedIds.has(id)) continue;
          // A question keeps the layout of its message, so that the answer can teach it.
          const withLayout = async (item: ReviewEntry): Promise<ReviewEntry> => {
            const layout = isUniversalReviewAlert(item) ? await layouts.draft(told) : null;
            return layout ? { ...item, layout } as ReviewEntry : item;
          };
          const incomplete = !!existing && isUniversalReviewAlert(existing) &&
            (canEnrichPrivateFormatReview(existing.event) || isIncompleteReviewEvent(existing.event));
          if (existing && !incomplete) {
            part.reviewCandidates[reviewIndex!] = await withLayout(existing);
            continue;
          }
          // Only an unrecognized message earns the (expensive) model; a
          // non-financial one may still be a Possible transaction below.
          let unrecognized = true;
          if (!existing) {
            const refusal = inspectSourceFreeRefusedAlert({ source: record.text, sender,
              observedAt, channel: 'inbox', session: launchSession });
            if (refusal.kind !== 'ignored' || refusal.reason === 'promotion') continue;
            unrecognized = refusal.reason === 'unrecognized';
          }
          requireActive();
          const formatContext = { country: getActiveCountry(), dateOrder: activeCountryDateOrder(),
            routedMarket: detectLaunchMarketFromAlert(record.text, sender) ?? detectLaunchMarketFromSender(sender) };
          const match = await privateFormats.read(record.text, sender, observedAt, formatContext);
          requireActive();
          // "Teach once": an exact match of a format the person taught is added,
          // marked "Auto-added — check". Never a model reading.
          let posting = match?.autoAdd
            ? privateAlertFormatPosting(record.text, sender, observedAt, match, { ...formatContext, overrides: input.overrides })
            : null;
          // Balances that contradict this template keep it in Review.
          if (posting && await induction.vetoes(record.text, sender || null, observedAt, match?.induced === true, match?.fields ?? null).catch(() => true)) {
            posting = null;
            noteFormatLibraryContradiction(match?.templateId);
          }
          // iPhone capture does not yet carry "Checking" outcomes back to the ledger: a
          // little-proven library pattern waits in Review here instead.
          if (posting && match?.checking === true) posting = null;
          requireActive();
          if (posting && !answered) {
            part.parsed.push(rowOf(posting));
            if (reviewIndex !== undefined) postedReviews.add(reviewIndex);
            else part.ignoredCount -= 1;
            continue;
          }
          // As before this change, a learned pre-fill only answers a message the rules could not read.
          const learned = match && (existing || unrecognized)
            ? privateAlertFormatReviewEvent(record.text, sender, observedAt, match, formatContext) : null;
          const aiStillEligible = existing ? isUniversalReviewAlert(existing) && existing.event.family === 'unknown' : unrecognized;
          const event = learned ?? (aiStillEligible ? await aiReview.read(record.text, sender, observedAt) : null);
          requireActive();
          // "Never miss": shown as a Possible transaction with its message; a
          // learned or model reading only pre-fills it.
          const proven = await induction.read(record.text, sender || null).catch(() => null);
          requireActive();
          const reading = admitPossibleTransaction(record.text, sender || null,
            { ledgerCurrency: pinnedLedgerCurrencyCode(), country: formatContext.country, senderTrust: 'contact', observedAt,
              balanceProven: !!proven && (proven.verdict.state === 'trusted' || proven.verdict.state === 'prefill') && !!proven.amountMinor });
          const priorEvent = event ?? (existing && isUniversalReviewAlert(existing) ? existing.event : null);
          const possible = reading ? prepareUniversalReviewAlert({ ...identity, observedAt, channel: 'shortcut',
            event: possibleTransactionEvent(reading, priorEvent), possible: { v: 1, text: record.text, sender: sender || null } }) : null;
          const plain = possible
            ? existing ? { ...existing, event: possible.event, possible: possible.possible } as ReviewEntry : possible
            : event ? prepareAiEnrichedLocalReview({ ...identity, observedAt, channel: 'shortcut', event }, existing) : existing ?? null;
          if (!plain) continue;
          const item = await withLayout(plain);
          requireActive();
          if (reviewIndex !== undefined) part.reviewCandidates[reviewIndex] = item;
          else {
            part.reviewCandidates.push({ ...item, expiresAt: Math.max(item.expiresAt, now.getTime() + REVIEW_ALERT_TTL_MS) });
            part.ignoredCount -= 1;
          }
        } finally {
          if (record) { record.text = ''; record.sender = undefined; }
          record = null;
          records[index] = '';
        }
      }
      for (const index of [...postedReviews].sort((a, b) => b - a)) part.reviewCandidates.splice(index, 1);
      readRecords += records.length;
      if (!input.reviewValidationOnly) parsed.push(...part.parsed);
      if (input.stageReviews) {
        stagedReviews += await persistIosHistoryReviewCandidates(part.reviewCandidates, input.stageReviews);
        requireActive();
      } else {
        const bounded = boundHistoryReviewCandidates([...reviewCandidates, ...part.reviewCandidates]);
        reviewCandidates.length = 0;
        for (const item of bounded) reviewCandidates.push(item);
        // Without a durable stage adapter, stop before collecting another page
        // of required evidence. A caller must retry using the retained session.
        if (reviewCandidates.filter(requiresReviewRetention).length > REVIEW_ALERT_CAP) {
          throw new IosHistoryImportError('review-capacity');
        }
      }
      if (!input.reviewValidationOnly) declined.push(...part.declined);
      ignored += part.ignoredCount;
      input.onProgress?.({
        scanned: readRecords,
        matched: parsed.length + reviewCandidates.length + stagedReviews,
      });
      if (offset + 1 < descriptor.chunkIndices.length) await yieldToEventLoop();
    }

    if (readRecords !== descriptor.accepted) {
      throw new IosHistoryImportError('record-count-mismatch');
    }
    try { await induction.finish(); } catch { /* evidence is advisory */ }
    requireActive();
    parsed.sort((left, right) => (left.smsTs ?? 0) - (right.smsTs ?? 0));
    reviewCandidates.sort((left, right) => left.observedAt - right.observedAt);
    const boundedReviews = boundHistoryReviewCandidates(reviewCandidates);
    // Replace in place without spreading: a paged session can be very large.
    reviewCandidates.length = 0;
    for (const item of boundedReviews) reviewCandidates.push(item);
    declined.sort((left, right) => left.smsTs - right.smsTs);
    return {
      sessionId: input.sessionId,
      summary: {
        // V2 may stage overlapping newest/oldest references deliberately.
        // Native normalization removes exact GUID duplicates before this
        // coordinator reads chunks, so `accepted` is the distinct readable
        // Message count users actually had checked. `attempted`/`skipped`
        // remain available for integrity diagnostics without inflating UX.
        found: descriptor.accepted,
        attempted: descriptor.attempted,
        accepted: descriptor.accepted,
        skipped: descriptor.skipped,
        parsed: parsed.length,
        reviewed: reviewCandidates.length + stagedReviews,
        declined: declined.length,
        ignored,
        duplicates: 0,
      },
      parsed,
      reviewCandidates,
      declined,
      ...(input.stageReviews && !input.reviewValidationOnly ? {
        verifyReviewRetention: async () => {
          requireActive();
          await loadIosHistorySession({ ...input, onProgress: undefined, reviewValidationOnly: true });
          requireActive();
        },
      } : {}),
    };
  } catch (error) {
    const failure = coordinatorFailure(error);
    // A bridge/I/O interruption or UI cancellation does not prove the
    // protected source is corrupt. Keep it available for retry; explicit user
    // cancellation still calls discardIosHistorySession. Only integrity and
    // reconciliation failures tombstone the session here.
    if (!failureRequiresDiscard(failure)) throw failure;
    try {
      await input.native.discardSession(input.sessionId);
    } catch {
      throw new IosHistoryImportError('cleanup-failed');
    }
    throw failure;
  }
}
