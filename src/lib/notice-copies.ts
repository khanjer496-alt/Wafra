/**
 * One payment, told by two apps.
 *
 * PayPal says "You paid €23.40 to Zalando", and six seconds later the bank's
 * app says "-23,40 EUR PayPal Europe S.a.r.l. Zalando". Each writes the shop
 * its own way, so the titles need not agree. For the same amount and side they
 * are one payment when one alert names the other's shop, or says that it went
 * through the other's app. When neither does, it may be one payment or two,
 * and the person is asked. One app tells of a payment once: its next notice is
 * the next payment.
 *
 * PhonePe pays from a bank account, so the bank tells of each such payment too,
 * by a text that may be slow. There the two have a quarter of an hour.
 */
import { UNSPACED_SCRIPT_CHAR } from '@/lib/currency-metadata';
import { alertsApart, anotherTap, compatibleCaptureInstrument, type Tap } from '@/lib/dedupe';
import { STRUCTURAL_TITLES } from '@/lib/sms-parser';
import type { CaptureInstrument } from '@/lib/types';
import { otherShop, sameShop, WALLET_TAP_NAMED_PAIR_MS, WALLET_TAP_PAIR_MS } from '@/lib/wallet-tap-pairs';

/** Two apps about one payment: the exact amount, within one minute. Also the longest distance that is worth a question. */
export const TWO_NOTICES_MS = 60_000;
/** A bank's text beside another app's notice: the exact amount, within two minutes, and one of them names the other. */
export const NOTICE_AND_TEXT_MS = 120_000;
/** The bank's word about a payment such an app made (`TOLD_TWICE`). */
export const TOLD_TWICE_MS = 15 * 60_000;
/** About the same shop the bank's word may be later still. Then the person is asked. */
const LATE_WORD_MS = 2 * 60 * 60_000;
/** A bank's app tells of a payment and its text comes much later, or the other way round: the person is asked for an hour. */
const LATE_TEXT_MS = 60 * 60_000;

/**
 * Apps that pay with the money of a bank account or a card, so the bank tells
 * of the same payment, and services that send a text beside their own notice.
 * Not a wallet with a balance of its own (GoPay, PayPay): no bank speaks of
 * what it pays. Nor PayPal, of which the bank hears days later
 * (booked-payments.ts).
 */
const TOLD_TWICE = (Object.entries({
  upi: 'phone ?pe|google ?pay|g ?pay|tez|paytm|amazon ?pay|bhim|cred|mobi ?kwik|free ?charge|super\\.? ?money|navi|kiwi|pop ?(?:upi|club)|tata ?neu|airtel ?thanks',
  // Mobile money. Its text names the service every time, so the name proves nothing there.
  service: 'm-? ?pesa|my ?safaricom|airtel ?money|t-? ?kash|(?:mtn ?)?mo ?mo|mtn ?mobile ?money|tigo ?pesa|mixx|halo ?pesa|eco ?cash|vodafone ?cash|telecel ?cash|orange ?money|moov ?money|tele ?birr|' +
    'cbe ?birr|evc ?plus|g ?cash|(?:pay ?)?maya|b ?kash|nagad|jazz ?cash|easy ?paisa|e ?sewa|khalti|ime ?pay',
  // From the account at once, or with a card behind it. The bank's line says so: "Swish till Anna", "BLIK".
  named: 'zelle|swish|bizum|blik|wero|paylib|payconiq|bancontact|mb ?way|bancomat ?pay|iris|flik|sbpay|yape|plin|sinpe|modo|pay ?lah!?|pay ?shap|insta ?pay|انستا ?باي|' +
    'kakao ?pay|카카오 ?페이|naver ?pay|네이버 ?페이|toss|토스|samsung ?(?:pay|wallet)|삼성 ?(?:페이|월렛)|payco|페이코|alipay|支付宝|wechat(?: ?pay)?|微信(?:支付)?|云闪付|' +
    'snap ?scan|zapper|bkm ?express|bit|ביט|pay ?box|פייבוקס',
}) as ['upi' | 'service' | 'named', string][]).map(([kind, names]) => ({ kind, app: new RegExp(`^(?:${names})(?![\\p{L}\\p{N}])`, 'iu') }));
const toldTwiceBy = ({ notice, app }: Pick<ToldPayment, 'notice' | 'app'>) => (notice && app ? TOLD_TWICE.find((twice) => twice.app.test(app.trim()))?.kind : undefined);
/** Such an app tells of the payment it makes, and of no booking. */
export const makesPayments = (app: string | undefined): boolean => toldTwiceBy({ notice: true, app }) !== undefined;
export const paysByUpi = (app: string): boolean => toldTwiceBy({ notice: true, app }) === 'upi';

