import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import React from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  interpolateColor, ReduceMotion, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Icon, type IconName } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { useTabBarMetrics } from '@/components/ui/tab-bar-metrics';
import { Elevation, Fonts, Spacing, TabPill } from '@/constants/theme';
import { useBandScheme } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { useMotionPreference } from '@/hooks/use-reduced-motion';
import { tapped } from '@/lib/haptics';
import { t, type StringKey } from '@/lib/i18n';
import { useTheme } from '@/hooks/use-theme';
import { prioritizeForegroundNavigation } from '@/lib/foreground-history-priority';
import { recordRuntimeInteraction } from '@/lib/runtime-performance';

const TAB_ICONS: Record<string, IconName> = {
  index: 'home',
  flow: 'chart',
  bills: 'receipt',
  wallet: 'wallet',
};

const TAB_LABELS: Record<string, StringKey> = {
  index: 'tabHome',
  flow: 'tabFlow',
  bills: 'tabBills',
  wallet: 'tabWallet',
};

/** Each tab's own colour (design language E): Home ink, Spending near-black, Bills ochre, Accounts slate. */
export const TAB_BANDS = {
  index: 'home',
  flow: 'spending',
  bills: 'bills',
  wallet: 'accounts',
} as const satisfies Record<string, 'home' | 'spending' | 'bills' | 'accounts'>;

const BAR_WIDTH = 520;
const BAR_INSET = 6;
const LABEL_SIZE = 12;

// Both animations are gated by the live preference below. Avoid a second
// check against Reanimated's stale launch value after a settings change.
const SETTLE = { stiffness: 410, damping: 32, mass: 0.8, overshootClamping: true, reduceMotion: ReduceMotion.Never } as const;
const LIFT = { duration: 115, reduceMotion: ReduceMotion.Never };
const EDGE_SLOP = 22;

// A continuous logical slot, independent of screen width, insets and writing direction.
function slotAt(x: number, width: number, count: number, rtl: boolean) {
  'worklet';
  const offset = (rtl ? width - x : x) / width;
  return Math.max(0, Math.min(count - 1, offset * count - 0.5));
}

function settle(slot: number, instant: boolean) {
  'worklet';
  return instant ? slot : withSpring(slot, SETTLE);
}

function TabFace({ icon, label, labelScale, ink, active = false, testID }: {
  icon: IconName; label: string; labelScale: number; ink: string; active?: boolean; testID?: string;
}) {
  return <View testID={testID} pointerEvents="none" style={styles.indicator}>
    <Icon name={icon} size={20} color={ink} strokeWidth={active ? 2.2 : 1.8} />
    <ThemedText type="small" maxFontSizeMultiplier={labelScale}
      style={[styles.tabLabel, active && styles.tabLabelFocused, { color: ink }]}>{label}</ThemedText>
  </View>;
}

/** The buttons stay stationary. Only this window onto their highlighted faces moves. */
function TabSlider({ tabs, position, lift, cellWidth, labelScale, rtl }: {
  tabs: readonly { key: string; icon: IconName; label: string; tone: { fill: string; text: string } }[];
  position: SharedValue<number>; lift: SharedValue<number>; cellWidth: number; labelScale: number; rtl: boolean;
}) {
  const colors = tabs.map(tab => tab.tone.fill);
  const stops = tabs.map((_, i) => i);
  const step = rtl ? -cellWidth : cellWidth;
  // Both layers share a centre. This avoids platform-specific start/left
  // swapping when the in-app direction differs from the device locale.
  const middle = (tabs.length - 1) / 2;
  const slider = useAnimatedStyle(() => {
    const distance = Math.abs(position.value - Math.round(position.value));
    // Magnify at the detents, returning to 1:1 as the two labels meet.
    const scale = 1 + lift.value * 0.08 * (1 - distance * 2);
    return {
      backgroundColor: interpolateColor(position.value, stops, colors),
      transform: [{ translateX: (position.value - middle) * step }, { scale }],
    };
  });
  // Counter-translate the contents so each highlighted icon stays precisely
  // over its button even when the pill is halfway between two destinations.
  const faces = useAnimatedStyle(() => ({
    transform: [{ translateX: (middle - position.value) * step }],
  }));
  return <Animated.View testID="main-tab-slider" pointerEvents="none" aria-hidden
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[styles.slider, { width: cellWidth }, slider]}>
    <Animated.View style={[styles.faces, { width: cellWidth * tabs.length }, faces]}>
      {tabs.map(tab => <TabFace key={tab.key} icon={tab.icon} label={tab.label}
        ink={tab.tone.text} active labelScale={labelScale} />)}
    </Animated.View>
  </Animated.View>;
}

