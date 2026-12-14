'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const turn = () => new Promise(resolve => setImmediate(resolve));
const REFERER = Object.freeze({ Referer: 'https://wafra-app-azg.pages.dev/' });

// Merchant and bank logos are on by default on iOS and Android, with no
// switch and no consent step. Only a saved local-only preference (or a store
// that has not hydrated yet) stops them. A miss, an error or no network leaves
// the letter avatar. The store gate itself is pinned in logos-on-by-default.test.cjs.
//
// Executes the real component's state/effect lifecycle while replacing only
// React/native rendering and the resolver boundary. No device data or network.
function harness(kind, { platform = 'ios', privateMode = false, hydrated = true } = {}) {
  const frames = new Map();
  const rootFrame = { hooks: [], cursor: 0 };
  let frame = rootFrame;
  let effects = [];
  let calls = 0;
  const idle = { scheduled: 0, cancelled: 0 };
  const listeners = new Set();
  const timers = new Set();
  const AppState = { addEventListener(_type, cb) { listeners.add(cb); return { remove: () => listeners.delete(cb) }; } };
  let resolveLogo = async () => identity;
  const state = { privateMode, hydrated };
  const identity = { id: 'brandfetch:choithrams.com', domain: 'choithrams.com', logoUrl: 'https://cdn.brandfetch.io/domain/choithrams.com?c=fixture' };
  const react = {
    useState(initial) {
      const hooks = frame.hooks;
      const index = frame.cursor++;
      if (!(index in hooks)) hooks[index] = { value: initial };
      return [hooks[index].value, value => { hooks[index].value = value; }];
    },
    useEffect(effect, deps) {
      const hooks = frame.hooks;
      const index = frame.cursor++;
      const previous = hooks[index];
      if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) {
        effects.push(() => { previous?.cleanup?.(); hooks[index] = { deps, cleanup: effect() }; });
      }
    },
    // The avatars are React.memo components; the harness calls the inner
    // function directly, so memo is identity here.
    memo: component => component,
  };
  const jsx = (type, props, key) => ({ type, props, key });
  const lookups = [];
  const resolve = (...args) => { calls++; lookups.push(args); return resolveLogo(...args); };
  const deps = {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { AppState, View: 'View', Platform: { OS: platform }, StyleSheet: { create: v => v, absoluteFill: {}, hairlineWidth: 1 } },
    'expo-image': { Image: 'Image' },
    '@/constants/theme': { Radius: {}, BandPalettes: { light: { accounts: { glyphGround: '#EEE', tint: '#2F6577', rule: '#DDD' } }, dark: { accounts: { glyphGround: '#222', tint: '#7FB4C4', rule: '#333' } } } },
    // Avatars subscribe to the narrow online-logo context, not the whole
    // store, so a ledger mutation cannot re-render every row's artwork. The
    // real provider value is pinned by the store test below.
    '@/lib/store': { useOnlineLogosAllowed: () => state.hydrated && !state.privateMode },
    '@/hooks/use-theme': { useTheme: () => ({}) },
    '@/hooks/use-color-scheme': { useColorScheme: () => 'dark' },
    '@/hooks/use-band': { useBand: () => ({ glyphGround: '#2E2A23' }) },
    '@/components/ui/monogram-avatar': { MonogramAvatar: 'Monogram' },
    '@/lib/merchant-logo-resolver': { resolveRemoteMerchantLogo: resolve },
    '@/lib/bank-logo-resolver': { resolveBankLogo: resolve },
    // The category catalogue's income/expense split, and the ledger's money-movement categories.
    '@/lib/categories': { getCategory: id => ({ type: ['salary', 'business'].includes(id) || String(id).startsWith('custom:income:') ? 'income' : 'expense' }) },
    '@/lib/ledger': { isMoneyMovementCategory: id => id === 'cash-withdrawal' || id === 'investing' },
    '@/lib/verified-logo-identities': {
      logoImageSource: uri => ({ uri, headers: REFERER }),
      isSiteIconUrl: uri => uri.startsWith('https://t3.gstatic.com/'), MIN_SITE_ICON_PIXELS: 48,
    },
  };
  // Lookups are deferred to an idle turn on the phone; the harness runs the
  // callback immediately so `flush` still observes every effect.
  const module = load(path.join(root, `src/components/ui/${kind}-avatar.tsx`), deps, {
    requestIdleCallback: callback => { idle.scheduled++; callback(); return idle.scheduled; },
    cancelIdleCallback: () => { idle.cancelled++; },
    setTimeout: fn => { timers.add(fn); return fn; },
    clearTimeout: fn => timers.delete(fn),
    AbortController,
  });
  const Component = kind === 'merchant' ? module.MerchantAvatar : module.BankAvatar;
  const props = kind === 'merchant' ? { title: 'Choithrams', category: 'groceries' } : { account: { bankName: 'FAB', kind: 'bank' } };
  // Expand internal components (LogoTile, the letter wrapper) with their own hook frames.
  function expand(node, keyPath = 'root') {
    if (!node || typeof node !== 'object') return node;
    if (typeof node.type === 'function') {
      const key = `${keyPath}/${node.type.name}:${node.key ?? ''}`;
      if (!frames.has(key)) frames.set(key, { hooks: [], cursor: 0 });
      const saved = frame;
      frame = frames.get(key); frame.cursor = 0;
      const out = node.type(node.props);
      frame = saved;
      return expand(out, key);
    }
    const children = node.props?.children;
    if (children === undefined) return node;
    const list = [children].flat(Infinity).map((child, i) => expand(child, `${keyPath}.${i}`));
    return { ...node, props: { ...node.props, children: list } };
  }
  return {
    expire: () => { for (const fn of [...timers]) { timers.delete(fn); fn(); } },
    foreground: () => { for (const fn of listeners) fn('active'); },
    state, identity, idle, props, lookups, get calls() { return calls; }, setResolve: fn => { resolveLogo = fn; },
    render: () => { frame = rootFrame; rootFrame.cursor = 0; return expand(Component(props)); },
    flush: () => { const pending = effects; effects = []; pending.forEach(run => run()); },
  };
}
function find(node, predicate, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (predicate(node)) out.push(node);
  for (const child of [node.props?.children].flat(Infinity)) find(child, predicate, out);
  return out;
}
const remoteSources = node => find(node, n => n.type === 'Image').map(n => n.props.source?.uri).filter(Boolean);
const letters = node => find(node, n => n.type === 'Monogram');
const images = node => find(node, n => n.type === 'Image');

