import { Platform, StyleSheet, TextInput, useWindowDimensions, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { ThemedText, type TextType } from '@/components/themed-text';
import { Fonts, Spacing } from '@/constants/theme';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useTheme } from '@/hooks/use-theme';
import { useLedgerMoney, useMoneyLocaleKey } from '@/hooks/use-ledger-money';
import { useMoneyFormat, type MoneyFormat } from '@/hooks/use-money-format';
import { scaleTextStyleForE2E } from '@/lib/e2e-font-scale';
import { moneyCodeRun } from '@/lib/money-code-run';
import { useLanguage } from '@/hooks/use-language';
import { figureFontMultiplier, MIN_FIGURE_SCALE } from '@/lib/large-text-figure';
import { ledgerCurrencyDisplay } from '@/lib/markets';
import { currencyDisplayLabel, currencyPlacement, type LedgerMoneySpec } from '@/lib/ledger-money';

type Sign = 'none' | 'auto' | 'minus' | 'plus';

interface MoneyProps {
  fils: number;
  /** Explicit ledger denomination for reactive surfaces such as restored Home. */
  moneySpec?: LedgerMoneySpec;
  type?: TextType;
  /** Colour of the figure. Defaults to ink. */
  color?: string;
  /** Colour of the currency label. Defaults to the theme's textSecondary (for the sheet); bands pass their own. */
  currencyColor?: string;
  sign?: Sign;
  decimals?: boolean;
  /** The demoted currency prefix. On by default. */
  prefix?: boolean;
  style?: StyleProp<ViewStyle>;
  /**
   * Horizontal padding and borders around a hero figure beyond the screen's
   * own gutters (a card's inset), so Larger Text fits it to the real width.
   */
  fitInset?: number;
  /**
   * For a fixed-width tile only (its parent sets the width): the currency may
   * take its own line when the pair cannot fit, so the digits keep the tile's
   * whole width. Elsewhere the pair is one line (see Money).
   */
  wrapCurrency?: boolean;
}

function signGlyph(fils: number, sign: Sign): string {
  switch (sign) {
    case 'minus':
      return '−';
    case 'plus':
      return '+';
    case 'auto':
      return fils < 0 ? '−' : '+';
    default:
      return fils < 0 ? '−' : '';
  }
}

/*
 * The device number conventions are module state that React cannot see, and
 * React Compiler memoizes each call below on its arguments. The locale key is
 * an argument only so a device settings change invalidates those memos; the
 * formatting itself reads the conventions ledger-money.ts has applied.
 */
function figureText(
  { formatAmount, formatMinorUnits }: MoneyFormat['say'],
  fils: number,
  denomination: LedgerMoneySpec | null,
  decimals: boolean | undefined,
  _localeKey: string,
): string {
  return denomination
    ? formatMinorUnits(Math.round(Math.abs(fils)), denomination, { decimals })
    : formatAmount(Math.abs(fils), { decimals });
}
const placementFor = (currency: string, _localeKey: string) => currencyPlacement(currency);
const labelFor = (code: string, _localeKey: string) => currencyDisplayLabel(code);

/**
 * The visual currency label: an unambiguous symbol in the device locale
 * ("€", "₹", "CA$"), else the ISO code. AED and SAR always show their code.
 * Screen readers hear the ISO code, never a bare symbol.
 */
function CurrencyPrefix({ label, color, isoCode = false, sign, signColor }: {
  label?: string;
  color?: string;
  isoCode?: boolean;
  /** Drawn first, "+AED": as small as the currency (a big dash would float over it), in the figure's colour. */
  sign?: string;
  signColor?: string;
}) {
  const ledgerMoney = useLedgerMoney();
  const localeKey = useMoneyLocaleKey();
  const code = label ?? ledgerMoney?.currency ?? ledgerCurrencyDisplay();
  const shown = isoCode ? code : labelFor(code, localeKey);
  return (
    <ThemedText themeColor="textSecondary" style={[styles.currencyPrefix, color ? { color } : undefined]}
      accessibilityLabel={code}>
      {sign ? <><ThemedText style={[styles.currencyPrefix, styles.sign, signColor ? { color: signColor } : undefined]}>{sign}</ThemedText>{shown}</> : shown}
    </ThemedText>
  );
}

