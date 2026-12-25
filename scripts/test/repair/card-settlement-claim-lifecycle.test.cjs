'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { loadStore } = require('../../perf/load-store.cjs');
const load = require('./load-typescript.cjs');
const { reducer, build } = loadStore();
const cards = require('../../universal-test/load-ts.cjs').createLoader()('@/lib/cards');
const validate = () => load(path.resolve(__dirname, '../../../src/lib/backup-validation.ts'), {
  '@/lib/transfer-reconciliation': build('transfer-reconciliation'), '@/lib/ledger-money': build('ledger-money'),
  '@/lib/ledger': build('ledger'), '@/lib/types': build('types'), '@/lib/calendar-date': build('calendar-date'),
}).isValidBackupState;
const due = (id, date) => ({ id, accountId: 'card', totalDueFils: 100000, minDueFils: 5000,
  paidFils: 0, dueDate: date });
const base = () => reducer({ hydrated: false, accounts: [], transactions: [] }, { type: 'hydrate', state: {
  onboarded: true, marketId: 'AE', ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 },
  accounts: [{ id: 'card', name: 'Credit card', kind: 'card', cardType: 'credit', openingFils: 0, color: '#000' }],
  transactions: [], cardDues: [due('old', '2026-08-25')], bills: [], budgets: [], goals: [],
} });
const payment = { id: 'manual', type: 'income', amountFils: 100000, category: 'other',
  accountId: 'card', title: 'Card payment', date: '2026-09-20', source: 'manual', isTransfer: true };
const mark = state => reducer(state, { type: 'payCardDue', id: 'old', amountFils: 100000,
  transaction: payment, settledAt: '2026-09-20T08:00:00Z' });

test('deleting a marked card payment cannot redirect a later receipt into the old cycle', () => {
  let state = mark(base());
  state = reducer(state, { type: 'deleteTransaction', id: 'manual' });
  assert.equal(state.cardDues[0].settledAt, undefined);
  state = reducer(state, { type: 'upsertCardDue', due: due('new', '2026-09-25') });
  state = reducer(state, { type: 'addTransaction', transaction: { ...payment, id: 'receipt', source: 'sms', cardPaymentSide: 'receipt' } });
  assert.equal(build('cards').duePaidFils(state, state.cardDues.find(d => d.id === 'old')), 0);
  assert.equal(build('cards').duePaidFils(state, state.cardDues.find(d => d.id === 'new')), 100000);
});

test('financial edits revoke the timestamp owned by that payment; cosmetics keep it', () => {
  for (const patch of [{ amountFils: 50000 }, { date: '2026-09-21' }, { accountId: 'another' },
    { type: 'expense' }, { isTransfer: false }]) {
    const state = reducer(mark(base()), { type: 'editTransaction', id: 'manual', patch });
    assert.equal(state.cardDues[0].settledAt, undefined, JSON.stringify(patch));
  }
  const state = reducer(mark(base()), { type: 'editTransaction', id: 'manual', patch: { title: 'Paid online', note: 'My note' } });
  assert.equal(state.cardDues[0].settledAt, '2026-09-20T08:00:00Z');
});

test('late manual settlement uses its recorded local payment day across a UTC boundary', () => {
  let state = reducer(base(), { type: 'upsertCardDue', due: due('new', '2026-09-25') });
  state = reducer(state, { type: 'payCardDue', id: 'old', amountFils: 100000,
    transaction: { ...payment, date: '2026-09-01' }, settledAt: '2026-08-31T20:30:00Z' });
  assert.equal(build('cards').duePaidFils(state, state.cardDues.find(d => d.id === 'old')), 100000);
  assert.equal(build('cards').duePaidFils(state, state.cardDues.find(d => d.id === 'new')), 0);
});

test('an explicit settlement without a ledger row and legacy claims remain independent', () => {
  const marked = reducer(mark(base()), { type: 'payCardDue', id: 'old', amountFils: 100000,
    transaction: null, settledAt: '2026-09-21T08:00:00Z' });
  const deleted = reducer(marked, { type: 'deleteTransaction', id: 'manual' });
  assert.equal(deleted.cardDues[0].settledAt, '2026-09-21T08:00:00Z');
  const legacy = { ...base(), transactions: [payment], cardDues: [{ ...due('old', '2026-08-25'), settledAt: '2026-09-20' }] };
  assert.equal(reducer(legacy, { type: 'deleteTransaction', id: 'manual' }).cardDues[0].settledAt, '2026-09-20');
});

