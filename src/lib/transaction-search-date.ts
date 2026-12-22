import { numericMonthBeforeDay } from '@/lib/date-time-locale';

const months = new Map<string, number>();
[
  'jan january يناير', 'feb february فبراير', 'mar march مارس', 'apr april ابريل',
  'may مايو', 'jun june يونيو', 'jul july يوليو', 'aug august اغسطس',
  'sep sept september سبتمبر', 'oct october اكتوبر', 'nov november نوفمبر', 'dec december ديسمبر',
].forEach((names, i) => names.split(' ').forEach(name => months.set(name, i + 1)));

const two = (n: number) => String(n).padStart(2, '0');
type MatchDate = (iso: string) => boolean;

function dateMatch(year: string | undefined, month: number, day?: number): MatchDate {
  const mm = two(month);
  if (day === undefined) return iso => iso.startsWith(year + '-' + mm + '-');
  const suffix = '-' + mm + '-' + two(day);
  return year ? iso => iso === year + suffix : iso => iso.endsWith(suffix);
}

/** Match stored civil dates. Never turn a bare amount or card suffix into a date. */
export function transactionDateQuery(input: string, todayISO?: string): MatchDate | null {
  const value = input.trim().toLowerCase()
    .replace(/[\u200e\u200f\u061c\u064b-\u065f\u0640]/g, '').replace(/[إأآ]/g, 'ا')
    .replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15));
  if (todayISO && /^(today|اليوم)$/.test(value)) return iso => iso === todayISO;
  if (todayISO && /^(yesterday|امس|بالامس)$/.test(value)) {
    const previous = new Date(todayISO + 'T12:00:00Z');
    previous.setUTCDate(previous.getUTCDate() - 1);
    const yesterday = previous.toISOString().slice(0, 10);
    return iso => iso === yesterday;
  }
  if (!/\d/.test(value)) return null;
  const iso = /^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?$/.exec(value);
  if (iso) return dateMatch(iso[1], Number(iso[2]), iso[3] ? Number(iso[3]) : undefined);
  const monthYear = /^(\d{1,2})[/-](\d{4})$/.exec(value);
  if (monthYear) return dateMatch(monthYear[2], Number(monthYear[1]));
  const parts = /^(\d{1,2})([/.\-])(\d{1,2})(?:\2(\d{4}))?$/.exec(value);
  if (parts && (parts[2] !== '.' || parts[4])) {
    const a = Number(parts[1]), b = Number(parts[3]);
    const monthFirst = b > 12 || (a <= 12 && numericMonthBeforeDay());
    return monthFirst ? dateMatch(parts[4], a, b) : dateMatch(parts[4], b, a);
  }
  // Both "21 Mar 2025" and "March 21, 2025", including Arabic month names.
  const named = /^(?:(\d{1,2}) )?([a-zء-ي]+)(?: (\d{1,2}))?(?: (\d{4}))?$/.exec(
    value.replace(/[.,،\s-]+/g, ' ').trim(),
  );
  if (!named || (named[1] && named[3])) return null;
  const month = months.get(named[2]);
  if (!month) return null;
  const day = named[1] ?? named[3];
  return dateMatch(named[4], month, day ? Number(day) : undefined);
}
