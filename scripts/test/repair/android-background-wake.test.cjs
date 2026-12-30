'use strict';

// One bank text or bank-app alert reaching a phone where Wafra is closed.
//
// The scanner, parser, import planner, ledger import, encrypted-ledger layout,
// Play reading and widget figures all run from source. Only the phone itself is
// faked: the native alert queue, the capture window, Play, the widget store and
// the disk.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const loadSource = require('./load-typescript.cjs');
const { createLoader } = require('../../universal-test/load-ts.cjs');

const root = path.resolve(__dirname, '../../..');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const YEARLY = 'wafra_pro_yearly';
const WEEKLY = 'wafra_pro_weekly';

/** The phone the running test is on. The source graph is loaded once and keeps its native modules. */
let phone;
const graph = createLoader();
const reactNative = graph('react-native');
reactNative.Platform.OS = 'android';
reactNative.AppState = { currentState: 'background', addEventListener: () => ({ remove() {} }) };
const nativeModules = {
  NotificationReader: {
    isAvailable: () => true,
    hasSystemAccess: () => true,
    isEnabled: () => phone.windowOpen() && phone.window.notifications,
    isAdmissionActive: () => phone.windowOpen(),
    getAdmissionExpiresAt: () => phone.window.expiresAt,
    async setSourceConfigurationWithGrant(notifications, expiresAt, grant) {
      phone.log.push('window');
      phone.windowWrites.push([notifications, expiresAt, grant]);
      phone.window = { notifications, expiresAt };
      return true;
    },
    async ensureListenerConnected() { phone.reconnects += 1; return phone.reconnect(); },
    // The native queue answers oldest first.
    async getCaptured() { return [...phone.queue].sort((a, b) => a.ts - b.ts); },
    async ackCaptured(ids) {
      phone.log.push('acknowledged');
      phone.acknowledged.push(...ids);
      phone.queue = phone.queue.filter((row) => !ids.includes(row.id));
      return true;
    },
    postImportNotice(title, body) { phone.notices.push([title, body]); return true; },
  },
  SmsReader: {
    async getInboxSms(sinceMs, beforeDateMs) {
      return phone.texts.filter((row) => row.date >= sinceMs && row.date < (beforeDateMs || Infinity))
        .sort((a, b) => b.date - a.date);
    },
    async getReceived() { return []; },
    hasLiveSmsConsent: () => true,
    getInstantAlerts: () => true,
  },
  WafraPlayBilling: {
    querySubscriptions() { phone.log.push('asked Play'); phone.playQuestions += 1; return phone.play(); },
  },
  WafraWidgets: {
    setSnapshot(json) { phone.log.push('widgets'); phone.widgets.push(json); return phone.storeWidgets(json); },
    clearSnapshot() { phone.widgetClears += 1; },
  },
};
graph('expo-modules-core').requireOptionalNativeModule = (name) => nativeModules[name] ?? null;
graph('expo-secure-store').__keychain.items.set('wafra.database.key.v1', 'a5'.repeat(32));
const expoCrypto = graph('expo-crypto');
expoCrypto.CryptoDigestAlgorithm = { SHA256: 'sha256' };
expoCrypto.digestStringAsync = async (_algorithm, text) => createHash('sha256').update(text).digest('hex');
graph('@/lib/ai-alert-reader').createAiAlertReviewSession = () => ({ async read() { return null; } });
const scanner = graph('@/lib/auto-import');
scanner.hasSmsPermission = async () => true;

