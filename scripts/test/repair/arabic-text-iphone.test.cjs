'use strict';
/**
 * An iPhone draws nothing outside a text's own frame and takes the height an Arabic line lacks off its top, so the first
 * line lost its shadda and tanween ("تعذّرت", "يومياً") up to and including 1.0.8. The frame is now higher by exactly the
 * missing part, and nothing around it moves. Measured in a simulator on 24 December 2026; this test holds the arithmetic.
 */
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-typescript.cjs');
const { createHarness } = require('./reference-harness.cjs');
const root = path.resolve(__dirname, '../../..');

const styleOf = (children, { platform = 'ios', language = 'ar', fontScale = 1, ...props } = {}) => {
  const h = createHarness({ platform, language, render: true });
  const { ThemedText } = load(path.join(root, 'src/components/themed-text.tsx'), { ...h.deps, '@/hooks/use-font-scale': { useFontScale: () => fontScale } });
  return h.deps['react-native'].StyleSheet.flatten([ThemedText({ children, ...props }).props.style]);
};
const heading = { fontSize: 28, lineHeight: 36 };

test('marks above tall letters get their room, and the page does not move', () => {
  for (const words of ['تعذّرت إضافة 6 تلقائياً', 'يومياً', ['8 أيام · ', 'يومياً']]) for (const style of [heading, { fontSize: 15, lineHeight: 22 }]) {
    const got = styleOf(words, { style });
    assert.ok(got.lineHeight - 0.615 * got.fontSize + got.paddingTop >= 1.09 * got.fontSize, `${words}: ${JSON.stringify(got)}`);
    // What is added above is given back below, and the frame moves up by it: first baseline and height stay.
    assert.equal(got.paddingTop + got.marginBottom, 0);
    assert.equal(got.top, -got.paddingTop);
  }
  const hamza = styleOf('أيام', { style: heading }), tanween = styleOf('أياماً', { style: heading });
  assert.ok(hamza.paddingTop > 0 && hamza.paddingTop < tanween.paddingTop);
});

test("the caller's own spacing is kept", () => {
  const got = styleOf('يومياً', { style: [heading, { marginBottom: 8, marginTop: 3 }] });
  assert.equal(got.marginBottom, 8 - got.paddingTop);
  assert.equal(got.marginTop, 3);
  // Enough room of its own, or a place of its own: nothing to do.
  assert.equal(styleOf('يومياً', { style: [heading, { paddingVertical: 12 }] }).top, undefined);
  assert.equal(styleOf('يومياً', { style: [heading, { position: 'absolute', top: 4 }] }).top, 4);
});

test('it grows with the size of text the person chose', () => {
  const once = styleOf('يومياً', { style: heading }).paddingTop, twice = styleOf('يومياً', { style: heading, fontScale: 2 }).paddingTop;
  assert.ok(Math.abs(twice - 2 * once) <= 1, `${once} and ${twice}`);
  assert.equal(styleOf('يومياً', { style: heading, fontScale: 2, allowFontScaling: false }).paddingTop, once);
});

test('a label in a button is lowered to its middle with its marks', () => {
  const plain = styleOf('حفظ', { inControl: true, style: heading }), marked = styleOf('شغّل', { inControl: true, style: heading });
  assert.ok(plain.top > 0);
  assert.equal(marked.top + marked.paddingTop, plain.top);
});

test('letters without marks, Latin text and Android are drawn as before', () => {
  for (const [words, props] of [['الإنفاق', {}], ['Spending', {}], ['Spending', { language: 'en' }], ['تعذّرت', { platform: 'android' }]]) {
    const got = styleOf(words, { style: heading, ...props });
    for (const key of ['paddingTop', 'marginBottom', 'top']) assert.equal(got[key], undefined, `${words} ${JSON.stringify(props)} ${key}`);
  }
});
