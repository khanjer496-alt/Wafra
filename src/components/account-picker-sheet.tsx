import { useState } from 'react';
import { Pressable, StyleSheet, View, type ViewProps } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Icon } from '@/components/ui/icon';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';
import { accountDisplayName } from '@/lib/ledger';
import type { Account } from '@/lib/types';

export function useAccountPicker() {
  const [visible, setVisible] = useState(false);
  const [search, setSearch] = useState('');
  function close() {
    setVisible(false);
    setSearch('');
  }
  return { visible, search, setSearch, open: () => setVisible(true), close };
}

type Props = Pick<ViewProps, 'accessibilityLabel' | 'accessibilityRole'> & {
  picker: ReturnType<typeof useAccountPicker>;
  accounts: readonly Account[];
  selectedId: string;
  onSelect: (id: string) => void;
  testID: string;
};

export function AccountPickerSheet({ picker, accounts, selectedId, onSelect, testID, ...group }: Props) {
  const theme = useTheme();
  const needle = picker.search.trim().toLocaleLowerCase();
  return (
    <BottomSheet visible={picker.visible} onClose={picker.close} title={t('account')} testID={testID}>
      <View {...group} style={styles.content}>
        <TextField
          label={t('searchLabel')}
          value={picker.search}
          onChangeText={picker.setSearch}
          placeholder={t('searchAccounts')}
          autoCorrect={false}
        />
        <View>
          {accounts.map((account) => {
            const name = accountDisplayName(account);
            if (needle && !name.toLocaleLowerCase().includes(needle)) return null;
            const active = account.id === selectedId;
            return (
              <Pressable
                key={account.id}
                accessibilityRole="radio"
                accessibilityLabel={name}
                accessibilityState={{ checked: active }}
                aria-checked={active}
                onPress={() => { onSelect(account.id); picker.close(); }}
                style={({ pressed }) => [
                  styles.row,
                  {
                    borderColor: theme.cardBorder,
                    backgroundColor: active ? `${account.color}22` : pressed ? theme.backgroundSelected : 'transparent',
                  },
                ]}>
                <View style={[styles.dot, { backgroundColor: account.color }]} />
                <ThemedText type="small" style={styles.name} numberOfLines={2}>{name}</ThemedText>
                {active && <Icon name="check" size={18} color={theme.primary} strokeWidth={2.4} />}
              </Pressable>
            );
          })}
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: Spacing.three - 2, maxHeight: 480 },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three - 4,
    paddingHorizontal: Spacing.three - 4,
    paddingVertical: Spacing.two + 2,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { flex: 1, minWidth: 0 },
});
