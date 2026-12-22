'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const { createHarness, walk, text } = require('./reference-harness.cjs');
const { setMonthStartDay } = load('@/lib/format');
const { periodEndISO } = load('@/lib/period');
const { spendingChanges, monthEndForecast } = load('@/lib/spending-outlook');

const live = new Set(['enbd']);
const internal = new Set(['linked']);
const tx = (id, date, amountFils, extra = {}) => ({
  id, date, amountFils, title: id, accountId: 'enbd', type: 'expense', category: 'dining', source: 'manual', ...extra,
});
const month = { mode: 'month', key: '2026-09' };
const sorted = rows => [...rows].sort((a, b) => b.date.localeCompare(a.date));
const forecast = (rows, date = '2026-09-20') => monthEndForecast(rows, month, date, live, internal);
const byId = (tree, id) => walk(tree).find(node => node.props?.testID === id);

test('forecast rounds once from actual eligible spending, independent of ledger order', () => {
  const rows = [
    tx('salary', '2026-09-01', 950000, { type: 'income' }),
    tx('early', '2026-09-02', 200), tx('mid', '2026-09-03', 300),
    tx('today', '2026-09-20', 501), tx('late', '2026-09-21', 50000),
    tx('hidden', '2026-09-20', 30000, { accountId: 'archived' }),
    tx('linked', '2026-09-20', 30000), tx('transfer', '2026-09-20', 4200, { isTransfer: true }),
  ];
  for (const order of [rows, sorted(rows)]) {
    assert.deepEqual(forecast(order), { projected: 1502, to: '2026-09-30' });
    assert.equal(forecast(order, '2026-09-30'), null);
    assert.equal(forecast(order, '2026-10-01'), null);
    assert.equal(monthEndForecast(order, { mode: 'year', year: 2026 }, '2026-09-20', live, internal), null);
  }
});

test('paid fixed costs count once, including the fixed portion of a split expense', () => {
  const rows = [tx('rent', '2026-09-01', 900000, { category: 'rent' }),
    tx('a', '2026-09-02', 200), tx('b', '2026-09-03', 300),
    tx('split', '2026-09-20', 5500, { splits: [
      { category: 'business', amountFils: 5000 }, { category: 'shopping', amountFils: 500 },
    ] })];
  assert.deepEqual(forecast(rows), { projected: 906500, to: '2026-09-30' });
  assert.equal(forecast(rows.slice(0, 3)), null);
});

test('do not infer a pace from spotty, early, stale or unsafe balances', () => {
  const rows = [tx('a', '2026-09-02', 10), tx('b', '2026-09-11', 30), tx('c', '2026-09-14', 20)];
  const start = tx('start', '2026-08-28', 50);
  assert.equal(forecast(rows, '2026-09-15'), null, 'no coverage of the opening day');
  assert.equal(forecast([...rows, start], '2026-09-14'), null, 'too early');
  assert.equal(forecast([...rows, start]), null, 'no recent payments');
  assert.equal(forecast([rows[0], rows[2], start], '2026-09-15'), null, 'only two distinct spending days');
  assert.equal(forecast([...rows, start, tx('overflow', '2026-09-20', Number.MAX_SAFE_INTEGER - 100)]), null);
  assert.deepEqual(forecast([...rows, start], '2026-09-15'), { projected: 120, to: '2026-09-30' });
});

test('the January tail of a salary year counts on both sides of a year comparison', () => {
  setMonthStartDay(25);
  try {
    const year = { mode: 'year', year: 2026 };
    const rows = sorted([
      tx('current', '2027-01-07', 50000), tx('prior', '2026-01-07', 40000),
      tx('earlier', '2025-12-02', 10000), tx('outside', '2026-01-11', 20000),
    ]);
    const changes = spendingChanges(rows, year, '2027-01-10', live, internal);
    assert.deepEqual(changes.previous, { mode: 'range', from: '2025-01-25', to: '2026-01-10' });
    assert.equal(changes.comparison.previousFils, 50000);
    assert.equal(changes.biggest, undefined);
    assert.equal(periodEndISO(year, new Date(2027, 0, 10)), '2027-01-10');
    assert.equal(periodEndISO(year, new Date(2027, 1, 1)), '2027-01-24');
  } finally { setMonthStartDay(1); }
  assert.equal(periodEndISO({ mode: 'year', year: 2026 }, new Date(2027, 0, 10)), '2026-12-31');
});

