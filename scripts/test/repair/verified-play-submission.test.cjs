'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const yaml = require('yaml');
const root = path.resolve(__dirname, '../../..');
const workflow = yaml.parse(fs.readFileSync(path.join(root, '.github/workflows/build-apk.yml'), 'utf8'));
const steps = workflow.jobs.build.steps;
const gate = steps.find(s => s.name === 'Require a verified release for Play internal testing');
const submit = steps.find(s => s.name === 'Submit verified AAB to Play internal testing');
const index = prefix => steps.findIndex(s => s.name?.startsWith(prefix));
const sha = 'a'.repeat(40);

test('internal submission is manual and never displaces a signed build or exposes its plaintext', () => {
  assert.deepEqual(Object.keys(workflow.on), ['workflow_dispatch']);
  assert.equal(workflow.on.workflow_dispatch.inputs.submit_internal.default, false);
  assert.match(workflow.concurrency['cancel-in-progress'], /!inputs.submit_internal/);
  assert.equal(gate.if, 'inputs.submit_internal');
  for (const flag of ['corpus','founder_unlock','auto_pro','format_library','capture_trace']) {
    assert.ok(gate.env.SAFE_BUNDLE.includes('!inputs.' + flag));
  }
  assert.match(gate.env.SAFE_BUNDLE, /inputs\.bundle &&/);
  const order = [steps.indexOf(gate), index('Check managed Play'), index('Configure release signing'),
    index('Verify production build flags'), index('Verify Play package'), index('Seal outputs'),
    index('Upload sealed artifact'), steps.indexOf(submit), index('Remove temporary submission files')];
  assert.ok(order.every((i,n) => i >= 0 && (!n || i > order[n-1])));
  assert.equal(steps[index('Check managed Play')].if, 'inputs.submit_internal');
  assert.equal(submit.if, 'inputs.submit_internal');
  assert.equal(steps.at(-1).if, 'always() && inputs.submit_internal');
  assert.equal(steps.filter(s => s.run?.includes('submit --platform android')).length, 1);
  assert.match(steps[index('Check managed Play')].run, /submissionCredentialAssigned/);
  assert.match(steps[index('Verify Play package')].run, /jarsigner -verify/);
  for (const s of steps.filter(s => s.if?.includes('inputs.submit_internal') && s.run)) {
    const syntax = spawnSync('bash', ['-n','-c',s.run], {encoding:'utf8'});
    assert.equal(syntax.status, 0, syntax.stderr);
  }
});

function setup(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(),'play-test-'));
  t.after(() => fs.rmSync(cwd, { force:true, recursive:true }));
  const env = { PATH:cwd + path.delimiter + process.env.PATH, RUNNER_TEMP:cwd, SAFE_BUNDLE:'true',
    GITHUB_EVENT_NAME:'workflow_dispatch', GITHUB_SHA:sha, GITHUB_RUN_ATTEMPT:'1', GITHUB_RUN_NUMBER:'400',
    GITHUB_REF:'refs/heads/release/1.0.1', GITHUB_REF_NAME:'release/1.0.1', GITHUB_REPOSITORY:'khanjer496-alt/Wafra',
    GITHUB_STEP_SUMMARY:path.join(cwd,'summary') };
  const put = (name, value, mode=0o600) => {
    const file = path.join(cwd,name);
    fs.mkdirSync(path.dirname(file), {recursive:true});
    fs.writeFileSync(file, value, {mode});
  };
  const profile = track => put('eas.json', JSON.stringify({submit:{production:{android:{track}}}}));
  profile('internal');
  put('git','#!/bin/sh\necho "$GITHUB_SHA"\n',0o700);
  put('gh','#!/bin/sh\ncat check.json\n',0o700);
  put('play-tools/node_modules/.bin/eas','#!/bin/sh\necho "$@" > called\n',0o700);
  const run = (step, patch={}) => spawnSync('bash',['-c',step.run],{cwd,env:{...env,...patch},encoding:'utf8'}).status;
  return {cwd,run,put,profile};
}

test('release gate demands checked source, exact successful push and a fresh version code', t => {
  const {run,put,profile} = setup(t);
  const check = (headSha, conclusion) => put('check.json',JSON.stringify([{headSha,status:'completed',conclusion}]));
  check('b'.repeat(40),'success');
  assert.notEqual(run(gate),0);
  check(sha,'failure');
  assert.notEqual(run(gate),0);
  check(sha,'success');
  assert.equal(run(gate),0);
  for (const p of [{GITHUB_REF:'refs/heads/feature'},{SAFE_BUNDLE:'false'},{GITHUB_RUN_ATTEMPT:'2'},
    {GITHUB_REPOSITORY:'other/fork'},{GITHUB_EVENT_NAME:'push'}]) assert.notEqual(run(gate,p),0);
  profile('production');
  assert.notEqual(run(gate),0);
});

test('the EAS client receives only the verified internal bundle for this exact run', t => {
  const {cwd,run,put,profile} = setup(t);
  const sha256 = createHash('sha256').update('verified').digest('hex');
  put('sealed/verification.json', JSON.stringify({versionCode:'400',sourceCommit:sha,
    files:[{label:'wafra-aab',source:'wafra.aab',sha256}]}));
  put('wafra-internal.aab','changed');
  assert.notEqual(run(submit),0);
  put('wafra-internal.aab','verified');
  assert.notEqual(run(submit,{GITHUB_SHA:'c'.repeat(40)}),0);
  assert.notEqual(run(submit,{GITHUB_RUN_NUMBER:'401'}),0);
  profile('production');
  assert.notEqual(run(submit),0);
  assert.equal(fs.existsSync(path.join(cwd,'called')),false);
  profile('internal');
  assert.equal(run(submit),0);
  assert.equal(fs.readFileSync(path.join(cwd,'called'),'utf8').trim(),
    'submit --platform android --profile production --path ' + path.join(cwd,'wafra-internal.aab') + ' --non-interactive --wait');
});
