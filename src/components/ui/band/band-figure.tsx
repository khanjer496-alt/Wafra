import { useLanguage } from '@/hooks/use-language';
import { moneyCodeRun } from '@/lib/money-code-run';
import React from 'react';
import { StyleSheet, View, useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { RollingMoney } from '@/components/ui/rolling-money';
import { Fonts, type BandPalette } from '@/constants/theme';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useLedgerMoney, useMoneyLocaleKey } from '@/hooks/use-ledger-money';
import { spokenAmounts, useMoneyFormat, type MoneyFormat } from '@/hooks/use-money-format';
import { currencyDisplayLabel, currencyPlacement, type LedgerMoneySpec } from '@/lib/ledger-money';
import { ledgerCurrencyDisplay } from '@/lib/markets';

type BandFigureSize = 'hero' | 'large' | 'medium';

/** Band figures: Geist SemiBold with tabular digits, never Geist Mono (its comma spaces out "5 , 480"). */
const SIZES: Record<BandFigureSize, { fontSize: number; lineHeight: number; letterSpacing: number; cap: number; prefix: number }> = {
  hero: { fontSize: 48, lineHeight: 54, letterSpacing: -1.8, cap: 1.5, prefix: 22 },
  large: { fontSize: 32, lineHeight: 38, letterSpacing: -1, cap: 1.75, prefix: 17 },
  medium: { fontSize: 22, lineHeight: 28, letterSpacing: -0.5, cap: 2, prefix: 14 },
};

type Sign = 'none' | 'auto' | 'minus' | 'plus';

/* Device number conventions are module state; the locale key is an argument
 * only so a compiled memo re-formats when the device settings change (as Money). */
const placementFor = (currency: string, _localeKey: string) => currencyPlacement(currency);
const labelFor = (currency: string, _localeKey: string) => currencyDisplayLabel(currency);
const valueFor = ({ formatAmount, formatMinorUnits }: MoneyFormat['say'], fils: number, spec: LedgerMoneySpec | null, decimals: boolean | undefined, _localeKey: string) => spec
  ? formatMinorUnits(Math.round(Math.abs(fils)), spec, { decimals })
  : formatAmount(Math.abs(fils), { decimals });

/*
 * Measured Geist SemiBold advances: tabular digits 0.62em, separators 0.23em.
 * Digits, signs and any other glyph (a fallback face's digits) are charged
 * 0.64em and grouping/decimal separators 0.32em, both above the measurement,
 * so "5,524.92" keeps its currency on the same line in a Home tile instead
 * of stacking it because two commas were priced as digits.
 */
const NARROW = new Set([',', '.', '٬', '٫', ' ', '\u00a0', '\u202f', "'", '’']);
export function figureEms(text: string): number {
  let ems = 0;
  for (const char of text) ems += NARROW.has(char) ? 0.32 : 0.64;
  return ems;
}

function signGlyph(fils: number, sign: Sign): string {
  if (sign === 'minus') return '−';
  if (sign === 'plus') return '+';
  if (sign === 'auto') return fils < 0 ? '−' : '+';
  return fils < 0 ? '−' : '';
}

