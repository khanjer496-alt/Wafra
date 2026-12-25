'use strict';
// A Capture v3 live row staged without Apple's GUID carries a queue UUID and
// its receipt time. It must stay open to the ledger's same-event rule so the
// History import copy of the same Message (SHA-256(GUID) and the Message's
// real date, seconds earlier) is one transaction, while two genuine purchases
// of the same amount minutes apart stay two. Synthetic bank grammar only.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const load = require('./load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');
const build = process.env.WAFRA_TEST_BUILD_DIR || path.join(root, 'scripts/test/build');
const NOW = Date.parse('2026-07-12T12:00:00Z');
class Clock extends Date {
  constructor(...args) { super(...(args.length ? args : [NOW])); }
  static now() { return NOW; }
}
const subjects = new Set(['local-message-record', 'historical-import', 'import-plan', 'ledger-import', 'dedupe',
  'message-copies', 'capture-source-identity', 'universal-import', 'alert-review-tray', 'review-promotion']);
const cache = new Map();
function current(name) {
  if (cache.has(name)) return cache.get(name);
  if (!subjects.has(name)) return require(path.join(build, name + '.js'));
  const file = path.join(root, 'src/lib', name + '.ts');
  const deps = {};
  // Types are gone at run time, and two of these modules know each other's.
  const source = fs.readFileSync(file, 'utf8').replace(/^import type [^;]+;$/gm, '');
  for (const match of source.matchAll(/from ['"](@\/lib\/[^'"]+)['"]/g)) {
    if (!(match[1] in deps)) deps[match[1]] = current(match[1].slice(6));
  }
  const result = load(file, deps, { Date: Clock });
  cache.set(name, result);
  return result;
}
const markets = require(path.join(build, 'markets.js'));
markets.setActiveMarket('AE'); markets.setLedgerCurrency('AED', 2);
const { parseLocalMessageRecord } = current('local-message-record');
const { parseHistoricalMessageRecords } = current('historical-import');
const { createLaunchAlertSession } = require(path.join(build, 'launch-alert-parser.js'));
const session = () => createLaunchAlertSession({ overrides: {}, pinnedCurrency: 'AED', activeMarket: 'AE' });

const alert = (amount, merchant = 'CARREFOUR MALL OF THE EMIRATES') => `Dear Customer, your ADIB Covered Card ending with 4417 has been used for AED ${amount} at ${merchant}, DUBAI on 12/07/2026. Your available limit is AED 8,240.00.`;
const sha = value => createHash('sha256').update(value).digest('hex');

const liveRow = (text, observedAt, id = 'A1B2C3D4-0000-4000-8000-000000000001') => {
  const outcome = parseLocalMessageRecord(JSON.stringify({
    v: 1, id, text, sender: 'Wafra Automation', source: 'message', observedAt,
  }), new Clock(), 'AE', session());
  assert.equal(outcome.kind, 'parsed');
  return outcome.row;
};
const historyRows = messages => {
  const result = parseHistoricalMessageRecords(messages.map(([guid, text, receivedAt]) => JSON.stringify({
    v: 1, id: sha(guid), text, receivedAt,
  })), {}, new Clock(), new Set(), session());
  assert.equal(result.parsed.length, messages.length);
  return result.parsed;
};
const base = () => ({ hydrated: true, privateMode: true, marketId: 'AE',
  ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 },
  accounts: [], transactions: [], budgets: [], bills: [], goals: [], cardDues: [],
  accountHints: {}, merchantOverrides: {}, billAliases: {}, notSubscriptions: [], lastScanTs: 0,
  parserVersion: 49 });
let serial = 0;
const apply = (parsed, state) => {
  const plan = current('import-plan').buildImportPlan(parsed, state, 0, new Clock(), []);
  const ledger = current('ledger-import');
  return ledger.applyMaterializedImportBatch(state,
    ledger.materializeImportBatch(plan.batch, state, prefix => `${prefix}-${++serial}`));
};

test('a GUID-less live row has no history identity and a non-history source key', () => {
  const row = liveRow(alert('250.00'), '2026-07-12T10:30:05.000Z');
  assert.equal(row.sourceEventId, undefined);
  const state = apply([row], base());
  assert.equal(state.transactions.length, 1);
  assert.equal(state.transactions[0].smsKey?.startsWith('h'), false);
  // A GUID-derived live row keeps its exact Apple identity.
  const guidRow = parseLocalMessageRecord(JSON.stringify({
    v: 1, id: sha('guid-x'), text: alert('250.00'), sender: 'ADIB', source: 'message',
    observedAt: '2026-07-12T10:30:05.000Z',
  }), new Clock(), 'AE', session()).row;
  assert.equal(guidRow.sourceEventId, sha('guid-x'));
});

