/* global __dirname */
const { realpathSync } = require('node:fs');
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// Local checkouts may share dependencies through a symlink. Metro must watch
// its resolved target; normal npm installs retain Expo's default configuration.
const modules = path.join(__dirname, 'node_modules');
const resolvedModules = realpathSync(modules);
if (resolvedModules !== modules) {
  config.watchFolders = [...new Set([...config.watchFolders, resolvedModules])];
}

// The SDK provider forwards *all* deep links, including private device
// invitations. Only Wafra's router should receive those links. Scope this
// adapter to the provider's React Native import, never the app or router.
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) => {
  if ((platform === 'android' || platform === 'ios') && name === 'react-native' &&
      context.originModulePath.endsWith(path.join('', 'expo-superwall', 'build', 'src', 'SuperwallProvider.js'))) {
    return { type: 'sourceFile', filePath: path.join(__dirname, 'src/lib/superwall-provider-platform.ts') };
  }
  return (resolveRequest ?? context.resolveRequest)(context, name, platform);
};

// The reader's patterns are worked out while the app is bundled, not each time it starts on the phone.
config.transformer.babelTransformerPath = require.resolve('./scripts/metro/pattern-transformer.cjs');

module.exports = config;
