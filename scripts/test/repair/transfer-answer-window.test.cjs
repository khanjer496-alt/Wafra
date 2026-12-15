'use strict';
// Wafra asks about a transfer for 30 days of bank activity, then stops asking;
// the transfer still stays out of the totals until it is answered. Before
// 1.0.2 every unproven transfer of an imported history was asked about
// forever, so a phone with years of UAE alerts read "2821 transfers need an
// answer". Real parser, real importer, real reconciler and store reducer;
// synthetic alerts only (fixtures/uae-transfer-history.cjs).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const { loadStore } = require('../../perf/load-store.cjs');
const { uaeTransferHistory, DAY } = require('../fixtures/uae-transfer-history.cjs');

const { reducer, build } = loadStore();
const parser = build('launch-alert-parser');
const { buildImportPlan } = build('import-plan');
const { materializeImportBatch, applyMaterializedImportBatch } = build('ledger-import');
const core = build('transfer-reconciliation');
const ledger = build('ledger');
const markets = build('markets');
const { toISODate } = build('format');
const { isValidBackupState } = build('backup-validation');
const activityLib = build('transfer-activity');
const people = load(path.resolve(__dirname, '../../../src/lib/transfer-people.ts'), {
  '@/lib/transfer-activity': activityLib, '@/lib/transfer-reconciliation': core });

const NOW = Date.parse('2026-11-20T08:00:00Z');
markets.setActiveMarket('AE'); markets.setLedgerCurrency('AED', 2);
const emptyLedger = () => ({ hydrated: true, onboarded: true, privateMode: true, marketId: 'AE', country: 'AE',
  ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 }, accounts: [], transactions: [], budgets: [],
  cardDues: [], goals: [], bills: [], accountHints: {}, merchantOverrides: {}, notSubscriptions: [],
  parserVersion: 0, lastScanTs: 0 });
let sequence = 0;
/** A first history import of these alerts, exactly as the app runs it. */
function importHistory(messages, base = emptyLedger()) {
  const session = parser.createLaunchAlertSession({ overrides: {}, pinnedCurrency: 'AED', activeMarket: 'AE' });
  const parsed = messages.map(([sender, body, at]) => {
    const result = session.parse(body, sender, session.inspect(body, sender));
    assert.ok(result, `synthetic alert must parse: ${body.slice(0, 40)}`);
    return { ...result, raw: body, sender, smsTs: at, date: result.date ?? toISODate(new Date(at)), channel: 'inbox',
      sourceEventId: `a${100000 + ++sequence}` };
  });
  const plan = buildImportPlan(parsed, base, NOW, new Date(NOW));
  plan.batch.parserRereadComplete = true;
  return applyMaterializedImportBatch(base, materializeImportBatch(plan.batch, base, prefix => `${prefix}-${++sequence}`));
}
/** The same rows as Wafra 1.0.1 saved them: it never wrote the lapse mark. */
const as101 = rows => rows.map(row => {
  if (row.transferAnswerLapsed !== true) return row;
  const { transferAnswerLapsed: _mark, ...saved } = row;
  return saved;
});
const waitingOf = (transactions, accounts) => {
  const activity = activityLib.getTransferActivity(transactions, accounts, core.reconcileTransfers(transactions, accounts));
  return { activity, summary: people.transferWaitingSummary(activity), waiting: activity.filter(record => !record.confirmed) };
};
const totals = (transactions, accounts) => {
  const live = ledger.liveAccountIds(accounts);
  const internal = core.reconciliationInternalIds(core.reconcileTransfers(transactions, accounts));
  const sum = predicate => transactions.reduce((total, row) => total + (predicate(row, live, internal) ? row.amountFils : 0), 0);
  return { spent: sum(ledger.isSpending), income: sum(ledger.isIncome), cash: sum(ledger.countsInCashflowTotals) };
};

const history = importHistory(uaeTransferHistory(NOW));
// The window runs on when the newest bank alert in the ledger was received, not on a device clock.
const newestAlert = history.transactions.reduce((newest, row) => Math.max(newest, row.ts ?? 0), 0);
const cutoff = new Date(newestAlert - 30 * DAY).toISOString().slice(0, 10);

