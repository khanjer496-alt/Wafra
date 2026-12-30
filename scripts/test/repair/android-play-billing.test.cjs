'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const load = require('./load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');
const products = load(path.join(root, 'src/lib/purchases.ts'), {
  'react-native': { Platform: { OS: 'android' } },
  '@/lib/complimentary-access': { complimentaryAccessUntil: () => 0 },
});
const unknown = { status: 'unknown', activeProductIds: [], pendingProductIds: [], responseCode: null };

test('the Play recovery bridge exposes no prices without a matching checkout API, and rejects invalid quotes', async () => {
  const row = { productId: 'wafra_pro_weekly:weekly:sw-none', priceString: 'AED 18.99', priceMicros: '18990000', currencyCode: 'AED' };
  let reply = [row];
  const bridge = { queryProPrices: async () => reply };
  const api = load(path.join(root, 'src/lib/android-play-billing.ts'), {
    'expo-modules-core': { requireOptionalNativeModule: () => bridge }, '@/lib/purchases': products,
  });
  assert.equal(api.isAndroidPlayCatalogAvailable(), false);
  assert.equal(await api.queryAndroidPlayQuotes(), null);
  bridge.purchaseQuotedPro = async () => 'unknown';
  assert.equal(api.isAndroidPlayCatalogAvailable(), true);
  const [quote] = await api.queryAndroidPlayQuotes();
  assert.equal(quote.offer.priceString, 'AED 18.99');
  assert.equal(await quote.purchase(), 'failed');
  for (reply of [null, [row, row], [null], [{ ...row, productId: 'wafra_pro_weekly:weekly:sw-auto' }],
    [{ ...row, priceString: ' ' }], [{ ...row, priceMicros: '0' }], [{ ...row, currencyCode: 'invalid' }]]) {
    assert.equal(await api.queryAndroidPlayQuotes(), null);
  }
});

function reader(native, throwOnLookup = false) {
  const query = load(path.join(root, 'src/lib/android-play-billing.ts'), {
    'expo-modules-core': { requireOptionalNativeModule(name) {
      assert.equal(name, 'WafraPlayBilling');
      if (throwOnLookup) throw new Error('bridge unavailable');
      return native;
    } },
    '@/lib/purchases': products,
  }).queryAndroidPlaySubscriptions;
  // The source loader runs in its own VM; compare the returned JSON contract
  // without depending on that realm's Object/Array prototypes.
  return async () => JSON.parse(JSON.stringify(await query()));
}

test('missing native module and failed native calls preserve unknown rather than inventing an empty store', async () => {
  assert.deepEqual(await reader(null)(), unknown);
  assert.deepEqual(await reader(null, true)(), unknown);
  assert.deepEqual(await reader({ querySubscriptions: async () => { throw new Error('timeout'); } })(), unknown);
});

test('only successful coherent known-product answers can grant or revoke access', async () => {
  const malformed = [null, {}, { status: 'inactive', activeProductIds: [], pendingProductIds: [], responseCode: 2 },
    { status: 'inactive', activeProductIds: ['wafra_pro_yearly'], pendingProductIds: [], responseCode: 0 },
    { status: 'active', activeProductIds: [], pendingProductIds: [], responseCode: 0 },
    { status: 'active', activeProductIds: ['unrelated_product'], pendingProductIds: [], responseCode: 0 },
    { status: 'active', activeProductIds: ['wafra_pro_yearly'], pendingProductIds: [], responseCode: '0' },
    { status: 'unknown', activeProductIds: [], pendingProductIds: [], responseCode: 0 }];
  for (const reply of malformed) {
    assert.deepEqual(await reader({ querySubscriptions: async () => reply })(), unknown);
  }
});

test('known retired monthly ownership remains valid and no transaction secrets cross the wrapper boundary', async () => {
  const reply = { status: 'active', activeProductIds: ['wafra_pro_monthly'], pendingProductIds: [], responseCode: 0,
    purchaseToken: 'sensitive-fixture-must-not-escape', orderId: 'fixture-order' };
  assert.deepEqual(await reader({ querySubscriptions: async () => reply })(), {
    status: 'active', activeProductIds: ['wafra_pro_monthly'], pendingProductIds: [], responseCode: 0,
  });
});

test('pending checkout remains distinguishable from owned access on a successful query', async () => {
  assert.deepEqual(await reader({ querySubscriptions: async () => ({
    status: 'inactive', activeProductIds: [], pendingProductIds: ['wafra_pro_yearly'], responseCode: 0,
  }) })(), { status: 'inactive', activeProductIds: [], pendingProductIds: ['wafra_pro_yearly'], responseCode: 0 });
});


test('ack recovery retries billing errors with bounded backoff and fresh native queries', async () => {
  const waits = []; let calls = 0;
  const billing = load(path.join(root, 'src/lib/android-play-billing.ts'), {
    'expo-modules-core': { requireOptionalNativeModule: () => ({
      querySubscriptions: async () => unknown,
      acknowledgeSubscriptions: async () => {
        calls++;
        if (calls === 1) throw Error('synthetic billing unavailable');
        return calls === 2 ? unknown : { status: 'active', activeProductIds: ['wafra_pro_weekly'], pendingProductIds: [], responseCode: 0 };
      },
    }) }, '@/lib/purchases': products,
  }, { setTimeout: (callback, delay) => { waits.push(delay); callback(); } });
  await billing.recoverAndroidPlayAcknowledgements(() => true);
  assert.equal(calls, 3); assert.deepEqual(waits, [1000, 2000]);
});

