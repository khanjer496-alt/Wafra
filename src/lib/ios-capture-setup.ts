import { Linking, Platform } from 'react-native';
import { randomUUID } from 'expo-crypto';
import {
  IOS_ONE_SWITCH_CAPTURE_SHORTCUT_LINK,
  IOS_ONE_SWITCH_CAPTURE_SHORTCUT_NAME,
  IOS_ONE_SWITCH_LINK_FIRST,
  iosOneSwitchCaptureAvailable,
  iosOpenShortcutUrl,
  iosSavedMessageAutomationConfirmed,
  iosShortcutsCarryAutomations,
  iosSupportsApplePayAutomation,
  iosSupportsLiveCapture,
  markIosOneSwitchInstalled,
  readIosOneSwitchInstalled,
  resolveIosOneSwitchCapture,
} from './ios-setup-availability';

import type {
  WafraLiveCaptureNativeModule,
  WafraLiveCaptureStatus,
} from '../../modules/wafra-live-capture';
import {
  getIosCaptureNativeModule,
  subscribeIosCaptureStatusRefresh,
} from '@/lib/capture';
import {
  IOS_LOCAL_CAPTURE_SHORTCUT_URL,
  IOS_BUNDLED_CAPTURE_SHORTCUT_NAME,
  iosLocalCaptureTestUrl,
  isIosCaptureAttemptId,
  normalizeIosLocalCaptureShortcutUrl,
} from '@/lib/ios-local-capture-protocol';

import {
  isCaptureTimestamp,
  readIosCaptureHealth,
  type IosCaptureHealth,
} from './ios-capture-health';

export { iosSupportsApplePayAutomation } from './ios-setup-availability';

const SHORTCUTS_APP_STORE_URL =
  'https://apps.apple.com/app/shortcuts/id1462947752';

type IosSetupStage = 'shortcut' | 'automation';
export type IosSetupReadiness =
  | 'not-added'
  | 'shortcut-proven'
  | 'first-alert-captured';
export type IosSetupFailure =
  | 'load'
  | 'shortcut-install'
  | 'shortcut-run'
  | 'automation-open'
  | 'shortcuts-missing'
  | null;
type IosShortcutCallbackResult = 'success' | 'cancel' | 'error';
type IosFutureSetupStep =
  | 'add-shortcut'
  | 'confirm-shortcut'
  | 'create-automation'
  | 'prove-shortcut'
  | 'ready';

interface IosMessageAutomationTrigger {
  selectedSenderCount: unknown;
  messageContains: unknown;
}

interface IosMessageOnboardingCompletionInput {
  retryRequired: boolean;
  ensureDurable(): Promise<void>;
  markFinished(): Promise<void>;
  markStarted(): Promise<void>;
  setOnboarded(): void;
}

type IosMessageOnboardingCompletionResult = 'complete' | 'retry-required';

export interface IosSetupModel {
  loading: boolean;
  supported: boolean;
  shortcutAvailable: boolean;
  stage: IosSetupStage;
  readiness: IosSetupReadiness;
  opening: boolean;
  failure: IosSetupFailure;
  captureHealth: IosCaptureHealth | null;
  /** Separate proof: an SMS Shortcut check cannot prove notification input. */
  notificationReadiness?: IosSetupReadiness;
  notificationSupported?: boolean;
  applePayReadiness?: IosSetupReadiness;
  applePaySupported?: boolean;
  shortcutName?: string;
  shortcutVersion?: 3;
  /**
   * iOS 27: the bundled Shortcut carries its own Message automation, so setup
   * is "add it, turn its Automation switch on" instead of a hand-built
   * personal automation. Absent or false keeps the iOS 17-26 walkthrough.
   */
  oneSwitch?: boolean;
  /**
   * One-switch only: this iPhone has been handed that Shortcut. Until then
   * setup starts at "add", whatever an older Shortcut's saved progress says.
   */
  oneSwitchInstalled?: boolean;
  /**
   * One-switch only: the Shortcut is being handed over as the bundled file
   * through the share sheet (the owner asked for it, or Apple's link could not
   * be opened), so "pick Shortcuts" is one of the steps to show.
   */
  oneSwitchFromFile?: boolean;
  bundledHistorySupported?: boolean;
  bundledApplePaySupported?: boolean;
  /**
   * Apple Pay setup on this iPhone can use the one-switch Shortcut (iOS 27 and
   * a binary that bundles it). The recorded "build the automation by hand"
   * guide is then not shown beside Apple Pay setup: it describes steps a
   * one-switch iPhone never takes. Which route a given iPhone gets is decided
   * on the Apple Pay screen (resolveIosApplePayOneSwitch).
   */
  applePayOneSwitchCapable?: boolean;
  /** Raw native Message proof. Only compared with setup attempts, never shown as capture proof. */
  setupProofVersion?: number | null;
  setupProofAt?: number | null;
  /** Latest queue receipt that did not come from Apple Pay or notification input. */
  lastMessageReceivedAt?: number | null;
  /** Ephemeral acknowledgment; never persisted or accepted as native capture proof. */
  shortcutCallback?: { result: IosShortcutCallbackResult; attemptId: string } | null;
}

