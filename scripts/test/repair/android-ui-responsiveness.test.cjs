'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const financialFixture = require('./merchant-spending-fixture.cjs');
const { createHarness } = require('./reference-harness.cjs');
const root = path.resolve(__dirname, '../../..');
const jsx = (type, props = {}, key) => ({ type, props, key });
function walk(node) {
  if (Array.isArray(node)) return node.flatMap(walk);
  if (!node || typeof node !== 'object') return [];
  // Band screens (design language E) carry their controls in `bandContent`.
  return [node, ...walk(node.props?.children), ...walk(node.props?.footer), ...walk(node.props?.ListHeaderComponent),
    ...walk(node.props?.bandContent)];
}
function hooks() {
  let cursor = 0;
  const slots = [];
  function memo(fn, deps) {
    const i = cursor++, prior = slots[i];
    if (prior && deps && prior.deps?.length === deps.length && deps.every((x, j) => Object.is(x, prior.deps[j]))) return prior.value;
    const value = fn(); slots[i] = { value, deps }; return value;
  }
  return {
    begin() { cursor = 0; }, reset() { cursor = 0; slots.length = 0; },
    useMemo: memo, useCallback: (fn, deps) => memo(() => fn, deps),
    useEffect() {}, useDeferredValue: value => value,
    useRef: value => memo(() => ({ current: value }), []),
    useState(initial) {
      const cell = memo(() => ({ value: typeof initial === 'function' ? initial() : initial }), []);
      return [cell.value, next => { cell.value = typeof next === 'function' ? next(cell.value) : next; }];
    },
  };
}
const defaults = () => ({ type: null, accountId: null, categories: new Set(), datePreset: 'selected', dateFrom: null, dateTo: null, minFils: null, sort: 'newest' });
function filterProbe(language = 'en', options = {}) {
  const deps = financialFixture(), react = hooks(), events = [];
  const state = { customCategories: options.customCategories ?? [] };
  const native = { View: 'View', Pressable: 'Pressable', ScrollView: 'ScrollView', TextInput: 'TextInput',
    Platform: { OS: 'android' }, StyleSheet: { create: s => s, hairlineWidth: 1 } };
  Object.assign(deps, {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': native,
    '@/lib/store': { useStoreSelector: selector => selector({ state }) },
    // The shared date fields have their own suite (date-entry).
    '@/components/ui/date-field': { DateRangeFields: 'DateRangeFields' },
    '@/components/themed-text': { ThemedText: 'Text' }, '@/components/ui/icon': { Icon: 'Icon' },
    '@/components/ui/bottom-sheet': { BottomSheet: 'Sheet' },
    '@/components/ui/controls': { Button: 'Button', Chip: 'Chip' },
    '@/components/ui/band/e-button': { EButton: 'EButton' },
    '@/hooks/use-band': { useBand: () => ({ rule: 'rule', textSecondary: 'gray', statusOver: 'red' }) },
    '@/components/ui/category-chips': { CategoryChips: 'Categories' },
    '@/hooks/use-language': { useLanguage: () => language }, '@/hooks/use-theme': { useTheme: () => ({}) },
    '@/constants/theme': { Fonts: { sansMedium: 'Geist-Medium' }, Radius: { sm: 4 }, Spacing: { one: 4, two: 8, three: 12 } },
  });
  deps['@/lib/transaction-source'] = load(path.join(root, 'src/lib/transaction-source.ts'));
  deps['@/lib/transactions-copy'] = load(path.join(root, 'src/lib/transactions-copy.ts'), deps);
  const filters = load(path.join(root, 'src/lib/transaction-filter.ts'), deps);
  deps['@/lib/transaction-filter'] = filters;
  const rows = [
    { id: 'one', title: 'Cafe', type: 'expense', category: 'dining', amountFils: 1250, accountId: 'bank', date: '2026-09-07', source: 'sms' },
    { id: 'two', title: 'Salary', type: 'income', category: 'salary', amountFils: 77700, accountId: 'bank', date: '2026-09-06', source: 'manual' },
    { id: 'old', title: 'Cafe', type: 'expense', category: 'dining', amountFils: 2300, accountId: 'bank', date: '2026-08-03', source: 'sms' },
  ];
  const props = { initialFilters: defaults(), resetFilters: defaults(), accounts: [{ id: 'bank', name: 'Bank' }],
    hasUnassignedIncome: false, index: filters.createTransactionFilterIndex(rows, language),
    options: { query: '', merchant: null, smsOnly: false, currentKey: '2026-09', period: { mode: 'month', key: '2026-09' }, live: new Set(['bank']), internal: new Set(), corroborating: new Set(), ...options },
    onClose: () => events.push(['close']), onApply: (filters, resetScope) => events.push(['apply', filters, resetScope]) };
  const { TransactionFilterSheet } = load(path.join(root, 'src/components/transaction-filter-sheet.tsx'), deps);
  const render = () => { react.begin(); return TransactionFilterSheet(props); };
  const tr = key => deps['@/lib/i18n'].t(key, language);
  return { render, props, events, tr, react };
}
for (const language of ['en', 'ar']) {
  test(`${language}: filter draft applies once from a fixed footer and never mutates the original`, () => {
    const h = filterProbe(language);
    let tree = h.render();
    assert.equal(tree.type, 'Sheet');
    assert.ok(tree.props.footer);
    assert.equal(walk(tree.props.children).some(n => n.type === 'EButton'), false, 'Show is the pinned footer, not content');
    const income = walk(tree).find(n => n.type === 'Chip' && n.props.label === '+ ' + h.tr('incomeLabel'));
    income.props.onPress(); tree = h.render();
    assert.deepEqual(h.events, []);
    assert.equal(h.props.initialFilters.type, null);
    const apply = walk(tree.props.footer).find(n => n.type === 'EButton');
    assert.equal(apply.props.disabled, false);
    assert.equal(apply.props.label, language === 'ar' ? 'عرض نتيجة واحدة' : 'Show 1 result', 'canonical projection counts one matching income');
    apply.props.onPress();
    assert.equal(h.events.length, 1); assert.equal(h.events[0][1].type, 'income'); assert.equal(h.events[0][2], false);
  });
  test(`${language}: Close discards drafts; Reset clears deep-link restrictions only after Apply`, () => {
    const h = filterProbe(language, { merchant: 'Cafe', smsOnly: true });
    let tree = h.render();
    walk(tree.props.children).find(n => n.props?.accessibilityLabel === h.tr('reset')).props.onPress();
    tree = h.render(); assert.deepEqual(h.events, []);
    const apply = walk(tree.props.footer).find(n => n.type === 'EButton');
    assert.equal(apply.props.label, language === 'ar' ? 'عرض نتيجتين' : 'Show 2 results', 'reset preview includes manual income as well as the SMS purchase');
    tree.props.onClose(); assert.deepEqual(h.events, [['close']]);
    apply.props.onPress(); assert.equal(h.events[1][2], true);
    assert.equal(h.props.options.merchant, 'Cafe'); assert.equal(h.props.options.smsOnly, true);
  });
  test(`${language}: category draft owns a distinct Set and preserves selected filters`, () => {
    const h = filterProbe(language);
    let tree = h.render();
    walk(tree).find(n => n.type === 'Categories').props.onToggle('dining'); tree = h.render();
    assert.equal(h.props.initialFilters.categories.size, 0);
    const apply = walk(tree.props.footer).find(n => n.type === 'EButton');
    apply.props.onPress(); assert.deepEqual([...h.events[0][1].categories], ['dining']);
  });
}
test('filter secondary controls are collapsed native subtrees until explicitly expanded', () => {
  const h = filterProbe(); const tree = h.render();
  const section = walk(tree).find(n => typeof n.type === 'function' && n.type.name === 'FilterSection');
  assert.ok(section);
  // Read the child from the actual compiled module with the same test hook
  // facade. Its JSX is opaque, so the initial child state has not been called.
  h.react.reset(); const first = section.type(section.props);
  const toggle = walk(first).find(n => n.type === 'Pressable');
  assert.equal(toggle.props.accessibilityState.expanded, false);
  assert.equal(walk(first).some(n => n.type === 'ScrollView'), false);
  toggle.props.onPress(); h.react.begin(); const expanded = section.type(section.props);
  assert.equal(walk(expanded).find(n => n.type === 'Pressable').props.accessibilityState.expanded, true);
  assert.equal(walk(expanded).some(n => n.type === 'ScrollView'), true);
});
function transactionsProbe(options = {}) {
  const h = createHarness(options), react = hooks();
  Object.assign(h.deps.react, react);
  h.deps['react/jsx-runtime'] = { jsx, jsxs: jsx, Fragment: 'Fragment' };
  h.deps['react-native'].SectionList = 'SectionList'; h.deps['react-native'].Keyboard = { dismiss() {} };
  const insets = { contentContainerStyle: {}, contentInset: { top: 0, bottom: 0 }, scrollIndicatorInsets: { top: 0, bottom: 0 } };
  h.deps['@/components/ui/screen-scaffold'].useScreenContentInsets = () => insets;
  h.deps['@/lib/period'].periodRange = () => '';
  const Screen = load(path.join(root, 'src/app/transactions.tsx'), h.deps, {
    requestAnimationFrame: callback => { callback(); return 1; },
    cancelAnimationFrame() {},
  }).default;
  const render = () => { react.begin(); return Screen(); };
  return { h, render };
}
test('typing and opening filters preserve the actual memoized SectionList element', () => {
  const { h, render } = transactionsProbe();
  let tree = render(); const original = walk(tree).find(n => n.type === 'SectionList'); assert.ok(original);
  walk(tree).find(n => n.type?.name === 'SearchField').props.onChangeText('Cafe');
  tree = render(); assert.equal(walk(tree).find(n => n.type === 'SectionList'), original);
  walk(tree).find(n => n.props?.accessibilityLabel === h.deps['@/lib/i18n'].t('filtersButton')).props.onPress();
  tree = render(); assert.equal(walk(tree).find(n => n.type === 'SectionList'), original);
  const sheet = walk(tree).find(n => n.props?.initialFilters);
  assert.ok(sheet);
  assert.equal(sheet.props.initialFilters.datePreset, 'all', 'the preview sees the new search before its debounce expires');
  assert.equal(sheet.props.options.query, 'Cafe');
  sheet.props.onApply({ ...sheet.props.initialFilters, type: 'income' }, false);
  const updated = walk(render()).find(n => n.type === 'SectionList');
  assert.notEqual(updated, original, 'committing filters must still refresh the results');
  assert.ok(updated.props.sections.flatMap(section => section.data).every(row => row.type === 'income'));
});

