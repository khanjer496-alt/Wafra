// POST /v1/events through the real Worker (server/src/index.ts bundled by
// esbuild, see package.json), with a recording Analytics Engine binding. No D1
// is given: the route must never touch it.
const fs = require('node:fs');
const path = require('node:path');
const { webcrypto } = require('node:crypto');
const { pathToFileURL } = require('node:url');

globalThis.crypto ??= webcrypto;
const worker = require('../.test-build/worker.cjs').default;

let passed = 0;
let failed = 0;
function ok(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`✓ ${name}`);
  } else {
    failed += 1;
    console.log(`✗ ${name}${detail ? ` · ${detail}` : ''}`);
  }
}

const serverRoot = path.join(__dirname, '..');
const appRoot = path.join(serverRoot, '..');

function recorder() {
  const points = [];
  return { points, dataset: { writeDataPoint: (point) => points.push(point) } };
}

function post(env, body, { country = 'AE', headers = {} } = {}) {
  const request = new Request('https://relay.test/v1/events', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'cf-connecting-ip': '203.0.113.9',
      'user-agent': 'Wafra/1.0 (iPhone; test)',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  Object.defineProperty(request, 'cf', { value: { country, city: 'Dubai', asn: 5384 } });
  return worker.fetch(request, env);
}

const base = { platform: 'ios', app_version: '1.0.2' };

(async () => {
  {
    const { points, dataset } = recorder();
    const res = await post({ APP_EVENTS: dataset }, {
      events: [
        { name: 'app_opened', props: { ...base, install_age: 'd2_7' } },
        { name: 'transaction_added', props: { ...base, source: 'sms', amount: 4500, merchant: 'CARREFOUR' } },
        { name: 'onboarding_focus_selected', props: { ...base, focus: 'bills', note: 'free text', install_age: 'd0' } },
        { name: 'statement_imported', props: { ...base, format: 'pdf', rows: '11_100', fileName: 'statement.pdf' } },
        { name: 'budget_saved', props: { ...base, kind: 'created', category: 'dining', limit: 200 } },
      ],
    });
    ok('a valid batch answers 204 with no body', res.status === 204 && (await res.text()) === '');
    ok('one data point per event', points.length === 5, String(points.length));
    const [opened, added, focus, statement, budget] = points;
    ok('blobs are name, platform, version, then the ten properties in order: no country',
      JSON.stringify(opened.blobs) === JSON.stringify(['app_opened', 'ios', '1.0.2', '', '', '', '', '', '', 'd2_7', '', '', '']));
    ok('each point counts once and is indexed by its event name',
      points.every((point, i) => point.doubles.length === 1 && point.doubles[0] === 1 &&
        point.indexes.length === 1 && point.indexes[0] === point.blobs[0] && point.blobs.length === 13),
      JSON.stringify(points.map((p) => p.indexes)));
    ok('only allowlisted properties are written: amounts, merchants and free text are stripped',
      added.blobs[8] === 'sms' && focus.blobs[3] === 'bills' && focus.blobs[9] === '' &&
        statement.blobs[10] === 'pdf' && statement.blobs[11] === '11_100' && budget.blobs[12] === 'created');
    const written = JSON.stringify(points);
    ok('no identifier, address, country, user agent, city or stripped value reaches a data point',
      !/203\.0\.113|Wafra\/1\.0|iPhone|"ae"|AE|Dubai|5384|CARREFOUR|4500|free text|statement\.pdf|dining|200/.test(written), written);
  }

  {
    const { points, dataset } = recorder();
    const res = await post({ APP_EVENTS: dataset }, {
      events: [
        { name: 'screen_viewed', props: base },
        { name: 'app_opened', props: { platform: 'web', app_version: '1.0.2', install_age: 'd0' } },
        { name: 'app_opened', props: { platform: 'ios', app_version: 'beta build', install_age: 'd0' } },
        { name: 'app_opened', props: { ...base, install_age: '2026-12-01' } },
        { name: 'transaction_added', props: { ...base, source: 'bank-notifications' } },
        { name: 'onboarding_started', props: { ...base, source: 'shortcut' } },
      ],
    });
    ok('unknown events, other platforms and free-text versions are dropped; bad values are blanked',
      res.status === 204 && points.length === 3 &&
        points[0].blobs[9] === '' && points[1].blobs[8] === '' && points[2].blobs[8] === '',
      JSON.stringify(points.map((p) => p.blobs)));
  }

  {
    const { points, dataset } = recorder();
    const sixty = Array.from({ length: 51 }, () => ({ name: 'app_opened', props: { ...base, install_age: 'd0' } }));
    const tooMany = await post({ APP_EVENTS: dataset }, { events: sixty });
    const empty = await post({ APP_EVENTS: dataset }, { events: [] });
    const notJson = await post({ APP_EVENTS: dataset }, 'app_opened');
    const wrongShape = await post({ APP_EVENTS: dataset }, [{ name: 'app_opened', props: base }]);
    const huge = await post({ APP_EVENTS: dataset }, JSON.stringify({ events: [{ name: 'app_opened', props: base }], pad: 'x'.repeat(20_000) }));
    const declared = await post({ APP_EVENTS: dataset }, '{}', { headers: { 'content-length': '999999' } });
    ok('more than 50 events, an empty batch and a non-batch body are 400',
      tooMany.status === 400 && empty.status === 400 && notJson.status === 400 && wrongShape.status === 400,
      [tooMany.status, empty.status, notJson.status, wrongShape.status].join(','));
    ok('an oversized body is 413 without being read', huge.status === 413 && declared.status === 413,
      `${huge.status},${declared.status}`);
    const refusal = JSON.stringify(await (await post({ APP_EVENTS: dataset }, 'secret text 4500')).json());
    ok('a refusal never echoes the body', !/secret|4500/.test(refusal), refusal);
    ok('nothing is written for a refused body', points.length === 0);
  }

  {
    const res = await post({}, { events: [{ name: 'app_opened', props: { ...base, install_age: 'd0' } }] });
    ok('a missing binding accepts and records nothing', res.status === 204);
    const throwing = await post({ APP_EVENTS: { writeDataPoint() { throw new Error('quota'); } } },
      { events: [{ name: 'app_opened', props: { ...base, install_age: 'd0' } }] });
    ok('a failing binding never fails the request', throwing.status === 204);
  }

  {
    const keys = [];
    const limited = await post({ EVENTS_RATE_LIMITER: { limit: async ({ key }) => { keys.push(key); return { success: false }; } } },
      { events: [{ name: 'app_opened', props: base }] });
    ok('EVENTS_RATE_LIMITER guards the route', limited.status === 429 && keys.length === 1);
    const publicOnly = await post({ PUBLIC_RATE_LIMITER: { limit: async () => ({ success: false }) } },
      { events: [{ name: 'app_opened', props: { ...base, install_age: 'd0' } }] });
    ok('the narrow PUBLIC_RATE_LIMITER no longer applies to usage counts', publicOnly.status === 204);
  }

  {
    const { points, dataset } = recorder();
    const batch = { events: [{ name: 'app_opened', props: { ...base, install_age: 'd0' } }] };
    const plain = await post({ APP_EVENTS: dataset }, batch, { headers: { 'content-type': 'text/plain' } });
    const form = await post({ APP_EVENTS: dataset }, batch, { headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    const charset = await post({ APP_EVENTS: dataset }, batch, { headers: { 'content-type': 'application/json; charset=utf-8' } });
    ok('a body that is not application/json is 415 and writes nothing',
      plain.status === 415 && form.status === 415 && charset.status === 204 && points.length === 1,
      [plain.status, form.status, charset.status, points.length].join(','));
  }

  {
    const source = fs.readFileSync(path.join(serverRoot, 'src/events.ts'), 'utf8') +
      fs.readFileSync(path.join(serverRoot, 'src/index.ts'), 'utf8').split("url.pathname === '/v1/events') {")[1].split('// ── Pairing')[0];
    ok('the route logs nothing', !/console\./.test(source));
    const toml = fs.readFileSync(path.join(serverRoot, 'wrangler.toml'), 'utf8');
    ok('wrangler binds APP_EVENTS to the wafra_app_events dataset',
      /\[\[analytics_engine_datasets\]\]\s*binding = "APP_EVENTS"\s*dataset = "wafra_app_events"/.test(toml));
    ok('wrangler gives usage counts their own 300-a-minute limiter',
      /name = "EVENTS_RATE_LIMITER"\s*namespace_id = "26091704"\s*\[ratelimits\.simple\]\s*limit = 300\s*period = 60/.test(toml));
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    ok('the Worker no longer reads a country for usage counts', !/country|\.cf\b/i.test(code));
  }

  {
    const report = await import(pathToFileURL(path.join(serverRoot, 'scripts/app-events-report.mjs')).href);
    const policy = fs.readFileSync(path.join(appRoot, 'src/lib/app-events-policy.ts'), 'utf8');
    const properties = JSON.parse(policy.match(/export const APP_EVENT_PROPERTIES = (\[[\s\S]*?\]) as const;/)[1].replace(/'/g, '"').replace(/,\s*\]/, ']'));
    ok('the report reads the same blob columns the Worker writes',
      JSON.stringify(report.BLOB_COLUMNS) === JSON.stringify(['event', 'platform', 'app_version', ...properties]));
    const query = report.appEventsQuery(30);
    ok('the report weights every count by _sample_interval and names its dataset',
      /SUM\(_sample_interval\) AS hits/.test(query) && /FROM wafra_app_events/.test(query) && !/COUNT\(/.test(query));
    ok('the report never asks for the app version', !/\bblob3\b/.test(query));
    const now = Date.parse('2026-12-13T12:00:00Z');
    const summary = report.summarizeAppEvents([
      { day_start: '2026-12-13 00:00:00', event: 'app_opened', platform: 'ios', install_age: 'd0', hits: 3 },
      { day_start: '2026-12-01 00:00:00', event: 'app_opened', platform: 'android', install_age: 'd8_30', hits: 2 },
      { day_start: '2026-12-12 00:00:00', event: 'transaction_added', source: 'sms', hits: 4 },
      { day_start: '2026-12-12 00:00:00', event: 'onboarding_started', hits: 5 },
      { day_start: '2026-12-12 00:00:00', event: 'statement_imported', file_format: 'pdf', row_bucket: '11_100', hits: 1 },
      { day_start: '2026-12-12 00:00:00', event: 'budget_saved', budget_kind: 'created', hits: 2 },
    ], now);
    ok('the report splits 7 and 30 days and counts daily active devices',
      summary.windows[7].events.get('app_opened') === 3 && summary.windows[30].events.get('app_opened') === 5 &&
        summary.windows[7].sources.get('sms') === 4 && summary.windows[30].installAge.get('d8_30') === 2 &&
        JSON.stringify(summary.daily) === JSON.stringify([['2026-12-01', 2, ''], ['2026-12-13', 3, 'partial']]));
    const edges = report.summarizeAppEvents([
      { day_start: '2026-11-13 00:00:00', event: 'app_opened', install_age: 'd0', hits: 1 },
      { day_start: '2026-11-14 00:00:00', event: 'app_opened', install_age: 'd0', hits: 1 },
    ], now);
    ok('the oldest and current days are marked partial',
      JSON.stringify(edges.daily.map((row) => row[2])) === JSON.stringify(['partial', '']));
    const text = report.renderAppEvents(summary);
    ok('the rendered report has the funnel, devices, imports and budgets',
      /onboarding_started\s+5\s+5/.test(text) && /2026-12-13  3  \(partial day\)/.test(text) && /pdf 11_100 1/.test(text) && /created 2/.test(text));
    const script = fs.readFileSync(path.join(serverRoot, 'scripts/app-events-report.mjs'), 'utf8');
    ok('the report takes its account and token from the environment only',
      /process\.env\.CF_ACCOUNT_ID/.test(script) && /process\.env\.CF_ANALYTICS_TOKEN/.test(script) &&
        !/[0-9a-f]{32}/.test(script));
  }

  console.log(`\nevents: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
