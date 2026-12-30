'use strict';
// A failed save leaves the change on screen and nowhere else, and nothing said
// so. These tests drive the real StoreProvider over a storage that can fail,
// then the real notice on a clock. React, storage and drawing are stand-ins.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { loadStore } = require('../../perf/load-store.cjs');
const load = require('./load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');
const i18n = load(path.join(root, 'src/lib/i18n.ts'));

/** Enough of React to keep state between renders and to run effects after them. */
function keepingReact() {
  const slots = [];
  let cursor = 0, effects = [], dirty = false;
  const slot = make => { const index = cursor++; return slots[index] ?? (slots[index] = make()); };
  const changed = (before, now) => !before || !now || now.some((value, index) => !Object.is(value, before[index]));
  const remember = (make, deps) => {
    const kept = slot(() => ({}));
    if (changed(kept.deps, deps)) { kept.value = make(); kept.deps = deps; }
    return kept.value;
  };
  const useEffect = (run, deps) => {
    const kept = slot(() => ({}));
    if (!changed(kept.deps, deps)) return;
    kept.deps = deps;
    effects.push(() => { kept.cleanup?.(); kept.cleanup = run(); });
  };
  const react = {
    createContext: () => ({}), useContext: () => null, useMemo: remember, useCallback: (fn, deps) => remember(() => fn, deps),
    useEffect, useLayoutEffect: useEffect, useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
    useRef: value => slot(() => ({ current: value })),
    useState(initial) {
      const kept = slot(() => {
        const made = { value: typeof initial === 'function' ? initial() : initial };
        made.set = next => {
          const value = typeof next === 'function' ? next(made.value) : next;
          if (!Object.is(value, made.value)) { made.value = value; dirty = true; }
        };
        return made;
      });
      return [kept.value, kept.set];
    },
  };
  return {
    react, get dirty() { return dirty; },
    render(draw) {
      let result, turns = 0;
      do {
        assert.ok(++turns < 50, 'rendering settles');
        dirty = false; cursor = 0; effects = [];
        result = draw();
        for (const effect of effects) effect();
      } while (dirty);
      return result;
    },
  };
}
const turn = () => new Promise(resolve => setImmediate(resolve));

async function phone(t, { saved = { onboarded: true, userName: 'Sample' }, unreadable = false } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const storage = { fails: false, blocked: false, held: null, written: [] };
  const hooks = keepingReact();
  const { store } = loadStore({ stubs: {
    react: hooks.react,
    // The provider's own value, through every provider it is wrapped in.
    'react/jsx-runtime': (() => { const jsx = (_type, props) => props.children ?? props.value; return { jsx, jsxs: jsx, Fragment: 'Fragment' }; })(),
    'expo-localization': (() => { const locales = [{ languageCode: 'en', languageTag: 'en-US', regionCode: 'US' }];
      return { useLocales: () => locales, getLocales: () => locales, useCalendars: () => [{ uses24hourClock: false }] }; })(),
    // What an erase clears beside the ledger itself.
    '@/lib/complimentary-device': { complimentaryDevice: { async clear() {} } },
    '@/lib/private-alert-format-runtime': { ...require('../build/private-alert-format-runtime.js'), async erasePrivateAlertFormatKey() {} },
    '@/lib/format-library-runtime': { ...require('../build/format-library-runtime.js'), async eraseFormatLibraryInstallSecret() {} },
    '@/lib/logo-cache-lifecycle': { setLogoLookupsAllowed() {}, async removeStoredLogoSearchResults() {} },
    '@/lib/ledger-persistence': {
      LedgerResetError: class LedgerResetError extends Error {},
      createLedgerPersistence: () => ({
        load: async () => { if (unreadable) throw new Error('synthetic unreadable ledger'); return saved; },
        save: snapshot => {
          if (storage.blocked) return Promise.resolve(false);
          const write = fails => { if (fails) throw new Error('synthetic full disk'); storage.written.push(snapshot.userName); return true; };
          if (!storage.held) return Promise.resolve().then(() => write(storage.fails));
          return new Promise(resolve => storage.held.push(resolve)).then(write);
        },
        block() { storage.blocked = true; },
        reset: async () => { storage.blocked = true; await storage.erasing; storage.blocked = false; },
      }),
    },
  } });
  let value;
  const settle = async () => {
    for (let n = 0; n < 12; n++) { await turn(); if (hooks.dirty) value = hooks.render(() => store.StoreProvider({ children: null })); }
  };
  value = hooks.render(() => store.StoreProvider({ children: null }));
  await settle();
  return { storage, settle, get store() { return value; },
    /** A change, saved a moment later as in the app. */
    async change(userName) { value.setUserName(userName); await settle(); t.mock.timers.tick(700); await settle(); },
  };
}

