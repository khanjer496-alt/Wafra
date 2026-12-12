'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const { netWorthBreakdown, reliableBalanceFils } = load('@/lib/balances');
const { calculatePaydayPlan } = load('@/lib/payday-plan');
const { planNotificationRepayments } = load('@/lib/ios-notification-repayments');
const { applyHealUpdates } = load('@/lib/heal');
const { ledgerMoneySpec } = load('@/lib/ledger-money');
const { reduceSetAccountBalance } = require('../../perf/load-store.cjs').loadStore().store;

const bank = { id: 'wio', kind: 'bank', name: 'Wio', last4: '5678', openingFils: 300000 };
const card = { id: 'enbd', kind: 'card', cardType: 'credit', name: 'ENBD', last4: '4321', openingFils: 0 };
const day = '2026-09-18';
const ts = +new Date(2026, 8, 18, 12);
const debit = '11111111-2222-4333-8444-555555555555';
const receipt = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const payment = { id: 'payment', type: 'income', date: day, ts, accountId: card.id, source: 'sms', viaPush: true,
  category: 'other', title: 'Card payment', amountFils: 100000, isTransfer: true, cardPaymentSide: 'debit',
  cashOutAccountId: bank.id, cashOutDate: day, cardPaymentNotifications: { debit, receipt, amountFils: 100000 } };
const expense = { id: 'food', type: 'expense', accountId: bank.id, date: day, title: 'Lunch',
  category: 'dining', source: 'manual', amountFils: 2700 };
const state = (account = bank, transactions = [payment]) => ({
  hydrated: true, ledgerMoney: ledgerMoneySpec('AED'), accounts: [account, card], transactions, bills: [],
  cardDues: [{ id: 'due', accountId: card.id, totalDueFils: 120000, minDueFils: 3000,
    paidFils: 0, statementDate: '2026-09-05', dueDate: '2026-09-30' }],
});
const plan = data => calculatePaydayPlan(data, { today: new Date(2026, 8, 19, 10), paydayDay: 30 });
const check = (data, expected) => {
  const wallet = netWorthBreakdown(data);
  assert.equal(wallet.balanceByAccountId[bank.id], expected);
  assert.equal(reliableBalanceFils(data, data.accounts[0]), expected);
  assert.equal(wallet.totalFils, expected ?? 0);
  assert.equal(wallet.knownAccountCount, expected === null ? 0 : 1);
};

test('a single linked settlement updates the manual bank once and reserves only the unpaid card balance', () => {
  const data = state();
  const before = structuredClone(data);
  check(data, 200000);
  check(JSON.parse(JSON.stringify(data)), 200000);
  const estimate = plan(data);
  assert.equal(estimate.cashFils, 200000);
  assert.equal(estimate.cardsFils, 20000);
  assert.equal(estimate.remainingFils, 180000);
  assert.deepEqual(data, before);
  check(state(bank, [payment, expense]), 197300);
  check(state({ ...bank, openingFils: 1000 }), -99000);
  check(state(bank, [{ ...payment, cardPaymentSide: 'receipt', date: '2026-09-19', ts: ts + 86400000 }]), 200000);
});

test('refreshing a manual balance covers previous debits and leaves subsequent entries live', () => {
  const data = state({ ...bank, runningBalanceCheckedAt: ts - 1000 }, [payment, expense]);
  check(data, 197300);
  assert.equal(plan(data).cashFils, 197300);
  const updated = reduceSetAccountBalance(data, bank.id, 175000, ts + 1000);
  check(updated, 175000);
  assert.equal(plan(updated).cashFils, 175000);
  const later = { ...updated, transactions: [...updated.transactions, { ...expense, id: 'another' }] };
  check(later, 172300);
  assert.equal(plan(later).cashFils, 172300);
  check(state({ ...bank, runningBalanceCheckedAt: ts + 1000 }, [{ ...payment, ts: ts + 5000, textClock: ts }]), 300000);
});

test('the bank debit clock wins in both delivery orders, even if the receipt came first', () => {
  const checkedAt = ts + 10000;
  const manual = { ...bank, runningBalanceCheckedAt: checkedAt };
  const quote = { ...bank, snapshotKind: 'balance', snapshotFils: 230000, snapshotTs: checkedAt };
  for (const side of ['debit', 'receipt']) {
    const lateDebit = { ...payment, cardPaymentSide: side, cashOutTs: ts + 60000,
      ts: side === 'receipt' ? ts : ts + 60000, textClock: side === 'receipt' ? ts : undefined };
    const earlyDebit = { ...payment, cardPaymentSide: side, cashOutTs: ts,
      ts: side === 'receipt' ? ts + 60000 : ts, textClock: side === 'receipt' ? ts + 60000 : undefined };
    check(state(manual, [lateDebit]), 200000);
    assert.equal(plan(state(manual, [lateDebit])).cashFils, 200000);
    check(state(quote, [lateDebit]), null);
    assert.equal(plan(state(quote, [lateDebit])).reason, 'stale-balance');
    check(state(manual, [earlyDebit]), 300000);
    check(state(quote, [earlyDebit]), 230000);
    assert.equal(plan(state(quote, [earlyDebit])).cashFils, 230000);
    check(state(quote, [{ ...lateDebit, cashOutTs: checkedAt }]), 230000);
  }
});

