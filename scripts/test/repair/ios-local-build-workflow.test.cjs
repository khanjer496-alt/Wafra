'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const YAML = require('yaml');
const file = path.resolve(__dirname, '../../../.github/workflows/ios-testflight.yml');
const source = fs.readFileSync(file, 'utf8');
const workflow = YAML.parse(source);
const job = workflow.jobs['local-build'];
const steps = job.steps;

test('local build accepts only the explicit supported store profiles without changing billing', () => {
  assert.equal(workflow.on.workflow_dispatch.inputs.build_host.default, 'eas');
  assert.deepEqual(workflow.on.workflow_dispatch.inputs.build_host.options, ['eas', 'github-macos']);
  assert.match(job.if, /build_host == 'github-macos'/);
  assert.match(workflow.jobs.build.if, /build_host != 'github-macos'/);
  assert.equal(job['runs-on'], 'xcode-27');
  const guard = steps.find(s => s.name === 'Validate the local build request').run;
  const run = (profile, commit) => spawnSync('bash', ['-eu', '-o', 'pipefail', '-c', guard], {
    encoding: 'utf8', env: { ...process.env, PROFILE: profile, SOURCE_COMMIT: commit, EXPO_TOKEN: 'synthetic-not-a-token' },
  }).status;
  assert.equal(run('history-beta', 'a'.repeat(40)), 0);
  assert.equal(run('history-beta', ''), 0);
  assert.equal(run('production', 'a'.repeat(40)), 0);
  assert.equal(run('production-candidate', 'a'.repeat(40)), 0);
  for (const profile of ['preview', 'development', 'unknown']) assert.notEqual(run(profile, 'a'.repeat(40)), 0);
  for (const bad of ['main', '../main', 'a'.repeat(39), 'a'.repeat(40) + '; echo unsafe']) {
    assert.notEqual(run('history-beta', bad), 0);
  }
  assert.ok(!/billing:subscribe|credentials:update|create.*certificate/.test(job.steps.map(s => s.run || '').join('\n')));
});

test('signed builds require a stable default Xcode and iPhoneOS SDK of at least 27', t => {
  const preflight = steps.find(s => s.id === 'toolchain');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-toolchain-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const envFile = path.join(dir, 'env');
  assert.ok(preflight && steps.indexOf(preflight) < steps.findIndex(s => s.name === 'Install local build toolchain'));
  assert.doesNotMatch(preflight.run, /sudo|xcode-select\s+(-s|--switch)|sort -V/);
  const mocks = `
    xcode-select() { [[ "$*" == "-p" ]] && printf '%s\\n' "$TEST_PATH"; }
    xcodebuild() { [[ "$*" == "-version" ]] && printf 'Xcode %s\\nBuild version %s\\n' "$TEST_XCODE" "$TEST_BUILD"; }
    xcrun() { [[ "$*" == "--sdk iphoneos --show-sdk-version" ]] && printf '%s\\n' "$TEST_SDK"; }
  `;
  const run = (xcode, sdk, developer = '/Applications/Xcode.app/Contents/Developer', build = '27A9275') =>
    spawnSync('bash', ['-eu', '-o', 'pipefail', '-c', mocks + preflight.run], {
      encoding: 'utf8', env: { ...process.env, DEVELOPER_DIR: '', GITHUB_ENV: envFile,
        TEST_PATH: developer, TEST_XCODE: xcode, TEST_SDK: sdk, TEST_BUILD: build },
    });
  const stable = run('27.1', '27.1');
  assert.equal(stable.status, 0, stable.stderr);
  assert.match(fs.readFileSync(envFile, 'utf8'), /WAFRA_XCODE_BUILD=27A9275/);
  assert.equal(run('27.0', '27.0', undefined, '27A266a').status, 0);
  assert.equal(run('28.0', '28.0', undefined, '28A100').status, 0);
  for (const args of [['26.6', '27.1'], ['27.1', '26.6'], ['27.1', ''], ['27.1', '27beta'],
    ['27.1 beta', '27.1'], ['27.1', '27.1', '/Applications/Xcode-beta.app/Contents/Developer'],
    ['27.0', '27.0', undefined, '27A5218g'], ['27.1', '27.1', undefined, '']]) {
    assert.notEqual(run(...args).status, 0, JSON.stringify(args));
  }
});

