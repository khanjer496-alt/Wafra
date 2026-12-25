import React from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/controls';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Pressable } from '@/components/ui/pressable';
import { Spacing } from '@/constants/theme';
import { t, type StringKey } from '@/lib/i18n';

interface DetailsSheetProps {
  visible: boolean;
  language?: string;
  onClose(): void;
  section: 'future' | 'history';
  source?: 'message' | 'notification' | 'apple-pay';
  /**
   * iOS 27: the Shortcut carries its automation, so the trigger settings are
   * not the owner's to type. This already-localized line replaces them.
   */
  oneSwitchHelp?: string;
  /**
   * Already-localized advice for "Reinstall Shortcut". It matches the add
   * card (keep the installed copy with Cancel); the older catalog line said
   * to choose Replace, which leaves two copies with one name.
   */
  reinstallHelp?: string;
  fromOnboarding?: boolean;
  actions?: { label: string; onPress(): void }[];
  privacyExpanded: boolean;
  onTogglePrivacy(): void;
}

export const DetailsSheet = ({
  visible, onClose, section, source = 'message', oneSwitchHelp, reinstallHelp, language = 'en', fromOnboarding, actions = [], privacyExpanded, onTogglePrivacy,
}: DetailsSheetProps) => {
  const lineText = (key: StringKey) => key === 'iosMessageHelpReinstall' && reinstallHelp ? reinstallHelp : t(key);
  const walletHelp = t('iosApplePayWalletHelp', language === 'ar' ? 'ar' : 'en');
  const canReinstall = actions.some(action => action.label === t('iosMessageAddAgain'));
  const lines: StringKey[] = section === 'future'
    ? source === 'apple-pay' ? [] : source === 'notification' ? ['iosNotificationSetupSummary', 'iosNotificationHelpInput', 'iosNotificationHelpStatus']
    : ['iosMessageHelpLocal', ...(oneSwitchHelp ? []
      : [...(canReinstall ? ['iosMessageHelpReinstall' as const] : []), 'iosMessageGuideSender' as const, 'iosMessageGuideNoFilter' as const]),
      'iosMessagePermissionBody', 'iosMessagePermissionLocked',
      'iosMessageHelpProof', 'iosMessageSenderUnavailable']
    : ['iosMessageHelpReadable', 'iosMessageHelpCoverage', 'historyReadyCompact',
      'iosMessagePastTiming', 'iosMessageHistoryKeepOpen',
      fromOnboarding ? 'iosMessageHistoryUnavailableOnboarding' : 'iosMessageHistoryUnavailableHelp'];

  return (
    <BottomSheet visible={visible} onClose={onClose} title={t('iosMessageDetailsTitle')}>
      <View style={styles.content}>
        {actions.map((action) => (
          <Button key={action.label} label={action.label} variant="outline" wrapLabel
            onPress={() => { onClose(); action.onPress(); }} />
        ))}
        <View style={styles.section}>
          {section === 'future' && source === 'apple-pay' && <ThemedText type="small" themeColor="textSecondary">{walletHelp}</ThemedText>}
          {section === 'future' && source === 'message' && oneSwitchHelp ? (
            <View style={styles.line}>
              <ThemedText type="small" themeColor="textSecondary" accessible={false}>·</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={styles.lineText}>{oneSwitchHelp}</ThemedText>
            </View>
          ) : null}
          {lines.map((key) => (
            <View key={key} style={styles.line}>
              <ThemedText type="small" themeColor="textSecondary" accessible={false}>·</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" style={styles.lineText}>{lineText(key)}</ThemedText>
            </View>
          ))}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('iosMessagePrivacyDetails')}
          accessibilityState={{ expanded: privacyExpanded }} onPress={onTogglePrivacy} style={styles.disclosure}>
          <ThemedText type="linkPrimary">{t('iosMessagePrivacyDetails')}</ThemedText>
        </Pressable>
        {privacyExpanded && (
          <View style={styles.section}>
            <ThemedText type="small" themeColor="textSecondary">
              {section === 'future' && source === 'apple-pay' ? (language === 'ar' ? 'تُحفظ بيانات الدفع على هذا الجهاز للمراجعة. لا تُرسل إلى خادم.' : 'Payment details stay on this device for Review. They are not sent to a server.') : t(section === 'future' ? source === 'notification' ? 'iosNotificationPrivacyBody' : 'iosLocalPrivacyBody' : 'historyImportPrivacy')}
            </ThemedText>
            {section === 'future' && source === 'message' && (
              <ThemedText type="small" themeColor="textSecondary">{t('iosLocalMigrationBody')}</ThemedText>
            )}
          </View>
        )}
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  content: { gap: Spacing.three },
  section: { gap: Spacing.two },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  lineText: { flex: 1 },
  disclosure: { minHeight: 44, justifyContent: 'center' },
});
