const fs = require('fs');
const Module = require('module');
const path = require('path');
const ts = require('typescript');

const root = path.resolve(__dirname, '../..');
const originalResolveFilename = Module._resolveFilename;
const originalTsLoader = require.extensions['.ts'];

require.extensions['.ts'] = (module, filename) => {
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {
      esModuleInterop: true,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: filename,
  }).outputText;
  module._compile(output, filename);
};

Module._resolveFilename = function resolveWafraAlias(request, parent, isMain, options) {
  if (request.startsWith('@/')) {
    const relative = request.slice(2);
    for (const ext of ['.ts', '.tsx']) {
      const filename = path.join(root, 'src', `${relative}${ext}`);
      if (fs.existsSync(filename)) return originalResolveFilename.call(this, filename, parent, isMain, options);
    }
  }
  return originalResolveFilename.call(this, request, parent, isMain, options);
};

const { primaryRecapDescriptor, projectRecap, recapCandidates, recapDescriptor, hasRecapActivity, isRecapPending } = require('../../src/lib/recap.ts');
const { setMonthStartDay } = require('../../src/lib/format.ts');

Module._resolveFilename = originalResolveFilename;
if (originalTsLoader) require.extensions['.ts'] = originalTsLoader;
else delete require.extensions['.ts'];

let pass = 0;
let fail = 0;
function ok(name, condition, detail = '') {
  if (condition) { pass += 1; console.log(`✓ ${name}`); }
  else { fail += 1; console.log(`✗ ${name}${detail ? ` — ${detail}` : ''}`); }
}
function eq(name, actual, expected) {
  const okay = JSON.stringify(actual) === JSON.stringify(expected);
  if (okay) { pass += 1; console.log(`✓ ${name}`); }
  else { fail += 1; console.log(`✗ ${name} — got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`); }
}

const accounts = [
  { id: 'bank', name: 'Current account', kind: 'bank', openingFils: 0, color: '#111' },
  { id: 'card', name: 'Everyday card', kind: 'card', cardType: 'credit', last4: '4821', openingFils: 0, color: '#222' },
];
const tx = (id, over = {}) => ({
  id,
  type: 'expense',
  amountFils: 1_000,
  category: 'other',
  accountId: 'card',
  title: 'Shop',
  date: '2026-08-01',
  source: 'manual',
  ...over,
});
const transactions = [
  tx('dining', { title: 'Cafe One', category: 'dining', amountFils: 10_000, date: '2026-08-02' }),
  tx('shopping', { title: 'Store Two', category: 'shopping', amountFils: 5_000, date: '2026-08-10' }),
  tx('split', { title: 'Mixed Basket', category: 'groceries', amountFils: 2_000, date: '2026-08-21',
    splits: [{ category: 'groceries', amountFils: 1_000 }, { category: 'dining', amountFils: 1_000 }] }),
  tx('salary', { type: 'income', title: 'Salary', category: 'salary', accountId: 'bank', amountFils: 100_000, date: '2026-08-25' }),
  tx('transfer', { title: 'Card payment', amountFils: 20_000, date: '2026-08-15', isTransfer: true }),
  tx('invest', { title: 'Broker', category: 'investing', amountFils: 50_000, date: '2026-08-12' }),
  tx('previous', { title: 'July Shop', category: 'shopping', amountFils: 20_000, date: '2026-07-11' }),
];
const state = {
  accounts,
  transactions,
  transferInternalIds: [],
  transferNormalizationVersion: undefined,
  historyImport: { status: 'running' },
};

setMonthStartDay(1);
eq('September surfaces the completed August recap', primaryRecapDescriptor(new Date('2026-09-17T12:00:00')).id, 'month:2026-08');
eq('January surfaces the completed annual recap', primaryRecapDescriptor(new Date('2027-01-17T12:00:00')).id, 'year:2026');
eq('January keeps both the annual and December stories available',
  recapCandidates(new Date('2027-01-17T12:00:00')).map((row) => row.id),
  ['year:2026', 'month:2026-12']);
