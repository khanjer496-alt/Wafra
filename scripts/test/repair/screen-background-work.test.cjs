'use strict';

// Real screen hooks with deterministic focus/effect scheduling. These assertions
// count ledger work; they do not pretend to measure native frames or phone speed.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createHarness, walk } = require('./reference-harness.cjs');
const load = require('./load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');

function screenProbe(file, platform = 'ios', options = {}) {
  const h = createHarness({ ...options, platform });
  let state = h.state;
  let focused = true;
  let cursor = 0;
  const writes = [];
  const slots = [];
  const refs = [];
  const effects = [];
  const timers = new Map();
  const interactions = [];
  const frames = new Map();
  let nextId = 0;
  function same(a, b) { return a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i])); }
  function memo(factory, dependencies) {
    const i = cursor++;
    if (!slots[i] || !same(slots[i].dependencies, dependencies)) slots[i] = { value: factory(), dependencies };
    return slots[i].value;
  }
  function effect(work, dependencies) {
    const i = cursor++;
    if (slots[i] && same(slots[i].dependencies, dependencies)) return;
    const previous = slots[i];
    const slot = slots[i] = { dependencies };
    effects.push(() => { previous?.cleanup?.(); slot.cleanup = work(); });
  }
  Object.assign(h.deps.react, {
    useMemo: memo, useCallback: (fn, dependencies) => memo(() => fn, dependencies),
    useRef: initial => memo(() => { const ref = { current: initial }; refs.push(ref); return ref; }, []),
    useState: initial => {
      const cell = memo(() => ({ value: typeof initial === 'function' ? initial() : initial }), []);
      return [cell.value, next => {
        cell.value = typeof next === 'function' ? next(cell.value) : next;
        writes.push(cell.value);
      }];
    },
    useEffect: effect, startTransition: work => work(),
  });
  h.deps['@react-navigation/native'] = {
    useIsFocused: () => focused,
    useNavigation: () => ({ isFocused: () => focused }),
    useFocusEffect: callback => effect(() => focused ? callback() : undefined, [focused, callback]),
  };
  h.deps['react-native'].InteractionManager = { runAfterInteractions: work => {
    const entry = { work, cancelled: false };
    interactions.push(entry);
    return { cancel() { entry.cancelled = true; } };
  } };
  const store = h.deps['@/lib/store'].useStore();
  h.deps['@/lib/store'] = { useStore: () => ({ ...store, state, getStateSnapshot: () => state }) };
  const jsx = (type, props, key) => ({ type, props, key });
  h.deps['react/jsx-runtime'] = { jsx, jsxs: jsx, Fragment: 'Fragment' };
  const globals = {
    setTimeout(work, delay) { const id = ++nextId; timers.set(id, { work, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame(work) { const id = ++nextId; frames.set(id, work); return id; },
    cancelAnimationFrame(id) { frames.delete(id); },
  };
  let Component;
  return {
    deps: h.deps,
    get stateWrites() { return writes.length; },
    changesSince: index => writes.slice(index),
    get state() { return state; },
    set state(next) { state = next; },
    set focused(next) { focused = next; },
    render() {
      Component ??= load(path.join(root, file), h.deps, globals).default;
      cursor = 0;
      const tree = Component();
      while (effects.length) effects.shift()();
      return tree;
    },
    interactions() { while (interactions.length) { const entry = interactions.shift(); if (!entry.cancelled) entry.work(); } },
    timers(delay) {
      for (const [id, timer] of [...timers]) if (timer.delay === delay) { timers.delete(id); timer.work(); }
    },
    frames() { while (frames.size) { const [id, work] = frames.entries().next().value; frames.delete(id); work(0); } },
    refsRetain(target) {
      const seen = new Set();
      const contains = value => {
        if (value === target) return true;
        if (!value || typeof value !== 'object' || seen.has(value)) return false;
        seen.add(value);
        return Object.values(value).some(contains);
      };
      return refs.some(ref => contains(ref.current));
    },
    dispose() { for (const slot of slots) slot?.cleanup?.(); },
  };
}

// Controlled Promise boundary: record whether the real screen subscribes to
// rejection, without causing an intentionally unhandled process rejection in
// the red version of these regressions. Success/error callbacks run unchanged.
function controlledProjection(jobs) {
  return (...args) => {
    const job = { args, resolve: null, failure: null,
      reject() { if (!this.failure) return false; this.failure(new Error('synthetic projection failure')); return true; } };
    jobs.push(job);
    const chain = { catch(handler) { job.failure = handler; return chain; } };
    return { then(success, failure) { job.resolve = success; job.failure = failure; return chain; } };
  };
}

for (const platform of ['ios', 'android']) {
  test(`${platform} Bills never scans an empty ledger or treats a first import as a confirmed zero`, () => {
    const p = screenProbe('src/app/(tabs)/bills.tsx', platform, { empty: true });
    const jobs = [];
    const subscriptions = p.deps['@/lib/subscriptions'];
    subscriptions.peekSubscriptionDetection = txs => txs.length ? null : [];
    subscriptions.detectSubscriptionsCooperatively = controlledProjection(jobs);
    const render = () => {
      const nodes = walk(p.render()).flatMap(node => node.props?.bandContent ? walk(node.props.bandContent) : []);
      p.interactions(); p.frames();
      return nodes.map(node => node.props?.testID);
    };
    p.state = { ...p.state, hydrated: false };
    assert.ok(!render().includes('bills-summary'));
    p.state = { ...p.state, hydrated: true, historyImport: { status: 'running' } };
    assert.ok(!render().includes('bills-summary'));
    p.state = { ...p.state, historyImport: { status: 'paused' } };
    assert.ok(render().includes('bills-summary'));
    assert.equal(jobs.length, 0);
    p.state = { ...p.state, transactions: [{ id: 'first', date: '2026-09-15', amountFils: 500, type: 'expense', category: 'dining' }] };
    assert.ok(!render().includes('bills-summary'));
    assert.equal(jobs.length, 1);
    p.dispose();
  });

  test(`${platform} Bills handles a failed first analysis without inventing a complete empty answer`, () => {
    const p = screenProbe('src/app/(tabs)/bills.tsx', platform);
    const jobs = [];
    p.deps['@/lib/subscriptions'].detectSubscriptionsCooperatively = controlledProjection(jobs);
    p.render(); p.interactions(); p.frames();
    assert.equal(jobs.length, 1);
    const writes = p.stateWrites;
    assert.equal(jobs[0].reject(), true, 'the query rejection must be consumed by the screen');
    assert.deepEqual(p.changesSince(writes), [true], 'only mark failure without publishing fabricated recurrence data');
    const nodes = walk(p.render()).flatMap(node => [node, ...(node.props?.bandContent ? walk(node.props.bandContent) : [])]);
    assert.equal(nodes.some(node => node.props?.testID === 'bills-summary-pending'), false);
    assert.equal(nodes.some(node => node.props?.testID === 'bills-list-pending'), false);
    assert.equal(nodes.some(node => node.props?.testID === 'bills-summary'), false);
    nodes.find(node => node.props?.testID === 'bills-retry').props.onPress();
    p.render(); p.interactions(); p.frames();
    assert.equal(jobs.length, 2, 'the same screen can retry a failed check');
    assert.equal(jobs[1].reject(), true);
    p.focused = false; p.render(); p.focused = true; p.render(); p.interactions(); p.frames();
    assert.equal(jobs.length, 3, 'a later focus can retry the failed projection');
    p.dispose();
    const afterUnmount = p.stateWrites;
    assert.equal(jobs[2].reject(), true);
    jobs[2].resolve([]);
    assert.equal(p.stateWrites, afterUnmount, 'late completion or failure cannot update an unmounted screen');
  });

  test(`${platform} Bills retains a valid previous answer when refresh fails`, () => {
    const p = screenProbe('src/app/(tabs)/bills.tsx', platform);
    const s = p.deps['@/lib/subscriptions'];
    const expected = s.detectSubscriptions(), original = p.state.transactions;
    s.peekSubscriptionDetection = input => input === original ? expected : null;
    const jobs = [];
    s.detectSubscriptionsCooperatively = controlledProjection(jobs);
    let visible;
    s.trueSubscriptions = value => { visible = value; return value; };
    p.render(); p.render();
    p.state = { ...p.state, transactions: [...p.state.transactions] };
    p.render(); p.interactions(); p.frames();
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].reject(), true);
    const nodes = walk(p.render()).flatMap(node => [node, ...(node.props?.bandContent ? walk(node.props.bandContent) : [])]);
    assert.ok(nodes.some(node => node.props?.testID === 'bills-summary'));
    assert.ok(nodes.some(node => node.props?.testID === 'bills-retry'));
    assert.equal(nodes.some(node => node.props?.testID === 'bills-refreshing'), false);
    assert.equal(visible, expected);
    p.dispose();
  });
}

