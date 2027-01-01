/**
 * Foreground history import is maintenance work. Main navigation is not.
 *
 * Hermes still executes the SMS parser on the JS thread. Cooperative parser
 * yields keep individual slices short, but a fixed timer cannot know that the
 * user has just started a tab transition. This process-local lease lets
 * touch/navigation code reserve the JS thread for a short quiet window. Rapid
 * taps extend the same deadline instead of queueing timers.
 */
const DEFAULT_NAVIGATION_QUIET_MS = 900;

let blockedFrom = 0;
let blockedUntil = 0;

export function prioritizeForegroundNavigation(
  quietMs = DEFAULT_NAVIGATION_QUIET_MS,
  now = Date.now(),
): void {
  if (!Number.isFinite(quietMs) || quietMs <= 0) return;
  blockedUntil = now + Math.max(quietMs, foregroundHistoryBlockedFor(now));
  blockedFrom = now;
}

/** Nothing when it began later than now: the clock was set back since, and everything would stand still for as long. */
export function foregroundHistoryBlockedFor(now = Date.now()): number {
  return now < blockedFrom ? 0 : Math.max(0, blockedUntil - now);
}

/**
 * Yield at least `minimumMs`, and longer when navigation extended the lease
 * while this task was sleeping. The minimum deadline is computed only once.
 */
export async function waitForForegroundHistoryIdle(minimumMs = 0): Promise<void> {
  const earliestResume = Date.now() + Math.max(0, minimumMs);
  for (;;) {
    const now = Date.now();
    const remaining = Math.max(earliestResume - now, foregroundHistoryBlockedFor(now));
    if (remaining <= 0) return;
    await new Promise<void>((resolve) => setTimeout(resolve, remaining));
  }
}

/** Somebody has just touched the screen: work that nobody waits for stays off the JS thread this long. */
const TOUCH_QUIET_MS = 2_500;

let touchedAt = Number.NEGATIVE_INFINITY;

/** Called for every touch anywhere in Wafra (app-root-layout.tsx). */
export function noteTouch(now = Date.now()): void {
  touchedAt = now;
}

/** A touch later than now is from before the clock was set back. */
const touchedFor = (now: number): number => now < touchedAt ? 0 : Math.max(0, touchedAt + TOUCH_QUIET_MS - now);

/** As waitForForegroundHistoryIdle, and not before the screen was left alone for a moment. */
export async function waitForUntouchedScreen(minimumMs = 0): Promise<void> {
  for (let wait = minimumMs; ; wait = touchedFor(Date.now())) {
    await waitForForegroundHistoryIdle(wait);
    if (touchedFor(Date.now()) === 0) return;
  }
}
