'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const { planNotificationRepayments } = load('@/lib/ios-notification-repayments');
const { isValidBackupState } = load('@/lib/backup-validation');
const { cardPaymentRows } = load('@/lib/cards');

const at = +new Date(2026, 8, 18, 12);
const money = { schemaVersion: 2, currency: 'AED', exponent: 2 };
const bank = { id: 'wio', name: 'Savings', bankName: 'Wio', last4: '3001', kind: 'bank' };
const card = { id: 'enbd', name: 'Credit', last4: '4321', bankName: 'Emirates NBD', kind: 'card', cardType: 'credit' };
const id = n => '12345678-0000-4000-8000-' + String(n).padStart(12, '0');
const ref = 'a'.repeat(64);
const debit = { id: id(1), side: 'debit', observedAt: at, date: '2026-09-18', currency: 'AED',
  cardLast4: '4321', fundingBank: 'Wio', fundingLast4: '3001', amountFils: 100000, reference: ref };
const receipt = { id: id(2), side: 'receipt', observedAt: at + 10000, date: debit.date, currency: 'AED',
  cardLast4: '4321', issuer: 'Emirates NBD', amountFils: 100000, reference: ref };
const run = (payments, transactions = [], extra = {}) => {
  const state = { hydrated: true, ledgerMoney: money, accounts: [bank, card], transactions, ...extra };
  const plan = { batch: { transactions: [], updates: [] }, txCount: 0, healedCount: 0 };
  const accepted = planNotificationRepayments(payments, state, plan);
  return { ...plan.batch, accepted };
};
const saved = (payment, edits = {}) => ({ ...run([payment]).transactions[0], id: 'saved', ...edits });

test('two distinct references can prove two payments of equal value and pair their receipts in reverse', () => {
  const reference = 'b'.repeat(64);
  const result = run([debit, { ...debit, reference, id: id(3), observedAt: at + 600000 },
    { ...receipt, reference, id: id(4), observedAt: at + 610000 }, { ...receipt, observedAt: at + 620000 }]);
  assert.equal(result.accepted.size, 4);
  assert.equal(result.transactions.length, 2);
  assert.deepEqual(result.transactions.map(row => row.cardPaymentNotifications.receipt), [receipt.id, id(4)]);
  assert.equal(cardPaymentRows({ accounts: [bank, card],
    transactions: result.transactions.map((row, i) => ({ ...row, id: String(i) })) }).length, 2);
});

test('equal reference with unequal amounts, conflicting reference or distant date cannot prove a second settlement', () => {
  for (const other of [
    { ...receipt, amountFils: 99999 }, { ...receipt, reference: 'b'.repeat(64) },
    { ...receipt, date: '2026-12-27', observedAt: at + 100 * 86400000 },
  ]) {
    const result = run([debit, other]);
    assert.deepEqual([...result.accepted], [debit.id]);
    assert.equal(result.transactions.length, 1);
    assert.equal(run([other], [saved(debit)]).accepted.size, 0);
  }
});

test('a delayed receipt can bind a matching reference, never a day and amount alone', () => {
  const delayed = { ...receipt, date: '2026-09-20', observedAt: at + 2 * 86400000 };
  const row = Object.freeze(saved(debit));
  const result = run([delayed], [row]);
  assert.equal(result.transactions.length, 0);
  assert.equal(result.updates[0].repaymentLink.notifications.receipt, receipt.id);
  assert.equal(result.updates[0].repaymentLink.cashOutDate, debit.date);
  assert.equal(row.cardPaymentNotifications.receipt, undefined);
  assert.equal(run([{ ...delayed, reference: undefined }], [row]).accepted.size, 0);
});

test('ambiguous or archived endpoints, unsupported money, or manual settlements remain unposted', () => {
  for (const patch of [
    { accounts: [card, bank, { ...bank, archived: true, id: 'inactive' }] },
    { accounts: [card, { ...bank, archived: true }] }, { accounts: [card, { ...bank, bankName: 'ADCB' }] },
    { accounts: [bank, { ...card, cardType: 'debit' }] }, { ledgerMoney: { ...money, currency: 'SAR' } },
    { ledgerMoney: undefined }, { hydrated: false },
    { transactions: [{ accountId: card.id, date: debit.date, amountFils: debit.amountFils,
      type: 'income', isTransfer: true, source: 'manual' }] },
  ]) assert.equal(run([debit], [], patch).accepted.size, 0);
});

test('a legacy external bank debit cannot cause a second bank deduction or replace the verified payer', () => {
  const other = { ...bank, id: 'other', last4: '1000' };
  const accounts = [bank, other, card];
  const external = { id: 'prior', accountId: other.id, source: 'sms', date: debit.date, ts: at,
    amountFils: debit.amountFils, type: 'expense', isTransfer: true, cardPaymentSide: 'debit',
    title: 'Card payment', captureInstrument: { kind: 'credit', last4: card.last4 } };
  assert.equal(run([debit], [external], { accounts }).accepted.size, 0);
  const funded = saved(receipt, { cashOutAccountId: bank.id, cashOutDate: debit.date });
  const rows = cardPaymentRows({ accounts, transactions: [external, funded] });
  assert.equal(rows.find(row => row.id === funded.id).cashOutAccountId, bank.id);
});

test('backups accept opaque observation receipts only, with matching reference slots', () => {
  const row = saved(debit);
  const payload = row.cardPaymentNotifications;
  const valid = evidence => isValidBackupState({ transactions: [{ ...row, cardPaymentNotifications: evidence }] });
  assert.ok(valid(payload));
  for (const patch of [{ amountFils: 0 }, { debit: 'text' }, { receipt: debit.id },
    { debitRef: 'QP567891' }, { receiptRef: ref }, { body: 'Bank text' }]) {
    assert.equal(valid({ ...payload, ...patch }), false);
  }
});
