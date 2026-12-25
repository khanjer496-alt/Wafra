'use strict';
/**
 * "USD $45.60": the code beside a sign says whose money it is.
 *
 * A Canadian, Australian or Mexican bank prints a payment abroad as "USD $45.60". Both money readers took the sign alone
 * for the reader's own, and 45.60 Mexican pesos were booked for 45.60 dollars. The same goes for ¥, £, Rs and kr.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const { createLaunchAlertSession } = load('@/lib/launch-alert-parser');
const { setActiveCountry } = load('@/lib/country');
const { currencyMinorUnits } = load('@/lib/currency-metadata');
const { scanWorldMoney } = load('@/lib/world-money');
const { inspectAlertDraft } = load('@/lib/alert-draft');
const markets = load('@/lib/markets');
const policy = load('@/lib/best-effort-autopost');
const local = load('@/lib/local-message-record');
const { inspectSourceFreeRefusedAlert } = load('@/lib/auto-import');

const NOON = new Date(2026, 9, 12, 12).getTime();
/** What one unit of a currency is worth in US dollars, roughly. */
const WORTH = { USD: 1, CAD: 0.72, AUD: 0.65, NZD: 0.58, SGD: 0.77, HKD: 0.128, MXN: 0.055, COP: 0.00025, JPY: 0.0065, CNY: 0.14, INR: 0.0115, PKR: 0.0036, LKR: 0.0033, SEK: 0.105, NOK: 0.099, DKK: 0.155, EGP: 0.021, GBP: 1.33, BRL: 0.18, TWD: 0.032,
  BOB: 0.145, KRW: 0.0007, UYU: 0.025, ARS: 0.0007, PEN: 0.27, EUR: 1.16, AED: 0.272 };
const rates = (base, quote, date) => (WORTH[base] && WORTH[quote] && base !== quote ? { base, quote, rate: WORTH[base] / WORTH[quote], date } : null);
const read = (country, currency, sender, text, fxLookup = rates) => {
  setActiveCountry(country); markets.setActiveMarket('ZZ'); markets.setLedgerCurrency(currency, currencyMinorUnits(currency));
  const session = createLaunchAlertSession({ overrides: {}, activeMarket: country, pinnedCurrency: currency, fxLookup, bestEffort: { enabled: true, country } });
  return session.parse(text, sender, session.inspect(text, sender), undefined, NOON);
};
const HOMES = [['CA', 'CAD', 'TDBANK'], ['AU', 'AUD', 'CommBank'], ['NZ', 'NZD', 'ANZ'], ['SG', 'SGD', 'DBS'], ['HK', 'HKD', 'HSBC'], ['MX', 'MXN', 'BBVA'], ['CO', 'COP', 'Bancolombia']];
const ABROAD = ['USD $45.60', 'USD: $45.60', '$45.60 (USD)', '$45.60 US', '$45.60 (US)', 'US $45.60', 'U.S. $45.60', '$45.60 USD', 'USD 45.60'];

test('a US dollar payment is never booked as the ledger\'s own dollars or pesos', () => {
  for (const [country, currency, sender] of HOMES) for (const money of ABROAD) {
    const text = `You spent ${money} at AMAZON with card ending 1234.`;
    const entry = read(country, currency, sender, text);
    assert.equal(entry?.kind, 'transaction', `${country}: ${text}`);
    assert.deepEqual([entry.originalCurrency, entry.originalAmountMinor ?? entry.originalMinorUnits], ['USD', 4560], `${country}: ${text}`);
    const worth = 45.6 / WORTH[currency];
    assert.ok(Math.abs(entry.amountFils / 10 ** currencyMinorUnits(currency) / worth - 1) < 0.01, `${country}: ${text}: ${entry.amountFils}`);
    // Without a rate nobody can say what it is worth, so the person is asked.
    assert.equal(read(country, currency, sender, text, () => null), null, `${country}, no rate: ${text}`);
  }
});

test('in Spanish and French, and behind a card number', () => {
  for (const [country, currency, sender, text] of [
    ['MX', 'MXN', 'BBVA', 'Compra por USD $45.60 en AMAZON con tarjeta *1234'],
    ['CO', 'COP', 'Bancolombia', 'Compra por USD $45.60 en AMAZON con tarjeta *1234'],
    ['CA', 'CAD', 'Desjardins', 'Achat de 45,60 $ US chez AMAZON avec votre carte 1234.'],
    ['CA', 'CAD', 'TDBANK', 'Purchase on card 1234 USD $45.60 at AMAZON.'],
  ]) {
    const entry = read(country, currency, sender, text);
    assert.deepEqual([entry?.kind, entry?.originalCurrency, entry?.originalAmountMinor ?? entry?.originalMinorUnits], ['transaction', 'USD', 4560], text);
  }
});

