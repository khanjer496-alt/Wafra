'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const lib = name => path.resolve(__dirname, '../../../src/lib', name + '.ts');
const { duplicateGuard, statementDescriptorsAgree } = load(lib('dedupe'), {
  '@/lib/capture-source-identity': load(lib('capture-source-identity')),
});

const instrument = { kind: 'account', last4: '1234', bankIdentity: 'adcb' };
const file = (id, extra = {}) => ({
  date: '2026-09-21', type: 'expense', amountFils: 2500, title: 'Market',
  accountId: 'checking', captureInstrument: instrument, source: 'sms',
  captureSource: id === 'a' ? 'pdf' : 'csv', statementImportId: id.repeat(32),
  statementRowIndex: 0, ...extra,
});
const live = (extra = {}) => ({
  ...file('a'), captureSource: undefined, statementImportId: undefined, statementRowIndex: undefined,
  smsKey: 's1790000000000-2500', ts: 1790000000000, ...extra,
});
const matches = (stored, candidate) => duplicateGuard([{ ...stored, id: 'prior' }]).has(candidate);
const evidence = extra => ({ version: 1, attribution: 'source', currency: 'AED', ...extra });
const transfer = extra => ({ title: 'Outgoing transfer', transferEvidence: evidence(extra) });

test('overlapping files match equivalent printed numerals and formatting without dropping distinct names', () => {
  for (const [a, b] of [
    ['بقالة ١٢٣٤', 'بقالة 1234'],
    ['فروشگاه ۱۲۳۴', 'فروشگاه 1234'],
    ['CARREFOUR', 'CARRE\u200fFOUR'],
    ['CAFE\u0301', 'ＣＡＦÉ'],
  ]) {
    assert.equal(matches(file('a', { title: a }), file('b', { title: b })), true, a);
    assert.equal(matches(live({ title: a }), file('a', { title: b })), true, a);
  }
  for (const [a, b] of [['بقالة ١٢٣٤', 'بقالة 1235'], ['दिन', 'दुन'], ['ส้ม', 'สิม']]) {
    assert.equal(statementDescriptorsAgree(a, b), false, a);
  }
});

test('equal purchases with different closing balances remain separate in either order', () => {
  const first = file('a', { statedBalanceFils: 80000 });
  for (const second of [file('b', { statedBalanceFils: 77500 }), live({ statedBalanceFils: 77500 })]) {
    assert.equal(matches(first, second), false);
    assert.equal(matches(second, first), false);
    assert.equal(matches(first, { ...second, statedBalanceFils: 80000 }), true);
  }
});

test('transfer references and destinations veto contradictory generic transfer titles', () => {
  const first = file('a', transfer({ reference: 'FT-2345678', counterparty: { kind: 'account', last4: '1478' } }));
  for (const row of [extra => file('b', extra), live]) {
    for (const different of [
      { reference: 'FT/2345679' },
      { reference: 'FT-2345678', counterparty: { kind: 'account', last4: '1479' } },
      { currency: 'SAR' },
    ]) {
      assert.equal(matches(first, row(transfer(different))), false);
      assert.equal(matches(row(transfer(different)), first), false);
    }
    assert.equal(matches(first, row(transfer({ reference: 'ft / 2345 678' }))), true);
    assert.equal(matches(first, row(transfer({}))), true);
    assert.equal(matches(file('a', transfer({ explicitExternal: true })), row(transfer({ explicitOwn: true }))), false);
  }
});

test('same digits, issuer, descriptor and amount cannot join a bank to a credit card or two ambiguous holdings', () => {
  const card = { kind: 'credit', last4: instrument.last4, bankIdentity: instrument.bankIdentity };
  assert.equal(matches(file('a'), file('b', { captureInstrument: card })), false);
  assert.equal(matches(file('a'), live({ captureInstrument: card })), false);
  const ambiguous = { accountId: '__unassigned-card__:adcb:account:1234' };
  assert.equal(matches(file('a', ambiguous), file('b', ambiguous)), false);
  assert.equal(matches(file('a', ambiguous), live(ambiguous)), false);
  assert.equal(matches(file('a'), live(ambiguous)), true, 'one resolved row can still match the sole compatible alert');
});

test('one stored occurrence explains only one matching purchase, even when the file order changes', () => {
  const guard = duplicateGuard([{ ...file('a'), id: 'prior' }]);
  assert.equal(guard.has(file('b', { statementRowIndex: 7 })), true);
  assert.equal(guard.takeMatchedId(), 'prior');
  assert.equal(guard.has(file('b', { statementRowIndex: 8 })), false);
  assert.equal(matches(file('a'), file('a')), true);
  assert.equal(matches(file('a'), file('a', { statementRowIndex: 1 })), false);
  assert.equal(matches(file('a'), file('b', { date: '2026-09-22' })), false);
  assert.equal(matches(file('a'), file('b', { type: 'income' })), false);
});
