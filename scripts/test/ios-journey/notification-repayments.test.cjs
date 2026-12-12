'use strict';
// Only the native queue, disk write and app store adapter are boundaries. The
// shipping Message parser, replay policy, planner, reducer and card allocation run together.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const build = process.env.WAFRA_TEST_BUILD_DIR || path.resolve(__dirname, '../build');
const lib = name => require(path.join(build, name + '.js'));
const { createIosLocalCaptureCoordinator } = lib('ios-local-capture');
const { materializeImportBatch, applyMaterializedImportBatch } = lib('ledger-import');
const { cardPaymentRows, duePaidFils, duePayments, dueWithStatus, openDues } = lib('cards');
const { isSpending, isIncome } = lib('ledger');
const {
  emptyAlertReviewTray, admitPreparedReviewAlerts, reviewRetentionReceipts, recordRemovedNotificationObservations,
} = lib('alert-review-tray');
const { setActiveMarket, setLedgerCurrency } = lib('markets');

const bank = { id: 'wio', name: 'Wio', bankName: 'Wio', kind: 'bank', last4: '5678', openingFils: 300000, color: '#124465' };
const adcb = { ...bank, id: 'adcb', name: 'ADCB', bankName: 'ADCB' };
const card = { id: 'enbd-cc', name: 'ENBD card', bankName: 'Emirates NBD', kind: 'card',
  cardType: 'credit', last4: '4321', openingFils: 0, color: '#124465' };
// Keep the two timestamps on opposite sides of local midnight in any test time zone.
const debitAt = +new Date(2026, 8, 18, 23, 59, 55);
const receiptAt = debitAt + 10000;
const now = +new Date(2026, 8, 19, 12);
function push(id, text, at) {
  return { v: 1, id: '10000000-0000-4000-8000-' + String(id).padStart(12, '0'), source: 'notification',
    sender: 'Wafra Notification', text, observedAt: new Date(at).toISOString() };
}
const debit = push(1, 'Wio: AED 1,000.00 has been debited from your account XXXX5678 towards payment of Credit Card ending 4321.', debitAt);
const receipt = push(2, 'Emirates NBD: Payment of AED 1,000.00 received towards your Credit Card ending 4321. Thank you.', receiptAt);
const adcbDebit = push(5, 'ADCB: AED 1,000.00 debited from Acc XXX5678 towards Credit Card XXX4321 payment on 18-09-2026. Avl.Bal is AED 18,500.00', debitAt);
const sms = { ...receipt, source: 'message', id: 'a'.repeat(64), sender: 'EmiratesNBD',
  text: receipt.text.slice('Emirates NBD: '.length), observedAt: new Date(receiptAt + 1500).toISOString() };
const wioSms = { ...debit, source: 'message', id: 'b'.repeat(64), sender: 'Wio',
  text: debit.text.slice('Wio: '.length), observedAt: new Date(debitAt + 1500).toISOString() };
const adcbSms = { ...adcbDebit, source: 'message', id: 'c'.repeat(64), sender: 'ADCB',
  text: adcbDebit.text.slice('ADCB: '.length), observedAt: new Date(debitAt + 1500).toISOString() };

