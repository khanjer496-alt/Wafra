'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');

// Persistent hook slots/effect dependencies, as in ios-capture-setup.test.js.
// Execute the actual hook and entitlement predicate; only native/UI/executor
// boundaries are substituted. No parser fixtures or personal data are needed.
function hookRuntime() {
  const slots = [];
  const pending = [];
  let cursor = 0;
  const same = (a, b) => a && b && a.length === b.length &&
    a.every((value, index) => Object.is(value, b[index]));
  function slot(kind, initial) {
    const index = cursor++;
    if (!slots[index]) slots[index] = { kind, ...initial() };
    assert.equal(slots[index].kind, kind);
    return slots[index];
  }
  function memo(factory, dependencies) {
    const cell = slot('memo', () => ({}));
    if (!same(cell.dependencies, dependencies)) {
      cell.dependencies = dependencies;
      cell.value = factory();
    }
    return cell.value;
  }
  const react = {
    useMemo: memo,
    useCallback: (callback, dependencies) => memo(() => callback, dependencies),
    useRef: value => slot('ref', () => ({ value: { current: value } })).value,
    useState: initial => {
      const cell = slot('state', () => ({ value: typeof initial === 'function' ? initial() : initial }));
      return [cell.value, next => { cell.value = typeof next === 'function' ? next(cell.value) : next; }];
    },
    useEffect: (effect, dependencies) => {
      const cell = slot('effect', () => ({}));
      cell.effect = effect;
      if (same(cell.dependencies, dependencies)) return;
      cell.dependencies = dependencies;
      pending.push(() => { cell.cleanup?.(); cell.cleanup = effect(); });
    },
    useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
  };
  return {
    react,
    render: callback => { cursor = 0; return callback(); },
    flush: () => { while (pending.length) pending.shift()(); },
    replay: () => {
      const effects = slots.filter(cell => cell.kind === 'effect');
      for (const cell of effects) cell.cleanup?.();
      for (const cell of effects) cell.cleanup = cell.effect();
    },
    cleanup: () => { for (const cell of slots) if (cell.kind === 'effect') cell.cleanup?.(); },
  };
}

