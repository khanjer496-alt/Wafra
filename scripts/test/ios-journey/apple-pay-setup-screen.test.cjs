const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('../repair/load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');
const walk = n => !n || typeof n !== 'object' ? [] : Array.isArray(n) ? n.flatMap(walk) : [n, ...walk(n.props?.children)];
const health = load(path.join(root, 'src/lib/ios-capture-health.ts'));
const helper = load(path.join(root, 'src/lib/ios-apple-pay-setup.ts'), { './ios-capture-health': health }, { URL });
const progressApi = load(path.join(root, 'src/lib/ios-message-onboarding.ts'), {
  '@react-native-async-storage/async-storage': {}, './ios-setup-journey': { futureSetupConfigured: () => false },
  './ios-history-setup': { isIosHistoryShortcutInstalled: async () => false },
});
const availability = load(path.join(root, 'src/lib/ios-setup-availability.ts'));
// What the native module hands out, and what the app opens, for each Shortcut.
const V1_FILE = 'file:///app/WafraLiveCaptureResources.bundle/Wafra%20Apple%20Pay%20v1.shortcut';
const V2_FILE = 'file:///app/WafraLiveCaptureResources.bundle/Wafra%20Apple%20Pay%20v2.shortcut';
const V2_LINK = 'https://www.icloud.com/shortcuts/136ea074b8ae41b58bae87d65a124fbf';
const V2_MARKER = 'wafra/ios-apple-pay-one-switch/v1';
const checkedName = url => new URL(url).searchParams.get('name');

// `oneSwitch`: the binary has the iOS 27 function that hands out Wafra Apple
// Pay v2 (`oneSwitchFile` is what it returns). `marker`: this iPhone already
// started the one-switch install; `storageLocked`: but it cannot be read.
// `linkFirst: false` is a build with Apple's link switched off.
async function screen({ version = '27.0', nativePresent = true, capability = true, enabled = false, entitled = true, proof = null, received = null, bundled = true, installed = false, saved = null, fromOnboarding = '1', onboarded = false, cards, links, accounts = [],
  oneSwitch = false, oneSwitchFile = V2_FILE, marker = false, storageLocked = false, linkFirst = true, shortcutResult = 'success' } = {}) {
  const slots = [], effects = [], events = [], urls = [], shares = [], routes = [], listeners = [], timeline = [];
  let cursor = 0, generation = 1, holdNext, holdShare = null, failShare = false, clock = 0;
  // The marker store. Everything it is asked is counted: older setups must never ask it.
  const stored = new Map(marker ? [[V2_MARKER, '1']] : []);
  let storageReads = 0, failSave = false, failRead = storageLocked, refuseOpen = () => false, holdOpen = null;
  const storage = {
    async getItem(key) { storageReads++; if (failRead) throw new Error('storage locked'); return stored.get(key) ?? null; },
    async setItem(key, value) { if (failSave) throw new Error('storage full'); stored.set(key, value); timeline.push(`save:${key}`); },
    async removeItem(key) { stored.delete(key); },
  };
  // The screen's own clock, so a test can let time pass between two steps.
  const Clock = class extends Date { static now() { return Date.now() + clock; } };
  const generationFn = () => generation;
  let status = { enabled, entitled, pending: 0, dropped: 0, corrupt: false, applePayPending: 0,
    setupProofVersion: 3, firstCapturedAt: Date.now(), applePaySetupProofAt: proof,
    firstApplePayReceivedAt: received, lastApplePayReceivedAt: received };
  let progress = saved ?? { version: 1, activeSection: 'future', futureCaptureSource: 'apple-pay', futureShortcutConfirmed: installed,
    futureAutomationConfirmed: false, futureStatus: 'in-progress', historyShortcutConfirmed: false, historyStatus: 'not-started', returnToOnboarding: true };
  const slot = create => slots[cursor++] ?? (slots[cursor - 1] = create());
  const react = {
    useRef: value => slot(() => ({ current: value })),
    useState(value) { const s = slot(() => ({ value })); return [s.value, x => { s.value = typeof x === 'function' ? x(s.value) : x; }]; },
    useCallback(fn, deps) { const s = slot(() => ({})); if (!s.deps || deps.some((v, i) => v !== s.deps[i])) { s.deps = deps; s.fn = fn; } return s.fn; },
    useEffect(fn, deps) { const s = slot(() => ({})); if (!s.deps || deps.some((v, i) => v !== s.deps[i])) { s.deps = deps; effects.push(() => { s.cleanup?.(); s.cleanup = fn(); }); } },
  };
  const jsx = (type, props) => typeof type === 'function' ? type(props ?? {}) : ({ type, props: props ?? {} });
  const native = { applePayCaptureSupported: capability,
    ...(bundled ? { getApplePayShortcutURL: async () => V1_FILE } : {}),
    ...(oneSwitch ? { getOneSwitchApplePayShortcutURL: async () => oneSwitchFile } : {}),
    getCaptureStatus: async () => { events.push('read-status'); const snapshot = { ...status }; if (holdNext) { const waiting = holdNext; holdNext = null; await waiting; } return snapshot; },
    setCaptureEnabled: async enabled => { events.push(`enabled:${enabled}`); status = { ...status, enabled }; },
    ...(cards === undefined ? {} : { listRecentApplePayCardObservations: async () => {
      if (cards === 'throw') throw new Error('read failed'); return cards; } }),
  };
  const component = load(path.join(root, 'src/app/ios-apple-pay-setup.tsx'), {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { Platform: { OS: 'ios', Version: version }, View: 'View', StyleSheet: { create: styles => styles, hairlineWidth: 1 },
      Linking: { openURL: async url => {
        if (refuseOpen(url)) throw new Error('cannot open this URL');
        urls.push(url); timeline.push(`open:${url}`);
        if (holdOpen) { const waiting = holdOpen; holdOpen = null; await waiting; }
      } }, AppState: { addEventListener: (_, fn) => { listeners.push(fn); return { remove() {} }; } } },
    '@react-native-async-storage/async-storage': storage,
    ...(linkFirst ? {} : { '@/lib/ios-setup-availability': { ...availability, IOS_ONE_SWITCH_LINK_FIRST: false } }),
    'expo-router': { Redirect: props => ({ type: 'Redirect', props }), Stack: { Screen: 'Screen' }, useRouter: () => ({ dismissTo: route => routes.push(route), push: route => routes.push(route), setParams() {} }), useLocalSearchParams: () => ({ fromOnboarding, shortcutResult }) },
    'expo-sharing': { isAvailableAsync: async () => true, shareAsync: async (uri, options) => {
      shares.push({ uri, options }); timeline.push(`share:${uri}`);
      if (failShare) throw new Error('share sheet failed');
      if (holdShare) { const waiting = holdShare; holdShare = null; await waiting; }
    } },
    // The ink band renders its band content, then the sheet; E buttons are the screen's buttons.
    '@/components/ui/band-scaffold': { BandScaffold: p => ({ type: 'BandScaffold', props: { ...p, children: [p.bandContent, p.children] } }) },
    '@/components/themed-text': { ThemedText: 'Text' },
    '@/components/ios-setup-video-card': { IosSetupVideoCard: 'VideoGuide' }, '@/components/ui/band/e-button': { EButton: 'Button' },
    '@/constants/theme': { Fonts: { sansSemi: 'Geist-SemiBold' } },
    '@/hooks/use-band': { useBand: id => ({ id, band: 'band', onBand: 'on', onBandSecondary: 'on2', tile: 'tile', bandRule: 'rule',
      text: 'text', textSecondary: 'text2', rule: 'rule', fill: 'fill', onFill: 'onFill', statusOk: 'ok', statusOver: 'over' }) },
    '@/hooks/use-language': { useLanguage: () => 'en' }, '@/hooks/use-large-text-layout': { useLargeTextLayout: () => false },
    '@/lib/capture-band-copy': load(path.join(root, 'src/lib/capture-band-copy.ts')),
    '@/lib/capture': { getIosCaptureNativeModule: () => nativePresent ? native : null, subscribeIosCaptureStatusRefresh: () => () => {} },
    '@/lib/ios-capture-health': health, '@/lib/ios-apple-pay-setup': helper,
    '@/lib/details-copy': load(path.join(root, 'src/lib/details-copy.ts')),
    '@/lib/ios-message-onboarding': { dispatchIosMessageSetup: async event => { events.push(event); timeline.push(`event:${event.type}`); progress = progressApi.reduceIosMessageSetup(progress, event); return progress; }, loadIosMessageSetupProgress: async () => progress, progressForSource: progressApi.progressForSource },
    '@/lib/store': { useStore: () => ({ state: { hydrated: true, onboarded, accounts, ...(links ? { applePayCardLinks: links } : {}) },
      getStateGeneration: generationFn,
      setCaptureOptOut: async value => events.push(`opt-out:${value}`),
      forgetApplePayCardLink: async card => { events.push(`forget:${card}`); links = (links ?? []).filter(row => row.cardOrPass !== card); } }) },
  }, { Date: Clock }).default;
  let tree;
  const render = () => { cursor = 0; tree = component(); for (const effect of effects.splice(0)) effect(); };
  const flush = async () => { for (let i = 0; i < 6; i++) { await new Promise(r => setImmediate(r)); render(); } };
  render(); await flush();
  return { events, urls, shares, routes, flush, saved: () => progress, tree: () => tree,
    text: () => walk(tree).filter(n => n.type === 'Text').map(n => n.props.children).join(' '),
    button: label => walk(tree).find(n => n.type === 'Button' && n.props.label === label)?.props,
    async foreground(patch = {}) { status = { ...status, ...patch }; for (const fn of listeners) fn('active'); await flush(); },
    /** Time passes on the screen's clock. */
    advance: ms => { clock += ms; },
    /** Wafra goes to the background and stays there. */
    leave() { for (const state of ['inactive', 'background']) for (const fn of [...listeners]) fn(state); },
    /** One app-state event, as iOS reports it. */
    emit(state) { for (const fn of [...listeners]) fn(state); },
    /** The screen's clock, for a proof recorded "now". */
    now: () => Date.now() + clock,
    /** Wafra stops being in front (the app switcher, a pull-down, or the first moment of leaving). */
    resignActive() { for (const fn of [...listeners]) fn('inactive'); },
    /** Wafra really left (to Shortcuts) and came back, as iOS reports it. */
    async leaveAndReturn() {
      for (const state of ['inactive', 'background', 'active']) for (const fn of [...listeners]) fn(state);
      await flush();
    },
    replaceLedger: () => { generation++; },
    holdRead: () => { let resolve; holdNext = new Promise(r => { resolve = r; }); return resolve; },
    /** The share sheet's promise stays open until the returned function is called. */
    holdShare: () => { let resolve; holdShare = new Promise(r => { resolve = r; }); return resolve; },
    failNextShare: () => { failShare = true; },
    /** What happened, in order: `event:<type>`, `save:<key>`, `open:<url>`, `share:<uri>`. */
    timeline,
    /** Whether the one-switch marker is saved on this iPhone. */
    marked: () => stored.get(V2_MARKER) === '1',
    storageReads: () => storageReads,
    failSaves: () => { failSave = true; },
    failReads: () => { failRead = true; },
    /** What erasing Wafra's setup progress does to the marker. */
    eraseMarker: () => { stored.delete(V2_MARKER); },
    /** The system refuses to open URLs the test names (an https link, one Shortcut's page). */
    refuseOpening: test => { refuseOpen = test; },
    /** The next open call stays unsettled until the returned function is called. */
    holdOpen: () => { let resolve; holdOpen = new Promise(r => { resolve = r; }); return resolve; },
    /** The check runs the screen started, by the Shortcut name each one ran. */
    checks: () => urls.filter(url => url.startsWith('shortcuts://x-callback-url/run-shortcut')).map(checkedName),
  };
}

