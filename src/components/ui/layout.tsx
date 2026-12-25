import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { SectionHeader as CanonicalSectionHeader } from '@/components/ui/section-header';
import { SpringPressable } from '@/components/ui/spring-pressable';
import { Motion, Radius, Spacing } from '@/constants/theme';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useLanguage } from '@/hooks/use-language';
import { useScreenEntering } from '@/hooks/use-screen-entering';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

/**
 * Section enter: fade and rise over 320ms, staggered 40ms per section.
 * `index` is the section's position on the screen, not a delay in ms.
 *
 * No `.withInitialValues()`. It was here to shorten the rise to 10px, and on
 * the web renderer it left the view at `position: absolute` and never returned
 * it to flow when the component re-rendered mid-animation. Every section of
 * the SMS import screen then stacked at the same offset: the parse result was
 * painted directly over the paste box, the instructions and both buttons, all
 * unreadable. This was the only `withInitialValues` in the app, and every
 * screen using a plain `FadeInDown` was unaffected — so Section now uses the
 * same plain form as the rest. A slightly longer rise is not worth a screen
 * that cannot be read.
 */
/**
 * ...and NOT on Android, where the stagger is the thing being felt.
 *
 * Every screen built out of Sections pays `index * 40 + 320` before its last
 * one has settled — four sections on Stats is 440ms, Settings more. On a tab
 * screen that same Reanimated entrance was measured holding the first
 * traversal/draw back by 548ms on a Release build (see use-screen-entering),
 * and nothing about that cost is specific to tab screens: it is what a layout
 * animation does to the Android draw path. What WAS specific was the reason —
 * a tab screen replays its entrance without remounting, which is a bug, while
 * a pushed screen plays it once per real mount, which is a choice.
 *
 * A user bouncing in and out of Stats reported it as lag, and they are paying
 * that choice on every push. So the choice goes the same way it went for the
 * four tab screens: kept on iOS, where these views are not detached from the
 * window and the motion is free, dropped on Android, where it is a stall
 * before the screen can be read.
 */
export function Section({
  index = 0,
  style,
  children,
  ...rest
}: ViewProps & { index?: number }) {
  const enter = useScreenEntering();
  return (
    <Animated.View
      entering={enter(
        FadeInDown.delay(index * Motion.sectionStagger).duration(Motion.sectionEnter),
      )}
      style={style}
      {...rest}>
      {children}
    </Animated.View>
  );
}

/** @deprecated Import SectionHeader from ui/section-header. */
export function SectionHeader({
  title,
  action,
  onAction,
  trailing,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
  trailing?: React.ReactNode;
}) {
  if (action && onAction) {
    return <CanonicalSectionHeader title={title} action={{ label: action, onPress: onAction }} />;
  }
  if (trailing !== undefined) {
    return <CanonicalSectionHeader title={title} trailing={trailing} />;
  }
  return <CanonicalSectionHeader title={title} />;
}

/**
 * A list row. Grouping is done with 1px dividers rather than cards, so every
 * row carries a top border and the list closes with one on the last row.
 */
export function Row({
  onPress,
  onLongPress,
  last,
  style,
  children,
  accessibilityLabel,
}: {
  onPress?: () => void;
  onLongPress?: () => void;
  /** Draws the closing border under the final row of a list. */
  last?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  // At the accessibility text sizes a trailing figure may need its own line
  // rather than squeezing the row's title to a column of single letters.
  const largeText = useLargeTextLayout();
  const border = {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.cardBorder,
    ...(last
      ? { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.cardBorder }
      : null),
  };

  if (!onPress && !onLongPress) {
    return <View style={[styles.row, largeText && styles.rowWrap, border, style]}>{children}</View>;
  }
  return (
    <SpringPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      onLongPress={onLongPress}
      opacityTo={1}
      scaleTo={0.985}
      style={[styles.row, largeText && styles.rowWrap, border, style]}>
      {children}
    </SpringPressable>
  );
}

/** Bordered block: the shape used when a whole group is one tappable thing. */
export function Block({
  onPress,
  tone = 'default',
  style,
  children,
}: {
  onPress?: () => void;
  tone?: 'default' | 'expense';
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const surface =
    tone === 'expense'
      ? { backgroundColor: theme.expenseSoftBg, borderColor: theme.expenseSoftBorder }
      : {
          backgroundColor: theme.backgroundElement,
          borderColor: onPress ? theme.controlBorder : theme.cardBorder,
        };

  if (!onPress) return <View style={[styles.block, surface, style]}>{children}</View>;
  return (
    <SpringPressable
      accessibilityRole="button"
      onPress={onPress}
      opacityTo={1}
      scaleTo={0.985}
      style={[styles.block, surface, style]}>
      {children}
    </SpringPressable>
  );
}

/** Label / value table used inside every detail sheet. */
export function LabelTable({ rows }: { rows: { label: string; value: React.ReactNode }[] }) {
  const theme = useTheme();
  const largeText = useLargeTextLayout();
  return (
    <View style={[styles.detailTable, { backgroundColor: 'transparent', borderColor: theme.cardBorder }]}>
      {rows.map((r, i) => (
        <View
          key={r.label}
          style={[
            styles.tableRow,
            largeText && { flexDirection: 'column', gap: 6 },
            {
              borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth,
              borderTopColor: theme.cardBorder,
            },
          ]}>
          <ThemedText type="meta" themeColor="textSecondary" style={[styles.tableLabel, largeText && { width: '100%' }]}>
            {r.label}
          </ThemedText>
          <View style={[styles.tableValue, largeText && { flex: 0, width: '100%' }]}>{r.value}</View>
        </View>
      ))}
    </View>
  );
}

/** Legacy screen shell, using the same readable title hierarchy as the scaffold. */
export function ScreenHeader({ title, onBack }: { title: string; onBack: () => void }) {
  const theme = useTheme();
  const language = useLanguage();
  return (
    <View style={styles.screenHeader}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('back', language)}
        onPress={onBack}
        style={styles.backButton}>
        <Icon
          // Icon mirrors directional glyphs for Arabic. Supplying the Arabic
          // direction here as well mirrored it twice and pointed Back forward.
          name="chevron-left"
          size={20}
          color={theme.text}
        />
      </Pressable>
      <ThemedText type="heading" accessibilityRole="header" style={styles.screenTitle}>
        {title}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  detailTable: { borderTopWidth: 1, borderBottomWidth: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
  },
  rowWrap: { flexWrap: 'wrap' },
  block: {
    borderWidth: 1,
    borderRadius: Radius.sheet,
    padding: Spacing.three,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
    paddingVertical: 10,
  },
  tableLabel: {
    width: 110,
    paddingTop: 2,
  },
  tableValue: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  screenHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three - 4,
    paddingVertical: Spacing.two,
  },
  screenTitle: { flex: 1, minWidth: 0 },
  backButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginStart: -12,
  },
});
