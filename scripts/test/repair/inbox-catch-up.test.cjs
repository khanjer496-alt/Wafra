'use strict';
// Opening Wafra reads what is new, and no more. A long absence, the last two
// weeks for a new message reader, and the messages whose question found no room
// in Review are read a page at a time, in the order in which they came, and
// each page is saved. Up to 1.0.10 a scan read everything in one go. One
// question left open in Review made every opening read two weeks of messages
// again, and a payment that had just arrived was booked after the last of them.
//
// Real inbox reader, parser, planner, executor and reducer (android-phone.cjs).
// Synthetic messages. Requires `bash scripts/test/build.sh`.
process.env.TZ = 'Asia/Dubai';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { phone, inbox, built, build, store, reducer, tray, catchUp, PARSER_VERSION } = require('./android-phone.cjs');
const exportBackup = require('./export-backup.cjs');

const { inspectGenericBankEventForReview } = build('launch-alert-parser');
const { pageEndsIn } = build('inbox-pages');
const { setActiveMarket, setLedgerCurrency } = built('markets.js');
const { setActiveCountry } = built('country.js');
const { currencyMinorUnits } = built('currency-metadata.js');

const NOW = Date.now();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const payment = (id, at) => [id, 'ADCB', `Purchase of AED ${20 + id % 700}.00 at CARREFOUR with Debit Card ending 1234`, at];
const chat = (id, at) => [id, '+971501234567', `Hi, are we still on for ${1 + id % 12} pm? See you there`, at];
/** Money that is only announced: Wafra asks about it. */
const unclear = (id, at) => [id, 'ADCB', `Your refund of AED ${id}.00 from HARBOUR GYM is being processed and will be credited to your card ending 1234.`, at];
const many = (count, from, make, step = HOUR) => Array.from({ length: count }, (_, i) => make(1_000 + i, from + i * step));

const booked = (mine, id) => mine.state.transactions.filter((row) => row.smsKey.startsWith(`ha${id}t`)).length;
const asked = (mine) => mine.state.reviewTray.pending.map((item) => Number(/_a(\d+)$/.exec(item.sourceKey)?.[1])).sort((a, b) => a - b);
const answer = (mine, count = Number.POSITIVE_INFINITY) => {
  for (const item of mine.state.reviewTray.pending.slice(0, count)) {
    mine.act({ type: 'setReviewTray', reviewTray: tray.resolveReviewAlert(mine.state.reviewTray, item.id, 'dismissed', Date.now()) });
  }
};
/** Closed by Android and opened again: what was saved is all that is left. */
const reopened = (mine) => {
  mine.state = reducer({ hydrated: false, transactions: [], accounts: [] }, { type: 'hydrate', state: JSON.parse(JSON.stringify(mine.state)) });
};
/** Wafra was last open at this time. */
const lastOpen = (at, messages = []) => {
  const mine = phone(messages);
  mine.state = { ...mine.state, lastScanTs: at };
  return mine;
};
/** The same phone with a ledger of a country no rule pack knows. */
const abroad = (mine, country, currency) => {
  const exponent = currencyMinorUnits(currency);
  setActiveMarket('ZZ'); setLedgerCurrency(currency, exponent); setActiveCountry(country);
  mine.state = { ...mine.state, marketId: 'ZZ', country, ledgerMoney: { schemaVersion: 2, currency, exponent } };
  return mine;
};
const home = () => { setActiveMarket('AE'); setLedgerCurrency('AED', 2); setActiveCountry('AE'); };
const plain = (value) => value === undefined ? undefined : JSON.parse(JSON.stringify(value));

test('after an update two weeks are read again once, also while a question waits in Review', async () => {
  const mine = phone([...many(150, NOW - 13 * DAY, (id, at) => (id % 2 ? chat : payment)(id, at), 2 * HOUR), unclear(75, NOW - 2 * DAY)]);
  await mine.refresh();
  assert.deepEqual(asked(mine), [75], 'premise: one question is open');
  const before = mine.state.transactions.length;
  assert.equal(before, 75);

  mine.update();
  mine.receive(payment(5_000, NOW - HOUR));
  assert.deepEqual(await mine.readDuring(mine.scan), [5_000], 'the scan reads the new message alone');
  assert.equal(booked(mine, 5_000), 1);
  const again = await mine.readDuring(mine.behind);
  assert.equal(new Set(again).size, 151, 'every message before it is read again');
  assert.equal(again.length, 151, 'and once');
  assert.equal(mine.state.recentRereadParserVersion, PARSER_VERSION);
  assert.equal(mine.state.inboxCatchUp, undefined);

  for (let opening = 0; opening < 3; opening++) {
    assert.deepEqual(await mine.readDuring(mine.refresh), [], 'an opening with nothing new reads nothing');
  }
  assert.equal(mine.state.transactions.length, before + 1);
  assert.deepEqual(asked(mine), [75]);
});