function harness(overrides = {}, options = {}) {
  let now = Date.UTC(2026, 8, 8, 12);
  class Clock extends Date { static now() { return now; } }
  let state = {
    hydrated: true, onboarded: true, captureOptOut: false, privateMode: false,
    pro: false, founderPro: false, trialStartTs: now - 10 * 86400000,
    historyImport: { status: 'complete' }, lastScanTs: now - 3600000,
    transactions: [], dailySummary: false, iosCaptureWarning: null,
    ...overrides,
  };
  const calls = { scans: 0, permission: 0, intents: [], policy: [], windowEnds: [], lent: [], confirmed: [],
    routes: [], toasts: [], setup: 0, waited: 0 };
  let notificationPolicy = false;
  let generation = 0;
  const appListeners = new Set();
  const inboxListeners = new Set();
  const runtime = hookRuntime();
  const router = { push: route => calls.routes.push(route) };
  const toast = { show: text => calls.toasts.push(text) };
  const native = {
    Platform: { OS: 'android', Version: 36 },
    Alert: { alert: () => {} },
    AppState: { currentState: 'active', addEventListener: (_event, listener) => {
      appListeners.add(listener);
      return { remove: () => appListeners.delete(listener) };
    } },
  };
  const purchases = load(path.join(root, 'src/lib/purchases.ts'), { 'react-native': native }, { Date: Clock });
  const store = {
    getStateSnapshot: () => state,
    getStateGeneration: () => generation,
    importBatch: () => ({ ids: [], durable: Promise.resolve() }),
    stageReviewAlerts: () => ({ admitted: 0, durable: Promise.resolve() }),
    undoBatch: () => {}, ensureDurable: async () => {}, setMarket: () => true,
    recordIosCaptureWarning: () => ({ durable: Promise.resolve() }),
    clearIosCaptureWarning: () => ({ cleared: false, durable: Promise.resolve() }),
    setPro: (...answer) => { calls.confirmed.push(answer); },
  };
  const hook = load(path.join(root, 'src/hooks/use-auto-import.ts'), {
    '@/lib/inbox-refresh-scheduler': load(path.join(root, 'src/lib/inbox-refresh-scheduler.ts')),
    // iOS launch and `active` scans are deferred in production (runAfterFirstFrames); this harness
    // tests the scan itself, so the deferral runs it at once, as it did before.
    '@/lib/after-first-frames': { runAfterFirstFrames: (run) => { run(); return { cancel() {} }; } },
    '@/lib/deferred-scan': load(path.join(root, 'src/lib/deferred-scan.ts')),
    '@/lib/ios-local-capture-protocol': load(
      path.join(root, 'src/lib/ios-local-capture-protocol.ts'), {}, { process: { env: {} } },
    ),
    react: runtime.react,
    'react-native': native,
    'expo-router': {
      useRouter: () => router,
      useFocusEffect: effect => runtime.react.useEffect(effect, [effect]),
    },
    '@/components/ui/toast': { useToast: () => toast },
    // The capture toast names nothing while App Lock is up; these runs have no lock.
    '@/components/lock-gate': { usePrivacyGateCleared: () => true },
    '@/lib/trusted-bank-notification-packages':
      load(path.join(root, 'src/lib/trusted-bank-notification-packages.ts'), {}, { Date: Clock }),
    '@/lib/auto-import': {
      hasBankNotificationAccess: () => options.notificationAccess === true && notificationPolicy,
      hasBankNotificationSystemAccess: () => options.notificationAccess === true,
      openBankNotificationAccessSettings: async () => true,
      subscribeInboxChanges: listener => { inboxListeners.add(listener); return () => inboxListeners.delete(listener); },
      isSmsScanningAvailable: () => true,
      hasSmsPermission: async () => { calls.permission += 1; return options.permission !== false; },
      hasSmsDeliveryPermission: async () => true,
      requestSmsPermission: async () => options.permission !== false,
      requestSmsDeliveryPermission: async () => true,
      isSmsInboxAccessError: error => error?.code === 'ERR_SMS_INBOX_ACCESS',
      openSmsPermissionSettings: async () => {},
      waitForFreePhone: async () => { calls.waited += 1; await options.freePhone; },
    },
    '@/lib/android-capture-sources': {
      androidSmsCaptureEnabled: current => !current.captureOptOut && (current.androidCaptureSources?.sms ?? true),
      androidNotificationCaptureEnabled: current => !current.captureOptOut && (current.androidCaptureSources?.notifications ?? true),
    },
    '../../modules/notification-reader': { __esModule: true, default: {
      setCaptureEnabled: async (enabled, expiresAt) => {
        notificationPolicy = enabled; calls.policy.push(enabled); calls.windowEnds.push(expiresAt); return true;
      },
      addListener: () => ({ remove() {} }),
      postImportNotice: () => {},
    } },
    '../../modules/sms-reader': { __esModule: true, default: { getInstantAlerts: () => true } },
    '@/lib/background-relay': {
      enableRelayBackgroundSync: async () => { calls.setup += 1; },
      setChargeAlertsEnabled: async () => {},
    },
    '@/lib/capture': {
      getIosCaptureNativeModule: () => null, isCaptureAvailable: () => true,
      publishIosCaptureStatusRefresh: () => {}, subscribeIosCaptureStatusRefresh: () => () => {},
    },
    '@/lib/capture-executor': { createCaptureExecutor: () => ({ execute: async intent => {
      assert.ok(['routine', 'notification-only', 'inbox-catch-up'].includes(intent));
      calls.intents.push(intent);
      if (intent === 'inbox-catch-up') {
        await options.stepGate;
        const left = options.steps.shift();
        if (left instanceof Error) throw left;
        state = { ...state, inboxCatchUp: left };
        return { kind: 'up-to-date' };
      }
      calls.scans += 1;
      if (intent === 'routine' && options.smsScanError) {
        throw Object.assign(new Error('provider unavailable'), { code: 'ERR_SMS_INBOX_ACCESS' });
      }
      if (options.scanGate) await options.scanGate;
      if (intent === 'routine') state = { ...state, ...options.pages?.shift() };
      const found = intent === 'routine' && options.found?.shift() || 0;
      return { kind: found ? 'imported' : 'up-to-date', source: intent === 'notification-only' ? 'push' : 'sms', transactions: found, dues: 0,
        bills: 0, healed: 0, newAccounts: 0, transactionIds: Array.from({ length: found }, (_, i) => `tx-${calls.scans}-${i}`), reviewAlerts: 0 };
    } }) },
    '@/lib/android-live-background-api': { installAndroidLiveCaptureLedger: ledger => { calls.lent.push(ledger); return () => {}; } },
    '@/lib/haptics': { committed: () => {}, captured: () => {} },
    '@/lib/capture-toast': { captureToastContent: () => null },
    '@/lib/i18n': { t: key => key, tf: (key, { count } = {}) => count === undefined ? key : `${key} ${count}` },
    '@/lib/notifications': {
      notificationDeliveryAllowed: async () => true,
      requestNotificationPermission: async () => true,
      syncDailySummary: async () => {},
      syncPaymentReminders: async () => {},
    },
    '@/lib/purchases': purchases,
    '@/lib/relay': { getRelayConfig: async () => null,
      isLegacyShortcutCaptureActive: () => false, retireRelayShortcutCapture: async () => {} },
    '@/lib/ios-local-capture': { getSharedIosLocalCaptureCoordinator: () => null },
    '@/lib/store': { useStore: () => ({ ...store, state }) },
    '@/lib/ios-capture-health': { isCaptureTimestamp: value => Number.isFinite(value) && value > 0 },
    '@/lib/ios-message-onboarding': { loadIosMessageSetupProgress: async () => null },
  }, {
    Date: Clock,
    // Production intentionally leaves several seconds of quiet foreground time
    // before maintenance. These tests assert the resulting behavior, not wall
    // clock latency, so collapse only the hook-owned grace timers to the next
    // task while preserving the scheduler's own coalescing timers.
    setTimeout: (callback, _delay, ...args) => setTimeout(callback, 0, ...args),
    clearTimeout,
  });
  let model;
  function render() {
    model = runtime.render(() => {
      const owner = hook.useAutoImport(options.watchForeground !== false, false);
      if (options.secondOwner) hook.useAutoImport(true, false);
      return owner;
    });
    runtime.flush();
  }
  async function settle() {
    // Drain hook-owned next-task grace timers and asynchronous boundary
    // completions, then reflect hook state updates.
    await new Promise(resolve => setTimeout(resolve, 10));
    render();
    await new Promise(resolve => setImmediate(resolve));
  }
  return {
    calls, runtime, render, settle, options, now: () => now,
    get model() { return model; },
    update: async patch => { state = { ...state, ...patch }; render(); await settle(); },
    restore: async patch => { generation += 1; state = { ...state, ...patch }; render(); await settle(); },
    advance: ms => { now += ms; },
    background: () => { native.AppState.currentState = 'background'; for (const listener of appListeners) listener('background'); },
    // Shipping Android defers source-free resume scans; the hook's grace timer
    // is collapsed above, so this only needs to let the next task run.
    resume: async () => { native.AppState.currentState = 'active'; for (const listener of appListeners) listener('active'); await new Promise(r => setTimeout(r, 320)); await settle(); },
    emitInboxChange: () => { for (const listener of inboxListeners) listener(); },
    inboxChanged: async () => { for (const listener of inboxListeners) listener(); await new Promise(r => setTimeout(r, 280)); await settle(); },
    observerCount: () => inboxListeners.size,
    active: () => purchases.isProActive(state),
  };
}

