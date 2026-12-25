'use strict';
/**
 * Ask Wafra in Arabic. When the app language is Arabic, every answer, label,
 * chip, suggestion and follow-up is Arabic. Latin letters may appear only in a
 * name from the person's own ledger, in a currency code, or in one of the
 * proper names listed in PROPER_NAMES.
 *
 * Names must also sit in their own bidi isolate inside a sentence, so the
 * check removes only isolated names; a name glued into Arabic text fails.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const loadTypescript = require('./load-typescript.cjs');

const root = path.resolve(__dirname, '../../..');
const i18n = require('../build/i18n.js');
const seed = require('../build/seed.js');
const { formatAED } = require('../build/format.js');

// The assistant's own modules run from source; everything under them is the shared build.
const OWNED = new Set(['wafra-assistant', 'assistant-copy', 'assistant-answer-copy', 'assistant-screen-copy',
  'assistant-patterns', 'assistant-spending-analysis', 'local-assistant-grounding']);
const cache = new Map();
function load(name) {
  if (cache.has(name)) return cache.get(name);
  const file = path.join(root, 'src/lib', `${name}.ts`), deps = {};
  for (const [, key] of fs.readFileSync(file, 'utf8').matchAll(/from '(@\/lib\/[^']+)'/g)) {
    const dep = key.slice('@/lib/'.length), built = path.join(root, 'scripts/test/build', `${dep}.js`);
    if (OWNED.has(dep)) deps[key] = load(dep);
    else if (fs.existsSync(built)) deps[key] = require(built);
  }
  const loaded = loadTypescript(file, deps);
  cache.set(name, loaded);
  return loaded;
}
const engine = load('wafra-assistant');
const copy = load('assistant-copy');
const grounding = load('local-assistant-grounding');

const plain = (value) => JSON.parse(JSON.stringify(value));
const inLanguage = (language, run) => {
  const before = i18n.getLanguage();
  i18n.setLanguage(language);
  try { return run(); } finally { i18n.setLanguage(before); }
};

// Proper names Wafra itself may write in Latin letters inside an Arabic answer. Add one only on purpose.
const PROPER_NAMES = ['Wafra', 'Pro'];
const now = new Date(2026, 8, 20, 12, 0, 0);
const september = { mode: 'month', key: '2026-09' };

function demo(language = 'ar') {
  const transactions = seed.generateSeedTransactions(now);
  return { language, accounts: seed.generateSeedAccounts(now, transactions), transactions,
    cardDues: seed.generateSeedCardDues(now, transactions), bills: seed.SEED_BILLS, budgets: seed.SEED_BUDGETS,
    notSubscriptions: [], cancelledSubscriptions: {}, customCategories: [], monthStartDay: 1 };
}

const account = (id, name, kind, extra = {}) => ({ id, name, kind, openingFils: 0, color: '#000', ...extra });
const tx = (id, date, title, amountFils, category = 'dining', type = 'expense', accountId = 'bank-1', extra = {}) =>
  ({ id, date, title, amountFils, category, type, accountId, source: 'sms', ...extra });
const schoolTrips = `custom:expense:${'a'.repeat(32)}`;
/** Every shape the demo does not have: generic titles, duplicates, outliers, splits, several cards, rows without an account. */
function edge(changes = {}) {
  return { language: 'ar', monthStartDay: 1, budgets: [], notSubscriptions: [], cancelledSubscriptions: {},
    customCategories: [{ id: schoolTrips, name: 'School Trips', type: 'expense' }],
    historyImport: { status: 'complete' },
    accounts: [account('bank-1', 'Everyday', 'bank'), account('visa', 'Visa', 'card', { cardType: 'credit', last4: '4821' }),
      account('mc', 'Mastercard', 'card', { cardType: 'credit', last4: '9911', snapshotKind: 'outstanding', snapshotFils: 90000 }),
      account('deb', 'Debit Plus', 'card', { cardType: 'debit', last4: '1111' }),
      // Named in Arabic, with the noun a sentence would otherwise put in front of the name.
      account('salary', 'حساب الراتب', 'bank'), account('rajhi', 'بطاقة الراجحي', 'card', { cardType: 'credit', last4: '7007' })],
    transactions: [
      tx('a1', '2026-09-02', 'Talabat', 3000), tx('a2', '2026-09-05', 'Talabat', 2000), tx('a3', '2026-09-06', 'Carrefour', 1000, 'groceries'),
      tx('a4', '2026-09-01', 'Salary', 20000, 'salary', 'income'), tx('a5', '2026-08-05', 'Talabat', 2000),
      tx('a6', '2026-09-07', 'ATM withdrawal', 50000, 'cash-withdrawal'), tx('a7', '2026-09-08', 'Big Shop', 9000, 'shopping', 'expense', 'visa'),
      tx('a8', '2026-07-08', 'Big Shop', 1000, 'shopping', 'expense', 'visa'), tx('b1', '2026-09-08', 'مكتبة جرير', 4000, 'education'),
      tx('b2', '2026-09-09', '', 700, 'other'), tx('b3', '2026-09-09', 'Museum', 2500, schoolTrips), tx('b4', '2026-08-15', 'Landlord', 100000, 'rent'),
      tx('a9', '2026-09-09', 'Split shop', 10000, 'groceries', 'expense', 'bank-1',
        { splits: [{ category: 'groceries', amountFils: 6000 }, { category: 'home-services', amountFils: 4000 }] }),
      tx('fx', '2026-09-09', 'Paris Metro', 900, 'travel', 'expense', 'visa', { originalCurrency: 'EUR', originalAmountMinor: 225 }),
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => tx(`u${i}`, `2026-0${i < 5 ? 7 : 8}-${10 + i}`, 'Corner Cafe', 1000 + i)),
      tx('u9', '2026-09-12', 'Corner Cafe', 9000),
      ...['2026-04-03', '2026-05-03', '2026-06-03', '2026-07-03', '2026-08-03'].map((date, i) => tx(`r${i}`, date, 'Gym Club', 5000, 'health')),
      tx('r9', '2026-09-03', 'Gym Club', 8000, 'health'),
      tx('d1', '2026-09-10', 'Fuel Stop', 7000, 'transport', 'expense', 'visa', { smsKey: 's1789000000000-abc', ts: Date.UTC(2026, 8, 10, 8, 0, 0) }),
      tx('d2', '2026-09-10', 'Fuel Stop', 7000, 'transport', 'expense', 'visa', { smsKey: 's1789000000001-abd', ts: Date.UTC(2026, 8, 10, 8, 1, 0) }),
      // Wafra could not tell which account these belong to.
      tx('o1', '2026-09-11', 'Orphan', 500, 'other', 'expense', '__unassigned-transaction__'),
      tx('o2', '2026-09-11', 'Refund Desk', 900, 'salary', 'income', '__unassigned-income__'),
    ],
    bills: [{ id: 'b1', title: 'DEWA Bill', category: 'utilities', amountFils: 45000, dueDay: 25, paidMonths: [] },
      { id: 'b2', title: 'Du Internet', category: 'telecom', amountFils: 38900, dueDay: 10, paidMonths: ['2026-09'] },
      { id: 'b3', title: 'فاتورة الكهرباء', category: 'utilities', amountFils: 21000, dueDay: 28, paidMonths: [] }],
    cardDues: [{ id: 'cd1', accountId: 'visa', totalDueFils: 16000, minDueFils: 1000, dueDate: '2026-09-28', paidFils: 0 },
      { id: 'cd0', accountId: 'visa', totalDueFils: 5000, minDueFils: 1000, dueDate: '2026-08-28', paidFils: 0, settledAt: '2026-08-25' },
      { id: 'cd2', accountId: 'rajhi', totalDueFils: 30000, minDueFils: 3000, dueDate: '2026-09-30', paidFils: 0 }],
    ...changes };
}
const empty = (changes = {}) => edge({ transactions: [], bills: [], cardDues: [], accounts: [], historyImport: undefined, ...changes });