test('dollars spelled out: whose they are depends on the words and the country', () => {
  for (const [country, currency, sender, text, original, minor] of [
    ['CA', 'CAD', 'TDBANK', 'You spent 45.60 US dollars at AMAZON with card ending 1234.', 'USD', 4560],
    ['AU', 'AUD', 'CommBank', 'You spent 45.60 American dollars at AMAZON with card ending 1234.', 'USD', 4560],
    ['CA', 'CAD', 'Desjardins', 'Achat de 45,60 dollars américains chez AMAZON avec votre carte 1234.', 'USD', 4560],
    ['CA', 'CAD', 'TDBANK', 'You spent 45.60 dollars at TIM HORTONS with card ending 1234.', undefined, undefined],
    ['MX', 'MXN', 'BBVA', 'Compra por 45.60 dólares en AMAZON con tarjeta *1234', 'USD', 4560],
    ['MX', 'MXN', 'BBVA', 'Compra por $45.60 dólares en AMAZON con tarjeta *1234', 'USD', 4560],
    ['MX', 'MXN', 'BBVA', 'Compra por $45.60 dls en AMAZON con tarjeta *1234', 'USD', 4560],
    ['MX', 'MXN', 'BBVA', 'Compra por $45.60 pesos en OXXO con tarjeta *1234', undefined, undefined],
    ['CO', 'COP', 'Bancolombia', 'Compra por 45,60 dólares en AMAZON con tarjeta *1234', 'USD', 4560],
    ['BR', 'BRL', 'Nubank', 'Compra de 45,60 dólares aprovada em AMAZON com cartão final 1234.', 'USD', 4560],
    ['TW', 'TWD', 'CTBC', '您的信用卡末四碼1234於AMAZON消費美金45.60元', 'USD', 4560],
    ['EG', 'EGP', 'CIB', 'You spent 45.60 British pounds at TESCO with card ending 1234.', 'GBP', 4560],
    ['EG', 'EGP', 'CIB', 'You spent 45.60 pounds at SEOUDI with card ending 1234.', undefined, undefined],
  ]) {
    const entry = read(country, currency, sender, text);
    assert.deepEqual([entry?.kind, entry?.originalCurrency, entry?.originalAmountMinor ?? entry?.originalMinorUnits], ['transaction', original, minor], `${country}: ${text}`);
    if (!original) assert.equal(entry.amountFils, 4560, `${country}: ${text}`);
  }
});

test('American dollars as people really write them, in front, behind and after a card number', () => {
  const written = ['US$', 'U$S', 'u$s', 'U$D', 'Us$', 'us$', '$us', '$US', '$USD', 'USD$', 'USD.', 'U.S.$', '(USD)', '(US$)'];
  for (const [country, currency, sender] of [['BO', 'BOB', 'BNB'], ['UY', 'UYU', 'BROU'], ['AR', 'ARS', 'Galicia'], ['CO', 'COP', 'Bancolombia'], ['PE', 'PEN', 'BCP'], ['BR', 'BRL', 'Nubank'], ['DE', 'EUR', 'Sparkasse']]) {
    for (const unit of written) for (const text of [`Compra por ${unit} 45,60 en AMAZON con tarjeta 1234`, `Compra por 45,60 ${unit.replace(/\.$/, '')} en AMAZON con tarjeta 1234`, `Compra con tarjeta 1234 ${unit} 45,60 en AMAZON`]) {
      const entry = read(country, currency, sender, text);
      assert.deepEqual([entry?.kind, entry?.originalCurrency, entry?.originalAmountMinor ?? entry?.originalMinorUnits], ['transaction', 'USD', 4560], `${country}: ${text}`);
    }
  }
});

test('a unit in brackets, a sign that opens a longer one, an Arabic one with its full stops', () => {
  for (const [country, currency, sender, text, original, minor] of [
    ['MX', 'MXN', 'BBVA', 'Compra con tarjeta 1234 Importe (USD): 45.60 en TARGET', 'USD', 4560],
    ['MX', 'MXN', 'BBVA', 'Compra con tarjeta 1234 Importe (USD): 500 en TARGET', 'USD', 50000],
    ['MX', 'MXN', 'BBVA', 'Compra con tarjeta 1234 Importe (MXN): 500 en OXXO', undefined, 50000],
    ['UY', 'UYU', 'BROU', 'Compra con tarjeta 1234 $U 45,60 en DISCO', undefined, 4560],
    ['UY', 'UYU', 'BROU', 'Compra por 45,60 $U en DISCO con tarjeta 1234', undefined, 4560],
    ['CA', 'CAD', 'TDBANK', 'Purchase on card 1234 $MXN 45.60 at OXXO', 'MXN', 4560],
    ['EG', 'EGP', 'CIB', 'تم الدفع بمبلغ 45.60 د.إ.\u200f لدى CARREFOUR بالبطاقة 1234', 'AED', 4560],
    ['EG', 'EGP', 'CIB', 'تم الدفع بمبلغ \u200f45.60 ج.م.\u200f لدى CARREFOUR بالبطاقة 1234', undefined, 4560],
  ]) {
    const entry = read(country, currency, sender, text);
    assert.deepEqual([entry?.kind, entry?.originalCurrency, original ? entry?.originalAmountMinor ?? entry?.originalMinorUnits : entry?.amountFils], ['transaction', original, minor], `${country}: ${text}`);
  }
  // An account's number is never money, and a dollar two countries share is asked about.
  for (const text of ['Account 1234 (USD): you spent $45.60 at OXXO', 'Compra por B$ 45.60 en TARGET con tarjeta 1234', 'Compra por $x 45.60 en TARGET con tarjeta 1234']) {
    const entry = read('MX', 'MXN', 'BBVA', text);
    assert.notEqual(entry?.amountFils, 123400, text);
    if (/B\$|\$x/.test(text)) assert.equal(entry, null, text);
  }
});

