'use strict';
// An Apple Pay tap and the bank's own alert for the same purchase are one
// row, without asking, when the card and the amount match within two minutes.
// The shop text is ignored (banks rarely write it the way Wallet does). One
// alert takes one tap; every doubt still asks in Review.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../../..');
const build = process.env.WAFRA_TEST_BUILD_DIR || path.join(root, 'scripts/test/build');
const links = require(path.join(build, 'apple-pay-card-links.js'));
const tray = require(path.join(build, 'alert-review-tray.js'));
const dedupe = require(path.join(build, 'dedupe.js'));
const { toISODate } = require(path.join(build, 'format.js'));
const { parseIosApplePayRecord } = require(path.join(build, 'ios-apple-pay-record.js'));
const { buildImportPlan } = require(path.join(build, 'import-plan.js'));
const { applyHealPatch } = require(path.join(build, 'heal.js'));
const { applyInboxCatchUp, displacedFromReview } = require(path.join(build, 'inbox-catch-up.js'));
const { isValidBackupState } = require(path.join(build, 'backup-validation.js'));
const { transactionSource } = require(path.join(build, 'transaction-source.js'));
const { setActiveMarket, setLedgerCurrency, bankIdentityForName } = require(path.join(build, 'markets.js'));
setActiveMarket('AE'); setLedgerCurrency('AED', 2);

const SEC = 1000, MIN = 60_000, DAY = 24 * 60 * MIN;
const base = Date.now() - 6 * 60 * MIN;
const uuid = n => `aabbccdd-1234-4567-89ab-${String(n).padStart(12, '0')}`;
const payload = (card, amount = '25.00', merchant = 'Starbucks', currency = 'AED') =>
  JSON.stringify({ amount, ...(card === null ? {} : { cardOrPass: card }), currency, merchant });
const tap = (n, { card = 'ADIB Visa', amount, merchant, currency, at = base + n * 30 * MIN } = {}) =>
  parseIosApplePayRecord(payload(card, amount, merchant, currency), uuid(n), at).item;
const accounts = [
  { id: 'acc-liv', name: 'Liv', kind: 'bank', openingFils: 0, color: '#000' },
  { id: 'adib-card', name: 'ADIB card', kind: 'card', cardType: 'credit', last4: '4417', bankName: 'ADIB', openingFils: 0, color: '#111' },
  { id: 'enbd-card', name: 'ENBD card', kind: 'card', cardType: 'debit', last4: '5528', bankName: 'Emirates NBD', openingFils: 0, color: '#222' },
];
const state = (extra = {}) => ({ hydrated: true, captureOptOut: false, marketId: 'AE',
  ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 }, transactions: [], accounts,
  reviewTray: tray.emptyAlertReviewTray(), budgets: [], bills: [], goals: [], cardDues: [], accountHints: {},
  merchantOverrides: {}, knownBanks: [], lastScanTs: 0, parserVersion: 0, localCaptureQualifications: [],
  customCategories: [], applePayCardLinks: [{ cardOrPass: 'ADIB Visa', accountId: 'adib-card', linkedAt: base }], ...extra });
let ids = 0;
const plan = (s, items, now = Date.now()) => links.planLinkedApplePayPosts(s, items, now, () => `tx-auto-${++ids}`);
// The bank's alert as the planner stores it: its own descriptor, its own key.
const alertRow = (item, extra = {}) => ({ id: 'bank-row', type: 'expense', amountFils: 2500, accountId: 'adib-card',
  title: 'SBUX 1234 DXB MALL', category: 'dining', date: toISODate(new Date(item.observedAt)), ts: item.observedAt + 20 * SEC,
  source: 'sms', smsKey: 'h' + 'c'.repeat(64), captureSource: 'shortcut',
  captureInstrument: { last4: '4417', kind: 'credit', bankIdentity: 'adib' }, ...extra });
const plain = value => JSON.parse(JSON.stringify(value));

test('a tap whose bank text is already in the ledger is counted once, without asking', () => {
  const item = tap(1);
  const before = state({ transactions: [alertRow(item)] });
  const result = plan(before, [item]);
  assert.deepEqual(result.postedIds, [], 'nothing new is added');
  assert.deepEqual(result.mergedIds, [item.id]);
  assert.equal(result.transactions.length, 0);
  assert.deepEqual(plain(result.receiptBindings), [{ id: 'bank-row', applePayReceiptKey: item.sourceKey }]);
  assert.equal(result.reviewTray.pending.length, 0, 'the tap never enters Review');
  assert.ok(result.reviewTray.tombstones.some(entry => entry.sourceKey === item.sourceKey && entry.outcome === 'duplicate'),
    'the receipt is recorded as already counted');
  assert.equal(before.transactions[0].applePayReceiptKey, undefined, 'planning writes nothing');
  // The same receipt delivered again finds that decision.
  const after = state({ transactions: [{ ...alertRow(item), applePayReceiptKey: item.sourceKey }], reviewTray: result.reviewTray });
  const replay = plan(after, [item]);
  assert.deepEqual([replay.postedIds, replay.mergedIds, replay.receiptBindings], [[], [], []]);
  // A restored ledger whose row carries the receipt but whose tray forgot it:
  // the same merge again, with nothing new to mark. Even ten minutes away.
  const restored = plan(state({ transactions: [{ ...alertRow(item, { ts: item.observedAt + 9 * MIN }), applePayReceiptKey: item.sourceKey }] }), [item]);
  assert.deepEqual([restored.postedIds, restored.mergedIds, restored.receiptBindings], [[], [item.id], []]);
  assert.ok(restored.reviewTray.tombstones.some(entry => entry.sourceKey === item.sourceKey && entry.outcome === 'duplicate'));
  // ...and the store writes that tray although no row changes (the tap is alone in its page).
  const restoredState = state({ transactions: [{ ...alertRow(item, { ts: item.observedAt + 9 * MIN }), applePayReceiptKey: item.sourceKey }] });
  const written = reduceState(restoredState, { type: 'postLinkedApplePay', transactions: restored.transactions,
    reviewTray: restored.reviewTray, ledgerMoney: restored.ledgerMoney });
  assert.equal(written.reviewTray, restored.reviewTray, 'the receipt is recorded as counted');
  assert.equal(written.transactions, restoredState.transactions, 'no row is touched');
  const staged = tray.admitPreparedReviewAlerts(written.reviewTray, [item], Date.now(), 'hold-source');
  assert.deepEqual(staged.outcomes, ['duplicate'], 'so staging does not put the tap in Review');
});