test('a foreground inactive-to-Pro transition scans once without a navigation or app-state event', async t => {
  const h = harness(); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  assert.equal(h.active(), false, 'the expired trial must not authorize the initial scan');
  assert.equal(h.calls.scans, 0);
  await h.update({ pro: true });
  assert.equal(h.calls.scans, 1, 'Pro activation must retry the previously ineligible scan');
  assert.equal(h.calls.permission, 1);
  assert.deepEqual(h.calls.routes, [], 'the retry is silent, not a paywall interaction');
  assert.deepEqual(h.calls.toasts, ['notifAccessAutoPrompt']);
  for (let index = 0; index < 5; index += 1) await h.update({ transactions: [], entitlementRefresh: index });
  assert.equal(h.calls.scans, 1, 'unchanged eligibility and ledger rerenders cannot make a refresh loop');
  assert.equal(h.calls.setup, 1);
});

test('reactivation bypasses recent scan freshness while an immediately fresh resume stays quiet', async t => {
  const h = harness({ pro: true }); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  assert.equal(h.calls.scans, 1);
  await h.update({ pro: false });
  await h.resume();
  assert.equal(h.calls.scans, 1);
  h.advance(1000);
  await h.update({ pro: true });
  assert.equal(h.calls.scans, 2, 'the earlier successful scan must not suppress renewed eligibility');
  await h.resume();
  assert.equal(h.calls.scans, 2, 'a source-free resume inside the freshness window must not repeat the same read');
});

