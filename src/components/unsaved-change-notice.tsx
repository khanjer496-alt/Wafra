/**
 * Says that the newest change is not saved on this phone yet.
 *
 * A failed save leaves the change on screen and nowhere else, so closing
 * Wafra would lose it. The store knows (`unsavedChange`); this is what says
 * so. It waits a few seconds, because the next save often succeeds by itself,
 * and then stays until one does.
 *
 * The first run is left out: its steps answer for their own saves, and their
 * buttons are where this would sit.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePrivacyGateCleared } from '@/components/lock-gate';
import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Colors, Motion, Spacing } from '@/constants/theme';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useTheme } from '@/hooks/use-theme';
import { failed } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { useStoreSelector } from '@/lib/store';

const WAIT_MS = 4000;

export function UnsavedChangeNotice() {
  const { unsaved, ensureDurable } = useStoreSelector(({ state, unsavedChange, ensureDurable }) => ({
    unsaved: unsavedChange && state.onboarded, ensureDurable,
  }));
  const unlocked = usePrivacyGateCleared();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const largeText = useLargeTextLayout();
  const [waited, setWaited] = useState(false);
  const [trying, setTrying] = useState(false);
  const announced = useRef(false);

  useEffect(() => {
    if (!unsaved) return;
    const timer = setTimeout(() => setWaited(true), WAIT_MS);
    return () => {
      clearTimeout(timer);
      setWaited(false);
      announced.current = false;
    };
  }, [unsaved]);

  const visible = unsaved && waited && unlocked;
  // Spoken once, when it first shows. Not a live region: Android would read it twice.
  useEffect(() => {
    if (!visible || announced.current) return;
    announced.current = true;
    AccessibilityInfo.announceForAccessibility(t('changeNotSaved'));
  }, [visible]);

  const tryAgain = async () => {
    setTrying(true);
    try {
      await ensureDurable();
      AccessibilityInfo.announceForAccessibility(t('changeSaved'));
    } catch {
      // Still true, and a press needs an answer.
      failed();
      AccessibilityInfo.announceForAccessibility(t('changeNotSaved'));
    } finally {
      setTrying(false);
    }
  };

  if (!visible) return null;
  return (
    <Animated.View
      // A cross-fade for everyone: it is calm, and it needs no reduced-motion version.
      entering={FadeIn.duration(Motion.change).reduceMotion(ReduceMotion.Never)}
      exiting={FadeOut.duration(Motion.change).reduceMotion(ReduceMotion.Never)}
      // The toast's place, above the tab bar and pinned buttons. A toast is
      // drawn over it and leaves again, so its Undo is never covered.
      style={[styles.wrap, { bottom: Math.max(insets.bottom, Spacing.two) + 84 }]}
      pointerEvents="box-none"
      testID="unsaved-change">
      <View style={[styles.notice, { borderColor: theme.cardBorderStrong }, largeText && styles.stacked]}>
        <View style={styles.message}>
          <Icon name="alert" size={16} color={Colors.dark.warning} strokeWidth={2.1} />
          <ThemedText type="small" style={styles.text}>{t('changeNotSaved')}</ThemedText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: trying, busy: trying }}
          disabled={trying}
          hitSlop={4}
          onPress={() => void tryAgain()}
          style={styles.action}>
          <ThemedText type="nano" style={styles.actionText}>
            {t(trying ? 'storageRecoveryRetrying' : 'storageRecoveryRetry')}
          </ThemedText>
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  // The toast's surface (ui/toast.tsx): near-black in both themes, so it
  // carries its own hairline and shadow.
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three - 4,
    maxWidth: 480,
    marginHorizontal: Spacing.three,
    backgroundColor: '#16130F',
    borderRadius: 13,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  stacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 0, paddingTop: Spacing.three - 2 },
  message: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4, flexShrink: 1 },
  text: { flexShrink: 1, color: '#F2EFE8' },
  action: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: Colors.dark.primary },
});
