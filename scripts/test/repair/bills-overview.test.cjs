'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { createLoader } = require('../../universal-test/load-ts.cjs');
const { createHarness, walk, text } = require('./reference-harness.cjs');
const load = createLoader();
const { nextSevenPayments } = load('@/lib/upcoming-bills');
const { setMonthStartDay } = load('@/lib/format');
const byId = (tree, id) => walk(tree).find(node => node.props?.testID === id);
const projection = (outgoing, bills = [], date = '2026-09-27', rows = []) =>
  ({ ...nextSevenPayments(outgoing, bills, rows, new Date(date + 'T12:00:00'), new Set(['bank']), new Set()) });
const card = (dateISO, amountFils) => ({ kind: 'card', dateISO, amountFils });
const renewal = (dateISO, amountFils, extra = {}) => ({ kind: 'subscription', dateISO, amountFils,
  subscription: { group: 'subscription', cadence: 'weekly', ...extra } });
const reminder = { id: 'shop', title: 'Shop', category: 'utilities', amountFils: 8500, dueDay: 1, paidMonths: [] };

test('Home counts seven local dates and each scheduled payment once, including a renewal first expected earlier', () => {
  const items = [
    card('2026-09-26', 9000), card('2026-09-27', 200), card('2026-10-03', 300), card('2026-10-04', 8000),
    renewal('2026-09-22', 600), renewal('2026-09-29', 150, { group: 'commitment', category: 'loan' }),
    renewal('2026-09-30', 7000, { group: 'commitment', category: 'dining' }),
    renewal('2026-09-30', 6000, { cadence: 'as-needed' }),
  ];
  assert.deepEqual(projection(items), { count: 4, totalFils: 1250, estimated: true });
  assert.deepEqual(projection(items.slice(0, 4)), { count: 2, totalFils: 500, estimated: false });
});

test('monthly and annual reminders cross payday without double counting, including an already paid current month', () => {
  const annual = { ...reminder, id: 'year', title: 'Yearly', dueDay: 2, yearlyOnISO: '2025-10-02', amountFils: 700 };
  const october = [{ ...reminder, paidMonths: ['2026-09'] }, annual];
  try {
    setMonthStartDay(1);
    assert.deepEqual(projection([], october), { count: 2, totalFils: 9200, estimated: false });
    assert.equal(projection([], october.map(bill => ({ ...bill, paidMonths: ['2026-10'] }))).count, 0);
    setMonthStartDay(25);
    const due = [{ kind: 'bill', dateISO: '2026-10-01', amountFils: 8500 }];
    assert.deepEqual(projection(due, [reminder, annual]), { count: 2, totalFils: 9200, estimated: false });
    assert.equal(projection([], october).totalFils, 700);
  } finally { setMonthStartDay(1); }
});

for (const language of ['en', 'ar']) test(`${language} Upcoming separates overdue, estimated, today, the next six dates, and later`, () => {
  const h = createHarness({ language });
  const { PaymentAgenda } = h.deps['@/components/bills/payment-agenda'];
  const day = (daysLeft, estimated = false) => ({ id: String(daysLeft), title: `Row(${daysLeft})`,
    category: 'utilities', kind: 'bill', dateISO: h.format.shiftISO('2026-09-15', daysLeft), daysLeft,
    amountFils: 100, paid: false, estimated });
  const opened = [];
  const items = [day(8), day(7), day(-2, true), day(6), day(0), day(-1), day(1), { ...day(9), paid: true }];
  const tree = PaymentAgenda({ items, includePaid: false, upcomingFrom: '2026-09-15', onOpen: row => opened.push(row) });
  for (const [key, days] of Object.entries({ overdue: [-1], 'expected-earlier': [-2], today: [0], week: [1, 6], later: [7, 8] })) {
    const rows = walk(byId(tree, 'bills-' + key)).filter(node => node.type === 'Pressable');
    assert.deepEqual(rows.map(row => row.props.accessibilityLabel.split('.')[0]), days.map(n => `Row(${n})`));
    for (const row of rows) row.props.onPress();
  }
  assert.equal(opened.length, 7);
  assert.equal(opened.every(row => items.includes(row)), true);
  assert.match(text(byId(tree, 'bills-week')), language === 'ar' ? /هذا الأسبوع/ : /This week/);
});

