/** A malformed complete local-money token, before any numeric conversion. */
export interface MalformedMoneyToken {
  start: number;
  end: number;
  /** Currency start for prefix amounts, number start for suffix amounts. */
  contextStart: number;
}

const VALID_LOCAL_NUMBER = /^(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?|\.\d{1,2})$/;
const scanners = new Map<string, { prefix: RegExp; suffix: RegExp; localCode: RegExp }>();

/**
 * A scanner may stop at formatting controls or a non-ASCII digit, leaving
 * only the head or tail of the amount. Inspect entire code points across the
 * separators on that edge. A space between fields (e.g. a following date)
 * stays subject to the caller's own field grammar.
 */
export function hasSplitMoneyDigits(text: string, edge: number, side: 'before' | 'after'): boolean {
  const continuation = side === 'after'
    ? text.slice(edge).match(/^[.,٫٬،，．'’\p{Cf}\p{Zs}\t]*\p{N}/u)
    : text.slice(0, edge).match(/\p{N}[.,٫٬،，．'’\p{Cf}\p{Zs}\t]*$/u);
  return !!continuation && (!/[\p{Zs}\t]/u.test(continuation[0]) || /\p{Cf}/u.test(continuation[0]));
}

/** Share the currency/number boundary between extraction and validation.
 * An alias's optional terminal dot (Dhs\\.?) must not consume the decimal
 * in Dhs.99. A label's full stop is punctuation only before whitespace.
 * Internal dots in Arabic currency symbols retain their original meaning.
 */
export function localMoneyPrefixPattern(currencyAliases: readonly string[]): string {
  const aliases = currencyAliases.map((alias) =>
    alias.endsWith(String.raw`\.?`) ? alias.slice(0, -3) : alias);
  return String.raw`(?:${aliases.join('|')})(?:\.(?=\s))?`;
}

/**
 * Inspect complete AED/SAR-style tokens rather than trusting a regex prefix.
 * Input and currency aliases are already orthography-normalized by the caller.
 * This validates syntax only; it never guesses comma-decimal interpretations,
 * rounds excess precision, chooses a transaction, or changes foreign money.
 */
export function malformedLocalMoneyTokens(
  text: string,
  currencyAliases: readonly string[],
): MalformedMoneyToken[] {
  const key = currencyAliases.join('|');
  let scanner = scanners.get(key);
  if (!scanner) {
    const currency = `(?:${key})`;
    // A space-separated digit group continues the figure ("28 500.00"), with
    // ONE exception: a field-list alert flattened onto one line reads
    // "AED 28500.00 26/09/2026 Balance AED …", and swallowing the day made the
    // complete token look malformed, refusing a valid amount. Only that shape
    // — a whole four-digit-year date field followed by the balance field — is
    // cut off. A date anywhere else ("payment of AED 1,200.00 26/09/2026 for
    // credit card …", "First instalment AED 50.00 26/10/2026") keeps the
    // pre-v54 reading: the token stays malformed and the alert is refused.
    const dateField = String.raw`(?:\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{1,2}\.\d{1,2}\.\d{4})(?!\d)` +
      String.raw`(?=[    ]+(?:bal(?:ance)?|avl|avail(?:able)?)\b)`;
    const dateGroup = `(?!${dateField})`;
    const number = String.raw`(?:\d[\d.,]*|\.\d[\d.,]*)(?:[\p{Zs}\p{Cf}]+${dateGroup}\d[\d.,]*)*(?:[eE][+-]?\d+)?`;
    scanner = {
      prefix: new RegExp(String.raw`(?<![\p{L}])${localMoneyPrefixPattern(currencyAliases)}(?![\p{L}])\s*(${number})`, 'giu'),
      suffix: new RegExp(String.raw`(${number})\s*${currency}(?![\p{L}])`, 'giu'),
      localCode: new RegExp(`^${currency}$`, 'iu'),
    };
    scanners.set(key, scanner);
  }
  const { prefix, suffix, localCode } = scanner;
  const invalid = new Map<string, MalformedMoneyToken>();
  const note = (match: RegExpMatchArray, prefixForm: boolean) => {
    const numberText = match[1].replace(/[.,]+$/, '');
    const start = prefixForm ? match.index! + match[0].length - match[1].length : match.index!;
    const split = prefixForm
      ? hasSplitMoneyDigits(text, start + match[1].length, 'after')
      : hasSplitMoneyDigits(text, start, 'before');
    if (!prefixForm && !split) {
      // A masked/identifier fragment cannot become money, nor can an adjacent
      // foreign prefix ("KWD 12.345 AED ...") acquire the local scale.
      if (/[\p{L}\d*•·.,/\-]/u.test(text[start - 1] ?? '')) return;
      if (/[Xx*•·]+\s*$/.test(text.slice(Math.max(0, start - 20), start))) return;
      const foreign = text.slice(Math.max(0, start - 10), start).match(/\b([A-Z]{3})\s*$/i);
      if (foreign && !localCode.test(foreign[1])) return;
    }
    if (!split && VALID_LOCAL_NUMBER.test(numberText)) return;
    const end = start + numberText.length;
    const key = `${start}:${end}`;
    if (!invalid.has(key)) invalid.set(key, { start, end, contextStart: match.index! });
  };
  for (const match of text.matchAll(prefix)) note(match, true);
  for (const match of text.matchAll(suffix)) note(match, false);
  return [...invalid.values()].sort((a, b) => a.start - b.start);
}

const CARD_WORDS = [
  String.raw`(?<![\p{L}\p{N}])(?:card|visa|master\s?card|mada|amex|ending|ends|a\/?c|acc(?:oun)?t)(?:\s+(?:in|with|no\.?|number))?`,
  String.raw`(?<!\p{L})(?:ال)?(?:بطاق[ةه]|بطاقتك|حساب|حسابك|مد[ىي]|فيزا)`,
  // "tarjeta 1234", "terminada en 1234", "Karte Nr. 1234", "尾号1234", "카드 1234".
  String.raw`(?<!\p{L})(?:tarjeta|cuenta|cta|terminad[ao]\s+en|terminando\s+en|finalizad[ao]\s+en|cart[aã]o|conta|final|carta|conto|carte|compte|se\s+terminant\s+par|karte|konto|endet\s+auf|endend\s+auf|kaart|rekening|kort(?:et)?|kart[aey]?|kartu|hesap|rachunek)(?:\s+(?:no|nr|n[°ºo]|num(?:ero|éro)?)\.?)?`,
  String.raw`(?:карт|сч[её]т|рахун)\p{L}*|(?:尾[号號]|末[四4][码碼]|卡[号號]|账户|帳戶|账号|口座|カード|계좌|카드|บัญชี|บัตร)(?:为|為)?`,
];
const CARD_WORD_RE = new RegExp(String.raw`(?:${CARD_WORDS.join('|')})\s*[:#：]?\s*$`, 'iu');
/** "Debit Card ", "ending in ", "a/c no. ", "بطاقة ", "tarjeta ": the digits behind it are a card's or an account's, never money. */
export const endsWithCardWord = (text: string): boolean => CARD_WORD_RE.test(text);

/** "$12,350.00 disponible", "AED 900.00 is available", "$35.00 comision": what is left, a limit or a fee, and not the payment. */
const REST = new RegExp(String.raw`^[\s,;:(–-]{0,3}(?:(?:is|was|are|as|de|in|on|your|the|remaining|current|new|total|account|card|now)\s+){0,3}(?:` +
  String.raw`(?:avail\p{L}*|avl|bal(?:ance)?s?|remain\p{L}*|left|limit|fees?|charges?(?!\s+(?:to|on)(?!\p{L}))|tax|vat|tip|commission|cash\s?back|disponib\p{L}*|dispon[ií]ve\p{L}*|saldo|restant\p{L}*|l[ií]mite|comisi[oó]n\p{L}*|comiss\p{L}*|cargo(?!\s+(?:a|en|con)(?!\p{L}))|iva|propina|solde|frais|reste|verf[üu]gbar\p{L}*|rest(?:betrag|guthaben)?|geb[üu]hr\p{L}*|kontostand|taxa|tarifa|rimanent\p{L}*|rimast\p{L}*|commission[ei]|residu\p{L}*|beschikba\p{L}*|kosten|kvar|tillg[äa]nglig\p{L}*|tilgjengelig\p{L}*|disponibel\p{L}*|geb[yü]r|avgift|saatavil\p{L}*|bakiye\p{L}*|kullan[ıi]labilir\p{L}*|kalan\p{L}*|dost[ęe]pn\p{L}*|prowizj\p{L}*|z[uů]stat\p{L}*|poplat\p{L}*|egyenleg\p{L}*|baki|remise|(?:ال)?رصيد\p{L}*|(?:ال)?متاح\p{L}*|(?:ال)?متبق\p{L}*|رسوم|عموله|عمولة|(?:ال)?حد|доступн\p{L}*|остат\p{L}*|баланс\p{L}*|комисс\p{L}*)(?!\p{L})` +
  String.raw`|余额|餘額|結餘|结余|可用|残高|잔액|手續費|手续费|手数料|수수료|คงเหลือ|ค่าธรรมเนียม)`, 'iu');
/** "Available balance: CAD $900.00", "Saldo $900.00", "Limit AED 12000", "الرصيد: 900 ريال": the word has a figure of its own behind it, no day and no clock. */
const ITS_OWN_FIGURE = new RegExp(String.raw`^[\p{L}\p{M}]*[\s:：=–(-]{0,3}(?:(?:[\p{L}\p{M}]+[.:]?|[*xX•.]*\d{3,5})[ \u00a0]{1,2}){0,7}` +
  String.raw`(?:(?:[A-Z]{0,3}\p{Sc}|(?<!\p{L})(?:(?!REF|TXN|TRX|TRN|RRN|OTP|PIN|ATM|POS|TID|MID|TEL|SMS|APP|AUT|COD|NUM|NRO|FOL|SEQ|TOT)[A-Z]{3}|SR|QR|KD|BD|RO|RM|LE|JD|Bs|DH|D[Hh][Ss]|R[Ss])\.?[ \u00a0]?\p{Sc}?)[ \u00a0]?\d(?![\d.,]*[/:-]\d)|\d[\d.,]*[.,]\d{2,3}(?![\d.,]*[/:-]?\d)|\d[\d.,]*[ \u00a0]?(?:[\p{Sc}元円圓원]|\p{Script=Arabic}|(?!JAN|FEB|FEV|MAR|APR|ABR|AVR|MAY|MAI|JUN|JUL|AUG|AGO|SEP|SET|OCT|OUT|NOV|DEC|DEZ|DIC|ENE|HRS)[A-Z]{3}(?!\p{L})))`, 'u');
const A_FEE = /(?<!\p{L})(?:fees?|charges?|tax|vat|tip|commission\p{L}*|comisi[oó]n\p{L}*|comiss\p{L}*|cargo|iva|propina|frais|geb[üu]hr\p{L}*|taxa|tarifa|kosten|geb[yü]r|avgift|prowizj\p{L}*|poplat\p{L}*|remise|رسوم|عموله|عمولة|комисс\p{L}*)(?!\p{L})|手續費|手续费|手数料|수수료|ค่าธรรมเนียม/iu;
const WHAT_IS_LEFT = /(?<!\p{L})(?:avail\p{L}*|avl|bal(?:ance)?s?|remain\p{L}*|left|limit|dispon\p{L}*|saldo|restant\p{L}*|l[ií]mite|solde|reste|verf[üu]gbar\p{L}*|kontostand|rimanent\p{L}*|residu\p{L}*|beschikba\p{L}*|tillg\p{L}*|tilgjeng\p{L}*|bakiye\p{L}*|kalan\p{L}*|dost[ęe]pn\p{L}*|egyenleg\p{L}*|(?:ال)?رصيد\p{L}*|(?:ال)?متاح\p{L}*|(?:ال)?متبق\p{L}*|доступн\p{L}*|остат\p{L}*|баланс\p{L}*)(?!\p{L})|余额|餘額|結餘|结余|可用|残高|잔액|คงเหลือ/iu;
/**
 * What such a word right behind an amount speaks for: 'its' own amount ("AED 12,350.00 available at LULU"), or the 'next' figure ("AED45.60
 * Available Limit AED 12,000.00"). Null where there is none. `after` begins right behind the amount.
 */
export const restWord = (after: string): 'its' | 'next' | null => {
  const word = REST.exec(after)?.[0];
  if (word === undefined) return null;
  const behind = after.slice(word.length);
  // "AED 12,350.00 available of AED 20,000.00".
  if (/(?:avail\p{L}*|left|remain\p{L}*|disponib\p{L}*)$/iu.test(word) && /^\s+(?:of|de|von|sur)\s/iu.test(behind)) return 'its';
  const figure = ITS_OWN_FIGURE.exec(/(?<!\p{L})(?:avl|avail|bal|disp|lim)$/iu.test(word) ? behind.replace(/^\./, '') : behind)?.[0];
  // "2.50 fee Balance SAR 900.00": the next figure has a word of the other kind, so the fee is the 2.50.
  return figure === undefined || (A_FEE.test(word) ? WHAT_IS_LEFT : A_FEE).test(figure) ? 'its' : 'next';
};
export const saysWhatIsLeft = (after: string): boolean => restWord(after) === 'its';
/** The next figure, printed like money: "45.60", "1,250.00", "45.600"; or whole, and spent at a shop: "45 at LIDL". No day and no clock. */
const NEXT_AMOUNT = /^[ \u00a0]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)[.,]\d{2,3}(?!\d|[.,:/-]\d)|\d{1,3}(?:,\d{3})*(?=[ \u00a0](?:at|لدى|لدي|عند|في)[ \u00a0]))/u;
/** "500 AED 12/10/2026 14:30": the currency had its figure already, and the 12 behind it is a day. `after` begins behind the digits. */
export const opensADay = (digits: string, after: string): boolean =>
  (/^(?:\d{1,2}|20\d\d)$/.test(digits) && /^(?:\/\d{1,2}(?!\d)|-\d{1,2}-\d{2,4}(?!\d)|\.\d{1,2}\.(?:20)?\d{2}(?!\d)|:\d{2}(?!\d))/.test(after)) || (/^\d{1,2}\.\d{1,2}$/.test(digits) && /^\.(?:20)?\d{2}(?!\d)/.test(after));
/**
 * "Debit Card 1234 AED45.60", "بطاقه 1234 SR 45.60": the currency is the amount's behind it, and the number in front the card's.
 * Only where nothing else fits: four digits behind the word for a card on the same line, then a figure with its cents. In
 * "mada 500 SAR" with the day on the next line, and in "card 1500 AED 12,350.00 available", the number is the money.
 */
export const isCardNumberBeforeAmount = (text: string, digits: string, start: number, end: number): boolean => {
  if (!/^\d{4}$/.test(digits)) return false;
  const next = NEXT_AMOUNT.exec(text.slice(end, end + 24));
  if (!next || saysWhatIsLeft(text.slice(end + next[0].length, end + next[0].length + 96))) return false;
  const before = text.slice(Math.max(0, start - 30), start);
  return endsWithCardWord(before.slice(before.lastIndexOf('\n') + 1));
};
