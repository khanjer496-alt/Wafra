'use strict';
// Executes production components with explicit native/service substitutes.
// These assertions are not screenshots or physical keyboard verification.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHarness, walk, text } = require('./reference-harness.cjs');
const root = path.resolve(__dirname, '../../..');
const flatten = value => Object.assign({}, ...[value].flat(Infinity).filter(Boolean));
const style = node => flatten(typeof node.props.style === 'function' ? node.props.style({ pressed: false }) : node.props.style);
const labelled = (node, label) => walk(node).find(n => n.props?.accessibilityLabel === label && n.props?.onPress);
test('the entry sheet indexes a ledger only when it needs a related row', () => {
  const h = createHarness();
  let calls = 0;
  h.deps['@/lib/rows-by-id'] = { rowsByIdFor(rows) {
    calls++;
    assert.equal(rows, h.state.transactions);
    return new Map(rows.map(row => [row.id, row]));
  } };
  const [other, purchase] = h.state.transactions;
  assert.equal(h.renderDetail(null), null);
  h.renderDetail(purchase);
  assert.equal(calls, 0, 'closed sheets and ordinary purchases skip the index');
  const transfer = { ...purchase, title: 'Outgoing transfer', isTransfer: true };
  h.renderDetail(transfer, { transferAssessment: { status: 'ambiguous', candidateIds: [other.id] } });
  h.renderDetail(transfer, { transferAssessment: { status: 'confirmed-own', counterpartId: other.id, candidateIds: [] } });
  h.renderDetail({ ...transfer, transferDecision: { version: 1, ownership: 'own', decidedAt: 1, counterpartId: other.id } });
  assert.equal(calls, 3, 'candidate, linked and undo paths still resolve the counterpart');
});

