import { useIsFocused, useNavigation } from '@react-navigation/native';
import { Tabs } from 'expo-router';
import React from 'react';
import { Platform } from 'react-native';

import { FreezeWhenCovered, type CoverTransitionNavigation } from '@/components/freeze-when-covered';
import { WafraTabBar } from '@/components/tab-bar';
import { TabBarMetricsProvider } from '@/components/ui/tab-bar-metrics';
import { useAutoImport } from '@/hooks/use-auto-import';
import { useSharedAlertFormats } from '@/hooks/use-shared-alert-formats';
import { useUsageCounts } from '@/hooks/use-usage-counts';
import { useFormatLibrary } from '@/hooks/use-format-library';
import { useHistoryImport } from '@/hooks/use-history-import';
import { useWidgetSnapshotSync } from '@/hooks/use-widget-snapshot-sync';
import { freezeCoveredScreens } from '@/lib/covered-screen-freeze';

/**
 * Capture belongs to the signed-in tab shell, not to whichever tab happened
 * to render first. Android can restore directly onto Bills/Flow/Wallet after
 * an app update; mounting the parser migration only inside Home left those
 * sessions showing the old ledger indefinitely.
 *
 * Status rendering remains on Home. This owner watches launch/foreground and
 * owns the once-per-session notification work without creating a second UI.
 */
function CaptureOwner() {
  useHistoryImport();
  useAutoImport(true, false);
  useSharedAlertFormats();
  useUsageCounts();
  useFormatLibrary();
  // Home-screen widgets follow the ledger here, not in Home, which can be
  // paused while covered (use-widget-snapshot-sync.ts).
  useWidgetSnapshotSync();
  return null;
}

/**
 * No `detachInactiveScreens` override here, and it is not an oversight.
 *
 * Setting it to false was tried and it made Android worse, not better, by a
 * wide margin. Signed Release builds, same emulator, warm and reseeded, A/B/A
 * so the control ran on both sides of the change:
 *
 *   default (detaching on)   7/7 janky, p50 81ms, p90 129ms
 *                            8/8 janky, p50 69ms, p90 150ms
 *   detachInactiveScreens=0  8/8 janky, p50 500ms, p90 2050ms
 *                            8/8 janky, p50 200ms, p90 500ms   (+22.7MB PSS)
 *
 * Three to seven times slower and 22.7MB heavier. Keeping every visited tab's
 * native views resident and toggling `display` does not avoid the work — it
 * hands Android four full view trees to lay out and composite instead of one,
 * and the fragment transaction it was meant to dodge was never the dominant
 * cost anyway.
 *
 * The cost systrace actually points at lives in the tab screens themselves:
 * after the tap, ~33 frames run animation callbacks and draw nothing, and the
 * window matches the tab screens' own entering animations rather than anything
 * this file configures. See `src/hooks/use-screen-entering.ts` — that is where
 * the fix is, and `scripts/test/perf-config.test.js` is what keeps both halves
 * honest.
 */
export default function TabsLayout() {
  // Focus of THIS route in the root stack: false while a pushed screen
  // (Transactions, Settings, the add sheet) covers the whole tab shell. The tab
  // navigator cannot see that by itself, so hidden tabs below a covering screen
  // kept recomputing on every store change. CaptureOwner is a sibling of the
  // freeze, never inside it: capture and History must keep running.
  const covered = !useIsFocused();
  // This route's own navigation in the root stack: its transition events say
  // when a covering push has ended, and when a swipe-back starts to reveal it.
  const navigation = useNavigation<CoverTransitionNavigation>();
  return (
    <TabBarMetricsProvider>
      <CaptureOwner />
      <FreezeWhenCovered covered={covered} enabled={freezeCoveredScreens(Platform.OS)} transitions={navigation}>
      <Tabs
        // Detaching native views alone does not stop hidden React consumers
        // processing each import update. Keep their state, but suspend hidden
        // Android renders. CaptureOwner above remains live outside the tabs.
        //
        // Android only, because this JS tab navigator is Android/web only: iOS
        // uses app-tabs-layout.ios.tsx (NativeTabs), whose tabs are paused per
        // tab by ios-tab-gate.tsx instead (CEO decision, iOS on; App QA Lead's
        // iOS device pass is the verification). Web keeps every tab live.
        // `tab-render-cost.test.cjs` pins this navigator's web/iOS negative.
        screenOptions={{ headerShown: false, freezeOnBlur: Platform.OS === 'android' }}
        tabBar={(props) => <WafraTabBar {...props} />}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="flow" />
        <Tabs.Screen name="bills" />
        <Tabs.Screen name="wallet" />
      </Tabs>
      </FreezeWhenCovered>
    </TabBarMetricsProvider>
  );
}
