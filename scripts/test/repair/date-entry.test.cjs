'use strict';
// Entering a date: one field everywhere, a calendar on phones, typed on the web,
// and no day that does not exist. Shipping components over explicit native stubs;
// the calendar itself is the phone's and is not drawn here.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const { createHarness, walk, text } = require('./reference-harness.cjs');

const root = path.resolve(__dirname, '../../..');
const plain = (value) => JSON.parse(JSON.stringify(value));
const byId = (tree, id) => walk(tree).find((node) => node.props?.testID === id);
const calendarIn = (tree) => walk(tree).find((node) => node.type === 'DateTimePicker');
const control = (tree, name) => walk(tree).find((node) => node.props?.onPress && name.test(node.props.accessibilityLabel ?? ''));
const typed = (tree, name) => walk(tree).find((node) => node.props?.onChangeText && name.test(node.props.accessibilityLabel ?? ''));
/** What the phone's calendar reports for a chosen day: that day at noon, local time. */
const chosen = (iso) => [{ type: 'set' }, new Date(`${iso}T12:00:00`)];
const day = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()]
  .map((part) => String(part).padStart(2, '0')).join('-');

/** Shipping components whose hooks keep their state from one draw to the next. */
function host({ platform = 'ios', language = 'en', theme, largeText = false } = {}) {
  const h = createHarness({ platform, language, theme, largeText });
  const states = [], refs = []; let state = 0, ref = 0;
  h.deps.react.useState = (initial) => {
    const at = state++;
    if (!(at in states)) states[at] = typeof initial === 'function' ? initial() : initial;
    return [states[at], (next) => { states[at] = typeof next === 'function' ? next(states[at]) : next; }];
  };
  h.deps.react.useRef = (initial) => refs[ref++] ??= { current: initial };
  h.deps['@react-native-community/datetimepicker'] = { __esModule: true, default: 'DateTimePicker' };
  h.deps['react-native'].Keyboard = { dismiss: () => h.events.push(['keyboard']) };
  h.deps['@/components/ui/text-field'] = { TextField: (props) => h.jsx('TextField', props) };
  const spoken = [];
  h.deps['@/hooks/use-announced-error'] = { useAnnouncedError: (message) => { if (message) spoken.push(message); } };
  const draw = (Component, props) => { state = 0; ref = 0; return Component(props); };
  return { ...h, draw, spoken, states };
}

function filterSheet(options) {
  const h = host(options);
  h.local('@/components/transaction-filter-sheet');
  const { createTransactionFilterIndex } = h.deps['@/lib/transaction-filter'];
  const row = (id, date) => ({ id, title: 'Cafe', type: 'expense', category: 'dining', amountFils: 1250, accountId: 'enbd', date, source: 'sms' });
  const applied = [];
  const filters = { type: null, accountId: null, categories: new Set(), datePreset: 'custom', dateFrom: null, dateTo: null, minFils: null, sort: 'newest' };
  const props = {
    initialFilters: { ...filters, ...options?.filters }, resetFilters: filters, accounts: h.state.accounts, hasUnassignedIncome: false,
    index: createTransactionFilterIndex([row('new', '2026-09-03'), row('old', '2026-02-10')], h.lang),
    options: { query: '', merchant: null, smsOnly: false, currentKey: '2026-09', period: { mode: 'month', key: '2026-09' },
      live: new Set(['enbd']), internal: new Set(), corroborating: new Set() },
    onClose() {}, onApply: (next) => applied.push(next),
  };
  const draw = () => h.draw(h.deps['@/components/transaction-filter-sheet'].TransactionFilterSheet, props);
  const show = (tree) => byId(tree.props.footer, 'transaction-filter-apply').props;
  return { ...h, draw, applied, show };
}

test('iPhone: Filters never hands the calendar a style only Android has', () => {
  // `display="calendar"` reaches the iPhone's own reader unchanged, and that reader stops the app.
  const h = filterSheet({ platform: 'ios' });
  control(h.draw(), /^From/).props.onPress();
  const calendar = calendarIn(h.draw());
  assert.ok(calendar, 'the calendar opens');
  assert.equal(calendar.props.display, 'inline');
});

test('Filters: a typed day that does not exist is refused in words and never applied', () => {
  const h = filterSheet({ platform: 'web' });
  typed(h.draw(), /^From/).props.onChangeText('2026-02-31');
  let tree = h.draw();
  assert.match(typed(tree, /^From/).props.errorText ?? '', /does not exist/);
  assert.equal(h.show(tree).disabled, true, 'results for a day that does not exist are not offered');
  typed(tree, /^From/).props.onChangeText('2026-02-28');
  tree = h.draw();
  assert.equal(typed(tree, /^From/).props.errorText, undefined);
  h.show(tree).onPress();
  assert.equal(h.applied[0].dateFrom, '2026-02-28');
});

