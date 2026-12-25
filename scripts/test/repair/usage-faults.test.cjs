'use strict';

// Two things the anonymous daily counts could not see, because the ledger is
// not there to write to when they happen: the app's own error screen (it sits
// above the store) and a save that failed (the save is what broke). Each now
// leaves a whole number per day beside the ledger (src/lib/usage-faults.ts),
// and the next healthy start adds it to the counts once.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const React = require('react');
const TestRenderer = require('react-test-renderer');
const load = require('./load-typescript.cjs');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const root = path.resolve(__dirname, '../../..');
const src = (file) => path.join(root, 'src', file);
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
/** Values made in the module's own context, compared by content. */
const plain = (value) => JSON.parse(JSON.stringify(value));

const DAY_MS = 86_400_000;
const NOW = new Date(2026, 11, 22, 12).getTime();
const TODAY = '2026-12-22';
const TOMORROW = '2026-12-23';
const FIRST = 'a'.repeat(32), SECOND = 'b'.repeat(32), THIRD = 'c'.repeat(32);

const usage = load(src('lib/usage-counts.ts'), {
  '@/lib/best-effort-autopost': {},
  '@/lib/transaction-source': load(src('lib/transaction-source.ts')),
  '@/lib/format': { toISODate: (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` },
});

/** One phone's small storage, which outlives every start of the app. */
function phone() {
  const items = new Map();
  const broken = { read: false, write: false };
  const calls = { writes: 0 };
  return {
    items, broken, calls,
    saved: () => ([...items.values()].length ? JSON.parse([...items.values()][0]) : null),
    module: { __esModule: true, default: {
      async getItem(key) { if (broken.read) throw new Error('unreadable'); return items.get(key) ?? null; },
      async setItem(key, value) { calls.writes++; if (broken.write) throw new Error('database or disk is full'); items.set(key, value); },
      async removeItem(key) { if (broken.write) throw new Error('database or disk is full'); items.delete(key); },
    } },
  };
}

/** A new JavaScript context of the app on that phone. */
const start = (device, clock = { now: NOW }) => load(src('lib/usage-faults.ts'),
  device ? { '@react-native-async-storage/async-storage': device.module } : {},
  { Date: class extends Date {
    constructor(...args) { super(...(args.length ? args : [clock.now])); }
    static now() { return clock.now; }
  } });

const opened = (store, now = NOW) => usage.applyUsageDelta(store, usage.openedUsage(NOW - 40 * DAY_MS, now, false));
const join = (store, faults, day = TODAY) => usage.applyUsageDelta(store, { day, events: [], faults });
const report = (day) => usage.validateUsageReport({ v: 1, site: 'wafra', platform: 'ios', version: '1.0.9', days: [day] });

test('an error screen and failed saves leave one whole number each a day, beside the ledger, and nothing else', async () => {
  const device = phone();
  const faults = start(device);
  faults.noteErrorScreenShown();
  faults.noteSaveFailed();
  faults.noteSaveFailed();
  assert.deepEqual(plain(await faults.readFaultNotes()), { [TODAY]: { error_screen_shown: 1, save_failed: 2 } });
  assert.deepEqual(device.saved(), { v: 1, days: { [TODAY]: { error_screen_shown: 1, save_failed: 2 } } });
  assert.equal(device.items.size, 1);
  // The ledger's erase and its legacy migration own every key under this name.
  assert.ok(![...device.items.keys()][0].startsWith('wafra/state'));
});

test('one start shows the error screen once; the next start can show it again', async () => {
  const device = phone();
  const crashed = start(device);
  crashed.noteErrorScreenShown();
  crashed.noteErrorScreenShown();
  await crashed.readFaultNotes();
  const again = start(device);
  again.noteErrorScreenShown();
  assert.deepEqual(plain(await again.readFaultNotes()), { [TODAY]: { error_screen_shown: 2 } });
});

test('a phone that fails every save counts at most ten a day, and stops writing once it has', async () => {
  const device = phone();
  const faults = start(device);
  for (let i = 0; i < 40; i++) faults.noteSaveFailed();
  assert.deepEqual(plain(await faults.readFaultNotes()), { [TODAY]: { save_failed: 10 } });
  assert.equal(device.calls.writes, 10);
});

test('marks last a week, by the local calendar', async () => {
  const device = phone(), clock = { now: NOW };
  const faults = start(device, clock);
  faults.noteSaveFailed();
  await faults.readFaultNotes();
  clock.now = NOW + 6 * DAY_MS;
  assert.deepEqual(plain(await faults.readFaultNotes()), { [TODAY]: { save_failed: 1 } });
  clock.now = NOW + 7 * DAY_MS;
  assert.deepEqual(plain(await faults.readFaultNotes()), {});
  assert.equal(device.items.size, 0, 'an old mark is deleted, not just ignored');
});

test('the storage recorder marks one failed save per error, whichever step met it first', () => {
  let saves = 0;
  const diagnostics = load(src('lib/storage-diagnostics.ts'), {
    '@/lib/usage-faults': { noteSaveFailed: () => { saves++; } },
  }, { console: { warn() {} } });
  // One failed save crosses the open, the write and the store's own catch.
  const full = new Error('database or disk is full');
  const inner = diagnostics.recordStorageFailure('sqlite-open', full);
  assert.equal(saves, 0, 'opening is not saving');
  assert.equal(diagnostics.recordStorageFailure('write', full), inner);
  assert.equal(diagnostics.recordStorageFailure('write', full), inner);
  assert.equal(saves, 1);
  diagnostics.recordStorageFailure('write', new Error('database is locked'));
  assert.equal(saves, 2, 'the next failed save is another one');
  for (const op of ['read', 'state-read', 'remove', 'destroy', 'destroy:sqlite', 'migrate', 'rollback']) {
    diagnostics.recordStorageFailure(op, new Error(op));
  }
  assert.equal(saves, 2, 'only saves are counted');
  diagnostics.recordStorageFailure('write', 'no error object');
  assert.equal(saves, 3);
});

test('a mark that cannot be left never disturbs the caller', async () => {
  // The error screen may be up because a native module is missing.
  const bare = start(null);
  bare.noteErrorScreenShown();
  bare.noteSaveFailed();
  assert.deepEqual(plain(await bare.readFaultNotes()), {});
  await bare.allowFaultNotes(false);
  await bare.clearFaultNotes();
  const diagnostics = load(src('lib/storage-diagnostics.ts'), {
    '@/lib/usage-faults': { noteSaveFailed: () => { throw new Error('broken'); } },
  }, { console: { warn() {} } });
  assert.equal(diagnostics.recordStorageFailure('write', new Error('database is locked')).category, 'locked');
});

test('a full disk also refuses the mark: it is kept in memory and written when there is room', async () => {
  const device = phone();
  const faults = start(device);
  device.broken.write = true;
  faults.noteSaveFailed();
  faults.noteSaveFailed();
  assert.deepEqual(plain(await faults.readFaultNotes()), {});
  assert.equal(device.items.size, 0);
  device.broken.write = false;
  assert.deepEqual(plain(await faults.readFaultNotes()), { [TODAY]: { save_failed: 2 } });
  device.broken.read = true;
  faults.noteSaveFailed();
  assert.deepEqual(plain(await faults.readFaultNotes()), {});
  device.broken.read = false;
  assert.deepEqual(plain(await faults.readFaultNotes()), { [TODAY]: { save_failed: 3 } });
});

test('a damaged mark is no mark', async () => {
  for (const damaged of ['{', 'null', '[]', '7', '{"v":1}', '{"v":1,"days":3}', `{"v":1,"days":{"${TODAY}":4}}`,
    `{"v":1,"days":{"${TODAY}":{"save_failed":-2,"error_screen_shown":1.5,"merchant":3}}}`,
    '{"v":1,"days":{"yesterday":{"save_failed":2},"2031-01-01":{"save_failed":2}}}']) {
    const device = phone();
    const faults = start(device);
    faults.noteSaveFailed();
    await faults.readFaultNotes();
    device.items.set([...device.items.keys()][0], damaged);
    assert.deepEqual(plain(await faults.readFaultNotes()), {}, damaged);
    faults.noteSaveFailed();
    assert.deepEqual(plain(await faults.readFaultNotes()), { [TODAY]: { save_failed: 1 } }, damaged);
  }
});

test('while counting is off nothing is marked, even by a background save in a new start', async () => {
  const device = phone();
  const faults = start(device);
  faults.noteSaveFailed();
  await faults.allowFaultNotes(false);
  assert.deepEqual(device.saved(), { v: 1, off: true }, 'the marks went with the choice');
  faults.noteErrorScreenShown();
  const background = start(device);
  background.noteSaveFailed();
  background.noteErrorScreenShown();
  assert.deepEqual(plain(await background.readFaultNotes()), {});
  assert.deepEqual(device.saved(), { v: 1, off: true });
  // On again: from nothing.
  await background.allowFaultNotes(true);
  assert.equal(device.items.size, 0);
  background.noteSaveFailed();
  assert.deepEqual(plain(await background.readFaultNotes()), { [TODAY]: { save_failed: 1 } });
  await background.allowFaultNotes(true);
  assert.deepEqual(plain(await background.readFaultNotes()), { [TODAY]: { save_failed: 1 } }, 'saying yes again keeps the marks');
});

test('erasing all data deletes the marks and keeps an opt-out', async () => {
  const device = phone();
  const faults = start(device);
  faults.noteSaveFailed();
  await faults.clearFaultNotes();
  assert.equal(device.items.size, 0);
  assert.deepEqual(plain(await faults.readFaultNotes()), {});
  await faults.allowFaultNotes(false);
  await faults.clearFaultNotes();
  assert.deepEqual(device.saved(), { v: 1, off: true });
  // After the erase, beside the widget copy; it can never fail the erase.
  const store = read('src/lib/store.tsx');
  const from = store.indexOf('const afterErase = async () => {');
  const afterErase = store.slice(from, store.indexOf('if (saveTimer.current) {', from));
  assert.match(afterErase, /import\('@\/lib\/usage-faults'\)[\s\S]{0,60}clearFaultNotes\(\)[\s\S]{0,20}\.catch\(\(\) => \{\}\)/);
});

test('a healthy start adds the marks to the day it opens, once', () => {
  const marks = { '2026-12-21': { save_failed: 3 }, [TODAY]: { error_screen_shown: 1, save_failed: 2 } };
  let store = join(opened(undefined), marks);
  assert.equal(store.activity[TODAY].error_screen_shown, 1);
  assert.equal(store.activity[TODAY].save_failed, 5);
  assert.equal(store.activity[TODAY].opened, 1);
  // Read again, after a restart, and after the upload: the same marks add nothing.
  assert.equal(join(store, marks), store);
  store = usage.normalizeUsageCountsStore(plain(store));
  assert.equal(join(store, marks), store);
  const staged = usage.stageProgress(store, TODAY, FIRST, '1.0.9');
  assert.deepEqual(plain(report(staged.pendingProgress).days[0]), { day: TODAY, batch: FIRST, rows: [], activity: {
    opened: 1, installAge: 'd31_90', checkout_coverage: 1, weekly_active: 1, error_screen_shown: 1, save_failed: 5,
  } });
  const sent = usage.finishProgress(staged, FIRST);
  assert.equal(join(sent, marks), sent);
  const next = opened(sent, NOW + DAY_MS);
  assert.equal(join(next, marks, TOMORROW), next);
  // One more failed save the same evening is one more, not all of them again.
  const more = join(next, { ...marks, [TODAY]: { error_screen_shown: 1, save_failed: 3 } }, TOMORROW);
  assert.equal(more.activity[TOMORROW].save_failed, 1);
  assert.equal(more.activity[TOMORROW].error_screen_shown, undefined);
});

test('counts that never reached the disk leave the marks to be counted next time', () => {
  const marks = { [TODAY]: { save_failed: 2 } };
  const saved = opened(undefined);
  assert.equal(join(saved, marks).activity[TODAY].save_failed, 2);
  // The app closed before that was saved: the ledger still holds `saved`.
  const restarted = usage.normalizeUsageCountsStore(plain(saved));
  assert.equal(join(restarted, marks).activity[TODAY].save_failed, 2);
});

test('a day is never reported with only these counters: they wait for a counter every server version knows', () => {
  const marks = { [TODAY]: { error_screen_shown: 1 } };
  // Nothing recorded yet, and a day whose open has already been sent.
  assert.equal(usage.faultsCanJoin(undefined, TODAY), false);
  const sent = usage.finishProgress(usage.stageProgress(opened(undefined), TODAY, FIRST, '1.0.9'), FIRST);
  assert.equal(usage.faultsCanJoin(sent, TODAY), false);
  assert.equal(join(sent, marks), sent);
  assert.equal(usage.hasProgress(sent, TODAY), false);
  // A Pro screen or an entry later that day is not enough: an older server may know neither alone.
  const paywall = usage.applyUsageDelta(sent, { day: TODAY, events: [], activity: { paywall_screen: 1, tx_manual: 1 } });
  assert.equal(join(paywall, marks), paywall);
  // The next day's open takes them.
  const next = opened(sent, NOW + DAY_MS);
  assert.equal(usage.faultsCanJoin(next, TOMORROW), true);
  assert.equal(join(next, marks, TOMORROW).activity[TOMORROW].error_screen_shown, 1);
  // So does an onboarding step the same day: someone who hit the error screen while setting up may not return tomorrow.
  const resumed = usage.applyUsageDelta(sent, usage.funnelUsage('onboarding_privacy_seen', NOW));
  const joined = join(resumed, marks);
  const staged = usage.stageProgress(joined, TODAY, SECOND, '1.0.9');
  assert.deepEqual(plain(report(staged.pendingProgress).days[0]), { day: TODAY, batch: SECOND, rows: [], continuation: true,
    activity: { onboarding_privacy_seen: 1, error_screen_shown: 1 } });
  // An open that was never sent early leaves with the finished day instead.
  const finished = usage.stampUsageAttempt(join(opened(undefined), marks), NOW + DAY_MS, { [TODAY]: THIRD });
  assert.equal(usage.buildUsageReport(finished, [TODAY], 'ios', '1.0.9').days[0].activity.error_screen_shown, 1);
});

test('the last gate refuses a day of only these counters, and a stored one drops them', () => {
  assert.equal(report({ day: TODAY, batch: FIRST, rows: [], activity: { save_failed: 1 } }), null);
  assert.equal(report({ day: TODAY, batch: FIRST, rows: [], activity: { save_failed: 1, tx_manual: 1 } }), null);
  assert.equal(report({ day: TODAY, batch: FIRST, rows: [], activity: { opened: 1, installAge: 'd1', save_failed: 1.5 } }), null);
  assert.ok(report({ day: TODAY, batch: FIRST, rows: [], activity: { opened: 1, installAge: 'd1', save_failed: 1 } }));
  const stored = usage.normalizeUsageCountsStore({ v: 1, activity: { [TODAY]: { save_failed: 2, tx_manual: 1 } } });
  assert.deepEqual(plain(stored.activity), { [TODAY]: { tx_manual: 1 } });
  // Nothing else in the app can add them: only the marks do.
  const forced = usage.applyUsageDelta(opened(undefined), { day: TODAY, events: [], activity: { save_failed: 4, tx_manual: 1 } });
  assert.equal(forced.activity[TODAY].save_failed, undefined);
  assert.equal(forced.activity[TODAY].tx_manual, 1);
});

test('what was counted is remembered on the phone only, and a damaged memory is dropped', () => {
  const store = join(opened(undefined), { [TODAY]: { save_failed: 2 } });
  assert.deepEqual(plain(store.faults), { [TODAY]: { save_failed: 2 } });
  const staged = usage.stageProgress(store, TODAY, FIRST, '1.0.9');
  assert.ok(!('faults' in report(staged.pendingProgress).days[0]));
  assert.deepEqual(plain(usage.normalizeUsageCountsStore({ v: 1, faults: {
    [TODAY]: { save_failed: 2, error_screen_shown: -1, note: 'text' }, yesterday: { save_failed: 1 }, '2026-12-21': 'x',
  } }).faults), { [TODAY]: { save_failed: 2 } });
  assert.equal(usage.normalizeUsageCountsStore({ v: 1 }).faults, undefined);
  // Turning sharing off deletes the marks, so what was taken from them goes too.
  assert.equal(usage.clearedUsageCounts(store).faults, undefined);
  // So does a day whose marks are over a week old and gone.
  const later = join(opened(store, NOW + 9 * DAY_MS), { '2026-12-31': { error_screen_shown: 1 } }, '2026-12-31');
  assert.deepEqual(plain(later.faults), { '2026-12-31': { error_screen_shown: 1 } });
  // A mark that shrank (another app start wrote less) takes nothing back.
  const shrunk = join(store, { [TODAY]: { save_failed: 1, error_screen_shown: 1 } });
  assert.deepEqual(plain(shrunk.faults), { [TODAY]: { save_failed: 2, error_screen_shown: 1 } });
  assert.equal(shrunk.activity[TODAY].save_failed, 2);
});

/** The app's own hook over a small store, with the marks of `device`. */
async function app(device, { state = {}, hydrationFailed = false, active = true } = {}) {
  const faults = start(device);
  const listeners = new Set();
  const box = { state: { hydrated: true, trialStartTs: NOW - 40 * DAY_MS, ...state }, hydrationFailed, active };
  const actions = {
    recordUsageCounts(delta) {
      const usageCounts = usage.recordedUsage(box.state, delta);
      if (usageCounts && usageCounts !== box.state.usageCounts) set({ usageCounts });
    },
    updateUsageProgress() {}, ensureDurable: async () => {}, getStateSnapshot: () => box.state,
  };
  const set = (patch) => { box.state = { ...box.state, ...patch }; for (const listener of [...listeners]) listener(); };
  const { useUsageActivity } = load(src('hooks/use-usage-counts.ts'), {
    react: React,
    'react-native': { Platform: { OS: 'ios' } },
    'expo-constants': { __esModule: true, default: { expoConfig: { version: '1.0.9' } } },
    'expo-crypto': {}, 'expo/fetch': { fetch: async () => { throw new Error('no network here'); } },
    '@/hooks/use-app-active': { useAppActive: () => box.active },
    '@/lib/growth-funnel': { addGrowthEventSink: () => () => {} },
    '@/lib/purchases': { isProActive: () => false },
    '@/lib/store': { useStore: () => { throw new Error('the root must not follow the whole store'); },
      useStoreSelector(selector) {
        const [, draw] = React.useReducer((n) => n + 1, 0);
        React.useEffect(() => { listeners.add(draw); return () => listeners.delete(draw); }, []);
        return selector({ state: box.state, hydrationFailed: box.hydrationFailed, ...actions });
      } },
    '@/lib/usage-counts': { ...usage, usageDay: () => TODAY, usageCountsBuild: () => true },
    '@/lib/usage-faults': faults,
  }, { Date: class extends Date { static now() { return NOW; } } });
  const Root = () => { useUsageActivity(); return null; };
  let renderer;
  const settle = async () => { for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve)); };
  await React.act(async () => { renderer = TestRenderer.create(React.createElement(Root)); await settle(); });
  return {
    box, faults,
    set: (patch) => React.act(async () => { set(patch); await settle(); }),
    close: () => React.act(async () => renderer.unmount()),
  };
}

test('the app root adds yesterday\'s marks to today\'s open', async () => {
  const device = phone();
  const broken = start(device);
  broken.noteErrorScreenShown();
  broken.noteSaveFailed();
  await broken.readFaultNotes();
  const healthy = await app(device);
  assert.equal(healthy.box.state.usageCounts.activity[TODAY].opened, 1);
  assert.equal(healthy.box.state.usageCounts.activity[TODAY].error_screen_shown, 1);
  assert.equal(healthy.box.state.usageCounts.activity[TODAY].save_failed, 1);
  // Another start the same day, over the saved counts, adds nothing.
  const saved = plain(healthy.box.state.usageCounts);
  await healthy.close();
  const again = await app(device, { state: { usageCounts: usage.normalizeUsageCountsStore(saved) } });
  assert.deepEqual(plain(again.box.state.usageCounts), saved);
  await again.close();
});

test('the app root deletes the marks while counting is off, and leaves them alone until it knows', async () => {
  for (const state of [{ shareUsageCounts: false }, { privateMode: true }]) {
    const device = phone();
    start(device).noteSaveFailed();
    const running = await app(device, { state });
    assert.deepEqual(device.saved(), { v: 1, off: true }, JSON.stringify(state));
    assert.equal(running.box.state.usageCounts, undefined);
    // Back on: later marks are counted again.
    await running.set({ shareUsageCounts: true, privateMode: false });
    assert.equal(device.items.size, 0);
    await running.close();
  }
  // Still loading, or a ledger that could not be read: the choice is not known, so nothing is touched.
  for (const options of [{ state: { hydrated: false } }, { hydrationFailed: true }]) {
    const device = phone();
    const before = start(device);
    before.noteSaveFailed();
    await before.readFaultNotes();
    const running = await app(device, options);
    assert.deepEqual(device.saved(), { v: 1, days: { [TODAY]: { save_failed: 1 } } }, JSON.stringify(options));
    assert.equal(running.box.state.usageCounts?.activity[TODAY]?.save_failed, undefined);
    await running.close();
  }
});

test('the marks load nothing when the module loads: the error screen may be up because an import broke', () => {
  const source = read('src/lib/usage-faults.ts');
  assert.deepEqual([...source.matchAll(/^import (?!type )[^\n]*/gm)].map(String), []);
  assert.match(read('src/lib/storage-diagnostics.ts'), /import \{ noteSaveFailed \} from '@\/lib\/usage-faults';/);
});
