import { categoryLabel } from '@/lib/categories';
import { monthEndISO, monthKey, monthLabel, monthStartISO, shiftMonthKey, toISODate, displayTransactionTime } from '@/lib/format';
import { accountDisplayName, internalTransferIdsForState, isIncome, isSpending, liveAccountIds } from '@/lib/ledger';
import { merchantLogoScope, narrowLogoScope, type MerchantLogoLookup } from '@/lib/merchant-logo-scope';
import { merchantSpendingKey } from '@/lib/merchant-spending';
import { inPeriod, periodScanWindow, previousPeriod, type Period } from '@/lib/period';
import { allocationsOf, dominantCategory } from '@/lib/splits';
import type { Account, AppState, CategoryId, Transaction } from '@/lib/types';

export type RecapKind = 'month' | 'year';
type RecapTimeBucket = 'morning' | 'afternoon' | 'evening' | 'night';
export const RECAP_TIME_BUCKETS: readonly RecapTimeBucket[] = ['morning', 'afternoon', 'evening', 'night'];

export type RecapDescriptor =
  | { id: string; kind: 'month'; key: string; period: Period; label: string }
  | { id: string; kind: 'year'; year: number; period: Period; label: string; through?: string };

interface RecapMerchant {
  key: string;
  title: string;
  category: CategoryId;
  spendFils: number;
  count: number;
  /** 'search' only when every row counted here is a purchase from a merchant. */
  logoScope: MerchantLogoLookup;
}

interface RecapCategory {
  category: CategoryId;
  label: string;
  spendFils: number;
  percent: number;
}

interface RecapAccount {
  account: Account;
  label: string;
  spendFils: number;
  count: number;
}

export interface RecapSnapshot {
  descriptor: RecapDescriptor;
  from: string;
  to: string;
  totalSpendFils: number;
  totalIncomeFils: number;
  netFils: number;
  spendingCount: number;
  spendingDays: number;
  incomeCount: number;
  merchantCount: number;
  averagePurchaseFils: number;
  noSpendDays: number;
  topMerchants: RecapMerchant[];
  returnMerchant: (RecapMerchant & { days: number; months: string[] }) | null;
  topCategories: RecapCategory[];
  categoryShift: {
    label: string;
    category: CategoryId;
    deltaFils: number;
    previousFils: number;
    currentFils: number;
  } | null;
  mostUsedAccount: RecapAccount | null;
  largestPurchase: { title: string; category: CategoryId; amountFils: number; date: string; logoScope: MerchantLogoLookup } | null;
  /** Spending payment counts in local weekday order, Sunday to Saturday. */
  weekdayCounts: number[];
  busiestWeekday: { day: number; spendFils: number; count: number } | null;
  favoriteTime: { bucket: RecapTimeBucket; count: number } | null;
  /**
   * Spending payments per time of day. Only rows with a known clock time are
   * counted (`timedCount`); a payment without one is never placed in a bucket.
   */
  timeOfDay: Record<RecapTimeBucket, number>;
  timedCount: number;
  previousSpendFils: number | null;
  spendChangeFils: number | null;
  spendChangePercent: number | null;
  monthlySeries: { key: string; label: string; spendFils: number; incomeFils: number; complete: boolean }[];
}

export function recapDescriptor(kind: RecapKind, value: string | number, now = new Date()): RecapDescriptor {
  if (kind === 'year') {
    const year = typeof value === 'number' ? value : Number(value);
    // The last reporting day can still receive payments. Only the next day
    // unlocks the finished story, with an independent viewed flag.
    const today = toISODate(now);
    if (today <= monthEndISO(`${year}-12`)) {
      return {
        id: `year:${year}:preview`, kind, year, label: String(year), through: today,
        period: { mode: 'range', from: monthStartISO(`${year}-01`), to: today },
      };
    }
    return { id: `year:${year}`, kind, year, period: { mode: 'year', year }, label: String(year) };
  }
  const key = String(value);
  return { id: `month:${key}`, kind, key, period: { mode: 'month', key }, label: monthLabel(key) };
}

export function primaryRecapDescriptor(now = new Date()): RecapDescriptor {
  return recapCandidates(now)[0]!;
}

/** Only years have previews. A monthly link must wait for the reporting boundary. */
export function isRecapPending(descriptor: RecapDescriptor, today: Date): boolean {
  const current = monthKey(today);
  return descriptor.kind === 'month' ? descriptor.key >= current : descriptor.year > Number(current.slice(0, 4));
}

