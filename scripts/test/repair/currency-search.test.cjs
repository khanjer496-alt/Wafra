'use strict';
// Choosing a currency: its name finds it, in English or Arabic, not only its
// code. "dollar" used to answer "That currency is not supported".
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const { createHarness, walk } = require('./reference-harness.cjs');

const src = path.resolve(__dirname, '../../../src');
const run = (file, deps = {}) => load(path.join(src, file), deps);
const { CURRENCY_MINOR_UNITS } = run('lib/currency-metadata.ts');
const { currencyName, searchCurrencies } = run('lib/currency-search.ts');
// As the sheet lists them: the everyday ones first, then the rest by code.
const everyday = ['USD', 'EUR', 'GBP', 'JPY', 'INR', 'CAD', 'AUD', 'SGD', 'CHF', 'AED', 'SAR', 'QAR'];
const all = Object.keys(CURRENCY_MINOR_UNITS).filter((code) => CURRENCY_MINOR_UNITS[code] !== 4).sort();
const order = [...new Set([...everyday, ...all])];
const find = (query) => [...searchCurrencies(query, order)];

test('every currency a ledger can have is found by its own name, in English and in Arabic', () => {
  const missed = [];
  for (const code of all) for (const language of ['en', 'ar']) {
    const name = currencyName(code, language);
    assert.notEqual(name, code, `${code} has a name in ${language}`);
    assert.equal(/[\u0600-\u06ff]/.test(name), language === 'ar', `${code}: ${name}`);
    for (const typed of [name, name.toLowerCase(), `  ${name.toUpperCase()} `]) if (!find(typed).includes(code)) missed.push(`${code} ${typed}`);
  }
  assert.deepEqual(missed, []);
  assert.equal(currencyName('USD', 'en'), 'US dollar');
  assert.equal(currencyName('SAR', 'ar'), 'ريال سعودي');
});

test('one word finds every currency that has it, the everyday ones first', () => {
  for (const [typed, first, others] of [
    ['dollar', 'USD', ['CAD', 'AUD', 'SGD', 'HKD', 'NZD', 'TWD']], ['Dollars', 'USD', ['CAD']], ['دولار', 'USD', ['CAD', 'AUD']],
    ['الدولار', 'USD', ['CAD']], ['دولارات', 'USD', ['AUD']],
    ['euro', 'EUR', []], ['يورو', 'EUR', []],
    ['riyal', 'SAR', ['QAR', 'OMR', 'YER']], ['rial', 'SAR', ['OMR', 'IRR']], ['ريال', 'SAR', ['QAR', 'OMR', 'YER']],
    ['rupee', 'INR', ['PKR', 'LKR', 'NPR', 'MUR']], ['روبية', 'INR', ['PKR', 'LKR']], ['روبيه', 'INR', ['PKR']],
    ['dinar', 'BHD', ['KWD', 'JOD', 'IQD', 'TND']], ['دينار', 'BHD', ['KWD', 'JOD']],
    ['pound', 'GBP', ['EGP', 'SDG']], ['جنيه', 'GBP', ['EGP']], ['درهم', 'AED', ['MAD']], ['dirham', 'AED', ['MAD']],
    ['ليرة', 'LBP', ['SYP', 'TRY']], ['lira', 'LBP', ['SYP', 'TRY']], ['yen', 'JPY', []], ['franc', 'CHF', ['XOF']],
  ]) {
    const found = find(typed);
    assert.equal(found[0], first, `${typed}: ${found.slice(0, 5)}`);
    for (const code of others) assert.ok(found.includes(code), `${typed} finds ${code}`);
  }
});

test('the words people use for one currency find that one first', () => {
  for (const [typed, code] of [
    ['us dollar', 'USD'], ['american', 'USD'], ['أمريكا', 'USD'], ['دولار أميركي', 'USD'], ['saudi', 'SAR'], ['الريال السعودي', 'SAR'], ['السعودية', 'SAR'],
    ['uae', 'AED'], ['emirati', 'AED'], ['الإمارات', 'AED'], ['درهم اماراتي', 'AED'], ['sterling', 'GBP'], ['جنيه استرليني', 'GBP'], ['britain', 'GBP'], ['بريطانيا', 'GBP'],
    ['yuan', 'CNY'], ['renminbi', 'CNY'], ['colon', 'CRC'], ['pa’anga', 'TOP'], ["pa'anga", 'TOP'], ['Germany', 'EUR'], ['فرنسا', 'EUR'],
    ['switzerland', 'CHF'], ['turkey', 'TRY'], ['سوريا', 'SYP'], ['samoan', 'WST'], ['samoa', 'WST'],
    ['UK', 'GBP'], ['great britain', 'GBP'], ['scotland', 'GBP'], ['USA', 'USD'], ['KSA', 'SAR'], ['holland', 'EUR'], ['kroner', 'DKK'], ['kronor', 'SEK'],
  ]) assert.equal(find(typed)[0], code, `${typed}: ${find(typed).slice(0, 5)}`);
});