/** Names the ledger itself supplies. A generic title Wafra wrote ("ATM withdrawal") has an Arabic form and is not one. */
function ledgerNames(state) {
  const names = new Set(PROPER_NAMES);
  for (const row of state.transactions) if (i18n.structuralTitleLabel(row.title, 'ar') === row.title && row.title.trim()) names.add(row.title.trim());
  for (const item of state.accounts) {
    names.add(item.name);
    names.add(`${item.name} · ${item.last4}`);
    if (item.bankName) names.add(item.bankName);
  }
  for (const bill of state.bills) names.add(bill.title);
  for (const category of state.customCategories ?? []) { names.add(category.name); names.add(category.name.toLowerCase()); }
  return names;
}

/** Latin words left once currency codes and isolated (or whole-line) ledger names are removed. */
function latinWords(text, names) {
  if (names.has(text.replace(/[\u2066-\u2069]/g, '').trim())) return [];
  return text
    .replace(/\u2068([^\u2066-\u2069]*)\u2069/g, (run, inner) => (names.has(inner) ? ' ' : run))
    .replace(/\u00a0(?:AED|SAR|USD|EUR|GBP|KWD)\b/g, ' ')
    .match(/[A-Za-z]+/g) ?? [];
}

/** Everything an answer puts on screen or hands to a screen reader, in the form the screen shows it. */
function shown(answer, request) {
  const label = (question) => copy.assistantQuestionLabel(question, 'ar');
  const line = (text) => copy.assistantText(text, 'ar');
  const proof = (groups) => (groups ?? []).flatMap((group) => [group.label, ...group.accountNames, ...Object.values(group.effectiveAccountNames ?? {})]);
  return [
    line(answer.title), answer.headline, answer.meta && line(answer.meta), line(answer.body),
    ...(answer.facts ?? []).flatMap((fact) => [line(fact.label), fact.value]),
    ...proof(answer.evidence),
    ...(answer.findings ?? []).flatMap((finding) => [line(finding.title), line(finding.body),
      ...(finding.question ? [label(finding.question)] : []), ...proof(finding.evidence)]),
    ...(answer.coverage?.notes ?? []).map(line),
    ...(answer.payments ?? []).map((payment) => i18n.structuralTitleLabel(payment.title, 'ar')),
    ...(answer.suggestions ?? []).map(label),
    ...(request ? engine.assistantFollowUpQuestions(request).map(label) : []),
  ].filter((text) => text !== undefined && text !== '');
}

