'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const vm = require('node:vm');
const { loadStore } = require('../../perf/load-store.cjs');

const { store, reducer } = loadStore();

// Run the shipping callbacks, including the asynchronous grant and hydration
// gates, against a controllable phone store. Keep the real reducer and importer.
const file = path.resolve(__dirname, '../../../src/lib/store.tsx');
const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
const callbacks = ['hydrate', 'setShareProductActivity', 'exportBackup', 'restoreBackup'];
const declarations = [];
function visit(node) {
  if (ts.isVariableDeclaration(node)) {
    const name = node.name.getText(source);
    if (['STORAGE_KEY', 'PRODUCT_ACTIVITY_KEY', 'PRODUCT_ACTIVITY_NATIVE'].includes(name)) {
      declarations.push('const ' + node.getText(source));
    } else if (callbacks.includes(name)) {
      declarations.push('const ' + name + ' = ' + node.initializer.arguments[0].getText(source));
    }
  }
  ts.forEachChild(node, visit);
}
visit(source);
const actions = ts.transpileModule(declarations.join(';\n') + ';\n({' + callbacks.join(',') + '})',
  { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

function phone(os = 'android', loadAmountPrivacy = async () => {}) {
  const data = new Map();
  const stateStorage = {
    withSnapshotRead: task => task(),
    getItem: async key => data.get(key) ?? null,
    multiSet: async pairs => { for (const [key, value] of pairs) data.set(key, value); },
    multiRemove: async keys => { for (const key of keys) data.delete(key); },
  };
  const authoritativeState = { current: { hydrated: false, transactions: [], accounts: [] } };
  const stateGeneration = { current: 0 };
  const observed = [];
  function dispatch(action) {
    if (['hydrate', 'restore', 'loadDemo', 'clearAll'].includes(action.type)) stateGeneration.current++;
    authoritativeState.current = reducer(authoritativeState.current, action);
    observed.push(authoritativeState.current.shareProductActivity);
    return authoritativeState.current;
  }
  const persistence = {
    load: async () => ({ onboarded: true, marketId: 'AE', language: 'en', transactions: [], accounts: [],
      shareUsageCounts: true, shareProductActivity: true }), // An untrusted field in older ledger JSON.
    block: () => assert.fail('A preference read must not block the ledger'),
  };
  const api = vm.runInNewContext(actions, {
    loadAmountPrivacy,
    authoritativeState, stateGeneration, dispatch, persistence, stateStorage, productActivityRevision: { current: 0 },
    storageRecoveryStateRef: { current: null }, hydrationRun: { current: 0 },
    Platform: { OS: os }, E2E_DEMO_LEDGER: false, waitForAndroidBackgroundCaptureIdle: async () => {},
    migratePersistedState: store.migratePersistedState, parseBackupForRestore: store.parseBackupForRestore,
    markLaunchPhase() {}, setHydrationFailed() {}, setStorageFailure() {}, setStorageRecoveryState() {},
  });
  return { ...api, data, persistence, stateStorage, dispatch, observed, state: () => authoritativeState.current };
}

test('the ledger stays off screen until the amount visibility choice is ready', async () => {
  const ready = Promise.withResolvers();
  const p = phone('android', () => ready.promise);
  const hydration = p.hydrate();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(p.state().hydrated, false);
  ready.resolve();
  assert.equal(await hydration, true);
  assert.equal(p.state().hydrated, true);
});

test('an empty ledger finishes hydration without inheriting a stale activity grant', async () => {
  const p = phone();
  p.persistence.load = async () => null;
  p.stateStorage.getItem = async () => '1';
  assert.equal(await p.hydrate(), true);
  assert.equal(p.state().hydrated, true);
  assert.equal(p.state().onboarded, false);
  assert.equal(p.state().shareProductActivity, false);
});

for (const os of ['android', 'ios']) {
  test(os + ' requires an explicit, durable, device-local activity grant independent of usage counts', async () => {
    const p = phone(os);
    await assert.rejects(p.setShareProductActivity(true));
    await p.hydrate();
    assert.equal(p.state().shareUsageCounts, true);
    assert.equal(p.state().shareProductActivity, false);
    const gate = Promise.withResolvers();
    const save = p.stateStorage.multiSet;
    p.stateStorage.multiSet = async pairs => { await gate.promise; await save(pairs); };
    const pending = p.setShareProductActivity(true);
    assert.equal(p.state().shareProductActivity, false);
    assert.equal(p.data.size, 0);
    gate.resolve();
    await pending;
    assert.equal(p.state().shareProductActivity, true);
    assert.deepEqual([...p.data.values()], ['1']);
    await p.hydrate();
    assert.equal(p.state().shareProductActivity, true);
    p.dispatch({ type: 'setShareUsageCounts', enabled: false });
    assert.equal(p.state().shareProductActivity, true);
    const denied = p.setShareProductActivity(false);
    assert.equal(p.state().shareProductActivity, false);
    await denied;
    await p.hydrate();
    assert.equal(p.state().shareProductActivity, false);
  });
}

test('backup, demo and erase cannot introduce a grant or export the phone choice', async () => {
  const p = phone();
  await p.hydrate();
  for (const granted of [false, true]) {
    await p.setShareProductActivity(granted);
    const backup = JSON.parse(p.exportBackup());
    assert.equal(Object.hasOwn(backup.data, 'shareProductActivity'), false);
    backup.data.shareProductActivity = !granted;
    const json = JSON.stringify(backup);
    assert.equal(Object.hasOwn(store.parseBackupForRestore(json), 'shareProductActivity'), false);
    assert.equal(p.restoreBackup(json), true);
    assert.equal(p.state().shareProductActivity, granted);
  }
  p.dispatch({ type: 'clearAll' });
  assert.equal(p.state().shareProductActivity, false);
  p.dispatch({ type: 'loadDemo', state: { shareProductActivity: true } });
  assert.equal(p.state().shareProductActivity, false);
});

test('private mode and web cannot grant consent, and missing, malformed or unreadable answers stay off', async () => {
  for (const os of ['web', 'android']) {
    const p = phone(os);
    p.stateStorage.getItem = async () => os === 'web' ? '1' : 'true';
    await p.hydrate();
    assert.equal(p.state().shareProductActivity, false);
    if (os === 'android') p.dispatch({ type: 'setPrivateMode', enabled: true });
    await assert.rejects(p.setShareProductActivity(true));
    assert.equal(p.data.size, 0);
    p.stateStorage.getItem = async () => { throw Error('cannot read'); };
    assert.equal(await p.hydrate(), true);
    assert.equal(p.state().shareProductActivity, false);
  }
});

test('failed opt-in never activates, failed opt-out stops immediately and clears the old grant', async () => {
  for (const initial of [false, true]) {
    const p = phone();
    await p.hydrate();
    if (initial) await p.setShareProductActivity(true);
    p.stateStorage.multiSet = async () => { throw Error('cannot write'); };
    const pending = p.setShareProductActivity(!initial);
    assert.equal(p.state().shareProductActivity, false);
    await assert.rejects(pending, /could not be saved/);
    assert.equal(p.data.size, 0);
    await p.hydrate();
    assert.equal(p.state().shareProductActivity, false);
    if (!initial) assert.equal(p.observed.includes(true), false);
  }
});

test('a recovery read cannot override a revocation when storage is read-only', async () => {
  const p = phone();
  await p.hydrate();
  await p.setShareProductActivity(true);
  p.stateStorage.multiSet = p.stateStorage.multiRemove = async () => { throw Error('read-only'); };
  await assert.rejects(p.setShareProductActivity(false), /could not be saved/);
  assert.deepEqual([...p.data.values()], ['1']);
  await p.hydrate();
  assert.equal(p.state().shareProductActivity, false);
});

test('late writes cannot revive a grant after revocation or erase, or undo a newer choice', async () => {
  for (const change of ['revoke', 'erase', 'newer']) {
    const p = phone();
    await p.hydrate();
    const gate = Promise.withResolvers();
    const save = p.stateStorage.multiSet;
    p.stateStorage.multiSet = () => gate.promise;
    const pending = p.setShareProductActivity(true);
    p.stateStorage.multiSet = save;
    if (change === 'erase') p.dispatch({ type: 'clearAll' });
    else await p.setShareProductActivity(change === 'newer');
    if (change === 'newer') {
      gate.reject(Error('first write failed'));
      await assert.rejects(pending);
      assert.deepEqual([...p.data.values()], ['1']);
    } else {
      gate.resolve();
      await pending;
      assert.equal(p.observed.includes(true), false);
    }
    assert.equal(p.state().shareProductActivity, change === 'newer');
  }
});
