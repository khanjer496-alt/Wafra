'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const analytics = load('@/lib/analytics');
const { spentInMonthForCategory } = load('@/lib/insights');
const { spendingDailyView } = load('@/lib/spending-daily');
const { setMonthStartDay } = load('@/lib/format');
const { periodScanWindow } = load('@/lib/period');

const today = new Date(2026, 8, 28, 12);
const live = new Set(['bank']);
const internal = new Set(['linked']);
const row = (id, date, extra = {}) => ({ id, date, accountId: 'bank', type: 'expense',
  category: 'dining', amountFils: 12000, title: id, source: 'manual', ...extra });
function compare(rows, period) {
  return {
    merchants: analytics.topMerchants(rows, period, 8, live, internal),
    movers: analytics.categoryMovers(rows, period, 10, live, internal, today),
    spend: analytics.comparableSpend(rows, period, live, internal, today),
    weekdays: analytics.dayOfWeekSpend(rows, period, live, internal),
    comparison: analytics.periodComparison(rows, period, live, internal, today),
    budget: spentInMonthForCategory(rows, period, 'dining', live, internal),
  };
}

test('bounding Compare preserves money, tie order and partial previous periods across salary days', () => {
  const rows = [
    row('future', '2027-02-01'), row('rent', '2026-10-01', { category: 'rent' }),
    row('first', '2026-09-28'), row('second', '2026-09-28'), row('hidden', '2026-09-27', { accountId: 'closed' }),
    row('linked', '2026-09-26'), row('transfer', '2026-09-25', { isTransfer: true }),
    row('split', '2026-09-25', { splits: [{ category: 'rent', amountFils: 3000 }, { category: 'dining', amountFils: 9000 }] }),
    row('gap', '2026-09-24', { amountFils: 50000 }), row('prev', '2026-08-28'),
    row('boundary', '2026-08-25'), row('past', '2025-01-25'), row('older', '2024-02-29'),
  ];
  // Moving the first purchase to a late position would change the order of
  // ties. Append an excluded row instead to force a complete scan.
  const full = [...rows, row('out-of-order', '2028-01-01', { type: 'income' })];
  const keys = ['2026-09', '2025-01', '2026-08', '2026-09'];
  try {
    for (const start of [1, 25, 28]) {
      setMonthStartDay(start);
      for (const period of ['2026-09', '2025-05', { mode: 'year', year: 2026 },
        { mode: 'range', from: '2026-08-28', to: '2026-09-28' }, { mode: 'all' }]) {
        assert.deepEqual(compare(rows, period), compare(full, period));
      }
      const sameDays = txs => analytics.spendingThroughDay(txs, keys, 4, live, internal, 'dining');
      assert.deepEqual(sameDays(rows), sameDays(full));
      const days = txs => analytics.dailySpendForMonth(txs, '2026-09', live, internal, t => t.id !== 'first');
      assert.deepEqual(days(rows), days(full));
    }
    setMonthStartDay(25);
    const result = compare(rows, '2026-09');
    assert.deepEqual(result.merchants.map(m => m.title), ['rent', 'first', 'second', 'split']);
    assert.deepEqual(result.spend, { currentFils: 33000, previousFils: 24000, deltaFils: 9000 });
    assert.equal(result.comparison.currentFils, 48000);
    assert.equal(result.comparison.previousFils, 24000);
    assert.equal(result.comparison.partial, true);
  } finally { setMonthStartDay(1); }
});

test('Compare and calendar skip unrelated years after order verification', () => {
  let dateReads = 0;
  let eligibilityChecks = 0;
  const rows = Array.from({ length: 15000 }, (_, i) => {
    const date = i < 7500 ? '2027-01-10' : i < 7505 ? '2026-09-12' : i < 7510 ? '2026-08-02' : '2024-03-01';
    return { ...row(String(i), date), get date() { dateReads++; return date; },
      get type() { eligibilityChecks++; return 'expense'; } };
  });
  periodScanWindow(rows, '2026-09');
  dateReads = 0;
  const result = compare(rows, '2026-09');
  assert.equal(result.budget, 60000);
  assert.equal(result.spend.currentFils, 60000);
  assert.equal(result.spend.previousFils, 60000);
  assert.equal(analytics.spendingThroughDay(rows, ['2026-08', '2026-09'], 15).get('2026-09'), 60000);
  assert.equal(analytics.dailySpendForMonth(rows, '2026-09')[11].fils, 60000);
  assert.ok(dateReads < 500, `read ${dateReads} dates for ten relevant transactions`);
  assert.equal(analytics.categoryTrend(rows, 'dining', 6, '2026-09')[5].fils, 60000);
  assert.ok(eligibilityChecks < 500, `checked transaction type ${eligibilityChecks} times`);
});

