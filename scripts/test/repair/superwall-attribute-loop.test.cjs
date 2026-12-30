'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');
const { createStore } = require('zustand/vanilla');
const load = require('./load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');
const sdkPath = name => path.join(root, 'node_modules/expo-superwall/build/src', name);
const tick = () => new Promise(resolve => setImmediate(resolve));

function harness(options = {}) {
  let active;
  const contexts = new Map();
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const cell = () => {
    const index = active.cursor++;
    return active.slots[index] ??= {};
  };
  const memo = (factory, dependencies) => {
    const slot = cell();
    if (!same(slot.dependencies, dependencies)) {
      slot.dependencies = dependencies;
      slot.value = factory();
    }
    return slot.value;
  };
  const react = {
    createContext: () => ({ Provider: 'Provider' }), useContext: () => true,
    useMemo: memo, useCallback: (callback, deps) => memo(() => callback, deps),
    useRef: initial => { const slot = cell(); return slot.ref ??= { current: initial }; },
    useState: initial => {
      const slot = cell();
      if (!('state' in slot)) slot.state = typeof initial === 'function' ? initial() : initial;
      // React's setter is one function for the component's life.
      slot.set ??= next => { slot.state = typeof next === 'function' ? next(slot.state) : next; };
      return [slot.state, slot.set];
    },
    useEffect: (callback, dependencies) => {
      const slot = cell();
      if (same(slot.dependencies, dependencies)) return;
      slot.dependencies = dependencies;
      active.effects.push(() => { slot.cleanup?.(); slot.cleanup = callback(); });
    },
  };
  // Match the installed SDK's selector semantics while its actual store actions
  // and useSuperwall implementation run below. Native reads return fresh maps.
  const useShallow = selector => {
    const previous = react.useRef();
    return state => {
      const next = selector(state);
      const before = previous.current;
      if (before && Object.keys(before).length === Object.keys(next).length &&
          Object.keys(next).every(key => Object.is(before[key], next[key]))) return before;
      previous.current = next;
      return next;
    };
  };
  const calls = { attributes: [], tracking: [], configure: 0, configureOptions: [], pro: [], confirmations: [], snapshots: [], appListeners: new Set(), deferred: [], productRequests: [], purchases: [], playQueries: 0, placements: [] };
  const state = { hydrated: true, privateMode: false, language: 'en', marketId: 'AE',
    onboarded: true, captureOptOut: false, trialStartTs: 0, pro: false,
    transactions: [], ...options.state };
  const getStateSnapshot = () => state;
  const activity = load(path.join(root, 'src/lib/product-activity.ts'), {
    '@/lib/usage-counts': { usageCountsBuild: () => !options.tester },
  });
  calls.activity = [];
  calls.probes = [];
  const native = {
    getPresentationResult: async (...args) => {
      calls.probes.push(args);
      return options.presentation ? options.presentation(...args) : { type: 'PlacementNotFound' };
    },
    registerPlacement: async (...args) => { calls.activity.push(args); },
    configure: async (_key, config) => { calls.configure++; calls.configureOptions.push(config); },
    getSubscriptionStatus: async () => ({ status: 'INACTIVE' }),
    getCustomerInfo: async () => ({ entitlements: [] }),
    setUserAttributes: async attributes => { calls.attributes.push(attributes); },
    getUserAttributes: async () => ({ fixture: 'unchanged native attributes' }),
    setEventTrackingBehavior: async behavior => { calls.tracking.push(behavior); await options.tracking?.(behavior); },
    products: async ids => { calls.productRequests.push(ids); return options.products ? options.products(ids) : []; },
    purchase: async id => { calls.purchases.push(id); return options.purchase ? options.purchase(id) : { type: 'cancelled' }; },
    restorePurchases: async () => options.restore ? options.restore() : { result: 'restored' },
    // Only a test that states what the store entitles gets an answer; the rest
    // keep the fixture's unanswered entitlement lookup.
    ...(options.entitlements ? { getEntitlements: async () => options.entitlements() } : {}),
    addListener: () => ({ remove() {} }),
  };
  const sdk = load(sdkPath('useSuperwall.js'), {
    react, zustand: { create: initializer => {
      const store = createStore(initializer);
      return Object.assign(selector => selector(store.getState()), store);
    } },
    'zustand/shallow': { useShallow }, '../package.json': { version: '1.4.0' },
    './localResources': { resolveLocalResources: async () => undefined },
    './SuperwallExpoModule': native, './SuperwallOptions': {
      DefaultSuperwallOptions: { paywalls: { restoreFailed: {} }, logging: {} },
    },
    './utils/filterUndefined': { filterUndefined: value => value },
  });
  if (options.configured !== false) sdk.useSuperwallStore.setState({ isConfigured: true });
  const user = load(sdkPath('useUser.js'), { './useSuperwall': sdk });
  const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }), Fragment: 'Fragment' };
  // A current iPhone unless the test says otherwise: Pro is only sold where
  // automatic capture can run (iOS 16 or later).
  const rn = { Platform: { OS: options.platform ?? 'android', Version: options.osVersion ?? '27.0' }, AppState: { addEventListener: (_name, callback) => {
    calls.appListeners.add(callback);
    return { remove: () => calls.appListeners.delete(callback) };
  } }, Linking: { getInitialURL: async () => null, addEventListener: () => ({ remove() {} }) } };
  const provider = load(sdkPath('SuperwallProvider.js'), {
    react, 'react/jsx-runtime': jsx, 'react-native': rn, 'zustand/shallow': { useShallow },
    './CustomPurchaseControllerProvider': { useCustomPurchaseController: () => false },
    './SuperwallExpoModule': native, './useSuperwall': sdk,
    './useSuperwallEvents': { useSuperwallEvents() {} },
  });
  const placement = { state: { status: 'idle' }, registerPlacement: async request => { calls.placements.push(request); } };
  const resets = new Set();
  // As the store's reducer keeps it: Play's answer goes with the flag and is forgotten with it.
  const setPro = (value, confirmation) => {
    calls.pro.push(value);
    calls.confirmations.push(confirmation);
    state.pro = value;
    if (!value) { delete state.proProductId; delete state.proConfirmedAt; }
    else if (confirmation) { state.proProductId = confirmation.productId; state.proConfirmedAt = confirmation.confirmedAt; }
  };
  const ensureDurable = async () => { await options.ensureDurable?.(); };
  const productContract = load(path.join(root, 'src/lib/purchases.ts'), {
    'react-native': rn, '@/lib/complimentary-access': { complimentaryAccessUntil: () => 0 },
  });
  const deps = {
    '@/lib/product-activity': activity,
    '@/components/complimentary-refresh': { ComplimentaryRefresh: () => null },
    'expo-superwall': { ...sdk, ...user, ...provider, usePlacement: () => placement },
    'expo-localization': { useLocales: () => options.locales ?? [{ languageTag: 'en-AE', regionCode: 'AE' }] },
    react, 'react/jsx-runtime': jsx, 'react-native': rn,
    '@/components/superwall-billing-context': { WafraBillingContext: { Provider: 'Billing' },
      unavailableBilling: { available: false, configured: false, purchasePro: async () => 'unavailable' } },
    '@/lib/billing': {
      entitlementSnapshot: status => status.status === 'UNKNOWN' ? null : { active: status.status === 'ACTIVE' },
      // `lease(snapshot, index)` stands in for the native capture gate; without
      // it every answer is accepted (or none, with leaseAccepted: false).
      syncStoreCaptureEntitlement: async snapshot => {
        const index = calls.snapshots.push(snapshot) - 1;
        return options.lease ? options.lease(snapshot, index) : options.leaseAccepted !== false;
      },
    },
    '@/lib/billing-locale': load(path.join(root, 'src/lib/billing-locale.ts')),
    '@/lib/capture': { subscribeIosCaptureEntitlementReset: callback => {
      resets.add(callback);
      return () => resets.delete(callback);
    } },
    // `playNative` runs the real Play wrapper and fakes only the native bridge
    // (WafraPlayBilling.querySubscriptions, which returns SubscriptionResult.toMap()).
    '@/lib/android-play-billing': options.playNative ? load(path.join(root, 'src/lib/android-play-billing.ts'), {
      'expo-modules-core': { requireOptionalNativeModule: name => {
        assert.equal(name, 'WafraPlayBilling');
        return {
          querySubscriptions: async () => { calls.playQueries++; return options.playNative(); },
          queryProPrices: options.queryProPrices,
          purchaseQuotedPro: options.purchaseQuotedPro,
          ...(options.acknowledgeNative ? { acknowledgeSubscriptions: async () => options.acknowledgeNative() } : {}),
        };
      } },
      '@/lib/purchases': productContract,
    }) : {
      // The rules for remembering Play's answer are pure: always the shipping ones.
      ...load(path.join(root, 'src/lib/android-play-billing.ts'), {
        'expo-modules-core': { requireOptionalNativeModule: () => null }, '@/lib/purchases': productContract,
      }),
      isAndroidPlayBillingAvailable: () => options.playQueryAvailable !== false,
      isAndroidPlayCatalogAvailable: () => false,
      isAndroidPlayBillingAcknowledgementAvailable: () => options.playAcknowledgementAvailable !== false,
      queryAndroidPlaySubscriptions: async () => {
        calls.playQueries++;
        return options.querySubscriptions ? options.querySubscriptions() : { status: 'inactive', activeProductIds: [], pendingProductIds: [], responseCode: 0 };
      },
      recoverAndroidPlayAcknowledgements: async allowed => {
        if (allowed()) {
          assert.equal(state.pro, true, 'ACK must follow local grant');
          await options.acknowledge?.();
        }
      },
    },
    '@/lib/purchases': { ENTITLEMENT_ID: 'pro', trialDaysLeft: current => current.trialStartTs ? 7 : 0,
      proOffersFromProducts: productContract.proOffersFromProducts,
      proProductIdsForPlatform: productContract.proProductIdsForPlatform,
      proUsableOnThisDevice: productContract.proUsableOnThisDevice },
    '@/lib/store': { useStore: () => ({ state, getStateSnapshot, setPro, ensureDurable, setOnboardingProfile() {} }) },
    // Configure waits for Home's first frames; here the frames are always past.
    '@/lib/after-first-frames': { runAfterFirstFrames: task => {
      calls.deferred.push(task);
      if (options.framesPast !== false) task();
      return { cancel() {} };
    } },
  };
  const source = fs.readFileSync(path.join(root, 'src/components/superwall-billing-provider.native.tsx'), 'utf8') +
    '\nexport { SuperwallRuntime };';
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  const module = { exports: {} };
  Function('require', 'module', 'exports', 'process', '__DEV__', compiled)(name => {
    assert.ok(Object.hasOwn(deps, name), `unexpected dependency ${name}`);
    return deps[name];
  }, module, module.exports, { env: { EXPO_PUBLIC_SUPERWALL_ANDROID_API_KEY: 'fixture-public-key', EXPO_PUBLIC_SUPERWALL_IOS_API_KEY: 'fixture-ios-public-key' } }, false);
  const render = (key, callback) => {
    active = contexts.get(key) ?? { cursor: 0, slots: [], effects: [] };
    contexts.set(key, active);
    active.cursor = 0; active.effects = [];
    const result = callback();
    for (const effect of active.effects) effect();
    return result;
  };
  let runtimeValue = null;
  const receiveRuntime = value => { runtimeValue = value; };
  return {
    state, calls, sdk, rn, activity,
    // What an erase or a native lease reset asks of the provider.
    fireEntitlementReset() { for (const reset of [...resets]) reset(); },
    billing: () => runtimeValue,
    unmountRuntime() {
      for (const slot of contexts.get('runtime')?.slots ?? []) slot?.cleanup?.();
      contexts.delete('runtime');
    },
    async renderRuntime(count = 1) {
      for (let i = 0; i < count; i++) {
        render('runtime', () => module.exports.SuperwallRuntime({ onValue: receiveRuntime }));
        await tick();
      }
    },
    async renderProvider(count = 1, children = null) {
      const trees = [];
      for (let i = 0; i < count; i++) {
        const tree = render('wafra-provider', () => module.exports.SuperwallBillingProvider({ children }));
        trees.push(tree);
        // Configure is deferred (state updates land on the next render), so
        // the SDK element joins the tree beside the app a render later.
        const sdkElement = tree.props.children.find(child => child?.type === provider.SuperwallProvider);
        if (sdkElement) {
          const context = render('sdk-provider', () => provider.SuperwallProvider(sdkElement.props));
          // The runtime inside the SDK provider publishes the billing value up.
          const runtime = context.props.children;
          render('sdk-runtime', () => runtime.type(runtime.props));
        } else if (contexts.has('sdk-runtime')) {
          // The SDK subtree left the tree: run its effects' cleanups, as React would.
          for (const slot of contexts.get('sdk-runtime').slots) slot?.cleanup?.();
          contexts.delete('sdk-runtime');
        }
        await tick();
      }
      return trees;
    },
  };
}

