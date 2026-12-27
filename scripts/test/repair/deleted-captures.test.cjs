'use strict';
// What a person deleted stays deleted when Wafra reads the inbox again by
// itself. After an update with a newer message reader, Android re-reads the
// last 14 days: an ordinary deleted payment, or a deleted card with its
// payments, used to come back. Only a full re-read the person asks for may
// bring them back, because that is how a card deleted by mistake is recovered.
// The same holds on the next phone, where Android gives the copied texts new
// numbers, and for what the person answered in Review.
//
// Real inbox reader, parser, planner, executor and reducer. Only the phone's
// own message store and permission are stood in for. Synthetic messages.
// Requires `bash scripts/test/build.sh`.
process.env.TZ = 'Asia/Dubai';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const path = require('node:path');
const test = require('node:test');
const exportBackup = require('./export-backup.cjs');
const load = require('./load-typescript.cjs');
const { loadStore } = require('../../perf/load-store.cjs');

const ROOT = path.resolve(__dirname, '../../..');
const BUILD = path.join(ROOT, 'scripts/test/build');
const built = (name) => require(path.join(BUILD, name));

// ── The phone's own parts: its message store and its key store ─────────────

let inbox = [];
let notifications = [];
const nativeStub = (name, value) => {
  const file = require.resolve(path.join(BUILD, name));
  require.cache[file] = { id: file, filename: file, loaded: true, exports: { __esModule: true, default: value }, children: [], paths: [] };
};
nativeStub('sms-reader.js', {
  getInboxSms: async (since, beforeDate, beforeId, max) => inbox
    .filter((row) => row.date >= since && (row.date < beforeDate || (row.date === beforeDate && row.id < beforeId)))
    .sort((a, b) => b.date - a.date || b.id - a.id).slice(0, max),
  getReceived: async () => [],
});
nativeStub('notification-reader.js', {
  isAvailable: () => true, isEnabled: () => true, clearCaptured: async () => true,
  getCaptured: async () => notifications.map((row) => ({ sourceClass: 'trusted-bank', appLabel: row.title, ...row })),
  ackCaptured: async (ids) => { notifications = notifications.filter((row) => !ids.includes(row.id)); return true; },
});
process.env.EXPO_PUBLIC_WAFRA_ANDROID_NOTIFICATION_CAPTURE_BETA = '1';
const expoCrypto = built('stub-expo-crypto.js');
expoCrypto.CryptoDigestAlgorithm = { SHA256: 'sha256' };
expoCrypto.digestStringAsync = async (_algorithm, data) => createHash('sha256').update(data, 'utf8').digest('hex');
built('stub-secure-store.js').__keychain.items.set('wafra.database.key.v1', 'a5'.repeat(32));
built('stub-react-native.js').Platform.OS = 'android';

const { store, reducer, build } = loadStore();
const autoImport = build('auto-import');
const { applyMaterializedImportBatch, materializeImportBatch } = build('ledger-import');
const { PARSER_VERSION, PARSER_BACKFILL_VERSION } = build('sms-parser');
const tray = build('alert-review-tray');
const { parsedTransactionReviewEvent } = build('parsed-review-event');
const { withoutRecordedReviews } = build('review-source-bindings');
const { createHistoryImportProgress, normalizeHistoryImportProgress } = build('history-import');
const { DELETED_ACCOUNT_LIMIT, DELETED_ALERT_LIMIT, forgetDeletedCaptures, normalizeDeletedCaptures, rememberDeletedCaptures } = build('deleted-captures');
const { inboxNamesFor } = build('inbox-names');

const relay = { isRelayPlatform: () => false, getRelayConfig: async () => null, getBackgroundRelayConfig: async () => null,
  syncRelay: async () => { throw new Error('unexpected relay'); } };
const capture = load(path.join(ROOT, 'src/lib/capture.ts'), {
  '@/lib/auto-import': { ...autoImport, hasSmsPermission: async () => true, isSmsScanningAvailable: () => true },
  '@/lib/background-relay-storage': {}, '@/lib/relay': relay, '@/lib/sms-parser': { PARSER_VERSION, PARSER_BACKFILL_VERSION },
  '@/lib/review-source-bindings': build('review-source-bindings'),
});
const { createCaptureExecutor } = load(path.join(ROOT, 'src/lib/capture-executor.ts'), {
  '@/lib/auto-import': autoImport, '@/lib/capture': capture, '@/lib/relay': relay,
  '@/lib/capture-trace': { captureTrace() {}, captureTraceEnabled: () => false },
});

// ── A person's Android phone ───────────────────────────────────────────────

const NOW = Date.now();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const AED = { schemaVersion: 2, currency: 'AED', exponent: 2 };
const dmy = (at) => {
  const day = new Date(at);
  return `${String(day.getDate()).padStart(2, '0')}/${String(day.getMonth() + 1).padStart(2, '0')}/${day.getFullYear()}`;
};

let serial = 0;
const makeId = (prefix) => `${prefix}-${NOW}-${++serial}-${100_000 + serial}`;

function phone(messages) {
  inbox = messages.map(([id, address, body, date]) => ({ id, address, body, date }));
  notifications = [];
  let state = reducer({ hydrated: false, transactions: [], accounts: [] }, { type: 'hydrate', state: {
    onboarded: true, language: 'en', marketId: 'AE', country: 'AE', ledgerMoney: AED, parserVersion: 999, recentRereadParserVersion: 999,
  } });
  const act = (action) => { state = reducer(state, action); return state; };
  const importBatch = (input) => {
    const batch = materializeImportBatch(input, state, makeId);
    act({ type: 'importBatch', ...batch });
    return { ids: batch.transactions.map((row) => row.id), durable: Promise.resolve() };
  };
  const executor = createCaptureExecutor({ ledger: {
    getState: () => state, getStateGeneration: () => 0, ensureDurable: async () => {}, setMarket: () => true, importBatch,
    stageReviewAlerts: (items, _qualifications, _bindings, mode) => {
      const batch = tray.admitPreparedReviewAlerts(state.reviewTray ?? tray.emptyAlertReviewTray(), items, Date.now(), mode);
      act({ type: 'setReviewTray', reviewTray: batch.state });
      return { admitted: batch.outcomes.filter((value) => value === 'admitted').length, durable: Promise.resolve(),
        retention: () => tray.reviewRetentionReceipts(state.reviewTray, items, Date.now()) };
    },
  } });
  return {
    act,
    get state() { return state; },
    set state(next) { state = next; },
    receive: (...rows) => { inbox.push(...rows.map(([id, address, body, date]) => ({ id, address, body, date }))); },
    notify: (row) => { notifications.push(row); },
    /** Opening the app or pulling to refresh: only what is new since last time. */
    refresh: () => executor.execute('routine'),
    /** The first refresh after installing a version with a newer message reader. */
    refreshAfterUpdate: () => {
      state = { ...state, recentRereadParserVersion: PARSER_VERSION - 1 };
      return executor.execute('routine');
    },
    /** Import, "Read my messages": the full re-read the person asks for (import-sms.tsx). */
    readWholeInboxOnRequest: async () => {
      const scan = await autoImport.scanInbox(0, state.merchantOverrides, undefined, undefined, { inboxNames: inboxNamesFor(state) });
      importBatch({ ...autoImport.buildImportPlan(scan.parsed, state, scan.newestTs, new Date(), scan.declined).batch, parserRereadComplete: true });
    },
  };
}

const rows = (state) => state.transactions.map((row) => `${row.type} ${row.amountFils} ${row.title}`).sort();
const row = (state, title) => {
  const found = state.transactions.filter((item) => item.title === title);
  assert.equal(found.length, 1, `one row called ${title}: ${JSON.stringify(rows(state))}`);
  return found[0];
};

const GROCERIES = [5, 'ADCB', 'Purchase of AED 50.00 at CARREFOUR with Debit Card ending 1234', NOW - 3 * DAY];
const COFFEE = [6, 'ADCB', 'Purchase of AED 18.00 at COSTA COFFEE with Debit Card ending 1234', NOW - 2 * DAY];
const CARD_PURCHASE = [1, 'EmiratesNBD', 'Purchase of AED 45.00 with Credit Card ending 4821 at CARREFOUR, DUBAI. Avl Cr. Limit is AED 9,955.00', NOW - 6 * DAY];
const CARD_STATEMENT = [2, 'EmiratesNBD', `Your Credit Card ending 4821 mini statement: Statement Date ${dmy(NOW - 5 * DAY)}. ` +
  `Total amount due AED 1,250.00. Minimum due AED 62.50. Due date ${dmy(NOW + 20 * DAY)}.`, NOW - 5 * DAY];
