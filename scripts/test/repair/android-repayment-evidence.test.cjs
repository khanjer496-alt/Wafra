'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const path = require('node:path');
const build = process.env.WAFRA_TEST_BUILD_DIR || path.resolve(__dirname, '../build');
const lib = name => require(path.join(build, name + '.js'));
function native(name, value) {
  const id = require.resolve(path.join(build, name + '.js'));
  require.cache[id] = { id, filename: id, loaded: true, children: [], paths: [],
    exports: { __esModule: true, default: value } };
}
let inbox = [], deliveries = [], pushes = [], ack = [];
native('sms-reader', { getInboxSms: async () => inbox, getReceived: async () => deliveries });
native('notification-reader', {
  isAvailable: () => true, isEnabled: () => true, getCaptured: async () => pushes,
  ackCaptured: async ids => { ack.push(...ids); return true; },
});
lib('stub-react-native').Platform.OS = 'android';
const crypto = lib('stub-expo-crypto');
crypto.CryptoDigestAlgorithm = { SHA256: 'sha256' };
crypto.digestStringAsync = async (_, text) => createHash('sha256').update(text).digest('hex');
lib('stub-secure-store').__keychain.items.set('wafra.database.key.v1', 'a5'.repeat(32));
const markets = lib('markets');
markets.setActiveMarket('AE');
markets.setLedgerCurrency('AED', 2);
const { scanInbox, buildImportPlan } = lib('auto-import');
const { materializeImportBatch, applyMaterializedImportBatch } = lib('ledger-import');
const { cardPaymentRows, duePaidFils } = lib('cards');
const { isIncome, isSpending } = lib('ledger');

const debit = 'AED 1,000.00 has been debited from your account XXXX5678 towards payment of Credit Card ending 4321.';
const receipt = 'Payment of AED 1,000.00 received towards your Credit Card ending 4321. Thank you.';
const at = new Date(2026, 7, 10, 12).getTime();
const bank = { id: 'wio', kind: 'bank', name: 'Wio', bankName: 'Wio', last4: '5678', openingFils: 250000, color: '#123' };
const card = { id: 'cc', kind: 'card', cardType: 'credit', name: 'ENBD', bankName: 'Emirates NBD', last4: '4321', openingFils: 0, color: '#123' };
const initial = (accounts = [bank, card]) => ({
  hydrated: true, marketId: 'AE', ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 },
  accounts, transactions: [], privateMode: true, budgets: [], bills: [], goals: [],
  accountHints: {}, merchantOverrides: {}, billAliases: {}, lastScanTs: 0, parserVersion: 0,
  reviewTray: lib('alert-review-tray').emptyAlertReviewTray(),
  cardDues: [{ id: 'due', accountId: card.id, statementDate: '2026-08-01', dueDate: '2026-08-28',
    totalDueFils: 125000, minDueFils: 2500, paidFils: 0 }],
});
let serial = 0;
const notice = (text, options = {}) => ({
  id: 'android-capture-' + (++serial), text, sourceClass: 'trusted-bank',
  ...(text === receipt ? { pkg: 'com.emiratesnbd.android', title: 'Emirates NBD', ts: at + 4500 }
    : { pkg: 'io.wio.retail', title: 'Wio', ts: at }), ...options,
});
const sms = body => ({ id: body === debit ? 9 : 10, address: body === debit ? 'Wio' : 'ENBD',
  date: body === debit ? at + 1000 : at + 5000, body });
async function scan(state, { notifications = [], messages = [], received = [], options = {} }) {
  ack = [];
  inbox = messages;
  deliveries = received;
  pushes = notifications;
  return scanInbox(0, {}, undefined, 'en-AE', { repaymentAccounts: state.accounts,
    repaymentHistory: state.transactions, ...options });
}
function apply(state, result) {
  const { batch } = buildImportPlan(result.parsed, state, result.newestTs, new Date(at + 86400000));
  const materialized = materializeImportBatch(batch, state, prefix => prefix + ++serial);
  return applyMaterializedImportBatch(state, materialized);
}
function assertPaid(state, funded = true) {
  assert.equal(state.transactions.length, 1);
  const [row] = state.transactions;
  assert.equal(row.accountId, card.id);
  assert.equal(row.cashOutAccountId, funded ? bank.id : undefined);
  assert.equal(row.isTransfer, true);
  assert.equal(row.amountFils, 100000);
  assert.equal(isSpending(row), false);
  assert.equal(isIncome(row), false);
  assert.equal(cardPaymentRows(state).length, 1);
  assert.equal(duePaidFils(state, state.cardDues[0]), 100000);
  assert.equal(state.accounts.length, 2);
  assert.doesNotMatch(JSON.stringify(row), /XXXX5678|debited from|received towards/);
}

