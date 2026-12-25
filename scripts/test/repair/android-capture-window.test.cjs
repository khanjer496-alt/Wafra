'use strict';

// Android records payments only inside a native "window" that Wafra writes and
// the notification listener and the text receiver check while Wafra is closed.
// It used to be 25 hours from the last opening for every subscriber. It now runs
// from the last time Google Play confirmed the plan, for the grace the iPhone
// rule gives that plan.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const load = require('./load-typescript.cjs');
const { loadStore } = require('../../perf/load-store.cjs');

const root = path.resolve(__dirname, '../../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const CACHED_ONLY = 25 * HOUR;
const NOW = Date.UTC(2026, 11, 22, 9);

const purchases = load(path.join(root, 'src/lib/purchases.ts'), {
  'react-native': { Platform: { OS: 'android' } },
  '@/lib/complimentary-access': { complimentaryAccessUntil: () => 0 },
});
const admission = load(path.join(root, 'src/lib/trusted-bank-notification-packages.ts'), { '@/lib/purchases': purchases });
const windowEnd = admission.bankNotificationAdmissionExpiresAt;
const subscriber = (patch = {}) => ({ pro: true, founderPro: false, trialStartTs: NOW - 90 * DAY, ...patch });

/* ── How long the window is ─────────────────────────────────────────── */

test('a confirmed plan keeps capture for the grace that plan has on iPhone', () => {
  for (const [product, grace] of [
    ['wafra_pro_yearly', 30 * DAY],
    ['wafra_pro_weekly', 7 * DAY],
    ['wafra_pro_monthly', 7 * DAY],
  ]) {
    assert.equal(windowEnd(subscriber({ proProductId: product, proConfirmedAt: NOW }), NOW), NOW + grace, product);
  }
});

test('Android and iPhone read one grace table, so Android can never outlast iPhone', () => {
  const billing = load(path.join(root, 'src/lib/billing.ts'), {
    'react-native': { Platform: { OS: 'ios' } },
    '@/lib/capture': { publishIosCaptureStatusRefresh() {}, setIosStoreCaptureEntitlementLease: async () => true },
    '@/lib/purchases': purchases,
  });
  for (const product of purchases.PRO_ENTITLEMENT_PRODUCT_IDS) {
    assert.equal(windowEnd(subscriber({ proProductId: product, proConfirmedAt: NOW }), NOW) - NOW,
      billing.renewalGraceMs(product), product);
  }
});

test('without a product and a time from Play the old 25 hours stand', () => {
  for (const patch of [
    {},
    { proProductId: 'wafra_pro_yearly' },
    { proConfirmedAt: NOW },
    { proProductId: '', proConfirmedAt: NOW },
    // Not one of Wafra's products: no known grace, so no longer window.
    { proProductId: 'somebody_elses_plan', proConfirmedAt: NOW },
    { proProductId: 'wafra_pro_yearly:yearly:sw-none', proConfirmedAt: NOW },
  ]) {
    assert.equal(windowEnd(subscriber(patch), NOW), NOW + CACHED_ONLY, JSON.stringify(patch));
  }
});

test('an unusable confirmation time counts as none', () => {
  for (const proConfirmedAt of [NaN, Infinity, -Infinity, 0, -1, null, '1766394000000']) {
    assert.equal(windowEnd(subscriber({ proProductId: 'wafra_pro_yearly', proConfirmedAt }), NOW), NOW + CACHED_ONLY,
      String(proConfirmedAt));
  }
});

test('a confirmation stamped in the future is never worth more than one stamped now', () => {
  for (const ahead of [1, 5 * 60_000, 3 * DAY, 400 * DAY]) {
    assert.equal(windowEnd(subscriber({ proProductId: 'wafra_pro_yearly', proConfirmedAt: NOW + ahead }), NOW),
      NOW + 30 * DAY);
  }
});

test('opening Wafra offline again and again never moves the end of the window', () => {
  for (const [proProductId, grace] of [['wafra_pro_yearly', 30 * DAY], ['wafra_pro_weekly', 7 * DAY]]) {
    const state = subscriber({ proProductId, proConfirmedAt: NOW });
    const confirmedEnd = NOW + grace;
    for (let openedAt = NOW; openedAt < NOW + 60 * DAY; openedAt += 7 * HOUR) {
      const end = windowEnd(state, openedAt);
      // Each opening still earns today's 25 hours; nothing earns more than that
      // or the end Play's own answer set.
      assert.equal(end, Math.max(confirmedEnd, openedAt + CACHED_ONLY));
      assert.ok(end >= openedAt + CACHED_ONLY, 'never shorter than before');
    }
  }
});

test('a fresh answer from Play starts the window again from that moment', () => {
  const later = NOW + 20 * DAY;
  assert.equal(windowEnd(subscriber({ proProductId: 'wafra_pro_yearly', proConfirmedAt: later }), later), later + 30 * DAY);
});

test('founder access, free days and an ended plan are unchanged by a stored confirmation', () => {
  const confirmed = { proProductId: 'wafra_pro_yearly', proConfirmedAt: NOW };
  assert.equal(windowEnd(subscriber({ ...confirmed, founderPro: true }), NOW), Number.MAX_SAFE_INTEGER);
  assert.equal(windowEnd(subscriber({ founderPro: true }), NOW), Number.MAX_SAFE_INTEGER);
  const trialStartTs = NOW - DAY;
  assert.equal(windowEnd({ pro: false, trialStartTs, ...confirmed }, NOW), trialStartTs + 3 * DAY);
  assert.equal(windowEnd({ pro: false, trialStartTs: NOW - 4 * DAY, ...confirmed }, NOW), 0);
  assert.equal(windowEnd({ pro: false, trialStartTs: 0, ...confirmed }, NOW), 0);
});

/* ── When a background wake asks Play again ─────────────────────────── */

test('Play is asked again only once less than half of the plan\'s window is left', () => {
  const due = admission.captureWindowRenewalDue;
  const yearly = subscriber({ proProductId: 'wafra_pro_yearly', proConfirmedAt: NOW });
  assert.equal(due(yearly, NOW + 15 * DAY + 1, NOW), false);
  assert.equal(due(yearly, NOW + 15 * DAY - 1, NOW), true);
  const weekly = subscriber({ proProductId: 'wafra_pro_weekly', proConfirmedAt: NOW });
  assert.equal(due(weekly, NOW + 3.5 * DAY + 1, NOW), false);
  assert.equal(due(weekly, NOW + 3.5 * DAY - 1, NOW), true);
  // Updated, but not opened since: the phone still holds the old 25-hour window.
  assert.equal(due(subscriber(), NOW + 13 * HOUR, NOW), false);
  assert.equal(due(subscriber(), NOW + 12 * HOUR, NOW), true);
});

test('nothing is asked for founder access, without a plan, or once the window has closed', () => {
  const due = admission.captureWindowRenewalDue;
  assert.equal(due(subscriber({ founderPro: true }), NOW + HOUR, NOW), false);
  assert.equal(due(subscriber({ pro: false }), NOW + HOUR, NOW), false);
  assert.equal(due(subscriber(), NOW, NOW), false);
  assert.equal(due(subscriber(), NOW - DAY, NOW), false);
  assert.equal(due(subscriber(), 0, NOW), false);
  assert.equal(due(subscriber(), NaN, NOW), false);
  assert.equal(due(subscriber(), Number.MAX_SAFE_INTEGER, NOW), false);
});

/* ── What the ledger remembers ──────────────────────────────────────── */

const { reducer, store } = loadStore();
const hydrate = (state = {}) => reducer({ hydrated: false, accounts: [], transactions: [] }, {
  type: 'hydrate',
  state: {
    onboarded: true, marketId: 'AE', country: 'AE', language: 'en',
    ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 }, accounts: [], transactions: [], ...state,
  },
});
const facts = state => ({ pro: state.pro, product: state.proProductId, at: state.proConfirmedAt });