function harness({ accounts = [bank, card], total = 100000, failAck = false } = {}) {
  setActiveMarket('AE');
  setLedgerCurrency('AED', 2);
  let state = {
    hydrated: true, captureOptOut: false, marketId: 'AE', ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 },
    transactions: [], accounts: accounts.map(a => ({ ...a })), budgets: [], bills: [], goals: [], merchantOverrides: {},
    accountHints: {}, billAliases: {}, lastScanTs: 0, parserVersion: 0, localCaptureQualifications: [],
    reviewTray: emptyAlertReviewTray(), cardDues: [{ id: 'due', accountId: card.id, statementDate: '2026-09-05',
      dueDate: '2026-09-30', totalDueFils: total, minDueFils: 5000, paidFils: 0 }],
  };
  let queue = [], sequence = 0, firstCapturedAt = null, durable = false;
  const calls = [];
  const persist = () => Promise.resolve().then(() => { durable = true; calls.push('durable'); });
  const native = {
    notificationCaptureSupported: true, purgeExpired: async () => 0,
    getCaptureStatus: async () => ({ firstCapturedAt }),
    recordFirstCapturedAt: async at => { firstCapturedAt = at; calls.push('sms-proof'); },
    listPendingRecords: async () => [],
    listPendingRecordsIncludingNotifications: async limit => queue.slice(0, limit).map(item => JSON.stringify(item)),
    acknowledgeRecords: async ids => {
      assert.equal(durable, true, 'ledger or review receipt must be durable before native ACK');
      calls.push('ack');
      if (failAck) { failAck = false; throw Error('simulated ACK failure'); }
      queue = queue.filter(item => !ids.includes(item.id));
    },
  };
  const ledger = {
    getState: () => state, getStateGeneration: () => 1, ensureDurable: persist,
    stageReviewAlerts(items, _qualifications, _bindings, mode) {
      const admitted = admitPreparedReviewAlerts(state.reviewTray, items, now, mode);
      state = { ...state, reviewTray: admitted.state };
      return { admitted: admitted.outcomes.filter(outcome => outcome === 'admitted').length, durable: persist(),
        retention: () => reviewRetentionReceipts(state.reviewTray, items, now) };
    },
    importBatch(batch) {
      const saved = materializeImportBatch(batch, state, prefix => prefix + (++sequence));
      state = applyMaterializedImportBatch(state, saved);
      calls.push('import');
      return { ids: saved.transactions.map(row => row.id), durable: persist() };
    },
  };
  const launch = () => createIosLocalCaptureCoordinator({ native, ledger, now: () => now,
    retireShortcutCapture: async () => { calls.push('retire'); return 'complete'; } });
  let coordinator = launch();
  function reload() {
    state = JSON.parse(JSON.stringify(state));
    coordinator = launch();
  }
  return {
    calls, get state() { return state; },
    editAndReload() {
      // Match the store's financial edit. It detaches the funding side and
      // retains the original observation identity across a cold restart.
      state.transactions = state.transactions.map(({ cashOutAccountId, cashOutDate, cashOutTs, ...row }) => ({
        ...row, userEdited: true, titleEdited: true, amountFils: 97500, title: 'Edited payment',
      }));
      reload();
    },
    deleteAndReload() {
      state = { ...state, transactions: [],
        reviewTray: recordRemovedNotificationObservations(state.reviewTray, state.transactions, now) };
      reload();
    },
    async drain(...records) {
      queue.push(...records);
      durable = false;
      const result = await coordinator.drain();
      assert.equal(queue.length, 0, 'every delivered record reached a durable outcome');
      assert.equal(result.invalid, 0);
      assert.deepEqual(state.accounts.map(a => a.id), accounts.map(a => a.id), 'never create a second card at the funding bank');
      if (firstCapturedAt === null) assert.equal(calls.includes('retire'), false);
      const stored = JSON.stringify(state);
      for (const { text } of records) assert.ok(!stored.includes(text), 'no source body persisted');
      assert.doesNotMatch(stored, /Wafra Notification|"(?:sender|raw|rawBody)"\s*:/);
      return result;
    },
  };
}

function assertPayment(h, { funded, remaining = 0, pushOnly = true, bankId = bank.id }) {
  const state = h.state;
  assert.equal(state.transactions.length, 1);
  const [tx] = state.transactions;
  assert.equal(tx.type, 'income');
  assert.equal(tx.isTransfer, true);
  assert.equal(tx.accountId, card.id);
  assert.equal(tx.amountFils, 100000);
  assert.equal(isSpending(tx), false);
  assert.equal(isIncome(tx), false, 'a repayment is not money earned');
  if (pushOnly) {
    assert.equal(tx.viaPush, true);
    assert.equal(h.calls.includes('sms-proof'), false);
    assert.equal(h.calls.includes('retire'), false);
  }
  const rows = cardPaymentRows(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].cashOutAccountId, funded ? bankId : undefined);
  if (funded) assert.equal(rows[0].cashOutDate, '2026-09-18', 'use the debit day even after a later receipt');
  const [due] = state.cardDues;
  assert.equal(duePayments(state, due).length, 1);
  assert.equal(duePaidFils(state, due), 100000);
  const result = dueWithStatus(state, due, new Date(now));
  assert.equal(result.remainingFils, remaining);
  assert.equal(result.status === 'settled', remaining === 0);
  assert.equal(openDues(state, new Date(now)).length, remaining > 0 ? 1 : 0);
}