function assertArabic(answer, request, state, context) {
  const names = ledgerNames(state);
  for (const text of shown(answer, request)) {
    assert.deepEqual(latinWords(text, names), [], `${context}: Latin words in "${text}"`);
    assert.doesNotMatch(text, /undefined|null|NaN|\[object/, `${context}: broken text "${text}"`);
    assert.doesNotMatch(text, /[٠-٩]/, `${context}: digits must be Western in "${text}"`);
    assert.doesNotMatch(text, /[,;?](?![^\u2066-\u2068]*\u2069)/, `${context}: Latin punctuation in "${text}"`);
  }
}

const periods = [september, { mode: 'month', key: '2026-08' }, { mode: 'month', key: '2025-01' },
  { mode: 'range', from: '2026-09-01', to: '2026-09-10' }, { mode: 'range', from: '2026-09-02', to: '2026-09-02' },
  { mode: 'range', from: '2025-12-20', to: '2026-01-05' }, { mode: 'year', year: 2026 }, { mode: 'all' }];

/** Every calculation Wafra can run, over every kind of period, with and without filters. */
function requests(state) {
  const out = [{ tool: 'help' }, { tool: 'subscriptions' }, { tool: 'upcoming-payments' }];
  const merchants = [...new Set(state.transactions.map((row) => row.title).filter(Boolean))].slice(0, 14);
  for (const period of periods) {
    for (const tool of ['spending-total', 'income-total', 'top-merchants', 'top-categories', 'largest-purchases', 'daily-average',
      'net-income-spending', 'cash-outflow', 'month-forecast', 'recurring-changes', 'unusual-charges', 'possible-duplicates',
      'money-review', 'data-coverage', 'compare-periods']) out.push({ tool, period });
    for (const baseline of ['highest-month', 'typical-month', 'closest-month', 'last-similar-month']) out.push({ tool: 'historical-baseline', period, baseline });
    for (const accountKind of ['all', 'bank', 'card']) for (const metric of ['amount', 'count']) out.push({ tool: 'top-accounts', period, accountKind, metric });
    if (state.accounts.length > 1) out.push({ tool: 'compare-accounts', period, leftAccountId: state.accounts[0].id, rightAccountId: state.accounts[1].id });
    for (const merchant of merchants) out.push({ tool: 'merchant-breakdown', period, merchant });
    for (const category of ['groceries', 'rent', 'other', 'cash-withdrawal', 'home-services', 'charity',
      ...(state.customCategories ?? []).map((item) => item.id)]) {
      out.push({ tool: 'category-breakdown', period, category }, { tool: 'compare-periods', period, category }, { tool: 'spending-total', period, category });
    }
    out.push({ tool: 'spending-total', period, excludedCategories: ['rent'] }, { tool: 'spending-total', period, accountIds: ['gone'] },
      { tool: 'spending-total', period, merchant: 'Nobody' }, { tool: 'spending-total', period, merchant: '' }, { tool: 'spending-total', period, categories: [] },
      { tool: 'spending-total', period, category: 'gone' }, { tool: 'spending-total', period, merchant: 'Talabat', merchants: ['Talabat'] },
      { tool: 'net-income-spending', period, category: 'rent' }, { tool: 'unusual-charges', period, category: 'rent' });
  }
  for (const withinDays of [1, 2, 7, 30, 90]) out.push({ tool: 'upcoming-payments', withinDays });
  for (const accountKind of ['all', 'bank', 'card', 'credit-card', 'debit-card']) {
    for (const bankName of [undefined, 'FAB', 'Emirates NBD']) out.push({ tool: 'account-inventory', accountKind, ...(bankName ? { bankName } : {}) });
  }
  const months = [undefined, '2026-09', '2026-08', '2026-01'];
  for (const monthKey of months) out.push({ tool: 'credit-card-settlement-summary', ...(monthKey ? { monthKey } : {}) });
  for (const query of ['summary', 'remaining', 'payments', 'paid-date']) {
    for (const id of [...state.accounts.map((item) => item.id), 'gone']) {
      for (const monthKey of months) out.push({ tool: 'obligation-status', obligation: 'card', accountId: id, query, ...(monthKey ? { monthKey } : {}) });
    }
    for (const id of [...state.bills.map((item) => item.id), 'gone']) out.push({ tool: 'obligation-status', obligation: 'bill', billId: id, query });
  }
  return out;
}

const ledgers = { demo, edge, empty, 'empty with accounts': () => empty({ accounts: edge().accounts }),
  'import running': () => edge({ historyImport: { status: 'running' } }), 'import paused': () => edge({ historyImport: { status: 'paused' } }),
  'import failed': () => edge({ historyImport: { status: 'failed' } }),
  'one settled card': () => edge({ accounts: edge().accounts.filter((item) => item.id === 'visa'), cardDues: [edge().cardDues[1]] }) };

for (const [name, build] of Object.entries(ledgers)) {
  test(`every calculation answers fully in Arabic: ${name} ledger`, () => inLanguage('ar', () => {
    const state = build();
    for (const request of requests(state)) {
      const context = `${name} ${JSON.stringify(request)}`;
      // A bank named only in the question is the person's own word, so it may stay as typed.
      const known = request.bankName ? { ...state, accounts: [...state.accounts, account('asked', request.bankName, 'bank')] } : state;
      assertArabic(engine.executeAssistantTool(state, request, now), request, known, context);
    }
  }));
}

/** What the assistant screen does with a typed question, minus the optional on-device model. */
function ask(state, question, previous = null, previousAnswer) {
  const correction = engine.planAssistantCorrection(state, question, previousAnswer);
  if (correction) {
    if (correction.kind !== 'clarification') return { correction: plain(correction) };
    const request = { tool: 'help', clarification: correction.body, suggestions: correction.suggestions };
    return { request, answer: engine.executeAssistantTool(state, request, now) };
  }
  return engine.runWafraAssistant(state, grounding.normalizeLocalAssistantQuestion(question), now, previous, september);
}

test('a broad set of questions typed in Arabic is answered in Arabic', () => inLanguage('ar', () => {
  const state = demo();
  const asked = [
    // spending by month, in total and compared
    ['كم أنفقت؟', 'spending-total'], ['كم صرفت هذا الشهر؟', 'spending-total'], ['لماذا تغيّر إنفاقي؟', 'compare-periods'],
    ['كم أنفقت في أغسطس 2026؟', 'spending-total'], ['كم أنفقت في أغسطس ٢٠٢٦؟', 'spending-total'],
    ['كم أنفقت دون الإيجار؟', 'spending-total'], ['ما أعلى شهر لدي؟', 'historical-baseline'], ['متى أنفقت هذا المبلغ آخر مرة؟', 'historical-baseline'],
    // category, shop, average, biggest
    ['كم أنفقت على البقالة؟', 'category-breakdown'], ['لماذا تغيّر إنفاقي على المطاعم؟', 'compare-periods'],
    ['كم أنفقت لدى Carrefour؟', 'merchant-breakdown'], ['ما متوسط إنفاقي اليومي؟', 'daily-average'], ['ما أكبر مشترياتي؟', 'largest-purchases'],
    ['لدى أي التجار أنفقت أكثر؟', 'top-merchants'], ['ما أعلى فئات إنفاقي؟', 'top-categories'],
    // bills, cards, subscriptions, income
    ['ما الدفعات المستحقة قريباً؟', 'upcoming-payments'], ['ما المستحق خلال الأيام السبعة القادمة؟', 'upcoming-payments'],
    ['هل دفعت فاتورة DEWA Bill؟', 'obligation-status'], ['اعرض بطاقاتي الائتمانية', 'account-inventory'], ['هل سدّدت بطاقتي الائتمانية؟', 'obligation-status'],
    ['ما اشتراكاتي؟', 'subscriptions'], ['أي الخصومات المتكررة تغيّرت؟', 'recurring-changes'], ['كم بلغ دخلي؟', 'income-total'],
    ['هل هناك شيء غير معتاد؟', 'money-review'], ['ما الفترة التي يغطيها سجلي؟', 'data-coverage'], ['ما توقّع إنفاقي لهذا الشهر؟', 'month-forecast'],
    // balance, limits, an unknown shop, and questions outside what Wafra answers
    ['كم رصيدي الآن؟', 'help'], ['كم بقي من حدود الإنفاق؟', 'help'], ['كم أنفقت لدى متجر غير موجود إطلاقاً؟', 'help'],
    ['هل أشتري سيارة؟', 'help'], ['شكراً', 'help'],
  ];
  for (const [question, tool] of asked) {
    const { request, answer } = ask(state, question);
    assert.equal(request.tool, tool, `${question} was understood as ${JSON.stringify(request)}`);
    assertArabic(answer, request, state, question);
    assert.equal(copy.assistantQuestionLabel(question, 'ar'), question, 'the question itself is shown as typed');
  }
}));

test('questions about an empty ledger are answered in Arabic', () => inLanguage('ar', () => {
  const state = empty();
  for (const question of ['كم أنفقت؟', 'كم بلغ دخلي؟', 'ما اشتراكاتي؟', 'ما الدفعات المستحقة قريباً؟', 'ما أكبر مشترياتي؟', 'لماذا تغيّر إنفاقي؟',
    'ما أعلى شهر لدي؟', 'اعرض بطاقاتي الائتمانية', 'هل هناك شيء غير معتاد؟', 'أي حساب استخدمته أكثر؟']) {
    const { request, answer } = ask(state, question);
    assert.notEqual(request.tool, 'help', question);
    assertArabic(answer, request, state, question);
  }
}));

/** Every question the app can offer, collected from the code that offers it. */
function offeredQuestions(state) {
  const offered = new Set();
  const add = (list) => (list ?? []).forEach((question) => offered.add(question));
  for (const period of periods) add(engine.suggestedAssistantQuestions(state, period, now));
  for (const request of requests(state)) {
    const answer = engine.executeAssistantTool(state, request, now);
    add(answer.suggestions);
    add(engine.assistantFollowUpQuestions(request));
  }
  const planned = ['Did I settle my credit card?', 'Did I pay my bill?', 'spending from my savings account', 'How much did I spend on coffee?'];
  for (const question of planned) add(engine.planAssistantQuestion(state, question, now).suggestions);
  const talabat = engine.executeAssistantTool(state, { tool: 'merchant-breakdown', period: { mode: 'all' }, merchant: state.transactions[0]?.title ?? 'x' }, now);
  add(engine.planAssistantCorrection(state, 'this is groceries', talabat)?.suggestions);
  const total = engine.executeAssistantTool(state, { tool: 'spending-total', period: september }, now);
  add(engine.planAssistantCorrection(state, 'this is groceries', total)?.suggestions);
  add(engine.planAssistantCorrection(state, 'that is not a subscription', total)?.suggestions);
  return [...offered];
}

test('every question the app offers has an Arabic label, and typing that label asks the same question', () => inLanguage('ar', () => {
  for (const [name, state] of [['demo', demo()], ['edge', edge()]]) {
    const names = ledgerNames(state), offered = offeredQuestions(state);
    assert.ok(offered.length > 40, `${offered.length} offered questions collected`);
    const previous = { tool: 'spending-total', period: september };
    const previousAnswer = engine.executeAssistantTool(state, { tool: 'merchant-breakdown', period: september, merchant: name === 'demo' ? 'Carrefour' : 'Talabat' }, now);
    for (const question of offered) {
      const label = copy.assistantQuestionLabel(question, 'ar');
      assert.deepEqual(latinWords(label, names), [], `${question} is shown as "${label}"`);
      assert.match(label, /[\u0600-\u06ff]/, `${question} has no Arabic label`);
      // Isolates are invisible, so a person typing the label back leaves them out.
      const typed = label.replace(/[\u2066-\u2069]/g, '');
      for (const text of [label, typed, typed.replace(/؟$/, ''), typed.replace(/أ|إ/g, 'ا')]) {
        assert.deepEqual(plain(engine.planAssistantQuestion(state, grounding.normalizeLocalAssistantQuestion(text), now, previous, september)),
          plain(engine.planAssistantQuestion(state, question, now, previous, september)), `"${text}" is not understood as "${question}"`);
        assert.deepEqual(plain(engine.planAssistantCorrection(state, text, previousAnswer) ?? null),
          plain(engine.planAssistantCorrection(state, question, previousAnswer) ?? null), `"${text}" does not correct like "${question}"`);
      }
    }
  }
}));

test('the questions other screens open Ask Wafra with have Arabic labels', () => {
  const words = copy.assistantCopyFor('ar'), names = new Set(['Talabat', 'Freelance Project', 'مكتبة جرير']);
  const label = (question) => copy.assistantQuestionLabel(question, 'ar');
  assert.equal(label(words.spendingChangedQuestion), 'لماذا تغيّر إنفاقي؟');
  assert.equal(label(words.categoryChangedQuestion('rent')), 'لماذا تغيّر إنفاقي على الإيجار؟');
  assert.equal(label(words.categoryChangedQuestion('Other')), 'لماذا تغيّر إنفاقي على فئة «أخرى»؟');
  assert.equal(label(words.merchantChangedQuestion('Talabat')), 'لماذا تغيّر إنفاقي لدى \u2068Talabat\u2069؟');
  // An Arabic shop name inside the English query used to leave the whole question in English.
  assert.equal(label(words.merchantChangedQuestion('مكتبة جرير')), 'لماذا تغيّر إنفاقي لدى \u2068مكتبة جرير\u2069؟');
  for (const question of [words.incomeQuestion('Freelance Project'), words.merchantChangedQuestion('Talabat')]) assert.deepEqual(latinWords(label(question), names), []);
});

test('English labels and Arabic text the person wrote are never rewritten', () => {
  for (const question of ['How much did I spend?', 'Exclude rent', 'Why did my rent spending change?']) assert.equal(copy.assistantQuestionLabel(question, 'en'), question);
  assert.equal(copy.assistantQuestionLabel('كم رصيدي؟', 'ar'), 'كم رصيدي؟');
  // Days are no account and no shop: a question typed with them stays as it was typed.
  for (const typed of ['How much did I spend from 2026-10-01 to 2026-10-31?', 'How much did I spend from 1/10 until 12/10?',
    'How much did I spend from 1 October to 31 October?', 'How much did I spend from Oct 1 to Oct 15 2026?', 'How much did I spend from October to November?', 'How much did I spend from May until the 3rd?',
    'How much did I spend from Sept. to Dec?']) assert.equal(copy.assistantQuestionLabel(typed, 'ar'), `\u2066${typed}\u2069`);
  assert.equal(copy.assistantQuestionLabel('What is a mortgage?', 'ar'), '\u2066What is a mortgage?\u2069', 'an unknown English question stays whole, left to right');
  for (const question of ['كم رصيدي؟', 'What is a mortgage?', 'كم صرفت قبل سنة']) assert.equal(copy.assistantQuestionFromLabel(question), question);
});

/** String literals and templates (slots filled with a sample) an expression can produce. */
function produced(node, source) {
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isParenthesizedExpression(node)) return produced(node.expression, source);
  if (ts.isConditionalExpression(node)) return [...produced(node.whenTrue, source), ...produced(node.whenFalse, source)];
  if (ts.isBinaryExpression(node)) return [...produced(node.left, source), ...produced(node.right, source)];
  if (!ts.isTemplateExpression(node)) return [];
  return [node.templateSpans.reduce((text, span) => {
    const slot = span.expression.getText(source);
    const sample = /^(?:label|parent)$|categoryLabel/.test(slot) ? 'Groceries' : /recordedTypes/.test(slot) ? 'income and expense'
      : /\.type$/.test(slot) ? 'income' : 'Talabat';
    return text + sample + span.literal.text;
  }, node.head.text)];
}

