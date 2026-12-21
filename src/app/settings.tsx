import { complimentaryCopy } from '@/lib/complimentary-copy';
/**
 * Settings.
 *
 * Grouped by what a row does TO YOU, not by what it does inside: what Wafra
 * captures, what it tells you, how it looks, where you bank, and who can get
 * in. Everything that works ON the ledger — exports, backup and restore, the
 * clean-ups, feedback, the public links and Erase — lives one tap further in,
 * on "Data and help" (settings-data.tsx). Nothing was dropped in that move.
 *
 * Two rules hold the screen together, and both were broken before:
 *
 * 1. A chevron means "a choice opens" — a screen, or a picker. It never means
 *    "tapping this has already changed the setting". Country and Language
 *    both used to be one-tap cycles wearing that chevron.
 * 2. A row that leads to the paywall says so before it is tapped. Back up and
 *    Restore bounced a free user to /pro while Export CSV and Expense report,
 *    one hairline below them, simply worked.
 */
import { workflowCopy } from '@/components/workflows/workflow-copy';
import * as LocalAuthentication from 'expo-local-authentication';

import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useRouter } from '@/hooks/use-app-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState as RNAppState,
  I18nManager,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { BiometricGlyph, useBiometricKind } from '@/components/biometric-glyph';
import { ProSheet } from '@/components/pro/pro-sheet';
import { BandTitle } from '@/components/settings-band/band-title';
import {
  SettingsGroupTitle,
  SettingsIconTile,
  SettingsLinkRow,
  SettingsSwitchRow,
} from '@/components/settings-rows';
import { ThemedText } from '@/components/themed-text';
import { CountryPickerSheet, countryPickerName } from '@/components/country-picker-sheet';
import { LedgerCurrencySheet } from '@/components/ledger-currency-sheet';
import { COUNTRY_UNKNOWN } from '@/lib/country';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { ChoiceSheet } from '@/components/ui/choice-sheet';
import { ConfirmSheet } from '@/components/ui/confirm-sheet';
import { EButton } from '@/components/ui/band/e-button';
import { Icon, type IconName } from '@/components/ui/icon';
import { Block } from '@/components/ui/layout';
import { BandScaffold, type BandNav } from '@/components/ui/band-scaffold';
import { bandPalette, Colors, Fonts, Spacing } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useAutoImport } from '@/hooks/use-auto-import';
import {
  getChargeAlertPreference,
  setChargeAlertsEnabled,
} from '@/lib/background-relay';
import {
  cancelDailySummary,
  notificationDeliveryAllowed,
  requestNotificationPermission,
  syncDailySummary,
} from '@/lib/notifications';
import {
  hasSmsPermission,
  isSmsScanningAvailable,
  openSmsPermissionSettings,
  openSmsRevocationSettings,
  openBankNotificationAccessSettings,
  requestSmsDeliveryPermission,
  requestSmsPermission,
} from '@/lib/auto-import';
import { APP_LOCK_AUTH_OPTIONS, appLockOwnerPrompt, deviceLockLevel, unlockOutcome } from '@/lib/app-lock';
import { tapped } from '@/lib/haptics';
import { resolvedAndroidCaptureSources } from '@/lib/android-capture-sources';
import { ledgerCurrencyDisplay } from '@/lib/markets';
import { hasNonTrialAccess, isProActive, proUsableOnThisDevice, trialDaysLeft } from '@/lib/purchases';
// Deliberately this branch's relay client, not the other one's isRelaySupported/
// unpairRelay/stopRelayWake trio: the two relay clients speak incompatible wire
// contracts (four scoped tokens here vs one there), and mixing their entry
// points compiles on a good day and 401s on the device.
import {
  getRelayConfig,
  isLegacyShortcutCaptureActive,
  isRelayPlatform,
  type RelayConfig,
} from '@/lib/relay';
import {
  getIosInstantAlertsEnabled,
  isCaptureAvailable,
  resumeIosCaptureIfSetUp,
  setIosInstantAlertsEnabled,
} from '@/lib/capture';
import type { OnboardingAlertDelivery } from '@/lib/types';
import {
  ALERT_DELIVERY_PRESETS,
  onboardingHistoryGap,
  onboardingNoAutomaticCapture,
  onboardingProfileWithAlerts,
} from '@/lib/onboarding';
import { useStore } from '@/lib/store';
import { ledgerStateHasMoney } from '@/lib/ledger-money';
import { detailsWords } from '@/lib/details-copy';
import { scaleTextStyleForE2E } from '@/lib/e2e-font-scale';
import { settingsCopy } from '@/lib/settings-copy';
import { settingsECopy } from '@/lib/settings-e-copy';
import { settingsSectionScrollY } from '@/lib/settings-layout';
import { widgetsCopy } from '@/lib/widgets-copy';
import { freeCaptureCopy } from '@/lib/free-capture-copy';
import { proCopy } from '@/lib/pro-copy';
import {
  iosCaptureManageIntent,
  iosCaptureSwitchIntent,
  proGateFor,
  type ProGatedFeature,
} from '@/lib/pro-gate';
import { androidSmsAddedThisMonth, captureLastHandledLabel } from '@/lib/settings-status';
import type { ThemePreference } from '@/lib/theme-preference';
import NotificationReader from '../../modules/notification-reader';
import {
  bankNotificationAdmissionExpiresAt,
  isBankNotificationCaptureAvailable,
} from '@/lib/trusted-bank-notification-packages';
import SmsReader from '../../modules/sms-reader';
import { t, tf } from '@/lib/i18n';

/**
 * A language is named in its own language, in both languages: an Arabic
 * speaker looking for Arabic looks for "العربية", not for a translation of
 * the word "Arabic". These two are the same string in every locale, which is
 * why they are the only user-visible text on this screen that does not go
 * through t().
 */
const LANGUAGE_NAMES = { en: 'English', ar: 'العربية' } as const;
/** The language row's tile glyph: the same letter in either interface language. */
const LANGUAGE_GLYPH = 'ع';

// Match setting names, section titles and common synonyms. Never index the
// user's messages, ledger or device names. Arabic vowel marks are optional.
const searchText = (value: string) => value.toLowerCase()
  .replace(/[\u0640\u064b-\u065f\u0670\u200e\u200f]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[-\s]+/g, ' ').trim();

// Map customer search terms to the product vocabulary. Keep partial matches
// as people type, without presenting free capture as a storefront offer.
const searchAliases = Object.entries({ trial: 'subscription', تجربة: 'اشتراك' })
  .map(([alias, keyword]) => [searchText(alias), keyword] as const);

function settingsSearch(query: string) {
  const terms = searchText(query).split(' ').filter(Boolean);
  return function matches<Key extends string>(heading: string, rows: Record<Key, string[] | false>) {
    const visible = new Set<Key>();
    for (const id of Object.keys(rows) as Key[]) {
      const words = rows[id];
      if (!Array.isArray(words)) continue;
      if (terms.length) {
        const label = searchText([heading, ...words].join(' '));
        if (!terms.every(term => label.includes(term) || searchAliases.some(
          ([alias, keyword]) => alias.includes(term) && label.includes(keyword),
        ))) continue;
      }
      visible.add(id);
    }
    return visible;
  };
}

/** Splits reviewed copy at sentence ends so each statement reads as one point. */
function privacySentences(text: string): string[] {
  const parts = text.split(/\.\s+/);
  return parts.map((part, index) => (index < parts.length - 1 ? `${part}.` : part)).filter((part) => part.trim().length > 0);
}

