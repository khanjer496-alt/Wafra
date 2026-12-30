import { categoryMovers, comparableSpend } from '@/lib/analytics';
import { isFixedCommitment } from '@/lib/categories';
import { monthEndISO, monthStartISO, shiftISO } from '@/lib/format';
import { isIncome, isSpending } from '@/lib/ledger';
import { comparablePreviousPeriod, inPeriod, periodScanWindow, type Period } from '@/lib/period';
import { periodDayProgress } from '@/lib/period-pace';
import { allocationsOf } from '@/lib/splits';
import type { Transaction } from '@/lib/types';

/**
 * Use Ask Wafra's coverage checks on everyday spending. Paid fixed costs
 * count once. Neither rent nor a future entry establishes a daily pace.
 */
export function monthEndForecast(
  transactions: readonly Transaction[], period: Period, todayISO: string, live: Set<string>, internal: Set<string>,
) {
  if (period.mode !== 'month') return null;
  const from = monthStartISO(period.key);
  const to = monthEndISO(period.key);
  const pace = periodDayProgress(from, to, todayISO);
  if (!pace || pace.day < 7 || pace.day * 2 < pace.of || pace.day === pace.of) return null;
  const dates = new Set<string>();
  let spent = 0;
  let fixed = 0;
  let recent = false;
  let coversStart = false;
  const cutoff = shiftISO(todayISO, -3);
  const { start, end, newestFirst } = periodScanWindow(transactions, { mode: 'range', from, to: todayISO });
  for (let i = start; i < end; i++) {
    const row = transactions[i]!;
    if (row.date > todayISO) continue;
    const counts = isSpending(row, live, internal);
    if (row.date <= from && (counts || isIncome(row, live, internal))) coversStart = true;
    if (row.date < from || !counts) continue;
    let everyday = 0;
    for (const allocation of allocationsOf(row)) {
      if (isFixedCommitment(allocation.category)) fixed += allocation.amountFils;
      else everyday += allocation.amountFils;
    }
    if (everyday <= 0) continue;
    spent += everyday;
    dates.add(row.date);
    if (row.date >= cutoff) recent = true;
  }
  if (!recent || dates.size < 3 || !Number.isSafeInteger(spent) || spent <= 0) return null;
  // A sorted window ends just before the first older record. Look only
  // until one eligible account establishes coverage. Unsorted windows above
  // already examined every row.
  if (newestFirst && !coversStart) {
    for (let i = end; i < transactions.length; i++) {
      const row = transactions[i]!;
      if (isSpending(row, live, internal) || isIncome(row, live, internal)) {
        coversStart = true;
        break;
      }
    }
  }
  if (!coversStart) return null;
  // Round once in minor units without multiplying a large balance by 31.
  const projected = fixed + Math.floor(spent / pace.day) * pace.of + Math.round((spent % pace.day) * pace.of / pace.day);
  return Number.isSafeInteger(projected) ? { projected, to } : null;
}

/** One ranking shared by the Categories highlight and Compare's paired bars. */
export function spendingChanges(
  transactions: Transaction[], period: Period, todayISO: string, live: Set<string>, internal: Set<string>,
) {
  const today = new Date(`${todayISO}T12:00:00`);
  const previous = comparablePreviousPeriod(period, today, transactions);
  if (!previous) return null;
  // The existing comparison trims the earlier period, so trim future-dated
  // entries from the current one too. Avoid copying normal newest-first ledgers.
  const { start, newestFirst } = periodScanWindow(transactions, { mode: 'range', from: todayISO, to: todayISO });
  // Legacy dates can disable the index even for a sorted ledger.
  const observed = newestFirst && (start > 0 || !transactions.length || transactions[0]!.date <= todayISO)
    ? start === 0 ? transactions : transactions.slice(start, periodScanWindow(transactions, previous).end)
    : transactions.filter(tx => tx.date <= todayISO && (inPeriod(tx.date, period) || inPeriod(tx.date, previous)));
  const comparison = comparableSpend(observed, period, live, internal, today);
  const movers = categoryMovers(observed, period, Number.MAX_SAFE_INTEGER, live, internal, today)
    .filter(mover => !isFixedCommitment(mover.category));
  // A large fall in a different category must not crowd every increase out
  // of the first six. Keep those six and include the top three rises.
  const increases = movers.filter(mover => mover.deltaFils > 0).slice(0, 3);
  const biggest = comparison && comparison.previousFils > 0 ? increases[0] : undefined;
  return { previous, comparison, biggest, movers: movers.filter((mover, index) => index < 6 || increases.includes(mover)) };
}