test('a four-year UAE history: thousands of transfers waited in 1.0.1, now only the last month’s', () => {
  const before = waitingOf(as101(history.transactions), history.accounts);
  const after = waitingOf(history.transactions, history.accounts);
  assert.equal(before.summary.transfers, 2400, 'the 1.0.1 count: every unproven transfer of four years');
  assert.ok(before.waiting.filter(record => record.transaction.date < cutoff).length > 2300, 'almost all of them older than a month');
  assert.equal(after.summary.transfers, after.waiting.length);
  assert.ok(after.summary.transfers > 0 && after.summary.transfers <= 60, `a month of transfers: ${after.summary.transfers}`);
  assert.deepEqual(after.waiting.map(record => record.transaction.id).sort(),
    before.waiting.filter(record => record.transaction.date >= cutoff).map(record => record.transaction.id).sort(),
    'exactly the transfers of the last 30 days of bank activity still wait');
  const lapsed = history.transactions.filter(row => row.transferAnswerLapsed === true);
  assert.equal(lapsed.length + after.waiting.length, 2400, 'every other one lapsed; none disappeared');
  assert.ok(lapsed.every(row => row.date < cutoff && core.transferAnswerLapsed(row) && !core.transferAwaitsAnswer(row)));
  assert.equal(core.reconcileTransfers(history.transactions, history.accounts).pendingIds.size, 0, 'nothing lapsed is queued');
});

test('what waited was only unnamed transfers: salary, ATM, card repayment and own moves are classified already', () => {
  const { waiting } = waitingOf(as101(history.transactions), history.accounts);
  const titles = new Set(waiting.map(record => record.transaction.title));
  assert.deepEqual([...titles].sort(), ['Bank transfer', 'Incoming transfer', 'Outgoing transfer', 'Outward remittance']);
  for (const title of ['Salary', 'ATM withdrawal', 'Card payment', 'Carrefour']) {
    const rows = history.transactions.filter(row => row.title === title);
    assert.ok(rows.length >= 48, title);
    assert.ok(rows.every(row => !core.isTransferCandidate(row)), `${title} is never a transfer question`);
  }
  const reconciliation = core.reconcileTransfers(history.transactions, history.accounts);
  const own = [...reconciliation.byId.values()].filter(assessment => assessment.status === 'confirmed-own');
  assert.equal(own.length, 96, 'the monthly FAB move between two known accounts is linked automatically, both legs');
  assert.ok(waiting.every(record => !own.some(assessment => assessment.id === record.transaction.id)));
});

test('lapsing changes no total: every row counts exactly as in 1.0.1 until it is answered', () => {
  const rows101 = as101(history.transactions);
  const live = ledger.liveAccountIds(history.accounts);
  const internal101 = core.reconciliationInternalIds(core.reconcileTransfers(rows101, history.accounts));
  const internal = core.reconciliationInternalIds(core.reconcileTransfers(history.transactions, history.accounts));
  assert.deepEqual([...internal].sort(), [...internal101].sort(), 'the same own moves and repayments');
  for (const [index, row] of history.transactions.entries()) {
    const before = rows101[index];
    for (const predicate of [ledger.countsInTotals, ledger.isSpending, ledger.isIncome, ledger.countsInCashflowTotals, ledger.isTransfer]) {
      assert.equal(predicate(row, live, internal), predicate(before, live, internal101), `${predicate.name} ${row.id}`);
    }
  }
  assert.deepEqual(totals(history.transactions, history.accounts), totals(rows101, history.accounts));
  const lapsed = history.transactions.filter(row => row.transferAnswerLapsed === true);
  assert.ok(lapsed.length > 2000 && lapsed.every(row => !ledger.countsInTotals(row, live, internal)),
    'a lapsed transfer is still out of Spending, Income and Net');
});

