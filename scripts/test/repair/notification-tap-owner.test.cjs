'use strict';
// The one component that opens the page a tapped notification is about, run
// with real React (react-test-renderer), the real inbox, mapping and app
// router. The phone, the lock, the ledger and the navigator are stand-ins the
// test moves by hand. That a phone delivers the tap still needs a phone.
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const React = require('react');
const TestRenderer = require('react-test-renderer');
const load = require('./load-typescript.cjs');

const root = path.resolve(__dirname, '../../..');
const src = (file) => path.join(root, 'src', file);
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const { act } = React;
const taps = load(src('lib/notification-tap.ts'));
const mounted = new Set();
test.afterEach(() => { for (const renderer of mounted) act(() => { renderer.unmount(); }); mounted.clear(); });

const CARD = 'acc-1766400000000-3-k9x2';
const MARK = '7f0e6f0a-6f43-4a3e-9a57-0b8a54a0c111';
const link = (place = 'transactions', mark = MARK) => `wafra://open?to=${place}&tap=${mark}`;
const response = (data, { identifier = 'wafra-reminder-1', date = 1_766_422_800, action = 'expo.modules.notifications.actions.DEFAULT' } = {}) =>
  ({ actionIdentifier: action, notification: { date, request: { identifier, content: { data } } } });

/** One run of the app. `disk` outlives it, as a phone's storage does. */
function run({ os = 'ios', last = null, startedBy = null, disk = new Map() } = {}) {
  const phone = { last, cleared: 0, listeners: new Set(), subscribed: 0, askedForLink: 0 };
  const now = { hydrated: false, onboarded: false, recovering: false, unlocked: true, active: true, pages: false, tabsInFront: true, page: 'settings', clock: 5_000_000,
    accounts: [{ id: CARD }, { id: 'acc-bank' }] };
  const moves = [];
  const navigatorListeners = new Set();
  const navigation = {
    isReady: () => true,
    getRootState: () => ({ index: 0, routes: [{ name: '__root',
      state: now.pages ? { index: 0, routes: [{ name: now.tabsInFront ? '(tabs)' : now.page }] } : undefined }] }),
    addListener: (event, listener) => {
      assert.equal(event, 'state');
      navigatorListeners.add(listener);
      return () => navigatorListeners.delete(listener);
    },
  };
  const expoRouter = {
    useNavigationContainerRef: () => navigation,
    useRouter: () => router,
  };
  const move = (how) => (href, options) => { moves.push({ how, href, single: typeof options?.dangerouslySingular === 'function' }); };
  const router = { push: move('push'), navigate: move('navigate'), dismissTo: move('dismissTo') };
  const inbox = load(src('lib/notification-tap-inbox.ts'), {
    '@react-native-async-storage/async-storage': { __esModule: true, default: {
      getItem: async (key) => disk.get(key) ?? null, setItem: async (key, value) => { disk.set(key, value); },
    } },
    '@/lib/notification-tap': taps,
  });
  const { NotificationTapOwner } = load(src('components/notification-tap-owner.tsx'), {
    react: React,
    'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { Platform: { OS: os }, Linking: { getInitialURL: async () => { phone.askedForLink += 1; return startedBy; } } },
    'expo-notifications': {
      DEFAULT_ACTION_IDENTIFIER: 'expo.modules.notifications.actions.DEFAULT',
      addNotificationResponseReceivedListener: (listener) => {
        phone.subscribed += 1;
        phone.listeners.add(listener);
        return { remove: () => phone.listeners.delete(listener) };
      },
      getLastNotificationResponse: () => phone.last,
      clearLastNotificationResponse: () => { phone.cleared += 1; phone.last = null; },
    },
    'expo-router': expoRouter,
    '@/components/lock-gate': { usePrivacyGateCleared: () => now.unlocked },
    '@/hooks/use-app-active': { useAppActive: () => now.active },
    '@/hooks/use-app-router': load(src('hooks/use-app-router.ts'), {
      react: React, 'expo-router': expoRouter, '@/lib/navigation-identity': load(src('lib/navigation-identity.ts')),
    }),
    '@/lib/notification-tap': taps,
    '@/lib/notification-tap-inbox': inbox,
    '@/lib/period-context': { usePeriod: () => ({ resetPeriod }) },
    '@/lib/store': {
      useStoreSelector: (selector) => selector({ state: { hydrated: now.hydrated, onboarded: now.onboarded }, hydrationFailed: now.recovering }),
      useStoreActions: () => actions,
    },
  }, { Date: { now: () => now.clock } });
  const actions = { getStateSnapshot: () => ({ accounts: now.accounts }) };
  const resetPeriod = () => { moves.push('current period'); };

  let renderer = null;
  const settle = () => act(async () => { for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setImmediate(resolve)); });
  const app = {
    phone, now, moves, inbox, disk, navigatorListeners,
    pages: () => moves.filter((entry) => entry.href).map((entry) => entry.href),
    mount: async () => {
      await act(async () => { renderer = TestRenderer.create(React.createElement(NotificationTapOwner)); });
      mounted.add(renderer);
      await settle();
    },
    unmount: () => { act(() => { renderer.unmount(); }); mounted.delete(renderer); },
    /** Something the app itself noticed: the ledger, the lock, the foreground. */
    change: async (patch) => {
      Object.assign(now, patch);
      await act(async () => { renderer.update(React.createElement(NotificationTapOwner)); });
      await settle();
    },
    /** The navigator mounted or moved. */
    navigated: async (patch = {}) => {
      Object.assign(now, patch);
      await act(async () => { for (const listener of [...navigatorListeners]) listener({ type: 'state' }); });
      await settle();
    },
    tap: async (tapped) => {
      phone.last = tapped;
      await act(async () => { for (const listener of [...phone.listeners]) listener(tapped); });
      await settle();
    },
  };
  return app;
}
const READY = { hydrated: true, onboarded: true, pages: true };

