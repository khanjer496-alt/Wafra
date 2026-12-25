'use strict';
// The Payment cards page, rendered from the shipping source through the
// reference harness: each card once, its figures with their currency, what a
// screen reader hears, faded rows that can still be read, and a card opened
// from a due row opening once. Synthetic ledger only.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const { createHarness, walk, text } = require('./reference-harness.cjs');

const root = path.resolve(__dirname, '../../..');
const byId = (tree, id) => walk(tree).find((node) => node.props?.testID === id);
const flat = (style) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
const written = (node) => text(node).replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
const plain = (label) => label.replace(/[\u2066-\u2069]/g, '');
const { contrastRatio } = load(path.join(root, 'src/lib/spending-calendar-tiles.ts'));

/** The page with its sheet and store boundaries stubbed. `render` draws it again in the same harness. */
function cardsPage(options = {}) {
  const h = createHarness(options);
  const { jsx } = h;
  if (options.amountsHidden) {
    // A fresh set, so the money hook and what draws with it start hidden.
    h.deps = { ...h.deps, '@/lib/amount-privacy': { useAmountsHiddenPreference: () => true, amountsHidden: () => true } };
    for (const name of ['ui/money', 'wallet/account-groups']) {
      h.deps[`@/components/${name}`] = load(path.join(root, `src/components/${name}.tsx`), h.deps);
    }
  }
  const { deps } = h;
  deps['@/components/card-detail-sheet'] = { CardDetailSheet: (p) => jsx('CardDetailSheet', p) };
  deps['@/components/ui/choice-sheet'] = { ChoiceSheet: (p) => jsx('ChoiceSheet', p) };
  deps['@/components/ui/confirm-sheet'] = { ConfirmSheet: (p) => jsx('ConfirmSheet', p) };
  deps['@/components/ui/layout'] = { Row: (p) => jsx('Row', p), Section: (p) => jsx('Section', p),
    SectionHeader: (p) => jsx('SectionHeader', p) };
  deps['@/lib/store'] = { ...deps['@/lib/store'], reliableBalanceFils: (_state, account) =>
    account.snapshotKind === 'outstanding' ? -account.snapshotFils : null };
  deps['@/lib/cards'] = { ...deps['@/lib/cards'], accountLastActivityISO: () => '2026-03-02' };
  let screen;
  const render = () => (screen ??= load(path.join(root, 'src/app/cards.tsx'), deps)).default();
  return { h, render };
}
const rowsOf = (tree) => walk(tree).filter((node) => node.type === 'Row');
const withLimit = (accounts) => accounts.map((a) => (a.id === 'credit' ? { ...a, creditLimitFils: 1000000 } : a));
const fab = { id: 'fab', name: 'FAB credit card', kind: 'card', bankName: 'FAB', cardType: 'credit', last4: '7713',
  openingFils: 0, snapshotKind: 'limit', snapshotFils: 100000, creditLimitFils: 1000000, color: '#E8C33A' };
const debit = { id: 'debit', name: 'NBD debit card', kind: 'card', bankName: 'Emirates NBD', cardType: 'debit', last4: '5521',
  openingFils: 0, color: '#166CA2' };
const accounts = createHarness().state.accounts;

/** Hooks that persist across renders and effects that run when their inputs change, like a mounted screen's. */
function mounted(page) {
  const slots = [];
  let slot = 0;
  let due = [];
  Object.assign(page.h.deps.react, {
    useState: (initial) => {
      const at = slot++;
      if (!(at in slots)) slots[at] = typeof initial === 'function' ? initial() : initial;
      return [slots[at], (value) => { slots[at] = typeof value === 'function' ? value(slots[at]) : value; }];
    },
    useRef: (value) => {
      const at = slot++;
      if (!(at in slots)) slots[at] = { current: value };
      return slots[at];
    },
    useEffect: (effect, deps) => {
      const at = slot++;
      const before = slots[at];
      if (!before || !deps || deps.length !== before.length || deps.some((value, i) => !Object.is(value, before[i]))) due.push(effect);
      slots[at] = deps;
    },
  });
  return () => {
    slot = 0;
    due = [];
    page.render();
    for (const effect of due) effect();
    slot = 0;
    due = [];
    const tree = page.render();
    for (const effect of due) effect();
    return tree;
  };
}
const detailOf = (tree) => walk(tree).find((node) => node.type === 'CardDetailSheet').props;

