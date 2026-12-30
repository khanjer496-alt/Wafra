'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');

// Execute the real row; only navigation, presentation and OS primitives are
// substituted. This checks interaction contracts, not native frame timings.
const source = load(path.resolve(__dirname, '../../../src/lib/transaction-source.ts'));
function rowFixture({ language = 'en', large = false, customCategories = [] } = {}) {
  const events = [];
  let ticks = 0;
  const state = { customCategories };
  const jsx = (type, props) => typeof type === 'function' ? type(props) : ({ type, props });
  const theme = { text: 'ink', income: 'income', backgroundSelected: 'selected' };
  const { TransactionRow } = load(path.resolve(__dirname, '../../../src/components/transaction-row.tsx'), {
    react: { memo: component => component, useMemo: factory => factory() }, 'react/jsx-runtime': { jsx, jsxs: jsx },
    '@/lib/store': { useStoreSelector: selector => selector({ state }) },
    '@/lib/haptics': { tapped: () => ticks++ },
    'react-native': { Pressable: 'Pressable', View: 'View', StyleSheet: { create: value => value } },
    'expo-router': { useRouter: () => ({ navigate: href => events.push(['merchant', href]) }) },
    '@/components/themed-text': { ThemedText: props => jsx('Text', props) },
    '@/components/ui/merchant-avatar': { MerchantAvatar: props => jsx('Avatar', props) },
    '@/hooks/use-language': { useLanguage: () => language },
    '@/hooks/use-large-text-layout': { useLargeTextLayout: () => large },
    '@/hooks/use-theme': { useTheme: () => theme },
    '@/lib/categories': { getCategory: id => id, categoryLabel: id => id },
    '@/lib/format': { clockTime: () => '12:30', formatAmount: minor => (minor / 100).toFixed(2) },
    '@/lib/markets': { ledgerCurrencyCode: () => 'AED' },
    '@/lib/ledger': require('./load-transfer-ledger.cjs').ledger,
    '@/lib/transfer-reconciliation': require('./load-transfer-ledger.cjs').core,
    '@/lib/transfer-review-copy': load(path.resolve(__dirname, '../../../src/lib/transfer-review-copy.ts'), { '@/lib/i18n': { getLanguage: () => language } }),
    '@/lib/i18n': { getLanguage: () => language, t: (key, lang) => key === 'incomeAccountReview'
      ? (lang === 'ar' ? 'الحساب بحاجة إلى مراجعة' : 'Account needs review') : key },
    '@/lib/merchant-spending-copy': load(path.resolve(__dirname, '../../../src/lib/merchant-spending-copy.ts')),
    '@/lib/transaction-source': source,
    '@/lib/transactions-copy': load(path.resolve(__dirname, '../../../src/lib/transactions-copy.ts'), { '@/lib/transaction-source': source }),
  });
  const transaction = { id: 'fixture', title: 'Talabat', amountFils: 12345, type: 'expense',
    category: 'dining', accountId: 'card', date: '2026-09-07' };
  const render = (overrides = {}, props = {}) => TransactionRow({ transaction: { ...transaction, ...overrides },
    account: { id: 'card', name: 'Everyday card' }, onPress: tx => events.push(['transaction', tx.id]), ...props });
  return { render, events, theme, get ticks() { return ticks; } };
}
function walk(node) {
  if (Array.isArray(node)) return node.flatMap(walk);
  return node && typeof node === 'object' ? [node, ...walk(node.props?.children)] : [];
}
const byId = (tree, id) => walk(tree).find(node => node.props?.testID === id);

