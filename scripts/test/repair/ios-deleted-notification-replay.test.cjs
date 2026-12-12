'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { reducer, build } = require('../../perf/load-store.cjs').loadStore();
const { createIosNotificationReplayGuard } = build('ios-notification-replay');
const { emptyAlertReviewTray, normalizeAlertReviewTray, recordRemovedNotificationObservations,
  REVIEW_TOMBSTONE_CAP } = build('alert-review-tray');

const debit = 'a1111111-1111-4111-8111-111111111111';
const receipt = 'b2222222-2222-4222-8222-222222222222';
const other = 'c3333333-3333-4333-8333-333333333333';
const key = id => 'local_review_source_' + id.replace(/-/g, '').toLowerCase();
const card = { id: 'card', kind: 'card', cardType: 'credit', name: 'Card', openingFils: 0, color: '#abcdef' };
const payment = { id: 'tx', type: 'income', amountFils: 9000, date: '2026-09-01', title: 'Card payment',
  source: 'sms', accountId: card.id, category: 'other', isTransfer: true, cardPaymentSide: 'receipt',
  notificationObservationId: receipt.toUpperCase(),
  cardPaymentNotifications: { debit, receipt, amountFils: 9000, debitRef: 'a'.repeat(64) } };
const start = (row = payment) => reducer({ hydrated: false, transactions: [], accounts: [] },
  { type: 'hydrate', state: { onboarded: true, marketId: 'AE', accounts: [card], transactions: [row],
    ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 } } });
const replay = (rows, tray, now) => createIosNotificationReplayGuard(rows,
  tray.tombstones.filter(item => item.expiresAt > now).map(item => item.sourceKey));
const review = { kind: 'review', market: null, item: { channel: 'push' }, repayment: { id: debit } };
const parsed = { kind: 'parsed', market: 'AE', row: { channel: 'push', kind: 'cardPayment' } };

test('delete, account deletion and batch undo preserve both ACKs through hydration after a user edit', () => {
  for (const action of [{ type: 'deleteTransaction', id: payment.id }, { type: 'deleteAccount', id: card.id },
    { type: 'undoBatch', ids: [payment.id] }]) {
    const edited = reducer(start(), { type: 'editTransaction', id: payment.id, patch: { amountFils: 12000 } });
    const after = reducer(edited, action);
    assert.equal(after.transactions.length, 0);
    assert.equal(edited.reviewTray.tombstones.length, 0);
    const now = Date.now();
    const tray = normalizeAlertReviewTray(JSON.parse(JSON.stringify(after.reviewTray)), now);
    assert.deepEqual(tray.tombstones.map(item => item.sourceKey).sort(), [key(debit), key(receipt)]);
    for (const mark of tray.tombstones) {
      assert.deepEqual(Object.keys(mark).sort(), ['expiresAt', 'outcome', 'resolvedAt', 'sourceKey']);
      assert.equal(mark.outcome, 'dismissed');
    }
    const guard = replay(after.transactions, tray, now);
    for (const id of [debit.toUpperCase(), receipt]) {
      for (const outcome of [review, parsed, { kind: 'declined', market: 'AE', row: { channel: 'push' } }]) {
        assert.equal(guard(outcome, id).kind, 'ignored');
      }
    }
    assert.equal(guard(parsed, other), parsed);
    const sms = { ...parsed, row: { ...parsed.row, channel: 'inbox' } };
    assert.equal(guard(sms, debit), sms);
    assert.equal(replay([], tray, tray.tombstones[0].expiresAt)(review, debit), review);
  }
});

test('undoing an ordinary auto-added notification survives native retry without matching by amount', () => {
  const row = { id: 'coffee', source: 'sms', type: 'expense', title: 'Cafe', amountFils: 9000,
    accountId: card.id, category: 'dining', date: '2026-09-01', notificationObservationId: other,
    bestEffort: { v: 1, format: 'universal:purchase:debit', market: 'AE' } };
  const after = reducer(start(row), { type: 'resolveBestEffort', id: row.id, outcome: 'undo' });
  assert.equal(after.transactions.length, 0);
  const guard = replay([], after.reviewTray, Date.now());
  const outcome = { kind: 'parsed', market: null, row: { kind: 'transaction', channel: 'push', merchant: row.title,
    amountFils: row.amountFils, type: row.type, date: row.date } };
  assert.equal(guard(outcome, other).kind, 'ignored');
  assert.equal(guard(outcome, debit), outcome);
});

test('tombstones ignore malformed IDs, keep unrelated reviews and remain bounded on large deletions', () => {
  const now = Date.now();
  const tray = emptyAlertReviewTray();
  tray.pending = [receipt, other].map(id => ({ channel: 'push', sourceKey: key(id) }));
  assert.equal(recordRemovedNotificationObservations(tray, [{ notificationObservationId: 'not-a-uuid' }], now), tray);
  assert.equal(recordRemovedNotificationObservations(tray, [payment], NaN), tray);
  const once = recordRemovedNotificationObservations(tray, [payment, payment], now);
  assert.deepEqual(once.pending, [tray.pending[1]]);
  assert.deepEqual(recordRemovedNotificationObservations(once, [payment], now), once);
  const rows = Array.from({ length: REVIEW_TOMBSTONE_CAP + 10 }, (_, index) =>
    ({ notificationObservationId: 'a1111111-1111-4111-8111-' + String(index).padStart(12, '0') }));
  const full = recordRemovedNotificationObservations(once, rows, now);
  assert.equal(full.tombstones.length, REVIEW_TOMBSTONE_CAP);
  assert.equal(full.tombstones.at(-1).sourceKey, key(rows[0].notificationObservationId));
  assert.equal(full.tombstones[0].sourceKey, key(rows[REVIEW_TOMBSTONE_CAP - 1].notificationObservationId));
});
