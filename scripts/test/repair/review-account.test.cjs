'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { matchReviewAccount, possibleReviewAccount } = require('../build/review-account');
const { reviewTemplateRuleFor } = require('../build/review-promotion');
const { getActiveMarket, setActiveMarket } = require('../build/markets');

const card = (id, bankName, last4 = '4821') => ({ id, bankName, kind: 'card', last4, name: id });
const instrument = { kind: 'card', last4: '4821' };
const registered = { instrument, market: 'US', institution: 'jpmorgan-chase', family: 'purchase', direction: 'debit' };
const purchase = (sender, text = 'Card ****4821 charged AED 68.') => ({
  kind: 'universal', channel: 'shortcut', possible: { sender, text, v: 1 },
  event: { family: 'purchase', instrument: { evidence: 'explicit', value: instrument } },
});
const fab = card('one', 'FAB');
const adcb = card('two', 'ADCB');
const chase = card('three', 'Chase');
const boa = card('four', 'Bank of America');

test('iPhone bank text, senderless History and notification all resolve the right card across banks', () => {
  const prior = getActiveMarket();
  try {
    setActiveMarket('AE');
    const accounts = [fab, adcb];
    for (const item of [purchase('FAB'), purchase(null, 'Your FAB debit card ****4821 paid AED 68.'),
      { ...purchase('FAB'), channel: 'push' }]) {
      assert.equal(possibleReviewAccount(accounts, item), fab);
      assert.equal(matchReviewAccount(accounts, item), fab);
    }
    assert.equal(matchReviewAccount(accounts, purchase(null)), null);
    assert.equal(matchReviewAccount(accounts, purchase('ADCB', 'FAB: Card ****4821 charged AED 68.')), null);
    assert.equal(matchReviewAccount([fab], purchase('ADCB')), null);
    assert.equal(matchReviewAccount(accounts, purchase('My FAB friend')), null);
    assert.equal(matchReviewAccount(accounts, purchase(null, 'Card ****4821 used at FAB ATM')), null);
    assert.equal(matchReviewAccount([fab, card('x')], purchase('FAB')), null);
    assert.equal(matchReviewAccount([adcb, card('x')], purchase('FAB')), null);
  } finally { setActiveMarket(prior.id); }
});

test('international issuer names and sender aliases work even without a Gulf country selected', () => {
  const prior = getActiveMarket();
  try {
    setActiveMarket('ZZ');
    const alert = purchase('CHASE', 'Chase Bank: Your card ending 4821 was charged USD 12.50');
    assert.equal(possibleReviewAccount([boa], alert), null);
    assert.equal(possibleReviewAccount([boa, chase], alert), chase);
    assert.equal(matchReviewAccount([boa, chase], purchase(null, alert.possible.text)), chase);
    const fullHeader = purchase(null, 'JPMorgan Chase: Your card ending 4821 was charged USD 12.50');
    assert.equal(possibleReviewAccount([boa], fullHeader), null);
    assert.equal(possibleReviewAccount([boa, chase], fullHeader), chase);
    assert.equal(possibleReviewAccount([fab, adcb], purchase(null, 'FAB: Card ****4821 charged AED 68.')), fab);
    assert.equal(matchReviewAccount([boa, chase], purchase('CHASE', 'Bank of America: Card ****4821 USD 12.50')), null);
    for (const [bank, market, institution] of [['Chase','US','jpmorgan-chase'],
      ['Deutsche Bank','DE','deutsche-bank-de'], ['ABN AMRO','NL','abn-amro-nl'], ['HDFC Bank','IN','hdfc-bank']]) {
      const actual = card('target', bank);
      assert.equal(matchReviewAccount([boa, actual], { ...registered, market, institution }), actual);
    }
    assert.equal(matchReviewAccount([boa], registered), null);
    assert.equal(matchReviewAccount([card('a','Chase'), card('b','JPMorgan Chase')], registered), null);
  } finally { setActiveMarket(prior.id); }
});