for (const [label, alert] of [['funding debit', debit], ['issuer receipt', receipt]]) {
  test('iPhone ' + label + ' alone credits the existing card once, without inventing a funding account', async () => {
    const h = harness({ total: 150000 });
    await h.drain(alert);
    assertPayment(h, { funded: alert === debit, remaining: 50000 });
    assert.equal(h.state.reviewTray.pending.length, 0);
    assert.equal(h.state.transactions[0].cardPaymentSide, alert === debit ? 'debit' : 'receipt');
  });
}

for (const [label, first, second] of [['debit first', debit, receipt], ['receipt first', receipt, debit]]) {
  for (const separate of [false, true]) {
    test('iPhone payment across midnight, ' + label + (separate ? ', separate drains' : ', same page'), async () => {
      const h = harness();
      if (separate) { await h.drain(first); await h.drain(second); }
      else await h.drain(first, second);
      assertPayment(h, { funded: true });
      assert.equal(h.state.reviewTray.pending.length, 0, 'opposite legs are evidence for one payment');
    });
  }
}

test('a fresh notification UUID for a repeated repayment cannot settle the remaining balance', async () => {
  const h = harness({ total: 200000 });
  await h.drain(receipt);
  await h.drain(push(3, receipt.text, receiptAt + 1000));
  assertPayment(h, { funded: false, remaining: 100000 });
});

test('fresh UUIDs for both linked alerts cannot credit a second repayment or move the cash date', async () => {
  const h = harness({ total: 200000 });
  await h.drain(debit, receipt);
  assertPayment(h, { funded: true, remaining: 100000 });
  const id = h.state.transactions[0].id;
  // Both copies now arrive on the later date. A replay can ask for Review.
  await h.drain(push(3, receipt.text, receiptAt + 1000), push(4, debit.text, receiptAt + 2000));
  assertPayment(h, { funded: true, remaining: 100000 });
  assert.equal(h.state.transactions[0].id, id);
});

test('a bank reference from a payment notification cannot leak into ledger or Review', async () => {
  const h = harness();
  const text = receipt.text + ' Ref: QP567891.';
  await h.drain(push(3, text, receiptAt));
  assertPayment(h, { funded: false });
  await h.drain(push(4, text, receiptAt + 1000));
  assertPayment(h, { funded: false });
  assert.doesNotMatch(JSON.stringify(h.state), /QP567891/i);
});

for (const [label, original, copy] of [
  ['same debit with a new UUID', debit, push(3, debit.text, debitAt + 1500)],
  ['same receipt with a new UUID', receipt, push(3, receipt.text, receiptAt + 1500)],
  ['later issuer Message', receipt, sms],
  ['issuer Message after the funding debit', debit, sms],
  ['receipt matching the corrected amount', receipt, push(3, receipt.text.replace('1,000.00', '975.00'), receiptAt + 1500)],
  ['Message matching the corrected amount', receipt, { ...sms, text: sms.text.replace('1,000.00', '975.00') }],
]) {
  test('editing the amount cannot make a second payment from the ' + label, async () => {
    const h = harness({ total: 200000 });
    await h.drain(original);
    assertPayment(h, { funded: original === debit, remaining: 100000 });
    h.editAndReload();
    const [before] = h.state.transactions;
    assert.equal(before.cashOutAccountId, undefined);
    await h.drain(copy);
    assert.equal(h.state.transactions.length, 1, 'a late copy cannot become a new payment');
    const [after] = h.state.transactions;
    assert.equal(after.id, before.id);
    assert.equal(after.title, 'Edited payment');
    assert.equal(after.amountFils, 97500);
    assert.equal(after.cardPaymentNotifications.amountFils, 100000, 'preserve original evidence after a financial edit');
    assert.equal(after.cashOutAccountId, undefined);
    assert.equal(duePaidFils(h.state, h.state.cardDues[0]), 97500);
  });
}