test('Edit form: a typed day that does not exist is refused in words, and Save waits', () => {
  const h = host({ platform: 'web' });
  h.renderDetail();
  const { EntryDetailSheet } = h.deps['@/components/entry-detail-sheet'];
  const props = { transaction: h.state.transactions[1], onClose() {} };
  // The form is filled when an entry opens; effects do not run here, so fill it as they do.
  h.draw(EntryDetailSheet, props);
  Object.assign(h.states, { 0: true, 1: 'Talabat', 2: '620', 3: 'dining', 4: 'enbd', 5: '2026-09-03' });
  const save = (tree) => walk(tree.props.footer).find((node) => node.props?.label === 'Save changes' || node.props?.accessibilityLabel === 'Save changes').props;
  let tree = h.draw(EntryDetailSheet, props);
  assert.equal(Boolean(save(tree).disabled), false);
  for (const wrong of ['2026-02-31', '2026-13-01', '2025-02-29']) {
    typed(tree, /^Date/).props.onChangeText(wrong);
    tree = h.draw(EntryDetailSheet, props);
    assert.match(typed(tree, /^Date/).props.errorText ?? '', /does not exist/, wrong);
    assert.equal(save(tree).disabled, true, wrong);
  }
  typed(tree, /^Date/).props.onChangeText('2024-02-29');
  tree = h.draw(EntryDetailSheet, props);
  assert.equal(save(tree).disabled, false, 'a leap day is a day');
});

test('Bills: a day of the month outside 1 to 31 is refused in words, and Arabic digits are read', () => {
  // The new-reminder sheet: open, name, amount, then the typed day.
  const adder = (day, language = 'en') => {
    const h = createHarness({ language, states: { 7: true, 8: 'Etisalat', 9: '200.49', 10: day } });
    h.deps['@/components/ui/text-field'] = { TextField: (props) => h.jsx('TextField', props) };
    const sheet = walk(h.render('bills')).find((node) => node.type === 'Sheet');
    return { h, day: walk(sheet).find((node) => node.type === 'TextField' && node.props.placeholder === '1-31').props,
      save: walk(sheet).find((node) => /^(Save reminder|حفظ التذكير)$/.test(node.props?.accessibilityLabel ?? '')).props };
  };
  for (const wrong of ['45', '0', '12.5', 'x']) {
    const { day, save } = adder(wrong);
    assert.match(day.errorText ?? '', /1 to 31/, wrong);
    assert.equal(save.disabled, true, wrong);
  }
  const empty = adder('');
  assert.equal(empty.day.errorText, undefined, 'an empty field is not a mistake yet');
  assert.equal(empty.save.disabled, true);
  const arabic = adder('٣١', 'ar');
  assert.equal(arabic.day.errorText, undefined);
  arabic.save.onPress();
  assert.equal(arabic.h.events.find((event) => event[0] === 'addBill')[1].dueDay, 31);
});

test('Bill sheet: the edited due day has the same words and reads the same digits', () => {
  const form = (day) => {
    const h = createHarness({ states: { 1: true, 2: 'DEWA home', 3: '350', 4: day } });
    h.deps['@/components/ui/text-field'] = { TextField: (props) => h.jsx('TextField', props) };
    h.deps['@/components/ui/section-header'] = { SectionHeader: (props) => h.jsx('SectionHeader', props) };
    h.local('@/components/ui/layout');
    const { BillDetailSheet } = load(path.join(root, 'src/components/bill-detail-sheet.tsx'), h.deps);
    const sheet = BillDetailSheet({ onClose() {}, bill: { bill: h.state.bills[0], status: 'upcoming', daysLeft: 2, dueISO: '2026-09-08' } });
    return { h, day: walk(sheet).find((node) => node.type === 'TextField' && node.props.placeholder === '1-31').props,
      save: byId(sheet, 'bill-detail-save').props };
  };
  const wrong = form('32');
  assert.match(wrong.day.errorText ?? '', /1 to 31/);
  assert.equal(wrong.save.disabled, true);
  const right = form('۹');
  assert.equal(right.day.errorText, undefined);
  right.save.onPress();
  assert.equal(right.h.events.find((event) => event[0] === 'editBill')[2].dueDay, 9);
});

const entry = load(path.join(root, 'src/lib/date-entry.ts'));

