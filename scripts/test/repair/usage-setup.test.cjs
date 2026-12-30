'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const usage = require('../build/usage-counts');
const { gate, profile } = require('../ios-journey/onboarding-extreme-navigation.test.cjs');

const first = new Date(2026, 2, 7, 23, 58).getTime();
const onDay = (n) => new Date(2026, 2, 7 + n, 12).getTime();
const today = usage.usageDay(first);
const restart = (state) => usage.normalizeUsageCountsStore(JSON.parse(JSON.stringify(state)));
const opened = () => usage.applyUsageDelta(undefined, usage.openedUsage(first, first));
const record = (state, event, payload, now = first) => {
  const delta = usage.funnelUsage(event, now, payload);
  return delta ? usage.applyUsageDelta(state, delta) : state;
};
const batch = 'a'.repeat(32);

test('the real gate reports only the first reach and foreground duration range of each step on the manual path', async () => {
  let store = opened();
  const h = await gate({ development: false, services: {
    trackGrowthEvent(event, payload) { store = record(store, event, payload); },
  } });
  await h.press('getStarted');
  await h.advance(12_000);
  await h.changeText('onboarding-name-input', 'Private Name');
  await h.press('continue');
  await h.tap('onboarding-goal-salary');
  await h.tap('onboarding-goal-bills');
  await h.press('continue');
  await h.press('back');
  await h.advance(62_000);
  await h.press('continue');
  await h.tap('onboarding-watch-dining');
  await h.tap('onboarding-watch-limit-quick-1');
  await h.tap('onboarding-watch-continue');
  await h.press('notNow');
  await h.press('addByHand');
  await h.press('continue');
  await h.press('oneLastThing');
  assert.equal(store.activity[today].setup_complete, undefined);
  await h.tap('onboarding-paywall-free');
  assert.equal(h.durable.onboarded, true);
  h.unmount();
  const totals = store.activity[today];
  for (const key of ['start', 'name', 'goals', 'watch', 'reminders', 'privacy', 'result', 'preview', 'paywall', 'complete',
    'goal_salary', 'goal_bills', 'budget_set', 'reminders_skipped', 'manual', 'name_lt30s', 'goals_lt10s']) {
    assert.equal(totals['setup_' + key], 1, key);
  }
  assert.equal(totals.setup_goals_gte60s, undefined);
  assert.equal(totals.setup_auto_start, undefined);
  assert.equal(totals.onboarding_focus_selected, 2, 'legacy raw actions stay separate');
  const sent = usage.stageProgress(store, today, batch, '1.0.6').pendingProgress;
  assert.equal(sent.activity.setup_complete, 1);
  for (const key of ['open', 'setup', 'name', 'goals', 'watch', 'reminders', 'privacy', 'result', 'preview',
    'paywall', 'complete', 'manual']) assert.equal(sent.activity['cohort_' + key], 1, key);
  assert.equal(sent.activity.cohort_auto, undefined);
  assert.equal(totals.cohort_budget, 1);
  assert.equal(sent.activity.cohort_budget, undefined);
  assert.doesNotMatch(JSON.stringify(sent), /Private Name|dining|amount|limit|goalIds|elapsed|duration|"seen"|observedFirstDay|cohortDay|activeWeek|firstDayOpen/);
});

test('choice, permission and duration counters deduplicate retries across durable loads', () => {
  let state = record(opened(), 'onboarding_started');
  state = record(state, 'setup_screen', { screen: 'reminders' });
  state = record(state, 'setup_reminder_choice', { reminders: 'denied' });
  state = record(state, 'setup_duration', { screen: 'reminders', duration: 'gte60s' });
  state = record(state, 'capture_setup_started');
  state = record(state, 'capture_permission_denied');
  state = record(state, 'capture_setup_failed');
  state = record(state, 'setup_auto_ready');
  state = record(state, 'onboarding_completed', { platform: 'android' });
  state = usage.stageProgress(state, today, batch, '1.0.6');
  const sent = state.pendingProgress.activity;
  for (const key of ['setup_reminders_denied', 'setup_reminders_gte60s', 'setup_auto_start', 'setup_auto_denied',
    'setup_auto_failed', 'setup_auto_ready', 'setup_complete']) assert.equal(sent[key], 1, key);
  state = restart(usage.finishProgress(state, batch));
  for (const [event, payload] of [
    ['setup_screen', { screen: 'reminders' }], ['setup_reminder_choice', { reminders: 'allowed' }],
    ['setup_duration', { screen: 'reminders', duration: 'lt10s' }], ['capture_setup_started'],
    ['capture_setup_failed'], ['onboarding_completed', { platform: 'android' }],
  ]) state = record(state, event, payload, onDay(1));
  assert.deepEqual(state.activity[usage.usageDay(onDay(1))], {
    capture_setup_started: 1, capture_setup_failed: 1, onboarding_completed: 1,
  });
});

