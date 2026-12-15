'use strict';
// The notification has already reached the ledger. Exercise the next
// Message import with source-free rows, then apply the shipping heal patches.
const assert = require('node:assert/strict');
const test = require('node:test');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const { buildImportPlan } = load('@/lib/import-plan');
const { applyHealUpdates } = load('@/lib/heal');
const { reconcileCaptureDuplicates } = load('@/lib/dedupe');
const { bankIdentityForName } = load('@/lib/markets');
const { cardActivityRows, cardPaymentRows } = load('@/lib/cards');

const ts = Date.parse('2026-10-31T23:59:30Z');
const card = { id: 'card', name: 'Credit', bankName: 'FAB', kind: 'card', cardType: 'credit', last4: '4321' };
const funding = { id: 'bank', name: 'Current', bankName: 'Wio', kind: 'bank', last4: '1234' };
const receipts = { debit: '12345678-1234-1234-1234-123456789abc', receipt: '87654321-4321-4321-4321-abcdef123456', amountFils: 100000 };
const settlement = {
  id: 'posted', accountId: card.id, amountFils: 100000, category: 'other', title: 'Card payment',
  date: '2026-10-31', ts, type: 'income', source: 'sms', isTransfer: true, viaPush: true,
  notificationObservationId: receipts.debit, cardPaymentNotifications: receipts, cardPaymentSide: 'debit',
  captureInstrument: { kind: 'credit', bankIdentity: bankIdentityForName(card.bankName), last4: card.last4 },
  cashOutAccountId: funding.id, cashOutDate: '2026-10-31',
};
const message = (side, key, delay, overrides = {}) => ({
  kind: 'cardPayment', type: 'expense', transferHint: true, categoryGuess: 'other', categoryDeliberate: true,
  card: { kind: 'credit', last4: card.last4 }, currency: 'AED', amountFils: 100000, merchant: 'Card •4321 payment',
  date: new Date(ts + delay).toISOString().slice(0, 10), smsTs: ts + delay, channel: 'inbox',
  bankHint: side === 'debit' ? funding.bankName : card.bankName, cardPaymentSide: side,
  sourceEventId: key.repeat(64), ...overrides,
});
function plan(messages, prior = settlement, accounts = [card, funding]) {
  const now = ts + 86400000;
  const transactions = prior ? [prior] : [];
  const { batch } = buildImportPlan(messages, {
    hydrated: true, accounts, transactions, knownBanks: [], merchantOverrides: {}, accountHints: {},
    bills: [], billAliases: {}, goals: [], budgets: [], cardDues: [],
    ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 },
  }, now, new Date(now));
  const rows = reconcileCaptureDuplicates([
    ...batch.transactions.map((row, i) => ({ ...row, id: 'new-' + i })),
    ...applyHealUpdates(transactions, batch.updates ?? []),
  ]);
  return { batch, rows };
}

for (const side of ['receipt', 'debit']) {
  test(`a subsequent ${side} Message promotes the payment without changing issuer or funding day`, () => {
    const sms = message(side, 'a', side === 'debit' ? 120000 : 1800000);
    const { batch, rows } = plan([sms]);
    assert.equal(batch.newAccounts.length, 0);
    assert.equal(batch.transactions.length, 0);
    assert.equal(rows.length, 1);
    const [posted] = rows;
    assert.equal(posted.smsKey, 'h' + sms.sourceEventId);
    assert.equal(posted.ts, sms.smsTs);
    assert.equal(posted.viaPush, undefined);
    for (const key of ['id', 'accountId', 'type', 'isTransfer', 'cashOutAccountId', 'cashOutDate',
      'captureInstrument', 'notificationObservationId', 'cardPaymentNotifications']) {
      assert.deepEqual(posted[key], settlement[key], key);
    }
    const replay = plan([sms], posted);
    assert.equal(replay.batch.transactions.length, 0);
    assert.equal(replay.batch.newAccounts.length, 0);
    assert.deepEqual(replay.rows, [posted]);
  });
}