/** One checked-in file, with everything it does not override loaded from source on first use. */
function currentSource(name, overrides, globals) {
  const file = path.join(root, 'src/lib', `${name}.ts`);
  const dependencies = { ...overrides };
  for (const [, request] of fs.readFileSync(file, 'utf8').matchAll(/(?:from\s+|import\()\s*['"]([^'"]+)['"]/g)) {
    if (!Object.hasOwn(dependencies, request)) {
      Object.defineProperty(dependencies, request, { enumerable: true, get: () => graph(request) });
    }
  }
  return loadSource(file, dependencies, globals);
}
const executor = currentSource('capture-executor', {
  '@/lib/auto-import': scanner,
  '@/lib/relay': {},
  '@/lib/capture': { collectNewMessages() { throw new Error('a wake reads only its own small window'); } },
});

const pad = (value) => String(value).padStart(2, '0');
const localStamp = (at) => {
  const date = new Date(at);
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};
let serial = 0;
/** A card purchase in a bank app Wafra knows: it is recorded without a question. */
const payment = (amount, at, shop = 'TEST MERCHANT') => ({
  id: `wake-payment-alert-${++serial}`, pkg: 'com.adcb.nexgen', appLabel: 'ADCB', title: 'ADCBAlert',
  text: `Credit Card XX7720 was used for AED${amount} on ${localStamp(at)} at ${shop}`,
  ts: at, sourceClass: 'trusted-bank',
});
/** An alert only the person can settle: another currency, from an app Wafra does not know. */
const question = (at, amount = '24.90') => ({
  id: `wake-question-alert-${++serial}`, pkg: 'com.example.unseenbank', appLabel: 'Unseen', title: 'Unseen',
  text: `Card purchase CAD ${amount} at LOCAL CAFE.`,
  ts: at, sourceClass: 'financial-candidate',
});
const paymentText = (amount, at) => ({
  id: ++serial, address: 'ADCBAlert', date: at,
  body: `Your Credit Card XX7720 was used for AED${amount} on ${localStamp(at)} at TEST MERCHANT`,
});

const { emptyAlertReviewTray } = graph('@/lib/alert-review-tray');
const { createLedgerPersistence } = graph('@/lib/ledger-persistence');
const { materializeImportBatch, applyMaterializedImportBatch } = graph('@/lib/ledger-import');
const widgetSync = graph('@/lib/widget-sync');

const ledger = (patch = {}) => ({
  onboarded: true, pro: true, trialStartTs: 1, captureOptOut: false, privateMode: false,
  marketId: 'AE', country: 'AE', language: 'en', bestEffortAutoPost: true, monthStartDay: 1,
  ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 },
  accounts: [], transactions: [], cardDues: [], bills: [], budgets: [], goals: [], statementCoverage: [],
  trustedNotificationPackages: [], localCaptureQualifications: [], reviewTray: emptyAlertReviewTray(),
  merchantOverrides: {}, accountHints: {}, billAliases: {}, lastScanTs: Date.now() - DAY,
  androidCaptureSources: { sms: true, notifications: true }, ...patch,
});
const active = (...products) => async () => ({
  status: 'active', responseCode: 0, activeProductIds: products, pendingProductIds: [],
});

