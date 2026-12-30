const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');
const { withAppDelegate, withInfoPlist } = require('@expo/config-plugins');

// Match SDK 55's actual bootstrap and keep Expo's delegate, factory,
// dependency provider, subscriber registration and link handlers intact.
const classic = `#if os(iOS) || os(tvOS)
    window = UIWindow(frame: UIScreen.main.bounds)
    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: launchOptions)
#endif`;
const sceneStartup = '    wafraLaunchOptions = launchOptions';
const windowProperty = '  var window: UIWindow?';
const retainedOptions = '  fileprivate var wafraLaunchOptions: [UIApplication.LaunchOptionsKey: Any]?';
const sceneSource = fs.readFileSync(path.join(__dirname, 'SceneDelegate.swift'), 'utf8').trimEnd();
const manifest = {
  UIApplicationSupportsMultipleScenes: false,
  UISceneConfigurations: {
    UIWindowSceneSessionRoleApplication: [{
      UISceneConfigurationName: 'Wafra',
      UISceneDelegateClassName: 'WafraSceneDelegate',
    }],
  },
};

function patch(source) {
  const text = source.replace(/\r\n/g, '\n');
  if (text.endsWith('\n' + sceneSource + '\n') && text.includes(sceneStartup) && text.includes(retainedOptions)) return text;
  if (/UIWindowSceneDelegate|wafraLaunchOptions|WafraSceneDelegate/.test(text)) {
    throw new Error('Wafra cannot safely replace an existing scene delegate');
  }
  for (const anchor of [
    'class AppDelegate: ExpoAppDelegate {', windowProperty, 'reactNativeFactory = factory',
    classic, 'factory.startReactNative(', 'return super.application(application, didFinishLaunchingWithOptions: launchOptions)',
    'RCTLinkingManager.application(app, open: url, options: options)',
    'RCTLinkingManager.application(application, continue: userActivity, restorationHandler: restorationHandler)',
  ]) {
    if (text.split(anchor).length !== 2) throw new Error('Wafra scene integration requires the Expo SDK 55 Swift AppDelegate template');
  }
  return text.replace(windowProperty, windowProperty + '\n' + retainedOptions)
    .replace(classic, sceneStartup).trimEnd() + '\n\n' + sceneSource + '\n';
}

module.exports = function withWafraScene(config) {
  config = withInfoPlist(config, mod => {
    const current = mod.modResults.UIApplicationSceneManifest;
    if (current !== undefined && !isDeepStrictEqual(current, manifest)) {
      throw new Error('Wafra cannot safely override another UIApplication scene manifest');
    }
    mod.modResults.UIApplicationSceneManifest = structuredClone(manifest);
    return mod;
  });
  return withAppDelegate(config, mod => {
    if (mod.modResults.language !== 'swift') throw new Error('Wafra scenes require a Swift app delegate');
    mod.modResults.contents = patch(mod.modResults.contents);
    return mod;
  });
};
