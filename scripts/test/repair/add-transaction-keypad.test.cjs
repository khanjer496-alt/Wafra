'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createWorkflowHarness, walk } = require('../workflows/workflow-harness.cjs');

const byId = (tree, id) => walk(tree).find((node) => node.props?.testID === id);
const byType = (tree, type) => walk(tree).find((node) => node.type === type);
const amountField = (tree) => walk(tree).find((node) => node.props?.keyboardType === 'decimal-pad' &&
  typeof node.props.onChangeText === 'function');

function harness({ ledgerMoney = { schemaVersion: 2, currency: 'USD', exponent: 2 }, language = 'en', height = 844, fontScale = 1,
  accounts = [{ id: 'cash', name: 'Cash', kind: 'cash', openingFils: 0, color: '#997349' }] } = {}) {
  const h = createWorkflowHarness({ language, state: { ledgerMoney, reviewTray: { pending: [], tombstones: [], templateRules: [] },
    accounts } });
  h.deps['react-native'].useWindowDimensions = () => ({width: 320, height, fontScale, scale: 1});
  h.deps['react-native'].Keyboard = { dismiss() {} };
  const states = [], refs = []; let stateIndex = 0, refIndex = 0;
  h.deps.react.useState = (initial) => {
    const index = stateIndex++;
    if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial;
    return [states[index], (value) => { states[index] = typeof value === 'function' ? value(states[index]) : value; }];
  };
  h.deps.react.useRef = (initial) => refs[refIndex++] ??= { current: initial };
  h.deps['@/lib/haptics'].committed = () => {};
  h.deps['@/lib/review-promotion'] = { reviewTemplateRuleFor: () => null };
  h.deps['@/lib/universal-categorization'] = { suggestUniversalCategory: () => null };
  h.local('@/lib/review-alert-copy', 'src/lib/review-alert-copy.ts');
  h.local('@/components/universal-review-fields');
  // The category picker is a boundary here: tests choose through its onToggle.
  h.deps['@/components/ui/category-chips'] = { CategoryChips: 'CategoryChips' };
  const store = h.deps['@/lib/store'].useStore();
  store.getStateGeneration = () => 0;
  store.getStateSnapshot = () => h.state;
  store.addTransaction = (input, spec) => h.events.push(['add', input, spec]);
  const render = () => { stateIndex = 0; refIndex = 0; return h.renderScreen('add-transaction'); };
  const press = (...keys) => { for (const key of keys) byType(render(), 'AmountKeypad').props.onKey(key); return render(); };
  // A new entry starts with no category (no preselected Groceries), so a
  // test that saves picks one first, as a person must.
  const findChips = () => walk(render()).find((node) => node.type === 'CategoryChips');
  const pickCategory = (category = 'groceries') => {
    if (!findChips()) byId(render(), 'category-picker-trigger').props.onPress();
    const chips = findChips();
    assert.ok(chips, 'category picker');
    if (chips.props.selected == null) chips.props.onToggle(category);
  };
  const save = () => {
    pickCategory();
    const button = walk(render()).find((node) => node.props?.onPress &&
      node.props.accessibilityLabel === h.deps['@/lib/i18n'].t('saveTransaction'));
    assert.ok(button, 'save button');
    button.props.onPress();
  };
  return { ...h, render, press, save, store, pickCategory, findChips };
}

test('the keypad writes exact minor units for a two-decimal ledger', () => {
  const h = harness();
  const keypad = byType(h.render(), 'AmountKeypad');
  assert.ok(keypad, 'manual entry opens on the keypad');
  assert.equal(keypad.props.exponent, 2);
  h.press('1', '8', 'decimal', '5');
  const display = byType(h.render(), 'KeypadAmountDisplay');
  assert.equal(display.props.text, '18.5');
  assert.equal(display.props.currency, 'USD');
  assert.match(display.props.spokenLabel, /USD 18\.5/);
  h.save();
  const added = h.events.find((event) => event[0] === 'add');
  assert.ok(added, 'saved');
  assert.equal(added[1].amountFils, 1850);
  assert.equal(added[1].source, 'manual');
  assert.equal(added[1].type, 'expense');
});

