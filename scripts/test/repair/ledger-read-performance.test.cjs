'use strict';
// The per-row money questions are remembered and asked in a cheaper order. Neither may
// change an answer: every total on every screen is built from them.
const test = require('node:test');
const assert = require('node:assert/strict');
const transfers = require('../build/transfer-reconciliation');
const ledger = require('../build/ledger');
const filter = require('../build/transaction-filter');
const path = require('node:path');
const { capturedCardSpendFils } = require('./load-typescript.cjs')(path.resolve(__dirname, '../../../src/lib/money-places.ts'),
  { '@/lib/format': require('../build/format'), '@/lib/ledger': ledger, '@/lib/period': require('../build/period') });
const { reissueSuggestions } = require('../build/cards');
const { isSubscriptionDismissed } = require('../build/subscriptions');

const evidence = { version: 1, currency: 'AED', attribution: 'source' };
const decision = (ownership) => ({ version: 1, ownership, decidedAt: 1 });
const FIELDS = {
  type: ['expense', 'income'],
  title: ['Carrefour', 'Outgoing transfer', 'Own account transfer', 'Salary', 'Card payment', ' cash deposit '],
  category: ['other', 'groceries', 'business', 'salary', 'cash-withdrawal', 'investing'],
  source: ['sms', 'manual', undefined], smsKey: [undefined, 'k'], isTransfer: [undefined, true, false],
  cardPaymentSide: [undefined, 'debit'], paymentFlowSide: [undefined, 'receipt'],
  transferEvidence: [undefined, evidence, { ...evidence, explicitOwn: true }, { ...evidence, explicitExternal: true }, { version: 9 }],
  transferDecision: [undefined, decision('own'), decision('external'), decision('none'), { version: 1, ownership: 'own' }],
};
/** Repeatable, so a failure names the same row twice. */
function sampler(seed) {
  let n = seed;
  return (list) => { n = (n * 1103515245 + 12345) & 0x7fffffff; return list[(n >> 8) % list.length]; };
}
const random = (pick, id) => ({ id: `t${id}`, amountFils: 100 + id, date: '2026-08-10', accountId: pick(['a', 'b', 'gone', ledger.UNASSIGNED_INCOME_ACCOUNT_ID]),
  ...Object.fromEntries(Object.entries(FIELDS).map(([key, values]) => [key, pick(values)]).filter(([, value]) => value !== undefined)) });
const fresh = (row) => ({ ...row });
const verdict = (row) => [transfers.isTransferCandidate(row), transfers.transferDeclined(row), transfers.transferOwnership(row), transfers.transferOutsideTotals(row)];

/** `countsInTotals` as it was written before the answers were joined up. */
function countsReference(row, live, internal) {
  if (row.accountId === ledger.UNASSIGNED_INCOME_ACCOUNT_ID && row.type !== 'income') return false;
  if (ledger.isTransfer(row)) return false;
  if (transfers.isTransferCandidate(row) && transfers.transferOwnership(row) === 'unknown') return false;
  if (ledger.isMoneyMovementOnly(row)) return false;
  if (live && !live.has(row.accountId) && !ledger.isUnassignedIncome(row) && !transfers.isUnassignedTransferAccount(row.accountId)) return false;
  return !internal?.has(row.id);
}

test('a remembered row answers exactly as a row never seen before', () => {
  const pick = sampler(7);
  const seen = new Set();
  for (let i = 0; i < 20_000; i++) {
    const row = random(pick, i);
    verdict(row);
    assert.deepEqual(verdict(row), verdict(fresh(row)), JSON.stringify(row));
    seen.add(verdict(row).join());
  }
  assert.ok(seen.size >= 6, `the sample reaches every kind of row (${[...seen].join(' | ')})`);
});

test('a row edited in place is judged again, whichever field changed', () => {
  const pick = sampler(11);
  for (let i = 0; i < 4_000; i++) {
    const row = random(pick, i);
    verdict(row);
    for (const [key, values] of Object.entries(FIELDS)) {
      row[key] = pick(values);
      assert.deepEqual(verdict(row), verdict(fresh(row)), `${key}: ${JSON.stringify(row)}`);
    }
  }
});

test('a correction inside the transfer details is judged again', () => {
  const pick = sampler(17);
  const card = { last4: '1234', kind: 'account' };
  const edits = [
    (e) => { e.currency = 'not a currency'; }, (e) => { e.currency = 'AED'; }, (e) => { e.explicitOwn = true; }, (e) => { delete e.explicitOwn; },
    (e) => { e.counterparty = { ...card }; }, (e) => { e.counterparty.last4 = 'bad'; }, (e) => { e.counterparty.last4 = '1234'; },
    (e) => { e.counterparty = 'last4'; }, (e) => { e.counterparty = {}; }, (e) => { delete e.counterparty; }, (e) => { e.explicitExternal = true; }, (e) => { e.version = 2; },
  ];
  let changed = 0;
  for (let i = 0; i < 2_000; i++) {
    const row = { ...random(pick, i), transferEvidence: { ...evidence }, transferDecision: pick([undefined, decision('own')]) };
    let before = verdict(row);
    for (const edit of [...edits, () => { if (row.transferDecision) row.transferDecision.ownership = 'none'; }]) {
      edit(row.transferEvidence);
      const now = verdict(row);
      assert.deepEqual(now, verdict(structuredClone(row)), JSON.stringify(row));
      if (now.join() !== before.join()) changed += 1;
      before = now;
    }
  }
  assert.ok(changed > 1000, 'the edits do change answers');
});