/** [country, ledger, text, the amount in the ledger's own money], or the currency and the amount abroad. */
const reads = (rows) => {
  for (const [country, currency, text, first, second] of rows) {
    const entry = read(country, currency, 'MYBANK', text);
    if (first === null) { assert.equal(entry, null, `${country}: ${text}`); continue; }
    const got = typeof first === 'string' ? [entry?.kind, entry?.originalCurrency, entry?.originalAmountMinor ?? entry?.originalMinorUnits] : [entry?.kind, undefined, entry?.amountFils];
    assert.deepEqual(got, ['transaction', typeof first === 'string' ? first : undefined, second ?? first], `${country}: ${text}`);
  }
};

test('a code that has its figure in front of it says nothing about the next one', () => {
  // The balance, the fee or the bank's own conversion follows: the first version of this repair booked those.
  reads([
    ['CA', 'CAD', 'You spent 45 CAD. $1,250.00 available.', 4500],
    ['CA', 'CAD', 'ATM withdrawal 200 CAD. $3.00 fee. Card ending 1234.', 20000],
    ['US', 'USD', 'Payment to NETFLIX of 15 USD. $1,250.00 remaining balance on card ending 1234.', 1500],
    ['MX', 'MXN', 'Compra en OXXO por 450 MXN. $12,350.00 disponible en tarjeta *1234', 45000],
    ['IN', 'INR', 'Your a/c XX1234 is debited for 500 INR. Rs 12,500.00 available balance.', 50000],
    ['DE', 'EUR', 'Zahlung an REWE 45 EUR. €1.250,00 verfügbar. Karte 1234', 4500],
    ['GB', 'GBP', 'Payment to TESCO of 45 GBP. £1,250.00 remaining on card ending 1234.', 4500],
    ['ZA', 'ZAR', 'You spent 500 ZAR. R12,500.00 available.', 50000],
    ['US', 'USD', 'You were charged 500 MXN $28.50 at HOTEL CANCUN with card ending 1234.', 'MXN', 50000],
    ['US', 'USD', 'You spent (500 MXN) $28.50 at HOTEL CANCUN with card ending 1234.', 'MXN', 50000],
    ['US', 'USD', 'You spent $500 MXN $28.50 at HOTEL CANCUN with card ending 1234.', 'MXN', 50000],
    ['GB', 'GBP', 'You spent 500 EGP £7.81 at SEOUDI with card ending 1234.', 'EGP', 50000],
  ]);
  // The bank's own figure counts, whatever the rate of the day says.
  for (const [country, currency, text, minor] of [
    ['US', 'USD', 'You were charged 500 MXN $28.50 at HOTEL CANCUN with card ending 1234.', 2850],
    ['US', 'USD', 'You spent 80000 COP $20.50 at EXITO with card ending 1234.', 2050],
    ['CA', 'CAD', 'You spent 45 USD $62.10 at AMAZON with card ending 1234.', 6210],
    ['CA', 'CAD', 'You spent $45 USD $62.10 at AMAZON with card ending 1234.', 6210],
    ['AU', 'AUD', 'You spent 45 USD. $69.50 was charged to your card ending 1234.', 6950],
    ['NO', 'NOK', 'Kjøp 500 SEK kr 526,30 hos ICA med kort 1234.', 52630],
  ]) assert.equal(read(country, currency, 'MYBANK', text)?.amountFils, minor, `${country}: ${text}`);
});

/** What Review offers for a message that was not added: the amounts to choose from, or null when it does not ask at all. */
const asks = (country, currency, text) => {
  setActiveCountry(country); markets.setActiveMarket('ZZ'); markets.setLedgerCurrency(currency, currencyMinorUnits(currency));
  const session = createLaunchAlertSession({ overrides: {}, activeMarket: country, pinnedCurrency: currency, fxLookup: rates, bestEffort: { enabled: true, country } });
  const added = session.parse(text, 'MYBANK', session.inspect(text, 'MYBANK'), undefined, NOON);
  const found = inspectSourceFreeRefusedAlert({ source: text, sender: 'MYBANK', observedAt: NOON, channel: 'inbox', session });
  if (added !== null || found.kind !== 'review') return { added: added?.amountFils ?? null, kind: found.kind };
  const { value, alternatives } = found.candidate.event?.amount ?? { value: found.candidate.amount, alternatives: [] };
  return (value ? [value] : alternatives).map((money) => `${money.currency} ${money.minorUnits}`);
};

