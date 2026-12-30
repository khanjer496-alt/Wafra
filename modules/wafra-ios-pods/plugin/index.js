'use strict';

const { withPodfile } = require('expo/config-plugins');

// React Native 0.83 raises the native pod's deployment target but misses
// CocoaPods' companion resource bundles. Xcode 27 rejects those below iOS 15.
// Match Wafra's existing minimum without lowering a dependency's own minimum.
const repair = String.raw`# Wafra: include resource bundles in the iOS deployment floor
installer.pods_project.targets.each do |target|
  target.build_configurations.each do |configuration|
    settings = configuration.build_settings
    version = settings['IPHONEOS_DEPLOYMENT_TARGET'].to_s
    next unless version.match?(/\A\d+(?:\.\d+)*\z/)
    if Gem::Version.new(version) < Gem::Version.new('15.1')
      settings['IPHONEOS_DEPLOYMENT_TARGET'] = '15.1'
    end
  end
end`;

function patchPodfile(contents) {
  const newline = contents.includes('\r\n') ? '\r\n' : '\n';
  const lines = contents.split(newline);
  const hooks = lines.flatMap((line, index) =>
    /^\s*post_install\s+do\s*\|installer\|\s*$/.test(line) ? [index] : []);
  if (hooks.length !== 1) throw new Error('Expected one Expo Podfile post_install hook');
  const start = hooks[0];
  const indent = lines[start].match(/^\s*/)[0];
  const end = lines.findIndex((line, index) => index > start && line.trimEnd() === indent + 'end');
  if (end < 0 || !lines.slice(start + 1, end).some(line => /^\s*react_native_post_install\s*\(/.test(line))) {
    throw new Error('Could not locate react_native_post_install in the Expo Podfile hook');
  }
  const block = repair.split('\n').map(line => indent + '  ' + line).join(newline);
  if (lines.slice(start + 1, end).join(newline).includes(block)) return contents;
  lines.splice(end, 0, block);
  return lines.join(newline);
}

module.exports = function withWafraIosPodTargets(config) {
  return withPodfile(config, mod => {
    mod.modResults.contents = patchPodfile(mod.modResults.contents);
    return mod;
  });
};
