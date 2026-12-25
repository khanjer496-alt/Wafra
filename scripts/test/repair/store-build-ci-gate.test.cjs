'use strict';
// A store build may only leave the run when CI passed on that exact commit.
// 1.0.2 (build 431) went to Google Play from a commit whose end-to-end checks
// had failed, because nothing looked.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const yaml = require('yaml');

const root = path.resolve(__dirname, '../../..');
const script = path.join(root, 'scripts/ci/require-green-ci.cjs');
const { judge, failedChecks, requireGreenCi } = require(script);
const read = (name) => yaml.parse(fs.readFileSync(path.join(root, '.github/workflows', name), 'utf8'));

const sha = 'a'.repeat(40);
const url = 'https://github.com/khanjer496-alt/Wafra/actions/runs/48947825389';
const run = (patch = {}) => ({
  databaseId: 48947825389, headSha: sha, event: 'push', status: 'completed', conclusion: 'success', url, ...patch,
});
const failed = run({ conclusion: 'failure' });
const running = run({ status: 'in_progress', conclusion: '' });
// The shape GitHub really returned for the 1.0.2 commit, and for an iPhone job that hung.
const e2eFailed = [
  { name: 'check', status: 'completed', conclusion: 'success', steps: [] },
  { name: 'e2e', status: 'completed', conclusion: 'failure', steps: [
    { name: 'Export', status: 'completed', conclusion: 'success' },
    { name: 'End-to-end', status: 'completed', conclusion: 'failure' },
    { name: 'Post Run actions/checkout@v4', status: 'completed', conclusion: 'success' }] },
];
const iosHung = [
  { name: 'native-ios', status: 'completed', conclusion: 'cancelled', steps: [
    { name: 'Install dependencies', status: 'completed', conclusion: 'success' },
    { name: 'Verify host storage contracts', status: 'completed', conclusion: 'cancelled' },
    { name: 'Post Run actions/checkout@v4', status: 'pending', conclusion: '' }] },
];

test('only a finished, successful run of the exact commit counts as passed', () => {
  assert.equal(judge([run()], sha).state, 'passed');
  assert.equal(judge([run({ event: 'workflow_dispatch' })], sha).state, 'passed');
  assert.equal(judge([failed], sha).state, 'failed');
  for (const conclusion of ['cancelled', 'timed_out', 'startup_failure', 'action_required', 'skipped', '']) {
    assert.equal(judge([run({ conclusion })], sha).state, 'failed', conclusion || 'no conclusion');
  }
  assert.equal(judge([running], sha).state, 'running');
  assert.equal(judge([run({ headSha: 'b'.repeat(40) })], sha).state, 'missing');
  assert.equal(judge([], sha).state, 'missing');
  // A second full run of the same commit settles it, whichever order GitHub lists them in.
  assert.equal(judge([running, failed], sha).state, 'running');
  assert.equal(judge([failed, run({ event: 'workflow_dispatch' })], sha).state, 'passed');
});

test("a pull request's check is not a check of this commit", () => {
  // It tests the commit merged into its base. On 22 Dec 2026 such a run let 1.0.8 through to
  // TestFlight while the commit's own run was still going.
  const verdict = judge([run({ event: 'pull_request' })], sha);
  assert.equal(verdict.state, 'missing');
  assert.equal(verdict.pullRequestOnly, true);
  assert.equal(judge([run({ event: 'pull_request' }), failed], sha).state, 'failed');
});

test('a failed run is described by the checks that failed, not by the run alone', () => {
  assert.deepEqual(failedChecks(e2eFailed), ['e2e: "End-to-end" (failure)']);
  assert.deepEqual(failedChecks(iosHung), ['native-ios: "Verify host storage contracts" (cancelled)']);
  assert.deepEqual(failedChecks([{ name: 'check', status: 'completed', conclusion: 'timed_out', steps: [] }]), ['check (timed_out)']);
  assert.deepEqual(failedChecks([{ name: 'check', status: 'in_progress', conclusion: '', steps: [] }]), []);
  assert.deepEqual(failedChecks(undefined), []);
});

// Plays back one answer per look; the last one repeats.
async function ask(options, answers, jobs = e2eFailed) {
  const said = []; let looks = 0; let pauses = 0;
  const code = await requireGreenCi({ commit: sha, repo: 'khanjer496-alt/Wafra', ...options }, {
    gh: (args) => {
      if (args[1] === 'view') return JSON.stringify({ jobs });
      const answer = answers[Math.min(looks++, answers.length - 1)];
      if (answer instanceof Error) throw answer;
      return JSON.stringify(answer);
    },
    pause: async () => { pauses++; },
    say: (line) => said.push(line),
    summary: (line) => said.push(line),
  });
  return { code, looks, pauses, said: said.join('\n') };
}