/** India's banks write "UPI", the payee's "kumar@ybl", or the payment's number of twelve digits. */
const BY_UPI = /(?<![\p{L}\p{N}])(?:UPI|IMPS|VPA|P2[AMP])(?![\p{L}\p{N}])|[\w.-]+@[a-z]{2,}|(?<![\p{L}\p{N}])(?:ref|rrn|utr)[^\d\n]{0,8}\d{12}(?!\d)/iu;
/** Titles that say no more than that money moved. The others ("ATM withdrawal", "Bank fee") say what for. */
const BARE_TITLES: ReadonlySet<string> = new Set(['Outgoing transfer', 'Incoming transfer', 'Bank transfer', 'Account debit', 'Card purchase', 'Card payment', 'Payment', 'Mobile recharge', 'Invoice payment']);
/** Whether an alert says where the money went and the other only that it did: "Kumar Stores", and "Outgoing transfer". */
export const aloneNamesShop = (told: { title: string; transfer: boolean }, other: { title: string }): boolean =>
  !told.transfer && !!told.title.trim() && !STRUCTURAL_TITLES.has(told.title) && !BARE_TITLES.has(told.title) && BARE_TITLES.has(other.title);

/** What one alert says about a payment. The amount and the side are compared before. */
export interface ToldPayment {
  at: number;
  /** When the bank says it was paid, if its text prints the minute. */
  clock?: number;
  /** A notice of an app, not a text message. */
  notice: boolean;
  /** "PayPal". Unknown on rows saved before it was kept. */
  app?: string;
  /** Such a row, looked at as a payment that PayPal may have made and the bank has yet to speak of (booked-payments.ts). */
  nameless?: true;
  title: string;
  /** The person wrote this title. It says nothing against the bank's name for the shop. */
  renamed?: boolean;
  /** The payment service the parser took off the title: "PAYPAL *TARGET" is "Target". */
  processor?: string;
  /** All the alert says. A stored row keeps no message text, only its title. */
  words: string;
  card?: CaptureInstrument;
  /** Money sent, not spent: £50 to Revolut, and Revolut sends the £50 on. */
  transfer: boolean;
  /** The person edited the row, so whether it is a transfer may be their word, not the bank's. */
  edited?: boolean;
  /** Money that left. */
  out?: boolean;
  /** Says that the money reached the one it was sent to (`reachedPayee`). Not known of a stored row. */
  arrived?: boolean;
  /** A UAE or Saudi bank's own app. Beside a text or another such app it is compared by the shop's name alone (dedupe.ts). */
  homeBank: boolean;
  tap?: Tap;
}

/** " paypal europe s a r l zalando ": whole words, without accents or signs. */
const plain = (text: string): string => ` ${text.normalize('NFKD').replace(/\p{M}/gu, '').normalize('NFKC').toLowerCase()
  .split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(' ')} `;
const joined = (text: string): string => plain(text).replace(/ /g, '');

