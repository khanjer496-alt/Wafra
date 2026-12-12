'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const withPodTargets = require('../../../modules/wafra-ios-pods/plugin');

const root = path.resolve(__dirname, '../../..');
const template = `target 'Wafra' do
  post_install do |installer|
    react_native_post_install(
      installer,
      config[:reactNativePath],
      :mac_catalyst_enabled => false,
      :ccache_enabled => false,
    )
  end
end
# apple-targets-extension-loader
`;

async function apply(contents) {
  const config = withPodTargets({ name: 'Wafra', slug: 'wafra' });
  const result = await config.mods.ios.podfile({
    ...config,
    modResults: { contents, language: 'rb', path: path.join(root, 'ios/Podfile') },
    modRequest: { projectRoot: root, platformProjectRoot: path.join(root, 'ios'), platform: 'ios', modName: 'podfile' },
  });
  return result.modResults.contents;
}

test('the iOS Podfile mod raises old bundle targets after React Native and preserves higher and inherited targets', async () => {
  const patched = await apply(template);
  // Execute the generated Ruby against two targets with independent configurations.
  // One version is set in the RN callback, so running the repair too early fails.
  const input = `
    def target(_name); yield; end
    def config; {}; end
    def post_install
      versions = [['15.1', '16.1', '27', nil, '$(inherited)'], ['9.0', '12.0', '12.4', '13.0', '13.4', '15.0']]
      targets = versions.map do |group|
        Struct.new(:build_configurations).new(group.map do |version|
          Struct.new(:build_settings).new(version ? { 'IPHONEOS_DEPLOYMENT_TARGET' => version } : {})
        end)
      end
      yield Struct.new(:pods_project).new(Struct.new(:targets).new(targets))
      puts JSON.generate(targets.map { |target| target.build_configurations.map { |c| c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] } })
    end
    def react_native_post_install(installer, *args)
      installer.pods_project.targets.last.build_configurations.first.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '10.0'
    end
    ${patched}
  `;
  const output = execFileSync('ruby', ['-rrubygems', '-rjson', '-'], { input, encoding: 'utf8' });
  assert.deepEqual(JSON.parse(output), [
    ['15.1', '16.1', '27', null, '$(inherited)'],
    ['15.1', '15.1', '15.1', '15.1', '15.1', '15.1'],
  ]);
});

test('reapplying the mod preserves the same hook and the extension loader', async () => {
  for (const source of [template, template.replaceAll('\n', '\r\n')]) {
    const once = await apply(source);
    assert.equal(await apply(once), once);
    assert.ok(once.endsWith(source.slice(source.indexOf('  end'))));
  }
});

test('a missing or ambiguous Expo post-install hook fails prebuild', async () => {
  for (const source of ['', template + template, template.replace('react_native_post_install', 'other_hook')]) {
    await assert.rejects(apply(source), /post_install/);
  }
});
