import { isUsableCaptureSourceIdentity } from '@/lib/capture-source-identity';
import { asksAboutRefund, iosNotificationSourceKey, iosNotificationSourceKeys, normalizeAlertReviewTray, type AlertReviewTrayState, type ReviewEntry } from '@/lib/alert-review-tray';
import { messageObservationIdOf, validAbsorbedSourceKeys } from '@/lib/dedupe';
import { inboxNamesFor } from '@/lib/inbox-names';
import { saidByReview } from '@/lib/message-copies';
import { canonicalUniversalSourceKey } from '@/lib/universal-import';
import type { AppState } from '@/lib/types';

/** Internal capture attestation, recomputed while the original source is available. */
export interface ReviewSourceBinding {
  legacyId: string;
  legacySourceKey: string;
  id: string;
  sourceKey: string;
  observedAt: number;
}

interface ReviewSourceBindingResult {
  reviewTray: AlertReviewTrayState;
  transactionKeyUpdates: { id: string; smsKey: string }[];
  changed: boolean;
}

type BindingState = Pick<AppState, 'transactions' | 'reviewTray'>;
const legacySource = (value: unknown): value is string =>
  typeof value === 'string' && /^arc1_[a-f0-9]{64}$/.test(value);
const timestamp = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 &&
  Number.isFinite(new Date(value).getTime());

/** Tell capture which old identities actually need source-backed reconciliation. */
export const collectLegacyReviewSourceKeys = (state: BindingState): string[] =>
  [...new Set([
    ...state.transactions.map((transaction) => transaction.smsKey),
    ...state.reviewTray.pending.map((item) => item.sourceKey),
    ...state.reviewTray.tombstones.map((item) => item.sourceKey),
  ].filter(legacySource))].sort();

/**
 * Review candidates for a Message the ledger already holds, by its exact
 * source identity (or the legacy `s{exact-time}-{amount}` live key at the same
 * millisecond). Only the recovery re-read needs this: a routine scan reads
 * each Message once. A Message whose payment the person deleted has had its
 * answer too (deleted-captures.ts), so it is not offered again either.
 */
export function withoutRecordedReviews(
  candidates: ReviewEntry[],
  transactions: BindingState['transactions'],
  deletedAlerts: Readonly<Record<string, number>> = {},
): ReviewEntry[] {
  if (candidates.length === 0) return candidates;
  const recorded = new Set<string>();
  const legacyTimes = new Set<number>();
  const note = (smsKey: string, ts?: number) => {
    recorded.add(canonicalUniversalSourceKey(smsKey, ts));
    const legacy = smsKey.match(/^s(\d+)-\d+$/);
    if (legacy) legacyTimes.add(Number(legacy[1]));
  };
  for (const row of transactions) {
    if (typeof row.smsKey === 'string') note(row.smsKey, row.ts);
    if (row.absorbedSmsKeys) validAbsorbedSourceKeys(row.absorbedSmsKeys).forEach((smsKey) => note(smsKey));
  }
  for (const smsKey of Object.keys(deletedAlerts)) note(smsKey);
  return candidates.filter((item) => (item.kind === 'universal' && item.event.status === 'informational' &&
    item.event.direction === 'none' && item.event.issues.includes('supplementary-reversal-info')) || typeof item.sourceKey !== 'string' || (
    !recorded.has(canonicalUniversalSourceKey(item.sourceKey, item.observedAt)) &&
    !legacyTimes.has(item.observedAt)));
}

/** Every message these payments stand for. */
function recordedSources(rows: AppState['transactions']): Set<string> {
  const sources = iosNotificationSourceKeys(rows);
  for (const row of rows) {
    const live = iosNotificationSourceKey(messageObservationIdOf(row));
    if (live) sources.add(live);
    if (row.smsKey) sources.add(canonicalUniversalSourceKey(row.smsKey, row.ts));
    if (row.absorbedSmsKeys) validAbsorbedSourceKeys(row.absorbedSmsKeys).forEach((key) => sources.add(key));
  }
  return sources;
}

/**
 * Review once a backup has replaced the ledger `before`. This phone's questions
 * and answers stay, and the answers in the file join them, with two exceptions.
 * "Added" and "Already recorded" lean on a payment: when the file does not have
 * it, it went with the old ledger, and its message may be offered again. And a
 * new phone may have read the inbox before the restore: what it asked about a
 * text the file knows, under the number of the old phone, is settled.
 */