/** react-native-web passes this through to CSS; native Text has numberOfLines instead. */
const WEB_NO_WRAP = { whiteSpace: 'nowrap' } as unknown as TextStyle;

/** Base size and ramp cap of the hero figure types (see ThemedText RAMP_CAP). */
const HERO_FIGURE: Partial<Record<TextType, { size: number; cap: number }>> = {
  display: { size: 36, cap: 1.75 },
  sheetAmount: { size: 34, cap: 1.75 },
  amount: { size: 32, cap: 1.8 },
};
/** figureFontMultiplier for the hero figure types (see src/lib/large-text-figure.ts). */
function heroFigureMultiplier(
  chars: number,
  type: TextType,
  availableWidth: number,
  fontScale: number,
): number | undefined {
  const hero = HERO_FIGURE[type];
  if (!hero) return undefined;
  return figureFontMultiplier(chars, hero.size, hero.cap, availableWidth, fontScale);
}

/** heroFigureMultiplier for a figure laid across the screen's content width. */
export function useHeroFigureMultiplier(text: string, type: TextType, inset = 0): number | undefined {
  const { width, fontScale } = useWindowDimensions();
  // Screen gutters (2 × 18) plus a little slack, plus any card inset.
  return heroFigureMultiplier(text.length, type, width - 48 - inset, fontScale);
}

/**
 * A money figure with its currency demoted in `textSecondary`,
 * sitting on the amount's baseline, so the digits carry the line. A sign leads
 * the whole amount ("+AED 7,993.64", "−1.234,56 €") and is said with the number.
 */
export function Money({
  fils,
  moneySpec,
  type = 'small',
  color,
  currencyColor,
  sign = 'none',
  decimals,
  prefix = true,
  style,
  fitInset,
  wrapCurrency = false,
}: MoneyProps) {
  const language = useLanguage();
  const contextMoney = useLedgerMoney();
  const localeKey = useMoneyLocaleKey();
  const format = useMoneyFormat();
  const denomination = moneySpec ?? contextMoney;
  const currency = denomination?.currency ?? ledgerCurrencyDisplay();
  const value = figureText(format, fils, denomination, decimals, localeKey);
  const glyph = format.hidden ? '' : signGlyph(fils, sign);
  const amount = `${glyph}${value}`;
  const said = format.hidden ? format.say.formatAmount(fils) : amount;
  const label = prefix ? moneyCodeRun(said, currency, language) : said;
  // The locale's own pattern: "1.234,56 €" in de-DE, "$1,234.56" in en-US;
  // Arabic keeps one number-then-ISO-code run, matching inline ledger text. The screen
  // reader label always uses the ISO code.
  const placement = language === 'ar' ? { position: 'after' as const, spaced: true } : placementFor(currency, localeKey);
  const signFirst = prefix && placement.position === 'before';
  const currencyNode = prefix ? <CurrencyPrefix label={currency} color={currencyColor} isoCode={language === 'ar'}
    sign={signFirst ? glyph : undefined} signColor={color} /> : null;
  const fitMultiplier = useHeroFigureMultiplier(amount, type, fitInset);
  // A figure has no good place to break: "AED 1,752.6" over "7" is a wrong
  // number, and "$" over "24,681" reads as two things. On iOS and Android the
  // currency and the digits are one line that never wraps; a pair wider than
  // its box shrinks the digits to fit (never below 60%) instead. A wrapping
  // row sized to its own content let Yoga break the pair with room to spare
  // (build 195: Accounts rows and category limits drew "$" above the amount).
  // A fixed-width tile opts in to `wrapCurrency`: its width is the tile's, so
  // the currency wraps only when the pair truly cannot fit, and the digits keep
  // the whole width. On the web the figure stays on one line and the currency
  // may wrap; at the accessibility sizes the row around it already stacks the
  // figure on its own line at full width, so the web keeps its wrap there.
  const large = useLargeTextLayout();
  const oneLine = Platform.OS !== 'web' && !wrapCurrency;
  const figure = (
    <ThemedText type={type} tabular maxFontSizeMultiplier={fitMultiplier}
      numberOfLines={Platform.OS === 'web' ? undefined : 1}
      adjustsFontSizeToFit={Platform.OS !== 'web'} minimumFontScale={MIN_FIGURE_SCALE}
      style={[oneLine ? styles.fit : styles.value, Platform.OS === 'web' && !large && WEB_NO_WRAP, color ? { color } : undefined]}>
      {signFirst ? value : amount}
    </ThemedText>
  );
  const [first, second] = placement.position === 'after' ? [figure, currencyNode] : [currencyNode, figure];
  return (
    <View accessible accessibilityRole="text" accessibilityLabel={label}
      style={[styles.inline, oneLine && styles.oneLine, { direction: 'ltr' }, language === 'ar' && styles.arabicStart,
        !placement.spaced && styles.tight, style]}>
      {first}
      {second}
    </View>
  );
}

