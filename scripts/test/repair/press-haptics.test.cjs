'use strict';
// Every press answers the finger, once (docs/design/language-e.md, Touch).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const load = require('./load-typescript.cjs');

const root = path.join(__dirname, '../../..');
const src = (file) => path.join(root, 'src', file);

/** The real haptics module over a recording native layer. */
function haptics(os) {
  const played = [];
  const frames = [];
  const record = (name) => (kind) => { played.push(kind ?? name); return Promise.resolve(); };
  const module = load(src('lib/haptics.ts'), {
    'expo-haptics': {
      performAndroidHapticsAsync: record('android'), selectionAsync: record('selection'),
      impactAsync: record('impact'), notificationAsync: record('notification'),
      AndroidHaptics: { Context_Click: 'tick', Confirm: 'confirm', Keyboard_Tap: 'key', Reject: 'reject' },
      ImpactFeedbackStyle: { Light: 'light', Medium: 'confirm', Soft: 'key' }, NotificationFeedbackType: { Warning: 'reject' },
    },
    'react-native': { Platform: { OS: os } },
    '@/lib/foreground-history-priority': { prioritizeForegroundNavigation() {} },
  }, { requestAnimationFrame: (callback) => frames.push(callback) });
  const settle = async () => { await Promise.resolve(); while (frames.length) frames.shift()(); await Promise.resolve(); };
  const tick = os === 'ios' ? 'selection' : 'tick';
  return { module, played, settle, tick };
}

/** The real Pressable: `render(props)` returns what React Native would receive. */
function pressable(tapped = () => {}) {
  const jsx = (type, props) => ({ type, props });
  return load(src('components/ui/pressable.tsx'), {
    react: {}, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': { Pressable: 'Native' }, '@/lib/haptics': { tapped },
  }).Pressable;
}

for (const os of ['ios', 'android']) {
  test(`${os}: a press whose handler also ticks plays one tick, and the next press plays again`, async () => {
    const { module, played, settle, tick } = haptics(os);
    module.tapped(); module.tapped();
    await settle();
    assert.deepEqual(played, [tick]);
    module.tapped();
    await settle();
    assert.deepEqual(played, [tick, tick]);
  });

  for (const [verb, kind] of [['committed', 'confirm'], ['failed', 'reject'], ['keyed', 'key']]) {
    test(`${os}: ${verb} takes the tick's place in the same press, and plays on its own later`, async () => {
      const { module, played, settle, tick } = haptics(os);
      module.tapped(); module[verb]();
      await settle();
      assert.deepEqual(played, [kind]);
      module.tapped();
      await settle();
      module[verb]();
      await settle();
      assert.deepEqual(played, [kind, tick, kind], 'a save that finishes later is still felt');
    });
  }
}

test('Pressable ticks before the action, on a press or a hold, and never for nothing', () => {
  const events = [];
  const Pressable = pressable(() => events.push('tick'));
  const { props } = Pressable({ onPress: (id) => events.push(id), onLongPress: (id) => events.push(id) });
  assert.equal(props.onPressIn, undefined, 'touching down, as at the start of a scroll, is silent');
  props.onPress('open'); props.onLongPress('hold');
  assert.deepEqual(events, ['tick', 'open', 'tick', 'hold']);
  events.length = 0;
  Pressable({ haptic: 'none', onPress: (id) => events.push(id) }).props.onPress('quiet');
  assert.deepEqual(events, ['quiet']);
  assert.equal(Pressable({}).props.onPress, undefined, 'a surface with no action stays one');
});

