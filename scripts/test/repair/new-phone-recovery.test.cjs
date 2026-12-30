'use strict';
// The key that opens the ledger never leaves the phone that made it, so a
// ledger copied to a new phone cannot be read there. These tests run the real
// recovery screen, the real words and the store's own reducer: the person is
// told what happened and where their backup file goes, and removing the copy
// really does lead to the screen that has the restore action.
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const load = require('./load-typescript.cjs');
const { reducer } = require('../../perf/load-store.cjs').loadStore();
const root = path.resolve(__dirname, '../../..');
const i18n = load(path.join(root, 'src/lib/i18n.ts'));
const { onboardingResumeDestination } = require('../build/onboarding.js');
const words = load(path.join(root, 'src/lib/onboarding-e-copy.ts'), {
  '@/lib/settings-copy': load(path.join(root, 'src/lib/settings-copy.ts')),
});

const walk = node => !node || typeof node !== 'object' ? [] : Array.isArray(node)
  ? node.flatMap(walk) : [node, ...walk(node.props?.children)];
const text = node => Array.isArray(node) ? node.map(text).join('') : node && typeof node === 'object'
  ? text(node.props?.children) : typeof node === 'string' || typeof node === 'number' ? String(node) : '';

function screen({ language = 'en', category = 'key-mismatch', recoveryState = null, retry = async () => false } = {}) {
  const slots = [], cleared = [];
  let cursor = 0, tree, retries = 0;
  const jsx = (type, props = {}) => typeof type === 'function' ? type(props) : { type, props };
  const t = key => i18n.t(key, language);
  const { StorageRecovery } = load(path.join(root, 'src/components/storage-recovery.tsx'), {
    react: { useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], value => { slots[index] = value; }];
    } },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': { ActivityIndicator: 'ActivityIndicator', Platform: { OS: 'ios' }, ScrollView: 'ScrollView', View: 'View',
      StyleSheet: { create: value => value, absoluteFillObject: {} } },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' }, 'expo-status-bar': { StatusBar: 'StatusBar' },
    '@/components/themed-text': { ThemedText: 'Text' }, '@/components/ui/controls': { Button: 'Button' },
    '@/components/ui/icon': { Icon: 'Icon' },
    '@/constants/theme': { Colors: { dark: {} }, Fonts: {}, Radius: {}, ScreenPadding: 20, Spacing: {} },
    '@/lib/haptics': { committed() {} }, '@/lib/i18n': { ...i18n, t },
    '@/lib/background-relay': { clearBackgroundRelayRows: async () => {} },
    '@/lib/capture': { eraseIosCaptureStore: async () => {}, setIosCaptureEnabled: async () => {} },
    '@/lib/ios-history-setup': { createIosHistoryPostEraseCleanup: () => async () => {}, eraseIosHistorySessions: async () => {} },
    '@/lib/ios-message-onboarding': { clearIosMessageSetupProgress: async () => {} },
    '@/lib/relay': { getRelayConfigStrict: async () => null, isLegacyShortcutCaptureActive: () => false,
      isRelayPlatform: () => true, unpairDevice: async () => {} },
    '@/lib/shortcut-cleanup': { openShortcutsApp() {}, shortcutCleanupApplies: () => false },
    '@/lib/storage-diagnostics': { recordStorageFailure() {} },
    '@/lib/store': { useStore: () => ({ retryingHydration: false,
      retryHydration: async () => { retries++; return retry(); }, clearAll: async cleanup => { cleared.push(typeof cleanup); } }) },
    '../../modules/notification-reader': { __esModule: true, default: null },
    '../../modules/sms-reader': { __esModule: true, default: null },
  });
  const render = () => { cursor = 0; tree = StorageRecovery({ failure: { category }, recoveryState }); };
  render();
  const nodes = type => walk(tree).filter(node => node.type === type);
  return {
    t, cleared,
    get retries() { return retries; },
    texts: () => nodes('Text').map(text),
    heading: () => nodes('Text').filter(node => node.props.accessibilityRole === 'header').map(text),
    // 'filled' is the button's own default (controls.tsx).
    buttons: () => nodes('Button').map(node => [node.props.variant ?? 'filled', node.props.label]),
    async press(label) {
      const found = nodes('Button').filter(node => node.props.label === label);
      assert.equal(found.length, 1, label);
      assert.notEqual(found[0].props.disabled, true, label);
      found[0].props.onPress();
      for (let turn = 0; turn < 12; turn++) await Promise.resolve();
      await new Promise(resolve => setImmediate(resolve));
      render();
    },
  };
}