test('iOS hidden Bills prewarm consumes rejection and remains unanalysed', () => {
  const p = screenProbe('src/app/(tabs)/bills.tsx', 'ios');
  const jobs = [];
  p.deps['@/lib/subscriptions'].detectSubscriptionsCooperatively = controlledProjection(jobs);
  p.focused = false;
  p.render(); p.timers(1_500); p.interactions(); p.frames();
  assert.equal(jobs.length, 1);
  const writes = p.stateWrites;
  assert.equal(jobs[0].reject(), true);
  assert.equal(p.stateWrites, writes);
  p.dispose();
});

test('Home consumes projection failure, retries on refocus, and ignores late completion after unmount', () => {
  const p = screenProbe('src/screens/journal-home-screen.tsx');
  p.state = { ...p.state, privateMode: false };
  const jobs = [];
  const s = p.deps['@/lib/subscriptions'];
  s.peekSubscriptionDetection = () => null;
  s.detectSubscriptionsCooperatively = controlledProjection(jobs);
  p.render(); p.interactions();
  assert.equal(jobs.length, 1);
  const writes = p.stateWrites;
  assert.equal(jobs[0].reject(), true);
  assert.deepEqual(p.changesSince(writes), [true],
    'failure only marks renewals unavailable and never replaces unknown recurrence with []');
  p.focused = false; p.render(); p.focused = true; p.render(); p.interactions();
  assert.equal(jobs.length, 2);
  p.dispose();
  const afterUnmount = p.stateWrites;
  assert.equal(jobs[1].reject(), true);
  jobs[1].resolve(s.detectSubscriptions());
  assert.equal(p.stateWrites, afterUnmount);
});

