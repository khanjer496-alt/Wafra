'use strict';
/**
 * "Your Debit Card 1234 AED45.60 was used at …": the currency belongs to the amount behind it.
 *
 * The UAE and Saudi reader also knows amounts with the currency behind them ("45.60 AED"). A card's digits right in front of
 * "AED45.60" or "SR 45.60" were read that way, and 1,234.00 was booked for a payment of 45.60 (1.0.8 did it too).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const { createLaunchAlertSession } = load('@/lib/launch-alert-parser');
const { inspectAlertDraft } = load('@/lib/alert-draft');
const { setActiveCountry } = load('@/lib/country');
const { currencyMinorUnits } = load('@/lib/currency-metadata');
const markets = load('@/lib/markets');

const NOON = new Date(2026, 9, 12, 12).getTime();
const read = (country, currency, sender, text) => {
  const launch = country === 'AE' || country === 'SA';
  setActiveCountry(country); markets.setActiveMarket(launch ? country : 'ZZ'); markets.setLedgerCurrency(currency, currencyMinorUnits(currency));
  const session = createLaunchAlertSession({ overrides: {}, activeMarket: country, pinnedCurrency: currency, fxLookup: () => null, bestEffort: { enabled: true, country } });
  return session.parse(text, sender, session.inspect(text, sender), undefined, NOON);
};

test('a card number in front of the amount is not the amount', () => {
  for (const [country, currency, sender, text, minor] of [
    ['AE', 'AED', 'ADCB', 'Your Debit Card 1234 AED45.60 was used at LIDL, DUBAI. Avl Bal AED900.00', 4560],
    ['AE', 'AED', 'ADCB', 'Purchase on Card 1234 AED45.60 at LIDL, DUBAI', 4560],
    ['AE', 'AED', 'ADCB', 'Purchase on Card 1234 AED 45.60 at LIDL, DUBAI', 4560],
    ['AE', 'AED', 'ADCB', 'Purchase on Card 1234 Dhs 45.60 at LIDL, DUBAI', 4560],
    ['AE', 'AED', 'ADCB', 'Purchase on Card 1234 AED 45 at LIDL, DUBAI', 4500],
    ['AE', 'AED', 'ADCB', 'شراء بطاقة 1234 درهم45.60 لدى LIDL', 4560],
    ['SA', 'SAR', 'AlRajhi', 'POS Purchase Card 1234 SAR45.60 At LIDL', 4560],
    ['SA', 'SAR', 'AlRajhi', 'شراء بطاقة 1234 SR 45.60 لدى LIDL', 4560],
    ['SA', 'SAR', 'AlRajhi', 'شراء بطاقة 1234 ريال45.60 لدى LIDL', 4560],
    ['GB', 'GBP', 'Barclays', 'Purchase on Card 1234 £45.60 at TESCO', 4560],
    // The balance behind it has a figure of its own.
    ['AE', 'AED', 'ENBD', 'Debit Card 1234 AED45.60 Available Limit AED 12,000.00', 4560],
    ['SA', 'SAR', 'AlRajhi', 'شراء بطاقة 1234 ريال 45.60\nالرصيد: 900.00 ريال', 4560],
    ['SA', 'SAR', 'AlRajhi', 'شراء بطاقة 4417 ريال 88 في كارفور', 8800],
    ['QA', 'QAR', 'QNB', 'Your Debit Card 1234 QAR 45.60 was used at LULU', 4560],
    ['KW', 'KWD', 'NBK', 'Your Debit Card 1234 KWD45.600 was used at LULU', 45600],
  ]) {
    const entry = read(country, currency, sender, text);
    assert.deepEqual([entry?.kind, entry?.amountFils], ['transaction', minor], `${country}: ${text}`);
  }
});

test('a question in Review names the amount, not the card', () => {
  for (const text of ['Purchase on Card 1234 QAR 45.60 at LULU', 'Card ending 1234 KWD 45.600 LULU', 'حساب 1234 QAR 45.60 LULU']) {
    const found = inspectAlertDraft(text).candidates.map((candidate) => candidate.sourceText);
    assert.equal(found.length, 1, `${text}: ${found}`);
    assert.match(found[0], /45\.60/, text);
  }
  // Two real amounts stay two: "500 AED" is not a card's number here.
  assert.equal(inspectAlertDraft('Paid 500 AED 12.30 fee at LIDL with Card 5678').candidates.length, 2);
});

test('a whole amount behind the word for a card or an account, with a day, a clock or the balance behind it', () => {
  // The first version of this repair took any digit for "the figure behind the currency" and booked the day.
  for (const [country, currency, sender, text, minor] of [
    ['SA', 'SAR', 'AlRajhi', 'شراء مدى\n500 ريال\n12/10/2026\nPANDA', 50000],
    ['SA', 'SAR', 'AlRajhi', 'شراء مدى\n1500 ريال\n12/10/2026\nPANDA', 150000],
    ['SA', 'SAR', 'AlRajhi', 'PoS Purchase mada 500 SAR\n12/10/2026 14:30\nPANDA', 50000],
    ['SA', 'SAR', 'AlRajhi', 'خصم من حساب 500 ريال\n26/10/12 14:30', 50000],
    ['SA', 'SAR', 'AlRajhi', 'إيداع راتب في حسابك 5000 ريال 12/10/2026', 500000],
    ['AE', 'AED', 'ADCB', 'Purchase with card 500 AED 12/10/2026 14:30 LULU', 50000],
    ['AE', 'AED', 'ADCB', 'Purchase with card 1500 AED 12-10-2026 14:30 LULU', 150000],
    ['AE', 'AED', 'ADCB', 'Purchase with card 500 AED 7-ELEVEN', 50000],
    ['GB', 'GBP', 'Barclays', 'Purchase with card 500 GBP 12/10/2026 14:30 at TESCO', 50000],
    // A fee of 2.50, then the balance.
    ['SA', 'SAR', 'AlRajhi', 'ATM withdrawal mada 1500 SAR 2.50 fee Balance SAR 900.00', 150000],
    ['SA', 'SAR', 'AlRajhi', 'سحب مدى 1500 ريال 2.50 رسوم الرصيد 900.00 ريال', 150000],
  ]) {
    const entry = read(country, currency, sender, text);
    assert.deepEqual([entry?.kind, entry?.amountFils], ['transaction', minor], `${country}: ${text}`);
  }
  // Behind "account" the number may be the account's. Whatever it is, the day is not the amount (1.0.8 booked 12.00),
  // and what is left on the card is not one either.
  for (const text of ['Debited from your account 500 AED 12/10/2026 14:30', 'Withdrawal from account 500 AED\n12/10/2026 14:30',
    'Purchase with card 500 AED 12,350.00 available at LULU']) {
    const entry = read('AE', 'AED', 'ADCB', text);
    assert.ok(entry === null || entry.amountFils === 50000, `${text}: ${entry?.amountFils}`);
  }
});

test('an amount with its currency behind it reads as before', () => {
  for (const [country, currency, sender, text, minor] of [
    ['AE', 'AED', 'ADCB', 'Purchase of 1234 AED at IKEA with Card 5678', 123400],
    ['AE', 'AED', 'ADCB', 'Purchase of 50 AED at IKEA with Card 5678. Balance 900.00 AED', 5000],
    ['SA', 'SAR', 'AlRajhi', 'شراء بمبلغ 1234 ريال لدى LIDL بطاقة 5678', 123400],
  ]) {
    const entry = read(country, currency, sender, text);
    assert.deepEqual([entry?.kind, entry?.amountFils], ['transaction', minor], `${country}: ${text}`);
  }
});
