import type { SourceSpan } from '@/lib/alert-draft';
import { isOwnerProfileClause, ownerProfilePrefixLength } from '@/lib/alert-source-ownership';
import { missingUniversalField, type UniversalBankEvent, type UniversalField, type UniversalParseContext } from '@/lib/universal-types';

type DateRole = 'transactionDate' | 'dueDate' | 'statementDate';
interface DateObservation { span: SourceSpan; values: string[]; issues: string[] }

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
  apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
  aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
  يناير: 1, فبراير: 2, مارس: 3, أبريل: 4, ابريل: 4, مايو: 5, يونيو: 6,
  يوليو: 7, أغسطس: 8, اغسطس: 8, سبتمبر: 9, أكتوبر: 10, اكتوبر: 10,
  نوفمبر: 11, ديسمبر: 12,
};
const MONTH_WORD = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
const DAY_NAMED = new RegExp(`^(\\d{1,2})[-\\s]*(${MONTH_WORD})(?:[-\\s]*(\\d{2,4}))?$`, 'iu');
const MONTH_NAMED = new RegExp(`^(${MONTH_WORD})\\.?\\s+(\\d{1,2})(?:,?\\s+(\\d{2,4}))?$`, 'iu');
const DATE_TOKENS = new RegExp(
  `(?:(?<![\\p{L}\\p{N}/.-])|(?<=于))(?:\\d{1,4}(?:[/.-]\\d{1,4}){1,7}` +
  // A clock after a day and month ("10 OCT 14:22") is not a two-digit year.
  `|\\d{1,2}[-\\s]*(?:${MONTH_WORD})(?:[-\\s]*\\d{2,4}(?![:\\d]))?` +
  `|(?:${MONTH_WORD})\\.?\\s+\\d{1,2}(?:,?\\s+\\d{2,4}(?![:\\d]))?)(?:(?![\\p{L}\\p{N}]|[/.-]\\d)|(?=在|存入))`, 'giu');

const calendarDate = (year: number, month: number, day: number): string | null => {
  if (!Number.isInteger(year) || year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1) return null;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= days ? `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}` : null;
};

/**
 * A short year ("10/10/26", "09Oct26") or none ("le 09/10", "10 OCT") read
 * against the day the message arrived. Only a day within the year before it,
 * or up to six months after it, is kept: "31/12" received on 2 January is the
 * previous 31 December, "30/10" received on 12 October stays a future 30
 * October (which the posting policy refuses), and a far-off year
 * ("10/10/14") is never invented.
 */
const completeYear = (
  referenceDay: string | undefined,
  yearText: string | undefined,
  build: (year: number) => (string | null)[],
): (string | null)[] | null => {
  const reference = referenceDay?.match(/^(\d{4})-\d{2}-\d{2}$/u);
  if (!reference || (yearText !== undefined && yearText.length !== 2)) return null;
  const referenceYear = Number(reference[1]);
  const day = (value: string) => Date.UTC(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10)));
  const offset = (value: string) => (day(value) - day(referenceDay!)) / 86_400_000;
  // A date up to six months ahead is a stated future date (the posting policy
  // refuses it); one further ahead without a year is last year's.
  const plausible = (value: string | null): value is string => value !== null && offset(value) > -366 && offset(value) <= 183;
  if (yearText !== undefined) {
    const kept = build(2000 + Number(yearText)).filter(plausible);
    return kept.length ? kept : null;
  }
  const kept = build(referenceYear).map((value) => value !== null && offset(value) > 183
    ? build(referenceYear - 1).find((earlier) => earlier?.slice(5) === value.slice(5)) ?? null : value).filter(plausible);
  return kept.length ? kept : null;
};

