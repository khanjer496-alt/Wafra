/**
 * Android live capture while the UI is backgrounded or its process was killed.
 *
 * This is deliberately event-driven. Native SMS_RECEIVED and the bank-app
 * NotificationListener start one short Headless JS task; there is no timer,
 * periodic scheduler, notification-shade sweep or whole-inbox reread here.
 *
 * When the normal StoreProvider still exists in memory, the task borrows that
 * exact ledger adapter so React state and SQLCipher stay one snapshot. After a
 * process death there is no adapter to borrow, so a tiny disk adapter loads the
 * encrypted ledger, applies the SAME import planner/materializer, commits it,
 * and exits. Foreground hydration waits for this module's short tail, closing
 * the only race where an Activity could open while a killed-process capture is
 * still finishing its encrypted write.
 */
import { AppRegistry, AppState as RNAppState, Platform } from 'react-native';

import NotificationReader from '../../modules/notification-reader';
import SmsReader from '../../modules/sms-reader';
import {
  androidNotificationCaptureEnabled,
  androidSmsCaptureEnabled,
} from '@/lib/android-capture-sources';
import { androidPlayConfirmation, queryAndroidPlaySubscriptions, type AndroidPlaySubscriptionSnapshot } from '@/lib/android-play-billing';
import { hasSmsPermission, scanInbox } from '@/lib/auto-import';
import { createCaptureExecutor, type CaptureLedgerAdapter } from '@/lib/capture-executor';
import { androidUsagePath, applyUsageDelta, countingCaptureLedger, normalizeUsageCountsStore } from '@/lib/usage-counts';
import type { CaptureResult } from '@/lib/capture';
import { setMonthStartDay } from '@/lib/format';
import { setLanguage, t, tf } from '@/lib/i18n';
import {
  applyMaterializedImportBatch,
  materializeImportBatch,
} from '@/lib/ledger-import';
import { createLedgerPersistence } from '@/lib/ledger-persistence';
import { isLedgerMoneySpec } from '@/lib/ledger-money';
import {
  setActiveMarket,
  setLedgerCurrency as setGlobalLedgerCurrency,
} from '@/lib/markets';
import { setActiveCountry } from '@/lib/country';
import { activateSharedAlertFormats } from '@/lib/shared-alert-format-active';
import { setBestEffortAutoPostEnabled } from '@/lib/best-effort-autopost';
import { isProActive } from '@/lib/purchases';
import { syncDailySummary, syncPaymentReminders } from '@/lib/notifications';
import { reminderScheduleInputsChanged } from '@/lib/reminders';
import { activatePrivateAlertFormats, invalidatePrivateAlertFormats } from '@/lib/private-alert-format-runtime';
import { activateFormatLibrary } from '@/lib/format-library-runtime';
import {
  activateTemplateInduction,
  applyTemplateInductionUpdate,
  invalidateTemplateInduction,
  setTemplateInductionPersister,
} from '@/lib/template-induction-runtime';
import { migrateLegacyState, stateStorage } from '@/lib/state-storage';
import { bankNotificationAdmissionExpiresAt, captureWindowRenewalDue } from '@/lib/trusted-bank-notification-packages';
import type { AppState, ImportBatchInput, ProConfirmation, Transaction } from '@/lib/types';

const ANDROID_LIVE_CAPTURE_TASK = 'WafraLiveCapture';
const STORAGE_KEY = 'wafra/state/v1';
const TX_CHUNK_SIZE = 400;
const TX_CHUNK_ORDER = 'oldest-first' as const;
const SMS_EVENT_LOOKBACK_MS = 2 * 60 * 1000;
const SMS_EVENT_PAGE_SIZE = 16;
const PUSH_ROWS_PER_WAKE = 12;
const SMS_PROVIDER_SETTLE_MS = 220;
/** How long a wake waits for Google Play. Android ends the whole wake after 20 seconds. */
const PLAY_ANSWER_TIMEOUT_MS = 6_000;

type BackgroundSource = 'sms' | 'push';