test('Review link and auto-added chip find older entries, restore the month, and honor chosen dates', () => {
  const tx = { type: 'expense', amountFils: 1500, category: 'dining', title: 'Cafe', accountId: 'enbd', source: 'sms' };
  const state = { transactions: [
    { ...tx, date: '2026-09-03', id: 'ordinary' },
    { ...tx, date: '2026-08-10', id: 'older', bestEffort: { v: 1, market: 'AE', format: 'universal:purchase:debit' } },
    { ...tx, date: '2026-07-15', id: 'transfer', title: 'Outgoing transfer', category: 'other',
      bestEffort: { v: 1, market: 'AE', format: 'universal:transfer:debit' } },
  ] };
  const { render } = transactionsProbe({ params: { source: 'auto-added' }, state });
  const byId = id => walk(render()).find(n => n.props?.testID === id);
  const ids = () => Array.from(walk(render()).find(n => n.type === 'SectionList').props.sections)
    .flatMap(s => Array.from(s.data, t => t.id));
  const open = () => {
    byId('transactions-filter-button').props.onPress();
    return walk(render()).find(n => n.props?.initialFilters).props;
  };
  assert.deepEqual(ids(), ['older', 'transfer'], 'a ledger-wide Review count is reachable');
  assert.equal(walk(render()).find(n => n.type === 'SectionList').props.sections[1].totalFils, 0,
    'showing a pending transfer does not count it as spending');
  byId('auto-added-filter-active').props.onPress();
  assert.deepEqual(ids(), ['ordinary']);
  byId('auto-added-filter').props.onPress();
  assert.deepEqual(ids(), ['older', 'transfer']);
  let sheet = open();
  assert.equal(sheet.initialFilters.datePreset, 'all');
  assert.equal(sheet.resetFilters.datePreset, 'selected');
  sheet.onApply({ ...sheet.initialFilters, sort: 'oldest' }, false, false);
  byId('auto-added-filter-active').props.onPress();
  assert.deepEqual(ids(), ['ordinary'], 'choosing only a sort does not pin all dates');
  sheet = open();
  sheet.onApply({ ...sheet.initialFilters, datePreset: 'selected' }, false, true);
  byId('auto-added-filter').props.onPress();
  assert.deepEqual(ids(), [], 'explicit selection wins over automatic widening');
  sheet = open();
  sheet.onApply(sheet.resetFilters, true, false);
  assert.deepEqual(ids(), ['ordinary']);
  byId('auto-added-filter').props.onPress();
  assert.deepEqual(ids(), ['older', 'transfer'], 'Reset removes the explicit date restriction');
});