for (const platform of ['ios', 'android']) {
  test(`${platform} Bills paints before recurrence analysis and publishes cooperative results`, async () => {
    const p = screenProbe('src/app/(tabs)/bills.tsx', platform);
    const subscriptions = p.deps['@/lib/subscriptions'];
    const expected = subscriptions.detectSubscriptions();
    let synchronous = 0;
    let cooperative = 0;
    subscriptions.detectSubscriptions = () => { synchronous += 1; return expected; };
    subscriptions.detectSubscriptionsCooperatively = async () => { cooperative += 1; return expected; };
    let visible;
    subscriptions.trueSubscriptions = rows => { visible = rows; return rows; };
    p.render();
    assert.equal(synchronous, 0, 'first paint must not synchronously walk recurrence history');
    assert.equal(cooperative, 0, 'first paint must precede optional historical analysis');
    p.interactions(); p.frames();
    await Promise.resolve();
    assert.equal(cooperative, 1, 'start as soon as the post-paint scheduler yields, without an extra timer');
    p.render();
    assert.equal(visible, expected, 'finished analysis must become the visible recurrence source');
    assert.equal(synchronous, 0);
    p.dispose();
  });

  test(`${platform} Bills joins ongoing work and picks up results completed while away`, () => {
    const p = screenProbe('src/app/(tabs)/bills.tsx', platform);
    const subscriptions = p.deps['@/lib/subscriptions'];
    const expected = subscriptions.detectSubscriptions();
    const jobs = [];
    let cached = null;
    let visible;
    subscriptions.peekSubscriptionDetection = () => cached;
    subscriptions.subscriptionDetectionRunning = () => cached === null;
    subscriptions.detectSubscriptionsCooperatively = controlledProjection(jobs);
    subscriptions.trueSubscriptions = rows => { visible = rows; return rows; };

    p.render();
    assert.equal(jobs.length, 1, 'joining a running scan should not wait for a new navigation lease');
    p.focused = false; p.render();
    cached = expected;
    jobs[0].resolve(expected);
    p.render();
    assert.equal(visible.length, 0, 'a blurred tab should not publish the completed scan');

    p.focused = true; p.render(); p.render();
    assert.equal(visible, expected, 'refocus should pick up a shared result before the next idle window');
    p.interactions(); p.frames();
    assert.equal(jobs.length, 1, 'returning to a completed scan must not schedule another one');
    p.dispose();
  });

  test(`${platform} Bills cancels recurrence publication on blur and resumes on refocus`, async () => {
    const p = screenProbe('src/app/(tabs)/bills.tsx', platform);
    const subscriptions = p.deps['@/lib/subscriptions'];
    const expected = subscriptions.detectSubscriptions();
    const jobs = [];
    subscriptions.detectSubscriptionsCooperatively = (...args) => new Promise(resolve => jobs.push({ resolve, cancelled: args[5] }));
    let visible;
    subscriptions.trueSubscriptions = rows => { visible = rows; return rows; };
    p.render(); p.interactions(); p.frames();
    assert.equal(jobs.length, 1);
    p.focused = false; p.render();
    assert.equal(jobs[0].cancelled(), true, 'blur must reach the cooperative detector cancellation callback');
    jobs[0].resolve(expected); await Promise.resolve(); p.render();
    assert.equal(visible.length, 0, 'a completed cancelled job must not publish after blur');
    p.focused = true; p.render(); p.interactions(); p.frames();
    assert.equal(jobs.length, 2, 'refocus must restart unfinished analysis');
    jobs[1].resolve(expected); await Promise.resolve(); p.render();
    assert.equal(visible, expected);
    p.dispose();
  });
}