interface HeadlessInput {
  source?: unknown;
  observedAt?: unknown;
}

interface MutableLedger {
  current: AppState;
}

/** Either owner can also remember what Google Play just confirmed. */
interface WakeLedger extends CaptureLedgerAdapter {
  setPro?: (pro: boolean, confirmation?: ProConfirmation) => void;
}

let liveLedgerAdapter: CaptureLedgerAdapter | null = null;
let backgroundTail: Promise<void> = Promise.resolve();
/** An opening app and later alerts that are waiting for the running wake. */
let waitingForWake = 0;
/** Ends the running wake's question to Google Play; set only while it is asking. */
let stopAskingPlay: (() => void) | null = null;
/** The last wake's widget refresh: its own task waits for it, an opening app does not. */
let widgetRefresh: Promise<void> = Promise.resolve();
let idCounter = 0;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const createId = (prefix: 'acc' | 'tx' | 'due' | 'bill'): string => {
  idCounter += 1;
  return `${prefix}-bg-${Date.now()}-${idCounter}-${Math.floor(Math.random() * 1e6)}`;
};

const chunkTransactions = (transactions: Transaction[]): string[] => {
  const bodies: string[] = [];
  for (let end = transactions.length; end > 0; end -= TX_CHUNK_SIZE) {
    bodies.push(JSON.stringify(transactions.slice(Math.max(0, end - TX_CHUNK_SIZE), end)));
  }
  return bodies;
};

const diskPersistence = createLedgerPersistence({
  prefix: STORAGE_KEY,
  chunkSize: TX_CHUNK_SIZE,
  currentChunkOrder: TX_CHUNK_ORDER,
  chunkTransactions,
  storage: stateStorage,
  migrateLegacyState,
});

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Headless capture never performs a semantic ledger migration. That work can
 * walk thousands of historical rows and belongs to normal foreground hydrate.
 * A current persisted ledger has these fields; an older/incomplete snapshot is
 * simply left untouched for the next foreground open, with its source still
 * recoverable in the SMS inbox/native notification queue.
 */
function usablePersistedState(
  value: Partial<Omit<AppState, 'hydrated'>> | null,
): AppState | null {
  if (!value || value.onboarded !== true || value.captureOptOut === true ||
      !Array.isArray(value.accounts) || !Array.isArray(value.transactions) ||
      !Array.isArray(value.cardDues) || !Array.isArray(value.bills) ||
      !Array.isArray(value.budgets) || !Array.isArray(value.goals) ||
      !Array.isArray(value.statementCoverage) ||
      !Array.isArray(value.trustedNotificationPackages) ||
      !Array.isArray(value.localCaptureQualifications) ||
      !record(value.reviewTray) || !record(value.merchantOverrides) ||
      !record(value.accountHints) || !record(value.billAliases) ||
      typeof value.lastScanTs !== 'number' || !Number.isFinite(value.lastScanTs) ||
      typeof value.privateMode !== 'boolean' || typeof value.captureOptOut !== 'boolean' ||
      typeof value.marketId !== 'string' || value.marketId.length === 0 ||
      !isLedgerMoneySpec(value.ledgerMoney)) {
    return null;
  }
  return { ...value, hydrated: true } as AppState;
}

function applyLedgerContext(state: AppState): boolean {
  try {
    // A previous foreground process may have left module-global parser context.
    // Rebuild it from the encrypted ledger rather than trusting process history.
    setGlobalLedgerCurrency(null);
    setActiveMarket(state.marketId);
    // Country conventions (numeric date order) for the universal parser.
    setActiveCountry(state.country ?? null);
    // "Auto-add alerts from unverified bank formats": a killed-process wake
    // must honour OFF exactly as the foreground does, never the module default.
    setBestEffortAutoPostEnabled(state.bestEffortAutoPost);
    setGlobalLedgerCurrency(state.ledgerMoney!.currency, state.ledgerMoney!.exponent);
    setLanguage(state.language === 'ar' ? 'ar' : 'en');
    // For a month that starts on salary day: a new process would otherwise
    // count calendar months in the widgets and tonight's summary.
    setMonthStartDay(state.monthStartDay || 1);
    return true;
  } catch {
    return false;
  }
}