const CARD_PAYMENT_RECEIVED = [3, 'EmiratesNBD', 'Payment of AED 1,000.00 received towards your Credit Card ending 4821. Thank you.', NOW - 4 * DAY];
const CARD_PAYMENT_DEBITED = [4, 'EmiratesNBD',
  'AED 1,000.00 has been debited from your account XXXX9901 towards payment of Credit Card ending 4821.', NOW - 4 * DAY + 60_000];

test('a deleted payment stays deleted when Wafra reads the last 14 days again after an update', async () => {
  const mine = phone([GROCERIES, COFFEE]);
  await mine.refresh();
  assert.deepEqual(rows(mine.state), ['expense 1800 Costa Coffee', 'expense 5000 Carrefour']);

  mine.act({ type: 'deleteTransaction', id: row(mine.state, 'Carrefour').id });
  await mine.refreshAfterUpdate();
  assert.equal(mine.state.recentRereadParserVersion ?? 0, PARSER_VERSION, 'the re-read ran to its end');
  assert.deepEqual(rows(mine.state), ['expense 1800 Costa Coffee']);
});

test('a deleted card stays deleted: not its payments, its statement or its bill payment bring it back', async () => {
  const mine = phone([CARD_PURCHASE, CARD_STATEMENT, CARD_PAYMENT_RECEIVED, CARD_PAYMENT_DEBITED, GROCERIES]);
  await mine.refresh();
  const card = mine.state.accounts.find((account) => account.last4 === '4821');
  assert.ok(card, 'the card was found in its alerts');
  assert.equal(mine.state.cardDues.length, 1);

  mine.act({ type: 'deleteAccount', id: card.id });
  assert.deepEqual(rows(mine.state), ['expense 5000 Carrefour']);
  await mine.refreshAfterUpdate();
  assert.deepEqual(rows(mine.state), ['expense 5000 Carrefour']);
  assert.deepEqual(mine.state.accounts.filter((account) => account.last4 === '4821'), []);
  assert.deepEqual(mine.state.cardDues, []);
});

test('a deleted card payment stays deleted although its bank wrote about both sides of it', async () => {
  const mine = phone([CARD_PURCHASE, CARD_PAYMENT_RECEIVED, CARD_PAYMENT_DEBITED]);
  await mine.refresh();
  const paid = mine.state.transactions.filter((item) => item.isTransfer);
  assert.equal(paid.length, 1, 'two alerts, one card payment');

  mine.act({ type: 'deleteTransaction', id: paid[0].id });
  await mine.refreshAfterUpdate();
  assert.deepEqual(rows(mine.state), ['expense 4500 Carrefour']);
});

test('the full re-read a person asks for still brings a deleted card back', async () => {
  const mine = phone([CARD_PURCHASE, CARD_STATEMENT, CARD_PAYMENT_RECEIVED, CARD_PAYMENT_DEBITED, GROCERIES]);
  await mine.refresh();
  const before = rows(mine.state);
  mine.act({ type: 'deleteAccount', id: mine.state.accounts.find((account) => account.last4 === '4821').id });
  await mine.readWholeInboxOnRequest();
  assert.deepEqual(rows(mine.state), before);
  assert.equal(mine.state.accounts.filter((account) => account.last4 === '4821').length, 1);
  assert.equal(mine.state.cardDues.length, 1);
});

test('what a full re-read brings back is off the list, so the next update leaves it alone', async () => {
  const mine = phone([CARD_PURCHASE, CARD_STATEMENT, CARD_PAYMENT_RECEIVED, CARD_PAYMENT_DEBITED, GROCERIES]);
  await mine.refresh();
  const before = rows(mine.state);
  mine.act({ type: 'deleteAccount', id: mine.state.accounts.find((account) => account.last4 === '4821').id });
  mine.act({ type: 'deleteTransaction', id: row(mine.state, 'Carrefour').id });
  assert.ok(mine.state.deletedCaptures, 'premise: the list holds what was deleted');
  await mine.readWholeInboxOnRequest();
  assert.deepEqual(rows(mine.state), before);
  assert.equal(mine.state.deletedCaptures, undefined);
  await mine.refreshAfterUpdate();
  assert.deepEqual(rows(mine.state), before);
});

test('a new payment at the same shop for the same amount is never held back', async () => {
  const mine = phone([GROCERIES]);
  await mine.refresh();
  mine.act({ type: 'deleteTransaction', id: row(mine.state, 'Carrefour').id });
  const [, bank, text, at] = GROCERIES;
  // Twenty seconds later, an hour ago, and one the bank sent in the very same
  // millisecond: only the message that was deleted is left out.
  mine.receive([50, bank, text, at + 20_000], [51, bank, text, NOW - HOUR], [52, bank, text, at]);
  await mine.refreshAfterUpdate();
  assert.deepEqual(mine.state.transactions.map((item) => item.smsKey).sort(),
    [`ha50t${at + 20_000}`, `ha51t${NOW - HOUR}`, `ha52t${at}`]);
  assert.deepEqual(rows(mine.state), Array(3).fill('expense 5000 Carrefour'));
});

test('one payment told by a notification and a text is deleted as one', async () => {
  const mine = phone([]);
  mine.notify({ id: 'notification-row-0001', pkg: 'com.adcb.nexgen', title: 'ADCB', text: GROCERIES[2], ts: GROCERIES[3] - 2_000 });
  await mine.refresh();
  mine.receive(GROCERIES);
  await mine.refresh();
  mine.act({ type: 'deleteTransaction', id: row(mine.state, 'Carrefour').id });
  await mine.refreshAfterUpdate();
  assert.deepEqual(rows(mine.state), []);
});

test('the bank\'s text about a payment deleted a moment ago is asked about, not added', async () => {
  const mine = phone([]);
  mine.notify({ id: 'notification-row-0001', pkg: 'com.adcb.nexgen', title: 'ADCB', text: GROCERIES[2], ts: GROCERIES[3] - 2_000 });
  await mine.refresh();
  mine.act({ type: 'deleteTransaction', id: row(mine.state, 'Carrefour').id });
  const [id, bank, text, at] = GROCERIES;
  mine.receive([id, bank, text, at + 40_000]);
  await mine.refresh();
  assert.deepEqual([rows(mine.state), questions(mine)], [[], ['Carrefour']]);
  // Another amount, and the same one an hour later, are payments of their own.
  mine.receive([60, bank, text.replace('50.00', '51.00'), at + 50_000], [61, bank, text, at + HOUR]);
  await mine.refresh();
  assert.deepEqual([rows(mine.state), questions(mine)], [['expense 5000 Carrefour', 'expense 5100 Carrefour'], ['Carrefour']]);
});

/** A British phone, and PayPal's notice of a payment that the bank has not booked yet. */
const paidByPayPal = async (t, noticeAt) => {
  const markets = build('markets'); const { setActiveCountry } = build('country');
  const live = (marketId, country, currency) => { markets.setActiveMarket(marketId); markets.setLedgerCurrency(currency, 2); setActiveCountry(country); };
  t.after(() => live('AE', 'AE', 'AED'));
  const mine = phone([]);
  mine.state = { ...mine.state, marketId: 'ZZ', country: 'GB', ledgerMoney: { schemaVersion: 2, currency: 'GBP', exponent: 2 } };
  live('ZZ', 'GB', 'GBP');
  mine.notify({ id: 'notification-row-0002', pkg: 'com.paypal.android.p2pmobile', sourceClass: 'financial-candidate', title: 'PayPal', text: 'You paid £23.40 to Tesco', ts: noticeAt });
  await mine.refresh();
  assert.equal(row(mine.state, 'Tesco').unbooked, true, 'premise: the bank has not booked it yet');
  return mine;
};
const BOOKED = [90, 'BARCLAYS', `Barclays: You paid £23.40 to PAYPAL on ${dmy(NOW - HOUR)} with card ending 1234.`, NOW - HOUR];

