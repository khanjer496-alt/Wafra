'use strict';
// An update reaches a phone only when it carries the runtime version its store
// build was given. Up to build 453 every Play bundle got one of its own: CI had
// stamped the version code into it and Gradle had written files into a hashed
// folder first. An update could be "published" and reach no Android phone.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const yaml = require('yaml');

const root = path.resolve(__dirname, '../../..');
const read = (name) => yaml.parse(fs.readFileSync(path.join(root, '.github/workflows', name), 'utf8'));
const storeBuilds = JSON.parse(fs.readFileSync(path.join(root, 'docs/store-runtimes.json'), 'utf8'));
const updateGroup = import('../../lib/update-group.mjs');

const sha = 'a'.repeat(40);
const RUNTIME = '8272db1dc79079df8561520b906d25055dd06a1b';

test('the record of store builds is complete enough to compare with', () => {
  for (const platform of ['ios', 'android']) {
    assert.ok(storeBuilds[platform].length > 0, platform);
    for (const build of storeBuilds[platform]) {
      assert.match(build.runtimeVersion, /^[0-9a-f]{40}$/);
      assert.match(build.commit, /^[0-9a-f]{40}$/);
      assert.match(build.version, /^\d+\.\d+\.\d+$/);
      assert.match(build.build, /^\d+$/);
    }
    const numbers = storeBuilds[platform].map((build) => Number(build.build));
    assert.deepEqual(numbers, [...numbers].sort((a, b) => b - a), 'newest first');
    assert.equal(new Set(numbers).size, numbers.length);
  }
});

test('an update no store build can take is refused, by platform and with the way out', async () => {
  const { storeRuntimeFailures } = await updateGroup;
  const builds = {
    ios: [{ version: '1.0.9', build: '209', runtimeVersion: 'i'.repeat(40) }],
    android: [{ version: '1.0.9', build: '460', runtimeVersion: 'd'.repeat(40) },
      { version: '1.0.8', build: '453', runtimeVersion: 'e'.repeat(40) }],
  };
  assert.deepEqual(storeRuntimeFailures({ ios: 'i'.repeat(40), android: 'd'.repeat(40) }, builds), []);
  assert.deepEqual(storeRuntimeFailures({ ios: 'i'.repeat(40), android: 'e'.repeat(40) }, builds), [], 'an older store build counts too');
  const failures = storeRuntimeFailures({ ios: 'i'.repeat(40), android: RUNTIME }, builds);
  assert.equal(failures.length, 1);
  assert.match(failures[0], /Android/);
  assert.match(failures[0], new RegExp(RUNTIME));
  assert.match(failures[0], /1\.0\.9 \(460\)/, 'names the newest store build');
  assert.match(failures[0], /store release/);
  assert.equal(storeRuntimeFailures({ ios: undefined, android: undefined }, builds).length, 2);
  assert.equal(storeRuntimeFailures({ ios: 'i'.repeat(40), android: 'd'.repeat(40) }, { ios: [], android: [] }).length, 2);
  // A record without a value must not match an update without one.
  assert.equal(storeRuntimeFailures({ ios: undefined, android: undefined }, { ios: [{}], android: [{}] }).length, 2);
});

test('promotion checks the group against the store builds; a rollback is never held up by the record', async () => {
  const { validateUpdateGroup } = await updateGroup;
  const group = '11111111-1111-4111-8111-111111111111';
  const updates = ['ios', 'android'].map((platform) => ({ group, branch: 'production-candidate', platform,
    runtimeVersion: platform === 'ios' ? 'i'.repeat(40) : RUNTIME, gitCommitHash: sha }));
  const ask = (more) => validateUpdateGroup({ updates, expectedGroup: group, expectedBranch: 'production-candidate', ...more });
  assert.deepEqual(ask({}), []);
  const refused = ask({ storeBuilds: { ios: [{ runtimeVersion: 'i'.repeat(40) }], android: [{ runtimeVersion: 'd'.repeat(40) }] } });
  assert.equal(refused.length, 1);
  assert.match(refused[0], /Android/);

  const steps = read('ota-update.yml').jobs.update.steps;
  const provenance = steps.find((step) => step.name === 'Verify selected update group provenance').run;
  const command = (operation) => {
    const out = spawnSync('bash', ['-c', `npx() { :; }; node() { printf '%s ' "$@"; }; ${provenance}`],
      { encoding: 'utf8', env: { PATH: process.env.PATH, OPERATION: operation, UPDATE_GROUP_ID: group } });
    assert.equal(out.status, 0, out.stderr);
    return out.stdout;
  };
  assert.match(command('promote-candidate'), /--branch production-candidate .*--store-builds/);
  for (const operation of ['expand-rollout', 'revert-rollout', 'rollback-production']) {
    assert.match(command(operation), /--branch production /);
    assert.doesNotMatch(command(operation), /--store-builds/, operation);
  }
});

