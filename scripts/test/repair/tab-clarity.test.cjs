'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const { createHarness, walk, text } = require('./reference-harness.cjs');
const projection = load(path.resolve(__dirname, '../../../src/lib/reference-presentation.ts'));
const nodeById = (tree, id) => walk(tree).find(n => n.props?.testID === id);

// Completed recurrence is a fixture for presentation checks. Native scheduling
// and pending/cancelled states run separately in screen-background-work.test.cjs.
function billsHarness(options = {}) {
  const h = createHarness({ platform: 'ios', ...options });
  const subscriptions = h.deps['@/lib/subscriptions'];
  const completed = subscriptions.detectSubscriptions();
  subscriptions.peekSubscriptionDetection = () => completed;
  return h;
}

test('category share uses period spending, independently of its budget', () => {
  assert.equal(projection.spendingShare(25000, 100000), .25);
  assert.equal(projection.spendingShareLabel(.25, 'en'), '25%');
  const rows = projection.spendingCategoryRows({ byCategory: [{ category: 'dining', totalFils: 25000 }] },
    [{ category: 'dining', limitFils: 10000 }], true);
  assert.equal(rows[0].ratio, 2.5);
  assert.equal(projection.spendingShare(rows[0].spentFils, 100000), .25);
});
test('zero, nonfinite and tiny shares remain truthful and readable', () => {
  for (const [spent, total] of [[0, 0], [12, 0], [Infinity, 100], [20, NaN], [-1, 100]]) {
    assert.equal(projection.spendingShare(spent, total), 0);
  }
  assert.equal(projection.spendingShareLabel(.00001, 'en'), '<0.1%');
  assert.equal(projection.spendingShareLabel(0, 'en'), '0%');
  assert.match(projection.spendingShareLabel(.00001, 'ar'), /أقل من/);
});
test('every visible category has an explicit spending share, including categories without limits', () => {
  const tree = createHarness().render('flow');
  assert.match(text(nodeById(tree, 'spending-share-dining')), /11.6%\s+of spending/);
  assert.match(text(nodeById(tree, 'spending-share-other')), /27.8%\s+of spending/);
  assert.match(text(nodeById(tree, 'spending-limit-dining')), /41%\s+of AED 1,500\.00 limit/);
});
test('filtering budgets does not relabel the remaining category as 100% of spending', () => {
  const tree = createHarness({ states: { 1: 'unlimited' } }).render('flow');
  assert.match(text(nodeById(tree, 'spending-share-other')), /27.8%/);
  assert.equal(nodeById(tree, 'spending-share-dining'), undefined);
});
test('zero-spend budget categories render 0% rather than NaN or an invented expense', () => {
  const h = createHarness({ state: { transactions: [] } });
  const tree = h.render('flow');
  assert.match(text(nodeById(tree, 'spending-share-dining')), /0%\s+of spending/);
  assert.doesNotMatch(text(tree), /NaN|Infinity/);
});
test('Home keeps accounts out of its hero and exposes one Add and one Settings action', () => {
  for (const platform of ['ios', 'android']) {
    const h = createHarness({ platform }); const tree = h.render('home');
    assert.ok(nodeById(tree, 'home-spending-total'));
    assert.ok(nodeById(tree, 'home-income-summary'));
    assert.equal(nodeById(tree, 'reference-quick-actions'), undefined);
    assert.doesNotMatch(text(tree), /Recorded balances|Net after spending/);
    assert.equal(walk(tree).filter(n => n.props?.accessibilityLabel === 'Settings' && n.props.onPress).length, 1);
    const headerAdd = walk(tree).filter(n => n.props?.accessibilityLabel === 'Add' && n.props.onPress);
    const fab = walk(tree).filter(n => n.type === 'HomeAddButton');
    // iPhone keeps its header "+"; Android moves Add to one floating button.
    assert.equal(headerAdd.length + fab.length, 1, platform);
    assert.equal(fab.length, platform === 'android' ? 1 : 0, platform);
    const ask = nodeById(tree, 'home-widget-assistant');
    assert.ok(ask, `${platform}: Ask is one configurable content section`);
    assert.equal(nodeById(tree, 'home-ask-chip'), undefined, 'no unhideable duplicate Ask chip');
    if (ask) { ask.props.onPress(); assert.deepEqual(h.events.at(-1), ['route', '/assistant']); }
    (headerAdd[0] ?? fab[0]).props.onPress();
    assert.deepEqual(h.events.at(-1), ['route', '/add-transaction']);
  }
});
test('Home renders at most twelve recent transactions without losing the full activity route', () => {
  const h = createHarness();
  // Home derives its preview from the ledger (not the projection's full list),
  // so seed twenty eligible period rows ahead of the fixture ledger.
  const fixtures = Array.from({ length: 20 }, (_, i) => ({ ...h.state.transactions[0], id: `fixture-${i}`, title: `Fixture ${i}` }));
  h.state.transactions.unshift(...fixtures);
  const project = h.deps['@/lib/dashboard-projection'].projectDashboard;
  h.deps['@/lib/dashboard-projection'].projectDashboard = (...args) => ({ ...project(...args), activityRows: fixtures });
  const activity = nodeById(h.render('home'), 'home-widget-activity');
  assert.ok(activity, 'the recent activity widget is rendered');
  assert.equal(walk(activity).filter(n => n.props?.testID === 'transaction-details-link' && n.props?.onPress && n.props?.accessibilityLabel?.includes('Fixture')).length, 12);
  const all = walk(activity).find(n => n.props?.testID === 'home-see-all');
  assert.ok(all); all.props.onPress(); assert.deepEqual(h.events.at(-1), ['route', '/transactions']);
});
test('Bills All keeps every obligation in one due-date timeline instead of type silos', () => {
  const tree = billsHarness({ states: { 0: 'all' } }).render('bills');
  const agenda = text(nodeById(tree, 'payment-agenda'));
  for (const label of ['Netflix', 'Spotify', 'DEWA', 'Etisalat', 'NBD credit card']) {
    assert.match(agenda, new RegExp(label));
  }
  assert.equal(nodeById(tree, 'bills-subscriptions'), undefined);
  assert.equal(nodeById(tree, 'bills-utilities'), undefined);
  assert.equal(nodeById(tree, 'bills-cards'), undefined);
  assert.ok(agenda.indexOf('Next 7 days') < agenda.indexOf('Later'));
});
test('Bills Next 30 days is one list of every kind, then what subscriptions cost a month', () => {
  const tree = billsHarness().render('bills');
  const lists = walk(tree).filter((n) => n.props?.testID === 'payment-agenda');
  assert.equal(lists.length, 1);
  for (const label of ['DEWA', 'Etisalat', 'NBD credit card', 'Netflix', 'Spotify']) assert.match(text(lists[0]), new RegExp(label));
  const subscriptions = text(nodeById(tree, 'bills-subscriptions'));
  assert.match(subscriptions, /Subscriptions[\s\S]*AED 62.00 \/ month/);
  assert.doesNotMatch(subscriptions, /Netflix|Spotify/, 'each renewal is listed once, on its date');
  const order = walk(tree).map((n) => n.props?.testID);
  assert.ok(order.indexOf('bills-subscriptions') > order.indexOf('payment-agenda'), 'what is due comes first');
  assert.ok(nodeById(tree, 'bills-timeline'));
});
// The case an owner's audit found: six subscriptions stood above an
// electricity bill due in three days, a card statement and the rent.
test('Bills Next 30 days puts what is late first, then what is due first, whatever kind it is', () => {
  const h = billsHarness({ now: new Date('2026-09-06T09:00:00Z') });
  const [netflix] = h.deps['@/lib/subscriptions'].detectSubscriptions();
  const renewals = [['Netflix', '2026-09-12'], ['Spotify', '2026-09-08'], ['iCloud', '2026-09-14'],
    ['YouTube', '2026-09-10'], ['Disney', '2026-09-20'], ['Notion', '2026-09-25']]
    .map(([title, nextExpectedISO]) => ({ ...netflix, title, nextExpectedISO }));
  h.deps['@/lib/subscriptions'].peekSubscriptionDetection = () => renewals;
  const [dewa, telecom] = h.state.bills;
  const rent = { id: 'rent', title: 'Rent', category: 'rent', amountFils: 500000, dueDay: 1, paidMonths: ['2026-09'], accountId: 'enbd' };
  h.state.bills.push(rent);
  h.deps['@/lib/bills'].billsForMonth = () => [
    { bill: rent, status: 'paid', daysLeft: -5, dueISO: '2026-09-01' },
    { bill: telecom, status: 'overdue', daysLeft: -3, dueISO: '2026-09-03' },
    { bill: dewa, status: 'upcoming', daysLeft: 3, dueISO: '2026-09-09' },
  ];
  h.deps['@/lib/cards'].openDues = () => [{ due: { ...h.state.cardDues[0], dueDate: '2026-09-30' }, daysLeft: 24,
    remainingFils: 280000, status: 'upcoming', minimumKnown: true }];
  const list = nodeById(h.render('bills'), 'payment-agenda');
  const rows = walk(list).filter((n) => n.type === 'Pressable' && n.props?.accessibilityLabel).map((n) => n.props.accessibilityLabel.split('. ').slice(0, 2).join(', '));
  assert.deepEqual(rows, ['Etisalat, 3 Sept', 'Spotify, 8 Sept', 'DEWA, 9 Sept', 'YouTube, 10 Sept', 'Netflix, 12 Sept', 'iCloud, 14 Sept',
    'Disney, 20 Sept', 'Notion, 25 Sept', 'NBD credit card, 30 Sept', 'Rent, 1 Oct']);
  const words = text(list);
  assert.ok(words.indexOf('Overdue') < words.indexOf('This week') && words.indexOf('This week') < words.indexOf('Later'));
});
test('a manually tracked detected subscription is shown once in the due timeline', () => {
  const h = billsHarness();
  h.state.bills.push({ id: 'netflix', title: 'Netflix', category: 'entertainment', amountFils: 4900, dueDay: 9, paidMonths: [] });
  const tree = h.render('bills');
  const rows = walk(nodeById(tree, 'payment-agenda')).filter(n => n.props?.accessibilityLabel?.startsWith('Netflix.') && n.props.onPress);
  // Next 30 days lists each time the tracked bill falls due (the unpaid 9 Sept
  // and the 9 Oct inside the window). What must never appear is the detected
  // subscription as a second, estimated Netflix beside the bill.
  assert.deepEqual(rows.map(r => r.props.accessibilityLabel.split('. ')[1]), ['9 Sept', '9 Oct']);
  for (const row of rows) {
    assert.match(row.props.accessibilityLabel, /49.00/);
    assert.doesNotMatch(row.props.accessibilityLabel, /Estimated/);
  }
});
test('entertainment/software expenses are not automatically presented as subscriptions', () => {
  for (const category of ['entertainment', 'software', 'rent']) {
    assert.equal(projection.paymentGroupFor({ kind: 'bill', category }), 'other');
  }
  assert.equal(projection.paymentGroupFor({ kind: 'bill', category: 'telecom' }), 'utilities');
  assert.equal(projection.paymentGroupFor({ kind: 'recurring', category: 'loan' }), 'loans');
});
test('estimated, confirmed overdue and paid semantics survive payment-type grouping', () => {
  const make = (id, extra) => ({ id, title: id, category: 'utilities', kind: 'bill', dateISO: '2026-09-01',
    daysLeft: -1, amountFils: 100, paid: false, estimated: false, ...extra });
  const items = [make('debt'), make('prediction', { estimated: true }), make('paid', { paid: true })];
  const before = JSON.stringify(items);
  const utilities = projection.groupPaymentKinds(items, true).find(g => g.key === 'utilities');
  assert.deepEqual(Array.from(utilities.sections, s => s.key), ['overdue', 'expected-earlier', 'paid']);
  assert.equal(projection.groupPaymentKinds(items, false).find(g => g.key === 'utilities').sections.length, 2);
  assert.equal(JSON.stringify(items), before);
});
test('empty Bills shows one truthful empty timeline without inventing type sections', () => {
  const tree = billsHarness({ empty: true }).render('bills');
  assert.match(text(nodeById(tree, 'payment-agenda')), /Nothing coming up/);
  assert.equal(nodeById(tree, 'bills-subscriptions'), undefined);
  assert.equal(nodeById(tree, 'bills-utilities'), undefined);
});
