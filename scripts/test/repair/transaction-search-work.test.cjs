'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const { performanceLedger } = require('../fixtures/performance-ledger.cjs');
const realPresentation = require('../build/transaction-presentation.js');
const realCategories = require('../build/categories.js');

function harness() {
  let presentations = 0;
  let categoryLookups = 0;
  let categoryLabels = 0;
  const filter = load(path.resolve(__dirname, '../../../src/lib/transaction-filter.ts'), {
    '@/lib/categories': {
      ...realCategories,
      getCategory(...args) { categoryLookups++; return realCategories.getCategory(...args); },
      categoryLabel(...args) { categoryLabels++; return realCategories.categoryLabel(...args); },
    },
    '@/lib/format': require('../build/format.js'),
    '@/lib/ledger': require('../build/ledger.js'),
    '@/lib/splits': require('../build/splits.js'),
    '@/lib/transaction-source': require('../build/transaction-source.js'),
    '@/lib/transaction-presentation': {
      transactionPresentation(...args) { presentations++; return realPresentation.transactionPresentation(...args); },
    },
  });
  return { ...filter, calls: () => presentations,
    categoryCalls: () => ({ lookups: categoryLookups, labels: categoryLabels }) };
}
const defaults = { type: null, accountId: null, categories: new Set(), datePreset: 'selected',
  dateFrom: null, dateTo: null, minFils: null, sort: 'newest' };
const options = { query: '', merchant: null, smsOnly: false, currentKey: '2026-09',
  period: { mode: 'month', key: '2026-09' }, live: new Set(['bank']), internal: new Set(), corroborating: new Set() };

test('opening and filtering a 15k ledger without a query does no search presentation work', () => {
  const h = harness();
  const { transactions } = performanceLedger(15000);
  const index = h.createTransactionFilterIndex(transactions, 'en');
  assert.equal(h.calls(), 0, 'constructing a browsing index must not format historical search labels');
  assert.deepEqual(h.categoryCalls(), { lookups: 0, labels: 0 });
  const result = h.projectTransactionFilter(index, defaults, options);
  assert.ok(result.filtered.length > 0);
  assert.ok(result.filtered.length < 15000);
  assert.equal(h.calls(), 0, 'date browsing must not touch lazy search text');
  assert.deepEqual(h.categoryCalls(), { lookups: 0, labels: 0 }, 'browsing must not resolve or localize search categories');
});

test('search prepares only eligible rows and reuses text while queries change', () => {
  const h = harness();
  const row = (id, title, extra = {}) => ({ id, title, date: '2026-09-23', type: 'expense',
    source: 'manual', amountFils: 1234, category: 'dining', accountId: 'bank', ...extra });
  const rows = [row('a', 'Coffee'), row('b', 'Lunch'), row('other-account', 'Hidden', { accountId: 'other' }),
    row('old', 'Old coffee', { date: '2026-08-01' })];
  const index = h.createTransactionFilterIndex(rows, 'en', new Map([['bank', 'Everyday account']]));
  const filters = { ...defaults, accountId: 'bank' };
  const find = query => h.projectTransactionFilter(index, filters, { ...options, query });
  assert.deepEqual(Array.from(find('coffee').filtered, row => row.id), ['a']);
  assert.equal(h.calls(), 1, 'a direct title match and excluded rows need no search labels');
  assert.deepEqual(Array.from(find('everyday').filtered, row => row.id), ['a', 'b']);
  assert.equal(h.calls(), 2, 'both eligible rows are indexed when searching by account');
  assert.deepEqual(Array.from(find('12.34').filtered, row => row.id), ['a', 'b']);
  assert.equal(h.calls(), 2, 'typing must not reformat previously searched rows');
  assert.equal(find('coffee').totalShown, -1234);
  const all = h.projectTransactionFilter(index, { ...defaults, datePreset: 'all' }, { ...options, query: 'old coffee' });
  assert.deepEqual(Array.from(all.filtered, row => row.id), ['old'], 'all-history search must still find older rows');
});