test('Shortcuts can complete automatically or manually outside of the gate', () => {
  for (const outcome of ['automatic', 'manual']) {
    const state = record(record(opened(), 'onboarding_started'), 'onboarding_completed', { platform: 'ios', outcome });
    const counts = state.activity[today];
    assert.equal(counts.setup_complete, 1);
    assert.equal(counts.setup_auto_ready, outcome === 'automatic' ? 1 : undefined);
    assert.equal(counts.setup_manual, outcome === 'manual' ? 1 : undefined);
    assert.equal(counts.cohort_auto, outcome === 'automatic' ? 1 : undefined);
    assert.equal(counts.cohort_manual, outcome === 'manual' ? 1 : undefined);
  }
});

test('returning to the gate after revocation clears Android notification readiness', async () => {
  const steps = [];
  const listeners = new Set();
  const options = {
    platform: 'android', profile: profile('capture'), notificationAccess: true,
    ledger: { androidCaptureSources: { sms: false, notifications: true } },
    services: { trackGrowthEvent(event) { steps.push(event); } },
    appState: { currentState: 'active', addEventListener: (_, listener) => {
      listeners.add(listener);
      return { remove() { listeners.delete(listener); } };
    } },
  };
  const h = await gate(options);
  assert.ok(h.byTestID('onboarding-capture-continue'));
  listeners.forEach(listener => listener('background'));
  options.notificationAccess = false;
  listeners.forEach(listener => listener('active'));
  await h.flush();
  assert.equal(h.byTestID('onboarding-capture-continue'), undefined);
  assert.equal(steps.includes('capture_setup_failed'), true);
  assert.equal(steps.includes('setup_auto_ready'), false);
  h.unmount();
});

test('only exact returns after an observed first day count, across calendar changes and delayed opens', () => {
  let state = opened();
  for (const n of [1, 2, 3, 6, 7, 8, 29, 30, 31]) {
    const now = onDay(n);
    const delta = usage.openedUsage(first, now);
    state = usage.applyUsageDelta(restart(state), delta);
    const row = state.activity[usage.usageDay(now)];
    const keys = Object.keys(row).filter((key) => key.startsWith('return_'));
    assert.deepEqual(keys, [1, 3, 7, 30].includes(n) ? ['return_d' + n] : []);
    assert.deepEqual(Object.keys(row).filter((key) => key.startsWith('cohort_')),
      [1, 3, 7, 30].includes(n) ? ['cohort_d' + n] : []);
    assert.equal(usage.applyUsageDelta(state, delta), state);
    assert.equal(usage.applyUsageDelta(undefined, delta).activity[usage.usageDay(now)]['return_d' + n], undefined);
  }
  const reset = usage.clearedUsageCounts(state);
  assert.equal(reset.observedFirstDay, undefined);
  assert.equal(reset.cohortDay, undefined);
  assert.equal(reset.seen, undefined);
});