test('"Remove" on a payment that asks to be checked keeps every message about it away', async (t) => {
  const mine = await paidByPayPal(t, NOW - 2 * DAY);
  mine.receive(BOOKED);
  await mine.refresh();
  const added = row(mine.state, 'Tesco');
  assert.ok(added.bestEffort, 'premise: it asks to be checked');
  assert.equal(added.absorbedSmsKeys?.length, 1, 'premise: the notice and the booking are one row');
  mine.act({ type: 'resolveBestEffort', id: added.id, outcome: 'undo' });
  await mine.refreshAfterUpdate();
  assert.deepEqual([rows(mine.state), questions(mine)], [[], []]);
});

test('what the bank books days after its PayPal notice was deleted is asked about for a week', async (t) => {
  const deletedThenBooked = async (noticeAt) => {
    const mine = await paidByPayPal(t, noticeAt);
    mine.act({ type: 'deleteTransaction', id: row(mine.state, 'Tesco').id });
    mine.receive(BOOKED);
    await mine.refresh();
    return [mine.state.transactions.length, questions(mine).length];
  };
  assert.deepEqual(await deletedThenBooked(NOW - 2 * DAY), [0, 1]);
  assert.deepEqual(await deletedThenBooked(NOW - 8 * DAY), [1, 0], 'later than that it is another payment');
});

test('a transfer row that took in the bank\'s second message is deleted with both', async () => {
  const at = NOW - 2 * DAY;
  const mine = phone([]);
  mine.state = { ...mine.state, accounts: [{ id: 'fab', name: 'FAB Account •0002', kind: 'bank', last4: '0002', bankName: 'FAB', color: '#000000', openingFils: 0 }] };
  mine.receive(
    [6, 'FAB', `Dear Customer, your funds transfer request of AED 280.00 to IBAN/Account/Card XXXX9426 has been processed successfully from your account/card XXXX0002 on ${dmy(at)}`, at],
    [7, 'FAB', `Outward Remittance Debit\nAccount XXXX0002\nAED 280.00\nValue Date ${dmy(at)}\nAvailable Balance AED 2,484.48`, at + 1_500],
  );
  await mine.refresh();
  assert.equal(mine.state.transactions.length, 1, `premise: one row for both messages: ${JSON.stringify(rows(mine.state))}`);
  assert.equal(mine.state.transactions[0].absorbedSmsKeys?.length, 1, 'premise: the row keeps the second message\'s identity');
  mine.act({ type: 'deleteTransaction', id: mine.state.transactions[0].id });
  await mine.refreshAfterUpdate();
  assert.deepEqual(rows(mine.state), []);
});

test('a payment typed in by hand is deleted with the message that told of it', async () => {
  const mine = phone([GROCERIES]);
  mine.act({ type: 'addTransaction', transaction: { id: 'typed', source: 'manual', type: 'expense', amountFils: 5000, category: 'groceries',
    accountId: 'cash', title: 'Weekly shop', date: built('format.js').toISODate(new Date(GROCERIES[3])) } });
  await mine.refresh();
  assert.deepEqual(rows(mine.state), ['expense 5000 Weekly shop'], 'asked, not added beside it');
  const [question] = mine.state.reviewTray.pending;
  assert.equal(question.attentionReason, 'possible-same-payment');
  mine.act({ type: 'setReviewTray', recordedPayment: build('review-promotion').recordedPaymentBinding(mine.state, question.id),
    reviewTray: tray.resolveReviewAlert(mine.state.reviewTray, question.id, 'duplicate', Date.now()) });
  await mine.refreshAfterUpdate();
  assert.deepEqual(rows(mine.state), ['expense 5000 Weekly shop']);
  mine.act({ type: 'deleteTransaction', id: 'typed' });
  await mine.refreshAfterUpdate();
  assert.deepEqual(rows(mine.state), []);
});

test('an import the person undid stays undone', async () => {
  const mine = phone([GROCERIES, COFFEE]);
  await mine.refresh();
  mine.act({ type: 'undoBatch', ids: mine.state.transactions.map((item) => item.id) });
  await mine.refreshAfterUpdate();
  assert.deepEqual(rows(mine.state), []);
});

test('a newer alert may create a deleted card again, but not the payments deleted with it', async () => {
  const mine = phone([CARD_PURCHASE]);
  await mine.refresh();
  mine.act({ type: 'deleteAccount', id: mine.state.accounts.find((account) => account.last4 === '4821').id });
  // The person's clock said "deleted" before this one arrived.
  mine.receive([70, 'EmiratesNBD', CARD_PURCHASE[2].replace('45.00', '12.00').replace('CARREFOUR', 'SPINNEYS'), Date.now() + 1_000]);
  await mine.refreshAfterUpdate();
  assert.deepEqual(rows(mine.state), ['expense 1200 Spinneys']);
  assert.equal(mine.state.accounts.filter((account) => account.last4 === '4821').length, 1);
});

test('a statement that names no card does not land on the card that is left', async () => {
  const cards = ['1111', '2222'].map((last4) => ({ id: `card-${last4}`, name: `ADCB Card •${last4}`, kind: 'card', cardType: 'credit',
    last4, bankName: 'ADCB', color: '#000000', openingFils: 0 }));
  const statement = [80, 'ADCB', `Your ADCB credit card statement is ready. Total due AED 714.74, minimum due AED 100.00, due on ${dmy(NOW + 20 * DAY)}.`, NOW - DAY];
  const deletedOne = phone([statement]);
  deletedOne.state = { ...deletedOne.state, accounts: cards };
  deletedOne.act({ type: 'deleteAccount', id: 'card-2222' });
  await deletedOne.refreshAfterUpdate();
  assert.deepEqual(deletedOne.state.cardDues, []);

  const onlyOne = phone([statement]);
  onlyOne.state = { ...onlyOne.state, accounts: cards.slice(0, 1) };
  await onlyOne.refreshAfterUpdate();
  assert.equal(onlyOne.state.cardDues.length, 1, 'with one card and nothing deleted it still does');
});

test('a row saved by an older version, which knew its message by time and amount, stays deleted too', async () => {
  const mine = phone([GROCERIES]);
  await mine.refresh();
  mine.state = { ...mine.state, transactions: mine.state.transactions.map((item) => ({ ...item, smsKey: `s${item.ts}-${item.amountFils}` })) };
  mine.act({ type: 'deleteTransaction', id: row(mine.state, 'Carrefour').id });
  await mine.refreshAfterUpdate();
  assert.deepEqual(rows(mine.state), []);
});

test('a message whose payment was deleted is not offered in Review instead', () => {
  const at = NOW - DAY;
  const ask = (id) => ({ kind: 'unreadable', sourceKey: `android_message_review_source_a${id}`, observedAt: at });
  assert.deepEqual(withoutRecordedReviews([ask(5), ask(6)], [], { [`ha5t${at}`]: NOW }).map((item) => item.sourceKey),
    ['android_message_review_source_a6']);
  assert.equal(withoutRecordedReviews([ask(5), ask(6)], []).length, 2);
  assert.deepEqual(withoutRecordedReviews([ask(5), ask(6)], [{ id: 'typed', absorbedSmsKeys: [`ha5t${at}`] }]).map((item) => item.sourceKey),
    ['android_message_review_source_a6'], 'nor one a payment typed in by hand remembers');
});

test('a payment added again by hand from Review is off the list', async () => {
  const mine = phone([GROCERIES]);
  await mine.refresh();
  const deleted = row(mine.state, 'Carrefour');
  mine.act({ type: 'deleteTransaction', id: deleted.id });
  assert.deepEqual(Object.keys(mine.state.deletedCaptures.alerts), [deleted.smsKey]);
  mine.act({ type: 'addTransaction', transaction: { ...deleted, id: 'added-again' } });
  assert.equal(mine.state.deletedCaptures, undefined);
});

test('a closed app takes a returned payment off the list as well', async () => {
  // android-live-background.ts saves through this step alone, without the store's reducer.
  const mine = phone([GROCERIES]);
  await mine.refresh();
  mine.act({ type: 'deleteTransaction', id: row(mine.state, 'Carrefour').id });
  const scan = await autoImport.scanInbox(0, {});
  const batch = materializeImportBatch(autoImport.buildImportPlan(scan.parsed, mine.state, scan.newestTs).batch, mine.state, makeId);
  const saved = applyMaterializedImportBatch(mine.state, batch);
  assert.deepEqual(rows(saved), ['expense 5000 Carrefour']);
  assert.equal(saved.deletedCaptures, undefined);
});

