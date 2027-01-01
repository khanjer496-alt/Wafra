'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const load = require('./load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const { createInboxRefreshScheduler } = load(path.join(root, 'src/lib/inbox-refresh-scheduler.ts'));

test('one burst of provider notifications causes one refresh, not one per URI', async t => {
  let calls = 0;
  const owner = createInboxRefreshScheduler(async () => { calls++; }, () => true, 5);
  t.after(() => owner.dispose());
  for (let i = 0; i < 15; i++) owner.request();
  await delay(25); assert.equal(calls, 1);
});

test('a provider change during a running read earns exactly one subsequent read', async t => {
  let calls = 0, finish;
  const gate = new Promise(resolve => { finish = resolve; });
  const owner = createInboxRefreshScheduler(async () => { if (++calls === 1) await gate; }, () => true, 5);
  t.after(() => owner.dispose());
  owner.request(); await delay(20); assert.equal(calls, 1);
  for (let i = 0; i < 10; i++) owner.request();
  finish(); await delay(25); assert.equal(calls, 2);
});

test('backgrounding or revoking capture prevents reads; resume requests catch up', async t => {
  let eligible = false, calls = 0;
  const owner = createInboxRefreshScheduler(async () => { calls++; }, () => eligible, 5);
  t.after(() => owner.dispose());
  owner.request(); await delay(20); assert.equal(calls, 0);
  eligible = true; owner.request(); await delay(20); assert.equal(calls, 1);
  owner.request(); eligible = false; await delay(20); assert.equal(calls, 1);
  owner.dispose(); eligible = true; owner.request(); await delay(20); assert.equal(calls, 1);
});

test('a failed refresh releases its single-flight gate for the next real change', async t => {
  let calls = 0;
  const owner = createInboxRefreshScheduler(async () => { if (++calls === 1) throw Error('fixture'); }, () => true, 5);
  t.after(() => owner.dispose());
  owner.request(); await delay(20); owner.request(); await delay(20); assert.equal(calls, 2);
});

function captureProbe(page, approved = true) {
  let args;
  const module = load(path.join(root, 'src/lib/capture.ts'), {
    '@/lib/auto-import': { hasSmsPermission: async () => approved, isSmsScanningAvailable: () => true,
      waitForFreePhone: async () => {}, scanInbox: async (...values) => { args = values; return page; } },
    '@/lib/background-relay-storage': {},
    '@/lib/relay': { isRelayPlatform: () => false },
    '@/lib/sms-parser': { PARSER_VERSION: 40, PARSER_BACKFILL_VERSION: 40 },
    '@/lib/review-source-bindings': { collectLegacyReviewSourceKeys: () => [],
      withoutRecordedReviews: require('../build/review-source-bindings.js').withoutRecordedReviews },
  });
  return { collect: module.collectNewMessages, step: module.collectInboxCatchUp, args: () => args };
}
const state = { hydrated: true, parserVersion: 39, lastScanTs: 100,
  captureOptOut: false, privateMode: false, merchantOverrides: {}, transactions: [{ source: 'sms' }] };
const page = { parsed: [], reviewCandidates: [], declined: [], newestTs: 200,
  scannedCount: 1000, inboxScannedCount: 1000, inboxHistoryComplete: false,
  nextCursor: { beforeDateMs: 150, beforeId: 27 }, commit: async () => {} };

test('a parser upgrade processes one newest page, then hands off a durable resume cursor', async () => {
  const p = captureProbe(page), result = await p.collect(state);
  assert.equal(p.args()[0], 0); assert.equal(p.args()[4].maxInboxPages, 1);
  assert.equal(result.historicalReread, false, 'partial history must not stamp parser completion');
  assert.equal(result.historyImport.status, 'paused');
  assert.deepEqual(result.historyImport.cursor, page.nextCursor);
  assert.equal(result.historyImport.scanned, 1000);
  assert.equal(state.parserVersion, 39, 'collection is read-only');
});

test('ordinary incremental capture reads only the next watermark and does not create history work', async () => {
  const p = captureProbe({ ...page, inboxHistoryComplete: true, nextCursor: null });
  const result = await p.collect({ ...state, parserVersion: 40, recentRereadParserVersion: 40 });
  assert.equal(p.args()[0], 101); assert.equal(result.historyImport, undefined);
  assert.equal(result.recentRereadParserVersion, undefined, 'a current receipt is never re-stamped');
  assert.equal(result.historicalReread, false);
});

test('a completed short history earns parser completion; missing provider or cursor never does', async () => {
  const p = captureProbe({ ...page, inboxHistoryComplete: true, nextCursor: null });
  assert.equal((await p.collect(state)).historicalReread, true);
  await assert.rejects(() => captureProbe({ ...page, nextCursor: null }).collect(state));
  await assert.rejects(() => captureProbe({ ...page, inboxScannedCount: 0 }).collect(state));
});

