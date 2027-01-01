/**
 * Anonymous usage counts: how bank alerts fared on this phone, per day, as
 * plain numbers. The owner's question is the real auto-add rate per country;
 * every parser figure so far comes from synthetic messages.
 *
 * What is counted, per local day and per (capture path, market):
 *   - autoAdded            rows a bank alert added to the ledger on its own
 *   - autoAddedChecking    of those, rows added marked "Checking"
 *   - confirmedLater       an auto-added row marked "Checking" / "Auto-added —
 *                          check" later confirmed (a proof, or "Looks right")
 *   - review               alerts sent to Review
 *   - ignored              bank alerts the parser read as not a transaction
 *                          (declined, codes, holds, card notices)
 *   - correctedOrDeleted   an auto-added row the person later undid, deleted
 *                          or corrected (amount or direction): the real
 *                          wrong-money signal; at most once per row
 *
 * PRIVACY. A report carries only those six integers per bucket, the bucket's
 * closed-vocabulary path, a two-letter market, the platform, the app version
 * and a random batch id drawn fresh for every upload (never stored on the server
 * past de-duplication, never reused across days). Never amounts, merchants,
 * senders, message text, account, card, row or device identifiers.
 * `validateUsageReport` is the last gate: it rebuilds the payload from the
 * closed vocabulary, so nothing a caller adds by mistake can leave the phone.
 *
 * Activity, per local day and for the phone as a whole (no market, no path):
 * whether the app was opened that day with a coarse install age, the
 * onboarding milestones, goal categories, coarse step durations, exact return
 * day milestones, day-zero activation, one active open each Monday–Sunday
 * week and transactions the person added (by hand,
 * from Review, or Apple Pay on a linked card; bank alerts that post on their
 * own are already `autoAdded` above), statement files imported (with a
 * row-count range and the file type), budgets created or updated, and two
 * failures: Wafra's error screen was shown, and a save failed (no error text;
 * they arrive as marks left beside the ledger, usage-faults.ts). Whole
 * numbers only, from the closed list in USAGE_ACTIVITY_COUNTERS.
 *
 * Device-only bookkeeping (`rows`): the random local ids of rows this phone
 * auto-added in the last 35 days, with their path and market, so a later
 * correction is attributed to the path that made the row. It never leaves the
 * phone, is never in a backup, and Erase all data removes it with the ledger.
 *
 * Nothing is recorded or sent while "Share anonymous usage counts" is off or
 * Private Mode is on, or on a simulator, development or tester build (usageCountsBuild);
 * nothing is sent if USAGE_COUNTS_URL is empty.
 */
import { isDevice } from 'expo-device';

import { isCheckingMarker } from '@/lib/best-effort-autopost';
import type { CaptureLedgerAdapter } from '@/lib/capture-executor';
import { toISODate } from '@/lib/format';
import { isFounderUnlockBuild } from '@/lib/founder-pro';
import type { GrowthEventPayload } from '@/lib/growth-funnel';
import { APPLE_PAY_SOURCE_KEY, transactionSource } from '@/lib/transaction-source';
import {
  ACTIVATION_COUNTERS, COHORT_ACTIVATION, COHORT_PROGRESS, COHORT_RETURNS, COHORT_STEPS,
  MILESTONES, RETURN_COUNTERS, SETUP_COUNTERS, alreadySeen, isMilestone, setupCounters,
  type CohortCounter, type SeenMilestones,
} from '@/lib/usage-setup';
import type { AppState, ImportBatchInput, Transaction } from '@/lib/types';
import type { ReviewEntry } from '@/lib/alert-review-tray';

/**
 * Pulse's app-counts endpoint (the publisher's own analytics Worker), the full
 * URL the report is posted to. Emptying it stops every build from sending
 * (same guard as the shared format library).
 */
export const USAGE_COUNTS_URL: string = 'https://pulse.nasidaapps.com/app-counts';

export const USAGE_PATHS = ['android-sms', 'android-notification', 'ios-live', 'ios-history'] as const;
export type UsagePath = (typeof USAGE_PATHS)[number];

export const USAGE_METRICS = [
  'autoAdded', 'autoAddedChecking', 'confirmedLater', 'review', 'ignored', 'correctedOrDeleted',
] as const;
export type UsageMetric = (typeof USAGE_METRICS)[number];
export type UsageCounts = Partial<Record<UsageMetric, number>>;

export interface UsageEvent { path: UsagePath; market: string; metric: UsageMetric }

/** The onboarding funnel (growth-funnel.ts), counted per day. */
export const USAGE_FUNNEL_STEPS = [
  'onboarding_started', 'onboarding_focus_selected', 'onboarding_tracking_selected', 'onboarding_alerts_selected',
  'onboarding_history_gap_import_opened', 'onboarding_value_previewed', 'onboarding_privacy_seen',
  'capture_setup_started', 'capture_permission_granted', 'capture_permission_denied', 'capture_setup_failed',
  'manual_tracking_selected', 'onboarding_completed', 'post_import_pro_opened',
] as const;
export type UsageFunnelStep = (typeof USAGE_FUNNEL_STEPS)[number];

/** Closed Wafra UI outcomes. A device unlock is never proof of payment. */
export const CHECKOUT_COUNTERS = [
  'checkout_coverage', 'open_after_trial', 'paywall_onboarding', 'paywall_screen', 'paywall_sheet',
  'paywall_after_trial', 'prices_both', 'prices_weekly_only', 'prices_yearly_only', 'prices_missing',
  'billing_unavailable', 'checkout_weekly', 'checkout_yearly', 'checkout_purchased', 'checkout_pending',
  'checkout_unconfirmed', 'checkout_cancelled', 'checkout_failed', 'checkout_unavailable',
  'restore_started', 'restore_active', 'restore_empty', 'restore_failed',
  'play_catalog_empty', 'play_catalog_error', 'play_catalog_rejected', 'play_prices_recovered',
  // Why, always recorded beside play_catalog_error, which every Pulse that counts prices knows.
  'play_catalog_unavailable', 'play_catalog_connection', 'play_catalog_refused',
  'play_restore_connection', 'play_restore_unavailable', 'play_restore_unknown', 'play_restore_recovered',
] as const;
export type CheckoutCounter = (typeof CHECKOUT_COUNTERS)[number];

/** Wafra's error screen was shown; a save failed. The ledger cannot be written then: see usage-faults.ts. */
export const FAULT_COUNTERS = ['error_screen_shown', 'save_failed'] as const;
export type FaultCounter = (typeof FAULT_COUNTERS)[number];
/** Local day of the failure -> how many. Stays on the phone; a report carries only the sum. */
export type FaultNotes = Record<string, Partial<Record<FaultCounter, number>>>;
/** Counters of the same upload that every version of Pulse knows. */
const FAULT_CARRIERS = ['opened', ...USAGE_FUNNEL_STEPS] as const;

const PROGRESS_KEYS = [
  'opened', ...USAGE_FUNNEL_STEPS, ...CHECKOUT_COUNTERS, ...SETUP_COUNTERS, ...RETURN_COUNTERS,
  ...COHORT_PROGRESS, 'weekly_active', ...FAULT_COUNTERS,
] as const;
const TRANSACTION_COUNTERS = ['tx_manual', 'tx_sms', 'tx_bank_notification', 'tx_shortcut', 'tx_apple_pay', 'tx_other'] as const;

