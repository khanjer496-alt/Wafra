import type { AppState } from '@/lib/types';
import { usageCountsBuild } from '@/lib/usage-counts';

// Device-linked activity needs its own explicit grant. The anonymous counts
// setting must neither enable nor disable it.
export function productActivityAllowed(state: Pick<AppState, 'hydrated' | 'privateMode' | 'shareProductActivity'>) {
  return state.hydrated && !state.privateMode && state.shareProductActivity === true && usageCountsBuild();
}

const screens = new Map([
  ['/', 'home_viewed'], ['/flow', 'spending_viewed'], ['/wallet', 'wallet_viewed'],
  ['/bills', 'bills_viewed'], ['/settings', 'settings_viewed'],
]);
const actions = new Set([
  'paywall_screen', 'paywall_sheet', 'paywall_onboarding',
  'checkout_weekly', 'checkout_yearly', 'checkout_purchased', 'checkout_pending',
  'checkout_unconfirmed', 'checkout_cancelled', 'checkout_failed', 'checkout_unavailable',
  'restore_started', 'restore_active', 'restore_empty', 'restore_failed',
]);

type ActivitySink = (placement: string) => void;
let sink: ActivitySink | undefined;

// No queue, history, route parameters, store objects, or free-form values.
export function observeProductActivity(listener: ActivitySink) {
  sink = listener;
  listener('wafra_session_started');
  return () => { if (sink === listener) sink = undefined; };
}

export function reportProductScreen(pathname: string) {
  const screen = screens.get(pathname);
  if (screen) sink?.('wafra_' + screen);
}

export function reportCheckoutStep(step: string) {
  if (actions.has(step)) sink?.('wafra_' + step);
}
