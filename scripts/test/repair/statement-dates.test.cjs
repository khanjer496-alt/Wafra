'use strict';
// Bank statements: the day/month question is asked only about a file whose dates
// really read both ways, and no sentence points the wrong way. The shipping
// importer runs with its own state; the file picker, the import service and the
// ledger's queue are the boundaries.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const { walk, text } = require('./reference-harness.cjs');
const { createWorkflowHarness } = require('../workflows/workflow-harness.cjs');
const { parseStatementCsv, parseStatementLines } = require('../build/imports.js');

const root = path.resolve(__dirname, '../../..');
const contract = load(path.join(root, 'src/lib/cloud-import-contract.ts'));
const byId = (tree, id) => walk(tree).find((node) => node.props?.testID === id);
const words = (node) => text(node).replace(/\s+/g, ' ').trim();
const radios = (tree) => walk(tree).filter((node) => node.props?.accessibilityRole === 'radio');
const chosen = (tree) => radios(tree).filter((node) => node.props.accessibilityState?.checked).map((node) => words(node));
const button = (tree, label) => walk(tree).find((node) => node.props?.onPress && node.props.accessibilityLabel === label);
/** Whether `first` is drawn before `second`: what "below" and "above" are checked against. */
const before = (tree, first, second) => {
  const order = walk(tree);
  return order.indexOf(first) >= 0 && order.indexOf(first) < order.indexOf(second);
};
const POINTS = /\b(?:above|below)\b|أدناه|أعلاه|بالأسفل|بالأعلى|في الأسفل|في الأعلى/;

const file = (name, type = 'text/csv') => ({ uri: `file:///cache/${name}`, name, mimeType: type });
const pdf = (name) => file(name, 'application/pdf');
const refused = (code, detail) => new contract.CloudImportError(code, 422, detail);
let uploads = 0;
const read = (rows, more = {}) => ({ acceptedRows: rows, rejectedRows: 0, totalRows: rows, pages: 1, coverage: null,
  cardSignRowsSkipped: 0, alreadyProcessed: false, statementImportId: String(uploads += 1).padStart(32, '0'), ...more });
const unclear = () => refused('ambiguous_dates');
const locked = () => refused('pdf_password_required');

/**
 * The statement section with a person at it: `picks` are what the file picker
 * returns each time, `answers` what the import service says to each upload.
 */
