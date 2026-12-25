/**
 * What to remind the user about, and when — with no notification API in sight.
 *
 * This used to live inside `syncPaymentReminders`, tangled up with
 * expo-notifications, which meant the one part that can actually be wrong (the
 * dates) was the one part that could not be tested. It was wrong in two ways:
 *
 * - The due date was `new Date(year, month, bill.dueDay)`, unclamped. Due-day
 *   31 in February rolled forward to 2 or 3 March, so the "due today" reminder
 *   arrived days AFTER the bill was due — the opposite of what a reminder is.
 * - It used the raw calendar month while the rest of the app groups by the
 *   salary-day reporting month, so with a month start of the 25th the reminder
 *   set and the Bills screen disagreed about which month a bill sat in.
 *
 * Both are gone: the date comes from `billsForMonth`'s `dueISO`, produced by
 * the same `dueDateInMonth` the Bills screen and Home's "leaving soon" list
 * read.
 *
 * Every string goes through `t`/`tf`. This module writes text a user reads on
 * their lock screen, so an English-only reminder set would be the one part of
 * the product that never learned Arabic — and `contracts.test.js` requires an
 * Arabic value for every key it uses.
 */
import { billsForMonth } from '@/lib/bills';
import { openDues } from '@/lib/cards';
import { formatAED, monthKey, monthStartISO, shiftISO, shiftMonthKey, toISODate } from '@/lib/format';
import { t, tf } from '@/lib/i18n';
import { internalTransferIdsForState, liveAccountIds } from '@/lib/ledger';
import { daysUntilNext, detectSubscriptions, isCancelledByUser, isSubscriptionDismissed, subscriptionKey, subscriptionLabel, subscriptionMatchesBill, type Subscription } from '@/lib/subscriptions';
import type { AppState } from '@/lib/types';

type ReminderKind = 'bill' | 'card' | 'subscription';

export interface PaymentReminder {
  /** Stable across rebuilds: the same obligation on the same day is the same id. */
  id: string;
  kind: ReminderKind;
  /** ISO date the reminder fires on. */
  dateISO: string;
  /** That date at 09:00 local — what actually gets scheduled. */
  date: Date;
  title: string;
  body: string;
  /** The card a statement is due on, so a tap can open it. */
  cardAccountId?: string;
}

/** iOS caps pending local notifications at 64; this stays well inside it. */
export const MAX_REMINDERS = 24;

/** How far ahead a bill reminder is planned. */
const BILL_REMINDER_WINDOW_DAYS = 30;

/**
 * Whether rebuilding the native reminder schedule can produce a different
 * result. Keep this source-free and reference-based so an empty capture refresh
 * can skip dozens of Android cancel/schedule calls without rescanning the
 * ledger just to prove nothing changed.
 */
export function reminderScheduleInputsChanged(before: AppState, after: AppState): boolean {
  return before.transactions !== after.transactions ||
    before.accounts !== after.accounts ||
    before.bills !== after.bills ||
    before.cardDues !== after.cardDues ||
    before.budgets !== after.budgets ||
    before.notSubscriptions !== after.notSubscriptions ||
    before.cancelledSubscriptions !== after.cancelledSubscriptions ||
    before.dailySummary !== after.dailySummary ||
    before.monthStartDay !== after.monthStartDay ||
    before.language !== after.language ||
    before.marketId !== after.marketId ||
    before.ledgerMoney !== after.ledgerMoney;
}

/** The reminder day at 09:00 local. Nobody wants a bill at midnight. */
function at9(dateISO: string): Date {
  return new Date(`${dateISO}T09:00:00`);
}

/**
 * Every reminder worth scheduling from the current state, soonest first and
 * capped. Pure: same state and `now` in, same list out.
 */
