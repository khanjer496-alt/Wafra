'use strict';
// iPhone "Quiet" Apple Pay capture: a Wallet card confirmed once posts its
// later purchases on its own, and a bank alert for an Apple Pay purchase that
// is already in the ledger never becomes a second row.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');
const build = process.env.WAFRA_TEST_BUILD_DIR || path.join(root, 'scripts/test/build');
const links = require(path.join(build, 'apple-pay-card-links.js'));
const tray = require(path.join(build, 'alert-review-tray.js'));
const records = require(path.join(build, 'local-message-record.js'));
const { parseIosApplePayRecord } = require(path.join(build, 'ios-apple-pay-record.js'));
const { buildImportPlan } = require(path.join(build, 'import-plan.js'));
const { setActiveMarket, setLedgerCurrency } = require(path.join(build, 'markets.js'));
const promotion = require(path.join(build, 'review-promotion.js'));
const { applyHealPatch } = require(path.join(build, 'heal.js'));
const health = load(path.join(root, 'src/lib/ios-capture-health.ts'));
setActiveMarket('AE'); setLedgerCurrency('AED', 2);

const MIN = 60_000;
const base = Date.now() - 6 * 60 * MIN;
const uuid = n => `aabbccdd-1234-4567-89ab-${String(n).padStart(12, '0')}`;
const payload = (card, amount = '25.00', merchant = 'Fixture Coffee', currency = 'AED') =>
  JSON.stringify({ amount, ...(card === null ? {} : { cardOrPass: card }), currency, merchant });
const capture = (n, { card = 'Apple Cash', amount, merchant, currency, at = base + n * 30 * MIN } = {}) =>
  parseIosApplePayRecord(payload(card, amount, merchant, currency), uuid(n), at).item;
const accounts = [
  { id: 'acc-liv', name: 'Liv', kind: 'bank', openingFils: 0, color: '#000' },
  { id: 'adib-card', name: 'ADIB card', kind: 'card', cardType: 'credit', last4: '4417', bankName: 'ADIB', openingFils: 0, color: '#111' },
];
const state = (extra = {}) => ({ hydrated: true, captureOptOut: false, marketId: 'AE',
  ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 }, transactions: [], accounts,
  reviewTray: tray.emptyAlertReviewTray(), budgets: [], bills: [], goals: [], cardDues: [], accountHints: {},
  merchantOverrides: {}, knownBanks: [], lastScanTs: 0, parserVersion: 0, localCaptureQualifications: [],
  customCategories: [], applePayCardLinks: [{ cardOrPass: 'Apple Cash', accountId: 'acc-liv', linkedAt: base }], ...extra });
let ids = 0;
const nextId = () => `tx-auto-${++ids}`;
const plan = (s, items, now = Date.now(), options) => links.planLinkedApplePayPosts(s, items, now, nextId, options);

test('link state: one link per card, newest wins, malformed rows dropped, forget removes one', () => {
  let current = links.rememberApplePayCardLink([], 'Apple Cash', 'acc-liv', 10);
  current = links.rememberApplePayCardLink(current, 'Liv Debit', 'adib-card', 20);
  current = links.rememberApplePayCardLink(current, 'Apple Cash', 'adib-card', 30);
  assert.deepEqual(JSON.parse(JSON.stringify(current)), [
    { cardOrPass: 'Liv Debit', accountId: 'adib-card', linkedAt: 20 },
    { cardOrPass: 'Apple Cash', accountId: 'adib-card', linkedAt: 30, ambiguous: true },
  ]);
  assert.equal(links.rememberApplePayCardLink(current, ' bad ', 'acc-liv', 40).length, 2, 'an unsanitized name is never stored');
  assert.equal(links.normalizeApplePayCardLinks([...current, { cardOrPass: 'x', accountId: '', linkedAt: 1 }, null, 'x',
    { cardOrPass: 'a‮b', accountId: 'acc', linkedAt: 1 }]).length, 2);
  assert.deepEqual(links.normalizeApplePayCardLinks(undefined), []);
  const forgotten = links.forgetApplePayCardLink(current, 'Apple Cash');
  assert.deepEqual(forgotten.map(link => link.cardOrPass), ['Liv Debit']);
  const many = Array.from({ length: 40 }, (_, i) => ({ cardOrPass: `Card ${i}`, accountId: 'acc-liv', linkedAt: i }));
  assert.equal(links.normalizeApplePayCardLinks(many).length, links.MAX_APPLE_PAY_CARD_LINKS);
});

test('a linked capture posts once, on the linked account, through the promotion planner', () => {
  const item = capture(1);
  const result = plan(state(), [item]);
  assert.deepEqual(result.postedIds, [item.id]);
  assert.equal(result.transactions.length, 1);
  const [row] = result.transactions;
  assert.equal(row.accountId, 'acc-liv'); assert.equal(row.amountFils, 2500); assert.equal(row.type, 'expense');
  assert.equal(row.title, 'Fixture Coffee'); assert.equal(row.smsKey, item.sourceKey); assert.equal(row.ts, item.observedAt);
  assert.equal(row.viaPush, true);
  assert.ok(result.reviewTray.tombstones.some(entry => entry.sourceKey === item.sourceKey && entry.outcome === 'added'));
  assert.equal(result.reviewTray.pending.length, 0);
  const after = state({ transactions: result.transactions, reviewTray: result.reviewTray });
  assert.deepEqual(plan(after, [item]).postedIds, [], 'a replayed receipt never posts twice');
  assert.deepEqual(plan(state(), [item, item]).postedIds, [item.id], 'one receipt in one page posts once');
});

