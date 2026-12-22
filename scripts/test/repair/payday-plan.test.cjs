'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const { calculatePaydayPlan, nextPayday, repricePaydayPlan } = load('@/lib/payday-plan');
const { getMonthStartDay, setMonthStartDay } = load('@/lib/format');
const { ledgerMoneySpec } = load('@/lib/ledger-money');
const { UNASSIGNED_INCOME_ACCOUNT_ID, UNASSIGNED_TRANSACTION_ACCOUNT_ID } = load('@/lib/ledger');

const day = iso => new Date(`${iso}T12:00:00`);
const today = day('2026-12-11');
const bank = { id: 'bank', kind: 'bank', name: 'Everyday', openingFils: 100001 };
const credit = { id: 'credit', kind: 'card', name: 'Gold', cardType: 'credit', openingFils: 0 };
const bill = (id, dueDay, patch = {}) => ({ id, title: id, category: 'utilities', dueDay,
  amountFils: 1500, paidMonths: [], ...patch });
const due = (patch = {}) => ({ id: 'statement', accountId: 'credit', dueDate: '2026-12-22',
  totalDueFils: 20000, minDueFils: 1000, paidFils: 0, ...patch });
const entry = (patch = {}) => ({ id: 'tx', date: '2026-12-10', type: 'expense', title: 'Local shop',
  category: 'other', accountId: bank.id, amountFils: 1150, ...patch });
const state = (patch = {}) => ({ hydrated: true, ledgerMoney: ledgerMoneySpec('AED'), accounts: [bank],
  historyImport: null, bills: [], cardDues: [], transactions: [], ...patch });
const plan = (patch = {}, input = {}) => calculatePaydayPlan(state(patch), { today, paydayDay: 25, ...input });
const blocked = (reason, patch, input) => assert.deepEqual(plan(patch, input), { ready: false, reason });

test('payday is strictly next, clamped independently each month, including leap days', () => {
  assert.equal(nextPayday('2026-01-31', 31), '2026-02-28');
  assert.equal(nextPayday('2028-02-25', 31), '2028-02-29');
  assert.equal(nextPayday('2028-02-29', 31), '2028-03-31');
  assert.equal(nextPayday('2026-12-25', 25), '2027-01-25');
  assert.equal(nextPayday('2026-02-30', 22), '');
  assert.equal(nextPayday('2026-12-25', 0), '');
  const nearMidnight = new Date(2026, 2, 7, 23, 59);
  assert.equal(plan({}, { today: nearMidnight, paydayDay: 9 }).days, 2);
});

test('available cash uses signed bank and cash balances, never debit-card duplicates, limits or credit debt', () => {
  const result = plan({
    accounts: [bank, { ...bank, id: 'cash', kind: 'cash', openingFils: 1000 },
      { ...bank, id: 'overdraft', openingFils: -5000 }, { ...bank, id: 'old', archived: true },
      { ...bank, id: 'debit', kind: 'card', cardType: 'debit', snapshotKind: 'balance', snapshotFils: 100001 },
      { ...credit, snapshotKind: 'outstanding', snapshotFils: 9999, creditLimitFils: 1000000 }],
    transactions: [entry(), entry({ id: 'purchase', accountId: credit.id })],
    bills: [bill('rent', 10), bill('telecom', 25), bill('later', 26)],
    cardDues: [due({ paidFils: 5500 })],
  }, { reserveFils: 17000, purchaseFils: 250 });
  assert.equal(result.cashFils, 94851);
  assert.equal(result.cardsFils, 14500);
  assert.equal(result.billsFils, 3000);
  assert.equal(result.remainingFils, 60101);
  assert.equal(result.days, 14);
  assert.equal(result.dailyFils, 4292);
  assert.deepEqual(result.commitments.map(x => [x.kind, x.id, x.title, x.dueISO, x.amountFils]), [
    ['bill', 'rent', 'rent', '2026-12-10', 1500],
    ['card', 'statement', 'Gold', '2026-12-22', 14500],
    ['bill', 'telecom', 'telecom', '2026-12-25', 1500],
  ]);
});

