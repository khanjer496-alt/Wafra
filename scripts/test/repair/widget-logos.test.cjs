'use strict';
// The logo addresses the widget snapshot carries: the ones the app itself draws
// for the same bill or card, built from the reviewed lists on the phone and
// never from a name search. The real resolvers run; only the network is a stub,
// and any use of it fails the test.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createLoader } = require('../../universal-test/load-ts.cjs');
const root = path.resolve(__dirname, '../../..');
const load = createLoader();
// The app's own config: the Referer comes from its public site.
load('expo-constants').default.expoConfig = { extra: JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo.extra };
const { widgetSnapshotForLedger } = load('@/lib/widget-ledger');
const { widgetBillLogo } = load('@/lib/widget-logo');
const { resolveRemoteMerchantLogo } = load('@/lib/merchant-logo-resolver');
const { resolveBankLogo } = load('@/lib/bank-logo-resolver');
const { setLogoLookupsAllowed } = load('@/lib/logo-cache-lifecycle');
const { brandfetchRequestHeaders, logoImageSource, verifiedMerchantIdentities } = load('@/lib/verified-logo-identities');
const { setActiveCountry } = load('@/lib/country');
const { MARKETS } = load('@/lib/markets');

const requests = [];
globalThis.fetch = async url => { requests.push(String(url)); throw new Error('the widget snapshot must not use the network'); };

const NOW = new Date(2026, 8, 27, 12);
const moneySpec = { schemaVersion: 2, currency: 'AED', exponent: 2 };
const bill = (id, title, dueDay) => ({ id, title, category: 'other', amountFils: 1000, dueDay, paidMonths: ['2026-09'] });
const cardDue = (id, accountId, dueDate) => ({ id, accountId, totalDueFils: 50000, minDueFils: 5000, dueDate, paidFils: 0 });
const card = (id, name, bankName) => ({ id, name, kind: 'card', cardType: 'credit', openingFils: 0, ...(bankName ? { bankName } : {}) });
function state(patch = {}) {
  return { hydrated: true, onboarded: true, privateMode: false, appLock: false, language: 'en', marketId: 'AE', ledgerMoney: moneySpec,
    accounts: [{ id: 'bank', kind: 'bank', name: 'Current account', openingFils: 0 }], transactions: [], budgets: [], bills: [], cardDues: [],
    notSubscriptions: [], cancelledSubscriptions: {}, merchantOverrides: {}, transferInternalIds: [], historyImport: null, ...patch };
}
const snapshot = patch => widgetSnapshotForLedger({ state: state(patch), now: NOW, moneySpec, language: 'en' }, []);
/** What the app's own tile would ask for: the resolver's address through the tile's image source. */
const asDrawn = logo => ({ url: logoImageSource(logo.logoUrl, 28).uri, ...(logo.fallbackLogoUrl ? { fallbackUrl: logoImageSource(logo.fallbackLogoUrl, 28).uri } : {}) });
const written = row => ({ url: row.logoUrl, ...(row.logoFallbackUrl ? { fallbackUrl: row.logoFallbackUrl } : {}) });

test.beforeEach(() => { requests.length = 0; setActiveCountry('AE'); });
test.after(() => { setLogoLookupsAllowed(false); setActiveCountry(null); });

