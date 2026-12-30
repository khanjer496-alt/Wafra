import { isMoneyMovementCategory, isTransfer } from '@/lib/ledger';
import { namesABusinessKind, namesAPerson } from '@/lib/person-name';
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
 * Where a row's logo may come from. 'search' only for a row PROVEN to be a
 * purchase from a merchant: the bank's message was a card or point-of-sale
 * purchase with no transfer, payee or payment-service wording
 * (`cardPurchase`), the row is still the bank's (not hand-entered, not
 * retitled by the person), it is an expense that is not a transfer, a
 * payment-flow or card-payment side, cash or investing, and its title names
 * no person. Everything else, including every row from before the marker
 * existed, uses the reviewed on-device catalogue only, as 1.0.2 did. The one
 * rule every logo surface asks.
 */
export function merchantLogoScope(row: LogoScopeRow): MerchantLogoLookup {
  const tx = row as Transaction;
  return tx.cardPurchase === true && tx.type === 'expense'
    && tx.source !== 'manual' && tx.titleEdited !== true
    && tx.paymentFlowSide === undefined && tx.cardPaymentSide === undefined && tx.viaProcessor === undefined
    && !isMoneyMovementCategory(tx.category)
    && paidToABusiness(tx.title, tx.category)
    && !PAYEE_ACCOUNT_IN_TITLE.test(tx.title) && !PAYMENT_LINK.test(tx.title)
    // A processor can leave just an order number followed by a name.
    && !/^\s*\p{N}+\s+/u.test(tx.title)
    && !isAnyTransfer(tx)
    && !namesAPerson(tx.title) ? 'search' : 'on-device';
}

// A payee's account, phone or address left in a title: "John Smith IBAN AE07…",
// "John Smith A/C 4521", "John Smith Mob", "John Smith 050 123", an email.
const PAYEE_ACCOUNT_IN_TITLE = /\b(?:iban|a\/c|acct|mob)\b|@|\b0\d{2}[\s-]?\d{3}\b/iu;
// The name following a payment link or QR payment can be its recipient.
const PAYMENT_LINK = /(?:^|[^\p{L}])(?:pay(?:ment)?[\s_-]*link|qr[\s_-]*pay(?:ment)?)(?!\p{L})/iu;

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

/**
 * A card purchase under a category a business bills for, or still unsorted;
 * not rent, home help, care, charity or a loan, which are as often paid to a
 * person by card. Education only when the name says it is a school or a centre.
 */
function paidToABusiness(title: string, category: CategoryId): boolean {
  // An uncategorized card charge can be a person's full name. A reviewed
  // logo still matches locally even when the title is unsuitable for search.
  if (category === 'other') return namesABusinessKind(title);
  if (!MERCHANT_BILL_CATEGORIES.has(category)) return false;
  return category !== 'education' || namesABusinessKind(title);
}

function payeeLogoScope(title: string, category: CategoryId, merchantPayee: boolean): MerchantLogoLookup {
  return merchantPayee && MERCHANT_BILL_CATEGORIES.has(category) && !namesAPerson(title) ? 'search' : 'on-device';
}

/**
 * A bill reminder is searched only when the bank's own bill notice named its
 * biller (`importIdentity`), its category is one a business bills for, and
 * its title names no person. A title the person typed, and a reminder made
 * from detected charges (whose rows may have been paid to a person), stay on
 * the device.
 */
export function billLogoScope(bill: Pick<Bill, 'title' | 'category' | 'importIdentity' | 'logoScope'>): MerchantLogoLookup {
  return payeeLogoScope(bill.title, bill.category, bill.importIdentity !== undefined && bill.logoScope !== 'on-device');
}

/**
 * A detected plan is searched only when it is a subscription or a utility, not
 * a recurring transfer or rent, and every charge it was found in may be
 * searched itself (`Subscription.logoScope`).
 */
export function subscriptionLogoScope(
  sub: Pick<Subscription, 'title' | 'category' | 'group' | 'logoScope'>,
): MerchantLogoLookup {
  return sub.logoScope === 'search'
    ? payeeLogoScope(sub.title, sub.category, sub.group === 'subscription' || sub.group === 'utility')
    : 'on-device';
}
