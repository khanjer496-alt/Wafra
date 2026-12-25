/**
 * What Wafra shows instead of closing when a screen throws while it renders.
 *
 * Without an error boundary, React Native treats a render error as fatal: the
 * app ends and the person is back on the Home Screen with no word of what
 * happened. Both root layouts (src/app/_layout.tsx and _layout.web.tsx) wrap
 * the whole app in the guard below.
 *
 * This sits above the ledger store, the theme and the language providers,
 * because any of them may be what threw. It therefore uses no hook from the
 * app except its own words (a module that imports nothing): the language and
 * the colours come from the device itself, not from Wafra's settings. It shows
 * no error text, which could carry a fragment of whatever was being drawn.
 *
 * That it was shown is counted (usage-faults.ts, a module that imports nothing
 * when it loads and never throws): a whole number for the day, never the error,
 * its words or the screen it happened on.
 */
import { reloadAppAsync } from 'expo';
import { getLocales } from 'expo-localization';
import React from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { APP_ERROR_COPY, APP_RESTART_REASON, type AppErrorLanguage } from '@/lib/app-error-copy';
import { noteErrorScreenShown } from '@/lib/usage-faults';

/** The device's language, as nothing of the app's own can be trusted here. */
export function appErrorLanguage(): AppErrorLanguage {
  try {
    return getLocales()[0]?.languageCode === 'ar' ? 'ar' : 'en';
  } catch {
    return 'en';
  }
}

/** A second tap inside this window is the same request, not another restart. */
const RESTART_RETRY_MS = 3000;
let restartAskedAt = Number.NEGATIVE_INFINITY;

/**
 * Start the app afresh in a new JavaScript context.
 *
 * The app is deliberately not drawn again in place. That would bring the lock
 * gate back already unlocked (its session lives in memory), so a locked ledger
 * could be opened from this screen without Face ID, and work the old ledger
 * provider had started could still be writing while a new one loaded. A reload
 * starts a new JavaScript context: App Lock asks again and nothing of the old
 * session is left running.
 */
export async function restartApp(now: number = Date.now()): Promise<void> {
  // A clock that moved back since the last tap must not leave the only button dead.
  const since = now - restartAskedAt;
  if (since >= 0 && since < RESTART_RETRY_MS) return;
  restartAskedAt = now;
  try {
    if (Platform.OS === 'web') {
      (globalThis as { location?: { reload?: () => void } }).location?.reload?.();
      return;
    }
    await reloadAppAsync(APP_RESTART_REASON);
  } catch {
    // The screen stays up; it already says to close Wafra and open it again.
  }
}

const PALETTES = {
  light: { background: '#F6F3EC', text: '#1B1F1D', secondary: '#565B57', button: '#1F6B52', onButton: '#FFFFFF' },
  dark: { background: '#101412', text: '#F4F1EA', secondary: '#BDB8AC', button: '#5FBF9B', onButton: '#0B1F18' },
} as const;

/**
 * Set when a screen has thrown, for the rest of this JavaScript context.
 *
 * One guard is not enough to keep the app from being drawn again. The router
 * mounts a new root layout, and with it a new guard, when a navigation that
 * was already on its way replaces the root route; Android can recreate the
 * activity around a React instance that is still alive. Every guard therefore
 * reads this, and only a reload, which starts a new context, clears it. In
 * development that includes Fast Refresh: after a caught error, reload the app.
 */
let crashed = false;

/**
 * The boundary itself. A React error boundary must be a class.
 *
 * Expo Router's route-level `ErrorBoundary` export is not used, so that the
 * web, which has its own root layout, and the phone share one guard.
 */
export class AppCrashGuard extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: crashed };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    crashed = true;
    noteErrorScreenShown();
    // The browser suites find a broken screen by its uncaught page error. In
    // their seeded web export the error is thrown on, so a caught crash cannot
    // pass for a screen that rendered. On a phone that would end the app, so
    // it is never done there; a shipped app only counts that the screen was up.
    if (Platform.OS === 'web' && process.env.EXPO_PUBLIC_WAFRA_E2E_DEMO === '1') {
      setTimeout(() => { throw error; }, 0);
    }
  }

  render() {
    return this.state.failed || crashed ? <AppErrorScreen onRestart={restartApp} /> : this.props.children;
  }
}

export function AppErrorScreen({ onRestart }: { onRestart: () => Promise<void> }) {
  const palette = PALETTES[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const language = appErrorLanguage();
  const copy = APP_ERROR_COPY[language];
  const direction = language === 'ar' ? 'rtl' : 'ltr';
  // The whole app was replaced under the screen reader; nothing else tells it.
  // Queued, so that VoiceOver moving to the new screen does not cut it short;
  // the web has no queued form (and speaks the alert role itself).
  React.useEffect(() => {
    const words = `${copy.title}. ${copy.body}`;
    try {
      if (typeof AccessibilityInfo.announceForAccessibilityWithOptions === 'function') {
        AccessibilityInfo.announceForAccessibilityWithOptions(words, { queue: true });
      } else {
        AccessibilityInfo.announceForAccessibility(words);
      }
    } catch {
      // The screen itself still says it.
    }
  }, [copy]);
  return (
    // It scrolls so that the button stays reachable at the largest text sizes.
    <ScrollView
      testID="app-error"
      style={[styles.fill, { backgroundColor: palette.background }]}
      contentContainerStyle={styles.root}
      contentInsetAdjustmentBehavior="automatic"
      alwaysBounceVertical={false}>
      <View accessibilityRole="alert" style={styles.words}>
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text, writingDirection: direction }]}>
          {copy.title}
        </Text>
        <Text style={[styles.body, { color: palette.secondary, writingDirection: direction }]}>{copy.body}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={copy.restart}
        testID="app-error-restart"
        onPress={() => { void onRestart(); }}
        style={({ pressed }) => [styles.button, { backgroundColor: palette.button, opacity: pressed ? 0.7 : 1 }]}>
        <Text style={[styles.buttonLabel, { color: palette.onButton }]}>{copy.restart}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  root: { flexGrow: 1, alignItems: 'stretch', justifyContent: 'center', paddingHorizontal: 28, paddingVertical: 48, gap: 28 },
  // A phone fills its width; a wide window keeps a readable column.
  words: { gap: 12, width: '100%', maxWidth: 560, alignSelf: 'center' },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '700', textAlign: 'center' },
  body: { fontSize: 16, lineHeight: 24, textAlign: 'center' },
  button: {
    minHeight: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20,
    paddingVertical: 12, width: '100%', maxWidth: 560, alignSelf: 'center',
  },
  buttonLabel: { fontSize: 17, lineHeight: 22, fontWeight: '600', textAlign: 'center' },
});
