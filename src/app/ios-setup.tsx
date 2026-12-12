import AsyncStorage from '@react-native-async-storage/async-storage';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useRouter } from '@/hooks/use-app-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  AppState as RNAppState,
  Linking,
  Platform,
  StyleSheet,
  View,
} from 'react-native';

import { ChecklistRow } from '@/components/ios-message-setup/checklist-row';
import { IosCaptureGuide, IosSetupVideoCard, type IosFloatingGuideHandle } from '@/components/ios-setup-video-card';
import {
  iosHandoverActive, iosHandoverBackground, iosHandoverOperationEnded, iosHandoverSheetClosed, type IosHandoverWatch,
} from '@/lib/ios-handover-return';
import {
  iosCaptureRouteForAnswer,
  iosSupportsApplePayAutomation,
  visibleIosSetupSource,
  type IosBankAlertAnswer,
} from '@/lib/ios-setup-availability';
import { AutomationGuide } from '@/components/ios-message-setup/automation-guide';
import { RouteOption, SetupResult, SetupStep, StepProgress } from '@/components/ios-message-setup/setup-step';
import { DetailsSheet } from '@/components/ios-message-setup/details-sheet';
import { ThemedText } from '@/components/themed-text';
import { EButton } from '@/components/ui/band/e-button';
import { BandScaffold } from '@/components/ui/band-scaffold';
import { useBand } from '@/hooks/use-band';
import { ConfirmSheet } from '@/components/ui/confirm-sheet';
import { Fonts, Spacing } from '@/constants/theme';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { getLanguage, t, tf, type StringKey } from '@/lib/i18n';
import { isIosCaptureAttemptId, IOS_LOCAL_CAPTURE_SHORTCUT_NAME } from '@/lib/ios-local-capture-protocol';
import { beginIosStatementHandoff } from '@/lib/ios-statement-handoff';
import { iosShortcutSetupCopy } from '@/lib/ios-shortcut-setup-copy';
import {
  completeIosMessageOnboardingAttempt,
  createIosCaptureSetup,
  INITIAL_IOS_SETUP_MODEL,
  iosCaptureGuideStage,
  iosMessageAutomationVerified,
  iosMessageReceivedSinceSetup,
  iosSupportsNotificationAutomation,
  isIosLegacyCaptureUpgrade,
  resolveIosSelectedReadiness,
  resolveIosFutureSetupStep,
  type IosSetupFailure,
  type IosSetupIntent,
  type IosSetupModel,
} from '@/lib/ios-capture-setup';
import {
  beginIosHistoryHandoffForOrigin,
  cancelIosHistoryHandoff,
  clearIosHistoryHandoff,
  clearIosHistoryReturnOrigin,
  confirmIosHistoryShortcutInstalled,
  historyShortcutContinueUrl,
  historyShortcutInstallUrl,
  historyShortcutRunUrl,
  iosSupportsMessageHistory,
  iosHistorySetupStorageCoordinator,
  IOS_HISTORY_HANDOFF_MARKER,
  IOS_HISTORY_SHORTCUT_NAME,
  IOS_HISTORY_HANDOFF_TTL_MS,
  loadIosHistorySetup,
  reconcileIosHistorySetup,
  recoverIosHistoryHandoff,
} from '@/lib/ios-history-setup';
import {
  dispatchIosMessageSetup,
  loadIosMessageSetupProgress,
  progressForSource,
  recordedIosCaptureSource,
  type IosCaptureSource,
  type IosMessageSetupEvent,
  type IosMessageSetupProgress,
} from '@/lib/ios-message-onboarding';
import { GROWTH_PLACEMENTS, trackGrowthEvent } from '@/lib/growth-funnel';
import {
  onboardingLandingPath,
  onboardingProfileAtStage,
} from '@/lib/onboarding';
import { useStore } from '@/lib/store';
import { useLanguage } from '@/hooks/use-language';
import { futureSetupConfigured, iosSetupJourneyCopy } from '@/lib/ios-setup-journey';
import {
  pagedHistoryEnabled,
  pagedHistoryCopy,
  parsePagedHistoryProgress,
  type PagedHistoryProgress,
} from '@/lib/ios-paged-setup';

const INITIAL_PROGRESS: IosMessageSetupProgress = {
  version: 1,
  activeSection: 'future',
  futureShortcutConfirmed: false,
  futureAutomationConfirmed: false,
  futureStatus: 'not-started',
  historyShortcutConfirmed: false,
  historyStatus: 'not-started',
  returnToOnboarding: false,
};


/**
 * Whether the RECORDED capture source is set up: the source Home reports.
 * History is optional and never part of finishing setup.
 */
const recordedSourceConfigured = (
  progress: IosMessageSetupProgress,
  model: IosSetupModel | null | undefined,
): boolean => futureSetupConfigured(
  resolveIosSelectedReadiness(recordedIosCaptureSource(progress), model,
    progress.futureShortcutVersion, progress.futureAttemptStartedAt),
  progress.futureAutomationConfirmed && !progress.futureAutomationRelink,
);

/**
 * The automation walkthrough screen survives a remount (iOS may reclaim Wafra
 * while the user is in Shortcuts), so returning does not restart at screen 1.
 * Memory only: a cold launch starts the walkthrough again.
 */
let rememberedGuideScreen = 0;

const historyNativeModule = async () =>
  (await import('../../modules/wafra-message-history')).default;

const failureCopy = (failure: Exclude<IosSetupFailure, null>): string => {
  switch (failure) {
    case 'shortcut-install':
      return t('iosLocalShortcutInstallFailed');
    case 'shortcut-run':
      return t('iosLocalShortcutRunFailed');
    case 'automation-open':
      return iosShortcutSetupCopy(getLanguage()).automationOpenFailed;
    case 'shortcuts-missing':
      return t('iosShortcutsMissing');
    case 'load':
    default:
      return t('iosLocalUpdateRequired');
  }
};