function statements({ picks = [[file('June.csv')]], answers = [], filed = [], transactions = [], language = 'en', platform = 'ios', framed = true, preview } = {}) {
  const h = createWorkflowHarness({ platform, language,
    state: { privateMode: false, onboarded: true, ledgerMoney: { schemaVersion: 2, currency: 'USD', exponent: 2 }, country: 'US', transactions } });
  const d = h.deps;
  // The importer's own state is kept from one draw to the next; the buttons and
  // fields it draws start fresh, so a card that appears does not shift anything.
  const states = [], refs = [], effects = [], memos = [];
  let state = 0, ref = 0, effect = 0, memo = 0, voice = 0, due = [], inner = 0;
  const same = (deps, last) => !!deps && !!last && deps.every((value, index) => Object.is(value, last[index]));
  const runtime = d['react/jsx-runtime'];
  for (const name of ['jsx', 'jsxs']) {
    const make = runtime[name];
    runtime[name] = (type, props, key) => {
      if (typeof type !== 'function') return make(type, props, key);
      inner += 1;
      try { return make(type, props, key); } finally { inner -= 1; }
    };
  }
  d.react.useState = (initial) => {
    if (inner > 0) return [typeof initial === 'function' ? initial() : initial, () => {}];
    const at = state++;
    if (!(at in states)) states[at] = typeof initial === 'function' ? initial() : initial;
    return [states[at], (next) => { states[at] = typeof next === 'function' ? next(states[at]) : next; }];
  };
  d.react.useRef = (initial) => inner > 0 ? { current: initial } : (refs[ref++] ??= { current: initial });
  d.react.useEffect = (run, deps) => {
    if (inner > 0) return;
    const at = effect++, last = effects[at];
    if (same(deps, last?.deps)) return;
    due.push(() => { last?.undo?.(); effects[at] = { deps, undo: run() }; });
  };
  d.react.useMemo = (make, deps) => {
    if (inner > 0) return make();
    const at = memo++;
    if (!same(deps, memos[at]?.deps)) memos[at] = { deps, value: make() };
    return memos[at].value;
  };
  d.react.useCallback = (run, deps) => d.react.useMemo(() => run, deps);
  d['react-native'].AppState = { currentState: 'active', addEventListener: () => ({ remove() {} }) };
  const deleted = [], opened = [], sent = [], spoken = [], felt = [];
  d['expo-file-system'] = { File: class { constructor(uri) { this.uri = uri; } get exists() { return !deleted.includes(this.uri); } delete() { deleted.push(this.uri); } } };
  d['expo-document-picker'] = { getDocumentAsync: async () => { opened.push(true); return { canceled: false, assets: picks.shift() }; } };
  d['@/lib/haptics'] = { tapped() {}, committed: () => felt.push('committed'), failed: () => felt.push('failed') };
  // As the hook does it: each place that speaks says its words once, when they appear.
  const voices = [];
  d['@/hooks/use-announced-error'] = { useAnnouncedError: (message) => {
    if (inner > 0) return;
    const at = voice++;
    if (message && voices[at] !== message) spoken.push(message);
    voices[at] = message;
  } };
  d['@/lib/relay'] = { DEFAULT_RELAY_URL: 'https://example.invalid', RelayError: class extends Error {},
    getRelayConfig: async () => ({ baseUrl: 'https://example.invalid', adminToken: 'test-only' }), pairDevice: async () => { throw new Error('already connected'); } };
  const upload = async (entry) => {
    sent.push(entry);
    const next = answers.shift();
    if (next instanceof contract.CloudImportError) throw next;
    return next;
  };
  d['@/lib/cloud-import'] = { clearStatementPickerCache() {},
    getImportCapabilities: async () => ({ pdf: { enabled: true, accepts: ['application/pdf'], maxBytes: 5242880, maxPages: 100, maxRows: 200 },
      csv: { enabled: true, accepts: ['text/csv'], maxBytes: 1048576, maxRows: 200 } }),
    uploadCsvStatement: (_cfg, asset, _caps, _money, order, reread) => upload({ name: asset.name, uri: asset.uri, order, reread }),
    uploadPdfStatement: (_cfg, asset, _caps, _money, password, order, reread) => upload({ name: asset.name, uri: asset.uri, password, order, reread }) };
  d['@/lib/cloud-import-contract'] = contract;
  // What each filing of the queue puts in the ledger: the rows given, else none.
  d['@/lib/capture-executor'] = { createCaptureExecutor: () => ({ execute: async () => ({ kind: 'imported', source: 'relay',
    transactions: filed.shift() ?? 0, reviewAlerts: 0, moreQueued: false }) }) };
  h.local('@/lib/supplement-copy', 'src/lib/supplement-copy.ts');
  h.local('@/lib/statement-coverage', 'src/lib/statement-coverage.ts');
  h.local('@/lib/statement-batch', 'src/lib/statement-batch.ts');
  h.local('@/lib/statement-import-flow', 'src/lib/statement-import-flow.ts');
  Object.assign(d['@/lib/store'].useStore(), { getStateSnapshot: () => h.state, getStateGeneration: () => 1,
    ensureDurable: async () => {}, stageStatementCoverage() {}, recordUsageCounts() {} });
  const { SupplementImports } = load(path.join(root, 'src/components/supplement-imports.tsx'), d);
  const draw = () => {
    state = 0; ref = 0; effect = 0; memo = 0; voice = 0; due = [];
    const tree = SupplementImports({ preview, ...(framed ? { frame: (parts) => ({ type: 'Page', props: { children: [parts.band, parts.sheet] } }) } : {}) });
    for (const run of due) run();
    return tree;
  };
  /** Everything the last tap started, up to the page it leaves. */
  const settle = async () => {
    for (let turn = 0; turn < 20; turn += 1) { draw(); await new Promise((resolve) => setTimeout(resolve, 0)); }
    return draw();
  };
  const press = async (node) => {
    assert.ok(node, 'the control is on the page');
    assert.ok(!node.props.disabled, `${node.props.accessibilityLabel} can be pressed`);
    node.props.onPress();
    return settle();
  };
  return { copy: d['@/lib/supplement-copy'].SUPPLEMENT_COPY[language], sent, deleted, opened, spoken, felt, draw, settle, press,
    choose: async () => press(byId(await settle(), 'statement-choose')),
    type: (tree, value) => { walk(tree).find((node) => node.props?.onChangeText && node.props.secureTextEntry).props.onChangeText(value); return draw(); },
    close: () => { for (const entry of effects) entry?.undo?.(); } };
}
const rows = (tree) => walk(byId(tree, 'statement-file-results')).filter((node) => node.props?.accessible);
const lines = (tree) => rows(tree).map((node) => node.props.accessibilityLabel);
const line = (tree, name) => rows(tree).find((node) => node.props.accessibilityLabel.includes(name));

