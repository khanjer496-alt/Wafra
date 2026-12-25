import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import type { CaptureSurfaceState } from '@/hooks/use-auto-import';
import { captureNeverStarted } from '@/lib/capture-pause';
import { loadCaptureNotPaidYet, saveCaptureNotPaidYet, trackCaptureReadySince } from '@/lib/capture-pause-state';
import { loadIosMessageSetupProgress, type IosCaptureSource } from '@/lib/ios-message-onboarding';

/**
 * Automatic capture is set up and on, and days have passed without a single
 * payment (captureNeverStarted). Home then says so instead of "ready for your
 * next bank message", which would be wrong for good on a set-up that never worked.
 *
 * `ready` is whether the ledger has loaded. Before that Android can read as
 * paused, which would start the wait again at every launch.
 */
export function useCaptureNeverStarted({ ready, status, hasLiveCapture, nowMs }: {
  ready: boolean;
  status: CaptureSurfaceState;
  hasLiveCapture: boolean;
  nowMs: number;
}): { shown: boolean; route: IosCaptureSource | null; notPaidYet: () => void } {
  const [readySinceMs, setReadySinceMs] = useState<number | null>(null);
  const [notPaidYetAtMs, setNotPaidYetAtMs] = useState<number | null>(null);
  // The iPhone's own route, so the words name the automation the person made.
  const [route, setRoute] = useState<IosCaptureSource | null>(null);
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    void Promise.all([trackCaptureReadySince(status, hasLiveCapture, Date.now()), loadCaptureNotPaidYet()])
      .then(([since, notPaid]) => {
        if (!alive) return;
        setReadySinceMs(since);
        setNotPaidYetAtMs((current) => current !== null && (notPaid === null || current > notPaid) ? current : notPaid);
      });
    return () => { alive = false; };
  }, [ready, status, hasLiveCapture]);
  // The answer below is given later than the clock Home last read.
  const shown = ready && captureNeverStarted({
    status, hasLiveCapture, readySinceMs, notPaidYetAtMs, nowMs: Math.max(nowMs, notPaidYetAtMs ?? 0),
  });
  useEffect(() => {
    if (!shown || Platform.OS !== 'ios') return;
    let alive = true;
    void loadIosMessageSetupProgress().then(
      (progress) => { if (alive) setRoute(progress?.futureCaptureSource ?? null); },
      () => {},
    );
    return () => { alive = false; };
  }, [shown]);
  const notPaidYet = useCallback(() => {
    const at = Date.now();
    setNotPaidYetAtMs(at);
    void saveCaptureNotPaidYet(at);
  }, []);
  return { shown, route, notPaidYet };
}
