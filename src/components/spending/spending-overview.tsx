import { Pressable } from '@/components/ui/pressable';
import { useCategoryCatalog } from '@/hooks/use-category-catalog';
import { spendingCopy } from '@/lib/reference-copy';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { EButton } from '@/components/ui/band/e-button';
import { GlyphTile } from '@/components/ui/band/glyph-tile';
import { LimitStatusBar, limitStatusColor } from '@/components/ui/band/status-bar';
import { Icon } from '@/components/ui/icon';
import { Money } from '@/components/ui/money';
import { BandLayout, Fonts } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useLedgerMoney } from '@/hooks/use-ledger-money';
import { useMoneyFormat, type MoneyFormat } from '@/hooks/use-money-format';

import { everydayBandCopy } from '@/lib/everyday-band-copy';
import { categoryColors } from '@/lib/category-colors';
import { tapped } from '@/lib/haptics';
import { limitStatus } from '@/lib/limit-status';
import { limitedCategorySummary, spendingShare, spendingShareLabel, type SpendingCategoryRow } from '@/lib/reference-presentation';
import type { CategoryId } from '@/lib/types';

export type CategoryFilter = 'all' | 'limited' | 'unlimited';

export { spendingCopy } from '@/lib/reference-copy';

/** Amber from 85% of a limit, red once it is exceeded (the shared health rule). */
export function limitHealth(ratio: number | null): 'ok' | 'warning' | 'over' {
  return ratio !== null && ratio > 1 ? 'over' : ratio !== null && ratio >= 0.85 ? 'warning' : 'ok';
}

type Props = {
  totalFils: number;
  rows: readonly SpendingCategoryRow[];
  monthScoped: boolean;
  filter: CategoryFilter;
  onFilter: (filter: CategoryFilter) => void;
  onCategory: (category: CategoryId) => void;
  onNewLimit: () => void;
  /** A follow-up for the figure above (Explain this), at the head of the list. */
  assistantSlot?: React.ReactNode;
};

/**
 * Spending · Categories on the sheet: every category behind the band's figure,
 * each a glyph tile in its own colour (matching its coin) with its amount and
 * share. A row with a limit carries the limit bar, coloured by status only
 * (blue within, amber from 85%, red over); a row without one says so. Categories and their limits are
 * one list.
 */