test('iOS Bills reuses cached results and keeps existing rows while a changed ledger refreshes', async () => {
  const p = screenProbe('src/app/(tabs)/bills.tsx');
  const subscriptions = p.deps['@/lib/subscriptions'];
  const expected = subscriptions.detectSubscriptions();
  const originalRows = p.state.transactions;
  subscriptions.detectSubscriptions = () => { throw new Error('native render called synchronous recurrence'); };
  subscriptions.peekSubscriptionDetection = rows => rows === originalRows ? expected : null;
  const jobs = [];
  subscriptions.detectSubscriptionsCooperatively = (...args) => new Promise(resolve => jobs.push({ resolve, cancelled: args[5] }));
  let visible;
  subscriptions.trueSubscriptions = rows => { visible = rows; return rows; };
  p.render(); p.render(); p.interactions(); p.frames();
  assert.equal(visible, expected, 'shared cache must appear on the first frame');
  assert.equal(jobs.length, 0, 'a shared cache hit must not repeat historical analysis');
  p.state = { ...p.state, transactions: [...p.state.transactions] };
  p.render(); p.interactions(); p.frames();
  assert.equal(visible, expected, 'refresh keeps the previous answer visible');
  assert.equal(jobs.length, 1, 'a changed ledger with existing results starts without the initial grace delay');
  p.state = { ...p.state, notSubscriptions: [expected[0].title] };
  p.render(); p.interactions(); p.frames();
  assert.equal(visible.some(row => row.title === expected[0].title), false, 'dismissed merchants disappear before refresh completes');
  assert.equal(jobs[0].cancelled(), true, 'changed analysis inputs cancel the older snapshot');
  jobs[0].resolve(expected); await Promise.resolve(); p.render();
  assert.equal(visible.some(row => row.title === expected[0].title), false, 'late old results cannot restore a dismissed merchant');
  assert.equal(jobs.length, 2);
  const updated = expected.slice(1);
  jobs[1].resolve(updated); await Promise.resolve(); p.render();
  assert.equal(visible, updated);
  p.dispose();
});

