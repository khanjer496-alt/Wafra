/**
 * One payment, told again when the money leaves the account.
 *
 * Many banks write twice: "£45.60 at Tesco authorised" when the card is used,
 * "£45.60 paid to TESCO STORES 3021" when they book it, minutes to days later.
 * PayPal writes "You paid £23.40 to Zalando", and the bank takes £23.40 for
 * PAYPAL two days on. The first word makes the row and leaves it `unbooked`.
 * The booking that follows answers one such row and makes none of its own.
 *
 * Two authorisations are two payments, and so are two bookings: a coffee for
 * €3.50 every morning stays one row a day.
 */
import { compatibleCaptureInstrument } from '@/lib/dedupe';
import type { ToldPayment } from '@/lib/notice-copies';
import { STRUCTURAL_TITLES } from '@/lib/sms-parser';
import type { Transaction } from '@/lib/types';
import { sameShop } from '@/lib/wallet-tap-pairs';

/** A long weekend may lie between the card and the booking. */
export const BOOKED_WITHIN_MS = 7 * 24 * 60 * 60_000;
/** So soon after a tap no bank has told of, the same price on the same card is most likely that tap, whatever the bank calls the shop. */
const SOON_AFTER_TAP_MS = 2 * 60 * 60_000;

/** Apps that pay the shop at once and take the money from the bank later, and what the bank's line calls them. */
const PAYS_AHEAD: readonly (readonly [app: string, onTheLine: string])[] = [
  ['paypal', 'paypal|pypl'], ['venmo', 'venmo'], ['cash ?app', 'cash ?app'], ['klarna', 'klarna'],
  ['afterpay|clearpay', 'afterpay|clearpay'], ['twint', 'twint'], ['mobile ?pay|vipps', 'mobile ?pay|vipps'], ['satispay', 'satispay'],
];
const AHEAD = PAYS_AHEAD.map(([app, line]) => ({
  app: new RegExp(`^(?:${app})(?![\\p{L}\\p{N}])`, 'iu'), line: new RegExp(`(?<![\\p{L}\\p{N}])(?:${line})(?!\\p{L})`, 'iu'),
}));
const aheadOf = (app: string | undefined) => app === undefined ? undefined : AHEAD.find((ahead) => ahead.app.test(app.trim()));

type Money = Pick<Transaction, 'amountFils' | 'originalCurrency' | 'originalAmountMinor'>;
/** The same figure. Money of another currency is compared as the shop charged it: its worth at home moves from day to day. */
export const sameMoneyOut = (a: Money, b: Money): boolean =>
  a.originalCurrency && b.originalCurrency && a.originalAmountMinor !== undefined && b.originalAmountMinor !== undefined
    ? a.originalCurrency === b.originalCurrency && a.originalAmountMinor === b.originalAmountMinor
    : a.amountFils === b.amountFils;

/** "$8.99 at Starbucks" from a phone abroad is priced at the day's rate, and the bank charges a little more or less. */
export const nearlySameMoney = (tap: Money & Pick<Transaction, 'fxSource'>, bank: Money): boolean =>
  (tap.fxSource === 'reference' || tap.fxSource === 'fallback') && !bank.originalCurrency && Math.abs(tap.amountFils - bank.amountFils) <= tap.amountFils * 0.05;

const shopNamed = (title: string): boolean => title.trim() !== '' && !STRUCTURAL_TITLES.has(title);
/** "Your card was authorised for £45.60": a payment, and not a word about the shop. */
const NO_SHOP: ReadonlySet<string> = new Set(['Account debit', 'Card payment', 'Payment']);
/** Whether the booking names the shop where the first word did not: a Japanese card's flash notice has only the amount. */
export const namesTheShop = (first: string, later: string): boolean => NO_SHOP.has(first) && shopNamed(later);
const oneShop = (a: string, b: string): boolean => shopNamed(a) && shopNamed(b) && (a.trim().toLowerCase() === b.trim().toLowerCase() || sameShop(a, b));

/** `booked`: the bank's booking of that payment. `maybe`: for the person to say. */
export type Booking = 'booked' | 'maybe';

/**
 * Whether `later` is the booking of a payment that `first` told of. The
 * amounts are compared before. Null is another payment. `tap` is a phone's own
 * word for a payment ("Google Wallet: Rewe €23.40") that no bank has spoken of
 * yet. The bank may never speak of that one, so its shop has to agree and the
 * person says.
 */
export function bookingOf(first: ToldPayment, later: ToldPayment, tap = false): Booking | null {
  const after = later.at - first.at;
  if (!(after >= 0 && after <= BOOKED_WITHIN_MS)) return null;
  const shop = oneShop(first.title, later.title);
  const ahead = tap ? undefined : first.nameless ? AHEAD.find(({ line }) => line.test(later.processor ?? '') || line.test(later.words)) : aheadOf(first.app);
  if (first.nameless && !ahead) return null;
  if (ahead) {
    // The bank's line has to name the app, and no other shop behind it: "PAYPAL *SPOTIFY" is not what Zalando was paid.
    if (ahead.app.test(later.app?.trim() ?? '') || !(ahead.line.test(later.processor ?? '') || ahead.line.test(later.words))) return null;
    if (shop || !shopNamed(later.title) || ahead.line.test(later.title)) return first.nameless ? 'maybe' : 'booked';
    // Of a row the person renamed nobody knows the shop any more.
    return first.title === '' ? 'maybe' : shopNamed(first.title) ? null : 'booked';
  }
  // Another app tells of its own payments. A text's bank is not known here, so there the card and the shop decide.
  if (!tap && first.app && later.app && first.app !== later.app) return null;
  // "card ending 1234", then "left your account *9876": the card's money comes from that account, so the two say nothing about each other.
  const comparable = first.card && later.card && (first.card.kind === 'account') === (later.card.kind === 'account');
  if (comparable && !compatibleCaptureInstrument(first.card, later.card)) return null;
  if (tap) return shop || (comparable && !!first.card!.last4 && first.card!.last4 === later.card!.last4 && after <= SOON_AFTER_TAP_MS) ? 'maybe' : null;
  const named = shop || namesTheShop(first.title, later.title);
  if (comparable) return named ? 'booked' : 'maybe';
  if (named && first.app && first.app === later.app) return 'booked';
  return shop || (first.title === '' && first.app && first.app === later.app) ? 'maybe' : null;
}

/** Whether a booking may still follow: the bank only authorised the payment, or an app that takes the money later says it was made. */
export const awaitsBooking = (p: { type: Transaction['type']; channel?: 'push' | 'sms' | string; authorised?: true; walletTap?: true }, app: string | undefined): boolean =>
  p.type === 'expense' && !p.walletTap && (p.authorised === true || (p.channel === 'push' && aheadOf(app) !== undefined));
