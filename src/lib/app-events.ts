import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { AppState as RNAppState, Platform } from 'react-native';

import {
  addGrowthEventSink,
  type GrowthEvent,
  type GrowthEventPayload,
} from '@/lib/growth-funnel';
import {
  MAX_APP_EVENTS_BODY_BYTES,
  MAX_APP_EVENTS_PER_BATCH,
  TRANSACTION_ADDED_SOURCES,
  installAgeBucket,
  localDayKey,
  rowsBucket,
  sanitizeAppEvent,
  statementFormatOf,
  type AppEvent,
  type AppEventName,
  type AppEventProperty,
  type TransactionAddedSource,
} from '@/lib/app-events-policy';
import { transactionSource } from '@/lib/transaction-source';
import type { ImportBatchInput, Transaction } from '@/lib/types';

/**
 * Anonymous usage counts: the phone half.
 *
 * Events go to Wafra's own relay (POST /v1/events), which writes one counted
 * data point per event to Workers Analytics Engine. What may be sent is the
 * allowlist in app-events-policy.ts; every event is rebuilt from it here and
 * again on the Worker. No identifier leaves the phone. See
 * docs/product-analytics.md.
 *
 * What this module keeps on the phone, all under `wafra:app-events:` and
 * outside the ledger, none of it ever sent as such: the local day of the last
 * `app_opened` (dedupe), whether `onboarding_started` was already counted on
 * this install, and per-source integer counts of rows that Android background
 * capture added while no screen was open, until the next foreground start.
 *
 * Sending happens only when all of these hold: the store says consent is
 * `allowed` ("Share anonymous usage counts" on, the default, and Private Mode
 * off, read from a ledger that loaded), the platform is iOS or Android, a
 * relay is configured, and the build opted in: a store release built with
 * EXPO_PUBLIC_APP_EVENTS=1, or a development build with
 * EXPO_PUBLIC_APP_EVENTS_IN_DEV=1. Preview, tester and internal builds send
 * nothing.
 *
 * Until the store has read the ledger, consent is `unknown`: up to
 * MAX_HELD_EVENTS events wait in memory, are queued if consent becomes
 * `allowed`, and are dropped if it becomes `denied`.
 *
 * Batching is in memory only: at most MAX_APP_EVENTS_PER_BATCH events wait,
 * they are sent a minute after the first one or when the app goes to the
 * background, and a failed send is dropped. Turning consent off drops what
 * waits and aborts a request in flight. Like growth-funnel.ts, nothing here
 * may throw into money, onboarding, permissions or navigation.
 */

/**
 * React Native and Expo define this global; the test harness compiles this
 * module in isolation and does not. Declared as possibly undefined so the
 * `typeof` guard below stays meaningful in both (same as relay.ts).
 */
declare const __DEV__: boolean | undefined;

export type AppEventTransport = (body: string, signal: AbortSignal) => Promise<void>;
export type AppEventProps = Partial<Record<AppEventProperty, string | null>>;
/** The store's answer. `unknown` until the ledger, and with it any opt-out, has been read. */
export type AppEventsConsent = 'unknown' | 'allowed' | 'denied';

/** Local day of the last `app_opened`. Dedupe only; never sent. */
const LAST_OPENED_DAY_KEY = 'wafra:app-events:last-opened-day:v1';
/** Set once `onboarding_started` has been counted on this install. */
const ONBOARDING_STARTED_KEY = 'wafra:app-events:onboarding-started:v1';
/** Per-source integer counts from Android background capture, until the next foreground start. */
const PENDING_BACKGROUND_KEY = 'wafra:app-events:pending-transactions:v1';
/** Events wait this long for company before one request carries them all. */
const FLUSH_DELAY_MS = 60_000;
/** Events that may wait in memory before the store has answered. */
const MAX_HELD_EVENTS = 20;
const REQUEST_TIMEOUT_MS = 10_000;
/**
 * A batch that adds more rows than this at once is a bulk read (a history or
 * first scan), not rows added one by one, and is not counted per row.
 */
const MAX_COUNTED_IMPORT_ROWS = 25;
/**
 * A Review row counts as a live capture only if it arrived on a live channel
 * and its alert is this recent; older rows come from history and catch-up reads.
 */