test('edited amount and title stay pinned when the original payment arrives as a Message', () => {
  const edited = { ...settlement, userEdited: true, titleEdited: true, title: 'My card', amountFils: 97500 };
  const sms = message('receipt', 'b', 1500);
  const { batch, rows } = plan([sms], edited);
  assert.equal(batch.transactions.length, 0);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].amountFils, edited.amountFils);
  assert.equal(rows[0].title, edited.title);
  assert.equal(rows[0].smsKey, 'h' + sms.sourceEventId);
  assert.deepEqual(rows[0].cardPaymentNotifications, receipts);
  assert.deepEqual(plan([sms], rows[0]).rows, rows);
  assert.equal(rows[0].cardPaymentSide, 'receipt', 'the side follows the retained Message');
  const corrected = message('receipt', 'c', 2000, { amountFils: edited.amountFils });
  const corroborated = plan([corrected], edited).rows;
  assert.equal(corroborated.length, 1);
  assert.equal(corroborated[0].title, edited.title);
  assert.deepEqual(corroborated[0].cardPaymentNotifications, receipts);
  for (const amountFils of [edited.amountFils, settlement.amountFils]) {
    const distinct = message('receipt', 'c', 2000, { amountFils });
    assert.equal(plan([distinct], rows[0]).rows.length, 2, 'a second receipt GUID survives');
    assert.equal(plan([sms, distinct], edited).rows.length, 2, 'same-page repeat survives too');
  }
});

test('one push absorbs one SMS pair while a distinct same-side GUID survives in both import orders', () => {
  const debit = message('debit', 'a', 60000);
  const receipt = message('receipt', 'b', 90000);
  for (const [first, other] of [[debit, receipt], [receipt, debit]]) {
    const repeat = message(first.cardPaymentSide, 'c', 95000);
    const { batch, rows } = plan([first, other, repeat]);
    assert.equal(batch.newAccounts.length, 0);
    assert.equal(batch.transactions.length, 1);
    assert.equal(rows.length, 2);
    assert.equal(rows.find(row => row.id === 'posted').smsKey, 'h' + first.sourceEventId);
    assert.equal(rows.find(row => row.id !== 'posted').smsKey, 'h' + repeat.sourceEventId);
  }
});

test('a live Message without a GUID can later acquire its exact History key', () => {
  const sms = message('receipt', 'b', 60000);
  const live = { ...sms, sourceEventId: undefined, messageObservationId: '00000000-1111-2222-3333-444444444444' };
  const { rows } = plan([live]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].smsKey, `s${live.smsTs}-100000`);
  assert.equal(rows[0].messageObservationId, live.messageObservationId);
  const bound = plan([sms], rows[0]);
  assert.equal(bound.rows.length, 1);
  assert.equal(bound.rows[0].smsKey, 'h' + sms.sourceEventId);
  assert.deepEqual(bound.rows[0].cardPaymentNotifications, receipts);
  const next = message('receipt', 'c', 62000);
  for (const order of [[live, sms, next], [sms, live, next]]) {
    const saved = plan(order).rows;
    assert.equal(saved.length, 2);
    assert.equal(saved.find(row => row.id === settlement.id).smsKey, 'h' + sms.sourceEventId);
  }
  const second = { ...live, smsTs: next.smsTs, messageObservationId: '00000000-1111-2222-3333-555555555555' };
  assert.equal(plan([live, second]).rows.length, 2);
  assert.equal(plan([second], rows[0]).rows.length, 2);
});

const debit = message('debit', 'd', 500, { bankHint: card.bankName, repaymentFundingId: funding.id });
const receipt = message('receipt', 'e', 60000);
const receiptPush = { ...settlement, cardPaymentSide: 'receipt',
  cashOutAccountId: undefined, cashOutDate: undefined, notificationObservationId: receipts.receipt,
  cardPaymentNotifications: { receipt: receipts.receipt, amountFils: settlement.amountFils } };
