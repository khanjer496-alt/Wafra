import type { Transaction } from '@/lib/types';

/**
 * A date-window scan can stop early only if the entire ledger is newest first.
 * Equal dates are valid. Rows within a day keep their original order.
 */
export function datesAreNewestFirst(transactions: readonly Transaction[]): boolean {
  for (let index = 1; index < transactions.length; index += 1) {
    if (transactions[index - 1].date < transactions[index].date) return false;
  }
  return true;
}

export function sortTransactions(transactions: readonly Transaction[]): Transaction[] {
  return [...transactions].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Reuse the snapshot so cached reconciliation stays valid when order is unchanged. */
export function sortTransactionsIfNeeded(transactions: Transaction[]): Transaction[] {
  return datesAreNewestFirst(transactions) ? transactions : sortTransactions(transactions);
}
