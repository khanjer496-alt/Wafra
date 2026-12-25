'use strict';
// The hook behind Home's "No payments have arrived yet": what it remembers, when it starts and which automation it names.
// The rule and the storage have their own checks in capture-pause.test.cjs; they run here as shipped.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');

const root = path.resolve(__dirname, '../../..');
const DAY = 86_400_000;

/** Runs one hook the way React does: state between renders, effects when what they watch changes. */
function mount(platform, kept, route) {
  const cells = [], effects = [];
  let at = 0;
  const react = {
    useState(first) {
      const i = at++;
      if (!(i in cells)) cells[i] = first;
      return [cells[i], (next) => { cells[i] = typeof next === 'function' ? next(cells[i]) : next; }];
    },
    useCallback: (fn) => fn,
    useEffect(run, watched) {
      const i = at++;
      if (cells[i] && watched.every((value, k) => Object.is(value, cells[i].watched[k]))) return;
      effects.push(() => { cells[i]?.stop?.(); cells[i] = { watched, stop: run() }; });
    },
  };
  const pause = load(path.join(root, 'src/lib/capture-pause.ts'));
  const state = load(path.join(root, 'src/lib/capture-pause-state.ts'), {
    '@react-native-async-storage/async-storage': {
      getItem: async (key) => kept.get(key) ?? null, setItem: async (key, value) => { kept.set(key, value); }, removeItem: async (key) => { kept.delete(key); },
    }, '@/lib/capture-pause': pause,
  });
  let asked = 0;
  const { useCaptureNeverStarted: neverStarted } = load(path.join(root, 'src/hooks/use-capture-never-started.ts'), {
    react, 'react-native': { Platform: { OS: platform } }, '@/lib/capture-pause': pause, '@/lib/capture-pause-state': state,
    '@/lib/ios-message-onboarding': { loadIosMessageSetupProgress: async () => { asked += 1; return route ? { futureCaptureSource: route } : null; } },
  });
  const settle = async () => { for (let i = 0; i < 4; i += 1) await new Promise((resolve) => setImmediate(resolve)); };
  return {
    routeReads: () => asked,
    async render(input) {
      let result;
      for (let i = 0; i < 3; i += 1) { at = 0; result = neverStarted(input); for (const run of effects.splice(0)) run(); await settle(); }
      return result;
    },
  };
}

const since = (days) => new Map([['wafra/ui/capture-ready-since/v1', String(Date.now() - days * DAY)]]);
const waiting = { ready: true, status: 'waiting-for-alert', hasLiveCapture: false, nowMs: Date.now() };

test('a set-up that never delivered anything is named after three days, never before', async () => {
  assert.equal((await mount('android', new Map()).render(waiting)).shown, false, 'the first day starts the wait');
  assert.equal((await mount('android', since(2)).render(waiting)).shown, false);
  assert.equal((await mount('android', since(4)).render(waiting)).shown, true);
  assert.equal((await mount('android', since(4)).render({ ...waiting, hasLiveCapture: true })).shown, false, 'one payment has come');
  assert.equal((await mount('android', since(4)).render({ ...waiting, status: 'off' })).shown, false);
});

test('before the ledger has loaded nothing is shown and the wait is not started again', async () => {
  const kept = since(4), start = kept.get('wafra/ui/capture-ready-since/v1');
  const home = mount('android', kept);
  assert.equal((await home.render({ ...waiting, ready: false, status: 'paused' })).shown, false);
  assert.equal(kept.get('wafra/ui/capture-ready-since/v1'), start, 'Android reads as paused until the ledger is there');
  assert.equal((await home.render(waiting)).shown, true);
});

test('"I haven’t paid for anything yet" puts it away for three more days, on this phone', async () => {
  const kept = since(9), home = mount('ios', kept, 'apple-pay');
  const shown = await home.render(waiting);
  assert.equal(shown.shown, true);
  assert.equal(shown.route, 'apple-pay', 'the words name the automation the person made');
  shown.notPaidYet();
  assert.equal((await home.render(waiting)).shown, false, 'at once, although Home’s clock is older than the answer');
  assert.ok(Number(kept.get('wafra/ui/capture-not-paid-yet/v1')) > 0);
  assert.equal((await mount('ios', kept, 'apple-pay').render(waiting)).shown, false, 'and after the app is opened again');
});

test('the iPhone’s route is read only when there is something to say, and never on Android', async () => {
  const quiet = mount('ios', since(1), 'message');
  await quiet.render(waiting);
  assert.equal(quiet.routeReads(), 0);
  const android = mount('android', since(4), 'message');
  assert.equal((await android.render(waiting)).route, null);
  assert.equal(android.routeReads(), 0);
});
