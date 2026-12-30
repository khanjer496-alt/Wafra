'use strict';
/**
 * Shops whose names hold a sentence's small words.
 *
 * "Café de la Paix", "Bar El Pozo", "Cafe On The Hill" and "Apotheke am Bahnhof" came out as "Café", "Bar" and "Apotheke":
 * the reader took the small word for the sentence going on. With a capital, or before a place that has one, it is the
 * name's; "in London", "on Monday" and "From HDFC Bank" still are not.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const built = (name) => require(path.join(__dirname, '../build', `${name}.js`));
const { createLaunchAlertSession } = built('launch-alert-parser');
const markets = built('markets');
const { setActiveCountry } = built('country');

const NOON = new Date(2026, 9, 12, 12).getTime();
const nameIn = (country, currency, sender, text) => {
  setActiveCountry(country); markets.setActiveMarket(country === 'AE' ? country : 'ZZ'); markets.setLedgerCurrency(currency, 2);
  const session = createLaunchAlertSession({ overrides: {}, activeMarket: country, pinnedCurrency: currency, bestEffort: { enabled: true, country } });
  const inspected = session.inspect(text, sender);
  return (session.parse(text, sender, inspected, country === 'AE' ? 'AE' : undefined, NOON) ?? session.parseUnproven(text, sender, inspected, NOON))?.merchant ?? null;
};
const BANKS = {
  FR: ['EUR', 'BNP PARIBAS', (shop) => `Paiement de 12,50 € chez ${shop} avec votre carte 1234.`],
  ES: ['EUR', 'BBVA', (shop) => `Has pagado 12,50 € en ${shop} con tu tarjeta 1234.`],
  MX: ['MXN', 'BBVA México', (shop) => `Compra aprobada por $12.50 en ${shop} con tarjeta 1234.`],
  NL: ['EUR', 'ING', (shop) => `Je hebt 12,50 EUR betaald bij ${shop} met pas 1234.`],
  IT: ['EUR', 'Intesa Sanpaolo', (shop) => `Hai pagato 12,50 € presso ${shop} con carta 1234.`],
  DE: ['EUR', 'N26', (shop) => `Du hast 12,50 € bei ${shop} mit deiner Karte 1234 bezahlt.`],
  BR: ['BRL', 'Nubank', (shop) => `Compra de R$ 12,50 aprovada em ${shop} com cartão final 1234.`],
  SE: ['SEK', 'SEB', (shop) => `Du har betalat 125,00 kr hos ${shop} med kort 1234.`],
  GB: ['GBP', 'Barclays', (shop) => `You paid £12.50 at ${shop} with your card ending 1234.`],
  US: ['USD', 'Chase', (shop) => `You made a $12.50 transaction with ${shop} on card ending 1234 on Oct 11, 2026.`],
  AE: ['AED', 'EmiratesNBD', (shop) => `Purchase of AED 50.00 with Debit Card ending 1234 at ${shop}, DUBAI. Avl Balance is AED 900.00.`],
};
const NAMES = {
  FR: ['Café de la Paix', 'Le Bar de la Marine', "Pharmacie de l'Europe", 'Au Bon Coin', 'Restaurant Le Petit Nice', 'Bistro Chez Marcel', 'Café à la Page', 'Crêperie sur le Port'],
  ES: ['Casa de la Abuela', 'Panadería de los Santos', 'Bar El Pozo de la Rosa', 'El Rincón de Pepe', 'Mesón Del Campo', 'Pollos a la Brasa'],
  MX: ['Tacos El Güero', 'Farmacia Del Ahorro', 'Café Punta Del Cielo'],
  NL: ['Bakkerij van der Berg', 'Slagerij Van Dijk', 'Restaurant In De Waag', 'Eetcafé aan de Haven'],
  IT: ['Osteria da la Nonna', 'Trattoria Il Gatto', 'Pizzeria Da Mario', 'Bar dello Sport'],
  DE: ['Bäckerei von der Heide', 'Gasthaus Zum Löwen', 'Hotel zum Goldenen Löwen', 'Apotheke am Bahnhof', 'Hotel an der Oper', 'Restaurant im Hof'],
  BR: ['Bar Do Zé', 'Padaria Da Vila', 'Restaurante A Figueira'],
  SE: ['Kafé på Hörnet', 'Bageri vid Torget'],
  GB: ['Lord of the Fries', 'Out of the Closet', 'Cafe On The Hill', 'Shop By The Sea', 'Food For Thought', 'Up In Smoke', 'Cafe on the Hill', 'House by the Sea'],
  US: ['Bed of the Roses', 'Toys For Tots', 'Farm To Table', 'Books On Main'],
  AE: ['NEW BALANCE', 'Lord of the Fries'],
};

test('a name keeps its small words', () => {
  const cut = [];
  for (const [country, names] of Object.entries(NAMES)) for (const name of names) {
    const [currency, sender, says] = BANKS[country]; const got = nameIn(country, currency, sender, says(name));
    if (got?.toLowerCase() !== name.toLowerCase()) cut.push(`${country} ${name}: ${got}`);
  }
  assert.deepEqual(cut, []);
});

test('the sentence that goes on behind a name is not the name', () => {
  const wrong = [];
  for (const [country, currency, sender, text, shop] of [
    ['GB', 'GBP', 'Barclays', 'You paid £12.50 at Blue Lantern in London with your card ending 1234.', 'Blue Lantern'],
    ['GB', 'GBP', 'Barclays', 'You paid £12.50 at Blue Lantern on Monday with your card ending 1234.', 'Blue Lantern'],
    ['GB', 'GBP', 'Barclays', 'You paid £12.50 at Blue Lantern in the Netherlands with your card ending 1234.', 'Blue Lantern'],
    ['GB', 'GBP', 'Barclays', 'You paid £12.50 to Blue Lantern on the Barclays card ending 1234.', 'Blue Lantern'],
    ['DE', 'EUR', 'N26', 'Du hast bei Laterne im Wert von 12,50 € mit deiner Karte 1234 bezahlt.', 'Laterne'],
    ['DE', 'EUR', 'N26', 'Du hast 12,50 € bei Laterne am 11.10.2026 mit deiner Karte 1234 bezahlt.', 'Laterne'],
    ['ES', 'EUR', 'BBVA', 'Has pagado 12,50 € en Farolillo el 11/10/2026 con tu tarjeta 1234.', 'Farolillo'],
    ['FR', 'EUR', 'BNP PARIBAS', 'Paiement de 12,50 € chez Lanterne le 11/10/2026 avec votre carte 1234.', 'Lanterne'],
  ]) { const got = nameIn(country, currency, sender, text); if (got !== shop) wrong.push(`${text}: ${got}`); }
  assert.deepEqual(wrong, []);
});

test('the text beneath a heading does not go on with the shop above it', () => {
  setActiveCountry('IN'); markets.setActiveMarket('ZZ'); markets.setLedgerCurrency('INR', 2);
  const session = createLaunchAlertSession({ overrides: {}, activeMarket: 'IN', pinnedCurrency: 'INR', bestEffort: { enabled: true, country: 'IN' } });
  const title = "Paid ₹180 to Lantern's";
  for (const below of ['From HDFC Bank A/c - 4417 at 01:24 PM, 11 Oct. UPI Ref No: 628413307752', 'On Axis Bank card ending 4417. UPI Ref No: 628413307752']) {
    const text = `${title} ${below}`;
    const row = session.parseUnproven(text, 'Paytm', session.inspect(text, 'Paytm'), NOON, null, { kind: 'app', title });
    assert.equal(row?.merchant, "Lantern's", below);
  }
});