for (const language of ['en', 'ar']) test(`keypad entry keeps the live amount beside the keys in ${language}`, () => {
  const h = harness({language});
  h.press('3', '5', 'decimal', '5');
  const tree = h.render();
  const entry = byId(tree, 'manual-amount-keypad');
  assert.ok(entry, 'amount and keypad share the final entry section');
  const display = byType(entry, 'KeypadAmountDisplay');
  assert.ok(display, 'the live amount is in the keypad section');
  assert.equal(display.props.text, '35.5');
  assert.ok(byType(entry, 'AmountKeypad'), 'the keys are beside their display');
  assert.equal(walk(tree).filter(node => node.type === 'KeypadAmountDisplay').length, 1);
  byType(entry, 'AmountKeypad').props.onKey('backspace');
  assert.equal(byType(byId(h.render(), 'manual-amount-keypad'), 'KeypadAmountDisplay').props.text, '35.');
});

for (const language of ['en', 'ar']) test(`smallest screen at maximum text keeps one live amount in the Save footer in ${language}`, () => {
  const h = harness({language, height: 568, fontScale: 3.1});
  h.press('3', '5', 'decimal', '5', '0');
  const tree = h.render();
  const footer = byType(tree, 'BandScaffold').props.footer;
  assert.equal(byType(footer, 'KeypadAmountDisplay')?.props.text, '35.50');
  assert.equal(walk(tree).filter(node => node.type === 'KeypadAmountDisplay').length, 1);
  assert.ok(byType(byId(tree, 'manual-amount-keypad'), 'AmountKeypad'));
  byId(tree, 'amount-mode-toggle').props.onPress();
  assert.equal(byType(byType(h.render(), 'BandScaffold').props.footer, 'KeypadAmountDisplay'), undefined);
});

for (const language of ['en', 'ar']) test(`pinned validation stays in the scrollable keypad section and clears after a digit in ${language}`, () => {
  const h = harness({language, height: 568, fontScale: 3.1});
  h.save();
  const tree = h.render();
  const footer = byType(tree, 'BandScaffold').props.footer;
  assert.equal(byType(footer, 'KeypadAmountDisplay').props.errorText, undefined);
  assert.equal(byType(footer, 'KeypadAmountDisplay').props.invalid, true);
  assert.ok(byId(byId(tree, 'manual-amount-keypad'), 'keypad-amount-error'));
  assert.equal(byId(footer, 'keypad-amount-error'), undefined);
  const next = h.press('7');
  assert.equal(byId(next, 'keypad-amount-error'), undefined);
  assert.equal(byType(next, 'KeypadAmountDisplay').props.invalid, false);
});

test('a whole-unit ledger has no decimal key and saves whole units', () => {
  const h = harness({ ledgerMoney: { schemaVersion: 2, currency: 'JPY', exponent: 0 } });
  assert.equal(byType(h.render(), 'AmountKeypad').props.exponent, 0);
  h.press('1', 'decimal', '5', '0', '0');
  h.save();
  assert.equal(h.events.find((event) => event[0] === 'add')[1].amountFils, 1500);
});

test('a three-decimal ledger keeps all three decimals', () => {
  const h = harness({ ledgerMoney: { schemaVersion: 2, currency: 'KWD', exponent: 3 } });
  h.press('2', 'decimal', '1', '2', '5', '9');
  h.save();
  assert.equal(h.events.find((event) => event[0] === 'add')[1].amountFils, 2125);
});

/** The Save button as it stands on the page: pressed again before the page has closed, it is still this one. */
const saveButton = (h) => walk(h.render()).find((node) => node.props?.onPress &&
  node.props.accessibilityLabel === h.deps['@/lib/i18n'].t('saveTransaction'));

test('a double press on Save writes one payment', () => {
  const h = harness();
  h.press('1', '2');
  h.pickCategory();
  const button = saveButton(h);
  button.props.onPress();
  button.props.onPress();
  saveButton(h).props.onPress();
  assert.equal(h.events.filter((event) => event[0] === 'add').length, 1);
  assert.equal(h.events.filter((event) => event[0] === 'back').length, 1, 'and closes one page');
});

