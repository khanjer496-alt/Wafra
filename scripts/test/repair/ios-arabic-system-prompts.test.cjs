'use strict';
// iOS draws the Face ID permission prompt from Info.plist, which the Expo
// plugins fill in English only. An Arabic user therefore read an English
// system prompt inside an Arabic app. Expo's `locales` config writes
// `<lang>.lproj/InfoPlist.strings` at prebuild; this checks what it will write.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { getResolvedLocalesAsync } = require('@expo/config-plugins/build/utils/locales');

const root = path.resolve(__dirname, '../../..');
const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo;
const pluginOptions = (name) => app.plugins.find((plugin) => Array.isArray(plugin) && plugin[0] === name)?.[1] ?? {};

test('the Arabic Face ID prompt is registered where Expo reads it', () => {
  assert.deepEqual(app.locales, { ar: './locales/ar.json' });
  assert.equal(app.ios.infoPlist.CFBundleAllowMixedLocalizations, true,
    'Expo documents this as required for localised Info.plist strings');
  assert.ok(pluginOptions('expo-localization').supportedLocales.ios.includes('ar'), 'the app is declared as localised for Arabic');
});

test('prebuild will write the Arabic prompt for iPhone and nothing for Android', async () => {
  const ios = await getResolvedLocalesAsync(root, app.locales, 'ios');
  assert.deepEqual(Object.keys(ios.localesMap), ['ar']);
  assert.deepEqual(Object.keys(ios.localesMap.ar), ['NSFaceIDUsageDescription']);
  assert.deepEqual(ios.localizableStringsIOS, {});
  const android = await getResolvedLocalesAsync(root, app.locales, 'android');
  assert.deepEqual(android.localesMap, { ar: {} }, 'an empty <resources/> file, which changes nothing on Android');
});

test('the Arabic prompt says what the English one says, in a form the strings file can hold', async () => {
  const { localesMap } = await getResolvedLocalesAsync(root, app.locales, 'ios');
  const arabic = localesMap.ar.NSFaceIDUsageDescription;
  const english = pluginOptions('expo-local-authentication').faceIDPermission;
  assert.equal(english, 'Allow Wafra to use Face ID to unlock your private ledger.');
  assert.equal(pluginOptions('expo-secure-store').faceIDPermission, english, 'both plugins set the same English prompt');
  assert.match(arabic, /[؀-ۿ]/);
  assert.ok(arabic.includes('Face ID'), 'the feature keeps the name the app uses for it in Arabic');
  assert.ok(arabic.includes('وفرة'), 'it names the app');
  // Expo writes `KEY = "value";` without escaping, so a quote or a line break would break the file.
  assert.doesNotMatch(arabic, /["\\\n\r]/);
  assert.ok(arabic.length <= 120, 'short enough for a system prompt');
});

test('every localised strings file is part of the native fingerprint and of the iOS check', async () => {
  // Expo hashes app.json, not the files `locales` points to: without an entry
  // of its own, a changed prompt would not ask for a new native build.
  const { extraSources } = require(path.join(root, 'fingerprint.config.js'));
  const files = Object.values(app.locales).map((file) => path.normalize(file));
  assert.deepEqual(files, ['locales/ar.json']);
  for (const file of files) {
    assert.ok(extraSources.some((source) => source.type === 'file' && source.filePath === file), file);
  }
  const { createFingerprintAsync } = require('@expo/fingerprint');
  const fingerprint = await createFingerprintAsync(root, { platforms: ['ios'], silent: true });
  for (const file of files) {
    const source = fingerprint.sources.find((item) => item.type === 'file' && item.filePath === file);
    assert.ok(source?.hash, `${file} is hashed into the runtime version`);
  }
  // The native iOS job prebuilds the project, which is where a broken strings file would show.
  const ci = fs.readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8');
  const iosFilter = ci.slice(ci.indexOf('            ios:\n'), ci.indexOf('\n  check:\n'));
  assert.ok(iosFilter.startsWith('            ios:\n'), 'the iOS path filter was found');
  assert.match(iosFilter, /^\s+- 'locales\/\*\*'$/m);
});
