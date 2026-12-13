// Print the app's anonymous usage counts: the onboarding funnel, daily active
// devices, install-age split, how transactions are added, statement imports
// and budgets. Reads the Analytics Engine dataset that POST /v1/events writes
// (server/src/events.ts, src/lib/app-events-policy.ts, docs/product-analytics.md).
//
//   CF_ACCOUNT_ID=… CF_ANALYTICS_TOKEN=… node server/scripts/app-events-report.mjs
//
// The token needs only "Account Analytics: Read". Every figure is weighted by
// _sample_interval, because Analytics Engine may sample stored points.
import { pathToFileURL } from 'node:url';

export const APP_EVENTS_DATASET = 'wafra_app_events';

/** blob1 … blob13, in the Worker's order (APP_EVENT_BLOB_COLUMNS in the policy). */
export const BLOB_COLUMNS = [
  'event', 'platform', 'app_version',
  'focus', 'tracking', 'alerts', 'placement', 'outcome', 'source',
  'install_age', 'format', 'rows', 'kind',
];

const blob = (name) => `blob${BLOB_COLUMNS.indexOf(name) + 1}`;

/** The onboarding funnel, in the order a person meets it. */
export const FUNNEL_STEPS = [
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
];

const INSTALL_AGES = ['d0', 'd1', 'd2_7', 'd8_30', 'd31_90', 'd90_plus'];

// FORMAT and ROWS are SQL keywords, hence the aliases.
export const appEventsQuery = (days) => `SELECT toStartOfInterval(timestamp, INTERVAL '1' DAY) AS day_start,
  ${blob('event')} AS event, ${blob('platform')} AS platform, ${blob('source')} AS source,
  ${blob('install_age')} AS install_age, ${blob('format')} AS file_format,
  ${blob('rows')} AS row_bucket, ${blob('kind')} AS budget_kind,
  SUM(_sample_interval) AS hits
FROM ${APP_EVENTS_DATASET}
WHERE timestamp > NOW() - INTERVAL '${days}' DAY
GROUP BY day_start, event, platform, source, install_age, file_format, row_bucket, budget_kind
FORMAT JSON`;

const add = (map, key, hits) => map.set(key || '(none)', (map.get(key || '(none)') ?? 0) + hits);

/** Aggregate query rows into 7- and 30-day windows ending at `now`. */
export const summarizeAppEvents = (rows, now = Date.now()) => {
  const windows = { 7: newWindow(), 30: newWindow() };
  const daily = new Map();
  for (const row of rows) {
    const hits = Number(row.hits) || 0;
    const day = String(row.day_start ?? '').slice(0, 10);
    const ageDays = (now - Date.parse(`${day}T00:00:00Z`)) / 86_400_000;
    if (row.event === 'app_opened') add(daily, day, hits);
    for (const size of [7, 30]) {
      if (!(ageDays < size)) continue;
      const window = windows[size];
      add(window.events, row.event, hits);
      if (row.event === 'app_opened') add(window.installAge, row.install_age, hits);
      if (row.event === 'app_opened') add(window.platforms, row.platform, hits);
      if (row.event === 'transaction_added') add(window.sources, row.source, hits);
      if (row.event === 'statement_imported') add(window.imports, `${row.file_format || '?'} ${row.row_bucket || '?'}`, hits);
      if (row.event === 'budget_saved') add(window.budgets, row.budget_kind, hits);
    }
  }
  const sorted = [...daily].sort((a, b) => a[0].localeCompare(b[0]));
  // The query window starts part-way through the day 30 days back, and today
  // is not over: both of those days are partial.
  const today = new Date(now).toISOString().slice(0, 10);
  const oldest = new Date(now - 30 * 86_400_000).toISOString().slice(0, 10);
  return {
    windows,
    daily: sorted.map(([day, hits]) => [day, hits, day === today || day === oldest ? 'partial' : '']),
  };
};

function newWindow() {
  return { events: new Map(), installAge: new Map(), platforms: new Map(), sources: new Map(), imports: new Map(), budgets: new Map() };
}

const list = (map, order) => {
  const keys = order ? [...order, ...[...map.keys()].filter((key) => !order.includes(key))] : [...map.keys()].sort((a, b) => map.get(b) - map.get(a));
  return keys.filter((key) => map.has(key)).map((key) => `${key} ${map.get(key)}`).join(', ') || 'none';
};

export const renderAppEvents = (summary) => {
  const { windows, daily } = summary;
  const lines = ['Wafra app, anonymous usage counts (iOS and Android; no identifiers)', ''];
  lines.push('Onboarding funnel           last 7 days   last 30 days');
  for (const step of FUNNEL_STEPS) {
    lines.push(`  ${step.padEnd(38)} ${String(windows[7].events.get(step) ?? 0).padStart(6)} ${String(windows[30].events.get(step) ?? 0).padStart(14)}`);
  }
  lines.push('', 'Daily active devices (app_opened per UTC day, last 30 days)');
  for (const [day, hits, note] of daily) lines.push(`  ${day}  ${hits}${note ? `  (${note} day)` : ''}`);
  if (daily.length === 0) lines.push('  none');
  for (const size of [7, 30]) {
    const window = windows[size];
    lines.push('', `Last ${size} days`,
      `  Device-days by install age: ${list(window.installAge, INSTALL_AGES)}`,
      `  Device-days by platform: ${list(window.platforms)}`,
      `  transaction_added by source: ${list(window.sources)}`,
      `  statement_imported (format, rows): ${list(window.imports)}`,
      `  budget_saved: ${list(window.budgets, ['created', 'updated'])}`);
  }
  return lines.join('\n');
};

const main = async () => {
  const account = process.env.CF_ACCOUNT_ID;
  const token = process.env.CF_ANALYTICS_TOKEN;
  if (!account || !token) throw new Error('Set CF_ACCOUNT_ID and CF_ANALYTICS_TOKEN (Account Analytics: Read).');
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: appEventsQuery(30),
  });
  if (!response.ok) throw new Error(`Analytics Engine query failed: HTTP ${response.status} ${await response.text()}`);
  const { data = [] } = await response.json();
  console.log(renderAppEvents(summarizeAppEvents(data)));
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