export default function IosSetupScreen() {
  const largeText = useLargeTextLayout();
  const band = useBand('flow');
  const router = useRouter();
  const params = useLocalSearchParams<{
    fromOnboarding?: string;
    bankTexts?: string;
    shortcutResult?: string;
    shortcutAttempt?: string;
    errorDomain?: string;
    errorCode?: string;
    notificationReturn?: string;
    applePayReturn?: string;
    section?: string;
  }>();
  const { state, ensureDurable, setOnboarded, setOnboardingProfile, setCaptureOptOut } = useStore();
  const language = useLanguage();
  const journeyCopy = iosSetupJourneyCopy(language);
  const shortcutCopy = iosShortcutSetupCopy(language);
  // The History Shortcut returns through `wafra://ios-setup?section=history`,
  // which cannot carry the onboarding query, and a deep link into the mounted
  // route replaces its params. First-run state is durable in the store, so
  // latch onboarding mode from it: losing the flag used to hide the manual
  // exit and turn Back into a loop through the onboarding gate's redirect.
  const onboardingLatch = useRef(false);
  if (params.fromOnboarding === '1' || (state.hydrated === true && state.onboarded === false)) {
    onboardingLatch.current = true;
  }
  const fromOnboarding = onboardingLatch.current;
  const requestedSection = params.section === 'history' || params.section === 'future'
    ? params.section : null;
  const historyReturnOrigin = fromOnboarding ? 'onboarding' : 'ios-setup';
  const historyInstallUrl = historyShortcutInstallUrl();
  const historySupported = Platform.OS === 'ios' &&
    iosSupportsMessageHistory(Platform.Version);
  const pagingCopy = pagedHistoryCopy[language === 'ar' ? 'ar' : 'en'];
  const controllerRef = useRef<ReturnType<typeof createIosCaptureSetup> | null>(null);
  const screenActive = useRef(true);
  const operationInFlight = useRef<Promise<void> | null>(null);
  const refreshGeneration = useRef(0);
  const consumedShortcutCallback = useRef<string | null>(null);
  const previousReadiness = useRef(INITIAL_IOS_SETUP_MODEL.readiness);
  const [rawSetup, setSetup] = useState(INITIAL_IOS_SETUP_MODEL);
  const pagedEnabled = historySupported && pagedHistoryEnabled(rawSetup.bundledHistorySupported === true);
  const [progress, setProgress] = useState(INITIAL_PROGRESS);
  // Which source's setup is on screen. Viewing a source never changes the
  // recorded one; only that source's confirmed automation does.
  // A direct choice in onboarding may skip the question, never Apple's
  // permission prompts or the saved setup and receipt checks. Returning
  // from a different source must still show the source actually recorded.
  const startWithTexts = params.fromOnboarding === '1' && params.bankTexts === '1' &&
    !params.notificationReturn && !params.applePayReturn && !requestedSection;
  const [viewSource, setViewSource] = useState<IosCaptureSource | null>(startWithTexts ? 'message' : null);
  const recordedSource = recordedIosCaptureSource(progress);
  const offersApplePay = Platform.OS === 'ios' && iosSupportsApplePayAutomation(Platform.Version) &&
    rawSetup.applePaySupported === true;
  const notificationRouteAvailable = Platform.OS === 'ios' && iosSupportsNotificationAutomation(Platform.Version) &&
    rawSetup.notificationSupported === true;
  const shownSource = visibleIosSetupSource(viewSource ?? recordedSource, {
    applePay: offersApplePay,
    notification: notificationRouteAvailable,
  });
  const futureProgress = progressForSource(progress, shownSource);
  const notificationMode = shownSource === 'notification';
  const applePayMode = shownSource === 'apple-pay';
  const messageMode = !notificationMode && !applePayMode;
  const messageAccessPaused = messageMode && rawSetup.captureHealth?.entitled === false;
  const applePayLabel = language === 'ar' ? 'إعداد Apple Pay' : 'Set up Apple Pay';
  const applePayReviewLabel = language === 'ar' ? 'عرض إعداد Apple Pay' : 'View Apple Pay setup';
  const applePaySummary = language === 'ar'
    ? 'التقط عمليات الدفع ببطاقتك عبر Apple Pay. أول عملية من كل بطاقة تسألك عن حسابها، وتُضاف اللاحقة تلقائياً. لا يلزم اختيار بنك.'
    : 'Catch Apple Pay card taps. The first purchase from each card asks which account it belongs to; later ones are added automatically. No bank selection needed.';
  const setup = { ...rawSetup, readiness: resolveIosSelectedReadiness(shownSource, rawSetup,
    futureProgress.futureShortcutVersion, futureProgress.futureAttemptStartedAt) };
  const legacyUpgrade = messageMode && !rawSetup.loading && isIosLegacyCaptureUpgrade(futureProgress, rawSetup);
  const automationRelink = messageMode && futureProgress.futureAutomationRelink === true;
  const offersNotifications = Platform.OS === 'ios' && iosSupportsNotificationAutomation(Platform.Version);
  const showNotificationOption = offersNotifications && (!fromOnboarding || !setup.supported || setup.failure === 'load');
  const [progressLoaded, setProgressLoaded] = useState(false);
  const [historyReady, setHistoryReady] = useState(false);
  const [historySetup, setHistorySetup] = useState({
    installed: false,
    handoffStartedAt: null as number | null,
  });
  const [pagedProgress, setPagedProgress] = useState<PagedHistoryProgress | null>(null);
  const [operationBusy, setBusy] = useState(false);
  // Starting the floating guide takes a moment and Shortcuts opens as soon as
  // it answers, so nothing else on the screen may be tapped meanwhile.
  const [guideStarting, setGuideStarting] = useState(false);
  const busy = operationBusy || guideStarting;
  // iOS did not float the video on this iPhone: the ordinary watch card is
  // shown from then on, instead of a caption that promises a floating one.
  const [guideFloats, setGuideFloats] = useState(true);
  const [finishRetryRequired, setFinishRetryRequired] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  // Refresh failures belong to the data they read, not to an unrelated
  // Capture operation. Successful reads must not erase a failed save/check.
  const [progressRefreshFailed, setProgressRefreshFailed] = useState(false);
  const [historyRefreshFailed, setHistoryRefreshFailed] = useState(false);
  const [detailsVisible, setDetailsVisible] = useState(false);
  const [privacyExpanded, setPrivacyExpanded] = useState(false);
  const [shortcutsMissing, setShortcutsMissing] = useState(false);
  const [showAutomationGuide, setShowAutomationGuide] = useState(false);
  const [checkStopped, setCheckStopped] = useState(false);
  // Shortcuts' x-error for a run-by-name it cannot resolve: the shortcut is
  // missing or two share its name. Re-adding makes a duplicate worse.
  const [shortcutNotFound, setShortcutNotFound] = useState(false);
  // iOS 26: the automation recording, floated over Shortcuts when they open.
  const floatingGuide = useRef<IosFloatingGuideHandle | null>(null);
  const floatingGuideStarting = useRef(false);
  // "My bank texts me" was answered here, so the bank-text setup is on screen.
  // Memory only: an unfinished setup asks again, which is how the answer is changed.
  const [routeChosen, setRouteChosen] = useState(startWithTexts);
  // After the Shortcuts share sheet, the next return from Shortcuts runs the
  // setup check once (ios-handover-return.ts has the rules for what counts).
  const autoCheck = useRef<IosHandoverWatch | null>(null);
  const autoCheckAction = useRef<(() => void) | null>(null);
  // When Wafra stopped being in front on its way out (see iosHandoverBackground).
  const inactiveAt = useRef<number | null>(null);
  const [resetHistoryVisible, setResetHistoryVisible] = useState(false);
  const resetHistoryAttempt = useRef<number | null>(null);
  const [skipHistoryVisible, setSkipHistoryVisible] = useState(false);
  const skipHistoryAttempt = useRef<number | null | undefined>(undefined);
  const setupInitialized = useRef(false);
  const [guideScreen, setGuideScreenState] = useState(() => rememberedGuideScreen);
  const setGuideScreen = useCallback((next: number | ((value: number) => number)) => {
    setGuideScreenState((value) => {
      const resolved = typeof next === 'function' ? next(value) : next;
      rememberedGuideScreen = resolved;
      return resolved;
    });
  }, []);
  const [allStepsVisible, setAllStepsVisible] = useState(false);
  // Past SMS import is experimental on iPhone: statements bring in the past.
  // It is reached only from Settings → Advanced (`section=history`) or to
  // finish a handoff that is already running. It needs iOS 26 either way.
  const historyVisible = historySupported &&
    (requestedSection === 'history' || historySetup.handoffStartedAt !== null);
  const activeSection = historyVisible ? progress.activeSection : 'future';
  const activeMessageCheckFailed = messageMode && activeSection === 'future' &&
    (setup.failure === 'shortcut-run' || localError === t('iosLocalShortcutRunFailed'));
  // "Check the switch again" (relink) leaves any source unconfigured here, as
  // recordedSourceConfigured does; the bank-text relink card above stays
  // message-only (automationRelink).
  const futureConfigured = !activeMessageCheckFailed && futureSetupConfigured(setup.readiness,
    futureProgress.futureAutomationConfirmed && futureProgress.futureAutomationRelink !== true);
  // New-alert capture is the whole required setup; past messages are optional.
  const setupComplete = !activeMessageCheckFailed && !progressRefreshFailed && progressLoaded && !setup.loading &&
    recordedSourceConfigured(progress, rawSetup);
  const automationVerified = messageMode && futureConfigured &&
    iosMessageAutomationVerified(futureProgress, rawSetup);
  const messageReceived = messageMode && futureConfigured &&
    iosMessageReceivedSinceSetup(futureProgress, rawSetup);
  const futureReadyLabel = setup.readiness === 'first-alert-captured'
    ? t('iosLocalFirstAlertCaptured')
    : messageReceived ? shortcutCopy.messageReceived : t('iosLocalWaitingTitle');

  useEffect(() => {
    screenActive.current = true;
    return () => {
      screenActive.current = false;
      refreshGeneration.current += 1;
    };
  }, []);

  useEffect(() => {
    const controller = createIosCaptureSetup({ fromOnboarding });
    controllerRef.current = controller;
    const unsubscribe = controller.subscribe(setSetup);
    void controller.send({ type: 'load' });
    return () => {
      unsubscribe();
      controller.dispose();
      if (controllerRef.current === controller) controllerRef.current = null;
    };
  }, [fromOnboarding]);

  const send = useCallback(
    (intent: IosSetupIntent): Promise<void> =>
      controllerRef.current?.send(intent) ?? Promise.resolve(),
    [],
  );

  const updateProgress = useCallback(
    async (event: IosMessageSetupEvent): Promise<IosMessageSetupProgress> => {
      const next = await dispatchIosMessageSetup(event);
      if (screenActive.current) setProgress(next);
      return next;
    },
    [],
  );

  const refreshSetup = useCallback(async (duringOperation = false): Promise<void> => {
    // Foreground/callback recovery must not reopen a session while reset is
    // discarding it. The explicit retry action may refresh inside its own lock.
    while (!duringOperation && operationInFlight.current) {
      await operationInFlight.current;
    }
    if (!screenActive.current) return;
    const generation = ++refreshGeneration.current;
    let restored: IosMessageSetupProgress;
    try {
      restored = await loadIosMessageSetupProgress();
    } catch {
      if (!screenActive.current || generation !== refreshGeneration.current) return;
      setProgressLoaded(true);
      setProgressRefreshFailed(true);
      return;
    }
    if (!screenActive.current || generation !== refreshGeneration.current) return;
    setProgress(restored);
    setProgressLoaded(true);
    setProgressRefreshFailed(false);

    try {
      let nextHistory: Awaited<ReturnType<typeof loadIosHistorySetup>>;
      let recoveredSessionId: string | null = null;
      let nextPagedProgress: PagedHistoryProgress | null = null;
      if (historySupported) {
        const native = await historyNativeModule();
        if (!native || typeof native.getCompletedSession !== 'function' ||
          typeof native.recoverCompletedSession !== 'function' ||
          typeof native.readChunk !== 'function' || typeof native.discardSession !== 'function') {
          throw new Error('history_native_unavailable');
        }
        const reconciliation = await iosHistorySetupStorageCoordinator.run(
          () => reconcileIosHistorySetup({ native }),
        );
        nextHistory = reconciliation.snapshot;
        recoveredSessionId = reconciliation.recoveredSessionId;
        if (pagedEnabled && typeof native.getPagedStatus === 'function') {
          // The paged Shortcut says "open Wafra to check progress" when it
          // pauses. Source-free counts only; a malformed status reads as none.
          try {
            nextPagedProgress = parsePagedHistoryProgress(await native.getPagedStatus());
          } catch {
            nextPagedProgress = null;
          }
        }
      } else {
        nextHistory = await iosHistorySetupStorageCoordinator.run(() => loadIosHistorySetup());
      }
      if (!screenActive.current || generation !== refreshGeneration.current) return;
      setHistoryReady(historySupported);
      setHistoryRefreshFailed(false);
      setHistorySetup({
        installed: nextHistory.installed,
        handoffStartedAt: nextHistory.handoffStartedAt,
      });
      setPagedProgress(nextPagedProgress);
      if (recoveredSessionId) {
        router.replace({
          pathname: '/import-sms',
          params: { history: recoveredSessionId },
        });
      }
    } catch {
      if (!screenActive.current || generation !== refreshGeneration.current) return;
      setHistoryReady(false);
      setHistoryRefreshFailed(true);
    }
  }, [historySupported, pagedEnabled, router]);

  // A navigation hint only: returning to the existing screen refreshes native
  // proof and saved progress. The URL itself cannot enable or confirm capture.
  useEffect(() => {
    if (!params.notificationReturn && !params.applePayReturn) return;
    // Back from another source: show whichever source is now recorded.
    setViewSource(null);
    void refreshSetup();
  }, [params.notificationReturn, params.applePayReturn, refreshSetup]);

  // `router.replace` from this pushed screen swaps it for a NEW tabs route
  // while the original tabs route stays at the stack root, so two tab
  // navigators end up mounted: two Home screens, doubled scans and a first
  // screen that flickers. Pop to the existing root and switch tabs there. A
  // cold deep-link launch with nothing beneath this screen keeps the replace.
  /**
   * Where setup lets go of the user: the view they chose.
   *
   * The iPhone first run now offers bank statements (the past) BEFORE live
   * capture (the future), so setup no longer ends on the statement importer
   * for a bank that leaves no history to read — that offer was already made
   * one step earlier, and repeating it here read as the app forgetting.
   */
  const finishDestination = useCallback(
    () => onboardingLandingPath(state.onboardingProfile?.focus ?? null),
    [state.onboardingProfile?.focus],
  );

  const exitToRoot = useCallback((href: ReturnType<typeof onboardingLandingPath>) => {
    if (router.canGoBack()) {
      router.dismissAll();
      router.navigate(href);
      return;
    }
    router.replace(href);
  }, [router]);

  useEffect(() => {
    let active = true;
    setupInitialized.current = false;
    void (async () => {
      try {
        if (fromOnboarding) {
          await dispatchIosMessageSetup({ type: 'onboarding-started' });
        }
        if (requestedSection) {
          await dispatchIosMessageSetup({ type: 'active-section-changed', section: requestedSection });
        }
        if (active) {
          setupInitialized.current = true;
          await refreshSetup();
        }
      } catch {
        if (active) {
          setProgressLoaded(true);
          setLocalError(t('historySetupStateFailed'));
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [fromOnboarding, requestedSection, refreshSetup]);

  useEffect(() => {
    const subscription = RNAppState.addEventListener('change', (next) => {
      if (next === 'inactive' && inactiveAt.current === null) inactiveAt.current = Date.now();
      if (next === 'background' && autoCheck.current) {
        autoCheck.current = iosHandoverBackground(autoCheck.current, inactiveAt.current ?? Date.now());
      }
      if (next !== 'active') return;
      inactiveAt.current = null;
      void send({ type: 'refresh-status' });
      if (progress.activeSection === 'history' || progress.historyStatus !== 'not-started' ||
        progressRefreshFailed || historyRefreshFailed) {
        void refreshSetup();
      }
      // Back in Wafra: the floating guide has done its job.
      floatingGuide.current?.stop();
      // Back from adding the Shortcut: run the setup check without asking for
      // another tap. Once per install, and only after Wafra really left.
      if (!autoCheck.current) return;
      const open = operationInFlight.current;
      const step = iosHandoverActive(autoCheck.current, Date.now(), open !== null);
      autoCheck.current = step.watch;
      if (step.run) autoCheckAction.current?.();
      else if (open && step.watch?.returnedAt !== undefined) {
        // The share sheet's install operation is still open. Its end decides
        // whether this was the return from Shortcuts; the check runs after
        // it, so the busy guard cannot swallow it.
        const decide = () => {
          if (!autoCheck.current) return;
          const ended = iosHandoverOperationEnded(autoCheck.current, Date.now());
          autoCheck.current = ended.watch;
          if (ended.run) autoCheckAction.current?.();
        };
        void open.then(decide, decide);
      }
    });
    return () => subscription.remove();
  }, [progress.activeSection, progress.historyStatus, progressRefreshFailed, historyRefreshFailed, refreshSetup, send]);

  useEffect(() => {
    if (setup.loading) return;
    const result = params.shortcutResult;
    if (result === undefined) {
      consumedShortcutCallback.current = null;
      return;
    }
    if (result !== 'success' && result !== 'cancel' && result !== 'error') return;
    const attemptId = params.shortcutAttempt;
    if (!isIosCaptureAttemptId(attemptId)) {
      router.setParams({ shortcutResult: undefined, shortcutAttempt: undefined, errorDomain: undefined, errorCode: undefined });
      return;
    }
    const callbackKey = `${result}:${attemptId}`;
    if (consumedShortcutCallback.current === callbackKey) return;
    consumedShortcutCallback.current = callbackKey;
    const controller = controllerRef.current;
    const notFound = result === 'error' && params.errorDomain === 'NSCocoaErrorDomain' && params.errorCode === '4';
    void (async () => {
      await send({ type: 'shortcut-callback', result, attemptId });
      const accepted = () => controller !== null && controllerRef.current === controller &&
        controller.getModel().shortcutCallback?.attemptId === attemptId &&
        controller.getModel().shortcutCallback?.result === result;
      if (!accepted() || !screenActive.current) return;
      if (result === 'cancel') setCheckStopped(true);
      setShortcutNotFound(notFound);
      if (notFound) await updateProgress({ type: 'future-shortcut-duplicate-found', source: 'message' });
      await refreshSetup();
      if (result === 'error' && screenActive.current && accepted() &&
        controller?.getModel().failure !== 'load') {
        // Foreground receipt refreshes can succeed even when the Shortcut
        // failed. Keep the error visible until the owner takes a retry action.
        setLocalError((current) => current ?? t('iosLocalShortcutRunFailed'));
      }
    })();
    router.setParams({ shortcutResult: undefined, shortcutAttempt: undefined, errorDomain: undefined, errorCode: undefined });
  }, [params.errorCode, params.errorDomain, params.shortcutAttempt, params.shortcutResult, refreshSetup, router, send,
    setup.loading, updateProgress]);

  useEffect(() => {
    if (setup.loading || !progressLoaded) return;
    // Only the recorded source owns futureStatus. A working setup from the
    // previous Shortcut is not downgraded until its owner starts the update.
    if (shownSource !== recordedSource || legacyUpgrade || messageAccessPaused) return;
    // Stored completion describes a previous setup attempt. Native admission
    // can be disabled or unavailable later, so never present it as live proof.
    const status = futureConfigured
      ? 'complete'
      : progress.futureStatus === 'complete' ? 'in-progress' : progress.futureStatus;
    if (status === progress.futureStatus) return;
    void updateProgress({ type: 'future-status-changed', status }).catch(() => {
      if (screenActive.current) setLocalError(t('historySetupStateFailed'));
    });
  }, [futureConfigured, legacyUpgrade, messageAccessPaused, progress.futureStatus, progressLoaded, recordedSource,
    setup.loading, shownSource, updateProgress]);

  // A test that passed after this attempt began proves the Shortcut is there,
  // whoever started the test. So the automatic test on return never has to
  // say "added" for the owner, and a retry that passes after a failed test
  // needs no second "I added it". Progress saved before attempts were timed
  // is left to the owner's tap, as before.
  useEffect(() => {
    if (!messageMode || setup.loading || !progressLoaded || !setup.supported) return;
    if (setup.shortcutVersion !== 3 || futureProgress.futureShortcutVersion !== 3) return;
    if (futureProgress.futureShortcutConfirmed || futureProgress.futureAttemptStartedAt === undefined) return;
    if (setup.readiness === 'not-added') return;
    void updateProgress({ type: 'future-shortcut-confirmed', source: 'message', version: 3 }).catch(() => undefined);
  }, [futureProgress.futureAttemptStartedAt, futureProgress.futureShortcutConfirmed, futureProgress.futureShortcutVersion,
    messageMode, progressLoaded, setup.loading, setup.readiness, setup.shortcutVersion, setup.supported, updateProgress]);

  useEffect(() => {
    if (
      previousReadiness.current !== setup.readiness &&
      setup.readiness !== 'not-added'
    ) {
      AccessibilityInfo.announceForAccessibility(futureReadyLabel);
    }
    previousReadiness.current = setup.readiness;
  }, [futureReadyLabel, setup.readiness]);

  useEffect(() => {
    if (setup.failure) {
      AccessibilityInfo.announceForAccessibility(failureCopy(setup.failure));
    }
  }, [setup.failure]);

  const runOperation = useCallback((
    operation: () => Promise<void>,
    errorMessage = t('historySetupStateFailed'),
  ): Promise<void> => {
    if (operationInFlight.current) return operationInFlight.current;
    // A different action after dismissing the share sheet cancels the watch.
    // Only the install operation below can arm a new one.
    autoCheck.current = null;
    refreshGeneration.current += 1;
    setBusy(true);
    setLocalError(null);
    const running = operation()
      .catch(() => {
        if (screenActive.current) setLocalError(errorMessage);
      })
      .finally(() => {
        operationInFlight.current = null;
        if (screenActive.current) setBusy(false);
      });
    operationInFlight.current = running;
    return running;
  }, []);

  const selectSection = useCallback((section: 'future' | 'history') => {
    autoCheck.current = null;
    void runOperation(async () => {
      setShowAutomationGuide(false);
      await updateProgress({ type: 'active-section-changed', section });
      if (section === 'history') await refreshSetup(true);
    });
  }, [refreshSetup, runOperation, updateProgress]);

  const installFutureShortcut = useCallback(() => {
    void runOperation(async () => {
      setShowAutomationGuide(false);
      setCheckStopped(false);
      setShortcutNotFound(false);
      if (setup.shortcutVersion === 3) {
        // A reinstall is a new attempt: older native proof no longer counts
        // in setup, while the confirmed automation (and Home) stay as they are.
        await updateProgress({ type: 'future-shortcut-install-started', version: 3, source: 'message', at: Date.now(),
          ...(rawSetup.oneSwitch === true ? { relink: true as const } : {}) });
        autoCheck.current = { armedAt: Date.now(), wentBackground: false };
      } else if (shownSource === recordedSource) {
        // The status is global: viewing Message setup must not rewrite
        // another recorded source's progress (same guard as openAutomation).
        await updateProgress({ type: 'future-status-changed', status: 'in-progress' });
      }
      await send({ type: 'install-shortcut' });
      if (autoCheck.current) {
        autoCheck.current = controllerRef.current?.getModel().failure === null
          ? iosHandoverSheetClosed(autoCheck.current, Date.now()) : null;
      }
    });
  }, [rawSetup.oneSwitch, recordedSource, runOperation, send, shownSource, updateProgress, setup.shortcutVersion]);

  // "Add it another way": the controller hands over the bundled file
  // through the share sheet for this and any later install on this screen.
  const installFutureShortcutFromFile = () => {
    void send({ type: 'prefer-shortcut-file' });
    installFutureShortcut();
  };

  const confirmFutureShortcut = useCallback(() => {
    void runOperation(async () => {
      autoCheck.current = null;
      setCheckStopped(false);
      await updateProgress({ type: 'future-shortcut-confirmed', source: 'message', ...(setup.shortcutVersion ? { version: setup.shortcutVersion } : {}) });
      await send({ type: 'shortcut-added' });
      if (setup.shortcutVersion === 3) {
        await setCaptureOptOut(false);
        await updateProgress({ type: 'future-check-started', source: 'message', at: Date.now() });
        await send({ type: 'check-shortcut' });
      }
    });
  }, [runOperation, send, updateProgress, setup.shortcutVersion, setCaptureOptOut]);

  const checkFutureShortcut = useCallback(() => {
    void runOperation(async () => {
      autoCheck.current = null;
      setShowAutomationGuide(false);
      setCheckStopped(false);
      setShortcutNotFound(false);
      await setCaptureOptOut(false);
      // Only proof recorded after this moment answers this check.
      await updateProgress({ type: 'future-check-started', source: 'message', at: Date.now() });
      await send({ type: 'check-shortcut' });
    }, t('capturePreferenceFailed'));
  }, [runOperation, send, setCaptureOptOut, updateProgress]);

  const openAutomation = useCallback(() => {
    void runOperation(async () => {
      if (shownSource === recordedSource) await updateProgress({ type: 'future-status-changed', status: 'in-progress' });
      await send({ type: 'open-automation' });
      if (screenActive.current && controllerRef.current?.getModel().failure === null) {
        setGuideScreen(1);
        // Back from Shortcuts, every remaining step and the confirmation are
        // on one card instead of behind three more Next taps.
        setAllStepsVisible(true);
      }
    });
  }, [recordedSource, runOperation, send, setGuideScreen, shownSource, updateProgress]);

  // Start the floating guide first, so it is already on screen when Shortcuts
  // opens over Wafra. It never blocks: where a video cannot float there is no
  // guide to start, and a failed start still opens Shortcuts.
  const openAutomationWithGuide = () => {
    autoCheck.current = null;
    const guide = floatingGuide.current;
    if (!guide) { openAutomation(); return; }
    if (floatingGuideStarting.current) return;
    floatingGuideStarting.current = true;
    setGuideStarting(true);
    const open = (floated: boolean) => {
      floatingGuideStarting.current = false;
      if (screenActive.current) {
        setGuideStarting(false);
        if (!floated) setGuideFloats(false);
      }
      openAutomation();
    };
    void guide.start().then(open, () => open(false));
  };
  // Shortcuts did not open: nothing is left for the guide to float over.
  useEffect(() => {
    if (rawSetup.failure === 'automation-open' || rawSetup.failure === 'shortcuts-missing') floatingGuide.current?.stop();
  }, [rawSetup.failure]);

  // Looking at another source's setup changes nothing that is saved: the
  // recorded source switches only when that source's automation is confirmed.
  const openNotificationSetup = () => {
    autoCheck.current = null;
    setShowAutomationGuide(false);
    router.push({ pathname: '/ios-notification-setup', params: { fromOnboarding: fromOnboarding ? '1' : undefined } });
  };
  const openApplePaySetup = () => {
    if (!offersApplePay) return;
    autoCheck.current = null;
    setShowAutomationGuide(false);
    router.push({ pathname: '/ios-apple-pay-setup', params: { fromOnboarding: fromOnboarding ? '1' : undefined } });
  };
  const chooseMessageCapture = () => {
    setShowAutomationGuide(false);
    // "Use bank texts instead" is already the answer to the route question.
    setRouteChosen(true);
    setViewSource('message');
  };
  // iOS 15 cannot run App Intents, so statements and pasted messages are the
  // way in. Pasted text is local; statement files are sent to the import service,
  // read, then deleted. First run authorises the importer with a one-time handoff token,
  // as the paging screen does; /import-sms is already a setup route.
  const openStatementImport = () => {
    autoCheck.current = null;
    router.push({ pathname: '/statement-import', params: fromOnboarding
      ? { fromOnboarding: '1', statementSession: beginIosStatementHandoff() } : {} });
  };
  const openPasteImport = () => {
    autoCheck.current = null;
    router.push({ pathname: '/import-sms', params: { manual: '1' } });
  };

  const confirmAutomation = useCallback(() => {
    void runOperation(async () => {
      await setCaptureOptOut(false);
      await updateProgress({ type: 'future-automation-confirmed', source: 'message', at: Date.now() });
      // Setup finished after onboarding (e.g. from Settings) must not leave the
      // earlier "add by hand" answer saying nothing reaches Wafra.
      // Same answer as alertsAnswerForIosSetup(false, 'message').
      const profile = state.onboardingProfile;
      if (profile && profile.alerts !== 'sms') setOnboardingProfile({ ...profile, alerts: 'sms' });
      await send({ type: 'automation-added' });
      setShowAutomationGuide(false);
      setViewSource(null);
    }, t('capturePreferenceFailed'));
  }, [runOperation, send, setCaptureOptOut, setOnboardingProfile, state.onboardingProfile, updateProgress]);

  const openHistoryInstall = useCallback(() => {
    if (!historyInstallUrl) return;
    void runOperation(async () => {
      // Open the public iCloud Shortcut share directly. Do not gate this on
      // canOpenURL('shortcuts://'): the scheme probe is not required for an
      // HTTPS install URL and can fail spuriously on real devices.
      setShortcutsMissing(false);
      await updateProgress({ type: 'history-status-changed', status: 'in-progress' });
      try {
        await Linking.openURL(historyInstallUrl);
      } catch (error) {
        await updateProgress({ type: 'history-status-changed', status: 'not-started' });
        throw error;
      }
    }, t('iosLocalShortcutInstallFailed'));
  }, [historyInstallUrl, runOperation, updateProgress]);

  const openHistoryRun = useCallback((newHandoff: boolean, confirmInstall = false) => {
    void runOperation(async () => {
      if (!await Linking.canOpenURL('shortcuts://')) {
        setShortcutsMissing(true);
        return;
      }
      setShortcutsMissing(false);
      if (confirmInstall) {
        await iosHistorySetupStorageCoordinator.run(async () => {
          await confirmIosHistoryShortcutInstalled();
        });
        await updateProgress({ type: 'history-shortcut-confirmed' });
        if (screenActive.current) {
          setHistorySetup((current) => ({ ...current, installed: true }));
        }
      }
      await updateProgress({ type: 'history-status-changed', status: 'in-progress' });
      const startedAt = Date.now();
      if (newHandoff) {
        await iosHistorySetupStorageCoordinator.run(async () => {
          await beginIosHistoryHandoffForOrigin(historyReturnOrigin, startedAt);
        });
      }
      try {
        // A handoff already in progress owns its native session and timestamp.
        // Reopening its run URL would start a second import, not resume Apple.
        await Linking.openURL(newHandoff ? historyShortcutRunUrl() : historyShortcutContinueUrl());
        if (newHandoff && screenActive.current) {
          setHistorySetup((current) => ({
            ...current,
            handoffStartedAt: startedAt,
          }));
        }
      } catch (error) {
        if (newHandoff) {
          await iosHistorySetupStorageCoordinator.run(async () => {
            await Promise.all([clearIosHistoryHandoff(), clearIosHistoryReturnOrigin()]);
          });
        }
        throw error;
      }
    }, t('iosLocalShortcutRunFailed'));
  }, [historyReturnOrigin, runOperation, updateProgress]);

  const resetStoppedHistory = useCallback(() => {
    const confirmedAttempt = resetHistoryAttempt.current;
    resetHistoryAttempt.current = null;
    setResetHistoryVisible(false);
    if (confirmedAttempt === null) return;
    void runOperation(async () => {
      const native = await historyNativeModule();
      const reset = await iosHistorySetupStorageCoordinator.run(async () => {
        // Read without expiring/clearing markers: this confirmation belongs
        // only to the attempt visible when the owner opened the sheet.
        const currentAttempt = await AsyncStorage.getItem(IOS_HISTORY_HANDOFF_MARKER);
        if (currentAttempt !== String(confirmedAttempt)) {
          if (screenActive.current) setLocalError(t('historySetupStateFailed'));
          return false;
        }
        await cancelIosHistoryHandoff({
          recover: () => recoverIosHistoryHandoff(confirmedAttempt, native),
          discard: (sessionId) => native.discardSession(sessionId),
          clearHandoff: async () => {
            await clearIosHistoryHandoff();
            await clearIosHistoryReturnOrigin();
          },
        });
        return true;
      });
      if (!reset) return;
      await updateProgress({ type: 'history-status-changed', status: 'not-started' });
      if (screenActive.current) {
        setHistorySetup((current) => ({ ...current, handoffStartedAt: null }));
      }
    }, t('historyCancelCleanupFailed'));
  }, [runOperation, updateProgress]);

  const skipHistory = useCallback(() => {
    const confirmedAttempt = skipHistoryAttempt.current;
    skipHistoryAttempt.current = undefined;
    setSkipHistoryVisible(false);
    if (confirmedAttempt === undefined) return;
    void runOperation(async () => {
      // Recheck the native action after the confirmation sheet. This choice
      // cannot enable capture or replace the owner's automation confirmation.
      await send({ type: 'refresh-status' });
      const current = await loadIosMessageSetupProgress();
      const readiness = resolveIosSelectedReadiness(current.futureCaptureSource, controllerRef.current?.getModel(),
        current.futureShortcutVersion, current.futureAttemptStartedAt);
      if (!futureSetupConfigured(readiness, current.futureAutomationConfirmed && !current.futureAutomationRelink)) {
        if (screenActive.current) setLocalError(t('iosMessageFutureBeforeSkip'));
        return;
      }
      if (current.historyStatus === 'complete') return;
      const native = await historyNativeModule();
      await iosHistorySetupStorageCoordinator.run(async () => {
        const currentAttempt = await AsyncStorage.getItem(IOS_HISTORY_HANDOFF_MARKER);
        if (currentAttempt !== (confirmedAttempt === null ? null : String(confirmedAttempt))) {
          const startedAt = currentAttempt === null ? NaN : Number(currentAttempt);
          if (Number.isSafeInteger(startedAt) && startedAt >= 0 &&
            Date.now() - startedAt >= IOS_HISTORY_HANDOFF_TTL_MS) {
            // A late completed import can still be reviewed. Recover it
            // without expiring its marker or treating stale consent as
            // permission to delete the replacement attempt.
            const recovered = await recoverIosHistoryHandoff(startedAt, native);
            if (recovered !== null) {
              router.replace({ pathname: '/import-sms', params: { history: recovered } });
              return;
            }
          }
          if (screenActive.current) setLocalError(t('iosMessageSkipHistoryChanged'));
          return;
        }
        // Read the durable marker under the same lock used by import/reset.
        // An unavailable lookup must preserve recovery, including expired
        // handoffs whose completed protected session is still readable.
        const reconciliation = await reconcileIosHistorySetup({ native });
        if (screenActive.current) {
          setHistorySetup({
            installed: reconciliation.snapshot.installed,
            handoffStartedAt: reconciliation.snapshot.handoffStartedAt,
          });
        }
        if ((reconciliation.snapshot.expired || confirmedAttempt === null) &&
          reconciliation.recoveredSessionId !== null) {
          // Expiry hides the original timestamp from the visible snapshot.
          // A late completed session may belong to a different attempt than
          // the one confirmed here. Preserve it for explicit review/decline.
          router.replace({ pathname: '/import-sms', params: { history: reconciliation.recoveredSessionId } });
          return;
        }
        if (reconciliation.snapshot.handoffStartedAt !== null &&
          reconciliation.snapshot.handoffStartedAt !== confirmedAttempt) {
          if (screenActive.current) setLocalError(t('iosMessageSkipHistoryChanged'));
          return;
        }
        await cancelIosHistoryHandoff({
          recover: async () => reconciliation.recoveredSessionId,
          discard: (sessionId) => native.discardSession(sessionId),
          clearHandoff: async () => {
            await clearIosHistoryHandoff();
            await clearIosHistoryReturnOrigin();
          },
        });
        if (screenActive.current) {
          setHistorySetup((value) => ({ ...value, handoffStartedAt: null }));
        }
        await updateProgress({ type: 'history-skipped-for-now', readiness });
      });
    }, t('historyCancelCleanupFailed'));
  }, [router, runOperation, send, updateProgress]);

  const confirmSkipHistory = () => {
    skipHistoryAttempt.current = historySetup.handoffStartedAt;
    setSkipHistoryVisible(true);
  };

  const resumeHistory = useCallback(() => {
    void runOperation(async () => {
      await updateProgress({ type: 'history-status-changed', status: 'not-started' });
      await updateProgress({ type: 'active-section-changed', section: 'history' });
    });
  }, [runOperation, updateProgress]);

  useEffect(() => {
    const startedAt = historySetup.handoffStartedAt;
    if (startedAt === null || busy) return;
    const remaining = Math.max(0, startedAt + IOS_HISTORY_HANDOFF_TTL_MS - Date.now());
    const timer = setTimeout(() => void refreshSetup(), remaining);
    return () => clearTimeout(timer);
  }, [busy, historySetup.handoffStartedAt, refreshSetup]);

  const finish = useCallback(() => {
    if (!setupComplete) return;
    void runOperation(async () => {
      await send({ type: 'refresh-status' });
      const current = await loadIosMessageSetupProgress();
      if (screenActive.current) setProgress(current);
      if (!recordedSourceConfigured(current, controllerRef.current?.getModel())) return;
      if (fromOnboarding) {
        const onboardingFocus = state.onboardingProfile?.focus ?? null;
        const onboardingTracking = state.onboardingProfile?.tracking ?? null;
        // Keep every answer the profile already holds. Rebuilding it here is
        // what erased the alert-delivery and country answers on completion.
        setOnboardingProfile(
          onboardingProfileAtStage(state.onboardingProfile, 'complete', Date.now()),
        );
        const outcome = await completeIosMessageOnboardingAttempt({
          retryRequired: finishRetryRequired,
          ensureDurable,
          markFinished: async () => {
            await updateProgress({ type: 'onboarding-finished' });
          },
          markStarted: async () => {
            await updateProgress({ type: 'onboarding-started' });
          },
          setOnboarded,
        });
        if (outcome === 'retry-required') {
          if (screenActive.current) setFinishRetryRequired(true);
          throw new Error('ios_message_onboarding_finish_failed');
        }
        if (screenActive.current) setFinishRetryRequired(false);
        trackGrowthEvent('onboarding_completed', {
          focus: onboardingFocus,
          tracking: onboardingTracking,
          outcome: 'automatic',
          placement: GROWTH_PLACEMENTS.onboarding,
        });
        exitToRoot(finishDestination());
        return;
      }
      if (router.canGoBack()) {
        router.back();
        return;
      }
      router.replace('/');
    }, t('iosMessageFinishFailed'));
  }, [
    ensureDurable,
    exitToRoot,
    finishDestination,
    finishRetryRequired,
    fromOnboarding,
    setupComplete,
    router,
    runOperation,
    send,
    setOnboarded,
    setOnboardingProfile,
    state.onboardingProfile,
    updateProgress,
  ]);

  const continueWithoutAutomaticCapture = useCallback(() => {
    if (!fromOnboarding || busy || finishRetryRequired) return;
    void runOperation(async () => {
      // Manual entry is a valid product path, not a failure/recovery path.
      // Persist the opt-out first so no mounted capture worker can race the
      // navigation. Native disable is best-effort; the durable store flag is
      // the authority used by the app after this point.
      await setCaptureOptOut(true);
      try { await send({ type: 'manual-only' }); } catch { /* durable opt-out already wins */ }
      await iosHistorySetupStorageCoordinator.run(async () => {
        // Do not delete a partially staged history import here. Just stop the
        // onboarding redirect from owning it; the 24h native staging expiry or
        // an explicit later review/discard will clean it up safely.
        await Promise.all([clearIosHistoryHandoff(), clearIosHistoryReturnOrigin()]);
      });

      const onboardingFocus = state.onboardingProfile?.focus ?? null;
      const onboardingTracking = state.onboardingProfile?.tracking ?? null;
      // Same here: preserve the answers rather than reconstructing the profile.
      setOnboardingProfile(
        onboardingProfileAtStage(state.onboardingProfile, 'complete', Date.now()),
      );
      const outcome = await completeIosMessageOnboardingAttempt({
        retryRequired: finishRetryRequired,
        ensureDurable,
        markFinished: async () => {
          await updateProgress({ type: 'onboarding-finished' });
        },
        markStarted: async () => {
          await updateProgress({ type: 'onboarding-started' });
        },
        setOnboarded,
      });
      if (outcome === 'retry-required') {
        if (screenActive.current) setFinishRetryRequired(true);
        throw new Error('ios_message_onboarding_manual_finish_failed');
      }
      if (screenActive.current) setFinishRetryRequired(false);
      trackGrowthEvent('onboarding_completed', {
        focus: onboardingFocus,
        tracking: onboardingTracking,
        outcome: 'manual',
        placement: GROWTH_PLACEMENTS.onboarding,
      });
      exitToRoot(finishDestination());
    }, t('iosMessageFinishFailed'));
  }, [
    busy,
    ensureDurable,
    exitToRoot,
    finishDestination,
    finishRetryRequired,
    fromOnboarding,
    runOperation,
    send,
    setCaptureOptOut,
    setOnboarded,
    setOnboardingProfile,
    state.onboardingProfile,
    updateProgress,
  ]);

  const leave = useCallback(async () => {
    if (busy || finishRetryRequired) return;
    await runOperation(async () => {
      if (fromOnboarding) {
        await updateProgress({ type: 'onboarding-return-cleared' });
        // Do not walk back through every Shortcut/iCloud handoff that happened
        // during setup. Return to the root once and let the onboarding gate
        // show the previous product step exactly once.
        exitToRoot('/');
        return;
      }
      if (router.canGoBack()) {
        router.back();
        return;
      }
      router.replace('/');
    });
  }, [busy, exitToRoot, finishRetryRequired, fromOnboarding, router, runOperation, updateProgress]);

  const failedMessageCheck = messageMode && (setup.failure === 'shortcut-run' || localError === t('iosLocalShortcutRunFailed'));
  // iOS 27 one-switch on an iPhone that has not been handed that Shortcut:
  // saved progress or proof from an older Shortcut cannot skip adding it, or
  // the test would run a Shortcut this iPhone does not have.
  const oneSwitchNeedsAdd = messageMode && rawSetup.oneSwitch === true && rawSetup.oneSwitchInstalled !== true;
  const futureStep = oneSwitchNeedsAdd ? 'add-shortcut' : failedMessageCheck ? 'prove-shortcut' : setup.failure === 'shortcut-install' &&
    !futureProgress.futureShortcutConfirmed
    ? 'add-shortcut'
    : resolveIosFutureSetupStep(futureProgress, setup.readiness, messageMode ? setup.shortcutVersion : undefined);
  // Back from adding the Shortcut, the test runs by itself. It says nothing
  // for the owner: a test that passes is what marks the Shortcut added (the
  // effect above), and one that fails leaves no claim behind.
  autoCheckAction.current = messageMode && !messageAccessPaused && futureStep === 'confirm-shortcut' && setup.shortcutVersion === 3
    ? checkFutureShortcut : null;
  // One question picks the capture setup, so nobody weighs "Apple Pay or
  // Shortcut" themselves. Asked only where there is more than one setup to
  // pick from and nothing has been started.
  // Bank-app notifications are offered from Settings only, as before: that
  // setup has not been proved on a device, so first run sends that answer to
  // Apple Pay and says the bank app can be added later.
  const notificationRouteOffered = notificationRouteAvailable && !fromOnboarding;
  // Someone who already has one way working is adding another, not starting.
  const anySourceConfirmed = progress.futureAutomationConfirmed ||
    Object.values(progress.parkedSources ?? {}).some((parked) => parked?.automationConfirmed === true);
  const askRoute = messageMode && futureStep === 'add-shortcut' && !routeChosen && !failedMessageCheck &&
    !futureProgress.futureShortcutConfirmed && !anySourceConfirmed && !legacyUpgrade &&
    setup.supported && setup.failure !== 'load' && (offersApplePay || notificationRouteOffered);
  const routeFor = (answer: IosBankAlertAnswer) => iosCaptureRouteForAnswer(answer,
    { applePay: offersApplePay, notification: notificationRouteOffered });
  const chooseRoute = (answer: IosBankAlertAnswer) => {
    const route = routeFor(answer);
    if (route === 'message') setRouteChosen(true);
    else if (route === 'notification') openNotificationSetup();
    else if (route === 'apple-pay') openApplePaySetup();
    else openStatementImport();
  };
  const error = localError
    ?? (progressRefreshFailed ? t('iosSetupProgressReadFailed') : null)
    ?? (activeSection === 'history' && historyRefreshFailed ? t('iosHistoryRefreshFailed') : null)
    // One-switch has no "Add Shortcut" button of Wafra's own to point at.
    ?? (setup.failure === 'shortcut-install' && rawSetup.oneSwitch === true ? shortcutCopy.oneSwitchInstallFailed
      : setup.failure ? failureCopy(setup.failure) : null);
  const shortcutCheckFailed = activeSection === 'future' && failedMessageCheck;
  const automationOpenFailed = messageMode && setup.failure === 'automation-open';
  const shortcutName = setup.shortcutName ?? IOS_LOCAL_CAPTURE_SHORTCUT_NAME;
  const historyConfirmed = progress.historyShortcutConfirmed || historySetup.installed;
  const historyRunning = historySetup.handoffStartedAt !== null;
  const historyComplete = progress.historyStatus === 'complete';
  const historyDeferred = progress.historyStatus === 'skipped' && progress.historySkippedForNow === true;
  const openExistingAutomation = () => void runOperation(() => send({ type: 'open-automation', existing: true }));
  const showingAutomation = futureStep === 'create-automation' || (futureStep === 'ready' && showAutomationGuide);
  // Each visit to the automation walkthrough starts at its first screen.
  useEffect(() => {
    if (!showingAutomation && !setup.loading && progressLoaded) {
      setGuideScreen(0);
      setAllStepsVisible(false);
    }
  }, [progressLoaded, setGuideScreen, setup.loading, showingAutomation]);

  const openHelp = () => {
    autoCheck.current = null;
    setPrivacyExpanded(false);
    setDetailsVisible(true);
  };

  const primaryAction = (): { label: StringKey; onPress(): void; disabled?: boolean } => {
    if (setupComplete && !showAutomationGuide) {
      return { label: fromOnboarding ? 'iosMessageContinue' : 'iosMessageDone', onPress: finish };
    }
    if (activeSection === 'history') {
      if (historyComplete) return { label: 'iosMessageNextFuture', onPress: () => selectSection('future') };
      if (pagedEnabled) return { label: 'historyStartAction', onPress: () => router.push({ pathname: '/ios-paging-beta', params: { origin: historyReturnOrigin } }) };
      if (!historySupported || !historyReady || !historyInstallUrl) {
        return { label: 'iosMessageLearnMore', onPress: openHelp };
      }
      if (historyRunning) return { label: 'historyContinueAction', onPress: () => openHistoryRun(false) };
      if (historyConfirmed) return { label: 'historyStartAction', onPress: () => openHistoryRun(true) };
      if (progress.historyStatus === 'in-progress') {
        return { label: 'iosMessageHistoryStartAfterAdding', onPress: () => openHistoryRun(true, true) };
      }
      return { label: 'historyAddAction', onPress: openHistoryInstall };
    }
    if (!setup.supported || setup.failure === 'load') {
      return { label: 'iosMessageLearnMore', onPress: openHelp };
    }
    if (applePayMode && !futureConfigured) return { label: 'iosMessageLearnMore', onPress: openApplePaySetup };
    if (notificationMode && !futureConfigured) return { label: 'iosNotificationSetupAction', onPress: openNotificationSetup };
    if (futureStep === 'add-shortcut') {
      return { label: 'iosLocalInstallShortcut', onPress: installFutureShortcut, disabled: !setup.shortcutAvailable };
    }
    if (futureStep === 'confirm-shortcut') return { label: 'iosLocalAlreadyAdded', onPress: confirmFutureShortcut };
    if (futureStep === 'prove-shortcut') return { label: 'iosMessageRunPermissionCheck', onPress: checkFutureShortcut };
    if (futureStep === 'ready' && !showAutomationGuide) {
      return { label: fromOnboarding ? 'iosMessageContinue' : 'iosMessageDone', onPress: finish };
    }
    return { label: 'iosLocalOpenAutomation', onPress: openAutomation };
  };
  const action = primaryAction();
  // Finish is offered as soon as new-alert capture is set up.
  const showFooterAction = !showAutomationGuide && setupComplete;
  const helpActions: { label: string; onPress(): void }[] = [];
  if (activeSection === 'future') {
    if (applePayMode) {
      helpActions.push({ label: applePayLabel, onPress: openApplePaySetup });
    } else if (notificationMode) {
      helpActions.push({ label: t('iosNotificationSetupAction'), onPress: openNotificationSetup });
    } else if (setup.supported && setup.shortcutAvailable && !askRoute && !messageAccessPaused) {
      // Nothing to reinstall or test while the route is still being chosen,
      // and nothing to test before the one-switch Shortcut has been added.
      helpActions.push({ label: t('iosMessageAddAgain'), onPress: installFutureShortcut });
      if (!oneSwitchNeedsAdd) helpActions.push({ label: t('iosMessageRunPermissionCheck'), onPress: checkFutureShortcut });
    }
    if (messageMode && futureStep === 'ready') {
      helpActions.push({ label: t('iosMessageReviewAutomation'), onPress: () => setShowAutomationGuide(true) });
    }
  } else if (pagedEnabled) {
    helpActions.push({ label: pagingCopy.title, onPress: () => {
      setDetailsVisible(false);
      router.push({ pathname: '/ios-paging-beta', params: { origin: historyReturnOrigin } });
    } });
  } else if (historyRunning) {
    helpActions.push({ label: t('iosMessageResetHistory'), onPress: () => {
      resetHistoryAttempt.current = historySetup.handoffStartedAt;
      setResetHistoryVisible(true);
    } });
  } else if (historyReady && historyInstallUrl) {
    helpActions.push({ label: t('iosMessageAddAgain'), onPress: openHistoryInstall });
    if (historyComplete) {
      helpActions.push({ label: t('iosMessageImportAgain'), onPress: () => openHistoryRun(true) });
    }
  }

  const onboardingPresentation = fromOnboarding || progress.returnToOnboarding;
  const stage = iosCaptureGuideStage(futureStep);
  const guideShown = Math.min(guideScreen, shortcutCopy.guide.length - 1);
  const guide = shortcutCopy.guide[guideShown];
  const fillShortcut = (value: string) => value.replace('{shortcut}', shortcutName);
  // iOS 27: the bundled Shortcut carries its own Message automation. Setup is
  // one visit to Shortcuts and one switch, so it has no three-step counter.
  const oneSwitch = messageMode && rawSetup.oneSwitch === true;
  const linkRoute = oneSwitch && rawSetup.oneSwitchFromFile !== true && setup.shortcutAvailable;
  const galleryRecovery = linkRoute ? (
    <View testID="ios-gallery-recovery" style={styles.actions}>
      <ThemedText type="small" style={{ color: band.textSecondary }}>{shortcutCopy.gallery}</ThemedText>
      <EButton palette={band} label={shortcutCopy.oneSwitchUseFile} variant="quiet"
        onPress={installFutureShortcutFromFile} disabled={busy} />
    </View>
  ) : null;
  const stepLabels = [shortcutCopy.stepAdd, shortcutCopy.stepTest, shortcutCopy.stepAutomate];
  const routeOptions: { answer: IosBankAlertAnswer; label: string; body: string }[] = [
    { answer: 'sms', label: shortcutCopy.routeSms, body: shortcutCopy.routeSmsBody },
    { answer: 'notifications', label: shortcutCopy.routeApp,
      // The question is only asked when this answer has an automatic route,
      // so it is the bank-app automation or Apple Pay taps, never statements.
      body: routeFor('notifications') === 'notification' ? shortcutCopy.routeAppNotificationBody
        : notificationRouteAvailable ? shortcutCopy.routeAppLaterBody : shortcutCopy.routeAppApplePayBody },
    { answer: 'unsure', label: shortcutCopy.routeNone,
      body: routeFor('unsure') === 'apple-pay' ? shortcutCopy.routeNoneApplePayBody : shortcutCopy.routeNoneMessageBody },
  ];
  const historyMode = historyVisible && activeSection === 'history';
  const firstAlertSeen = setup.readiness === 'first-alert-captured';
  const guideVisible = !historyMode && progressLoaded && !setup.loading;
  const showStepProgress = guideVisible && messageMode && setup.supported && setup.failure !== 'load' &&
    !messageAccessPaused && !legacyUpgrade && !automationRelink && stage !== 'done' && !askRoute && !oneSwitch;
  const nextGuideScreen = () => setGuideScreen((value) => Math.min(value + 1, shortcutCopy.guide.length - 1));
  const previousGuideScreen = () => setGuideScreen((value) => Math.max(value - 1, 0));
  return (
    <View testID={onboardingPresentation ? 'onboarding-setup-shell' : 'settings-setup-shell'} style={{ flex: 1 }}>
    <BandScaffold band="flow" testID="ios-setup"
      nav={{ back: () => { if (!busy && !finishRetryRequired) void leave(); }, backDisabled: busy || finishRetryRequired,
        trailing: <EButton palette={band} color={{ fill: band.tile, text: band.onBand }}
          label={t('iosMessageLearnMore')} onPress={openHelp} disabled={busy}
          style={{ minHeight: 44, paddingVertical: 8, paddingHorizontal: 12 }} /> }}
      bandContent={<View style={styles.bandContent}>
        <ThemedText accessibilityRole="header" style={[styles.bandTitle, { color: band.onBand }]}>
          {historyMode ? t('iosPastSmsTitle') : shortcutCopy.liveTitle}
        </ThemedText>
        {historyMode && <ThemedText style={{ color: band.onBandSecondary }}>{t('iosPastSmsDetail')}</ThemedText>}
        {guideVisible && messageMode && !messageAccessPaused && setup.supported && setup.failure !== 'load' &&
          (futureStep === 'ready' || (!askRoute && !oneSwitch)) && <ThemedText accessibilityLiveRegion="polite" type="small" style={{ color: band.onBandSecondary }}>
          {futureStep === 'ready' ? futureReadyLabel
            : shortcutCopy.stepOf.replace('{step}', String(typeof stage === 'number' ? stage : 3)).replace('{total}', '3')}
        </ThemedText>}
      </View>}
      contentStyle={styles.content}
      scrollProps={{ showsVerticalScrollIndicator: false }}
      footer={showFooterAction ? (
        <View style={largeText ? styles.footerLargeText : undefined}>
          <EButton palette={band} label={t(action.label)} onPress={action.onPress}
            disabled={busy || setup.loading || !progressLoaded || action.disabled} />
        </View>
      ) : fromOnboarding && progressLoaded ? (
        <View style={largeText ? styles.footerLargeText : undefined}>
          <EButton palette={band} label={t('iosMessageContinueManual')} variant="quiet"
            onPress={continueWithoutAutomaticCapture} disabled={busy} />
        </View>
      ) : undefined}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: !fromOnboarding && !busy && !finishRetryRequired }} />
      {progressLoaded && !setup.loading && (historyMode
        ? rawSetup.bundledHistorySupported === true && <IosSetupVideoCard kind="history" language={language} compact disabled={busy} />
        // The recording builds the Wallet automation by hand; an iPhone that
        // can use the one-switch Apple Pay Shortcut is not sent through it.
        : applePayMode && rawSetup.bundledApplePaySupported === true && rawSetup.applePayOneSwitchCapable !== true
          ? <IosSetupVideoCard kind="apple-pay" language={language} compact disabled={busy} />
          : null)}
          {!progressLoaded || setup.loading ? (
            <ThemedText type="meta" style={{ color: band.textSecondary }}>{t('stillLoading')}</ThemedText>
          ) : historyMode ? (
            <View testID="ios-message-setup-checklist" style={styles.checklist}>
              <ChecklistRow palette={band}
                title={t('iosMessagePastTitle')}
                detail={historyComplete ? t('iosMessageHistoryDone')
                  : historyDeferred ? t('iosMessageHistoryDeferred') : undefined}
                status={progress.historyStatus}
                statusLabel={historyDeferred ? shortcutCopy.statusSkipped : undefined}
                expanded
                onPress={() => selectSection('history')}>
                {historyDeferred ? (
                  <>
                    <ThemedText type="small" style={{ color: band.textSecondary }}>{t('iosMessageHistoryDeferredHelp')}</ThemedText>
                    <EButton palette={band} label={t('iosMessageResumeHistory')} variant="quiet" onPress={resumeHistory} disabled={busy} />
                  </>
                ) : pagedEnabled ? (
                  <>
                    <ThemedText type="small" style={{ color: band.textSecondary }}>{pagingCopy.intro}</ThemedText>
                    {pagedProgress ? (
                      <View testID="ios-setup-paged-progress" accessibilityLiveRegion="polite" style={styles.progress}>
                        <ThemedText type="smallBold" style={{ color: band.text }}>
                          {`${pagedProgress.checked.toLocaleString()} · ${pagingCopy.counts}`}
                        </ThemedText>
                        <ThemedText type="meta" style={{ color: band.textSecondary }}>
                          {`${pagedProgress.accepted.toLocaleString()} ${pagingCopy.accepted} · ${pagedProgress.skipped.toLocaleString()} ${pagingCopy.skipped}`}
                        </ThemedText>
                        <ThemedText type="meta" style={{ color: band.textSecondary }}>
                          {pagedProgress.status === 'complete' ? pagingCopy.completed : pagingCopy.paused}
                        </ThemedText>
                      </View>
                    ) : (
                      <ThemedText type="meta" style={{ color: band.textSecondary }}>
                        {historyRunning ? pagingCopy.paused : pagingCopy.runningHelp}
                      </ThemedText>
                    )}
                    <EButton palette={band}
                      label={pagedProgress?.status === 'complete' ? pagingCopy.review
                        : pagedProgress || historyRunning ? pagingCopy.resume : pagingCopy.start}
                      variant="quiet"
                      onPress={() => {
                        if (pagedProgress?.status === 'complete') {
                          router.push({ pathname: '/import-sms', params: { history: pagedProgress.sessionId } });
                          return;
                        }
                        router.push({ pathname: '/ios-paging-beta', params: { origin: historyReturnOrigin } });
                      }}
                      disabled={busy}

                    />
                  </>
                ) : !historySupported || !historyReady || !historyInstallUrl ? (
                  <ThemedText type="small" style={{ color: band.textSecondary }}>
                    {t(!historySupported ? 'historyRequiresIos26'
                      : !historyReady ? 'iosLocalUpdateRequired' : 'historyInstallUnavailable')}
                  </ThemedText>
                ) : !historyComplete ? (
                  <>
                    <ThemedText type="small" style={{ color: band.textSecondary }}>
                      {tf(historyRunning ? 'iosMessageHistoryRunningHelp'
                        : historyConfirmed ? 'iosMessageHistoryStartHelp'
                          : progress.historyStatus === 'in-progress' ? 'iosMessageHistoryReturnHelp' : 'iosMessageHistoryInstallHelp',
                      { shortcut: IOS_HISTORY_SHORTCUT_NAME })}
                    </ThemedText>
                    <ThemedText type="meta" style={{ color: band.textSecondary }}>
                      {!historyRunning && !historyConfirmed
                        ? t('iosMessageHistoryStartHelp') : journeyCopy.historyRequest}
                    </ThemedText>
                    {!historyRunning && (
                      // One hint line, not a third and fourth grey paragraph
                      // above the button; both facts read as one instruction.
                      <ThemedText type="meta" style={[styles.hints, { color: band.textSecondary }]}>
                        {`${t('iosMessageHistoryKeepOpen')} · ${t('iosMessagePastTiming')}`}
                      </ThemedText>
                    )}
                    <EButton palette={band}
                      label={t(historyRunning ? 'historyContinueAction'
                        : historyConfirmed ? 'historyStartAction'
                          : progress.historyStatus === 'in-progress'
                            ? 'iosMessageHistoryStartAfterAdding' : 'historyAddAction')}
                      onPress={historyRunning ? () => openHistoryRun(false)
                        : historyConfirmed ? () => openHistoryRun(true)
                          : progress.historyStatus === 'in-progress'
                            ? () => openHistoryRun(true, true) : openHistoryInstall}
                      disabled={busy}

                    />
                  </>
                ) : null}
                {!historyComplete && !historyDeferred && (
                  <>
                    {!futureConfigured && <EButton palette={band} label={t('iosMessageNextFuture')} variant="quiet"
                      onPress={() => selectSection('future')} disabled={busy} />}
                    <EButton palette={band} label={t('iosMessageSkipHistory')} variant="quiet"
                      onPress={confirmSkipHistory} disabled={busy || !futureConfigured} />
                  </>
                )}
                {historyComplete && !futureConfigured && <EButton palette={band} label={t('iosMessageNextFuture')} variant="quiet"
                  onPress={() => selectSection('future')} disabled={busy} />}
              </ChecklistRow>
            </View>
          ) : (
            <View testID="ios-message-setup-guide" style={styles.guide}>
              {showStepProgress && (
                <StepProgress current={typeof stage === 'number' ? stage : 4} palette={band} labels={stepLabels} template={shortcutCopy.stepOf} />
              )}
              {applePayMode ? (
                <SetupStep palette={band} badge="1" title={applePayLabel} body={applePaySummary}
                  result={futureConfigured ? { tone: 'pass', title: journeyCopy.applePayWaiting } : null}>
                  <EButton palette={band} label={futureConfigured ? applePayReviewLabel : applePayLabel}
                    variant={futureConfigured ? 'secondary' : undefined} onPress={openApplePaySetup} disabled={busy} />
                  <EButton palette={band} label={t('iosNotificationChooseSms')} variant="quiet" onPress={chooseMessageCapture} disabled={busy} />
                </SetupStep>
              ) : notificationMode ? (
                <SetupStep palette={band} badge="1" title={t('iosNotificationSetupAction')} body={t('iosNotificationSetupSummary')}
                  result={futureConfigured ? { tone: 'pass', title: journeyCopy.waiting } : null}>
                  <EButton palette={band} label={t('iosNotificationSetupAction')} onPress={openNotificationSetup} disabled={busy} />
                  <EButton palette={band} label={t('iosNotificationChooseSms')} variant="quiet" onPress={chooseMessageCapture} disabled={busy} />
                </SetupStep>
              ) : !setup.supported ? (
                <View testID="ios-capture-unsupported" style={styles.actions}>
                  <SetupResult palette={band} tone="info" title={t('iosLocalUnsupported')} body={t('iosLocalUnsupportedBody')} />
                  <EButton palette={band} label={t('iosLocalUnsupportedStatement')} onPress={openStatementImport} disabled={busy} />
                  <EButton palette={band} label={t('iosLocalUnsupportedPaste')} variant="secondary" onPress={openPasteImport}
                    disabled={busy} />
                </View>
              ) : setup.failure === 'load' ? (
                <SetupResult palette={band} tone="fail" title={t('iosLocalUpdateRequired')} />
              ) : messageAccessPaused ? (
                <View testID="ios-message-access-paused" style={styles.actions}>
                  <SetupResult palette={band} tone="info" title={shortcutCopy.accessTitle}
                    body={fromOnboarding ? shortcutCopy.accessBody : shortcutCopy.accessSettings} />
                  {!fromOnboarding && <EButton palette={band} label={shortcutCopy.accessOpen}
                    onPress={() => router.push('/pro')} disabled={busy} />}
                  <EButton palette={band} label={shortcutCopy.accessRetry} variant={fromOnboarding ? 'primary' : 'secondary'}
                    onPress={() => void runOperation(() => send({ type: 'refresh-status' }))} busy={busy} />
                </View>
              ) : legacyUpgrade && !showAutomationGuide ? (
                <SetupStep palette={band} testID="ios-capture-upgrade" badge="1" title={shortcutCopy.upgradeTitle}
                  body={shortcutCopy.upgradeBody} result={{ tone: 'pass', title: shortcutCopy.upgradeDetail }}>
                  <EButton palette={band} label={shortcutCopy.upgradeAction} onPress={installFutureShortcut}
                    disabled={busy || !setup.shortcutAvailable} />
                </SetupStep>
              ) : showingAutomation && oneSwitch ? (
                // One screen: the automation already exists inside the
                // Shortcut, and the add step said to turn it on in the same
                // visit. So this asks, and "show me" opens that Shortcut at
                // its switch for anyone who has not done it yet.
                <SetupStep palette={band} testID="ios-one-switch-step" badge="2"
                  title={automationRelink ? shortcutCopy.oneSwitchRelinkTitle : shortcutCopy.oneSwitchTitle}
                  body={fillShortcut(shortcutCopy.oneSwitchBody)}
                  result={automationOpenFailed ? { tone: 'fail', title: shortcutCopy.automationOpenFailed,
                    body: shortcutCopy.automationOpenManually }
                    : setup.failure ? null : { tone: 'pass', title: shortcutCopy.oneSwitchReadyResult }}>
                  <EButton palette={band} label={shortcutCopy.oneSwitchConfirm} onPress={confirmAutomation} disabled={busy} />
                  <EButton palette={band} label={shortcutCopy.oneSwitchOpen} variant="secondary" onPress={openAutomation}
                    disabled={busy} />
                </SetupStep>
              ) : showingAutomation && automationRelink ? (
                <>
                  {setup.shortcutVersion === 3 && <IosSetupVideoCard kind="capture" language={language} compact disabled={busy} />}
                  <SetupStep palette={band} badge="3" title={shortcutCopy.relinkTitle}
                    body={shortcutCopy.relinkBody.replace('{shortcut}', shortcutName)}
                    result={automationOpenFailed ? { tone: 'fail', title: shortcutCopy.automationOpenFailed,
                      body: shortcutCopy.automationOpenManually } : null}>
                    <EButton palette={band} label={shortcutCopy.editExisting} onPress={openExistingAutomation} disabled={busy} />
                    <EButton palette={band} label={shortcutCopy.relinkConfirm} variant="secondary" onPress={confirmAutomation}
                      disabled={busy} />
                  </SetupStep>
                </>
              ) : showingAutomation ? (
                <>
                  {/* The recording shows the automation only, so it appears at
                      this step: after the shortcut is added and tested. Where
                      it can, it floats over Shortcuts once they are opened. */}
                  {setup.shortcutVersion === 3 && <IosCaptureGuide kind="capture" language={language} disabled={busy}
                    floats={guideFloats} handle={floatingGuide} caption={shortcutCopy.floatingGuideCaption}
                    accessibilityLabel={shortcutCopy.floatingGuideLabel} />}
                  <SetupStep palette={band} testID="ios-automation-guide-step" badge={`3.${guideShown + 1}`}
                    badgeLabel={shortcutCopy.screenOf.replace('{screen}', String(guideShown + 1))
                      .replace('{total}', String(shortcutCopy.guide.length))}
                    title={guide.title}
                    body={fillShortcut(guide.body)} chips={guide.chips.map(fillShortcut)}
                    chipsPrefix={shortcutCopy.inShortcuts}
                    result={automationOpenFailed ? { tone: 'fail', title: shortcutCopy.automationOpenFailed,
                      body: shortcutCopy.automationOpenManually } : null}>
                    {allStepsVisible && guideShown < shortcutCopy.guide.length - 1 && (
                      <EButton palette={band} label={t('iosLocalAutomationAdded')} variant="secondary"
                        onPress={confirmAutomation} disabled={busy} />
                    )}
                    {automationOpenFailed && <EButton palette={band} label={shortcutCopy.automationOpenRetry}
                      onPress={openAutomationWithGuide} disabled={busy} />}
                    {guideShown === 0 ? (
                      <>
                        {/* Opening Shortcuts is the next step; the confirmation comes last. */}
                        {!automationOpenFailed && <EButton palette={band} label={t('iosLocalOpenAutomation')}
                          onPress={openAutomationWithGuide} disabled={busy} />}
                        <EButton palette={band} label={shortcutCopy.next} variant="quiet" onPress={nextGuideScreen} disabled={busy} />
                      </>
                    ) : guideShown < shortcutCopy.guide.length - 1 ? (
                      <>
                        <EButton palette={band} label={shortcutCopy.next} onPress={nextGuideScreen} disabled={busy} />
                        <EButton palette={band} label={shortcutCopy.previous} variant="quiet" onPress={previousGuideScreen} disabled={busy} />
                      </>
                    ) : (
                      <>
                        <EButton palette={band} label={t('iosLocalAutomationAdded')} onPress={confirmAutomation} disabled={busy} />
                        <EButton palette={band} label={shortcutCopy.previous} variant="quiet" onPress={previousGuideScreen} disabled={busy} />
                      </>
                    )}
                  </SetupStep>
                  <EButton palette={band} label={allStepsVisible ? t('close') : shortcutCopy.allSteps} variant="quiet"
                    onPress={() => setAllStepsVisible((value) => !value)} disabled={busy} />
                  {allStepsVisible && (
                    <View testID="ios-automation-all-steps" style={styles.allSteps}>
                      <AutomationGuide shortcutName={shortcutName} />
                      <ThemedText type="meta" style={{ color: band.textSecondary }}>{shortcutCopy.existing}</ThemedText>
                      <EButton palette={band} label={shortcutCopy.editExisting} variant="quiet" onPress={openExistingAutomation}
                        disabled={busy} />
                    </View>
                  )}
                </>
              ) : futureStep === 'prove-shortcut' ? (
                <SetupStep palette={band} testID="ios-shortcut-check-step" badge="2" title={shortcutCopy.check}
                  body={shortcutCheckFailed ? undefined : shortcutCopy.checkBody}
                  result={shortcutCheckFailed && shortcutNotFound && oneSwitch
                    ? { tone: 'fail', title: shortcutCopy.oneSwitchNotFound.replace('{shortcut}', shortcutName),
                      body: shortcutCopy.oneSwitchNotFoundBody }
                    : shortcutCheckFailed && shortcutNotFound
                    ? { tone: 'fail', title: shortcutCopy.notFound.replace('{shortcut}', shortcutName),
                      body: shortcutCopy.notFoundBody.split('{shortcut}').join(shortcutName) }
                    : shortcutCheckFailed
                    ? { tone: 'fail', title: shortcutCopy.failed, body: shortcutCopy.repairBody }
                    : checkStopped ? { tone: 'info', title: shortcutCopy.stopped } : null}>
                  {shortcutCheckFailed && shortcutNotFound && oneSwitch ? (
                    // One-switch: "not found" usually means it was never
                    // added, so adding it is the first action, not deleting copies.
                    <View testID="ios-shortcut-check-not-found" style={styles.actions}>
                      <EButton palette={band} label={shortcutCopy.oneSwitchAddAgain} onPress={installFutureShortcut}
                        disabled={busy || !setup.shortcutAvailable} />
                      <EButton palette={band} label={shortcutCopy.retry} variant="secondary" onPress={checkFutureShortcut} disabled={busy} />
                      {galleryRecovery}
                    </View>
                  ) : shortcutCheckFailed && shortcutNotFound ? (
                    <View testID="ios-shortcut-check-not-found" style={styles.actions}>
                      <EButton palette={band} label={shortcutCopy.openShortcuts}
                        onPress={() => { void Linking.openURL('shortcuts://').catch(() => undefined); }} disabled={busy} />
                      <EButton palette={band} label={shortcutCopy.retry} variant="secondary" onPress={checkFutureShortcut} disabled={busy} />
                      <EButton palette={band} label={shortcutCopy.repair} variant="quiet" onPress={installFutureShortcut}
                        disabled={busy || !setup.shortcutAvailable} />
                    </View>
                  ) : shortcutCheckFailed ? (
                    <View testID="ios-shortcut-check-recovery" style={styles.actions}>
                      <EButton palette={band} label={shortcutCopy.retry} onPress={checkFutureShortcut} disabled={busy} />
                      <EButton palette={band} label={shortcutCopy.repair} variant="secondary" onPress={installFutureShortcut}
                        disabled={busy || !setup.shortcutAvailable} />
                      {galleryRecovery}
                    </View>
                  ) : (
                    <EButton palette={band} label={t('iosMessageRunPermissionCheck')} onPress={checkFutureShortcut} disabled={busy} />
                  )}
                </SetupStep>
              ) : askRoute ? (
                <SetupStep palette={band} testID="ios-capture-route" badge={shortcutCopy.routeBadge}
                  badgeLabel={shortcutCopy.routeBadgeLabel} title={shortcutCopy.routeTitle} body={shortcutCopy.routeBody}>
                  {routeOptions.map((option) => (
                    <RouteOption key={option.answer} palette={band} testID={`ios-capture-route-${option.answer}`}
                      title={option.label} body={option.body} onPress={() => chooseRoute(option.answer)} disabled={busy} />
                  ))}
                </SetupStep>
              ) : futureStep === 'add-shortcut' ? (
                <SetupStep palette={band} testID="ios-add-shortcut-step" badge="1"
                  title={oneSwitch && setup.shortcutAvailable ? shortcutCopy.oneSwitchAddTitle : shortcutCopy.add}
                  body={!setup.shortcutAvailable ? tf('iosLocalShortcutUnavailable', { shortcut: shortcutName })
                    : oneSwitch ? shortcutCopy.oneSwitchAddBody
                      : setup.shortcutVersion === 3 ? shortcutCopy.bundled
                        : tf('iosMessageFutureInstallHelp', { shortcut: shortcutName })}
                  chips={setup.shortcutAvailable && !oneSwitch && setup.shortcutVersion === 3 ? shortcutCopy.bundledChips : undefined}>
                  {!oneSwitch && setup.shortcutAvailable && setup.shortcutVersion === 3 && (
                    <ThemedText type="small" style={{ color: band.textSecondary }}>{shortcutCopy.oneSwitchAddBody}</ThemedText>
                  )}
                  {oneSwitch && setup.shortcutAvailable && (
                    // Everything done in Shortcuts, in order, so one visit
                    // adds the Shortcut and turns its automation on.
                    <View testID="ios-one-switch-add-steps" style={styles.addSteps}>
                      {(rawSetup.oneSwitchFromFile === true ? shortcutCopy.oneSwitchAddFileSteps : shortcutCopy.oneSwitchAddSteps).map((line, index) => (
                        <View key={line} style={styles.addStepRow} accessible accessibilityLabel={`${index + 1}. ${line}`}>
                          <ThemedText type="smallBold" style={[styles.addStepNumber, { color: band.textSecondary }]} tabular>{String(index + 1)}</ThemedText>
                          <ThemedText type="small" style={[styles.addStepText, { color: band.text }]}>{line}</ThemedText>
                        </View>
                      ))}
                      {/* Set apart from the list so it is not read as a fifth step. */}
                      <ThemedText type="meta" style={[styles.addStepsNote, { color: band.textSecondary }]}>{shortcutCopy.oneSwitchAddNote}</ThemedText>
                    </View>
                  )}
                  {setup.shortcutAvailable && setup.shortcutVersion === 3 && (
                    <ThemedText testID="ios-return-for-check" type="smallBold" style={{ color: band.text }}>
                      {shortcutCopy.returnForCheck}
                    </ThemedText>
                  )}
                  {/* Apple's own button is "Add Shortcut"; this one opens Apple's
                      share of the Shortcut, or hands the bundled file over. */}
                  <EButton palette={band}
                    label={!(oneSwitch && setup.shortcutAvailable) ? t('iosLocalInstallShortcut')
                      : rawSetup.oneSwitchFromFile === true ? shortcutCopy.oneSwitchAddFileAction : shortcutCopy.oneSwitchAddAction}
                    onPress={installFutureShortcut} disabled={busy || !setup.shortcutAvailable} />
                  {linkRoute && (
                    <EButton palette={band} label={shortcutCopy.oneSwitchUseFile} variant="quiet" testID="ios-one-switch-use-file"
                      onPress={installFutureShortcutFromFile} disabled={busy} />
                  )}
                </SetupStep>
              ) : futureStep === 'confirm-shortcut' ? (
                <SetupStep palette={band} testID="ios-confirm-shortcut-step" badge="1" title={shortcutCopy.confirmTitle}
                  body={setup.shortcutVersion === 3 ? shortcutCopy.confirmBody
                    : tf('iosMessageFutureReturnHelp', { shortcut: shortcutName })}>
                  <EButton palette={band} label={setup.shortcutVersion === 3 ? shortcutCopy.addedCheck : t('iosLocalAlreadyAdded')}
                    onPress={confirmFutureShortcut} disabled={busy} />
                  <EButton palette={band} label={t('iosMessageAddAgain')} variant="quiet"
                    onPress={installFutureShortcut} disabled={busy || !setup.shortcutAvailable} />
                  {/* The link may have opened a page instead of Shortcuts (no connection, cancelled). */}
                  {galleryRecovery}
                </SetupStep>
              ) : futureStep === 'ready' ? (
                <SetupStep palette={band} testID="ios-capture-ready" badge="✓" title={shortcutCopy.doneTitle}
                  body={firstAlertSeen || automationVerified ? shortcutCopy.doneVerifiedBody : shortcutCopy.doneBody}
                  result={{
                    tone: 'pass',
                    title: firstAlertSeen ? futureReadyLabel
                      : automationVerified ? shortcutCopy.verifiedAutomation
                        : oneSwitch ? shortcutCopy.oneSwitchReadyResult : shortcutCopy.testPassed,
                    body: firstAlertSeen || automationVerified ? undefined
                      : oneSwitch ? shortcutCopy.oneSwitchReadyBody : shortcutCopy.waitingAutomation,
                  }}>
                  <ThemedText testID="ios-capture-catches" type="small" style={{ color: band.text }}>
                    {shortcutCopy.catchesBody}
                  </ThemedText>
                  {/* Apple shows this banner for every Message automation and
                      offers no switch for it; say so before it surprises. */}
                  <ThemedText testID="ios-capture-banner-note" type="meta" style={{ color: band.textSecondary }}>
                    {shortcutCopy.bannerNote}
                  </ThemedText>
                  {!firstAlertSeen && !automationVerified && (
                    <EButton palette={band} label={oneSwitch ? shortcutCopy.oneSwitchOpen : shortcutCopy.checkAutomation}
                      testID="ios-review-message-trigger" variant="quiet" onPress={openExistingAutomation} disabled={busy} />
                  )}
                </SetupStep>
              ) : null}
              {checkStopped && !shortcutCheckFailed && futureStep !== 'prove-shortcut' && (
                <View accessibilityLiveRegion="polite">
                  <ThemedText testID="ios-shortcut-check-stopped" accessibilityRole="alert" type="smallBold" style={{ color: band.text }}>
                    {/* An automatic test can be stopped before "I added it" was ever tapped. */}
                    {futureStep === 'confirm-shortcut' ? shortcutCopy.stoppedBeforeAdded : shortcutCopy.stopped}
                  </ThemedText>
                </View>
              )}
            </View>
          )}
          {/* Apple Pay is an optional iOS27 onboarding path beside SMS.
              Notification setup keeps its existing Settings/recovery placement. */}
          {guideVisible && !askRoute && !messageAccessPaused &&
            ((offersApplePay && !applePayMode) ||
            (showNotificationOption && !notificationMode)) && (
            <View testID="ios-setup-other-sources" style={styles.otherWays}>
              <ThemedText type="smallBold" style={{ color: band.text }}>{shortcutCopy.otherWays}</ThemedText>
              <ThemedText testID="ios-setup-other-sources-body" type="meta" style={{ color: band.textSecondary }}>
                {/* Bank texts are ready: say who Apple Pay is for, and that both may stay on. */}
                {messageMode && futureStep === 'ready' && offersApplePay
                  ? shortcutCopy.otherWaysMixedBody : shortcutCopy.otherWaysBody}
              </ThemedText>
              {offersApplePay && !applePayMode && (
                <EButton palette={band} label={applePayLabel} variant="secondary" onPress={openApplePaySetup} disabled={busy} />
              )}
              {showNotificationOption && !notificationMode && (
                <EButton palette={band} label={t('iosNotificationSetupAction')} variant="secondary" onPress={openNotificationSetup}
                  disabled={busy} />
              )}
            </View>
          )}
          {error && !shortcutCheckFailed && !(automationOpenFailed && showingAutomation) && (
            <View accessibilityLiveRegion="polite">
              <View style={[styles.error, { backgroundColor: band.statusOverSoft, borderColor: band.statusOver }]}>
                <ThemedText type="small" style={{ color: band.text }} selectable>{error}</ThemedText>
                <EButton palette={band}
                  label={t('iosMessageRetrySetup')}
                  variant="quiet"
                  onPress={() => void runOperation(async () => {
                    // A failed first write must be retried before restoring
                    // the route; otherwise imported history loses its origin.
                    if (!setupInitialized.current) {
                      if (fromOnboarding) {
                        await updateProgress({ type: 'onboarding-started' });
                      }
                      if (requestedSection) {
                        await updateProgress({ type: 'active-section-changed', section: requestedSection });
                      }
                      setupInitialized.current = true;
                    }
                    await send({ type: 'refresh-status' });
                    await refreshSetup(true);
                  })}
                  disabled={busy}
                />
              </View>
            </View>
          )}
          {(shortcutsMissing || setup.failure === 'shortcuts-missing') && (
            <EButton palette={band}
              label={t('iosInstallShortcuts')}
              onPress={() => void runOperation(async () => {
                await send({ type: 'open-shortcuts-store' });
                setShortcutsMissing(false);
              })}
              disabled={busy}
            />
          )}
    </BandScaffold>
        <ConfirmSheet
          visible={skipHistoryVisible}
          onClose={() => setSkipHistoryVisible(false)}
          question={t(historyRunning ? 'iosMessageResetHistoryTitle' : 'iosMessageSkipHistoryTitle')}
          body={t(historyRunning ? 'iosMessageSkipStoppedHistoryBody' : 'iosMessageSkipHistoryBody')}
          confirmLabel={t('iosMessageSkipHistory')}
          onConfirm={skipHistory}
        />
        <ConfirmSheet
          visible={resetHistoryVisible}
          onClose={() => setResetHistoryVisible(false)}
          question={t('iosMessageResetHistoryTitle')}
          body={t('iosMessageResetHistoryBody')}
          confirmLabel={t('iosMessageResetHistory')}
          onConfirm={resetStoppedHistory}
        />
        <DetailsSheet
          language={language}
          source={shownSource}
          oneSwitchHelp={oneSwitch ? shortcutCopy.oneSwitchHelp : undefined}
          reinstallHelp={shortcutCopy.helpReinstall}
          visible={detailsVisible}
          onClose={() => setDetailsVisible(false)}
          section={activeSection}
          fromOnboarding={fromOnboarding}
          actions={helpActions}
          privacyExpanded={privacyExpanded}
          onTogglePrivacy={() => setPrivacyExpanded((value) => !value)}
        />
    </View>
  );
}

const styles = StyleSheet.create({
  addSteps: { gap: Spacing.two },
  addStepNumber: { minWidth: 16 },
  addStepsNote: { marginTop: Spacing.two },
  addStepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  addStepText: { flex: 1, flexShrink: 1 },
  bandContent: { gap: 12, paddingTop: 4, paddingBottom: 8 },
  bandTitle: { fontFamily: Fonts.sansSemi, fontSize: 36, lineHeight: 42, letterSpacing: -1.2 },
  content: { gap: 14 },
  checklist: { gap: Spacing.two },
  guide: { gap: Spacing.three },
  allSteps: { gap: Spacing.two },
  actions: { gap: Spacing.two },
  error: { gap: 12, padding: 16, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
  hints: { marginTop: Spacing.one },
  progress: { gap: Spacing.one },
  otherWays: { gap: Spacing.two, marginTop: Spacing.two },
  footerLargeText: { paddingBottom: Spacing.four },
});