test('closing Wafra half way costs no more than the page it was in', async () => {
  const mine = phone(many(150, NOW - 13 * DAY, payment, 2 * HOUR));
  await mine.refresh();
  mine.update();
  await mine.scan();
  const first = await mine.readDuring(() => mine.behind(2));
  assert.equal(first.length, 96, 'premise: two pages of four');
  assert.equal(mine.state.recentRereadParserVersion, PARSER_VERSION - 1, 'the two weeks are not read yet');

  reopened(mine);
  const rest = await mine.readDuring(mine.refresh);
  assert.deepEqual([...first, ...rest].sort((a, b) => a - b), many(150, 0, payment).map(([id]) => id), 'it goes on where it was');
  assert.equal(mine.state.recentRereadParserVersion, PARSER_VERSION);
  assert.equal(mine.state.transactions.length, 150);
});

test('after a long time away the payments come in their order, and each page is saved', async () => {
  const mine = lastOpen(NOW - 20 * DAY);
  mine.receive(...many(200, NOW - 10 * DAY, payment));
  await mine.scan();
  assert.deepEqual([mine.state.transactions.length, booked(mine, 1_000), booked(mine, 1_047)], [48, 1, 1]);
  assert.deepEqual(plain(mine.state.inboxCatchUp), { unread: true }, 'more is new');
  await mine.behind(1);
  assert.deepEqual([mine.state.transactions.length, booked(mine, 1_095)], [96, 1]);

  mine.receive(payment(3_000, NOW - 1_000));
  reopened(mine);
  assert.equal((await mine.readDuring(mine.refresh)).length, 200 - 96 + 1, 'nothing is read twice');
  assert.equal(mine.state.transactions.length, 201);
  assert.equal(booked(mine, 3_000), 1, 'what came meanwhile has its turn');
  assert.equal(mine.state.inboxCatchUp, undefined);
});

test('what is deleted while older messages are still being read stays deleted', async () => {
  // Each was added when it came, while Wafra was closed: that leaves the scan mark where it was.
  const closed = async () => {
    const mine = lastOpen(NOW - 13 * DAY, many(100, NOW - 12 * DAY, payment));
    await mine.refresh();
    mine.state = { ...mine.state, lastScanTs: NOW - 13 * DAY };
    return mine;
  };
  const remove = (mine, id) => mine.act({ type: 'deleteTransaction', id: mine.state.transactions.find((row) => row.smsKey.startsWith(`ha${id}t`)).id });

  const between = await closed();
  await between.scan();
  assert.ok(between.state.inboxCatchUp.unread, 'premise: the page of the newest one is still to be read');
  remove(between, 1_099);
  await between.behind();
  assert.deepEqual([booked(between, 1_099), between.state.transactions.length], [0, 99]);

  const before = await closed();
  remove(before, 1_010);
  await before.refresh();
  assert.deepEqual([booked(before, 1_010), before.state.transactions.length], [0, 99], 'nor does the first scan bring it back');
});

test('what is new goes before what is read again', async () => {
  const mine = phone(many(100, NOW - 12 * DAY, payment));
  await mine.refresh();
  mine.update();
  mine.receive(...many(100, NOW - 5 * DAY, (id, at) => payment(id + 1_000, at)));
  await mine.scan();
  assert.ok(mine.state.inboxCatchUp.unread && mine.state.inboxCatchUp.again, 'premise: both are due');
  await mine.behind(2);
  assert.equal(mine.state.transactions.length, 200);
  assert.equal(mine.state.recentRereadParserVersion, PARSER_VERSION - 1);
  await mine.behind();
  assert.equal(mine.state.transactions.length, 200);
  assert.equal(mine.state.recentRereadParserVersion, PARSER_VERSION);
});