test('only a saved grant enables optional SDK events on a store build', async () => {
  for (const [state, tester, expected] of [
    [{}, false, 'none'],
    [{ shareUsageCounts: true }, false, 'none'],
    [{ shareProductActivity: true, privateMode: true }, false, 'none'],
    [{ shareProductActivity: true }, true, 'none'],
    [{ shareProductActivity: true, shareUsageCounts: false }, false, 'all'],
  ]) {
    const h = harness({ configured: false, state, tester });
    await h.renderProvider(4);
    assert.equal(h.calls.configureOptions[0].eventTrackingBehavior, 'none');
    assert.equal(h.calls.tracking.at(-1), expected);
    assert.equal(h.calls.configureOptions[0].isExternalDataCollectionEnabled, false);
    assert.equal(h.calls.configure, 1);
    if (expected === 'none') assert.deepEqual(h.calls.probes, []);
  }
});

test('activity only sends fixed placements and stops the moment consent changes', async () => {
  const h = harness();
  await h.renderRuntime();
  h.activity.reportCheckoutStep('checkout_yearly');
  assert.deepEqual(h.calls.probes, []);
  h.state.shareProductActivity = true;
  await h.renderRuntime(3);
  for (const path of ['/settings', '/', '/flow', '/wallet', '/bills', '/trust/invite?token=private', '/transaction/123']) {
    h.activity.reportProductScreen(path);
    await h.renderRuntime(2);
  }
  h.activity.reportCheckoutStep('checkout_weekly');
  h.activity.reportCheckoutStep('checkout_weekly?user=private');
  h.activity.reportCheckoutStep('prices_missing');
  await tick();
  const expected = ['session_started', 'settings_viewed', 'home_viewed', 'spending_viewed',
    'wallet_viewed', 'bills_viewed', 'checkout_weekly'].map(name => 'wafra_' + name);
  assert.deepEqual(h.calls.activity.map(([key]) => key), expected);
  assert.ok(h.calls.activity.every(([, params]) => params === undefined));
  h.state.privateMode = true;
  h.activity.reportCheckoutStep('checkout_purchased');
  await h.renderRuntime();
  assert.equal(h.calls.tracking.at(-1), 'none');
  assert.deepEqual(h.calls.probes.map(([key]) => key), expected);
  h.state.shareProductActivity = false;
  h.state.privateMode = false;
  await h.renderRuntime();
  h.activity.reportCheckoutStep('checkout_purchased');
  await tick();
  assert.equal(h.calls.activity.length, expected.length);
  assert.deepEqual(h.calls.attributes, []);
});

test('a native opt-out failure stops the JS observer and retries on foreground', async () => {
  let fail = true;
  const h = harness({ state: { shareProductActivity: true }, tracking: behavior => {
    if (behavior === 'none' && fail) throw new Error('native unavailable');
  } });
  await h.renderRuntime();
  h.state.shareProductActivity = false;
  await h.renderRuntime();
  h.activity.reportCheckoutStep('checkout_weekly');
  const prior = h.calls.tracking.length;
  fail = false;
  for (const listener of h.calls.appListeners) listener('active');
  await tick();
  assert.deepEqual(h.calls.tracking.slice(prior), ['none']);
  assert.deepEqual(h.calls.activity.map(([key]) => key), ['wafra_session_started']);
});

test('no campaign, unexpected result or in-flight request can produce a paywall or survive revocation', async () => {
  let finish;
  const h = harness({ state: { shareProductActivity: true }, presentation: key => {
    if (key === 'wafra_home_viewed') return new Promise(resolve => { finish = resolve; });
    if (key === 'wafra_checkout_failed') throw new Error('offline');
    if (key === 'wafra_restore_started') return null;
    return { type: 'Paywall' };
  } });
  await h.renderRuntime();
  h.activity.reportProductScreen('/');
  h.activity.reportCheckoutStep('checkout_failed');
  h.activity.reportCheckoutStep('restore_started');
  await tick();
  assert.equal(h.calls.probes.length, 4);
  h.state.shareProductActivity = false;
  await h.renderRuntime();
  finish({ type: 'PlacementNotFound' });
  await tick();
  assert.deepEqual(h.calls.activity, []);
  assert.deepEqual(h.calls.placements, []);
});

test('only the installed SDK provider gets an inert deep link adapter', async () => {
  const metro = require(path.join(root, 'metro.config.cjs'));
  for (const os of ['android', 'ios']) {
    const request = metro.resolver.resolveRequest({ originModulePath: sdkPath('SuperwallProvider.js') }, 'react-native', os);
    const adapter = load(request.filePath, { 'react-native': { Platform: { OS: os } } });
    assert.equal(adapter.Platform.OS, os);
    assert.equal(await adapter.Linking.getInitialURL(), null);
    adapter.Linking.addEventListener('url', assert.fail).remove();
  }
  const provider = fs.readFileSync(sdkPath('SuperwallProvider.js'), 'utf8');
  assert.match(provider, /import \{ Linking, Platform \} from "react-native"/);
});

test('billing config uses the device region independently of the selected bank market', async () => {
  for (const fixture of [
    { language: 'en', marketId: 'AE', device: 'JP', want: 'en_JP' },
    { language: 'en', marketId: 'SA', device: 'US', want: 'en_US' },
    { language: 'ar', marketId: 'AE', device: 'KW', want: 'ar_KW' },
    { language: 'en', marketId: 'SA', device: 'SA', want: 'en_SA' },
  ]) {
    const h = harness({ configured: false,
      state: { language: fixture.language, marketId: fixture.marketId },
      locales: [{ languageTag: 'en-' + fixture.device, regionCode: fixture.device }],
    });
    await h.renderProvider(4);
    assert.equal(h.calls.configureOptions[0]?.localeIdentifier, fixture.want);
    assert.equal(h.calls.configure, 1, 'the locale fix must not reconfigure the SDK');
  }
});

test('unchanged app state settles without optional metadata or event collection', async () => {
  const h = harness();
  await h.renderRuntime(20);
  assert.equal(h.calls.attributes.length, 0);
  assert.deepEqual(h.calls.tracking, ['none']);
  assert.equal(h.calls.appListeners.size, 1);
});

test('iOS SDK user/customer/entitlement changes do not write attributes and entitlement synchronization still runs', async () => {
  const h = harness({ platform: 'ios' });
  await h.renderRuntime(3);
  for (let i = 0; i < 6; i++) {
    h.sdk.useSuperwallStore.setState({ user: { changed: i }, customerInfo: { revision: i },
      subscriptionStatus: { status: 'ACTIVE', entitlements: [{ id: 'pro' }] } });
    await h.renderRuntime(2);
  }
  assert.equal(h.calls.attributes.length, 0);
  assert.deepEqual(h.calls.tracking, ['none']);
  assert.deepEqual(h.calls.pro, [true]);
  assert.ok(h.calls.snapshots.length >= 6);
});

