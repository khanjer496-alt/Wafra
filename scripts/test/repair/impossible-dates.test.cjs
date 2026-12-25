'use strict';
// Edit used to take any digits in the right shape, so a payment could be saved
// on 2026-13-45. It then belonged to no month, and one such row made the whole
// backup impossible to restore. The row gets its own day back when the ledger
// loads and when a file is restored; every other row is left exactly as it is.
// Runs the SHIPPING store. Synthetic data. Requires `bash scripts/test/build.sh`.
process.env.TZ = 'Asia/Dubai'; // Local-day convention: 21:30 UTC is already tomorrow here.
const assert = require('node:assert/strict');
const test = require('node:test');
const { loadStore } = require('../../perf/load-store.cjs');
const loadSource = require('../../universal-test/load-ts.cjs').createLoader();

const { store, reducer, build } = loadStore();
const { isRealISODate } = build('calendar-date');
const { isValidBackupState } = build('backup-validation');
const { monthKey } = build('format');
const { encryptBackup, readBackupFile, unlockBackup } = loadSource('@/lib/backup-file');

const LATE = Date.UTC(2026, 5, 30, 21, 30); // 1 July, 01:30 in Dubai
const ADDED = Date.UTC(2026, 2, 12, 6); // 12 March 2026
const account = { id: 'acc-bank', name: 'Sample account', kind: 'bank', openingFils: 0, color: '#123456' };
const captured = (id, date, fields = {}) => ({ id, type: 'expense', amountFils: 4_500, category: 'groceries',
  accountId: 'acc-bank', title: 'Corner shop', date, ts: LATE, source: 'sms', smsKey: `ha77t${LATE}`, ...fields });
const typed = (date, id = `tx-${ADDED}-3-421907`, fields = {}) => ({ id, type: 'expense', amountFils: 2_000, category: 'other',
  accountId: 'acc-bank', title: 'Cash', date, source: 'manual', ...fields });
const ledger = (transactions) => ({ accounts: [account], transactions, onboarded: true, language: 'en', marketId: 'AE',
  country: 'AE', ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 }, onlineLogosEnabled: true,
  parserVersion: 50, recentRereadParserVersion: 999 });

/** The next launch over a stored ledger, through the shipping migration and reducer. */
const launch = (transactions) => reducer({ hydrated: false, transactions: [], accounts: [] }, {
  type: 'hydrate', state: store.migratePersistedState(ledger(transactions), { reuseCompletedReparse: true }) });
const file = (transactions) => JSON.stringify({ app: 'wafra', version: 1, exportedAt: '2026-12-20T08:00:00.000Z', data: ledger(transactions) });
const byId = (rows, id) => rows.find((row) => row.id === id);

test('only days that exist on the calendar are real, and the backup check agrees', () => {
  for (const day of ['2026-01-01', '2026-12-31', '2024-02-29', '2000-02-29', '2026-04-30', '1999-11-30']) {
    assert.equal(isRealISODate(day), true, day);
    assert.equal(isValidBackupState({ transactions: [typed(day)] }), true, `backup check: ${day}`);
  }
  for (const day of ['2026-13-45', '2026-02-29', '2026-02-30', '2100-02-29', '2026-04-31', '2026-00-10', '2026-10-00', '2026-1-2',
    '12/04/2026', '2026-07-18T10:00:00', ' 2026-07-18', '2026-07-18\n', '٢٠٢٦-٠٧-١٨', '', null, undefined, 20260718, new Date(LATE)]) {
    assert.equal(isRealISODate(day), false, String(day));
    if (typeof day === 'string') assert.equal(isValidBackupState({ transactions: [typed(day)] }), false, `backup check: ${day}`);
  }
});

test('a bank payment edited to an impossible date goes back to its own local day on the next launch, and nothing else changes', () => {
  const good = captured('tx-a', '2026-06-29', { ts: LATE - 2 * 86_400_000, smsKey: `ha76t${LATE - 2 * 86_400_000}` });
  const broken = captured('tx-b', '2026-13-45', { userEdited: true, title: 'My shop', titleEdited: true, note: 'kept' });
  // Older imports kept the alert's time only inside its key.
  const old = captured('tx-c', '2026-02-31', { ts: undefined, smsKey: `s${LATE}-4500` });
  // The bank stated another day than the one the alert arrived on. That is a real day, so it stays.
  const stated = captured('tx-d', '2026-06-28', { smsKey: `ha78t${LATE}`, amountFils: 900, title: 'Bakery' });
  const state = launch([broken, old, good, stated].map((row) => JSON.parse(JSON.stringify(row))));

  assert.equal(monthKey(broken.date), '2026-13', 'before: the payment belongs to a month that does not exist');
  assert.deepEqual(byId(state.transactions, 'tx-b'), { ...broken, date: '2026-07-01' });
  assert.equal(byId(state.transactions, 'tx-c').date, '2026-07-01');
  assert.deepEqual(byId(state.transactions, 'tx-a'), good);
  assert.deepEqual(byId(state.transactions, 'tx-d'), stated);
  assert.deepEqual(state.transactions.map((row) => row.date), ['2026-07-01', '2026-07-01', '2026-06-29', '2026-06-28'],
    'the list stays newest first');
});