// Owner decision, December 2026: one row, one result. The row always opens its
// payment; the shop's page is reached from the link in the payment's sheet
// (merchant-spending.test.cjs checks that link and its address).
test('the whole row is one target, and it opens the payment', () => {
  const h = rowFixture(); const tree = h.render();
  assert.deepEqual(h.events, [], 'rendering must not navigate or edit');
  const targets = walk(tree).filter(n => n.type === 'Pressable');
  assert.equal(targets.length, 1, 'no second target inside or beside the row');
  assert.equal(targets[0], tree);
  assert.equal(tree.props.testID, 'transaction-details-link');
  assert.equal(tree.props.accessibilityRole, 'button');
  assert.match(tree.props.accessibilityLabel, /Talabat.*Everyday card.*123\.45 AED/);
  tree.props.onPress();
  assert.equal(h.ticks, 1, 'one tap, felt once');
  assert.deepEqual(h.events, [['transaction', 'fixture']]);
});
test('a shop with an unusual name, an income source and money moved all open their payment, never a page', () => {
  for (const overrides of [
    { title: 'مطعم عربي' }, { title: 'R&D / Cafe? #2 + 20%' }, { title: ' Talabat Business ' }, { title: '' },
    { type: 'income', title: 'Talabat sales', category: 'business' },
    { title: 'ATM withdrawal', category: 'cash-withdrawal' },
    { title: 'Sarwa', category: 'investing' },
    { title: 'Cash deposit', category: 'other', type: 'income' },
  ]) for (const language of ['en', 'ar']) {
    const h = rowFixture({ language }); const tree = h.render(overrides);
    assert.equal(walk(tree).filter(n => n.type === 'Pressable').length, 1, overrides.title);
    tree.props.onPress();
    assert.deepEqual(h.events, [['transaction', 'fixture']], overrides.title);
  }
});
test('transfers open their payment too', () => {
  for (const [overrides, props] of [[{ isTransfer: true }, {}], [{ type: 'income' }, { internal: true }]]) {
    const h = rowFixture(); const tree = h.render(overrides, props);
    tree.props.onPress(); assert.deepEqual(h.events, [['transaction', 'fixture']]);
  }
});
test('confirmed own-account transfers say they are not spending', () => {
  const h = rowFixture();
  const tree = h.render({ isTransfer: true, title: 'Own account transfer' });
  const meaning = byId(tree, 'own-transfer-meaning');
  assert.ok(meaning);
  assert.match(String(meaning.props.children), /Between your accounts · not spending/);
  assert.match(tree.props.accessibilityLabel, /Between your accounts · not spending/);
});
test('an unresolved transfer is visibly excluded while it waits for review', () => {
  const h = rowFixture();
  const tree = h.render({
    title: 'Bank transfer',
    source: 'sms',
    transferEvidence: { version: 1, currency: 'AED', attribution: 'fallback' },
  });
  const meaning = byId(tree, 'pending-transfer-meaning');
  assert.ok(meaning);
  assert.match(String(meaning.props.children), /Needs an answer · not counted yet/);
  assert.match(tree.props.accessibilityLabel, /Needs an answer · not counted yet/);
});
test('a lapsed transfer still reads as not counted: lapsing only stops the question', () => {
  const h = rowFixture();
  const tree = h.render({ title: 'Bank transfer', source: 'sms', transferAnswerLapsed: true,
    transferEvidence: { version: 1, currency: 'AED', attribution: 'fallback' } });
  assert.match(String(byId(tree, 'pending-transfer-meaning').props.children), /not counted yet/);
});
for (const language of ['en', 'ar']) {
  test(`${language}: unresolved income keeps its visible and accessible account warning`, () => {
    const h = rowFixture({ language });
    const warning = language === 'ar' ? 'الحساب بحاجة إلى مراجعة' : 'Account needs review';
    const tree = h.render({ type: 'income', category: 'business', accountId: '__unassigned-income__' }, { account: undefined });
    assert.ok(walk(tree).some(node => node.type === 'Text' && node.props.children === warning));
    assert.ok(tree.props.accessibilityLabel.includes(warning));
    assert.match(tree.props.accessibilityLabel, /123\.45 AED/);
    tree.props.onPress();
    assert.deepEqual(h.events, [['transaction', 'fixture']]);
    const assigned = h.render({ type: 'income', category: 'business' });
    assert.equal(walk(assigned).some(node => node.type === 'Text' && node.props.children === warning), false);
    assert.ok(assigned.props.accessibilityLabel.includes('Everyday card'));
  });
}
test('a row with nothing to open is not a button and has no target id', () => {
  const h = rowFixture(); const tree = h.render({}, { onPress: undefined });
  assert.equal(tree.props.onPress, undefined);
  assert.equal(tree.props.accessibilityRole, undefined);
  assert.equal(tree.props.testID, undefined);
});
test('swipe actions are offered to screen readers on that one target', () => {
  const h = rowFixture(); const done = [];
  const tree = h.render({}, { accessibilityActions: [{ name: 'category', label: 'Category' }], onAccessibilityAction: name => done.push(name) });
  assert.deepEqual([...tree.props.accessibilityActions].map(a => a.name), ['category']);
  tree.props.onAccessibilityAction({ nativeEvent: { actionName: 'category' } });
  assert.deepEqual(done, ['category']);
});
test('Arabic and large text keep a full-size target, whole words and exact money', () => {
  const h = rowFixture({ language: 'ar', large: true }); const tree = h.render();
  assert.equal(tree.props.accessibilityRole, 'button');
  assert.ok(tree.props.style({ pressed: false })[0].minHeight >= 48);
  assert.ok(walk(tree).filter(n => n.type === 'Text').every(n => n.props.numberOfLines === undefined));
  const stacked = walk(tree).find(n => n.type === 'View' && Array.isArray(n.props.style)
    && n.props.style.some(style => style?.flexDirection === 'column'));
  assert.ok(stacked, 'the amount goes under the name at the large text sizes');
});