export function reviewAfterRestore(tray: AlertReviewTrayState, restored: AppState, before: AppState['transactions'], now: number): AlertReviewTrayState {
  const kept = new Set(restored.transactions.map((row) => row.id));
  // The file may be older than the answer: it has the payment, not yet the message the person said it was.
  const sources = recordedSources([...restored.transactions, ...before.filter((row) => kept.has(row.id))]);
  const keyOf = (answer: { sourceKey: string }) => canonicalUniversalSourceKey(answer.sourceKey);
  const own = tray.tombstones.filter((answer) => !['added', 'duplicate'].includes(answer.outcome) || sources.has(keyOf(answer)));
  const answered = new Set(own.map(keyOf));
  const fromFile = normalizeAlertReviewTray({ ...tray, pending: [],
    tombstones: Array.isArray(restored.reviewAnswers) ? restored.reviewAnswers : [] }, now).tombstones
    .filter((answer) => ['added', 'dismissed', 'duplicate'].includes(answer.outcome) && !answered.has(keyOf(answer)));
  const next = normalizeAlertReviewTray({ ...tray, tombstones: [...fromFile, ...own] }, now);

  const texts = next.pending.flatMap((item) => {
    const id = /^ha(\d+)t/.exec(canonicalUniversalSourceKey(item.sourceKey, item.observedAt))?.[1];
    if (!id || asksAboutRefund(item)) return [];
    const amounts = (saidByReview(item)?.amounts ?? []).map((amount) => amount.slice(amount.lastIndexOf(':') + 1));
    const last4 = item.kind === 'universal' ? item.event.instrument.value?.last4 : item.instrument?.last4;
    return [{ item, id, date: item.observedAt, body: [...amounts, last4 ?? ''].join(' ') }];
  });
  const names = inboxNamesFor({ ...restored, reviewTray: { ...next, pending: [] } })(texts);
  const settled = new Set<ReviewEntry>(texts.filter(({ id }, index) => names[index] !== `a${id}`).map(({ item }) => item));
  return settled.size === 0 ? next : { ...next, pending: next.pending.filter((item) => !settled.has(item)) };
}

const tupleKeys = ['id', 'legacyId', 'legacySourceKey', 'observedAt', 'sourceKey'];
const binding = (value: unknown): ReviewSourceBinding | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const keys = Object.keys(value).sort();
  if (keys.length !== tupleKeys.length || keys.some((key, index) => key !== tupleKeys[index])) return null;
  const candidate = value as ReviewSourceBinding;
  if (!legacySource(candidate.legacySourceKey) ||
    candidate.legacyId !== `ari1_${candidate.legacySourceKey.slice(5)}` ||
    typeof candidate.id !== 'string' || !/^ari1_[a-f0-9]{64}$/.test(candidate.id) ||
    candidate.id === candidate.legacyId ||
    typeof candidate.sourceKey !== 'string' ||
    !/^android_message_review_source_a(?:0|[1-9]\d{0,39})$/.test(candidate.sourceKey) ||
    !timestamp(candidate.observedAt)) return null;
  return { legacyId: candidate.legacyId, legacySourceKey: candidate.legacySourceKey,
    id: candidate.id, sourceKey: candidate.sourceKey, observedAt: candidate.observedAt };
};
const providerNumber = (item: ReviewSourceBinding): bigint =>
  BigInt(item.sourceKey.slice('android_message_review_source_a'.length));

/**
 * Repair opaque capture identity only. The host must obtain these tuples from
 * its own raw+sender+time+device-key comparison, never from UI or a backup.
 * Nothing here can prove that a native ID belongs to a hash without that
 * attestation. In particular, amount/date similarity is never a binding.
 *
 * One old hash can describe indistinguishable native twins. Assign it to the
 * lowest supplied provider ID once; other native occurrences remain distinct.
 * Financial fields and transactions are never replaced or removed here.
 */