test('live UUID row then History import of the same Message is one transaction', () => {
  const live = apply([liveRow(alert('250.00'), '2026-07-12T10:30:05.000Z')], base());
  assert.equal(live.transactions.length, 1);
  const after = apply(historyRows([['guid-one', alert('250.00'), '2026-07-12T10:30:00.000Z']]), live);
  assert.equal(after.transactions.length, 1, 'the History copy of a live Message must not post twice');
});

test('History import first, then the live UUID copy of the same Message is one transaction', () => {
  const history = apply(historyRows([['guid-one', alert('250.00'), '2026-07-12T10:30:00.000Z']]), base());
  const after = apply([liveRow(alert('250.00'), '2026-07-12T10:30:04.000Z')], history);
  assert.equal(after.transactions.length, 1);
});

test('balance evidence survives body removal and separates equal purchases in either import order', () => {
  const body = alert('250.00');
  const live = liveRow(body, '2026-07-12T10:30:05.000Z');
  const history = historyRows([['other-guid', body.replace('8,240.00', '7,990.00'), '2026-07-12T10:30:00.000Z']]);
  for (const row of [live, ...history]) {
    assert.equal(Object.hasOwn(row, 'raw'), false);
    assert.equal(Object.hasOwn(row, 'sender'), false);
    assert.match(row.captureBalanceKey, /^b1:[0-9a-f]{16}:[0-9a-f]{16}$/);
  }
  for (const [first, second] of [[[live], history], [history, [live]]]) {
    const state = apply(second, plainLedger(apply(first, base())));
    assert.equal(state.transactions.length, 2);
    assert.equal(new Set(state.transactions.map(row => row.captureBalanceKey)).size, 2);
    assert.ok(state.transactions.every(row => !row.raw && row.statedBalanceFils === undefined));
    assert.equal(apply(history, plainLedger(state)).transactions.length, 2, 'exact history replay stays idempotent');
  }
  function plainLedger(state) { return JSON.parse(JSON.stringify(state)); }
});

test('only a local body-free Message can supply a valid precomputed balance comparison', () => {
  const [row] = historyRows([['guid-1', alert('250.00'), '2026-07-12T10:30:00.000Z']]);
  for (const patch of [
    { captureBalanceKey: alert('250.00') }, { channel: 'push' }, { sourceEventId: undefined },
    { raw: 'no balance' }, { captureSource: 'shortcut' }, { sourceEventId: 'a123' },
    { channel: undefined, captureSource: 'shortcut', sourceEventId: undefined },
  ]) {
    const copy = Object.freeze({ ...row, ...patch });
    const imported = apply([copy], base());
    assert.equal(imported.transactions.length, 1);
    assert.equal(imported.transactions[0].captureBalanceKey, undefined);
  }
  const first = apply([row], base());
  const [corrected] = historyRows([['guid-1', alert('250.00').replace('8,240.00', '7,990.00'), '2026-07-12T10:30:00.000Z']]);
  const updated = apply([corrected], first);
  assert.equal(updated.transactions.length, 1);
  assert.notEqual(row.captureBalanceKey, corrected.captureBalanceKey);
  assert.equal(updated.transactions[0].captureBalanceKey, corrected.captureBalanceKey);
});

test('two genuine same-amount purchases minutes apart stay two', () => {
  const live = apply([liveRow(alert('250.00'), '2026-07-12T10:30:05.000Z')], base());
  const second = apply([liveRow(alert('250.00'), '2026-07-12T10:36:05.000Z',
    'A1B2C3D4-0000-4000-8000-000000000002')], live);
  assert.equal(second.transactions.length, 2);
  // History later imports both Messages: still two, never four.
  const after = apply(historyRows([
    ['guid-one', alert('250.00'), '2026-07-12T10:30:00.000Z'],
    ['guid-two', alert('250.00'), '2026-07-12T10:36:00.000Z'],
  ]), second);
  assert.equal(after.transactions.length, 2);
});

// F2 (i): the native queue delivers each GUID-less Message once, so two live
// observations are two Messages even when identical and seconds apart.
test('two identical GUID-less live purchases 30s apart stay two rows', () => {
  const first = apply([liveRow(alert('250.00'), '2026-07-12T10:30:05.000Z')], base());
  const second = apply([liveRow(alert('250.00'), '2026-07-12T10:30:35.000Z',
    'A1B2C3D4-0000-4000-8000-000000000002')], first);
  assert.equal(second.transactions.length, 2, 'the second genuine purchase must not be dropped');
  // Same page: still two.
  const together = apply([
    liveRow(alert('250.00'), '2026-07-12T10:30:05.000Z'),
    liveRow(alert('250.00'), '2026-07-12T10:30:35.000Z', 'A1B2C3D4-0000-4000-8000-000000000002'),
  ], base());
  assert.equal(together.transactions.length, 2);
  // History later imports both Messages: each binds one live row, never four.
  const after = apply(historyRows([
    ['guid-one', alert('250.00'), '2026-07-12T10:30:00.000Z'],
    ['guid-two', alert('250.00'), '2026-07-12T10:30:30.000Z'],
  ]), second);
  assert.equal(after.transactions.length, 2);
  assert.ok(after.transactions.every(row => row.smsKey?.startsWith('h')), 'both live rows bind a History identity');
});

