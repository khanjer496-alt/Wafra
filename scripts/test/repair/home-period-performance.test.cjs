'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createLoader } = require('../../universal-test/load-ts.cjs');
const load = createLoader();
const { projectDashboard } = load('@/lib/dashboard-projection');
const { buildInsights, summarizeMonth } = load('@/lib/insights');
const { inPeriod } = load('@/lib/period');
const { setMonthStartDay } = load('@/lib/format');
const { TRANSFER_NORMALIZATION_VERSION } = load('@/lib/transfer-reconciliation');

const now = new Date('2026-09-20T12:00:00Z');
const row = (id, date, extra = {}) => ({ id, date, type: 'expense', title: 'Coffee',
  accountId: 'bank', amountFils: 100, category: 'dining', source: 'manual', ...extra });
const ledger = {
  accounts: [{ id: 'bank', kind: 'bank' }, { id: 'hidden', archived: true, kind: 'bank' }],
  transferInternalIds: [], transferNormalizationVersion: TRANSFER_NORMALIZATION_VERSION,
  budgets: [], cardDues: [], bills: [], goals: [], notSubscriptions: [],
};
const home = (transactions, period) => projectDashboard({
  state: { ...ledger, transactions },
  period, now, surface: 'home', includeCleanupPrompts: false, includeInsights: false,
});

test('an empty or old month skips both ends of verified history on Home and Spending', () => {
  let dateReads = 0;
  const rows = Array.from({ length: 15000 }, (_, i) => {
    const date = i < 7500 ? '2026-09-20' : i < 7508 ? '2024-06-20' : '2023-01-01';
    return Object.freeze({ ...row(String(i), date), get date() { dateReads++; return date; } });
  });
  Object.freeze(rows);
  // The first check must inspect the whole snapshot, including its tail.
  home(rows, { mode: 'month', key: '2026-09' });
  assert.ok(dateReads >= rows.length);
  for (const key of ['2027-01', '2025-01', '2024-06', '2022-02']) {
    const expected = key === '2024-06' ? 800 : 0;
    dateReads = 0;
    const result = home(rows, { mode: 'month', key });
    assert.equal(result.hero.expenseFils, expected);
    assert.equal(result.hasPeriodRecords, !!expected);
    assert.equal(result.hasPeriodTransfers, false);
    if (expected) {
      assert.equal(result.activityRows.length, 6);
      assert.equal(result.activityDayTotals.get('2024-06-20'), -800);
    }
    assert.ok(dateReads < 200, `${key} Home visited ${dateReads} dates`);
    dateReads = 0;
    assert.equal(summarizeMonth(rows, key).expenseFils, expected);
    assert.ok(dateReads < 100, `${key} Spending visited ${dateReads} dates`);
  }
});

test('all period bounds follow the salary day, including January, leap days and repeated dates', () => {
  const rows = ['2027-01-25', '2027-01-24', '2026-02-01', '2026-01-25', '2026-01-25',
    '2026-01-24', '2025-12-31', '2024-03-01', '2024-02-29', '2024-02-01']
    .map((date, i) => row(String(i), date, { amountFils: 2 ** i }));
  try {
    for (const day of [1, 25, 28]) {
      setMonthStartDay(day);
      for (const period of [{ mode: 'year', year: 2026 }, { mode: 'month', key: '2026-01' },
        { mode: 'month', key: '2024-02' }, { mode: 'range', from: '2024-02-29', to: '2026-01-25' },
        { mode: 'all' }]) {
        const included = rows.filter(tx => inPeriod(tx.date, period));
        const expected = included.reduce((sum, tx) => sum + tx.amountFils, 0);
        assert.equal(summarizeMonth(rows, period).expenseFils, expected);
        const result = home(rows, period);
        assert.equal(result.hero.expenseFils, expected);
        assert.deepEqual(result.activityRows, included.slice(0, 6));
      }
    }
  } finally { setMonthStartDay(1); }
});

test('saved non-calendar dates still use the same reporting key as inPeriod', () => {
  const rows = ['2026-03-01', '2026-03-00', '2026-02-31', '2026-02-00', '2026-01-31']
    .map((date, i) => row(String(i), date, { amountFils: 2 ** i }));
  try {
    for (const day of [1, 25]) {
      setMonthStartDay(day);
      const period = { mode: 'month', key: '2026-02' };
      const included = rows.filter(tx => inPeriod(tx.date, period));
      assert.deepEqual(home(rows, period).activityRows, included);
      assert.equal(summarizeMonth(rows, period).expenseFils, included.reduce((n, tx) => n + tx.amountFils, 0));
    }
  } finally { setMonthStartDay(1); }
});

test('an out-of-order tail, hidden account, and transfer-only period keep their meaning', () => {
  const period = { mode: 'month', key: '2026-09' };
  const old = row('old', '2026-08-01');
  const hidden = row('hidden', '2026-09-15', { accountId: 'hidden' });
  const transfer = row('own', '2026-09-02', { isTransfer: true });
  const other = row('late', '2026-09-03', { amountFils: 300 });
  assert.equal(home([hidden, old], period).hasPeriodRecords, false);
  for (const rows of [[hidden, transfer, old], [hidden, old, transfer]]) {
    const result = home(rows, period);
    assert.equal(result.hasPeriodTransfers, true);
    assert.equal(result.hasPeriodRecords, true);
    assert.deepEqual(result.activityRows, []);
    assert.equal(result.hero.expenseFils, 0);
  }
  const unsorted = [row('first', '2026-09-15'), old, other, transfer];
  const result = home(unsorted, period);
  assert.equal(result.hero.expenseFils, 400);
  assert.equal(result.hasPeriodTransfers, true);
  assert.deepEqual(result.activityRows, [unsorted[0], other]);
  assert.equal(result.activityDayTotals.size, 0);
});

test('a malformed month or short salary year cannot hide a recent purchase', () => {
  try {
    setMonthStartDay(25);
    const period = { mode: 'month', key: '2026-03' };
    for (const date of ['1000-01-01', '2025-99-01']) {
      const rows = [row('visible', '2026-03-25'), row('legacy', date)];
      assert.equal(summarizeMonth(rows, period).expenseFils, 100);
      assert.deepEqual(home(rows, period).activityRows, [rows[0]]);
    }
  } finally { setMonthStartDay(1); }
});

test('largest purchase includes a later in-period row past an out-of-order boundary', () => {
  const rows = [
    row('one', '2026-09-15', { title: 'First', amountFils: 30000 }),
    row('two', '2026-08-31', { title: 'Outside', amountFils: 60000 }),
    row('three', '2026-09-07', { title: 'Largest', amountFils: 50000 }),
  ];
  const items = buildInsights(rows, [], '2026-09', now, [], new Set(['bank']), new Set(),
    { includeRecurringAnalysis: false });
  assert.match(items.find(item => item.id === 'largest')?.body, /Largest/);
});
