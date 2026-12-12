'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('../repair/load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');
const PROGRESS = 'wafra/ios-message-setup-progress/v1';
const HANDOFF = 'wafra/ios-history-handoff-started-at/v1';
const ORIGIN = 'wafra/ios-history-return-origin/v1';
const INSTALLED = 'wafra/ios-history-shortcut-installed/v2';
const LIVE_URL = 'https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef';
const HISTORY_URL = 'https://www.icloud.com/shortcuts/abcdef0123456789abcdef0123456789';
// Guided iPhone setup copy (one sentence per step; errors name one action).
const iosEn = load(path.join(root, 'src/lib/ios-shortcut-setup-copy.ts')).iosShortcutSetupCopy('en');
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

// Actual route, controller, translations, progress reducer, and history storage
// coordinator. Only the native/React/router/storage host boundaries are replaced.
// This exercises handlers and rendered state, not source-text assertions or Apple UI.
async function screen(t, options = {}) {
  const slots = [], effects = [], listeners = new Set(), receipts = [], routes = [];
  const urls = [], discards = [], storageEvents = [], growth = [], announcements = [];
  let cursor = 0, tree, disposed = false, onboarded = false, durableCalls = 0, chunksRead = 0, dismissals = 0, historyChecks = 0;
  const params = { fromOnboarding: '1', ...options.params };
  const slot = initial => slots[cursor++] ?? (slots[cursor - 1] = initial());
  const react = {
    useState(initial) {
      const state = slot(() => ({ value: typeof initial === 'function' ? initial() : initial }));
      return [state.value, next => { state.value = typeof next === 'function' ? next(state.value) : next; }];
    },
    useRef: value => slot(() => ({ current: value })),
    useCallback(fn, deps) {
      const memo = slot(() => ({}));
      if (!memo.deps || deps.some((value, i) => value !== memo.deps[i])) { memo.value = fn; memo.deps = deps; }
      return memo.value;
    },
    useEffect(fn, deps) {
      const memo = slot(() => ({}));
      if (!memo.deps || deps.some((value, i) => value !== memo.deps[i])) {
        memo.deps = deps;
        effects.push(() => { memo.cleanup?.(); memo.cleanup = fn(); });
      }
    },
  };
  react.useMemo = (fn, deps) => react.useCallback(fn, deps)();
  const jsx = (type, props) => ({ type, props: props ?? {} });
  const environment = { process: { env: {
    EXPO_PUBLIC_WAFRA_SHORTCUT_URL: options.liveUrl === undefined ? LIVE_URL : options.liveUrl,
    EXPO_PUBLIC_WAFRA_HISTORY_SHORTCUT_URL: options.historyUrl === undefined ? HISTORY_URL : options.historyUrl,
    EXPO_PUBLIC_WAFRA_PAGED_HISTORY_BETA: '0',
  } } };
  const source = (file, deps = {}) => load(path.join(root, file), deps, environment);
  // The setup screen's own clock, so a test can let time pass between two steps.
  let clock = 0, shareGate = null;
  const Clock = class extends Date { static now() { return Date.now() + clock; } };
  const copy = source('src/lib/i18n.ts');
  const iosCopy = source('src/lib/ios-shortcut-setup-copy.ts').iosShortcutSetupCopy(options.language ?? 'en');
  copy.setLanguage(options.language ?? 'en');
  const values = options.values ?? new Map();
  if (options.progress) values.set(PROGRESS, JSON.stringify({
    version: 1, activeSection: 'future', futureShortcutConfirmed: false,
    futureAutomationConfirmed: false, futureStatus: 'not-started', historyShortcutConfirmed: false,
    historyStatus: 'not-started', returnToOnboarding: false, ...options.progress,
  }));
  if (options.handoff !== undefined) {
    values.set(HANDOFF, String(options.handoff)); values.set(ORIGIN, 'onboarding');
  }
  const controls = { available: true, nativeAvailable: true, ...options.controls };
  const storage = {
    async getItem(key) { await controls.beforeStorage?.('get', key); return values.get(key) ?? null; },
    async setItem(key, value) {
      await controls.beforeStorage?.('set', key, value);
      values.set(key, value); storageEvents.push(['set', key, value]);
    },
    async removeItem(key) {
      await controls.beforeStorage?.('remove', key);
      values.delete(key); storageEvents.push(['remove', key]);
    },
  };
  const nativeStatus = {
    enabled: false, entitled: true, setupProofVersion: null, firstCapturedAt: null,
    pending: 0, dropped: 0, corrupt: false, ...options.nativeStatus,
  };
  const native = {
    notificationCaptureSupported: options.notificationCaptureSupported === true,
    applePayCaptureSupported: options.applePayCaptureSupported === true,
    ...(options.bundled ? { getMessageShortcutURL: async () => 'file:///app/Wafra%20Capture%20v3.shortcut' } : {}),
    // The iOS 27 Shortcut that carries its own Message automation.
    ...(options.oneSwitch ? { getOneSwitchMessageShortcutURL: async () => 'file:///app/Wafra%20Capture%20v4.shortcut' } : {}),
    ...(options.bundledHistory ? { getHistoryShortcutURL: async () => 'file:///app/Wafra%20History%20v8.shortcut' } : {}),
    ...(options.bundledApplePay ? { getApplePayShortcutURL: async () => 'file:///app/Wafra%20Apple%20Pay%20v1.shortcut' } : {}),
    ...(options.applePayOneSwitch ? { getOneSwitchApplePayShortcutURL: async () => 'file:///app/Wafra%20Apple%20Pay%20v2.shortcut' } : {}),
    async getCaptureStatus() { await controls.beforeStatus?.(); return { ...nativeStatus }; },
    async setCaptureEnabled(value) { await controls.beforeEnable?.(value); nativeStatus.enabled = value; receipts.push(['enabled', value]); },
    async getCompletedSession() { return null; },
    async recoverCompletedSession(startedAt) { historyChecks++; await controls.beforeHistoryStatus?.(); return await controls.recover?.(startedAt) ?? null; },
    async readChunk() { chunksRead++; return []; },
    async discardSession(id) { await controls.beforeDiscard?.(id); discards.push(id); },
  };
  const platform = {
    Platform: { OS: 'ios', Version: options.version ?? '26.6' },
    Linking: {
      async canOpenURL(url) { await controls.beforeCanOpen?.(url); return controls.available; },
      async openURL(url) { urls.push(url); await controls.beforeOpen?.(url); },
    },
    AppState: { addEventListener(_kind, fn) { listeners.add(fn); return { remove: () => listeners.delete(fn) }; } },
    AccessibilityInfo: { announceForAccessibility: text => announcements.push(text) },
    ScrollView: 'ScrollView', View: 'View', Pressable: 'Pressable',
    StyleSheet: { create: styles => styles, hairlineWidth: 1 },
  };
  const history = source('src/lib/ios-history-setup.ts', { '@react-native-async-storage/async-storage': storage });
  const journey = source('src/lib/ios-setup-journey.ts');
  const progress = source('src/lib/ios-message-onboarding.ts', {
    '@react-native-async-storage/async-storage': storage, './ios-history-setup': history, './ios-setup-journey': journey,
  });
  const protocol = source('src/lib/ios-local-capture-protocol.ts');
  let checkNumber = 0;
  const capture = source('src/lib/ios-capture-setup.ts', {
    'expo-crypto': { randomUUID: () => `journey-capture-attempt-${++checkNumber}` },
    'expo-sharing': { isAvailableAsync: async () => true, shareAsync: async url => {
      urls.push(url);
      if (shareGate) { const waiting = shareGate; shareGate = null; await waiting; }
    } },
    'react-native': platform, '@/lib/ios-local-capture-protocol': protocol,
    '@react-native-async-storage/async-storage': storage,
    // Apple's link for the one-switch Shortcut ships switched off; a test opts in.
    './ios-setup-availability': { ...source('src/lib/ios-setup-availability.ts'),
      ...(options.linkFirst === undefined ? {} : { IOS_ONE_SWITCH_LINK_FIRST: options.linkFirst }) },
    './ios-capture-health': source('src/lib/ios-capture-health.ts'),
    '@/lib/capture': { getIosCaptureNativeModule: () => controls.nativeAvailable ? native : null,
      subscribeIosCaptureStatusRefresh: () => () => {} },
  });
  // The real one-time token the onboarding gate checks before stepping aside.
  const statementHandoff = source('src/lib/ios-statement-handoff.ts', {
    'expo-crypto': { randomUUID: () => 'setup-statement-handoff' },
  });
  const router = {
    push: value => routes.push(['push', value]), replace: value => routes.push(['replace', value]),
    navigate: value => routes.push(['navigate', value]),
    // Pops to the existing root; not a destination. The navigate after it is.
    dismissAll: () => { dismissals++; },
    back: () => routes.push(['back']), canGoBack: () => options.canGoBack !== false,
    setParams: patch => Object.assign(params, patch),
  };
  const store = {
    // "Which banks text you?" gates both sections; these journeys exercise the
    // checklist behind it, so the question is answered unless a case says
    // otherwise (scripts/test/ios-setup-ux.test.js pins the question itself).
    state: { accounts: [], transactions: [], language: options.language ?? 'en', onboardingProfile: null,
      marketId: 'AE', knownBanks: options.knownBanks ?? ['Emirates NBD'] },
    async ensureDurable() { durableCalls++; await controls.beforeDurable?.(durableCalls); },
    setOnboarded() { onboarded = true; receipts.push(['onboarded']); },
    setOnboardingProfile(profile) { store.state.onboardingProfile = profile; },
    async setCaptureOptOut(value) { receipts.push(['optOut', value]); await controls.beforeOptOut?.(value); },
    setKnownBanks(names) { store.state.knownBanks = [...names]; receipts.push(['knownBanks', [...names]]); },
  };
  const ui = {
    react,
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': platform, '@/lib/i18n': copy,
    '@/components/themed-text': { ThemedText: 'Text' },
    '@/components/ui/controls': { Button: 'Button', Chip: 'Chip' },
    '@/components/ui/band/e-button': { EButton: 'Button' },
    '@/components/ios-setup-video-card': { IosSetupVideoCard: 'VideoGuide', IosCaptureGuide: 'VideoGuide' },
    '@/components/ui/band-scaffold': { BandScaffold: 'BandScaffold' },
    '@/hooks/use-band': { useBand: () => ({}) },
    '@/constants/theme': { Spacing: {}, Radius: {}, Fonts: { sansSemi: 'Geist' }, ScreenPadding: 20, MaxContentWidth: 600 },
  };
  const Details = source('src/components/ios-message-setup/details-sheet.tsx', {
    ...ui, '@/components/ui/bottom-sheet': { BottomSheet: 'BottomSheet' },
  }).DetailsSheet;
  const component = load(path.join(root, 'src/app/ios-setup.tsx'), {
    ...ui, react,
    '@react-native-async-storage/async-storage': storage,
    'expo-router': { Stack: { Screen: 'StackScreen' }, useRouter: () => router, useLocalSearchParams: () => params },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    '@/components/ios-message-setup/checklist-row': { ChecklistRow: 'ChecklistRow' },
    '@/components/ios-message-setup/automation-guide': { AutomationGuide: 'AutomationGuide' },
    '@/components/ios-message-setup/setup-step': { SetupStep: 'SetupStep', SetupResult: 'SetupResult', StepProgress: 'StepProgress', RouteOption: 'RouteOption' },
    '@/components/ios-message-setup/details-sheet': { DetailsSheet: 'DetailsSheet' },
    '@/components/onboarding/setup-shell': { SetupShell: 'SetupShell', SetupHeader: 'ScreenHeader' },
    '@/components/themed-view': { ThemedView: 'ThemedView' },
    '@/components/ui/confirm-sheet': { ConfirmSheet: 'ConfirmSheet' },
    '@/components/ui/layout': { Block: 'Block' },
    '@/components/ui/screen-header': { ScreenHeader: 'ScreenHeader' },
    '@/hooks/use-large-text-layout': { useLargeTextLayout: () => false },
    '@/hooks/use-language': { useLanguage: () => options.language ?? 'en' },
    '@/lib/ios-local-capture-protocol': protocol, '@/lib/ios-capture-setup': capture,
    '@/lib/ios-history-setup': history, '@/lib/ios-message-onboarding': progress,
    '@/lib/ios-shortcut-setup-copy': source('src/lib/ios-shortcut-setup-copy.ts'),
    '@/lib/ios-setup-journey': journey, '@/lib/ios-paged-setup': source('src/lib/ios-paged-setup.ts'),
    '@/lib/ios-statement-handoff': statementHandoff,
    '@/lib/growth-funnel': { GROWTH_PLACEMENTS: { onboarding: 'onboarding_main' }, trackGrowthEvent: (...args) => growth.push(args) },
    // Real module, with only the two surfaces this harness pins overridden —
    // a hand-listed stub silently drops functions setup later starts calling.
    '@/lib/onboarding': {
      ...require('../build/onboarding'),
      onboardingLandingPath: () => '/',
      onboardingInsightKeys: () => ({
        title: 'onboardInsightOverviewTitle',
        body: 'onboardInsightOverviewBody',
      }),
    }, '@/lib/store': { useStore: () => store },
    '../../modules/wafra-message-history': { __esModule: true, default: options.historyAvailable === false ? {} : native },
  }, { ...environment, Date: Clock }).default;
  const render = () => { if (disposed) return; cursor = 0; tree = component(); for (const effect of effects.splice(0)) effect(); };
  const flush = async () => { for (let n = 0; n < 8; n++) { render(); await new Promise(resolve => setImmediate(resolve)); } };
  const all = () => {
    const result = [];
    const visit = node => {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node || typeof node !== 'object') return;
      if (['DetailsSheet', 'BottomSheet', 'ConfirmSheet'].includes(node.type) && !node.props.visible) return;
      result.push(node);
      if (node.type === 'DetailsSheet') return visit(Details(node.props));
      if (node.type === 'ChecklistRow' && !node.props.expanded) return;
      if (node.type === 'BandScaffold') {
        visit(node.props.bandContent); visit(node.props.nav?.leading); visit(node.props.nav?.trailing);
      }
      visit(node.props.children);
      if (node.type === 'BandScaffold') visit(node.props.footer);
    };
    visit(tree); return result;
  };
  const button = key => {
    const label = copy.t(key), nodes = all();
    const item = nodes.find(node => node.type === 'Button' && node.props.label === label);
    if (item) return item.props;
    const band = nodes.find(node => node.type === 'BandScaffold')?.props;
    if (band?.nav?.back && label === copy.t('back')) return { label, disabled: band.nav.backDisabled, onPress: band.nav.back };
    const header = nodes.find(node => node.type === 'ScreenHeader')?.props;
    return [header?.back, ...(header?.actions ?? [])].find(action => action?.label === label);
  };
  const press = async key => {
    const action = button(key);
    assert.ok(action, `Visible action ${key}: ${all().filter(n => n.type === 'Button').map(n => n.props.label)}`);
    assert.ok(!action.disabled, `Enabled action ${key}`);
    action.onPress(); await flush();
  };
  const dispose = () => { disposed = true; slots.forEach(memo => memo.cleanup?.()); };
  t.after(dispose);
  await flush();
  return {
    all, button, press, flush, values, controls, nativeStatus, receipts, routes, urls, discards, storageEvents, statementHandoff,
    get dismissals() { return dismissals; },
    growth, announcements, store, copy, dispose, history, progress,
    saved: () => JSON.parse(values.get(PROGRESS)),
    get historyChecks() { return historyChecks; }, get durableCalls() { return durableCalls; }, get onboarded() { return onboarded; }, get chunksRead() { return chunksRead; },
    // Visible words: text nodes plus the guided step and result cards' own
    // title/body props (those components are presentational boundaries here).
    text: () => all().flatMap(node => node.type === 'Text' ? [node.props.children].flat()
      : ['SetupStep', 'SetupResult'].includes(node.type)
        ? [node.props.title, node.props.body, node.props.result?.title, node.props.result?.body]
        : []).filter(value => value !== undefined && value !== null).join(' '),
    async foreground(count = 1) { for (let n = 0; n < count; n++) for (const fn of listeners) fn('active'); await flush(); },
    /** Time passes on the setup screen's clock. */
    advance: ms => { clock += ms; },
    /** The setup screen's clock, for a proof recorded "now". */
    now: () => Date.now() + clock,
    /** The Shortcut ran its no-input test just now and recorded its proof. */
    async testPassed() {
      nativeStatus.setupProofVersion = 3; nativeStatus.setupProofAt = Date.now() + clock;
      for (const fn of listeners) fn('active');
      await flush();
    },
    /** The next share sheet stays on screen until the returned function is called. */
    holdShare: () => { let close; shareGate = new Promise(done => { close = done; }); return close; },
    /** One app-state event, as iOS reports it. */
    emit(state) { for (const fn of [...listeners]) fn(state); },
    /** Wafra goes to the background and stays there. */
    leave() { for (const state of ['inactive', 'background']) for (const fn of [...listeners]) fn(state); },
    /** Wafra really left (e.g. to Shortcuts) and came back, as iOS reports it. */
    async leaveAndReturn() {
      for (const state of ['inactive', 'background', 'active']) for (const fn of [...listeners]) fn(state);
      await flush();
    },
    async callback(result, attemptId) {
      const lastCheck = [...urls].reverse().find(url => url.includes('x-callback-url/run-shortcut'));
      const currentAttempt = lastCheck && new URL(new URL(lastCheck).searchParams.get('x-error')).searchParams.get('shortcutAttempt');
      params.shortcutResult = result;
      params.shortcutAttempt = attemptId === undefined ? currentAttempt : attemptId;
      await flush();
    },
    async returnWith(patch) { Object.assign(params, patch); await flush(); },
    /**
     * Past SMS import is reached only as Settings → Advanced does it: the
     * route's `section=history`. The guide itself has no History row.
     */
    async section(section) {
      if (section === 'history') { params.section = 'history'; await flush(); return; }
      const next = button('iosMessageNextFuture');
      if (next) { next.onPress(); await flush(); }
    },
    /** Walk the one-screen-per-step automation guide to its confirmation. */
    async automate() {
      for (let n = 0; n < 4 && !button('iosLocalAutomationAdded'); n++) {
        const next = all().find(node => node.type === 'Button' && node.props.label === iosCopy.next);
        assert.ok(next, `Visible Next on the automation guide: ${all().filter(n => n.type === 'Button').map(n => n.props.label)}`);
        next.props.onPress(); await flush();
      }
      await press('iosLocalAutomationAdded');
    },
    async help(key) { await press('iosMessageLearnMore'); await press(key); },
    async confirm(key, cancel = false) {
      const sheet = all().find(node => node.type === 'ConfirmSheet' && node.props.confirmLabel === copy.t(key));
      assert.ok(sheet, `Visible confirmation ${key}`);
      (cancel ? sheet.props.onClose : sheet.props.onConfirm)(); await flush();
    },
  };
}