// ── The same messages on another phone ─────────────────────────────────────

/** Texts copied to a new phone keep their time, to the millisecond. Their numbers are the new phone's own. */
const renumbered = (messages, number = (id) => id + 1_000) => messages.map(([id, ...rest]) => [number(id), ...rest]);
/** A file of 1.0.8 says nothing of what was answered in Review, nor of what was deleted. */
const of108 = ({ reviewAnswers: _answers, deletedCaptures: _deleted, ...data }) => data;
/** The file `mine` saves now, restored on a phone that holds these texts. */
const restoredOn = (mine, messages, change = (data) => data) => {
  const file = JSON.parse(exportBackup(mine.state));
  const restored = store.parseBackupForRestore(JSON.stringify({ ...file, data: change(file.data) }));
  assert.ok(restored, 'the file restores');
  const next = phone(messages);
  next.act({ type: 'restore', state: { ...restored, reviewTray: next.state.reviewTray } });
  return next;
};
/** A question an older version left in Review about a text this version can read. */
const askedByOlderVersion = async (mine, id) => {
  const [text] = (await autoImport.scanInbox(0, {})).parsed.filter((item) => item.sourceEventId === `a${id}`);
  const question = tray.prepareUniversalReviewAlert({ id: `asked_by_an_older_version_${id}`, sourceKey: `android_message_review_source_a${id}`,
    observedAt: text.smsTs, channel: 'inbox', parserVersion: PARSER_VERSION - 1, event: parsedTransactionReviewEvent(text) });
  mine.act({ type: 'setReviewTray', reviewTray: tray.admitPreparedReviewAlerts(mine.state.reviewTray, [question], Date.now()).state });
  return question.id;
};
const answer = (mine, id, outcome) => mine.act({ type: 'setReviewTray', reviewTray: tray.resolveReviewAlert(mine.state.reviewTray, id, outcome, Date.now()) });
const questions = (mine) => mine.state.reviewTray.pending.map((item) => item.event.merchant.value).sort();
const KEEPS_ORDER = (id) => id + 1_000;
const TURNS_ORDER = (id) => 2_000 - id;

test('a new phone numbers the same texts anew, and no payment is added a second time', async () => {
  const texts = [CARD_PURCHASE, CARD_STATEMENT, CARD_PAYMENT_RECEIVED, CARD_PAYMENT_DEBITED, GROCERIES, COFFEE];
  for (const number of [KEEPS_ORDER, TURNS_ORDER]) {
    const mine = phone(texts);
    await mine.refresh();
    // The person knew better than the bank: 23.00, with the tip.
    mine.act({ type: 'editTransaction', id: row(mine.state, 'Costa Coffee').id, patch: { amountFils: 2_300 } });
    const before = rows(mine.state);
    assert.equal(before.length, 4);
    const next = restoredOn(mine, renumbered(texts, number));
    await next.refreshAfterUpdate();
    assert.deepEqual(rows(next.state), before, 'read again by Wafra itself');
    assert.equal(next.state.cardDues.length, 1);
    await next.readWholeInboxOnRequest();
    assert.deepEqual(rows(next.state), before, 'read again because the person asked');
    const open = (whose) => whose.state.reviewTray.pending.map((item) => item.event.family);
    assert.deepEqual(open(next), open(mine), 'nothing is asked that was not an open question on the old phone');
    next.receive([9_000, 'ADCB', GROCERIES[2], NOW - HOUR]);
    await next.refresh();
    assert.equal(next.state.transactions.length, before.length + 1, 'a new payment is still a new payment');
  }
});

test('what was deleted or undone stays away on the new phone, and its twin of the same millisecond stays', async () => {
  const [, bank, text, at] = GROCERIES;
  const texts = [GROCERIES, [52, bank, text, at], COFFEE];
  const mine = phone(texts);
  await mine.refresh();
  mine.act({ type: 'deleteTransaction', id: mine.state.transactions.find((item) => item.smsKey === `ha5t${at}`).id });
  mine.act({ type: 'deleteTransaction', id: row(mine.state, 'Costa Coffee').id });
  // A row Wafra had added by itself and the person undid is remembered in a list of its own.
  mine.state = { ...mine.state, deletedCaptures: { ...mine.state.deletedCaptures, alerts: { [`ha5t${at}`]: NOW } }, bestEffortUndone: [`ha6t${COFFEE[3]}`] };
  for (const number of [KEEPS_ORDER, TURNS_ORDER]) {
    const next = restoredOn(mine, renumbered(texts, number));
    await next.refreshAfterUpdate();
    assert.deepEqual(rows(next.state), ['expense 5000 Carrefour']);
  }
});

test('a message answered "Not a transaction" stays answered on this phone and on the next one', async () => {
  const texts = [GROCERIES, COFFEE];
  for (const number of [(id) => id, KEEPS_ORDER]) {
    const mine = phone(texts);
    answer(mine, await askedByOlderVersion(mine, 6), 'dismissed');
    await mine.refresh();
    assert.deepEqual(rows(mine.state), ['expense 5000 Carrefour'], 'premise: the answer holds here');
    const next = restoredOn(mine, renumbered(texts, number));
    await next.refreshAfterUpdate();
    assert.deepEqual(rows(next.state), ['expense 5000 Carrefour']);
    await next.readWholeInboxOnRequest();
    assert.deepEqual(rows(next.state), ['expense 5000 Carrefour'], 'also when the person asks for all of it');
    assert.deepEqual(questions(next), [], 'and it is not asked again');
    assert.equal(Object.hasOwn(next.state, 'reviewAnswers'), false, 'the answers are in Review, not beside it');
  }
});

test('a file from 1.0.8 says nothing of the answers: what it has no payment for is asked, not added', async () => {
  for (const number of [(id) => id, KEEPS_ORDER]) {
    const texts = [GROCERIES, COFFEE];
    const mine = phone(texts);
    answer(mine, await askedByOlderVersion(mine, 6), 'dismissed');
    await mine.refresh();
    const next = restoredOn(mine, renumbered(texts, number), of108);
    next.receive([9_000, 'ADCB', GROCERIES[2].replace('50.00', '7.00'), NOW - HOUR]);
    await next.refreshAfterUpdate();
    assert.deepEqual(rows(next.state), ['expense 5000 Carrefour', 'expense 700 Carrefour'], 'what came after the file is added as ever');
    assert.deepEqual(questions(next), ['Costa Coffee']);
    assert.equal(next.state.accounts.length, 1);
    assert.equal(next.state.recentRereadParserVersion, PARSER_VERSION, 'the re-read ran to its end');

    await next.refreshAfterUpdate();
    assert.deepEqual(questions(next), ['Costa Coffee'], 'the next update asks no second time');
    const later = restoredOn(next, inbox.map((item) => [item.id, item.address, item.body, item.date]));
    await later.refreshAfterUpdate();
    assert.deepEqual([rows(later.state).length, questions(later)], [2, ['Costa Coffee']], 'nor does a file made of it take the doubt away');
    answer(next, next.state.reviewTray.pending[0].id, 'dismissed');
    await next.refreshAfterUpdate();
    assert.deepEqual([rows(next.state).length, questions(next)], [2, []]);
    await next.readWholeInboxOnRequest();
    assert.equal(next.state.transactions.length, 2);
  }
});

test('more questions than Review can hold wait for room; none is added or lost', async () => {
  const mine = phone([GROCERIES, [90, 'ADCB', GROCERIES[2].replace('50.00', '7.00'), NOW - HOUR]]);
  await mine.refresh();
  const more = Array.from({ length: 55 }, (_, index) => [100 + index, 'ADCB',
    `Purchase of AED ${100 + index}.00 at SHOP ${index} with Debit Card ending 1234`, NOW - 2 * DAY - index * 600_000]);
  const next = restoredOn(mine, [GROCERIES, ...more], of108);
  await next.refreshAfterUpdate();
  assert.equal(next.state.reviewTray.pending.length, 50);
  assert.equal(next.state.transactions.length, 2);
  assert.equal(next.state.recentRereadParserVersion, PARSER_VERSION - 1, 'the re-read is not over');
  for (const item of next.state.reviewTray.pending.slice()) answer(next, item.id, 'dismissed');
  await next.refresh();
  assert.equal(next.state.reviewTray.pending.length, 5, 'the others, now that there is room');
  assert.equal(next.state.transactions.length, 2);
  assert.equal(next.state.recentRereadParserVersion, PARSER_VERSION);
});