test('unlinked cards, a missing card name, deleted or hidden accounts and other currencies keep Review', () => {
  assert.deepEqual(plan(state(), [capture(1, { card: 'Liv Debit' })]).postedIds, [], 'unlinked card');
  assert.deepEqual(plan(state(), [capture(2, { card: null })]).postedIds, [], 'no card name');
  assert.deepEqual(plan(state({ applePayCardLinks: [] }), [capture(3)]).postedIds, [], 'no links');
  assert.deepEqual(plan(state({ accounts: accounts.slice(1) }), [capture(4)]).postedIds, [], 'deleted account');
  assert.deepEqual(plan(state({ accounts: [{ ...accounts[0], archived: true }, accounts[1]] }), [capture(5)]).postedIds, [],
    'hidden account');
  assert.deepEqual(plan(state(), [capture(6, { currency: 'USD' })]).postedIds, [], 'foreign currency needs a rate and a look');
  assert.deepEqual(plan(state({ ledgerMoney: null }), [capture(7)]).postedIds, [], 'no ledger currency yet');
  assert.deepEqual(plan(state(), [capture(8, { merchant: '' })]).postedIds, [], 'no merchant and no fallback title');
  const titled = plan(state(), [capture(9, { merchant: '' })], Date.now(), { fallbackTitle: 'Card payment' });
  assert.equal(titled.transactions[0].title, 'Card payment');
  const expired = capture(10, { at: Date.now() - tray.REVIEW_ALERT_TTL_MS - MIN });
  assert.deepEqual(plan(state(), [expired].filter(Boolean)).postedIds, [], 'an expired receipt is not posted');
});

test('anything that may already be recorded asks first: bank row, pending review or another Wallet tap', () => {
  const item = capture(1);
  const bank = { id: 'bank-row', type: 'expense', amountFils: 2500, accountId: 'adib-card', title: 'FIXTURE COFFEE DXB',
    date: '2026-10-16', ts: item.observedAt - 4 * MIN, source: 'sms', smsKey: 'h' + 'c'.repeat(64), category: 'dining' };
  assert.deepEqual(plan(state({ transactions: [bank] }), [item]).postedIds, [],
    'a bank SMS that arrived first on another account keeps the Wallet purchase in Review');
  assert.deepEqual(plan(state({ transactions: [{ ...bank, ts: item.observedAt - 11 * MIN }] }), [item]).postedIds, [],
    'past ten minutes the same shop still asks');
  assert.deepEqual(plan(state({ transactions: [{ ...bank, ts: item.observedAt - 11 * MIN, title: 'CARREFOUR' }] }), [item]).postedIds,
    [item.id], 'past ten minutes a clearly different shop is a different purchase');
  assert.deepEqual(plan(state({ transactions: [{ ...bank, title: 'CARREFOUR' }] }), [item]).postedIds, [],
    'inside ten minutes any shop asks');
  // 25.00 said the bank, and the person made it 27.50 with the tip. The tap still says 25.00.
  const tipped = { ...bank, amountFils: 2750, announcedFils: 2500, userEdited: true };
  assert.deepEqual(plan(state({ transactions: [tipped] }), [item]).postedIds, [], 'an amount the person corrected still asks');
  const beside = { ...tipped, accountId: 'acc-liv', ts: item.observedAt + 20_000 };
  const joined = plan(state({ transactions: [beside] }), [item]);
  assert.deepEqual([joined.transactions.length, joined.receiptBindings.map(binding => binding.id)], [0, ['bank-row']],
    'and is still this tap\'s bank alert');
  const pendingBank = { ...capture(2, { card: null }), id: 'notification_review_id_' + 'd'.repeat(16),
    sourceKey: 'local_review_source_' + 'e'.repeat(32), observedAt: item.observedAt + 2 * MIN };
  assert.deepEqual(plan(state({ reviewTray: { ...tray.emptyAlertReviewTray(), pending: [pendingBank] } }), [item]).postedIds, []);
  const twin = capture(3, { at: item.observedAt + 3 * MIN });
  assert.deepEqual(plan(state(), [item, twin]).postedIds, [item.id], 'a second same-amount tap minutes later asks');
});

test('only an Apple Pay review with a usable card is remembered on confirmation', () => {
  assert.equal(links.applePayCardOfReview(capture(1)), 'Apple Cash');
  assert.equal(links.applePayCardOfReview(capture(2, { card: null })), null);
  assert.equal(links.applePayCardOfReview({ ...capture(3), sourceKey: 'local_review_source_' + 'f'.repeat(32) }), null);
  assert.equal(links.applePayCardOfReview(undefined), null);
});

