import React, { useCallback, useEffect } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  ReduceMotion,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { useMotionPreference } from '@/hooks/use-reduced-motion';
import { tapped } from '@/lib/haptics';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const PRESS_IN = {
  damping: 22,
  stiffness: 420,
  mass: 0.55,
  overshootClamping: true,
  reduceMotion: ReduceMotion.System,
} as const;

const PRESS_OUT = {
  damping: 18,
  stiffness: 280,
  mass: 0.65,
  overshootClamping: true,
  reduceMotion: ReduceMotion.System,
} as const;

interface SpringPressableProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  opacityTo?: number;
  /** Opt in for individual controls. Long Android lists keep their cheap pressed state. */
  animatedFeedback?: boolean;
  /** A light tick on activation only, never on a cancelled press or a scroll. */
  tapHaptic?: boolean;
}

/**
 * Shared tactile feedback for surfaces that behave like physical objects.
 *
 * The spring runs on the UI thread and can be interrupted halfway through,
 * which keeps quick taps from queuing an "in" animation behind an "out" one.
 * Reduce Motion retains an immediate opacity cue without moving the surface.
 */
export const SpringPressable = ({
  animatedFeedback, tapHaptic, onPress,
  ...props
}: SpringPressableProps) => {
  const Control = Platform.OS === 'android' && !animatedFeedback ? AndroidPressable : AnimatedSpringPressable;
  const activate = tapHaptic && onPress ? (event: GestureResponderEvent) => {
    tapped();
    onPress(event);
  } : onPress;
  return <Control {...props} onPress={props.disabled ? undefined : activate} />;
};

const AndroidPressable = ({
  disabled,
  onPressIn,
  onPressOut,
  opacityTo = 0.88,
  scaleTo: _scaleTo,
  style,
  ...props
}: SpringPressableProps) => (
  <Pressable
    {...props}
    disabled={disabled}
    onPressIn={onPressIn}
    onPressOut={onPressOut}
    style={({ pressed }) => [
      style,
      pressed && !disabled && { opacity: opacityTo },
    ]}
  />
);

const AnimatedSpringPressable = ({
  disabled,
  onPressIn,
  onPressOut,
  opacityTo = 0.88,
  scaleTo = 0.975,
  style,
  ...props
}: SpringPressableProps) => {
  const { reducedMotion, ready } = useMotionPreference();
  const still = reducedMotion || !ready;
  const pressed = useSharedValue(0);
  const opacity = StyleSheet.flatten(style)?.opacity;
  const rest = typeof opacity === 'number' ? opacity : 1;

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: disabled ? rest : interpolate(pressed.value, [0, 1], [rest, rest * opacityTo]),
    transform: [
      {
        scale: still || disabled
          ? 1
          : interpolate(pressed.value, [0, 1], [1, scaleTo]),
      },
    ],
  }));

  useEffect(() => {
    if (disabled) pressed.value = 0;
  }, [disabled, pressed]);

  // Stable across renders: these are props on the Pressable, and this
  // component wraps most rows in the app. Rebuilding them each render made
  // every row's Pressable re-render whenever its list re-rendered.
  const setPressed = useCallback((next: 0 | 1) => {
    if (disabled && next === 1) return;
    if (still) {
      pressed.value = next;
      return;
    }
    pressed.value = withSpring(next, next === 1 ? PRESS_IN : PRESS_OUT);
  }, [disabled, pressed, still]);

  const handlePressIn = useCallback((event: GestureResponderEvent) => {
    setPressed(1);
    onPressIn?.(event);
  }, [onPressIn, setPressed]);

  const handlePressOut = useCallback((event: GestureResponderEvent) => {
    setPressed(0);
    onPressOut?.(event);
  }, [onPressOut, setPressed]);

  return (
    <AnimatedPressable
      {...props}
      disabled={disabled}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[style, animatedStyle]}
    />
  );
};
