/**
 * Settings → Data and help.
 *
 * Everything that works ON the ledger rather than configuring the app moved
 * here from Settings: exports, protected and plain backups, restore, the
 * category and format clean-ups, feedback, the public links, the founder mark
 * and version, and — last, under its own Danger zone heading — Erase.
 * Nothing was dropped on the way; the capability inventory test reads both
 * screens together.
 *
 * Design language E: the sand band carries the page's name; the sheet holds
 * the grouped rows. Erase is the one irreversible action in the app. Its
 * confirmation is a centred alert card on the sheet surface rather than a
 * bottom sheet, and the way out is named for what it keeps ("Keep my data"),
 * not "Cancel" — and it is the primary button.
 */
import Constants from 'expo-constants';
import * as DocumentPicker from 'expo-document-picker';
import * as Print from 'expo-print';
import { useFocusEffect } from 'expo-router';
import { Pressable } from '@/components/ui/pressable';
import { useRouter } from '@/hooks/use-app-router';
import { runAfterFirstFrames } from '@/lib/after-first-frames';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState as RNAppState,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { BackupSheet, type BackupRequest } from '@/components/backup-sheet';
import { usePrivacyGateCleared } from '@/components/lock-gate';
import { SettingsGroupTitle, SettingsLinkRow } from '@/components/settings-rows';
import { ThemedText } from '@/components/themed-text';
import { EButton } from '@/components/ui/band/e-button';
import { BandScaffold, type BandNav } from '@/components/ui/band-scaffold';
import { ChoiceSheet } from '@/components/ui/choice-sheet';
import { ConfirmSheet } from '@/components/ui/confirm-sheet';
import { Icon, type IconName } from '@/components/ui/icon';
import { Row } from '@/components/ui/layout';
import { WafraMark } from '@/components/wafra-logo';
import { BandLayout, Fonts, ScreenPadding, Spacing, type BandPalette } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useTheme } from '@/hooks/use-theme';
import { noFormatsReason, unreadFormatCount } from '@/lib/accuracy';
import { clearBackgroundRelayRows } from '@/lib/background-relay';
import { BACKUP_FILE_LIMIT, readBackupFile } from '@/lib/backup-file';
import { isSmsScanningAvailable, requestSmsPermission } from '@/lib/auto-import';
import { eraseIosCaptureStore, isCaptureAvailable, setIosCaptureEnabled } from '@/lib/capture';
import {
  EMPTY_FOUNDER_TAP_SEQUENCE,
  isFounderUnlockBuild,
  recordFounderTap,
} from '@/lib/founder-pro';
import { monthEndISO, monthKey, monthStartISO, shortDateWithYear, toISODate } from '@/lib/format';
import { tapped } from '@/lib/haptics';
import { t, tf } from '@/lib/i18n';
import {
  createIosHistoryPostEraseCleanup,
  eraseIosHistorySessions,
  iosSupportsMessageHistory,
} from '@/lib/ios-history-setup';
import { clearIosMessageSetupProgress } from '@/lib/ios-message-onboarding';
import {
  isInternalLaunchDiagnosticsEnabled,
  serializeLaunchMetrics,
} from '@/lib/launch-performance';
import { internalTransferIdsForState, isSpending, liveAccountIds } from '@/lib/ledger';
import { buildLedgerCsv } from '@/lib/ledger-export';
import { displayRegion } from '@/lib/ledger-money';
import { marketCurrencyCode } from '@/lib/markets';
import { configuredPublicUrl } from '@/lib/public-links';
// The same relay client Settings used for erase; see the note there about the
// two incompatible relay clients.
import {
  getRelayConfig,
  getRelayConfigStrict,
  isLegacyShortcutCaptureActive,
  isRelayPlatform,
  RelayError,
  unpairDevice,
  type RelayConfig,
} from '@/lib/relay';
import {
  buildExpenseReportHtml,
  reportExpenses,
} from '@/lib/reimbursement-report';
import { settingsCopy } from '@/lib/settings-copy';
import { BackupPickerSizeError, readBackupPickerCopy, shareGeneratedPdf, shareTextFile, TextFileShareError } from '@/lib/share-text';
import { openShortcutsApp, shortcutCleanupApplies } from '@/lib/shortcut-cleanup';
import { isSmsCorpusExportAvailable, sharePersonalDataForReview } from '@/lib/sms-corpus-export';
import { ClearAllError, parseBackupForRestore, useStore } from '@/lib/store';
import { recordStorageFailure } from '@/lib/storage-diagnostics';
import { uncategorisedMerchants } from '@/lib/uncategorised';
import NotificationReader from '../../modules/notification-reader';
import SmsReader from '../../modules/sms-reader';

