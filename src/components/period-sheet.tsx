import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button, Chip } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useTheme } from '@/hooks/use-theme';
import { useReportingClock } from '@/hooks/use-today';
import { regionalCivilDate } from '@/lib/date-time-locale';
import { monthKey, shiftMonthKey, toISODate } from '@/lib/format';
import { tapped } from '@/lib/haptics';
import { getLanguage, t, tf } from '@/lib/i18n';
import { usePeriod } from '@/lib/period-context';
import { periodSheetCopy } from '@/lib/reference-copy';
import type { Period } from '@/lib/period';

interface PeriodSheetProps {
  visible: boolean;
  onClose: () => void;
  /** A contextual view can show its active period without changing the shared selection until Apply. */
  selectedPeriod?: Period;
  onApply?: (period: Period) => void;
}

function formatDateInput(input: string): string {
  const value = input.trim().replace(/[\u200e\u200f\u061c]/g, '')
    .replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15));
  // Insert separators only when the next digit arrives so backspace works.
  if (!/^\d{4}[-/]?\d{0,2}[-/]?\d{0,2}$/.test(value)) return value;
  const digits = value.replace(/[-/]/g, '');
  return [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6)].filter(Boolean).join('-');
}

function dateValid(value: string): boolean {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  return month >= 1 && month <= 12 && day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** The reporting period every screen reads from: presets, month grid, range. */
export function PeriodSheet({ visible, onClose, selectedPeriod, onApply }: PeriodSheetProps) {
  const { period: sharedPeriod, setPeriod } = usePeriod();
  const apply = (p: Period) => {
    setPeriod(p);
    onApply?.(p);
    onClose();
  };

  return (
    <BottomSheet testID="period-sheet" visible={visible} onClose={onClose} title={t('reportingPeriodTitle')}>
      <PeriodChoices period={selectedPeriod ?? sharedPeriod} apply={apply} />
    </BottomSheet>
  );
}

// BottomSheet unmounts its children after dismissal. Each opening starts
// from the applied period and today's presets, discarding cancelled edits.
function PeriodChoices({ period, apply }: { period: Period; apply: (p: Period) => void }) {
  const theme = useTheme();
  const largeText = useLargeTextLayout();
  const language = getLanguage();
  const arabic = language === 'ar';
  const [now] = useReportingClock();
  const nowKey = monthKey(now);
  // A January date before payday can still belong to the December reporting month.
  const thisYear = Number(nowKey.slice(0, 4));
  const [gridYear, setGridYear] = useState(() => {
    if (period.mode === 'year') return period.year;
    if (period.mode === 'month') return Number(period.key.slice(0, 4));
    if (period.mode === 'range') return Math.min(thisYear, Number(period.from.slice(0, 4)));
    return thisYear;
  });
  const [fromText, setFromText] = useState(period.mode === 'range' ? period.from : '');
  const [toText, setToText] = useState(period.mode === 'range' ? period.to : '');
  const datesValid = dateValid(fromText) && dateValid(toText);
  const reversed = datesValid && fromText > toText;
  const rangeValid = datesValid && !reversed;
  const words = periodSheetCopy[arabic ? 'ar' : 'en'];
  const invalidDate = words.invalidDate;
  const wholeYear = words.wholeYear(gridYear);
  const yearActive = period.mode === 'year' && period.year === gridYear;

  const daysAgoISO = (days: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() - days);
    return toISODate(d);
  };

  const presets: { label: string; period: Period }[] = [
    { label: t('today'), period: { mode: 'range', from: toISODate(now), to: toISODate(now) } },
    { label: t('yesterday'), period: { mode: 'range', from: daysAgoISO(1), to: daysAgoISO(1) } },
    { label: t('lastSevenDays'), period: { mode: 'range', from: daysAgoISO(6), to: toISODate(now) } },
    { label: t('thisMonth'), period: { mode: 'month', key: nowKey } },
    { label: t('lastMonth'), period: { mode: 'month', key: shiftMonthKey(nowKey, -1) } },
    { label: t('lastThirtyDays'), period: { mode: 'range', from: daysAgoISO(29), to: toISODate(now) } },
    { label: t('lastNinetyDays'), period: { mode: 'range', from: daysAgoISO(89), to: toISODate(now) } },
    { label: t('thisYear'), period: { mode: 'year', year: thisYear } },
    { label: `${thisYear - 1}`, period: { mode: 'year', year: thisYear - 1 } },
    { label: t('allTimeTitle'), period: { mode: 'all' } },
  ];

  const isActive = (p: Period): boolean => JSON.stringify(p) === JSON.stringify(period);

  return (
    <>
      <View style={styles.chipRow}>
        {presets.map((p) => (
          <Chip key={p.label} label={p.label} active={isActive(p.period)} onPress={() => apply(p.period)} />
        ))}
      </View>

      <View style={styles.gridHeader}>
        <Pressable
          testID="period-previous-year"
          accessibilityRole="button"
          accessibilityLabel={tf('periodPreviousYear', { year: gridYear - 1 })}
          accessibilityState={{ disabled: gridYear <= 1000 }}
          disabled={gridYear <= 1000}
          onPress={() => { if (gridYear > 1000) { tapped(); setGridYear(gridYear - 1); } }}
          style={({ pressed }) => [styles.yearButton, gridYear <= 1000 && styles.disabled, pressed && { backgroundColor: theme.backgroundSelected }]}>
          <Icon name="chevron-left" size={18} color={theme.textSecondary} />
          {!largeText && <ThemedText type="small" themeColor="textSecondary">{gridYear - 1}</ThemedText>}
        </Pressable>
        <Pressable
          testID="period-whole-year"
          accessibilityRole="button"
          accessibilityLabel={wholeYear}
          accessibilityState={{ selected: yearActive }}
          onPress={() => { tapped(); apply({ mode: 'year', year: gridYear }); }}
          style={({ pressed }) => [
            styles.yearButton, styles.wholeYear,
            { backgroundColor: yearActive ? theme.primary : theme.primarySoft, opacity: pressed ? 0.75 : 1 },
          ]}>
          <ThemedText type="smallBold" style={[styles.yearLabel, { color: yearActive ? theme.onPrimary : theme.primary }]}>
            {wholeYear}
          </ThemedText>
        </Pressable>
        <Pressable
          testID="period-next-year"
          accessibilityRole="button"
          accessibilityLabel={tf('periodNextYear', { year: gridYear + 1 })}
          accessibilityState={{ disabled: gridYear >= thisYear }}
          disabled={gridYear >= thisYear}
          onPress={() => { if (gridYear < thisYear) { tapped(); setGridYear(gridYear + 1); } }}
          style={({ pressed }) => [
            styles.yearButton,
            gridYear >= thisYear && styles.disabled,
            pressed && { backgroundColor: theme.backgroundSelected },
          ]}>
          {!largeText && <ThemedText type="small" themeColor="textSecondary">{gridYear + 1}</ThemedText>}
          <Icon name="chevron-right" size={18} color={theme.textSecondary} />
        </Pressable>
      </View>

      <View style={styles.monthGrid}>
        {Array.from({ length: 12 }, (_, i) => {
          const key = `${gridYear}-${String(i + 1).padStart(2, '0')}`;
          const label = regionalCivilDate(`${key}-01`, language, { month: 'short' });
          const future = key > nowKey;
          const active = period.mode === 'month' && period.key === key;
          return (
            <View key={key} style={[styles.monthCell, arabic && styles.monthCellArabic, largeText && styles.monthCellLarge, { opacity: future ? 0.3 : 1 }]}>
              <Chip
                label={label}
                active={active}
                onPress={future ? undefined : () => apply({ mode: 'month', key })}
              />
            </View>
          );
        })}
      </View>

      <View style={styles.range}>
        <ThemedText type="micro" themeColor="textTertiary">
          {t('customRange')}
        </ThemedText>
        <View style={[styles.rangeRow, largeText && styles.rangeRowLarge]}>
          {(
            [
              ['from', t('fromLabel'), t('fromDate'), t('fromDatePlaceholder'), fromText, setFromText],
              ['to', t('toLabel'), t('toDate'), t('toDatePlaceholder'), toText, setToText],
            ] as const
          ).map(([id, label, accessibilityLabel, placeholder, value, set]) => (
            <View key={id} style={!largeText && styles.rangeField}>
              <TextField
                testID={`period-range-${id}`}
                label={label}
                accessibilityLabel={accessibilityLabel}
                value={value}
                onChangeText={text => set(formatDateInput(text))}
                placeholder={placeholder}
                inputMode="numeric"
                maxFontSizeMultiplier={largeText ? 2 : 1.15}
                selectTextOnFocus
                errorText={value.length >= 10 && !dateValid(value) ? invalidDate : undefined}
                invalid={reversed}
                autoCorrect={false}
                autoCapitalize="none"
                style={styles.dateInput}
              />
            </View>
          ))}
        </View>
        {reversed && (
          <ThemedText type="meta" themeColor="expense" accessibilityLiveRegion="polite">
            {words.reversed}
          </ThemedText>
        )}
        <Button
          label={t('applyRange')}
          disabled={!rangeValid}
          onPress={rangeValid ? () => apply({ mode: 'range', from: fromText, to: toText }) : undefined}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  gridHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  yearButton: {
    minWidth: 48,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.one,
  },
  wholeYear: { flex: 1, borderRadius: Spacing.two + Spacing.one },
  yearLabel: { flexShrink: 1, textAlign: 'center' },
  disabled: { opacity: 0.3 },
  monthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  monthCell: {
    flexGrow: 1,
    width: '22%',
  },
  monthCellArabic: { width: '31%' },
  monthCellLarge: { width: '46%' },
  range: {
    gap: Spacing.two + 2,
  },
  rangeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  rangeRowLarge: { flexDirection: 'column', flexWrap: 'nowrap' },
  rangeField: { flexGrow: 1, flexBasis: 146 },
  dateInput: { fontVariant: ['tabular-nums'], writingDirection: 'ltr', textAlign: 'center' },
});