test('the signed host and every extension must report the release device SDK and selected Xcode', () => {
  const verify = steps.find(s => s.id === 'ipa').run;
  const gate = [...verify.matchAll(/python3 <<'PY'\n([\s\S]*?)\nPY(?:\n|$)/g)]
    .map(m => m[1]).find(s => s.includes('DTSDKName') && s.includes('*.appex'));
  assert.ok(gate, 'verify SDKs inside the signed archive');
  assert.match(verify, /'sdkName':info\['DTSDKName'\]/);
  assert.match(verify, /'xcode':info\['DTXcode'\]/);
  const fixture = `
import os, pathlib, plistlib, json, sys, tempfile
with tempfile.TemporaryDirectory() as root:
    app = pathlib.Path(root)/'Wafra.app'
    os.environ['APP'] = str(app)
    for folder, fields in zip([app, app/'PlugIns'/'A.appex', app/'PlugIns'/'B.appex'], json.loads(sys.argv[1])):
        folder.mkdir(parents=True)
        (folder/'Info.plist').write_bytes(plistlib.dumps(fields, fmt=plistlib.FMT_BINARY))
    exec(sys.stdin.read())
`;
  const good = { DTSDKName: 'iphoneos27.1', DTXcode: '2710', DTXcodeBuild: '27A9275' };
  const check = (...plists) => spawnSync(process.platform === 'darwin' ? '/usr/bin/python3' : 'python3',
    ['-c', fixture, JSON.stringify(plists)], { input: gate, encoding: 'utf8',
      env: { ...process.env, WAFRA_XCODE_BUILD: '27A9275' } });
  const valid = check(good, good, good);
  assert.equal(valid.status, 0, valid.stderr);
  for (const invalid of [{ DTSDKName: 'iphoneos26.6' }, { DTSDKName: 'iphonesimulator27.1' },
    { DTSDKName: 'iphoneos27.1beta' }, { DTSDKName: undefined }, { DTXcode: '2660' },
    { DTXcode: '27' }, { DTXcode: undefined }, { DTXcodeBuild: '27A5218g' }]) {
    const bad = { ...good, ...invalid };
    assert.notEqual(check(bad, good, good).status, 0, JSON.stringify(invalid));
    assert.notEqual(check(good, good, bad).status, 0, JSON.stringify(invalid));
  }
});

test('source and signing are pinned, and only a verified exact-source build may reach TestFlight', () => {
  const checkout = steps.find(s => s.uses === 'actions/checkout@v4');
  // 7faf341 pinned mobile release builds to main: a manual dispatch without an
  // explicit source_commit builds main itself, never whichever ref the
  // dispatcher happened to be on. The exact-source and ancestry gates below
  // still apply to whatever that resolves to.
  assert.equal(checkout.with.ref, "${{ inputs.source_commit || 'main' }}");
  assert.equal(checkout.with['fetch-depth'], 0);
  // The source pin accepts exactly two reviewed lines, joined by one `||`.
  // Any widening (a third branch, `|| true`, `set +e`, `;`) must fail here.
  const pin = steps.find(s => s.name === 'Pin and verify reviewed-line build source').run;
  const pinCode = pin.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  assert.deepEqual(pinCode.slice(0, 3), [
    'SHA=$(git rev-parse HEAD)',
    'git merge-base --is-ancestor "$SHA" origin/main \\',
    '|| git merge-base --is-ancestor "$SHA" origin/release/1.0.1',
  ]);
  assert.equal((pin.match(/merge-base --is-ancestor/g) || []).length, 2);
  assert.equal((pin.match(/\|\|/g) || []).length, 1);
  assert.ok(!/\|\|\s*true|set \+e|\bexit 0\b/.test(pin));
  const build = steps.find(s => s.name === 'Build signed iOS archive on this macOS runner').run;
  assert.match(build, /--local --non-interactive/);
  assert.match(build, /--freeze-credentials/);
  // A failed archive leaves a redacted summary; the build's own exit code still decides.
  assert.match(build, /BUILD_STATUS=\$\{PIPESTATUS\[0\]\}/);
  assert.match(build, /exit "\$BUILD_STATUS"\s*$/);
  assert.match(build, /node scripts\/ci\/summarize-ios-build\.cjs/);
  const failureUpload = steps.find(s => s.name === 'Preserve iOS archive failure summary');
  assert.equal(failureUpload.if, 'failure()');
  assert.equal(failureUpload.with.path, 'artifacts/ios-build-failure/summary.txt');
  assert.ok(steps.indexOf(failureUpload) > steps.findIndex(s => s.name === 'Remove temporary Apple API key'));
  const verify = steps.findIndex(s => s.name === 'Verify the actual signed IPA and App Intent resources');
  const preserve = steps.findIndex(s => s.name === 'Preserve verification report before submission');
  const gate = steps.findIndex(s => s.name === 'Require successful exact-source CI before TestFlight submission');
  const submit = steps.findIndex(s => s.name === 'Submit the verified existing IPA to TestFlight');
  assert.ok(verify < preserve && preserve < gate && gate < submit);
  assert.match(steps[verify].run, /codesign --verify --deep --strict/);
  assert.match(steps[verify].run, /python3 scripts\/check-ios-product-versions\.py "\$APP"/);
  assert.match(steps[verify].run, /--verify-app-intents-metadata/);
  assert.match(steps[verify].run, /--verify-history-resources/);
  assert.match(steps[verify].run, /ProbeWafraAutomationInputIntent.*not in/);
  assert.match(steps[gate].run, /--commit "\$SOURCE_COMMIT"/);
  assert.equal(steps[submit].if, 'inputs.submit');
  assert.match(steps[submit].run, /--path "\$IPA_PATH" --non-interactive/);
});

