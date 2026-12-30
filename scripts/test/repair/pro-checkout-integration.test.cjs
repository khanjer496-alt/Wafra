'use strict';

// Mount the app's checkout hook under the native provider. The real runtime
// publishes its value through context, just as it does for the screen and sheet.
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const React = require('react');
const TestRenderer = require('react-test-renderer');
const zustand = require('zustand');
const load = require('./load-typescript.cjs');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const root = path.resolve(__dirname, '../../..');
const now = Date.UTC(2026, 9, 15, 12);
const yearly = 'wafra_pro_yearly';
const weekly = 'wafra_pro_weekly';
const playYearly = 'wafra_pro_yearly:yearly:sw-none';
const playWeekly = 'wafra_pro_weekly:weekly:sw-none';
const empty = { status: 'inactive', responseCode: 0, activeProductIds: [], pendingProductIds: [] };
const owned = { ...empty, status: 'active', activeProductIds: [yearly], needsAcknowledgement: false };
const usage = load(path.join(root, 'src/lib/usage-counts.ts'), {
  '@/lib/best-effort-autopost': {},
  '@/lib/transaction-source': load(path.join(root, 'src/lib/transaction-source.ts')),
  '@/lib/format': { toISODate: date => date.toISOString().slice(0, 10) },
});

test('a missing Play catalog refreshes once on return, never during checkout or on iOS', async () => {
  const listeners = new Set();
  const Platform = { OS: 'android' };
  const AppState = {
    currentState: 'active',
    addEventListener(event, callback) {
      assert.equal(event, 'change');
      listeners.add(callback);
      return { remove: () => listeners.delete(callback) };
    },
  };
  const { usePlayPriceRefresh } = load(path.join(root, 'src/hooks/use-checkout-usage.ts'), {
    react: React, 'react-native': { Platform, AppState }, '@/lib/store': {}, '@/lib/purchases': {},
    '@/lib/product-activity': {}, '@/lib/usage-counts': usage,
  });
  let reads = 0;
  const refresh = async () => { reads++; };
  function Consumer({ needed }) {
    usePlayPriceRefresh(needed, refresh);
    return null;
  }
  let renderer;
  await React.act(async () => { renderer = TestRenderer.create(React.createElement(Consumer, { needed: true })); });
  const emit = state => { AppState.currentState = state; for (const listener of listeners) listener(state); };
  emit('active');
  emit('inactive');
  emit('active');
  assert.equal(reads, 0);
  emit('background');
  emit('active');
  emit('active');
  assert.equal(reads, 1);
  await React.act(async () => renderer.update(React.createElement(Consumer, { needed: false })));
  assert.equal(listeners.size, 0);
  Platform.OS = 'ios';
  await React.act(async () => renderer.update(React.createElement(Consumer, { needed: true })));
  assert.equal(listeners.size, 0);
  await React.act(async () => renderer.unmount());
});

// Use the installed SDK's configured JS store and actions. No native SDK,
// listeners, real configuration or transport runs in this process.
function superwall(native) {
  const sdk = path.join(root, 'node_modules/expo-superwall/build');
  const { useSuperwall, useSuperwallStore, SuperwallContext } = load(path.join(sdk, 'src/useSuperwall.js'), {
    react: React, zustand, 'zustand/shallow': require('zustand/shallow'),
    '../package.json': require(path.join(sdk, 'package.json')),
    './SuperwallExpoModule': native,
    './localResources': { resolveLocalResources: async () => undefined },
    './SuperwallOptions': load(path.join(sdk, 'src/SuperwallOptions.js')),
    './utils/filterUndefined': load(path.join(sdk, 'src/utils/filterUndefined.js')),
  });
  useSuperwallStore.setState({ isConfigured: true });
  // Remote paywalls stay idle. Hold the placement stable across provider renders.
  const placement = { state: { status: 'idle' } };
  return {
    useSuperwall,
    SuperwallProvider: ({ children }) => React.createElement(SuperwallContext.Provider, { value: true }, children),
    usePlacement: () => placement,
  };
}

