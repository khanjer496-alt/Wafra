'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const { summarizeCashOutflow } = load('@/lib/cash-flow');
const { setMonthStartDay } = load('@/lib/format');
const { UNASSIGNED_INCOME_ACCOUNT_ID, UNASSIGNED_TRANSACTION_ACCOUNT_ID } = load('@/lib/ledger');
const { TRANSFER_NORMALIZATION_VERSION } = load('@/lib/transfer-reconciliation');
const { executeAssistantTool } = load('@/lib/wafra-assistant');

const bank = { id: 'bank', name: 'Bank', kind: 'bank', openingFils: 0 };
const card = { id: 'card', name: 'Card', kind: 'card', cardType: 'credit', openingFils: 0 };
const expense = (id, date, extra = {}) => ({ id, date, accountId: bank.id, title: 'Coffee',
  amountFils: 500, type: 'expense', category: 'dining', source: 'sms', ...extra });
const receipt = (id, date) => expense(id, date, { type: 'income', accountId: card.id, amountFils: 100000,
  isTransfer: true, cardPaymentSide: 'receipt', category: 'other', title: 'Card payment' });
const state = transactions => ({ transactions, accounts: [bank, card], cardDues: [],
  transferInternalIds: [], transferNormalizationVersion: TRANSFER_NORMALIZATION_VERSION });
const ask = (s, key, extra = {}) => executeAssistantTool(s, {
  tool: 'cash-outflow', period: { mode: 'month', key }, ...extra,
}, new Date('2026-09-15T12:00:00Z'));

test('Ask cash evidence and coverage use the funding date and account, never unrelated spending', () => {
  const payment = Object.freeze(receipt('receipt', '2026-09-01'));
  const debit = expense('debit', '2026-08-31', { amountFils: 100000, isTransfer: true,
    title: 'Card payment', category: 'other', cardPaymentSide: 'debit' });
  const s = state([payment, debit, expense('shopping', '2026-08-20', { accountId: 'card' })]);
  const answer = ask(s, '2026-08');
  assert.equal(answer.data.totalFils, 100000);
  assert.deepEqual(answer.evidence[0].transactionIds, ['receipt']);
  assert.deepEqual(answer.evidence[0].effectiveDates, { receipt: '2026-08-31' });
  assert.deepEqual(answer.evidence[0].effectiveAccountNames, { receipt: 'Bank' });
  assert.deepEqual(answer.evidence[0].accountNames, ['Bank']);
  assert.equal(answer.evidence[0].totalFils, answer.data.totalFils);
  assert.equal(answer.coverage.firstDate, '2026-08-31');
  assert.equal(answer.coverage.lastDate, '2026-08-31');
  assert.equal(answer.coverage.recordCount, 1);
  assert.equal(answer.coverage.accountCount, 1);
  const all = executeAssistantTool(s, { tool: 'cash-outflow', period: { mode: 'all' } });
  assert.equal(all.evidence[0].from, '2026-08-31');
  assert.equal(all.evidence[0].to, '2026-08-31');
  const cardOnly = ask(s, '2026-08', { accountIds: ['card'] });
  assert.equal(cardOnly.data.totalFils, 0);
  assert.equal(cardOnly.coverage.recordCount, 0);
  assert.equal(cardOnly.evidence, undefined);
  assert.equal(ask(s, '2026-09').coverage.recordCount, 0);
});

test('Ask suppresses ambiguous id-based proof without dropping contributing cash movements', () => {
  const s = state([expense('shared', '2026-09-05'), receipt('shared', '2026-09-02'),
    expense('visible', '2026-08-02')]);
  const answer = ask(s, '2026-09');
  assert.equal(answer.data.totalFils, 100500);
  assert.equal(answer.coverage.recordCount, 2);
  assert.equal(answer.coverage.firstDate, '2026-09-02');
  assert.equal(answer.coverage.lastDate, '2026-09-05');
  assert.equal(answer.evidence, undefined, 'a partial proof would not add up and a shared id can open the wrong entry');
  assert.equal(ask(s, '2026-09', { accountIds: ['bank'] }).evidence, undefined,
    'a filtered-out duplicate can still shadow the contributing id in the entry sheet');
  assert.deepEqual(ask(s, '2026-08').evidence[0].transactionIds, ['visible']);
});