test('ledger and onboarding changes never send targeting attributes', async () => {
  const h = harness();
  await h.renderRuntime(3);
  h.state.transactions = [{ id: 'fixture-row', amountFils: 100 }];
  h.state.userName = 'Fixture';
  await h.renderRuntime(3);
  assert.equal(h.calls.attributes.length, 0);
  for (const patch of [{ language: 'ar' }, { marketId: 'SA' }, { captureOptOut: true },
    { onboardingProfile: { focus: 'bills', tracking: 'none', intention: 'control' } }, { trialStartTs: 123 }]) {
    const before = h.calls.attributes.length;
    Object.assign(h.state, patch);
    await h.renderRuntime(3);
    assert.equal(h.calls.attributes.length, before);
  }
  assert.ok(h.calls.attributes.every(attributes => !('transactions' in attributes) && !('userName' in attributes)));
});

test('leaving Private Mode never re-enables optional Superwall collection', async () => {
  const h = harness({ state: { privateMode: true } });
  await h.renderRuntime(4);
  assert.equal(h.calls.attributes.length, 0);
  assert.deepEqual(h.calls.tracking, ['none']);
  h.state.privateMode = false;
  await h.renderRuntime(5);
  assert.equal(h.calls.attributes.length, 0);
  assert.deepEqual(h.calls.tracking, ['none']);
  h.state.privateMode = true;
  h.state.language = 'ar';
  await h.renderRuntime(5);
  assert.equal(h.calls.attributes.length, 0);
  assert.ok(h.calls.tracking.every(value => value === 'none'));
});

test('the SDK is configured without preloading paywall web views, on every platform and run', async () => {
  for (const options of [
    { platform: 'ios' },
    { platform: 'android' },
    { platform: 'ios', state: { onboarded: false } },
  ]) {
    const h = harness({ configured: false, ...options });
    await h.renderProvider(4);
    assert.equal(h.calls.configure, 1);
    assert.equal(h.calls.configureOptions[0]?.paywalls?.shouldPreload, false,
      'paywalls are not preloaded at launch (their web views are built on the main thread)');
    assert.equal(h.calls.configureOptions[0]?.paywalls?.isHapticFeedbackEnabled, true, 'the other paywall options are unchanged');
  }
});

test('iOS is not configured to observe purchases: SuperwallKit refuses purchase() while observing', async () => {
  // SuperwallKit 4.16.1 Superwall.purchase(_:) logs "You cannot make purchases using Superwall.shared.purchase(_:)
  // while the SuperwallOption shouldObservePurchases is set to true" and returns `cancelled` without calling
  // StoreKit; Wafra's Pro button then did nothing. Observed on a hosted simulator, run 43468388532.
  for (const state of [{}, { onboarded: false }]) {
    const h = harness({ configured: false, platform: 'ios', state });
    await h.renderProvider(4);
    assert.equal(h.calls.configure, 1);
    assert.strictEqual(h.calls.configureOptions[0]?.shouldObservePurchases, false,
      'iOS must not set shouldObservePurchases: the SDK would refuse every purchase');
  }
});

test('iOS purchase and restore go straight to the store and need no preloaded paywall', async () => {
  let restores = 0;
  const h = harness({ platform: 'ios',
    products: async () => [planProduct('yearly')],
    purchase: async () => ({ type: 'purchased' }),
    restore: async () => { restores += 1; return { result: 'restored' }; } });
  await h.renderRuntime();
  const billing = h.billing();
  const offers = await billing.fetchProOffers();
  assert.equal(offers.length, 1, 'the store price lookup works without any paywall');
  // The fixture's entitlement stays inactive, so the honest answer after a completed
  // checkout is "unconfirmed"; what matters here is that checkout ran at all.
  assert.equal(await billing.purchasePro(offers[0].productId, offers[0]), 'unconfirmed');
  assert.deepEqual(h.calls.purchases, [offers[0].productId], 'the purchase reaches the native store call with the chosen product');
  await billing.restorePro();
  assert.equal(restores, 1, 'restore reaches the native store call');
  const source = fs.readFileSync(path.join(root, 'src/components/superwall-billing-provider.native.tsx'), 'utf8');
  assert.doesNotMatch(source, /preloadAllPaywalls|preloadPaywalls/, 'nothing on the purchase path asks for a preload');
});

// Pro only gates automatic capture, which an iPhone below iOS 16 cannot run.
// The App Store would still take the money, so the billing seam must refuse.
test('an iPhone that cannot run automatic capture is never offered or sold a plan, whatever the store returns', async () => {
  for (const osVersion of ['15.8.3', '15.1', 'unknown']) {
    const h = harness({ platform: 'ios', osVersion,
      products: async () => [planProduct('yearly'), planProduct('weekly')],
      purchase: async () => ({ type: 'purchased' }) });
    await h.renderRuntime();
    const billing = h.billing();
    assert.deepEqual(await billing.fetchProOffers(), [], osVersion);
    assert.deepEqual(h.calls.productRequests, [], 'the store is not even asked for prices');
    assert.equal(h.state.pro, false);
  }
  const current = harness({ platform: 'ios', osVersion: '16.0', products: async () => [planProduct('yearly')] });
  await current.renderRuntime();
  assert.equal((await current.billing().fetchProOffers()).length, 1, 'iOS 16 is sold the plan as before');
});

// The purchase guard is its own line of defence: even with a plan this session
// was allowed to buy, checkout must not open once the phone cannot use Pro.
test('checkout refuses on a phone Pro cannot serve even for a plan that was just offered', async () => {
  const h = harness({ platform: 'ios', products: async () => [planProduct('yearly')],
    purchase: async () => ({ type: 'purchased' }) });
  await h.renderRuntime();
  const [offer] = await h.billing().fetchProOffers();
  assert.ok(offer, 'the plan is offered on a current iPhone');
  h.rn.Platform.Version = '15.8.3';
  assert.equal(await h.billing().purchasePro(offer.productId, offer), 'unavailable');
  assert.deepEqual(h.calls.purchases, [], 'no checkout is opened');
  h.rn.Platform.Version = '27.0';
  assert.notEqual(await h.billing().purchasePro(offer.productId, offer), 'unavailable');
  assert.deepEqual(h.calls.purchases, [offer.productId], 'the same call reaches the store on a phone that can use Pro');
});

test('the billing SDK is not started on an iPhone that cannot run automatic capture', async () => {
  const old = harness({ configured: false, platform: 'ios', osVersion: '15.8.3', state: { onboarded: false } });
  const trees = await old.renderProvider(4);
  assert.equal(old.calls.configure, 0, 'no SDK, so no checkout, hosted paywall or SDK data collection there');
  const billing = trees.at(-1).props.children.find(child => child?.type === 'Billing').props.value;
  assert.equal(billing.available, false);
  assert.equal(await billing.purchasePro('wafra_pro_yearly'), 'unavailable');
  const current = harness({ configured: false, platform: 'ios', osVersion: '16.0', state: { onboarded: false } });
  await current.renderProvider(3);
  assert.equal(current.calls.configure, 1, 'iOS 16 starts it as before');
});

// The native capture gate keeps the revision of the last store answer and
// refuses one that is not later. When it refuses, neither Pro nor the lease is
// written, so the customer must not be told Pro is active.
test('a store answer the capture gate refuses is reported as not confirmed, never as Pro', async () => {
  const store = { products: async () => [planProduct('yearly')], purchase: async () => ({ type: 'purchased' }),
    entitlements: async () => ({ active: [{ id: 'pro' }], inactive: [] }) };
  const refused = harness({ platform: 'ios', leaseAccepted: false, ...store });
  await refused.renderRuntime();
  const offers = await refused.billing().fetchProOffers();
  assert.equal(await refused.billing().purchasePro(offers[0].productId, offers[0]), 'unconfirmed');
  assert.equal(refused.state.pro, false, 'Pro is not switched on');
  assert.deepEqual(refused.calls.pro, []);
  assert.equal(await refused.billing().restorePro(), null, 'Restore says it could not check, not that nothing was bought');

  const accepted = harness({ platform: 'ios', ...store });
  await accepted.renderRuntime();
  const again = await accepted.billing().fetchProOffers();
  assert.equal(await accepted.billing().purchasePro(again[0].productId, again[0]), 'purchased');
  assert.equal(accepted.state.pro, true);
  assert.equal(await accepted.billing().restorePro(), true);

  const none = harness({ platform: 'ios', leaseAccepted: false, ...store,
    entitlements: async () => ({ active: [], inactive: [{ id: 'pro' }] }) });
  await none.renderRuntime();
  assert.equal(await none.billing().restorePro(), false, 'a store with no Pro entitlement still answers "nothing found"');
});

// Another answer can overtake the checkout's own while it is in flight: the
// SDK publishes customer info before the new status, and the provider then
// applies the status it still holds. That older answer must not stand.
test('a checkout answer overtaken by an older one is applied again, and announced by where the phone ended up', async () => {
  const stage = async ({ refuseVerifiedAfterOvertake = false } = {}) => {
    let h;
    let applied = 0;
    let entitled = false;
    const order = [];
    h = harness({ platform: 'ios', products: async () => [planProduct('yearly')],
      purchase: async () => { entitled = true; return { type: 'purchased' }; },
      entitlements: async () => (entitled ? { active: [{ id: 'pro' }], inactive: [] } : { active: [], inactive: [{ id: 'pro' }] }),
      lease: async snapshot => {
        const index = ++applied;
        order.push(`${index}:${snapshot.active ? 'active' : 'inactive'}`);
        if (index === 2) {
          // The checkout's verified answer. While the gate is writing it, the
          // provider replays the inactive answer it held before.
          h.fireEntitlementReset();
          return true;
        }
        if (index === 3) {
          // That replay lands after the checkout's own answer has returned.
          await tick();
          await tick();
          return true;
        }
        return !(refuseVerifiedAfterOvertake && snapshot.active);
      } });
    await h.renderRuntime();
    assert.equal(await h.billing().restorePro(), false, 'the answer held before checkout is inactive');
    const [offer] = await h.billing().fetchProOffers();
    const outcome = await h.billing().purchasePro(offer.productId, offer);
    return { outcome, pro: h.state.pro, order };
  };
  const landed = await stage();
  assert.deepEqual(landed.order, ['1:inactive', '2:active', '3:inactive', '4:active'],
    'the verified answer is applied again after the one that overtook it');
  assert.deepEqual({ outcome: landed.outcome, pro: landed.pro }, { outcome: 'purchased', pro: true });
  // When the gate then refuses the verified answer, Pro is not on and the
  // checkout must not say it is.
  const refused = await stage({ refuseVerifiedAfterOvertake: true });
  assert.deepEqual({ outcome: refused.outcome, pro: refused.pro }, { outcome: 'unconfirmed', pro: false });
});

