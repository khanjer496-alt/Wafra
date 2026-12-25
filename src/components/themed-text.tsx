import { isValidElement, useMemo, type ReactNode } from 'react';
import { Platform, StyleSheet, Text, type StyleProp, type TextProps, type TextStyle } from 'react-native';

import { Fonts, ThemeColor } from '@/constants/theme';
import { useFontScale } from '@/hooks/use-font-scale';
import { useLanguage } from '@/hooks/use-language';
import { spokenAmounts } from '@/hooks/use-money-format';
import { useTheme } from '@/hooks/use-theme';
import { E2E_FONT_SCALE, scaleTextStyleForE2E } from '@/lib/e2e-font-scale';
import { hasArabicScript } from '@/lib/i18n';

export type TextType =
  | 'default'
  | 'display'
  | 'amount'
  | 'sheetAmount'
  | 'title'
  | 'heading'
  | 'small'
  | 'smallBold'
  | 'meta'
  | 'micro'
  | 'nano'
  | 'subtitle'
  | 'link'
  | 'linkPrimary'
  | 'code';

type ThemedTextProps = TextProps & {
  type?: TextType;
  themeColor?: ThemeColor;
  /**
   * Marks this as a money figure. Beyond tabular numerals it uses Geist Mono at the same weight. Stable-width figures are part of Ledger & Light.
   */
  tabular?: boolean;
  /** The label of a button, a chip or a letter tile, which stands in the middle of its shape (see KUFI_MIDDLE). */
  inControl?: boolean;
};

export function ThemedText({
  style,
  type = 'default',
  themeColor,
  tabular,
  inControl,
  ...rest
}: ThemedTextProps) {
  const theme = useTheme();
  const language = useLanguage();
  const fontScale = useFontScale();
  const color = themeColor ?? (type === 'linkPrimary' ? 'primary' : 'text');
  // This is the hottest render path in the app (every text node, every list
  // row). The regex walk over children only needs to run again when the
  // children themselves change, which for a static label is never.
  const childrenArabic = useMemo(() => holdsArabic(rest.children), [rest.children]);
  const marks = useMemo(() => (childrenArabic && Platform.OS === 'ios' ? highestMark(rest.children) : 0), [childrenArabic, rest.children]);
  const arabic = childrenArabic || (language === 'ar' && !tabular);

  const words: StyleProp<TextStyle> = [
    { color: theme[color] },
    Platform.OS === 'ios' && styles.fromTheStart,
    styles[type],
    arabic && {
      fontFamily: ARABIC_FOR_WEIGHT[WEIGHT_OF[type]],
      // Tracking breaks cursive joins; uppercase has no meaning in Arabic.
      letterSpacing: 0,
      textTransform: 'none',
      writingDirection: 'rtl',
      lineHeight: Math.max(styles[type].lineHeight ?? 0, Math.ceil((styles[type].fontSize ?? 15) * 1.5)),
    },
    tabular && styles.tabular,
    tabular && !arabic && { fontFamily: TABULAR_FOR_WEIGHT[WEIGHT_OF[type]] },
    style,
    // LAST, because the caller's `style` is the thing it is answering.
    arabic && arabicRescue(style, rest.children, type),
  ];

  // The caller's own cap wins; otherwise the display sizes follow Apple's ramp.
  const maxFontSizeMultiplier = rest.maxFontSizeMultiplier !== undefined
    ? rest.maxFontSizeMultiplier : RAMP_CAP[type];
  const composed = arabic && Platform.OS === 'ios' && (inControl || marks > 0)
    ? [words, placedOnIphone(words, marks, inControl === true, rest.allowFontScaling === false ? 1 : Math.min(fontScale, maxFontSizeMultiplier || fontScale))] : words;

  return (
    <Text
      key={fontScale}
      allowFontScaling
      style={E2E_FONT_SCALE === null
        ? composed
        : scaleTextStyleForE2E(composed, rest.allowFontScaling, maxFontSizeMultiplier)}
      accessibilityLabel={amountLabel(rest.children)}
      {...rest}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
    />
  );
}