test('a legacy id collision cannot turn an unrelated purchase into another card repayment', () => {
  const purchase = expense('shared', '2026-08-20');
  const payment = receipt('shared', '2026-09-03');
  for (const rows of [[purchase, payment], [payment, purchase]]) {
    const s = state(rows);
    assert.equal(summarizeCashOutflow(s, '2026-08').totalFils, 500);
    assert.equal(summarizeCashOutflow(s, '2026-09').totalFils, 100000);
    const all = summarizeCashOutflow(s, { mode: 'all' });
    assert.equal(all.accountOutflowFils, 500);
    assert.equal(all.cardPaymentsFils, 100000);
  }
  assert.equal(summarizeCashOutflow(state([payment, payment]), '2026-09').totalFils, 100000);
});

test('a derived cross-month payment stays attached to its own posting across ledger edits', () => {
  const purchase = expense('shared', '2026-09-01');
  const payment = receipt('shared', '2026-09-01');
  const debit = expense('debit', '2026-08-31', { amountFils: 100000, isTransfer: true,
    title: 'Card payment', category: 'other', cardPaymentSide: 'debit' });
  const s = state([purchase, payment, debit]);
  assert.equal(summarizeCashOutflow(s, '2026-09').totalFils, 500);
  assert.equal(summarizeCashOutflow(s, '2026-08').cardPaymentsFils, 100000);
  const withoutDebit = { ...s, transactions: [purchase, payment] };
  assert.equal(summarizeCashOutflow(withoutDebit, '2026-08').totalFils, 0);
  assert.equal(summarizeCashOutflow(withoutDebit, '2026-09').totalFils, 100500);
  const debitOnly = { ...s, transactions: [debit, debit] };
  assert.equal(summarizeCashOutflow(debitOnly, '2026-08').totalFils, 100000);
});

test('unassigned and income-only placeholders cannot prove immediate funding for a purchase', () => {
  const s = state([UNASSIGNED_INCOME_ACCOUNT_ID, UNASSIGNED_TRANSACTION_ACCOUNT_ID]
    .map(accountId => expense(accountId, '2026-09-08', { accountId })));
  const summary = summarizeCashOutflow(s, '2026-09');
  assert.equal(summary.totalFils, 0);
  assert.equal(summary.transactionIds.size, 0);
});

test('settlements crossing the period count once in original row order, including unsorted histories', () => {
  const newer = { ...receipt('newer', '2026-10-01'), cashOutDate: '2026-09-30', cashOutAccountId: 'bank' };
  const normal = expense('normal', '2026-09-14');
  const older = { ...receipt('older', '2026-08-31'), cashOutDate: '2026-09-01', cashOutAccountId: 'bank' };
  const outside = { ...receipt('outside', '2026-09-01'), cashOutDate: '2026-08-31', cashOutAccountId: 'bank' };
  for (const rows of [[newer, normal, outside, older], [outside, normal, older, newer]]) {
    const s = state(rows);
    const result = summarizeCashOutflow(s, '2026-09');
    assert.equal(result.totalFils, 200500);
    assert.deepEqual([...result.transactionIds], rows.filter(row => row !== outside).map(row => row.id));
    assert.equal(summarizeCashOutflow(s, '2026-10').totalFils, 0);
    assert.equal(summarizeCashOutflow(s, '2026-08').totalFils, 100000);
    assert.equal(summarizeCashOutflow(s, '2026-09', { live: new Set(['card']) }).totalFils, 0);
    assert.equal(summarizeCashOutflow(s, '2026-09', { internal: new Set(['normal']) }).totalFils, 200000);
    assert.equal(summarizeCashOutflow({ ...s, accounts: [{ ...bank, archived: true }, card] }, '2026-09').totalFils, 0);
    try {
      setMonthStartDay(25);
      assert.equal(summarizeCashOutflow(s, '2026-09').totalFils, 100000);
    } finally { setMonthStartDay(1); }
  }
});

test('a warm period query does not re-read unrelated rows or reclassify the same payments', () => {
  let touches = 0;
  const rows = Array.from({ length: 15000 }, (_, i) => {
    const date = i < 7500 ? '2026-09-01' : i < 7503 ? '2026-08-01' : '2025-01-01';
    return Object.freeze({ ...expense(String(i), date), get date() { touches++; return date; },
      get accountId() { touches++; return bank.id; } });
  });
  const s = state(Object.freeze(rows));
  summarizeCashOutflow(s, '2026-09');
  touches = 0;
  const result = summarizeCashOutflow(s, '2026-08');
  assert.equal(result.totalFils, 1500);
  assert.ok(touches < 100, `visited ${touches} fields to total three rows`);
  touches = 0;
  const answer = ask(s, '2026-08');
  assert.equal(answer.data.totalFils, 1500);
  assert.equal(answer.coverage.recordCount, 3);
  assert.ok(touches < 100, `Ask visited ${touches} fields while building proof`);
});