export default function SettingsDataScreen() {
  // Design language E: Data and help wears Settings' sand band.
  const band = useBand('settings');
  const router = useRouter();
  const {
    state,
    exportBackup,
    recordBackup,
    getStateSnapshot,
    getStateGeneration,
    clearAll,
    unlockFounderPro,
  } = useStore();
  const copy = settingsCopy(state.language);
  const version = Constants.expoConfig?.version ?? '1.0.0';
  const privacyPolicyUrl = configuredPublicUrl('privacyPolicyUrl');
  const termsOfUseUrl = configuredPublicUrl('termsOfUseUrl');
  const supportUrl = configuredPublicUrl('supportUrl');
  const founderUnlockEnabled =
    Platform.OS !== 'web' && isFounderUnlockBuild();
  const founderTapSequence = useRef(EMPTY_FOUNDER_TAP_SEQUENCE);
  const [publicLinkNotice, setPublicLinkNotice] = useState(false);
  const [eraseDialogVisible, setEraseDialogVisible] = useState(false);
  const [eraseDialogBody, setEraseDialogBody] = useState('');
  const eraseAfterDismiss = useRef(false);
  const [reportScopeSheet, setReportScopeSheet] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [backupRequest, setBackupRequest] = useState<BackupRequest | null>(null);
  const [restored, setRestored] = useState(false);
  const backupAccess = useRef(true);
  backupAccess.current = usePrivacyGateCleared();
  const pickingBackup = useRef(false);
  const backupVisit = useRef(0);
  useFocusEffect(useCallback(() => () => {
    backupVisit.current++;
    setBackupRequest(null);
  }, []));
  const [confirmation, setConfirmation] = useState<{
    question: string;
    body?: string;
    confirmLabel: string;
    cancelLabel?: string;
    destructive?: boolean;
    onConfirm: () => void;
  } | null>(null);

  // Counts on the two clean-up rows. Both helpers walk the whole ledger, which
  // is full-history maintenance, so they never run during the screen's first
  // paint: the rows show their plain description until the scan has run once
  // interactions settle, and a store update refreshes the counts the same way.
  const [cleanupCounts, setCleanupCounts] = useState<{ place: number; unread: number } | null>(null);
  // A zero "formats Wafra couldn't read" is only a finding where the message
  // text is kept (Android, outside Private Mode). On an iPhone or in Private
  // Mode there is nothing to count, so the row keeps its plain description.
  const formatsCountable = noFormatsReason({
    relayPlatform: isRelayPlatform(),
    localCaptureAvailable: isCaptureAvailable(),
    privateMode: state.privateMode,
  }) === 'none-found';
  // Re-run only when an input of the two scans changes, not on every store
  // update (a toggle elsewhere must not re-walk the ledger).
  const { transactions, accounts, merchantOverrides, billAliases } = state;
  useFocusEffect(useCallback(() => {
    let active = true;
    const task = runAfterFirstFrames(() => {
      if (!active) return;
      const snapshot = getStateSnapshot();
      const summary = uncategorisedMerchants(snapshot);
      setCleanupCounts({
        place: summary.merchants.length + summary.paymentPurposes.length,
        unread: unreadFormatCount(snapshot),
      });
    });
    return () => {
      active = false;
      task.cancel();
    };
  // The listed fields are exactly what the two scans read.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getStateSnapshot, transactions, accounts, merchantOverrides, billAliases]));

  /* ── Relay status, for the erase wording ─────────────────────────────── */

  // `undefined` is "not read yet"; on iOS the cautious reading of that is
  // that a pairing exists, so the erase dialog mentions the Shortcut.
  const [relay, setRelay] = useState<RelayConfig | null | undefined>(
    isRelayPlatform() ? undefined : null,
  );
  useFocusEffect(useCallback(() => {
    if (!isRelayPlatform()) return;
    let active = true;
    void getRelayConfig()
      .then((cfg) => { if (active) setRelay(cfg); })
      .catch(() => { if (active) setRelay(null); });
    return () => { active = false; };
  }, []));

  /* ── Personal review export (tester builds) ──────────────────────────── */

  const [personalReviewBusy, setPersonalReviewBusy] = useState(false);
  const [personalReviewCount, setPersonalReviewCount] = useState(0);
  const personalReviewRunning = useRef(false);
  const personalReviewEpoch = useRef(0);
  const personalReviewFocused = useRef(false);
  const personalReviewBackup = useRef(exportBackup);
  personalReviewBackup.current = exportBackup;
  const personalReviewGeneration = getStateGeneration();
  useFocusEffect(useCallback(() => {
    personalReviewFocused.current = true;
    setPersonalReviewBusy(personalReviewRunning.current);
    return () => {
      personalReviewFocused.current = false;
      personalReviewEpoch.current++;
    };
  }, []));
  useEffect(() => { personalReviewEpoch.current++; }, [state.privateMode, personalReviewGeneration]);
  useEffect(() => {
    const subscription = RNAppState.addEventListener('change', next => {
      if (next === 'background') personalReviewEpoch.current++;
    });
    return () => subscription.remove();
  }, []);

  const onFounderLogoTap = async () => {
    if (!founderUnlockEnabled || state.founderPro) return;
    tapped();
    const result = recordFounderTap(founderTapSequence.current, Date.now());
    founderTapSequence.current = result.next;
    if (!result.unlocked) return;
    try {
      await unlockFounderPro();
      Alert.alert(t('founderProUnlockedTitle'), t('founderProUnlockedBody'));
    } catch {
      Alert.alert(t('founderProFailedTitle'), t('founderProFailedBody'));
    }
  };

  const openPublicLink = async (url: string) => {
    setPublicLinkNotice(false);
    try {
      await Linking.openURL(url);
    } catch {
      setPublicLinkNotice(true);
    }
  };

  /* ── Data ───────────────────────────────────────────────────────────── */

  const exportCsv = () => {
    const generation = getStateGeneration();
    const snapshot = getStateSnapshot();
    if (!snapshot.hydrated) return;
    const csv = buildLedgerCsv(snapshot.transactions, snapshot.accounts, snapshot.ledgerMoney, snapshot.customCategories);
    // A whole ledger is far past the intent-payload ceiling; share the file.
    shareTextFile('wafra-export.csv', csv, {
      mimeType: 'text/csv',
      shouldContinue: () => generation === getStateGeneration(),
    }).catch(() => {});
  };

  const backupJson = () => {
    const generation = getStateGeneration();
    if (!backupAccess.current || !getStateSnapshot().hydrated) return;
    const current = () => backupAccess.current && generation === getStateGeneration();
    setRestoreError(null);
    setRestored(false);
    try {
      const madeAt = Date.now();
      const content = exportBackup();
      // The picker measures bytes, while JS string length counts UTF-16 units.
      if (content.length > BACKUP_FILE_LIMIT ||
        (content.length > BACKUP_FILE_LIMIT / 3 && new TextEncoder().encode(content).length > BACKUP_FILE_LIMIT)) {
        setRestoreError(copy.backupPlainTooLarge);
        return;
      }
      shareTextFile('wafra-backup.json', content, {
        mimeType: 'application/json',
        shouldContinue: current,
      }).then(() => {
        // A closed share sheet looks the same as a saved file, so only the person can say it was kept.
        // The share sheet has to be gone before the question can open.
        runAfterFirstFrames(() => {
          if (!current()) return;
          setConfirmation({
            question: copy.backupKeptTitle,
            body: copy.backupKeptBody,
            confirmLabel: copy.backupKeptYes,
            cancelLabel: copy.backupKeptNo,
            onConfirm: () => {
              setConfirmation(null);
              if (current()) recordBackup(madeAt);
            },
          });
        }, { delayMs: 350, idle: false });
      }, () => { if (current()) setRestoreError(copy.backupPlainFailed); });
    } catch {
      setRestoreError(copy.backupPlainFailed);
    }
  };

  const exportPersonalReview = async () => {
    if (personalReviewRunning.current || !isSmsCorpusExportAvailable() || getStateSnapshot().privateMode) return;
    personalReviewRunning.current = true;
    setPersonalReviewBusy(true);
    setPersonalReviewCount(0);
    const epoch = ++personalReviewEpoch.current;
    const generation = getStateGeneration();
    const active = () => personalReviewFocused.current && epoch === personalReviewEpoch.current &&
      generation === getStateGeneration() && !getStateSnapshot().privateMode && RNAppState.currentState === 'active';
    try {
      const granted = await requestSmsPermission();
      if (!active()) return;
      if (!granted) {
        Alert.alert(t('smsCorpusPermissionTitle'), t('smsCorpusPermissionBody'));
        return;
      }
      await sharePersonalDataForReview({
        getBackup: () => personalReviewBackup.current(),
        shouldContinue: active,
        onProgress: count => { if (active()) setPersonalReviewCount(count); },
        dialogTitle: t('personalReviewExportTitle'),
      });
    } catch {
      if (active()) Alert.alert(t('personalReviewExportFailed'), t('smsCorpusFailedBody'));
    } finally {
      personalReviewRunning.current = false;
      if (personalReviewFocused.current) setPersonalReviewBusy(false);
    }
  };

  const confirmPersonalReviewExport = () => {
    if (personalReviewRunning.current || !isSmsCorpusExportAvailable() || getStateSnapshot().privateMode) return;
    const consentEpoch = personalReviewEpoch.current;
    setConfirmation({
      question: t('personalReviewExportConfirmTitle'),
      body: t('personalReviewExportConfirmBody'),
      confirmLabel: t('personalReviewExportConfirm'),
      onConfirm: () => {
        if (personalReviewFocused.current && consentEpoch === personalReviewEpoch.current) void exportPersonalReview();
      },
    });
  };

  const exportLaunchMetrics = () => {
    shareTextFile('wafra-launch-metrics.json', serializeLaunchMetrics(), {
      mimeType: 'application/json',
      dialogTitle: t('launchMetricsDialog'),
    }).catch(() => Alert.alert(t('launchMetricsExportFailed')));
  };

  const createExpenseReport = async (scope: 'month' | 'all') => {
    const generation = getStateGeneration();
    const snapshot = getStateSnapshot();
    if (!snapshot.hydrated) return;
    // Same rule every other total in the app applies: real spending, on an
    // account still in play, neither leg of a move between the user's own
    // accounts. Without it, a legacy own-account sweep (no transfer flag,
    // caught only by internalTransferIds' structural title match) could both
    // stretch an "all time" report back to its date and print on it as a
    // reimbursable expense.
    const liveAccounts = liveAccountIds(snapshot.accounts);
    const internal = internalTransferIdsForState(snapshot);
    const expenses = snapshot.transactions.filter((tx) => isSpending(tx, liveAccounts, internal));
    const currentMonth = monthKey(new Date());
    const from =
      scope === 'month'
        ? monthStartISO(currentMonth)
        : expenses.reduce((earliest, tx) => (tx.date < earliest ? tx.date : earliest), '9999-12-31');
    const to =
      scope === 'month'
        ? monthEndISO(currentMonth)
        : expenses.reduce((latest, tx) => (tx.date > latest ? tx.date : latest), '0000-01-01');

    if (expenses.length === 0 || reportExpenses(expenses, from, to, liveAccounts, internal).length === 0) {
      Alert.alert(t('noExpensesToExport'));
      return;
    }

    try {
      const html = buildExpenseReportHtml({
        customCategories: snapshot.customCategories,
        transactions: snapshot.transactions,
        accounts: snapshot.accounts,
        currency: snapshot.ledgerMoney?.currency ?? marketCurrencyCode(snapshot.marketId),
        currencyExponent: snapshot.ledgerMoney?.exponent ?? 2,
        language: snapshot.language === 'ar' ? 'ar' : 'en',
        // The device Region, not the language: an English (US) phone in the
        // UAE keeps day-first UAE dates.
        region: displayRegion(),
        from,
        to,
      });
      const createFile = () => Print.printToFileAsync({
        html,
        width: 595,
        height: 842,
        margins: { top: 0, right: 0, bottom: 0, left: 0 },
      });
      // Expo Print opens the browser print dialog itself on web. Local URI
      // sharing is deliberately unsupported there.
      if (Platform.OS === 'web') {
        await createFile();
        return;
      }
      await shareGeneratedPdf(createFile, {
        dialogTitle: t('exportExpensePdf'),
        shouldContinue: () => generation === getStateGeneration(),
      });
    } catch (error) {
      Alert.alert(t(error instanceof TextFileShareError && error.code === 'share_unavailable'
        ? 'reportShareUnavailable' : 'reportExportFailed'));
    }
  };

  /**
   * An alert is not a picker: this one chooses what goes in the PDF, so
   * getting it silently wrong — or, on web, getting nothing at all —
   * produces a report about the wrong months.
   */
  const reportScopeChoices = [
    { value: 'month' as const, label: t('currentMoneyMonth') },
    { value: 'all' as const, label: t('allExpenses') },
  ];

  const createProtectedBackup = () => {
    if (!backupAccess.current || pickingBackup.current || !getStateSnapshot().hydrated) return;
    setRestoreError(null);
    setRestored(false);
    setBackupRequest({ file: null, generation: getStateGeneration() });
  };

  const restoreFromFile = async () => {
    if (!backupAccess.current || pickingBackup.current || !getStateSnapshot().hydrated) return;
    const generation = getStateGeneration();
    const visit = backupVisit.current;
    pickingBackup.current = true;
    setRestoreError(null);
    setRestored(false);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
        base64: false,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const { uri, file: selected } = picked.assets[0];
      const content = await readBackupPickerCopy(uri, selected, BACKUP_FILE_LIMIT);
      if (!backupAccess.current || visit !== backupVisit.current ||
        generation !== getStateGeneration() || !getStateSnapshot().hydrated) return;
      const file = readBackupFile(content, parseBackupForRestore);
      if (file) setBackupRequest({ file, generation });
      else setRestoreError(t('notAWafraBackup'));
    } catch (error) {
      if (visit === backupVisit.current) {
        setRestoreError(error instanceof BackupPickerSizeError ? copy.backupFileTooLarge : t('couldNotReadFileBody'));
      }
    } finally {
      pickingBackup.current = false;
    }
  };

  const eraseAllData = async () => {
    if (Platform.OS === 'ios') {
      try {
        await setIosCaptureEnabled(false);
      } catch {
        Alert.alert(t('eraseLocalFailedTitle'), t('eraseCaptureDisableFailedBody'));
        return;
      }
    }
    // Re-read rather than using the `relay` state: this is the destructive
    // path, and a pairing created since this screen mounted must still be
    // torn down.
    let cfg: RelayConfig | null = null;
    try {
      cfg = await getRelayConfigStrict();
    } catch {
      // A locked or damaged Keychain is not proof that this phone was never
      // paired. Stop rather than erase locally while a remote queue and the
      // Shortcut's ingest credential may still be live.
      Alert.alert(t('eraseRelayFailedTitle'), t('eraseRelayFailedBody'));
      return;
    }

    const hadLegacyShortcut = isLegacyShortcutCaptureActive(cfg);
    if (cfg) {
      try {
        await unpairDevice(cfg);
      } catch (error) {
        // Three failures, three different truths. For an owner whose vault
        // still has other devices the relay answers 409 `last_owner` forever,
        // and "connect to the internet and try again" can never work — so
        // that one routes to Trusted devices instead.
        if (error instanceof RelayError && error.code === 'last_owner') {
          setConfirmation({
            question: t('eraseVaultOwnerTitle'),
            body: t('eraseVaultOwnerBody'),
            confirmLabel: t('trustedSettingsRow'),
            onConfirm: () => router.push('/trusted-devices'),
          });
          return;
        }
        Alert.alert(t('eraseRelayFailedTitle'), t('eraseRelayFailedBody'));
        return;
      }
    }

    try {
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
    } catch (error) {
      if (!(error instanceof ClearAllError) || error.stage === 'erase') {
        // The relay half really did succeed — the device row, its queue and its
        // tokens are gone — and only the local ledger survived. Repeating the
        // relay message here would claim the opposite.
        Alert.alert(t('eraseLocalFailedTitle'), t('eraseLocalFailedBody'));
        return;
      }
      const cleanupFailed = error.stage === 'cleanup';
      const failureTitle = cleanupFailed
        ? t('eraseQueueCleanupFailedTitle')
        : t('eraseLocalInitializeFailedTitle');
      const failureBody = cleanupFailed
        ? t('eraseQueueCleanupFailedBody')
        : t('eraseLocalInitializeFailedBody');
      if (shortcutCleanupApplies(hadLegacyShortcut)) {
        Alert.alert(
          failureTitle,
          `${failureBody}\n\n${t('shortcutCleanupErased')}`,
        );
      } else {
        Alert.alert(failureTitle, failureBody);
      }
      return;
    }

    // Both halves are gone, and this is the moment the user believes nothing
    // is left. On iOS a legacy Shortcut may still be installed and still send
    // bank-message text; no API lets this app delete it, so say where it is.
    if (shortcutCleanupApplies(hadLegacyShortcut)) {
      setConfirmation({
        question: t('shortcutStillInstalledTitle'),
        body: t('shortcutCleanupErased'),
        confirmLabel: t('iosOpenShortcutsApp'),
        cancelLabel: t('iosDone'),
        onConfirm: openShortcutsApp,
      });
    }
  };

  /**
   * Erasing reaches the relay too: `eraseAllData` unpairs this phone BEFORE
   * wiping locally, because unpairing needs the admin token the wipe is about
   * to destroy, and it says which half failed rather than swallowing it.
   * The Shortcut sentence is true only where a Shortcut can exist, so a phone
   * that never paired is not warned about one.
   */
  const confirmErase = () => {
    const mentionsShortcut = shortcutCleanupApplies(
      isLegacyShortcutCaptureActive(relay),
    );
    setEraseDialogBody(mentionsShortcut
      ? t('eraseEverythingIosBody')
      : // A phone that reads its own inbox rebuilds the entries on the next
        // scan; promising they are gone for good would be false there.
        isSmsScanningAvailable()
        ? t('eraseEverythingSmsBody')
        : t('eraseEverythingBody'));
    setEraseDialogVisible(true);
  };

  /* ── Rows ───────────────────────────────────────────────────────────── */

  const nav: BandNav = { back: true, title: copy.dataAndHelp };

  const linkRow = (
    title: string,
    subtitle: string | null,
    onPress: () => void,
    { last = false, icon }: { last?: boolean; icon?: IconName } = {},
  ) => (
    <SettingsLinkRow title={title} subtitle={subtitle} onPress={onPress} last={last} icon={icon} palette={band} />
  );

  const publicLinkRow = (
    title: string,
    url: string | null,
    last = false,
  ) => {
    if (url) return linkRow(title, null, () => void openPublicLink(url), { last });
    return (
      <Row last={last} style={{ borderTopColor: band.rule, borderBottomColor: band.rule }}>
        <View style={styles.rowText}>
          <ThemedText type="smallBold" style={{ color: band.text }}>{title}</ThemedText>
          <ThemedText type="meta" style={{ color: band.textSecondary }}>
            {t('publicLinkUnavailable')}
          </ThemedText>
        </View>
        <Icon name="alert" size={15} color={band.statusNear} />
      </Row>
    );
  };

  return (
    <React.Fragment>
      <BandScaffold
        band="settings"
        testID="settings-data-screen"
        nav={nav}
        scrollProps={{ showsVerticalScrollIndicator: false }}
        contentStyle={styles.content}>
        <View testID="settings-data-your-data" style={styles.panel}>
          <SettingsGroupTitle title={copy.yourData} palette={band} />
          {linkRow(t('exportExpensePdf'), copy.exportPdfDetail, () => setReportScopeSheet(true), { icon: 'receipt' })}
          {linkRow(t('exportCsv'), copy.exportCsvDetail, exportCsv, { icon: 'download' })}
          {linkRow(copy.encryptedBackup, copy.encryptedBackupDetail, createProtectedBackup, { icon: 'lock' })}
          {linkRow(copy.backupTitle, copy.backupDetail, backupJson, { icon: 'upload' })}
          {linkRow(copy.restoreTitle, copy.restoreDetail, restoreFromFile, { icon: 'repeat', last: !isInternalLaunchDiagnosticsEnabled() })}
          <View testID="settings-last-backup" style={styles.lastBackup}>
            <ThemedText type="smallBold" style={{ color: band.text }}>
              {state.lastBackupAt === undefined ? copy.backupNone : copy.backupLast(shortDateWithYear(toISODate(new Date(state.lastBackupAt))))}
            </ThemedText>
            <ThemedText type="meta" style={{ color: band.textSecondary }}>{`${copy.backupWhy} ${copy.backupWithoutReview}`}</ThemedText>
          </View>
          {restored && <ThemedText type="small" accessibilityLiveRegion="polite">{copy.backupRestored}</ThemedText>}
          {restoreError && <ThemedText type="small" accessibilityRole="alert"
            testID="settings-restore-error">{restoreError}</ThemedText>}
          {isSmsCorpusExportAvailable() && (
            <View style={styles.tester}>
              <EButton
                palette={band}
                variant="secondary"
                label={t('personalReviewExportTitle')}
                icon="download"
                disabled={personalReviewBusy || state.privateMode}
                onPress={confirmPersonalReviewExport}
              />
              <ThemedText type="meta" style={{ color: band.textSecondary }} accessibilityLiveRegion="polite">
                {personalReviewBusy
                  ? tf('smsCorpusExportProgress', { count: personalReviewCount })
                  : t(state.privateMode ? 'personalReviewExportPrivateMode' : 'personalReviewExportDetail')}
              </ThemedText>
            </View>
          )}
          {isInternalLaunchDiagnosticsEnabled() &&
            linkRow(t('launchMetricsInternal'), t('launchMetricsDetail'), exportLaunchMetrics, { last: true, icon: 'code' })}
        </View>

        <View testID="settings-data-help" style={styles.panel}>
          <SettingsGroupTitle title={copy.helpImprove} palette={band} />
          {linkRow(
            t('sortShops'),
            cleanupCounts ? copy.merchantsToPlace(cleanupCounts.place) : t('sortShopsSettingsDetail'),
            () => router.push('/categorise'),
            { icon: 'sliders' },
          )}
          {linkRow(
            copy.unreadAlerts,
            cleanupCounts && formatsCountable ? copy.unreadFormats(cleanupCounts.unread) : t('improveAccuracySettingsDetail'),
            () => router.push('/accuracy'),
            { icon: 'mail' },
          )}
          {linkRow(
            t('sendFeedback'),
            t('sendFeedbackDetail'),
            () => router.push('/feedback'),
            { last: true, icon: 'spark' },
          )}
        </View>

        {Platform.OS === 'ios' && iosSupportsMessageHistory(Platform.Version) && (
          <View style={styles.panel}>
            {/* Statements bring in the past on iPhone. Reading old texts through
                Shortcuts stays available, but only here, as an experiment. */}
            <SettingsGroupTitle title={copy.advanced} palette={band} />
            {linkRow(
              t('iosPastSmsTitle'),
              t('iosPastSmsDetail'),
              () => router.push({ pathname: '/ios-setup', params: { section: 'history' } }),
              { last: true, icon: 'calendar' },
            )}
          </View>
        )}

        <View testID="settings-data-about" style={styles.panel}>
          <SettingsGroupTitle title={copy.about} palette={band} />
          {publicLinkRow(t('privacyPolicy'), privacyPolicyUrl)}
          {publicLinkRow(t('termsOfUse'), termsOfUseUrl)}
          {publicLinkRow(t('supportWebsite'), supportUrl, true)}
          {publicLinkNotice && (
            <View
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={styles.publicLinkNotice}>
              <Icon name="alert" size={16} color={band.statusOver} />
              <View style={styles.rowText}>
                <ThemedText type="smallBold" style={{ color: band.text }}>{t('legalLinkFailed')}</ThemedText>
                <ThemedText type="meta" style={{ color: band.textSecondary }}>
                  {t('legalLinkFailedBody')}
                </ThemedText>
              </View>
            </View>
          )}
          <View style={styles.about}>
            {founderUnlockEnabled ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('wafraLogo')}
                disabled={state.founderPro}
                hitSlop={4}
                onPress={() => void onFounderLogoTap()}
                style={styles.founderLogoTap}>
                <WafraMark size={34} />
              </Pressable>
            ) : (
              <WafraMark size={34} />
            )}
          </View>
        </View>

        {/* Last, under its own heading, and nothing routine beside it: Erase
            is the only control here that cannot be undone. It is a row like
            its neighbours, told apart by the destructive tone, and it only
            ever opens the confirmation below. */}
        <View testID="settings-data-erase" style={styles.panel}>
          <SettingsGroupTitle title={t('settingsDangerHeader')} palette={band} />
          <SettingsLinkRow
            title={t('eraseAll')}
            icon="trash"
            tone="danger"
            last
            palette={band}
            onPress={confirmErase}
          />
          <ThemedText
            type="meta"
            style={[styles.footer, { color: band.textSecondary }]}
            testID="settings-version-footer">
            {copy.versionFooter(version)}
          </ThemedText>
        </View>
      </BandScaffold>

      <ChoiceSheet
        visible={reportScopeSheet}
        onClose={() => setReportScopeSheet(false)}
        title={t('expenseReportPeriod')}
        body={t('expenseReportPeriodBody')}
        options={reportScopeChoices}
        onSelect={(scope) => void createExpenseReport(scope)}
      />
      <EraseDialog
        palette={band}
        visible={eraseDialogVisible}
        title={copy.eraseTitle}
        body={eraseDialogBody}
        confirmLabel={copy.eraseConfirm}
        keepLabel={copy.eraseKeep}
        onKeep={() => setEraseDialogVisible(false)}
        onErase={() => {
          // iOS drops an alert raised while a Modal is still dismissing, and
          // eraseAllData reports failures through Alert. So on iOS the erase
          // starts from the Modal's onDismiss, after it has fully closed.
          if (Platform.OS === 'ios') eraseAfterDismiss.current = true;
          setEraseDialogVisible(false);
          if (Platform.OS !== 'ios') void eraseAllData();
        }}
        onDismiss={() => {
          if (!eraseAfterDismiss.current) return;
          eraseAfterDismiss.current = false;
          void eraseAllData();
        }}
      />
      {backupRequest && <BackupSheet request={backupRequest} onClose={() => setBackupRequest(null)}
        onRestored={() => setRestored(true)} />}
      {confirmation && (
        <ConfirmSheet
          visible
          onClose={() => setConfirmation(null)}
          question={confirmation.question}
          body={confirmation.body}
          confirmLabel={confirmation.confirmLabel}
          cancelLabel={confirmation.cancelLabel}
          destructive={confirmation.destructive}
          onConfirm={confirmation.onConfirm}
        />
      )}
    </React.Fragment>
  );
}