interface BandFigureProps {
  /** What the figure is ("Spent this month"). Spoken first. */
  label?: string;
  fils: number;
  moneySpec?: LedgerMoneySpec;
  sign?: Sign;
  decimals?: boolean;
  /** One short line under the figure ("Day 25 of 30"). */
  qualifier?: string;
  palette: BandPalette;
  size?: BandFigureSize;
  /** Text colours; defaults to the band's own. A logo-green tile passes onAccent. */
  color?: string;
  secondaryColor?: string;
  /**
   * Roll only the changed digits when the value changes (Home's Today). The
   * first appearance is static; Reduce Motion and screen readers get a static
   * figure; Android stays static unless measured.
   */
  rolling?: boolean;
  /** Horizontal space around the figure beyond the band gutters (a tile's padding). */
  fitInset?: number;
  /**
   * Keep the currency on the amount's line by setting the digits smaller (to
   * no less than 60% of the size) before giving it a line of its own, so two
   * tiles side by side read alike. Larger Text still stacks.
   */
  inlineCurrency?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * The one figure a band exists to show: a label, the amount in large Geist
 * SemiBold with tabular digits and a demoted currency, then an optional
 * qualifier. Formats exactly like Money (ledger minor units, device number
 * conventions, currency placement, the sign first) and speaks "label, CUR amount. qualifier".
 * Exact figures fit the available band width at every text size. Currency takes
 * its own line when the pair cannot fit; no amount is clipped or abbreviated.
 */
export function BandFigure({
  label, fils, moneySpec, sign = 'none', decimals, qualifier, palette, size = 'hero',
  color, secondaryColor, rolling = false, fitInset = 0, inlineCurrency = false, style, testID,
}: BandFigureProps) {
  const language = useLanguage();
  const contextMoney = useLedgerMoney();
  const localeKey = useMoneyLocaleKey();
  const format = useMoneyFormat();
  const large = useLargeTextLayout();
  const { width, fontScale } = useWindowDimensions();
  const spec = moneySpec ?? contextMoney;
  const currency = spec?.currency ?? ledgerCurrencyDisplay();
  const glyph = format.hidden ? '' : signGlyph(fils, sign);
  const value = valueFor(format, fils, spec, decimals, localeKey);
  const amount = `${glyph}${value}`;
  const placement = language === 'ar' ? { position: 'after' as const, spaced: true } : placementFor(currency, localeKey);
  const currencyLabel = language === 'ar' ? currency : labelFor(currency, localeKey);
  const metrics = SIZES[size];
  const fg = color ?? palette.onBand;
  const fg2 = secondaryColor ?? palette.onBandSecondary;
  const availableWidth = Math.max(1, width - 40 - fitInset - 4);
  // Geist tabular digits fit inside this conservative advance, including the
  // sign/separators. Fit the BASE size too: a font multiplier cannot shrink
  // 56pt text at the default system scale, which clipped million-size values.
  const amountEm = Math.max(1, figureEms(amount));
  const prefixWidth = currencyLabel.length * metrics.prefix * Math.max(1, fontScale) * 0.7;
  // With the currency kept inline, the digits fit the room beside it.
  const inlineRoom = availableWidth - prefixWidth - 6;
  const room = inlineCurrency && !large && inlineRoom / amountEm >= metrics.fontSize * 0.6 ? inlineRoom : availableWidth;
  const fittedSize = Math.min(metrics.fontSize, room / amountEm);
  const multiplier = Math.max(1, Math.min(metrics.cap, fontScale, room / (amountEm * fittedSize)));
  const textScale = Math.min(Math.max(1, fontScale), multiplier);
  const stacked = large || amountEm * fittedSize * textScale + prefixWidth + 6 > availableWidth;
  const fitRatio = fittedSize / metrics.fontSize;
  const figureStyle: TextStyle[] = [styles.figure, {
    fontSize: fittedSize, lineHeight: metrics.lineHeight * fitRatio, letterSpacing: metrics.letterSpacing * fitRatio, color: fg,
  }];
  const prefixStyle: TextStyle = { fontSize: metrics.prefix, lineHeight: Math.round(metrics.prefix * 1.25), color: fg2 };
  const spoken = [label, moneyCodeRun(format.hidden ? format.say.formatAmount(fils) : amount, currency, language)].filter(Boolean).join(', ') + (qualifier ? `. ${spokenAmounts(qualifier)}` : '');

  // The sign leads the currency, as small as it is. On a line of its own the
  // currency would take the sign away from the number, so there it stays with the digits.
  const signFirst = !stacked && placement.position === 'before';
  // Own the currency layout here for both static and rolling figures. A
  // rolling amount gets the identical fitted metrics and an isolated LTR row.
  const digits = rolling
    ? <RollingMoney fils={signFirst ? Math.abs(fils) : fils} moneySpec={spec ?? undefined} sign={signFirst ? 'none' : sign} decimals={decimals} type="amount"
        figureStyle={figureStyle} maxFontSizeMultiplier={multiplier} prefix={false} style={styles.digits} />
    : <ThemedText tabular maxFontSizeMultiplier={multiplier} style={figureStyle}>{signFirst ? value : amount}</ThemedText>;
  const prefix = <ThemedText style={[styles.prefix, prefixStyle]}>
    {signFirst && glyph ? <><ThemedText style={[styles.prefix, prefixStyle, styles.sign, { color: fg }]}>{glyph}</ThemedText>{currencyLabel}</> : currencyLabel}
  </ThemedText>;
  const figure = <View style={[styles.inline, stacked && styles.stacked, stacked && language === 'ar' && styles.stackedArabic,
    !placement.spaced && styles.tight]}>
    {placement.position === 'after' ? digits : prefix}
    {placement.position === 'after' ? prefix : digits}
  </View>;

  return <View testID={testID} accessible accessibilityRole="text" accessibilityLabel={spoken} style={[styles.root, style]}>
    {label ? <ThemedText type="small" style={{ color: fg2 }}>{label}</ThemedText> : null}
    {figure}
    {qualifier ? <ThemedText type="meta" style={{ color: fg2 }}>{qualifier}</ThemedText> : null}
  </View>;
}

const styles = StyleSheet.create({
  root: { gap: 4, alignItems: 'flex-start', maxWidth: '100%' },
  inline: { flexDirection: 'row', direction: 'ltr', flexWrap: 'wrap', alignItems: 'baseline', gap: 6, maxWidth: '100%' },
  digits: { direction: 'ltr', maxWidth: '100%' },
  stacked: { flexDirection: 'column', alignItems: 'flex-start', gap: 0 },
  stackedArabic: { alignItems: 'flex-end' },
  tight: { gap: 1 },
  figure: { fontFamily: Fonts.sansSemi, fontVariant: ['tabular-nums'], flexShrink: 0, maxWidth: '100%', writingDirection: 'ltr' },
  prefix: { fontFamily: Fonts.sansMedium },
  sign: { fontFamily: Fonts.sansSemi },
});