/** Every clarification the planner can write, read from its source so a new one cannot be missed. */
function clarifications() {
  const sentences = new Set();
  for (const name of ['wafra-assistant', 'local-assistant-grounding']) {
    const file = path.join(root, 'src/lib', `${name}.ts`);
    const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.ES2022, true);
    const add = (node) => produced(node, source).forEach((text) => sentences.add(text));
    (function visit(node) {
      if (ts.isCallExpression(node) && node.expression.getText(source) === 'clarification') add(node.arguments[0]);
      if (ts.isFunctionDeclaration(node) && node.name?.text === 'invalidFilters') {
        (function returns(inner) { if (ts.isReturnStatement(inner) && inner.expression) add(inner.expression); ts.forEachChild(inner, returns); })(node);
      }
      if (ts.isObjectLiteralExpression(node)) {
        const property = (key) => node.properties.find((item) => ts.isPropertyAssignment(item) && item.name.getText(source) === key)?.initializer;
        if (property('kind')?.getText(source) === "'clarification'") add(property('body'));
        if (property('clarification')) add(property('clarification'));
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && node.left.getText(source) === 'error') add(node.right);
      ts.forEachChild(node, visit);
    })(source);
  }
  assert.ok(sentences.size >= 60, `${sentences.size} clarifications found`);
  return [...sentences];
}