export type IosSetupIntent =
  | { type: 'load' }
  | { type: 'refresh-status' }
  | { type: 'install-shortcut' }
  /** One-switch: use the bundled file and the share sheet from now on, not Apple's link. */
  | { type: 'prefer-shortcut-file' }
  | { type: 'shortcut-added' }
  | { type: 'check-shortcut' }
  | { type: 'open-automation'; existing?: boolean }
  | { type: 'automation-added' }
  | { type: 'shortcut-callback'; result: IosShortcutCallbackResult; attemptId?: unknown }
  | { type: 'go-to-stage'; stage: IosSetupStage }
  | { type: 'manual-only' }
  | { type: 'open-shortcuts-store' }
  | { type: 'clear-failure' };

interface IosCaptureSetupController {
  getModel(): IosSetupModel;
  subscribe(listener: (model: IosSetupModel) => void): () => void;
  send(intent: IosSetupIntent): Promise<void>;
  dispose(): void;
}

interface IosSetupDependencies {
  isSupported(): boolean;
  getNativeModule(): Pick<
    WafraLiveCaptureNativeModule,
    'getCaptureStatus' | 'setCaptureEnabled' | 'notificationCaptureSupported' | 'applePayCaptureSupported' | 'getMessageShortcutURL' | 'getHistoryShortcutURL' | 'getApplePayShortcutURL' | 'getOneSwitchMessageShortcutURL' | 'getOneSwitchApplePayShortcutURL'
  > | null;
  /** The system version that decides whether a Shortcut can carry its automation. */
  osVersion(): unknown;
  /** Whether this iPhone already started the one-switch install. Never throws. */
  readOneSwitchInstalled(): Promise<boolean>;
  /** Rejects when the marker cannot be saved; the install then does not start. */
  markOneSwitchInstalled(): Promise<void>;
  /** Saved setup has a confirmed Message automation for the older Shortcut. Never throws. */
  readOlderAutomationConfirmed(): Promise<boolean>;
  shortcutUrl: string | null;
  canOpenUrl(url: string): Promise<boolean>;
  openUrl(url: string): Promise<void>;
  shareShortcut(url: string): Promise<void>;
  createAttemptId(): string;
  subscribeCaptureStatus?(listener: () => void): () => void;
}

interface IosCaptureSetupOptions {
  fromOnboarding?: boolean;
  /** Internal seams for deterministic interface tests. Production omits this. */
  dependencies?: Partial<IosSetupDependencies>;
}

export const INITIAL_IOS_SETUP_MODEL: IosSetupModel = {
  loading: true,
  supported: false,
  shortcutAvailable: false,
  stage: 'shortcut',
  readiness: 'not-added',
  opening: false,
  failure: null,
  captureHealth: null,
  notificationReadiness: 'not-added',
  notificationSupported: false,
        applePaySupported: false,
        applePayReadiness: 'not-added',
};

export function iosSupportsNotificationAutomation(version: unknown): boolean {
  const value = String(version);
  return /^\d+(?:\.\d+)*$/.test(value) && Number(value.split('.')[0]) >= 27;
}

export function resolveIosNotificationReadiness(status: Pick<WafraLiveCaptureStatus,
  'enabled' | 'entitled' | 'notificationSetupProofAt' | 'firstNotificationReceivedAt'>): IosSetupReadiness {
  if (!status.enabled || !status.entitled) return 'not-added';
  // A receipt proves delivery to the protected queue, not a posted transaction.
  return isCaptureTimestamp(status.notificationSetupProofAt) || isCaptureTimestamp(status.firstNotificationReceivedAt)
    ? 'shortcut-proven' : 'not-added';
}

export function resolveIosApplePayReadiness(status: Pick<WafraLiveCaptureStatus,
  'enabled' | 'entitled' | 'applePaySetupProofAt' | 'firstApplePayReceivedAt'>): IosSetupReadiness {
  if (!status.enabled || !status.entitled) return 'not-added';
  return isCaptureTimestamp(status.applePaySetupProofAt) || isCaptureTimestamp(status.firstApplePayReceivedAt)
    ? 'shortcut-proven' : 'not-added';
}

