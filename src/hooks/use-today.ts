import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

const sameLocalDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** Keep relative spending windows current even when a report stays open overnight. */
export function useReportingClock(dayOnly = false) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function schedule(current: Date) {
      // A local day can last 23 or 25 hours.
      const midnight = new Date(current.getFullYear(), current.getMonth(), current.getDate() + 1);
      timer = setTimeout(refresh, midnight.getTime() - current.getTime());
    }
    function refresh() {
      const current = new Date();
      setNow(previous => dayOnly && sameLocalDay(previous, current) ? previous : current);
      schedule(current);
    }
    schedule(new Date());
    const subscription = AppState.addEventListener('change', (state) => {
      clearTimeout(timer);
      if (state === 'active') refresh();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [dayOnly]);
  return [now, setNow] as const;
}

/**
 * "Now", refreshed every time the app returns to the foreground.
 *
 * Use this only for text finer than a day ("scanned 5 min ago"). Its value is
 * a new object on every resume, so a memo keyed on it recomputes on every
 * app switch.
 */
export function useResumeClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') setNow(new Date());
    });
    return () => subscription.remove();
  }, []);
  return now;
}

/** Calls back when the app returns on another day than the one it was left on. */
export function useReturnOnAnotherDay(returned: (left: Date, now: Date) => void): void {
  const latest = useRef(returned);
  useEffect(() => { latest.current = returned; });
  useEffect(() => {
    let left: Date | null = null;
    const subscription = AppState.addEventListener('change', (next) => {
      const now = new Date();
      if (next !== 'active') {
        left ??= now;
        return;
      }
      const since = left;
      left = null;
      if (since && !sameLocalDay(since, now)) latest.current(since, now);
    });
    return () => subscription.remove();
  }, []);
}

/**
 * Today's date, refreshed at local midnight and on returning to the foreground.
 *
 * Tab screens stay mounted for the life of the process, so a `useMemo(() =>
 * new Date(), [])` on one of them is the date the app was OPENED, not today.
 * After midnight Bills filed "Mark paid" on yesterday's date and under the
 * previous month's key, Wallet's "this month" figures stopped moving, and a
 * due that had just become overdue still read as upcoming. Home already
 * refreshed its clock on resume; this is that behaviour, shared.
 *
 * The object changes only when the local calendar day does. Every consumer
 * reads it at day granularity (ISO date, month key, days until), and handing
 * back a fresh Date on each resume invalidated their ledger-wide memos on
 * every app switch: Wallet, Bills and Cards re-walked the ledger (or, while
 * frozen behind another tab, on the next tab focus) although the answer could
 * not have changed. Time-of-day text uses `useResumeClock`.
 */
export function useToday(): Date {
  return useReportingClock(true)[0];
}