// ── The iOS drain, with the real planner ────────────────────────────────────
function drainHarness({ initial, sms = [], wallet = [], plan: planner = buildImportPlan, recordPatch = {} }) {
  const calls = [];
  const current = initial;
  let smsQueue = sms.map(entry => entry.id);
  let walletQueue = [...wallet];
  const parsedBy = new Map(sms.map(entry => [entry.id, entry.row]));
  const api = load(path.join(root, 'src/lib/ios-local-capture.ts'), {
    '@/lib/ios-capture-health': health,
    '@/lib/ios-notification-replay': { createIosNotificationReplayGuard: () => outcome => outcome },
    '@/lib/import-plan': { buildImportPlan: planner },
    '@/lib/launch-alert-parser': { createLaunchAlertSession: () => ({}) },
    '@/lib/alert-review-tray': tray,
    '@/lib/ledger-money': require(path.join(build, 'ledger-money.js')),
    '@/lib/local-message-record': { ...records,
      preflightLocalMessageRecord: (value, now) => parsedBy.has(value)
        ? { id: value, valid: true, market: 'AE', observedAt: parsedBy.get(value).smsTs, attribution: null }
        : records.preflightLocalMessageRecord(value, now),
      localMessageCarrierFacts: () => null,
      parseLocalMessageRecord: value => ({ kind: 'parsed', market: 'AE', milestone: 'financial', row: parsedBy.get(value) }),
      ...recordPatch,
    },
    '@/lib/types': { normalizeLocalCaptureQualifications: () => [], isLocalCaptureQualificationCandidate: () => true },
  }, { setTimeout });
  const native = { notificationCaptureSupported: true, applePayCaptureSupported: true,
    getCaptureStatus: async () => ({ firstCapturedAt: base }), purgeExpired: async () => 0,
    listPendingRecords: async () => [...smsQueue],
    listPendingRecordsIncludingNotifications: async () => [...smsQueue],
    listPendingApplePayRecords: async limit => walletQueue.slice(0, limit),
    recordFirstCapturedAt: async () => {},
    acknowledgeRecords: async acked => {
      calls.push(['ack', acked]);
      smsQueue = smsQueue.filter(id => !acked.includes(id));
      walletQueue = walletQueue.filter(raw => !acked.includes(JSON.parse(raw).id));
    },
  };
  const ledger = {
    getState: () => current, getStateGeneration: () => 1,
    importBatch: batch => {
      calls.push(['save', batch.transactions.length]);
      const added = batch.transactions.map((row, index) => ({ ...row, id: `sms-${current.transactions.length + index}` }));
      // Row updates (an SMS binding to its Wallet row) land like the store's.
      const patches = new Map((batch.updates ?? []).map(update => [update.id, update]));
      current.transactions = [...added, ...current.transactions.map(row =>
        patches.has(row.id) ? applyHealPatch(row, patches.get(row.id)) : row)];
      return { durable: Promise.resolve(), ids: added.map(row => row.id) };
    },
    ensureDurable: async () => {},
    setMarket: () => true,
    stageReviewAlerts: (items, _qualifications, _bindings, mode) => {
      calls.push(['stage', items.map(item => item.id)]);
      const batch = tray.admitPreparedReviewAlerts(current.reviewTray, items, Date.now(), mode);
      current.reviewTray = batch.state;
      return { admitted: batch.outcomes.filter(outcome => outcome === 'admitted').length, qualificationIds: [], durable: Promise.resolve(),
        retention: () => tray.reviewRetentionReceipts(current.reviewTray, items, Date.now()) };
    },
  };
  const postLinkedApplePay = items => {
    calls.push(['post', items.map(item => item.id)]);
    const result = links.planLinkedApplePayPosts(current, items, Date.now(), nextId, { fallbackTitle: 'Card payment' });
    // As the store does: one write for the posted rows, the merged receipts
    // and the tray that records both.
    if (result.postedIds.length > 0 || result.mergedIds.length > 0) {
      const receipts = new Map(result.receiptBindings.map(binding => [binding.id, binding.applePayReceiptKey]));
      current.transactions = [...result.transactions, ...current.transactions.map(row =>
        receipts.has(row.id) ? { ...row, applePayReceiptKey: receipts.get(row.id) } : row)];
      current.reviewTray = result.reviewTray;
      current.ledgerMoney = result.ledgerMoney;
    }
    return { posted: result.postedIds, durable: Promise.resolve() };
  };
  const coordinator = api.createIosLocalCaptureCoordinator({ native, ledger, postLinkedApplePay,
    retireShortcutCapture: async () => 'complete' });
  return { calls, state: current, coordinator, queues: () => ({ sms: smsQueue, wallet: walletQueue }) };
}
const envelope = (n, opts = {}) => {
  const at = opts.at ?? Date.now() - 20 * MIN;
  return JSON.stringify({ v: 1, id: uuid(n), observedAt: new Date(at).toISOString(), source: 'apple-pay',
    sender: 'Wafra Apple Pay', text: payload(opts.card === undefined ? 'Apple Cash' : opts.card, opts.amount) });
};
const bankSms = (id, extra = {}) => ({ id, row: { kind: 'transaction', type: 'expense', amountFils: 2500, currency: 'AED',
  merchant: 'FIXTURE COFFEE DXB', categoryGuess: 'dining', date: '2026-10-16', smsTs: Date.now() - 15 * MIN, channel: 'inbox',
  bankHint: 'ADIB', card: { kind: 'credit', last4: '4417' }, sourceEventId: id, ...extra } });

