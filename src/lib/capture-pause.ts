/**
 * "Bank texts seem to have stopped" — a deliberately conservative check.
 *
 * Wafra cannot see the inbox, only the captures that reached the ledger. A
 * quiet week can be a holiday, a cash week or a new card, so a false alarm is
 * worse than a late one. The rule therefore needs:
 *
 *   - at least 14 days between the first and the latest live capture it can
 *     see (a new user has no "usual" yet),
 *   - at least MIN_CAPTURES live captures in the recent window,
 *   - a current silence longer than max(3 days, 3 × the person's typical gap
 *     between captures), where "typical" is the median gap in the window.
 *
 * "I was away" is recorded as a timestamp and treated as if a capture had
 * arrived then: the banner returns only if the silence continues past the
 * same threshold measured from that moment. Nothing here reads message text.
 *
 * Pure and dependency-free so the date arithmetic is testable on its own.
 *
 * captureNeverStarted, at the end, covers what this cannot: a set-up that has
 * never delivered anything has no rhythm to fall silent from.
 */
import type { CaptureSurfaceState } from '@/hooks/use-auto-import';

export const DAY_MS = 86_400_000;
/** History needed before a "usual" rhythm exists. */
const MIN_HISTORY_MS = 14 * DAY_MS;
/** Floor on the silence that can ever count as stopped. */
const MIN_SILENCE_MS = 3 * DAY_MS;
/**
 * How long a new set-up may stay quiet. Three full days always reach past a
 * weekend to a working day, and no shorter silence is mentioned above either.
 */
const FIRST_CAPTURE_WAIT_MS = MIN_SILENCE_MS;
/** How much longer than usual the silence must be. */
const GAP_MULTIPLIER = 3;
/** Captures needed in the window for a median to mean anything. */
const MIN_CAPTURES = 6;
/** Rhythm is read from recent captures only; habits change. */
const RHYTHM_WINDOW_MS = 90 * DAY_MS;
/** A clock skewed into the future is not evidence of a recent capture. */
const FUTURE_TOLERANCE_MS = DAY_MS;

type CaptureRhythm = 'several-a-day' | 'about-daily' | 'every-few-days';

interface CapturePauseInput {
  /** Epoch ms of live captures (bank text, app alert, Apple Pay). Any order. */
  captureTimes: readonly number[];
  nowMs: number;
  /** When the person last said "I was away", or null. */
  snoozedAtMs: number | null;
}

interface CapturePause {
  stopped: boolean;
  lastCaptureMs: number;
  /** Whole days since the last capture (not since the snooze). */
  silentDays: number;
  typicalGapMs: number;
  thresholdMs: number;
  rhythm: CaptureRhythm;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}

function captureRhythm(typicalGapMs: number): CaptureRhythm {
  if (typicalGapMs <= DAY_MS / 2) return 'several-a-day';
  if (typicalGapMs <= DAY_MS * 1.5) return 'about-daily';
  return 'every-few-days';
}

/**
 * Null when there is not enough history to say anything. Otherwise the
 * measured rhythm and whether the current silence is long enough to mention.
 */
export function detectCapturePause(input: CapturePauseInput): CapturePause | null {
  const { nowMs } = input;
  if (!Number.isFinite(nowMs)) return null;
  const times = input.captureTimes
    .filter((ms) => Number.isFinite(ms) && ms > 0 && ms <= nowMs + FUTURE_TOLERANCE_MS)
    .sort((a, b) => a - b);
  if (times.length < MIN_CAPTURES) return null;
  const first = times[0]!;
  const last = times[times.length - 1]!;
  if (last - first < MIN_HISTORY_MS) return null;

  const windowStart = last - RHYTHM_WINDOW_MS;
  const recent = times.filter((ms) => ms >= windowStart);
  if (recent.length < MIN_CAPTURES) return null;
  const gaps: number[] = [];
  for (let i = 1; i < recent.length; i += 1) gaps.push(recent[i]! - recent[i - 1]!);
  const typicalGapMs = median(gaps);
  const thresholdMs = Math.max(MIN_SILENCE_MS, GAP_MULTIPLIER * typicalGapMs);

  const snooze = input.snoozedAtMs !== null && Number.isFinite(input.snoozedAtMs) && input.snoozedAtMs <= nowMs
    ? input.snoozedAtMs : null;
  const quietSince = snooze !== null && snooze > last ? snooze : last;
  const silence = nowMs - quietSince;
  return {
    stopped: silence > thresholdMs,
    lastCaptureMs: last,
    silentDays: Math.max(0, Math.floor((nowMs - last) / DAY_MS)),
    typicalGapMs,
    thresholdMs,
    rhythm: captureRhythm(typicalGapMs),
  };
}

const isPast = (ms: number | null, nowMs: number): ms is number =>
  ms !== null && Number.isFinite(ms) && ms > 0 && ms <= nowMs;

/**
 * When the wait for a first payment began, to be kept between runs
 * (trackCaptureReadySince in capture-pause-state).
 *
 * The ledger records no set-up time, so an install from before this version
 * starts counting the first time it runs. Only days on which a payment could
 * have arrived may count: switching off, running out of free days or undoing
 * the set-up ends the wait. A status still being worked out leaves it alone.
 */
export function captureReadySince(
  status: CaptureSurfaceState, hasLiveCapture: boolean, readySinceMs: number | null, nowMs: number,
): number | null {
  if (hasLiveCapture) return null;
  if (!Number.isFinite(nowMs) || status === 'checking' || status === 'queue-warning' || status === 'migration-retry') return readySinceMs;
  if (status !== 'waiting-for-alert') return null;
  return isPast(readySinceMs, nowMs) ? readySinceMs : nowMs;
}

interface CaptureNeverStartedInput {
  /**
   * Home's capture status. Only 'waiting-for-alert' counts: set up, switched
   * on, permitted, and allowed by free days or Pro. Adding by hand and a
   * missing permission are 'off'; an unfinished set-up is 'needs-automation'.
   */
  status: CaptureSurfaceState;
  /** Any bank text, app alert or Apple Pay payment has ever arrived. */
  hasLiveCapture: boolean;
  readySinceMs: number | null;
  /** When the person last said "I haven't paid for anything yet", or null. */
  notPaidYetAtMs: number | null;
  nowMs: number;
}

/**
 * Set up and switched on for more than three days, and nothing has ever
 * arrived. "I haven't paid for anything yet" starts the three days again.
 */
export function captureNeverStarted(input: CaptureNeverStartedInput): boolean {
  const { status, hasLiveCapture, readySinceMs, notPaidYetAtMs, nowMs } = input;
  if (status !== 'waiting-for-alert' || hasLiveCapture || !isPast(readySinceMs, nowMs)) return false;
  const waitingSince = isPast(notPaidYetAtMs, nowMs) ? Math.max(readySinceMs, notPaidYetAtMs) : readySinceMs;
  return nowMs - waitingSince > FIRST_CAPTURE_WAIT_MS;
}
