import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EntryDetailSheet } from '@/components/entry-detail-sheet';
import { ThemedText } from '@/components/themed-text';
import { EButton } from '@/components/ui/band/e-button';
import { Icon } from '@/components/ui/icon';
import { useRouter } from '@/hooks/use-app-router';
import { useBand } from '@/hooks/use-band';
import { useLanguage } from '@/hooks/use-language';
import { formatAED, shortDateWithYear } from '@/lib/format';
import { accountDisplayName } from '@/lib/ledger';
import { compareStatements, type StatementGroup } from '@/lib/statement-reconciliation';
import { useStoreSelector } from '@/lib/store';
import { maskLedgerIdentifiers, transactionPresentation } from '@/lib/transaction-presentation';
import type { Transaction } from '@/lib/types';

const en = {
  title: 'Compare saved entries',
  scope: 'All statements in Wafra. These checks cannot tell you whether a statement is complete.',
  review: 'Open Review',
  check: 'Needs a closer look', matched: 'Matching details', imported: 'From statements',
  matchedHint: 'The linked statement and saved entry agree on the amount, direction and date.',
  importedHint: 'These entries came from a statement. There is no separate statement row saved for comparison.',
  account: 'Choose an account in the entry details.',
  shared: 'A statement row has conflicting links. Check the original file.',
  money: 'The amount or direction differs.',
  incomplete: 'The saved link lacks details. Check the original file.',
  date: 'The posting date differs from the saved date.',
  saved: 'Saved', file: 'Statement', incoming: 'Money in', outgoing: 'Money out',
  previous: 'Previous', next: 'Next', open: 'Open entry details',
};
const ar: typeof en = {
  title: 'مقارنة العمليات المحفوظة',
  scope: 'تشمل المقارنة كل الكشوف في وفرة ولا تؤكد اكتمال الكشف.',
  review: 'فتح المراجعة',
  check: 'تحتاج إلى تدقيق', matched: 'تفاصيل متطابقة', imported: 'من الكشوف',
  matchedHint: 'يتطابق المبلغ واتجاه الحركة والتاريخ في الكشف المرتبط والعملية المحفوظة.',
  importedHint: 'استُوردت هذه العمليات من كشف ولا يوجد سجل آخر محفوظ من كشف للمقارنة.',
  account: 'اختر حساباً من تفاصيل العملية.',
  shared: 'هناك تعارض في ربط العملية. راجع الكشف الأصلي.',
  money: 'يختلف المبلغ أو اتجاه الحركة.',
  incomplete: 'بيانات الربط غير كافية. راجع الكشف الأصلي.',
  date: 'يختلف تاريخ القيد عن التاريخ المحفوظ.',
  saved: 'المحفوظ', file: 'الكشف', incoming: 'وارد', outgoing: 'صادر',
  previous: 'السابق', next: 'التالي', open: 'فتح تفاصيل العملية',
};

const order: StatementGroup[] = ['check', 'matched', 'imported'];
const pageSize = 5;
const formatFacts = (row: Pick<Transaction, 'date' | 'amountFils' | 'type'>, words: typeof en) =>
  [row.type === 'income' ? words.incoming : words.outgoing, formatAED(row.amountFils), shortDateWithYear(row.date)].join(' · ');