test('unsupported iOS and missing native capability expose no capture action', async () => {
  for (const options of [{ version: '16.6' }, { nativePresent: false }, { capability: false }]) {
    const h = await screen(options);
    assert.equal(h.button('Turn on automatic capture on this iPhone'), undefined);
    assert.deepEqual(h.events, []);
  }
});
test('capture requires explicit opt-in and active entitlement', async () => {
  const blocked = await screen({ entitled: false });
  blocked.button('Turn on automatic capture on this iPhone').onPress(); await blocked.flush();
  assert.equal(blocked.events.some(e => typeof e === 'string' && /^(enabled|opt-out):/.test(e)), false);
  assert.match(blocked.text(), /Automatic capture is not active/);
  const active = await screen();
  assert.equal(active.events.includes('enabled:true'), false);
  active.button('Turn on automatic capture on this iPhone').onPress(); await active.flush();
  assert.ok(active.events.indexOf('opt-out:false') < active.events.indexOf('enabled:true'));
});
test('sharing does not confirm installation; permission callback is not native proof', async () => {
  const h = await screen({ enabled: true });
  h.button('Add Apple Pay Shortcut').onPress(); await h.flush();
  assert.equal(h.shares.length, 1);
  assert.equal(h.shares[0].options.UTI, 'com.apple.shortcut');
  assert.match(h.text(), /Installation has not been confirmed/);
  const started = h.events.find(e => e.type === 'future-shortcut-install-started');
  assert.equal(started.source, 'apple-pay');
  assert.ok(Number.isFinite(started.at) && Math.abs(started.at - h.now()) < 5000, 'the attempt is timed');
  h.button('I added the Shortcut').onPress(); await h.flush();
  h.button('Run permission check').onPress(); await h.flush();
  const url = new URL(h.urls[0]);
  assert.equal(url.searchParams.get('name'), 'Wafra Apple Pay v1');
  assert.equal(url.searchParams.has('input'), false);
  assert.equal(url.searchParams.has('text'), false);
  assert.equal(h.button('I saved the Apple Pay automation').disabled, true);
});
test('back from adding the Apple Pay Shortcut, the permission check runs once by itself, and only its proof marks the Shortcut added', async () => {
  const h = await screen({ enabled: true });
  h.button('Add Apple Pay Shortcut').onPress(); await h.flush();
  assert.equal(h.shares.length, 1);
  await h.foreground(); // The share sheet closing is not a return from Shortcuts.
  assert.equal(h.urls.length, 0, 'nothing runs until Wafra really left');
  assert.match(h.text(), /Installation has not been confirmed/);
  await h.leaveAndReturn();
  assert.equal(h.urls.length, 1, 'the permission check runs by itself');
  const url = new URL(h.urls[0]);
  assert.equal(url.pathname, '/run-shortcut');
  assert.equal(url.searchParams.get('name'), 'Wafra Apple Pay v1');
  assert.equal(url.searchParams.has('input'), false);
  // Coming back claims nothing.
  assert.match(h.text(), /Installation has not been confirmed/);
  assert.equal(h.events.some(e => e.type === 'future-shortcut-confirmed'), false);
  assert.equal(h.button('I saved the Apple Pay automation').disabled, true);
  await h.leaveAndReturn();
  assert.equal(h.urls.length, 1, 'once per add');
  // The check ran the Shortcut. Its proof marks it added and opens the automation step.
  await h.foreground({ applePaySetupProofAt: h.now() });
  assert.match(h.text(), /Shortcut marked as added/);
  assert.equal(h.saved().parkedSources?.['apple-pay']?.shortcutConfirmed ?? h.saved().futureShortcutConfirmed, true);
  assert.equal(h.events.filter(e => e.type === 'future-shortcut-confirmed').length, 1);
  assert.equal(h.button('I saved the Apple Pay automation').disabled, false);
  await h.foreground({ applePaySetupProofAt: h.now() });
  assert.equal(h.events.filter(e => e.type === 'future-shortcut-confirmed').length, 1, 'marked once');
});

test('a check that ran with nothing added marks nothing, even when an older check exists', async () => {
  // Timing cannot tell a hand-over from someone who closed the sheet and left
  // Wafra two seconds later. What the check then proves decides.
  const h = await screen({ enabled: true, proof: Date.now() - 24 * 60 * 60 * 1000 });
  h.button('Add Apple Pay Shortcut').onPress(); await h.flush(); // the sheet closed; nothing was handed over
  h.advance(2 * 1000);
  await h.leaveAndReturn();
  assert.equal(h.urls.length, 1, 'the check is attempted');
  await h.foreground(); // Shortcuts had no such Shortcut: no new proof
  assert.equal(h.events.some(e => e.type === 'future-shortcut-confirmed'), false, 'nothing is marked added');
  assert.match(h.text(), /Installation has not been confirmed/);
  assert.equal(h.button('I saved the Apple Pay automation').disabled, true, 'the older check unlocks nothing');
  assert.equal(h.button('Run permission check').disabled, true);
  // The owner's own word still works, but yesterday's check does not answer
  // for the copy being added today: it has not been allowed to reach Wafra.
  h.button('I added the Shortcut').onPress(); await h.flush();
  assert.match(h.text(), /Shortcut marked as added/);
  assert.match(h.text(), /No Apple Pay permission check received yet/);
  assert.equal(h.button('I saved the Apple Pay automation').disabled, true);
  await h.foreground({ applePaySetupProofAt: h.now() });
  assert.match(h.text(), /Permission check received/);
  assert.equal(h.button('I saved the Apple Pay automation').disabled, false);
});

test('a check recorded after the attempt began marks the Shortcut added even on a freshly opened screen', async () => {
  const startedAt = Date.now() - 60 * 1000;
  const attempt = extra => ({ version: 1, activeSection: 'future', futureCaptureSource: 'apple-pay', futureShortcutConfirmed: false,
    futureAutomationConfirmed: false, futureStatus: 'in-progress', historyShortcutConfirmed: false, historyStatus: 'not-started',
    returnToOnboarding: true, ...extra });
  // Opened again by the check's return link: nothing in memory, only what was saved.
  const proven = await screen({ enabled: true, saved: attempt({ futureAttemptStartedAt: startedAt }), proof: startedAt + 20 * 1000 });
  assert.match(proven.text(), /Shortcut marked as added/);
  assert.equal(proven.events.filter(e => e.type === 'future-shortcut-confirmed').length, 1);
  assert.equal(proven.button('I saved the Apple Pay automation').disabled, false);

  // A check from before this attempt proves nothing about it.
  const older = await screen({ enabled: true, saved: attempt({ futureAttemptStartedAt: startedAt }), proof: startedAt - 1 });
  assert.match(older.text(), /Installation has not been confirmed/);
  assert.match(older.text(), /No Apple Pay permission check received yet/);
  assert.equal(older.events.some(e => e.type === 'future-shortcut-confirmed'), false);

  // Progress saved before attempts were timed: any check counts, and "added" stays the owner's to say.
  const untimed = await screen({ enabled: true, saved: attempt({}), proof: startedAt - 1 });
  assert.match(untimed.text(), /Installation has not been confirmed/);
  assert.match(untimed.text(), /Permission check received/);
  assert.equal(untimed.events.some(e => e.type === 'future-shortcut-confirmed'), false);
});

test('a permission check answers for the attempt it was run in', () => {
  const current = (proofAt, startedAt) => helper.applePayCheckIsCurrent({ applePaySetupProofAt: proofAt },
    startedAt === undefined ? {} : { futureAttemptStartedAt: startedAt });
  assert.equal(current(2000, 1000), true);
  assert.equal(current(1000, 1000), true, 'recorded in the same millisecond still counts');
  assert.equal(current(999, 1000), false);
  assert.equal(current(999, undefined), true, 'no start time saved: any check counts, as before');
  for (const missing of [null, undefined, Number.NaN, -1, '2000']) assert.equal(current(missing, 1000), false);
  assert.equal(helper.applePayCheckIsCurrent(null), false);
  const state = (proofAt, startedAt) => helper.resolveApplePaySetupState({ enabled: true, entitled: true, applePaySetupProofAt: proofAt },
    { futureCaptureSource: 'apple-pay', futureShortcutConfirmed: true, futureAttemptStartedAt: startedAt });
  assert.equal(state(2000, 1000).canConfirm, true);
  assert.equal(state(500, 1000).checked, false);
  assert.equal(state(500, 1000).canConfirm, false, 'the automation step waits for a check of this copy');
});

test('any other button after the sheet closed cancels the automatic check', async () => {
  const opened = await screen({ enabled: true });
  opened.button('Add Apple Pay Shortcut').onPress(); await opened.flush();
  opened.button('Open Shortcuts').onPress(); await opened.flush(); // Wafra leaves because of this tap
  assert.equal(opened.urls.join(), 'shortcuts://');
  await opened.leaveAndReturn();
  assert.equal(opened.urls.length, 1, 'no permission check follows');

  const older = await screen({ enabled: true });
  older.button('Add Apple Pay Shortcut').onPress(); await older.flush();
  older.button('Set up the action manually').onPress(); await older.flush();
  await older.leaveAndReturn();
  assert.equal(older.urls.length, 0);
});

