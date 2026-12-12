'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const cards = require('../../universal-test/load-ts.cjs').createLoader()('@/lib/cards');

const card = { id: 'card', kind: 'card', cardType: 'credit', name: 'Example', openingFils: 0 };
const today = new Date(2026, 11, 12, 12);
const statement = (id, totalDueFils, paidFils, dueDate = '2026-12-18') => ({
  id, accountId: card.id, totalDueFils, paidFils, minDueFils: 1000, dueDate,
});
const ledger = cardDues => ({ cardDues, accounts: [card], transactions: [] });

test('a paid reminder cannot hide a larger obligation or appear as a separate paid statement', () => {
  const reminder = statement('reminder', 40000, 40000);
  const full = statement('full', 50000, 0);
  for (const copies of [[reminder, full], [full, reminder]]) {
    const s = ledger(copies);
    const detail = cards.cardStatementView(s, card.id);
    assert.deepEqual(cards.recentlySettledDues(s, today), []);
    assert.deepEqual(detail.statements, [full]);
    assert.deepEqual(detail.open, [full]);
    assert.equal(detail.paidByDueId.get(full.id), 40000);
    assert.equal(detail.outstandingFils, 10000);
    assert.equal(cards.openDues(s, today)[0].remainingFils, 10000);
    assert.equal(s.cardDues.length, 2);
    const paid = { ...s, transactions: [{ id: 'top-up', accountId: card.id, source: 'manual', type: 'income',
      date: '2026-12-12', title: 'Card payment', category: 'other', amountFils: 10000, isTransfer: true }] };
    assert.deepEqual(cards.recentlySettledDues(paid, today).map(row => row.due), [full]);
    assert.equal(cards.cardStatementView(paid, card.id).outstandingFils, 0);
  }
});

test('a zero balance supersedes debt but cannot displace the latest actual payment', () => {
  const paid = statement('paid', 30000, 30000, '2026-11-18');
  const empty = statement('empty', 0, 0);
  const s = ledger([empty, paid]);
  assert.deepEqual(cards.recentlySettledDues(s, today).map(row => row.due), [paid]);
  assert.deepEqual(cards.openDues(ledger([empty, { ...paid, paidFils: 0 }]), today), []);
  assert.deepEqual(cards.cardStatementView(s, card.id).statements, [empty, paid]);
  assert.deepEqual(cards.recentlySettledDues(ledger([empty]), today), []);
});

test('same due date on separate cards stays separate and archive visibility remains local', () => {
  const other = { ...card, id: 'other' };
  const a = statement('a', 30000, 30000);
  const b = { ...statement('b', 10000, 10000), accountId: other.id };
  const s = { ...ledger([a, b]), accounts: [card, other] };
  assert.deepEqual(cards.recentlySettledDues(s, today).map(row => row.due), [a, b]);
  const hidden = { ...s, accounts: [card, { ...other, archived: true }] };
  assert.deepEqual(cards.recentlySettledDues(hidden, today).map(row => row.due), [a]);
  assert.deepEqual(cards.cardStatementView(hidden, other.id).statements, [b]);
});
