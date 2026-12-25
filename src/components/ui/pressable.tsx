import React from 'react';
import { Pressable as NativePressable, type PressableProps as NativeProps, type View } from 'react-native';

import { tapped } from '@/lib/haptics';

/** How far any control dims while a finger is on it. One value, so every press looks the same. */
export const PRESSED_OPACITY = 0.7;

export interface PressableProps extends NativeProps {
  ref?: React.Ref<View>;
  /**
   * Every press gives the light tick by default. 'none' is for what is not a
   * choice (the space behind a sheet) and for a control that plays its own:
   * a keypad key, or a segment that stays silent when it is already selected. A handler that commits
   * something still calls `committed()`; one press never plays twice
   * (lib/haptics.ts).
   */
  haptic?: 'tap' | 'none';
  /** Off for a surface that should not dim, such as the space behind a sheet. */
  dim?: boolean;
}

/**
 * The app's Pressable. Screens use this one instead of React Native's, so a
 * new row or button cannot forget to answer a touch
 * (scripts/test/repair/press-haptics.test.cjs).
 *
 * The tick fires on activation only: never on touch-down, a cancelled press or
 * the start of a scroll. The dim is a plain style with no animated node, which
 * keeps long lists cheap; single buttons and cards use SpringPressable.
 */
export function Pressable({ haptic = 'tap', dim = true, onPress, onLongPress, style, android_ripple, ...props }: PressableProps) {
  const ticks = haptic === 'tap';
  const actionable = Boolean(onPress || onLongPress);
  return <NativePressable
    {...props}
    android_ripple={android_ripple}
    onPress={onPress && ticks ? (event) => { tapped(); onPress(event); } : onPress}
    onLongPress={onLongPress && ticks ? (event) => { tapped(); onLongPress(event); } : onLongPress}
    style={typeof style === 'function' || !dim || !actionable || android_ripple ? style
      : ({ pressed }) => pressed ? [style, { opacity: PRESSED_OPACITY }] : style}
  />;
}
