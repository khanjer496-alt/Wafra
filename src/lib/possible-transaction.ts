/**
 * "Never miss": a bank or wallet message that the rules could not book, but
 * that states a money-like figure, reaches the person as a "Possible
 * transaction" in Review instead of vanishing.
 *
 * This module only decides WHETHER such a message is shown, and what to
 * propose on its card (which figure, which way, which payee). It never posts:
 * the person confirms, and only that confirmation can teach the sender's
 * format (private-alert-formats.ts, status 'taught').
 *
 * The non-transaction filters are the parser's own (nonPostingReason, the
 * best-effort wording guard, the link and personal-chat guards). The few
 * extra refusals below only keep codes, requests and fraud lures out of
 * Review; they never make anything postable.
 */
import { hasUniversalInstitutionSender } from '@/lib/alert-institution-grammars';
import { POSSIBLE_TRANSACTION_MAX_TEXT } from '@/lib/alert-review-tray';
import { isBnplProviderSource } from '@/lib/bnpl-providers';
import { isUnpostedCardBalanceClaim } from '@/lib/principal-posting-guards';
import {
  hasLinkFromUnregisteredSender, hasNonCompletedWording, isNotAutoPostableMoney, isRegisteredAlertSender,
} from '@/lib/best-effort-autopost';
import { dateOrderForCountry } from '@/lib/country';
import { ledgerCurrencyForCountry } from '@/lib/country-currency';
import { AN_APP, hasGenericBankAlertContext, hasPersonalMessagePrefix, isToldElsewhere, shouldTryUniversalPosting, withToldSide } from '@/lib/launch-alert-parser';
import { ledgerMoneySpec } from '@/lib/ledger-money';
import { detectLaunchMarketFromAlert, detectLaunchMarketFromSender } from '@/lib/markets';
import { sanitizeUniversalReviewEvent } from '@/lib/generic-review-entry';
import { nonPostingReason } from '@/lib/sms-parser';
import { extractUniversalMoney } from '@/lib/universal-money';
import { ambiguousReceiptSide, signedReceiptSide, inspectUniversalBankEvent } from '@/lib/universal-parser';
import {
  missingUniversalField,
  type UniversalBankEvent, type UniversalField, type UniversalMoney, type UniversalMoneyObservation,
  type UniversalMoneyRole, type UniversalParseContext,
} from '@/lib/universal-types';
import { withoutGeneralNotes } from '@/lib/stated-outcome';
import { withoutAdvice } from '@/lib/world-alert-doubt';

/** A character range of the message (the same shape the parser's spans use). */
export interface SourceSpan { start: number; end: number }

export interface PossibleTransactionContext {
  /** The ledger's currency, which may resolve a shared symbol ("$", "Rs", "دينار") for the proposal only. */
  ledgerCurrency?: string | null;
  country?: string | null;
  channel?: string;
  /** Android only: the notification came from a bank or verified finance app. */
  financeApp?: boolean;
  /**
   * 'header' (Android SMS): a sender is an operator-registered address, so an
   * alphanumeric one is a business. 'contact' (iPhone): Messages names people
   * by their contact name, so only a known institution or a short code is a
   * bank-looking sender, and anyone else's text needs bank words of its own.
   */
  senderTrust?: 'header' | 'contact';
  /**
   * This sender's own running balances already proved which figure of this
   * layout is the amount (template-induction.ts). That is bank context in any
   * language; every code, promotion, link and chat refusal still applies.
   */
  balanceProven?: boolean;
  /** When the message arrived, to tell a payment announced for a later day. */
  observedAt?: number;
}

export interface PossibleAmount {
  /** Index into the money reader's observations; the same id the teaching engine uses. */
  id: string;
  span: SourceSpan;
  role: UniversalMoneyRole;
  /** The stated money, or the one reading of a shared symbol in the ledger's currency. */
  money: UniversalMoney | null;
  /** True when the currency came from the ledger, not from the text. */
  currencyAssumed: boolean;
  /** The text wrote this figure with a minus sign: money left. */
  negative?: true;
}

export interface PossibleReading {
  amounts: PossibleAmount[];
  /** The proposed principal, when one figure is the transaction. */
  amountId: string | null;
  direction: 'debit' | 'credit' | 'unknown';
  merchant: { span: SourceSpan; value: string } | null;
  date: string | null;
  instrument: UniversalBankEvent['instrument'];
  family: UniversalBankEvent['family'];
  /** The parser's own posting status; failed and future never show. */
  status: UniversalBankEvent['status'];
  ignored: boolean;
}

