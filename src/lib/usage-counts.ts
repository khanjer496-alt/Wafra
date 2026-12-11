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
 * and a random batch id drawn fresh for every day (never stored on the server
 * past de-duplication, never reused across days). Never amounts, merchants,
 * senders, message text, account, card, row or device identifiers.
 * `validateUsageReport` is the last gate: it rebuilds the payload from the
 * closed vocabulary, so nothing a caller adds by mistake can leave the phone.
 *
 * Device-only bookkeeping (`rows`): the random local ids of rows this phone
 * auto-added in the last 35 days, with their path and market, so a later
 * correction is attributed to the path that made the row. It never leaves the
 * phone, is never in a backup, and Erase all data removes it with the ledger.
 *
 * Nothing is recorded or sent while "Share anonymous usage counts" is off or
 * Private Mode is on, and nothing is sent while USAGE_COUNTS_URL is empty.
 */
import { isCheckingMarker } from '@/lib/best-effort-autopost';
import type { CaptureLedgerAdapter } from '@/lib/capture-executor';
import { toISODate } from '@/lib/format';
import type { AppState, ImportBatchInput, Transaction } from '@/lib/types';
import type { ReviewEntry } from '@/lib/alert-review-tray';

/**
 * Pulse's app-counts endpoint. Empty until the endpoint is deployed: no build
 * sends anything while it is empty (same guard as the shared format library).
 */
export const USAGE_COUNTS_URL: string = '';

export const USAGE_PATHS = ['android-sms', 'android-notification', 'ios-live', 'ios-history'] as const;
export type UsagePath = (typeof USAGE_PATHS)[number];

export const USAGE_METRICS = [
  'autoAdded', 'autoAddedChecking', 'confirmedLater', 'review', 'ignored', 'correctedOrDeleted',
] as const;
export type UsageMetric = (typeof USAGE_METRICS)[number];
export type UsageCounts = Partial<Record<UsageMetric, number>>;

export interface UsageEvent { path: UsagePath; market: string; metric: UsageMetric }

/** One recording: events of one local day, plus auto-added rows to remember (device only). */
export interface UsageDelta {
  day: string;
  events: UsageEvent[];
  /** Aligned with ImportBatchInput.transactions; null for a row that is not counted. */
  addedRows?: ({ path: UsagePath; market: string; pending: boolean } | null)[];
  /** Remembered rows whose mark was settled here (counted once as confirmed). */
  settledRows?: string[];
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
  /** Device only, never sent: local row id -> where it came from. */
  rows: Record<string, UsageRowMemo>;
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

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MARKET_RE = /^[A-Z]{2}$/;
const BATCH_RE = /^[a-f0-9]{32}$/;
const VERSION_RE = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const ROW_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export const emptyUsageCountsStore = (): UsageCountsStore => ({ v: 1, days: {}, rows: {}, batches: {}, lastAttemptAt: null });

const isPath = (value: unknown): value is UsagePath => (USAGE_PATHS as readonly unknown[]).includes(value);
const isMetric = (value: unknown): value is UsageMetric => (USAGE_METRICS as readonly unknown[]).includes(value);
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

/** Recording and sending are allowed: the switch is on (default) and Private Mode is off. */
export const usageCountsAllowed = (state: Pick<AppState, 'hydrated' | 'privateMode' | 'shareUsageCounts'>): boolean =>
  state.hydrated === true && state.privateMode !== true && state.shareUsageCounts !== false;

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
  const events = Array.isArray(delta.events)
    ? delta.events.filter((event) => isPath(event?.path) && isMetric(event?.metric)) : [];
  const added = (delta.addedRows ?? []).flatMap((row, index) => {
    const id = ids[index];
    return row && isPath(row.path) && typeof id === 'string' && ROW_ID_RE.test(id) ? [{ id, row }] : [];
  });
  // A proof's confirmation counts only for a row still marked now: "Looks right" may have come first.
  const settled = [...new Set(delta.settledRows ?? [])].filter((id) => typeof id === 'string' && base.rows[id]?.c);
  for (const id of settled) events.push({ path: base.rows[id].p, market: base.rows[id].m, metric: 'confirmedLater' });
  if (events.length === 0 && added.length === 0) return base;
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
    days: pruneDays({ ...base.days, ...(events.length ? { [delta.day]: day } : {}) }),
    rows: added.length ? pruneRows(rows, delta.day) : settled.length ? rows : base.rows,
  };
}

/** Merge two recordings of the same day (callers record "now", so days agree). */
const mergeDeltas = (a: UsageDelta | undefined, b: UsageDelta): UsageDelta =>
  !a || a.day !== b.day ? b : {
    day: b.day,
    events: [...a.events, ...b.events],
    ...(a.addedRows || b.addedRows ? { addedRows: b.addedRows ?? a.addedRows } : {}),
    ...(a.settledRows || b.settledRows ? { settledRows: [...(a.settledRows ?? []), ...(b.settledRows ?? [])] } : {}),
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
    const at = raw.lastAttemptAt;
    return {
      v: 1,
      days: pruneDays(days),
      rows,
      batches: pruneDays(batches),
      lastAttemptAt: typeof at === 'number' && Number.isFinite(at) && at >= 0 ? at : null,
    };
  } catch {
    return emptyUsageCountsStore();
  }
}

/* ── reporting ───────────────────────────────────────────────────────── */

/** Finished days (before today, at most a week old) that hold counts. */
export const dueUsageDays = (store: UsageCountsStore | undefined, now: number): string[] => {
  const today = usageDay(now);
  const oldest = usageDay(now - MAX_DAYS_KEPT * 86_400_000);
  return Object.keys(store?.days ?? {}).filter((day) => day < today && day >= oldest).sort();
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
  return { ...base, days: keep(base.days), batches: keep(base.batches) };
};

export interface UsageReportRow extends Record<UsageMetric, number> { market: string; path: UsagePath }
export interface UsageReportDay { day: string; batch: string; rows: UsageReportRow[] }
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
    if (!Array.isArray(day.rows) || day.rows.length === 0 || day.rows.length > MAX_BUCKETS_PER_DAY) return null;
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
    days.push({ day: day.day, batch: day.batch, rows });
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
    const buckets = store?.days[day];
    if (!batch || !buckets) return [];
    const rows = Object.entries(buckets).flatMap(([key, counts]): UsageReportRow[] => {
      const [path, market] = key.split('|');
      if (!isPath(path) || pathPlatform(path) !== platform) return [];
      const row = { market, path } as UsageReportRow;
      for (const metric of USAGE_METRICS) row[metric] = counts[metric] ?? 0;
      return USAGE_METRICS.some((metric) => row[metric] > 0) ? [row] : [];
    });
    return rows.length ? [{ day, batch, rows }] : [];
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

/**
 * POST one report. Never throws. `sent`: the server took it. `rejected`: it
 * refused this payload for good (drop it rather than retry it every day).
 * `failed`: offline, slow or down; the days stay for the next attempt.
 */
export async function sendUsageReport(
  baseUrl: string | null | undefined,
  report: UsageReport,
  options: { fetch?: UsageTransport; timeoutMs?: number } = {},
): Promise<'sent' | 'rejected' | 'failed'> {
  try {
    const checked = validateUsageReport(report);
    if (!baseUrl || !checked) return 'failed';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? USAGE_TIMEOUT_MS);
    try {
      const res = await (options.fetch ?? defaultTransport)(`${baseUrl.replace(/\/+$/, '')}/app-counts`, {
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
      clearTimeout(timer);
    }
  } catch {
    return 'failed';
  }
}
