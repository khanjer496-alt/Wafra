/**
 * Anonymous usage counts: the one allowlist.
 *
 * The app (src/lib/app-events.ts) strips every event through this file before
 * it is queued, and the Worker (server/src/events.ts) strips it again before a
 * data point is written, so the two sides cannot disagree about what may be
 * recorded. Nothing here imports React Native: the Worker bundles it as-is.
 *
 * What an event may carry is a closed vocabulary: a fixed event name, the
 * platform, the app version, and per-event enum values. There is no field for
 * an amount, merchant, name, account or card number, message text, a category
 * the person chose, free text, a route parameter, or a count. There is also no
 * identifier of any kind: no install, user, device or session id, and no
 * country. Events that one request carries arrive together; nothing links one
 * request to another, and Wafra reads only daily totals.
 *
 * Retention without ids: `app_opened` is sent at most once per local calendar
 * day with a coarse install-age bucket, so the daily `app_opened` total is the
 * number of active devices and the bucket split shows retention.
 */

/** Workers Analytics Engine dataset the relay writes to (binding APP_EVENTS). */
export const APP_EVENTS_DATASET = 'wafra_app_events';
/** One request carries at most this many events; the app's queue holds no more. */
export const MAX_APP_EVENTS_PER_BATCH = 50;
/** A full batch of the longest events fits; anything bigger is refused. */
export const MAX_APP_EVENTS_BODY_BYTES = 16_384;

/** The onboarding funnel, exactly growth-funnel.ts's GrowthEvent (a test keeps them equal). */
export const GROWTH_EVENT_NAMES = [
  'onboarding_started',
  'onboarding_focus_selected',
  'onboarding_tracking_selected',
  'onboarding_alerts_selected',
  'onboarding_history_gap_import_opened',
  'onboarding_value_previewed',
  'onboarding_privacy_seen',
  'capture_setup_started',
  'capture_permission_granted',
  'capture_permission_denied',
  'capture_setup_failed',
  'manual_tracking_selected',
  'onboarding_completed',
  'post_import_pro_opened',
] as const;

export const APP_EVENT_PLATFORMS = ['ios', 'android'] as const;
export const INSTALL_AGE_BUCKETS = ['d0', 'd1', 'd2_7', 'd8_30', 'd31_90', 'd90_plus'] as const;
export const TRANSACTION_ADDED_SOURCES = [
  'manual', 'sms', 'bank_notification', 'shortcut', 'apple_pay', 'statement', 'other',
] as const;
export const STATEMENT_FORMATS = ['csv', 'pdf', 'xlsx', 'ofx', 'other'] as const;
export const ROW_BUCKETS = ['1_10', '11_100', '101_1000', '1000_plus'] as const;
export const BUDGET_SAVE_KINDS = ['created', 'updated'] as const;

export type AppEventPlatform = (typeof APP_EVENT_PLATFORMS)[number];
export type InstallAgeBucket = (typeof INSTALL_AGE_BUCKETS)[number];
export type TransactionAddedSource = (typeof TRANSACTION_ADDED_SOURCES)[number];
export type StatementFormat = (typeof STATEMENT_FORMATS)[number];
export type RowBucket = (typeof ROW_BUCKETS)[number];

/** The onboarding funnel's existing payload, as enums (growth-funnel.ts GrowthEventPayload). */
const GROWTH_PROPERTIES = {
  focus: ['spending', 'bills', 'cashflow', 'overview'],
  tracking: ['none', 'bank-apps', 'spreadsheet', 'finance-app'],
  alerts: ['sms', 'notifications', 'neither', 'unsure'],
  placement: ['onboarding_main', 'post_import_pro', 'settings_pro'],
  outcome: ['automatic', 'manual', 'denied', 'failed'],
  source: ['sms', 'bank-notifications'],
} as const;

type PropertySchema = Readonly<Partial<Record<AppEventProperty, readonly string[]>>>;

/**
 * Every property any event may carry, in the fixed order the Worker writes
 * them as blobs after name, platform and app version. Appending is safe;
 * reordering or removing changes the meaning of stored columns.
 */
export const APP_EVENT_PROPERTIES = [
  'focus', 'tracking', 'alerts', 'placement', 'outcome', 'source',
  'install_age', 'format', 'rows', 'kind',
] as const;
export type AppEventProperty = (typeof APP_EVENT_PROPERTIES)[number];

const growthSchema = Object.fromEntries(
  GROWTH_EVENT_NAMES.map((name) => [name, GROWTH_PROPERTIES as PropertySchema]),
) as Record<(typeof GROWTH_EVENT_NAMES)[number], PropertySchema>;

/** Event name → the properties it may carry, each with its allowed values. */
export const APP_EVENT_SCHEMA = {
  ...growthSchema,
  app_opened: { install_age: INSTALL_AGE_BUCKETS },
  transaction_added: { source: TRANSACTION_ADDED_SOURCES },
  statement_imported: { format: STATEMENT_FORMATS, rows: ROW_BUCKETS },
  budget_saved: { kind: BUDGET_SAVE_KINDS },
} as const satisfies Record<string, PropertySchema>;

