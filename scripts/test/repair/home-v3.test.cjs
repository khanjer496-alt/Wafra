'use strict';
// Home v3 (owner decision, October 2026): "Spent in <Month>" with its trend
// and In · Net, then the transactions; everything else is off by default and
// stays in Customize Home; one "Needs you" pill for what truly needs the
// person. Source-component contract harness (journal-harness.cjs).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { harness, walk, text } = require('./journal-harness.cjs');

const root = path.resolve(__dirname, '../../..');
const ids = (tree) => walk(tree).map((node) => node.props?.testID).filter(Boolean);
const byId = (tree, id) => walk(tree).find((node) => node.props?.testID === id);
const ALL = ['greeting', 'hero', 'today', 'overview', 'week', 'activity', 'due', 'upcoming', 'transfers', 'insight', 'assistant', 'capture'];
/** The phone's own date, so the first hours of a month do not count as the last day of the one before. */
const localToday = (now = new Date()) => [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');

test('the default Home shows the greeting, spending with daily and weekly filters, and transactions', () => {
  const { tree } = harness({ homeWidgets: 'default' });
  const shown = ids(tree);
  for (const id of ['home-section-greeting', 'reference-home-summary', 'home-spending-total', 'home-hero-flow',
    'home-spend-day', 'home-spend-week', 'home-widget-activity', 'home-see-all', 'home-customize-link']) {
    assert.ok(shown.includes(id), `${id} is on Home`);
  }
  for (const id of ['home-today', 'home-week', 'journal-summary', 'home-widget-due', 'home-widget-upcoming',
    'home-widget-insight', 'home-widget-assistant', 'journal-import-controls', 'home-widget-transfers', 'home-capture-stopped']) {
    assert.ok(!shown.includes(id), `${id} is off by default`);
  }
  // No repeated day totals under the day labels; each listed day is one quiet label.
  const days = walk(tree).filter((node) => /^home-activity-day-/.test(node.props?.testID ?? ''));
  assert.equal(days.length, 2);
  for (const day of days) assert.equal(walk(day).filter((node) => node.type === 'Money').length, 0);
});

test('the hero owns the period figures even when the overview is moved below activity', () => {
  for (const language of ['en', 'ar']) {
    const order = ALL.filter(id => id !== 'overview');
    order.splice(order.indexOf('activity') + 1, 0, 'overview');
    const period = { mode: 'month', key: '2026-08' };
    const { tree, events } = harness({ language, homeWidgets: { order, hidden: [] }, period });
    const shown = ids(tree);
    for (const id of ['reference-home-summary', 'home-spending-total', 'home-income-summary', 'home-net-summary']) {
      assert.equal(shown.filter(value => value === id).length, 1, id);
    }
    assert.ok(shown.indexOf('home-section-activity') < shown.indexOf('home-overview-links'));
    assert.ok(!shown.includes('journal-summary'));
    const row = byId(tree, 'home-section-overview');
    byId(row, 'home-period').props.onPress();
    byId(row, 'home-overview-spending').props.onPress();
    byId(row, 'home-overview-income').props.onPress();
    assert.deepEqual(events.slice(-3), [['state', period], ['route', '/flow'], ['route', '/transactions?type=income']]);
  }
});

test('day and week filters carry dates only and respect custom widgets on the month view', () => {
  for (const day of [true, false]) for (const week of [true, false]) {
    const hidden = [...(day ? [] : ['today']), ...(week ? [] : ['week'])];
    const { tree, events } = harness({ homeWidgets: { order: ALL, hidden } });
    for (const id of ['day', 'week']) {
      const filter = byId(tree, `home-spend-${id}`);
      assert.equal(filter.props.accessibilityLabel.includes('AED'), false, id);
      assert.ok(ids(tree).indexOf(filter.props.testID) < ids(tree).indexOf('home-hero-card'));
      assert.equal(filter.props.accessibilityRole, 'button');
      filter.props.onPress();
      assert.equal(events.at(-1)[0], 'period');
      const range = events.at(-1)[1];
      assert.equal(range.mode, 'range');
      assert.equal(range.from === range.to, id === 'day');
    }
    assert.equal(!!byId(tree, 'home-today-total'), day);
    assert.equal(!!byId(tree, 'home-week'), week);
    assert.equal(byId(tree, 'home-week-chart'), undefined);
  }
});

test('a selected week has one chart, seven labelled days, visible dates and the live budget', () => {
  const initial = harness({ homeWidgets: 'default' });
  byId(initial.tree, 'home-spend-week').props.onPress();
  const [, period] = initial.events.at(-1);
  const budgets = [{ category: 'dining', limitFils: 60000 }];
  for (const largeText of [true, false]) {
    const { tree, events } = harness({ homeWidgets: { order: ALL, hidden: [] }, period, budgets, largeText });
    assert.equal(ids(tree).filter(id => id === 'home-week-chart').length, 1);
    assert.equal(ids(tree).filter(id => id.startsWith('home-spend-value-')).length, 7);
    assert.ok(text(byId(tree, 'home-week-dates')).trim());
    assert.equal(byId(tree, 'home-week'), undefined);
    assert.equal(byId(tree, 'home-today-total'), undefined);
    assert.equal(ids(tree).filter(id => id === 'home-left-to-spend').length, 1);
    byId(tree, `home-spend-bar-${period.from}`).props.onPress();
    assert.equal(events.at(-1)[1].period.to, period.from);
    byId(tree, 'home-range-previous').props.onPress();
    assert.ok(events.at(-1)[1].to < period.from);
  }
});

test('the custom Today activity tile opens the same day as the shortcut while viewing an older year', () => {
  const { tree, events } = harness({ period: { mode: 'year', year: 2025 } });
  byId(tree, 'home-spend-day').props.onPress();
  const [, day] = events.at(-1);
  assert.equal(day.mode, 'range');
  assert.equal(day.from, day.to);
  byId(tree, 'home-today-total').props.onPress();
  assert.equal(events.at(-2)[0], 'period');
  assert.deepEqual({ ...events.at(-2)[1] }, { ...day });
  assert.deepEqual(events.at(-1), ['route', '/transactions']);
});

test('the default spending card filters totals for whole years, custom dates and all time', () => {
  for (const [period, amount] of [
    [{ mode: 'year', year: 2026 }, '379.34'],
    [{ mode: 'year', year: 2025 }, '0.00'],
    [{ mode: 'range', from: '2026-09-05', to: '2026-09-05' }, '134.99'],
    [{ mode: 'all' }, '379.34'],
  ]) {
    const { tree, events } = harness({ homeWidgets: 'default', period });
    // One row of dates chooses the period; the card repeats no second picker.
    assert.equal(byId(tree, 'home-period-filter'), undefined);
    const card = byId(tree, 'home-hero-card');
    card.props.onPress();
    assert.deepEqual(events.at(-1), ['route', '/flow?view=categories&filter=all'], 'the card opens these dates in Spending');
    assert.equal(events.some(([kind]) => kind === 'period'), false, 'without changing them');
    const spoken = card.props.accessibilityLabel;
    assert.ok(spoken.split('. In ')[0].endsWith(`, AED ${amount}`), spoken);
    if (period.mode === 'range') assert.equal(byId(tree, 'home-hero-flow'), undefined);
    assert.equal(card.props.accessibilityActions, undefined);
    assert.equal(byId(tree, 'home-hero-current'), undefined);
    assert.equal(byId(tree, 'home-hero-line'), undefined);
  }
  const hidden = harness({ homeWidgets: { order: ALL, hidden: ['hero', 'overview'] } });
  assert.ok(byId(hidden.tree, 'home-period-filter'));
});

test('the new Home renders fewer elements than the same ledger with every section on', () => {
  const lean = walk(harness({ homeWidgets: 'default' }).tree).length;
  const full = walk(harness({ homeWidgets: { order: [...ALL], hidden: [] } }).tree).length;
  assert.ok(lean < full * 0.7, `default ${lean} elements, every section ${full}`);
});

test('the hero speaks the month, the figure, the trend, In and Net in one label', () => {
  const h = harness({ homeWidgets: 'default' });
  const card = byId(h.tree, 'home-hero-card');
  assert.equal(card.props.accessibilityRole, 'button');
  assert.equal(card.props.accessibilityState, undefined, 'it opens Spending; nothing expands');
  assert.equal(card.props.accessibilityHint, 'Opens Spending.');
  // The harness ledger is dated September 2026: in any other year the month says its year.
  const month = new Date().getFullYear() === 2026 ? 'September' : 'September 2026';
  assert.equal(card.props.accessibilityLabel, `Spent in ${month}, AED 379.34. In AED 0.00. Net AED −379.34`);
  // Named actions: increment/decrement reach VoiceOver only on an adjustable control, and the card is a button.
  assert.equal(card.props.accessibilityActions.map((action) => action.name).join(), 'previousMonth');
  assert.ok(card.props.accessibilityActions[0].label.startsWith('Show '));
  assert.equal(byId(h.tree, 'home-hero-current'), undefined, 'the way back is drawn only while last month is up');
  // Decorative pieces are hidden from assistive tech.
  for (const id of ['home-hero-line', 'home-hero-flow']) assert.equal(byId(h.tree, id).props.accessibilityElementsHidden, true, id);
});

test('Home names its categories under the transactions and keeps the spending card legible after a reorder', () => {
  const style = node => Object.assign({}, ...[node.props.style].flat().filter(Boolean));
  for (const language of ['en', 'ar']) {
    const { tree, events } = harness({ language, width: 1024, homeWidgets: 'default' });
    const section = byId(tree, 'home-hero-categories');
    const order = ids(tree);
    assert.ok(order.indexOf('home-widget-activity') < order.indexOf('home-hero-categories'), 'after the transactions');
    assert.ok(order.indexOf('home-hero-categories') < order.indexOf('home-payday'), 'before the shortcuts');
    const header = walk(section).find(node => node.props?.accessibilityRole === 'header');
    // The card can be turned to last month while these rows stay: they name their own dates.
    assert.ok(header.props.accessibilityLabel.startsWith(language === 'ar' ? 'الإنفاق حسب الفئة، سبتمبر' : 'Spending by category, September'), header.props.accessibilityLabel);
    assert.ok(text(byId(section, 'home-categories-period')).trim());
    const seeAll = byId(section, 'home-categories-see-all');
    assert.equal(seeAll.props.accessibilityRole, 'button');
    seeAll.props.onPress();
    assert.deepEqual(events.at(-1), ['route', '/flow?view=categories&filter=all']);
    assert.deepEqual(ids(section).filter(id => id.startsWith('home-hero-category-')),
      ['home-hero-category-shopping', 'home-hero-category-transport', 'home-hero-category-dining']);
    const moved = harness({ language, width: 1024, homeWidgets: { order: ['activity', 'hero', 'greeting'], hidden: [] } }).tree;
    assert.equal(style(byId(moved, 'reference-home-summary')).backgroundColor, style(byId(tree, 'reference-home-summary')).backgroundColor);
    assert.equal(style(byId(moved, 'home-hero-label')).color, style(byId(tree, 'home-hero-label')).color);
    assert.ok(style(byId(moved, 'home-hero-line')).width < 800, 'the chart fits the tablet column');
  }
});

test('compact Home glyphs use Spending colours, reserving unspent budget colours only for a month', () => {
  const { categoryColors, CATEGORY_INK } = require('./load-typescript.cjs')(path.join(root, 'src/lib/category-colors.ts'));
  // Both custom ids default to rent's colour. Equal spending breaks ties by id, not transaction order.
  const first = 'custom:expense:00000000000000000000000000000010';
  const second = 'custom:expense:0000000000000000000000000000001b';
  const budgets = [{ category: 'rent', limitFils: 50000 }];
  const transactions = [second, first, 'dining'].map(category => ({
    id: category, category, title: 'Store', date: '2026-09-06', amountFils: 500, accountId: 'bank', type: 'expense', source: 'manual',
  }));
  for (const period of [{ mode: 'month', key: '2026-09' }, { mode: 'range', from: '2026-08-31', to: '2026-09-06' },
    { mode: 'year', year: 2026 }]) {
    const { tree } = harness({ homeWidgets: 'default', period, transactions, budgets });
    const colors = categoryColors([first, second, 'dining', ...(period.mode === 'month' ? ['rent'] : [])]);
    assert.equal(byId(tree, 'home-hero-category-rent'), undefined);
    for (const category of [first, second, 'dining']) {
      const row = byId(tree, `home-hero-category-${category}`);
      const tile = walk(row).find(node => node.props.importantForAccessibility === 'no');
      const style = Object.assign({}, ...tile.props.style);
      assert.equal(style.width, 34);
      assert.equal(style.backgroundColor, colors.get(category), `${period.mode} ${category}`);
      const icon = walk(tile).find(node => node.type === 'Icon');
      assert.equal(icon.props.name, category === 'dining' ? 'dining' : 'receipt');
      assert.equal(icon.props.color, CATEGORY_INK);
      assert.equal(icon.props.strokeWidth, 2);
    }
  }
});

test('every transaction row is one tap target that opens its detail sheet', () => {
  const h = harness({ homeWidgets: 'default' });
  const list = byId(h.tree, 'home-widget-activity');
  const rows = walk(list).filter((node) => node.type === 'Pressable' && node.props.accessibilityRole === 'button'
    && /, (minus|plus) /.test(node.props.accessibilityLabel ?? ''));
  assert.equal(rows.length, 4);
  rows[0].props.onPress();
  assert.ok(h.events.some(([kind, value]) => kind === 'state' && value?.id === 'careem'), 'the row opens the transaction sheet');
  byId(h.tree, 'home-see-all').props.onPress();
  assert.deepEqual(h.events.at(-1), ['route', '/transactions']);
  // The same shared row everywhere else: merchant-entrypoints.test.cjs holds that rule.
  assert.equal(walk(list).filter((node) => node.props?.testID === 'transaction-details-link').length, rows.length);
});

test('Needs you: nothing, or only the highest-priority need, with a way there and a dismiss', () => {
  assert.equal(byId(harness({ homeWidgets: 'default' }).tree, 'home-needs-you'), undefined, 'nothing needs the person: no pill');
  // Android without Pro: tracking is paused, and outranks an overdue card.
  const overdue = [{ id: 'card-due', title: 'Sky', kind: 'card', dueId: 'due-1', dateISO: '2026-09-01', daysLeft: -3,
    amountFils: 500000, overdue: true, urgent: false }];
  const paused = harness({ homeWidgets: 'default', pro: false, upcoming: overdue });
  const pill = byId(paused.tree, 'home-needs-you');
  assert.ok(pill);
  const open = byId(paused.tree, 'home-needs-you-open');
  assert.equal(open.props.accessibilityRole, 'button');
  assert.equal(open.props.accessibilityLabel, 'Automatic capture is paused');
  open.props.onPress();
  assert.deepEqual(paused.events.at(-1), ['route', '/pro']);
  assert.equal(byId(paused.tree, 'home-needs-you-dismiss').props.accessibilityLabel, 'Dismiss');
  const scaffold = walk(paused.tree).find((node) => node.type === 'BandScaffold');
  assert.ok(scaffold.props.floatingClearance >= 60, 'the sheet clears the pill');
  // With tracking running, the overdue card payment is the need; it opens that payment.
  const card = harness({ homeWidgets: 'default', upcoming: overdue, cardDues: [{ id: 'due-1' }] });
  assert.equal(byId(card.tree, 'home-needs-you-open').props.accessibilityLabel, 'Sky payment overdue');
  byId(card.tree, 'home-needs-you-open').props.onPress();
  assert.equal(JSON.stringify(card.events.at(-1)), JSON.stringify(['state', { id: 'due-1' }]));
  // One short visible line at every text size; the full sentence is what it speaks.
  const line = walk(byId(card.tree, 'home-needs-you-open')).find((node) => node.props?.numberOfLines !== undefined);
  assert.equal(line.props.numberOfLines, 1);
  assert.ok(line.props.maxFontSizeMultiplier <= 1.2);
  assert.equal(text(line).trim(), 'Card payment overdue');
  const pillStyle = Object.assign({}, ...[walk(byId(card.tree, 'home-needs-you'))[1].props.style].flat(Infinity).filter(Boolean));
  assert.equal(pillStyle.height, 44, 'a fixed one-line pill');
  // A backup file is the last thing Home names: quiet, spoken with its reason, and "Not now" is kept for a month.
  const backup = harness({ homeWidgets: 'default', backupDue: 'first' });
  const backupOpen = byId(backup.tree, 'home-needs-you-open');
  assert.equal(backupOpen.props.accessibilityLabel, 'Back up your payments. You’ll need a backup file to move to a new phone.');
  assert.equal(text(walk(backupOpen).find((node) => node.props?.numberOfLines !== undefined)).trim(), 'Back up your payments');
  backupOpen.props.onPress();
  assert.deepEqual(backup.events.at(-1), ['route', '/settings-data']);
  const later = byId(backup.tree, 'home-needs-you-dismiss');
  assert.equal(later.props.accessibilityLabel, 'Not now');
  later.props.onPress();
  assert.deepEqual(backup.events.at(-1), ['dismiss-backup']);
  assert.equal(byId(harness({ homeWidgets: 'default', backupDue: 'first', upcoming: overdue, cardDues: [{ id: 'due-1' }] }).tree,
    'home-needs-you-open').props.accessibilityLabel, 'Sky payment overdue', 'anything that needs the person comes first');
  // A deliberate opt-out of capture is not nagged about.
  assert.equal(byId(harness({ homeWidgets: 'default', optOut: true }).tree, 'home-needs-you'), undefined);
});

test('set up for days and nothing has ever arrived: Home says so, names the right automation and takes "not yet" for an answer', () => {
  const asked = [];
  const waiting = (route, extra = {}) => harness({ homeWidgets: 'default', transactions: [], neverStarted: { shown: true, route, notPaidYet: () => asked.push(route) }, ...extra });
  const h = waiting('notification');
  const notice = byId(h.tree, 'home-capture-nothing-yet');
  assert.ok(notice, 'drawn although Capture is off in Customize Home');
  assert.match(text(notice), /No payments have arrived yet/);
  assert.equal(byId(h.tree, 'home-capture-ready'), undefined, 'not "ready for your next bank message" at the same time');
  byId(h.tree, 'home-capture-not-paid-yet').props.onPress();
  assert.deepEqual(asked, ['notification']);
  assert.equal(byId(harness({ homeWidgets: 'default' }).tree, 'home-capture-nothing-yet'), undefined);
});

test('Capture shows by itself while tracking is off, and not once it is running or only paused', () => {
  const ids = (tree) => walk(tree).map((node) => node.props?.testID).filter(Boolean);
  assert.ok(!ids(harness({ homeWidgets: 'default' }).tree).includes('journal-import-controls'), 'running: off as saved');
  const off = harness({ homeWidgets: 'default', needsPermission: true });
  const drawn = ids(off.tree);
  assert.ok(drawn.includes('home-section-capture'), 'tracking off: Capture is drawn');
  assert.ok(drawn.indexOf('home-section-capture') > drawn.indexOf('home-widget-activity'), 'at its saved place, after the transactions');
  // Paused (Android without Pro) can last for good: the dismissable pill names it, Capture stays as saved.
  const paused = harness({ homeWidgets: 'default', pro: false });
  assert.ok(!ids(paused.tree).includes('home-section-capture'));
  assert.ok(byId(paused.tree, 'home-needs-you'), 'the pill still names it');
  // A deliberate opt-out is not a need.
  assert.ok(!ids(harness({ homeWidgets: 'default', optOut: true }).tree).includes('journal-import-controls'));
});

test('Home: a quiet line for transfers the Needs you pill does not name; no heading over an empty list', () => {
  const home = fs.readFileSync(path.join(root, 'src/screens/journal-home-screen.tsx'), 'utf8');
  assert.match(home, /const quietTransfers = !homeWidgetVisible\(drawnWidgets, 'transfers'\) && pendingTransfers\s*&& pendingTransfers\.count > 0 && pendingTransfers\.questions === 0/);
  assert.match(home, /footer=\{quietTransfers\}/);
  assert.match(home, /testID="home-transfers-waiting"[\s\S]{0,200}accessibilityLabel=\{homeWords\.transfersWaiting\(pendingTransfers\.count\)\}/);
  const recent = fs.readFileSync(path.join(root, 'src/components/home/home-recent.tsx'), 'utf8');
  assert.match(recent, /if \(count === 0 && !empty && !footer\) return null;/);
  // With no rows, the empty state stands in for the footer: never two links to Transfers side by side.
  assert.match(recent, /count === 0 \? empty \?\? footer \?\? null/);
  assert.match(recent, /\{count > 0 \? footer \?\? null : null\}/);
  // Nor a category heading over nothing.
  assert.equal(byId(harness({ homeWidgets: 'default', transactions: [] }).tree, 'home-hero-categories'), undefined);
  // The early return sits after every hook.
  assert.ok(recent.indexOf('return null;') > recent.lastIndexOf('useMemo('));
});

test('Needs you floats above the tab bar normally, and sits inline at the top of the sheet with large text or a short window', () => {
  const overdue = [{ id: 'card-due', title: 'Sky', kind: 'card', dueId: 'due-1', dateISO: '2026-09-01', daysLeft: -3,
    amountFils: 500000, overdue: true, urgent: false }];
  const placement = (options) => {
    // iOS: no floating Add button, so the end padding is the pill's alone.
    const { tree } = harness({ homeWidgets: 'default', platform: 'ios', upcoming: overdue, ...options });
    const scaffold = walk(tree).find((node) => node.type === 'BandScaffold');
    const inSheet = walk(scaffold.props.children).find((node) => node.props?.testID === 'home-needs-you');
    const pill = byId(tree, 'home-needs-you');
    const style = Object.assign({}, ...[pill.props.style].flat(Infinity).filter(Boolean));
    const sheet = walk(scaffold.props.children[1]);
    return { inSheet: !!inSheet, style, clearance: scaffold.props.floatingClearance,
      beforeList: sheet.findIndex((node) => node.props?.testID === 'home-needs-you') < sheet.findIndex((node) => node.props?.testID === 'home-widget-activity'),
      label: byId(tree, 'home-needs-you-open').props.accessibilityLabel, dismiss: !!byId(tree, 'home-needs-you-dismiss') };
  };
  const floating = placement({});
  assert.equal(floating.inSheet, false, 'normal size: outside the scroll content');
  assert.equal(floating.style.position, 'absolute');
  assert.ok(floating.clearance >= 56, 'the sheet pads its end so the last rows scroll clear');
  for (const options of [{ largeText: true }, { fontScale: 1.2 }, { height: 699 }]) {
    const inline = placement(options);
    assert.equal(inline.inSheet, true, `${JSON.stringify(options)}: in the sheet`);
    assert.ok(inline.beforeList, 'above Transactions');
    assert.notEqual(inline.style.position, 'absolute');
    assert.equal(inline.style.alignSelf, 'stretch', 'full width');
    assert.equal(inline.clearance, 0, 'no floating clearance is added for it');
    assert.equal(inline.label, 'Sky payment overdue', 'the same need and spoken label');
    assert.ok(inline.dismiss, 'the same dismiss');
  }
  assert.equal(placement({ height: 700, fontScale: 1.19 }).inSheet, false, 'the thresholds: 700pt and 1.2x');
});

test('payments waiting in Review are one quiet line on Home: after every other need, and it opens Review', () => {
  const HOUR = 3600000;
  const waiting = (count) => Array.from({ length: count }, (_, i) => ({ id: `r${i}`, expiresAt: Date.now() + HOUR }));
  const lapsed = { id: 'old', expiresAt: Date.now() - HOUR };
  const h = harness({ homeWidgets: 'default', reviews: [...waiting(3), lapsed] });
  const open = byId(h.tree, 'home-needs-you-open');
  // Plain words, seen and heard alike; one Review no longer shows is not counted.
  assert.equal(open.props.accessibilityLabel, '3 payments to review');
  assert.equal(text(open).trim(), '3 payments to review');
  assert.equal(open.props.accessibilityHint, 'Opens Review');
  open.props.onPress();
  assert.deepEqual(h.events.at(-1), ['route', '/review-alerts']);
  // Quiet: the same calm ground as a limit's line, never the overdue card's warning colours, and no badge.
  const ground = (tree) => Object.assign({}, ...[walk(byId(tree, 'home-needs-you'))[1].props.style].flat(Infinity).filter(Boolean)).backgroundColor;
  const today = localToday();
  const overLimit = { budgets: [{ category: 'shopping', limitFils: 100 }], transactions: [{ id: 'store', title: 'Store', date: today,
    amountFils: 500, category: 'shopping', accountId: 'bank', type: 'expense', source: 'sms' }] };
  const overdue = { cardDues: [{ id: 'due-1' }], upcoming: [{ id: 'card-due', title: 'Sky', kind: 'card', dueId: 'due-1', dateISO: '2026-09-01',
    daysLeft: -3, amountFils: 500000, overdue: true, urgent: false }] };
  const limit = harness({ homeWidgets: 'default', reviews: waiting(3), ...overLimit });
  assert.equal(byId(limit.tree, 'home-needs-you-open').props.accessibilityLabel, '1 limit over', 'a limit comes first');
  const late = harness({ homeWidgets: 'default', reviews: waiting(3), ...overdue });
  assert.equal(byId(late.tree, 'home-needs-you-open').props.accessibilityLabel, 'Sky payment overdue', 'so does a late card payment');
  assert.equal(ground(h.tree), ground(limit.tree));
  assert.notEqual(ground(h.tree), ground(late.tree));
  assert.equal(walk(h.tree).filter((node) => node.type === 'BandCount').length, 0);
  // Nothing waiting, or only what has lapsed: no line at all.
  assert.equal(byId(harness({ homeWidgets: 'default', reviews: [lapsed] }).tree, 'home-needs-you'), undefined);
  const arabic = harness({ homeWidgets: 'default', language: 'ar', reviews: waiting(1) });
  const arabicLine = byId(arabic.tree, 'home-needs-you-open');
  assert.deepEqual([arabicLine.props.accessibilityLabel, arabicLine.props.accessibilityHint], ['عملية واحدة للمراجعة', 'يفتح المراجعة']);
});

test('a limit over this month comes after the money needs, and opens the limits', () => {
  const now = new Date();
  const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const h = harness({ homeWidgets: 'default', budgets: [{ category: 'shopping', limitFils: 100 }] });
  // The harness ledger is dated September 2026; a limit counts only in the running month.
  const pill = byId(h.tree, 'home-needs-you-open');
  if (key === '2026-09') {
    assert.equal(pill.props.accessibilityLabel, '1 limit over');
  } else {
    assert.equal(pill, undefined, 'last month\'s spending does not put this month over');
  }
});

test('a live limit notice from a previous year opens this month’s limited categories', () => {
  const today = localToday();
  const h = harness({ homeWidgets: 'default', period: { mode: 'year', year: Number(today.slice(0, 4)) - 1 },
    transactions: [{ id: 'store', title: 'Store', date: today, amountFils: 500, category: 'shopping',
      accountId: 'bank', type: 'expense', source: 'sms' }],
    budgets: [{ category: 'shopping', limitFils: 100 }] });
  const notice = byId(h.tree, 'home-needs-you-open');
  assert.equal(notice.props.accessibilityLabel, '1 limit over');
  notice.props.onPress();
  assert.deepEqual(h.events.slice(-2), [['resetPeriod'], ['route', '/flow?view=categories&filter=limited']]);
});

test('Arabic: every Home v3 word is Arabic and the layout mirrors through logical edges', () => {
  const h = harness({ homeWidgets: 'default', language: 'ar', pro: false });
  const words = text(h.tree);
  assert.match(words, /الإنفاق في سبتمبر/);
  assert.match(words, /العمليات/);
  assert.equal(byId(h.tree, 'home-needs-you-open').props.accessibilityLabel, 'الالتقاط التلقائي متوقف مؤقتًا');
  for (const file of ['home-hero', 'home-recent', 'needs-you-pill', 'home-sparkline']) {
    const source = fs.readFileSync(path.join(root, `src/components/home/${file}.tsx`), 'utf8');
    assert.doesNotMatch(source, /\b(left|right|marginLeft|marginRight|paddingLeft|paddingRight): /, `${file} uses start/end`);
    assert.doesNotMatch(source, /#[0-9A-Fa-f]{3,8}\b['"]/, `${file} has no hard-coded colour`);
  }
});

test('larger text stacks In and Net and keeps the hero figure on its own fitted line', () => {
  const h = harness({ homeWidgets: 'default', largeText: true });
  const flow = byId(h.tree, 'home-hero-flow');
  const flat = Object.assign({}, ...[flow.props.style].flat(Infinity).filter(Boolean));
  assert.equal(flat.flexDirection, 'column');
  assert.equal(byId(h.tree, 'home-spending-total').type !== undefined, true);
});

test('Home motion follows the coin rules: one native clock per group, no JS timers, gated on the reveal', () => {
  for (const file of ['home-hero', 'home-recent', 'needs-you-pill', 'home-sparkline']) {
    const source = fs.readFileSync(path.join(root, `src/components/home/${file}.tsx`), 'utf8');
    assert.doesNotMatch(source, /Animated\.(delay|sequence|stagger)\b|setTimeout|setInterval/, `${file}: no JS-timer staggers`);
    assert.doesNotMatch(source, /useNativeDriver: false/, `${file}: native driver only`);
  }
  const hero = fs.readFileSync(path.join(root, 'src/components/home/home-hero.tsx'), 'utf8');
  assert.match(hero, /useCoinClock\(\)/);
  assert.match(hero, /useCoinRun\(clock, reveal\.run, live\)/);
  assert.match(hero, /rotateY/);
  assert.match(hero, /perspective/);
  const recent = fs.readFileSync(path.join(root, 'src/components/home/home-recent.tsx'), 'utf8');
  assert.match(recent, /settledThisSession/);
  const tilt = fs.readFileSync(path.join(root, 'src/hooks/use-device-tilt.ts'), 'utf8');
  assert.match(tilt, /requireOptionalNativeModule/);
  assert.match(tilt, /Platform\.OS === 'web'/);
  assert.match(tilt, /reducedMotion/);
  const screen = fs.readFileSync(path.join(root, 'src/screens/journal-home-screen.tsx'), 'utf8');
  assert.match(screen, /hold=\{!revealReady\}/);
});

test('a single category still shows its amount: Home\'s total is a screen away', () => {
  const transactions = [{ id: 'one', category: 'groceries', title: 'Store', date: '2026-09-06', amountFils: 55000, accountId: 'bank', type: 'expense', source: 'manual' }];
  const { tree } = harness({ homeWidgets: 'default', period: { mode: 'month', key: '2026-09' }, transactions, budgets: [] });
  const row = byId(tree, 'home-hero-category-groceries');
  assert.match(text(row), /100%/);
  assert.match(text(row), /550\.00/);
});