test('a change whose save failed stays marked until a later save succeeds', async t => {
  const h = await phone(t);
  assert.equal(h.store.state.hydrated, true);
  assert.equal(h.store.unsavedChange, false);
  await h.change('First');
  assert.equal(h.store.unsavedChange, false);
  h.storage.fails = true;
  await h.change('Second');
  assert.equal(h.store.state.userName, 'Second', 'the change is on screen');
  assert.deepEqual(h.storage.written, ['First'], 'and nowhere else');
  assert.equal(h.store.unsavedChange, true);
  h.storage.fails = false;
  await h.change('Third');
  assert.equal(h.store.unsavedChange, false);
  assert.equal(h.storage.written.at(-1), 'Third');
});

test('the durable save clears it, and reports honestly when it cannot', async t => {
  const h = await phone(t);
  h.storage.fails = true;
  await h.change('Second');
  await assert.rejects(h.store.ensureDurable());
  await h.settle();
  assert.equal(h.store.unsavedChange, true);
  h.storage.fails = false;
  await h.store.ensureDurable();
  await h.settle();
  assert.equal(h.store.unsavedChange, false);
  assert.equal(h.storage.written.at(-1), 'Second');
});

test('saves that finish out of order never hide a lost change or invent one', async t => {
  const h = await phone(t);
  h.storage.held = [];
  h.store.setUserName('Older');
  const older = h.store.ensureDurable().catch(() => 'failed');
  h.store.setUserName('Newer');
  const newer = h.store.ensureDurable().catch(() => 'failed');
  const [writeOlder, writeNewer] = h.storage.held;
  // The newest change fails first; saving the one before it afterwards does not help.
  writeNewer(true);
  assert.equal(await newer, 'failed');
  writeOlder(false);
  await older; await h.settle();
  assert.equal(h.store.unsavedChange, true);
  // The other way round: the newer save already holds everything.
  h.store.setUserName('Third');
  const third = h.store.ensureDurable().catch(() => 'failed');
  h.store.setUserName('Fourth');
  const fourth = h.store.ensureDurable();
  const [, , writeThird, writeFourth] = h.storage.held;
  writeFourth(false);
  await fourth;
  writeThird(true);
  assert.equal(await third, 'failed');
  await h.settle();
  assert.equal(h.store.unsavedChange, false);
});

test('a save that is refused on purpose is not a lost change', async t => {
  const h = await phone(t);
  h.storage.blocked = true;
  await h.change('Second');
  await assert.rejects(h.store.ensureDurable());
  await h.settle();
  assert.equal(h.store.unsavedChange, false);
});

test('nothing is claimed about a ledger that could not be opened', async t => {
  const h = await phone(t, { unreadable: true });
  assert.equal(h.store.hydrationFailed, true);
  h.storage.fails = true;
  await h.change('Typed behind the recovery screen');
  assert.equal(h.store.unsavedChange, false);
});

