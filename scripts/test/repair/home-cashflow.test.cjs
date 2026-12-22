'use strict';
// Actual Home components with explicit native/store boundaries. No personal data.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness, walk, text } = require('./reference-harness.cjs');
const { EVERY_SECTION } = require('./home-v3-harness.cjs');
const find = (tree, id) => walk(tree).find(node => node.props?.testID === id);
// The overview owns the period figures when the Spent hero is switched off.
const standaloneOverview = { ...EVERY_SECTION, hidden: ['hero'] };
const overview = tree => find(tree, 'home-section-overview');

for (const language of ['en', 'ar']) {
  for (const theme of ['light', 'dark']) {
    for (const [name, incomeFils, expenseFils] of [
      ['surplus', 200050, 125025], ['deficit', 5010, 1459316],
      ['zero', 0, 0], ['no income recorded', 0, 1459316],
    ]) {
      test(`${language}/${theme}: ${name} exposes exact income, spending and net without a bank balance`, () => {
        const h = createHarness({ homeWidgets: standaloneOverview, language, theme, largeText: true, width: 320 });
        const amount = fils => h.deps['@/lib/ledger-money'].formatMinorUnits(fils, h.state.ledgerMoney);
        const previous = h.deps['@/lib/dashboard-projection'].projectDashboard();
        h.deps['@/lib/dashboard-projection'].projectDashboard = () => ({ ...previous,
          hero: { incomeFils, expenseFils, netFils: incomeFils - expenseFils },
        });
        const tree = h.render('home');
        const words = h.deps['@/lib/reference-copy'].homeSummaryCopy[language];
        const incoming = find(overview(tree), 'home-income-summary');
        const outgoing = find(overview(tree), 'home-spending-total');
        const net = find(overview(tree), 'home-net-summary');
        assert.ok(incoming && outgoing && net);
        assert.ok(incoming.props.accessibilityLabel.startsWith(words.moneyIn + ','));
        assert.ok(outgoing.props.accessibilityLabel.startsWith(words.moneyOut + ','));
        assert.ok(incoming.props.accessibilityLabel.includes(amount(incomeFils)));
        assert.ok(outgoing.props.accessibilityLabel.includes(amount(expenseFils)));
        const difference = incomeFils - expenseFils;
        const sign = difference < 0 ? '−' : difference > 0 ? '+' : '';
        assert.ok(net.props.accessibilityLabel.includes(sign + amount(Math.abs(difference))));
        assert.equal(net.props.onPress, undefined, 'net is a figure, not a dead button');
        assert.equal(!!find(tree, 'home-no-income-note'), incomeFils === 0);
        assert.ok(!text(tree).includes(words.balance), 'account snapshots do not replace cashflow');
        incoming.props.onPress(); outgoing.props.onPress();
        assert.deepEqual(h.events, [['route', '/transactions?type=income'], ['route', '/flow']]);
        const style = Object.assign({}, ...net.props.style.flat().filter(Boolean));
        const metrics = walk(tree).find(node => Array.isArray(node.props?.children)
          && node.props.children.includes(incoming) && node.props.children.includes(net));
        assert.ok(metrics, 'income and net share the responsive metrics group');
        const groupStyle = Object.assign({}, ...metrics.props.style.flat().filter(Boolean));
        assert.equal(groupStyle.flexDirection, 'column', 'large text stacks the complete metrics group');
        assert.equal(style.flexBasis, 'auto', 'stacked money does not inherit a percentage height');
      });
    }
  }
}

test('changing the shared reporting period changes all three Home figures together', () => {
  const current = createHarness({ homeWidgets: standaloneOverview, period: { mode: 'month', key: '2026-09' } });
  const previous = createHarness({ homeWidgets: standaloneOverview, period: { mode: 'month', key: '2026-08' } });
  for (const h of [current, previous]) {
    const amount = fils => h.deps['@/lib/ledger-money'].formatMinorUnits(fils, h.state.ledgerMoney);
    const expected = h.deps['@/lib/dashboard-projection'].projectDashboard().hero;
    const tree = h.render('home');
    assert.ok(find(overview(tree), 'home-income-summary').props.accessibilityLabel.includes(amount(expected.incomeFils)));
    assert.ok(find(overview(tree), 'home-spending-total').props.accessibilityLabel.includes(amount(expected.expenseFils)));
    assert.ok(find(overview(tree), 'home-net-summary').props.accessibilityLabel.includes(amount(Math.abs(expected.netFils))));
  }
  assert.notEqual(find(overview(current.render('home')), 'home-net-summary').props.accessibilityLabel,
    find(overview(previous.render('home')), 'home-net-summary').props.accessibilityLabel);
});