test('a payment typed in by hand has no bank time: it keeps the month that was typed, or the day it was added', () => {
  const rows = launch([
    typed('2026-02-30', 'tx-1773295200000-1-1'), typed('2028-02-30', 'tx-1773295200000-2-2'), typed('2026-04-00', 'tx-1773295200000-3-3'),
    typed('2026-13-45', `tx-${ADDED}-4-4`), typed('2026-00-10', `tx-${ADDED}-5-5`),
    // Nothing on this row says which day it was. Wafra never guesses one.
    typed('2026-31-12', 'seed-9'),
  ]).transactions;
  assert.equal(byId(rows, 'tx-1773295200000-1-1').date, '2026-02-28');
  assert.equal(byId(rows, 'tx-1773295200000-2-2').date, '2028-02-29');
  assert.equal(byId(rows, 'tx-1773295200000-3-3').date, '2026-04-01');
  assert.equal(byId(rows, `tx-${ADDED}-4-4`).date, '2026-03-12');
  assert.equal(byId(rows, `tx-${ADDED}-5-5`).date, '2026-03-12');
  assert.equal(byId(rows, 'seed-9').date, '2026-31-12');
});

test('a ledger with only real dates is not rewritten at launch', () => {
  const rows = Array.from({ length: 400 }, (_, index) => captured(`tx-${index}`,
    new Date(Date.UTC(2026, 5, 30) - Math.floor(index / 3) * 86_400_000).toISOString().slice(0, 10)));
  const parsed = ledger(rows);
  const first = store.migratePersistedState({ ...parsed }, { reuseCompletedReparse: true });
  // The second launch carries the receipt of the first, as a stored ledger does.
  const second = store.migratePersistedState({ ...first, transferInternalIds: ['kept'] }, { reuseCompletedReparse: true });
  assert.equal(second.transactions, first.transactions, 'the same array, so storage has nothing to write');
  assert.deepEqual(second.transferInternalIds, ['kept'], 'and the saved transfer receipt still holds');
  const repaired = store.migratePersistedState({ ...first, transferInternalIds: ['stale'],
    transactions: [...first.transactions.slice(1), captured('tx-z', '2026-13-45')] }, { reuseCompletedReparse: true });
  assert.equal(repaired.transferInternalIds, undefined, 'a moved payment makes the saved transfer receipt stale');
});

test('a backup holding impossible dates restores, protected or not, with only those dates changed', async () => {
  const rows = [captured('tx-b', '2026-13-45', { userEdited: true }), typed('2026-02-30'),
    captured('tx-a', '2026-06-29', { smsKey: `ha76t${LATE}`, amountFils: 700 })];
  const content = file(rows);
  assert.equal(isValidBackupState(JSON.parse(content).data), false, 'as saved, the file holds days that do not exist');
  const expected = [{ ...rows[0], date: '2026-07-01' }, rows[2], { ...rows[1], date: '2026-02-28' }];

  const preview = readBackupFile(content, store.parseBackupForRestore);
  assert.equal(preview?.kind, 'preview');
  assert.deepEqual([preview.transactions, preview.firstDate, preview.lastDate], [3, '2026-02-28', '2026-07-01']);
  const password = 'Four words for a test';
  const unlocked = await unlockBackup(readBackupFile(await encryptBackup(content, password), store.parseBackupForRestore),
    password, store.parseBackupForRestore);
  assert.equal(unlocked?.kind, 'preview');
  assert.equal(unlocked.content, content, 'the file itself is passed on untouched');
  const restored = reducer(launch([]), { type: 'restore', state: store.parseBackupForRestore(unlocked.content) });
  assert.deepEqual(JSON.parse(JSON.stringify(restored.transactions)), expected);
});

test('a date the app could never have written still refuses the file', () => {
  for (const date of ['12/04/2026', '2026-07-18T10:00:00', null, 20260718]) {
    assert.equal(store.parseBackupForRestore(file([typed(date)])), null, String(date));
  }
  assert.equal(store.parseBackupForRestore(file([typed('2026-31-12', 'seed-9')])), null, 'nothing says which day it was');
  assert.equal(store.parseBackupForRestore(file([null])), null);
  assert.equal(store.parseBackupForRestore(JSON.stringify({ app: 'wafra', data: { transactions: 'x' } })), null);
});
