'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const usage = require('../build/usage-counts.js');
const now = new Date(2026, 11, 18, 12).getTime();
const day = usage.usageDay(now);
const first = 'a'.repeat(32), second = 'b'.repeat(32), third = 'c'.repeat(32);
const add = (s, activity) => usage.applyUsageDelta(s, { day, activity, events: [] });

for (const platform of ['android', 'ios']) {
  test(platform + ' sends an open during onboarding, keeps concurrent results and leaves bank totals for tomorrow', async () => {
    let state = usage.applyUsageDelta(undefined, usage.openedUsage(now, now, false));
    state = add(state, { onboarding_started: 1, paywall_onboarding: 1, prices_both: 1, checkout_weekly: 1,
      tx_manual: 3, merchant: 'NO', purchaseToken: 'NO' });
    state = usage.applyUsageDelta(state, { day, events: [{ metric: 'review', market: 'AE', path: platform === 'ios' ? 'ios-live' : 'android-sms' }] });
    assert.equal(usage.hasProgress(state, day), true);
    state = usage.stageProgress(state, day, first, '1.0.3');
    const send = (reportDay) => usage.validateUsageReport({ v: 1, site: 'wafra', platform, version: '1.0.3', days: [reportDay] });
    const report = send(state.pendingProgress);
    assert.deepEqual(report.days[0], { day, rows: [], batch: first, activity: {
      opened: 1, installAge: 'd0', checkout_coverage: 1, onboarding_started: 1, paywall_onboarding: 1, prices_both: 1, checkout_weekly: 1,
      weekly_active: 1, cohort_open: 1,
    } });
    assert.equal(JSON.stringify(report).includes('NO'), false);
    // A lost response, another action and a process restart must preserve the original batch.
    const requests = [];
    const transport = async (_, init) => {
      assert.equal(init.credentials, 'omit');
      requests.push(init.body);
      return { ok: requests.length > 1, status: requests.length > 1 ? 202 : 503 };
    };
    assert.equal(await usage.sendUsageReport('https://example.invalid', report, { fetch: transport }), 'failed');
    state = usage.normalizeUsageCountsStore(JSON.parse(JSON.stringify(add(state, { checkout_purchased: 1, restore_started: 1, restore_active: 1 }))));
    assert.equal(state.pendingProgress.version, '1.0.3');
    assert.equal(usage.stageProgress(state, day, second, '1.0.3'), state);
    assert.equal(await usage.sendUsageReport('https://example.invalid', send(state.pendingProgress), { fetch: transport }), 'sent');
    assert.equal(requests[0], requests[1]);
    assert.equal(usage.applyUsageDelta(state, usage.openedUsage(now, now, false)), state);
    state = usage.stageProgress(usage.finishProgress(state, first), day, second, '1.0.3');
    assert.equal(usage.finishProgress(state, first), state);
    assert.deepEqual(send(state.pendingProgress).days[0], { day, rows: [], batch: second, continuation: true,
      activity: { checkout_purchased: 1, restore_started: 1, restore_active: 1 } });
    state = usage.finishProgress(state, second);
    assert.equal(usage.hasProgress(state, day), false);
    assert.deepEqual(usage.dueUsageDays(state, now), []);
    state = usage.stampUsageAttempt(state, now + 86400000, { [day]: third });
    const daily = usage.buildUsageReport(state, [day], platform, '1.0.3').days[0];
    assert.deepEqual(daily.activity, { tx_manual: 3, first_transaction: 1, cohort_transaction: 1 });
    assert.equal(daily.continuation, true);
    assert.equal(daily.rows[0].review, 1);
    assert.equal(send({ ...report.days[0], continuation: true }), null);
    assert.equal(usage.progressExpired(day, now + 8 * 86400000), true);
  });
}

test('after-trial counts follow the open once a day and obey the existing privacy gates', () => {
  const delta = usage.openedUsage(now - 4 * 86400000, now, true);
  const original = usage.applyUsageDelta(undefined, delta);
  assert.equal(original.activity[day].open_after_trial, 1);
  assert.equal(usage.applyUsageDelta(original, delta), original);
  for (const overrides of [{ privateMode: true }, { shareUsageCounts: false }, { hydrated: false }]) {
    assert.equal(usage.recordedUsage({ hydrated: true, ...overrides }, delta), null);
  }
  const staged = usage.stageProgress(original, day, first, '1.0.3');
  assert.equal(usage.finishProgress(usage.emptyUsageCountsStore(), first).pendingProgress, undefined);
  assert.equal(usage.stageProgress(staged, day, 'bad id', '1.0.3'), staged);
});

test('opting back in drops every pending id without counting another open', () => {
  const delta = usage.openedUsage(now, now, false);
  const staged = usage.stageProgress(usage.applyUsageDelta(undefined, delta), day, first, '1.0.3');
  const cleared = usage.normalizeUsageCountsStore(usage.clearedUsageCounts(staged));
  assert.deepEqual(cleared, { ...usage.emptyUsageCountsStore(), openedDays: { [day]: true }, activeWeek: '2026-12-14' });
  assert.equal(usage.applyUsageDelta(cleared, delta), cleared);
  assert.equal(usage.stageProgress(add(cleared, { paywall_sheet: 1 }), day, second, '1.0.4').pendingProgress.continuation, true);
  assert.equal(usage.validateUsageReport({ v: 1, platform: 'android', version: '1.0.3', site: 'wafra',
    days: [{ day, batch: first, rows: [], activity: { checkout_coverage: 1 } }] }), null);
});

test('revocation aborts an outstanding request', async () => {
  const staged = usage.stageProgress(usage.applyUsageDelta(undefined, usage.openedUsage(now, now, false)), day, first, '1.0.3');
  let aborted = false;
  const request = usage.sendUsageReport('https://example.invalid',
    { v: 1, platform: 'ios', version: '1.0.3', site: 'wafra', days: [staged.pendingProgress] },
    { fetch: (_, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => { aborted = true; reject(new Error('stopped')); })) });
  usage.abortUsageUploads();
  assert.equal(await request, 'failed');
  assert.equal(aborted, true);
});
