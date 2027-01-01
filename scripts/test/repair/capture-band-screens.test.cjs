'use strict';
// The capture and import screens in design language E: what sits on the band,
// what sits on the sheet, and that every figure is a real one. Actual screen
// source; UI primitives and native services are explicit boundaries.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');

const root = path.resolve(__dirname, '../../..');
const build = (name) => require(`../build/${name}.js`);
const themes = load(path.join(root, 'src/constants/theme.ts'), { '@/global.css': {}, 'react-native': { Platform: { select: (x) => x.android } } });
const walk = (n) => !n || typeof n !== 'object' ? [] : Array.isArray(n) ? n.flatMap(walk)
  : [n, ...walk(n.props?.children), ...walk(n.props?.bandContent)];
const byId = (tree, id) => walk(tree).find((node) => node.props?.testID === id);
const text = (node) => Array.isArray(node) ? node.map(text).join(' ')
  : node && typeof node === 'object' ? [text(node.props?.children), node.props?.label ?? '', node.props?.value ?? ''].join(' ')
    : node === null || node === undefined || node === false ? '' : String(node);

const health = load(path.join(root, 'src/lib/ios-capture-health.ts'));
const details = load(path.join(root, 'src/lib/details-copy.ts'));
const copy = load(path.join(root, 'src/lib/capture-band-copy.ts'));
const captureBand = load(path.join(root, 'src/lib/capture-band.ts'), { '@/lib/ios-capture-health': health });
const summary = load(path.join(root, 'src/lib/capture-health-summary.ts'), {
  '@/lib/format': build('format'), '@/lib/ios-capture-health': health,
});

function captureHealth({ platform = 'ios', version = '26.6', applePayCaptureSupported = false, language = 'en',
  status = null, largeText = false, state = {}, permissions = {} } = {}) {
  const slots = []; let cursor = 0; const routes = []; const effects = [];
  let focus, blur, onAppState;
  const slot = (create) => slots[cursor++] ?? (slots[cursor - 1] = create());
  const react = {
    useRef: (value) => slot(() => ({ current: value })),
    useState: (value) => { const s = slot(() => ({ value })); return [s.value, (next) => { s.value = next; }]; },
    useCallback: (fn) => fn,
    useMemo: (fn) => fn(),
    useEffect: (fn) => { effects.push(fn); },
  };
  const jsx = (type, props = {}) => typeof type === 'function' ? type(props) : { type, props };
  const boundary = (name) => (props) => ({ type: name, props });
  const band = (id) => themes.BandPalettes.light[id];
  const ledger = { reviewTray: { pending: [] }, transactions: [], accounts: [], monthStartDay: 1, pro: true, ...state };
  const Screen = load(path.join(root, 'src/app/capture-health.tsx'), {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': { AppState: { addEventListener: (_, fn) => { onAppState = fn; return { remove() { onAppState = null; } }; } }, Platform: { OS: platform, Version: version },
      StyleSheet: { create: (s) => s, hairlineWidth: 1 }, View: 'View' },
    'expo-router': { useFocusEffect: fn => { focus = fn; },
      useRouter: () => ({ push: (r) => routes.push(r), back() {}, canGoBack: () => true, replace() {} }) },
    '@/components/capture/band-count': { BandCount: boundary('BandCount') },
    '@/components/capture/sheet-link-row': { SheetLinkRow: boundary('SheetLinkRow'), SheetSectionTitle: boundary('SheetSectionTitle') },
    '@/components/themed-text': { ThemedText: boundary('Text') },
    '@/components/ui/band-scaffold': { BandScaffold: boundary('BandScaffold') },
    '@/components/ui/band/e-button': { EButton: boundary('EButton') },
    '@/components/ui/band/glyph-tile': { GlyphTile: boundary('GlyphTile') },
    '@/components/ui/band/stat-tile': { StatTile: boundary('StatTile'), statTileColors: () => ({ fg: 'fg', bg: 'bg', fgSecondary: 'fg2' }) },
    '@/components/ui/bank-avatar': { BankAvatar: boundary('BankAvatar') },
    '@/hooks/use-band': { useBand: band },
    '@/hooks/use-language': { useLanguage: () => language },
    '@/hooks/use-large-text-layout': { useLargeTextLayout: () => largeText },
    '@/lib/android-capture-sources': load(path.join(root, 'src/lib/android-capture-sources.ts')),
    '@/lib/auto-import': {
      hasSmsPermission: async () => !!permissions.inbox,
      hasSmsDeliveryPermission: async () => !!permissions.delivery,
      hasBankNotificationAccess: () => !!permissions.notifications,
      hasBankNotificationSystemAccess: () => !!permissions.system,
    },
    '@/lib/purchases': { isProActive: s => s.pro },
    '@/lib/capture': { getIosCaptureNativeModule: () => status ? { getCaptureStatus: async () => status, applePayCaptureSupported } : null,
      subscribeIosCaptureStatusRefresh: () => () => {} },
    '@/lib/capture-band': captureBand,
    '@/lib/capture-band-copy': copy,
    '@/lib/capture-health-summary': summary,
    '@/lib/details-copy': details,
    '@/lib/format': build('format'),
    '@/lib/ios-capture-health': health,
    '@/lib/store': { useStore: () => ({ state: ledger }) },
  }).default;
  let tree;
  const render = () => { cursor = 0; tree = Screen(); };
  render();
  blur = focus();
  return { routes, band, get tree() { return tree; },
    refocus() { blur(); blur = focus(); },
    resume() { onAppState('active'); },
    async settle() { effects.splice(0).forEach((fn) => fn()); for (let i = 0; i < 3; i++) await new Promise((r) => setImmediate(r)); render(); } };
}

