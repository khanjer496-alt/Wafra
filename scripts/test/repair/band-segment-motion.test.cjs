'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness, walk } = require('./reference-harness.cjs');

const flat = style => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
const tabs = tree => walk(tree).filter(n => n.props?.accessibilityRole === 'tab');
const rims = tree => walk(tree).filter(n => n.type === 'AnimatedRim');

function setup({ bills = false, platform } = {}) {
  const h = createHarness({ language: bills ? 'ar' : 'en', largeText: bills, platform });
  const motion = { ready: true, reducedMotion: false };
  const palette = h.deps['@/constants/theme'].BandPalettes[bills ? 'dark' : 'light'][bills ? 'bills' : 'spending'];
  const events = [];
  const timings = [];
  // Preserve the control's refs across renders and interrupt each timing partway through.
  let previous, pulse;
  h.deps.react.useRef = current => previous ??= { current };
  h.deps.react.useEffect = effect => effect();
  h.deps['@/hooks/use-reduced-motion'].useMotionPreference = () => motion;
  h.deps['@/lib/haptics'].tapped = () => events.push('tap');
  h.deps['react-native-reanimated'] = {
    ...h.deps['react-native-reanimated'], default: { View: 'AnimatedRim' },
    useSharedValue: value => pulse ??= { value },
    withTiming(end, config) {
      timings.push([pulse.value, end, config.duration]);
      return 0.5;
    },
  };
  const { BandSegmented } = h.local('@/components/ui/band/band-segmented');
  const labels = bills ? ['الثلاثون يوماً القادمة', 'الكل'] : ['Categories', 'Compare', 'Calendar'];
  const render = i => BandSegmented({ label: bills ? 'الفواتير' : 'Spending', palette, value: labels[i],
    segments: labels.map(label => ({ label, value: label })), onChange: value => events.push(value) });
  return { render, labels, events, timings, motion, palette };
}

test('switches immediately and settles only the latest selection without moving its text', () => {
  const { render, labels, events, timings, palette } = setup();
  let tree = render(0);
  assert.deepEqual(timings, [], 'no entrance animation');
  tabs(tree)[0].props.onPress();
  assert.deepEqual(events, [labels[0]], 'reselecting still invokes the action without a second haptic');
  for (const i of [1, 2, 0]) {
    tabs(tree)[i].props.onPress();
    assert.deepEqual(events.slice(-2), ['tap', labels[i]]);
    tree = render(i);
    const selected = tabs(tree).filter(n => n.props.accessibilityState.selected);
    assert.deepEqual(selected.map(n => n.props.accessibilityLabel), [labels[i]]);
    const active = selected[0];
    assert.equal(flat(active.props.children.props.style).backgroundColor, palette.selected);
    // Android would leave out a pill without a fill and later draw it again with square corners.
    assert.deepEqual(tabs(tree).map(tab => tab.props.children.props.collapsable), [false, false, false]);
    const label = flat(walk(active).find(n => n.type === 'Text').props.style);
    assert.equal(label.color, palette.onSelected);
    assert.equal(label.transform, undefined);
    assert.equal(rims(tree).length, 1);
    const [rim] = rims(active);
    assert.equal(rim.props.pointerEvents, 'none');
    assert.equal(flat(rim.props.style).opacity, 0.5);
    assert.ok(flat(rim.props.style).transform[0].scaleX > 1);
  }
  render(0);
  assert.deepEqual(timings, [[1, 0, 150], [1, 0, 150], [1, 0, 150]], 'unrelated renders do not restart a transition');
});

test('side by side, a long word gives way a little instead of breaking inside itself', () => {
  const words = tree => tabs(tree).map(tab => walk(tab).find(n => n.type === 'Text').props);
  for (const platform of ['android', 'ios']) {
    for (const word of words(setup({ platform }).render(0))) {
      assert.equal(word.numberOfLines, 1);
      assert.equal(word.adjustsFontSizeToFit, true);
      assert.ok(word.minimumFontScale >= 0.75, 'and stays readable');
    }
  }
  // A browser cannot shrink text to fit, so there one line would cut the word; stacked, each has the whole width.
  for (const word of [...words(setup({ platform: 'web' }).render(0)), ...words(setup({ bills: true }).render(0))]) {
    assert.equal(word.numberOfLines, undefined);
  }
});

test('stacked Arabic Bills tabs keep full targets and press feedback with motion disabled', () => {
  const { render, labels, motion, timings, events } = setup({ bills: true });
  motion.ready = false;
  assert.equal(rims(render(0)).length, 0);
  motion.ready = true;
  const tree = render(1);
  assert.equal(flat(tree.props.style).flexDirection, 'column');
  assert.equal(rims(tree).length, 1);
  motion.reducedMotion = true;
  assert.equal(rims(render(1)).length, 0, 'motion preference can change during a transition');
  const [first] = tabs(render(0));
  assert.equal(first.props['aria-selected'], true);
  assert.ok(flat(first.props.style).minHeight >= 44);
  assert.equal(first.props.scaleTo, 1);
  assert.ok(first.props.opacityTo < 1);
  first.props.onPress();
  assert.deepEqual(events, [labels[0]]);
  assert.equal(timings.length, 1);
});
