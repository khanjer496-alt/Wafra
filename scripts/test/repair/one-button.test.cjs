'use strict';
// One button, and one order for an action and its way out: side by side the way
// out is at the start and the action at the end; stacked, the action is first.
// The first tests read the source, so the old green button cannot come back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const { createHarness, walk } = require('./reference-harness.cjs');

const root = path.resolve(__dirname, '../../..');
const src = path.join(root, 'src');
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((item) => item.isDirectory()
  ? files(path.join(dir, item.name)) : item.name.endsWith('.tsx') ? [path.join(dir, item.name)] : []);
const flat = (style) => Object.assign({}, ...[typeof style === 'function' ? style({ pressed: false }) : style].flat(9).filter(Boolean));

const { BandPalettes, Colors } = load(path.join(src, 'constants/theme.ts'), {
  '@/global.css': {}, 'react-native': { Platform: { select: (values) => values.android } },
});

test('no screen draws a green button of its own', () => {
  const own = [];
  for (const file of files(src)) {
    const tags = fs.readFileSync(file, 'utf8').match(/<(?:Pressable|SpringPressable)\b(?:=>|[^>])*>/g) ?? [];
    if (tags.some((tag) => /backgroundColor: theme\.primary\b/.test(tag))) own.push(path.relative(src, file));
  }
  // Home's round Add is the one green action in the design.
  assert.deepEqual(own, ['components/home-add-button.tsx']);
});

test('a screen with a band draws its buttons in its own colour', () => {
  const borrowed = files(src).filter((file) => {
    const source = fs.readFileSync(file, 'utf8');
    return /\buseBand\(/.test(source) && /import \{[^}]*\bButton\b[^}]*\} from '@\/components\/ui\/controls'/.test(source);
  }).map((file) => path.relative(src, file));
  assert.deepEqual(borrowed, []);
});

test('a confirmation over a coloured screen wears that screen’s colour', () => {
  // Home, Spending and Settings are neutral ink, which is what a confirmation has by itself.
  const neutral = [];
  for (const file of files(src)) {
    const source = fs.readFileSync(file, 'utf8');
    if (!/const band = useBand\('(?:accounts|flow|bills)'\)/.test(source)) continue;
    for (const [tag] of source.matchAll(/<ConfirmSheet\b[\s\S]*?\n?\s*\/>/g)) if (!/palette=\{band\}/.test(tag)) neutral.push(path.relative(src, file));
  }
  assert.deepEqual(neutral, []);
});

/** What a drawn button looks like, whichever component drew it. */
const look = (node) => {
  const style = flat(node.props.style);
  const label = walk(node.props.children).find((child) => typeof child.props?.children === 'string');
  return { fill: style.backgroundColor, edge: style.borderColor, height: style.minHeight, radius: style.borderRadius,
    ink: flat(label.props.style).color, size: flat(label.props.style).fontSize };
};
const button = (tree, label) => walk(tree).find((node) => node.type === 'Pressable' && node.props.accessibilityLabel === label);

function harness(options) {
  const h = createHarness(options);
  h.haptics = [];
  h.deps['@/lib/haptics'] = { tapped: () => h.haptics.push('tap'), committed: () => h.haptics.push('commit') };
  h.local('@/components/ui/band/e-button');
  h.local('@/components/ui/controls');
  h.run = (file) => load(path.join(src, file), h.deps);
  return h;
}

for (const theme of ['light', 'dark']) test(`${theme}: a shared piece without a band gets the same button in neutral ink`, () => {
  const h = harness({ theme });
  const { EButton } = h.deps['@/components/ui/band/e-button'];
  const { Button } = h.deps['@/components/ui/controls'];
  const palette = BandPalettes[theme].home;
  const pairs = [['filled', { variant: 'primary' }], ['outline', { variant: 'secondary' }], ['ghost', { variant: 'quiet' }],
    ['danger', { color: { fill: palette.statusOver, text: palette.onFill } }]];
  for (const [variant, props] of pairs) for (const disabled of [false, true]) {
    if (variant === 'danger' && disabled) continue; // Drawn as switched off, not as a faded red.
    const shared = Button({ label: 'Save', variant, disabled, onPress() {} });
    assert.deepEqual(look(shared), look(EButton({ label: 'Save', palette, disabled, onPress() {}, ...props })), `${variant} ${disabled}`);
    assert.notEqual(look(shared).fill, Colors[theme].primary, variant);
  }
  const off = look(Button({ label: 'Delete', variant: 'danger', disabled: true, onPress() {} }));
  assert.deepEqual([off.fill, off.ink], [palette.glyphGround, palette.textSecondary]);
});