const december = new Date('2026-12-21T00:15:00');
const preview = primaryRecapDescriptor(december);
eq('selecting a past month brings that story back alongside the annual preview',
  recapCandidates(december, null, '2026-04').map(d => d.id), [preview.id, 'month:2026-04']);
eq('selecting an open month still offers the most recently completed one',
  recapCandidates(december, null, '2026-12').map(d => d.id), [preview.id, 'month:2026-11']);
ok('links can open a year preview but not the current or a future month',
  !isRecapPending(preview, december) && isRecapPending(recapDescriptor('month', '2026-12'), december)
  && isRecapPending(recapDescriptor('month', '2027-01'), december)
  && !isRecapPending(recapDescriptor('month', '2026-11'), december));
eq('December puts the preview first and preserves November',
  recapCandidates(new Date('2026-12-01T00:00:00')).map((row) => row.id),
  ['year:2026:preview', 'month:2026-11']);
eq('opening a year by value reconstructs the same preview', recapDescriptor('year', '2026', december), preview);
eq('the preview uses the local day and keeps one viewed flag through the last day',
  [preview.through, preview.id, primaryRecapDescriptor(new Date('2026-12-31T23:59:59')).id],
  ['2026-12-21', 'year:2026:preview', 'year:2026:preview']);

const yearState = {
  ...state,
  transferInternalIds: ['internal'],
  transactions: [
    tx('prior-year', { date: '2025-12-25' }),
    tx('january', { date: '2026-01-01' }),
    tx('today', { date: '2026-12-21' }),
    tx('also-today', { date: '2026-12-21', amountFils: 500 }),
    tx('salary', { date: '2026-12-21', type: 'income', amountFils: 10_000 }),
    tx('internal', { date: '2026-12-21' }),
    tx('future', { date: '2026-12-22' }),
    tx('future-income', { date: '2026-12-31', type: 'income', amountFils: 20_000 }),
  ],
};
const previewStory = projectRecap(yearState, preview);
eq('repeat merchant months are unique and chronological', previewStory.returnMerchant.months, ['2026-01', '2026-12']);
eq('the preview excludes later payments and income and counts distinct spending days',
  [previewStory.from, previewStory.to, previewStory.totalSpendFils, previewStory.totalIncomeFils,
    previewStory.spendingCount, previewStory.incomeCount, previewStory.spendingDays, previewStory.noSpendDays],
  ['2026-01-01', '2026-12-21', 2_500, 10_000, 3, 1, 2, 353]);
eq('a preview omits the full-year comparison and bounds its monthly chart',
  [previewStory.previousSpendFils, previewStory.spendChangeFils, previewStory.spendChangePercent,
    previewStory.monthlySeries.length, previewStory.monthlySeries.at(-1).spendFils],
  [null, null, null, 12, 1_500]);
const completed = projectRecap(yearState, primaryRecapDescriptor(new Date('2027-01-01T00:00:00')));
eq('after midnight the completed recap includes late entries and compares the whole year',
  [completed.descriptor.id, completed.to, completed.totalSpendFils, completed.totalIncomeFils,
    completed.incomeCount, completed.previousSpendFils, completed.spendChangePercent],
  ['year:2026', '2026-12-31', 3_500, 30_000, 2, 1_000, 250]);
eq('the preview keeps current amounts but only ranks closed reporting months',
  previewStory.monthlySeries.map((point) => point.complete), [...Array(11).fill(true), false]);
ok('all twelve reporting months are complete in the finished year', completed.monthlySeries.every((point) => point.complete));
eq('only the closed year compares category spending with the previous year',
  [previewStory.categoryShift, completed.categoryShift.deltaFils], [null, 2_500]);
