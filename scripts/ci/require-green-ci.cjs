#!/usr/bin/env node
'use strict';
// Did CI pass on this exact commit? Store builds ask before anything leaves the
// run (build-apk.yml, ios-testflight.yml): 1.0.2 went to Google Play from a
// commit whose end-to-end checks had failed, because nothing asked.
//
//   node scripts/ci/require-green-ci.cjs --commit <sha>                    passed already, or stop
//   node scripts/ci/require-green-ci.cjs --commit <sha> --wait-minutes 45  let a running CI finish first
//   node scripts/ci/require-green-ci.cjs --commit <sha> --allow-running    stop only if it can't pass any more
//
// Reads GitHub through `gh` (GH_TOKEN, actions: read). Anything it cannot read
// is not a pass. SHIP_WITHOUT_PASSED_CHECKS=true turns the refusal into a
// warning; only the emergency input of build-apk.yml sets it.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');

const PAUSE_SECONDS = 30;
// A run shows up a few seconds after the push. About two minutes of looking is
// enough for that, and for GitHub to answer again after a short failure.
const GRACE_LOOKS = 5;
// A pull request's run checks the commit merged into its base, not the commit.
const EXACT_EVENTS = ['push', 'workflow_dispatch'];
const BAD_ENDINGS = ['failure', 'cancelled', 'timed_out', 'startup_failure', 'action_required'];

function judge(runs, commit) {
  const ofCommit = runs.filter((run) => run.headSha === commit);
  const exact = ofCommit.filter((run) => EXACT_EVENTS.includes(run.event));
  const passed = exact.find((run) => run.status === 'completed' && run.conclusion === 'success');
  if (passed) return { state: 'passed', run: passed };
  const running = exact.find((run) => run.status !== 'completed');
  if (running) return { state: 'running', run: running };
  // `gh` lists the newest run first.
  if (exact.length > 0) return { state: 'failed', run: exact[0] };
  return { state: 'missing', pullRequestOnly: ofCommit.length > 0 };
}

/** The checks that failed, each with the step it stopped at: `e2e: "End-to-end" (failure)`. */
function failedChecks(jobs) {
  const bad = (item) => BAD_ENDINGS.includes(item.conclusion);
  const name = (item) => String(item.name).replace(/\s+/g, ' ');
  return (jobs ?? []).filter(bad).flatMap((job) => {
    const steps = (job.steps ?? []).filter(bad);
    return steps.length > 0
      ? steps.map((step) => `${name(job)}: "${name(step)}" (${step.conclusion})`)
      : [`${name(job)} (${job.conclusion})`];
  });
}

const run = (args) => execFileSync('gh', args, { encoding: 'utf8', timeout: 60_000, stdio: ['ignore', 'pipe', 'inherit'] });
const wait = (seconds) => new Promise((done) => { setTimeout(done, seconds * 1000); });
const addToSummary = (line) => {
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n\n`);
};
// What GitHub asks for inside a workflow command, so no text can end the line and start its own.
const escaped = (text) => text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');

async function requireGreenCi(
  { commit, repo, allowRunning = false, waitMinutes = 0, override = false },
  { gh = run, pause = wait, say = console.log, summary = addToSummary } = {},
) {
  const short = commit.slice(0, 8);
  const look = () => {
    try {
      const runs = JSON.parse(gh(['run', 'list', '--repo', repo, '--workflow', 'ci.yml', '--commit', commit,
        '--limit', '20', '--json', 'databaseId,headSha,event,status,conclusion,url']));
      return Array.isArray(runs) ? judge(runs, commit) : { state: 'unknown' };
    } catch {
      return { state: 'unknown' };
    }
  };
  const nameFailed = (id) => {
    try {
      return failedChecks(JSON.parse(gh(['run', 'view', String(id), '--repo', repo, '--json', 'jobs'])).jobs);
    } catch {
      return [];
    }
  };

  const lookLimit = Math.max(GRACE_LOOKS, 1 + (waitMinutes * 60) / PAUSE_SECONDS);
  let verdict = look();
  for (let looks = 1; !override && looks < lookLimit; looks++) {
    if (verdict.state === 'passed' || verdict.state === 'failed') break;
    if (verdict.state === 'running' && (allowRunning || waitMinutes === 0)) break;
    if (verdict.state === 'missing' && looks >= GRACE_LOOKS) break;
    if (looks === 1) say(`CI has not passed on ${short} yet (${verdict.state}). ${verdict.run?.url ?? ''} Waiting.`);
    await pause(PAUSE_SECONDS);
    verdict = look();
  }

  const link = verdict.run?.url;
  if (verdict.state === 'passed') {
    say(`CI passed on ${short}: ${link}`);
    return 0;
  }
  if (verdict.state === 'running' && allowRunning && !override) {
    say(`CI is still running on ${short}: ${link}. The build goes on; it is checked again before anything leaves this run.`);
    return 0;
  }

  let reason;
  if (verdict.state === 'failed') {
    const checks = nameFailed(verdict.run.databaseId);
    reason = `CI did not pass on ${short}. ${checks.length > 0 ? `Failed: ${checks.join('; ')}.` : `It ended as "${verdict.run.conclusion}".`} ${link}`;
  } else if (verdict.state === 'running') {
    reason = `CI is still running on ${short}. ${link}`;
  } else if (verdict.state === 'missing') {
    reason = `No CI run of ${short} was found.${verdict.pullRequestOnly
      ? " There is only a pull request's run, and that checks the merge result, not this commit." : ''}`
      + ' Start one with: gh workflow run ci.yml --ref <branch>';
  } else {
    reason = `GitHub could not tell whether CI passed on ${short}.`;
  }

  if (override) {
    say(`::warning title=This build goes on without passed checks::${escaped(`The emergency override is on. ${reason}`)}`);
    summary(`### ⚠️ Emergency override: this build did not wait for its checks\n\n${reason}`);
    return 0;
  }
  say(`::error title=CI has not passed on this commit::${escaped(`${reason} Nothing from this run may go to a store. Once CI is green, run this build again.`)}`);
  summary(`### CI has not passed on this commit\n\n${reason}\n\nNothing from this run may go to a store. Once CI is green, run this build again.`);
  return 1;
}

module.exports = { judge, failedChecks, requireGreenCi };

if (require.main === module) {
  const { parseArgs } = require('node:util');
  const { values } = parseArgs({ options: {
    commit: { type: 'string' }, 'wait-minutes': { type: 'string', default: '0' }, 'allow-running': { type: 'boolean', default: false },
  } });
  const waitMinutes = Number(values['wait-minutes']);
  if (!/^[0-9a-f]{40}$/.test(values.commit ?? '') || !process.env.GITHUB_REPOSITORY || !Number.isInteger(waitMinutes) || waitMinutes < 0) {
    console.error('Usage: require-green-ci.cjs --commit <40-character sha> [--wait-minutes <whole number>] [--allow-running], with GITHUB_REPOSITORY set.');
    process.exit(1);
  }
  requireGreenCi({
    commit: values.commit, repo: process.env.GITHUB_REPOSITORY, waitMinutes,
    allowRunning: values['allow-running'], override: process.env.SHIP_WITHOUT_PASSED_CHECKS === 'true',
  }).then((code) => { process.exitCode = code; }, (error) => { console.error(error); process.exitCode = 1; });
}