test('history ownership defers an activation retry without consuming its freshness bypass', async t => {
  const h = harness({ pro: true }); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  assert.equal(h.calls.scans, 1);
  await h.update({ pro: false, historyImport: { status: 'running' } });
  await h.update({ pro: true });
  assert.equal(h.calls.scans, 1, 'running history retains exclusive inbox ownership');
  await h.update({ historyImport: { status: 'complete' } });
  assert.equal(h.calls.scans, 2, 'the activation retry is still due after history releases the inbox');
});

test('unchanged eligibility during a live trial does not force a scan when the Pro cache changes', async t => {
  const h = harness({ trialStartTs: Date.UTC(2026, 8, 8, 11) }); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  assert.equal(h.active(), true);
  assert.equal(h.calls.scans, 1);
  await h.update({ pro: true });
  await h.update({ pro: false });
  assert.equal(h.calls.scans, 1, 'only derived eligibility transitions can bypass freshness');
});

test('a restored founder entitlement also resumes scanning without changing the purchased Pro flag', async t => {
  const h = harness(); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  await h.update({ founderPro: true });
  assert.equal(h.calls.scans, 1);
});

for (const [label, before, unblock] of [
  ['opt-out', { captureOptOut: true }, { captureOptOut: false }],
  ['hydration', { hydrated: false }, { hydrated: true }],
  ['onboarding', { onboarded: false }, { onboarded: true }],
  ['running history', { historyImport: { status: 'running' } }, { historyImport: { status: 'complete' } }],
  ['a paused first history', { historyImport: { status: 'paused' }, lastScanTs: 0 }, { historyImport: { status: 'complete' } }],
]) {
  test(`activation preserves ${label} and scans only once that guard clears`, async t => {
    const h = harness(before); t.after(h.runtime.cleanup);
    h.render(); await h.settle();
    await h.update({ pro: true });
    assert.equal(h.calls.scans, 0);
    assert.equal(h.calls.permission, 0, 'guards apply before native permission access');
    await h.update(unblock);
    assert.equal(h.calls.scans, 1);
  });
}

for (const status of ['paused', 'failed']) {
  test(`a ${status} history read does not keep new messages out`, async t => {
    const h = harness({ pro: true, historyImport: { status } }); t.after(h.runtime.cleanup);
    h.render(); await h.settle();
    assert.deepEqual(h.calls.intents, ['routine'], 'what is new since the last scan is read all the same');
    await h.inboxChanged();
    assert.deepEqual(h.calls.intents, ['routine', 'routine']);
  });
}

test('an entitlement refresh cannot enable a denied permission or bypass the interactive paywall', async t => {
  const h = harness({}, { permission: false }); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  await h.model.runAutoImport(true);
  assert.deepEqual(h.calls.routes, ['/pro']);
  await h.update({ pro: true });
  assert.equal(h.calls.permission, 1);
  assert.equal(h.calls.scans, 0);
  assert.equal(h.model.needsPermission, true);
});

test('pulling to refresh never reads messages or opens the paywall for someone who adds by hand', async t => {
  // The free days are over and there is no Pro: the state that used to land on the paywall.
  const h = harness({ captureOptOut: true }); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  assert.equal(h.active(), false);
  await h.model.runAutoImport(true);
  assert.deepEqual([h.calls.routes, h.calls.toasts], [[], []]);
  assert.deepEqual([h.calls.permission, h.calls.scans], [0, 0]);
  // Turning automatic capture back on is what makes Pro matter again.
  await h.update({ captureOptOut: false });
  await h.model.runAutoImport(true);
  assert.deepEqual(h.calls.routes, ['/pro']);
});