for (const language of ['en', 'ar']) {
  test(`a copy from another phone says what happened and where the backup file goes: ${language}`, () => {
    const h = screen({ language });
    assert.deepEqual(h.heading(), [h.t('storageRecoveryKeyTitle')]);
    // The order matters: whoever still has the old phone makes a backup before anything is removed.
    assert.deepEqual(h.texts().slice(1), ['storageRecoveryKeyBody', 'storageRecoveryKeyOldPhone', 'storageRecoveryKeyBackup',
      'storageRecoveryKeyNoBackup'].map(h.t));
    // The words name an action. It has to be called that on the first screen.
    const restore = words.onboardingECopy(language).restoreBackup;
    assert.ok(h.t('storageRecoveryKeyBackup').includes(language === 'ar' ? `«${restore}»` : `“${restore}”`), h.t('storageRecoveryKeyBackup'));
    for (const said of h.texts()) {
      if (language === 'ar') assert.doesNotMatch(said, /[A-Za-z٠-٩]/, said);
      else assert.doesNotMatch(said, /[؀-ۿ]/, said);
      assert.doesNotMatch(said, /!/, said);
    }
    // Trying again cannot help here. It stays, but nothing leads with it.
    assert.deepEqual(h.buttons(), [['ghost', h.t('storageRecoveryKeyEraseCta')], ['ghost', h.t('storageRecoveryRetry')]]);
  });
}

test('removing the copy still takes two taps, and the first one only asks', async () => {
  const h = screen();
  await h.press(h.t('storageRecoveryKeyEraseCta'));
  assert.deepEqual(h.cleared, []);
  assert.deepEqual(h.heading(), [h.t('storageRecoveryEraseTitle')]);
  assert.deepEqual(h.texts().slice(1), [h.t('storageRecoveryEraseBody')]);
  assert.deepEqual(h.buttons(), [['danger', h.t('storageRecoveryEraseConfirm')], ['ghost', h.t('storageRecoveryEraseKeep')]]);
  await h.press(h.t('storageRecoveryEraseKeep'));
  assert.deepEqual(h.cleared, []);
  assert.deepEqual(h.heading(), [h.t('storageRecoveryKeyTitle')]);
  await h.press(h.t('storageRecoveryKeyEraseCta'));
  await h.press(h.t('storageRecoveryEraseConfirm'));
  assert.deepEqual(h.cleared, ['function'], 'one erase, with the waiting alerts cleared as before');
});

test('trying again stays possible and says so when it did not help', async () => {
  const h = screen();
  await h.press(h.t('storageRecoveryRetry'));
  assert.equal(h.retries, 1);
  assert.equal(h.texts().at(-1), h.t('storageRecoveryRetryFailed'));
  assert.deepEqual(h.cleared, []);
});

test('every other failure keeps its words and leads with Try again', () => {
  for (const category of ['io', 'unknown', 'locked']) {
    const h = screen({ category });
    assert.deepEqual(h.heading(), [h.t('storageRecoveryTitle')]);
    assert.deepEqual(h.texts().slice(1), [h.t('storageRecoveryBody'), h.t('storageRecoveryHint')]);
    assert.deepEqual(h.buttons(), [['filled', h.t('storageRecoveryRetry')], ['ghost', h.t('storageRecoveryEraseCta')]]);
  }
  // After an erase there is no old copy to speak of, whatever the failure was.
  for (const recoveryState of ['erased-initialize', 'erased-cleanup']) {
    const h = screen({ recoveryState });
    assert.deepEqual(h.heading(), [h.t('storageRecoveryInitializeTitle')]);
    assert.deepEqual(h.buttons(), [['filled', h.t('storageRecoveryRetry')]]);
  }
});

test('erasing a ledger that never opened leads to the first screen; a phone in use stays set up', () => {
  // What a failed load leaves on screen (hydrate, store.tsx).
  const unread = reducer({}, { type: 'hydrate', state: { onboarded: false } });
  const erased = reducer(unread, { type: 'clearAll' });
  assert.equal(erased.hydrated, true);
  assert.equal(erased.onboarded, false);
  assert.deepEqual(erased.transactions, []);
  assert.equal(onboardingResumeDestination({ platform: 'ios', pendingIosSetup: false, completedCallback: false,
    hasSavedPlan: Boolean(erased.onboardingPlan), savedStage: erased.onboardingProfile?.stage ?? null }), 'welcome');
  // Erase all data, from Settings, on a phone that was in use.
  const used = reducer({}, { type: 'hydrate', state: { onboarded: true } });
  assert.equal(reducer(used, { type: 'clearAll' }).onboarded, true);
});
