'use strict';
// Choosing a year on Home also recomputed the hidden Spending tab in the same turn, most of
// the freeze after the tap. A hidden tab now keeps its period and catches up when idle.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const React = require('react');
const TestRenderer = require('react-test-renderer');
const load = require('./load-typescript.cjs');
const src = path.resolve(__dirname, '../../../src');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const h = React.createElement;

function mount(t) {
  const jobs = [];
  const { PeriodProvider, PeriodPauseBoundary, usePeriod } = load(path.join(src, 'lib/period-context.tsx'), {
    react: React, 'react/jsx-runtime': require('react/jsx-runtime'),
    '@/hooks/use-today': { useToday: () => new Date(2026, 7, 12), useReturnOnAnotherDay() {} },
    '@/lib/store': { useStoreSelector: (select) => select({ state: { hydrated: true, monthStartDay: 1 } }) },
    '@/lib/period': { ...require('../build/period'), currentMonthPeriod: () => ({ mode: 'month', key: '2026-08' }) },
    '@/lib/after-first-frames': { runAfterFirstFrames(task) { const job = { task, live: true }; jobs.push(job); return { cancel() { job.live = false; } }; } },
  });
  const seen = { home: [], hidden: [] };
  let choose;
  const label = ({ period }) => period.key ?? String(period.year);
  const Home = () => { const value = usePeriod(); choose = value.setPeriod; seen.home.push(label(value)); return null; };
  const Hidden = React.memo(function Hidden() { seen.hidden.push(label(usePeriod())); return null; });
  const tree = (paused) => h(PeriodProvider, null, h(Home), h(PeriodPauseBoundary, { paused }, h(Hidden)));
  let view;
  React.act(() => { view = TestRenderer.create(tree(true)); });
  t.after(() => React.act(() => view.unmount()));
  return { seen, choose: (period) => React.act(() => choose(period)), show: (visible) => React.act(() => view.update(tree(!visible))),
    idle: () => React.act(() => jobs.splice(0).filter((job) => job.live).forEach((job) => job.task())), waiting: () => jobs.filter((job) => job.live).length };
}

test('a hidden tab does not work on the tap that changes the period, and catches up when idle', (t) => {
  const m = mount(t);
  m.choose({ mode: 'year', year: 2026 });
  assert.equal(m.seen.home.at(-1), '2026');
  assert.deepEqual(m.seen.hidden, ['2026-08']);
  m.idle();
  assert.deepEqual(m.seen.hidden, ['2026-08', '2026']);
});

test('several choices in a row cost the hidden tab one update', (t) => {
  const m = mount(t);
  for (const year of [2023, 2024, 2025]) m.choose({ mode: 'year', year });
  assert.equal(m.waiting(), 1);
  m.idle();
  assert.deepEqual(m.seen.hidden, ['2026-08', '2025']);
});

test('a tab shown before it caught up never shows the old period', (t) => {
  const m = mount(t);
  m.choose({ mode: 'year', year: 2026 });
  m.show(true);
  assert.deepEqual(m.seen.hidden, ['2026-08', '2026']);
  assert.equal(m.waiting(), 0);
  m.choose({ mode: 'year', year: 2024 });
  assert.equal(m.seen.hidden.at(-1), '2024', 'the visible tab follows at once');
});

