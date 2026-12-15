import { isFixedCommitment } from '@/lib/categories';
import { ledgerTypicalMinor, monthEndISO, monthKey, monthStartISO, shiftMonthKey } from '@/lib/format';
import { countsInTotals, internalTransferIdsForState, isSpending } from '@/lib/ledger';
import { merchantLogoScope, narrowLogoScope, type MerchantLogoLookup } from '@/lib/merchant-logo-scope';
import {
  comparablePreviousPeriod,
  inPeriod,
  periodLabel,
  periodScanWindow,
  toPeriod,
  type PeriodLike,
} from '@/lib/period';
import { allocationsOf, amountInCategory } from '@/lib/splits';
import type { AppState, CategoryId, Transaction } from '@/lib/types';

// Keep one pass in ledger order for stable ties and split allocations.
// The gap between a partial previous period and today is still filtered by
// the caller. An unsorted ledger gets full bounds from periodScanWindow.
function comparisonWindow(transactions: readonly Transaction[], periods: readonly PeriodLike[]) {
  let start = transactions.length;
  let end = 0;
  for (const period of periods) {
    const window = periodScanWindow(transactions, period);
    start = Math.min(start, window.start);
    end = Math.max(end, window.end);
  }
  return { start, end };
}

export interface MerchantStat {
  title: string;
  category: CategoryId;
  totalFils: number;
  count: number;
  /** 'search' only when every row counted here is a purchase from a merchant (external transfers count as spending). */
  logoScope: MerchantLogoLookup;
}

/** Top merchants by spend within a month. */
export function topMerchants(
  transactions: Transaction[],
  period: PeriodLike,
  limit = 5,
  live?: Set<string>,
  internal?: Set<string>,
): MerchantStat[] {
  const map = new Map<string, MerchantStat>();
  const { start, end } = periodScanWindow(transactions, period);
  for (let i = start; i < end; i++) {
    const t = transactions[i];
    if (!isSpending(t, live, internal) || !inPeriod(t.date, period)) continue;
    const k = t.title.trim().toLowerCase();
    const cur = map.get(k);
    if (cur) {
      cur.totalFils += t.amountFils;
      cur.count += 1;
      cur.logoScope = narrowLogoScope(cur.logoScope, t);
    } else {
      map.set(k, { title: t.title, category: t.category, totalFils: t.amountFils, count: 1, logoScope: merchantLogoScope(t) });
    }
  }
  return [...map.values()].sort((a, b) => b.totalFils - a.totalFils).slice(0, limit);
}

export interface CategoryMover {
  category: CategoryId;
  currentFils: number;
  previousFils: number;
  deltaFils: number;
}

/** Categories with the biggest spend change vs the previous month. */
export function categoryMovers(
  transactions: Transaction[],
  periodLike: PeriodLike,
  limit = 4,
  live?: Set<string>,
  internal?: Set<string>,
  today: Date = new Date(),
): CategoryMover[] {
  const period = toPeriod(periodLike);
  // Cut to the same elapsed length, NOT the whole previous period. Comparing
  // sixteen days of this month against thirty-one of last is a subtraction of
  // two different-sized things, and it reads as improvement every time: a
  // ledger spending an identical amount every day of both months reported
  // every category DOWN, all month, until the final day.
  const prevPeriod = comparablePreviousPeriod(period, today, transactions);
  if (!prevPeriod) return []; // 'all time' has nothing to compare against
  const cur = new Map<CategoryId, number>();
  const prev = new Map<CategoryId, number>();
  const { start, end } = comparisonWindow(transactions, [period, prevPeriod]);
  for (let i = start; i < end; i++) {
    const t = transactions[i];
    // Split rows contribute to several categories at once, so movers are
    // computed over allocations rather than the row's headline category.
    const target = inPeriod(t.date, period) ? cur : inPeriod(t.date, prevPeriod) ? prev : null;
    if (!target || !isSpending(t, live, internal)) continue;
    for (const a of allocationsOf(t)) {
      target.set(a.category, (target.get(a.category) ?? 0) + a.amountFils);
    }
  }
  const cats = new Set<CategoryId>([...cur.keys(), ...prev.keys()]);
  const movers: CategoryMover[] = [];
  // Ignore moves under about AED 50 in the ledger's currency (5,000 fils,
  // ¥5,000, KWD 5.000): noise, not a finding.
  const noiseFloor = ledgerTypicalMinor(50);
  for (const category of cats) {
    const currentFils = cur.get(category) ?? 0;
    const previousFils = prev.get(category) ?? 0;
    const deltaFils = currentFils - previousFils;
    if (Math.abs(deltaFils) < noiseFloor) continue;
    movers.push({ category, currentFils, previousFils, deltaFils });
  }
  movers.sort((a, b) => Math.abs(b.deltaFils) - Math.abs(a.deltaFils));
  return movers.slice(0, limit);
}