test('codes still work, the exact one first, and a short text does not list strangers', () => {
  assert.equal(find('usd')[0], 'USD');
  assert.equal(find(' inr ')[0], 'INR');
  assert.equal(find('all')[0], 'ALL', 'a code that is also a word');
  assert.ok(find('SD').includes('USD'), 'any part of a code, as before');
  assert.equal(find('us').includes('UGX'), false);
  for (const typed of ['ا', 'ال', 'الد', 'الدو', 'd', 'do']) assert.ok(find(typed).length > 0, `${typed}: no gap while a name is being typed`);
  for (const nothing of ['xyzzy', 'dollarish', '؟', '12']) assert.deepEqual(find(nothing), [], nothing);
});

/** The open sheet with something typed in it. */
function sheet({ typed = '', language = 'en', value = 'AED', region = 'KWD' } = {}) {
  const h = createHarness({ language, states: { 0: typed } });
  const chosen = [];
  h.deps['expo-localization'] = { getLocales: () => [{ currencyCode: region }] };
  const { LedgerCurrencySheet } = load(path.join(src, 'components/ledger-currency-sheet.tsx'), h.deps);
  const tree = LedgerCurrencySheet({ visible: true, value, onClose: () => chosen.push('closed'), onSelect: (code) => chosen.push(code) });
  const nodes = walk(tree);
  const text = (node) => walk(node).flatMap((item) => [item.props?.children].flat()).filter((item) => typeof item === 'string');
  return { nodes, chosen, box: nodes.find((node) => node.type === 'TextInput'), said: text(tree),
    rows: nodes.filter((node) => node.props?.accessibilityRole === 'radio').map((node) => ({ node, text: text(node), spoken: node.props.accessibilityLabel })) };
}

test('the sheet names each currency, on screen and aloud, and choosing one is unchanged', () => {
  const plain = sheet();
  assert.deepEqual(plain.rows.slice(0, 3).map((row) => row.text[0]), ['KWD', 'AED', 'USD'], 'the phone’s, the current one, then the everyday ones');
  assert.deepEqual(plain.rows[2].text, ['USD', 'US dollar · 2 decimal places']);
  assert.deepEqual(plain.rows[0].text, ['KWD', 'Kuwaiti dinar · Suggested by your phone region']);
  assert.equal(plain.rows[2].spoken, 'USD, US dollar');
  assert.equal(plain.rows[0].spoken, 'KWD, Kuwaiti dinar, Suggested by your phone region');
  assert.equal(plain.rows[1].node.props.accessibilityState.checked, true);
  plain.rows[2].node.props.onPress();
  assert.deepEqual(plain.chosen, ['USD', 'closed']);
  const arabic = sheet({ language: 'ar' });
  assert.match(arabic.rows[2].text[1], /^دولار أمريكي · /);
  assert.equal(arabic.rows[2].spoken, 'USD، دولار أمريكي');
});

test('typing a name lists it; a name nobody has says so and what to try', () => {
  assert.deepEqual(sheet({ typed: 'dollar' }).rows.slice(0, 3).map((row) => row.text[0]), ['USD', 'CAD', 'AUD']);
  assert.deepEqual(sheet({ typed: 'dollar', region: 'CAD' }).rows.slice(0, 2).map((row) => row.text[0]), ['CAD', 'USD'], 'the phone’s region first');
  assert.equal(sheet({ typed: 'ريال', language: 'ar' }).rows[0].text[0], 'SAR');
  const none = sheet({ typed: 'dolllar' });
  assert.equal(none.rows.length, 0);
  assert.ok(none.said.includes('No currency matches. Try its name or its code.'));
  assert.ok(sheet({ typed: 'dolllar', language: 'ar' }).said.includes('لا توجد عملة مطابقة. جرّب اسمها أو رمزها.'));
});

test('the search box says that a name works, and leaves capital letters alone', () => {
  const { box } = sheet();
  assert.deepEqual([box.props.accessibilityLabel, box.props.placeholder], ['Search currencies', 'Dollar, euro, USD…']);
  assert.equal(box.props.autoCapitalize, 'none');
  const arabic = sheet({ language: 'ar' }).box;
  assert.deepEqual([arabic.props.accessibilityLabel, arabic.props.placeholder], ['ابحث عن عملة', 'دولار، يورو، USD…']);
});