test('the ledger remembers the product and the moment Play confirmed, and forgets both when Pro ends', () => {
  let state = hydrate({ pro: false });
  assert.deepEqual(facts(state), { pro: false, product: undefined, at: undefined });
  state = reducer(state, { type: 'setPro', pro: true, confirmation: { productId: 'wafra_pro_yearly', confirmedAt: NOW } });
  assert.deepEqual(facts(state), { pro: true, product: 'wafra_pro_yearly', at: NOW });
  // A cached flag set again says nothing new about Play.
  state = reducer(state, { type: 'setPro', pro: true });
  assert.deepEqual(facts(state), { pro: true, product: 'wafra_pro_yearly', at: NOW });
  state = reducer(state, { type: 'setPro', pro: true, confirmation: { productId: 'wafra_pro_weekly', confirmedAt: NOW + 5 } });
  assert.deepEqual(facts(state), { pro: true, product: 'wafra_pro_weekly', at: NOW + 5 });
  // Even an answer that arrives with a confirmation attached cannot leave one behind.
  const ended = reducer(state, { type: 'setPro', pro: false, confirmation: { productId: 'wafra_pro_weekly', confirmedAt: NOW + 9 } });
  assert.deepEqual(facts(ended), { pro: false, product: undefined, at: undefined });
  assert.equal(Object.hasOwn(ended, 'proProductId') || Object.hasOwn(ended, 'proConfirmedAt'), false,
    'the saved ledger carries no leftover of an ended plan');
});