// ── One payment, told of twice ─────────────────────────────────────────────

/** The same words of a ledger, whatever number a row was given. */
const ledger = (mine) => [
  ...mine.state.transactions.map((row) => `${row.type} ${row.amountFils} ${row.title}${row.unbooked ? ', not booked yet' : ''}`),
  ...mine.state.reviewTray.pending.map((item) => `asked: ${item.attentionReason ?? item.family}`)].sort();

/** Both messages in one page, or with a page end between them: private messages lie in between. */
async function twoDaysApart(country, currency, sender, first, second, between) {
  const start = NOW - 4 * DAY;
  const mine = abroad(lastOpen(start - DAY), country, currency);
  mine.receive([10, sender, first, start], ...many(between, start + HOUR, chat, 20 * MINUTE), [5_000, sender, second, start + 2 * DAY]);
  await mine.scan();
  const pages = mine.state.inboxCatchUp ? 2 : 1;
  await mine.behind();
  return { pages, ledger: ledger(mine) };
}

test('a payment that is authorised on one page and booked on the next is one payment', async (t) => {
  t.after(home);
  const told = fs.readFileSync(path.join(__dirname, '../../parser-global-eval/world/review/20-authorised-then-booked.txt'), 'utf8')
    .split('\n').filter((line) => line && !line.startsWith('#')).map((line) => line.split('|'));
  let one = 0;
  for (const [country, currency, app, first, second] of [...told,
    ['GB', 'GBP', 'MONZO', 'You sent £20.00 to Sam Lee', 'Sam Lee received your £20.00']]) {
    const together = await twoDaysApart(country, currency, app, first, second, 10);
    const apart = await twoDaysApart(country, currency, app, first, second, 80);
    assert.deepEqual([together.pages, apart.pages], [1, 2], 'premise');
    assert.deepEqual(apart.ledger, together.ledger, `${country} ${app}: ${first}`);
    if (together.ledger.filter((line) => !line.startsWith('asked')).length === 1) one += 1;
  }
  assert.ok(one > 20, 'premise: two messages, one payment');
});

test('a text that was stored or delivered twice is one payment, wherever a page ends', async () => {
  const words = 'Purchase of AED 777.00 at IKEA with Debit Card ending 1234';
  for (const [how, second] of [
    ['stored twice', (id, at) => [id + 1, 'ADCB', words, at + 400]],
    ['delivered twice', (id, at) => [id + 7, 'ADCB', `${words}. Avl balance AED 4,321.10`, at + 6 * MINUTE]],
  ]) {
    for (const before of [46, 47, 48, 49]) {
      const at = NOW - 3 * DAY + before * HOUR;
      const mine = lastOpen(NOW - 5 * DAY);
      const first = [3_000, 'ADCB', second(3_000, at)[2], at];
      mine.receive(...many(before, NOW - 3 * DAY, chat), first, second(3_000, at), ...many(9, at + HOUR, (id, when) => chat(id + 1_000, when)));
      await mine.refresh();
      assert.equal(mine.state.transactions.length, 1, `${how}, after ${before} others`);
      await mine.refreshAfterUpdate();
      assert.equal(mine.state.transactions.length, 1, `${how}, after ${before} others, and read again`);
    }
  }
});

test('a page ends at a long pause, and no later than after 128 messages', () => {
  const times = (...gaps) => gaps.reduce((all, gap) => [...all, all.at(-1) + gap], [0]);
  const gaps = (count, gap) => Array(count).fill(gap);
  const ends = (...list) => pageEndsIn(times(...list.flat()), 10).map(({ end, next }) => [end, next]);
  assert.deepEqual(pageEndsIn([], 10), []);
  assert.deepEqual(ends(gaps(47, 60)), [], '48 are one page');
  assert.deepEqual(ends(gaps(48, 60)), [[47 * 60, 48 * 60]]);
  assert.deepEqual(ends(gaps(100, 60)), [[47 * 60, 48 * 60], [95 * 60, 96 * 60]]);
  assert.deepEqual(ends(gaps(50, 1), 60, gaps(30, 1)), [[50, 110]], 'not among those that came together');
  assert.deepEqual(ends(gaps(120, 1)), [], 'all that is left, without a pause');
  assert.deepEqual(ends(gaps(99, 1), 5, gaps(100, 1)), [[99, 104]], 'without a long one, at the longest there is');
});