test('upgrade: a saved 1.0.1 ledger gets one pass; answered rows are untouched and outrank the mark', () => {
  const rows = as101(history.transactions);
  const oldWaiting = waitingOf(rows, history.accounts).waiting.map(record => record.transaction).filter(row => row.date < cutoff);
  const recentWaiting = waitingOf(rows, history.accounts).waiting.map(record => record.transaction).filter(row => row.date >= cutoff);
  const answers = new Map([
    [oldWaiting[0].id, 'external'], [oldWaiting[1].id, 'own'], [oldWaiting[2].id, 'none'], [recentWaiting[0].id, 'external'],
  ]);
  const saved = rows.map(row => answers.has(row.id)
    ? { ...row, transferDecision: { version: 1, ownership: answers.get(row.id), decidedAt: NOW - 400 * DAY } } : row);
  const persisted = { ...history, transactions: saved, transferNormalizationVersion: 2,
    transferInternalIds: [...core.reconciliationInternalIds(core.reconcileTransfers(saved, history.accounts))] };
  assert.equal(waitingOf(saved, history.accounts).summary.transfers, 2396, '1.0.1: 2,400 less the four answered');

  const hydrated = reducer({ hydrated: false, transactions: [], accounts: [] }, { type: 'hydrate', state: structuredClone(persisted) });
  assert.equal(hydrated.transferNormalizationVersion, core.TRANSFER_NORMALIZATION_VERSION);
  const byId = new Map(hydrated.transactions.map(row => [row.id, row]));
  for (const row of saved.filter(row => answers.has(row.id))) {
    assert.deepEqual(byId.get(row.id), row, `the answered row ${answers.get(row.id)} is exactly as saved`);
  }
  const marked = hydrated.transactions.filter(row => row.transferAnswerLapsed === true);
  assert.equal(marked.length, oldWaiting.length - 3, 'every old unanswered transfer, nothing else');
  assert.ok(marked.every(row => !row.transferDecision && row.date < cutoff));
  const { summary } = waitingOf(hydrated.transactions, hydrated.accounts);
  assert.equal(summary.transfers, recentWaiting.length - 1, 'Home now asks about the last month only');
  // Nothing about a row changes but the mark: money, routing, flags and links stay.
  for (const row of hydrated.transactions) {
    const { transferAnswerLapsed: _mark, ...rest } = row;
    const before = saved.find(other => other.id === row.id);
    assert.deepEqual(rest, before);
  }
  assert.deepEqual(hydrated.transferInternalIds.slice().sort(), persisted.transferInternalIds.slice().sort(),
    'the stored receipt of own moves and repayments is the same');
  // A second pass over the marked ledger changes nothing, even forced by an older receipt.
  assert.equal(core.normalizeTransferLinks(hydrated.transactions, hydrated.accounts), hydrated.transactions);
  const forced = reducer({ hydrated: false, transactions: [], accounts: [] },
    { type: 'hydrate', state: structuredClone({ ...hydrated, transferNormalizationVersion: 2 }) });
  assert.deepEqual(forced.transactions, hydrated.transactions);
  assert.deepEqual(forced.transferInternalIds, hydrated.transferInternalIds);
  const { hydrated: _flag, ...backup } = hydrated;
  assert.equal(isValidBackupState(backup), true, 'a backup carries the mark');
  const [first] = marked;
  assert.equal(isValidBackupState({ ...backup, transactions: [{ ...first, transferAnswerLapsed: 'yes' }] }), false,
    'only the literal mark restores');
});

test('answering a lapsed transfer still works, and Undo returns it to lapsed and uncounted', () => {
  const live = ledger.liveAccountIds(history.accounts);
  const row = history.transactions.find(candidate => candidate.transferAnswerLapsed === true && candidate.isTransfer === true);
  assert.equal(ledger.isSpending(row, live), false);
  const answer = ownership => core.applyTransferDecision(history.transactions, history.accounts, { ids: [row.id], ownership,
    now: NOW, expectedFingerprints: { [row.id]: core.transferFingerprint(row) } });
  const external = answer('external');
  const answered = external.find(candidate => candidate.id === row.id);
  assert.equal(core.transferAnswerLapsed(answered), false, 'an answer outranks the mark');
  assert.equal(ledger.isSpending(answered, live), true, 'someone else: spending');
  const own = answer('own').find(candidate => candidate.id === row.id);
  assert.equal(ledger.countsInTotals(own, live), false);
  assert.equal(core.normalizeTransferLinks(external, history.accounts).find(candidate => candidate.id === row.id).transferDecision.ownership,
    'external', 'normalization never touches an answer');
  const undone = core.applyTransferDecision(external, history.accounts, { ids: [row.id], ownership: null, now: NOW + 1,
    expectedFingerprints: { [row.id]: core.transferFingerprint(answered) } }).find(candidate => candidate.id === row.id);
  assert.equal(core.transferAnswerLapsed(undone), true);
  assert.equal(ledger.countsInTotals(undone, live), false, 'not counted again, and not asked again');
  assert.equal(core.transferAwaitsAnswer(undone), false);
});

