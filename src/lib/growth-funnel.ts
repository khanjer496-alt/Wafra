import { Platform } from 'react-native';

import type { GoalId, OnboardingAlertDelivery, OnboardingFocus, OnboardingTracking } from '@/lib/types';
import type { SetupDuration, SetupScreen } from '@/lib/usage-setup';

/**
 * Stable identifiers that can be copied into Adapty later.
 *
 * They are intentionally provider-neutral today: adding this file does not
 * initialize an SDK, contact a server, or change purchase behavior.
 */
export const GROWTH_PLACEMENTS = {
  onboarding: 'onboarding_main',
  postImportPro: 'post_import_pro',
  settingsPro: 'settings_pro',
} as const;

type GrowthEvent =
  | 'onboarding_started'
  | 'onboarding_focus_selected'
  | 'onboarding_tracking_selected'
  | 'onboarding_alerts_selected'
  | 'onboarding_history_gap_import_opened'
  | 'onboarding_value_previewed'
  | 'onboarding_privacy_seen'
  | 'capture_setup_started'
  | 'capture_permission_granted'
  | 'capture_permission_denied'
  | 'capture_setup_failed'
  | 'manual_tracking_selected'
  | 'onboarding_completed'
  | 'post_import_pro_opened';

/** Setup observations go through the same local sink as the existing step events. */
type SetupEvent = 'setup_screen' | 'setup_duration' | 'setup_budget_set' | 'setup_reminder_choice' | 'setup_auto_ready';

export interface GrowthEventPayload {
  screen?: SetupScreen;
  duration?: SetupDuration;
  goals?: readonly GoalId[];
  reminders?: 'allowed' | 'denied' | 'skipped';
  focus?: OnboardingFocus | null;
  tracking?: OnboardingTracking | null;
  /** How the bank delivers alerts. A channel, never a provider identity. */
  alerts?: OnboardingAlertDelivery | null;
  platform?: 'ios' | 'android' | 'web' | 'other';
  placement?: (typeof GROWTH_PLACEMENTS)[keyof typeof GROWTH_PLACEMENTS];
  outcome?: 'automatic' | 'manual' | 'denied' | 'failed';
  source?: 'sms' | 'bank-notifications';
}

type GrowthEventSink = (event: GrowthEvent | SetupEvent, payload: GrowthEventPayload) => void;

let sink: GrowthEventSink | null = null;
const sinks = new Set<GrowthEventSink>();

/** Future analytics/Adapty adapter hook. Null by default = zero network traffic. */
export function setGrowthEventSink(next: GrowthEventSink | null): void {
  sink = next;
}

/**
 * Add a sink beside the one `setGrowthEventSink` sets, so one consumer can
 * never silently replace another (usage counts use this). Returns its removal.
 */
export function addGrowthEventSink(next: GrowthEventSink): () => void {
  sinks.add(next);
  return () => {
    sinks.delete(next);
  };
}

function growthPlatform(): GrowthEventPayload['platform'] {
  if (Platform.OS === 'ios' || Platform.OS === 'android' || Platform.OS === 'web') return Platform.OS;
  return 'other';
}

export function trackGrowthEvent(event: GrowthEvent | SetupEvent, payload: GrowthEventPayload = {}): void {
  if (!sink && sinks.size === 0) return;
  const full = { ...payload, platform: payload.platform ?? growthPlatform() };
  for (const next of [sink, ...sinks]) {
    if (!next) continue;
    try {
      next(event, full);
    } catch {
      // Analytics can never block money, onboarding, permissions, or navigation;
      // one failing sink never stops the others.
    }
  }
}
