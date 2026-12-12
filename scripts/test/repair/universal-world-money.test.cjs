'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const { normalizeAlertText } = load('@/lib/alert-draft');
const { extractUniversalMoney } = load('@/lib/universal-money');
const { inspectUniversalBankEvent } = load('@/lib/universal-parser');

// Synthetic numeric grammar controls. They do not establish sender trust.
test('decimal digit normalization covers every BMP script without moving source spans', () => {
  const decimal = Array.from({ length: 65536 }, (_, code) => String.fromCharCode(code))
    .filter(character => /\p{Nd}/u.test(character)).join('');
  assert.equal(normalizeAlertText(decimal), '0123456789'.repeat(decimal.length / 10));
  const untouched = '💳 ①²½ IV 𝟠';
  assert.equal(normalizeAlertText(untouched), untouched);
});

for (const [token, currency, minorUnits, exponent] of [
  ['ＵＳＤ１，０５６．７８', 'USD', '105678', 2],
  ['１，２３４円', 'JPY', '1234', 0],
  ['￦１２，５００', 'KRW', '12500', 0],
  ['₹૧,૨૩,૪૫૬.૭૮', 'INR', '12345678', 2],
  ['೪,೫೬೭.೮೯ INR', 'INR', '456789', 2],
  ['៛ ១២,៥០០', 'KHR', '1250000', 2],
  ['۱۵٫۵۰ ؋', 'AFN', '1550', 2],
  ['12,500 ֏', 'AMD', '1250000', 2],
  ['EUR 1\u2009234,56', 'EUR', '123456', 2],
  ['2\u200a534,78 EUR', 'EUR', '253478', 2],
  ['CHF ＋１’２５０．８５', 'CHF', '125085', 2],
  ['KWD ١٢٫٣٤٥', 'KWD', '12345', 3],
]) test(`keeps the complete amount and original evidence for ${token}`, () => {
  const source = `💳 Card purchase ${token} at NORTH MARKET.`;
  const event = inspectUniversalBankEvent(source);
  assert.deepEqual(event.amount.value, { currency, minorUnits, exponent });
  assert.equal(event.amount.evidence, 'explicit');
  const [{ start, end }] = event.amount.spans;
  assert.equal(source.slice(start, end), token);
});

test('a full-width field separator keeps the purchase separate from the balance', () => {
  const result = extractUniversalMoney('Payment CNY ２３．５８，余额 CNY ８００．８８');
  assert.equal(result.amount.value.minorUnits, '2358');
  assert.equal(result.balance.value.minorUnits, '80088');
});

test('width and script do not resolve a shared symbol or an ambiguous grouping', () => {
  for (const token of ['＄１２．５０', '￥１，５００', '₨ ૧૨.૫૦', 'ＫＷＤ １．２５０']) {
    const { amount } = extractUniversalMoney(`Purchase ${token} at TEST SHOP`);
    assert.equal(amount.evidence, 'ambiguous', token);
    assert.equal(amount.value, null, token);
    assert.ok(amount.alternatives.length > 1, token);
  }
});

test('malformed, masked and split amounts cannot contribute a numeric fragment', () => {
  for (const token of ['USD １２，，３４', 'USD １２，．４５', 'USD １２／３４', 'ＸＸＸＸ１２３４ ＵＳＤ',
    '₹ ૧૨,૩૪.૦૦', 'EUR 1\u200923', 'EUR 1\u200b234.00', '2\u2060534,78 EUR', 'USD 1𝟚3', '𝟙2 USD']) {
    const result = inspectUniversalBankEvent(`Card purchase ${token} at TEST SHOP`);
    assert.equal(result.amount.value, null, token);
  }
});

test('an OTP or a balance cannot become a purchase after normalization', () => {
  for (const source of ['ＯＴＰ ૧૨૩૪ for purchase ₹૬૭.૮૯', 'Available balance ＵＳＤ ２３４．００']) {
    assert.equal(inspectUniversalBankEvent(source).amount.value, null, source);
  }
});

function background(country, currency, sender, token) {
  const { parseIosBackgroundAlert } = load('@/lib/ios-background-alert-parser');
  const context = { v: 1, country, parserMarket: ['AE', 'SA'].includes(country) ? country : 'ZZ',
    ledgerMoney: { currency, exponent: 2 }, sourceHash: 'a'.repeat(64) };
  return parseIosBackgroundAlert({ v: 1, context, sender, observedAt: Date.parse('2026-10-13T12:00:00Z'),
    body: `Your card ending 1234 was charged ${token} at MARINA.` });
}

test('iPhone background capture retains complete source money and existing launch routing', () => {
  const { hasBankAlertMoneyHint } = load('@/lib/launch-alert-parser');
  for (const [country, currency, sender, token, minorUnits, route] of [
    ['AE', 'AED', 'ENBD', 'AED １２．５０', '1250', 'parsed'],
    ['SA', 'SAR', 'ALRAJHI', 'SAR １２，３４５．６７', '1234567', 'parsed'],
    ['US', 'USD', 'CHASE', 'ＵＳＤ １２．５０', '1250', 'review'],
    ['IN', 'INR', 'HDFCBK', '₹ ૧,૨૩૪.૫૬', '123456', 'review'],
    ['DE', 'EUR', 'DEUTSCHEBANK', 'EUR 1\u2009234,56', '123456', 'review'],
    ['KH', 'KHR', '', '៛ ១២,៥០០', '1250000', 'review'],
  ]) {
    assert.equal(hasBankAlertMoneyHint(token), true, token);
    const result = background(country, currency, sender, token);
    assert.equal(result.route, route, token);
    assert.deepEqual(result.notification.amount, { currency, minorUnits, exponent: 2 }, token);
  }
});

test('regional launch parsing cannot post a fragment ahead of the universal parser', () => {
  for (const [country, currency, sender] of [['AE', 'AED', 'ENBD'], ['SA', 'SAR', 'ALRAJHI']]) {
    for (const figure of ['1𝟚3.45', '12\u2060534.56', '12.5\u2060𝟚', '12\u2060.50', '12.𝟝𝟘',
      '12.\u206050', '12\u200b,300.00', '12\u2060,300.00', '12,\u2060300.00', '𝟙𝟚.50']) {
      for (const token of [`${currency} ${figure}`, `${figure} ${currency}`]) {
        const result = background(country, currency, sender, token);
        assert.equal(extractUniversalMoney(`Purchase ${token} at MARINA.`).amount.value, null, token);
        assert.notEqual(result.route, 'parsed', token);
        assert.equal(result.notification?.amount, undefined, token);
      }
    }
  }
});