test('the shop text is ignored, the text may be a bank-app notification, and either may come first by up to two minutes', () => {
  const item = tap(1);
  for (const extra of [
    { title: 'Starbucks' }, { title: 'POS PURCHASE 000123' }, { title: 'CARREFOUR MOE' }, { title: 'Card purchase' },
    { viaPush: true, smsKey: `s${item.observedAt + 20 * SEC}-2500` }, { captureSource: undefined },
    { ts: item.observedAt - 120 * SEC }, { ts: item.observedAt + 120 * SEC }, { userEdited: true, title: 'Coffee' },
    // The digits are not compared (a bank may print the device number), and an alert that states no card still fits.
    { captureInstrument: { last4: '9076', kind: 'credit', bankIdentity: 'adib' } }, { captureInstrument: undefined },
    { captureInstrument: { last4: '4417', kind: 'unknown' } },
  ]) {
    const result = plan(state({ transactions: [alertRow(item, extra)] }), [item]);
    assert.deepEqual(result.mergedIds, [item.id], JSON.stringify(extra));
    assert.deepEqual(result.postedIds, [], JSON.stringify(extra));
  }
});

test('past two minutes, on another account, or with any doubt, the tap asks exactly as before', () => {
  const item = tap(1);
  const asks = (transactions, why, extra = {}) => {
    const result = plan(state({ transactions, ...extra }), [item]);
    assert.deepEqual([result.postedIds, result.mergedIds, result.transactions.length, result.receiptBindings.length],
      [[], [], 0, 0], why);
    assert.equal(result.reviewTray.tombstones.length, 0, why);
  };
  asks([alertRow(item, { ts: item.observedAt + 120 * SEC + 1 })], 'one millisecond past two minutes');
  asks([alertRow(item, { ts: item.observedAt - 5 * MIN })], 'five minutes apart');
  asks([alertRow(item, { accountId: 'enbd-card' })], 'the alert is on another card');
  asks([alertRow(item, { accountId: 'acc-liv' })], 'the alert is on a bank account');
  asks([alertRow(item), alertRow(item, { id: 'bank-row-2', smsKey: 'h' + 'd'.repeat(64), ts: item.observedAt + 50 * SEC })],
    'two alerts fit: nothing says which one is this tap');
  asks([alertRow(item), alertRow(item, { id: 'other', accountId: 'enbd-card', smsKey: 'h' + 'e'.repeat(64), ts: item.observedAt + 4 * MIN })],
    'another row of the same amount within ten minutes, on any account');
  asks([alertRow(item), { id: 'typed', type: 'expense', amountFils: 2500, accountId: 'acc-liv', title: 'Coffee',
    category: 'dining', date: toISODate(new Date(item.observedAt)), source: 'manual' }], 'a hand-typed row of that amount today');
  asks([alertRow(item, { source: 'manual', smsKey: undefined })], 'a hand-typed row is not the bank\'s alert');
  asks([alertRow(item, { captureSource: 'pdf' })], 'a statement row has no live clock');
  asks([alertRow(item, { captureSource: 'email' })], 'an e-mailed receipt is not the card\'s alert');
  asks([alertRow(item, { isTransfer: true })], 'a transfer is not a purchase');
  for (const extra of [{ transferEvidence: { version: 1 } }, { transferDecision: { version: 1, ownership: 'external', decidedAt: 1 } },
    { transferMatch: { version: 1 } }, { paymentFlowSide: 'receipt' }, { paymentFlowSide: 'funding' }, { cardPaymentSide: 'debit' }]) {
    asks([alertRow(item, extra)], `an alert that is part of a transfer or a card or bill payment: ${JSON.stringify(extra)}`);
  }
  // What the alert itself stated must not contradict the linked account.
  asks([alertRow(item, { captureInstrument: { last4: '4417', kind: 'debit', bankIdentity: 'adib' } })],
    'the alert says debit, the linked card is a credit card');
  asks([alertRow(item, { captureInstrument: { last4: '4417', kind: 'credit', bankIdentity: bankIdentityForName('Emirates NBD') } })],
    'the alert names another bank');
  // Issuers are compared, not brands: a Liv account takes an alert from the Emirates NBD sender, and the reverse.
  const liv = [accounts[0], { ...accounts[1], bankName: 'Liv', cardType: 'debit' }, accounts[2]];
  for (const brand of ['Emirates NBD', 'Liv']) {
    const sameIssuer = plan(state({ accounts: liv, transactions: [alertRow(item,
      { captureInstrument: { last4: '4417', kind: 'debit', bankIdentity: bankIdentityForName(brand) } })] }), [item]);
    assert.deepEqual(sameIssuer.mergedIds, [item.id], `Liv account, ${brand} alert`);
  }
  asks([alertRow(item, { captureInstrument: { last4: '4417', kind: 'debit', bankIdentity: 'adib' } })],
    'a Liv account and an ADIB alert', { accounts: liv });
  asks([alertRow(item, { smsKey: 'apple_pay_review_source_' + '7'.repeat(32), viaPush: true })], 'another Wallet tap');
  asks([alertRow(item, { walletBound: true })], 'a Wallet row already bound to its text');
  asks([alertRow(item, { applePayReceiptKey: 'apple_pay_review_source_' + '8'.repeat(32) })],
    'an alert that already took another tap');
  const waiting = { ...tap(9, { card: null }), id: 'notification_review_id_' + 'd'.repeat(16),
    sourceKey: 'local_review_source_' + 'e'.repeat(32), observedAt: item.observedAt + 3 * MIN };
  asks([alertRow(item)], 'a review of the same money is waiting',
    { reviewTray: { ...tray.emptyAlertReviewTray(), pending: [waiting] } });
  // No link, an ambiguous link, another currency: Review, never a merge.
  for (const extra of [{ applePayCardLinks: [] },
    { applePayCardLinks: [{ cardOrPass: 'ADIB Visa', accountId: 'adib-card', linkedAt: base, ambiguous: true }] }]) {
    asks([alertRow(item)], JSON.stringify(extra), extra);
  }
  const foreign = tap(2, { currency: 'USD', at: item.observedAt });
  assert.deepEqual(plan(state({ transactions: [alertRow(item)] }), [foreign]).mergedIds, []);
  // Different amounts are different rows: the tap posts beside the alert.
  const other = plan(state({ transactions: [alertRow(item, { amountFils: 2600 })] }), [item]);
  assert.deepEqual([other.postedIds, other.mergedIds], [[item.id], []]);
});

