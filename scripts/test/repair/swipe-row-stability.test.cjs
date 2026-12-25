'use strict';
// Transactions mounts ~100 rows. A swipe gesture per row was over half of the work of
// scrolling them, so one gesture on the list (SwipeArea) serves every row, and a row
// draws its buttons and an animated style only once a swipe has begun on it. The
// components run for real in React; the gesture, the animation and the touch are driven
// by hand, in the order a phone sends them.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const React = require('react');
const TestRenderer = require('react-test-renderer');
const load = require('./load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function setup(t, { rtl = false, names = ['category', 'transfer', 'delete'], rows = 5 } = {}) {
  const log = { gestures: 0, ticks: 0, pressed: [], rowRenders: 0, springs: [] };
  const gesture = {};
  const pan = new Proxy({}, { get: (_, key) => (arg) => { gesture[key] = arg; return pan; } });
  const { SwipeArea, SwipeRow } = load(path.join(root, 'src/components/swipe-row.tsx'), {
    react: React, 'react/jsx-runtime': require('react/jsx-runtime'),
    'react-native': { Platform: { OS: 'ios' }, View: 'View',
      StyleSheet: { create: (value) => value, absoluteFill: { fill: true }, absoluteFillObject: { fill: true } } },
    'react-native-gesture-handler': { Gesture: { Pan: () => { log.gestures += 1; return pan; } }, GestureDetector: ({ children }) => children },
    'react-native-reanimated': { __esModule: true, default: { View: 'Animated.View' },
      ReduceMotion: { Always: 'always', System: 'system' }, runOnJS: (fn) => fn,
      useSharedValue: (initial) => React.useState(() => ({ value: initial }))[0],
      useAnimatedStyle: (read) => React.useState(() => ({ get x() { return read().transform[0].translateX; } }))[0],
      cancelAnimation() {},
      // The spring rests at once unless the test holds it.
      withSpring: (to, config, done) => { log.springs.push({ to, config, done }); if (!log.hold) done(true); return to; } },
    '@/components/themed-text': { ThemedText: 'ThemedText' }, '@/components/ui/icon': { Icon: 'Icon' },
    '@/components/ui/pressable': { Pressable: 'Pressable' },
    '@/constants/theme': { MotionSpring: { stiffness: 260 }, BandPalettes: { light: {
      home: { danger: '#b33', onDanger: '#fff' }, bills: { band: '#ca3', onBand: '#000' }, accounts: { band: '#789', onBand: '#fff' } } } },
    '@/hooks/use-band': { useBandScheme: () => 'light' },
    '@/hooks/use-reduced-motion': { useMotionPreference: () => ({ reducedMotion: log.still === true }) },
    '@/hooks/use-theme': { useTheme: () => ({ text: '#111', backgroundElement: '#eee' }) },
    '@/lib/haptics': { tapped: () => { log.ticks += 1; } }, '@/lib/i18n': { isRTL: () => rtl },
  });
  const tone = { category: { band: 'bills' }, transfer: { band: 'accounts' }, delete: { destructive: true } };
  const actions = names.map((name) => ({ name, label: name, icon: 'x', ...tone[name], onPress: () => log.pressed.push(name) }));
  const Content = ({ id }) => { log.rowRenders += 1; return React.createElement('Row', { id }); };
  const content = Array.from({ length: rows }, (_, id) => React.createElement(Content, { id }));
  const tree = (shown, given = actions) => React.createElement(SwipeArea, null, shown.map((id) =>
    React.createElement(SwipeRow, { key: id, testID: `row-${id}`, actions: given }, content[id])));
  const all = Array.from({ length: rows }, (_, id) => id);
  let view;
  React.act(() => { view = TestRenderer.create(tree(all)); });
  t.after(() => React.act(() => view.unmount()));
  const row = (id) => view.root.findAll((n) => n.type === 'View' && n.props.testID === `row-${id}`)[0];
  const mover = (id) => row(id).findByType('Animated.View');
  const event = (pageX, touches = 1) => ({ nativeEvent: { pageX, touches: Array(touches).fill({}) } });
  const area = () => view.root.findAll((n) => n.type === 'View' && n.props.collapsable === false)[0];
  const down = (id, x = 300) => { gesture.onBegin(); if (id !== null) row(id).props.onTouchStart(event(x)); area().props.onTouchStart(event(x)); };
  const drag = (dx) => { gesture.onStart(); gesture.onUpdate({ translationX: dx }); };
  const up = (dx, velocityX = 0) => { gesture.onEnd({ translationX: dx, velocityX }); gesture.onFinalize(); };
  const act = (work) => React.act(work);
  return { log, gesture, view, row, mover, event, act, down, drag, up,
    swipe: (id, dx = -240, v = 0) => act(() => { down(id); drag(dx); up(dx, v); }),
    buttons: (id) => row(id).findAll((n) => n.type === 'Pressable' && /^swipe-action-/.test(n.props.testID)).map((n) => n.props.testID.slice(13)),
    isOpen: (id) => row(id).findAll((n) => n.props.testID === 'swipe-close').length === 1,
    show: (ids, given) => act(() => view.update(tree(ids, given))) };
}