test('verified debit links a preceding issuer notification and keeps its observation', () => {
  const { batch, rows } = plan([debit], receiptPush);
  assert.equal(batch.transactions.length, 0);
  assert.equal(batch.updates.length, 1);
  assert.equal(batch.updates[0].repaymentLink.cashOutAccountId, funding.id);
  assert.equal(batch.updates[0].repaymentLink.cashOutTs, debit.smsTs);
  assert.equal(rows[0].smsKey, 'h' + debit.sourceEventId);
  assert.deepEqual(rows[0].cardPaymentNotifications, receiptPush.cardPaymentNotifications);
  assert.equal(rows[0].cashOutAccountId, funding.id);
  assert.equal(rows[0].cashOutDate, debit.date);
  assert.equal(rows[0].cashOutTs, debit.smsTs);
  assert.deepEqual(plan([debit], rows[0]).rows, rows);
});

test('only the proven funding endpoint is used with SMS-only or same-page issuer receipts', () => {
  const earlierReceipt = plan([receipt], null).rows[0];
  for (const { rows } of [plan([debit], null), plan([debit, receipt], null),
    plan([receipt, debit], null), plan([debit], earlierReceipt)]) {
    assert.equal(rows.length, 1);
    assert.equal(rows[0].accountId, card.id);
    assert.equal(rows[0].cashOutAccountId, funding.id);
    assert.equal(rows[0].cashOutDate, debit.date);
    assert.equal(rows[0].cashOutTs, debit.smsTs);
    assert.equal(rows[0].cardPaymentNotifications, undefined);
    assert.equal(rows[0].repaymentFundingId, undefined);
  }
});

test('only an actual debit can set the funding clock, including Android delivery and push', () => {
  for (const [channel, sourceEventId] of [['inbox', 'a55'], ['delivery', undefined], ['push', undefined]]) {
    const sms = { ...debit, channel, sourceEventId };
    assert.equal(plan([sms], null).rows[0].cashOutTs, debit.smsTs);
  }
  assert.equal(plan([{ ...receipt, repaymentFundingId: funding.id }], null).rows[0].cashOutTs, undefined);
  const namedBank = { ...receiptPush, cashOutAccountId: funding.id, cashOutDate: receipt.date };
  const { batch, rows } = plan([debit], namedBank);
  assert.equal(rows[0].cashOutDate, debit.date, 'a debit can precede the receipt day');
  assert.equal(rows[0].cashOutTs, debit.smsTs);
  const proven = { ...namedBank, cashOutTs: ts, cashOutDate: settlement.date };
  assert.equal(plan([debit], proven).rows[0].cashOutTs, ts);
  assert.equal(applyHealUpdates([proven], batch.updates)[0].cashOutTs, ts, 'proof added after planning survives');
  const receiptOnly = { ...batch.updates[0].repaymentLink, notifications: receiptPush.cardPaymentNotifications };
  assert.equal(applyHealUpdates([receiptPush], [{ id: receiptPush.id, repaymentLink: receiptOnly }])[0].cashOutTs, undefined);
});

test('funding cannot overwrite a pin, existing bank or unverified account', () => {
  const another = { ...funding, id: 'another', bankName: 'ADCB' };
  const occupied = { ...receiptPush, cashOutAccountId: another.id, cashOutDate: '2026-10-30' };
  const accounts = [card, funding, another];
  const { rows } = plan([debit], occupied, accounts);
  const prior = rows.find(row => row.id === occupied.id);
  assert.equal(prior.cashOutAccountId, occupied.cashOutAccountId);
  assert.equal(prior.cashOutDate, occupied.cashOutDate);
  assert.equal(rows.length, 2, 'the debit from a different bank is a separate payment');
  assert.equal(cardPaymentRows({ accounts, transactions: rows }).length, 2);
  assert.equal(cardActivityRows({ accounts, transactions: rows }, card.id).length, 2);
  const pinned = { ...receiptPush, userEdited: true, title: 'My payment' };
  assert.equal(plan([debit], pinned).rows[0].cashOutAccountId, undefined);
  const pending = plan([debit], receiptPush).batch.updates;
  assert.equal(applyHealUpdates([pinned], pending)[0].cashOutAccountId, undefined);
  assert.equal(applyHealUpdates([occupied], pending)[0].cashOutAccountId, occupied.cashOutAccountId);
  for (const repaymentFundingId of ['missing', card.id, undefined]) {
    assert.equal(plan([{ ...debit, repaymentFundingId }], null).rows[0].cashOutAccountId, undefined);
  }
});

