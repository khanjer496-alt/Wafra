'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parse } = require('yaml');
const root = path.join(__dirname, '../../..');
const script = fs.readFileSync(path.join(root, 'scripts/test/ios-scene-launch.sh'), 'utf8');

test('the native CI job launches the same Release bundle used to check the intents', () => {
  const job = parse(fs.readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8')).jobs['native-ios'];
  const step = job.steps.find(s => s.run?.includes('bash scripts/test/native-history-store.sh'));
  assert.equal(job['runs-on'], 'xcode-27');
  assert.ok(step.env.WAFRA_IOS_LAUNCH_PROOF);
  const build = fs.readFileSync(path.join(root, 'scripts/test/native-history-store.sh'), 'utf8');
  assert.match(build, /configuration=Release/);
  assert.match(build, /bash scripts\/test\/ios-scene-launch.sh "\$app_bundle" "\$WAFRA_IOS_LAUNCH_PROOF"/);
  assert.equal(spawnSync('bash', ['-n'], { input: script }).status, 0);
});

test('the launch check selects an available iPhone using the current SDK, never iOS 26', () => {
  const select = script.match(/python3 -c '([\s\S]*?)' "\$sdk"/)[1];
  const run = devices => spawnSync('python3', ['-c', select, '27.1'], {
    input: JSON.stringify({ devices }), encoding: 'utf8',
  });
  const phone = (udid, name = 'iPhone 17 Pro', state = 'Shutdown') => ({ udid, name, state });
  const devices = {
    'sim.iOS-26-5': [phone('old')],
    'sim.iOS-27-1-1': [phone('tablet', 'iPad Pro'), phone('active', 'iPhone 18 Pro', 'Booted')],
  };
  assert.notEqual(run(devices).status, 0);
  devices['sim.iOS-27-2'] = [phone('new')];
  devices['sim.iOS-27-1-1'].push(phone('matching'));
  assert.equal(run(devices).stdout.trim(), 'matching');
  devices['sim.iOS-27-1-1'] = [phone('dual', 'iPhone Duo')];
  devices['sim.iOS-27-0'] = [phone('standard')];
  assert.equal(run(devices).stdout.trim(), 'standard');
  assert.equal(run({ 'sim.iOS-27-1': [phone('dual', 'iPhone Duo')] }).stdout.trim(), 'dual');
});

test('screenshot retry selects only the display marked primary and preserves unrelated failures', () => {
  const capture = script.match(/capture_screen\(\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(capture);
  const run = message => spawnSync('bash', ['-eu', '-c', `
    udid=synthetic
    xcrun() {
      echo "$*"
      if [[ "$*" != *"--display=1"* ]]; then echo "$DIAGNOSTIC" >&2; return 22; fi
    }
    ${capture}
    capture_screen "first launch.png"
  `], { encoding: 'utf8', env: { ...process.env, DIAGNOSTIC: message } });
  const result = run('Cannot choose between 2 displays. Specify one with --display:\n    --display=3  LCD-1 (primary-1) 2007x2853\n    --display=1  LCD (primary) 1398x2034');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /screenshot --display=1 first launch.png/);
  assert.notEqual(run('Device unavailable').status, 0);
  assert.notEqual(run('    --display=1 LCD-1 (primary-1)').status, 0);
});
