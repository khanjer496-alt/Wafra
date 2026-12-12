'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const { createHarness, text, walk } = require('./reference-harness.cjs');
const load = require('./load-typescript.cjs');
const { compareRefunds } = require('../../universal-test/load-ts.cjs').createLoader()('@/lib/refund-comparison');
const root = path.resolve(__dirname, '../../..');
const byId = (tree, id) => walk(tree).find(node => node.props?.testID === id);
const account = { id: 'credit', kind: 'card' };
const purchase = Object.freeze({ id: 'p', accountId: account.id, type: 'expense', category: 'shopping',
  date: '2026-08-09', title: 'Acme Store', amountFils: 12005 });
const credit = Object.freeze({ ...purchase, id: 'r', type: 'income', category: 'other', date: '2026-08-21',
  title: 'Refund · ACME STORE' });
const compare = (rows, focus = rows[0]) => compareRefunds(focus, rows, account);

test('both entries show one possible refund, including split returns, without changing the ledger', () => {
  const split = Object.freeze({ ...credit, amountFils: 4001 });
  const second = Object.freeze({ ...credit, id: 'r2', date: '2026-09-03', amountFils: 8004 });
  for (const rows of [[purchase, credit], [second, purchase, split]]) {
    const before = JSON.stringify(rows);
    for (const focus of rows) {
      const result = compare(Object.freeze(rows), focus);
      assert.equal(result.kind, 'full');
      assert.equal(result.purchase, purchase);
      assert.equal(result.credited, 12005);
      assert.equal(result.difference, 0);
      assert.equal(result.credits[0].id, 'r');
    }
    assert.equal(JSON.stringify(rows), before);
  }
  const result = compare([split, purchase]);
  assert.equal(result.kind, 'partial');
  assert.equal(result.difference, 8004);
});

test('merchant and a refund signal are both required, including Arabic and source classifications', () => {
  for (const patch of [{ title: 'Acme Store' }, { title: 'Acme Store', raw: 'Your refund is pending' },
    { title: 'Acme Store Cashback' }, { title: 'Refund · Different Store' }, { title: 'Refund' }]) {
    assert.equal(compare([purchase, { ...credit, ...patch }]), null);
  }
  assert.equal(compare([{ ...credit, title: 'Refund' }, purchase]).kind, 'missing-merchant');
  for (const patch of [{ title: 'Acme Store', bestEffort: { format: 'universal:refund:credit' } },
    { title: 'Acme Store', raw: 'Your refund was credited.' }, { title: 'Refund from Acme Store' },
    { title: 'ACME Store refund' }]) {
    assert.equal(compare([purchase, { ...credit, ...patch }]).kind, 'full');
  }
  assert.equal(compare([{ ...purchase, title: 'مكتبة' }, { ...credit, title: 'استرداد من مكتبة' }]).kind, 'full');
});

test('do not borrow credits from other cards, settled bills, transfers, FX, payroll or future purchases', () => {
  for (const patch of [{ accountId: 'other' }, { isTransfer: true }, { transferEvidence: {} },
    { cardPaymentSide: 'receipt' }, { paymentFlowSide: 'receipt' }, { category: 'salary' }, { category: 'business' },
    { amountFils: 0 }, { amountFils: 1.5 }, { amountFils: 12006 }, { date: '2026-08-01' },
    { date: purchase.date }, { date: '2026-09-09' }]) {
    assert.equal(compare([purchase, { ...credit, ...patch }]), null, JSON.stringify(patch));
  }
  const instrument = { last4: '1122', kind: 'credit', bankIdentity: 'abc' };
  for (const conflict of [{ last4: '2222' }, { kind: 'debit' }, { bankIdentity: 'def' }]) {
    assert.equal(compare([{ ...purchase, captureInstrument: instrument },
      { ...credit, captureInstrument: { ...instrument, ...conflict } }]), null);
  }
  assert.equal(compare([purchase, { ...credit, date: '2026-09-08' }]).kind, 'full');
  assert.equal(compare([{ ...purchase, ts: 50 }, { ...credit, date: purchase.date, ts: 60 }]).kind, 'full');
  assert.equal(compare([purchase, { ...credit, originalCurrency: 'USD' }]).kind, 'converted');
  assert.equal(compare([{ ...credit, date: '2026-09-09' }, purchase]).kind, 'unmatched');
});