const receipt = (over = {}) => ({ enabled: true, entitled: true, pending: 2, dropped: 0, corrupt: false,
  setupProofVersion: 1, firstCapturedAt: 1, lastReceivedAt: null, lastHandledAt: null, ...over });

test('Capture status: show the pending queue separately from processing and actual ledger counts', async () => {
  const handledAt = Date.now() - 60_000;
  const tx = (over) => ({ id: Math.random().toString(36), type: 'expense', amountFils: 100, category: 'other', accountId: 'a',
    // The phone's own day: in UTC it is still last month in the first hours of a month in the Gulf.
    title: 'Shop', date: build('format').toISODate(new Date()), source: 'sms', ...over });
  const h = captureHealth({ version: '27.0', applePayCaptureSupported: true, status: receipt({ lastHandledAt: handledAt }), state: {
    reviewTray: { pending: [{ id: 'r', expiresAt: Date.now() + 1e6 }, { id: 'old', expiresAt: 1 }] },
    accounts: [{ id: 'a', bankName: 'First Bank', kind: 'bank' }],
    transactions: [tx({}), tx({ source: 'manual' }), tx({ captureSource: 'pdf' })],
  } });
  await h.settle();
  const scaffold = h.tree;
  assert.equal(scaffold.type, 'BandScaffold');
  assert.equal(scaffold.props.band, 'flow', 'the green capture band');
  assert.equal(scaffold.props.nav.title, 'Automatic capture');
  const band = scaffold.props.bandContent;
  const status = byId(band, 'capture-health-status');
  assert.match(status.props.accessibilityLabel, /^Waiting to process\. Last item processed, (Today|Yesterday) \d\d:\d\d/);
  const figure = walk(byId(band, 'capture-health-last-handled')).find((node) => node.type === 'BandCount');
  assert.equal(figure.props.size, 'hero');
  assert.match(figure.props.value, /^\d\d:\d\d$/);
  const value = (id) => walk(byId(band, id)).find((node) => node.type === 'BandCount').props.value;
  assert.equal(value('capture-health-queue'), '2', 'the native queue count');
  assert.equal(value('capture-health-review'), '1', 'only live review items');
  assert.equal(value('capture-health-added'), '1', 'alerts only; manual and statement rows are not captures');
  byId(band, 'capture-health-review').props.onPress();
  assert.deepEqual(h.routes, ['/review-alerts']);
  // Sheet: detected banks with logo tiles and no switch, then the two links.
  const sheet = scaffold.props.children;
  const banks = byId(sheet, 'capture-health-banks');
  assert.ok(walk(banks).some((node) => node.type === 'BankAvatar' && node.props.account.id === 'a'));
  assert.equal(walk(banks).some((node) => /Switch/.test(String(node.type))), false);
  assert.match(text(banks), /no per-bank switch/);
  byId(sheet, 'capture-health-apple-pay').props.onPress();
  byId(sheet, 'capture-health-statements').props.onPress();
  assert.deepEqual(h.routes.slice(1), ['/ios-apple-pay-setup', '/statement-import']);
});