interface AmountFieldProps {
  label: string;
  value: string;
  onChangeText: (next: string) => void;
  /** 38 on the new-entry sheet, 34 in the limit editor. */
  fontSize?: number;
  helper?: string;
  autoFocus?: boolean;
}

/**
 * The amount input: caps label, demoted currency, a big mono figure on a
 * 1.5px ink underline with a primary caret.
 */
export function AmountField({
  label,
  value,
  onChangeText,
  fontSize = 38,
  helper,
  autoFocus,
}: AmountFieldProps) {
  const theme = useTheme();
  return (
    <View style={styles.field}>
      <ThemedText type="micro" themeColor="textTertiary">
        {label}
      </ThemedText>
      <View style={[styles.fieldRow, { borderBottomColor: theme.text }]}>
        <CurrencyPrefix />
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={onChangeText}
          keyboardType="decimal-pad"
          autoFocus={autoFocus}
          placeholder="0"
          placeholderTextColor={theme.textTertiary}
          selectionColor={theme.primary}
          cursorColor={theme.primary}
          // The entry figure follows the hero ramp (ThemedText RAMP_CAP):
          // 38pt × 3.1 would leave room for four digits on a phone.
          maxFontSizeMultiplier={AMOUNT_INPUT_CAP}
          style={scaleTextStyleForE2E([
            styles.input,
            {
              color: theme.text,
              fontSize,
              lineHeight: fontSize * 1.1,
              letterSpacing: fontSize * -0.02,
            },
          ], undefined, AMOUNT_INPUT_CAP)}
        />
      </View>
      {helper && (
        <ThemedText type="meta" themeColor="textTertiary">
          {helper}
        </ThemedText>
      )}
    </View>
  );
}

const AMOUNT_INPUT_CAP = 1.75;

const styles = StyleSheet.create({
  // The demoted currency: 15px mono in textSecondary, on the amount's baseline.
  currencyPrefix: {
    fontFamily: Fonts.sansMedium,
    fontSize: 15,
    lineHeight: 19,
    flexShrink: 0,
  },
  sign: { fontFamily: Fonts.sansSemi },
  inline: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: Spacing.two - 2,
  },
  // Native default: currency and digits on one line, bounded by the column.
  oneLine: { flexWrap: 'nowrap', maxWidth: '100%' },
  tight: { gap: 1 },
  // The row runs left to right in every language; one as wide as its column still starts where Arabic does.
  arabicStart: { justifyContent: 'flex-end' },
  value: { flexShrink: 0, maxWidth: '100%' },
  // The digits give way to the currency beside them and shrink to fit (adjustsFontSizeToFit).
  fit: { flexShrink: 1, minWidth: 0 },
  field: {
    gap: Spacing.two,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.two,
    borderBottomWidth: 1.5,
    paddingBottom: Spacing.two,
  },
  input: {
    flex: 1,
    padding: 0,
    fontFamily: Fonts.monoSemi,
    fontVariant: ['tabular-nums'],
  },
});