function newPhone({ state = ledger(), leftMs = 25 * DAY, alerts = [], texts = [], play, reader = {} } = {}) {
  const disk = new Map([['wafra/state/v1', JSON.stringify(state)]]);
  const tasks = new Map();
  const timers = [];
  phone = {
    queue: alerts, texts, acknowledged: [], notices: [], log: [],
    window: { notifications: state.androidCaptureSources.notifications, expiresAt: Date.now() + leftMs },
    windowOpen: () => phone.window.expiresAt > Date.now(),
    windowWrites: [], playQuestions: 0, play: play ?? (async () => { throw new Error('Play must not be asked'); }),
    reconnects: 0, reconnect: async () => true,
    widgets: [], widgetClears: 0, storeWidgets: () => true,
    diskFull: () => false, timers,
  };
  void widgetSync.invalidateWidgetSnapshotSync();
  const storage = {
    async getItem(key) { return disk.get(key) ?? null; },
    async multiGet(keys) { return keys.map((key) => [key, disk.get(key) ?? null]); },
    async multiSet(pairs) {
      if (phone.diskFull()) throw new Error('disk full');
      phone.log.push('saved');
      for (const [key, value] of pairs) disk.set(key, value);
    },
    async multiRemove(keys) { for (const key of keys) disk.delete(key); },
    async removeItem(key) { disk.delete(key); },
  };
  const background = currentSource('android-live-background', {
    'react-native': {
      ...reactNative,
      AppRegistry: { registerHeadlessTask: (name, provider) => tasks.set(name, provider) },
    },
    '../../modules/notification-reader': { __esModule: true, default: { ...nativeModules.NotificationReader, ...reader } },
    '../../modules/sms-reader': { __esModule: true, default: nativeModules.SmsReader },
    '@/lib/auto-import': scanner,
    '@/lib/capture-executor': executor,
    '@/lib/state-storage': { stateStorage: storage, migrateLegacyState: async () => false },
    '@/lib/notifications': { syncPaymentReminders: async () => {}, syncDailySummary: async () => {} },
  }, {
    // Short waits run at once. A wait of a second or more is the wake giving up
    // on something, so it only passes when a test lets it.
    setTimeout(run, ms) {
      if (ms < 1000) return setTimeout(run, 0);
      const timer = { run, ms };
      timers.push(timer);
      return timer;
    },
    clearTimeout(timer) {
      const index = timers.indexOf(timer);
      if (index >= 0) timers.splice(index, 1);
      else clearTimeout(timer);
    },
  });
  return Object.assign(phone, {
    background,
    wake: (source = 'push', observedAt = Date.now()) => tasks.get('WafraLiveCapture')()({ source, observedAt }),
    /** What a later opening of Wafra finds on disk. */
    saved: () => createLedgerPersistence({
      prefix: 'wafra/state/v1', chunkSize: 400, currentChunkOrder: 'oldest-first',
      chunkTransactions: () => [], storage, migrateLegacyState: async () => false,
    }).load(),
  });
}
const amounts = (state) => state.transactions.map((row) => row.amountFils).sort((a, b) => a - b);
const ids = (rows) => rows.map((row) => row.id);
const minutesAgo = (minutes) => Date.now() - minutes * 60_000;
/** Lets a wake run on until it is waiting for something the test holds. */
const until = async (reached, what) => {
  for (let turn = 0; turn < 2000; turn += 1) {
    if (reached()) return;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  assert.fail(`the wake never got to: ${what}`);
};
/** Wafra still in memory behind another app: its own store, which the wake borrows. */
function openStore(state) {
  let current = { ...state, hydrated: true };
  let serialInStore = 0;
  const store = { confirmations: [], flushes: 0, state: () => current, change(patch) { current = { ...current, ...patch }; } };
  store.adapter = {
    getState: () => current,
    getStateGeneration: () => 1,
    importBatch(input) {
      const batch = materializeImportBatch(input, current, (prefix) => `${prefix}-open-${++serialInStore}`);
      current = applyMaterializedImportBatch(current, batch);
      return { ids: batch.transactions.map((row) => row.id), durable: Promise.resolve() };
    },
    async ensureDurable() { store.flushes += 1; },
    setMarket: () => false,
    setPro(pro, confirmation) {
      store.confirmations.push([pro, confirmation]);
      current = { ...current, pro, proProductId: confirmation.productId, proConfirmedAt: confirmation.confirmedAt };
    },
  };
  return store;
}

/* ── An alert that has to wait for the person ───────────────────────── */

test('an alert held for review stays queued, and the payments around it are recorded and leave the queue', async () => {
  const [first, held, second] = [payment('25.90', minutesAgo(5)), question(minutesAgo(4)), payment('31.00', minutesAgo(3))];
  const h = newPhone({ alerts: [first, held, second] });
  await h.wake();
  assert.deepEqual(amounts(await h.saved()), [2590, 3100]);
  assert.deepEqual(h.acknowledged.sort(), ids([first, second]).sort());
  assert.deepEqual(ids(h.queue), [held.id]);
  assert.ok(h.log.indexOf('saved') < h.log.indexOf('acknowledged'), 'nothing leaves the queue before the ledger is saved');
});

test('the open app still finds the held alert and can put it in Review', async () => {
  const held = question(minutesAgo(4));
  const h = newPhone({ alerts: [payment('25.90', minutesAgo(5)), held] });
  await h.wake();
  const scan = await scanner.scanInbox(0, {}, undefined, undefined, { notificationOnly: true });
  assert.equal(scan.parsed.length, 0);
  assert.equal(scan.reviewCandidates.length, 1);
  assert.equal(scan.reviewCandidates[0].observedAt, held.ts);
});

test('alerts waiting for the person never keep a newer payment from being read', async () => {
  // More of them than one wake reads.
  const held = Array.from({ length: 14 }, (_, index) => question(minutesAgo(60 - index), `${20 + index}.10`));
  const newest = payment('31.00', minutesAgo(1));
  const h = newPhone({ alerts: [...held, newest] });
  await h.wake();
  assert.deepEqual(amounts(await h.saved()), [3100]);
  assert.deepEqual(h.acknowledged, [newest.id]);
  assert.deepEqual(ids(h.queue), ids(held), 'every held alert is still there');
});

test('a payment older than one wake reads stays queued for the next one', async () => {
  const older = payment('25.90', minutesAgo(90));
  const recent = Array.from({ length: 12 }, (_, index) => payment(`${40 + index}.00`, minutesAgo(30 - index)));
  const h = newPhone({ alerts: [older, ...recent] });
  await h.wake();
  assert.deepEqual(ids(h.queue), [older.id]);
  await h.wake();
  assert.deepEqual(h.queue, []);
  assert.equal((await h.saved()).transactions.length, 13);
});

test('nothing leaves the queue when the ledger could not be saved', async () => {
  const alerts = [payment('25.90', minutesAgo(5)), question(minutesAgo(4))];
  const h = newPhone({ alerts: [...alerts] });
  h.diskFull = () => true;
  await assert.rejects(h.wake(), /disk full/);
  assert.deepEqual(h.acknowledged, []);
  assert.deepEqual(ids(h.queue), ids(alerts));
  assert.deepEqual(amounts(await h.saved()), []);
});

/* ── Keeping the capture window open while Wafra stays closed ───────── */

for (const [product, grace] of [[YEARLY, 30 * DAY], [WEEKLY, 7 * DAY], ['wafra_pro_monthly', 7 * DAY]]) {
  test(`${product}: a payment arriving late in the window has Play asked, and "active" gives the whole grace again`, async () => {
    const ago = grace * 0.7;
    const h = newPhone({
      state: ledger({ proProductId: product, proConfirmedAt: Date.now() - ago }),
      leftMs: grace - ago, alerts: [payment('25.90', minutesAgo(1))], play: active(product),
    });
    const before = Date.now();
    await h.wake();
    const saved = await h.saved();
    assert.equal(h.playQuestions, 1);
    assert.equal(saved.proProductId, product);
    assert.ok(saved.proConfirmedAt >= before && saved.proConfirmedAt <= Date.now());
    assert.deepEqual(h.windowWrites, [[true, saved.proConfirmedAt + grace, 0]]);
    assert.deepEqual(amounts(saved), [2590]);
    assert.ok(h.log.indexOf('acknowledged') < h.log.indexOf('asked Play'), 'the payment comes first');
  });
}

test('a window with more than half of it left is not worth a question', async () => {
  const h = newPhone({
    state: ledger({ proProductId: YEARLY, proConfirmedAt: Date.now() - 14 * DAY }), leftMs: 16 * DAY,
    alerts: [payment('25.90', minutesAgo(1))],
  });
  await h.wake();
  assert.equal(h.playQuestions, 0);
  assert.deepEqual(h.windowWrites, []);
});

test('an updated Wafra that was not opened since gets the long window from its first late payment', async () => {
  // The ledger names no plan yet and the phone still holds the old 25 hours.
  const h = newPhone({ leftMs: 10 * HOUR, alerts: [payment('25.90', minutesAgo(1))], play: active(YEARLY) });
  await h.wake();
  const saved = await h.saved();
  assert.equal(saved.proProductId, YEARLY);
  assert.deepEqual(h.windowWrites, [[true, saved.proConfirmedAt + 30 * DAY, 0]]);
});

test('a plan changed since is the one that counts', async () => {
  const h = newPhone({
    state: ledger({ proProductId: WEEKLY, proConfirmedAt: Date.now() - 5 * DAY }), leftMs: 2 * DAY,
    alerts: [payment('25.90', minutesAgo(1))], play: active(WEEKLY, YEARLY),
  });
  await h.wake();
  const saved = await h.saved();
  assert.equal(saved.proProductId, YEARLY);
  assert.deepEqual(h.windowWrites, [[true, saved.proConfirmedAt + 30 * DAY, 0]]);
});

test('a move to a shorter plan is remembered, and never cuts short the window that is already open', async () => {
  const h = newPhone({
    state: ledger({ proProductId: YEARLY, proConfirmedAt: Date.now() - 16 * DAY }), leftMs: 14 * DAY,
    alerts: [payment('25.90', minutesAgo(1))], play: active(WEEKLY),
  });
  await h.wake();
  assert.deepEqual(h.windowWrites, []);
  assert.equal((await h.saved()).proProductId, WEEKLY);
  // The weekly plan's own time counts from here: nothing to ask with two weeks left.
  h.queue.push(payment('31.00', minutesAgo(0)));
  await h.wake();
  assert.equal(h.playQuestions, 1);
  assert.deepEqual(amounts(await h.saved()), [2590, 3100]);
});

const lateYearly = () => ({
  state: ledger({ proProductId: YEARLY, proConfirmedAt: Date.now() - 20 * DAY }), leftMs: 10 * DAY,
  alerts: [payment('25.90', minutesAgo(1))],
});
for (const [name, play] of [
  ['"inactive"', async () => ({ status: 'inactive', responseCode: 0, activeProductIds: [], pendingProductIds: [] })],
  ['"unknown"', async () => ({ status: 'unknown', responseCode: 2, activeProductIds: [], pendingProductIds: [] })],
  ['an answer that makes no sense', async () => ({ status: 'active', responseCode: 0, activeProductIds: ['someone_elses_plan'], pendingProductIds: [] })],
  ['a plan still being paid for', async () => ({ status: 'inactive', responseCode: 0, activeProductIds: [], pendingProductIds: [YEARLY] })],
  ['a failure', async () => { throw new Error('Play is unavailable'); }],
]) test(`${name} from Play changes nothing: the window ends on its own`, async () => {
  const options = lateYearly();
  const h = newPhone({ ...options, play });
  const window = { ...h.window };
  await h.wake();
  const saved = await h.saved();
  assert.equal(h.playQuestions, 1);
  assert.deepEqual(h.windowWrites, []);
  assert.deepEqual(h.window, window);
  assert.equal(saved.pro, true);
  assert.equal(saved.proConfirmedAt, options.state.proConfirmedAt);
  assert.deepEqual(amounts(saved), [2590]);
});

test('a Play that never answers is given up on after about six seconds', async () => {
  const options = lateYearly();
  const h = newPhone({ ...options, play: () => new Promise(() => {}) });
  const wake = h.wake();
  await until(() => h.timers.length > 0, 'a limit on the question');
  assert.equal(h.timers.length, 1);
  assert.ok(h.timers[0].ms >= 5000 && h.timers[0].ms <= 7000, `${h.timers[0].ms} ms`);
  h.timers[0].run();
  await wake;
  assert.deepEqual(h.windowWrites, []);
  assert.equal((await h.saved()).proConfirmedAt, options.state.proConfirmedAt);
});

test('opening Wafra never waits for Play, and a late answer is then left to the open app', async () => {
  const options = lateYearly();
  let answer;
  const h = newPhone({ ...options, play: () => new Promise((resolve) => { answer = resolve; }) });
  const wake = h.wake();
  await until(() => h.playQuestions === 1, 'the question to Play');
  await h.background.waitForAndroidBackgroundCaptureIdle();
  await wake;
  answer(await active(YEARLY)());
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(h.windowWrites, []);
  assert.equal((await h.saved()).proConfirmedAt, options.state.proConfirmedAt);
  assert.deepEqual(h.timers, [], 'the limit is not left running');
});

test('a wake that Wafra is already waiting for does not start asking Play', async () => {
  const h = newPhone(lateYearly());
  const wake = h.wake();
  await h.background.waitForAndroidBackgroundCaptureIdle();
  await wake;
  assert.equal(h.playQuestions, 0);
  assert.deepEqual(amounts(await h.saved()), [2590]);
});

test('the next payment never waits for Play; the last wake of a burst asks', async () => {
  const h = newPhone({ ...lateYearly(),
    play: () => (h.playQuestions === 1 ? new Promise(() => {}) : active(YEARLY)()) });
  const first = h.wake();
  await until(() => h.playQuestions === 1, 'the question to Play');
  h.queue.push(payment('31.00', minutesAgo(0)));
  await Promise.all([first, h.wake()]);
  const saved = await h.saved();
  assert.deepEqual(amounts(saved), [2590, 3100]);
  assert.equal(h.playQuestions, 2);
  assert.deepEqual(h.windowWrites, [[true, saved.proConfirmedAt + 30 * DAY, 0]]);
});

test('an app whose native part cannot say when the window ends keeps the old behaviour', async () => {
  for (const missing of ['getAdmissionExpiresAt', 'setSourceConfigurationWithGrant']) {
    const h = newPhone({ ...lateYearly(), reader: { [missing]: undefined } });
    await h.wake();
    assert.equal(h.playQuestions, 0, missing);
    assert.deepEqual(amounts(await h.saved()), [2590]);
  }
});

test('founder access and free days never ask Play', async () => {
  const founder = newPhone({ state: ledger({ founderPro: true }), leftMs: HOUR, alerts: [payment('25.90', minutesAgo(1))] });
  await founder.wake();
  assert.equal(founder.playQuestions, 0);
  const free = newPhone({
    state: ledger({ pro: false, trialStartTs: Date.now() - 2 * DAY - 12 * HOUR }), leftMs: 12 * HOUR,
    alerts: [payment('25.90', minutesAgo(1))],
  });
  await free.wake();
  assert.equal(free.playQuestions, 0);
  assert.deepEqual(amounts(await free.saved()), [2590], 'the free days still record');
});

test('someone who chose bank texts only keeps bank-app alerts off', async () => {
  const at = minutesAgo(1);
  const h = newPhone({
    state: ledger({ proProductId: YEARLY, proConfirmedAt: Date.now() - 20 * DAY,
      androidCaptureSources: { sms: true, notifications: false } }),
    leftMs: 10 * DAY, texts: [paymentText('44.00', at)], play: active(YEARLY),
  });
  await h.wake('sms', at);
  const saved = await h.saved();
  assert.deepEqual(amounts(saved), [4400]);
  assert.deepEqual(h.windowWrites, [[false, saved.proConfirmedAt + 30 * DAY, 0]]);
});

test('with Wafra still in memory its own store remembers the answer, and the wake writes no second copy', async () => {
  const options = lateYearly();
  const h = newPhone({ ...options, play: active(YEARLY) });
  const store = openStore(options.state);
  const remove = h.background.installAndroidLiveCaptureLedger(store.adapter);
  await h.wake();
  remove();
  assert.equal(store.confirmations.length, 1);
  const [pro, confirmation] = store.confirmations[0];
  assert.equal(pro, true);
  assert.equal(confirmation.productId, YEARLY);
  assert.deepEqual(h.windowWrites, [[true, confirmation.confirmedAt + 30 * DAY, 0]]);
  assert.ok(h.log.includes('asked Play') && !h.log.includes('saved'), 'the store saves itself');
  assert.ok(store.flushes >= 1, 'and is asked to do it now');
  assert.deepEqual(amounts(store.state()), [2590]);
});

for (const [name, change] of [
  ['capture turned off', (h, store) => store.change({ captureOptOut: true })],
  ['a plan that ended', (h, store) => store.change({ pro: false })],
  ['founder access', (h, store) => store.change({ founderPro: true })],
  ['a window closed on the phone', (h) => { h.window = { notifications: false, expiresAt: 0 }; }],
  ['a window already longer', (h) => { h.window = { notifications: true, expiresAt: Date.now() + 40 * DAY }; }],
  ['Wafra coming to the front', () => { reactNative.AppState.currentState = 'active'; }],
]) test(`${name} while Play was answering is left alone`, async () => {
  const options = lateYearly();
  let answer;
  const h = newPhone({ ...options, play: () => new Promise((resolve) => { answer = resolve; }) });
  const store = openStore(options.state);
  const remove = h.background.installAndroidLiveCaptureLedger(store.adapter);
  try {
    const wake = h.wake();
    await until(() => h.playQuestions === 1, 'the question to Play');
    change(h, store);
    answer(await active(YEARLY)());
    await wake;
    assert.deepEqual(h.windowWrites, []);
    assert.deepEqual(store.confirmations, []);
  } finally {
    reactNative.AppState.currentState = 'background';
    remove();
  }
});

test('a plan that ends while the longer window is being saved stays ended', async () => {
  const options = lateYearly();
  const store = openStore(options.state);
  const h = newPhone({ ...options, play: active(YEARLY), reader: {
    // The open app hears "inactive" in the moment the phone needs to save the window.
    async setSourceConfigurationWithGrant() { store.change({ pro: false }); return true; },
  } });
  const remove = h.background.installAndroidLiveCaptureLedger(store.adapter);
  await h.wake();
  remove();
  assert.equal(store.state().pro, false, 'the wake may not bring the plan back');
});

test('trouble while the window is extended never reaches the capture', async () => {
  const refused = newPhone({ ...lateYearly(), play: active(YEARLY),
    reader: { async setSourceConfigurationWithGrant() { throw new Error('could not be saved'); } } });
  await refused.wake();
  assert.deepEqual(amounts(await refused.saved()), [2590]);
  const unsaved = newPhone({ ...lateYearly(), play: active(YEARLY) });
  unsaved.diskFull = () => unsaved.log.includes('asked Play');
  await unsaved.wake();
  assert.deepEqual(amounts(await unsaved.saved()), [2590]);
  const unreadable = newPhone({ ...lateYearly(), reader: { getAdmissionExpiresAt() { throw new Error('no context'); } } });
  await unreadable.wake();
  assert.deepEqual(amounts(await unreadable.saved()), [2590]);
});

/* ── Widgets ────────────────────────────────────────────────────────── */

const widgets = (h) => h.widgets.map((json) => JSON.parse(json));

test('a payment recorded while Wafra is closed reaches the widgets', async () => {
  const h = newPhone({ alerts: [payment('25.90', Date.now())] });
  await h.wake();
  const [figures, ...more] = widgets(h);
  assert.deepEqual(more, []);
  assert.equal(figures.todayMinor, 2590);
  assert.equal(figures.todayCount, 1);
  assert.equal(figures.currency, 'AED');
  assert.equal(figures.spending.totalMinor, 2590);
  assert.ok(h.log.indexOf('acknowledged') < h.log.indexOf('widgets'));
});

test('the widgets are the ones the open app would draw from the same ledger', async () => {
  const h = newPhone({ alerts: [payment('25.90', Date.now()), payment('31.00', Date.now() - 1000)],
    state: ledger({ language: 'ar', monthStartDay: 25 }) });
  await h.wake();
  const [closed] = widgets(h);
  const saved = { ...await h.saved(), hydrated: true };
  graph('@/lib/format').setMonthStartDay(25);
  try {
    const open = await widgetSync.prepareWidgetSnapshot({ state: saved, now: new Date(closed.generatedAt),
      moneySpec: saved.ledgerMoney, language: 'ar' });
    assert.deepEqual(closed, JSON.parse(JSON.stringify(open)));
  } finally {
    graph('@/lib/format').setMonthStartDay(1);
  }
});

test('month figures follow the day the person\'s month starts', async () => {
  // One wake after another process start: nothing has told it about the 25th but the ledger.
  graph('@/lib/format').setMonthStartDay(1);
  const h = newPhone({ alerts: [payment('25.90', Date.now())], state: ledger({ monthStartDay: 25 }) });
  await h.wake();
  const today = new Date();
  const month = today.getDate() < 25 ? new Date(today.getFullYear(), today.getMonth() - 1, 1) : today;
  assert.equal(widgets(h)[0].spending.monthKey, `${month.getFullYear()}-${pad(month.getMonth() + 1)}`);
  graph('@/lib/format').setMonthStartDay(1);
});

test('hidden amounts stay hidden, and Private Mode writes no figures', async () => {
  const locked = newPhone({ alerts: [payment('25.90', Date.now())], state: ledger({ appLock: true }) });
  await locked.wake();
  const [figures] = widgets(locked);
  assert.equal(figures.hidden, true);
  assert.equal(figures.todayMinor, null);
  assert.ok(!locked.widgets[0].includes('2590'));
  const shown = newPhone({ alerts: [payment('25.90', Date.now())],
    state: ledger({ appLock: true, hideWidgetAmountsWhenLocked: false }) });
  await shown.wake();
  assert.equal(widgets(shown)[0].todayMinor, 2590);
  const secret = newPhone({ alerts: [payment('25.90', Date.now())], state: ledger({ privateMode: true }) });
  await secret.wake();
  assert.deepEqual(amounts(await secret.saved()), [2590]);
  assert.deepEqual(secret.widgets, []);
});

test('an unfinished history import and a wake that recorded nothing leave the widgets as they are', async () => {
  const importing = newPhone({ alerts: [payment('25.90', Date.now())], state: ledger({ historyImport: {
    status: 'paused', cursor: { beforeDateMs: 5, beforeId: 5 }, scanned: 400, found: 9, startedAt: 1, updatedAt: 1, error: null,
  } }) });
  await importing.wake();
  assert.deepEqual(amounts(await importing.saved()), [2590]);
  assert.deepEqual(importing.widgets, []);
  const quiet = newPhone({ alerts: [question(Date.now())] });
  await quiet.wake();
  assert.deepEqual(quiet.widgets, []);
});

test('the widgets never fail or hold up a capture', async () => {
  const broken = newPhone({ alerts: [payment('25.90', Date.now())] });
  broken.storeWidgets = () => { throw new Error('no launcher'); };
  await broken.wake();
  assert.deepEqual(amounts(await broken.saved()), [2590]);
  let stored;
  const slow = newPhone({ alerts: [payment('25.90', Date.now())] });
  slow.storeWidgets = () => new Promise((resolve) => { stored = resolve; });
  const wake = slow.wake();
  await until(() => slow.widgets.length === 1, 'the widgets');
  await slow.background.waitForAndroidBackgroundCaptureIdle();
  assert.deepEqual(amounts(await slow.saved()), [2590], 'an opening Wafra reads its ledger without waiting for them');
  let finished = false;
  void wake.then(() => { finished = true; });
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(finished, false, 'the wake itself stays until they are stored');
  stored(true);
  await wake;
});

test('with Wafra still in memory the widgets follow its own ledger', async () => {
  const state = ledger();
  const h = newPhone({ state, alerts: [payment('25.90', Date.now())] });
  const store = openStore(state);
  const remove = h.background.installAndroidLiveCaptureLedger(store.adapter);
  await h.wake();
  remove();
  assert.deepEqual(widgets(h).map((figures) => figures.todayMinor), [2590]);
});

/* ── The bank-app listener ──────────────────────────────────────────── */

test('a bank text has Android reconnect the bank-app listener', async () => {
  const at = minutesAgo(1);
  const h = newPhone({ texts: [paymentText('44.00', at)] });
  await h.wake('sms', at);
  assert.equal(h.reconnects, 1);
  assert.deepEqual(amounts(await h.saved()), [4400]);
});

test('a reconnect that fails, never ends or is not offered does not disturb the text', async () => {
  const at = minutesAgo(1);
  for (const reconnect of [async () => { throw new Error('refused'); }, () => new Promise(() => {}), () => { throw new Error('gone'); }]) {
    const h = newPhone({ texts: [paymentText('44.00', at)] });
    h.reconnect = reconnect;
    await h.wake('sms', at);
    assert.deepEqual(amounts(await h.saved()), [4400]);
  }
  const older = newPhone({ texts: [paymentText('44.00', at)], reader: { ensureListenerConnected: undefined } });
  await older.wake('sms', at);
  assert.deepEqual(amounts(await older.saved()), [4400]);
});

test('a bank-app alert needs no reconnect: the listener just delivered it', async () => {
  const h = newPhone({ alerts: [payment('25.90', minutesAgo(1))] });
  await h.wake();
  assert.equal(h.reconnects, 0);
});