test('the import service: a file is refused for its dates only when no row can be read, and its own clear dates always win', () => {
  const csv = (days, order) => parseStatementCsv(['Date,Description,Debit,Credit', ...days.map((day, i) => `${day},SHOP ${i},1${i}.00,`)].join('\n'), 'USD', 200, order);
  const pdf = (days, order) => parseStatementLines(['Account statement', 'Date Description Amount', ...days.map((day, i) => `${day} SHOP NUMBER ${i} 1${i}.00 DR`)].join('\n'), 'USD', 1, order);
  for (const parse of [csv, pdf]) {
    const none = parse(['01/12/2026', '03/12/2026'], null);
    assert.equal(none.rows.length, 0);
    assert.equal(none.ambiguousDateRows, 2, 'every date reads both ways: this is the file to ask about');
    assert.deepEqual(parse(['01/12/2026', '03/12/2026'], 'day-first').rows.map((row) => row.date), ['2026-12-01', '2026-12-03']);
    assert.deepEqual(parse(['01/12/2026', '03/12/2026'], 'month-first').rows.map((row) => row.date), ['2026-01-12', '2026-03-12']);
    // One day above 12 settles the file, whatever the person would have said.
    for (const order of [null, 'day-first', 'month-first']) {
      assert.deepEqual(parse(['01/05/2026', '25/05/2026'], order).rows.map((row) => row.date), ['2026-05-01', '2026-05-25']);
    }
  }
});

test('nothing about the order of dates is asked before a file needs it', async () => {
  for (const framed of [true, false]) {
    const page = statements({ framed });
    const tree = await page.settle();
    assert.deepEqual(radios(tree).map(words), []);
    assert.doesNotMatch(words(tree), /could be either|both ways|Day \/ month|choose the order/i);
    page.close();
  }
  const clear = statements({ answers: [read(3)], filed: [3] });
  const tree = await clear.choose();
  assert.deepEqual(clear.sent.map((entry) => entry.order), [null], 'the file decides');
  assert.deepEqual(radios(tree).map(words), [], 'a clear file is never asked about');
  clear.close();
});

test('a file whose dates read both ways is asked about by name, and sent again with the answer', async () => {
  const page = statements({ answers: [unclear(), read(3)], filed: [3] });
  let tree = await page.choose();
  const card = byId(tree, 'statement-dates');
  assert.ok(card, 'the question');
  assert.match(words(card), /Which comes first: day or month\?/);
  assert.match(words(card), /June\.csv/);
  assert.match(words(card), /04\/09 in this file could be read both ways\. Choose the order your bank uses\./);
  assert.deepEqual(radios(card).map(words), ['Day / month 04/09 is 4 September', 'Month / day 04/09 is 9 April']);
  assert.deepEqual(chosen(card), [], 'no answer is suggested');
  assert.equal(button(card, 'Import').props.disabled, true, 'nothing is sent without one');
  assert.deepEqual(page.deleted, [], 'the file is kept for it');
  assert.deepEqual(page.felt, [], 'a question is not a failure');
  // The question is spoken on iPhone when it appears, and is a live region for TalkBack.
  assert.equal(page.spoken.length, 1, 'only the question: a file that waits for an answer is not a failure');
  assert.match(page.spoken[0], /Which comes first: day or month\?.*June\.csv/);
  assert.equal(card.props.accessibilityLiveRegion, 'polite');

  radios(card)[0].props.onPress();
  tree = page.draw();
  assert.deepEqual(chosen(byId(tree, 'statement-dates')), ['Day / month 04/09 is 4 September']);
  tree = await page.press(button(byId(tree, 'statement-dates'), 'Import'));
  assert.deepEqual(page.sent.map((entry) => [entry.uri, entry.order]), [['file:///cache/June.csv', null], ['file:///cache/June.csv', 'day-first']]);
  assert.equal(page.opened.length, 1, 'the file is not picked twice');
  assert.equal(byId(tree, 'statement-dates'), undefined);
  assert.deepEqual(page.deleted, ['file:///cache/June.csv'], 'and is deleted once read');
  assert.match(words(byId(tree, 'statement-result-summary')), /3 Added/i);
  page.close();
});

