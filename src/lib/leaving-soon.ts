import type { IconName } from '@/components/ui/icon';
import { billsForMonth } from '@/lib/bills';
import { openDues } from '@/lib/cards';
import { getCategory } from '@/lib/categories';
import { t, tf } from '@/lib/i18n';
import { internalTransferIdsForState, liveAccountIds } from '@/lib/ledger';
import { billLogoScope, subscriptionLogoScope, type MerchantLogoLookup } from '@/lib/merchant-logo-scope';

import {
  activeSubscriptions,
  daysUntilNext,
  detectSubscriptions,
  isSubscriptionDismissed,
  subscriptionKey,
  subscriptionLabel,
  subscriptionMatchesBill,
  withoutCancelled,
  type Subscription,
} from '@/lib/subscriptions';
import type { AppState } from '@/lib/types';

type OutgoingKind = 'card' | 'bill' | 'subscription';

export interface Outgoing {
  id: string;
  kind: OutgoingKind;
  title: string;
  /** Service label for display; title remains the canonical merchant for logos. */
  displayLabel?: string;
  icon: IconName;
  amountFils: number;
  /** ISO date the money is expected to leave. */
  dateISO: string;
  /** Negative once the date has passed. */
  daysLeft: number;
  overdue: boolean;
  /** Due within three days — worth colouring, not yet worth alarming about. */
  urgent: boolean;
  /**
   * A statement long past its date that no later statement replaced. It is
   * still owed — that is why it is here — but it is not "leaving in 9 days",
   * and a heading that totals it with this week's bills says it is.
   */
  stale: boolean;
  /** Present for card dues, so a row can open the right payment sheet. */
  dueId?: string;
  subscription?: Subscription;
  billId?: string;
  /** From billLogoScope or subscriptionLogoScope; absent means the on-device catalogue only. */
  logoScope?: MerchantLogoLookup;
}

type LeavingSoonOptions = {
  withinDays?: number;
  kinds?: OutgoingKind[];
  /** Exact recurrence projection supplied by a cooperative caller. */
  detectedSubscriptions?: readonly Subscription[];
};

/**
 * Everything with a date on it, in one list: card statements, fixed bills and
 * detected subscriptions.
 *
 * Home used to carry these as three separate sections, which meant the
 * question "what leaves my account next" was answered three times in three
 * orders and never once as a single figure.
 */
export function leavingSoon(
  state: AppState,
  today: Date,
  opts: LeavingSoonOptions = {},
): Outgoing[] {
  const withinDays = opts.withinDays ?? 9;
  const kinds = new Set<OutgoingKind>(opts.kinds ?? ['card', 'bill', 'subscription']);
  const items: Outgoing[] = [];
  // Bills and subscriptions both need the ledger's visibility rules. Compute
  // them once; `internalTransferIds` is identity-cached, so this is free when
  // another screen has already asked for the same arrays.
  const liveAccounts = liveAccountIds(state.accounts);
  const internal = internalTransferIdsForState(state);

  if (kinds.has('card')) {
    for (const { due, daysLeft, remainingFils, stale } of openDues(state, today)) {
      const account = state.accounts.find((a) => a.id === due.accountId);
      items.push({
        id: `card-${due.id}`,
        kind: 'card',
        title: account?.name ?? t('cardPaymentDue'),
        icon: 'wallet',
        amountFils: remainingFils,
        dateISO: due.dueDate,
        daysLeft,
        overdue: daysLeft < 0,
        urgent: daysLeft >= 0 && daysLeft <= 3,
        stale,
        dueId: due.id,
      });
    }
  }

  if (kinds.has('bill')) {
    // The same live/internal pair the Bills tab passes. Without it a charge
    // on an archived card, or the arriving half of a move between the user's
    // own accounts, reconciled a bill to "paid" here while Bills still listed
    // it as due — Home and Bills disagreeing about the same reminder.
    for (const { bill, status, daysLeft, dueISO } of billsForMonth(
      state.bills,
      state.transactions,
      today,
      liveAccounts,
      internal,
    )) {
      if (status === 'paid') continue;
      items.push({
        id: `bill-${bill.id}`,
        kind: 'bill',
        title: bill.title,
        displayLabel: subscriptionLabel({ title: bill.title, billIdentity: bill.importIdentity }),
        icon: getCategory(bill.category, state.customCategories).icon,
        amountFils: bill.amountFils,
        // The real date, not one reconstructed from a day count. This used to
        // be `today + daysLeft`, which printed a date derived from calendar
        // arithmetic done against a money month — a figure and a date that
        // disagreed about which month they were describing.
        dateISO: dueISO,
        daysLeft,
        overdue: daysLeft < 0,
        urgent: daysLeft >= 0 && daysLeft <= 3,
        stale: false,
        billId: bill.id,
        logoScope: billLogoScope(bill),
      });
    }
  }

  if (kinds.has('subscription')) {
    // A subscription the user marked cancelled stops being "coming up" until it charges again.
    const subs = withoutCancelled(activeSubscriptions(
      opts.detectedSubscriptions
        ? [...opts.detectedSubscriptions]
        : detectSubscriptions(state.transactions, state.notSubscriptions, today, liveAccounts, internal),
    ), state.cancelledSubscriptions);
    for (const sub of subs) {
      if (isSubscriptionDismissed(sub, state.notSubscriptions ?? [])) continue;
      // Frequent prepaid top-ups are real commitments without a schedule.
      // They stay visible in Bills but cannot honestly be placed on a
      // "leaving soon" timeline.
      if (sub.cadence === 'as-needed') continue;
      // A generic commitment (weekly fuel at a round amount) is a spending
      // pattern, not a renewal; reminders.ts applies the same rule, so Home
      // must not count down to a charge the user will never be billed.
      if (sub.group === 'commitment' && sub.category !== 'loan' && !sub.paymentHistory) continue;
      // A bill and a detected subscription can describe the same debit; the
      // bill wins, because the user set it up by hand.
      const key = subscriptionKey(sub);
      if (state.bills.some((bill) => subscriptionMatchesBill(sub, bill))) continue;
      const daysLeft = daysUntilNext(sub, today);
      items.push({
        id: `sub-${key}`,
        kind: 'subscription',
        title: sub.title,
        displayLabel: subscriptionLabel(sub),
        icon: getCategory(sub.category, state.customCategories).icon,
        amountFils: sub.lastAmountFils,
        dateISO: sub.nextExpectedISO,
        daysLeft,
        overdue: daysLeft < 0,
        urgent: daysLeft >= 0 && daysLeft <= 3,
        stale: false,
        subscription: sub,
        logoScope: subscriptionLogoScope(sub),
      });
    }
  }

  return items
    .filter((i) => i.daysLeft <= withinDays)
    .sort((a, b) => a.daysLeft - b.daysLeft || b.amountFils - a.amountFils);
}

export function outgoingTotalFils(items: Outgoing[]): number {
  return items.reduce((sum, i) => sum + i.amountFils, 0);
}

/** "in 5 days", "today", "3 days late" — the phrase a row's meta line ends with. */
export function daysPhrase(daysLeft: number): string {
  if (daysLeft < 0) return tf('daysLatePhrase', { days: -daysLeft, s: daysLeft === -1 ? '' : 's' });
  if (daysLeft === 0) return t('today').toLocaleLowerCase();
  if (daysLeft === 1) return t('tomorrow');
  return tf('inDaysPhrase', { days: daysLeft });
}
