import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Spacing, type BandPalette } from '@/constants/theme';
import { useLanguage } from '@/hooks/use-language';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import type { TransferAnswer } from '@/lib/transfer-answer';
import { transferActivityCopy } from '@/lib/transfer-activity-copy';

const ORDER: TransferAnswer[] = ['own', 'external', 'none'];

/**
 * The one transfer question. Buttons on the question card, radio rows in the detail sheet.
 * Tapping the answer that is already selected does nothing: re-saving it would write a
 * decision the row did not have, which is not a no-op for every row (card payments).
 */
/* Gold (`statusNear`) marks the selected radio row; it is the same gold on every band. */
export function TransferAnswerChoices({ incoming, value, onChange, palette, layout, linkedLabel, suggestion, suggestionDetail, disabled }: {
  /** 'mixed' when one answer is given to money in and money out together (a selection). */
  incoming: boolean | 'mixed'; value: TransferAnswer | null; onChange: (answer: TransferAnswer) => void;
  /**
   * 'buttons': three side by side (select mode's footer). 'stack': full-width rows, each saying what
   * the answer does (the question card). 'radios': the detail sheet's radio rows.
   */
  palette: BandPalette; layout: 'buttons' | 'stack' | 'radios'; linkedLabel?: string;
  /**
   * The likely other side ("Linked to ADCB Credit Card ••7720"): a matching
   * entry on another of the person's accounts or cards. Shown under the own
   * answer while it is a suggestion; `linkedLabel` replaces it once linked.
   */
  suggestion?: string;
  /** The matching entry itself (what it was, when, how much), shown with the suggestion. */
  suggestionDetail?: string;
  disabled?: boolean;
}) {
  const words = transferActivityCopy(useLanguage()).answers;
  const large = useLargeTextLayout();
  const labels = incoming === 'mixed' ? words.mixed : incoming ? words.in : words.out;
  const effect = (answer: TransferAnswer) => answer === 'none' ? words.effect.none
    : incoming === 'mixed' ? words.mixedEffect[answer] : words.effect[answer](incoming);
  if (layout === 'stack') {
    return <View accessibilityRole="radiogroup" style={styles.stackList}>
      {ORDER.map((answer, i) => {
        const lead = i === 0;
        return <Pressable key={answer} testID={`transfer-answer-${answer}`} disabled={disabled}
          accessibilityRole="radio" accessibilityState={{ checked: value === answer, disabled: !!disabled }} aria-checked={value === answer}
          accessibilityLabel={`${labels[answer]}. ${effect(answer)}`}
          onPress={() => { if (answer !== value) onChange(answer); }}
          style={({ pressed }) => [styles.stackRow, lead ? { backgroundColor: palette.fill }
            : { backgroundColor: palette.sheet, borderWidth: 1, borderColor: palette.rule },
          { opacity: pressed || disabled ? 0.7 : 1 }]}>
          <View style={styles.radioText}>
            <ThemedText type="smallBold" style={{ color: lead ? palette.onFill : palette.text }}>{labels[answer]}</ThemedText>
            <ThemedText type="meta" style={{ color: lead ? palette.onFill : palette.textSecondary, opacity: lead ? 0.85 : 1 }}>{effect(answer)}</ThemedText>
          </View>
          <Icon name="chevron-right" size={16} color={lead ? palette.onFill : palette.textSecondary} />
        </Pressable>;
      })}
    </View>;
  }
  if (layout === 'buttons') {
    return <View accessibilityRole="radiogroup" style={[styles.buttons, large && styles.stack]}>
      {ORDER.map((answer, i) => <Pressable key={answer} testID={`transfer-answer-${answer}`} disabled={disabled}
        accessibilityRole="radio" accessibilityState={{ checked: value === answer, disabled: !!disabled }} aria-checked={value === answer}
        accessibilityLabel={`${labels[answer]}. ${effect(answer)}`}
        onPress={() => { if (answer !== value) onChange(answer); }}
        style={({ pressed }) => [styles.button, large && styles.buttonLarge,
          i === 0 ? { backgroundColor: palette.fill }
            : { backgroundColor: palette.sheet, borderWidth: 1, borderColor: palette.textSecondary },
          { opacity: pressed || disabled ? 0.7 : 1 }]}>
        <ThemedText inControl type="smallBold" style={{ color: i === 0 ? palette.onFill : palette.text, textAlign: 'center' }}>{labels[answer]}</ThemedText>
      </Pressable>)}
    </View>;
  }
  return <View accessibilityRole="radiogroup" style={styles.radios}>
    {ORDER.map(answer => {
      const on = value === answer;
      return <View key={answer}>
        <Pressable testID={`transfer-answer-${answer}`} disabled={disabled}
          accessibilityRole="radio" accessibilityState={{ checked: on, disabled: !!disabled }} aria-checked={on}
          accessibilityLabel={[labels[answer], effect(answer),
            ...(answer === 'own' && suggestion && !(on && linkedLabel) ? [suggestion, suggestionDetail, words.suggestedOnly] : [])]
            .filter(Boolean).join('. ')}
          onPress={() => { if (!on) onChange(answer); }}
          style={({ pressed }) => [styles.radioRow, { backgroundColor: palette.card,
            borderColor: on ? palette.statusNear : palette.rule, opacity: pressed || disabled ? 0.75 : 1 }]}>
          <View style={[styles.radio, { borderColor: on ? palette.statusNear : palette.textSecondary }]}>
            {on ? <View style={[styles.radioDot, { backgroundColor: palette.statusNear }]} /> : null}
          </View>
          <View style={styles.radioText}>
            <ThemedText type="smallBold">{labels[answer]}</ThemedText>
            <ThemedText type="meta" themeColor="textSecondary">{effect(answer)}</ThemedText>
            {answer === 'own' && suggestion && !(on && linkedLabel) ? <View testID="transfer-answer-own-suggestion" style={styles.suggestion}>
              <ThemedText type="meta" style={{ color: palette.tint }}>{suggestion}</ThemedText>
              {suggestionDetail ? <ThemedText type="meta" selectable style={{ color: palette.text }}>{suggestionDetail}</ThemedText> : null}
              <ThemedText type="meta" themeColor="textSecondary">{words.suggestedOnly}</ThemedText>
            </View> : null}
          </View>
        </Pressable>
        {answer === 'own' && on && linkedLabel
          ? <ThemedText type="meta" themeColor="textSecondary" style={styles.linked}>{linkedLabel}</ThemedText> : null}
      </View>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  buttons: { flexDirection: 'row', gap: Spacing.two },
  stack: { flexDirection: 'column' },
  button: { flex: 1, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.two, paddingVertical: Spacing.two },
  buttonLarge: { flex: 0, alignSelf: 'stretch' },
  radios: { gap: Spacing.two },
  stackList: { gap: Spacing.two },
  stackRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderRadius: 14,
    paddingHorizontal: Spacing.three, paddingVertical: Spacing.two + 2 },
  radioRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 4, paddingHorizontal: Spacing.three - 2,
    paddingVertical: Spacing.two + 2, borderRadius: 14, borderWidth: 1.5 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  radioText: { flex: 1, minWidth: 0, gap: 0 },
  linked: { paddingStart: Spacing.three, paddingTop: Spacing.one },
  suggestion: { gap: 2, paddingTop: 2 },
});
