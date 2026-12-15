'use strict';
// Synthetic data, the shipping store validator and pure crypto implementation.
const assert = require('node:assert/strict');
const { createDecipheriv, scryptSync } = require('node:crypto');
const path = require('node:path');
const test = require('node:test');
const { store } = require('../../perf/load-store.cjs').loadStore();
const load = require('../../universal-test/load-ts.cjs').createLoader();
const loadUI = require('./load-typescript.cjs');
const {
  BACKUP_FILE_LIMIT, BackupTooLargeError, encryptBackup, readBackupFile, unlockBackup, validBackupPassword,
} = load('@/lib/backup-file');
const password = 'Four words for a test • كلمة';
const transactions = ['2026-04-12', '2025-12-05', '2026-01-08'].map((date, i) => ({
  id: 'tx-' + i, accountId: 'one', date, category: 'other', source: 'manual',
  title: 'أجرة النقل', amountFils: 32100 + i, type: 'expense',
}));
const data = {
  accounts: [{ id: 'one', name: 'Sample account', kind: 'bank', openingFils: 0, color: '#123456' }],
  transactions, bills: [{ id: 'bill', title: 'Sample', category: 'other', amountFils: 300, dueDay: 1, paidMonths: [] }],
};
const saved = JSON.stringify({ app: 'wafra', version: 1, exportedAt: '2026-05-08T12:48:00.001Z', data });
const read = text => readBackupFile(text, store.parseBackupForRestore);

test('the two legacy shapes use the live restore validator, report actual migrated counts and unordered date range', () => {
  const result = read(saved);
  assert.deepEqual(result, {
    kind: 'preview', content: saved, exportedAt: '2026-05-08T12:48:00.001Z',
    accounts: 1, transactions: 3, bills: 1, firstDate: '2025-12-05', lastDate: '2026-04-12',
  });
  const early = read(JSON.stringify({ app: 'wafra', data: { transactions: [] } }));
  assert.equal(early.transactions, 0);
  assert.equal(early.firstDate, null);
  assert.equal(early.exportedAt, null);
  for (const text of ['[]', 'null', 'broken', saved.replace('2026-04-12', '2026-02-30'),
    saved.replace('32100', '-1'), saved.replace('"version":1', '"version":99'),
    saved.replace('"version":1', '"version":1,"ciphertext":"x"')]) {
    assert.equal(read(text), null);
  }
});

test('protected backup uses fresh salt and nonce, keeps all details private, and interoperates with Node scrypt and GCM', async () => {
  const content = JSON.stringify({ ...JSON.parse(saved), data: { ...data, userName: 'A'.repeat(24999) } });
  const encrypted = await encryptBackup(content, password);
  const file = JSON.parse(encrypted);
  const next = JSON.parse(await encryptBackup(content, password));
  assert.notEqual(file.salt, next.salt);
  assert.notEqual(file.nonce, next.nonce);
  assert.notEqual(file.ciphertext, next.ciphertext);
  for (const field of ['transactions', 'Sample account', 'أجرة النقل', '2026-05-08', password]) {
    assert.ok(!encrypted.includes(field));
  }
  const { ciphertext, ...header } = file;
  const bytes = Buffer.from(ciphertext, 'base64');
  const key = scryptSync(password, Buffer.from(file.salt, 'hex'), 32, { N: 32768, r: 8, p: 3, maxmem: 34 * 1024 ** 2 });
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(file.nonce, 'hex'));
  decipher.setAAD(Buffer.from(JSON.stringify(header)));
  decipher.setAuthTag(bytes.subarray(-16));
  assert.equal(Buffer.concat([decipher.update(bytes.subarray(0, -16)), decipher.final()]).toString('utf8'), content);
  const locked = read(encrypted);
  assert.equal(locked.kind, 'locked');
  const preview = await unlockBackup(locked, password, store.parseBackupForRestore);
  assert.deepEqual(preview, read(content));
  let parsed = 0;
  const refuse = () => { parsed++; return null; };
  assert.equal(await unlockBackup(locked, password + 'x', refuse), null);
  bytes[0] ^= 1;
  const altered = read(JSON.stringify({ ...file, ciphertext: bytes.toString('base64') }));
  assert.equal(await unlockBackup(altered, password, refuse), null);
  assert.equal(parsed, 0, 'unauthenticated bytes must never reach the ledger parser');
  for (const patch of [{ app: 'other' }, { version: 3 }, { kdf: 'scrypt-999999-8-3' }, { salt: '00' },
    { nonce: file.nonce + 'ff' }, { cipher: 'aes-128-gcm' }, { ciphertext: '' }, { data }, { extra: 1 }]) {
    assert.equal(read(JSON.stringify({ ...file, ...patch })), null);
  }
});