export function SpendingOverview(p: Props) {
  const format = useMoneyFormat();
  const { categoryLabel } = useCategoryCatalog();
  const band = useBand('spending');
  const language = useLanguage(); const large = useLargeTextLayout();
  // On a small phone the amount goes under the name a little before that.
  const under = useLargeTextLayout(310);
  const moneySpec = useLedgerMoney();
  const moneyLabel = (fils: number, { formatMoneyText, formatAED }: MoneyFormat['say'] = format) => moneySpec
    ? formatMoneyText(Math.round(fils), moneySpec) : formatAED(fils);
  /** A limit is a number someone chose: short when it is whole. */
  const limitLabel = (fils: number, { formatMoneyText, formatAED }: MoneyFormat['say'] = format) => moneySpec
    ? formatMoneyText(Math.round(fils), moneySpec, { decimals: false }) : formatAED(fils, { decimals: false });
  const w = spendingCopy[language === 'ar' ? 'ar' : 'en'];
  const words = everydayBandCopy(language);
  const limited = limitedCategorySummary(p.rows);
  // The same assignment the band's coins use, so a row's tile matches its coin.
  const colors = categoryColors(p.rows.map((row) => row.category));
  const rows = p.rows.filter((row) => p.filter === 'all' ||
    (p.filter === 'limited' ? row.limitFils !== null : row.limitFils === null));
  return <View style={styles.root} testID="spending-categories">
    <View style={styles.head}>
      {/* The heading and its follow-up (Explain this) share one line. */}
      <View style={[styles.heading, large && styles.stack]}>
        <ThemedText type="smallBold" accessibilityRole="header" style={styles.sectionTitle}>{w.breakdown}</ThemedText>
        {p.assistantSlot}
      </View>
      {p.monthScoped && <View style={styles.filters} accessibilityLabel={w.categories}>
        {([{ key: 'all', label: w.all }, { key: 'limited', label: w.withLimits }, { key: 'unlimited', label: w.noLimits }] as const)
          .map(({ key, label }) => {
            const on = p.filter === key;
            return <Pressable key={key} haptic="none" accessibilityRole="button" accessibilityLabel={label}
              accessibilityState={{ selected: on }} aria-pressed={on} hitSlop={3}
              onPress={() => { if (!on) { tapped(); p.onFilter(key); } }}
              style={({ pressed }) => [styles.filter, {
                backgroundColor: on ? band.text : band.card, borderColor: on ? band.text : band.rule, opacity: pressed ? 0.7 : 1,
              }]}>
              <ThemedText inControl type="meta" style={{ color: on ? band.sheet : band.text }}>{label}</ThemedText>
            </Pressable>;
          })}
      </View>}
    </View>

    <View>
      {rows.map((row, index) => {
        const share = spendingShare(row.spentFils, p.totalFils);
        const shareLabel = spendingShareLabel(share, language);
        const status = row.limitFils !== null ? limitStatus(row.spentFils, row.limitFils) : null;
        const captionWith = (from: MoneyFormat['say']) => row.limitFils !== null && row.ratio !== null
          ? [w.limitOf(Math.round(row.ratio * 100), limitLabel(row.limitFils, from)),
            status === 'near' ? words.nearLimit : status === 'over' ? words.overLimit : null].filter(Boolean).join(' · ')
          : null;
        const limitCaption = captionWith(format);
        const remainingSpoken = row.remainingFils === null ? ''
          : ` ${moneyLabel(Math.abs(row.remainingFils), format.say)} ${row.remainingFils < 0 ? w.over : w.left}`;
        return <Pressable key={row.category} accessibilityRole="button" testID={`spending-category-${row.category}`}
          accessibilityLabel={`${categoryLabel(row.category, language)}. ${moneyLabel(row.spentFils, format.say)}. ${shareLabel} ${w.share}. ${row.limitFils === null ? w.noLimit : `${captionWith(format.say)}.${remainingSpoken}`}`}
          onPress={() => { tapped(); p.onCategory(row.category); }}
          style={({ pressed }) => [styles.category, large && styles.categoryStacked,
            { borderTopColor: band.rule, borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth, opacity: pressed ? 0.7 : 1 }]}>
          <GlyphTile category={row.category} palette={band} size={40} tone="category" color={colors.get(row.category)} />
          <View style={[styles.categoryContent, large && styles.categoryContentStacked]}>
            <View style={[styles.categoryTop, under && styles.stack]}>
              <ThemedText type="smallBold" style={[!under && styles.grow, styles.name]}>{categoryLabel(row.category, language)}</ThemedText>
              <Money fils={row.spentFils} type="smallBold" />
            </View>
            <View style={[styles.categoryBottom, large && styles.stack]}>
              <ThemedText type="meta" testID={`spending-share-${row.category}`} style={{ color: band.textSecondary }}>
                {row.limitFils === null ? words.shareNoLimit(shareLabel) : `${shareLabel} ${w.share}`}</ThemedText>
              {limitCaption ? <ThemedText type="meta" testID={`spending-limit-${row.category}`}
                style={[styles.caption, { color: status === 'ok' ? band.textSecondary : limitStatusColor(band, status!) },
                  status !== 'ok' && styles.captionStrong]}>
                {limitCaption}</ThemedText> : null}
            </View>
            {row.limitFils !== null ? <LimitStatusBar spentMinor={row.spentFils} limitMinor={row.limitFils} palette={band} height={6}
              testID={`spending-limit-bar-${row.category}`} /> : null}
          </View>
        </Pressable>;
      })}
      {rows.length === 0 && <View style={styles.empty}>
        <Icon name="chart" size={28} color={band.tint} />
        <ThemedText type="smallBold">{p.rows.length === 0 ? w.empty : w.emptyFilter}</ThemedText>
        {p.rows.length === 0 && <ThemedText type="meta" style={{ color: band.textSecondary }}>{w.emptyBody}</ThemedText>}
      </View>}
    </View>
    {limited.count > 0 && <View style={[styles.budgetSummary, { borderColor: band.rule }]} testID="limited-category-summary">
      <ThemedText type="smallBold">{w.limited} · {limited.count}</ThemedText>
      <View style={[styles.summaryLine, large && styles.stack]}>
        <ThemedText type="meta" tabular>{moneyLabel(limited.spentFils)} {w.of} {limitLabel(limited.limitFils)}</ThemedText>
        <ThemedText type="meta" tabular style={{ color: limited.ratio! > 1 ? band.statusOver : band.textSecondary }}>
          {Math.round(limited.ratio! * 100)}% {w.used}</ThemedText>
      </View>
      <LimitStatusBar spentMinor={limited.spentFils} limitMinor={limited.limitFils} palette={band} />
    </View>}
    {p.monthScoped && <EButton palette={band} variant="secondary" icon="plus" label={w.newLimit} onPress={p.onNewLimit}
      testID="spending-new-limit" />}
  </View>;
}
const styles = StyleSheet.create({
  root: { gap: 12 },
  head: { gap: 4 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  sectionTitle: { fontSize: 17, lineHeight: 24 },
  budgetSummary: { gap: 10, paddingVertical: 16, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  summaryLine: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  // Bills' chip size: 38pt plus the 3pt hit slop on each side is 44pt.
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 3 },
  filter: { paddingHorizontal: 14, minHeight: BandLayout.chipHeight, borderRadius: BandLayout.chipHeight / 2, borderWidth: 1, justifyContent: 'center' },
  category: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  // At the accessibility sizes the tile sits above the name, so a long
  // single word ("Entertainment") gets the row's full width instead of
  // breaking mid-word beside it.
  categoryStacked: { flexDirection: 'column', alignItems: 'stretch' },
  categoryContent: { flex: 1, minWidth: 0, gap: 5 },
  categoryContentStacked: { flex: 0, flexBasis: 'auto', alignSelf: 'stretch' },
  categoryTop: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  categoryBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  grow: { flex: 1, minWidth: 0 }, name: { fontSize: 16 },
  caption: { fontSize: 12.5, lineHeight: 18 }, captionStrong: { fontFamily: Fonts.sansSemi },
  stack: { flexDirection: 'column', alignItems: 'flex-start' },
  empty: { paddingVertical: 24, gap: 12 },
});