test('a bank app\'s notice is read with the texts of its own time', async () => {
  const start = NOW - 4 * DAY;
  const mine = lastOpen(start - DAY);
  mine.receive(...many(120, start, (id, at) => (id === 1_060 ? payment : chat)(id, at), 30 * MINUTE));
  const text = payment(1_060, start + 60 * 30 * MINUTE);
  mine.notify({ id: 'notice-of-the-same-payment', pkg: 'com.adcb.nexgen', title: 'ADCB', text: text[2], ts: text[3] - 40_000 });
  mine.notify({ id: 'notice-of-another-payment-1', pkg: 'com.adcb.nexgen', title: 'ADCB', text: payment(44, 0)[2], ts: start + HOUR + MINUTE });
  await mine.scan();
  assert.deepEqual(ledger(mine), ['expense 6400 Carrefour'], 'the first page');
  await mine.behind();
  assert.deepEqual(ledger(mine), [`expense ${20 + 1_060 % 700}00 Carrefour`, 'expense 6400 Carrefour'].sort());
});

// ── What waits ─────────────────────────────────────────────────────────────

test('a question that finds no room waits by itself: its message alone is read again, once there is room', async () => {
  const mine = phone(many(55, NOW - 5 * DAY, unclear));
  await mine.refresh();
  assert.equal(asked(mine).length, 50);
  assert.equal(mine.state.inboxCatchUp.waiting.length, 5);
  const waiting = many(55, NOW, unclear).map(([id]) => id).filter((id) => !asked(mine).includes(id));

  for (let opening = 0; opening < 3; opening++) assert.deepEqual(await mine.readDuring(mine.refresh), [], 'nothing is read meanwhile');
  mine.receive(payment(5_000, NOW - HOUR));
  assert.deepEqual(await mine.readDuring(mine.refresh), [5_000], 'and a new payment does not wait either');
  assert.equal(booked(mine, 5_000), 1);

  reopened(mine);
  answer(mine, 2);
  const two = await mine.readDuring(mine.refresh);
  assert.equal(two.length, 2);
  assert.ok(two.every((id) => waiting.includes(id) && asked(mine).includes(id)), 'two places, two of those that waited');
  assert.equal(mine.state.inboxCatchUp.waiting.length, 3);
  answer(mine);
  await mine.refresh();
  assert.deepEqual(asked(mine), waiting.filter((id) => !two.includes(id)));
  assert.equal(mine.state.inboxCatchUp, undefined, 'each was asked once');
  answer(mine);
  assert.deepEqual(await mine.readDuring(mine.refresh), []);
  assert.deepEqual(asked(mine), []);
});

test('a question that a pasted message pushed out of Review is asked again', async () => {
  const mine = phone(many(50, NOW - 5 * DAY, unclear));
  await mine.refresh();
  const before = asked(mine);
  assert.equal(before.length, 50);
  const pasted = tray.prepareUniversalReviewAlert({ id: 'pasted_message_0001', sourceKey: 'pasted_message_source_0001', observedAt: NOW,
    channel: 'paste', parserVersion: PARSER_VERSION, event: inspectGenericBankEventForReview(unclear(77, NOW)[2], 'ADCB') });
  assert.ok(pasted, 'premise');
  mine.act({ type: 'setReviewTray', reviewTray: tray.admitPreparedReviewAlerts(mine.state.reviewTray, [pasted], Date.now()).state });
  const lost = before.filter((id) => !asked(mine).includes(id));
  assert.equal(lost.length, 1, 'premise: it took the place of another');

  answer(mine, 1);
  await mine.refresh();
  assert.ok(asked(mine).includes(lost[0]));
  assert.equal(mine.state.inboxCatchUp, undefined);
});

