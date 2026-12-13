// Anonymous usage counts: the allowlist (app-events-policy.ts), the phone's
// queue and consent gates (app-events.ts), and how store.tsx, settings and
// the statement importer wire them. The Worker half is server/test/events.test.cjs.
const fs = require('fs');
const path = require('path');

const policy = require('./build/app-events-policy');
const events = require('./build/app-events');
const growth = require('./build/growth-funnel');
const { Platform } = require('./build/stub-react-native');
const { __storage } = require('./build/stub-async-storage');
const i18n = require('./build/i18n');

const root = path.join(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

let pass = 0;
let fail = 0;
function ok(name, condition, detail = '') {
  if (condition) {
    pass++;
    console.log(`✓ ${name}`);
  } else {
    fail++;
    console.log(`✗ ${name}${detail ? `\n    ${detail}` : ''}`);
  }
}
const eq = (name, actual, expected) =>
  ok(name, JSON.stringify(actual) === JSON.stringify(expected), `got ${JSON.stringify(actual)}\n    want ${JSON.stringify(expected)}`);

const base = { platform: 'android', app_version: '1.0.2' };
const DAY = 86_400_000;
const local = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();

/* ── The allowlist ─────────────────────────────────────────────────────── */
{
  eq('a known event keeps only its own enum properties', policy.sanitizeAppEvent({
    name: 'transaction_added',
    props: { ...base, source: 'sms', amount: 4500, amountFils: '4500', merchant: 'CARREFOUR', title: 'Dinner',
      category: 'custom:expense:abc', note: 'free text', focus: 'bills', install_age: 'd0', id: 'tx_1' },
  }), { name: 'transaction_added', props: { ...base, source: 'sms' } });
  eq('an unknown enum value is dropped, not passed through',
    policy.sanitizeAppEvent({ name: 'budget_saved', props: { ...base, kind: 'Groceries 500' } }),
    { name: 'budget_saved', props: base });
  ok('unknown events, other platforms and free-text versions are refused whole',
    policy.sanitizeAppEvent({ name: 'screen_viewed', props: base }) === null &&
      policy.sanitizeAppEvent({ name: 'app_opened', props: { ...base, platform: 'web' } }) === null &&
      policy.sanitizeAppEvent({ name: 'app_opened', props: { ...base, app_version: '1.0.2 (Naser’s phone)' } }) === null &&
      policy.sanitizeAppEvent({ name: 'app_opened' }) === null &&
      policy.sanitizeAppEvent({ name: '__proto__', props: base }) === null &&
      policy.sanitizeAppEvent('app_opened') === null);
  eq('the same property name is checked against each event\'s own values', [
    policy.sanitizeAppEvent({ name: 'onboarding_started', props: { ...base, source: 'bank-notifications' } }).props.source,
    policy.sanitizeAppEvent({ name: 'onboarding_started', props: { ...base, source: 'bank_notification' } }).props.source,
    policy.sanitizeAppEvent({ name: 'transaction_added', props: { ...base, source: 'bank_notification' } }).props.source,
    policy.sanitizeAppEvent({ name: 'transaction_added', props: { ...base, source: 'bank-notifications' } }).props.source,
  ], ['bank-notifications', undefined, 'bank_notification', undefined]);

  const values = Object.values(policy.APP_EVENT_SCHEMA).flatMap((schema) => Object.values(schema).flat());
  ok('every allowlisted value is a short lowercase code: no digits that could be an amount, no free text',
    values.every((value) => /^[a-z0-9][a-z0-9_-]{0,23}$/.test(value) && !/^\d+$/.test(value)) &&
      Object.values(policy.APP_EVENT_SCHEMA).every((schema) => Object.keys(schema).every((key) => policy.APP_EVENT_PROPERTIES.includes(key))));
  ok('no property can carry an identifier, amount, name or message',
    !policy.APP_EVENT_BLOB_COLUMNS.some((column) =>
      /(^|_)(id|uuid|device|user|session|ip|amount|merchant|name|title|text|message|note|account|card|category|route|date|ts)($|_)/i.test(column)));
  eq('a batch is 1 to 50 events and is rebuilt event by event', [
    policy.sanitizeAppEventBatch({ events: [] }),
    policy.sanitizeAppEventBatch({ events: Array.from({ length: 51 }, () => ({ name: 'app_opened', props: base })) }),
    policy.sanitizeAppEventBatch([{ name: 'app_opened', props: base }]),
    policy.sanitizeAppEventBatch({ events: [{ name: 'app_opened', props: base }, { name: 'nope', props: base }] }),
  ], [null, null, null, [{ name: 'app_opened', props: base }]]);

  const growthSource = read('src/lib/growth-funnel.ts');
  const union = growthSource.match(/export type GrowthEvent =([\s\S]*?);/)[1].match(/'([a-z_]+)'/g).map((name) => name.slice(1, -1));
  eq('the allowlist names exactly the existing onboarding funnel', [...policy.GROWTH_EVENT_NAMES].sort(), union.sort());
  eq('the new events are allowlisted with their own properties', {
    app_opened: policy.APP_EVENT_SCHEMA.app_opened,
    transaction_added: policy.APP_EVENT_SCHEMA.transaction_added,
    statement_imported: policy.APP_EVENT_SCHEMA.statement_imported,
    budget_saved: policy.APP_EVENT_SCHEMA.budget_saved,
  }, {
    app_opened: { install_age: ['d0', 'd1', 'd2_7', 'd8_30', 'd31_90', 'd90_plus'] },
    transaction_added: { source: ['manual', 'sms', 'bank_notification', 'shortcut', 'apple_pay', 'statement', 'other'] },
    statement_imported: { format: ['csv', 'pdf', 'xlsx', 'ofx', 'other'], rows: ['1_10', '11_100', '101_1000', '1000_plus'] },
    budget_saved: { kind: ['created', 'updated'] },
  });
}

/* ── Buckets ───────────────────────────────────────────────────────────── */
{
  const now = local(2026, 12, 13, 9);
  eq('install age is whole local calendar days, bucketed', [
    local(2026, 12, 13, 0), local(2026, 12, 12, 23), local(2026, 12, 11), local(2026, 12, 6), local(2026, 12, 5),
    local(2026, 11, 13), local(2026, 11, 12), local(2026, 9, 14), local(2026, 9, 13), 0, now + DAY,
  ].map((first) => policy.installAgeBucket(first, now)),
  ['d0', 'd1', 'd2_7', 'd2_7', 'd8_30', 'd8_30', 'd31_90', 'd31_90', 'd90_plus', 'd0', 'd0']);
  eq('rows bucket', [0, 1, 10, 11, 100, 101, 1000, 1001, NaN].map(policy.rowsBucket),
    [null, '1_10', '1_10', '11_100', '11_100', '101_1000', '101_1000', '1000_plus', null]);
  eq('statement format comes from the extension only', [
    'Statement Dec.PDF', 'export.csv', 'export.tsv', 'book.xlsx', 'bank.ofx', 'bank.qfx', 'bank.qif', 'mt940.sta', 'noextension',
  ].map(policy.statementFormatOf), ['pdf', 'csv', 'csv', 'xlsx', 'ofx', 'ofx', 'other', 'other', 'other']);
  eq('the local day key is the phone\'s calendar day', policy.localDayKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
}

/* ── The phone's queue and gates ───────────────────────────────────────── */
async function phone() {
  const sent = [];
  const signals = [];
  let failNext = false;
  events.setAppEventTransport(async (body, signal) => {
    signals.push(signal);
    if (failNext) {
      failNext = false;
      throw new Error('offline');
    }
    sent.push(JSON.parse(body));
  });
  return { sent, signals, failOnce: () => { failNext = true; } };
}
const names = (sent) => sent.flatMap((body) => body.events.map((event) => event.name));
// Stored-value work is serialized; draining with nothing stored waits for it.
const settle = async () => {
  await new Promise((resolve) => setImmediate(resolve));
  await events.drainBackgroundCounts();
  await new Promise((resolve) => setImmediate(resolve));
};
const BACKGROUND_KEY = 'wafra:app-events:pending-transactions:v1';

(async () => {
  Platform.OS = 'android';
  __storage.reset();
  // Turning the setting on counts "now": pin it so the run does not depend on today's date.
  const realNow = Date.now;
  Date.now = () => local(2026, 12, 13, 8);
  const first = local(2026, 12, 1);

  /* A store release opts in with EXPO_PUBLIC_APP_EVENTS=1; anything else sends nothing. */
  let probe = await phone();
  events.setAppEventsConsent({ consent: 'allowed', firstOpenedAt: first });
  events.trackAppEvent('budget_saved', { kind: 'created' });
  await settle();
  await events.flushAppEvents();
  eq('a build without EXPO_PUBLIC_APP_EVENTS=1 (preview, tester, internal) sends nothing', probe.sent, []);
  eq('and records nothing on the phone', [...__storage.items.keys()], []);
  events.setAppEventsConsent({ consent: 'unknown', firstOpenedAt: 0 });
  process.env.EXPO_PUBLIC_APP_EVENTS = '1';

  const { sent, signals, failOnce } = await phone();

  /* Consent is three-state: unknown holds, allowed sends, denied drops. */
  for (let i = 0; i < 25; i++) events.trackAppEvent('budget_saved', { kind: 'created' });
  await events.flushAppEvents();
  eq('nothing is sent while the store has not answered', sent, []);
  events.setAppEventsConsent({ consent: 'allowed', firstOpenedAt: first });
  await events.noteAppOpened();
  await events.flushAppEvents();
  eq('on allowed, up to 20 held events are sent, then today\'s open', [
    names(sent).filter((name) => name === 'budget_saved').length, names(sent).filter((name) => name === 'app_opened').length,
  ], [20, 1]);
  eq('app_opened carries only allowlisted fields', sent[0].events.find((event) => event.name === 'app_opened'),
    { name: 'app_opened', props: { platform: 'android', app_version: '1.0.0', install_age: 'd8_30' } });
  eq('the only thing stored is the local day of the last open', [...__storage.items.entries()],
    [['wafra:app-events:last-opened-day:v1', '2026-12-13']]);
  ok('each request carries an abort signal', signals.length === 1 && typeof signals[0].aborted === 'boolean');

  sent.length = 0;
  events.setAppEventsConsent({ consent: 'unknown', firstOpenedAt: first });
  events.trackAppEvent('budget_saved', { kind: 'updated' });
  events.setAppEventsConsent({ consent: 'denied', firstOpenedAt: first });
  events.setAppEventsConsent({ consent: 'allowed', firstOpenedAt: first });
  await settle();
  await events.flushAppEvents();
  eq('events held before a denial are dropped, not sent later', sent, []);

  await events.noteAppOpened(local(2026, 12, 13, 22));
  await Promise.all([events.noteAppOpened(local(2026, 12, 14, 7)), events.noteAppOpened(local(2026, 12, 14, 7))]);
  await events.flushAppEvents();
  eq('app_opened is sent at most once per local calendar day, even when foregrounds race', names(sent), ['app_opened']);
  eq('the next day carries the next bucket', sent[0].events[0].props.install_age, 'd8_30');
  Date.now = () => local(2026, 12, 14, 9);

  sent.length = 0;
  events.trackAppEvent('transaction_added', { source: 'sms', amount: '45.00', merchant: 'CARREFOUR', platform: 'ios', app_version: '9.9' });
  await events.flushAppEvents();
  eq('callers cannot add fields or override platform and version',
    sent[0].events[0], { name: 'transaction_added', props: { platform: 'android', app_version: '1.0.0', source: 'sms' } });
  const body = JSON.stringify(sent);
  ok('a request body carries no identifier of any kind',
    !/"(?:id|deviceId|installId|userId|sessionId|distinct_id|uuid|ts|timestamp|time|country)"/.test(body) && Object.keys(sent[0]).join() === 'events');

  sent.length = 0;
  for (let i = 0; i < 60; i++) events.trackAppEvent('budget_saved', { kind: 'updated' });
  await events.flushAppEvents();
  ok('the in-memory queue holds at most 50 events and sends them in one request',
    sent.length === 1 && sent[0].events.length === 50);

  sent.length = 0;
  failOnce();
  events.trackAppEvent('budget_saved', { kind: 'created' });
  await events.flushAppEvents();
  await events.flushAppEvents();
  eq('a failed send is dropped: no retry and nothing kept', sent, []);

  /* Opting out aborts a request already on the wire. */
  let aborted = false;
  events.setAppEventTransport((_body, signal) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => { aborted = true; reject(new Error('aborted')); });
  }));
  events.trackAppEvent('budget_saved', { kind: 'created' });
  const pending = events.flushAppEvents();
  events.setAppEventsConsent({ consent: 'denied', firstOpenedAt: first });
  await pending;
  ok('turning counts off aborts the request in flight', aborted === true);

  events.setAppEventTransport(async () => { throw new Error('boom'); });
  events.setAppEventsConsent({ consent: 'allowed', firstOpenedAt: first });
  let threw = false;
  try {
    events.trackAppEvent('budget_saved', { kind: 'created' });
    await events.flushAppEvents();
    events.noteTransactionsAdded([{ source: 'manual' }, null]);
    events.noteImportedTransactions({}, null);
    events.noteStatementImported(undefined, 3);
    events.noteReviewPromoted({ channel: 'delivery', observedAt: Date.now() }, null);
    await events.recordBackgroundTransactions({}, null, {});
  } catch {
    threw = true;
  }
  ok('counting never throws into the action it counts', threw === false);
  const again = await phone();

  events.trackAppEvent('budget_saved', { kind: 'created' });
  events.setAppEventsConsent({ consent: 'denied', firstOpenedAt: first });
  await events.flushAppEvents();
  events.trackAppEvent('budget_saved', { kind: 'created' });
  await events.noteAppOpened(local(2026, 12, 20));
  await events.flushAppEvents();
  eq('turning the setting off (or Private Mode) drops what waits and sends nothing', again.sent, []);
  eq('an open while off is not marked as counted', __storage.items.get('wafra:app-events:last-opened-day:v1'), '2026-12-14');

  events.setAppEventsConsent({ consent: 'allowed', firstOpenedAt: first });
  await settle();
  Platform.OS = 'web';
  events.trackAppEvent('budget_saved', { kind: 'created' });
  await events.flushAppEvents();
  Platform.OS = 'ios';
  globalThis.__DEV__ = true;
  events.trackAppEvent('budget_saved', { kind: 'created' });
  await events.flushAppEvents();
  eq('web and development builds send nothing', names(again.sent).filter((name) => name === 'budget_saved'), []);
  process.env.EXPO_PUBLIC_APP_EVENTS_IN_DEV = '1';
  events.trackAppEvent('budget_saved', { kind: 'created' });
  await events.flushAppEvents();
  delete process.env.EXPO_PUBLIC_APP_EVENTS_IN_DEV;
  delete globalThis.__DEV__;
  eq('a development build sends only with the explicit env flag', names(again.sent).filter((name) => name === 'budget_saved'), ['budget_saved']);
  ok('iOS events say ios', again.sent.at(-1).events[0].props.platform === 'ios');

  /* Growth funnel bridge */
  again.sent.length = 0;
  const diagnostics = [];
  growth.setGrowthEventSink((event) => diagnostics.push(event));
  events.startAppEvents();
  events.startAppEvents();
  growth.trackGrowthEvent('onboarding_focus_selected', { focus: 'bills', tracking: null });
  growth.trackGrowthEvent('capture_setup_failed', { outcome: 'failed', source: 'sms' });
  await events.flushAppEvents();
  eq('the onboarding funnel reaches usage counts with its enum properties, once', again.sent[0].events, [
    { name: 'onboarding_focus_selected', props: { platform: 'ios', app_version: '1.0.0', focus: 'bills' } },
    { name: 'capture_setup_failed', props: { platform: 'ios', app_version: '1.0.0', outcome: 'failed', source: 'sms' } },
  ]);
  eq('the on-device funnel diagnostics sink keeps working beside it', diagnostics, ['onboarding_focus_selected', 'capture_setup_failed']);
  growth.setGrowthEventSink(() => { throw new Error('diagnostics unavailable'); });
  again.sent.length = 0;
  growth.trackGrowthEvent('onboarding_completed', { focus: 'bills' });
  await events.flushAppEvents();
  ok('a failing sink neither throws nor stops the other', names(again.sent).join() === 'onboarding_completed');
  growth.setGrowthEventSink(null);

  again.sent.length = 0;
  growth.trackGrowthEvent('onboarding_started', { focus: null });
  growth.trackGrowthEvent('onboarding_started', { focus: null });
  await settle();
  growth.trackGrowthEvent('onboarding_started', { focus: null });
  await settle();
  await events.flushAppEvents();
  eq('onboarding_started is counted once per install, not per launch', names(again.sent), ['onboarding_started']);
  ok('the once-per-install flag is a plain local marker', __storage.items.get('wafra:app-events:onboarding-started:v1') === '1');

  /* Sources */
  eq('a transaction\'s source maps onto the allowlist', [
    {},
    { source: 'manual' },
    { source: 'sms' },
    { source: 'sms', viaPush: true },
    { source: 'sms', captureSource: 'shortcut' },
    { source: 'sms', smsKey: `apple_pay_review_source_${'a'.repeat(32)}` },
    { source: 'sms', captureSource: 'pdf' },
    { source: 'sms', captureSource: 'csv' },
    { source: 'sms', captureSource: 'email' },
  ].map(events.transactionAddedSource),
  ['manual', 'manual', 'sms', 'bank_notification', 'shortcut', 'apple_pay', 'statement', 'statement', 'other']);

  again.sent.length = 0;
  const rows = (n, row = { source: 'sms' }) => Array.from({ length: n }, () => row);
  events.noteImportedTransactions({}, [{ source: 'sms' }, { source: 'sms', viaPush: true }, { source: 'sms', captureSource: 'pdf' }]);
  events.noteImportedTransactions({ historyImport: { status: 'running' } }, rows(2));
  events.noteImportedTransactions({ parserRereadComplete: true }, rows(2));
  events.noteImportedTransactions({ recentRereadParserVersion: 9 }, rows(2));
  events.noteImportedTransactions({}, rows(26));
  events.noteImportedTransactions({}, rows(30, { source: 'sms', captureSource: 'csv' }));
  events.noteStatementImported('December.pdf', 42);
  events.noteStatementImported('already.csv', 0);
  await events.flushAppEvents();
  eq('live rows count one by one; statement rows, history pages, re-reads and bulk batches do not',
    again.sent[0].events.map((event) => [event.name, event.props.source ?? event.props.format, event.props.rows]),
    [['transaction_added', 'sms', undefined], ['transaction_added', 'bank_notification', undefined], ['statement_imported', 'pdf', '11_100']]);

  /* Review promotions count only as live captures. */
  again.sent.length = 0;
  const hour = 3_600_000;
  events.noteReviewPromoted({ channel: 'delivery', observedAt: Date.now() - hour }, { source: 'sms' });
  events.noteReviewPromoted({ channel: 'push', observedAt: Date.now() - hour }, { source: 'sms', viaPush: true });
  events.noteReviewPromoted({ channel: 'shortcut', observedAt: Date.now() - 2 * 24 * hour }, { source: 'sms', captureSource: 'shortcut' });
  events.noteReviewPromoted({ channel: 'inbox', observedAt: Date.now() - hour }, { source: 'sms' });
  events.noteReviewPromoted({ channel: 'shortcut', observedAt: Date.now() - 10 * 24 * hour }, { source: 'sms' });
  events.noteReviewPromoted({ channel: 'pdf', observedAt: Date.now() - hour }, { source: 'sms', captureSource: 'pdf' });
  events.noteReviewPromoted({ channel: 'delivery', observedAt: Date.now() - hour }, { source: 'sms', captureSource: 'csv' });
  events.noteReviewPromoted(undefined, { source: 'sms' });
  await events.flushAppEvents();
  eq('a Review row counts only from a live channel with a recent alert; history, inbox and statement rows do not',
    again.sent[0].events.map((event) => event.props.source), ['sms', 'bank_notification', 'shortcut']);

  /* Android background capture: integer counts on the phone until the next foreground start. */
  again.sent.length = 0;
  Platform.OS = 'android';
  events.setAppEventsConsent({ consent: 'unknown', firstOpenedAt: first });
  const live = [{ source: 'sms' }, { source: 'sms' }, { source: 'sms', viaPush: true }, { source: 'sms', captureSource: 'pdf' }];
  await events.recordBackgroundTransactions({}, live, { privateMode: false });
  await events.recordBackgroundTransactions({ historyImport: { status: 'running' } }, rows(3), {});
  await events.recordBackgroundTransactions({ recentRereadParserVersion: 4 }, rows(3), {});
  await events.recordBackgroundTransactions({}, rows(26), {});
  await events.recordBackgroundTransactions({}, rows(3), { shareUsageCounts: false });
  await events.recordBackgroundTransactions({}, rows(3), { privateMode: true });
  eq('background capture stores per-source integers only, with the foreground rules',
    JSON.parse(__storage.items.get(BACKGROUND_KEY)), { sms: 2, bank_notification: 1 });
  await events.flushAppEvents();
  eq('nothing is sent from the background store until consent is known', again.sent, []);
  events.setAppEventsConsent({ consent: 'allowed', firstOpenedAt: first });
  await settle();
  await events.flushAppEvents();
  eq('the next foreground start sends them as transaction_added and clears them',
    [names(again.sent), again.sent.flatMap((b) => b.events.map((e) => e.props.source)), __storage.items.has(BACKGROUND_KEY)],
    [['transaction_added', 'transaction_added', 'transaction_added'], ['sms', 'sms', 'bank_notification'], false]);
  await events.drainBackgroundCounts();
  await events.flushAppEvents();
  ok('drained counts are never sent twice', again.sent.length === 1);

  again.sent.length = 0;
  for (let i = 0; i < 3; i++) await events.recordBackgroundTransactions({}, rows(20), {});
  ok('stored background counts are capped at one batch', JSON.parse(__storage.items.get(BACKGROUND_KEY)).sms === 50);
  events.setAppEventsConsent({ consent: 'denied', firstOpenedAt: first });
  await settle();
  events.setAppEventsConsent({ consent: 'allowed', firstOpenedAt: first });
  await settle();
  await events.flushAppEvents();
  ok('a denial clears background counts without sending them', !__storage.items.has(BACKGROUND_KEY) &&
    !names(again.sent).includes('transaction_added'));
  __storage.items.set(BACKGROUND_KEY, JSON.stringify({ sms: 2, merchant: 7, other: 'x', apple_pay: -1 }));
  await events.drainBackgroundCounts();
  await events.flushAppEvents();
  eq('a tampered store yields only allowlisted sources and whole counts',
    again.sent.flatMap((b) => b.events.filter((e) => e.name === 'transaction_added').map((e) => e.props.source)), ['sms', 'sms']);
  delete process.env.EXPO_PUBLIC_APP_EVENTS;
  __storage.items.delete(BACKGROUND_KEY);
  await events.recordBackgroundTransactions({}, rows(2), {});
  ok('a build that does not count stores nothing in the background', !__storage.items.has(BACKGROUND_KEY));
  process.env.EXPO_PUBLIC_APP_EVENTS = '1';

  /* ── Wiring in the shipping sources ─────────────────────────────────── */
  const store = read('src/lib/store.tsx');
  const settings = read('src/app/settings.tsx');
  const supplement = read('src/components/supplement-imports.tsx');
  const layout = read('src/components/app-root-layout.tsx');
  const types = read('src/lib/types.ts');
  const backup = read('src/lib/backup-validation.ts');

  const background = read('src/lib/android-live-background.ts');
  ok('on by default, off when turned off or in Private Mode, unknown until the ledger was read',
    /consent: !state\.hydrated \|\| hydrationFailed\s*\? 'unknown'\s*: state\.shareUsageCounts !== false && state\.privateMode !== true \? 'allowed' : 'denied'/.test(store) &&
      /firstOpenedAt: state\.trialStartTs/.test(store) && /shareUsageCounts\?: boolean/.test(types));
  const clearAll = store.slice(store.indexOf("case 'clearAll':"), store.indexOf("case 'blockPersistence':"));
  ok('Erase all data keeps an opt-out, like the other privacy choices',
    clearAll.length > 0 && /shareUsageCounts: state\.shareUsageCounts/.test(clearAll) &&
      /captureOptOut: state\.captureOptOut/.test(clearAll));
  const exportBackup = store.slice(store.indexOf('const exportBackup = useCallback'), store.indexOf('const restoreBackup = useCallback'));
  const restoreBackup = store.slice(store.indexOf('const restoreBackup = useCallback'), store.indexOf('const loadDemoData = useCallback'));
  ok('the choice is left out of backups and a restore keeps this phone\'s',
    /shareUsageCounts: _shareUsageCounts,[\s\S]*\.\.\.data/.test(exportBackup) &&
      /shareUsageCounts: current\.shareUsageCounts/.test(restoreBackup) && /shareUsageCounts: boolean/.test(backup));
  ok('an opt-out that fails to save still stops sending in this session',
    /const setShareUsageCounts = useCallback[\s\S]{0,700}if \(enabled && generation === stateGeneration\.current/.test(store));
  ok('import, Apple Pay and Review rows are counted only after their encrypted write succeeded',
    /if \(!written\) throw new Error\('Encrypted ledger write failed'\);\n\s*noteImportedTransactions\(input, action\.transactions\);/.test(store) &&
      /if \(!written\) throw new Error\('Encrypted Apple Pay write failed'\);\n\s*noteTransactionsAdded\(plan\.transactions\);/.test(store) &&
      /if \(!await persist\(next\)\) throw new Error\('Encrypted review promotion write failed'\);\n[^\n]*\n\s*if \(plan\.outcome === 'added'\) noteReviewPromoted\(reviewed, plan\.transaction\);/.test(store));
  ok('manual entries and budgets are counted only once a save holding them commits',
    /if \(added\) countAfterSave\(\(\) => noteTransactionsAdded\(\[added\]\)\)/.test(store) &&
      /countAfterSave\(\(\) => trackAppEvent\('budget_saved', \{ kind \}\)\)/.test(store) &&
      /if \(ok && revision >= 0\) \{[\s\S]{0,200}entry\.revision <= revision/.test(store) &&
      /entry\.generation !== stateGeneration\.current\) continue;/.test(store));
  ok('Android background capture records its counts only after the durable save, without the store',
    /if \(!written\) throw new Error\('Encrypted background ledger write was blocked'\);\n(?:\s*\/\/[^\n]*\n)+\s*void recordBackgroundTransactions\(input, materialized\.transactions, next\);/.test(background));
  const finish = supplement.slice(supplement.indexOf('const finishQueuedImport = useCallback'), supplement.indexOf('const recoverQueuedRows = useCallback'));
  ok('statement files are counted once, inside the filing that reports them durable',
    (supplement.match(/noteStatementImported\(/g) ?? []).length === 1 &&
      /committed\(\);\n(?:\s*\/\/[^\n]*\n)+\s*for \(const file of readFiles\) noteStatementImported\(file\.name, file\.rows\);\n\s*return true;/.test(finish) &&
      /readFiles = \[\.\.\.\(pending\.readFiles \?\? \[\]\), \.\.\.readFiles\];/.test(finish) &&
      /reportedOther: other, readFiles \};/.test(finish) &&
      /context\.reportedOther \?\? 0, context\.readFiles \?\? \[\]\)/.test(supplement));
  ok('Settings → Privacy offers the switch on iPhone and Android; Private Mode shows it off and disabled',
    /Platform\.OS !== 'web' && \(\s*<SettingsSwitchRow\s*title=\{t\('usageCountsSettingTitle'\)\}\s*subtitle=\{state\.privateMode \? t\('usageCountsPrivateModeNote'\) : t\('usageCountsSettingBody'\)\}\s*value=\{state\.shareUsageCounts !== false && !state\.privateMode\}\s*disabled=\{state\.privateMode\}/.test(settings) &&
      /testID="settings-usage-counts"/.test(settings) &&
      settings.indexOf("t('usageCountsSettingTitle')") > settings.indexOf('testID="settings-privacy"'));
  const eas = JSON.parse(read('eas.json')).build;
  const easEnv = (profile) => {
    const own = eas[profile] ?? {};
    return { ...(own.extends ? easEnv(own.extends) : {}), ...(own.env ?? {}) };
  };
  eq('only the production profile builds send usage counts',
    Object.keys(eas).filter((profile) => easEnv(profile).EXPO_PUBLIC_APP_EVENTS === '1'), ['production']);
  ok('the Play bundle workflow turns usage counts on only for a Play bundle',
    /EXPO_PUBLIC_APP_EVENTS: \$\{\{ github\.event\.inputs\.corpus == 'true' && '0' \|\| github\.event\.inputs\.bundle == 'true' && '1' \|\| '0' \}\}/
      .test(read('.github/workflows/build-apk.yml')));
  for (const key of ['usageCountsSettingTitle', 'usageCountsSettingBody', 'usageCountsSaveFailed', 'usageCountsPrivateModeNote']) {
    ok(`i18n has ${key} in English and Arabic`,
      i18n.t(key, 'en') !== key && i18n.t(key, 'ar') !== key && i18n.t(key, 'ar') !== i18n.t(key, 'en'));
  }
  ok('the switch is labelled "Share anonymous usage counts"', i18n.t('usageCountsSettingTitle', 'en') === 'Share anonymous usage counts');
  ok('the transport is installed once at app start and posts to the relay\'s /v1/events',
    /installAppEventsTransport\(\);/.test(layout) && /\$\{DEFAULT_RELAY_URL\}\/v1\/events/.test(read('src/lib/app-events-transport.ts')));
  const manifest = JSON.parse(read('app.json')).expo.ios.privacyManifests.NSPrivacyCollectedDataTypes
    .find((entry) => entry.NSPrivacyCollectedDataType === 'NSPrivacyCollectedDataTypeProductInteraction');
  eq('the iOS privacy manifest declares product interaction: not linked, not tracking, analytics', manifest, {
    NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeProductInteraction',
    NSPrivacyCollectedDataTypeLinked: false,
    NSPrivacyCollectedDataTypeTracking: false,
    NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAnalytics'],
  });

  events.setAppEventTransport(null);
  events.setAppEventsConsent({ consent: 'denied', firstOpenedAt: 0 });
  delete process.env.EXPO_PUBLIC_APP_EVENTS;
  Date.now = realNow;
  console.log(`\napp-events: ${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
