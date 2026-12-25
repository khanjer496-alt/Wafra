'use strict';
// When the last backup was made, and when Wafra may mention one. A backup file
// is the only way to a new phone, so the date must never claim a file nobody
// has, and the reminder must not nag. Real store, reducer, demo data and
// backup code. Synthetic data. Requires `bash scripts/test/build.sh`.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const vm = require('node:vm');
const { loadStore } = require('../../perf/load-store.cjs');

const { store, reducer, build } = loadStore();
const { backupReminder, backupFileTime, BACKUP_REMINDER_PAYMENTS } = build('backup-reminder');
const { settingsCopy } = build('settings-copy');

const NOW = Date.UTC(2026, 11, 23, 9);
const DAY = 86_400_000;
const AED = { schemaVersion: 2, currency: 'AED', exponent: 2 };

const payments = (count, from = 0) => Array.from({ length: count }, (_, index) => ({ id: `tx-${from + index}`, type: 'expense', amountFils: 500,
  category: 'other', accountId: 'a', title: 'Shop', date: '2026-12-01', source: 'manual' }));
const used = (days, count, fields = {}) => ({ trialStartTs: NOW - days * DAY, transactions: payments(count), ...fields });

/** A StoreProvider callback, lifted out of the shipping source. */
function storeCallback(name, bindings) {
  const file = path.join(__dirname, '../../../src/lib/store.tsx');
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let body;
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === name) body = node.initializer.arguments[0];
    ts.forEachChild(node, visit);
  };
  visit(source);
  assert.ok(body, `${name} found in store.tsx`);
  return vm.runInNewContext(ts.transpileModule(`(${body.getText(source)})`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, bindings);
}

/** A phone whose own store answers export and restore, as Settings calls them. */
function phone(fields = {}) {
  const ref = { current: reducer({ hydrated: false, transactions: [], accounts: [] }, { type: 'hydrate', state: {
    onboarded: true, language: 'en', marketId: 'AE', country: 'AE', ledgerMoney: AED, parserVersion: 999, recentRereadParserVersion: 999,
    accounts: [{ id: 'a', name: 'Cash', kind: 'cash', openingFils: 0, color: '#555555' }], transactions: payments(2), ...fields } }) };
  const dispatch = (action) => (ref.current = reducer(ref.current, action));
  return {
    dispatch,
    get state() { return ref.current; },
    exportBackup: storeCallback('exportBackup', { authoritativeState: ref }),
    restoreBackup: storeCallback('restoreBackup', { authoritativeState: ref, dispatch, parseBackupForRestore: store.parseBackupForRestore }),
  };
}

test('a reminder comes only when there is something to lose', () => {
  assert.equal(backupReminder(used(5, BACKUP_REMINDER_PAYMENTS), NOW), 'first');
  assert.equal(backupReminder(used(5, BACKUP_REMINDER_PAYMENTS - 1), NOW), null, 'a few payments in the first days');
  assert.equal(backupReminder(used(13.9, 1), NOW), null);
  assert.equal(backupReminder(used(14, 1), NOW), 'first', 'two weeks of use, however small the ledger');
  assert.equal(backupReminder(used(400, 0), NOW), null, 'nothing recorded, nothing to lose');
  assert.equal(backupReminder(used(2.9, 900), NOW), null, 'not on top of a first import: those are still in Messages');
  assert.equal(backupReminder({ ...used(0, 900), trialStartTs: 0 }, NOW), null, 'first use not known yet');
});

test('a recent backup, or "Not now", keeps it away for a month and no longer', () => {
  const ledger = (fields) => backupReminder(used(90, 50, fields), NOW);
  assert.equal(ledger({ lastBackupAt: NOW - 29.9 * DAY }), null);
  assert.equal(ledger({ lastBackupAt: NOW - 30 * DAY }), 'again');
  assert.equal(ledger({ backupReminderDismissedAt: NOW - 29.9 * DAY }), null);
  assert.equal(ledger({ backupReminderDismissedAt: NOW - 30 * DAY }), 'first');
  assert.equal(ledger({ lastBackupAt: NOW - 200 * DAY, backupReminderDismissedAt: NOW - DAY }), null);
  // A phone whose clock once ran a year ahead is not silenced for a year.
  assert.equal(ledger({ lastBackupAt: NOW + 365 * DAY }), 'again');
  assert.equal(ledger({ backupReminderDismissedAt: NOW + 365 * DAY }), 'first');
});

