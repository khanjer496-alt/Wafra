import {
  emptyAlertReviewTray,
  partitionReviewsByCapacity,
  type AlertReviewTrayState,
  type ReviewEntry,
} from '@/lib/alert-review-tray';
import type { ImportPlan, WalletNearMatch } from '@/lib/import-plan';
import { canonicalUniversalSourceKey } from '@/lib/universal-import';

/**
 * How every capture collector turns an import plan's possible duplicates into
 * durable Review items.
 *
 * The planner withholds a bank alert that nearly matches an unbound Wallet
 * row, or that may tell of a payment typed in by hand or told by another app.
 * A collector stages the returned `reviews` in the SAME synchronous turn as
 * its importBatch (the store persists one ledger snapshot, so the batch's
 * durable write carries the tray too), awaits that durability, and only then
 * acknowledges the source or lets its cursor stand.
 *
 * A review the tray cannot hold without evicting another possible money
 * movement is never dropped: `post` restores the posting the alert would have
 * made (a visible duplicate is recoverable); `defer` hands it back so a
 * queue-backed collector can keep its native record for a later drain.
 */
interface WalletNearMatchSettlement {
  plan: ImportPlan;
  reviews: ReviewEntry[];
  deferred: WalletNearMatch[];
}

/** Add the withheld postings back, with the account facts they carried. */
function withFallbackPostings(plan: ImportPlan, fallback: readonly WalletNearMatch[]): ImportPlan {
  if (fallback.length === 0) return plan;
  const batch = { ...plan.batch, transactions: [...plan.batch.transactions] };
  const snapshots = { ...batch.snapshots };
  const bankNames = { ...batch.bankNames };
  const cardTypes = { ...batch.cardTypes };
  const newHints = { ...batch.newHints };
  for (const match of fallback) {
    batch.transactions.push(match.transaction);
    const facts: Partial<WalletNearMatch['facts']> = match.facts ?? {};
    for (const [ref, snapshot] of Object.entries(facts.snapshots ?? {})) {
      const current = snapshots[ref];
      if (!current || snapshot.ts > current.ts) snapshots[ref] = snapshot;
    }
    for (const [ref, name] of Object.entries(facts.bankNames ?? {})) bankNames[ref] ??= name;
    for (const [ref, type] of Object.entries(facts.cardTypes ?? {})) {
      if (cardTypes[ref] === undefined || type === 'credit') cardTypes[ref] = type;
    }
    for (const [key, ref] of Object.entries(facts.newHints ?? {})) newHints[key] ??= ref;
  }
  // Each posted possible duplicate keeps its Review evidence: a counted,
  // source-free record written with this same batch (recordPossibleDuplicatesPosted).
  const possibleDuplicatesPosted = [...(plan.batch.possibleDuplicatesPosted ?? []),
    ...fallback.map((match) => canonicalUniversalSourceKey(match.review.sourceKey, match.review.observedAt))];
  return {
    ...plan,
    batch: { ...batch, snapshots, bankNames, cardTypes, newHints, possibleDuplicatesPosted },
    txCount: plan.txCount + fallback.length,
  };
}

export function settleWalletNearMatches(
  plan: ImportPlan,
  tray: AlertReviewTrayState | null | undefined,
  now: number,
  overflow: 'post' | 'defer' = 'post',
): WalletNearMatchSettlement {
  const matches = plan.walletNearMatches ?? [];
  if (matches.length === 0) return { plan, reviews: [], deferred: [] };
  const { deferred } = partitionReviewsByCapacity(
    tray ?? emptyAlertReviewTray(),
    matches.map((match) => match.review),
    now,
  );
  const full = new Set<ReviewEntry>(deferred);
  const staged = matches.filter((match) => !full.has(match.review));
  const overflowed = matches.filter((match) => full.has(match.review));
  const reviews = staged.map((match) => match.review);
  if (overflowed.length === 0) return { plan, reviews, deferred: [] };
  if (overflow === 'defer') return { plan, reviews, deferred: overflowed };
  return { plan: withFallbackPostings(plan, overflowed), reviews, deferred: [] };
}

/** Whether each exact review source is pending or already decided (live tombstone). */
export function walletNearMatchesRetained(
  tray: AlertReviewTrayState | null | undefined,
  reviews: readonly ReviewEntry[],
  now: number,
): boolean {
  return reviews.every((review) => {
    const key = canonicalUniversalSourceKey(review.sourceKey, review.observedAt);
    return (tray?.pending ?? []).some((entry) =>
      canonicalUniversalSourceKey(entry.sourceKey, entry.observedAt) === key) ||
      (tray?.tombstones ?? []).some((entry) =>
        entry.expiresAt > now && canonicalUniversalSourceKey(entry.sourceKey) === key);
  });
}

/** Source-free refusal: the caller must not acknowledge or advance past the alert. */
export class WalletNearMatchStagingError extends Error {
  constructor() {
    super('Possible Apple Pay duplicate was not kept for Review');
    this.name = 'WalletNearMatchStagingError';
  }
}

interface StagedWalletNearMatches {
  /** The plan to import (with fallback postings when Review was full). */
  plan: ImportPlan;
  /** Newly admitted review items (0 for replays of already staged ones). */
  admitted: number;
  /** Review had no room for a question that must not be added instead (ImportPlan.unanswered): read its page again later. */
  held: boolean;
  /** When the messages of those questions came. */
  heldAt: number[];
  /**
   * Await before acknowledging, committing or discarding the source. Rejects
   * when an item is not durably retained, so the caller keeps its source.
   */
  settle: () => Promise<void>;
}

/**
 * Settle and stage a plan's possible duplicates, and its unanswered messages.
 * The staging write is dispatched synchronously: call this in the same turn as
 * the importBatch that follows. Nothing is dispatched when there are none.
 */
export function stageWalletNearMatches(
  plan: ImportPlan,
  getTray: () => AlertReviewTrayState | null | undefined,
  stage: ((items: ReviewEntry[]) => { admitted: number; durable: Promise<void> }) | undefined,
): StagedWalletNearMatches {
  const settled = settleWalletNearMatches(plan, getTray(), Date.now());
  const unanswered = plan.unanswered ?? [];
  const questions = [...settled.reviews, ...unanswered];
  if (questions.length === 0) return { plan: settled.plan, admitted: 0, held: false, heldAt: [], settle: async () => {} };
  if (!stage) throw new WalletNearMatchStagingError();
  const receipt = stage(questions);
  // Staging dispatches synchronously. Any item the tray refused is posted in
  // this same batch, before a cursor or history checkpoint can move past it.
  const now = Date.now();
  const kept = questions.filter((review) => walletNearMatchesRetained(getTray(), [review], now));
  const refused = new Set(settled.reviews.filter((review) => !kept.includes(review)));
  const fallback = (plan.walletNearMatches ?? []).filter((match) => refused.has(match.review));
  const staged = withFallbackPostings(settled.plan, fallback);
  const heldAt = unanswered.filter((review) => !kept.includes(review)).map((review) => review.observedAt);
  return {
    plan: staged,
    admitted: receipt.admitted,
    held: heldAt.length > 0,
    heldAt,
    settle: async () => {
      await receipt.durable;
      if (!walletNearMatchesRetained(getTray(), kept, Date.now())) {
        throw new WalletNearMatchStagingError();
      }
    },
  };
}
