import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Pressable } from '@/components/ui/pressable';
import { useMoneyFormat } from '@/hooks/use-money-format';
import { Radius, Spacing, type BandPalette } from '@/constants/theme';
import { refundCopy } from '@/lib/comparison-copy';
import { shortDateWithYear } from '@/lib/format';
import { leadWithSign } from '@/lib/money-code-run';
import { compareRefunds } from '@/lib/refund-comparison';
import type { Account, Transaction } from '@/lib/types';

export function RefundComparison({ transaction, transactions, account, language, palette, onEdit }: {
  transaction: Transaction; transactions: readonly Transaction[]; account?: Account;
  language: string; palette: BandPalette; onEdit: () => void;
}) {
  const { formatAED } = useMoneyFormat();
  const w = refundCopy[language === 'ar' ? 'ar' : 'en'];
  const [expanded, setExpanded] = useState(false);
  const [result, setResult] = useState<{
    rows: readonly Transaction[]; focus: Transaction; account?: Account; comparison: ReturnType<typeof compareRefunds>;
  } | null>(null);
  // Keep the ledger pass off the tap that opens the sheet. A newer snapshot
  // invalidates the displayed comparison immediately, even during an import.
  useEffect(() => {
    const task = setTimeout(() => {
      const comparison = compareRefunds(transaction, transactions, account);
      setResult(comparison ? { rows: transactions, focus: transaction, account, comparison } : null);
    }, 0);
    return () => clearTimeout(task);
  }, [transaction, transactions, account]);
  const comparison = result?.rows === transactions && result.focus === transaction && result.account === account
    ? result.comparison : null;
  if (!comparison) return null;

  const matched = 'purchase' in comparison;
  const action = matched ? expanded ? w.hide : w.show : w.edit;
  return <View style={[styles.section, { borderColor: palette.rule }]} testID="entry-refund-comparison">
    <ThemedText type="smallBold" accessibilityRole="header">{matched ? w[comparison.kind] : w.check}</ThemedText>
    {matched ? <>
      <ThemedText type="small">
        {`${w.purchase} ${formatAED(comparison.purchase.amountFils)} · ${w.credited} ${formatAED(comparison.credited)}`}
      </ThemedText>
      {comparison.difference > 0 && <ThemedText type="smallBold">
        {`${w.difference} ${formatAED(comparison.difference)}`}
      </ThemedText>}
      {expanded && [comparison.purchase, ...comparison.credits].map(row =>
        <ThemedText key={row.id} type="small" themeColor="textSecondary">
          {`${shortDateWithYear(row.date)} · ${leadWithSign(row.type === 'expense' ? '−' : '+', formatAED(row.amountFils))}`}
        </ThemedText>)}
    </> : null}
    <ThemedText type="meta" themeColor="textSecondary">{matched ? w.hint : w[comparison.kind]}</ThemedText>
    <Pressable accessibilityRole="button" accessibilityLabel={action}
      accessibilityState={matched ? { expanded } : undefined} testID="entry-refund-action"
      style={({ pressed }) => [styles.action, { opacity: pressed ? 0.7 : 1 }]}
      onPress={matched ? () => setExpanded(value => !value) : onEdit}>
      <ThemedText type="smallBold" style={{ color: palette.tint }}>{action}</ThemedText>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  section: { borderWidth: StyleSheet.hairlineWidth, borderRadius: Radius.control, padding: Spacing.three,
    paddingBottom: Spacing.one, gap: Spacing.one },
  action: { minHeight: 44, justifyContent: 'center' },
});
