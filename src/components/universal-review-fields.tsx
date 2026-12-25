import React from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Spacing, Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t, type StringKey } from '@/lib/i18n';
import { formatMinorUnits, LEDGER_MONEY_SCHEMA_VERSION, type LedgerMoneySpec } from '@/lib/ledger-money';
import type { UniversalBankEvent, UniversalField, UniversalInstrument, UniversalMoney } from '@/lib/universal-types';

const moneyChoiceKey = (money: UniversalMoney): string =>
  money.currency + ':' + money.exponent + ':' + money.minorUnits;

/**
 * Decimal strings keep every minor unit, including zero/three-decimal currencies.
 * The figure goes through the ledger rows' formatter, so it carries the same
 * device digit grouping ("AED 12,345.67"). The alert's own currency and
 * exponent are kept, never converted; a value that formatter cannot hold
 * exactly (beyond a safe integer) keeps its plain digits.
 */
export function universalMoneyLabel(money: UniversalMoney): string {
  const negative = money.minorUnits.startsWith('-');
  const unsigned = negative ? money.minorUnits.slice(1) : money.minorUnits;
  const minor = /^\d+$/.test(unsigned) ? Number(unsigned) : NaN;
  const exponent = money.exponent;
  let number: string;
  if (Number.isSafeInteger(minor) && (exponent === 0 || exponent === 2 || exponent === 3)) {
    const spec: LedgerMoneySpec = {
      schemaVersion: LEDGER_MONEY_SCHEMA_VERSION,
      currency: money.currency as LedgerMoneySpec['currency'],
      exponent,
    };
    number = formatMinorUnits(minor, spec, { decimals: true });
  } else {
    const digits = unsigned.padStart(exponent + 1, '0');
    number = exponent === 0 ? digits : digits.slice(0, -exponent) + '.' + digits.slice(-exponent);
  }
  return (negative ? '−' : '') + money.currency + ' ' + number;
}

function universalChoices<T>(field: UniversalField<T>, key: (value: T) => string): T[] {
  const values = field.value === null ? field.alternatives : [field.value, ...field.alternatives];
  return [...new Map(values.map((value) => [key(value), value])).values()];
}

/**
 * A bank alert often contains both the transaction amount and a balance/limit.
 * Some parser packs conservatively keep both as amount alternatives. Do not ask
 * the user to choose their AED 37 purchase from an AED 17,997 account balance:
 * secondary money fields are evidence that those numbers mean something else.
 * Fall back to the raw candidates if filtering would remove every possibility.
 */
export function reviewMoneyChoices(event: UniversalBankEvent): UniversalMoney[] {
  const raw = universalChoices(event.amount, moneyChoiceKey)
    .filter((value) => /^[1-9]\d*$/.test(value.minorUnits));
  if (raw.length <= 1) return raw;
  const secondaryFields = [event.balance, event.statementTotal, event.minimumDue, event.creditLimit];
  const secondary = new Set(
    secondaryFields.flatMap((field) => universalChoices(field, moneyChoiceKey).map(moneyChoiceKey)),
  );
  const filtered = raw.filter((value) => !secondary.has(moneyChoiceKey(value)));
  return filtered.length > 0 ? filtered : raw;
}

export const isOrdinaryUniversalPosting = (event: UniversalBankEvent): boolean =>
  ['purchase', 'transfer', 'cash-withdrawal', 'refund', 'fee', 'utility', 'recurring-payment', 'unknown'].includes(event.family) &&
  (event.status === 'posted' || event.status === 'unknown');

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={label}
      accessibilityState={{ selected, checked: selected }} onPress={onPress}
      style={[styles.choice, { borderColor: selected ? theme.primary : theme.controlBorder,
        backgroundColor: selected ? theme.backgroundSelected : theme.background }]}>
      <ThemedText inControl type="smallBold" style={styles.choiceText}>{label}</ThemedText>
      <View style={[styles.selectionMark, { borderColor: selected ? theme.primary : theme.controlBorder }]}>{selected ? <Icon name="check" size={14} color={theme.primary} /> : null}</View>
    </Pressable>
  );
}