function transactions(options = {}) {
  const h = createHarness(options);
  h.deps['react-native'].Keyboard = { dismiss: () => h.events.push(['keyboard-dismiss']) };
  h.deps['react-native'].SectionList = p => h.jsx('SectionList', { ...p, children: p.ListHeaderComponent });
  h.deps['@react-native-community/datetimepicker'] = { __esModule: true, default: 'DateTimePicker' };
  h.deps['@/lib/period'].periodRange = () => '';
  const tree = h.local('@/app/transactions').default();
  return { ...h, tree, list: walk(tree).find(n => n.type === 'SectionList') };
}
for (const language of ['en', 'ar']) {
  test(`${language} editing an entry changes the draft account and closes the filtered picker`, () => {
    // Edit mode, original account, open account picker and current search.
    const h = createHarness({ language, states: { 0: true, 4: 'enbd', 8: true, 9: '8310' } });
    const sheet = walk(h.renderDetail()).find(n => n.props?.testID === 'entry-detail-account-picker');
    assert.ok(sheet);
    const radios = walk(sheet).filter(n => n.props?.accessibilityRole === 'radio');
    assert.equal(radios.length, 1);
    assert.match(radios[0].props.accessibilityLabel, /ADCB.*8310/);
    assert.equal(radios[0].props.accessibilityState.checked, false);
    assert.equal(radios[0].props['aria-checked'], false);
    h.events.length = 0;
    radios[0].props.onPress();
    assert.deepEqual(h.events, [['state', 4, 'adcb'], ['state', 8, false], ['state', 9, '']]);
  });
  for (const largeText of [false, true]) {
    test(`${language}/${largeText}: search keeps short visible copy and full accessible instructions`, () => {
      const h = transactions({ language, largeText });
      const words = h.deps['@/lib/transactions-copy'].transactionsWords(language);
      const input = walk(h.tree).find(n => n.type === 'TextInput' && n.props.inputMode === 'search');
      assert.ok(input);
      assert.equal(input.props.accessibilityLabel, words.searchLabel);
      assert.equal(input.props.placeholder, words.searchHint);
      assert.notEqual(input.props.placeholder, words.searchLabel);
      // On the band the pill's placeholder names what it matches and the label
      // is spoken; on the sheet (large text) the field keeps its visible label.
      if (largeText) assert.ok(text(h.tree).includes(h.deps['@/lib/i18n'].t('transactionSearchLabel')));
      input.props.onChangeText('Noon');
      assert.ok(h.events.some(e => e[0] === 'state' && e[2] === 'Noon'));
      input.props.onSubmitEditing();
      assert.ok(h.events.some(e => e[0] === 'keyboard-dismiss'));
    });
    test(`${language}/${largeText}: summary has its own net line and exclusion line`, () => {
      const h = transactions({ language, largeText });
      const summary = walk(h.tree).find(n => n.props?.testID === 'transactions-summary');
      const net = walk(summary).find(n => n.props?.testID === 'transactions-net-total');
      assert.ok(summary && net);
      assert.equal(style(summary).flexDirection, 'column');
      assert.equal(style(summary).alignItems, 'stretch');
      const words = h.deps['@/lib/transfer-activity-copy'].transferActivityCopy(language);
      assert.ok(text(net).includes(words.net));
      // The count line and the net stack: the nearest element holding both
      // is never a row, so neither is squeezed beside the other.
      const line = walk(summary).find(n => n.props?.testID === 'transactions-summary-line');
      assert.ok(line, 'the count line has its own element');
      const ancestors = walk(summary).filter(n => { const sub = walk(n); return sub.includes(line) && sub.includes(net); });
      const common = ancestors.reduce((best, n) => (walk(n).length < walk(best).length ? n : best));
      assert.notEqual(common, line);
      assert.notEqual(common, net);
      assert.notEqual(style(common).flexDirection, 'row', 'the count line and the net share a non-row container');
      assert.equal(walk(net).some(n => n.props?.numberOfLines), false);
      const header = h.list.props.renderSectionHeader({ section: h.list.props.sections[0] });
      assert.equal(style(header).flexDirection, largeText ? 'column' : 'row');
    });
    test(`${language}/${largeText}: details pin edit/delete outside the scrolling content`, () => {
      const h = createHarness({ language, largeText });
      const tree = h.renderDetail();
      const t = h.deps['@/lib/i18n'].t;
      assert.equal(tree.props.testID, 'entry-detail-sheet');
      assert.ok(tree.props.footer);
      // Design language E: Done closes a read; Edit and Delete sit beside each
      // other under it (stacked at the accessibility sizes).
      assert.ok(labelled(tree.props.footer, h.deps['@/lib/reference-copy'].entryDetailCopy[language].done));
      const actions = walk(tree.props.footer).find(n => n.props?.testID === 'entry-detail-actions');
      assert.equal(style(actions).flexDirection, largeText ? 'column' : 'row');
      assert.ok(labelled(tree.props.footer, t('editEntry')));
      assert.ok(labelled(tree.props.footer, t('delete')));
      assert.equal(labelled(tree.props.children, t('delete')), undefined);
      for (const button of walk(tree.props.footer).filter(n => n.props?.accessibilityRole === 'button')) {
        assert.ok(style(button).minHeight >= 44);
        assert.equal(walk(button).some(n => n.props?.numberOfLines === 1), false);
      }
      labelled(tree.props.footer, t('delete')).props.onPress();
      assert.ok(h.events.some(e => e[0] === 'state' && e[1] === 6 && e[2] === true));
      assert.equal(h.events.some(e => e[0] === 'deleteTransaction'), false);
    });
    test(`${language}/${largeText}: details name the capture channel a row actually came from`, () => {
      // A notification capture is persisted as `source: 'sms'` with `viaPush`,
      // so reading `source` alone labelled every bank-app alert "Bank SMS".
      // Users whose bank sends notifications only were then sent hunting for
      // a message that does not exist when a charge looked wrong.
      const h = createHarness({ language, largeText });
      const t = h.deps['@/lib/i18n'].t;
      const base = h.state.transactions[1];
      const pushed = text(h.renderDetail({ ...base, source: 'sms', viaPush: true }));
      const texted = text(h.renderDetail({ ...base, source: 'sms', viaPush: undefined }));
      assert.ok(pushed.includes(t('bankNotificationSource')));
      assert.equal(pushed.includes(t('bankSmsSource')), false);
      assert.ok(texted.includes(t('bankSmsSource')));
      assert.equal(texted.includes(t('bankNotificationSource')), false);
    });
    test(`${language}/${largeText}: edit mode pins save/cancel and preserves exact amount`, () => {
      const h = createHarness({ language, largeText, states: {
        0: true, 1: 'Fixture groceries', 2: '12.50', 3: 'shopping', 4: 'enbd', 5: '2026-09-06', 6: false,
      } });
      const tx = { ...h.state.transactions[0], title: 'Fixture groceries', amountFils: 1250, category: 'shopping' };
      const tree = h.renderDetail(tx), t = h.deps['@/lib/i18n'].t;
      assert.ok(labelled(tree.props.footer, t('saveChanges')));
      assert.ok(labelled(tree.props.footer, t('cancel')));
      assert.equal(labelled(tree.props.children, t('saveChanges')), undefined);
      labelled(tree.props.footer, t('saveChanges')).props.onPress();
      const edit = h.events.find(e => e[0] === 'editTransaction');
      assert.ok(edit);assert.equal(edit[2].amountFils, 1250);
      assert.equal(h.events.some(e => e[0] === 'deleteTransaction'), false);
    });
    test(`${language}/${largeText}: source and transaction date are not a fabricated filing timestamp`, () => {
      const h = createHarness({ language, largeText });
      const tree = h.renderDetail(), t = h.deps['@/lib/i18n'].t;
      assert.ok(text(tree).includes(t('transactionDateLabel')));
      assert.ok(text(tree).includes(t('bankSmsSource')));
      assert.ok(text(tree).includes(h.state.transactions[1].date));
      assert.doesNotMatch(text(tree), /filed on|filed \d|أُدرجت|تم تسجيلها في/i);
    });
  }
}
test('opening a row or filters dismisses the search keyboard before presenting a sheet', () => {
  const h = transactions();
  labelled(h.tree, h.deps['@/lib/i18n'].t('filtersButton')).props.onPress();
  assert.equal(h.events[0][0], 'keyboard-dismiss');
  const row = h.list.props.renderItem({ item: h.state.transactions[0], index: 0 });
  const action = walk(row).find(n => n.props?.testID === 'transaction-details-link');
  assert.ok(action, 'the amount/Details target, not the separate merchant link, opens the edit sheet');
  h.events.length = 0;action.props.onPress();
  assert.equal(h.events[0][0], 'keyboard-dismiss');
  assert.ok(h.events.some(e => e[0] === 'state' && e[2]?.id === h.state.transactions[0].id));
});
test('delete confirmation remains a separate, destructive second action', () => {
  const h = createHarness({ states: { 6: true } }); // entry-detail-sheet.tsx useState 6: confirmingDelete
  const tree = h.renderDetail();
  const confirm = walk(tree).find(n => n.props?.name === 'ConfirmSheet');
  assert.ok(confirm);assert.equal(confirm.props.destructive, true);
  assert.equal(h.events.some(e => e[0] === 'deleteTransaction'), false);
  confirm.props.onConfirm();
  assert.equal(h.events.filter(e => e[0] === 'deleteTransaction').length, 1);
});
test('invalid entry amount keeps the pinned Save disabled', () => {
  const h = createHarness({ states: { 0: true, 1: 'Fixture', 2: '', 3: 'other', 4: 'enbd', 5: '2026-09-06' } });
  const tree = h.renderDetail();
  const save = labelled(tree.props.footer, h.deps['@/lib/i18n'].t('saveChanges'));
  assert.ok(save);assert.equal(save.props.disabled, true);
});
test('shared sheet keeps a fixed footer below the shrinking scroll region', () => {
  const h = createHarness();
  h.deps['react-native'].Modal = 'Modal';
  h.deps['react-native'].useWindowDimensions = () => ({ width: 390, height: 844, fontScale: 1 });
  h.deps['@/hooks/use-keyboard-height'] = { useKeyboardHeight: () => 0 };
  const gesture = new Proxy({}, { get: () => () => gesture });
  h.deps['react-native-gesture-handler'] = { Gesture: { Pan: () => gesture }, GestureDetector: 'GestureDetector', GestureHandlerRootView: 'GestureRoot' };
  Object.assign(h.deps['react-native-reanimated'], { Extrapolation: { CLAMP: 'clamp' }, runOnJS: fn => fn });
  const Sheet = h.local('@/components/ui/bottom-sheet').BottomSheet;
  const footer = h.jsx('FooterFixture', {}), content = h.jsx('ContentFixture', {});
  const tree = Sheet({ visible: true, title: 'Fixture', onClose() {}, footer, children: content, testID: 'fixture-sheet' });
  assert.equal(tree.props.hardwareAccelerated, true, 'Android modal transitions use hardware acceleration');
  const scroll = walk(tree).find(n => n.type === 'ScrollView');
  const footerBox = walk(tree).find(n => n.props?.testID === 'fixture-sheet-footer');
  assert.ok(scroll && footerBox);
  assert.equal(scroll.props.nestedScrollEnabled, true, 'nested sheet content must hand scroll gestures to Android correctly');
  assert.equal(style(scroll).flexShrink, 1);
  assert.equal(style(footerBox).flexShrink, 0);
  assert.ok(style(footerBox).paddingBottom >= 10);
  assert.equal(walk(scroll).includes(footer), false);
  assert.equal(Sheet({ visible: false, title: 'Hidden', onClose() {}, children: content }), null,
    'an initially closed sheet creates no native subtree');
});

