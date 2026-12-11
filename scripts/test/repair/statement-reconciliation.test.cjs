'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const { createWorkflowHarness, walk, text } = require('../workflows/workflow-harness.cjs');
const { compareStatements } = load(path.resolve(__dirname, '../../../src/lib/statement-reconciliation.ts'));

const account = { id: 'card', name: 'Everyday', kind: 'card', cardType: 'credit',
  bankName: 'ADCB', last4: '1234', openingFils: 0, color: '#123456' };
const facts = { date: '2026-08-13', amountFils: 2500, type: 'expense' };
const claim = (over = {}) => ({ importId: 'a'.repeat(32), rowIndex: 0, ...facts, ...over });
const row = (id, changes = {}) => ({ id, ...facts, source: 'sms', accountId: account.id,
  title: 'Cafe', category: 'dining', ...changes });
const primary = (offset, changes = {}) => row('file' + offset, { captureSource: 'csv',
  statementImportId: 'b'.repeat(32), statementRowIndex: offset, ...changes });

test('links require stored occurrence evidence and repeated amounts cannot erase separate purchases', () => {
  const rows = [row('sms'), primary(0), primary(1), row('manual', { source: 'manual' }),
    row('linked', { statementOccurrences: [claim(), claim({ importId: 'c'.repeat(32) })] })];
  const copy = structuredClone(rows);
  const groups = compareStatements(rows, [account]);
  assert.deepEqual(Array.from(groups.imported, item => item.transaction.id), ['file0', 'file1']);
  assert.deepEqual(Array.from(groups.matched, item => item.transaction.id), ['linked']);
  assert.equal(groups.check.length, 0);
  assert.deepEqual(rows, copy);
  assert.equal(compareStatements([row('equal-looking')], [account]).matched.length, 0);
});

test('a real import links one SMS, imports an identical second purchase, then replays safely', () => {
  const { buildImportPlan } = require('../build/import-plan');
  const { materializeImportBatch, applyMaterializedImportBatch } = require('../build/ledger-import');
  const noon = Date.parse('2026-08-13T12:00:00Z');
  const state = { hydrated: true, privateMode: true,
    ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 },
    accounts: [account], transactions: [row('live', { title: 'CAFE', ts: noon,
      smsKey: 's' + noon + '-2500', captureInstrument: { kind: 'credit', last4: '1234', bankIdentity: 'adcb' } })],
    budgets: [], bills: [], goals: [], cardDues: [], accountHints: {}, merchantOverrides: {}, billAliases: {},
    lastScanTs: 0, parserVersion: 0 };
  const source = { ...facts, kind: 'transaction', currency: 'AED', merchant: 'CAFE',
    dueDay: null, minDueFils: null, card: { kind: 'credit', last4: '1234' }, reference: null, transferHint: false,
    snapshotFils: null, snapshotKind: null, categoryGuess: 'dining', categoryDeliberate: true,
    captureSource: 'pdf', smsTs: noon, statementImportId: 'a'.repeat(32), statementRowIndex: 0, bankHint: 'ADCB' };
  let serial = 0;
  const apply = (before, records) => {
    const plan = buildImportPlan(records, before, 0, new Date('2026-10-01T12:00:00Z'));
    return applyMaterializedImportBatch(before,
      materializeImportBatch(plan.batch, before, prefix => prefix + ++serial));
  };
  const first = apply(state, [source]);
  const second = { ...source, statementRowIndex: 1, smsTs: noon - 121000 };
  const both = apply(first, [second]);
  const replay = apply(both, [source, second]);
  const groups = compareStatements(replay.transactions, replay.accounts);
  assert.equal(replay.transactions.length, 2);
  assert.equal(groups.matched.length, 1);
  assert.equal(groups.matched[0].transaction.id, 'live');
  assert.equal(groups.imported.length, 1);
  assert.equal(groups.check.length, 0);
});

test('amount, direction, posting date, missing account and older or malformed references stay distinct', () => {
  for (const [issue, link] of [['money', claim({ amountFils: 2501 })], ['money', claim({ type: 'income' })],
    ['date', claim({ date: '2026-08-15' })], ['incomplete', { importId: 'c'.repeat(32), rowIndex: 1 }],
    ['incomplete', claim({ date: '2026-02-30' })], ['incomplete', claim({ rowIndex: 200 })],
    ['incomplete', claim({ importId: 'bad' })]]) {
    const result = compareStatements([row('live', { statementOccurrences: [link] })], [account]);
    assert.equal(result.check[0].issue, issue);
    assert.equal(result.matched.length, 0);
    if (issue !== 'incomplete') assert.equal(result.check[0].comparison.amountFils, link.amountFils);
  }
  assert.equal(compareStatements([primary(0)], []).check[0].issue, 'account');
});

