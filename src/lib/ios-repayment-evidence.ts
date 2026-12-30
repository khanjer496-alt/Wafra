import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

import { MARKETS } from '@/lib/markets';
import type { ParsedSms } from '@/lib/sms-parser';

export type IosRepaymentEvidence = {
  side: 'debit' | 'receipt';
  cardLast4: string;
  issuer?: string;
  fundingLast4?: string;
  fundingBank?: string;
  reference?: string;
  eventTs?: number;
};

// A notification has no attested sender. Only an entire known bank label in
// a header or immediately attached to an endpoint can identify that endpoint.
const banks = MARKETS.flatMap(market => market.banks.map(bank => ({
  currency: market.currency.code,
  name: bank.name,
  alias: new RegExp(`^(?:${bank.re.source})(?: bank)?$`, 'i'),
})));

function bankName(label: string | undefined, currency: string): string | undefined {
  if (!label) return;
  const matches = banks.filter(bank => bank.currency === currency &&
    (bank.name.toLowerCase() === label.toLowerCase() || bank.alias.test(label)));
  return matches.length === 1 ? matches[0].name : undefined;
}

const header = /^(?:from )?([a-z0-9][a-z0-9 ]{0,32}?)(?: alert)? *(?:[:|–-]|\r?\n)\s*/i;
const number = String.raw`(?:[1-9]\d{0,2}(?:,\d{3}){1,4}|[1-9]\d{0,13}|0)(?:\.\d{1,2})?`;
const principal = `(?<currency>AED|SAR) ?(?<amount>${number})`;
// Accept a masked PAN, but never join digits across a mask or lift a full
// account number. Both identifiers must end in exactly four visible digits.
const tail = String.raw` (?:(?:ending(?: in| with)?|no\.?|number) )?(?:(?:\d{4,6})?[x*•]{1,16} ?)?`;
const account = String.raw`(?:(?<bank>[a-z0-9 ]{2,32}?) )?(?:account|acc|a\/c|acct)${tail}(?<fundingLast4>\d{4})`;
const card = String.raw`(?:your )?(?:(?<issuer>[a-z0-9 ]{2,32}?) )?(?:credit|covered) card${tail}(?<cardLast4>\d{4})`;
const debit = `${principal} (?:has been |was )?(?:deducted|debited) from (?:your )?${account} towards? `;
const receipt = `(?:(?:your )?payment of ${principal} (?:has been |was )?received)`;
const destination = '(?:towards?|on|against|for|to)';

// Match the whole alert, including the small set of permitted suffixes.
// Extra movements, fees, conditions, links and security prompts fail closed.
const suffix = String.raw`(?: on (?<date>\d{2}[-/]\d{2}[-/]\d{4})(?: (?<clock>\d{2}:\d{2})(?::(?<seconds>\d{2}))?)?)?` +
  String.raw`(?:\.? (?:avl\.? ?bal|available (?:balance|limit))(?: is(?: now)?|:)? (?<balanceCurrency>AED|SAR) ?${number})?` +
  String.raw`(?:\.? thank you(?: for banking with us)?)?(?:\.? ref(?:erence)?(?: no\.?)?[:#]? (?<ref>[a-z0-9-]{6,32}))?\.?$`;
const debitForms = [
  `${debit}(?:the )?payment of ${card}`,
  `${debit}${card} payment`,
].map(body => new RegExp('^' + body + suffix, 'i'));
const receiptForms = [
  `${receipt} ${destination} ${card}`,
  `(?:we have received (?:your|a)|thank you for your) payment of ${principal} ${destination} ${card}`,
  `${card} has been paid ${principal}`,
].map(body => new RegExp('^' + body + `(?: from your ${account})?` + suffix, 'i'));

/** A bank date alone never becomes a fabricated midnight event timestamp. */
function eventTime(fields: Record<string, string>, parsed: ParsedSms, observedAt: number): number | null | undefined {
  if (!fields.date) return parsed.date ? null : undefined;
  const [day, month, year] = fields.date.split(/[/-]/);
  const iso = `${year}-${month}-${day}`;
  if (iso !== parsed.date) return null;
  // The supported domestic banks use Gulf Standard Time or Arabia Standard
  // Time throughout the year. The phone itself may be travelling.
  const offset = parsed.currency === 'AED' ? 4 : 3;
  const local = `${iso}T${fields.clock ?? '00:00'}:${fields.seconds ?? '00'}`;
  const date = new Date(local + 'Z');
  const ts = date.getTime() - offset * 3_600_000;
  if (!Number.isFinite(ts) || ts < 0 || ts > observedAt || date.toISOString().slice(0, 19) !== local) return null;
  return fields.clock ? ts : undefined;
}

