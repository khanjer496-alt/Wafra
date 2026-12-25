'use strict';
// Nothing told anyone when the relay stopped answering. The scheduled check has
// to notice that, survive one lost request, and stay small enough to run daily.
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const yaml = require('yaml');

const root = path.resolve(__dirname, '../../..');
const source = fs.readFileSync(path.join(root, '.github/workflows/relay-uptime.yml'), 'utf8');
const workflow = yaml.parse(source);
const [step] = workflow.jobs.health.steps;

test('it runs at most four times a day and holds nothing worth stealing', () => {
  const runs = workflow.on.schedule.reduce((sum, { cron }) => {
    const [minute, hour, ...days] = cron.split(' ');
    assert.match(minute, /^[1-5]?\d$/, 'once an hour at most');
    assert.notEqual(minute, '0', 'GitHub drops runs at the full hour first');
    assert.match(hour, /^\d+(,\d+)*$/);
    assert.deepEqual(days, ['*', '*', '*']);
    return sum + hour.split(',').length;
  }, 0);
  assert.equal(runs, 4);
  assert.deepEqual(workflow.permissions, {});
  assert.ok(!/secrets\.|upload-artifact|\buses:/.test(source));
  assert.equal(workflow.jobs.health.steps.length, 1);
  assert.ok(workflow.jobs.health['timeout-minutes'] <= 3);
  assert.match(source, /default branch/);
});

test('it asks the relay the apps are built with', () => {
  const [, fallback] = /^\$\{\{ vars\.WAFRA_RELAY_URL \|\| '([^']+)' \}\}$/.exec(step.env.RELAY_URL);
  const { production } = JSON.parse(fs.readFileSync(path.join(root, 'eas.json'), 'utf8')).build;
  assert.equal(fallback, production.env.EXPO_PUBLIC_WAFRA_RELAY_URL);
  const android = yaml.parse(fs.readFileSync(path.join(root, '.github/workflows/build-apk.yml'), 'utf8'));
  assert.equal(step.env.RELAY_URL, android.jobs.build.env.EXPO_PUBLIC_WAFRA_RELAY_URL);
});

const OK = '{"ok":true}\n200';

/** Runs the step's own shell. Each answer is one request; null is no connection. */
function ask(t, answers) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wafra-uptime-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  answers.forEach((answer, index) => fs.writeFileSync(path.join(dir, `answer-${index + 1}`), answer ?? ''));
  const stub = (name, text) => fs.writeFileSync(path.join(dir, name), `#!/bin/bash\n${text}\n`, { mode: 0o700 });
  stub('sleep', `echo "$1" >> "${dir}/waits"`);
  stub('curl', `echo "$*" >> "${dir}/calls"; n=$(wc -l < "${dir}/calls" | tr -d ' ')
[ -s "${dir}/answer-$n" ] || { echo "curl: (28) Operation timed out" >&2; printf '\\n000'; exit 28; }
cat "${dir}/answer-$n"`);
  const result = spawnSync('bash', ['-e', '-c', step.run], { encoding: 'utf8',
    env: { PATH: dir + path.delimiter + process.env.PATH, RELAY_URL: 'https://relay.example/' } });
  const lines = (name) => (fs.existsSync(path.join(dir, name)) ? fs.readFileSync(path.join(dir, name), 'utf8').trim().split('\n') : []);
  return { status: result.status, out: result.stdout + result.stderr, calls: lines('calls'), waits: lines('waits').map(Number) };
}

test('a healthy relay passes at once, on the health address', (t) => {
  const run = ask(t, [OK]);
  assert.equal(run.status, 0, run.out);
  assert.equal(run.calls.length, 1);
  assert.match(run.calls[0], / https:\/\/relay\.example\/v1\/health$/);
  assert.deepEqual(run.waits, []);
});

test('one lost request or a short restart is not an outage', (t) => {
  assert.equal(ask(t, [null, OK]).status, 0);
  assert.equal(ask(t, [null, '{"error":"rate_limited"}\n429', '<h1>Error 1101</h1>\n500', OK]).status, 0);
});

test('a relay that stays down fails loudly, in under a minute', (t) => {
  for (const answer of [null, '{"ok":false,"error":"schema_drift"}\n503', '<html>Sign in</html>\n200', '{"ok":true}\n500']) {
    const run = ask(t, Array(10).fill(answer));
    assert.equal(run.status, 1, run.out);
    assert.match(run.out, /^::error title=The relay is not healthy::/m);
    assert.ok(run.calls.length >= 3, 'tries again before it fails');
    const each = Number(/(?:^| )(?:-m|--max-time) (\d+)/.exec(run.calls[0])[1]);
    assert.ok(run.calls.length * each + run.waits.reduce((sum, wait) => sum + wait, 0) < 60);
  }
  // An answer cannot start a workflow command of its own.
  const hostile = ask(t, Array(10).fill('::error::spoof\n::stop-commands::x\n200'));
  assert.doesNotMatch(hostile.out, /^::error::spoof|^::stop-commands/m);
});