test('entry edit does not rescan merchant history for every typed character', () => {
  const source = fs.readFileSync(path.join(root, 'src/components/entry-detail-sheet.tsx'), 'utf8');
  const sheetSource = fs.readFileSync(path.join(root, 'src/components/ui/bottom-sheet.tsx'), 'utf8');
  assert.doesNotMatch(sheetSource, /<Pressable accessible=\{false\} onPress=\{\(\) => \{\}\} style=\{styles\.sheetBody\}>/,
    'the sheet body must not compete with its ScrollView as a press responder');
  assert.doesNotMatch(source, /\[transaction,\s*title,\s*category,\s*state\.transactions\]/,
    'editable title/category must not drive a full-ledger merchant scan');
  assert.match(source, /countMerchantMatches\(merchant, category\)/,
    'the current edited merchant is counted once when Save actually needs the rule prompt');
  assert.equal((source.match(/horizontal nestedScrollEnabled/g) || []).length, 0,
    'categories are a wrapping grid, so no horizontal rail competes with the vertical sheet scroll; the account rail is a picker bottom sheet');
  assert.equal((source.match(/<CategoryChips\b(?=[^>]*categories=\{categories\})(?=[^>]*createType=\{income \? 'income' : 'expense'\})[^>]*layout="wrap"\s*\/>/g) || []).length, 2,
    'both the edit form and the category sheet state use the wrapping category grid');
});