// The gate refuses a second, different answer carrying the same revision, so
// two answers taken in one millisecond must not share one.
test('every answer sent to the capture gate carries a later revision than the one before, even within one millisecond', async () => {
  const realNow = Date.now;
  const frozen = realNow();
  Date.now = () => frozen;
  try {
    let last = -Infinity;
    const revisions = [];
    const h = harness({ platform: 'ios', products: async () => [planProduct('yearly')],
      purchase: async () => ({ type: 'purchased' }),
      entitlements: async () => ({ active: [{ id: 'pro' }], inactive: [] }),
      // The real gate: accept only a revision later than the last one.
      lease: snapshot => {
        revisions.push(snapshot.requestDateMs);
        if (!(snapshot.requestDateMs > last)) return false;
        last = snapshot.requestDateMs;
        return true;
      } });
    await h.renderRuntime();
    const [offer] = await h.billing().fetchProOffers();
    assert.equal(await h.billing().purchasePro(offer.productId, offer), 'purchased', 'a frozen clock does not turn a purchase into a refusal');
    assert.equal(await h.billing().restorePro(), true);
    assert.ok(revisions.length >= 2, `several answers were applied (${revisions.length})`);
    for (let i = 1; i < revisions.length; i++) assert.ok(revisions[i] > revisions[i - 1], `${revisions[i]} > ${revisions[i - 1]}`);
    assert.equal(revisions[0], frozen, 'the first keeps the time it was taken');
  } finally {
    Date.now = realNow;
  }
});

test('actual SDK provider configures once across unrelated app and SDK snapshots', async () => {
  const h = harness({ configured: false });
  await h.renderProvider(5);
  assert.equal(h.calls.configure, 1);
  assert.equal(h.calls.deferred.length, 1, 'an onboarded launch defers configure past Home\'s first frames, once');
  h.state.transactions = [{ id: 'fixture-row' }];
  h.sdk.useSuperwallStore.setState({ user: { changed: true } });
  await h.renderProvider(5);
  assert.equal(h.calls.configure, 1);
});

// The app below the billing provider keeps ONE element shape from before
// hydration through configure: switching the wrapper type remounted the
// router, lock and onboarding exactly as Home appeared.
test('the app keeps its place and wrapper across hydration and a deferred configure', async () => {
  const app = { type: 'App', props: {} };
  const h = harness({ configured: false, framesPast: false, state: { hydrated: false } });
  const appSlot = (tree) => {
    const index = tree.props.children.findIndex(child => child?.type === 'Billing');
    return { index, element: tree.props.children[index] };
  };
  const [before] = await h.renderProvider(1, app);
  const unhydrated = appSlot(before);
  assert.ok(unhydrated.index >= 0);
  assert.equal(unhydrated.element.props.children, app);
  assert.equal(unhydrated.element.props.value.available, false, 'before hydration: no storefront');
  h.state.hydrated = true;
  const [hydrated] = await h.renderProvider(1, app);
  assert.deepEqual([appSlot(hydrated).index, appSlot(hydrated).element.props.children], [unhydrated.index, app]);
  assert.equal(h.calls.configure, 0, 'configure waits for Home to settle');
  assert.equal(appSlot(hydrated).element.props.value.available, true);
  assert.equal(appSlot(hydrated).element.props.value.configured, false, 'checkout is not offered before configure');
  assert.equal(await appSlot(hydrated).element.props.value.purchasePro('yearly'), 'unavailable');
  assert.deepEqual(h.calls.pro, [], 'the stored Pro flag stands until the store answers');
  assert.equal(h.calls.deferred.length, 1);
  h.calls.deferred[0]();
  const configured = await h.renderProvider(3, app);
  for (const tree of configured) {
    assert.deepEqual([appSlot(tree).index, appSlot(tree).element.props.children], [unhydrated.index, app],
      'the same wrapper at the same position: React keeps the app mounted');
  }
  assert.equal(h.calls.configure, 1);
});

test('a screen that needs checkout before Home settles configures at once', async () => {
  const h = harness({ configured: false, framesPast: false });
  const [first] = await h.renderProvider(1);
  const billing = first.props.children.find(child => child?.type === 'Billing').props.value;
  assert.equal(billing.configured, false);
  assert.equal(h.calls.configure, 0);
  billing.configureNow();
  await h.renderProvider(2);
  assert.equal(h.calls.configure, 1, 'the Pro screen does not wait out the launch delay');
});

test('first run configures without waiting: onboarding can offer checkout', async () => {
  const h = harness({ configured: false, framesPast: false, state: { onboarded: false } });
  await h.renderProvider(3);
  assert.equal(h.calls.deferred.length, 0);
  assert.equal(h.calls.configure, 1);
});

// Erase everything un-hydrates the store, which unmounts the SDK subtree. Its
// last billing value must not be offered by the next one for even a commit.
test('a runtime that unmounts takes its billing value with it', async () => {
  const h = harness({ configured: false, state: { onboarded: false } });
  const billingOf = (tree) => tree.props.children.find(child => child?.type === 'Billing').props.value;
  const settled = await h.renderProvider(4);
  const live = billingOf(settled.at(-1));
  assert.equal(live.available, true);
  assert.equal(live.configureNow, undefined, 'the runtime\'s own value, not the configuring placeholder');
  h.state.hydrated = false;
  const [erased] = await h.renderProvider(1);
  assert.equal(billingOf(erased).available, false);
  h.state.hydrated = true;
  const [rehydrated] = await h.renderProvider(1);
  assert.notEqual(billingOf(rehydrated), live, 'the old runtime\'s value is gone');
  assert.equal(typeof billingOf(rehydrated).configureNow, 'function', 'configuring until the new runtime answers');
});

// Run the actual provider and installed SDK wrapper. Control only native product
// replies, so the allowlist is exercised through the same boundary as checkout.
const planProduct = plan => ({
  productIdentifier: `wafra_pro_${plan}`, fullIdentifier: `wafra_pro_${plan}:${plan}:sw-none`,
  localizedPrice: plan === 'weekly' ? '$4.99' : '$49.99',
  hasFreeTrial: false, subscriptionPeriod: { value: 1, unit: plan === 'weekly' ? 'week' : 'year' },
});
const productId = plan => planProduct(plan).fullIdentifier;
function deferredProductReply() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test('a newer pending or failed price lookup cannot buy a previously returned offer', async () => {
  const pending = deferredProductReply();
  let responses = 0;
  const h = harness({ products: () => ++responses === 1 ? [planProduct('weekly')] : pending.promise });
  await h.renderRuntime();
  const billing = h.billing();
  assert.equal(await billing.purchasePro(productId('weekly')), 'unavailable');
  const [offered] = await billing.fetchProOffers();
  assert.equal(offered.productId, productId('weekly'));
  const latest = billing.fetchProOffers();
  assert.equal(await billing.purchasePro(productId('weekly'), offered), 'unavailable');
  assert.equal(h.calls.purchases.length, 0);
  pending.reject(new Error('simulated product lookup failed'));
  assert.deepEqual(Array.from(await latest), []);
  assert.equal(await billing.purchasePro(productId('weekly'), offered), 'unavailable');
  assert.equal(h.calls.purchases.length, 0);
});

test('a thrown latest lookup leaves no previously loaded product authorized', async () => {
  let fail = false;
  const h = harness({ products: async () => {
    if (fail) throw new Error('simulated store failure');
    return [planProduct('weekly')];
  } });
  await h.renderRuntime();
  const [offered] = await h.billing().fetchProOffers();
  fail = true;
  assert.deepEqual(Array.from(await h.billing().fetchProOffers()), []);
  assert.equal(await h.billing().purchasePro(productId('weekly'), offered), 'unavailable');
  assert.deepEqual(h.calls.purchases, []);
});

test('an older successful lookup returns no stale offers and cannot replace the latest allowlist', async () => {
  const first = deferredProductReply(), second = deferredProductReply();
  const replies = [first, second];
  const h = harness({ products: () => replies.shift().promise });
  await h.renderRuntime();
  const older = h.billing().fetchProOffers(), latest = h.billing().fetchProOffers();
  second.resolve([planProduct('yearly')]);
  assert.equal((await latest)[0].productId, productId('yearly'));
  first.resolve([planProduct('weekly')]);
  assert.deepEqual(Array.from(await older), []);
  assert.equal(await h.billing().purchasePro(productId('weekly')), 'unavailable');
  assert.equal(await h.billing().purchasePro(productId('yearly'), (await latest)[0]), 'cancelled');
  assert.deepEqual(h.calls.purchases, [productId('yearly')]);
});

test('an older failure cannot revoke a successful newer price lookup', async () => {
  const first = deferredProductReply(), second = deferredProductReply();
  const replies = [first, second];
  const h = harness({ products: () => replies.shift().promise });
  await h.renderRuntime();
  const older = h.billing().fetchProOffers(), latest = h.billing().fetchProOffers();
  second.resolve([planProduct('yearly')]);
  await latest;
  first.reject(new Error('superseded store failure'));
  assert.deepEqual(Array.from(await older), []);
  assert.equal(await h.billing().purchasePro(productId('yearly'), (await latest)[0]), 'cancelled');
  assert.deepEqual(h.calls.purchases, [productId('yearly')]);
});

test('a latest empty catalog keeps an older pending response from authorizing a purchase', async () => {
  const first = deferredProductReply(), second = deferredProductReply();
  const replies = [first, second];
  const h = harness({ products: () => replies.shift().promise });
  await h.renderRuntime();
  const older = h.billing().fetchProOffers(), latest = h.billing().fetchProOffers();
  second.resolve([]);
  assert.deepEqual(Array.from(await latest), []);
  first.resolve([planProduct('weekly')]);
  assert.deepEqual(Array.from(await older), []);
  assert.equal(await h.billing().purchasePro(productId('weekly')), 'unavailable');
  assert.deepEqual(h.calls.purchases, []);
});