/** Whole-number activity counters of one day. `opened` is 0 or 1. */
export const USAGE_ACTIVITY_COUNTERS = [
  ...PROGRESS_KEYS,
  ...ACTIVATION_COUNTERS,
  ...COHORT_ACTIVATION,
  ...TRANSACTION_COUNTERS,
  'statements_imported', 'statement_rows_1_10', 'statement_rows_11_100', 'statement_rows_101_1000',
  'statement_rows_1000_plus', 'statement_csv', 'statement_pdf', 'statement_xlsx', 'statement_ofx', 'statement_other',
  'budgets_created', 'budgets_updated',
] as const;
export type UsageActivityCounter = (typeof USAGE_ACTIVITY_COUNTERS)[number];

/** Days between the first open and the open being counted, as a range. */
export const USAGE_INSTALL_AGES = ['d0', 'd1', 'd2_7', 'd8_30', 'd31_90', 'd90_plus'] as const;
export type UsageInstallAge = (typeof USAGE_INSTALL_AGES)[number];

/** One day's activity. `installAge` is present exactly when `opened` is 1. */
export type UsageActivity = Partial<Record<UsageActivityCounter, number>> & { installAge?: UsageInstallAge };

/** One recording: events of one local day, plus auto-added rows to remember (device only). */
export interface UsageDelta {
  day: string;
  events: UsageEvent[];
  /** Aligned with ImportBatchInput.transactions; null for a row that is not counted. */
  addedRows?: ({ path: UsagePath; market: string; pending: boolean } | null)[];
  /** Remembered rows whose mark was settled here (counted once as confirmed). */
  settledRows?: string[];
  /** Activity counters to add to the day (opened: set once per day). */
  activity?: UsageActivity;
  /** Device only. The first open has a known, valid timestamp on this local day. */
  firstDayOpen?: true;
  /** Marks read from usage-faults.ts, counted or not. A recording of its own: nothing else is read beside it. */
  faults?: FaultNotes;
}

interface UsageRowMemo {
  /** Path code. */
  p: UsagePath;
  /** Market. */
  m: string;
  /** Local day the row was added (for pruning). */
  d: string;
  /** Still marked "Checking" / "Auto-added — check". */
  c?: 1;
}

export interface UsageCountsStore {
  v: 1;
  /** Local day -> `${path}|${market}` -> counts. Unsent days only. */
  days: Record<string, Record<string, UsageCounts>>;
  /** Local day -> activity counters still to be batched. */
  activity: Record<string, UsageActivity>;
  /** `onboarding_started` was counted on this phone: it counts installs, not launches. */
  onboardingStarted?: true;
  /** Local de-duplication only. Neither this map nor a persistent identifier is uploaded. */
  seen?: SeenMilestones;
  observedFirstDay?: true;
  /** Local date of the new day-zero measure and most recent active Monday. Never uploaded. */
  cohortDay?: string;
  activeWeek?: string;
  /** Device only, never sent: local row id -> where it came from. */
  rows: Record<string, UsageRowMemo>;
  /** One frozen batch and local open guards. No durable install identifier. */
  pendingProgress?: UsageReportDay & { version: string };
  openedDays?: Record<string, true>;
  /** Device only: how many of each day's failure marks are already counted, so each counts once. */
  faults?: FaultNotes;
  /** Random report id per day, drawn on the first send attempt and reused on retry. */
  batches: Record<string, string>;
  /** Last send attempt (epoch ms): at most one a day. */
  lastAttemptAt: number | null;
}

/** At most one upload attempt a day. */
export const USAGE_COUNTS_ATTEMPT_MS = 24 * 60 * 60 * 1000;
/** Unsent days older than this are dropped, sent or not. */
const MAX_DAYS_KEPT = 7;
const MAX_ROWS_KEPT = 2000;
const ROW_MEMO_DAYS = 35;
const MAX_COUNT = 1_000_000;
const MAX_BUCKETS_PER_DAY = 64;
/** Pulse refuses an activity counter above this. */
const MAX_ACTIVITY_COUNT = 10_000;
/** A batch adding more rows than this is a bulk read, not rows added one by one. */
const MAX_COUNTED_BATCH_ROWS = 25;
/** A Review row confirmed later than this after its alert is a catch-up, not a live capture. */
const LIVE_REVIEW_MAX_AGE_MS = 3 * 86_400_000;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MARKET_RE = /^[A-Z]{2}$/;
const BATCH_RE = /^[a-f0-9]{32}$/;
const VERSION_RE = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const ROW_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export const emptyUsageCountsStore = (): UsageCountsStore =>
  ({ v: 1, days: {}, activity: {}, rows: {}, batches: {}, lastAttemptAt: null });

export function clearedUsageCounts(store?: UsageCountsStore): UsageCountsStore {
  const day = Object.keys(store?.openedDays ?? {}).sort().at(-1);
  return {
    ...emptyUsageCountsStore(),
    ...(day ? { openedDays: { [day]: true as const } } : {}),
    ...(store?.activeWeek ? { activeWeek: store.activeWeek } : {}),
  };
}