for (const [label, channel] of [
  ['provider SMS', { messages: [sms(debit)] }],
  ['SMS delivery', { received: [sms(debit)] }],
  ['trusted notification', { notifications: [notice(debit)], options: { notificationOnly: true } }],
]) test('Android resolves debit and card independently on ' + label, async () => {
  const state = initial();
  const result = await scan(state, channel);
  assert.equal(result.parsed.length, 1);
  assert.equal(result.parsed[0].repaymentFundingId, bank.id);
  assert.equal(result.parsed[0].repaymentFundingTs, undefined);
  assert.equal(result.parsed[0].bankHint, card.bankName);
  assert.deepEqual(ack, []);
  assertPaid(apply(state, result));
  await result.commit();
  assert.deepEqual(ack, (channel.notifications ?? []).map(n => n.id));
});

test('issuer receipt credits the card without inventing a bank debit', async () => {
  const state = initial();
  const result = await scan(state, { notifications: [notice(receipt)] });
  assertPaid(apply(state, result), false);
});

for (const [label, batch] of [
  ['issuer push then funding push', { notifications: [notice(receipt), notice(debit)] }],
  ['issuer SMS and funding push', { messages: [sms(receipt)], notifications: [notice(debit)] }],
  ['funding SMS and both notifications', { messages: [sms(debit)], notifications: [notice(receipt), notice(debit)] }],
  ['all bank and issuer copies', { messages: [sms(receipt), sms(debit)], notifications: [notice(receipt), notice(debit)] }],
]) test('one Android settlement and one bank debit across ' + label + ', including replay', async () => {
  let state = initial();
  for (let round = 0; round < 2; round++) {
    const result = await scan(state, batch);
    assert.equal(result.reviewCandidates.length, 0);
    state = apply(state, result);
    assertPaid(state);
  }
});

for (const [label, first, next] of [
  ['issuer SMS first', { messages: [sms(receipt)] }, { notifications: [notice(debit)] }],
  ['bank push first', { notifications: [notice(debit)] }, { messages: [sms(receipt)] }],
  ['same-side SMS follows push', { notifications: [notice(debit)] }, { messages: [sms(debit)] }],
  ['same-side push follows SMS', { messages: [sms(debit)] }, { notifications: [notice(debit)] }],
]) test('Android cross-scan overlap, ' + label, async () => {
  const state = initial();
  const once = apply(state, await scan(state, first));
  assertPaid(apply(once, await scan(once, next)));
});

test('ADCB funding transfer uses the principal, never the available balance', async () => {
  const state = initial([{ ...bank, last4: '1122', bankName: 'ADCB' }, { ...card, last4: '2518' }]);
  const text = 'AED 1,000.00 debited from Acc XXX1122 towards Credit Card XXX2518 payment on 10-08-2026. Avl.Bal is AED 18,500.00';
  const result = await scan(state, { notifications: [notice(text, { pkg: 'com.adcb.nexgen', title: 'ADCB' })] });
  assert.equal(result.parsed[0]?.kind, 'cardPayment');
  assert.equal(result.parsed[0].snapshotFils, null);
  assertPaid(apply(state, result));
  const clock = await scan(state, { notifications: [
    notice(text.replace('10-08-2026', '10-08-2026 13:30'), { pkg: 'com.adcb.nexgen', title: 'ADCB',
      ts: Date.parse('2026-08-10T10:00:00Z') }),
  ] });
  assert.equal(clock.parsed[0]?.repaymentFundingTs, Date.parse('2026-08-10T09:30:00Z'));
  assert.equal(clock.parsed[0]?.smsTs, Date.parse('2026-08-10T10:00:00Z'));
});

for (const [label, accounts, overrides] of [
  ['second possible card', [bank, card, { ...card, id: 'other', bankName: 'FAB' }], {}],
  ['hidden duplicate funding account', [bank, card, { ...bank, id: 'hidden', archived: true }], {}],
  ['unknown funding account', [card], {}],
  ['different bank in title', [bank, card], { title: 'FAB' }],
  ['learned app', [bank, card], { pkg: 'org.example.payments', sourceClass: 'financial-candidate' }],
  ['unverified installed label', [bank, card], { pkg: 'org.example.bank', appLabel: 'Wio', sourceClass: 'financial-candidate' }],
  ['a finance app outside the curated list', [bank, card], { pkg: 'org.example.finance', sourceClass: 'play-finance' }],
]) test('Android holds ' + label + ' for review and defers its ACK', async () => {
  const push = notice(debit, overrides);
  const state = initial(accounts);
  const result = await scan(state, { notifications: [push], options: { learnedNotificationPackages: [push.pkg] } });
  assert.equal(result.parsed.length, 0);
  assert.equal(result.reviewCandidates.length, 1);
  const [item] = result.reviewCandidates;
  assert.equal(item.channel, 'push');
  assert.doesNotMatch(JSON.stringify(item), /XXXX5678|debited from/);
  await result.commit([item.sourceKey]);
  assert.deepEqual(ack, []);
  await result.commit();
  assert.deepEqual(ack, [push.id]);
});

test('Android ambiguous SMS debit keeps the provider-backed card payment in Review', async () => {
  const state = initial([bank, card, { ...card, id: 'same', bankName: 'ADCB' }]);
  const result = await scan(state, { messages: [sms(debit)] });
  assert.equal(result.parsed.length, 0);
  assert.equal(result.reviewCandidates[0]?.event?.family, 'card-payment');
  assert.equal(result.reviewCandidates[0]?.channel, 'inbox');
});