test('the moment Wafra stopped being in front decides, not when the background event is handled', async () => {
  const h = await screen({ enabled: true });
  h.button('Add Apple Pay Shortcut').onPress(); await h.flush();
  h.advance(1000);
  h.resignActive(); // leaving for Shortcuts, a second after the sheet closed
  h.advance(3 * 60 * 1000); // iOS suspended Wafra; the rest is only handled on return
  for (const state of ['background', 'active']) h.emit(state);
  await h.flush();
  assert.equal(h.urls.length, 1, 'still the hand-over');

  const peeked = await screen({ enabled: true });
  peeked.button('Add Apple Pay Shortcut').onPress(); await peeked.flush();
  peeked.resignActive(); await peeked.foreground(); // a pull-down and back: never left
  peeked.advance(30 * 1000);
  await peeked.leaveAndReturn();
  assert.equal(peeked.urls.length, 0, 'an earlier glance away is not when Wafra left');
});

test('a return that arrives while the share sheet is still settling runs the check once it has', async () => {
  const h = await screen({ enabled: true });
  const finishShare = h.holdShare();
  h.button('Add Apple Pay Shortcut').onPress(); await h.flush();
  await h.leaveAndReturn();
  assert.equal(h.urls.length, 0, 'the open operation is not interrupted');
  finishShare(); await h.flush();
  assert.equal(h.urls.length, 1, 'and the check is not lost');
  assert.equal(new URL(h.urls[0]).searchParams.get('name'), 'Wafra Apple Pay v1');
  await h.leaveAndReturn();
  assert.equal(h.urls.length, 1);
});

test('a failed hand-over, or leaving for Review or back to setup, never runs the check later', async () => {
  const failed = await screen({ enabled: true });
  failed.failNextShare();
  failed.button('Add Apple Pay Shortcut').onPress(); await failed.flush();
  await failed.leaveAndReturn();
  assert.equal(failed.urls.length, 0, 'nothing was handed over');
  assert.match(failed.text(), /Installation has not been confirmed/);

  const left = await screen({ enabled: true });
  left.button('Add Apple Pay Shortcut').onPress(); await left.flush();
  const backButton = left.tree().props.nav.back;
  backButton(); await left.flush();
  assert.equal(left.routes.at(-1).pathname, '/ios-setup');
  await left.leaveAndReturn();
  assert.equal(left.urls.length, 0, 'going back to setup is not "back from adding the Shortcut"');

  // Opened from Settings, where the screen offers Review.
  const review = await screen({ enabled: true, fromOnboarding: '0', onboarded: true });
  review.button('Add Apple Pay Shortcut').onPress(); await review.flush();
  review.button('Open Review').onPress(); await review.flush();
  assert.equal(review.routes.at(-1), '/review-alerts');
  await review.leaveAndReturn();
  assert.equal(review.urls.length, 0, 'nor is a return while Review is on top');
  assert.equal(review.events.some(e => e.type === 'future-shortcut-confirmed'), false);
});

test('a share sheet that was only closed does not turn a later trip out of Wafra into "added"', async () => {
  const closed = await screen({ enabled: true });
  closed.button('Add Apple Pay Shortcut').onPress(); await closed.flush(); // the sheet closed; nothing was handed over
  closed.advance(11 * 1000);
  await closed.leaveAndReturn(); // some other app, some time later
  assert.equal(closed.urls.length, 0, 'no surprise jump to Shortcuts');
  assert.equal(closed.events.some(e => e.type === 'future-shortcut-confirmed'), false, 'and nothing is marked added');
  assert.match(closed.text(), /Installation has not been confirmed/);
  closed.button('I added the Shortcut').onPress(); await closed.flush();
  assert.match(closed.text(), /Shortcut marked as added/, 'the owner can still say so');

  const slow = await screen({ enabled: true });
  slow.button('Add Apple Pay Shortcut').onPress(); await slow.flush();
  slow.advance(4 * 1000); // Shortcuts took a few seconds to come to the front
  await slow.leaveAndReturn();
  assert.equal(slow.urls.length, 1, 'a hand-over leaves within moments of the sheet closing');

  const open = await screen({ enabled: true });
  const finishShare = open.holdShare();
  open.button('Add Apple Pay Shortcut').onPress(); await open.flush();
  open.advance(5 * 60 * 1000); // the sheet stayed open for a long read before Shortcuts was picked
  await open.leaveAndReturn();
  finishShare(); await open.flush(); // its completion arrives right behind the return
  assert.equal(open.urls.length, 1, 'leaving while the sheet is open is the hand-over');
});

test('coming back while the share sheet is still on screen is not a return from Shortcuts', async () => {
  // Left Wafra with the sheet open, came back, then closed the sheet.
  const cancelled = await screen({ enabled: true });
  const closeSheet = cancelled.holdShare();
  cancelled.button('Add Apple Pay Shortcut').onPress(); await cancelled.flush();
  await cancelled.leaveAndReturn();
  cancelled.advance(3 * 1000);
  closeSheet(); await cancelled.flush();
  assert.equal(cancelled.urls.length, 0, 'closing the sheet runs nothing');
  assert.equal(cancelled.events.some(e => e.type === 'future-shortcut-confirmed'), false);
  cancelled.advance(11 * 1000);
  await cancelled.leaveAndReturn();
  assert.equal(cancelled.urls.length, 0, 'nor does a later trip out of Wafra');

  // Same start, but Shortcuts is then picked from that sheet: the real return runs the check.
  const picked = await screen({ enabled: true });
  const handOver = picked.holdShare();
  picked.button('Add Apple Pay Shortcut').onPress(); await picked.flush();
  await picked.leaveAndReturn();
  picked.advance(3 * 1000);
  picked.leave();
  handOver(); await picked.flush();
  assert.equal(picked.urls.length, 0, 'nothing runs while Wafra is leaving for Shortcuts');
  picked.advance(20 * 1000);
  await picked.foreground();
  assert.equal(picked.urls.length, 1, 'back from Shortcuts: the check runs once');
  await picked.leaveAndReturn();
  assert.equal(picked.urls.length, 1);
});

test('a return more than fifteen minutes after adding does not run the check', async () => {
  const h = await screen({ enabled: true });
  h.button('Add Apple Pay Shortcut').onPress(); await h.flush();
  h.leave();
  h.advance(16 * 60 * 1000);
  await h.foreground();
  assert.equal(h.urls.length, 0);
  assert.equal(h.events.some(e => e.type === 'future-shortcut-confirmed'), false);
  await h.leaveAndReturn();
  assert.equal(h.urls.length, 0, 'and it is not kept for a later return');
});

test('the manual buttons still work when Wafra never left, and cancel the automatic check', async () => {
  const h = await screen({ enabled: true });
  h.button('Add Apple Pay Shortcut').onPress(); await h.flush();
  h.button('I added the Shortcut').onPress(); await h.flush();
  await h.leaveAndReturn();
  assert.equal(h.urls.length, 0, 'the owner already took over; no surprise jump to Shortcuts');
  h.button('Run permission check').onPress(); await h.flush();
  assert.equal(h.urls.length, 1);
});

test('manual automation confirmation is separate from native proof and actual receipt', async () => {
  const h = await screen({ enabled: true, installed: true, proof: Date.now() });
  assert.match(h.text(), /Waiting for the first Apple Pay purchase/);
  assert.equal(h.events.some(e => e.type === 'future-automation-confirmed'), false);
  h.button('I saved the Apple Pay automation').onPress(); await h.flush();
  assert.ok(h.events.some(e => e.type === 'future-automation-confirmed'));
  assert.equal(h.routes[0].pathname, '/ios-setup');
  assert.match(h.routes[0].params.applePayReturn, /^\d{13}$/);
  assert.equal(h.routes[0].params.fromOnboarding, '1');
  await h.foreground({ firstApplePayReceivedAt: Date.now(), lastApplePayReceivedAt: Date.now() });
  assert.match(h.text(), /does not confirm that the payment went through/);
});
test('incomplete events and manual older-binary fallback remain actionable', async () => {
  const h = await screen({ enabled: true, bundled: false });
  assert.match(h.text(), /Keep the whole currency amount/);
  assert.equal(h.button('Add Apple Pay Shortcut'), undefined);
  await h.foreground({ lastApplePayIncompleteAt: Date.now() });
  assert.match(h.text(), /Wallet reached Wafra without usable purchase details/);
  assert.equal(h.button('I saved the Apple Pay automation').disabled, true);
});
test('stale ledger generation cannot enable capture after an awaited status read', async () => {
  const h = await screen();
  const release = h.holdRead();
  h.button('Turn on automatic capture on this iPhone').onPress();
  h.replaceLedger(); release(); await h.flush();
  assert.equal(h.events.includes('enabled:true'), false);
  assert.equal(h.events.includes('opt-out:false'), false);
});
test('helper rejects foreign files and keeps receipts distinct from setup checks', () => {
  assert.equal(helper.isBundledApplePayShortcutUri('file:///app/WafraLiveCaptureResources.bundle/Wafra%20Apple%20Pay%20v1.shortcut'), true);
  for (const value of ['https://example.com/a.shortcut', 'file:///private/finance.json', 'file:///private/Wafra Apple Pay v1.shortcut']) assert.equal(helper.isBundledApplePayShortcutUri(value), false);
  const projected = helper.resolveApplePaySetupState({ enabled: true, entitled: true, firstApplePayReceivedAt: Date.now() });
  assert.equal(projected.received, true); assert.equal(projected.checked, false); assert.equal(projected.canConfirm, false);
});

