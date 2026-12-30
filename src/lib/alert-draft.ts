import { isCardNumberBeforeAmount, opensADay } from '@/lib/bank-amount-tokens';
import {
  CURRENCY_SYMBOL_CANDIDATES,
  SUFFIX_ONLY_CURRENCY_TOKENS,
  UNSPACED_CURRENCY_TOKEN,
  UNSPACED_SCRIPT_CHAR,
  currencyMinorUnits,
  type CurrencyCode,
} from '@/lib/currency-metadata';
import { codeBehindSign, sharesSign, signOwner } from '@/lib/money-sign';

export const ALERT_DRAFT_VERSION = 1;

export type DraftEvidence = 'iso-code' | 'unique-symbol' | 'ambiguous-symbol';

export interface SourceSpan {
  start: number;
  end: number;
}

export interface MoneyCandidate {
  currency: CurrencyCode | null;
  currencyCandidates: readonly CurrencyCode[];
  /** Null when locale/currency ambiguity permits more than one exact value. */
  minorUnits: string | null;
  exponent: number | null;
  interpretations: MoneyInterpretation[];
  sourceText: string;
  span: SourceSpan;
  evidence: DraftEvidence;
  confidence: number;
  ambiguities: string[];
}

export interface MoneyInterpretation {
  currency: CurrencyCode;
  minorUnits: string;
  exponent: number;
}

export interface AlertDraft {
  parserVersion: number;
  /** Same UTF-16 length as the source, so every span maps back exactly. */
  normalizedText: string;
  decision: 'review' | 'refuse';
  reasons: string[];
  candidates: MoneyCandidate[];
}

export type CurrencyAliasMap = Readonly<Record<string, readonly CurrencyCode[]>>;

export interface AlertDraftContext {
  /** Market-scoped aliases such as KD or ج.م. Never apply these globally. */
  currencyAliases?: CurrencyAliasMap;
  /**
   * Three-decimal currencies whose ROUTED market prints a single full stop as
   * the decimal point (Kuwait, Bahrain, Oman: "KWD 12.345" is 12.345 KWD).
   * Supplied only by a market pack after routing, and only for that market's
   * own currency. It resolves exactly one shape: one full stop followed by
   * three digits and no comma. Repeated separators, commas and every other
   * currency (USD 1.250 on a Kuwaiti alert) keep their ambiguity.
   */
  dotDecimalCurrencies?: readonly CurrencyCode[];
}

// One message is read once per language pack (14 packs), and most of what is asked of it does not depend on the pack. While
// a universal reading runs, answers for the texts being read are remembered in tables that exist only for that synchronous
// call: runWithClauseMemo clears every table on exit, so no message text or result survives the call or reaches another
// message. Nobody changes an answer they were given.
const dirtyTables: Map<string, unknown>[] = [];
let memoDepth = 0;
export const runWithClauseMemo = <T,>(read: () => T): T => {
  memoDepth += 1;
  try { return read(); } finally {
    memoDepth -= 1;
    if (memoDepth === 0) { for (const table of dirtyTables) table.clear(); dirtyTables.length = 0; }
  }
};
/** A question about one text, answered once while a universal reading runs. */
export const oncePerText = <T,>(answer: (text: string) => T): ((text: string) => T) => {
  const table = new Map<string, T>();
  return (text) => {
    if (memoDepth === 0) return answer(text);
    if (table.has(text)) return table.get(text)!;
    const result = answer(text);
    if (table.size === 0) dirtyTables.push(table);
    table.set(text, result);
    return result;
  };
};