/**
 * How far each display size may grow under Larger Text.
 *
 * iOS Dynamic Type does not scale every style by the same factor: at the
 * largest accessibility size Body grows 17 → 53pt (3.1x) while Large Title
 * grows only 34 → 60pt (1.76x), Title 1 28 → 58pt (2.07x) and Title 3
 * 20 → 55pt (2.75x) (Apple HIG,
 * "Typography", Dynamic Type sizes). A single `fontScale` multiplies every
 * React Native Text alike, which made the 36pt hero figure 112pt at AX4 —
 * three digits to a line. These caps restore the system ramp: the large
 * styles still end up larger than body text at every size, and nothing at or
 * below Body (all copy, labels, row figures) is capped at all. `heading` is
 * held a little under Title 3 (2.4x) so a twelve-letter word ("transactions")
 * still fits one line of a 375pt phone instead of breaking mid-word.
 */
const RAMP_CAP: Partial<Record<TextType, number>> = {
  display: 1.75,
  sheetAmount: 1.75,
  amount: 1.8,
  title: 2,
  heading: 2.4,
  subtitle: 2.75,
};

/**
 * The Arabic face put back over a call site that pinned a Latin one.
 *
 * `style` is applied after everything above it, which is the right rule for
 * colour and size and a silent disaster for the family: the bundled Geist cuts
 * have NO Arabic coverage — every codepoint in the block maps to .notdef — so
 * `style={{ fontFamily: Fonts.sansSemi }}` on a translated string does not
 * merely look off-house, it draws empty boxes. Onboarding and the storage
 * recovery screen both do this, in their own StyleSheets, which means the FIRST
 * screen an Arabic phone ever shows was unreadable.
 *
 * Reapplying the Arabic face unconditionally would be the wrong cure: the
 * wordmark ("Wafra", pinned to Geist SemiBold) and the currency prefix (pinned
 * to Geist Mono beside a figure) are Latin text that should stay in a Latin
 * face even on an Arabic phone. So the question this asks is not "is the app in
 * Arabic" but "is THIS string Arabic in a font that cannot draw it".
 *
 * The negative tracking goes with it. Geist's display sizes carry up to -1.4px
 * of letter-spacing; Arabic is cursive, and tracking pulls the joins apart.
 */
function arabicRescue(
  style: StyleProp<TextStyle>,
  children: ReactNode,
  type: TextType,
): TextStyle | false {
  const pinned = StyleSheet.flatten(style) as TextStyle | undefined;
  if (!pinned) return false;
  const family = typeof pinned.fontFamily === 'string' ? pinned.fontFamily : undefined;
  const latinFace = family !== undefined &&
    (family.startsWith('Geist') || Object.prototype.hasOwnProperty.call(ARABIC_FOR_FACE, family));
  if (!holdsArabic(children)) return false;
  const fix: TextStyle = {
    letterSpacing: 0,
    lineHeight: Math.max(pinned.lineHeight ?? styles[type].lineHeight ?? 0,
      Math.ceil((pinned.fontSize ?? styles[type].fontSize ?? 15) * 1.5)),
  };
  if (latinFace) fix.fontFamily = ARABIC_FOR_FACE[family] ?? ARABIC_FOR_WEIGHT[WEIGHT_OF[type]];
  return fix;
}

/**
 * How far below the top of its line an iPhone draws the middle of the Arabic
 * letters' own line, in ems. Noto Kufi Arabic is 1.9 times its size high, our
 * lines are 1.5, and iOS takes the difference off the top: the words stand two
 * or three points above the middle. In a row of text that is even; in a button
 * it shows. A line at least as high as the face's own is centred by itself.
 */