/** All retained statement evidence, independent of the latest upload's counters. */
export function StatementReconciliation({ sentToReview }: { sentToReview: boolean }) {
  const router = useRouter();
  const band = useBand('settings');
  const language = useLanguage();
  const words = language === 'ar' ? ar : en;
  const { transactions, accounts, pending } = useStoreSelector(({ state }) => ({
    transactions: state.transactions, accounts: state.accounts, pending: state.reviewTray.pending,
  }));
  const groups = useMemo(() => compareStatements(transactions, accounts), [transactions, accounts]);
  const [open, setOpen] = useState<StatementGroup | null>(null);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const entry = selected ? transactions.find(item => item.id === selected) : null;
  // The relay may deliver a queued Shortcut alert alongside the file. Give
  // access to Review without claiming those alerts came from this statement.
  const review = pending.some(item => item.expiresAt > Date.now() &&
    (item.channel === 'pdf' || (sentToReview && item.channel === 'shortcut')));
  const visible = order.filter(key => groups[key].length > 0);
  if (!visible.length && !review) return null;

  return <View testID="statement-reconciliation" style={styles.section}>
    {review && <EButton testID="statement-open-review" palette={band} label={words.review} variant="secondary"
      onPress={() => router.push('/review-alerts')} />}
    {visible.length > 0 && <>
      <ThemedText type="smallBold" accessibilityRole="header" style={{ color: band.text }}>{words.title}</ThemedText>
      <ThemedText type="meta" style={{ color: band.textSecondary }}>{words.scope}</ThemedText>
      <View style={[styles.panel, { backgroundColor: band.card, borderColor: band.rule }]}>
        {visible.map((key, index) => {
          const rows = groups[key];
          const expanded = key === open;
          const current = Math.min(page, Math.ceil(rows.length / pageSize) - 1);
          const start = current * pageSize;
          const end = Math.min(start + pageSize, rows.length);
          return <View key={key} style={index ? [styles.divider, { borderTopColor: band.rule }] : undefined}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
              testID={`statement-${key}`} accessibilityLabel={`${words[key]}, ${rows.length}`}
              onPress={() => { setOpen(expanded ? null : key); setPage(0); }}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <ThemedText type="smallBold" style={[styles.grow, { color: band.text }]}>{words[key]}</ThemedText>
              <ThemedText type="smallBold" tabular style={{ color: key === 'check' ? band.statusNear : band.text }}>
                {rows.length}
              </ThemedText>
              <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={16} color={band.tint} />
            </Pressable>
            {expanded && <>
              {key !== 'check' && <ThemedText type="meta" style={[styles.note, { color: band.textSecondary }]}>
                {key === 'matched' ? words.matchedHint : words.importedHint}
              </ThemedText>}
              {rows.slice(start, end).map(({ transaction, account, issue, comparison }) => {
                const title = transactionPresentation(transaction, language).title;
                const accountName = account ? maskLedgerIdentifiers(accountDisplayName(account)) : '';
                const detail = [title, accountName].filter(Boolean).join(' · ');
                const saved = [comparison && words.saved, formatFacts(transaction, words)].filter(Boolean).join(' · ');
                const file = comparison ? [words.file, formatFacts(comparison, words)].join(' · ') : null;
                const reason = issue ? words[issue] : null;
                return <Pressable key={transaction.id} testID="statement-entry"
                  accessibilityRole="button" accessibilityHint={words.open}
                  accessibilityLabel={[detail, saved, file, reason].filter(Boolean).join('. ')}
                  onPress={() => setSelected(transaction.id)}
                  style={({ pressed }) => [styles.row, styles.divider, { borderTopColor: band.rule }, pressed && styles.pressed]}>
                  <View style={styles.grow}>
                    <ThemedText type="smallBold" style={{ color: band.text }}>{detail}</ThemedText>
                    <ThemedText type="meta" style={{ color: band.textSecondary }}>{saved}</ThemedText>
                    {file && <ThemedText type="meta" style={{ color: band.textSecondary }}>{file}</ThemedText>}
                    {reason && <ThemedText type="meta" style={{ color: band.statusNear }}>{reason}</ThemedText>}
                  </View>
                  <Icon name="chevron-right" size={16} color={band.tint} />
                </Pressable>;
              })}
              {rows.length > pageSize && <View style={styles.pager}>
                <EButton size="compact" variant="quiet" palette={band} disabled={start === 0}
                  label={words.previous} onPress={() => setPage(current - 1)} />
                <ThemedText type="meta" tabular accessibilityLiveRegion="polite" style={{ color: band.text }}>
                  {`${start + 1}–${end} / ${rows.length}`}
                </ThemedText>
                <EButton size="compact" variant="quiet" palette={band} disabled={end === rows.length}
                  label={words.next} onPress={() => setPage(current + 1)} />
              </View>}
            </>}
          </View>;
        })}
      </View>
    </>}
    {entry && <EntryDetailSheet band="settings" transaction={entry} onClose={() => setSelected(null)} />}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  panel: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: 14 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', gap: 8, minHeight: 48, alignItems: 'center', paddingVertical: 12 },
  grow: { flex: 1, gap: 4 },
  pressed: { opacity: 0.6 },
  note: { paddingBottom: 12 },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
});