test('a shared piece keeps its button’s name, state, press and haptic', () => {
  const h = harness();
  const { Button } = h.deps['@/components/ui/controls'];
  const pressed = [];
  const row = Button({ label: 'Previous', inline: true, variant: 'outline', onPress: () => pressed.push('previous') });
  assert.equal(row.props.accessibilityRole, 'button');
  assert.equal(row.props.accessibilityLabel, 'Previous');
  assert.equal(flat(row.props.style).flex, 1, 'two in a row share it');
  assert.ok(flat(row.props.style).minHeight >= 48);
  row.props.onPress();
  Button({ label: 'Erase', variant: 'danger', haptic: 'commit', onPress: () => pressed.push('erase') }).props.onPress();
  Button({ label: 'Quiet', haptic: 'none', onPress: () => pressed.push('quiet') }).props.onPress();
  assert.deepEqual(pressed, ['previous', 'erase', 'quiet']);
  assert.deepEqual(h.haptics, ['tap', 'commit']);
  assert.equal(Button({ label: 'Wait', disabled: true, onPress() {} }).props.disabled, true);
});

/** The buttons of one pair from the start of the line to its end, or from the top down when stacked. */
function pair(tree, labels) {
  const row = walk(tree).find((node) => node.type === 'View' && [node.props.children].flat().filter((child) =>
    child?.type === 'Pressable' && labels.includes(child.props.accessibilityLabel)).length === 2);
  assert.ok(row, `${labels.join(' and ')} stand together`);
  const names = [row.props.children].flat().filter((child) => child?.type === 'Pressable').map((child) => child.props.accessibilityLabel);
  const style = flat(row.props.style);
  if (style.flexDirection === 'row-reverse') {
    assert.equal(style.flexWrap, 'wrap', 'two long labels take two lines instead of breaking inside the buttons');
    return names.reverse();
  }
  assert.notEqual(style.flexDirection, 'row', 'long labels need the action’s line first');
  assert.notEqual(style.flexWrap, 'wrap', 'stacked buttons keep the full width');
  return names;
}

function confirm(h, props) {
  const events = [];
  const tree = h.run('components/ui/confirm-sheet.tsx').ConfirmSheet({ visible: true, question: 'Delete this entry?', confirmLabel: 'Delete',
    onClose: () => events.push('close'), onConfirm: () => events.push('confirm'), onCancel: () => events.push('cancel'), ...props });
  return { tree, events };
}

test('a confirmation: Cancel is quiet at the start, the action fills the end, and only the action commits', () => {
  for (const theme of ['light', 'dark']) {
    const h = harness({ theme });
    const palette = BandPalettes[theme].home;
    const { tree, events } = confirm(h, { destructive: true });
    assert.deepEqual(pair(tree, ['Cancel', 'Delete']), ['Cancel', 'Delete']);
    const [cancel, action] = [look(button(tree, 'Cancel')), look(button(tree, 'Delete'))];
    assert.deepEqual([cancel.fill, cancel.ink, action.fill, action.ink], ['transparent', palette.tint, palette.statusOver, palette.onFill]);
    assert.deepEqual([cancel.height, action.height], [56, 56]);
    button(tree, 'Cancel').props.onPress();
    button(tree, 'Delete').props.onPress();
    assert.deepEqual(events, ['close', 'cancel', 'close', 'confirm'], 'the sheet is closed before the action runs');
    assert.deepEqual(h.haptics, ['tap', 'commit']);
  }
  const plain = confirm(harness(), { confirmLabel: 'Mark as paid' }).tree;
  assert.equal(look(button(plain, 'Mark as paid')).fill, BandPalettes.light.home.fill);
  // A screen's own colour, when it hands its band over.
  const accounts = confirm(harness(), { confirmLabel: 'Mark as paid', palette: BandPalettes.light.accounts }).tree;
  assert.equal(look(button(accounts, 'Mark as paid')).fill, BandPalettes.light.accounts.fill);
});