test('setting up Apple Pay keeps a finished SMS setup recorded until Apple Pay is itself confirmed', async () => {
  const sms = { version: 1, activeSection: 'future', futureShortcutConfirmed: true, futureShortcutVersion: 3,
    futureAutomationConfirmed: true, futureStatus: 'complete', historyShortcutConfirmed: false, historyStatus: 'not-started', returnToOnboarding: false };
  const h = await screen({ saved: sms });
  h.button('Turn on automatic capture on this iPhone').onPress(); await h.flush();
  h.button('Add Apple Pay Shortcut').onPress(); await h.flush();
  h.button('I added the Shortcut').onPress(); await h.flush();
  assert.equal(h.events.some(e => e.type === 'future-source-changed'), false);
  assert.equal(h.saved().futureCaptureSource, undefined, 'Home still reports the SMS setup');
  assert.deepEqual([h.saved().futureShortcutConfirmed, h.saved().futureShortcutVersion, h.saved().futureAutomationConfirmed, h.saved().futureStatus],
    [true, 3, true, 'complete']);
  assert.match(h.text(), /Shortcut marked as added/, 'Apple Pay reads its own parked progress');
  await h.foreground({ applePaySetupProofAt: Date.now() });
  h.button('I saved the Apple Pay automation').onPress(); await h.flush();
  assert.equal(h.saved().futureCaptureSource, 'apple-pay');
  assert.equal(h.saved().futureAutomationConfirmed, true);
  assert.equal(h.saved().parkedSources.message.automationConfirmed, true, 'SMS progress is parked, not erased');
});

test('the page is named beside its way back; the ink band shows one line and an example marked as one; steps and gates stay on the sheet', async () => {
  const h = await screen({ enabled: true });
  const scaffold = h.tree();
  assert.equal(scaffold.type, 'BandScaffold');
  assert.equal(scaffold.props.band, 'home');
  const band = walk(scaffold.props.bandContent);
  const example = band.find(n => n.props?.testID === 'apple-pay-example');
  assert.ok(example, 'the example sits on the band');
  assert.match(example.props.accessibilityLabel, /^Example only\..*waits in Review/);
  const bandText = band.filter(n => n.type === 'Text').map(n => n.props.children).join(' ');
  assert.equal(scaffold.props.nav.title, 'Apple Pay purchases');
  assert.match(bandText, /first purchase from each card asks which account it belongs to/);
  assert.match(bandText, /added automatically/);
  assert.match(bandText, /Example/);
  assert.doesNotMatch(bandText, /•|\d{4}/, 'no card identity is shown');
  const sheet = walk(scaffold.props.children);
  for (const id of ['apple-pay-step-install', 'apple-pay-step-check', 'apple-pay-step-automation']) {
    assert.ok(sheet.some(n => n.props?.testID === id), id);
  }
  assert.ok(sheet.some(n => n.props?.accessibilityLabel === 'Step 1'), 'numbered, not done before the gates');
  assert.ok(sheet.some(n => n.props?.accessibilityLabel === 'Step 2'));
  // What turning capture on covers is read before the button that turns it on.
  const off = walk((await screen()).tree().props.children);
  const scopeAt = off.findIndex(n => n.props?.testID === 'apple-pay-scope');
  const enableAt = off.findIndex(n => n.props?.testID === 'apple-pay-enable' || (n.type === 'Button' && n.props.label === 'Turn on automatic capture on this iPhone'));
  assert.ok(scopeAt >= 0 && enableAt > scopeAt, `scope ${scopeAt} precedes enable ${enableAt}`);
  // The back control is inert while a step is running.
  const busy = await screen();
  const release = busy.holdRead();
  busy.button('Turn on automatic capture on this iPhone').onPress();
  await new Promise(r => setImmediate(r));
  await busy.flush();
  busy.tree().props.nav.back();
  assert.deepEqual(busy.routes, [], 'no navigation while busy');
  release(); await busy.flush();
  busy.tree().props.nav.back();
  assert.equal(busy.routes[0].pathname, '/ios-setup');
});


test('Apple Pay setup versions validate the whole value and require iOS 17 Wallet automations', () => {
  for (const version of [16, '16.7.2', '15', '27oops', '27.0-beta', ' 27', '27.', '27..1', '', NaN, Infinity, null, {}, true, '999999999999999999999999']) {
    assert.equal(helper.iosSupportsApplePayAutomation(version), false, String(version));
  }
  for (const version of [17, '17.0', 26, '26.6.2', 27, 27.1, '27', '27.0.1', '28.0']) {
    assert.equal(helper.iosSupportsApplePayAutomation(version), true, String(version));
  }
  for (const language of ['en', 'ar']) {
    const copy = helper.iosApplePayCopy(language);
    assert.match(copy.subtitle, /17/); assert.doesNotMatch(copy.subtitle, /27/);
    assert.match(copy.unsupported, /17/);
    // Shortcuts' Replace leaves two same-named copies; never advise it.
    assert.doesNotMatch(copy.addHelp, /Replace|استبدل/);
  }
});

test('older and invalid iOS deep links redirect to SMS setup without native actions or progress loss', async () => {
  const saved = { version: 1, futureCaptureSource: 'apple-pay', futureShortcutConfirmed: true,
    futureAutomationConfirmed: true, futureStatus: 'complete', returnToOnboarding: true };
  for (const version of ['16.7', '15.0', '27oops']) {
    const h = await screen({ version, saved, enabled: true, proof: Date.now(), received: Date.now() });
    assert.equal(h.tree().type, 'Redirect');
    assert.equal(h.tree().props.href.pathname, '/ios-setup');
    assert.equal(h.tree().props.href.params.fromOnboarding, '1');
    assert.equal(h.tree().props.href.params.section, 'future');
    assert.deepEqual(h.events, []); assert.deepEqual(h.urls, []); assert.deepEqual(h.shares, []);
    assert.equal(h.saved(), saved);
  }
  const settings = await screen({ version: '16.1', fromOnboarding: '0', onboarded: true });
  assert.equal(settings.tree().props.href.params.fromOnboarding, undefined);
});


test('source visibility fails closed without changing stored source data', () => {
  assert.equal(availability.visibleIosSetupSource('apple-pay', { applePay: false, notification: true }), 'message');
  assert.equal(availability.visibleIosSetupSource('apple-pay', { applePay: true, notification: true }), 'apple-pay');
  for (const source of [undefined, null, 'unrecognized', {}, 'Apple-Pay']) {
    assert.equal(availability.visibleIosSetupSource(source, { applePay: true, notification: true }), 'message');
  }
});


test('Apple Pay video appears only with supported native capture and the matching bundled shortcut', async () => {
  for (const options of [{}, { bundled: false }, { capability: false }, { version: '26.6' }]) {
    const h = await screen(options);
    const guides = walk(h.tree()).filter(node => node.type === 'VideoGuide');
    assert.equal(guides.length, Object.keys(options).length === 0 ? 1 : 0);
    if (guides.length) assert.equal(guides[0].props.kind, 'apple-pay');
  }
  const steps = helper.iosApplePayCopy('en').automationSteps.join(' ');
  assert.match(steps, /Shortcuts editor.*Automation section.*Transaction trigger/);
  assert.match(steps, /Amount and Merchant bound to Shortcut Input/);
  assert.doesNotMatch(steps, /Add Run Shortcut|Automation → \+/);
  // iOS 17–26: a personal Transaction automation that runs the bundled Shortcut.
  const legacy = helper.iosApplePayCopy('en').automationStepsLegacy.join(' ');
  // iOS 26 names the trigger Wallet; earlier builds call it Transaction.
  assert.match(legacy, /Automation, then \+\. Choose Wallet \(called Transaction/);
  assert.match(legacy, /Under When I tap/);
  assert.match(legacy, /Run Immediately/);
  assert.match(legacy, /Wafra Apple Pay v1/);
  assert.equal(helper.iosApplePayCopy('ar').automationStepsLegacy.length, 3);
});

test('recent Wallet Card or Pass values are listed newest first, on device only, with absent values named', async () => {
  const at = Date.parse('2026-10-11T09:00:00Z');
  const h = await screen({ enabled: true, received: at, cards: [
    JSON.stringify({ receivedAt: at - 60_000 }),
    JSON.stringify({ cardOrPass: 'Visa Gold 1234', receivedAt: at - 30_000 }),
    JSON.stringify({ cardOrPass: 'Apple Card', receivedAt: at }),
    JSON.stringify({ cardOrPass: 'bad\u202e', receivedAt: at }),
    'not json',
  ] });
  const block = walk(h.tree()).find(n => n.props?.testID === 'apple-pay-card-observations');
  assert.ok(block, 'card observations block is shown');
  const lines = walk(block).filter(n => n.type === 'Text' && n.props.type === 'small').map(n => [].concat(n.props.children).join(''));
  assert.equal(lines.length, 3);
  assert.match(lines[0], /· Apple Card$/); assert.match(lines[1], /· Visa Gold 1234$/); assert.match(lines[2], /· No card name sent \(optional\)$/);
  assert.match(h.text(), /Card or Pass from Wallet/);
  assert.match(h.text(), /first purchase from each card asks which account it belongs to; later ones from that card are added automatically/);
  assert.match(h.text(), /card name stays on this iPhone/);
  assert.equal(walk(block).some(n => n.props?.testID === 'apple-pay-card-links'), false, 'no linked-card list without links');
});

test('linked Wallet cards are listed with their account and can be forgotten', async () => {
  const at = Date.parse('2026-10-11T09:00:00Z');
  const h = await screen({ enabled: true, received: at, cards: [], accounts: [
    { id: 'acc-liv', name: 'Liv', kind: 'bank' }, { id: 'acc-old', name: 'Old card', kind: 'card', archived: true },
  ], links: [
    { cardOrPass: 'Apple Cash', accountId: 'acc-liv', linkedAt: at - 1000 },
    { cardOrPass: 'Liv Debit', accountId: 'acc-gone', linkedAt: at - 500 },
    { cardOrPass: 'Old Visa', accountId: 'acc-old', linkedAt: at },
    { cardOrPass: 'Visa Debit', accountId: 'acc-liv', linkedAt: at + 1, ambiguous: true },
  ] });
  const block = walk(h.tree()).find(n => n.props?.testID === 'apple-pay-card-links');
  assert.ok(block, 'links show even when Wallet sent no recent card rows');
  const lines = walk(block).filter(n => n.type === 'Text' && n.props.type === 'small').map(n => [].concat(n.props.children).join(''));
  assert.deepEqual(lines, ['Apple Cash · Liv', 'Liv Debit · account removed or hidden, so purchases ask again',
    'Old Visa · account removed or hidden, so purchases ask again',
    'Visa Debit · confirmed on two accounts. More than one card may share this name, so its purchases always ask. Forget it to choose again']);
  const forgets = walk(block).filter(n => n.type === 'Button' && n.props.label === 'Forget');
  assert.equal(forgets.length, 4);
  assert.equal(forgets[0].props.accessibilityLabel, 'Forget: Apple Cash');
  forgets[0].props.onPress();
  await h.flush();
  assert.ok(h.events.includes('forget:Apple Cash'));
  const after = walk(walk(h.tree()).find(n => n.props?.testID === 'apple-pay-card-links'))
    .filter(n => n.type === 'Text' && n.props.type === 'small').map(n => [].concat(n.props.children).join(''));
  assert.equal(after.some(line => line.startsWith('Apple Cash')), false);
  assert.match(h.text(), /Forget a card to choose its account again on its next purchase/);
});

test('Apple Pay setup copy says the first purchase per card asks and later ones post, in English and Arabic', () => {
  const en = helper.iosApplePayCopy('en'), ar = helper.iosApplePayCopy('ar');
  for (const key of ['intro', 'cardHelp']) {
    assert.match(en[key], /first purchase from each card asks which account it belongs to/, key);
    assert.match(en[key], /added automatically/, key);
    assert.doesNotMatch(en[key], /Each supported purchase goes to Review|not used to choose an account/, key);
    assert.match(ar[key], /أول عملية من كل بطاقة تسألك/, key);
    assert.match(ar[key], /تلقائياً/, key);
  }
  for (const key of ['linksTitle', 'linksHelp', 'linkGone', 'linkAmbiguous', 'forget']) {
    assert.equal(typeof en[key], 'string', key); assert.equal(typeof ar[key], 'string', key);
    assert.notEqual(en[key], ar[key], key);
  }
});

test('no card block on older binaries, empty lists or a failed read; the rest of the screen still loads', async () => {
  for (const cards of [undefined, [], 'throw']) {
    const h = await screen({ enabled: true, received: Date.now(), cards });
    assert.equal(walk(h.tree()).some(n => n.props?.testID === 'apple-pay-card-observations'), false);
    assert.ok(h.text().includes('Last Apple Pay event received'), String(cards));
  }
});

test('card observation helper validates rows and keeps at most five, newest first', () => {
  const at = Date.parse('2026-10-11T09:00:00Z');
  const rows = Array.from({ length: 7 }, (_, i) => JSON.stringify({ cardOrPass: `Card ${i}`, receivedAt: at + i }));
  const parsed = helper.parseApplePayCardObservations(rows);
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.map(row => row.cardOrPass))), ['Card 6', 'Card 5', 'Card 4', 'Card 3', 'Card 2']);
  for (const bad of [null, 'x', {}, [42], [JSON.stringify({ receivedAt: 'now' })], [JSON.stringify({ receivedAt: at, cardOrPass: ' x' })],
    [JSON.stringify({ receivedAt: at, cardOrPass: 'x'.repeat(81) })], [JSON.stringify({ receivedAt: at, extra: 1 })]]) {
    assert.equal(helper.parseApplePayCardObservations(bad).length, 0, JSON.stringify(bad));
  }
});