test('travel from Dubai to London keeps the original local date for both return counters and install age', () => {
  const timezone = process.env.TZ;
  try {
    process.env.TZ = 'Asia/Dubai';
    const at = Date.parse('2026-12-20T00:10:00+04:00');
    let state = usage.applyUsageDelta(undefined, usage.openedUsage(at, at));
    assert.equal(state.cohortDay, '2026-12-20');
    process.env.TZ = 'Europe/London';
    for (const [offset, age] of [[1, 'd1'], [2, 'd2_7'], [3, 'd2_7'], [7, 'd2_7'], [30, 'd8_30']]) {
      const now = Date.UTC(2026, 11, 20 + offset, 12);
      const day = usage.usageDay(now);
      state = usage.applyUsageDelta(restart(state), usage.openedUsage(at, now));
      const row = state.activity[day];
      assert.equal(row.installAge, age);
      const returns = Object.keys(row).filter((key) => /^(return|cohort)_d/.test(key)).sort();
      assert.deepEqual(returns, offset === 2 ? [] : ['cohort_d' + offset, 'return_d' + offset]);
      const sent = usage.stageProgress(state, day, batch, '1.0.7').pendingProgress;
      assert.ok(usage.validateUsageReport({ v: 1, site: 'wafra', platform: 'android', version: '1.0.7', days: [sent] }));
    }
  } finally {
    if (timezone === undefined) delete process.env.TZ;
    else process.env.TZ = timezone;
  }
});

test('day-zero reach works in either startup order and survives a staged open and restart', () => {
  const start = usage.funnelUsage('onboarding_started', first);
  let early = usage.applyUsageDelta(undefined, start);
  early = record(early, 'setup_screen', { screen: 'name' });
  assert.equal(usage.hasProgress(early, today), false);
  early = usage.applyUsageDelta(restart(early), usage.openedUsage(first, first));
  const initial = usage.stageProgress(early, today, batch, '1.0.7').pendingProgress;
  assert.equal(initial.activity.cohort_open, 1);
  assert.equal(initial.activity.cohort_setup, 1);
  assert.equal(initial.activity.cohort_name, 1);

  let late = usage.stageProgress(opened(), today, batch, '1.0.7');
  late = usage.applyUsageDelta(restart(late), start);
  late = record(late, 'setup_screen', { screen: 'name' });
  late = record(late, 'setup_screen', { screen: 'name' });
  late = usage.stageProgress(restart(usage.finishProgress(late, batch)), today, 'b'.repeat(32), '1.0.7');
  assert.equal(late.pendingProgress.continuation, true);
  assert.deepEqual(late.pendingProgress.activity, {
    onboarding_started: 1, setup_start: 1, setup_name: 1, cohort_setup: 1, cohort_name: 1,
  });
  late = restart(usage.finishProgress(late, 'b'.repeat(32)));
  late = record(late, 'onboarding_started');
  late = record(late, 'setup_screen', { screen: 'name' });
  late = record(late, 'onboarding_completed', { platform: 'ios', outcome: 'manual' });
  assert.deepEqual(late.activity[today], {
    onboarding_completed: 1, setup_complete: 1, setup_manual: 1, cohort_complete: 1, cohort_manual: 1,
  });
});

test('later dates, old installs and unknown start times never enter the new day-zero population', () => {
  const next = onDay(1), tomorrow = usage.usageDay(next);
  const openNext = usage.openedUsage(first, next);
  const delayed = record(record(opened(), 'onboarding_started'), 'onboarding_completed', {}, next);
  assert.equal(delayed.activity[tomorrow].setup_complete, 1);
  assert.equal(delayed.activity[tomorrow].cohort_complete, undefined);
  const lateStart = record(opened(), 'onboarding_started', {}, next);
  assert.equal(lateStart.activity[tomorrow].cohort_setup, undefined);
  const lateBudget = usage.applyUsageDelta(usage.applyUsageDelta(lateStart, openNext), usage.budgetUsage(true, next));
  const lateTransaction = usage.applyUsageDelta(lateBudget, usage.transactionsUsage([{ source: 'manual' }], next));
  assert.equal(lateTransaction.activity[tomorrow].first_transaction, 1);
  assert.equal(lateTransaction.activity[tomorrow].cohort_transaction, undefined);
  assert.equal(lateTransaction.activity[tomorrow].cohort_budget, undefined);

  for (const at of [undefined, NaN, 0, first + 1, onDay(-1)]) {
    const old = usage.applyUsageDelta(undefined, usage.openedUsage(at, first));
    const setup = record(record(old, 'onboarding_started'), 'onboarding_completed');
    assert.equal(Object.keys(setup.activity[today]).some((key) => key.startsWith('cohort_')), false);
    assert.equal(usage.applyUsageDelta(restart(setup), openNext).activity[tomorrow].cohort_d1, undefined);
  }
  const upgraded = { ...usage.emptyUsageCountsStore(), observedFirstDay: true, onboardingStarted: true, seen: { setup_start: true } };
  const legacy = usage.applyUsageDelta(restart(upgraded), openNext);
  assert.equal(legacy.activity[tomorrow].return_d1, 1);
  assert.equal(legacy.activity[tomorrow].cohort_d1, undefined);
  assert.equal(usage.applyUsageDelta(restart(upgraded), usage.openedUsage(first, first)).activity[today].cohort_open, undefined);
});

