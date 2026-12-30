'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { withPlugins } = require('@expo/config-plugins');

const root = path.resolve(__dirname, '../../..');
const scene = './modules/wafra-ios-scene/plugin';
const template = execFileSync('tar', ['-xOzf', path.join(root, 'node_modules/expo/template.tgz'),
  'package/ios/HelloWorld/AppDelegate.swift'], { encoding: 'utf8' });

function runMod(name, modResults) {
  const config = withPlugins({ name: 'Wafra', slug: 'wafra', _internal: { projectRoot: root } }, [scene]);
  return config.mods.ios[name]({ ...config, modResults,
    modRequest: { projectRoot: root, platformProjectRoot: path.join(root, 'ios'), platform: 'ios',
      modName: name, introspect: true } }).then(result => result.modResults);
}
const patch = async (contents, language = 'swift') => (await runMod('appDelegate', { contents, language })).contents;

test('scene and Podfile plugins are registered once before final metadata cleanup', () => {
  const configure = require(path.join(root, 'app.config.js'));
  const twice = configure({ config: configure({ config: { ios: { buildNumber: '200' } } }) });
  for (const name of [scene, './modules/wafra-ios-pods/plugin']) {
    assert.equal(twice.plugins.filter(p => p === name).length, 1);
  }
  assert.equal(twice.plugins.at(-1), './modules/wafra-release-metadata/plugin');
});

test('single application scene resolves to the actual delegate and retains the launch screen', async () => {
  const plist = await runMod('infoPlist', { UILaunchStoryboardName: 'SplashScreen', UIBackgroundModes: ['remote-notification'] });
  assert.equal(plist.UILaunchStoryboardName, 'SplashScreen');
  assert.deepEqual(plist.UIBackgroundModes, ['remote-notification']);
  const manifest = plist.UIApplicationSceneManifest;
  assert.equal(manifest.UIApplicationSupportsMultipleScenes, false);
  const configs = manifest.UISceneConfigurations.UIWindowSceneSessionRoleApplication;
  assert.equal(configs.length, 1);
  assert.equal(configs[0].UISceneDelegateClassName, 'WafraSceneDelegate');
  assert.deepEqual(await runMod('infoPlist', structuredClone(plist)), plist);
  await assert.rejects(runMod('infoPlist', { UIApplicationSceneManifest: { UIApplicationSupportsMultipleScenes: true } }), /scene/i);
});

test('SDK 55 template keeps headless launch, links, splash and a single scene-bound React root', async () => {
  const output = await patch(template);
  assert.equal(await patch(output), output);
  assert.match(output, /@objc\(WafraSceneDelegate\)/);
  assert.match(output, /class WafraSceneDelegate: UIResponder, UIWindowSceneDelegate/);
  assert.doesNotMatch(output, /UIWindow\(frame:|UIScreen\.main/);
  assert.equal(output.match(/startReactNative\(/g).length, 1);
  assert.equal(output.match(/super\.application\(application, didFinishLaunchingWithOptions: launchOptions\)/g).length, 1);
  assert.ok(output.includes(template.slice(template.indexOf('  // Linking API'), template.indexOf('class ReactNativeDelegate:'))));
  assert.ok(output.includes(template.slice(template.indexOf('class ReactNativeDelegate:')).trim()));
  const startup = output.indexOf('factory.startReactNative(');
  for (const text of ['UIWindow(windowScene: windowScene)', 'appDelegate.window =', 'connectionOptions.urlContexts',
    'connectionOptions.userActivities', 'launchOptions[.url]', 'launchOptions[.userActivityDictionary]']) {
    const pos = output.indexOf(text);
    assert.ok(pos > 0 && pos < startup, text);
  }
  assert.match(output, /openURLContexts/);
  assert.match(output, /continue userActivity: NSUserActivity/);
  assert.match(output, /windowScene = windowScene/);
  assert.match(output, /sceneDidDisconnect/);
  assert.match(output, /sceneWillResignActive/);
  assert.match(output, /sceneDidBecomeActive/);
});

test('unknown templates, duplicate bootstraps and other scene owners fail closed', async () => {
  await assert.rejects(patch(template, 'objc'), /Swift/);
  await assert.rejects(patch(template.replace('withModuleName: "main"', 'withModuleName: "custom"')), /template/i);
  await assert.rejects(patch(template + '\nclass OtherSceneDelegate: UIResponder, UIWindowSceneDelegate {}'), /scene/i);
  await assert.rejects(patch(template + '\nfactory.startReactNative('), /template/i);
});