test('drain: a linked capture posts once and is acknowledged; an unlinked one goes to Review', async () => {
  const h = drainHarness({ initial: state(), wallet: [envelope(1), envelope(2, { card: 'Liv Debit', at: Date.now() - 40 * MIN })] });
  const result = await h.coordinator.drain();
  assert.equal(result.imported, 1);
  assert.equal(result.reviews, 1);
  assert.equal(h.state.transactions.length, 1);
  assert.equal(h.state.transactions[0].accountId, 'acc-liv');
  assert.equal(h.state.reviewTray.pending.length, 1);
  assert.equal(h.state.reviewTray.pending[0].walletCardOrPass, 'Liv Debit');
  assert.deepEqual(h.queues().wallet, [], 'both receipts are acknowledged behind their durable outcome');
  const staged = h.calls.filter(call => call[0] === 'stage').flatMap(call => call[1]);
  assert.ok(!staged.includes('apple_pay_review_id_' + uuid(1).replace(/-/g, '')), 'the posted capture never enters Review');
  // The same receipt delivered again (an ACK lost after the write) adds nothing.
  const again = drainHarness({ initial: h.state, wallet: [envelope(1)] });
  const replay = await again.coordinator.drain();
  assert.equal(replay.imported, 0);
  assert.equal(again.state.transactions.length, 1);
  assert.deepEqual(again.queues().wallet, []);
});

test('drain: a linked capture followed by the bank SMS on ANOTHER account does not double count', async () => {
  const h = drainHarness({ initial: state(), wallet: [envelope(1)] });
  await h.coordinator.drain();
  assert.equal(h.state.transactions.length, 1);
  const walletRow = h.state.transactions[0];
  const smsId = 'b'.repeat(64);
  const bank = drainHarness({ initial: h.state, sms: [bankSms(smsId)] });
  const result = await bank.coordinator.drain();
  assert.equal(result.imported, 0);
  assert.equal(bank.state.transactions.length, 1, 'no second ledger row');
  const flagged = bank.state.reviewTray.pending.find(item => item.attentionReason === 'possible-apple-pay-duplicate');
  assert.ok(flagged, 'the bank alert waits in Review as a possible Apple Pay duplicate');
  assert.equal(flagged.walletTransactionId, walletRow.id);
  // The message's own identity, as the planner keys it: "Already recorded"
  // binds the bank message to the Wallet row, and a re-read finds it.
  assert.equal(flagged.sourceKey, 'apple_message_review_source_' + smsId);
  const binding = promotion.walletDuplicateBinding(bank.state, flagged.id);
  assert.ok(binding, 'Already recorded binds the message to the Wallet row');
  assert.equal(binding.id, walletRow.id);
  assert.equal(binding.smsKey, 'h' + smsId);
  assert.deepEqual(bank.queues().sms, [], 'acknowledged only once its Review item is retained');
  assert.ok(!bank.calls.some(call => call[0] === 'save' && call[1] > 0));
});

test('drain: a linked capture followed by the bank SMS on the SAME card is flagged by the planner', async () => {
  const s = state({ applePayCardLinks: [{ cardOrPass: 'Apple Cash', accountId: 'adib-card', linkedAt: base }] });
  const h = drainHarness({ initial: s, wallet: [envelope(1)] });
  await h.coordinator.drain();
  assert.equal(h.state.transactions[0].accountId, 'adib-card');
  const bank = drainHarness({ initial: h.state, sms: [bankSms('c'.repeat(64))] });
  const result = await bank.coordinator.drain();
  assert.equal(result.imported, 0);
  assert.equal(bank.state.transactions.length, 1);
  assert.equal(bank.state.reviewTray.pending.filter(item => item.attentionReason === 'possible-apple-pay-duplicate').length, 1);
});

test('drain: the review is not retained, so the bank SMS stays queued rather than posting', async () => {
  const h = drainHarness({ initial: state(), wallet: [envelope(1)] });
  await h.coordinator.drain();
  const full = { ...h.state, reviewTray: h.state.reviewTray };
  const bank = drainHarness({ initial: full, sms: [bankSms('d'.repeat(64))] });
  const original = bank.coordinator;
  // Refuse every review: the record must be held, never imported.
  const stage = tray.admitPreparedReviewAlerts;
  tray.admitPreparedReviewAlerts = (current, items) => ({ state: current, outcomes: items.map(() => 'refused') });
  try {
    const result = await original.drain();
    assert.equal(result.imported, 0);
    assert.equal(bank.state.transactions.length, 1);
    assert.equal(bank.queues().sms.length, 1, 'the native record waits for Review space');
  } finally {
    tray.admitPreparedReviewAlerts = stage;
  }
});

test('drain: a bank SMS of a different amount still posts normally (no over-reach)', async () => {
  const h = drainHarness({ initial: state(), wallet: [envelope(1)] });
  await h.coordinator.drain();
  const bank = drainHarness({ initial: h.state, sms: [bankSms('e'.repeat(64), { amountFils: 4100 })] });
  const result = await bank.coordinator.drain();
  assert.equal(result.imported, 1);
  assert.equal(bank.state.transactions.length, 2);
  assert.equal(bank.state.reviewTray.pending.length, 0);
});