test('where only the reader can say whose money it is, Review asks', () => {
  for (const [country, currency, text, want] of [
    // A branch and its dollars, or 1,234 dollars and what the bank made of them?
    ['MX', 'MXN', 'Compra WALMART 1234 USD $45.60 tarjeta *9876', ['USD 4560', 'MXN 4560']],
    ['MX', 'MXN', 'Compra AMAZON 1234 USD $45.60 con tarjeta *9876', ['USD 4560', 'MXN 4560']],
    ['CA', 'CAD', 'Purchase at Walmart 1234 USD $45.60 on card 9876', ['USD 4560', 'CAD 4560']],
    ['CA', 'CAD', 'Purchase AMAZON 500 MXN $28.50 on card 9876', ['MXN 2850', 'CAD 2850']],
    // A company's name, or its country's money?
    ['US', 'USD', 'Payment to ARS $189.00 from account ending 1234.', ['ARS 18900', 'USD 18900']],
    ['US', 'USD', 'Your ARS $45.60 bill was paid with card 1234', ['ARS 4560', 'USD 4560']],
    ['US', 'USD', 'Direct debit COP $45.60 account 1234', ['COP 4560', 'USD 4560']],
    ['HK', 'HKD', 'You spent CLP $45,000 at SANTIAGO CAFE with card ending 1234.', ['CLP 45000']],
    // The end of a branch's address, or its dollars?
    ['CA', 'CAD', 'Purchase BP 1234 AU $45.60 card 9876', ['AUD 4560', 'CAD 4560']],
    // Two amounts in the reader's own money, and no word that says which was paid.
    ['MX', 'MXN', 'Compra con tarjeta 500 MXN $250.00 OXXO', ['MXN 25000', 'MXN 50000']],
    ['CA', 'CAD', 'Purchase at COSTCO 1500 CAD $250.00 Laval', ['CAD 25000', 'CAD 150000']],
  ]) assert.deepEqual(asks(country, currency, text), want, `${country}: ${text}`);
});

test('a bank that prints a bare sign for the reader\'s own money is asked about the same shapes', () => {
  // The older reader leaves "$" open and the ledger's own dollars were booked before the other reader was heard.
  for (const sender of ['BANK', 'TDBANK', 'HSBC', 'ANZ']) for (const text of ['You paid ARS $4,500.00 with card 1234.', 'Payment to COP $4,500 from account 1234 was successful.']) {
    assert.equal(read('CA', 'CAD', sender, text), null, `${sender}: ${text}`);
  }
  const entry = read('CA', 'CAD', 'TDBANK', 'You spent $45.60 US Dollars at AMAZON with card ending 9876.');
  assert.deepEqual([entry?.originalCurrency, entry?.originalAmountMinor ?? entry?.originalMinorUnits], ['USD', 4560]);
});

test('the balance or the fee behind the ledger\'s own code is not the payment', () => {
  reads([
    ['MX', 'MXN', 'Compra con tarjeta 500 MXN $12,350.00 disponible OXXO', 50000],
    ['MX', 'MXN', 'Retiraste 500 MXN $35.00 comision tarjeta 1234', 50000],
    ['MX', 'MXN', 'Compraste 500 MXN $12,350.00 disponible en OXXO tarjeta 1234', 50000],
    ['CA', 'CAD', 'Purchase at COSTCO 1500 CAD $250.00 remaining on card 1234', 150000],
    ['CA', 'CAD', 'You bought 200 CAD $1,250.00 available at COSTCO with card 1234', 20000],
    ['US', 'USD', 'Purchase at IKEA 450 USD $91,250.00 available. Card 1234', 45000],
    ['GB', 'GBP', 'Purchase at IKEA 450 GBP £91,250.00 available. Card 1234', 45000],
  ]);
  // The label in front of a whole amount, and the day in front of one.
  assert.equal(read('MX', 'MXN', 'MYBANK', 'Compra en AMAZON Monto:500 USD $9,250.00 tarjeta 1234')?.amountFils, 925000);
  assert.equal(read('MX', 'MXN', 'MYBANK', 'Compra 12 Oct 500 MXN $35.00 comision OXXO tarjeta 1234')?.amountFils, 50000);
});

test('a shop whose name ends in a number, then the ledger\'s own code and sign', () => {
  for (const shop of ['WALMART 1234', 'walmart 1234', '7-ELEVEN 34567', '5GUYS 1234', 'ROUTE 66', 'SHELL OIL 574440', 'MOTEL 6', 'TARGET T-1234', 'CVS/PHARMACY 01234']) reads([
    ['US', 'USD', `Purchase at ${shop} USD $45.60 card ending 9876`, 4560],
    ['CA', 'CAD', `Purchase at ${shop} CAD $45.60 on card 9876`, 4560],
    ['GB', 'GBP', `Purchase at ${shop} GBP £45.60 card ending 9876`, 4560],
  ]);
  reads([['MX', 'MXN', 'Compra AMAZON 1234 MXN $45.60 con tarjeta *9876', 4560]]);
});

test('"au" in French capitals is no Australian dollar', () => {
  reads([
    ['CA', 'CAD', 'DEPOT DE 1 250,00 $ AU COMPTE 1234', 125000],
    ['CA', 'CAD', 'RETRAIT DE 45,60 $ AU GUICHET, CARTE 1234', 4560],
    ['CA', 'CAD', 'ACHAT DE 45,60 $ AU IGA. CARTE 1234.', 4560],
    ['CA', 'CAD', 'ACHAT DE 45,60 $ AU CHEZ CORA, CARTE 1234', 4560],
    ['CA', 'CAD', 'Achat de 45,60 $ HK Resto, carte 1234', 4560],
    ['US', 'USD', 'PURCHASE 45.60$ AU BON PAIN, CARD 1234', 4560],
    ['CA', 'CAD', 'Achat de 45,60 $ AU chez COLES avec la carte 1234.', 'AUD', 4560],
    ['CA', 'CAD', 'Achat de 45,60 $ NZ, carte 1234', 'NZD', 4560],
    ['CA', 'CAD', 'Achat de 45,60 $ É.-U. chez AMAZON avec la carte 1234.', 'USD', 4560],
    ['CA', 'CAD', 'You spent 45.60 dollars USD at AMAZON with card ending 1234.', 'USD', 4560],
  ]);
});