test('without an exchange rate nothing is written and Save stays alive; with one a double press writes one payment', async () => {
  const rates = require('../build/fx-rates.js');
  rates.clearReferenceQuoteCache();
  const h = harness();
  h.state.privateMode = true; // Asks no server, so the first press finds no rate.
  h.render();
  walk(h.render()).find((node) => node.props?.title === h.deps['@/lib/i18n'].t('spendCurrencyTitle') && node.props.onSelect).props.onSelect('EUR');
  h.press('1', '0');
  h.pickCategory();
  saveButton(h).props.onPress();
  assert.equal(h.events.some((event) => event[0] === 'add'), false);
  const today = new Date().toISOString().slice(0, 10);
  rates.rememberReferenceQuote(today, { base: 'EUR', quote: 'USD', rate: 1.1, date: today });
  h.state.privateMode = false; // The rate comes through a promise now, already known: still no request.
  const button = saveButton(h);
  button.props.onPress();
  button.props.onPress();
  await new Promise((done) => setImmediate(done));
  rates.clearReferenceQuoteCache();
  const added = h.events.filter((event) => event[0] === 'add');
  assert.equal(added.length, 1);
  assert.deepEqual([added[0][1].amountFils, added[0][1].originalCurrency], [1100, 'EUR']);
});

test('an empty keypad does not save and marks the amount invalid', () => {
  const h = harness();
  h.save();
  assert.equal(h.events.some((event) => event[0] === 'add'), false);
  const display = byType(h.render(), 'KeypadAmountDisplay');
  assert.equal(display.props.invalid, true);
  assert.ok(display.props.errorText);
  assert.ok(display.props.ref && 'current' in display.props.ref,
    'the display takes the amount ref, so focusing the first invalid field reaches it');
});

test('the system keyboard stays one tap away and keeps the typed value', () => {
  const h = harness();
  h.press('4', '2');
  byId(h.render(), 'amount-mode-toggle').props.onPress();
  const tree = h.render();
  assert.equal(byType(tree, 'AmountKeypad'), undefined, 'keypad hidden while typing');
  const field = amountField(tree);
  assert.ok(field, 'typed amount field');
  assert.equal(field.props.value, '42');
  field.props.onChangeText('42.75');
  h.save();
  assert.equal(h.events.find((event) => event[0] === 'add')[1].amountFils, 4275);
});

test('switching back to the keypad carries the typed amount exactly', () => {
  const h = harness();
  byId(h.render(), 'amount-mode-toggle').props.onPress();
  amountField(h.render()).props.onChangeText('7.5');
  byId(h.render(), 'amount-mode-toggle').props.onPress();
  assert.equal(byType(h.render(), 'KeypadAmountDisplay').props.text, '7.5');
  h.save();
  assert.equal(h.events.find((event) => event[0] === 'add')[1].amountFils, 750);
});

test('category, date and account share one chip row; date offers the last four days in one tap', () => {
  const h = harness();
  const tree = h.render();
  const row = byId(tree, 'add-detail-chips');
  assert.ok(row);
  for (const id of ['category-picker-trigger', 'date-picker-trigger', 'account-picker-trigger']) {
    assert.ok(walk(row).some((node) => node.props?.testID === id), id);
  }
  byId(tree, 'date-picker-trigger').props.onPress();
  const sheet = byId(h.render(), 'date-picker-sheet');
  assert.ok(sheet, 'date sheet open');
  const days = walk(sheet).filter((node) => typeof node.props?.accessibilityState?.selected === 'boolean' && node.props.onPress);
  assert.deepEqual(days.map((node) => [node.props.accessibilityLabel, node.props.accessibilityState.selected]),
    [['Today', true], ['Yesterday', false], ['2 days ago', false], ['3 days ago', false]]);
  days[1].props.onPress();
  assert.equal(byId(h.render(), 'date-picker-sheet'), undefined, 'one tap answers and closes');
  h.press('5');
  h.save();
  const added = h.events.find((event) => event[0] === 'add')[1];
  const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
  assert.equal(added.date, yesterday.toISOString().slice(0, 10));
});