// F2 (ii): a user-edited title must not make the History copy import twice.
test('an edited-title GUID-less live row and its History copy are one row', () => {
  const live = apply([liveRow(alert('250.00'), '2026-07-12T10:30:05.000Z')], base());
  const edited = { ...live, transactions: live.transactions.map(row =>
    ({ ...row, title: 'Weekly groceries', userEdited: true, titleEdited: true })) };
  const after = apply(historyRows([['guid-one', alert('250.00'), '2026-07-12T10:30:00.000Z']]), edited);
  assert.equal(after.transactions.length, 1, 'the History copy of an edited live Message must not post twice');
  assert.equal(after.transactions[0].title, 'Weekly groceries', 'the user edit survives the bind');
});

test('an amount the person corrected does not make the History copy a second payment', () => {
  const live = apply([liveRow(alert('250.00'), '2026-07-12T10:30:05.000Z')], base());
  // 275.00 with the tip. The message still says 250.00.
  const edited = { ...live, transactions: live.transactions.map(row => ({ ...row, amountFils: 27_500, announcedFils: 25_000, userEdited: true })) };
  const after = apply(historyRows([['guid-one', alert('250.00'), '2026-07-12T10:30:00.000Z']]), edited);
  assert.deepEqual(after.transactions.map(row => [row.amountFils, row.announcedFils, row.smsKey]), [[27_500, 25_000, `h${sha('guid-one')}`]]);
  const other = apply(historyRows([['guid-two', alert('300.00'), '2026-07-12T10:30:40.000Z']]), edited);
  assert.equal(other.transactions.length, 2, 'another amount is another payment');
});

test('two History rows vs one GUID-less live row: one binds, the other is a new row', () => {
  const live = apply([liveRow(alert('250.00'), '2026-07-12T10:30:05.000Z')], base());
  const after = apply(historyRows([
    ['guid-one', alert('250.00'), '2026-07-12T10:30:00.000Z'],
    ['guid-two', alert('250.00'), '2026-07-12T10:30:40.000Z'],
  ]), live);
  assert.equal(after.transactions.length, 2);
  assert.equal(new Set(after.transactions.map(row => row.smsKey)).size, 2);
});

// Review follow-up: the title-free bind must never absorb a real purchase at a
// different merchant, and a History row that already bound its live copy can
// never explain another live Message.
test('a new live purchase elsewhere is not absorbed by a bound History row', () => {
  const live = apply([liveRow(alert('50.00'), '2026-07-12T10:30:05.000Z')], base());
  const bound = apply(historyRows([['guid-one', alert('50.00'), '2026-07-12T10:30:00.000Z']]), live);
  assert.equal(bound.transactions.length, 1);
  const after = apply([liveRow(alert('50.00', 'STARBUCKS DUBAI MALL'), '2026-07-12T10:31:30.000Z',
    'A1B2C3D4-0000-4000-8000-000000000003')], bound);
  assert.equal(after.transactions.length, 2);
  // A second genuine same-merchant purchase is not absorbed either.
  const repeat = apply([liveRow(alert('50.00'), '2026-07-12T10:31:00.000Z',
    'A1B2C3D4-0000-4000-8000-000000000004')], bound);
  assert.equal(repeat.transactions.length, 2);
});

test('a live purchase elsewhere is not absorbed by a History-only row at the same amount', () => {
  const history = apply(historyRows([['guid-one', alert('50.00'), '2026-07-12T10:30:00.000Z']]), base());
  const after = apply([liveRow(alert('50.00', 'STARBUCKS DUBAI MALL'), '2026-07-12T10:31:00.000Z')], history);
  assert.equal(after.transactions.length, 2);
});

// ── The question a live Message waited with in Review ──────────────────────
// A sender the live reader does not know as a bank is only asked about.
// Message History reads the same text without its sender and books it, so the
// person's answer has to reach a copy that shares no identity with it.
const tray = current('alert-review-tray');
const { planReviewPromotion } = current('review-promotion');
const naira = (amount, line = 'DR\nDesc: POS/WEB PURCHASE TRANSACTION -SHOPRITE IKEJA LA LANG') => `Acct: ******4417\nAmt: NGN${amount} ${line}\nAvail Bal: NGN82,310.55\nDate: 12-Jul-2026 10:30:00 AM`;
/** Both routes only ask about this one. */
const received = 'Payment received for NGN 450.00 from KWEKU AMPONSAH Current Balance: NGN 836.45 . Available Balance: NGN 836.45. Reference: hostel. TRANSACTION FEE: 0.00';
const abroad = (currency, body) => (...args) => {
  markets.setActiveMarket('ZZ'); markets.setLedgerCurrency(currency, 2);
  try { return body(...args); } finally { markets.setActiveMarket('AE'); markets.setLedgerCurrency('AED', 2); }
};
const reader = () => createLaunchAlertSession({ overrides: {}, pinnedCurrency: markets.pinnedLedgerCurrencyCode(), activeMarket: 'ZZ' });
const abroadBase = currency => ({ ...base(), marketId: undefined, ledgerMoney: { schemaVersion: 2, currency, exponent: 2 },
  accounts: [{ id: 'mine', name: 'My account', kind: 'bank', openingBalanceFils: 0 }], reviewTray: tray.emptyAlertReviewTray() });
