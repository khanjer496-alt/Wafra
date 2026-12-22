import { tapped } from '@/lib/haptics';
import { useCategoryCatalog } from '@/hooks/use-category-catalog';
import React from 'react';
import { useRouter } from '@/hooks/use-app-router';
import { Pressable, StyleSheet, View } from 'react-native';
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
import { merchantSpendingCopy } from '@/lib/merchant-spending-copy';
import { isMoneyMovementOnly, isTransfer as isLedgerTransfer, isUnassignedIncome, UNASSIGNED_TRANSACTION_ACCOUNT_ID } from '@/lib/ledger';
import { transactionSource } from '@/lib/transaction-source';
import { transactionPresentation } from '@/lib/transaction-presentation';
import { transactionsWords } from '@/lib/transactions-copy';
import { isTransferCandidate, transferOwnership } from '@/lib/transfer-reconciliation';
import { transferReviewCopy } from '@/lib/transfer-review-copy';
import { isCheckingMarker } from '@/lib/best-effort-autopost';

interface RowAccessibilityAction { name: string; label: string }

interface TransactionRowProps {
  transaction: Transaction;
  account?: Account;
  onPress?: (transaction: Transaction) => void;
  internal?: boolean;
  hideAmount?: boolean;
  /** Home already shows this single payment in the selected total or daily bar. */
  amountInSummary?: boolean;
  /** Merchant previews can keep their rows dedicated to transaction details. */
  merchantLinks?: boolean;
  /** The row's swipe actions, offered to screen readers on the main target. */
  accessibilityActions?: readonly RowAccessibilityAction[];
  onAccessibilityAction?: (name: string) => void;
  /** Test id for the single-target row (merchantLinks off); the split row keeps its own two ids. */
  testID?: string;
}

/**
 * Two lines: the merchant with "time · source" under it, and the exact amount
 * with its category under it. Larger text stacks the amount; financial values
 * are never ellipsized. The merchant logo tile stays on every merchant row.
 */
function TransactionRowInner({ transaction, account, onPress, internal, hideAmount: hideRowAmount, amountInSummary, merchantLinks = true,
  accessibilityActions, onAccessibilityAction, testID }: TransactionRowProps) {
  const { formatAmount, hidden } = useMoneyFormat();
  const hideAmount = hideRowAmount || hidden;
  const { getCategory, categoryLabel } = useCategoryCatalog();
  const router = useRouter();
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
  const detailLine = meaning ?? [clock, source, accountShort].filter(Boolean).join(' · ');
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
  const amountText = <ThemedText type="smallBold" tabular style={[styles.amount, { color: amountColor }]}>
    {hideAmount ? '••••' : <>{presentation.repayment ? '' : arrived ? '+' : '−'}{formatAmount(transaction.amountFils, { decimals: true })}</>}
  </ThemedText>;
  const secondary = <>
    <ThemedText testID={meaningTestID} type="meta" themeColor="textSecondary" style={styles.metadata}>{detailLine}</ThemedText>
    {!hideRowAmount && presentation.note ? <ThemedText testID="transaction-purpose-note" type="meta" themeColor="textSecondary" style={styles.metadata}>{presentation.note}</ThemedText> : null}
    {accountReview ? <ThemedText type="meta" style={styles.metadata} themeColor="textSecondary">{accountReview}</ThemedText> : null}
    {autoAdded ? <ThemedText testID="best-effort-marker" type="meta" style={[styles.metadata, { color: theme.warning }]}>{autoAdded}</ThemedText> : null}
  </>;

  // Two sibling targets, not a link nested inside a button: the merchant
  // identity opens its summary; the exact amount keeps the original
  // transaction action. No ledger scan or store subscription belongs in a row.
  // Cash withdrawals and other money movements are not merchant spending, so
  // their summary would always read zero.
  if (merchantLinks && onPress && transaction.title.trim() && !presentation.purposeUnclear && !isTransfer && !pending && !isMoneyMovementOnly(transaction)) {
    const merchantWords = merchantSpendingCopy[language === 'ar' ? 'ar' : 'en'];
    const merchantLabel = isIncome ? merchantWords.incomeDetails : merchantWords.merchantDetails;
    return <View style={[styles.row, styles.splitRow, largeText && styles.splitRowLarge]} testID="merchant-transaction-row">
      <Pressable accessibilityRole="button" accessibilityLabel={[`${merchantLabel}: ${presentation.title}`, accountReview, autoAdded].filter(Boolean).join('. ')}
        testID="transaction-merchant-link"
        onPress={() => { tapped(); router.navigate(`/merchant?name=${encodeURIComponent(transaction.title.trim())}${isIncome ? '&type=income' : ''}`); }}
        android_ripple={{ color: theme.backgroundSelected }}
        style={({ pressed }) => [styles.merchantTarget, largeText && styles.merchantTargetLarge,
          pressed && { backgroundColor: theme.backgroundSelected }]}>
        <MerchantAvatar title={transaction.title} category={transaction.category} lookup={logoLookup} size={36} />
        <View style={styles.content}>
          <ThemedText type="smallBold">{presentation.title}</ThemedText>
          {secondary}
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={label} testID="transaction-details-link"
        onPress={() => { tapped(); onPress(transaction); }} android_ripple={{ color: theme.backgroundSelected }}
        {...a11yActions}
        style={({ pressed }) => [styles.entryTarget, largeText && styles.entryTargetLarge,
          pressed && { backgroundColor: theme.backgroundSelected }]}>
        {amountText}
        <ThemedText type="meta" style={styles.metadata} themeColor="textSecondary">{tag}</ThemedText>
      </Pressable>
    </View>;
  }

  return <Pressable testID={testID} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={label}
    onPress={onPress ? () => { tapped(); onPress(transaction); } : undefined}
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
  splitRow: { flexWrap: 'wrap', alignItems: 'flex-start' },
  splitRowLarge: { flexDirection: 'column' },
  merchantTarget: { flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    flexGrow: 1, flexShrink: 1, flexBasis: 160, minWidth: 0, minHeight: 48 },
  merchantTargetLarge: { flexBasis: 'auto', flexGrow: 0, alignSelf: 'stretch' },
  entryTarget: { minHeight: 48, minWidth: 72, maxWidth: '100%', flexShrink: 1,
    alignItems: 'flex-end', justifyContent: 'center', paddingStart: 8, gap: 3 },
  entryTargetLarge: { alignSelf: 'flex-end' },
});