// Decimal digit blocks in the Basic Multilingual Plane (Unicode Nd). Pin the
// zeroes so the result is identical across Hermes and JavaScriptCore. Folding
// supplementary digits would shorten the UTF-16 source spans. Never fold
// superscripts, circled numbers or other numeric-looking characters.
const DIGIT_ZEROES = [
  0x0660, 0x06f0, 0x07c0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66,
  0x0ce6, 0x0d66, 0x0de6, 0x0e50, 0x0ed0, 0x0f20, 0x1040, 0x1090, 0x17e0, 0x1810,
  0x1946, 0x19d0, 0x1a80, 0x1a90, 0x1b50, 0x1bb0, 0x1c40, 0x1c50, 0xa620, 0xa8d0,
  0xa900, 0xa9d0, 0xa9f0, 0xaa50, 0xabf0, 0xff10,
] as const;
const decimalDigits = new Map<number, string>();
for (const zero of DIGIT_ZEROES) {
  for (let digit = 0; digit < 10; digit++) decimalDigits.set(zero + digit, String(digit));
}

/** Normalize common bank-alert digits/separators without changing string length. */
export function normalizeAlertText(source: string): string {
  let out = '';
  for (const character of source) {
    const code = character.codePointAt(0) as number;
    if (code < 0xa0) { out += character; continue; }
    let replaced = decimalDigits.get(code) ?? character;
    // Keep the Arabic decimal separator distinct. Unlike ASCII `.`/`,`, it is
    // explicit decimal evidence for three-minor-unit currencies and must not
    // be downgraded to the ambiguous `1.234` shape.
    if (character === '٬') replaced = ',';
    else if (character === '−') replaced = '-';
    else if (character === '\u00a0' || character === '\u2007' || character === '\u2009' ||
      character === '\u200a' || character === '\u202f') replaced = ' ';
    // Full-width ISO letters, signs, masks and separators must fold together.
    // Reading only the digits of "USD １２．５０" would yield USD 12.
    else if (code >= 0xff01 && code <= 0xff5e && character !== '，') replaced = String.fromCharCode(code - 0xfee0);
    else if (character === '￥') replaced = '¥';
    else if (character === '￡') replaced = '£';
    else if (character === '￦') replaced = '₩';
    else if ((code >= 0x200e && code <= 0x200f) || (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069)) replaced = ' ';
    // Some bank alerts contain shaped Arabic letters. Fold only one-to-one
    // compatibility forms: ligatures expanding to several letters must stay
    // untouched so every evidence span still indexes the original source.
    else if ((code >= 0xfb50 && code <= 0xfdff) || (code >= 0xfe70 && code <= 0xfeff)) {
      const folded = character.normalize('NFKC');
      if (folded.length === character.length) replaced = folded;
    }
    out += replaced;
  }
  // Preserve the CJK clause boundary outside a number. Include repeated
  // separators so malformed groups are refused as a whole, never truncated.
  return out.includes('，') ? out.replace(/(?<=[\d.,，])，(?=[\d.,，])/gu, ',') : out;
}

interface ParsedNumber {
  minorUnits: string;
  ambiguous: boolean;
  alternateMinorUnits: string | null;
}

/**
 * Two-decimal ISO currencies whose own banks never print the minor unit and
 * group thousands with a dot ("Rp 125.000"): the dot-three-digit reading is
 * not ambiguous for them.
 */
// Argentine banks and wallets print the peso the same way ("$ 6.430",
// "$ 9.500") and never a three-digit fraction.
const DOT_GROUPING_CURRENCIES = new Set(['IDR', 'COP', 'ARS']);