test('countsInTotals gives the answer of the separate questions it replaced', () => {
  const pick = sampler(13);
  const live = new Set(['a', 'b', ledger.UNASSIGNED_INCOME_ACCOUNT_ID]);
  const internal = new Set(Array.from({ length: 3000 }, (_, i) => `t${i * 7}`));
  let counted = 0;
  for (let i = 0; i < 20_000; i++) {
    const row = random(pick, i);
    for (const args of [[], [live], [live, internal], [undefined, internal]]) {
      assert.equal(ledger.countsInTotals(row, ...args), countsReference(fresh(row), ...args), JSON.stringify(row));
    }
    if (ledger.countsInTotals(row)) counted += 1;
  }
  assert.ok(counted > 1000 && counted < 19_000, 'both answers occur');
});

/** A row that says when anything but its date and account is read. */
function watched(row, reads) {
  return new Proxy(row, { get(target, key) {
    if (key !== 'date' && key !== 'accountId') reads.push([target.id, key]);
    return target[key];
  } });
}

test('this month\'s card spending reads only this month\'s rows, in any order', () => {
  const now = new Date(2026, 7, 20, 12);
  const make = (id, date, amountFils, accountId = 'card') => ({ id, date, amountFils, accountId, title: 'Shop', type: 'expense', category: 'other', source: 'sms', smsKey: id });
  const rows = [make('5', '2026-09-01', 5), make('4', '2026-08-20', 40), make('3', '2026-08-01', 30), make('x', '2026-08-01', 9, 'other'), make('2', '2026-07-31', 20), make('1', '2025-08-10', 10)];
  for (const list of [rows, [...rows].reverse(), [rows[1], rows[5], rows[2], rows[0], rows[4], rows[3]]]) {
    const reads = [];
    const totals = capturedCardSpendFils(list.map((row) => watched(row, reads)), new Set(['card']), now);
    assert.deepEqual([...totals], [['card', 70]]);
    assert.deepEqual([...new Set(reads.map(([id]) => id))].sort(), ['3', '4']);
  }
});

test('with no open statement the reissue check does not walk the ledger', () => {
  const reads = [];
  const card = { id: 'c', name: 'Card', kind: 'card', cardType: 'credit', bankName: 'FAB', last4: '1234', openingFils: 0 };
  const row = watched({ id: '1', date: '2026-08-10', amountFils: 5, accountId: 'c', title: 'Shop', type: 'expense', category: 'other' }, reads);
  assert.deepEqual(reissueSuggestions({ transactions: [row], accounts: [card], cardDues: [] }, new Date(2026, 7, 20)), []);
  assert.equal(reads.filter(([, key]) => key === 'type').length, 0);
});

test('dismissals: none recorded is a quick no; recorded ones still match', () => {
  const sub = { title: 'Netflix' };
  assert.equal(isSubscriptionDismissed(sub, []), false);
  assert.equal(isSubscriptionDismissed(sub, new Set()), false);
  assert.equal(isSubscriptionDismissed(sub, [' NETFLIX ']), true);
  assert.equal(isSubscriptionDismissed(sub, new Set(['netflix'])), true);
  assert.equal(isSubscriptionDismissed(sub, new Set(['spotify'])), false);
});

test('search text written ahead finds exactly what a cold search finds', () => {
  const pick = sampler(17);
  const rows = Array.from({ length: 400 }, (_, i) => ({ ...random(pick, i), title: pick(['Carrefour', 'مطعم الريف', 'Café Bateel', 'Outgoing transfer', 'Uber']), date: `2026-08-${String(28 - Math.floor(i / 20)).padStart(2, '0')}` }));
  const names = new Map([['a', 'FAB 4821'], ['b', 'Liv']]);
  const index = () => filter.createTransactionFilterIndex(rows, 'en', names);
  const search = (built, query) => filter.projectTransactionFilter(built, { type: null, categories: new Set(), accountId: null, datePreset: 'all', dateFrom: null, dateTo: null, minFils: null, sort: 'newest' },
    { query, merchant: null, smsOnly: false, currentKey: '2026-08', period: { mode: 'all' }, live: new Set(['a', 'b']), internal: new Set(), corroborating: new Set() });
  const warm = index();
  assert.equal(warm.warmSearch(() => false), true);
  const partly = index();
  let turns = 0;
  assert.equal(partly.warmSearch(() => ++turns === 3), false, 'it stops when asked');
  for (const query of ['carrefour', 'cafe', '4821', 'مطعم', 'transfer', 'liv uber', 'zzz', '1.05']) {
    const cold = search(index(), query);
    assert.deepEqual(search(warm, query), cold, query);
    assert.deepEqual(search(partly, query), cold, query);
  }
  assert.ok(search(warm, 'cafe').filtered.length > 0);
  let slices = 1;
  while (!partly.warmSearch(() => true)) slices += 1;
  assert.ok(slices > 5, 'each turn picks up where the last one stopped');
});

test('the remembered capture deadline is a local time: another time zone gives another label', () => {
  const { freeCaptureCopy } = require('./load-typescript.cjs')(path.resolve(__dirname, '../../../src/lib/free-capture-copy.ts'), { '@/lib/purchases': { TRIAL_DURATION_MS: 3 * 86_400_000 } });
  const start = Date.UTC(2026, 7, 1, 14, 13);
  const zone = process.env.TZ;
  try {
    process.env.TZ = 'Asia/Dubai';
    assert.match(freeCaptureCopy(start, 'en').endLabel, /18:13/);
    process.env.TZ = 'America/New_York';
    assert.match(freeCaptureCopy(start, 'en').endLabel, /10:13/);
  } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
});