test('what everybody at home means by three letters', () => {
  // Hong Kong's power company, British sick pay, an Indian railway: never pesos, or pounds of South Sudan, or rupees of the Seychelles.
  reads([
    ...['CLP $450.00 was debited from your account 1234', 'Direct debit CLP $450.00 account 1234', 'Your payment of CLP $450.00 was successful. Account 1234', '自動轉賬 CLP $450.00 由戶口1234扣除'].map((text) => ['HK', 'HKD', text, 45000]),
    ['HK', 'HKD', 'Your CLP $450.50 bill has been paid from account 1234', 45050],
    ['GB', 'GBP', 'You paid SSP £4.50 with card ending 1234.', 450],
    ['GB', 'GBP', 'SSP £116.75 credited to account 1234', 11675],
    ['IN', 'INR', 'SCR Rs 45.00 debited from a/c XX1234', 4500],
    // Pesos have no cents, so these are the reader's own dollars.
    ['US', 'USD', 'Direct debit CLP $45.60 account 1234', 4560],
    ['US', 'USD', 'You spent COP $45,600 at EXITO with card ending 1234.', 'COP', 4560000],
  ]);
});

test('small signs: Bolivia, a small c, and the state NT', () => {
  reads([
    ['BO', 'BOB', 'Compra $b 45.60 en FARMACORP tarjeta 1234', 4560],
    ['CA', 'CAD', 'You spent c$2,500.60 at IKEA with card ending 1234.', 250060],
    ['AU', 'AUD', 'Purchase BP 1234 NT $45.60 card 9876', 4560],
  ]);
  // "4，500" behind a label's wide colon is one figure; in "14:30，450円" the comma parts two.
  reads([['JP', 'JPY', 'ご利用金額：４，５００円 SOGO カード9876', 4500]]);
  // The unit is "RUB": the full stop behind it ends the sentence, and the shop follows.
  assert.equal(read('RU', 'RUB', '900', 'Оплата. Карта *9771. 4212.66 RUB. IKEA. Доступно 15000.00 RUB')?.amountFils, 421266);
});

test('a dollar with its country\'s letters behind the amount', () => {
  reads([
    ['AG', 'XCD', 'You spent 45.60 EC$ at LIDL with card ending 1234.', 4560],
    ['KI', 'AUD', 'You spent 45.60 AU$ at LIDL with card ending 1234.', 4560],
    ['CA', 'CAD', 'You spent 45.60 AU$ at COLES with card ending 1234.', 'AUD', 4560],
    ['US', 'USD', 'You spent 45.60 C$ at LOBLAWS with card ending 1234.', 'CAD', 4560],
  ]);
});

test('a shop or a company that looks like a code or a country', () => {
  reads([
    ['CA', 'CAD', 'Purchase TOYS R US $45.60 card ending 1234.', 4560],
    ['CA', 'CAD', 'Purchase at AMAZON AU $45.60 on card ending 1234.', 4560],
    ['MX', 'MXN', 'Compra $450.00 DOLLAR TREE tarjeta *9876', 45000],
    ['MX', 'MXN', 'Compra $4,560.00 DOLLAR RENT A CAR con tarjeta *1234', 456000],
    ['CO', 'COP', 'Compra $45.600 Dollar City tarjeta 1234', 4560000],
    ['MX', 'MXN', 'Compra $456.00 Dollar General tarjeta 1234', 45600],
    ['MX', 'MXN', 'Compra $456.00 Dólar Loco tarjeta 1234', 45600],
    ['MX', 'MXN', 'Compra por $45.60 Dólar Americano en AMAZON tarjeta 1234', 'USD', 4560],
    ['US', 'USD', 'Payment to ARS $189.00 from account ending 1234.', null],
    ['CA', 'CAD', 'PURCHASE OF US $45.60 AT AMAZON CARD 1234', 'USD', 4560],
  ]);
  // Hong Kong's power company, never 450 Chilean pesos.
  for (const text of ['You have paid CLP $450.00 with card ending 1234.', 'Autopay CLP $450.00 debited from account 1234.', '您已成功繳付 CLP $450.00 由戶口1234扣除']) {
    const entry = read('HK', 'HKD', 'HSBC', text);
    assert.ok(entry === null || entry.amountFils === 45000, `${text}: ${entry?.amountFils}`);
  }
  assert.equal(read('US', 'USD', 'MYBANK', 'You paid COP $45,600 at EXITO with card ending 1234.')?.originalCurrency, 'COP');
});