test('at rest a row draws no buttons and carries no animated style', (t) => {
  const h = setup(t);
  for (let id = 0; id < 5; id++) {
    assert.deepEqual(h.buttons(id), []);
    assert.equal(h.mover(id).props.style, undefined);
  }
  h.show([0, 1, 2, 3, 4]);
  assert.equal(h.log.rowRenders, 5, 'a list pass with equal rows renders none of them again');
  assert.equal(h.log.gestures, 1, 'nor makes the gesture again');
});

test('a swipe opens its own row only, with the same buttons, one tick and no second render of the row', (t) => {
  const h = setup(t);
  h.swipe(1);
  assert.deepEqual(h.buttons(1), ['category', 'transfer', 'delete']);
  assert.equal(h.mover(1).props.style.x, -228, 'three buttons of 76');
  assert.equal(h.isOpen(1), true);
  assert.equal(h.log.ticks, 1);
  assert.equal(h.log.rowRenders, 5);
  for (const id of [0, 2, 3, 4]) assert.deepEqual(h.buttons(id), []);
});

test('a short drag springs back; a short fast throw opens', (t) => {
  const h = setup(t);
  h.swipe(1, -60);
  assert.equal(h.isOpen(1), false);
  assert.deepEqual(h.buttons(1), [], 'buttons are put away again');
  assert.equal(h.log.ticks, 0);
  h.swipe(1, -60, -1000);
  assert.equal(h.isOpen(1), true);
});

test('dragging the other way does nothing, and closes an open row', (t) => {
  const h = setup(t);
  h.swipe(2, 200);
  assert.equal(h.isOpen(2), false);
  h.swipe(2);
  h.swipe(2, 200);
  assert.equal(h.isOpen(2), false);
  assert.deepEqual(h.buttons(2), [], 'its buttons are put away, though the spring had nowhere to go');
  assert.equal(h.log.ticks, 1, 'closing does not tick');
});

test('a flick that reaches the gesture before JS names the row still opens that row', (t) => {
  const h = setup(t);
  // Native order: begin, start, update, end are all queued before the touch is heard.
  h.act(() => {
    h.gesture.onBegin(); h.gesture.onStart(); h.gesture.onUpdate({ translationX: -120 });
    h.row(3).props.onTouchStart(h.event(300));
    h.gesture.onEnd({ translationX: -240, velocityX: -900 }); h.gesture.onFinalize();
  });
  assert.equal(h.isOpen(3), true);
  assert.equal(h.mover(3).props.style.x, -228);
});

test('a swipe that begins off any row moves nothing, even right after another swipe', (t) => {
  const h = setup(t);
  h.swipe(1);
  h.act(() => { h.down(null); h.drag(-200); h.up(-200, -500); });
  assert.equal(h.isOpen(1), false, 'touching elsewhere closed it');
  for (let id = 0; id < 5; id++) assert.deepEqual(h.buttons(id), []);
});

test('the next swipe opens its row while the last one is still closing', (t) => {
  const h = setup(t);
  h.swipe(0);
  h.log.hold = true;
  h.swipe(1);
  assert.equal(h.isOpen(0), false);
  assert.equal(h.isOpen(1), true);
  assert.notEqual(h.mover(0).props.style, h.mover(1).props.style, 'each moves in its own lane');
  assert.equal(h.mover(1).props.style.x, -228);
  const closing = h.log.springs.find((s) => s.to === 0);
  h.act(() => closing.done(true));
  assert.deepEqual(h.buttons(0), []);
  assert.equal(h.isOpen(1), true, 'the finished close belongs to the first row');
});

test('more swipes than lanes: the row that loses its lane starts afresh, closed', (t) => {
  const h = setup(t);
  h.log.hold = true;
  for (const id of [0, 1, 2, 3]) h.swipe(id);
  assert.equal(h.isOpen(3), true);
  assert.equal(h.mover(0).props.style, undefined);
  assert.deepEqual(h.buttons(0), []);
});