/** An app that is only called "Wallet" or "Mobile Banking" is not named by a line that says those words. */
const EVERYDAY = /^(?:my|the|e|mobile|online|digital|internet|bank|banking|wallet|pay|payments?|money|cash|cards?|credit|debit|finance|accounts?|transfers?|purchase|shop|store)$/;
const saysNothing = (name: string): boolean => STRUCTURAL_TITLES.has(name) ||
  plain(name).replace(/[^\p{L}]/gu, '').length < (UNSPACED_SCRIPT_CHAR.test(name) ? 2 : 3) ||
  plain(name).trim().split(' ').every((word) => EVERYDAY.test(word));

/**
 * "Target" is in "PAYPAL *TARGET", not in "targeted"; "Apple" is not in "Boots
 * with Apple Pay". Korean, Chinese, Japanese and Thai write no spaces.
 */
const names = (words: string, name: string | undefined): boolean => {
  if (!name || saysNothing(name)) return false;
  if (UNSPACED_SCRIPT_CHAR.test(name)) return joined(words).includes(joined(name));
  const line = plain(words);
  return [plain(name), ` ${joined(name)} `].some((said) => line.split(said).slice(1).some((rest) => !/^(?:pay|wallet) /.test(rest)));
};

/**
 * Whether an alert says the payment went through this app: the app stands
 * where the shop is named, "at PAYPAL EUROPE SARL", "MOMO Highlands Coffee".
 * Anywhere else it may be the bank's own name: "Barclays: £5.00 at Boots".
 */
const through = (told: ToldPayment, app: string | undefined): boolean => {
  if (!app || saysNothing(app)) return false;
  if (names(told.title, app) || names(told.processor ?? '', app)) return true;
  const before = told.words.slice(0, Math.max(0, told.words.toLowerCase().indexOf(told.title.toLowerCase())));
  return !/[:\-–—|\n]\s*$/u.test(before) &&
    (UNSPACED_SCRIPT_CHAR.test(app) ? joined(before).endsWith(joined(app)) : plain(before).endsWith(plain(app)));
};

/** Prints a card's digits. Those of an account say nothing about the card. */
const ofCard = ({ card }: ToldPayment): boolean => !!card?.last4 && card.kind !== 'account';

/** The shop, unless all an alert has is the name of an app: "PayPal". */
const shopOf = (told: ToldPayment, other: ToldPayment): string =>
  STRUCTURAL_TITLES.has(told.title) || [told.app, other.app].some((app) => app && joined(app) === joined(told.title)) ? '' : told.title;

/** Best first: one names the other's shop, or only its app, or neither. */
export const NOTICE_COPY_ORDER = ['shop', 'app', 'maybe'] as const;
export type NoticeCopy = (typeof NOTICE_COPY_ORDER)[number];

/** Who sends money for people says so twice: "You sent £200.00 to Maria", and when it is there, "Your £200.00 transfer has arrived". Less than a week, for who sends the same every week. */
const ARRIVES_WITHIN_MS = 5 * 24 * 60 * 60_000;
const ARRIVED = new RegExp('(?<![\\p{L}])(?:arrived|delivered|landed|been received|received your|(?:is|been|was) completed?|angekommen|zugestellt|arrivée?s?|livrée?s?|llegado|llegó|entregad[oa]s?|chegou|chegaram|entregues?|' +
  'arrivat[oi]|consegnat[oi]|aangekomen|dotarł[ayo]?|dostarczon[eoya]|kommit fram|framme|fremme|ankommet|perillä|dorazil[ay]?|doručen[ay]?|megérkezett|a ajuns|έφτασ[ε-ω]+|παραδόθηκ[ε-ω]+|ulaştı|' +
  'доставлен[аоы]?|поступил[аио]?|надійш(?:ов|ла|ли)|доставлен[оі]|telah sampai|telah diterima|sudah sampai|đã đến|imefika|na-?receive na|وصلت?|وصل[تا]?|تم (?:تسليم|استلام))(?![\\p{L}])|届きました|着金|도착|已到账|已到帳|已送达|已送達|ถึงแล้ว|הגיעו?|पहुँच|पहुंच', 'iu');

