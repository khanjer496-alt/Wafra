import React, {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { useReturnOnAnotherDay, useToday } from '@/hooks/use-today';
import { runAfterFirstFrames } from '@/lib/after-first-frames';
import { currentMonthPeriod, periodOnDay, type Period } from '@/lib/period';
import { useStoreSelector } from '@/lib/store';

interface PeriodContextValue {
  period: Period;
  setPeriod: (p: Period) => void;
  resetPeriod: () => void;
}

const PeriodContext = createContext<PeriodContextValue | null>(null);

/**
 * Session-scoped reporting period shared by Home, Insights, Transactions,
 * and Budgets. Deliberately not persisted: the app always opens on the
 * current month, which is what a fresh glance should show.
 *
 * Android can keep one session alive for days, so the day counts too. Today,
 * 7 days, this month and this year follow it. Any other period stays while the
 * person is looking, and is let go when they come back on another day.
 */
export function PeriodProvider({ children }: { children: React.ReactNode }) {
  const today = useToday();
  const state = useStoreSelector(({ state }) => ({
    hydrated: state.hydrated,
    monthStartDay: state.monthStartDay,
  }));
  const [period, setPeriodState] = useState<Period>(() => currentMonthPeriod());
  const previousStartDay = useRef(state.monthStartDay);
  const previousDay = useRef(today);

  /**
   * Whether the user chose this period themselves.
   *
   * A ref rather than state: it must not schedule a render of its own, and the
   * effect below has to read it as of the moment it runs rather than as of the
   * render that queued it.
   */
  const chosenByUser = useRef(false);

  const setPeriod = useCallback((p: Period) => {
    chosenByUser.current = true;
    setPeriodState(p);
  }, []);

  const resetPeriod = useCallback(() => {
    chosenByUser.current = false;
    setPeriodState(currentMonthPeriod());
  }, []);

  useReturnOnAnotherDay((left, now) => {
    if (!chosenByUser.current) return;
    const followed = periodOnDay(period, now, now) ?? periodOnDay(period, left, now);
    if (followed) setPeriodState(followed);
    else resetPeriod();
  });

  /**
   * Re-answer "which month is it" once the month start day is actually known.
   *
   * `currentMonthPeriod` reads the start day from a module global that
   * `setMonthStartDay` fills in from persisted settings, and that happens
   * during HYDRATION — after this provider's first render. So the initial
   * value above is always computed with the default start of the 1st, whatever
   * the user set, and nothing ever revisited it.
   *
   * With a start day of the 27th on 2 August that is not a cosmetic slip. The
   * initialiser answers "2026-08"; hydration then moves every date from the
   * 1st to the 26th into "2026-07"; and the app sits on a month whose first
   * day has not arrived yet. Home reported AED 0 in, AED 0 out and AED 0 saved
   * over a ledger holding thirty-nine transactions.
   *
   * Keyed on the start day as well as on hydration, so changing the setting
   * moves the app to the month that now contains today instead of stranding it
   * on the old boundary. A period the user picked is left alone — they are
   * looking at March on purpose — unless it was the day, week, month or year
   * they were in, which goes on with the day.
   */
  useEffect(() => {
    const boundaryChanged = previousStartDay.current !== state.monthStartDay;
    previousStartDay.current = state.monthStartDay;
    const was = previousDay.current;
    previousDay.current = today;
    if (chosenByUser.current) {
      if (was !== today) setPeriodState(previous => periodOnDay(previous, was, today) ?? previous);
      return;
    }
    // Preserve expensive dashboard projections on mount and hydration. The
    // same key can still cover different dates after a salary-day change.
    const next = currentMonthPeriod(today);
    setPeriodState(previous =>
      !boundaryChanged && previous.mode === 'month' && next.mode === 'month' && previous.key === next.key
        ? previous
        : next,
    );
  }, [state.hydrated, state.monthStartDay, today]);

  const value = useMemo(
    () => ({ period, setPeriod, resetPeriod }),
    [period, setPeriod, resetPeriod],
  );

  return <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>;
}

/**
 * Keeps a tab nobody can see out of the tap that changes the period.
 *
 * Every tab reads this context, so choosing a year on Home also recomputed the
 * hidden Spending tab in the same turn, which was most of the freeze after the
 * tap. While `paused`, the tab below keeps the period it last showed and moves
 * to the new one once the app is idle again. Shown before that, it renders the
 * live period at once.
 */
export function PeriodPauseBoundary({ paused, children }: { paused: boolean; children: React.ReactNode }) {
  const live = usePeriod();
  const [shown, setShown] = useState(live);
  if (!paused && shown !== live) setShown(live);
  useEffect(() => {
    if (!paused || shown === live) return undefined;
    const job = runAfterFirstFrames(() => startTransition(() => setShown(live)), { delayMs: 600 });
    return () => job.cancel();
  }, [live, paused, shown]);
  return <PeriodContext.Provider value={paused ? shown : live}>{children}</PeriodContext.Provider>;
}

export function usePeriod(): PeriodContextValue {
  const ctx = useContext(PeriodContext);
  if (!ctx) throw new Error('usePeriod must be used within PeriodProvider');
  return ctx;
}