test('Capture status: ordinary processing alone never certifies financial capture, in either language', async () => {
  for (const language of ['en', 'ar']) {
    const lastReceivedAt = Date.now() - 3600_000;
    const h = captureHealth({ language, status: receipt({ pending: 0, firstCapturedAt: null, lastReceivedAt,
      lastHandledAt: Date.now() - 60_000 }), state: { reviewTray: { pending: [{ expiresAt: 1 }] } } });
    await h.settle();
    const label = (id) => byId(h.tree, 'capture-health-' + id)?.props.accessibilityLabel;
    assert.doesNotMatch(label('status'), /Working|يعمل/);
    assert.match(label('status'), language === 'ar' ? /الرسائل العادية والمكررة/ : /ordinary messages and duplicates/);
    assert.ok(label('delivery').endsWith(health.formatCaptureReceipt(lastReceivedAt, language)));
    assert.match(label('latest'), language === 'ar' ? /لم تُسجّل/ : /No entries from alerts yet/);
    assert.equal(byId(h.tree, 'capture-health-first'), undefined);
    assert.equal(byId(h.tree, 'capture-health-open-review'), undefined);
    byId(h.tree, 'capture-health-setup').props.onPress();
    assert.deepEqual(h.routes, ['/ios-setup']);
  }
});

test('Capture status: a queue delivery alone shows its own receipt, with no implied processing or entry', async () => {
  const h = captureHealth({ largeText: true, status: receipt({ lastReceivedAt: Date.now(), firstCapturedAt: null }) });
  await h.settle();
  assert.match(byId(h.tree, 'capture-health-status').props.accessibilityLabel, /^Waiting to process$/);
  const delivery = byId(h.tree, 'capture-health-delivery');
  assert.match(delivery.props.accessibilityLabel, /^Last delivery to Wafra,/);
  assert.ok(delivery.props.style.some((s) => s && s.flexDirection === 'column'));
  assert.equal(byId(h.tree, 'capture-health-last-handled'), undefined);
  assert.equal(byId(h.tree, 'capture-health-first'), undefined);
  assert.match(byId(h.tree, 'capture-health-latest').props.accessibilityLabel, /No entries from alerts yet/);
});

test('Capture status: ledger dates, first qualifying receipt and pending Review decisions stay separate', async () => {
  const firstCapturedAt = Date.parse('2025-01-05T10:00:00Z');
  const transactions = [
    { source: 'sms', date: '2025-03-04', title: 'Private merchant', amountFils: 555555 },
    { source: 'sms', date: '2025-01-01' },
    { source: 'manual', date: '2026-01-02' },
    { source: 'sms', captureSource: 'pdf', date: '2026-01-03' },
    { source: 'sms', captureSource: 'csv', date: '2026-01-04' },
    { source: 'sms', statementImportId: 'abc', date: '2026-01-05' },
  ];
  const activity = summary.captureLedgerActivity(transactions, '2025-03');
  assert.equal(activity.latestEntryDate, '2025-03-04');
  assert.equal(activity.thisMonth, 1);
  const h = captureHealth({ status: receipt({ firstCapturedAt, pending: 0 }), state: { transactions,
    reviewTray: { pending: [{ expiresAt: Date.now() + 1e6, possible: { text: 'Private text' } }] } } });
  await h.settle();
  assert.ok(byId(h.tree, 'capture-health-first').props.accessibilityLabel.endsWith(health.formatCaptureReceipt(firstCapturedAt, 'en')));
  assert.match(byId(h.tree, 'capture-health-latest').props.accessibilityLabel, /2025/);
  assert.match(byId(h.tree, 'capture-health-delivery').props.accessibilityLabel, /No receipt recorded/);
  assert.doesNotMatch(JSON.stringify(h.tree), /Private merchant|555555|Private text/);
  byId(h.tree, 'capture-health-open-review').props.onPress();
  assert.deepEqual(h.routes, ['/review-alerts']);
});

test('Capture status: recovery, opt-in and access actions respect native state even with recent processing', async () => {
  for (const [over, link, path, label] of [
    [{ corrupt: true, dropped: 3 }, 'settings', '/settings', /attention/],
    [{ enabled: false }, 'settings', '/settings', /off/],
    [{ entitled: false }, 'access', '/pro', /paused/],
  ]) {
    const h = captureHealth({ status: receipt({ ...over, lastHandledAt: Date.now() - 60_000 }) });
    await h.settle();
    assert.match(byId(h.tree, 'capture-health-status').props.accessibilityLabel, label);
    assert.ok(byId(h.tree, 'capture-health-last-handled'));
    if (over.dropped) assert.match(byId(h.tree, 'capture-health-dropped').props.accessibilityLabel, /3$/);
    byId(h.tree, 'capture-health-' + link).props.onPress();
    assert.deepEqual(h.routes, [path]);
  }
});

