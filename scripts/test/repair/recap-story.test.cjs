'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load-typescript.cjs');

const root = path.resolve(__dirname, '../../..');
const file = path.join(root, 'src/components/recap/recap-story.tsx');
const source = fs.readFileSync(file, 'utf8');

// Every import of the story is a boundary here: only its pure exports run.
const component = () => null;
const inert = new Proxy({}, { get: (_target, key) => key === '__esModule' ? true : component });
const deps = {
  react: { __esModule: true, default: {}, useCallback: (fn) => fn, useEffect() {}, useMemo: (fn) => fn(), useState: (v) => [v, () => {}] },
  'react-native': { StyleSheet: { create: (styles) => styles, hairlineWidth: 1, absoluteFillObject: {} },
    Pressable: component, View: component, useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }) },
  'react/jsx-runtime': { jsx: () => null, jsxs: () => null, Fragment: 'Fragment' },
  'expo-status-bar': inert,
  'react-native-safe-area-context': inert,
  'react-native-reanimated': inert,
  '@/components/themed-text': inert,
  '@/components/recap/story-art': { storyColors: {} },
  '@/components/wafra-logo': inert,
  '@/components/ui/band/band-figure': inert,
  '@/components/ui/band/e-button': inert,
  '@/components/ui/band/stat-tile': inert,
  '@/components/ui/band-scaffold': { BAND_GUTTER: 20, BandIconButton: component },
  '@/components/ui/bank-avatar': inert,
  '@/components/ui/coins/coin-disc': inert,
  '@/components/ui/coins/coin-motion': inert,
  '@/components/ui/grow-bar': inert,
  '@/components/ui/merchant-avatar': inert,
  '@/components/ui/your-pattern': inert,
  '@/constants/theme': { EASE: [0.2, 0.8, 0.2, 1], Fonts: {}, Motion: { change: 240 }, bandPalette: () => ({}) },
  '@/hooks/use-band': inert,
  '@/hooks/use-language': inert,
  '@/hooks/use-large-text-layout': inert,
  '@/hooks/use-reduced-motion': inert,
  '@/lib/coin-math': inert,
  '@/lib/format': inert,
  '@/lib/ledger-money': inert,
  '@/lib/haptics': inert,
  '@/lib/i18n': inert,
  '@/lib/recap-copy': inert,
  '@/lib/reference-presentation': load(path.join(root, 'src/lib/reference-presentation.ts')),
  '@/lib/recap': { RECAP_TIME_BUCKETS: ['morning', 'afternoon', 'evening', 'night'] },
};
const story = load(file, deps);

const snapshot = (over = {}) => ({
  descriptor: { id: 'month:2026-08', kind: 'month', key: '2026-08', label: 'August 2026' },
  topMerchants: [{ key: 'carrefour', title: 'Carrefour', category: 'groceries', spendFils: 142_000, count: 14 }],
  topCategories: [{ category: 'groceries', label: 'Groceries', spendFils: 142_000, percent: 40 }],
  mostUsedAccount: { account: { id: 'card' }, label: 'Card', spendFils: 1, count: 1 },
  spendingCount: 20,
  largestPurchase: { title: 'IKEA', category: 'shopping', amountFils: 64_000, date: '2026-08-02' },
  timedCount: 12,
  ...over,
});

// The module runs in its own VM realm: copy its arrays into this one.
const scenesOf = (snap) => [...story.recapScenes(snap)];

test('a monthly poster leads into the spending story and the merchant ranking', () => {
  const scenes = scenesOf(snapshot());
  assert.deepEqual(scenes, ['intro', 'cover', 'where', 'category', 'rhythm', 'time', 'account', 'highlight', 'final']);
  assert.equal(story.RECAP_SCENE_BANDS.cover, 'home');
  assert.equal(story.RECAP_SCENE_BANDS.where, 'spending');
  assert.equal(story.RECAP_SCENE_BANDS.final, 'home');
});

test('a card is left out when the period has nothing true to show on it', () => {
  assert.deepEqual(scenesOf(snapshot({ topMerchants: [], topCategories: [], mostUsedAccount: null,
    timedCount: 0, spendingCount: 0, largestPurchase: null })), ['intro', 'cover', 'final']);
  // A year always has its month-by-month card.
  assert.ok(scenesOf(snapshot({ descriptor: { id: 'year:2025', kind: 'year', year: 2025, label: '2025' },
    largestPurchase: null })).includes('highlight'));
});

test('annual stories open on the poster, include only real highlights and end on the summary', () => {
  const descriptor = { id: 'year:2026:preview', kind: 'year', year: 2026, label: '2026', through: '2026-12-21' };
  assert.deepEqual(scenesOf(snapshot({ descriptor })),
    ['intro', 'cover', 'where', 'category', 'rhythm', 'time', 'account', 'highlight', 'final']);
  assert.deepEqual(scenesOf(snapshot({ descriptor, topMerchants: [], topCategories: [], mostUsedAccount: null,
    timedCount: 0, spendingCount: 0, incomeCount: 1, largestPurchase: null })), ['intro', 'cover', 'highlight', 'final']);
});

test('the return and category change are independent optional scenes', () => {
  assert.deepEqual(scenesOf(snapshot({ returnMerchant: { days: 4 }, categoryShift: { deltaFils: 120 } })),
    ['intro', 'cover', 'where', 'return', 'category', 'shift', 'rhythm', 'time', 'account', 'highlight', 'final']);
});