async function mount(t, {
  os = 'android', cached = false, play = empty, purchase = 'purchased', restore = 'restored',
  entitlement = 'pro', acceptLease = true, privateMode = false, shareUsageCounts = true, shareProductActivity = false,
  plan = 'yearly', doubleTap = false, missingFirstCatalog = false, diagnostics = {},
} = {}) {
  const calls = [];
  const deltas = [];
  const events = [];
  const useStore = zustand.create(set => ({
    state: { hydrated: true, language: 'en', trialStartTs: 1, pro: cached, privateMode, shareUsageCounts, shareProductActivity },
    getStateSnapshot: () => useStore.getState().state,
    recordUsageCounts(delta) {
      deltas.push(delta);
      set(({ state }) => ({ state: { ...state, usageCounts: usage.recordedUsage(state, delta) } }));
    },
    setPro(pro, confirmation) {
      calls.push(['pro', pro]);
      set(({ state }) => ({ state: { ...state, pro,
        proProductId: confirmation?.productId, proConfirmedAt: confirmation?.confirmedAt } }));
    },
    async ensureDurable() { calls.push('saved'); },
  }));
  let actionStarted = false;
  const bridge = {
    async querySubscriptions() {
      calls.push('query');
      if (!actionStarted) return cached ? owned : empty;
      if (play instanceof Error) throw play;
      return play;
    },
    async acknowledgeSubscriptions() { calls.push('ack'); return owned; },
  };
  let priceReads = 0;
  const native = {
    async getPresentationResult() { return { type: 'PlacementNotFound' }; },
    async registerPlacement(name, params) { assert.equal(params, undefined); events.push(name); },
    async setEventTrackingBehavior() {},
    async products(ids) {
      calls.push(['products', ...ids]);
      if (missingFirstCatalog && ++priceReads === 1) return [];
      return [
        { productIdentifier: weekly, fullIdentifier: playWeekly, localizedPrice: 'TEST 2', hasFreeTrial: false,
          subscriptionPeriod: { value: 1, unit: 'week' } },
        { productIdentifier: yearly, localizedPrice: 'TEST 40', hasFreeTrial: false,
          ...(os === 'android' ? { fullIdentifier: playYearly, subscriptionPeriod: { value: 1, unit: 'year' } }
            : { periodWeeks: 52, periodMonths: 12, periodYears: 1, periodDays: 365 }) },
      ];
    },
    async purchase(id) {
      calls.push(['purchase', id]);
      actionStarted = true;
      if (purchase instanceof Error) throw purchase;
      return { type: purchase };
    },
    async restorePurchases() {
      calls.push('restore');
      actionStarted = true;
      if (restore instanceof Error) throw restore;
      return { result: restore };
    },
    async getCustomerInfo() { calls.push('info'); return { subscriptions: [] }; },
    async getEntitlements() { calls.push('entitlements'); return { active: [{ id: entitlement }] }; },
  };
  const deps = {
    react: React, 'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { Platform: { OS: os, Version: os === 'ios' ? '18.0' : 35 },
      AppState: { addEventListener: () => ({ remove() {} }) } },
    'expo-localization': { useLocales: () => [{ languageTag: 'en-AE', regionCode: 'AE' }] },
    'expo-superwall': superwall(native),
    'expo-modules-core': { requireOptionalNativeModule: name =>
      os === 'android' && name === 'WafraPlayBilling' ? bridge : null },
    '@/components/complimentary-refresh': { ComplimentaryRefresh: () => null },
    '@/lib/store': { useStore },
    '@/lib/usage-counts': usage,
    '@/lib/i18n': { t: key => key },
    '@/lib/public-links': { configuredPublicUrl: key => `https://example.test/${key}` },
    '@/lib/capture': {
      subscribeIosCaptureEntitlementReset: () => () => {},
      setIosLocalCaptureEntitlementLease: async () => false,
      async setIosStoreCaptureEntitlementLease(...args) { calls.push(['lease', ...args]); return acceptLease; },
      publishIosCaptureStatusRefresh() { calls.push('refresh'); },
    },
  };
  const globals = {
    Date: class extends Date { static now() { return now; } },
    process: { env: { EXPO_PUBLIC_SUPERWALL_ANDROID_API_KEY: 'fixture', EXPO_PUBLIC_SUPERWALL_IOS_API_KEY: 'fixture' } },
  };
  const source = file => load(path.join(root, 'src', file), deps, globals);
  deps['@/lib/product-activity'] = source('lib/product-activity.ts');
  for (const name of ['purchases', 'billing', 'billing-locale', 'android-play-billing', 'pro-plans']) {
    deps[`@/lib/${name}`] = source(`lib/${name}.ts`);
  }
  deps['@/components/superwall-billing-context'] = source('components/superwall-billing-context.tsx');
  const { SuperwallBillingProvider } = source('components/superwall-billing-provider.native.tsx');
  const { useProCheckout } = source('hooks/use-pro-checkout.ts');
  let checkout, renderer;
  function Consumer() {
    checkout = useProCheckout();
    return null;
  }
  await React.act(async () => {
    renderer = TestRenderer.create(React.createElement(SuperwallBillingProvider, null, React.createElement(Consumer)));
  });
  t.after(() => React.act(() => renderer.unmount()));
  if (missingFirstCatalog) {
    await React.act(async () => { await new Promise(resolve => setTimeout(resolve, 750)); });
  }
  assert.equal(checkout.checkoutReady, true);
  assert.equal(checkout.entitled, cached);
  if (!cached) {
    const ids = os === 'ios' ? [weekly, yearly] : [playWeekly, playYearly];
    const reads = Array.from({ length: missingFirstCatalog ? 2 : 1 }, () => ['products', ...ids]);
    assert.deepEqual(calls.filter(call => call[0] === 'products'), reads);
    assert.equal(checkout.selectedOffer?.priceString, 'TEST 40');
    if (plan === 'weekly') await React.act(async () => checkout.setSelectedPlan(plan));
  }
  calls.length = 0; // Ignore the initial ownership refresh and offer lookup.

  // The hook uses the same notice for failed and unconfirmed. Observe the
  // actual return value too, without replacing either action's implementation.
  return async (action, expected, title) => {
    const method = t.mock.method(checkout.billing, action === 'restore' ? 'restorePro' : 'purchasePro');
    await React.act(async () => {
      const first = checkout[action]();
      if (doubleTap) await checkout[action]();
      await first;
    });
    assert.equal(method.mock.callCount(), 1);
    assert.equal(await method.mock.calls[0].result, expected);
    assert.equal(checkout.billingAction, null);
    assert.equal(checkout.notice?.title, title);
    if (expected === 'cancelled') {
      assert.equal(checkout.notice.body, 'purchaseNotCompleted');
      assert.equal(checkout.notice.tone, 'neutral');
    }
    const day = usage.usageDay(now);
    const activity = checkout.state.usageCounts?.activity[day];
    if (privateMode || !shareUsageCounts) {
      assert.deepEqual(deltas, []);
      assert.equal(activity, undefined);
    } else if (!cached) {
      const counters = action === 'restore'
        ? { restore_started: 1, [expected === null ? 'restore_failed' : expected ? 'restore_active' : 'restore_empty']: 1 }
        : { [`checkout_${plan}`]: 1, [`checkout_${expected}`]: 1 };
      const expectedCounts = { paywall_screen: 1, paywall_after_trial: 1, prices_both: 1, ...counters, ...diagnostics };
      assert.deepEqual({ ...activity }, expectedCounts);
      // Check before normalization too. Only counters should reach the store.
      for (const delta of deltas) {
        assert.deepEqual(Object.keys(delta).sort(), ['activity', 'day', 'events']);
        assert.equal(delta.day, day);
        assert.deepEqual([...delta.events], []);
        for (const [key, value] of Object.entries(delta.activity)) {
          assert.ok(Object.hasOwn(expectedCounts, key), key);
          assert.equal(value, 1);
        }
      }
    }
    if (!shareProductActivity || privateMode) assert.deepEqual(events, []);
    return { calls, checkout, events };
  };
}