for (const platform of ['ios', 'android']) for (const empty of [false, true]) {
  test(`${platform} Bills marks pending recurrence honestly with ${empty ? 'no' : 'known'} obligations`, async () => {
    // The fixture's card and reminder offsets are relative to September 6.
    const p = screenProbe('src/app/(tabs)/bills.tsx', platform, {
      now: new Date('2026-09-06T12:00:00Z'), state: empty ? { cardDues: [], bills: [] } : {},
    });
    let finish;
    p.deps['@/lib/subscriptions'].detectSubscriptionsCooperatively = () => new Promise(resolve => { finish = resolve; });
    const nodes = tree => walk(tree).flatMap(node => [node, ...(node.props?.bandContent ? walk(node.props.bandContent) : [])]);
    const initial = nodes(p.render());
    assert.ok(initial.some(node => node.props?.testID === 'bills-summary-pending'), 'pending analysis must have a visible status');
    assert.equal(initial.some(node => node.props?.testID === 'bills-summary'), false, 'incomplete recurrence must not present a complete total');
    const known = initial.find(node => node.props?.testID === 'bills-known-summary');
    assert.equal(!!known, !empty, 'display a subtotal only when known payments are due');
    if (known) {
      assert.match(known.props.label, /Cards & reminders/);
      assert.equal(known.props.fils, 332000);
    }
    const agendas = initial.filter(node => node.props?.onOpen && Array.isArray(node.props?.items));
    assert.equal(agendas.some(node => node.props.items.length === 0), false, 'pending must not render an empty agenda verdict');
    assert.equal(agendas.some(node => node.props.items.some(item => item.kind === 'bill')), !empty, 'known bills stay available during analysis');
    assert.equal(agendas.some(node => node.props.items.some(item => item.kind === 'card')), !empty, 'known statements stay available during analysis');
    p.interactions(); p.frames();
    assert.equal(typeof finish, 'function', 'analysis starts after paint on both platforms');
    finish(p.deps['@/lib/subscriptions'].detectSubscriptions()); await Promise.resolve();
    const completed = nodes(p.render());
    assert.equal(completed.some(node => node.props?.testID === 'bills-summary-pending'), false);
    assert.equal(completed.some(node => node.props?.testID === 'bills-known-summary'), false);
    const full = completed.find(node => node.props?.testID === 'bills-summary');
    assert.equal(full.props.fils, (empty ? 0 : 332000) + 6200, 'only the completed agenda includes recurring charges');
    p.dispose();
  });
}

test('Home cancels queued insight work on blur and defers changed ledgers until refocus', () => {
  const p = screenProbe('src/screens/journal-home-screen.tsx');
  const analysed = [];
  p.deps['@/lib/dashboard-projection'].projectDashboardInsight = state => { analysed.push(state.transactions); return null; };
  p.render(); p.interactions(); p.timers(1_800); p.render();
  // Insight is now ready and queued, but the user switches tabs before it runs.
  p.focused = false; p.render(); p.interactions();
  assert.equal(analysed.length, 0, 'blur must cancel an already queued historical insight');
  p.state = { ...p.state, transactions: [...p.state.transactions] };
  p.render(); p.interactions();
  assert.equal(analysed.length, 0, 'new ledger snapshots must not schedule hidden Home analysis');
  p.focused = true; p.render(); p.interactions();
  assert.equal(analysed.length, 1, 'returning to Home must analyse the latest snapshot');
  assert.equal(analysed[0], p.state.transactions);
  p.focused = false; p.render(); p.focused = true; p.render(); p.interactions();
  assert.equal(analysed.length, 1, 'unchanged tab switching must reuse the completed insight');
  const completedLedger = p.state.transactions;
  assert.equal(p.refsRetain(completedLedger), true, 'the probe must observe the completed snapshot before invalidation');
  p.focused = false; p.render();
  p.state = { ...p.state, transactions: [...p.state.transactions] };
  p.render(); p.interactions();
  assert.equal(p.refsRetain(completedLedger), false, 'hidden Home must release obsolete completed ledger references');
  assert.equal(analysed.length, 1, 'releasing an obsolete cache must not schedule hidden analysis');
  p.focused = true; p.render(); p.interactions();
  assert.equal(analysed.length, 2);
  assert.equal(analysed[1], p.state.transactions);
  p.dispose();
});