const school = `custom:expense:${'a'.repeat(32)}`;
const family = `custom:expense:${'b'.repeat(32)}`;
const transaction = (id, category, amountFils, extra = {}) => Object.freeze({
  id, title: `Synthetic merchant ${id}`, date: '2026-09-23', type: 'expense',
  source: 'manual', accountId: 'bank', category, amountFils, ...extra,
});

test('search finds compact bank labels and all terms across a single entry in either language', () => {
  const h = harness();
  const rows = [
    transaction('cafe', 'dining', 1250, { title: 'CAFÉ*NOIR   DUBAI' }),
    transaction('coffee', 'dining', 400, { title: 'Joe’s Coffee' }),
    transaction('shop', 'shopping', 700, { title: 'أَبُو ظبـي ١٢٣', accountId: 'card' }),
    transaction('other', 'other', 700, { title: 'Example', raw: 'hidden receipt 92181', smsKey: 'private-identifier' }),
  ];
  const accounts = new Map([['bank', 'Everyday Account'], ['card', 'Business ••3456']]);
  for (const language of ['en', 'ar']) {
    const index = h.createTransactionFilterIndex(rows, language, accounts);
    const find = query => Array.from(h.projectTransactionFilter(index, defaults, { ...options, query }).filtered, tx => tx.id);
    assert.deepEqual(find('cafe noir'), ['cafe']);
    assert.deepEqual(find('Noir   everyday Dubai'), ['cafe']);
    assert.deepEqual(find("JOE'S coffee"), ['coffee']);
    assert.deepEqual(find('joes المطاعم'), ['coffee']);
    assert.deepEqual(find('ابو ظبي 123'), ['shop']);
    assert.deepEqual(find('٣٤٥٦ shopping'), ['shop']);
    assert.deepEqual(find('التسوق'), ['shop']);
    assert.deepEqual(find('coffee business'), []);
    assert.deepEqual(find('hidden receipt'), []);
    assert.deepEqual(find('private-identifier'), []);
    assert.deepEqual(find('???'), []);
  }
});

test('search finds transfers by counterparty and transfer labels while retaining the account filter', () => {
  const h = harness();
  const rows = [
    transaction('sent', 'other', 9100, { title: 'Bank debit', transferEvidence: { counterpartyName: 'Café Nora' } }),
    transaction('other', 'other', 9100, { title: 'Bank debit', accountId: 'card' }),
  ];
  const index = h.createTransactionFilterIndex(rows, 'en');
  const find = (query, filters = defaults) => Array.from(h.projectTransactionFilter(index, filters,
    { ...options, query, searchTransferIds: new Set(['sent']) }).filtered, tx => tx.id);
  for (const query of ['transfers', 'transfer', 'تحويل', 'التحويلات', 'Nora', 'transfer cafe', 'Nora تحويل']) {
    assert.deepEqual(find(query), ['sent'], query);
  }
  assert.deepEqual(find('transfer', { ...defaults, accountId: 'card' }), []);
});

test('separate number terms do not match fragments of other accounts or unrelated merchant numbers', () => {
  const h = harness();
  const rows = [transaction('zero', 'dining', 2400, { title: 'Shop 123', accountId: 'card-0' }),
    transaction('one', 'dining', 2400, { title: 'Shop 120', accountId: 'card-1' })];
  const index = h.createTransactionFilterIndex(rows, 'en', new Map([
    ['card-0', 'Credit card 0 ••4100'], ['card-1', 'Credit card 1 ••4101'],
  ]));
  const find = query => Array.from(h.projectTransactionFilter(index, defaults, { ...options, query }).filtered, tx => tx.id);
  assert.deepEqual(find('Credit card 0'), ['zero']);
  assert.deepEqual(find('4101 dining'), ['one']);
  assert.deepEqual(find('Shop 12'), ['zero', 'one'], 'a literal title substring is still searchable');
});

