'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const { evaluate } = require('../merchant-logo-eval-harness.cjs');

const { verifiedMerchantIdentity, verifiedBranchIdentity, hasNoReliableLogo } = load(
  path.resolve(__dirname, '../../../src/lib/verified-logo-identities.ts'),
  { 'react-native': { Platform: { OS: 'ios' } }, '@/lib/public-links': {} },
);

test('Arabic and international statement labels identify reviewed artwork without a name search', async () => {
  const cases = [
    ['AE', 'طلبات', 'talabat.com'], ['SA', 'نون', 'noon.com'], ['SA', 'كريم فود', 'careem.com'],
    ['AE', 'كارفور', 'carrefour.com'], ['AE', 'لولو هايبرماركت', 'luluhypermarket.com'],
    ['AE', 'أمازون', 'amazon.com'], ['AE', 'امازون', 'amazon.com'], ['AE', 'ديليفرو', 'deliveroo.co.uk'],
    ['SA', 'أوبر', 'uber.com'], ['US', 'UberTrip', 'uber.com'], ['GB', 'DELIVEROO.CO.UK', 'deliveroo.co.uk'],
    ['US', 'KROGER #456', 'kroger.com'], ['GB', 'ASDA SUPERSTORE', 'asda.com'],
    ['DE', 'KAUFLAND', 'kaufland.de'], ['MX', 'TELCEL', 'telcel.com'],
    ['IN', 'SWIGGY BANGALORE', 'swiggy.com'], ['AU', 'BUNNINGS 123', 'bunnings.com.au'],
  ];
  const rows = cases.map(([country, title, domain]) => ({ country, title, accepted: [domain] }));
  const { results, used } = await evaluate(rows, { live: false });
  assert.deepEqual(results.filter(r => r.source !== 'verified' || r.domain !== r.row.accepted[0]).map(r => r.title), []);
  assert.equal(used.brandfetch.size, 0);
  assert.equal(used.appStore.size, 0);
});

test('Arabic aliases are exact and do not turn other businesses or personal names into brands', () => {
  for (const label of ['كريم', 'تمارا', 'لولو', 'كريم عبدالله', 'مطعم نون', 'كارفور للمقاولات', 'نون للخياطة']) {
    assert.equal(verifiedMerchantIdentity(label, 'AE'), null, label);
  }
  for (const label of ['طلبات', 'كارفور', 'نون']) {
    assert.equal(verifiedBranchIdentity(label, 'AE'), null, label);
  }
  assert.equal(verifiedBranchIdentity('CARREFOUR', 'AE')?.domain, 'carrefour.com');
});

test('ambiguous store names are bounded by the customer country and PRESTO cannot select an unrelated company', () => {
  for (const [title, country, domain] of [
    ['Woolworths', 'AU', 'woolworths.com.au'], ['Action', 'NL', 'action.com'], ['Target', 'US', 'target.com'],
  ]) {
    assert.equal(verifiedMerchantIdentity(title, country)?.domain, domain);
    assert.equal(verifiedMerchantIdentity(title, 'AE'), null);
    assert.equal(verifiedMerchantIdentity(title, null), null);
  }
  assert.equal(hasNoReliableLogo('PRESTO'), true);
});

test('a bank name hidden inside an unrelated word never identifies the issuer', async () => {
  const rows = ['Olive Bank', 'Olive Garden Visa Card', 'Business account for delivery', 'Carrefour للمقاولات']
    .map(title => ({ country: 'AE', title, accepted: null }));
  const { results } = await evaluate(rows, { live: false });
  // Not resolved on the phone as the issuer. Like any unknown name they may be
  // searched (logos for every merchant); with no recorded answer they keep the letter.
  assert.deepEqual(results.filter(r => r.domain).map(r => r.title), []);
});