/* ── A tap that starts Wafra ─────────────────────────────────────────── */

test('iPhone: the tap that started Wafra opens its page once the ledger and the pages are there', async () => {
  const app = run({ last: response({ wafraOpen: 'card', wafraCard: CARD }) });
  await app.mount();
  assert.deepEqual(app.moves, [], 'nothing moves while the ledger loads');
  await app.change({ hydrated: true, onboarded: true });
  assert.deepEqual(app.moves, [], 'the pages mount after the ledger');
  await app.navigated({ pages: true });
  assert.deepEqual(app.moves, [{ how: 'push', href: `/cards?card=${CARD}`, single: true }]);
  await app.navigated();
  await app.change({});
  assert.equal(app.moves.length, 1, 'later navigation and updates do not open it again');
  assert.equal(app.phone.cleared, 1);
  assert.equal(app.phone.askedForLink, 0, 'an iPhone notification never comes as a link');
});

test('Android: a banner that started Wafra opens Transactions once, though the router reads the same link', async () => {
  const app = run({ os: 'android', startedBy: link() });
  await app.mount();
  await app.inbox.offerNotificationTap(taps.tapFromLink(link(), 5_000_000));
  await app.change(READY);
  assert.deepEqual(app.moves, ['current period', { how: 'push', href: '/transactions', single: true }]);
});

test('Android: rebuilding a closed app from the same link, or reloading it, opens nothing', async () => {
  const disk = new Map();
  const first = run({ os: 'android', startedBy: link(), disk });
  await first.mount();
  await first.change(READY);
  assert.equal(first.pages().length, 1);
  const rebuilt = run({ os: 'android', startedBy: link(), disk });
  await rebuilt.mount();
  await rebuilt.change(READY);
  assert.deepEqual(rebuilt.moves, []);
  const reminder = response({ wafraOpen: 'bills' }, { date: 1_766_422_800_000 });
  const tapped = run({ os: 'android', last: reminder, disk });
  await tapped.mount();
  await tapped.change(READY);
  assert.equal(tapped.pages().length, 1);
  const reloaded = run({ os: 'android', last: reminder, disk });
  await reloaded.mount();
  await reloaded.change(READY);
  assert.deepEqual(reloaded.moves, []);
});

/* ── A tap while Wafra runs ──────────────────────────────────────────── */

test('a tap while Wafra runs opens its page once, even when the phone reports it twice', async () => {
  const app = run();
  await app.mount();
  await app.change(READY);
  const tapped = response({ wafraOpen: 'review' });
  await app.tap(tapped);
  await app.tap(tapped);
  assert.deepEqual(app.moves, [{ how: 'push', href: '/review-alerts', single: true }]);
  // The same words another evening are another tap.
  await app.tap(response({ wafraOpen: 'review' }, { date: 1_766_509_200 }));
  assert.equal(app.pages().length, 2);
});