test('an erase, a restore and sample data start clean, whatever was left over', async t => {
  const h = await phone(t);
  h.storage.fails = true;
  await h.change('Second');
  assert.equal(h.store.unsavedChange, true);

  const backup = h.store.exportBackup();
  assert.equal(h.store.restoreBackup(backup), true);
  await h.settle();
  assert.equal(h.store.unsavedChange, false, 'restore');
  await h.change('Third');
  assert.equal(h.store.unsavedChange, true);
  h.store.loadDemoData();
  await h.settle();
  assert.equal(h.store.unsavedChange, false, 'sample data');
  await h.change('Fourth');
  assert.equal(h.store.unsavedChange, true);

  // A save that was still running when the erase began fails afterwards.
  h.storage.fails = false;
  h.storage.held = [];
  h.store.setUserName('Fifth');
  const late = h.store.ensureDurable().catch(() => 'failed');
  let erased;
  h.storage.erasing = new Promise(resolve => { erased = resolve; });
  const erase = h.store.clearAll();
  await h.settle();
  assert.equal(h.store.state.hydrated, false);
  assert.equal(h.store.unsavedChange, false, 'while erasing');
  erased();
  await erase;
  h.storage.held[0](true);
  assert.equal(await late, 'failed');
  await h.settle();
  assert.equal(h.store.state.hydrated, true);
  assert.equal(h.store.state.userName, 'there');
  assert.equal(h.store.unsavedChange, false, 'after the erase');
});

// ---------------------------------------------------------------------------
// The notice
// ---------------------------------------------------------------------------
const walk = node => !node || typeof node !== 'object' ? [] : Array.isArray(node)
  ? node.flatMap(walk) : [node, ...walk(node.props?.children)];
const text = node => Array.isArray(node) ? node.map(text).join('') : node && typeof node === 'object'
  ? text(node.props?.children) : typeof node === 'string' ? node : '';

function notice(t, { language = 'en', onboarded = true, largeText = false } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const hooks = keepingReact(), spoken = [];
  const store = { state: { onboarded }, unsavedChange: false, ensureDurable: async () => {} };
  let unlocked = true, tree, failures = 0;
  const jsx = (type, props = {}) => typeof type === 'function' ? type(props) : { type, props };
  const fade = { duration: () => fade, reduceMotion: () => fade };
  const words = key => i18n.t(key, language);
  const { UnsavedChangeNotice } = load(path.join(root, 'src/components/unsaved-change-notice.tsx'), {
    react: hooks.react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': { AccessibilityInfo: { announceForAccessibility: said => spoken.push(said) }, Pressable: 'Pressable',
      StyleSheet: { create: styles => styles, hairlineWidth: 1 }, View: 'View' },
    'react-native-reanimated': { __esModule: true, default: { View: 'View' }, FadeIn: fade, FadeOut: fade, ReduceMotion: { Never: 'never' } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 34 }) },
    '@/components/lock-gate': { usePrivacyGateCleared: () => unlocked },
    '@/components/themed-text': { ThemedText: 'Text' }, '@/components/ui/icon': { Icon: 'Icon' },
    '@/constants/theme': { Colors: { dark: { warning: 'amber', primary: 'green' } }, Motion: { change: 240 }, Spacing: { one: 4, two: 8, three: 16 } },
    '@/hooks/use-large-text-layout': { useLargeTextLayout: () => largeText }, '@/hooks/use-theme': { useTheme: () => ({}) },
    '@/lib/haptics': { failed: () => { failures++; } }, '@/lib/i18n': { ...i18n, t: words },
    '@/lib/store': { useStoreSelector: select => select(store) },
  }, { setTimeout, clearTimeout });
  const render = () => { tree = hooks.render(() => UnsavedChangeNotice()); };
  render();
  const button = () => walk(tree).find(node => node.type === 'Pressable');
  return {
    words, spoken, store, get failures() { return failures; }, get tree() { return tree; }, button,
    shown: () => walk(tree).filter(node => node.type === 'Text').map(text),
    set(values) { Object.assign(store, values); render(); },
    lock(value) { unlocked = !value; render(); },
    wait(milliseconds) { t.mock.timers.tick(milliseconds); render(); },
    async press() {
      assert.notEqual(button().props.disabled, true);
      button().props.onPress(); render();
    },
    async settle() { for (let n = 0; n < 6; n++) await turn(); render(); },
  };
}