test('two payments of one millisecond stay two; a text the ledger never had is not taken for one it lost', async () => {
  const at = NOW - 2 * DAY;
  const shop = (id, name, amount = '25.00', card = '1234') => [id, 'ADCB', `Purchase of AED ${amount} at ${name} with Debit Card ending ${card}`, at];
  const texts = [shop(60, 'STORE ONE'), shop(61, 'STORE TWO')];
  for (const number of [(id) => id, KEEPS_ORDER, TURNS_ORDER]) {
    const mine = phone(texts);
    await mine.refresh();
    const next = restoredOn(mine, renumbered(texts, number));
    await next.refreshAfterUpdate();
    await next.readWholeInboxOnRequest();
    assert.deepEqual(rows(next.state), ['expense 2500 Store One', 'expense 2500 Store Two']);
  }
  // STORE ONE's text is gone from the inbox. Another of that millisecond is not it: another amount, another card.
  for (const other of [shop(1_060, 'STORE ONE', '70.00'), shop(1_060, 'STORE ONE', '25.00', '9876')]) {
    const mine = phone(texts.slice(0, 1));
    await mine.refresh();
    const next = restoredOn(mine, [other]);
    await next.refreshAfterUpdate();
    assert.equal(next.state.transactions.length, 2, other[2]);
  }
});

test('a restore keeps the answers that still stand, and closes the questions the file answers', async () => {
  // This phone: the coffee was added from Review after the file was made. That row goes with the restore, so its "Added" must too.
  const mine = phone([GROCERIES, COFFEE]);
  const id = await askedByOlderVersion(mine, 6);
  mine.state = { ...mine.state, transactions: [] };
  const file = { state: mine.state };
  answer(mine, id, 'added');
  const review = mine.state.reviewTray;
  const same = restoredOn(file, [GROCERIES, COFFEE]);
  assert.deepEqual(same.act({ type: 'restore', state: { ...store.parseBackupForRestore(exportBackup(file.state)), reviewTray: review } })
    .reviewTray.tombstones, []);
  await same.refreshAfterUpdate();
  assert.deepEqual(rows(same.state), ['expense 1800 Costa Coffee', 'expense 5000 Carrefour']);

  // A new phone read its inbox and asked before the file was restored. The file has that payment.
  const old = phone([GROCERIES, COFFEE]);
  await old.refresh();
  const saved = store.parseBackupForRestore(exportBackup(old.state));
  const next = phone(renumbered([GROCERIES, COFFEE]));
  await askedByOlderVersion(next, 1_006);
  next.act({ type: 'restore', state: { ...saved, reviewTray: next.state.reviewTray } });
  assert.deepEqual(questions(next), []);
  await next.refreshAfterUpdate();
  assert.deepEqual(rows(next.state), ['expense 1800 Costa Coffee', 'expense 5000 Carrefour']);
  assert.deepEqual(questions(next), []);
});

test('"Already recorded", said after the file was made, stands while the file has that payment; a failed erase changes nothing', async () => {
  const mine = phone([GROCERIES, COFFEE]);
  mine.act({ type: 'addTransaction', transaction: { id: 'typed', type: 'expense', amountFils: 1_800, title: 'Coffee with Sam', category: 'dining',
    accountId: 'cash', date: '2026-01-01', source: 'manual' } });
  const older = store.parseBackupForRestore(exportBackup(mine.state));
  answer(mine, await askedByOlderVersion(mine, 6), 'duplicate');
  mine.state = { ...mine.state, transactions: mine.state.transactions.map((item) => ({ ...item, absorbedSmsKeys: [`ha6t${COFFEE[3]}`] })) };
  const before = mine.state;
  mine.act({ type: 'restore', state: { ...older, reviewTray: before.reviewTray } });
  assert.equal(mine.state.transactions[0].absorbedSmsKeys, undefined, 'premise: the file was made before the answer');
  assert.deepEqual(mine.state.reviewTray.tombstones.map((entry) => entry.outcome), ['duplicate']);

  // The answer outlives its payment here: that is Review's business, and an erase that fails puts everything back as it was.
  mine.state = { ...before, transactions: [] };
  const { reviewTray } = mine.state;
  mine.act({ type: 'clearAll' });
  mine.act({ type: 'restore', state: { ...before, transactions: [] } });
  assert.deepEqual(mine.state.reviewTray, reviewTray);
});

test('damaged answers in a file are dropped, and are never why it is refused', async () => {
  const mine = phone([GROCERIES, COFFEE]);
  answer(mine, await askedByOlderVersion(mine, 6), 'dismissed');
  await mine.refresh();
  const kept = (reviewAnswers) => restoredOn(mine, [GROCERIES, COFFEE], (data) => ({ ...data, reviewAnswers })).state.reviewTray.tombstones.map((entry) => entry.outcome);
  const [good] = JSON.parse(exportBackup(mine.state)).data.reviewAnswers;
  assert.deepEqual(kept([good]), ['dismissed']);
  for (const damaged of [null, 'x', 7, {}, [null, 'x', { ...good, sourceKey: 'Purchase of AED 18.00' }, { ...good, outcome: 'evicted' }, { ...good, expiresAt: 'never' }]]) {
    assert.deepEqual(kept(damaged), [], JSON.stringify(damaged));
  }
});

// ── Bills, renewed cards and answers ───────────────────────────────────────

const reminder = (id, amount, due, at, company = 'DEWA') => [id, 'ADCB', `Your ${company} bill of AED ${amount} is due on ${dmy(due)}. Please pay before the due date.`, at];
const bills = (mine) => mine.state.bills.map((bill) => `${bill.title} ${bill.amountFils}`).sort();

test('a deleted bill reminder is not made again by the messages that were there; the next reminder makes it again', async () => {
  // Three reminders of one bill: leaving out only the last one would let the one before it make the bill again.
  const reminders = [5, 4, 2].map((days, index) => reminder(200 + index, '450.00', NOW + 6 * DAY, NOW - days * DAY));
  const mine = phone([...reminders, reminder(210, '88.00', NOW + 6 * DAY, NOW - 3 * DAY, 'SEWA')]);
  await mine.refresh();
  assert.deepEqual(bills(mine), ['DEWA 45000', 'SEWA 8800']);
  mine.act({ type: 'deleteBill', id: mine.state.bills.find((bill) => bill.title === 'DEWA').id });
  await mine.refreshAfterUpdate();
  assert.deepEqual(bills(mine), ['SEWA 8800'], 'the other bill is not touched');

  const next = restoredOn(mine, renumbered(reminders));
  await next.refreshAfterUpdate();
  assert.deepEqual(bills(next), ['SEWA 8800'], 'nor on the next phone');

  mine.receive(reminder(220, '470.00', NOW + 36 * DAY, Date.now() + 1_000));
  await mine.refreshAfterUpdate();
  assert.deepEqual(bills(mine), ['DEWA 47000', 'SEWA 8800'], 'a reminder that came later');
  assert.equal(mine.state.deletedCaptures, undefined, 'it is back, so it is not on the list any more');
  await mine.refreshAfterUpdate();
  assert.deepEqual(bills(mine), ['DEWA 47000', 'SEWA 8800']);
});

test('the full re-read a person asks for brings a deleted bill back, and a bill typed in by hand leaves no trace', async () => {
  const mine = phone([reminder(200, '450.00', NOW + 6 * DAY, NOW - 2 * DAY)]);
  await mine.refresh();
  mine.act({ type: 'deleteBill', id: mine.state.bills[0].id });
  assert.deepEqual(JSON.parse(JSON.stringify(mine.state.deletedCaptures.bills)).map(({ at: _at, ...bill }) => bill), [{ title: 'DEWA' }]);
  await mine.readWholeInboxOnRequest();
  assert.deepEqual(bills(mine), ['DEWA 45000']);
  assert.equal(mine.state.deletedCaptures, undefined);

  mine.act({ type: 'addBill', bill: { id: 'typed', title: 'Mum\'s phone', category: 'telecom', amountFils: 5_000, dueDay: 3, paidMonths: [] } });
  mine.act({ type: 'deleteBill', id: 'typed' });
  assert.equal(mine.state.deletedCaptures, undefined);
});

