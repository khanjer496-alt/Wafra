import { Pressable } from '@/components/ui/pressable';
import { tapped } from '@/lib/haptics';
import { useCategoryCatalog } from '@/hooks/use-category-catalog';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { MerchantAvatar } from '@/components/ui/merchant-avatar';
import { useLanguage } from '@/hooks/use-language';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useTheme } from '@/hooks/use-theme';
import { useMoneyFormat } from '@/hooks/use-money-format';

import { clockTime } from '@/lib/format';
import { ledgerCurrencyCode } from '@/lib/markets';
import type { Account, Transaction } from '@/lib/types';
import { t } from '@/lib/i18n';
import { merchantLogoScope } from '@/lib/merchant-logo-scope';
import { isTransfer as isLedgerTransfer, isUnassignedIncome, UNASSIGNED_TRANSACTION_ACCOUNT_ID } from '@/lib/ledger';
import { transactionSource } from '@/lib/transaction-source';
import { transactionPresentation } from '@/lib/transaction-presentation';
import { transactionsWords } from '@/lib/transactions-copy';
import { isTransferCandidate, transferOwnership } from '@/lib/transfer-reconciliation';
import { transferReviewCopy } from '@/lib/transfer-review-copy';
import { isCheckingMarker } from '@/lib/best-effort-autopost';

interface RowAccessibilityAction { name: string; label: string }

/** A finger that starts a scroll lands on a row: the row turns grey only if the finger stays. A quick tap still opens it at once. */
const PRESS_DELAY_MS = 100;

interface TransactionRowProps {
  transaction: Transaction;
  account?: Account;
  onPress?: (transaction: Transaction) => void;
  internal?: boolean;
  hideAmount?: boolean;
  /** Home already shows this single payment in the selected total or daily bar. */
  amountInSummary?: boolean;
  /** The row's swipe actions, offered to screen readers on the row. */
  accessibilityActions?: readonly RowAccessibilityAction[];
  onAccessibilityAction?: (name: string) => void;
}

/**
 * Two lines: the merchant with "time · source" under it, and the exact amount
 * with its category under it. Larger text stacks the amount; financial values
 * are never ellipsized. The merchant logo tile stays on every merchant row.
 *
 * The whole row is one target and opens its payment, on every screen. The shop's
 * page is reached from the link in that payment's sheet.
 */
