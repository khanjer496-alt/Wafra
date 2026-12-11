'use strict';
// A decrypted backup and a legacy JSON file enter the same store parser
// and restore reducer. Use synthetic rows only.
const assert = require('node:assert/strict');
const test = require('node:test');
const { store, reducer } = require('../../perf/load-store.cjs').loadStore();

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