/**
 * Readiness of one capture source as setup presents it. For Message capture a
 * started install or check (`attemptStartedAt`) makes older native proof
 * belong to an earlier attempt: only proof recorded since then counts.
 */
export function resolveIosSelectedReadiness(source: unknown, model: Pick<IosSetupModel,
  'readiness' | 'notificationReadiness' | 'applePayReadiness' | 'shortcutVersion'> & Partial<Pick<IosSetupModel, 'setupProofAt' | 'captureHealth'>> | null | undefined,
installedVersion?: number, attemptStartedAt?: number): IosSetupReadiness {
  if (source === 'apple-pay') return model?.applePayReadiness ?? 'not-added';
  if (source === 'notification') return model?.notificationReadiness ?? 'not-added';
  if (model?.shortcutVersion && installedVersion !== model.shortcutVersion) return 'not-added';
  return readinessForMessageAttempt(model?.readiness ?? 'not-added', model?.setupProofAt,
    model?.captureHealth?.firstCapturedAt, attemptStartedAt);
}

function readinessForMessageAttempt(readiness: IosSetupReadiness, proofAt: number | null | undefined,
  firstCapturedAt: number | null | undefined, attemptStartedAt?: number): IosSetupReadiness {
  if (attemptStartedAt === undefined) return readiness;
  if (!isCaptureTimestamp(proofAt) || proofAt < attemptStartedAt) return 'not-added';
  // A new test cannot turn a lifetime milestone into a fresh bank text.
  if (readiness === 'first-alert-captured' &&
    (!isCaptureTimestamp(firstCapturedAt) || firstCapturedAt < attemptStartedAt)) return 'shortcut-proven';
  return readiness;
}

/**
 * A working setup from the previous bundled Shortcut (proof version 1 with a
 * confirmed automation) on a build that ships Capture v3. It keeps capturing:
 * show an upgrade, not a broken setup.
 */
export function isIosLegacyCaptureUpgrade(
  progress: { futureShortcutVersion?: number; futureAutomationConfirmed: boolean },
  model: Pick<IosSetupModel, 'shortcutVersion'> & Partial<Pick<IosSetupModel, 'setupProofVersion' | 'captureHealth'>>,
): boolean {
  return model.shortcutVersion === 3 && progress.futureShortcutVersion !== 3 &&
    progress.futureAutomationConfirmed && model.setupProofVersion === 1 &&
    model.captureHealth?.enabled === true;
}

type MessageProgress = { futureAutomationConfirmedAt?: number; futureAttemptStartedAt?: number };
type MessageReceipts = Partial<Pick<IosSetupModel, 'lastMessageReceivedAt' | 'setupProofAt' | 'captureHealth'>>;

function messageReceiptBaseline(progress: MessageProgress, model: MessageReceipts) {
  const baseline = progress.futureAutomationConfirmedAt ?? model.setupProofAt;
  return isCaptureTimestamp(baseline) ? Math.max(baseline, progress.futureAttemptStartedAt ?? 0) : null;
}

/** An ordinary text, including a manually supplied one, can advance this receipt. */
export function iosMessageReceivedSinceSetup(progress: MessageProgress, model: MessageReceipts): boolean {
  const since = messageReceiptBaseline(progress, model);
  return since !== null && isCaptureTimestamp(model.lastMessageReceivedAt) && model.lastMessageReceivedAt > since;
}

/** Bank-specific language also requires a qualifying financial capture for this setup. */
export function iosMessageAutomationVerified(progress: MessageProgress, model: MessageReceipts): boolean {
  const since = messageReceiptBaseline(progress, model);
  return since !== null && isCaptureTimestamp(model.captureHealth?.firstCapturedAt) &&
    model.captureHealth.firstCapturedAt > since && iosMessageReceivedSinceSetup(progress, model);
}

// Apple owns the trigger settings. The broad space filter is independent of
// country and currency. The connection check cannot read or certify the user's
// actual filter or whether Apple shows an automation notification.
/** Shortcuts' own route to the New Automation trigger picker. */
const IOS_CREATE_AUTOMATION_URL = 'shortcuts://create-automation';
const UNFILTERED_MESSAGE_TRIGGER = {
  selectedSenderCount: 0,
  messageContains: ' ',
} as const;