test('a link reused by another row and two offsets on one row both need checking', () => {
  const collision = compareStatements([primary(0), row('sms', { statementOccurrences: [claim({ importId: 'b'.repeat(32) })] })], [account]);
  assert.deepEqual(Array.from(collision.check, item => item.issue), ['shared', 'shared']);
  assert.equal(collision.matched.length + collision.imported.length, 0);
  const repeated = row('bad', { statementOccurrences: [claim({ amountFils: 2300 }), claim({ rowIndex: 1 })] });
  const conflict = compareStatements([repeated], [account]).check[0];
  assert.equal(conflict.issue, 'shared');
  assert.equal(conflict.comparison, undefined);
});

for (const language of ['en', 'ar']) {
  test(language + ' statement comparisons show differences, open entry details, paginate and reach Review', () => {
    const pending = [{ channel: 'pdf', expiresAt: Date.now() + 86_400_000 }];
    const transactions = [row('changed', { title: 'STORE 4444111122223333', statementOccurrences: [claim({ amountFils: 7600 })] }),
      ...Array.from({ length: 7 }, (_, i) => primary(i))];
    const h = createWorkflowHarness({ language, platform: 'ios', largeText: true,
      state: { privateMode: false, accounts: [account], transactions, reviewTray: { pending } } });
    const states = [];
    let n = 0;
    h.deps.react.useState = initial => {
      const i = n++;
      if (!(i in states)) states[i] = initial;
      return [states[i], value => { states[i] = value; }];
    };
    const { StatementReconciliation } = h.local('@/components/statement-reconciliation');
    const render = (sentToReview = false) => { n = 0; return StatementReconciliation({ sentToReview }); };
    const byId = (tree, id) => walk(tree).find(node => node.props?.testID === id);
    const rows = tree => walk(tree).filter(node => node.props?.testID === 'statement-entry');
    const initial = render();
    assert.equal(rows(initial).length, 0);
    assert.match(text(initial), language === 'ar' ? /مقارنة العمليات المحفوظة/ : /Compare saved entries/);
    byId(initial, 'statement-open-review').props.onPress();
    assert.deepEqual(h.events.at(-1), ['route', '/review-alerts']);
    byId(initial, 'statement-check').props.onPress();
    const detail = rows(render())[0];
    assert.doesNotMatch(detail.props.accessibilityLabel, /4444111122223333|aaaaaaaaa/);
    assert.match(detail.props.accessibilityLabel, /Everyday/);
    assert.match(detail.props.accessibilityLabel, language === 'ar' ? /يختلف المبلغ/ : /amount or direction differs/);
    detail.props.onPress();
    const opened = walk(render()).find(node => node.props?.name === 'EntryDetailSheet');
    assert.equal(opened.props.transaction.id, 'changed');
    opened.props.onClose();
    byId(render(), 'statement-imported').props.onPress();
    const page = render();
    assert.equal(rows(page).length, 5);
    walk(page).find(node => node.props?.accessibilityLabel === (language === 'ar' ? 'التالي' : 'Next')).props.onPress();
    assert.equal(rows(render()).length, 2);
    h.state.transactions = [];
    h.state.reviewTray = { pending: [{ channel: 'inbox', expiresAt: Date.now() + 86_400_000 }] };
    assert.equal(render(), null);
    assert.equal(render(true), null);
    h.state.reviewTray.pending[0].channel = 'shortcut';
    assert.ok(byId(render(true), 'statement-open-review'));
  });
}

test('comparison belongs to the unlocked statement screen, outside setup and upload consent', () => {
  const h = createWorkflowHarness({ platform: 'ios', state: { privateMode: false, country: 'AE',
    accounts: [account], transactions: [primary(0)] } });
  const deps = h.deps;
  let setup = false;
  let cleared = true;
  deps['@/components/lock-gate'] = { usePrivacyGateCleared: () => cleared };
  deps['expo-router'].useLocalSearchParams = () => setup ? { fromOnboarding: '1' } : {};
  deps['expo-file-system'] = { File: class {} };
  deps['expo-haptics'] = {};
  deps['@/lib/capture-executor'] = { createCaptureExecutor: () => ({}) };
  deps['@/lib/cloud-import'] = { getImportCapabilities: async () => ({}), clearStatementPickerCache: () => {} };
  deps['@/lib/cloud-import-contract'] = { CloudImportError: class extends Error {} };
  for (const name of ['supplement-copy','statement-coverage','statement-batch']) {
    h.local('@/lib/' + name, 'src/lib/' + name + '.ts');
  }
  h.local('@/components/supplement-imports');
  const render = load(path.resolve(__dirname, '../../../src/app/statement-import.tsx'), deps).default;
  const index = (screen, id) => walk(screen).findIndex(node => node.props?.testID === id);
  const screen = render();
  assert.ok(index(screen, 'statement-imported') > index(screen, 'statement-choose'));
  assert.ok(index(screen, 'statement-imported') < index(screen, 'statement-download-hint'));
  setup = true;
  assert.equal(index(render(), 'statement-reconciliation'), -1);
  setup = false;
  cleared = false;
  assert.equal(index(render(), 'statement-reconciliation'), -1);
  cleared = true;
  h.state.privateMode = true;
  assert.equal(index(render(), 'statement-reconciliation'), -1);
});
