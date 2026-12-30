'use strict';
// One switch: the same drawing, in the colour of the screen's own controls,
// wherever something is turned on or off. It was green in Settings and black in
// Customize Home, where an empty one could hardly be seen.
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
const { BandPalettes } = load(path.join(src, 'constants/theme.ts'), {
  '@/global.css': {}, 'react-native': { Platform: { select: (values) => values.android } },
});
const luminance = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
  .map((part) => part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)
  .reduce((sum, part, index) => sum + part * [0.2126, 0.7152, 0.0722][index], 0);
const contrast = (a, b) => { const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y); return (high + 0.05) / (low + 0.05); };

test('no page draws a switch of its own', () => {
  const own = files(src).filter((file) => /accessibilityRole="switch"|<Switch\b/.test(fs.readFileSync(file, 'utf8')))
    .map((file) => path.relative(src, file)).sort();
  // Onboarding's one switch stands on the colour band itself: cream on ink.
  assert.deepEqual(own, ['components/onboarding/e-reminders.tsx', 'components/ui/controls.tsx']);
});

/** The switch of a real settings row. */
function draw({ theme = 'light', language = 'en', band = 'settings', ...props } = {}) {
  const h = createHarness({ theme, language });
  h.local('@/components/ui/band/e-button');
  h.local('@/components/ui/controls');
  const { SettingsSwitchRow } = load(path.join(src, 'components/settings-rows.tsx'), h.deps);
  const palette = BandPalettes[theme][band];
  const row = SettingsSwitchRow({ title: 'App lock', value: true, onChange() {}, palette, ...props });
  const node = walk(row).find((item) => item.props?.accessibilityRole === 'switch');
  return { node, palette, track: flat(node.props.style), knob: flat([node.props.children].flat()[0].props.style) };
}

for (const theme of ['light', 'dark']) test(`${theme}: on is the screen's own control colour, and on and off are easy to tell apart`, () => {
  for (const band of ['settings', 'home', 'flow']) {
    const on = draw({ theme, band });
    assert.deepEqual([on.track.backgroundColor, on.track.borderColor, on.knob.backgroundColor],
      [on.palette.fill, on.palette.fill, on.palette.onFill], band);
    const off = draw({ theme, band, value: false });
    assert.ok(contrast(on.track.backgroundColor, off.track.backgroundColor) >= 3, `${band}: on against off`);
    assert.ok(contrast(on.knob.backgroundColor, on.track.backgroundColor) >= 3, `${band}: the knob when on`);
    assert.ok(contrast(off.track.borderColor, off.palette.sheet) >= 3, `${band}: the edge of an empty switch`);
  }
});

test('the knob ends where reading ends, and the switch is easy to hit', () => {
  const moved = (options) => draw(options).knob.transform[0].translateX;
  assert.deepEqual([moved({}), moved({ value: false }), moved({ language: 'ar' })], [18, 0, -18]);
  const { node, track } = draw();
  assert.ok(track.height + 2 * node.props.hitSlop >= 48 && track.width + 2 * node.props.hitSlop >= 48);
});

test('it says its name and state, and turns the other way when pressed', () => {
  const changes = [];
  const on = draw({ onChange: (next) => changes.push(next) }).node;
  assert.equal(on.props.accessibilityLabel, 'App lock');
  assert.deepEqual([on.props.accessibilityState.checked, on.props['aria-checked']], [true, true]);
  on.props.onPress();
  const off = draw({ value: false, onChange: (next) => changes.push(next) }).node;
  assert.equal(off.props.accessibilityState.checked, false);
  off.props.onPress();
  assert.deepEqual(changes, [false, true]);
  const held = draw({ disabled: true }).node;
  assert.deepEqual([held.props.disabled, held.props.accessibilityState.disabled], [true, true]);
});