test('the remembered confirmation survives closing Wafra and erasing the ledger, like the plan itself', () => {
  const saved = hydrate({ pro: true, proProductId: 'wafra_pro_yearly', proConfirmedAt: NOW });
  assert.deepEqual(facts(hydrate(JSON.parse(JSON.stringify(saved)))), { pro: true, product: 'wafra_pro_yearly', at: NOW });
  assert.deepEqual(facts(reducer(saved, { type: 'clearAll' })), { pro: true, product: 'wafra_pro_yearly', at: NOW });
  const free = reducer(hydrate({ pro: false }), { type: 'clearAll' });
  assert.deepEqual(facts(free), { pro: false, product: undefined, at: undefined });
});

// Run one checked-in callback as shipped, substituting only what it closes over.
function callback(file, declaration, endMarker, bindings) {
  const ts = require('typescript');
  const source = read(file);
  const start = source.indexOf(`  const ${declaration} = `);
  const end = source.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, declaration);
  const compiled = ts.transpileModule(source.slice(start, end), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  return Function(...Object.keys(bindings), `${compiled}\nreturn ${declaration};`)(...Object.values(bindings));
}
const storeCallback = (name, nextName, bindings) =>
  callback('src/lib/store.tsx', name, `  const ${nextName} = useCallback`, bindings);

test('a backup carries no confirmation, and neither a backup nor demo data can bring one in', () => {
  const authoritativeState = { current: hydrate({ pro: true, proProductId: 'wafra_pro_weekly', proConfirmedAt: NOW }) };
  const dispatch = action => (authoritativeState.current = reducer(authoritativeState.current, action));
  const common = { authoritativeState, dispatch, useCallback: fn => fn };
  const exported = JSON.parse(storeCallback('exportBackup', 'restoreBackup', common)());
  for (const field of ['pro', 'proProductId', 'proConfirmedAt']) {
    assert.equal(Object.hasOwn(exported.data, field), false, field);
  }
  // A file edited by hand claims a year of Pro confirmed far in the future.
  const forged = JSON.stringify({ ...exported,
    data: { ...exported.data, pro: true, proProductId: 'wafra_pro_yearly', proConfirmedAt: NOW + 400 * DAY } });
  const restore = storeCallback('restoreBackup', 'loadDemoData', { ...common, parseBackupForRestore: store.parseBackupForRestore });
  assert.equal(restore(forged), true);
  assert.deepEqual(facts(authoritativeState.current), { pro: true, product: 'wafra_pro_weekly', at: NOW });
  // On a phone without a plan the same file brings nothing.
  authoritativeState.current = hydrate({ pro: false });
  assert.equal(restore(forged), true);
  assert.deepEqual(facts(authoritativeState.current), { pro: false, product: undefined, at: undefined });

  authoritativeState.current = hydrate({ pro: true, proProductId: 'wafra_pro_weekly', proConfirmedAt: NOW });
  storeCallback('loadDemoData', 'clearAll', { ...common, demoState: () => ({ onboarded: true, accounts: [], transactions: [] }) })();
  assert.deepEqual(facts(authoritativeState.current), { pro: true, product: 'wafra_pro_weekly', at: NOW });
});

test('the store hands the confirmation from setPro to the reducer', () => {
  const actions = [];
  const setPro = storeCallback('setPro', 'unlockFounderPro', { useCallback: fn => fn, dispatch: action => actions.push(action) });
  setPro(true, { productId: 'wafra_pro_yearly', confirmedAt: NOW });
  setPro(false);
  assert.deepEqual(JSON.parse(JSON.stringify(actions)), [
    { type: 'setPro', pro: true, confirmation: { productId: 'wafra_pro_yearly', confirmedAt: NOW } },
    { type: 'setPro', pro: false },
  ]);
});

/* ── Onboarding passes the plan field by field ──────────────────────── */

test('turning on bank app alerts in onboarding writes the same confirmed window', async () => {
  const state = subscriber({ proProductId: 'wafra_pro_yearly', proConfirmedAt: NOW - DAY });
  const writes = [];
  let watched;
  const enable = callback('src/components/onboarding-gate.tsx', 'enableAndroidNotificationAdmission',
    '  const connectAndroidNotifications = ', {
      React: { useCallback: (fn, dependencies) => { watched = dependencies; return fn; } },
      Platform: { OS: 'android' },
      NotificationReader: {
        setCaptureEnabled: async () => true,
        setSourceConfigurationWithGrant: async (...args) => { writes.push(args); return true; },
      },
      bankNotificationAdmissionExpiresAt: current => windowEnd(current, NOW),
      complimentaryAccessUntil: () => 0,
      Date: class extends Date { static now() { return NOW; } },
      state,
    });
  assert.equal(await enable(), true);
  assert.deepEqual(writes, [[true, NOW + 29 * DAY, 0]]);
  assert.ok(watched.includes(state.proProductId) && watched.includes(state.proConfirmedAt),
    'an answer from Play that lands during onboarding is not missed');
});