test('a Play bank notification scans with SMS denied and paused SMS history, then opt-out stops admission', async t => {
  const h = harness({ pro: true, historyImport: { status: 'paused' } },
    { permission: false, notificationAccess: true });
  t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  assert.deepEqual(h.calls.intents, ['notification-only']);
  assert.equal(h.model.captureState, 'waiting-for-alert');
  assert.equal(h.model.needsPermission, false, 'push capture does not demand SMS permission');
  assert.equal(h.calls.policy.at(-1), true);
  await h.update({ captureOptOut: true });
  assert.equal(h.calls.policy.at(-1), false);
  await h.resume();
  assert.deepEqual(h.calls.intents, ['notification-only']);
});

test('an SMS history import does not block an independent bank push drain', async t => {
  for (const before of [{ historyImport: { status: 'running' } }, { historyImport: { status: 'paused' }, lastScanTs: 0 }]) {
    const h = harness({ pro: true, ...before }, { permission: true, notificationAccess: true });
    t.after(h.runtime.cleanup);
    h.render(); await h.settle();
    assert.deepEqual(h.calls.intents, ['notification-only']);
    assert.equal(h.model.captureState, 'waiting-for-alert');
  }
});

test('a restricted SMS provider falls back to the independent bank notification queue', async t => {
  const h = harness({ pro: true }, { notificationAccess: true, smsScanError: true });
  t.after(h.runtime.cleanup);
  h.render(); await h.settle(); await h.settle();
  assert.deepEqual(h.calls.intents, ['routine', 'notification-only']);
  assert.equal(h.model.captureState, 'waiting-for-alert');
  assert.equal(h.model.needsPermission, false);
});

test('revoking Notification access with SMS denied stops bank queue reads', async t => {
  const options = { permission: false, notificationAccess: true };
  const h = harness({ pro: true }, options); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  assert.deepEqual(h.calls.intents, ['notification-only']);
  options.notificationAccess = false;
  await h.resume();
  assert.deepEqual(h.calls.intents, ['notification-only']);
});

test('status-only consumers do not become additional foreground scan owners', async t => {
  const h = harness({}, { watchForeground: false }); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  await h.update({ pro: true });
  assert.equal(h.calls.scans, 0);
  assert.equal(h.calls.permission, 0);
  assert.equal(h.observerCount(), 0);
});

test('the mounted Android owner imports a new provider event without a pull gesture', async t => {
  const h = harness({ pro: true }); t.after(h.runtime.cleanup);
  h.render(); await h.settle(); assert.equal(h.calls.scans, 1);
  assert.equal(h.observerCount(), 1);
  await h.inboxChanged(); assert.equal(h.calls.scans, 2);
  await h.update({ captureOptOut: true }); assert.equal(h.observerCount(), 0);
  await h.inboxChanged(); assert.equal(h.calls.scans, 2, 'capture opt-out removes the listener');
});

test('Android provider bursts coalesce and unmount cancels a scheduled refresh', async t => {
  const h = harness({ pro: true }); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  for (let i = 0; i < 10; i++) h.emitInboxChange();
  await h.inboxChanged();
  assert.equal(h.calls.scans, 2, 'one provider burst earns only one follow-up read');
  h.emitInboxChange();
  h.runtime.cleanup();
  assert.equal(h.observerCount(), 0);
  await new Promise(resolve => setTimeout(resolve, 280));
  assert.equal(h.calls.scans, 2, 'disposed timers cannot read after the owner unmounts');
});

test('a provider event during an Android scan waits for it and then rereads once', async t => {
  let finish;
  const scanGate = new Promise(resolve => { finish = resolve; });
  t.after(() => finish());
  const h = harness({ pro: true }, { scanGate }); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  assert.equal(h.calls.scans, 1);
  await h.inboxChanged();
  assert.equal(h.calls.scans, 1, 'the provider hint cannot start a competing ledger scan');
  finish(); await h.settle();
  assert.equal(h.calls.scans, 2, 'joining the old read must not lose a later provider change');
});

