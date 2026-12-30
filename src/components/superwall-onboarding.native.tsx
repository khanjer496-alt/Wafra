import { usePathname } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { usePrivacyGateCleared } from '@/components/lock-gate';
import { OnboardingGate } from '@/components/onboarding-gate';
import { useWafraBilling } from '@/components/superwall-billing-context';
import { productActivityAllowed, reportProductScreen } from '@/lib/product-activity';
import { useStoreSelector } from '@/lib/store';

// Observe only a visible, unlocked screen. The billing runtime itself sits
// above LockGate and can start before the person unlocks the app.
function ProductScreenViews() {
  const pathname = usePathname();
  const cleared = usePrivacyGateCleared();
  const { configured } = useWafraBilling();
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => setActive(next === 'active'));
    setActive(AppState.currentState === 'active');
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (configured && cleared && active) reportProductScreen(pathname);
  }, [configured, cleared, active, pathname]);
  return null;
}

/**
 * Wafra owns the native first-run journey.
 *
 * Keep this compatibility wrapper because app-root-layout already mounts it,
 * but do not let a remote Superwall campaign replace the cinematic onboarding.
 * SuperwallBillingProvider remains mounted above this component and continues
 * to own Pro paywalls, purchase/restore and entitlement state.
 */
export function SuperwallOnboarding({ children }: { children: React.ReactNode }) {
  const observe = useStoreSelector(({ state }) => state.onboarded && productActivityAllowed(state));
  return <>
    <OnboardingGate>{children}</OnboardingGate>
    {observe && <ProductScreenViews />}
  </>;
}