export function UniversalReviewFacts({ event, includeAmount = false }: { event: UniversalBankEvent; includeAmount?: boolean }) {
  const moneyFacts: [StringKey, UniversalField<UniversalMoney>][] = [
    ...(includeAmount ? [['genericAmount', event.amount] as [StringKey, UniversalField<UniversalMoney>]] : []),
    ['genericStatementTotal', event.statementTotal], ['genericMinimumDue', event.minimumDue],
    ['genericBalance', event.balance], ['genericCreditLimit', event.creditLimit],
  ];
  const dates: [StringKey, UniversalField<string>][] = [
    ...(includeAmount ? [['genericTransactionDate', event.transactionDate] as [StringKey, UniversalField<string>]] : []),
    ['genericStatementDate', event.statementDate], ['genericDueDate', event.dueDate],
  ];
  return (
    <View style={styles.facts}>
      {moneyFacts.filter(([, field]) => field.evidence !== 'missing').map(([label, field]) => (
        <View key={label} style={styles.fact}>
          <ThemedText type="meta" themeColor="textSecondary">{t(label)}</ThemedText>
          <ThemedText type="smallBold" tabular>
            {universalChoices(field, moneyChoiceKey).map(universalMoneyLabel).join(' / ')}
          </ThemedText>
        </View>
      ))}
      {dates.filter(([, field]) => field.evidence !== 'missing').map(([label, field]) => (
        <View key={label} style={styles.fact}>
          <ThemedText type="meta" themeColor="textSecondary">{t(label)}</ThemedText>
          <ThemedText type="smallBold">{universalChoices(field, String).join(' / ')}</ThemedText>
        </View>
      ))}
      {event.family === 'statement' && event.statementTotal.evidence === 'missing' ? (
        <ThemedText type="small" themeColor="textSecondary">{t('genericMissingStatementTotal')}</ThemedText>
      ) : null}
    </View>
  );
}

export function UniversalReviewFields({ event, money, onMoneyChange, instrument, onInstrumentChange,
  date, onDateChange, observedDate, observedDateLabel }: {
  event: UniversalBankEvent;
  money: UniversalMoney | null;
  onMoneyChange: (value: UniversalMoney) => void;
  instrument: UniversalInstrument | null;
  onInstrumentChange: (value: UniversalInstrument) => void;
  date: string;
  onDateChange: (value: string) => void;
  observedDate: string;
  observedDateLabel?: string;
}) {
  const choices = reviewMoneyChoices(event);
  const instruments = universalChoices(event.instrument, (value) => value.kind + ':' + value.last4);
  const dates = universalChoices(event.transactionDate, String);
  const hasRealDateChoice = dates.some((choice) => choice !== observedDate);
  return (
    <View style={styles.fields}>
      <ThemedText type="smallBold">{t(choices.length > 1 ? 'genericChooseAmount' : 'genericAmount')}</ThemedText>
      {choices.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">{t('genericMissingAmount')}</ThemedText>
      ) : choices.length === 1 ? (
        <ThemedText type="title" tabular style={styles.amount}>{universalMoneyLabel(choices[0])}</ThemedText>
      ) : choices.map((choice) => (
        <Choice key={moneyChoiceKey(choice)} label={universalMoneyLabel(choice)}
          selected={!!money && moneyChoiceKey(money) === moneyChoiceKey(choice)} onPress={() => onMoneyChange(choice)} />
      ))}
      {event.instrument.evidence === 'ambiguous' ? (
        <View style={styles.fields}>
          <ThemedText type="smallBold">{t('genericChooseInstrument')}</ThemedText>
          {instruments.map((choice) => (
            <Choice key={choice.kind + ':' + choice.last4}
              label={t(choice.kind === 'card' ? 'genericCard' : choice.kind === 'account' ? 'genericAccount' : 'genericWallet') +
                (choice.last4 ? ' •' + choice.last4 : '')}
              selected={instrument?.kind === choice.kind && instrument?.last4 === choice.last4}
              onPress={() => onInstrumentChange(choice)} />
          ))}
        </View>
      ) : null}
      {event.transactionDate.evidence !== 'explicit' && hasRealDateChoice ? (
        <View style={styles.fields}>
          <ThemedText type="smallBold">{t('genericChooseDate')}</ThemedText>
          {dates.map((choice) => <Choice key={choice} label={choice} selected={date === choice} onPress={() => onDateChange(choice)} />)}
          <Choice label={(observedDateLabel ?? t('genericUseMessageDate')) + ' · ' + observedDate}
            selected={date === observedDate} onPress={() => onDateChange(observedDate)} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  selectionMark: { width: 20, height: 20, borderRadius: 4, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  fields: { gap: Spacing.two },
  choice: { minHeight: 48, padding: Spacing.three, borderWidth: 1, borderRadius: Radius.md,
    flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  choiceText: { flex: 1 },
  amount: { fontSize: 30, lineHeight: 38 },
  facts: { gap: Spacing.three },
  fact: { gap: Spacing.one },
});