test('Apple secrets stay in temporary owner-only files and out of uploaded artifacts', () => {
  const prepare = steps.find(s => s.name === 'Prepare existing Apple credentials without printing them').run;
  assert.match(prepare, /RUNNER_TEMP/);
  assert.match(prepare, /0o600/);
  assert.ok(!/print\(|console\.log|echo .*ASC_KEY/.test(prepare));
  const upload = steps.find(s => s.uses === 'actions/upload-artifact@v4');
  assert.equal(upload.with.path, 'artifacts/ios-local/verification.json');
  const cleanup = steps.find(s => s.name === 'Remove temporary Apple API key');
  assert.equal(cleanup.if, 'always()');
  assert.match(cleanup.run, /RUNNER_TEMP.*wafra-local-asc\.p8/);
});

test('all local workflow shell and embedded Python blocks parse before CI dispatch', () => {
  for (const step of steps.filter(s => s.run)) {
    const shell = spawnSync('bash', ['-n'], { input: step.run, encoding: 'utf8' });
    assert.equal(shell.status, 0, `${step.name}: ${shell.stderr}`);
    for (const match of step.run.matchAll(/python3 <<'PY'\n([\s\S]*?)\nPY(?:\n|$)/g)) {
      const python = spawnSync('python3', ['-c', 'import ast,sys; ast.parse(sys.stdin.read())'], { input: match[1], encoding: 'utf8' });
      assert.equal(python.status, 0, `${step.name}: ${python.stderr}`);
    }
  }
});

test('every dispatch refuses unverified submission routes before either build job starts', () => {
  const validation = workflow.jobs['validate-request'];
  assert.ok(validation, 'all routes need the shared submission guard');
  assert.equal(workflow.jobs.build.needs, 'validate-request');
  assert.equal(job.needs, 'validate-request');
  const guard = validation.steps[0].run;
  for (const host of ['eas', 'github-macos']) for (const submit of ['true', 'false']) {
    for (const id of ['', '12345678-1234-1234-1234-123456789abc']) {
      const r = spawnSync('bash', ['-eu', '-o', 'pipefail', '-c', guard], {
        encoding: 'utf8', env: { ...process.env, BUILD_HOST: host, WANT_SUBMIT: submit, SUBMIT_BUILD_ID: id },
      });
      const allowed = id === '' && (submit !== 'true' || host === 'github-macos');
      assert.equal(r.status === 0, allowed, JSON.stringify({host,submit,id,stderr:r.stderr}));
    }
  }
  assert.notEqual(spawnSync('bash', ['-eu', '-c', guard], {env: {...process.env,
    BUILD_HOST:'unknown', WANT_SUBMIT:'false', SUBMIT_BUILD_ID:''}}).status, 0);
  const hostedBuild = workflow.jobs.build.steps.find(s => s.name === 'Start the iOS build').run;
  assert.doesNotMatch(hostedBuild, /args\+=\(--auto-submit/);
  const oldIdRoute = workflow.jobs.build.steps.find(s => s.id === 'submit_only').run;
  assert.doesNotMatch(oldIdRoute, /eas submit/);
  assert.match(oldIdRoute, /exit 1/);
});

test('the public repo never receives the signed IPA, and the old resubmission route is retired', () => {
  const upload = steps.find(s => s.name === 'Preserve verification report before submission');
  assert.equal(upload.with.path, 'artifacts/ios-local/verification.json');
  assert.ok(upload.with['retention-days'] <= 3);
  const ipa = steps.find(s => s.id === 'ipa').run;
  assert.match(ipa, /target=temp\/f'Wafra-\{version\}-\{number\}\.ipa'/);
  assert.doesNotMatch(ipa, /artifacts\/ios-local'\)\/f'Wafra-/);
  assert.ok(!fs.existsSync(path.join(path.dirname(file), 'ios-submit-verified-artifact.yml')),
    'resubmitting a downloaded IPA needs the IPA artifact, which is no longer uploaded');
});

test('public-repo artifact policy: no app binaries, short retention everywhere', () => {
  const dir = path.dirname(file);
  // build-apk.yml (Android) is handled with the Android owner separately.
  let checked = 0;
  for (const name of fs.readdirSync(dir).filter(n => /\.ya?ml$/.test(n) && n !== 'build-apk.yml')) {
    const wf = YAML.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    for (const [jobName, job] of Object.entries(wf.jobs || {})) for (const step of job.steps || []) {
      if (!/actions\/upload-artifact@/.test(step.uses || '')) continue;
      checked++;
      const where = `${name}:${jobName}:${step.name || step.with?.name}`;
      const days = step.with?.['retention-days'];
      assert.ok(Number.isInteger(days) && days >= 1 && days <= 7, `${where} needs retention-days 1-7, has ${days}`);
      const paths = String(step.with?.path || '');
      assert.doesNotMatch(paths, /\.(?:ipa|aab|apk|xcarchive|p12|p8|mobileprovision)\b/i, `${where} uploads a signed binary or credential`);
    }
  }
  // Guard against a vacuous pass (a parser or layout change that finds no steps).
  assert.ok(checked >= 15, `expected at least 15 upload steps outside build-apk.yml, checked ${checked}`);
});
