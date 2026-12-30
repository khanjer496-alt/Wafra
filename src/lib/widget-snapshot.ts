import { shiftISO, toISODate } from '@/lib/format';
import type { WidgetLogo, WidgetLogoRequest } from '@/lib/widget-logo';
import type { HomeToday } from '@/lib/home-today';

/**
 * The few figures a Home Screen widget, Lock Screen widget or Android Glance
 * widget may show, and nothing else. The ledger stays in encrypted app storage;
 * widgets read only this summary from the shared app-group container.
 *
 * Privacy (owner decision 2026-09-25): amounts are shown on the Home Screen
 * while the phone is unlocked and redacted on the Lock Screen and in StandBy.
 * `amountsSensitive` tells the native widget to apply its platform's redaction
 * (SwiftUI `.privacySensitive()`); `hidden` removes amounts entirely when the
 * user turns widget amounts off.
 * Bill titles are the ones Bills already shows (a card may appear as its masked
 * last four digits); no transaction text and no full account number is written.
 * A bill may also carry the web address of its shop's or bank's logo
 * (src/lib/widget-logo.ts): the one the app itself loads, with nothing about
 * the payment in it.
 */
export const WIDGET_SNAPSHOT_VERSION = 1;
export const WIDGET_UPCOMING_DAYS = 30;
/** Categories the Spending widget names or draws as their own segment. */
const WIDGET_SPENDING_CATEGORIES = 6;

export interface WidgetBill {
  title: string;
  /** Minor units of the ledger currency; null when amounts are hidden. */
  amountMinor: number | null;
  estimated: boolean;
  /** YYYY-MM-DD */
  dueISO: string;
  /**
   * The shop's or bank's logo, as an https address on a host the app draws
   * from. Absent when there is none, and in older snapshots: the widget then
   * draws the title's first letter, as it does when the image can't be loaded.
   */
  logoUrl?: string;
  /** Tried when logoUrl has no image. */
  logoFallbackUrl?: string;
}

export interface WidgetSpendingCategory {
  /** The category's name in the snapshot language, as Spending shows it. */
  label: string;
  /** Minor units spent this month; null when amounts are hidden. */
  amountMinor: number | null;
  /**
   * The category's own colour (src/lib/category-colors.ts) as "#RRGGBB", so
   * the widgets draw the Spending tab's coin row. Not an amount: written in
   * hidden mode too. Absent from older snapshots, which keep the share bar.
   */
  color?: string;
}

/**
 * This month on the Spending tab: the same period, the same definition of
 * spending and the same category totals (summarizeMonth + spendingCategoryRows).
 * Optional in version 1: older snapshots carry none, and the Spending widget
 * then asks the person to open Wafra.
 */
export interface WidgetSpending {
  /** YYYY-MM of the live (money) month. */
  monthKey: string;
  /** Total spent; null when amounts are hidden. */
  totalMinor: number | null;
  /** Largest first; at most WIDGET_SPENDING_CATEGORIES with spending. */
  categories: WidgetSpendingCategory[];
  /** Every category after those, together; null when hidden. */
  otherMinor: number | null;
  /** The pooled coin's colour (CATEGORY_REST), "#RRGGBB"; only beside coloured categories. */
  otherColor?: string;
}

export interface WidgetSnapshot {
  version: typeof WIDGET_SNAPSHOT_VERSION;
  /** Epoch ms; widgets show "as of" and treat anything older than a day as stale. */
  generatedAt: number;
  /** App language, so widgets match the app even when the phone is set differently. */
  language: 'en' | 'ar';
  /** Local date of the last entry in last7Minor (today when generated), YYYY-MM-DD. */
  todayISO: string;
  currency: string;
  /** Minor-unit exponent of the currency (2 for AED/USD, 3 for KWD, 0 for JPY). */
  exponent: number;
  amountsSensitive: boolean;
  /** When true, every amount below is null and widgets show counts and dates only. */
  hidden: boolean;
  todayMinor: number | null;
  todayCount: number;
  /** Seven days ending today, oldest first. */
  last7Minor: (number | null)[];
  leftInBudgetsMinor: number | null;
  /**
   * Sum of this month's budget limits, so widgets can draw how much of them
   * is used ((total - left) / total). Null without budgets or when hidden;
   * absent from older snapshots.
   */
  budgetTotalMinor: number | null;
  perDayMinor: number | null;
  budgetsOver: number;
  bills: WidgetBill[];
  /** The Referer the logo host asks for (the app sends the same one); only beside a logo address. */
  logoReferer?: string;
  /** Null when the caller supplied no month (older callers and snapshots). */
  spending: WidgetSpending | null;
}

