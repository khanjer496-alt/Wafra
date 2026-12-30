import AsyncStorage from '@react-native-async-storage/async-storage';

import type { CaptureSurfaceState } from '@/hooks/use-auto-import';
import { captureReadySince } from '@/lib/capture-pause';

/**
 * What Home's two capture notices remember. UI preferences beside the other
 * Home preferences (recap-view-state, home-widgets): one timestamp each, no
 * ledger data. A failed read or write only means the "I was away" notice may
 * show again, or the "nothing has arrived yet" one shows later.
 */
/** "I was away", on the capture-stopped notice. */
const STORAGE_KEY = 'wafra/ui/capture-pause-snooze/v1';
/** Since when capture has been set up, switched on and waiting for a first payment. */
const READY_SINCE_KEY = 'wafra/ui/capture-ready-since/v1';
/** "I haven't paid for anything yet", on the nothing-has-arrived notice. */
const NOT_PAID_YET_KEY = 'wafra/ui/capture-not-paid-yet/v1';

async function loadTime(key: string): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    const value = raw === null ? NaN : Number(raw);
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

async function saveTime(key: string, atMs: number | null): Promise<void> {
  try {
    if (atMs === null) await AsyncStorage.removeItem(key);
    else await AsyncStorage.setItem(key, String(Math.round(atMs)));
  } catch {
    // Cosmetic preference; never block Home on it.
  }
}

export async function loadCapturePauseSnooze(): Promise<number | null> {
  return loadTime(STORAGE_KEY);
}

export async function saveCapturePauseSnooze(atMs: number): Promise<void> {
  await saveTime(STORAGE_KEY, atMs);
}

/**
 * Moves the start of the wait on for this status and returns it. Call it
 * whenever the status or `hasLiveCapture` changes, but not before the ledger
 * has loaded: until then Android can read as 'paused', which would end the wait.
 */
export async function trackCaptureReadySince(
  status: CaptureSurfaceState, hasLiveCapture: boolean, nowMs: number,
): Promise<number | null> {
  const kept = await loadTime(READY_SINCE_KEY);
  const next = captureReadySince(status, hasLiveCapture, kept, nowMs);
  if (next !== kept) await saveTime(READY_SINCE_KEY, next);
  return next;
}

export async function loadCaptureNotPaidYet(): Promise<number | null> {
  return loadTime(NOT_PAID_YET_KEY);
}

export async function saveCaptureNotPaidYet(atMs: number): Promise<void> {
  await saveTime(NOT_PAID_YET_KEY, atMs);
}