test('duplicate purchases, excessive credits and split credits that may belong elsewhere stay unresolved', () => {
  const competing = { ...purchase, id: 'p2', date: '2026-08-14' };
  assert.equal(compare([purchase, competing, credit]).kind, 'ambiguous');
  assert.equal(compare([credit, competing, purchase]).kind, 'ambiguous');
  assert.equal(compare([purchase, credit, { ...credit, id: 'r2' }]).kind, 'ambiguous');
  const split = { ...credit, amountFils: 4000, captureInstrument: { last4: '1111', kind: 'debit' } };
  assert.equal(compare([purchase, split, split]).kind, 'ambiguous');
  assert.equal(compare([purchase, split, { ...split, id: 'r2', captureInstrument: { last4: '2222', kind: 'debit' } }]).kind, 'ambiguous');
  assert.equal(compare([{ ...credit, amountFils: 10000 }, purchase, { ...competing, amountFils: 2500 },
    { ...credit, id: 'r2', amountFils: 2005 }]).kind, 'ambiguous');
});

test('refund panel opens its read-only comparison and offers the existing editor for missing details', () => {
  const h = createHarness();
  const values = [];
  let index = 0;
  const react = { ...h.deps.react, useEffect: fn => fn(), useState: initial => {
    const i = index++;
    if (!(i in values)) values[i] = initial;
    return [values[i], next => { values[i] = typeof next === 'function' ? next(values[i]) : next; }];
  } };
  const { RefundComparison } = load(path.join(root, 'src/components/refund-comparison.tsx'),
    { ...h.deps, react, '@/lib/refund-comparison': { compareRefunds } }, { setTimeout: fn => fn() });
  let edited = false;
  const draw = (row, language = 'en') => {
    const props = { transaction: row, transactions: [purchase, row], account,
      language, palette: {}, onEdit: () => { edited = true; } };
    index = 0;
    RefundComparison(props);
    index = 0;
    return RefundComparison(props);
  };
  const row = { ...credit, amountFils: 4001 };
  let tree = draw(row);
  assert.match(text(tree), /Possible partial refund.*AED 40.01.*Difference AED 80.04/);
  byId(tree, 'entry-refund-action').props.onPress();
  assert.equal(edited, false);
  assert.match(text(draw(row)), /9 Aug.*21 Aug/);
  assert.match(text(draw(credit, 'ar')), /استرداد كامل محتمل/);
  tree = draw({ ...credit, title: 'Refund' });
  assert.match(text(tree), /add the store name/);
  byId(tree, 'entry-refund-action').props.onPress();
  assert.equal(edited, true);
});

test('subscription sheet gives exact price changes and limits the day-before action to eligible renewals', async () => {
  const now = new Date('2026-09-06T12:00:00');
  const h = createHarness({ now });
  const renew = { title: 'Spotify', group: 'subscription', category: 'entertainment', status: 'active',
    cadence: 'monthly', priceIncreased: true, priorTypicalFils: 1099, lastAmountFils: 1299, avgAmountFils: 1299,
    nextExpectedISO: '2026-09-15', lastChargedISO: '2026-08-15', chargeCount: 3 };
  h.state.transactions = [1099, 1099, 799].map((amountFils, i) => ({ ...purchase, id: String(i), title: 'Spotify',
    category: 'entertainment', date: '2026-0' + (6 + i) + '-15', amountFils }));
  let requests = 0;
  const { BillDetailSheet } = load(path.join(root, 'src/components/bill-detail-sheet.tsx'),
    { ...h.deps, '@/lib/notifications': { requestNotificationPermission: async () => { requests++; return false; },
      syncPaymentReminders: async () => assert.fail('permission denied') } });
  const render = (patch = {}, footer) => BillDetailSheet({ subscription: { ...renew, ...patch }, footer, onClose() {} });
  const up = render();
  assert.match(text(byId(up, 'bill-detail-price-comparison')), /AED 12.99.*AED 2.00 more.*AED 10.99/);
  assert.match(text(byId(up, 'bill-detail-renewal')), /14 Sep/);
  const down = render({ lastAmountFils: 799, avgAmountFils: 799, priceIncreased: false });
  assert.match(text(byId(down, 'bill-detail-price-comparison')), /AED 3.00 less/);
  const action = 'bill-detail-remind-day-before';
  assert.ok(byId(render({ cadence: 'weekly' }, 'custom'), action));
  for (const patch of [{ status: 'stopped' }, { cadence: 'as-needed' }, { group: 'commitment' },
    { nextExpectedISO: '2026-09-07' }, { nextExpectedISO: '2026-10-07' }]) {
    assert.equal(byId(render(patch), action), undefined);
  }
  h.state.cancelledSubscriptions = { spotify: '2026-09-01' };
  assert.equal(byId(render(), action), undefined);
  h.state.cancelledSubscriptions = {};
  h.state.bills = [{ ...h.state.bills[0], title: 'Spotify' }];
  assert.equal(byId(render(), action), undefined);
  assert.equal(requests, 0);
  await byId(up, action).props.onPress();
  assert.equal(requests, 1);
});