const OLD_CARD = (id, amount, at, shop = 'CARREFOUR') => [id, 'EmiratesNBD',
  `Purchase of AED ${amount} with Credit Card ending 4821 at ${shop}, DUBAI. Avl Cr. Limit is AED 9,955.00`, at];
const NEW_CARD = (id, amount, at, shop = 'SPINNEYS') => OLD_CARD(id, amount, at, shop).map((part) => typeof part === 'string' ? part.replace('4821', '9932') : part);
const cards = (mine) => mine.state.accounts.filter((account) => account.kind === 'card').map((account) => account.last4).sort();

test('a renewed card the person joined with the old one stays one card, whatever is read again', async () => {
  const mine = phone([OLD_CARD(300, '45.00', NOW - 6 * DAY), CARD_STATEMENT, NEW_CARD(301, '12.00', NOW - 2 * DAY)]);
  await mine.refresh();
  assert.deepEqual(cards(mine), ['4821', '9932']);
  const id = (last4) => mine.state.accounts.find((account) => account.last4 === last4).id;
  const kept = id('9932');
  mine.act({ type: 'mergeRenewedCard', oldId: id('4821'), newId: kept });
  const one = () => {
    assert.deepEqual(cards(mine), ['9932']);
    assert.deepEqual([...new Set(mine.state.transactions.map((item) => item.accountId))], [kept]);
    assert.deepEqual(mine.state.cardDues.map((due) => due.accountId), [kept]);
  };
  await mine.refreshAfterUpdate();
  one();
  await mine.readWholeInboxOnRequest();
  one();
  // The old number still has a subscription on it.
  mine.receive(OLD_CARD(302, '39.00', NOW - HOUR, 'NETFLIX'));
  await mine.refresh();
  one();
  assert.equal(mine.state.transactions.length, 3);

  // Another bank's card with those digits is another card.
  mine.receive([303, 'ADCB', 'Purchase of AED 7.00 at LULU with Credit Card ending 4821', NOW - HOUR / 2]);
  await mine.refresh();
  assert.deepEqual(cards(mine), ['4821', '9932']);

  mine.act({ type: 'deleteAccount', id: kept });
  await mine.refreshAfterUpdate();
  assert.deepEqual(mine.state.accounts.filter((account) => account.kind === 'card').map((account) => account.bankName), ['ADCB'], 'deleted, it is gone under both numbers');
  assert.deepEqual(mine.state.cardDues, []);
});

test('two rows of one card under one number, joined by the person, stay joined too', async () => {
  // Liv is Emirates NBD's: its alerts say "Debit Card", the statement comes from the bank.
  const liv = [310, 'Liv', 'Purchase of AED 45.00 with Debit Card ending 8575 at CARREFOUR, DUBAI.', NOW - 6 * DAY];
  const mine = phone([liv, CARD_STATEMENT.map((part) => typeof part === 'string' ? part.replace('4821', '8575') : part)]);
  await mine.refresh();
  const [debit, credit] = ['debit', 'credit'].map((type) => mine.state.accounts.find((account) => account.cardType === type));
  assert.ok(debit && credit, `premise: two rows: ${JSON.stringify(mine.state.accounts)}`);
  mine.act({ type: 'mergeRenewedCard', oldId: debit.id, newId: credit.id });
  await mine.refreshAfterUpdate();
  assert.deepEqual(mine.state.accounts.filter((account) => account.kind === 'card').map((account) => account.id), [credit.id]);
  assert.equal(row(mine.state, 'Carrefour').accountId, credit.id);
});

test('a payment added from Review and deleted before this version kept a list stays deleted', async () => {
  const mine = phone([GROCERIES, COFFEE]);
  answer(mine, await askedByOlderVersion(mine, 6), 'added');
  await mine.refreshAfterUpdate();
  assert.deepEqual(rows(mine.state), ['expense 5000 Carrefour']);
  assert.deepEqual(questions(mine), [], 'it was answered, and is not asked again');
  await mine.readWholeInboxOnRequest();
  assert.deepEqual(rows(mine.state), ['expense 1800 Costa Coffee', 'expense 5000 Carrefour'], 'unless the person asks for everything');

  const recorded = phone([GROCERIES, COFFEE]);
  answer(recorded, await askedByOlderVersion(recorded, 6), 'duplicate');
  await recorded.refreshAfterUpdate();
  assert.deepEqual(rows(recorded.state), ['expense 5000 Carrefour'], '"Already recorded" is no row of its own either');
});

/** 1.0.8 could not read this message as what it is, and asked about it as a payment. */
const askedAsPayment = async (mine, id) => {
  const [text] = (await autoImport.scanInbox(0, {})).parsed.filter((item) => item.sourceEventId === `a${id}`);
  const question = tray.prepareUniversalReviewAlert({ id: `asked_by_an_older_version_${id}`, sourceKey: `android_message_review_source_a${id}`,
    observedAt: text.smsTs, channel: 'inbox', parserVersion: PARSER_VERSION - 1,
    event: parsedTransactionReviewEvent({ ...text, kind: 'transaction', merchant: 'Payment' }) });
  mine.act({ type: 'setReviewTray', reviewTray: tray.admitPreparedReviewAlerts(mine.state.reviewTray, [question], Date.now()).state });
  return question.id;
};

test('"Not a transaction" holds for a message that is now read as a card payment; unanswered, its question closes with it', async () => {
  const mine = phone([CARD_PURCHASE, CARD_PAYMENT_RECEIVED]);
  answer(mine, await askedAsPayment(mine, 3), 'dismissed');
  await mine.refreshAfterUpdate();
  assert.deepEqual(rows(mine.state), ['expense 4500 Carrefour']);
  await mine.readWholeInboxOnRequest();
  assert.deepEqual(rows(mine.state), ['expense 4500 Carrefour']);
  // The bank of the account it was paid from writes a message of its own. Nobody said anything of that one, so it is asked about as ever.
  mine.receive(CARD_PAYMENT_DEBITED);
  await mine.refreshAfterUpdate();
  assert.deepEqual(mine.state.reviewTray.pending.map((item) => item.sourceKey), ['android_message_review_source_a4']);

  const open = phone([CARD_PURCHASE, CARD_PAYMENT_RECEIVED]);
  await askedAsPayment(open, 3);
  await open.refreshAfterUpdate();
  assert.equal(open.state.transactions.length, 2, 'the payment is in the ledger');
  assert.deepEqual(open.state.reviewTray.pending.map((item) => item.id), [], 'and nothing is asked about it');
});

// ── What was deleted in 1.0.8 ──────────────────────────────────────────────

/** Its ledger, which says nothing of what was deleted, is opened by this version for the first time. */
const updatedFrom108 = (mine) => {
  const { deletedCaptures: _none, ...saved } = JSON.parse(JSON.stringify(mine.state));
  mine.act({ type: 'hydrate', state: { ...saved, recentRereadParserVersion: 76 } });
};

test('a payment deleted in 1.0.8, which kept no list of that, is asked about after the update, not added', async () => {
  const mine = phone([GROCERIES, COFFEE]);
  await mine.refresh();
  mine.act({ type: 'deleteTransaction', id: row(mine.state, 'Carrefour').id });
  updatedFrom108(mine);
  mine.receive([90, 'ADCB', GROCERIES[2].replace('50.00', '7.00'), NOW - HOUR]);
  await mine.refresh();
  assert.deepEqual(rows(mine.state), ['expense 1800 Costa Coffee', 'expense 700 Carrefour'], 'what came since is added as ever');
  assert.deepEqual(questions(mine), ['Carrefour']);
  assert.equal(mine.state.recentRereadParserVersion, PARSER_VERSION, 'the re-read ran to its end');

  answer(mine, mine.state.reviewTray.pending[0].id, 'dismissed');
  await mine.refreshAfterUpdate();
  assert.deepEqual([rows(mine.state).length, questions(mine)], [2, []]);

  // From here on what is deleted is remembered, so nothing needs to be asked.
  mine.act({ type: 'deleteTransaction', id: row(mine.state, 'Costa Coffee').id });
  await mine.refreshAfterUpdate();
  assert.deepEqual([rows(mine.state), questions(mine)], [['expense 700 Carrefour'], []]);
});