test('Home keeps transfer uncertainty and raw cash movement out of the primary dashboard', () => {
  const h = createHarness({ homeWidgets: standaloneOverview, language: 'en', period: { mode: 'all' } });
  const previous = h.deps['@/lib/dashboard-projection'].projectDashboard();
  h.deps['@/lib/dashboard-projection'].projectDashboard = () => ({ ...previous,
    hero: {
      incomeFils: 240000000,
      expenseFils: 190000000,
      netFils: 50000000,
    },
  });
  const tree = h.render('home');
  const net = find(overview(tree), 'home-net-summary');
  const words = h.deps['@/lib/reference-copy'].homeSummaryCopy.en;
  assert.ok(net);
  assert.ok(net.props.accessibilityLabel.startsWith(words.netLabel + ','));
  assert.equal(find(tree, 'home-out-summary'), undefined,
    'raw cash-out is an Accounts detail, not a second Home headline');
  assert.doesNotMatch(text(tree), /Confirmed net|Unclear transfers|Transfers that may be yours|not final|excluded.*transfer/i,
    'Home does not dump transfer diagnostics into the primary money summary');
});

test('Home ignores parser-review churn and keeps useful cleanup prompts visible', () => {
  const h = createHarness({ state: { reviewTray: { pending: [{ expiresAt: Date.now() + 864000000 }] } } });
  const project = h.deps['@/lib/dashboard-projection'].projectDashboard;
  let projections = 0;
  let insightProjections = 0;
  const memoSlots = [];
  let memoCursor = 0;
  const stateSlots = [];
  let stateCursor = 0;
  // Real useState and useEffect, because Home now defers the insight
  // projection off first paint: the card is what the deferral is for, so a
  // harness that cannot carry state across renders or run an effect would
  // report the projection as never happening rather than as happening once.
  const effectSlots = [];
  let effectCursor = 0;
  const pendingEffects = [];
  h.deps.react.useState = initial => {
    const index = stateCursor++;
    if (!Object.hasOwn(stateSlots, index)) {
      stateSlots[index] = typeof initial === 'function' ? initial() : initial;
    }
    return [stateSlots[index], next => {
      stateSlots[index] = typeof next === 'function' ? next(stateSlots[index]) : next;
    }];
  };
  h.deps.react.useEffect = (effect, dependencies) => {
    const index = effectCursor++;
    const previous = effectSlots[index];
    if (previous && dependencies && previous.dependencies &&
      dependencies.length === previous.dependencies.length &&
      dependencies.every((value, i) => Object.is(value, previous.dependencies[i]))) {
      return;
    }
    effectSlots[index] = { dependencies };
    pendingEffects.push(() => effect());
  };
  h.deps.react.useMemo = (factory, deps) => {
    const index = memoCursor++;
    const previous = memoSlots[index];
    if (previous && deps?.length === previous.deps.length && deps.every((value, i) => Object.is(value, previous.deps[i]))) return previous.value;
    const value = factory(); memoSlots[index] = { value, deps }; return value;
  };
  h.deps['@/lib/dashboard-projection'].projectHomeInsight = () => {
    insightProjections++;
    return project().insight ?? null;
  };
  h.deps['@/lib/dashboard-projection'].projectDashboard = request => {
    projections++;
    assert.equal(request.surface, 'home');
    assert.equal(request.includeInsights, false);
    const projected = project();
    return { ...projected, unreadFormats: { count: 3, shouldPrompt: true } };
  };
  const render = () => {
    memoCursor = 0; stateCursor = 0; effectCursor = 0;
    const tree = h.render('home');
    while (pendingEffects.length) pendingEffects.shift()();
    return tree;
  };
  render();
  const sameTransactions = h.state.transactions;
  const insightBeforeReviewChange = insightProjections;
  h.state.reviewTray = { pending: [] };
  const tree = render();
  assert.equal(h.state.transactions, sameTransactions);
  assert.equal(projections, 1, 'parser-review status is no longer a Home projection dependency');
  assert.equal(insightProjections, insightBeforeReviewChange,
    'parser-review churn does not recompute historical insight analysis');
  assert.ok(text(tree).includes(h.deps['@/lib/i18n'].tf('unreadFormatCount', { count: 3, s: 's' })));
});