test('Android provider hints stay silent in background and resume catches up immediately', async t => {
  const h = harness({ pro: true }); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  h.background(); await h.inboxChanged();
  assert.equal(h.calls.scans, 1);
  await h.resume();
  assert.equal(h.calls.scans, 2, 'the pending foreground read does not wait for the freshness timeout');
});

test('Android resume preserves a background provider hint while the previous scan is still running', async t => {
  let finish;
  const scanGate = new Promise(resolve => { finish = resolve; });
  t.after(() => finish());
  const h = harness({ pro: true }, { scanGate }); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  h.background(); await h.inboxChanged(); await h.resume();
  assert.equal(h.calls.scans, 1, 'resume waits for the existing scan to finish');
  finish(); await h.settle();
  assert.equal(h.calls.scans, 2, 'resume must reread the provider after the older in-flight snapshot');
});

test('Android reattaches its native observer after denied SMS permission is restored', async t => {
  const options = { permission: false };
  const h = harness({ pro: true }, options); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  assert.equal(h.observerCount(), 0, 'a permission-denied native subscription cannot deliver provider events');
  assert.equal(h.calls.scans, 0);
  options.permission = true;
  await h.resume();
  assert.equal(h.calls.scans, 1);
  assert.equal(h.observerCount(), 1, 'OnStartObserving must run again after permission is granted');
  await h.inboxChanged();
  assert.equal(h.calls.scans, 2);
});

test('revocation cancels a queued Android hint and denied permission still prevents inbox reads', async t => {
  const h = harness({ pro: true }); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  h.emitInboxChange(); await h.update({ pro: false });
  await h.inboxChanged();
  assert.equal(h.observerCount(), 0);
  assert.equal(h.calls.scans, 1);
  assert.equal(h.calls.permission, 1, 'revocation stops before even checking native permission');

  const denied = harness({ pro: true }, { permission: false }); t.after(denied.runtime.cleanup);
  denied.render(); await denied.settle();
  await denied.inboxChanged();
  assert.equal(denied.calls.scans, 0);
  assert.equal(denied.model.needsPermission, true);
  assert.deepEqual(denied.calls.routes, []);
  assert.deepEqual(denied.calls.toasts, ['notifAccessAutoPrompt']);
});

test('two mounted foreground owners and effect replay join one activation scan', async t => {
  let finish;
  const scanGate = new Promise(resolve => { finish = resolve; });
  const h = harness({}, { secondOwner: true, scanGate }); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  await h.update({ pro: true });
  assert.equal(h.calls.scans, 1, 'activation starts the shared scan before any effect replay');
  h.runtime.replay(); await h.settle();
  assert.equal(h.calls.scans, 1);
  assert.equal(h.calls.permission, 1);
  finish(); await h.settle();
  await h.update({ transactions: [] });
  assert.equal(h.calls.scans, 1);
});

test('a new Google Play confirmation moves the native window at once; nothing else rewrites it', async t => {
  const hour = 3_600_000, day = 24 * hour;
  const h = harness({ pro: true }); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  assert.equal(h.calls.windowEnds.at(-1), h.now() + 25 * hour, 'a cached plan alone earns 25 hours');
  let writes = h.calls.windowEnds.length;
  await h.update({ dailySummary: true });
  assert.equal(h.calls.windowEnds.length, writes, 'an unrelated change does not write the window again');

  await h.update({ proProductId: 'wafra_pro_yearly', proConfirmedAt: h.now() });
  assert.equal(h.calls.windowEnds.at(-1), h.now() + 30 * day, 'the listener gets the yearly plan\'s 30 days');
  assert.equal(h.calls.windowEnds.length, writes + 1);

  h.advance(2 * day);
  writes = h.calls.windowEnds.length;
  await h.update({ proConfirmedAt: h.now() });
  assert.equal(h.calls.windowEnds.at(-1), h.now() + 30 * day, 'a later confirmation moves the end along');
  assert.equal(h.calls.windowEnds.length, writes + 1);

  await h.update({ proProductId: 'wafra_pro_weekly' });
  assert.equal(h.calls.windowEnds.at(-1), h.now() + 7 * day, 'a changed plan gets its own time');
});

