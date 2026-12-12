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
