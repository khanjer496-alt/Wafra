import React, { useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';

import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Fonts, type BandPalette } from '@/constants/theme';
import { useLanguage } from '@/hooks/use-language';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useTheme } from '@/hooks/use-theme';
import { scaleTextStyleForE2E } from '@/lib/e2e-font-scale';
import { t } from '@/lib/i18n';

type SearchFieldProps = Omit<TextInputProps, 'style' | 'accessibilityLabel' | 'inputMode' | 'value' | 'onChangeText'> & {
  ref?: React.Ref<TextInput>;
  value: string;
  onChangeText: (value: string) => void;
  /** Its name, always spoken. On screen the glass says it. */
  label: string;
  /** What it matches. Without one the box shows its name. */
  placeholder?: string;
  /** The screen's colours. A sheet that can open over any screen leaves it out and takes the theme's. */
  palette?: BandPalette;
  /** The box stands on the colour band itself, not on the sheet under it. */
  onBand?: boolean;
  /** Results are still being worked out: if that takes long, the glass turns into a spinner. */
  busy?: boolean;
};

/**
 * Results follow each letter within a moment: a spinner in between only made
 * the glass blink. The wait is the animation's own, and not a timer that sets
 * state: while results are being drawn React shows nothing else, so the spinner
 * would only have come together with them.
 */
const LATE_SPINNER = FadeIn.delay(500).duration(120).reduceMotion(ReduceMotion.Never);

/**
 * The one search box: a 48pt pill with the glass at its start, what it matches
 * as its placeholder, and a clear button at its end while there is something
 * to clear. It is filled with the raised tone of what it stands on, inside an
 * edge that keeps 3:1 against it and takes the screen's accent while typing.
 */
export function SearchField({ ref, value, onChangeText, label, placeholder = label, palette, onBand = false, busy = false,
  testID, onFocus, onBlur, ...input }: SearchFieldProps) {
  const theme = useTheme();
  const arabic = useLanguage() === 'ar';
  const largeText = useLargeTextLayout();
  const [focused, setFocused] = useState(false);
  const look = palette && onBand
    ? { fill: palette.tile, edge: palette.bandMark, accent: palette.onBand, text: palette.onBand, quiet: palette.onBandSecondary }
    : { fill: palette?.card ?? theme.backgroundElement, edge: theme.controlBorder, accent: palette?.tint ?? theme.primary,
      text: palette?.text ?? theme.text, quiet: palette?.textSecondary ?? theme.textSecondary };
  return <View style={[styles.box, { backgroundColor: look.fill, borderColor: focused ? look.accent : look.edge }]}>
    <View>
      <Icon name="search" size={18} color={look.quiet} strokeWidth={2} />
      {/* Covers the glass. Every letter starts the wait again. */}
      {busy ? <Animated.View key={value} entering={LATE_SPINNER} style={[StyleSheet.absoluteFill, { backgroundColor: look.fill }]}>
        <ActivityIndicator size="small" color={look.quiet} style={styles.glass} />
      </Animated.View> : null}
    </View>
    <TextInput autoCorrect={false} returnKeyType="search" {...input} ref={ref} testID={testID} inputMode="search"
      accessibilityLabel={label} value={value} onChangeText={onChangeText}
      placeholder={largeText ? t('searchLabel') : placeholder} placeholderTextColor={look.quiet} selectionColor={look.accent}
      onFocus={(event) => { setFocused(true); onFocus?.(event); }}
      onBlur={(event) => { setFocused(false); onBlur?.(event); }}
      style={scaleTextStyleForE2E([styles.input, Platform.OS === 'web' && styles.inputWeb, { color: look.text,
        fontFamily: arabic ? Fonts.arabic : Fonts.sans, textAlign: arabic ? 'right' : 'left' }], true, undefined)} />
    {value.length > 0 ? <Pressable testID={testID && `${testID}-clear`} accessibilityRole="button" accessibilityLabel={t('clearSearch')}
      hitSlop={2} onPress={() => onChangeText('')} style={styles.clear}>
      <Icon name="close" size={18} color={look.text} strokeWidth={2} />
    </Pressable> : null}
  </View>;
}

const styles = StyleSheet.create({
  box: { minHeight: 48, borderRadius: 24, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingStart: 16, paddingEnd: 4 },
  glass: { width: 18, height: 18 },
  input: { flex: 1, minWidth: 0, minHeight: 46, fontSize: 17, paddingVertical: 8 },
  // The edge shows the focus; the browser's own ring would draw a second box inside it.
  inputWeb: { outlineWidth: 0 },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
