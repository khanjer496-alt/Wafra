'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { store, reducer } = require('../../perf/load-store.cjs').loadStore();
const load = require('../../universal-test/load-ts.cjs').createLoader();
const { ledgerMoneySpec } = load('@/lib/ledger-money');
const { calculatePaydayPlan } = load('@/lib/payday-plan');
const money = ledgerMoneySpec('AED');
const starting = (patch = {}) => reducer({ hydrated: false, transactions: [], accounts: [] }, {
  type: 'hydrate', state: { onboarded: true, parserVersion: require('../build/sms-parser.js').PARSER_VERSION, ledgerMoney: money, monthStartDay: 14, ...patch },
});
const set = (state, plan) => reducer(state, { type: 'setPaydayPlan', plan });

test('payday preferences are independent from the reporting month and reject unsafe backup amounts', () => {
  const before = starting();
  const plan = { day: 31, currency: 'AED', reserveFils: 5881 };
  const saved = set(before, plan);
  assert.equal(saved.monthStartDay, 14);
  assert.equal(saved.transactions, before.transactions);
  assert.deepEqual(saved.paydayPlan, plan);
  const read = paydayPlan => store.parseBackupForRestore(JSON.stringify({ app: 'wafra', version: 1,
    data: { transactions: [], ledgerMoney: money, paydayPlan } }));
  assert.deepEqual({ ...read(plan).paydayPlan }, plan);
  for (const invalid of [{ day: 0 }, { day: 32 }, { day: 4.1 }, { currency: 'SAR' },
    { reserveFils: -5 }, { reserveFils: 1.2 }, { reserveFils: 2 ** 53 }]) {
    assert.equal(set(before, { ...plan, ...invalid }).paydayPlan, undefined);
    assert.equal(read({ ...plan, ...invalid }), null);
  }
  assert.equal(read({ ...plan, purchaseFils: 2000 }), null);
  assert.equal(reducer(saved, { type: 'setLedgerMoney', ledgerMoney: ledgerMoneySpec('SAR') }).paydayPlan, undefined);
  const entry = { id: 'tx1', accountId: 'a', date: '2026-12-09', type: 'expense', title: 'Coffee',
    category: 'other', source: 'manual', amountFils: 400 };
  const first = reducer(saved, { type: 'addTransaction', ledgerMoney: ledgerMoneySpec('JPY'), transaction: entry });
  assert.equal(first.paydayPlan, undefined);
  assert.equal(set(saved, undefined).paydayPlan, undefined);
});

test('a balance refresh resolves card spending that cannot be included in a manual bank balance', () => {
  const now = new Date('2026-12-11T12:00:00');
  const bank = { id: 'bank', kind: 'bank', name: 'Main', bankName: 'A', color: '#123456', openingFils: 100000 };
  for (const kind of ['debit', 'credit', 'debit-funded-credit']) {
    const credit = kind !== 'debit';
    const card = { ...bank, id: 'card', kind: 'card', cardType: credit ? 'credit' : 'debit', openingFils: 0 };
    const tx = { id: 'entry', accountId: card.id, source: 'sms', title: 'Test', amountFils: 25000,
      date: '2026-12-10', category: 'other', type: credit ? 'income' : 'expense',
      ...(credit && { cardPaymentSide: 'receipt', cashOutAccountId: kind === 'debit-funded-credit' ? 'debit' : bank.id, isTransfer: true }) };
    const accounts = [bank, card];
    if (kind === 'debit-funded-credit') accounts.push({ ...card, id: 'debit', cardType: 'debit' });
    const ledger = starting({ accounts, transactions: [tx] });
    const input = { today: now, paydayDay: 24 };
    assert.equal(calculatePaydayPlan(ledger, input).reason, 'missing-balance');
    const updated = store.reduceSetAccountBalance(ledger, bank.id, 75000, now.getTime());
    assert.equal(updated.accounts[0].runningBalanceCheckedAt, now.getTime());
    assert.equal(updated.accounts[0].snapshotFils, undefined);
    assert.equal(calculatePaydayPlan(updated, input).cashFils, 75000);
    const purchase = { id: 'tx-' + (now.getTime() + 20) + '-1-22', accountId: bank.id, date: '2026-12-11',
      title: 'Lunch', amountFils: 1000, type: 'expense', category: 'other', source: 'manual' };
    const next = reducer(updated, { type: 'addTransaction', transaction: purchase });
    assert.equal(calculatePaydayPlan(next, input).cashFils, 74000);
    if (!credit) {
      const later = reducer(updated, { type: 'addTransaction', transaction: { ...purchase, accountId: card.id } });
      assert.equal(calculatePaydayPlan(later, input).reason, 'stale-balance');
    }
  }
});