test('an entry can be filed on any earlier day, and the calendar stops at today', () => {
  const h = harness();
  const today = new Date().toISOString().slice(0, 10);
  byId(h.render(), 'date-picker-trigger').props.onPress();
  byId(h.render(), 'date-picker-other').props.onPress();
  const calendar = byType(h.render(), 'DateTimePicker');
  assert.ok(calendar, 'the calendar opens');
  assert.equal(calendar.props.maximumDate.toISOString().slice(0, 10), today);
  calendar.props.onChange({ type: 'set' }, new Date('2024-02-29T12:00:00'));
  const tree = h.render();
  assert.equal(byId(tree, 'date-picker-sheet'), undefined, 'the dialog already asked for OK');
  assert.match(byId(tree, 'date-picker-trigger').props.accessibilityLabel, /29 Feb 2024/);
  h.press('5');
  h.save();
  assert.equal(h.events.find((event) => event[0] === 'add')[1].date, '2024-02-29');
});

test('cancelling the calendar keeps the day the entry had', () => {
  const h = harness();
  byId(h.render(), 'date-picker-trigger').props.onPress();
  byId(h.render(), 'date-picker-other').props.onPress();
  byType(h.render(), 'DateTimePicker').props.onChange({ type: 'dismissed' }, new Date('2024-02-29T12:00:00'));
  const tree = h.render();
  assert.equal(byType(tree, 'DateTimePicker'), undefined);
  assert.ok(byId(tree, 'date-picker-sheet'), 'the quick days are still there');
  assert.match(byId(tree, 'date-picker-trigger').props.accessibilityLabel, /Today/);
});

test('the Add form offers no Transfer type', () => {
  const h = harness();
  const labels = walk(h.render()).filter((node) => node.props?.accessibilityRole === 'tab')
    .map((node) => node.props.accessibilityLabel);
  assert.equal(labels.length, 2);
});

test('saving does not reorder suggested categories while Add is closing; a new entry uses the saved history', () => {
  const h = harness();
  const date = new Date().toISOString().slice(0, 10);
  const row = (id, category) => ({ id, category, date, type: 'expense', amountFils: 999, accountId: 'cash' });
  h.state.transactions = [row('entertainment-2', 'entertainment'), row('entertainment-1', 'entertainment'), row('groceries-1', 'groceries')];
  const suggestions = (tree) => walk(byId(tree, 'suggested-categories'))
    .map((node) => node.props?.testID).filter((id) => id?.startsWith('suggested-category-'));
  const originalOrder = suggestions(h.render());
  assert.deepEqual(originalOrder, ['suggested-category-entertainment', 'suggested-category-groceries']);
  h.store.addTransaction = (input) => {
    h.state.transactions = [{ ...input, id: 'saved-groceries' }, ...h.state.transactions];
  };
  h.press('2', '2');
  h.save();
  assert.ok(h.events.some((event) => event[0] === 'back'), 'save closes the entry');
  assert.deepEqual(suggestions(h.render()), originalOrder,
    'the mounted entry must not reorder native chip children in the same batch as navigation removal');
  const next = harness();
  next.state.transactions = h.state.transactions;
  assert.deepEqual(suggestions(next.render()), ['suggested-category-groceries', 'suggested-category-entertainment'],
    'the next entry ranks categories from the updated ledger');
});

test('an entry mounted during cold hydration takes its suggestion history from the loaded ledger', () => {
  const h = harness();
  h.state.hydrated = false;
  h.state.transactions = [];
  assert.equal(byId(h.render(), 'suggested-categories'), undefined);
  h.state.hydrated = true;
  h.state.transactions = [{ id: 'loaded', type: 'expense', category: 'entertainment',
    date: new Date().toISOString().slice(0, 10), amountFils: 999, accountId: 'cash' }];
  assert.ok(byId(h.render(), 'suggested-category-entertainment'));
});

test('a new entry starts with no category and asks for one before saving', () => {
  const h = harness();
  // Save moves focus to the first invalid group; the native focus bridge is a boundary here.
  h.deps['react-native'] = { ...h.deps['react-native'], findNodeHandle: () => null,
    AccessibilityInfo: { ...(h.deps['react-native'].AccessibilityInfo ?? {}), setAccessibilityFocus: () => {} } };
  byId(h.render(), 'category-picker-trigger').props.onPress();
  assert.equal(h.findChips().props.selected, null, 'no category is preselected');
  h.press('5');
  const button = walk(h.render()).find((node) => node.props?.onPress &&
    node.props.accessibilityLabel === h.deps['@/lib/i18n'].t('saveTransaction'));
  button.props.onPress();
  assert.equal(h.events.find((event) => event[0] === 'add'), undefined, 'nothing is saved without a category');
});