test('the JS reader accepts every value the native sanitizer emits (shared table)', () => {
  const table = JSON.parse(require('node:fs').readFileSync(path.join(root, 'scripts/test/fixtures/apple-pay-card-or-pass.json'), 'utf8'));
  assert.ok(table.cases.length >= 20);
  for (const { name, input, expected } of table.cases) {
    if (expected === null) continue;
    assert.equal(helper.usableCardOrPass(expected), true, name);
    assert.ok(expected.length <= helper.MAX_APPLE_PAY_CARD_OR_PASS_LENGTH, name);
    const [row] = helper.parseApplePayCardObservations([JSON.stringify({ cardOrPass: expected, receivedAt: 1 })]);
    assert.equal(row.cardOrPass, expected, name);
    // Raw inputs carrying controls, bidi or zero-width scalars are never read as-is.
    if (/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/u.test(input)) {
      assert.equal(helper.usableCardOrPass(input), false, name);
    }
  }
});

// iOS 27 one-switch. "Wafra Apple Pay v2" carries its own Wallet automation
// ("When Any Card is tapped"), so setup adds it and asks for one switch.
const DAY = 24 * 60 * 60 * 1000;
const applePayProgress = extra => ({ version: 1, activeSection: 'future', futureCaptureSource: 'apple-pay', futureShortcutConfirmed: false,
  futureAutomationConfirmed: false, futureStatus: 'in-progress', historyShortcutConfirmed: false, historyStatus: 'not-started',
  returnToOnboarding: true, ...extra });
const guides = h => walk(h.tree()).filter(node => node.type === 'VideoGuide').length;
const automationStep = h => walk(walk(h.tree()).find(node => node.props?.testID === 'apple-pay-step-automation'));

test('iOS 27 one-switch as shipped: the marker is saved, Apple’s link opens, and the check on return runs Wafra Apple Pay v2', async () => {
  // Yesterday's check, run by another Shortcut, must not answer for this one.
  const h = await screen({ enabled: true, oneSwitch: true, proof: Date.now() - DAY });
  assert.match(h.text(), /Tap the button, then Add Shortcut, tap the arrow beside “When Any Card is tapped” and turn on Automation\. If it says you already have it, tap Cancel: yours is kept\. Then come back to Wafra: it runs the check below by itself\./);
  assert.equal(h.button('Add Apple Pay Shortcut'), undefined, 'the link has its own button');
  assert.equal(guides(h), 0, 'the guide to the hand-built automation is not shown');
  assert.equal(h.marked(), false, 'nothing is remembered before the owner starts');

  h.button('Open Shortcuts').onPress(); await h.flush();
  assert.equal(h.timeline.join('\n'), ['event:future-shortcut-install-started', `save:${V2_MARKER}`, `open:${V2_LINK}`].join('\n'),
    'a new attempt, then the marker, and only then the hand-over');
  assert.equal(h.shares.length, 0, 'no share sheet on the link route');
  const started = h.events.find(e => e.type === 'future-shortcut-install-started');
  assert.equal(started.source, 'apple-pay');
  assert.ok(Number.isFinite(started.at) && Math.abs(started.at - h.now()) < 5000, 'the attempt is timed');

  await h.foreground(); // Wafra has not left yet.
  assert.equal(h.checks().length, 0, 'nothing runs until Wafra really left');
  await h.leaveAndReturn();
  assert.equal(h.checks().join(), 'Wafra Apple Pay v2', 'the check runs by itself, by the name this iPhone uses');
  const check = new URL(h.urls.at(-1));
  assert.equal(check.pathname, '/run-shortcut');
  assert.equal(check.searchParams.has('input'), false);
  // Coming back claims nothing, and the older check proves nothing about this Shortcut.
  assert.match(h.text(), /Installation has not been confirmed/);
  assert.match(h.text(), /No Apple Pay permission check received yet/);
  assert.equal(h.events.some(e => e.type === 'future-shortcut-confirmed'), false);
  assert.equal(h.button('Yes, it’s on').disabled, true);
  await h.leaveAndReturn();
  assert.equal(h.checks().length, 1, 'once per add');

  // Only a check recorded after this add began marks the Shortcut added.
  await h.foreground({ applePaySetupProofAt: h.now() });
  assert.match(h.text(), /Shortcut marked as added/);
  assert.match(h.text(), /Permission check received/);
  assert.equal(h.events.filter(e => e.type === 'future-shortcut-confirmed').length, 1);

  // Step 2 asks about the switch. There is no automation for the owner to build.
  assert.match(h.text(), /Is Automation on\?/);
  assert.match(h.text(), /Open Wafra Apple Pay v2 and tap the arrow beside “When Any Card is tapped”\. The Automation switch is there\./);
  assert.doesNotMatch(h.text(), /Create a Wallet automation|Transaction trigger|Automation, then \+/);
  assert.equal(automationStep(h).filter(node => node.type === 'Button').map(node => node.props.label).join(' | '),
    'Show me the switch | Yes, it’s on');
  assert.equal(automationStep(h).filter(node => node.type === 'Text').length, 0, 'no written automation steps');
  assert.equal(h.button('I saved the Apple Pay automation'), undefined);

  h.button('Show me the switch').onPress(); await h.flush();
  assert.equal(h.urls.at(-1), 'shortcuts://open-shortcut?name=Wafra%20Apple%20Pay%20v2');
  assert.equal(h.events.some(e => e.type === 'future-automation-confirmed'), false, 'looking is not confirming');
  h.button('Yes, it’s on').onPress(); await h.flush();
  assert.equal(h.events.find(e => e.type === 'future-automation-confirmed').source, 'apple-pay');
  assert.equal(h.saved().futureCaptureSource, 'apple-pay');
  assert.equal(h.saved().futureAutomationConfirmed, true);
  assert.equal(h.routes[0].pathname, '/ios-setup');
  assert.equal(h.routes[0].params.fromOnboarding, '1');
});

test('“Add it another way” hands over the bundled Wafra Apple Pay v2 file through the share sheet, for this and later adds', async () => {
  const h = await screen({ enabled: true, oneSwitch: true });
  h.button('Add it another way').onPress(); await h.flush();
  assert.equal(h.timeline.join('\n'), ['event:future-shortcut-install-started', `save:${V2_MARKER}`, `share:${V2_FILE}`].join('\n'));
  assert.equal(h.shares[0].options.UTI, 'com.apple.shortcut');
  assert.equal(h.urls.length, 0, 'the link is not opened');
  // The screen now describes the share sheet, and the choice holds.
  assert.match(h.text(), /Choose Shortcuts in the share sheet, then Add Shortcut, tap the arrow beside “When Any Card is tapped” and turn on Automation\. If it says you already have it, tap Cancel: yours is kept\. Then come back to Wafra: it runs the check below by itself\./);
  assert.equal(h.button('Add it another way'), undefined);
  assert.equal(h.button('Open Shortcuts'), undefined);
  await h.leaveAndReturn();
  assert.equal(h.checks().join(), 'Wafra Apple Pay v2', 'back from the share sheet, the same check runs');
  h.button('Add Apple Pay Shortcut').onPress(); await h.flush();
  assert.equal(h.shares.length, 2);
  assert.equal(h.shares[1].uri, V2_FILE);
  assert.equal(h.urls.includes(V2_LINK), false);
});

