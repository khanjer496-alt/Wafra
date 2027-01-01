import { getMonthStartDay, monthEndISO, monthKey, monthLabel, monthStartISO, shortDate, shortDateWithYear, toISODate } from '@/lib/format';
import { t } from '@/lib/i18n';
import type { Transaction } from '@/lib/types';

/**
 * The app-wide reporting scope. 'month' is the default and richest mode;
 * budgets and pace projections only exist there.
 */
export type Period =
  | { mode: 'month'; key: string }
  | { mode: 'year'; year: number }
  | { mode: 'range'; from: string; to: string }
  | { mode: 'all' };

/** Accepts a bare month key (legacy call sites/tests) or a Period. */
export type PeriodLike = string | Period;

export function toPeriod(p: PeriodLike): Period {
  return typeof p === 'string' ? { mode: 'month', key: p } : p;
}

export function currentMonthPeriod(today = new Date()): Period {
  return { mode: 'month', key: monthKey(today) };
}

export function isCurrentMonth(p: PeriodLike, today = new Date()): boolean {
  const period = toPeriod(p);
  return period.mode === 'month' && period.key === monthKey(today);
}

/**
 * The same choice on another day. Today, the last seven days, this month and
 * this year mean the day the person looks, not the day they tapped: left open
 * since 29 December, Home still said "29 Dec" on 1 January. Null for a period
 * that was none of these on the day `was`.
 */
export function periodOnDay(period: Period, was: Date, now: Date): Period | null {
  switch (period.mode) {
    case 'month':
      if (!isCurrentMonth(period, was)) return null;
      return isCurrentMonth(period, now) ? period : currentMonthPeriod(now);
    case 'year': {
      const yearOf = (day: Date) => Number(monthKey(day).slice(0, 4));
      if (period.year !== yearOf(was)) return null;
      return period.year === yearOf(now) ? period : { mode: 'year', year: yearOf(now) };
    }
    case 'range': {
      const days = period.to === toISODate(was) ? spanDays(period.from, period.to) : 0;
      if (days !== 1 && days !== 7) return null;
      const to = toISODate(now);
      if (period.to === to) return period;
      return { mode: 'range', from: toISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1, 12)), to };
    }
    case 'all':
      return period;
  }
}

export function inPeriod(dateISO: string, p: PeriodLike): boolean {
  const period = toPeriod(p);
  switch (period.mode) {
    case 'month':
      return monthKey(dateISO) === period.key;
    case 'year':
      // Through monthKey, not `dateISO.slice(0, 4)`, so a year is the sum of
      // its own twelve months. At a salary start day of 25 the raw slice put
      // 1–24 January in BOTH "2026" and the money month called 2025-12, and
      // left 2027-01-01…24 — which money month 2026-12 does contain — out of
      // the 2026 total. The year and the months under it disagreed about the
      // same 24 days, in opposite directions, and nothing on either screen
      // said which one to believe.
      return Number(monthKey(dateISO).slice(0, 4)) === period.year;
    case 'range':
      return dateISO >= period.from && dateISO <= period.to;
    case 'all':
      return true;
  }
}

export function periodLabel(p: PeriodLike): string {
  const period = toPeriod(p);
  switch (period.mode) {
    case 'month':
      return monthLabel(period.key, true);
    case 'year':
      return String(period.year);
    case 'range': {
      const now = new Date();
      const from = shortDateWithYear(period.from, now);
      return period.from === period.to ? from : `${from} – ${shortDateWithYear(period.to, now)}`;
    }
    case 'all':
      return t('allTimeTitle');
  }
}

/**
 * The dates a period actually covers, when they are not the obvious ones.
 *
 * A "money month" runs from the user's salary day, so with a start day of 25
 * the period called "Jun 2026" is 25 June to 24 July. Every row inside it is
 * dated JULY, under a heading that says June — which reads as a bug even
 * though it is exactly what was asked for. A user looked at that screen and
 * concluded their July payments had gone missing.
 *
 * Returns '' for calendar months and for the modes that already state their
 * own dates, so nothing is repeated back at the user.
 */