// Home's budget links choose a period and open Spending in one tap. The real gate holds the
// store for two more frames; the period must not wait with it, or Spending opens on the old
// month and drops the "limited" filter the link asked for when the period changes under it.
test('the tab gate shows the new period in the first frame of the tab', async (t) => {
  const never = () => ({ cancel() {} });
  const period = load(path.join(src, 'lib/period-context.tsx'), {
    react: React, 'react/jsx-runtime': require('react/jsx-runtime'),
    '@/hooks/use-today': { useToday: () => 'today', useReturnOnAnotherDay() {} },
    '@/lib/store': { useStoreSelector: (select) => select({ state: { hydrated: true, monthStartDay: 1 } }) },
    '@/lib/period': { ...require('../build/period'), currentMonthPeriod: () => ({ mode: 'month', key: '2026-08' }) },
    '@/lib/after-first-frames': { runAfterFirstFrames: never },
  });
  const policy = load(path.join(src, 'lib/covered-screen-freeze.ts'), {});
  const freeze = load(path.join(src, 'components/freeze-when-covered.tsx'), {
    react: React, 'react/jsx-runtime': require('react/jsx-runtime'), '@/lib/covered-screen-freeze': policy });
  const held = [];
  const { TabFocusGate } = load(path.join(src, 'components/ios-tab-gate.tsx'), {
    react: React, 'react/jsx-runtime': require('react/jsx-runtime'), 'react-native': { Platform: { OS: 'ios' } },
    '@react-navigation/native': {}, '@/components/freeze-when-covered': freeze, '@/lib/covered-screen-freeze': policy,
    '@/lib/after-first-frames': { runAfterFirstFrames: never }, '@/lib/period-context': period,
    '@/lib/store': { StorePauseBoundary: ({ paused, children }) => { held.push(paused); return children; } },
    '@/lib/tab-prewarm': { scheduleTabPrewarm: never },
  });
  const seen = [];
  let choose;
  const Home = () => { choose = period.usePeriod().setPeriod; return null; };
  const Spending = React.memo(function Spending() { const { period: now } = period.usePeriod(); seen.push(now.key ?? String(now.year)); return null; });
  const tree = (focused) => h(period.PeriodProvider, null, h(Home), h(TabFocusGate, { focused, delayMs: 1 }, h(Spending)));
  let view;
  await React.act(async () => { view = TestRenderer.create(tree(true)); });
  t.after(() => React.act(() => view.unmount()));
  await React.act(async () => view.update(tree(false)));
  await React.act(() => new Promise((done) => { setTimeout(done, 20); }));
  assert.equal(held.at(-1), true, 'hidden: paused');
  await React.act(async () => choose({ mode: 'year', year: 2025 }));
  assert.deepEqual(seen, ['2026-08'], 'hidden: no work on the tap');
  await React.act(async () => view.update(tree(true)));
  assert.equal(held.at(-1), true, 'the store still waits for the first frames');
  assert.deepEqual(seen, ['2026-08', '2025']);
});

test('the closed country and currency pickers make no rows; open ones do', (t) => {
  const counts = { flags: 0, locales: 0 };
  const base = { react: React, 'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { View: 'View', StyleSheet: { create: (value) => value } },
    // Like the real sheet: nothing inside is drawn while it is closed.
    '@/components/ui/bottom-sheet': { BottomSheet: ({ visible, children }) => visible ? children : null },
    '@/components/themed-text': { ThemedText: 'ThemedText' }, '@/components/ui/icon': { Icon: 'Icon' },
    '@/components/ui/pressable': { Pressable: 'Pressable' }, '@/components/ui/search-field': { SearchField: 'SearchField' },
    '@/constants/theme': { Fonts: {}, Spacing: {}, Radius: {} }, '@/hooks/use-theme': { useTheme: () => ({}) },
    '@/lib/i18n': { getLanguage: () => 'en', t: (key) => key, tf: (key) => key } };
  const country = load(path.join(src, 'lib/country.ts'), {});
  const { CountryPickerSheet } = load(path.join(src, 'components/country-picker-sheet.tsx'), { ...base,
    '@/lib/country': { ...country, countryFlag: (code) => { counts.flags += 1; return code; } } });
  const { LedgerCurrencySheet } = load(path.join(src, 'components/ledger-currency-sheet.tsx'), { ...base,
    'expo-localization': { getLocales: () => { counts.locales += 1; return [{ currencyCode: 'AED' }]; } },
    '@/lib/currency-metadata': require('../build/currency-metadata'), '@/lib/ledger-money': require('../build/ledger-money') });
  const chosen = [];
  const tree = (visible) => h(React.Fragment, null,
    h(CountryPickerSheet, { visible, value: 'AE', title: 'Country', onClose: () => chosen.push('closed'), onSelect: (code) => chosen.push(code) }),
    h(LedgerCurrencySheet, { visible, value: 'AED', onClose: () => chosen.push('closed'), onSelect: (code) => chosen.push(code) }));
  let view;
  React.act(() => { view = TestRenderer.create(tree(false)); });
  t.after(() => React.act(() => view.unmount()));
  assert.deepEqual(counts, { flags: 0, locales: 0 });
  React.act(() => view.update(tree(true)));
  assert.ok(counts.flags > 200);
  assert.equal(counts.locales, 1);
  const press = (label) => React.act(() => view.root.findAll((n) => n.type === 'Pressable' && n.props.accessibilityLabel === label)[0].props.onPress());
  press('Saudi Arabia');
  press('USD, US dollar');
  assert.deepEqual(chosen, ['SA', 'closed', 'USD', 'closed']);
});
