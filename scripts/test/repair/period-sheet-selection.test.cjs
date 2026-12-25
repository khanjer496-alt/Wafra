'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const load = require('./load-typescript.cjs');
const source = file => path.resolve(__dirname, '../../../src', file);

// Keep hook state across presses, with native controls as inert boundaries.
// Dates are typed here, as on the web; a phone's calendar is tested in date-entry.
function open(selectedPeriod, language = 'en', month = '2026-06', today = '2026-06-15') {
  const i18n = load(source('lib/i18n.ts'));
  i18n.setLanguage(language);
  const states = [];
  let index, applied, shared, closed = false;
  const jsx = (type, props) => typeof type === 'function' ? type(props) : { type, props };
  const { PeriodSheet } = load(source('components/period-sheet.tsx'), {
    react: {
      useMemo: fn => fn(),
      useState(initial) {
        const slot = index++;
        if (!(slot in states)) states[slot] = typeof initial === 'function' ? initial() : initial;
        return [states[slot], value => { states[slot] = value; }];
      },
      useRef: current => ({ current }),
      useCallback: fn => fn,
    },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': { Pressable: 'Pressable', View: 'View', Platform: { OS: 'web' }, StyleSheet: { create: styles => styles } },
    '@/components/themed-text': { ThemedText: 'Text' },
    '@/components/ui/bottom-sheet': { BottomSheet: 'Sheet' },
    '@/components/ui/controls': { Button: 'Button', Chip: 'Chip' },
    '@/components/ui/icon': { Icon: 'Icon' },
    '@/components/ui/text-field': { TextField: 'Field' },
    '@/lib/haptics': { tapped() {} },
    '@/constants/theme': { Spacing: { one: 4, two: 8 }, Radius: {} },
    '@/hooks/use-band': { useBandScheme: () => 'light' },
    '@/hooks/use-language': { useLanguage: () => language },
    '@/hooks/use-large-text-layout': { useLargeTextLayout: () => false },
    '@/hooks/use-theme': { useTheme: () => ({}) },
    '@/hooks/use-today': { useReportingClock: () => [new Date(today + 'T12:00:00Z')] },
    '@/lib/i18n': i18n,
    '@/lib/reference-copy': load(source('lib/reference-copy.ts')),
    '@/lib/format': { monthKey: () => month, shiftMonthKey: require('../build/format.js').shiftMonthKey, toISODate: d => d.toISOString().slice(0, 10) },
    '@/lib/period-context': { usePeriod: () => ({ period: { mode: 'all' }, setPeriod: p => { shared = p; } }) },
  }, { Date: class extends Date { constructor(...args) { super(...(args.length ? args : [today + 'T12:00:00Z'])); } } });
  function render() {
    index = 0;
    const nodes = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node?.props) return;
      nodes.push(node);
      visit(node.props.children);
    }
    visit(PeriodSheet({ visible: true, selectedPeriod, onClose: () => { closed = true; }, onApply: p => { applied = p; } }));
    return nodes;
  }
  return {
    field: id => render().find(node => node.props.testID === 'period-' + id).props,
    apply: () => render().find(node => node.type === 'Button').props,
    chips: () => render().filter(node => node.type === 'Chip').map(node => node.props),
    result() {
      assert.ok(closed);
      assert.equal(applied, shared);
      return { ...applied };
    },
  };
}

test('daily and weekly shortcuts use calendar dates even before January payday', () => {
  for (const [label, from, to] of [
    ['Today', '2026-01-01', '2026-01-01'],
    ['Yesterday', '2025-12-31', '2025-12-31'],
    ['Last 7 days', '2025-12-26', '2026-01-01'],
  ]) {
    const sheet = open({ mode: 'all' }, 'en', '2025-12', '2026-01-01');
    sheet.chips().find(chip => chip.label === label).onPress();
    assert.deepEqual(sheet.result(), { mode: 'range', from, to });
  }
});

test('This year includes the current reporting month before January payday', () => {
  const sheet = open({ mode: 'all' }, 'en', '2025-12', '2026-01-03');
  assert.equal(sheet.field('whole-year').accessibilityLabel, 'All of 2025');
  sheet.chips().find(chip => chip.label === 'This year').onPress();
  assert.deepEqual(sheet.result(), { mode: 'year', year: 2025 });
});

test('a selected month opens its year, then a browsed year applies as a full year', () => {
  const sheet = open({ mode: 'month', key: '2022-03' });
  assert.equal(sheet.field('whole-year').accessibilityLabel, 'All of 2022');
  assert.equal(sheet.chips().find(chip => chip.active).label, 'Mar');
  sheet.field('previous-year').onPress();
  assert.equal(sheet.field('whole-year').accessibilityLabel, 'All of 2021');
  sheet.field('whole-year').onPress();
  assert.deepEqual(sheet.result(), { mode: 'year', year: 2021 });
  const reopened = open(sheet.result(), 'ar');
  assert.equal(reopened.field('whole-year').accessibilityState.selected, true);
  assert.match(reopened.field('whole-year').accessibilityLabel, /2021/);
  reopened.field('next-year').onPress();
  assert.equal(reopened.field('whole-year').accessibilityState.selected, false);
});

test('range accepts keyboard digits, Arabic and Persian numerals, leap days and same-day reports', () => {
  const sheet = open({ mode: 'all' }, 'ar');
  for (const digit of '٢٠٢٤٠٢٢٩') {
    const from = sheet.field('range-from');
    from.onChangeText(from.value + digit);
  }
  sheet.field('range-to').onChangeText('۲۰۲۴-۰۲-۲۹');
  assert.equal(sheet.apply().disabled, false);
  sheet.apply().onPress();
  assert.deepEqual(sheet.result(), { mode: 'range', from: '2024-02-29', to: '2024-02-29' });
  const reopened = open(sheet.result());
  assert.equal(reopened.field('range-from').value, '2024-02-29');
  assert.equal(reopened.field('range-to').value, '2024-02-29');
  assert.equal(reopened.field('whole-year').accessibilityLabel, 'All of 2024');
});

test('impossible, incomplete and reversed dates cannot be applied', () => {
  const sheet = open({ mode: 'range', from: '2021-09-01', to: '2024-04-30' });
  for (const value of ['20230229', '2024-04-31', '2020-13-01', '2021-00-15', '2021-12-00']) {
    sheet.field('range-from').onChangeText(value);
    assert.ok(sheet.field('range-from').errorText);
    assert.equal(sheet.apply().disabled, true);
  }
  sheet.field('range-from').onChangeText('202404');
  assert.equal(sheet.apply().disabled, true);
  sheet.field('range-from').onChangeText('20240501');
  assert.equal(sheet.field('range-to').invalid, true);
  assert.equal(sheet.apply().disabled, true);
  sheet.field('range-to').onChangeText('2024-05-02');
  assert.equal(sheet.apply().disabled, false);
});
