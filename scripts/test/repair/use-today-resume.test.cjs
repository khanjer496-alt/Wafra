'use strict';
// useToday must keep ONE Date object while the local day is unchanged, so
// Wallet/Bills/Cards ledger memos keyed on it do not recompute on every app
// switch; useResumeClock keeps the minute-level refresh for "ago" text.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function loadHook() {
  const file = path.resolve(__dirname, '../../../src/hooks/use-today.ts');
  const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const listeners = [];
  const cell = { value: undefined };
  const timers = new Map();
  let cleanup;
  const react = {
    useState(initial) {
      if (cell.value === undefined) cell.value = typeof initial === 'function' ? initial() : initial;
      return [cell.value, (next) => { cell.value = typeof next === 'function' ? next(cell.value) : next; }];
    },
    useEffect(effect) { cleanup = effect(); },
    useRef: (current) => ({ current }),
  };
  const rn = { AppState: { addEventListener: (_name, fn) => { listeners.push(fn); return { remove() {} }; } } };
  const module = { exports: {} };
  Function('require', 'module', 'exports', 'setTimeout', 'clearTimeout', output)(
    (id) => (id === 'react' ? react : id === 'react-native' ? rn : assert.fail(id)), module, module.exports,
    (callback, delay) => { const id = Symbol(); timers.set(id, { callback, delay }); return id; },
    id => timers.delete(id));
  return { hooks: module.exports, listeners, cell, timers, dispose: () => cleanup() };
}

function withClock(start, run) {
  const RealDate = Date;
  let now = start.getTime();
  global.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  };
  try { return run((ms) => { now = ms; }); } finally { global.Date = RealDate; }
}

test('reporting clock refreshes at local midnight, sleeps in background and reschedules on resume', () => {
  withClock(new Date(2026, 11, 31, 23, 59, 58), set => {
    const { hooks, listeners, cell, timers, dispose } = loadHook();
    hooks.useReportingClock();
    const [[id, timer]] = timers;
    assert.equal(timer.delay, 2000);
    set(new Date(2027, 0, 1).getTime());
    timers.delete(id);
    timer.callback();
    assert.equal(cell.value.getFullYear(), 2027);
    assert.equal(timers.size, 1);
    listeners[0]('background');
    assert.equal(timers.size, 0);
    set(new Date(2027, 0, 3, 22).getTime());
    listeners[0]('active');
    assert.equal(cell.value.getDate(), 3);
    assert.equal([...timers.values()][0].delay, 2 * 60 * 60 * 1000);
    dispose();
    assert.equal(timers.size, 0);
  });
});

test('useToday returns the same object across same-day resumes and a new one after midnight', () => {
  withClock(new Date(2026, 8, 24, 9, 0), (set) => {
    const { hooks, listeners, cell } = loadHook();
    const first = hooks.useToday();
    set(new Date(2026, 8, 24, 23, 59).getTime());
    listeners.forEach((fn) => fn('active'));
    assert.equal(cell.value, first, 'same local day keeps identity');
    listeners.forEach((fn) => fn('background'));
    set(new Date(2026, 8, 25, 0, 1).getTime());
    listeners.forEach((fn) => fn('active'));
    assert.notEqual(cell.value, first);
    assert.equal(cell.value.getDate(), 25);
  });
});

test('useResumeClock still refreshes on every resume', () => {
  withClock(new Date(2026, 8, 24, 9, 0), (set) => {
    const { hooks, listeners, cell } = loadHook();
    const first = hooks.useResumeClock();
    set(new Date(2026, 8, 24, 9, 5).getTime());
    listeners.forEach((fn) => fn('active'));
    assert.notEqual(cell.value, first);
    assert.equal(cell.value.getMinutes(), 5);
  });
});

test('useReturnOnAnotherDay tells of the day the app was left on, and only when it was another', () => {
  withClock(new Date(2026, 11, 29, 22, 0), (set) => {
    const { hooks, listeners } = loadHook();
    const returns = [];
    hooks.useReturnOnAnotherDay((left, now) => returns.push([left.getDate(), now.getDate()]));
    const at = (state, ...time) => { set(new Date(...time).getTime()); listeners.forEach((fn) => fn(state)); };
    at('background', 2026, 11, 29, 22, 30);
    at('active', 2026, 11, 29, 23, 0);
    assert.deepEqual(returns, [], 'the same evening');
    at('inactive', 2026, 11, 29, 23, 50);
    at('background', 2026, 11, 30, 0, 1);
    at('active', 2027, 0, 1, 13, 4);
    assert.deepEqual(returns, [[29, 1]], 'from the moment it was left, not from the last change');
    at('active', 2027, 0, 2, 9, 0);
    assert.deepEqual(returns.length, 1, 'it was not left in between');
  });
});