test('the notice waits for the next save, then stays until one succeeds, and speaks once', t => {
  const h = notice(t);
  h.set({ unsavedChange: true });
  h.wait(3900);
  assert.equal(h.tree, null, 'most failed saves are followed by one that works');
  h.set({ unsavedChange: false });
  h.wait(5000);
  assert.deepEqual([h.tree, h.spoken], [null, []]);

  h.set({ unsavedChange: true });
  h.wait(4000);
  assert.deepEqual(h.shown(), [h.words('changeNotSaved'), h.words('storageRecoveryRetry')]);
  h.wait(60_000);
  assert.equal(h.shown().length, 2, 'it does not leave by itself');
  // The lock covers it, and opening the phone again is not news.
  h.lock(true);
  assert.equal(h.tree, null);
  h.lock(false);
  assert.equal(h.shown().length, 2);
  assert.deepEqual(h.spoken, [h.words('changeNotSaved')]);
  h.set({ unsavedChange: false });
  assert.equal(h.tree, null);

  // The next failure is news again, after its own wait.
  h.set({ unsavedChange: true });
  assert.equal(h.tree, null);
  h.wait(4000);
  assert.equal(h.spoken.length, 2);
});

test('Try again uses the store\'s own durable save, once at a time, and answers the press', async t => {
  const h = notice(t);
  let finish, calls = 0;
  h.set({ unsavedChange: true, ensureDurable: () => { calls++; return new Promise((yes, no) => { finish = ok => ok ? yes() : no(new Error('still full')); }); } });
  h.wait(4000);
  assert.equal(h.button().props.accessibilityRole, 'button');
  await h.press();
  assert.equal(calls, 1);
  assert.equal(h.button().props.disabled, true);
  assert.deepEqual({ ...h.button().props.accessibilityState }, { disabled: true, busy: true });
  assert.equal(h.shown()[1], h.words('storageRecoveryRetrying'));
  finish(false);
  await h.settle();
  assert.deepEqual(h.shown(), [h.words('changeNotSaved'), h.words('storageRecoveryRetry')]);
  assert.equal(h.failures, 1);
  assert.deepEqual(h.spoken, [h.words('changeNotSaved'), h.words('changeNotSaved')], 'once by itself, once for the press');
  await h.press();
  h.set({ unsavedChange: false });
  finish(true);
  await h.settle();
  assert.equal(calls, 2);
  assert.equal(h.tree, null);
  assert.equal(h.spoken.at(-1), h.words('changeSaved'));
});

test('nothing shows in the first run, which answers for its own saves', t => {
  const h = notice(t, { onboarded: false });
  h.set({ unsavedChange: true });
  h.wait(10_000);
  assert.deepEqual([h.tree, h.spoken], [null, []]);
});

for (const language of ['en', 'ar']) {
  test(`plain words that wrap instead of being cut, at the largest text too: ${language}`, t => {
    for (const largeText of [false, true]) {
      const h = notice(t, { language, largeText });
      h.set({ unsavedChange: true });
      h.wait(4000);
      for (const node of walk(h.tree).filter(node => node.type === 'Text')) assert.equal(node.props.numberOfLines, undefined);
      const surface = walk(h.tree)[1].props.style.filter(Boolean).reduce((all, style) => ({ ...all, ...style }), {});
      assert.equal(surface.flexDirection, largeText ? 'column' : 'row');
      const action = h.button().props.style;
      assert.ok(action.minWidth >= 44 && action.minHeight >= 44);
      t.mock.timers.reset();
    }
    for (const key of ['changeNotSaved', 'changeSaved']) {
      const said = i18n.t(key, language);
      assert.doesNotMatch(said, language === 'ar' ? /[A-Za-z٠-٩!]/ : /[؀-ۿ!]/);
    }
  });
}

test('it is mounted once, inside the lock and under the toasts', () => {
  const layout = fs.readFileSync(path.join(root, 'src/components/app-root-layout.tsx'), 'utf8');
  assert.equal(layout.match(/<UnsavedChangeNotice \/>/g).length, 1);
  // Inside the toast provider a toast is drawn after it, so its Undo stays reachable.
  assert.match(layout, /<LockGate>[\s\S]*<ToastProvider>[\s\S]*<UnsavedChangeNotice \/>\s*<\/ToastProvider>[\s\S]*<\/LockGate>/);
});
