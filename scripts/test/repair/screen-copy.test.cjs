const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const loadTs = require('./load-typescript.cjs');
const { createHarness, walk, text } = require('./reference-harness.cjs');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const root = path.resolve(__dirname, '../../..');

test('an unknown credit balance keeps its placeholder instead of disappearing', () => {
  const tree = createHarness({ state: {
    transactions: [], cardDues: [],
    accounts: [{ id: 'unknown-credit', kind: 'card', cardType: 'credit', name: 'Unknown card' }],
  } }).render('wallet');
  const row = walk(tree).find(node => node.props?.testID === 'wallet-card-unknown-credit');
  assert.ok(row);
  assert.match(text(row), /—/);
});

test('free capture shows a fixed end date through day zero, day two and expiry without a store trial claim', () => {
  const { freeCaptureCopy } = load('@/lib/free-capture-copy');
  for (const invalid of [0, -1, NaN, Infinity, Number.MAX_VALUE]) {
    assert.equal(freeCaptureCopy(invalid, 'en').endAtMs, null);
  }
  const start = new Date(2026, 10, 9, 12, 30).getTime();
  for (const language of ['en', 'ar']) {
    const first = freeCaptureCopy(start, language, start);
    const second = freeCaptureCopy(start, language, start + 2 * 86400000);
    const expired = freeCaptureCopy(start, language, start + 3 * 86400000);
    assert.equal(first.endAtMs, start + 3 * 86400000);
    assert.equal(first.status, second.status);
    assert.notEqual(first.status, expired.status);
    assert.match(first.status, /12/);
    assert.doesNotMatch(first.status + first.after, /trial|تجريب/iu);
    assert.match(first.after, /Pro|برو/);
  }
});

test('Arabic inline ledger money is one isolated number-then-code run', () => {
  const i18n = load('@/lib/i18n');
  const format = load('@/lib/format');
  i18n.setLanguage('ar');
  assert.equal(format.formatAED(12345), '\u2066123.45\u00a0AED\u2069');
  const uiMoney = load('@/lib/ui-money-text');
  // The sign is a real minus and stays inside the run, right before the number.
  assert.equal(uiMoney.formatMoneyText(-12345, { currency: 'AED', exponent: 2 }), '\u2066\u2212123.45\u00a0AED\u2069');
  i18n.setLanguage('en');
  assert.equal(format.formatAED(12345), 'AED 123.45');
});

for (const language of ['en', 'ar']) test(`${language}: a credit card reads like a bank row, with what the figure is in its group heading`, () => {
  const tree = createHarness({ language }).render('wallet');
  const owed = language === 'ar' ? /عليك|مستحق/ : /owed/i;
  const heading = walk(tree).find(node => node.props?.testID === 'account-group-credit');
  assert.match(text(walk(heading).find(node => node.props?.accessibilityRole === 'header')), owed);
  const row = walk(tree).find(node => node.props?.testID === 'wallet-card-credit');
  assert.match(text(row), /2,800/);
  // The row still says it whole to a screen reader.
  assert.ok(walk(row).some(node => owed.test(node.props?.accessibilityLabel ?? '') && /2,800/.test(node.props.accessibilityLabel)));
});

test('Arabic hero figures match inline number-then-code order', () => {
  const h = createHarness({ language: 'ar' });
  const { BandFigure } = h.deps['@/components/ui/band/band-figure'];
  const node = BandFigure({ fils: 12345, moneySpec: { currency: 'AED', exponent: 2 }, palette: { onBand: '#fff', onBandSecondary: '#aaa' } });
  assert.equal(text(node).replace(/\s+/g, ''), '123.45AED');
  assert.equal(node.props.accessibilityLabel, '\u2066123.45\u00a0AED\u2069');
});