test('every clarification the planner can write has an Arabic translation, and English keeps its own sentence', () => {
  const state = demo(), names = new Set(['Talabat']);
  for (const sentence of clarifications()) {
    const body = (language) => inLanguage(language, () => engine.executeAssistantTool(state, { tool: 'help', clarification: sentence }, now).body);
    assert.deepEqual(latinWords(body('ar'), names), [], `"${sentence}" has no Arabic: "${body('ar')}"`);
    assert.match(body('ar'), /[\u0600-\u06ff]/);
    assert.equal(body('en'), sentence);
  }
});

test('a question an Arabic clarification gives as an example is one Wafra understands', () => inLanguage('ar', () => {
  const state = demo(), examples = new Set();
  for (const sentence of clarifications()) {
    const { body } = engine.executeAssistantTool(state, { tool: 'help', clarification: sentence }, now);
    for (const [, example] of body.matchAll(/(?:مثل|اسأل): ([^؟]+؟)/g)) examples.add(example);
  }
  assert.ok(examples.size >= 4, [...examples].join(' | '));
  for (const example of examples) assert.notEqual(ask(state, example).request.tool, 'help', example);
}));

test('a correction message that is already Arabic is shown as it is', () => inLanguage('ar', () => {
  const summary = i18n.tf('assistantCorrectionNotSubscription', { merchant: 'Talabat' });
  assert.equal(engine.executeAssistantTool(demo(), { tool: 'help', clarification: summary }, now).body, summary);
}));