/**
 * A centred, alert-shaped dialog for the one irreversible action. Drawn, not
 * delegated to `Alert.alert`, because react-native-web's Alert is an empty
 * method and an erase that silently does nothing gets tapped twice. Modal's
 * fade is a cross-fade, which is also what Reduce Motion asks for.
 *
 * Design language E: a card of the lifted surface (the card tone in light;
 * the band's tile tone in dark, where the card would vanish into the scrim),
 * with the sheet's 28pt radius. "Keep my data" is the primary (filled) action and comes
 * first; Erase is the destructive one under it. At the accessibility text
 * sizes the card scrolls rather than pushing its buttons off screen.
 */
function EraseDialog({
  visible,
  title,
  body,
  confirmLabel,
  keepLabel,
  onKeep,
  onErase,
  onDismiss,
  palette,
}: {
  visible: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  keepLabel: string;
  onKeep: () => void;
  onErase: () => void;
  /** iOS only: called once the Modal has fully closed. */
  onDismiss: () => void;
  palette: BandPalette;
}) {
  const theme = useTheme();
  const largeText = useLargeTextLayout();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onDismiss={onDismiss}
      onRequestClose={onKeep}>
      <View style={[styles.scrim, { backgroundColor: theme.scrim }]}>
        <View
          accessibilityViewIsModal
          onAccessibilityEscape={onKeep}
          testID="settings-erase-dialog"
          style={[styles.dialog, palette.scheme === 'dark'
            // Dark: the sheet's card is within a shade of the dimmed page, so
            // the dialog takes the band's lifted tone and its stronger rule.
            ? { backgroundColor: palette.tile, borderColor: palette.bandRule }
            : { backgroundColor: palette.card, borderColor: palette.rule }]}>
          {/* Always scrollable: near the large-text threshold the buttons
              could otherwise be clipped below the card's 90% height. */}
          <ScrollView bounces={false} contentContainerStyle={styles.dialogBody}
            showsVerticalScrollIndicator={largeText}>
            <ThemedText accessibilityRole="header" style={[styles.dialogTitle, { color: palette.text }]}>
              {title}
            </ThemedText>
            <ThemedText type="default" style={{ color: palette.textSecondary }}>
              {body}
            </ThemedText>
            <View style={styles.dialogActions}>
              <EButton palette={palette} label={keepLabel} onPress={onKeep} testID="settings-erase-keep" />
              <EButton
                palette={palette}
                label={confirmLabel}
                color={{ fill: palette.statusOver, text: palette.onFill }}
                onPress={onErase}
                testID="settings-erase-confirm"
              />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  content: { gap: Spacing.two },
  panel: { gap: 0 },
  rowText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  tester: { gap: Spacing.two, paddingVertical: Spacing.two },
  lastBackup: { gap: 2, paddingTop: Spacing.two },
  about: {
    alignItems: 'flex-start',
    paddingTop: Spacing.three,
  },
  founderLogoTap: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  publicLinkNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
    paddingTop: Spacing.two,
  },
  footer: {
    textAlign: 'center',
    paddingTop: Spacing.three,
  },
  scrim: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: ScreenPadding,
  },
  dialog: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '90%',
    borderRadius: BandLayout.sheetRadius,
    // A full rule, not a hairline: in dark mode the lifted card and the dimmed
    // page are close in tone, and the edge is what separates them.
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  dialogBody: { padding: Spacing.four, gap: Spacing.two + 2 },
  dialogTitle: { fontFamily: Fonts.sansSemi, fontSize: 26, lineHeight: 32, letterSpacing: -0.8 },
  dialogActions: {
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
});
