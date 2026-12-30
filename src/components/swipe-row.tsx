import React, { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, ReduceMotion, runOnJS, useAnimatedStyle, useSharedValue, withSpring, type AnimatedStyle } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import type { IconName } from '@/components/ui/icon.types';
import { Pressable } from '@/components/ui/pressable';
import { BandPalettes, MotionSpring, type BandId } from '@/constants/theme';
import { useBandScheme } from '@/hooks/use-band';
import { useMotionPreference } from '@/hooks/use-reduced-motion';
import { useTheme } from '@/hooks/use-theme';
import { tapped } from '@/lib/haptics';
import { isRTL } from '@/lib/i18n';

const ACTION_WIDTH = 76;
/** The row follows at half the finger's speed. */
const FRICTION = 2;
/** How far the row must have travelled, or been thrown, to stay open (or to close again). */
const THRESHOLD = 40;
const THROW_SECONDS = 0.05;
/** Sideways travel that makes a touch a swipe, and no longer a tap. */
const TAKE_OVER = 10;

export interface SwipeAction {
  /** Stable id, also the accessibility action name. */
  name: string;
  label: string;
  icon: IconName;
  destructive?: boolean;
  /**
   * Design language E: the action wears a band's colour (Category ochre,
   * Transfer slate on Transactions). Without one, the plain surface; a
   * destructive action is always clay.
   */
  band?: BandId;
  onPress: () => void;
}

type Slide = AnimatedStyle<{ transform: { translateX: number }[] }>;

/** One mounted row, as the area sees it. */
interface SwipeTarget {
  /** Draw the buttons and follow this lane; null at rest. */
  arm(slide: Slide | null): void;
  /** Resting open: the next tap on the row closes it. */
  open(on: boolean): void;
  /** Its lane is needed elsewhere before it finished closing: start afresh, closed. */
  evict(): void;
}

interface SwipeControl {
  touch(target: SwipeTarget, width: number): void;
  close(): void;
  release(target: SwipeTarget): void;
}

const SwipeContext = createContext<SwipeControl | null>(null);

const firstFinger = (event: GestureResponderEvent) => !(event.nativeEvent?.touches?.length > 1);
// A mouse sends no touches; the browser build listens for the pointer instead.
const onFingerDown = (listener: (event: GestureResponderEvent) => void) => Platform.OS === 'web'
  ? { onPointerDown: listener as never } : { onTouchStart: listener };

/** A position a row can follow. */
function useLane() {
  const x = useSharedValue(0);
  const slide: Slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return { x, slide };
}

/**
 * The swipe of a whole list. Wrap the list in it, and its rows in SwipeRow.
 *
 * One gesture serves every row, because one row is swiped at a time. Each row
 * used to carry its own (two gestures, nine animated values and three hidden
 * buttons, for ~100 mounted rows), which was over half of the work of
 * scrolling Transactions. A row now says "the finger is on me" when it is
 * touched, and only then is it drawn with buttons and moved.
 *
 * Three lanes, so rows still closing keep moving while the next one opens.
 * Starting a swipe, or touching anything else, closes the row that was open.
 */