test('amount search accepts ledger currency, grouping, direction and digits without changing the stored amount', () => {
  const h = harness();
  const rows = [transaction('out', 'other', 123450), transaction('in', 'other', 123450, { type: 'income' }),
    transaction('larger', 'other', 1234500), transaction('named', 'other', 9, { title: 'Receipt 1234' })];
  const index = h.createTransactionFilterIndex(rows, 'en');
  const find = (query, amountExponent = 2, amountCurrency = 'AED') => Array.from(h.projectTransactionFilter(index,
    defaults, { ...options, query, amountCurrency, amountExponent }).filtered, tx => tx.id);
  for (const query of ['AED 1,234.50', '1234.5 aed', '١٬٢٣٤٫٥٠ د.إ', 'AED1234', '١٢٣٤٫٥']) {
    assert.deepEqual(find(query), ['out', 'in'], query);
  }
  assert.deepEqual(find('−1,234.50 AED'), ['out']);
  assert.deepEqual(find('AED +۱٬۲۳۴٫۵'), ['in']);
  assert.deepEqual(find('USD 1,234.50'), []);
  assert.deepEqual(find('1234'), ['out', 'in', 'named']);
  assert.deepEqual(find('1234.501'), []);
  assert.deepEqual(find('KWD 123.450', 3, 'KWD'), ['out', 'in']);
  assert.deepEqual(find('JPY 123450', 0, 'JPY'), ['out', 'in']);
  assert.deepEqual(find('JPY 123450.00', 0, 'JPY'), []);
});

test('Arabic direction marks preserve the sign and another currency cannot match through text tokens', () => {
  const h = harness();
  const index = h.createTransactionFilterIndex([
    transaction('out', 'dining', 4500), transaction('in', 'dining', 4500, { type: 'income' }),
    transaction('merchant', 'dining', 700, { title: 'USD Store 45' }),
  ], 'en');
  const find = query => Array.from(h.projectTransactionFilter(index, defaults,
    { ...options, amountCurrency: 'AED', query }).filtered, tx => tx.id);
  assert.deepEqual(find('\u061c-٤٥'), ['out']);
  assert.deepEqual(find('USD 45'), []);
  assert.deepEqual(find('45 USD'), []);
  for (const malformed of ['--45', '+ -45', '-AED -45', 'AED 45,50']) {
    assert.deepEqual(find(malformed), [], malformed);
  }
  assert.deepEqual(find('USD Store 45'), ['merchant']);
});

test('a currency amount query skips all presentation work and keeps exact typed prefixes at each exponent', () => {
  const h = harness();
  const amounts = [1, 9, 10, 101, 120, 999, 1000, 1234, 12345, 123456, 1234567, Number.MAX_SAFE_INTEGER];
  const rows = amounts.map((amount, i) => transaction(String(i), 'other', amount));
  const index = h.createTransactionFilterIndex(rows, 'en');
  for (const [amountExponent, amountCurrency] of [[0, 'JPY'], [2, 'SAR'], [3, 'KWD']]) {
    for (const numeric of ['0', '00.0', '0.01', '1', '1.2', '001.23', '12.', '1234.567', '9007199254740991', '9007199254740999']) {
      const result = h.projectTransactionFilter(index, defaults, { ...options, amountExponent, amountCurrency,
        query: `\u2066${amountCurrency} ${numeric}\u2069` });
      const expected = amounts.filter(value => h.amountMatches(value, numeric, amountExponent));
      assert.deepEqual(Array.from(result.filtered, tx => tx.amountFils), expected, `${amountCurrency} ${numeric}`);
    }
  }
  assert.equal(h.calls(), 0);
  assert.deepEqual(h.categoryCalls(), { lookups: 0, labels: 0 });
});