test('daily pages use only eligible dates for all-time bounds and skip off-page history', () => {
  let reads = 0;
  const rows = [
    row('hidden', '2030-06-01', { accountId: 'closed' }),
    row('filtered', '2029-01-01'), row('future', '2027-01-01'),
    row('current', '2026-09-01'), row('last', '2026-09-30', { category: 'rent' }),
    ...Array.from({ length: 15000 }, (_, i) => row('other-' + i, '2024-03-03')),
    row('earliest', '2023-01-10'), row('linked', '2022-07-08'), row('transfer', '2021-01-01', { isTransfer: true }),
  ].sort((a, b) => b.date.localeCompare(a.date)).map(tx => ({ ...tx, get date() { reads++; return tx.date; } }));
  const page = (input, period, monthKey) => spendingDailyView(input, period, live, internal,
    t => t.id !== 'filtered', { todayISO: '2026-09-10', monthKey });
  periodScanWindow(rows, '2026-09');
  for (const period of ['2026-09', { mode: 'year', year: 2026 }, { mode: 'all' }]) {
    reads = 0;
    const result = page(rows, period, '2026-09');
    assert.equal(result.days[0].fils, 12000);
    assert.equal(result.days.at(-1).fixedFils, 12000);
    assert.ok(reads < 100, `daily page read ${reads} dates`);
    assert.deepEqual(result, page([...rows].reverse(), period, '2026-09'));
  }
  assert.equal(page(rows, { mode: 'all' }, '2020-01').monthKey, '2023-01');
  assert.equal(page(rows, { mode: 'all' }, '2031-01').monthKey, '2027-01');
});

test('Spending activity and Compare include matching rows after a break in ledger order', () => {
  const { createHarness } = require('./reference-harness.cjs');
  const transactions = [
    row('first', '2026-09-20'), row('old', '2021-01-01'), row('later', '2026-09-15'),
    row('income', '2026-09-15', { type: 'income', amountFils: 70000, category: 'salary' }),
  ].map(tx => ({ ...tx, accountId: 'enbd' }));
  const render = (view, states) => {
    const h = createHarness({ params: { view }, states, state: { transactions } });
    const visible = [];
    let september;
    h.deps['@/components/transaction-row'].TransactionRow = function TransactionRow({ transaction }) {
      visible.push(transaction.id);
      return null;
    };
    h.deps['@/components/spending/spending-trends'].SpendingTrends = function SpendingTrends({ months }) {
      september = months.find(m => m.key === '2026-09');
      return null;
    };
    h.render('flow');
    return { visible, september };
  };
  assert.deepEqual(render('calendar').visible, ['first', 'later']);
  assert.deepEqual(render('calendar', { 2: 'later' }).visible, ['later']);
  assert.deepEqual(render('calendar', { 9: '2026-09-15' }).visible, ['later']);
  assert.deepEqual({ ...render('compare').september }, { key: '2026-09', incomeFils: 70000, expenseFils: 24000 });
});

test('Calendar preview searches the same labels, amounts and dates as Transactions within its window', () => {
  const { createHarness } = require('./reference-harness.cjs');
  const menu = 'custom:expense:' + 'a'.repeat(32);
  const cafe = { accountId: 'enbd', title: 'Hillside Café', amountFils: 4550, category: menu };
  const transactions = [
    row('first', '2026-09-20', cafe),
    row('other', '2026-09-17', { accountId: 'adcb', title: 'Taxi', category: 'transport' }),
    row('income', '2026-09-15', { ...cafe, type: 'income' }),
    row('outside', '2026-08-20', cafe),
  ];
  const states = {};
  const h = createHarness({ params: { view: 'calendar' }, states, state: { transactions,
    customCategories: [{ id: menu, type: 'expense', name: 'Lunch break' }] } });
  let visible;
  h.deps['@/components/transaction-row'].TransactionRow = function TransactionRow({ transaction }) {
    visible.push(transaction.id);
    return null;
  };
  const find = query => {
    visible = [];
    states[2] = query;
    h.render('flow');
    return visible;
  };
  for (const q of ['hillside cafe', 'Lunch break', '٤٨٢١', 'Emirates NBD', '−AED 45.50', '20 Sep 2026']) {
    assert.deepEqual(find(q), ['first'], q);
  }
  assert.deepEqual(find('+AED 45.50'), []);
  states[9] = '2026-09-17';
  assert.deepEqual(find('hillside cafe'), [], 'a selected day still limits the result');
  assert.deepEqual(find('Taxi'), ['other']);
});