test('a bill opens the Bills tab that is already there; from another page, that page gives way', async () => {
  const app = run();
  await app.mount();
  await app.change(READY);
  await app.tap(response({ wafraOpen: 'bills' }));
  await app.navigated({ tabsInFront: false });
  await app.tap(response({ wafraOpen: 'bills' }, { date: 2 }));
  assert.deepEqual(app.moves.map(({ how, href }) => [how, href]),
    [['navigate', '/bills?view=upcoming'], ['dismissTo', '/bills?view=upcoming']]);
});

test('a bill reminder tapped over a half-filled form opens when the form is closed, and other pages open on top of it', async () => {
  const app = run();
  await app.mount();
  await app.change({ ...READY, tabsInFront: false, page: 'add-transaction' });
  await app.tap(response({ wafraOpen: 'bills' }));
  assert.deepEqual(app.moves, [], 'what was typed is still there');
  await app.navigated();
  assert.deepEqual(app.moves, []);
  await app.navigated({ tabsInFront: true });
  assert.deepEqual(app.moves.map(({ how, href }) => [how, href]), [['navigate', '/bills?view=upcoming']]);
  await app.navigated({ tabsInFront: false });
  await app.tap(response({ wafraOpen: 'transactions' }, { date: 2 }));
  assert.deepEqual(app.pages(), ['/bills?view=upcoming', '/transactions']);
  // Two minutes later nobody expects the tap to move them.
  await app.tap(response({ wafraOpen: 'bills' }, { date: 3 }));
  app.now.clock += taps.TAP_LIFETIME_MS + 1;
  await app.navigated({ tabsInFront: true });
  assert.equal(app.pages().length, 2);
});

test('payments are shown in the current period; other pages leave the chosen one alone', async () => {
  const app = run();
  await app.mount();
  await app.change(READY);
  const evening = new Date(2026, 11, 22, 21, 0).getTime();
  for (const [i, place] of ['today', 'transactions', 'bills', 'card', 'review', 'capture', 'pro'].entries()) {
    await app.tap(response({ wafraOpen: place }, { date: evening + i }));
  }
  // The evening summary opens the day it speaks of, whatever day it is opened on.
  assert.deepEqual(app.moves.map((entry) => entry.href ?? entry), ['current period', '/transactions?day=2026-12-22', 'current period', '/transactions',
    '/bills?view=upcoming', '/cards', '/review-alerts', '/settings?section=imports', '/pro']);
});

test('a card that is gone opens Cards', async () => {
  const app = run();
  await app.mount();
  await app.change({ ...READY, accounts: [{ id: 'acc-bank' }] });
  await app.tap(response({ wafraOpen: 'card', wafraCard: CARD }));
  assert.deepEqual(app.pages(), ['/cards']);
});

test('an older notification, a damaged one, or a dismissal only opens Wafra', async () => {
  const app = run();
  await app.mount();
  await app.change(READY);
  await app.tap(response({}));
  await app.tap(response(undefined, { date: 2 }));
  await app.tap(response({ wafraOpen: 'settings' }, { date: 3 }));
  await app.tap(response({ wafraOpen: 'bills' }, { date: 4, action: 'expo.modules.notifications.actions.DISMISSED' }));
  assert.deepEqual(app.moves, []);
});

/* ── Never past the lock ─────────────────────────────────────────────── */

test('a tap waits behind the lock and the privacy cover, and opens when they lift', async () => {
  const app = run();
  await app.mount();
  await app.change({ ...READY, unlocked: false, active: false });
  await app.tap(response({ wafraOpen: 'card', wafraCard: CARD }));
  assert.deepEqual(app.moves, []);
  await app.change({ active: true });
  assert.deepEqual(app.moves, [], 'in front, still locked');
  await app.navigated();
  assert.deepEqual(app.moves, []);
  await app.change({ unlocked: true });
  assert.deepEqual(app.pages(), [`/cards?card=${CARD}`]);
});

test('a tap left behind the lock is forgotten after two minutes', async () => {
  const app = run();
  await app.mount();
  await app.change({ ...READY, unlocked: false });
  await app.tap(response({ wafraOpen: 'pro' }));
  await app.change({ clock: app.now.clock + taps.TAP_LIFETIME_MS + 1 });
  await app.change({ unlocked: true });
  assert.deepEqual(app.moves, []);
  assert.equal(app.inbox.pendingNotificationTap(), null);
});