test('a follow-up correction still finds its shop after an earlier correction retitled the answer', () => {
  const state = demo('en');
  const answer = engine.executeAssistantTool(state, { tool: 'merchant-breakdown', period: { mode: 'all' }, merchant: 'Carrefour' }, now);
  const retitled = { ...answer, title: i18n.tf('assistantCorrectionUpdatedTitle', { title: answer.title }, 'en') };
  assert.deepEqual(plain(engine.planAssistantCorrection(state, 'that is not a subscription', retitled)), { kind: 'not-subscription', merchant: 'Carrefour' });
  // In Arabic a generic title is shown translated, while the correction still names the recorded one.
  inLanguage('ar', () => {
    const arabic = edge();
    const withdrawal = engine.executeAssistantTool(arabic, { tool: 'merchant-breakdown', period: { mode: 'all' }, merchant: 'ATM withdrawal' }, now);
    assert.equal(withdrawal.title, i18n.structuralTitleLabel('ATM withdrawal', 'ar'));
    assert.deepEqual(plain(engine.planAssistantCorrection(arabic, 'that is not a subscription', withdrawal)), { kind: 'not-subscription', merchant: 'ATM withdrawal' });
  });
});

test('Arabic counts use the one, two, 3 to 10, 11 to 99 and hundred forms', () => {
  const words = load('assistant-answer-copy').assistantAnswerCopy('ar');
  const scope = { label: 'سبتمبر 2026', within: 'في سبتمبر 2026' };
  const spent = (count) => words.spentBody('X', scope, count);
  assert.equal(spent(1), 'أنفقت X في سبتمبر 2026، عبر عملية واحدة.');
  assert.equal(spent(2), 'أنفقت X في سبتمبر 2026، عبر عمليتين.');
  for (const count of [3, 10, 103]) assert.equal(spent(count), `أنفقت X في سبتمبر 2026، عبر ${count} عمليات.`);
  for (const count of [11, 99, 111]) assert.equal(spent(count), `أنفقت X في سبتمبر 2026، عبر ${count} عملية.`);
  for (const count of [100, 101, 200]) assert.equal(spent(count), `أنفقت X في سبتمبر 2026، عبر ${count} عملية.`);
  assert.equal(words.transactionsMeta(0, scope), 'لا عمليات · سبتمبر 2026');
  assert.equal(words.transactionsMeta(2, scope), 'عمليتان · سبتمبر 2026');
  assert.match(words.subscriptionsBody(1, 'X'), /اشتراك نشط واحد/);
  assert.match(words.subscriptionsBody(2, 'X'), /اشتراكان نشطان/);
  assert.match(words.subscriptionsBody(3, 'X'), /3 اشتراكات نشطة/);
  assert.match(words.subscriptionsBody(11, 'X'), /11 اشتراكاً نشطاً/);
  assert.match(words.upcomingBody(2, 1, 'X'), /دفعتان مستحقتان خلال يوم واحد/);
  assert.match(words.upcomingBody(4, 30, 'X'), /4 دفعات مستحقة خلال 30 يوماً/);
  assert.match(words.dailyAverageBody('X', scope, 2), /على مدى يومين/);
  assert.equal(words.inventoryHeadline('credit-card', 2), 'بطاقتا ائتمان');
  assert.equal(words.inventoryHeadline('bank', 11), '11 حساباً بنكياً');
});