test('one alert takes one tap: a second tap of the same amount is never folded into it', () => {
  const first = tap(1);
  const second = tap(2, { at: first.observedAt + 40 * SEC });
  const both = plan(state({ transactions: [alertRow(first)] }), [first, second]);
  assert.deepEqual(both.mergedIds, [first.id], 'the first tap takes the alert');
  assert.deepEqual(both.postedIds, [], 'the second neither merges nor posts: it asks');
  assert.equal(both.receiptBindings.length, 1);
  // Across two drains the saved marker does the same job.
  const saved = state({ transactions: [{ ...alertRow(first), applePayReceiptKey: first.sourceKey }], reviewTray: both.reviewTray });
  const later = plan(saved, [second]);
  assert.deepEqual([later.postedIds, later.mergedIds], [[], []], 'a tap beside an alert that is already taken asks');
  // Two same-amount alerts four minutes apart: inside ten minutes nothing says
  // which one a tap belongs to, so it asks.
  const third = tap(3, { at: first.observedAt + 4 * MIN });
  const pair = plan(state({ transactions: [alertRow(first), alertRow(third, { id: 'bank-row-3', smsKey: 'h' + 'f'.repeat(64) })] }),
    [first]);
  assert.deepEqual(pair.mergedIds, [], 'two same-amount alerts within ten minutes: ask rather than guess');
  // Half an hour apart, each tap has exactly one alert beside it and takes it.
  const apart = tap(4, { at: first.observedAt + 30 * MIN });
  const clean = plan(state({ transactions: [alertRow(first), alertRow(apart, { id: 'bank-row-4', smsKey: 'h' + 'a'.repeat(64) })] }),
    [first, apart]);
  assert.deepEqual(clean.mergedIds, [first.id, apart.id]);
  assert.deepEqual(plain(clean.receiptBindings), [{ id: 'bank-row', applePayReceiptKey: first.sourceKey },
    { id: 'bank-row-4', applePayReceiptKey: apart.sourceKey }]);
});

test('a row that already holds its Apple Pay receipt does not make tomorrow\'s same purchase ask', () => {
  const item = tap(1);
  const yesterday = extra => alertRow(item, { id: 'yesterday', title: 'Starbucks', ts: item.observedAt - DAY,
    date: toISODate(new Date(item.observedAt - DAY)), smsKey: 'h' + 'b'.repeat(64), ...extra });
  assert.deepEqual(plan(state({ transactions: [yesterday()] }), [item]).postedIds, [],
    'a plain bank row for the same shop a day earlier may be this purchase arriving late: ask');
  for (const extra of [{ applePayReceiptKey: 'apple_pay_review_source_' + '5'.repeat(32) }, { walletBound: true },
    { smsKey: 'apple_pay_review_source_' + '6'.repeat(32), viaPush: true }]) {
    assert.deepEqual(plan(state({ transactions: [yesterday(extra)] }), [item]).postedIds, [item.id], JSON.stringify(extra));
    assert.deepEqual(plan(state({ transactions: [yesterday({ ...extra, ts: item.observedAt - 9 * MIN,
      date: toISODate(new Date(item.observedAt - 9 * MIN)) })] }), [item]).postedIds, [], 'within ten minutes it still asks');
  }
  // Yesterday's taken alert and today's own alert: today's tap takes today's.
  const today = plan(state({ transactions: [alertRow(item),
    yesterday({ applePayReceiptKey: 'apple_pay_review_source_' + '5'.repeat(32) })] }), [item]);
  assert.deepEqual(today.mergedIds, [item.id]);
});

test('a full Review lane never loses a review to a merge', () => {
  const item = tap(1);
  const filler = n => ({ ...tap(100 + n, { card: null, amount: `${n + 100}.00`, at: item.observedAt - (n + 1) * MIN }) });
  const full = { ...tray.emptyAlertReviewTray(), pending: Array.from({ length: tray.REVIEW_ALERT_CAP }, (_, n) => filler(n)) };
  const blocked = plan(state({ transactions: [alertRow(item)], reviewTray: full }), [item]);
  assert.deepEqual([blocked.postedIds, blocked.mergedIds], [[], []]);
  assert.equal(blocked.reviewTray.pending.length, tray.REVIEW_ALERT_CAP);
  const roomy = { ...full, pending: full.pending.slice(1) };
  const merged = plan(state({ transactions: [alertRow(item)], reviewTray: roomy }), [item]);
  assert.deepEqual(merged.mergedIds, [item.id]);
  assert.deepEqual(merged.reviewTray.pending.map(entry => entry.id).sort(), roomy.pending.map(entry => entry.id).sort(),
    'every review that was waiting still waits');
});

// ── The store's reducer, as written ─────────────────────────────────────────
const storeText = fs.readFileSync(path.join(root, 'src/lib/store.tsx'), 'utf8');
const storeSource = ts.createSourceFile('store.tsx', storeText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const storeFunction = name => storeSource.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name)
  .getText(storeSource);