test('Capture status: Apple Pay requires iOS 17 Wallet automations and native support; statements remain usable', async () => {
  for (const [version, applePayCaptureSupported, nativeAvailable, visible] of [
    ['27.0', true, true, true], ['28.1', true, true, true], ['26.6', true, true, true], ['17.0', true, true, true],
    ['16.7', true, true, false], ['27.0', false, true, false],
    ['27.0', true, false, false], ['27oops', true, true, false],
  ]) {
    const h = captureHealth({ version, applePayCaptureSupported, status: nativeAvailable ? receipt() : null });
    await h.settle();
    const sheet = h.tree.props.children;
    const applePay = byId(sheet, 'capture-health-apple-pay');
    assert.equal(!!applePay, visible, `${version}/${applePayCaptureSupported}/${nativeAvailable}`);
    if (applePay) applePay.props.onPress();
    const statements = byId(sheet, 'capture-health-statements');
    assert.ok(statements, 'statement import does not require Apple Pay support');
    statements.props.onPress();
    assert.deepEqual(h.routes, visible ? ['/ios-apple-pay-setup', '/statement-import'] : ['/statement-import']);
  }
});

test('Capture status: no receipt means no figure, and Working is never claimed', async () => {
  for (const status of [null, receipt(), receipt({ pending: 0, lastHandledAt: Date.now() - 80 * 3600_000 }), receipt({ enabled: false })]) {
    const h = captureHealth({ status });
    await h.settle();
    const band = h.tree.props.bandContent;
    assert.doesNotMatch(byId(band, 'capture-health-status').props.accessibilityLabel, /^Working/);
    const handled = byId(band, 'capture-health-last-handled');
    if (status?.lastHandledAt) {
      assert.ok(handled, 'a quiet queue still shows when it last ran');
      assert.match(byId(band, 'capture-health-status').props.accessibilityLabel, /^No recent processing\. Last item processed,/);
    }
    else assert.equal(handled, undefined);
    if (!status) assert.equal(walk(byId(band, 'capture-health-queue')).find((n) => n.type === 'BandCount').props.value, '—');
  }
});

test('Capture status: Android shows no iPhone-only links and stacks tiles at large text', async () => {
  const h = captureHealth({ platform: 'android', largeText: true });
  await h.settle();
  const sheet = h.tree.props.children;
  assert.equal(byId(sheet, 'capture-health-apple-pay'), undefined);
  assert.equal(byId(sheet, 'capture-health-setup'), undefined);
  assert.ok(byId(sheet, 'capture-health-statements'));
  assert.equal(byId(h.tree, 'capture-health-queue'), undefined);
  assert.doesNotMatch(byId(h.tree, 'capture-health-status').props.accessibilityLabel, /iPhone/i);
  assert.ok(byId(h.tree, 'capture-health-review'));
  assert.ok(byId(h.tree, 'capture-health-added'));
  byId(sheet, 'capture-health-settings').props.onPress();
  assert.deepEqual(h.routes, ['/settings?section=imports']);
  const tiles = byId(h.tree.props.bandContent, 'capture-health-counters');
  assert.ok([tiles.props.style].flat().some((s) => s && s.flexDirection === 'column'));
});

test('Android capture reflects source choices, SMS delivery and notification permission independently', async () => {
  const permissions = { inbox: true, delivery: false, notifications: true, system: false };
  const h = captureHealth({ platform: 'android', permissions });
  const label = key => byId(h.tree, 'capture-health-' + key).props.accessibilityLabel;
  await h.settle();
  assert.match(label('sms'), /Inbox only/);
  assert.match(label('notifications'), /Off/);
  permissions.system = permissions.delivery = true;
  await byId(h.tree, 'capture-health-refresh').props.onPress();
  await h.settle();
  assert.match(label('sms'), /Inbox and new messages/);
  assert.match(label('notifications'), /On/);
  permissions.system = permissions.inbox = false;
  h.refocus();
  await h.settle();
  assert.match(label('sms'), /Off/);
  assert.match(label('notifications'), /Off/);
  assert.doesNotMatch(label('status'), /enabled/);
  permissions.system = permissions.inbox = true;
  h.resume();
  await h.settle();
  assert.match(label('notifications'), /On/);
  const pushOnly = captureHealth({ platform: 'android', permissions,
    state: { androidCaptureSources: { sms: false, notifications: true } } });
  await pushOnly.settle();
  assert.match(byId(pushOnly.tree, 'capture-health-sms').props.accessibilityLabel, /Off/);
  assert.match(byId(pushOnly.tree, 'capture-health-notifications').props.accessibilityLabel, /On/);
});

