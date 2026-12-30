'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { createHarness, walk, text } = require('./reference-harness.cjs');

/** What the eye reads: the pieces of one text touch, and the row's two texts have a gap. */
const glued = (node) => Array.isArray(node) ? node.map(glued).join('') : node && typeof node === 'object' ? glued(node.props?.children)
  : node == null || typeof node === 'boolean' ? '' : String(node);
const drawn = (row) => [...row.props.children].filter(Boolean).map(glued).join(' ');

test('Money draws the sign first, "+AED 123.45", and says it with the number, as one accessible group', () => {
  const h = createHarness();
  const money = h.deps['@/components/ui/money'].Money;
  for (const [props, said, shown = said] of [
    [{ fils: 12345 }, 'AED 123.45'],
    [{ fils: -12345 }, 'AED −123.45', '−AED 123.45'],
    [{ fils: 12345, sign: 'plus' }, 'AED +123.45', '+AED 123.45'],
    [{ fils: 12345, sign: 'minus' }, 'AED −123.45', '−AED 123.45'],
    [{ fils: 25027, sign: 'auto' }, 'AED +250.27', '+AED 250.27'],
    [{ fils: -25027, sign: 'auto' }, 'AED −250.27', '−AED 250.27'],
    [{ fils: 12356, decimals: false }, 'AED 123.56'],
    [{ fils: 0 }, 'AED 0.00'],
    [{ fils: 12345, prefix: false }, '123.45'],
    [{ fils: -12345, prefix: false }, '−123.45'],
  ]) {
    const node = money(props);
    assert.equal(node.props.accessibilityLabel, said);
    assert.equal(node.props.accessible, true);
    assert.equal(node.props.accessibilityRole, 'text');
    assert.equal(drawn(node), shown);
  }
});

test('the sign before a currency wears the colour of the figure, not the quiet colour of the currency', () => {
  const h = createHarness();
  const row = h.deps['@/components/ui/money'].Money({ fils: 12345, sign: 'plus', color: '#0a0', currencyColor: '#999' });
  const flat = (style) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
  const [currency, digits] = [...row.props.children].filter(Boolean);
  const sign = walk(currency.props.children).find((node) => glued(node) === '+');
  assert.equal(flat(sign.props.style).color, '#0a0');
  assert.equal(flat(digits.props.style).color, '#0a0');
  assert.equal(flat(currency.props.style).color, '#999');
  assert.equal(flat(sign.props.style).fontSize, flat(currency.props.style).fontSize, 'beside small letters, a big dash would float over them');
});

test('Money follows the locale currency pattern visually and speaks the ISO code', () => {
  const h = createHarness();
  const ledgerMoney = h.deps['@/lib/ledger-money'];
  const Money = h.deps['@/components/ui/money'].Money;
  const eur = ledgerMoney.ledgerMoneySpec('EUR');
  const usd = ledgerMoney.ledgerMoneySpec('USD');
  const order = (node) => [...node.props.children].filter(Boolean)
    .map((child) => (child.props?.accessibilityLabel ? `currency:${child.props.accessibilityLabel}:${text(child)}` : "amount"));
  try {
    ledgerMoney.setDisplayMoneyLocale({ locale: 'de-DE', decimalSeparator: ',', groupSeparator: '.', region: 'DE' });
    const german = Money({ fils: 123456, moneySpec: eur });
    assert.deepEqual(order(german), ['amount', 'currency:EUR:€'], 'de-DE: 1.234,56 €');
    assert.equal(german.props.accessibilityLabel, 'EUR 1.234,56');
    ledgerMoney.setDisplayMoneyLocale({ locale: 'en-US', decimalSeparator: '.', groupSeparator: ',', region: 'US' });
    const american = Money({ fils: 123456, moneySpec: usd });
    assert.deepEqual(order(american), ['currency:USD:$', 'amount'], 'en-US: $1,234.56');
    assert.equal(american.props.accessibilityLabel, 'USD 1,234.56');
    const aed = Money({ fils: 123456, moneySpec: ledgerMoney.ledgerMoneySpec('AED') });
    assert.deepEqual(order(aed), ['currency:AED:AED', 'amount'], 'AED keeps its code first');
    assert.equal(drawn(Money({ fils: -123456, moneySpec: usd })), '−$ 1,234.56', 'the sign leads a symbol too');
    ledgerMoney.setDisplayMoneyLocale({ locale: 'de-DE', decimalSeparator: ',', groupSeparator: '.', region: 'DE' });
    assert.equal(drawn(Money({ fils: -123456, moneySpec: eur })), '−1.234,56 €', 'the number comes first there, so its sign does');
  } finally {
    ledgerMoney.setDisplayMoneyLocale(null);
  }
});

test('Arabic Money uses the same localized digits in its visible and accessible value', () => {
  const h = createHarness({ language: 'ar' });
  const node = h.deps['@/components/ui/money'].Money({ fils: 12345 });
  assert.equal(node.props.accessibilityLabel, h.format.formatAED(12345));
  assert.equal(String(text(node)).replace(/[\u2066\u2069]/g, '').replace(/\s+/g, ' ').trim(), node.props.accessibilityLabel.replace(/[\u2066\u2069]/g, '').replace(/\s+/g, ' '));
  const signed = h.deps['@/components/ui/money'].Money({ fils: 12345, sign: 'minus', moneySpec: h.deps['@/lib/ledger-money'].ledgerMoneySpec('AED') });
  assert.equal(drawn(signed), '−123.45 AED', 'the number comes first, so its sign does');
  assert.equal(signed.props.accessibilityLabel, '\u2066−123.45\u00a0AED\u2069');
});

test('Spending trend month selection is exposed to web as well as native accessibility', () => {
  const h = createHarness({ params: { view: 'trends' } });
  const months = walk(h.render('flow')).filter((node) =>
    node.props?.accessibilityRole === 'button' &&
    /Income:.*Spending:|No recorded activity/.test(node.props?.accessibilityLabel ?? ''));
  assert.equal(months.length, 12, 'six bar controls and six always-visible exact month rows');
  assert.equal(months.filter((node) => node.props['aria-selected'] === true).length, 2);
  for (const node of months) {
    assert.equal(node.props['aria-selected'], node.props.accessibilityState.selected);
  }
});