export function periodRange(p: PeriodLike): string {
  const period = toPeriod(p);
  if (period.mode !== 'month' || getMonthStartDay() === 1) return '';
  return `${shortDate(monthStartISO(period.key))} – ${shortDate(monthEndISO(period.key))}`;
}

/**
 * The comparison window for "vs previous" insights: previous month, previous
 * year, or the equal-length range immediately before. 'all' has no previous.
 */
export function previousPeriod(p: PeriodLike): Period | null {
  const period = toPeriod(p);
  switch (period.mode) {
    case 'month': {
      const [y, m] = period.key.split('-').map(Number);
      const d = new Date(y, m - 2, 1);
      return { mode: 'month', key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` };
    }
    case 'year':
      return { mode: 'year', year: period.year - 1 };
    case 'range': {
      const from = new Date(`${period.from}T12:00:00`);
      const to = new Date(`${period.to}T12:00:00`);
      const days = Math.round((to.getTime() - from.getTime()) / 86400000) + 1;
      const prevTo = new Date(from);
      prevTo.setDate(prevTo.getDate() - 1);
      const prevFrom = new Date(prevTo);
      prevFrom.setDate(prevFrom.getDate() - days + 1);
      return { mode: 'range', from: toISODate(prevFrom), to: toISODate(prevTo) };
    }
    case 'all':
      return null;
  }
}

/** Inclusive day count between two ISO dates, noon-anchored so DST cannot shift it. */
function spanDays(fromISO: string, toISO: string): number {
  return (
    Math.round(
      (new Date(`${toISO}T12:00:00`).getTime() - new Date(`${fromISO}T12:00:00`).getTime()) /
        86400000,
    ) + 1
  );
}

/**
 * The first and last date a reporting year covers.
 *
 * Reduces to 1 January – 31 December on a calendar month start, and follows
 * the salary boundary otherwise — 25 Jan 2026 to 24 Jan 2027 at a start day
 * of 25 — which is the window `inPeriod` above now tests against. Deriving
 * the length from these two dates rather than from a 365/366 leap rule also
 * fixes a quieter bug: `elapsedDays` used to return a hardcoded 365 for every
 * past year, so 2024 was 365 days long as a denominator and 366 days long as
 * a total, and every 2024 per-day average read 0.27% high.
 */
function yearBounds(year: number): { from: string; to: string } {
  return { from: monthStartISO(`${year}-01`), to: monthEndISO(`${year}-12`) };
}

// Store snapshots are immutable. Only remember the order, which is independent
// of the selected period and salary day. A sorted prefix alone proves nothing.
type DateOrder = { newestFirst: boolean; orderedMonths: boolean };
const orderCache = new WeakMap<readonly Transaction[], DateOrder>();
function dateOrder(transactions: readonly Transaction[]): DateOrder {
  const cached = orderCache.get(transactions);
  if (cached) return cached;
  let newestFirst = true;
  let orderedMonths = true;
  let previous: string | undefined;
  const shape = /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/;
  for (let i = 0; i < transactions.length; i++) {
    const date = transactions[i].date;
    if (date === previous) continue;
    if (previous !== undefined && date > previous) { newestFirst = false; break; }
    // A malformed month or a salary boundary that rolls January 1000 into
    // the three-digit year 999 breaks lexical month order. Fall back to a scan.
    if (date < '1001-' || !shape.test(date)) orderedMonths = false;
    previous = date;
  }
  const order = { newestFirst, orderedMonths };
  orderCache.set(transactions, order);
  return order;
}

/**
 * Half-open scan limits for a reporting period. Callers still check inPeriod
 * on the rows they visit, including the entire array for unsorted snapshots.
 * Reporting includes future dates in the period, so don't use periodEndISO's
 * point-in-time clamp to today.
 */
export function periodScanWindow(transactions: readonly Transaction[], p: PeriodLike) {
  const { newestFirst, orderedMonths } = dateOrder(transactions);
  const period = toPeriod(p);
  if (!newestFirst || !orderedMonths || period.mode === 'all') return { start: 0, end: transactions.length, newestFirst };
  // Compare the same keys as inPeriod. An older manual edit can contain
  // 2026-02-31, which still belongs to February with a calendar-month start.
  const { from, to } = period.mode === 'month' ? { from: period.key, to: period.key }
    : period.mode === 'year' ? { from: String(period.year), to: String(period.year) } : period;
  // Find the first row on or before the final date, then the first strictly
  // before the initial date. Equal dates at either boundary stay together.
  const firstBefore = (date: string, inclusive: boolean) => {
    let low = 0;
    let high = transactions.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      const iso = transactions[mid].date;
      const current = period.mode === 'range' ? iso
        : period.mode === 'month' ? monthKey(iso) : monthKey(iso).slice(0, 4);
      if (current < date || (inclusive && current === date)) high = mid;
      else low = mid + 1;
    }
    return low;
  };
  return { start: firstBefore(to, true), end: firstBefore(from, false), newestFirst };
}

/**
 * How long the period is in total, elapsed or not — the denominator for "how
 * far through it are we".
 *
 * Not `daysInMonth`: a money month that starts on the 25th spans two calendar
 * months, so its length is the gap between its own start and end, which is
 * what `monthStartISO`/`monthEndISO` already encode.
 */
export function daysInPeriod(p: PeriodLike, today: Date, transactions: Transaction[] = []): number {
  const period = toPeriod(p);
  switch (period.mode) {
    case 'month':
      return (
        Math.round(
          (new Date(`${monthEndISO(period.key)}T12:00:00`).getTime() -
            new Date(`${monthStartISO(period.key)}T12:00:00`).getTime()) /
            86400000,
        ) + 1
      );
    case 'year': {
      const { from, to } = yearBounds(period.year);
      return spanDays(from, to);
    }
    case 'range':
      return (
        Math.round(
          (new Date(`${period.to}T12:00:00`).getTime() -
            new Date(`${period.from}T12:00:00`).getTime()) /
            86400000,
        ) + 1
      );
    default:
      // 'all' has no fixed length; its elapsed span is its length — and that
      // span is measured from the earliest transaction, so the ledger is not
      // optional here. This used to pass a hardcoded `[]`, which made the
      // earliest entry today and the answer 1, every time: any caller
      // dividing elapsed days by it would have reported a period more than
      // 100% complete. Both call sites happen to be gated on isCurrentMonth
      // today, so nothing shipped wrong — but the guard was somewhere else,
      // and the next caller would not have known to add it.
      return Math.max(1, elapsedDays(period, today, transactions));
  }
}

/**
 * Days the period has actually covered so far — the denominator for daily
 * averages. Future days never count; 'all' measures from the earliest entry.
 */
export function elapsedDays(p: PeriodLike, today: Date, transactions: Transaction[]): number {
  const period = toPeriod(p);
  const todayISO = toISODate(today);
  switch (period.mode) {
    case 'month': {
      const nowKey = monthKey(today);
      if (period.key > nowKey) return 0;
      const endISO = period.key === nowKey ? todayISO : monthEndISO(period.key);
      return (
        Math.round(
          (new Date(`${endISO}T12:00:00`).getTime() -
            new Date(`${monthStartISO(period.key)}T12:00:00`).getTime()) /
            86400000,
        ) + 1
      );
    }
    case 'year': {
      // Clamped to today the same way `range` is, rather than branched on
      // `today.getFullYear()`: at a start day of 25 the calendar year and the
      // reporting year are not the same year for 24 days of January, and the
      // old branch answered "the whole of last year" on 3 January while
      // `inPeriod` was still filing that day's rows under the previous one.
      const { from, to } = yearBounds(period.year);
      const endISO = to < todayISO ? to : todayISO;
      return endISO < from ? 0 : spanDays(from, endISO);
    }
    case 'range': {
      const endISO = period.to < todayISO ? period.to : todayISO;
      if (endISO < period.from) return 0;
      return (
        Math.round(
          (new Date(`${endISO}T12:00:00`).getTime() - new Date(`${period.from}T12:00:00`).getTime()) /
            86400000,
        ) + 1
      );
    }
    case 'all': {
      let earliest = todayISO;
      for (const t of transactions) {
        if (t.date < earliest) earliest = t.date;
      }
      return (
        Math.round(
          (new Date(`${todayISO}T12:00:00`).getTime() -
            new Date(`${earliest}T12:00:00`).getTime()) /
            86400000,
        ) + 1
      );
    }
  }
}

/**
 * Days still to go in a live money month, counting today: on 5 October of a
 * month that ends on the 31st, 27 (the 5th to the 31st). Home's budget pace
 * counts the same way (`summarizeHomeToday`), so its "27 days left" and its
 * per-day figure agree with the limit sheet's "27 days still to go" on the same
 * day. 0 for a month that is not the current one: a past month has no days
 * left, and the sheet must not count down inside it.
 */
export function daysLeftInPeriod(p: PeriodLike, today: Date, transactions: Transaction[] = []): number {
  const period = toPeriod(p);
  if (period.mode !== 'month' || !isCurrentMonth(period, today)) return 0;
  return Math.max(1, daysInPeriod(period, today, transactions) - elapsedDays(period, today, transactions) + 1);
}

/** First date the period covers. The mirror of `periodEndISO`. */
export function periodStartISO(p: PeriodLike, transactions: Transaction[] = []): string {
  const period = toPeriod(p);
  switch (period.mode) {
    case 'month':
      return monthStartISO(period.key);
    case 'year':
      return yearBounds(period.year).from;
    case 'range':
      return period.from;
    case 'all': {
      let earliest = '';
      for (const t of transactions) {
        if (!earliest || t.date < earliest) earliest = t.date;
      }
      return earliest;
    }
  }
}

/**
 * The previous period, cut to the same number of days the current one has
 * actually covered — the only comparison that means anything mid-period.
 *
 * `previousPeriod` alone answers "the whole of last month", and comparing that
 * against a month that is sixteen days old is not a comparison, it is a
 * subtraction of two different-sized things. `categoryMovers` did exactly that
 * and the effect was not subtle: a ledger spending an identical AED 100 every
 * single day of both months reported groceries DOWN AED 1,500 on day sixteen.
 * Every category, every day, until the last day of the month, when the bias
 * silently vanished. The screen was telling people they were improving because
 * the month was young.
 *
 * On a period that has already finished, elapsed equals length and this
 * returns the whole previous period, which is then the right answer.
 *
 * Returns null when there is nothing honest to compare against: 'all time' has
 * no previous, and a period that has covered no days yet has no length to
 * match.
 */
export function comparablePreviousPeriod(
  p: PeriodLike,
  today: Date,
  transactions: Transaction[] = [],
): Period | null {
  const period = toPeriod(p);
  const previous = previousPeriod(period);
  if (!previous) return null;

  const elapsed = elapsedDays(period, today, transactions);
  if (elapsed <= 0) return null;
  if (elapsed >= daysInPeriod(period, today, transactions)) return previous;

  const from = periodStartISO(previous, transactions);
  if (!from) return null;
  const to = new Date(`${from}T12:00:00`);
  to.setDate(to.getDate() + elapsed - 1);
  const toISO = toISODate(to);
  // Never past the previous period's own end: a 31-day month compared against
  // a 28-day February would otherwise reach into March.
  const end = periodEndISO(previous, today);
  return { mode: 'range', from, to: toISO < end ? toISO : end };
}

/** Last covered ISO date of the period (for point-in-time balances). */
export function periodEndISO(p: PeriodLike, today: Date): string {
  const period = toPeriod(p);
  const todayISO = toISODate(today);
  switch (period.mode) {
    case 'month': {
      if (period.key >= monthKey(today)) return todayISO;
      return monthEndISO(period.key);
    }
    case 'year': {
      // Salary years can include January of the following calendar year.
      const end = yearBounds(period.year).to;
      return end < todayISO ? end : todayISO;
    }
    case 'range':
      return period.to < todayISO ? period.to : todayISO;
    case 'all':
      return todayISO;
  }
}