test('a background wake can save a Play confirmation through the mounted store', async t => {
  const h = harness({ pro: true }); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  assert.equal(h.calls.lent.length, 1);
  const confirmation = { productId: 'wafra_pro_yearly', confirmedAt: h.now() };
  h.calls.lent[0].setPro(true, confirmation);
  assert.deepEqual(h.calls.confirmed, [[true, confirmation]]);
  await h.update({ proProductId: confirmation.productId, proConfirmedAt: confirmation.confirmedAt });
  assert.equal(h.calls.lent.length, 1, 'the wake keeps the same ledger while the store changes');
});

/** Two weeks that are still to be read again, from this time on (inbox-catch-up.ts). */
const left = sinceMs => ({ again: { sinceMs, untilMs: 2_000, parserVersion: 77 } });
const gate = () => { let open; const promise = new Promise(resolve => { open = resolve; }); return { promise, open }; };

test('what a scan left is read behind the scenes, step after step, and once', async t => {
  const h = harness({ pro: true, inboxCatchUp: left(1) }, { steps: [left(2), left(3), undefined] });
  t.after(h.runtime.cleanup);
  h.render(); await h.settle(); await h.settle();
  assert.deepEqual(h.calls.intents, ['routine', 'inbox-catch-up', 'inbox-catch-up', 'inbox-catch-up']);
  assert.equal(h.calls.waited, 3, 'each step waits until nobody uses the phone');
  await h.inboxChanged();
  assert.deepEqual(h.calls.intents.slice(4), ['routine']);
});

test('what is new is read to its end at once, page after page, also while the phone is in use', async t => {
  const from = Date.UTC(2026, 8, 8, 12);
  const h = harness({ pro: true, inboxCatchUp: left(1) }, { steps: [undefined], pages: [
    { lastScanTs: from + 1, inboxCatchUp: { unread: true, ...left(1) } }, { lastScanTs: from + 2 }, { lastScanTs: from + 3, inboxCatchUp: left(1) }] });
  t.after(h.runtime.cleanup);
  h.render(); await h.settle(); await h.settle();
  assert.deepEqual(h.calls.intents, ['routine', 'routine', 'routine', 'inbox-catch-up'], 'and before what is read again');
  assert.equal(h.calls.waited, 1, 'only that waits until nobody uses the phone');
});

test('pages of what is new do not wait behind what is read again: not for a free phone, and not for a step under way', async t => {
  for (const held of ['freePhone', 'stepGate']) {
    const wait = gate();
    const h = harness({ pro: true, inboxCatchUp: left(1) }, { steps: [undefined], [held]: wait.promise });
    t.after(h.runtime.cleanup);
    h.render(); await h.settle();
    const begun = held === 'stepGate' ? ['routine', 'inbox-catch-up'] : ['routine'];
    assert.deepEqual(h.calls.intents, begun, 'premise: what is read again has begun and stands still');
    const from = h.now();
    h.options.pages = [{ lastScanTs: from + 1, inboxCatchUp: { unread: true, ...left(1) } }, { lastScanTs: from + 2 }, { lastScanTs: from + 3, inboxCatchUp: left(1) }];
    await h.inboxChanged(); await h.settle();
    assert.deepEqual(h.calls.intents.slice(begun.length), ['routine', 'routine', 'routine'], held);
    wait.open(); await h.settle(); await h.settle();
    assert.equal(h.calls.intents.filter(intent => intent === 'inbox-catch-up').length, 1, 'then it goes on, one reader and not two');
  }
});

test('a page of what is new that gets nowhere is not read in a loop', async t => {
  const h = harness({ pro: true, inboxCatchUp: { unread: true } }, {});
  t.after(h.runtime.cleanup);
  h.render(); await h.settle(); await h.settle();
  assert.deepEqual(h.calls.intents, ['routine', 'routine']);
});