test('an unconfigured replacement lookup invalidates in-flight and cached product authorization', async () => {
  const pending = deferredProductReply();
  const h = harness({ products: () => pending.promise });
  await h.renderRuntime();
  const oldFetch = h.billing().fetchProOffers();
  await tick();
  h.sdk.useSuperwallStore.setState({ isConfigured: false });
  await h.renderRuntime();
  assert.deepEqual(Array.from(await h.billing().fetchProOffers()), []);
  pending.resolve([planProduct('weekly')]);
  assert.deepEqual(Array.from(await oldFetch), []);
  h.sdk.useSuperwallStore.setState({ isConfigured: true });
  await h.renderRuntime();
  assert.equal(await h.billing().purchasePro(productId('weekly')), 'unavailable');
  assert.deepEqual(h.calls.purchases, []);
});

const ownedPlaySubscription = { status: 'active', activeProductIds: ['wafra_pro_yearly'], pendingProductIds: [], responseCode: 0 };
const emptyPlaySubscriptions = { status: 'inactive', activeProductIds: [], pendingProductIds: [], responseCode: 0 };
const unavailablePlaySubscriptions = { status: 'unknown', activeProductIds: [], pendingProductIds: [], responseCode: 2 };

const freshPlayPrice = {
  productId: productId('yearly'), priceString: 'د.ك ١٥٫٣٢١', currencyCode: 'KWD', priceMicros: '15321000',
};

test('two surfaces cannot buy a newer quote for the same SKU from an older displayed offer', async () => {
  const h = harness({ products: () => [planProduct('yearly')] });
  await h.renderRuntime();
  const [first] = await h.billing().fetchProOffers();
  const [latest] = await h.billing().fetchProOffers();
  assert.equal(await h.billing().purchasePro(first.productId, first), 'unavailable');
  assert.equal(await h.billing().purchasePro(latest.productId), 'unavailable');
  assert.deepEqual(h.calls.purchases, []);
  assert.equal(await h.billing().purchasePro(latest.productId, latest), 'cancelled');
});

test('a quote refused at the Play checkout check is invalidated immediately', async () => {
  let attempts = 0;
  const h = harness({
    playNative: () => emptyPlaySubscriptions, products: () => [],
    queryProPrices: async () => [freshPlayPrice],
    purchaseQuotedPro: async () => { attempts++; return 'unavailable'; },
  });
  await h.renderRuntime();
  const [offered] = await h.billing().fetchProOffers();
  assert.equal(await h.billing().purchasePro(offered.productId, offered), 'unavailable');
  assert.equal(await h.billing().purchasePro(offered.productId, offered), 'unavailable');
  assert.equal(attempts, 1);
  assert.deepEqual(h.calls.purchases, []);
});

test('a cached SDK failure recovers through fresh Play and buys only the quoted plan once', async () => {
  let read = 0;
  const paid = [];
  const h = harness({
    products: () => { throw new Error('cached product lookup failure'); },
    playNative: () => paid.length ? ownedPlaySubscription : emptyPlaySubscriptions,
    queryProPrices: async () => { read++; return [{ ...freshPlayPrice, privateField: 'ignored' }]; },
    purchaseQuotedPro: async quote => { paid.push({ ...quote }); return 'purchased'; },
  });
  await h.renderRuntime();
  const signals = [];
  const offers = await h.billing().fetchProOffers(signal => signals.push(signal));
  assert.equal(read, 1);
  assert.equal(h.calls.productRequests.length, 1);
  assert.deepEqual(signals, ['play_prices_recovered']);
  assert.deepEqual(offers.map(offer => ({ ...offer })).at(0), {
    plan: 'yearly', productId: productId('yearly'), priceString: freshPlayPrice.priceString,
    price: 15.321, currencyCode: 'KWD',
  });
  assert.equal(await h.billing().purchasePro(productId('weekly')), 'unavailable');
  const purchase = h.billing().purchasePro(productId('yearly'), offers[0]);
  assert.equal(await h.billing().purchasePro(productId('yearly'), offers[0]), 'unavailable');
  assert.equal(await purchase, 'purchased');
  assert.deepEqual(paid, [freshPlayPrice]);
  assert.deepEqual(h.calls.purchases, [], 'the SDK string lookup was never used for checkout');
  assert.equal(h.state.pro, true);
});

test('a frozen SDK lookup falls back to Play and a stale reply cannot replace that quote', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const frozen = deferredProductReply();
  const h = harness({
    playNative: () => emptyPlaySubscriptions,
    products: () => frozen.promise,
    queryProPrices: async () => [freshPlayPrice],
    purchaseQuotedPro: async () => 'purchased',
  });
  await h.renderRuntime();
  const lookup = h.billing().fetchProOffers();
  await tick();
  t.mock.timers.tick(4000);
  await tick();
  const offers = await lookup;
  assert.equal(offers.length, 1);
  frozen.resolve([planProduct('weekly')]);
  await tick();
  assert.equal(await h.billing().purchasePro(productId('weekly')), 'unavailable');
  assert.equal(await h.billing().purchasePro(productId('yearly'), offers[0]), 'unconfirmed');
  assert.equal(h.state.pro, false, 'even a native purchase requires independent Play ownership');
});

test('a delayed native price cannot replace the latest authorized catalog', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = deferredProductReply();
  let attempts = 0, nativeBuys = 0, reads = 0;
  const h = harness({
    playNative: () => emptyPlaySubscriptions,
    products: () => attempts++ === 0 ? [] : [planProduct('weekly')],
    queryProPrices: async () => { reads++; return pending.promise; },
    purchaseQuotedPro: async () => { nativeBuys++; return 'pending'; },
  });
  await h.renderRuntime();
  const delayed = h.billing().fetchProOffers();
  await tick();
  t.mock.timers.tick(650);
  await tick();
  assert.equal(reads, 1);
  const [weekly] = await h.billing().fetchProOffers();
  pending.resolve([freshPlayPrice]);
  assert.equal((await delayed).length, 0);
  assert.equal(await h.billing().purchasePro(productId('yearly')), 'unavailable');
  assert.equal(await h.billing().purchasePro(productId('weekly'), weekly), 'cancelled');
  assert.equal(nativeBuys, 0);
});

test('a returned SDK promotion or wrong cadence is blocked without reaching a different catalog', async () => {
  for (const invalid of [{ hasFreeTrial: true }, { subscriptionPeriod: { unit: 'day', value: 2 } }]) {
    let reads = 0;
    const h = harness({
      playNative: () => emptyPlaySubscriptions,
      products: () => [{ ...planProduct('yearly'), ...invalid }],
      queryProPrices: async () => { reads++; return [freshPlayPrice]; },
      purchaseQuotedPro: async () => 'purchased',
    });
    await h.renderRuntime();
    assert.equal((await h.billing().fetchProOffers()).length, 0);
    assert.equal(reads, 0);
    assert.equal(await h.billing().purchasePro(productId('yearly')), 'unavailable');
  }
});

test('Play recovers from an empty catalog or SDK error with a single fresh lookup, never a purchase', async () => {
  for (const fail of [() => [], () => { throw new Error('offline'); }]) {
    let calls = 0;
    const h = harness({ products: () => ++calls === 1 ? fail() : [planProduct('weekly'), planProduct('yearly')] });
    const signals = [];
    await h.renderRuntime();
    const offers = await h.billing().fetchProOffers(key => signals.push(key));
    assert.equal(offers.length, 2);
    assert.equal(calls, 2);
    assert.deepEqual(signals, ['play_prices_recovered']);
    assert.deepEqual(h.calls.purchases, []);
  }
});

test('Play stops after one retry and never relaxes validation to display incompatible offers', async () => {
  for (const [products, signal, attempts] of [
    [() => [], 'play_catalog_empty', 2],
    [() => { throw new Error('offline'); }, 'play_catalog_error', 2],
    [() => [{ ...planProduct('weekly'), hasFreeTrial: true }], 'play_catalog_rejected', 1],
  ]) {
    const h = harness({ products });
    const signals = [];
    await h.renderRuntime();
    assert.equal((await h.billing().fetchProOffers(key => signals.push(key))).length, 0);
    assert.deepEqual(signals, [signal]);
    assert.equal(h.calls.productRequests.length, attempts);
    assert.equal(await h.billing().purchasePro(productId('weekly')), 'unavailable');
  }
});

test('a failed direct Play price read says why, and only a quick passing failure is asked once more', async () => {
  for (const [replies, signals, reads, plans] of [
    // Billing unavailable (no Play account), wrong setup, and a native timeout: asking again cannot help.
    [[{ responseCode: 3 }], ['play_catalog_error', 'play_catalog_unavailable'], 1, 0],
    [[{ responseCode: 5 }], ['play_catalog_error', 'play_catalog_refused'], 1, 0],
    [[{ responseCode: -3 }], ['play_catalog_error', 'play_catalog_connection'], 1, 0],
    [[{ responseCode: 2 }, [freshPlayPrice]], ['play_prices_recovered'], 2, 1],
    [[{ responseCode: -1 }, []], ['play_catalog_empty'], 2, 0],
    [[{ responseCode: 12 }, { responseCode: 12 }], ['play_catalog_error', 'play_catalog_connection'], 2, 0],
    // An older binary returns null, and an unknown code is never passed on.
    [[null], ['play_catalog_error'], 1, 0],
    [[{ responseCode: 999 }], ['play_catalog_error'], 1, 0],
  ]) {
    let read = 0;
    const h = harness({ playNative: () => emptyPlaySubscriptions, products: () => [],
      queryProPrices: async () => replies[read++], purchaseQuotedPro: async () => 'purchased' });
    await h.renderRuntime();
    const seen = [];
    assert.equal((await h.billing().fetchProOffers((...keys) => seen.push(...keys))).length, plans);
    assert.deepEqual(seen, signals);
    assert.equal(read, reads);
    assert.deepEqual(h.calls.purchases, []);
  }
});

