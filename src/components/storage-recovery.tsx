/**
 * What the app shows when encrypted persistence cannot safely accept writes.
 *
 * This screen exists because of a specific, silent way to lose someone's data.
 * Hydration fails, `loadPersisted` throws, the store presents an empty state —
 * and until now the next thing the user saw was onboarding, offering "start
 * with sample data" over a ledger that was still sitting on the device. The
 * store latches writes off in that situation, so the overwrite no longer
 * happens; but a welcome screen is still a lie about what the app knows, and
 * the first thing it invites you to do is exactly the wrong thing.
 *
 * So the rules here are narrow and deliberate:
 *
 *   - No onboarding, no sample data, no fresh start. Nothing on this screen
 *     leads anywhere except a retry or an explicit, confirmed erase.
 *   - It says what is true for the failure phase. A failed read preserves the
 *     ledger; an initialization failure happens after erase and must never
 *     claim the old entries remain.
 *   - No native error text, ever. The error that got us here may carry a
 *     merchant, an amount or the failing SQL. The store hands over a category
 *     from a closed vocabulary, which is enough to choose the right sentence
 *     and cannot carry a ledger row. See `storage-diagnostics.ts`.
 *   - Erase is two taps with a different question in between, and the second
 *     one names what it destroys. It is the only irreversible thing the app
 *     can do to itself.
 */
import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/controls';
import { Icon } from '@/components/ui/icon';
import { Colors, Fonts, Radius, ScreenPadding, Spacing } from '@/constants/theme';
import { committed } from '@/lib/haptics';
import { t } from '@/lib/i18n';
import { clearBackgroundRelayRows } from '@/lib/background-relay';
import { eraseIosCaptureStore, setIosCaptureEnabled } from '@/lib/capture';
import {
  createIosHistoryPostEraseCleanup,
  eraseIosHistorySessions,
} from '@/lib/ios-history-setup';
import { clearIosMessageSetupProgress } from '@/lib/ios-message-onboarding';
import {
  getRelayConfigStrict,
  isLegacyShortcutCaptureActive,
  isRelayPlatform,
  unpairDevice,
} from '@/lib/relay';
import { openShortcutsApp, shortcutCleanupApplies } from '@/lib/shortcut-cleanup';
import { recordStorageFailure, type StorageFailure } from '@/lib/storage-diagnostics';
import { useStore, type StorageRecoveryState } from '@/lib/store';
import NotificationReader from '../../modules/notification-reader';
import SmsReader from '../../modules/sms-reader';

/** Matches the onboarding surface it stands in for: night, whatever the OS says. */
const night = Colors.dark;

/**
 * `failure` arrives as a prop rather than off the store on purpose: the gate is
 * what decides this screen is warranted, so it is also what says which failure
 * it is showing. Only the ACTIONS are pulled from the store here.
 */