test('it is still only asked about at the third refresh, while another question keeps the re-read going', async () => {
  // The question this version asks about it is no sign that 1.0.8 had asked, and so had never added it.
  const promised = [7, 'ADCB', 'Your refund of AED 75.00 from HARBOUR GYM is being processed and will be credited to your card ending 1234.', NOW - 2 * DAY - HOUR];
  const mine = phone([GROCERIES, COFFEE, promised]);
  await mine.refresh();
  assert.equal(mine.state.reviewTray.pending.length, 1, 'premise: 1.0.8 left a question open');
  const asked = { ...mine.state.reviewTray, pending: mine.state.reviewTray.pending.map((item) => ({ ...item, parserVersion: 76 })) };
  mine.act({ type: 'deleteTransaction', id: row(mine.state, 'Carrefour').id });
  mine.state = { ...mine.state, reviewTray: asked };
  updatedFrom108(mine);
  for (const time of ['first', 'second', 'third']) {
    await mine.refresh();
    assert.deepEqual([rows(mine.state), mine.state.reviewTray.pending.map((item) => item.event.amount.value.minorUnits).sort()],
      [['expense 1800 Costa Coffee'], ['5000', '7500']], `the ${time} refresh`);
  }
});

test('a card deleted in 1.0.8 is not made again by its purchases', async () => {
  const mine = phone([CARD_PURCHASE, GROCERIES]);
  await mine.refresh();
  mine.act({ type: 'deleteAccount', id: mine.state.accounts.find((account) => account.last4 === '4821').id });
  updatedFrom108(mine);
  await mine.refresh();
  assert.deepEqual(rows(mine.state), ['expense 5000 Carrefour']);
  assert.deepEqual(cards(mine), ['1234']);
  assert.deepEqual(questions(mine), ['Carrefour']);
});

const told = (mine) => mine.state.reviewTray.pending.map((item) => item.event.family).sort();

test('a card payment deleted in 1.0.8 is told in Review, not added', async () => {
  const mine = phone([CARD_PURCHASE, CARD_PAYMENT_RECEIVED]);
  await mine.refresh();
  mine.act({ type: 'deleteTransaction', id: mine.state.transactions.find((item) => item.isTransfer).id });
  updatedFrom108(mine);
  // Its bank's message about the other side is the same payment: one note for both.
  const [receipt] = (await autoImport.scanInbox(0, {})).parsed.filter((item) => item.kind === 'cardPayment');
  const debit = { ...receipt, sourceEventId: 'a4', smsTs: receipt.smsTs + 60_000, cardPaymentSide: 'debit' };
  const plan = autoImport.buildImportPlan([receipt, debit], mine.state, NOW, new Date(), [], [], true);
  assert.deepEqual([plan.batch.transactions.length, plan.unanswered.map((item) => item.event.family)], [0, ['card-payment']]);
  assert.equal(autoImport.buildImportPlan([receipt, debit], mine.state, NOW).batch.transactions.length, 1, 'asked for by the person: one row');

  await mine.refresh();
  assert.deepEqual([rows(mine.state), told(mine)], [['expense 4500 Carrefour'], ['card-payment']]);
  assert.equal(mine.state.recentRereadParserVersion, PARSER_VERSION);
  // The person who does want it reads everything again; the note goes with it.
  await mine.readWholeInboxOnRequest();
  assert.deepEqual([rows(mine.state), told(mine)], [['expense 4500 Carrefour', 'income 100000 Card •4821 payment'], []]);
});

test('a card deleted in 1.0.8 is not made again by its statement or its payment either, now or at the next update', async () => {
  const mine = phone([CARD_PURCHASE, CARD_STATEMENT, CARD_PAYMENT_RECEIVED, GROCERIES]);
  await mine.refresh();
  mine.act({ type: 'deleteAccount', id: mine.state.accounts.find((account) => account.last4 === '4821').id });
  updatedFrom108(mine);
  await mine.refresh();
  assert.deepEqual([rows(mine.state), cards(mine), mine.state.cardDues], [['expense 5000 Carrefour'], ['1234'], []]);
  assert.deepEqual(told(mine), ['card-payment', 'purchase', 'statement']);
  for (const item of mine.state.reviewTray.pending) answer(mine, item.id, 'dismissed');
  await mine.refreshAfterUpdate();
  assert.deepEqual([rows(mine.state), cards(mine), mine.state.cardDues, told(mine)], [['expense 5000 Carrefour'], ['1234'], [], []]);
});

test('a card still in the ledger takes its statement as ever, and so does one whose statement comes after the update', async () => {
  const mine = phone([CARD_PURCHASE, CARD_STATEMENT]);
  await mine.refresh();
  mine.state = { ...mine.state, cardDues: [] };
  updatedFrom108(mine);
  mine.receive([91, 'EmiratesNBD', CARD_STATEMENT[2].replace('4821', '7755').replace('1,250.00', '1,300.00'), NOW - HOUR]);
  await mine.refresh();
  assert.deepEqual([cards(mine), mine.state.cardDues.length, told(mine)], [['4821', '7755'], 2, []]);
});

test('a bill deleted in 1.0.8 is not made again by the reminders that were there; the next one makes it again', async () => {
  const mine = phone([reminder(200, '450.00', NOW + 6 * DAY, NOW - 4 * DAY), reminder(201, '450.00', NOW + 6 * DAY, NOW - 2 * DAY),
    reminder(210, '88.00', NOW + 6 * DAY, NOW - 3 * DAY, 'SEWA')]);
  await mine.refresh();
  mine.act({ type: 'deleteBill', id: mine.state.bills.find((bill) => bill.title === 'DEWA').id });
  updatedFrom108(mine);
  await mine.refresh();
  assert.deepEqual([bills(mine), told(mine)], [['SEWA 8800'], []]);
  mine.receive(reminder(220, '470.00', NOW + 36 * DAY, Date.now() + 1_000));
  await mine.refresh();
  assert.deepEqual(bills(mine), ['DEWA 47000', 'SEWA 8800']);
});

test('the update still adds what 1.0.8 asked about, and what this version is the first to read', async () => {
  const mine = phone([GROCERIES, COFFEE]);
  await askedByOlderVersion(mine, 6);
  mine.state = { ...mine.state, lastScanTs: NOW };
  updatedFrom108(mine);
  await mine.refresh();
  // The groceries: nothing in this ledger tells whether 1.0.8 had added them. The coffee it had asked about, so it had not.
  assert.deepEqual([rows(mine.state), questions(mine)], [['expense 1800 Costa Coffee'], ['Carrefour']]);
  // Asked for everything, the person gets it, and the question about it is closed.
  await mine.readWholeInboxOnRequest();
  assert.deepEqual([rows(mine.state), questions(mine)], [['expense 1800 Costa Coffee', 'expense 5000 Carrefour'], []]);
});

test('a bank notice that waited since before the update is added as ever: no version reads a notice twice', async () => {
  const mine = phone([COFFEE]);
  await mine.refresh();
  updatedFrom108(mine);
  mine.notify({ id: 'notification-row-0001', pkg: 'com.adcb.nexgen', title: 'ADCB', text: GROCERIES[2], ts: COFFEE[3] - HOUR });
  await mine.refresh();
  assert.deepEqual([rows(mine.state), questions(mine)], [['expense 1800 Costa Coffee', 'expense 5000 Carrefour'], []]);
});

test('only an update from a version without the list leaves that doubt', () => {
  const opened = (state) => reducer({ hydrated: false, transactions: [], accounts: [] }, { type: 'hydrate', state: {
    onboarded: true, language: 'en', marketId: 'AE', country: 'AE', ledgerMoney: AED, parserVersion: 999, transactions: [], accounts: [], ...state } });
  assert.equal(opened({ recentRereadParserVersion: 76, lastScanTs: NOW }).deletionsUnknownUntil, NOW);
  assert.equal(opened({ lastScanTs: NOW }).deletionsUnknownUntil, NOW);
  assert.equal(opened({ recentRereadParserVersion: 76, lastScanTs: NOW, deletionsUnknownUntil: NOW - DAY }).deletionsUnknownUntil, NOW - DAY,
    'the time of the update stays, however often the app is opened before the re-read ends');
  assert.equal(Object.hasOwn(opened({ recentRereadParserVersion: PARSER_VERSION, lastScanTs: NOW }), 'deletionsUnknownUntil'), false);
  assert.equal(Object.hasOwn(opened({ lastScanTs: 0 }), 'deletionsUnknownUntil'), false, 'a new phone');
});

// ── The re-read of the whole inbox ─────────────────────────────────────────