test('this checkout has one runtime version per platform, worked out as an update would', () => {
  const resolve = (platform) => spawnSync(process.execPath, [path.join(root, 'scripts/store-runtime.mjs'), 'resolve', platform],
    { cwd: root, encoding: 'utf8' });
  const android = resolve('android');
  assert.equal(android.status, 0, android.stderr);
  assert.match(android.stdout, /^[0-9a-f]{40}\n$/, 'nothing but the value, so a workflow can keep it');
  assert.equal(resolve('windows').status, 1);
});

/* The Play bundle */

const androidSteps = read('build-apk.yml').jobs.build.steps;
const at = (name) => androidSteps.findIndex((step) => step.name === name);
const GIVE = 'Give the Play bundle a runtime version that updates can match';
const RECORD = 'Record the runtime version in the packaged Play bundle';

function shell(t, step, { stubs = {}, env = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-runtime-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(stubs)) fs.writeFileSync(path.join(dir, name), `#!/bin/sh\n${text}\n`, { mode: 0o700 });
  fs.writeFileSync(path.join(dir, 'app.json'), JSON.stringify({ expo: { version: '1.0.9' } }));
  const result = spawnSync('bash', ['-eo', 'pipefail', '-c', step.run], { cwd: dir, encoding: 'utf8', env: {
    PATH: dir + path.delimiter + process.env.PATH, GITHUB_ENV: path.join(dir, 'env'), GITHUB_STEP_SUMMARY: path.join(dir, 'summary'),
    GITHUB_REPOSITORY: 'khanjer496-alt/Wafra', GITHUB_RUN_NUMBER: '460', GITHUB_SHA: sha, ...env } });
  const kept = (name) => (fs.existsSync(path.join(dir, name)) ? fs.readFileSync(path.join(dir, name), 'utf8') : '');
  return { status: result.status, out: result.stdout + result.stderr, env: kept('env'), summary: kept('summary') };
}

test('a Play bundle gets the runtime version of its clean source, before anything changes it', (t) => {
  const give = androidSteps[at(GIVE)];
  assert.equal(give.if, 'inputs.bundle && !inputs.corpus');
  assert.ok(at(GIVE) > at('Install dependencies'), 'the version covers the installed native modules');
  for (const later of ['Stamp versionCode from the run number', 'Generate native Android project', 'Build release APK', 'Build Play Store bundle (AAB)']) {
    assert.ok(at(GIVE) < at(later), later);
  }
  const given = shell(t, give, { stubs: { node: `[ "$*" = "scripts/store-runtime.mjs resolve android" ] && echo ${RUNTIME}` } });
  assert.equal(given.status, 0, given.out);
  assert.equal(given.env, `EXPO_UPDATES_FINGERPRINT_OVERRIDE=${RUNTIME}\n`);
  // The name is Expo's: its build step takes the value from exactly this variable.
  assert.match(fs.readFileSync(require.resolve('expo-updates/utils/build/createFingerprintForBuildAsync.js'), 'utf8'),
    /process\.env\.EXPO_UPDATES_FINGERPRINT_OVERRIDE/);
  // Updates are optional. A store release does not stop for them.
  const failed = shell(t, give, { stubs: { node: 'exit 1' } });
  assert.equal(failed.status, 0, failed.out);
  assert.equal(failed.env, '');
  assert.match(failed.out, /::warning/);
});

test('the build records the runtime version that is really inside the bundle', (t) => {
  const record = androidSteps[at(RECORD)];
  assert.equal(record.if, 'inputs.bundle && !inputs.corpus');
  assert.ok(at(RECORD) > at('Build Play Store bundle (AAB)') && at(RECORD) < at('Seal outputs for the public artifact store'));
  const unzip = `[ "$*" = "-p android/app/build/outputs/bundle/release/app-release.aab base/assets/fingerprint" ] && printf %s ${RUNTIME}`;
  const good = shell(t, record, { stubs: { unzip }, env: { EXPO_UPDATES_FINGERPRINT_OVERRIDE: RUNTIME } });
  assert.equal(good.status, 0, good.out);
  assert.equal(good.env, `WAFRA_RUNTIME_VERSION=${RUNTIME}\n`);
  const line = JSON.parse(good.summary.split('```json\n')[1].split('```')[0]);
  assert.deepEqual(line, { version: '1.0.9', build: '460', runtimeVersion: RUNTIME, commit: sha }, 'ready for docs/store-runtimes.json');
  assert.doesNotMatch(good.out, /::warning/);
  for (const [stubs, given] of [[{ unzip }, 'f'.repeat(40)], [{ unzip }, ''], [{ unzip: 'exit 11' }, RUNTIME]]) {
    const odd = shell(t, record, { stubs, env: { EXPO_UPDATES_FINGERPRINT_OVERRIDE: given } });
    assert.equal(odd.status, 0, odd.out);
    assert.match(odd.out, /::warning/);
  }
  assert.match(androidSteps[at('Seal outputs for the public artifact store')].run, /--meta "runtimeVersion=\$\{WAFRA_RUNTIME_VERSION:-\}"/);
});

