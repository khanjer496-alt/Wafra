'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const React = require('react');
const TestRenderer = require('react-test-renderer');
const { createHarness } = require('./reference-harness.cjs');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

test('Month cancels a previous-month turn and late callbacks cannot change the next choice', t => {
  const { deps, local } = createHarness();
  // Drive the actual Home controls with React. Keep the native animation
  // callbacks queued even after cancellation, as they can already be in JS.
  const completions = [];
  deps['react-native'].Animated.timing = () => ({
    start: callback => completions.push(callback), stop() {},
  });
  deps.react = React;
  deps['react/jsx-runtime'] = require('react/jsx-runtime');
  deps['@/hooks/use-reduced-motion'].useMotionPreference = () => ({ ready: true, reducedMotion: false });
  deps['@/components/ui/spring-pressable'].SpringPressable = 'Pressable';
  deps['@/components/themed-text'].ThemedText = 'Text';
  deps['@/components/ui/icon'].Icon = 'Icon';
  deps['@/components/ui/band/band-figure'].BandFigure = 'Figure';
  deps['@/components/home/home-category-breakdown'].HomeCategoryBreakdown = 'Categories';
  const { HomeHero, HomeSpendShortcuts } = local('@/components/home/home-hero');
  const month = (key, name, expenseFils) => ({
    key, name, summary: { expenseFils, incomeFils: 0 }, series: { cumulative: [], trend: null },
  });
  const current = month('2026-09', 'September', 2800);
  const previous = month('2026-08', 'August', 4300);
  const todayISO = '2026-09-15';
  const totals = deps['@/lib/home-hero'].recentSpending([], todayISO, new Set(), new Set());
  const thisMonth = () => ({ mode: 'month', key: current.key });
  function Home() {
    const [period, setPeriod] = React.useState(thisMonth);
    const shared = { period, band: deps['@/constants/theme'].BandPalettes.light.home, language: 'en' };
    return React.createElement(React.Fragment, null,
      React.createElement(HomeSpendShortcuts, { ...shared, totals, currentMonth: current.key,
        onReset: () => setPeriod(thisMonth()), onSelect: setPeriod }),
      React.createElement(HomeHero, { ...shared, current, previous, todayISO, budgets: [],
        moneySpec: { currency: 'AED', exponent: 2 } }));
  }

  let renderer;
  React.act(() => { renderer = TestRenderer.create(React.createElement(Home)); });
  t.after(() => React.act(() => renderer.unmount()));
  const byId = testID => renderer.root.findByProps({ testID }).props;
  const tap = id => React.act(() => byId(id).onPress());
  const amount = () => byId('home-spending-total').fils;
  const complete = finished => {
    assert.ok(completions.length, 'a month switch started');
    React.act(() => completions.shift()({ finished }));
  };

  for (const finished of [true, false]) {
    tap('home-hero-previous');
    tap('home-quick-month');
    complete(finished);
    assert.equal(amount(), current.summary.expenseFils, 'reselecting Month must win over the old animation');
  }

  tap('home-hero-previous');
  complete(false);
  assert.equal(amount(), current.summary.expenseFils, 'an interrupted animation keeps the current month');
  tap('home-hero-previous');
  do { complete(true); } while (completions.length);
  assert.equal(amount(), previous.summary.expenseFils, 'a later deliberate tap still works');
});
