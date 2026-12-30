'use strict';
// "Your data" stood on Android 15 and later as "Your": React Native measures a label by the widths of its letters, and the
// system's text view broke the line by their ink, which leans a hair over the width in "Y". The last word went to a second line
// that the one-line box does not show. modules/wafra-text-width switches the text views back to widths, for every label at once.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const plugin = './modules/wafra-text-width/plugin';
const {breakLinesByWidths} = require(path.join(root, plugin));

const app = () => ({resources: {style: [
  {$: {name: 'AppTheme', parent: 'Theme.EdgeToEdge.Light'}, item: [{$: {name: 'colorPrimary'}, _: '@color/colorPrimary'}]},
  {$: {name: 'Theme.App.SplashScreen', parent: 'Theme.SplashScreen'}, item: [{$: {name: 'postSplashScreenTheme'}, _: '@style/AppTheme'}]},
]}});
const styleNamed = (xml, name) => xml.resources.style.filter(style => style.$.name === name);
const items = style => Object.fromEntries((style.item ?? []).map(item => [item.$.name, item._]));

test('the app theme gives every text view a style that breaks lines by widths', () => {
  const xml = breakLinesByWidths(app());
  const [theme] = styleNamed(xml, 'AppTheme');
  assert.equal(items(theme)['android:textViewStyle'], '@style/WafraTextView');
  assert.equal(items(theme).colorPrimary, '@color/colorPrimary', 'what stood in the theme stays');
  assert.equal(theme.$.parent, 'Theme.EdgeToEdge.Light');
  const [textView] = styleNamed(xml, 'WafraTextView');
  assert.equal(textView.$.parent, 'Widget.AppCompat.TextView', 'the style AppCompat itself gives a text view');
  assert.deepEqual(items(textView), {'android:useBoundsForWidth': 'false'});
});

test('a second prebuild adds nothing twice', () => {
  const xml = breakLinesByWidths(breakLinesByWidths(app()));
  assert.equal(styleNamed(xml, 'WafraTextView').length, 1);
  assert.equal(styleNamed(xml, 'WafraTextView')[0].item.length, 1);
  assert.equal(styleNamed(xml, 'AppTheme')[0].item.filter(item => item.$.name === 'android:textViewStyle').length, 1);
  assert.equal(xml.resources.style.length, 3);
});

test('the app is built with it', () => {
  const expo = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo;
  assert.ok(expo.plugins.includes(plugin));
});

test('React Native still measures by widths alone, which is why the text views have to', () => {
  // When this fails, React Native has learned to measure by ink or to switch it off itself: look whether the plugin is still needed.
  const text = path.join(root, 'node_modules/react-native/ReactAndroid/src/main/java/com/facebook/react/views/text');
  for (const name of ['TextLayoutManager.kt', 'ReactTextView.java']) {
    assert.doesNotMatch(fs.readFileSync(path.join(text, name), 'utf8'), /useBoundsForWidth/i, name);
  }
});

test('the heading of a settings group takes the whole row, so no word of it can fall off', () => {
  const rows = fs.readFileSync(path.join(root, 'src/components/settings-rows.tsx'), 'utf8');
  assert.match(rows, /groupTitle: \{[^}]*flexGrow: 1/);
});