for (const platform of ['ios', 'android']) for (const kind of ['merchant', 'bank']) {
  test(`${platform} ${kind}: online logo is on by default and loads on an idle turn`, async () => {
    const h = harness(kind, { platform });
    h.render(); h.flush(); await turn();
    assert.equal(h.calls, 1, 'one lookup for the visible row');
    assert.equal(h.idle.scheduled, 1, 'the lookup waits for an idle turn, never the render');
    const node = h.render();
    assert.deepEqual(remoteSources(node), [h.identity.logoUrl]);
    assert.equal(images(node)[0].props.source.headers, REFERER, 'the hotlinked image carries the Referer Brandfetch requires');
  });
}

for (const kind of ['merchant', 'bank']) {
  test(`${kind}: the letter shows first and stays until the remote image loads`, async () => {
    const h = harness(kind);
    const first = h.render();
    assert.equal(letters(first).length, 1, 'the row paints a letter before any lookup');
    assert.equal(images(first).length, 0);
    h.flush(); await turn();
    const loading = h.render();
    assert.equal(letters(loading).length, 1, 'resolution supplies a URL, not decoded artwork');
    images(loading)[0].props.onLoad();
    const loaded = h.render();
    assert.equal(letters(loaded).length, 0);
    assert.equal(images(loaded).length, 1);
  });
  test(`${kind}: a lookup miss (no confident match, offline) keeps the letter`, async () => {
    const h = harness(kind);
    h.setResolve(async () => null);
    h.render(); h.flush(); await turn();
    const node = h.render();
    assert.equal(h.calls, 1);
    assert.deepEqual(remoteSources(node), []);
    assert.equal(letters(node).length, 1);
  });
  test(`${kind}: an image error falls back to the letter`, async () => {
    const h = harness(kind);
    h.render(); h.flush(); await turn();
    images(h.render())[0].props.onError();
    const node = h.render();
    assert.deepEqual(remoteSources(node), []);
    assert.equal(letters(node).length, 1);
  });
  if (kind === 'merchant') {
    test('merchant: a failed logo tries its fallback (the site icon) before the letter, and refuses a blurry favicon', async () => {
      const site = 'https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https%3A%2F%2Fchoithrams.com&size=128';
      const h = harness(kind);
      h.setResolve(async () => ({ ...h.identity, fallbackLogoUrl: site }));
      h.render(); h.flush(); await turn();
      images(h.render())[0].props.onError();
      const fallback = images(h.render());
      assert.equal(fallback[0].props.source.uri, site, 'Brandfetch has nothing: the site\'s own icon is tried');
      assert.equal(letters(h.render()).length, 1, 'the letter holds the tile while the fallback loads');
      fallback[0].props.onLoad({ source: { width: 16, height: 16 } });
      assert.deepEqual(remoteSources(h.render()), [], 'a 16px favicon is not drawn blown up; the letter stays');
      assert.equal(letters(h.render()).length, 1);

      const sharp = harness(kind);
      sharp.setResolve(async () => ({ ...sharp.identity, logoUrl: site, fallbackLogoUrl: sharp.identity.logoUrl }));
      sharp.render(); sharp.flush(); await turn();
      images(sharp.render())[0].props.onLoad({ source: { width: 128, height: 128 } });
      assert.equal(letters(sharp.render()).length, 0, 'a sharp site icon is drawn');
    });
  }
  test(`${kind}: nothing is looked up before the store hydrates`, async () => {
    const h = harness(kind, { hydrated: false });
    h.render(); h.flush(); await turn();
    assert.equal(h.calls, 0);
    assert.equal(h.idle.scheduled, 0);
  });
  test(`${kind}: saved local-only preference blocks lookup and remote image sources`, () => {
    const h = harness(kind, { privateMode: true });
    const node = h.render(); h.flush();
    assert.equal(h.calls, 0);
    assert.deepEqual(remoteSources(node), []);
    assert.equal(letters(node).length, 1);
  });
  test(`${kind}: existing remote artwork disappears immediately when local-only preference is on`, async () => {
    const h = harness(kind);
    h.render(); h.flush(); await turn();
    assert.equal(remoteSources(h.render()).length, 1);
    h.state.privateMode = true;
    assert.deepEqual(remoteSources(h.render()), [], 'render must hide the URL before the cleanup effect runs');
    h.flush();
    assert.equal(h.idle.cancelled, 1, 'the pending idle job is cancelled on the way out');
  });
  test(`${kind}: late resolution cannot introduce artwork after local-only preference changes`, async () => {
    const h = harness(kind);
    const pending = deferred(); h.setResolve(() => pending.promise);
    h.render(); h.flush();
    h.state.privateMode = true; h.render(); h.flush();
    pending.resolve(h.identity); await turn();
    assert.deepEqual(remoteSources(h.render()), []);
    assert.equal(h.calls, 1);
  });
}