test('a second direct Play read cannot displace a newer lookup', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let lookups = 0, reads = 0;
  const h = harness({ playNative: () => emptyPlaySubscriptions,
    products: () => lookups++ === 0 ? [] : [planProduct('weekly')],
    queryProPrices: async () => { reads++; return { responseCode: 2 }; }, purchaseQuotedPro: async () => 'purchased' });
  await h.renderRuntime();
  const old = h.billing().fetchProOffers();
  await tick(); t.mock.timers.tick(650); await tick();
  const [weekly] = await h.billing().fetchProOffers();
  t.mock.timers.tick(650);
  assert.equal((await old).length, 0);
  assert.equal(reads, 1);
  assert.equal(await h.billing().purchasePro(productId('weekly'), weekly), 'cancelled');
});

test('Play never lets a scheduled retry displace a newer lookup', async () => {
  let calls = 0;
  const h = harness({ products: () => ++calls === 1 ? [] : [planProduct('yearly')] });
  await h.renderRuntime();
  const old = h.billing().fetchProOffers();
  await tick();
  const current = await h.billing().fetchProOffers();
  assert.equal(current.length, 1);
  assert.equal((await old).length, 0);
  assert.equal(calls, 2);
  assert.equal(await h.billing().purchasePro(productId('yearly'), current[0]), 'cancelled');
});

test('Play retries the read only after a transient restore failure, never the store action', async () => {
  for (const [code, signal, result] of [
    [-1, 'play_restore_recovered', true], [12, 'play_restore_recovered', true],
    [3, 'play_restore_unavailable', null], [5, 'play_restore_unknown', null],
  ]) {
    let queries = 0, restores = 0;
    const h = harness({ restore: async () => { restores++; return { result: 'restored' }; },
      playNative: () => ++queries === 1 ? emptyPlaySubscriptions : queries === 2
        ? { ...unavailablePlaySubscriptions, responseCode: code } : ownedPlaySubscription });
    await h.renderRuntime();
    const signals = [];
    assert.equal(await h.billing().restorePro(key => signals.push(key)), result);
    assert.deepEqual(signals, [signal]);
    assert.equal(queries, result ? 3 : 2);
    assert.equal(restores, 1);
    assert.deepEqual(h.calls.purchases, []);
  }
});

test('Android grants purchased access from a fresh successful Play query despite stale SDK inactive state', async () => {
  const h = harness({ querySubscriptions: async () => ownedPlaySubscription });
  await h.renderRuntime(3);
  assert.equal(h.state.pro, true);
  assert.deepEqual(h.calls.pro, [true]);
});

test('Android foreground success with no owned subscriptions revokes paid access and preserves Founder', async () => {
  let reply = ownedPlaySubscription;
  const h = harness({ state: { pro: true, founderPro: true, complimentaryIssuedAt: 123 }, querySubscriptions: async () => reply });
  h.sdk.useSuperwallStore.setState({ subscriptionStatus: { status: 'ACTIVE', entitlements: [{ id: 'pro' }] } });
  await h.renderRuntime(3);
  reply = emptyPlaySubscriptions;
  for (const listener of h.calls.appListeners) listener('active');
  await tick();
  assert.equal(h.state.pro, false);
  assert.equal(h.state.founderPro, true);
  assert.equal(h.state.complimentaryIssuedAt, 123);
});

const returnToWafra = async h => { for (const listener of h.calls.appListeners) listener('active'); await tick(); };

test('Android remembers which plan Play confirmed and when, without a ledger write on every return', async t => {
  let clock = Date.UTC(2026, 11, 22, 9);
  t.mock.method(Date, 'now', () => clock);
  let reply = ownedPlaySubscription;
  // Already Pro before Wafra kept this: the flag alone says nothing about Play.
  const h = harness({ state: { pro: true }, querySubscriptions: async () => reply });
  const remembered = () => ({ ...h.calls.confirmations.at(-1) });
  await h.renderRuntime(3);
  assert.deepEqual(h.calls.pro, [true]);
  assert.deepEqual(remembered(), { productId: 'wafra_pro_yearly', confirmedAt: clock });
  clock += 59 * 60_000;
  await returnToWafra(h);
  assert.equal(h.calls.pro.length, 1, 'an answer from the last hour stands');
  clock += 2 * 60_000;
  await returnToWafra(h);
  assert.deepEqual(remembered(), { productId: 'wafra_pro_yearly', confirmedAt: clock });
  assert.equal(h.calls.pro.length, 2);
  // A changed plan has another grace, so it does not wait for the hour.
  reply = { ...ownedPlaySubscription, activeProductIds: ['wafra_pro_weekly'] };
  clock += 1000;
  await returnToWafra(h);
  assert.deepEqual(remembered(), { productId: 'wafra_pro_weekly', confirmedAt: clock });
  // The clock was moved back: a stamp from the future is replaced, not kept.
  clock -= 3 * 86_400_000;
  await returnToWafra(h);
  assert.deepEqual(remembered(), { productId: 'wafra_pro_weekly', confirmedAt: clock });
  assert.deepEqual(h.calls.pro, [true, true, true, true]);
});

test('Android only a confirmed active answer is remembered, and an ended plan forgets it', async t => {
  let clock = Date.UTC(2026, 11, 22, 9);
  t.mock.method(Date, 'now', () => clock);
  const saved = { pro: true, proProductId: 'wafra_pro_yearly', proConfirmedAt: clock - 20 * 86_400_000 };
  let reply = unavailablePlaySubscriptions;
  const h = harness({ state: { ...saved }, querySubscriptions: async () => reply });
  await h.renderRuntime(3);
  for (let i = 0; i < 5; i++) { clock += 86_400_000; await returnToWafra(h); }
  assert.deepEqual(h.calls.pro, [], 'offline openings never stretch the window');
  assert.equal(h.state.proConfirmedAt, saved.proConfirmedAt);
  reply = emptyPlaySubscriptions;
  await returnToWafra(h);
  assert.deepEqual(h.calls.pro, [false]);
  assert.deepEqual(h.calls.confirmations, [undefined]);
});

test('Android a person holding two plans gets the longer one, in whatever order Play lists them', async () => {
  for (const activeProductIds of [['wafra_pro_weekly', 'wafra_pro_yearly'], ['wafra_pro_yearly', 'wafra_pro_monthly']]) {
    const h = harness({ querySubscriptions: async () => ({ ...ownedPlaySubscription, activeProductIds }) });
    await h.renderRuntime(3);
    assert.equal(h.calls.confirmations[0].productId, 'wafra_pro_yearly');
  }
});

test('Android query errors and SDK inactive callbacks cannot revoke the last confirmed paid access', async () => {
  const h = harness({ state: { pro: true }, querySubscriptions: async () => unavailablePlaySubscriptions });
  await h.renderRuntime(3);
  h.sdk.useSuperwallStore.setState({ subscriptionStatus: { status: 'INACTIVE' }, customerInfo: { entitlements: [] } });
  await h.renderRuntime(2);
  await h.billing().refresh();
  assert.equal(h.state.pro, true);
  assert.deepEqual(h.calls.pro, []);
});

test('Android a superseded successful empty query cannot overwrite a newer active query', async () => {
  const older = deferredProductReply();
  let count = 0;
  const h = harness({ querySubscriptions: () => ++count === 1 ? older.promise : Promise.resolve(ownedPlaySubscription) });
  await h.renderRuntime();
  await h.billing().refresh();
  older.resolve(emptyPlaySubscriptions);
  await tick();
  assert.equal(h.state.pro, true);
  assert.deepEqual(h.calls.pro, [true]);
});

test('Android purchase invalidates prior queries and verifies after checkout before applying ownership', async () => {
  const older = deferredProductReply(), purchase = deferredProductReply();
  let count = 0;
  const h = harness({ products: async () => [planProduct('yearly')], purchase: () => purchase.promise,
    querySubscriptions: () => ++count === 1 ? older.promise : Promise.resolve(ownedPlaySubscription) });
  await h.renderRuntime();
  const [offer] = await h.billing().fetchProOffers();
  const buying = h.billing().purchasePro(productId('yearly'), offer);
  await tick();
  for (const listener of h.calls.appListeners) listener('active');
  await tick();
  assert.equal(count, 1, 'returning from checkout must not query before the purchase action settles');
  purchase.resolve({ type: 'purchased' });
  assert.equal(await buying, 'purchased');
  older.resolve(emptyPlaySubscriptions);
  await tick();
  assert.equal(h.state.pro, true);
  assert.deepEqual(h.calls.pro, [true]);
});

test('Android restore resolves unknown without revoking access when both store seams fail', async () => {
  const h = harness({ state: { pro: true }, querySubscriptions: async () => unavailablePlaySubscriptions,
    restore: async () => { throw new Error('store disconnected'); } });
  await h.renderRuntime();
  assert.equal(await h.billing().restorePro(), null);
  assert.equal(h.state.pro, true);
});

test('Android restore uses successful Play ownership even if SDK restore reports a transient failure', async () => {
  let reply = emptyPlaySubscriptions;
  const h = harness({ querySubscriptions: async () => reply, restore: async () => ({ result: 'failed' }) });
  await h.renderRuntime();
  reply = ownedPlaySubscription;
  assert.equal(await h.billing().restorePro(), true);
  assert.equal(h.state.pro, true);
});

test('Android a pending Play transaction never grants Pro even when the SDK labels checkout purchased', async () => {
  let reply = emptyPlaySubscriptions;
  const h = harness({ products: async () => [planProduct('yearly')], querySubscriptions: async () => reply,
    purchase: async () => { reply = { ...emptyPlaySubscriptions, pendingProductIds: ['wafra_pro_yearly'] }; return { type: 'purchased' }; } });
  await h.renderRuntime();
  const [offer] = await h.billing().fetchProOffers();
  assert.equal(await h.billing().purchasePro(productId('yearly'), offer), 'pending');
  assert.equal(h.state.pro, false);
});

test('Android query completion after runtime unmount cannot change purchased access', async () => {
  const query = deferredProductReply();
  const h = harness({ querySubscriptions: () => query.promise });
  await h.renderRuntime();
  h.unmountRuntime();
  query.resolve(ownedPlaySubscription);
  await tick();
  assert.deepEqual(h.calls.pro, []);
});

