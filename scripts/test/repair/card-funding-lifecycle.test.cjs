'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { reducer, build } = require('../../perf/load-store.cjs').loadStore();
const { mergeDuplicateAccounts, mergeRenewedCard, repairCardPaymentAccounts } = build('accounts');
const { summarizeCashOutflow } = build('cash-flow');

const bank = Object.freeze({ id: 'bank', kind: 'bank', name: 'FAB Account •0004', last4: '0004',
  bankName: 'FAB', color: '#123456', openingFils: 0, snapshotFils: 250000, snapshotTs: 1000, snapshotKind: 'balance' });
const card = Object.freeze({ id: 'card', kind: 'card', name: 'FAB Credit Card •5793', last4: '5793',
  bankName: 'FAB', cardType: 'credit', color: '#abcdef', openingFils: 0 });
const receipt = Object.freeze({ id: 'received', accountId: card.id, type: 'income', amountFils: 9000,
  category: 'other', date: '2026-09-01', source: 'sms', title: 'Card payment', isTransfer: true,
  cardPaymentNotifications: { amountFils: 9000, debit: '40000000-0000-0000-0000-000000000001', receipt: '40000000-0000-0000-0000-000000000002' },
  cardPaymentSide: 'receipt', cashOutAccountId: bank.id, cashOutDate: '2026-08-31' });
const state = (patch = {}) => ({
  onboarded: true, marketId: 'AE', ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 },
  accounts: [bank, card], transactions: [receipt], accountHints: {}, bills: [], cardDues: [], ...patch,
});
const hydrate = (patch = {}) => reducer({ hydrated: false, accounts: [], transactions: [] },
  { type: 'hydrate', state: state(patch) });
const detached = row => {
  assert.equal(row.id, receipt.id);
  assert.deepEqual(row.cardPaymentNotifications, receipt.cardPaymentNotifications);
  assert.equal(Object.hasOwn(row, 'cashOutAccountId'), false);
  assert.equal(Object.hasOwn(row, 'cashOutDate'), false);
};

test('folding duplicated imports remaps both IDs, including a pinned receipt across hydration', () => {
  const pinned = { ...receipt, userEdited: true, titleEdited: true, title: 'My own title', note: 'Preserve this' };
  const patch = { transactions: [pinned], accounts: [bank, { ...bank, id: 'new-bank', snapshotTs: 2000 },
    card, { ...card, id: 'new-card', snapshotTs: 2000, snapshotFils: 15000, snapshotKind: 'outstanding' }] };
  const expected = { ...pinned, accountId: 'new-card', cashOutAccountId: 'new-bank' };
  for (const merged of [mergeDuplicateAccounts(state(patch)), hydrate(patch)]) {
    assert.equal(merged.accounts.length, 2);
    assert.deepEqual(merged.transactions, [expected]);
    assert.equal(mergeDuplicateAccounts(merged), merged);
    assert.equal(summarizeCashOutflow(merged, '2026-08').cardPaymentsFils, 9000);
    assert.equal(summarizeCashOutflow(merged, '2026-09').cardPaymentsFils, 0);
  }
  assert.equal(pinned.cashOutAccountId, bank.id);
});

test('a funding-only debit card is not an empty generated artifact, and a confirmed renewal follows its survivor', () => {
  const debit = { ...card, id: 'debit', cardType: 'debit', name: 'FAB Debit Card •5793' };
  const payment = { ...receipt, cashOutAccountId: debit.id };
  const before = state({ accounts: [card, debit], transactions: [payment] });
  assert.equal(mergeDuplicateAccounts(before), before);
  const next = { ...debit, id: 'replacement', last4: '1222' };
  const renewed = mergeRenewedCard({ ...before, accounts: [...before.accounts, next] }, debit.id, next.id);
  assert.deepEqual(renewed.transactions, [{ ...payment, cashOutAccountId: next.id }]);
  const collapsed = mergeRenewedCard(before, debit.id, card.id);
  detached(collapsed.transactions[0]);
});

test('deleting the funding account preserves the card receipt, unrelated entries and its settled statement', () => {
  const spent = { id: 'spent', accountId: bank.id, category: 'other', date: '2026-09-01', amountFils: 100,
    type: 'expense', source: 'manual', title: 'Market' };
  const unrelated = { ...spent, id: 'other', accountId: card.id, date: '2026-08-09' };
  const marked = { id: 'due', accountId: card.id, totalDueFils: 9000, minDueFils: 450, paidFils: 0,
    dueDate: '2026-09-02', settledAt: '2026-09-01', settledByTransactionId: receipt.id };
  const before = hydrate({ transactions: [spent, receipt, unrelated], cardDues: [marked] });
  const after = reducer(before, { type: 'deleteAccount', id: bank.id });
  assert.equal(after.transactions.length, 2);
  assert.deepEqual(after.transactions[1], unrelated);
  detached(after.transactions[0]);
  assert.equal(after.transactions[0].accountId, card.id);
  assert.equal(after.cardDues[0].settledByTransactionId, receipt.id);
  assert.equal(before.transactions.find(row => row.id === receipt.id).cashOutDate, receipt.cashOutDate);
  assert.equal(reducer(after, { type: 'deleteAccount', id: card.id }).transactions.length, 0);
});

test('account repair clears dangling or circular funding without inventing a replacement', () => {
  for (const id of ['gone', card.id]) {
    const patch = { transactions: [{ ...receipt, cashOutAccountId: id, userEdited: true }] };
    detached(repairCardPaymentAccounts(state(patch)).transactions[0]);
    detached(hydrate(patch).transactions[0]);
  }
  const { cashOutAccountId: _account, ...dated } = receipt;
  const prior = state({ transactions: [dated] });
  assert.equal(repairCardPaymentAccounts(prior), prior);
  const corrected = repairCardPaymentAccounts(state({ transactions: [
    { ...receipt, accountId: bank.id, title: 'Card •5793 payment' },
  ] }));
  assert.deepEqual(corrected.transactions[0], { ...receipt, title: 'Card •5793 payment' });
});

test('financial edits revoke funding evidence, cosmetic edits keep it and cannot forge a new source', () => {
  const before = hydrate();
  const edit = patch => reducer(before, { type: 'editTransaction', id: receipt.id, patch }).transactions[0];
  for (const patch of [{ amountFils: 7000 }, { date: '2026-09-02' }, { accountId: bank.id },
    { type: 'expense' }, { isTransfer: false }, { cardPaymentSide: 'debit' }, { paymentFlowSide: 'receipt' }]) {
    const edited = edit(patch);
    detached(edited);
    assert.equal(edited.userEdited, true);
  }
  const renamed = edit({ title: 'Paid online', note: 'Done', date: receipt.date, amountFils: receipt.amountFils,
    cashOutAccountId: 'fake', cashOutDate: '2025-01-01' });
  assert.equal(renamed.cashOutAccountId, bank.id);
  assert.equal(renamed.cashOutDate, receipt.cashOutDate);
  assert.equal(renamed.titleEdited, true);
  assert.equal(renamed.note, 'Done');
  const { cashOutAccountId: _account, ...dated } = receipt;
  detached(reducer(hydrate({ transactions: [dated] }), { type: 'editTransaction', id: dated.id,
    patch: { amountFils: 4000 } }).transactions[0]);
});