test('the window runs on bank activity: a live transfer lapses once a month of newer alerts arrived, never on an edited date', () => {
  const accounts = [{ id: 'enbd', name: 'ENBD', kind: 'bank', bankName: 'Emirates NBD', last4: '5502', openingFils: 0 }];
  const transfer = (id, date) => ({ id, type: 'income', amountFils: 50_000, category: 'other', accountId: 'enbd',
    title: 'Incoming transfer', date, ts: Date.parse(`${date}T09:00:00Z`), source: 'sms', smsKey: `s${Date.parse(`${date}T09:00:00Z`)}-${id}`,
    transferEvidence: { version: 1, currency: 'AED', attribution: 'source', sourceBank: 'emirates-nbd' } });
  const purchase = (id, date, extra = {}) => ({ id, type: 'expense', amountFils: 2_000, category: 'dining', accountId: 'enbd',
    title: 'Cafe', date, ts: Date.parse(`${date}T12:00:00Z`), source: 'sms', smsKey: `s-${id}`, ...extra });
  const lapsed = rows => core.normalizeTransferLinks(rows, accounts).filter(row => row.transferAnswerLapsed === true).map(row => row.id);
  const rows = [transfer('t', '2026-10-01'), purchase('p1', '2026-10-30')];
  assert.deepEqual(lapsed(rows), [], '29 days of activity later it still waits');
  assert.deepEqual(lapsed([...rows, purchase('p2', '2026-11-01')]), ['t'], '31 days later it lapses');
  assert.deepEqual(lapsed([...rows, purchase('typed', '2027-06-01', { source: 'manual', smsKey: undefined })]), [],
    'a hand-typed future date is not bank activity');
  assert.deepEqual(lapsed([...rows, { ...purchase('edited', '2026-10-30'), date: '2027-11-01', userEdited: true }]), [],
    'nor a bank row whose date was edited or misread: the clock is when the alert arrived');
  assert.deepEqual(lapsed([...rows, { ...purchase('clock', '2026-10-20'), ts: Date.parse('2027-12-01T09:00:00Z') }]), [],
    'nor one received on a phone whose clock was a year ahead: held to its own date');
  const wrongClock = purchase('future-clock', '2026-10-20', { ts: Date.parse('2027-12-01T09:00:00Z') });
  assert.deepEqual(lapsed([wrongClock, ...rows, purchase('latest', '2026-11-01')]), ['t'],
    'a clamped clock cannot hide a newer valid alert at the unsorted tail');
  let reads = 0;
  const older = Array.from({ length: 1000 }, (_, i) => ({
    ...purchase('p-' + i, '2026-10-05'), get date() { reads++; return '2026-10-05'; },
  }));
  assert.equal(core.transferAnswersLapseWith([rows[1], ...older], [purchase('past', '2026-10-10')]), false);
  assert.equal(reads, 0, 'a clock already behind the newest valid one needs no date parse');
  const once = core.normalizeTransferLinks([...rows, purchase('p2', '2026-11-01')], accounts);
  assert.equal(core.normalizeTransferLinks(once, accounts), once, 'a second pass changes nothing');
});

test('a live capture a month later skips the fast path once to close the question, then takes it again', () => {
  const accounts = [{ id: 'enbd', name: 'ENBD', kind: 'bank', bankName: 'Emirates NBD', last4: '5502', openingFils: 0 }];
  const first = importHistory([
    ['ENBD', 'Dear Customer, AED 4,820.15 has been credited to your account 202XXX55XXX02 towards instant transfer. The available balance is AED 14,300.25.', Date.parse('2026-10-01T09:00:00Z')],
  ], { ...emptyLedger(), accounts, hydrationFinalizeVersion: 1 });
  const waiting = first.transactions.filter(core.transferAwaitsAnswer);
  assert.equal(waiting.length, 1);
  // A bank fee naming no card or account: an inert row, the incremental fast path's case.
  const fee = at => {
    const parsed = { kind: 'transaction', type: 'expense', merchant: 'Bank fee', amountFils: 1375, currency: 'AED',
      categoryGuess: 'other', categoryDeliberate: true, transferHint: false, card: null, date: toISODate(new Date(at)),
      smsTs: at, sender: 'FAB', channel: 'inbox', sourceEventId: `a${100000 + ++sequence}`, snapshotFils: null, snapshotKind: null,
      raw: 'Your account was debited AED 13.75 as service charge.' };
    return parsed;
  };
  const capture = (at, base) => {
    const plan = buildImportPlan([fee(at)], base, at, new Date(at));
    return applyMaterializedImportBatch(base, materializeImportBatch(plan.batch, base, prefix => `${prefix}-${++sequence}`));
  };
  const soon = capture(Date.parse('2026-10-20T09:00:00Z'), first);
  assert.equal(soon.transferInternalIds, first.transferInternalIds, 'the fast path carried the receipt forward');
  assert.equal(soon.transactions.find(row => row.id === waiting[0].id).transferAnswerLapsed, undefined, 'three weeks: still waiting');
  // ...unless the newer alert closes a month-old question, which only the canonical path marks.
  const later = capture(Date.parse('2026-11-15T09:00:00Z'), soon);
  assert.notEqual(later.transferInternalIds, soon.transferInternalIds, 'the canonical path ran');
  assert.equal(later.transactions.find(row => row.id === waiting[0].id).transferAnswerLapsed, true, 'a month and a half: lapsed');
  assert.equal(later.transferNormalizationVersion, core.TRANSFER_NORMALIZATION_VERSION);
  // The next fee the same day takes the fast path again: the cutoff did not move.
  const again = capture(Date.parse('2026-11-15T10:00:00Z'), later);
  assert.equal(again.transferInternalIds, later.transferInternalIds);
});

