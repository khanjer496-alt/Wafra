import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { rampColor } from '@/components/ui/data-viz';
import { DataViz, Motion, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useScreenEntering } from '@/hooks/use-screen-entering';
import { useTheme } from '@/hooks/use-theme';
import { isRTL, t, tf } from '@/lib/i18n';

/* ── Composition bar ─────────────────────────────────────────────────── */

export interface CompositionSegment {
  key: string;
  label: string;
  value: number;
  /** The leftover bucket: neutral, so it never reads as a sixth category. */
  neutral?: boolean;
}

/**
 * A single 12px stacked bar, replacing the donut. A donut asks you to compare
 * arcs; a bar puts every share on one axis, and the leftover track is the part
 * of the month that has not been spent.
 */
export function CompositionBar({
  segments,
  height = 12,
}: {
  segments: CompositionSegment[];
  height?: number;
}) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const dataViz = DataViz[dark ? 'dark' : 'light'];
  // The app-wide policy (Reduce Motion OR a running screen reader), not
  // Reanimated's default, which only reads the OS setting.
  // Android draws layout animations at a measured cost; it shows the bar in place.
  const enter = useScreenEntering();
  const total = segments.reduce((s, x) => s + x.value, 0);
  if (total <= 0) {
    return (
      <View
        accessibilityRole="image"
        accessibilityLabel={t('noSpendingComposition')}
        style={[styles.track, { backgroundColor: theme.track, height, borderRadius: height / 2 }]}
      />
    );
  }
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={segments
        .map((s) =>
          tf('compositionPercent', {
            label: s.label,
            percent: Math.round((s.value / total) * 100),
          }),
        )
        .join('. ')}
      style={[
        styles.track,
        styles.composition,
        { backgroundColor: theme.track, height, borderRadius: height / 2 },
      ]}>
      {segments.map((s, i) => (
        <Animated.View
          key={s.key}
          accessible={false}
          entering={enter(FadeIn.delay(i * Motion.digitStagger).duration(Motion.change))}
          style={{
            flexGrow: s.value,
            flexBasis: 0,
            backgroundColor: s.neutral
              ? dataViz.neutral
              : rampColor(i % dataViz.ramp.length, dark),
            // Segments are separated by a background-coloured gap, not a
            // border: a border would eat into the smallest slices. `End` and
            // not `Right`, so under RTL the gap stays on the trailing edge
            // instead of doubling up on the leading one.
            borderEndWidth: i === segments.length - 1 ? 0 : 1,
            borderEndColor: theme.background,
          }}
        />
      ))}
    </View>
  );
}

/* ── Curve ───────────────────────────────────────────────────────────── */

/** Only the value: the axis labels belong to the caller, under the chart. */
export interface CurvePoint {
  fils: number;
}

/**
 * A continuous quantity over time — net worth, and nothing else so far.
 *
 * Bars would be wrong here: a bar chart says "these are six separate amounts",
 * and a balance is one amount that never stopped existing between the months.
 * The baseline is drawn at zero when the series crosses it, so "underwater"
 * reads instantly rather than having to be worked out from the axis labels.
 */
export function TrendCurve({
  points,
  height = 132,
  width = 320,
}: {
  points: CurvePoint[];
  height?: number;
  /** Measured width of the container; the path is drawn to it. */
  width?: number;
}) {
  const theme = useTheme();
  if (points.length < 2) return null;

  const values = points.map((p) => p.fils);
  const min = Math.min(...values);
  const max = Math.max(...values);
  // Scaled to the DATA, not anchored at zero. A net-worth series that lives at
  // AED 300k and moves 58k of it is a straight line on a zero-anchored axis —
  // the movement, which is the only reason to draw a curve rather than print
  // the figure, disappears. The absolute amount is stated above the chart in
  // full; this is here for the shape. Zero still enters the range, and gets
  // its dashed baseline, the moment the series goes underwater.
  // A series that never moves is centred rather than pinned to the floor.
  const flat = max === min;
  const lo = flat ? min - 1 : min;
  const hi = flat ? max + 1 : max;
  const span = hi - lo;
  const crossesZero = lo < 0 && hi > 0;
  // A little air top and bottom so the last point never sits on the edge.
  const pad = Spacing.two;
  const plot = height - pad * 2;
  // Under RTL the month axis is mirrored by the layout — أغسطس (newest) on the
  // left through مارس (oldest) on the right — but an SVG path is drawn in its
  // own coordinate space and `direction: rtl` does not touch it. With only the
  // labels flipped, a rising series ran UPHILL TOWARDS THE OLDEST MONTH, so an
  // Arabic reader saw their net worth falling while the caption directly under
  // the chart said "+40,470 since March". Mirror the plot with the axis.
  const rtl = isRTL();
  const x = (i: number) => {
    const at = (i / (points.length - 1)) * width;
    return rtl ? width - at : at;
  };
  const y = (fils: number) => pad + (1 - (fils - lo) / span) * plot;

  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(p.fils)}`).join(' ');
  // The wash under the line closes through the two baseline corners, and they
  // have to be taken in the order the line left off. Under RTL the path ends at
  // x=0, so the LTR order (width, then 0) sent it back across the whole chart
  // and then out again along the floor: the polygon crossed itself, and the
  // nonzero fill that survived was a bowtie sliver between the curve and its
  // own chord rather than the area beneath it.
  const area = rtl
    ? `${line} L0,${y(lo)} L${width},${y(lo)} Z`
    : `${line} L${width},${y(lo)} L0,${y(lo)} Z`;
  const last = points[points.length - 1];
  const rising = last.fils >= points[0].fils;
  // Falling takes the graphic clay for the same reason the bars do: this is a
  // 2px stroke and a wash, which theme.ts holds to 3:1 rather than to AA.
  const stroke = rising ? theme.primary : theme.expenseGraphic;

  return (
    <Svg width={width} height={height}>
      {/* The fill is the same hue at a whisper — it gives the line a body
          without becoming a second colour in the system. */}
      <Path d={area} fill={stroke} opacity={0.09} />
      {crossesZero && (
        <Line
          x1={0}
          y1={y(0)}
          x2={width}
          y2={y(0)}
          stroke={theme.cardBorderStrong}
          strokeWidth={1}
          strokeDasharray="3 3"
        />
      )}
      <Path
        d={line}
        fill="none"
        stroke={stroke}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <Circle cx={x(points.length - 1)} cy={y(last.fils)} r={3.5} fill={stroke} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  track: {
    overflow: 'hidden',
    borderRadius: Radius.full,
    width: '100%',
  },
  composition: {
    flexDirection: 'row',
  },
});