/**
 * Everyday spending in this period against the same elapsed stretch of the
 * previous one: the headline for the Compare view. Uses the same comparable
 * window as `categoryMovers`. Fixed commitments (rent, business) are left out,
 * as `dayOfWeekSpend` and the insights already do: a rent payment is the same
 * every month, and a month when it lands a day later would otherwise read as
 * a large swing in habit. Null when the period has nothing to compare against.
 */
export interface ComparableSpend {
  currentFils: number;
  previousFils: number;
  deltaFils: number;
}

export function comparableSpend(
  transactions: Transaction[],
  periodLike: PeriodLike,
  live?: Set<string>,
  internal?: Set<string>,
  today: Date = new Date(),
): ComparableSpend | null {
  const period = toPeriod(periodLike);
  const prevPeriod = comparablePreviousPeriod(period, today, transactions);
  if (!prevPeriod) return null;
  let currentFils = 0;
  let previousFils = 0;
  const { start, end } = comparisonWindow(transactions, [period, prevPeriod]);
  for (let i = start; i < end; i++) {
    const t = transactions[i];
    const current = inPeriod(t.date, period);
    if (!current && !inPeriod(t.date, prevPeriod)) continue;
    if (!isSpending(t, live, internal)) continue;
    let everyday = 0;
    for (const a of allocationsOf(t)) if (!isFixedCommitment(a.category)) everyday += a.amountFils;
    if (current) currentFils += everyday; else previousFils += everyday;
  }
  return { currentFils, previousFils, deltaFils: currentFils - previousFils };
}

/**
 * One money month, day by day, for the Spending calendar. Every date of the
 * month is present (zero included) so the grid never skips a day. Like the
 * weekday chart, fixed commitments are left out: a rent payment on the 1st is
 * a calendar fact, not a habit, and would otherwise flatten every other day.
 */
export interface DailySpend {
  dateISO: string;
  /** Everyday spending, fixed commitments left out. Drives the shading. */
  fils: number;
  /** Rent and other fixed commitments that day, so a rent-only day is not "nothing spent". */
  fixedFils: number;
}

export function dailySpendForMonth(
  transactions: Transaction[],
  key: string,
  live?: Set<string>,
  internal?: Set<string>,
  /** The same row filter the activity list below the calendar applies. */
  include: (transaction: Transaction) => boolean = () => true,
): DailySpend[] {
  const startISO = monthStartISO(key);
  const endISO = monthEndISO(key);
  const days: DailySpend[] = [];
  const index = new Map<string, number>();
  const [sy, sm, sd] = startISO.split('-').map(Number);
  for (let offset = 0; offset < 32; offset += 1) {
    const day = new Date(Date.UTC(sy!, sm! - 1, sd! + offset));
    const iso = day.toISOString().slice(0, 10);
    if (iso > endISO) break;
    index.set(iso, days.length);
    days.push({ dateISO: iso, fils: 0, fixedFils: 0 });
  }
  const { start, end } = periodScanWindow(transactions, { mode: 'range', from: startISO, to: endISO });
  for (let i = start; i < end; i++) {
    const t = transactions[i];
    if (t.date < startISO || t.date > endISO) continue;
    if (!isSpending(t, live, internal) || !include(t)) continue;
    const at = index.get(t.date);
    if (at === undefined) continue;
    for (const a of allocationsOf(t)) {
      if (isFixedCommitment(a.category)) days[at]!.fixedFils += a.amountFils;
      else days[at]!.fils += a.amountFils;
    }
  }
  return days;
}

/**
 * Day-to-day spend per weekday (0 = Sunday … 6 = Saturday) within a period.
 *
 * Fixed commitments are excluded, the same way `buildInsights` excludes them
 * from "top category" and "largest purchase". A weekday chart is a claim about
 * habit, and one AED 5,500 rent charge is forty times a grocery run: leave it
 * in and six of the seven bars collapse to stubs while the seventh reports the
 * day of the month the landlord's standing order happens to fall on. That is
 * not a pattern, it is a calendar coincidence — the reading changes completely
 * if the rent is taken a day later. Measured on the July 2026 demo: Wednesday
 * read 7,821 against a next-highest 1,682, 4.7x, purely because 1 July 2026
 * was a Wednesday.
 */