test('drain: a bank SMS that arrived before the Apple Pay capture keeps the capture in Review', async () => {
  const smsId = 'f'.repeat(64);
  const h = drainHarness({ initial: state(), sms: [bankSms(smsId, { smsTs: Date.now() - 21 * MIN })], wallet: [envelope(1)] });
  const result = await h.coordinator.drain();
  assert.equal(result.imported, 1, 'only the bank row posts');
  assert.equal(h.state.transactions.length, 1);
  assert.equal(h.state.reviewTray.pending.length, 1, 'the linked Wallet capture asks in Review instead of posting');
  assert.equal(h.state.reviewTray.pending[0].walletCardOrPass, 'Apple Cash');
});

test('a full protected Review lane never loses a review to auto-posting', () => {
  const item = capture(1);
  const filler = n => ({ ...capture(100 + n, { card: null, amount: `${n + 100}.00`, at: item.observedAt - (n + 1) * MIN }) });
  const full = { ...tray.emptyAlertReviewTray(), pending: Array.from({ length: tray.REVIEW_ALERT_CAP }, (_, n) => filler(n)) };
  assert.equal(full.pending.filter(tray.isProtectedIosCaptureReview).length, tray.REVIEW_ALERT_CAP);
  const blocked = plan(state({ reviewTray: full }), [item]);
  assert.deepEqual(blocked.postedIds, [], 'at the cap the purchase asks instead of posting');
  assert.equal(blocked.transactions.length, 0);
  const roomy = { ...full, pending: full.pending.slice(1) };
  const posted = plan(state({ reviewTray: roomy }), [item]);
  assert.deepEqual(posted.postedIds, [item.id]);
  assert.deepEqual(posted.reviewTray.pending.map(entry => entry.id).sort(), roomy.pending.map(entry => entry.id).sort(),
    'every review that was pending is still pending');
  assert.ok(posted.reviewTray.tombstones.some(entry => entry.sourceKey === item.sourceKey && entry.outcome === 'added'));
  // Two captures into a lane with one free slot: the first posts, the second asks.
  const tight = { ...full, pending: full.pending.slice(1) };
  const pair = plan(state({ reviewTray: tight }), [item, capture(2, { at: item.observedAt + 90 * MIN })]);
  assert.equal(pair.postedIds.length, 2, 'a posted capture leaves the lane, so the next one has room too');
});

test('a card name confirmed on two accounts becomes ambiguous and always asks', () => {
  let current = links.rememberApplePayCardLink([], 'Visa Debit', 'acc-liv', 10);
  current = links.rememberApplePayCardLink(current, 'Visa Debit', 'acc-liv', 20);
  assert.equal(current[0].ambiguous, undefined, 'confirming the same account again is not ambiguous');
  current = links.rememberApplePayCardLink(current, 'Visa Debit', 'adib-card', 30);
  assert.equal(current[0].ambiguous, true);
  current = links.rememberApplePayCardLink(current, 'Visa Debit', 'adib-card', 40);
  assert.equal(current[0].ambiguous, true, 'stays ambiguous until forgotten');
  assert.equal(links.linkedApplePayAccount({ accounts, applePayCardLinks: current }, 'Visa Debit'), null);
  assert.deepEqual(plan(state({ applePayCardLinks: current }), [capture(1, { card: 'Visa Debit' })]).postedIds, []);
  assert.equal(links.normalizeApplePayCardLinks(JSON.parse(JSON.stringify(current)))[0].ambiguous, true, 'survives persistence');
  const fresh = links.rememberApplePayCardLink(links.forgetApplePayCardLink(current, 'Visa Debit'), 'Visa Debit', 'adib-card', 50);
  assert.equal(fresh[0].ambiguous, undefined, 'forgetting starts over');
  assert.deepEqual(plan(state({ applePayCardLinks: fresh }), [capture(2, { card: 'Visa Debit' })]).postedIds.length, 1);
});

test('late bank rows ask unless the shop clearly differs; earlier Wallet taps do not block a habit', () => {
  const item = capture(1);
  const bank = (hours, title) => ({ id: `bank-${hours}`, type: 'expense', amountFils: 2500, accountId: 'adib-card', title,
    date: '2026-10-16', ts: item.observedAt - hours * 60 * MIN, source: 'sms', smsKey: 's' + (item.observedAt - hours * 60 * MIN) + '-2500',
    category: 'dining' });
  assert.deepEqual(plan(state({ transactions: [bank(5, 'FIXTURE COFFEE DXB')] }), [item]).postedIds, [],
    'a bank row hours earlier for the same shop asks');
  assert.deepEqual(plan(state({ transactions: [bank(5, 'Card purchase')] }), [item]).postedIds, [],
    'a bank row with no shop name asks');
  assert.deepEqual(plan(state({ transactions: [bank(5, 'CARREFOUR MALL')] }), [item]).postedIds, [item.id],
    'a clearly different shop is a different purchase');
  assert.deepEqual(plan(state({ transactions: [bank(80, 'FIXTURE COFFEE DXB')] }), [item]).postedIds, [item.id],
    'beyond three days it is a different purchase');
  const yesterday = { ...bank(24, 'Fixture Coffee'), smsKey: 'apple_pay_review_source_' + '9'.repeat(32), viaPush: true };
  assert.deepEqual(plan(state({ transactions: [yesterday] }), [item]).postedIds, [item.id],
    'yesterday\'s Apple Pay coffee is its own receipt');
  assert.equal(links.merchantsConflict('Fixture Coffee', 'FIXTURE COFFEE DXB'), false);
  assert.equal(links.merchantsConflict('Fixture Coffee', 'POS PURCHASE'), false);
  assert.equal(links.merchantsConflict('Fixture Coffee', 'CARREFOUR'), true);
});