test('demo data is never worth a backup, but payments the person adds to it are', () => {
  const mine = phone({ trialStartTs: NOW - 90 * DAY });
  mine.dispatch({ type: 'loadDemo', state: { ...storeDemo(), trialStartTs: mine.state.trialStartTs } });
  assert.ok(mine.state.transactions.length > 100, 'premise: a full demo');
  assert.equal(backupReminder(mine.state, NOW), null);
  assert.equal(backupReminder({ ...mine.state, transactions: [...mine.state.transactions, ...payments(1)] }, NOW), 'first');
});
/** Exactly what "Load demo data" puts in the ledger. */
function storeDemo() {
  const seed = build('seed');
  const now = new Date(NOW);
  const transactions = seed.generateSeedTransactions(now);
  return { accounts: seed.generateSeedAccounts(now, transactions), transactions, budgets: seed.SEED_BUDGETS, bills: seed.SEED_BILLS,
    cardDues: seed.generateSeedCardDues(now, transactions), goals: [], onboarded: true, userName: 'there' };
}

test('the date of the last backup is this phone\'s own: never in a file, kept by a restore and by demo data, gone with an erase', () => {
  const mine = phone();
  mine.dispatch({ type: 'backupMade', at: NOW - DAY });
  mine.dispatch({ type: 'dismissBackupReminder', at: NOW - 2 * DAY });
  const file = mine.exportBackup();
  const { data } = JSON.parse(file);
  assert.equal('lastBackupAt' in data, false);
  assert.equal('backupReminderDismissedAt' in data, false);

  const older = JSON.stringify({ ...JSON.parse(file), exportedAt: new Date(NOW - 100 * DAY).toISOString() });
  assert.equal(mine.restoreBackup(older), true);
  assert.equal(mine.state.lastBackupAt, NOW - DAY, 'an older file does not undo the newer one');
  assert.equal(mine.state.backupReminderDismissedAt, NOW - 2 * DAY);

  mine.dispatch({ type: 'loadDemo', state: storeDemo() });
  assert.deepEqual([mine.state.lastBackupAt, mine.state.backupReminderDismissedAt], [NOW - DAY, NOW - 2 * DAY]);

  mine.dispatch({ type: 'clearAll' });
  assert.equal('lastBackupAt' in mine.state, false);
  assert.equal('backupReminderDismissedAt' in mine.state, false);
});

test('restoring a file on a new phone counts as a backup from the day the file was made', () => {
  const made = Date.now() - 3 * DAY;
  const file = (exportedAt) => JSON.stringify({ ...JSON.parse(phone().exportBackup()), exportedAt });
  const restored = (exportedAt) => {
    const mine = phone();
    assert.equal(mine.restoreBackup(file(exportedAt)), true);
    return mine.state.lastBackupAt;
  };
  assert.equal(restored(new Date(made).toISOString()), made);
  assert.equal(restored(undefined), undefined, 'a file that says nothing proves nothing about when');
  assert.equal(restored('soon'), undefined);
  const before = Date.now();
  const ahead = restored(new Date(before + 400 * DAY).toISOString());
  assert.ok(ahead >= before && ahead <= Date.now(), 'a file from a phone whose clock ran ahead is dated today');
  assert.equal(backupFileTime(5), undefined);

  // What a file claims about this phone's own reminder is ignored.
  const claims = JSON.parse(file(new Date(made).toISOString()));
  Object.assign(claims.data, { lastBackupAt: NOW + 900 * DAY, backupReminderDismissedAt: NOW });
  const mine = phone();
  assert.equal(mine.restoreBackup(JSON.stringify(claims)), true);
  assert.deepEqual([mine.state.lastBackupAt, mine.state.backupReminderDismissedAt], [made, undefined]);
});

test('the words exist in both languages, and what they say about Review is true', () => {
  for (const language of ['en', 'ar']) {
    const copy = settingsCopy(language);
    assert.ok(copy.backupLast('3 Dec 2026').includes('3 Dec 2026'));
    for (const key of ['backupKeptTitle', 'backupKeptBody', 'backupKeptYes', 'backupKeptNo', 'backupNone', 'backupWhy', 'backupWithoutReview', 'backupRemind', 'backupRemindLater']) {
      assert.equal(typeof copy[key], 'string', `${language}.${key}`);
      assert.doesNotMatch(copy[key], /!|[٠-٩]/, `${language}.${key}`);
      if (language === 'ar') assert.match(copy[key], /[\u0600-\u06ff]/, key);
    }
  }
  assert.equal('reviewTray' in JSON.parse(phone().exportBackup()).data, false);
});
