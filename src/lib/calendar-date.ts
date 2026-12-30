/** A day that exists on the calendar, written YYYY-MM-DD: "2026-02-28", never "2026-02-30". */
export function isRealISODate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  // A day past the end of its month either makes no date at all or rolls into
  // the next month, so it never reads back as itself.
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