test('a matching reminder inherits the actual subscription price rise, never a different or ambiguous price', () => {
  const plan = { title: 'Spotify', category: 'entertainment', group: 'subscription', status: 'active',
    cadence: 'monthly', lastAmountFils: 1500, avgAmountFils: 1100, priorTypicalFils: 1000, priceIncreased: true,
    monthlyEquivalentFils: 1500, nextExpectedISO: '2026-09-18', lastChargedISO: '2026-08-18', chargeCount: 5 };
  const render = (amountFils, detected) => {
    const h = createHarness({ state: { bills: [{ ...reminder, title: 'Spotify', amountFils, dueDay: 18 }] } });
    h.deps['@/lib/subscriptions'].peekSubscriptionDetection = () => detected;
    return h.render('bills');
  };
  const tree = render(1500, [plan]);
  assert.match(text(byId(tree, 'bills-price-up-bill-shop')), /was AED 10.00 · Price went up/);
  assert.equal(byId(tree, 'bills-price-up-sub-spotify'), undefined);
  const row = walk(byId(tree, 'payment-agenda')).find(node => node.props?.accessibilityLabel?.startsWith('Spotify.'));
  assert.match(row.props.accessibilityLabel, /Price went up/);
  assert.equal(byId(render(1600, [plan]), 'bills-price-up-bill-shop'), undefined);
  assert.equal(byId(render(1500, [plan, { ...plan, priceTrackFils: [900] }]), 'bills-price-up-bill-shop'), undefined);
});

test('Bills can keep a same-ledger answer while refreshing, but drops it after any scope change', () => {
  const states = {};
  const h = createHarness({ platform: 'ios', states });
  const subscriptions = h.deps['@/lib/subscriptions'];
  const result = subscriptions.detectSubscriptions();
  subscriptions.peekSubscriptionDetection = () => result;
  h.deps['@react-navigation/native'].useFocusEffect = setup => setup();
  h.render('bills');
  const [, slot, cache] = h.events.find(event => event[2]?.value === result);
  states[slot] = cache;
  subscriptions.peekSubscriptionDetection = () => null;
  h.deps['@react-navigation/native'].useFocusEffect = () => {};
  h.state.transactions = [...h.state.transactions];
  const refreshing = h.render('bills');
  assert.ok(byId(refreshing, 'bills-refreshing'));
  assert.match(text(refreshing), /Spotify/);
  const store = h.deps['@/lib/store'].useStore();
  store.getStateGeneration = () => 1;
  assert.doesNotMatch(text(h.render('bills')), /Spotify/);
  store.getStateGeneration = () => 0;
  const ledgerMoney = h.state.ledgerMoney;
  h.state.ledgerMoney = { currency: 'KWD', exponent: 3 };
  assert.doesNotMatch(text(h.render('bills')), /Spotify/);
  h.state.ledgerMoney = ledgerMoney;
  const ledger = h.deps['@/lib/ledger'];
  const original = ledger.internalTransferIdsForState;
  ledger.internalTransferIdsForState = () => new Set(['new-internal-transfer']);
  assert.doesNotMatch(text(h.render('bills')), /Spotify/);
  ledger.internalTransferIdsForState = original;
  const clock = h.deps['@/hooks/use-today'];
  const today = clock.useToday;
  clock.useToday = () => new Date('2026-09-16T12:00:00Z');
  assert.doesNotMatch(text(h.render('bills')), /Spotify/);
  clock.useToday = today;
  assert.match(text(h.render('bills')), /Spotify/);
  h.state.accounts = h.state.accounts.map(account => ({ ...account, archived: true }));
  assert.doesNotMatch(text(h.render('bills')), /Spotify/);
});

test('a known empty ledger offers reminders immediately, unknown renewals wait for the scan', () => {
  const empty = createHarness({ empty: true });
  const first = empty.render('bills');
  assert.equal(byId(first, 'bills-list-pending'), undefined);
  assert.ok(byId(first, 'bills-empty-add'));
  const h = createHarness({ state: { cardDues: [], bills: [] } });
  const pending = h.render('bills');
  assert.ok(byId(pending, 'bills-list-pending'));
  assert.equal(byId(pending, 'bills-empty-add'), undefined);
  h.deps['@/lib/subscriptions'].peekSubscriptionDetection = () => [];
  const complete = h.render('bills');
  assert.equal(byId(complete, 'bills-list-pending'), undefined);
  byId(complete, 'bills-empty-add').props.onPress();
  assert.equal(h.events.at(-1)[2], true);
});