test('only the unclear file of a batch is asked about; the others are read, and the figures add up', async () => {
  const page = statements({ picks: [[file('May.csv'), file('June.csv'), file('July.csv')]],
    answers: [read(5), unclear(), read(4), read(3)], filed: [7, 2] });
  let tree = await page.choose();
  await page.press(button(tree, page.copy.showFiles.replace('{count}', '3')));
  tree = page.draw();
  assert.deepEqual(lines(tree), ['Read: May.csv. 5 rows read', 'Not imported: June.csv. Needs its date order (below)', 'Read: July.csv. 4 rows read']);
  assert.equal(byId(tree, 'statement-result-summary').props.accessibilityLabel, '7 added, 2 already in Wafra, 0 need review, 0 could not be read');
  radios(byId(tree, 'statement-dates'))[1].props.onPress();
  tree = await page.press(button(byId(page.draw(), 'statement-dates'), 'Import'));
  assert.deepEqual(page.sent.map((entry) => [entry.name, entry.order]), [['May.csv', null], ['June.csv', null], ['July.csv', null], ['June.csv', 'month-first']]);
  tree = await page.press(button(tree, page.copy.showFiles.replace('{count}', '3')));
  assert.deepEqual(lines(tree).sort(), ['Read: July.csv. 4 rows read', 'Read: June.csv. 3 rows read', 'Read: May.csv. 5 rows read']);
  assert.equal(byId(tree, 'statement-result-summary').props.accessibilityLabel, '9 added, 3 already in Wafra, 0 need review, 0 could not be read');
  page.close();
});

test('an answer belongs to its file: the next unclear file starts with no answer', async () => {
  const page = statements({ picks: [[file('Bank A.csv'), file('Bank B.csv')]], answers: [unclear(), unclear(), read(1), read(1)], filed: [1, 1] });
  let tree = await page.choose();
  assert.match(words(byId(tree, 'statement-dates')), /Bank A\.csv/);
  radios(byId(tree, 'statement-dates'))[0].props.onPress();
  tree = await page.press(button(byId(page.draw(), 'statement-dates'), 'Import'));
  const next = byId(tree, 'statement-dates');
  assert.match(words(next), /Bank B\.csv/);
  assert.deepEqual(chosen(next), []);
  assert.equal(button(next, 'Import').props.disabled, true);
  radios(next)[1].props.onPress();
  tree = await page.press(button(byId(page.draw(), 'statement-dates'), 'Import'));
  assert.deepEqual(page.sent.slice(2).map((entry) => [entry.name, entry.order]), [['Bank A.csv', 'day-first'], ['Bank B.csv', 'month-first']]);
  assert.equal(byId(tree, 'statement-dates'), undefined);
  page.close();
});

test('a locked PDF that opens but has unclear dates is asked for the order beside its password', async () => {
  const page = statements({ picks: [[pdf('June.pdf')]], answers: [locked(), unclear(), read(3)], filed: [3] });
  let tree = await page.choose();
  assert.deepEqual(radios(tree), [], 'only the password at first');
  tree = await page.press(button(page.type(tree, 'secret-1'), page.copy.passwordRetry));
  const card = byId(tree, 'statement-password');
  assert.match(words(card), /Which comes first: day or month\?/);
  assert.match(words(card), /Wafra uses it once, then forgets it/, 'why the password is asked again');
  assert.equal(radios(card).length, 2);
  tree = page.type(tree, 'secret-1');
  assert.equal(button(tree, page.copy.passwordRetry).props.disabled, true, 'not without the order');
  radios(byId(tree, 'statement-password'))[0].props.onPress();
  tree = await page.press(button(page.draw(), page.copy.passwordRetry));
  assert.deepEqual(page.sent.map((entry) => [entry.password, entry.order]), [[undefined, null], ['secret-1', null], ['secret-1', 'day-first']]);
  assert.equal(byId(tree, 'statement-password'), undefined);
  assert.deepEqual(page.deleted, ['file:///cache/June.pdf']);
  page.close();
});