test('a notification title cannot hide pending status, an OTP or a second principal', async () => {
  for (const title of ['Payment pending', 'Debit failed', 'OTP 432111', 'Payment of AED 12.00', 'Payment received']) {
    const result = await scan(initial(), { notifications: [notice(debit, { title })] });
    assert.equal(result.parsed.length, 0, title);
  }
});

test('explicit SMS funding with a missing tail, conflicting bank or second amount never changes the ledger', async () => {
  for (const body of [
    debit.replace('your account', 'your FAB account'), debit.replace('XXXX5678', 'XXX56XXX78'),
    debit.replace(' XXXX5678', ''), debit + ' Fee AED 2.00.', debit + ' Refund of AED 1,000.00.',
  ]) {
    const result = await scan(initial(), { messages: [{ ...sms(debit), body }] });
    assert.equal(result.parsed.length, 0, body);
    assert.equal(result.reviewCandidates[0]?.event?.family, 'card-payment', body);
  }
});

test('the same-day Android notification beyond the native repost window is held even after a user edit', async () => {
  const text = debit + ' Ref: QP567891.';
  const first = notice(text);
  const delayed = notice(text, { ts: at + 35 * 60000 });
  const state = initial();
  const saved = apply(state, await scan(state, { notifications: [first] }));
  assertPaid(saved);
  for (const prior of [saved, { ...saved, transactions: saved.transactions.map(row => ({
    ...row, userEdited: true, amountFils: 99000, title: 'Changed payment', date: '2026-08-09',
  })) }]) {
    const result = await scan(prior, { notifications: [delayed] });
    assert.equal(result.parsed.length, 0);
    assert.equal(result.reviewCandidates[0]?.event?.family, 'card-payment');
    assert.deepEqual(apply(prior, result).transactions, prior.transactions);
    await result.commit([result.reviewCandidates[0].sourceKey]);
    assert.deepEqual(ack, []);
  }
  const adjacent = await scan(saved, { notifications: [notice(text, { ts: at + 86400000 })] });
  assert.equal(adjacent.parsed.length, 1, 'a new day can have a separate payment');
});

test('a late equal amount in one page is reviewable across either Android channel', async () => {
  for (const batch of [
    { notifications: [notice(debit), notice(debit, { ts: at + 35 * 60000 })] },
    { messages: [sms(receipt)], notifications: [notice(debit, { ts: at + 35 * 60000 })] },
  ]) {
    const result = await scan(initial(), batch);
    assert.equal(result.parsed.length, 1);
    assert.equal(result.reviewCandidates[0]?.event?.family, 'card-payment');
  }
});

const beforeMidnight = new Date(2026, 7, 10, 23, 54).getTime();
const delayedBy = 35 * 60000;
for (const [side, body] of [['debit', debit], ['receipt', receipt]]) {
  test('Android ' + side + ' repeated across midnight stays a single payment', async () => {
    const text = body + ' Ref: QP567891.';
    const first = notice(body, { text, ts: beforeMidnight });
    const next = notice(body, { text, ts: beforeMidnight + delayedBy });
    const state = initial();
    const once = apply(state, await scan(state, { notifications: [first] }));
    const second = await scan(once, { notifications: [next] });
    assert.equal(second.parsed.length, 0);
    assert.equal(second.reviewCandidates[0]?.event?.family, 'card-payment');
    assertPaid(apply(once, second), body === debit);
    const together = await scan(state, { notifications: [first, next] });
    assert.equal(together.parsed.length, 1);
    assert.equal(together.reviewCandidates.length, 1);
  });

  test('Android ' + side + ' push followed by delayed SMS is reviewable once', async () => {
    for (const ts of [at, beforeMidnight]) {
      const state = initial();
      const first = await scan(state, { notifications: [notice(body, { ts })] });
      const once = apply(state, first);
      const followup = { ...sms(body), date: ts + delayedBy };
      for (const [channel, batch] of [['inbox', { messages: [followup] }], ['delivery', { received: [followup] }]]) {
        const second = await scan(once, batch);
        assert.equal(second.parsed.length, 0);
        assert.equal(second.reviewCandidates[0]?.event?.family, 'card-payment');
        assert.equal(second.reviewCandidates[0]?.channel, channel);
        assertPaid(apply(once, second), body === debit);
      }
    }
  });

  test('two distinct provider ' + side + ' messages retain their separate identities', async () => {
    const state = initial();
    const first = sms(body);
    const second = { ...first, id: first.id + 20, date: first.date + delayedBy };
    const once = apply(state, await scan(state, { messages: [first] }));
    const followup = await scan(once, { messages: [second] });
    assert.equal(followup.reviewCandidates.length, 0);
    const both = apply(once, followup);
    assert.equal(both.transactions.length, 2);
    assert.equal(new Set(both.transactions.map(row => row.smsKey)).size, 2);
    assert.ok(both.transactions.every(row => /^ha\d+t\d+$/.test(row.smsKey)));
  });
}