test('a shop in the reviewed catalogue gets the address the app draws, at the size its tile asks for', async () => {
  const s = snapshot({ bills: [bill('a', 'Netflix', 1), bill('b', 'noon', 2), bill('c', 'LuLu Hypermarket', 3)] });
  assert.deepEqual(s.bills.map(row => row.title), ['Netflix', 'noon', 'LuLu Hypermarket']);
  setLogoLookupsAllowed(true);
  for (const row of s.bills) {
    assert.deepEqual(written(row), asDrawn(await resolveRemoteMerchantLogo(row.title)), `${row.title}: the same choice as its row in Bills`);
  }
  assert.match(s.bills[0].logoUrl, /^https:\/\/cdn\.brandfetch\.io\/domain\/netflix\.com\/w\/192\/h\/192\/fallback\/404\?c=/, 'sharp at 3x, and a miss answers 404');
  assert.match(s.bills[0].logoFallbackUrl, /^https:\/\/t3\.gstatic\.com\/faviconV2\?/);
  assert.match(s.bills[1].logoUrl, /^https:\/\/t3\.gstatic\.com\/faviconV2\?/, 'a brand reviewed to use its site icon keeps it');
  assert.match(s.bills[2].logoUrl, /^https:\/\/is1-ssl\.mzstatic\.com\//, 'a brand reviewed to use its App Store icon keeps it');
  assert.ok(!('logoFallbackUrl' in s.bills[2]));
  assert.deepEqual(requests, []);
});

test('a shop only a name search could find keeps its letter: nothing is searched and no field is written', async () => {
  setLogoLookupsAllowed(true);
  const s = snapshot({ bills: [bill('a', 'Zorvilo Kitchen', 1), bill('b', 'Cafe near Netflix', 2), bill('c', 'Rent', 3)] });
  assert.equal(s.bills.length, 3);
  for (const row of s.bills) assert.deepEqual(Object.keys(row).sort(), ['amountMinor', 'dueISO', 'estimated', 'title'], row.title);
  assert.ok(!('logoReferer' in s));
  assert.deepEqual(requests, [], 'Brandfetch forbids storing what its search answers, so it is never asked');
});

test("a card's payment gets its bank's logo, whatever the card is called; an unknown bank or no bank keeps the letter", async () => {
  const s = snapshot({
    accounts: [card('one', 'Everyday card', 'Emirates NBD'), card('two', 'Netflix', 'Bank of Zorvilo'), card('three', 'Netflix')],
    cardDues: [cardDue('d1', 'one', '2026-10-01'), cardDue('d2', 'two', '2026-10-02'), cardDue('d3', 'three', '2026-10-03')],
  });
  assert.deepEqual(s.bills.map(row => row.title), ['Everyday card', 'Netflix', 'Netflix']);
  setLogoLookupsAllowed(true);
  assert.deepEqual(written(s.bills[0]), asDrawn(await resolveBankLogo('Emirates NBD')));
  assert.match(s.bills[0].logoUrl, /\/domain\/emiratesnbd\.com\//);
  assert.ok(!('logoUrl' in s.bills[1]), 'a bank known only through search is not written');
  assert.ok(!('logoUrl' in s.bills[2]), "a card is never drawn as the shop its name happens to match");
  assert.deepEqual(requests, []);
});

test('a bank label with the owner in it shows the bank alone, as in Accounts', async () => {
  setLogoLookupsAllowed(true);
  for (const label of ['Emirates NBD', 'Emirates NBD Sara', 'Al Rajhi Bank - Nayef']) {
    assert.deepEqual({ ...widgetBillLogo({ title: 'Card', bankName: label }) }, asDrawn(await resolveBankLogo(label)), label);
  }
  for (const label of ['', '   ', 'Joint account with wife', 'My Bank 123', 'FAB 12345678']) {
    assert.equal(widgetBillLogo({ title: 'Card', bankName: label }), null, label);
  }
  assert.deepEqual(requests, []);
});

test('local-only mode writes nothing at all, so no address either', () => {
  const patch = { bills: [bill('a', 'Netflix', 1)] };
  assert.equal(snapshot({ ...patch, privateMode: true }), null);
  assert.ok(snapshot(patch).bills[0].logoUrl);
});

test('with amounts hidden, a card shows its bank only when its own name already says it', () => {
  const patch = {
    appLock: true, accounts: [card('one', 'Everyday card', 'Emirates NBD'), card('two', 'FAB Credit Card •4821', 'FAB')],
    cardDues: [cardDue('d1', 'one', '2026-10-01'), cardDue('d2', 'two', '2026-10-02')], bills: [bill('a', 'Netflix', 3)],
  };
  const hidden = snapshot(patch);
  assert.equal(hidden.hidden, true);
  assert.deepEqual(hidden.bills.map(row => [row.title, row.logoUrl?.match(/\/domain\/([^/]+)/)?.[1] ?? null, row.amountMinor]), [
    ['Everyday card', null, null], ['FAB Credit Card •4821', 'bankfab.com', null], ['Netflix', 'netflix.com', null],
  ]);
  const shown = snapshot({ ...patch, hideWidgetAmountsWhenLocked: false });
  assert.deepEqual(shown.bills.map(row => row.logoUrl?.match(/\/domain\/([^/]+)/)?.[1] ?? null), ['emiratesnbd.com', 'bankfab.com', 'netflix.com']);
});

test('the Referer is the one the app sends its logo host, from the same place', () => {
  const s = snapshot({ bills: [bill('a', 'Netflix', 1)] });
  assert.equal(s.logoReferer, brandfetchRequestHeaders().Referer);
  assert.match(s.logoReferer, /^https:\/\/[^/]+\/$/);
});

test('a brand reviewed for some countries only follows the same rule as the app', () => {
  setActiveCountry('BR');
  assert.match(widgetBillLogo({ title: 'Vivo' }).url, /\/domain\/vivo\.com\.br\//);
  for (const country of ['AE', 'ZZ', null]) {
    setActiveCountry(country);
    assert.equal(widgetBillLogo({ title: 'Vivo' }), null, String(country));
  }
});

test('nothing about the payment enters an address, and every one is short enough for the widgets', () => {
  const s = snapshot({ bills: [bill('a', 'Netflix', 1)],
    accounts: [card('one', 'FAB Credit Card •4821', 'FAB')], cardDues: [cardDue('d1', 'one', '2026-10-02')] });
  for (const row of s.bills) {
    for (const url of [row.logoUrl, row.logoFallbackUrl]) assert.doesNotMatch(url, /4821|50000|2026|Credit/, url);
  }
  const everyIdentity = [
    ...verifiedMerchantIdentities().map(({ aliases, countries }) => { setActiveCountry(countries?.[0] ?? 'AE'); return [aliases[0], widgetBillLogo({ title: aliases[0] })]; }),
    ...MARKETS.flatMap(market => market.banks).filter(bank => bank.domain).map(bank => [bank.name, widgetBillLogo({ title: 'Card', bankName: bank.name })]),
  ];
  assert.ok(everyIdentity.length > 400, 'the whole catalogue and every bank with a domain');
  assert.ok(everyIdentity.filter(([, logo]) => logo).length > everyIdentity.length * 0.95, 'nearly every one has an address');
  for (const [name, logo] of everyIdentity) for (const url of [logo?.url, logo?.fallbackUrl]) {
    if (url) assert.ok(url.startsWith('https://') && url.length <= 512, `${name}: ${url}`);
  }
  assert.deepEqual(requests, []);
});