test('zero and three-decimal ledgers use the same integer math, and repricing never mutates the ledger or plan', () => {
  for (const currency of ['JPY', 'KWD']) {
    const original = state({ ledgerMoney: ledgerMoneySpec(currency), bills: [bill('rent', 15)] });
    const copy = structuredClone(original);
    const input = { today, paydayDay: 25, purchaseFils: 10000 };
    const estimate = calculatePaydayPlan(original, input);
    const revised = repricePaydayPlan(estimate, 99, 100000);
    assert.equal(estimate.remainingFils, 88501);
    assert.deepEqual(revised, calculatePaydayPlan(original, { ...input, reserveFils: 99, purchaseFils: 100000 }));
    assert.equal(revised.remainingFils, -1598);
    assert.equal(revised.dailyFils, 0);
    assert.equal(revised.commitments, estimate.commitments);
    assert.deepEqual(original, copy);
  }
  const missing = plan({ accounts: [] });
  assert.equal(repricePaydayPlan(missing, 50, 0), missing);
  assert.equal(repricePaydayPlan(plan(), -1, 0).reason, 'invalid-input');
});

test('reconciled expenses and manually paid months suppress just those occurrences', () => {
  const result = plan({ bills: [bill('water', 3), bill('telephone', 25, { paidMonths: ['2026-12'] }),
    bill('gym', 6, { paidMonths: ['2027-01'] }), bill('insurance', 5, { yearlyOnISO: '2024-01-05' })],
    transactions: [entry({ title: 'water', amountFils: 1500, date: '2026-12-03' })] },
  { today: day('2026-12-28'), paydayDay: 6 });
  assert.deepEqual(result.commitments.map(x => [x.id, x.dueISO]),
    [['gym', '2026-12-06'], ['water', '2027-01-03'], ['insurance', '2027-01-05']]);
  assert.equal(result.cashFils, 98501);
});

test('short months and salary-month paid flags use Bills recurrence without changing the month setting', () => {
  const prior = getMonthStartDay();
  try {
    setMonthStartDay(25);
    const result = plan({ bills: [
      bill('loan', 31), bill('water', 1, { paidMonths: ['2026-01'] }),
      bill('annual', 29, { yearlyOnISO: '2024-02-29' }),
    ] }, { today: day('2026-02-02'), paydayDay: 31 });
    assert.deepEqual(result.commitments.map(x => [x.id, x.dueISO]),
      [['loan', '2026-01-31'], ['annual', '2026-02-28'], ['loan', '2026-02-28']]);
    assert.equal(getMonthStartDay(), 25);
  } finally { setMonthStartDay(prior); }
});

test('prior unpaid notices carry forward once, future notices cannot invent earlier bills', () => {
  const past = bill('water', 28, { autoDetected: true, statedDueDate: '2026-02-28' });
  const future = bill('energy', 2, { autoDetected: true, statedDueDate: '2026-04-02' });
  const input = { today: day('2026-03-10'), paydayDay: 20 };
  const result = plan({ bills: [past, future] }, input);
  assert.deepEqual(result.commitments.map(x => [x.id, x.dueISO]), [['water', '2026-02-28']]);
  assert.equal(plan({ bills: [{ ...past, paidMonths: ['2026-02'] }] }, input).billsFils, 0);
  blocked('stale-due', { bills: [past] });
});

test('only the latest statement counts, credit payments are applied once, and late unpaid cards stay visible', () => {
  const data = { accounts: [bank, credit], cardDues: [
    due({ id: 'superseded', dueDate: '2026-10-04' }),
    due({ id: 'reminder', totalDueFils: 18000 }), due(),
  ], transactions: [entry({ accountId: credit.id, amountFils: 4000, type: 'income',
    title: 'Card payment', source: 'manual', isTransfer: true })] };
  assert.equal(plan(data).cardsFils, 16000);
  assert.equal(plan(data).cashFils, 100001);
  assert.equal(plan(data).commitments.length, 1);
  assert.equal(plan({ ...data, cardDues: [due({ dueDate: '2026-12-26' })] }).cardsFils, 0);
  assert.equal(plan({ ...data, cardDues: [due({ dueDate: '2026-12-08' })], transactions: [] }).cardsFils, 20000);
  assert.equal(plan({ ...data, cardDues: [due({ paidFils: 20000 })], transactions: [] }).cardsFils, 0);
  blocked('stale-due', { ...data, cardDues: [due({ dueDate: '2026-11-09' })] });
  blocked('invalid-data', { ...data, accounts: [bank, { ...credit, archived: true }] });
  assert.equal(plan({ ...data, accounts: [bank, { ...credit, archived: true }],
    cardDues: [due({ paidFils: 20000 })] }).cardsFils, 0);
});