test('Android capture honors opt-out and expired access, including in Arabic', async () => {
  for (const [state, language, expected] of [[{ captureOptOut: true }, 'en', /off/i],
    [{ pro: false }, 'en', /paused/i], [{ captureOptOut: true }, 'ar', /متوقف/]]) {
    const h = captureHealth({ platform: 'android', language, state,
      permissions: { inbox: true, delivery: true, notifications: true, system: true } });
    await h.settle();
    const header = byId(h.tree, 'capture-health-status').props.accessibilityLabel;
    assert.match(header, expected);
    assert.doesNotMatch(header, /iPhone|آيفون|ايفون|Shortcuts/i);
    assert.equal(byId(h.tree, 'capture-health-queue'), undefined);
    assert.equal(byId(h.tree, 'capture-health-setup'), undefined);
  }
});

/* ── Statement import ─────────────────────────────────────────────────── */

function statements({ language = 'en', privateMode = false, params = {}, preview, states, ledgerMoney = { schemaVersion: 2, currency: 'AED', exponent: 2 } } = {}) {
  const { createWorkflowHarness } = require('../workflows/workflow-harness.cjs');
  const h = createWorkflowHarness({ platform: 'ios', language, params, states, state: { privateMode,
    ledgerMoney, country: 'AE' } });
  const deps = h.deps;
  deps.react.useEffect = () => {};
  deps['expo-file-system'] = { File: class {} };
  deps['expo-haptics'] = {};
  deps['@/lib/capture-executor'] = { createCaptureExecutor: () => ({}) };
  deps['@/lib/cloud-import'] = { getImportCapabilities: async () => ({}), clearStatementPickerCache: () => {} };
  deps['@/lib/cloud-import-contract'] = { CloudImportError: class extends Error {} };
  deps['expo-router'].useLocalSearchParams = () => params;
  h.local('@/lib/supplement-copy', 'src/lib/supplement-copy.ts');
  h.local('@/lib/statement-coverage', 'src/lib/statement-coverage.ts');
  h.local('@/lib/statement-batch', 'src/lib/statement-batch.ts');
  const supplement = load(path.join(root, 'src/components/supplement-imports.tsx'), deps);
  deps['@/components/supplement-imports'] = supplement;
  const copy = deps['@/lib/supplement-copy'].SUPPLEMENT_COPY[language];
  if (preview) return { copy, tree: supplement.SupplementImports({ preview, frame: (parts) => ({ type: 'Frame', props: parts }) }) };
  const tree = load(path.join(root, 'src/app/statement-import.tsx'), deps).default();
  return { h, copy, tree };
}
const idOrder = (tree, ids) => { const all = walk(tree).map((n) => n.props?.testID); return ids.map((id) => all.indexOf(id)); };