function diskLedgerAdapter(holder: MutableLedger): WakeLedger {
  return {
    getState: () => holder.current,
    getStateGeneration: () => 0,
    importBatch: (input: ImportBatchInput) => {
      const base = holder.current;
      const materialized = materializeImportBatch(input, base, createId);
      const next = applyMaterializedImportBatch(base, materialized);
      holder.current = next;
      return {
        ids: materialized.transactions.map((transaction) => transaction.id),
        durable: diskPersistence.save(next).then((written) => {
          if (!written) throw new Error('Encrypted background ledger write was blocked');
        }),
      };
    },
    ensureDurable: async () => {
      if (!await diskPersistence.save(holder.current)) {
        throw new Error('Encrypted background ledger write was blocked');
      }
    },
    setMarket: (id) => {
      // Never relabel an existing ledger. The normal import planner already
      // rejects a currency mismatch; this only lets a same-ledger market hint
      // become explicit before the durable import snapshot is written.
      if (holder.current.marketId === id) return true;
      return false;
    },
    setPro: (pro, confirmation) => {
      holder.current = { ...holder.current, pro,
        ...(confirmation ? { proProductId: confirmation.productId, proConfirmedAt: confirmation.confirmedAt } : {}) };
    },
  };
}

async function boundedCollector(
  state: AppState,
  source: BackgroundSource,
  observedAt: number,
): Promise<CaptureResult> {
  // SMS_RECEIVED can beat the provider insert by a fraction of a second on OEM
  // builds. One short delay is cheaper than a retry loop and the inbox remains
  // the fallback if the row still is not visible.
  if (source === 'sms') await sleep(SMS_PROVIDER_SETTLE_MS);

  const sinceMs = source === 'push'
    ? 0
    : Math.max(
        state.lastScanTs > 0 ? state.lastScanTs + 1 : 0,
        Math.max(0, observedAt - SMS_EVENT_LOOKBACK_MS),
      );
  const result = await scanInbox(
    sinceMs,
    state.merchantOverrides,
    undefined,
    undefined,
    {
      notificationOnly: source === 'push',
      repaymentAccounts: state.accounts,
      repaymentHistory: state.transactions,
      learnedNotificationPackages: state.trustedNotificationPackages,
      headless: !liveLedgerAdapter,
      ...(source === 'sms' ? {
        maxInboxPages: 1,
        pageSize: SMS_EVENT_PAGE_SIZE,
        includeNotificationQueue: false,
      } : {
        maxNotificationRows: PUSH_ROWS_PER_WAKE,
      }),
    },
  );

  const heldForReview = result.reviewCandidates.map((candidate) => candidate.sourceKey);

  return {
    parsed: result.parsed,
    // Review is intentionally foreground-owned. It can require a user-confirmed
    // package/account/category choice, so a killed-process task never invents
    // one. An alert that needs it stays in the native queue for the next
    // foreground open; the settled ones around it leave the queue (commit below).
    reviewCandidates: [],
    declined: result.declined,
    // A killed-process task does not persist Review rows. Keep the SMS cursor
    // where it was so the next normal foreground scan can still stage any
    // ambiguous alert from this tiny window. Already-imported rows dedupe.
    //
    // A push wake never moves it either. lastScanTs is the SMS watermark, and
    // this wake read no SMS: stamping the notification's post time on it made
    // the next foreground scan start after that moment and skip every SMS the
    // 2-minute event wake had not imported (an owner's card purchase received
    // at 22:43 was never read after a push import at 02:45). The foreground
    // notification-only drain already keeps lastScanTs for the same reason.
    newestTs: state.lastScanTs,
    scannedCount: result.scannedCount,
    inboxScannedCount: result.inboxScannedCount,
    historicalReread: false,
    detectedLaunchMarket: result.detectedLaunchMarket,
    source: source === 'push' ? 'push' : 'sms',
    // Holding the whole page for one such alert filled every later wake with
    // the same old rows, and the payments behind them waited for the app.
    commit: (deferred = []) => result.commit([...deferred, ...heldForReview]),
    requiresDurableCommit: result.requiresDurableCommit,
    needsSetup: false,
  };
}