/* ── Set-up and recovery ─────────────────────────────────────────────── */

test('a tap during set-up does nothing, then or later', async () => {
  const app = run({ last: response({ wafraOpen: 'bills' }) });
  await app.mount();
  await app.change({ hydrated: true, onboarded: false, pages: true });
  await app.tap(response({ wafraOpen: 'review' }, { date: 2 }));
  assert.equal(app.inbox.pendingNotificationTap(), null);
  // The last set-up screens still cover the pages after `onboarded` is saved.
  app.inbox.setNotificationSetupShowing(true);
  await app.change({ onboarded: true });
  await app.tap(response({ wafraOpen: 'pro' }, { date: 3 }));
  app.inbox.setNotificationSetupShowing(false);
  await app.change({});
  await app.navigated();
  assert.deepEqual(app.moves, []);
  await app.tap(response({ wafraOpen: 'pro' }, { date: 4 }));
  assert.deepEqual(app.pages(), ['/pro'], 'set-up over: taps work');
});

test('a tap on the recovery screen does nothing, then or later', async () => {
  const app = run({ last: response({ wafraOpen: 'bills' }) });
  await app.mount();
  await app.change({ recovering: true });
  assert.equal(app.inbox.pendingNotificationTap(), null);
  await app.change({ recovering: false, ...READY });
  assert.deepEqual(app.moves, []);
});

/* ── Once mounted ────────────────────────────────────────────────────── */

test('changing the language rebuilds the pages without repeating the tap or keeping a second listener', async () => {
  const app = run({ os: 'android', startedBy: link(), last: response({ wafraOpen: 'bills' }, { date: 1_766_422_800_000 }) });
  await app.mount();
  await app.change(READY);
  const opened = app.moves.length;
  app.unmount();
  assert.equal(app.phone.listeners.size, 0);
  assert.equal(app.navigatorListeners.size, 0);
  await app.mount();
  assert.equal(app.phone.listeners.size, 1);
  assert.equal(app.moves.length, opened);
});

test('a phone that cannot say what was tapped does not stop Wafra', async () => {
  const app = run({ os: 'android' });
  Object.defineProperty(app.phone, 'last', { get() { throw new Error('unavailable'); }, set() {} });
  await app.mount();
  await app.change(READY);
  assert.deepEqual(app.moves, []);
});

test('the web build listens to nothing', async () => {
  const app = run({ os: 'web', last: response({ wafraOpen: 'bills' }), startedBy: link() });
  await app.mount();
  await app.change(READY);
  assert.deepEqual([app.phone.subscribed, app.phone.askedForLink, app.moves.length], [0, 0, 0]);
});

test('the owner is mounted once, inside the lock and outside the onboarding gate; the gate reports set-up', () => {
  const layout = read('src/components/app-root-layout.tsx');
  assert.equal((layout.match(/<NotificationTapOwner \/>/g) ?? []).length, 1);
  const order = ['<PeriodProvider>', '<LockGate>', '<NotificationTapOwner />', '<SuperwallOnboarding>', '<Pages />', '</LockGate>'].map((part) => layout.indexOf(part));
  assert.ok(order.every((at, i) => at > (order[i - 1] ?? -1)), String(order));
  const gate = read('src/components/onboarding-gate.tsx');
  assert.match(gate, /useEffect\(\(\) => \{\s*setNotificationSetupShowing\(showOverlay\);\s*return \(\) => setNotificationSetupShowing\(false\);\s*\}, \[showOverlay\]\);/);
});

test('the real gate reports set-up while its screens show, and no longer once they have left', async () => {
  const { gate, profile } = require('../ios-journey/onboarding-extreme-navigation.test.cjs');
  const setUp = await gate({ profile: profile('capture') });
  assert.equal(setUp.input.setupShowing, true, 'the last step covers the pages');
  await setUp.press('addByHand'); await setUp.press('continue'); await setUp.press('oneLastThing');
  assert.equal(setUp.input.setupShowing, true, 'so does the plan screen');
  setUp.byTestID('onboarding-paywall-free').props.onPress(); await setUp.flush();
  await setUp.advance(600);
  assert.equal(setUp.state.onboarded, true);
  assert.equal(setUp.input.setupShowing, false, 'the pages are uncovered');
  const returning = await gate({ ledger: { onboarded: true } });
  assert.equal(returning.input.setupShowing, false, 'an app that is already set up never reports it');
  returning.unmount(); setUp.unmount();
});
