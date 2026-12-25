import React, { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { EButton } from '@/components/ui/band/e-button';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Chip } from '@/components/ui/controls';
import { DateField } from '@/components/ui/date-field';
import { Spacing, type BandPalette } from '@/constants/theme';
import { useLanguage } from '@/hooks/use-language';
import { isEnteredDate } from '@/lib/date-entry';
import { dateEntryCopy } from '@/lib/date-entry-copy';
import { daysBetweenISO, shiftISO, shortDateWithYear, toISODate } from '@/lib/format';
import { t } from '@/lib/i18n';

/** Today and the three days before it, by how many days ago. */
function recentDays(): string[] {
  return [t('today'), t('yesterday'), t('twoDaysAgo'), t('threeDaysAgo')];
}

/** A manual entry's day in words: "Yesterday", or "5 Nov" further back. */
export function entryDateLabel(date: string): string {
  return recentDays()[daysBetweenISO(date, toISODate(new Date()))] ?? shortDateWithYear(date);
}

/** When a manual entry happened: one tap for the last few days, the calendar for any day before. */
export function EntryDateSheet({ visible, onClose, value, onSelect, palette }: {
  visible: boolean;
  onClose: () => void;
  /** The entry's day, YYYY-MM-DD. */
  value: string;
  onSelect: (date: string) => void;
  palette: BandPalette;
}) {
  const words = dateEntryCopy[useLanguage()];
  const today = toISODate(new Date());
  // Typed on the web and not a day yet: shown as typed, and Done waits.
  const [unread, setUnread] = useState<string | null>(null);
  const close = () => { setUnread(null); onClose(); };
  return (
    <BottomSheet visible={visible} onClose={close} title={t('when')} testID="date-picker-sheet" palette={palette}
      footer={<EButton palette={palette} label={words.done} disabled={unread !== null} onPress={close} testID="date-picker-done" />}>
      <View style={styles.recent}>
        {recentDays().map((label, ago) => {
          const day = shiftISO(today, -ago);
          return <Chip key={label} label={label} active={unread === null && value === day}
            onPress={() => { onSelect(day); close(); }} />;
        })}
      </View>
      <DateField
        testID="date-picker-other"
        label={words.another}
        value={unread ?? value}
        untilToday
        onChange={(date) => {
          const read = isEnteredDate(date) && date <= today;
          setUnread(read ? null : date);
          if (!read) return;
          onSelect(date);
          // Android's own dialog has already asked for OK.
          if (Platform.OS === 'android') close();
        }}
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  recent: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