test('drain: a late bank SMS hours after the Apple Pay row asks when the shop matches, posts when it clearly differs', async () => {
  const h = drainHarness({ initial: state(), wallet: [envelope(1, { at: Date.now() - 5 * 60 * MIN })] });
  await h.coordinator.drain();
  assert.equal(h.state.transactions.length, 1);
  const late = drainHarness({ initial: h.state, sms: [bankSms('7'.repeat(64), { smsTs: Date.now() - 2 * 60 * MIN })] });
  assert.equal((await late.coordinator.drain()).imported, 0);
  assert.equal(late.state.transactions.length, 1);
  assert.equal(late.state.reviewTray.pending.filter(item => item.attentionReason === 'possible-apple-pay-duplicate').length, 1);
  const other = drainHarness({ initial: late.state,
    sms: [bankSms('8'.repeat(64), { smsTs: Date.now() - 60 * MIN, merchant: 'CARREFOUR MALL OF THE EMIRATES' })] });
  assert.equal((await other.coordinator.drain()).imported, 1);
  assert.equal(other.state.transactions.length, 2);
});

test('drain: an alert without a flagged form still asks as an ordinary review, never posts', async () => {
  const h = drainHarness({ initial: state(), wallet: [envelope(1)] });
  await h.coordinator.drain();
  const bank = drainHarness({ initial: h.state, sms: [bankSms('9'.repeat(64))], recordPatch: { walletRepeatReview: () => null } });
  const result = await bank.coordinator.drain();
  assert.equal(result.imported, 0);
  assert.equal(bank.state.transactions.length, 1);
  assert.equal(bank.state.reviewTray.pending.length, 1, 'an ordinary review item asks');
  assert.deepEqual(bank.queues().sms, [], 'acknowledged behind the retained review, not held to expiry');
});

test('drain: a dry run that cannot settle asks for every candidate rather than posting', async () => {
  const h = drainHarness({ initial: state(), wallet: [envelope(1)] });
  await h.coordinator.drain();
  let calls = 0;
  const flaky = (...args) => { calls += 1; if (calls === 1) throw new Error('dry run failed'); return buildImportPlan(...args); };
  const bank = drainHarness({ initial: h.state, sms: [bankSms('6'.repeat(64))], plan: flaky });
  const result = await bank.coordinator.drain();
  assert.equal(result.imported, 0);
  assert.equal(bank.state.transactions.length, 1);
  assert.equal(bank.state.reviewTray.pending.filter(item => item.attentionReason === 'possible-apple-pay-duplicate').length, 1);
});

// ── One purchase seen twice: the bank's text and the Apple Pay tap ───────────
const sameCard = () => state({ applePayCardLinks: [{ cardOrPass: 'Apple Cash', accountId: 'adib-card', linkedAt: base }] });

test('drain: the bank text and the tap for one purchase are one row and nothing waits in Review', async () => {
  const tapAt = Date.now() - 20 * MIN;
  const h = drainHarness({ initial: sameCard(), sms: [bankSms('1'.repeat(64), { smsTs: tapAt + 15_000 })],
    wallet: [envelope(1, { at: tapAt })] });
  const result = await h.coordinator.drain();
  assert.equal(result.imported, 1, 'only the bank text is counted as added');
  assert.equal(result.reviews, 0);
  assert.equal(h.state.transactions.length, 1);
  const [row] = h.state.transactions;
  assert.equal(row.title, 'FIXTURE COFFEE DXB'); assert.equal(row.accountId, 'adib-card');
  assert.match(row.applePayReceiptKey, /^apple_pay_review_source_[a-f0-9]{32}$/);
  assert.equal(h.state.reviewTray.pending.length, 0);
  assert.ok(h.state.reviewTray.tombstones.some(entry => entry.sourceKey === row.applePayReceiptKey && entry.outcome === 'duplicate'));
  assert.deepEqual(h.queues(), { sms: [], wallet: [] }, 'both records are acknowledged behind the durable write');
  // The same tap delivered again (an ACK lost after the write) changes nothing.
  const again = drainHarness({ initial: h.state, wallet: [envelope(1, { at: tapAt })] });
  const replay = await again.coordinator.drain();
  assert.equal(replay.imported, 0); assert.equal(replay.reviews, 0);
  assert.equal(again.state.transactions.length, 1);
  assert.equal(again.state.reviewTray.pending.length, 0);
  assert.deepEqual(again.queues().wallet, []);
});

