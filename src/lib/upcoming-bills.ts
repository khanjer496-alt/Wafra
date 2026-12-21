import { billsForMonth, type BillWithStatus } from '@/lib/bills';
import { daysBetweenISO, monthKey, monthStartISO, shiftMonthKey, shiftISO, toISODate } from '@/lib/format';
import type { Bill, Transaction } from '@/lib/types';
import { billLogoScope } from '@/lib/merchant-logo-scope';
import type { Outgoing } from '@/lib/leaving-soon';
import type { PaymentAgendaItem } from '@/lib/reference-presentation';
import { recurrenceDatesInWindow, type AgendaRecurrence } from '@/lib/upcoming-window';

/** Use the same month-end clamp and salary-month paid markers on Home and Bills. */
export function billRecurrence(bill: Bill): AgendaRecurrence {
  return {
    cadence: bill.yearlyOnISO ? 'yearly' : 'monthly',
    anchorDay: bill.yearlyOnISO ? Number(bill.yearlyOnISO.slice(8, 10)) : bill.dueDay,
    isPaid: (iso) => bill.paidMonths.includes(monthKey(iso)),
  };
}

/**
 * Seven local dates including today. Reuse Home's open statements and detected
 * renewals (including earlier estimates that may repeat inside the window).
 * The current bills projection also includes paid reminders, whose next cycle
 * can be due before the end of this week.
 */
export function nextSevenPayments(
  payments: readonly Outgoing[], bills: Bill[], transactions: Transaction[], now: Date,
  live: Set<string>, internal: Set<string>,
) {
  const today = toISODate(now);
  const last = shiftISO(today, 6);
  let count = 0;
  let totalFils = 0;
  let estimated = false;
  function include(date: string, amountFils: number, estimate = false) {
    if (date < today || date > last) return;
    count++;
    totalFils += amountFils;
    estimated ||= estimate;
  }
  for (const row of payments) {
    if (row.kind === 'card') include(row.dateISO, row.amountFils);
    const sub = row.subscription;
    if (row.kind !== 'subscription' || !sub || sub.cadence === 'as-needed' ||
        (sub.group === 'commitment' && sub.category !== 'loan')) continue;
    for (const date of recurrenceDatesInWindow(row.dateISO, { cadence: sub.cadence }, today, 6)) {
      include(date, row.amountFils, true);
    }
  }
  for (const { bill, dueISO, status } of billsForMonth(bills, transactions, now, live, internal)) {
    for (const date of recurrenceDatesInWindow(dueISO, billRecurrence(bill), today, 6, status === 'paid')) {
      include(date, bill.amountFils);
    }
  }
  for (const row of futureAnnualBillAgendaItems(bills, transactions, now, live, internal, 6)) {
    if (!row.paid) include(row.dateISO, row.amountFils);
  }
  return { count, totalFils, estimated };
}

/**
 * Annual bills absent from the current money month's agenda but due inside
 * this window. Monthly bills already have a base row that recurrence expands.
 * Reconcile against ALL bills in each future month, preserving the rule that
 * one ambiguous payment cannot settle two obligations from the same provider.
 */
export function futureAnnualBillAgendaItems(
  bills: Bill[], transactions: Transaction[], now: Date,
  live: Set<string>, internal: Set<string>, windowDays: number,
): PaymentAgendaItem[] {
  if (!bills.some(bill => bill.yearlyOnISO)) return [];
  const todayISO = toISODate(now), endISO = shiftISO(todayISO, windowDays);
  const lastMonth = monthKey(endISO);
  const items: PaymentAgendaItem[] = [];
  for (let key = shiftMonthKey(monthKey(now), 1); key <= lastMonth; key = shiftMonthKey(key, 1)) {
    const at = new Date(`${monthStartISO(key)}T12:00:00`);
    for (const { bill, dueISO, status } of billsForMonth(bills, transactions, at, live, internal)) {
      if (!bill.yearlyOnISO || dueISO < todayISO || dueISO > endISO) continue;
      items.push({ id: `bill-${bill.id}`, kind: 'bill', title: bill.title, category: bill.category, logoScope: billLogoScope(bill),
        dateISO: dueISO, daysLeft: daysBetweenISO(todayISO, dueISO), amountFils: bill.amountFils,
        estimated: false, paid: status === 'paid' });
    }
  }
  return items;
}

/** Resolve the original bill in the month of the tapped occurrence, not today's month. */
export function billForAgendaOccurrence(
  bills: Bill[], transactions: Transaction[], selection: { id: string; dueISO: string } | null,
  now: Date, live: Set<string>, internal: Set<string>,
): BillWithStatus | null {
  if (!selection) return null;
  const row = billsForMonth(bills, transactions, new Date(`${selection.dueISO}T12:00:00`), live, internal)
    .find(item => item.bill.id === selection.id && item.dueISO === selection.dueISO);
  if (!row) return null;
  const daysLeft = daysBetweenISO(toISODate(now), row.dueISO);
  return { ...row, daysLeft,
    status: row.status === 'paid' ? 'paid' : daysLeft < 0 ? 'overdue' : daysLeft <= 5 ? 'due-soon' : 'upcoming' };
}
