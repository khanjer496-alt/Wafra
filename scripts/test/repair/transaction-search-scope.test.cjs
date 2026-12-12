'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness, walk, text } = require('./reference-harness.cjs');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const { setDateTimeLocale } = load('@/lib/date-time-locale');
const { setMonthStartDay } = load('@/lib/format');
const { createTransactionFilterIndex, projectTransactionFilter } = load('@/lib/transaction-filter');

const expense = (id, title, date, extra = {}) => ({
  id, title, date, amountFils: 4550, type: 'expense', category: 'dining',
  accountId: 'bank', source: 'sms', ...extra,
});
const rows = [
  expense('now', 'Cafe by the sea', '2026-09-03'),
  expense('old', 'Cafe on the hill', '2025-03-21'),
  expense('move', 'Outgoing transfer', '2025-03-20', {
    transferEvidence: { version: 1, currency: 'AED', attribution: 'source', counterpartyName: 'Example Person' },
    transferDecision: { version: 1, ownership: 'own', decidedAt: 123 },
  }),
];
function screen(q, params = {}, language = 'en') {
  const h = createHarness({ language, params: { q, ...params }, period: { mode: 'month', key: '2026-09' },
    state: { transactions: rows, accounts: [{ id: 'bank', name: 'Daily', kind: 'bank', bankName: 'Sample Bank', last4: '6178' }] } });
  h.deps['react-native'].Keyboard = { dismiss() {} };
  h.deps['react-native'].SectionList = props => h.jsx('SectionList', { ...props, children: props.ListHeaderComponent });
  const tree = h.local('@/app/transactions').default();
  const list = walk(tree).find(n => n.type === 'SectionList');
  const sections = list.props.sections;
  return { ids: Array.from(sections).flatMap(s => Array.from(s.data, t => t.id)), sections, list,
    summary: text(walk(tree).find(n => n.props?.testID === 'transactions-summary')) };
}

test('browsing follows the period, unscoped search finds both recent and historical matches', () => {
  assert.deepEqual(screen('').ids, ['now']);
  assert.deepEqual(screen('   ').ids, ['now']);
  const result = screen('cafe');
  assert.deepEqual(result.ids, ['now', 'old']);
  assert.match(result.summary, /All time/);
  assert.match(text(result.list.props.renderSectionHeader({ section: result.sections[1] })), /2025/);
  assert.deepEqual(screen('6178').ids, ['now', 'old', 'move']);
  assert.deepEqual(screen('6178', { type: 'expense' }).ids, ['now']);
  assert.deepEqual(screen('cafe', { merchant: 'Cafe on the hill' }).ids, []);
  assert.deepEqual(screen('cafe', { account: 'bank' }).ids, ['now', 'old']);
});

test('a transfer found by name, amount or date is visible once and still excluded from cash flow', () => {
  for (const q of ['transfer', 'Example Person', '2025-03-20']) {
    const result = screen(q);
    assert.deepEqual(result.ids, ['move'], q);
    assert.equal(result.sections[0].totalFils, 0);
  }
  const result = screen('٤٥٫٥٠', {}, 'ar');
  assert.deepEqual(result.ids, ['now', 'old', 'move']);
  assert.equal(result.sections.reduce((sum, day) => sum + day.totalFils, 0), -9100);
});

const defaults = { sort: 'newest', categories: new Set(), datePreset: 'all' };
const options = { todayISO: '2026-09-03', currentKey: '2026-09', period: { mode: 'month', key: '2026-09' },
  amountCurrency: 'AED', amountExponent: 2, live: new Set(['bank']), internal: new Set(), corroborating: new Set() };
const search = (index, query, extra = {}, filters = {}) => projectTransactionFilter(index, { ...defaults, ...filters },
  { ...options, ...extra, query }).filtered.map(row => row.id);

test('civil dates support keyboard and display formats, including Arabic and region-specific dates', () => {
  const index = createTransactionFilterIndex([...rows, expense('y', 'Shop', '2026-09-02'),
    expense('us', 'Shop', '2026-03-09')], 'en');
  try {
    setDateTimeLocale({ regionCode: 'AE', languageTag: 'en-AE' });
    for (const term of ['21 Mar 2025', 'March 21, 2025', '٢١ مارس ٢٠٢٥', '21/3', '21-03-2025', '2025/03/21']) {
      assert.deepEqual(search(index, term), ['old'], term);
    }
    for (const term of ['2025-03', 'مارس ٢٠٢٥', 'March 2025', '3/2025']) {
      assert.deepEqual(search(index, term), ['old', 'move'], term);
    }
    for (const term of ['today', 'اليوم', '03/09/2026', '٣‏/٩‏/٢٠٢٦']) {
      assert.deepEqual(search(index, term), ['now'], term);
    }
    for (const term of ['yesterday', 'أمس']) assert.deepEqual(search(index, term), ['y']);
    setDateTimeLocale({ regionCode: 'US', languageTag: 'en-US' });
    assert.deepEqual(search(index, '03/09/2026'), ['us']);
    assert.deepEqual(search(index, '21/03/2025'), ['old'], 'unambiguous numeric dates work in either order');
    assert.deepEqual(search(index, '21 Mar 2025', {}, { datePreset: 'selected' }), []);
  } finally { setDateTimeLocale(null); }
});

test('a decimal comma does not scale an amount by 100 or hide explicitly grouped Arabic amounts', () => {
  const index = createTransactionFilterIndex([rows[0], expense('big', 'Store', '2026-09-01', { amountFils: 455000 })], 'en');
  assert.deepEqual(search(index, 'AED 45,50', { decimalMark: ',' }), ['now']);
  assert.deepEqual(search(index, '4.550,00 AED', { decimalMark: ',' }), ['big']);
  assert.deepEqual(search(index, '٤٬٥٥٠٫٠٠ د.إ', { decimalMark: ',' }), ['big']);
  assert.deepEqual(search(index, '45,50'), []);
  assert.deepEqual(search(index, '45.5'), ['now']);
});

test('month boundaries do not hide a match under any sort order when an old date breaks month order', () => {
  try {
    setMonthStartDay(25);
    const index = createTransactionFilterIndex([expense('recent', 'Coffee', '2026-03-25'),
      expense('old', 'Coffee', '1000-01-01')], 'en');
    for (const sort of ['oldest', 'newest', 'largest']) {
      assert.deepEqual(search(index, 'coffee', { period: { mode: 'month', key: '2026-03' } },
        { datePreset: 'selected', sort }), ['recent']);
    }
  } finally { setMonthStartDay(1); }
});