const KUFI_MIDDLE = 0.9485;
/** Below the letters' foot the face keeps this much of its size, whatever the line's height. */
const KUFI_BELOW = 0.615;
/** How high the vowel marks and the hamza stand above the foot of the letters, in ems. */
const MARK_TOP = 1.1, HAMZA_TOP = 0.98;

/** 0 when nothing in the text rises above the letters themselves. */
function highestMark(node: ReactNode): number {
  if (typeof node === 'string') return /[\u064B-\u065F\u0670]/u.test(node) ? MARK_TOP : /[\u0622\u0623]/u.test(node) ? HAMZA_TOP : 0;
  if (Array.isArray(node)) return Math.max(0, ...node.map(highestMark));
  return isValidElement(node) ? highestMark((node.props as { children?: ReactNode }).children) : 0;
}

/**
 * What an iPhone needs to be told about this face.
 *
 * It draws nothing outside the text's own frame, and it takes the height our
 * lines lack off the top: the first line of a text lost its shadda and its
 * tanween ("تعذّرت", "يومياً"). The frame gets that much more room above,
 * gives it back below and moves up by it, so nothing else on the page moves,
 * in a row that lines up its baselines either.
 */
function placedOnIphone(words: StyleProp<TextStyle>, mark: number, inControl: boolean, scale: number): TextStyle | false {
  const { fontFamily, fontSize = 15, lineHeight = 0, position, top, padding, paddingVertical, paddingTop, margin, marginVertical, marginBottom } =
    StyleSheet.flatten(words);
  if (fontFamily !== Fonts.arabic && fontFamily !== Fonts.arabicBold) return false;
  const lowered = inControl ? Math.max(0, Math.round((KUFI_MIDDLE * fontSize - lineHeight / 2) * scale)) : 0;
  const room = mark > 0 ? Math.ceil(((mark + KUFI_BELOW) * fontSize - lineHeight) * scale) : 0;
  const above = paddingTop ?? paddingVertical ?? padding ?? 0, below = marginBottom ?? marginVertical ?? margin ?? 0;
  if (room <= 0 || position === 'absolute' || top !== undefined || typeof above !== 'number' || above >= room || typeof below !== 'number') {
    return inControl ? { top: lowered } : false;
  }
  return { paddingTop: above + room, marginBottom: below - room, top: lowered - room };
}

/** How to say a line whose amounts are drawn differently (hidden, or a sign before the currency); nothing for every other line. */
function amountLabel(children: ReactNode): string | undefined {
  const line = typeof children === 'string' ? children
    : Array.isArray(children) && children.every((child) => typeof child !== 'object' || child === null)
      ? children.filter((child) => typeof child === 'string' || typeof child === 'number').join('') : '';
  const said = spokenAmounts(line);
  return said === line ? undefined : said;
}

/** Is any of this node's own text Arabic? */
function holdsArabic(node: ReactNode): boolean {
  if (typeof node === 'string') return hasArabicScript(node);
  if (Array.isArray(node)) return node.some(holdsArabic);
  if (isValidElement(node)) {
    return holdsArabic((node.props as { children?: ReactNode }).children);
  }
  return false;
}

/**
 * Which weight tier each type sits at, so `tabular` can pick the matching mono
 * cut. Android silently ignores `fontWeight` on a bundled family, so weight is
 * only ever expressed as a family name.
 */
const WEIGHT_OF: Record<TextType, 'regular' | 'medium' | 'semi'> = {
  default: 'regular',
  display: 'semi',
  amount: 'semi',
  sheetAmount: 'semi',
  title: 'semi',
  heading: 'semi',
  small: 'medium',
  smallBold: 'semi',
  meta: 'regular',
  micro: 'medium',
  nano: 'medium',
  subtitle: 'semi',
  link: 'medium',
  linkPrimary: 'medium',
  code: 'regular',
};

const TABULAR_FOR_WEIGHT = {
  regular: Fonts.mono,
  medium: Fonts.monoMedium,
  semi: Fonts.monoSemi,
} as const;