test('a consenting phone with anonymous counts off can report checkout without product IDs or amounts', async t => {
  const run = await mount(t, { shareProductActivity: true, shareUsageCounts: false, purchase: 'cancelled' });
  const { events } = await run('buySelectedPlan', 'cancelled', '');
  assert.deepEqual(events, ['wafra_session_started', 'wafra_paywall_screen', 'wafra_checkout_yearly', 'wafra_checkout_cancelled']);
});

for (const [scenario, options, outcome, title, effects = []] of [
  ['owned after checkout', { play: { ...owned, needsAcknowledgement: true } }, 'purchased', 'proPurchaseSuccessTitle',
    [['pro', true], 'saved', 'ack']],
  ['weekly double tap buys and counts once', { play: { ...owned, activeProductIds: [weekly] }, plan: 'weekly', doubleTap: true },
    'purchased', 'proPurchaseSuccessTitle', [['pro', true]]],
  ['cancelled', { purchase: 'cancelled' }, 'cancelled', ''],
  ['empty catalog then prices', { missingFirstCatalog: true, purchase: 'cancelled', diagnostics: { play_prices_recovered: 1 } }, 'cancelled', ''],
  ['pending in SDK', { purchase: 'pending' }, 'pending', 'purchasePendingTitle'],
  ['pending in Play despite SDK success', { play: { ...empty, pendingProductIds: [yearly] } }, 'pending', 'purchasePendingTitle'],
  ['no ownership after SDK success', {}, 'unconfirmed', 'purchaseFailed'],
  ['another plan owned', { play: { ...owned, activeProductIds: [weekly] } }, 'unconfirmed', 'purchaseFailed', [['pro', true]]],
  ['invalid Play response code', { play: { ...owned, responseCode: 2 } }, 'unconfirmed', 'purchaseFailed'],
  ['SDK error', { purchase: new Error('store unavailable') }, 'failed', 'purchaseFailed'],
  ['Private Mode still grants the purchase', { play: owned, privateMode: true, shareProductActivity: true }, 'purchased', 'proPurchaseSuccessTitle', [['pro', true]]],
]) {
  test(`Play checkout: ${scenario}`, async t => {
    const run = await mount(t, options);
    const { calls, checkout } = await run('buySelectedPlan', outcome, title);
    const id = options.plan === 'weekly' ? playWeekly : playYearly;
    assert.deepEqual(calls, [['purchase', id], 'query', ...effects]);
    assert.equal(checkout.entitled, effects.length > 0);
  });
}