test('a confirmation at the largest text sizes stacks, the action first', () => {
  assert.deepEqual(pair(confirm(harness({ largeText: true }), {}).tree, ['Cancel', 'Delete']), ['Delete', 'Cancel']);
});

test('a confirmation in Arabic has the same order and its own word for Cancel', () => {
  const h = harness({ language: 'ar' });
  const { tree } = confirm(h, { confirmLabel: 'حذف' });
  assert.deepEqual(pair(tree, ['إلغاء', 'حذف']), ['إلغاء', 'حذف']);
});

test('asking for an amount: the current button, off until the amount is real', () => {
  const draw = (text) => {
    const h = harness({ states: { 0: text } });
    const events = [];
    const tree = h.run('components/ui/amount-sheet.tsx').AmountSheet({ visible: true, title: 'Add money', placeholder: 'Amount',
      palette: BandPalettes.light.accounts, onClose: () => events.push('close'), onSubmit: (fils) => events.push(fils) });
    return { save: button(tree, 'Save'), events };
  };
  assert.equal(draw('').save.props.disabled, true);
  const { save, events } = draw('12.50');
  assert.deepEqual([look(save).fill, look(save).height], [BandPalettes.light.accounts.fill, 56]);
  save.props.onPress();
  assert.deepEqual(events, ['close', 1250]);
});

test('the create sheets save with the current button in their screen’s colour', () => {
  const cases = [
    ['wallet', { 0: true, 1: 'Savings' }, 'Add account', 'accounts'],
    ['wallet', { 5: true, 6: 'Trip', 7: '5000' }, 'Create goal', 'accounts'],
    ['bills', { 7: true, 8: 'Etisalat', 9: '200.49', 10: '4' }, 'Save reminder', 'bills'],
  ];
  for (const [screen, states, label, band] of cases) {
    const h = harness({ states });
    const save = button(h.render(screen), label);
    assert.ok(save, label);
    assert.equal(save.props.disabled, false, label);
    assert.deepEqual([look(save).fill, look(save).height], [BandPalettes.light[band].fill, 56], label);
  }
});

test('editing a bill: Cancel at the start and Save at the end, Save first when stacked', () => {
  for (const [largeText, expected] of [[false, ['Cancel', 'Save bill']], [true, ['Save bill', 'Cancel']]]) {
    const h = harness({ largeText, states: { 1: true, 2: 'DEWA home', 3: '350', 4: '9' } });
    h.deps['@/components/ui/section-header'] = { SectionHeader: (props) => h.jsx('SectionHeader', props) };
    h.local('@/components/ui/layout');
    const sheet = h.run('components/bill-detail-sheet.tsx').BillDetailSheet({ onClose() {},
      bill: { bill: h.state.bills[0], status: 'upcoming', daysLeft: 2, dueISO: '2026-09-08' } });
    assert.deepEqual(pair(sheet, ['Cancel', 'Save bill']), expected);
  }
});

test('every pair of an action and Cancel is drawn by the shared pair or stacked with the action first', () => {
  // Reads the source: in one block of buttons, a way out may only come after the action.
  const wrong = [];
  for (const file of files(src)) {
    const source = fs.readFileSync(file, 'utf8');
    const name = path.relative(src, file);
    for (const [block] of source.matchAll(/<View\b[^>]*style=\{[^}]*(?:actions|Actions)[^>]*>[\s\S]*?<\/View>/g)) {
      const buttons = block.match(/<E?Button\b[\s\S]*?\/>/g) ?? [];
      const at = buttons.findIndex((tag) => /label=\{[^}]*(?:cancel|Cancel)/.test(tag));
      if (buttons.length < 2 || at < 0) continue;
      const reversed = new RegExp(`${/styles\.(\w+)/.exec(block)[1]}: \\{[^}]*row-reverse`).test(source);
      const row = !reversed && new RegExp(`${/styles\.(\w+)/.exec(block)[1]}: \\{[^}]*flexDirection: 'row'`).test(source);
      if (row ? at !== 0 : at === 0) wrong.push(name);
    }
  }
  assert.deepEqual(wrong, []);
});