export function SwipeArea({ children }: { children: React.ReactNode }) {
  const { reducedMotion } = useMotionPreference();
  // Read by the spring, not a dependency of it: changing the setting must not
  // rebuild the control every row holds, which would let go of an open row.
  const still = useSharedValue(reducedMotion);
  useEffect(() => { still.value = reducedMotion; }, [reducedMotion, still]);
  const side = isRTL() ? 1 : -1;
  const a = useLane();
  const b = useLane();
  const c = useLane();
  const xs = useMemo(() => [a.x, b.x, c.x], [a.x, b.x, c.x]);
  const slides = useMemo(() => [a.slide, b.slide, c.slide], [a.slide, b.slide, c.slide]);
  /** JS's side: the row under the finger, its buttons' width and lane, who moves in each lane, and the lane resting open. */
  const held = useRef<{ touched: SwipeTarget | null; width: number; lane: number; rows: (SwipeTarget | null)[]; open: number }>(
    { touched: null, width: 0, lane: 0, rows: [null, null, null], open: -1 });
  /** The touched row's buttons, end to end; 0 from finger-down until JS has named a row. */
  const width = useSharedValue(0);
  const lane = useSharedValue(0);
  /** The touched row already moves in that lane. */
  const same = useSharedValue(false);
  /** The width and lane of the swipe under way, and where its row began. */
  const swiping = useSharedValue(0);
  const moving = useSharedValue(0);
  const from = useSharedValue(0);

  const begin = useCallback(() => {
    const now = held.current;
    if (!now.touched || now.rows[now.lane] === now.touched) return;
    now.rows[now.lane]?.evict();
    now.rows[now.lane] = now.touched;
    now.touched.arm(slides[now.lane]!);
  }, [slides]);
  const settled = useCallback((at: number, opened: boolean) => {
    const now = held.current;
    // Its row left the list during the swipe.
    if (!now.rows[at]) return;
    // A tick when the actions snap open: the row has registered the swipe.
    if (opened && now.open !== at) tapped();
    if (opened) now.open = at;
    else if (now.open === at) now.open = -1;
    now.rows[at].open(opened);
  }, []);
  const closed = useCallback((at: number) => {
    const now = held.current;
    if (now.open === at) return;
    now.rows[at]?.arm(null);
    now.rows[at] = null;
  }, []);

  const settle = useCallback((at: number, to: number, velocity: number) => {
    'worklet';
    xs[at]!.value = withSpring(to, {
      ...MotionSpring, velocity, overshootClamping: true,
      // Reduce Motion makes the reveal jump instead of spring.
      reduceMotion: still.value ? ReduceMotion.Always : ReduceMotion.System,
    }, (finished) => { if (finished && to === 0) runOnJS(closed)(at); });
  }, [closed, still, xs]);
  /** The finger has let go: does it rest open, from where the row began and how it was thrown? */
  const opens = useCallback((start: number, buttons: number, moved: number, velocity: number) => {
    'worklet';
    const thrown = side * (moved + THROW_SECONDS * velocity) / FRICTION;
    return Math.abs(start) * 2 > buttons ? thrown > -THRESHOLD : thrown > THRESHOLD;
  }, [side]);
  // A flick can be over before JS has said which row it began on.
  const landLate = useCallback((moved: number, velocity: number) => {
    const now = held.current;
    if (!now.touched) return;
    const start = now.open === now.lane && now.rows[now.lane] === now.touched ? side * now.width : 0;
    begin();
    xs[now.lane]!.value = start;
    const on = opens(start, now.width, moved, velocity);
    settled(now.lane, on);
    settle(now.lane, on ? side * now.width : 0, velocity / FRICTION);
  }, [begin, opens, settle, settled, side, xs]);
  // Width too: a touch JS heard late must not offer its row to the next swipe.
  const forget = useCallback(() => { held.current.touched = null; width.value = 0; }, [width]);

  const pan = useMemo(() => {
    /** Take hold of the touched row, once JS has named it. */
    const grab = () => {
      'worklet';
      if (width.value === 0) return false;
      swiping.value = width.value;
      moving.value = lane.value;
      const x = xs[lane.value]!;
      cancelAnimation(x);
      from.value = same.value ? x.value : 0;
      x.value = from.value;
      runOnJS(begin)();
      return true;
    };
    return Gesture.Pan().activeOffsetX([-TAKE_OVER, TAKE_OVER])
      .onBegin(() => { width.value = 0; swiping.value = 0; })
      .onStart(() => { grab(); })
      .onUpdate((event) => {
        if (swiping.value === 0 && !grab()) return;
        const moved = (from.value + event.translationX / FRICTION) * side;
        xs[moving.value]!.value = side * Math.min(swiping.value, Math.max(0, moved));
      })
      .onEnd((event) => {
        if (swiping.value === 0 && !grab()) { runOnJS(landLate)(event.translationX, event.velocityX); return; }
        const on = opens(from.value, swiping.value, event.translationX, event.velocityX);
        // Said before the spring starts: one with nowhere to go ends at once, and `closed` must find the row closed.
        runOnJS(settled)(moving.value, on);
        settle(moving.value, on ? side * swiping.value : 0, event.velocityX / FRICTION);
      })
      .onFinalize(() => { runOnJS(forget)(); });
  }, [begin, forget, from, landLate, lane, moving, opens, same, settle, settled, side, swiping, width, xs]);

  const control = useMemo<SwipeControl>(() => {
    const close = () => {
      const now = held.current;
      if (now.open < 0) return;
      const at = now.open;
      now.open = -1;
      now.rows[at]?.open(false);
      settle(at, 0, 0);
    };
    return {
      close,
      touch(target, buttons) {
        const now = held.current;
        const known = now.rows.indexOf(target);
        const free = now.rows.indexOf(null);
        const at = known >= 0 ? known : free >= 0 ? free : (now.lane + 1) % now.rows.length;
        now.touched = target;
        now.width = buttons;
        now.lane = at;
        lane.value = at;
        same.value = known >= 0;
        width.value = buttons;
        if (now.open !== known || known < 0) close();
      },
      // A row scrolled out of the list, or removed, while it was open.
      release(target) {
        const now = held.current;
        if (now.touched === target) { now.touched = null; width.value = 0; }
        const at = now.rows.indexOf(target);
        if (at < 0) return;
        now.rows[at] = null;
        if (now.open === at) now.open = -1;
        cancelAnimation(xs[at]!);
        xs[at]!.value = 0;
      },
    };
  }, [lane, same, settle, width, xs]);

  return <SwipeContext.Provider value={control}>
    <GestureDetector gesture={pan} touchAction="pan-y">
      <View style={styles.area} collapsable={false}
        // Runs after the touched row's own; `forget` cleared the last one.
        {...onFingerDown((event) => { if (firstFinger(event) && !held.current.touched) control.close(); })}>
        {children}
      </View>
    </GestureDetector>
  </SwipeContext.Provider>;
}