test('a day must be on the calendar, in a year of four digits', () => {
  for (const real of ['2026-02-28', '2024-02-29', '2026-12-31', '1999-01-01']) assert.equal(entry.isRealISODate(real), true, real);
  for (const wrong of ['2026-02-29', '2026-02-31', '2026-04-31', '2026-13-01', '2026-00-10', '2026-01-00', '2026-1-1', '20260101', '', 'today', null, 20260101]) {
    assert.equal(entry.isRealISODate(wrong), false, String(wrong));
  }
  assert.equal(entry.isEnteredDate('0026-01-05'), false, 'a slip of the finger, not a date');
  assert.equal(entry.isEnteredDate('2026-01-05'), true);
});

test('typing: dashes appear, deleting works, and Arabic or Persian digits are read', () => {
  const type = (digits) => [...digits].reduce((value, digit) => entry.tidyTypedDate(value + digit), '');
  assert.equal(type('20260930'), '2026-09-30');
  assert.equal(type('٢٠٢٦٠٩٣٠'), '2026-09-30');
  assert.equal(entry.tidyTypedDate('۲۰۲۶-۰۹-۳۰'), '2026-09-30');
  assert.equal(entry.tidyTypedDate('2026/09/30'), '2026-09-30');
  assert.equal(entry.tidyTypedDate('\u200e2026-09-30 '), '2026-09-30', 'pasted with a direction mark');
  assert.equal(entry.tidyTypedDate('2026-09-3'), '2026-09-3');
  assert.equal(entry.tidyTypedDate('2026-'), '2026', 'backspace is not undone by a dash that comes back');
  assert.equal(entry.tidyTypedDate('30 Sep'), '30 Sep', 'anything else stays as typed, to be corrected');
});

test('a day of the month is 1 to 31 in any digits', () => {
  assert.deepEqual(['1', '31', ' 7 ', '٣١', '۹', '05'].map(entry.typedDayOfMonth), [1, 31, 7, 31, 9, 5]);
  assert.deepEqual(['', ' ', '0', '32', '-1', '2.5', 'x'].map(entry.typedDayOfMonth), Array(7).fill(null));
});

/** One field with a parent that keeps its value, as a form does. */
function field(options = {}) {
  const { value = '', ...props } = options.props ?? {};
  const h = host(options);
  h.local('@/components/ui/date-field');
  const form = { value };
  const draw = () => {
    const tree = h.draw(h.deps['@/components/ui/date-field'].DateField,
      { testID: 'date', label: 'Date', onChange: (next) => { form.value = next; }, ...props, value: form.value });
    return { tree, field: byId(tree, 'date'), calendar: calendarIn(tree) };
  };
  return { ...h, form, draw };
}

test('iPhone: the month opens on the day it marks, stays open, and closes with a second tap', () => {
  const h = field({ platform: 'ios', props: { untilToday: true } });
  assert.match(h.draw().field.props.accessibilityLabel, /^Date: Choose a date$/);
  assert.equal(h.draw().field.props.accessibilityState.expanded, false);
  h.draw().field.props.onPress();
  assert.equal(h.form.value, '2026-09-06', 'a tap on the marked day says nothing, so the field takes it when it opens');
  let now = h.draw();
  assert.equal(now.field.props.accessibilityState.expanded, true);
  assert.deepEqual([now.calendar.props.display, now.calendar.props.themeVariant], ['inline', 'light']);
  assert.match(now.calendar.props.locale, /^en/, 'in the language of the app, not of the phone');
  assert.equal(day(now.calendar.props.maximumDate), '2026-09-06');
  now.calendar.props.onChange(...chosen('2026-02-10'));
  now = h.draw();
  assert.equal(h.form.value, '2026-02-10');
  assert.match(now.field.props.accessibilityLabel, /10 Feb/);
  assert.ok(now.calendar, 'its month and year wheels report every day they pass, so it cannot close on a report');
  now.field.props.onPress();
  assert.equal(h.draw().calendar, undefined);
});

test('iPhone: with the form cleared behind it, the month goes with the date', () => {
  const h = field({ platform: 'ios', props: { value: '2026-02-10' } });
  h.draw().field.props.onPress();
  assert.ok(h.draw().calendar);
  h.form.value = '';
  assert.equal(h.draw().calendar, undefined);
});