test('Home paints a finished recurrence answer at once and starts the shared scan after its first frames', () => {
  // A cached answer: read during the focus effect itself, before any frame or timer.
  // The harness ledger is local-only (privateMode), where Home shows no recurrence; this ledger is not.
  const warm = screenProbe('src/screens/journal-home-screen.tsx');
  warm.state = { ...warm.state, privateMode: false };
  const subs = warm.deps['@/lib/subscriptions'];
  const expected = subs.detectSubscriptions();
  let peeks = 0;
  subs.peekSubscriptionDetection = () => { peeks += 1; return expected; };
  subs.detectSubscriptionsCooperatively = () => { throw new Error('Home must not start or join a scan for a cached answer'); };
  warm.render();
  assert.ok(peeks >= 1, 'the cache is consulted with the first commit, not after the entrance');
  warm.dispose();

  // No answer yet: Home starts (or joins) the one shared cooperative scan after its first frames.
  const cold = screenProbe('src/screens/journal-home-screen.tsx');
  cold.state = { ...cold.state, privateMode: false };
  const coldSubs = cold.deps['@/lib/subscriptions'];
  const jobs = [];
  coldSubs.peekSubscriptionDetection = () => null;
  coldSubs.detectSubscriptionsCooperatively = (...args) => new Promise(resolve => jobs.push({ resolve, args }));
  cold.render();
  assert.equal(jobs.length, 0, 'nothing runs in the commit that shows Home');
  cold.interactions();
  assert.equal(jobs.length, 1, 'after the first frames, with no fixed wait after the entrance');
  assert.equal(jobs[0].args[0], cold.state.transactions);
  assert.equal(jobs[0].args[5](), false, 'Home wants the answer while it is shown');
  cold.focused = false; cold.render();
  assert.equal(jobs[0].args[5](), true, 'leaving Home lets the shared scan stop if no one else wants it');
  cold.dispose();

  const source = require('node:fs').readFileSync(path.join(root, 'src/screens/journal-home-screen.tsx'), 'utf8');
  assert.match(source, /if \(cached\) \{ accept\(cached\); return/, 'a cached answer is read synchronously');
  assert.match(source, /\.then\(accept, [\s\S]*?\n    \}, \{ idle: false, delayMs: 0 \}\);/, 'the scan starts after the first frames; its own slices wait out the lease');
  const subscriptions = require('node:fs').readFileSync(path.join(root, 'src/lib/subscriptions.ts'), 'utf8');
  assert.match(subscriptions, /void waitForForegroundHistoryIdle\(SUBSCRIPTION_DETECTION_YIELD_MS\)\.then\(runSlice, fail\)/,
    'every later slice of the scan yields to the entrance lease');
});

test('Home recomputes completed insights when the custom category catalog changes', () => {
  const p = screenProbe('src/screens/journal-home-screen.tsx');
  const analysed = [];
  p.deps['@/lib/dashboard-projection'].projectDashboardInsight = state => { analysed.push(state.customCategories); return null; };
  p.render(); p.interactions(); p.timers(1_800); p.render(); p.interactions();
  assert.equal(analysed.length, 1);
  const updated = [{ id: 'custom:work', name: 'Work meals', type: 'expense', icon: 'briefcase' }];
  p.state = { ...p.state, customCategories: updated };
  p.render(); p.interactions();
  assert.equal(analysed.length, 2, 'catalog edits must invalidate completed insight labels');
  assert.equal(analysed[1], updated);
  p.focused = false; p.render(); p.focused = true; p.render(); p.interactions();
  assert.equal(analysed.length, 2, 'unchanged catalog still reuses completed work');
  p.dispose();
});

// iOS native tabs mount all four tabs at launch. A hidden Bills prepares its
// recurring answer, so the first switch shows the agenda instead of the
// pending line and then a second, different screen a moment later.
test('iOS hidden Bills prewarms recurrence after an idle delay so a switch never shows pending', async () => {
  const p = screenProbe('src/app/(tabs)/bills.tsx', 'ios');
  const subscriptions = p.deps['@/lib/subscriptions'];
  const expected = subscriptions.detectSubscriptions();
  const jobs = [];
  subscriptions.detectSubscriptionsCooperatively = (...args) => new Promise(resolve => jobs.push({ resolve, cancelled: args[5] }));
  const nodes = tree => walk(tree).flatMap(node => [node, ...(node.props?.bandContent ? walk(node.props.bandContent) : [])]);
  p.focused = false;
  p.render(); p.interactions(); p.frames();
  assert.equal(jobs.length, 0, 'launch keeps the JS thread: nothing starts before the prewarm delay');
  p.timers(1_500);
  assert.equal(jobs.length, 0, 'prewarm still waits for running interactions');
  p.interactions();
  assert.equal(jobs.length, 1, 'hidden iOS Bills starts the cooperative detector');
  jobs[0].resolve(expected); await Promise.resolve();
  p.focused = true;
  const shown = nodes(p.render());
  p.interactions(); p.frames();
  assert.equal(shown.some(node => node.props?.testID === 'bills-summary-pending'), false, 'switching to Bills shows the prepared answer');
  assert.ok(shown.some(node => node.props?.testID === 'bills-summary'));
  assert.equal(jobs.length, 1, 'a prepared answer is not analysed again on focus');
  p.dispose();
});