const uuid = n => `A1B2C3D4-0000-4000-8000-00000000000${n}`;
const live = (text, observedAt, n, sender = 'Alerts') => parseLocalMessageRecord(JSON.stringify({
  v: 1, id: uuid(n), text, sender, source: 'message', observedAt }), new Clock(), null, reader());
const stage = (state, items) => ({ ...state,
  reviewTray: tray.admitPreparedReviewAlerts(state.reviewTray, items, NOW, 'hold-source').state });
const ask = (state, ...messages) => stage(state, messages.map(([text, observedAt, n]) => {
  const outcome = live(text, observedAt, n);
  assert.equal(outcome.kind, 'review');
  return outcome.item;
}));
const questionOf = (state, n) => state.reviewTray.pending.find(item => item.sourceKey.endsWith(uuid(n).replace(/-/g, '').toLowerCase()));
const add = (state, item, over = {}) => {
  const amount = item.event.amount.value;
  const plan = planReviewPromotion(state, { reviewId: item.id, type: 'expense', title: 'Weekly groceries', category: 'groceries',
    accountId: 'mine', date: '2026-07-12', betweenOwnAccounts: false, universal: { confirmed: true, postingStatus: 'posted', amount,
      expectedSourceKey: item.sourceKey, expectedObservedAt: item.observedAt }, ...over }, `confirmed-${++serial}`, NOW, null);
  assert.equal(plan.outcome, 'added', plan.reason);
  return { ...state, transactions: [plan.transaction, ...state.transactions], reviewTray: plan.reviewTray };
};
const answer = (state, item, outcome) => ({ ...state, reviewTray: tray.resolveReviewAlert(state.reviewTray, item.id, outcome, NOW) });
/** As the import screen does it: the questions of the read are saved first, then its rows. */
const importHistory = (state, ...messages) => {
  const read = parseHistoricalMessageRecords(messages.map(([guid, text, receivedAt]) => JSON.stringify({
    v: 1, id: sha(guid), text, receivedAt })), {}, new Clock(), new Set(), reader());
  return apply(read.parsed, stage(state, read.reviewCandidates));
};
const titles = state => Array.from(state.transactions, row => row.title).sort();
const open = state => Array.from(state.reviewTray.pending, item => item.sourceKey);

test('a payment confirmed from its live question is found by the History import, not added again', abroad('NGN', () => {
  const waiting = ask(abroadBase('NGN'), [naira('6,450.00'), '2026-07-12T10:30:05.000Z', 1]);
  const confirmed = add(waiting, questionOf(waiting, 1));
  const copy = ['guid-one', naira('6,450.00'), '2026-07-12T10:30:00.000Z'];
  const once = importHistory(confirmed, copy);
  assert.deepEqual(titles(once), ['Weekly groceries'], 'the person\'s own row, under their own name');
  assert.equal(once.transactions[0].smsKey, `h${sha('guid-one')}`);
  assert.equal(importHistory(once, copy).transactions.length, 1, 'and again at the next import');
}));

test('also when it was confirmed by 1.0.8, which kept only the question\'s key', abroad('NGN', () => {
  const waiting = ask(abroadBase('NGN'), [naira('6,450.00'), '2026-07-12T10:30:05.000Z', 1]);
  const { transactions: [row], reviewTray, ...rest } = add(waiting, questionOf(waiting, 1));
  const { messageObservationId, ...old } = row;
  assert.equal(messageObservationId, uuid(1).toLowerCase());
  const state = { ...rest, transactions: [old], reviewTray: { ...reviewTray,
    tombstones: reviewTray.tombstones.map(({ said, ...entry }) => entry) } };
  const after = importHistory(state, ['guid-one', naira('6,450.00'), '2026-07-12T10:30:00.000Z']);
  assert.deepEqual(titles(after), ['Weekly groceries']);
}));

