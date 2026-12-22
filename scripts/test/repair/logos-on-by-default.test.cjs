'use strict';
// Owner rule (28 Nov 2026, restated 14 Dec: "never have without logos"):
// every merchant and bank gets an online logo attempt, on by default on iOS
// and Android. There is no consent prompt, no opt-in and no Settings switch.
// A reviewed on-device identity wins; any other name is searched online.
// Only a saved local-only (private) preference turns them off. Build 1.0.2
// (431) shipped a Home prompt and a Settings switch that kept logos off until
// the user chose; this guard keeps that from coming back unnoticed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadStore } = require('../../perf/load-store.cjs');
const root = path.resolve(__dirname, '../../..');
const { reducer, store } = loadStore();
const hydrate = patch => reducer({ hydrated: false, transactions: [], accounts: [] }, {
  type: 'hydrate', state: { onboarded: true, language: 'en', marketId: 'AE', transactions: [], accounts: [], ...patch },
});
const OPT_IN_IDS = ['home-logo-choice', 'home-logo-allow', 'home-logo-decline', 'settings-online-logos'];

test('logos are on after hydration whatever an old device choice says, and off only in private mode', () => {
  for (const artworkConsentV1 of [undefined, false, true]) for (const privateMode of [false, true]) {
    const state = hydrate({ artworkConsentV1, privateMode });
    assert.equal(state.hydrated, true);
    assert.equal(state.privateMode, privateMode);
    assert.equal(store.allowsArtwork(state), !privateMode, `consent ${artworkConsentV1}, private ${privateMode}`);
  }
  for (const artworkConsentV1 of [undefined, false, true]) {
    assert.equal(store.allowsArtwork({ hydrated: false, privateMode: false, artworkConsentV1 }), false, 'nothing before hydration');
  }
});

test('the store feeds the same gate to the avatars and to the lookup lifecycle', () => {
  const source = fs.readFileSync(path.join(root, 'src/lib/store.tsx'), 'utf8');
  assert.match(source, /setLogoLookupsAllowed\(allowsArtwork\(next\)\)/);
  assert.match(source, /OnlineLogosContext\.Provider value=\{allowsArtwork\(state\)\}/);
  const gate = source.match(/export function allowsArtwork\([^)]*\)[^{]*\{([^}]*)\}/)[1];
  assert.doesNotMatch(gate, /artworkConsentV1|onlineLogosEnabled|Platform/, gate);
});

test('no app source reads the old 1.0.2 logo choice', () => {
  const files = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith('.generated.ts')) files.push(full);
    }
  };
  walk(path.join(root, 'src'));
  // types.ts keeps the optional field so old states and backups still parse;
  // store.tsx only carries it through restore and drops it from exports.
  const allowed = new Set(['src/lib/types.ts', 'src/lib/store.tsx']);
  for (const file of files) {
    const rel = path.relative(root, file).split(path.sep).join('/');
    const text = fs.readFileSync(file, 'utf8');
    if (allowed.has(rel)) continue;
    assert.doesNotMatch(text, /artworkConsentV1/, rel);
    for (const id of OPT_IN_IDS) assert.ok(!text.includes(id), `${rel} renders ${id}`);
  }
  const storeSource = fs.readFileSync(path.join(root, 'src/lib/store.tsx'), 'utf8');
  // Restore may carry the device's old value along; nothing may compare it or write it.
  assert.doesNotMatch(storeSource, /artworkConsentV1\s*(?:[!=]==?|\?\?|&&|\|\|)|\{\s*artworkConsentV1\s*:/);
});

test('Home never asks about logos', () => {
  const { harness, walk } = require('./journal-harness.cjs');
  for (const language of ['en', 'ar']) for (const privateMode of [false, true]) {
    for (const artworkConsentV1 of [undefined, false, true]) {
      const h = harness({ language, privateMode, artworkConsentV1 });
      for (const id of OPT_IN_IDS) {
        assert.equal(walk(h.tree).find(node => node.props?.testID === id), undefined, `${language}/${privateMode}/${artworkConsentV1}: ${id}`);
      }
    }
  }
});

test('Settings has no logo switch on either platform', () => {
  const { createWorkflowHarness, walk } = require('../workflows/workflow-harness.cjs');
  for (const platform of ['ios', 'android']) for (const language of ['en', 'ar']) {
    for (const artworkConsentV1 of [undefined, false, true]) {
      const h = createWorkflowHarness({ platform, language, state: { privateMode: false, artworkConsentV1 } });
      const tree = h.renderScreen('settings');
      assert.equal(walk(tree).find(node => node.props?.testID === 'settings-online-logos'), undefined);
      const switches = walk(tree).filter(node => node.props?.accessibilityRole === 'switch');
      assert.ok(switches.length > 0, 'the harness rendered the Settings switches');
      for (const node of switches) {
        assert.doesNotMatch(String(node.props.accessibilityLabel ?? ''), /logo|شعار/i, `${platform}/${language}`);
      }
    }
  }
});

test('a merchant outside the reviewed catalogue is still searched online, and never in private mode', async () => {
  // The real resolver graph; only storage, the network and the env are stubbed.
  const ts = require('typescript');
  const vm = require('node:vm');
  const requests = [];
  const fetch = async url => {
    requests.push(String(url));
    return String(url).startsWith('https://itunes.apple.com/')
      ? { ok: true, json: async () => ({ resultCount: 0, results: [] }) }
      : { ok: true, json: async () => [] };
  };
  const storage = { getItem: async () => null, setItem: async () => {}, removeItem: async () => {},
    getAllKeys: async () => [], multiRemove: async () => {} };
  const modules = new Map();
  const requireModule = id => {
    if (id === 'react-native') return { Platform: { OS: 'android' } };
    if (id === '@react-native-async-storage/async-storage') return storage;
    if (id === 'expo-constants') return { __esModule: true, default: { expoConfig: { extra: {} } } };
    if (modules.has(id)) return modules.get(id);
    assert.ok(id.startsWith('@/lib/'), id);
    const filename = path.join(root, 'src/lib', id.slice(6) + '.ts');
    const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { fileName: filename,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
    const exports = {};
    modules.set(id, exports);
    vm.runInNewContext(output, { exports, require: requireModule, process: { env: { EXPO_PUBLIC_WAFRA_BRANDFETCH_CLIENT_ID: 'fixture' } },
      fetch, AbortController, setTimeout, clearTimeout, Date, console, URL }, { filename });
    return exports;
  };
  const { setLogoLookupsAllowed } = requireModule('@/lib/logo-cache-lifecycle');
  const deps = { '@/lib/merchant-logo-resolver': requireModule('@/lib/merchant-logo-resolver') };
  const { resolveRemoteMerchantLogo } = deps['@/lib/merchant-logo-resolver'];
  const unknown = 'Zorvilo Kitchen';

  // The hydrated store with local-only mode on: nothing leaves the phone.
  for (const privateMode of [true, false]) {
    setLogoLookupsAllowed(store.allowsArtwork(hydrate({ privateMode })));
    requests.length = 0;
    await resolveRemoteMerchantLogo(`${unknown} ${privateMode ? 'A' : 'B'}`, undefined, 'search');
    if (privateMode) assert.deepEqual(requests, [], 'private mode sends no search');
    else {
      assert.ok(requests.some(url => url.startsWith('https://api.brandfetch.io/') && decodeURIComponent(url).includes(unknown)),
        `an unknown merchant is searched on Brandfetch: ${requests.join(' ')}`);
      assert.ok(requests.some(url => url.startsWith('https://itunes.apple.com/')), 'then on the App Store after a Brandfetch miss');
    }
  }
});
