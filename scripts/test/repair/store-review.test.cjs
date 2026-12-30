'use strict';
// The OS rating prompt (Google Play In-App Review, the App Store review
// request) through expo-store-review. Asked only after a good moment (a
// statement import that added rows, a recap that went well, or Home settled
// while capture works or last month's limits held), from
// someone who has used the app on three separate days and has ten rows;
// at most once per app version, once every 120 days and three times in all;
// never behind App Lock, in the background, without the native prompt, or from
// onboarding, the paywall, Review, an error or a purchase.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load-typescript.cjs');

const root = path.resolve(__dirname, '../../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const SOURCE = path.join(root, 'src/lib/store-review.ts');
const DAY = 86_400_000;
// Values built inside the module's VM context compare by shape, not realm.
const plain = (value) => JSON.parse(JSON.stringify(value));
const KEY = 'wafra/ui/store-review/v1';
const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function harness({ platform = 'android', appState = 'active', version = '1.0.1', available = true, stored = null,
  getFails = false, setFails = false, importFails = false, requestFails = false } = {}) {
  const storage = new Map(stored === null ? [] : [[KEY, JSON.stringify(stored)]]);
  const calls = { requestReview: 0, isAvailable: 0, hasAction: 0, listeners: [] };
  const appStateModule = {
    currentState: appState,
    addEventListener(event, listener) { calls.listeners.push(listener); return { remove() {} }; },
  };
  const storeReview = {
    isAvailableAsync: async () => { calls.isAvailable += 1; return available; },
    hasAction: async () => { calls.hasAction += 1; return true; },
    requestReview: async () => { calls.requestReview += 1; if (requestFails) throw new Error('ReviewManager task failed'); },
  };
  const mod = load(SOURCE, {
    '@react-native-async-storage/async-storage': { __esModule: true, default: {
      getItem: async (key) => { if (getFails) throw new Error('read'); return storage.has(key) ? storage.get(key) : null; },
      setItem: async (key, value) => { if (setFails) throw new Error('write'); storage.set(key, value); },
    } },
    'expo-constants': { __esModule: true, default: { expoConfig: { version } } },
    'react-native': { AppState: appStateModule, Platform: { OS: platform } },
    // The real day arithmetic (format.ts), from the suite's compiled build.
    '@/lib/format': { toISODate: isoDate, daysBetweenISO: require('../build/format.js').daysBetweenISO },
    get 'expo-store-review'() {
      if (importFails) throw new Error("Cannot find native module 'ExpoStoreReview'");
      return storeReview;
    },
  });
  const memory = () => (storage.has(KEY) ? JSON.parse(storage.get(KEY)) : null);
  return { mod, calls, storage, memory, appState: appStateModule };
}

const pure = harness().mod;
const ready = { useDays: ['2026-11-01', '2026-11-05', '2026-11-09'], requests: [] };
const okInput = { onboarded: true, ledgerRows: 40, privacyGateCleared: true };

// ── Throttle ──────────────────────────────────────────────────────────────
test('the throttle allows a first request and then at most one per app version', () => {
  const now = Date.UTC(2026, 10, 27);
  assert.equal(pure.storeReviewThrottleAllows({ useDays: [], requests: [] }, '1.0.1', now), true);
  const once = { useDays: [], requests: [{ at: now - 400 * DAY, version: '1.0.1' }] };
  assert.equal(pure.storeReviewThrottleAllows(once, '1.0.1', now), false, 'never twice from one version, however long ago');
  assert.equal(pure.storeReviewThrottleAllows(once, '1.0.2', now), true);
});

test('the throttle keeps 120 days between requests, across versions', () => {
  const at = Date.UTC(2026, 0, 1);
  const memory = { useDays: [], requests: [{ at, version: '1.0.1' }] };
  assert.equal(pure.STORE_REVIEW_MIN_GAP_DAYS, 120);
  assert.equal(pure.storeReviewThrottleAllows(memory, '1.0.2', at + 119 * DAY), false);
  assert.equal(pure.storeReviewThrottleAllows(memory, '1.0.2', at + 120 * DAY - 1), false);
  assert.equal(pure.storeReviewThrottleAllows(memory, '1.0.2', at + 120 * DAY), true);
  // The newest request is the one measured from, whatever the stored order.
  const two = { useDays: [], requests: [{ at: at + 200 * DAY, version: '1.0.2' }, { at, version: '1.0.1' }] };
  assert.equal(pure.storeReviewThrottleAllows(two, '1.0.3', at + 250 * DAY), false);
});

test('the throttle never allows a fourth request, and fails closed when the clock went back', () => {
  const at = Date.UTC(2026, 0, 1);
  const three = { useDays: [], requests: [
    { at, version: '1.0.1' }, { at: at + 130 * DAY, version: '1.0.2' }, { at: at + 260 * DAY, version: '1.0.3' }] };
  assert.equal(pure.STORE_REVIEW_MAX_REQUESTS, 3);
  assert.equal(pure.storeReviewThrottleAllows(three, '9.9.9', at + 5000 * DAY), false);
  const one = { useDays: [], requests: [{ at, version: '1.0.1' }] };
  assert.equal(pure.storeReviewThrottleAllows(one, '1.0.2', at - DAY), false, 'a clock set back cannot prove the gap');
});

test('a stored memory is cleaned, and days of use are distinct and capped at the minimum', () => {
  assert.deepEqual(plain(pure.readStoreReviewMemory(null)), { useDays: [], requests: [] });
  assert.deepEqual(plain(pure.readStoreReviewMemory({ useDays: ['2026-11-01', '2026-11-01', 'x', 7], requests: [
    { at: 5, version: '1.0.1' }, { at: 'x', version: '1.0.1' }, { at: Number.NaN, version: '1' }, { at: 6 }, null] })),
  { useDays: ['2026-11-01'], requests: [{ at: 5, version: '1.0.1' }] });
  let memory = { useDays: [], requests: [] };
  memory = pure.withUseDay(memory, '2026-11-01');
  const same = pure.withUseDay(memory, '2026-11-01');
  assert.equal(same, memory, 'the same day twice is one day');
  assert.equal(pure.withUseDay(memory, 'not-a-day'), memory);
  memory = pure.withUseDay(pure.withUseDay(memory, '2026-11-02'), '2026-11-03');
  assert.deepEqual(plain(memory.useDays), ['2026-11-01', '2026-11-02', '2026-11-03']);
  assert.equal(pure.withUseDay(memory, '2026-11-04'), memory, 'nothing more is written once the minimum is met');
});

// ── Eligibility ───────────────────────────────────────────────────────────
test('only an onboarded person with three days of use and ten rows, in the foreground and unlocked, is eligible', () => {
  const ok = { onboarded: true, ledgerRows: 10, useDays: 3, privacyGateCleared: true, active: true };
  assert.equal(pure.STORE_REVIEW_MIN_USE_DAYS, 3);
  assert.equal(pure.STORE_REVIEW_MIN_ROWS, 10);
  assert.equal(pure.storeReviewEligible(ok), true);
  for (const [patch, why] of [
    [{ onboarded: false }, 'during onboarding'],
    [{ ledgerRows: 9 }, 'fewer than ten rows'],
    [{ useDays: 2 }, 'fewer than three days of use'],
    [{ useDays: 1 }, 'first launch'],
    [{ privacyGateCleared: false }, 'behind App Lock'],
    [{ active: false }, 'in the background'],
  ]) assert.equal(pure.storeReviewEligible({ ...ok, ...patch }), false, why);
});

test('a recap is a good moment only for a closed period that cost less than the one before', () => {
  const closed = { to: '2026-10-31', previousSpendFils: 500_00, spendChangeFils: -40_00 };
  assert.equal(pure.recapWentWell(closed, '2026-11-27'), true);
  assert.equal(pure.recapWentWell({ ...closed, to: '2026-11-30' }, '2026-11-27'), false, 'the period is not over');
  assert.equal(pure.recapWentWell({ ...closed, to: '2026-11-27' }, '2026-11-27'), false, 'it ends today');
  assert.equal(pure.recapWentWell({ ...closed, spendChangeFils: 0 }, '2026-11-27'), false, 'the same as before');
  assert.equal(pure.recapWentWell({ ...closed, spendChangeFils: 10_00 }, '2026-11-27'), false, 'more than before');
  assert.equal(pure.recapWentWell({ ...closed, previousSpendFils: 0 }, '2026-11-27'), false, 'nothing to compare with');
  assert.equal(pure.recapWentWell({ ...closed, previousSpendFils: null, spendChangeFils: null }, '2026-11-27'), false);
});

test('capture is a good moment only while it is set up, not stopped, and recorded three entries this week', () => {
  const now = Date.UTC(2026, 11, 13, 9);
  const week = [now - 1 * DAY, now - 3 * DAY, now - 6 * DAY];
  const ok = { captureSetUp: true, captureStopped: false, captureTimes: week, nowMs: now };
  assert.equal(pure.STORE_REVIEW_MIN_RECENT_CAPTURES, 3);
  assert.equal(pure.STORE_REVIEW_CAPTURE_WINDOW_DAYS, 7);
  assert.equal(pure.captureWentWell(ok), true);
  for (const [patch, why] of [
    [{ captureSetUp: false }, 'capture not set up (off, paused, iPhone automation missing)'],
    [{ captureStopped: true }, 'Home says capture stopped'],
    [{ captureTimes: week.slice(0, 2) }, 'two captures this week'],
    [{ captureTimes: [now - DAY, now - 2 * DAY, now - 8 * DAY] }, 'the third is older than a week'],
    [{ captureTimes: [] }, 'nothing captured'],
    [{ captureTimes: [now + 2 * DAY, now + 3 * DAY, now - DAY] }, 'a clock skewed into the future is not evidence'],
    [{ nowMs: Number.NaN }, 'no clock'],
  ]) assert.equal(pure.captureWentWell({ ...ok, ...patch }), false, why);
  // A row with no clock counts at noon of its local date, later today.
  assert.equal(pure.captureWentWell({ ...ok, captureTimes: [now + 3 * 3_600_000, now - DAY, now - 2 * DAY] }), true);
});

test('a closed month is a good moment only when every limit held, with spending, in the first week after it, for someone who had Wafra all month', () => {
  const rows = [
    { category: 'dining', spentFils: 400_00, limitFils: 500_00 },
    { category: 'shopping', spentFils: 500_00, limitFils: 500_00 },
    { category: 'rent', spentFils: 5_000_00, limitFils: null },
  ];
  const dec = { firstUseISO: '2026-10-20', closedStartISO: '2026-11-01', startISO: '2026-12-01', todayISO: '2026-12-01' };
  const kept = (dates, list = rows) => pure.limitsKeptLastMonth(list, { ...dec, ...dates });
  assert.equal(pure.STORE_REVIEW_LIMITS_FRESH_DAYS, 7);
  assert.equal(kept({}), true, 'the day the month closed');
  assert.equal(kept({ todayISO: '2026-12-07' }), true);
  assert.equal(kept({ todayISO: '2026-12-08' }), false, 'old news after a week');
  assert.equal(kept({ startISO: '2026-12-25', todayISO: '2026-12-24' }), false, 'the new month has not started');
  assert.equal(kept({ closedStartISO: '2026-10-25', startISO: '2026-11-25', todayISO: '2026-12-01' }), true, 'a salary-day month');
  assert.equal(kept({ closedStartISO: '2026-11-28', startISO: '2026-12-28', todayISO: '2027-01-03' }), true, 'across a year end');
  assert.equal(kept({ firstUseISO: '2026-11-01' }), true, 'Wafra from the month’s first day');
  assert.equal(kept({ firstUseISO: '2026-11-28' }), false, 'installed at the end of the month: it saw three days of it');
  assert.equal(kept({}, [...rows, { category: 'transport', spentFils: 300_01, limitFils: 300_00 }]), false, 'one limit over');
  assert.equal(kept({}, [rows[2]]), false, 'no limits set');
  assert.equal(kept({}, rows.map((row) => ({ ...row, spentFils: 0 }))), false,
    'nothing spent under a limit is not a month that went well');
  for (const key of ['firstUseISO', 'closedStartISO', 'startISO', 'todayISO']) {
    assert.equal(kept({ [key]: 'x' }), false, `malformed ${key}`);
    assert.equal(kept({ [key]: '' }), false, `empty ${key}`);
  }
});

// ── The request itself ────────────────────────────────────────────────────
test('a due request asks the OS once, is counted before it is made, and is not repeated in the same version', async () => {
  const h = harness({ stored: ready });
  assert.equal(await h.mod.requestStoreReviewIfDue(okInput), true);
  assert.equal(h.calls.requestReview, 1);
  assert.equal(h.calls.isAvailable, 1, 'guarded by isAvailableAsync');
  assert.equal(h.calls.hasAction, 0, 'hasAction would be true for a store URL and open the store page instead');
  assert.equal(h.memory().requests.length, 1);
  assert.equal(h.memory().requests[0].version, '1.0.1');
  assert.equal(await h.mod.requestStoreReviewIfDue(okInput), false);
  assert.equal(h.calls.requestReview, 1);
});

test('no request on first launch, while locked, in the background, below the row minimum or before onboarding', async () => {
  for (const [options, input, why] of [
    [{ stored: null }, okInput, 'first launch: no days of use yet'],
    [{ stored: { ...ready, useDays: ready.useDays.slice(0, 2) } }, okInput, 'two days of use'],
    [{ stored: ready }, { ...okInput, privacyGateCleared: false }, 'App Lock is up'],
    [{ stored: ready, appState: 'background' }, okInput, 'background'],
    [{ stored: ready, appState: 'inactive' }, okInput, 'inactive'],
    [{ stored: ready }, { ...okInput, ledgerRows: 9 }, 'nine rows'],
    [{ stored: ready }, { ...okInput, onboarded: false }, 'onboarding'],
  ]) {
    const h = harness(options);
    assert.equal(await h.mod.requestStoreReviewIfDue(input), false, why);
    assert.equal(h.calls.requestReview, 0, why);
    assert.equal(h.memory()?.requests.length ?? 0, 0, `${why}: nothing counted`);
  }
});

test('never throws and never asks when the prompt is unavailable (web, Expo Go, no Play Store, TestFlight, no native module)', async () => {
  for (const [options, why] of [
    [{ platform: 'web' }, 'web'],
    [{ available: false }, 'isAvailableAsync false'],
    [{ importFails: true }, 'native module missing'],
    [{ getFails: true }, 'memory unreadable'],
    [{ setFails: true }, 'memory unwritable: an uncounted request is never made'],
  ]) {
    const h = harness({ stored: ready, ...options });
    assert.equal(await h.mod.requestStoreReviewIfDue(okInput), false, why);
    assert.equal(h.calls.requestReview, 0, why);
  }
  const failing = harness({ stored: ready, requestFails: true });
  assert.equal(await failing.mod.requestStoreReviewIfDue(okInput), false, 'a failed native task resolves');
  assert.equal(failing.memory().requests.length, 1, 'and still counts: the OS may have shown it');
});

test('the app coming to the foreground records the day of use, once a day', async () => {
  const h = harness();
  const stop = h.mod.startStoreReviewUseDays();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(h.memory().useDays, [isoDate(new Date())]);
  assert.equal(h.calls.listeners.length, 1);
  h.calls.listeners[0]('active');
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(h.memory().useDays, [isoDate(new Date())]);
  stop();
  const web = harness({ platform: 'web' });
  web.mod.startStoreReviewUseDays()();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(web.memory(), null);
  assert.equal(web.calls.listeners.length, 0);
});

// ── Call sites ────────────────────────────────────────────────────────────
function sourceFiles(dir) {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sourceFiles(rel);
    return /\.(ts|tsx)$/.test(entry.name) ? [rel] : [];
  });
}