test('Android filter Apply dismisses the sheet before committing the expensive projection', () => {
  const fs = require('fs');
  const source = fs.readFileSync(path.join(root, 'src/app/transactions.tsx'), 'utf8');
  const apply = source.match(/const applyFilters = useCallback\([\s\S]*?\n  \}, \[[^\]]*\]\);/)?.[0] ?? '';
  assert.match(apply, /setSheetVisible\(false\)/);
  assert.match(apply, /requestAnimationFrame\(commit\)/);
  assert.ok(apply.indexOf('setSheetVisible(false)') < apply.indexOf('requestAnimationFrame(commit)'),
    'Android must paint the sheet dismissal before the filter projection can run');
});

// The sheet used to reconcile the complete ledger once per selected entry and
// again on every financial state change; the interaction-stall fix replaced
// that with per-row transfer ownership, so opening an entry never walks the
// ledger's transfer graph at all. Pin the absence rather than the old cache.
test('opening an entry never reconciles the complete ledger, before or after financial state changes', () => {
  const h = createHarness(), react = hooks();
  Object.assign(h.deps.react, react);
  h.deps['react/jsx-runtime'] = { jsx, jsxs: jsx, Fragment: 'Fragment' };
  const original = h.deps['@/lib/transfer-reconciliation'].reconcileTransfers;
  let calls = 0;
  h.deps['@/lib/transfer-reconciliation'].reconcileTransfers = (...args) => { calls++; return original(...args); };
  const render = () => { react.begin(); return h.renderDetail(); };
  render(); assert.equal(calls, 0);
  for (let i = 0; i < 20; i++) render();
  assert.equal(calls, 0, 'form/parent rerenders must not reconcile the complete ledger');
  h.state.transactions = [...h.state.transactions]; render(); assert.equal(calls, 0);
  h.state.accounts = [...h.state.accounts]; render(); assert.equal(calls, 0);
});

test('Android bottom sheets do not animate a separate modal window across interaction frames', () => {
  const fs = require('fs');
  const source = fs.readFileSync(path.join(root, 'src/components/ui/bottom-sheet.tsx'), 'utf8');
  assert.match(source, /reducedMotion \|\| Platform\.OS === 'android'/);
  assert.ok((source.match(/reducedMotion \|\| Platform\.OS === 'android'/g) ?? []).length >= 3,
    'open, external-close and explicit-dismiss paths should all settle immediately on Android');
  assert.match(source, /\.enabled\(dismissible && !reducedMotion && Platform\.OS !== 'android'\)/,
    'Android must not re-enter the animated dismissal path through the drag gesture');
});