test('English and Arabic answer words keep identical keys, and neither borrows the other’s letters', () => {
  const { ASSISTANT_ANSWER_COPY } = load('assistant-answer-copy');
  assert.deepEqual(Object.keys(ASSISTANT_ANSWER_COPY.ar), Object.keys(ASSISTANT_ANSWER_COPY.en));
  for (const [key, value] of Object.entries(ASSISTANT_ANSWER_COPY.en)) if (typeof value === 'string') assert.doesNotMatch(value, /[\u0600-\u06ff]/, key);
  for (const [key, value] of Object.entries(ASSISTANT_ANSWER_COPY.ar)) if (typeof value === 'string') assert.doesNotMatch(value, /[A-Za-z]/, key);
});

test('the sheet that lists an answer’s transactions has its words in both languages', () => {
  const { assistantScreenCopy } = load('assistant-screen-copy');
  const en = assistantScreenCopy('en'), ar = assistantScreenCopy('ar');
  assert.deepEqual([en.evidenceCount(1), en.evidenceCount(2), en.evidencePage(1, 3)], ['1 recorded transaction', '2 recorded transactions', 'Page 1 of 3']);
  assert.deepEqual([0, 1, 2, 3, 11, 100].map(ar.evidenceCount), ['لا عمليات مسجّلة', 'عملية مسجّلة واحدة', 'عمليتان مسجّلتان',
    '3 عمليات مسجّلة', '11 عملية مسجّلة', '100 عملية مسجّلة']);
  assert.equal(ar.evidenceDates('2026-09-01', '2026-09-30'), 'من 1 سبتمبر 2026 إلى 30 سبتمبر 2026');
  assert.equal(ar.evidenceRow('مكتبة جرير', '2026-09-08', 'X'), 'مكتبة جرير، 8 سبتمبر 2026، المحتسب X. عرض تفاصيل العملية');
});

test('English answers keep their wording', () => inLanguage('en', () => {
  const state = demo('en');
  const answer = (request) => engine.executeAssistantTool(state, request, now);
  const total = answer({ tool: 'spending-total', period: september });
  const count = total.data.transactionCount, money = formatAED(total.data.totalFils, { decimals: true });
  assert.equal(total.title, 'Spending');
  assert.equal(total.body, `In Sep 2026 so far, you spent ${money} across ${count} transactions.`);
  assert.equal(total.meta, `${count} transactions · Sep 2026 so far`);
  assert.deepEqual(plain(total.facts.map((fact) => fact.label)), ['Top category', 'Average transaction']);
  assert.equal(answer({ tool: 'help' }).suggestions[0], 'How much did I spend?');
  assert.match(answer({ tool: 'upcoming-payments', withinDays: 1 }).body, /within 1 day,|within the next 1 day\./);
  assert.match(answer({ tool: 'upcoming-payments', withinDays: 30 }).body, /within 30 days,/);
  const orphan = engine.executeAssistantTool(edge({ language: 'en' }), { tool: 'spending-total', period: september }, now);
  assert.ok(orphan.coverage.notes.includes('1 record has no assigned account.'), orphan.coverage.notes.join(' | '));
}));