const PRINCIPAL_ROLES: readonly UniversalMoneyRole[] = ['transaction', 'unknown', 'fee'];
const SECONDARY_ROLES: readonly UniversalMoneyRole[] = ['balance', 'credit-limit', 'statement-total', 'minimum-due', 'bill-due'];

/**
 * Security codes in the languages the worldwide eval covers. A code word plus
 * a bare 4–8 digit number is a challenge, never a movement. Reference,
 * approval and authorisation codes on a completed alert are not challenges.
 */
const CODE_WORD = /(?<![\p{L}\p{N}])(?:otp|pin|passcode|password|has[łl]o|heslo|lozinka|jelsz[óo]|codes?|codice|c[óo]digo|kod(?:u|unuz|um)?|код\p{L}*|κωδικ\p{L}*|parola|[şs]ifre\p{L}*|contrase[ñn]a|senha|wachtwoord|kennwort|رمز|كود|كلمة\s+(?:السر|المرور)|कोड|ओटीपी)(?![\p{L}\p{N}])/iu;
const BENIGN_CODE = /(?<![\p{L}\p{N}])(?:(?:auth(?:ori[sz]ation)?|approval|confirmation|transaction|txn|ref(?:erence)?|promo|discount|swift|sort|branch|postal|zip|merchant|terminal|mcc|bic)\s+codes?|i[şs]lem\s+kodu|chip\s+(?:and|&)\s+pin)(?![\p{L}\p{N}])/giu;
const BARE_CODE = /(?<![\p{L}\p{N}.,*•xX])\d{4,8}(?![\p{L}\p{N}]|[.,]\d)/gu;

/** Dates and times are not codes: "01/11/2026", "01 Nov 2026", "10:42". */
const DATE_OR_TIME = /\d{1,4}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}\s+\p{L}{3,9}\.?,?\s+\d{4}|\p{L}{3,9}\.?\s+\d{1,2},?\s+\d{4}|\d{1,2}:\d{2}(?::\d{2})?/gu;
const hasSecurityCode = (source: string, amounts: readonly SourceSpan[]): boolean => {
  const text = withoutAdvice(source).replace(BENIGN_CODE, (match) => ' '.repeat(match.length))
    .replace(DATE_OR_TIME, (match) => ' '.repeat(match.length));
  if (!CODE_WORD.test(text) && !/(?<![\p{L}\p{N}])(?:TAN|mTAN|pushTAN)(?![\p{L}\p{N}])/u.test(text)) return false;
  return [...text.matchAll(BARE_CODE)].some((match) => {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    return !amounts.some((span) => span.start < end && span.end > start);
  });
};

/**
 * Requests, offers, future debits, pending holds and failures the shared
 * wording guard does not yet read in every language. These keep a message out
 * of Review only; they never decide posting, which has its own guards.
 */