/** A destructive action is clay (`danger`) whatever band the screen wears. */
function actionTone(action: SwipeAction, scheme: ReturnType<typeof useBandScheme>, theme: ReturnType<typeof useTheme>) {
  if (action.destructive) return { fill: BandPalettes[scheme].home.danger, ink: BandPalettes[scheme].home.onDanger };
  if (action.band) return { fill: BandPalettes[scheme][action.band].band, ink: BandPalettes[scheme][action.band].onBand };
  return { fill: theme.backgroundElement, ink: theme.text };
}

/**
 * A list row that reveals its actions when swiped toward the start edge.
 *
 * Swiping only reveals buttons; nothing happens until one is pressed, and
 * each action opens its own confirmation or sheet. The same actions are
 * offered to screen readers through the row's accessibilityActions (the
 * caller passes them to the row), so the gesture is never the only way in.
 *
 * At rest a row is two plain views around its content. Memoized: the
 * Transactions list mounts ~100 of these.
 */
export const SwipeRow = memo(function SwipeRow({ actions, children, testID }: { actions: readonly SwipeAction[]; children: React.ReactNode; testID?: string }) {
  const area = useContext(SwipeContext);
  const [slide, setSlide] = useState<Slide | null>(null);
  const [open, setOpen] = useState(false);
  const [lives, setLives] = useState(0);
  const [target] = useState<SwipeTarget>(() => ({
    arm: setSlide, open: setOpen,
    evict() { setSlide(null); setOpen(false); setLives((count) => count + 1); },
  }));
  const downAt = useRef(0);
  useEffect(() => () => area?.release(target), [area, target]);
  if (!area || actions.length === 0) return <>{children}</>;
  return <View testID={testID} style={styles.row}
    {...onFingerDown((event) => {
      if (!firstFinger(event)) return;
      downAt.current = event.nativeEvent.pageX;
      area.touch(target, actions.length * ACTION_WIDTH);
    })}
    // Once the finger has gone sideways this is not a tap: take the touch from
    // the button inside, so a swipe that falls short does not press it. (The
    // gesture library's own way to do this misses a gesture mounted before its
    // screen is on show, which this one is.)
    onMoveShouldSetResponderCapture={(event) => Math.abs(event.nativeEvent.pageX - downAt.current) >= TAKE_OVER}>
    {slide ? <SwipeButtons actions={actions} close={area.close} /> : null}
    <Animated.View key={lives} style={slide ?? undefined}>
      {children}
      {/* A tap on an open row closes it and does nothing else. */}
      {open ? <Pressable haptic="none" dim={false} accessible={false} testID="swipe-close" onPress={area.close} style={StyleSheet.absoluteFill} /> : null}
    </Animated.View>
  </View>;
});

function SwipeButtons({ actions, close }: { actions: readonly SwipeAction[]; close: () => void }) {
  const theme = useTheme();
  const scheme = useBandScheme();
  // Actions sit at the trailing edge: right in English, left in Arabic.
  return <View pointerEvents="box-none" style={styles.actions}>
    {actions.map((action) => {
      const { fill, ink } = actionTone(action, scheme, theme);
      return <Pressable key={action.name} testID={`swipe-action-${action.name}`}
        accessibilityRole="button" accessibilityLabel={action.label}
        onPress={() => { tapped(); close(); action.onPress(); }}
        style={({ pressed }) => [styles.action, { backgroundColor: fill, opacity: pressed ? 0.7 : 1 }]}>
        <Icon name={action.icon} size={18} color={ink} />
        <ThemedText type="meta" style={[styles.label, { color: ink }]}>{action.label}</ThemedText>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  area: { flex: 1 },
  row: { overflow: 'hidden' },
  actions: { ...StyleSheet.absoluteFillObject, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'stretch' },
  action: { width: ACTION_WIDTH, minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 4 },
  label: { fontSize: 12, lineHeight: 16, textAlign: 'center' },
});