test('the history handoff shares the same durable ledger write even when no money changes', async () => {
  const collected = await captureProbe(page).collect(state), writes = [], events = [];
  collected.commit = async () => { events.push('ack'); };
  const batch = { transactions: [], newAccounts: [], newHints: {}, newDues: [], newBills: [], snapshots: {},
    bankNames: {}, cardTypes: {}, lastScanTs: 200, updates: [] };
  const { createCaptureExecutor } = load(path.join(root, 'src/lib/capture-executor.ts'), {
    '@/lib/auto-import': {}, '@/lib/capture': {}, '@/lib/relay': {},
    '@/lib/capture-trace': { captureTrace: () => {}, captureTraceEnabled: () => false },
  });
  const run = durable => createCaptureExecutor({ ledger: {
    getState: () => state, ensureDurable: async () => {},
    importBatch: input => { writes.push(input); return { ids: [], durable }; },
  }, dependencies: {
    collectRoutine: async () => collected,
    planRows: () => ({ batch, txCount: 0, healedCount: 0, dueCount: 0, newAccountCount: 0 }),
  } });
  await run(Promise.resolve()).execute('routine');
  assert.equal(writes[0].historyImport, collected.historyImport);
  assert.equal(writes[0].parserRereadComplete, undefined);
  assert.deepEqual(events, ['ack']);
  events.length = 0;
  await assert.rejects(() => run(Promise.reject(Error('storage fixture'))).execute('routine'));
  assert.deepEqual(events, [], 'failed durability never acknowledges a page');
});

const DAY = 24 * 60 * 60 * 1000;
const recentState = () => ({ ...state, parserVersion: 40, recentRereadParserVersion: 39,
  lastScanTs: Date.now() - 60 * 60 * 1000 });

test('a parser release leaves the recent two weeks to the steps behind the scenes, once', async () => {
  const done = { ...page, inboxHistoryComplete: true, nextCursor: null };
  const current = recentState();
  const p = captureProbe(done);
  const before = Date.now();
  const result = await p.collect(current);
  assert.equal(p.args()[0], current.lastScanTs + 1, 'the scan itself reads what is new, and no more');
  assert.equal(result.recentRereadParserVersion, undefined, 'the window has not been read yet');
  assert.equal(result.historicalReread, false, 'a recent re-read is never a full-history migration');
  assert.equal(result.newestTs, done.newestTs);
  const { again } = result.inboxCatchUp;
  assert.ok(again.sinceMs >= before - 14 * DAY && again.sinceMs <= Date.now() - 14 * DAY,
    'the steps reach back over the recovery window, not to lastScanTs');
  assert.deepEqual([again.untilMs, again.parserVersion], [current.lastScanTs, 40], 'up to and with the last message read before');

  const owed = { ...current, inboxCatchUp: { again } };
  const second = captureProbe(done);
  assert.equal((await second.collect(owed)).inboxCatchUp, undefined, 'under way, it does not begin again');

  const pageEnd = again.sinceMs + DAY;
  const half = captureProbe({ ...done, pageEnd });
  const step = await half.step(owed);
  assert.equal(half.args()[0], again.sinceMs);
  assert.equal(half.args()[4].oldestPageUntilMs, again.untilMs);
  assert.equal(half.args()[4].readAgain, true);
  assert.deepEqual({ ...step.inboxCatchUp.read }, { from: again, next: pageEnd + 1 });
  assert.equal(step.recentRereadParserVersion, undefined, 'the window is read completely, not one page');
  const end = await captureProbe(done).step(owed);
  assert.equal(end.recentRereadParserVersion, 40, 'a completed window read carries the receipt');
  assert.equal(end.historicalReread, undefined);
  assert.equal(end.newestTs, current.lastScanTs, 'and the watermark stays where the newest messages are');

  const afterReceipt = captureProbe(done);
  const steady = { ...recentState(), recentRereadParserVersion: 40 };
  const next = await afterReceipt.collect(steady);
  assert.equal(afterReceipt.args()[0], steady.lastScanTs + 1, 'the receipt restores the incremental watermark');
  assert.equal(next.recentRereadParserVersion, undefined);
});

test('an unfinished recent re-read, a push-only drain or an older watermark never fakes the receipt', async () => {
  const partial = captureProbe({ ...page, inboxHistoryComplete: false, nextCursor: null });
  assert.equal((await partial.collect(recentState())).recentRereadParserVersion, undefined);

  const pushOnly = captureProbe({ ...page, inboxHistoryComplete: true, nextCursor: null });
  const drained = await pushOnly.collect(recentState(), { notificationOnly: true });
  assert.equal(pushOnly.args()[0], 0);
  assert.equal(drained.recentRereadParserVersion, undefined, 'the notification queue proves nothing about SMS');

  // A watermark already older than the window keeps it: the read starts there,
  // and nothing the last parser read is recent enough to be read again.
  const old = { ...recentState(), lastScanTs: Date.now() - 30 * DAY };
  const stale = captureProbe({ ...page, inboxHistoryComplete: true, nextCursor: null });
  const caught = await stale.collect(old);
  assert.equal(caught.recentRereadParserVersion, 40);
  assert.equal(caught.inboxCatchUp, undefined);
  assert.equal(stale.args()[0], old.lastScanTs + 1);

  // The rest of a long absence follows page by page.
  const long = await captureProbe({ ...page, inboxHistoryComplete: true, pageEnd: old.lastScanTs + DAY }).collect(old);
  assert.deepEqual({ ...long.inboxCatchUp }, { unread: true });
});