test('a card opened from a due row opens once: saving its limit or hiding it later does not open it again', () => {
  const page = cardsPage({ params: { card: 'credit' } });
  const { state } = page.h;
  const render = mounted(page);
  assert.equal(detailOf(render()).account?.id, 'credit', 'the due row lands on its card');
  detailOf(render()).onClose();
  assert.equal(detailOf(render()).account, null, 'closed by the person');
  // What saving a limit, hiding the card or a captured alert does: a new accounts list.
  state.accounts = withLimit(state.accounts);
  assert.equal(detailOf(render()).account, null, 'still closed after the limit is saved');
  state.accounts = state.accounts.map((a) => (a.id === 'credit' ? { ...a, archived: true } : a));
  assert.equal(detailOf(render()).account, null, 'still closed after the card is hidden');
});

test('a card opened before the accounts are read waits for them, and another card in the address still opens', () => {
  const options = { params: { card: 'credit' } };
  const page = cardsPage(options);
  const { state } = page.h;
  const loaded = [...state.accounts, fab];
  state.accounts = [];
  const render = mounted(page);
  assert.equal(detailOf(render()).account, null, 'no account yet');
  state.accounts = loaded;
  assert.equal(detailOf(render()).account?.id, 'credit', 'opens when the account arrives');
  detailOf(render()).onClose();
  options.params = { card: 'fab' };
  assert.equal(detailOf(render()).account?.id, 'fab');
});

test('a second reminder for the same card opens its sheet again', () => {
  const options = { params: { card: 'credit' } };
  const render = mounted(cardsPage(options));
  assert.equal(detailOf(render()).account?.id, 'credit');
  detailOf(render()).onClose();
  assert.deepEqual(options.params, {}, 'a closed sheet leaves the address');
  assert.equal(detailOf(render()).account, null);
  options.params = { card: 'credit' };
  assert.equal(detailOf(render()).account?.id, 'credit');
});

test('each card is on the page once, as a row, and no drawing repeats it', () => {
  const { render } = cardsPage({ state: { accounts: [...withLimit(accounts), fab, debit] } });
  const tree = render();
  assert.equal(rowsOf(tree).length, 3);
  for (const last4 of ['0294', '7713', '5521']) {
    assert.equal(written(tree).split(last4).length - 1, 1, `${last4} is written once`);
  }
  assert.deepEqual(walk(tree).filter((node) => Array.isArray(node.props?.cards)).map((node) => node.type), [],
    'nothing beside the rows is handed the cards to draw again');
  // The bank's logo is the only thing in a card's own colour.
  const painted = walk(tree).filter((node) => {
    const style = flat(typeof node.props?.style === 'function' ? node.props.style({ pressed: false }) : node.props?.style);
    return node.type === 'View' && [fab.color, debit.color].includes(style.backgroundColor) && (style.width ?? 99) > 48;
  });
  assert.deepEqual(painted, []);
});

test('a card row says its figures with the currency, and draws the share of the limit in use', () => {
  const { h, render } = cardsPage({ state: { accounts: [...withLimit(accounts), fab] } });
  const [credit, second] = rowsOf(render());
  assert.equal(written(credit), 'Emirates NBD Credit ·· 0294 · due 10 Sept AED 2,800.00 Outstanding AED 7,200.00 left');
  // The bank quoted only what is left, so the figure is this month's spending and says so.
  assert.equal(written(second), 'FAB Credit ·· 7713 AED 0.00 This month AED 1,000.00 left');
  // AED 2,800 of AED 10,000 is in use; AED 9,000 of AED 10,000 is close to the limit.
  const palette = h.deps['@/hooks/use-band'].useBand('accounts');
  const fill = (row, id) => flat(walk(byId(row, id)).find((node) => /%$/.test(String(flat(node.props?.style).width))
    && flat(node.props?.style).width !== '100%').props.style);
  assert.equal(Math.round(parseFloat(fill(credit, 'card-usage-credit').width)), 28);
  assert.equal(fill(credit, 'card-usage-credit').backgroundColor, palette.limitOk);
  assert.equal(Math.round(parseFloat(fill(second, 'card-usage-fab').width)), 90);
  assert.equal(fill(second, 'card-usage-fab').backgroundColor, palette.statusNear);
});

test('no limit entered: no bar, and the row still offers to set one', () => {
  const { render } = cardsPage({ state: { accounts: [...accounts, debit] } });
  const tree = render();
  assert.equal(byId(tree, 'card-usage-credit'), undefined);
  const [credit, second] = rowsOf(tree);
  assert.equal(written(credit), 'Emirates NBD Credit ·· 0294 · due 10 Sept AED 2,800.00 Outstanding · Set limit');
  assert.equal(plain(credit.props.accessibilityLabel),
    'NBD credit card. Card ending 0294. AED 2,800.00. Outstanding. due 10 Sept. Set limit, open statements and payments');
  // A debit card has no limit to set.
  assert.equal(written(second), 'Emirates NBD Debit ·· 5521 AED 0.00 This month');
});