// #266: a hand-entered transaction is not an alert. The manual account chip,
// its hint and its validation line use manual-entry copy; Review keeps the
// alert wording (pinned in launch-f10-f11-ui.test.cjs).
for (const language of ['en', 'ar']) {
  test(`${language}: manual entry never asks which account "this alert" belongs to`, () => {
    const alertWords = (h) => h.deps['@/lib/i18n'].t('reviewAlertChooseAccount');
    const manualWords = (h) => h.deps['@/lib/motion-android-copy'].motionAndroidCopy(language).manualEntryChooseAccount;
    const mentionsAlert = (tree, words) => walk(tree).some((node) => node.props?.accessibilityHint === words ||
      node.props?.accessibilityLabel === words || (typeof node.props?.children === 'string' && node.props.children === words) ||
      (Array.isArray(node.props?.children) && node.props.children.includes(words)));

    const withAccount = harness({ language });
    const tree = withAccount.render();
    const trigger = byId(tree, 'account-picker-trigger');
    assert.equal(trigger.props.accessibilityHint, manualWords(withAccount));
    assert.equal(mentionsAlert(tree, alertWords(withAccount)), false);

    // No account yet: Save shows the validation line under the chips.
    const empty = harness({ language, accounts: [] });
    empty.deps['react-native'] = { ...empty.deps['react-native'], findNodeHandle: () => null,
      AccessibilityInfo: { ...(empty.deps['react-native'].AccessibilityInfo ?? {}), setAccessibilityFocus: () => {} } };
    empty.press('5');
    empty.pickCategory();
    walk(empty.render()).find((node) => node.props?.onPress &&
      node.props.accessibilityLabel === empty.deps['@/lib/i18n'].t('saveTransaction')).props.onPress();
    const invalid = empty.render();
    assert.ok(mentionsAlert(invalid, manualWords(empty)), 'the manual validation line is shown');
    assert.equal(mentionsAlert(invalid, alertWords(empty)), false);
    assert.equal(empty.events.find((event) => event[0] === 'add'), undefined);
  });
}

// Expense / Income is a switch the person can tap again or change their mind
// on. Doing so replaced the category they had chosen with Groceries or Salary.
const tapType = (h, type) => byId(h.render(), `add-type-${type}`).props.onPress();
const chooseCategory = (h, category) => {
  byId(h.render(), 'category-picker-trigger').props.onPress();
  h.findChips().props.onToggle(category);
};
const chosenCategory = (h) => {
  byId(h.render(), 'category-picker-trigger').props.onPress();
  return h.findChips().props.selected;
};

test('tapping Expense or Income again keeps the chosen category', () => {
  const h = harness();
  chooseCategory(h, 'dining');
  tapType(h, 'expense');
  assert.equal(chosenCategory(h), 'dining', 'a second tap on Expense changes nothing');
  h.press('9');
  h.save();
  assert.equal(h.events.find((event) => event[0] === 'add')[1].category, 'dining');

  const income = harness();
  tapType(income, 'income');
  chooseCategory(income, 'business');
  tapType(income, 'income');
  assert.equal(chosenCategory(income), 'business', 'a second tap on Income changes nothing');
});

test('switching type and coming back finds the category chosen on each side', () => {
  const h = harness();
  chooseCategory(h, 'dining');
  tapType(h, 'income');
  assert.equal(chosenCategory(h), 'salary', 'the first visit to Income still suggests Salary');
  chooseCategory(h, 'business');
  tapType(h, 'expense');
  assert.equal(chosenCategory(h), 'dining');
  tapType(h, 'income');
  assert.equal(chosenCategory(h), 'business');
});

test('coming back to Expense with nothing chosen asks for a category, never saves Groceries', () => {
  const h = harness();
  tapType(h, 'income');
  tapType(h, 'expense');
  assert.equal(chosenCategory(h), null, 'nobody chose Groceries');
});
