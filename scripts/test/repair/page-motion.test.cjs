'use strict';
// Every pushed page arrives the same way. On Android a page without a line of
// its own used to get the system's zoom or fade while its neighbours slid.
// This renders the real root layout with real React and stand-in providers,
// and reads what the stack receives. How the slide looks needs a phone.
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
const { act } = React;
const { pageAnimation } = load(src('lib/page-motion.ts'));

test('Android slides from the side the language reads from; reduced motion does not slide; other platforms choose nothing', () => {
  const motion = (os, rightToLeft, reducedMotion) => pageAnimation({ os, rightToLeft, reducedMotion });
  assert.equal(motion('android', false, false), 'slide_from_right');
  assert.equal(motion('android', true, false), 'slide_from_left');
  assert.equal(motion('android', false, true), 'none');
  assert.equal(motion('android', true, true), 'none');
  for (const os of ['ios', 'web']) {
    for (const rightToLeft of [false, true]) for (const reducedMotion of [false, true]) {
      assert.equal(motion(os, rightToLeft, reducedMotion), undefined, `${os} keeps its own push`);
    }
  }
});

/** The real layout. Everything it imports and this test does not name is a pass-through. */
function layout(os) {
  const now = { language: 'en', reducedMotion: false };
  const file = src('components/app-root-layout.tsx');
  const text = fs.readFileSync(file, 'utf8');
  const passThrough = new Proxy({}, { get: (_target, name) => (name === '__esModule' ? true : ({ children } = {}) => children ?? null) });
  const deps = {};
  for (const [, name] of text.matchAll(/(?:from|import) '([^']+)'|require\('([^']+)'\)/g)) if (name) deps[name] = passThrough;
  for (const [, name] of text.matchAll(/require\('([^']+)'\)/g)) deps[name] = 1;
  const stack = { options: null, pages: null };
  const Stack = Object.assign(({ screenOptions, children }) => {
    stack.options = screenOptions;
    stack.pages = Object.fromEntries(React.Children.toArray(children).map(({ props }) => [props.name, props.options ?? {}]));
    return null;
  }, { Screen: () => null });
  Object.assign(deps, {
    react: React,
    'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) }, Platform: { OS: os },
      StyleSheet: { absoluteFill: {} }, View: ({ children }) => children },
    '@react-navigation/native': { DarkTheme: { colors: {} }, DefaultTheme: { colors: {} }, ThemeProvider: ({ children }) => children },
    'expo-font': { useFonts: () => [true, null] },
    'expo-router': { Stack },
    'expo-splash-screen': { preventAutoHideAsync: async () => {} },
    'expo-status-bar': { StatusBar: () => null },
    '@/constants/theme': { Colors: { light: {}, dark: {} } },
    '@/hooks/use-color-scheme': { useColorScheme: () => 'light' },
    '@/hooks/use-language': load(src('hooks/use-language.tsx'), { react: React, 'react/jsx-runtime': require('react/jsx-runtime') }),
    '@/hooks/use-reduced-motion': { useReducedMotion: () => now.reducedMotion, startMotionPreference() {} },
    '@/lib/covered-screen-freeze': load(src('lib/covered-screen-freeze.ts')),
    '@/lib/launch-splash': { holdLaunchSplash: () => () => {}, releaseLaunchSplash() {} },
    '@/lib/local-semantic-flags': { LOCAL_SEMANTIC_E5_ENABLED: true },
    '@/lib/local-semantic-inbox-shadow': { hydrateLocalSemanticInboxShadow: async () => {} },
    '@/lib/local-semantic-shadow': { hydrateLocalSemanticShadow: async () => {} },
    '@/lib/home-widgets': { loadHomeWidgetPreferences: async () => {} },
    '@/lib/page-motion': { pageAnimation },
    '@/lib/runtime-performance': { startRuntimePerformanceMonitor: () => () => {} },
    '@/lib/store': { StoreProvider: ({ children }) => children,
      useStoreSelector: (selector) => selector({ state: { hydrated: false, language: now.language, ledgerMoney: {}, marketId: 'US' } }) },
    '@/lib/store-review': { startStoreReviewUseDays: () => () => {} },
  });
  const RootLayout = load(file, deps).default;
  let renderer;
  return {
    stack, now,
    draw: (patch = {}) => {
      Object.assign(now, patch);
      act(() => {
        if (renderer) renderer.update(React.createElement(RootLayout));
        else renderer = TestRenderer.create(React.createElement(RootLayout));
      });
      return stack;
    },
    close: () => act(() => { renderer.unmount(); }),
  };
}

test('Android: one slide for every page, from the left in Arabic, changed live with the language', () => {
  const app = layout('android');
  assert.equal(app.draw().options.animation, 'slide_from_right');
  assert.equal(app.draw({ language: 'ar' }).options.animation, 'slide_from_left');
  assert.equal(app.draw({ language: 'en' }).options.animation, 'slide_from_right');
  // Only the pages that arrive differently on purpose say so themselves.
  const own = () => Object.fromEntries(Object.entries(app.stack.pages).filter(([, options]) => 'animation' in options)
    .map(([name, options]) => [name, options.animation]));
  assert.deepEqual(own(), { 'add-transaction': 'slide_from_bottom', recap: 'fade', '+not-found': 'fade' });
  // With reduced motion nothing travels across the screen; a fade does not.
  assert.equal(app.draw({ reducedMotion: true }).options.animation, 'none');
  assert.deepEqual(own(), { 'add-transaction': 'none', recap: 'fade', '+not-found': 'fade' });
  app.close();
});

test('iPhone and web: the pages keep the push they had', () => {
  for (const os of ['ios', 'web']) {
    const app = layout(os);
    for (const patch of [{}, { language: 'ar' }, { reducedMotion: true }]) {
      const { options, pages } = app.draw(patch);
      assert.equal(options.animation, undefined, `${os} ${JSON.stringify(patch)}`);
      assert.deepEqual([pages['add-transaction'].presentation, pages['add-transaction'].animation, pages.recap.animation],
        ['modal', 'slide_from_bottom', 'fade']);
    }
    app.close();
  }
});

test('the stack keeps its other rules: tabs first, long-running pages live, every declared page exists', () => {
  const app = layout('android');
  const { options, pages } = app.draw();
  assert.equal(options.headerShown, false);
  assert.equal(options.freezeOnBlur, true);
  assert.equal(Object.keys(pages)[0], '(tabs)', 'the first declared page is where the app starts');
  for (const name of ['(tabs)', 'import-sms', 'ios-setup', 'teach-bank-format']) assert.equal(pages[name].freezeOnBlur, false, name);
  for (const name of Object.keys(pages)) {
    assert.ok(fs.existsSync(src(`app/${name}.tsx`)) || fs.existsSync(src(`app/${name}/_layout.tsx`)), `${name} has a file`);
  }
  app.close();
});

test('no page picks its own arrival from inside its file', () => {
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]);
  for (const file of walk(src('app'))) {
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /animation: '(?:slide|fade|none|default|ios|simple|flip)/, path.relative(root, file));
  }
});