export type AppEventName = keyof typeof APP_EVENT_SCHEMA;
export const APP_EVENT_NAMES = Object.keys(APP_EVENT_SCHEMA) as AppEventName[];

/** What crosses the wire and what is written: name plus allowlisted string properties. */
export interface AppEvent {
  name: AppEventName;
  props: { platform: AppEventPlatform; app_version: string } & Partial<Record<AppEventProperty, string>>;
}

/**
 * The Worker's columns, in order: blob1 … blob13. The report script
 * (server/scripts/app-events-report.mjs) reads them by these positions.
 */
export const APP_EVENT_BLOB_COLUMNS = ['event', 'platform', 'app_version', ...APP_EVENT_PROPERTIES] as const;

/** A release version such as 1.0.2 or 1.0.2.45; never free text. */
const APP_VERSION = /^\d{1,4}(?:\.\d{1,4}){0,3}$/;

const has = (object: object, key: string): boolean => Object.prototype.hasOwnProperty.call(object, key);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const oneOf = <T extends string>(values: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (values as readonly string[]).includes(value);

/**
 * Rebuild one event from the allowlist, or null when it cannot be one.
 *
 * Unknown events, a missing or unknown platform and a malformed version drop
 * the whole event. Any other property that is not allowlisted for this event,
 * or whose value is not one of its enum values, is dropped on its own.
 */
export function sanitizeAppEvent(input: unknown): AppEvent | null {
  if (!isRecord(input) || typeof input.name !== 'string' || !has(APP_EVENT_SCHEMA, input.name)) return null;
  const name = input.name as AppEventName;
  const raw = isRecord(input.props) ? input.props : {};
  if (!oneOf(APP_EVENT_PLATFORMS, raw.platform)) return null;
  if (typeof raw.app_version !== 'string' || !APP_VERSION.test(raw.app_version)) return null;
  const schema: PropertySchema = APP_EVENT_SCHEMA[name];
  const props: AppEvent['props'] = { platform: raw.platform, app_version: raw.app_version };
  for (const key of APP_EVENT_PROPERTIES) {
    const allowed = schema[key];
    if (allowed && oneOf(allowed, raw[key])) props[key] = raw[key] as string;
  }
  return { name, props };
}

/**
 * A request body's events, each rebuilt from the allowlist. Null when the body
 * is not `{ events: [...] }` with 1 to MAX_APP_EVENTS_PER_BATCH entries.
 */
export function sanitizeAppEventBatch(input: unknown): AppEvent[] | null {
  if (!isRecord(input) || !Array.isArray(input.events)) return null;
  if (input.events.length === 0 || input.events.length > MAX_APP_EVENTS_PER_BATCH) return null;
  return input.events.map(sanitizeAppEvent).filter((event): event is AppEvent => event !== null);
}

/** One Analytics Engine data point: one event, counted once, indexed by its name. */
export function appEventDataPoint(event: AppEvent): {
  indexes: string[];
  blobs: string[];
  doubles: number[];
} {
  return {
    indexes: [event.name],
    blobs: [
      event.name,
      event.props.platform,
      event.props.app_version,
      ...APP_EVENT_PROPERTIES.map((key) => event.props[key] ?? ''),
    ],
    doubles: [1],
  };
}

/** The local calendar day of `date` as YYYY-MM-DD. Stays on the phone. */
export function localDayKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Whole local calendar days between the first open and now, as a coarse
 * bucket. The first-open date itself is never sent. An unknown or future
 * first-open time counts as today.
 */
export function installAgeBucket(firstOpenedAt: number, now: number): InstallAgeBucket {
  const first = new Date(Number.isFinite(firstOpenedAt) && firstOpenedAt > 0 && firstOpenedAt <= now ? firstOpenedAt : now);
  const today = new Date(now);
  const days = Math.round((
    Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) -
    Date.UTC(first.getFullYear(), first.getMonth(), first.getDate())
  ) / 86_400_000);
  if (days <= 0) return 'd0';
  if (days === 1) return 'd1';
  if (days <= 7) return 'd2_7';
  if (days <= 30) return 'd8_30';
  if (days <= 90) return 'd31_90';
  return 'd90_plus';
}

/** Rows read from one statement, as a coarse bucket; null for none. */
export function rowsBucket(rows: number): RowBucket | null {
  if (!Number.isFinite(rows) || rows < 1) return null;
  if (rows <= 10) return '1_10';
  if (rows <= 100) return '11_100';
  if (rows <= 1000) return '101_1000';
  return '1000_plus';
}

/** A statement file's kind from its extension only; the name itself is never sent. */
export function statementFormatOf(fileName: string): StatementFormat {
  const extension = /\.([a-z0-9]+)$/i.exec(fileName.trim())?.[1]?.toLowerCase() ?? '';
  if (extension === 'pdf') return 'pdf';
  if (extension === 'csv' || extension === 'tsv') return 'csv';
  if (extension === 'xlsx') return 'xlsx';
  if (extension === 'ofx' || extension === 'qfx') return 'ofx';
  return 'other';
}