test('an iPhone build reports the runtime version Expo put into the app', () => {
  const verify = read('ios-testflight.yml').jobs['local-build'].steps.find((step) => step.id === 'ipa').run;
  assert.match(verify, /runtime=app\/'EXUpdates\.bundle\/fingerprint'/);
  assert.match(verify, /'runtimeVersion':runtime\.read_text\(\)\.strip\(\) if runtime\.is_file\(\) else None,/);
  // The place and the name are Expo's.
  const updates = path.dirname(require.resolve('expo-updates/package.json'));
  assert.match(fs.readFileSync(path.join(updates, 'ios/EXUpdates.podspec'), 'utf8'), /'EXUpdates'/);
  assert.match(fs.readFileSync(path.join(updates, 'utils/build/createFingerprintForBuildAsync.js'), 'utf8'), /'fingerprint'/);
});

/* The update workflow */

const ota = read('ota-update.yml');

test('the update workflow refuses to run without someone who has to approve it', (t) => {
  const guard = ota.jobs.guard.steps.find((step) => step.name === 'Require an approval before an update goes out');
  assert.equal(ota.jobs.guard.environment, undefined, 'naming a missing environment creates it without protection');
  assert.equal(ota.jobs.update.environment, 'production-ota');
  assert.equal(ota.jobs.update.needs, 'guard');
  assert.equal(ota.permissions.actions, 'read');
  assert.equal(guard.env.GH_TOKEN, '${{ github.token }}');
  const ask = (gh) => shell(t, guard, { stubs: { gh } });
  assert.equal(ask('echo 1').status, 0);
  for (const gh of ['echo 0', 'echo', "echo '{\"message\":\"Not Found\"}'; exit 1", 'exit 1']) {
    const refused = ask(gh);
    assert.equal(refused.status, 1, gh);
    assert.match(refused.out, /::error [^\n]*production-ota/);
    assert.match(refused.out, /Required reviewers/);
  }
  // Sending code waits for approval; taking it back does not wait for this check.
  const applies = Function('inputs', `return Boolean(${guard.if});`);
  for (const operation of ['publish-candidate', 'promote-candidate', 'expand-rollout']) assert.equal(applies({ operation }), true, operation);
  for (const operation of ['revert-rollout', 'rollback-production']) assert.equal(applies({ operation }), false, operation);
});

test('a candidate needs passed CI on its own commit and a store build that can take it', () => {
  const ci = ota.jobs.guard.steps.find((step) => step.run?.includes('require-green-ci.cjs'));
  assert.equal(ci.if, "inputs.operation == 'publish-candidate'");
  assert.equal(ci.run, 'node scripts/ci/require-green-ci.cjs --commit "$GITHUB_SHA"');
  assert.ok(!JSON.stringify(ota).includes('SHIP_WITHOUT_PASSED_CHECKS'), 'no way around for an update');
  const steps = ota.jobs.update.steps;
  const runtime = steps.findIndex((step) => step.run === 'node scripts/store-runtime.mjs check');
  assert.equal(steps[runtime].if, "github.event.inputs.operation == 'publish-candidate'");
  assert.ok(runtime > steps.findIndex((step) => step.name === 'Install dependencies'));
  assert.ok(runtime < steps.findIndex((step) => step.name === 'Publish production-equivalent candidate'));
});

test('the release branch stays closed until the guide says it can open', (t) => {
  const request = ota.jobs.update.steps.find((step) => step.name === 'Validate request before installing anything');
  const from = (ref) => shell(t, request, { env: { EXPO_TOKEN: 'synthetic-not-a-token', GITHUB_REF: ref, OPERATION: 'publish-candidate', MESSAGE: 'Fix' } });
  assert.equal(from('refs/heads/main').status, 0);
  for (const ref of ['refs/heads/release/1.0.1', 'refs/heads/feature', 'refs/tags/main']) {
    const refused = from(ref);
    assert.equal(refused.status, 1, ref);
    assert.match(refused.out, /docs\/ota-updates\.md/);
  }
  const guide = fs.readFileSync(path.join(root, 'docs/ota-updates.md'), 'utf8');
  assert.match(guide, /## Closed for now/);
  assert.match(guide, /Settings → Environments → New environment/);
});
