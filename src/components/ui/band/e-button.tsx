import { SpringPressable } from '@/components/ui/spring-pressable';
import React from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Icon, type IconName } from '@/components/ui/icon';
import { BandLayout, type BandPalette } from '@/constants/theme';
import { committed, tapped } from '@/lib/haptics';

type EButtonVariant = 'primary' | 'secondary' | 'quiet';
/**
 * `regular` is the 56pt E button. `compact` (48pt, a smaller label) is for a
 * sheet's row of two or three actions, so a footer stays one short row and
 * every label stays on one line; it still clears the 44pt target.
 */
type EButtonSize = 'regular' | 'compact';

/**
 * The plain E button: 56pt tall, 16pt radius, label centred. No arrow in a
 * circle. `primary` fills with the band colour (or the colour given, e.g.
 * cream on an ink onboarding step), `secondary` is a card with a rule,
 * `quiet` is text in the band tint. A brief press settles on release,
 * with a static dim for reduced motion.
 */
export function EButton({ label, onPress, variant = 'primary', palette, color, icon, disabled = false, busy = false,
  accessibilityLabel, accessibilityHint, testID, style, haptic = 'tap', size = 'regular', reserveLabels }: {
  label: string;
  onPress: () => void;
  variant?: EButtonVariant;
  palette: BandPalette;
  /** Overrides the primary fill and its text (a button set on a band). */
  color?: { fill: string; text: string };
  icon?: IconName;
  disabled?: boolean;
  /** Shows a spinner in place of the label and blocks presses. */
  busy?: boolean;
  /**
   * The spoken name when the visible label is a short form of it ("Edit" for
   * "Edit transaction"). The spoken name must start with the visible label.
   */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  /** A tick for the press (default), a firmer tap when the press itself commits, or none. */
  haptic?: 'tap' | 'commit' | 'none';
  size?: EButtonSize;
  /**
   * Opt-in: every label this button can show. The button keeps the height of
   * the tallest, so a label that wraps at large text ("Skip for now") giving
   * way to a shorter one ("Continue") never changes its height. Unset (the
   * default) draws exactly as before.
   */
  reserveLabels?: readonly string[];
}) {
  // Disabled is drawn, not faded, on the sheet's own tokens: a primary loses its fill for the
  // glyph ground with a rule, and both it and a secondary take the secondary ink. The label stays
  // above 4.5:1 (a 45% fade left "Save answer for 6 entries" near 1.5:1) while plainly off.
  // A button given its own colours (set on a band) and the quiet text action keep the fade.
  const muted = disabled && !busy && !color && variant !== 'quiet';
  const fill = muted && variant === 'primary' ? palette.glyphGround
    : variant === 'primary' ? (color?.fill ?? palette.fill) : variant === 'secondary' ? palette.card : 'transparent';
  const fg = muted ? palette.textSecondary
    : variant === 'primary' ? (color?.text ?? palette.onFill) : variant === 'secondary' ? palette.text : palette.tint;
  const border = variant === 'secondary' || muted ? palette.rule : 'transparent';
  const inactive = disabled || busy;
  return <SpringPressable animatedFeedback tapHaptic={false} testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityHint={accessibilityHint}
    accessibilityState={{ disabled: inactive, busy }} disabled={inactive}
    onPress={() => { if (haptic === 'commit') committed(); else if (haptic === 'tap') tapped(); onPress(); }}
    style={[styles.button, size === 'compact' && styles.compact, { backgroundColor: fill, borderColor: border, opacity: disabled && !muted ? 0.45 : 1 }, style]}>
    {busy ? <ActivityIndicator color={fg} /> : <>
      {icon ? <Icon name={icon} size={size === 'compact' ? 18 : 20} color={fg} strokeWidth={2} /> : null}
      {reserveLabels && reserveLabels.length > 0 ? <View style={styles.labelStack}>
        <ThemedText inControl type="smallBold" style={[styles.label, styles.stacked, { color: fg }, size === 'compact' && styles.compactLabel]}>{label}</ThemedText>
        {/* The other labels, invisible and laid over it: the row is as tall as the tallest. */}
        {reserveLabels.filter((other) => other !== label).map((other) => <ThemedText key={other} type="smallBold"
          aria-hidden accessibilityElementsHidden importantForAccessibility="no"
          style={[styles.label, styles.stacked, styles.reserved, size === 'compact' && styles.compactLabel]}>{other}</ThemedText>)}
      </View> : <ThemedText inControl type="smallBold" style={[styles.label, { color: fg }, size === 'compact' && styles.compactLabel]}>{label}</ThemedText>}
    </>}
  </SpringPressable>;
}

const styles = StyleSheet.create({
  button: {
    minHeight: BandLayout.buttonHeight, borderRadius: BandLayout.buttonRadius, borderWidth: 1.5,
    paddingHorizontal: 20, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    alignSelf: 'stretch',
  },
  compact: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 8, gap: 6 },
  label: { fontSize: 17, lineHeight: 22, textAlign: 'center', flexShrink: 1 },
  compactLabel: { fontSize: 16, lineHeight: 21 },
  // Labels in one row, each the row's full width, the later ones pulled back over the first.
  labelStack: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  stacked: { width: '100%', flexShrink: 0 },
  reserved: { marginStart: '-100%', opacity: 0 },
});