test('also when the person chose the other side or the question knew no side', abroad('NGN', () => {
  const waiting = ask(abroadBase('NGN'), [naira('6,450.00'), '2026-07-12T10:30:05.000Z', 1]);
  const item = questionOf(waiting, 1);
  const unsure = { ...waiting, reviewTray: { ...waiting.reviewTray,
    pending: [{ ...item, event: { ...item.event, direction: 'unknown' } }] } };
  const after = importHistory(add(unsure, unsure.reviewTray.pending[0], { type: 'income', category: 'other' }),
    ['guid-one', naira('6,450.00'), '2026-07-12T10:30:00.000Z']);
  assert.equal(after.transactions.length, 1);
  assert.equal(after.transactions[0].type, 'income', 'their own word about the side stays');
}));

test('two equal payments a minute apart stay two, however they were confirmed', abroad('NGN', () => {
  const first = [naira('6,450.00'), '2026-07-12T10:30:05.000Z', 1];
  const second = [naira('6,450.00'), '2026-07-12T10:31:05.000Z', 2];
  const copies = [['guid-one', naira('6,450.00'), '2026-07-12T10:30:00.000Z'], ['guid-two', naira('6,450.00'), '2026-07-12T10:31:00.000Z']];
  for (const order of [[1, 2], [2, 1]]) {
    let state = ask(abroadBase('NGN'), first, second);
    for (const n of order) state = add(state, questionOf(state, n), { title: `Payment ${n}` });
    for (const read of [copies, [...copies].reverse()]) {
      const after = importHistory(state, ...read);
      assert.deepEqual(titles(after), ['Payment 1', 'Payment 2']);
      assert.equal(after.transactions.find(row => row.title === 'Payment 1').smsKey, `h${sha('guid-one')}`, 'each found its own copy');
    }
  }
  // Only the first one waited in Review. The other is a payment of its own.
  const one = ask(abroadBase('NGN'), first);
  assert.equal(importHistory(add(one, questionOf(one, 1)), ...copies).transactions.length, 2);
}));

test('a new live payment at the same shop and price is not swallowed by a confirmed one', abroad('NGN', () => {
  const waiting = ask(abroadBase('NGN'), [naira('6,450.00'), '2026-07-12T10:30:05.000Z', 1]);
  const confirmed = add(waiting, questionOf(waiting, 1), { title: 'SHOPRITE IKEJA LA LANG' });
  const next = live(naira('6,450.00'), '2026-07-12T10:30:45.000Z', 2, 'Wafra Automation');
  assert.equal(next.kind, 'parsed');
  assert.equal(apply([next.row], confirmed).transactions.length, 2);
}));

test('the History import closes the open question about a message it books, one for one', abroad('NGN', () => {
  const waiting = ask(abroadBase('NGN'), [naira('6,450.00'), '2026-07-12T10:30:05.000Z', 1], [naira('6,450.00'), '2026-07-12T10:31:05.000Z', 2]);
  const copy = ['guid-one', naira('6,450.00'), '2026-07-12T10:30:00.000Z'];
  const once = importHistory(waiting, copy);
  assert.equal(once.transactions.length, 1);
  assert.deepEqual(open(once), [questionOf(waiting, 2).sourceKey], 'the other payment is still asked about');
  const both = importHistory(waiting, copy, ['guid-two', naira('6,450.00'), '2026-07-12T10:31:00.000Z']);
  assert.deepEqual([both.transactions.length, both.reviewTray.pending.length], [2, 0]);
}));

for (const outcome of ['dismissed', 'duplicate']) {
  test(`"${outcome === 'dismissed' ? 'Not a transaction' : 'Already recorded'}" on a live question stands for its History copy`, abroad('NGN', () => {
    const waiting = ask(abroadBase('NGN'), [naira('6,450.00'), '2026-07-12T10:30:05.000Z', 1]);
    const answered = answer(waiting, questionOf(waiting, 1), outcome);
    const copy = ['guid-one', naira('6,450.00'), '2026-07-12T10:30:00.000Z'];
    const once = importHistory(answered, copy);
    assert.deepEqual([once.transactions.length, once.reviewTray.pending.length], [0, 0]);
    assert.equal(importHistory(once, copy).transactions.length, 0, 'also at the next import');
    // It answers one message: a second payment of the same price is added, and so is anything it does not describe.
    const second = importHistory(answered, copy, ['guid-two', naira('6,450.00'), '2026-07-12T10:30:40.000Z']);
    assert.deepEqual(Array.from(second.transactions, row => row.smsKey), [`h${sha('guid-two')}`]);
    for (const other of [
      ['guid-late', naira('6,450.00'), '2026-07-12T10:27:55.000Z'],
      ['guid-price', naira('6,451.00'), '2026-07-12T10:30:00.000Z'],
      ['guid-side', naira('6,450.00', 'CR\nDesc: NIP TRANSFER FROM ADA OBI'), '2026-07-12T10:30:00.000Z'],
    ]) assert.equal(importHistory(answered, other).transactions.length, 1, other[0]);
  }));
}