test('a pull to refresh answers for all that is new, and not for the first page of it', async t => {
  const h = harness({ pro: true }, {}); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  const from = h.now();
  const pages = () => [{ lastScanTs: from + 1, inboxCatchUp: { unread: true } }, { lastScanTs: from + 2 }, { lastScanTs: from + 3, inboxCatchUp: undefined }];
  const before = h.calls.toasts.length;
  h.options.pages = pages(); h.options.found = [0, 2, 3];
  await h.model.runAutoImport(true);
  assert.equal(h.calls.scans, 1 + 3);
  assert.deepEqual(h.calls.toasts.slice(before), ['importedTransactions 5'], 'once, and never "nothing new" in between');

  // The same while a scan that nobody asked for is under way.
  await h.update({ lastScanTs: from, inboxCatchUp: undefined });
  const scan = gate();
  Object.assign(h.options, { pages: pages(), found: [0, 2, 3], scanGate: scan.promise });
  const silent = h.model.runAutoImport(false);
  let answered = false;
  const pull = h.model.runAutoImport(true).then(() => { answered = true; });
  scan.open(); await silent;
  assert.equal(answered, false, 'the circle does not stop after the page it joined');
  await pull;
  assert.equal(h.calls.scans, 4 + 3, 'nothing is read twice for it');
});

test('a ledger that is restored meanwhile is read on as well', async t => {
  const step = gate();
  const h = harness({ pro: true, inboxCatchUp: left(1) }, { steps: [left(2), undefined], stepGate: step.promise });
  t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  await h.restore({ inboxCatchUp: left(1) });
  step.open(); await h.settle(); await h.settle();
  assert.equal(h.calls.intents.filter(intent => intent === 'inbox-catch-up').length, 2);
});

test('a new message and a pull to refresh go before what is read behind the scenes', async t => {
  const step = gate();
  const h = harness({ pro: true, inboxCatchUp: left(1) }, { steps: [left(2), undefined], stepGate: step.promise });
  t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  assert.deepEqual(h.calls.intents, ['routine', 'inbox-catch-up'], 'premise: a step is under way');
  await h.inboxChanged();
  await h.model.runAutoImport(true);
  assert.deepEqual(h.calls.intents.slice(2), ['routine', 'routine'], 'neither waited for it, and no second reader began');
  step.open(); await h.settle();
  assert.deepEqual(h.calls.intents.slice(4), ['inbox-catch-up']);
});

test('no step begins while a scan is under way', async t => {
  const options = { steps: [left(2), undefined] };
  const step = gate(); options.stepGate = step.promise;
  const h = harness({ pro: true, inboxCatchUp: left(1) }, options); t.after(h.runtime.cleanup);
  h.render(); await h.settle();
  const scan = gate(); options.scanGate = scan.promise;
  await h.inboxChanged();
  step.open(); await h.settle();
  assert.deepEqual(h.calls.intents, ['routine', 'inbox-catch-up', 'routine'], 'the next step waits for the scan');
  scan.open(); await h.settle();
  assert.deepEqual(h.calls.intents.slice(3), ['inbox-catch-up']);
});

for (const [label, patch] of [
  ['automatic capture is turned off', { captureOptOut: true }],
  ['Pro has lapsed', { pro: false }],
  ['the whole history is being read', { historyImport: { status: 'running' } }],
]) {
  test(`nothing more is read behind the scenes once ${label}`, async t => {
    const step = gate();
    const h = harness({ pro: true, inboxCatchUp: left(1) }, { steps: [left(2), left(3)], stepGate: step.promise });
    t.after(h.runtime.cleanup);
    h.render(); await h.settle();
    await h.update(patch);
    step.open(); await h.settle();
    assert.equal(h.calls.intents.filter(intent => intent === 'inbox-catch-up').length, 1);
  });
}

test('a step that fails is tried again after the next scan, not in a loop', async t => {
  const h = harness({ pro: true, inboxCatchUp: left(1) }, { steps: [new Error('provider unavailable'), undefined] });
  t.after(h.runtime.cleanup);
  h.render(); await h.settle(); await h.settle();
  assert.deepEqual(h.calls.intents, ['routine', 'inbox-catch-up']);
  await h.inboxChanged();
  assert.deepEqual(h.calls.intents.slice(2), ['routine', 'inbox-catch-up']);
});