const isPath = (value: unknown): value is UsagePath => (USAGE_PATHS as readonly unknown[]).includes(value);
const isMetric = (value: unknown): value is UsageMetric => (USAGE_METRICS as readonly unknown[]).includes(value);
const isInstallAge = (value: unknown): value is UsageInstallAge => (USAGE_INSTALL_AGES as readonly unknown[]).includes(value);
const validDay = (value: unknown): value is string =>
  typeof value === 'string' && DAY_RE.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`));
const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
const count = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_COUNT ? value : null;

/** A two-letter market, or ZZ ("unknown"). Nothing else can become a market. */
export const usageMarket = (value: unknown): string => {
  const upper = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return MARKET_RE.test(upper) ? upper : 'ZZ';
};

/** Local calendar day of an instant. */
export const usageDay = (now: number): string => toISODate(new Date(now));

// The label is already a local date. Calendar arithmetic in UTC avoids DST
// shifting the day or week boundary.
function mondayOf(day: string): string {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}

/**
 * React Native defines this global; the host test harness does not. Declared
 * as possibly undefined so the `typeof` guard below means the same in both.
 */
declare const __DEV__: boolean | undefined;

/**
 * This build may count at all: not a development build and not a tester
 * build (the founder-unlock build marker: development, preview and beta
 * profiles, and Android APKs that are not the Play bundle). A tester build
 * records nothing, so its counts can never be sent later by a store build.
 */
export const usageCountsBuild = (): boolean =>
  !(typeof __DEV__ !== 'undefined' && __DEV__ === true) && !isFounderUnlockBuild() && isDevice === true;

/** Recording and sending are allowed: a counting build, the switch on (default) and Private Mode off. */
export const usageCountsAllowed = (state: Pick<AppState, 'hydrated' | 'privateMode' | 'shareUsageCounts'>): boolean =>
  state.hydrated === true && state.privateMode !== true && state.shareUsageCounts !== false && usageCountsBuild();

/** The market the parser routed a row to: its marker's, else the ledger's launch pack, else the country. */
export const usageMarketOf = (
  row: { bestEffort?: { market?: string } } | null | undefined,
  state: Pick<AppState, 'marketId' | 'country'>,
): string => {
  if (row?.bestEffort?.market) return usageMarket(row.bestEffort.market);
  if (state.marketId === 'AE' || state.marketId === 'SA') return state.marketId;
  return usageMarket(state.country);
};

/** Resolves the capture path of one row or Review item; null for one that is not counted. */
export type UsagePathOf = (item: { channel?: string; viaPush?: boolean }) => UsagePath | null;

/** Android: an app notification or an SMS (history reads are SMS too). */
export const androidUsagePath: UsagePathOf = (item) =>
  item.viaPush === true || item.channel === 'push' ? 'android-notification' : 'android-sms';
export const fixedUsagePath = (path: UsagePath): UsagePathOf => () => path;
/** Stable resolvers, so a wrapped ledger keeps one identity across hook mounts. */
export const iosLiveUsagePath: UsagePathOf = fixedUsagePath('ios-live');
export const iosHistoryUsagePath: UsagePathOf = fixedUsagePath('ios-history');

/* ── recording ────────────────────────────────────────────────────────── */

const bucketKey = (path: UsagePath, market: string): string => `${path}|${market}`;

const pruneRows = (rows: Record<string, UsageRowMemo>, today: string): Record<string, UsageRowMemo> => {
  const cutoff = usageDay(Date.parse(`${today}T12:00:00`) - ROW_MEMO_DAYS * 86_400_000);
  const kept = Object.entries(rows).filter(([, memo]) => memo.d >= cutoff);
  kept.sort((a, b) => (a[1].d < b[1].d ? 1 : a[1].d > b[1].d ? -1 : 0));
  return Object.fromEntries(kept.slice(0, MAX_ROWS_KEPT));
};

const pruneDays = <T>(days: Record<string, T>): Record<string, T> =>
  Object.fromEntries(Object.entries(days).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, MAX_DAYS_KEPT + 1));

/**
 * Add a recording. `ids` are the materialized ids of the batch rows that
 * `delta.addedRows` is aligned with. Returns the same object when nothing changed.
 */
export function applyUsageDelta(
  store: UsageCountsStore | undefined,
  delta: UsageDelta | undefined,
  ids: readonly string[] = [],
): UsageCountsStore {
  const base = store ?? emptyUsageCountsStore();
  if (!delta || !validDay(delta.day)) return base;
  if (delta.faults) return addFaults(base, delta.day, delta.faults);
  const events = Array.isArray(delta.events)
    ? delta.events.filter((event) => isPath(event?.path) && isMetric(event?.metric)) : [];
  const added = (delta.addedRows ?? []).flatMap((row, index) => {
    const id = ids[index];
    return row && isPath(row.path) && typeof id === 'string' && ROW_ID_RE.test(id) ? [{ id, row }] : [];
  });
  // A proof's confirmation counts only for a row still marked now: "Looks right" may have come first.
  const settled = [...new Set(delta.settledRows ?? [])].filter((id) => typeof id === 'string' && base.rows[id]?.c);
  for (const id of settled) events.push({ path: base.rows[id].p, market: base.rows[id].m, metric: 'confirmedLater' });
  // Existing installations may have added rows long before these milestones
  // shipped. Only count activation for installations observed on day zero.
  let counters = delta.activity;
  const captured = events.some((event) => event.metric === 'autoAdded');
  if (base.observedFirstDay) {
    const transaction = count(counters?.statements_imported) || TRANSACTION_COUNTERS.some((key) => count(counters?.[key]));
    if (captured || transaction) counters = {
      ...counters, ...(captured ? { first_capture: 1 } : {}), first_transaction: 1,
    };
  }
  const activity = addActivity(base, delta, counters, captured);
  if (events.length === 0 && added.length === 0 && !activity) return base;
  if (events.length === 0 && added.length === 0) return { ...base, ...activity };
  const day = { ...(base.days[delta.day] ?? {}) };
  for (const event of events) {
    const key = bucketKey(event.path, usageMarket(event.market));
    if (!day[key] && Object.keys(day).length >= MAX_BUCKETS_PER_DAY) continue;
    const counts = { ...(day[key] ?? {}) };
    counts[event.metric] = Math.min(MAX_COUNT, (counts[event.metric] ?? 0) + 1);
    day[key] = counts;
  }
  const rows = { ...base.rows };
  for (const id of settled) { const { c: _c, ...rest } = rows[id]; rows[id] = rest; }
  for (const { id, row } of added) {
    rows[id] = { p: row.path, m: usageMarket(row.market), d: delta.day, ...(row.pending ? { c: 1 as const } : {}) };
  }
  return {
    ...base,
    ...activity,
    days: pruneDays({ ...base.days, ...(events.length ? { [delta.day]: day } : {}) }),
    rows: added.length ? pruneRows(rows, delta.day) : settled.length ? rows : base.rows,
  };
}

const carriesFaults = (activity: UsageActivity | undefined): boolean =>
  !!activity && FAULT_CARRIERS.some((key) => !!activity[key]);

/** This day still has an open or an onboarding step to send, so failure marks can leave with it. */
export const faultsCanJoin = (store: UsageCountsStore | undefined, day: string): boolean =>
  carriesFaults(store?.activity?.[day]);

/**
 * Adds the failure marks not counted yet to `day`, usually today's open.
 *
 * Pulse drops a counter it does not know, but refuses a report with a day that
 * holds nothing else, and an older Pulse does not know these two. So they only
 * ever join a day beside a counter it does know that leaves in the same upload;
 * without one the marks wait where they are for the next day's open.
 */
function addFaults(base: UsageCountsStore, day: string, notes: FaultNotes): UsageCountsStore {
  if (!faultsCanJoin(base, day)) return base;
  const current: UsageActivity = { ...base.activity[day] };
  // Only the days still marked: a mark that is gone cannot be counted again.
  const counted: FaultNotes = {};
  let changed = false;
  for (const [noted, marks] of Object.entries(notes)) {
    if (!validDay(noted)) continue;
    for (const key of FAULT_COUNTERS) {
      const before = base.faults?.[noted]?.[key] ?? 0;
      const total = Math.max(before, count(marks?.[key]) ?? 0);
      if (total) counted[noted] = { ...counted[noted], [key]: total };
      if (total === before) continue;
      current[key] = Math.min(MAX_ACTIVITY_COUNT, (current[key] ?? 0) + total - before);
      changed = true;
    }
  }
  return changed ? { ...base, activity: { ...base.activity, [day]: current }, faults: pruneDays(counted) } : base;
}

/**
 * The activity a delta adds to its day, or null when it adds nothing. `opened`
 * is set once per day with its install age; `onboarding_started` counts once
 * per phone.
 */
function addActivity(
  base: UsageCountsStore, { day, firstDayOpen }: UsageDelta, added: UsageActivity | undefined, captured: boolean,
): Pick<UsageCountsStore, 'activity' | 'onboardingStarted' | 'seen' | 'observedFirstDay' | 'cohortDay' | 'activeWeek'> | null {
  if (!added) return null;
  // The coverage flag and the trial observation belong to this one open.
  if (added.opened && (base.openedDays?.[day] || base.activity?.[day]?.opened)) return null;
  const current: UsageActivity = { ...(base.activity?.[day] ?? {}) };
  let changed = false;
  let onboardingStarted = base.onboardingStarted;
  let seen = base.seen;
  let observedFirstDay = base.observedFirstDay;
  let { cohortDay, activeWeek } = base;
  // Travel can shift the original timestamp to a different local date. Use
  // the recorded day label for every age and return field on this open.
  const cohortAge = added.opened && cohortDay ? (Date.parse(day) - Date.parse(cohortDay)) / 86_400_000 : undefined;
  if (cohortAge !== undefined) {
    added = { ...added, installAge: ageRange(cohortAge) };
    for (const key of RETURN_COUNTERS) delete added[key];
    const milestone = RETURN_COUNTERS.find((key) => key === `return_d${cohortAge}`);
    if (milestone) added[milestone] = 1;
  }
  for (const key of USAGE_ACTIVITY_COUNTERS) {
    const n = count(added[key]);
    // Derived strictly from accepted opens and actions below; failures only from their marks (addFaults).
    if (!n || key === 'weekly_active' || key.startsWith('cohort_') || (FAULT_COUNTERS as readonly string[]).includes(key)) continue;
    if (key === 'opened') {
      if (current.opened === 1 || base.openedDays?.[day] || !isInstallAge(added.installAge)) continue;
      current.opened = 1;
      current.installAge = added.installAge;
      if (added.installAge === 'd0') observedFirstDay = true;
    } else if (isMilestone(key)) {
      // Updated builds may resume a legacy onboarding halfway through.
      // Don't mix those completions into a newly measured start population.
      if (key === 'setup_start' ? base.onboardingStarted
        : key.startsWith('setup_') ? !seen?.setup_start : !observedFirstDay) continue;
      if (seen && alreadySeen(seen, key)) continue;
      seen = { ...seen, [key]: true };
      current[key] = 1;
    } else {
      if (key === 'onboarding_started') {
        if (onboardingStarted) continue;
        onboardingStarted = true;
      }
      current[key] = Math.min(MAX_ACTIVITY_COUNT, (current[key] ?? 0) + n);
    }
    changed = true;
  }
  if (!changed) return null;
  const mark = (key: CohortCounter) => {
    if (seen?.[key]) return;
    seen = { ...seen, [key]: true };
    current[key] = 1;
  };
  if (added.opened && current.opened) {
    const week = mondayOf(day);
    if (!activeWeek || activeWeek < week) {
      activeWeek = week;
      current.weekly_active = 1;
    }
    // A legacy day-zero flag is not evidence of a measured cohort open.
    // A same-day setup_start may arrive before this first foreground effect.
    if (firstDayOpen && current.installAge === 'd0' && !base.observedFirstDay && !base.activeWeek &&
        !base.openedDays && (!base.onboardingStarted || current.setup_start)) {
      cohortDay = day;
      mark('cohort_open');
    }
    if (cohortAge === 1 || cohortAge === 3 || cohortAge === 7 || cohortAge === 30) mark(`cohort_d${cohortAge}`);
  }
  if (day === cohortDay) {
    if (current.setup_start) mark('cohort_setup');
    if (seen?.cohort_setup) {
      for (const [source, key] of COHORT_STEPS) if (current[source]) mark(key);
    }
    // Actions can precede the open on startup. These stay in the finished-day
    // report alongside the original ledger counts, even if setup was staged.
    const auto = captured || (firstDayOpen && Object.values(base.days[day] ?? {}).some((row) => row.autoAdded));
    if (auto) mark('cohort_capture');
    if (auto || current.statements_imported || TRANSACTION_COUNTERS.some((key) => current[key])) mark('cohort_transaction');
    if (current.setup_budget_set || current.budgets_created) mark('cohort_budget');
  }
  return {
    activity: pruneDays({ ...(base.activity ?? {}), [day]: current }),
    ...(onboardingStarted ? { onboardingStarted } : {}),
    ...(seen ? { seen } : {}),
    ...(observedFirstDay ? { observedFirstDay } : {}),
    ...(cohortDay ? { cohortDay } : {}),
    ...(activeWeek ? { activeWeek } : {}),
  };
}

/**
 * The counts after one recording, or null when nothing may be recorded: the
 * switch is off, Private Mode is on, the ledger is not loaded, or there is no
 * recording. Never throws.
 */
export function recordedUsage(
  state: Pick<AppState, 'hydrated' | 'privateMode' | 'shareUsageCounts' | 'usageCounts'>,
  delta: UsageDelta | null | undefined,
): UsageCountsStore | null {
  if (!delta || !usageCountsAllowed(state)) return null;
  try {
    return applyUsageDelta(state.usageCounts, delta);
  } catch {
    return null;
  }
}

/** Merge two recordings of the same day (callers record "now", so days agree). */
const mergeDeltas = (a: UsageDelta | undefined, b: UsageDelta): UsageDelta =>
  !a || a.day !== b.day ? b : {
    day: b.day,
    events: [...a.events, ...b.events],
    ...(a.addedRows || b.addedRows ? { addedRows: b.addedRows ?? a.addedRows } : {}),
    ...(a.settledRows || b.settledRows ? { settledRows: [...(a.settledRows ?? []), ...(b.settledRows ?? [])] } : {}),
    ...(a.activity || b.activity ? { activity: sumActivity(a.activity, b.activity) } : {}),
  };

const sumActivity = (a: UsageActivity | undefined, b: UsageActivity | undefined): UsageActivity => {
  const sum: UsageActivity = { ...a };
  for (const key of USAGE_ACTIVITY_COUNTERS) {
    if (b?.[key]) sum[key] = key === 'opened' ? 1 : (sum[key] ?? 0) + (b[key] ?? 0);
  }
  if (b?.installAge) sum.installAge = b.installAge;
  return sum;
};

const isAlertRow = (row: Pick<Transaction, 'source' | 'captureSource'>): boolean =>
  row.source === 'sms' && row.captureSource !== 'pdf' && row.captureSource !== 'csv' && row.captureSource !== 'email';

/**
 * What one capture import adds: every bank-alert row it posts, those marked
 * "Checking", and earlier marked rows its proofs confirmed.
 */
export function captureImportUsage(
  state: Pick<AppState, 'marketId' | 'country' | 'usageCounts'>,
  input: Pick<ImportBatchInput, 'transactions' | 'updates'>,
  pathOf: UsagePathOf,
  now: number,
): UsageDelta | null {
  const events: UsageEvent[] = [];
  const addedRows = input.transactions.map((row) => {
    const path = isAlertRow(row) ? pathOf(row) : null;
    if (!path) return null;
    const market = usageMarketOf(row, state);
    events.push({ path, market, metric: 'autoAdded' });
    if (isCheckingMarker(row.bestEffort)) events.push({ path, market, metric: 'autoAddedChecking' });
    return { path, market, pending: row.bestEffort !== undefined };
  });
  // Earlier marked rows this batch's proofs settle: counted as confirmed when the batch is written.
  const memo = state.usageCounts?.rows ?? {};
  const settledRows = (input.updates ?? []).flatMap((update) =>
    update.clearBestEffort === true && !update.remove && memo[update.id]?.c ? [update.id] : []);
  if (events.length === 0 && settledRows.length === 0) return null;
  return { day: usageDay(now), events, addedRows, ...(settledRows.length ? { settledRows } : {}) };
}

/** Review items a staging call newly admitted (in the tray after, not before). */
export function reviewStageUsage(
  before: readonly Pick<ReviewEntry, 'id'>[],
  after: readonly ReviewEntry[],
  staged: readonly ReviewEntry[],
  state: Pick<AppState, 'marketId' | 'country'>,
  pathOf: UsagePathOf,
  now: number,
): UsageDelta | null {
  const known = new Set(before.map((item) => item.id));
  const stagedIds = new Set(staged.map((item) => item.id));
  const market = usageMarketOf(null, state);
  const events = after.flatMap((item): UsageEvent[] => {
    if (known.has(item.id) || !stagedIds.has(item.id)) return [];
    const path = pathOf(item);
    return path ? [{ path, market, metric: 'review' }] : [];
  });
  return events.length ? { day: usageDay(now), events } : null;
}

/** Bank alerts the parser read as not a transaction. */
export function ignoredUsage(
  rows: readonly { channel?: string }[],
  state: Pick<AppState, 'marketId' | 'country'>,
  pathOf: UsagePathOf,
  now: number,
): UsageDelta | null {
  const market = usageMarketOf(null, state);
  const events = rows.flatMap((row): UsageEvent[] => {
    const path = pathOf(row);
    return path ? [{ path, market, metric: 'ignored' }] : [];
  });
  return events.length ? { day: usageDay(now), events } : null;
}

/**
 * The person acted on rows this phone auto-added. `correctedOrDeleted`
 * counts once per row and forgets it; `confirmedLater` counts only a row
 * still marked and clears the mark. Rows the phone did not count are ignored.
 */
export function personUsage(
  store: UsageCountsStore | undefined,
  rows: readonly Pick<Transaction, 'id'>[],
  metric: 'confirmedLater' | 'correctedOrDeleted',
  now: number,
): UsageCountsStore | undefined {
  if (!store || rows.length === 0) return store;
  const memo = { ...store.rows };
  const events: UsageEvent[] = [];
  for (const row of rows) {
    const known = memo[row.id];
    if (!known || (metric === 'confirmedLater' && !known.c)) continue;
    events.push({ path: known.p, market: known.m, metric });
    if (metric === 'correctedOrDeleted') delete memo[row.id];
    else { const { c: _c, ...rest } = known; memo[row.id] = rest; }
  }
  if (events.length === 0) return store;
  return applyUsageDelta({ ...store, rows: memo }, { day: usageDay(now), events });
}

/**
 * A capture ledger that records what passes through it. Posted rows travel
 * with their batch (`ImportBatchInput.usage`), so they are written in the same
 * encrypted write as the rows; Review admissions and ignored alerts are handed
 * to `record`. Gated by the switch and Private Mode at every call.
 */
type CountingLedger<T> = T & { noteDeclined: NonNullable<CaptureLedgerAdapter['noteDeclined']> };
// One wrapper per inner importBatch and path: callers that compare adapters by their methods (the
// shared iPhone capture coordinator) keep seeing the same ledger across hook mounts.
const wrappers = new WeakMap<object, Map<UsagePathOf, { inner: CaptureLedgerAdapter; record: unknown; ledger: unknown }>>();

export function countingCaptureLedger<T extends CaptureLedgerAdapter>(
  inner: T,
  pathOf: UsagePathOf,
  record: (delta: UsageDelta) => void,
  now: () => number = Date.now,
): CountingLedger<T> {
  const byPath = wrappers.get(inner.importBatch) ?? new Map();
  wrappers.set(inner.importBatch, byPath);
  const cached = byPath.get(pathOf);
  const sameInner = cached && cached.record === record && (Object.keys(inner) as (keyof CaptureLedgerAdapter)[])
    .every((key) => cached.inner[key] === inner[key]) && Object.keys(cached.inner).length === Object.keys(inner).length;
  if (cached && sameInner && now === Date.now) return cached.ledger as CountingLedger<T>;
  const ledger = wrapCountingLedger(inner, pathOf, record, now);
  if (now === Date.now) byPath.set(pathOf, { inner, record, ledger });
  return ledger;
}

function wrapCountingLedger<T extends CaptureLedgerAdapter>(
  inner: T,
  pathOf: UsagePathOf,
  record: (delta: UsageDelta) => void,
  now: () => number,
): CountingLedger<T> {
  const allowed = () => usageCountsAllowed(inner.getState());
  // Counting must never change or stop a capture: every failure here is dropped.
  const quietly = <R>(count: () => R): R | null => { try { return count(); } catch { return null; } };
  const stage = inner.stageReviewAlerts;
  return {
    ...inner,
    importBatch: (input, qualifications) => {
      const usage = quietly(() => (allowed() ? captureImportUsage(inner.getState(), input, pathOf, now()) : null));
      return inner.importBatch(usage ? { ...input, usage: mergeDeltas(input.usage, usage) } : input, qualifications);
    },
    ...(stage ? {
      stageReviewAlerts: (items, qualifications, sourceBindings, mode) => {
        const before = inner.getState().reviewTray?.pending ?? [];
        const receipt = stage(items, qualifications, sourceBindings, mode);
        quietly(() => {
          if (!(receipt.admitted > 0) || !allowed()) return;
          const state = inner.getState();
          const delta = reviewStageUsage(before, state.reviewTray?.pending ?? [], items, state, pathOf, now());
          if (delta) record(delta);
        });
        return receipt;
      },
    } : {}),
    noteDeclined: (rows: readonly { channel?: string }[]) => quietly(() => {
      if (rows.length === 0 || !allowed()) return;
      const delta = ignoredUsage(rows, inner.getState(), pathOf, now());
      if (delta) record(delta);
    }) ?? undefined,
  };
}

/* ── activity ────────────────────────────────────────────────────────── */

const activityDelta = (activity: UsageActivity, now: number): UsageDelta =>
  ({ day: usageDay(now), events: [], activity });

/**
 * Whole local calendar days between the first open (`trialStartTs`) and now,
 * as a range. The date itself is never sent; an unknown or future first open
 * counts as today.
 */
function daysSinceFirstOpen(firstOpenedAt: number | undefined, now: number): number {
  const at = typeof firstOpenedAt === 'number' && Number.isFinite(firstOpenedAt) && firstOpenedAt > 0 &&
    firstOpenedAt <= now ? firstOpenedAt : now;
  const first = new Date(at);
  const today = new Date(now);
  return Math.round((Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) -
    Date.UTC(first.getFullYear(), first.getMonth(), first.getDate())) / 86_400_000);
}

export function usageInstallAge(firstOpenedAt: number | undefined, now: number): UsageInstallAge {
  return ageRange(daysSinceFirstOpen(firstOpenedAt, now));
}

function ageRange(days: number): UsageInstallAge {
  if (days <= 0) return 'd0';
  if (days === 1) return 'd1';
  if (days <= 7) return 'd2_7';
  if (days <= 30) return 'd8_30';
  if (days <= 90) return 'd31_90';
  return 'd90_plus';
}

/** The app was opened today (counted once per local day). */
export const openedUsage = (firstOpenedAt: number | undefined, now: number, afterTrial?: boolean): UsageDelta => {
  const days = daysSinceFirstOpen(firstOpenedAt, now);
  const milestone = RETURN_COUNTERS.find((key) => key === `return_d${days}`);
  const delta = activityDelta({ opened: 1, installAge: ageRange(days),
    ...(milestone ? { [milestone]: 1 } : {}),
    ...(afterTrial === undefined ? {} : { checkout_coverage: 1 }),
    ...(afterTrial ? { open_after_trial: 1 } : {}) }, now);
  // Unknown and future timestamps still use the historical d0 age fallback.
  if (days === 0 && typeof firstOpenedAt === 'number' && firstOpenedAt > 0 && firstOpenedAt <= now) delta.firstDayOpen = true;
  return delta;
};

/** Keep the legacy action total and the once-per-install milestone separate. */
export function funnelUsage(step: string, now: number, payload: GrowthEventPayload = {}): UsageDelta | null {
  const activity: UsageActivity = setupCounters(step, payload);
  if ((USAGE_FUNNEL_STEPS as readonly string[]).includes(step)) activity[step as UsageFunnelStep] = 1;
  return Object.keys(activity).length ? activityDelta(activity, now) : null;
}

type SourceFields = Pick<Transaction, 'source' | 'viaPush' | 'captureSource' | 'smsKey' | 'walletBound'>;

/** The counter of one added row; statement rows are counted per file instead. */
export function transactionCounter(row: SourceFields): UsageActivityCounter | null {
  if (row.captureSource === 'shortcut') return 'tx_shortcut';
  switch (transactionSource(row)) {
    case 'manual': return 'tx_manual';
    case 'bank-text': return 'tx_sms';
    case 'notification': return 'tx_bank_notification';
    case 'apple-pay': return 'tx_apple_pay';
    case 'statement': return null;
    default: return 'tx_other';
  }
}

/**
 * Rows the person added (by hand, or Apple Pay on a linked card). A batch of
 * more than MAX_COUNTED_BATCH_ROWS rows is a bulk read and is not counted.
 */
export function transactionsUsage(rows: readonly SourceFields[], now: number): UsageDelta | null {
  if (rows.length === 0 || rows.length > MAX_COUNTED_BATCH_ROWS) return null;
  const activity: UsageActivity = {};
  for (const row of rows) {
    const counter = transactionCounter(row);
    if (counter) activity[counter] = (activity[counter] ?? 0) + 1;
  }
  return Object.keys(activity).length ? activityDelta(activity, now) : null;
}

/**
 * A Review row the person confirmed, counted only as a live capture: it came
 * by SMS delivery, an app notification or a Shortcut, and its alert is at most
 * three days old. Inbox and History reads, email, statement and pasted rows
 * are not counted.
 */
export function reviewPromotionUsage(
  review: Pick<ReviewEntry, 'channel' | 'observedAt' | 'sourceKey'> | undefined,
  row: SourceFields,
  now: number,
): UsageDelta | null {
  if (!review || (review.channel !== 'delivery' && review.channel !== 'push' && review.channel !== 'shortcut')) return null;
  if (!(now - review.observedAt <= LIVE_REVIEW_MAX_AGE_MS)) return null;
  const counter = transactionCounter(row);
  if (!counter) return null;
  // A confirmed row is posted as a bank text whatever brought it, so the
  // Review channel says how it came: a Shortcut, an app notification, an SMS.
  const applePay = counter === 'tx_apple_pay' || APPLE_PAY_SOURCE_KEY.test(review.sourceKey ?? '');
  const key: UsageActivityCounter = applePay ? 'tx_apple_pay'
    : review.channel === 'shortcut' ? 'tx_shortcut'
      : review.channel === 'push' ? 'tx_bank_notification' : 'tx_sms';
  return activityDelta({ [key]: 1 }, now);
}

const statementFormat = (fileName: string): 'csv' | 'pdf' | 'xlsx' | 'ofx' | 'other' => {
  const extension = /\.([a-z0-9]+)$/i.exec(fileName.trim())?.[1]?.toLowerCase() ?? '';
  if (extension === 'pdf') return 'pdf';
  if (extension === 'csv' || extension === 'tsv') return 'csv';
  if (extension === 'xlsx') return 'xlsx';
  if (extension === 'ofx' || extension === 'qfx') return 'ofx';
  return 'other';
};

const statementRows = (rows: number): UsageActivityCounter =>
  rows <= 10 ? 'statement_rows_1_10' : rows <= 100 ? 'statement_rows_11_100'
    : rows <= 1000 ? 'statement_rows_101_1000' : 'statement_rows_1000_plus';

/**
 * Statement files whose rows were filed: one per file, with its row-count
 * range and type from the extension. The file name itself is never kept.
 */
export function statementsUsage(files: readonly { name: string; rows: number }[], now: number): UsageDelta | null {
  const activity: UsageActivity = {};
  const add = (key: UsageActivityCounter) => { activity[key] = (activity[key] ?? 0) + 1; };
  for (const file of files) {
    if (!Number.isFinite(file.rows) || file.rows < 1) continue;
    add('statements_imported');
    add(statementRows(file.rows));
    add(`statement_${statementFormat(file.name)}`);
  }
  return Object.keys(activity).length ? activityDelta(activity, now) : null;
}

/** A budget saved. */
export const budgetUsage = (created: boolean, now: number): UsageDelta =>
  activityDelta({ [created ? 'budgets_created' : 'budgets_updated']: 1 }, now);

/**
 * Activity rebuilt from the closed list. `strict` (a report) refuses a bad
 * value for a known key; otherwise (a persisted store) it is dropped. Unknown
 * keys are always dropped, and so are zeros. Returns null when refused.
 */
function cleanActivity(value: unknown, strict: boolean): UsageActivity | null {
  const raw = record(value);
  if (!raw) return strict ? null : {};
  const clean: UsageActivity = {};
  for (const key of USAGE_ACTIVITY_COUNTERS) {
    if (raw[key] === undefined) continue;
    const n = count(raw[key]);
    if (n === null || n > MAX_ACTIVITY_COUNT || ((key === 'opened' || key === 'weekly_active' || isMilestone(key)) && n > 1)) {
      if (strict) return null;
      continue;
    }
    if (n > 0) clean[key] = n;
  }
  const age = raw.installAge;
  if (clean.opened === 1 && isInstallAge(age)) clean.installAge = age;
  else if (clean.opened === 1 || age !== undefined) {
    if (strict) return null;
    delete clean.opened;
  }
  if ((clean.open_after_trial ?? 0) > (clean.checkout_coverage ?? 0) ||
      (clean.checkout_coverage ?? 0) > (clean.opened ?? 0)) {
    if (strict) return null;
    delete clean.checkout_coverage;
    delete clean.open_after_trial;
  }
  // Pulse would refuse a day of nothing but counters it may not know yet.
  if (FAULT_COUNTERS.some((key) => clean[key]) && !carriesFaults(clean)) {
    if (strict) return null;
    for (const key of FAULT_COUNTERS) delete clean[key];
  }
  const returns = COHORT_RETURNS.filter((key) => clean[key]);
  if ((!clean.opened && (clean.weekly_active || returns.length)) || returns.length > 1 ||
      returns.some((key) => clean.installAge !== ageRange(Number(key.slice('cohort_d'.length)))) ||
      (clean.cohort_open && (clean.installAge !== 'd0' || returns.length))) {
    if (strict) return null;
    delete clean.weekly_active;
    delete clean.cohort_open;
    for (const key of returns) delete clean[key];
  }
  return clean;
}

/* ── persisted state ─────────────────────────────────────────────────── */

/** Re-validate a persisted value. Anything malformed is dropped; never throws. */
export function normalizeUsageCountsStore(value: unknown): UsageCountsStore {
  try {
    const raw = record(value);
    if (!raw || raw.v !== 1) return emptyUsageCountsStore();
    const days: UsageCountsStore['days'] = {};
    for (const [day, buckets] of Object.entries(record(raw.days) ?? {})) {
      if (!validDay(day)) continue;
      const kept: Record<string, UsageCounts> = {};
      for (const [key, counts] of Object.entries(record(buckets) ?? {}).slice(0, MAX_BUCKETS_PER_DAY)) {
        const [path, market, extra] = key.split('|');
        if (extra !== undefined || !isPath(path) || usageMarket(market) !== market) continue;
        const clean: UsageCounts = {};
        for (const [metric, n] of Object.entries(record(counts) ?? {})) {
          const value = count(n);
          if (isMetric(metric) && value !== null && value > 0) clean[metric] = value;
        }
        if (Object.keys(clean).length) kept[key] = clean;
      }
      if (Object.keys(kept).length) days[day] = kept;
    }
    const activity: UsageCountsStore['activity'] = {};
    for (const [day, counters] of Object.entries(record(raw.activity) ?? {})) {
      const clean = validDay(day) ? cleanActivity(counters, false) : null;
      if (clean && Object.keys(clean).length) activity[day] = clean;
    }
    const rows: UsageCountsStore['rows'] = {};
    for (const [id, memo] of Object.entries(record(raw.rows) ?? {}).slice(0, MAX_ROWS_KEPT)) {
      const row = record(memo);
      if (!ROW_ID_RE.test(id) || !row || !isPath(row.p) || usageMarket(row.m) !== row.m || !validDay(row.d)) continue;
      rows[id] = { p: row.p, m: row.m as string, d: row.d as string, ...(row.c === 1 ? { c: 1 as const } : {}) };
    }
    const batches: UsageCountsStore['batches'] = {};
    for (const [day, id] of Object.entries(record(raw.batches) ?? {})) {
      if (validDay(day) && typeof id === 'string' && BATCH_RE.test(id)) batches[day] = id;
    }
    const openedDays: Record<string, true> = {};
    for (const [day, flag] of Object.entries(record(raw.openedDays) ?? {})) {
      if (validDay(day) && flag === true) openedDays[day] = true;
    }
    const faults: FaultNotes = {};
    for (const [day, marks] of Object.entries(record(raw.faults) ?? {})) {
      const saved = validDay(day) ? record(marks) : null;
      for (const key of FAULT_COUNTERS) {
        const n = count(saved?.[key]);
        if (n) faults[day] = { ...faults[day], [key]: n };
      }
    }
    const pending = record(raw.pendingProgress);
    const seen: SeenMilestones = {};
    const saved = record(raw.seen);
    if (saved) for (const key of MILESTONES) if (saved[key] === true) seen[key] = true;
    const progress = pending && cleanActivity(pending.activity, true);
    const pendingProgress = pending && validDay(pending.day) && typeof pending.batch === 'string' &&
      BATCH_RE.test(pending.batch) && typeof pending.version === 'string' && VERSION_RE.test(pending.version) && progress && Object.keys(progress).length
      ? { day: pending.day, batch: pending.batch, version: pending.version, rows: [], activity: progress,
        ...(pending.continuation === true && !progress.opened ? { continuation: true as const } : {}) } : undefined;
    const at = raw.lastAttemptAt;
    return {
      v: 1,
      days: pruneDays(days),
      activity: pruneDays(activity),
      ...(Object.keys(openedDays).length ? { openedDays: pruneDays(openedDays) } : {}),
      ...(Object.keys(faults).length ? { faults: pruneDays(faults) } : {}),
      ...(pendingProgress ? { pendingProgress } : {}),
      ...(raw.onboardingStarted === true ? { onboardingStarted: true as const } : {}),
      ...(Object.keys(seen).length ? { seen } : {}),
      ...(raw.observedFirstDay === true ? { observedFirstDay: true as const } : {}),
      ...(seen.cohort_open && raw.observedFirstDay === true && validDay(raw.cohortDay) ? { cohortDay: raw.cohortDay } : {}),
      ...(validDay(raw.activeWeek) && mondayOf(raw.activeWeek) === raw.activeWeek ? { activeWeek: raw.activeWeek } : {}),
      rows,
      batches: pruneDays(batches),
      lastAttemptAt: typeof at === 'number' && Number.isFinite(at) && at >= 0 ? at : null,
    };
  } catch {
    return emptyUsageCountsStore();
  }
}

/* ── reporting ───────────────────────────────────────────────────────── */

/** Send only onboarding and checkout counters during a visit. Bank and ledger
 * totals remain in the original finished-day report. Freeze before sending,
 * so a retry has the same random id and cannot swallow concurrent actions. */
export function hasProgress(store: UsageCountsStore | undefined, day: string): boolean {
  const activity = store?.activity?.[day];
  return !!activity && !!(activity.opened || store?.openedDays?.[day]) &&
    PROGRESS_KEYS.some((key) => !!activity[key]);
}

export function stageProgress(store: UsageCountsStore, day: string, batch: string, version: string): UsageCountsStore {
  if (!VERSION_RE.test(version)) return store;
  if (!validDay(day) || !BATCH_RE.test(batch) || store.pendingProgress || !hasProgress(store, day)) return store;
  const activity = { ...store.activity };
  const rest = { ...activity[day] };
  const next: UsageActivity = {};
  for (const key of PROGRESS_KEYS) {
    if (rest[key]) next[key] = rest[key];
    delete rest[key];
  }
  if (next.opened) next.installAge = rest.installAge;
  delete rest.installAge;
  if (Object.keys(rest).length) activity[day] = rest;
  else delete activity[day];
  const openedDays = pruneDays<true>({ ...store.openedDays, [day]: true });
  return { ...store, activity, openedDays, pendingProgress: { day, batch, version, rows: [], activity: next,
    ...(next.opened ? {} : { continuation: true as const }) } };
}

export function finishProgress(store: UsageCountsStore, batch: string): UsageCountsStore {
  if (store.pendingProgress?.batch !== batch) return store;
  const { pendingProgress: _sent, ...rest } = store;
  return rest;
}

export const progressExpired = (day: string, now: number): boolean =>
  day < usageDay(now - MAX_DAYS_KEPT * 86_400_000) || day > usageDay(now + 86_400_000);

/** Finished days (before today, at most a week old) that hold counts. */
export const dueUsageDays = (store: UsageCountsStore | undefined, now: number): string[] => {
  const today = usageDay(now);
  const oldest = usageDay(now - MAX_DAYS_KEPT * 86_400_000);
  const days = new Set([...Object.keys(store?.days ?? {}), ...Object.keys(store?.activity ?? {})]);
  return [...days].filter((day) => day < today && day >= oldest).sort();
};

/** An attempt is due: there is a finished day to send and the last attempt is a day old (or in the future). */
export const usageCountsDue = (store: UsageCountsStore | undefined, now: number): boolean => {
  const at = store?.lastAttemptAt;
  const rested = typeof at !== 'number' || at > now || now - at >= USAGE_COUNTS_ATTEMPT_MS;
  return rested && dueUsageDays(store, now).length > 0;
};

/** Record an attempt: its time and the batch id of each day (kept for retries). */
export const stampUsageAttempt = (
  store: UsageCountsStore | undefined, at: number, batches: Record<string, string>,
): UsageCountsStore => {
  const base = store ?? emptyUsageCountsStore();
  const fresh = Object.fromEntries(Object.entries(batches).filter(([day, id]) =>
    validDay(day) && BATCH_RE.test(id) && !base.batches[day]));
  return { ...base, lastAttemptAt: at, batches: pruneDays({ ...base.batches, ...fresh }) };
};

/** Days the server accepted (or refused as malformed) are dropped with their batch ids. */
export const dropUsageDays = (store: UsageCountsStore | undefined, days: readonly string[]): UsageCountsStore => {
  const base = store ?? emptyUsageCountsStore();
  const gone = new Set(days);
  const keep = <T>(map: Record<string, T>) => Object.fromEntries(Object.entries(map).filter(([day]) => !gone.has(day)));
  return { ...base, days: keep(base.days), activity: keep(base.activity ?? {}), batches: keep(base.batches) };
};

export interface UsageReportRow extends Record<UsageMetric, number> { market: string; path: UsagePath }
export interface UsageReportDay { continuation?: true; day: string; batch: string; rows: UsageReportRow[]; activity?: UsageActivity }
export interface UsageReport {
  v: 1;
  site: 'wafra';
  platform: 'android' | 'ios';
  version: string;
  days: UsageReportDay[];
}

const pathPlatform = (path: UsagePath): 'android' | 'ios' => (path.startsWith('android-') ? 'android' : 'ios');

/**
 * The exact bytes allowed to leave the phone, rebuilt field by field from the
 * closed vocabulary. Returns null for anything that does not fit.
 */
export function validateUsageReport(value: unknown): UsageReport | null {
  const raw = record(value);
  if (!raw || raw.v !== 1 || raw.site !== 'wafra') return null;
  if (raw.platform !== 'android' && raw.platform !== 'ios') return null;
  const platform = raw.platform;
  if (typeof raw.version !== 'string' || !VERSION_RE.test(raw.version)) return null;
  if (!Array.isArray(raw.days) || raw.days.length === 0 || raw.days.length > MAX_DAYS_KEPT + 1) return null;
  const days: UsageReportDay[] = [];
  for (const entry of raw.days) {
    const day = record(entry);
    if (!day || !validDay(day.day) || typeof day.batch !== 'string' || !BATCH_RE.test(day.batch)) return null;
    if (!Array.isArray(day.rows) || day.rows.length > MAX_BUCKETS_PER_DAY) return null;
    const activity = day.activity === undefined ? {} : cleanActivity(day.activity, true);
    if (!activity) return null;
    const active = Object.keys(activity).length > 0;
    // A day carries at least one non-zero row or some activity.
    if (day.rows.length === 0 && !active) return null;
    const rows: UsageReportRow[] = [];
    for (const item of day.rows) {
      const row = record(item);
      if (!row || !isPath(row.path) || pathPlatform(row.path) !== platform) return null;
      if (typeof row.market !== 'string' || usageMarket(row.market) !== row.market) return null;
      const clean = { market: row.market, path: row.path } as UsageReportRow;
      for (const metric of USAGE_METRICS) {
        const value = count(row[metric] ?? 0);
        if (value === null) return null;
        clean[metric] = value;
      }
      if (USAGE_METRICS.every((metric) => clean[metric] === 0)) return null;
      rows.push(clean);
    }
    if (day.continuation !== undefined && (day.continuation !== true || activity.opened)) return null;
    days.push({ day: day.day, batch: day.batch, rows, ...(active ? { activity } : {}),
      ...(day.continuation ? { continuation: true as const } : {}) });
  }
  return { v: 1, site: 'wafra', platform, version: raw.version, days };
}

/** The report for `days` (each with a batch id), or null when nothing fits. Buckets of another platform are left out. */
export function buildUsageReport(
  store: UsageCountsStore | undefined,
  days: readonly string[],
  platform: 'android' | 'ios',
  version: string,
): UsageReport | null {
  const entries = days.flatMap((day): UsageReportDay[] => {
    const batch = store?.batches[day];
    const buckets = store?.days[day] ?? {};
    const activity = store?.activity?.[day];
    const active = !!activity && Object.keys(activity).length > 0;
    if (!batch) return [];
    const rows = Object.entries(buckets).flatMap(([key, counts]): UsageReportRow[] => {
      const [path, market] = key.split('|');
      if (!isPath(path) || pathPlatform(path) !== platform) return [];
      const row = { market, path } as UsageReportRow;
      for (const metric of USAGE_METRICS) row[metric] = counts[metric] ?? 0;
      return USAGE_METRICS.some((metric) => row[metric] > 0) ? [row] : [];
    });
    return rows.length || active ? [{ day, batch, rows, ...(active ? { activity } : {}),
      ...(store?.openedDays?.[day] && !activity?.opened ? { continuation: true as const } : {}) }] : [];
  });
  if (entries.length === 0) return null;
  return validateUsageReport({ v: 1, site: 'wafra', platform, version, days: entries });
}

/* ── network ─────────────────────────────────────────────────────────── */

type UsageTransport = (url: string, init: RequestInit) => Promise<Response>;

// Loaded lazily so the pure module (and its host tests) never needs the native
// package; production passes no transport and gets expo/fetch, as the shared
// format sync does.
declare const require: (id: string) => { fetch: (url: string, init: unknown) => Promise<unknown> };
const defaultTransport: UsageTransport = async (url, init) =>
  (await require('expo/fetch').fetch(url, init)) as Response;

const USAGE_TIMEOUT_MS = 15_000;
const outstanding = new Set<AbortController>();

/** Called synchronously when consent changes, before React effects run. */
export function abortUsageUploads(): void {
  for (const request of outstanding) request.abort();
  outstanding.clear();
}

/**
 * POST one report. Never throws. `sent`: the server took it. `rejected`: it
 * refused this payload for good (drop it rather than retry it every day).
 * `failed`: offline, slow or down; the days stay for the next attempt.
 */
export async function sendUsageReport(
  url: string | null | undefined,
  report: UsageReport,
  options: { fetch?: UsageTransport; timeoutMs?: number } = {},
): Promise<'sent' | 'rejected' | 'failed'> {
  try {
    const checked = validateUsageReport(report);
    if (!usageCountsBuild() || !url || !checked) return 'failed';
    const controller = new AbortController();
    outstanding.add(controller);
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? USAGE_TIMEOUT_MS);
    try {
      const res = await (options.fetch ?? defaultTransport)(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        // No cookies or credentials: the request carries nothing but the report.
        credentials: 'omit',
        body: JSON.stringify(checked),
        signal: controller.signal,
      });
      if (res.ok) return 'sent';
      return res.status === 400 || res.status === 413 || res.status === 422 ? 'rejected' : 'failed';
    } finally {
      outstanding.delete(controller);
      clearTimeout(timer);
    }
  } catch {
    return 'failed';
  }
}
