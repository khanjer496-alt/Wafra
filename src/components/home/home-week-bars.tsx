import React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { figureEms } from '@/components/ui/band/band-figure';
import { GrowBar } from '@/components/ui/grow-bar';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Fonts, MaxContentWidth, type BandPalette } from '@/constants/theme';
import { useMoneyLocaleKey } from '@/hooks/use-ledger-money';
import { useMoneyFormat, type MoneyFormat } from '@/hooks/use-money-format';
import { shortDateWithYear } from '@/lib/format';
import { homeCopy } from '@/lib/home-copy';
import type { recentSpending } from '@/lib/home-hero';
import { type LedgerMoneySpec } from '@/lib/ledger-money';
import { homeSummaryCopy } from '@/lib/reference-copy';

type WeekProps = { band: BandPalette; moneySpec: LedgerMoneySpec; language: string };

// Device conventions and the UI language are module state in the formatters.
// Pass the keys through so compiled renders refresh when either changes.
function spokenAmount({ say }: MoneyFormat, fils: number, spec: LedgerMoneySpec, _localeKey: string) {
  return `${spec.currency} ${say.formatMinorUnits(fils, spec, { decimals: true })}`;
}

function shownAmount({ formatMoneyText }: MoneyFormat, fils: number, spec: LedgerMoneySpec, _localeKey: string, _language: string) {
  return formatMoneyText(fils, spec, { decimals: true });
}

export function HomeWeekChange({ band, moneySpec, language, delta }: WeekProps & { delta: number | null }) {
  const localeKey = useMoneyLocaleKey();
  const format = useMoneyFormat();
  if (delta === null) return null;
  const words = homeCopy(language);
  const amount = shownAmount(format, Math.abs(delta), moneySpec, localeKey, language);
  const color = delta < 0 ? band.accentOnBand : band.onBand;
  return <View testID="home-week-change" style={styles.change} accessible accessibilityRole="text"
    accessibilityLabel={words.weeklyChange(spokenAmount(format, Math.abs(delta), moneySpec, localeKey), delta)}>
    {delta !== 0 && <View style={[styles.chip, { backgroundColor: band.band }]}>
      <Icon name={delta < 0 ? 'arrow-down' : 'arrow-up'} size={14} color={color} />
      <ThemedText type="smallBold" style={[styles.amount, { color }]}>{amount}</ThemedText>
    </View>}
    <ThemedText type="meta" style={{ color: band.onBandSecondary }}>
      {delta === 0 ? words.weeklyChange(amount, delta) : words.versusPreviousWeek}
    </ThemedText>
  </View>;
}

const HEIGHT = 72;
const INSET = 2 * (20 + 16); // Home gutters and the hero's inner padding
const BLEED = 5;

function dayAmount({ formatMinorUnits }: MoneyFormat, fils: number, spec: LedgerMoneySpec, _localeKey: string) {
  // Omit only zero fractions. Rounding values here would break reconciliation with the headline.
  return formatMinorUnits(fils, spec, { decimals: false });
}

