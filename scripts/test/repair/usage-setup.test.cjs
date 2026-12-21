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
  assert.doesNotMatch(JSON.stringify(sent), /Private Name|dining|amount|limit|goalIds|elapsed|duration|"seen"|observedFirstDay/);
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
    assert.equal(usage.applyUsageDelta(state, delta), state);
    assert.equal(usage.applyUsageDelta(undefined, delta).activity[usage.usageDay(now)]['return_d' + n], undefined);
  }
  const reset = usage.clearedUsageCounts(state);
  assert.equal(reset.observedFirstDay, undefined);
  assert.equal(reset.seen, undefined);
});

test('first capture and transaction cover new installs once and wait for a finished day', () => {
  const captured = { day: today, events: [{ metric: 'autoAdded', market: 'AE', path: 'android-sms' }] };
  const store = usage.applyUsageDelta(opened(), captured);
  const staged = usage.stageProgress(store, today, batch, '1.0.6');
  assert.deepEqual(staged.activity[today], { first_capture: 1, first_transaction: 1 });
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