test('a message neither route can book is asked about once', abroad('NGN', () => {
  const waiting = ask(abroadBase('NGN'), [received, '2026-07-12T10:30:05.000Z', 1]);
  const copy = ['guid-one', received, '2026-07-12T10:30:00.000Z'];
  // Still open: the same question, now under the id the next import finds again.
  const moved = importHistory(waiting, copy);
  assert.deepEqual(open(moved), [`apple_message_review_source_${sha('guid-one')}`]);
  assert.deepEqual(open(importHistory(moved, copy)), open(moved));
  // Answered: never asked again, and an Add is the only row.
  for (const outcome of ['dismissed', 'duplicate', 'added']) {
    const item = questionOf(waiting, 1);
    const state = outcome === 'added' ? add(waiting, item, { type: 'income', category: 'other' }) : answer(waiting, item, outcome);
    const after = importHistory(state, copy);
    assert.deepEqual([after.reviewTray.pending.length, after.transactions.length], [0, outcome === 'added' ? 1 : 0], outcome);
  }
}));

// ── Beside an Apple Pay purchase ───────────────────────────────────────────
// The tap made the row. The bank's text came live and was joined to it, or is
// asked about. Message History brings that same text again, and it is no news.
const { stageWalletNearMatches } = require(path.join(build, 'wallet-near-match.js'));
const tapRow = (over = {}) => ({ id: 'tap', source: 'sms', viaPush: true, userEdited: true, titleEdited: true, reviewConfirmed: true,
  smsKey: 'apple_pay_review_source_' + '1'.repeat(32), ts: Date.parse('2026-07-12T10:30:00.000Z'), date: '2026-07-12', amountFils: 25000, type: 'expense',
  title: 'Carrefour', category: 'groceries', accountId: 'card', ...over });
const tapped = (...rows) => ({ ...base(), reviewTray: tray.emptyAlertReviewTray(), transactions: rows,
  accounts: [{ id: 'card', name: 'ADIB card', kind: 'card', cardType: 'credit', last4: '4417', bankName: 'ADIB', openingFils: 0, color: '#000' }] });
/** Both screens stage a possible double before they save the rows. */
const readInto = (state, parsed) => {
  let next = state;
  const ledger = current('ledger-import');
  const { plan } = stageWalletNearMatches(current('import-plan').buildImportPlan(parsed, state, 0, new Clock(), []), () => next.reviewTray, items => {
    next = stage(next, items); return { admitted: items.length, durable: Promise.resolve() }; });
  return ledger.applyMaterializedImportBatch(next, ledger.materializeImportBatch(plan.batch, next, prefix => `${prefix}-${++serial}`));
};
const seenBeside = state => [Array.from(state.transactions, row => row.title).sort(), state.reviewTray.pending.length];

test('a text joined to its Apple Pay purchase when it came is not asked about when Message History brings it', () => {
  const joined = readInto(tapped(tapRow()), [liveRow(alert('250.00'), '2026-07-12T10:31:05.000Z')]);
  assert.deepEqual([joined.transactions.length, joined.transactions[0].walletBound], [1, true]);
  const copy = ['guid-one', alert('250.00'), '2026-07-12T10:31:00.000Z'];
  const once = readInto(joined, historyRows([copy]));
  assert.deepEqual(seenBeside(once), [['Carrefour'], 0]);
  const [row] = once.transactions;
  assert.deepEqual([row.smsKey, row.walletBound, row.title, row.accountId], [`h${sha('guid-one')}`, true, 'Carrefour', 'card'], 'the row learns the name Message History uses');
  assert.deepEqual(seenBeside(readInto(once, historyRows([copy]))), [['Carrefour'], 0], 'and again at the next import');
  // One text explains one text: a second one of the same price, which never came live, is still for the person to say.
  for (const second of ['2026-07-12T10:31:40.000Z', '2026-07-12T10:30:20.000Z']) {
    const both = [copy, ['guid-two', alert('250.00'), second]].sort((a, b) => a[2].localeCompare(b[2]));
    const after = readInto(joined, historyRows(both));
    assert.deepEqual(seenBeside(after), [['Carrefour'], 1], second);
    assert.equal(after.transactions[0].smsKey, `h${sha('guid-one')}`, 'each text found its own copy');
  }
  // Another price or another time is another message.
  for (const [amount, at, rows] of [['251.00', '2026-07-12T10:31:00.000Z', 2], ['250.00', '2026-07-12T09:01:00.000Z', 2]]) {
    assert.equal(readInto(joined, historyRows([['guid-three', alert(amount), at]])).transactions.length, rows, `${amount} ${at}`);
  }
});

