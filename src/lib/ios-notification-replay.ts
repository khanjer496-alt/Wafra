import { identifySourceFreeReviewAlert, parsedFinancialCandidateReview } from '@/lib/auto-import';
import { iosNotificationSourceKey, iosNotificationSourceKeys } from '@/lib/alert-review-tray';
import { duplicateGuard, type DuplicateCandidate } from '@/lib/dedupe';
import type { LocalMessageParseOutcome } from '@/lib/local-message-record';
import { bankIdentityForName } from '@/lib/markets';
import type { Transaction } from '@/lib/types';

/**
 * iOS notification observations have no stable provider event identity. A
 * match to a saved alert may be an OS replay or a real repeated purchase.
 * Preserve the second observation for an explicit user decision instead of
 * silently merging it. Later authoritative SMS can still reconcile a push.
 */
export function createIosNotificationReplayGuard(
  transactions: readonly Transaction[],
  retainedReviewSourceKeys: readonly string[] = [],
): (outcome: LocalMessageParseOutcome, observationId: string) => LocalMessageParseOutcome {
  const guard = duplicateGuard(transactions.filter((row) => row.source === 'sms'));
  // A durable queue receipt makes that same observation ACK-only. Reposting
  // through fuzzy matching could undo user edits made since the first save.
  // Never feed this receipt into the bank-event duplicate indexes above.
  // SMS healing can clear viaPush while retaining this receipt.
  const savedObservations = iosNotificationSourceKeys(transactions);
  // Includes deletion tombstones for already-posted notification rows.
  for (const sourceKey of retainedReviewSourceKeys) savedObservations.add(sourceKey);
  return (outcome, observationId) => {
    const isNotification = outcome.kind === 'parsed' || outcome.kind === 'declined'
      ? outcome.row.channel === 'push' : outcome.kind === 'review' && outcome.item.channel === 'push';
    const sourceKey = isNotification ? iosNotificationSourceKey(observationId) : null;
    if (outcome.kind !== 'invalid' && sourceKey && savedObservations.has(sourceKey)) {
      return { kind: 'ignored', market: outcome.market, milestone: 'none' };
    }
    if (outcome.kind !== 'parsed' || outcome.row.kind !== 'transaction') return outcome;
    const { row } = outcome;
    const bankIdentity = row.bankHint ? bankIdentityForName(row.bankHint) : undefined;
    const candidate: DuplicateCandidate = {
      date: row.date!,
      amountFils: row.amountFils,
      title: row.merchant,
      type: row.type,
      ts: row.smsTs,
      channel: row.channel,
      eventKind: 'transaction',
      ...(row.card ? { captureInstrument: {
        last4: row.card.last4,
        kind: row.card.kind,
        ...(bankIdentity ? { bankIdentity } : {}),
      } } : {}),
    };
    // Earlier SMS on this same page must also protect a later notification.
    if (row.channel !== 'push') {
      guard.add(candidate);
      return outcome;
    }
    // Deliberately no smsKey: an arrival timestamp or observation UUID is not
    // exact bank-event identity and cannot override merchant/instrument checks.
    if (!guard.has(candidate)) {
      guard.add(candidate);
      return outcome;
    }
    const reviewCandidate = Number.isFinite(row.smsTs)
      ? parsedFinancialCandidateReview(row, row.smsTs!) : null;
    const item = reviewCandidate && sourceKey ? identifySourceFreeReviewAlert(reviewCandidate, {
      id: sourceKey.replace('local_review_source_', 'local_review_id_'),
      sourceKey,
    }) : null;
    // A match that cannot be described for Review must neither post nor be
    // dropped. Hold it in the native queue (never acknowledged) so the drain
    // pages past it; throwing here wedged every later drain on this record.
    if (!item) return { kind: 'held', market: null, milestone: 'none' };
    return {
      kind: 'review',
      market: outcome.market,
      item: { ...item, attentionReason: 'possible-notification-replay' },
      milestone: 'none',
    };
  };
}