const NOT_YET_MOVED = /(?<![\p{L}\p{N}])(?:request(?:ed|s)?|requesting|betaalverzoek|verzoek|stuurt\s+je|betaal\s+via|pay\s+(?:now|via|here)|solicit(?:a|ud|ado|ó|ou)|demande|anfrage|richiesta|pro[śs]ba|talep\p{L}*|m[öo]chte|te\s+cobrando|cobran[çc]a|venmo\s+me|can\s+(?:u|you)\s+(?:send|pay|venmo|transfer)|please\s+(?:pay|deposit|transfer|send)|seront|sera\s+(?:d[ée]bit|pr[ée]lev)|(?<!solde\s)en\s+cours(?!\s*:)|in\s+attesa|in\s+sospeso|pendiente|en\s+proceso|ausstehend|vorgemerkt|reservierung|in\s+behandeling|bekle\p{L}*|oczekuj\p{L}*|zostanie|aguardando|under\s+process|ser[áã]o?\s+(?:debitad|cobrad|cargad)|se\s+cargar[áa]|will\s+(?:now\s+)?(?:be\s+)?(?:made|taken|charged|debited|credited|deducted|deposited|paid|processed|sent|transferred|collected|take|charge|debit|deduct|collect)|due\s+(?:on|by)|سيتم|loan|prêt|pret\s+(?:personnel|immobilier|auto|conso\p{L}*)|pr[ée]stamo|prestito|kredit(?:angebot)?|lening|pre-?approved|pr[ée]-?accord[ée]e?|preaprobad[oa]|qualify|you\s+are\s+eligible|(?:purchases|spend(?:ing)?|limit|borrow|cashback|loan)\s+(?:of\s+)?up\s+to|could\s*n['’]?o?t|unable\s+to|unsuccessful|failed|(?<!cashback\s)returned(?!\s+goods)|rejected|no\s+(?:se\s+)?pudo|rechaz\p{L}*|fallid[ao]|n[ãa]o\s+foi\s+poss[íi]vel|recusad[ao]|kunde\s+inte|misslyckades|abgelehnt|fehlgeschlagen|nicht\s+(?:m[öo]glich|ausgef[üu]hrt|durchgef[üu]hrt)|[ée]chou[ée]e?|refus[ée]e?|rifiutat[oa]|non\s+(?:riuscit|eseguit)\p{L}*|mislukt|geweigerd|ba[şs]ar[ıi]s[ıi]z|reddedil\p{L}*|odrzucon\p{L}*|nieudan\p{L}*|не\s+удалось|отклонен\p{L}*|umeshindwa|haikufanikiwa|gagal|ditolak|extrato|relev[ée]|kontoauszug|estado\s+de\s+cuenta|estratto\s+conto|afschrift|montante\s+a\s+pagar|minimum\s+(?:amount\s+)?due|reply\s+stop|today\s+only|has\s+shipped|erwartet|voraussichtlich|verwacht|previst[oa]|pr[ée]vue?s?|ll[ée]vate|de\s+regalo|fee\s+(?:is\s+)?required|pay\s+at)(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])dial\s+\*\d|لم\s+(?:ينجح|يتم|تتم)|فشل|مرفوض|تم\s+رفض|取り?消|承認待ち|予定|保留|できませんでした|失败|失敗|待处理|活动|실패|거절|취소|예정|하세요|본인\s*아닐/iu;
/** "Akaun anda baki RM2,145.30": a balance word right before every figure. */
const BALANCE_WORD = /(?:baki|salio|saldo|solde|kontostand|bakiye|balans|balance|bal|avl|available|disponible|verf[üu]gbar|dispon[íi]vel|доступно|остаток|رصيد\p{L}*|बैलेंस|残高|잔액|余额)\s*[:.]?\s*(?:\p{L}{1,12}\s*[:.]?\s*){0,2}$/iu;

/**
 * A fraud lure tells the reader to call or reply if it "wasn't them". Banks
 * write this too, so it only refuses a message with no issuer of its own:
 * no sender (or a phone number) and no own masked card or account tail.
 */
const NOT_YOU_PROMPT = /본인\s*아닐|(?<![\p{L}\p{N}])(?:if\s+(?:this|it)\s+(?:was|is)\s*n['’]?o?t\s+you|if\s+(?:this|it)\s+wasn['’]t\s+you|if\s+you\s+did\s*n['’]?o?t|not\s+you\s*\?|si\s+vous\s+n['’]?(?:en\s+)?(?:avez|[êe]tes)(?![\p{L}])|si\s+non\s+autoris|si\s+no\s+(?:fuiste|reconoce|realiz)|wenn\s+sie\s+(?:das|dies)\s+nicht|se\s+non\s+(?:sei|hai|riconosci)|als\s+u\s+dit\s+niet|e[ğg]er\s+(?:siz|bu\s+i[şs]lem)|je[śs]li\s+to\s+nie)/iu;
const OWN_TAIL = /(?:[*xX•·]{2,}\s?\d{3,4}|(?<![\p{L}\p{N}*])\*\d{4}|(?:ending(?:\s+in)?|ends\s+with|terminant\s+par|terminaci[óo]n|final|endet\s+auf|biten|ko[ńn]cz[aą]c\p{L}*)\s*:?\s*\d{3,4})(?!\d)/iu;
const PHONE_SENDER = /^\+?\d[\d\s-]{6,}$/u;
/** The text names a masked card or account tail ("****4821", "*4821", "se terminant par 4821"). */
export const namesMaskedTail = (source: string): boolean => OWN_TAIL.test(source);

/** A bank or wallet word in the text: an issuer, a rail, a wallet or an account. */
const BANK_WORD = /(?<![\p{L}\p{N}])(?:\p{L}*bank\p{L}*|banco|banque|banca|wallet|carteira|billetera|account|acct|a\/c|conta|cuenta|compte|konto|rekening|hesab\p{L}*|kart\p{L}*|card|carte|carta|tarjeta|cart[ãa]o|karte|pix|spei|upi|imps|neft|instapay|benefitpay|zelle|interac|venmo|paypal|gcash|maya|m-?pesa|jazzcash|easypaisa|kaspi|blik|bizum|tikkie|satispay|lydia|revolut|monzo|n26|bunq|nubank|fawran|wamd|cliq|paynow|osko|حساب\p{L}*|بطاق\p{L}*|محفظ\p{L}*|खात\p{L}*)(?![\p{L}\p{N}])/iu;

const SHORT_CODE = /^\d{3,6}$/u;
/** A sender whose own name says bank or wallet ("MONZO", "VM-HDFCBK", "JazzCash"). */
const WALLET_SENDER = /bank|bk$|pay|cash|wallet|money|monzo|revolut|starling|n26|bunq|nubank|kaspi|wise|venmo|zelle|lydia|satispay|tikkie|bizum|mpesa|gcash/iu;
const isBankLookingSender = (sender: string, trust: 'header' | 'contact'): boolean =>
  !!sender && (hasUniversalInstitutionSender(sender) || detectLaunchMarketFromSender(sender) !== null ||
    (trust === 'contact' ? SHORT_CODE.test(sender) : isRegisteredAlertSender(sender)));

const resolveMoney = (field: UniversalField<UniversalMoney>, preferred: readonly string[]):
  { money: UniversalMoney | null; assumed: boolean } => {
  if (field.evidence === 'explicit' && field.value) return { money: field.value, assumed: false };
  // A shared symbol ("$", "Rs", "BD", "دينار") reads several ways. The
  // ledger's own currency is offered as a proposal the person can see.
  for (const currency of preferred) {
    const match = field.alternatives.find((value) => value.currency === currency);
    if (match) return { money: match, assumed: true };
  }
  return { money: null, assumed: false };
};

const positive = (money: UniversalMoney | null): money is UniversalMoney =>
  !!money && /^[1-9]\d{0,15}$/.test(money.minorUnits) && Number.isSafeInteger(Number(money.minorUnits)) &&
  ledgerMoneySpec(money.currency)?.exponent === money.exponent;

/** A word for money that other countries share, as it is meant where the reader lives: "824元" in Taiwan, "400 درهم" in Morocco. */
const CALLED_AT_HOME: Readonly<Record<string, UniversalParseContext['currencyAliases']>> = {
  TW: { '元': ['TWD'] }, HK: { '元': ['HKD'] }, MO: { '元': ['MOP'] }, MA: { 'درهم': ['MAD'], 'دراهم': ['MAD'] },
  QA: { 'ريال': ['QAR'] }, OM: { 'ريال': ['OMR'] }, YE: { 'ريال': ['YER'] }, KW: { 'دينار': ['KWD'] }, BH: { 'دينار': ['BHD'] }, JO: { 'دينار': ['JOD'] },
  IQ: { 'دينار': ['IQD'] }, LY: { 'دينار': ['LYD'] }, TN: { 'دينار': ['TND'] }, DZ: { 'دينار': ['DZD'] },
};
/**
 * The money reader, with the person's own country conventions where that
 * country has a market pack ("BD 15.000" in Bahrain). Never aliases guessed
 * from the ledger: those are a proposal below, marked as assumed.
 */
const readMoney = (source: string, country: string | null, dateOrder: UniversalParseContext['dateOrder']) => {
  const currencyAliases = country ? CALLED_AT_HOME[country] : undefined;
  if (country && /^[A-Z]{2}$/.test(country)) {
    try { return extractUniversalMoney(source, { dateOrder, currencyAliases, moneyMarket: country as UniversalParseContext['moneyMarket'] }); }
    catch { /* no pack for this country: the worldwide reading below */ }
  }
  return extractUniversalMoney(source, { dateOrder, currencyAliases });
};

/**
 * A figure written with the ledger currency's own decimals ("100.000" for a
 * three-decimal dinar, "750.00" for rupees) in a message whose currency word
 * the reader does not know yet. Offered only when nothing else is, always as
 * an assumed currency the person sees before adding. Dates, times, phone
 * numbers and masked tails never match: they are fenced by digits or by
 * other separators.
 */
const LOOSE_FIGURE = /(?<![\p{N}/:*•xX-])(?<!\p{N}[.,])(\d{1,3}(?:([,. \u00A0])\d{3})*|\d+)([.,])(\d{2,3})(?![\p{N}]|[.,/:-]\d)/gu;
const looseFigures = (source: string, ledgerCurrency: string | null): PossibleAmount[] => {
  const spec = ledgerCurrency ? ledgerMoneySpec(ledgerCurrency) : null;
  // Only a message that says money moved; a bare "31.10" is a date or a rate.
  if (!spec || spec.exponent === 0 || !shouldTryUniversalPosting(source, '')) return [];
  const out: PossibleAmount[] = [];
  for (const match of source.matchAll(LOOSE_FIGURE)) {
    const [whole, integer, group, decimal, fraction] = match;
    if (fraction.length !== spec.exponent || (group && group === decimal)) continue;
    // "31.10." or "09.10" read as a day and month, never as money.
    const day = Number(integer);
    if (!group && fraction.length === 2 && decimal === '.' && day >= 1 && day <= 31 &&
      Number(fraction) >= 1 && Number(fraction) <= 12) continue;
    const digits = `${integer.replace(/[,. \u00A0]/gu, '')}${fraction}`.replace(/^0+(?=\d)/u, '');
    const start = match.index ?? 0;
    out.push({ id: `figure-${start}`, span: { start, end: start + whole.length }, role: 'unknown',
      money: { currency: spec.currency, minorUnits: digits, exponent: spec.exponent }, currencyAssumed: true });
  }
  return out.filter((amount) => positive(amount.money));
};

/**
 * Some wallet receipts put a space after the grouping comma in BOTH the
 * transfer and its new balance ("5, 000" and "10, 500"). The regular reader
 * deliberately refuses that punctuation. For a suggestion only, check that
 * removing the two spaces produces the same exact values, units and roles
 * already identified by the scanner. Keep the original spans for the card.
 */
function repeatedGrouping(source: string, extracted: ReturnType<typeof readMoney>,
  country: string | null, dateOrder: UniversalParseContext['dateOrder']): PossibleAmount[] {
  const { observations, draft } = extracted;
  if (observations.length !== 2 || draft.candidates.length !== 2 ||
    observations[0].role !== 'transaction' || observations[1].role !== 'balance' ||
    draft.candidates[0].currency !== draft.candidates[1].currency) return [];
  let compact = source;
  for (let i = 1; i >= 0; i--) {
    const candidate = draft.candidates[i];
    const { field } = observations[i];
    const { start, end } = candidate.span;
    if (!candidate.currency || candidate.ambiguities.length || candidate.interpretations.length !== 1 ||
      !field.issues.includes('malformed-money-token') || field.spans.length !== 1 ||
      field.spans[0].start !== start || field.spans[0].end !== end) return [];
    const token = source.slice(start, end);
    if (!/^[\p{L}\p{Sc}]{1,5} ?[1-9]\d{0,2}, \d{3}$/u.test(token)) return [];
    compact = compact.slice(0, start) + token.replace(', ', ',') + compact.slice(end);
  }
  const verified = readMoney(compact, country, dateOrder).observations;
  if (verified.length !== 2) return [];
  const amounts: PossibleAmount[] = [];
  for (const [i, { role, field }] of verified.entries()) {
    const { currency, minorUnits, span } = draft.candidates[i];
    if (role !== observations[i].role || field.evidence !== 'explicit' || !positive(field.value) ||
      field.value.currency !== currency || field.value.minorUnits !== minorUnits ||
      field.spans.length !== 1 || field.spans[0].start !== span.start - i ||
      field.spans[0].end !== span.end - i - 1) return [];
    amounts.push({ id: 'grouped-' + i, span, role, money: field.value, currencyAssumed: false });
  }
  return amounts;
}

/** The figures on the card, in text order, each tappable. Ephemeral; never stored. */
export function readPossibleTransaction(source: string, sender: string | null,
  context: PossibleTransactionContext = {}): PossibleReading | null {
  if (typeof source !== 'string' || !source.trim() || source.length > POSSIBLE_TRANSACTION_MAX_TEXT) return null;
  const country = context.country ?? null;
  const dateOrder = dateOrderForCountry(country) ?? undefined;
  const ledgerCurrency = typeof context.ledgerCurrency === 'string' && /^[A-Z]{3}$/.test(context.ledgerCurrency)
    ? context.ledgerCurrency : null;
  const preferred = [...new Set([ledgerCurrency, ledgerCurrencyForCountry(country)]
    .filter((value): value is string => typeof value === 'string'))];
  const extracted = readMoney(source, country, dateOrder);
  let amounts: PossibleAmount[] = [];
  extracted.observations.forEach((observation, index) => {
    const span = observation.field.spans[0];
    if (!span || observation.field.issues.includes('aggregate-money-field')) return;
    const resolved = resolveMoney(observation.field, preferred);
    const negative = !!resolved.money && resolved.money.minorUnits.startsWith('-');
    const money = resolved.money && negative ? { ...resolved.money, minorUnits: resolved.money.minorUnits.slice(1) } : resolved.money;
    if (!positive(money)) return;
    amounts.push({ id: `money-${index}`, span: { start: span.start, end: span.end }, role: observation.role,
      money, currencyAssumed: resolved.assumed, ...(negative ? { negative: true as const } : {}) });
  });
  if (!amounts.length && source.includes(', ')) amounts = repeatedGrouping(source, extracted, country, dateOrder);
  if (!amounts.some((amount) => PRINCIPAL_ROLES.includes(amount.role)) &&
    !extracted.observations.some((observation) => observation.field.spans.length > 0)) {
    amounts = looseFigures(source, ledgerCurrency);
  }
  amounts.sort((a, b) => a.span.start - b.span.start);
  const principals = amounts.filter((amount) => PRINCIPAL_ROLES.includes(amount.role));
  if (principals.length === 0) return null;
  // "£20.00 was sent to you by Alex": the card must not propose that the reader paid.
  const event = withToldSide(inspectUniversalBankEvent(source, { sender: sender ?? undefined, dateOrder }), source, sender ?? '', country);
  const parsedPrincipal = event.amount.evidence === 'explicit' && event.amount.value
    ? principals.find((amount) => amount.money!.currency === event.amount.value!.currency &&
      amount.money!.minorUnits === event.amount.value!.minorUnits.replace(/^-/u, '')) ?? null
    : null;
  const transactions = principals.filter((amount) => amount.role === 'transaction');
  const single = parsedPrincipal ?? (transactions.length === 1 ? transactions[0]
    : principals.length === 1 ? principals[0] : null);
  // A currency the text does not name ("$23.450" on a USD ledger: grouping or
  // decimals?) is never pre-selected for one tap; the person picks it.
  const proposed = single && !single.currencyAssumed ? single : null;
  const merchantSpan = event.merchant.evidence === 'explicit' && event.merchant.value ? event.merchant.spans[0] : undefined;
  const merchantValue = merchantSpan ? source.slice(merchantSpan.start, merchantSpan.end).trim() : '';
  const merchantAt = merchantValue ? source.indexOf(merchantValue) : -1;
  const merchant = merchantAt >= 0 && merchantAt === source.lastIndexOf(merchantValue)
    ? { span: { start: merchantAt, end: merchantAt + merchantValue.length }, value: merchantValue } : null;
  const direction = ambiguousReceiptSide(source, event) ? 'unknown'
    : event.direction === 'debit' || event.direction === 'credit' ? event.direction
      : signedReceiptSide(extracted.draft.normalizedText, event) ?? (single?.negative ? 'debit' : 'unknown');
  return {
    amounts,
    amountId: proposed?.id ?? null,
    direction,
    merchant,
    date: event.transactionDate.evidence === 'explicit' ? event.transactionDate.value : null,
    instrument: event.instrument,
    family: event.family,
    status: event.status,
    ignored: event.issues.includes('unsettled-credit-not-posting'),
  };
}

/**
 * The wording-level non-transaction filters, shared by the Possible-
 * transaction gate and by learned-format auto-add: the parser's own
 * (nonPostingReason, the best-effort wording guard, links from unregistered
 * senders, personal chat) and the code/request/failure words above.
 */
export function possibleTransactionRefusal(source: string, sender: string | null,
  context: Pick<PossibleTransactionContext, 'country' | 'financeApp'> = {}, amountSpans?: readonly SourceSpan[]): boolean {
  const from = sender?.trim() ?? '';
  // Test warning words and links in their ASCII form. Fold only full-width
  // ASCII characters so the amount spans keep pointing into the same text.
  if (/[！-～]/u.test(source)) source = source.replace(/[！-～]/gu, ch => ch.normalize('NFKC'));
  source = withoutGeneralNotes(source);
  // A BNPL provider restating the bank's charge, and a card balance that has
  // not posted, are refused on purpose by the capture policy.
  if (isBnplProviderSource(from) || isUnpostedCardBalanceClaim(source)) return true;
  if (nonPostingReason(source) || hasNonCompletedWording(source, context.country ?? null, from) ||
    isNotAutoPostableMoney(source) || hasLinkFromUnregisteredSender(source, from) ||
    hasPersonalMessagePrefix(source, context.financeApp ? AN_APP : from) || NOT_YET_MOVED.test(source)) return true;
  const spans = amountSpans ?? extractUniversalMoney(source).observations.flatMap((observation) => observation.field.spans);
  return hasSecurityCode(source, spans);
}

/**
 * Whether a refused message is shown as a Possible transaction. The caller
 * has already established that no rule booked it and that it is not a
 * decline, a promotion or a declared non-financial notice.
 */
export function admitPossibleTransaction(source: string, sender: string | null,
  context: PossibleTransactionContext = {}): PossibleReading | null {
  const reading = readPossibleTransaction(source, sender, context);
  if (!reading) return null;
  const from = sender?.trim() ?? '';
  // UAE and Saudi alerts keep their launch-tested parser and Review as they are. "400 درهم" in Morocco and "24 ريال" in Qatar are none.
  const elsewhere = !!context.ledgerCurrency && !/^(?:AED|SAR)$/.test(context.ledgerCurrency) && !!context.country && !/^(?:AE|SA)$/.test(context.country);
  if ((!elsewhere && detectLaunchMarketFromAlert(source, from)) || detectLaunchMarketFromSender(from)) return null;
  if (isToldElsewhere(source, from, context.observedAt) || possibleTransactionRefusal(source, from, context, reading.amounts.map((amount) => amount.span))) return null;
  // The parser's own reading: failed and future notices, repayments of a
  // card, and held credits (Review keeps those as information) are not
  // possible transactions.
  if (reading.ignored || reading.status === 'failed' || reading.status === 'future' ||
    reading.family === 'card-payment') return null;
  const principals = reading.amounts.filter((amount) => PRINCIPAL_ROLES.includes(amount.role));
  if (principals.every((amount) => BALANCE_WORD.test(source.slice(Math.max(0, amount.span.start - 32), amount.span.start)))) return null;
  // Balance-only and statement notices: no figure is a movement. A movement
  // alert leads with the movement; one that leads with a balance and only
  // then names figures the reader cannot place ("Available funds £1,154.33",
  // "below your $100.00 alert") is a balance notice.
  if (reading.amounts.every((amount) => SECONDARY_ROLES.includes(amount.role))) return null;
  if (SECONDARY_ROLES.includes(reading.amounts[0].role) &&
    !reading.amounts.some((amount) => amount.role === 'transaction')) return null;
  if (['statement', 'balance', 'authentication', 'bill'].includes(reading.family)) return null;
  // Who sent it: a bank-looking sender or app, or bank context in the text.
  const ownTail = OWN_TAIL.test(source);
  const trust = context.senderTrust ?? 'header';
  // A known institution or a finance app is a bank by itself. Any other
  // business header (a shop, a courier) needs bank words in its text too,
  // unless the text says money moved ("£4.35 at Pret" from MONZO).
  const institution = hasUniversalInstitutionSender(from) || context.financeApp === true;
  const bankSender = institution || (isBankLookingSender(from, trust) &&
    (hasGenericBankAlertContext(source, from) || BANK_WORD.test(source) || OWN_TAIL.test(source) ||
      shouldTryUniversalPosting(source, '') || WALLET_SENDER.test(from) || /^[^\p{L}]*\p{Sc}\s?\d/u.test(source) ||
      reading.amounts.some((amount) => amount.negative)));
  // iPhone History has no sender: a posting verb ("bezahlt", "Hai pagato")
  // is the text's own claim that money moved.
  const bankBody = hasGenericBankAlertContext(source, from) || BANK_WORD.test(source) || ownTail ||
    (!from && shouldTryUniversalPosting(source, ''));
  if (!bankSender && !bankBody && context.balanceProven !== true) return null;
  const unaccountable = !from || PHONE_SENDER.test(from) || (trust === 'contact' && !bankSender);
  if (unaccountable && !ownTail && NOT_YOU_PROMPT.test(source)) return null;
  return reading;
}

const moneyField = (money: UniversalMoney | null, alternatives: UniversalMoney[] = []): UniversalField<UniversalMoney> =>
  money ? { value: money, evidence: 'explicit', spans: [], alternatives: [], issues: [] }
    : alternatives.length ? { value: null, evidence: 'ambiguous', spans: [], alternatives, issues: [] }
      : missingUniversalField();

/**
 * The structured Review event for a Possible transaction. Money is only the
 * figures the text states; when no single figure is the principal the event
 * offers them all and the person chooses. Status and direction stay
 * 'unknown': only the person says it completed, and which way.
 */
export function possibleTransactionEvent(reading: PossibleReading, prior?: UniversalBankEvent | null): UniversalBankEvent {
  // A learned-format or on-device-model reading already proved its money
  // against this text; it stays exactly as it was (a pre-fill), and only the
  // message is added beside it.
  if (prior && prior.decision === 'review' && (prior.issues.includes('ai-proposed') || prior.issues.includes('learned-format')) &&
    sanitizeUniversalReviewEvent(prior)) return prior;
  const principals = reading.amounts.filter((amount) => PRINCIPAL_ROLES.includes(amount.role));
  const proposed = principals.find((amount) => amount.id === reading.amountId) ?? null;
  const unique = new Map(principals.map((amount) => [`${amount.money!.currency}:${amount.money!.minorUnits}`, amount.money!]));
  const observations: UniversalMoneyObservation[] = reading.amounts.map((amount) => ({
    role: amount.role, field: moneyField(amount.money),
  }));
  const priorUsable = prior && prior.decision === 'review' ? prior : null;
  return {
    version: 1,
    decision: 'review',
    family: priorUsable && priorUsable.family !== 'unknown' ? priorUsable.family
      : ['purchase', 'transfer', 'cash-withdrawal', 'refund', 'fee', 'utility', 'recurring-payment'].includes(reading.family)
        ? reading.family : 'unknown',
    status: 'unknown',
    // The card proposes a direction from the text; the stored question stays
    // open so the person's answer, either way, is the one that counts.
    direction: 'unknown',
    amount: proposed && unique.size === 1 ? moneyField(proposed.money) : moneyField(null, [...unique.values()]),
    statementTotal: missingUniversalField(),
    minimumDue: missingUniversalField(),
    balance: missingUniversalField(),
    creditLimit: missingUniversalField(),
    merchant: reading.merchant ? { value: reading.merchant.value, evidence: 'explicit', spans: [], alternatives: [], issues: [] }
      : priorUsable?.merchant ?? missingUniversalField(),
    transactionDate: reading.date ? { value: reading.date, evidence: 'explicit', spans: [], alternatives: [], issues: [] }
      : missingUniversalField(),
    dueDate: missingUniversalField(),
    statementDate: missingUniversalField(),
    instrument: reading.instrument.evidence === 'explicit' ? { ...reading.instrument, spans: [], issues: [] } : missingUniversalField(),
    observations,
    issues: [...new Set([...(priorUsable?.issues ?? []).filter((issue) => issue === 'ai-proposed' || issue === 'learned-format')])],
  };
}

/**
 * Whether an existing Review decision is incomplete enough that the person
 * would otherwise not be shown it as a transaction they can confirm.
 */
export const isIncompleteReviewEvent = (event: UniversalBankEvent): boolean =>
  event.decision === 'review' &&
  ['unknown', 'purchase', 'transfer', 'cash-withdrawal', 'refund', 'fee', 'utility', 'recurring-payment'].includes(event.family) &&
  !['failed', 'future', 'informational'].includes(event.status) &&
  !event.issues.includes('unsettled-credit-not-posting') && !event.issues.includes('supplementary-reversal-info') &&
  (event.direction === 'unknown' || event.status === 'unknown' || event.amount.evidence !== 'explicit');