test('first-day ledger activity before startup stays local until the day ends', () => {
  let state = usage.applyUsageDelta(undefined, { day: today, events: [{ metric: 'autoAdded', market: 'AE', path: 'android-sms' }] });
  state = usage.applyUsageDelta(state, usage.budgetUsage(true, first));
  state = usage.applyUsageDelta(state, usage.openedUsage(first, first));
  state = usage.applyUsageDelta(state, usage.budgetUsage(true, first));
  state = usage.stageProgress(restart(state), today, batch, '1.0.7');
  assert.deepEqual(state.pendingProgress.activity, { opened: 1, installAge: 'd0', cohort_open: 1, weekly_active: 1 });
  state = usage.stampUsageAttempt(usage.finishProgress(state, batch), onDay(1), { [today]: 'c'.repeat(32) });
  const daily = usage.buildUsageReport(restart(state), [today], 'android', '1.0.7');
  assert.deepEqual(daily.days[0].activity, { budgets_created: 2, cohort_budget: 1, cohort_transaction: 1, cohort_capture: 1 });
  assert.equal(daily.days[0].continuation, true);
  assert.doesNotMatch(JSON.stringify(daily), /activeWeek|cohortDay|firstDayOpen|observedFirstDay|seen/);
});

test('weekly activity uses local Monday boundaries, including across New Year, revocation and clock rollback', () => {
  const at = (n) => new Date(2026, 11, 28 + n, 0, 1).getTime();
  let state = usage.emptyUsageCountsStore();
  for (const [offset, active] of [[0, true], [1, false], [4, false], [6, false], [7, true], [8, false], [5, false], [13, false], [14, true]]) {
    const day = usage.usageDay(at(offset));
    const delta = usage.openedUsage(first, at(offset));
    state = usage.applyUsageDelta(restart(state), delta);
    assert.equal(state.activity[day].weekly_active, active ? 1 : undefined, day);
    state = usage.stageProgress(state, day, batch, '1.0.7');
    assert.equal(usage.applyUsageDelta(restart(state), delta).activity[day], undefined);
    state = usage.finishProgress(state, batch);
    if (offset === 0) state = usage.clearedUsageCounts(state);
  }
  const cleared = usage.clearedUsageCounts(opened());
  assert.deepEqual(cleared, { ...usage.emptyUsageCountsStore(), activeWeek: '2026-03-02' });
  const resumed = usage.applyUsageDelta(restart(cleared), usage.openedUsage(first, first));
  assert.equal(resumed.activity[today].weekly_active, undefined);
  assert.equal(resumed.activity[today].cohort_open, undefined);
  assert.equal(usage.applyUsageDelta(resumed, usage.openedUsage(first, onDay(1))).activity[usage.usageDay(onDay(1))].cohort_d1, undefined);
});

test('new counters cannot be injected and the report gate rejects invalid counts or detached opens', () => {
  const state = opened();
  assert.equal(usage.applyUsageDelta(state, { day: today, events: [], activity: {
    weekly_active: 1, cohort_setup: 1, cohort_complete: 1, cohort_capture: 1, cohort_d1: 1,
  } }), state);
  for (const activity of [
    { weekly_active: 1 }, { opened: 1, installAge: 'd0', weekly_active: 2 },
    { cohort_open: 1 }, { cohort_open: 1, opened: 1, installAge: 'd1' }, { cohort_d1: 1 },
    { opened: 1, installAge: 'd2_7', cohort_d1: 1 },
    { opened: 1, installAge: 'd1', cohort_d1: 1, cohort_d7: 1 }, { cohort_complete: 2 }, { cohort_budget: 3 },
  ]) {
    assert.equal(usage.validateUsageReport({ v: 1, site: 'wafra', platform: 'android', version: '1.0.7',
      days: [{ day: today, batch, rows: [], activity }] }), null);
  }
  const bad = restart({ ...state, cohortDay: 'user-entered-value', activeWeek: today });
  assert.equal(bad.cohortDay, undefined);
  assert.equal(bad.activeWeek, undefined);
});

