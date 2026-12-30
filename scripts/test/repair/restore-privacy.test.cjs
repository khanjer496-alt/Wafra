'use strict';
// A decrypted backup and a legacy JSON file enter the same store parser
// and restore reducer. Use synthetic rows only.
const assert = require('node:assert/strict');
const test = require('node:test');
const { store, reducer } = require('../../perf/load-store.cjs').loadStore();
const { reconcileCaptureDuplicates } = require('../build/dedupe');
const { applyHealPatch } = require('../build/heal');

const row = {
  id: 'expense', accountId: 'bank', type: 'expense', source: 'sms', title: 'Sample',
  amountFils: 1250, category: 'other', date: '2026-12-01', raw: 'Synthetic message text',
};

function restore(device, preferences, version) {
  const current = reducer({ hydrated: false, transactions: [], accounts: [] }, {
    type: 'hydrate', state: { onboarded: true, ...device },
  });
  const file = JSON.stringify({ app: 'wafra', version, data: {
    accounts: [{ id: 'bank', kind: 'bank', color: '#123456', name: 'Sample bank', openingFils: 0 }],
    transactions: [row], ...preferences,
  } });
  const incoming = store.parseBackupForRestore(file);
  assert.ok(incoming);
  assert.equal(incoming.transactions[0].raw, row.raw, 'the fixture must reach restore with retained text');
  return reducer(current, { type: 'restore', state: incoming });
}

for (const { name, version, preferences, language, languagePreference } of [
  { name: 'legacy file without privacy settings', language: 'ar', languagePreference: 'ar', preferences: {} },
  { name: 'v1 file with opposite settings', version: 1, language: 'en', languagePreference: 'system',
    preferences: { appLock: false, privateMode: false, language: 'ar', languagePreference: 'ar' } },
]) {
  test(`restore keeps local lock, Private Mode and language for a ${name}`, () => {
    const device = { appLock: true, privateMode: true, language, languagePreference };
    const restored = restore(device, preferences, version);
    for (const [key, expected] of Object.entries(device)) assert.equal(restored[key], expected, key);
    assert.equal(restored.transactions.length, 1);
    assert.equal(restored.transactions[0].amountFils, row.amountFils);
    assert.equal(Object.hasOwn(restored.transactions[0], 'raw'), false);
    assert.ok(!JSON.stringify(restored).includes(row.raw));
  });
}

test('a non-private restore retains the saved message with its original ledger entry', () => {
  const restored = restore({ privateMode: false, language: 'en' }, { privateMode: false }, 1);
  assert.equal(restored.transactions[0].id, row.id);
  assert.equal(restored.transactions[0].raw, row.raw);
});

test('hydrating an older private ledger removes message text left by an earlier re-read', () => {
  const next = reducer({ hydrated: false, transactions: [], accounts: [] }, {
    type: 'hydrate', state: { onboarded: true, privateMode: true, transactions: [row] },
  });
  assert.equal(next.transactions[0].amountFils, row.amountFils);
  assert.equal(next.transactions[0].raw, undefined);
  assert.equal(row.raw, 'Synthetic message text');
});

test('cleaning private excerpts does not reconcile an unfinished history import', () => {
  const { ledger, loadStore } = require('../../perf/load-store.cjs');
  const h = loadStore({ counted: { '@/lib/transfer-reconciliation': ['normalizeTransferLinks', 'reconcileTransfers'] } });
  const base = ledger(12);
  const saved = { ...base, privateMode: true, transferInternalIds: ['tx-0-in'], hydrationFinalizeVersion: 1,
    transferNormalizationVersion: undefined, historyImport: { ...base.historyImport, status: 'paused' } };
  assert.ok(saved.transactions.some(tx => tx.raw));
  const next = h.reducer({ hydrated: false, transactions: [], accounts: [] }, { type: 'hydrate', state: saved });
  assert.equal(next.historyImport.status, 'paused');
  assert.equal(next.transferNormalizationVersion, undefined);
  assert.deepEqual(next.transferInternalIds, saved.transferInternalIds);
  assert.equal(next.transactions.some(tx => tx.raw), false);
  assert.deepEqual(h.takeCalls(), { normalizeTransferLinks: 0, reconcileTransfers: 0 });
});

test('an old private ledger still checks for declined alerts before discarding the text', () => {
  const declined = { ...row, id: 'declined', title: 'Insufficient Funds', amountFils: 50000,
    raw: 'Your transaction of AED 500.00 at SHARAF DG was declined due to insufficient funds.' };
  const corrected = { ...declined, id: 'pinned', userEdited: true };
  const next = reducer({ hydrated: false, transactions: [], accounts: [] }, {
    type: 'hydrate', state: { privateMode: true, transactions: [declined, corrected] },
  });
  assert.deepEqual(Array.from(next.transactions, tx => tx.id), ['pinned']);
  assert.equal(next.transactions[0].raw, undefined);
});

test('legacy equal debits keep their distinction after Private Mode, restore and excerpt removal', () => {
  const rows = ['161,447.88', '156,447.88'].map((balance, i) => {
    const ts = Date.UTC(2026, 11, 1, 10) + 5000 * i;
    return { ...row, id: 'old-' + i, ts, smsKey: 's' + ts + '-500000', amountFils: 500000,
      raw: 'AED 5000.00 debited from *917. Available account balance is AED ' + balance };
  });
  const current = reducer({ hydrated: false, accounts: [], transactions: [] },
    { type: 'hydrate', state: { privateMode: false, transactions: rows } });
  const privateState = reducer(current, { type: 'setPrivateMode', enabled: true });
  for (const cleaned of [
    privateState.transactions,
    reducer(current, { type: 'hydrate', state: { privateMode: true, transactions: rows } }).transactions,
    reducer(privateState, { type: 'restore', state: { transactions: rows } }).transactions,
    rows.map(tx => applyHealPatch(tx, { id: tx.id, raw: null })),
  ]) {
    assert.equal(cleaned.length, 2);
    assert.ok(cleaned.every(tx => !tx.raw && /^b1:/.test(tx.captureBalanceKey)));
    assert.equal(reconcileCaptureDuplicates(JSON.parse(JSON.stringify(cleaned))).length, 2);
  }
});