export function dayOfWeekSpend(
  transactions: Transaction[],
  period: PeriodLike,
  live?: Set<string>,
  internal?: Set<string>,
): number[] {
  const buckets = new Array(7).fill(0);
  const { start, end } = periodScanWindow(transactions, period);
  for (let i = start; i < end; i++) {
    const t = transactions[i];
    if (!isSpending(t, live, internal) || !inPeriod(t.date, period)) continue;
    if (isFixedCommitment(t.category)) continue;
    const day = new Date(`${t.date}T12:00:00`).getDay();
    buckets[day] += t.amountFils;
  }
  return buckets;
}

/**
 * Net worth at the end of each of the last `months` months (oldest first).
 *
 * Two things this must agree with the rest of the app about, and did not:
 *
 * Archived accounts are excluded, as they are in `netWorthFils`. Including
 * their opening balance here while the headline figure excluded it meant
 * hiding a dead card moved the "since February" line by that card's whole
 * balance — the user hid an account and was told they had lost the money.
 *
 * Transfers do not move net worth. Paying AED 3,000 off a card is stored as
 * an income-side transfer on the card account, so counting it raised the
 * series by 3,000 out of nothing every time a card payment was imported.
 * Money moving between your own accounts is not money arriving.
 */
export function netWorthSeries(state: AppState, months = 6): { key: string; fils: number }[] {
  const nowKey = monthKey(new Date());
  const live = new Set(state.accounts.filter((a) => !a.archived).map((a) => a.id));
  const opening = state.accounts.reduce((s, a) => (a.archived ? s : s + a.openingFils), 0);
  const keys: string[] = [];
  for (let i = months - 1; i >= 0; i--) keys.push(shiftMonthKey(nowKey, -i));

  // Only the LEAVING side of a move between your own accounts reads as a
  // transfer; the arriving side is worded exactly like being paid and carries
  // no flag. Excluding one and counting the other made net worth rise every
  // time the user shifted their own money.
  //
  // Paired over ALL accounts, not `live`: the leaving leg is very often on the
  // account being retired, and pairing over the live set alone meant hiding
  // that account restored the arrival to the series as fresh money. Whether an
  // account is shown is a separate question, asked below on `live`.
  const internal = internalTransferIdsForState(state);

  return keys.map((key) => {
    let fils = opening;
    for (const t of state.transactions) {
      if (!countsInTotals(t, live, internal)) continue;
      if (monthKey(t.date) > key) continue;
      fils += t.type === 'income' ? t.amountFils : -t.amountFils;
    }
    return { key, fils };
  });
}

/**
 * Per-month expense totals for one category, `months` months ending at
 * `endKey` (oldest first).
 *
 * `endKey` defaults to the calendar month, but the caller normally passes the
 * month being reported on. The window used to be hard-anchored to today, so on
 * a screen reporting July the strip ran to August and the sentence under it
 * named a month the rest of the screen was not talking about.
 *
 * This one also spelled the spending rule out by hand, and in the positive form —
 * an expense that is not flagged — which is the mirror of the shape the
 * contract scan for hand-rolled definitions was looking for, so it never saw
 * it. It therefore skipped only the flagged side of a transfer: a hidden card
 * kept contributing to the trend line under
 * a category whose monthly total on Flow excluded it, and a legacy own-account
 * sweep (stored with a structural title and no flag) drew a spike in a month
 * where Flow showed nothing. Same two sets as everywhere else.
 */
export function categoryTrend(
  transactions: Transaction[],
  category: CategoryId,
  months = 6,
  endKey?: string,
  live?: Set<string>,
  internal?: Set<string>,
): { key: string; fils: number }[] {
  // SIGNATURE HAZARD, named because it is the kind that does not fail at
  // compile time. Before this merge one branch had (txs, cat, months, live,
  // internal) and the other had (txs, cat, months, endKey) — same arity,
  // incompatible fourth parameter. A `Set` arriving as `endKey` is compared
  // with === against a "YYYY-MM" string, so every bucket reads zero and the
  // strip renders as "no spending in this category" rather than as a bug.
  // Any JS caller (the test harness is plain JS; tsc cannot see it) that still
  // passes the old shape gets a name-the-problem throw instead.
  if (endKey != null && typeof endKey !== 'string') {
    throw new TypeError(
      'categoryTrend: the 4th argument is endKey ("YYYY-MM"); liveAccounts and internalTransferIds are 5th and 6th',
    );
  }
  const nowKey = endKey ?? monthKey(new Date());
  const keys: string[] = [];
  for (let i = months - 1; i >= 0; i--) keys.push(shiftMonthKey(nowKey, -i));
  const buckets = keys.map((key) => ({ key, fils: 0 }));
  if (buckets.length === 0) return buckets;
  const byMonth = new Map(buckets.map((bucket) => [bucket.key, bucket]));
  // Input can be shuffled. One complete pass preserves each month's source
  // accumulation order without revisiting years of history for every bucket.
  for (const t of transactions) {
    const bucket = byMonth.get(monthKey(t.date));
    if (bucket && isSpending(t, live, internal)) bucket.fils += amountInCategory(t, category);
  }
  return buckets;
}