function postImportedPushNotice(
  adapter: CaptureLedgerAdapter,
  transactionIds: readonly string[],
): void {
  if (transactionIds.length === 0 || !NotificationReader?.postImportNotice) return;
  try {
    if (SmsReader?.getInstantAlerts?.() === false) return;
  } catch {
    // New installs default the alert preference on; older native builds may not
    // expose it, and the system notification permission still controls delivery.
  }
  const ids = new Set(transactionIds);
  const rows = adapter.getState().transactions.filter(
    (transaction) => ids.has(transaction.id) && transaction.viaPush === true,
  );
  if (rows.length === 0) return;
  const title = rows.length === 1
    ? t('bankPushNoticeTitle')
    : tf('bankPushNoticeGroupTitle', { count: rows.length });
  const body = rows.length === 1
    ? tf('bankPushNoticeBody', { merchant: rows[0].title })
    : tf('bankPushNoticeGroupBody', { count: rows.length });
  try {
    NotificationReader.postImportNotice(title, body);
  } catch {
    // The durable ledger write is authoritative; presentation can fail alone.
  }
}

/**
 * The open app redraws the home-screen widgets once its own screens are drawn,
 * which never happens while it is closed. Same figures and same rules (hidden
 * amounts, Private Mode, an unfinished import) through the same single writer.
 * Widgets are presentation: nothing here can fail the capture.
 */
async function refreshWidgets(state: AppState): Promise<void> {
  if (!state.ledgerMoney) return;
  try {
    const { requestWidgetSnapshotSync } = await import('@/lib/widget-sync');
    // Once Wafra is in front, its own refresh takes over.
    await requestWidgetSnapshotSync({
      state, now: new Date(), moneySpec: state.ledgerMoney, language: state.language === 'ar' ? 'ar' : 'en',
    }, () => RNAppState.currentState !== 'active').done;
  } catch {
    // The next payment or the next opening refreshes them.
  }
}

/**
 * Android can drop the bank-app listener and leave it unbound. A bank text is a
 * chance to ask for it back; once bound, it reads what is still in the shade.
 */
function reconnectBankAlerts(): void {
  try {
    void NotificationReader?.ensureListenerConnected?.().catch(() => {});
  } catch {
    // The text itself needs no listener.
  }
}

/** Play's answer, or null when Play is slow or something is waiting for this wake. */
async function askPlay(): Promise<AndroidPlaySubscriptionSnapshot | null> {
  let limit: ReturnType<typeof setTimeout> | undefined;
  const givenUp = new Promise<null>((resolve) => {
    stopAskingPlay = () => resolve(null);
    limit = setTimeout(() => resolve(null), PLAY_ANSWER_TIMEOUT_MS);
  });
  try {
    return await Promise.race([queryAndroidPlaySubscriptions(), givenUp]);
  } finally {
    stopAskingPlay = null;
    clearTimeout(limit);
  }
}

/**
 * Someone who does not open Wafra for weeks still gets alerts, and every alert
 * starts a wake. Once less than half of the plan's window is left, the wake asks
 * Play itself. Only a confirmed "active" moves the end; any other answer, or
 * none, changes nothing: the window ends on its own and the open app decides.
 */