ok('future rows, transfers, investing and archived accounts cannot light up the story',
  !hasRecapActivity([
    ...yearState.transactions.slice(-3),
    tx('archived', { accountId: 'old' }), tx('transfer', { isTransfer: true }), tx('investment', { category: 'investing' }),
  ], preview, new Set(['card']), new Set(yearState.transferInternalIds)));
ok('income alone still qualifies', hasRecapActivity([tx('income', { type: 'income' })], preview));
eq('choosing an old year reopens the annual story outside the season and preserves the monthly recap',
  recapCandidates(new Date('2026-05-20T12:00:00'), 2024).map((item) => item.id), ['year:2024', 'month:2026-04']);
eq('the income chart excludes future deposits', previewStory.monthlySeries.map((point) => point.incomeFils),
  [...Array(11).fill(0), 10_000]);
const expensiveCard = { ...accounts[1], id: 'other-card' };
const cardYear = projectRecap({ ...state, accounts: [...accounts, expensiveCard], transactions: [
  tx('rare', { accountId: expensiveCard.id, amountFils: 1_500_000_000 }), tx('regular1'), tx('regular2'),
] }, preview);
eq('most used always prioritizes payment count over amount', cardYear.mostUsedAccount.account.id, 'card');
const futureYear = recapDescriptor('year', 2027, december);
ok('a future year cannot reveal future rows or display future months',
  !hasRecapActivity([tx('later', { date: '2027-03-01' })], futureYear) &&
  projectRecap(yearState, futureYear).monthlySeries.length === 0);
ok('a newest-first prefix cannot hide a later in-month recap row',
  hasRecapActivity([
    tx('sep', { date: '2026-09-01' }),
    tx('july', { date: '2026-07-01' }),
    tx('aug', { date: '2026-08-15' }),
  ], recapDescriptor('month', '2026-08')));
ok('newest-first still finds August after skipping September',
  hasRecapActivity([
    tx('sep', { date: '2026-09-20' }),
    tx('aug', { date: '2026-08-15' }),
    tx('july', { date: '2026-07-01' }),
  ], recapDescriptor('month', '2026-08')));
ok('a ledger with no in-month activity is not recap-eligible',
  !hasRecapActivity([
    tx('sep', { date: '2026-09-20' }),
    tx('july', { date: '2026-07-01' }),
  ], recapDescriptor('month', '2026-08')));

const recap = projectRecap(state, recapDescriptor('month', '2026-08'));
eq('spending excludes transfers and investing', recap.totalSpendFils, 17_000);
eq('income remains income', recap.totalIncomeFils, 100_000);
eq('net is income minus spending', recap.netFils, 83_000);
eq('only real spending rows count as purchases', recap.spendingCount, 3);
eq('split allocations feed category totals', recap.topCategories[0], {
  category: 'dining', label: 'Dining', spendFils: 11_000, percent: 65,
});
eq('most-used card is based on actual spending rows', recap.mostUsedAccount && {
  id: recap.mostUsedAccount.account.id,
  count: recap.mostUsedAccount.count,
  spendFils: recap.mostUsedAccount.spendFils,
}, { id: 'card', count: 3, spendFils: 17_000 });
eq('previous-period change is deterministic', {
  previous: recap.previousSpendFils,
  change: recap.spendChangeFils,
  percent: recap.spendChangePercent,
}, { previous: 20_000, change: -3_000, percent: -15 });
eq('no-spend days use the completed month', recap.noSpendDays, 28);
eq('weekday counts run Sunday to Saturday and a tie never names a winner by amount',
  [recap.weekdayCounts, recap.busiestWeekday], [[1, 1, 0, 0, 0, 1, 0], null]);
eq('a decrease can be the largest category change even when another category leads spending',
  recap.categoryShift, { label: 'Shopping', category: 'shopping', deltaFils: -15_000, previousFils: 20_000, currentFils: 5_000 });

