'use strict';
// A render error used to end the app: nothing above the screens caught it, so
// React Native treated it as fatal (and the web export unmounted to a blank
// page). Both root layouts now wrap the app in a guard that shows a restart
// screen. What it draws depends on nothing of the app's own, because the
// store, the theme and the language providers are what may have thrown.
//
// The button restarts the app; nothing draws the app again in place. A first
// version did ("Try again"), and a review found that it brought the lock gate
// back already unlocked, so a locked ledger could be opened from the crash
// screen without Face ID, and that it left the old ledger provider's work
// running beside a new one. A second review found the same could still happen
// without the button: the router mounts a new root layout, and a new guard,
// when a navigation already on its way replaces the root route. A crash is
// therefore remembered for the whole JavaScript context.
//
// Seen in a web export on 2026-12-06: a screen made to throw showed the restart
// screen, the seeded export reported the error as an uncaught page error, and
// the button reloaded the page.
//
// Expo Router's route-level `ErrorBoundary` export is not used: the first
// attempt relied on it and was never exercised on the web, which has its own
// root layout file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load-typescript.cjs');

const root = path.resolve(__dirname, '../../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const jsx = (type, props) => ({ type, props: props ?? {} });
const walk = (node, out = []) => {
  if (Array.isArray(node)) { for (const child of node) walk(child, out); return out; }
  if (!node || typeof node !== 'object') return out;
  out.push(node);
  walk(node.props?.children, out);
  return out;
};
const text = (node) => walk(node).flatMap((n) => [n.props?.children].flat(Infinity)).filter((c) => typeof c === 'string').join(' ');
const flat = (style) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));

// The least of React a class boundary and one effect need.
class Component {
  constructor(props) { this.props = props; }
  setState(update) { this.state = { ...this.state, ...update }; }
}

const copyModule = load(path.join(root, 'src/lib/app-error-copy.ts'), {});

/** One load is one JavaScript context: its crash latch and restart clock start fresh. */
function boundary({ languageCode = 'en', scheme = 'light', locales, os = 'ios', reload, globals, real = false, announce, queued = true } = {}) {
  const reloads = [];
  const effects = [];
  const announcements = [];
  const queuedAnnouncements = [];
  const counted = [];
  const react = real
    ? require('react')
    : { __esModule: true, default: { Component, useEffect: (effect) => { effects.push(effect); } }, Component };
  const module = load(path.join(root, 'src/components/app-error-boundary.tsx'), {
    '@/lib/app-error-copy': copyModule,
    '@/lib/usage-faults': { noteErrorScreenShown: (...given) => { counted.push(given); } },
    expo: { reloadAppAsync: reload ?? (async (reason) => { reloads.push(reason); }) },
    react,
    'react/jsx-runtime': real ? require('react/jsx-runtime') : { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': {
      AccessibilityInfo: {
        announceForAccessibility: announce ?? ((words) => { announcements.push(words); }),
        // React Native has the queued form; react-native-web does not.
        ...(queued ? { announceForAccessibilityWithOptions: announce ?? ((words, options) => { queuedAnnouncements.push([words, { ...options }]); }) } : {}),
      },
      Platform: { OS: os },
      Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View', StyleSheet: { create: (styles) => styles },
      useColorScheme: () => scheme,
    },
    'expo-localization': { getLocales: locales ?? (() => [{ languageCode }]) },
  }, globals);
  return Object.assign(module, { reloads, effects, announcements, queuedAnnouncements, counted });
}

test('both root layouts put the whole app inside the guard', () => {
  const native = read('src/app/_layout.tsx');
  assert.match(native, /import \{ AppCrashGuard \} from '@\/components\/app-error-boundary';/);
  assert.match(native, /<AppCrashGuard>\s*<RootLayout \/>\s*<\/AppCrashGuard>/);
  assert.match(native, /export default function GuardedRootLayout\(\)/);
  // The web has its own root layout; a guard only in the other file never runs there.
  const web = read('src/app/_layout.web.tsx');
  assert.match(web, /import \{ AppCrashGuard \} from '@\/components\/app-error-boundary';/);
  assert.match(web, /return \(\s*<AppCrashGuard>[\s\S]*<AppRootLayout \/>[\s\S]*<\/AppCrashGuard>\s*\);/);
  assert.ok(web.indexOf('<AppCrashGuard>') < web.indexOf('isPublicMarketingPage ?'),
    'above the landing-page switch, or the reset address swaps the restart screen for the landing page');
});

