'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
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

/**
 * Runs the launch part of the script against a stand-in simulator. `plan` says
 * what each simctl command does the first time and after a restart: 'ok',
 * 'hang' or 'fail'. The app is alive unless `exits` says otherwise.
 */
function launch(t, plan, { exits = false, ci = 'true' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-scene-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const stub = (name, text) => fs.writeFileSync(path.join(dir, name), `#!/bin/bash\n${text}\n`, { mode: 0o700 });
  stub('sleep', ':');
  // exec, so that the time limit ends the hanging command itself.
  stub('xcrun', `shift; echo "$*" >> "${dir}/calls"
round=1; grep -q '^shutdown' "${dir}/calls" && round=2
plan=$(printf '%s\\n' "$PLAN" | grep "^$1 " | cut -d' ' -f$((round + 1)))
case "$plan" in hang) exec /bin/sleep 60 ;; fail) echo "simctl: $1 failed" >&2; exit 5 ;; esac
[ "$1" = launch ] && echo "app.wafra.ios: $APP_PID"; exit 0`);
  const body = script.slice(script.indexOf('# ---- Start the simulator'));
  assert.ok(body.startsWith('# ---- Start'));
  const started = Date.now();
  const run = spawnSync('bash', ['-euo', 'pipefail', '-c', `udid=phone app=Wafra.app bundle=app.wafra.ios out="${dir}"\n${body}`], {
    encoding: 'utf8', timeout: 40_000,
    env: { PATH: dir + path.delimiter + process.env.PATH, CI: ci, WAFRA_SIMULATOR_TRY_SECONDS: '2',
      PLAN: Object.entries(plan).map(([command, steps]) => `${command} ${steps.join(' ')}`).join('\n'),
      APP_PID: String(exits ? spawnSync('true').pid : process.pid) },
  });
  const calls = fs.readFileSync(path.join(dir, 'calls'), 'utf8').trim().split('\n').map((line) => line.split(' ')[0]);
  return { status: run.status, out: run.stdout + run.stderr, calls, seconds: (Date.now() - started) / 1000 };
}
const count = (run, command) => run.calls.filter((call) => call === command).length;

test('a simulator that never finishes starting gets one clean second try', (t) => {
  for (const stage of ['bootstatus', 'install', 'launch', 'io']) {
    const run = launch(t, { [stage]: ['hang', 'ok'] });
    assert.equal(run.status, 0, `${stage}: ${run.out}`);
    assert.match(run.out, /^::warning::[^\n]*once more/m);
    assert.equal(count(run, 'erase'), 1, stage);
    assert.equal(count(run, 'bootstatus'), 2, stage);
    assert.match(run.out, /Wafra completed first launch[\s\S]*Wafra completed relaunch launch/);
  }
  // Someone's own simulator is restarted, never wiped.
  const local = launch(t, { install: ['hang', 'ok'] }, { ci: '' });
  assert.equal(local.status, 0, local.out);
  assert.equal(count(local, 'erase'), 0);
});

test('a simulator that hangs twice fails with a reason, long before the job limit', (t) => {
  const run = launch(t, { install: ['hang', 'hang'] });
  assert.equal(run.status, 1);
  assert.match(run.out, /^::error::The simulator did not open Wafra/m);
  assert.equal(count(run, 'install'), 2);
  assert.ok(run.seconds < 30);
  assert.match(script, /WAFRA_SIMULATOR_TRY_SECONDS:-900/);
  const job = parse(fs.readFileSync(path.join(root, '.github/workflows/ci.yml'), 'utf8')).jobs['native-ios'];
  const step = job.steps.find((s) => s.run?.includes('native-history-store.sh'));
  // GitHub keeps no log of a job it stops at the job's own limit.
  assert.ok(step['timeout-minutes'] <= job['timeout-minutes'] - 10);
});

test('a real failure is never tried again', (t) => {
  const exited = launch(t, {}, { exits: true });
  assert.equal(exited.status, 1);
  assert.match(exited.out, /^::error::Wafra exited during first launch/m);
  assert.equal(count(exited, 'launch'), 1);
  // Even when the screenshot after it also runs out of time.
  const both = launch(t, { io: ['hang', 'ok'] }, { exits: true });
  assert.equal(both.status, 1);
  assert.equal(count(both, 'launch'), 1);
  for (const stage of ['bootstatus', 'install', 'launch', 'io', 'terminate']) {
    const run = launch(t, { [stage]: ['fail', 'ok'] });
    assert.notEqual(run.status, 0, stage);
    assert.equal(count(run, 'bootstatus'), 1, stage);
    assert.match(run.out, new RegExp(`simctl: ${stage} failed`));
  }
});

test('a healthy simulator starts once and is shut down at the end', (t) => {
  const run = launch(t, {});
  assert.equal(run.status, 0, run.out);
  assert.deepEqual(run.calls, ['bootstatus', 'install', 'launch', 'io', 'terminate', 'launch', 'io', 'terminate', 'shutdown']);
  assert.doesNotMatch(run.out, /::(warning|error)::/);
});
