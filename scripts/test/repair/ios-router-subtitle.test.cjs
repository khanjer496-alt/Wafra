'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { patchRouterSubtitle } = require('../../patch-react-native-screens.cjs');

test('iOS 27 compatibility only guards the iOS 16+ UIAction subtitle in Expo Router 55', t => {
  const source = path.resolve(__dirname, '../../../node_modules/expo-router');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-router-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const swift = 'ios/LinkPreview/LinkPreviewNativeActionView.swift';
  const target = path.join(dir, swift);
  const guard = 'if #available(iOS 16.0, *), let subtitle = subtitle {\n      baseUiAction.subtitle';
  const original = 'if let subtitle = subtitle {\n      baseUiAction.subtitle';
  const input = fs.readFileSync(path.join(source, swift), 'utf8').replace(guard, original);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(path.join(source, 'package.json'), path.join(dir, 'package.json'));
  fs.writeFileSync(target, input);
  assert.equal(patchRouterSubtitle(dir), true);
  assert.equal(fs.readFileSync(target, 'utf8'), input.replace(original, guard));
  assert.equal(patchRouterSubtitle(dir), false);
  fs.writeFileSync(target, input + '// unexpected change');
  assert.throws(() => patchRouterSubtitle(dir), /unrecognized/i);
  fs.writeFileSync(target, input);
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'expo-router', version: '56.0.0' }));
  assert.throws(() => patchRouterSubtitle(dir), /version/i);
  assert.equal(fs.readFileSync(target, 'utf8'), input);
});