const LIVE_REVIEW_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
const LIVE_REVIEW_CHANNELS: readonly string[] = ['delivery', 'push', 'shortcut'];

let transport: AppEventTransport | null = null;
let consent: AppEventsConsent = 'unknown';
let firstOpenedAt = 0;
let held: AppEvent[] = [];
let queue: AppEvent[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let openCheck: Promise<void> | null = null;
const inFlight = new Set<AbortController>();
/** Serializes the read-modify-write of the small stored values below. */
let storageChain: Promise<void> = Promise.resolve();
let started = false;

function dropQueued(): void {
  queue = [];
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
}

function abortInFlight(): void {
  for (const controller of inFlight) controller.abort();
  inFlight.clear();
}

/** This build on this platform may count at all (a store release, or a dev build that opted in). */
function buildMayCount(): boolean {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return false;
  const devBuild = typeof __DEV__ !== 'undefined' && __DEV__ === true;
  // Read as literal process.env.EXPO_PUBLIC_* members so Expo inlines them.
  return devBuild
    ? process.env.EXPO_PUBLIC_APP_EVENTS_IN_DEV === '1'
    : process.env.EXPO_PUBLIC_APP_EVENTS === '1';
}

function eligible(): boolean {
  return !!transport && buildMayCount();
}

function sending(): boolean {
  return consent === 'allowed' && eligible();
}

function appVersion(): string {
  return Constants.expoConfig?.version ?? '';
}

function serialize(task: () => Promise<void>): Promise<void> {
  const run = storageChain.then(task).catch(() => {
    // Usage counts never fail anything else.
  });
  storageChain = run;
  return run;
}

/** Where requests go. Null (the default) sends nothing. */
export function setAppEventTransport(next: AppEventTransport | null): void {
  transport = next;
  if (!next) {
    held = [];
    dropQueued();
  }
}

function enqueue(event: AppEvent): void {
  if (queue.length >= MAX_APP_EVENTS_PER_BATCH) return;
  queue.push(event);
  flushTimer ??= setTimeout(() => {
    flushTimer = null;
    void flushAppEvents();
  }, FLUSH_DELAY_MS);
}

/**
 * The store's answer, and the ledger's first-open time (`trialStartTs`) for
 * the install-age bucket. `allowed` releases what was held and counts today's
 * open; `denied` drops everything waiting, aborts a request in flight and
 * clears the background counts.
 */
export function setAppEventsConsent(next: { consent: AppEventsConsent; firstOpenedAt: number }): void {
  try {
    const was = consent;
    consent = next.consent;
    firstOpenedAt = next.firstOpenedAt;
    if (consent !== 'allowed') {
      dropQueued();
      abortInFlight();
    }
    if (consent === 'denied') {
      held = [];
      void serialize(() => AsyncStorage.removeItem(PENDING_BACKGROUND_KEY));
      return;
    }
    if (consent === 'allowed' && was !== 'allowed') {
      const waiting = held;
      held = [];
      for (const event of waiting) enqueue(event);
      void noteAppOpened();
      void drainBackgroundCounts();
    }
  } catch {
    // Counting can never block the store.
  }
}

/** Queue one event. Anything not allowlisted is dropped here, silently. */
export function trackAppEvent(name: AppEventName, props: AppEventProps = {}): void {
  try {
    if (!eligible() || consent === 'denied') return;
    // platform and app_version are always this app's own, never the caller's.
    const event = sanitizeAppEvent({ name, props: { ...props, platform: Platform.OS, app_version: appVersion() } });
    if (!event) return;
    if (consent === 'unknown') {
      if (held.length < MAX_HELD_EVENTS) held.push(event);
      return;
    }
    enqueue(event);
  } catch {
    // Counting can never block the action it counts.
  }
}

/** Send what is waiting, once. A failure drops it: no retry, nothing on disk. */
export async function flushAppEvents(): Promise<void> {
  const events = queue;
  dropQueued();
  const send = transport;
  if (events.length === 0 || !send || !sending()) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  inFlight.add(controller);
  try {
    const body = JSON.stringify({ events });
    if (body.length > MAX_APP_EVENTS_BODY_BYTES) return;
    await send(body, controller.signal);
  } catch {
    // Dropped.
  } finally {
    clearTimeout(timer);
    inFlight.delete(controller);
  }
}

/**
 * `app_opened`, at most once per local calendar day. The day is marked before
 * the event is queued, so a crash or a failed send can lose a day's open but
 * never count it twice.
 */
export function noteAppOpened(now = Date.now()): Promise<void> {
  if (openCheck) return openCheck;
  const run = (async () => {
    try {
      if (!sending()) return;
      const today = localDayKey(new Date(now));
      if ((await AsyncStorage.getItem(LAST_OPENED_DAY_KEY)) === today) return;
      if (!sending()) return;
      await AsyncStorage.setItem(LAST_OPENED_DAY_KEY, today);
      trackAppEvent('app_opened', { install_age: installAgeBucket(firstOpenedAt, now) });
    } catch {
      // Not counted today.
    }
  })();
  openCheck = run;
  void run.finally(() => {
    if (openCheck === run) openCheck = null;
  });
  return run;
}

type SourceFields = Pick<Transaction, 'source' | 'viaPush' | 'captureSource' | 'smsKey' | 'walletBound'>;
type CountedBatch = Pick<ImportBatchInput, 'historyImport' | 'parserRereadComplete' | 'recentRereadParserVersion'>;

/** How a ledger row arrived, in the allowlist's words. */
export function transactionAddedSource(row: SourceFields): TransactionAddedSource {
  // iPhone rows the Shortcut relay delivered are bank texts to transactionSource.
  if (row.captureSource === 'shortcut') return 'shortcut';
  switch (transactionSource(row)) {
    case 'manual': return 'manual';
    case 'bank-text': return 'sms';
    case 'notification': return 'bank_notification';
    case 'apple-pay': return 'apple_pay';
    case 'statement': return 'statement';
    default: return 'other';
  }
}

/**
 * The rows of a durable import batch that count one by one, or none.
 * Statement rows are counted once per file as `statement_imported` instead,
 * and backfills (history pages, full and recent re-reads, any batch of more
 * than MAX_COUNTED_IMPORT_ROWS rows) are not counted per row at all.
 */
function liveImportRows<T extends SourceFields>(batch: CountedBatch, rows: readonly T[]): readonly T[] {
  if (batch.historyImport || batch.parserRereadComplete || batch.recentRereadParserVersion !== undefined) return [];
  const live = rows.filter((row) => transactionSource(row) !== 'statement');
  return live.length > MAX_COUNTED_IMPORT_ROWS ? [] : live;
}

/** One `transaction_added` per row that a single, already durable action added. */
export function noteTransactionsAdded(rows: readonly SourceFields[]): void {
  try {
    for (const row of rows) trackAppEvent('transaction_added', { source: transactionAddedSource(row) });
  } catch {
    // Callers run this after a durable write; it must never fail that write.
  }
}

/** Rows a durable foreground import batch added (see liveImportRows). */
export function noteImportedTransactions(batch: CountedBatch, rows: readonly SourceFields[]): void {
  try {
    noteTransactionsAdded(liveImportRows(batch, rows));
  } catch {
    // Never fails the import it counts.
  }
}

/**
 * A Review row confirmed into the ledger, counted only as a live capture: it
 * came on a live channel (SMS delivery, a notification, a Shortcut) and its
 * alert is at most a few days old. History and inbox catch-up reads, email,
 * statement and pasted rows are not counted.
 */
export function noteReviewPromoted(
  review: { channel: string; observedAt: number } | undefined,
  row: SourceFields,
  now = Date.now(),
): void {
  try {
    if (!review || !LIVE_REVIEW_CHANNELS.includes(review.channel)) return;
    if (!(now - review.observedAt <= LIVE_REVIEW_MAX_AGE_MS)) return;
    if (transactionSource(row) === 'statement') return;
    noteTransactionsAdded([row]);
  } catch {
    // Never fails the promotion it counts.
  }
}

/** One `statement_imported` for a statement file whose rows are durably filed. */
export function noteStatementImported(fileName: string, rows: number): void {
  try {
    const bucket = rowsBucket(rows);
    if (!bucket) return;
    trackAppEvent('statement_imported', { format: statementFormatOf(fileName), rows: bucket });
  } catch {
    // Never fails the import it counts.
  }
}

function readBackgroundCounts(raw: string | null): Partial<Record<TransactionAddedSource, number>> {
  const counts: Partial<Record<TransactionAddedSource, number>> = {};
  let parsed: unknown = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    return counts;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return counts;
  for (const source of TRANSACTION_ADDED_SOURCES) {
    const value = (parsed as Record<string, unknown>)[source];
    if (typeof value === 'number' && Number.isInteger(value) && value > 0) {
      counts[source] = Math.min(value, MAX_APP_EVENTS_PER_BATCH);
    }
  }
  return counts;
}

/**
 * Android background capture with no screen open writes the ledger without
 * the store, so it cannot queue events. After its durable save it adds the
 * rows it would have counted (same rule as a foreground import) to small
 * per-source integers here. Nothing else is stored: no ids, no dates. The
 * next foreground start sends them once consent is `allowed`, or clears them.
 */
export function recordBackgroundTransactions(
  batch: CountedBatch,
  rows: readonly SourceFields[],
  ledger: { shareUsageCounts?: boolean; privateMode?: boolean },
): Promise<void> {
  try {
    if (!buildMayCount() || ledger.shareUsageCounts === false || ledger.privateMode === true) return Promise.resolve();
    const live = liveImportRows(batch, rows);
    if (live.length === 0) return Promise.resolve();
    const sources = live.map(transactionAddedSource);
    return serialize(async () => {
      const counts = readBackgroundCounts(await AsyncStorage.getItem(PENDING_BACKGROUND_KEY));
      let total = Object.values(counts).reduce((sum, value) => sum + (value ?? 0), 0);
      for (const source of sources) {
        if (total >= MAX_APP_EVENTS_PER_BATCH) break;
        counts[source] = (counts[source] ?? 0) + 1;
        total += 1;
      }
      await AsyncStorage.setItem(PENDING_BACKGROUND_KEY, JSON.stringify(counts));
    });
  } catch {
    return Promise.resolve();
  }
}

/**
 * Turn the background counts into `transaction_added` events and clear them.
 * Cleared before queueing: a crash can lose them, never count them twice.
 */
export function drainBackgroundCounts(): Promise<void> {
  return serialize(async () => {
    if (consent !== 'allowed') return;
    const raw = await AsyncStorage.getItem(PENDING_BACKGROUND_KEY);
    if (raw === null) return;
    await AsyncStorage.removeItem(PENDING_BACKGROUND_KEY);
    if (!sending()) return;
    const counts = readBackgroundCounts(raw);
    for (const source of TRANSACTION_ADDED_SOURCES) {
      for (let i = 0; i < (counts[source] ?? 0); i += 1) trackAppEvent('transaction_added', { source });
    }
  });
}

/** `onboarding_started` counts installs, not launches: once per install. */
function noteOnboardingStarted(props: AppEventProps): void {
  if (!eligible() || consent === 'denied') return;
  void serialize(async () => {
    if ((await AsyncStorage.getItem(ONBOARDING_STARTED_KEY)) === '1') return;
    if (!eligible() || consent === 'denied') return;
    await AsyncStorage.setItem(ONBOARDING_STARTED_KEY, '1');
    trackAppEvent('onboarding_started', props);
  });
}

function forwardGrowthEvent(event: GrowthEvent, payload: GrowthEventPayload): void {
  const props: AppEventProps = {
    focus: payload.focus,
    tracking: payload.tracking,
    alerts: payload.alerts,
    placement: payload.placement,
    outcome: payload.outcome,
    source: payload.source,
  };
  if (event === 'onboarding_started') noteOnboardingStarted(props);
  else trackAppEvent(event, props);
}

/** Forward the onboarding funnel and follow foreground/background. Once per process. */
export function startAppEvents(): void {
  if (started) return;
  started = true;
  addGrowthEventSink(forwardGrowthEvent);
  RNAppState.addEventListener('change', (next) => {
    if (next === 'active') {
      void noteAppOpened();
      void drainBackgroundCounts();
    } else if (next === 'background') void flushAppEvents();
  });
}