test('an older Android binary without the safe query bridge cannot offer or charge a subscription', async () => {
  const h = harness({ playQueryAvailable: false, state: { pro: true },
    querySubscriptions: async () => unavailablePlaySubscriptions, products: async () => [planProduct('yearly')] });
  await h.renderRuntime();
  assert.equal(h.billing().configured, false);
  assert.deepEqual(Array.from(await h.billing().fetchProOffers()), []);
  assert.equal(await h.billing().purchasePro(productId('yearly')), 'unavailable');
  assert.deepEqual(h.calls.purchases, []);
  assert.equal(h.state.pro, true);
});

test('a Play response arriving after billing becomes unconfigured cannot change cached access', async () => {
  const query = deferredProductReply();
  const h = harness({ querySubscriptions: () => query.promise });
  await h.renderRuntime();
  h.sdk.useSuperwallStore.setState({ isConfigured: false });
  await h.renderRuntime();
  query.resolve(ownedPlaySubscription);
  await tick();
  assert.equal(h.state.pro, false);
});

test('a timed-out SDK restore keeps checkout locked while Play can still check ownership', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pending = deferredProductReply();
  let restores = 0;
  const h = harness({ products: async () => [planProduct('yearly')],
    restore: () => { restores++; return pending.promise; } });
  await h.renderRuntime();
  const [offer] = await h.billing().fetchProOffers();
  const result = h.billing().restorePro();
  await tick();
  t.mock.timers.tick(8001);
  assert.equal(await result, false, 'the independent Play query found no subscription');
  assert.equal(await h.billing().purchasePro(productId('yearly'), offer), 'unavailable');
  assert.equal(await h.billing().restorePro(), false, 'another tap can recheck Play');
  assert.equal(restores, 1, 'do not start a second SDK restore');
  assert.deepEqual(h.calls.purchases, []);
  pending.resolve({ result: 'restored' });
  await tick();
  assert.equal(h.state.pro, false, 'a late SDK answer cannot grant access');
  assert.equal(await h.billing().purchasePro(productId('yearly'), offer), 'cancelled');
  assert.deepEqual(h.calls.purchases, [productId('yearly')]);
});

test('overlapping Android money actions cannot open a second checkout or restore mid-purchase', async () => {
  const purchase = deferredProductReply();
  const h = harness({ products: async () => [planProduct('yearly')], purchase: () => purchase.promise });
  await h.renderRuntime();
  const [offer] = await h.billing().fetchProOffers();
  const first = h.billing().purchasePro(productId('yearly'), offer);
  assert.equal(await h.billing().purchasePro(productId('yearly'), offer), 'unavailable');
  assert.equal(await h.billing().restorePro(), null);
  purchase.resolve({ type: 'cancelled' });
  assert.equal(await first, 'cancelled');
  assert.deepEqual(h.calls.purchases, [productId('yearly')]);
});

test('Android SDK and foreground callbacks cannot supersede the purchase verification or allow another action', async () => {
  const verification = deferredProductReply();
  let count = 0;
  const h = harness({ products: async () => [planProduct('yearly')], purchase: async () => ({ type: 'purchased' }),
    querySubscriptions: () => ++count === 1 ? Promise.resolve(emptyPlaySubscriptions) : verification.promise });
  await h.renderRuntime();
  const [offer] = await h.billing().fetchProOffers();
  const buying = h.billing().purchasePro(productId('yearly'), offer);
  await tick();
  h.sdk.useSuperwallStore.setState({ subscriptionStatus: { status: 'ACTIVE', entitlements: [{ id: 'pro' }] }, customerInfo: { entitlements: [] } });
  await h.renderRuntime();
  for (const listener of h.calls.appListeners) listener('active');
  await tick();
  assert.equal(count, 2, 'only the action owns its post-purchase verification');
  assert.equal(await h.billing().purchasePro(productId('yearly'), offer), 'unavailable');
  assert.equal(await h.billing().restorePro(), null);
  verification.resolve(ownedPlaySubscription);
  assert.equal(await buying, 'purchased');
  assert.equal(h.state.pro, true);
});

test('Android SDK and foreground callbacks cannot turn a confirmed restore into unknown', async () => {
  const verification = deferredProductReply();
  let count = 0;
  const h = harness({ querySubscriptions: () => ++count === 1 ? Promise.resolve(emptyPlaySubscriptions) : verification.promise });
  await h.renderRuntime();
  const restoring = h.billing().restorePro();
  await tick();
  h.sdk.useSuperwallStore.setState({ customerInfo: { entitlements: [{ id: 'pro' }] } });
  await h.renderRuntime();
  for (const listener of h.calls.appListeners) listener('active');
  await tick();
  assert.equal(count, 2);
  verification.resolve(ownedPlaySubscription);
  assert.equal(await restoring, true);
});

for (const action of ['purchase', 'restore']) {
  test(`Android deconfiguration during ${action} cannot query or grant through the old action closure`, async () => {
    const pendingAction = deferredProductReply();
    const h = harness({ products: async () => [planProduct('yearly')], querySubscriptions: async () => emptyPlaySubscriptions,
      purchase: () => pendingAction.promise, restore: () => pendingAction.promise });
    await h.renderRuntime();
    const [offer] = await h.billing().fetchProOffers();
    const result = action === 'purchase'
      ? h.billing().purchasePro(productId('yearly'), offer) : h.billing().restorePro();
    await tick();
    h.sdk.useSuperwallStore.setState({ isConfigured: false });
    await h.renderRuntime();
    pendingAction.resolve(action === 'purchase' ? { type: 'purchased' } : { result: 'restored' });
    assert.equal(await result, action === 'purchase' ? 'unconfirmed' : null);
    assert.equal(h.calls.playQueries, 1);
    assert.equal(h.state.pro, false);
  });

  test(`Android a false-to-true configuration cycle invalidates the old ${action} verification`, async () => {
    const pendingAction = deferredProductReply(), newSessionQuery = deferredProductReply();
    let queries = 0;
    const h = harness({ products: async () => [planProduct('yearly')],
      querySubscriptions: () => ++queries === 1 ? Promise.resolve(emptyPlaySubscriptions) : newSessionQuery.promise,
      purchase: () => pendingAction.promise, restore: () => pendingAction.promise });
    await h.renderRuntime();
    const [offer] = await h.billing().fetchProOffers();
    const result = action === 'purchase'
      ? h.billing().purchasePro(productId('yearly'), offer) : h.billing().restorePro();
    await tick();
    h.sdk.useSuperwallStore.setState({ isConfigured: false });
    await h.renderRuntime();
    h.sdk.useSuperwallStore.setState({ isConfigured: true });
    await h.renderRuntime();
    pendingAction.resolve(action === 'purchase' ? { type: 'purchased' } : { result: 'restored' });
    assert.equal(await result, action === 'purchase' ? 'unconfirmed' : null);
    assert.equal(h.state.pro, false, 'an old session cannot use the new ready flag as ownership proof');
    assert.equal(queries, 2, 'the current session gets its own deferred refresh');
    newSessionQuery.resolve(ownedPlaySubscription);
    await tick();
    assert.equal(h.state.pro, true, 'only the new session response can grant access');
  });
}

for (const platform of ['ios', 'android']) test(`${platform}: SDK initializes with minimal collection options`, async () => {
  const h = harness({ platform, configured: false });
  await h.renderProvider(5);
  const config = h.calls.configureOptions[0];
  assert.equal(config.eventTrackingBehavior, 'none');
  assert.equal(config.isExternalDataCollectionEnabled, false);
  assert.equal(config.enableExperimentalDeviceVariables, false);
  // iOS must not observe (SuperwallKit refuses purchase() while observing); the SDK still listens to StoreKit
  // transaction updates and loads purchased products without it. Android keeps its previous setting.
  assert.equal(config.shouldObservePurchases, platform === 'android',
    platform === 'ios' ? 'iOS must not observe purchases' : 'Android observe mode is unchanged');
});

test('paywall and onboarding requests carry exactly one param, language, from the saved app language', async () => {
  for (const [saved, want] of [['en', 'en'], ['ar', 'ar'], ['fr', 'en'], [undefined, 'en']]) {
    const h = harness({ platform: 'ios', state: { language: saved } });
    await h.renderRuntime(3);
    // Caller-supplied params are ignored: nothing but the language is ever forwarded.
    await h.billing().presentProPaywall({ source: 'fixture', merchant: 'private fixture' });
    await h.billing().presentOnboardingFlow();
    assert.equal(h.calls.placements.length, 2);
    for (const request of h.calls.placements) {
      assert.deepEqual(Object.keys(request).sort(), ['params', 'placement']);
      assert.deepEqual(request.params, { language: want });
      assert.deepEqual(Object.keys(request.params), ['language']);
    }
    assert.equal(h.calls.attributes.length, 0, 'no user attributes come back');
  }
});

test('an in-session language change is reflected in the next placement request', async () => {
  const h = harness({ platform: 'ios', state: { language: 'en' } });
  await h.renderRuntime(3);
  await h.billing().presentOnboardingFlow();
  h.state.language = 'ar';
  await h.renderRuntime(3);
  await h.billing().presentOnboardingFlow();
  assert.deepEqual(h.calls.placements.map(request => request.params.language), ['en', 'ar']);
});

// Android purchase -> Pro, end to end in the app's own code. Only the two native
// seams are faked: the Superwall SDK's product/purchase replies, and the
// WafraPlayBilling bridge, which returns exactly what PurchaseProjection makes of
// a real Play Purchase (PurchaseProjectionTest pins that projection for both
// plans). Everything between them is the shipping source: purchases.ts (the
// pinned `<sku>:<plan>:sw-none` request, the offer match), android-play-billing.ts
// (the Play answer validation) and the provider's purchasePro/refreshAndroid.
const playProjection = sku => ({ status: 'active', activeProductIds: [sku], pendingProductIds: [], responseCode: 0 });
const playEmpty = () => ({ status: 'inactive', activeProductIds: [], pendingProductIds: [], responseCode: 0 });
const realPurchases = load(path.join(root, 'src/lib/purchases.ts'), {
  'react-native': { Platform: { OS: 'android' } }, '@/lib/complimentary-access': { complimentaryAccessUntil: () => 0 },
});