test('Pressable dims a control that draws no press of its own, and leaves the others alone', () => {
  const Pressable = pressable();
  const flat = (style) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
  const { style } = Pressable({ onPress() {}, style: { padding: 4 } }).props;
  assert.deepEqual(flat(style({ pressed: false })), { padding: 4 });
  assert.deepEqual(flat(style({ pressed: true })), { padding: 4, opacity: 0.7 });
  const own = () => null;
  assert.equal(Pressable({ onPress() {}, style: own }).props.style, own);
  const still = { flex: 1 };
  assert.equal(Pressable({ onPress() {}, style: still, dim: false }).props.style, still);
  assert.equal(Pressable({ style: still }).props.style, still);
  assert.equal(Pressable({ onPress() {}, style: still, android_ripple: {} }).props.style, still);
});

test('every screen uses the app\'s Pressable, and presses dim by one amount', () => {
  const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory()
    ? files(path.join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [path.join(dir, entry.name)] : []);
  const native = [], uneven = [];
  for (const file of files(path.join(root, 'src'))) {
    const source = fs.readFileSync(file, 'utf8');
    const name = path.relative(path.join(root, 'src'), file);
    const imported = [...source.matchAll(/import[^;]*?\{([^}]*)\}\s*from 'react-native';/g)].map(([, names]) => names).join();
    if (/\b(?:Pressable\b(?!\w)|Touchable\w+)/.test(imported)) native.push(name);
    for (const [, value] of [...source.matchAll(/opacity:[^,}\n]*?\bpressed(?: && [\w!.]+)*\s*\?\s*(0?\.\d+)/g),
      ...source.matchAll(/\bpressed\b[^{}\n]*(?:&&|\?) \{ opacity: (0?\.\d+)/g)]) if (value !== '0.7') uneven.push(`${name}: ${value}`);
  }
  // The crash screen depends on nothing of the app's own (app-error-boundary.test.cjs).
  assert.deepEqual(native.sort(), ['components/app-error-boundary.tsx', 'components/ui/pressable.tsx', 'components/ui/spring-pressable.tsx'],
    'import Pressable from @/components/ui/pressable, so the control ticks and dims');
  // The year story dims a whole screen while held, so it dims less.
  assert.deepEqual(uneven, ['components/recap/recap-story.tsx: 0.86']);
});

test('the iOS tab bar ticks for a press on it, not for a link that switches tabs or a tab opening by itself', () => {
  const jsx = (type, props) => ({ type, props });
  let ticks = 0;
  const Trigger = Object.assign(() => null, { Icon: 'Icon', Label: 'Label' });
  const none = new Proxy({}, { get: () => () => {} });
  const band = new Proxy({}, { get: () => ({ tabTint: 'ink' }) });
  const hooks = ['use-auto-import', 'use-shared-alert-formats', 'use-usage-counts', 'use-format-library', 'use-history-import', 'use-widget-snapshot-sync'];
  const Layout = load(src('components/app-tabs-layout.ios.tsx'), {
    react: { useRef: (current) => ({ current }) }, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'expo-router/unstable-native-tabs': { NativeTabs: Object.assign(() => null, { Trigger }) },
    '@/components/ui/tab-bar-metrics': { TabBarMetricsProvider: 'Metrics' },
    '@/constants/theme': { BandPalettes: { light: band } }, '@/hooks/use-band': { useBandScheme: () => 'light' },
    ...Object.fromEntries(hooks.map((name) => [`@/hooks/${name}`, none])),
    '@/hooks/use-language': { useLanguage: () => 'en' }, '@/lib/i18n': { t: (key) => key },
    '@/lib/foreground-history-priority': { prioritizeForegroundNavigation() {} }, '@/lib/haptics': { tapped: () => { ticks += 1; } },
  }).default;
  const [home, , bills] = Layout().props.children[1].props.children.map((trigger) => trigger.props.listeners);
  home.focus();
  assert.equal(ticks, 0, 'the first tab opening is not a choice');
  bills.tabPress(); bills.focus();
  assert.equal(ticks, 1, 'a press on the bar');
  home.focus(); bills.focus();
  assert.equal(ticks, 1, 'a link has its own tick');
  bills.tabPress(); home.focus();
  assert.equal(ticks, 1, 'a press on the open tab does not carry over to a later link');
});