async function extendCaptureWindow(ledger: WakeLedger, isOwner: () => boolean): Promise<void> {
  const reader = NotificationReader;
  // Older native builds cannot say when their window ends.
  if (!reader?.getAdmissionExpiresAt || !reader.setSourceConfigurationWithGrant) return;
  const due = (): boolean => {
    const state = ledger.getState();
    return isOwner() && state.hydrated && state.onboarded && !state.captureOptOut &&
      captureWindowRenewalDue(state, reader.getAdmissionExpiresAt!());
  };
  if (waitingForWake > 0 || !due()) return;
  const answer = await askPlay();
  const confirmation = answer ? androidPlayConfirmation(answer) : undefined;
  // Checked again: Wafra may have been opened, or capture turned off, meanwhile.
  if (!confirmation || !due()) return;
  const state = ledger.getState();
  const endsAt = bankNotificationAdmissionExpiresAt({
    ...state, proProductId: confirmation.productId, proConfirmedAt: confirmation.confirmedAt,
  });
  // Before anything else can happen: an answer the open app gets later must win.
  ledger.setPro?.(true, confirmation);
  // A move to a shorter plan never cuts short what is already open.
  if (endsAt > reader.getAdmissionExpiresAt()) {
    await reader.setSourceConfigurationWithGrant(androidNotificationCaptureEnabled(state), endsAt, 0);
  }
  await ledger.ensureDurable();
}

async function processBackgroundCapture(source: BackgroundSource, observedAt: number): Promise<void> {
  // An upgraded OS grant is not this installation's disclosure acceptance.
  if (source === 'sms' && !await hasSmsPermission().catch(() => false)) return;
  // SMS_RECEIVED is independent of Notification access, but background
  // automatic capture is the same Pro feature. Reuse the native bounded lease
  // so a stale persisted `pro=true` cannot authorize killed-process imports
  // forever after a storefront entitlement later expires.
  if (source === 'sms') {
    try {
      if (SmsReader?.hasLiveSmsConsent?.() !== true || NotificationReader?.isAdmissionActive?.() !== true) return;
    } catch {
      return;
    }
    reconnectBankAlerts();
  }
  const mounted = liveLedgerAdapter;
  let adapter: WakeLedger | null = mounted;
  let ownsPrivateFormats = false;
  let releaseInduction: (() => void) | null = null;
  if (!adapter) {
    const loaded = usablePersistedState(await diskPersistence.load());
    // A mounted owner may appear while encrypted IO is pending. It owns its
    // parser/runtime view; leave this source for that owner's next drain.
    if (liveLedgerAdapter || !loaded || !isProActive(loaded)) return;
    if (source === 'sms' ? !androidSmsCaptureEnabled(loaded) : !androidNotificationCaptureEnabled(loaded)) return;
    if (!applyLedgerContext(loaded)) return;
    // Hydrate metadata only after all headless admission gates. Matching lazily
    // reads an existing device key and can never create one from this wake.
    activatePrivateAlertFormats(loaded.privateAlertFormats);
    activateSharedAlertFormats(loaded.sharedAlertFormats?.formats);
    activateFormatLibrary(loaded.formatLibrary, loaded.shareMessagePatterns !== false && loaded.privateMode !== true);
    ownsPrivateFormats = true;
    const holder: MutableLedger = { current: loaded };
    // Anonymous usage counts of this wake. Posted rows travel in the batch write; the
    // ignored alerts are noted after it, so they are written on their own (best effort).
    adapter = countingCaptureLedger(diskLedgerAdapter(holder), androidUsagePath, (delta) => {
      holder.current = { ...holder.current,
        usageCounts: applyUsageDelta(normalizeUsageCountsStore(holder.current.usageCounts), delta) };
      void diskPersistence.save(holder.current).catch(() => false);
    });
    // Balance-proven evidence from this wake joins the same encrypted write.
    activateTemplateInduction(loaded.templateInduction);
    releaseInduction = setTemplateInductionPersister(async (update) => {
      const next = { ...holder.current, ...applyTemplateInductionUpdate(holder.current, update) };
      holder.current = next;
      if (next.privateAlertFormats !== loaded.privateAlertFormats) activatePrivateAlertFormats(next.privateAlertFormats);
      await diskPersistence.save(next);
    });
  } else {
    const state = adapter.getState();
    if (!state.hydrated || !state.onboarded || state.captureOptOut || !isProActive(state) ||
        !applyLedgerContext(state)) return;
    if (source === 'sms' ? !androidSmsCaptureEnabled(state) : !androidNotificationCaptureEnabled(state)) return;
  }

  try {
    const executor = createCaptureExecutor({
      ledger: adapter,
      dependencies: {
        collectRoutine: (state) => boundedCollector(state, source, observedAt),
      },
    });
    const before = adapter.getState();
    const outcome = await executor.execute(source === 'push' ? 'notification-only' : 'routine');
    // execute resolves only after the ledger is durable. A closed-app statement
    // must earn a due reminder now, and a receipt must cancel one now. Keep this
    // wake bounded: recurrence discovery belongs to foreground maintenance.
    // Refresh the dated summary too: otherwise a closed-app spending day has no
    // 9 pm notification, or still reports the snapshot from the last app open.
    const after = adapter.getState();
    const ledgerChanged = reminderScheduleInputsChanged(before, after);
    if (ledgerChanged) {
      try {
        await syncPaymentReminders(after, new Date(), { obligationsOnly: true });
      } catch {
        // Notification delivery cannot roll back or fail a durable bank capture.
      }
    }
    if (after.dailySummary && before.transactions !== after.transactions) {
      try {
        await syncDailySummary(after);
      } catch {
        // Independent of payment scheduling: either notification can fail alone.
      }
    }
    if (source === 'push' && outcome.kind === 'imported') {
      postImportedPushNotice(adapter, outcome.transactionIds);
    }
    if (ledgerChanged) widgetRefresh = refreshWidgets(after);
  } finally {
    // Normal foreground hydration waits for backgroundTail. The extra mounted
    // owner check also protects an adapter installed during a native await.
    if (ownsPrivateFormats && !liveLedgerAdapter) { invalidatePrivateAlertFormats(); invalidateTemplateInduction(); }
    releaseInduction?.();
  }
  try {
    await extendCaptureWindow(adapter, () => liveLedgerAdapter === mounted && RNAppState.currentState !== 'active');
  } catch {
    // The alert is already recorded; the next wake or the open app asks again.
  }
}