test('narrow screens give search full width without reducing the font size', () => {
  const h = transactions({ width: 320 });
  const toolbar = walk(h.tree).find(n => n.props?.testID === 'transaction-search-toolbar');
  assert.equal(style(toolbar).flexDirection, 'column');
  const input = walk(toolbar).find(n => n.type === 'TextInput');
  assert.equal(style(input).fontSize, 17);
  const filter = labelled(toolbar, h.deps['@/lib/i18n'].t('filtersButton'));
  assert.equal(style(filter).alignSelf, 'flex-end');
});

test('an unresolved transfer moves to its own view without contributing to regular transaction totals', () => {
  const rows = [
    fixtureRow('purchase', { amountFils: 12500 }),
    fixtureRow('unclear-transfer', {
      title: 'Incoming transfer', type: 'income', category: 'other', amountFils: 25000000,
    }),
  ];
  const h = transactions({ language: 'en', state: { transactions: rows }, period: { mode: 'all' } });
  assert.equal(netSummary(h), undefined, 'one remaining ordinary result does not need a duplicate total');
  assert.deepEqual(Array.from(h.list.props.sections[0].data, row => row.id), ['purchase']);
  assert.equal(h.list.props.sections[0].totalFils, -12500, 'unknown ownership must not add income');
  const words = h.deps['@/lib/transfer-activity-copy'].transferActivityCopy('en');
  const notice = walk(h.tree).find(n => n.props?.testID === 'transactions-separated-transfers');
  assert.ok(notice);
  assert.ok(text(notice).includes(words.strip.listed(1)));
  assert.doesNotMatch(text(notice), /in the net/, 'an unknown-ownership transfer adds nothing to the net, so the strip does not claim it does');
  // Owner decision (Transfers grouped by person): a transfer kept out of the totals is asked about,
  // so the summary counts it with the one term every screen uses.
  assert.ok(text(notice).includes(words.strip.needsAnswer(1)), 'kept out of the totals until answered: it needs an answer');
  assert.equal(notice.props.accessibilityRole, 'button');
  assert.ok(notice.props.accessibilityLabel.includes(words.strip.listed(1)));
  assert.ok(style(notice).minHeight >= 44);
  const link = notice;
  link.props.onPress();
  assert.ok(h.events.some(event => event[0] === 'route' && event[1] === '/transfers'));
  assert.equal(walk(h.tree).find(n => n.props?.testID === 'transactions-unresolved-transfers'), undefined,
    'transfer review belongs under Accounts rather than the transaction summary');
});