test('first capture and transaction cover new installs once and wait for a finished day', () => {
  const captured = { day: today, events: [{ metric: 'autoAdded', market: 'AE', path: 'android-sms' }] };
  const store = usage.applyUsageDelta(opened(), captured);
  const staged = usage.stageProgress(store, today, batch, '1.0.6');
  assert.deepEqual(staged.activity[today], { first_capture: 1, first_transaction: 1, cohort_capture: 1, cohort_transaction: 1 });
  assert.equal(staged.pendingProgress.activity.first_capture, undefined);
  const next = usage.usageDay(onDay(1));
  const repeated = usage.applyUsageDelta(restart(store), { ...captured, day: next });
  assert.equal(repeated.activity[next], undefined);
  const legacy = usage.applyUsageDelta(undefined, captured);
  assert.equal(legacy.activity[today], undefined);
  for (const delta of [
    usage.transactionsUsage([{ source: 'manual' }], first),
    usage.statementsUsage([{ name: 'private.pdf', rows: 2 }], first),
  ]) {
    const added = usage.applyUsageDelta(opened(), delta);
    assert.equal(added.activity[today].first_transaction, 1);
    assert.equal(added.activity[today].cohort_transaction, 1);
    assert.equal(added.activity[today].first_capture, undefined);
  }
});

test('setup counters reject free text and unknown values, respect consent, and skip previously started legacy journeys', () => {
  let state = record(opened(), 'onboarding_started');
  state = record(state, 'onboarding_focus_selected', { goals: ['bills', 'salary', 'private', 'constructor'], amount: 'secret' });
  state = record(state, 'setup_screen', { screen: 'private' });
  state = record(state, 'setup_duration', { screen: 'goals', duration: 'secret' });
  state = record(state, 'setup_reminder_choice', { reminders: 'constructor' });
  state = usage.applyUsageDelta(state, { day: today, events: [], activity: { tx_forged: 1 } });
  assert.deepEqual(state.activity[today], {
    opened: 1, installAge: 'd0', onboarding_started: 1, setup_start: 1, onboarding_focus_selected: 1,
    weekly_active: 1, cohort_open: 1, cohort_setup: 1,
    setup_goal_salary: 1, setup_goal_bills: 1,
  });
  assert.equal(usage.validateUsageReport({ v: 1, site: 'wafra', platform: 'ios', version: '1.0.6',
    days: [{ day: today, batch, rows: [], activity: { setup_start: 2 } }] }), null);
  assert.doesNotMatch(JSON.stringify(restart({ ...state, seen: { ...state.seen, secret: true } })), /private|constructor|secret/);
  const legacy = record({ ...opened(), onboardingStarted: true }, 'onboarding_started');
  assert.equal(record(legacy, 'onboarding_completed').activity[today].setup_complete, undefined);
  for (const values of [{ privateMode: true }, { shareUsageCounts: false }, { hydrated: false }]) {
    assert.equal(usage.recordedUsage({ hydrated: true, ...values }, usage.funnelUsage('onboarding_started', first)), null);
  }
});

test('a release simulator cannot record starts, trigger live email alerts or send an already staged report', async () => {
  const device = require('../build/stub-expo-device');
  const report = { v: 1, site: 'wafra', platform: 'ios', version: '1.0.6',
    days: [usage.stageProgress(opened(), today, batch, '1.0.6').pendingProgress] };
  assert.ok(usage.validateUsageReport(report));
  const previous = device.isDevice;
  try {
    device.isDevice = false;
    assert.equal(usage.usageCountsBuild(), false);
    assert.equal(usage.recordedUsage({ hydrated: true }, usage.openedUsage(first, first)), null);
    let calls = 0;
    assert.equal(await usage.sendUsageReport('https://example.invalid', report, {
      fetch: async () => { calls++; return { ok: true }; },
    }), 'failed');
    assert.equal(calls, 0);
  } finally {
    device.isDevice = previous;
  }
});
