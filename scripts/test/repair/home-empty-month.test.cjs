'use strict';
// Actual Home + actual dashboard projection over synthetic rows. The empty-month
// card invites the person to check bank alerts, so it must appear only when the
// period truly has no live records, not merely no recent-activity rows.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createHarness, walk } = require('./reference-harness.cjs');
const load = require('./load-typescript.cjs');
const { createLoader } = require('../../universal-test/load-ts.cjs');
const actual = createLoader()('@/lib/dashboard-projection');

const account = { id: 'bank', name: 'Bank', kind: 'bank', openingFils: 0 };
const card = { id: 'card', name: 'Card', kind: 'card', cardType: 'credit', openingFils: 0 };
const renderHome = transactions => {
  const h = createHarness({ state: { accounts: [account, card], transactions, bills: [], cardDues: [] } });
  h.deps['@/lib/dashboard-projection'].projectDashboard = request => actual.projectDashboard(request);
  return walk(h.render('home'));
};
const hasEmptyMonth = nodes => nodes.some(node => node.type === 'EmptyMonth');

test('a month whose only records are a card-payment settlement is not called empty', () => {
  const settlement = { id: 'settle', accountId: 'bank', date: '2026-09-05', title: 'Card payment',
    type: 'expense', category: 'other', amountFils: 50000, source: 'sms', isTransfer: true, cardPaymentSide: 'funding' };
  const receipt = { id: 'receipt', accountId: 'card', date: '2026-09-05', title: 'Card payment received',
    type: 'income', category: 'other', amountFils: 50000, source: 'sms', isTransfer: true, cardPaymentSide: 'receipt' };
  const projected = actual.projectDashboard({ state: { ...createHarness().state, accounts: [account, card],
    transactions: [settlement, receipt], bills: [], cardDues: [] }, period: { mode: 'month', key: '2026-09' },
  now: new Date('2026-09-15T09:00:00Z'), surface: 'home', includeInsights: false, includeCleanupPrompts: false });
  assert.equal(projected.activityRows.length, 0, 'settlements are not recent cash-flow activity');
  assert.equal(projected.hasPeriodTransfers, false, 'settlement sides are not transfer candidates');
  assert.equal(projected.hasPeriodRecords, true);
  assert.equal(hasEmptyMonth(renderHome([settlement, receipt])), false);
});

test('a month with no live records still offers the empty-month card', () => {
  const hidden = { id: 'old', accountId: 'archived', date: '2026-09-05', title: 'Grocer',
    type: 'expense', category: 'groceries', amountFils: 1200, source: 'manual' };
  const previous = { ...hidden, id: 'previous', accountId: 'bank', date: '2026-08-05' };
  assert.equal(hasEmptyMonth(renderHome([hidden, previous])), true);
});

test('someone who adds by hand is offered one thing on an empty month: adding, not checking alerts', () => {
  const emptyMonth = captureOptOut => {
    const h = createHarness({ state: { captureOptOut, accounts: [account], transactions: [], bills: [], cardDues: [] } });
    h.deps['@/lib/dashboard-projection'].projectDashboard = request => actual.projectDashboard(request);
    return { h, props: walk(h.render('home')).find(node => node.type === 'EmptyMonth').props };
  };
  const byHand = emptyMonth(true);
  assert.equal(byHand.props.onReadInbox, undefined, 'there is no inbox to check');
  assert.equal(byHand.props.primaryLabel, byHand.h.deps['@/lib/i18n'].t('addTransactionTitle'), 'named like the screen it opens');
  byHand.props.onAddManually();
  assert.deepEqual(byHand.h.events.at(-1), ['route', '/add-transaction']);
  const automatic = emptyMonth(false);
  assert.equal(typeof automatic.props.onReadInbox, 'function', 'with automatic capture nothing changes');
  assert.equal(automatic.props.primaryLabel, automatic.h.deps['@/lib/i18n'].t('checkBankAlerts'));
});

test('the empty month has exactly one main button, and it is Add when there is no inbox to read', () => {
  const jsx = (type, props = {}) => typeof type === 'function' ? type(props) : { type, props };
  const { EmptyMonth } = load(path.join(__dirname, '../../../src/components/ui/states.tsx'), {
    react: { useEffect() {} }, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': { View: 'View', StyleSheet: { create: styles => styles, hairlineWidth: 1 } },
    'react-native-reanimated': { __esModule: true, default: { View: 'Animated' }, Easing: { bezier: () => null } },
    '@/components/themed-text': { ThemedText: props => ({ type: 'Text', props }) },
    '@/components/ui/controls': { Button: props => ({ type: 'Button', props }) },
    '@/constants/theme': { EASE: [0, 0, 1, 1], Motion: {}, Radius: {}, Spacing: { two: 8, three: 12, four: 16 } },
    '@/hooks/use-reduced-motion': { useReducedMotion: () => false }, '@/hooks/use-theme': { useTheme: () => ({}) },
    '@/lib/i18n': { t: key => key, tf: key => key },
  });
  const pressed = [];
  const add = () => pressed.push('add');
  const read = () => pressed.push('read');
  const dateFilter = { message: 'Nothing here', label: 'Change dates', onPress: () => pressed.push('dates') };
  const buttons = props => walk(EmptyMonth({ monthName: 'September', onAddManually: add, ...props }))
    .filter(node => node.type === 'Button').map(node => ({ ...node.props, look: node.props.variant ?? 'filled' }));
  const seen = props => JSON.stringify(buttons(props).map(button => [button.label, button.look]));
  assert.equal(seen({ onReadInbox: read, primaryLabel: 'Check alerts' }), JSON.stringify([['Check alerts', 'filled'], ['addManually', 'outline']]));
  assert.equal(seen({ primaryLabel: 'Add transaction' }), JSON.stringify([['Add transaction', 'filled']]));
  // Another month, seen from Home: changing the dates stays the main button.
  assert.equal(seen({ dateFilter, primaryLabel: 'Add transaction' }), JSON.stringify([['Change dates', 'filled'], ['Add transaction', 'outline']]));
  buttons({ primaryLabel: 'Add transaction' })[0].onPress();
  assert.deepEqual(pressed, ['add']);
});