export function StorageRecovery({
  failure,
  recoveryState,
}: {
  failure: StorageFailure | null;
  recoveryState: StorageRecoveryState;
}) {
  const { retryingHydration, retryHydration, clearAll } = useStore();
  const [confirmingErase, setConfirmingErase] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [eraseFailed, setEraseFailed] = useState(false);
  /**
   * Set only when a retry actually came back unsuccessful. Without it, a second
   * attempt looks identical to the first and the button reads as if it did
   * nothing.
   */
  const [retriedInVain, setRetriedInVain] = useState(false);

  const erasedButUninitialized = recoveryState === 'erased-initialize';
  const erasedButUncleared = recoveryState === 'erased-cleanup';
  const erased = erasedButUninitialized || erasedButUncleared;
  // The key never leaves the phone that made it, so this is what a ledger
  // copied to a new phone looks like. Trying again cannot help. A backup file
  // can, and the first screen, which an erase leads to here, is where it goes.
  const keyMismatch = !erased && failure?.category === 'key-mismatch';

  const onRetry = async () => {
    setRetriedInVain(false);
    // The outcome comes back from the call rather than being inferred from
    // `hydrationFailed`, which this closure captured before the read ran.
    if (!(await retryHydration())) setRetriedInVain(true);
  };

  const onErase = async () => {
    setErasing(true);
    setEraseFailed(false);
    try {
      if (Platform.OS === 'ios') await setIosCaptureEnabled(false);
      const relay = isRelayPlatform() ? await getRelayConfigStrict() : null;
      const hadLegacyShortcut = isLegacyShortcutCaptureActive(relay);
      if (relay) await unpairDevice(relay);
      const notificationReader = NotificationReader;
      const cleanupCaptureQueue = isRelayPlatform()
        ? createIosHistoryPostEraseCleanup({
            eraseCapture: eraseIosCaptureStore,
            eraseHistory: eraseIosHistorySessions,
            clearMessageSetup: clearIosMessageSetupProgress,
            clearBackground: async () => {
              await clearBackgroundRelayRows();
            },
            onStepFailure: (step, error) => {
              recordStorageFailure(`destroy:${step}`, error);
            },
          })
        : Platform.OS === 'android'
          ? async () => {
              try {
                if (!SmsReader?.clearCaptured || !(await SmsReader.clearCaptured())) {
                  throw new Error('sms_capture_cleanup_failed');
                }
              } catch (error) {
                recordStorageFailure('destroy:sms', error);
                throw error;
              }
              try {
                if (notificationReader && !(await notificationReader.clearCaptured())) {
                  throw new Error('notification_capture_cleanup_failed');
                }
              } catch (error) {
                recordStorageFailure('destroy:notifications', error);
                throw error;
              }
            }
          : undefined;
      await clearAll(cleanupCaptureQueue);
      committed();
      if (shortcutCleanupApplies(hadLegacyShortcut)) {
        // The destructive confirmation already explains this handoff. clearAll
        // replaces the failed store and can unmount this screen immediately,
        // so open Apple's only cleanup surface before that transition can hide
        // a second in-app control.
        openShortcutsApp();
      }
    } catch {
      // `clearAll` throws when the erase or the blank-store write failed. The
      // reason is already recorded to logcat and to the diagnostics file; what
      // belongs on screen is only that it did not finish.
      setEraseFailed(true);
      setErasing(false);
      setConfirmingErase(false);
    }
  };

  const retryAction = (
    <Button
      variant={keyMismatch ? 'ghost' : 'filled'}
      label={retryingHydration ? t('storageRecoveryRetrying') : t('storageRecoveryRetry')}
      disabled={retryingHydration}
      onPress={() => void onRetry()}
      labelColor={keyMismatch ? night.textSecondary : night.onPrimary}
      style={keyMismatch ? styles.ghost : { backgroundColor: night.primary }}
    />
  );
  // Erase never fires from here. It opens the question below, which is the
  // only place the destructive call exists.
  const eraseAction = !erased && (
    <Button
      variant="ghost"
      label={t(keyMismatch ? 'storageRecoveryKeyEraseCta' : 'storageRecoveryEraseCta')}
      disabled={retryingHydration}
      onPress={() => setConfirmingErase(true)}
      labelColor={keyMismatch ? night.text : night.textSecondary}
      style={styles.ghost}
    />
  );

  if (confirmingErase) {
    return (
      <View style={[StyleSheet.absoluteFillObject, styles.root]}>
        <StatusBar style="light" />
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            <View style={styles.top}>
              <View style={[styles.halo, { backgroundColor: night.expenseSoftBg }]}>
                <Icon name="trash" size={26} color={night.expense} />
              </View>
              <ThemedText
                style={styles.headline}
                accessibilityRole="header">
                {t('storageRecoveryEraseTitle')}
              </ThemedText>
              <ThemedText style={styles.sub}>{t('storageRecoveryEraseBody')}</ThemedText>
            </View>
            <View style={styles.actions}>
              <Button
                variant="danger"
                label={t('storageRecoveryEraseConfirm')}
                disabled={erasing}
                onPress={() => void onErase()}
                labelColor={night.expense}
                style={{ borderColor: night.expenseSoftBorder, backgroundColor: night.expenseSoftBg }}
              />
              {/* Cancel is the ordinary-weight, safe option and it is listed
                  second so the destructive one is never the resting choice. */}
              <Button
                variant="ghost"
                label={t('storageRecoveryEraseKeep')}
                disabled={erasing}
                onPress={() => setConfirmingErase(false)}
                labelColor={night.text}
                style={styles.ghost}
              />
              {erasing && <ActivityIndicator color={night.primary} />}
            </View>
          </ScrollView>
        </SafeAreaView>
      </View>
    );
  }

  return (
    <View style={[StyleSheet.absoluteFillObject, styles.root]}>
      {/* Night whatever the phone's appearance says, the clock included. */}
      <StatusBar style="light" />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <View style={styles.top}>
            <View style={styles.halo}>
              <Icon name="lock" size={26} color={night.primary} />
            </View>
            <ThemedText
              style={styles.headline}
              accessibilityRole="header">
              {t(erased ? 'storageRecoveryInitializeTitle' : keyMismatch ? 'storageRecoveryKeyTitle' : 'storageRecoveryTitle')}
            </ThemedText>
            <ThemedText style={styles.sub} accessibilityLiveRegion="polite">
              {erasedButUncleared
                ? t('storageRecoveryCleanupBody')
                : erasedButUninitialized
                ? t('storageRecoveryInitializeBody')
                : keyMismatch
                  ? t('storageRecoveryKeyBody')
                  : t('storageRecoveryBody')}
            </ThemedText>
            {keyMismatch && (
              <>
                <ThemedText style={styles.sub}>{t('storageRecoveryKeyOldPhone')}</ThemedText>
                <ThemedText style={styles.sub}>{t('storageRecoveryKeyBackup')}</ThemedText>
                <ThemedText style={styles.sub}>{t('storageRecoveryKeyNoBackup')}</ThemedText>
              </>
            )}
            {/* This hint describes the iOS protected-storage case. Android's
                transient SQLite failures are not fixed by "unlocking the phone",
                so showing it there sends the user toward the wrong remedy. */}
            {Platform.OS === 'ios' && !keyMismatch && !erased && (
              <ThemedText style={styles.hint}>{t('storageRecoveryHint')}</ThemedText>
            )}
            {retriedInVain && (
              <ThemedText accessibilityLiveRegion="polite" style={[styles.note, { color: night.warning }]}>
                {t(erased
                  ? erasedButUncleared
                    ? 'storageRecoveryCleanupRetryFailed'
                    : 'storageRecoveryInitializeRetryFailed'
                  : 'storageRecoveryRetryFailed')}
              </ThemedText>
            )}
            {eraseFailed && (
              <ThemedText accessibilityLiveRegion="polite" style={[styles.note, { color: night.warning }]}>
                {t('storageRecoveryEraseFailed')}
              </ThemedText>
            )}
          </View>

          <View style={styles.actions}>
            {keyMismatch && eraseAction}
            {retryAction}
            {retryingHydration && <ActivityIndicator color={night.primary} />}
            {!keyMismatch && eraseAction}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', backgroundColor: night.background },
  safe: { flex: 1, width: '100%', maxWidth: 520 },
  body: {
    flexGrow: 1,
    paddingHorizontal: ScreenPadding,
    paddingBottom: Spacing.four,
    justifyContent: 'space-between',
  },
  top: { paddingTop: Spacing.five, gap: Spacing.three },
  halo: {
    width: 58,
    height: 58,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: night.primarySoft,
  },
  headline: {
    fontFamily: Fonts.sansSemi,
    fontSize: 29,
    lineHeight: 36,
    letterSpacing: -0.85,
    color: night.text,
    maxWidth: 360,
  },
  sub: { fontFamily: Fonts.sans, fontSize: 14, lineHeight: 22, color: night.textSecondary },
  hint: { fontFamily: Fonts.sans, fontSize: 12, lineHeight: 18, color: night.textTertiary },
  note: { fontSize: 12, lineHeight: 18 },
  actions: { marginTop: Spacing.five, gap: Spacing.two + 2 },
  ghost: { borderWidth: 1, borderColor: night.cardBorderStrong, borderRadius: Radius.control },
});
