import type { ReviewEntry, UniversalReviewAlert } from '@/lib/alert-review-tray';
import { categorySupportsType } from '@/lib/categories';
import { toISODate } from '@/lib/format';
import { t } from '@/lib/i18n';
import type { ConfirmedLayoutFormat } from '@/lib/private-alert-formats';
import { possibleReviewAccount, reviewInstrumentFor } from '@/lib/review-account';
import type { PromoteReviewAlertInput } from '@/lib/review-promotion';
import type { AppState, CategoryId, Transaction, TransactionType } from '@/lib/types';
import { suggestUniversalCategory } from '@/lib/universal-categorization';
import type { UniversalMoney } from '@/lib/universal-types';

/** The titles Wafra gives a payment nobody is named for. They are its own words, never a name in the bank's message. */
const NAMELESS = ['genericCardPayment', 'reviewAlertPossibleTransfer', 'reviewAlertPossibleCash', 'reviewAlertPossibleRefund', 'reviewAlertPossibleFee',
  'reviewAlertPossibleUtility', 'reviewAlertMoneyIn', 'newTransaction'] as const;
/** The name a title gives the payment, or '' when it only says what kind of payment it is. */
export function nameInTitle(title: string): string {
  return NAMELESS.some((key) => t(key) === title.trim()) ? '' : title.trim();
}

/** What a question's own facts say about it: what one tap adds, before the person changes anything. */
export function plainAnswer(
  item: UniversalReviewAlert, direction: 'debit' | 'credit', merchant: string | null, overrides: AppState['merchantOverrides'],
): Pick<PromoteReviewAlertInput, 'type' | 'title' | 'category' | 'date'> {
  const type: TransactionType = direction === 'credit' ? 'income' : 'expense';
  const { family, transactionDate } = item.event;
  const event = { ...item.event, direction,
    merchant: merchant ? { value: merchant, evidence: 'explicit' as const, spans: [], alternatives: [], issues: [] } : item.event.merchant };
  const suggestion = suggestUniversalCategory(event, { type, overrides });
  const category: CategoryId = !suggestion.needsReview && categorySupportsType(suggestion.category, type) ? suggestion.category : 'other';
  const stated = transactionDate.evidence === 'explicit' ? transactionDate.value : null;
  const date = stated && /^\d{4}-\d{2}-\d{2}$/.test(stated) && stated <= toISODate(new Date()) ? stated : toISODate(new Date(item.observedAt));
  const title = merchant || suggestion.merchant || t(family === 'transfer' ? 'reviewAlertPossibleTransfer'
    : family === 'cash-withdrawal' ? 'reviewAlertPossibleCash' : family === 'refund' ? 'reviewAlertPossibleRefund'
      : family === 'fee' ? 'reviewAlertPossibleFee' : type === 'income' ? 'reviewAlertMoneyIn' : 'genericCardPayment');
  return { type, title, category, date };
}

/** The money a question can be answered with: what it read as the payment, and the other sums it was unsure between. */
export const askedMoney = ({ event: { amount } }: UniversalReviewAlert): UniversalMoney[] =>
  [amount.value, ...amount.alternatives].filter((money): money is UniversalMoney => !!money);

const sameInstrument = (a: ReviewEntry, b: ReviewEntry): boolean => {
  const [one, other] = [reviewInstrumentFor(a), reviewInstrumentFor(b)];
  return one?.kind === other?.kind && one?.last4 === other?.last4;
};

/**
 * The answer for a question that has the layout of one the person has just answered, or null when it must be asked by itself: it
 * may be a payment that is already there, it names a card nobody chose an account for, or it is money to somebody else. The row
 * is one Wafra added: it carries the mark that asks for a look, and undoing it un-learns the layout.
 */
export function alikeAnswer(
  state: Pick<AppState, 'accounts' | 'country' | 'merchantOverrides'>, waiting: UniversalReviewAlert, money: UniversalMoney,
  layout: ConfirmedLayoutFormat, answered: { item: ReviewEntry; input: PromoteReviewAlertInput },
): { input: PromoteReviewAlertInput; mark: Required<Pick<Transaction, 'bestEffort' | 'learnedFormatId'>> } | null {
  const { event } = waiting;
  if (waiting.attentionReason || waiting.currencyConflict || event.instrument.evidence === 'ambiguous') return null;
  // Who sends money to whom differs from message to message. Only between the person's own accounts is it the same each time.
  if ((event.family === 'transfer') !== layout.own) return null;
  const { item, input } = answered;
  const accountId = sameInstrument(item, waiting) ? input.accountId : possibleReviewAccount(state.accounts, waiting)?.id;
  if (!accountId) return null;
  const merchant = event.merchant.evidence === 'explicit' ? event.merchant.value?.trim() || null : null;
  const named = !layout.own && layout.shape.split(' ').includes('_');
  // The message names somebody in that place, and this question did not find out whom.
  if (named && !merchant) return null;
  const plain = plainAnswer(waiting, layout.direction, null, state.merchantOverrides);
  const instrument = reviewInstrumentFor(waiting);
  return {
    input: {
      reviewId: waiting.id, ...plain, ...(named ? {} : { title: input.title, category: input.category }), accountId, betweenOwnAccounts: layout.own,
      universal: { confirmed: true, postingStatus: 'posted', amount: money, expectedSourceKey: waiting.sourceKey, expectedObservedAt: waiting.observedAt,
        ...(instrument ? { instrument } : {}) },
    },
    mark: {
      bestEffort: { v: 1, format: `universal:${event.family}:${layout.direction}`, market: state.country && /^[A-Z]{2}$/.test(state.country) ? state.country : 'ZZ' },
      learnedFormatId: layout.id,
    },
  };
}