// Tabs mount under onboarding: an answer from the empty ledger would stand as
// the first result and a later first visit would show totals without renewals.
test('iOS hidden Bills never prewarms an empty ledger', async () => {
  const p = screenProbe('src/app/(tabs)/bills.tsx', 'ios');
  const subscriptions = p.deps['@/lib/subscriptions'];
  const jobs = [];
  subscriptions.detectSubscriptionsCooperatively = (...args) => new Promise(resolve => jobs.push({ resolve, cancelled: args[5] }));
  p.state = { ...p.state, transactions: [] };
  p.focused = false;
  p.render(); p.interactions(); p.frames(); p.timers(1_500); p.interactions();
  assert.equal(jobs.length, 0, 'no hidden prewarm before the first transaction');
  p.dispose();
});

test('iOS Bills prewarm defers to the focused job and Android never prewarms', async () => {
  const ios = screenProbe('src/app/(tabs)/bills.tsx', 'ios');
  let iosJobs = 0;
  ios.deps['@/lib/subscriptions'].detectSubscriptionsCooperatively = () => { iosJobs += 1; return new Promise(() => {}); };
  ios.render(); ios.timers(1_500); ios.interactions(); ios.frames();
  assert.equal(iosJobs, 1, 'a focused tab runs one job, not focus plus prewarm');
  ios.dispose();

  const android = screenProbe('src/app/(tabs)/bills.tsx', 'android');
  let androidJobs = 0;
  android.deps['@/lib/subscriptions'].detectSubscriptionsCooperatively = () => { androidJobs += 1; return new Promise(() => {}); };
  android.focused = false;
  android.render(); android.timers(1_500); android.interactions(); android.frames();
  assert.equal(androidJobs, 0, 'Android hidden tabs are frozen and keep the focused path');
  android.dispose();
});

test('Home and Bills do not subscribe to focus just to start or cancel work', () => {
  const fs = require('node:fs');
  for (const file of ['src/screens/journal-home-screen.tsx', 'src/app/(tabs)/bills.tsx']) {
    const source = fs.readFileSync(path.join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    // useIsFocused re-renders the whole screen on every switch to and from it.
    assert.doesNotMatch(source, /useIsFocused/, `${file} must use useFocusEffect for focus-driven work`);
  }
});

test('iOS hidden Bills prewarms only the first answer and never during a history import', async () => {
  const p = screenProbe('src/app/(tabs)/bills.tsx', 'ios');
  const subscriptions = p.deps['@/lib/subscriptions'];
  const expected = subscriptions.detectSubscriptions();
  const jobs = [];
  subscriptions.detectSubscriptionsCooperatively = (...args) => new Promise(resolve => jobs.push({ resolve, cancelled: args[5] }));
  p.focused = false;
  p.render(); p.timers(1_500); p.interactions();
  assert.equal(jobs.length, 1);
  jobs[0].resolve(expected); await Promise.resolve(); p.render();
  // A capture changes the ledger while Bills stays hidden.
  p.state = { ...p.state, transactions: [...p.state.transactions] };
  p.render(); p.timers(1_500); p.interactions(); p.frames();
  assert.equal(jobs.length, 1, 'a hidden tab with an answer does not re-scan after each capture');
  p.dispose();

  const importing = screenProbe('src/app/(tabs)/bills.tsx', 'ios');
  let started = 0;
  importing.deps['@/lib/subscriptions'].detectSubscriptionsCooperatively = () => { started += 1; return new Promise(() => {}); };
  importing.state = { ...importing.state, historyImport: { status: 'running' } };
  importing.focused = false;
  importing.render(); importing.timers(1_500); importing.interactions(); importing.frames();
  assert.equal(started, 0, 'an unfinished history import keeps the JS thread');
  importing.dispose();
});