test('merchant: a new title on a mounted row never shows the previous merchant\'s logo', async () => {
  const h = harness('merchant');
  h.render(); h.flush(); await turn();
  assert.equal(remoteSources(h.render()).length, 1);
  h.props.title = 'Another Merchant';
  const next = h.render();
  assert.deepEqual(remoteSources(next), [], 'the old result is keyed to the old title');
  assert.equal(letters(next).length, 1);
  h.flush(); await turn();
  assert.equal(h.calls, 2, 'the new title is looked up');
});

test('ledger artwork is on by default: only hydration and local-only mode gate it', () => {
  const { store } = require('../../perf/load-store.cjs').loadStore();
  for (const hydrated of [true, false]) for (const privateMode of [true, false]) {
    for (const artworkConsentV1 of [undefined, false, true]) for (const onlineLogosEnabled of [true, false]) {
      assert.equal(store.allowsArtwork({ hydrated, privateMode, artworkConsentV1, onlineLogosEnabled }),
        hydrated && !privateMode);
    }
  }
});

for (const kind of ['merchant', 'bank']) {
  test(`${kind}: scrolling a row away cancels its lookup instead of forcing it to finish`, async () => {
    const h = harness(kind);
    const signals = [];
    h.setResolve((...args) => { signals.push(args.find(arg => arg && typeof arg === 'object' && 'aborted' in arg)); return deferred().promise; });
    h.render(); h.flush();
    h.state.privateMode = true; h.render(); h.flush();
    assert.equal(h.idle.cancelled, 1, 'a queued idle job is cancelled when the row goes away');
    assert.equal(signals[0]?.aborted, true, `the in-flight ${kind} lookup is aborted`);
  });
}

