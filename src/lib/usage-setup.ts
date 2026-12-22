import type { GrowthEventPayload } from '@/lib/growth-funnel';
import type { GoalId } from '@/lib/types';

// Screens reached, alternative paths and outcomes are independent measures.
// Only the first visit to a screen contributes a duration bucket.
const SCREENS = ['welcome', 'name', 'goals', 'watch', 'reminders', 'capture', 'result', 'preview', 'paywall'] as const;
const DURATIONS = ['lt10s', 'lt30s', 'lt60s', 'gte60s'] as const;
export type SetupScreen = (typeof SCREENS)[number];
export type SetupDuration = (typeof DURATIONS)[number];

const screens = {
  welcome: 'setup_start', name: 'setup_name', goals: 'setup_goals', watch: 'setup_watch',
  reminders: 'setup_reminders', capture: 'setup_privacy', result: 'setup_result',
  preview: 'setup_preview', paywall: 'setup_paywall',
} as const satisfies Record<SetupScreen, string>;
const goals = {
  salary: 'setup_goal_salary', bills: 'setup_goal_bills', subscriptions: 'setup_goal_subscriptions',
  'spend-less': 'setup_goal_spend_less', 'cash-cards': 'setup_goal_cash_cards',
} as const satisfies Record<GoalId, string>;
const reminders = {
  allowed: 'setup_reminders_allowed', denied: 'setup_reminders_denied', skipped: 'setup_reminders_skipped',
} as const;

const timing = (screen: SetupScreen, duration: SetupDuration) => `setup_${screen}_${duration}` as const;
export const SETUP_COUNTERS = [
  ...Object.values(screens), ...Object.values(goals), ...Object.values(reminders),
  'setup_budget_set', 'setup_auto_start', 'setup_auto_ready', 'setup_auto_denied',
  'setup_auto_failed', 'setup_manual', 'setup_complete',
  ...SCREENS.flatMap((screen) => DURATIONS.map((duration) => timing(screen, duration))),
] as const;
export const RETURN_COUNTERS = ['return_d1', 'return_d3', 'return_d7', 'return_d30'] as const;
export const ACTIVATION_COUNTERS = ['first_capture', 'first_transaction'] as const;

// Day-zero setup counts have a common start population. Historical setup and
// first-action measures still count people who finish on a later date.
export const COHORT_STEPS = [
  ['setup_name', 'cohort_name'], ['setup_goals', 'cohort_goals'], ['setup_watch', 'cohort_watch'],
  ['setup_reminders', 'cohort_reminders'], ['setup_privacy', 'cohort_privacy'], ['setup_result', 'cohort_result'],
  ['setup_preview', 'cohort_preview'], ['setup_paywall', 'cohort_paywall'], ['setup_complete', 'cohort_complete'],
  ['setup_auto_ready', 'cohort_auto'], ['setup_manual', 'cohort_manual'],
] as const;
export const COHORT_RETURNS = ['cohort_d1', 'cohort_d3', 'cohort_d7', 'cohort_d30'] as const;
export const COHORT_PROGRESS = [
  'cohort_open', 'cohort_setup', ...COHORT_STEPS.map(([, key]) => key), ...COHORT_RETURNS,
] as const;
export const COHORT_ACTIVATION = ['cohort_transaction', 'cohort_capture', 'cohort_budget'] as const;
export type CohortCounter = (typeof COHORT_PROGRESS)[number] | (typeof COHORT_ACTIVATION)[number];
export const MILESTONES = [
  ...SETUP_COUNTERS, ...RETURN_COUNTERS, ...ACTIVATION_COUNTERS, ...COHORT_PROGRESS, ...COHORT_ACTIVATION,
] as const;
export type Milestone = (typeof MILESTONES)[number];
export type SeenMilestones = Partial<Record<Milestone, true>>;
const milestones = new Set<string>(MILESTONES);
export const isMilestone = (name: string): name is Milestone => milestones.has(name);

const alternatives = new Map<Milestone, readonly Milestone[]>();
for (const group of [
  Object.values(reminders),
  ...SCREENS.map((screen) => DURATIONS.map((duration) => timing(screen, duration))),
]) {
  for (const key of group) alternatives.set(key, group);
}

export function alreadySeen(seen: SeenMilestones, key: Milestone): boolean {
  return !!seen[key] || !!alternatives.get(key)?.some((other) => seen[other]);
}

/** Only known categories can produce counters. The growth payload is never forwarded. */
export function setupCounters(event: string, payload: GrowthEventPayload): Partial<Record<Milestone, 1>> {
  switch (event) {
    case 'setup_screen':
      // The first start is counted at real app bootstrap, including resumed journeys.
      return payload.screen && SCREENS.includes(payload.screen) && payload.screen !== 'welcome'
        ? { [screens[payload.screen]]: 1 } : {};
    case 'setup_duration':
      return payload.screen && SCREENS.includes(payload.screen) && payload.duration && DURATIONS.includes(payload.duration)
        ? { [timing(payload.screen, payload.duration)]: 1 } : {};
    case 'onboarding_started': return { setup_start: 1 };
    case 'onboarding_focus_selected': {
      const selected: Partial<Record<Milestone, 1>> = {};
      for (const goal of Object.keys(goals) as GoalId[]) {
        if (Array.isArray(payload.goals) && payload.goals.includes(goal)) selected[goals[goal]] = 1;
      }
      return selected;
    }
    case 'setup_budget_set': return { setup_budget_set: 1 };
    case 'setup_reminder_choice':
      return payload.reminders && Object.prototype.hasOwnProperty.call(reminders, payload.reminders)
        ? { [reminders[payload.reminders]]: 1 } : {};
    case 'capture_setup_started': return { setup_auto_start: 1 };
    case 'setup_auto_ready': return { setup_auto_ready: 1 };
    case 'capture_permission_denied': return { setup_auto_denied: 1 };
    case 'capture_setup_failed': return { setup_auto_failed: 1 };
    case 'manual_tracking_selected': return { setup_manual: 1 };
    case 'onboarding_completed':
      // iOS can commit from Shortcuts setup, bypassing the gate's capture actions.
      return {
        setup_complete: 1,
        ...(payload.platform === 'ios' && payload.outcome === 'automatic' ? { setup_auto_ready: 1 } : {}),
        ...(payload.platform === 'ios' && payload.outcome === 'manual' ? { setup_manual: 1 } : {}),
      };
    default: return {};
  }
}
