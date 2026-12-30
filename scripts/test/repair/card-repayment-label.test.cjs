'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { createHarness, text, walk } = require('./reference-harness.cjs');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const { cardRepaymentLabel } = load('@/lib/transaction-presentation');
const cards = load('@/lib/cards');

const bank = { id: 'bank', name: 'Everyday', bankName: 'ADCB', last4: '1122', kind: 'bank' };
const card = { id: 'credit', name: 'Gold', bankName: 'FAB', last4: '3344', kind: 'card', cardType: 'credit' };
const receipt = { id: 'payment', type: 'income', source: 'sms', isTransfer: true, amountFils: 82500,
  title: 'Card •3344 payment', date: '2026-09-01', accountId: card.id, category: 'other',
  cashOutAccountId: bank.id, cashOutDate: '2026-08-31', cardPaymentSide: 'receipt' };
const clean = value => value.replace(/[\u2068\u2069]/g, '');
const label = (row, accounts = [bank, card]) => cardRepaymentLabel(row, accounts, 'en', day => day);
const byId = (tree, id) => walk(tree).find(node => node.props?.testID === id);

for (const language of ['en', 'ar']) {
  test(`${language} payment history, matched statement and transaction detail show the same two accounts and earlier debit date`, () => {
    const due = { id: 'due', accountId: card.id, dueDate: '2026-09-09', totalDueFils: 100000, paidFils: 0, minDueFils: 5000 };
    const h = createHarness({ language, platform: 'ios', largeText: true, state: {
      accounts: [bank, card], transactions: [receipt], cardDues: [due],
    } });
    h.deps['@/lib/cards'] = cards;
    const { CardPaymentSheet } = h.local('@/components/card-payment-sheet');
    const { CardDetailSheet } = h.local('@/components/card-detail-sheet');
    const before = JSON.stringify(h.state);
    const debitDate = h.format.shortDateWithYear(receipt.cashOutDate);
    const expected = language === 'ar'
      ? `من ADCB ·1122 إلى FAB ·3344 · خُصم في ${debitDate}`
      : `From ADCB ·1122 to FAB ·3344 · Debited ${debitDate}`;
    const history = CardDetailSheet({ account: card, onClose() {} });
    const matched = CardPaymentSheet({ due, onClose() {} });
    const transaction = h.renderDetail(receipt);
    const match = byId(matched, 'matched-payment-route');
    assert.ok(match);
    assert.equal(clean(match.props.accessibilityLabel), `${h.format.shortDateWithYear(receipt.date)}, ${expected}`);
    for (const node of [byId(history, 'card-payment-route'), byId(transaction, 'entry-payment-route')]) {
      assert.ok(node);
      assert.equal(clean(text(node)), expected);
      assert.equal(node.props.numberOfLines, undefined);
    }
    assert.equal(JSON.stringify(h.state), before);
    h.state.accounts = [{ ...bank, archived: true }, card];
    assert.equal(byId(CardDetailSheet({ account: card, onClose() {} }), 'card-payment-route'), undefined);
    assert.equal(byId(CardPaymentSheet({ due, onClose() {} }), 'matched-payment-route'), undefined);
    assert.equal(byId(h.renderDetail(receipt), 'entry-payment-route'), undefined);
  });
}

test('a saved same-day funding link appears once, with no raw account or card numbers', () => {
  const payment = { ...receipt, cardPaymentSide: 'debit', cashOutDate: receipt.date };
  assert.equal(clean(label(payment)), 'From ADCB ·1122 to FAB ·3344');
  const masked = clean(label(payment, [{ ...bank, bankName: undefined, name: 'Bank 9999888877771122' }, card]));
  assert.ok(masked.includes('1122'));
  assert.doesNotMatch(masked, /9999|8888|7777/);
});

test('never infer a funding identity from a matching issuer, amount, archived or conflicting evidence', () => {
  for (const patch of [{ cashOutAccountId: undefined }, { cashOutAccountId: 'gone' }, { cashOutAccountId: card.id },
    { cardPaymentSide: undefined }, { isTransfer: false }, { userEdited: true }, { paymentFlowSide: 'receipt' },
    { captureInstrument: { kind: 'credit', last4: '0000' } }, { captureInstrument: { kind: 'account', last4: '0000' } }]) {
    assert.equal(label({ ...receipt, ...patch }), null);
  }
  for (const accounts of [[card], [bank], [bank, bank, card], [bank, { ...bank, id: 'other' }, card],
    [bank, card, { ...card, id: 'other-card' }],
    [{ ...bank, archived: true }, card], [bank, { ...card, archived: true }], [bank, { ...card, cardType: 'debit' }],
    [{ ...bank, kind: 'card', cardType: 'debit' }, card], [{ ...bank, last4: '9999888877771122' }, card]]) {
    assert.equal(label(receipt, accounts), null);
  }
});