const monthStory = (rows) => projectRecap({ ...state, transactions: rows }, recapDescriptor('month', '2026-08'));
const visits = [
  tx('first', { title: ' Cafe One ', date: '2026-08-02', amountFils: 100, category: 'groceries',
    splits: [{ category: 'groceries', amountFils: 60 }, { category: 'dining', amountFils: 40 }] }),
  tx('repeat', { title: 'CAFE ONE', date: '2026-08-02', amountFils: 50, category: 'dining' }),
  tx('again', { title: 'Cafe One', date: '2026-08-09', amountFils: 10, category: 'groceries' }),
];
eq('several payments on one date are never a repeat visit', monthStory(visits.slice(0, 2)).returnMerchant, null);
const regular = monthStory([
  ...visits,
  tx('movement', { title: 'Cafe One', date: '2026-08-10', isTransfer: true }),
  tx('outside', { title: 'Cafe One', date: '2026-07-31' }),
  tx('blank', { title: '  ', date: '2026-08-11' }),
  tx('big1', { title: 'Market', date: '2026-08-03' }),
  tx('big2', { title: 'Shop', date: '2026-08-05' }),
  tx('big3', { title: 'Car wash', date: '2026-08-06' }),
]);
eq('a regular outside the top three by amount uses all grouped payments, split weights and distinct dates',
  regular.returnMerchant, { key: 'cafe one', title: 'Cafe One', category: 'dining', spendFils: 160, count: 3,
    logoScope: 'on-device', days: 2, months: ['2026-08'] });
const purchases = visits.map((payment) => ({ ...payment, source: 'sms', cardPurchase: true }));
eq('a regular composed of confirmed card purchases can search for its merchant logo',
  monthStory(purchases).returnMerchant.logoScope, 'search');
eq('one manual entry keeps the entire repeat merchant lookup on the phone',
  monthStory([...purchases.slice(0, 2), visits[2]]).returnMerchant.logoScope, 'on-device');
const editedVisits = monthStory([{ ...purchases[2], titleEdited: true }, ...purchases.slice(0, 2)]);
eq('an edited title restricts both logo placements without losing later payments',
  [editedVisits.topMerchants[0], editedVisits.returnMerchant].map(row => [row.logoScope, row.count, row.spendFils]),
  [['on-device', 3, 160], ['on-device', 3, 160]]);
ok('the story contains merchant summaries only', !('payments' in editedVisits.topMerchants[0]) && !('payments' in editedVisits.returnMerchant));
eq('a clear busiest weekday counts every payment, including two on one date',
  regular.busiestWeekday, { day: 0, spendFils: 160, count: 3 });
eq('equal numbers of visit dates have no unique winner even with different totals and counts',
  monthStory([...visits, tx('other1'), tx('other2', { date: '2026-08-03' })]).returnMerchant, null);

const previousSplit = tx('before', { date: '2026-07-15', amountFils: 80, category: 'groceries',
  splits: [{ category: 'groceries', amountFils: 65 }, { category: 'dining', amountFils: 15 }] });
eq('category changes use split allocations on both sides and exclude prior transfers',
  monthStory([previousSplit, ...visits, tx('moved', { date: '2026-07-20', isTransfer: true })]).categoryShift,
  { label: 'Dining', category: 'dining', deltaFils: 75, previousFils: 15, currentFils: 90 });
eq('a category can fall to zero and still have the largest change',
  monthStory([tx('then', { date: '2026-07-15', category: 'shopping' }), ...visits]).categoryShift,
  { label: 'Shopping', category: 'shopping', deltaFils: -1_000, previousFils: 1_000, currentFils: 0 });
const custom = `custom:expense:${'a'.repeat(32)}`;
const newCategory = projectRecap({
  ...state,
  customCategories: [{ id: custom, type: 'expense', name: 'Family trips' }],
  transactions: [previousSplit, tx('new', { category: custom })],
}, recapDescriptor('month', '2026-08'));
eq('a new category uses the ledger’s label and a zero baseline',
  newCategory.categoryShift, { label: 'Family trips', category: custom, deltaFils: 1_000, previousFils: 0, currentFils: 1_000 });