const defaultDependencies = (): IosSetupDependencies => ({
  isSupported: () => Platform.OS === 'ios' && iosSupportsLiveCapture(Platform.Version),
  getNativeModule: getIosCaptureNativeModule,
  osVersion: () => Platform.Version,
  readOneSwitchInstalled: async () => {
    try {
      return await readIosOneSwitchInstalled((await import('@react-native-async-storage/async-storage')).default);
    } catch {
      return false;
    }
  },
  markOneSwitchInstalled: async () => markIosOneSwitchInstalled(
    (await import('@react-native-async-storage/async-storage')).default),
  readOlderAutomationConfirmed: async () => {
    try {
      const storage = (await import('@react-native-async-storage/async-storage')).default;
      // Same record as IOS_MESSAGE_SETUP_PROGRESS_KEY (ios-message-onboarding.ts).
      return iosSavedMessageAutomationConfirmed(await storage.getItem('wafra/ios-message-setup-progress/v1'));
    } catch {
      return false;
    }
  },
  shortcutUrl: IOS_LOCAL_CAPTURE_SHORTCUT_URL,
  canOpenUrl: async (url) => Linking.canOpenURL(url),
  openUrl: async (url) => {
    await Linking.openURL(url);
  },
  shareShortcut: async (url) => {
    const sharing = await import('expo-sharing');
    if (!await sharing.isAvailableAsync()) throw new Error('shortcut_sharing_unavailable');
    await sharing.shareAsync(url, { UTI: 'com.apple.shortcut' });
  },
  subscribeCaptureStatus: subscribeIosCaptureStatusRefresh,
  createAttemptId: randomUUID,
});

/** The shared receipt clock covers every source; attribute it only when no other source owns it. */
const lastMessageReceipt = (status: Partial<WafraLiveCaptureStatus>): number | null => {
  const last = status.lastReceivedAt;
  if (!isCaptureTimestamp(last)) return null;
  return last === status.lastApplePayReceivedAt || last === status.lastNotificationReceivedAt ? null : last;
};

export function resolveIosSetupReadiness(
  status: Pick<WafraLiveCaptureStatus, 'enabled' | 'setupProofVersion' | 'firstCapturedAt'> &
    Partial<Pick<WafraLiveCaptureStatus, 'entitled' | 'setupProofAt'>>,
  requiredProofVersion = 1,
  attemptStartedAt?: number,
): IosSetupReadiness {
  if (status.enabled !== true || status.entitled === false) return 'not-added';
  if (requiredProofVersion === 3 && status.setupProofVersion !== 3) return 'not-added';
  const readiness = isCaptureTimestamp(status.firstCapturedAt) ? 'first-alert-captured'
    : status.setupProofVersion === requiredProofVersion ? 'shortcut-proven' : 'not-added';
  return readinessForMessageAttempt(readiness, status.setupProofAt, status.firstCapturedAt, attemptStartedAt);
}

/**
 * A Message automation Wafra can process. Zero selected senders is the guided
 * configuration (Apple cannot select bank SMS IDs); explicitly selected
 * Contacts are still accepted. "Message Contains" may be empty or the guided
 * whitespace-only filter. A keyword or currency filter can silently miss
 * alerts, so it is not accepted as the broad guided configuration. This check
 * cannot certify the user's actual automation settings.
 */
export const isSupportedIosMessageAutomationTrigger = (
  trigger: IosMessageAutomationTrigger,
): boolean =>
  Number.isSafeInteger(trigger.selectedSenderCount) &&
  Number(trigger.selectedSenderCount) >= 0 &&
  (trigger.messageContains === null ||
    (typeof trigger.messageContains === 'string' &&
      trigger.messageContains.length > 0 &&
      trigger.messageContains.trim().length === 0));

export const resolveIosFutureSetupStep = (
  progress: {
    futureShortcutConfirmed: boolean;
    futureAutomationConfirmed: boolean;
    futureStatus: string;
    futureShortcutVersion?: number;
    futureAutomationRelink?: boolean;
  },
  readiness: IosSetupReadiness,
  requiredVersion?: 3,
): IosFutureSetupStep => {
  if (requiredVersion && progress.futureShortcutVersion !== requiredVersion) return 'add-shortcut';
  if (requiredVersion && !progress.futureShortcutConfirmed) return 'confirm-shortcut';
  // Running the no-input Shortcut proves the local action, not the personal
  // Message automation. Keep its instructions until the user confirms them.
  if (readiness !== 'not-added') {
    return progress.futureAutomationConfirmed && !progress.futureAutomationRelink ? 'ready' : 'create-automation';
  }
  if (!progress.futureShortcutConfirmed) {
    return progress.futureStatus === 'not-started' || progress.futureStatus === 'skipped'
      ? 'add-shortcut'
      : 'confirm-shortcut';
  }
  // Resolve first-run app permissions while Shortcuts is in the foreground.
  // Otherwise the first background trigger may fail before it can ask.
  return 'prove-shortcut';
};

/** The numbered step the guided setup shows: Add → Test → Automate, then done. */
type IosCaptureGuideStage = 1 | 2 | 3 | 'done';