test('duplicate ids never lapse (only their review queue can tell them apart), and settled rows lose the mark', () => {
  const accounts = [
    { id: 'fab', name: 'FAB', kind: 'bank', bankName: 'FAB', last4: '1111', openingFils: 0 },
    { id: 'enbd', name: 'ENBD', kind: 'bank', bankName: 'Emirates NBD', last4: '5502', openingFils: 0 },
  ];
  const at = date => Date.parse(`${date}T09:00:00Z`);
  const row = (id, type, date, extra = {}) => ({ id, type, amountFils: 50_000, category: 'other', accountId: type === 'income' ? 'enbd' : 'fab',
    title: type === 'income' ? 'Incoming transfer' : 'Outgoing transfer', date, ts: at(date), source: 'sms', smsKey: `s${at(date)}-${id}-${type}`,
    ...(type === 'expense' ? { isTransfer: true } : {}),
    transferEvidence: { version: 1, currency: 'AED', attribution: 'source' }, ...extra });
  const recent = { id: 'recent', type: 'expense', amountFils: 2_000, category: 'dining', accountId: 'fab', title: 'Cafe',
    date: '2026-11-20', ts: at('2026-11-20'), source: 'sms', smsKey: 's-recent' };
  const duplicated = core.normalizeTransferLinks([row('dup', 'income', '2026-09-01'), row('dup', 'income', '2026-09-02'), recent], accounts);
  assert.ok(duplicated.every(tx => tx.transferAnswerLapsed === undefined));
  assert.equal(core.reconcileTransfers(duplicated, accounts).pendingIds.has('dup'), true, 'still in the review queue');
  // A mark left from before the id collided is removed.
  const collided = core.normalizeTransferLinks(duplicated.map(tx => tx.id === 'dup' ? { ...tx, transferAnswerLapsed: true } : tx), accounts);
  assert.ok(collided.every(tx => tx.transferAnswerLapsed === undefined));
  // A lapsed leg whose other side arrives later is settled by that evidence: the mark goes.
  const adcb = [{ id: 'a1', name: 'ADCB 1', kind: 'bank', bankName: 'ADCB', last4: '1111', openingFils: 0 },
    { id: 'a2', name: 'ADCB 2', kind: 'bank', bankName: 'ADCB', last4: '2222', openingFils: 0 }];
  const reference = { version: 1, currency: 'AED', attribution: 'source', reference: 'TRANSFER-123456' };
  const out = row('out', 'expense', '2026-09-01', { accountId: 'a1', transferEvidence: reference,
    captureInstrument: { last4: '1111', kind: 'account', bankIdentity: 'adcb' } });
  const today = { ...recent, accountId: 'a1' };
  const lone = core.normalizeTransferLinks([out, today], adcb);
  assert.equal(lone.find(tx => tx.id === 'out').transferAnswerLapsed, true);
  const into = row('in', 'income', '2026-09-01', { accountId: 'a2', transferEvidence: reference,
    captureInstrument: { last4: '2222', kind: 'account', bankIdentity: 'adcb' } });
  const paired = core.normalizeTransferLinks([...lone, into], adcb);
  assert.equal(core.reconcileTransfers(paired, adcb).byId.get('out').status, 'confirmed-own');
  assert.ok(paired.every(tx => tx.transferAnswerLapsed === undefined), 'settled by its other leg: no mark on either');
});