test('a salary month uses its own days across the new year and the preceding month’s matching days', () => {
  setMonthStartDay(25);
  try {
    const period = { mode: 'month', key: '2026-12' };
    const rows = sorted([
      tx('previous', '2026-11-26', 10000), tx('late', '2026-12-19', 50000),
      tx('first', '2026-12-25', 3000), tx('second', '2026-12-27', 9000),
      tx('third', '2027-01-09', 4000), tx('future', '2027-01-10', 8000),
    ]);
    assert.deepEqual(monthEndForecast(rows, period, '2027-01-09', live, internal), { projected: 31000, to: '2027-01-24' });
    const changes = spendingChanges(rows, period, '2027-01-09', live, internal);
    assert.deepEqual(changes.previous, { mode: 'range', from: '2026-11-25', to: '2026-12-10' });
    assert.equal(changes.biggest.deltaFils, 6000);
  } finally { setMonthStartDay(1); }
});

test('a legacy date in a sorted ledger never brings future spending into the comparison', () => {
  const rows = sorted([tx('future', '2026-09-29', 18000), tx('today', '2026-09-20', 6000),
    tx('prior', '2026-08-20', 6000), tx('legacy', '1000-10-01', 1000)]);
  const changes = spendingChanges(rows, month, '2026-09-20', live, internal);
  assert.equal(changes.comparison.currentFils, 6000);
  assert.equal(changes.biggest, undefined);
});

test('weekly comparison respects split rows, fixed commitments and large falls in other categories', () => {
  const period = { mode: 'range', from: '2026-09-14', to: '2026-09-20' };
  const rows = [
    tx('previous', '2026-09-07', 7000),
    ...['transport', 'groceries', 'shopping', 'utilities', 'entertainment', 'other', 'telecom'].map(category =>
      tx(category, '2026-09-09', 80000, { category })),
    tx('split', '2026-09-15', 120000, { splits: [
      { category: 'dining', amountFils: 20000 }, { category: 'rent', amountFils: 100000 },
    ] }),
    tx('linked', '2026-09-19', 500000),
    tx('future', '2026-09-21', 600000),
  ];
  for (const order of [rows, sorted(rows)]) {
    const changes = spendingChanges(order, period, '2026-09-20', live, internal);
    assert.equal(changes.biggest.category, 'dining');
    assert.equal(changes.biggest.deltaFils, 13000);
    assert.ok(changes.movers.includes(changes.biggest));
    assert.equal(changes.comparison.currentFils, 20000);
  }
  assert.equal(spendingChanges(rows, { mode: 'all' }, '2026-09-20', live, internal), null);
  assert.equal(spendingChanges([tx('only', '2026-09-16', 50000)], period, '2026-09-20', live, internal).biggest, undefined);
});

test('the pace estimate is distinct from the actual total and announces how fixed costs are treated', () => {
  const h = createHarness({ state: { transactions: [
    tx('fixed', '2026-09-01', 900000, { category: 'rent' }),
    tx('a', '2026-09-02', 10000), tx('b', '2026-09-13', 10000), tx('c', '2026-09-20', 10000),
  ] } });
  h.deps['@/hooks/use-today'].useReportingClock = () => [new Date('2026-09-20T12:00:00Z')];
  const tree = h.render('flow');
  assert.match(byId(tree, 'spending-forecast').props.accessibilityLabel, /9,450.*fixed costs once/);
  assert.match(byId(tree, 'spending-total').props.accessibilityLabel, /9,300/);
});

for (const language of ['en', 'ar']) test(`${language}: highlights open Compare and merchant shares include the entire selected period`, () => {
  const h = createHarness({ language, largeText: true, theme: 'dark', state: { transactions: [
    tx('Earlier', '2026-08-01', 7000),
    tx('Cafe', '2026-09-01', 10000), tx('Cafe', '2026-09-04', 10000),
    tx('Shop', '2026-09-02', 10000), tx('Taxi', '2026-09-03', 5000), tx('Food', '2026-09-03', 5000),
  ] } });
  const tree = h.render('flow');
  const rise = byId(tree, 'spending-biggest-increase');
  assert.ok(rise.props.accessibilityLabel.includes(language === 'ar' ? 'أكبر زيادة' : 'Biggest increase'));
  rise.props.onPress();
  assert.deepEqual(h.events.at(-1), ['state', 0, 'compare']);
  const shops = walk(tree).filter(node => node.props?.testID === 'spending-merchant');
  assert.equal(shops.length, 3);
  const share = text(byId(shops[0], 'spending-merchant-share'));
  assert.match(share.replace(/[\u061c\u200e\u200f]/g, ''), /50%|٥٠٪/);
  assert.ok(shops[0].props.accessibilityLabel.endsWith(language === 'ar' ? 'عمليتان' : '2 transactions'));
  assert.ok(shops[1].props.accessibilityLabel.endsWith(language === 'ar' ? 'عملية واحدة' : '1 transaction'));
  assert.ok(shops[0].props.accessibilityLabel.includes(share));
  shops[0].props.onPress();
  assert.deepEqual(h.events.at(-1), ['route', '/merchant?name=Cafe']);
});