const ARABIC_FOR_WEIGHT = {
  regular: Fonts.arabic,
  medium: Fonts.arabic,
  semi: Fonts.arabicBold,
} as const;

/**
 * The Arabic cut that stands in for a pinned Latin one, weight for weight, so
 * a rescued heading is still heavier than the sentence under it.
 */
const ARABIC_FOR_FACE: Record<string, string> = {
  [Fonts.sans]: Fonts.arabic,
  [Fonts.sansMedium]: Fonts.arabic,
  [Fonts.sansSemi]: Fonts.arabicBold,
  [Fonts.mono]: Fonts.arabic,
  [Fonts.monoMedium]: Fonts.arabic,
  [Fonts.monoSemi]: Fonts.arabicBold,
};

// Tracking is given in ems by the design; at these sizes that lands on the
// pixel values below.
const styles = StyleSheet.create<Record<TextType | 'tabular' | 'fromTheStart', TextStyle>>({
  /**
   * An iPhone lines text up by its own script: an Arabic shop's name stood on
   * the right of an English list, and a bare number on the left of an Arabic
   * one. Android goes by the layout, and so does this: React Native turns
   * 'left' into the right by itself where the layout runs from right to left.
   */
  fromTheStart: { textAlign: 'left' },
  /** Hero amount — the one figure a screen exists to show. */
  display: {
    fontFamily: Fonts.monoSemi,
    fontSize: 36,
    lineHeight: 44,
    letterSpacing: -0.6,
  },
  /** Screen amount: Wallet net worth, a card's outstanding. */
  amount: {
    fontFamily: Fonts.monoSemi,
    fontSize: 32,
    lineHeight: 40,
    letterSpacing: -0.5,
  },
  /** The figure inside a bottom sheet. */
  sheetAmount: {
    fontFamily: Fonts.monoSemi,
    fontSize: 34,
    lineHeight: 38,
    letterSpacing: -0.7,
  },
  /** Screen title. */
  title: {
    fontFamily: Fonts.sansSemi,
    fontSize: 28,
    lineHeight: 36,
    letterSpacing: -0.4,
  },
  /** Sheet title, and any heading that sits above a divided list. */
  subtitle: {
    fontFamily: Fonts.sansSemi,
    fontSize: 18,
    lineHeight: 22,
    letterSpacing: -0.36,
  },
  heading: {
    fontFamily: Fonts.sansSemi,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.4,
  },
  /** Body copy. */
  default: {
    fontFamily: Fonts.sans,
    fontSize: 16,
    lineHeight: 24,
  },
  /** Row title. */
  small: {
    fontFamily: Fonts.sansMedium,
    fontSize: 15,
    lineHeight: 22,
  },
  /** Row title that carries weight, and — with `tabular` — the row figure. */
  smallBold: {
    fontFamily: Fonts.sansSemi,
    fontSize: 15,
    lineHeight: 22,
  },
  /** The second line of a row: category, account, date. */
  meta: {
    fontFamily: Fonts.sans,
    fontSize: 13,
    lineHeight: 20,
  },
  /** Caps section label. */
  micro: {
    fontFamily: Fonts.sansMedium,
    fontSize: 12.5,
    lineHeight: 15,
    letterSpacing: 0.55,
    textTransform: 'uppercase',
  },
  /** The smallest caps label — chart axes, tab labels, urgency tags. */
  nano: {
    fontFamily: Fonts.sansMedium,
    fontSize: 12,
    lineHeight: 14,
    letterSpacing: 0.55,
    textTransform: 'uppercase',
  },
  link: {
    fontFamily: Fonts.sansMedium,
    fontSize: 14,
    lineHeight: 21,
  },
  linkPrimary: {
    fontFamily: Fonts.sansMedium,
    fontSize: 14,
    lineHeight: 21,
  },
  code: {
    fontFamily: Fonts.mono,
    fontSize: 12,
    lineHeight: 18,
  },
  tabular: {
    fontVariant: ['tabular-nums'],
  },
});