/** A bank that tells a day later that the money arrived, in words that name nobody: the person says of which payment. */
const DAY_MS = 24 * 60 * 60_000;
const nobodyIn = ({ title }: ToldPayment): boolean => BARE_TITLES.has(title) || STRUCTURAL_TITLES.has(title);
/**
 * "Rs 5000 debited from A/c XX1234 to Ayesha Khan", and an hour later "Rs 5000 has been credited to the beneficiary account": one
 * transfer, told at both ends, by one app or by the texts of one bank.
 */
export function arrivalOf(a: ToldPayment, b: ToldPayment): NoticeCopy | null {
  if (!a.arrived === !b.arrived || !a.out || !b.out) return null;
  const [sent, arrived] = a.arrived ? [b, a] : [a, b];
  const apart = arrived.at - sent.at;
  if (apart < -NOTICE_AND_TEXT_MS || apart > ARRIVES_WITHIN_MS || sent.tap || ofCard(sent)) return null;
  if (!nobodyIn(sent) && !names(arrived.words, sent.title) && !sameShop(sent.title, arrived.title)) return nobodyIn(arrived) && apart <= DAY_MS ? 'maybe' : null;
  const oneApp = !!sent.app && !!arrived.app && joined(sent.app) === joined(arrived.app);
  if (!oneApp && sent.app && arrived.app) return apart <= LATE_TEXT_MS ? 'maybe' : null;
  return oneApp || apart <= LATE_TEXT_MS ? 'app' : 'maybe';
}

/** The notice of an app that pays from a bank account (`TOLD_TWICE`), and what the bank says. */
const bankWordOn = (app: ToldPayment, bank: ToldPayment, apart: number): NoticeCopy | null => {
  const kind = toldTwiceBy(app);
  // What a phone's tap or a card paid at the till was not paid by M-PESA.
  const byCard = ofCard(bank) && !names(bank.words, app.app);
  if (apart > LATE_WORD_MS || bank.tap || (kind === 'service' && byCard) || !compatibleCaptureInstrument(app.card, bank.card)) return null;
  // Cash from a machine and a fee are no payment in an app.
  if (app.title !== bank.title && [app, bank].some(({ title }) => STRUCTURAL_TITLES.has(title) && !BARE_TITLES.has(title))) return null;
  const [shop, other] = [app, bank].map((told) => (BARE_TITLES.has(told.title) ? '' : shopOf(told, told === app ? bank : app)));
  const late = apart > TOLD_TWICE_MS;
  const upi = kind === 'upi' && BY_UPI.test(bank.words);
  if (names(bank.words, shop) || names(app.words, other) || sameShop(shop, other)) return late || (kind === 'upi' && byCard && !upi) ? 'maybe' : 'shop';
  if (late) return null;
  if (!app.transfer && !bank.transfer && through(bank, app.app)) return 'app';
  const says = kind === 'upi' ? upi : kind === 'service' ? app.transfer && bank.transfer : names(bank.words, app.app);
  // Two shops that differ are two payments, or one shop with two names.
  return says && (!shop || !other) ? 'app' : 'maybe';
};