test('a bank app\'s notice that waits for room in Review is not read at every opening', async () => {
  const notice = (number) => ({ id: `notice-without-room-${number}`, pkg: 'com.adcb.nexgen', title: 'ADCB', text: unclear(300 + number, 0)[2], ts: NOW - HOUR + number });
  const mine = phone(many(49, NOW - 5 * DAY, unclear));
  await mine.refresh();
  for (let number = 1; number <= 4; number++) mine.notify(notice(number));
  const read = () => mine.readDuring(mine.refresh);
  assert.equal((await read()).length, 4);
  assert.equal(asked(mine).length, 50, 'one of them found room');

  assert.deepEqual([await read(), await read()], [[], []]);
  mine.notify({ ...notice(9), text: payment(44, 0)[2] });
  assert.deepEqual(await read(), [notice(9).id], 'a new notice is read at once');
  assert.ok(mine.state.transactions.some((row) => row.amountFils === 6_400));
  answer(mine, 1);
  assert.equal((await read()).length, 1, 'one place, one notice');
  answer(mine);
  assert.equal((await read()).length, 2);
  assert.equal(asked(mine).length, 2, 'the others');
  assert.deepEqual(await read(), []);
});

test('a phone that gives no messages for a while costs none of what is still to be read', async () => {
  // Android can keep an inbox back from an app, and answers with nothing instead of an error.
  const silent = async (mine) => {
    const kept = inbox().splice(0);
    await mine.refresh();
    inbox().push(...kept);
  };
  const away = lastOpen(NOW - 20 * DAY);
  away.receive(...many(200, NOW - 10 * DAY, payment));
  await away.scan();
  await silent(away);
  await away.refresh();
  assert.equal(away.state.transactions.length, 200, 'what is new');

  away.update();
  await silent(away);
  assert.equal(away.state.recentRereadParserVersion, PARSER_VERSION - 1, 'nothing was read again');
  await away.refresh();
  assert.equal(away.state.recentRereadParserVersion, PARSER_VERSION);

  const questions = phone(many(62, NOW - 5 * DAY, unclear));
  await questions.refresh();
  answer(questions);
  await silent(questions);
  assert.equal(questions.state.inboxCatchUp.waiting.length, 12);
  await questions.refresh();
  assert.equal(asked(questions).length, 12, 'the questions that waited');
});

test('a message read again is asked about where a new one would be added and checked later', async (t) => {
  // "Checking": the balance of a later message settles it. What is read again is older than all that is still to come.
  t.after(home);
  const paid = [7, 'AD-HDFCBK', 'Debit card 1234 payment INR 234.00 BIGBASKET', NOW - 2 * DAY];
  const open = (lastScanTs) => abroad(lastOpen(lastScanTs, [paid]), 'IN', 'INR');
  const fresh = open(NOW - 3 * DAY);
  await fresh.refresh();
  assert.deepEqual(fresh.state.transactions.map((row) => [row.amountFils, row.bestEffort.format.split(':')[0]]), [[23_400, 'checking']], 'premise');
  const passed = open(NOW - DAY);
  await passed.refreshAfterUpdate();
  assert.equal(passed.state.transactions.length, 0);
  assert.deepEqual(asked(passed), [7]);
});

// ── What is saved of it ────────────────────────────────────────────────────

const stretch = (sinceMs, untilMs = 900, parserVersion = 77) => ({ sinceMs, untilMs, parserVersion });

test('a page moves on only the stretch it was read from, whatever another scan left meanwhile', () => {
  const { applyInboxCatchUp } = catchUp;
  const from = stretch(100);
  assert.deepEqual(plain(applyInboxCatchUp({ again: from }, { read: { from, next: 400 } })), { again: stretch(400) });
  assert.equal(applyInboxCatchUp({ again: from }, { read: { from, next: null } }), undefined);
  const other = stretch(50, 950, 78);
  assert.deepEqual(plain(applyInboxCatchUp({ again: other }, { read: { from, next: null } })), { again: other });
  assert.equal(applyInboxCatchUp(undefined, { read: { from, next: 400 } }), undefined, 'of an erased ledger nothing is left');

  assert.deepEqual(plain(applyInboxCatchUp({ again: from }, { unread: true })), { unread: true, again: from });
  assert.deepEqual(plain(applyInboxCatchUp({ unread: true, again: from }, { waiting: [5] })), { unread: true, waiting: [5], again: from });
  assert.deepEqual(plain(applyInboxCatchUp({ unread: true, waiting: [5] }, { unread: false })), { waiting: [5] });
});