test('a card row is spoken with its number, figure, due date and what is left, then what it opens', () => {
  const { render } = cardsPage({ state: { accounts: [...withLimit(accounts), fab, debit] } });
  assert.deepEqual(rowsOf(render()).map((row) => plain(row.props.accessibilityLabel)), [
    'NBD credit card. Card ending 0294. AED 2,800.00. Outstanding. due 10 Sept. AED 7,200.00 left, open statements and payments',
    // Only what is left was quoted, so what the bar shows is said as well. (This
    // harness's formatter always prints decimals; the app says "AED 10,000".)
    'FAB credit card. Card ending 7713. AED 0.00. This month. AED 9,000.00 used of your AED 10,000.00 limit. AED 1,000.00 left, open statements and payments',
    'NBD debit card. Card ending 5521. AED 0.00. This month, open statements and payments',
  ]);
});

test('in Arabic a card row keeps its currency and speaks the same facts', () => {
  const { render } = cardsPage({ language: 'ar', state: { accounts: [...withLimit(accounts), fab] } });
  const [credit] = rowsOf(render());
  assert.match(plain(written(credit)), /2,800\.00 د\.إ|د\.إ 2,800\.00/);
  const spoken = plain(credit.props.accessibilityLabel);
  assert.match(spoken, /^NBD credit card\. بطاقة تنتهي بـ\s0294\. .*2,800\.00.*المستحق.*مستحق .*متاح .*7,200\.00.*، افتح الكشوف والدفعات$/);
});

test('hidden amounts stay hidden in a card row, written and spoken', () => {
  const { render } = cardsPage({ amountsHidden: true, state: { accounts: [...withLimit(accounts), fab] } });
  const rows = rowsOf(render());
  for (const row of rows) {
    assert.doesNotMatch(plain(row.props.accessibilityLabel), /\d,\d{3}|\.\d\d|•/);
    assert.doesNotMatch(written(row), /\d,\d{3}|\.\d\d/);
  }
  assert.match(plain(rows[0].props.accessibilityLabel), /^NBD credit card\. Card ending 0294\. amount hidden\. Outstanding/);
});

test('a card named after its last four digits says them once', () => {
  const named = { ...accounts.find((a) => a.id === 'credit'), name: 'Credit Card •0294' };
  const { render } = cardsPage({ state: { accounts: [named] } });
  assert.equal(plain(rowsOf(render())[0].props.accessibilityLabel).split('0294').length - 1, 1);
});

test('larger text puts the figure under the card name instead of squeezing it', () => {
  const { render } = cardsPage({ largeText: true, state: { accounts: withLimit(accounts) } });
  const [credit] = rowsOf(render());
  const line = walk(credit).find((node) => node.type === 'View' && flat(node.props.style).flexWrap === 'wrap');
  assert.ok(line, 'name and figure may take a line each');
  const figure = walk(line).find((node) => flat(node.props?.style).flexBasis === '100%');
  assert.match(written(figure), /AED 2,800\.00 Outstanding/);
  assert.doesNotMatch(written(figure), /Emirates NBD/);
});

for (const theme of ['light', 'dark']) {
  test(`an inactive card can be read (${theme}), and still does not look like an active one`, () => {
    const old = { ...accounts.find((a) => a.id === 'credit'), id: 'old', name: 'Old card', last4: '4410', archived: true };
    // The first useState is the page's own "show inactive cards".
    const { h, render } = cardsPage({ theme, states: { 0: true }, state: { accounts: [...accounts, old], cardDues: [] } });
    const [active, inactive] = rowsOf(render());
    assert.match(written(inactive), /4410/);
    const palette = h.deps['@/hooks/use-theme'].useTheme();
    const sheet = h.deps['@/hooks/use-band'].useBand('accounts').sheet;
    // A faded row fades its words too: the text itself must stay at full strength.
    assert.equal(flat(inactive.props.style).opacity ?? 1, 1);
    const inks = (row) => walk(row).filter((node) => node.type === 'Text' && written(node))
      .map((node) => flat(node.props.style).color);
    assert.ok(inks(inactive).length >= 4);
    for (const ink of inks(inactive)) {
      assert.ok(contrastRatio(ink, sheet) >= 4.5, `${ink} on ${sheet}: ${contrastRatio(ink, sheet).toFixed(2)}`);
    }
    assert.ok(inks(active).includes(palette.text), 'an active card is written in full ink');
    assert.ok(!inks(inactive).includes(palette.text), 'an inactive one is not');
    const faded = walk(inactive).filter((node) => (flat(node.props?.style).opacity ?? 1) < 1);
    assert.ok(faded.length > 0, 'its logo is faded');
    for (const node of faded) assert.equal(written(node).replace(/[A-Z]{1,3}/g, '').trim(), '', 'no words inside the faded part');
  });
}
