'use strict';

// iPhone capture runs in a Shortcuts automation, outside the app, and is gated
// by a lease the app mirrors from the store. The lease used to end exactly at
// the subscription period end, so every renewal switched capture off (and every
// message failed the automation) until Wafra was next opened.

const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const load = require('./load-typescript.cjs');

const root = path.resolve(__dirname, '../../..');
const billing = load(path.join(root, 'src/lib/billing.ts'), {
  'react-native': { Platform: { OS: 'ios' } },
  '@/lib/capture': {
    publishIosCaptureStatusRefresh() {},
    setIosStoreCaptureEntitlementLease: async () => true,
  },
  '@/lib/purchases': {
    ENTITLEMENT_ID: 'pro',
    PRO_SKUS: { weekly: 'pro_weekly', yearly: 'pro_yearly' },
    PRO_ENTITLEMENT_PRODUCT_IDS: ['pro_weekly', 'pro_yearly', 'pro_monthly'],
  },
});

const NOW = Date.parse('2026-10-06T08:00:00Z');
const PERIOD_END = '2026-10-10T08:00:00Z';
const active = { status: 'ACTIVE', entitlements: [{ id: 'pro' }] };
const info = (overrides) => ({
  subscriptions: [{
    productId: 'pro_yearly', isActive: true, isRevoked: false, willRenew: true,
    isInGracePeriod: false, isInBillingRetryPeriod: false, expirationDate: PERIOD_END,
    ...overrides,
  }],
});

// A yearly plan renews once a year. Seven days asked the subscriber to open
// Wafra in one particular week of the year or lose capture until they did.
test('a yearly plan set to renew keeps capture for thirty days past the period end', () => {
  const day = 24 * 60 * 60 * 1000;
  const snapshot = billing.entitlementSnapshot(active, info({}), NOW);
  assert.equal(snapshot.expirationDateMs, Date.parse(PERIOD_END) + billing.STORE_CAPTURE_YEARLY_RENEWAL_GRACE_MS);
  assert.equal(billing.STORE_CAPTURE_YEARLY_RENEWAL_GRACE_MS, 30 * day);
  // Someone who opens Wafra every three weeks never loses capture at the renewal.
  const periodEnd = Date.parse(PERIOD_END);
  const lastOpenBefore = periodEnd - 2 * day;
  const nextOpen = lastOpenBefore + 21 * day;
  const lease = billing.entitlementSnapshot(active, info({}), lastOpenBefore).expirationDateMs;
  assert.ok(lease > nextOpen, 'the lease written before the renewal outlasts the next opening');
});

test('the longer yearly grace never reaches a plan that will not renew or cannot be billed', () => {
  for (const overrides of [{ willRenew: false }, { isInBillingRetryPeriod: true }, { willRenew: undefined }]) {
    const snapshot = billing.entitlementSnapshot(active, info(overrides), NOW);
    assert.equal(snapshot.expirationDateMs, Date.parse(PERIOD_END), JSON.stringify(overrides));
  }
});

test('a cancelled plan stops capture exactly at the period end', () => {
  const snapshot = billing.entitlementSnapshot(active, info({ willRenew: false }), NOW);
  assert.equal(snapshot.expirationDateMs, Date.parse(PERIOD_END));
});

test('a plan in billing retry gets no grace', () => {
  const snapshot = billing.entitlementSnapshot(active, info({ isInBillingRetryPeriod: true }), NOW);
  assert.equal(snapshot.expirationDateMs, Date.parse(PERIOD_END));
});

test('an already expired or revoked transaction never earns grace', () => {
  const expired = billing.entitlementSnapshot(active, info({ expirationDate: '2026-10-01T00:00:00Z' }), NOW);
  assert.equal(expired.expirationDateMs, NOW + billing.STORE_CAPTURE_FALLBACK_LEASE_MS);
  const revoked = billing.entitlementSnapshot(active, info({ isRevoked: true }), NOW);
  assert.equal(revoked.expirationDateMs, NOW + billing.STORE_CAPTURE_FALLBACK_LEASE_MS);
});

test('a confirmed inactive answer still clears capture', () => {
  const snapshot = billing.entitlementSnapshot({ status: 'INACTIVE' }, info({}), NOW);
  assert.deepEqual({ ...snapshot }, { active: false, requestDateMs: NOW, expirationDateMs: null });
});

test('a holder of a retired plan keeps the exact deadline and seven days of renewal grace', () => {
  const snapshot = billing.entitlementSnapshot(active, info({ productId: 'pro_monthly' }), NOW);
  assert.equal(snapshot.expirationDateMs, Date.parse(PERIOD_END) + billing.STORE_CAPTURE_RENEWAL_GRACE_MS);
  assert.equal(billing.STORE_CAPTURE_RENEWAL_GRACE_MS, 7 * 24 * 60 * 60 * 1000);
});

test('a product outside Wafra Pro never sets the deadline', () => {
  const snapshot = billing.entitlementSnapshot(active, info({ productId: 'some_other_app' }), NOW);
  assert.equal(snapshot.expirationDateMs, NOW + billing.STORE_CAPTURE_FALLBACK_LEASE_MS);
});

// Two days cut a paying weekly subscriber off unless Wafra was opened within
// two days of every weekly renewal, and the refused messages were not kept.
test('a weekly plan set to renew keeps capture for one more period, so one opening a week is enough', () => {
  const week = 7 * 24 * 60 * 60 * 1000;
  const snapshot = billing.entitlementSnapshot(active, info({ productId: 'pro_weekly' }), NOW);
  assert.equal(snapshot.expirationDateMs, Date.parse(PERIOD_END) + billing.STORE_CAPTURE_WEEKLY_RENEWAL_GRACE_MS);
  assert.equal(billing.STORE_CAPTURE_WEEKLY_RENEWAL_GRACE_MS, week);

  // Opened once at any moment of a paid week, the lease reaches the end of the
  // week after it; opened once in that week, it reaches the end of the next.
  let periodEnd = Date.parse(PERIOD_END);
  for (const openedAt of [periodEnd - week + 60_000, periodEnd + 60_000, periodEnd + week - 60_000 + week]) {
    while (periodEnd <= openedAt) periodEnd += week; // the store renewed in the background
    const lease = billing.entitlementSnapshot(active,
      info({ productId: 'pro_weekly', expirationDate: new Date(periodEnd).toISOString() }), openedAt);
    assert.equal(lease.expirationDateMs, periodEnd + week);
    assert.ok(lease.expirationDateMs - openedAt > week, 'the lease always outlasts the next seven days');
  }
});

test('the longer weekly grace never reaches a plan that will not renew or cannot be billed', () => {
  for (const overrides of [{ willRenew: false }, { isInBillingRetryPeriod: true }, { willRenew: undefined }]) {
    const snapshot = billing.entitlementSnapshot(active, info({ productId: 'pro_weekly', ...overrides }), NOW);
    assert.equal(snapshot.expirationDateMs, Date.parse(PERIOD_END), JSON.stringify(overrides));
  }
});

test('a cancelled weekly plan stops capture exactly at the period end', () => {
  const snapshot = billing.entitlementSnapshot(active, info({ productId: 'pro_weekly', willRenew: false }), NOW);
  assert.equal(snapshot.expirationDateMs, Date.parse(PERIOD_END));
});