function TransactionRowInner({ transaction, account, onPress, internal, hideAmount: hideRowAmount, amountInSummary,
  accessibilityActions, onAccessibilityAction }: TransactionRowProps) {
  const { formatAmount, hidden } = useMoneyFormat();
  const hideAmount = hideRowAmount || hidden;
  const { getCategory, categoryLabel } = useCategoryCatalog();
  const theme = useTheme();
  const language = useLanguage();
  const largeText = useLargeTextLayout();
  const words = transactionsWords(language);
  const meta = getCategory(transaction.category);
  const sourceKind = transactionSource(transaction);
  // A statement's relay timestamp is an import identity, not a purchase time.
  const clock = sourceKind === 'statement' ? '' : clockTime(transaction);
  const ownership = transferOwnership(transaction);
  const ownTransfer = internal === true || ownership === 'own';
  const presentation = transactionPresentation(transaction, language, ownTransfer);
  const isTransfer = isLedgerTransfer(transaction) || internal === true;
  const pending = !internal && isTransferCandidate(transaction) && ownership === 'unknown';
  const isIncome = transaction.type === 'income' && !isTransfer && !pending;
  // Direction and classification differ: an inbound transfer is positive,
  // but never painted as income. Preserve the shipping accounting distinction.
  const arrived = transaction.type === 'income';
  // What a transfer means stays spelled out; the tag under the amount is short.
  const meaning = pending ? transferReviewCopy(language).ownershipUnknown
    : ownTransfer ? transferReviewCopy(language).confirmedOwn : null;
  const where = presentation.tag ?? meaning ?? (isTransfer ? t('transferLabel', language)
    : transaction.paymentFlowSide === 'receipt' && transaction.category === 'other'
      ? t('registeredBillPayment', language)
      : categoryLabel(meta, language));
  const tag = presentation.tag ?? (isTransfer || pending ? words.transferTag : where);
  // Only spending at a merchant is searched; a transfer of any kind, income or
  // a person's name uses the phone's catalogue only. One rule, shared with the entry sheet.
  const logoLookup = internal === true ? 'on-device' : merchantLogoScope(transaction);
  const source = words.source[sourceKind];
  const meaningTestID = ownTransfer ? 'own-transfer-meaning' : pending ? 'pending-transfer-meaning' : undefined;
  const accountReview = isUnassignedIncome(transaction) || transaction.accountId === UNASSIGNED_TRANSACTION_ACCOUNT_ID
    ? t('incomeAccountReview', language) : null;
  const accountLabel = accountReview ?? account?.name;
  // "••1234" is held left to right: in Arabic the dots would otherwise move
  // past the digits and read as a second separator ("· ·").
  const accountShort = !accountReview && account?.last4
    ? [account.bankName, `\u2066••${account.last4}\u2069`].filter(Boolean).join(' · ') : null;
  const detailLine = meaning ?? [clock, clock ? source : `${source.slice(0, 1).toUpperCase()}${source.slice(1)}`, accountShort].filter(Boolean).join(' · ');
  const autoAdded = transaction.bestEffort
    ? t(isCheckingMarker(transaction.bestEffort) ? 'checkingMark' : 'autoAddedCheck', language) : null;
  const label = [presentation.title, autoAdded, where, !hideRowAmount && presentation.note, accountLabel, clock, source,
    !hideAmount && `${presentation.repayment ? '' : arrived ? t('plusWord', language) : t('minusWord', language)} ${formatAmount(transaction.amountFils, { decimals: true })} ${ledgerCurrencyCode()}`]
    .filter(Boolean).join(', ');
  const a11yActions = accessibilityActions && accessibilityActions.length > 0 && onAccessibilityAction
    ? { accessibilityActions: [...accessibilityActions],
      onAccessibilityAction: (event: { nativeEvent: { actionName: string } }) => onAccessibilityAction(event.nativeEvent.actionName) }
    : {};
  // A transfer's amount is quieter than spending's: it moves money rather
  // than spends it, and a day's total beside it may leave it out.
  const amountColor = isIncome ? theme.income : isTransfer || pending ? theme.textSecondary : theme.text;
  // Held left to right in Arabic, as every amount with its code is: loose, the
  // line draws the sign behind the figure ("37.50−").
  const figure = `${presentation.repayment ? '' : arrived ? '+' : '−'}${formatAmount(transaction.amountFils, { decimals: true })}`;
  const amountText = <ThemedText type="smallBold" tabular style={[styles.amount, { color: amountColor }]}>
    {hideAmount ? '••••' : language === 'ar' ? `\u2066${figure}\u2069` : figure}
  </ThemedText>;
  const secondary = <>
    <ThemedText testID={meaningTestID} type="meta" themeColor="textSecondary" style={styles.metadata}>{detailLine}</ThemedText>
    {!hideRowAmount && presentation.note ? <ThemedText testID="transaction-purpose-note" type="meta" themeColor="textSecondary" style={styles.metadata}>{presentation.note}</ThemedText> : null}
    {accountReview ? <ThemedText type="meta" style={styles.metadata} themeColor="textSecondary">{accountReview}</ThemedText> : null}
    {autoAdded ? <ThemedText testID="best-effort-marker" type="meta" style={[styles.metadata, { color: theme.warning }]}>{autoAdded}</ThemedText> : null}
  </>;

  return <Pressable testID={onPress ? 'transaction-details-link' : undefined} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={label}
    onPress={onPress ? () => { tapped(); onPress(transaction); } : undefined}
    unstable_pressDelay={PRESS_DELAY_MS}
    android_ripple={{ color: theme.backgroundSelected }}
    {...(onPress ? a11yActions : {})}
    style={({ pressed }) => [styles.row, pressed && { backgroundColor: theme.backgroundSelected }]}>
    <MerchantAvatar title={transaction.title} category={transaction.category} lookup={logoLookup} size={36} />
    <View style={[styles.headline, largeText && styles.headlineLarge]}>
      <View style={[styles.content, styles.merchant, largeText && styles.merchantLarge]}>
        <ThemedText type="smallBold">{presentation.title}</ThemedText>
        {secondary}
      </View>
      <View style={[styles.amountColumn, largeText && styles.amountColumnLarge]}>
        {(!amountInSummary || hideAmount) && amountText}
        <ThemedText type="meta" style={styles.metadata} themeColor="textSecondary">{tag}</ThemedText>
      </View>
    </View>
  </Pressable>;
}

// Stable transaction/account references and the shared setEntry handler keep
// unchanged visible rows from rebuilding when import progress updates.
export const TransactionRow = React.memo(TransactionRowInner);
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 9, minHeight: 66, paddingVertical: 8 },
  content: { flex: 1, minWidth: 0, gap: 3 },
  headline: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  headlineLarge: { flexDirection: 'column', gap: 6 },
  merchant: { flexGrow: 1, flexShrink: 1, flexBasis: 120 },
  merchantLarge: { flexBasis: 'auto', flexGrow: 0, alignSelf: 'stretch' },
  amountColumn: { alignItems: 'flex-end', gap: 3, flexShrink: 1 },
  amountColumnLarge: { alignItems: 'flex-start' },
  amount: { flexShrink: 1 },
  metadata: { fontSize: 12, lineHeight: 17, flexShrink: 1 },
});