function enqueueBackgroundCapture(source: BackgroundSource, observedAt: number): Promise<void> {
  waitingForWake += 1;
  stopAskingPlay?.();
  const run = (): Promise<void> => {
    waitingForWake -= 1;
    return processBackgroundCapture(source, observedAt);
  };
  const operation = backgroundTail.then(run, run);
  backgroundTail = operation.then(() => undefined, () => undefined);
  return operation;
}

/** Borrow the mounted StoreProvider instead of creating a competing disk owner. */
export function installAndroidLiveCaptureLedger(adapter: CaptureLedgerAdapter): () => void {
  if (Platform.OS !== 'android') return () => {};
  liveLedgerAdapter = adapter;
  return () => {
    if (liveLedgerAdapter === adapter) liveLedgerAdapter = null;
  };
}

/** Foreground hydration waits only for an already-running event-driven task. */
export async function waitForAndroidBackgroundCaptureIdle(): Promise<void> {
  if (Platform.OS !== 'android') return;
  // The open app asks Google Play itself, so it never waits for a wake's question.
  waitingForWake += 1;
  stopAskingPlay?.();
  try {
    await backgroundTail.catch(() => {});
  } finally {
    waitingForWake -= 1;
  }
}

if (Platform.OS === 'android') {
  AppRegistry.registerHeadlessTask(ANDROID_LIVE_CAPTURE_TASK, () => async (input: HeadlessInput) => {
    const source = input?.source === 'sms' || input?.source === 'push' ? input.source : null;
    if (!source) return;
    // Native always emits the event wake because BroadcastReceiver/listener
    // process priority cannot reliably tell whether an Activity is visible.
    // When Wafra is actually open, its mounted source-free event subscriber
    // already owns the drain, so avoid a second parser/persistence owner here.
    if (RNAppState.currentState === 'active') return;
    const observedAt = typeof input.observedAt === 'number' && Number.isFinite(input.observedAt)
      ? Math.max(0, input.observedAt)
      : Date.now();
    await enqueueBackgroundCapture(source, observedAt);
    await widgetRefresh;
  });
}
