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
  // What the phone knows of a title without asking anybody. Undefined: only a search can tell.
  let knownLogo = () => undefined;
  let updates = 0;
  let forget = () => {};
  const state = { privateMode, hydrated };
  const identity = { id: 'brandfetch:choithrams.com', domain: 'choithrams.com', logoUrl: 'https://cdn.brandfetch.io/domain/choithrams.com?c=fixture' };
  const react = {
    useState(initial) {
      const hooks = frame.hooks;
      const index = frame.cursor++;
      if (!(index in hooks)) hooks[index] = { value: typeof initial === 'function' ? initial() : initial };
      const slot = hooks[index];
      return [slot.value, next => {
        const value = typeof next === 'function' ? next(slot.value) : next;
        if (!Object.is(value, slot.value)) updates++;
        slot.value = value;
      }];
    },
    useRef(initial) {
      const hooks = frame.hooks;
      const index = frame.cursor++;
      return hooks[index] ??= { current: initial };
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
  const clock = {
    setTimeout: (fn, ms = 0) => { const timer = { fn, ms }; timers.add(timer); return timer; },
    clearTimeout: timer => timers.delete(timer),
  };
  /** Fires every timer set for at most this long, with those they set in turn. */
  const pass = ms => { for (const timer of timers) if (timer.ms <= ms) { timers.delete(timer); timer.fn(); } };
  const artwork = fs.existsSync(path.join(root, 'src/lib/logo-artwork.ts')) ? load(path.join(root, 'src/lib/logo-artwork.ts'), {
    '@/lib/logo-cache-lifecycle': { registerLogoCacheReset: reset => { forget = reset; } },
  }, clock) : {};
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
    '@/lib/merchant-logo-resolver': { resolveRemoteMerchantLogo: resolve, knownMerchantLogo: (...args) => knownLogo(...args) },
    '@/lib/logo-artwork': artwork,
    '@/lib/bank-logo-resolver': { resolveBankLogo: resolve },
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
    ...clock,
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
    expire: () => pass(3_000),
    /** A moment too long for a picture kept on the phone. */
    late: () => pass(150),
    /** The letter is due, and nothing has been put on screen yet. */
    letterDue: () => { for (const timer of [...timers]) if (timer.ms === 120) { timers.delete(timer); timer.fn(); } },
    /** Nothing more to wait for: arrivals have landed. */
    get updates() { return updates; },
    get waiting() { return timers.size; },
    setKnown: fn => { knownLogo = fn; },
    forget: () => forget(),
    /** The row leaves the screen and comes back as a new one, in the same session. */
    comeBack: () => {
      for (const { hooks } of [rootFrame, ...frames.values()]) for (const hook of hooks) hook?.cleanup?.();
      frames.clear(); rootFrame.hooks = []; effects = [];
    },
    foreground: () => { for (const fn of listeners) fn('active'); },
    state, identity, idle, props, lookups, get calls() { return calls; }, setResolve: fn => { resolveLogo = fn; },
    // What is on screen a moment later: logos that arrived together have been applied (a tenth of a second at most).
    render: () => { pass(100); frame = rootFrame; rootFrame.cursor = 0; return expand(Component(props)); },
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

test('merchant: the avatar asks the on-device catalogue only, unless the caller passes a purchase scope', async () => {
  const scopeFor = async (props) => {
    const h = harness('merchant');
    Object.assign(h.props, props);
    h.render(); h.flush(); await turn();
    assert.equal(h.calls, 1, 'every row still gets its on-device catalogue match');
    return h.lookups[0][2];
  };
  assert.equal(await scopeFor({}), 'on-device', 'no scope passed: the catalogue only');
  assert.equal(await scopeFor({ lookup: 'search' }), 'search', 'a purchase scope from merchantLogoScope');
  assert.equal(await scopeFor({ lookup: 'on-device' }), 'on-device');
});

// The one rule every logo surface asks (src/lib/merchant-logo-scope.ts).
const scope = require('../build/merchant-logo-scope.js');
const purchase = (overrides = {}) => ({
  id: 'p1', type: 'expense', title: 'Zorvilo Kitchen', category: 'dining', amountFils: 4_500, date: '2026-07-15',
  accountId: 'bank', source: 'sms', smsKey: 'k1', cardPurchase: true, ...overrides,
});
const decided = ownership => ({ version: 1, ownership, decidedAt: 1 });

test('merchantLogoScope: only a purchase from a merchant is searched', () => {
  for (const [label, row] of [
    ['a card purchase', purchase()],
    ['a card purchase filed under other', purchase({ category: 'other' })],
    ['a purchase at a shop named for someone ("Paul Smith")', purchase({ title: 'Paul Smith', category: 'shopping' })],
    ['a parsed preview row the parser marked', { type: 'expense', title: 'Salik Auto', category: 'transport', cardPurchase: true }],
  ]) assert.equal(scope.merchantLogoScope(row), 'search', label);
  for (const [label, row] of [
    ['income of any category', purchase({ type: 'income', category: 'other' })],
    ['salary', purchase({ type: 'income', category: 'salary' })],
    ['cash withdrawal', purchase({ category: 'cash-withdrawal' })],
    ['money moved to investments', purchase({ category: 'investing' })],
    ['a flagged transfer', purchase({ isTransfer: true })],
    ['an external transfer after the person answered "someone else"',
      purchase({ title: 'Raju Kumar', category: 'other', isTransfer: true, transferDecision: decided('external') })],
    ['a transfer the person declined', purchase({ title: 'Raju Kumar', category: 'other', isTransfer: true, transferDecision: decided('none') })],
    ['their own transfer', purchase({ title: 'Raju Kumar', isTransfer: true, transferDecision: decided('own') })],
    ['an unanswered transfer', purchase({ title: 'Outgoing transfer', category: 'other' })],
    ['a matched transfer half', purchase({ transferMatch: { version: 1, counterpartId: 'x' } })],
    ['a payment-flow side', purchase({ paymentFlowSide: 'funding' })],
    ['a card-payment side', purchase({ cardPaymentSide: 'debit' })],
    ['a person named on a purchase row', purchase({ title: 'Raju Kumar', category: 'other' })],
    ['a remittance', purchase({ title: 'Western Union to JOHN SMITH', category: 'other' })],
    ['a UPI handle', purchase({ title: 'UPI raju@okaxis', category: 'other' })],
    ['a payee after PayPal\'s star', purchase({ title: 'Farhanausma', category: 'other', viaProcessor: 'paypal' })],
    ['a payee after Ziina\'s star', purchase({ title: 'John Smith', category: 'other', viaProcessor: 'ziina' })],
    ['a shop after Mamo\'s star', purchase({ title: 'Zorvilo Kitchen', category: 'dining', viaProcessor: 'mamo' })],
    ['a kunya', purchase({ title: 'Abo Alo', category: 'other' })],
    ['a family name last', purchase({ title: 'Imran Khan', category: 'shopping' })],
    ['a person-to-person payment the parser titled', purchase({ title: 'Transfer to Test Person', category: 'other' })],
    // Not proven to be a card purchase: the catalogue only, as in 1.0.2.
    ['a row from before the marker (1.0.2)', purchase({ title: 'Farhanausma', category: 'other', cardPurchase: undefined })],
    ['an unmarked purchase in a real category', purchase({ cardPurchase: undefined })],
    ['a statement line', purchase({ title: 'PAYPAL *ZORVILO', category: 'shopping', captureSource: 'pdf', cardPurchase: undefined })],
    ['a hand-entered payment', purchase({ title: 'Lunch with Kofi', source: 'manual', smsKey: undefined })],
    ['a purchase the person renamed', purchase({ title: 'Lunch with Kofi', userEdited: true, titleEdited: true })],
    ['a parsed preview row with no marker', { type: 'expense', title: 'Zorvilo Kitchen', category: 'dining' }],
  ]) assert.equal(scope.merchantLogoScope(row), 'on-device', label);
});

test('bills and plans are searched only for a linked business payee', () => {
  for (const [label, bill] of [
    ['a typed reminder for help at home', { title: 'Maid Priya', category: 'home-services' }],
    ['a typed driver salary', { title: 'Driver salary Raju', category: 'transport', autoDetected: true }],
    ['a typed utility the person named themselves', { title: 'du Home Internet', category: 'telecom' }],
    ['a linked bill filed under other', { title: 'Zorvilo Supplies', category: 'other', autoDetected: true }],
    ['rent', { title: 'Al Noor Properties', category: 'rent', importIdentity: 'account:•4021' }],
    ['a linked bill named for a person', { title: 'Raju Kumar', category: 'utilities', importIdentity: 'account:•4021' }],
    // A reminder made from detected charges: its rows may have been paid to a person.
    ['a reminder made from a detected plan', { title: 'du Home Internet', category: 'telecom', autoDetected: true }],
  ]) assert.equal(scope.billLogoScope(bill), 'on-device', label);
  assert.equal(scope.billLogoScope({ title: 'DEWA', category: 'utilities', importIdentity: 'account:•4021' }), 'search');
  assert.equal(scope.billLogoScope({ title: 'du Home Internet', category: 'telecom', autoDetected: true,
    importIdentity: 'account:•4021' }), 'search');
  assert.equal(scope.subscriptionLogoScope({ title: 'Zorvilo Plus', category: 'entertainment', group: 'subscription',
    logoScope: 'search' }), 'search');
  assert.equal(scope.subscriptionLogoScope({ title: 'Etisalat Postpaid', category: 'telecom', group: 'utility',
    logoScope: 'search' }), 'search');
  for (const group of ['commitment', 'housing']) {
    assert.equal(scope.subscriptionLogoScope({ title: 'Raju Kumar', category: 'other', group, logoScope: 'search' }),
      'on-device', group);
  }
  // A plan inherits its charges: one row that may not be searched keeps it on the phone.
  assert.equal(scope.subscriptionLogoScope({ title: 'Zorvilo Plus', category: 'entertainment', group: 'subscription',
    logoScope: 'on-device' }), 'on-device');
});

test('a merchant aggregate is searched only when every row under it is a purchase', () => {
  const analytics = require('../build/analytics.js');
  const live = new Set(['bank']);
  const external = purchase({ id: 'p2', title: 'Zorvilo Kitchen', category: 'other', isTransfer: true, transferDecision: decided('external') });
  const [mixed] = analytics.topMerchants([purchase(), external], '2026-07', 5, live, new Set());
  assert.equal(mixed.count, 2, 'an external transfer counts as spending');
  assert.equal(mixed.logoScope, 'on-device', 'one transfer under the name keeps the whole entry on the phone');
  const [plain] = analytics.topMerchants([purchase(), purchase({ id: 'p3' })], '2026-07', 5, live, new Set());
  assert.equal(plain.logoScope, 'search');
  const projection = load(path.join(root, 'src/lib/merchant-spending.ts'), {
    '@/lib/ledger': require('../build/ledger.js'), '@/lib/ledger-money': require('../build/ledger-money.js'),
    '@/lib/period': require('../build/period.js'),
  });
  const period = { mode: 'month', key: '2026-07' };
  assert.equal(projection.projectMerchantSpending([purchase(), external], 'Zorvilo Kitchen', period, live, new Set()).logoScope, 'on-device');
  assert.equal(projection.projectMerchantSpending([purchase()], 'Zorvilo Kitchen', period, live, new Set()).logoScope, 'search');
  assert.equal(projection.projectMerchantSpending([], 'Zorvilo Kitchen', period, live, new Set()).logoScope, 'on-device');
  // Money received from the merchant (a refund) does not decide; a transfer of any direction does.
  const refund = purchase({ id: 'r1', type: 'income', category: 'other' });
  assert.equal(projection.projectMerchantSpending([purchase(), refund], 'Zorvilo Kitchen', period, live, new Set()).logoScope, 'search');
  assert.equal(projection.projectMerchantSpending([refund], 'Zorvilo Kitchen', period, live, new Set()).logoScope, 'on-device');
  const incoming = purchase({ id: 'r2', type: 'income', category: 'other', isTransfer: true, transferDecision: decided('external') });
  assert.equal(projection.projectMerchantSpending([purchase(), incoming], 'Zorvilo Kitchen', period, live, new Set()).logoScope, 'on-device');
});

test('every merchant logo on screen either asks the catalogue only or passes a scope from the one rule', () => {
  const files = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.tsx$/.test(entry.name) && !full.endsWith('merchant-avatar.tsx')) files.push(full);
    }
  };
  walk(path.join(root, 'src'));
  const allowed = /^(?:merchantLogoScope\(.+\)|(?:bill|subscription)LogoScope\(\w+\)|[\w.]+\.logoScope|'on-device')$/;
  let avatars = 0;
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    // Every use is a self-closing tag this test can read: no element built another way.
    assert.equal(source.match(/<MerchantAvatar\b/g)?.length ?? 0, [...source.matchAll(/<MerchantAvatar\b([^>]*?)\/>/gs)].length,
      `${path.relative(root, file)}: every MerchantAvatar is a self-closing tag with no ">" inside`);
    assert.doesNotMatch(source, /createElement\(\s*MerchantAvatar\b/, `${path.relative(root, file)}: no createElement`);
    for (const match of source.matchAll(/<MerchantAvatar\b([^>]*?)\/>/gs)) {
      avatars++;
      // A spread could carry any lookup past this check.
      assert.doesNotMatch(match[1], /\{\s*\.\.\./, `${path.relative(root, file)}: no {...props} spread onto MerchantAvatar`);
      const lookup = /\blookup=\{((?:[^{}]|\{[^{}]*\})*)\}/s.exec(match[1])?.[1].replace(/\s+/g, ' ').trim();
      if (lookup === undefined) continue;
      const where = `${path.relative(root, file)}: lookup={${lookup}}`;
      assert.doesNotMatch(lookup, /'search'/, `${where} never decides 'search' itself`);
      // A local name must be set from the rule in the same file, or handed down
      // as a prop from an aggregate's own scope ("logoScope={pin.logoScope}").
      const named = /^\w+$/.test(lookup) ? new RegExp(`const ${lookup} = (.+);`).exec(source)?.[1]
        ?? new RegExp(`\\b${lookup}=\\{([\\w.]+\\.logoScope)\\}`).exec(source)?.[1] : null;
      // A choice between two answers ("internal === true ? 'on-device' : merchantLogoScope(transaction)").
      const parts = (named ?? lookup).split(/ \? | : /).filter(part => !/^\w+ === true$|^item\.kind === 'merchant'$/.test(part));
      for (const part of parts) assert.match(part, allowed, where);
    }
  }
  assert.ok(avatars >= 20, `found ${avatars} MerchantAvatar call sites`);
  const row = fs.readFileSync(path.join(root, 'src/components/transaction-row.tsx'), 'utf8');
  // One row, one layout (the split row with its own shop link is gone): its one logo passes the rule.
  assert.equal(row.match(/<MerchantAvatar /g)?.length, 1);
  assert.equal(row.match(/<MerchantAvatar [^>]*lookup=\{logoLookup\}/g)?.length, 1, 'the row passes it');
  const sheet = fs.readFileSync(path.join(root, 'src/components/entry-detail-sheet.tsx'), 'utf8');
  assert.match(sheet, /<MerchantAvatar[^>]*\s+lookup=\{merchantLogoScope\(transaction\)\}/, 'the row and its sheet ask the same rule');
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

/** The view around the picture: it uncovers it, the picture itself stays as it is. */
const holder = row => find(row, n => n.type === 'View' && [n.props.children].flat().some(child => child?.type === 'Image'))[0];
const opacity = row => Object.assign({}, ...[holder(row).props.style].flat(Infinity).filter(Boolean)).opacity;
const drawnAt = { source: { width: 128, height: 128 } };

for (const platform of ['ios', 'android']) {
  test(`${platform}: a logo the phone knows is in the row's first frame, and its picture needs no update of the row`, () => {
    const h = harness('merchant', { platform });
    h.setKnown(() => h.identity);
    const first = h.render(); h.flush();
    assert.equal(letters(first).length, 0, 'no letter to swap a moment later');
    assert.deepEqual(remoteSources(first), [h.identity.logoUrl]);
    assert.equal(opacity(first), 1, 'the picture draws itself as soon as it is decoded');
    assert.equal(images(first)[0].props.cachePolicy, 'memory-disk', 'a row that comes back finds the decoded picture');
    images(first)[0].props.onLoad(drawnAt);
    h.render(); h.letterDue();
    assert.equal(h.waiting, 0, 'a picture that is there leaves nothing to wait for');
    assert.equal(h.updates, 0, 'a screen of logos used to cost two updates of the list per row');
    assert.equal(h.calls + h.idle.scheduled, 0, 'nothing is asked for a logo the phone knows');
  });
}

test('a known logo whose picture takes longer shows the letter until it is drawn', () => {
  const h = harness('merchant');
  h.setKnown(() => h.identity);
  h.render(); h.flush();
  h.late();
  const waiting = h.render(); h.flush();
  assert.equal(letters(waiting).length, 1);
  assert.equal(opacity(waiting), 0, 'never a logo over a letter');
  images(waiting)[0].props.onLoad(drawnAt);
  const drawn = h.render();
  assert.equal(letters(drawn).length, 0);
  assert.equal(opacity(drawn), 1);
});

test('the picture itself never changes while its letter comes and goes', () => {
  // On iPhone the image view starts its download over at any change to it: a first
  // logo that took longer than a moment was asked for twice.
  const h = harness('merchant');
  h.setKnown(() => h.identity);
  const first = h.render(); h.flush();
  h.late();
  const waiting = h.render(); h.flush();
  assert.equal(letters(waiting).length, 1);
  images(waiting)[0].props.onLoad(drawnAt);
  const drawn = h.render();
  assert.equal(letters(drawn).length, 0);
  const asSent = row => JSON.stringify([images(row)[0].key, images(row)[0].props]);
  for (const row of [first, waiting, drawn]) {
    assert.equal(asSent(row), asSent(first));
    // Android and iPhone leave out a view that only holds another one. Left out at
    // one opacity and not at the other, it would take the picture off the screen and put it back.
    assert.equal(holder(row).props.collapsable, false);
  }
});

test('a title known to have no logo keeps its letter without asking again', () => {
  const h = harness('merchant');
  h.setKnown(() => null);
  const row = h.render(); h.flush();
  assert.equal(letters(row).length, 1);
  assert.equal(h.calls + h.idle.scheduled, 0);
});

test('a searched logo that arrives replaces the letter only once its picture is drawn', async () => {
  const h = harness('merchant');
  h.render(); h.flush(); await turn();
  const arrived = h.render();
  assert.equal(letters(arrived).length, 1, 'the letter already on screen is not taken away for an empty tile');
  assert.equal(opacity(arrived), 0);
});

test('a site icon is measured before it is first drawn, and is drawn at once when its row comes back', () => {
  const site = 'https://t3.gstatic.com/faviconV2?size=128';
  const h = harness('merchant');
  h.setKnown(() => ({ ...h.identity, logoUrl: site }));
  const first = h.render(); h.flush();
  assert.equal(opacity(first), 0, 'a 16px favicon must not flash blown up');
  assert.equal(letters(first).length, 0);
  images(first)[0].props.onLoad(drawnAt);
  assert.equal(opacity(h.render()), 1);
  h.comeBack();
  const again = h.render(); h.flush();
  assert.equal(opacity(again), 1);
  assert.equal(letters(again).length, 0);
});

test('a logo that only its second address could draw starts there when its row comes back', () => {
  const alternate = 'https://t3.gstatic.com/faviconV2?size=128';
  const h = harness('merchant');
  h.setKnown(() => ({ ...h.identity, fallbackLogoUrl: alternate }));
  images(h.render())[0].props.onError();
  images(h.render())[0].props.onLoad(drawnAt);
  assert.equal(opacity(h.render()), 1);
  h.comeBack();
  assert.deepEqual(remoteSources(h.render()), [alternate], 'the address that failed is not asked again for every row');
  h.comeBack(); h.forget();
  assert.deepEqual(remoteSources(h.render()), [h.identity.logoUrl], 'an erase or local-only mode forgets which pictures were seen');
});

test('a search that finds nothing leaves the row alone', async () => {
  const h = harness('merchant', { platform: 'android' });
  h.setResolve(async () => null);
  h.render(); h.flush(); await turn();
  assert.equal(letters(h.render()).length, 1);
  assert.equal(h.calls, 1);
  assert.equal(h.updates, 0);
});

test('a second address that is slow this time has the letter meanwhile', () => {
  const alternate = 'https://t3.gstatic.com/faviconV2?size=128';
  const h = harness('merchant');
  h.setKnown(() => ({ ...h.identity, fallbackLogoUrl: alternate }));
  images(h.render())[0].props.onError();
  images(h.render())[0].props.onLoad(drawnAt);
  h.comeBack();
  assert.equal(letters(h.render()).length, 0); h.flush();
  h.late();
  assert.equal(letters(h.render()).length, 1);
});

test('a picture that arrives while its letter is being put on screen still replaces it', () => {
  const h = harness('merchant');
  h.setKnown(() => h.identity);
  const row = h.render(); h.flush();
  h.late();
  // The letter is applied, the row is not drawn again yet, and the picture reports to its older self.
  images(row)[0].props.onLoad(drawnAt);
  const drawn = h.render();
  assert.equal(letters(drawn).length, 0);
  assert.equal(opacity(drawn), 1);
});

test('local-only mode forgets a searched logo: the row asks again when lookups return', async () => {
  const h = harness('merchant');
  h.render(); h.flush(); await turn();
  images(h.render())[0].props.onLoad(drawnAt); h.flush();
  assert.equal(images(h.render()).length, 1);
  h.state.privateMode = true;
  h.render(); h.flush();
  h.state.privateMode = false;
  const back = h.render();
  assert.equal(images(back).length, 0);
  assert.equal(letters(back).length, 1);
  h.flush(); await turn();
  assert.equal(h.calls, 2);
  assert.equal(images(h.render()).length, 1);
});

test('a known logo that cannot be drawn leaves the letter, also when it was drawn before', () => {
  const h = harness('merchant');
  h.setKnown(() => h.identity);
  images(h.render())[0].props.onLoad(drawnAt);
  h.comeBack();
  const again = h.render(); h.flush();
  assert.equal(letters(again).length, 0);
  images(again)[0].props.onError();
  assert.equal(letters(h.render()).length, 1);
  assert.equal(images(h.render()).length, 0);
});

test('known logos obey local-only mode at once', () => {
  const h = harness('merchant');
  h.setKnown(() => h.identity);
  assert.equal(images(h.render()).length, 1); h.flush();
  h.state.privateMode = true;
  const row = h.render(); h.flush();
  assert.equal(images(row).length, 0);
  assert.equal(letters(row).length, 1);
});

test('a row that may not be searched does not show what a search found for another row', () => {
  const h = harness('merchant');
  h.setKnown((title, lookup) => (lookup === 'search' ? h.identity : null));
  assert.equal(images(h.render()).length, 0, 'no scope passed: what the lists on the phone say');
  h.props.lookup = 'search';
  assert.equal(images(h.render()).length, 1);
});

test('a picture that appears just as its letter is due keeps its place, without an update', () => {
  const h = harness('merchant');
  h.setKnown(() => h.identity);
  const row = h.render(); h.flush();
  h.letterDue();
  images(row)[0].props.onLoad(drawnAt);
  assert.equal(letters(h.render()).length, 0);
  assert.equal(h.updates, 0);
});

test('a first picture that reports after the second took over changes nothing', () => {
  const alternate = 'https://t3.gstatic.com/faviconV2?size=128';
  for (const report of ['onError', 'onLoad']) {
    const h = harness('merchant');
    h.setKnown(() => ({ ...h.identity, fallbackLogoUrl: alternate }));
    const first = images(h.render())[0]; h.flush();
    h.expire();
    const second = h.render(); h.flush();
    assert.deepEqual(remoteSources(second), [alternate]);
    images(second)[0].props.onLoad(drawnAt); h.render();
    first.props[report](drawnAt);
    h.late();
    const row = h.render();
    assert.deepEqual(remoteSources(row), [alternate], report);
    assert.equal(letters(row).length, 0, `${report}: the second picture is not covered again`);
    assert.equal(opacity(row), 1, report);
  }
});