test('oversized, malformed or too short inputs fail before expensive work', async () => {
  for (const bad of ['short', '             ', 'a'.repeat(257), password + '\n', password + '\ud800']) {
    assert.equal(validBackupPassword(bad), false);
  }
  await assert.rejects(encryptBackup(saved, 'short'));
  await assert.rejects(encryptBackup('x'.repeat(16 * 1024 * 1024 + 1), password), BackupTooLargeError);
  assert.equal(read(' '.repeat(BACKUP_FILE_LIMIT + 1)), null);
});

test('oversized picks are rejected before reading and release only owned cache and blob copies', async () => {
  for (const os of ['ios', 'android', 'web']) {
    const events = [];
    const { readBackupPickerCopy, BackupPickerSizeError } = loadUI(path.resolve(__dirname, '../../../src/lib/share-text.ts'), {
      'expo-clipboard': {}, 'expo-sharing': {},
      'expo-file-system/legacy': {
        cacheDirectory: 'file:///cache/',
        getInfoAsync: async () => ({ exists: true, size: BACKUP_FILE_LIMIT + 1 }),
        readAsStringAsync: () => events.push('read'),
        deleteAsync: async uri => events.push(uri),
      },
      'react-native': { Platform: { OS: os } },
    }, { URL });
    const uri = os === 'web' ? URL.createObjectURL(new Blob(['test'])) : 'file:///cache/DocumentPicker/a.json';
    const selected = { size: BACKUP_FILE_LIMIT + 1, text: async () => events.push('web-read') };
    await assert.rejects(readBackupPickerCopy(uri, selected, BACKUP_FILE_LIMIT), BackupPickerSizeError);
    await assert.rejects(readBackupPickerCopy('file:///Documents/external', selected, BACKUP_FILE_LIMIT), BackupPickerSizeError);
    assert.deepEqual(events, os === 'web' ? [] : [uri]);
    if (os === 'web') await assert.rejects(fetch(uri));
  }
});

// Render the checked-in sheet with just the native controls and store as boundaries.
function sheet(file, options = {}) {
  const events = [], slots = [];
  let cursor = 0;
  const state = { hydrated: true, language: options.language || 'en', accounts: [], transactions: [], bills: [], budgets: [] };
  const local = {
    state,
    getStateSnapshot: () => state,
    getStateGeneration: () => options.generation ?? 1,
    exportBackup: () => saved,
    restoreBackup: content => { assert.equal(content, saved); events.push('restore'); return true; },
    ensureDurable: async () => { events.push('persist'); if (options.fail) throw Error('disk'); },
  };
  const react = {
    useRef(value) { const i = cursor++; return slots[i] ??= { current: value }; },
    useState(value) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof value === 'function' ? value() : value;
      return [slots[i], next => { slots[i] = next; }];
    },
    useEffect(effect, deps) {
      const i = cursor++;
      if (!slots[i] || deps.some((dep, index) => dep !== slots[i][index])) effect();
      slots[i] = deps;
    },
  };
  const jsx = (type, props) => ({ type, props });
  const { BackupSheet } = loadUI(path.resolve(__dirname, '../../../src/components/backup-sheet.tsx'), {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    '@/components/lock-gate': { usePrivacyGateCleared: () => !options.locked },
    'react-native': { View: 'view', StyleSheet: { create: o => o }, Keyboard: { dismiss() {} } },
    '@/components/themed-text': { ThemedText: 'text' }, '@/components/ui/bottom-sheet': { BottomSheet: 'sheet' },
    '@/components/ui/controls': { Button: 'button' }, '@/components/ui/text-field': { TextField: 'field' },
    '@/constants/theme': { Spacing: {} },
    '@/lib/backup-file': { ...load('@/lib/backup-file'), ...options.crypto },
    '@/lib/i18n': { t: key => key }, '@/lib/settings-copy': load('@/lib/settings-copy'),
    '@/lib/share-text': { shareTextFile: async (...args) => events.push(['share', ...args]) },
    '@/lib/store': { parseBackupForRestore: store.parseBackupForRestore, useStore: () => local },
  }, { setTimeout });
  const render = () => {
    cursor = 0;
    const walk = n => !n ? [] : Array.isArray(n) ? n.flatMap(walk)
      : n.props ? [n, ...walk(n.props.children)] : [n];
    const nodes = walk(BackupSheet({ request: { file, generation: 1 },
      onRestored: () => events.push('success'), onClose: () => events.push('close') }));
    if (!nodes.length) return null;
    return {
      close: nodes[0].props.onClose,
      confirm: nodes.find(n => n.type === 'button' && ['danger', 'filled'].includes(n.props.variant))?.props,
      fields: nodes.filter(n => n.type === 'field').map(n => n.props),
      text: nodes.filter(n => typeof n === 'string').join('\n'),
    };
  };
  return { render, events, state };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 10));

