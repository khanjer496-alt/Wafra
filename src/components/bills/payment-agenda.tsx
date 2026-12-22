import { paymentAgendaCopy as copy } from '@/lib/reference-copy';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { BankAvatar } from '@/components/ui/bank-avatar';
import { MerchantAvatar } from '@/components/ui/merchant-avatar';
import { Icon, type IconName } from '@/components/ui/icon';
import { Money } from '@/components/ui/money';
import { useTheme } from '@/hooks/use-theme';
import { useLanguage } from '@/hooks/use-language';
import { useLedgerMoney } from '@/hooks/use-ledger-money';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { spokenAmounts, useMoneyFormat } from '@/hooks/use-money-format';
import { shiftISO, shortDate } from '@/lib/format';
import { moneyCodeRun } from '@/lib/money-code-run';
import { measureRuntimeOperation } from '@/lib/runtime-performance';
import {
  groupPaymentAgendaWindow,
  paymentGroupFor,
  type PaymentAgendaItem,
  type PaymentGroup,
} from '@/lib/reference-presentation';
import type { Account } from '@/lib/types';

// A long imported history can produce many recurring candidates. Rendering
// every MerchantAvatar/row into one ScrollView on the first Bills mount blocks
// the JS/UI hand-off even when the underlying analysis is already cached.
const PAYMENT_AGENDA_PAGE_SIZE = 24;
const EMPTY_ACCOUNTS: readonly Account[] = [];

const groupIcons: Record<PaymentGroup, IconName> = {
  subscriptions: 'repeat', utilities: 'bolt', cards: 'wallet', loans: 'bank', other: 'receipt',
};