test('a file read before in one order says so and can be read the same way, without pointing anywhere', async () => {
  const earlier = () => refused('statement_options_conflict', { statementImportId: 'a'.repeat(32), reason: 'options', previousDateOrder: 'day-first' });
  // The phone still holds that read's rows, so the file is not read afresh by itself.
  const page = statements({ transactions: [{ statementImportId: 'a'.repeat(32) }],
    answers: [earlier(), read(3, { alreadyProcessed: true, statementImportId: 'a'.repeat(32) })] });
  let tree = await page.choose();
  const card = byId(tree, 'statement-dates');
  assert.ok(card);
  assert.match(words(card), /read before with dates as Day \/ month, and those transactions are in Wafra\. To read it the same way, choose Day \/ month\./);
  assert.doesNotMatch(words(card), POINTS);
  radios(card)[0].props.onPress();
  tree = await page.press(button(byId(page.draw(), 'statement-dates'), 'Import'));
  assert.deepEqual(page.sent.map((entry) => [entry.order, entry.reread]), [[null, false], ['day-first', false]], 'nothing is read a second time under another order');
  assert.equal(byId(tree, 'statement-dates'), undefined);
  page.close();
});

test('dates an answer cannot settle end in a plain refusal, never in the same question again', async () => {
  const page = statements({ answers: [unclear(), unclear()] });
  let tree = await page.choose();
  radios(byId(tree, 'statement-dates'))[0].props.onPress();
  tree = await page.press(button(byId(page.draw(), 'statement-dates'), 'Import'));
  assert.equal(byId(tree, 'statement-dates'), undefined);
  assert.deepEqual(lines(tree), [`Not imported: June.csv. ${page.copy.errDates}`]);
  assert.deepEqual(page.deleted, ['file:///cache/June.csv']);
  assert.deepEqual(page.felt, ['failed']);
  // The card is gone and the reason is only a line of the results: iPhone says it, TalkBack reads it as a live line.
  assert.equal(page.spoken.at(-1), `Not imported: June.csv. ${page.copy.errDates}`);
  assert.equal(line(tree, 'June.csv').props.accessibilityLiveRegion, 'polite');
  page.close();
});

test('files that were not imported are said, those that were read, wait or were not sent are not', async () => {
  const page = statements({ picks: [[file('May.csv'), file('June.csv'), file('July.csv')]], answers: [read(3), refused('invalid_csv'), unclear()], filed: [3] });
  const tree = await page.choose();
  const failure = `Not imported: June.csv. ${page.copy.errInvalid}`;
  assert.deepEqual(page.spoken.filter((words) => words.startsWith('Not imported')), [failure]);
  assert.equal(line(tree, 'June.csv').props.accessibilityLiveRegion, 'polite');
  assert.notEqual(line(tree, 'July.csv').props.accessibilityLiveRegion, 'polite', 'its question is spoken instead');
  const said = page.spoken.length;
  await page.press(button(byId(tree, 'statement-dates'), 'Cancel'));
  assert.equal(page.spoken.length, said, 'Cancel is the person’s own choice');
  page.close();
});

test('Cancel sends nothing, deletes the copy, and its line stops pointing at a question that is gone', async () => {
  for (const [picks, answers, card] of [[[file('June.csv')], [unclear()], 'statement-dates'], [[pdf('June.pdf')], [locked()], 'statement-password']]) {
    const page = statements({ picks: [picks], answers });
    let tree = await page.choose();
    assert.match(lines(tree)[0], /\(below\)$/);
    tree = await page.press(button(byId(tree, card), 'Cancel'));
    assert.equal(page.sent.length, 1);
    assert.deepEqual(page.deleted, [picks[0].uri]);
    assert.equal(byId(tree, card), undefined);
    assert.deepEqual(lines(tree), [`Not imported: ${picks[0].name}. ${page.copy.fileNotTried}`]);
    page.close();
  }
});

test('the order can still be chosen before an import, inside “How it works”', async () => {
  const page = statements({ answers: [read(3)], filed: [3] });
  let tree = await page.settle();
  tree = await page.press(button(tree, page.copy.howItWorks));
  const details = byId(tree, 'statement-how-it-works');
  assert.match(words(byId(details, 'statement-date-note')), /asks you if none are clear/);
  assert.deepEqual(radios(details).map((node) => node.props.accessibilityLabel.split('.')[0]), ['Detect automatically', 'Day / month', 'Month / day']);
  assert.deepEqual(chosen(details), ['Detect automatically']);
  assert.equal(byId(tree, 'statement-date-order'), undefined);
  radios(details)[2].props.onPress();
  await page.choose();
  assert.deepEqual(page.sent.map((entry) => entry.order), ['month-first']);
  page.close();
});

