import { isMoneyMovementCategory, isTransfer } from '@/lib/ledger';
import { namesAPerson } from '@/lib/person-name';
import { processorOf } from '@/lib/sms-parser';
import type { Subscription } from '@/lib/subscriptions';
import { isTransferCandidate } from '@/lib/transfer-reconciliation';
import type { Bill, CategoryId, Transaction } from '@/lib/types';

/**
 * 'search' for a purchase from a merchant; 'on-device' for a row whose name is
 * a person, a payer or an account (a transfer, income, cash or money moved to
 * investments): only the reviewed catalogue on the phone is used.
 */
export type MerchantLogoLookup = 'search' | 'on-device';

/** What a row needs for the decision: a parsed preview carries only these three. */
export type LogoScopeRow = Pick<Transaction, 'type' | 'title' | 'category'> & Partial<Transaction>;

/** A transfer of any ownership: own, someone else's, unanswered or declined. */
export function isAnyTransfer(row: LogoScopeRow): boolean {
  const tx = row as Transaction;
  return tx.isTransfer === true || tx.transferMatch !== undefined || isTransferCandidate(tx) || isTransfer(tx);
}

/**
 * Where a row's logo may come from. 'search' only for spending at a merchant:
 * an expense that is not a transfer, not a payment-flow or card-payment side,
 * not cash or investing, not paid through a payment service that names its
 * payee after a star (PayPal, Ziina, Mamo: as often a person as a shop; the
 * parser's `viaProcessor`, or the star still in a statement title or a kept
 * excerpt), not filed under Other unless a parser that checks for those payees
 * read it (`payeeChecked`: an older, hand-entered or statement row there may
 * be a person), and whose title names no person. Everything else uses the
 * reviewed on-device catalogue only. The one rule every logo surface asks.
 */
export function merchantLogoScope(row: LogoScopeRow): MerchantLogoLookup {
  const tx = row as Transaction;
  return tx.type === 'expense'
    && tx.paymentFlowSide === undefined && tx.cardPaymentSide === undefined && tx.viaProcessor === undefined
    && (tx.category !== 'other' || tx.payeeChecked === true)
    && !isMoneyMovementCategory(tx.category)
    && !isAnyTransfer(tx)
    && !namesAPerson(tx.title)
    && processorOf(tx.title) === undefined && (!tx.raw || processorOf(tx.raw) === undefined) ? 'search' : 'on-device';
}

/** A group of rows is searched only when every row in it may be. */
export function narrowLogoScope(scope: MerchantLogoLookup, row: LogoScopeRow): MerchantLogoLookup {
  return scope === 'search' ? merchantLogoScope(row) : 'on-device';
}

// What a bill or plan is paid to when it is a business: a utility, a telecom,
// a subscription, a school, a government service. Not rent, home help, care,
// charity, a loan, money movement, income or "other", which are as often paid
// to a person ("Maid Priya", "Driver salary Raju").
const MERCHANT_BILL_CATEGORIES: ReadonlySet<CategoryId> = new Set<CategoryId>([
  'utilities', 'telecom', 'software', 'entertainment', 'shopping', 'groceries', 'dining', 'transport', 'travel',
  'health', 'education', 'government',
]);

function payeeLogoScope(title: string, category: CategoryId, merchantPayee: boolean): MerchantLogoLookup {
  return merchantPayee && MERCHANT_BILL_CATEGORIES.has(category) && !namesAPerson(title) ? 'search' : 'on-device';
}

/**
 * A bill reminder is searched only when a bank alert or detected charges
 * linked it to a payee, its category is one a business bills for, and its
 * title names no person. A title the person typed stays on device.
 */
export function billLogoScope(bill: Pick<Bill, 'title' | 'category' | 'autoDetected' | 'importIdentity'>): MerchantLogoLookup {
  return payeeLogoScope(bill.title, bill.category, bill.autoDetected === true || bill.importIdentity !== undefined);
}

/** A detected plan is searched only when it is a subscription or a utility, not a recurring transfer or rent. */
export function subscriptionLogoScope(sub: Pick<Subscription, 'title' | 'category' | 'group'>): MerchantLogoLookup {
  return payeeLogoScope(sub.title, sub.category, sub.group === 'subscription' || sub.group === 'utility');
}
