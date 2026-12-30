import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/controls';
import { EASE, Motion, Radius, Spacing } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useTheme } from '@/hooks/use-theme';
import { t, tf } from '@/lib/i18n';

const EASING = Easing.bezier(EASE[0], EASE[1], EASE[2], EASE[3]);

/* ── Loading ─────────────────────────────────────────────────────────── */

/**
 * Skeleton rows sized to the real content, with a shimmer sweep staggered
 * 150ms down the list. Never a circular spinner: a spinner says "wait",
 * a skeleton says what is about to appear.
 */
export function SkeletonRows({ count = 4, height = 38 }: { count?: number; height?: number }) {
  const reducedMotion = useReducedMotion();
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={styles.skeletonList}>
      {Array.from({ length: count }, (_, i) => (
        <SkeletonRow key={i} index={i} height={height} reducedMotion={reducedMotion} />
      ))}
    </View>
  );
}

function SkeletonRow({
  index,
  height,
  reducedMotion,
}: {
  index: number;
  height: number;
  reducedMotion: boolean;
}) {
  const theme = useTheme();
  const shimmer = useSharedValue(0.55);

  useEffect(() => {
    if (reducedMotion) {
      shimmer.value = 0.72;
      return;
    }
    // A 50ms step down the list (the bars' stagger), so the sweep reads as
    // one motion; each half of the loop stays inside the 500ms ceiling.
    shimmer.value = withDelay(
      index * 50,
      withRepeat(
        withSequence(
          withTiming(1, { duration: Motion.pulse / 2, easing: EASING }),
          withTiming(0.55, { duration: Motion.pulse / 2, easing: EASING }),
        ),
        -1,
        false,
      ),
    );
  }, [shimmer, index, reducedMotion]);

  const style = useAnimatedStyle(() => ({ opacity: shimmer.value }));

  return (
    <Animated.View
      style={[
        styles.skeleton,
        { height, backgroundColor: theme.backgroundSelected },
        style,
      ]}
    />
  );
}

/* ── Status pulse ────────────────────────────────────────────────────── */

/** 7px dot with a 2.8s breath: scale 1 → 1.4, opacity .85 → .3. */
export function PulseDot({ color, size = 7 }: { color: string; size?: number }) {
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      progress.value = 0;
      return;
    }
    progress.value = withRepeat(
      withTiming(1, { duration: Motion.pulse / 2, easing: EASING }),
      -1,
      true,
    );
  }, [progress, reducedMotion]);

  const style = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + progress.value * 0.4 }],
    opacity: 0.85 - progress.value * 0.55,
  }));

  return (
    <Animated.View
      accessible={false}
      style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }, style]}
    />
  );
}

/* ── Empty ───────────────────────────────────────────────────────────── */

export function EmptyMonth({
  monthName,
  dateFilter,
  onReadInbox,
  onAddManually,
  primaryLabel,
}: {
  monthName: string;
  dateFilter?: { message: string; label: string; onPress: () => void };
  /** Left out for someone who adds by hand: they have no inbox to read, so adding becomes the main button. */
  onReadInbox?: () => void;
  onAddManually: () => void;
  primaryLabel?: string;
}) {
  const theme = useTheme();
  return (
    <View testID={dateFilter ? 'home-empty-dates' : undefined} style={[styles.empty, { borderColor: theme.cardBorderStrong }]}>
      <ThemedText type="small">{dateFilter?.message ?? tf('noEntriesInMonth', { month: monthName })}</ThemedText>
      {dateFilter && <Button label={dateFilter.label} onPress={dateFilter.onPress} />}
      <View style={styles.actions}>
        {onReadInbox && <Button inline variant={dateFilter ? 'outline' : 'filled'} label={primaryLabel ?? t('readInbox')} onPress={onReadInbox} />}
        <Button inline variant={onReadInbox || dateFilter ? 'outline' : 'filled'}
          label={onReadInbox ? t('addManually') : primaryLabel ?? t('addManually')} onPress={onAddManually} />
      </View>
    </View>
  );
}

/* ── Permission denied ───────────────────────────────────────────────── */

const styles = StyleSheet.create({
  skeletonList: {
    gap: Spacing.two,
  },
  skeleton: {
    borderRadius: 8,
  },
  empty: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.four,
    gap: Spacing.two + 2,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two + 2,
    paddingTop: Spacing.two,
  },
  deniedBlock: {
    borderWidth: 1,
    borderRadius: Radius.sheet,
    padding: Spacing.three + 2,
    gap: Spacing.two,
  },
  deniedHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + 2,
  },
});