test('a newer message reader begins its two weeks again, with what the last one had not come to', () => {
  const { applyInboxCatchUp } = catchUp;
  const next = stretch(300, 990, 78);
  assert.deepEqual(plain(applyInboxCatchUp(undefined, { again: next })), { again: next });
  assert.deepEqual(plain(applyInboxCatchUp({ again: stretch(400) }, { again: next })), { again: next });
  assert.deepEqual(plain(applyInboxCatchUp({ again: stretch(200) }, { again: next })), { again: stretch(200, 990, 78) });
  const underWay = stretch(600, 990, 78);
  assert.deepEqual(plain(applyInboxCatchUp({ again: underWay }, { again: next })), { again: underWay }, 'the same one does not');
});

test('a question that is open when a backup is made is asked again on the next phone', async () => {
  const messages = [...many(30, NOW - 10 * DAY, payment), unclear(700, NOW - 5 * DAY), unclear(701, NOW - 2 * DAY), unclear(702, NOW - DAY)];
  const mine = phone(messages);
  await mine.refreshAfterUpdate();
  answer(mine, 1);
  const [settled, ...open] = [700, 701, 702].sort((a, b) => Number(asked(mine).includes(a)) - Number(asked(mine).includes(b)));
  assert.deepEqual(asked(mine), open, 'premise: two are open, one is answered');
  const file = exportBackup(mine.state);
  assert.deepEqual(JSON.parse(file).data.inboxCatchUp.waiting.sort(), messages.filter(([id]) => open.includes(id)).map((row) => row[3]).sort());
  assert.doesNotMatch(file, /HARBOUR|refund/, 'when they came, and not a word of them');

  const next = phone(messages);
  next.act({ type: 'restore', state: { ...store.parseBackupForRestore(file), pro: true, reviewTray: next.state.reviewTray } });
  await next.refresh();
  assert.deepEqual(asked(next), open);
  assert.ok(!asked(next).includes(settled));
  assert.equal(next.state.transactions.length, 30);
  assert.equal(next.state.inboxCatchUp, undefined);

  const same = mine.act({ type: 'restore', state: { ...store.parseBackupForRestore(file), pro: true, reviewTray: mine.state.reviewTray } });
  assert.equal(same.inboxCatchUp.waiting.length, 2);
  await mine.refresh();
  assert.deepEqual([asked(mine), mine.state.inboxCatchUp], [open, undefined], 'on the same phone they still stand there, once');
});

test('a waiting message that finds no room again goes to the end, and is never listed twice', () => {
  const { applyInboxCatchUp } = catchUp;
  assert.deepEqual(plain(applyInboxCatchUp({ waiting: [1, 2, 3] }, { reread: [1, 2], waiting: [2, 4, 4] })), { waiting: [3, 2, 4] });
  assert.equal(applyInboxCatchUp({ waiting: [1] }, { reread: [1] }), undefined);
  const full = applyInboxCatchUp(undefined, { waiting: Array.from({ length: 2_010 }, (_, i) => i + 1) });
  assert.equal(full.waiting.length, 2_000);
  assert.equal(full.waiting[0], 11, 'the oldest are let go of');
});

test('damaged progress is dropped, and the ledger it came with still opens', () => {
  const { normalizeInboxCatchUp } = catchUp;
  const good = { unread: true, waiting: [5, 6], again: stretch(50) };
  assert.deepEqual(plain(normalizeInboxCatchUp(good)), good);
  for (const damaged of [undefined, null, 7, 'x', [], {}, { unread: 'x', again: { sinceMs: 1 }, waiting: 'x' },
    { again: stretch(-1) }, { again: stretch(1, 'x') }, { again: stretch(1, 2, null) }, { waiting: [0, -4, 1.5, '7', null] }]) {
    assert.equal(normalizeInboxCatchUp(damaged), undefined, JSON.stringify(damaged));
  }
  assert.deepEqual(plain(normalizeInboxCatchUp({ unread: 1, again: 'x', waiting: [5, 'x', 5] })), { waiting: [5] });

  const mine = phone([payment(1, NOW - DAY)]);
  mine.state = reducer({ hydrated: false, transactions: [], accounts: [] }, { type: 'hydrate', state: { ...mine.state, inboxCatchUp: { again: 'x' } } });
  assert.equal('inboxCatchUp' in mine.state, false);
});
