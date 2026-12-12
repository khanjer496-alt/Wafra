'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parseSms } = require('../build/sms-parser');
const { buildImportPlan } = require('../build/import-plan');
const { materializeImportBatch, applyMaterializedImportBatch } = require('../build/ledger-import');
const { reconcileCaptureDuplicates } = require('../build/dedupe');
const { isValidBackupState } = require('../build/backup-validation');

const ts = Date.parse('2026-03-02T10:15:00+04:00');
const today = new Date(ts + 90000);
const initial = { hydrated: true, accounts: [], transactions: [], accountHints: {}, budgets: [], bills: [],
  cardDues: [], goals: [], merchantOverrides: {}, billAliases: {}, lastScanTs: 0, parserVersion: 0,
  marketId: 'AE', ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 } };
const message = (kind, balance, delay) => {
  const raw = kind === 'debit'
    ? 'Dear Customer, AED 5000.00 was debited from your account *917. Your available account balance is AED ' + balance
    : 'Trx. of AED10.00 on your card ending *482 at CORNER KIOSK, UAE is Approved. Avl. card bal is ' + balance + '. Trx Date: 03/03/26 18:21';
  const parsed = parseSms(raw, {}, { sender: 'ADIB', observedAt: ts + delay });
  assert.equal(parsed.kind, 'transaction');
  return { ...parsed, raw, date: '2026-03-02', sender: 'ADIB', channel: 'inbox', smsTs: ts + delay };
};

let serial = 0;
function apply(state, ...input) {
  const plan = buildImportPlan(input, state, input.at(-1).smsTs, today, []);
  const batch = materializeImportBatch(plan.batch, state, prefix => prefix + (++serial));
  return applyMaterializedImportBatch(state, batch);
}

for (const kind of ['debit', 'card']) for (const delay of [0, 5000, 60000]) {
  test(`${kind}, ${delay} ms apart: changed balances survive planning, application and later reads`, () => {
    const first = message(kind, '161,447.88', 0);
    const second = message(kind, kind === 'debit' ? '156,447.88' : '161,437.88', delay);
    for (const privateMode of [true, false]) {
      const state = { ...initial, privateMode };
      const together = apply(state, first, second);
      const separate = apply(apply(state, first), second);
      for (const stored of [together, separate]) {
        assert.equal(stored.transactions.length, 2);
        assert.equal(stored.transactions.reduce((n, row) => n + row.amountFils, 0), first.amountFils * 2);
        const rows = JSON.parse(JSON.stringify(stored.transactions));
        assert.equal(isValidBackupState({ transactions: rows }), true);
        assert.equal(reconcileCaptureDuplicates(rows).length, 2);
        const replay = apply({ ...stored, transactions: rows }, first, second);
        assert.equal(replay.transactions.length, 2);
        if (privateMode) {
          assert.ok(rows.every(row => !row.raw));
          assert.ok(replay.transactions.every(row => !row.raw), 'a re-read cannot restore a private message');
        }
        if (kind === 'card') assert.ok(rows.every(row => row.statedBalanceFils === undefined));
      }
      assert.equal(apply(apply(state, first), { ...first, smsTs: ts + delay }).transactions.length, 1);
    }
  });
}

test('an exact provider event still identifies a re-read, even when its text is corrected', () => {
  const a = { ...message('debit', '161,447.88', 0), sourceEventId: 'a341' };
  const b = { ...message('debit', '156,447.88', 0), sourceEventId: 'a341' };
  for (const privateMode of [true, false]) {
    const first = apply({ ...initial, privateMode }, a);
    const corrected = apply(first, b);
    assert.equal(corrected.transactions.length, 1);
    const replay = apply(JSON.parse(JSON.stringify(corrected)), { ...b, sourceEventId: undefined });
    assert.equal(replay.transactions.length, 1, 'subsequent delivery copy of corrected message');
    if (privateMode) assert.equal(replay.transactions[0].raw, undefined);
  }
});