test('incomplete, stale and out-of-order balances never yield a partial cash total', () => {
  const quote = { ...bank, bankName: 'Example', snapshotKind: 'balance', snapshotFils: 24750,
    snapshotTs: day('2026-12-10').getTime() };
  blocked('no-cash-account', { accounts: [credit, { ...bank, archived: true }] });
  blocked('missing-balance', { accounts: [bank, { ...bank, id: 'cash', kind: 'cash' }],
    transactions: [entry({ source: 'sms' })] });
  blocked('missing-balance', { accounts: [{ ...quote, snapshotTs: undefined }] });
  blocked('missing-balance', { accounts: [{ ...quote, snapshotKind: 'limit' }] });
  blocked('stale-balance', { accounts: [{ ...quote, snapshotTs: day('2026-11-27').getTime() }] });
  blocked('stale-balance', { accounts: [{ ...quote, snapshotTs: day('2026-12-12').getTime() }] });
  blocked('stale-balance', { accounts: [quote], transactions: [entry({ date: '2026-12-11' })] });
  blocked('stale-balance', { accounts: [quote], transactions: [entry({ ts: quote.snapshotTs + 1 })] });
  blocked('stale-balance', { accounts: [quote, { ...credit, bankName: 'Example', cardType: 'debit' }],
    transactions: [entry({ accountId: credit.id, date: '2026-12-11' })] });
  const current = plan({ accounts: [quote], transactions: [entry({ source: 'sms', ts: quote.snapshotTs })] });
  assert.equal(current.cashFils, 24750);
});

test('a linked debit-card purchase requires a current bank quote and never reduces that quote again', () => {
  const checking = { ...bank, bankName: 'Example' };
  const debit = { ...credit, cardType: 'debit', bankName: 'Example' };
  const transactions = [entry({ accountId: debit.id, source: 'sms' })];
  blocked('missing-balance', { accounts: [checking, debit], transactions });
  const quoted = { ...checking, snapshotKind: 'balance', snapshotFils: 3200, snapshotTs: today.getTime() };
  assert.equal(plan({ accounts: [quoted, debit], transactions }).cashFils, 3200);
});

test('a card receipt recorded on another account needs evidence of its cash outflow', () => {
  const settlement = entry({ accountId: credit.id, type: 'income', title: 'Card payment', source: 'sms',
    cardPaymentSide: 'receipt', cashOutAccountId: bank.id, isTransfer: true, amountFils: 4000 });
  const ledger = { accounts: [bank, credit], transactions: [settlement], cardDues: [due()] };
  blocked('missing-balance', ledger);
  const quote = { ...bank, snapshotKind: 'balance', snapshotFils: 50000, snapshotTs: today.getTime() };
  const current = plan({ ...ledger, accounts: [quote, credit] });
  assert.equal(current.cardsFils, 16000);
  assert.equal(current.remainingFils, 34000);
  blocked('stale-balance', { ...ledger, accounts: [{ ...quote, snapshotTs: day('2026-12-09').getTime() }, credit] });
  blocked('missing-account', { ...ledger, transactions: [{ ...settlement, cashOutAccountId: 'deleted' }] });
});