test('one-switch: when the marker cannot be saved, nothing is handed over and no check follows', async () => {
  for (const label of ['Open Shortcuts', 'Add it another way']) {
    const h = await screen({ enabled: true, oneSwitch: true });
    h.failSaves();
    h.button(label).onPress(); await h.flush();
    assert.equal(h.urls.length, 0, `${label}: the link is not opened`);
    assert.equal(h.shares.length, 0, `${label}: nothing is shared`);
    assert.equal(h.marked(), false);
    assert.match(h.text(), /Could not complete this step/);
    await h.leaveAndReturn();
    assert.equal(h.urls.length, 0, `${label}: and no check runs later`);
    // Still at "add": nothing was handed over, so nothing can be confirmed.
    assert.match(h.text(), /Installation has not been confirmed/);
    assert.equal(h.button('I added the Shortcut').disabled, true);
    assert.equal(h.button('Yes, it’s on').disabled, true);
  }
});

test('one-switch hands over only the bundled Wafra Apple Pay v2 file this binary names', async () => {
  for (const oneSwitchFile of [V1_FILE, 'file:///private/Wafra%20Apple%20Pay%20v2.shortcut', V2_LINK, 'file:///app/WafraLiveCaptureResources.bundle/Wafra%20Apple%20Pay%20v2.shortcut?x=1']) {
    for (const label of ['Open Shortcuts', 'Add it another way']) {
      const h = await screen({ enabled: true, oneSwitch: true, oneSwitchFile });
      h.button(label).onPress(); await h.flush();
      assert.equal(h.timeline.length, 0, `${oneSwitchFile}: no attempt, no marker, nothing opened or shared`);
      assert.equal(h.marked(), false);
      assert.match(h.text(), /Could not complete this step/);
    }
  }
});

test('one-switch: a link that cannot be opened falls back to the bundled file, and a failed share runs nothing later', async () => {
  const h = await screen({ enabled: true, oneSwitch: true });
  h.refuseOpening(url => url.startsWith('https://'));
  h.button('Open Shortcuts').onPress(); await h.flush();
  assert.equal(h.timeline.join('\n'), ['event:future-shortcut-install-started', `save:${V2_MARKER}`, `share:${V2_FILE}`].join('\n'));
  assert.equal(h.button('Add it another way'), undefined, 'the file is the route for the rest of this visit');
  assert.match(h.text(), /Choose Shortcuts in the share sheet/);
  await h.leaveAndReturn();
  assert.equal(h.checks().join(), 'Wafra Apple Pay v2', 'the hand-over through the share sheet is watched as usual');

  const failed = await screen({ enabled: true, oneSwitch: true });
  failed.refuseOpening(url => url.startsWith('https://'));
  failed.failNextShare();
  failed.button('Open Shortcuts').onPress(); await failed.flush();
  assert.match(failed.text(), /Could not complete this step/);
  await failed.leaveAndReturn();
  assert.equal(failed.checks().length, 0, 'nothing was handed over');
});

test('one-switch: a return that arrives before the link call has settled still runs the check, once', async () => {
  const h = await screen({ enabled: true, oneSwitch: true });
  const settle = h.holdOpen();
  h.button('Open Shortcuts').onPress(); await h.flush();
  assert.equal(h.urls.join(), V2_LINK);
  await h.leaveAndReturn(); // Shortcuts took over before the call came back
  assert.equal(h.checks().length, 0, 'the open operation is not interrupted');
  settle(); await h.flush();
  assert.equal(h.checks().join(), 'Wafra Apple Pay v2', 'and the check is not lost');
  await h.leaveAndReturn();
  assert.equal(h.checks().length, 1);
});

test('with Apple’s link switched off, one-switch hands over the bundled file and offers no other way', async () => {
  const h = await screen({ enabled: true, oneSwitch: true, linkFirst: false });
  assert.match(h.text(), /Choose Shortcuts in the share sheet, then Add Shortcut, tap the arrow beside “When Any Card is tapped”/);
  assert.equal(h.button('Open Shortcuts'), undefined);
  assert.equal(h.button('Add it another way'), undefined);
  h.button('Add Apple Pay Shortcut').onPress(); await h.flush();
  assert.equal(h.timeline.join('\n'), ['event:future-shortcut-install-started', `save:${V2_MARKER}`, `share:${V2_FILE}`].join('\n'));
  await h.leaveAndReturn();
  assert.equal(h.checks().join(), 'Wafra Apple Pay v2');
});

test('one-switch starts at “add”: an older Shortcut that was added and checked says nothing about Wafra Apple Pay v2', async () => {
  // Wafra Apple Pay v1 was added and its check passed, but no automation was ever confirmed.
  const h = await screen({ enabled: true, oneSwitch: true, installed: true, proof: Date.now() - 60 * 1000 });
  assert.equal(h.saved().futureShortcutConfirmed, true);
  assert.match(h.text(), /Installation has not been confirmed/);
  assert.match(h.text(), /No Apple Pay permission check received yet/);
  assert.ok(walk(h.tree().props.children).some(node => node.props?.accessibilityLabel === 'Step 1'), 'step 1 is not shown as done');
  assert.equal(h.button('I added the Shortcut').disabled, true, 'only once this iPhone has been handed v2');
  assert.equal(h.button('Run permission check').disabled, true);
  assert.equal(h.button('Show me the switch').disabled, true);
  assert.equal(h.button('Yes, it’s on').disabled, true, 'the v1 check never confirms the v2 automation');
  // Even if the confirmation were reached, it is refused.
  h.button('Yes, it’s on').onPress(); await h.flush();
  assert.equal(h.events.some(e => e.type === 'future-automation-confirmed'), false);
  assert.match(h.text(), /Confirm the Shortcut is installed and run its permission check/);

  h.button('Open Shortcuts').onPress(); await h.flush();
  assert.equal(h.marked(), true);
  assert.equal(h.saved().futureShortcutConfirmed, false, 'a new attempt: the older "added" is not carried over');
  assert.equal(h.button('I added the Shortcut').disabled, false, 'the owner can say so from here on');
  assert.equal(h.button('Show me the switch').disabled, false);
  await h.leaveAndReturn();
  assert.equal(h.checks().join(), 'Wafra Apple Pay v2');
  await h.foreground();
  assert.equal(h.button('Yes, it’s on').disabled, true, 'the older check does not answer for this attempt');
  await h.foreground({ applePaySetupProofAt: h.now() });
  assert.equal(h.button('Yes, it’s on').disabled, false);
});

test('an iPhone whose Apple Pay automation was already confirmed keeps Wafra Apple Pay v1 and its written steps on iOS 27', async () => {
  const recorded = applePayProgress({ futureShortcutConfirmed: true, futureAutomationConfirmed: true, futureStatus: 'complete' });
  // Parked behind a finished bank-text setup, the Apple Pay automation is in Shortcuts all the same.
  const parked = { version: 1, activeSection: 'future', futureShortcutConfirmed: true, futureShortcutVersion: 3, futureAutomationConfirmed: true,
    futureStatus: 'complete', parkedSources: { 'apple-pay': { shortcutConfirmed: true, automationConfirmed: true } },
    historyShortcutConfirmed: false, historyStatus: 'not-started', returnToOnboarding: false };
  for (const saved of [recorded, parked]) {
    const h = await screen({ enabled: true, oneSwitch: true, saved, proof: Date.now() });
    assert.match(h.text(), /Automation confirmed by you/);
    assert.match(h.text(), /Create a Wallet automation/);
    assert.match(h.text(), /Open Wafra Apple Pay v1 in the Shortcuts editor\. In its Automation section, add a Transaction trigger\./);
    assert.doesNotMatch(h.text(), /Is Automation on\?|When Any Card is tapped/);
    for (const label of ['Yes, it’s on', 'Show me the switch', 'Add it another way']) assert.equal(h.button(label), undefined, label);
    assert.ok(h.button('I saved the Apple Pay automation'));
    assert.equal(guides(h), 1, 'the guide still fits the setup this iPhone has');
    h.button('Run permission check').onPress(); await h.flush();
    assert.equal(h.checks().join(), 'Wafra Apple Pay v1');
    h.button('Add Apple Pay Shortcut').onPress(); await h.flush();
    assert.equal(h.shares.length, 1);
    assert.equal(h.shares[0].uri, V1_FILE);
    assert.equal(h.marked(), false, 'adding v1 again never starts one-switch');
    assert.equal(h.urls.includes(V2_LINK), false);
    h.button('Open Shortcuts').onPress(); await h.flush();
    assert.equal(h.urls.at(-1), 'shortcuts://');
  }
});

test('before iOS 27, and on a binary without the one-switch Shortcut, nothing changes and the marker is never read', async () => {
  for (const options of [{ version: '26.6', oneSwitch: true, marker: true }, { version: '17.0', oneSwitch: true, marker: true }, { version: '27.0', marker: true }]) {
    const h = await screen({ enabled: true, ...options });
    assert.equal(h.storageReads(), 0, JSON.stringify(options));
    assert.match(h.text(), /Choose Shortcuts in the share sheet, then Add Shortcut\. If it says you already have it, tap Cancel/);
    assert.match(h.text(), options.version === '27.0' ? /Shortcuts editor/ : /Automation, then \+\. Choose Wallet/);
    assert.doesNotMatch(h.text(), /Is Automation on\?|When Any Card is tapped/);
    assert.equal(h.button('Add it another way'), undefined);
    assert.equal(h.button('I added the Shortcut').disabled, false);
    h.button('Add Apple Pay Shortcut').onPress(); await h.flush();
    assert.equal(h.timeline.join('\n'), ['event:future-shortcut-install-started', `share:${V1_FILE}`].join('\n'));
    await h.leaveAndReturn();
    assert.equal(h.checks().join(), 'Wafra Apple Pay v1');
    assert.equal(h.storageReads(), 0);
    assert.ok(h.button('I saved the Apple Pay automation'));
    assert.equal(h.button('Yes, it’s on'), undefined);
  }
});

