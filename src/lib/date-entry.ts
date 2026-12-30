/**
 * A date a person enters, kept as YYYY-MM-DD: whether it is a real day, and
 * tidying it while it is typed. Every form asks here, so none of them takes
 * 31 February.
 */

import { isRealISODate } from '@/lib/calendar-date';

export { isRealISODate };

/** A real day in a year of four digits: "0026-01-05" is a slip of the finger, not a date. */
export function isEnteredDate(value: string): boolean {
  return value[0] !== '0' && isRealISODate(value);
}

/** "٣١" and "۳۱" are 31: an Arabic or Persian keyboard types its own digits. */
export function westernDigits(text: string): string {
  return text.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15));
}

/**
 * The dashes of a date appear while it is typed. Each waits for the digit
 * after it, so deleting backwards works.
 */
export function tidyTypedDate(input: string): string {
  const value = westernDigits(input.trim().replace(/[\u200e\u200f\u061c]/g, ''));
  if (!/^\d{4}[-/]?\d{0,2}[-/]?\d{0,2}$/.test(value)) return value;
  const digits = value.replace(/[-/]/g, '');
  return [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6)].filter(Boolean).join('-');
}

/** Typed text that is no date: a day the calendar does not have, or one not written out yet. */
export function typedDateProblem(value: string): 'impossible' | 'unfinished' | null {
  if (value === '' || isEnteredDate(value)) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? 'impossible' : 'unfinished';
}

/** The day a calendar opens on: the date already there, else today, kept inside the limits. */
export function calendarDay(value: string, today: string, min?: string, max?: string): string {
  const day = isEnteredDate(value) ? value : today;
  if (min && day < min) return min;
  return max && day > max ? max : day;
}

/** A typed day of the month: 1 to 31, or null when it is anything else. */
export function typedDayOfMonth(text: string): number | null {
  const day = Number(westernDigits(text.trim()));
  return text.trim() !== '' && Number.isInteger(day) && day >= 1 && day <= 31 ? day : null;
}