for (const [scenario, options, outcome, title, effects] of [
  ['active even if SDK restore throws', { play: owned, restore: new Error('offline') }, true, 'proRestoreSuccessTitle', [['pro', true]]],
  ['sharing off still restores', { play: owned, shareUsageCounts: false }, true, 'proRestoreSuccessTitle', [['pro', true]]],
  ['no active subscription', {}, false, 'noPurchaseFound', []],
  ['query failure', { play: new Error('offline'), diagnostics: { play_restore_unknown: 1 } }, null, 'restoreFailed', ['query']],
  ['private mode hides failure reason', { privateMode: true, play: new Error('offline') }, null, 'restoreFailed', ['query']],
  ['no billing service', { play: { ...empty, status: 'unknown', responseCode: 3 }, diagnostics: { play_restore_unavailable: 1 } }, null, 'restoreFailed', []],
  ['empty revokes cached access', { cached: true }, false, 'noPurchaseFound', [['pro', false], ['products', playWeekly, playYearly]]],
  ['query failure preserves cached access', { cached: true, play: new Error('offline') }, null, 'restoreFailed', ['query']],
]) {
  test(`Play restore: ${scenario}`, async t => {
    const run = await mount(t, options);
    const { calls, checkout } = await run('restore', outcome, title);
    assert.deepEqual(calls, ['restore', 'query', ...effects]);
    assert.equal(checkout.entitled, outcome ?? !!options.cached);
  });
}

const activeLease = ['lease', now + 25 * 60 * 60 * 1000, false, now];
for (const [scenario, action, options, outcome, title, effects] of [
  ['verified purchase', 'buySelectedPlan', {}, 'purchased', 'proPurchaseSuccessTitle', [activeLease, 'refresh', ['pro', true]]],
  ['cancelled', 'buySelectedPlan', { purchase: 'cancelled' }, 'cancelled', '', []],
  ['pending approval', 'buySelectedPlan', { purchase: 'pending' }, 'pending', 'purchasePendingTitle', []],
  ['purchase without Pro', 'buySelectedPlan', { entitlement: 'other' }, 'unconfirmed', 'purchaseFailed',
    [['lease', null, false, now], 'refresh']],
  ['refused capture lease', 'buySelectedPlan', { acceptLease: false }, 'unconfirmed', 'purchaseFailed', [activeLease]],
  ['restored Pro', 'restore', {}, true, 'proRestoreSuccessTitle', [activeLease, 'refresh', ['pro', true]]],
  ['unrelated entitlement', 'restore', { entitlement: 'other' }, false, 'noPurchaseFound', [['lease', null, false, now], 'refresh']],
  ['failed restore', 'restore', { restore: 'failed' }, null, 'restoreFailed', []],
]) {
  test(`iOS checkout: ${scenario}`, async t => {
    const run = await mount(t, { os: 'ios', ...options });
    const { calls, checkout } = await run(action, outcome, title);
    const request = action === 'restore' ? 'restore' : ['purchase', yearly];
    assert.deepEqual(calls, [request, ...(effects.length ? ['info', 'entitlements', ...effects] : [])]);
    assert.equal(checkout.entitled, outcome === true || outcome === 'purchased');
  });
}