test('time of day: counts only, highest highlighted, bars grow 50ms apart, base is timed payments', () => {
  const block = source.slice(source.indexOf('function TimeOfDay'), source.indexOf('function WhereWhenScene'));
  assert.match(block, /testID="recap-time-of-day"/);
  assert.match(block, /lead \? palette\.accent : palette\.bandMark/);
  assert.match(block, /delay=\{index \* 50\}/);
  assert.match(block, /w\.timedBase\(snapshot\.timedCount\)/);
  // A tie names no single time.
  assert.match(block, /leaders\.length === 1 \? leaders\[0\] : null/);
  assert.doesNotMatch(block, /formatMinorUnits|moneyLabel/);
  // The card only draws the bars when some payment had a clock time.
  assert.ok(scenesOf(snapshot({ timedCount: 1 })).includes('time'));
  assert.ok(!scenesOf(snapshot({ timedCount: 0 })).includes('time'));
});

test('the story keeps its testIDs, its close control and its spoken position', () => {
  for (const id of ['recap-spend-change', 'recap-spend-counts', 'recap-time-of-day', 'recap-cover', 'recap-where-when',
    'recap-top-merchant', 'recap-time-caption', 'recap-close', 'recap-done']) {
    assert.ok(source.includes(`'${id}'`) || source.includes(`"${id}"`), id);
  }
  assert.match(source, /accessibilityLabel=\{w\.position\(index \+ 1, scenes\.length\)\}/);
  assert.match(source, /label: w\.close, onPress: onClose/);
});

test('band figures are Geist SemiBold, never Geist Mono, never italic', () => {
  assert.doesNotMatch(source, /Fonts\.mono|italic|serif/);
  assert.match(source, /<BandFigure testID="recap-spend-total"/);
});

test('story playback can pause, restart from the poster, and ignore a queued finish after a tap', () => {
  // Render only the player shell. Drive its real callbacks with a controllable
  // animation clock, including a completion already posted to the JS queue.
  const { walk } = require('./reference-harness.cjs');
  const jsx = (type, props) => ({ type, props });
  const values = [], timers = [];
  let cursor, cleanup, now = 0;
  // Simulate the native UI queue. JS sees the previous card until writes flush.
  let uiValue = 0;
  const writes = [], refs = [];
  const progress = { get value() { return uiValue; }, set value(value) { writes.push(value); } };
  let refCursor;
  const fade = { duration() { return this; } };
  const { RecapStory } = load(file, {
    ...deps,
    react: { ...deps.react,
      useState(initial) {
        const slot = cursor++;
        if (!(slot in values)) values[slot] = initial;
        return [values[slot], value => { values[slot] = typeof value === 'function' ? value(values[slot]) : value; }];
      },
      useRef(initial) { return refs[refCursor++] ??= { current: initial }; },
      useEffect(fn, deps) {
        // The first effect resets the elapsed time only on a new scene or mode.
        const slot = refCursor++;
        if (refs[slot]?.every((v, i) => Object.is(v, deps[i]))) return;
        refs[slot] = deps;
        const dispose = fn();
        if (dispose) cleanup = dispose;
      },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    'react-native-reanimated': { __esModule: true, default: { View: 'Animated.View' }, FadeIn: fade,
      Easing: {}, useSharedValue: () => progress, useAnimatedStyle: fn => fn(), cancelAnimation() {}, runOnJS: fn => fn,
      withTiming(value, options, callback) { timers.push({ ...options, callback }); return value; } },
    '@/hooks/use-reduced-motion': { useMotionPreference: () => ({ ready: true, reducedMotion: false }) },
    '@/components/recap/story-art': { storyColors: {}, storyPalette: () => ({}) },
    '@/lib/recap-copy': { recapWords: () => ({ position: () => '', pause: 'Pause', resume: 'Resume' }) },
  }, { performance: { now: () => now } });
  const render = () => {
    cleanup?.();
    cleanup = undefined;
    cursor = 0; refCursor = 0;
    const tree = RecapStory({ snapshot: snapshot(), onClose() {} });
    if (writes.length) uiValue = writes.splice(0).at(-1);
    return id => walk(tree).map(n => n.props.action ?? n.props).find(p => p.testID === 'recap-month-' + id);
  };
  let controls = render();
  assert.equal(timers.length, 0);
  controls('next').onPress();
  controls = render();
  assert.equal(timers[0].duration, 7000);
  now = 1250;
  controls('pause').onPress();
  controls = render();
  assert.equal(controls('pause').accessibilityLabel, 'Resume');
  assert.equal(timers.length, 1);
  timers[0].callback(true);
  assert.equal(values[0], 1, 'a cancelled timer cannot advance');
  now = 9250;
  controls('pause').onPress();
  controls = render();
  assert.equal(timers[1].duration, 5750, 'paused time does not consume the card');
  controls('previous').onPress();
  render()('next').onPress();
  controls = render();
  assert.equal(controls('pause').accessibilityLabel, 'Pause');
  controls('next').onPress();
  timers[2].callback(true);
  assert.equal(values[0], 2, 'a tap and a simultaneous timer completion advance once');
  render();
  timers[3].callback(true);
  assert.equal(values[0], 3, 'normal playback advances');
  render();
  assert.deepEqual(timers.slice(2).map(t => t.duration), [7000, 7000, 7000], 'a completed UI bar cannot skip the next card');
});