export const reconcileReviewSourceBindings = (
  state: BindingState,
  bindings: readonly ReviewSourceBinding[],
  now: number,
): ReviewSourceBindingResult => {
  const unchanged = (): ReviewSourceBindingResult => ({
    reviewTray: state.reviewTray, transactionKeyUpdates: [], changed: false,
  });
  if (!timestamp(now) || !Array.isArray(bindings) || bindings.length === 0) return unchanged();
  const wanted = new Set(collectLegacyReviewSourceKeys(state));
  if (!wanted.size) return unchanged();
  const groups = new Map<string, ReviewSourceBinding[]>();
  for (const value of bindings) {
    const item = binding(value);
    if (!item || !wanted.has(item.legacySourceKey)) continue;
    const group = groups.get(item.legacySourceKey) ?? [];
    group.push(item);
    groups.set(item.legacySourceKey, group);
  }
  const chosen: ReviewSourceBinding[] = [];
  for (const group of groups.values()) {
    // A hash includes its observed time; contradictory times or provider-ID
    // mappings cannot both be attestations of that same source.
    const first = group[0];
    if (group.some((item) => item.observedAt !== first.observedAt)) continue;
    const sourceIds = new Map<string, string>();
    const idSources = new Map<string, string>();
    let conflicting = false;
    for (const item of group) {
      if ((sourceIds.has(item.sourceKey) && sourceIds.get(item.sourceKey) !== item.id) ||
        (idSources.has(item.id) && idSources.get(item.id) !== item.sourceKey)) conflicting = true;
      sourceIds.set(item.sourceKey, item.id);
      idSources.set(item.id, item.sourceKey);
    }
    if (conflicting) continue;
    chosen.push([...group].sort((a, b) => providerNumber(a) < providerNumber(b) ? -1 :
      providerNumber(a) > providerNumber(b) ? 1 : 0)[0]);
  }
  // Index exact identities once. A migration page can attest hundreds of old
  // sources against a large ledger; rescanning every row for every binding
  // blocks Android's JS thread after the otherwise yielding inbox scan.
  if (!chosen.length) return unchanged();
  type SourceOwners = { first: string; multiple: boolean };
  const recordSource = (index: Map<string, SourceOwners>, key: string, source: string): void => {
    const owners = index.get(key);
    if (owners) owners.multiple ||= owners.first !== source;
    else index.set(key, { first: source, multiple: false });
  };
  const hasOtherSource = (index: Map<string, SourceOwners>, key: string, source: string): boolean => {
    const owners = index.get(key);
    return owners !== undefined && (owners.multiple || owners.first !== source);
  };
  const canonicalByLegacy = new Map<string, string>();
  const chosenIds = new Map<string, SourceOwners>();
  const chosenSources = new Map<string, SourceOwners>();
  for (const item of chosen) {
    const canonical = canonicalUniversalSourceKey(item.sourceKey, item.observedAt);
    canonicalByLegacy.set(item.legacySourceKey, canonical);
    recordSource(chosenIds, item.id, item.legacySourceKey);
    recordSource(chosenSources, canonical, item.legacySourceKey);
  }
  const pendingIds = new Map<string, SourceOwners>();
  const pendingSources = new Map<string, SourceOwners>();
  const pendingBySource = new Map<string, { id: string; observedAt: number; conflicting: boolean }>();
  for (const pending of state.reviewTray.pending) {
    recordSource(pendingIds, pending.id, pending.sourceKey);
    recordSource(pendingSources, canonicalUniversalSourceKey(pending.sourceKey, pending.observedAt), pending.sourceKey);
    const existing = pendingBySource.get(pending.sourceKey);
    if (existing) existing.conflicting ||= existing.id !== pending.id || existing.observedAt !== pending.observedAt;
    else pendingBySource.set(pending.sourceKey, { id: pending.id, observedAt: pending.observedAt, conflicting: false });
  }
  const transactionSources = new Map<string, SourceOwners>();
  for (const transaction of state.transactions) {
    if (transaction.smsKey && isUsableCaptureSourceIdentity(transaction.smsKey, transaction.ts)) {
      recordSource(transactionSources, canonicalUniversalSourceKey(transaction.smsKey, transaction.ts), transaction.smsKey);
    }
  }
  const accepted = chosen.filter((item) => {
    const canonical = canonicalByLegacy.get(item.legacySourceKey)!;
    if (hasOtherSource(chosenIds, item.id, item.legacySourceKey) ||
      hasOtherSource(chosenSources, canonical, item.legacySourceKey)) return false;
    const pending = pendingBySource.get(item.legacySourceKey);
    if (pending && (pending.conflicting || pending.id !== item.legacyId || pending.observedAt !== item.observedAt)) return false;
    if (hasOtherSource(pendingIds, item.id, item.legacySourceKey) ||
      hasOtherSource(pendingSources, canonical, item.legacySourceKey)) return false;
    // Re-keying cannot merge two existing confirmed occurrences. Keep them
    // intact for explicit resolution instead of silently assigning one source.
    if (hasOtherSource(transactionSources, canonical, item.legacySourceKey)) return false;
    return true;
  });
  if (!accepted.length) return unchanged();
  const byLegacy = new Map(accepted.map((item) => [item.legacySourceKey, item]));
  let trayChanged = false;
  const pending = state.reviewTray.pending.map((item) => {
    const next = byLegacy.get(item.sourceKey);
    if (!next || item.id !== next.legacyId || item.observedAt !== next.observedAt) return item;
    trayChanged = true;
    return { ...item, id: next.id, sourceKey: next.sourceKey };
  });
  const tombstones = state.reviewTray.tombstones.map((item) => {
    const next = byLegacy.get(item.sourceKey);
    if (!next) return item;
    trayChanged = true;
    return { ...item, sourceKey: canonicalUniversalSourceKey(next.sourceKey, next.observedAt) };
  });
  const transactionKeyUpdates = state.transactions.flatMap((transaction) => {
    const next = transaction.smsKey ? byLegacy.get(transaction.smsKey) : undefined;
    return next ? [{ id: transaction.id, smsKey: canonicalUniversalSourceKey(next.sourceKey, next.observedAt) }] : [];
  });
  if (!trayChanged && !transactionKeyUpdates.length) return unchanged();
  return {
    reviewTray: normalizeAlertReviewTray({ ...state.reviewTray, pending, tombstones }, now),
    transactionKeyUpdates,
    changed: true,
  };
};