for (const language of ['en', 'ar']) test(`${language}: every separated transfer still waiting is counted as needing an answer, a queued one too`, () => {
  const rows = [
    fixtureRow('purchase', { amountFils: 12500 }),
    fixtureRow('generic', { title: 'Incoming transfer', type: 'income', category: 'other', amountFils: 25000 }),
    fixtureRow('queued', { title: 'Outgoing transfer', category: 'other', amountFils: 40000 }),
  ];
  const h = createHarness({ language, state: { transactions: rows }, period: { mode: 'all' } });
  h.deps['react-native'].Keyboard = { dismiss() {} };
  h.deps['react-native'].SectionList = p => h.jsx('SectionList', { ...p, children: p.ListHeaderComponent });
  h.deps['@react-native-community/datetimepicker'] = { __esModule: true, default: 'DateTimePicker' };
  h.deps['@/lib/period'].periodRange = () => '';
  // The reconciler queues only a credible own-account match. Mark one row as
  // such a suggestion; the generic unknown is not queued but still waits for an answer.
  const ledger = h.deps['@/lib/ledger'];
  const real = ledger.transferReconciliationForState;
  ledger.transferReconciliationForState = state => {
    const result = real(state);
    result.byId.set('queued', { id: 'queued', status: 'likely-own', reason: 'amount-time', candidateIds: ['elsewhere'] });
    result.pendingIds.add('queued');
    return result;
  };
  const tree = h.local('@/app/transactions').default();
  const notice = walk(tree).find(n => n.props?.testID === 'transactions-separated-transfers');
  assert.ok(notice);
  const words = h.deps['@/lib/transfer-activity-copy'].transferActivityCopy(language);
  assert.ok(text(notice).includes(words.strip.listed(2)));
  assert.ok(text(notice).includes(words.strip.needsAnswer(2)), 'the queued record and the generic unknown both need an answer');
});

const fixtureRow = (id, overrides = {}) => ({
  id, title: 'Fixture shop', date: '2026-09-02', amountFils: 12500,
  type: 'expense', category: 'dining', accountId: 'enbd', source: 'sms', ...overrides,
});
const netSummary = h => walk(h.tree).find(n => n.props?.testID === 'transactions-net-total');
const sectionHeader = (h, section) => h.list.props.renderSectionHeader({ section });
const dayTotal = header => walk(header).find(n => n.props?.testID === 'transaction-day-total');