test('verified bank conflicts also veto GUID-less matches in the same second', () => {
  const another = { ...funding, id: 'another', bankName: 'ADCB' };
  const accounts = [card, funding, another];
  const sms = { ...debit, sourceEventId: undefined };
  const second = { ...sms, repaymentFundingId: another.id };
  const first = plan([sms], null, accounts).rows[0];
  for (const { rows } of [plan([sms, second], null, accounts), plan([second], first, accounts)]) {
    assert.equal(rows.length, 2);
    assert.deepEqual(new Set(rows.map(row => row.cashOutAccountId)), new Set([funding.id, another.id]));
    assert.equal(cardPaymentRows({ accounts, transactions: rows }).length, 2);
  }
});

test('notification bank references separate settlements in activity and payment allocation', () => {
  const paying = { ...settlement, cardPaymentNotifications: {
    amountFils: 100000, debit: receipts.debit, debitRef: 'a'.repeat(64),
  } };
  for (const [reference, count] of [['b', 2], ['a', 1]]) {
    const paid = { ...receiptPush, id: 'receipt', cardPaymentNotifications: {
      ...receiptPush.cardPaymentNotifications, receiptRef: reference.repeat(64),
    } };
    for (const transactions of [[paying, paid], [paid, paying]]) {
      const state = { accounts: [card, funding], transactions };
      assert.equal(cardPaymentRows(state).length, count);
      assert.equal(cardActivityRows(state, card.id).length, count);
    }
  }
});

test('a delayed Message needs the same bank-side digest, adjacent date and at most 36 hours', () => {
  const hour = 3600000;
  const debitRef = 'a'.repeat(64);
  const receiptRef = 'b'.repeat(64);
  const prior = { ...settlement, ts: ts - 12 * hour,
    cardPaymentNotifications: { ...receipts, debitRef, receiptRef } };
  for (const side of ['debit', 'receipt']) {
    const repaymentReference = side === 'debit' ? debitRef : receiptRef;
    const other = side === 'debit' ? receiptRef : debitRef;
    const sms = message(side, 'd', 24 * hour, { repaymentReference });
    const { rows, batch } = plan([sms], prior);
    assert.equal(batch.newAccounts.length, 0);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, prior.id);
    assert.equal(rows[0].smsKey, 'h' + sms.sourceEventId);
    assert.deepEqual(rows[0].cardPaymentNotifications, prior.cardPaymentNotifications);
    assert.equal(rows[0].repaymentReference, undefined);
    assert.deepEqual(plan([sms], rows[0]).rows, rows);
    const second = { ...sms, sourceEventId: 'e'.repeat(64), repaymentReference: 'f'.repeat(64) };
    assert.equal(plan([sms, second], prior).rows.length, 2, 'a distinct retained payment survives');
    for (const change of [{ repaymentReference: other }, { repaymentReference: undefined },
      { repaymentReference: 'f'.repeat(64) }, { smsTs: sms.smsTs + 1 }, { date: '2026-11-02' }]) {
      const control = plan([{ ...sms, ...change }], prior);
      assert.equal(control.batch.updates?.length ?? 0, 0);
      assert.equal(control.rows.find(row => row.id === prior.id).smsKey, undefined);
    }
  }
});

test('other issuers, other cards, distant dates and payments beyond the side windows are separate', () => {
  const other = { ...card, id: 'another', bankName: 'ADCB' };
  for (const [sms, accounts] of [
    [message('receipt', 'b', 60000, { bankHint: 'ADCB' }), [card, funding, other]],
    [message('receipt', 'b', 60000, { card: { kind: 'credit', last4: '1235' } })],
    [message('receipt', 'b', 60000, { date: '2026-11-02' })],
    [message('receipt', 'b', 1800001)],
    [message('debit', 'b', 120001, { bankHint: 'FAB' })],
  ]) {
    const { batch } = plan([sms], settlement, accounts);
    assert.equal(batch.transactions.length, 1);
    assert.equal(batch.updates?.length ?? 0, 0);
  }
});