test('drain: the tap first, then its bank text under another shop name, is still one row', async () => {
  const tapAt = Date.now() - 20 * MIN;
  const h = drainHarness({ initial: sameCard(), wallet: [envelope(1, { at: tapAt })] });
  await h.coordinator.drain();
  assert.equal(h.state.transactions.length, 1);
  const smsId = '2'.repeat(64);
  const bank = drainHarness({ initial: h.state, sms: [bankSms(smsId, { smsTs: tapAt + 30_000, merchant: 'POS 4417 FXTR CFE' })] });
  const result = await bank.coordinator.drain();
  assert.equal(result.imported, 0); assert.equal(result.reviews, 0);
  assert.equal(bank.state.transactions.length, 1, 'no second row');
  const [row] = bank.state.transactions;
  assert.equal(row.title, 'Fixture Coffee', 'the name the person saw stays');
  assert.equal(row.smsKey, 'h' + smsId); assert.equal(row.walletBound, true);
  assert.equal(bank.state.reviewTray.pending.length, 0, 'nothing asks');
  assert.deepEqual(bank.queues().sms, []);
  // Read again later, the same text adds nothing.
  const reread = drainHarness({ initial: bank.state, sms: [bankSms(smsId, { smsTs: tapAt + 30_000, merchant: 'POS 4417 FXTR CFE' })] });
  assert.equal((await reread.coordinator.drain()).imported, 0);
  assert.equal(reread.state.transactions.length, 1);
});

test('drain: two purchases of the same amount on one card, minutes apart, are two rows and never three', async () => {
  const firstAt = Date.now() - 40 * MIN, secondAt = firstAt + 15 * MIN;
  const h = drainHarness({ initial: sameCard(),
    sms: [bankSms('3'.repeat(64), { smsTs: firstAt + 10_000 }), bankSms('4'.repeat(64), { smsTs: secondAt + 10_000 })],
    wallet: [envelope(1, { at: firstAt }), envelope(2, { at: secondAt })] });
  const result = await h.coordinator.drain();
  assert.equal(result.imported, 2); assert.equal(result.reviews, 0);
  assert.equal(h.state.transactions.length, 2);
  assert.equal(new Set(h.state.transactions.map(row => row.applePayReceiptKey)).size, 2, 'each text took its own tap');
  assert.equal(h.state.reviewTray.pending.length, 0);
  assert.deepEqual(h.queues(), { sms: [], wallet: [] });
});

test('drain: a tap whose bank text is on the same card but five minutes away still asks', async () => {
  const tapAt = Date.now() - 20 * MIN;
  const h = drainHarness({ initial: sameCard(), sms: [bankSms('5'.repeat(64), { smsTs: tapAt - 5 * MIN })],
    wallet: [envelope(1, { at: tapAt })] });
  const result = await h.coordinator.drain();
  assert.equal(result.imported, 1); assert.equal(result.reviews, 1);
  assert.equal(h.state.transactions.length, 1);
  assert.equal(h.state.transactions[0].applePayReceiptKey, undefined);
  assert.equal(h.state.reviewTray.pending.length, 1);
});

test('drain: yesterday\'s tap already has its bank text, so today\'s same purchase asks nothing', async () => {
  const DAY = 24 * 60 * MIN;
  const iso = at => require(path.join(build, 'format.js')).toISODate(new Date(at));
  const yesterday = Date.now() - DAY - 20 * MIN, today = Date.now() - 20 * MIN;
  // Yesterday: the tap was read first, then its text bound to that row.
  // The harness writes into the state it is given, so each branch gets a copy.
  const copy = value => JSON.parse(JSON.stringify(value));
  const first = drainHarness({ initial: sameCard(), wallet: [envelope(1, { at: yesterday })] });
  await first.coordinator.drain();
  const afterTap = copy(first.state);
  const bound = drainHarness({ initial: copy(afterTap),
    sms: [bankSms('a'.repeat(64), { smsTs: yesterday + 20_000, date: iso(yesterday), merchant: 'FIXTURE COFFEE DXB' })] });
  await bound.coordinator.drain();
  assert.equal(bound.state.transactions.length, 1);
  assert.equal(bound.state.transactions[0].walletBound, true);
  const afterText = copy(bound.state);
  // Today: same shop, same amount. The text posts, the tap takes it. No question.
  const next = drainHarness({ initial: copy(afterText),
    sms: [bankSms('b'.repeat(64), { smsTs: today + 15_000, date: iso(today), merchant: 'FIXTURE COFFEE DXB' })],
    wallet: [envelope(2, { at: today })] });
  const result = await next.coordinator.drain();
  assert.equal(result.imported, 1, 'today\'s text is not held back by yesterday\'s row');
  assert.equal(result.reviews, 0);
  assert.equal(next.state.transactions.length, 2, 'two purchases, two rows');
  assert.equal(next.state.reviewTray.pending.length, 0);
  assert.match(next.state.transactions.find(row => row.smsKey === 'h' + 'b'.repeat(64)).applePayReceiptKey, /^apple_pay_review_source_/);
  assert.deepEqual(next.queues(), { sms: [], wallet: [] });
  // A text for the same shop and amount ten minutes or less after a bound row
  // still asks: it may be that purchase's other alert.
  const near = drainHarness({ initial: copy(afterText),
    sms: [bankSms('c'.repeat(64), { smsTs: yesterday + 6 * MIN, date: iso(yesterday), merchant: 'FIXTURE COFFEE DXB' })] });
  const asked = await near.coordinator.drain();
  assert.equal(asked.imported, 0);
  assert.equal(near.state.transactions.length, 1);
  assert.equal(near.state.reviewTray.pending.filter(item => item.attentionReason === 'possible-apple-pay-duplicate').length, 1);
  // A bank-app NOTIFICATION hours after a bound row still asks: the row has
  // its text, not necessarily its notification, and banks re-post them.
  const pushed = drainHarness({ initial: copy(afterText), sms: [bankSms('e'.repeat(64),
    { smsTs: yesterday + 3 * 60 * MIN, date: iso(yesterday), merchant: 'FIXTURE COFFEE DXB', channel: 'push', sourceEventId: undefined })] });
  const notified = await pushed.coordinator.drain();
  assert.equal(notified.imported, 0);
  assert.equal(pushed.state.transactions.length, 1, 'no second row');
  assert.equal(pushed.state.reviewTray.pending.length, 1, 'it asks');
  // An unbound Wallet row from yesterday is still waiting for its text: the
  // same shop and amount within three days asks, as before.
  const waiting = drainHarness({ initial: copy(afterTap),
    sms: [bankSms('d'.repeat(64), { smsTs: today + 15_000, date: iso(today), merchant: 'FIXTURE COFFEE DXB' })] });
  assert.equal((await waiting.coordinator.drain()).imported, 0);
  assert.equal(waiting.state.reviewTray.pending.filter(item => item.attentionReason === 'possible-apple-pay-duplicate').length, 1);
});