test('the last check waits for CI to finish, then follows its result', async () => {
  const passes = await ask({ waitMinutes: 45 }, [[running], [running], [run()]]);
  assert.equal(passes.code, 0);
  assert.equal(passes.pauses, 2);
  const fails = await ask({ waitMinutes: 45 }, [[running], [failed]]);
  assert.equal(fails.code, 1);
  assert.equal(fails.pauses, 1, 'a failure ends the wait at once');
  assert.match(fails.said, /::error [^\n]*e2e: "End-to-end" \(failure\)/);
  assert.match(fails.said, new RegExp(url));
});

test('the wait is bounded, and a run that never finishes is not a pass', async () => {
  const stuck = await ask({ waitMinutes: 45 }, [[running]]);
  assert.equal(stuck.code, 1);
  assert.equal(stuck.pauses, 90, 'two looks a minute');
  assert.match(stuck.said, /::error [^\n]*still running/i);
  const now = await ask({}, [[running]]);
  assert.equal(now.code, 1, 'without a wait it has to have passed already');
  assert.equal(now.pauses, 0);
});

test('the first check stops only a build that can no longer pass', async () => {
  const going = await ask({ allowRunning: true }, [[running]]);
  assert.equal(going.code, 0);
  assert.equal(going.pauses, 0);
  assert.equal((await ask({ allowRunning: true }, [[run()]])).code, 0);
  assert.equal((await ask({ allowRunning: true }, [[failed]])).code, 1);
});

test('no run at all is a refusal after a short grace, with the way to start one', async () => {
  // A run appears a few seconds after the push, so one empty answer is not final.
  const late = await ask({ allowRunning: true }, [[], [], [running]]);
  assert.equal(late.code, 0);
  const never = await ask({ waitMinutes: 45 }, [[]]);
  assert.equal(never.code, 1);
  assert.ok(never.pauses < 10, `waited ${never.pauses} times for a run that does not exist`);
  assert.match(never.said, /gh workflow run ci\.yml/);
  const pullRequest = await ask({ allowRunning: true }, [[run({ event: 'pull_request' })]]);
  assert.equal(pullRequest.code, 1);
  assert.match(pullRequest.said, /pull request/i);
});

test('an unanswered question is not a pass', async () => {
  const offline = new Error('HTTP 503');
  assert.equal((await ask({ allowRunning: true }, [offline, offline, [running]])).code, 0);
  const dead = await ask({ waitMinutes: 5 }, [offline]);
  assert.equal(dead.code, 1);
  assert.match(dead.said, /::error [^\n]*could not/i);
  assert.equal((await ask({ allowRunning: true }, [{ message: 'Bad credentials' }])).code, 1, 'an answer that is not a list');
});

test('the emergency override never waits, always warns, and says what it ignores', async () => {
  const bad = await ask({ override: true, waitMinutes: 45 }, [[failed]]);
  assert.equal(bad.code, 0);
  assert.equal(bad.pauses, 0);
  assert.match(bad.said, /::warning [^\n]*e2e: "End-to-end" \(failure\)/);
  assert.doesNotMatch(bad.said, /::error/);
  for (const answers of [[[running]], [[]], [new Error('HTTP 503')]]) {
    const other = await ask({ override: true, waitMinutes: 45 }, answers);
    assert.equal(other.code, 0);
    assert.equal(other.pauses, 0);
    assert.match(other.said, /::warning /);
  }
  const fine = await ask({ override: true }, [[run()]]);
  assert.equal(fine.code, 0);
  assert.doesNotMatch(fine.said, /::warning/, 'nothing was ignored');
});

test('a check name cannot write its own workflow command', async () => {
  const jobs = [{ name: 'e2e\n::set-output name=x::y', status: 'completed', conclusion: 'failure', steps: [] }];
  const result = await ask({}, [[failed]], jobs);
  assert.ok(result.said.split('\n').every((line) => !line.startsWith('::set-output')));
});

/* The workflows. Each step below runs its real shell with stand-ins for `gh` and `git`. */