export function buildPaymentReminders(
  state: AppState,
  now: Date,
  limit = MAX_REMINDERS,
  detectedSubscriptions?: readonly Subscription[],
): PaymentReminder[] {
  const pending: PaymentReminder[] = [];
  const add = (
    id: string,
    kind: ReminderKind,
    dateISO: string,
    title: string,
    body: string,
    cardAccountId?: string,
  ) => {
    const date = at9(dateISO);
    // A reminder for a moment that has already passed is not a reminder.
    if (date.getTime() <= now.getTime()) return;
    pending.push({ id, kind, dateISO, date, title, body, ...(cardAccountId && { cardAccountId }) });
  };

  const todayWord = t('today').toLocaleLowerCase();

  // liveAccounts/internal are passed for the same reason every other caller
  // passes them: without them a recurring own-account sweep that predates the
  // transfer flag reads as a monthly commitment, and the user gets a push
  // telling them their own money is about to be charged to them. Bills need
  // the same pair — a charge on an archived card would otherwise reconcile a
  // bill to "Paid" and silence its reminder while the money is still owed.
  const liveAccounts = liveAccountIds(state.accounts);
  const internal = internalTransferIdsForState(state);

  // Bills: project every money month whose due dates can produce a reminder
  // within 30 days. A short February can make this span three money months.
  // Include one extra due-date day: a bill just beyond the window still has
  // its day-before reminder inside it.
  const lastBillReminderISO = shiftISO(toISODate(now), BILL_REMINDER_WINDOW_DAYS);
  const firstMonth = monthKey(now);
  const lastMonth = monthKey(shiftISO(lastBillReminderISO, 1));
  const projectedBills: ReturnType<typeof billsForMonth> = [];
  for (let key = firstMonth; key <= lastMonth; key = shiftMonthKey(key, 1)) {
    const at = key === firstMonth ? now : new Date(`${monthStartISO(key)}T12:00:00`);
    projectedBills.push(...billsForMonth(state.bills, state.transactions, at, liveAccounts, internal));
  }
  for (const { bill, status, dueISO } of projectedBills) {
    // Paid covers both marked-paid and auto-reconciled-from-the-debit, so
    // this is the only check needed — the old second `paidMonths` guard below
    // the loop body was unreachable. It is per money month, so paying this
    // month's bill never silences next month's.
    if (status === 'paid') continue;
    for (const [offset, label] of [[-1, t('tomorrow')], [0, todayWord]] as const) {
      const dateISO = shiftISO(dueISO, offset);
      if (dateISO > lastBillReminderISO) continue;
      add(
        // The due date is part of the id: two projected months carry the same
        // bill, and the id becomes the OS notification identifier, where a
        // collision would silently replace one month's reminder with the other.
        `bill-${bill.id}-${dueISO}-${offset}`,
        'bill',
        dateISO,
        tf('notificationBillDue', { name: subscriptionLabel({ title: bill.title, billIdentity: bill.importIdentity }), when: label }),
        tf('notificationBillBody', {
          amount: formatAED(bill.amountFils, { decimals: false }),
        }),
      );
    }
  }

  // Card dues: three days out, then the day itself. A statement needs the
  // lead time a bill does not — the money has to be moved.
  for (const { due, remainingFils, minimumKnown } of openDues(state, now)) {
    const account = state.accounts.find((a) => a.id === due.accountId);
    const name = account?.name ?? t('creditCard');
    // What is still needed to reach the stated minimum, the same figure the
    // payment sheet offers as "minimum" (money-places `cardPaymentOptions`).
    // After a partial payment the original minimum overstates it — AED 300
    // paid against a 500 minimum leaves 200 to pay, not 500. Once the minimum
    // is met, or covers the whole remainder, only the outstanding is quoted.
    const paidFils = Math.max(0, due.totalDueFils - remainingFils);
    const minimumLeftFils = minimumKnown && due.minDueFils > 0
      ? Math.max(0, due.minDueFils - paidFils)
      : 0;
    const quoteMinimum = minimumLeftFils > 0 && minimumLeftFils < remainingFils;
    for (const [offset, label] of [
      [-3, tf('inDaysPhrase', { days: 3 })],
      [0, todayWord],
    ] as const) {
      add(
        `card-${due.id}-${offset}`,
        'card',
        shiftISO(due.dueDate, offset),
        tf('notificationCardDue', { name, when: label }),
        // Only quote a minimum the bank actually stated. When none was, the
        // stored figure may be a market-specific fallback or an explicit zero
        // sentinel meaning "not stated". A push notification is the last place
        // to hand someone a number the bank did not provide — it arrives with
        // no screen around it to qualify it.
        quoteMinimum
          ? tf('notificationOutstandingMinimum', {
              amount: formatAED(remainingFils, { decimals: false }),
              minimum: formatAED(minimumLeftFils, { decimals: false }),
            })
          : tf('notificationOutstanding', {
              amount: formatAED(remainingFils, { decimals: false }),
            }),
        due.accountId,
      );
    }
  }

  // Subscriptions: the day before the next expected charge. Merchants already
  // tracked as bill reminders are skipped — one reminder per obligation.
  const subscriptions = detectedSubscriptions
    ? [...detectedSubscriptions]
    : detectSubscriptions(
        state.transactions,
        state.notSubscriptions,
        now,
        liveAccounts,
        internal,
      );
  for (const sub of subscriptions) {
    if (isSubscriptionDismissed(sub, state.notSubscriptions ?? [])) continue;
    if (sub.status === 'stopped') continue; // cancelled services need no renewal reminders
    // Nor do ones the user told us they cancelled — until a later charge says otherwise.
    if (isCancelledByUser(sub, state.cancelledSubscriptions)) continue;
    // An on-demand top-up has no due date. It belongs in Fixed so the user can
    // see the recurring cash requirement, but predicting a day would create a
    // false reminder.
    if (sub.cadence === 'as-needed') continue;
    // A generic commitment is a pattern of spending, not a renewal: weekly
    // AED 100 at ENOC recurs, but "ENOC renews tomorrow" is a push about a
    // charge nobody has agreed to. Only subscriptions, bills (utility, rent,
    // loan) and registered-biller payments renew.
    if (sub.group === 'commitment' && sub.category !== 'loan' && !sub.paymentHistory) continue;
    if (state.bills.some(bill => subscriptionMatchesBill(sub, bill))) continue;
    const days = daysUntilNext(sub, now);
    if (days < 1 || days > 30) continue;
    add(
      `sub-${subscriptionKey(sub)}`,
      'subscription',
      shiftISO(sub.nextExpectedISO, -1),
      tf('notificationRenewsTomorrow', { name: subscriptionLabel(sub) }),
      tf('notificationRenewalBody', {
        amount: formatAED(sub.lastAmountFils, { decimals: false }),
      }),
    );
  }

  pending.sort((a, b) => a.date.getTime() - b.date.getTime() || a.id.localeCompare(b.id));
  return pending.slice(0, limit);
}