/**
 * Presentation only. The order and gates stay those of
 * `resolveIosFutureSetupStep`: the local test still precedes the automation
 * because it resolves Apple's permission prompt while Shortcuts is in front.
 */
export const iosCaptureGuideStage = (step: IosFutureSetupStep): IosCaptureGuideStage => {
  switch (step) {
    case 'add-shortcut':
    case 'confirm-shortcut':
      return 1;
    case 'prove-shortcut':
      return 2;
    case 'create-automation':
      return 3;
    default:
      return 'done';
  }
};

/** Screens in the Message automation walkthrough (one Apple screen each). */
export const IOS_AUTOMATION_GUIDE_SCREENS = 5;

/**
 * iOS 27 one-switch capture is available when the system can carry an
 * automation inside a Shortcut and this binary bundles that Shortcut. Whether
 * a given iPhone uses it is `resolveIosOneSwitchCapture`.
 */
export const iosOneToggleCaptureAvailable = iosOneSwitchCaptureAvailable;

export const completeIosMessageOnboardingAttempt = async (
  input: IosMessageOnboardingCompletionInput,
): Promise<IosMessageOnboardingCompletionResult> => {
  if (!input.retryRequired) await input.ensureDurable();
  await input.markFinished();
  if (!input.retryRequired) input.setOnboarded();
  try {
    await input.ensureDurable();
    return 'complete';
  } catch {
    try {
      await input.markStarted();
    } catch {
      // The caller still blocks exit and keeps retry available when the
      // source-free recovery flag itself cannot be restored immediately.
    }
    return 'retry-required';
  }
};

