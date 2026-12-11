import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, type BandPalette } from '@/constants/theme';
import { formatAED, shortDateWithYear } from '@/lib/format';
import { compareRefunds } from '@/lib/refund-comparison';
import type { Account, Transaction } from '@/lib/types';

const words = {
  en: {
    full: 'Possible full refund', partial: 'Possible partial refund', check: 'Check this refund',
    'missing-merchant': 'Keep “Refund” in the description and add the store name to compare purchases.',
    unmatched: 'No clear purchase at this store on this account in the previous 30 days. Check the receipt and account.',
    ambiguous: 'Several entries could belong together. Check the amounts and dates against the store receipt.',
    converted: 'Exchange rates can change the amount. Compare the original currency on your receipts.',
    purchase: 'Purchase', credited: 'Credits', difference: 'Difference', edit: 'Edit entry',
    show: 'Compare dates and amounts', hide: 'Hide details',
    hint: 'Same store and account within 30 days. This comparison leaves your totals unchanged.',
  },
  ar: {
    full: 'استرداد كامل محتمل', partial: 'استرداد جزئي محتمل', check: 'راجع هذا الاسترداد',
    'missing-merchant': 'أبقِ كلمة «استرداد» في الوصف وأضف اسم المتجر لمقارنة المشتريات.',
    unmatched: 'لم نجد عملية شراء مطابقة من هذا المتجر على هذا الحساب خلال الثلاثين يومًا السابقة. راجع الإيصال والحساب.',
    ambiguous: 'قد ترتبط عدة عمليات بهذا الاسترداد. قارن المبالغ والتواريخ بإيصال المتجر.',
    converted: 'قد يتغيّر المبلغ بسبب سعر الصرف. قارن المبالغ بالعملة الأصلية في الإيصالات.',
    purchase: 'الشراء', credited: 'المبالغ الواردة', difference: 'الفرق', edit: 'تعديل العملية',
    show: 'مقارنة التواريخ والمبالغ', hide: 'إخفاء التفاصيل',
    hint: 'المتجر والحساب متطابقان خلال ٣٠ يومًا. تبقى إجمالياتك كما هي بعد المقارنة.',
  },
};

export function RefundComparison({ transaction, transactions, account, language, palette, onEdit }: {
  transaction: Transaction; transactions: readonly Transaction[]; account?: Account;
  language: string; palette: BandPalette; onEdit: () => void;
}) {
  const w = words[language === 'ar' ? 'ar' : 'en'];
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
          {`${shortDateWithYear(row.date)} · ${row.type === 'expense' ? '−' : '+'}${formatAED(row.amountFils)}`}
        </ThemedText>)}
    </> : null}
    <ThemedText type="meta" themeColor="textSecondary">{matched ? w.hint : w[comparison.kind]}</ThemedText>
    <Pressable accessibilityRole="button" accessibilityLabel={action}
      accessibilityState={matched ? { expanded } : undefined} testID="entry-refund-action"
      style={({ pressed }) => [styles.action, { opacity: pressed ? 0.65 : 1 }]}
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