function parseNumber(source: string, exponent: number, currency = '', dotDecimal = false): ParsedNumber | null {
  let value = source.trim().replace(/[+]/g, '');
  const negative = value.startsWith('-');
  if (negative) value = value.slice(1);
  value = value.replace(/[ '\u2019]/g, '');
  if (!/^\d[\d.,٫]*$/.test(value) || value.length > 48) return null;

  const arabicDecimal = value.lastIndexOf('٫');
  const dot = value.lastIndexOf('.');
  const comma = value.lastIndexOf(',');
  let decimalAt = -1;
  let ambiguous = false;
  let dotThreeDecimal: string | null = null;

  const validGroupedInteger = (raw: string, separator: string): boolean => {
    const parts = raw.split(separator);
    if (parts.length < 2 || !/^\d{1,3}$/.test(parts[0]) || !/^\d{3}$/.test(parts[parts.length - 1])) {
      return false;
    }
    const middle = parts.slice(1, -1);
    return middle.length === 0 || middle.every((part) => /^\d{3}$/.test(part)) ||
      middle.every((part) => /^\d{2}$/.test(part));
  };

  if (arabicDecimal >= 0) {
    if (value.indexOf('٫') !== arabicDecimal || dot >= 0) return null;
    const tail = value.length - arabicDecimal - 1;
    if (exponent <= 0 || tail < 1 || tail > exponent) return null;
    const integerPart = value.slice(0, arabicDecimal);
    if (integerPart.includes(',') && !validGroupedInteger(integerPart, ',')) return null;
    decimalAt = arabicDecimal;
  } else if (dot >= 0 && comma >= 0) {
    const last = Math.max(dot, comma);
    const tail = value.length - last - 1;
    if (exponent <= 0 || tail !== exponent) return null;
    const decimalSeparator = value[last];
    const groupingSeparator = decimalSeparator === '.' ? ',' : '.';
    const integerPart = value.slice(0, last);
    if (integerPart.includes(decimalSeparator) ||
      (integerPart.includes(groupingSeparator) && !validGroupedInteger(integerPart, groupingSeparator))) {
      return null;
    }
    decimalAt = last;
  } else if (dot >= 0 || comma >= 0) {
    const separator = dot >= 0 ? '.' : ',';
    const locations = [...value.matchAll(new RegExp(`\\${separator}`, 'g'))].map((m) => m.index as number);
    const last = locations[locations.length - 1];
    const tail = value.length - last - 1;
    if (locations.length === 1 && exponent > 0 && tail > 0 && tail <= exponent) {
      decimalAt = last;
      // A single three-digit suffix can also be a thousands group. Preserve
      // the candidate but force review rather than pretending certainty,
      // unless the routed market's own currency settles it (dotDecimal).
      ambiguous = exponent === 3 && tail === 3 && !(dotDecimal && separator === '.');
    } else if (exponent === 3 && tail === 3 &&
      validGroupedInteger(value.slice(0, last), separator)) {
      // Even repeated separators are kept ambiguous for three-decimal
      // currencies: bank templates must prove whether the last separator is
      // decimal before an exact value can be selected.
      decimalAt = last;
      ambiguous = true;
    } else if (separator === '.' && locations.length === 1 && exponent > 0 && exponent < 3 && tail === 3 &&
      !DOT_GROUPING_CURRENCIES.has(currency) && validGroupedInteger(value, separator)) {
      // "Rs. 5.000" in a two-decimal currency is 5,000.00 (a European
      // thousands dot) or 5.00 printed with a third decimal. Nothing in the
      // text decides, so keep the grouping reading and the exact decimal one
      // (when its last digit is zero) and force review instead of guessing a
      // 1000x figure.
      ambiguous = true;
      if (value.endsWith('0')) dotThreeDecimal = value.slice(0, -1);
    } else if (!validGroupedInteger(value, separator)) {
      return null;
    }
  }

  const integerRaw = decimalAt >= 0 ? value.slice(0, decimalAt) : value;
  const fractionRaw = decimalAt >= 0 ? value.slice(decimalAt + 1) : '';
  const integer = integerRaw.replace(/[.,٫]/g, '');
  if (!/^\d+$/.test(integer) || (fractionRaw && !/^\d+$/.test(fractionRaw))) return null;
  if (fractionRaw.length > exponent) return null;
  const digits = `${integer}${fractionRaw.padEnd(exponent, '0')}`.replace(/^0+(?=\d)/, '');
  const minorUnits = `${negative ? '-' : ''}${digits || '0'}`;
  let alternateMinorUnits: string | null = null;
  if (ambiguous && decimalAt < 0) {
    // The two-decimal dot-thousands case above: minorUnits is the grouping
    // reading; the alternative is the exact decimal one, when there is one.
    if (dotThreeDecimal !== null) {
      const [whole, fraction] = dotThreeDecimal.split('.');
      const decimal = `${whole}${fraction.padEnd(exponent, '0')}`.replace(/^0+(?=\d)/, '') || '0';
      alternateMinorUnits = `${negative ? '-' : ''}${decimal}`;
    }
  } else if (ambiguous) {
    const grouped = value.replace(/[.,٫]/g, '').replace(/^0+(?=\d)/, '') || '0';
    alternateMinorUnits = `${negative ? '-' : ''}${grouped}${'0'.repeat(exponent)}`;
  }
  return { minorUnits, ambiguous, alternateMinorUnits };
}

const NUMBER = `[+-]?(?:\\d[\\d.,٫' \\u2019]{0,46}\\d|\\d)`;
const TOKEN_GAP = '\\s{0,3}';
const ISO_PREFIX = new RegExp(`\\b([A-Za-z]{3})${TOKEN_GAP}(${NUMBER})`, 'g');
const ISO_SUFFIX = new RegExp(`(${NUMBER})${TOKEN_GAP}([A-Za-z]{3})\\b`, 'g');
const SYMBOLS = Object.keys(CURRENCY_SYMBOL_CANDIDATES).sort((a, b) => b.length - a.length);
const escapeRe = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SYMBOL_PATTERN = SYMBOLS.map(escapeRe).join('|');
const SYMBOL_PREFIX = new RegExp(`(${SYMBOL_PATTERN})${TOKEN_GAP}(${NUMBER})`, 'g');
const SYMBOL_SUFFIX = new RegExp(`(${NUMBER})${TOKEN_GAP}(${SYMBOL_PATTERN})`, 'g');

interface RawCandidate {
  start: number;
  end: number;
  amount: string;
  token: string;
  currencies: readonly CurrencyCode[];
  evidence: DraftEvidence;
}

// Cache syntax only. A later call with the same alias spellings may assign
// different currencies, so currenciesByToken must still be rebuilt per call.
// The ordered, escaped grammar key also preserves equal-length token priority.
const aliasPatterns = new Map<string, readonly [RegExp, RegExp]>();
const aliasPatternPair = (pattern: string): readonly [RegExp, RegExp] => {
  const cached = aliasPatterns.get(pattern);
  if (cached) return cached;
  const pair = [
    new RegExp(`(^|[^\\p{L}\\p{N}])(${pattern})${TOKEN_GAP}(${NUMBER})`, 'giu'),
    new RegExp(`(${NUMBER})${TOKEN_GAP}(${pattern})(?=$|[^\\p{L}\\p{N}])`, 'giu'),
  ] as const;
  if (aliasPatterns.size >= 32) aliasPatterns.clear();
  aliasPatterns.set(pattern, pair);
  return pair;
};

const collectAliasRaw = (normalized: string, aliases: CurrencyAliasMap): RawCandidate[] => {
  const tokens = Object.keys(aliases).sort((a, b) => b.length - a.length);
  if (!tokens.length) return [];
  const currenciesByToken = new Map(
    tokens.map((token) => [token.toLowerCase(), aliases[token]] as const),
  );
  const pattern = tokens.map(escapeRe).join('|');
  const [prefix, suffix] = aliasPatternPair(pattern);
  const found: RawCandidate[] = [];
  for (const [re, tokenAt, amountAt] of [[prefix, 2, 3], [suffix, 2, 1]] as const) {
    re.lastIndex = 0;
    for (const match of normalized.matchAll(re)) {
      const leading = re === prefix ? match[1].length : 0;
      const token = match[tokenAt];
      const currencies = currenciesByToken.get(token.toLowerCase());
      if (!currencies?.length) continue;
      found.push({
        start: (match.index as number) + leading,
        end: (match.index as number) + match[0].length,
        amount: match[amountAt],
        token,
        currencies,
        evidence: currencies.length === 1 ? 'unique-symbol' : 'ambiguous-symbol',
      });
    }
  }
  return found;
};

/** Money by its ISO code or its symbol: the same in every market. */
const collectShared = oncePerText((normalized: string): { byCode: readonly RawCandidate[]; bySymbol: readonly RawCandidate[] } => {
  let found: RawCandidate[] = [];
  const scanIso = (re: RegExp, prefix: boolean): void => {
    re.lastIndex = 0;
    for (const match of normalized.matchAll(re)) {
      if (!prefix && (match.index as number) > 0 &&
        /[\p{L}\p{N}]/u.test(normalized[(match.index as number) - 1])) continue;
      const matchEnd = (match.index as number) + match[0].length;
      if (matchEnd < normalized.length && /[\p{L}\p{N}]/u.test(normalized[matchEnd])) continue;
      const code = (prefix ? match[1] : match[2]).toUpperCase();
      if (currencyMinorUnits(code) === null) continue;
      found.push({
        start: match.index as number,
        end: (match.index as number) + match[0].length,
        amount: prefix ? match[2] : match[1],
        token: code,
        currencies: [code as CurrencyCode],
        evidence: 'iso-code',
      });
    }
  };
  const scanSymbol = (re: RegExp, prefix: boolean): void => {
    re.lastIndex = 0;
    for (const match of normalized.matchAll(re)) {
      // A Latin letter or digit glued in front is an identifier ("AB250Ksh");
      // a CJK label is not ("金额58.00元", "금액12,000원").
      if (!prefix && (match.index as number) > 0 &&
        /[\p{L}\p{N}]/u.test(normalized[(match.index as number) - 1]) &&
        !UNSPACED_SCRIPT_CHAR.test(normalized[(match.index as number) - 1])) continue;
      const matchEnd = (match.index as number) + match[0].length;
      const token = prefix ? match[1] : match[2];
      const currencies = CURRENCY_SYMBOL_CANDIDATES[token];
      if (!currencies) continue;
      // A symbol written without spaces (CJK, Thai) is followed by its
      // particle or the next word ("1,500円を", "52.00元的"); only a glued
      // Latin letter or digit makes it part of an identifier there.
      if (matchEnd < normalized.length) {
        const next = normalized[matchEnd];
        if (/\p{N}/u.test(next) ||
          (/\p{L}/u.test(next) && !(UNSPACED_CURRENCY_TOKEN.test(token) && UNSPACED_SCRIPT_CHAR.test(next)))) continue;
      }
      // Tokens like "đ" or "Ft" mean money only after a figure.
      if (prefix && SUFFIX_ONLY_CURRENCY_TOKENS.has(token)) continue;
      // A letter-led prefix symbol glued to a word or a path is part of an
      // identifier: "IMPS/627298765432" holds the sol sign S/ and a 12-digit
      // reference, "NEFTRs500X" an Rs. Only an unattached symbol is money.
      // A slash also blocks the sol sign only: "UPI/Rs.500" is a real narration.
      if (prefix && /^[A-Za-z]/.test(token) && (match.index as number) > 0 &&
        !UNSPACED_SCRIPT_CHAR.test(normalized[(match.index as number) - 1]) &&
        (token === 'S/' ? /[\p{L}\p{N}/_]/u : /[\p{L}\p{N}_]/u).test(normalized[(match.index as number) - 1])) continue;
      // A dollar sign glued to a Latin letter is some OTHER qualified dollar
      // ("RD$", or "S$" inside an unknown prefix): never the bare "$".
      if (prefix && token.endsWith('$') && (match.index as number) > 0 &&
        /[A-Za-z]/.test(normalized[(match.index as number) - 1])) continue;
      // "جنيه استرليني" is pound STERLING, not the Egyptian pound.
      if (token === 'جنيه' && /^\s*[اإأ]?سترلين/u.test(normalized.slice(matchEnd))) continue;
      found.push({
        start: match.index as number,
        end: (match.index as number) + match[0].length,
        amount: prefix ? match[2] : match[1],
        token,
        currencies,
        evidence: currencies.length === 1 ? 'unique-symbol' : 'ambiguous-symbol',
      });
    }
  };
  scanIso(ISO_PREFIX, true);
  scanIso(ISO_SUFFIX, false);
  const byCode = found;
  found = [];
  scanSymbol(SYMBOL_PREFIX, true);
  scanSymbol(SYMBOL_SUFFIX, false);
  return { byCode, bySymbol: found };
});

function collectRaw(normalized: string, aliases: CurrencyAliasMap = {}): RawCandidate[] {
  const { byCode, bySymbol } = collectShared(normalized);
  // A market-scoped alias is stronger evidence than the same token's global
  // symbol ambiguity (for example Rs in India), but never outranks an ISO code.
  const found: readonly RawCandidate[] = [...byCode, ...collectAliasRaw(normalized, aliases), ...bySymbol];
  // "USD $45.60": the code says whose dollars these are, whatever the ledger keeps. In "card 1234 USD $45.60" it is the
  // figure's behind it, not the card's.
  const spokenFor = new Set<number>();
  const told: number[] = [];
  const owned = found.map((item): RawCandidate => {
    if (item.evidence === 'iso-code') return item;
    const signFirst = normalized.startsWith(item.token, item.start);
    // In "USD $45.60 CAD $62.10" the first figure has its code, so the second code is the second figure's.
    const from = Math.max(0, item.start - 60, ...told.filter((end) => end <= item.start));
    const owner = signOwner(item.token, signFirst ? normalized.slice(from, item.start) : '', normalized.slice(item.end, item.end + 48));
    if (!owner || owner.doubt) {
      // "$45.60 USD" was found by its code already; "45.60 $ NZD" and "kr45.60 SEK" were not.
      const behind = codeBehindSign(item.token, normalized.slice(item.end, item.end + 14));
      return behind && !found.some((other) => other.evidence === 'iso-code' && other.start < item.end && item.start < other.end)
        ? { ...item, end: item.end + behind.tail, currencies: [behind.currency], evidence: 'iso-code' } : item;
    }
    told.push(item.end + owner.tail);
    if (owner.lead) spokenFor.add(item.start - owner.lead);
    return { ...item, start: item.start - owner.lead, end: item.end + owner.tail, currencies: [owner.currency], evidence: 'iso-code' };
  }).filter((item, index) => !(found[index].evidence === 'iso-code' && (
    [...spokenFor].some((at) => item.start < at && item.end === at + 3) ||
    // "Card 1234 KWD 45.600": the same for a code with no sign.
    (normalized.startsWith(item.amount, item.start) && isCardNumberBeforeAmount(normalized, item.amount, item.start, item.end)))));
  // A clock is never money: in "38.15 KRW 9:45 HANA STORE" the "KRW 9" reading
  // is the hour of a time, and it was booked in place of the real figure.
  // Nor is the day in "1500 AED 12/10/2026".
  const clock = (item: RawCandidate): boolean =>
    (!normalized.startsWith(item.amount, item.start) && opensADay(item.amount, normalized.slice(item.end, item.end + 12))) ||
    (normalized[item.end] === ':' && /\d/.test(normalized[item.end + 1] ?? '')) ||
    (normalized[item.start - 1] === ':' && /\d/.test(normalized[item.start - 2] ?? ''));
  // Malaysian bank SMS open with a zero-charge marker ("RM0 Maybank: ..."):
  // a zero with no decimals, at the very start, directly before a sender word.
  // It is the carrier's tag, never an amount, and read as one it became a
  // second money field on every alert. A zero anywhere else stays (a real
  // "Fee RM0.00" is a fee), and a zero movement is still refused downstream.
  const leading = normalized.length - normalized.trimStart().length;
  const zeroMarker = (item: RawCandidate): boolean =>
    item.start === leading && /^[+-]?0$/.test(item.amount) && /^\s+\p{L}/u.test(normalized.slice(item.end));
  const sorted = owned
    .filter((item) => !clock(item) && !zeroMarker(item))
    .sort((a, b) => a.start - b.start || b.end - a.end)
    .filter((item, index, all) => !all.slice(0, index).some((prior) => prior.start === item.start && prior.end === item.end));
  // "$350.00 MXN" is ONE amount written with both a symbol and its ISO code.
  // A symbol reading that overlaps an ISO reading of the same figure is that
  // same figure, never a second movement.
  const digitsOf = (item: RawCandidate): string => item.amount.replace(/[^\d]/g, '');
  // "新台幣1,280元" names the currency in front and repeats the generic 元
  // behind the same figure: one amount, and the qualified name decides it.
  const GENERIC_SUFFIX = new Set(['元', '円', '원']);
  return sorted.filter((item) => (item.evidence === 'iso-code' || !sorted.some((other) =>
    other.evidence === 'iso-code' && other.start < item.end && item.start < other.end &&
    digitsOf(other) === digitsOf(item) &&
    (item.currencies.includes(other.currencies[0]) || sharesSign(item.token, other.currencies[0])))) &&
    !(GENERIC_SUFFIX.has(item.token) && sorted.some((other) =>
      other !== item && other.token !== item.token && other.currencies.length === 1 &&
      other.start < item.end && item.start < other.end && digitsOf(other) === digitsOf(item))));
}

const HARD_NEGATIVES: readonly [string, RegExp][] = [
  ['authentication-or-otp', /\b(?:otp|one[ -]?time password|verification code|authorization code|security code|do not share|pin)\b|رمز (?:التحقق|التأكيد)|كلمة المرور/i],
  ['declined-or-failed', /\b(?:declined|failed|unsuccessful|rejected|not approved)\b|مرفوض|فشل(?:ت|ت)?/i],
  ['scheduled-or-due', /\b(?:pre[ -]?debit|will be (?:debited|charged|deducted|collected)|will apply|scheduled|due on|payment due|reminder)\b|سيتم (?:خصم|سحب|تحصيل)|مستحق/i],
  ['promotion', /\b(?:offer|promotion|promo code|discount voucher|apply now)\b|عرض ترويجي|خصم خاص/i],
  ['aggregate-or-summary', /\b(?:spend to date|spending summary|totaling|statement total|monthly total)\b|ملخص (?:الإنفاق|المصروفات)/i],
];

const MOVEMENT_WORDS = /\b(?:spent|purchase|purchased|paid|charged|debited|credited|received|sent|withdrawn|deposited|refund|reversal|transfer)\b|شراء|خصم|إيداع|تحويل|استرداد/i;
const BALANCE_ONLY = /\b(?:available balance|current balance|available limit|credit limit|outstanding balance)\b|الرصيد (?:الحالي|المتاح)|الحد (?:المتاح|الائتماني)/i;

const normalizedOnce = oncePerText(normalizeAlertText);
/** What a text says against being a payment, whatever the market. */
const refusalsIn = oncePerText((normalizedText: string): readonly string[] => [
  ...HARD_NEGATIVES.filter(([, pattern]) => pattern.test(normalizedText)).map(([reason]) => reason),
]);
const tellsOnlyABalance = oncePerText((normalizedText: string): boolean => BALANCE_ONLY.test(normalizedText) && !MOVEMENT_WORDS.test(normalizedText));

/**
 * Find grounded money candidates in an alert. This API can only review or
 * refuse: it is intentionally impossible for this first worldwide slice to
 * write an unverified amount into the ledger.
 */
export function inspectAlertDraft(source: string, context: AlertDraftContext = {}): AlertDraft {
  const normalizedText = normalizedOnce(source.slice(0, 4096));
  const reasons = [...refusalsIn(normalizedText)];
  if (source.length > 4096) reasons.push('input-too-long');
  if (tellsOnlyABalance(normalizedText)) reasons.push('balance-only');

  const candidates: MoneyCandidate[] = [];
  const rawCandidates = collectRaw(normalizedText, context.currencyAliases);
  if (rawCandidates.length > 16) reasons.push('too-many-money-candidates');
  for (const raw of rawCandidates.slice(0, 16)) {
    const interpretations: MoneyInterpretation[] = [];
    let numberAmbiguous = false;
    for (const currency of raw.currencies) {
      const exponent = currencyMinorUnits(currency);
      if (exponent === null) continue;
      const parsed = parseNumber(raw.amount, exponent, currency,
        context.dotDecimalCurrencies?.includes(currency) === true);
      if (!parsed) continue;
      interpretations.push({ currency, minorUnits: parsed.minorUnits, exponent });
      if (parsed.ambiguous) numberAmbiguous = true;
      if (parsed.alternateMinorUnits !== null) {
        numberAmbiguous = true;
        interpretations.push({ currency, minorUnits: parsed.alternateMinorUnits, exponent });
      }
    }
    const uniqueInterpretations = interpretations.filter((item, index, all) =>
      all.findIndex((other) =>
        other.currency === item.currency &&
        other.minorUnits === item.minorUnits &&
        other.exponent === item.exponent) === index);
    if (!uniqueInterpretations.length) {
      // "812.40 JPY": a plain decimal written against currencies whose
      // exponent cannot hold it (the yen and won have no minor unit). That
      // figure IS the transaction amount, unreadable; skipping it let a
      // merchant digit or a clock hour become the amount instead.
      const figure = raw.amount.trim().replace(/^[+-]/, '');
      const fraction = /^\d{1,3}(?:,\d{3})*\.(\d+)$|^\d+\.(\d+)$/.exec(figure);
      const decimals = fraction ? fraction[1] ?? fraction[2] : '';
      const exponents = raw.currencies.map((currency) => currencyMinorUnits(currency));
      // An all-zero excess ("JPY 4,650.00") is a padded integer, not this.
      // Zero-decimal currencies only (JPY, KRW, VND ...), and never a figure
      // behind a balance label: "Good Baln: NPR 54321.123" is a malformed
      // balance, not the movement, and must not cost the real amount.
      const labelled = /\b(?:bal(?:ance|n)?|avl|avail(?:able)?|limit)\b[^\d\n]{0,16}$/i
        .test(normalizedText.slice(Math.max(0, raw.start - 24), raw.start));
      if (fraction && !labelled && exponents.every((exponent) => exponent === 0) &&
        /[1-9]/.test(decimals)) {
        reasons.push('exponent-invalid-money');
      }
      continue;
    }
    const values = [...new Set(uniqueInterpretations.map((item) => `${item.exponent}:${item.minorUnits}`))];
    const everyCurrencyParsed = new Set(uniqueInterpretations.map((item) => item.currency)).size === raw.currencies.length;
    const canonical = values.length === 1 && everyCurrencyParsed ? uniqueInterpretations[0] : null;
    const ambiguities: string[] = [];
    if (raw.currencies.length > 1) ambiguities.push('currency-symbol');
    if (numberAmbiguous) ambiguities.push('decimal-or-grouping');
    if (values.length > 1 && raw.currencies.length > 1) ambiguities.push('currency-exponent');
    candidates.push({
      currency: raw.currencies.length === 1 ? raw.currencies[0] : null,
      currencyCandidates: raw.currencies,
      minorUnits: canonical?.minorUnits ?? null,
      exponent: canonical?.exponent ?? null,
      interpretations: uniqueInterpretations,
      sourceText: source.slice(raw.start, raw.end),
      span: { start: raw.start, end: raw.end },
      evidence: raw.evidence,
      confidence: raw.evidence === 'iso-code'
        ? (numberAmbiguous ? 0.72 : 0.98)
        : raw.evidence === 'unique-symbol'
          ? (numberAmbiguous ? 0.65 : 0.9)
          : 0.55,
      ambiguities,
    });
  }

  if (!candidates.length) reasons.push('no-grounded-money');
  else if (candidates.some((candidate) => candidate.ambiguities.length > 0)) reasons.push('ambiguous-money');

  return {
    parserVersion: ALERT_DRAFT_VERSION,
    normalizedText,
    decision: reasons.some((reason) => reason !== 'ambiguous-money') ? 'refuse' : 'review',
    reasons: [...new Set(reasons)],
    candidates,
  };
}