for (const records of [[debit], [receipt], [debit, receipt]]) {
  test('failed ACK, reload and user edit leave only an ACK on retry of ' + records.map(item => item === debit ? 'debit' : 'receipt').join(' + '), async () => {
    const h = harness({ failAck: true });
    await assert.rejects(h.drain(...records), /simulated ACK failure/);
    assertPayment(h, { funded: records.includes(debit) });
    h.editAndReload();
    const before = JSON.stringify(h.state);
    h.calls.length = 0;
    const result = await h.drain();
    assert.equal(result.imported, 0);
    assert.equal(result.reviews, 0);
    assert.equal(h.calls.includes('import'), false);
    assert.equal(h.calls.filter(x => x === 'ack').length, 1);
    assert.equal(JSON.stringify(h.state), before, 'do not heal away user edits or restage the original observation');
  });
}

test('deleting the linked payment after a failed ACK prevents both notifications from restoring it', async () => {
  const h = harness({ failAck: true });
  await assert.rejects(h.drain(debit, receipt), /simulated ACK failure/);
  assertPayment(h, { funded: true });
  h.deleteAndReload();
  h.calls.length = 0;
  const result = await h.drain();
  assert.equal(result.imported, 0);
  assert.equal(result.reviews, 0);
  assert.equal(h.calls.includes('import'), false);
  assert.equal(h.calls.filter(x => x === 'ack').length, 1);
  assert.equal(h.state.transactions.length, 0);
  assert.equal(h.state.reviewTray.pending.length, 0);
  assert.equal(duePaidFils(h.state, h.state.cardDues[0]), 0);
});

for (const [first, second] of [[sms, receipt], [receipt, sms]]) {
  test('the same receipt by Message and notification credits once, ' + first.source + ' first', async () => {
    for (const separate of [false, true]) {
      const h = harness({ total: 200000 });
      if (separate) { await h.drain(first); await h.drain(second); }
      else await h.drain(first, second);
      assertPayment(h, { funded: false, pushOnly: false, remaining: 100000 });
      assert.equal(h.state.transactions[0].smsKey, 'h' + sms.id);
      assert.ok(h.calls.includes('sms-proof'));
      const before = JSON.stringify(h.state);
      await h.drain(receipt);
      assert.equal(JSON.stringify(h.state), before, 'the SMS must preserve replay protection for the original notification');
    }
  });
}

for (const [funding, alert] of [[bank, wioSms], [adcb, adcbSms], [adcb, adcbDebit]]) {
  test(funding.name + ' debit ' + alert.source + ' alone matches the other bank’s existing credit card', async () => {
    const h = harness({ accounts: [funding, card] });
    await h.drain(alert);
    assertPayment(h, { funded: true, bankId: funding.id, pushOnly: alert.source === 'notification' });
    assert.equal(h.state.transactions[0].cardPaymentSide, 'debit');
    assert.equal(h.state.reviewTray.pending.length, 0);
  });
}

for (const [label, funding, notification, message] of [
  ['Wio debit notification and issuer Message', bank, debit, sms],
  ['Wio debit Message and issuer notification', bank, receipt, wioSms],
  ['ADCB debit Message and debit notification', adcb, adcbDebit, adcbSms],
]) {
  for (const [first, second] of [[notification, message], [message, notification]]) {
    test(label + ' combine once, ' + first.source + ' first', async () => {
      for (const separate of [false, true]) {
        const h = harness({ total: 200000, accounts: [funding, card] });
        if (separate) { await h.drain(first); await h.drain(second); }
        else await h.drain(first, second);
        assertPayment(h, { funded: true, bankId: funding.id, remaining: 100000, pushOnly: false });
        assert.ok(h.calls.includes('sms-proof'));
      }
    });
  }
}

