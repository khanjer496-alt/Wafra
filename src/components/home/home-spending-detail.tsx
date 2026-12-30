import { Pressable } from '@/components/ui/pressable';
import { tapped } from '@/lib/haptics';
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { EntryDetailSheet } from '@/components/entry-detail-sheet';
import { ThemedText } from '@/components/themed-text';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { MerchantAvatar } from '@/components/ui/merchant-avatar';
import { Money } from '@/components/ui/money';
import type { BandPalette } from '@/constants/theme';
import { useCategoryCatalog } from '@/hooks/use-category-catalog';
import { useLanguage } from '@/hooks/use-language';
import { shortDateWithYear } from '@/lib/format';
import { homeCopy } from '@/lib/home-copy';
import { homeSpendingDetails } from '@/lib/home-hero';
import type { LedgerMoneySpec } from '@/lib/ledger-money';
import { merchantLogoScope } from '@/lib/merchant-logo-scope';
import { periodLabel, type Period } from '@/lib/period';
import { transactionPresentation } from '@/lib/transaction-presentation';
import type { CategoryId, Transaction } from '@/lib/types';

export type HomeDetailSelection = { period: Period; category: CategoryId | null };
const PAGE = 24;

/** Read the tapped face without moving the reporting period underneath Home. */
export function HomeSpendingDetail({ selection, transactions, live, internal, band, moneySpec, onClose }: {
  selection: HomeDetailSelection;
  transactions: readonly Transaction[];
  live: Set<string>;
  internal: Set<string>;
  band: BandPalette;
  moneySpec: LedgerMoneySpec;
  onClose: () => void;
}) {
  const { period, category } = selection;
  const language = useLanguage();
  const words = homeCopy(language);
  const { categoryLabel } = useCategoryCatalog();
  const [limit, setLimit] = useState(PAGE);
  const [entry, setEntry] = useState<Transaction | null>(null);
  const { totalFils, rows } = useMemo(() => homeSpendingDetails(transactions, period, category, live, internal),
    [transactions, period, category, live, internal]);
  const title = category ? categoryLabel(category, language)
    : period.mode === 'range' ? shortDateWithYear(period.from) : periodLabel(period);

  return <BottomSheet testID="home-spending-detail" visible title={title} onClose={onClose}
    subtitle={category ? periodLabel(period) : undefined} palette={band}>
    <View testID="home-detail-total" style={styles.total}>
      <Money fils={totalFils} moneySpec={moneySpec} decimals type="heading" color={band.text} />
    </View>
    {rows.length === 0 && <ThemedText type="meta" style={{ color: band.textSecondary }}>{words.noEntries}</ThemedText>}
    {rows.slice(0, limit).map(({ transaction, fils }) => {
      const presentation = transactionPresentation(transaction, language, false);
      return <Pressable key={transaction.id} accessibilityRole="button" testID="home-detail-payment"
        onPress={() => { tapped(); setEntry(transaction); }}
        style={({ pressed }) => [styles.row, { borderTopColor: band.rule, opacity: pressed ? 0.7 : 1 }]}>
        <MerchantAvatar title={transaction.title} category={transaction.category} lookup={merchantLogoScope(transaction)} size={36} />
        <View style={styles.label}>
          <ThemedText type="smallBold" style={{ color: band.text }}>{presentation.title}</ThemedText>
          <ThemedText type="meta" style={{ color: band.textSecondary }}>
            {category ? shortDateWithYear(transaction.date) : categoryLabel(transaction.category, language)}
          </ThemedText>
        </View>
        {rows.length > 1 && <Money fils={fils} moneySpec={moneySpec} decimals type="smallBold" color={band.text} />}
      </Pressable>;
    })}
    {rows.length > limit && <Pressable accessibilityRole="button" style={({ pressed }) => [styles.more, pressed && { opacity: 0.7 }]}
      onPress={() => { tapped(); setLimit(n => n + PAGE); }}>
      <ThemedText type="smallBold" style={{ color: band.tint }}>{words.morePayments}</ThemedText>
    </Pressable>}
    {/* Keep the presenting sheet mounted on iOS and preserve the payment list on return. */}
    <EntryDetailSheet transaction={entry} onClose={() => setEntry(null)} onCloseForMerchant={onClose} />
  </BottomSheet>;
}

const styles = StyleSheet.create({
  total: { paddingBottom: 14 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingVertical: 11, borderTopWidth: StyleSheet.hairlineWidth },
  label: { flexGrow: 1, flexBasis: 104, gap: 3 },
  more: { minHeight: 48, justifyContent: 'center', alignItems: 'center' },
});