test('a text asked about beside its Apple Pay purchase is asked about once', () => {
  const asked = readInto(tapped(tapRow()), [liveRow(alert('250.00'), '2026-07-12T10:36:05.000Z')]);
  assert.deepEqual(seenBeside(asked), [['Carrefour'], 1]);
  const [question] = asked.reviewTray.pending;
  assert.equal(question.attentionReason, 'possible-apple-pay-duplicate');
  const copy = historyRows([['guid-one', alert('250.00'), '2026-07-12T10:36:00.000Z']]);
  assert.deepEqual(open(readInto(asked, copy)), [question.sourceKey]);
  // "Already recorded" binds the text to the tap, "Not a transaction" is no payment: Message History changes neither.
  const binding = current('review-promotion').walletDuplicateBinding(asked, question.id);
  const recorded = answer({ ...asked, transactions: [{ ...asked.transactions[0], ...binding }] }, question, 'duplicate');
  assert.deepEqual(seenBeside(readInto(recorded, copy)), [['Carrefour'], 0]);
  assert.deepEqual(seenBeside(readInto(answer(asked, question, 'dismissed'), copy)), [['Carrefour'], 0]);
});

test('a slow text is asked about from Message History as well, not added beside its Apple Pay purchase', () => {
  const ts = Date.parse('2026-07-12T09:30:00.000Z');
  for (const [minutes, asks] of [[12, true], [45, true], [119, true], [121, false]]) {
    const at = new Date(ts + minutes * 60_000).toISOString();
    const after = readInto(tapped(tapRow({ ts })), historyRows([['guid-one', alert('250.00'), at]]));
    assert.deepEqual([after.transactions.length, after.reviewTray.pending.length], asks ? [1, 1] : [2, 0], `${minutes} minutes`);
  }
});

test('a question first asked without its sender becomes one about a possible double, not a second one', abroad('NGN', () => {
  const card = { id: 'card', name: 'Card', kind: 'card', last4: '4417', openingFils: 0, color: '#000' };
  const waiting = ask({ ...abroadBase('NGN'), accounts: [card], transactions: [tapRow({ amountFils: 645000, title: 'Shoprite' })] },
    [naira('6,450.00'), '2026-07-12T10:35:05.000Z', 1]);
  const read = parseHistoricalMessageRecords([JSON.stringify({ v: 1, id: sha('guid-one'), text: naira('6,450.00'), receivedAt: '2026-07-12T10:35:00.000Z' })],
    {}, new Clock(), new Set(), reader());
  const after = readInto(waiting, read.parsed);
  assert.deepEqual([after.transactions.length, Array.from(after.reviewTray.pending, item => item.attentionReason)], [1, ['possible-apple-pay-duplicate']]);
}));

// The person changed the row or threw it away before the bank's text came.
const { rememberDeletedCaptures } = require(path.join(build, 'deleted-captures.js'));
test('the bank\'s text about an Apple Pay purchase the person deleted is asked about, not added', () => {
  const full = tapped(tapRow());
  const gone = (accounts) => ({ ...full, transactions: [], accounts: accounts ? [] : full.accounts,
    deletedCaptures: rememberDeletedCaptures(undefined, full.transactions, accounts ? full.accounts : [], NOW) });
  const copy = historyRows([['guid-one', alert('250.00'), '2026-07-12T10:31:00.000Z']]);
  const asked = readInto(gone(false), [liveRow(alert('250.00'), '2026-07-12T10:31:05.000Z')]);
  assert.deepEqual(seenBeside(asked), [[], 1]);
  const [question] = asked.reviewTray.pending;
  assert.equal(question.attentionReason, undefined, 'no row stands beside it');
  assert.deepEqual(seenBeside(readInto(asked, copy)), [[], 1], 'Message History brings the same text: no second question');
  assert.deepEqual(seenBeside(readInto(answer(asked, question, 'dismissed'), copy)), [[], 0], 'and none after the answer');
  assert.deepEqual(seenBeside(readInto(gone(false), copy)), [[], 1], 'nor is it added when Message History is the first to bring it');
  // Another price is another purchase. A card deleted with its purchases comes back when Message History is read, as Settings says.
  assert.deepEqual(readInto(gone(false), [liveRow(alert('251.00'), '2026-07-12T10:31:05.000Z')]).transactions.length, 1);
  assert.deepEqual(seenBeside(readInto(gone(true), copy)), [['Carrefour Mall Of The Emirates'], 0]);
});

test('a price the person corrected on an Apple Pay purchase does not make the bank\'s text a second one', () => {
  const corrected = tapped(tapRow({ amountFils: 19900, announcedFils: 25000 }));
  const text = '2026-07-12T10:31:05.000Z';
  const copy = historyRows([['guid-one', alert('250.00'), '2026-07-12T10:31:00.000Z']]);
  for (const after of [readInto(corrected, [liveRow(alert('250.00'), text)]), readInto(corrected, copy)]) {
    assert.deepEqual([after.transactions.length, after.transactions[0].amountFils, after.reviewTray.pending.length], [1, 19900, 0]);
    assert.deepEqual(seenBeside(readInto(after, copy)), [['Carrefour'], 0]);
  }
  // A petrol pump holds 250 and takes 199, and the person was quicker than the bank.
  assert.deepEqual(seenBeside(readInto(corrected, [liveRow(alert('199.00'), text)])), [['Carrefour'], 0]);
});