const moneyChecks = [];
const reduceState = (() => {
  const js = ts.transpileModule(`${storeFunction('withApplePayReceipts')}\n${storeFunction('reduceState')}\nmodule.exports = reduceState;`,
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', 'APPLE_PAY_REVIEW_SOURCE_KEY', 'holdsApplePayReceipt', 'assertImportBatchMoney',
    'sortTxs', 'normalizeApplePayCardLinks', 'withUsage', 'transactionsUsage', 'applyInboxCatchUp', 'displacedFromReview', js)(
    module, module.exports, dedupe.APPLE_PAY_REVIEW_SOURCE_KEY,
    links.holdsApplePayReceipt, (_state, batch) => { moneyChecks.push(batch.transactions.length); },
    rows => [...rows].sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0)), links.normalizeApplePayCardLinks,
    // Anonymous usage counts (usage-counts.test.js covers them): nothing recorded here.
    () => ({}), () => null, applyInboxCatchUp, displacedFromReview);
  return module.exports;
})();

test('the reducer saves a merge even when nothing is posted, and gives one alert one receipt', () => {
  const item = tap(1);
  const before = state({ transactions: [alertRow(item), alertRow(item, { id: 'untouched', amountFils: 900, smsKey: 'h' + '1'.repeat(64) })] });
  const result = plan(before, [item]);
  const next = reduceState(before, { type: 'postLinkedApplePay', transactions: result.transactions,
    reviewTray: result.reviewTray, ledgerMoney: result.ledgerMoney, receiptBindings: result.receiptBindings });
  assert.equal(next.transactions.length, 2, 'no row is added');
  assert.equal(next.transactions.find(row => row.id === 'bank-row').applePayReceiptKey, item.sourceKey);
  assert.equal(next.transactions.find(row => row.id === 'untouched').applePayReceiptKey, undefined);
  assert.equal(next.transactions.find(row => row.id === 'bank-row').title, 'SBUX 1234 DXB MALL', 'the bank row is otherwise untouched');
  assert.equal(next.reviewTray, result.reviewTray);
  // The same write again changes nothing more.
  const again = reduceState(next, { type: 'postLinkedApplePay', transactions: [], reviewTray: next.reviewTray,
    ledgerMoney: next.ledgerMoney, receiptBindings: [{ id: 'bank-row', applePayReceiptKey: item.sourceKey }] });
  assert.equal(again, next, 'the same receipt again is already there');
  // A receipt that cannot land on its alert (a hand-typed row, a Wallet row, a
  // bound row, a row that is gone, a malformed key) refuses the whole action:
  // its tray already says the tap was counted, which would then be untrue.
  // The caller catches this and sends every tap to Review.
  const odd = state({ transactions: [alertRow(item, { source: 'manual', smsKey: undefined }),
    alertRow(item, { id: 'wallet', smsKey: 'apple_pay_review_source_' + '2'.repeat(32) }), alertRow(item, { id: 'bound', walletBound: true })] });
  for (const binding of [{ id: 'bank-row', applePayReceiptKey: item.sourceKey }, { id: 'wallet', applePayReceiptKey: item.sourceKey },
    { id: 'bound', applePayReceiptKey: item.sourceKey }, { id: 'missing', applePayReceiptKey: item.sourceKey },
    { id: 'bank-row', applePayReceiptKey: 'not-a-receipt' }]) {
    assert.throws(() => reduceState(odd, { type: 'postLinkedApplePay', transactions: [], reviewTray: odd.reviewTray,
      ledgerMoney: odd.ledgerMoney, receiptBindings: [binding] }), /receipt was not recorded/, JSON.stringify(binding));
  }
  // Also when the same action posts a row: nothing of it is written.
  const posting = plan(state(), [tap(6, { amount: '12.00' })]);
  assert.throws(() => reduceState(odd, { type: 'postLinkedApplePay', transactions: posting.transactions, reviewTray: posting.reviewTray,
    ledgerMoney: posting.ledgerMoney, receiptBindings: [{ id: 'wallet', applePayReceiptKey: item.sourceKey }] }), /receipt was not recorded/);
  assert.throws(() => reduceState(next, { type: 'postLinkedApplePay', transactions: [], reviewTray: next.reviewTray,
    ledgerMoney: next.ledgerMoney, receiptBindings: [{ id: 'bank-row', applePayReceiptKey: 'apple_pay_review_source_' + '9'.repeat(32) }] }),
    /receipt was not recorded/, 'an alert that already took a tap refuses a second receipt');
  const unchanged = state();
  assert.equal(reduceState(unchanged, { type: 'postLinkedApplePay', transactions: [], reviewTray: unchanged.reviewTray,
    ledgerMoney: unchanged.ledgerMoney }), unchanged, 'an action with nothing to do returns the same state');
  // A posted purchase and a merged one in the same write.
  const lone = tap(5, { at: item.observedAt + 90 * MIN, amount: '41.00' });
  const mixed = plan(before, [item, lone]);
  assert.deepEqual([mixed.mergedIds, mixed.postedIds], [[item.id], [lone.id]]);
  const both = reduceState(before, { type: 'postLinkedApplePay', transactions: mixed.transactions, reviewTray: mixed.reviewTray,
    ledgerMoney: mixed.ledgerMoney, receiptBindings: mixed.receiptBindings });
  assert.equal(both.transactions.length, 3);
  assert.equal(both.transactions.find(row => row.id === 'bank-row').applePayReceiptKey, item.sourceKey);
  assert.ok(moneyChecks.length > 0, 'the ledger money check still runs');
});