for (const plan of ['weekly', 'yearly']) {
  test(`Android Play purchase of wafra_pro_${plan}:${plan} unlocks Pro through the real id mapping and Play query`, async () => {
    const pinned = `wafra_pro_${plan}:${plan}:sw-none`;
    assert.ok(Array.from(realPurchases.proProductIdsForPlatform('android')).includes(pinned),
      'the app must request the pinned Play base plan with no offer');
    let owned = null;
    const h = harness({
      products: async () => [planProduct('weekly'), planProduct('yearly')],
      purchase: async id => { owned = id.split(':')[0]; return { type: 'purchased' }; },
      playNative: () => owned ? playProjection(owned) : playEmpty(),
    });
    await h.renderRuntime(3);
    assert.equal(h.state.pro, false, 'no Play ownership yet');
    const offer = Array.from(await h.billing().fetchProOffers()).find(item => item.plan === plan);
    assert.equal(offer?.productId, pinned);
    assert.equal(await h.billing().purchasePro(offer.productId, offer), 'purchased');
    assert.deepEqual(h.calls.purchases, [pinned], 'Superwall buys the pinned base plan');
    assert.equal(h.state.pro, true);
    assert.deepEqual(h.calls.pro, [true]);
  });
}

test('Android id mapping breaks fail closed: a non-pinned SDK id is not sold, another plan is not confirmed', async () => {
  const autoOnly = harness({
    products: async () => [{ ...planProduct('weekly'), fullIdentifier: 'wafra_pro_weekly:weekly:sw-auto' }],
    playNative: playEmpty,
  });
  await autoOnly.renderRuntime(3);
  assert.deepEqual(Array.from(await autoOnly.billing().fetchProOffers()), []);
  assert.equal(await autoOnly.billing().purchasePro('wafra_pro_weekly:weekly:sw-auto'), 'unavailable');
  assert.deepEqual(autoOnly.calls.purchases, []);

  let owned = null;
  const wrongPlan = harness({
    products: async () => [planProduct('weekly')],
    purchase: async () => { owned = 'wafra_pro_yearly'; return { type: 'purchased' }; },
    playNative: () => owned ? playProjection(owned) : playEmpty(),
  });
  await wrongPlan.renderRuntime(3);
  const [weekly] = await wrongPlan.billing().fetchProOffers();
  assert.equal(await wrongPlan.billing().purchasePro(productId('weekly'), weekly), 'unconfirmed');
  // The checkout is unconfirmed, but owned yearly is still Pro: the Play query grants it.
  assert.equal(wrongPlan.state.pro, true);
  assert.deepEqual(wrongPlan.calls.pro, [true]);
});

test('Play bridge allowlist and the app product ids stay one list', () => {
  const java = fs.readFileSync(path.join(root,
    'modules/wafra-play-billing/android/src/main/java/expo/modules/wafraplaybilling/PurchaseProjection.java'), 'utf8');
  const allowed = /ALLOWED\s*=\s*new HashSet<>\(Arrays\.asList\(([^)]*)\)\)/.exec(java);
  assert.ok(allowed, 'PurchaseProjection.ALLOWED not found');
  const javaIds = [...allowed[1].matchAll(/"([^"]+)"/g)].map(match => match[1]).sort();
  assert.deepEqual(javaIds, Array.from(realPurchases.PRO_ENTITLEMENT_PRODUCT_IDS).sort());
  for (const pinned of realPurchases.proProductIdsForPlatform('android')) {
    // Play reports the bare subscription id; purchasePro confirms on the first segment.
    assert.ok(javaIds.includes(pinned.split(':')[0]), `${pinned} must confirm against a Play-reported id`);
    assert.ok(!javaIds.includes(pinned));
  }
});


test('startup, Restore and foreground grant durably before acknowledgement; pending never ACKs', async () => {
  const sequence = []; let pending = false;
  const h = harness({
    querySubscriptions: async () => pending ? { status: 'inactive', activeProductIds: [], pendingProductIds: ['wafra_pro_weekly'], responseCode: 0 }
      : { status: 'active', activeProductIds: ['wafra_pro_weekly'], pendingProductIds: [], responseCode: 0 },
    ensureDurable: async () => { sequence.push('grant-durable'); },
    acknowledge: async () => { sequence.push('ack'); },
  });
  await h.renderRuntime(2); await tick();
  assert.deepEqual(sequence, ['grant-durable', 'ack']);
  sequence.length = 0;
  assert.equal(await h.billing().restorePro(), true); await tick();
  assert.deepEqual(sequence, ['grant-durable', 'ack']);
  sequence.length = 0;
  for (const listener of h.calls.appListeners) listener('active'); await tick();
  assert.deepEqual(sequence, ['grant-durable', 'ack']);
  sequence.length = 0; pending = true;
  for (const listener of h.calls.appListeners) listener('active'); await tick();
  assert.deepEqual(sequence, []);
});

test('local durability failure never acknowledges and does not reject the UI refresh', async () => {
  let acknowledgements = 0;
  const h = harness({
    querySubscriptions: async () => ({ status: 'active', activeProductIds: ['wafra_pro_weekly'], pendingProductIds: [], responseCode: 0 }),
    ensureDurable: async () => { throw Error('synthetic local storage failure'); },
    acknowledge: async () => { acknowledgements++; },
  });
  await h.renderRuntime(2); await tick();
  assert.equal(h.state.pro, true); assert.equal(acknowledgements, 0);
});


test('acknowledged Pro foreground refreshes skip whole-ledger persistence and recovery', async () => {
  let durable = 0; let acknowledgements = 0;
  const h = harness({ state: { pro: true },
    querySubscriptions: async () => ({ status: 'active', activeProductIds: ['wafra_pro_weekly'], pendingProductIds: [], responseCode: 0, needsAcknowledgement: false }),
    ensureDurable: async () => { durable++; }, acknowledge: async () => { acknowledgements++; },
  });
  await h.renderRuntime(2); await tick();
  for (let i = 0; i < 2; i++) { for (const listener of h.calls.appListeners) listener('active'); await tick(); }
  assert.equal(h.state.pro, true); assert.equal(durable, 0); assert.equal(acknowledgements, 0);
  assert.deepEqual(h.calls.pro, [true], 'the plan is recorded once, not on every return');
});


test('ACK errors and unanswered ACKs never withhold purchased access or block Restore', async () => {
  for (const acknowledge of [async () => { throw Error('synthetic ACK outage'); }, () => new Promise(() => {})]) {
    const h = harness({
      querySubscriptions: async () => ({ status: 'active', activeProductIds: ['wafra_pro_weekly'], pendingProductIds: [], responseCode: 0, needsAcknowledgement: true }),
      acknowledge,
    });
    await h.renderRuntime(2); await tick();
    assert.equal(h.state.pro, true);
    assert.equal(await h.billing().restorePro(), true);
    assert.equal(h.state.pro, true);
  }
});


for (const entrypoint of ['startup', 'Restore']) {
  test(`a missed purchase callback is recovered by Play query on ${entrypoint}`, async () => {
    // The purchase completes while Wafra cannot receive onPurchasesUpdated
    // (for example, Play owns the foreground). Do not invoke SDK checkout or
    // publish any SDK purchase/entitlement event: only Play's next query knows.
    let purchased = entrypoint === 'startup';
    let acknowledged = false;
    let durable = false;
    let acknowledgements = 0;
    const snapshot = () => ({
      status: purchased ? 'active' : 'inactive',
      activeProductIds: purchased ? ['wafra_pro_weekly'] : [],
      pendingProductIds: [], responseCode: 0,
      needsAcknowledgement: purchased && !acknowledged,
    });
    const h = harness({
      playNative: snapshot,
      ensureDurable: async () => {
        assert.equal(h.state.pro, true, 'local entitlement must be granted first');
        durable = true;
      },
      acknowledgeNative: async () => {
        assert.equal(h.state.pro, true);
        assert.equal(durable, true, 'save the local grant before recovering ACK');
        assert.equal(purchased, true);
        assert.equal(acknowledged, false);
        acknowledgements++;
        acknowledged = true;
        return snapshot();
      },
    });
    h.sdk.useSuperwallStore.setState({ subscriptionStatus: { status: 'INACTIVE' } });
    await h.renderRuntime(2);
    if (entrypoint === 'Restore') {
      assert.equal(h.state.pro, false);
      assert.equal(acknowledgements, 0);
      purchased = true; // No callback: the next ownership query must discover it.
      assert.equal(await h.billing().restorePro(), true);
      await tick();
    }
    assert.ok(h.calls.playQueries > 0);
    assert.deepEqual(h.calls.purchases, [], 'recovery must not run checkout again');
    assert.equal(h.sdk.useSuperwallStore.getState().subscriptionStatus.status, 'INACTIVE');
    assert.equal(acknowledged, true);
    assert.equal(acknowledgements, 1);
    assert.equal(h.state.pro, true);
    assert.deepEqual(h.calls.pro, [true], 'grant once despite a missing SDK callback');
    for (const listener of h.calls.appListeners) listener('active');
    await tick();
    assert.equal(await h.billing().restorePro(), true);
    await tick();
    assert.equal(h.state.pro, true);
    assert.equal(acknowledgements, 1, 'later queries see ACK and leave it untouched');
    assert.deepEqual(h.calls.pro, [true]);
  });
}


test('OTA on a legacy billing binary grants ownership without unnecessary ledger writes', async () => {
  let durableWrites = 0;
  const h = harness({
    // The old binary can query ownership, but has neither the hint nor ACK method.
    playNative: () => ({ status: 'active', activeProductIds: ['wafra_pro_weekly'], pendingProductIds: [], responseCode: 0 }),
    ensureDurable: async () => { durableWrites++; },
  });
  await h.renderRuntime(2);
  for (const listener of h.calls.appListeners) listener('active');
  await tick();
  assert.equal(await h.billing().restorePro(), true);
  await tick();
  assert.equal(h.state.pro, true);
  assert.deepEqual(h.calls.pro, [true]);
  assert.equal(durableWrites, 0, 'missing native ACK support must not force encrypted ledger writes');
});
