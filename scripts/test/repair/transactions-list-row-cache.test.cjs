'use strict';
// The All-time Transactions list asks up to five transfer questions of every row in each of two passes (the
// transfer-id sweep and the projection). Each question re-ran the row's regex checks; now the verdict is
// computed once per row object, inside withTransferRowCache or out, until something in the row changes.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { core, ledger } = require('./load-transfer-ledger.cjs');

const root = path.resolve(__dirname, '../../..');
const NOW = Date.parse('2026-09-08T10:00:00Z');

/** A row whose `title` reads are counted: the verdict reads it several times, asking whether it changed only once. */
function countedRow(id, title = 'Carrefour') {
  let reads = 0;
  const row = { id, accountId: 'bank', type: 'expense', amountFils: 10000, category: 'groceries',
    source: 'sms', date: '2026-09-08', ts: NOW };
  Object.defineProperty(row, 'title', { enumerable: true, get() { reads += 1; return title; }, set(value) { title = value; } });
  return { row, reads: () => reads, reset: () => { reads = 0; } };
}

const askFiveQuestions = (row) => {
  ledger.isTransfer(row); core.isTransferCandidate(row); core.transferDeclined(row);
  ledger.isTransfer(row); core.isTransferCandidate(row);
};

const inPass = core.withTransferRowCache;
const noPass = (work) => work();

test('the row work is done for the first question only, inside the row cache or out', () => {
  for (const pass of [inPass, noPass]) {
    const probe = countedRow('probe');
    pass(() => core.isTransferCandidate(probe.row));
    assert.ok(probe.reads() > 1, `judging the row reads the title more than once (${probe.reads()})`);
    probe.reset();
    pass(() => core.isTransferCandidate(probe.row));
    assert.equal(probe.reads(), 1, 'asking again only looks whether the title changed');
    probe.reset();
    pass(() => askFiveQuestions(probe.row));
    assert.ok(probe.reads() <= 7, `five questions never judge it again (${probe.reads()})`);
  }
});

test('the verdict never outlives the pass: a row changed afterwards is judged afresh', () => {
  const probe = countedRow('probe', 'Coffee');
  core.withTransferRowCache(() => assert.equal(core.isTransferCandidate(probe.row), false));
  probe.reset();
  probe.row.title = 'Transfer to my savings account';
  probe.row.transferEvidence = undefined;
  const after = core.isTransferCandidate(probe.row);
  assert.ok(probe.reads() >= 1, 'a new call outside the pass recomputes from the row, not from the finished pass');
  const fresh = countedRow('fresh', 'Transfer to my savings account');
  assert.equal(after, core.withTransferRowCache(() => core.isTransferCandidate(fresh.row)), 'same answer as a clean pass on the changed row');
});

test('a nested pass reuses the outer one and the cache is gone after an exception', () => {
  // The pass memo holds the evidence's validity: `version` is read to validate it, and once to compare it.
  let checks = 0;
  const evidence = { get version() { checks += 1; return 1; }, currency: 'AED', attribution: 'source' };
  const row = (id) => ({ ...countedRow(id).row, transferEvidence: evidence });
  inPass(() => { core.isTransferCandidate(row('one')); checks = 0; core.isTransferCandidate(row('two')); });
  const shared = checks;
  inPass(() => { core.isTransferCandidate(row('three')); inPass(() => { checks = 0; core.isTransferCandidate(row('four')); }); });
  assert.equal(checks, shared, 'the inner pass shares the outer memo');
  assert.throws(() => inPass(() => { core.isTransferCandidate(row('five')); throw new Error('boom'); }), /boom/);
  checks = 0;
  core.isTransferCandidate(row('six'));
  assert.ok(checks > shared, `a throwing pass leaves no memo behind (${checks} > ${shared})`);
});

test('the Transactions screen runs both whole-ledger passes inside the row cache', () => {
  const screen = fs.readFileSync(path.join(root, 'src/app/transactions.tsx'), 'utf8');
  assert.match(screen, /const kindNeedsIds = ready && \(appliedFilters\.kind === 'transfers' \|\| appliedFilters\.kind === 'review'\);/);
  assert.match(screen, /const \{ transferIds, reviewIds \} = useMemo\(\(\) => !kindNeedsIds \? \{ transferIds: NO_IDS, reviewIds: NO_IDS \} : withTransferRowCache\(\(\) => \{/);
  assert.match(screen, /\}\), \[kindNeedsIds, state\.transactions, internal, separateTransferIds, pendingTransferIds\]\);/);
  assert.match(screen, /const projection = useMemo\(\(\) => withTransferRowCache\(\(\) => projectTransactionFilter\(filterIndex, appliedFilters, filterOptions\)\)/);
  assert.match(screen, /withTransferRowCache \} from '@\/lib\/transfer-reconciliation'/);
});

test('only the Transfers and Needs review chips read the transfer-id sets', () => {
  const filter = fs.readFileSync(path.join(root, 'src/lib/transaction-filter.ts'), 'utf8');
  const readers = [...filter.matchAll(/options\.(transferIds|reviewIds)/g)].map((m) => m[0]);
  assert.deepEqual(readers, ['options.transferIds', 'options.reviewIds']);
  assert.match(filter, /kind === 'transfers' && !options\.transferIds\?\.has/);
  assert.match(filter, /kind === 'review' && !options\.reviewIds\?\.has/);
});