test('the store writes a merge durably and hands the receipt to Review staging as already decided', () => {
  const body = storeText.slice(storeText.indexOf('const postLinkedApplePay = useCallback('));
  const handler = body.slice(0, body.indexOf('}, [dispatch, ensureDurable, persist]);'));
  assert.match(handler, /plan\.postedIds\.length === 0 && plan\.mergedIds\.length === 0/);
  assert.match(handler, /receiptBindings: plan\.receiptBindings/);
  assert.match(handler, /return \{ posted: plan\.postedIds, durable \}/, 'a merged receipt is not reported as posted');
  // Staging a merged receipt: the tray already holds its decision, so it is
  // not admitted, and its retention receipt says it is settled (acknowledge).
  const item = tap(1);
  const result = plan(state({ transactions: [alertRow(item)] }), [item]);
  const staged = tray.admitPreparedReviewAlerts(result.reviewTray, [item], Date.now(), 'hold-source');
  assert.deepEqual(staged.outcomes, ['duplicate']);
  assert.equal(staged.state.pending.length, 0);
  const receipts = tray.reviewRetentionReceipts(staged.state, [item], Date.now());
  assert.ok(tray.reviewReceiptSettled(receipts[0].outcome), receipts[0].outcome);
});

test('Already recorded on the tap itself remembers the card, only when the bank alert is on the chosen account', () => {
  const item = tap(1, { card: 'Liv Debit' });
  const waiting = extra => state({ applePayCardLinks: [],
    reviewTray: { ...tray.emptyAlertReviewTray(), pending: [item] }, ...extra });
  const learn = (s, accountId = 'adib-card') => links.applePayAccountOfRecordedDuplicate(s, item.id, accountId);
  const mark = s => links.applePayReceiptOfRecordedDuplicate(s, item.id);
  const late = waiting({ transactions: [alertRow(item, { ts: item.observedAt + 6 * MIN })] });
  assert.deepEqual(plain(learn(late)), { cardOrPass: 'Liv Debit', accountId: 'adib-card' }, 'the alert may be up to ten minutes away');
  assert.deepEqual(plain(mark(late)), { id: 'bank-row', applePayReceiptKey: item.sourceKey }, 'and it takes this receipt');
  const two = waiting({ transactions: [alertRow(item),
    alertRow(item, { id: 'bank-row-2', smsKey: 'h' + 'd'.repeat(64), ts: item.observedAt + 3 * MIN })] });
  assert.deepEqual(plain(learn(two)), { cardOrPass: 'Liv Debit', accountId: 'adib-card' }, 'two alerts: the card is learned');
  assert.equal(mark(two), null, 'but neither alert is marked');
  // The alert is on another account than the one on the form: no card is
  // learned, yet that one alert is what the answer is about and takes the receipt.
  const elsewhere = waiting({ transactions: [alertRow(item, { accountId: 'enbd-card' })] });
  assert.equal(learn(elsewhere), null);
  assert.deepEqual(plain(mark(elsewhere)), { id: 'bank-row', applePayReceiptKey: item.sourceKey });
  assert.equal(mark(waiting({ transactions: [alertRow(item, { applePayReceiptKey: 'apple_pay_review_source_' + '8'.repeat(32) })] })), null,
    'an alert that already took a tap keeps its own receipt');
  assert.equal(mark(waiting({ transactions: [alertRow(item, { ts: item.observedAt + 11 * MIN })] })), null);
  assert.equal(mark(waiting({ transactions: [alertRow(item, { source: 'manual', smsKey: undefined })] })), null);
  assert.equal(mark(state({ transactions: [alertRow(item)] })), null, 'the review is no longer waiting');
  assert.equal(learn(waiting({ transactions: [alertRow(item, { applePayReceiptKey: 'apple_pay_review_source_' + '8'.repeat(32) })] })), null,
    'an alert that already took another tap is another purchase: it teaches nothing about this card');
  for (const extra of [{ transferEvidence: { version: 1 } }, { transferDecision: { version: 1, ownership: 'external', decidedAt: 1 } },
    { paymentFlowSide: 'receipt' }, { cardPaymentSide: 'debit' }, { isTransfer: true }]) {
    assert.equal(learn(waiting({ transactions: [alertRow(item, extra)] })), null, JSON.stringify(extra));
  }
  assert.equal(learn(waiting({ transactions: [alertRow(item)] }), 'enbd-card'), null, 'the alert is on another account');
  assert.equal(learn(waiting({ transactions: [alertRow(item, { ts: item.observedAt + 11 * MIN })] })), null, 'too far apart');
  assert.equal(learn(waiting({ transactions: [alertRow(item, { amountFils: 2600 })] })), null, 'another amount');
  assert.equal(learn(waiting({ transactions: [alertRow(item, { source: 'manual', smsKey: undefined })] })), null, 'a typed row proves no card');
  assert.equal(learn(waiting({ transactions: [alertRow(item, { captureSource: 'csv' })] })), null, 'a statement row');
  assert.equal(learn(waiting({ transactions: [alertRow(item, { smsKey: 'apple_pay_review_source_' + '3'.repeat(32) })] })), null,
    'another Wallet row is not the bank\'s alert');
  assert.equal(learn(waiting({ transactions: [alertRow(item)], accounts: [accounts[0], { ...accounts[1], archived: true }] })), null,
    'a hidden account');
  assert.equal(learn(waiting({ transactions: [alertRow(item)] }), 'missing'), null);
  assert.equal(learn(state({ transactions: [alertRow(item)] })), null, 'the review is no longer waiting');
  const nameless = tap(2, { card: null });
  assert.equal(links.applePayAccountOfRecordedDuplicate(
    waiting({ transactions: [alertRow(nameless)], reviewTray: { ...tray.emptyAlertReviewTray(), pending: [nameless] } }),
    nameless.id, 'adib-card'), null, 'no card name, nothing to remember');
  // The store asks only for 'duplicate', with the account the person chose, and saves the link in the same write.
  const dismiss = storeText.slice(storeText.indexOf('const dismissReviewAlert = useCallback('));
  const handler = dismiss.slice(0, dismiss.indexOf('}, [dispatch, persist]);'));
  assert.match(handler, /outcome === 'duplicate' && typeof options\?\.recordedOnAccountId === 'string'\s*\?\s*applePayAccountOfRecordedDuplicate\(authoritativeState\.current, id, options\.recordedOnAccountId\)/);
  assert.match(handler, /applePayCardLinks: rememberApplePayCardLink\(\s*currentApplePayCardLinks\(authoritativeState\.current\), learned\.cardOrPass, learned\.accountId, Date\.now\(\)\)/);
  assert.match(handler, /applePayReceiptOfRecordedDuplicate\(authoritativeState\.current, id\)/);
  assert.match(handler, /receipt \? \{ receiptBindings: \[receipt\] \} : \{\}/);
  const answered = waiting({ transactions: [alertRow(item)] });
  const next = reduceState(answered, { type: 'setReviewTray', reviewTray: tray.emptyAlertReviewTray(),
    applePayCardLinks: links.rememberApplePayCardLink([], 'Liv Debit', 'adib-card', 5),
    receiptBindings: [mark(answered)] });
  assert.deepEqual(plain(next.applePayCardLinks), [{ cardOrPass: 'Liv Debit', accountId: 'adib-card', linkedAt: 5 }]);
  assert.equal(next.transactions[0].applePayReceiptKey, item.sourceKey, 'the same write marks the alert as taken');
  assert.equal(reduceState(answered, { type: 'setReviewTray', reviewTray: tray.emptyAlertReviewTray() }).transactions,
    answered.transactions, 'a plain dismissal leaves the ledger rows alone');
  assert.equal(reduceState(waiting({ applePayCardLinks: [{ cardOrPass: 'X Card', accountId: 'acc-liv', linkedAt: 1 }] }),
    { type: 'setReviewTray', reviewTray: tray.emptyAlertReviewTray() }).applePayCardLinks.length, 1, 'other dismissals leave links alone');
  // The screen passes the chosen account for an Apple Pay capture only.
  const screen = fs.readFileSync(path.join(root, 'src/app/add-transaction.tsx'), 'utf8');
  assert.match(screen, /dismissReviewAlert\(captured\.id, 'duplicate',\s*capturedWallet \? \{ recordedOnAccountId: duplicateReview\.input\.accountId \}\s*:/);
});

test('a captured Apple Pay purchase opens where the bank\'s alert for it sits, else on its card\'s account, and never on a guess', () => {
  const item = tap(1, { card: 'Liv Debit' });
  const start = (extra, entry = item) => links.applePayReviewAccountDefault(state({ applePayCardLinks: [], ...extra }), entry);
  assert.equal(start({ transactions: [alertRow(item)] }), 'adib-card', 'the one account holding the bank alert');
  assert.equal(start({ transactions: [alertRow(item, { ts: item.observedAt + 120 * SEC })] }), 'adib-card', 'up to two minutes away');
  assert.equal(start({ transactions: [alertRow(item, { ts: item.observedAt + 120 * SEC + 1 })] }), null,
    'past two minutes it may be another purchase: no suggestion');
  assert.equal(start({ transactions: [] }), null, 'no alert, no guess');
  assert.equal(start({ transactions: [alertRow(item, { amountFils: 2600 })] }), null, 'another amount');
  assert.equal(start({ transactions: [alertRow(item), alertRow(item, { id: 'other', accountId: 'enbd-card', smsKey: 'h' + 'e'.repeat(64) })] }),
    null, 'alerts on two accounts: the person chooses');
  assert.equal(start({ transactions: [alertRow(item), alertRow(item, { id: 'twin', smsKey: 'h' + 'd'.repeat(64) })] }), 'adib-card',
    'two alerts on the same account still name that account');
  for (const extra of [{ source: 'manual', smsKey: undefined }, { captureSource: 'pdf' }, { isTransfer: true }, { walletBound: true },
    { smsKey: 'apple_pay_review_source_' + '3'.repeat(32) }, { type: 'income' }, { paymentFlowSide: 'funding' },
    { transferEvidence: { version: 1 } }, { applePayReceiptKey: 'apple_pay_review_source_' + '8'.repeat(32) }]) {
    assert.equal(start({ transactions: [alertRow(item, extra)] }), null, JSON.stringify(extra));
  }
  assert.equal(start({ transactions: [alertRow(item)], accounts: [accounts[0], { ...accounts[1], archived: true }] }), null, 'a hidden account');
  // A linked card with no alert beside the tap opens on its account.
  const linked = { applePayCardLinks: [{ cardOrPass: 'Liv Debit', accountId: 'enbd-card', linkedAt: base }] };
  assert.equal(start({ ...linked, transactions: [] }), 'enbd-card');
  assert.equal(start({ ...linked, transactions: [alertRow(item, { accountId: 'enbd-card' })] }), 'enbd-card', 'link and alert agree');
  // The link says one account, the alert sits on another: nothing is offered,
  // and confirming on either account asks (ios-apple-pay-promotion.test.cjs).
  assert.equal(start({ ...linked, transactions: [alertRow(item)] }), null);
  assert.equal(start({ applePayCardLinks: [{ ...linked.applePayCardLinks[0], ambiguous: true }], transactions: [alertRow(item)] }), 'adib-card',
    'an ambiguous link is no link');
  // A split bill: card A's tap was merged into the alert; card B's tap of the
  // same amount minutes later is not offered that alert's account.
  const taken = alertRow(item, { applePayReceiptKey: 'apple_pay_review_source_' + '8'.repeat(32) });
  assert.equal(start({ transactions: [taken] }, tap(9, { card: 'Other Visa', at: item.observedAt + 60 * SEC })), null);
  // A tap without a card name can still start where the bank alert is; other reviews never do.
  const nameless = tap(2, { card: null, at: item.observedAt });
  assert.equal(start({ transactions: [alertRow(item)] }, nameless), 'adib-card');
  assert.equal(start({ transactions: [alertRow(item)] }, { ...item, sourceKey: 'local_review_source_' + 'f'.repeat(32) }), null);
  assert.equal(start({ transactions: [alertRow(item)] }, tap(3, { card: 'Liv Debit', currency: 'USD', at: item.observedAt })), null,
    'another currency is not compared');
  assert.equal(start({ ...linked, transactions: [alertRow(item)] }, tap(4, { card: 'Liv Debit', currency: 'USD', at: item.observedAt })),
    'enbd-card', 'a linked card in another currency still opens on its account');
  assert.equal(start({ transactions: [alertRow(item)] }, null), null, 'nothing to open');
  // The form uses it once, as its starting choice for an Apple Pay capture, after its other defaults.
  const screen = fs.readFileSync(path.join(root, 'src/app/add-transaction.tsx'), 'utf8');
  assert.match(screen, /useState\(\(\) =>\s*reviewItem \? \(rememberedReview\?\.accountId \?\? matchedAccount\?\.id \?\? ''\) \|\|\s*\(applePayItem \? applePayReviewAccountDefault\(state, genericItem\) \?\? '' : ''\)/);
});

test('a link to an account that no longer exists is dropped before a new one is remembered', () => {
  const stale = [{ cardOrPass: 'Liv Debit', accountId: 'gone', linkedAt: 5 }, { cardOrPass: 'ADIB Visa', accountId: 'adib-card', linkedAt: 6 }];
  const current = links.currentApplePayCardLinks({ accounts, applePayCardLinks: stale });
  assert.deepEqual(plain(current), [{ cardOrPass: 'ADIB Visa', accountId: 'adib-card', linkedAt: 6 }]);
  assert.equal(links.rememberApplePayCardLink(stale, 'Liv Debit', 'enbd-card', 9).find(link => link.cardOrPass === 'Liv Debit').ambiguous, true,
    'kept, the dead link would have marked the card ambiguous');
  assert.deepEqual(plain(links.rememberApplePayCardLink(current, 'Liv Debit', 'enbd-card', 9).find(link => link.cardOrPass === 'Liv Debit')),
    { cardOrPass: 'Liv Debit', accountId: 'enbd-card', linkedAt: 9 });
  assert.equal(links.currentApplePayCardLinks({ accounts: [{ ...accounts[1], archived: true }], applePayCardLinks: stale }).length, 0,
    'a hidden account (a renewed card\'s old one) cannot take purchases either');
  const renewed = links.rememberApplePayCardLink(
    links.currentApplePayCardLinks({ accounts: [{ ...accounts[1], archived: true }, accounts[2]], applePayCardLinks: stale }),
    'ADIB Visa', 'enbd-card', 9);
  assert.deepEqual(plain(renewed), [{ cardOrPass: 'ADIB Visa', accountId: 'enbd-card', linkedAt: 9 }], 'the renewed card is linked afresh, not ambiguous');
  assert.equal((storeText.match(/rememberApplePayCardLink\(\s*currentApplePayCardLinks\(authoritativeState\.current\)/g) || []).length, 2,
    'both places that remember a card drop dead links first');
});

test('a remembered card then merges its next purchase: the first answer is the only question', () => {
  const first = tap(1, { card: 'Liv Debit' });
  let current = state({ applePayCardLinks: [], transactions: [alertRow(first)],
    reviewTray: { ...tray.emptyAlertReviewTray(), pending: [first] } });
  assert.deepEqual(plan(current, [tap(7, { card: 'Liv Debit', at: first.observedAt })]).mergedIds, [], 'an unknown card always asks');
  const learned = links.applePayAccountOfRecordedDuplicate(current, first.id, 'adib-card');
  current = reduceState(current, { type: 'setReviewTray',
    reviewTray: tray.resolveReviewAlert(current.reviewTray, first.id, 'duplicate', Date.now()),
    applePayCardLinks: links.rememberApplePayCardLink(current.applePayCardLinks, learned.cardOrPass, learned.accountId, Date.now()),
    receiptBindings: [links.applePayReceiptOfRecordedDuplicate(current, first.id)] });
  // The alert the person matched by hand is taken: a second tap seconds later asks.
  const twin = tap(8, { card: 'Liv Debit', at: first.observedAt + 45 * SEC });
  assert.deepEqual([plan(current, [twin]).mergedIds, plan(current, [twin]).postedIds], [[], []]);
  const next = tap(2, { card: 'Liv Debit', at: first.observedAt + 3 * 60 * MIN });
  current = { ...current, transactions: [alertRow(next, { id: 'bank-row-2', smsKey: 'h' + '4'.repeat(64) }), ...current.transactions] };
  assert.deepEqual(plan(current, [next]).mergedIds, [next.id]);
});

// ── The other order: the tap is already a row when the bank text arrives ─────
const at = Date.parse('2026-09-23T12:00:00Z'), date = '2026-09-23';
const walletRow = extra => ({ id: 'wallet-row', source: 'sms', viaPush: true, userEdited: true, titleEdited: true,
  smsKey: 'apple_pay_review_source_' + '1'.repeat(32), ts: at, date, amountFils: 2500, type: 'expense', title: 'Starbucks',
  category: 'dining', accountId: 'adib-card', ...extra });
const text = extra => ({ kind: 'transaction', type: 'expense', amountFils: 2500, currency: 'AED', merchant: 'SBUX 1234 DXB MALL',
  categoryGuess: 'dining', date, smsTs: at + 20 * SEC, channel: 'inbox', bankHint: 'ADIB', card: { kind: 'credit', last4: '4417' },
  sourceEventId: 'a'.repeat(64), ...extra });
const importPlan = (rows, transactions = [walletRow()]) =>
  buildImportPlan(rows, state({ transactions }), 0, new Date(at + 10 * MIN));

test('a bank text for a tap that is already a row binds to it whatever the shop is called, and keeps the tap\'s own title', () => {
  for (const extra of [{}, { merchant: 'POS PURCHASE' }, { merchant: 'Card purchase' }, { merchant: '' },
    { smsTs: at + 120 * SEC }, { smsTs: at - 120 * SEC }, { sourceEventId: undefined }]) {
    const result = importPlan([text(extra)]);
    assert.equal(result.txCount, 0, JSON.stringify(extra));
    assert.equal(result.walletNearMatches.length, 0, JSON.stringify(extra));
    const update = result.batch.updates.find(entry => entry.id === 'wallet-row');
    assert.ok(update, JSON.stringify(extra));
    assert.equal(update.walletBound, true);
    assert.equal(update.viaPush, false);
    assert.equal(update.title, undefined); assert.equal(update.category, undefined); assert.equal(update.accountId, undefined);
    const row = applyHealPatch(walletRow(), update);
    assert.equal(row.title, 'Starbucks', 'the name the person saw stays');
    assert.equal(row.amountFils, 2500); assert.equal(row.accountId, 'adib-card'); assert.equal(row.category, 'dining');
    assert.equal(transactionSource(row), 'bank-text');
    assert.equal(importPlan([text(extra)], [row]).txCount, 0, 'the same text read again adds nothing');
  }
});

test('the other order keeps every limit: time, card, issuer, one text per tap, and a notification still asks', () => {
  const asks = (rows, transactions, why) => {
    const result = importPlan(rows, transactions);
    assert.equal(result.txCount, 0, why);
    assert.equal(result.walletNearMatches.length, rows.length, why);
    assert.ok(!result.batch.updates.some(entry => entry.id === 'wallet-row'), why);
  };
  asks([text({ smsTs: at + 120 * SEC + 1 })], undefined, 'one millisecond past two minutes');
  asks([text({ smsTs: at + 5 * MIN })], undefined, 'five minutes later');
  asks([text({ card: { kind: 'unknown', last4: '4417' } })], undefined, 'the text does not say credit or debit');
  asks([text({ bankHint: undefined, sender: undefined })], undefined, 'the text does not name the bank');
  asks([text({ channel: 'push' })], undefined, 'a bank-app notification is never bound');
  asks([text()], [walletRow(), walletRow({ id: 'wallet-row-2', smsKey: 'apple_pay_review_source_' + '2'.repeat(32), ts: at + 30 * SEC })],
    'two taps fit one text');
  // A different card or a different amount is its own purchase.
  assert.equal(importPlan([text({ card: { kind: 'debit', last4: '5528' }, bankHint: 'Emirates NBD' })]).txCount, 1);
  assert.equal(importPlan([text({ amountFils: 2600 })]).txCount, 1);
  // Two taps four minutes apart and their two texts: each text binds its own tap.
  const two = importPlan([text(), text({ smsTs: at + 4 * MIN + 10 * SEC, sourceEventId: 'b'.repeat(64), merchant: 'COSTA 77' })],
    [walletRow(), walletRow({ id: 'wallet-row-2', smsKey: 'apple_pay_review_source_' + '2'.repeat(32), ts: at + 4 * MIN, title: 'Costa' })]);
  assert.equal(two.txCount, 0);
  assert.deepEqual(two.batch.updates.filter(entry => entry.walletBound === true).map(entry => entry.id).sort(), ['wallet-row', 'wallet-row-2']);
  // One tap, two texts naming DIFFERENT shops in one read: nothing says which
  // one is the tap's own text, so neither is bound and both ask, in either order.
  const other = text({ smsTs: at + 40 * SEC, sourceEventId: 'c'.repeat(64), merchant: 'NOON.COM' });
  asks([text(), other], undefined, 'two different shops fit one tap');
  asks([other, text()], undefined, 'two different shops fit one tap, other order');
  asks([text(), other, text({ smsTs: at + 60 * SEC, sourceEventId: 'd'.repeat(64), merchant: 'THIRD SHOP' })], undefined, 'three');
  // The same shop text twice keeps the earlier behaviour: the first binds and
  // the second is a separate purchase with its own row, never swallowed.
  const twice = importPlan([text(), text({ smsTs: at + 40 * SEC, sourceEventId: 'c'.repeat(64) })]);
  assert.equal(twice.batch.updates.filter(entry => entry.id === 'wallet-row').length, 1);
  assert.equal(twice.txCount, 1, 'the second text keeps its own row');
  // A different-shop text for ANOTHER card, or of another amount, does not contest the tap.
  const clean = importPlan([text(), text({ smsTs: at + 40 * SEC, sourceEventId: 'c'.repeat(64), merchant: 'NOON.COM',
    card: { kind: 'debit', last4: '5528' }, bankHint: 'Emirates NBD' }),
  text({ smsTs: at + 50 * SEC, sourceEventId: 'd'.repeat(64), merchant: 'NOON.COM', amountFils: 2600 })]);
  assert.equal(clean.batch.updates.filter(entry => entry.walletBound === true).length, 1);
  assert.equal(clean.txCount, 2);
  // Read later, beside the already bound tap, a second text asks.
  const bound = applyHealPatch(walletRow(), twice.batch.updates.find(entry => entry.id === 'wallet-row'));
  asks([other], [bound], 'a second text beside a bound tap');
});

test('the receipt marker survives a backup and never changes what kind of row it is', () => {
  const item = tap(1);
  const row = { ...alertRow(item), applePayReceiptKey: item.sourceKey };
  assert.equal(transactionSource(row), 'bank-text');
  assert.equal(dedupe.isApplePayWalletRow(row), false);
  assert.equal(links.holdsApplePayReceipt(row), true);
  assert.equal(links.holdsApplePayReceipt(alertRow(item)), false);
  const guard = dedupe.duplicateGuard([row]);
  assert.equal(guard.has({ date: row.date, amountFils: 2500, type: 'expense', title: row.title, ts: row.ts, channel: 'inbox',
    accountId: 'adib-card', smsKey: row.smsKey }), true, 'the bank text itself is still recognised');
  const backup = extra => ({ transactions: [{ ...row, ...extra }], accounts });
  assert.equal(isValidBackupState(backup({ applePayReceiptKey: undefined })), true, 'the row itself restores');
  assert.equal(isValidBackupState(backup({})), true, 'and so does the row with its receipt');
  for (const bad of ['not-a-receipt', 'apple_pay_review_source_XYZ', 7, true, 'h' + 'a'.repeat(64)]) {
    assert.equal(isValidBackupState(backup({ applePayReceiptKey: bad })), false, `a malformed marker is refused: ${bad}`);
  }
});
