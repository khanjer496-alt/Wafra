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
  const state = { customCategories };
  const jsx = (type, props) => typeof type === 'function' ? type(props) : ({ type, props });
  const theme = { text: 'ink', income: 'income', backgroundSelected: 'selected' };
  const { TransactionRow } = load(path.resolve(__dirname, '../../../src/components/transaction-row.tsx'), {
    react: { memo: component => component, useMemo: factory => factory() }, 'react/jsx-runtime': { jsx, jsxs: jsx },
    '@/lib/store': { useStoreSelector: selector => selector({ state }) },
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
  return { render, events, theme };
}
function walk(node) {
  if (Array.isArray(node)) return node.flatMap(walk);
  return node && typeof node === 'object' ? [node, ...walk(node.props?.children)] : [];
}
const byId = (tree, id) => walk(tree).find(node => node.props?.testID === id);

test('merchant identity and transaction amount have independent, non-nested actions', () => {
  const h = rowFixture(); const tree = h.render();
  assert.deepEqual(h.events, [], 'rendering must not navigate or edit');
  const merchant = byId(tree, 'transaction-merchant-link');
  const details = byId(tree, 'transaction-details-link');
  assert.ok(merchant); assert.ok(details);
  assert.equal(walk(merchant.props.children).filter(n => n.type === 'Pressable').length, 0);
  assert.equal(walk(details.props.children).filter(n => n.type === 'Pressable').length, 0);
  assert.match(merchant.props.accessibilityLabel, /Talabat/);
  assert.match(details.props.accessibilityLabel, /Talabat.*Everyday card.*123\.45 AED/);
  merchant.props.onPress(); details.props.onPress();
  assert.deepEqual(h.events, [['merchant', '/merchant?name=Talabat'], ['transaction', 'fixture']]);
});
test('merchant URL preserves Arabic, punctuation and reserved query characters', () => {
  for (const name of ['مطعم عربي', 'R&D / Cafe? #2 + 20%', ' Talabat Business ']) {
    const h = rowFixture(); byId(h.render({ title: name }), 'transaction-merchant-link').props.onPress();
    const url = new URL(h.events[0][1], 'https://example.test');
    assert.equal(url.pathname, '/merchant'); assert.equal(url.searchParams.get('name'), name.trim());
    assert.equal([...url.searchParams].length, 1);
  }
});
for (const language of ['en', 'ar']) test(`${language}: an income source opens income activity with its own accessible action`, () => {
  const title = 'Talabat sales / فرع? #2 +20%';
  const h = rowFixture({ language });
  const tree = h.render({ type: 'income', title, category: 'business' });
  const source = byId(tree, 'transaction-merchant-link');
  assert.match(source.props.accessibilityLabel, language === 'ar' ? /عرض مصدر الدخل/ : /View income source/);
  source.props.onPress();
  const url = new URL(h.events[0][1], 'https://example.test');
  assert.equal(url.pathname, '/merchant');
  assert.equal(url.searchParams.get('name'), title);
  assert.equal(url.searchParams.get('type'), 'income');
  assert.deepEqual([...url.searchParams.keys()].sort(), ['name', 'type']);
  byId(tree, 'transaction-details-link').props.onPress();
  assert.deepEqual(h.events[1], ['transaction', 'fixture'], 'amount still opens the income transaction itself');
});
test('transfers never masquerade as merchant-spending links', () => {
  for (const [overrides, props] of [[{ isTransfer: true }, {}], [{ type: 'income' }, { internal: true }]]) {
    const h = rowFixture(); const tree = h.render(overrides, props);
    assert.equal(byId(tree, 'transaction-merchant-link'), undefined);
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
test('a lapsed transfer no longer reads as waiting: it is shown as the alert recorded it', () => {
  const h = rowFixture();
  const evidence = { version: 1, currency: 'AED', attribution: 'fallback' };
  const out = h.render({ title: 'Bank transfer', source: 'sms', isTransfer: true, transferEvidence: evidence, transferAnswerLapsed: true });
  assert.equal(byId(out, 'pending-transfer-meaning'), undefined);
  assert.doesNotMatch(JSON.stringify(out), /Needs an answer/);
  const arrived = h.render({ type: 'income', title: 'Incoming transfer', source: 'sms', transferEvidence: evidence, transferAnswerLapsed: true });
  assert.equal(byId(arrived, 'pending-transfer-meaning'), undefined);
  assert.doesNotMatch(JSON.stringify(arrived), /Needs an answer/, 'money in counts as income again');
});
test('merchant previews can disable their own merchant link without losing transaction details', () => {
  const h = rowFixture(); const tree = h.render({}, { merchantLinks: false });
  assert.equal(byId(tree, 'transaction-merchant-link'), undefined);
  tree.props.onPress(); assert.deepEqual(h.events, [['transaction', 'fixture']]);
});
for (const language of ['en', 'ar']) for (const merchantLinks of [true, false]) {
  test(`${language}/${merchantLinks}: unresolved income keeps its visible and accessible account warning`, () => {
    const h = rowFixture({ language });
    const warning = language === 'ar' ? 'الحساب بحاجة إلى مراجعة' : 'Account needs review';
    const tree = h.render({ type: 'income', category: 'business', accountId: '__unassigned-income__' },
      { account: undefined, merchantLinks });
    assert.ok(walk(tree).some(node => node.type === 'Text' && node.props.children === warning));
    const details = merchantLinks ? byId(tree, 'transaction-details-link') : tree;
    assert.ok(details.props.accessibilityLabel.includes(warning));
    assert.match(details.props.accessibilityLabel, /123\.45 AED/);
    if (merchantLinks) assert.ok(byId(tree, 'transaction-merchant-link').props.accessibilityLabel.includes(warning));
    details.props.onPress();
    assert.deepEqual(h.events, [['transaction', 'fixture']]);
    const assigned = h.render({ type: 'income', category: 'business' }, { merchantLinks });
    assert.equal(walk(assigned).some(node => node.type === 'Text' && node.props.children === warning), false);
    assert.ok((merchantLinks ? byId(assigned, 'transaction-details-link') : assigned).props.accessibilityLabel.includes('Everyday card'));
  });
}
test('non-interactive rows remain non-interactive', () => {
  const h = rowFixture(); const tree = h.render({}, { onPress: undefined });
  assert.equal(tree.props.onPress, undefined);
  assert.equal(byId(tree, 'transaction-merchant-link'), undefined);
});
test('Arabic and large text preserve both minimum-size touch targets and exact money', () => {
  const h = rowFixture({ language: 'ar', large: true }); const tree = h.render();
  const merchant = byId(tree, 'transaction-merchant-link'); const details = byId(tree, 'transaction-details-link');
  assert.match(merchant.props.accessibilityLabel, /عرض تفاصيل التاجر/);
  for (const target of [merchant, details]) {
    assert.equal(target.props.accessibilityRole, 'button');
    assert.equal(target.props.style({ pressed: false })[0].minHeight, 48);
  }
  assert.ok(walk(tree).filter(n => n.type === 'Text').every(n => n.props.numberOfLines === undefined));
  assert.equal(tree.props.style[2].flexDirection, 'column');
});
test('money movements such as ATM cash do not open a merchant spending page', () => {
  // Spending and merchant analytics exclude these by design, so the page
  // would always report AED 0 and "no spending" for a row the user can see.
  for (const overrides of [
    { title: 'ATM withdrawal', category: 'cash-withdrawal' },
    { title: 'Sarwa', category: 'investing' },
    { title: 'Cash deposit', category: 'other', type: 'income' },
  ]) {
    const h = rowFixture(); const tree = h.render(overrides);
    assert.equal(byId(tree, 'transaction-merchant-link'), undefined, overrides.title);
    assert.equal(byId(tree, 'merchant-transaction-row'), undefined, overrides.title);
  }
});
