'use strict';
// A backup is only worth something if it comes back. Since 29 Nov 2026 a row
// marked "Checking", or proven by the account's own balance, made the whole
// file refuse to restore: the writer had two marker names the backup check had
// never heard of. This suite holds the writers and the check together: every
// marker name, every value the types allow, and a ledger built through the
// app's own importer and reducer that must survive export, encryption, unlock
// and restore unchanged. Synthetic data only. Requires `bash scripts/test/build.sh`.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const { loadStore } = require('../../perf/load-store.cjs');
const exportBackup = require('./export-backup.cjs');
const loadSource = require('../../universal-test/load-ts.cjs').createLoader();

const ROOT = path.resolve(__dirname, '../../..');
const { store, reducer, build } = loadStore();
const { isValidBackupState } = build('backup-validation');
const { buildImportPlan } = build('import-plan');
const { materializeImportBatch } = build('ledger-import');
const { createLaunchAlertSession } = build('launch-alert-parser');
const { detectLaunchMarketFromSender, setActiveMarket, setLedgerCurrency } = build('markets');
const { setActiveCountry } = build('country');
const { toISODate } = build('format');
const { transferFingerprint } = build('transfer-reconciliation');
const policy = build('best-effort-autopost');
const types = build('types');
const { encryptBackup, readBackupFile, unlockBackup } = loadSource('@/lib/backup-file');

const PASSWORD = 'Four words for a test • كلمة';
const NOW = Date.UTC(2026, 10, 10, 9);
const DAY = 86_400_000;
const AED = { schemaVersion: 2, currency: 'AED', exponent: 2 };
const PLN = { schemaVersion: 2, currency: 'PLN', exponent: 2 };

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const parseTs = (rel) => ts.createSourceFile(rel, read(rel), ts.ScriptTarget.Latest, true,
  rel.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

// ── A phone, its actions, and its real export ──────────────────────────────

const device = (money = AED, country = 'AE') => reducer({ hydrated: false, transactions: [], accounts: [] }, {
  type: 'hydrate', state: { onboarded: true, language: 'en', marketId: country === 'AE' ? 'AE' : 'ZZ', country,
    ledgerMoney: money, parserVersion: 50, recentRereadParserVersion: 999 },
});
const apply = (state, ...actions) => actions.reduce((next, action) => reducer(next, action), state);

const plain = (value) => JSON.parse(JSON.stringify(value));
/** What the person would lose: everything in the file that is theirs. */
const LEDGER_KEYS = ['transactions', 'accounts', 'budgets', 'bills', 'cardDues', 'goals', 'wafraGoals', 'customCategories',
  'merchantOverrides', 'billAliases', 'accountHints', 'statementCoverage', 'notSubscriptions', 'cancelledSubscriptions',
  'trustedNotificationPackages', 'knownBanks', 'bestEffortUndone', 'deletedCaptures', 'deletionsUnknownUntil', 'paydayPlan', 'ledgerMoney', 'country', 'marketId',
  'monthStartDay', 'userName', 'onboardingProfile', 'onboardingPlan'];

/** Export, encrypt, read, unlock and restore on another phone, exactly as the app does. */
async function movedToAnotherPhone(state, label) {
  const content = exportBackup(state);
  const locked = readBackupFile(await encryptBackup(content, PASSWORD), store.parseBackupForRestore);
  assert.equal(locked?.kind, 'locked', `${label}: the encrypted file is recognised`);
  const unlocked = await unlockBackup(locked, PASSWORD, store.parseBackupForRestore);
  assert.equal(unlocked?.kind, 'preview', `${label}: the right password opens the preview`);
  assert.equal(unlocked.content, content, `${label}: the decrypted text is the exported text`);
  assert.equal(unlocked.transactions, state.transactions.length, `${label}: every payment is counted`);
  const restored = store.parseBackupForRestore(unlocked.content);
  assert.ok(restored, `${label}: the content restores`);
  return { content, state: reducer(device(PLN, 'PL'), { type: 'restore', state: restored }) };
}

function assertSameLedger(actual, expected, label) {
  for (const key of LEDGER_KEYS) assert.deepEqual(plain(actual[key] ?? null), plain(expected[key] ?? null), `${label}: ${key}`);
}

// ── Capture through the app's own parser, planner and batch writer ─────────

let serial = 0;
const makeId = (prefix) => `${prefix}-${NOW}-${++serial}-${100_000 + serial}`;
function captured(state, { body, sender, at = NOW, settlement = null, source, rows }) {
  const money = state.ledgerMoney;
  setActiveCountry(state.country);
  setLedgerCurrency(money.currency, money.exponent);
  setActiveMarket(state.marketId);
  policy.setBestEffortAutoPostEnabled(true);
  let parsed = rows;
  if (!parsed) {
    const session = createLaunchAlertSession({ overrides: {}, pinnedCurrency: money.currency, fxLookup: () => null,
      bestEffort: { enabled: true, country: state.country }, regionHint: state.country });
    const inspection = session.inspect(body, sender);
    const launch = detectLaunchMarketFromSender(sender);
    const row = launch ? session.parse(body, sender, inspection, launch, at)
      : session.parseUnproven(body, sender, inspection, at, settlement);
    assert.ok(row, `the parser reads: ${body}`);
    // An alert that states no day belongs to the day it arrived, as in auto-import.ts.
    parsed = [{ ...row, date: row.kind === 'cardStatement' ? row.date : row.date ?? toISODate(new Date(at)),
      sender, smsTs: at, channel: 'inbox', sourceEventId: source ?? `a${1000 + ++serial}` }];
  }
  const plan = buildImportPlan(parsed, state, at, new Date(at));
  const next = reducer(state, { type: 'importBatch', ...materializeImportBatch(plan.batch, state, makeId) });
  return next;
}
const manual = (id, fields = {}) => ({ id, type: 'expense', amountFils: 4_200, category: 'groceries', accountId: 'acc-bank',
  title: 'Corner shop', date: '2026-11-09', ts: NOW - DAY, source: 'manual', ...fields });

// ── 1. One list of marker names ────────────────────────────────────────────

/** Every string a marker's first part can be in one expression; null when it only passes on a typed value. */
function firstParts(node) {
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) return firstParts(node.expression);
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isConditionalExpression(node)) return [...firstParts(node.whenTrue), ...firstParts(node.whenFalse)];
  if (ts.isBinaryExpression(node)) return [...firstParts(node.left), ...firstParts(node.right)];
  return [];
}