for (const language of ['en', 'ar']) {
  test(`${language}: lazy search includes custom and split category labels without changing allocation totals`, () => {
    const h = harness();
    const catalog = Object.freeze([
      Object.freeze({ id: school, name: 'School adventures', type: 'expense' }),
      Object.freeze({ id: family, name: 'رعاية الأسرة', type: 'expense' }),
    ]);
    const splits = Object.freeze([
      Object.freeze({ category: school, amountFils: 2000 }),
      Object.freeze({ category: 'groceries', amountFils: 3000 }),
    ]);
    const rows = Object.freeze([
      transaction('primary', school, 2500),
      transaction('split', 'other', 5000, { splits }),
      transaction('builtin', 'dining', 700),
      transaction('arabic', family, 1800),
    ]);
    const before = JSON.stringify({ catalog, rows });
    const index = h.createTransactionFilterIndex(rows, language, undefined, catalog);
    const find = (query, filters = defaults) => h.projectTransactionFilter(index, filters, { ...options, query });
    const ids = result => Array.from(result.filtered, row => row.id);

    assert.equal(find('').filtered.length, 4);
    assert.equal(find('').totalShown, -10000);
    assert.deepEqual(h.categoryCalls(), { lookups: 0, labels: 0 }, 'custom/split browsing must remain lazy');
    assert.equal(h.calls(), 0);

    const custom = find('SCHOOL ADVENTURES');
    assert.deepEqual(ids(custom), ['primary', 'split']);
    assert.equal(custom.totalShown, -7500, 'text search counts each matching transaction once');
    const formatted = h.categoryCalls();
    const presented = h.calls();
    assert.ok(formatted.lookups > 0 && formatted.labels > 0, 'search resolves the actual explicit catalog');

    assert.deepEqual(ids(find('groceries')), ['split'], 'a split-only built-in category remains searchable');
    if (language === 'ar') assert.deepEqual(ids(find('البقالة')), ['split'], 'localized split labels remain searchable');
    assert.deepEqual(ids(find('رعاية الأسرة')), ['arabic'], 'user-defined Arabic names remain literal searchable labels');
    const portion = find('school adventures', { ...defaults, categories: new Set([school]) });
    assert.deepEqual(ids(portion), ['primary', 'split']);
    assert.equal(portion.totalShown, -4500, 'category-filtered totals include only the matching split portion');
    assert.deepEqual(h.categoryCalls(), formatted, 'subsequent queries reuse category labels');
    assert.equal(h.calls(), presented, 'subsequent queries reuse presentation text');
    assert.equal(JSON.stringify({ catalog, rows }), before, 'search never changes categories, amounts or splits');
  });
}

test('rebuilding for a renamed catalog invalidates warmed search labels with the same ledger rows', () => {
  const h = harness();
  const catalog = Object.freeze([Object.freeze({ id: school, name: 'School adventures', type: 'expense' })]);
  const rows = Object.freeze([
    transaction('primary', school, 2500),
    transaction('split', 'other', 2500, { splits: Object.freeze([
      Object.freeze({ category: school, amountFils: 1000 }),
      Object.freeze({ category: 'groceries', amountFils: 1500 }),
    ]) }),
  ]);
  const find = (index, query) => h.projectTransactionFilter(index, defaults, { ...options, query });
  const ids = result => Array.from(result.filtered, row => row.id);
  const original = h.createTransactionFilterIndex(rows, 'en', undefined, catalog);
  const previous = find(original, 'school adventures');
  assert.deepEqual(ids(previous), ['primary', 'split']);
  const warmed = h.categoryCalls();

  // The screen rebuilds on immutable catalog replacement, even when rows,
  // language and accounts retain their identities. Each index owns its labels.
  const renamedCatalog = Object.freeze([Object.freeze({ ...catalog[0], name: 'رحلات مدرسية' })]);
  const renamed = h.createTransactionFilterIndex(rows, 'en', undefined, renamedCatalog);
  assert.equal(find(renamed, '').totalShown, previous.totalShown);
  assert.deepEqual(h.categoryCalls(), warmed, 'a catalog change must not eagerly format labels during browsing');
  const current = find(renamed, 'رحلات مدرسية');
  assert.deepEqual(ids(current), ['primary', 'split']);
  assert.equal(current.totalShown, previous.totalShown);
  assert.deepEqual(ids(find(renamed, 'school adventures')), [], 'new catalog must not reuse stale cached names');
  assert.ok(h.categoryCalls().labels > warmed.labels);
  assert.deepEqual(ids(find(original, 'school adventures')), ['primary', 'split'], 'older snapshot keeps its own catalog');
  assert.deepEqual(ids(find(original, 'رحلات مدرسية')), [], 'new labels must not leak into an older index');
  assert.equal(catalog[0].name, 'School adventures');
  assert.equal(rows[1].splits[0].amountFils, 1000);
});