const valuesFor = (
  token: string,
  order: UniversalParseContext['dateOrder'],
  referenceDay?: string,
): Pick<DateObservation, 'values' | 'issues'> => {
  let values: (string | null)[] = [];
  const iso = token.match(/^(\d{4})([/.-])(\d{1,2})\2(\d{1,2})$/u);
  if (iso) values = [calendarDate(Number(iso[1]), Number(iso[3]), Number(iso[4]))];
  else {
    const numeric = token.match(/^(\d{1,2})([/.-])(\d{1,2})(?:\2(\d{2,4}))?$/u);
    if (numeric) {
      const a = Number(numeric[1]), b = Number(numeric[3]);
      const dayFirst = (year: number) => calendarDate(year, b, a);
      const monthFirst = (year: number) => calendarDate(year, a, b);
      // "09/21/2026" is one day in every country: with the year in full, an order it cannot be gives way to the other.
      const whole = numeric[4]?.length === 4;
      const ordered = (year: number) => order === 'DMY' ? [dayFirst(year) ?? (whole ? monthFirst(year) : null)]
        : order === 'MDY' ? [monthFirst(year) ?? (whole ? dayFirst(year) : null)]
          : [dayFirst(year), monthFirst(year)];
      if (numeric[4]?.length !== 4) {
        // A bare "12.50" or "3/4" is not a date without a known order.
        const completed = order && order !== 'YMD' ? completeYear(referenceDay, numeric[4], ordered) : null;
        if (!completed) return { values: [], issues: ['missing-four-digit-year'] };
        values = completed;
      } else {
        if (order === 'YMD') return { values: [], issues: ['date-order-conflict'] };
        values = ordered(Number(numeric[4]));
      }
    } else {
      if (/^[\d/.-]+$/u.test(token)) return { values: [], issues: ['invalid-date'] };
      const dayFirst = token.match(DAY_NAMED);
      const monthFirst = token.match(MONTH_NAMED);
      const yearText = dayFirst?.[3] ?? monthFirst?.[3];
      const monthWord = dayFirst?.[2] ?? monthFirst?.[1] ?? '';
      const day = Number(dayFirst?.[1] ?? monthFirst?.[2]);
      const named = (year: number) => [calendarDate(year, MONTHS[monthWord.toLocaleLowerCase()], day)];
      if (yearText?.length !== 4) {
        const completed = completeYear(referenceDay, yearText, named);
        if (!completed) return { values: [], issues: ['missing-four-digit-year'] };
        values = completed;
      } else values = named(Number(yearText));
    }
  }
  const valid = [...new Set(values.filter((value): value is string => value !== null))];
  return { values: valid, issues: valid.length ? (valid.length > 1 ? ['ambiguous-date-order'] : []) : ['invalid-date'] };
};