test('"US $45.60" behind a shop\'s name, on its line or on the next one, is American money', () => {
  // The first repair of "TOYS R US" gave up behind any name, and 45.60 pesos were booked for 839.
  reads([
    ['MX', 'MXN', 'Compra aprobada en AMAZON US $45.60', 'USD', 4560],
    ['MX', 'MXN', 'Compra aprobada\nNETFLIX\nUS $45.60\nTarjeta 7731', 'USD', 4560],
    ['MX', 'MXN', 'Transacci\u00f3n Internacional US $45.60 AMAZON tarjeta 7731', 'USD', 4560],
    ['CO', 'COP', 'Compra en AMAZON US $45.60 con tarjeta 7731', 'USD', 4560],
    ['CA', 'CAD', 'Purchase approved\nNETFLIX\nUS $45.60\nCard 7731', 'USD', 4560],
    ['AU', 'AUD', 'International Transaction US $45.60 at AMAZON card 7731', 'USD', 4560],
    ['CA', 'CAD', 'Purchase at Starbucks 441 US $45.60 on card 7731', 'USD', 4560],
    ['CA', 'CAD', 'Purchase of $88.25 US Dollars at AMAZON', 'USD', 8825],
  ]);
  // The bank's own conversion stands beside it.
  for (const [country, currency, text, minor] of [
    ['CA', 'CAD', 'Purchase at AMAZON US $45.60 (CAD $63.38) on card 7731', 6338],
    ['MX', 'MXN', 'Compraste 45.60 d\u00f3lares (MXN $839.04) en AMAZON', 83904],
    ['MX', 'MXN', 'Pagaste 45.60 d\u00f3lares (MXN $839.04) a NETFLIX', 83904],
  ]) assert.deepEqual([read(country, currency, currency === 'CAD' ? 'RBC' : 'BBVA', text)?.amountFils], [minor], text);
  // Shein's American shop, or American dollars? And 45,600 pesos at "Amazon US", or as many dollars? Nobody but the reader knows.
  for (const [country, currency, sender, text] of [
    ['CA', 'CAD', 'RBC', 'Purchase at SHEIN US $45.60 on card ending 1234.'], ['CA', 'CAD', 'TDBANK', 'Purchase at TIM HORTONS US $45.60 card 1234'],
    ['CL', 'CLP', 'BancoEstado', 'Compra en AMAZON US $45.600 tarjeta 1234'],
  ]) assert.equal(read(country, currency, sender, text), null, text);
});

test('the country a shop ends in is not the country of the money', () => {
  // "AU" in front of "$" was taken for Australian dollars wherever it stood: 63.38 at KOGAN.COM.AU became 72.14.
  for (const [country, currency, sender, text, minor] of [
    ['NZ', 'NZD', 'Google Wallet', 'KOGAN.COM.AU $63.38 with Visa \u2022\u2022\u2022\u2022 7731', 6338],
    ['HK', 'HKD', 'HSBC', 'QANTAS AIRWAYS, MASCOT, AU $63.38 was charged to your card ending 7731.', 6338],
    ['CA', 'CAD', 'RBC', 'Purchase at KOGAN.COM.AU $63.38 on card 7731', 6338],
    ['CA', 'CAD', 'RBC', 'Purchase at KLOOK.COM/HK $63.38 on card 7731', 6338],
    ['CA', 'CAD', 'RBC', 'Purchase approved\nAMAZON.COM\nSEATTLE, US\n$63.38\nCard 7731', 6338],
    ['CA', 'CAD', 'RBC', 'Purchase at NORTHMART, YELLOWKNIFE, NT $45.60 on card 7731', 4560],
    ['US', 'USD', 'CHASE', 'Purchase at OXXO, CANCUN, MX $45.60 on card 7731', 4560],
    ['US', 'USD', 'CHASE', 'Purchase at TIM HORTONS TORONTO ON CAN $45.60 on card 7731', 4560],
    ['CO', 'COP', 'Bancolombia', 'AMAZON.COM\nSEATTLE\nUS\n$182.400\nTarjeta 7731 compra aprobada', 18240000],
  ]) {
    const entry = read(country, currency, sender, text);
    assert.deepEqual([entry?.kind, entry?.amountFils, entry?.originalCurrency ?? currency], ['transaction', minor, currency], `${country}: ${text}`);
  }
  // Behind a town "US $" may be either, so Review asks.
  assert.equal(read('MX', 'MXN', 'BBVA', 'AMAZON.COM, SEATTLE, US $63.38 was charged to your card ending 7731.'), null);
  // Where the words announce an amount, the letters are the money's.
  reads([
    ['NZ', 'NZD', 'You spent AU $45.60 at COLES with card ending 1234.', 'AUD', 4560],
    ['AU', 'AUD', 'Card purchase at COUNTDOWN. Amount: NZ $45.60. Card ending 1234', 'NZD', 4560],
    ['US', 'USD', 'Purchase at LOBLAWS for CAN $45.60 with card ending 1234.', 'CAD', 4560],
  ]);
});

test('a fee behind the payment stays the fee when the balance comes next', () => {
  for (const [country, currency, sender, text, minor] of [
    ['CA', 'CAD', 'TDBANK', 'Paid Costco 120 CAD $3.00 fee Available balance $900.00', 12000],
    ['CA', 'CAD', 'TDBANK', 'Paid Costco 120 CAD $1,350.22 available Ref AB12345', 12000],
    ['MX', 'MXN', 'BBVA', 'Retiro Cajero 500 MXN $35.00 comisi\u00f3n saldo disponible $900.00', 50000],
    ['MX', 'MXN', 'BBVA', 'Compra Liverpool 500 MXN $35.00 IVA Saldo $900.00', 50000],
    ['MX', 'MXN', 'BBVA', 'COMPRA LIVERPOOL 850 MXN $12,350.00 DISPONIBLE AUT 881200', 85000],
  ]) assert.deepEqual([read(country, currency, sender, text)?.amountFils], [minor], text);
});

