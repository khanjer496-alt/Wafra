'use strict';
// One search box: the same height, glass, clear button, placeholder and focus
// state wherever the app is searched. The first test reads the source, so a new
// screen cannot bring its own; the rest draw the shipping component.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const { createHarness, walk } = require('./reference-harness.cjs');

const root = path.resolve(__dirname, '../../..');
const src = path.join(root, 'src');
const shared = 'components/ui/search-field.tsx';
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((item) => item.isDirectory()
  ? files(path.join(dir, item.name)) : item.name.endsWith('.tsx') ? [path.join(dir, item.name)] : []);
const flat = (style) => Object.assign({}, ...[style].flat(9).filter(Boolean));

const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const luminance = (hex) => [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => sum + weight * lin(parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)), 0);
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('every place the app is searched uses the one box', () => {
  const own = [], uses = [];
  for (const file of files(src)) {
    const name = path.relative(src, file), source = fs.readFileSync(file, 'utf8');
    if (name === shared) continue;
    if (/<SearchField\b/.test(source)) uses.push(name);
    // Its own search input, or a form field labelled as a search.
    if (/inputMode="search"/.test(source) || /<TextField\b[^>]*?(?:label|placeholder)=\{[^}]*search/i.test(source)) own.push(name);
  }
  assert.deepEqual(own, []);
  for (const screen of ['app/settings.tsx', 'app/transactions.tsx', 'app/merchants.tsx', 'app/transfers.tsx', 'app/currency.tsx',
    'app/add-transaction.tsx', 'app/(tabs)/flow.tsx', 'components/country-picker-sheet.tsx', 'components/ledger-currency-sheet.tsx']) {
    assert.ok(uses.includes(screen), screen);
  }
});

const { BandPalettes, BAND_IDS } = load(path.join(root, 'src/constants/theme.ts'), {
  '@/global.css': {}, 'react-native': { Platform: { select: (values) => values.android } },
});

/** The shipping box, drawn again after each change like the app does. */
function box({ language = 'en', theme = 'light', largeText = false, platform = 'ios', reducedMotion = false, ...props } = {}) {
  const h = createHarness({ language, theme, largeText, platform });
  const states = []; let at = 0;
  h.deps.react.useState = (initial) => {
    const i = at++;
    if (!(i in states)) states[i] = initial;
    return [states[i], (next) => { states[i] = next; }];
  };
  // The spinner's wait runs in the phone's own animation, not in React.
  const fade = (set) => ({ ...set, delay: (ms) => fade({ ...set, wait: ms }), duration: () => fade(set),
    reduceMotion: (mode) => fade({ ...set, mode }) });
  Object.assign(h.deps['react-native-reanimated'], { FadeIn: fade({ wait: 0 }), ReduceMotion: { System: 'system', Never: 'never' } });
  const { SearchField } = load(path.join(src, shared), h.deps);
  let now = 0, spinner = null;
  let value = props.value ?? '';
  const draw = (more) => {
    at = 0;
    const tree = SearchField({ label: 'Search shops', placeholder: 'Shop, amount or account', testID: 'box', ...props, ...more,
      value, onChangeText: (next) => { value = next; } });
    const holder = walk(tree).find((node) => node.props?.entering);
    // The same one stays; another key is a new one, whose wait starts now.
    spinner = holder ? { ...holder, since: spinner && spinner.key === holder.key ? spinner.since : now } : null;
    const input = walk(tree).find((node) => node.type === 'TextInput');
    return { tree, input, frame: flat(tree.props.style), clear: walk(tree).find((node) => node.props?.testID === 'box-clear'),
      glass: walk(tree).find((node) => node.type === 'svg' || node.type === 'Icon') };
  };
  /** What the phone shows of the spinner by now, with nothing drawn again. */
  const spins = () => {
    if (!spinner) return false;
    const { wait, mode } = spinner.props.entering;
    return now - spinner.since >= (reducedMotion && mode !== 'never' ? 0 : wait);
  };
  return { ...h, draw, spins, spinner: () => spinner, wait: (ms) => { now += ms; }, value: () => value };
}

test('the box is the same size and shape on a band, on a sheet and in a sheet over any screen', () => {
  const palette = BandPalettes.light.home;
  const [band, sheet, plain] = [{ palette, onBand: true }, { palette }, {}].map((props) => box({ ...props, value: 'cafe' }).draw());
  const shape = ({ frame, input, clear }) => ({
    height: frame.minHeight, radius: frame.borderRadius, edge: frame.borderWidth, start: frame.paddingStart, gap: frame.gap,
    words: flat(input.props.style).fontSize, clear: [flat(clear.props.style).width, flat(clear.props.style).height],
  });
  assert.equal(band.frame.minHeight, 48);
  assert.ok(flat(band.clear.props.style).width >= 44, 'the clear button is a full touch target');
  assert.deepEqual(shape(sheet), shape(band));
  assert.deepEqual(shape(plain), shape(band));
});