test('merchant: only spending at a merchant is searched online; transfers, income and money movement use the catalogue', async () => {
  const scopeFor = async (props) => {
    const h = harness('merchant');
    Object.assign(h.props, props);
    h.render(); h.flush(); await turn();
    assert.equal(h.calls, 1, 'every row still gets its on-device catalogue match');
    return h.lookups[0][2];
  };
  assert.equal(await scopeFor({ category: 'groceries' }), 'search', 'a purchase is searched online');
  assert.equal(await scopeFor({ category: 'other' }), 'search', 'an unsorted purchase too');
  // The row says it is a transfer, or the category names a payer or no shop at all.
  assert.equal(await scopeFor({ category: 'other', lookup: 'on-device' }), 'on-device', 'a transfer row');
  for (const category of ['salary', 'business', 'custom:income:0123456789abcdef0123456789abcdef', 'cash-withdrawal', 'investing']) {
    assert.equal(await scopeFor({ category }), 'on-device', category);
  }
});

test('transfer rows and the entry sheet ask for the catalogue only', () => {
  const row = fs.readFileSync(path.join(root, 'src/components/transaction-row.tsx'), 'utf8');
  assert.match(row, /const logoLookup = isTransfer \|\| pending \? 'on-device' : 'search';/);
  assert.equal(row.match(/<MerchantAvatar [^>]*lookup=\{logoLookup\}/g)?.length, 2, 'both row layouts pass it');
  const sheet = fs.readFileSync(path.join(root, 'src/components/entry-detail-sheet.tsx'), 'utf8');
  assert.match(sheet, /<MerchantAvatar[^>]*\s+lookup=\{confirmedTransfer \|\| transferReview \? 'on-device' : 'search'\}/);
});

