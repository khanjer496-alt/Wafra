import * as Notifications from 'expo-notifications';
import { useNavigationContainerRef } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';
import { Linking, Platform } from 'react-native';

import { usePrivacyGateCleared } from '@/components/lock-gate';
import { useAppActive } from '@/hooks/use-app-active';
import { focusedPage, useRouter } from '@/hooks/use-app-router';
import { notificationHref, tapDecision, tapFromLink, tapFromResponse, type NotificationTap } from '@/lib/notification-tap';
import {
  notificationSetupShowing,
  offerNotificationTap,
  pendingNotificationTap,
  settleNotificationTap,
  subscribeNotificationTaps,
} from '@/lib/notification-tap-inbox';
import { usePeriod } from '@/lib/period-context';
import { useStoreActions, useStoreSelector } from '@/lib/store';

function offer(tap: NotificationTap | null): void {
  if (tap) void offerNotificationTap(tap);
}

function takeResponse(response: Notifications.NotificationResponse | null): void {
  if (!response) return;
  if (response.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) {
    const { date, request } = response.notification;
    offer(tapFromResponse({ identifier: request.identifier, date, data: request.content.data }, Platform.OS, Date.now()));
  }
  Notifications.clearLastNotificationResponse();
}

/**
 * Whether there are pages to move between. The navigator is "ready" from the
 * start, but the app's own stack mounts only once the onboarding gate lets it,
 * and a push before that is lost.
 */
function pagesMounted(navigation: ReturnType<typeof useNavigationContainerRef>): boolean {
  if (!navigation.isReady()) return false;
  const root = navigation.getRootState();
  return root?.routes[root.index ?? 0]?.state !== undefined;
}

/**
 * Opens the page a tapped notification is about: once per tap, and only when
 * the ledger is loaded, set-up is over, nothing covers the pages and no page
 * with unsaved work would be closed for it. Mounted
 * once, inside LockGate (app-root-layout.tsx). Renders nothing.
 */
export function NotificationTapOwner() {
  const router = useRouter();
  const navigation = useNavigationContainerRef();
  const { resetPeriod } = usePeriod();
  const { getStateSnapshot } = useStoreActions();
  const { hydrated, onboarded, recovering } = useStoreSelector(({ state, hydrationFailed }) => ({
    hydrated: state.hydrated, onboarded: state.onboarded, recovering: hydrationFailed,
  }));
  const uncovered = usePrivacyGateCleared();
  const visible = useAppActive() && uncovered;
  const tap = useSyncExternalStore(subscribeNotificationTaps, pendingNotificationTap, pendingNotificationTap);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    // Listen first, then ask for the tap that started Wafra, so none falls between.
    const subscription = Notifications.addNotificationResponseReceivedListener(takeResponse);
    try {
      takeResponse(Notifications.getLastNotificationResponse());
    } catch {
      // The phone cannot say. Wafra has opened, which is all a tap used to do.
    }
    // The router gives up on Android's starting link after a moment, and a
    // slow phone can answer later than that.
    if (Platform.OS === 'android') {
      Linking.getInitialURL().then((url) => offer(tapFromLink(url, Date.now()))).catch(() => {});
    }
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!tap) return;
    const attempt = () => {
      if (pendingNotificationTap() !== tap) return;
      const decision = tapDecision(tap, {
        recovering, hydrated, onboarded, visible, settingUp: notificationSetupShowing(), pagesMounted: pagesMounted(navigation),
        page: navigation.isReady() ? focusedPage(navigation.getRootState()) : null,
      }, Date.now());
      if (decision === 'wait') return;
      settleNotificationTap(tap);
      if (decision === 'drop') return;
      // The lists follow the period chosen on Spending; these payments are in the current one.
      if (tap.target.place === 'today' || tap.target.place === 'transactions') resetPeriod();
      router.push(notificationHref(tap.target, getStateSnapshot().accounts));
    };
    attempt();
    if (pendingNotificationTap() !== tap) return;
    // Everything else it may wait for re-runs this effect; only the navigator has to say so itself.
    return navigation.addListener('state', attempt);
  }, [tap, recovering, hydrated, onboarded, visible, navigation, router, resetPeriod, getStateSnapshot]);

  return null;
}