test('the clear button is there only while there is something to clear', () => {
  const h = box({ palette: BandPalettes.light.spending });
  assert.equal(h.draw().clear, undefined);
  h.draw().input.props.onChangeText('cafe');
  const { clear, input } = h.draw();
  assert.equal(input.props.value, 'cafe');
  assert.equal(clear.props.accessibilityRole, 'button');
  assert.equal(clear.props.accessibilityLabel, h.deps['@/lib/i18n'].t('clearSearch'));
  clear.props.onPress();
  assert.equal(h.value(), '');
  assert.equal(h.draw().clear, undefined);
});

for (const theme of ['light', 'dark']) test(`${theme}: the edge and the placeholder can be seen on every band and on the sheet under it`, () => {
  const h = box({ theme });
  for (const id of BAND_IDS) for (const onBand of [true, false]) {
    const palette = BandPalettes[theme][id];
    const draw = () => h.draw({ palette, onBand });
    const ground = onBand ? palette.band : palette.sheet;
    const idle = draw();
    const where = `${theme} ${id} ${onBand ? 'band' : 'sheet'}`;
    assert.ok(contrast(idle.frame.borderColor, ground) >= 3, `${where}: edge ${contrast(idle.frame.borderColor, ground).toFixed(2)}`);
    assert.ok(contrast(idle.input.props.placeholderTextColor, idle.frame.backgroundColor) >= 4.5, `${where}: placeholder`);
    // Being typed in: the edge takes the screen's own accent and stands out more, not less.
    idle.input.props.onFocus({});
    const typing = draw();
    assert.equal(typing.frame.borderColor, onBand ? palette.onBand : palette.tint, where);
    assert.ok(contrast(typing.frame.borderColor, ground) > contrast(idle.frame.borderColor, ground), `${where}: focus`);
    assert.equal(typing.frame.borderWidth, idle.frame.borderWidth, 'nothing moves');
    typing.input.props.onBlur({});
    assert.equal(draw().frame.borderColor, idle.frame.borderColor);
  }
});

test('its name is always spoken in full; at the largest text sizes the placeholder is one short word that fits', () => {
  const { t } = box().deps['@/lib/i18n'];
  const normal = box().draw().input.props;
  assert.equal(normal.placeholder, 'Shop, amount or account');
  assert.equal(normal.accessibilityLabel, 'Search shops');
  const large = box({ largeText: true }).draw().input.props;
  assert.equal(large.placeholder, t('searchLabel'));
  assert.equal(large.accessibilityLabel, 'Search shops');
  // Without words of its own the box shows its name.
  assert.equal(box({ placeholder: undefined }).draw().input.props.placeholder, 'Search shops');
});

test('Arabic is typed from the right in the Arabic face, and the screen still hears focus and blur', () => {
  const heard = [];
  const h = box({ language: 'ar', onFocus: () => heard.push('focus'), onBlur: () => heard.push('blur') });
  const { input } = h.draw();
  assert.equal(flat(input.props.style).textAlign, 'right');
  assert.equal(flat(input.props.style).fontFamily, h.deps['@/constants/theme'].Fonts.arabic);
  input.props.onFocus({}); input.props.onBlur({});
  assert.deepEqual(heard, ['focus', 'blur']);
});

for (const reducedMotion of [false, true]) test(`the glass stays still while someone types; results that take long get a spinner${reducedMotion ? ', with Reduce Motion too' : ''}`, () => {
  const h = box({ reducedMotion });
  // Results are pending after every letter, and there again a moment later.
  for (const typed of ['c', 'ca', 'caf', 'cafe']) {
    h.draw().input.props.onChangeText(typed);
    for (const busy of [true, true, true, false]) {
      assert.ok(h.draw({ busy }).glass);
      assert.equal(h.spins(), false, `${typed}: the glass and a spinner took turns at every letter`);
      h.wait(150);
      assert.equal(h.spins(), false, typed);
    }
  }
  // Someone who types on before the results are there: each letter starts the wait again.
  for (const typed of ['cafe ', 'cafe n', 'cafe ne', 'cafe ner', 'cafe nero']) {
    h.draw({ busy: true }).input.props.onChangeText(typed);
    h.draw({ busy: true });
    h.wait(300);
    assert.equal(h.spins(), false, typed);
  }
  const { input, frame } = h.draw({ busy: true });
  // React shows nothing else until the results are drawn, so the spinner cannot wait for another render.
  h.wait(600);
  assert.equal(h.spins(), true, 'a long search says it is working');
  assert.ok(walk(h.spinner()).some((node) => node.type === 'ActivityIndicator'));
  assert.equal(flat(h.spinner().props.style).backgroundColor, frame.backgroundColor, 'the glass does not show through it');
  assert.notEqual(input.props.editable, false, 'and the field stays usable');
  assert.ok(h.draw({ busy: false }).glass);
  assert.equal(h.spinner(), null, 'the glass is back with the results');
  h.draw({ busy: true });
  assert.equal(h.spins(), false, 'the next search starts with the glass again');
});