test('drain: two bank texts naming different shops beside one tap both ask, and nothing is bound or posted', async () => {
  const tapAt = Date.now() - 20 * MIN;
  const h = drainHarness({ initial: sameCard(), wallet: [envelope(1, { at: tapAt })] });
  await h.coordinator.drain();
  const texts = drainHarness({ initial: h.state, sms: [
    bankSms('e'.repeat(64), { smsTs: tapAt + 20_000, merchant: 'NOON.COM' }),
    bankSms('f'.repeat(64), { smsTs: tapAt + 50_000, merchant: 'FIXTURE COFFEE DXB' })] });
  const result = await texts.coordinator.drain();
  assert.equal(result.imported, 0);
  assert.equal(texts.state.transactions.length, 1, 'the tap\'s row is untouched');
  assert.equal(texts.state.transactions[0].walletBound, undefined);
  assert.equal(texts.state.reviewTray.pending.filter(item => item.attentionReason === 'possible-apple-pay-duplicate').length, 2);
  assert.deepEqual(texts.queues().sms, []);
});

test('a tap merged into a bank-app notification keeps its mark when the bank text later rewrites that row', () => {
  const item = capture(1);
  const at = item.observedAt;
  const pushRow = { id: 'push-row', source: 'sms', viaPush: true, smsKey: `s${at + 10_000}-2500`, ts: at + 10_000,
    date: require(path.join(build, 'format.js')).toISODate(new Date(at)), amountFils: 2500, type: 'expense', title: 'FIXTURE COFFEE DXB',
    category: 'dining', accountId: 'adib-card', captureInstrument: { last4: '4417', kind: 'credit', bankIdentity: 'adib' } };
  const linked = sameCard();
  const merged = links.planLinkedApplePayPosts({ ...linked, transactions: [pushRow] }, [item], Date.now(), nextId);
  assert.deepEqual(merged.mergedIds, [item.id]);
  const marked = { ...pushRow, applePayReceiptKey: merged.receiptBindings[0].applePayReceiptKey };
  const text = { kind: 'transaction', type: 'expense', amountFils: 2500, currency: 'AED', merchant: 'FIXTURE COFFEE DXB',
    categoryGuess: 'dining', date: pushRow.date, smsTs: at + 25_000, channel: 'inbox', bankHint: 'ADIB',
    card: { kind: 'credit', last4: '4417' }, sourceEventId: '9'.repeat(64) };
  const plan = buildImportPlan([text], { ...linked, transactions: [marked], reviewTray: merged.reviewTray }, 0, new Date(at + 5 * MIN));
  assert.equal(plan.txCount, 0, 'the text is the notification\'s purchase, not a second row');
  const update = plan.batch.updates.find(entry => entry.id === 'push-row');
  assert.ok(update, 'the text rewrites the notification row');
  const rewritten = applyHealPatch(marked, update);
  assert.equal(rewritten.smsKey, 'h' + '9'.repeat(64));
  assert.equal(rewritten.applePayReceiptKey, marked.applePayReceiptKey, 'the receipt stays on the row');
  assert.deepEqual(links.planLinkedApplePayPosts({ ...linked, transactions: [rewritten], reviewTray: merged.reviewTray },
    [capture(2, { at: at + 60_000 })], Date.now(), nextId).mergedIds, [], 'so a second tap still cannot take it');
});