export interface WidgetSnapshotInput {
  today: HomeToday;
  currency: string;
  exponent: number;
  now: Date;
  /** `bankName` marks a card's payment ('' when its account names no bank). */
  upcoming: readonly { title: string; displayLabel?: string; bankName?: string; amountFils: number; dateISO: string; estimated?: boolean; overdue?: boolean; paid?: boolean }[];
  /** The user turned widget amounts off entirely. */
  hideAmounts: boolean;
  language: 'en' | 'ar';
  /** This month's spending by category, largest first, already labelled. */
  spending?: {
    monthKey: string;
    totalFils: number;
    /** `color` is the category's own "#RRGGBB" (categoryColors), for the widgets' coin row. */
    categories: readonly { label: string; fils: number; color?: string }[];
    /** The pooled coin's colour. */
    restColor?: string;
  } | null;
  /** The reviewed logo of a shop or bank (widgetBillLogo). Handed in, so this file stays free of the resolvers. */
  logoFor?: (bill: WidgetLogoRequest) => WidgetLogo | null;
  logoReferer?: string | null;
}

export function buildWidgetSnapshot(input: WidgetSnapshotInput): WidgetSnapshot {
  const hidden = input.hideAmounts;
  const money = (value: number): number | null => (hidden ? null : value);
  const budget = input.today.budget;
  const todayISO = toISODate(input.now);
  const endISO = shiftISO(todayISO, WIDGET_UPCOMING_DAYS);
  const bills = input.upcoming
    .filter((item) => !item.overdue && !item.paid && item.dateISO >= todayISO && item.dateISO <= endISO)
    .sort((a, b) => a.dateISO.localeCompare(b.dateISO))
    .slice(0, 3)
    .map((item): WidgetBill => {
      const logo = input.logoFor?.({ title: item.title,
        ...(item.bankName === undefined ? {} : { bankName: item.bankName }), ...(hidden ? { titleOnly: true } : {}) });
      return {
        title: item.displayLabel ?? item.title,
        amountMinor: money(item.amountFils),
        estimated: item.estimated ?? false,
        dueISO: item.dateISO,
        ...(logo ? { logoUrl: logo.url } : {}),
        ...(logo?.fallbackUrl ? { logoFallbackUrl: logo.fallbackUrl } : {}),
      };
    });
  return {
    version: WIDGET_SNAPSHOT_VERSION,
    generatedAt: input.now.getTime(),
    language: input.language,
    todayISO,
    currency: input.currency,
    exponent: input.exponent,
    amountsSensitive: true,
    hidden,
    todayMinor: money(input.today.todayFils),
    todayCount: input.today.todayCount,
    last7Minor: input.today.week.map((day) => money(day.fils)),
    leftInBudgetsMinor: budget ? money(budget.leftFils) : null,
    budgetTotalMinor: budget ? money(budget.limitFils) : null,
    perDayMinor: budget ? money(budget.perDayFils) : null,
    budgetsOver: budget?.overCount ?? 0,
    bills,
    ...(input.logoReferer && bills.some((bill) => bill.logoUrl) ? { logoReferer: input.logoReferer } : {}),
    spending: input.spending ? widgetSpending(input.spending, money) : null,
  };
}

/** The same snapshot without its amounts: previews inside the app while amounts are hidden. */
export function withoutWidgetAmounts(snapshot: WidgetSnapshot): WidgetSnapshot {
  return {
    ...snapshot, hidden: true, todayMinor: null, last7Minor: snapshot.last7Minor.map(() => null),
    leftInBudgetsMinor: null, budgetTotalMinor: null, perDayMinor: null,
    bills: snapshot.bills.map((bill) => ({ ...bill, amountMinor: null })),
    spending: snapshot.spending && { ...snapshot.spending, totalMinor: null, otherMinor: null,
      categories: snapshot.spending.categories.map((row) => ({ ...row, amountMinor: null })) },
  };
}

function widgetSpending(
  spending: NonNullable<WidgetSnapshotInput['spending']>,
  money: (value: number) => number | null,
): WidgetSpending {
  const spent = spending.categories.filter((row) => row.fils > 0);
  const named = spent.slice(0, WIDGET_SPENDING_CATEGORIES);
  const rest = spent.slice(WIDGET_SPENDING_CATEGORIES).reduce((sum, row) => sum + row.fils, 0);
  // Colours are written only when every named category has one, so a widget
  // either draws the whole coin row or keeps the older share bar.
  const coloured = named.length > 0 && named.every((row) => isWidgetColor(row.color));
  const otherColor = coloured && isWidgetColor(spending.restColor) ? spending.restColor.toUpperCase() : null;
  return {
    monthKey: spending.monthKey,
    totalMinor: money(spending.totalFils),
    categories: named.map((row) => ({
      label: row.label, amountMinor: money(row.fils),
      ...(coloured ? { color: row.color!.toUpperCase() } : {}),
    })),
    otherMinor: money(rest),
    ...(otherColor ? { otherColor } : {}),
  };
}

/** "#RRGGBB" only: the native readers accept nothing else. */
function isWidgetColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value);
}
