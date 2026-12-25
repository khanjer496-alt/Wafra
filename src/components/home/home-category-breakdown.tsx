import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { GlyphTile } from '@/components/ui/band/glyph-tile';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import type { BandPalette } from '@/constants/theme';
import { useCategoryCatalog } from '@/hooks/use-category-catalog';
import { spokenAmounts, useMoneyFormat } from '@/hooks/use-money-format';
import { categoryColors } from '@/lib/category-colors';
import { homeCopy } from '@/lib/home-copy';
import type { MonthSummary } from '@/lib/insights';
import { type LedgerMoneySpec } from '@/lib/ledger-money';
import { spendingCategoryRows, spendingShare, spendingShareLabel } from '@/lib/reference-presentation';
import type { Budget, CategoryId } from '@/lib/types';

const PREVIEW_COUNT = 3;

type Props = {
  /** The dates these rows cover: the card above can be turned to last month while they stay. */
  periodName: string;
  summary: MonthSummary;
  budgets: readonly Budget[];
  monthScoped: boolean;
  band: BandPalette;
  moneySpec: LedgerMoneySpec;
  language: string;
  largeText: boolean;
  onCategory: (category: CategoryId) => void;
  onSeeAll: () => void;
};

/**
 * Where the money went, in short: the period's three largest categories under
 * Home's transactions. See all opens Spending, which holds the whole list.
 */
export function HomeCategoryBreakdown({ periodName, summary, budgets, monthScoped, band, moneySpec, language, largeText,
  onCategory, onSeeAll }: Props) {
  const { formatMinorUnits, say } = useMoneyFormat();
  const { categoryLabel } = useCategoryCatalog();
  const words = homeCopy(language);
  const locale = language === 'ar' ? 'ar' : 'en';
  const { rows, colors } = useMemo(() => {
    // Use Spending's full ordering for custom colours before excluding unspent budgets.
    const all = spendingCategoryRows(summary, budgets, monthScoped);
    return { rows: all.filter(row => row.spentFils > 0), colors: categoryColors(all.map(row => row.category)) };
  }, [summary, budgets, monthScoped]);
  // A heading over nothing says nothing; the empty month already says so.
  if (rows.length === 0) return null;

  return <View testID="home-hero-categories">
    <View style={[styles.header, largeText && styles.stack]}>
      <View style={styles.title} accessible accessibilityRole="header" accessibilityLabel={`${words.byCategory}${words.comma} ${periodName}`}>
        <ThemedText type="smallBold" style={[styles.label, { color: band.text }]}>{words.byCategory}</ThemedText>
        <ThemedText type="meta" testID="home-categories-period" style={{ color: band.textSecondary }}>{periodName}</ThemedText>
      </View>
      <Pressable testID="home-categories-see-all" accessibilityRole="button"
        accessibilityLabel={`${words.seeAll}${words.comma} ${words.byCategory}`} accessibilityHint={words.heroHint} onPress={onSeeAll}
        style={({ pressed }) => [styles.seeAll, { opacity: pressed ? 0.7 : 1 }]}>
        <ThemedText type="smallBold" style={{ color: band.tint }}>{words.seeAll}</ThemedText>
        <Icon name="chevron-right" size={16} color={band.tint} />
      </Pressable>
    </View>
    {rows.slice(0, PREVIEW_COUNT).map(({ category, spentFils }) => {
      const label = categoryLabel(category, locale);
      const color = colors.get(category)!;
      const share = spendingShare(spentFils, summary.expenseFils);
      const percent = spendingShareLabel(share, locale);
      const figure = formatMinorUnits(Math.round(spentFils), moneySpec, { decimals: true });
      return <Pressable key={category} testID={`home-hero-category-${category}`} accessibilityRole="button"
        accessibilityLabel={spokenAmounts(`${label}${words.comma} ${percent}${words.comma} ${moneySpec.currency} ${say.formatMinorUnits(Math.round(spentFils), moneySpec, { decimals: true })}`)}
        onPress={() => onCategory(category)}
        style={({ pressed }) => [styles.row, largeText && styles.stack, { opacity: pressed ? 0.7 : 1 }]}>
        <GlyphTile category={category} palette={band} size={34} tone="category" color={color} />
        <View style={[styles.body, largeText && styles.bodyStacked]}>
          <View style={styles.values}>
            <ThemedText type="smallBold" style={[styles.name, { color: band.text }]}>{label}</ThemedText>
            <ThemedText type="meta" style={[styles.share, { color: band.textSecondary }]}>{percent}</ThemedText>
            <ThemedText type="smallBold" style={[styles.end, styles.figure, { color: band.text }]}>{figure}</ThemedText>
          </View>
          <View style={[styles.track, { backgroundColor: band.rule }]}>
            <View style={[styles.fill, { backgroundColor: color, width: `${share * 100}%` }]} />
          </View>
        </View>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, columnGap: 8 },
  title: { flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 },
  label: { flexShrink: 1, fontSize: 20, lineHeight: 26 },
  seeAll: { minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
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