test('only a whole re-read Wafra starts itself leaves deleted payments out', async () => {
  const saved = { onboarded: true, language: 'en', marketId: 'AE', country: 'AE', ledgerMoney: AED,
    parserVersion: PARSER_BACKFILL_VERSION - 1, transactions: [], accounts: [] };
  const job = reducer({ hydrated: false, transactions: [], accounts: [] }, { type: 'hydrate', state: saved }).historyImport;
  assert.equal(job.automatic, true, 'the update started it');
  assert.equal(normalizeHistoryImportProgress(JSON.parse(JSON.stringify(job))).automatic, true, 'and that survives a restart and Continue');
  assert.equal(Object.hasOwn(createHistoryImportProgress(NOW), 'automatic'), false, 'one the person starts is not marked');
  assert.equal(Object.hasOwn(normalizeHistoryImportProgress({ ...job, automatic: 'yes' }), 'automatic'), false);

  const mine = phone([GROCERIES, COFFEE]);
  await mine.refresh();
  mine.act({ type: 'deleteTransaction', id: row(mine.state, 'Carrefour').id });
  const scan = await autoImport.scanInbox(0, {});
  const titles = (...mode) => autoImport.buildImportPlan(scan.parsed, mine.state, scan.newestTs, undefined, scan.declined, undefined, ...mode)
    .batch.transactions.map((item) => item.title);
  assert.deepEqual(titles(true), []);
  assert.deepEqual(titles(false), ['Carrefour']);
  assert.deepEqual(titles(), ['Carrefour']);
});

// ── The list itself ────────────────────────────────────────────────────────

const captured = (id, at, fields = {}) => ({ id: `row-${id}`, type: 'expense', amountFils: 100, category: 'other', accountId: 'a', title: 'Shop',
  date: '2026-12-01', ts: at, source: 'sms', smsKey: `ha${id}t${at}`, ...fields });

test('only inbox messages are remembered, by identity and time, never their words', () => {
  const at = NOW - DAY;
  const list = rememberDeletedCaptures(undefined, [
    captured(1, at, { raw: 'Purchase of AED 1.00 at SHOP', note: 'private' }),
    captured(2, at, { source: 'manual' }),
    captured(3, at, { captureSource: 'pdf' }),
    captured(4, at, { captureSource: 'csv' }),
    captured(5, at, { smsKey: `h${'a'.repeat(64)}` }),
    captured(6, at, { smsKey: undefined }),
  ], [
    { id: 'a', name: 'My salary card', kind: 'card', cardType: 'credit', bankName: 'ADCB', last4: '4821', color: '#000000', openingFils: 900 },
    { id: 'b', name: 'Cash', kind: 'cash', color: '#000000', openingFils: 0 },
  ], NOW);
  assert.deepEqual(JSON.parse(JSON.stringify(list)), {
    alerts: { [`ha1t${at}`]: NOW },
    accounts: [{ kind: 'card', cardType: 'credit', bankName: 'ADCB', last4: '4821', at: NOW }],
  });
  const none = [captured(2, at, { source: 'manual' })];
  assert.equal(rememberDeletedCaptures(undefined, none, [], NOW), undefined);
  assert.equal(rememberDeletedCaptures(list, none, [], NOW), list, 'the same list object: nothing to save');
  assert.equal(forgetDeletedCaptures(list, none), list);
});

test('the list stays small and keeps the newest', () => {
  const many = Array.from({ length: DELETED_ALERT_LIMIT + 5 }, (_, index) => captured(index + 1, NOW - index * 1_000)); // newest first
  let list = rememberDeletedCaptures(undefined, many, [], NOW);
  assert.equal(Object.keys(list.alerts).length, DELETED_ALERT_LIMIT);
  assert.ok(Object.hasOwn(list.alerts, many[0].smsKey), 'the newest payment of a very large card is kept');
  assert.equal(Object.hasOwn(list.alerts, many.at(-1).smsKey), false);
  list = rememberDeletedCaptures(list, [captured(9_999, NOW)], [], NOW + 1);
  assert.equal(Object.keys(list.alerts).length, DELETED_ALERT_LIMIT);
  assert.equal(list.alerts[`ha9999t${NOW}`], NOW + 1);

  const cards = Array.from({ length: DELETED_ACCOUNT_LIMIT + 3 }, (_, index) => ({ id: `c${index}`, name: 'x', kind: 'card', last4: String(1_000 + index), color: '#000000', openingFils: 0 }));
  assert.deepEqual(rememberDeletedCaptures(undefined, [], cards, NOW).accounts.map((card) => card.last4), cards.slice(3).map((card) => card.last4));
  const twice = rememberDeletedCaptures(rememberDeletedCaptures(undefined, [], cards.slice(0, 1), NOW), [], cards.slice(0, 1), NOW + 5);
  assert.deepEqual(twice.accounts.map((card) => card.at), [NOW + 5], 'a card deleted twice is one entry, with the later time');
});

test('a damaged list loses its bad entries and nothing else', () => {
  const good = `ha1t${NOW}`;
  assert.deepEqual(JSON.parse(JSON.stringify(normalizeDeletedCaptures({
    alerts: { [good]: NOW, [`ha2t${NOW}`]: 'yesterday', 'Purchase of AED 50': NOW, [`ha3t${NOW}`]: -1, [`ha4t${NOW}`]: NOW + 0.5 },
    accounts: [{ kind: 'card', last4: '4821', at: NOW }, { kind: 'card', last4: 4821, at: NOW }, { last4: '1', at: NOW }, null, 'card'],
  }))), { alerts: { [good]: NOW }, accounts: [{ kind: 'card', last4: '4821', at: NOW }] });
  for (const value of [undefined, null, 'list', 7, [], {}, { alerts: [], accounts: {} }]) assert.equal(normalizeDeletedCaptures(value), undefined);
  const waiting = `s${NOW}-2340`;
  assert.deepEqual(JSON.parse(JSON.stringify(normalizeDeletedCaptures({ alerts: { [good]: NOW, [waiting]: NOW }, unbooked: [waiting, waiting, 7, `s${NOW}-99`] }))),
    { alerts: { [good]: NOW, [waiting]: NOW }, accounts: [], unbooked: [waiting] }, 'what waits for its booking is on the list itself');
  assert.equal(normalizeDeletedCaptures({ alerts: { [good]: NOW }, unbooked: 'all' }).unbooked, undefined);
  const bill = { title: 'SEWA', importIdentity: 'account:7118', at: NOW };
  assert.deepEqual(JSON.parse(JSON.stringify(normalizeDeletedCaptures({ bills: [bill, { title: 'DEWA', at: 'then' }, { title: 7, at: NOW },
    { title: 'e&', importIdentity: 7, at: NOW }, { importIdentity: 'account:7118', at: NOW }, null] }))), { alerts: {}, accounts: [], bills: [bill] });
});

test('the list goes with a backup, and is never why one is refused; demo data and an erase start without one', async () => {
  const mine = phone([GROCERIES, COFFEE]);
  await mine.refresh();
  mine.act({ type: 'deleteTransaction', id: row(mine.state, 'Carrefour').id });
  const file = (deletedCaptures) => JSON.stringify({ app: 'wafra', version: 1, exportedAt: new Date(NOW).toISOString(),
    data: { ...mine.state, hydrated: undefined, reviewTray: undefined, deletedCaptures } });
  const restoredFrom = (deletedCaptures) => {
    const data = store.parseBackupForRestore(file(deletedCaptures));
    assert.ok(data, 'the file restores');
    return reducer(phone([]).state, { type: 'restore', state: data });
  };
  assert.deepEqual(JSON.parse(JSON.stringify(restoredFrom(mine.state.deletedCaptures).deletedCaptures)), JSON.parse(JSON.stringify(mine.state.deletedCaptures)));
  for (const damaged of ['x', { alerts: 7, accounts: 'none' }]) {
    const restored = restoredFrom(damaged);
    assert.equal(Object.hasOwn(restored, 'deletedCaptures'), false);
    assert.deepEqual(rows(restored), rows(mine.state));
  }
  assert.equal(Object.hasOwn(reducer(mine.state, { type: 'clearAll' }), 'deletedCaptures'), false);
  assert.equal(Object.hasOwn(reducer(mine.state, { type: 'loadDemo', state: { transactions: [], accounts: [] } }), 'deletedCaptures'), false);
});
