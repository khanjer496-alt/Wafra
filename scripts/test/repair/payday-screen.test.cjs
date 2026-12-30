'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const { createHarness, walk } = require('./reference-harness.cjs');
const { harness: home, walk: walkHome } = require('./journal-harness.cjs');
const { planAmount, lastSalaryDate } = load('@/lib/payday-input');
const { ledgerMoneySpec } = load('@/lib/ledger-money');
const money = ledgerMoneySpec('AED');
const bank = { id: 'b', kind: 'bank', name: 'Everyday', color: '#123456', openingFils: 100000 };
const now = new Date('2026-12-11T12:00:00');

function screen(language, patch = {}) {
  const h = createHarness({ language, now, state: { ledgerMoney: money, accounts: [bank],
    transactions: [], cardDues: [], bills: [], ...patch } });
  const d = h.deps;
  d['@/lib/format'] = load('@/lib/format');
  d['@/lib/payday-plan'] = load('@/lib/payday-plan');
  d['@/lib/payday-input'] = load('@/lib/payday-input');
  d['react-native'].Keyboard = { dismiss() {} };
  d['@/components/ui/band/band-figure'] = { BandFigure: p => h.jsx('Figure', p) };
  d['@/components/ui/band/e-button'] = { EButton: p => h.jsx('Button', p) };
  d['@/components/ui/text-field'] = { TextField: p => h.jsx('Input', p) };
  d['@/lib/store'].useStore().setPaydayPlan = value => { h.state.paydayPlan = value; };
  const hooks = [];
  let i = 0;
  d.react.useState = initial => {
    const index = i++;
    if (!(index in hooks)) hooks[index] = typeof initial === 'function' ? initial() : initial;
    return [hooks[index], value => { hooks[index] = typeof value === 'function' ? value(hooks[index]) : value; }];
  };
  const Page = h.local('@/app/payday').default;
  const get = id => {
    i = 0;
    return walk(Page()).find(n => n.props?.testID === 'payday-' + id)?.props;
  };
  return { ...h, get };
}

for (const lang of ['en', 'ar']) test('choose payday, test a purchase, save only the reserve and clear the plan · ' + lang, () => {
  const { get, state } = screen(lang);
  assert.equal(get('remaining'), undefined);
  get('day-25').onPress();
  assert.equal(get('remaining').fils, 100000);
  get('reserve').onChangeText(lang === 'ar' ? '٢٠٠' : '200');
  get('purchase').onChangeText(lang === 'ar' ? '٥٠٫٢٥' : '50.25');
  assert.equal(get('remaining').fils, 74975);
  assert.equal(get('save').disabled, false);
  get('save').onPress();
  assert.deepEqual({ ...state.paydayPlan }, { day: 25, reserveFils: 20000, currency: 'AED' });
  assert.equal(state.transactions.length, 0);
  assert.equal(get('save'), undefined);
  get('clear-purchase').onPress();
  assert.equal(get('remaining').fils, 80000);
  get('reserve').onChangeText('-5');
  assert.equal(get('remaining'), undefined);
  assert.equal(get('save').disabled, true);
  get('remove').onPress();
  assert.equal(state.paydayPlan, undefined);
  assert.ok(get('day-31'));
});

test('saved plan with an unassigned expense explains where to fix it and never offers an estimate', () => {
  const { get, events } = screen('en', { paydayPlan: { currency: 'AED', day: 31, reserveFils: 0 },
    transactions: [{ id: 'out', date: '2026-12-01', accountId: '__unassigned-transaction__', type: 'expense',
      amountFils: 400, category: 'other', title: 'Test' }] });
  assert.ok(get('unavailable'));
  assert.equal(get('remaining'), undefined);
  get('fix').onPress();
  assert.ok(events.some(e => e[0] === 'route' && e[1] === '/transactions'));
});

test('payday inputs use ledger precision, refuse pasted compound numbers and suggest a real active salary only', () => {
  assert.equal(planAmount('٣٫٤٥٦', ledgerMoneySpec('KWD')), 3456);
  for (const text of ['-5', '2 3', '$5', '1+2', '5.9999', '0.0000']) assert.equal(planAmount(text, money), null, text);
  assert.equal(planAmount('0.00', money), 0);
  assert.equal(planAmount('4.5', ledgerMoneySpec('JPY')), null);
  const salary = { type: 'income', accountId: 'b', date: '2026-11-24', category: 'salary', amountFils: 100 };
  const rows = [salary, { ...salary, date: '2026-11-31' }, { ...salary, date: '2026-12-20' },
    { ...salary, date: '2026-12-01', bestEffort: true }, { ...salary, date: '2026-12-02', accountId: 'old' }];
  assert.equal(lastSalaryDate(rows, '2026-12-11', new Set(['b'])), '2026-11-24');
});

test('Home routes to the plan and capture status, hiding unavailable actions', () => {
  const h = home({ homeWidgets: 'default', platform: 'ios', language: 'ar', largeText: true });
  const button = (tree, id) => walkHome(tree).find(n => n.props?.testID === 'home-' + id);
  button(h.tree, 'payday').props.onPress();
  button(h.tree, 'capture-health').props.onPress();
  assert.deepEqual(h.events.filter(e => e[0] === 'route').map(e => e[1]), ['/payday', '/capture-health']);
  const empty = home({ homeWidgets: 'default', empty: true, accounts: [], optOut: true });
  assert.equal(button(empty.tree, 'payday'), undefined);
  assert.equal(button(empty.tree, 'capture-health'), undefined);
});