test('the word for the balance speaks for the figure behind it, if there is one', () => {
  for (const [country, currency, sender, text, minor] of [
    ['CA', 'CAD', 'RBC', 'Purchase at WALMART 1234 CAD $45.60 Available balance: CAD $900.00', 4560],
    ['CA', 'CAD', 'RBC', 'Purchase at WALMART 3014 CAD $45.60. Your available balance is $900.00', 4560],
    ['MX', 'MXN', 'BBVA', 'Compra en OXXO 50442 MXN $45.60. Saldo $900.00', 4560],
    ['MX', 'MXN', 'BBVA', 'Compra en OXXO 1234 MXN $45.60 cargo a tarjeta 7731', 4560],
  ]) assert.deepEqual([read(country, currency, sender, text)?.amountFils], [minor], text);
});

test('Chinese, Japanese and Korean texts write the code, the name and the comma without a space', () => {
  reads([
    ['TW', 'TWD', '您的信用卡末四碼9876於AMAZON消費USD $45.60', 'USD', 4560],
    ['TW', 'TWD', '您的信用卡末四碼9876於AMAZON消費美金$45.60', 'USD', 4560],
    ['HK', 'HKD', '您的信用卡(尾號9876)於SOGO消費CNY ¥1,280', 'CNY', 128000],
    ['HK', 'HKD', '您的信用卡(尾號9876)於SOGO消費新台幣$1,280', 'TWD', 128000],
    ['CN', 'CNY', '您尾号9876的信用卡在LAWSON消费日元¥4,500', 'JPY', 450000],
    ['KR', 'KRW', '신한카드(9876)해외승인CAD $45.60 10/12 14:30 AMAZON', 'CAD', 4560],
    ['TW', 'TWD', '您的信用卡末四碼9876於SOGO消費NT＄１，２８０', 128000],
    ['TW', 'TWD', '您的信用卡末四碼9876於SOGO消費１，２８０元', 128000],
    ['KR', 'KRW', '신한카드(9876)승인 홍*동 ￦１２，０００(일시불)10/12 14:30 스타벅스', 12000],
    ['CN', 'CNY', '您尾号9876的信用卡10月12日14:30，450.00元消费SOGO', 45000],
  ]);
});

test('capitals change nothing', () => {
  reads([
    ['CA', 'CAD', 'YOU SPENT $45.60 US AT AMAZON WITH CARD ENDING 1234.', 'USD', 4560],
    ['CA', 'CAD', 'ACHAT DE 45,60 DOLLARS AMÉRICAINS CHEZ AMAZON CARTE 9876', 'USD', 4560],
    ['CA', 'CAD', 'You spent 45.60 dollars (US) at AMAZON with card ending 9876.', 'USD', 4560],
    ['MX', 'MXN', 'Compra por $45.60 US DLLS en AMAZON con tarjeta *1234', 'USD', 4560],
    ['US', 'USD', 'You spent 45.60 British Pounds at TESCO with card ending 1234.', 'GBP', 4560],
    ['US', 'USD', 'You spent 45.60 Canadian Dollars at TIM HORTONS with card ending 1234.', 'CAD', 4560],
  ]);
});

test('the bank\'s own conversion beside it is the ledger\'s amount', () => {
  const entry = read('CA', 'CAD', 'TDBANK', 'You spent USD $45.60 (CAD $62.10) at AMAZON with card ending 1234.');
  assert.deepEqual([entry?.kind, entry?.amountFils], ['transaction', 6210]);
});

test('the reader\'s own code, a bare sign and a US ledger read as before', () => {
  for (const [country, currency, sender, money, minor] of [
    ['CA', 'CAD', 'TDBANK', 'CAD $45.60', 4560], ['CA', 'CAD', 'TDBANK', '$45.60', 4560], ['CA', 'CAD', 'TDBANK', 'C$45.60', 4560],
    ['MX', 'MXN', 'BBVA', 'MXN $450.00', 45000], ['MX', 'MXN', 'BBVA', '$450.00 MXN', 45000], ['CO', 'COP', 'Bancolombia', 'COP $45.600', 4560000],
    ['US', 'USD', 'CHASE', 'USD $45.60', 4560], ['US', 'USD', 'CHASE', '$45.60 USD', 4560], ['US', 'USD', 'CHASE', '$45.60', 4560],
  ]) {
    const text = `You spent ${money} at AMAZON with card ending 1234.`;
    const entry = read(country, currency, sender, text);
    assert.deepEqual([entry?.kind, entry?.amountFils], ['transaction', minor], `${country}: ${text}`);
  }
});

const both = (country, currency, text) => ({
  world: scanWorldMoney(text, { country, ledgerCurrency: currency }).map(({ value }) => (value ? `${value.currency} ${value.minorUnits}` : '?')),
  draft: inspectAlertDraft(text).candidates.map(({ currency: known, interpretations }) => (known ? `${known} ${interpretations[0].minorUnits}` : '?')),
});