test('settlement ownership survives backup and rejects broken references', () => {
  const state = mark(base());
  assert.equal(state.cardDues[0].settledByTransactionId, 'manual');
  assert.equal(validate()(state), true);
  assert.equal(validate()({ ...state, transactions: [] }), false);
  const restored = reducer(base(), { type: 'restore', state });
  assert.equal(reducer(restored, { type: 'deleteTransaction', id: 'manual' }).cardDues[0].settledAt, undefined);
});

test('Mark paid credits its chosen statement on issue day even when a prior due overlaps', () => {
  const old = due('old', '2026-12-12');
  const manual = { ...payment, date: '2026-12-12' };
  for (const evidence of [{ statementDate: manual.date }, { observedAt: Date.parse('2026-12-12T09:00:00Z') }]) {
    const current = { ...due('current', '2027-01-04'), ...evidence };
    const before = { ...base(), cardDues: [old, current] };
    const state = reducer(before, { type: 'payCardDue', id: current.id, amountFils: manual.amountFils,
      transaction: manual, settledAt: '2026-12-12T10:00:00Z' });
    assert.equal(cards.duePaidFils(state, state.cardDues[1]), manual.amountFils);
    assert.equal(cards.duePaidFils(state, state.cardDues[0]), 0);
    assert.deepEqual(cards.duePayments(state, state.cardDues[1]).map(row => row.id), ['manual']);
    const deleted = reducer(state, { type: 'deleteTransaction', id: 'manual' });
    assert.equal(cards.duePaidFils(deleted, deleted.cardDues[1]), 0);
  }
});

test('an explicit manual claim survives either order of its same-day confirmation without double credit', () => {
  const current = { ...due('current', '2026-10-15'), statementDate: payment.date,
    settledAt: payment.date, settledByTransactionId: payment.id };
  const next = due('next', '2026-11-15');
  for (const id of ['a-first', 'z-last']) {
    const receipt = { ...payment, id, source: 'sms', cardPaymentSide: 'receipt' };
    const s = { ...base(), cardDues: [current, next], transactions: [receipt, payment] };
    assert.equal(cards.duePaidFils(s, current), payment.amountFils);
    assert.equal(cards.duePaidFils(s, next), 0);
    assert.equal(cards.cardStatementView(s, 'card').paidTotalFils, payment.amountFils);
  }
});

test('a linked tap keeps its day through collapse, and cannot take an earlier bank payment into a new cycle', () => {
  const observed = { ...due('current', '2026-10-15'), observedAt: Date.parse('2026-09-20T07:00:00'),
    settledAt: payment.date, settledByTransactionId: payment.id };
  const receipt = { ...payment, id: 'bank', source: 'sms', cardPaymentSide: 'receipt' };
  const s = { ...base(), cardDues: [observed], transactions: [receipt, payment] };
  assert.equal(cards.duePaidFils(s, observed), payment.amountFils);
  const earlier = { ...receipt, date: '2026-09-19' };
  assert.equal(cards.duePaidFils({ ...s, transactions: [earlier, payment] }, observed), 0);
});

test('a late manual payment reserves only its own receipt, leaving unrelated amounts in their cycle', () => {
  const old = { ...due('old', '2026-08-25'), settledAt: payment.date, settledByTransactionId: payment.id };
  const current = { ...due('current', '2026-09-25'), statementDate: '2026-09-01' };
  const receipt = { ...payment, id: 'other', source: 'sms', cardPaymentSide: 'receipt',
    date: '2026-09-12', amountFils: 30000 };
  const s = { ...base(), cardDues: [old, current], transactions: [receipt, payment] };
  assert.deepEqual(cards.duePayments(s, old).map(row => row.id), [payment.id]);
  assert.deepEqual(cards.duePayments(s, current).map(row => row.id), [receipt.id]);
  assert.equal(cards.duePaidFils(s, current), receipt.amountFils);
});