/**
 * Spending in the first `days` days of each money month in `keys`.
 *
 * A running month compared with whole earlier months always looks low: on the
 * 8th, "↓83% vs Sep" set eight days against thirty. This counts the same days
 * of every month — days 1..N from each money month's own first day (salary-day
 * aware), clamped to that month's length — as Compare's headline does. With
 * `category`, only that category's share of each row (splits included).
 */
export function spendingThroughDay(
  transactions: readonly Transaction[],
  keys: readonly string[],
  days: number,
  live?: Set<string>,
  internal?: Set<string>,
  category?: CategoryId,
): Map<string, number> {
  const totals = new Map<string, number>(keys.map((key) => [key, 0]));
  if (!(days >= 1)) return totals;
  const cutoff = new Map<string, string>();
  for (const key of keys) {
    const start = new Date(`${monthStartISO(key)}T12:00:00Z`);
    start.setUTCDate(start.getUTCDate() + Math.floor(days) - 1);
    const through = start.toISOString().slice(0, 10);
    const end = monthEndISO(key);
    cutoff.set(key, through < end ? through : end);
  }
  const { start, end } = comparisonWindow(transactions, keys);
  for (let i = start; i < end; i++) {
    const t = transactions[i];
    const key = monthKey(t.date);
    const last = cutoff.get(key);
    if (last === undefined || t.date > last) continue;
    if (!isSpending(t, live, internal)) continue;
    totals.set(key, totals.get(key)! + (category ? amountInCategory(t, category) : t.amountFils));
  }
  return totals;
}

/** A change in percent, rounded, or null when there is nothing to compare with. */
export function percentChange(currentFils: number, previousFils: number): number | null {
  if (!(previousFils > 0)) return null;
  return Math.round((currentFils - previousFils) / previousFils * 100);
}

interface MonthComparison {
  /** The month compared with, or null when the selected one is the first. */
  previousKey: string | null;
  /** The selected month against `previousKey`, in percent. */
  previousDeltaPercent: number | null;
  /** The average the selected month is set against. */
  averageFils: number;
  averageDeltaPercent: number | null;
  /** True when both are like-for-like: the same first days of each month. */
  sameDays: boolean;
}

/**
 * One category's month against the one before and against the average.
 *
 * `series` is the six-month strip; `sameDays`, when the selected month is
 * still running, is `spendingThroughDay` for the same keys. Then the earlier
 * months are cut to the same days and the average is theirs alone (the
 * running month is what is being judged, not part of the yardstick). Without
 * it the months are whole, as before.
 */
export function monthComparison(
  series: readonly { key: string; fils: number }[],
  selectedKey: string,
  currentFils: number,
  sameDays?: ReadonlyMap<string, number> | null,
): MonthComparison {
  const index = series.findIndex((month) => month.key === selectedKey);
  const value = (month: { key: string; fils: number }) => sameDays ? sameDays.get(month.key) ?? 0 : month.fils;
  const previous = index > 0 ? series[index - 1]! : null;
  const yardstick = sameDays ? (index > 0 ? series.slice(0, index) : []) : series;
  const averageFils = yardstick.length > 0
    ? Math.round(yardstick.reduce((total, month) => total + value(month), 0) / yardstick.length) : 0;
  return {
    previousKey: previous?.key ?? null,
    previousDeltaPercent: previous ? percentChange(currentFils, value(previous)) : null,
    averageFils,
    averageDeltaPercent: index >= 0 ? percentChange(currentFils, averageFils) : null,
    sameDays: !!sameDays,
  };
}

interface TrendShape {
  averageFils: number;
  latestFils: number;
  minFils: number;
  maxFils: number;
  /** The series never really moved, so "average" and "latest" say one thing. */
  flat: boolean;
  /** Latest against the average, as a fraction: 0.18 is 18% above. */
  latestVsAverage: number;
  latestIsHighest: boolean;
  latestIsLowest: boolean;
}

