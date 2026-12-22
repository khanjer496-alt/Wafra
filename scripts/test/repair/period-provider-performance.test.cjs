'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const React = require('react');
const TestRenderer = require('react-test-renderer');
const format = require('../build/format');
const { currentMonthPeriod } = require('../build/period');
const load = require('./load-typescript.cjs');

const lib = path.resolve(__dirname, '../../../src/lib');
const { createStoreHandle, createSelection } = load(path.join(lib, 'store-selection.ts'));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function mount(t) {
  const previousDay = format.getMonthStartDay();
  format.setMonthStartDay(1);
  let today = new Date(2026, 7, 12, 12);
  let refreshDay;
  const handle = createStoreHandle({ state: { hydrated: false, monthStartDay: 1 } });
  let renders = 0;
  function useStoreSelector(selector, equal) {
    renders++;
    const select = React.useRef(createSelection(equal)).current;
    const snapshot = () => select(handle.get(), selector);
    return React.useSyncExternalStore(handle.subscribe, snapshot, snapshot);
  }
  const { PeriodProvider, usePeriod } = load(path.join(lib, 'period-context.tsx'), {
    react: React, 'react/jsx-runtime': require('react/jsx-runtime'),
    '@/hooks/use-today': { useToday() {
      const [, refresh] = React.useReducer(n => n + 1, 0);
      refreshDay = refresh;
      return today;
    } },
    '@/lib/store': { useStoreSelector, useStore: () => useStoreSelector(store => store) },
    '@/lib/period': { currentMonthPeriod: (day = today) => currentMonthPeriod(day) },
  });
  let value, renderer, projections = 0;
  function Consumer() {
    value = usePeriod();
    const { period } = value;
    // Home keys its dashboard projection on this same period identity.
    React.useMemo(() => { projections++; return period.key; }, [period]);
    return null;
  }
  React.act(() => {
    renderer = TestRenderer.create(React.createElement(PeriodProvider, null, React.createElement(Consumer)));
  });
  t.after(() => {
    React.act(() => renderer.unmount());
    format.setMonthStartDay(previousDay);
  });
  return {
    get value() { return value; },
    get projections() { return projections; },
    get renders() { return renders; },
    setToday(date, notify = true) { today = date; if (notify) React.act(() => refreshDay()); },
    update(patch) {
      React.act(() => {
        const state = { ...handle.get().state, ...patch };
        format.setMonthStartDay(state.monthStartDay);
        handle.set({ state });
        handle.notify();
      });
    },
  };
}

test('mount and same-month hydration project once, and scan updates skip the period provider', t => {
  const p = mount(t);
  const mountProjections = p.projections;
  p.update({ hydrated: true });
  const before = p.renders;
  for (let i = 1; i <= 200; i++) p.update({ lastScanTs: i });
  assert.deepEqual({ mountProjections, afterHydration: p.projections, scanRenders: p.renders - before },
    { mountProjections: 1, afterHydration: 1, scanRenders: 0 });
});

test('salary-day changes publish a new period even when only its boundaries change', t => {
  const p = mount(t);
  const initial = p.value.period;
  p.update({ hydrated: true, monthStartDay: 5 });
  assert.equal(p.value.period.key, '2026-08');
  assert.notEqual(p.value.period, initial);
  p.update({ monthStartDay: 27 });
  assert.equal(p.value.period.key, '2026-07');
});

test('hydration catches month rollover even with an unchanged start day', t => {
  const p = mount(t);
  p.setToday(new Date(2026, 8, 1, 12), false);
  assert.equal(p.value.period.key, '2026-08');
  p.update({ hydrated: true });
  assert.equal(p.value.period.key, '2026-09');
});

test('the live period rolls at payday while an explicit date range stays pinned', t => {
  const p = mount(t);
  p.update({ hydrated: true, monthStartDay: 25 });
  const july = p.value.period;
  p.setToday(new Date(2026, 7, 24, 12));
  assert.equal(p.value.period, july);
  p.setToday(new Date(2026, 7, 25, 0));
  assert.equal(p.value.period.key, '2026-08');
  const range = { mode: 'range', from: '2026-08-24', to: '2026-08-25' };
  React.act(() => p.value.setPeriod(range));
  p.setToday(new Date(2026, 8, 25, 0));
  assert.equal(p.value.period, range);
  React.act(() => p.value.resetPeriod());
  assert.equal(p.value.period.key, '2026-09');
});

test('an explicit period survives hydration and salary changes until reset', t => {
  const p = mount(t);
  const chosen = { mode: 'month', key: '2026-03' };
  React.act(() => p.value.setPeriod(chosen));
  p.update({ hydrated: true, monthStartDay: 23 });
  p.update({ monthStartDay: 27 });
  assert.equal(p.value.period, chosen);
  React.act(() => p.value.resetPeriod());
  assert.equal(p.value.period.key, '2026-07');
  p.update({ monthStartDay: 1 });
  assert.equal(p.value.period.key, '2026-08');
});
