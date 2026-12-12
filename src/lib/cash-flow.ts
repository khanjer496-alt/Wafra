import { cardPaymentRows } from '@/lib/cards';
import { internalTransferIdsForState, liveAccountIds, UNASSIGNED_INCOME_ACCOUNT_ID, UNASSIGNED_TRANSACTION_ACCOUNT_ID } from '@/lib/ledger';
import { ledgerCurrencyCode } from '@/lib/markets';
import { inPeriod, periodScanWindow, type PeriodLike } from '@/lib/period';
import type { Account, AppState, Transaction } from '@/lib/types';
import { transferOwnership } from '@/lib/transfer-reconciliation';

interface CashOutflowSummary {
  /** Cash that actually left bank, debit-card, or cash accounts. */
  totalFils: number;
  /** Distinct credit-card settlements included once. */
  cardPaymentsFils: number;
  /** Purchases, withdrawals, fees and external transfers funded immediately. */
  accountOutflowFils: number;
  /** Canonical ledger rows behind the total, after settlement dedupe. */
  transactionIds: ReadonlySet<string>;
}

interface CashOutflowScope {
  live?: ReadonlySet<string>;
  internal?: ReadonlySet<string>;
  /** Optional Ask evidence in ledger order, attributed to the actual funding side. */
  contributions?: Transaction[];
}

function isCreditCard(account: Account | undefined): boolean {
  return account?.kind === 'card' && account.cardType === 'credit';
}

interface SettlementIndex {
  accounts: Account[];
  currency: string;
  byPosition: Map<number, Transaction>;
  shifted: number[];
}

// Card payments are derived from immutable rows, accounts and the ledger
// currency used for transfer evidence. Period and account filters never enter
// this cache. Releasing the transaction snapshot releases the index too.
const settlementCache = new WeakMap<Transaction[], SettlementIndex>();

function settlementIndex(state: AppState): SettlementIndex {
  const { transactions, accounts } = state;
  const currency = ledgerCurrencyCode();
  const cached = settlementCache.get(transactions);
  if (cached?.accounts === accounts && cached.currency === currency) return cached;

  const remaining = new Set(cardPaymentRows(state));
  const byPosition = new Map<number, Transaction>();
  const shifted: number[] = [];
  if (remaining.size) {
    // Match the actual payment first. An id alone can belong to a different
    // purchase too on legacy ledgers, multiplying one repayment.
    for (let i = 0; i < transactions.length; i++) {
      const row = transactions[i];
      if (remaining.delete(row)) byPosition.set(i, row);
    }
  }
  if (remaining.size) {
    // The card ledger also returns shallow copies when it derives a debit
    // date or funding account. Bind each copy to its original posting once.
    const copies = new Map<string, Transaction[]>();
    for (const payment of remaining) {
      const group = copies.get(payment.id) ?? [];
      group.push(payment);
      copies.set(payment.id, group);
    }
    for (let i = 0; i < transactions.length && copies.size; i++) {
      const row = transactions[i];
      if (!row.isTransfer || byPosition.has(i)) continue;
      const group = copies.get(row.id);
      if (!group) continue;
      const match = group.findIndex(p => p.accountId === row.accountId && p.type === row.type &&
        p.date === row.date && p.amountFils === row.amountFils && p.cardPaymentSide === row.cardPaymentSide &&
        p.smsKey === row.smsKey && p.ts === row.ts && p.title === row.title);
      if (match === -1) continue;
      byPosition.set(i, group.splice(match, 1)[0]);
      if (!group.length) copies.delete(row.id);
    }
  }
  for (const [i, payment] of byPosition) {
    if (payment.cashOutDate !== undefined && payment.cashOutDate !== payment.date) shifted.push(i);
  }
  shifted.sort((a, b) => a - b);
  const index = { accounts, currency, byPosition, shifted };
  settlementCache.set(transactions, index);
  return index;
}

/**
 * Cash leaving accounts, deliberately separate from economic spending.
 *
 * - A debit/cash purchase is both spending and cash out.
 * - A credit-card purchase is spending now, but not cash out yet.
 * - Paying that credit card is cash out once, but not spending again.
 * - A paired move between the user's own accounts is neither.
 *
 * This distinction prevents a card purchase and its later repayment from
 * being added together under one headline.
 */
export function summarizeCashOutflow(
  state: AppState,
  period: PeriodLike,
  scope: CashOutflowScope = {},
): CashOutflowSummary {
  const live = scope.live ?? liveAccountIds(state.accounts);
  const internal = scope.internal ?? internalTransferIdsForState(state);
  const accountById = new Map(state.accounts.map((account) => [account.id, account] as const));
  const { byPosition, shifted } = settlementIndex(state);
  const { start, end } = periodScanWindow(state.transactions, period);

  const transactionIds = new Set<string>();
  let totalFils = 0;
  let cardPaymentsFils = 0;
  let accountOutflowFils = 0;

  const visit = (i: number) => {
    const transaction = state.transactions[i];
    const settlement = byPosition.get(i);
    // A confirmed settlement takes precedence over generic transfer flags.
    if (settlement) {
      if (!live.has(settlement.cashOutAccountId ?? transaction.accountId) ||
        !inPeriod(settlement.cashOutDate ?? settlement.date, period)) return;
      transactionIds.add(transaction.id);
      totalFils += settlement.amountFils;
      cardPaymentsFils += settlement.amountFils;
      scope.contributions?.push({
        ...settlement,
        date: settlement.cashOutDate ?? settlement.date,
        accountId: settlement.cashOutAccountId ?? transaction.accountId,
      });
      return;
    }
    // No identified source means we cannot assert that a confirmed purchase
    // was paid immediately from cash rather than charged to a credit card.
    if (transaction.type !== 'expense' || !inPeriod(transaction.date, period) ||
      transaction.accountId === UNASSIGNED_TRANSACTION_ACCOUNT_ID ||
      transaction.accountId === UNASSIGNED_INCOME_ACCOUNT_ID ||
      !live.has(transaction.accountId) || internal.has(transaction.id) ||
      isCreditCard(accountById.get(transaction.accountId))) return;
    // An explicitly owned destination is proof even when the other bank's
    // alert/account is absent from this device. Generic "Bank transfer" and
    // named-person transfers remain cash out; only parser-owned structural
    // titles that state self/own/savings movement qualify.
    const ownership = transferOwnership(transaction);
    if (ownership === 'own' || (transaction.isTransfer === true && transaction.cardPaymentSide !== undefined &&
      ownership === null)) return;
    transactionIds.add(transaction.id);
    totalFils += transaction.amountFils;
    accountOutflowFils += transaction.amountFils;
    scope.contributions?.push(transaction);
  };

  // A receipt can precede or follow its funding date. Visit the exceptions
  // outside the posting window too, once each and in original ledger order.
  for (const i of shifted) if (i < start) visit(i);
  for (let i = start; i < end; i++) visit(i);
  for (const i of shifted) if (i >= end) visit(i);

  return { totalFils, cardPaymentsFils, accountOutflowFils, transactionIds };
}