test('the other signs countries share: ¥, £, Rs and kr', () => {
  for (const [country, currency, text, want] of [
    ['CN', 'CNY', 'JPY ¥4,500 at LAWSON', 'JPY 4500'], ['JP', 'JPY', 'CNY ¥45.60 at LAWSON', 'CNY 4560'],
    ['IN', 'INR', 'PKR Rs 4,500.00 at DARAZ', 'PKR 450000'], ['IN', 'INR', 'LKR Rs.4,500.00 at KEELLS', 'LKR 450000'], ['PK', 'PKR', 'INR Rs. 450.00 at DMART', 'INR 45000'],
    ['SE', 'SEK', 'NOK kr 249,00 KIWI', 'NOK 24900'], ['EG', 'EGP', 'GBP £45.60 at TESCO', 'GBP 4560'],
    ['US', 'USD', 'CDN $45.60 at TIM HORTONS', 'CAD 4560'], ['US', 'USD', '$45.60 CDN at TIM HORTONS', 'CAD 4560'],
  ]) assert.deepEqual(both(country, currency, text), { world: [want], draft: [want] }, text);
});

test('a code with its own sign before or behind the amount, in any country', () => {
  for (const [country, currency, text, want] of [
    ['DE', 'EUR', 'ZAR R 45.60 at CHECKERS', 'ZAR 4560'], ['DE', 'EUR', '45.60 R ZAR at CHECKERS', 'ZAR 4560'], ['CA', 'CAD', 'Card 1234 PHP P 45.60 at SM', 'PHP 4560'],
    ['GB', 'GBP', 'PKR ₨45.60 at DARAZ', 'PKR 4560'], ['CA', 'CAD', 'Achat de 45,60 $ USD chez AMAZON', 'USD 4560'], ['US', 'USD', '45.60 $ NZD at COUNTDOWN', 'NZD 4560'],
    ['DK', 'DKK', 'kr45.60 SEK at WILLYS', 'SEK 4560'], ['US', 'USD', 'Card 1234 NZD: $45.60 at COUNTDOWN', 'NZD 4560'], ['US', 'USD', 'MXNMX$45.60 at OXXO', 'MXN 4560'],
  ]) assert.deepEqual(both(country, currency, text).world, [want], `${country}: ${text}`);
  // At home the sign is the reader's own; a sign nobody there writes is money of an unknown kind, never the ledger's.
  assert.deepEqual(both('PK', 'PKR', '₨45.60 at DARAZ').world, ['PKR 4560']);
  assert.deepEqual(both('DE', 'EUR', '₨45.60 at DARAZ').world, ['?']);
  assert.equal(read('DE', 'EUR', 'N26', 'You spent ₨45.60 at DARAZ with card ending 1234.'), null);
});

test('a word or a code that belongs to something else does not change the sign', () => {
  assert.deepEqual(both('CA', 'CAD', 'COFFEE CUP $4.50').world, ['CAD 450']);
  assert.deepEqual(both('CA', 'CAD', 'Purchase $45.60 US FOODS').world, ['CAD 4560']);
  assert.deepEqual(both('CA', 'CAD', '62.10 CAD $45.60').world, ['CAD 6210', 'CAD 4560']);
  assert.deepEqual(both('MX', 'MXN', '500 MXN $28.50 USD at HOTEL').world, ['MXN 50000', 'USD 2850']);
  assert.deepEqual(both('CA', 'CAD', 'USD $45.60 CAD $62.10 at SHOP'), { world: ['USD 4560', 'CAD 6210'], draft: ['USD 4560', 'CAD 6210'] });
  assert.deepEqual(both('CA', 'CAD', 'Card 1234 USD $45.60 at AMAZON'), { world: ['USD 4560'], draft: ['USD 4560'] });
});

test('an iPhone text and an iPhone notification read it the same way', () => {
  policy.setBestEffortAutoPostEnabled?.(true);
  let number = 0;
  const record = (country, currency, source, sender, text) => {
    markets.setActiveMarket('ZZ'); markets.setLedgerCurrency(currency, 2); setActiveCountry(country);
    const now = new Date(NOON); number += 1;
    const raw = JSON.stringify({ v: 1, id: `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`, text, sender, source, observedAt: new Date(NOON - 60_000).toISOString() });
    const session = createLaunchAlertSession({ overrides: {}, activeMarket: 'ZZ', pinnedCurrency: currency, fxLookup: () => null, bestEffort: { enabled: true, country } });
    return local.parseLocalMessageRecord(raw, now, local.preflightLocalMessageRecord(raw, now).market, session);
  };
  for (const [country, currency] of [['CA', 'CAD'], ['MX', 'MXN'], ['AU', 'AUD']]) for (const [source, sender] of [['message', 'TDBANK'], ['notification', 'Wafra Notification']]) {
    const abroad = record(country, currency, source, sender, 'You spent USD $45.60 at AMAZON with card ending 1234.');
    assert.notEqual(abroad.kind, 'parsed', `${country} ${source}`);
    assert.deepEqual([abroad.item?.event?.amount?.value?.currency, abroad.item?.event?.amount?.value?.minorUnits], ['USD', '4560'], `${country} ${source}`);
    const home = record(country, currency, source, sender, 'You spent $45.60 at AMAZON with card ending 1234.');
    assert.deepEqual([home.kind, home.row?.amountFils], ['parsed', 4560], `${country} ${source}`);
  }
});