test('preview compares both ledgers, requires explicit confirmation and a durable write before success', async () => {
  const preview = read(saved);
  const canceled = sheet(preview);
  assert.match(canceled.render().text, /Transactions · 3[\s\S]*2025-12-05[\s\S]*2026-04-12[\s\S]*Transactions · 0/);
  canceled.render().close();
  assert.deepEqual(canceled.events, ['close']);
  const valid = sheet(preview);
  const view = valid.render();
  const action = view.confirm;
  assert.equal(action.variant, 'danger');
  action.onPress(); action.onPress(); view.close();
  assert.deepEqual(valid.events, ['restore', 'persist']);
  await settle();
  assert.deepEqual(valid.events, ['restore', 'persist', 'success', 'close']);
  const stale = sheet(preview, { generation: 2 });
  stale.render().confirm.onPress();
  assert.deepEqual(stale.events, []);
  const edited = sheet(preview);
  const firstRender = edited.render();
  edited.state.transactions = [transactions[0]];
  const updated = edited.render();
  assert.equal(updated.confirm.disabled, true);
  assert.match(updated.text, /ledger changed/);
  updated.confirm.onPress();
  firstRender.confirm.onPress();
  assert.deepEqual(edited.events, [], 'later renders and stale handlers cannot replace changed ledger rows');
  const failed = sheet(preview, { fail: true });
  failed.render().confirm.onPress();
  await settle();
  assert.deepEqual(failed.events, ['restore', 'persist']);
  assert.match(failed.render().text, /couldn’t finish saving/);
  assert.equal(failed.render().confirm, undefined);
});

test('unlock only opens preview, and canceling or changing generation during encryption never shares a file', async () => {
  const open = sheet({ kind: 'locked' }, { language: 'ar', crypto: { unlockBackup: async () => read(saved) } });
  open.render().fields[0].onChangeText(password);
  open.render().confirm.onPress();
  await settle();
  assert.equal(open.render().confirm.variant, 'danger');
  assert.match(open.render().text, /لا يمكن التراجع/);
  assert.deepEqual(open.events, []);
  for (const mode of ['cancel', 'stale', 'locked', 'relocked', 'success']) {
    let done;
    const options = { crypto: { encryptBackup: () => new Promise(resolve => { done = resolve; }) } };
    const exporting = sheet(null, options);
    const inputs = exporting.render().fields;
    assert.ok(inputs.every(input => input.secureTextEntry && !input.autoCorrect));
    inputs[0].onChangeText(password);
    inputs[1].onChangeText(password + 'x');
    exporting.render().confirm.onPress();
    assert.match(exporting.render().text, /don’t match/);
    inputs[1].onChangeText(password);
    exporting.render().confirm.onPress();
    if (mode === 'stale') options.generation = 2;
    done('encrypted only');
    // A pending tap or lock must be handled before sharing, even if crypto
    // resolved in the same turn.
    await Promise.resolve();
    if (mode === 'cancel') exporting.render().close();
    if (mode === 'locked' || mode === 'relocked') {
      options.locked = true;
      assert.equal(exporting.render(), null);
      if (mode === 'relocked') {
        options.locked = false;
        assert.ok(exporting.render().fields.every(input => input.value === ''));
      }
    }
    await settle();
    if (mode === 'success') {
      const [share, close] = exporting.events;
      assert.deepEqual(share.slice(0, 3), ['share', 'wafra-encrypted-backup.json', 'encrypted only']);
      assert.equal(close, 'close');
    } else assert.deepEqual(exporting.events, mode === 'cancel' ? ['close'] : []);
  }
});