test('once this iPhone started one-switch it stays on it; an unreadable marker falls back to what the saved setup implies', async () => {
  const done = applePayProgress({ futureShortcutConfirmed: true, futureAutomationConfirmed: true, futureStatus: 'complete' });
  const h = await screen({ enabled: true, oneSwitch: true, marker: true, saved: done, proof: Date.now() });
  assert.match(h.text(), /Is Automation on\?/);
  assert.match(h.text(), /Automation is on, confirmed by you/);
  assert.equal(h.button('I saved the Apple Pay automation'), undefined);
  assert.equal(h.button('Yes, it’s on').disabled, false);
  assert.equal(guides(h), 0);
  h.button('Run permission check').onPress(); await h.flush();
  assert.equal(h.checks().join(), 'Wafra Apple Pay v2');
  // Known once, it is not asked again: a store that starts failing changes nothing.
  const reads = h.storageReads();
  h.failReads();
  await h.foreground();
  assert.equal(h.storageReads(), reads);
  assert.match(h.text(), /Is Automation on\?/);

  // Never readable is "not known". A confirmed automation then keeps the older setup on screen...
  const unknown = await screen({ enabled: true, oneSwitch: true, marker: true, storageLocked: true, saved: done, proof: Date.now() });
  assert.doesNotMatch(unknown.text(), /Is Automation on\?/);
  assert.ok(unknown.button('I saved the Apple Pay automation'));
  // ...and an unconfirmed one starts one-switch at "add" again.
  const again = await screen({ enabled: true, oneSwitch: true, marker: true, storageLocked: true, installed: true, proof: Date.now() });
  assert.match(again.text(), /Is Automation on\?/);
  assert.equal(again.button('I added the Shortcut').disabled, true);
  assert.equal(again.button('Yes, it’s on').disabled, true);
});

test('erasing Wafra’s data forgets which Shortcut this iPhone has, also on a screen that is already open', async () => {
  const h = await screen({ enabled: true, oneSwitch: true, marker: true, installed: true, proof: Date.now() });
  assert.equal(h.button('Yes, it’s on').disabled, false);
  h.eraseMarker(); h.replaceLedger(); await h.flush();
  assert.equal(h.button('Yes, it’s on').disabled, true, 'setup starts at "add" again');
  assert.equal(h.button('I added the Shortcut').disabled, true);
});

test('the manual fallback is unchanged on a one-switch iPhone', async () => {
  const h = await screen({ enabled: true, oneSwitch: true });
  h.button('Set up the action manually').onPress(); await h.flush();
  assert.match(h.text(), /Keep the whole currency amount/);
  assert.match(h.text(), /Create a Wallet automation/);
  assert.doesNotMatch(h.text(), /Is Automation on\?|When Any Card is tapped/);
  for (const label of ['Yes, it’s on', 'Show me the switch', 'Add it another way', 'Add Apple Pay Shortcut', 'Run permission check']) {
    assert.equal(h.button(label), undefined, label);
  }
  assert.ok(h.button('I saved the Apple Pay automation'));
  assert.equal(h.button('I added the Shortcut').disabled, false, 'the installation confirmation the manual steps point to');
  h.button('Open Shortcuts').onPress(); await h.flush();
  assert.equal(h.urls.join(), 'shortcuts://');
  assert.equal(h.marked(), false);
  assert.equal(h.timeline.some(step => step.startsWith('save:') || step.startsWith('share:')), false);
});

test('“Show me the switch” opens Wafra Apple Pay v2 itself, falls back to Shortcuts, and cancels the automatic check', async () => {
  const h = await screen({ enabled: true, oneSwitch: true });
  h.button('Open Shortcuts').onPress(); await h.flush();
  h.button('Show me the switch').onPress(); await h.flush(); // Wafra leaves because of this tap
  assert.equal(h.urls.at(-1), 'shortcuts://open-shortcut?name=Wafra%20Apple%20Pay%20v2');
  await h.leaveAndReturn();
  assert.equal(h.checks().length, 0, 'no permission check follows another button');

  const refused = await screen({ enabled: true, oneSwitch: true, marker: true });
  refused.refuseOpening(url => url.startsWith('shortcuts://open-shortcut'));
  refused.button('Show me the switch').onPress(); await refused.flush();
  assert.equal(refused.urls.join(), 'shortcuts://', 'Shortcuts itself when that page is refused');

  const missing = await screen({ enabled: true, oneSwitch: true, marker: true });
  missing.refuseOpening(() => true);
  missing.button('Show me the switch').onPress(); await missing.flush();
  assert.equal(missing.urls.length, 0);
  assert.match(missing.text(), /Could not open or share the Shortcut/);
});

test('the permission check runs only the two Shortcuts this binary ships, by exact name', () => {
  assert.equal(checkedName(helper.iosApplePayCheckUrl(true)), 'Wafra Apple Pay v1', 'without a name, Wafra Apple Pay v1 as before');
  assert.equal(checkedName(helper.iosApplePayCheckUrl(false, 'Wafra Apple Pay v1')), 'Wafra Apple Pay v1');
  const v2 = new URL(helper.iosApplePayCheckUrl(true, 'Wafra Apple Pay v2'));
  assert.equal(v2.searchParams.get('name'), 'Wafra Apple Pay v2');
  assert.equal(v2.searchParams.has('input'), false, 'the no-input run records the setup proof and stops');
  assert.equal(v2.searchParams.has('text'), false);
  assert.equal(v2.searchParams.get('x-success'), 'wafra://ios-apple-pay-setup?shortcutResult=success&fromOnboarding=1');
  assert.equal(new URL(helper.iosApplePayCheckUrl(false, 'Wafra Apple Pay v2')).searchParams.get('x-error'),
    'wafra://ios-apple-pay-setup?shortcutResult=error');
  for (const name of ['Wafra Apple Pay v3', 'Wafra Apple Pay v2&input=text', 'wafra apple pay v2', ' Wafra Apple Pay v2', 'Wafra Capture v4', '', null, 2]) {
    assert.throws(() => helper.iosApplePayCheckUrl(true, name), /invalid_apple_pay_shortcut_name/,
      `only names this binary ships are run: ${JSON.stringify(name)}`);
  }
});

test('a bundled Apple Pay file is accepted only under its own name', () => {
  assert.equal(helper.isBundledApplePayShortcutUri(V1_FILE), true);
  assert.equal(helper.isBundledApplePayShortcutUri(V1_FILE, 'Wafra Apple Pay v1'), true);
  assert.equal(helper.isBundledApplePayShortcutUri(V2_FILE, 'Wafra Apple Pay v2'), true);
  assert.equal(helper.isBundledApplePayShortcutUri(V2_FILE), false, 'v2 is never taken for v1');
  assert.equal(helper.isBundledApplePayShortcutUri(V1_FILE, 'Wafra Apple Pay v2'), false, 'nor v1 for v2');
  for (const value of [V2_LINK, 'file:///private/Wafra%20Apple%20Pay%20v2.shortcut', `${V2_FILE}?x=1`, `${V2_FILE}#x`, 'file://host/app/WafraLiveCaptureResources.bundle/Wafra%20Apple%20Pay%20v2.shortcut', 'not a url']) {
    assert.equal(helper.isBundledApplePayShortcutUri(value, 'Wafra Apple Pay v2'), false, value);
  }
  for (const name of ['Wafra Apple Pay v3', 'Wafra Capture v4', '']) {
    assert.equal(helper.isBundledApplePayShortcutUri(`file:///app/WafraLiveCaptureResources.bundle/${encodeURIComponent(name)}.shortcut`, name), false,
      `a name this binary does not ship: ${JSON.stringify(name)}`);
  }
});

test('Apple Pay one-switch follows the bank-text rule: iOS 27, the bundled Shortcut, and no automation confirmed for the older one', () => {
  const resolve = input => helper.resolveIosApplePayOneSwitch({
    osVersion: '27.0.1', shortcutBundled: true, installed: false, olderAutomationConfirmed: false, ...input });
  assert.equal(resolve({}), true, 'a fresh iOS 27 setup, or an older Shortcut that never got its automation');
  assert.equal(resolve({ olderAutomationConfirmed: true }), false,
    'that hand-built automation still runs after the iOS 27 upgrade; adding v2 beside it would run both');
  assert.equal(resolve({ olderAutomationConfirmed: true, installed: true }), true,
    'the saved marker decides once this iPhone started one-switch');
  assert.equal(resolve({ osVersion: '26.6.2', installed: true }), false, 'a marker never enables it below iOS 27');
  assert.equal(resolve({ shortcutBundled: false, installed: true }), false, 'nor on a binary without the file');
  assert.equal(resolve({ shortcutBundled: 'yes' }), false, 'only a real true counts as bundled');
  for (const osVersion of ['27', '27.0.1', 28, '31.4', '26.9', '17.0', 26, '', 'x', null, undefined, {}]) {
    for (const shortcutBundled of [true, false]) for (const installed of [true, false]) for (const olderAutomationConfirmed of [true, false]) {
      const input = { osVersion, shortcutBundled, installed, olderAutomationConfirmed };
      assert.equal(helper.resolveIosApplePayOneSwitch(input), availability.resolveIosOneSwitchCapture(input), JSON.stringify(input));
    }
  }
});

test('the Apple Pay marker is one fixed key of its own, tolerates a failing store on read and holds nothing else', async () => {
  const values = new Map();
  const storage = {
    async getItem(key) { return values.get(key) ?? null; },
    async setItem(key, value) { values.set(key, value); },
    async removeItem(key) { values.delete(key); },
  };
  assert.equal(helper.IOS_APPLE_PAY_ONE_SWITCH_INSTALLED_KEY, V2_MARKER);
  assert.notEqual(helper.IOS_APPLE_PAY_ONE_SWITCH_INSTALLED_KEY, availability.IOS_ONE_SWITCH_INSTALLED_KEY,
    'bank texts and Apple Pay are set up separately');
  assert.equal(await helper.readIosApplePayOneSwitchInstalled(storage), false);
  await helper.markIosApplePayOneSwitchInstalled(storage);
  assert.equal(JSON.stringify([...values]), JSON.stringify([[V2_MARKER, '1']]));
  assert.equal(await helper.readIosApplePayOneSwitchInstalled(storage), true);
  assert.equal(await availability.readIosOneSwitchInstalled(storage), false, 'it says nothing about the bank-text Shortcut');
  await helper.clearIosApplePayOneSwitchInstalled(storage);
  assert.equal(values.size, 0);
  assert.equal(await helper.readIosApplePayOneSwitchInstalled({ async getItem() { throw new Error('locked'); } }), false,
    'an unreadable store means "not known", never a crash in setup');
  values.set(V2_MARKER, 'true');
  assert.equal(await helper.readIosApplePayOneSwitchInstalled(storage), false, 'only the exact marker counts');
  await assert.rejects(() => helper.markIosApplePayOneSwitchInstalled({ async setItem() { throw new Error('storage full'); } }), /storage full/,
    'a failed save reaches the caller, which then hands nothing over');
});

