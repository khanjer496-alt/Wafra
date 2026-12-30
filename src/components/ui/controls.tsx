import { Pressable } from '@/components/ui/pressable';
import React from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  Easing,
} from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { ActionIconButton } from '@/components/ui/action-icon-button';
import { EButton } from '@/components/ui/band/e-button';
import type { IconName } from '@/components/ui/icon';
import {
  SegmentedControl,
  type Segment as CanonicalSegment,
} from '@/components/ui/segmented-control';
import { EASE, Motion, Radius, Spacing, type BandPalette } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useTheme } from '@/hooks/use-theme';
import { useLanguage } from '@/hooks/use-language';
import { tapped } from '@/lib/haptics';

const EASING = Easing.bezier(EASE[0], EASE[1], EASE[2], EASE[3]);

/* ── Buttons ─────────────────────────────────────────────────────────── */

const BUTTON_VARIANTS = { filled: 'primary', danger: 'primary', outline: 'secondary', ghost: 'quiet' } as const;

interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: keyof typeof BUTTON_VARIANTS;
  icon?: IconName;
  disabled?: boolean;
  /** Shares width in a row of actions. Omit in columns or standalone actions. */
  inline?: boolean;
  /** Overrides the label colour on surfaces that ignore the OS theme. */
  labelColor?: string;
  /** Labels always wrap; accepted for the setup pages that still ask for it. */
  wrapLabel?: boolean;
  style?: StyleProp<ViewStyle>;
  /**
   * The press's haptic: a tick for a choice (default), a firmer tap when the
   * press itself commits (a confirm sheet's Pay, Delete, Mark paid), or none.
   */
  haptic?: 'tap' | 'commit' | 'none';
}

/**
 * The app's one button (`EButton`) for shared pieces that stand on no band of
 * their own, such as an empty state or a setup sheet: Home's neutral ink. A
 * screen that has a band draws `EButton` with its own palette instead.
 */
export function Button({ label, onPress, variant = 'filled', icon, disabled, inline, labelColor, style, haptic }: ButtonProps) {
  const band = useBand('home');
  const color = variant === 'danger' && !disabled ? { fill: band.statusOver, text: labelColor ?? band.onFill }
    : labelColor ? { fill: band.fill, text: labelColor } : undefined;
  return (
    <EButton
      label={label}
      onPress={() => onPress?.()}
      variant={BUTTON_VARIANTS[variant]}
      palette={labelColor ? { ...band, text: labelColor, tint: labelColor } : band}
      color={color}
      icon={icon}
      disabled={disabled}
      haptic={haptic}
      size={inline ? 'compact' : 'regular'}
      style={[inline && styles.buttonInline, style]}
    />
  );
}

/* ── Switch ──────────────────────────────────────────────────────────── */

/**
 * The app's one switch: 44×26 track, 20px thumb, 3px inset — the size in the
 * design, not the OS one. On fills with the screen's own control colour
 * (`fill`), like its buttons. Not the logo green, which says good news.
 */
export function Toggle({
  value,
  onChange,
  label,
  palette,
  disabled = false,
  testID,
}: {
  value: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  palette: BandPalette;
  /** Shown but not changeable (another setting decides it). */
  disabled?: boolean;
  testID?: string;
}) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  // The thumb rests at the start edge and slides to the end edge when on:
  // right in English, left in Arabic — the platform's mirrored switch.
  const travel = useLanguage() === 'ar' ? -18 : 18;
  const offset = useSharedValue(value ? travel : 0);

  React.useEffect(() => {
    const next = value ? travel : 0;
    offset.value = reducedMotion
      ? next
      : withTiming(next, { duration: Motion.tap, easing: EASING });
  }, [value, offset, reducedMotion, travel]);

  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: offset.value }] }));

  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={disabled ? { checked: value, disabled: true } : { checked: value }}
      aria-checked={value}
      {...(disabled ? { disabled: true, 'aria-disabled': true } : {})}
      hitSlop={11}
      onPress={() => {
        tapped();
        onChange(!value);
      }}
      style={[
        styles.track,
        {
          backgroundColor: value ? palette.fill : theme.track,
          borderColor: value ? palette.fill : theme.controlBorder,
        },
        ...(disabled ? [{ opacity: 0.5 }] : []),
      ]}>
      <Animated.View style={[styles.thumb, { backgroundColor: value ? palette.onFill : theme.backgroundElement }, thumb]} />
    </Pressable>
  );
}

/* ── Chips ───────────────────────────────────────────────────────────── */

/** Pill used for filters and quick-picks. Active = solid ink. */
export function Chip({
  label,
  active,
  onPress,
  highlighted,
  leading,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  /** Draws attention without claiming selection (the suggested-limit chip). */
  highlighted?: boolean;
  leading?: React.ReactNode;
}) {
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!active }}
      onPress={
        onPress
          ? () => {
              tapped();
              onPress();
            }
          : undefined
      }
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: active
            ? theme.text
            : highlighted
              ? theme.primarySoft
              : 'transparent',
          borderColor: active
            ? theme.text
            : highlighted
              ? theme.primaryBorder
              : theme.controlBorder,
          opacity: pressed && onPress ? 0.7 : 1,
          transform: [{ scale: pressed && onPress && !reducedMotion ? 0.97 : 1 }],
        },
      ]}>
      {leading}
      <ThemedText
        inControl
        type="meta"
        style={{ color: active ? theme.background : theme.text }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

/* ── Segmented control ───────────────────────────────────────────────── */

export type { Segment } from '@/components/ui/segmented-control';

/** @deprecated Import SegmentedControl from ui/segmented-control. */
export function Segmented<T extends string>({
  segments,
  value,
  onChange,
  label,
}: {
  segments: CanonicalSegment<T>[];
  value: T;
  onChange: (next: T) => void;
  label: string;
}) {
  return <SegmentedControl segments={segments} value={value} onChange={onChange} label={label} />;
}

/* ── Icon button ─────────────────────────────────────────────────────── */

/** @deprecated Import ActionIconButton from ui/action-icon-button. */
export function IconButton({
  icon,
  onPress,
  label,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
}) {
  return <ActionIconButton icon={icon} label={label} onPress={onPress} />;
}

const styles = StyleSheet.create({
  buttonInline: { flex: 1, alignSelf: 'auto' },
  track: {
    width: 44,
    height: 26,
    borderRadius: Radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 3,
    justifyContent: 'center',
  },
  thumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two - 2,
    minHeight: 44,
    paddingHorizontal: Spacing.three - 2,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
});
