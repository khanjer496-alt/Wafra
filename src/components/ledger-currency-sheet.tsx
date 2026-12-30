import { getLocales } from 'expo-localization';
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { SearchField } from '@/components/ui/search-field';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { CURRENCY_MINOR_UNITS } from '@/lib/currency-metadata';
import { currencyName, searchCurrencies } from '@/lib/currency-search';
import { currencySearchCopy } from '@/lib/currency-search-copy';
import { getLanguage, t, tf } from '@/lib/i18n';
import { ledgerMoneySpec } from '@/lib/ledger-money';

const COMMON = [
  'USD', 'EUR', 'GBP', 'JPY', 'INR', 'CAD', 'AUD', 'SGD', 'CHF',
  'AED', 'SAR', 'QAR', 'KWD', 'BHD', 'OMR', 'CNY', 'KRW', 'BRL', 'MXN', 'ZAR',
] as const;

/** Currencies the ledger can represent exactly today (ISO exponents 0, 2 or 3). */
const supportedLedgerCurrencies = (): string[] => Object.keys(CURRENCY_MINOR_UNITS)
  .filter((code) => ledgerMoneySpec(code) !== null)
  .sort();

/** Region is a suggestion only. The user still confirms before the first manual entry. */
export function suggestedLedgerCurrency(): string | null {
  try {
    const code = getLocales()[0]?.currencyCode?.trim().toUpperCase() ?? '';
    return code && ledgerMoneySpec(code) ? code : null;
  } catch {
    return null;
  }
}

export function LedgerCurrencySheet({
  visible,
  value,
  onClose,
  onSelect,
  title,
  body,
}: {
  visible: boolean;
  value: string | null;
  onClose: () => void;
  onSelect: (currency: string) => void;
  /** Reused for "currency paid" on a foreign purchase; defaults to the ledger copy. */
  title?: string;
  body?: string;
}) {
  const [query, setQuery] = useState('');
  const words = currencySearchCopy[getLanguage()];

  return (
    <BottomSheet visible={visible} onClose={onClose} title={title ?? t('ledgerCurrencyTitle')}>
      <ThemedText type="small" themeColor="textSecondary">
        {body ?? t('ledgerCurrencyBody')}
      </ThemedText>
      <SearchField label={words.label} placeholder={words.placeholder} value={query} onChangeText={setQuery}
        autoCapitalize="none" />
      <CurrencyOptions query={query} value={value} title={title}
        onSelect={(code) => { onSelect(code); setQuery(''); onClose(); }} />
    </BottomSheet>
  );
}

/** Its own component, so a closed sheet neither reads the phone's region nor makes its rows. */
function CurrencyOptions({ query, value, title, onSelect }: {
  query: string;
  value: string | null;
  title?: string;
  onSelect: (currency: string) => void;
}) {
  const theme = useTheme();
  const language = getLanguage();
  const suggestion = useMemo(suggestedLedgerCurrency, []);
  const all = useMemo(supportedLedgerCurrencies, []);
  const options = useMemo(() => {
    const everyday = [...new Set([suggestion, value, ...COMMON].filter((code): code is string => !!code))]
      .filter((code) => all.includes(code));
    return query.trim() ? searchCurrencies(query, [...new Set([...everyday, ...all])]).slice(0, 30) : everyday;
  }, [all, query, suggestion, value]);

  return (
    <View style={styles.list} accessibilityRole="radiogroup" accessibilityLabel={title ?? t('ledgerCurrencyTitle')}>
      {options.map((code) => {
        const selected = code === value;
        const exponent = ledgerMoneySpec(code)?.exponent ?? 2;
        const name = currencyName(code, language);
        const suggested = suggestion === code && t('currencySuggestedByPhone');
        return (
          <Pressable
            key={code}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={[code, name, suggested].filter(Boolean).join(language === 'ar' ? '، ' : ', ')}
            onPress={() => onSelect(code)}
            style={({ pressed }) => [
              styles.option,
              { borderColor: theme.cardBorder },
              selected && { backgroundColor: theme.primarySoft, borderColor: theme.primary },
              pressed && { backgroundColor: theme.backgroundSelected },
            ]}>
            <View style={styles.optionCopy}>
              <ThemedText type="smallBold">{code}</ThemedText>
              <ThemedText type="meta" themeColor="textSecondary">
                {`${name} · ${suggested || tf('currencyDecimalPlaces', { count: exponent })}`}
              </ThemedText>
            </View>
            {selected && <Icon name="check" size={17} color={theme.primary} />}
          </Pressable>
        );
      })}
      {options.length === 0 && (
        <View style={styles.empty}>
          <ThemedText type="small" themeColor="textSecondary" accessibilityLiveRegion="polite">{currencySearchCopy[language].none}</ThemedText>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: Spacing.one },
  option: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.control,
  },
  optionCopy: { flex: 1, minWidth: 0, gap: 2 },
  empty: { paddingVertical: Spacing.four, alignItems: 'center' },
});