/**
 * Corroborate a completed repayment while the alert is still available.
 * The caller must resolve each endpoint uniquely against saved accounts and
 * check for duplicate observations before applying any ledger mutation.
 */
export function iosRepaymentEvidence(
  text: string, parsed: ParsedSms, observedAt: number,
): IosRepaymentEvidence | null {
  if (typeof text !== 'string' || !text || text.length > 768 || !Number.isSafeInteger(observedAt) || observedAt <= 0 ||
      !parsed.transferHint || parsed.bestEffort || parsed.learnedFormatId || parsed.paymentFlowSide ||
      parsed.originalCurrency || parsed.fxSource || !Number.isSafeInteger(parsed.amountFils) || parsed.amountFils <= 0 ||
      parsed.card?.kind !== 'credit' || (parsed.kind !== 'cardPayment' && parsed.kind !== 'transaction')) return null;

  // ADCB's "debited ... towards Credit Card ... payment" arrives as a
  // transfer transaction. Only the debit grammar below may qualify it.
  const side = parsed.kind === 'transaction' ? 'debit' : parsed.cardPaymentSide;
  if (!side || (side === 'debit' && parsed.type !== 'expense') ||
      (parsed.cardPaymentSide && parsed.cardPaymentSide !== side)) return null;

  const message = text.trim().replace(/[ \t]+/g, ' ');
  const prefix = header.exec(message);
  const origin = bankName(prefix?.[1], parsed.currency);
  if (prefix && !origin) return null;
  const body = message.slice(prefix?.[0].length ?? 0).replace(/\s+/g, ' ')
    .replace(/^(?:dear (?:customer|cardholder),|thank you\.) /i, '');
  const forms = side === 'debit' ? debitForms : receiptForms;
  const fields = forms.find(form => form.test(body))?.exec(body)?.groups;
  if (!fields || fields.cardLast4 !== parsed.card.last4 || fields.currency.toUpperCase() !== parsed.currency ||
      (fields.balanceCurrency && fields.balanceCurrency.toUpperCase() !== parsed.currency)) return null;
  const [whole, fraction = ''] = fields.amount.replace(/,/g, '').split('.');
  if (Number(whole + fraction.padEnd(2, '0')) !== parsed.amountFils) return null;

  const eventTs = eventTime(fields, parsed, observedAt);
  if (eventTs === null) return null;
  const namedIssuer = bankName(fields.issuer, parsed.currency);
  const namedBank = bankName(fields.bank, parsed.currency);
  if ((fields.issuer && !namedIssuer) || (fields.bank && !namedBank)) return null;
  const issuer = namedIssuer ?? (side === 'receipt' ? origin : undefined);
  const fundingBank = namedBank ?? (side === 'debit' ? origin : undefined);
  const reportingBank = side === 'debit' ? fundingBank : issuer;
  if (!reportingBank || (origin && reportingBank !== origin) ||
      (parsed.bankHint && parsed.bankHint !== (issuer ?? fundingBank))) return null;

  // Keep only a digest of a labelled, independently parsed alphanumeric
  // reference. Account numbers and arbitrary trailing text cannot be refs.
  let reference: string | undefined;
  if (fields.ref) {
    const ref = fields.ref.toUpperCase();
    if (ref !== parsed.reference?.toUpperCase() || !/[A-Z]/.test(ref) || !/\d/.test(ref) ||
        /^(?:X+\d+|[A-Z]{2}\d{2}[A-Z0-9]{10,})$|\d{12}|OTP|REFUND|REVERSED|PENDING/.test(ref)) return null;
    reference = bytesToHex(sha256(utf8ToBytes(`wafra-ios-repayment-v1\0${ref}`)));
  }
  return {
    side, cardLast4: fields.cardLast4,
    ...(issuer ? { issuer } : {}),
    ...(fields.fundingLast4 ? { fundingLast4: fields.fundingLast4 } : {}),
    ...(fundingBank ? { fundingBank } : {}),
    ...(reference ? { reference } : {}),
    ...(eventTs === undefined ? {} : { eventTs }),
  };
}
