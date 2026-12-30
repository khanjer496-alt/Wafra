/**
 * The end-of-day spend summary, with no notification API in sight.
 *
 * Same split as reminders.ts and for the same reason: the part that can be
 * wrong — which rows count, what the totals are, what the sentence says — is
 * the part that has to be testable, and anything importing expo-notifications
 * is not. notifications.ts schedules whatever this returns and decides
 * nothing.
 *
 * WHAT COUNTS. Exactly what Flow counts, through the same `isSpending` with
 * the same live-accounts and internal-transfer sets. A summary that disagreed
 * with the screen it summarises would be worse than no summary: a move between
 * the user's own accounts is not spending, and a AED 20,000 sweep announced as
 * a day's expenses is the single loudest way to get an app muted.
 *
 * WHEN IT SAYS NOTHING. A day with no spending gets no notification. "You
 * spent AED 0 today" is a push notification whose entire content is that
 * nothing happened, and the cost of sending it is that the next one — the one
 * that matters — is read less carefully.
 *
 * WHEN ITS FIGURE IS FROM. The words are fixed when the notification is
 * scheduled, not when it is posted, and nothing runs at nine on an iPhone. So
 * unless it was scheduled late in the evening, the title names the time of its
 * figure instead of passing it off as the whole day.
 */
import { regionalClock } from '@/lib/date-time-locale';
import { formatAED, monthKey } from '@/lib/format';
import { getLanguage, tf } from '@/lib/i18n';
import { internalTransferIdsForState, isSpending, liveAccountIds } from '@/lib/ledger';
import type { AppState, Transaction } from '@/lib/types';

/** Rows named individually before the rest collapse into "+N more". */
export const SUMMARY_ROWS = 5;

/**
 * From half past eight the figure stands for the day: the summary is posted at
 * nine, so at most the last half hour can be missing. In minutes, local time.
 */
const WHOLE_DAY_FROM = 20 * 60 + 30;

function datesAreNewestFirst(transactions: readonly Transaction[]): boolean {
  for (let index = 1; index < transactions.length; index += 1) {
    if (transactions[index - 1].date < transactions[index].date) return false;
  }
  return true;
}

function forEachInDateWindow(
  transactions: readonly Transaction[],
  inside: (date: string) => boolean,
  visit: (t: Transaction) => void,
): void {
  const newestFirst = datesAreNewestFirst(transactions);
  let seen = false;
  for (const t of transactions) {
    if (!inside(t.date)) {
      if (seen && newestFirst) break;
      continue;
    }
    seen = true;
    visit(t);
  }
}

interface DailySummary {
  /** Total spent on the day, in fils. Always > 0 — see `buildDailySummary`. */
  totalFils: number;
  /** How many rows that total is made of. */
  count: number;
  title: string;
  body: string;
}

/**
 * The day's spending as a notification, or null when there is nothing to say.
 *
 * `dayISO` is the day being summarised, not "today" — the caller decides that,
 * and a test can ask for any day without moving the clock. `asOf` is the moment
 * the ledger was read, for words that will be shown later.
 */
export function buildDailySummary(state: AppState, dayISO: string, asOf?: Date): DailySummary | null {
  const live = liveAccountIds(state.accounts);
  const internal = internalTransferIdsForState(state);

  const rows: Transaction[] = [];
  let totalFils = 0;
  forEachInDateWindow(state.transactions, (date) => date === dayISO, (t) => {
    if (!isSpending(t, live, internal)) return;
    rows.push(t);
    totalFils += t.amountFils;
  });
  if (rows.length === 0 || totalFils <= 0) return null;

  // Largest first. A summary read on a lock screen gets four seconds, and the
  // AED 2,400 row is the one worth those seconds — chronological order buries
  // it under three coffees.
  rows.sort((a, b) => b.amountFils - a.amountFils);

  const named = rows.slice(0, SUMMARY_ROWS);
  const rest = rows.length - named.length;
  const lines = named.map((t) =>
    tf('dailySummaryLine', { amount: formatAED(t.amountFils), merchant: t.title }),
  );
  if (rest > 0) {
    lines.push(tf('dailySummaryMore', { count: rest, s: rest === 1 ? '' : 's' }));
  }

  // The budget line, only when there is a budget to be against. Wafra's limits
  // are per category and monthly, so this is the month's progress, not the
  // day's — said plainly rather than implied, because a percentage with no
  // period attached is the kind of number a user reads as being about today.
  const budgeted = budgetProgress(state, dayISO, live, internal);
  if (budgeted) lines.push(budgeted);

  const words = {
    amount: formatAED(totalFils, { decimals: false }),
    count: rows.length,
    s: rows.length === 1 ? '' : 's',
  };
  return {
    totalFils,
    count: rows.length,
    title: asOf && asOf.getHours() * 60 + asOf.getMinutes() < WHOLE_DAY_FROM
      ? tf('dailySummaryTitleAsOf', { ...words, time: regionalClock(asOf, getLanguage()) })
      : tf('dailySummaryTitle', words),
    body: lines.join('\n'),
  };
}

/**
 * "AED 4,120 of AED 6,500 monthly limits used" — or null when the user has set
 * no limits, which is most users on day one.
 *
 * Spend is counted only in the categories that HAVE a limit. Comparing all
 * spending against the sum of a few limits is how a percentage over 100 stops
 * meaning anything: rent with no limit set would push every month past it.
 */
function budgetProgress(
  state: AppState,
  dayISO: string,
  live: Set<string>,
  internal: Set<string>,
): string | null {
  const limits = new Map(state.budgets.map((b) => [b.category, b.limitFils]));
  if (limits.size === 0) return null;
  const totalLimit = [...limits.values()].reduce((s, v) => s + v, 0);
  if (totalLimit <= 0) return null;

  const key = monthKey(dayISO);
  let spent = 0;
  forEachInDateWindow(state.transactions, (date) => monthKey(date) === key, (t) => {
    if (!limits.has(t.category)) return;
    if (!isSpending(t, live, internal)) return;
    spent += t.amountFils;
  });
  return tf('dailySummaryBudget', {
    spent: formatAED(spent, { decimals: false }),
    limit: formatAED(totalLimit, { decimals: false }),
    percent: Math.round((spent / totalLimit) * 100),
  });
}
