/**
 * Sends the anonymous usage counts (src/lib/usage-counts.ts): finished days
 * only, batched in one request, at most one attempt a day, started when the
 * app is foregrounded and fully in the background of the UI. Off with "Share
 * anonymous usage counts" off, in Private Mode, or while USAGE_COUNTS_URL is
 * empty. Every failure is silent; unsent days wait for the next day's attempt
 * and are dropped after a week.
 */
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { fetch as expoFetch } from 'expo/fetch';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { useAppActive } from '@/hooks/use-app-active';
import { useStore } from '@/lib/store';
import {
  buildUsageReport,
  dueUsageDays,
  sendUsageReport,
  USAGE_COUNTS_URL,
  usageCountsAllowed,
  usageCountsDue,
} from '@/lib/usage-counts';

/** A fresh random id for one day's report (never derived from the phone or the day). */
const randomBatchId = (): string =>
  Array.from(Crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

export function useUsageCounts(): void {
  const { state, markUsageCountsAttempted, dropSentUsageCounts } = useStore();
  const active = useAppActive();
  const inFlight = useRef(false);
  const allowed = usageCountsAllowed(state);
  const counts = state.usageCounts;
  // Read at send time: turning sharing off mid-attempt stops the request.
  const current = useRef(allowed);
  current.current = allowed;

  useEffect(() => {
    const platform = Platform.OS;
    if (!active || !allowed || !USAGE_COUNTS_URL || inFlight.current) return;
    if (platform !== 'android' && platform !== 'ios') return;
    const now = Date.now();
    if (!usageCountsDue(counts, now)) return;
    const days = dueUsageDays(counts, now);
    // A retry keeps its day's id, so the server counts that day once.
    const batches = Object.fromEntries(days.map((day) => [day, counts?.batches[day] ?? randomBatchId()]));
    const report = buildUsageReport({ ...counts!, batches: { ...counts!.batches, ...batches } }, days,
      platform, Constants.expoConfig?.version ?? '');
    markUsageCountsAttempted(batches);
    if (!report) return;
    inFlight.current = true;
    void (async () => {
      try {
        const result = await sendUsageReport(USAGE_COUNTS_URL, report, {
          fetch: (url, init) => {
            if (!current.current) return Promise.reject(new Error('Usage counts disabled'));
            return expoFetch(url, init as never) as unknown as Promise<Response>;
          },
        });
        if (result !== 'failed') dropSentUsageCounts(report.days.map((entry) => entry.day));
      } catch { /* never surface */ } finally { inFlight.current = false; }
    })();
  }, [active, allowed, counts, markUsageCountsAttempted, dropSentUsageCounts]);
}