module.exports = { screen };

// Run as its own suite; other journeys reuse the harness above (ios15-capture-fallback).
if (require.main === module) {
const ready = { futureShortcutConfirmed: true, futureAutomationConfirmed: true,
  futureStatus: 'complete', historyStatus: 'skipped', historySkippedForNow: true };
const proven = { enabled: true, setupProofVersion: 1 };

test('rapid install taps and foreground reentry launch once and never prove capture', async t => {
  const pending = deferred();
  const s = await screen(t, { controls: { beforeOpen: () => pending.promise } });
  const action = s.button('iosLocalInstallShortcut');
  action.onPress(); action.onPress(); action.onPress();
  await s.flush();
  assert.equal(s.button('back').disabled, true);
  await s.foreground(4);
  assert.deepEqual(s.urls, [LIVE_URL]);
  assert.equal(s.saved().futureShortcutConfirmed, false);
  assert.equal(s.nativeStatus.firstCapturedAt, null);
  pending.resolve(); await s.flush();
  assert.equal(s.button('back').disabled, false);
  assert.ok(s.button('iosLocalAlreadyAdded'));
});

test('failed live install displays retryable error and retry does not confirm installation', async t => {
  const s = await screen(t, { controls: { beforeOpen: async () => { throw Error('offline'); } } });
  await s.press('iosLocalInstallShortcut');
  assert.ok(s.text().includes(s.copy.t('iosLocalShortcutInstallFailed')));
  assert.ok(s.announcements.includes(s.copy.t('iosLocalShortcutInstallFailed')));
  assert.equal(s.saved().futureShortcutConfirmed, false);
  s.controls.beforeOpen = undefined;
  await s.press('iosLocalInstallShortcut');
  assert.deepEqual(s.urls, [LIVE_URL, LIVE_URL]);
  assert.equal(s.saved().futureShortcutConfirmed, false);
});

test('history HTTPS install failure restores its actionable initial state in both languages', async t => {
  for (const language of ['en', 'ar']) {
    const s = await screen(t, { language, params: { section: 'history' },
      controls: { available: false, beforeOpen: async () => { throw Error('offline'); } } });
    await s.press('historyAddAction');
    assert.deepEqual(s.urls, [HISTORY_URL]);
    assert.equal(s.saved().historyStatus, 'not-started');
    assert.equal(s.saved().historyShortcutConfirmed, false);
    assert.equal(s.values.has(HANDOFF), false);
    assert.ok(s.text().includes(s.copy.t('iosLocalShortcutInstallFailed')));
    s.controls.beforeOpen = undefined;
    await s.press('historyAddAction');
    assert.equal(s.saved().historyStatus, 'in-progress');
    assert.ok(s.button('iosMessageHistoryStartAfterAdding'));
  }
});

test('missing Shortcuts blocks protected history run and offers installation without losing progress', async t => {
  const s = await screen(t, { params: { section: 'history' }, controls: { available: false } });
  await s.press('historyAddAction');
  await s.press('iosMessageHistoryStartAfterAdding');
  assert.equal(s.saved().historyShortcutConfirmed, false);
  assert.equal(s.values.has(HANDOFF), false);
  assert.equal(s.chunksRead, 0);
  assert.ok(s.button('iosInstallShortcuts'));
  await s.press('iosInstallShortcuts');
  assert.equal(s.urls.at(-1), 'https://apps.apple.com/app/shortcuts/id1462947752');
  s.controls.available = true;
  await s.press('iosMessageHistoryStartAfterAdding');
  assert.equal(s.saved().historyShortcutConfirmed, true);
  assert.equal(s.values.get(ORIGIN), 'onboarding');
});

test('invalid release Shortcut URLs leave setup unavailable without opening an unapproved URL', async t => {
  for (const invalid of ['', 'https://example.invalid/capture', LIVE_URL + '?token=wrong']) {
    const s = await screen(t, { liveUrl: invalid, historyUrl: invalid });
    assert.equal(s.button('iosLocalInstallShortcut').disabled, true);
    await s.section('history');
    assert.equal(s.button('historyAddAction'), undefined);
    assert.deepEqual(s.urls, []);
    assert.equal(s.values.has(HANDOFF), false);
    assert.equal(s.saved().returnToOnboarding, true);
  }
});

test('native capture unavailable on entry recovers through Retry without claiming setup proof', async t => {
  const s = await screen(t, { controls: { nativeAvailable: false } });
  assert.ok(s.text().includes(s.copy.t('iosLocalUpdateRequired')));
  assert.equal(s.button('iosLocalInstallShortcut'), undefined);
  assert.deepEqual(s.urls, []);
  s.controls.nativeAvailable = true;
  await s.press('iosMessageRetrySetup');
  assert.ok(s.button('iosLocalInstallShortcut'));
  assert.equal(s.saved().futureShortcutConfirmed, false);
  assert.equal(s.nativeStatus.enabled, false);
});

test('iOS 27 bank-app notifications stay out of first-run setup and open from Settings', async t => {
  const first = await screen(t, { version: '27.0', knownBanks: [], notificationCaptureSupported: true });
  assert.equal(first.button('iosNotificationSetupAction'), undefined, 'optional sources are not part of onboarding');
  first.dispose();
  const s = await screen(t, { version: '27.0', knownBanks: [], notificationCaptureSupported: true,
    params: { fromOnboarding: '0' } });
  // From Settings the question offers it: "Its app notifies me".
  assert.equal(step(s, 'ios-capture-route').title, iosEn.routeTitle);
  s.all().find(node => node.props?.testID === 'ios-capture-route-notifications').props.onPress(); await s.flush();
  // Opening another source's setup is navigation only; nothing saved changes
  // (from Settings there may be no saved setup progress at all).
  const saved = s.values.has(PROGRESS) ? s.saved() : {};
  assert.equal(saved.futureCaptureSource, undefined);
  assert.notEqual(saved.futureAutomationConfirmed, true);
  assert.equal(s.routes.at(-1)[1].pathname, '/ios-notification-setup');
  assert.deepEqual(s.store.state.knownBanks, []);
  assert.equal(s.nativeStatus.enabled, false);
});

test('notification-only onboarding finishes with its own proof and never requires SMS setup or a bank-name choice', async t => {
  const s = await screen(t, { version: '27.0', knownBanks: [], notificationCaptureSupported: true,
    nativeStatus: { enabled: true, notificationSetupProofAt: Date.now(), setupProofVersion: null },
    progress: { futureCaptureSource: 'notification', futureAutomationConfirmed: true, historyStatus: 'complete' } });
  assert.equal(s.all().some(node => node.props?.testID === 'ios-message-setup-banks'), false);
  await s.press('iosMessageContinue');
  assert.equal(s.onboarded, true);
  assert.deepEqual(s.store.state.knownBanks, []);
});

test('SMS proof cannot finish a selected notification automation', async t => {
  const s = await screen(t, { version: '27.0', notificationCaptureSupported: true,
    nativeStatus: { enabled: true, setupProofVersion: 1 },
    progress: { futureCaptureSource: 'notification', futureAutomationConfirmed: true, historyStatus: 'complete' } });
  assert.equal(s.button('iosMessageContinue'), undefined);
  assert.equal(s.onboarded, false);
  await s.press('iosNotificationChooseSms');
  // Viewing SMS setup neither switches nor erases the confirmed notification setup.
  assert.equal(s.saved().futureCaptureSource, 'notification');
  assert.equal(s.saved().futureAutomationConfirmed, true);
  assert.equal(s.saved().historyStatus, 'complete');
  assert.ok(s.button('iosLocalOpenAutomation'));
  // Returning from another source's screen shows the recorded source again.
  await s.returnWith({ notificationReturn: String(Date.now()) });
  assert.equal(s.button('iosLocalOpenAutomation'), undefined);
  assert.ok(s.button('iosNotificationChooseSms'));
});

test('installing the SMS Shortcut while viewing it cannot rewrite the recorded notification status', async t => {
  const s = await screen(t, { version: '27.0', notificationCaptureSupported: true,
    nativeStatus: { enabled: true, notificationSetupProofAt: Date.now() },
    progress: { futureCaptureSource: 'notification', futureAutomationConfirmed: true,
      futureStatus: 'complete', historyStatus: 'complete' } });
  await s.press('iosNotificationChooseSms');
  const before = s.urls.length;
  await s.press('iosLocalInstallShortcut');
  assert.ok(s.urls.length > before, 'the SMS Shortcut install still opens');
  assert.equal(s.saved().futureCaptureSource, 'notification');
  assert.equal(s.saved().futureStatus, 'complete', 'viewing SMS setup must not mark the notification setup in progress');
  assert.equal(s.saved().futureAutomationConfirmed, true);
});

test('notification help cannot open an invisible SMS guide or run its permission check', async t => {
  const s = await screen(t, { version: '27.0', notificationCaptureSupported: true,
    nativeStatus: { enabled: true, notificationSetupProofAt: Date.now() },
    progress: { futureCaptureSource: 'notification', futureAutomationConfirmed: true, historyStatus: 'complete' } });
  await s.press('iosMessageLearnMore');
  assert.equal(s.button('iosMessageReviewAutomation'), undefined);
  assert.equal(s.button('iosMessageAddAgain'), undefined);
  assert.equal(s.button('iosMessageRunPermissionCheck'), undefined);
  assert.ok(!s.text().includes(s.copy.t('iosMessageGuideSender')));
  assert.ok(s.button('iosMessageContinue'));
});

test('failed Shortcuts scheme probe on future proof offers App Store and never enables capture', async t => {
  const s = await screen(t, { progress: { futureShortcutConfirmed: true },
    controls: { beforeCanOpen: async () => { throw Error('scheme unavailable'); } } });
  await s.press('iosMessageRunPermissionCheck');
  assert.ok(s.text().includes(s.copy.t('iosShortcutsMissing')));
  assert.equal(s.nativeStatus.enabled, false);
  assert.deepEqual(s.urls, []);
  assert.ok(s.button('iosInstallShortcuts'));
  s.controls.beforeCanOpen = undefined;
  await s.press('iosMessageRunPermissionCheck');
  assert.equal(s.nativeStatus.enabled, true);
  assert.equal(s.nativeStatus.firstCapturedAt, null);
  assert.equal(s.onboarded, false);
});

test('older iOS or absent history bridge cannot expose an executable history run', async t => {
  for (const options of [{ version: '25.9' }, { historyAvailable: false }]) {
    const s = await screen(t, { ...options, params: { section: 'history' },
      progress: { historyShortcutConfirmed: true } });
    assert.equal(s.button('historyStartAction'), undefined);
    assert.equal(s.button('iosMessageContinue'), undefined);
    assert.equal(s.values.has(HANDOFF), false);
    assert.deepEqual(s.urls, []);
    if (options.version === '25.9') {
      // History is impossible before iOS 26: the optional card is not shown at all.
      assert.equal(s.all().some(node => node.type === 'ChecklistRow' && node.props.title === s.copy.t('iosMessagePastTitle')), false);
    } else await s.press('iosMessageNextFuture');
    assert.ok(s.button('iosLocalInstallShortcut'));
  }
});

test('history confirmation storage failures cannot launch or manufacture an in-flight handoff', async t => {
  for (const blockedKey of [INSTALLED, HANDOFF, ORIGIN]) {
    const s = await screen(t, { params: { section: 'history' } });
    await s.press('historyAddAction');
    s.controls.beforeStorage = async (operation, key) => {
      if (operation === 'set' && key === blockedKey) throw Error('disk full');
    };
    await s.press('iosMessageHistoryStartAfterAdding');
    assert.deepEqual(s.urls, [HISTORY_URL]);
    assert.equal(s.values.has(HANDOFF), false, blockedKey);
    assert.equal(s.values.has(ORIGIN), false, blockedKey);
    assert.equal(s.saved().returnToOnboarding, true);
    assert.ok(s.button('iosMessageRetrySetup'));
  }
});

test('failed history run clears its handoff and reports a run failure rather than an installation failure', async t => {
  const s = await screen(t, { params: { section: 'history' } });
  await s.press('historyAddAction');
  s.controls.beforeOpen = async url => { if (url.startsWith('shortcuts:')) throw Error('run failed'); };
  await s.press('iosMessageHistoryStartAfterAdding');
  assert.equal(s.values.has(HANDOFF), false);
  assert.equal(s.values.has(ORIGIN), false);
  assert.equal(s.saved().historyShortcutConfirmed, true);
  assert.ok(s.button('historyStartAction'));
  assert.ok(s.text().includes(s.copy.t('iosLocalShortcutRunFailed')),
    'A failed run needs run recovery copy; the Shortcut has already been added.');
});

test('history double start and returning from Shortcuts never start a second extraction', async t => {
  const pending = deferred();
  const s = await screen(t, { params: { section: 'history' } });
  await s.press('historyAddAction');
  s.controls.beforeOpen = url => url.startsWith('shortcuts:') ? pending.promise : undefined;
  const start = s.button('iosMessageHistoryStartAfterAdding');
  start.onPress(); start.onPress(); await s.flush();
  const marker = s.values.get(HANDOFF);
  await s.foreground(5);
  assert.equal(s.urls.filter(url => url.includes('run-shortcut')).length, 1);
  pending.resolve(); await s.flush();
  await s.press('historyContinueAction');
  assert.equal(s.urls.at(-1), 'shortcuts://');
  assert.equal(s.values.get(HANDOFF), marker);
  assert.equal(s.chunksRead, 0);
  assert.equal(s.saved().historyStatus, 'in-progress');
  assert.ok(s.text().includes(s.copy.t('iosMessageHistoryRunningHelp')));
});

test('proof callback success cannot fabricate first SMS and error callback gets actionable feedback', async t => {
  const s = await screen(t, { progress: { futureShortcutConfirmed: true, futureAutomationConfirmed: true } });
  await s.press('iosMessageRunPermissionCheck');
  await s.callback('success');
  assert.equal(s.saved().futureStatus, 'in-progress');
  assert.equal(s.nativeStatus.firstCapturedAt, null);
  assert.ok(s.button('iosMessageRunPermissionCheck'));
  await s.press('iosMessageRunPermissionCheck');
  await s.callback('error');
  assert.ok(s.text().includes(iosEn.failed),
    'Apple x-error return must explain that the Shortcut failed instead of silently showing the same guide.');
  await s.foreground(2);
  assert.ok(s.text().includes(iosEn.failed),
    'Foreground notifications after the callback must not erase the failure before the user retries.');
  assert.ok(s.all().some(n => n.type === 'SetupStep' && n.props.result?.tone === 'fail'), 'the Test step shows a fail result');
  const repair = s.all().find(n => n.type === 'Button' && n.props.label === iosEn.repair);
  assert.ok(repair, 'repair must be on the failed step, not buried in Help');
  repair.props.onPress(); await s.flush();
  assert.ok(s.urls.some(url => url.startsWith('https://www.icloud.com/shortcuts/')));
  assert.equal(s.nativeStatus.firstCapturedAt, null);
});

test('canceled proof and unknown callbacks preserve retry without inventing capture or completing onboarding', async t => {
  const s = await screen(t, { progress: { futureShortcutConfirmed: true, futureAutomationConfirmed: true } });
  await s.press('iosMessageRunPermissionCheck');
  for (const callback of ['cancel', 'unknown', '', 'success']) {
    await s.callback(callback); await s.foreground(2);
    // A stopped check says so instead of silently showing the same step.
    if (callback === 'cancel') assert.ok(s.text().includes(iosEn.stopped));
    assert.equal(s.saved().futureStatus, 'in-progress');
    assert.equal(s.nativeStatus.firstCapturedAt, null);
    assert.equal(s.onboarded, false);
    assert.ok(s.button('iosMessageRunPermissionCheck'));
  }
});

test('native proof, real first-alert receipt, and lost native readiness remain visibly distinct', async t => {
  const s = await screen(t, { progress: { futureAutomationConfirmed: true }, nativeStatus: proven });
  // The done card's result names the evidence it has: a local test, or a real alert.
  const done = () => s.all().find(node => node.type === 'SetupStep' && node.props.testID === 'ios-capture-ready')?.props;
  assert.equal(done().result.tone, 'pass');
  assert.equal(s.nativeStatus.firstCapturedAt, null);
  assert.equal(done().result.title, iosEn.testPassed);
  s.nativeStatus.firstCapturedAt = Date.now(); await s.foreground();
  assert.equal(done().result.title, s.copy.t('iosLocalFirstAlertCaptured'));
  assert.ok(s.announcements.includes(s.copy.t('iosLocalFirstAlertCaptured')));
  s.controls.beforeStatus = async () => { throw Error('native unavailable'); };
  await s.foreground();
  assert.equal(done(), undefined, 'lost native readiness is not shown as done');
  assert.ok(s.text().includes(s.copy.t('iosLocalUpdateRequired')));
  assert.equal(s.button('iosMessageContinue'), undefined);
});

test('canceling reset preserves the original handoff and any protected session', async t => {
  const handoff = Date.now() - 1000;
  const s = await screen(t, { params: { section: 'history' }, handoff,
    progress: { historyShortcutConfirmed: true, historyStatus: 'in-progress' } });
  await s.help('iosMessageResetHistory');
  s.controls.recover = async () => ({ sessionId: 'protected_history_original' });
  await s.confirm('iosMessageResetHistory', true);
  assert.deepEqual(s.discards, []);
  assert.equal(s.values.get(HANDOFF), String(handoff));
  assert.equal(s.saved().historyStatus, 'in-progress');
});

test('reset confirmation cannot discard a newer history attempt created while the sheet is open', async t => {
  const handoff = Date.now() - 2000, replacement = Date.now() - 100;
  const s = await screen(t, { params: { section: 'history' }, handoff,
    progress: { historyShortcutConfirmed: true, historyStatus: 'in-progress' } });
  await s.help('iosMessageResetHistory');
  s.values.set(HANDOFF, String(replacement));
  s.controls.recover = async () => ({ sessionId: 'protected_history_new_attempt' });
  await s.confirm('iosMessageResetHistory');
  assert.deepEqual(s.discards, [], 'The confirmation was for the earlier attempt, not a newer protected session.');
  assert.equal(s.values.get(HANDOFF), String(replacement));
  assert.equal(s.saved().historyStatus, 'in-progress');
});

for (const key of ['iosMessageResetHistory', 'iosMessageSkipHistory']) {
  test(`foreground refresh must not retarget an already-open ${key} confirmation`, async t => {
    const handoff = Date.now() - 2000, replacement = Date.now() - 100;
    const s = await screen(t, { params: { section: 'history' }, handoff, nativeStatus: proven,
      progress: { futureAutomationConfirmed: true, historyShortcutConfirmed: true, historyStatus: 'in-progress' } });
    if (key === 'iosMessageResetHistory') await s.help(key);
    else await s.press(key);
    s.values.set(HANDOFF, String(replacement));
    await s.foreground();
    s.controls.recover = async () => ({ sessionId: 'protected_history_after_foreground' });
    await s.confirm(key);
    assert.deepEqual(s.discards, [], `${key}: confirmation consent belongs to the attempt shown when opened.`);
    assert.equal(s.values.get(HANDOFF), String(replacement));
    assert.equal(s.saved().historyStatus, 'in-progress');
  });
}

test('reset lookup or native discard failure preserves markers and exposes retry', async t => {
  for (const failure of ['recover', 'discard']) {
    const handoff = Date.now() - 1000;
    const s = await screen(t, { params: { section: 'history' }, handoff,
      progress: { historyShortcutConfirmed: true, historyStatus: 'in-progress' } });
    await s.help('iosMessageResetHistory');
    s.controls.recover = async () => { if (failure === 'recover') throw Error('locked'); return { sessionId: 'protected_history_retry' }; };
    s.controls.beforeDiscard = async () => { throw Error('locked'); };
    await s.confirm('iosMessageResetHistory');
    assert.equal(s.values.get(HANDOFF), String(handoff));
    assert.equal(s.values.get(ORIGIN), 'onboarding');
    assert.equal(s.saved().historyStatus, 'in-progress');
    assert.ok(s.text().includes(s.copy.t('historyCancelCleanupFailed')));
    assert.ok(s.button('iosMessageRetrySetup'));
  }
});

test('expired completed history opens explicit review without discarding, reading, or claiming saved SMS', async t => {
  const handoff = Date.now() - 3_600_100;
  const s = await screen(t, { params: { section: 'history' }, handoff,
    progress: { historyStatus: 'in-progress' },
    controls: { recover: async () => ({ sessionId: 'protected_history_late_result' }) } });
  assert.equal(s.routes.at(-1)[1].pathname, '/import-sms');
  assert.equal(s.routes.at(-1)[1].params.history, 'protected_history_late_result');
  assert.deepEqual(s.discards, []);
  assert.equal(s.chunksRead, 0);
  assert.equal(s.saved().historyStatus, 'in-progress');
  assert.equal(s.values.get(ORIGIN), 'onboarding');
});

test('expired history with failed native lookup retains recovery and successful retry can recover', async t => {
  const handoff = Date.now() - 3_600_100;
  const s = await screen(t, { params: { section: 'history' }, handoff,
    progress: { historyStatus: 'in-progress' }, controls: { recover: async () => { throw Error('locked'); } } });
  assert.equal(s.values.get(HANDOFF), String(handoff));
  assert.equal(s.routes.length, 0);
  assert.ok(s.text().includes(s.copy.t('iosHistoryRefreshFailed')));
  s.controls.recover = async () => ({ sessionId: 'protected_history_after_unlock' });
  await s.press('iosMessageRetrySetup');
  assert.equal(s.routes.at(-1)[1].params.history, 'protected_history_after_unlock');
});

test('deferral cancel and stale confirmation cannot disable capture or dispose a newer handoff', async t => {
  const s = await screen(t, { progress: { futureAutomationConfirmed: true }, nativeStatus: proven });
  await s.section('history');
  await s.press('iosMessageSkipHistory');
  await s.confirm('iosMessageSkipHistory', true);
  assert.equal(s.saved().historySkippedForNow, undefined);
  assert.deepEqual(s.receipts, []);
  await s.press('iosMessageSkipHistory');
  const replacement = Date.now(); s.values.set(HANDOFF, String(replacement));
  await s.confirm('iosMessageSkipHistory');
  assert.equal(s.values.get(HANDOFF), String(replacement));
  assert.equal(s.saved().historySkippedForNow, undefined);
  assert.deepEqual(s.discards, []);
  assert.ok(s.text().includes(s.copy.t('iosMessageSkipHistoryChanged')));
});

test('failed initial durable save cannot leave onboarding and can finish after retry', async t => {
  const s = await screen(t, { progress: ready, nativeStatus: proven,
    controls: { beforeDurable: async () => { throw Error('disk full'); } } });
  await s.press('iosMessageContinue');
  assert.equal(s.onboarded, false);
  assert.equal(s.saved().returnToOnboarding, true);
  assert.deepEqual(s.routes, []);
  assert.deepEqual(s.growth, []);
  assert.ok(s.text().includes(s.copy.t('iosMessageFinishFailed')));
  s.controls.beforeDurable = undefined;
  await s.press('iosMessageContinue');
  assert.equal(s.onboarded, true);
  assert.equal(s.saved().returnToOnboarding, false);
  assert.equal(s.routes.at(-1)[1], '/');
  assert.equal(s.growth.length, 1);
});

test('failed final durable save locks back navigation until a successful finish retry', async t => {
  const s = await screen(t, { progress: ready, nativeStatus: proven,
    controls: { beforeDurable: async count => { if (count >= 2) throw Error('disk full'); } } });
  await s.press('iosMessageContinue');
  assert.equal(s.onboarded, true, 'The store updates in memory before its second durable save.');
  assert.equal(s.saved().returnToOnboarding, true);
  assert.equal(s.button('back').disabled, true);
  assert.deepEqual(s.routes, []);
  assert.deepEqual(s.growth, []);
  const route = s.all().find(node => node.type === 'StackScreen');
  assert.equal(route.props.options.gestureEnabled, false);
  s.controls.beforeDurable = undefined;
  await s.press('iosMessageContinue');
  assert.equal(s.saved().returnToOnboarding, false);
  assert.equal(s.routes.at(-1)[1], '/');
  assert.equal(s.receipts.filter(receipt => receipt[0] === 'onboarded').length, 1);
});

test('repeated Finish while persistence is pending produces a single completion and route', async t => {
  const pending = deferred();
  const s = await screen(t, { progress: ready, nativeStatus: proven,
    controls: { beforeDurable: () => pending.promise } });
  const finish = s.button('iosMessageContinue'); finish.onPress(); finish.onPress();
  await s.flush();
  assert.equal(s.button('back').disabled, true);
  assert.equal(s.durableCalls, 1);
  pending.resolve(); await s.flush();
  assert.equal(s.routes.length, 1);
  assert.equal(s.growth.length, 1);
  assert.equal(s.receipts.filter(receipt => receipt[0] === 'onboarded').length, 1);
});

test('failed progress restore remains actionable and retries without silently finishing', async t => {
  let fail = true;
  const s = await screen(t, { controls: { beforeStorage: async (_op, key) => {
    if (fail && key === PROGRESS) throw Error('unavailable');
  } } });
  assert.ok(s.text().includes(s.copy.t('historySetupStateFailed')));
  assert.equal(s.onboarded, false);
  assert.deepEqual(s.urls, []);
  fail = false;
  await s.press('iosMessageRetrySetup');
  assert.ok(s.button('iosLocalInstallShortcut'));
  assert.deepEqual(s.routes, []);
  assert.equal((await s.progress.loadIosMessageSetupProgress()).returnToOnboarding, true,
    'Retry after a failed onboarding-started write must restore the onboarding return context.');
});

test('retrying an action failure preserves the section selected after the initial deep link', async t => {
  const s = await screen(t, { params: { section: 'history' } });
  await s.press('iosMessageNextFuture');
  s.controls.beforeOpen = async () => { throw Error('offline'); };
  await s.press('iosLocalInstallShortcut');
  assert.equal(s.saved().activeSection, 'future');
  s.controls.beforeOpen = undefined;
  await s.press('iosMessageRetrySetup');
  assert.equal(s.saved().activeSection, 'future',
    'Only failed initialization should replay the requested section; ordinary retry retains the current step.');
});

const labelled = (s, label) => s.all().find(n => n.type === 'Button' && n.props.label === label)?.props;
const step = (s, testID) => s.all().find(n => n.type === 'SetupStep' && n.props.testID === testID)?.props;

test('a working v2 setup is shown as one upgrade card, not a broken setup, until its owner starts', async t => {
  const s = await screen(t, { bundled: true, progress: ready, nativeStatus: { ...proven, setupProofAt: Date.now() - 60_000 } });
  assert.ok(s.all().some(n => n.props?.testID === 'ios-capture-upgrade'));
  assert.ok(labelled(s, iosEn.upgradeAction));
  assert.equal(s.button('iosLocalInstallShortcut'), undefined, 'no unexplained "Add the Shortcut" step');
  assert.deepEqual([step(s, 'ios-capture-upgrade').result.tone, step(s, 'ios-capture-upgrade').result.title],
    ['pass', 'Working · update available']);
  await s.foreground(2);
  assert.equal(s.saved().futureStatus, 'complete', 'no downgraded status is written before the owner starts');
  assert.equal(s.saved().futureAutomationConfirmed, true, 'Home keeps reporting the working setup');
});

test('replacing v2 requires v3 installation, a fresh v3 check and re-pointing the existing automation', async t => {
  const s = await screen(t, { bundled: true, progress: ready,
    nativeStatus: { ...proven, setupProofAt: Date.now() - 60_000, firstCapturedAt: Date.now() - 60_000 } });
  const videos = () => s.all().filter(node => node.type === 'VideoGuide').map(node => node.props.kind);
  assert.deepEqual(videos(), [], 'the upgrade card adds the shortcut before any automation video');
  labelled(s, iosEn.upgradeAction).onPress(); await s.flush();
  assert.equal(s.urls[0], 'file:///app/Wafra%20Capture%20v3.shortcut');
  assert.equal(s.saved().futureAutomationConfirmed, true, 'starting the update never flips Home');
  assert.equal(s.saved().futureAutomationRelink, true);
  labelled(s, iosEn.addedCheck).onPress(); await s.flush();
  assert.ok(s.button('iosMessageRunPermissionCheck'));
  assert.equal(s.urls.length, 2, 'confirmation starts the setup check');
  assert.equal(new URL(s.urls[1]).searchParams.get('name'), 'Wafra Capture v3');
  await s.callback('success');
  assert.ok(s.button('iosMessageRunPermissionCheck'), 'old v2 receipt cannot prove the v3 run');
  s.nativeStatus.setupProofVersion = 3; s.nativeStatus.setupProofAt = Date.now() + 1; await s.foreground();
  // Proven, but the old automation still runs the old Shortcut: point it at v3.
  assert.ok(labelled(s, iosEn.editExisting));
  assert.deepEqual(videos(), ['capture'], 're-pointing the automation keeps its video');
  assert.equal(s.button('iosMessageContinue'), undefined);
  labelled(s, 'I updated the automation').onPress(); await s.flush();
  assert.equal(s.saved().futureAutomationRelink, undefined);
  assert.equal(s.saved().futureShortcutVersion, 3);
  assert.ok(s.button('iosMessageContinue'));
  assert.equal(s.onboarded, false);
});

test('reinstalling keeps the confirmed automation; a stopped check cannot reuse the older proof', async t => {
  const provenAt = Date.now() - 60_000;
  const s = await screen(t, { bundled: true,
    progress: { ...ready, futureShortcutVersion: 3, futureAutomationConfirmedAt: provenAt },
    nativeStatus: { enabled: true, setupProofVersion: 3, setupProofAt: provenAt } });
  assert.ok(s.button('iosMessageContinue'));
  await s.help('iosMessageAddAgain');
  assert.equal(s.saved().futureAutomationConfirmed, true, 'Home is unchanged until a new check succeeds');
  assert.ok(Number.isSafeInteger(s.saved().futureAttemptStartedAt));
  labelled(s, iosEn.addedCheck).onPress(); await s.flush();
  await s.callback('cancel');
  assert.ok(s.text().includes(iosEn.stopped));
  assert.ok(s.button('iosMessageRunPermissionCheck'), 'the older proof is not the result of this attempt');
  assert.equal(s.button('iosMessageContinue'), undefined);
  assert.equal(s.saved().futureAutomationConfirmed, true);
  s.nativeStatus.setupProofAt = Date.now() + 1; await s.foreground();
  assert.ok(s.button('iosMessageContinue'), 'a new successful check restores the finished setup without re-confirming');
});

test('a duplicate-copy failure asks for the automation to be checked again after the next good test', async t => {
  // Shortcuts Replace/Keep Both leaves two same-named copies; run-by-name then
  // fails with NSCocoaErrorDomain 4, and deleting the extra copy also deletes
  // any automation that ran it.
  const provenAt = Date.now() - 60_000;
  const s = await screen(t, { bundled: true,
    progress: { ...ready, futureShortcutVersion: 3, futureAutomationConfirmedAt: provenAt },
    nativeStatus: { enabled: true, setupProofVersion: 3, setupProofAt: provenAt } });
  await s.help('iosMessageAddAgain');
  labelled(s, iosEn.addedCheck).onPress(); await s.flush();
  await s.returnWith({ errorDomain: 'NSCocoaErrorDomain', errorCode: '4' });
  await s.callback('error');
  assert.ok(s.all().some(n => n.props?.testID === 'ios-shortcut-check-not-found'));
  assert.ok(s.text().includes('remove the Message automation that used it'));
  assert.equal(s.saved().futureAutomationRelink, true);
  assert.equal(s.saved().futureAutomationConfirmed, true, 'Home keeps reporting until the owner acts');
  // The owner deletes the extra copy in Shortcuts and runs the test again.
  labelled(s, iosEn.retry).onPress(); await s.flush();
  await s.callback('success');
  s.nativeStatus.setupProofAt = Date.now() + 1; await s.foreground();
  assert.equal(s.button('iosMessageContinue'), undefined, 'a passing test alone cannot prove the automation survived');
  assert.ok(s.text().includes('Check your Message automation'), s.text());
  labelled(s, 'I updated the automation').onPress(); await s.flush();
  assert.equal(s.saved().futureAutomationRelink, undefined);
  assert.ok(s.button('iosMessageContinue'));
});

test('returning from the Shortcuts share sheet runs the setup check once, without another tap', async t => {
  const s = await screen(t, { bundled: true });
  await s.press('iosLocalInstallShortcut');
  assert.equal(s.urls.length, 1);
  await s.foreground(); // The share sheet closing is not a return from Shortcuts.
  assert.equal(s.urls.length, 1);
  await s.leaveAndReturn();
  assert.equal(s.urls.length, 2);
  assert.equal(new URL(s.urls[1]).searchParams.get('name'), 'Wafra Capture v3');
  assert.equal(s.saved().futureShortcutConfirmed, false, 'the automatic test says nothing for the owner');
  await s.leaveAndReturn();
  assert.equal(s.urls.length, 2, 'the automatic check runs once per install');
  // The test passed: its proof is what marks the Shortcut added, and setup moves on.
  await s.testPassed();
  assert.equal(s.saved().futureShortcutConfirmed, true);
  assert.ok(s.all().some(node => node.props?.testID === 'ios-automation-guide-step'), 'on to the automation, with no "I added it" tap');
});

test('a share sheet that was only closed does not run the setup check on a later trip out of Wafra', async t => {
  const closed = await screen(t, { bundled: true });
  await closed.press('iosLocalInstallShortcut'); // the sheet closed; nothing was handed over
  assert.equal(closed.urls.length, 1);
  closed.advance(11 * 1000);
  await closed.leaveAndReturn(); // some other app, some time later
  assert.equal(closed.urls.length, 1, 'no surprise jump to Shortcuts');
  assert.equal(closed.saved().futureShortcutConfirmed, false, 'and nothing is marked added');
  await closed.leaveAndReturn();
  assert.equal(closed.urls.length, 1, 'nor on any later return');

  const slow = await screen(t, { bundled: true });
  await slow.press('iosLocalInstallShortcut');
  slow.advance(4 * 1000); // Shortcuts took a few seconds to come to the front
  await slow.leaveAndReturn();
  assert.equal(slow.urls.length, 2, 'a hand-over leaves within moments of the sheet closing');
  await slow.testPassed();
  assert.equal(slow.saved().futureShortcutConfirmed, true);
});

test('the automatic test claims nothing: a failed one leaves no mark, and a retry that passes needs no "I added it"', async t => {
  // Timing cannot tell a hand-over from someone who closed the sheet and left
  // Wafra two seconds later. Only a test that passes marks the Shortcut added.
  const none = await screen(t, { bundled: true });
  await none.press('iosLocalInstallShortcut'); // the sheet closed; nothing was handed over
  none.advance(2 * 1000);
  await none.leaveAndReturn();
  assert.equal(none.urls.length, 2, 'the test is attempted');
  assert.equal(none.saved().futureShortcutConfirmed, false, 'nothing is claimed while it runs');
  await none.returnWith({ errorDomain: 'NSCocoaErrorDomain', errorCode: '4' });
  await none.callback('error');
  assert.equal(none.saved().futureShortcutConfirmed, false, 'Shortcuts has no such Shortcut: nothing was marked');
  assert.ok(none.all().some(n => n.props?.testID === 'ios-shortcut-check-not-found'), 'and the card says what to do');
  // Sorted out in Shortcuts (added, or the extra copy deleted), then "Run test again" from the card.
  labelled(none, iosEn.retry).onPress(); await none.flush();
  assert.equal(none.urls.length, 3);
  assert.equal(none.saved().futureShortcutConfirmed, false);
  await none.returnWith({ errorDomain: undefined, errorCode: undefined });
  await none.testPassed();
  assert.equal(none.saved().futureShortcutConfirmed, true, 'the passing test marks it added');
  assert.ok(none.all().some(node => node.props?.testID === 'ios-automation-guide-step'),
    'and setup moves on, without asking "Back from Shortcuts?" again');

  // A proof from before this attempt says nothing about the copy being added now.
  const stale = await screen(t, { bundled: true, nativeStatus: { enabled: true, setupProofVersion: 3, setupProofAt: Date.now() - 60 * 1000 } });
  await stale.press('iosLocalInstallShortcut');
  await stale.foreground();
  assert.equal(stale.saved().futureShortcutConfirmed, false);

  // The owner's own "I added it" is the owner's word, whatever the test then finds.
  const owner = await screen(t, { bundled: true });
  await owner.press('iosLocalInstallShortcut');
  labelled(owner, iosEn.addedCheck).onPress(); await owner.flush();
  await owner.returnWith({ errorDomain: 'NSCocoaErrorDomain', errorCode: '4' });
  await owner.callback('error');
  assert.equal(owner.saved().futureShortcutConfirmed, true);

  // An automatic test that was stopped proves nothing either: the card still asks.
  const stopped = await screen(t, { bundled: true });
  await stopped.press('iosLocalInstallShortcut');
  await stopped.leaveAndReturn();
  await stopped.callback('cancel');
  assert.equal(stopped.saved().futureShortcutConfirmed, false);
  assert.ok(labelled(stopped, iosEn.addedCheck), '"I added it" is still there to tap');
  const notice = stopped.all().find(node => node.props?.testID === 'ios-shortcut-check-stopped');
  assert.equal([notice.props.children].flat().filter(value => typeof value === 'string').join(''), iosEn.stoppedBeforeAdded,
    'the notice names the button this card has, not "Run test"');
  assert.ok(iosEn.stoppedBeforeAdded.includes(iosEn.addedCheck));
  const arabic = load(path.join(root, 'src/lib/ios-shortcut-setup-copy.ts')).iosShortcutSetupCopy('ar');
  assert.ok(arabic.stoppedBeforeAdded.includes(arabic.addedCheck));
});

test('"How it works" gives the add card\'s advice for a Shortcut that is already there, not "Replace"', async t => {
  const provenAt = Date.now() - 60_000;
  const s = await screen(t, { bundled: true,
    progress: { ...ready, futureShortcutVersion: 3, futureAutomationConfirmedAt: provenAt },
    nativeStatus: { enabled: true, setupProofVersion: 3, setupProofAt: provenAt } });
  await s.press('iosMessageLearnMore');
  assert.ok(s.button('iosMessageAddAgain'), 'the sheet offers Reinstall Shortcut');
  assert.ok(s.text().includes(iosEn.helpReinstall), 'and explains it with the current advice');
  assert.equal(/choose Replace/.test(s.text()), false, 'Replace leaves two copies with one name');
  const ar = load(path.join(root, 'src/lib/ios-shortcut-setup-copy.ts')).iosShortcutSetupCopy('ar');
  assert.match(iosEn.helpReinstall, /tap Cancel/);
  assert.equal(/Replace|Keep Both/.test(iosEn.helpReinstall), false);
  assert.match(ar.helpReinstall, /«إلغاء»/);
  assert.equal(/استبدال/.test(ar.helpReinstall), false);
});

test('opening another capture setup from the card cancels the automatic check', async t => {
  const s = await screen(t, { version: '26.6', applePayCaptureSupported: true, bundled: true });
  s.all().find(node => node.props?.testID === 'ios-capture-route-sms').props.onPress(); await s.flush();
  await s.press('iosLocalInstallShortcut'); // the sheet closed
  const shared = s.urls.length;
  const applePay = s.all().find(node => node.type === 'Button' && node.props.label === 'Set up Apple Pay');
  assert.ok(applePay, 'Apple Pay is offered below the bank-text card');
  applePay.props.onPress(); await s.flush();
  assert.equal(s.routes.at(-1)[1].pathname, '/ios-apple-pay-setup');
  s.advance(2 * 1000);
  await s.leaveAndReturn(); // Wafra left from the Apple Pay screen now on top
  assert.equal(s.urls.length, shared, 'the bank-text check does not run underneath it');
  assert.equal(s.saved().futureShortcutConfirmed, false);
});

test('the moment Wafra stopped being in front decides, not when the background event is handled', async t => {
  const s = await screen(t, { bundled: true });
  await s.press('iosLocalInstallShortcut');
  s.advance(1000);
  s.emit('inactive'); // leaving for Shortcuts, a second after the sheet closed
  s.advance(3 * 60 * 1000); // iOS suspended Wafra; the rest is only handled on return
  s.emit('background'); s.emit('active');
  await s.flush();
  assert.equal(s.urls.length, 2, 'still the hand-over');

  const peeked = await screen(t, { bundled: true });
  await peeked.press('iosLocalInstallShortcut');
  peeked.emit('inactive'); await peeked.foreground(); // a pull-down and back: never left
  peeked.advance(30 * 1000);
  await peeked.leaveAndReturn();
  assert.equal(peeked.urls.length, 1, 'an earlier glance away is not when Wafra left');
});

test('coming back while the share sheet is still on screen is not a return from Shortcuts', async t => {
  // Left Wafra with the sheet open, came back, then closed the sheet.
  const cancelled = await screen(t, { bundled: true });
  const closeSheet = cancelled.holdShare();
  cancelled.button('iosLocalInstallShortcut').onPress(); await cancelled.flush();
  assert.equal(cancelled.urls.length, 1);
  await cancelled.leaveAndReturn();
  cancelled.advance(3 * 1000);
  closeSheet(); await cancelled.flush();
  assert.equal(cancelled.urls.length, 1, 'closing the sheet runs nothing');
  assert.equal(cancelled.saved().futureShortcutConfirmed, false);
  cancelled.advance(11 * 1000);
  await cancelled.leaveAndReturn();
  assert.equal(cancelled.urls.length, 1, 'nor does a later trip out of Wafra');

  // Same start, but Shortcuts is then picked from that sheet: the real return runs the check.
  const picked = await screen(t, { bundled: true });
  const handOver = picked.holdShare();
  picked.button('iosLocalInstallShortcut').onPress(); await picked.flush();
  await picked.leaveAndReturn();
  picked.advance(3 * 1000);
  picked.leave();
  handOver(); await picked.flush();
  assert.equal(picked.urls.length, 1, 'nothing runs while Wafra is leaving for Shortcuts');
  picked.advance(20 * 1000);
  await picked.foreground();
  assert.equal(picked.urls.length, 2, 'back from Shortcuts: the check runs once');
  assert.equal(new URL(picked.urls[1]).searchParams.get('name'), 'Wafra Capture v3');
  await picked.leaveAndReturn();
  assert.equal(picked.urls.length, 2);
});

test('a share whose completion arrives right behind the return still runs the setup check', async t => {
  const s = await screen(t, { bundled: true });
  const complete = s.holdShare();
  s.button('iosLocalInstallShortcut').onPress(); await s.flush();
  await s.leaveAndReturn();
  assert.equal(s.urls.length, 1, 'the open install is not interrupted');
  complete(); await s.flush();
  assert.equal(s.urls.length, 2, 'and the check is not lost');
  await s.testPassed();
  assert.equal(s.saved().futureShortcutConfirmed, true);
});

test('a return more than fifteen minutes after adding the Shortcut does not run the setup check', async t => {
  const s = await screen(t, { bundled: true });
  await s.press('iosLocalInstallShortcut');
  s.leave();
  s.advance(16 * 60 * 1000);
  await s.foreground();
  assert.equal(s.urls.length, 1);
  assert.equal(s.saved().futureShortcutConfirmed, false);
  await s.leaveAndReturn();
  assert.equal(s.urls.length, 1, 'and it is not kept for a later return');
});

test('automation guide is one Apple screen per step, leads with Open Shortcuts, and is honest about verification', async t => {
  const s = await screen(t, { bundled: true, progress: { futureShortcutConfirmed: true, futureShortcutVersion: 3 },
    nativeStatus: { enabled: true, setupProofVersion: 3, setupProofAt: Date.now() - 1000 } });
  const progress = s.all().find(n => n.type === 'StepProgress');
  assert.equal(progress.props.current, 3, 'the guide shows step 3 of 3 (Automate)');
  const first = step(s, 'ios-automation-guide-step');
  assert.deepEqual([first.badge, first.title, first.chips.join(' › ')], ['3.1', 'Open Shortcuts', 'Automation › +']);
  const buttons = s.all().filter(n => n.type === 'Button');
  const open = buttons.find(n => n.props.label === 'Open Shortcuts');
  assert.ok(open);
  assert.equal(open.props.variant, undefined, 'Open Shortcuts is the primary action');
  assert.equal(s.button('iosLocalAutomationAdded'), undefined, 'confirmation comes after the last Apple screen');
  assert.match(first.body, /If it opens somewhere else, tap Automation, then \+/,
    'Automation and + are only for a Shortcuts that did not open on the trigger list');
  assert.equal(s.all().some(n => n.props?.testID === 'ios-automation-all-steps'), false);
  // Opening Shortcuts moves the guide on to the next Apple screen, and puts
  // every remaining step and the confirmation on the card for the return.
  open.props.onPress(); await s.flush();
  assert.ok(s.urls.includes('shortcuts://create-automation'));
  assert.ok(s.all().some(n => n.props?.testID === 'ios-automation-all-steps'),
    'back from Shortcuts the whole list is visible without paging');
  const early = s.all().filter(n => n.type === 'Button' && n.props.label === s.copy.t('iosLocalAutomationAdded'));
  assert.deepEqual(early.map(n => n.props.variant), ['secondary'],
    'the confirmation is reachable without three more Next taps');
  const screens = [step(s, 'ios-automation-guide-step')];
  while (screens.at(-1).title !== 'Pick the shortcut') {
    labelled(s, iosEn.next).onPress(); await s.flush();
    screens.push(step(s, 'ios-automation-guide-step'));
  }
  assert.deepEqual(screens.map(item => item.title), ['Choose Message', 'Type one space', 'Run Immediately', 'Pick the shortcut']);
  assert.equal(s.all().filter(n => n.type === 'Button' && n.props.label === s.copy.t('iosLocalAutomationAdded')).length, 1,
    'the last screen keeps one confirmation, not two');
  assert.equal(screens.at(-1).chips.join(' › '), 'Wafra Capture v3 › Done (if shown)', 'the exact Shortcut name is shown to pick');
  await s.press('iosLocalAutomationAdded');
  const done = () => step(s, 'ios-capture-ready');
  assert.deepEqual([done().result.title, done().result.body], [iosEn.testPassed, iosEn.waitingAutomation]);
  // A nonfinancial manual-text receipt shares this clock but proves no bank alert.
  s.nativeStatus.lastReceivedAt = s.saved().futureAutomationConfirmedAt + 5; await s.foreground();
  assert.deepEqual([done().result.title, done().result.body], [iosEn.testPassed, iosEn.waitingAutomation]);
  s.nativeStatus.firstCapturedAt = s.nativeStatus.lastReceivedAt; await s.foreground();
  assert.equal(done().result.title, s.copy.t('iosLocalFirstAlertCaptured'));
  s.nativeStatus.firstCapturedAt = null;
  // An Apple Pay receipt on the shared queue clock is not Message evidence.
  s.nativeStatus.lastApplePayReceivedAt = s.nativeStatus.lastReceivedAt; await s.foreground();
  assert.deepEqual([done().result.title, done().result.body], [iosEn.testPassed, iosEn.waitingAutomation]);
});

test('iOS 26: the floating guide is started before Shortcuts opens, and never stands in the way of opening it', async t => {
  const setup = () => screen(t, { version: '26.6', bundled: true, progress: { futureShortcutConfirmed: true, futureShortcutVersion: 3 },
    nativeStatus: { enabled: true, setupProofVersion: 3, setupProofAt: Date.now() - 1000 } });
  const guideOf = s => s.all().find(node => node.type === 'VideoGuide' && node.props.kind === 'capture');
  const open = s => labelled(s, 'Open Shortcuts');
  // The guide is rendered with a handle the screen can start, its caption and its spoken label.
  const s = await setup();
  const guide = guideOf(s);
  assert.equal(guide.props.caption, iosEn.floatingGuideCaption);
  assert.equal(guide.props.accessibilityLabel, iosEn.floatingGuideLabel);
  assert.equal(guide.props.handle.current, null);
  // No floating video on this iPhone (nothing mounted a handle): Shortcuts opens straight away.
  open(s).onPress(); await s.flush();
  assert.deepEqual(s.urls, ['shortcuts://create-automation']);

  // A mounted guide: it is started first, and Shortcuts opens only once it has answered.
  const floated = await setup();
  const started = deferred(); let starts = 0;
  guideOf(floated).props.handle.current = { start: () => { starts++; return started.promise; }, stop() {} };
  open(floated).onPress(); open(floated).onPress(); await floated.flush();
  assert.equal(starts, 1, 'a second tap while it starts does not start it twice');
  assert.deepEqual(floated.urls, [], 'Shortcuts waits for the video to be on screen');
  started.resolve(true); await floated.flush();
  assert.deepEqual(floated.urls, ['shortcuts://create-automation']);
  assert.ok(floated.all().some(n => n.props?.testID === 'ios-automation-all-steps'), 'the written steps are still there on return');

  // A guide that cannot float (false) or fails outright still opens Shortcuts.
  for (const outcome of [async () => false, async () => { throw new Error('no picture in picture'); }]) {
    const fallback = await setup();
    guideOf(fallback).props.handle.current = { start: outcome, stop() {} };
    open(fallback).onPress(); await fallback.flush();
    assert.deepEqual(fallback.urls, ['shortcuts://create-automation']);
    // And it can be opened again afterwards: back to the first guide screen, same button.
    labelled(fallback, iosEn.previous).onPress(); await fallback.flush();
    open(fallback).onPress(); await fallback.flush();
    assert.equal(fallback.urls.length, 2, 'a failed start does not leave the button dead');
  }
});

test('automation handoff failure stays on Step 3 with proof, manual navigation and retry in both languages', async t => {
  for (const language of ['en', 'ar']) {
    const words = load(path.join(root, 'src/lib/ios-shortcut-setup-copy.ts')).iosShortcutSetupCopy(language);
    const proofAt = Date.now() - 1000;
    const s = await screen(t, { language, bundled: true,
      progress: { futureShortcutConfirmed: true, futureShortcutVersion: 3 },
      nativeStatus: { enabled: true, setupProofVersion: 3, setupProofAt: proofAt },
      controls: { beforeOpen: async () => { throw Error('private OS description'); } } });
    await s.press('iosLocalOpenAutomation');
    assert.equal(s.all().find(n => n.type === 'StepProgress').props.current, 3);
    assert.equal(step(s, 'ios-shortcut-check-step'), undefined, 'opening Apple UI cannot fail a passed local test');
    assert.ok(s.text().includes(words.automationOpenFailed));
    assert.ok(s.text().includes(words.automationOpenManually));
    assert.ok(labelled(s, words.automationOpenRetry));
    assert.equal(s.nativeStatus.setupProofAt, proofAt);
    assert.equal(s.saved().futureAutomationConfirmed, false);
    assert.equal(s.button('iosMessageContinue'), undefined);
    await s.foreground(2);
    assert.ok(s.text().includes(words.automationOpenFailed), 'manual guidance survives a native status refresh');
    // Reading the next Apple screen is manual navigation, not capture evidence.
    labelled(s, words.next).onPress(); await s.flush();
    assert.equal(step(s, 'ios-automation-guide-step').title, words.guide[1].title);
    assert.equal(s.saved().futureAutomationConfirmed, false);
    s.controls.beforeOpen = undefined;
    labelled(s, words.automationOpenRetry).onPress(); await s.flush();
    assert.equal(s.text().includes(words.automationOpenFailed), false);
    assert.equal(s.nativeStatus.setupProofAt, proofAt);
  }
});

test('automation fallback success advances the guide and a later test failure still owns Step 2', async t => {
  const s = await screen(t, { bundled: true,
    progress: { futureShortcutConfirmed: true, futureShortcutVersion: 3 },
    nativeStatus: { enabled: true, setupProofVersion: 3, setupProofAt: Date.now() - 1000 },
    controls: { beforeOpen: async url => { if (url.includes('create-automation')) throw Error('unavailable'); } } });
  await s.press('iosLocalOpenAutomation');
  assert.equal(step(s, 'ios-automation-guide-step').title, iosEn.guide[1].title);
  assert.equal(s.text().includes(iosEn.automationOpenFailed), false);
  await s.help('iosMessageRunPermissionCheck');
  await s.callback('error');
  assert.ok(step(s, 'ios-shortcut-check-step'));
  assert.ok(s.text().includes(iosEn.failed));
  assert.equal(step(s, 'ios-automation-guide-step'), undefined);
});

test('old and unsolicited callbacks cannot stop or fail the new check, and remount keeps native proof', async t => {
  const proof = { enabled: true, setupProofVersion: 3, setupProofAt: Date.now() - 1000 };
  const progress = { futureShortcutConfirmed: true, futureShortcutVersion: 3 };
  const s = await screen(t, { bundled: true, progress, nativeStatus: proof });
  await s.callback('error', 'unsolicited-capture-attempt');
  assert.ok(step(s, 'ios-automation-guide-step'));
  assert.equal(s.text().includes(iosEn.failed), false);
  await s.help('iosMessageRunPermissionCheck');
  const firstUrl = new URL(s.urls.at(-1));
  const first = new URL(firstUrl.searchParams.get('x-error')).searchParams.get('shortcutAttempt');
  await s.press('iosMessageRunPermissionCheck');
  for (const result of ['error', 'cancel']) {
    await s.callback(result, first);
    assert.equal(s.text().includes(iosEn.failed), false);
    assert.equal(s.text().includes(iosEn.stopped), false);
  }
  await s.callback('error');
  assert.ok(s.text().includes(iosEn.failed), 'the matching current callback is still actionable');
  const remounted = await screen(t, { bundled: true, progress, nativeStatus: proof,
    params: { shortcutResult: 'error', shortcutAttempt: first } });
  assert.ok(step(remounted, 'ios-automation-guide-step'));
  assert.equal(remounted.text().includes(iosEn.failed), false);
});

test('the automation video waits for step 3, after the shortcut is added and tested', async t => {
  const videos = s => s.all().filter(node => node.type === 'VideoGuide').map(node => node.props.kind);
  const s = await screen(t, { bundled: true, params: { fromOnboarding: '1' }, progress: { futureStatus: 'in-progress' } });
  assert.ok(s.button('iosLocalInstallShortcut'), 'step 1 adds the shortcut');
  assert.deepEqual(videos(s), [], 'no automation video before the shortcut exists');
  await s.press('iosLocalInstallShortcut');
  await s.leaveAndReturn();
  assert.equal(step(s, 'ios-automation-guide-step'), undefined, 'the test runs before the automation guide');
  assert.deepEqual(videos(s), []);
  s.nativeStatus.enabled = true; s.nativeStatus.setupProofVersion = 3; s.nativeStatus.setupProofAt = Date.now();
  await s.foreground();
  assert.ok(step(s, 'ios-automation-guide-step'), 'a passed test opens step 3');
  assert.deepEqual(videos(s), ['capture'], 'the recording sits with the step it shows');
  await s.automate();
  assert.ok(step(s, 'ios-capture-ready'));
  assert.deepEqual(videos(s), [], 'the finished setup drops the guide video');
});

test('a failed check overrides an already-open automation review guide', async t => {
  const s = await screen(t, { progress: ready, nativeStatus: proven });
  await s.help('iosMessageReviewAutomation');
  assert.ok(step(s, 'ios-automation-guide-step'));
  await s.help('iosMessageRunPermissionCheck');
  await s.callback('error');
  assert.equal(step(s, 'ios-automation-guide-step'), undefined);
  assert.ok(s.all().some(n => n.type === 'Button' && n.props.label === iosEn.repair));
  assert.ok(s.text().includes(iosEn.failed));
});


test('Apple Pay is a secondary option below SMS and merely opening it keeps a finished SMS setup', async t => {
  // Settings retains the same optional Apple Pay entry and saved-source behavior.
  const s = await screen(t, { version: '27.0', knownBanks: [], applePayCaptureSupported: true, bundled: true, params: { fromOnboarding: '0' },
    progress: { futureShortcutConfirmed: true, futureShortcutVersion: 3, futureAutomationConfirmed: true, futureStatus: 'complete' },
    nativeStatus: { enabled: true, setupProofVersion: 3, setupProofAt: Date.now() - 1000 } });
  const nodes = s.all();
  const other = nodes.findIndex(n => n.props?.testID === 'ios-setup-other-sources');
  assert.ok(other > nodes.findIndex(n => n.props?.testID === 'ios-message-setup-guide'), 'other sources come after the SMS guide');
  // With bank texts ready, the block says who Apple Pay is for and that both may stay on.
  assert.equal([nodes.find(n => n.props?.testID === 'ios-setup-other-sources-body').props.children].flat().join(''),
    iosEn.otherWaysMixedBody);
  assert.match(iosEn.otherWaysMixedBody, /bank doesn’t text you\? Add Apple Pay/);
  const action = nodes.find(n => n.type === 'Button' && n.props.label === 'Set up Apple Pay');
  assert.ok(action); action.props.onPress(); await s.flush();
  assert.equal(s.saved().futureCaptureSource, undefined);
  assert.equal(s.saved().futureShortcutConfirmed, true);
  assert.equal(s.saved().futureAutomationConfirmed, true);
  assert.equal(s.saved().futureShortcutVersion, 3);
  assert.equal(s.saved().futureStatus, 'complete');
  assert.equal(s.routes.at(-1)[1].pathname, '/ios-apple-pay-setup');
  assert.deepEqual(s.store.state.knownBanks, []);
  assert.equal(s.receipts.some(r => r[0] === 'enabled'), false, 'opening Apple Pay setup changes no native capture state');
});
test('Apple Pay onboarding requires its own proof and manual automation confirmation', async t => {
  for (const proven of [false, true]) {
    const s = await screen(t, { version: '27.0', knownBanks: [], applePayCaptureSupported: true, bundled: true,
      nativeStatus: { enabled: true, setupProofVersion: 3, firstCapturedAt: Date.now(),
        ...(proven ? { applePaySetupProofAt: Date.now() } : {}) },
      progress: { futureCaptureSource: 'apple-pay', futureAutomationConfirmed: true, historyStatus: 'complete' } });
    assert.equal(s.all().some(n => n.props?.testID === 'ios-message-setup-banks'), false);
    if (proven) { await s.press('iosMessageContinue'); assert.equal(s.onboarded, true); }
    else { assert.equal(s.button('iosMessageContinue'), undefined); assert.equal(s.onboarded, false); }
  }
});


test('older iOS hides Apple Pay options and views saved Apple Pay progress as SMS without rewriting it', async t => {
  // iOS 16 still has Messages setup but no Wallet Transaction automation.
  for (const version of ['16.7', '16.0', '27oops']) {
    const s = await screen(t, { version, applePayCaptureSupported: true, bundled: true,
      params: { fromOnboarding: '0', applePayReturn: '1' },
      nativeStatus: { enabled: true, setupProofVersion: 3, setupProofAt: Date.now() - 1000, applePaySetupProofAt: Date.now() },
      progress: { futureCaptureSource: 'apple-pay', futureShortcutConfirmed: true, futureAutomationConfirmed: true,
        futureStatus: 'complete', parkedSources: { message: { shortcutConfirmed: true, shortcutVersion: 3, automationConfirmed: true } } } });
    assert.equal(s.all().some(n => n.type === 'Button' && n.props.label === 'Set up Apple Pay'), false);
    assert.ok(s.all().some(n => n.props?.testID === 'ios-capture-ready'), 'the saved SMS setup is the displayed source');
    assert.equal(s.saved().futureCaptureSource, 'apple-pay');
    assert.equal(s.saved().futureAutomationConfirmed, true);
    assert.equal(s.saved().futureStatus, 'complete');
    assert.equal(s.saved().parkedSources.message.automationConfirmed, true);
    assert.equal(s.receipts.some(r => r[0] === 'enabled'), false);
  }
});


test('iOS27 saved Apple Pay setup shows only the matching bundled video, without changing source', async t => {
  for (const bundledApplePay of [true, false]) {
    const s = await screen(t, { version: '27.0', applePayCaptureSupported: true, bundledApplePay,
      progress: { futureCaptureSource: 'apple-pay', futureShortcutConfirmed: true, futureAutomationConfirmed: true, futureStatus: 'complete' },
      nativeStatus: { enabled: true, applePaySetupProofAt: Date.now() } });
    const guides = s.all().filter(node => node.type === 'VideoGuide');
    assert.equal(guides.length, bundledApplePay ? 1 : 0);
    if (guides.length) assert.equal(guides[0].props.kind, 'apple-pay');
    assert.equal(s.saved().futureCaptureSource, 'apple-pay');
  }
});

test('one question picks the capture setup: each answer opens exactly one route and saves nothing by itself', async t => {
  const routeStep = s => step(s, 'ios-capture-route');
  const answer = (s, key) => s.all().find(node => node.type === 'RouteOption' && node.props.testID === `ios-capture-route-${key}`);
  // [iOS, Apple Pay automation, bank-app notification automation, first run] -> route per answer.
  // Bank-app notifications are offered from Settings only until proved on a device.
  const cases = [
    ['27.0', true, true, '0', { sms: 'message', notifications: '/ios-notification-setup', unsure: '/ios-apple-pay-setup' }],
    ['27.0', true, true, '1', { sms: 'message', notifications: '/ios-apple-pay-setup', unsure: '/ios-apple-pay-setup' }],
    ['27.0', true, false, '1', { sms: 'message', notifications: '/ios-apple-pay-setup', unsure: '/ios-apple-pay-setup' }],
    ['26.6', true, true, '0', { sms: 'message', notifications: '/ios-apple-pay-setup', unsure: '/ios-apple-pay-setup' }],
    ['17.0', true, false, '1', { sms: 'message', notifications: '/ios-apple-pay-setup', unsure: '/ios-apple-pay-setup' }],
    ['27.0', false, true, '0', { sms: 'message', notifications: '/ios-notification-setup', unsure: 'message' }],
  ];
  for (const [version, applePayCaptureSupported, notificationCaptureSupported, fromOnboarding, routes] of cases) {
    for (const key of ['sms', 'notifications', 'unsure']) {
      const s = await screen(t, { version, applePayCaptureSupported, notificationCaptureSupported, bundled: true,
        params: { fromOnboarding }, progress: { futureStatus: 'in-progress' } });
      const label = `${version}/${applePayCaptureSupported}/${notificationCaptureSupported}/${fromOnboarding}/${key}`;
      assert.ok(routeStep(s), `the question comes first: ${label}`);
      assert.equal(routeStep(s).title, iosEn.routeTitle);
      assert.equal(s.button('iosLocalInstallShortcut'), undefined, `no shortcut before the answer: ${label}`);
      assert.equal(s.all().some(node => node.type === 'StepProgress'), false, 'a question is not step 1 of 3');
      assert.equal(s.all().some(node => node.props?.testID === 'ios-setup-other-sources'), false,
        'the routes are the answers, not a second list underneath');
      assert.deepEqual(s.all().filter(node => node.type === 'RouteOption').map(node => node.props.testID),
        ['ios-capture-route-sms', 'ios-capture-route-notifications', 'ios-capture-route-unsure'],
        'three equal answers, each one tap target that carries its own explanation');
      assert.equal(s.all().filter(node => node.type === 'Button' &&
        [iosEn.routeSms, iosEn.routeApp, iosEn.routeNone].includes(node.props.label)).length, 0,
        'no answer is a separate, pushed button');
      const routesBefore = s.routes.length;
      answer(s, key).props.onPress(); await s.flush();
      if (routes[key] === 'message') {
        assert.equal(routeStep(s), undefined, label);
        assert.ok(s.button('iosLocalInstallShortcut'), `bank texts continue with the shortcut: ${label}`);
        assert.equal(s.routes.length, routesBefore);
      } else {
        assert.equal(s.routes.at(-1)[1].pathname, routes[key], label);
        assert.equal(s.routes.at(-1)[1].params.fromOnboarding, fromOnboarding === '1' ? '1' : undefined);
      }
      assert.equal(s.saved().futureCaptureSource, undefined, 'answering records no capture source');
      assert.equal(s.saved().futureAutomationConfirmed, false);
      assert.equal(s.receipts.some(receipt => receipt[0] === 'enabled'), false, 'and enables nothing');
    }
  }
});

test('the question says honestly what each answer gets on this iPhone, and is skipped when there is nothing to choose', async t => {
  const options = s => s.all().filter(node => node.type === 'RouteOption').map(node => [node.props.title, node.props.body]);
  for (const language of ['en', 'ar']) {
    const words = load(path.join(root, 'src/lib/ios-shortcut-setup-copy.ts')).iosShortcutSetupCopy(language);
    const withBoth = await screen(t, { language, version: '27.0', applePayCaptureSupported: true, notificationCaptureSupported: true,
      bundled: true, params: { fromOnboarding: '0' }, progress: { futureStatus: 'in-progress' } });
    const card = step(withBoth, 'ios-capture-route');
    assert.deepEqual([card.badge, card.badgeLabel, card.title], [words.routeBadge, words.routeBadgeLabel, words.routeTitle]);
    assert.deepEqual(options(withBoth).map(String), [
      [words.routeSms, words.routeSmsBody], [words.routeApp, words.routeAppNotificationBody],
      [words.routeNone, words.routeNoneApplePayBody]].map(String), `each answer carries its own explanation (${language})`);
  }
  // First run holds the bank-app route back and says where it can be added.
  const firstRun = await screen(t, { version: '27.0', applePayCaptureSupported: true, notificationCaptureSupported: true, bundled: true });
  assert.equal(options(firstRun)[1][1], iosEn.routeAppLaterBody);
  // iOS 26 cannot read app notifications; the line names the iOS version, not the phone.
  const older = await screen(t, { version: '26.6', applePayCaptureSupported: true, bundled: true });
  assert.equal(options(older)[1][1], iosEn.routeAppApplePayBody);
  assert.match(iosEn.routeAppApplePayBody, /^This version of iOS/);
  const noApplePay = await screen(t, { version: '27.0', notificationCaptureSupported: true, bundled: true,
    params: { fromOnboarding: '0' }, progress: { futureStatus: 'in-progress' } });
  assert.equal(options(noApplePay)[2][1], iosEn.routeNoneMessageBody, 'no Apple Pay automation: "not sure" still gets bank texts');
  // Apple Pay is taps only, and bank texts are what Wafra recognises: no "every" or "everything".
  for (const line of [iosEn.routeNoneApplePayBody, iosEn.routeAppApplePayBody, iosEn.routeAppLaterBody, iosEn.routeSmsBody, iosEn.catchesBody]) {
    assert.doesNotMatch(line, /\bevery\b|\beverything\b/i, line);
  }
  assert.match(iosEn.routeSmsBody, /recognises/);
  assert.match(iosEn.catchesBody, /recognises.*Review/);
  // Nothing to choose between: iOS 16 has neither automation.
  const only = await screen(t, { version: '16.7', applePayCaptureSupported: true, notificationCaptureSupported: true, bundled: true });
  assert.equal(step(only, 'ios-capture-route'), undefined);
  assert.ok(only.button('iosLocalInstallShortcut'));
  // While the question shows, help offers nothing to reinstall or test.
  await older.press('iosMessageLearnMore');
  const sheet = older.all().find(node => node.type === 'DetailsSheet' || node.props?.actions);
  assert.ok(sheet, 'the help sheet is on screen');
  assert.equal((sheet.props.actions ?? []).length, 0, 'no shortcut actions before a route is chosen');
});

test('the question is for a fresh start only: an older shortcut, another working way, or "use bank texts" skip it', async t => {
  const base = { version: '26.6', applePayCaptureSupported: true, bundled: true };
  // A shortcut already added before (here: an older one this build replaces).
  const added = await screen(t, { ...base, progress: { futureShortcutConfirmed: true, futureStatus: 'in-progress' } });
  assert.equal(step(added, 'ios-capture-route'), undefined, 'bank texts were already chosen once');
  assert.ok(step(added, 'ios-add-shortcut-step'));
  // The same on iOS 27, where an unfinished v3 setup restarts at "add" with one-switch.
  const restarted = await screen(t, { version: '27.0.1', applePayCaptureSupported: true, bundled: true, oneSwitch: true,
    nativeStatus: { enabled: true, setupProofVersion: 3, setupProofAt: Date.now() - 1000 },
    progress: { futureShortcutConfirmed: true, futureShortcutVersion: 3, futureStatus: 'in-progress' } });
  assert.equal(step(restarted, 'ios-capture-route'), undefined);
  assert.equal(step(restarted, 'ios-add-shortcut-step').title, iosEn.oneSwitchAddTitle);
  // Apple Pay already works and is the recorded source: "Use bank texts instead" is the answer.
  const applePay = await screen(t, { ...base, bundledApplePay: true,
    nativeStatus: { enabled: true, applePaySetupProofAt: Date.now() },
    progress: { futureCaptureSource: 'apple-pay', futureShortcutConfirmed: true, futureAutomationConfirmed: true, futureStatus: 'complete' } });
  await applePay.press('iosNotificationChooseSms');
  assert.equal(step(applePay, 'ios-capture-route'), undefined, 'adding a second way is not a fresh start');
  assert.ok(applePay.button('iosLocalInstallShortcut'));
  // Apple Pay works but is parked while the fresh Message setup is on screen.
  const parked = await screen(t, { ...base, bundledApplePay: true, nativeStatus: { enabled: true, applePaySetupProofAt: Date.now() },
    progress: { futureStatus: 'in-progress', parkedSources: { 'apple-pay': { shortcutConfirmed: true, automationConfirmed: true } } } });
  assert.equal(step(parked, 'ios-capture-route'), undefined);
  assert.ok(parked.button('iosLocalInstallShortcut'));
});

const ONE_SWITCH_MARKER = 'wafra/ios-one-switch-capture/v1';
// Apple's public share of the bundled Wafra Capture v4 file.
const ONE_SWITCH_LINK = 'https://www.icloud.com/shortcuts/b8fa313aa34e4f67949018a305c294e5';
const ONE_SWITCH_FILE = 'file:///app/Wafra%20Capture%20v4.shortcut';

for (const language of ['en', 'ar']) test(`${language}: explain the broad filter before sharing, and recover directly from Gallery`, async t => {
  const words = load(path.join(root, 'src/lib/ios-shortcut-setup-copy.ts')).iosShortcutSetupCopy(language);
  const v3 = await screen(t, { language, bundled: true });
  const v4 = await screen(t, { language, version: '27.0.1', bundled: true, oneSwitch: true });
  for (const s of [v3, v4]) {
    assert.match(s.text(), language === 'ar' ? /مسافة.*الشخصية.*الآيفون/ : /space.*personal texts.*this iPhone/);
    assert.ok(s.text().includes(words.returnForCheck));
    assert.deepEqual(s.urls, []);
  }
  await v3.press('iosLocalInstallShortcut');
  await v3.press('iosMessageLearnMore');
  await v3.leaveAndReturn();
  assert.equal(v3.urls.length, 1, 'leaving Wafra from Help cannot trigger an unsolicited test');
  assert.equal(v3.nativeStatus.enabled, false);

  labelled(v4, words.oneSwitchAddAction).onPress(); await v4.flush();
  assert.ok(v4.text().includes(words.gallery));
  await v4.leaveAndReturn();
  await v4.returnWith({ errorDomain: 'NSCocoaErrorDomain', errorCode: '4' });
  await v4.callback('error');
  assert.ok(v4.text().includes(words.gallery));
  assert.ok(words.gallery.includes(words.oneSwitchUseFile));
  labelled(v4, words.oneSwitchUseFile).onPress(); await v4.flush();
  assert.equal(v4.urls.at(-1), ONE_SWITCH_FILE);
  assert.equal(v4.text().includes(words.gallery), false, 'the file route never suggests itself');
  await v4.leaveAndReturn(); await v4.testPassed();
  assert.equal(step(v4, 'ios-one-switch-step').result.title, words.oneSwitchReadyResult);
  assert.equal(v4.button('iosMessageContinue'), undefined, 'the test proves only the Shortcut');
  labelled(v4, words.oneSwitchConfirm).onPress(); await v4.flush();
  assert.match(step(v4, 'ios-capture-ready').result.body, language === 'ar' ? /العمليات.*المراجعة/ : /Transactions.*Review/);
  const progress = v4.saved();
  labelled(v4, words.oneSwitchOpen).onPress(); await v4.flush();
  assert.equal(v4.urls.at(-1), 'shortcuts://open-shortcut?name=Wafra%20Capture%20v4');
  assert.deepEqual(v4.saved(), progress, 'checking a switch cannot overwrite a working setup');
});

test('a new installation cannot take credit for the prior setup’s first alert or a later ordinary text', async t => {
  const at = Date.now() - 1000;
  const s = await screen(t, { bundled: true,
    progress: { ...ready, futureShortcutVersion: 3, futureAttemptStartedAt: at, futureAutomationConfirmedAt: at + 10 },
    nativeStatus: { enabled: true, setupProofVersion: 3, setupProofAt: at + 5, firstCapturedAt: at - 100, lastReceivedAt: at + 20 } });
  assert.equal(step(s, 'ios-capture-ready').result.body, iosEn.waitingAutomation);
  assert.equal(s.announcements.includes(s.copy.t('iosLocalFirstAlertCaptured')), false);
  assert.ok(s.text().includes(iosEn.messageReceived), 'acknowledge a new message without calling it a bank alert');
  assert.equal(s.text().includes(iosEn.doneVerifiedBody), false);
  s.nativeStatus.lastNotificationReceivedAt = s.nativeStatus.lastReceivedAt;
  await s.foreground();
  assert.equal(s.text().includes(iosEn.messageReceived), false, 'a notification cannot stand in for a new SMS');
  labelled(s, iosEn.checkAutomation).onPress(); await s.flush();
  assert.deepEqual(s.urls, ['shortcuts://'], 'reviewing an existing automation never starts a new one');
  assert.ok(s.button('iosMessageContinue'));
});

test('inactive access keeps the SMS setup intact and never presents old proof as live capture', async t => {
  for (const fromOnboarding of ['1', '0']) {
    const s = await screen(t, { params: { fromOnboarding }, bundled: true,
      progress: { ...ready, futureShortcutVersion: 3 },
      nativeStatus: { enabled: true, entitled: false, setupProofVersion: 3, firstCapturedAt: Date.now() - 100 } });
    assert.ok(s.text().includes(iosEn.accessTitle));
    assert.equal(step(s, 'ios-capture-ready'), undefined);
    assert.equal(s.button('iosMessageContinue') ?? s.button('iosMessageDone'), undefined);
    assert.equal(s.saved().futureStatus, 'complete');
    if (fromOnboarding === '1') {
      assert.ok(s.button('iosMessageContinueManual'));
      assert.equal(labelled(s, iosEn.accessOpen), undefined, 'no paywall behind the onboarding overlay');
    } else {
      labelled(s, iosEn.accessOpen).onPress(); await s.flush();
      assert.deepEqual(s.routes.at(-1), ['push', '/pro']);
    }
    s.nativeStatus.entitled = true;
    labelled(s, iosEn.accessRetry).onPress(); await s.flush();
    assert.ok(step(s, 'ios-capture-ready'));
    assert.deepEqual(s.urls, [], 'regaining access does not require another install or test');
  }
});

test('access lost during enable offers an access check instead of reinstalling the Shortcut', async t => {
  const s = await screen(t, { bundled: true,
    progress: { futureShortcutConfirmed: true, futureShortcutVersion: 3, futureStatus: 'in-progress' } });
  s.controls.beforeEnable = async () => {
    s.nativeStatus.entitled = false;
    throw Error('inactive');
  };
  await s.press('iosMessageRunPermissionCheck');
  assert.ok(s.text().includes(iosEn.accessTitle));
  assert.equal(labelled(s, iosEn.repair), undefined);
  assert.deepEqual(s.urls, []);
  s.controls.beforeEnable = undefined;
  s.nativeStatus.entitled = true;
  await s.foreground();
  assert.ok(s.button('iosMessageRunPermissionCheck'));
  assert.equal(s.saved().futureShortcutConfirmed, true);
});

test('reinstalling from the switch walkthrough drops the old connection until a fresh test passes', async t => {
  const s = await screen(t, { version: '27.0.1', bundled: true, oneSwitch: true,
    values: new Map([[ONE_SWITCH_MARKER, '1']]), progress: { ...ready, futureShortcutVersion: 3 },
    nativeStatus: { enabled: true, setupProofVersion: 3, setupProofAt: Date.now() - 1000 } });
  await s.help('iosMessageReviewAutomation');
  assert.ok(step(s, 'ios-one-switch-step'));
  await s.help('iosMessageAddAgain');
  assert.equal(step(s, 'ios-one-switch-step'), undefined);
  assert.ok(step(s, 'ios-confirm-shortcut-step'));
  await s.leaveAndReturn();
  assert.equal(s.text().includes(iosEn.oneSwitchReadyResult), false);
  await s.testPassed();
  assert.equal(step(s, 'ios-one-switch-step').result.title, iosEn.oneSwitchReadyResult);
  assert.equal(s.button('iosMessageContinue'), undefined, 'the new switch still needs confirmation');
  s.controls.available = false;
  labelled(s, iosEn.oneSwitchOpen).onPress(); await s.flush();
  assert.equal(s.text().includes(iosEn.oneSwitchReadyResult), false, 'an unavailable Shortcuts app cannot show a green connection');
  assert.ok(s.button('iosInstallShortcuts'));
});

for (const language of ['en', 'ar']) test(`${language}: iOS 27 one-switch setup adds Wafra Capture v4, tests it by name and asks only for the Automation switch`, async t => {
  const words = load(path.join(root, 'src/lib/ios-shortcut-setup-copy.ts')).iosShortcutSetupCopy(language);
  const s = await screen(t, { language, version: '27.0.1', bundled: true, oneSwitch: true, applePayCaptureSupported: true, linkFirst: true });
  // Shipping binaries always report Apple Pay automation, so the question is the first screen.
  assert.equal(step(s, 'ios-capture-route').title, words.routeTitle);
  assert.equal(step(s, 'ios-add-shortcut-step'), undefined);
  s.all().find(node => node.props?.testID === 'ios-capture-route-sms').props.onPress(); await s.flush();
  const add = step(s, 'ios-add-shortcut-step');
  assert.deepEqual([add.title, add.body], [words.oneSwitchAddTitle, words.oneSwitchAddBody]);
  assert.equal(add.chips, undefined);
  assert.ok(s.all().some(n => n.props?.testID === 'ios-one-switch-add-steps'));
  for (const line of [...words.oneSwitchAddSteps, words.oneSwitchAddNote]) {
    assert.ok(s.text().includes(line), `the one visit to Shortcuts is spelled out, switch included: ${line}`);
  }
  assert.equal(s.all().some(n => n.type === 'StepProgress'), false, 'one visit and one switch has no three-step counter');
  assert.equal(s.button('iosLocalInstallShortcut'), undefined, 'Wafra\'s button is not named like Apple\'s "Add Shortcut" in step 2');
  labelled(s, words.oneSwitchAddAction).onPress(); await s.flush();
  assert.deepEqual(s.urls, [ONE_SWITCH_LINK], 'Apple\'s share of the Shortcut opens straight on "Add Shortcut": no share sheet');
  assert.equal(s.values.get(ONE_SWITCH_MARKER), '1', 'this iPhone remembers which Shortcut it was set up with');
  // Back from Shortcuts: the test runs by the v4 name, without another tap.
  await s.leaveAndReturn();
  const check = new URL(s.urls[1]);
  assert.equal(check.pathname, '/run-shortcut');
  assert.equal(check.searchParams.get('name'), 'Wafra Capture v4');
  s.nativeStatus.setupProofVersion = 3; s.nativeStatus.setupProofAt = Date.now() + 1;
  await s.callback('success');
  await s.foreground();
  const one = step(s, 'ios-one-switch-step');
  assert.ok(one, s.text());
  assert.equal(one.title, words.oneSwitchTitle);
  assert.equal(one.body, words.oneSwitchBody.replace('{shortcut}', 'Wafra Capture v4'));
  assert.equal(one.chips, undefined, 'one sentence says where the switch is; no chips that look tappable');
  assert.equal(step(s, 'ios-automation-guide-step'), undefined, 'no five-screen walkthrough on iOS 27');
  assert.equal(s.all().some(n => n.type === 'VideoGuide'), false, 'the iOS 26 recording is not shown for another flow');
  assert.equal(s.button('iosMessageContinue'), undefined, 'a passed test does not claim the automation is on');
  assert.equal(labelled(s, words.oneSwitchConfirm).variant, undefined, 'the add step already said to turn it on, so this asks');
  assert.equal(labelled(s, words.oneSwitchOpen).variant, 'secondary');
  labelled(s, words.oneSwitchOpen).onPress(); await s.flush();
  assert.equal(s.urls.at(-1), 'shortcuts://open-shortcut?name=Wafra%20Capture%20v4', 'straight to the Shortcut that holds the switch');
  assert.equal(s.urls.includes('shortcuts://create-automation'), false, 'no personal automation is built by hand');
  assert.ok(step(s, 'ios-one-switch-step'), 'still one screen after opening Shortcuts');
  labelled(s, words.oneSwitchConfirm).onPress(); await s.flush();
  assert.equal(s.saved().futureAutomationConfirmed, true);
  assert.equal(s.saved().futureShortcutVersion, 3);
  const ready = step(s, 'ios-capture-ready');
  assert.deepEqual([ready.result.title, ready.result.body], [words.oneSwitchReadyResult, words.oneSwitchReadyBody],
    'no "Test passed" for a test the owner never saw as a step');
  assert.ok(s.text().includes(words.bannerNote), 'Apple\'s per-message banner is named before it surprises');
  assert.ok(s.text().includes(words.catchesBody), 'and what gets caught is said in plain words');
  assert.ok(s.button('iosMessageContinue'));
});

test('iOS 27 one-switch: a marker that cannot be saved stops the install instead of leaving an iPhone between two Shortcuts', async t => {
  const failing = { beforeStorage: (kind, key) => {
    if (kind === 'set' && key === ONE_SWITCH_MARKER) throw new Error('disk full');
  } };
  const s = await screen(t, { version: '27.0.1', bundled: true, oneSwitch: true, controls: failing, linkFirst: true });
  labelled(s, iosEn.oneSwitchAddAction).onPress(); await s.flush();
  assert.deepEqual(s.urls, [], 'nothing is shared when this iPhone could not remember which Shortcut it has');
  assert.equal(s.values.has(ONE_SWITCH_MARKER), false);
  assert.ok(step(s, 'ios-add-shortcut-step'), 'still on the add step');
  assert.ok(s.text().includes(iosEn.oneSwitchInstallFailed), s.text());
  assert.equal(s.text().includes(s.copy.t('iosLocalShortcutInstallFailed')), false,
    'the older message names an "Add Shortcut" button this card does not have');
  // Storage recovers: the same button now works.
  s.controls.beforeStorage = undefined;
  labelled(s, iosEn.oneSwitchAddAction).onPress(); await s.flush();
  assert.deepEqual(s.urls, [ONE_SWITCH_LINK]);
  assert.equal(s.values.get(ONE_SWITCH_MARKER), '1');
});

test('iOS 27 one-switch: the bundled file is the fallback when Apple\'s link cannot open, and the owner\'s "Add it another way"', async t => {
  const steps = s => s.text();
  // The link cannot be opened: the same Shortcut goes through the share sheet, and the steps say so.
  const blocked = await screen(t, { version: '27.0.1', bundled: true, oneSwitch: true, linkFirst: true,
    controls: { beforeOpen: (url) => { if (url === ONE_SWITCH_LINK) throw new Error('cannot open'); } } });
  assert.ok(steps(blocked).includes(iosEn.oneSwitchAddSteps[0]));
  assert.equal(steps(blocked).includes(iosEn.oneSwitchAddFileSteps[0]), false, 'no "pick Shortcuts" step while the link is the route');
  labelled(blocked, iosEn.oneSwitchAddAction).onPress(); await blocked.flush();
  assert.deepEqual(blocked.urls, [ONE_SWITCH_LINK, ONE_SWITCH_FILE], 'the link was tried once, then the file was shared');
  assert.equal(blocked.values.get(ONE_SWITCH_MARKER), '1');
  assert.equal(blocked.text().includes(blocked.copy.t('iosLocalShortcutInstallFailed')), false, 'falling back is not a failure');
  // A later install on this screen does not try the link again.
  await blocked.help('iosMessageAddAgain');
  assert.deepEqual(blocked.urls.slice(2), [ONE_SWITCH_FILE]);

  // The owner asks for the file: no link is opened, and the share-sheet step is listed.
  const chosen = await screen(t, { version: '27.0.1', bundled: true, oneSwitch: true, linkFirst: true });
  const useFile = chosen.all().find(node => node.props?.testID === 'ios-one-switch-use-file');
  assert.equal(useFile.props.variant, 'quiet');
  assert.equal(useFile.props.label, iosEn.oneSwitchUseFile);
  useFile.props.onPress(); await chosen.flush();
  assert.deepEqual(chosen.urls, [ONE_SWITCH_FILE]);
  assert.equal(chosen.values.get(ONE_SWITCH_MARKER), '1');
  // Back on the add step (e.g. the share sheet was cancelled), the steps match the file route.
  await chosen.help('iosMessageAddAgain');
  assert.deepEqual(chosen.urls, [ONE_SWITCH_FILE, ONE_SWITCH_FILE]);
  // Left and came back: the test runs by the v4 name either way.
  await chosen.leaveAndReturn();
  assert.equal(new URL(chosen.urls.at(-1)).searchParams.get('name'), 'Wafra Capture v4');
});

test('iOS 27 one-switch as shipped: Apple\'s link opens first, and the bundled file is one tap away', async t => {
  // The hand-over was seen on an iPhone 15 on iOS 27.0.1: the link lands on Shortcuts' own "Add Shortcut" sheet.
  const s = await screen(t, { version: '27.0.1', bundled: true, oneSwitch: true });
  const add = step(s, 'ios-add-shortcut-step');
  assert.equal(add.title, iosEn.oneSwitchAddTitle);
  for (const [index, line] of iosEn.oneSwitchAddSteps.entries()) assert.ok(s.text().includes(`${index + 1} ${line}`) || s.text().includes(line), line);
  assert.equal(s.text().includes('Pick Shortcuts'), false, 'no share sheet, so nothing to pick');
  assert.ok(labelled(s, iosEn.oneSwitchAddAction), 'the button opens Shortcuts');
  assert.equal(labelled(s, iosEn.oneSwitchAddFileAction), undefined);
  assert.ok(s.all().some(node => node.props?.testID === 'ios-one-switch-use-file'), '"Add it another way" is offered');
  labelled(s, iosEn.oneSwitchAddAction).onPress(); await s.flush();
  assert.deepEqual(s.urls, [ONE_SWITCH_LINK]);
  assert.equal(s.values.get(ONE_SWITCH_MARKER), '1');
});

test('iOS 27 one-switch with the link switched off: the bundled file through the share sheet, with its four steps and no second route', async t => {
  const s = await screen(t, { version: '27.0.1', bundled: true, oneSwitch: true, linkFirst: false });
  const add = step(s, 'ios-add-shortcut-step');
  assert.equal(add.title, iosEn.oneSwitchAddTitle);
  for (const line of iosEn.oneSwitchAddFileSteps) assert.ok(s.text().includes(line), line);
  assert.equal(s.text().includes(`3 ${iosEn.oneSwitchAddSteps[2]}`), false);
  assert.ok(labelled(s, iosEn.oneSwitchAddFileAction), 'the button hands the file over');
  assert.equal(labelled(s, iosEn.oneSwitchAddAction), undefined);
  assert.equal(s.all().some(node => node.props?.testID === 'ios-one-switch-use-file'), false, 'no second route to offer');
  labelled(s, iosEn.oneSwitchAddFileAction).onPress(); await s.flush();
  assert.deepEqual(s.urls, [ONE_SWITCH_FILE]);
  assert.equal(s.urls.includes(ONE_SWITCH_LINK), false);
  assert.equal(s.values.get(ONE_SWITCH_MARKER), '1');
  // No card on this route offers "Add it another way": there is no other way to offer.
  const noSecondRoute = (where) => {
    assert.equal(s.all().some(node => node.props?.testID === 'ios-one-switch-use-file'), false, where);
    assert.equal(labelled(s, iosEn.oneSwitchUseFile), undefined, where);
  };
  noSecondRoute('back from Shortcuts?');
  await s.leaveAndReturn();
  assert.equal(new URL(s.urls.at(-1)).searchParams.get('name'), 'Wafra Capture v4');
  // The test found no such Shortcut.
  await s.returnWith({ errorDomain: 'NSCocoaErrorDomain', errorCode: '4' });
  await s.callback('error');
  assert.equal(step(s, 'ios-shortcut-check-step').result.title, iosEn.oneSwitchNotFound.replace('{shortcut}', 'Wafra Capture v4'));
  noSecondRoute('not added yet');
  assert.equal(s.saved().futureShortcutConfirmed, false, 'the automatic test left no claim behind');
  // Added again, and this time the test fails for another reason.
  labelled(s, iosEn.oneSwitchAddAgain).onPress(); await s.flush();
  await s.leaveAndReturn();
  await s.returnWith({ errorDomain: undefined, errorCode: undefined });
  await s.callback('error');
  noSecondRoute('a failed test');
  assert.equal(s.saved().futureShortcutConfirmed, false, 'a failed test proves nothing');
  // Run again from the card, and it passes: marked added, and the one question left is the switch.
  labelled(s, iosEn.retry).onPress(); await s.flush();
  await s.testPassed();
  assert.equal(s.saved().futureShortcutConfirmed, true);
  assert.ok(s.all().some(node => node.props?.testID === 'ios-one-switch-step'), '"Is Automation on?"');
});

test('iOS 26: the floating guide blocks other taps while it starts, leaves the screen on return and on a failed open, and gives way once iOS declines it', async t => {
  const setup = () => screen(t, { version: '26.6', bundled: true, progress: { futureShortcutConfirmed: true, futureShortcutVersion: 3 },
    nativeStatus: { enabled: true, setupProofVersion: 3, setupProofAt: Date.now() - 1000 } });
  const guideOf = s => s.all().find(node => node.type === 'VideoGuide' && node.props.kind === 'capture');
  const open = s => labelled(s, 'Open Shortcuts');

  // While the video is being started, Shortcuts is about to open: nothing else can be tapped.
  const starting = await setup();
  const started = deferred(); let stops = 0;
  guideOf(starting).props.handle.current = { start: () => started.promise, stop: () => { stops++; } };
  assert.equal(open(starting).disabled, false);
  open(starting).onPress(); await starting.flush();
  assert.equal(open(starting).disabled, true);
  assert.equal(guideOf(starting).props.disabled, true);
  assert.equal(starting.all().filter(node => node.type === 'Button' && node.props.disabled === false).length, 0,
    'no button on the screen is live during the wait');
  started.resolve(true); await starting.flush();
  assert.deepEqual(starting.urls, ['shortcuts://create-automation']);
  assert.ok(starting.all().some(node => node.type === 'Button' && node.props.disabled === false), 'and they come back');
  // Back in Wafra the video has done its job.
  const before = stops;
  await starting.leaveAndReturn();
  assert.ok(stops > before, 'returning takes the floating video off the screen');

  // Shortcuts could not be opened: there is nothing left to float over.
  const failed = await setup(); let failedStops = 0;
  guideOf(failed).props.handle.current = { start: async () => true, stop: () => { failedStops++; } };
  failed.controls.beforeOpen = async () => { throw new Error('Shortcuts cannot be opened'); };
  open(failed).onPress(); await failed.flush();
  assert.ok(failedStops > 0, 'a failed open stops the video');

  // iOS did not float it: the caption's promise goes and the ordinary watch card takes over.
  const declined = await setup();
  assert.equal(guideOf(declined).props.floats, true);
  guideOf(declined).props.handle.current = { start: async () => false, stop() {} };
  open(declined).onPress(); await declined.flush();
  assert.deepEqual(declined.urls, ['shortcuts://create-automation'], 'Shortcuts still opens');
  if (!guideOf(declined)) { labelled(declined, iosEn.previous).onPress(); await declined.flush(); }
  assert.equal(guideOf(declined).props.floats, false);
});

test('iOS 27 one-switch with the link: back without having added it, the card says so and the file route is one tap away', async t => {
  const s = await screen(t, { version: '27.0.1', bundled: true, oneSwitch: true, linkFirst: true });
  labelled(s, iosEn.oneSwitchAddAction).onPress(); await s.flush();
  assert.deepEqual(s.urls, [ONE_SWITCH_LINK]);
  // The link opened a page, not the Add sheet (no connection, or cancelled). Back in Wafra the test runs and finds nothing.
  await s.leaveAndReturn();
  await s.returnWith({ errorDomain: 'NSCocoaErrorDomain', errorCode: '4' });
  await s.callback('error');
  const card = step(s, 'ios-shortcut-check-step');
  assert.equal(card.result.title, iosEn.oneSwitchNotFound.replace('{shortcut}', 'Wafra Capture v4'));
  assert.equal(card.result.body, iosEn.oneSwitchNotFoundBody);
  assert.equal(s.text().includes('remove the Message automation that used it'), false,
    'not the "delete the extra copy" advice: nothing was added');
  const actions = s.all().filter(node => node.type === 'Button' &&
    [iosEn.oneSwitchAddAgain, iosEn.retry, iosEn.oneSwitchUseFile, iosEn.openShortcuts].includes(node.props.label));
  assert.deepEqual(actions.map(node => [node.props.label, node.props.variant]).map(String),
    [[iosEn.oneSwitchAddAgain, undefined], [iosEn.retry, 'secondary'], [iosEn.oneSwitchUseFile, 'quiet']].map(String),
    'adding it is the first action');
  labelled(s, iosEn.oneSwitchUseFile).onPress(); await s.flush();
  assert.equal(s.urls.at(-1), ONE_SWITCH_FILE, 'the same Shortcut, through the share sheet');
  // On the file route the steps list the share sheet and the second route is no longer offered.
  assert.equal(s.all().some(node => node.type === 'Button' && node.props.label === iosEn.oneSwitchUseFile), false);

  // The same way out sits on "Back from Shortcuts?" when the automatic test did not run.
  const waiting = await screen(t, { version: '27.0.1', bundled: true, oneSwitch: true, linkFirst: true });
  labelled(waiting, iosEn.oneSwitchAddAction).onPress(); await waiting.flush();
  assert.ok(step(waiting, 'ios-confirm-shortcut-step'));
  labelled(waiting, iosEn.oneSwitchUseFile).onPress(); await waiting.flush();
  assert.deepEqual(waiting.urls, [ONE_SWITCH_LINK, ONE_SWITCH_FILE]);
});

test('iOS 27 one-switch: adding the Shortcut again asks about the Automation switch again', async t => {
  // A newly added copy arrives with its automation off, and deleting the older
  // copy removes the one that was on. A passing test alone must not read "You're set".
  const values = new Map([[ONE_SWITCH_MARKER, '1']]);
  const s = await screen(t, { version: '27.0.1', bundled: true, oneSwitch: true, values,
    nativeStatus: { enabled: true, setupProofVersion: 3, setupProofAt: Date.now() - 5000 },
    progress: { futureShortcutConfirmed: true, futureShortcutVersion: 3, futureAutomationConfirmed: true, futureStatus: 'complete' } });
  assert.ok(step(s, 'ios-capture-ready'));
  await s.help('iosMessageAddAgain');
  assert.equal(s.saved().futureAutomationRelink, true);
  assert.equal(s.saved().futureAutomationConfirmed, true, 'Home keeps reporting until the owner answers');
  await s.leaveAndReturn();
  s.nativeStatus.setupProofAt = Date.now() + 1;
  await s.callback('success');
  await s.foreground();
  assert.equal(step(s, 'ios-capture-ready'), undefined, s.text());
  assert.equal(step(s, 'ios-one-switch-step').title, iosEn.oneSwitchRelinkTitle);
  assert.equal(s.button('iosMessageContinue'), undefined);
  labelled(s, iosEn.oneSwitchConfirm).onPress(); await s.flush();
  assert.equal(s.saved().futureAutomationRelink, undefined);
  assert.ok(step(s, 'ios-capture-ready'));
});

test('iOS 27 keeps a confirmed older automation on its Shortcut, restarts an unfinished one on one-switch, and iOS 26 never sees it', async t => {
  const proof = { enabled: true, setupProofVersion: 3, setupProofAt: Date.now() - 1000 };
  // Set up with Capture v3 before this build and its automation confirmed:
  // that personal automation survives the iOS 27 upgrade, so v3 stays.
  const upgraded = await screen(t, { version: '27.0.1', bundled: true, oneSwitch: true, nativeStatus: proof,
    progress: { futureShortcutConfirmed: true, futureShortcutVersion: 3, futureAutomationConfirmed: true, futureStatus: 'complete' } });
  assert.ok(step(upgraded, 'ios-capture-ready'));
  assert.equal(step(upgraded, 'ios-one-switch-step'), undefined);
  await upgraded.help('iosMessageRunPermissionCheck');
  assert.equal(new URL(upgraded.urls.at(-1)).searchParams.get('name'), 'Wafra Capture v3');
  assert.equal(upgraded.values.has(ONE_SWITCH_MARKER), false);

  // Capture v3 added and tested, but its automation never built: the proof
  // only shows a Shortcut ran. Setup restarts at "add" with one-switch rather
  // than testing a Shortcut this iPhone does not have, or sending the owner
  // to an Automation tab iOS 27 no longer has.
  const unfinished = await screen(t, { version: '27.0.1', bundled: true, oneSwitch: true, linkFirst: true, nativeStatus: proof,
    progress: { futureShortcutConfirmed: true, futureShortcutVersion: 3, futureStatus: 'in-progress' } });
  assert.equal(step(unfinished, 'ios-add-shortcut-step').title, iosEn.oneSwitchAddTitle);
  assert.equal(step(unfinished, 'ios-automation-guide-step'), undefined);
  assert.equal(step(unfinished, 'ios-one-switch-step'), undefined, 'not offered before the Shortcut is added');
  assert.equal(unfinished.urls.some(url => url.includes('run-shortcut')), false, 'no test of a missing Shortcut');
  await unfinished.press('iosMessageLearnMore');
  assert.equal(unfinished.all().some(node => (node.props?.actions ?? []).some(action => action.label === unfinished.copy.t('iosMessageRunPermissionCheck'))),
    false, 'help does not offer a test of a Shortcut that is not there yet');
  labelled(unfinished, iosEn.oneSwitchAddAction).onPress(); await unfinished.flush();
  assert.deepEqual(unfinished.urls, [ONE_SWITCH_LINK]);
  await unfinished.leaveAndReturn();
  assert.equal(new URL(unfinished.urls.at(-1)).searchParams.get('name'), 'Wafra Capture v4');

  // Set up with v4: a later visit stays on v4 although the recorded proof is the same.
  const values = new Map([[ONE_SWITCH_MARKER, '1']]);
  const returning = await screen(t, { version: '27.0.1', bundled: true, oneSwitch: true, nativeStatus: proof, values,
    progress: { futureShortcutConfirmed: true, futureShortcutVersion: 3, futureStatus: 'in-progress' } });
  assert.ok(step(returning, 'ios-one-switch-step'));
  assert.equal(step(returning, 'ios-automation-guide-step'), undefined);
  await returning.help('iosMessageRunPermissionCheck');
  assert.equal(new URL(returning.urls.at(-1)).searchParams.get('name'), 'Wafra Capture v4');

  // iOS 26 imports a Shortcut without its automation, so it is never offered there.
  const older = await screen(t, { version: '26.6', bundled: true, oneSwitch: true });
  assert.equal(step(older, 'ios-add-shortcut-step').body, iosEn.bundled);
  await older.press('iosLocalInstallShortcut');
  assert.deepEqual(older.urls, ['file:///app/Wafra%20Capture%20v3.shortcut']);
  assert.equal(older.values.has(ONE_SWITCH_MARKER), false);

  // A binary without the bundled v4 file behaves as before on iOS 27.
  const oldBinary = await screen(t, { version: '27.0.1', bundled: true });
  await oldBinary.press('iosLocalInstallShortcut');
  assert.deepEqual(oldBinary.urls, ['file:///app/Wafra%20Capture%20v3.shortcut']);
});


for (const language of ['en', 'ar']) test(`${language}: hidden History recovery failure never labels verified Capture v3 as unsaved`, async t => {
  const at = Date.now() - 1000;
  const s = await screen(t, { language, bundled: true, handoff: Date.now() - 1000,
    progress: { ...ready, historyStatus: 'not-started', futureShortcutVersion: 3, futureAutomationConfirmedAt: at },
    nativeStatus: { enabled: true, setupProofVersion: 3, setupProofAt: at },
    controls: { beforeHistoryStatus: async () => { throw Error('file_protection_guard'); } } });
  assert.ok(s.historyChecks > 0, 'hidden History still attempts native crash recovery');
  assert.ok(s.button('iosMessageContinue'), 'verified future capture remains usable');
  assert.equal(s.text().includes(s.copy.t('historySetupStateFailed')), false);
  assert.equal(s.text().includes(s.copy.t('iosHistoryRefreshFailed')), false, 'irrelevant History errors stay in their own domain');
  assert.equal(s.saved().futureStatus, 'complete');
  const checks = s.historyChecks;
  s.controls.beforeHistoryStatus = undefined;
  await s.foreground();
  assert.ok(s.historyChecks > checks, 'a hidden failed recovery is retried on the next foreground');
  assert.equal(s.text().includes(s.copy.t('historySetupStateFailed')), false);
  assert.deepEqual(s.discards, []);
});

test('visible History errors name its refresh and clear after a successful foreground refresh', async t => {
  const s = await screen(t, { params: { section: 'history' }, handoff: Date.now() - 1000,
    controls: { beforeHistoryStatus: async () => { throw Error('file_protection_guard'); } } });
  assert.ok(s.text().includes(s.copy.t('iosHistoryRefreshFailed')));
  assert.equal(s.text().includes(s.copy.t('historySetupStateFailed')), false);
  assert.equal(s.text().includes('file_protection_guard'), false);
  s.controls.beforeHistoryStatus = undefined;
  await s.foreground();
  assert.equal(s.text().includes(s.copy.t('iosHistoryRefreshFailed')), false);
  assert.deepEqual(s.discards, []);
  assert.equal(s.chunksRead, 0);
});

test('a saved Capture-progress read failure remains actionable and clears only when its read succeeds', async t => {
  const at = Date.now() - 1000;
  const s = await screen(t, { bundled: true,
    progress: { ...ready, historyStatus: 'not-started', futureShortcutVersion: 3, futureAutomationConfirmedAt: at },
    nativeStatus: { enabled: true, setupProofVersion: 3, setupProofAt: at } });
  s.controls.beforeStorage = async (operation, key) => { if (operation === 'get' && key === PROGRESS) throw Error('read unavailable'); };
  await s.returnWith({ notificationReturn: 'retry-read' });
  assert.ok(s.text().includes(s.copy.t('iosSetupProgressReadFailed')));
  assert.ok(s.button('iosMessageRetrySetup'));
  assert.equal(s.onboarded, false);
  s.controls.beforeStorage = undefined;
  await s.foreground();
  assert.equal(s.text().includes(s.copy.t('iosSetupProgressReadFailed')), false);
  assert.ok(s.button('iosMessageContinue'));
  assert.equal(s.onboarded, false);
});

test('successful refreshes do not erase a real onboarding progress-write failure', async t => {
  const at = Date.now() - 1000;
  const s = await screen(t, { bundled: true,
    progress: { ...ready, futureShortcutVersion: 3, futureAutomationConfirmedAt: at },
    nativeStatus: { enabled: true, setupProofVersion: 3, setupProofAt: at } });
  s.controls.beforeStorage = async (operation, key) => { if (operation === 'set' && key === PROGRESS) throw Error('write unavailable'); };
  await s.press('iosMessageContinue');
  assert.ok(s.text().includes(s.copy.t('iosMessageFinishFailed')));
  s.controls.beforeStorage = undefined;
  await s.returnWith({ notificationReturn: 'successful-read-after-failed-write' });
  assert.ok(s.text().includes(s.copy.t('iosMessageFinishFailed')), 'reading progress cannot prove a failed write committed');
  assert.equal(s.onboarded, false);
});
}

test('beside Apple Pay setup, the hand-built automation recording is not shown to an iPhone that can use the one-switch Shortcut', async t => {
  const base = { applePayCaptureSupported: true, bundledApplePay: true, nativeStatus: { enabled: true, setupProofVersion: 3, firstCapturedAt: Date.now() },
    progress: { futureCaptureSource: 'apple-pay', historyStatus: 'complete' } };
  const guides = s => s.all().filter(node => node.type === 'VideoGuide' && node.props.kind === 'apple-pay').length;
  assert.equal(guides(await screen(t, { ...base, version: '27.0', applePayOneSwitch: true })), 0, 'iOS 27 with the one-switch Shortcut');
  assert.equal(guides(await screen(t, { ...base, version: '27.0' })), 1, 'an older binary without it keeps the recording');
  assert.equal(guides(await screen(t, { ...base, version: '26.1', applePayOneSwitch: true })), 1, 'iOS 26 still builds the automation by hand');
});
