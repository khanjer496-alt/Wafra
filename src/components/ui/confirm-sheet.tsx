import React from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ActionPair } from '@/components/ui/band/action-pair';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Spacing, type BandPalette } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { t } from '@/lib/i18n';

interface ConfirmSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Runs on cancellation or dismissal, but never on confirmation. */
  onCancel?: () => void;
  /**
   * The question, verbatim — the string that used to be the alert's title.
   * Drawn as the sheet's own heading rather than in the caps header, because
   * the header is uppercased and "MARK “DEWA” AS PAID?" is a shout.
   */
  question: string;
  /** The one line under it: what confirming actually does. */
  body?: string;
  /** Label on the committing button. Also names the sheet unless `title` says otherwise. */
  confirmLabel: string;
  /** Overrides the caps label in the sheet header. */
  title?: string;
  /** Overrides the way out. Defaults to the shared Cancel. */
  cancelLabel?: string;
  /** Tints the committing button as a loss: delete, remove, erase. */
  destructive?: boolean;
  /** The band of the screen it stands over. Home's neutral ink when left out. */
  palette?: BandPalette;
  onConfirm: () => void;
}

/**
 * Confirm or cancel, with a destructive variant. The other half of ChoiceSheet:
 * that one PICKS from a list, this one GATES one action.
 *
 * It exists for the same reason ChoiceSheet does, and the cost of not having it
 * was higher. On react-native-web `Alert.alert` is `static alert() {}` — an
 * empty method, no dialog, no warning, no throw — so every action whose only
 * path ran through an alert's button array was inert in the web export. For a
 * picker that meant a row that opened nothing; for a confirmation it meant
 * "Mark paid", "Pay", "Delete" and "Remove" doing nothing at all, silently,
 * with the store call sitting unreachable inside `onPress` of an alert button
 * that was never drawn. A dead confirm reads as a broken app, and the user's
 * next move is to tap it again.
 *
 * So the confirmation is drawn, not delegated. Its two buttons are the app's
 * one pair (`ActionPair`): Cancel quiet on the reading-first side in both
 * writing directions, the commit at the end, and the commit on top when they
 * stack.
 */
export function ConfirmSheet({
  visible,
  onClose,
  onCancel,
  question,
  body,
  confirmLabel,
  title,
  cancelLabel,
  destructive,
  palette,
  onConfirm,
}: ConfirmSheetProps) {
  const language = useLanguage();
  const home = useBand('home');

  // Close first, then commit. The sheet is gone before the store dispatches, so
  // a caller that unmounts on its own action — the card sheet closes itself
  // after filing the payment — never animates a sheet out of a tree that has
  // already been thrown away.
  const commit = () => {
    onClose();
    onConfirm();
  };

  const cancel = () => {
    onClose();
    onCancel?.();
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={cancel}
      title={title ?? confirmLabel}
      footer={
        <ActionPair
          palette={palette ?? home}
          action={{ label: confirmLabel, onPress: commit, haptic: 'commit', destructive }}
          wayOut={{ label: cancelLabel ?? t('cancel', language), onPress: cancel }}
        />
      }>
      <View style={styles.copy}>
        <ThemedText type="subtitle" accessibilityRole="header">
          {question}
        </ThemedText>
        {body && (
          <ThemedText type="small" themeColor="textSecondary">
            {body}
          </ThemedText>
        )}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  copy: {
    gap: Spacing.two,
  },
});