export function createIosCaptureSetup({
  fromOnboarding = false,
  dependencies: overrides,
}: IosCaptureSetupOptions = {}): IosCaptureSetupController {
  const dependencies = { ...defaultDependencies(), ...overrides };
  const shortcutUrl = normalizeIosLocalCaptureShortcutUrl(dependencies.shortcutUrl);
  const listeners = new Set<(model: IosSetupModel) => void>();
  let model = { ...INITIAL_IOS_SETUP_MODEL };
  let disposed = false;
  let operationGeneration = 0;
  let statusInFlight: Promise<void> | null = null;
  let statusRefreshPending = false;
  let openingInFlight: Promise<void> | null = null;
  let manualOnlyInFlight: Promise<void> | null = null;
  let pendingShortcutCheck: { generation: number; attemptId: string } | null = null;
  // Set as soon as the one-switch Shortcut is handed to the share sheet, so a
  // status read that lands before the marker is saved cannot switch back.
  let oneSwitchStarted = false;
  // The bundled file through the share sheet: the route while Apple's link is
  // switched off, after the owner chose "add it another way", and when the
  // link would not open.
  let preferShortcutFile = !IOS_ONE_SWITCH_LINK_FIRST;

  const publish = (patch: Partial<IosSetupModel>): void => {
    if (disposed) return;
    model = { ...model, ...patch };
    for (const listener of listeners) listener(model);
  };

  const readStatusOnce = async (initial: boolean): Promise<void> => {
    const supported = dependencies.isSupported();
    if (!supported) {
      publish({
        loading: false,
        supported: false,
        shortcutAvailable: false,
        readiness: 'not-added',
        captureHealth: null,
        notificationReadiness: 'not-added',
        notificationSupported: false,
        applePaySupported: false,
        applePayReadiness: 'not-added',
        stage: 'shortcut',
        opening: false,
        failure: null,
      });
      return;
    }

    const native = dependencies.getNativeModule();
    if (!native) {
      publish({
        loading: false,
        supported: true,
        shortcutAvailable: false,
        readiness: 'not-added',
        captureHealth: null,
        setupProofVersion: null, setupProofAt: null, lastMessageReceivedAt: null,
        stage: 'shortcut',
        opening: false,
        failure: 'load',
        notificationReadiness: 'not-added',
        notificationSupported: false,
        applePaySupported: false,
        applePayReadiness: 'not-added',
      });
      return;
    }

    // The History Shortcut ships inside the app, so offering it does not
    // depend on the capture status read succeeding.
    const bundledHistory = native.getHistoryShortcutURL ? { bundledHistorySupported: true } : {};
    try {
      const status = await native.getCaptureStatus();
      if (disposed) return;
      const readiness = resolveIosSetupReadiness(status, native.getMessageShortcutURL ? 3 : 1);
      const oneSwitchBundled = typeof native.getMessageShortcutURL === 'function' &&
        typeof native.getOneSwitchMessageShortcutURL === 'function';
      // Only ask storage when the answer can matter. A positive answer is
      // kept for this controller's life, so a later failed read cannot move
      // an iPhone that has the one-switch Shortcut back to the older one.
      let oneSwitch = false;
      if (iosOneSwitchCaptureAvailable(dependencies.osVersion(), oneSwitchBundled)) {
        if (!oneSwitchStarted) oneSwitchStarted = await dependencies.readOneSwitchInstalled();
        oneSwitch = resolveIosOneSwitchCapture({
          osVersion: dependencies.osVersion(),
          shortcutBundled: oneSwitchBundled,
          installed: oneSwitchStarted,
          olderAutomationConfirmed: oneSwitchStarted ? false : await dependencies.readOlderAutomationConfirmed(),
        });
      }
      if (disposed) return;
      const notificationSupported = Platform.OS === 'ios' && iosSupportsNotificationAutomation(Platform.Version) &&
        native.notificationCaptureSupported === true;
      const applePaySupported = Platform.OS === 'ios' && iosSupportsApplePayAutomation(Platform.Version) &&
        native.applePayCaptureSupported === true;
      publish({
        applePaySupported,
        bundledApplePaySupported: applePaySupported && typeof native.getApplePayShortcutURL === 'function',
        applePayOneSwitchCapable: applePaySupported && typeof native.getApplePayShortcutURL === 'function' &&
          typeof native.getOneSwitchApplePayShortcutURL === 'function' &&
          iosShortcutsCarryAutomations(dependencies.osVersion()),
        applePayReadiness: applePaySupported ? resolveIosApplePayReadiness(status) : 'not-added',
        loading: false,
        supported: true,
        shortcutAvailable: shortcutUrl !== null || typeof native.getMessageShortcutURL === 'function',
        ...(native.getMessageShortcutURL ? {
          shortcutName: oneSwitch ? IOS_ONE_SWITCH_CAPTURE_SHORTCUT_NAME : IOS_BUNDLED_CAPTURE_SHORTCUT_NAME,
          shortcutVersion: 3 as const,
        } : {}),
        oneSwitch,
        oneSwitchInstalled: oneSwitch && oneSwitchStarted,
        oneSwitchFromFile: oneSwitch && preferShortcutFile,
        ...bundledHistory,
        readiness,
        captureHealth: readIosCaptureHealth(status),
        setupProofVersion: typeof status.setupProofVersion === 'number' ? status.setupProofVersion : null,
        setupProofAt: isCaptureTimestamp(status.setupProofAt) ? status.setupProofAt : null,
        lastMessageReceivedAt: lastMessageReceipt(status),
        notificationSupported,
        notificationReadiness: notificationSupported ? resolveIosNotificationReadiness(status) : 'not-added',
        stage:
          readiness !== 'not-added' || (!initial && model.stage === 'automation')
            ? 'automation'
            : model.stage,
        // Opening Apple's UI and the native check are different phases. A
        // healthy status read cannot erase the manual-navigation recovery.
        failure: model.failure === 'automation-open' ? 'automation-open' : null,
      });
    } catch {
      publish({
        loading: false,
        supported: true,
        shortcutAvailable: false,
        ...bundledHistory,
        readiness: 'not-added',
        captureHealth: null,
        setupProofVersion: null, setupProofAt: null, lastMessageReceivedAt: null,
        failure: 'load',
        notificationReadiness: 'not-added',
        notificationSupported: false,
        applePaySupported: false,
        applePayReadiness: 'not-added',
      });
    }
  };

  const refreshStatus = (initial = false): Promise<void> => {
    if (disposed) return Promise.resolve();
    if (statusInFlight) {
      statusRefreshPending = true;
      return statusInFlight;
    }

    statusInFlight = (async () => {
      let firstRead = initial;
      do {
        statusRefreshPending = false;
        await readStatusOnce(firstRead);
        firstRead = false;
      } while (statusRefreshPending && !disposed);
    })().finally(() => {
      statusInFlight = null;
    });
    return statusInFlight;
  };

  const canUseShortcuts = async (generation: number): Promise<boolean> => {
    try {
      const canOpen = await dependencies.canOpenUrl('shortcuts://');
      return !disposed && generation === operationGeneration && canOpen;
    } catch {
      return false;
    }
  };

  const joinOpening = (operation: (generation: number) => Promise<void>): Promise<void> => {
    if (manualOnlyInFlight) return manualOnlyInFlight;
    if (openingInFlight) return openingInFlight;
    const generation = ++operationGeneration;
    pendingShortcutCheck = null;
    publish({ opening: true, failure: null, shortcutCallback: null });

    openingInFlight = operation(generation).finally(() => {
      if (!disposed && generation === operationGeneration) {
        publish({ opening: false });
      }
      openingInFlight = null;
    });
    return openingInFlight;
  };

  const installShortcut = (): Promise<void> => joinOpening(async (generation) => {
    const native = dependencies.getNativeModule();
    if (native?.getMessageShortcutURL) {
      try {
        const oneSwitch = model.oneSwitch === true && typeof native.getOneSwitchMessageShortcutURL === 'function';
        const local = oneSwitch
          ? await native.getOneSwitchMessageShortcutURL!()
          : await native.getMessageShortcutURL();
        if (disposed || generation !== operationGeneration) return;
        if (!local.startsWith('file:') || !local.endsWith('.shortcut')) throw new Error('invalid_shortcut_asset');
        if (oneSwitch) {
          // Save the marker before handing the file over. Both Shortcuts
          // record the same proof, so without the marker a later visit could
          // not tell which one this iPhone has; a failed save fails the
          // install instead (caught below) and nothing is shared.
          await dependencies.markOneSwitchInstalled();
          if (disposed || generation !== operationGeneration) return;
          oneSwitchStarted = true;
          publish({ oneSwitchInstalled: true });
          if (!preferShortcutFile) {
            // Apple's own share of the same file lands on Shortcuts' "Add
            // Shortcut" sheet directly. If it cannot be opened, the bundled
            // file through the share sheet is the same Shortcut.
            try {
              await dependencies.openUrl(IOS_ONE_SWITCH_CAPTURE_SHORTCUT_LINK);
              if (!disposed && generation === operationGeneration) publish({ stage: 'shortcut', failure: null });
              return;
            } catch {
              if (disposed || generation !== operationGeneration) return;
              preferShortcutFile = true;
            }
          }
          publish({ oneSwitchFromFile: true });
        }
        await dependencies.shareShortcut(local);
        if (!disposed && generation === operationGeneration) publish({ stage: 'shortcut', failure: null });
      } catch {
        if (!disposed && generation === operationGeneration) publish({ failure: 'shortcut-install' });
      }
      return;
    }
    const url = shortcutUrl;
    if (!url) {
      publish({ failure: 'shortcut-install' });
      return;
    }
    // Installing from an iCloud share URL does not require the Shortcuts URL
    // scheme to pass canOpenURL first. On some real devices that probe can
    // return false even though the iCloud share page opens and hands off to
    // Shortcuts correctly. Blocking on it made the onboarding CTA look inert.
    try {
      await dependencies.openUrl(url);
      if (!disposed && generation === operationGeneration) {
        publish({ stage: 'automation', failure: null });
      }
    } catch {
      if (!disposed && generation === operationGeneration) {
        publish({ failure: 'shortcut-install' });
      }
    }
  });

  const openAutomation = (existing = false): Promise<void> => joinOpening(async (generation) => {
    if (!(await canUseShortcuts(generation))) {
      if (!disposed && generation === operationGeneration) {
        publish({ failure: 'shortcuts-missing' });
      }
      return;
    }
    // `shortcuts://create-automation` lands on the New Automation trigger
    // picker (one screen away from "Message"), sparing the Automation tab and
    // "+" taps. It is an undocumented but stable Shortcuts route; Apple offers
    // no way to pre-fill a trigger or create the automation itself. Fall back
    // to plainly opening Shortcuts if the route is refused.
    // One-switch: the automation already exists inside the Shortcut, so open
    // that Shortcut's own page, where its Automation switch is.
    const target = model.oneSwitch === true && model.shortcutName
      ? iosOpenShortcutUrl(model.shortcutName)
      : existing ? 'shortcuts://' : IOS_CREATE_AUTOMATION_URL;
    try {
      await dependencies.openUrl(target);
    } catch {
      if (disposed || generation !== operationGeneration) return;
      try {
        await dependencies.openUrl('shortcuts://');
      } catch {
        if (!disposed && generation === operationGeneration) {
          publish({ failure: 'automation-open' });
        }
      }
    }
  });

  const accessPaused = () => model.captureHealth?.entitled === false;
  const checkShortcut = (skipProven = false): Promise<void> => joinOpening(async (generation) => {
    if (skipProven) {
      await refreshStatus();
      if (disposed || generation !== operationGeneration) return;
      if (model.failure === 'load') return;
      if (model.readiness !== 'not-added') return;
    }
    if (accessPaused()) return;
    if (!isSupportedIosMessageAutomationTrigger(UNFILTERED_MESSAGE_TRIGGER)) {
      publish({ failure: 'shortcut-run' });
      return;
    }
    if (!(await canUseShortcuts(generation))) {
      if (!disposed && generation === operationGeneration) {
        publish({ failure: 'shortcuts-missing' });
      }
      return;
    }

    const native = dependencies.getNativeModule();
    if (!native) {
      publish({ shortcutAvailable: false, failure: 'load' });
      return;
    }

    try {
      const attemptId = dependencies.createAttemptId();
      if (!isIosCaptureAttemptId(attemptId)) throw new Error('invalid_capture_attempt');
      try {
        await native.setCaptureEnabled(true);
      } catch {
        // A lease can expire while the owner is in Shortcuts. Re-read the
        // native gate before suggesting a repair to a perfectly good file.
        if (disposed || generation !== operationGeneration) return;
        await refreshStatus();
        if (!disposed && generation === operationGeneration && model.failure !== 'load' && !accessPaused()) {
          publish({ failure: 'shortcut-run' });
        }
        return;
      }
      if (disposed || generation !== operationGeneration) return;
      pendingShortcutCheck = { generation, attemptId };
      await dependencies.openUrl(iosLocalCaptureTestUrl(fromOnboarding, !!native.getMessageShortcutURL, attemptId,
        native.getMessageShortcutURL ? model.shortcutName : undefined));
    } catch {
      if (!disposed && generation === operationGeneration) {
        pendingShortcutCheck = null;
        publish({ failure: 'shortcut-run' });
      }
    }
  });

  const openShortcutsStore = (): Promise<void> => joinOpening(async (generation) => {
    try {
      await dependencies.openUrl(SHORTCUTS_APP_STORE_URL);
    } catch {
      if (!disposed && generation === operationGeneration) {
        publish({ failure: 'shortcut-install' });
      }
    }
  });

  const disableForManualOnly = (): Promise<void> => {
    if (manualOnlyInFlight) return manualOnlyInFlight;
    const openingToSettle = openingInFlight;
    const generation = ++operationGeneration;
    pendingShortcutCheck = null;
    publish({ opening: true, failure: null, shortcutCallback: null });

    manualOnlyInFlight = (async () => {
      if (openingToSettle) {
        try {
          await openingToSettle;
        } catch {
          // The safety disable still runs after any failed handoff.
        }
      }
      if (!dependencies.isSupported()) return;
      const native = dependencies.getNativeModule();
      if (!native) return;
      try {
        await native.setCaptureEnabled(false);
      } catch {
        publish({ failure: 'load' });
        throw new Error('ios_capture_disable_failed');
      }
    })().finally(() => {
      if (!disposed && generation === operationGeneration) {
        publish({ opening: false });
      }
      manualOnlyInFlight = null;
    });
    return manualOnlyInFlight;
  };

  const unsubscribeStatus =
    dependencies.subscribeCaptureStatus?.(() => {
      void refreshStatus(false);
    }) ?? (() => {});

  return {
    getModel: () => model,
    subscribe(listener) {
      if (disposed) return () => {};
      listeners.add(listener);
      listener(model);
      return () => listeners.delete(listener);
    },
    async send(intent) {
      if (disposed) return;
      switch (intent.type) {
        case 'load':
          await refreshStatus(true);
          return;
        case 'refresh-status':
          await refreshStatus(false);
          return;
        case 'install-shortcut':
          await installShortcut();
          return;
        case 'prefer-shortcut-file':
          preferShortcutFile = true;
          publish({ oneSwitchFromFile: model.oneSwitch === true });
          return;
        case 'shortcut-added':
          publish({ stage: 'automation', failure: null });
          return;
        case 'check-shortcut':
          await checkShortcut();
          return;
        case 'open-automation':
          await openAutomation(intent.existing);
          return;
        case 'automation-added':
          await checkShortcut(true);
          return;
        case 'shortcut-callback': {
          // x-callback URLs can be delayed, replayed or open a new app route.
          // Only the one pending check owns an error/cancel. Matching success
          // still derives readiness solely from protected native proof.
          const check = pendingShortcutCheck;
          if (!check || !isIosCaptureAttemptId(intent.attemptId) ||
            check.attemptId !== intent.attemptId || check.generation !== operationGeneration) return;
          pendingShortcutCheck = null;
          await refreshStatus(false);
          if (disposed || check.generation !== operationGeneration) return;
          publish({ shortcutCallback: { result: intent.result, attemptId: check.attemptId } });
          if (intent.result === 'error' && model.failure !== 'load') {
            publish({ failure: 'shortcut-run' });
          }
          return;
        }
        case 'go-to-stage':
          ++operationGeneration;
          pendingShortcutCheck = null;
          publish({ stage: intent.stage, opening: false, failure: null, shortcutCallback: null });
          return;
        case 'manual-only':
          await disableForManualOnly();
          return;
        case 'open-shortcuts-store':
          await openShortcutsStore();
          return;
        case 'clear-failure':
          publish({ failure: null });
          return;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      operationGeneration += 1;
      pendingShortcutCheck = null;
      statusRefreshPending = false;
      listeners.clear();
      unsubscribeStatus();
    },
  };
}