export function WafraTabBar({ state, navigation }: BottomTabBarProps) {
  const theme = useTheme();
  const colors = TabPill[useBandScheme()];
  const insets = useSafeAreaInsets();
  const { measuredHeight, setMeasuredHeight } = useTabBarMetrics();
  const navigationPendingRef = React.useRef<string | null>(null);
  const navigationGuardTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const lang = useLanguage();
  const rtl = lang === 'ar';
  const { width, fontScale } = useWindowDimensions();
  const { reducedMotion, systemReducedMotion, ready } = useMotionPreference();
  const instant = !ready || (Platform.OS === 'web' ? systemReducedMotion : reducedMotion);
  const [peek, setPeek] = React.useState<string | null>(null);
  const [track, setTrack] = React.useState({ width: 0, height: 0 });
  const tabs = React.useMemo(() => state.routes.filter(route => TAB_ICONS[route.name]).map(route => ({
    key: route.key, name: route.name, icon: TAB_ICONS[route.name], label: t(TAB_LABELS[route.name], lang),
    tone: colors[TAB_BANDS[route.name as keyof typeof TAB_BANDS]],
  })), [colors, lang, state.routes]);
  const selected = Math.max(0, tabs.findIndex(tab => tab.key === state.routes[state.index]?.key));
  const count = tabs.length;
  const barWidth = Math.min(BAR_WIDTH, width - 2 * Spacing.three);
  const trackWidth = track.width || Math.max(1, barWidth - 2 * (BAR_INSET + StyleSheet.hairlineWidth));
  const cellWidth = trackWidth / Math.max(1, count);
  const labelScale = Math.max(1, (cellWidth - 6) / (LABEL_SIZE * 5.1));
  const position = useSharedValue(selected);
  const lift = useSharedValue(0);
  const hover = useSharedValue(-1);
  const scrubbed = React.useRef(false);
  /** The tab this slide last ticked for, so opening it on release does not tick again. */
  const clicked = React.useRef(-1);
  const peekLimit = Math.max(0, (trackWidth - 146 * fontScale) / 2);
  const peekStyle = useAnimatedStyle(() => {
    const offset = (position.value - (count - 1) / 2) * cellWidth * (rtl ? -1 : 1);
    return { transform: [{ translateX: Math.max(-peekLimit, Math.min(peekLimit, offset)) }] };
  });

  React.useEffect(() => {
    navigationPendingRef.current = null;
    if (navigationGuardTimer.current) clearTimeout(navigationGuardTimer.current);
    navigationGuardTimer.current = null;
    return () => {
      if (navigationGuardTimer.current) clearTimeout(navigationGuardTimer.current);
      navigationGuardTimer.current = null;
    };
  }, [state.index]);

  // Also follow Android Back, deep links and a motion preference changed mid-flight.
  React.useEffect(() => {
    position.value = settle(selected, instant);
    lift.value = 0;
  }, [instant, lift, position, selected]);

  const select = React.useCallback((index: number, ticked = false) => {
    const route = tabs[index];
    if (!route) return;
    const focused = index === selected;
    // Keep diagnostics anonymous and never queue competing fragment transactions.
    recordRuntimeInteraction('main-tab-press');
    if (!focused && navigationPendingRef.current !== null) {
      const pending = tabs.findIndex(tab => tab.key === navigationPendingRef.current);
      position.value = settle(pending < 0 ? selected : pending, instant);
      return;
    }
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (focused || event.defaultPrevented) {
      position.value = settle(selected, instant);
      return;
    }
    // Navigation starts in this turn. No animation callback gates the switch.
    position.value = settle(index, instant);
    if (!ticked) tapped();
    navigationPendingRef.current = route.key;
    navigationGuardTimer.current = setTimeout(() => {
      if (navigationPendingRef.current === route.key) {
        navigationPendingRef.current = null;
        position.value = settle(selected, instant);
      }
      navigationGuardTimer.current = null;
    }, 750);
    navigation.navigate(route.name);
  }, [instant, navigation, position, selected, tabs]);

  const preview = React.useCallback((index: number, started: boolean) => {
    // A captured pointer can still deliver a web click to the original button.
    scrubbed.current = true;
    // Sliding along the bar ticks on reaching each tab, as a picker does, but
    // not for the one the finger is already on.
    if (!started) tapped();
    clicked.current = started ? -1 : index;
    setPeek(tabs[index]?.label ?? null);
  }, [tabs]);
  const drop = React.useCallback((index: number) => {
    setPeek(null);
    if (index >= 0 && index !== selected) select(index, clicked.current === index);
  }, [select, selected]);

  const pan = React.useMemo(() => {
    const follow = (x: number) => {
      'worklet';
      const slot = slotAt(x, trackWidth, count, rtl);
      const next = Math.round(slot);
      position.value = instant ? next : slot;
      if (hover.value !== next) {
        const started = hover.value < 0;
        hover.value = next;
        runOnJS(preview)(next, started);
      }
    };
    return Gesture.Pan().minDistance(6).maxPointers(1)
      // The web recognizer reports the last in-bounds coordinates if a
      // pointer leaves in one event. Cancel there instead of committing them.
      .shouldCancelWhenOutside(Platform.OS === 'web')
      .onStart(event => {
        hover.value = -1;
        lift.value = instant ? 0 : withTiming(1, LIFT);
        follow(event.x);
      })
      .onUpdate(event => follow(event.x))
      .onFinalize((event, success) => {
        // An ordinary tap never activated this pan. Leave it to Pressable.
        if (hover.value < 0) return;
        const inside = event.x >= -EDGE_SLOP && event.x <= trackWidth + EDGE_SLOP
          && event.y >= -36 && event.y <= track.height + 36;
        const target = success && inside ? Math.round(slotAt(event.x, trackWidth, count, rtl)) : -1;
        hover.value = -1;
        lift.value = settle(0, instant);
        position.value = settle(target < 0 ? selected : target, instant);
        runOnJS(drop)(target);
      });
  }, [count, drop, hover, instant, lift, position, preview, rtl, selected, track.height, trackWidth]);

  return (
    <View pointerEvents="box-none"
      onLayout={({ nativeEvent: { layout } }) => {
        const height = Math.round(layout.height);
        if (height !== measuredHeight) setMeasuredHeight(height);
      }}
      style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, Spacing.two) + Spacing.two }]}>
      {peek !== null && <Animated.View pointerEvents="none" aria-hidden style={[styles.peek, { backgroundColor: theme.inverseSurface }, peekStyle]}>
        <ThemedText type="heading" style={{ color: theme.inverseText }}>{peek}</ThemedText>
      </Animated.View>}
      {/* The pill is a view of its own: Android's gesture root draws a colour, but neither round corners nor a border. */}
      <View style={[styles.bar, { backgroundColor: colors.bar, borderColor: colors.border }]}>
        <GestureHandlerRootView style={styles.gestures}>
          <GestureDetector gesture={pan} touchAction="none" userSelect="none">
            <View role="tablist" style={styles.track}
              onLayout={({ nativeEvent: { layout } }) => {
                if (layout.width > 0 && (layout.width !== track.width || layout.height !== track.height)) {
                  setTrack({ width: layout.width, height: layout.height });
                }
              }}>
              {tabs.map(({ key, name, label, icon }, index) => {
                const focused = selected === index;
                return <Pressable key={key} haptic="none" testID={`main-tab-${name}`} role="tab" aria-selected={focused} accessibilityRole="tab"
                  accessibilityLabel={label} accessibilityState={{ selected: focused }}
                  onPressIn={() => {
                    scrubbed.current = false;
                    prioritizeForegroundNavigation();
                  }}
                  onLongPress={() => {
                    if (scrubbed.current) return;
                    tapped();
                    setPeek(label);
                    hover.value = index;
                    lift.value = instant ? 0 : withTiming(1, LIFT);
                    position.value = settle(index, instant);
                  }}
                  delayLongPress={230}
                  onPressOut={() => { if (!scrubbed.current) setPeek(null); }}
                  onPress={event => {
                    if (Platform.OS === 'web' && event?.nativeEvent) {
                      // Pointer capture can send the original button a click even
                      // after a flick leaves the bar before the pan activates.
                      const click = event.nativeEvent as unknown as MouseEvent;
                      if (click.detail) { // Keyboard and assistive clicks have no pointer.
                        if (scrubbed.current) return;
                        const bounds = (event.currentTarget as unknown as HTMLElement).getBoundingClientRect();
                        if (click.clientX < bounds.left || click.clientX > bounds.right
                          || click.clientY < bounds.top || click.clientY > bounds.bottom) return;
                      }
                    }
                    select(index);
                  }}
                  style={({ pressed }) => [styles.tab, { opacity: pressed ? 0.7 : 1 }]}>
                  <TabFace testID={`main-tab-${name}-indicator`} icon={icon} label={label}
                    labelScale={labelScale} ink={colors.inactive} />
                </Pressable>;
              })}
              <TabSlider tabs={tabs} position={position} lift={lift} cellWidth={cellWidth} labelScale={labelScale} rtl={rtl} />
            </View>
          </GestureDetector>
        </GestureHandlerRootView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
  },
  bar: {
    minHeight: 64,
    borderRadius: 32,
    borderWidth: StyleSheet.hairlineWidth,
    padding: BAR_INSET,
    width: '100%',
    maxWidth: BAR_WIDTH,
    shadowColor: Elevation.shadowColor,
    shadowOpacity: Elevation.shadowOpacity,
    shadowRadius: Elevation.shadowRadius,
    shadowOffset: Elevation.shadowOffset,
    elevation: Elevation.elevation,
  },
  gestures: { flexGrow: 1 },
  track: { flexDirection: 'row', justifyContent: 'center', flexGrow: 1 },
  slider: {
    position: 'absolute', top: 0, bottom: 0, alignItems: 'center',
    borderRadius: 28, overflow: 'hidden',
  },
  faces: { position: 'absolute', top: 0, bottom: 0, flexDirection: 'row' },
  tab: {
    flex: 1,
    minHeight: 48,
    minWidth: 48,
    justifyContent: 'center',
  },
  indicator: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 26,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    gap: 2,
    flex: 1,
  },
  peek: {
    position: 'absolute',
    bottom: '100%',
    marginBottom: Spacing.two,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: 12,
    maxWidth: '90%',
  },
  tabLabel: {
    fontSize: LABEL_SIZE,
    lineHeight: 16,
    textAlign: 'center',
    flexShrink: 1,
  },
  // Android ignores fontWeight on a custom family; the weight is its own face.
  tabLabelFocused: { fontFamily: Fonts.sansSemi },
});