test('Android: its own dialog, one steady handler, OK sets the day and Cancel changes nothing', () => {
  const h = field({ platform: 'android', props: { value: '2026-02-10', min: '2026-02-01' } });
  h.draw().field.props.onPress();
  assert.equal(h.form.value, '2026-02-10', 'nothing is taken before OK');
  const { calendar } = h.draw();
  assert.equal(calendar.props.display, 'calendar');
  assert.equal(calendar.props.locale, undefined);
  assert.equal(day(calendar.props.value), '2026-02-10');
  assert.equal(day(calendar.props.minimumDate), '2026-02-01');
  calendar.props.onChange({ type: 'dismissed' }, new Date('2026-02-20T12:00:00'));
  assert.equal(h.form.value, '2026-02-10');
  assert.equal(h.draw().calendar, undefined, 'a cancelled dialog is not opened again by the next draw');
  h.draw().field.props.onPress();
  h.draw().calendar.props.onChange(...chosen('2026-02-21'));
  assert.equal(h.form.value, '2026-02-21');
  assert.equal(h.draw().calendar, undefined);
});

test('Web: a date being typed is not a mistake yet; left unfinished or in the future it is said in words', () => {
  const h = field({ platform: 'web', props: { untilToday: true } });
  h.draw().field.props.onChangeText('202609');
  assert.equal(h.form.value, '2026-09');
  assert.equal(h.draw().field.props.errorText, undefined);
  h.draw().field.props.onBlur();
  assert.match(h.draw().field.props.errorText, /^Write the year, month and day/);
  h.draw().field.props.onFocus();
  h.draw().field.props.onChangeText('20260931');
  assert.match(h.draw().field.props.errorText, /does not exist/);
  h.draw().field.props.onChangeText('20260907');
  assert.match(h.draw().field.props.errorText, /today or an earlier day/);
  h.draw().field.props.onChangeText('20260906');
  assert.equal(h.draw().field.props.errorText, undefined);
});

function range(options = {}) {
  const h = host(options);
  h.local('@/components/ui/date-field');
  const form = { from: '', to: '', ...options.dates };
  const draw = () => {
    const tree = h.draw(h.deps['@/components/ui/date-field'].DateRangeFields, { testID: 'range', ...form,
      onChange: (side, next) => { form[side] = next; },
      labels: { from: { label: 'From', accessibilityLabel: 'From date' }, to: { label: 'To', accessibilityLabel: 'To date' } },
      emptyLabel: 'Any date', clear: { label: 'Clear dates', onPress: () => { form.from = ''; form.to = ''; } } });
    return { tree, from: byId(tree, 'range-from'), to: byId(tree, 'range-to'), calendar: calendarIn(tree),
      calendars: walk(tree).filter((node) => node.type === 'DateTimePicker').length, clear: control(tree, /^Clear dates$/) };
  };
  return { ...h, form, draw };
}

test('a range shows one calendar at a time, and To cannot come before From', () => {
  const h = range({ platform: 'ios', dates: { from: '2026-05-01', to: '2026-05-31' } });
  h.draw().from.props.onPress();
  assert.equal(h.draw().calendars, 1);
  assert.equal(h.draw().calendar.props.minimumDate, undefined, 'the first day can move anywhere');
  h.draw().to.props.onPress();
  const now = h.draw();
  assert.deepEqual([now.calendars, now.from.props.accessibilityState.expanded, now.to.props.accessibilityState.expanded], [1, false, true]);
  assert.equal(day(now.calendar.props.minimumDate), '2026-05-01');
});

for (const [language, words] of [['en', /end date is before the start date/], ['ar', /تاريخ النهاية قبل تاريخ البداية/]]) {
  test(`${language}: dates the wrong way round are said in words and announced, and opening To puts them right`, () => {
    const h = range({ platform: 'ios', language, dates: { from: '2026-08-01', to: '2026-05-31' } });
    assert.match(text(h.draw().tree), words);
    assert.match(h.spoken.at(-1), words, 'said aloud, not only shown in red');
    h.draw().to.props.onPress();
    assert.equal(h.form.to, '2026-08-01');
    assert.doesNotMatch(text(h.draw().tree), words);
  });
}

test('clearing a range closes its calendar and leaves nothing to clear', () => {
  const h = range({ platform: 'ios' });
  assert.equal(h.draw().clear, undefined);
  h.draw().from.props.onPress();
  assert.ok(h.draw().calendar);
  h.draw().clear.props.onPress();
  const now = h.draw();
  assert.deepEqual([h.form.from, h.form.to, now.calendar, now.clear], ['', '', undefined, undefined]);
});

