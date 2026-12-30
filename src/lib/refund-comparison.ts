import { daysBetweenISO, shiftISO } from '@/lib/format';
import { merchantSpendingKey } from '@/lib/merchant-spending';
import { isTransferCandidate } from '@/lib/transfer-reconciliation';
import type { Account, Transaction } from '@/lib/types';

export type RefundComparison =
  | { kind: 'missing-merchant' | 'unmatched' | 'ambiguous' | 'converted' }
  | { kind: 'full' | 'partial'; purchase: Transaction; credits: Transaction[]; credited: number; difference: number };

const WINDOW_DAYS = 30;
const REFUND_LABEL = /^(?:possible refund|(?:partial )?refund|استرداد(?: محتمل)?|مبلغ مسترد|استرجاع|remboursement|reembolso|rückerstattung)(?:$|[\s:·–—-]+(?:(?:from|من|de)\s+)?)/iu;
const REFUND_SUFFIX = /[\s:·–—-]+(?:partial refund|refund|استرداد|استرجاع)$/iu;
const GENERIC = /^(?:payment|card payment|card purchase|purchase|money received|credit|debit|other|unknown|سداد بطاقة|شراء|مبلغ مستلم)$/iu;
const EXCLUDED = /\b(?:cash\s*back|rewards?|salary|transfer|repayment|pending|failed|requested|declined|no refund|not refunded)\b|استرداد نقدي|تحويل|راتب/iu;

// An equal credit at the same shop is not evidence of a refund. Require a
// refund label, an explicit alert classification or a retained posting phrase.
function refundMerchant(tx: Transaction): string | null {
  const title = tx.title.trim();
  const name = title.replace(REFUND_LABEL, '').replace(REFUND_SUFFIX, '').trim();
  if (name === title && !/:refund:credit$/.test(tx.bestEffort?.format ?? '') &&
    !/(?:\b(?:was|has been) refunded\b|\brefund (?:was |has been )?(?:credited|posted)\b|تم (?:استرداد|استرجاع) المبلغ)/iu.test(tx.raw ?? '')) return null;
  if (EXCLUDED.test(title) || EXCLUDED.test(tx.raw ?? '')) return null;
  return GENERIC.test(name) || !/\p{L}/u.test(name) ? '' : merchantSpendingKey(name);
}

function ordinary(tx: Transaction): boolean {
  return Number.isSafeInteger(tx.amountFils) && tx.amountFils > 0 &&
    !tx.isTransfer && !tx.cardPaymentSide && !tx.paymentFlowSide && !tx.billPayment &&
    !tx.transferEvidence && !tx.transferDecision && !tx.transferMatch && !isTransferCandidate(tx) &&
    !['cash-withdrawal', 'investing', 'salary', 'business', 'loan'].includes(tx.category) &&
    !tx.category.startsWith('custom:income:');
}

function plausible(purchase: Transaction, credit: Transaction): boolean {
  if (purchase.amountFils < credit.amountFils || purchase.date > credit.date ||
    daysBetweenISO(purchase.date, credit.date) > WINDOW_DAYS) return false;
  if (purchase.date === credit.date && !(purchase.ts && credit.ts && purchase.ts < credit.ts)) return false;
  const a = purchase.captureInstrument;
  const b = credit.captureInstrument;
  if (a && b && (a.last4 !== b.last4 ||
    (a.kind !== 'unknown' && b.kind !== 'unknown' && a.kind !== b.kind) ||
    (a.bankIdentity && b.bankIdentity && a.bankIdentity !== b.bankIdentity))) return false;
  return true;
}

/**
 * A read-only comparison for one open entry. Only add split credits when
 * each independently points to this single purchase. Never subtract these
 * estimates from spending, assign ownership, or carry them into reminders.
 */
export function compareRefunds(
  focus: Transaction, transactions: readonly Transaction[], account?: Account,
): RefundComparison | null {
  if (!account || account.id !== focus.accountId || account.kind === 'cash' || !ordinary(focus)) return null;
  const incoming = focus.type === 'income';
  const merchant = incoming ? refundMerchant(focus) : merchantSpendingKey(focus.title);
  if (merchant === null) return null;
  if (!merchant || GENERIC.test(merchant)) return incoming ? { kind: 'missing-merchant' } : null;
  if (focus.originalCurrency || focus.fxSource) return incoming ? { kind: 'converted' } : null;

  // A second credit against the same purchase may have another candidate
  // almost two windows before the credit currently open.
  const earliest = shiftISO(focus.date, incoming ? -2 * WINDOW_DAYS : -WINDOW_DAYS);
  const latest = shiftISO(focus.date, WINDOW_DAYS);
  const charges: Transaction[] = [];
  const credits: Transaction[] = [];
  for (const tx of transactions) {
    if (tx.accountId !== focus.accountId || tx.date < earliest || tx.date > latest) continue;
    if (tx.type === 'expense' ? merchantSpendingKey(tx.title) !== merchant : refundMerchant(tx) !== merchant) continue;
    if (!ordinary(tx)) continue;
    (tx.type === 'expense' ? charges : credits).push(tx);
    // Bound work for unusually busy merchants and repeated imports.
    if (charges.length + credits.length > 128) return incoming ? { kind: 'ambiguous' } : null;
  }
  if (!credits.length) return null;
  const possible = incoming ? charges.filter(tx => plausible(tx, focus)) : charges.filter(tx => tx.id === focus.id);
  if (possible.length !== 1) return incoming ? { kind: possible.length ? 'ambiguous' : 'unmatched' } : null;
  const purchase = possible[0];
  const matches = credits.filter(tx => plausible(purchase, tx));
  if (!matches.length || (incoming && !matches.some(tx => tx.id === focus.id))) return null;
  if (purchase.originalCurrency || purchase.fxSource || matches.some(tx => tx.originalCurrency || tx.fxSource)) {
    return { kind: 'converted' };
  }
  const ids = new Set([purchase.id]);
  let instrument = purchase.captureInstrument;
  let credited = 0;
  for (const credit of matches) {
    const current = credit.captureInstrument;
    if (ids.has(credit.id) || (instrument && current && instrument.last4 !== current.last4) ||
      credit.amountFils > purchase.amountFils - credited ||
      charges.some(tx => tx !== purchase && plausible(tx, credit))) return { kind: 'ambiguous' };
    ids.add(credit.id);
    instrument ??= current;
    credited += credit.amountFils;
  }
  const difference = purchase.amountFils - credited;
  return { kind: difference ? 'partial' : 'full', purchase, credits: matches.sort((a, b) => a.date.localeCompare(b.date)),
    credited, difference };
}