test('ack recovery is bounded, single flight, optional on old binaries and stops after local revocation', async () => {
  let calls = 0; let allowed = true; const waits = [];
  const billing = load(path.join(root, 'src/lib/android-play-billing.ts'), {
    'expo-modules-core': { requireOptionalNativeModule: () => ({
      querySubscriptions: async () => unknown,
      acknowledgeSubscriptions: async () => { calls++; return unknown; },
    }) }, '@/lib/purchases': products,
  }, { setTimeout: (callback, delay) => { waits.push(delay); allowed = false; callback(); } });
  await Promise.all([billing.recoverAndroidPlayAcknowledgements(() => allowed), billing.recoverAndroidPlayAcknowledgements(() => allowed)]);
  assert.equal(calls, 1); assert.deepEqual(waits, [1000]);
  const old = load(path.join(root, 'src/lib/android-play-billing.ts'), {
    'expo-modules-core': { requireOptionalNativeModule: () => ({ querySubscriptions: async () => unknown }) }, '@/lib/purchases': products,
  });
  await old.recoverAndroidPlayAcknowledgements(() => true);
});

test('persistent ACK errors stop after three attempts; successful no-op never retries', async () => {
  for (const success of [false, true]) {
    let calls = 0; const waits = [];
    const billing = load(path.join(root, 'src/lib/android-play-billing.ts'), {
      'expo-modules-core': { requireOptionalNativeModule: () => ({
        querySubscriptions: async () => unknown,
        acknowledgeSubscriptions: async () => { calls++; return success ? { status: 'inactive', activeProductIds: [], pendingProductIds: [], responseCode: 0 } : unknown; },
      }) }, '@/lib/purchases': products,
    }, { setTimeout: (callback, delay) => { waits.push(delay); callback(); } });
    await billing.recoverAndroidPlayAcknowledgements(() => true);
    assert.equal(calls, success ? 1 : 3); assert.deepEqual(waits, success ? [] : [1000, 2000]);
  }
});


test('query carries only a safe acknowledgement-needed boolean when native provides it', async () => {
  const result = await reader({ querySubscriptions: async () => ({
    status: 'active', activeProductIds: ['wafra_pro_weekly'], pendingProductIds: [], responseCode: 0,
    needsAcknowledgement: false,
  }) })();
  assert.equal(result.needsAcknowledgement, false);
});

test('a new billing session starts its own recovery instead of inheriting a stale backoff', async () => {
  let allowedA = true; let releaseDelay; let calls = 0;
  const billing = load(path.join(root, 'src/lib/android-play-billing.ts'), {
    'expo-modules-core': { requireOptionalNativeModule: () => ({
      querySubscriptions: async () => unknown,
      acknowledgeSubscriptions: async () => { calls++; return calls === 1 ? unknown : { status: 'inactive', activeProductIds: [], pendingProductIds: [], responseCode: 0 }; },
    }) }, '@/lib/purchases': products,
  }, { setTimeout: callback => { releaseDelay = callback; } });
  const a = billing.recoverAndroidPlayAcknowledgements(() => allowedA, {});
  await Promise.resolve(); await Promise.resolve();
  allowedA = false;
  await billing.recoverAndroidPlayAcknowledgements(() => true, {});
  assert.equal(calls, 2); releaseDelay(); await a;
});

const answers = load(path.join(root, 'src/lib/android-play-billing.ts'), {
  'expo-modules-core': { requireOptionalNativeModule: () => null }, '@/lib/purchases': products,
});
const NOW = Date.UTC(2026, 11, 22, 9);
const answer = (status, ...activeProductIds) => ({ status, activeProductIds, pendingProductIds: [], responseCode: 0 });

test('only an active answer says which plan Play confirmed', () => {
  const confirmation = (...args) => JSON.parse(JSON.stringify(answers.androidPlayConfirmation(...args) ?? null));
  assert.deepEqual(confirmation(answer('active', 'wafra_pro_monthly'), NOW), { productId: 'wafra_pro_monthly', confirmedAt: NOW });
  assert.equal(confirmation(answer('inactive'), NOW), null);
  assert.equal(confirmation(unknown, NOW), null);
  // A plan that is only pending was not paid for yet.
  assert.equal(confirmation({ ...answer('inactive'), pendingProductIds: ['wafra_pro_yearly'] }, NOW), null);
  // Weekly and the retired monthly plan have the same grace: always the same pick.
  assert.equal(confirmation(answer('active', 'wafra_pro_weekly', 'wafra_pro_monthly'), NOW).productId,
    confirmation(answer('active', 'wafra_pro_monthly', 'wafra_pro_weekly'), NOW).productId);
});

test('Play\'s answer is recorded again only when it says something new', () => {
  const next = { productId: 'wafra_pro_yearly', confirmedAt: NOW };
  const due = saved => answers.playConfirmationDue(saved, next);
  const saved = proConfirmedAt => ({ proProductId: 'wafra_pro_yearly', proConfirmedAt });
  assert.equal(due(saved(NOW)), false);
  assert.equal(due(saved(NOW - 59 * 60_000)), false);
  assert.equal(due(saved(NOW - 60 * 60_000)), true);
  assert.equal(due({ proProductId: 'wafra_pro_weekly', proConfirmedAt: NOW }), true);
  for (const broken of [undefined, NaN, Infinity, NOW + 1]) assert.equal(due(saved(broken)), true, String(broken));
  assert.equal(due({}), true);
});