/** One shared scale. Use full-width rows when exact figures cannot fit above seven columns. */
export function HomeWeekBars({ band, moneySpec, language, largeText, totals, onDay }: WeekProps & {
  largeText: boolean;
  totals: ReturnType<typeof recentSpending>;
  onDay: (iso: string) => void;
}) {
  const { width, fontScale } = useWindowDimensions();
  const localeKey = useMoneyLocaleKey();
  const format = useMoneyFormat();
  const words = homeCopy(language);
  const labels = homeSummaryCopy[language === 'ar' ? 'ar' : 'en'];
  const max = Math.max(1, ...totals.days.map(day => day.fils));
  const unmatched = totals.week.fils - totals.days.reduce((sum, day) => sum + day.fils, 0);
  const available = Math.max(1, Math.min(width, MaxContentWidth) - INSET);
  const columnWidth = (available + BLEED * 2) / 7;
  const values = totals.days.map(day => dayAmount(format, day.fils, moneySpec, localeKey));
  const widest = Math.max(1, ...values.map(figureEms));
  const scale = Math.max(1, fontScale);
  const columnFont = Math.min(12, (columnWidth - 1.5) / (widest * scale));
  const rows = largeText || columnFont < 10 || columnWidth < 32 * scale;
  const rowScale = Math.max(1, available / (widest * 15));
  return <View testID="home-week-chart" style={styles.chart}>
    <View style={!rows && styles.columns}>
      {totals.days.map(({ iso, weekday, fils }, index) => {
        const peak = fils === max;
        const fill = peak ? band.accentOnBand : band.onBandSecondary;
        const ink = peak ? band.accentOnBand : band.onBand;
        const name = labels.weekdayFull(weekday);
        const spoken = spokenAmount(format, fils, moneySpec, localeKey);
        const value = <ThemedText testID={`home-spend-value-${iso}`} type="smallBold" tabular
          maxFontSizeMultiplier={rows ? rowScale : scale}
          style={[styles.amount, { color: ink }, !rows && { fontSize: columnFont, lineHeight: 16, letterSpacing: -0.3 }]}>
          {values[index]}
        </ThemedText>;
        return <Pressable key={iso} testID={`home-spend-bar-${iso}`} accessibilityRole="button"
          accessibilityLabel={`${name}${words.comma} ${shortDateWithYear(iso)}${words.comma} ${spoken}`}
          accessibilityHint={words.applySpendFilter} onPress={() => onDay(iso)}
          style={({ pressed }) => [rows ? styles.row : styles.column, { opacity: pressed ? 0.7 : 1 }]}>
          {rows ? <>
            <View style={styles.rowLabels}>
              <ThemedText type="meta" style={{ color: band.onBand }}>{name}</ThemedText>
              {value}
            </View>
            <View style={[styles.track, { backgroundColor: band.bandRule }]}>
              <GrowBar axis="width" delay={index * 30} size={100 * fils / max}
                style={[styles.track, { backgroundColor: fill }]} />
            </View>
          </> : <>
            <View style={[styles.upright, { height: HEIGHT + 5 + Math.ceil(18 * scale) }]}>
              {value}
              <GrowBar axis="height" delay={index * 30} size={fils === 0 ? 0 : Math.max(3, HEIGHT * fils / max)}
                style={[styles.bar, { backgroundColor: fill, opacity: peak ? 1 : 0.75 }]} />
            </View>
            <ThemedText type="meta" style={[styles.weekday, { color: band.onBandSecondary }]}>
              {labels.weekday(weekday)}
            </ThemedText>
          </>}
        </Pressable>;
      })}
    </View>
    {unmatched > 0 && <ThemedText type="meta" style={{ color: band.onBandSecondary }}>
      {labels.invalidDateTotal(shownAmount(format, unmatched, moneySpec, localeKey, language))}
    </ThemedText>}
  </View>;
}

const styles = StyleSheet.create({
  change: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 3, maxWidth: '100%', paddingHorizontal: 9, paddingVertical: 2, borderRadius: 16 },
  amount: { fontFamily: Fonts.sansSemi, writingDirection: 'ltr', flexShrink: 1, maxWidth: '100%' },
  chart: { gap: 6, paddingVertical: 9 },
  columns: { flexDirection: 'row', marginHorizontal: -BLEED },
  column: { flex: 1, minWidth: 0, alignItems: 'center', gap: 6 },
  upright: { width: '100%', alignItems: 'center', justifyContent: 'flex-end', gap: 5 },
  bar: { width: '69%', maxWidth: 32, borderRadius: 5 },
  weekday: { fontSize: 12, lineHeight: 16 },
  row: { paddingVertical: 6, minHeight: 44, gap: 6 },
  rowLabels: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', columnGap: 8 },
  track: { height: 6, borderRadius: 3 },
});