/** Bills filters choose the payment family; due timing remains the visual hierarchy inside the list. */
// Memoised: Bills re-renders for sheets, forms and segment taps; the agenda
// only needs to when its own inputs change (so onOpen and renderMeta must be
// stable).
export const PaymentAgenda = React.memo(function PaymentAgenda({ items, accounts = EMPTY_ACCOUNTS, includePaid, group: selectedGroup,
  onOpen, renderMeta, spokenMeta, showNote = true, upcomingFrom, onAdd }: {
  items: readonly PaymentAgendaItem[];
  accounts?: readonly Account[];
  includePaid: boolean;
  group?: PaymentGroup;
  onOpen: (item: PaymentAgendaItem) => void;
  /** An extra line under a row, e.g. "was AED 10.99 · Price went up". */
  renderMeta?: (item: PaymentAgendaItem) => React.ReactNode;
  spokenMeta?: (item: PaymentAgendaItem) => string | undefined;
  /** The "only updates Wafra" footnote; one per screen is enough. */
  showNote?: boolean;
  /** Today and the following six dates make up Home's rolling week. */
  upcomingFrom?: string;
  onAdd?: () => void;
}) {
  const { say } = useMoneyFormat();
  const theme = useTheme(); const lang = useLanguage(); const large = useLargeTextLayout();
  const moneySpec = useLedgerMoney();
  const accountById = useMemo(
    () => new Map(accounts.map((account) => [account.id, account] as const)),
    [accounts],
  );
  const moneyLabel = (fils: number) => moneySpec
    ? moneyCodeRun(say.formatMinorUnits(Math.round(fils), moneySpec), moneySpec.currency, lang) : say.formatAED(fils);
  const w = copy[lang === 'ar' ? 'ar' : 'en'];
  const headings = {
    ...w,
    overdue: upcomingFrom && lang !== 'ar' ? 'Overdue' : w.overdue,
    week: lang === 'ar' ? 'هذا الأسبوع' : 'This week',
  };
  const [renderLimit, setRenderLimit] = useState(PAYMENT_AGENDA_PAGE_SIZE);
  useEffect(() => {
    setRenderLimit(PAYMENT_AGENDA_PAGE_SIZE);
  }, [selectedGroup, includePaid]);
  // Filtering and date grouping both scan the agenda. Keep only the rows that
  // can enter this rendered window; fully sorting a large recurrence result and
  // discarding everything after row 24 can freeze the JS thread exactly when
  // the cooperative detector finishes.
  const visibleItems = useMemo(() => selectedGroup
    ? items.filter((item) => paymentGroupFor(item) === selectedGroup)
    : items, [selectedGroup, items]);
  const sections = useMemo(
    () => measureRuntimeOperation(
      'bills-agenda-window',
      () => groupPaymentAgendaWindow(visibleItems, includePaid, renderLimit),
    ),
    [visibleItems, includePaid, renderLimit],
  );
  const totalCount = useMemo(
    () => sections.reduce((sum, section) => sum + section.totalCount, 0),
    [sections],
  );
  // Preserve the approved urgency/date order and take only the first page
  // across sections. Past-due and next-seven-days rows therefore always win
  // over a long tail of later estimated renewals.
  const limitedSections = useMemo(() => {
    let remaining = renderLimit;
    const page = sections.map((section) => {
      const rows = section.items.slice(0, remaining);
      remaining -= rows.length;
      return { key: section.key, items: rows };
    }).filter(section => section.items.length > 0);
    if (!upcomingFrom) return page;
    // Split only the visible, already date-sorted page. A bill on day +7
    // moves into Later alongside +8 and beyond, without repeating its heading.
    type Key = typeof sections[number]['key'] | 'today' | 'week';
    const groups = new Map<Key, PaymentAgendaItem[]>();
    for (const section of page) {
      for (const item of section.items) {
        const key = section.key === 'soon'
          ? item.daysLeft === 0 ? 'today' : item.daysLeft <= 6 ? 'week' : 'later'
          : section.key;
        const rows = groups.get(key);
        if (rows) rows.push(item);
        else groups.set(key, [item]);
      }
    }
    return Array.from(groups, ([key, rows]) => ({ key, items: rows }));
  }, [sections, renderLimit, upcomingFrom]);
  const emptyFor = (key: PaymentGroup): string => key === 'subscriptions'
    ? w.emptySubscriptions
    : key === 'utilities'
      ? w.emptyUtilities
      : key === 'cards'
        ? w.emptyCards
        : key === 'loans'
          ? w.emptyLoans
          : w.emptyOther;
  const visibleCount = useMemo(
    () => limitedSections.reduce((sum, section) => sum + section.items.length, 0),
    [limitedSections],
  );
  const hiddenCount = Math.max(0, totalCount - visibleCount);
  return <View style={styles.root} testID="payment-agenda">
    {visibleCount === 0 && <View style={styles.emptyState}>
      <View style={[styles.emptyIcon, { backgroundColor: theme.backgroundSelected }]}>
        <Icon name={selectedGroup ? groupIcons[selectedGroup] : 'receipt'} size={20} color={theme.textSecondary} />
      </View>
      <ThemedText type="smallBold" style={styles.empty}>
        {selectedGroup ? emptyFor(selectedGroup) : w.empty}
      </ThemedText>
      {onAdd ? <Pressable accessibilityRole="button" testID="bills-empty-add" onPress={onAdd}
        style={({ pressed }) => [styles.emptyAction, { backgroundColor: theme.primarySoft, opacity: pressed ? 0.7 : 1 }]}>
        <Icon name="plus" size={16} color={theme.primary} />
        <ThemedText type="smallBold" style={{ color: theme.primary, flexShrink: 1 }}>
          {lang === 'ar' ? 'إضافة تذكير' : 'Add reminder'}
        </ThemedText>
      </Pressable> : !selectedGroup && <ThemedText type="meta" themeColor="textTertiary" style={styles.empty}>
        {w.emptyBody}
      </ThemedText>}
    </View>}
    {limitedSections.map((section) => <View key={section.key} style={styles.section} testID={`bills-${section.key}`}>
      <View style={styles.sectionHeading}>
        <ThemedText type="smallBold" accessibilityRole="header" themeColor={section.key === 'overdue' ? 'expense' : 'textSecondary'}>
          {headings[section.key]}
        </ThemedText>
        <ThemedText type="micro" tabular themeColor="textSecondary">
          {upcomingFrom && section.key === 'week'
            ? `${shortDate(shiftISO(upcomingFrom, 1))} – ${shortDate(shiftISO(upcomingFrom, 6))}`
            : section.items.length}
        </ThemedText>
      </View>
      {section.items.map((item) => {
        const date = item.paid ? `${item.kind === 'card' ? w.paidStatement : w.recorded} ${shortDate(item.dateISO)}`
          : item.daysLeft === 0 ? w.today : item.daysLeft === 1 ? w.tomorrow : shortDate(item.dateISO);
        const isOverdue = !item.paid && !item.estimated && item.daysLeft < 0;
        const isToday = !item.paid && item.daysLeft === 0;
        const dateChipBg = isOverdue ? theme.expenseSoftBg : isToday ? theme.goldSoft : 'transparent';
        const dateChipBorder = isOverdue ? theme.expenseSoftBorder : isToday ? theme.goldSoft : 'transparent';
        const dateChipColor = isOverdue ? theme.expense : isToday ? theme.warning : theme.textSecondary;
        const cardAccount = item.kind === 'card' && item.accountId ? accountById.get(item.accountId) : undefined;
        return <Pressable key={item.id} accessibilityRole="button"
          accessibilityLabel={[`${item.displayLabel ?? item.title}. ${date}`, section.key === 'today' ? null : headings[section.key],
            `${item.estimated ? w.estimate + ' ' : ''}${moneyLabel(item.amountFils)}`, spokenAmounts(spokenMeta?.(item) ?? '')].filter(Boolean).join('. ')}
          onPress={() => onOpen(item)} style={({ pressed }) => [styles.row,
            { borderColor: theme.cardBorder, backgroundColor: pressed ? theme.backgroundSelected : 'transparent' }]}>
          {cardAccount
            ? <BankAvatar account={cardAccount} size={40} />
            : <MerchantAvatar title={item.title} category={item.category} lookup={item.logoScope} size={40} />}
          <View style={styles.content}>
            <View style={[styles.top, large && styles.stack]}>
              <ThemedText type="smallBold" style={styles.grow}>{item.displayLabel ?? item.title}</ThemedText>
              <Money fils={item.amountFils} type="smallBold" color={isOverdue ? theme.expense : theme.text} />
            </View>
            {/* One meta line: date, estimate, account, then any note. */}
            <View style={styles.metaRow}>
              <View style={[styles.dateChip, {
                backgroundColor: dateChipBg, borderColor: dateChipBorder,
                paddingHorizontal: isOverdue || isToday ? 8 : 0,
                paddingVertical: isOverdue || isToday ? 2 : 0,
              }]}>
                <ThemedText type="meta" style={{ color: dateChipColor }}>{date}</ThemedText>
              </View>
              {item.estimated && <ThemedText type="meta" style={{ color: theme.gold }}>{`· ${w.estimate}`}</ThemedText>}
              {item.accountName && <ThemedText type="meta" themeColor="textTertiary">{`· ${item.accountName}`}</ThemedText>}
              {item.paid && <Icon name="check" size={15} color={theme.income} />}
              {renderMeta?.(item)}
            </View>
          </View>
        </Pressable>;
      })}
    </View>)}
    {hiddenCount > 0 && <Pressable
      accessibilityRole="button"
      accessibilityLabel={w.showMore(hiddenCount)}
      onPress={() => setRenderLimit((current) => current + PAYMENT_AGENDA_PAGE_SIZE)}
      style={({ pressed }) => [styles.showMore, {
        borderColor: theme.cardBorder,
        backgroundColor: pressed ? theme.backgroundSelected : 'transparent',
      }]}>
      <ThemedText type="smallBold">{w.showMore(hiddenCount)}</ThemedText>
      <Icon name="chevron-down" size={16} color={theme.textSecondary} />
    </Pressable>}
    {showNote && visibleCount > 0 && <ThemedText type="meta" themeColor="textTertiary" style={styles.notice}>{w.noteBody}</ThemedText>}
  </View>;
});
const styles = StyleSheet.create({
  root: { gap: 12 }, section: { gap: 0 },
  sectionHeading: { minHeight: 32, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  content: { flex: 1, minWidth: 0, gap: 2 }, top: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  grow: { flex: 1, minWidth: 0, gap: 3 }, metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 4, rowGap: 2 },
  dateChip: { borderRadius: 999, borderWidth: 1 },
  stack: { flexDirection: 'column', alignItems: 'flex-start' },
  emptyState: { minHeight: 112, alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 16 },
  emptyIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  emptyAction: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 18 },
  empty: { textAlign: 'center', maxWidth: 280 },
  showMore: { minHeight: 48, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12 },
  notice: { paddingVertical: 8, lineHeight: 20 },
});