test('same-day expenses without a clock require a confirmed balance or an exact quoted post-debit balance', () => {
  const quote = { ...bank, snapshotKind: 'balance', snapshotFils: 50000, snapshotTs: day('2026-12-10').getTime() };
  blocked('stale-balance', { accounts: [quote], transactions: [entry()] });
  blocked('stale-balance', { accounts: [quote], transactions: [entry({ statedBalanceFils: 45000 })] });
  assert.equal(plan({ accounts: [quote], transactions: [entry({ statedBalanceFils: 50000 })] }).cashFils, 50000);
  const manual = { ...quote, manualSnapshotTs: quote.snapshotTs };
  assert.equal(plan({ accounts: [manual], transactions: [entry()] }).cashFils, 50000);
  blocked('stale-balance', { accounts: [manual], transactions: [entry({ ts: quote.snapshotTs + 1 })] });
});

test('unassigned income contributes nothing while unresolved outflows need an account', () => {
  for (const accountId of [UNASSIGNED_INCOME_ACCOUNT_ID, UNASSIGNED_TRANSACTION_ACCOUNT_ID]) {
    assert.equal(plan({ transactions: [entry({ accountId, type: 'income' })] }).cashFils, bank.openingFils);
  }
  for (const accountId of [UNASSIGNED_TRANSACTION_ACCOUNT_ID, 'deleted', '__unassigned-transfer__:bank:unknown']) {
    blocked('missing-account', { transactions: [entry({ accountId })] });
  }
});

test('invalid money, unsafe arithmetic and incomplete history fail closed', () => {
  for (const input of [{ paydayDay: 32 }, { paydayDay: 2.5 }, { reserveFils: -1 }, { purchaseFils: 1.5 },
    { today: new Date(NaN) }, { reserveFils: NaN }, { purchaseFils: Infinity }]) blocked('invalid-input', {}, input);
  for (const patch of [
    { hydrated: false }, { historyImport: { status: 'running' } }, { historyImport: { status: 'paused' } },
    { accounts: [bank, bank] }, { accounts: [{ ...bank, openingFils: Number.MAX_SAFE_INTEGER + 1 }] },
    { accounts: [{ ...bank, openingFils: Number.MAX_SAFE_INTEGER }], transactions: [entry()] },
    { transactions: [entry({ ts: NaN })] },
    { transactions: [entry({ date: '2026-02-30' })] }, { transactions: [entry({ type: 'income', date: '2026-12-19' })] },
    { bills: [bill('water', 11, { amountFils: 0 })] }, { bills: [bill('water', 15, { amountFils: 15.1 })] },
    { bills: [bill('annual', 20, { yearlyOnISO: '2024-07-20', statedDueDate: '2026-12-20' })] },
    { accounts: [bank, credit], cardDues: [due({ totalDueFils: 0, minDueFils: 1000 })] },
    { cardDues: [due()] }, { accounts: [bank, credit], cardDues: [due({ dueDate: '2026-02-30' })] },
  ]) blocked('invalid-data', patch);
  blocked('invalid-data', {}, { reserveFils: Number.MAX_SAFE_INTEGER, purchaseFils: 1 });
});

test('ambiguous debit funding checks every potential balance without assigning ownership', () => {
  const checking = { ...bank, bankName: 'A', snapshotFils: 4242, snapshotKind: 'balance', snapshotTs: today.getTime() };
  const second = { ...bank, id: 'second', bankName: 'a' };
  const debit = { ...credit, cardType: 'debit', bankName: 'A' };
  const transactions = [entry({ accountId: debit.id, source: 'sms' })];
  blocked('missing-balance', { accounts: [checking, second, debit], transactions });
  const quote = { ...second, snapshotFils: 900, snapshotKind: 'balance', snapshotTs: today.getTime() };
  assert.equal(plan({ accounts: [checking, quote, debit], transactions }).cashFils, 5142);
  assert.equal(transactions[0].accountId, debit.id);
  blocked('missing-balance', { accounts: [bank, { ...debit, bankName: undefined }], transactions });
  blocked('missing-balance', { accounts: [{ ...bank, bankName: 'Emirates NBD' }, { ...debit, bankName: 'ENBD' }], transactions });
  const manual = { ...checking, manualSnapshotTs: checking.snapshotTs };
  blocked('stale-balance', { accounts: [manual], transactions: [
    entry({ date: '2026-12-11', source: 'manual', id: 'tx-' + (today.getTime() + 10) + '-1-234' }),
  ] });
});