test('it depends on nothing of the app: no store, theme, language or copy module', () => {
  const source = read('src/components/app-error-boundary.tsx');
  const imports = [...source.matchAll(/from '([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(imports.sort(), ['@/lib/app-error-copy', '@/lib/usage-faults', 'expo', 'expo-localization', 'react', 'react-native']);
  assert.doesNotMatch(source, /error\.message|error\.stack|console\./, 'the error text is neither shown nor logged');
  // Its words are the one thing it takes from the app, from a module that itself imports nothing.
  assert.doesNotMatch(read('src/lib/app-error-copy.ts'), /^import |require\(/m);
  // The counter is the other. It loads nothing until it is called, and then only the phone's own storage.
  const counter = read('src/lib/usage-faults.ts');
  assert.deepEqual([...counter.matchAll(/^import .*$/gm)].map(([line]) => line), ["import type { FaultCounter, FaultNotes } from '@/lib/usage-counts';"]);
  assert.deepEqual([...counter.matchAll(/require\('([^']+)'\)/g)].map((match) => match[1]), ['@react-native-async-storage/async-storage']);
});

test('a caught crash is counted, and nothing about it is handed over', () => {
  const module = boundary();
  const guard = new module.AppCrashGuard({ children: null });
  module.AppCrashGuard.getDerivedStateFromError(new Error('boom'));
  assert.deepEqual(module.counted, [], 'a render React threw away is not counted');
  guard.componentDidCatch(new Error('boom'));
  assert.deepEqual(module.counted, [[]], 'one mark, with no error, no words and no screen name');
});

test('the real counter marks the day once a start, and a disk that fails never reaches the screen', async () => {
  const start = (storage) => load(path.join(root, 'src/lib/usage-faults.ts'), { '@react-native-async-storage/async-storage': { default: storage } });
  const saved = new Map();
  const disk = {
    getItem: async (key) => saved.get(key) ?? null,
    setItem: async (key, value) => { saved.set(key, value); },
    removeItem: async (key) => { saved.delete(key); },
  };
  const first = start(disk);
  first.noteErrorScreenShown();
  first.noteErrorScreenShown(); // The router can mount a second guard; it is the same crash.
  const marks = Object.values(await first.readFaultNotes());
  assert.deepEqual(marks.map((mark) => ({ ...mark })), [{ error_screen_shown: 1 }]);
  const second = start(disk);
  second.noteErrorScreenShown();
  assert.deepEqual(Object.values(await second.readFaultNotes()).map((mark) => ({ ...mark })), [{ error_screen_shown: 2 }]);
  const refuses = async () => { throw new Error('disk full'); };
  const broken = start({ getItem: refuses, setItem: refuses, removeItem: refuses });
  assert.doesNotThrow(() => broken.noteErrorScreenShown());
  await broken.readFaultNotes();
});

test('the guard draws the app until a screen throws, and after that only the restart screen', () => {
  const module = boundary();
  const app = { type: 'App', props: {} };
  const guard = new module.AppCrashGuard({ children: app });
  assert.equal(guard.render(), app, 'nothing is added while the app renders');
  assert.deepEqual({ ...module.AppCrashGuard.getDerivedStateFromError(new Error('boom')) }, { failed: true },
    'React asks a class with this method what to show when a child throws');
  guard.setState(module.AppCrashGuard.getDerivedStateFromError(new Error('boom')));
  const failed = guard.render();
  assert.equal(failed.type, module.AppErrorScreen);
  assert.equal(failed.props.onRestart, module.restartApp, 'the one way on is a restart');
  // Nothing in the guard can put the app back. Drawing it again in place would
  // return the lock gate already unlocked and leave the old session running.
  assert.deepEqual(Object.getOwnPropertyNames(module.AppCrashGuard.prototype).sort(),
    ['componentDidCatch', 'constructor', 'render']);
  assert.doesNotMatch(read('src/components/app-error-boundary.tsx'), /setState/);
});

test('a crash is remembered for the whole JavaScript context, not by one guard', () => {
  const module = boundary();
  const app = { type: 'App', props: {} };
  const first = new module.AppCrashGuard({ children: app });
  // React commits the failed state, then tells the guard what it caught.
  first.setState(module.AppCrashGuard.getDerivedStateFromError(new Error('boom')));
  first.componentDidCatch(new Error('boom'));
  // The router mounts a new root layout, and so a new guard, when a navigation
  // already on its way replaces the root route; Android can recreate the activity.
  const second = new module.AppCrashGuard({ children: app });
  assert.deepEqual({ ...second.state }, { failed: true });
  assert.equal(second.render().type, module.AppErrorScreen, 'a new guard does not draw the app again');
  // Even a guard that was already mounted and had not failed itself.
  const bystander = boundary();
  const other = new bystander.AppCrashGuard({ children: app });
  assert.equal(other.render(), app);
  new bystander.AppCrashGuard({ children: app }).componentDidCatch(new Error('boom'));
  assert.equal(other.render().type, bystander.AppErrorScreen);
  // A reload is a new context, which is what clears it.
  assert.equal(new (boundary().AppCrashGuard)({ children: app }).render(), app);
  // A render React threw away is not a crash: only a committed one sets the latch.
  const discarded = boundary();
  discarded.AppCrashGuard.getDerivedStateFromError(new Error('boom'));
  assert.equal(new discarded.AppCrashGuard({ children: app }).render(), app);
});

test('with real React: a screen that throws shows the restart screen, and so does every guard mounted after it', async () => {
  const React = require('react');
  const TestRenderer = require('react-test-renderer');
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const module = boundary({ real: true });
  const Boom = () => { throw new Error('boom'); };
  const App = () => React.createElement('Text', { testID: 'the-app' }, 'app');
  const shown = (renderer, testID) => renderer.root.findAll((node) => node.props.testID === testID).length > 0;
  const mount = async (guard, child) => {
    let renderer;
    // React reports the caught error on the console; that is not this test's output.
    const report = console.error;
    console.error = () => {};
    try {
      await TestRenderer.act(async () => {
        renderer = TestRenderer.create(React.createElement(guard, null, React.createElement(child)));
      });
    } finally {
      console.error = report;
    }
    return renderer;
  };
  const healthy = await mount(module.AppCrashGuard, App);
  assert.ok(shown(healthy, 'the-app') && !shown(healthy, 'app-error'));
  const crashed = await mount(module.AppCrashGuard, Boom);
  assert.ok(shown(crashed, 'app-error') && shown(crashed, 'app-error-restart'));
  assert.equal(module.queuedAnnouncements.length, 1, 'a screen reader is told once');
  // A guard mounted afterwards, around an app that would render fine.
  const later = await mount(module.AppCrashGuard, App);
  assert.ok(shown(later, 'app-error') && !shown(later, 'the-app'), 'the app is not drawn again in this context');
  // The guard that was already up and healthy shows it too on its next render.
  await TestRenderer.act(async () => { healthy.update(React.createElement(module.AppCrashGuard, null, React.createElement(App))); });
  assert.ok(shown(healthy, 'app-error') && !shown(healthy, 'the-app'));
  // After a reload (a new context) the app renders again.
  const fresh = await mount(boundary({ real: true }).AppCrashGuard, App);
  assert.ok(shown(fresh, 'the-app') && !shown(fresh, 'app-error'));
});

test('on a phone the button reloads the app; in a browser it reloads the page', async () => {
  for (const os of ['ios', 'android']) {
    const phone = boundary({ os });
    await phone.restartApp();
    assert.deepEqual(phone.reloads, [copyModule.APP_RESTART_REASON], `${os}: the reload is given its reason`);
  }
  let pageReloads = 0;
  const location = { reload() { assert.equal(this, location, 'called on the location itself'); pageReloads += 1; } };
  const web = boundary({ os: 'web', globals: { location } });
  await web.restartApp();
  assert.equal(pageReloads, 1);
  assert.deepEqual(web.reloads, [], 'a browser is not asked for the native reload');
  // The lock session is plain in-memory state, so a new JavaScript context starts locked.
  assert.match(read('src/lib/app-lock.ts'), /^\s*let unlocked = false;$/m);
});

test('a second tap is the same request; a later one may try again', async () => {
  const phone = boundary();
  await phone.restartApp(10_000);
  await phone.restartApp(10_400);
  await phone.restartApp(12_999);
  assert.equal(phone.reloads.length, 1, 'taps inside three seconds ask once');
  await phone.restartApp(13_000);
  assert.equal(phone.reloads.length, 2, 'if the app is still here after that, the button works again');
  // With the device clock, the first tap always goes through.
  const live = boundary();
  await live.restartApp();
  await live.restartApp();
  assert.equal(live.reloads.length, 1);
  // A clock that moved back after a tap does not leave the only button dead.
  const rewound = boundary();
  await rewound.restartApp(50_000);
  await rewound.restartApp(20_000);
  assert.equal(rewound.reloads.length, 2);
  await rewound.restartApp(20_500);
  assert.equal(rewound.reloads.length, 2, 'the window then counts from the new time');
});

test('a restart that cannot happen leaves the screen up instead of throwing', async () => {
  await boundary({ reload: async () => { throw new Error('reload refused'); } }).restartApp();
  await boundary({ reload: () => { throw new Error('no reload module'); } }).restartApp();
  await boundary({ os: 'web' }).restartApp();
  await boundary({ os: 'web', globals: { location: { reload() { throw new Error('blocked'); } } } }).restartApp();
  // The words cover that, and a restart that changes nothing (it is not a cold start).
  assert.match(copyModule.APP_ERROR_COPY.en.body, /If that does not help, close Wafra and open it again\.$/);
  assert.match(copyModule.APP_ERROR_COPY.ar.body, /وإذا لم يُفِد ذلك فأغلق وفرة وافتحه من جديد\.$/);
});

test('only the seeded browser-test export throws the error on, so those suites still see a broken screen', () => {
  const scheduled = [];
  const timers = { setTimeout: (callback, delay) => { scheduled.push({ callback, delay }); return 1; } };
  const flagged = { ...timers, process: { env: { EXPO_PUBLIC_WAFRA_E2E_DEMO: '1' } } };
  const seeded = boundary({ os: 'web', globals: flagged });
  const error = new Error('boom');
  new seeded.AppCrashGuard({ children: null }).componentDidCatch(error);
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].delay, 0);
  assert.throws(() => scheduled[0].callback(), (thrown) => thrown === error,
    'the same error, uncaught: what a browser reports as a page error');
  // On a phone an uncaught error ends the app, so the flag does nothing there.
  for (const os of ['ios', 'android']) {
    scheduled.length = 0;
    new (boundary({ os, globals: flagged }).AppCrashGuard)({ children: null }).componentDidCatch(new Error('boom'));
    assert.deepEqual(scheduled, [], os);
  }
  for (const env of [{}, { EXPO_PUBLIC_WAFRA_E2E_DEMO: '0' }, { EXPO_PUBLIC_WAFRA_E2E_DEMO: 'true' }]) {
    scheduled.length = 0;
    const shipped = boundary({ os: 'web', globals: { ...timers, process: { env } } });
    new shipped.AppCrashGuard({ children: null }).componentDidCatch(new Error('boom'));
    assert.deepEqual(scheduled, [], JSON.stringify(env));
  }
  // The suites look for exactly that.
  assert.match(read('scripts/e2e/e2e-smoke.mjs'), /page\.on\('pageerror'/);
});

for (const language of ['en', 'ar']) {
  test(`the restart screen says what happened and offers one way on: ${language}`, () => {
    const module = boundary({ languageCode: language });
    const restarts = [];
    const tree = module.AppErrorScreen({ onRestart: async () => { restarts.push(1); } });
    const copy = copyModule.APP_ERROR_COPY[language];
    const all = text(tree);
    for (const line of [copy.title, copy.body, copy.restart]) assert.ok(all.includes(line), line);
    const buttons = walk(tree).filter((n) => n.props?.accessibilityRole === 'button');
    assert.equal(buttons.length, 1);
    assert.equal(buttons[0].props.accessibilityLabel, copy.restart);
    assert.equal(buttons[0].props.testID, 'app-error-restart');
    assert.ok(flat(buttons[0].props.style({ pressed: false })).minHeight >= 44, 'a full-size touch target');
    buttons[0].props.onPress();
    assert.deepEqual(restarts, [1], 'the button asks for the restart');
    // The whole app was replaced under a screen reader, so it is told in words.
    assert.equal(module.effects.length, 1);
    module.effects[0]();
    assert.deepEqual(module.queuedAnnouncements, [[`${copy.title}. ${copy.body}`, { queue: true }]],
      'queued, so that moving to the new screen does not cut it short');
    assert.deepEqual(module.announcements, []);
    // Where the queued form does not exist (the web), the plain one is used.
    const web = boundary({ languageCode: language, os: 'web', queued: false });
    web.AppErrorScreen({ onRestart: async () => {} });
    web.effects[0]();
    assert.deepEqual(web.announcements, [`${copy.title}. ${copy.body}`]);
    const direction = language === 'ar' ? 'rtl' : 'ltr';
    const directed = walk(tree).filter((n) => n.type === 'Text' && n.props?.style && flat(n.props.style).writingDirection);
    assert.equal(directed.length, 2, 'the title and the body carry a writing direction');
    for (const node of directed) assert.equal(flat(node.props.style).writingDirection, direction);
  });
}

test('the button stays reachable at the largest text sizes, and a failed announcement changes nothing', () => {
  const tree = boundary().AppErrorScreen({ onRestart: async () => {} });
  assert.equal(tree.type, 'ScrollView', 'the screen scrolls instead of clipping');
  assert.equal(tree.props.testID, 'app-error');
  const content = flat(tree.props.contentContainerStyle);
  assert.equal(content.flexGrow, 1, 'short text is still centred in the window');
  assert.equal(content.justifyContent, 'center');
  assert.ok(content.paddingVertical >= 24);
  for (const node of walk(tree).filter((n) => n.type === 'Text')) {
    assert.equal(node.props.numberOfLines, undefined, 'no line is cut off');
    assert.equal(node.props.maxFontSizeMultiplier, undefined, 'text follows the size the person chose');
  }
  const silent = boundary({ announce: () => { throw new Error('no accessibility module'); } });
  silent.AppErrorScreen({ onRestart: async () => {} });
  silent.effects[0]();
});

test('Arabic and English say the same three things and differ', () => {
  const { APP_ERROR_COPY: copy } = copyModule;
  assert.deepEqual(Object.keys(copy.en), ['title', 'body', 'restart']);
  assert.deepEqual(Object.keys(copy.ar), Object.keys(copy.en));
  for (const key of Object.keys(copy.en)) {
    assert.notEqual(copy.ar[key], copy.en[key], key);
    assert.match(copy.ar[key], /[؀-ۿ]/, key);
  }
  // This screen cannot check the ledger, so it promises nothing about it.
  assert.doesNotMatch(`${copy.en.body} ${copy.ar.body}`, /safe|nothing was (?:lost|deleted)|محفوظ|لم يُحذف/i);
});

test('any language but Arabic, and a device that reports none, reads English', () => {
  for (const languageCode of ['en', 'fr', 'de']) {
    assert.equal(boundary({ languageCode }).appErrorLanguage(), 'en', languageCode);
  }
  assert.equal(boundary({ languageCode: 'ar' }).appErrorLanguage(), 'ar');
  for (const reported of [[], [{}], [{ languageCode: null }], [{ languageCode: undefined }], [null]]) {
    assert.equal(boundary({ locales: () => reported }).appErrorLanguage(), 'en', JSON.stringify(reported));
  }
  assert.equal(boundary({ locales: () => { throw new Error('no locale module'); } }).appErrorLanguage(), 'en');
});

test('it follows the device appearance with readable contrast', () => {
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const seen = new Set();
  for (const scheme of ['light', 'dark', null]) {
    const tree = boundary({ scheme }).AppErrorScreen({ onRestart: async () => {} });
    const background = flat(tree.props.style).backgroundColor;
    seen.add(background);
    const button = walk(tree).find((n) => n.props?.accessibilityRole === 'button');
    const buttonColour = flat(button.props.style({ pressed: false })).backgroundColor;
    for (const node of walk(tree).filter((n) => n.type === 'Text')) {
      const inButton = walk(button).includes(node);
      const ratio = contrast(flat(node.props.style).color, inButton ? buttonColour : background);
      assert.ok(ratio >= 4.5, `${scheme}: ${ratio.toFixed(2)} for "${[node.props.children].flat().join('')}"`);
    }
  }
  assert.equal(seen.size, 2, 'light and dark are different, and an unknown appearance is light');
});
