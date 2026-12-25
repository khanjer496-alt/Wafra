'use strict';
// Spending → Compare: a finger slides along the monthly bars. The highlight and the figures
// under the chart follow it with a tick per month; the app's period, which every total on the
// screen is worked out from, changes once, when the finger lets go. The component runs for
// real in React; the finger is driven by hand, in the order the gesture library sends it.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const React = require('react');
const TestRenderer = require('react-test-renderer');
const load = require('./load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const months = Array.from({ length: 6 }, (_, i) => ({ key: `2026-0${i + 4}`, incomeFils: 100_000 * (i + 1), expenseFils: 4_200 * (i + 1) }));
const merchants = [{ title: 'Carrefour', fils: 100, count: 1 }];

function setup(t, { rtl = false, selectedKey = '2026-09', os = 'ios', sameDays = null } = {}) {
  // Where the page is: how far it is scrolled, and how far down it the chart lies for each month.
  // `length`: all of the page's content; `room`: how much of it the screen shows.
  const page = { offset: 500, chartAt: () => 700, length: () => 3000, room: 700, scrolls: [], frames: [], meanwhile: () => {} };
  let shown = selectedKey;
  const at = (y, height = () => 0) => ({ measureInWindow: (done) => done(0, y(), 390, height()) });
  const scrollRef = { current: { getNativeScrollRef: () => at(() => 40, () => page.room), getInnerViewRef: () => at(() => 40 - page.offset, () => page.length(shown)),
    scrollTo: ({ y, animated }) => { page.scrolls.push([y, animated]); page.offset = y; } } };
  const log = { ticks: 0, chosen: [], merchantRows: 0, offsets: {} };
  const on = {};
  const pan = new Proxy({}, { get: (_, key) => (arg) => { on[key] = arg; log.offsets[key] = arg; return pan; } });
  const say = { formatMoneyText: String, formatAED: (fils) => `AED ${fils}` };
  const { useHoldInPlace } = load(path.join(root, 'src/hooks/use-hold-in-place.ts'), { react: React, 'react-native': { Platform: { OS: os } } },
    { requestAnimationFrame: (work) => page.frames.push(work) });
  const { SpendingTrends } = load(path.join(root, 'src/components/spending/spending-trends.tsx'), {
    react: React, 'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { View: 'View', useWindowDimensions: () => ({ width: 390, fontScale: 1 }), StyleSheet: { create: (v) => v, hairlineWidth: 1 } },
    'react-native-gesture-handler': { Gesture: { Pan: () => pan }, GestureDetector: ({ children }) => children },
    'react-native-reanimated': { runOnJS: (fn) => fn, useSharedValue: (initial) => React.useState(() => ({ value: initial }))[0] },
    '@/components/ui/pressable': { Pressable: 'Pressable' }, '@/components/themed-text': { ThemedText: 'ThemedText' },
    '@/components/ui/band/glyph-tile': { GlyphTile: 'GlyphTile' }, '@/components/ui/grow-bar': { GrowBar: 'GrowBar' }, '@/components/ui/icon': { Icon: 'Icon' },
    '@/components/ui/merchant-avatar': { MerchantAvatar: () => { log.merchantRows += 1; return null; } },
    '@/components/ui/money': { Money: 'Money' }, '@/hooks/use-theme': { useTheme: () => ({}) }, '@/hooks/use-hold-in-place': { useHoldInPlace }, '@/hooks/use-band': { useBand: () => ({}) },
    '@/hooks/use-language': { useLanguage: () => (rtl ? 'ar' : 'en') }, '@/hooks/use-ledger-money': { useLedgerMoney: () => null },
    '@/hooks/use-large-text-layout': { useLargeTextLayout: () => false }, '@/hooks/use-category-catalog': { useCategoryCatalog: () => ({ categoryLabel: String }) },
    '@/hooks/use-money-format': { HIDDEN_AMOUNT: '•', useMoneyFormat: () => ({ ...say, say, hidden: false }) },
    '@/lib/reference-copy': load(path.join(root, 'src/lib/reference-copy.ts')), '@/lib/reference-presentation': { spendingShare: () => 1, spendingShareLabel: () => '1%' },
    '@/lib/format': { ledgerWholeMajor: (fils) => fils / 100, monthLabel: (key) => key, weekdayShort: String },
    '@/lib/ledger-money': { displayNumberConventions: () => ({ decimal: '.' }), wholeMajorUnits: (fils) => fils / 100 },
    '@/lib/haptics': { tapped: () => { log.ticks += 1; } }, '@/lib/i18n': { isRTL: () => rtl },
  });
  let choose;
  const onMerchant = () => {}; const onCategory = () => {}; const none = []; const weekdays = [0, 0, 0, 0, 0, 0, 0];
  const Screen = () => {
    const [key, setKey] = React.useState(selectedKey);
    shown = key;
    choose = React.useCallback((next) => { log.chosen.push(next); page.meanwhile(); setKey(next); }, []);
    return React.createElement(SpendingTrends, { months, selectedKey: key, sameDays, merchants, totalFils: 100, movers: none, weekdays,
      periodLabel: key, comparisonLabel: null, scrollRef, onMonth: choose, onMerchant, onCategory });
  };
  let view;
  React.act(() => { view = TestRenderer.create(React.createElement(Screen), { createNodeMock: () => at(() => 40 - page.offset + page.chartAt(shown)) }); });
  t.after(() => React.act(() => view.unmount()));
  const one = (id) => view.root.findAll((n) => typeof n.type === 'string' && n.props.testID === id)[0];
  React.act(() => one('cashflow-chart').props.onLayout({ nativeEvent: { layout: { width: 300 } } })); // 50 a month
  const act = (work) => React.act(work);
  return { log, on, one, act, page,
    down: (x) => act(() => on.onStart({ x })), move: (x) => act(() => on.onUpdate({ x })), up: (x, ok = true) => act(() => on.onFinalize({ x }, ok)),
    lit: () => months.map((m) => m.key).filter((key) => one(`cashflow-month-${key}`).props.accessibilityState.selected),
    comparison: () => view.root.findAll((n) => n.type === 'View' && n.props.accessibilityLiveRegion === 'polite')[0]
      .findAllByType('ThemedText').map((n) => [].concat(n.props.children).join('')).filter((line) => /%|same days/.test(line)),
    // The panel under the chart: the only place that names its month beside the figures.
    figures: () => view.root.findAll((n) => n.type === 'View' && n.props.accessibilityLiveRegion === 'polite')[0].findAllByType('Money').map((n) => n.props.fils) };
}

test('the figures and highlight follow the finger; the period changes once, on release', (t) => {
  const h = setup(t);
  assert.deepEqual(h.figures(), [600_000, 25_200, 574_800]);
  const rows = h.log.merchantRows;
  h.down(275);
  assert.equal(h.log.ticks, 0, 'no tick for the month already selected');
  h.move(260); h.move(240); h.move(230); h.move(160);
  assert.deepEqual(h.lit(), ['2026-07']);
  assert.deepEqual(h.figures(), [400_000, 16_800, 383_200]);
  assert.equal(h.log.ticks, 2, 'one tick for each month reached');
  assert.deepEqual(h.log.chosen, [], 'nothing else on the screen is worked out yet');
  assert.equal(h.log.merchantRows, rows, 'nor drawn again');
  h.up(160);
  assert.deepEqual(h.log.chosen, ['2026-07']);
  assert.deepEqual(h.lit(), ['2026-07']);
});

test('sliding past either end stays on the last month there', (t) => {
  const h = setup(t);
  h.down(100); h.move(-40);
  assert.deepEqual(h.lit(), ['2026-04']);
  h.move(900);
  assert.deepEqual(h.lit(), ['2026-09']);
  h.up(900);
  assert.deepEqual(h.log.chosen, [], 'back where it began: no change');
});

test('a slide the system takes away puts everything back', (t) => {
  const h = setup(t);
  h.down(275); h.move(60);
  assert.deepEqual(h.lit(), ['2026-05']);
  h.up(60, false);
  assert.deepEqual(h.lit(), ['2026-09']);
  assert.deepEqual(h.log.chosen, []);
});

test('Arabic runs from the right', (t) => {
  const h = setup(t, { rtl: true });
  h.down(25);
  assert.deepEqual(h.lit(), ['2026-09'], 'the latest month is on the left');
  h.move(275);
  assert.deepEqual(h.lit(), ['2026-04']);
  h.up(275);
  assert.deepEqual(h.log.chosen, ['2026-04']);
});

test('a tap still selects a month, and the click after a slide does not', (t) => {
  const h = setup(t);
  h.up(120); // a tap ends the gesture without starting it
  h.act(() => h.one('cashflow-month-2026-06').props.onPress());
  assert.deepEqual(h.log.chosen, ['2026-06']);
  assert.equal(h.log.ticks, 1);
  h.down(125); h.move(275); h.up(275);
  h.act(() => h.one('cashflow-month-2026-06').props.onPress());
  assert.deepEqual(h.log.chosen, ['2026-06', '2026-09']);
});

test('the slide is set to start sideways only, with one finger, leaving up and down to the page', (t) => {
  const { log } = setup(t);
  assert.deepEqual([...log.offsets.activeOffsetX], [-8, 8]);
  assert.deepEqual([...log.offsets.failOffsetY], [-12, 12]);
  assert.equal(log.offsets.maxPointers, 1);
});

test('the chart stays under the finger when the list above it changes length', (t) => {
  const h = setup(t);
  h.page.chartAt = (key) => (key === '2026-07' ? 788 : 700); // one more changed category in July
  h.down(275); h.move(160);
  assert.deepEqual(h.page.scrolls, [], 'the page never moves under a sliding finger');
  h.up(160);
  assert.deepEqual(h.page.scrolls, [[588, false]], 'scrolled by the 88 the chart moved');
  h.act(() => h.one('cashflow-detail-2026-09').props.onPress());
  assert.deepEqual(h.page.scrolls.at(-1), [500, false], 'and back');
});

test('no scroll when nothing moved, nor in a browser, which holds the page itself', (t) => {
  const still = setup(t);
  still.down(275); still.move(160); still.up(160);
  assert.deepEqual(still.page.scrolls, []);
  const web = setup(t, { os: 'web' });
  web.page.chartAt = (key) => (key === '2026-07' ? 788 : 700);
  web.down(275); web.move(160); web.up(160);
  assert.deepEqual(web.page.scrolls, []);
});

test('the running month is compared with the same days under the finger as well as after', (t) => {
  const h = setup(t, { selectedKey: '2026-07', sameDays: { key: '2026-09', previousKey: '2026-08', currentFils: 25_200, previousFils: 10_000 } });
  h.down(175); h.move(275);
  const during = h.comparison();
  assert.match(during.join(' '), /152%.*same days of 2026-08/);
  h.up(275);
  assert.deepEqual(h.lit(), ['2026-09']);
  assert.deepEqual(h.comparison(), during, 'nothing flips on release');
});

test('a page scrolled between the release and the new month is held from where it is now', (t) => {
  const still = setup(t);
  still.page.meanwhile = () => { still.page.offset += 60; };
  still.down(275); still.move(160); still.up(160);
  assert.deepEqual(still.page.scrolls, [], 'the list above kept its length: no jump back');
  const grown = setup(t);
  grown.page.chartAt = (key) => (key === '2026-07' ? 788 : 700);
  grown.page.meanwhile = () => { grown.page.offset += 60; };
  grown.down(275); grown.move(160); grown.up(160);
  assert.deepEqual(grown.page.scrolls, [[648, false]]);
});

test('Android scrolls once more when the first scroll would stop at the old end of the page', (t) => {
  const taller = (key) => (key === '2026-07' ? 88 : 0);
  const h = setup(t, { os: 'android' });
  h.page.chartAt = (key) => 700 + taller(key);
  h.page.length = (key) => 1240 + taller(key); // 40 left to scroll before, 128 after
  h.down(275); h.move(160); h.up(160);
  h.page.offset = 540; // all the old page allowed
  while (h.page.frames.length) h.page.frames.shift()();
  assert.equal(h.page.offset, 588);
  // Room to spare: a second scroll would only undo a flick that has begun.
  const roomy = setup(t, { os: 'android' });
  roomy.page.chartAt = (key) => 700 + taller(key);
  roomy.page.length = (key) => 3000 + taller(key);
  roomy.down(275); roomy.move(160); roomy.up(160);
  assert.deepEqual(roomy.page.scrolls, [[588, false]]);
  assert.equal(roomy.page.frames.length, 0);
});