test('idle logo work waits for a truly idle turn, with no forced deadline while scrolling', () => {
  for (const kind of ['merchant', 'bank']) {
    const source = fs.readFileSync(path.join(root, `src/components/ui/${kind}-avatar.tsx`), 'utf8');
    assert.match(source, /requestIdleCallback\(/);
    assert.doesNotMatch(source, /requestIdleCallback\([\s\S]*?\},\s*\{\s*timeout/, `${kind}: no timeout option`);
  }
});

test('Settings has no logo switch and explains the lookup in the privacy sheet', () => {
  const settings = fs.readFileSync(path.join(root, 'src/app/settings.tsx'), 'utf8');
  assert.doesNotMatch(settings, /settings-online-logos|onlineLogosTitle|artworkConsentV1/);
  assert.match(settings, /t\('privacyLogosBody'\)/);
  const strings = fs.readFileSync(path.join(root, 'src/lib/i18n.ts'), 'utf8');
  const body = strings.slice(strings.indexOf('privacyLogosBody:'), strings.indexOf('privacyLegacyTitle:'));
  assert.match(body, /en: 'Merchant and bank logos load online\./);
  assert.match(body, /ar: 'تُحمَّل شعارات التجّار والبنوك عبر الإنترنت\./);
  // To find a logo only a cleaned name leaves the phone: Brandfetch, then Apple's App Store search.
  assert.match(body, /sends only a cleaned merchant or bank name — not the amount, account or card number, or bank message — to Brandfetch/);
  assert.match(body, /ترسل وفرة اسماً منظّفاً للتاجر أو البنك فقط — دون المبلغ أو رقم الحساب أو البطاقة أو نص رسالة البنك — إلى Brandfetch/);
  assert.match(body, /Apple’s App Store search/);
  assert.match(body, /بحث App Store لدى Apple/);
  assert.match(body, /Brandfetch and Apple can see that name and your network address/);
  assert.match(body, /network address/);
  assert.match(body, /عنوان اتصالك بالشبكة/);
  for (const host of ['Brandfetch', 'Apple', 'Google']) {
    assert.ok(body.split(host).length >= 3, host + ' appears in both languages');
  }
  assert.doesNotMatch(body, /in Settings|في الإعدادات|off by default|متوقفة افتراضياً/);
});

test('a merchant whose artwork failed offline can recover once on return to the app', async () => {
  const h = harness('merchant');
  h.render(); h.flush(); await turn();
  images(h.render())[0].props.onError();
  const missed = h.render(); h.flush();
  assert.equal(letters(missed).length, 1);
  h.foreground();
  const retry = h.render(); h.flush();
  assert.equal(images(retry).length, 1);
  images(retry)[0].props.onError();
  h.render(); h.flush(); h.foreground();
  assert.equal(images(h.render()).length, 0, 'a permanent miss does not retry forever');
});

test('a placeholder-sized primary image switches to a real alternate instead of hiding the letter', async () => {
  const h = harness('merchant');
  const alt = 'https://t3.gstatic.com/faviconV2?size=128';
  h.setResolve(async () => ({ ...h.identity, fallbackLogoUrl: alt }));
  h.render(); h.flush(); await turn();
  images(h.render())[0].props.onLoad({ source: { width: 1, height: 1 } });
  assert.deepEqual(remoteSources(h.render()), [alt]);
  assert.equal(letters(h.render()).length, 1);
});

test('bank artwork can recover via a reviewed site icon and never follows a recycled account', async () => {
  const h = harness('bank');
  const fallback = 'https://t3.gstatic.com/faviconV2?size=128';
  h.setResolve(async () => ({ ...h.identity, fallbackLogoUrl: fallback }));
  h.render(); h.flush(); await turn();
  images(h.render())[0].props.onError();
  assert.deepEqual(remoteSources(h.render()), [fallback]);
  images(h.render())[0].props.onLoad({ source: { width: 64, height: 64 } });
  assert.equal(letters(h.render()).length, 0);
  h.props.account = { bankName: 'Another Bank', kind: 'bank' };
  assert.deepEqual(remoteSources(h.render()), []);
});

for (const kind of ['merchant', 'bank']) {
  test(kind + ': a stalled primary switches to its alternate, while decoded artwork stays put', async () => {
    const alternate = 'https://t3.gstatic.com/faviconV2?size=128';
    for (const loaded of [false, true]) {
      const h = harness(kind);
      h.setResolve(async () => ({ ...h.identity, fallbackLogoUrl: alternate }));
      h.render(); h.flush(); await turn();
      const first = images(h.render())[0]; h.flush();
      if (loaded) {
        first.props.onLoad({ source: { width: 128, height: 128 } });
        h.render(); h.flush();
      }
      h.expire();
      assert.deepEqual(remoteSources(h.render()), [loaded ? h.identity.logoUrl : alternate]);
      if (!loaded) {
        first.props.onLoad({ source: { width: 128, height: 128 } });
        assert.equal(letters(h.render()).length, 1, 'late result must not uncover an undecoded alternate');
      }
    }
  });
}
