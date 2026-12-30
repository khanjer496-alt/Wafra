'use strict';
// Accounts: joining a renewed card to its older one cannot be undone, so it
// asks first and names both; inactive rows look quiet but can still be read.
// Rendered from the shipping source through the reference harness.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const { createHarness, walk, text } = require('./reference-harness.cjs');

const root = path.resolve(__dirname, '../../..');
const flat = (style) => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
const styleOf = (node, pressed = false) => flat(typeof node.props?.style === 'function' ? node.props.style({ pressed }) : node.props?.style);
const { contrastRatio } = load(path.join(root, 'src/lib/spending-calendar-tiles.ts'));
const accounts = createHarness().state.accounts;
const older = { id: 'older', name: 'Old Visa', kind: 'card', bankName: 'Emirates NBD', cardType: 'credit', last4: '7788', openingFils: 0, color: '#997349' };

function askedToJoin(options, name = older.name) {
  const h = createHarness({ ...options, state: { accounts: [...accounts, { ...older, name }] } });
  h.deps['@/lib/cards'].reissueSuggestions = () => [{ newAccountId: 'credit', candidateIds: ['older'] }];
  return { h, buttons: walk(h.render('wallet')).filter((n) => n.type === 'Pressable' && n.props.onPress) };
}
const changes = (h) => h.events.filter((e) => e[0] === 'mergeRenewedCard' || e[0] === 'markCardsDistinct');

for (const [language, link, question, warning] of [
  ['en', 'Link 7788 to 0294', 'Link these two cards?', /cannot be undone/],
  ['ar', 'اربط 7788 بـ 0294', 'ربط هاتين البطاقتين؟', /لا يمكن التراجع/],
]) {
  test(`joining two cards asks first, names both, and joins only after that (${language})`, () => {
    const { h, buttons } = askedToJoin({ language });
    buttons.find((n) => n.props.accessibilityLabel === link).props.onPress();
    assert.deepEqual(changes(h), [], 'nothing is joined by the first tap');
    const asked = h.events.find((e) => e[0] === 'state' && typeof e[2]?.onConfirm === 'function')[2];
    assert.equal(asked.question, question);
    // Both cards, by the digits printed on them, and that it stays done.
    assert.match(asked.body, /Old Visa •7788/);
    assert.match(asked.body, /NBD credit card •0294/);
    assert.match(asked.body, warning);
    asked.onConfirm();
    assert.deepEqual(changes(h), [['mergeRenewedCard', 'older', 'credit']]);
  });
}

test('a card named after its digits is not given them twice, and "Different card" still answers at once', () => {
  const { h, buttons } = askedToJoin({}, 'Credit Card •7788');
  buttons.find((n) => n.props.accessibilityLabel === 'Link 7788 to 0294').props.onPress();
  const asked = h.events.find((e) => e[0] === 'state' && typeof e[2]?.onConfirm === 'function')[2];
  assert.doesNotMatch(asked.body, /•7788 •7788/);
  buttons.find((n) => n.props.accessibilityLabel === 'Keep 0294 separate').props.onPress();
  assert.deepEqual(changes(h), [['markCardsDistinct', 'credit']]);
});

for (const theme of ['light', 'dark']) {
  test(`an inactive account can be read (${theme}), and still does not look like an active one`, () => {
    const state = { accounts: [...accounts, { ...older, archived: true }] };
    // The switch that opens the list is the page's own state: press it to learn which one.
    const closed = createHarness({ theme, state });
    walk(closed.render('wallet')).find((n) => n.props?.accessibilityState?.expanded === false && n.props.onPress).props.onPress();
    const opened = closed.events.filter((e) => e[0] === 'state').at(-1)[1];
    const h = createHarness({ theme, state, states: { [opened]: true } });
    const row = walk(h.render('wallet')).find((n) => n.type === 'Pressable' && /^Old Visa\. /.test(n.props.accessibilityLabel ?? ''));
    assert.ok(row, 'the inactive list is open');
    const palette = h.deps['@/hooks/use-theme'].useTheme();
    const sheet = h.deps['@/hooks/use-band'].useBand('accounts').sheet;
    // A faded row fades its words too: the text itself must stay at full strength.
    assert.equal(styleOf(row).opacity ?? 1, 1);
    const inks = walk(row).filter((n) => n.type === 'Text' && text(n).trim()).map((n) => styleOf(n).color);
    assert.ok(inks.length >= 2);
    for (const ground of [sheet, styleOf(row, true).backgroundColor]) {
      for (const ink of inks) assert.ok(contrastRatio(ink, ground) >= 4.5, `${ink} on ${ground}: ${contrastRatio(ink, ground).toFixed(2)}`);
    }
    assert.ok(!inks.includes(palette.text), 'full ink is for active accounts');
    const faded = walk(row).filter((n) => (styleOf(n).opacity ?? 1) < 1);
    assert.ok(faded.length > 0, 'its logo is faded');
    for (const node of faded) assert.doesNotMatch(text(node), /Old Visa/, 'no words inside the faded part');
  });
}