test('the prompt is reachable only from statement import, the finished recap and settled Home, never from an excluded screen', () => {
  const files = [...sourceFiles('src'), ...sourceFiles('modules')];
  const importers = files.filter((rel) => /from '@\/lib\/store-review'/.test(read(rel))).sort();
  assert.deepEqual(importers, ['src/app/recap.tsx', 'src/components/app-root-layout.tsx', 'src/components/supplement-imports.tsx',
    'src/screens/journal-home-screen.tsx']);
  const requesters = files.filter((rel) => rel !== 'src/lib/store-review.ts' && /requestStoreReviewIfDue\(/.test(read(rel))).sort();
  assert.deepEqual(requesters, ['src/app/recap.tsx', 'src/components/supplement-imports.tsx', 'src/screens/journal-home-screen.tsx']);
  assert.doesNotMatch(read('src/components/app-root-layout.tsx'), /requestStoreReviewIfDue/, 'the root only counts days of use');
  const native = files.filter((rel) => /expo-store-review/.test(read(rel)));
  assert.deepEqual(native, ['src/lib/store-review.ts'], 'expo-store-review is used through the one module');
  const module = read('src/lib/store-review.ts');
  assert.doesNotMatch(module, /from 'expo-store-review'/, 'loaded lazily, so a missing native module cannot break startup');
  assert.match(module, /await import\('expo-store-review'\)/);
  // The screens the prompt must never appear from, named so a move is noticed.
  const excluded = files.filter((rel) => /(^src\/components\/onboarding\/|onboarding-gate|superwall|\/pro[-./]|src\/components\/pro\/|paywall|review-alerts|review-transfers|lock-gate|app-lock|purchases|billing|complimentary|founder|import-sms|settings-data)/.test(rel));
  assert.ok(excluded.length >= 10, `the exclusion pattern still matches the excluded screens (${excluded.length})`);
  for (const rel of excluded) assert.doesNotMatch(read(rel), /store-review|requestReview/, rel);
});

test('statement import asks only after it added rows, outside setup, with no error, filing or password step left', () => {
  const source = read('src/components/supplement-imports.tsx');
  assert.match(source, /const fromSetup = !!onboarding \|\| !!preview;/);
  assert.match(source, /if \(imported > 0 && !fromSetup\) importAddedRowsRef\.current = true;\n\s+setError\(null\);\n\s+setStatus\([^\n]+\n\s+committed\(\);\n\s+return true;/,
    'set only on the completed-and-durable path, before the result is shown');
  const effect = /useEffect\(\(\) => \{\n\s+if \(!importAddedRowsRef\.current \|\| busy !== null \|\| error !== null \|\| pendingPdfs\.length > 0\) return;\n\s+importAddedRowsRef\.current = false;[\s\S]*?requestStoreReviewIfDue\(\{ onboarded: ledger\.onboarded, ledgerRows: ledger\.transactions\.length,\n\s+privacyGateCleared: privacyGateRef\.current \}\);\n\s+\}, \[busy, error, getStateSnapshot, pendingPdfs\.length, status, summary\]\);/;
  assert.match(source, effect);
  assert.equal((source.match(/requestStoreReviewIfDue\(/g) ?? []).length, 1);
});

test('the recap asks only from Done on the last card, for a period that went well', () => {
  const screen = read('src/app/recap.tsx');
  assert.match(screen, /const finished = \(\) => \{\n\s+router\.back\(\);\n\s+if \(!recapWentWell\(snapshot, toISODate\(new Date\(\)\)\)\) return;\n\s+void requestStoreReviewIfDue\(\{ onboarded: state\.onboarded, ledgerRows: state\.transactions\.length, privacyGateCleared \}\);/);
  assert.match(screen, /onClose=\{\(\) => router\.back\(\)\} onDone=\{finished\}/, 'closing early (the X) never asks');
  assert.equal((screen.match(/requestStoreReviewIfDue\(/g) ?? []).length, 1);
  const story = read('src/components/recap/recap-story.tsx');
  assert.match(story, /onClose, onDone = onClose \}/);
  assert.match(story, /current === 'final' \? <>[\s\S]*?<EButton testID="recap-done" palette=\{palette\} label=\{w\.done\} onPress=\{onDone\}/);
  assert.equal((story.match(/onPress=\{onDone\}/g) ?? []).length, 1, 'only the final Done button may ask');
  assert.match(story, /testID="recap-replay"[^>]*onPress=\{replay\}/, 'replay does not ask');
  assert.match(story, /action=\{\{ icon: 'close', label: w\.close, onPress: onClose,/);
});

test('Home asks only once settled with nothing that needs the person, and only for capture working or limits kept', () => {
  const screen = read('src/screens/journal-home-screen.tsx');
  assert.match(screen, /const firstDays = moneyPicture !== null \|\| history !== null \|\| offerPast;/);
  assert.match(screen, /const needsPerson = trackingNeed !== null \|\| earliestOverdueCard\(payments\) !== null\n\s+\|\| \(pendingTransfers\?\.questions \?\? 0\) > 0 \|\| limitsOver > 0 \|\| reviewsWaiting > 0;/,
    'the facts a Needs you pill names, whether or not the pill was dismissed');
  assert.match(screen, /const homeSettled = revealReady && state\.hydrated && state\.onboarded && !firstDays && pendingTransfers !== null\n\s+&& !needsPerson && entry === null && spendDetail === null && cardDue === null && recurring === null && !periodOpen && !budgetSheetOpen;/,
    'never behind App Lock, the splash or in the background (revealReady), in the first days or a history import, or with a sheet open');
  assert.match(screen, /const homeNeedsPerson = revealReady && state\.hydrated && state\.onboarded && needsPerson;\n\s+useEffect\(\(\) => \{\n\s+if \(homeNeedsPerson\) reviewMomentDay\.current = projectionDay;/,
    'a day Home showed something needing the person (the paywall\'s paused capture, transfer questions) is skipped');
  const effect = /useFocusEffect\(useCallback\(\(\) => \{\n\s+if \(!homeSettled \|\| reviewMomentDay\.current === projectionDay\) return;\n\s+let timer[^\n]+\n\s+const task = runAfterFirstFrames\(\(\) => \{\n\s+timer = setTimeout\(\(\) => \{\n\s+reviewMomentDay\.current = projectionDay;[\s\S]*?if \(!captureWentWell\(\{ captureSetUp, captureStopped, captureTimes, nowMs: Date\.now\(\) \}\) && !limitsKept\(\)\) return;\n\s+const ledger = getStateSnapshot\(\);\n\s+void requestStoreReviewIfDue\(\{ onboarded: ledger\.onboarded, ledgerRows: ledger\.transactions\.length, privacyGateCleared \}\);\n\s+\}, 4_000\);\n\s+\}\);\n\s+return \(\) => \{\n\s+task\.cancel\(\);\n\s+if \(timer !== null\) clearTimeout\(timer\);/;
  assert.match(screen, effect, 'settled for a moment, once a day, cancelled when Home is left or stops being settled');
  assert.match(screen, /limitsKeptLastMonth\(spendingCategoryRows\(closed, state\.budgets, true\), \{\n\s+firstUseISO: toISODate\(new Date\(state\.trialStartTs\)\), closedStartISO: monthStartISO\(shiftMonthKey\(runningMonth, -1\)\),\n\s+startISO: monthStartISO\(runningMonth\), todayISO: projectionDay,/);
  assert.match(screen, /key: shiftMonthKey\(runningMonth, -1\)/, 'the month that just closed');
  assert.equal((screen.match(/requestStoreReviewIfDue\(/g) ?? []).length, 1);
});

test('no Wafra dialog, copy, reward, analytics or network call comes with the prompt', () => {
  const module = read('src/lib/store-review.ts');
  for (const banned of [/from '@\/lib\/i18n'/, /Alert\b/, /fetch\(/, /trackGrowthEvent|analytics/, /Linking/, /ConfirmSheet|requestConsent/])
    assert.doesNotMatch(module, banned, String(banned));
  assert.ok(module.indexOf('isAvailableAsync()') < module.indexOf('requestReview()'), 'availability is checked first');
});

test('the dependency is the SDK 55 module and needs no config plugin', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.match(pkg.dependencies['expo-store-review'], /^~55\./);
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(lock.packages['node_modules/expo-store-review']?.version.split('.')[0], '55');
  const plugins = JSON.parse(read('app.json')).expo.plugins ?? [];
  assert.ok(!plugins.some((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) === 'expo-store-review'));
});
