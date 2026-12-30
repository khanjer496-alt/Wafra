'use strict';

// Keep the shipping gesture callbacks intact. Only the native recognizer,
// scheduling across runtimes and animation clock are replaced here.
module.exports = function installTabGestures(deps) {
  deps['react-native-gesture-handler'] = {
    ...deps['react-native-gesture-handler'],
    GestureHandlerRootView: 'GestureRoot',
    GestureDetector: 'GestureDetector',
    Gesture: { Pan: () => ({
      minDistance(value) { this.threshold = value; return this; },
      maxPointers(value) { this.limit = value; return this; },
      // Spending's monthly bars slide too; their own test drives them.
      activeOffsetX() { return this; }, failOffsetY() { return this; },
      shouldCancelWhenOutside(value) { this.cancelOutside = value; return this; },
      onStart(fn) { this.start = fn; return this; },
      onUpdate(fn) { this.move = fn; return this; },
      onFinalize(fn) { this.finish = fn; return this; },
    }) },
  };
  Object.assign(deps['react-native-reanimated'], {
    runOnJS: fn => fn, withTiming: target => target,
    interpolateColor: (value, _stops, colors) => colors[Math.round(value)],
  });
};