test('Add on the web: a later day is refused in words, and Done waits for a real one', () => {
  const h = host({ platform: 'web' });
  h.local('@/components/entry-date-sheet');
  const picked = []; let closed = 0;
  const palette = h.deps['@/constants/theme'].BandColors?.light?.home ?? {};
  const draw = () => h.draw(h.deps['@/components/entry-date-sheet'].EntryDateSheet,
    { visible: true, value: picked.at(-1) ?? '2026-09-06', onSelect: (next) => picked.push(next), onClose: () => { closed++; }, palette });
  const done = (tree) => byId(tree.props.footer, 'date-picker-done').props;
  byId(draw(), 'date-picker-other').props.onChangeText('2026-09-07');
  assert.deepEqual(picked, [], 'tomorrow has not happened');
  assert.match(byId(draw(), 'date-picker-other').props.errorText, /today or an earlier day/);
  assert.equal(done(draw()).disabled, true);
  byId(draw(), 'date-picker-other').props.onChangeText('2025-12-31');
  assert.deepEqual(picked, ['2025-12-31']);
  assert.equal(done(draw()).disabled, false);
  assert.equal(closed, 0, 'typing a date does not shut the sheet');
  done(draw()).onPress();
  assert.equal(closed, 1);
});

test("the iPhone's month speaks the app's language in the phone's region, with Western digits", () => {
  const locale = load(path.join(root, 'src/lib/date-time-locale.ts'), { '@/lib/country-names': load(path.join(root, 'src/lib/country-names.ts')) });
  for (const [device, language, expected] of [
    [{ languageTag: 'en-AE', regionCode: 'AE' }, 'ar', 'ar_AE@calendar=gregorian;numbers=latn'],
    [{ languageTag: 'ar-SA', regionCode: 'SA' }, 'en', 'en_SA@calendar=gregorian;numbers=latn'],
    [{ languageTag: 'de-DE' }, 'en', 'en_DE@calendar=gregorian;numbers=latn'],
    [null, 'ar', 'ar@calendar=gregorian;numbers=latn'],
  ]) {
    locale.setDateTimeLocale(device);
    assert.equal(locale.systemCalendarLocale(language), expected);
  }
});

test('an error is spoken on iPhone when it appears, and only there', () => {
  for (const [platform, expected] of [['ios', [['Choose a day', { queue: true }]]], ['android', []], ['web', []]]) {
    const said = [];
    const { useAnnouncedError: announce } = load(path.join(root, 'src/hooks/use-announced-error.ts'), {
      react: { useEffect: (run) => run() },
      'react-native': { Platform: { OS: platform }, AccessibilityInfo: { announceForAccessibilityWithOptions: (...args) => said.push(args) } },
    });
    announce(undefined);
    announce('Choose a day');
    assert.deepEqual(plain(said), expected, platform);
  }
});

test('what opens below the edge of a sheet is brought into view, and nothing else moves', () => {
  const moves = [];
  const at = (top, height) => ({ measureInWindow: (done) => done(0, top, 390, height) });
  // The sheet's window is 100 to 700 on screen and has been scrolled by 50.
  const scroll = { getNativeScrollRef: () => at(100, 600), getInnerViewRef: () => at(50, 1200), scrollTo: (to) => moves.push(to) };
  const reveal = (sheet) => load(path.join(root, 'src/hooks/use-reveal-in-sheet.ts'), {
    react: { createContext: () => 'Sheet', useContext: () => sheet, useCallback: (run) => run },
    'react-native': {}, '@/constants/theme': { Spacing: { two: 8 } },
    '@/hooks/use-reduced-motion': { useReducedMotion: () => true },
  }).useRevealInSheet();
  reveal({ current: scroll })(at(500, 330));
  assert.deepEqual(plain(moves), [{ y: 188, animated: false }], 'just far enough, and without motion when motion is reduced');
  reveal({ current: scroll })(at(300, 330));
  reveal(null)(at(500, 330));
  reveal({ current: scroll })(null);
  assert.equal(moves.length, 1);
});

test('one calendar in the app: no screen opens its own or asks for a date as text', () => {
  const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((item) => item.isDirectory()
    ? files(path.join(dir, item.name)) : /\.tsx?$/.test(item.name) ? [path.join(dir, item.name)] : []);
  const using = (pattern) => files(path.join(root, 'src')).filter((file) => pattern.test(fs.readFileSync(file, 'utf8')))
    .map((file) => path.relative(root, file));
  assert.deepEqual(using(/@react-native-community\/datetimepicker/), ['src/components/ui/date-field.tsx']);
  assert.deepEqual(using(/placeholder=(?:"|\{')(?:YYYY|DD)/), ['src/components/ui/date-field.tsx']);
});