eq('missing spending, equal totals by category or tied absolute changes have no single shift',
  [monthStory(visits), monthStory([previousSplit]), monthStory([previousSplit, { ...previousSplit, id: 'same', date: '2026-08-15' }]),
    monthStory([tx('then', { date: '2026-07-15', category: 'shopping' }), tx('now', { category: 'dining' })])]
    .map((story) => story.categoryShift), [null, null, null, null]);

// Time of day: four buckets of spending payments, counted only when the
// payment has a clock time. The caption's base is that timed count.
const at = (iso) => new Date(iso).getTime();
const timed = projectRecap({ ...state, transactions: [
  tx('morning', { title: 'Bakery', date: '2026-08-03', ts: at('2026-08-03T08:30:00') }),
  tx('evening-1', { title: 'Diner', date: '2026-08-04', ts: at('2026-08-04T19:00:00') }),
  tx('evening-2', { title: 'Cinema', date: '2026-08-05', ts: at('2026-08-05T20:15:00') }),
  tx('night', { title: 'Taxi', date: '2026-08-06', ts: at('2026-08-06T23:40:00') }),
  tx('untimed', { title: 'Market', date: '2026-08-07' }),
  tx('transfer-timed', { title: 'Card payment', isTransfer: true, date: '2026-08-08', ts: at('2026-08-08T13:00:00') }),
  tx('income-timed', { type: 'income', title: 'Salary', category: 'salary', accountId: 'bank', date: '2026-08-09', ts: at('2026-08-09T14:00:00') }),
] }, recapDescriptor('month', '2026-08'));
eq('time-of-day counts only timed spending payments', timed.timeOfDay,
  { morning: 1, afternoon: 0, evening: 2, night: 1 });
eq('the time-of-day base is timed payments, not every payment', [timed.timedCount, timed.spendingCount], [4, 5]);
eq('the favourite time agrees with the bars', timed.favoriteTime, { bucket: 'evening', count: 2 });
eq('a delayed notification uses the same purchase time as the payment sheet', monthStory([
  tx('morning-push', { viaPush: true, textClock: at('2026-08-01T11:59:30'), ts: at('2026-08-01T12:00:01') }),
]).timeOfDay, { morning: 1, afternoon: 0, evening: 0, night: 0 });
eq('a ledger without clock times has no time-of-day base', [recap.timedCount, recap.timeOfDay],
  [0, { morning: 0, afternoon: 0, evening: 0, night: 0 }]);

setMonthStartDay(25);
eq('salary-day reporting changes which month just completed',
  primaryRecapDescriptor(new Date('2026-09-17T12:00:00')).id, 'month:2026-07');
eq('the December preview starts even before the December salary day',
  recapCandidates(december).map((row) => row.id), ['year:2026:preview', 'month:2026-10']);
const salaryPreview = projectRecap(yearState, primaryRecapDescriptor(december));
const salaryMonth = recapDescriptor('month', '2026-12');
ok('a December link cannot consume the monthly story before the salary boundary in January',
  isRecapPending(salaryMonth, new Date('2027-01-24T23:59:59')) &&
  !isRecapPending(salaryMonth, new Date('2027-01-25T00:00:00')));
eq('before payday the series stops at November and includes December dates in November',
  [salaryPreview.from, salaryPreview.to, salaryPreview.noSpendDays, salaryPreview.monthlySeries.length,
    salaryPreview.monthlySeries.at(-1).key, salaryPreview.monthlySeries.at(-1).spendFils],
  ['2026-01-25', '2026-12-21', 330, 11, '2026-11', 1_500]);