test('every marker name the app writes comes from the one shared list, and the backup check reads that list', () => {
  const shared = types.BEST_EFFORT_FORMAT_PREFIXES;
  assert.ok(Array.isArray(shared), 'types.ts exports the shared list');

  const written = new Map();
  const note = (names, where) => { for (const name of names) written.set(name, where); };
  const files = fs.readdirSync(path.join(ROOT, 'src'), { recursive: true })
    .filter((name) => /\.tsx?$/.test(name) && !/\.generated\.tsx?$/.test(name)).map((name) => `src/${name}`);
  for (const rel of files) {
    if (!/formatPrefix|bestEffort|BestEffortMarker|marker:/.test(read(rel))) continue;
    const visit = (node) => {
      if (ts.isPropertyAssignment(node) && node.name.getText() === 'formatPrefix') note(firstParts(node.initializer), rel);
      // A marker is the object literal holding a version, a format and a market.
      if (ts.isPropertyAssignment(node) && node.name.getText() === 'format' && ts.isObjectLiteralExpression(node.parent) &&
          ['v', 'market'].every((key) => node.parent.properties.some((property) => property.name?.getText() === key))) {
        const value = node.initializer;
        if (ts.isStringLiteralLike(value)) note([value.text.split(':')[0]], rel);
        else if (ts.isTemplateExpression(value)) {
          note(value.head.text ? [value.head.text.split(':')[0]] : firstParts(value.templateSpans[0].expression), rel);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(parseTs(rel));
  }

  // The scan must see the writers this app is known to have, or it proves nothing.
  for (const name of ['universal', 'semantic', 'balance', 'checking']) assert.ok(written.has(name), `the scan finds the ${name} writer`);
  for (const [name, where] of written) assert.ok(shared.includes(name), `${where} writes "${name}", which is missing from BEST_EFFORT_FORMAT_PREFIXES`);
  // `ai` has no writer left, but ledgers written before it was retired hold it.
  for (const name of shared) assert.ok(written.has(name) || name === 'ai', `"${name}" is in the list but nothing writes it`);

  const row = (format) => ({ transactions: [manual('m', { source: 'sms', smsKey: 'a1', bestEffort: { v: 1, format, market: 'GB' } })] });
  for (const name of shared) {
    for (const direction of ['debit', 'credit']) {
      assert.equal(isValidBackupState(row(`${name}:cash-withdrawal:${direction}`)), true, `${name}:${direction}`);
    }
  }
  for (const format of ['other:purchase:debit', 'checking', 'checking:purchase', 'checking:purchase:sideways', 'checking:LIDL 12.00:debit',
    'xchecking:purchase:debit', 'checkingx:purchase:debit', `checking:${'a'.repeat(33)}:debit`]) {
    assert.equal(isValidBackupState(row(format)), false, `still refused: ${format}`);
  }
});

// ── 2. Every fixed value the types allow ───────────────────────────────────

test('every fixed value the stored types allow is accepted by the backup check', () => {
  const source = parseTs('src/lib/types.ts');
  const aliases = new Map();
  const interfaces = new Map();
  source.forEachChild((node) => {
    if (ts.isTypeAliasDeclaration(node)) aliases.set(node.name.text, node.type);
    if (ts.isInterfaceDeclaration(node)) interfaces.set(node.name.text, node);
  });
  /** Literal members of a type; structural or free-form members are other tests' business. */
  const literals = (type) => {
    if (ts.isUnionTypeNode(type)) return type.types.flatMap(literals);
    if (ts.isParenthesizedTypeNode(type)) return literals(type.type);
    if (ts.isArrayTypeNode(type)) return literals(type.elementType);
    if (ts.isTypeReferenceNode(type) && aliases.has(type.typeName.getText(source))) return literals(aliases.get(type.typeName.getText(source)));
    if (ts.isLiteralTypeNode(type)) {
      if (type.literal.kind === ts.SyntaxKind.NullKeyword) return [null];
      if (type.literal.kind === ts.SyntaxKind.TrueKeyword) return [true];
      if (type.literal.kind === ts.SyntaxKind.FalseKeyword) return [false];
      if (ts.isStringLiteral(type.literal)) return [type.literal.text];
      if (ts.isNumericLiteral(type.literal)) return [Number(type.literal.text)];
    }
    return [];
  };

  const account = { id: 'acc-bank', name: 'Sample', kind: 'bank', openingFils: 0, color: '#16a34a' };
  const bill = { id: 'bill', title: 'Rent', category: 'rent', amountFils: 5, dueDay: 9, paidMonths: [] };
  const due = { id: 'due', accountId: 'acc-bank', totalDueFils: 5, minDueFils: 1, paidFils: 0, dueDate: '2026-11-25' };
  const coverage = { id: 'c', sourceKey: 's', label: 'Bank', startDate: '2026-10-01', endDate: '2026-10-31', importedAt: 5, format: 'pdf' };
  const profile = { v: 1, stage: 'complete', focus: null, tracking: null, startedAt: 5 };
  const ledger = (fields) => ({ transactions: [], accounts: [account], ...fields });
  // Values that only make sense beside another field.
  const withCompanions = { originalExponent: { originalMinorUnits: 100 } };
  const holders = {
    Transaction: (key, value) => ledger({ transactions: [manual('t', { ...withCompanions[key], [key]: value })] }),
    Account: (key, value) => ledger({ accounts: [{ ...account, [key]: value }] }),
    CaptureInstrument: (key, value) => ledger({ transactions: [manual('t', { captureInstrument: { last4: '1234', kind: 'unknown', [key]: value } })] }),
    BestEffortMarker: (key, value) => ledger({ transactions: [manual('t', { bestEffort: { v: 1, format: 'universal:purchase:debit', market: 'GB', [key]: value } })] }),
    Bill: (key, value) => ledger({ bills: [{ ...bill, [key]: value }] }),
    CardDue: (key, value) => ledger({ cardDues: [{ ...due, [key]: value }] }),
    StatementCoverageEntry: (key, value) => ledger({ statementCoverage: [{ ...coverage, [key]: value }] }),
    OnboardingProfile: (key, value) => ledger({ onboardingProfile: { ...profile, [key]: value } }),
    OnboardingPlanPreferences: (key, value) => ledger({ onboardingPlan: { goalIds: ['home'], budgetId: 'balanced', [key]: key === 'goalIds' ? [value] : value } }),
    AppState: (key, value) => ledger({ [key]: key === 'wafraGoals' ? [value] : value }),
  };
  let checked = 0;
  for (const [name, hold] of Object.entries(holders)) {
    for (const member of interfaces.get(name).members) {
      if (!ts.isPropertySignature(member) || !member.type) continue;
      const key = member.name.getText(source);
      for (const value of literals(member.type)) {
        assert.equal(isValidBackupState(hold(key, value)), true, `${name}.${key} = ${JSON.stringify(value)}`);
        checked += 1;
      }
    }
  }
  assert.ok(checked >= 120, `the types were really read (${checked} values)`);
});

// ── 3. The round trip ──────────────────────────────────────────────────────

const custom = { expense: { id: `custom:expense:${'a'.repeat(32)}`, name: 'Pets', type: 'expense' },
  income: { id: `custom:income:${'b'.repeat(32)}`, name: 'Side work', type: 'income' } };

/** An AED ledger holding every kind of row the UAE launch flows and the screens create. */
function gulfLedger() {
  let state = apply(device(),
    { type: 'addAccount', account: { id: 'acc-bank', name: 'Emirates NBD Account', kind: 'bank', bankName: 'Emirates NBD', last4: '9901', openingFils: 100_000, color: '#0b5' } },
    { type: 'addAccount', account: { id: 'acc-card', name: 'Emirates NBD Card', kind: 'card', cardType: 'credit', bankName: 'Emirates NBD', last4: '4821', openingFils: 0, color: '#05b' } },
    { type: 'addAccount', account: { id: 'acc-cash', name: 'Cash', kind: 'cash', openingFils: 0, color: '#555' } },
    { type: 'setAccountBalance', id: 'acc-bank', fils: 250_000, ts: NOW - 30 * DAY },
    { type: 'createCustomCategory', category: custom.expense }, { type: 'createCustomCategory', category: custom.income });
  const texts = [
    'Purchase of AED 45.00 with Credit Card ending 4821 at CARREFOUR, DUBAI. Avl Cr. Limit is AED 9,955.00',
    'Purchase of USD 20.00 with Credit Card ending 4821 at AMAZON.COM, SEATTLE. Avl Cr. Limit is AED 9,881.00',
    'AED 500.00 has been withdrawn from ATM using Debit Card ending 9901 on 08/11/2026.',
    'AED 12,000.00 Salary has been credited to your account XXX9901 on 08/11/2026.',
    'Your Credit Card ending 4821 mini statement: Statement Date 05/11/2026. Total amount due AED 1,250.00. Minimum due AED 62.50. Due date 30/11/2026.',
  ];
  texts.forEach((body, index) => { state = captured(state, { body, sender: 'EmiratesNBD', at: NOW - (6 - index) * 3_600_000 }); });
  const rows = state.transactions.length;
  assert.ok(rows >= 4, `the launch parser stored the alerts (${rows})`);
  assert.ok(state.transactions.some((row) => row.originalCurrency === 'USD'), 'a foreign purchase is stored');
  assert.ok(state.cardDues.length >= 1, 'the statement became an amount due');

  // One the person deleted: the file remembers which message it was.
  state = captured(state, { body: 'Purchase of AED 18.00 with Credit Card ending 4821 at COSTA COFFEE, DUBAI.', sender: 'EmiratesNBD', at: NOW - 30 * 60_000 });
  state = apply(state, { type: 'deleteTransaction', id: state.transactions.find((row) => row.amountFils === 1_800).id });
  assert.equal(Object.keys(state.deletedCaptures.alerts).length, 1);

  const statementRow = { kind: 'transaction', type: 'expense', amountFils: 8_800, currency: 'AED', merchant: 'BOOK SHOP',
    date: '2026-10-20', dueDay: null, minDueFils: null, card: { last4: '4821', kind: 'credit' }, reference: null, transferHint: false,
    snapshotFils: null, snapshotKind: null, categoryGuess: 'shopping', categoryDeliberate: true, bankHint: 'Emirates NBD',
    captureSource: 'pdf', smsTs: Date.parse('2026-10-20T12:00:00Z'), statementImportId: 'f'.repeat(32), statementRowIndex: 3 };
  state = captured(state, { rows: [statementRow] });
  state = captured(state, { rows: [{ ...statementRow, kind: 'billDue', merchant: 'DEWA', amountFils: 30_000, dueDay: 28, date: '2026-11-28',
    card: null, categoryGuess: 'utilities', captureSource: undefined, statementImportId: undefined, statementRowIndex: undefined,
    smsTs: NOW - DAY, sourceEventId: 'a77' }] });
  assert.ok(state.bills.some((row) => row.autoDetected), 'the reminder became a bill');

  // A bill the person deleted, on a phone whose ledger was 1.0.8's.
  state = captured(state, { rows: [{ ...statementRow, kind: 'billDue', merchant: 'SEWA', amountFils: 9_000, dueDay: 27, date: '2026-11-27',
    card: null, categoryGuess: 'utilities', captureSource: undefined, statementImportId: undefined, statementRowIndex: undefined,
    smsTs: NOW - DAY, sourceEventId: 'a78' }] });
  state = { ...apply(state, { type: 'deleteBill', id: state.bills.find((row) => row.title === 'SEWA').id }), deletionsUnknownUntil: NOW - 2 * DAY };
  assert.equal(state.deletedCaptures.bills.length, 1);

  const due = state.cardDues.find((row) => row.accountId === state.cardDues[0].accountId);
  state = apply(state,
    { type: 'addTransaction', transaction: manual('tx-hand', { note: 'with a note', category: custom.expense.id }) },
    { type: 'addTransaction', transaction: manual('tx-income', { type: 'income', category: custom.income.id, title: 'Invoice 7' }) },
    { type: 'addTransaction', transaction: manual('tx-split', { splits: [{ category: 'groceries', amountFils: 4_000 }, { category: custom.expense.id, amountFils: 200, note: 'treats' }] }) },
    { type: 'editTransaction', id: 'tx-hand', patch: { title: 'Vet visit', date: '2026-11-07', amountFils: 5_150 } },
    { type: 'addBill', bill: { id: 'bill-rent', title: 'Rent', category: 'rent', amountFils: 4_200, dueDay: 9, paidMonths: [], accountId: 'acc-bank' } },
    { type: 'addBill', bill: { id: 'bill-year', title: 'Insurance', category: 'other', amountFils: 90_000, dueDay: 14, yearlyOnISO: '2027-02-14', paidMonths: [] } },
    { type: 'markBillPaid', id: 'bill-rent', month: '2026-11', transaction: manual('tx-rent', { title: 'Rent', category: 'rent' }) },
    { type: 'payCardDue', id: due.id, amountFils: 50_000, settledAt: null,
      transaction: manual('tx-part', { type: 'income', isTransfer: true, category: 'other', accountId: due.accountId, amountFils: 50_000, title: 'Card payment' }) },
    { type: 'upsertBudget', budget: { category: 'dining', limitFils: 80_000 } }, { type: 'upsertBudget', budget: { category: custom.expense.id, limitFils: 10_000 } },
    { type: 'addGoal', goal: { id: 'goal-1', title: 'Trip', emoji: '✈️', targetFils: 500_000, savedFils: 0 } },
    { type: 'editGoal', id: 'goal-1', patch: { savedFils: 20_000 } },
    { type: 'setGoals', goals: ['salary', 'cash-cards'] },
    { type: 'setMerchantOverride', merchant: 'Vet visit', category: custom.expense.id, applyToExisting: false },
    { type: 'setBillAlias', sourceTitle: 'DEWA', billIdentity: 'consumer:1234', alias: { title: 'Electricity', category: 'utilities' }, applyToExisting: false },
    { type: 'reassignAccountHint', last4: '4821', accountId: 'acc-card' }, { type: 'setKnownBanks', names: ['Emirates NBD'] },
    { type: 'setNotSubscription', merchant: 'Corner shop', dismissed: true },
    { type: 'setSubscriptionCancelled', merchant: 'netflix', cancelledOn: '2026-11-01' },
    { type: 'recordStatementCoverage', entry: { id: 'cover', sourceKey: 'card:credit:4821', label: 'Card •4821', startDate: '2026-10-01', endDate: '2026-10-31', importedAt: NOW, format: 'pdf' } },
    { type: 'setPaydayPlan', plan: { day: 25, reserveFils: 100_000, currency: 'AED' } },
    { type: 'setOnboardingProfile', profile: { v: 1, stage: 'remote-handoff', focus: 'spending', tracking: 'none', intention: 'control', startedAt: NOW } },
    { type: 'setUserName', name: 'Sample' }, { type: 'setAndroidCaptureSources', sources: { sms: true, notifications: false } });
  return state;
}

/** A worldwide ledger: rows added from formats Wafra has not proven, in each of the ways it adds them. */
function worldLedger() {
  let state = apply(device(PLN, 'PL'),
    { type: 'addAccount', account: { id: 'acc-bank', name: 'Konto', kind: 'bank', openingFils: 0, color: '#0b5' } });
  const heading = (amount, shop) => `PKO: Płatność kartą *4821 na kwotę ${amount} PLN w ${shop}`;
  const proof = (amountMinor, basis) => ({ amountMinor, currency: 'PLN', direction: 'debit', ...(basis ? { basis } : {}) });
  state = captured(state, { body: heading('23,40', 'BIEDRONKA'), sender: 'PKOBP', at: NOW - 5 * 3_600_000, settlement: proof('2340', 'checking') });
  state = captured(state, { body: heading('77,00', 'LIDL'), sender: 'PKOBP', at: NOW - 4 * 3_600_000, settlement: proof('7700', 'balance') });
  state = captured(state, { body: heading('12,00', 'ZABKA'), sender: 'PKOBP', at: NOW - 3 * 3_600_000, settlement: proof('1200', 'checking') });
  const markers = state.transactions.map((row) => row.bestEffort?.format);
  assert.deepEqual([...markers].sort(), ['balance:purchase:debit', 'checking:purchase:debit', 'checking:purchase:debit'], 'the app wrote both markers');
  // The person undoes one, which leaves a permanent tombstone in its place.
  const undone = state.transactions.find((row) => row.amountFils === 1_200);
  return apply(state, { type: 'resolveBestEffort', id: undone.id, outcome: 'undo' });
}

test('a UAE ledger with every kind of row comes back unchanged on another phone', async () => {
  const before = gulfLedger();
  const moved = await movedToAnotherPhone(before, 'UAE ledger');
  assertSameLedger(moved.state, before, 'UAE ledger');
  // And the phone it was restored on can make a backup that restores again.
  const again = await movedToAnotherPhone(moved.state, 'second backup');
  assertSameLedger(again.state, before, 'second backup');
});

test('transfers with their evidence and answers, an iPhone History row and an Apple Pay row come back unchanged', async () => {
  let state = device();
  const adcb = (body, minutes, source) => { state = captured(state, { body, sender: 'ADCB', at: NOW - minutes * 60_000, source }); };
  adcb('AED 3,500.00 transferred from your account XXX1234 to AHMED LANDLORD on 10/11/2026. Available balance AED 9,000.00', 90);
  adcb('AED 5,000.00 transferred from your Current Account 1234 to your Savings Account 5678.', 60);
  adcb('AED 5,000.00 has been credited to your account XXX5678 on 10/11/2026. Available balance AED 9,000.00', 59);
  adcb('AED 700.00 has been credited to your account XXX5678 on 10/11/2026. Available balance AED 9,700.00', 30);
  // History and the live shortcut name a message by its digest.
  adcb('Purchase of AED 45.00 with Credit Card ending 4821 at CARREFOUR, DUBAI on 10/11/2026.', 20, '5c'.repeat(32));
  const find = (type, amountFils) => state.transactions.find((row) => row.type === type && row.amountFils === amountFils);
  const answer = (ids, ownership, counterpartId) => {
    const expectedFingerprints = Object.fromEntries([...ids, ...(counterpartId ? [counterpartId] : [])]
      .map((id) => [id, transferFingerprint(state.transactions.find((row) => row.id === id))]));
    state = apply(state, { type: 'resolveTransfers', request: { ids, ownership, counterpartId, expectedFingerprints, now: NOW } });
  };
  answer([find('expense', 500_000).id], 'own', find('income', 500_000).id);
  answer([find('income', 70_000).id], 'external');

  const links = build('apple-pay-card-links');
  const card = state.accounts.find((row) => row.last4 === '4821');
  state = { ...state, applePayCardLinks: [{ cardOrPass: 'Sample Visa', accountId: card.id, linkedAt: NOW - DAY }] };
  const tap = build('ios-apple-pay-record').parseIosApplePayRecord(JSON.stringify({ amount: '25.00', cardOrPass: 'Sample Visa', currency: 'AED', merchant: 'Sample Coffee' }),
    'aabbccdd-1234-4567-89ab-000000000001', NOW - 10 * 60_000).item;
  const posted = links.planLinkedApplePayPosts(state, [tap], NOW, () => makeId('tx'));
  assert.equal(posted.transactions.length, 1, 'the tap became a payment');
  state = apply(state, { type: 'postLinkedApplePay', transactions: posted.transactions, reviewTray: posted.reviewTray,
    ledgerMoney: posted.ledgerMoney ?? state.ledgerMoney, receiptBindings: posted.receiptBindings });

  const linked = find('expense', 500_000);
  assert.equal(linked.transferDecision?.ownership, 'own');
  assert.equal(linked.transferMatch?.counterpartId, find('income', 500_000).id);
  assert.ok(linked.transferEvidence, 'the alert left its own evidence');
  assert.equal(find('income', 70_000).transferDecision?.ownership, 'external');
  assert.ok(state.transactions.some((row) => /^h[0-9a-f]{64}$/.test(row.smsKey)), 'a row named by its History digest');
  assert.ok(state.transactions.some((row) => /^apple_pay_review_source_/.test(row.smsKey)), 'a row from Apple Pay');
  const moved = await movedToAnotherPhone(state, 'transfers');
  assertSameLedger(moved.state, state, 'transfers');
});

test('a payment typed in by hand keeps the message it was told by, and that message stays told on the next phone', async () => {
  const review = build('alert-review-tray');
  const promotion = build('review-promotion');
  let state = apply(device(),
    { type: 'addAccount', account: { id: 'acc-bank', name: 'Current account', kind: 'bank', bankName: 'ADCB', last4: '1234', openingFils: 100_000, color: '#0b5' } },
    { type: 'addAccount', account: { id: 'acc-cash', name: 'Cash', kind: 'cash', openingFils: 0, color: '#555' } },
    { type: 'setAccountBalance', id: 'acc-cash', fils: 90_000, ts: NOW - 30 * DAY },
    { type: 'addBill', bill: { id: 'bill-gym', title: 'Gym', category: 'other', amountFils: 4_200, dueDay: 9, paidMonths: [], accountId: 'acc-cash' } },
    { type: 'markBillPaid', id: 'bill-gym', month: '2026-11', transaction: manual('tx-gym', { ts: undefined, title: 'Gym', category: 'other', accountId: 'acc-cash', date: '2026-11-10' }) });
  const typed = plain(state.transactions[0]);
  const cash = (ledger) => build('balances').reliableBalanceFils(ledger, ledger.accounts.find((row) => row.id === 'acc-cash'));
  const balance = cash(state);
  assert.equal(typeof balance, 'number', 'the cash balance is known');
  const alert = { kind: 'transaction', type: 'expense', amountFils: 4_200, currency: 'AED', merchant: 'FITNESS FIRST DUBAI', categoryGuess: 'other',
    date: '2026-11-10', smsTs: NOW, channel: 'push', card: { kind: 'account', last4: '1234' }, bankHint: 'ADCB' };
  const read = (rows, ledger) => buildImportPlan(rows, ledger, NOW, new Date(NOW + 60_000));
  const [near] = read([alert], state).walletNearMatches;
  const tray = review.admitPreparedReviewAlert(state.reviewTray, near.review, NOW + 60_000).state;
  const recordedPayment = promotion.recordedPaymentBinding({ ...state, reviewTray: tray }, near.review.id);
  state = apply(state, { type: 'setReviewTray', recordedPayment, reviewTray: review.resolveReviewAlert(tray, near.review.id, 'duplicate', NOW + 90_000) });
  assert.deepEqual(plain(state.transactions[0].absorbedSmsKeys), [`s${NOW}-4200`], 'a notice is named by its clock and amount');
  assert.deepEqual({ ...plain(state.transactions[0]), absorbedSmsKeys: undefined }, { ...typed, absorbedSmsKeys: undefined });
  assert.equal(cash(state), balance, 'and still known');
  assert.deepEqual(state.bills[0].paidMonths, ['2026-11'], 'the bill it paid stays paid');
  const moved = await movedToAnotherPhone(state, 'typed and told');
  assertSameLedger(moved.state, state, 'typed and told');
  const again = read([{ ...alert, smsTs: NOW + 9_000, channel: 'inbox', sourceEventId: 'a7' }], moved.state);
  assert.equal(again.txCount, 0, 'the bank\'s text about it');
  assert.equal(again.walletNearMatches.length, 0);
});

test('a payment told by two apps keeps the app and the other notice, and both stay told on the next phone', async () => {
  const notice = (sender, merchant, words, seconds) => ({ kind: 'transaction', type: 'expense', amountFils: 2_340, currency: 'AED', merchant,
    categoryGuess: 'shopping', date: '2026-11-10', smsTs: NOW + seconds * 1000, channel: 'push', card: null, sender, raw: `${sender} ${words}` });
  const both = [notice('PayPal', 'Zalando', 'You paid AED 23.40 to Zalando', 0),
    notice('Sparkasse', 'Europe S.a.r.l', 'Kontowecker -23,40 AED PayPal Europe S.a.r.l. Zalando', 6)];
  const state = captured(captured(device(), { rows: [both[0]] }), { rows: [both[1]] });
  assert.deepEqual(state.transactions.map((row) => [row.title, row.noticeApp, [...row.absorbedSmsKeys]]), [['Zalando', 'PayPal · Sparkasse', [`s${NOW + 6000}-2340`]]]);
  const moved = await movedToAnotherPhone(state, 'told by two apps');
  assertSameLedger(moved.state, state, 'told by two apps');
  assert.equal(captured(moved.state, { rows: both, at: NOW + 60_000 }).transactions.length, 1, 'both notices again');
  // An app's name, never a message.
  const named = (noticeApp) => isValidBackupState({ transactions: [{ ...plain(state.transactions[0]), noticeApp }] });
  assert.equal(named('a'.repeat(120)), true);
  for (const wrong of ['a'.repeat(121), 7, null, {}]) assert.equal(named(wrong), false, JSON.stringify(wrong));
});

test('an amount the person corrected keeps what the message said, here and on the next phone', async () => {
  const notice = { kind: 'transaction', type: 'expense', amountFils: 2_000, currency: 'AED', merchant: 'Costa', categoryGuess: 'dining',
    date: '2026-11-10', smsTs: NOW, channel: 'push', card: { kind: 'credit', last4: '4821' }, bankHint: 'Emirates NBD', sender: 'EmiratesNBD' };
  const before = captured(device(), { rows: [notice] });
  const [{ id }] = before.transactions;
  const edit = (state, patch) => apply(state, { type: 'editTransaction', id, patch }).transactions[0];
  const tipped = apply(before, { type: 'editTransaction', id, patch: { amountFils: 2_300 } });
  assert.deepEqual([tipped.transactions[0].amountFils, tipped.transactions[0].announcedFils], [2_300, 2_000]);
  assert.equal(edit(tipped, { amountFils: 2_500 }).announcedFils, 2_000, 'corrected twice');
  for (const row of [edit(tipped, { amountFils: 2_000 }), edit(before, { title: 'Coffee' })]) assert.equal('announcedFils' in row, false);
  // Typed by hand, or a line of a statement: no message of an amount stands behind it.
  for (const row of [manual(id), manual(id, { source: 'sms', captureSource: 'pdf', statementImportId: 'f'.repeat(32), statementRowIndex: 1 })]) {
    assert.equal('announcedFils' in edit({ ...before, transactions: [row] }, { amountFils: 9 }), false);
  }
  const moved = await movedToAnotherPhone(tipped, 'corrected amount');
  assertSameLedger(moved.state, tipped, 'corrected amount');
  const [after, ...more] = captured(moved.state, { rows: [{ ...notice, channel: 'inbox', smsTs: NOW + 40_000, sourceEventId: 'a7' }], at: NOW + 60_000 }).transactions;
  assert.deepEqual([after.amountFils, after.smsKey, more.length], [2_300, `ha7t${NOW + 40_000}`, 0], 'the bank\'s text still says 20.00');
  for (const wrong of [0, -5, 2.5, '2000', null]) {
    assert.equal(isValidBackupState({ transactions: [{ ...plain(tipped.transactions[0]), announcedFils: wrong }] }), false, String(wrong));
  }
});

test('a day\'s rate that arrives late never replaces an amount the person set', () => {
  const abroad = manual('tx-abroad', { source: 'sms', smsKey: 'ha9t1', amountFils: 7_345, originalAmountMinor: 2_000, originalCurrency: 'USD', originalMinorUnits: 100,
    originalExponent: 2, fxRate: 3.6725, fxRateDate: '2026-11-10', fxSource: 'fallback' });
  const update = { id: 'tx-abroad', amountFils: 7_400, fxRate: 3.7, fxRateDate: '2026-11-10', fxSource: 'reference' };
  const later = (row) => apply({ ...device(), transactions: [row] }, { type: 'applyFxUpdates', updates: [update] }).transactions[0].amountFils;
  assert.equal(later(abroad), 7_400);
  assert.equal(later(apply({ ...device(), transactions: [abroad] }, { type: 'editTransaction', id: 'tx-abroad', patch: { amountFils: 7_512 } }).transactions[0]), 7_512);
});

test('a ledger with Checking and balance-proven rows comes back unchanged, tombstones included', async () => {
  const before = worldLedger();
  assert.equal(before.transactions.length, 2);
  assert.ok(before.bestEffortUndone.length >= 1, 'the undone row left its tombstone');
  const moved = await movedToAnotherPhone(before, 'worldwide ledger');
  assertSameLedger(moved.state, before, 'worldwide ledger');
});

test('what belongs to this phone stays out of the file: Review, proofs, counts, learned formats, card links', () => {
  const learned = manual('tx-learned', { source: 'sms', smsKey: 'a9', learnedFormatId: `lb_${'c'.repeat(32)}`,
    bestEffort: { v: 1, format: 'universal:purchase:debit', market: 'GB' } });
  const state = { ...gulfLedger(), checkingCorrections: [{ id: 'x' }], applePayCardLinks: [{ cardOrPass: 'Card', accountId: 'acc-card', linkedAt: 1 }] };
  const data = JSON.parse(exportBackup({ ...state, transactions: [learned, ...state.transactions] })).data;
  for (const key of ['reviewTray', 'templateInduction', 'usageCounts', 'formatLibrary', 'privateAlertFormats', 'applePayCardLinks',
    'checkingCorrections', 'pro', 'founderPro', 'trialStartTs', 'hydrated']) assert.equal(key in data, false, key);
  assert.equal(data.transactions[0].id, 'tx-learned');
  assert.equal('learnedFormatId' in data.transactions[0], false, 'the row travels without its device-keyed format id');
  assert.equal(isValidBackupState(data), true);
});

test('of Review only the person\'s answers go along: which message, when, how much and which way, never a word of it', () => {
  const at = Date.UTC(2026, 11, 19, 9);
  const answer = { sourceKey: 'android_message_review_source_a41', resolvedAt: at, expiresAt: at + 90 * 86_400_000, outcome: 'dismissed',
    said: { at, amounts: ['PLN:2:2340'], side: 'debit' } };
  const data = JSON.parse(exportBackup({ ...gulfLedger(), reviewTray: { templateRules: [{ title: 'Taught' }],
    pending: [{ kind: 'universal', id: 'q', sourceKey: 'android_message_review_source_a42', event: { merchant: { value: 'Secret Shop' } },
      possible: { text: 'You paid 23,40 at Secret Shop' } }],
    tombstones: [answer, { ...answer, sourceKey: 'android_message_review_source_a43', outcome: 'evicted' }, // Wafra's own note
      { ...answer, sourceKey: `arc1_${'d'.repeat(64)}` }], // named with this phone's key
  } })).data;
  assert.deepEqual(data.reviewAnswers, [answer]);
  assert.doesNotMatch(JSON.stringify(data), /Secret|Taught|a42/);
  assert.equal(isValidBackupState(data), true);
});

test('a backup 1.0.8 already wrote, with both markers in it, restores', () => {
  // The shape of a 1.0.8 Android export, written out by hand: nothing here
  // passes through this build's own writer or list.
  const saved = JSON.stringify({ app: 'wafra', version: 1, exportedAt: '2026-12-20T08:00:00.000Z', data: {
    ledgerMoney: PLN, accounts: [{ id: 'acc-1', name: 'Konto', kind: 'bank', openingFils: 0, color: '#123456' }],
    transactions: [
      { type: 'expense', amountFils: 2340, category: 'groceries', accountId: 'acc-1', title: 'Biedronka', date: '2026-12-19', ts: Date.UTC(2026, 11, 19, 9),
        source: 'sms', smsKey: `ha41t${Date.UTC(2026, 11, 19, 9)}`, bestEffort: { v: 1, format: 'checking:purchase:debit', market: 'PL' }, id: 'tx-1' },
      { type: 'income', amountFils: 450000, category: 'other', accountId: 'acc-1', title: 'Incoming transfer', date: '2026-12-18', ts: Date.UTC(2026, 11, 18, 9),
        source: 'sms', smsKey: `ha40t${Date.UTC(2026, 11, 18, 9)}`, bestEffort: { v: 1, format: 'balance:transfer:credit', market: 'PL' }, id: 'tx-2' },
    ],
    bestEffortUndone: ['ha39t1766000000000'], budgets: [], bills: [], cardDues: [], goals: [], statementCoverage: [], customCategories: [],
    merchantOverrides: {}, billAliases: {}, accountHints: {}, trustedNotificationPackages: [], notSubscriptions: [], onboarded: true,
    userName: '', appLock: false, onlineLogosEnabled: true, hideWidgetAmountsWhenLocked: true, monthStartDay: 1, privateMode: false,
    captureOptOut: false, dailySummary: false, marketId: 'ZZ', country: 'PL', language: 'en', languagePreference: 'system', themePreference: 'system',
    lastScanTs: Date.UTC(2026, 11, 19, 9), historyImport: null, parserVersion: 50, recentRereadParserVersion: 76,
    onboardingPlan: null, onboardingProfile: null, onboardingCurrencyEvidence: 'PLN',
  } });
  const restored = store.parseBackupForRestore(saved);
  assert.ok(restored, 'the file is accepted');
  assert.deepEqual(plain(restored.transactions), JSON.parse(saved).data.transactions, 'rows and markers are exactly as saved');
});

// ── 4. Other ledgers the reducer can leave behind ──────────────────────────

test('a paid bill whose payment was re-filed as Investing or Cash withdrawal still restores', async () => {
  // Neither counts as spending, and the check used to demand spending of every
  // row holding a "Mark paid" claim. The bill stays paid on the phone, so the
  // file has to be able to say so.
  for (const category of ['investing', 'cash-withdrawal']) {
    const before = apply(device(),
      { type: 'addAccount', account: { id: 'acc-bank', name: 'Bank', kind: 'bank', openingFils: 0, color: '#0b5' } },
      { type: 'addBill', bill: { id: 'bill-save', title: 'Savings plan', category: 'other', amountFils: 4_200, dueDay: 9, paidMonths: [] } },
      { type: 'markBillPaid', id: 'bill-save', month: '2026-11', transaction: manual('tx-save', { title: 'Savings plan', category: 'other' }) },
      { type: 'editTransaction', id: 'tx-save', patch: { category } });
    assert.deepEqual(before.bills[0].paidMonths, ['2026-11']);
    const moved = await movedToAnotherPhone(before, category);
    assertSameLedger(moved.state, before, category);
  }
  // A claim on anything "Mark paid" could never have written is still refused.
  const bill = { id: 'b', title: 'Rent', category: 'rent', amountFils: 5, dueDay: 9, paidMonths: ['2026-11'] };
  const claim = (fields) => isValidBackupState({ bills: [bill], transactions: [manual('t', { billPayment: { billId: 'b', month: '2026-11' }, ...fields })] });
  assert.equal(claim({}), true);
  for (const fields of [{ source: 'sms', smsKey: 'a1' }, { type: 'income', category: 'other' }, { isTransfer: true }]) assert.equal(claim(fields), false, JSON.stringify(fields));
});

test('every alert in the launch corpus that Wafra stores can be backed up', () => {
  // The parser, planner and reducer decide which fields a stored row carries.
  // If any of them learns to write something the check refuses, this fails.
  const { runCapturePath, OBSERVED_AT } = require('../../universal-launch-eval/evaluate.cjs');
  const { currencyMinorUnits } = build('currency-metadata');
  const dir = path.join(ROOT, 'scripts/universal-launch-eval/corpus');
  let stored = 0;
  for (const name of fs.readdirSync(dir).filter((file) => file.endsWith('.json')).sort()) {
    const file = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    const rows = Array.isArray(file) ? file : file.rows ?? [];
    for (const row of rows) {
      if (!row.body || !row.country || !row.ledger) continue;
      const capture = runCapturePath(row, 'android-sms');
      if (!capture.accepted.length) continue;
      const empty = device({ schemaVersion: 2, currency: row.ledger, exponent: currencyMinorUnits(row.ledger) }, row.country);
      const parsed = capture.accepted.map((item, index) => ({ raw: row.body, ...item, sender: row.sender ?? '', smsTs: OBSERVED_AT, channel: 'inbox', sourceEventId: `a${1000 + index}` }));
      const plan = buildImportPlan(parsed, empty, OBSERVED_AT, new Date(OBSERVED_AT));
      const next = reducer(empty, { type: 'importBatch', ...materializeImportBatch(plan.batch, empty, makeId) });
      stored += next.transactions.length;
      assert.equal(isValidBackupState(JSON.parse(exportBackupData(next))), true, `${name} ${row.id}`);
    }
  }
  assert.ok(stored >= 100, `the corpus was really stored (${stored} rows)`);
});

/** The exporter's data without re-parsing store.tsx for every corpus row. */
function exportBackupData(state) {
  const { hydrated: _h, reviewTray: _r, privateAlertFormats: _p, templateInduction: _t, usageCounts: _u, formatLibrary: _f, ...data } = state;
  return JSON.stringify(data);
}
