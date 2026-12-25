/**
 * Ledger totals use the finished-day upload, at most one attempt a day.
 * First open, onboarding and checkout can flush during the visit from the
 * root, so people who never return are represented. Both run when the
 * app is foregrounded and fully in the background of the UI. Off with "Share
 * anonymous usage counts" off, in Private Mode, if USAGE_COUNTS_URL is
 * empty, or in a development or tester build (usage-counts.ts
 * usageCountsBuild: those record nothing either), so they never add to the
 * store releases' counts. Every failure is silent; unsent days wait for the
 * next day's attempt and are dropped after a week.
 */
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { fetch as expoFetch } from 'expo/fetch';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { useAppActive } from '@/hooks/use-app-active';
import { addGrowthEventSink } from '@/lib/growth-funnel';
import { isProActive } from '@/lib/purchases';
import { useStore, useStoreSelector } from '@/lib/store';
import {
  buildUsageReport,
  dueUsageDays,
  faultsCanJoin,
  funnelUsage,
  hasProgress,
  progressExpired,
  openedUsage,
  sendUsageReport,
  USAGE_COUNTS_URL,
  usageCountsAllowed,
  usageCountsBuild,
  usageCountsDue,
  usageDay,
} from '@/lib/usage-counts';
import { allowFaultNotes, readFaultNotes } from '@/lib/usage-faults';

/** A fresh random id for one day's report (never derived from the phone or the day). */
const randomBatchId = (): string =>
  Array.from(Crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');

export function useUsageCounts(): void {
  const { state, getStateSnapshot, markUsageCountsAttempted, dropSentUsageCounts } = useStore();
  const active = useAppActive();
  const inFlight = useRef(false);
  const allowed = usageCountsAllowed(state);
  const counts = state.usageCounts;
  // Read at send time: turning sharing off mid-attempt stops the request.
  const current = useRef(allowed);
  current.current = allowed;

  useEffect(() => {
    const platform = Platform.OS;
    // usageCountsAllowed already holds the build gate; named here so the send path reads complete.
    if (!active || !allowed || !USAGE_COUNTS_URL || !usageCountsBuild() || inFlight.current) return;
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
            if (!current.current || !usageCountsAllowed(getStateSnapshot())) return Promise.reject(new Error('Usage counts disabled'));
            return expoFetch(url, init as never) as unknown as Promise<Response>;
          },
        });
        if (result !== 'failed') dropSentUsageCounts(report.days.map((entry) => entry.day));
      } catch { /* never surface */ } finally { inFlight.current = false; }
    })();
  }, [active, allowed, counts, getStateSnapshot, markUsageCountsAttempted, dropSentUsageCounts]);
}

/**
 * Records the day's activity (usage-counts.ts) from the app root, so it also
 * covers onboarding, which runs before the tab shell exists: the onboarding
 * funnel steps, and the first foreground of each local day with the install
 * age. The store drops both while sharing is off or in Private Mode.
 */
export function useUsageActivity(): void {
  useProgressUpload();
  useFaultMarks();
  const { recordUsageCounts, allowed, firstOpenedAt, afterTrial, activity, openedDays } = useStoreSelector(({ state, recordUsageCounts: record }) => ({
    recordUsageCounts: record, allowed: usageCountsAllowed(state), firstOpenedAt: state.trialStartTs,
    activity: state.usageCounts?.activity, openedDays: state.usageCounts?.openedDays,
    afterTrial: state.trialStartTs > 0 && !isProActive(state),
  }));
  const active = useAppActive();

  // Its own sink beside any other (growth-funnel.ts), so no later consumer replaces it.
  useEffect(() => addGrowthEventSink((step, payload) => {
    const delta = funnelUsage(step, Date.now(), payload);
    if (delta) recordUsageCounts(delta);
  }), [recordUsageCounts]);

  // Counted at most once per local day. An open already counted today is not
  // dispatched at all (Face ID, permission sheets and Control Center all
  // foreground the app); the store would keep the same state anyway. "Today"
  // is read when the app comes forward, so an app left overnight still counts.
  useEffect(() => {
    const now = Date.now();
    if (!active || !allowed || openedDays?.[usageDay(now)] || activity?.[usageDay(now)]?.opened === 1) return;
    recordUsageCounts(openedUsage(firstOpenedAt, now, afterTrial));
  }, [active, activity, allowed, firstOpenedAt, afterTrial, openedDays, recordUsageCounts]);
}