test('account kind, exact digits, archived accounts and explicitly chosen alternatives', () => {
  const bank = { ...adcb, kind: 'bank' };
  const hidden = { ...fab, archived: true };
  const generic = purchase(null);
  const second = card('different', 'ADCB', '0099');
  assert.equal(matchReviewAccount([fab, bank], generic), fab);
  assert.equal(matchReviewAccount([fab, bank], generic, { ...instrument, kind: 'account' }), bank);
  assert.equal(matchReviewAccount([fab], generic, { ...instrument, kind: 'wallet' }), null);
  assert.equal(matchReviewAccount([hidden], generic), null);
  assert.equal(matchReviewAccount([hidden, adcb], generic), null);
  assert.equal(possibleReviewAccount([second], generic), null);
  assert.equal(possibleReviewAccount([bank], generic), null);
  generic.event.instrument = { evidence: 'ambiguous', value: null, alternatives: [instrument, { ...instrument, last4: '0099' }] };
  assert.equal(possibleReviewAccount([fab], generic), null);
  assert.equal(matchReviewAccount([fab, second], generic), null);
  assert.equal(matchReviewAccount([fab, second], generic, generic.event.instrument.alternatives[1]), second);
  assert.equal(matchReviewAccount([fab, second], generic, instrument), fab);
  assert.equal(matchReviewAccount([fab], generic, { ...instrument, last4: '482' }), null);
});

test('a saved template with erased digits cannot select a stale, ambiguous or unnumbered card', () => {
  const item = { ...registered, templateKey: 'same-shape' };
  const rule = { ...item, accountId: chase.id, type: 'expense', category: 'other' };
  const state = { accounts: [chase], reviewTray: { templateRules: [rule] } };
  assert.equal(reviewTemplateRuleFor(state, item), rule);
  for (const accounts of [[{ ...chase, archived: true }], [{ ...chase, last4: undefined }],
    [chase, card('collision','Chase')], [{ ...chase, kind: 'bank' }], [{ ...chase, last4: '1234' }]]) {
    assert.equal(reviewTemplateRuleFor({ ...state, accounts }, item), null);
  }
  const next = card('new','Chase','8888');
  const other = { ...item, instrument: { ...instrument, last4: '8888' } };
  assert.equal(reviewTemplateRuleFor({ ...state, accounts: [chase, next] }, other), null);
  assert.equal(matchReviewAccount([chase, next], other), next);
});