test('a funding bank cannot disambiguate two other issuers with the same credit card suffix', async () => {
  const h = harness({ accounts: [bank, card, { ...card, id: 'other', bankName: 'ADCB', name: 'Second card' }] });
  await h.drain(debit);
  assert.equal(h.state.transactions.length, 0);
  assert.equal(h.state.reviewTray.pending[0]?.event.family, 'card-payment');
  assert.equal(duePaidFils(h.state, h.state.cardDues[0]), 0);
});

test('a statement notification stays informational and cannot change the existing due', async () => {
  const h = harness();
  const before = JSON.stringify(h.state.cardDues);
  await h.drain(push(4, 'Emirates NBD: Your Credit Card ending 4321 statement: Total Amount Due AED 150.00. Minimum Amount Due AED 50.00. Payment Due Date 30/09/2026.', receiptAt));
  assert.equal(h.state.transactions.length, 0);
  assert.equal(JSON.stringify(h.state.cardDues), before);
  assert.equal(h.state.reviewTray.pending[0]?.event.family, 'statement');
});

for (const text of [
  wioSms.text.replace('your account', 'your FAB account'),
  wioSms.text + ' Fee AED 10.00.',
  wioSms.text.replace('XXXX5678', 'XXXXX'),
]) {
  test('unproven debit Message never creates a second card at Wio — ' + text, async () => {
    const h = harness();
    await h.drain({ ...wioSms, text });
    assert.equal(h.state.transactions.length, 0);
    assert.equal(h.state.reviewTray.pending[0]?.event.family, 'card-payment');
  });
}

test('a bank debit clock survives either delivery order independently of the issuer receipt', async () => {
  const at = receiptAt + 60000;
  const bankNotice = push(15, debit.text, at);
  const { reliableBalanceFils } = lib('balances');
  for (const [first, second] of [[receipt, bankNotice], [bankNotice, receipt]]) {
    const h = harness({ accounts: [{ ...bank, runningBalanceCheckedAt: receiptAt + 10000 }, card] });
    await h.drain(first);
    await h.drain(second);
    assert.equal(h.state.transactions.length, 1);
    assert.equal(h.state.transactions[0].cashOutTs, at);
    assert.equal(reliableBalanceFils(h.state, h.state.accounts[0]), 200000);
  }
});

test('a bank-stated debit time predating a balance refresh wins over delayed SMS and push delivery', async () => {
  const { reliableBalanceFils } = lib('balances');
  for (const original of [adcbSms, adcbDebit]) {
    const h = harness({ accounts: [{ ...adcb, runningBalanceCheckedAt: Date.parse('2026-09-18T12:00:00Z') }, card] });
    await h.drain({ ...original, text: original.text.replace('18-09-2026', '18-09-2026 13:30') });
    assert.equal(h.state.transactions[0]?.cashOutTs, Date.parse('2026-09-18T09:30:00Z'));
    assert.equal(reliableBalanceFils(h.state, h.state.accounts[0]), 300000);
  }
});

for (const [notice, message] of [[receipt, sms], [debit, wioSms]]) {
  for (const ref of ['', ' Ref: QP567891.']) {
    test(message.sender + ' delayed Message ' + (ref ? 'uses its matching reference' : 'stays in Review'), async () => {
      const h = harness({ total: 300000 });
      await h.drain({ ...notice, text: notice.text + ref });
      await h.drain({ ...message, text: message.text + ref, observedAt: new Date(receiptAt + 5 * 60000).toISOString() });
      assert.equal(h.state.transactions.length, 1);
      assert.equal(duePaidFils(h.state, h.state.cardDues[0]), 100000);
      assert.equal(h.state.reviewTray.pending.length, ref ? 0 : 1);
      if (ref) assert.equal(h.state.transactions[0].smsKey, 'h' + message.id);
      assert.doesNotMatch(JSON.stringify(h.state), /QP567891/);
    });
  }
}