const salaryState = { ...yearState, transactions: [
  ...yearState.transactions, tx('last', { date: '2027-01-24' }), tx('next', { date: '2027-01-25' }),
] };
const lastDay = projectRecap(salaryState, primaryRecapDescriptor(new Date('2027-01-24T23:59:59')));
eq('the last salary-year day still belongs to the preview and the December bar',
  [lastDay.descriptor.id, lastDay.to, lastDay.monthlySeries.at(-1).key, lastDay.monthlySeries.at(-1).spendFils],
  ['year:2026:preview', '2027-01-24', '2026-12', 1_000]);
eq('the last preview bar stays in progress through the final reporting day',
  [salaryPreview.monthlySeries.at(-1).complete, lastDay.monthlySeries.at(-1).complete], [false, false]);
eq('monthly category changes use the same salary-day cutoff as the recap',
  monthStory([tx('prior', { date: '2026-08-24' }), tx('current', { date: '2026-08-25', amountFils: 1_250 })])
    .categoryShift.deltaFils, 250);
const salaryClosed = projectRecap(salaryState, primaryRecapDescriptor(new Date('2027-01-25T00:00:00')));
eq('the finished salary year matches the sum of its 12 months and includes neither adjacent year',
  [salaryClosed.descriptor.id, salaryClosed.from, salaryClosed.to, salaryClosed.totalSpendFils,
    salaryClosed.monthlySeries.length, salaryClosed.monthlySeries.reduce((total, row) => total + row.spendFils, 0)],
  ['year:2026', '2026-01-25', '2027-01-24', 3_500, 12, 3_500]);
setMonthStartDay(1);

const homeSource = fs.readFileSync(path.join(root, 'src/screens/journal-home-screen.tsx'), 'utf8');
const summarySource = fs.readFileSync(path.join(root, 'src/components/reference-home-summary.tsx'), 'utf8');
const storySource = fs.readFileSync(path.join(root, 'src/components/recap/recap-story.tsx'), 'utf8');
const routeSource = fs.readFileSync(path.join(root, 'src/app/recap.tsx'), 'utf8');
const layoutSource = fs.readFileSync(path.join(root, 'src/components/app-root-layout.tsx'), 'utf8');

ok('Home defers reading viewed IDs until after launch interactions without delaying the tickets',
  /runAfterFirstFrames\([\s\S]{0,120}loadViewedRecaps\([\s\S]{0,240}2_600/.test(homeSource)
  && /stories\.map\(\(story\) => <StoryTicket/.test(homeSource));
ok('Home never runs the full recap projection', !/\bprojectRecap\b/.test(homeSource));
ok('the W mark, not a fake brand asset, owns the recap entry',
  /RecapLogoTrigger/.test(homeSource) && /brandMark=/.test(homeSource) && /WafraMark/.test(
    fs.readFileSync(path.join(root, 'src/components/recap/recap-logo-trigger.tsx'), 'utf8')));
ok('the shared Home summary keeps its old dependency surface',
  !/recap-logo-trigger/.test(summarySource) && /brandMark\?: React\.ReactNode/.test(summarySource));
ok('story visuals reuse Wafra merchant, bank and band primitives',
  ['MerchantAvatar', 'BankAvatar', 'BandFigure', 'StatTile', 'YourPattern'].every((name) => storySource.includes(name)));
ok('the recap cover is the only recap card with the personal pattern',
  (storySource.match(/<YourPattern\b/g) ?? []).length === 1 && /function CoverScene[\s\S]*?<YourPattern/.test(storySource));
ok('no category wears a hue of its own in the recap', !/useCategoricalPalette/.test(storySource));
ok('recap deliberately avoids decorative gradient UI', !/LinearGradient|RadialGradient/.test(storySource));
ok('full recap analytics live behind the dedicated route',
  /projectRecap\(state, descriptor\)/.test(routeSource));
ok('the root navigator declares the recap screen',
  /Stack\.Screen name="recap"/.test(layoutSource));

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