for (const language of ['en', 'ar']) {
  for (const largeText of [false, true]) {
    test(`${language}/${largeText}: one ordinary result has one amount, not two extra totals`, () => {
      const row = fixtureRow('only');
      const h = transactions({ language, largeText, params: { merchant: 'Fixture shop' }, state: { transactions: [row] } });
      assert.equal(netSummary(h), undefined);
      assert.equal(h.list.props.sections.length, 1);
      const header = sectionHeader(h, h.list.props.sections[0]);
      assert.equal(dayTotal(header), undefined);
      assert.ok(text(header).includes(h.format.friendlyDate(row.date, '2026-09-06')), 'date heading remains visible');
      assert.ok(labelled(h.tree, h.deps['@/lib/i18n'].t('clearAllFilters')), 'filter removal remains available');
      const renderedRow = h.list.props.renderItem({ item: row, index: 0 });
      const details = walk(renderedRow).find(n => n.props?.testID === 'transaction-details-link');
      assert.ok(details, 'actual transaction remains available');
      assert.match(text(details), /125|١٢٥/);
      assert.deepEqual(h.events, [], 'rendering never merges, deletes or writes transactions');
      assert.deepEqual(h.state.transactions, [row]);
    });
  }
  test(`${language}: a single excluded transfer still explains that its total is zero`, () => {
    const row = fixtureRow('transfer', { isTransfer: true });
    const h = transactions({ language, state: { transactions: [row] } });
    assert.ok(netSummary(h));
    assert.ok(walk(h.tree).some(n => n.props?.testID === 'transactions-exclusions'));
    assert.equal(h.list.props.sections[0].totalFils, 0);
    assert.equal(dayTotal(sectionHeader(h, h.list.props.sections[0])), undefined);
    assert.deepEqual(h.events, []);
  });
  test(`${language}: a single split result retains its selected-category subtotal`, () => {
    const row = fixtureRow('split', { amountFils: 12500, splits: [
      { category: 'dining', amountFils: 2500 }, { category: 'groceries', amountFils: 10000 },
    ] });
    const h = transactions({ language, params: { category: 'dining' }, state: { transactions: [row] } });
    assert.ok(netSummary(h));
    assert.equal(h.list.props.sections[0].totalFils, -2500, 'keep the exact partial amount, not the full purchase');
    assert.equal(dayTotal(sectionHeader(h, h.list.props.sections[0])), undefined);
    assert.deepEqual(h.events, []);
  });
  test(`${language}: one day with multiple transactions shows one combined total`, () => {
    const rows = [fixtureRow('one'), fixtureRow('two', { amountFils: 7500 })];
    const h = transactions({ language, state: { transactions: rows } });
    assert.ok(netSummary(h));
    assert.equal(h.list.props.sections[0].totalFils, -20000);
    assert.equal(dayTotal(sectionHeader(h, h.list.props.sections[0])), undefined);
    assert.equal(h.list.props.sections[0].data.length, 2);
  });
  test(`${language}: only a multi-entry day within multi-day results has a labelled subtotal`, () => {
    const rows = [fixtureRow('one'), fixtureRow('two'), fixtureRow('three', { date: '2026-09-01' })];
    const h = transactions({ language, state: { transactions: rows } });
    assert.ok(netSummary(h));
    for (const section of h.list.props.sections) {
      const total = dayTotal(sectionHeader(h, section));
      assert.equal(Boolean(total), section.data.length > 1);
      if (total) assert.ok(text(total).includes(h.deps['@/lib/i18n'].t('transactionDayTotal')));
    }
    assert.equal(h.list.props.sections.flatMap(s => s.data).length, 3);
    assert.deepEqual(h.events, []);
  });
  test(`${language}: empty results do not invent a zero transaction total`, () => {
    const h = transactions({ language, state: { transactions: [] } });
    assert.equal(netSummary(h), undefined);
    assert.equal(h.list.props.sections.length, 0);
    // An empty ledger says so (with ways to add one); "Nothing matches" is
    // only for a search or filter that narrowed a ledger with rows in it.
    const empty = text(h.list.props.ListEmptyComponent);
    assert.ok(empty.includes(language === 'ar' ? 'لا توجد عمليات بعد' : 'No transactions yet'), empty);
    assert.ok(!empty.includes(h.deps['@/lib/i18n'].t('nothingMatches')));
  });
}

for (const language of ['en', 'ar']) test(`${language}: the transfer strip says what a transfer with someone else adds to the net`, () => {
  const rows = [
    fixtureRow('purchase', { amountFils: 12500 }),
    fixtureRow('sent', { title: 'Outgoing transfer', category: 'other', amountFils: 40000,
      transferDecision: { version: 1, ownership: 'external', decidedAt: 1 } }),
  ];
  const h = transactions({ language, state: { transactions: rows }, period: { mode: 'all' } });
  const words = h.deps['@/lib/transfer-activity-copy'].transferActivityCopy(language);
  const strip = walk(h.tree).find(n => n.props?.testID === 'transactions-separated-transfers');
  assert.ok(strip);
  assert.ok(text(strip).includes(words.strip.listed(1)));
  assert.match(text(strip), language === 'en' ? /sent to others is in the net/ : /أُرسلت لآخرين ضمن الصافي/);
  assert.ok(/400/.test(text(strip)) && !/400\.00/.test(text(strip)), 'a whole amount shows no decimals');
  assert.ok(strip.props.accessibilityLabel.includes(words.viewAll));
});

for (const language of ['en', 'ar']) for (const largeText of [false, true]) {
  test(`${language}/${largeText}: the transfer strip stacks its open action under the text at large text`, () => {
    const rows = [fixtureRow('purchase', { amountFils: 12500 }),
      fixtureRow('sent', { title: 'Outgoing transfer', category: 'other', amountFils: 40000,
        transferDecision: { version: 1, ownership: 'external', decidedAt: 1 } })];
    const h = transactions({ language, largeText, state: { transactions: rows }, period: { mode: 'all' } });
    const strip = walk(h.tree).find(n => n.props?.testID === 'transactions-separated-transfers');
    assert.ok(strip);
    assert.equal(style(strip).flexDirection, largeText ? 'column' : 'row');
    assert.ok(style(strip).minHeight >= 44);
    if (largeText) assert.notEqual(style(strip).alignItems, 'center', 'stacked children align to the start, not centred');
  });
}