/**
 * An error screen or a failed save leaves a mark beside the ledger, which
 * cannot be written when it happens (usage-faults.ts). A healthy start adds the
 * marks to a day that still has something to send (addFaults); the store
 * counts each once, so reading them again is harmless. While counting is off
 * they are deleted. A ledger still loading, or one that could not be read, says
 * nothing about that choice, so the marks are left alone.
 */
function useFaultMarks() {
  const active = useAppActive();
  const { ready, allowed, canJoin, record } = useStoreSelector(({ state, hydrationFailed, recordUsageCounts }) => ({
    ready: state.hydrated && !hydrationFailed, allowed: usageCountsAllowed(state),
    canJoin: faultsCanJoin(state.usageCounts, usageDay(Date.now())), record: recordUsageCounts,
  }));
  useEffect(() => {
    if (ready) void allowFaultNotes(allowed);
  }, [ready, allowed]);
  useEffect(() => {
    if (!active || !ready || !allowed || !canJoin) return;
    let stopped = false;
    void readFaultNotes().then((faults) => {
      if (!stopped && Object.keys(faults).length) record({ day: usageDay(Date.now()), events: [], faults });
    });
    return () => { stopped = true; };
  }, [active, ready, allowed, canJoin, record]);
}

/** Coalesce adjacent actions. Persist the frozen batch before the first POST.
 * A failure retries with backoff or on the next visit, using the same id.
 * There are no buyer ids, receipt data or ledger rows in this upload. */
function useProgressUpload() {
  const active = useAppActive();
  const { allowed, pending, ready, update, ensureDurable, getStateSnapshot } = useStoreSelector(({ state, updateUsageProgress, ensureDurable, getStateSnapshot }) => ({
    allowed: usageCountsAllowed(state), pending: state.usageCounts?.pendingProgress,
    ready: hasProgress(state.usageCounts, usageDay(Date.now())), update: updateUsageProgress, ensureDurable, getStateSnapshot,
  }));
  const enabled = active && allowed && !!USAGE_COUNTS_URL && (Platform.OS === 'android' || Platform.OS === 'ios');
  useEffect(() => {
    if (!enabled || pending || !ready) return;
    const timer = setTimeout(() => {
      try { update(randomBatchId(), usageDay(Date.now()), Constants.expoConfig?.version ?? ''); } catch { /* Try again on foreground. */ }
    }, 1200);
    return () => clearTimeout(timer);
  }, [enabled, pending, ready, update]);

  useEffect(() => {
    const platform = Platform.OS;
    if (!enabled || !pending || (platform !== 'android' && platform !== 'ios')) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = 30_000;
    const stillAllowed = () => {
      const latest = getStateSnapshot();
      return !stopped && usageCountsAllowed(latest) && latest.usageCounts?.pendingProgress?.batch === pending.batch;
    };
    const attempt = async () => {
      if (stopped) return;
      if (progressExpired(pending.day, Date.now())) { update(pending.batch); return; }
      try {
        await ensureDurable();
        if (!stillAllowed()) return;
        const result = await sendUsageReport(USAGE_COUNTS_URL, {
          site: 'wafra', v: 1, platform, version: pending.version, days: [pending],
        }, {
          fetch: (url, init) => !stillAllowed() ? Promise.reject(new Error('Usage counts disabled'))
            : expoFetch(url, init as never) as unknown as Promise<Response>,
        });
        if (result !== 'failed') { if (!stopped) update(pending.batch); return; }
      } catch { /* No upload without durable state. */ }
      if (!stopped) {
        timer = setTimeout(() => void attempt(), delay);
        delay = Math.min(delay * 4, 3_600_000);
      }
    };
    void attempt();
    return () => { stopped = true; clearTimeout(timer); };
  }, [enabled, pending, ensureDurable, getStateSnapshot, update]);
}
