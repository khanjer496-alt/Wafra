'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const load = require('./load-typescript.cjs');

// Exercise the actual press handlers, keeping only the native animation
// driver and platform haptics outside the test.
function control(os, options = {}, motion = { ready: true, reducedMotion: false }) {
  const events = [];
  const jsx = (type, props) => typeof type === 'function' ? type(props) : props;
  const { SpringPressable } = load(path.join(__dirname, '../../../src/components/ui/spring-pressable.tsx'), {
    react: { useCallback: fn => fn, useEffect: fn => fn() },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': {
      Platform: { OS: os }, Pressable: 'Pressable',
      StyleSheet: { flatten: style => Object.assign({}, ...[style].flat(Infinity).filter(Boolean)) },
    },
    'react-native-reanimated': {
      __esModule: true, default: { createAnimatedComponent: () => 'AnimatedPressable' },
      useSharedValue: value => ({ value }), useAnimatedStyle: fn => fn,
      ReduceMotion: { System: 'system' }, interpolate: (v, _, [from, to]) => v ? to : from,
      withSpring: (value, config) => {
        assert.equal(config.overshootClamping, true);
        events.push(value ? 'down' : 'up');
        return value;
      },
    },
    '@/hooks/use-reduced-motion': { useMotionPreference: () => motion },
    '@/lib/haptics': { tapped: () => events.push('tick') },
  });
  const button = SpringPressable({
    animatedFeedback: true, tapHaptic: true, accessibilityLabel: 'Story', testID: 'story',
    onPress: event => events.push(event.id), ...options,
  });
  return { button, events, style: () => button.style.at(-1)() };
}

for (const os of ['android', 'ios']) {
  test(os + ' gives press feedback without firing on a drag or delaying the action', () => {
    const { button, events, style } = control(os);
    assert.equal(button.accessibilityLabel, 'Story');
    assert.equal(button.testID, 'story');
    button.onPressIn({});
    assert.ok(style().transform[0].scale < 1 && style().opacity < 1);
    button.onPressOut({});
    assert.deepEqual(events, ['down', 'up']);
    assert.equal(style().transform[0].scale, 1);
    button.onPressIn({});
    button.onPress({ id: 'open' });
    assert.deepEqual(events.slice(-2), ['tick', 'open']);
    button.onPressOut({});
    assert.equal(style().opacity, 1);
  });
  test(os + ' keeps disabled styling and ignores disabled taps', () => {
    const { button, events, style } = control(os, { disabled: true, style: [{ opacity: 0.45 }] });
    button.onPressIn({});
    button.onPress?.({ id: 'disabled' });
    assert.equal(style().opacity, 0.45);
    assert.deepEqual(events, []);
  });
  test(os + ' uses only a static dim when reduced or waiting for accessibility settings', () => {
    for (const ready of [false, true]) {
      const { button, events, style } = control(os, { tapHaptic: false }, { ready, reducedMotion: ready });
      button.onPressIn({});
      assert.equal(style().transform[0].scale, 1);
      assert.ok(style().opacity < 1);
      button.onPressOut({});
      button.onPress({ id: 'own haptic' });
      assert.equal(style().opacity, 1);
      assert.deepEqual(events, ['own haptic']);
    }
  });
}