export default function SettingsScreen() {
  // Design language E: Settings wears the sand band.
  const band = useBand('settings');
  const largeText = useLargeTextLayout();
  const { width, fontScale } = useWindowDimensions();
  const router = useRouter();
  const {
    state,
    setAppLock,
    setPrivacyPreferences,
    setDailySummary,
    setPrivateMode,
    setCaptureOptOut,
    setBestEffortAutoPost,
    setShareAlertFormats,
    setShareUsageCounts,
    setShareProductActivity,
    setShareMessagePatterns,
    clearSharedAlertFormats,
    setAndroidCaptureSources,
    beginHistoryImport,
    setLedgerMoney,
    setCountry,
    setUiLanguage,
    getStateSnapshot,
    setThemePreference,
    setOnboardingProfile,
  } = useStore();

  const themeChoice: ThemePreference =
    state.themePreference === 'light' || state.themePreference === 'dark'
      ? state.themePreference
      : 'system';

  const language: 'en' | 'ar' = state.language === 'ar' ? 'ar' : 'en';
  const reviewAlertCount = state.reviewTray.pending.filter(
    (item) => item.expiresAt > Date.now(),
  ).length;
  // `undefined` is "not read yet" and `null` is "read, and there is no pairing".
  // Collapsing the two would print "not connected" for a frame to a user whose
  // capture is in fact running, on the screen where they came to check.
  const [relay, setRelay] = useState<RelayConfig | null | undefined>(
    isRelayPlatform() ? undefined : null,
  );
  const relayStatusRefreshGeneration = useRef(0);
  const iosCapturePreferenceInFlight = useRef<Promise<void> | null>(null);
  const {
    captureState,
    iosCaptureStatus,
    recoverIosCaptureQueue,
  } = useAutoImport(false, true);
  const [smsGranted, setSmsGranted] = useState(false);
  const copy = settingsCopy(state.language);
  const widgetWords = widgetsCopy(state.language);
  const biometricKind = useBiometricKind();
  const { section } = useLocalSearchParams<{ section?: string; onboarding?: string }>();
  const scrollRef = useRef<ScrollView>(null);
  const importsOffset = useRef<number | null>(null);
  // The end of the band content inside the band's column; with the Capture
  // group's offset inside the sheet it places a recovery link's scroll.
  const bandContentBottom = useRef<number | null>(null);
  const contentHeight = useRef(0);
  const recoveredSection = useRef<string | null>(null);
  const [privacyDetailsVisible, setPrivacyDetailsVisible] = useState(section === 'privacy');
  const scrollToRequestedSection = useCallback(() => {
    if (section !== 'imports' || recoveredSection.current === section ||
      importsOffset.current === null || bandContentBottom.current === null || !scrollRef.current) return;
    const target = settingsSectionScrollY(bandContentBottom.current, importsOffset.current);
    if (contentHeight.current <= target) return;
    scrollRef.current.scrollTo({ y: target, animated: false });
    recoveredSection.current = section;
  }, [section]);
  useEffect(() => {
    recoveredSection.current = null;
    if (section === 'privacy') setPrivacyDetailsVisible(true);
    scrollToRequestedSection();
  }, [section, scrollToRequestedSection]);
  const [currencySheetVisible, setCurrencySheetVisible] = useState(false);
  const [countrySheetVisible, setCountrySheetVisible] = useState(false);

  const [instantAlerts, setInstantAlerts] = useState(false);
  const [notificationDeliveryEnabled, setNotificationDeliveryEnabled] = useState(false);
  // Only builds carrying the delivery receiver can post at delivery time.
  const instantAvailable = isSmsScanningAvailable() && SmsReader?.setInstantAlerts != null;
  const notifAvailable = Platform.OS === 'android' &&
    isBankNotificationCaptureAvailable(NotificationReader?.isAvailable?.() === true);
  // The per-charge alert exists on both platforms by two different mechanisms
  // and on the web by neither, so the notification group's closing hairline
  // has to be drawn under whichever row is actually last.
  const legacyChargeAlertsAvailable = isLegacyShortcutCaptureActive(relay);
  // iPhone local capture posts its banner from the App Intent, natively, like
  // Android's delivery receiver. Null until read, or on a binary without it.
  const [iosInstantAlerts, setIosInstantAlertsState] = useState<boolean | null>(null);
  const iosInstantAlertsAvailable = Platform.OS === 'ios' && !legacyChargeAlertsAvailable &&
    iosInstantAlerts !== null;
  const chargeAlertsAvailable = instantAvailable || notifAvailable || legacyChargeAlertsAvailable ||
    iosInstantAlertsAvailable;

  const refreshRelayStatus = useCallback(async (): Promise<void> => {
    const generation = ++relayStatusRefreshGeneration.current;
    try {
      const cfg = await getRelayConfig();
      if (generation !== relayStatusRefreshGeneration.current) return;
      setRelay(cfg);
    } catch {
      if (generation !== relayStatusRefreshGeneration.current) return;
      setRelay(null);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!isRelayPlatform()) return;
      void refreshRelayStatus();
      return () => {
        relayStatusRefreshGeneration.current += 1;
      };
    }, [refreshRelayStatus]),
  );

  // Settings remains focused while Wafra is backgrounded behind Shortcuts.
  // Navigation focus therefore cannot refresh this row on its own.
  useEffect(() => {
    if (!isRelayPlatform()) return;
    const sub = RNAppState.addEventListener('change', (next) => {
      if (next === 'active') void refreshRelayStatus();
    });
    return () => {
      sub.remove();
      relayStatusRefreshGeneration.current += 1;
    };
  }, [refreshRelayStatus]);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let current = true;
    void getIosInstantAlertsEnabled()
      .then((enabled) => {
        if (current) setIosInstantAlertsState(enabled);
      })
      .catch(() => {
        // Unreadable: keep the switch hidden rather than guess its state.
      });
    return () => {
      current = false;
    };
  }, []);

  const toggleIosInstantAlerts = async (enabled: boolean) => {
    if (enabled) {
      const allowed = await requestNotificationPermission().catch(() => false);
      if (!allowed) {
        Alert.alert(t('notificationsOff'), t('notificationsOffBody'));
        return;
      }
    }
    setIosInstantAlertsState(enabled);
    try {
      await setIosInstantAlertsEnabled(enabled);
    } catch {
      // Show what the device actually stored, not what was asked for.
      setIosInstantAlertsState(!enabled);
    }
  };

  useEffect(() => {
    if (!isSmsScanningAvailable()) return;
    hasSmsPermission().then(setSmsGranted).catch(() => {});
    // The native side owns this one — the receiver reads it from
    // SharedPreferences long after this screen is gone.
    try {
      setInstantAlerts(SmsReader?.getInstantAlerts?.() ?? false);
    } catch {
      // An older build without the function: leave it off.
    }
  }, []);

  /* ── Pro gating ─────────────────────────────────────────────────────── */

  const proActive = isProActive(state);
  /**
   * The Pro sheet over Settings, open on the gated feature that was tapped.
   * A gated control used to leave Settings for the full-screen /pro route;
   * now the same checkout comes to the control (pro-gate.ts decides).
   */
  const [proSheet, setProSheet] = useState<ProGatedFeature | null>(null);

  const gated = (feature: ProGatedFeature, fn: () => void) => () => {
    const blocked = proGateFor(proActive, feature);
    if (blocked) setProSheet(blocked);
    else fn();
  };

  /* ── Privacy ────────────────────────────────────────────────────────── */

  const toggleAppLock = async (enabled: boolean) => {
    if (Platform.OS === 'web') {
      // The web build has no native lock to confirm: switching off only clears the preference.
      if (!enabled) await setAppLock(false).catch(() => Alert.alert(t('notAvailable'), t('privacyPreferenceFailed')));
      else Alert.alert(t('notAvailable'), t('appLockPhoneOnly'));
      return;
    }
    // Turning the lock off asks for the same owner authentication as turning
    // it on, or anyone holding the unlocked phone could switch it off. A
    // failed or cancelled prompt leaves the setting as it was.
    // Any owner authentication will do — a passcode-only phone included. The
    // gate accepts the passcode (app-lock.ts), so refusing to turn the lock
    // on without biometrics would only be inconsistent.
    let level: ReturnType<typeof deviceLockLevel> = 'passcode';
    try {
      level = deviceLockLevel(await LocalAuthentication.getEnrolledLevelAsync());
    } catch {
      level = 'passcode';
    }
    if (level === 'none') {
      Alert.alert(
        t(Platform.OS === 'ios' ? 'noScreenLockIos' : 'noScreenLock'),
        t(Platform.OS === 'ios' ? 'noScreenLockBodyIos' : 'noScreenLockBody'),
      );
      return;
    }
    // While the lock is on, the gate's re-lock listener is live: tell it this
    // sheet is the owner answering (lock-gate.tsx), not the app being left.
    appLockOwnerPrompt.begin();
    let result: LocalAuthentication.LocalAuthenticationResult;
    try {
      result = await LocalAuthentication.authenticateAsync({
        promptMessage: t(enabled ? 'confirmAppLock' : 'confirmDisableAppLock'),
        ...APP_LOCK_AUTH_OPTIONS,
      });
    } finally {
      appLockOwnerPrompt.end();
    }
    const outcome = unlockOutcome(result);
    if (outcome === 'unlocked') {
      appLockOwnerPrompt.confirmed();
      await setAppLock(enabled).catch(() => Alert.alert(t('notAvailable'), t('privacyPreferenceFailed')));
    } else if (outcome === 'unavailable') {
      Alert.alert(t(Platform.OS === 'ios' ? 'noScreenLockIos' : 'noScreenLock'),
        t(Platform.OS === 'ios' ? 'noScreenLockBodyIos' : 'noScreenLockBody'));
    }
  };

  // Older versions offered a global local-only opt-out. Preserve that saved
  // choice until the person explicitly reviews what resuming would allow.
  const reviewLegacyPrivacyPreference = () => {
    setPrivacyDetailsVisible(false);
    setConfirmation({
      question: t('privacyResumeTitle'),
      body: t('privacyResumeBody'),
      confirmLabel: t('privacyResumeAction'),
      onConfirm: () => {
        void setPrivateMode(false).catch(() => Alert.alert(t('privacyPreferenceFailed')));
      },
    });
  };

  const toggleProductActivity = (enabled: boolean) => {
    if (state.privateMode) return;
    const save = () => {
      if (enabled && getStateSnapshot().privateMode) return;
      void setShareProductActivity(enabled).catch(() => Alert.alert(
        copy.productActivity, enabled ? t('privacyPreferenceFailed') : copy.productActivitySaveFailed,
      ));
    };
    if (!enabled) return save();
    setConfirmation({
      question: copy.productActivityQuestion,
      body: copy.productActivityDetail,
      confirmLabel: copy.productActivityAllow,
      onConfirm: save,
    });
  };

  const toggleSms = async (enabled: boolean) => {
    if (!enabled) {
      try {
        // Android cannot revoke READ_SMS itself, so the durable source choice
        // is the real in-app barrier. Keep bank-app notifications alive when
        // the user selected that independent source.
        const currentSources = resolvedAndroidCaptureSources(getStateSnapshot());
        await setAndroidCaptureSources({ ...currentSources, sms: false });
        if (!currentSources.notifications) await setCaptureOptOut(true);
      } catch {
        Alert.alert(t('capturePreferenceFailed'));
        return;
      }
      // Android grants permissions but never takes them back on request; the
      // only honest "off" is the one in the system settings. So say where it
      // is AND open it — the alert used to type out "Settings → Apps → Wafra →
      // Permissions → SMS" and then offer a single OK, leaving the user to
      // walk there by hand from a screen that could have taken them.
      setConfirmation({
        question: t('turnSmsReadingOff'),
        body: t('smsRevokeHint'),
        confirmLabel: t('openPhoneSettings'),
        onConfirm: () => {
          // Withdrawing access must never depend on accepting a grant disclosure.
          void openSmsRevocationSettings().catch(() => {});
        },
      });
      return;
    }
    const granted = await requestSmsPermission();
    setSmsGranted(granted);
    if (granted) {
      try {
        const currentSources = resolvedAndroidCaptureSources(getStateSnapshot());
        await setAndroidCaptureSources({ ...currentSources, sms: true });
        await setCaptureOptOut(false);
      } catch {
        Alert.alert(t('capturePreferenceFailed'));
      }
    }
  };

  const setIosAutomaticCapture = (enabled: boolean): Promise<void> => {
    if (iosCapturePreferenceInFlight.current) return iosCapturePreferenceInFlight.current;
    const operation = (async () => {
      try {
        if (!enabled) {
          await setCaptureOptOut(true);
          return;
        }
        await setCaptureOptOut(false);
        // A phone that already finished setup goes straight back to capturing;
        // only one that never did needs the setup screen.
        if (await resumeIosCaptureIfSetUp().catch(() => false)) return;
        router.push('/ios-setup');
      } catch {
        Alert.alert(t('capturePreferenceFailed'));
      }
    })().finally(() => {
      if (iosCapturePreferenceInFlight.current === operation) {
        iosCapturePreferenceInFlight.current = null;
      }
    });
    iosCapturePreferenceInFlight.current = operation;
    return operation;
  };

  const confirmIosCaptureRecovery = () => {
    setConfirmation({
      question: t('captureIosRecoveryTitle'),
      body: t('captureIosRecoveryBody'),
      confirmLabel: t('captureIosRecoveryAction'),
      cancelLabel: t('iosDone'),
      onConfirm: () => {
        void recoverIosCaptureQueue()
          .then((recovered) => {
            Alert.alert(
              t(recovered
                ? 'captureIosRecoveryCompleteTitle'
                : 'captureIosRecoveryRetryTitle'),
              t(recovered
                ? 'captureIosRecoveryCompleteBody'
                : 'captureIosRecoveryRetryBody'),
            );
          })
          .catch(() => {
            Alert.alert(
              t('captureIosRecoveryRetryTitle'),
              t('captureIosRecoveryRetryBody'),
            );
          });
      },
    });
  };

  const toggleInstantAlerts = async (enabled: boolean) => {
    if (enabled) {
      // Notification-only bank capture should not force RECEIVE_SMS just to
      // let Wafra confirm an imported transaction. Ask for SMS delivery only
      // when this device is actually using the SMS path.
      const smsSelected = () => {
        const current = getStateSnapshot();
        return !current.captureOptOut && resolvedAndroidCaptureSources(current).sms;
      };
      if (smsGranted && smsSelected()) {
        const receivesSms = await requestSmsDeliveryPermission(t, smsSelected);
        if (!receivesSms) {
          Alert.alert(t('instantAlertsSmsPermissionTitle'), t('instantAlertsSmsPermissionBody'));
          return;
        }
      }
      // Android 13 needs the notification permission before anything can be
      // posted. Asking here rather than at delivery time means the failure is
      // visible now, instead of as banners that silently never arrive.
      const allowed = await requestNotificationPermission();
      if (!allowed) {
        Alert.alert(
          t('notificationsOff'),
          t('notificationsOffBody'),
        );
        return;
      }
    }
    try {
      SmsReader?.setInstantAlerts?.(enabled);
      setInstantAlerts(enabled);
    } catch {
      // Nothing to recover: the toggle stays where it was.
    }
  };

  /**
   * Turning it on needs notification permission — and asking for it here, at
   * the moment the user says yes to a notification, is the only place the ask
   * makes sense. Launch never prompts.
   */
  const toggleDailySummary = async (enabled: boolean) => {
    if (!enabled) {
      setDailySummary(false);
      await cancelDailySummary();
      return;
    }
    const granted = await requestNotificationPermission();
    if (!granted) {
      setNotificationDeliveryEnabled(false);
      setDailySummary(false);
      Alert.alert(t('notificationsOff'), t('notificationsOffBody'));
      return;
    }
    setNotificationDeliveryEnabled(true);
    setDailySummary(true);
    // Schedule from the state we are about to have, not the one in this
    // closure: the dispatch above has not re-rendered yet, and syncDailySummary
    // returns early on a false flag.
    await syncDailySummary({ ...state, dailySummary: true });
  };

  // A stored preference is not an OS grant. In particular, older builds
  // defaulted Daily Summary to true before iOS had ever shown its permission
  // sheet. Reconcile whenever Settings is focused so the switch can never claim
  // ON while the phone will deliver nothing.
  useFocusEffect(useCallback(() => {
    let active = true;
    void notificationDeliveryAllowed()
      .then((allowed) => {
        if (!active) return;
        setNotificationDeliveryEnabled(allowed);
        if (!allowed && getStateSnapshot().dailySummary) setDailySummary(false);
      })
      .catch(() => {
        if (active) setNotificationDeliveryEnabled(false);
      });
    return () => { active = false; };
  }, [getStateSnapshot, setDailySummary]));

  /** Per-charge Wafra alerts default on; the OS remains the final sound/banner control. */
  const [chargeAlerts, setChargeAlerts] = useState(true);
  /** Which compact preference picker is open, if any. Only one can be. */
  const [preferenceSheet, setPreferenceSheet] = useState<'appearance' | 'language' | 'alerts' | null>(null);
  /**
   * The one confirmation on this screen, whichever is currently being asked.
   *
   * Same shape as Bills, and here for the same reason: every gate on this
   * screen put its real work inside an `Alert.alert` button's `onPress`, and
   * on react-native-web `Alert.alert` is an empty method — so the work was
   * unreachable and the button was silent. That included **Erase everything
   * on this phone**, which is the one action on this screen that cannot be
   * undone and the one a user is most likely to press twice when nothing
   * appears to happen.
   *
   * `body` is optional here where Bills makes it required: two of these gates
   * are a bare question ("turn SMS reading off?") whose answer is the button
   * label, and padding them out would mean writing copy that adds nothing.
   */
  const [confirmation, setConfirmation] = useState<{
    question: string;
    body?: string;
    confirmLabel: string;
    /** Overrides "Cancel" where declining has its own word ("Done"). */
    cancelLabel?: string;
    destructive?: boolean;
    onConfirm: () => void;
  } | null>(null);
  useEffect(() => {
    let current = true;
    void getChargeAlertPreference()
      .then((p) => {
        if (current) setChargeAlerts(p.enabled);
      })
      .catch(() => {
        // The stored preference is unreadable; the switch stays at its default
        // rather than claiming the feature is off.
      });
    return () => {
      current = false;
    };
  }, []);
  useEffect(() => {
    if (relay === undefined || legacyChargeAlertsAvailable || !chargeAlerts) return;
    setChargeAlerts(false);
    void setChargeAlertsEnabled(false).catch(() => {
      // The switch remains hidden without an active legacy Shortcut. A later
      // status refresh retries the same source-free preference cleanup.
    });
  }, [chargeAlerts, legacyChargeAlertsAvailable, relay]);
  const toggleChargeAlerts = async (enabled: boolean) => {
    setChargeAlerts(enabled);
    try {
      await setChargeAlertsEnabled(enabled);
    } catch {
      // Put the switch back where it was rather than showing a state the
      // device did not actually store.
      setChargeAlerts(!enabled);
    }
  };

  const [notifEnabled, setNotifEnabled] = useState(false);
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  useEffect(() => {
    // A link back into Capture or Privacy must always reveal its target.
    if (section) setQuery('');
  }, [section]);
  const selectedAndroidSources = resolvedAndroidCaptureSources(state);
  const smsSourceReady = smsGranted && selectedAndroidSources.sms;
  const instantAlertSourceReady = smsSourceReady || notifEnabled;
  const pendingNotificationConsent = useRef(false);
  useEffect(() => {
    const refresh = () => {
      try {
        const selected = resolvedAndroidCaptureSources(getStateSnapshot());
        setNotifEnabled(notifAvailable && selected.notifications &&
          NotificationReader?.isEnabled() === true &&
          NotificationReader?.hasSystemAccess?.() === true);
      }
      catch { setNotifEnabled(false); }
    };
    refresh();
    if (notifAvailable && selectedAndroidSources.notifications && !state.captureOptOut && proActive) {
      const reader = NotificationReader;
      const expiresAt = bankNotificationAdmissionExpiresAt(getStateSnapshot());
      const configure = reader?.setSourceConfigurationWithGrant
        ? reader.setSourceConfigurationWithGrant(true, expiresAt, getStateSnapshot().complimentaryIssuedAt ?? 0)
        : reader?.setSourceConfiguration
        ? reader.setSourceConfiguration(true, expiresAt)
        : reader?.setCaptureEnabled(true, expiresAt);
      void configure?.then(refresh).catch(() => {});
    }
    const subscription = RNAppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      const reader = NotificationReader;
      if (!pendingNotificationConsent.current || !reader) { refresh(); return; }
      pendingNotificationConsent.current = false;
      let granted = false;
      try { granted = reader.hasSystemAccess(); } catch { /* Treat an unreadable OS grant as absent. */ }
      if (!granted || !proActive) { refresh(); return; }
      void (async () => {
        // The listener outlives the render that registered it; read the live
        // store rather than a snapshot captured when the effect last ran.
        const current = getStateSnapshot();
        const wasOptedOut = current.captureOptOut;
        try {
          // A canceled system permission flow must leave a prior global
          // opt-out intact. Resume only after the OS confirms this grant.
          const sources = resolvedAndroidCaptureSources(current);
          await setAndroidCaptureSources({ ...sources, notifications: true });
          if (wasOptedOut) await setCaptureOptOut(false);
          // The bank-listener grant lets Wafra READ bank-app notifications.
          // A separate Android permission controls whether Wafra can show its
          // own visible confirmation. Ask here, after the user explicitly
          // enabled bank notifications — never on app launch.
          await requestNotificationPermission().catch(() => false);
          refresh();
        } catch {
          if (wasOptedOut) await setCaptureOptOut(true).catch(() => {});
          refresh();
          Alert.alert(t('capturePreferenceFailed'));
        }
      })();
    });
    return () => subscription.remove();
  }, [getStateSnapshot, notifAvailable, proActive, setAndroidCaptureSources,
    setCaptureOptOut, state.androidCaptureSources?.notifications, state.captureOptOut]);
  const onNotificationAccess = () => {
    const reader = NotificationReader;
    if (!notifAvailable || !reader) {
      Alert.alert(t('notAvailable'), t('notifsPhoneOnly'));
      return;
    }
    void (async () => {
      pendingNotificationConsent.current = false;
      pendingNotificationConsent.current = await openBankNotificationAccessSettings();
    })().catch(() => {
      pendingNotificationConsent.current = false;
      Alert.alert(t('capturePreferenceFailed'));
    });
  };

  const languagePreference = state.languagePreference ?? 'system';
  const ledgerCurrencyLocked = ledgerStateHasMoney(state);
  const applyLanguage = (next: 'system' | 'en' | 'ar') => {
    if (next === languagePreference) return;
    // No alert, and nothing to restart. The strings re-render from this and
    // the layout mirrors from the `direction` style on the root — see the
    // Direction component in app/_layout.tsx for why I18nManager could never
    // do it live.
    setUiLanguage(next);
    // Still set, for react-navigation's own gesture and animation direction,
    // which reads I18nManager rather than the layout. That part is the only
    // thing left waiting for a restart.
    if (Platform.OS !== 'web') {
      const resolved = next === 'system' ? language : next;
      I18nManager.allowRTL(resolved === 'ar');
      I18nManager.forceRTL(resolved === 'ar');
    }
  };

  /**
   * Same disease as the country cycle, and worse consequences: one tap used to
   * flip the whole app to Arabic and mirror the layout, and the row's subtitle
   * ("English · العربية is available instantly") described availability rather
   * than saying which language was on. A user who mis-tapped had to find the
   * same row again in a mirrored UI they could not read. Naming both languages
   * up front costs one extra tap and removes that trap.
   */
  const languageChoices = [
    { value: 'system' as const, label: t('themeSystem') },
    ...(['en', 'ar'] as const).map((code) => ({
      value: code,
      label: LANGUAGE_NAMES[code],
    })),
  ];
  /**
   * The alert-delivery answer, after setup.
   *
   * Onboarding asks it, but the people it was written for are already
   * onboarded — the tester whose bank never texted him had finished setup
   * months before the question existed. Leaving it in the first run only
   * would have answered nobody's actual problem, so it lives here too, in the
   * section that holds the fix it points at.
   */
  const alertsAnswer = state.onboardingProfile?.alerts ?? null;
  const alertDeliveryChoices = ALERT_DELIVERY_PRESETS.map((preset) => ({
    value: preset.id,
    label: t(preset.titleKey),
    detail: t(preset.detailKey),
  }));
  const chooseAlertDelivery = (next: OnboardingAlertDelivery) => {
    setOnboardingProfile(onboardingProfileWithAlerts(state.onboardingProfile, next, Date.now()));
  };

  const appearanceChoices: { value: ThemePreference; label: string; detail?: string }[] = [
    { value: 'system', label: t('themeSystem'), detail: t('themeSystemDetail') },
    { value: 'light', label: t('themeLight') },
    { value: 'dark', label: t('themeDark') },
  ];

  /* ── Rows ───────────────────────────────────────────────────────────── */

  const settingsNav: BandNav = { back: true };
  const eWords = settingsECopy(state.language);
  // The Pro card is the one dark surface on the sand band: the ink band's own
  // colours, with the mint accent on its action.
  const proInk = bandPalette('home', band.scheme);

  /**
   * A row that opens something — a screen, or a picker sheet. The chevron is
   * that promise and nothing else on this screen may borrow it.
   *
   * `pro` draws the lock. Without it a gated row is indistinguishable from the
   * free row under it, and the first time a user learns which is which is the
   * paywall they did not ask for.
   */
  const linkRow = (
    title: string,
    subtitle: string | null,
    onPress: () => void,
    { last = false, pro = false, icon, glyph, value, testID }: {
      last?: boolean; pro?: boolean; icon?: IconName; glyph?: React.ReactNode; value?: string; testID?: string;
    } = {},
  ) => (
    <SettingsLinkRow
      title={title}
      subtitle={subtitle}
      value={value}
      onPress={onPress}
      icon={icon}
      glyph={glyph}
      last={last}
      locked={pro && !proActive}
      lockLabel={t('wafraPro')}
      testID={testID}
      palette={band}
    />
  );

  /** Rows with a short summary keep the full explanation one tap away. */
  const switchRow = (
    title: string,
    subtitle: string | null,
    value: boolean,
    onChange: (next: boolean) => void,
    last = false,
    icon?: IconName,
    summary?: string,
  ) => (
    <SettingsSwitchRow
      title={title}
      subtitle={subtitle}
      summary={summary}
      value={value}
      onChange={onChange}
      last={last}
      icon={icon}
      palette={band}
    />
  );
  const iosCaptureSwitchRow = (
    subtitle: string,
    value: boolean,
    onManage: () => void,
  ) => (
    <SettingsSwitchRow
      title={t('automaticCapture')}
      subtitle={subtitle}
      value={value}
      icon="mail"
      palette={band}
      testID="settings-automatic-capture"
      onTextPress={onManage}
      onChange={(enabled) => {
        const intent = iosCaptureSwitchIntent(enabled, captureState);
        if (intent === 'recover') {
          confirmIosCaptureRecovery();
          return;
        }
        if (intent === 'pro') {
          setProSheet('capture');
          return;
        }
        void setIosAutomaticCapture(enabled);
      }}
    />
  );
  const words = workflowCopy(state.language);
  const trial = trialDaysLeft(state);
  const captureAvailable = isSmsScanningAvailable() || isCaptureAvailable();
  const iosCaptureEnabled = !state.captureOptOut && iosCaptureStatus?.enabled === true;
  // "Working · last message 09:41" — only once a first alert has actually been
  // captured, and only from a time the native queue recorded. lastHandledAt
  // includes duplicates and non-financial texts, so the copy says "message",
  // never "transaction".
  const lastHandledLabel = captureLastHandledLabel(
    iosCaptureStatus?.lastHandledAt ?? null,
    new Date(),
    state.language,
  );
  const iosCaptureCopy = captureState === 'checking'
    ? t('settingStatusChecking')
    : captureState === 'first-alert-captured'
      ? lastHandledLabel
        ? copy.captureWorking(lastHandledLabel)
        : t('captureIosFirstAlertCaptured')
      : captureState === 'waiting-for-alert'
        ? t('captureIosWaitingForAlert')
        : captureState === 'needs-automation'
          ? t('captureIosNeedsAutomation')
          : captureState === 'queue-warning'
            ? t('captureIosQueueWarning')
            : captureState === 'migration-retry'
              ? t('captureIosMigrationRetry')
              : captureState === 'paused'
                ? t('capturePaused')
                : captureState === 'unsupported'
                  ? t('capturePhoneOnly')
                  : t('captureIosOff');
  // Android: what the SMS permission has actually produced this month.
  const smsAddedThisMonth = useMemo(
    () => (isSmsScanningAvailable() ? androidSmsAddedThisMonth(state.transactions, new Date()) : 0),
    [state.transactions],
  );
  const lockTitle = biometricKind ? copy.lockTitle[biometricKind] : t('appLockTitle');
  const showPatterns = Platform.OS === 'android' && !!process.env.EXPO_PUBLIC_FORMAT_LIBRARY_URL;
  const hasSharedFormats = (state.sharedAlertFormats?.formats.length ?? 0) > 0;
  const freePeriod = freeCaptureCopy(state.trialStartTs, language);
  // An iPhone that cannot run automatic capture is sold nothing: its card says
  // so, with no free-capture date and no "See plans".
  const proUsable = proUsableOnThisDevice();
  const proSubtitle = state.founderPro
    ? t('founderProActive')
    : hasNonTrialAccess(state)
      ? t('activeOnThisDevice')
      : proUsable ? `${freePeriod.status}\n${freePeriod.after}` : proCopy(language).unsupportedTitle;
  const proTitle = proUsable && !hasNonTrialAccess(state) && trial > 0 ? copy.proTrialTitle : copy.proTitle;
  // The full explanation is also on the Pro screen, one tap from this deadline.
  const proSummary = proUsable && !hasNonTrialAccess(state) && !state.founderPro
    ? trial > 0 && freePeriod.endLabel ? copy.freeUntil(freePeriod.endLabel) : freePeriod.status
    : proSubtitle;
  const proActionLabel = hasNonTrialAccess(state) || !proUsable ? eWords.proDetails : eWords.seePlans;

  const find = settingsSearch(query);
  const general = find('', {
    pro: [proTitle, proActionLabel, copy.proTitle, 'subscription plans اشتراك خطط'],
    access: Platform.OS === 'android' && [complimentaryCopy(state.language).title],
    help: [copy.dataAndHelp, copy.dataAndHelpDetail, copy.encryptedBackup, copy.backupTitle, copy.restoreTitle,
      copy.about, copy.unreadAlerts, t('sortShops'), t('sendFeedback'), t('exportExpensePdf'), t('exportCsv'),
      t('privacyPolicy'), t('termsOfUse'), t('eraseAll'), 'support password delete reset دعم حذف نسخة احتياطية'],
  });
  const capture = find(t('settingsImportsHeader'), {
    sms: isSmsScanningAvailable() && [t('readBankSms'), 'SMS'],
    history: !!state.historyImport && state.historyImport.status !== 'complete' && [t('historyImportSettingsTitle'), 'SMS'],
    automatic: Platform.OS === 'ios' && captureAvailable && [t('automaticCapture'), iosCaptureCopy, 'SMS'],
    status: Platform.OS === 'ios' && captureAvailable && !state.captureOptOut && [detailsWords(state.language).capture.openStatus],
    recovery: Platform.OS === 'ios' && captureAvailable && captureState === 'queue-warning' && [t('captureIosRecoveryAction')],
    notifications: notifAvailable && [t('bankAppNotifsTitle')],
    statement: [t('statementImportTitle'), 'import PDF CSV استيراد كشف'],
    review: reviewAlertCount > 0 && [words.reviewTitle],
    autoAdd: [copy.autoAdd, copy.autoAddSummary],
    delivery: [t('settingsAlertDeliveryTitle'), t('settingsAlertDeliveryHeader')],
    setup: Platform.OS === 'ios' && [t('iosSetupTitle'), t('iosMessageSettingsDetail'), 'Shortcuts'],
  });
  const sharing = find(copy.sharing, {
    formats: [copy.shareFormats, copy.shareFormatsSummary],
    counts: [t('usageCountsSettingTitle'), copy.usageSummary, 'analytics statistics إحصائيات تحليلات'],
    activity: (Platform.OS === 'android' || Platform.OS === 'ios') && [
      copy.productActivity, copy.productActivitySummary, 'analytics tracking screens checkout إحصائيات تحليلات تتبع الشاشات الدفع',
    ],
    patterns: showPatterns && [t('messagePatternsSettingTitle'), copy.patternsSummary],
    shared: hasSharedFormats && [tf('sharedFormatsCount', { count: state.sharedAlertFormats?.formats.length ?? 0 }), t('sharedFormatsClear')],
  });
  const notifications = find(t('settingsNotificationsHeader'), {
    daily: [t('dailySummarySetting')],
    charges: chargeAlertsAvailable && [t('alertEveryCharge')],
  });
  const appearance = find(t('settingsPreferencesHeader'), {
    theme: [copy.theme, t('themeSystem'), t('themeDark'), t('themeLight'), 'dark mode night داكن ليلي'],
    language: [t('language'), LANGUAGE_NAMES.en, LANGUAGE_NAMES.ar, 'Language Arabic اللغة'],
    home: [t('homeCustomizeTitle'), t('homeCustomizeDetail')],
    widgets: Platform.OS !== 'web' && [widgetWords.settingsTitle],
  });
  const region = find(copy.countryAndCurrency, {
    country: [t('settingsCountryTitle'), 'region منطقة', countryPickerName(state.country ?? null) ?? ''],
    currency: [t('ledgerCurrencyTitle'), state.ledgerMoney?.currency ?? ledgerCurrencyDisplay()],
  });
  const privacy = find(copy.privacyAndSecurity, {
    lock: [lockTitle, t('appLockTitle'), 'biometrics passcode بصمة رمز'],
    amounts: [copy.widgetPrivacy, copy.widgetPrivacySummary],
    trusted: Platform.OS !== 'web' && [copy.trustedRow],
    details: [t('messagesPrivacy'), 'private mode الوضع الخاص'],
  });
  const noMatches = ![general, capture, sharing, notifications, appearance, region, privacy].some(group => group.size);

  return (
    <React.Fragment>
      <BandScaffold
        band="settings"
        testID="settings-screen"
        nav={settingsNav}
        keyboardAware
        scrollRef={scrollRef}
        scrollProps={{ showsVerticalScrollIndicator: false, keyboardShouldPersistTaps: 'handled',
          keyboardDismissMode: Platform.OS === 'ios' ? 'interactive' : 'on-drag', onContentSizeChange: (_width, height) => {
          contentHeight.current = height;
          scrollToRequestedSection();
        } }}
        contentStyle={styles.content}
        bandContent={(
          <View style={styles.bandBody} testID="settings-band-body" onLayout={({ nativeEvent }) => {
            bandContentBottom.current = nativeEvent.layout.y + nativeEvent.layout.height;
            scrollToRequestedSection();
          }}>
            <BandTitle title={t('settingsTitle')} palette={band} testID="settings-title" />
            <View style={[styles.search, { backgroundColor: band.card,
              borderColor: searchFocused ? band.statusOk : Colors[band.scheme].controlBorder }]}>
              <Icon name="search" size={18} color={band.textSecondary} />
              <TextInput testID="settings-search" inputMode="search" returnKeyType="search"
                autoCorrect={false} autoCapitalize="none" autoComplete="off" accessibilityLabel={copy.search}
                placeholder={largeText ? t('searchLabel') : copy.search} placeholderTextColor={band.textSecondary}
                value={query} onChangeText={setQuery} selectionColor={band.statusOk}
                onFocus={() => setSearchFocused(true)} onBlur={() => setSearchFocused(false)}
                style={scaleTextStyleForE2E([styles.searchInput, Platform.OS === 'web' && styles.searchWeb, { color: band.text,
                  fontFamily: language === 'ar' ? Fonts.arabic : Fonts.sans, textAlign: language === 'ar' ? 'right' : 'left' }], true, undefined)} />
              {query.length > 0 && <Pressable testID="settings-search-clear" accessibilityRole="button"
                accessibilityLabel={t('clearSearch')} onPress={() => setQuery('')}
                style={({ pressed }) => [styles.searchClear, { opacity: pressed ? 0.6 : 1 }]}>
                <Icon name="close" size={18} color={band.text} />
              </Pressable>}
            </View>
            {general.has('pro') && <Pressable
              testID="settings-pro-card"
              accessibilityRole="button"
              accessibilityLabel={`${proTitle} · ${proSubtitle} · ${proActionLabel}`}
              onPress={() => {
                tapped();
                router.push('/pro');
              }}
              style={({ pressed }) => [
                styles.proCard,
                (largeText || width / Math.max(1, fontScale) < 360) && styles.proCardStacked,
                { backgroundColor: proInk.band, opacity: pressed ? 0.9 : 1 },
              ]}>
              <View style={styles.proText}>
                <ThemedText type="smallBold" style={[styles.proTitle, { color: proInk.onBand }]}>{proTitle}</ThemedText>
                <ThemedText type="meta" style={{ color: proInk.onBandSecondary }}>
                  {proSummary}
                </ThemedText>
              </View>
              <View style={[styles.proAction, { backgroundColor: proInk.accent }]}>
                <ThemedText type="smallBold" style={{ color: proInk.onAccent }}>{proActionLabel}</ThemedText>
              </View>
            </Pressable>}
          </View>
        )}>
        {noMatches && <View testID="settings-search-empty" style={styles.searchEmpty}>
          <ThemedText type="smallBold" accessibilityLiveRegion="polite" style={{ color: band.text }}>{copy.noMatches}</ThemedText>
          <EButton palette={band} variant="secondary" label={copy.showAll} onPress={() => setQuery('')} />
        </View>}
        {general.has('access') && <View style={styles.settingsPanel}>
          {linkRow(complimentaryCopy(state.language).title, null,
            () => router.push('/complimentary-access'), { icon: 'lock', last: true, testID: 'settings-complimentary-access' })}
        </View>}
        {capture.size > 0 && <View testID="settings-imports" onLayout={({ nativeEvent }) => {
          importsOffset.current = nativeEvent.layout.y;
          scrollToRequestedSection();
        }} style={styles.settingsPanel}>
          <SettingsGroupTitle title={t('settingsImportsHeader')} palette={band} />
          {capture.has('sms') &&
            switchRow(
              t('readBankSms'),
              smsSourceReady ? copy.smsAllowed(smsAddedThisMonth) : t('smsOffNoImport'),
              smsSourceReady,
              toggleSms,
              false,
              'mail',
            )}
          {capture.has('history') && state.historyImport ? (
            <View style={[styles.historyImportSettings, { backgroundColor: band.card, borderColor: band.rule }]}>
              <View style={styles.historyImportSettingsCopy}>
                <ThemedText type="smallBold" style={{ color: band.text }}>{t('historyImportSettingsTitle')}</ThemedText>
                <ThemedText type="meta" style={{ color: band.textSecondary }}>
                  {state.historyImport.status === 'failed'
                    ? t(state.historyImport.error === 'inbox-access'
                        ? 'historyImportAccessBody'
                        : 'historyImportSavedBody')
                    : tf('historyImportLiveProgress', {
                        scanned: state.historyImport.scanned,
                        found: state.historyImport.found,
                      })}
                </ThemedText>
              </View>
              {state.historyImport.status === 'failed' ? (
                <EButton
                  palette={band}
                  variant="secondary"
                  label={t(state.historyImport.error === 'inbox-access'
                    ? 'openPhoneSettings'
                    : 'retryHistoryImport')}
                  onPress={() => void (state.historyImport?.error === 'inbox-access'
                    ? openSmsPermissionSettings().then(() => beginHistoryImport())
                    : beginHistoryImport())}
                />
              ) : null}
            </View>
          ) : null}
          {capture.has('automatic') &&
            iosCaptureSwitchRow(
              state.captureOptOut
                ? t('captureIosOff')
                : captureState === 'queue-warning' && iosCaptureStatus
                  ? tf('captureIosQueueCounts', {
                      pending: iosCaptureStatus.pending,
                      dropped: iosCaptureStatus.dropped,
                      corrupt: iosCaptureStatus.corrupt
                        ? t('settingStatusYes')
                        : t('settingStatusNo'),
                    })
                  : iosCaptureCopy,
              iosCaptureEnabled,
              () => {
                const intent = iosCaptureManageIntent(captureState, state.captureOptOut);
                if (intent === 'pro') {
                  setProSheet('capture');
                  return;
                }
                if (intent === 'recover') {
                  confirmIosCaptureRecovery();
                  return;
                }
                if (intent === 'enable') {
                  void setIosAutomaticCapture(true);
                  return;
                }
                router.push('/ios-setup');
              },
            )}
          {capture.has('status') &&
            linkRow(detailsWords(state.language).capture.openStatus, null, () => router.push('/capture-health'),
              { icon: 'mail', testID: 'settings-capture-status' })}
          {capture.has('recovery') && (
              <View style={[styles.historyImportSettings, { backgroundColor: band.card, borderColor: band.rule }]}>
                <View style={styles.historyImportSettingsCopy}>
                  <ThemedText type="smallBold" style={{ color: band.text }}>{t('captureIosRecoveryAction')}</ThemedText>
                  <ThemedText type="meta" style={{ color: band.textSecondary }}>
                    {t('captureIosRecoveryBody')}
                  </ThemedText>
                </View>
                <EButton
                  palette={band}
                  variant="secondary"
                  label={t('captureIosRecoveryAction')}
                  onPress={confirmIosCaptureRecovery}
                />
              </View>
            )}
          {capture.has('notifications') &&
            linkRow(
              t('bankAppNotifsTitle'),
              notifEnabled ? t('bankPushOn') : copy.optionalOff,
              gated('notifications', onNotificationAccess),
              { pro: true, icon: 'bank' },
            )}
          {capture.has('statement') && linkRow(
            t('statementImportTitle'),
            // The alert-delivery answer decides which of these sentences is
            // true, so the fix reads as the consequence of what the person
            // told us rather than as an unexplained suggestion.
            onboardingNoAutomaticCapture(alertsAnswer)
              ? t('statementImportNoCaptureDetail')
              : onboardingHistoryGap(alertsAnswer)
                ? t('statementImportGapDetail')
                : t('statementImportSettingsDetail'),
            () => router.push('/statement-import'),
            { icon: 'receipt' },
          )}
          {capture.has('review') && reviewAlertCount > 0 && linkRow(
            words.reviewTitle,
            tf('reviewAlertsSettingsCount', { count: reviewAlertCount }),
            () => router.push('/review-alerts'),
            { icon: 'alert' },
          )}
          {capture.has('autoAdd') && switchRow(
            copy.autoAdd,
            t('autoAddedSettingBody'),
            state.bestEffortAutoPost !== false,
            (next) => {
              setBestEffortAutoPost(next).catch(() => Alert.alert(t('autoAddedSettingTitle'), t('autoAddedSettingSaveFailed')));
            },
            false,
            'check',
            copy.autoAddSummary,
          )}
          {capture.has('delivery') && linkRow(
            t('settingsAlertDeliveryTitle'),
            alertsAnswer
              ? t(ALERT_DELIVERY_PRESETS.find((preset) => preset.id === alertsAnswer)!.titleKey)
              : t('settingsAlertDeliveryUnset'),
            () => setPreferenceSheet('alerts'),
            { icon: 'bolt', last: Platform.OS !== 'ios' },
          )}
          {capture.has('setup') && linkRow(
            t('iosSetupTitle'),
            t('iosMessageSettingsDetail'),
            () => router.push('/ios-setup'),
            { icon: 'phone', last: true },
          )}
        </View>}

        {sharing.size > 0 && <View style={styles.settingsPanel} testID="settings-sharing">
          <SettingsGroupTitle title={copy.sharing} palette={band} />
          {state.privateMode && <ThemedText type="meta" style={{ color: band.textSecondary }}>{copy.sharingPaused}</ThemedText>}
          {sharing.has('formats') && switchRow(
            copy.shareFormats,
            copy.shareFormatsDetail,
            state.shareAlertFormatsV1 === true,
            (next) => {
              setShareAlertFormats(next).catch(() => Alert.alert(t('shareFormatsSettingTitle'), t('shareFormatsSaveFailed')));
            },
            false,
            'bank',
            copy.shareFormatsSummary,
          )}
          {/* Private Mode stops usage counts: the switch shows off and cannot change until it is turned off. */}
          {sharing.has('counts') && <SettingsSwitchRow
            title={t('usageCountsSettingTitle')}
            summary={state.privateMode ? undefined : copy.usageSummary}
            subtitle={state.privateMode ? t('usageCountsPrivateModeNote') : t('usageCountsSettingBody')}
            value={state.shareUsageCounts !== false && !state.privateMode}
            disabled={state.privateMode}
            onChange={(next) => {
              setShareUsageCounts(next).catch(() => Alert.alert(t('usageCountsSettingTitle'), t('usageCountsSaveFailed')));
            }}
            icon="chart"
            last={!sharing.has('activity') && !sharing.has('patterns') && !sharing.has('shared')}
            testID="settings-usage-counts"
            palette={band}
          />}
          {sharing.has('activity') && <SettingsSwitchRow
            title={copy.productActivity}
            summary={state.privateMode ? undefined : copy.productActivitySummary}
            subtitle={state.privateMode ? t('usageCountsPrivateModeNote') : copy.productActivityDetail}
            value={state.shareProductActivity === true && !state.privateMode}
            disabled={state.privateMode}
            onChange={toggleProductActivity}
            icon="trend"
            last={!sharing.has('patterns') && !sharing.has('shared')}
            testID="settings-product-activity"
            palette={band}
          />}
          {sharing.has('patterns') && switchRow(
            t('messagePatternsSettingTitle'),
            t('messagePatternsSettingBody'),
            state.shareMessagePatterns !== false,
            (next) => {
              setShareMessagePatterns(next).catch(() => Alert.alert(t('messagePatternsSettingTitle'), t('messagePatternsSaveFailed')));
            },
            !hasSharedFormats,
            'bank',
            copy.patternsSummary,
          )}
          {sharing.has('shared') && linkRow(
            tf('sharedFormatsCount', { count: state.sharedAlertFormats?.formats.length ?? 0 }),
            null,
            () => setConfirmation({
              question: tf('sharedFormatsCount', { count: state.sharedAlertFormats?.formats.length ?? 0 }),
              body: t('sharedFormatsCountBody'),
              confirmLabel: t('sharedFormatsClear'),
              destructive: true,
              onConfirm: () => { void clearSharedAlertFormats(); },
            }),
            { icon: 'trash', value: t('sharedFormatsClear'), testID: 'settings-clear-shared-formats', last: true },
          )}
        </View>}

        {notifications.size > 0 && <View style={styles.settingsPanel}>
          <SettingsGroupTitle title={t('settingsNotificationsHeader')} palette={band} />
          {notifications.has('daily') && switchRow(
            t('dailySummarySetting'),
            state.dailySummary && notificationDeliveryEnabled ? t('dailySummaryOn') : null,
            state.dailySummary && notificationDeliveryEnabled,
            (next) => void toggleDailySummary(next),
            !chargeAlertsAvailable,
            'calendar',
          )}
          {notifications.has('charges') && (instantAvailable || notifAvailable) &&
            switchRow(
              t('alertEveryCharge'),
              instantAlertSourceReady
                ? instantAlerts
                  ? t('instantAlertsOn')
                  : t('instantAlertsOff')
                : t('instantAlertsNeedBankSource'),
              instantAlerts && instantAlertSourceReady,
              (next) => {
                if (!instantAlertSourceReady) {
                  Alert.alert(t('turnOnBankCaptureFirst'), t('turnOnBankCaptureFirstBody'));
                  return;
                }
                void toggleInstantAlerts(next);
              },
              true,
              'bolt',
            )}
          {/* iPhone has one per-charge row: the legacy relay's while that
              Shortcut is active, otherwise the local capture banner's. */}
          {notifications.has('charges') && (legacyChargeAlertsAvailable || iosInstantAlertsAvailable) &&
            switchRow(
              t('alertEveryCharge'),
              legacyChargeAlertsAvailable
                ? chargeAlerts ? t('chargeAlertsOn') : t('dailySummaryOff')
                : iosInstantAlerts ? t('instantAlertsOn') : t('instantAlertsOff'),
              legacyChargeAlertsAvailable ? chargeAlerts : iosInstantAlerts === true,
              (next) => void (legacyChargeAlertsAvailable
                ? toggleChargeAlerts(next)
                : toggleIosInstantAlerts(next)),
              true,
              'bolt',
            )}
        </View>}

        {appearance.size > 0 && <View style={styles.settingsPanel}>
          <SettingsGroupTitle title={t('settingsPreferencesHeader')} palette={band} />
          {appearance.has('theme') && linkRow(
            copy.theme,
            null,
            () => setPreferenceSheet('appearance'),
            {
              icon: 'sun',
              value: themeChoice === 'system'
                ? t('themeSystem')
                : t(themeChoice === 'light' ? 'themeLight' : 'themeDark'),
            },
          )}
          {appearance.has('language') && linkRow(t('language'), null, () => setPreferenceSheet('language'), {
            // No globe in the house icon set; the Arabic letter is the
            // language control's glyph in both languages.
            glyph: <ThemedText type="smallBold" style={{ color: band.text }}>{LANGUAGE_GLYPH}</ThemedText>,
            value: languagePreference === 'system'
              ? `${t('themeSystem')} · ${LANGUAGE_NAMES[language]}`
              : LANGUAGE_NAMES[language],
          })}
          {appearance.has('home') && linkRow(
            t('homeCustomizeTitle'),
            null,
            () => router.push('/home-customize'),
            { icon: 'sliders', last: Platform.OS === 'web' },
          )}
          {/* Home Screen widgets exist on iOS and Android only. */}
          {appearance.has('widgets') && Platform.OS !== 'web' && linkRow(
            widgetWords.settingsTitle,
            widgetWords.settingsDetail(Platform.OS === 'ios' ? 'ios' : 'android'),
            () => router.push('/widgets'),
            { icon: 'home', testID: 'settings-widgets', last: true },
          )}
        </View>}

        {region.size > 0 && <View testID="settings-region" style={styles.settingsPanel}>
          <SettingsGroupTitle title={copy.countryAndCurrency} palette={band} />
          {region.has('country') && linkRow(
            t('settingsCountryTitle'),
            // An unknown country asks to be set rather than reading as a choice.
            state.country && state.country !== COUNTRY_UNKNOWN
              ? countryPickerName(state.country)
              : t('onboardCountryUnknown'),
            () => setCountrySheetVisible(true),
            { icon: 'plane' },
          )}
          {region.has('currency') && (ledgerCurrencyLocked ? (
            <View
              accessible
              style={styles.fixedRow}
              accessibilityLabel={`${t('ledgerCurrencyTitle')}: ${state.ledgerMoney?.currency ?? ledgerCurrencyDisplay()}. ${t('ledgerCurrencyPermanentHint')}`}>
              <SettingsIconTile icon="cash" palette={band} />
              <View style={styles.rowText}>
                <ThemedText type="smallBold" style={[styles.rowTitle, { color: band.text }]}>{t('ledgerCurrencyTitle')}</ThemedText>
                <ThemedText type="meta" style={{ color: band.textSecondary }}>
                  {(state.ledgerMoney?.currency ?? ledgerCurrencyDisplay()) + ' · ' + copy.currencyLocked}
                </ThemedText>
              </View>
              <Icon name="lock" size={14} color={band.textSecondary} />
            </View>
          ) : linkRow(
            t('ledgerCurrencyTitle'),
            state.ledgerMoney?.currency ?? t('chooseLedgerCurrency'),
            () => setCurrencySheetVisible(true),
            { last: true, icon: 'cash' },
          ))}
        </View>}

        {privacy.size > 0 && <View testID="settings-privacy" style={styles.settingsPanel}>
          <SettingsGroupTitle title={copy.privacyAndSecurity} palette={band} />
          {privacy.has('lock') && <SettingsSwitchRow
            title={lockTitle}
            subtitle={(biometricKind && copy.lockDetail[biometricKind]) || t(Platform.OS === 'ios' ? 'appLockDetailIos' : 'appLockDetail')}
            value={state.appLock}
            onChange={toggleAppLock}
            testID="settings-app-lock"
            palette={band}
            glyph={<BiometricGlyph kind={biometricKind} size={18} color={band.text} />}
          />}
          {privacy.has('amounts') && <SettingsSwitchRow
            title={copy.widgetPrivacy}
            summary={copy.widgetPrivacySummary}
            icon="home"
            subtitle={t('hideLockedWidgetAmountsDetail')}
            value={state.hideWidgetAmountsWhenLocked !== false}
            onChange={(enabled) => { void setPrivacyPreferences({ hideWidgetAmountsWhenLocked: enabled }).catch(() => Alert.alert(t('notAvailable'), t('privacyPreferenceFailed'))); }}
            testID="settings-hide-widget-amounts"
            palette={band}
          />}
          {privacy.has('trusted') && Platform.OS !== 'web' && linkRow(
            copy.trustedRow,
            copy.trustedDetail,
            () => router.push('/trusted-devices'),
            { icon: 'phone', testID: 'settings-trusted-devices' },
          )}
          {privacy.has('details') && linkRow(t('messagesPrivacy'), null, () => setPrivacyDetailsVisible(true), { last: true, icon: 'lock' })}
          {(legacyChargeAlertsAvailable || relay === undefined) && (
            <View style={[styles.privacyCopy, { backgroundColor: band.statusNearSoft }]}>
              <Icon name="alert" size={16} color={band.statusNear} />
              <ThemedText type="small" style={[styles.privacyCopyText, { color: band.statusNear }]}>
                {t('legacyCapturePrivacyWarning')}
              </ThemedText>
            </View>
          )}
        </View>}

        {general.has('help') && <View style={styles.settingsPanel}>
          {linkRow(
            copy.dataAndHelp,
            copy.dataAndHelpDetail,
            () => router.push('/settings-data'),
            { last: true, icon: 'download', testID: 'settings-data-and-help' },
          )}
        </View>}
      </BandScaffold>

      <BottomSheet visible={privacyDetailsVisible} onClose={() => setPrivacyDetailsVisible(false)}
        title={t('messagesPrivacy')} palette={band}>
        {/* The same statements, word for word, as short headed points: each
            reviewed paragraph leads with its first sentence, and every other
            sentence is one line under it. None is dropped or reworded. */}
        <View style={styles.privacySheet} testID="settings-privacy-sheet">
          {/* iOS names only iPhone (App Store Review Guideline 2.3.10). */}
          {[
            t(Platform.OS === 'ios' ? 'privacyBuiltInBodyIos' : 'privacyBuiltInBody'),
            t('privacyRetentionExact'),
            t(Platform.OS === 'ios' ? 'privacySecurityExactIos' : 'privacySecurityExact'),
            t('privacyLogosBody'),
          ].map((body) => {
            const [lead, ...points] = privacySentences(body);
            return <View key={lead} style={styles.privacySection}>
              <ThemedText type="smallBold" accessibilityRole="header" style={{ color: band.text }}>{lead}</ThemedText>
              {points.map((line, index) => <View key={index} style={styles.privacyPoint}>
                <View style={[styles.privacyDot, { backgroundColor: band.textSecondary }]} />
                <ThemedText type="small" style={[styles.privacyPointText, { color: band.textSecondary }]}>{line}</ThemedText>
              </View>)}
            </View>;
          })}
          {state.privateMode && <Block>
            <ThemedText type="smallBold" style={{ color: band.text }}>{t('privacyLegacyTitle')}</ThemedText>
            <ThemedText style={{ color: band.textSecondary }}>{t('privacyLegacyBody')}</ThemedText>
            <EButton palette={band} label={t('privacyLegacyReview')} variant="secondary" onPress={reviewLegacyPrivacyPreference} />
          </Block>}
        </View>
      </BottomSheet>

      <ChoiceSheet
        visible={preferenceSheet === 'alerts'}
        onClose={() => setPreferenceSheet(null)}
        // The caps header takes the noun; the question and its reason go in
        // the slots written for a sentence, or the sheet shouts the question.
        title={t('settingsAlertDeliveryHeader')}
        question={t('onboardAlertsTitle')}
        body={t('onboardAlertsBody')}
        options={alertDeliveryChoices}
        value={alertsAnswer ?? undefined}
        onSelect={chooseAlertDelivery}
      />
      <ChoiceSheet
        visible={preferenceSheet === 'appearance'}
        onClose={() => setPreferenceSheet(null)}
        title={t('appearanceHeader')}
        options={appearanceChoices}
        value={themeChoice}
        onSelect={setThemePreference}
      />
      <ChoiceSheet
        visible={preferenceSheet === 'language'}
        onClose={() => setPreferenceSheet(null)}
        title={t('language')}
        options={languageChoices}
        value={languagePreference}
        onSelect={applyLanguage}
      />
      <CountryPickerSheet
        visible={countrySheetVisible}
        value={state.country || null}
        suggested={[state.country]}
        title={t('settingsCountryTitle')}
        subtitle={t('settingsCountrySheetBody')}
        onClose={() => setCountrySheetVisible(false)}
        onSelect={setCountry}
        testID="settings-country-sheet"
      />
      <LedgerCurrencySheet
        visible={currencySheetVisible}
        value={state.ledgerMoney?.currency ?? null}
        onClose={() => setCurrencySheetVisible(false)}
        onSelect={setLedgerMoney}
      />
      <ProSheet feature={proSheet} onClose={() => setProSheet(null)} />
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

const styles = StyleSheet.create({
  content: { gap: Spacing.two },
  bandBody: { gap: 14, paddingBottom: Spacing.two },
  search: {
    flexDirection: 'row', alignItems: 'center', borderRadius: 18, borderWidth: 1,
    gap: Spacing.two, paddingHorizontal: 12,
  },
  searchInput: { flex: 1, minWidth: 0, minHeight: 46, fontSize: 16, paddingVertical: Spacing.two },
  searchWeb: { outlineWidth: 0 },
  searchClear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  searchEmpty: { alignItems: 'center', paddingVertical: Spacing.four, gap: Spacing.three },
  // The rows carry their own rules; a group is its title and its rows.
  settingsPanel: { gap: 0 },
  proCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: 22,
    minHeight: 76,
  },
  // At the accessibility sizes the action takes its own line under the text.
  proCardStacked: { flexDirection: 'column', alignItems: 'flex-start' },
  proText: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 2, alignSelf: 'stretch' },
  proTitle: { fontFamily: Fonts.sansSemi, fontSize: 16, lineHeight: 22 },
  proAction: {
    minHeight: 44,
    borderRadius: 22,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowTitle: { fontFamily: Fonts.sansSemi, fontSize: 16, lineHeight: 22 },
  fixedRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: Spacing.two },
  // The four styles for the 28-day salary-month grid are gone, and the
  // board's "Your month · From payday" row is deliberately not built: the
  // grid was removed from Settings AND onboarding at the owner's request
  // (961684b). `monthStartDay` stays in state at its default so the setting
  // can come back as an INFERRED value rather than as a prompt.
  privacySheet: { gap: Spacing.three + 2 },
  privacySection: { gap: Spacing.one + 2 },
  privacyPoint: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two + 2 },
  // Centred on the first line of `small` text (lineHeight ~20).
  privacyDot: { width: 5, height: 5, borderRadius: 2.5, marginTop: 8 },
  privacyPointText: { flex: 1, minWidth: 0 },
  privacyCopy: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: 16,
    marginTop: Spacing.two,
  },
  privacyCopyText: {
    flex: 1,
    lineHeight: 18,
  },
  historyImportSettings: {
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    marginVertical: Spacing.two,
  },
  historyImportSettingsCopy: { gap: Spacing.half },
});