function stage(t, { runs = [], jobs = e2eFailed, answer = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-ci-gate-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const put = (name, text, mode = 0o600) => fs.writeFileSync(path.join(dir, name), text, { mode });
  put('runs.json', JSON.stringify(runs));
  put('jobs.json', JSON.stringify({ jobs }));
  put('gh', `#!/bin/sh\n${answer ? '' : 'exit 1\n'}case "$1 $2" in
    "run list") cat "$STAGE/runs.json" ;;
    "run view") cat "$STAGE/jobs.json" ;;
    *) exit 9 ;;
  esac\n`, 0o700);
  // The iPhone jobs take the check from the revision the workflow came from.
  put('git', `#!/bin/sh\ncase "$*" in
    "show $GITHUB_SHA:"*) cat "$ROOT/\${2#*:}" ;;
    "rev-parse HEAD") echo "$SOURCE_COMMIT" ;;
    "fetch "*"$GITHUB_SHA") ;;
    *) exit 9 ;;
  esac\n`, 0o700);
  // Waiting is counted in looks, so a test only has to make the pauses short.
  put('no-waiting.cjs', 'const real = setTimeout; globalThis.setTimeout = (fn, ms, ...rest) => real(fn, 0, ...rest);\n');
  return (step, patch = {}) => {
    const summary = path.join(dir, 'summary.md');
    fs.rmSync(summary, { force: true });
    const result = spawnSync('bash', ['-eo', 'pipefail', '-c', step.run], {
      cwd: root, encoding: 'utf8', env: {
        PATH: dir + path.delimiter + path.dirname(process.execPath) + path.delimiter + process.env.PATH,
        NODE_OPTIONS: `--require=${path.join(dir, 'no-waiting.cjs')}`, STAGE: dir, ROOT: root, RUNNER_TEMP: dir,
        GITHUB_REPOSITORY: 'khanjer496-alt/Wafra', GITHUB_SHA: sha, SOURCE_COMMIT: sha, GITHUB_REF_NAME: 'release/1.0.1',
        GITHUB_STEP_SUMMARY: summary, SHIP_WITHOUT_PASSED_CHECKS: 'false', ...patch,
      },
    });
    return { status: result.status, out: result.stdout + result.stderr,
      summary: fs.existsSync(summary) ? fs.readFileSync(summary, 'utf8') : '' };
  };
}

const android = read('build-apk.yml');
const androidSteps = android.jobs.build.steps;
const OVERRIDE = 'emergency_ship_without_passed_checks';
const gates = androidSteps.filter((step) => step.run?.includes('scripts/ci/require-green-ci.cjs'));

test('every Play bundle is checked before the build and again before anything leaves the run', () => {
  assert.equal(gates.length, 2);
  const [first, last] = gates;
  for (const gate of gates) {
    assert.equal(gate.if, 'inputs.bundle && !inputs.corpus', 'the condition of the bundle build itself');
    assert.equal(gate.env.GH_TOKEN, '${{ github.token }}');
    assert.match(gate.run, /--commit "\$GITHUB_SHA"/);
    assert.ok(!gate['continue-on-error']);
  }
  assert.match(first.run, /--allow-running/);
  assert.doesNotMatch(last.run, /--allow-running/);
  const at = (match) => androidSteps.findIndex(match);
  assert.ok(androidSteps.indexOf(first) < at((step) => step.name === 'Install dependencies'));
  const leaves = [at((step) => step.name === 'Seal outputs for the public artifact store'),
    at((step) => /upload-artifact@/.test(step.uses || '')), at((step) => /submit --platform/.test(step.run || ''))];
  assert.ok(leaves.every((index) => index > androidSteps.indexOf(last)));
  assert.ok(androidSteps.indexOf(last) > at((step) => step.name === 'Verify production build flags in the packaged Play bundle and APK'));
  // The job has to outlive the wait it asks for.
  const wait = Number(last.run.match(/--wait-minutes (\d+)/)[1]);
  const limit = Function('inputs', `return (${String(android.jobs.build['timeout-minutes']).replace(/^\$\{\{|\}\}$/g, '')});`);
  assert.ok(limit({ bundle: true }) >= 60 + wait);
  assert.equal(limit({ bundle: false }), 60, 'a test APK keeps its limit');
});

test('a test APK is never held back, and a later one does not cancel a waiting bundle', () => {
  const applies = Function('inputs', `return Boolean(${gates[0].if});`);
  assert.equal(applies({ bundle: false, corpus: false }), false);
  assert.equal(applies({ bundle: false, corpus: true }), false);
  assert.equal(applies({ bundle: true, corpus: false }), true);
  const group = (inputs) => android.concurrency.group.replace(/\$\{\{(.+?)\}\}/g, (_, code) =>
    Function('github', 'inputs', `return (${code});`)({ workflow: 'w', ref: 'refs/heads/release/1.0.1' }, inputs));
  assert.notEqual(group({ bundle: true }), group({ bundle: false }));
  assert.equal(group({ bundle: true, submit_internal: true }), group({ bundle: false, submit_internal: true }));
});

test('the Play steps name the failed check and let nothing but a pass through', (t) => {
  const [first, last] = gates;
  const cases = [
    { runs: [run()], first: 0, last: 0 },
    { runs: [failed], first: 1, last: 1, says: /e2e: "End-to-end" \(failure\)/ },
    { runs: [run({ conclusion: 'cancelled' })], jobs: iosHung, first: 1, last: 1, says: /native-ios: "Verify host storage contracts" \(cancelled\)/ },
    { runs: [running], first: 0, last: 1, says: /still running/i },
    { runs: [run({ headSha: 'b'.repeat(40) })], first: 1, last: 1, says: /No CI run/ },
    { runs: [run({ event: 'pull_request' })], first: 1, last: 1, says: /pull request/i },
    { answer: false, first: 1, last: 1, says: /could not/i },
  ];
  for (const item of cases) {
    const go = stage(t, item);
    const before = go(first); const after = go(last);
    assert.equal(before.status, item.first, before.out);
    assert.equal(after.status, item.last, after.out);
    if (item.says) assert.match(after.out, item.says);
    if (item.last) assert.match(after.summary, /not/i, 'the reason is on the run page too');
  }
});

test('the emergency override is off by default, loud, and only for the bundle check', (t) => {
  const inputs = android.on.workflow_dispatch.inputs;
  assert.equal(inputs[OVERRIDE].type, 'boolean');
  assert.equal(inputs[OVERRIDE].default, false);
  assert.match(inputs[OVERRIDE].description, /^EMERGENCY ONLY/);
  const users = androidSteps.filter((step) => JSON.stringify(step).includes(OVERRIDE));
  assert.deepEqual(users, gates, 'no other step may read it');
  for (const gate of gates) {
    assert.equal(gate.env.SHIP_WITHOUT_PASSED_CHECKS, `\${{ inputs.${OVERRIDE} }}`);
    const go = stage(t, { runs: [failed] });
    const shipped = go(gate, { SHIP_WITHOUT_PASSED_CHECKS: 'true' });
    assert.equal(shipped.status, 0, shipped.out);
    assert.match(shipped.out, /::warning [^\n]*e2e: "End-to-end" \(failure\)/);
    assert.match(shipped.summary, /e2e/);
    for (const value of ['', 'false', '1', 'yes']) {
      assert.equal(go(gate, { SHIP_WITHOUT_PASSED_CHECKS: value }).status, 1, `"${value}" is not the override`);
    }
  }
});

const ios = read('ios-testflight.yml');
const iosGate = (job) => ios.jobs[job].steps.find((step) => step.run?.includes('require-green-ci.cjs'));

test('TestFlight waits for the exact commit too, and says which check failed', (t) => {
  const gate = iosGate('local-build');
  assert.equal(gate.name, 'Require successful exact-source CI before TestFlight submission');
  assert.equal(gate.if, 'inputs.submit');
  assert.equal(stage(t, { runs: [run()] })(gate).status, 0);
  const bad = stage(t, { runs: [failed] })(gate);
  assert.equal(bad.status, 1);
  assert.match(bad.out, /e2e: "End-to-end" \(failure\)/);
  assert.equal(stage(t, { runs: [run({ event: 'pull_request' })] })(gate).status, 1);
  assert.equal(stage(t, { runs: [running] })(gate).status, 1);
  // The app source may be older than this check; the check comes with the workflow.
  assert.equal(stage(t, { runs: [run({ headSha: 'c'.repeat(40) })] })(gate, { SOURCE_COMMIT: 'c'.repeat(40) }).status, 0);
  assert.ok(!JSON.stringify(ios).includes('SHIP_WITHOUT_PASSED_CHECKS'), 'the iPhone route never had a way around');
});

test('a hosted store build needs the same pass before it costs anything; an ad-hoc test build does not', (t) => {
  const steps = ios.jobs.build.steps;
  const gate = iosGate('build');
  assert.ok(gate, 'the hosted route makes store-signed builds too');
  const applies = Function('inputs', `return Boolean(${gate.if});`);
  for (const profile of ['production', 'production-candidate', 'history-beta']) {
    assert.equal(applies({ profile, submit_build_id: '' }), true, profile);
  }
  assert.equal(applies({ profile: 'preview', submit_build_id: '' }), false);
  assert.ok(steps.indexOf(gate) < steps.findIndex((step) => step.name === 'Install dependencies'));
  assert.equal(gate.env.GH_TOKEN, '${{ github.token }}');
  assert.equal(stage(t, { runs: [run()] })(gate).status, 0);
  assert.equal(stage(t, { runs: [failed] })(gate).status, 1);
  assert.equal(stage(t, { runs: [running] })(gate).status, 1);
});