// Most banks name only the card's last digits. That is enough beside the one tap that fits, and no more than that.
test('a text that names only the card\'s digits joins the one Apple Pay purchase that fits, in every country', abroad('GBP', () => {
  const paid = (rest = 'with card ending 4417') => `Barclays: You paid £12.50 at TESCO STORES 3021 ${rest}.`;
  const row = (over = {}) => tapRow({ amountFils: 1250, title: 'Tesco', ...over });
  const card = (over = {}) => ({ id: 'card', name: 'Card', kind: 'card', last4: '4417', openingFils: 0, color: '#000', ...over });
  const home = (accounts, ...rows) => ({ ...abroadBase('GBP'), accounts, transactions: rows });
  const read = (state, text = paid(), at = '2026-07-12T10:30:20.000Z') => {
    const outcome = live(text, at, 1, 'Barclays'); assert.equal(outcome.kind, 'parsed', text);
    const after = readInto(state, [outcome.row]);
    return [after.transactions.length, after.reviewTray.pending.length];
  };
  assert.deepEqual(read(home([card()], row())), [1, 0]);
  assert.deepEqual(read(home([card({ bankName: 'Barclays' })], row())), [1, 0]);
  // Another card is another purchase, whatever the shop.
  assert.deepEqual(read(home([card()], row()), paid('with card ending 9932')), [2, 0]);
  // Two taps fit, or two cards end in these digits: the person says which.
  assert.deepEqual(read(home([card(), card({ id: 'other', name: 'Other card' })], row())), [1, 1]);
  assert.deepEqual(read(home([card()], row(), row({ id: 'second', smsKey: 'apple_pay_review_source_' + '2'.repeat(32), ts: Date.parse('2026-07-12T10:30:40.000Z') }))), [2, 1]);
}));

// ── A purchase alert that also tells of a refund ──────────────────────────
// The purchase is the row. The question is about the refund, so no row of that message answers it.
test('the refund named in a purchase alert stays a question beside the purchase, however often History is read', () => {
  const text = 'AED 250.00 was debited from your card ending 1234 at NOON.COM on 12/07/2026. It, AED 100.00, has been refunded to your card.';
  const asked = [`apple_message_review_source_${sha('guid-one')}`];
  for (const [phone, reading] of [['UAE', session], ['elsewhere', reader]]) {
    const read = state => {
      const result = parseHistoricalMessageRecords([JSON.stringify({ v: 1, id: sha('guid-one'), text, receivedAt: '2026-07-12T10:30:00.000Z' })],
        {}, new Clock(), new Set(), reading());
      return apply(result.parsed, stage(state, result.reviewCandidates));
    };
    const seen = state => [Array.from(state.transactions, row => row.amountFils), open(state)];
    const empty = { ...base(), reviewTray: tray.emptyAlertReviewTray() };
    const first = read(empty);
    assert.deepEqual(seen(first), [[25000], asked], phone);
    assert.deepEqual(seen(read(first)), seen(first), `${phone}, once more`);
    assert.deepEqual(seen(read(apply([liveRow(text, '2026-07-12T10:30:05.000Z')], empty))), seen(first), `${phone}, captured live before`);
    const answered = answer(first, first.reviewTray.pending[0], 'dismissed');
    assert.deepEqual(seen(read(answered)), [[25000], []], `${phone}, answered`);
  }
});

// ── A live row an older version read ───────────────────────────────────────
test('a live row an older version titled or dated differently is found by its History copy', () => {
  const copy = ['guid-one', alert('250.00'), '2026-07-12T10:30:00.000Z'];
  const first = apply([liveRow(alert('250.00'), '2026-07-12T10:30:05.000Z')], base());
  const { readByParser, ...row } = first.transactions[0];
  assert.equal(typeof readByParser, 'number');
  for (const old of [{ ...row, title: 'Bank fee' }, { ...row, title: 'لCARREFOUR', date: '2026-07-10' }, { ...row, readByParser: readByParser - 1, title: 'Bank fee' }]) {
    const after = apply(historyRows([copy]), { ...first, transactions: [old] });
    assert.equal(after.transactions.length, 1, old.title);
    assert.equal(after.transactions[0].smsKey, `h${sha('guid-one')}`);
  }
  // This version read both, so another shop is another payment.
  const elsewhere = apply(historyRows([['guid-two', alert('250.00', 'STARBUCKS DUBAI MALL'), '2026-07-12T10:30:40.000Z']]), first);
  assert.equal(elsewhere.transactions.length, 2);
});
