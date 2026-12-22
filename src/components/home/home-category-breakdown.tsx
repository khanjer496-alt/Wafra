import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { GlyphTile } from '@/components/ui/band/glyph-tile';
import { ShareBar } from '@/components/ui/band/share-bar';
import { Icon } from '@/components/ui/icon';
import type { BandPalette } from '@/constants/theme';
import { useCategoryCatalog } from '@/hooks/use-category-catalog';
import { useMoneyFormat } from '@/hooks/use-money-format';
import { CATEGORY_REST, categoryColors } from '@/lib/category-colors';
import { homeCopy } from '@/lib/home-copy';
import type { MonthSummary } from '@/lib/insights';
import { type LedgerMoneySpec } from '@/lib/ledger-money';
import { spendingCategoryRows, spendingShare, spendingShareLabel } from '@/lib/reference-presentation';
import type { Budget, CategoryId } from '@/lib/types';

const PREVIEW_COUNT = 3;

type Props = {
  summary: MonthSummary;
  budgets: readonly Budget[];
  monthScoped: boolean;
  band: BandPalette;
  moneySpec: LedgerMoneySpec;
  language: string;
  largeText: boolean;
  expanded: boolean;
  onToggle: () => void;
  onCategory: (category: CategoryId) => void;
  empty: string;
};

/** The visible hero face owns the period, currency and denominator, including when previewing last month. */
export function HomeCategoryBreakdown({ summary, budgets, monthScoped, band, moneySpec, language, largeText,
  expanded, onToggle, onCategory, empty }: Props) {
  const { formatMinorUnits } = useMoneyFormat();
  const { categoryLabel } = useCategoryCatalog();
  const words = homeCopy(language);
  const locale = language === 'ar' ? 'ar' : 'en';
  const { rows, colors } = useMemo(() => {
    // Use Spending's full ordering for custom colours before excluding unspent budgets.
    const all = spendingCategoryRows(summary, budgets, monthScoped);
    return { rows: all.filter(row => row.spentFils > 0), colors: categoryColors(all.map(row => row.category)) };
  }, [summary, budgets, monthScoped]);
  const visible = expanded ? rows : rows.slice(0, PREVIEW_COUNT);
  const toggleLabel = expanded ? words.seeLess : words.seeAll;

  return <View testID="home-hero-categories" style={[styles.root, { borderTopColor: band.bandRule }]}>
    <View testID="home-category-disclosure" style={[styles.header, largeText && styles.stack]}>
      <ThemedText type="smallBold" accessibilityRole="header" style={[styles.label, { color: band.onBand }]}>
        {words.byCategory}
      </ThemedText>
      {(rows.length > PREVIEW_COUNT || expanded) && <Pressable testID="home-hero-categories-toggle"
        accessibilityRole="button" accessibilityLabel={`${toggleLabel}${words.comma} ${words.byCategory}`}
        accessibilityState={{ expanded }} aria-expanded={expanded} onPress={onToggle}
        style={({ pressed }) => [styles.toggle, { opacity: pressed ? 0.65 : 1 }]}>
        <ThemedText type="smallBold" style={[styles.toggleText, { color: band.accentOnBand }]}>{toggleLabel}</ThemedText>
        <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={14} color={band.accentOnBand} />
      </Pressable>}
    </View>
    {rows.length === 0 && <ThemedText type="meta" style={{ color: band.onBandSecondary }}>{empty}</ThemedText>}
    {expanded && rows.length > 0 && <ShareBar testID="home-hero-share-bar" palette={band} label={words.byCategory}
      showLegend={false} restColor={CATEGORY_REST}
      formatShare={value => spendingShareLabel(spendingShare(value, summary.expenseFils), locale)}
      segments={rows.map(row => ({
        key: row.category, label: categoryLabel(row.category, locale), value: row.spentFils, color: colors.get(row.category),
      }))} />}
    {visible.map(({ category, spentFils }) => {
      const label = categoryLabel(category, locale);
      const color = colors.get(category)!;
      const share = spendingShare(spentFils, summary.expenseFils);
      const percent = spendingShareLabel(share, locale);
      const figure = formatMinorUnits(Math.round(spentFils), moneySpec, { decimals: true });
      return <Pressable key={category} testID={`home-hero-category-${category}`} accessibilityRole="button"
        accessibilityLabel={`${label}${words.comma} ${percent}${words.comma} ${moneySpec.currency} ${figure}`}
        onPress={() => onCategory(category)}
        style={({ pressed }) => [styles.row, largeText && styles.stack, { opacity: pressed ? 0.65 : 1 }]}>
        <GlyphTile category={category} palette={band} size={34} tone="category" color={color} />
        <View style={[styles.body, largeText && styles.bodyStacked]}>
          <View style={styles.values}>
            <ThemedText type="smallBold" style={[styles.name, { color: band.onBand }]}>{label}</ThemedText>
            <ThemedText type="meta" style={[styles.share, { color: band.onBandSecondary }]}>{percent}</ThemedText>
            {rows.length === 1
              ? <View style={styles.end}><Icon name="chevron-right" size={15} color={band.onBandSecondary} /></View>
              : <ThemedText type="smallBold" style={[styles.end, styles.figure, { color: band.onBand }]}>{figure}</ThemedText>}
          </View>
          <View style={[styles.track, { backgroundColor: band.bandRule }]}>
            <View style={[styles.fill, { backgroundColor: color, width: `${share * 100}%` }]} />
          </View>
        </View>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  root: { borderTopWidth: StyleSheet.hairlineWidth, paddingBottom: 6 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, columnGap: 8 },
  label: { flexShrink: 1 },
  toggle: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 3, maxWidth: '100%' },
  toggleText: { fontSize: 13, flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingVertical: 5, gap: 10 },
  stack: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
  body: { flex: 1, minWidth: 0, gap: 6 },
  bodyStacked: { flex: 0, flexBasis: 'auto', alignSelf: 'stretch' },
  values: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 2 },
  name: { fontSize: 14, maxWidth: '100%' },
  share: { fontSize: 12, maxWidth: '100%' },
  end: { marginStart: 'auto' },
  figure: { fontVariant: ['tabular-nums'], maxWidth: '100%' },
  track: { height: 4, borderRadius: 5, overflow: 'hidden' },
  fill: { minWidth: 3, height: 4, borderRadius: 5, opacity: 0.92 },
});