test('one-switch copy names the trigger and the switch in English and Arabic, and says only what the screen does next', () => {
  const en = helper.iosApplePayCopy('en'), ar = helper.iosApplePayCopy('ar');
  assert.equal(en.oneSwitchAddHelp, 'Tap the button, then Add Shortcut, tap the arrow beside “When Any Card is tapped” and turn on Automation. If it says you already have it, tap Cancel: yours is kept. Then come back to Wafra: it runs the check below by itself.');
  assert.equal(en.oneSwitchAddFileHelp, 'Choose Shortcuts in the share sheet, then Add Shortcut, tap the arrow beside “When Any Card is tapped” and turn on Automation. If it says you already have it, tap Cancel: yours is kept. Then come back to Wafra: it runs the check below by itself.');
  // One-switch has its own wording wherever the older lines describe an automation the owner built.
  assert.equal(en.oneSwitchConfirmed, 'Automation is on, confirmed by you');
  assert.match(en.oneSwitchPrivacy, /Wafra cannot see or switch the Automation for you/);
  assert.doesNotMatch(en.oneSwitchPrivacy, /create the card automation/);
  assert.match(en.oneSwitchIncomplete, /delete Wafra Apple Pay v2 in Shortcuts and add it again here/);
  assert.doesNotMatch(en.oneSwitchIncomplete, /Shortcut Input/);
  assert.match(en.oneSwitchFailed, /If it has two, keep one and delete the other/);
  for (const key of ['oneSwitchConfirmed', 'oneSwitchPrivacy', 'oneSwitchIncomplete', 'oneSwitchFailed']) {
    assert.ok(typeof ar[key] === 'string' && ar[key].length > 10 && ar[key] !== en[key], `${key} has Arabic copy`);
  }
  assert.equal(ar.confirmed, 'الأتمتة مؤكَّدة منك', 'Arabic says confirmed, not saved');
  assert.equal(en.oneSwitchAdd, 'Open Shortcuts');
  assert.equal(en.oneSwitchUseFile, 'Add it another way');
  assert.equal(en.oneSwitchTitle, 'Is Automation on?');
  assert.equal(en.oneSwitchBody, 'Open Wafra Apple Pay v2 and tap the arrow beside “When Any Card is tapped”. The Automation switch is there.');
  assert.equal(en.oneSwitchOpen, 'Show me the switch');
  assert.equal(en.oneSwitchConfirm, 'Yes, it’s on');
  assert.ok(en.oneSwitchBody.includes(helper.IOS_APPLE_PAY_ONE_SWITCH_SHORTCUT_NAME), 'the Shortcut is named as it is installed');
  const noBreakSpace = String.fromCharCode(0xa0);
  assert.ok(ar.oneSwitchBody.includes(`Wafra Apple${noBreakSpace}Pay v2`), 'named in Arabic too, with Apple Pay kept on one line');
  for (const key of ['oneSwitchAddHelp', 'oneSwitchAddFileHelp', 'oneSwitchAdd', 'oneSwitchUseFile', 'oneSwitchTitle', 'oneSwitchBody', 'oneSwitchOpen', 'oneSwitchConfirm']) {
    assert.match(ar[key], /\p{Script=Arabic}/u, key);
    assert.notEqual(ar[key], en[key], key);
    assert.equal(ar[key].includes('Apple Pay'), false, `${key}: Apple Pay is not broken across lines in Arabic`);
    // These lines say what to do in Shortcuts. What is captured stays where it is stated: Apple Pay taps.
    assert.doesNotMatch(en[key], /purchase|bank|every|\ball\b/i, key);
    assert.doesNotMatch(ar[key], /مشتريات|جميع|بنك/, key);
    // Shortcuts' Replace leaves two same-named copies; never advise it.
    assert.doesNotMatch(`${en[key]} ${ar[key]}`, /Replace|استبدل/, key);
  }
  for (const key of ['oneSwitchAddHelp', 'oneSwitchAddFileHelp', 'oneSwitchBody']) {
    assert.ok(en[key].includes('“When Any Card is tapped”'), key);
    assert.ok(ar[key].includes('«عند الضغط على أي بطاقة»'), key);
  }
  assert.equal(helper.IOS_APPLE_PAY_ONE_SWITCH_SHORTCUT_LINK, V2_LINK);
  assert.match(helper.IOS_APPLE_PAY_ONE_SWITCH_SHORTCUT_LINK, /^https:\/\/www\.icloud\.com\/shortcuts\/[0-9a-f]{32}$/);
});

// ── Review 2026-12-05: re-adding, an automation that already works, and stale ticks ──
test('adding Wafra Apple Pay v2 again asks about the switch again: the new copy arrives with Automation off', async () => {
  const done = applePayProgress({ futureShortcutConfirmed: true, futureAutomationConfirmed: true, futureStatus: 'complete' });
  const h = await screen({ enabled: true, oneSwitch: true, marker: true, saved: done, proof: Date.now() });
  assert.match(h.text(), /Automation is on, confirmed by you/);
  h.button('Open Shortcuts').onPress(); await h.flush();
  assert.equal(h.saved().futureAutomationRelink, true, 'the earlier yes was for the copy being replaced');
  assert.equal(h.saved().futureAutomationConfirmed, true, 'Home keeps what it showed until the new check passes');
  assert.doesNotMatch(h.text(), /Automation is on, confirmed by you/);
  assert.equal(h.button('Yes, it’s on').disabled, true, 'not before this copy passed its check');
  // The new copy passes its check: the screen asks about the switch, and the owner's yes settles it.
  await h.foreground({ applePaySetupProofAt: h.now() + 1000 });
  assert.equal(h.saved().futureShortcutConfirmed, true);
  assert.doesNotMatch(h.text(), /Automation is on, confirmed by you/, 'still asking');
  assert.equal(h.button('Yes, it’s on').disabled, false);
  h.button('Yes, it’s on').onPress(); await h.flush();
  assert.equal(h.saved().futureAutomationRelink, undefined);
  assert.equal(h.saved().futureAutomationConfirmed, true);
  // The helper reads the same saved fields.
  const active = { enabled: true, entitled: true, applePaySetupProofAt: Date.now() };
  assert.equal(helper.resolveApplePaySetupState(active, { ...done, futureAutomationRelink: true }).confirmed, false);
  assert.equal(helper.resolveApplePaySetupState(active, done).confirmed, true);
});

test('adding the older Wafra Apple Pay v1 again never asks about a switch it does not have', async () => {
  const done = applePayProgress({ futureShortcutConfirmed: true, futureAutomationConfirmed: true, futureStatus: 'complete' });
  const h = await screen({ enabled: true, saved: done, proof: Date.now() });
  h.button('Add Apple Pay Shortcut').onPress(); await h.flush();
  assert.equal(h.saved().futureAutomationRelink, undefined);
  assert.match(h.text(), /Automation confirmed by you/);
});

test('an Apple Pay purchase that already reached this iPhone means an automation exists: it is not sent to the new Shortcut', async () => {
  // v1 added and checked, the automation built in Shortcuts, "I saved the automation" never tapped.
  const h = await screen({ enabled: true, oneSwitch: true, installed: true, proof: Date.now(), received: Date.now() - DAY });
  assert.ok(h.button('Add Apple Pay Shortcut'), 'the Shortcut this iPhone already uses');
  assert.equal(h.button('Add it another way'), undefined, 'adding the new one beside it would run both on every tap');
  assert.doesNotMatch(h.text(), /When Any Card is tapped/);
  assert.ok(h.button('I saved the Apple Pay automation'));
  assert.equal(h.button('I saved the Apple Pay automation').disabled, false);
  assert.equal(h.button('Yes, it’s on'), undefined);
  assert.equal(h.storageReads() <= 1, true);
  // The rule itself.
  const rule = extra => helper.resolveIosApplePayOneSwitch({ osVersion: '27.0', shortcutBundled: true, installed: false,
    olderAutomationConfirmed: false, ...extra });
  assert.equal(rule({}), true, 'nothing set up yet: one switch');
  assert.equal(rule({ olderAutomationDelivered: true }), false);
  assert.equal(rule({ olderAutomationConfirmed: true }), false);
  assert.equal(rule({ olderAutomationDelivered: true, installed: true }), true, 'an iPhone that started one-switch stays on it');
  // With no purchase received and nothing confirmed, an added and tested v1 alone still moves to one-switch.
  const fresh = await screen({ enabled: true, oneSwitch: true, installed: true, proof: Date.now() });
  assert.ok(fresh.button('Add it another way'));
  assert.match(fresh.text(), /When Any Card is tapped/);
});

test('while the new Shortcut is being handed over, the older one\'s "added" and "checked" are not shown as its own', async () => {
  // v1 was added and checked on this iPhone; no automation, no purchase yet.
  const h = await screen({ enabled: true, oneSwitch: true, installed: true, proof: Date.now() - DAY, linkFirst: false });
  const release = h.holdShare();
  // With Apple's link switched off in this build, the one button hands over the bundled file.
  assert.match(h.text(), /Choose Shortcuts in the share sheet, then Add Shortcut, tap the arrow beside “When Any Card is tapped”/);
  h.button('Add Apple Pay Shortcut').onPress(); await h.flush();
  assert.equal(h.shares.length, 1, 'the share sheet is open');
  // The share sheet is still open: the screen underneath must describe the new attempt.
  assert.equal(h.marked(), true);
  assert.doesNotMatch(h.text(), /Shortcut marked as added/);
  assert.doesNotMatch(h.text(), /Permission check received/);
  assert.equal(h.saved().futureShortcutConfirmed, false);
  release(); await h.flush();
  assert.doesNotMatch(h.text(), /Shortcut marked as added/);
});

test('a check that fails on the one-switch Shortcut says what to do about a missing or doubled copy', async () => {
  const h = await screen({ enabled: true, oneSwitch: true, marker: true, shortcutResult: 'error',
    saved: applePayProgress({ futureShortcutConfirmed: true }) });
  assert.match(h.text(), /If Shortcuts has no Wafra Apple Pay v2, add it above\. If it has two, keep one and delete the other/);
  const older = await screen({ enabled: true, installed: true, shortcutResult: 'error' });
  assert.doesNotMatch(older.text(), /Wafra Apple Pay v2/);
});