test('an exact retained identity recovers missing balance evidence before a new private debit', () => {
  const first = { ...message('debit', '161,447.88', 0), sourceEventId: 'a341' };
  const saved = apply({ ...initial, privateMode: true }, first);
  const legacy = { ...saved, transactions: saved.transactions.map(({ captureBalanceKey: _lost, ...tx }) => tx) };
  const reRead = apply(legacy, first);
  assert.ok(!reRead.transactions[0].raw && reRead.transactions[0].captureBalanceKey);
  const second = message('debit', '156,447.88', 5000);
  assert.equal(apply(reRead, second).transactions.length, 2);
});

test('delayed purchases delivered in one second retain their distinct balances through a restart', () => {
  const clocks = ['17:51', '18:09', '19:22'];
  const input = ['11387.53', '11377.53', '11367.53'].map((balance, i) => {
    const row = message('card', balance, 0);
    return { ...row, raw: row.raw.replace('18:21', clocks[i]) };
  });
  const first = apply({ ...initial, privateMode: true }, ...input);
  assert.equal(first.transactions.length, 3);
  assert.equal(apply(JSON.parse(JSON.stringify(first)), ...input).transactions.length, 3);
  const serialized = JSON.stringify(first.transactions);
  for (const amount of ['11387.53', '11377.53', '11367.53']) assert.equal(serialized.includes(amount), false);
});

test('an exact provider correction and its delivery copy do not double a category-edited row', () => {
  const original = { ...message('debit', '161,447.88', 0), sourceEventId: 'a341' };
  const delivery = message('debit', '156,447.88', 0);
  const corrected = { ...delivery, sourceEventId: original.sourceEventId };
  for (const privateMode of [true, false]) {
    const s = apply({ ...initial, privateMode }, original);
    const edited = { ...s, transactions: [{ ...s.transactions[0], userEdited: true, category: 'dining' }] };
    for (const batch of [[delivery, corrected], [corrected, delivery]]) {
      const next = apply(edited, ...batch);
      assert.equal(next.transactions.length, 1);
      assert.equal(next.transactions[0].category, 'dining');
      assert.equal(next.transactions[0].amountFils, original.amountFils);
    }
    assert.equal(apply(edited, delivery).transactions.length, 2, 'different balance without provider proof is a new debit');
    assert.equal(apply(edited, { ...delivery, sourceEventId: 'a342' }).transactions.length, 2);
  }
});

test('Private Mode also applies when an already materialized batch reaches the ledger later', () => {
  const messageText = 'Synthetic retained alert';
  const first = message('debit', '161,447.88', 0);
  const s = apply({ ...initial, privateMode: true }, first);
  const input = buildImportPlan([first], s, ts, today, []).batch;
  input.updates = [{ id: s.transactions[0].id, raw: messageText, title: 'Corrected' }];
  const safe = materializeImportBatch(input, s, () => 'unused');
  assert.ok(!JSON.stringify(safe).includes(messageText));
  const queued = materializeImportBatch(input, { privateMode: false }, () => 'unused');
  assert.equal(queued.updates[0].raw, messageText);
  const applied = applyMaterializedImportBatch(s, queued);
  assert.equal(applied.transactions[0].title, 'Corrected');
  assert.ok(!JSON.stringify(applied).includes(messageText));
  assert.equal(queued.updates[0].raw, messageText, 'the original batch is immutable');
  assert.equal(isValidBackupState({ transactions: [{ ...s.transactions[0], captureBalanceKey: messageText }] }), false);
});

test('duplicate repair skips unique-amount title buckets but still checks exact source identities', () => {
  let reads = 0;
  const rows = Array.from({ length: 4000 }, (_, i) => ({
    id: 'tx-' + i, date: '2026-03-02', type: 'expense', accountId: 'bank', source: 'sms',
    smsKey: 'ha' + (i + 1) + 't' + ts, ts, amountFils: i + 1, category: 'other',
    get title() { reads++; return 'Shop'; },
  }));
  assert.equal(reconcileCaptureDuplicates(rows).length, rows.length);
  assert.equal(reads, 0, 'no other observation can match the amount');
  const corrected = { ...rows[0], id: 'reparsed', amountFils: 88888 };
  assert.equal(reconcileCaptureDuplicates([...rows, corrected]).length, rows.length);
  const copy = { ...rows[0], id: 'copy', smsKey: 's' + (ts + 1000) + '-1', ts: ts + 1000 };
  assert.equal(reconcileCaptureDuplicates([...rows, copy]).length, rows.length);
});