/** Labels govern dates; numbers in references and merchant names do not. */
const dateRole = (text: string, start: number, end: number): DateRole | null => {
  const prefix = text.slice(Math.max(0, start - 140), start);
  const ownerClause = text.slice(0, start).split(/[\n;!?。।]|\.(?=\s|$)/u).at(-1) ?? '';
  // An owner/lifecycle label can end in the ordinary word "date" or "on".
  // Keep its calendar value out; a Dear-name greeting ends at its comma, so
  // a separately stated transaction after that prefix retains ownership.
  if (isOwnerProfileClause(ownerClause) && ownerProfilePrefixLength(ownerClause) >= ownerClause.length) return null;
  // A support/offer instruction may say "on <date>". Its calendar token
  // does not compete with the transaction's labelled or completed date.
  const clause = prefix.split(/[\n;!?。।]|\.(?=\s|$)/u).at(-1) ?? '';
  if (/^\s*(?:for\s+(?:help|support|offers?|promotions?|details)|(?:please\s+)?(?:call|contact|visit|log\s*in))\b/iu.test(clause)) return null;
  if (/(?:^|\n)\s*في\s*:\s*$/u.test(prefix)) return 'transactionDate';
  if (/(?:\bdue(?:\s+date)?|\bpay(?:ment)?\s+(?:by|before)|\bdeadline|\bdate\s+limite(?:\s+de\s+paiement)?|\bfällig\s+am|支払期限|अंतिम\s+तिथि|\bfecha\s+límite\s+de\s+pago|\bscadenza|भुगतान\s+की\s+अंतिम\s+तिथि|تاريخ\s+استحقاق\s+الدفع|تاريخ\s+(?:الاستحقاق|الإستحقاق)|مستحق(?:ة)?\s*(?:بتاريخ)?|قبل\s+تاريخ)\s*(?:(?:is|on|by|before)\s*)?[:：=-]?\s*$/iu.test(prefix)) return 'dueDate';
  if (/(?:\bstatement\s+(?:date|dated|generated|issued)|\bgenerated|\bissued|تاريخ\s+(?:الكشف|كشف\s+الحساب|الإصدار|الاصدار))\s*(?:(?:is|on)\s*)?[:：=-]?\s*$/iu.test(prefix)) return 'statementDate';
  if (/(?:\b(?:transaction|purchase|payment|posting)\s+date|\bdate|\bdatum|利用日|日時|تاريخ\s+(?:العملية|العمليه|المعاملة|المعامله))\s*(?:(?:is|on)\s*)?[:：=-]?\s*$/iu.test(prefix)) return 'transactionDate';
  // These are the ordinary date-introducing words in the supplied language
  // packs; require an actual date token immediately after them.
  if (/(?:\b(?:on|dated|le|am|el|il|op|em)|بتاريخ)\s*$/iu.test(prefix)) return 'transactionDate';
  const suffix = text.slice(end, Math.min(text.length, end + 180));
  // New-language date contexts require the surrounding transaction predicate;
  // a reference number next to a date-like token is not a date field.
  if (/^\s+tarihinde\s+/u.test(suffix) && /işyerinde(?:ki)?\s+[A-Z]{3}/u.test(suffix) &&
      !/\b(?:ref(?:erence)?|id)\s*[:#-]?\s*$/iu.test(prefix)) return 'transactionDate';
  if (/^\s+को\s+(?:कार्ड|आपके\s+कार्ड)/u.test(suffix) &&
      (/^\s*$/u.test(prefix) || /रिफंड\s+राशि\s*$/u.test(prefix))) return 'transactionDate';
  if (/于$/u.test(prefix) && (/^在[^。]{1,96}消费/u.test(suffix) || /^存入/u.test(suffix))) return 'transactionDate';
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const lineEnd = text.indexOf('\n', end);
  const before = text.slice(lineStart, start).trim();
  const after = text.slice(end, lineEnd < 0 ? text.length : lineEnd).trim();
  if (!before && /^(?:\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?)?[.]?$/iu.test(after)) return 'transactionDate';
  return null;
};

const fieldFrom = (observations: DateObservation[]): UniversalField<string> => {
  if (!observations.length) return missingUniversalField();
  const values = [...new Set(observations.flatMap((item) => item.values))];
  const issues = [...new Set(observations.flatMap((item) => item.issues))];
  const uncertain = observations.some((item) => item.values.length !== 1);
  const explicit = values.length === 1 && !uncertain;
  return {
    value: explicit ? values[0] : null,
    evidence: explicit ? 'explicit' : values.length ? 'ambiguous' : 'missing',
    alternatives: explicit ? [] : values,
    spans: observations.map((item) => item.span),
    issues: values.length > 1 && !issues.includes('ambiguous-date-order') ? [...issues, 'conflicting-dates'] : issues,
  };
};

export function extractUniversalDates(
  normalizedText: string,
  context: UniversalParseContext,
  moneySpans: readonly SourceSpan[],
): Pick<UniversalBankEvent, DateRole> {
  const observations: Record<DateRole, DateObservation[]> = { transactionDate: [], dueDate: [], statementDate: [] };
  for (const match of normalizedText.matchAll(DATE_TOKENS)) {
    const span = { start: match.index!, end: match.index! + match[0].length };
    if (moneySpans.some((money) => span.start < money.end && span.end > money.start)) continue;
    const role = dateRole(normalizedText, span.start, span.end);
    // Only a transaction date is completed from the message's own day; a due
    // or statement date can lie ahead of it and stays as printed.
    const referenceDay = role === 'transactionDate' ? context.referenceDay : undefined;
    if (role) observations[role].push({ span, ...valuesFor(match[0], context.dateOrder, referenceDay) });
  }
  return {
    transactionDate: fieldFrom(observations.transactionDate),
    dueDate: fieldFrom(observations.dueDate),
    statementDate: fieldFrom(observations.statementDate),
  };
}
