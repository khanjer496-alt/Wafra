const fs = require('node:fs');
const path = require('node:path');

let pass = 0;
let fail = 0;
const ok = (name, condition, detail = '') => {
  if (condition) {
    pass += 1;
    console.log(`✓ ${name}`);
    return;
  }
  fail += 1;
  console.log(`✗ ${name}\n    ${detail}`);
};

(async () => {
  const root = path.resolve(__dirname, '../..');
  const pricing = JSON.parse(fs.readFileSync(path.join(root, 'docs/store-pricing.json'), 'utf8'));
  const metadata = JSON.parse(fs.readFileSync(path.join(root, 'docs/store-metadata.json'), 'utf8'));
  const local = JSON.parse(fs.readFileSync(path.join(root, 'docs/store-local-prices.json'), 'utf8'));
  const { validateLocalPrices, validateStorePricing } = await import('../lib/store-pricing.mjs');
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const approvedPricing = () => {
    const value = clone(pricing);
    value.approvalStatus = 'approved';
    for (const product of Object.values(value.products)) {
      product.approvedBasePrice = {
        currency: product.referencePrice.currency,
        amount: product.referencePrice.amount,
        publisherApproved: true,
      };
      product.readBackEvidence = Object.fromEntries(['JPY', 'USD', 'KWD'].map((currency) => [currency, {
        appleVerified: true,
        googleVerified: true,
        appleFormattedPrice: `${currency} Apple price`,
        googleFormattedPrice: `${currency} Google price`,
      }]));
    }
    return value;
  };
  const rejects = (mutate, pattern) => {
    const value = approvedPricing();
    mutate(value);
    return validateStorePricing(value, metadata).some((error) => pattern.test(error));
  };

  ok('canonical pricing is valid', validateStorePricing(pricing, metadata).length === 0);
  for (const [plan, period] of [['weekly', 'P1W'], ['yearly', 'P1Y']]) {
    const wrongPeriod = clone(pricing);
    wrongPeriod.products[plan].billingPeriod = 'P1M';
    ok(`${plan} pricing rejects a monthly billing cadence`,
      validateStorePricing(wrongPeriod, metadata).some(error => error.includes(`billing period must be ${period}`)));
  }
  const unapprovedDraft = clone(pricing);
  unapprovedDraft.approvalStatus = 'pending-commercial-approval';
  unapprovedDraft.products.weekly.approvedBasePrice.publisherApproved = false;
  ok('a pending draft cannot assert a base price without publisher approval',
    validateStorePricing(unapprovedDraft, metadata).some(error => error.includes('publisher-approved base price')));
  const publisherOnly = approvedPricing();
  publisherOnly.approvalStatus = 'publisher-approved-pending-store-readback';
  for (const product of Object.values(publisherOnly.products)) product.readBackEvidence = null;
  ok('publisher approval can precede Play and Apple readback', validateStorePricing(publisherOnly, metadata).length === 0);
  const wrongAmount = clone(publisherOnly);
  wrongAmount.products.yearly.approvedBasePrice.amount = '74.99';
  ok('an approved amount must match the configured reference price',
    validateStorePricing(wrongAmount, metadata).some(error => error.includes('publisher-approved base price')));
  publisherOnly.approvalStatus = 'approved';
  ok('publisher approval alone cannot claim verified storefront prices',
    validateStorePricing(publisherOnly, metadata).some(error => error.includes('read-back evidence')));
  ok('complete approved pricing is valid', validateStorePricing(approvedPricing(), metadata).length === 0);
  ok('approved pricing rejects an unapproved base price', rejects(
    (value) => { value.products.weekly.approvedBasePrice.publisherApproved = false; },
    /publisher-approved base price/,
  ));
  ok('approved pricing rejects a base currency that differs from the reference', rejects(
    (value) => { value.products.weekly.approvedBasePrice.currency = 'EUR'; },
    /publisher-approved base price/,
  ));
  ok('approved pricing rejects malformed base amounts', rejects(
    (value) => { value.products.weekly.approvedBasePrice.amount = '29.999'; },
    /publisher-approved base price/,
  ));
  ok('pricing rejects store introductory offers', rejects(
    (value) => { value.rules.introductoryOffer = true; },
    /introductory offers/,
  ));
  ok('pricing rejects Google base-plan drift', rejects(
    (value) => { value.products.weekly.googleBasePlanId = 'weekly-v2'; },
    /base plan/,
  ));
  ok('approved pricing requires store read-back evidence', rejects(
    (value) => { value.products.weekly.readBackEvidence.JPY.googleVerified = false; },
    /read-back evidence for JPY/,
  ));
  ok('pricing rejects product identifier drift', rejects(
    (value) => { value.products.yearly.productId = 'wafra_pro_annual'; },
    /wafra_pro_yearly/,
  ));

  const localRejects = (mutate, pattern) => {
    const value = clone(local);
    mutate(value);
    return validateLocalPrices(value, pricing).some((error) => pattern.test(error));
  };
  ok('every country has a valid local price in both stores', validateLocalPrices(local, pricing).length === 0,
    validateLocalPrices(local, pricing).join('; '));
  ok('India, the UAE and the United States do not share one price',
    new Set(['IN', 'AE', 'US'].map((country) => local.google[country].join(' '))).size === 3 &&
    new Set(['IND', 'ARE', 'USA'].map((country) => local.apple[country].join(' '))).size === 3);
  ok('local prices reject a yearly price typed one digit short', localRejects(
    (value) => { value.google.IN[2] = '99'; }, /google yearly price of IN/,
  ));
  ok('local prices keep the United States at the reference price', localRejects(
    (value) => { value.apple.USA[1] = '3.99'; }, /apple United States weekly/,
  ));
  ok('local prices reject a missing launch country', localRejects(
    (value) => { delete value.apple.SAU; }, /missing SAU/,
  ));

  console.log(`\nstore-pricing: ${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