test('Statement import: sand band named beside its way back, the true privacy line above the choose control; the rest on the sheet', () => {
  const { h, tree, copy } = statements();
  assert.equal(tree.type, 'BandScaffold');
  assert.equal(tree.props.band, 'settings');
  assert.equal(tree.props.nav.title, 'Add bank statements');
  const band = tree.props.bandContent;
  const [privacy, choose] = idOrder(band, ['statement-privacy', 'statement-choose']);
  assert.ok(privacy >= 0 && choose > privacy, 'the upload disclosure is read before the control');
  assert.match(text(byId(band, 'statement-privacy')), /Statements are sent to Wafra’s import service, read, then deleted\./);
  assert.doesNotMatch(text(tree), /read on this phone/i);
  const control = byId(band, 'statement-choose');
  assert.equal(control.props.accessibilityRole, 'button');
  assert.equal(control.props.accessibilityLabel, copy.chooseFile);
  const sheet = tree.props.children;
  assert.ok(byId(sheet, 'statement-download-hint'));
  // The order of the dates is a question about one unclear file (statement-dates.test.cjs), never the page's:
  // its note and the choice made beforehand wait inside "How it works".
  for (const id of ['statement-date-note', 'statement-dates-detect', 'statement-dates-day-first', 'statement-dates']) {
    assert.equal(byId(tree.props.bandContent, id), undefined, id);
    assert.equal(byId(sheet, id), undefined, id);
  }
  walk(sheet).find((n) => n.props?.accessibilityLabel === copy.howItWorks).props.onPress();
  const [, slot] = h.events.findLast(([kind]) => kind === 'state');
  const opened = byId(statements({ states: { [slot]: true } }).tree.props.children, 'statement-how-it-works');
  assert.match(text(byId(opened, 'statement-date-note')), /asks you if none are clear.*choose the order here before you import/);
  assert.doesNotMatch(text(byId(opened, 'statement-date-note')), /04\/09/);
  for (const order of ['detect', 'day-first', 'month-first']) assert.ok(byId(opened, `statement-dates-${order}`), order);
  // Without a ledger currency the control is off, and the band says why first.
  const noCurrency = statements({ ledgerMoney: null });
  const [prompt, off] = idOrder(noCurrency.tree.props.bandContent, ['statement-currency-prompt', 'statement-choose']);
  assert.ok(prompt >= 0 && off > prompt);
  assert.equal(byId(noCurrency.tree.props.bandContent, 'statement-choose').props.disabled, true);
  const onboarding = statements({ params: { fromOnboarding: '1' } });
  assert.match(text(onboarding.tree.props.bandContent), /Bring in your past spending/);
  assert.ok(walk(onboarding.tree.props.children).some((n) => n.props?.accessibilityLabel === onboarding.copy.later));
  // From setup, the way back says where it goes, as before the band.
  const toSetup = walk(onboarding.tree.props.nav.leading).find((n) => n.props?.testID === 'statement-import-back-to-setup');
  assert.equal(toSetup.props.accessibilityLabel, 'Back to setup');
  assert.equal(toSetup.props.accessibilityRole, 'button');
  assert.match(text(toSetup), /Back to setup/);
  assert.equal(onboarding.tree.props.nav.back, undefined, 'one back control, not two');
  toSetup.props.onPress();
  assert.equal(typeof tree.props.nav.back, 'function', 'from Settings it is the plain back');
});

test('Statement import: file rows carry a doc tile and a status in the status colour; private mode hides the control', () => {
  const band = themes.BandPalettes.light.settings;
  const { tree } = statements({ preview: { files: [
    { name: 'Statement Jul 2026.pdf', ok: true, detail: '96 rows read' },
    { name: 'Card Sep 2026.csv', ok: false, detail: 'Could not read this file' },
  ] } });
  const sheet = tree.props.sheet;
  const results = byId(sheet, 'statement-file-results');
  const failed = walk(results).find((n) => n.props?.accessibilityLabel?.includes('Card Sep 2026.csv'));
  assert.ok(failed, 'a failed file is always listed');
  assert.ok(byId(failed, 'statement-file-tile'), 'the document tile');
  const status = walk(failed).find((n) => n.type === 'Text' && text(n).includes('Could not read'));
  assert.ok(status);
  assert.ok(JSON.stringify(status.props.style).includes(band.statusOver), 'a failure reads in the status colour');
  const locked = statements({ privateMode: true });
  assert.equal(byId(locked.tree.props.bandContent, 'statement-choose'), undefined);
  assert.ok(byId(locked.tree.props.children, 'statement-private'));
});

/* ── Past bank texts (Android read) ───────────────────────────────────── */