test('an order chosen beforehand is said on the page, also once “How it works” is closed, until it is taken back', async () => {
  for (const [language, order, said] of [
    ['en', 2, 'Unclear dates are read as Month / day. Change this in “How it works”.'],
    ['ar', 1, 'تُقرأ التواريخ غير الواضحة بترتيب يوم / شهر. غيّر ذلك من «كيف يعمل».'],
  ]) {
    const page = statements({ language });
    let tree = await page.settle();
    tree = await page.press(button(tree, page.copy.howItWorks));
    tree = await page.press(radios(byId(tree, 'statement-how-it-works'))[order]);
    tree = await page.press(button(tree, page.copy.howItWorks));
    assert.equal(byId(tree, 'statement-how-it-works'), undefined, 'closed again');
    assert.equal(words(byId(tree, 'statement-date-order')).trim(), said);
    assert.ok(before(tree, byId(tree, 'statement-choose'), byId(tree, 'statement-date-order')), 'beside the way to choose a file');
    tree = await page.press(button(tree, page.copy.howItWorks));
    tree = await page.press(radios(byId(tree, 'statement-how-it-works'))[0]);
    assert.equal(byId(tree, 'statement-date-order'), undefined);
    page.close();
  }
});

test('what a sentence calls “below” is below it, and nothing else points', async () => {
  // The page as it opens, on its own and inside the import page: the way to choose a file stands above.
  for (const [language, platform, framed] of [['en', 'ios', true], ['en', 'android', false], ['ar', 'android', true], ['ar', 'ios', false]]) {
    const page = statements({ language, platform, framed });
    const tree = await page.settle();
    assert.ok(before(tree, byId(tree, 'statement-choose'), byId(tree, 'statement-download-hint')));
    assert.match(words(byId(tree, 'statement-download-hint')), language === 'en' ? /come back here and choose it/i : /عُد إلى هنا واختره/);
    assert.doesNotMatch(words(tree), POINTS);
    page.close();
  }
  for (const language of ['en', 'ar']) {
    for (const [picks, answers, card, line] of [[[file('June.csv')], [unclear()], 'statement-dates', 'fileDates'], [[pdf('June.pdf')], [locked()], 'statement-password', 'fileLocked']]) {
      const page = statements({ language, picks: [picks], answers });
      const tree = await page.choose();
      assert.match(page.copy[line], POINTS);
      assert.ok(lines(tree)[0].endsWith(page.copy[line]));
      assert.ok(before(tree, byId(tree, 'statement-file-results'), byId(tree, card)));
      page.close();
    }
    const stopped = statements({ language });
    const { batchStopped, fileNotTried } = stopped.copy;
    stopped.close();
    const page = statements({ language, preview: { status: batchStopped, files: [{ name: 'July.csv', ok: false, detail: fileNotTried }] } });
    const tree = page.draw();
    const status = walk(tree).find((node) => node.type === 'Text' && words(node) === batchStopped);
    assert.ok(before(tree, status, byId(tree, 'statement-file-results')));
    page.close();
  }
});

test('the import page: its hints name the paste box, which stands above them, without pointing below', () => {
  const i18n = load(path.join(root, 'src/lib/i18n.ts'));
  for (const language of ['en', 'ar']) {
    i18n.setLanguage(language);
    for (const key of ['pasteHint', 'pasteHintIos', 'pasteHintWeb', 'smsPermissionNeededBody']) assert.doesNotMatch(i18n.t(key), POINTS, `${language} ${key}`);
  }
  i18n.setLanguage('en');
  const screen = require('node:fs').readFileSync(path.join(root, 'src/app/import-sms.tsx'), 'utf8');
  assert.ok(screen.indexOf('testID="import-paste"') < screen.indexOf("'pasteHintIos'"), 'the box is drawn first');
});

test('Arabic: the question is asked in plain Arabic with Western digits', async () => {
  const page = statements({ language: 'ar', answers: [unclear()] });
  const card = byId(await page.choose(), 'statement-dates');
  assert.match(words(card), /أيهما أولاً: اليوم أم الشهر؟/);
  assert.match(words(card), /04\/09/);
  assert.deepEqual(radios(card).map(words), ['يوم / شهر 04/09 تعني 4 سبتمبر', 'شهر / يوم 04/09 تعني 9 أبريل']);
  assert.doesNotMatch(words(card), /[٠-٩]/);
  assert.match(page.copy.errOptionsConflictOrder, /عملياته/);
  page.close();
});