/**
 * Preview from 1 December through the end of the reporting year. For a
 * salary-day start, December can run into January. The first reporting
 * month then offers the finished year. Keep the last closed month available.
 */
export function recapCandidates(
  now = new Date(), selectedYear: number | null = null, selectedMonth: string | null = null,
): RecapDescriptor[] {
  const current = monthKey(now);
  const month = Number(current.slice(5, 7));
  const year = Number(current.slice(0, 4));
  const closedMonth = selectedMonth && selectedMonth < current ? selectedMonth : shiftMonthKey(current, -1);
  const monthly = recapDescriptor('month', closedMonth, now);
  if (selectedYear !== null) return [recapDescriptor('year', selectedYear, now), monthly];
  if (now.getMonth() === 11 || month === 12) return [recapDescriptor('year', year, now), monthly];
  if (month === 1) return [recapDescriptor('year', year - 1, now), monthly];
  return [monthly];
}

/** Reuse Home's ledger filters and stop at the first qualifying row, in any order. */
export function hasRecapActivity(
  transactions: readonly Transaction[], descriptor: RecapDescriptor, live?: Set<string>, internal?: Set<string>,
): boolean {
  const { from, to } = bounds(descriptor);
  return transactions.some((transaction) => transaction.date >= from && transaction.date <= to &&
    (isSpending(transaction, live, internal) || isIncome(transaction, live, internal)));
}

function bounds(descriptor: RecapDescriptor): { from: string; to: string } {
  if (descriptor.kind === 'month') {
    return { from: monthStartISO(descriptor.key), to: monthEndISO(descriptor.key) };
  }
  return {
    from: monthStartISO(`${descriptor.year}-01`),
    to: descriptor.through ?? monthEndISO(`${descriptor.year}-12`),
  };
}

function inclusiveDays(from: string, to: string): number {
  const a = new Date(`${from}T12:00:00`).getTime();
  const b = new Date(`${to}T12:00:00`).getTime();
  return Math.max(0, Math.round((b - a) / 86_400_000) + 1);
}

function bucketFor(transaction: Transaction): RecapTimeBucket | null {
  const time = displayTransactionTime(transaction);
  if (!time || !Number.isFinite(time.getTime())) return null;
  const hour = time.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'night';
}

type MerchantAccumulator = {
  key: string;
  title: string;
  spendFils: number;
  payments: Transaction[];
  dates: Set<string>;
  categories: Map<CategoryId, number>;
};

type AccountAccumulator = { account: Account; spendFils: number; count: number };

function top<T>(rows: Iterable<T>, score: (row: T) => number, count: number): T[] {
  return [...rows].sort((a, b) => score(b) - score(a)).slice(0, count);
}

/** A headline can name a single leader only when its score is positive and untied. */
function uniqueLeader<T>(rows: Iterable<T>, score: (row: T) => number): T | null {
  let leader: T | null = null;
  let highest = 0;
  for (const row of rows) {
    const value = score(row);
    if (value > highest) {
      highest = value;
      leader = row;
    } else if (value === highest) {
      leader = null;
    }
  }
  return leader;
}

function merchantSummary(merchant: MerchantAccumulator): RecapMerchant {
  // Only the displayed merchants need a logo decision. Keep the same
  // all-payments rule, including manual entries and edited payees.
  let logoScope: MerchantLogoLookup = 'search';
  for (const payment of merchant.payments) {
    logoScope = narrowLogoScope(logoScope, payment);
    if (logoScope === 'on-device') break;
  }
  return {
    key: merchant.key,
    title: merchant.title,
    category: top(merchant.categories.entries(), (entry) => entry[1], 1)[0]?.[0] ?? 'other',
    spendFils: merchant.spendFils,
    count: merchant.payments.length,
    logoScope,
  };
}

function categoryShift(
  current: Map<CategoryId, number>, previous: Map<CategoryId, number>, catalog: AppState['customCategories'],
): RecapSnapshot['categoryShift'] {
  // Include categories that appeared or disappeared, even outside the top five.
  const categories = new Set([...current.keys(), ...previous.keys()]);
  const category = uniqueLeader(categories, (id) => Math.abs((current.get(id) ?? 0) - (previous.get(id) ?? 0)));
  if (!category) return null;
  const currentFils = current.get(category) ?? 0;
  const previousFils = previous.get(category) ?? 0;
  return {
    label: categoryLabel(category, undefined, catalog), category,
    deltaFils: currentFils - previousFils, previousFils, currentFils,
  };
}