test('a date exception requires one unambiguous, live manual payment on the same account', () => {
  const d = { ...due('current', '2026-10-15'), statementDate: payment.date,
    settledAt: payment.date, settledByTransactionId: payment.id };
  const value = (transactions, target = d, more = []) => cards.duePaidFils({
    ...base(), cardDues: [target, ...more], transactions,
  }, target);
  assert.equal(value([payment], { ...d, settledAt: undefined }), 0);
  assert.equal(value([payment], { ...d, settledByTransactionId: undefined }), 0);
  assert.equal(value([{ ...payment, source: 'sms', cardPaymentSide: 'receipt' }]), 0);
  assert.equal(value([{ ...payment, accountId: 'unrelated' }]), 0);
  assert.equal(value([{ ...payment, isTransfer: false }]), 0);
  assert.equal(value([{ ...payment, date: '2026-09-19' }]), 0);
  assert.equal(value([payment, { ...payment, isTransfer: false }]), 0);
  assert.equal(value([payment], d, [{ ...d, id: 'other', dueDate: '2026-10-16' }]), 0);
  assert.equal(value([payment], { ...d, totalDueFils: 140000 }), payment.amountFils);
});

test('a partial payment belongs to the selected cycle even when a prior statement is due on issue day', () => {
  const old = due('old', payment.date);
  const current = { ...due('current', '2026-10-15'), statementDate: payment.date };
  for (const amountFils of [current.minDueFils, 30000]) {
    const manual = { ...payment, amountFils, manualStatementDueDate: current.dueDate };
    const receipt = { ...payment, amountFils, id: 'bank', source: 'sms', cardPaymentSide: 'receipt' };
    for (const transactions of [[manual], [receipt, manual], [manual, receipt]]) {
      const state = { ...base(), cardDues: [old, current], transactions };
      assert.equal(cards.duePaidFils(state, old), 0);
      assert.equal(cards.duePaidFils(state, current), amountFils);
      assert.equal(cards.duePayments(state, current).length, 1);
      assert.equal(cards.dueWithStatus(state, current, new Date(2026, 8, 20)).remainingFils, current.totalDueFils - amountFils);
    }
  }
});

test('partial and final payments remain independent across edit and undo', () => {
  const old = due('old', payment.date);
  const current = { ...due('current', '2026-10-15'), statementDate: payment.date };
  const start = { ...base(), cardDues: [old, current] };
  const partial = { ...payment, amountFils: 30000 };
  const state = reducer(start, { type: 'payCardDue', id: current.id, transaction: partial, amountFils: 30000, settledAt: null });
  assert.equal(state.transactions[0].manualStatementDueDate, current.dueDate);
  assert.equal(state.cardDues[1].settledAt, undefined);
  assert.equal(cards.duePaidFils(state, current), 30000);
  const final = { ...payment, id: 'final', amountFils: 70000 };
  const paid = reducer(state, { type: 'payCardDue', id: current.id, transaction: final, amountFils: 70000,
    settledAt: '2026-09-20T10:00:00Z' });
  assert.equal(cards.duePaidFils(paid, paid.cardDues[1]), 100000);
  assert.equal(cards.duePaidFils(paid, old), 0);
  const undone = reducer(paid, { type: 'deleteTransaction', id: final.id });
  assert.equal(cards.duePaidFils(undone, undone.cardDues[1]), 30000);
  assert.equal(cards.duePaidFils(reducer(undone, { type: 'deleteTransaction', id: partial.id }), current), 0);
  const renamed = reducer(state, { type: 'editTransaction', id: partial.id, patch: { title: 'My payment' } });
  assert.equal(cards.duePaidFils(renamed, current), 30000);
  const edited = reducer(state, { type: 'editTransaction', id: partial.id, patch: { amountFils: 20000 } });
  assert.equal(edited.transactions[0].manualStatementDueDate, undefined);
  assert.equal(cards.duePaidFils(edited, current), 0);
});

test('a receipt-only target cannot override conflicting or ambiguous settlement evidence', () => {
  const d = { ...due('current', '2026-10-15'), statementDate: payment.date };
  const tagged = { ...payment, manualStatementDueDate: d.dueDate, amountFils: 30000 };
  const paid = (transactions, extra = []) => cards.duePaidFils({ ...base(), cardDues: [d, ...extra], transactions }, d);
  assert.equal(paid([tagged]), 30000);
  assert.equal(paid([{ ...tagged, date: '2026-09-19' }]), 0);
  assert.equal(paid([{ ...tagged, source: 'sms', cardPaymentSide: 'receipt' }]), 0);
  assert.equal(paid([{ ...tagged, accountId: 'elsewhere' }]), 0);
  assert.equal(paid([{ ...tagged, manualStatementDueDate: '2026-10-16' }]), 0);
  assert.equal(paid([tagged, { ...payment, isTransfer: false }]), 0);
  assert.equal(paid([tagged], [{ ...due('other', '2026-10-16'), settledAt: payment.date, settledByTransactionId: payment.id }]), 0);
});