test('separate imports preserve the later debit across relaunch in either order', () => {
  const paid = { cardLast4: card.last4, amountFils: payment.amountFils, currency: 'AED', date: day };
  const first = { ...paid, id: receipt, side: 'receipt', observedAt: ts, issuer: 'Emirates NBD' };
  const second = { ...paid, id: debit, side: 'debit', observedAt: ts + 60000, fundingBank: 'Wio', fundingLast4: bank.last4 };
  for (const order of [[first, second], [second, first]]) {
    const data = state({ ...bank, bankName: 'Wio', runningBalanceCheckedAt: ts + 10000 }, []);
    data.accounts[1] = { ...card, bankName: first.issuer };
    for (const record of order) {
      const batch = { transactions: [], updates: [] };
      const accepted = planNotificationRepayments([record], data, { batch, txCount: 0, healedCount: 0 });
      assert.ok(accepted.has(record.id));
      data.transactions = JSON.parse(JSON.stringify([
        ...applyHealUpdates(data.transactions, batch.updates), ...batch.transactions.map(row => ({ id: 'paid', ...row })),
      ]));
    }
    assert.equal(data.transactions.length, 1);
    assert.equal(data.transactions[0].cashOutTs, second.observedAt);
    check(data, 200000);
    assert.equal(plan(data).cashFils, 200000);
  }
});

test('equal same-day instalments need distinct references and debit clocks', () => {
  const instalment = (id, at, ref) => ({ ...payment, id, cashOutTs: at, ts: at,
    cardPaymentNotifications: { amountFils: payment.amountFils, debit: id, debitRef: ref.repeat(64) } });
  const first = instalment(debit, ts, 'a');
  check(state(bank, [first, instalment(receipt, ts + 300000, 'b')]), 100000);
  check(state(bank, [first, instalment(receipt, ts + 300000, 'a')]), null);
  check(state(bank, [first, instalment(receipt, ts, 'b')]), null);
});

test('a newer quote is authoritative, an older quote or unreliable timing leaves the figure unknown', () => {
  const quoted = { ...bank, snapshotFils: 150000, snapshotKind: 'balance', snapshotTs: ts };
  check(state(quoted), 150000);
  check(state({ ...quoted, snapshotTs: ts + 1000 }), 150000);
  check(state({ ...quoted, snapshotTs: undefined }), null);
  check(state(quoted, [{ ...payment, ts: undefined }]), null);
  const old = state({ ...quoted, snapshotTs: ts - 1000 });
  check(old, null);
  assert.equal(plan(old).reason, 'stale-balance');
  const updated = reduceSetAccountBalance(old, bank.id, 100000, ts + 1000);
  check(updated, 100000);
  assert.equal(plan(updated).cashFils, 100000);
  check(state({ ...quoted, snapshotTs: ts + 86400000 }, [
    { ...payment, cardPaymentSide: 'receipt', date: '2026-09-19', ts: ts + 86405000 },
  ]), 150000);
});

test('ambiguous duplicates and conflicting evidence cannot produce a second debit or an estimate', () => {
  for (const rows of [
    [payment, { ...payment, id: 'replay' }],
    [payment, { ...expense, amountFils: payment.amountFils, isTransfer: true }],
    [payment, { ...expense, amountFils: payment.amountFils, source: 'sms' }],
    [{ ...payment, amountFils: 50000 }], [{ ...payment, paymentFlowSide: 'funding' }],
    [{ ...payment, cashOutDate: '2026-02-31' }], [{ ...payment, cashOutTs: 0 }],
  ]) {
    const data = state(bank, rows);
    check(data, null);
    assert.equal(plan(data).ready, false);
  }
  const duplicate = state(bank, [payment, { ...expense, amountFils: payment.amountFils }]);
  check(reduceSetAccountBalance(duplicate, bank.id, 200000, ts + 5000), 200000);
});

test('unlinked notifications and legacy settlement rows never create a bank debit', () => {
  check(state(bank, [{ ...payment, cashOutAccountId: undefined }]), 300000);
  const legacy = state(bank, [{ ...payment, cardPaymentNotifications: undefined }]);
  check(legacy, 300000);
  assert.equal(plan(legacy).reason, 'missing-balance');
});

test('a bank Message with saved funding and credit-card identity needs no notification UUID', () => {
  const sms = { ...payment, cardPaymentNotifications: undefined, viaPush: undefined, smsKey: 'h' + 'a'.repeat(64),
    captureInstrument: { kind: 'credit', last4: card.last4 } };
  const data = state(bank, [sms]);
  check(data, 200000);
  assert.equal(plan(data).cashFils, 200000);
  check(reduceSetAccountBalance(data, bank.id, 175000, ts + 100), 175000);
  check(state(bank, [{ ...sms, smsKey: undefined, messageObservationId: debit }]), 200000);
  check(state(bank, [{ ...sms, captureInstrument: { kind: 'credit', last4: '0000' } }]), null);
  for (const patch of [{ smsKey: undefined }, { captureInstrument: undefined }, { viaPush: true },
    { captureSource: 'pdf' }, { captureSource: 'csv' }, { bestEffort: {} }]) {
    const uncertain = state(bank, [{ ...sms, ...patch }]);
    check(uncertain, 300000);
    assert.equal(plan(uncertain).reason, 'missing-balance');
  }
});