type RecapLedger = Parameters<typeof internalTransferIdsForState>[0] & Pick<AppState, 'customCategories'>;

/** One local projection for the whole story. Home never runs this projection. */
export function projectRecap(state: RecapLedger, descriptor: RecapDescriptor): RecapSnapshot {
  const live = liveAccountIds(state.accounts);
  const internal = internalTransferIdsForState(state);
  const accountById = new Map(state.accounts.map((account) => [account.id, account] as const));
  const { from, to } = bounds(descriptor);
  // A partial year and a whole prior year would be a misleading comparison.
  const priorPeriod = descriptor.kind === 'year' && descriptor.through ? null : previousPeriod(descriptor.period);
  const categorySpend = new Map<CategoryId, number>();
  const priorCategorySpend = new Map<CategoryId, number>();
  const merchants = new Map<string, MerchantAccumulator>();
  const accounts = new Map<string, AccountAccumulator>();
  const spendDates = new Map<string, number>();
  const weekdaySpend = Array.from({ length: 7 }, (_, day) => ({ day, spendFils: 0, count: 0 }));
  const times: Record<RecapTimeBucket, number> = {
    morning: 0,
    afternoon: 0,
    evening: 0,
    night: 0,
  };
  const monthCount = to >= from ? Number(monthKey(to).slice(5, 7)) : 0;
  const monthlySeries = descriptor.kind === 'year'
    ? Array.from({ length: monthCount }, (_, index) => {
        const key = `${descriptor.year}-${String(index + 1).padStart(2, '0')}`;
        const complete = !descriptor.through || index < monthCount - 1;
        return { key, label: monthLabel(key, true), spendFils: 0, incomeFils: 0, complete };
      })
    : [];
  const seriesByKey = new Map(monthlySeries.map((point) => [point.key, point] as const));

  let totalSpendFils = 0;
  let totalIncomeFils = 0;
  let spendingCount = 0;
  let incomeCount = 0;
  let priorSpendFils = 0;
  let priorSpendingCount = 0;
  let largest: Transaction | null = null;

  const window = periodScanWindow(state.transactions, descriptor.period);
  const priorWindow = priorPeriod && periodScanWindow(state.transactions, priorPeriod);
  const start = priorWindow ? Math.min(window.start, priorWindow.start) : window.start;
  const end = priorWindow ? Math.max(window.end, priorWindow.end) : window.end;
  for (let index = start; index < end; index++) {
    const transaction = state.transactions[index]!;
    const current = inPeriod(transaction.date, descriptor.period);
    const prior = priorPeriod ? inPeriod(transaction.date, priorPeriod) : false;
    if (!current && !prior) continue;

    if (prior && isSpending(transaction, live, internal)) {
      priorSpendFils += transaction.amountFils;
      priorSpendingCount += 1;
      for (const { category, amountFils } of allocationsOf(transaction)) {
        priorCategorySpend.set(category, (priorCategorySpend.get(category) ?? 0) + amountFils);
      }
    }
    if (!current) continue;

    if (isIncome(transaction, live, internal)) {
      totalIncomeFils += transaction.amountFils;
      incomeCount += 1;
      if (descriptor.kind === 'year') {
        const point = seriesByKey.get(monthKey(transaction.date));
        if (point) point.incomeFils += transaction.amountFils;
      }
      continue;
    }
    if (!isSpending(transaction, live, internal)) continue;

    totalSpendFils += transaction.amountFils;
    spendingCount += 1;
    if (!largest || transaction.amountFils > largest.amountFils) largest = transaction;

    let day = spendDates.get(transaction.date);
    if (day === undefined) {
      day = new Date(`${transaction.date}T12:00:00`).getDay();
      spendDates.set(transaction.date, day);
    }
    if (Number.isFinite(day)) {
      weekdaySpend[day]!.spendFils += transaction.amountFils;
      weekdaySpend[day]!.count += 1;
    }
    const bucket = bucketFor(transaction);
    if (bucket) times[bucket] += 1;

    const merchantKey = merchantSpendingKey(transaction.title);
    let merchant = merchants.get(merchantKey);
    if (merchantKey) {
      if (!merchant) {
        merchant = {
          key: merchantKey, title: transaction.title.trim(), spendFils: 0, payments: [],
          dates: new Set(), categories: new Map(),
        };
        merchants.set(merchantKey, merchant);
      }
      merchant.spendFils += transaction.amountFils;
      merchant.payments.push(transaction);
      merchant.dates.add(transaction.date);
    }
    for (const { category, amountFils } of allocationsOf(transaction)) {
      categorySpend.set(category, (categorySpend.get(category) ?? 0) + amountFils);
      if (merchant) merchant.categories.set(category, (merchant.categories.get(category) ?? 0) + amountFils);
    }

    const account = accountById.get(transaction.accountId);
    if (account && !account.archived) {
      const row = accounts.get(account.id) ?? { account, spendFils: 0, count: 0 };
      row.spendFils += transaction.amountFils;
      row.count += 1;
      accounts.set(account.id, row);
    }

    if (descriptor.kind === 'year') {
      const point = seriesByKey.get(monthKey(transaction.date));
      if (point) point.spendFils += transaction.amountFils;
    }
  }

  const topCategories = top(categorySpend.entries(), (entry) => entry[1], 5)
    .map(([category, spendFils]) => ({
      category,
      label: categoryLabel(category, undefined, state.customCategories),
      spendFils,
      percent: totalSpendFils > 0 ? Math.round((spendFils / totalSpendFils) * 100) : 0,
    }));

  const topMerchants = top(merchants.values(), (merchant) => merchant.spendFils, 3).map(merchantSummary);
  const regular = uniqueLeader(merchants.values(), (merchant) => merchant.dates.size);
  const returnMerchant = regular && regular.dates.size >= 2
    ? {
        ...(topMerchants.find((row) => row.key === regular.key) ?? merchantSummary(regular)),
        days: regular.dates.size,
        months: [...new Set(Array.from(regular.dates, monthKey))].sort(),
      }
    : null;

  const usedAccounts = [...accounts.values()];
  const cards = usedAccounts.filter((row) => row.account.kind === 'card' || row.account.cardType);
  const mostUsed = (cards.length ? cards : usedAccounts)
    .sort((a, b) => b.count - a.count || b.spendFils - a.spendFils)[0] ?? null;

  const busiestWeekday = uniqueLeader(weekdaySpend, (row) => row.count);
  const favorite = (Object.entries(times) as [keyof typeof times, number][])
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])[0];

  const previousSpendFils = priorSpendingCount > 0 ? priorSpendFils : null;
  const spendChangeFils = previousSpendFils === null ? null : totalSpendFils - previousSpendFils;
  const spendChangePercent = previousSpendFils && spendChangeFils !== null
    ? Math.round((spendChangeFils / previousSpendFils) * 100)
    : null;

  return {
    descriptor,
    from,
    to,
    totalSpendFils,
    totalIncomeFils,
    netFils: totalIncomeFils - totalSpendFils,
    spendingCount,
    spendingDays: spendDates.size,
    incomeCount,
    merchantCount: merchants.size,
    averagePurchaseFils: spendingCount > 0 ? Math.round(totalSpendFils / spendingCount) : 0,
    noSpendDays: Math.max(0, inclusiveDays(from, to) - spendDates.size),
    topMerchants,
    returnMerchant,
    topCategories,
    categoryShift: totalSpendFils > 0 && priorSpendFils > 0
      ? categoryShift(categorySpend, priorCategorySpend, state.customCategories)
      : null,
    mostUsedAccount: mostUsed ? {
      account: mostUsed.account,
      label: accountDisplayName(mostUsed.account),
      spendFils: mostUsed.spendFils,
      count: mostUsed.count,
    } : null,
    largestPurchase: largest ? {
      title: largest.title,
      category: dominantCategory(largest),
      amountFils: largest.amountFils,
      date: largest.date,
      logoScope: merchantLogoScope(largest),
    } : null,
    weekdayCounts: weekdaySpend.map((row) => row.count),
    busiestWeekday,
    favoriteTime: favorite ? { bucket: favorite[0], count: favorite[1] } : null,
    timeOfDay: { ...times },
    timedCount: times.morning + times.afternoon + times.evening + times.night,
    previousSpendFils,
    spendChangeFils,
    spendChangePercent,
    monthlySeries,
  };
}
