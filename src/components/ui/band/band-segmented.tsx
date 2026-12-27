import React, { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { SpringPressable } from '@/components/ui/spring-pressable';
import { EASE, Motion, type BandPalette } from '@/constants/theme';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useMotionPreference } from '@/hooks/use-reduced-motion';
import { tapped } from '@/lib/haptics';

const SETTLE = { duration: Motion.tap, easing: Easing.bezier(...EASE) };
const ONE_LINE = { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.75 } as const;

interface BandSegment<T extends string> {
  value: T;
  label: string;
  accessibilityHint?: string;
  testID?: string;
}

/**
 * Segmented control set on a band (Spending's Categories · Compare ·
 * Calendar, Bills' Next 30 days · All). The track is the band's own tone;
 * the selected pill is the sheet surface with band-colour text (on the light
 * ochre and sand bands, an ink pill with cream text; on Spending's
 * near-black band, a cream pill with logo-green text). Selection is immediate.
 * A tablist for assistive tech; at the accessibility text sizes the segments
 * stack instead of truncating.
 */
export function BandSegmented<T extends string>({ segments, value, onChange, label, palette, testID }: {
  segments: readonly BandSegment<T>[];
  value: T;
  onChange: (value: T) => void;
  /** What the control switches between, spoken with the tablist. */
  label: string;
  palette: BandPalette;
  testID?: string;
}) {
  const large = useLargeTextLayout();
  const { ready, reducedMotion } = useMotionPreference();
  const animate = ready && !reducedMotion;
  const previous = useRef(value);
  const pulse = useSharedValue(0);
  useEffect(() => {
    const changed = previous.current !== value;
    previous.current = value;
    if (!animate) { pulse.value = 0; return; }
    if (!changed) return;
    pulse.value = 1;
    pulse.value = withTiming(0, SETTLE);
  }, [animate, value, pulse]);

  // Only the rim settles. The solid fill and its label change together, so
  // even a rapid switch never puts a label over the wrong background.
  const rim = useAnimatedStyle(() => ({
    opacity: pulse.value,
    transform: [{ scaleX: 1 + (large ? 0.012 : 0.025) * pulse.value }, { scaleY: 1 + 0.1 * pulse.value }],
  }));
  return <View testID={testID} role="tablist" accessibilityRole="tablist" accessibilityLabel={label}
    style={[styles.track, large && styles.stack, { backgroundColor: palette.tile }]}>
    {segments.map((segment) => {
      const active = segment.value === value;
      return <SpringPressable key={segment.value} testID={segment.testID} accessibilityRole="tab" accessibilityLabel={segment.label}
        tapHaptic={false} scaleTo={1} opacityTo={0.88}
        accessibilityHint={segment.accessibilityHint} accessibilityState={{ selected: active }} aria-selected={active}
        onPress={() => { if (!active) tapped(); onChange(segment.value); }}
        style={[styles.segment, large && styles.segmentLarge]}>
        {/* The whole 44pt cell is the target; the selected pill is drawn inset within it.
            Android drops a plain view that draws nothing and, when it gets its fill, makes it again from the
            changed props alone: without `collapsable` a pill chosen later lost its round corners. */}
        <View collapsable={false} style={[styles.pill, large && styles.pillLarge, { backgroundColor: active ? palette.selected : 'transparent' }]}>
          {active && animate && <Animated.View pointerEvents="none" accessible={false}
            style={[StyleSheet.absoluteFillObject, { borderRadius: large ? 22 : 18, backgroundColor: palette.selected }, rim]} />}
          {/* Three words side by side: at a larger text size the longest one gives way a little instead of
              breaking inside itself ("Categorie" over "s"). Stacked, each has the whole width. */}
          <ThemedText inControl type="smallBold" {...(!large && Platform.OS !== 'web' ? ONE_LINE : undefined)}
            style={[styles.label, !large && styles.labelCompact, { color: active ? palette.onSelected : palette.onBand }]}>
            {segment.label}
          </ThemedText>
        </View>
      </SpringPressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  // Design language E: a 44pt track whose cells are the 44pt targets, with the
  // selected pill drawn 4pt inside them; Larger Text keeps the padded track.
  track: { flexDirection: 'row', borderRadius: 22, paddingHorizontal: 4 },
  stack: { flexDirection: 'column', borderRadius: 20, padding: 4, gap: 4 },
  segment: { flex: 1, minHeight: 44, paddingVertical: 4 },
  // Stacked at Larger Text: each tab takes its own label's height, not a share.
  segmentLarge: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', paddingVertical: 0 },
  pill: { flexGrow: 1, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 4 },
  pillLarge: { minHeight: 44, borderRadius: 22, paddingVertical: 8 },
  label: { textAlign: 'center', flexShrink: 1 },
  labelCompact: { fontSize: 14, lineHeight: 20 },
});
