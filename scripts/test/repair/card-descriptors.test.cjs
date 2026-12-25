'use strict';
/**
 * The line a card network prints: "UBER *TRIP HELP.UBER.COM", "SQ *BLUE HARBOR", "DD *DOORDASH CHIPOTLE".
 * A platform in front of the star was paid itself; a payment service only carried the shop behind it.
 * 1.0.8 filed Uber rides in the UAE under "Trip" and everywhere else under the whole line, so one platform
 * was a new shop for every trip and had no logo. All names and amounts here are invented.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const country = load('@/lib/country');
const markets = load('@/lib/markets');
const { createLaunchAlertSession } = load('@/lib/launch-alert-parser');
const { platformOfDescriptor } = load('@/lib/brand-categories');
const { transactionPresentation, readableBankDescription } = load('@/lib/transaction-presentation');
const { merchantBrandCandidate } = load('@/lib/merchant-logo-resolver');
const { verifiedMerchantIdentity } = load('@/lib/verified-logo-identities');
const at = new Date(2026, 9, 12, 12).getTime();

function shopOf(line, { cc, cur, exponent = 2, sender, text }) {
  country.setActiveCountry(cc); markets.setActiveMarket(cc === 'AE' || cc === 'SA' ? cc : 'ZZ'); markets.setLedgerCurrency(cur, exponent);
  const session = createLaunchAlertSession({ overrides: {}, activeMarket: cc, pinnedCurrency: cur, bestEffort: { enabled: true, country: cc } });
  const body = text.replace('%', line);
  const row = session.parse(body, sender, session.inspect(body, sender), undefined, at);
  assert.ok(row && row.kind === 'transaction' && row.type === 'expense', `${cc} ${line}: ${JSON.stringify(row)}`);
  return { stored: row.merchant, category: row.categoryGuess, shown: transactionPresentation({ id: 'x', accountId: 'a', date: '2026-10-12', amountFils: row.amountFils,
    title: row.merchant, category: row.categoryGuess, type: row.type, source: 'sms' }, 'en').title };
}
const AE = { cc: 'AE', cur: 'AED', sender: 'EmiratesNBD', text: 'Purchase of AED 86.40 with Credit Card ending 1234 at %, DUBAI. Avl Cr. Limit is AED 12,000.00' };
const US = { cc: 'US', cur: 'USD', sender: 'Chase', text: 'You made a $12.50 transaction with % on card ending 1234.' };
const IN = { cc: 'IN', cur: 'INR', sender: 'HDFCBK', text: 'Rs.250.00 spent on HDFC Bank Card x1234 at % on 2026-10-11.' };

test('UAE: a platform keeps its own name', () => {
  for (const [line, shop, category] of [
    ['UBER *TRIP', 'Uber', 'transport'], ['UBER *TRIP HELP.UBER.COM', 'Uber', 'transport'], ['UBER *TRIP MARINA', 'Uber', 'transport'], ['UBER *EATS', 'Uber Eats', 'dining'],
    ['CAREEM *RIDE DEIRA', 'Careem', 'transport'], ['NOON *FOOD DEIRA', 'Noon Food', 'dining'], ['NOON *MINUTES', 'Noon Minutes', 'shopping'], ['TALABAT *ORDER 12', 'Talabat', 'dining'],
    ['APPLE *SERVICES', 'Apple'],
    // The gateway's shop is still the shop behind the star.
    ['SP *BLUE HARBOR', 'Blue Harbor'], ['FAT*THE VIOLE', 'The Viole'], ['TAP*BLUE HARBOR', 'Blue Harbor'], ['KLARNA*ZARA', 'Zara', 'shopping'], ['GOOGLE*CANDLE COUPLE', 'Candle Couple'],
    ['LIME*RIDE COST', 'Lime', 'transport'], ['AIRBNB * HMFFQR29BF', 'Airbnb', 'travel'],
  ]) {
    const got = shopOf(line, AE);
    assert.equal(got.stored, shop, line);
    if (category) assert.equal(got.category, category, line);
  }
});

test('worldwide: a platform is one shop, whatever it sold', () => {
  for (const [line, shown, category, setup = US] of [
    ['UBER *TRIP', 'Uber', 'transport'], ['UBER *TRIP HELP.UBER.COM', 'Uber', 'transport'], ['UBER *ONE MEMBERSHIP', 'Uber', 'transport'], ['UBER *EATS', 'Uber Eats', 'dining'],
    ['LYFT *RIDE SUN 9AM', 'Lyft', 'transport'], ['AIRBNB * HM12AB34CD', 'Airbnb', 'travel'], ['APPLE *SERVICES', 'Apple'], ['TMOBILE*AUTO PAY', 'Tmobile', 'telecom'],
    ['DD *DOORDASH CHIPOTLE', 'Doordash Chipotle', 'dining'], ['DOORDASH*CHIPOTLE', 'Doordash Chipotle', 'dining'], ['IC* INSTACART', 'Instacart', 'groceries'],
    ['SQ *BLUE HARBOR', 'Blue Harbor'], ['PP*BLUE HARBOR', 'Blue Harbor'], ['IN *BLUE HARBOR LLC', 'Blue Harbor LLC'], ['CRV*TESCO', 'Tesco'], ['TST* BLUE HARBOR', 'Blue Harbor', 'dining'],
    ['PAYU*SWIGGY', 'Swiggy', 'dining', IN], ['RAZ*ZOMATO', 'Zomato', 'dining', IN], ['SWIGGY*ORDER', 'Swiggy', 'dining', IN],
  ]) {
    const got = shopOf(line, setup);
    assert.equal(got.shown, shown, line);
    if (category) assert.equal(got.category, category, line);
  }
});

test('rides of one platform share one name and find its logo', () => {
  const names = new Set(['UBER *TRIP', 'UBER *TRIP HELP.UBER.COM', 'UBER *TRIP 8K2QZ', 'UBER *RIDE'].map((line) => shopOf(line, US).stored));
  assert.equal(names.size, 1, [...names].join(' | '));
  assert.equal(verifiedMerchantIdentity([...names][0], 'US')?.domain, 'uber.com');
});

test('a person behind the star never joins the brand, and never goes to the logo search', () => {
  for (const line of ['PATREON *ANNA MEIER', 'VENMO *JOHN SMITH', 'CASH APP*JANE DOE', 'LYFT *MARIA GARCIA', 'BOLT *ANNA MEIER']) {
    assert.equal(platformOfDescriptor(line, 'US'), null, line);
    const stored = shopOf(line, US).stored;
    const asked = merchantBrandCandidate(stored) ?? '';
    assert.doesNotMatch(asked, /anna|meier|john|smith|jane|doe|maria|garcia/i, `${line} would ask for ${asked}`);
  }
  assert.equal(shopOf('CAREEM *AHMED ALI', AE).stored, 'Careem');
});

test('the star between two words is never shown', () => {
  for (const [line, shown] of [['GEICO *AUTO', 'Geico Auto'], ['GRUBHUB*BLUE HARBOR', 'Grubhub Blue Harbor'], ['VZWRLSS*APOCC VISB', 'Vzwrlss Apocc Visb'], ['CVS', 'CVS'], ['MTA*NYCT PAYGO', 'MTA NYCT Paygo'],
    ['Payment to *1234', 'Payment to *1234'], ['M*A*C Cosmetics', 'M A C Cosmetics'], ['Card *9876', 'Card *9876']]) assert.equal(readableBankDescription(line), shown, line);
});

test("behind Google's star: its own services keep Google's name, an app somebody else made keeps its own", () => {
  for (const setup of [US, AE]) for (const [line, shown, category, domain] of [
    ['GOOGLE *CLOUD 4BZ8', 'Google Cloud', 'software', 'google.com'], ['GOOGLE *ADS123', 'Google Ads', 'software', 'google.com'], ['GOOGLE *GSUITE_example', 'Google Workspace', 'software', 'google.com'],
    ['GOOGLE *Google Play', 'Google Play', 'entertainment', 'google.com'], ['GOOGLE *TV', 'Google TV', 'entertainment', 'google.com'],
    // Google bills for the app: "Crush" is no drink and "Candy" no sweet shop.
    ['GOOGLE *Candy Crush', 'Candy Crush', 'entertainment'], ['GOOGLE *Duolingo', 'Duolingo', 'education'], ['GOOGLE *YOUTUBEPREMIUM', 'YouTube Premium', 'entertainment', 'youtube.com'],
  ]) {
    const got = shopOf(line, setup);
    assert.equal(got.shown, shown, `${setup.cc} ${line}`);
    assert.equal(got.category, category, `${setup.cc} ${line}`);
    if (domain) assert.equal(verifiedMerchantIdentity(got.stored, setup.cc)?.domain, domain, `${setup.cc} ${line}`);
  }
});

test('who lent the money takes it back under its own name; a shop behind the star keeps its own', () => {
  for (const [line, shown] of [
    ['AFFIRM * PAY 4X3KZ', 'Affirm'], ['KLARNA* INSTALLMENT', 'Klarna'], ['AFTERPAY *INSTALLMENT', 'Afterpay'], ['ZIP *PAY 4433', 'Zip'], ['PAYTM*RECHARGE', 'Paytm'], ['PAYPAL *INST XFER', 'Paypal'],
    ['KLARNA*ASOS', 'Asos'], ['AFTERPAY*TARGET', 'Target'], ['SEZZLE*FASHION NOVA', 'Fashion Nova'], ['CLEARPAY*BOOHOO', 'Boohoo'], ['PAYPAL *BLUE HARBOR', 'Blue Harbor'],
  ]) assert.equal(shopOf(line, US).shown, shown, line);
});

test('the star may stand apart, or behind an underscore', () => {
  for (const setup of [US, AE]) for (const line of ['SQ * BLUE HARBOR', 'SQ_*BLUE HARBOR', 'Zettle_*Blue Harbor', 'SumUp  *Blue Harbor', 'IZ *BLUE HARBOR']) assert.equal(shopOf(line, setup).shown, 'Blue Harbor', `${setup.cc} ${line}`);
  for (const setup of [US, AE]) assert.equal(verifiedMerchantIdentity(shopOf('MICROSOFT*365', setup).stored, setup.cc)?.domain, 'microsoft.com', setup.cc);
});

test('a person behind the star stays private in every script', () => {
  for (const line of ['VENMO *Анна Иванова', 'CASH APP*آنا أحمد', 'LYFT *アンナ', 'PATREON *안나 김']) {
    const asked = merchantBrandCandidate(shopOf(line, US).stored) ?? '';
    assert.doesNotMatch(asked, /[^\p{Script=Latin}\p{N}\p{P}\p{Zs}\p{S}]/u, `${line} would ask for ${asked}`);
  }
});

test('a money word in a shop\'s name does not turn the payment round', () => {
  for (const setup of [US, AE, IN]) for (const line of ['RELOAD CAFE', 'THE TRANSFER STATION', 'CARE CREDIT', 'TOP UP CAFE', 'AIRBNB *DEPOSIT', 'PAID PARKING', 'REFUND CAFE']) shopOf(line, setup);
});

test('Microsoft and Xbox under every spelling, with their logos', () => {
  for (const setup of [US, AE]) for (const [line, shown, domain] of [['MSFT * E0400', 'Microsoft', 'microsoft.com'], ['MICROSOFT*XBOX', 'Xbox', 'xbox.com'], ['MSFT *XBOX', 'Xbox', 'xbox.com'], ['MICROSOFT 365', 'Microsoft 365', 'microsoft.com']]) {
    const got = shopOf(line, setup);
    assert.equal(got.shown, shown, `${setup.cc} ${line}`);
    assert.equal(verifiedMerchantIdentity(got.stored, setup.cc)?.domain, domain, `${setup.cc} ${line}`);
  }
});