test('iPhone Shortcut records keep the matched account through confirmation for SMS and notifications', () => {
  const { createLaunchAlertSession } = require('../build/launch-alert-parser');
  const { parseLocalMessageRecord, LOCAL_NOTIFICATION_SENDER } = require('../build/local-message-record');
  const { planReviewPromotion } = require('../build/review-promotion');
  const { emptyAlertReviewTray } = require('../build/alert-review-tray');
  const { ledgerMoneySpec } = require('../build/ledger-money');
  const text = 'Compra de 18,35 EUR en PLAZA NORTE con tu tarjeta ****1187.';
  const observedAt = '2026-10-08T14:00:00.000Z';
  const now = new Date('2026-10-08T14:01:00.000Z');
  const accounts = [{ ...card('savings', undefined, '1187'), kind: 'bank' },
    card('travel', undefined, '1187'), card('other', undefined, '0022')];
  for (const source of ['message', 'notification']) {
    const session = createLaunchAlertSession({ overrides: {}, pinnedCurrency: 'EUR', activeMarket: 'ZZ',
      // Off: with automatic adding on, a purchase as complete as this is a payment by itself (next test).
      fxLookup: () => null, bestEffort: { enabled: false, country: null } });
    const record = JSON.stringify({ v: 1, id: '5b076f8e-09d4-4b50-af1e-94060785613a', source, observedAt, text,
      sender: source === 'message' ? 'Wafra Shortcut' : LOCAL_NOTIFICATION_SENDER });
    const parsed = parseLocalMessageRecord(record, now, null, session);
    assert.equal(parsed.kind, 'review');
    const item = parsed.item;
    const account = matchReviewAccount(accounts, item);
    assert.equal(account?.id, 'travel');
    const state = { accounts, hydrated: true, ledgerMoney: ledgerMoneySpec('EUR'), transactions: [], budgets: [],
      bills: [], cardDues: [], goals: [], lastScanTs: 0, reviewTray: { ...emptyAlertReviewTray(), pending: [item] } };
    const input = { reviewId: item.id, accountId: account.id, date: '2026-10-08', type: 'expense',
      category: 'other', title: 'Plaza Norte', betweenOwnAccounts: false, universal: {
        amount: item.event.amount.value, instrument: item.event.instrument.value, confirmed: true, postingStatus: 'posted',
        expectedObservedAt: item.observedAt, expectedSourceKey: item.sourceKey } };
    const plan = planReviewPromotion(state, input, 'purchase', now.getTime());
    assert.equal(plan.outcome, 'added', plan.reason);
    assert.equal(plan.transaction.accountId, 'travel');
    assert.equal(plan.transaction.amountFils, 1835);
    assert.equal(plan.reviewTray.pending.length, 0);
    const replay = planReviewPromotion({ ...state, transactions: [plan.transaction] }, input, 'again', now.getTime());
    assert.equal(replay.outcome, 'duplicate');
  }
});

test('an iPhone Shortcut text added by itself lands on the card it names, marked to be checked', () => {
  const { createLaunchAlertSession } = require('../build/launch-alert-parser');
  const { parseLocalMessageRecord } = require('../build/local-message-record');
  const { buildImportPlan } = require('../build/import-plan');
  const { applyMaterializedImportBatch, materializeImportBatch } = require('../build/ledger-import');
  const { emptyAlertReviewTray } = require('../build/alert-review-tray');
  const { ledgerMoneySpec } = require('../build/ledger-money');
  const now = new Date('2026-10-08T14:01:00.000Z');
  // The savings account ends in the same digits and comes first.
  const accounts = [{ ...card('savings', undefined, '1187'), kind: 'bank' },
    card('travel', undefined, '1187'), card('other', undefined, '0022')];
  const state = { accounts, hydrated: true, ledgerMoney: ledgerMoneySpec('EUR'), transactions: [], budgets: [], bills: [], cardDues: [], goals: [],
    accountHints: {}, merchantOverrides: {}, billAliases: {}, knownBanks: [], lastScanTs: 0, reviewTray: emptyAlertReviewTray() };
  for (const text of ['Compra de 18,35 EUR en PLAZA NORTE con tu tarjeta ****1187.', 'You paid €18.35 at PLAZA NORTE with your card ending 1187.']) {
    const session = createLaunchAlertSession({ overrides: {}, pinnedCurrency: 'EUR', activeMarket: 'ZZ',
      fxLookup: () => null, bestEffort: { enabled: true, country: null } });
    const parsed = parseLocalMessageRecord(JSON.stringify({ v: 1, id: '5b076f8e-09d4-4b50-af1e-94060785613a', source: 'message',
      observedAt: '2026-10-08T14:00:00.000Z', text, sender: 'Wafra Shortcut' }), now, null, session);
    assert.equal(parsed.kind, 'parsed', text);
    const plan = buildImportPlan([parsed.row], state, 0, now);
    const after = applyMaterializedImportBatch(state, materializeImportBatch(plan.batch, state, prefix => `${prefix}-1`));
    assert.deepEqual(after.transactions.map(row => [row.accountId, row.amountFils, row.type, row.title]), [['travel', 1835, 'expense', 'PLAZA NORTE']], text);
    assert.ok(after.transactions[0].bestEffort, text);
    assert.equal(after.accounts.length, accounts.length, text);
  }
});