/**
 * What a six-month series actually says, so the sentence under it can branch.
 *
 * Rent is the same AED 5,500 every month, and the caption read "AED 5,500 a
 * month on average, AED 5,500 in the latest" — a template with no branch,
 * printing one number twice and calling it an observation. A flat series is a
 * finding ("it has not moved in six months"); it just is not the same finding
 * as a rising one, and the copy has to know which one it is holding.
 *
 * Kept because /stats ships: src/app/stats.tsx is its only consumer, and
 * dropping the screen would make this dead code.
 */
export function trendShape(points: { fils: number }[]): TrendShape {
  if (points.length === 0) {
    return {
      averageFils: 0,
      latestFils: 0,
      minFils: 0,
      maxFils: 0,
      flat: true,
      latestVsAverage: 0,
      latestIsHighest: true,
      latestIsLowest: true,
    };
  }
  const values = points.map((p) => p.fils);
  const minFils = Math.min(...values);
  const maxFils = Math.max(...values);
  const latestFils = values[values.length - 1];
  const averageFils = Math.round(values.reduce((s, v) => s + v, 0) / values.length);
  // Flat within about a dirham in the ledger currency, or within 1% of the
  // biggest month — a standing order that drifts by a few fils has still not
  // moved.
  const flat = maxFils - minFils <= Math.max(ledgerTypicalMinor(1), maxFils * 0.01);
  return {
    averageFils,
    latestFils,
    minFils,
    maxFils,
    flat,
    latestVsAverage: averageFils > 0 ? (latestFils - averageFils) / averageFils : 0,
    latestIsHighest: latestFils === maxFils,
    latestIsLowest: latestFils === minFils,
  };
}

export interface PeriodComparison {
  /** Spending in the period so far. */
  currentFils: number;
  /** Spending in the previous period, over the SAME number of elapsed days. */
  previousFils: number;
  /** current − previous. Positive means more is going out than last time. */
  deltaFils: number;
  /** null when previous is zero — a ratio against nothing is not a ratio. */
  ratio: number | null;
  /** What the previous period is called, for the sentence under the figure. */
  previousLabel: string;
  /** True while the current period is still running, so the comparison is partial. */
  partial: boolean;
}

/**
 * This period's spending against the same stretch of the one before it.
 *
 * Returns null rather than a zero when there is nothing to compare against,
 * which is the case that matters most: a ledger with one month of history has
 * no previous month, and answering "+100%" against zero would be the app's
 * loudest claim built on its thinnest evidence. Every caller must render
 * nothing at all in that case — not a dash, not a 0%.
 */
export function periodComparison(
  transactions: Transaction[],
  periodLike: PeriodLike,
  live?: Set<string>,
  internal?: Set<string>,
  today: Date = new Date(),
): PeriodComparison | null {
  const period = toPeriod(periodLike);
  const previous = comparablePreviousPeriod(period, today, transactions);
  if (!previous) return null;

  let currentFils = 0;
  let previousFils = 0;
  let previousRows = 0;
  const { start, end } = comparisonWindow(transactions, [period, previous]);
  for (let i = start; i < end; i++) {
    const t = transactions[i];
    if (!isSpending(t, live, internal)) continue;
    if (inPeriod(t.date, period)) currentFils += t.amountFils;
    else if (inPeriod(t.date, previous)) {
      previousFils += t.amountFils;
      previousRows += 1;
    }
  }

  // No rows at all in the comparison window means the ledger did not exist
  // yet, which is different from a month where nothing was spent. Both would
  // read as previousFils === 0; only the first one makes the comparison a lie.
  if (previousRows === 0) return null;

  return {
    currentFils,
    previousFils,
    deltaFils: currentFils - previousFils,
    ratio: previousFils > 0 ? (currentFils - previousFils) / previousFils : null,
    previousLabel: periodLabel(previous.mode === 'range' ? previousPeriodOf(period) : previous),
    partial: previous.mode === 'range',
  };
}

/**
 * The name to print for the comparison window.
 *
 * `comparablePreviousPeriod` returns a RANGE mid-month — 25 Jun to 10 Jul —
 * and "25 Jun – 10 Jul" is a true label that nobody reads as "last month".
 * So the label comes from the whole previous period and the `partial` flag
 * carries the caveat, which lets the screen say "vs Jul, same 16 days" instead
 * of a date range the reader has to decode.
 */
function previousPeriodOf(period: ReturnType<typeof toPeriod>) {
  const [y, m] = period.mode === 'month' ? period.key.split('-').map(Number) : [0, 0];
  if (period.mode === 'month') {
    const d = new Date(y, m - 2, 1);
    return {
      mode: 'month' as const,
      key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
    };
  }
  if (period.mode === 'year') return { mode: 'year' as const, year: period.year - 1 };
  return period;
}