/** Whether the alert `b` tells of the payment `a`, of the same amount and side. `maybe` is for the person to say; null is another payment. */
export function noticeCopy(a: ToldPayment, b: ToldPayment): NoticeCopy | null {
  const apart = alertsApart(a, b);
  // "COSTA COFFEE" in the bank's notice, "THE COSTA" in its text, and both found the same tap: a notice and a text like any other.
  const oneTap = !!a.tap && !!b.tap && !a.tap.waiting && !b.tap.waiting && !anotherTap(a.tap, b.tap);
  if (a.tap && b.tap && !oneTap) {
    // "TfL £1.75" again after 80 seconds: a second ticket, or the wallet's notice posted once more (wallet-tap-pairs.ts).
    // A bank row does not keep the wallet's name for its shop, so there any shop will do.
    return b.tap.waiting && Math.abs(a.tap.at - b.tap.at) <= WALLET_TAP_PAIR_MS && !(a.tap.waiting && otherShop(a.title, b.title)) &&
      (!ofCard(a) || !ofCard(b) || compatibleCaptureInstrument(a.card, b.card)) ? 'maybe' : null;
  }
  // The bank's alert, and eleven minutes later a tap at that shop: a second coffee, or a wallet that tells late.
  if (b.tap?.waiting && !a.tap && b.at - a.at > WALLET_TAP_NAMED_PAIR_MS) {
    return apart <= TOLD_TWICE_MS && sameShop(a.title, b.title) && compatibleCaptureInstrument(a.card, b.card) ? 'maybe' : null;
  }
  if (a.tap?.waiting || b.tap?.waiting) {
    // Whatever is surely the tap's own bank alert has been joined before. Left is "£4.50 to SPOTIFY UK", without card digits.
    return !a.transfer && !b.transfer && apart <= WALLET_TAP_PAIR_MS && !(ofCard(a) && ofCard(b)) ? 'maybe' : null;
  }
  if (!toldTwiceBy(a) !== !toldTwiceBy(b) && !(a.notice && b.notice && !(a.app && b.app))) {
    return toldTwiceBy(a) ? bankWordOn(a, b, apart) : bankWordOn(b, a, apart);
  }
  if (a.notice && b.notice) {
    if (a.homeBank && b.homeBank) return null;
    if (a.app && b.app && joined(a.app) === joined(b.app)) {
      return a.out && b.out && a.transfer && b.transfer && apart <= ARRIVES_WITHIN_MS && ARRIVED.test((a.at <= b.at ? b : a).words) ? 'app' : null;
    }
    if (apart > TWO_NOTICES_MS) return null;
    if (!a.app || !b.app) return 'maybe';
  } else {
    // Two texts are two payments. Beside a notice of an unknown app a text is compared by its title, as ever.
    const notice = a.notice ? a : b;
    if (!notice.notice || !notice.app) return null;
    // The same digits and no other shop, up to an hour apart, and neither has come both ways yet (import-plan.ts).
    if (apart > NOTICE_AND_TEXT_MS) {
      return apart <= LATE_TEXT_MS && !!a.card?.last4 && a.card.last4 === b.card?.last4 && compatibleCaptureInstrument(a.card, b.card) &&
        (a.edited || a.transfer === b.transfer) && (a.renamed || !otherShop(a.title, b.title)) ? 'maybe' : null;
    }
    if (notice.homeBank) return null;
  }
  const viaA = through(b, a.app);
  const viaB = through(a, b.app);
  // A text also speaks of its own bank ("Your Monzo card was used at Tesco"), so there only the shop's own place counts.
  const tells = (told: ToldPayment, via: boolean, shop: string): boolean => names(told.notice || via ? told.words : told.title, shop);
  const [shop, other] = [shopOf(a, b), shopOf(b, a)];
  // Two cards at one till are two payments. A card that charges another one ("CRV*TESCO") is named by it, and the person says.
  const oneCard = compatibleCaptureInstrument(a.card, b.card);
  if (oneCard && (tells(b, viaA, shop) || tells(a, viaB, other) || sameShop(shop, other))) return 'shop';
  if (!a.transfer && !b.transfer && (viaA || viaB)) return oneCard ? 'app' : 'maybe';
  return apart <= TWO_NOTICES_MS ? 'maybe' : null;
}

/** Whether the second alert says the shop's name better: "Zalando" from PayPal, not "PayPal Europe S.a.r.l." from the bank. */
export function saysShopBetter(first: ToldPayment, second: ToldPayment): boolean {
  const [known, better] = [shopOf(first, second), shopOf(second, first)];
  if (!better) return false;
  return !known || ((names(first.words, better) || through(first, second.app)) && !names(second.words, known) && !through(second, first.app));
}