test('an open row shows and runs the actions it is given now', (t) => {
  const h = setup(t);
  h.swipe(1);
  let ran = 0;
  h.show([0, 1, 2, 3, 4], [{ name: 'restore', label: 'restore', icon: 'x', onPress: () => { ran += 1; } }]);
  assert.deepEqual(h.buttons(1), ['restore']);
  h.act(() => h.row(1).findAll((n) => n.type === 'Pressable' && n.props.testID === 'swipe-action-restore')[0].props.onPress());
  assert.equal(ran, 1);
});

test('a tap on an open row only closes it; a button ticks, closes and runs', (t) => {
  const h = setup(t);
  h.swipe(1);
  h.act(() => h.row(1).findAll((n) => n.props.testID === 'swipe-close')[0].props.onPress());
  assert.equal(h.isOpen(1), false);
  assert.deepEqual(h.log.pressed, []);
  h.swipe(1);
  const button = h.row(1).findAll((n) => n.type === 'Pressable' && n.props.testID === 'swipe-action-delete')[0];
  const [, look] = button.props.style({ pressed: true });
  assert.equal(look.backgroundColor, '#b33', 'a destructive action is clay');
  assert.equal(look.opacity, 0.7);
  h.act(() => button.props.onPress());
  assert.deepEqual(h.log.pressed, ['delete']);
  assert.equal(h.isOpen(1), false);
  assert.equal(h.log.ticks, 3, 'two openings and one press');
});

test('sideways movement takes the touch from the row, so a short swipe is not a tap', (t) => {
  const h = setup(t);
  h.act(() => h.down(1, 300));
  const takes = h.row(1).props.onMoveShouldSetResponderCapture;
  assert.equal(takes(h.event(306)), false, 'a resting finger may drift');
  assert.equal(takes(h.event(290)), true);
  assert.equal(takes(h.event(310)), true);
});

test('a second finger does not change the row being swiped', (t) => {
  const h = setup(t);
  h.act(() => { h.down(1); h.drag(-100); h.row(3).props.onTouchStart(h.event(100, 2)); h.up(-240); });
  assert.equal(h.isOpen(1), true);
  assert.equal(h.isOpen(3), false);
});

test('a row that leaves the list while open leaves nothing moved behind', (t) => {
  const h = setup(t);
  h.swipe(1);
  const lane = h.mover(1).props.style;
  h.show([0, 2, 3, 4]);
  assert.equal(lane.x, 0);
  h.swipe(2);
  assert.equal(h.isOpen(2), true);
});

test('turning Reduce Motion on keeps an open row open, able to close, and still from then on', (t) => {
  const h = setup(t);
  h.swipe(1);
  h.log.still = true;
  h.show([0, 1, 2, 3, 4]);
  assert.equal(h.mover(1).props.style.x, -228);
  h.act(() => h.row(1).findAll((n) => n.props.testID === 'swipe-close')[0].props.onPress());
  assert.equal(h.isOpen(1), false);
  assert.deepEqual(h.buttons(1), []);
  assert.equal(h.log.springs.at(-1).config.reduceMotion, 'always');
});

test('a tap JS heard late does not offer its row to the next swipe', (t) => {
  const h = setup(t);
  h.swipe(0);
  h.log.hold = true;
  h.act(() => {
    h.gesture.onBegin(); // the tap on row 0
    h.gesture.onBegin(); h.gesture.onStart(); // already the swipe on row 3
    h.row(0).props.onTouchStart(h.event(300));
    h.gesture.onFinalize(); // the tap's end, heard now
    h.gesture.onUpdate({ translationX: -120 });
    h.row(3).props.onTouchStart(h.event(300));
    h.gesture.onUpdate({ translationX: -240 }); h.up(-240);
  });
  assert.equal(h.isOpen(3), true);
});

test('a row removed during its swipe does not tick, and the next swipe works', (t) => {
  const h = setup(t);
  h.act(() => { h.down(1); h.drag(-200); });
  h.show([0, 2, 3, 4]);
  h.act(() => h.up(-240));
  assert.equal(h.log.ticks, 0);
  h.swipe(2);
  assert.equal(h.isOpen(2), true);
  assert.equal(h.log.ticks, 1);
});

test('Arabic mirrors the swipe', (t) => {
  const h = setup(t, { rtl: true });
  h.swipe(1, -240);
  assert.equal(h.isOpen(1), false);
  h.swipe(1, 240);
  assert.equal(h.isOpen(1), true);
  assert.equal(h.mover(1).props.style.x, 228);
});

test('no actions, or no area around it, leaves the plain content', (t) => {
  const h = setup(t, { names: [] });
  assert.equal(h.view.root.findAllByType('Animated.View').length, 0);
  assert.equal(h.view.root.findAllByType('Row').length, 5);
});