test('a re-read never re-offers in Review a Message the ledger already booked', async () => {
  const at = Date.now() - 3 * DAY;
  const review = (id, observedAt) => ({ kind: 'universal', id: `ari1_${id}`,
    sourceKey: `android_message_review_source_a${id}`, observedAt, expiresAt: observedAt + 30 * DAY,
    channel: 'inbox', parserVersion: 1, event: {} });
  const candidates = [review(501, at), review(502, at + 1000), review(503, at + 2000)];
  const booked = { ...recentState(), transactions: [
    { source: 'sms', smsKey: `ha501t${at}`, ts: at },
    { source: 'sms', smsKey: `s${at + 2000}-2500`, ts: at + 2000 },
  ] };
  const p = captureProbe({ ...page, inboxHistoryComplete: true, nextCursor: null, reviewCandidates: candidates });
  const result = await p.collect(booked);
  assert.deepEqual(result.reviewCandidates.map((item) => item.id), ['ari1_502'],
    'only the Message with no ledger outcome reaches Review');
  const routine = captureProbe({ ...page, inboxHistoryComplete: true, nextCursor: null, reviewCandidates: candidates });
  const steady = await routine.collect({ ...booked, recentRereadParserVersion: 40 });
  assert.equal(steady.reviewCandidates.length, 3, 'the routine scan is unchanged');
});

test('the recent re-read receipt is written even when the re-read changes no money', async () => {
  const current = { ...recentState(), inboxCatchUp: { again: {
    sinceMs: Date.now() - 2 * DAY, untilMs: Date.now() - DAY, parserVersion: 40 } } };
  const collected = await captureProbe({ ...page, inboxHistoryComplete: true, nextCursor: null }).step(current);
  const writes = [];
  const batch = { transactions: [], newAccounts: [], newHints: {}, newDues: [], newBills: [], snapshots: {},
    bankNames: {}, cardTypes: {}, lastScanTs: current.lastScanTs, updates: [] };
  const { createCaptureExecutor } = load(path.join(root, 'src/lib/capture-executor.ts'), {
    '@/lib/auto-import': {}, '@/lib/capture': {}, '@/lib/relay': {},
    '@/lib/capture-trace': { captureTrace: () => {}, captureTraceEnabled: () => false },
  });
  await createCaptureExecutor({ ledger: {
    getState: () => current, ensureDurable: async () => {},
    importBatch: input => { writes.push(input); return { ids: [], durable: Promise.resolve() }; },
  }, dependencies: {
    collectCatchUp: async () => collected,
    planRows: () => ({ batch, txCount: 0, healedCount: 0, dueCount: 0, newAccountCount: 0 }),
  } }).execute('inbox-catch-up');
  assert.equal(writes.length, 1, 'a no-change re-read still persists its receipt');
  assert.equal(writes[0].recentRereadParserVersion, 40);
  assert.equal(writes[0].parserRereadComplete, undefined);
});

test('native change events carry no bank data and release their observer on shutdown', () => {
  const native = fs.readFileSync(path.join(root, 'modules/sms-reader/android/src/main/java/expo/modules/smsreader/SmsReaderModule.kt'), 'utf8');
  assert.match(native, /Events\("onInboxChanged"\)/);
  assert.match(native, /sendEvent\("onInboxChanged", emptyMap<String, Any>\(\)\)/);
  assert.match(native, /OnStopObserving \{ stopInboxObservation\(\) \}/);
  assert.match(native, /OnDestroy \{ stopInboxObservation\(\) \}/);
  assert.match(native, /registerContentObserver\(Telephony.Sms.CONTENT_URI, true, observer\)/);
});

test('transfer reconciliation stays contextual instead of becoming Accounts or Settings navigation', () => {
  const { createHarness, walk } = require('./reference-harness.cjs');
  const h = createHarness();
  const wallet = h.render('wallet');
  // Accounts may link to the read-only Transfers history (docs/design/transfers.md),
  // but never to the ownership-reconciliation queue itself.
  const actions = walk(wallet).filter(n => n.props?.accessibilityLabel === h.deps['@/lib/i18n'].t('accountTransferHistory') && n.props?.onPress);
  assert.ok(actions.length <= 1, 'at most one Transfers entry on Accounts');
  for (const action of actions) {
    assert.equal(action.props.testID, 'wallet-transfers-link');
    const before = h.events.length;
    action.props.onPress();
    assert.deepEqual(h.events.slice(before), [['route', '/transfers']], 'Accounts opens browsing history, not reconciliation');
  }
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'src/app/(tabs)/wallet.tsx'), 'utf8'), /router\.push\('\/review-transfers'\)/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'src/app/settings.tsx'), 'utf8'), /router\.push\('\/review-transfers'\)/);
});


test('routine Android capture never reads an old OS grant without current app consent', async () => {
  const h = captureProbe({}, false);
  const result = await h.collect(state);
  assert.equal(h.args(), undefined);
  assert.equal(result.source, 'none');
  assert.equal(state.lastScanTs, 100);
});