// Render the shipping band fragments of the 2,200-line import screen with
// explicit inputs; the read, the plan and the native count are outside.
function importBand(name, input) {
  const fs = require('node:fs');
  const ts = require('typescript');
  const vm = require('node:vm');
  const source = fs.readFileSync(path.join(root, 'src/app/import-sms.tsx'), 'utf8');
  const ast = ts.createSourceFile('import-sms.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let initializer;
  (function find(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === name) initializer = node.initializer;
    ts.forEachChild(node, find);
  })(ast);
  assert.ok(initializer, `${name} exists`);
  const program = ts.transpileModule(`(${initializer.getText(ast)})`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const jsx = (type, props = {}) => ({ type: typeof type === 'function' ? type.name || 'Component' : type, props });
  const stub = (label) => Object.defineProperty(function () {}, 'name', { value: label });
  const flow = themes.BandPalettes.light.flow;
  const scanCopy = load(path.join(root, 'src/lib/motion-android-copy.ts'), { '@/lib/i18n': { getLanguage: () => 'en' } }).motionAndroidCopy('en');
  return vm.runInNewContext(program, {
    exports: {}, require: (id) => { assert.equal(id, 'react/jsx-runtime'); return { jsx, jsxs: jsx, Fragment: 'Fragment' }; },
    styles: new Proxy({}, { get: (_t, key) => ({ key }) }), View: 'View',
    ThemedText: stub('ThemedText'), ScanRing: stub('ScanRing'), ScanPanel: stub('ScanPanel'), PulseDot: stub('PulseDot'),
    StatTile: stub('StatTile'), BandCount: stub('BandCount'), EButton: stub('EButton'),
    band: flow, bandTile: { fg: flow.onBand }, mintTile: { fg: flow.onAccent }, scanCopy,
    t: (key) => key, tf: (key, values) => `${key}:${JSON.stringify(values)}`,
    formatCount: (value) => value.toLocaleString('en-US'), reducedMotion: false, largeText: false,
    Platform: { OS: 'android' },
    history: undefined, showManual: false, runScan() {}, setShowManual() {}, isSmsScanningAvailable: () => true,
    ...input,
  });
}

test('Past bank texts: the ring only when the native count answered, and real counters in band tiles', () => {
  const progress = { scanned: 1904, found: 212 };
  const scanDetail = { promotionsSkipped: 388, recentFound: [] };
  const counted = importBand('scanBand', { scanPercent: 72, inboxTotal: 2600, progress, scanDetail });
  const ring = walk(counted).find((n) => n.type === 'ScanRing');
  assert.equal(ring.props.percent, '72%');
  assert.equal(ring.props.fraction, 0.72);
  assert.equal(walk(counted).some((n) => n.type === 'ScanPanel'), false);
  const bar = byId(counted, 'import-scan-progress');
  assert.equal(bar.props.accessibilityRole, 'progressbar');
  assert.deepEqual({ ...bar.props.accessibilityValue }, { min: 0, max: 100, now: 72 });
  const tile = (id) => byId(counted, `import-scan-${id}`);
  assert.equal(tile('checked').props.tone, 'band');
  assert.equal(tile('found').props.tone, 'accent', 'found is the one mint figure');
  assert.equal(tile('promos').props.tone, 'band');
  assert.equal(walk(tile('found')).find((n) => n.type === 'BandCount').props.value, '212');
  assert.equal(walk(tile('checked')).find((n) => n.type === 'BandCount').props.value, '1,904');
  assert.match(tile('promos').props.accessibilityLabel, /388/);

  // No native count: the indeterminate panel, never a percent.
  const uncounted = importBand('scanBand', { scanPercent: null, inboxTotal: null, progress, scanDetail });
  assert.ok(walk(uncounted).some((n) => n.type === 'ScanPanel'));
  assert.equal(walk(uncounted).some((n) => n.type === 'ScanRing'), false);
  assert.equal(byId(uncounted, 'import-scan-progress').props.accessibilityValue, undefined);
  // A paste or an iPhone history review keeps its plain counts and no tiles.
  const plain = importBand('scanBand', { scanPercent: null, inboxTotal: null, progress, scanDetail: null });
  assert.equal(byId(plain, 'import-scan-stats'), undefined);
  // Large text stacks the tiles.
  const large = importBand('scanBand', { scanPercent: 72, inboxTotal: 2600, progress, scanDetail, largeText: true });
  assert.ok(JSON.stringify(byId(large, 'import-scan-stats').props.style).includes('bandTilesStacked'));
});

test('Import describes the available sources on Android, iOS and web, including local-only mode', () => {
  const android = importBand('introBand', {});
  assert.match(text(android), /scanBankAlertsPrivacy/);
  assert.ok(byId(android, 'import-find-alerts'));
  assert.ok(byId(android, 'import-paste-toggle'));
  for (const OS of ['ios', 'web']) for (const privateMode of [false, true]) {
    const intro = importBand('introBand', { Platform: { OS }, isSmsScanningAvailable: () => false, state: { privateMode } });
    assert.equal(text(intro).trim(), privateMode ? 'importIntroPasteOnly' : 'importIntro');
    assert.equal(byId(intro, 'import-find-alerts'), undefined);
  }
});
