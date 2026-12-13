/**
 * Sends the anonymous usage counts (src/lib/usage-counts.ts): finished days
 * only, batched in one request, at most one attempt a day, started when the
 * app is foregrounded and fully in the background of the UI. Off with "Share
 * anonymous usage counts" off, in Private Mode, while USAGE_COUNTS_URL is
 * empty, or in a tester build (development, preview and beta profiles, and
 * Android APKs that are not the Play bundle: the founder-unlock build marker),
 * so they never add to the store releases' counts. Every failure is silent; unsent days wait for the next day's attempt
 * and are dropped after a week.
 */
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { fetch as expoFetch } from 'expo/fetch';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { useAppActive } from '@/hooks/use-app-active';
import { isFounderUnlockBuild } from '@/lib/founder-pro';
import { setGrowthEventSink } from '@/lib/growth-funnel';
import { useStore, useStoreSelector } from '@/lib/store';
import {
  buildUsageReport,
  dueUsageDays,
  funnelUsage,
  openedUsage,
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
    if (!active || !allowed || !USAGE_COUNTS_URL || isFounderUnlockBuild() || inFlight.current) return;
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

/**
 * Records the day's activity (usage-counts.ts) from the app root, so it also
 * covers onboarding, which runs before the tab shell exists: the onboarding
 * funnel steps, and the first foreground of each local day with the install
 * age. The store drops both while sharing is off or in Private Mode.
 */
export function useUsageActivity(): void {
  const { recordUsageCounts, allowed, firstOpenedAt } = useStoreSelector(({ state, recordUsageCounts: record }) => ({
    recordUsageCounts: record, allowed: usageCountsAllowed(state), firstOpenedAt: state.trialStartTs,
  }));
  const active = useAppActive();

  useEffect(() => {
    setGrowthEventSink((step) => {
      const delta = funnelUsage(step, Date.now());
      if (delta) recordUsageCounts(delta);
    });
    return () => setGrowthEventSink(null);
  }, [recordUsageCounts]);

  // Counted at most once per local day (usage-counts.ts keeps `opened` at 1).
  useEffect(() => {
    if (!active || !allowed) return;
    recordUsageCounts(openedUsage(firstOpenedAt, Date.now()));
  }, [active, allowed, firstOpenedAt, recordUsageCounts]);
}
