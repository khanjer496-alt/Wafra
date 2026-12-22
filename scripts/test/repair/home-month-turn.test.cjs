'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const React = require('react');
const TestRenderer = require('react-test-renderer');
const load = require('./load-typescript.cjs');
const { createHarness } = require('./reference-harness.cjs');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function mountHome(t, { language = 'en', reducedMotion = false } = {}) {
  const { deps } = createHarness({ language });
  // Drive the actual Home controls with React. Keep the native animation
  // callbacks queued even after cancellation, as they can already be in JS.
  const completions = [];
  deps['react-native'].Animated.timing = () => ({
    start: callback => completions.push(callback), stop() {},
  });
  deps['react-native'].PanResponder.create = handlers => ({ panHandlers: handlers });
  deps.react = React;
  deps['react/jsx-runtime'] = require('react/jsx-runtime');
  deps['@/hooks/use-reduced-motion'].useMotionPreference = () => ({ ready: true, reducedMotion });
  deps['@/components/ui/spring-pressable'].SpringPressable = 'Pressable';
  deps['@/components/themed-text'].ThemedText = 'Text';
  deps['@/components/ui/icon'].Icon = 'Icon';
  deps['@/components/ui/band/band-figure'].BandFigure = 'Figure';
  let now = Date.parse('2026-09-15T12:00:00Z');
  const advance = ms => { now += ms; };
  const { HomeHero, HomeSpendShortcuts } = load(require.resolve('../../../src/components/home/home-hero.tsx'), deps, {
    Date: class extends Date { static now() { return now; } },
  });
  const month = (key, name, expenseFils) => ({
    key, name, summary: { expenseFils, incomeFils: 0 }, series: { cumulative: [], trend: null },
  });
  const current = month('2026-09', language === 'ar' ? 'سبتمبر' : 'September', 2800);
  const previous = month('2026-08', language === 'ar' ? 'أغسطس' : 'August', 4300);
  current.comparedName = previous.name;
  const todayISO = '2026-09-15';
  const totals = deps['@/lib/home-hero'].recentSpending([], todayISO, new Set(), new Set());
  const thisMonth = () => ({ mode: 'month', key: current.key });
  const opened = [];
  function Home() {
    const [period, setPeriod] = React.useState(thisMonth);
    const [requested, setRequested] = React.useState(false);
    const shared = { period, band: deps['@/constants/theme'].BandPalettes.light.home, language };
    return React.createElement(React.Fragment, null,
      React.createElement(HomeSpendShortcuts, { ...shared, totals, currentMonth: current.key,
        onReset: () => setPeriod(thisMonth()), onSelect: setPeriod }),
      React.createElement(HomeHero, { ...shared, current, previous: requested ? previous : null, todayISO,
        onWantPrevious: () => setRequested(true), onOpen: shown => opened.push(shown.key),
        moneySpec: { currency: 'AED', exponent: 2 } }));
  }

  let renderer;
  React.act(() => { renderer = TestRenderer.create(React.createElement(Home)); });
  t.after(() => React.act(() => renderer.unmount()));
  const byId = testID => renderer.root.findByProps({ testID }).props;
  const tap = id => React.act(() => byId(id).onPress());
  const amount = () => byId('home-spending-total').fils;
  const swipe = dx => {
    const pan = byId('reference-home-summary');
    const gesture = { dx, dy: 1 };
    assert.equal(pan.onMoveShouldSetPanResponder(null, { dx: 8, dy: 70 }), false, 'vertical scrolling stays free');
    assert.equal(pan.onMoveShouldSetPanResponder(null, gesture), true);
    React.act(() => pan.onPanResponderGrant());
    React.act(() => {
      pan.onPanResponderMove(null, gesture);
      pan.onPanResponderRelease(null, gesture);
    });
  };
  const action = (actionName, monthName) => {
    const card = byId('home-hero-card');
    assert.equal(card.accessibilityActions.length, 1);
    assert.equal(card.accessibilityActions[0].name, actionName);
    assert.ok(card.accessibilityActions[0].label.includes(monthName));
    React.act(() => card.onAccessibilityAction({ nativeEvent: { actionName } }));
  };
  const complete = finished => {
    assert.ok(completions.length, 'a month switch started');
    React.act(() => completions.shift()({ finished }));
  };
  return { current, previous, tap, swipe, action, amount, complete, completions, opened, advance };
}

test('Month cancels a previous-month swipe and late callbacks cannot change the next choice', t => {
  const { current, previous, tap, swipe, amount, complete, completions, opened, advance } = mountHome(t);
  for (const finished of [true, false]) {
    swipe(80);
    tap('home-quick-month');
    complete(finished);
    assert.equal(amount(), current.summary.expenseFils, 'reselecting Month must win over the old animation');
  }

  swipe(80);
  complete(false);
  assert.equal(amount(), current.summary.expenseFils, 'an interrupted animation keeps the current month');
  swipe(80);
  tap('home-hero-card');
  assert.deepEqual(opened, [], 'the synthetic click after a swipe must not open Spending');
  advance(100);
  do { complete(true); } while (completions.length);
  assert.equal(amount(), previous.summary.expenseFils, 'a later deliberate swipe still works');
  tap('home-hero-card');
  tap('home-hero-current');
  do { complete(true); } while (completions.length);
  assert.equal(amount(), current.summary.expenseFils);
  tap('home-hero-card');
  assert.deepEqual(opened, [previous.key, current.key], 'Spending opens the month visible on the card');
});

test('Arabic month actions and mirrored swipes work instantly with Reduce Motion', t => {
  const { current, previous, swipe, action, amount, completions } = mountHome(t, { language: 'ar', reducedMotion: true });
  action('previousMonth', previous.name);
  assert.equal(amount(), previous.summary.expenseFils);
  action('currentMonth', current.name);
  assert.equal(amount(), current.summary.expenseFils);
  swipe(-80);
  assert.equal(amount(), previous.summary.expenseFils);
  swipe(80);
  assert.equal(amount(), current.summary.expenseFils);
  assert.equal(completions.length, 0);
});
