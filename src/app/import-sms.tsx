import { useCategoryCatalog } from '@/hooks/use-category-catalog';
import { privateAlertFormatCopy } from '@/lib/private-alert-format-copy';
/**
 * Reading bank messages by hand.
 *
 * Runs the SAME pipeline as the automatic import on Home — scanInbox →
 * buildImportPlan → importBatch — and just makes the plan visible before it is
 * applied. Cards are attributed by their last four digits, duplicates are
 * skipped on the message fingerprint, and statements become card dues.
 *
 * TWO THINGS ON THIS SCREEN ARE PLATFORM-DEPENDENT, AND BOTH USED TO BE WRONG.
 *
 * It was called "Read my inbox" everywhere. iOS gives no app access to
 * Messages, so on iPhone that title described something the screen could not
 * do; what it actually offers there is a paste box.
 *
 * And pasting was behind the paywall. On Android that was survivable — the
 * inbox scan is right there — but on iPhone, where pasting is the ONLY
 * ingestion path that works without a Shortcut, it made the free tier of the
 * iPhone app strictly worse than the Android one at the same price. Pasting is
 * the user doing the work; Wafra charges for doing the work itself. See
 * `requiresPro` in lib/purchases.ts. The full inbox scan is still Pro, on the
 * platform that has one.
 */
import { ImportSteps } from '@/components/workflows/workflow-surfaces';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useRouter } from '@/hooks/use-app-router';
import * as Crypto from 'expo-crypto';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState as RNAppState,
  Linking,
  Platform,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { BandCount } from '@/components/capture/band-count';
import { ThemedText } from '@/components/themed-text';
import { SupplementImports } from '@/components/supplement-imports';
import { HistoryDetailsSheet } from '@/components/ios-message-setup/history-details-sheet';
import { BandScaffold, type BandNav } from '@/components/ui/band-scaffold';
import { EButton } from '@/components/ui/band/e-button';
import { StatTile, statTileColors } from '@/components/ui/band/stat-tile';
import { ConfirmSheet } from '@/components/ui/confirm-sheet';
import { Icon } from '@/components/ui/icon';
import { Block, Row, Section, SectionHeader } from '@/components/ui/layout';
import { Money } from '@/components/ui/money';
import { MerchantAvatar } from '@/components/ui/merchant-avatar';
import { PulseDot } from '@/components/ui/states';
import { CategoryTile } from '@/components/ui/tile';
import { Fonts, EASE, Motion, Radius, Spacing } from '@/constants/theme';
import { useBand } from '@/hooks/use-band';
import { useLargeTextLayout } from '@/hooks/use-large-text-layout';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useTheme } from '@/hooks/use-theme';
import { AmountsAlwaysShown } from '@/hooks/use-money-format';
import {
  buildImportPlan,
  countInboxMessages,
  isSmsScanningAvailable,
  requestSmsPermission,
  scanInbox,
  type DeclinedSms,
  type ImportPlan,
  type ScannedSms,
  type ScanProgressDetail,
} from '@/lib/auto-import';

import { shortDate } from '@/lib/format';
import {
  discardIosHistorySession,
  loadIosHistorySession,
  persistIosHistoryReviewCandidates,
  IosHistoryImportError,
  type LoadedIosHistorySession,
} from '@/lib/ios-history-import';
import {
  beginIosHistoryHandoffForOrigin,
  cancelIosHistoryHandoff,
  clearIosHistoryHandoff,
  clearIosHistoryReturnOrigin,
  confirmIosHistoryShortcutInstalled,
  createIosHistoryActionGuard,
  createIosHistoryOperationController,
  createIosHistorySnapshotGate,
  historyShortcutContinueUrl,
  historyShortcutInstallUrl,
  historyShortcutRunUrl,
  IOS_HISTORY_HANDOFF_TTL_MS,
  IOS_HISTORY_SHORTCUT_NAME,
  consumeIosHistoryReturnOrigin,
  iosHistoryCleanupStateAfterFailure,
  iosHistoryLoadFailureDisposition,
  iosHistorySetupStorageCoordinator,
  iosHistorySuccessRoute,
  iosHistorySourceCounts,
  loadIosHistorySetup,
  performIosHistoryAction,
  recoverIosHistoryHandoff,
  reconcileIosHistorySetup,
  resetIosHistorySetup,
  resolveIosHistoryCardState,
  validIosHistorySessionId,
  type IosHistoryCardState,
} from '@/lib/ios-history-setup';
import {
  dispatchIosMessageSetup,
  loadIosMessageSetupProgress,
  type IosMessageSetupStatus,
} from '@/lib/ios-message-onboarding';
import { BUNDLED_HISTORY_SHORTCUT_NAME, pagedHistoryEnabled } from '@/lib/ios-paged-setup';
import { isProActive, requiresPro } from '@/lib/purchases';
import { parsePastedBankAlerts } from '@/lib/launch-alert-parser';
import { stageWalletNearMatches } from '@/lib/wallet-near-match';
import { inspectUniversalBankEvent } from '@/lib/universal-parser';
import { createPrivateAlertFormatSession } from '@/lib/private-alert-format-runtime';
import { canEnrichPrivateFormatReview, privateAlertFormatReviewEvent } from '@/lib/private-alert-format-review';
import { activeCountryDateOrder } from '@/lib/country';
import { prepareUniversalReviewAlert, requiresReviewRetention, reviewClaimSourceKeys, reviewReceiptReleasesPage, settleReviewStage, type ReviewEntry } from '@/lib/alert-review-tray';
import { canonicalCaptureSourceKey } from '@/lib/capture-source-identity';
import { isDeliberateOtherTitle, PARSER_VERSION } from '@/lib/sms-parser';
import { collectLegacyReviewSourceKeys } from '@/lib/review-source-bindings';
import { buildTrackedBillBatch, ImportMoneyError } from '@/lib/import-plan';
import { inboxNamesFor } from '@/lib/inbox-names';
import { pasteOnlyDisclosure } from '@/lib/import-processing-disclosure';
import { ledgerMoneySpec } from '@/lib/ledger-money';
import { detectLaunchMarketFromAlert, ledgerCurrencyCode } from '@/lib/markets';
import { merchantLogoScope } from '@/lib/merchant-logo-scope';
import { pasteSampleForLedger } from '@/lib/paste-sample';
import { useStore } from '@/lib/store';
import { countingCaptureLedger, iosHistoryUsagePath } from '@/lib/usage-counts';
import { t, tf } from '@/lib/i18n';
import { motionAndroidCopy } from '@/lib/motion-android-copy';

interface PendingInboxResult {
  parsed: ScannedSms[];
  declined: DeclinedSms[];
  newestTs: number;
  parserRereadComplete: true;
  assertReviewRetention?: () => void;
}

class ReviewImportHold extends Error {
  constructor(readonly reason: 'review-capacity' | 'review-expired' | 'review-changed', readonly count = 1) {
    super(reason);
  }
}

interface PendingPasteSource {
  blocks: string[];
  parsed: ScannedSms[];
  plan: ImportPlan | null;
}

/** Only newly built paste objects are retired here; stored ledger rows stay owned by the store. */
function releasePendingPasteSource(pending: PendingPasteSource | null) {
  if (!pending) return;
  pending.blocks.fill(''); pending.blocks.length = 0;
  for (const row of pending.parsed) delete row.raw;
  pending.parsed.length = 0;
  if (pending.plan) {
    for (const row of pending.plan.batch.transactions) delete row.raw;
    for (const row of pending.plan.batch.updates ?? []) delete row.raw;
    for (const row of pending.plan.billDues) delete row.raw;
    for (const near of pending.plan.walletNearMatches) { delete near.row.raw; delete near.transaction.raw; }
    pending.plan = null;
  }
}

const EASING = Easing.bezier(EASE[0], EASE[1], EASE[2], EASE[3]);

const PREVIEW_LIMIT = 60;
const PANEL_HEIGHT = 186;
const HISTORY_SHORTCUT_INSTALL_URL = historyShortcutInstallUrl();

function withoutExistingBillReminders(plan: ImportPlan, existingTitles: string[]): ImportPlan {
  const existing = new Set(existingTitles.map((title) => title.trim().toLowerCase()));
  const billDues = plan.billDues.filter((due) => {
    const key = due.merchant.trim().toLowerCase();
    if (existing.has(key)) return false;
    // The Bill model currently has one row per merchant title. Keep the
    // review count identical to what confirmation can actually file.
    existing.add(key);
    return true;
  });
  if (billDues.length === plan.billDues.length) return plan;
  const allowed = new Set(billDues.map((due) => due.merchant.trim().toLowerCase()));
  return {
    ...plan,
    billDues,
    batch: {
      ...plan.batch,
      newBills: (plan.batch.newBills ?? []).filter((bill) =>
        allowed.has(bill.title.trim().toLowerCase())),
    },
  };
}

function plannedHistoryRows(plan: ImportPlan): number {
  return plan.txCount + plan.dueCount + plan.healedCount + plan.billDues.length;
}

async function historyNativeModule() {
  // Kept out of the module graph on Android at runtime: this Expo module has
  // an Apple implementation only, exactly like Find Message itself.
  return (await import('../../modules/wafra-message-history')).default;
}

/** Whether this build ships the History Shortcut file inside the app. */
async function bundledHistoryShortcut(): Promise<boolean> {
  try {
    const capture = (await import('../../modules/wafra-live-capture')).default;
    return typeof capture?.getHistoryShortcutURL === 'function';
  } catch { return false; }
}

/** The installed History Shortcut name: the bundled v8 file when this build ships it. */
async function historyShortcutName(): Promise<string> {
  return await bundledHistoryShortcut() ? BUNDLED_HISTORY_SHORTCUT_NAME : IOS_HISTORY_SHORTCUT_NAME;
}

/**
 * How many messages the user actually pasted, counted the way `pasteHint`
 * asks them to paste: one per blank-line-separated block. Used only to say
 * how many of them came back unreadable.
 */
function messageBlocks(input: string): number {
  const blocks = input
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean).length;
  // Something was pasted — the parse button is disabled otherwise — so the
  // floor is one. "0 messages in a format we do not know" is not an answer.
  return Math.max(1, blocks);
}

/**
 * What a paste that produced no plan actually was. `filed` means the parser
 * read it and the ledger already had every row; `unreadable` means the parser
 * could make nothing of it at all. Two different answers, and the screen used
 * to give neither.
 */
type PasteVerdict = { kind: 'filed' | 'unreadable'; count: number };

/**
 * Something this screen has to SAY, drawn rather than announced.
 *
 * All four of these were `Alert.alert(title, body)`. On react-native-web that
 * method is `static alert() {}` — no dialog, no console warning, no throw — so
 * a scan refused because the ledger had not hydrated, a denied SMS permission,
 * and an inbox with nothing new all reported themselves into a dialog that is
 * never drawn. The button consumed the tap and said nothing, and the only
 * available reading of that is that it is broken.
 *
 * None of them is a question: there is no second button and nothing to
 * confirm, so none of them wants a ConfirmSheet. They want to be visible,
 * which is what the paste verdict below already does with the same two lines.
 */
type Notice = { title: string; body: string };

/**
 * The loading state: skeleton lines under a scan line sweeping down them.
 * No spinner — a spinner says "wait", this says what is being read.
 */
function ScanPanel({ reducedMotion }: { reducedMotion: boolean }) {
  const band = useBand('flow');
  const y = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      y.value = 0.5;
      return;
    }
    y.value = withRepeat(withTiming(1, { duration: 2400, easing: EASING }), -1, false);
  }, [reducedMotion, y]);

  const line = useAnimatedStyle(() => ({ transform: [{ translateY: y.value * PANEL_HEIGHT }] }));

  return (
    <View testID="import-scan-panel" style={[styles.panel, { backgroundColor: band.tile }]}>
      {[0.82, 0.55, 0.7, 0.4, 0.88, 0.6, 0.35].map((w, i) => (
        <View
          key={i}
          style={[styles.panelLine, { width: `${w * 100}%`, backgroundColor: band.bandRule }]}
        />
      ))}
      <Animated.View style={[styles.scanLine, { backgroundColor: band.accent }, line]} />
    </View>
  );
}

/** Live scan figures reach the screen at most this often, however fast pages land. */
const PROGRESS_THROTTLE_MS = 250;

type ScanProgress = { scanned: number; found: number; detail?: ScanProgressDetail };

/**
 * How far through the inbox a watched Android read is, as a real share of a
 * native count of the messages it will read — only ever drawn when that count
 * exists. Updated per page without animation: the figure is the information.
 */
function ScanRing({ percent, fraction, caption }: { percent: string; fraction: number; caption: string }) {
  const band = useBand('flow');
  const size = 184;
  const stroke = 16;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.max(0, Math.min(1, fraction)));
  return (
    <View testID="import-scan-ring" style={styles.ring} importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden>
      <Svg width={size} height={size} style={styles.ringSvg}>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={band.tile} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={band.accent} strokeWidth={stroke} fill="none"
          strokeLinecap="round" strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </Svg>
      <View style={styles.ringCopy}>
        <BandCount value={percent} color={band.onBand} style={styles.ringFigure} />
        <ThemedText type="meta" style={[styles.ringCaption, { color: band.onBandSecondary }]}>{caption}</ThemedText>
      </View>
    </View>
  );
}

/** History-card states that finish an import already under way. */
const IOS_HISTORY_CARD_FINISHING: ReadonlySet<IosHistoryCardState> = new Set<IosHistoryCardState>(['review', 'running']);

export default function ImportSmsScreen() {
  const { categoryLabel } = useCategoryCatalog();
  const router = useRouter();
  const band = useBand('flow');
  const largeText = useLargeTextLayout();
  const reducedMotion = useReducedMotion();
  const { auto, manual, history: historyParam } = useLocalSearchParams<{
    auto?: string;
    manual?: string;
    history?: string;
  }>();
  // A forged Android deep link must remain the ordinary inbox/paste screen.
  // The native history session exists only in the Apple module graph.
  const history = Platform.OS === 'ios' ? historyParam : undefined;
  // Current builds install the bundled History Shortcut from the paging screen.
  const [bundledHistory, setBundledHistory] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let alive = true;
    void bundledHistoryShortcut().then((bundled) => { if (alive) setBundledHistory(bundled); });
    return () => { alive = false; };
  }, []);
  const usePagedHistory = Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) >= 26 &&
    pagedHistoryEnabled(bundledHistory);
  const { state, getStateSnapshot, getStateGeneration, importBatch, ensureDurable, stageReviewAlerts, recordUsageCounts } = useStore();
  // Anonymous usage counts (usage-counts.ts) of iPhone History: its new rows and Review items.
  // Its declines are not counted (a second run over the same messages would count them again),
  // nor are Android's full inbox re-read (a backfill, not live capture) or a pasted message.
  const historyCounted = useMemo(() => countingCaptureLedger({ getState: getStateSnapshot, importBatch, stageReviewAlerts, ensureDurable },
    iosHistoryUsagePath, recordUsageCounts), [ensureDurable, getStateSnapshot, importBatch, recordUsageCounts, stageReviewAlerts]);
  const focused = useIsFocused();

  // The sheet reads the ordinary surface tokens; the band is the green flow band.
  const theme = useTheme();

  const [text, setText] = useState('');
  const pasteRunning = useRef(false);
  const pasteOperation = useRef(0);
  const pasteMounted = useRef(true);
  const pasteFocused = useRef(focused);
  pasteFocused.current = focused;
  const pasteActive = useRef(RNAppState.currentState !== 'background' && RNAppState.currentState !== 'inactive');
  const pastePreview = useRef(false);
  const pendingPasteSource = useRef<PendingPasteSource | null>(null);
  // Kept only with the user's open paste form, never in ledger storage.
  const pasteIdentities = useRef({ input: '', ids: new Map<string, { nonce: string; observedAt: number }>() });
  const [pasteReviewIds, setPasteReviewIds] = useState<string[]>([]);
  const pasteReviewCount = state.reviewTray.pending.filter((entry) => pasteReviewIds.includes(entry.id) && entry.expiresAt > Date.now()).length;
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [scanning, setScanning] = useState(false);
  const [showManual, setShowManual] = useState(
    // iPhone opens on pasting: reading past texts through Shortcuts is an
    // experiment reached from Settings → Advanced, not this screen's lead.
    () => (manual === '1' && !history) || (!isSmsScanningAvailable() && !history),
  );
  useEffect(() => {
    // The same route can be reused while mounted. An explicit quick-paste
    // request reveals the form without starting or altering a history import.
    if (manual === '1' && !history) setShowManual(true);
  }, [manual, history]);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  // A native count of the inbox and how much of it the read has passed. Both
  // stay null (and the indicator indeterminate) unless the device answers.
  const [inboxTotal, setInboxTotal] = useState<number | null>(null);
  const [inboxPassed, setInboxPassed] = useState<number | null>(null);
  const progressGate = useRef<{
    last: number;
    timer: ReturnType<typeof setTimeout> | null;
    pending: ScanProgress | null;
    totalRequested: boolean;
    counting: boolean;
  }>({ last: 0, timer: null, pending: null, totalRequested: false, counting: false });
  useEffect(() => {
    // Every start and every end retires the previous reporter, so a throttled
    // flush or a late native count can never write into another run. A paste
    // (which sets `scanning` too) therefore never shows an earlier inbox
    // read's figures or rows.
    const gate = progressGate.current;
    if (gate.timer) clearTimeout(gate.timer);
    progressGate.current = { last: 0, timer: null, pending: null, totalRequested: false, counting: false };
    if (!scanning) return;
    setProgress(null);
    setInboxTotal(null);
    setInboxPassed(null);
  }, [scanning]);
  useEffect(() => () => {
    const gate = progressGate.current;
    if (gate.timer) clearTimeout(gate.timer);
  }, []);
  /**
   * The inbox scan's progress callback. Throttled so a fast run of pages
   * re-renders a few times a second at most; the latest figures always land.
   * The first call (permission is granted by then) asks for the native total;
   * each page asks how many messages are at or after the oldest one read.
   */
  const reportScanProgress = (scanned: number, found: number, detail?: ScanProgressDetail) => {
    const gate = progressGate.current;
    if (!gate.totalRequested) {
      gate.totalRequested = true;
      void countInboxMessages(0).then((total) => {
        if (progressGate.current === gate && total !== null && total > 0) setInboxTotal(total);
      });
    }
    const oldest = detail?.oldestInboxDateMs ?? null;
    if (oldest !== null && !gate.counting) {
      gate.counting = true;
      void countInboxMessages(0, oldest).then((passed) => {
        gate.counting = false;
        if (progressGate.current === gate && passed !== null) {
          setInboxPassed((current) => Math.max(current ?? 0, passed));
        }
      });
    }
    gate.pending = { scanned, found, detail };
    const flush = () => {
      gate.timer = null;
      gate.last = Date.now();
      if (gate.pending && progressGate.current === gate) setProgress(gate.pending);
      gate.pending = null;
    };
    const wait = PROGRESS_THROTTLE_MS - (Date.now() - gate.last);
    if (wait <= 0) flush();
    else if (!gate.timer) gate.timer = setTimeout(flush, wait);
  };
  const scanCopy = motionAndroidCopy(state.language);
  // Only the Android inbox read reports detail; a paste or an iPhone history
  // review keeps the plain counts it always had.
  const scanDetail = !history ? progress?.detail ?? null : null;
  // A real share of a native total, capped below 100 until the read ends
  // (bank-app notifications are still read after the last inbox page).
  const scanPercent = scanDetail && inboxTotal !== null
    ? Math.min(99, Math.floor((Math.min(inboxPassed ?? 0, inboxTotal) / inboxTotal) * 100))
    : null;
  const formatCount = (value: number) => value.toLocaleString('en-US');
  const [trackedBills, setTrackedBills] = useState<Set<number>>(new Set());
  const [skippedCount, setSkippedCount] = useState(0);
  const [pasteVerdict, setPasteVerdict] = useState<PasteVerdict | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const clearPasteSource = useCallback(() => {
    const wasRunning = pasteRunning.current;
    const hadPreview = pastePreview.current;
    pasteOperation.current++;
    releasePendingPasteSource(pendingPasteSource.current);
    pendingPasteSource.current = null;
    pasteIdentities.current.input = '';
    pasteIdentities.current.ids.clear();
    pasteRunning.current = false; pastePreview.current = false;
    if (!pasteMounted.current) return;
    setText(''); setPasteVerdict(null); setPasteReviewIds([]);
    if (hadPreview) setPlan(null);
    if (wasRunning) setScanning(false);
  }, []);
  useEffect(() => {
    pasteMounted.current = true;
    const subscription = RNAppState.addEventListener('change', next => {
      pasteActive.current = next === 'active';
      if (!pasteActive.current) clearPasteSource();
    });
    return () => { pasteMounted.current = false; clearPasteSource(); subscription.remove(); };
  }, [clearPasteSource]);
  useEffect(() => { if (!focused) clearPasteSource(); }, [focused, clearPasteSource]);
  const pasteStoreGeneration = getStateGeneration();
  useEffect(() => { clearPasteSource(); }, [pasteStoreGeneration, state.hydrated, state.privateAlertFormats, state.privateMode, clearPasteSource]);
  const [historyLeaveSession, setHistoryLeaveSession] = useState<string | null>(null);
  const pendingHistoryLeave = useRef<string | null>(null);
  const activeHistoryReview = useRef<string | null | undefined>(history);
  activeHistoryReview.current = history;
  useEffect(() => {
    activeHistoryReview.current = history;
    return () => {
      activeHistoryReview.current = null;
      pendingHistoryLeave.current = null;
    };
  }, [history]);
  const [applying, setApplying] = useState(false);
  const [historyResult, setHistoryResult] = useState<LoadedIosHistorySession | null>(null);
  const [historySourceSummary, setHistorySourceSummary] = useState<{
    understood: number;
    unread: number;
    alreadyFiled: number;
    notAlreadyFiled: number;
  } | null>(null);
  const [pendingInboxResult, setPendingInboxResult] = useState<PendingInboxResult | null>(null);
  const [pendingScanCommit, setPendingScanCommit] = useState<(() => Promise<void>) | null>(null);
  const [historyAttempt, setHistoryAttempt] = useState(0);
  const [historyCapacityWaiting, setHistoryCapacityWaiting] = useState(false);
  const [historyCommitState, setHistoryCommitState] = useState<
    | 'idle'
    | 'writing'
    | 'storage-failed'
    | 'cleanup-failed'
    | 'source-retained'
    | 'source-discarded'
    | 'source-cleanup-failed'
    | 'cancel-cleanup-failed'
  >('idle');
  const [historySetup, setHistorySetup] = useState({
    installed: false,
    handoffStartedAt: null as number | null,
  });
  const [historyHandoffExpired, setHistoryHandoffExpired] = useState(false);
  const [historyInstallOpened, setHistoryInstallOpened] = useState(false);
  const [historyActionBusy, setHistoryActionBusy] = useState(false);
  const [historyDetailsVisible, setHistoryDetailsVisible] = useState(false);
  const started = useRef(false);
  const processedHistory = useRef<string | null>(null);
  // State updates are not synchronous enough to protect a write/cleanup
  // critical section from a second tap. This latch is.
  const historyOperationLocked = useRef(false);
  const historyOperationController = useRef(createIosHistoryOperationController()).current;
  const historyActionGuard = useRef(createIosHistoryActionGuard()).current;
  const historySnapshotGate = useRef(createIosHistorySnapshotGate());

  const historyCardState: IosHistoryCardState = resolveIosHistoryCardState({
    platform: Platform.OS,
    version: Platform.Version,
    installUrl: HISTORY_SHORTCUT_INSTALL_URL,
    installed: historySetup.installed,
    handoffStartedAt: historySetup.handoffStartedAt,
    historySessionId: history,
  });
  // The iPhone history card only finishes an import already under way (a
  // returned session to review, or a handoff still running). Starting one
  // lives in Settings → Advanced, because statements are the supported path.
  const showIosHistoryCard = Platform.OS === 'ios' && IOS_HISTORY_CARD_FINISHING.has(historyCardState);

  useEffect(() => {
    const gate = createIosHistorySnapshotGate();
    historySnapshotGate.current = gate;
    return () => gate.close();
  }, []);

  const refreshHistorySetup = useCallback(async () => {
    if (Platform.OS !== 'ios') return;
    const applySnapshot = (snapshot: Awaited<ReturnType<typeof loadIosHistorySetup>>) => {
      setHistorySetup({
        installed: snapshot.installed,
        handoffStartedAt: snapshot.handoffStartedAt,
      });
      if (snapshot.expired) setHistoryHandoffExpired(true);
    };
    try {
      await iosHistorySetupStorageCoordinator.runLatest(
        historySnapshotGate.current,
        async () => {
          const native = await historyNativeModule();
          return reconcileIosHistorySetup({
            historySessionId: history,
            native,
          });
        },
        ({ snapshot, recoveredSessionId }) => {
          applySnapshot(snapshot);
          if (recoveredSessionId) {
            router.replace({
              pathname: '/import-sms',
              params: { history: recoveredSessionId },
            });
          }
        },
      );
    } catch {
      setNotice({ title: t('historyImportFailed'), body: t('historySetupStateFailed') });
    }
  }, [history, router]);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    void refreshHistorySetup();
    const subscription = RNAppState.addEventListener('change', (next) => {
      if (next === 'active') void refreshHistorySetup();
    });
    return () => {
      historySnapshotGate.current.invalidate();
      subscription.remove();
    };
  }, [refreshHistorySetup]);

  useEffect(() => {
    const startedAt = historySetup.handoffStartedAt;
    if (startedAt === null) return;
    const remaining = Math.max(0, startedAt + IOS_HISTORY_HANDOFF_TTL_MS - Date.now());
    const timeout = setTimeout(() => {
      void refreshHistorySetup();
    }, remaining);
    return () => {
      clearTimeout(timeout);
      historySnapshotGate.current.invalidate();
    };
  }, [historySetup.handoffStartedAt, refreshHistorySetup]);

  const performSetupAction = async (action: () => Promise<void>) => {
    const outcome = await performIosHistoryAction(historyActionGuard, async () => {
      setHistoryActionBusy(true);
      setNotice(null);
      try {
        await action();
      } finally {
        setHistoryActionBusy(false);
      }
    }, () => historySnapshotGate.current.invalidate());
    if (outcome === 'failed') {
      setNotice({ title: t('historyImportFailed'), body: t('historySetupStateFailed') });
    }
    return outcome;
  };

  const openHistoryInstall = async (reinstall = false) => {
    if (!HISTORY_SHORTCUT_INSTALL_URL) return;
    await performSetupAction(async () => {
      if (reinstall) {
        await iosHistorySetupStorageCoordinator.run(() => resetIosHistorySetup());
        setHistorySetup({ installed: false, handoffStartedAt: null });
        setHistoryHandoffExpired(false);
      }
      setHistoryInstallOpened(true);
      await Linking.openURL(HISTORY_SHORTCUT_INSTALL_URL);
    });
  };

  const confirmHistoryInstall = async () => {
    await performSetupAction(async () => {
      await iosHistorySetupStorageCoordinator.run(
        () => confirmIosHistoryShortcutInstalled(),
      );
      setHistorySetup((current) => ({ ...current, installed: true }));
      setHistoryInstallOpened(false);
      setHistoryHandoffExpired(false);
    });
  };

  const openHistoryRun = async (newHandoff: boolean) => {
    await performSetupAction(async () => {
      if (newHandoff) {
        const startedAt = Date.now();
        await iosHistorySetupStorageCoordinator.run(
          () => beginIosHistoryHandoffForOrigin('import', startedAt),
        );
        setHistorySetup((current) => ({ ...current, handoffStartedAt: startedAt }));
        setHistoryHandoffExpired(false);
      }
      try {
        // Continue returns to the pending Shortcuts run; invoking run-shortcut
        // again would start a second retained-message import.
        await Linking.openURL(newHandoff ? historyShortcutRunUrl() : historyShortcutContinueUrl());
      } catch (error) {
        if (newHandoff) {
          await iosHistorySetupStorageCoordinator.run(
            () => Promise.all([
              clearIosHistoryHandoff(),
              clearIosHistoryReturnOrigin(),
            ]).then(() => undefined),
          );
          setHistorySetup((current) => ({ ...current, handoffStartedAt: null }));
        }
        throw error;
      }
    });
  };

  const cancelHistoryHandoff = async () => {
    await performSetupAction(async () => {
      const native = await historyNativeModule();
      await cancelIosHistoryHandoff({
        recover: () => recoverIosHistoryHandoff(
          historySetup.handoffStartedAt,
          native,
        ),
        discard: (sessionId) => discardIosHistorySession(native, sessionId),
        clearHandoff: () => iosHistorySetupStorageCoordinator.run(
          () => clearIosHistoryHandoff(),
        ),
      });
      setHistorySetup((current) => ({ ...current, handoffStartedAt: null }));
      setHistoryHandoffExpired(false);
      await finishHistoryReview('skipped');
    });
  };

  const historyCardPrimaryAction = () => {
    if (historyCardState === 'unsupported') {
      setShowManual(true);
      return;
    }
    if (historyCardState === 'needs-install') {
      void (historyInstallOpened ? confirmHistoryInstall() : openHistoryInstall());
      return;
    }
    if (historyCardState === 'ready') {
      void openHistoryRun(true);
      return;
    }
    if (historyCardState === 'running') void openHistoryRun(false);
  };

  const showReviewRetentionHold = (error: unknown): boolean => {
    if (!(error instanceof ReviewImportHold)) return false;
    setPlan(null);
    setHistoryCommitState('idle');
    setHistoryCapacityWaiting(error.reason === 'review-capacity');
    setNotice(error.reason === 'review-capacity'
      ? { title: t('historyImportReviewReady'), body: t('historyReviewCapacityBody') }
      : { title: t('historyImportFailed'), body: t('genericSourceChanged') });
    return true;
  };

  const runScan = async () => {
    // The plan's duplicate checks read state.transactions, so scanning before
    // the ledger has loaded imports the whole inbox a second time.
    if (!state.hydrated) {
      setNotice({ title: t('importOneMoment'), body: t('dataStillLoading') });
      return;
    }
    // The scan is Wafra reading a whole inbox on its own — the paid half.
    // Asked through requiresPro() rather than inline so the free/paid line
    // lives in one place and stays the same on both platforms.
    if (requiresPro('inboxScan') && !isProActive(state)) {
      router.push('/pro');
      return;
    }
    clearPasteSource();
    setScanning(true);
    setProgress(null);
    setPasteVerdict(null);
    setNotice(null);
    setPendingInboxResult(null);
    setPendingScanCommit(null);
    setPlan(null);
    setHistoryCapacityWaiting(false);
    const generation = getStateGeneration();
    const assertSameLedger = () => {
      if (!pasteMounted.current || getStateGeneration() !== generation || !getStateSnapshot().hydrated) {
        throw new ReviewImportHold('review-changed');
      }
    };
    try {
      const granted = await requestSmsPermission();
      if (!granted) {
        setNotice({
          title: t('smsPermissionNeeded'),
          body: t('smsPermissionNeededBody'),
        });
        return;
      }
      assertSameLedger();
      // Full history: fingerprints make rescans safe (no duplicates).
      const {
        parsed,
        reviewCandidates,
        reviewSourceBindings,
        newestTs,
        declined,
        inboxHistoryComplete,
        deferredInboxReviews,
        skippedKnownInboxReviewSourceKeys = [],
        commit,
      } = await scanInbox(0, state.merchantOverrides, (scanned, found, detail) =>
        reportScanProgress(scanned, found, detail), undefined, {
          legacyReviewSourceKeys: collectLegacyReviewSourceKeys(getStateSnapshot()),
          knownReviewSourceKeys: reviewClaimSourceKeys(getStateSnapshot().reviewTray, Date.now()),
          inboxNames: inboxNamesFor(getStateSnapshot()),
        });
      assertSameLedger();
      const reviewReceipt = stageReviewAlerts(reviewCandidates, undefined, reviewSourceBindings, 'hold-source');
      await settleReviewStage(reviewCandidates, reviewReceipt);
      const assertReviewRetention = () => {
        assertSameLedger();
        const outcomes = reviewReceipt.retention?.() ?? [];
        const unresolved = reviewCandidates.filter(requiresReviewRetention).map(item =>
          outcomes.find(entry => entry.sourceKey === canonicalCaptureSourceKey(item.sourceKey, item.observedAt)))
          .filter(entry => !entry || !reviewReceiptReleasesPage(entry.outcome));
        const claims = new Set(reviewReceipt.retainedSourceKeys?.() ?? []);
        if (deferredInboxReviews || unresolved.length ||
            skippedKnownInboxReviewSourceKeys.some(key => !claims.has(canonicalCaptureSourceKey(key)))) {
          throw new ReviewImportHold('review-capacity');
        }
      };
      const commitRetained = async () => { assertReviewRetention(); await commit(); };
      assertReviewRetention();
      // `declined` carried through, exactly as the automatic path does. Without
      // it this screen — the one a user reaches BECAUSE something looks wrong —
      // is the one path that cannot clear a refused transaction the ledger
      // recorded as spending.
      // Possible Apple Pay duplicates go to Review now: an up-to-date scan
      // below commits the source without importing anything.
      const staged = stageWalletNearMatches(
        buildImportPlan(parsed, getStateSnapshot(), newestTs, new Date(), declined),
        () => getStateSnapshot().reviewTray, (items) => stageReviewAlerts(items, undefined, undefined, 'hold-source'));
      const p = staged.plan;
      await staged.settle();
      assertReviewRetention();
      if (!inboxHistoryComplete) throw new Error('sms_history_incomplete');
      p.batch.parserRereadComplete = true;
      const completedInbox: PendingInboxResult = {
        parsed,
        declined,
        newestTs,
        parserRereadComplete: true,
        assertReviewRetention,
      };
      const txLike = parsed.filter((x) => x.kind === 'transaction' || x.kind === 'cardPayment');
      setSkippedCount(Math.max(0, txLike.length - p.txCount));
      setPlan(p);
      setTrackedBills(new Set());
      if (p.txCount === 0 && p.dueCount === 0 && p.billDues.length === 0 && p.healedCount === 0) {
        await importBatch(p.batch).durable;
        await commitRetained();
        setNotice({ title: t('upToDate'), body: t('inboxAlreadyFiled') });
        setPendingScanCommit(null);
      } else {
        setPendingInboxResult(completedInbox);
        setPendingScanCommit(() => commitRetained);
      }
    } catch (error) {
      if (showReviewRetentionHold(error)) return;
      if (!(error instanceof ImportMoneyError)) throw error;
      setPlan(null);
      setNotice({ title: t('importMoneyMismatchTitle'), body: t('importMoneyMismatchBody') });
    } finally {
      setScanning(false);
    }
  };

  /**
   * Free, on every platform. The user is holding the message; all Wafra does
   * is read it better than they would type it.
   */
  const runParse = async (input: string) => {
    if (pasteRunning.current || !pasteMounted.current || !pasteFocused.current || !pasteActive.current) return;
    if (!state.hydrated) {
      setNotice({ title: t('importOneMoment'), body: t('dataStillLoading') });
      return;
    }
    pasteRunning.current = true;
    pastePreview.current = true;
    const run = ++pasteOperation.current;
    const storeGeneration = getStateGeneration();
    const formats = getStateSnapshot().privateAlertFormats;
    const cancelled = () => !pasteMounted.current || !pasteFocused.current || !pasteActive.current ||
      run !== pasteOperation.current || storeGeneration !== getStateGeneration() ||
      !getStateSnapshot().hydrated || getStateSnapshot().privateAlertFormats !== formats;
    const formatSession = createPrivateAlertFormatSession({ country: state.country ?? null,
      dateOrder: activeCountryDateOrder(), cancelled });
    const current = () => !cancelled() && formatSession.isCurrent();
    if (pasteIdentities.current.input !== input) pasteIdentities.current = { input, ids: new Map() };
    setScanning(true);
    setPlan(null);
    setPasteVerdict(null);
    setPasteReviewIds([]);
    try {
      setNotice(null);
      setPendingInboxResult(null);
      // Pasting starts a separate preview; its later save cannot acknowledge a
      // previously abandoned inbox scan whose rows were never committed.
      setPendingScanCommit(null);
      // Deliberately NO isProActive gate here. Pasting is the only ingestion
      // path an iPhone has without a Shortcut, so paywalling it charged an
      // iPhone user for the privilege of doing the work by hand that an Android
      // user gets automatically. Pasting is `manual` capture, and
      // requiresPro('manual') is false on every platform by design.
      const refusedBlocks: string[] = [];
      const parsed: ScannedSms[] = parsePastedBankAlerts(input, state.merchantOverrides, (source) => refusedBlocks.push(source));
      const pastedCount = messageBlocks(input);
      // The form owns the only full input reference across secure IO. Its
      // lifecycle cleanup can release the source without waiting for that IO.
      input = '';
      pendingPasteSource.current = { blocks: refusedBlocks, parsed, plan: null };
      let p: ImportPlan;
      try {
        p = buildImportPlan(parsed, state, state.lastScanTs);
      } catch (error) {
        if (!(error instanceof ImportMoneyError)) throw error;
        setPlan(null);
        setPasteVerdict(null);
        setSkippedCount(0);
        setNotice({ title: t('importMoneyMismatchTitle'), body: t('importMoneyMismatchBody') });
        return;
      }
      pendingPasteSource.current.plan = p;
      const reviews: ReviewEntry[] = [];
      const observedAt = Date.now();
      for (let index = 0; index < refusedBlocks.length; index++) {
        if (!current()) { if (run === pasteOperation.current) clearPasteSource(); return; }
        let event = inspectUniversalBankEvent(refusedBlocks[index], { dateOrder: activeCountryDateOrder() });
        if (event.decision !== 'review') continue;
        // Pasted text has no provider GUID. This opaque proposal identity is
        // deliberately not presented as a native Message identity.
        const identity = pasteIdentities.current.ids.get(refusedBlocks[index]) ?? { nonce: Crypto.randomUUID().replace(/-/g, ''), observedAt };
        pasteIdentities.current.ids.set(refusedBlocks[index], identity);
        if (canEnrichPrivateFormatReview(event) && !['AE', 'SA'].includes(state.country ?? '') &&
            !detectLaunchMarketFromAlert(refusedBlocks[index], '')) {
          // This getter captures the block index and mutable form buffer,
          // never a copy of the source while the device key is being read.
          const match = await formatSession.readFromSource(() => {
            const source = pendingPasteSource.current?.blocks[index];
            return source && current() ? { source, sender: '', observedAt: identity.observedAt } : null;
          });
          if (!current()) { if (run === pasteOperation.current) clearPasteSource(); return; }
          if (match) event = privateAlertFormatReviewEvent(refusedBlocks[index], '', identity.observedAt, match,
            { country: state.country ?? null, dateOrder: activeCountryDateOrder() }) ?? event;
        }
        const nonce = identity.nonce;
        const item = prepareUniversalReviewAlert({
          id: 'paste_review_id_' + nonce, sourceKey: 'paste_review_source_' + nonce,
          observedAt: identity.observedAt, channel: 'paste', parserVersion: PARSER_VERSION, event,
        });
        if (item) reviews.push(item);
      }
      if (!current()) { if (run === pasteOperation.current) clearPasteSource(); return; }
      if (reviews.length > 0) {
        const receipt = stageReviewAlerts(reviews);
        await receipt.durable;
        if (!current()) { if (run === pasteOperation.current) clearPasteSource(); return; }
        setPasteReviewIds(reviews.map((entry) => entry.id));
      }
      const txLike = parsed.filter((x) => x.kind === 'transaction' || x.kind === 'cardPayment');
      const skipped = Math.max(0, txLike.length - p.txCount);
      setSkippedCount(skipped);
      setTrackedBills(new Set());
      // A plan with nothing in it is not a plan, and rendering one as if it were
      // is how an unreadable paste dead-ended: a strip reading "0 matched ·
      // 0 cards · 0 unread", no preview, no footer button, no explanation — and
      // <SupplementImports /> gone, because that block is gated on `plan ===
      // null`. The relay, forwarded-email and PDF routes disappeared at the
      // exact moment they were the only thing left to offer. The scan path has
      // said "up to date" on an empty result for a long time; the paste path
      // needs the same courtesy, and one more verdict than the scan has: a
      // message the parser could make nothing of is not a message already filed.
      if (p.txCount === 0 && p.dueCount === 0 && p.billDues.length === 0 && p.healedCount === 0) {
        setPlan(null);
        setPasteVerdict(reviews.length > 0 ? null :
          skipped > 0
            ? { kind: 'filed', count: skipped }
            : { kind: 'unreadable', count: pastedCount },
        );
        return;
      }
      setPasteVerdict(null);
      setPlan(p);
    } catch {
      if (!current()) { if (run === pasteOperation.current) clearPasteSource(); return; }
      setPlan(null);
      setNotice({ title: t('genericReviewTitle'), body: t('genericReviewSaveFailed') });
    } finally {
      if (run === pasteOperation.current) {
        pendingPasteSource.current?.blocks.fill('');
        if (pendingPasteSource.current) pendingPasteSource.current.blocks.length = 0;
        pendingPasteSource.current = null;
        pasteRunning.current = false;
        setScanning(false);
      }
    }
  };

  const discardHistorySession = async () => {
    if (!validIosHistorySessionId(history) || Platform.OS !== 'ios') return;
    const native = await historyNativeModule();
    await discardIosHistorySession(native, history);
  };

  const returnToHistoryOrigin = useCallback(async () => {
    try {
      const setupProgress = await loadIosMessageSetupProgress();
      const returnOrigin = await iosHistorySetupStorageCoordinator.run(
        () => consumeIosHistoryReturnOrigin(),
      );
      router.replace(iosHistorySuccessRoute(setupProgress, returnOrigin));
    } catch {
      router.replace('/');
    }
  }, [router]);

  const finishHistoryReview = useCallback(async (
    status: Extract<IosMessageSetupStatus, 'complete' | 'skipped'>,
  ) => {
    try {
      await iosHistorySetupStorageCoordinator.run(
        () => clearIosHistoryHandoff(),
      );
      const setupProgress = await dispatchIosMessageSetup({
        type: 'history-status-changed',
        status,
      });
      const returnOrigin = await iosHistorySetupStorageCoordinator.run(
        () => consumeIosHistoryReturnOrigin(),
      );
      router.replace(iosHistorySuccessRoute(setupProgress, returnOrigin));
    } catch {
      setNotice({ title: t('historyImportFailed'), body: t('historySetupStateFailed') });
    }
  }, [router]);

  const leaveScreen = async () => {
    if (applying || historyOperationLocked.current) return;
    if (!history || !validIosHistorySessionId(history)) {
      if (historyOperationLocked.current) return;
      router.back();
      return;
    }
    // A failed SQLCipher write has already updated in-memory state. Keep the
    // protected source session so recovery after restart remains possible.
    if (historyCommitState === 'storage-failed') {
      setNotice({ title: t('historyStorageFailed'), body: t('historyStorageFailedBody') });
      return;
    }
    const result = await historyOperationController.discard(discardHistorySession);
    // A completed cancellation belongs to the review that requested it.
    // Do not mark or navigate over a new review opened during native cleanup.
    if (activeHistoryReview.current !== history) return;
    if (result === 'busy') return;
    if (result === 'complete') {
      await finishHistoryReview('skipped');
      return;
    }
    const nextState = iosHistoryCleanupStateAfterFailure(historyCommitState);
    setHistoryCommitState(nextState);
    setNotice({
      title: nextState === 'cleanup-failed' ? t('historyCleanupFailed') : t('historyImportFailed'),
      body: nextState === 'cleanup-failed'
        ? t('historyCleanupFailedBody')
        : nextState === 'source-cleanup-failed'
          ? t('historySourceCleanupFailed')
          : t('historyCancelCleanupFailed'),
    });
  };

  const requestLeaveScreen = () => {
    if (applying || historyOperationLocked.current) return;
    if (Platform.OS === 'ios' && validIosHistorySessionId(history) &&
      historyCommitState !== 'storage-failed') {
      pendingHistoryLeave.current = history;
      setHistoryLeaveSession(history);
      return;
    }
    void leaveScreen();
  };

  const confirmLeaveHistory = () => {
    const confirmedSession = pendingHistoryLeave.current;
    pendingHistoryLeave.current = null;
    setHistoryLeaveSession(null);
    if (confirmedSession === null || confirmedSession !== activeHistoryReview.current) return;
    void leaveScreen();
  };

  const leaveProtectedSessionForExpiry = () => {
    // A native deletion or encrypted-write failure must not trap the user on
    // an uncloseable route. The source remains under complete file protection
    // and the native store will purge it after the documented TTL.
    void returnToHistoryOrigin();
  };

  const trackReminder = async (reminder: ScannedSms, index: number) => {
    if (applying || historyOperationLocked.current) return;
    historyOperationLocked.current = true;
    setApplying(true);
    setNotice(null);
    try {
      const batch = buildTrackedBillBatch(reminder, state);
      if (!batch) return;
      await importBatch(batch).durable;
      setTrackedBills((current) => new Set(current).add(index));
    } catch (error) {
      const mismatch = error instanceof ImportMoneyError;
      setNotice({
        title: t(mismatch ? 'importMoneyMismatchTitle' : 'historyStorageFailed'),
        body: t(mismatch ? 'importMoneyMismatchBody' : 'importStorageFailedBody'),
      });
    } finally {
      historyOperationLocked.current = false;
      setApplying(false);
    }
  };

  // Fail closed: an iOS History session is staged with receipts, so a missing
  // barrier must stop the discard instead of silently skipping the check.
  const requireHistoryRetentionBarrier = async (loaded: LoadedIosHistorySession | null) => {
    const barrier = loaded?.verifyReviewRetention;
    if (!barrier) throw new Error('review_retention_barrier_unavailable');
    await barrier();
  };

  const applyPlan = async () => {
    if (!plan || applying || (!history && historyOperationLocked.current)) return;
    if (!history) historyOperationLocked.current = true;
    setApplying(true);
    setNotice(null);
    setHistoryCommitState('writing');
    // A live alert may land while this review is open. Rebuild against the
    // latest state at the moment of confirmation so history/live overlap does
    // not become two entries merely because the preview was old.
    let currentPlan: ImportPlan;
    try {
      currentPlan = historyResult
      ? withoutExistingBillReminders(
          buildImportPlan(historyResult.parsed, state, 0, new Date(), historyResult.declined),
          state.bills.map((bill) => bill.title),
        )
      : pendingInboxResult
        ? buildImportPlan(
            pendingInboxResult.parsed,
            state,
            pendingInboxResult.newestTs,
            new Date(),
            pendingInboxResult.declined,
          )
        : plan;
      if (!history) pendingInboxResult?.assertReviewRetention?.();
    } catch (error) {
      setApplying(false);
      historyOperationLocked.current = false;
      if (showReviewRetentionHold(error)) return;
      if (!(error instanceof ImportMoneyError)) throw error;
      setHistoryCommitState(history ? 'source-retained' : 'idle');
      setNotice({ title: t('importMoneyMismatchTitle'), body: t('importMoneyMismatchBody') });
      return;
    }
    // Possible Apple Pay duplicates are staged for Review in this same turn as
    // the import below and settled before the source is committed/discarded.
    let nearMatchSettle: () => Promise<void>;
    try {
      const ledger = history ? historyCounted : { stageReviewAlerts };
      const staged = stageWalletNearMatches(
        currentPlan, () => getStateSnapshot().reviewTray, (items) => ledger.stageReviewAlerts!(items, undefined, undefined, 'hold-source'));
      currentPlan = staged.plan;
      nearMatchSettle = staged.settle;
      if (!history) pendingInboxResult?.assertReviewRetention?.();
    } catch (error) {
      setApplying(false);
      historyOperationLocked.current = false;
      if (showReviewRetentionHold(error)) return;
      setHistoryCommitState(history ? 'source-retained' : 'idle');
      setNotice({ title: t('historyStorageFailed'), body: t(history ? 'historyStorageFailedBody' : 'importStorageFailedBody') });
      return;
    }
    if (!history && pendingInboxResult?.parserRereadComplete) {
      currentPlan.batch.parserRereadComplete = true;
    }
    if (history) {
      const emptyPlan = plannedHistoryRows(currentPlan) === 0;
      const result = await historyOperationController.finalize({
        save: async () => {
          setPlan(null);
          if (emptyPlan) {
            await ensureDurable();
            await nearMatchSettle();
            return;
          }
          const receipt = historyCounted.importBatch(currentPlan.batch);
          await receipt.durable;
          await nearMatchSettle();
        },
        discard: async () => {
          await requireHistoryRetentionBarrier(historyResult);
          await discardHistorySession();
        },
      });
      if (result === 'busy') {
        setApplying(false);
        return;
      }
      if (result === 'complete') {
        // A Shortcut deep link can cold-open this route without a previous
        // Wafra screen in the stack. `back()` then has nowhere to go and
        // leaves the completed review visible. Replace explicitly so a
        // durable save always lands on Home.
        await finishHistoryReview('complete');
      } else {
        if (result === 'save-failed') {
          setHistoryCommitState('storage-failed');
          setNotice({ title: t('historyStorageFailed'), body: t('historyStorageFailedBody') });
        } else {
          setHistoryCommitState('cleanup-failed');
          setNotice({ title: t('historyCleanupFailed'), body: t('historyCleanupFailedBody') });
        }
      }
      setApplying(false);
      return;
    }
    if (
      currentPlan.txCount === 0 &&
      currentPlan.dueCount === 0 &&
      currentPlan.healedCount === 0 &&
      currentPlan.billDues.length === 0
    ) {
      setPlan(null);
      setHistoryCommitState('idle');
      if (pendingScanCommit) {
        try {
          if (pendingInboxResult?.parserRereadComplete) {
            await importBatch(currentPlan.batch).durable;
          }
          await nearMatchSettle();
          // The preview became a no-op because a concurrent live capture
          // durably filed the same rows. They are now safe to retire from the
          // native encrypted queue even though this confirmation has no new
          // ledger batch of its own.
          await pendingScanCommit();
          setPendingScanCommit(null);
        } catch (error) {
          historyOperationLocked.current = false;
          if (showReviewRetentionHold(error)) { setApplying(false); return; }
          setNotice({
            title: t('notificationCleanupFailedTitle'),
            body: t('notificationCleanupFailedBody'),
          });
          setApplying(false);
          return;
        }
      }
      try {
        await nearMatchSettle();
        await discardHistorySession();
        router.back();
      } catch {
        historyOperationLocked.current = false;
        setHistoryCommitState('cleanup-failed');
        setNotice({ title: t('historyCleanupFailed'), body: t('historyCleanupFailedBody') });
      } finally {
        setApplying(false);
      }
      return;
    }
    try {
      const receipt = importBatch(currentPlan.batch);
      // Dispatch happened synchronously. Remove the button now: retrying this
      // same plan would mint new transaction IDs even if the durable write or
      // the later source cleanup fails.
      setPlan(null);
      await receipt.durable;
      await nearMatchSettle();
    } catch (error) {
      historyOperationLocked.current = false;
      setHistoryCommitState(error instanceof ImportMoneyError ? (history ? 'source-retained' : 'idle') : 'storage-failed');
      setNotice({
        title: t(error instanceof ImportMoneyError ? 'importMoneyMismatchTitle' : 'historyStorageFailed'),
        body: error instanceof ImportMoneyError ? t('importMoneyMismatchBody')
          : history ? t('historyStorageFailedBody') : t('importStorageFailedBody'),
      });
      setApplying(false);
      return;
    }
    if (pendingScanCommit) {
      try {
        await pendingScanCommit();
        setPendingScanCommit(null);
      } catch (error) {
        historyOperationLocked.current = false;
        if (showReviewRetentionHold(error)) { setApplying(false); return; }
        setNotice({
          title: t('notificationCleanupFailedTitle'),
          body: t('notificationCleanupFailedBody'),
        });
        setApplying(false);
        return;
      }
    }
    try {
      await discardHistorySession();
      router.back();
    } catch {
      historyOperationLocked.current = false;
      setHistoryCommitState('cleanup-failed');
      setNotice({ title: t('historyCleanupFailed'), body: t('historyCleanupFailedBody') });
    }
    setApplying(false);
  };

  const retrySecureSave = async () => {
    if (applying || (!history && historyOperationLocked.current)) return;
    if (!history) historyOperationLocked.current = true;
    setApplying(true);
    if (history) {
      const result = await historyOperationController.finalize({
        save: ensureDurable,
        discard: async () => {
          await requireHistoryRetentionBarrier(historyResult);
          await discardHistorySession();
        },
      });
      if (result === 'busy') {
        setApplying(false);
        return;
      }
      if (result === 'complete') {
        await finishHistoryReview('complete');
      } else {
        if (result === 'save-failed') {
          setHistoryCommitState('storage-failed');
          setNotice({ title: t('historyStorageFailed'), body: t('historyStorageFailedBody') });
        } else {
          setHistoryCommitState('cleanup-failed');
          setNotice({ title: t('historyCleanupFailed'), body: t('historyCleanupFailedBody') });
        }
      }
      setApplying(false);
      return;
    }
    try {
      await ensureDurable();
    } catch {
      historyOperationLocked.current = false;
      setNotice({
        title: t('historyStorageFailed'),
        body: history ? t('historyStorageFailedBody') : t('importStorageFailedBody'),
      });
      setApplying(false);
      return;
    }
    if (!history && pendingScanCommit) {
      try {
        await pendingScanCommit();
        setPendingScanCommit(null);
      } catch (error) {
        historyOperationLocked.current = false;
        if (showReviewRetentionHold(error)) { setApplying(false); return; }
        setNotice({
          title: t('notificationCleanupFailedTitle'),
          body: t('notificationCleanupFailedBody'),
        });
        setApplying(false);
        return;
      }
    }
    try {
      await discardHistorySession();
      router.back();
    } catch {
      historyOperationLocked.current = false;
      setHistoryCommitState('cleanup-failed');
      setNotice({ title: t('historyCleanupFailed'), body: t('historyCleanupFailedBody') });
    }
    setApplying(false);
  };

  useEffect(() => {
    if (auto === '1' && manual !== '1' && isSmsScanningAvailable() && !started.current) {
      started.current = true;
      runScan();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (
      !history ||
      Platform.OS !== 'ios' ||
      !state.hydrated ||
      processedHistory.current === `${history}:${historyAttempt}`
    ) return;
    processedHistory.current = `${history}:${historyAttempt}`;
    let active = true;
    const load = async () => {
      const historyGeneration = getStateGeneration();
      let coordinatorLoaded = false;
      setScanning(true);
      setProgress(null);
      setNotice(null);
      setPasteVerdict(null);
      setPlan(null);
      setHistoryResult(null);
      setHistoryCapacityWaiting(false);
      setHistorySourceSummary(null);
      setShowManual(false);
      setHistoryCommitState('idle');
      try {
        if (!validIosHistorySessionId(history)) {
          const shortcut = await historyShortcutName();
          if (!active) return;
          setNotice({
            title: t('historyImportInvalid'),
            body: tf('historyImportInvalidBody', { shortcut }),
          });
          return;
        }
        const native = await historyNativeModule();
        const result = await loadIosHistorySession({
          sessionId: history,
          native,
          overrides: state.merchantOverrides,
          stageReviews: historyCounted.stageReviewAlerts!,
          knownReviewSourceKeys: reviewClaimSourceKeys(getStateSnapshot().reviewTray, Date.now()),
          cancelled: () => !active || getStateGeneration() !== historyGeneration,
          onProgress: ({ scanned, matched }) => {
            if (active) setProgress({ scanned, found: matched });
          },
        });
        if (!active) return;
        coordinatorLoaded = true;
        await persistIosHistoryReviewCandidates(result.reviewCandidates, historyCounted.stageReviewAlerts!);
        const shortcutName = result.summary.found === 0 ? await historyShortcutName() : '';
        if (!active) return;
        setHistoryResult(result);
        // Possible Apple Pay duplicates go to Review before any finalize below
        // can discard the protected history session.
        const stagedHistory = stageWalletNearMatches(
          buildImportPlan(result.parsed, state, 0, new Date(), result.declined),
          () => getStateSnapshot().reviewTray, (items) => historyCounted.stageReviewAlerts!(items, undefined, undefined, 'hold-source'));
        await stagedHistory.settle();
        if (!active) return;
        const nextPlan = withoutExistingBillReminders(
          stagedHistory.plan,
          state.bills.map((bill) => bill.title),
        );
        const counts = iosHistorySourceCounts(
          {
            ...result.summary,
            parsed: result.summary.parsed + result.summary.reviewed,
          },
          [...result.parsed, ...result.declined]
            .map((row) => row.sourceEventId)
            .filter((value): value is string => typeof value === 'string'),
          state.transactions
            .map((transaction) => transaction.smsKey)
            .filter((value): value is string => typeof value === 'string'),
        );
        setHistorySourceSummary(counts);
        setSkippedCount(counts.alreadyFiled);
        setTrackedBills(new Set());
        if (
          nextPlan.txCount === 0 &&
          nextPlan.dueCount === 0 &&
          nextPlan.billDues.length === 0 &&
          nextPlan.healedCount === 0
        ) {
          setPlan(null);
          setNotice({
            title:
              result.summary.found === 0
                ? t('historyImportMissing')
                : result.summary.parsed + result.summary.reviewed + result.summary.declined === 0
                  ? t('historyImportNoneFound')
                  : result.summary.reviewed > 0
                    ? t('historyImportReviewReady')
                  : t('upToDate'),
            body:
              result.summary.found === 0
                ? tf('historyImportMissingBody', { shortcut: shortcutName })
                : result.summary.parsed + result.summary.reviewed + result.summary.declined === 0
                  ? t('historyNoSupportedCompact')
                  : result.summary.reviewed > 0
                    ? t('historyReviewCompact')
                    : t('historyNoNewCompact'),
          });
          const finalizeResult = await historyOperationController.finalize({
            save: ensureDurable,
            discard: async () => {
              await requireHistoryRetentionBarrier(result);
              await discardIosHistorySession(native, history);
            },
          });
          if (!active) return;
          if (finalizeResult === 'busy') return;
          if (finalizeResult === 'save-failed') {
            setHistoryCommitState('storage-failed');
            setNotice({ title: t('historyStorageFailed'), body: t('historyStorageFailedBody') });
          } else if (finalizeResult === 'cleanup-failed') {
            setHistoryCommitState('cleanup-failed');
            setNotice({ title: t('historyCleanupFailed'), body: t('historyCleanupFailedBody') });
          } else if (finalizeResult === 'complete') {
            await finishHistoryReview('complete');
          }
          return;
        }
        setPlan(nextPlan);
        if (counts.unread > 0 || counts.alreadyFiled > 0) {
          setNotice({
            title: t('historyImportReviewReady'),
            body: t('historyReviewCompact'),
          });
        }
      } catch (error) {
        if (active) {
          if (error instanceof ImportMoneyError) {
            setHistoryCommitState('source-retained');
            setNotice({ title: t('importMoneyMismatchTitle'), body: t('importMoneyMismatchBody') });
          } else if (error instanceof IosHistoryImportError && error.code === 'review-capacity') {
            setHistoryCommitState('source-retained');
            setHistoryCapacityWaiting(true);
            setNotice({ title: t('historyImportReviewReady'), body: t('historyReviewCapacityBodyIos') });
          } else if (error instanceof IosHistoryImportError && error.code === 'review-expired') {
            setHistoryCommitState('source-retained');
            setNotice({ title: t('historyImportFailed'), body: t('genericSourceChanged') });
          } else if (coordinatorLoaded) {
            setHistoryCommitState('source-retained');
            setNotice({ title: t('historyImportFailed'), body: t('historyImportFailedBody') });
          } else if (iosHistoryLoadFailureDisposition(error) === 'cleanup-failed') {
            setHistoryCommitState('source-cleanup-failed');
            setNotice({ title: t('historyImportFailed'), body: t('historySourceCleanupFailed') });
          } else if (iosHistoryLoadFailureDisposition(error) === 'source-discarded') {
            setHistoryCommitState('source-discarded');
            setNotice({ title: t('historyImportFailed'), body: t('historySourceDiscarded') });
          } else {
            setHistoryCommitState('source-retained');
            setNotice({ title: t('historyImportFailed'), body: t('historyImportFailedBody') });
          }
        }
      } finally {
        if (active) setScanning(false);
      }
    };
    load();
    return () => { active = false; };
    // The import intentionally uses one hydrated ledger snapshot. Depending on
    // the whole state object would cancel a multi-chunk read after any store
    // update, while processedHistory prevents the replacement effect from
    // restarting it. A retry is exposed only for a failure before the
    // coordinator could prove the source was tombstoned.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, historyAttempt, state.hydrated, state.merchantOverrides]);

  const previewRows = useMemo(
    () => (plan?.batch.transactions ?? []).slice(0, PREVIEW_LIMIT),
    [plan],
  );
  const previewDues = useMemo(
    () => (plan?.batch.newDues ?? []).slice(0, PREVIEW_LIMIT),
    [plan],
  );

  // Match the accuracy report's distinction: retained source text may mean a
  // missing merchant or only a missing category. It does not mean no money
  // was read, and a stored category/structural title is already an answer.
  const previewAttention = useMemo(() => {
    let unread = 0;
    let uncategorized = 0;
    for (const tx of plan?.batch.transactions ?? []) {
      if (!tx.raw || tx.category !== 'other' || isDeliberateOtherTitle(tx.title)) continue;
      if (tx.title === 'Card purchase') unread++;
      else uncategorized++;
    }
    return { unread, uncategorized };
  }, [plan]);
  const unreadCount = useMemo(
    () => historyResult
      ? historySourceSummary?.unread ?? 0
      : previewAttention.unread,
    [historyResult, historySourceSummary, previewAttention],
  );
  const categoryOnlyCount = history ? 0 : previewAttention.uncategorized;

  const newBills = useMemo(() => {
    const existing = new Set(state.bills.map((b) => b.title.toLowerCase()));
    return (plan?.billDues ?? []).filter((p) => !existing.has(p.merchant.toLowerCase()));
  }, [plan, state.bills]);

  // Preview account name: index refs point into the plan's new accounts.
  const accountName = (ref: string): string => {
    if (/^\d+$/.test(ref)) return plan?.batch.newAccounts[Number(ref)]?.name ?? t('newCard');
    return state.accounts.find((a) => a.id === ref)?.name ?? '';
  };

  // The title has to describe what this screen can actually do on the phone
  // it is running on: iOS gives no app access to Messages, so "Read my inbox"
  // named something the screen cannot do there. This key is deliberately
  // platform-neutral rather than branched on Platform.OS — it is true on
  // both, and it has an Arabic value. Back asks before discarding an unsaved
  // history review (requestLeaveScreen).
  const importNav: BandNav = { back: requestLeaveScreen, title: t('importBankActivity') };
  // iOS 15 first run pastes here instead of setting up capture. The onboarding
  // gate steps aside for this route only, so links onward (teach a format,
  // review, accuracy) wait until onboarding is finished; Home shows the tray.
  const firstRun = !state.onboarded;
  const bandTile = statTileColors(band, 'band');
  const mintTile = statTileColors(band, 'accent');

  // Past bank texts on the green flow band. While a read runs the band holds
  // its progress: the ring only when the native inbox count answered (never
  // a made-up percent), otherwise the indeterminate panel; then the read's
  // real counters (checked, found in mint, promos skipped). Otherwise the
  // band holds the one line about what this screen does on this phone and
  // its first action.
  const scanBand = (
    <View style={styles.bandBlock}>
      <View
        testID="import-scan-progress"
        style={styles.scanning}
        accessibilityRole="progressbar"
        accessibilityState={{ busy: true }}
        accessibilityLabel={scanPercent !== null && inboxTotal !== null
          ? scanCopy.importPercentSpoken(scanPercent, inboxTotal)
          : tf('importProgressCounts', {
            read: progress?.scanned ?? 0,
            matched: progress?.found ?? 0,
          })}
        accessibilityValue={scanPercent !== null ? { min: 0, max: 100, now: scanPercent } : undefined}>
        {scanPercent !== null && inboxTotal !== null
          ? <ScanRing percent={scanCopy.importPercent(scanPercent)} fraction={scanPercent / 100}
            caption={scanCopy.importPercentOf(inboxTotal)} />
          : <ScanPanel reducedMotion={reducedMotion} />}
        <View style={styles.progressHead}>
          <View style={styles.progressLabel}>
            <PulseDot color={band.accent} />
            <ThemedText type="small" style={{ color: band.onBandSecondary }}>
              {t('importProgress')}
            </ThemedText>
          </View>
          {scanDetail ? null : <ThemedText type="small" tabular style={{ color: band.onBand }}>
            {history && progress === null
              ? t('historyPreparingReview')
              : tf('importProgressCounts', {
                  read: progress?.scanned ?? 0,
                  matched: progress?.found ?? 0,
                })}
          </ThemedText>}
        </View>
      </View>
      {scanDetail && progress ? (
        <View testID="import-scan-stats" style={[styles.bandTiles, largeText && styles.bandTilesStacked]}>
          {[
            { key: 'checked', value: progress.scanned, label: scanCopy.importChecked, tone: 'band' as const },
            { key: 'found', value: progress.found, label: scanCopy.importFound, tone: 'accent' as const },
            { key: 'promos', value: scanDetail.promotionsSkipped, label: scanCopy.importPromosSkipped, tone: 'band' as const,
              spoken: scanCopy.importPromosSpoken(scanDetail.promotionsSkipped) },
          ].map((stat) => (
            <StatTile key={stat.key} testID={`import-scan-${stat.key}`} palette={band} tone={stat.tone} label={stat.label}
              accessibilityLabel={stat.spoken ?? `${formatCount(stat.value)} ${stat.label}`}>
              <BandCount value={formatCount(stat.value)} color={stat.tone === 'accent' ? mintTile.fg : bandTile.fg} />
            </StatTile>
          ))}
        </View>
      ) : null}
    </View>
  );

  const introBand = (
    <View style={styles.bandBlock} testID="import-intro">
      <ThemedText type="default" style={{ color: band.onBand }}>
        {history
          ? t('historyReviewCompact')
          : isSmsScanningAvailable()
          ? t('scanBankAlertsPrivacy')
          : t(state.privateMode ? 'importIntroPasteOnly' : 'importIntro')}
      </ThemedText>
      {!history && isSmsScanningAvailable() && (
        <>
          <EButton testID="import-find-alerts" palette={band} icon="search" label={t('findBankAlerts')}
            color={{ fill: band.onBand, text: band.band }} onPress={runScan} />
          <EButton testID="import-paste-toggle" palette={band}
            label={showManual ? t('hideManualPaste') : t('pasteInstead')}
            color={{ fill: band.tile, text: band.onBand }}
            onPress={() => setShowManual((value) => !value)} />
        </>
      )}
    </View>
  );

  const fileFooter = plan !== null && !scanning && (
    plan.txCount > 0 ||
    plan.dueCount > 0 ||
    plan.healedCount > 0 ||
    (history && plan.billDues.length > 0)
  ) ? (
    /* The button appears for dues and healed rows too, so labelling
       it from txCount alone offered to "File 0 entries" after a scan
       that found only statement reminders. Name what is actually
       about to be filed. */
    <EButton
      testID="import-file-plan"
      palette={band}
      label={
        plan.txCount > 0
          ? tf('fileEntries', {
              count: plan.txCount,
              ending: plan.txCount === 1 ? 'y' : 'ies',
            })
          : plan.dueCount > 0
            ? tf('fileCardDues', {
                count: plan.dueCount,
                s: plan.dueCount === 1 ? '' : 's',
              })
            : history && plan.billDues.length > 0
              ? tf('fileBillReminders', {
                  count: plan.billDues.length,
                  s: plan.billDues.length === 1 ? '' : 's',
                })
            : tf('fixEntries', {
                count: plan.healedCount,
                ending: plan.healedCount === 1 ? 'y' : 'ies',
              })
      }
      onPress={applyPlan}
      disabled={applying}
    />
  ) : undefined;

  return (
    // Amounts are being checked before they are saved.
    <AmountsAlwaysShown>
    <BandScaffold
      band="flow"
      testID="import-sms"
      nav={importNav}
      bandContent={scanning ? scanBand : introBand}
      footer={fileFooter}
      keyboardAware
      scrollProps={{ keyboardShouldPersistTaps: 'handled', showsVerticalScrollIndicator: false }}>
      <Stack.Screen options={{ gestureEnabled: !validIosHistorySessionId(history) }} />
      <View style={styles.sheet}>
        {!history && <ImportSteps current={applying ? 'save' : plan !== null && !scanning ? 'review' : 'source'} />}
        {showIosHistoryCard && (
          <Section index={0}>
            <View
              testID="ios-history-card"
              style={[
                styles.historyCard,
                { backgroundColor: theme.backgroundElement, borderColor: theme.cardBorder },
              ]}>
              <View
                accessible
                accessibilityRole="header"
                accessibilityLabel={t('historyCardTitle')}
                style={styles.historyCardHeading}>
                <Icon name="calendar" size={19} color={theme.primary} />
                <View style={styles.rowText}>
                  <ThemedText type="small">{t('historyCardTitle')}</ThemedText>
                  <ThemedText type="meta" themeColor="textTertiary">
                    {historyCardState === 'unsupported'
                      ? t('historyRequiresIos26')
                      : historyCardState === 'install-unavailable'
                        ? t('historyInstallUnavailable')
                        : historyCardState === 'running'
                          ? t('historyRunningCompact')
                          : historyCardState === 'review'
                            ? t('historyReviewCompact')
                            : t('historyReadyCompact')}
                  </ThemedText>
                </View>
              </View>
              {historySourceSummary && (
                <View
                  accessibilityLiveRegion="polite"
                  style={styles.historySourceCounts}>
                  <ThemedText
                    testID="ios-history-source-count-row"
                    type="meta"
                    tabular
                    themeColor="textSecondary">
                    {tf('historySourceCountsRead', {
                      understood: historySourceSummary.understood,
                      unread: historySourceSummary.unread,
                    })}
                  </ThemedText>
                  <ThemedText
                    testID="ios-history-source-count-row"
                    type="meta"
                    tabular
                    themeColor="textSecondary">
                    {tf('historySourceCountsFiled', {
                      alreadyFiled: historySourceSummary.alreadyFiled,
                      notAlreadyFiled: historySourceSummary.notAlreadyFiled,
                    })}
                  </ThemedText>
                </View>
              )}
              {!history && usePagedHistory ?
                <EButton palette={band} label={t('historyStartAction')} icon="calendar"
                  disabled={historyActionBusy} onPress={() => router.push({ pathname: '/ios-paging-beta', params: { origin: 'import' } })} /> : <EButton
                palette={band}
                label={
                  historyCardState === 'unsupported'
                    ? t('historyPasteManually')
                    : historyCardState === 'install-unavailable'
                      ? t('historyInstallUnavailableAction')
                      : historyCardState === 'needs-install'
                        ? t(historyInstallOpened ? 'historyAddedAction' : 'historyAddAction')
                        : historyCardState === 'ready'
                          ? t(historyHandoffExpired ? 'historyTryAgain' : 'historyStartAction')
                          : historyCardState === 'running'
                            ? t('historyContinueAction')
                            : t('historyReviewAction')
                }
                icon={historyCardState === 'needs-install' ? 'download' : 'calendar'}
                disabled={
                  historyActionBusy ||
                  historyCardState === 'install-unavailable' ||
                  historyCardState === 'review'
                }
                onPress={historyCardPrimaryAction}
              />}
              {!usePagedHistory && historyCardState === 'running' && (
                <EButton
                  palette={band}
                  label={t('cancel')}
                  variant="quiet"
                  disabled={historyActionBusy}
                  onPress={() => void cancelHistoryHandoff()}
                />
              )}
              {!usePagedHistory && historyCardState === 'ready' && historyHandoffExpired && (
                <EButton
                  palette={band}
                  label={t('historyReinstallAction')}
                  variant="secondary"
                  disabled={historyActionBusy}
                  onPress={() => void openHistoryInstall(true)}
                />
              )}
              {!history && historyCardState !== 'unsupported' && (
                <EButton
                  palette={band}
                  label={showManual ? t('hideManualPaste') : t('historyPasteManually')}
                  variant="quiet"
                  disabled={historyActionBusy}
                  onPress={() => setShowManual((value) => !value)}
                />
              )}
              <EButton
                palette={band}
                label={t('historyLearnMore')}
                variant="quiet"
                onPress={() => setHistoryDetailsVisible(true)}
              />
            </View>
          </Section>
        )}
        {scanning ? (
          <Section index={0} style={styles.scanning}>
            {scanDetail && scanDetail.recentFound.length > 0 ? (
              <View testID="import-live-found" style={styles.liveFound}>
                <ThemedText type="smallBold" accessibilityRole="header" style={styles.sheetTitle}>
                  {scanCopy.importFoundHeading}
                </ThemedText>
                {scanDetail.recentFound.map((row, i) => {
                  const spec = ledgerMoneySpec(row.currency);
                  return (
                    <Animated.View
                      key={`${row.merchant}-${row.amountMinor}-${row.type}-${i}`}
                      entering={reducedMotion ? undefined : FadeInDown.duration(Motion.change)}>
                      <Row last={i === scanDetail.recentFound.length - 1}>
                        <MerchantAvatar title={row.merchant} category={row.category} size={36}
                          lookup={merchantLogoScope({ type: row.type, title: row.merchant, category: row.category,
                            isTransfer: row.isTransfer, viaProcessor: row.viaProcessor, cardPurchase: row.cardPurchase })} />
                        <View style={styles.rowText}>
                          <ThemedText type="small" numberOfLines={1}>{row.merchant}</ThemedText>
                          <ThemedText type="meta" themeColor="textSecondary" numberOfLines={1}>
                            {`${categoryLabel(row.category)} · ${scanCopy.importJustFound}`}
                          </ThemedText>
                        </View>
                        {spec ? (
                          <Money fils={row.amountMinor} moneySpec={spec} prefix={false} decimals
                            sign={row.type === 'income' ? 'plus' : 'minus'}
                            color={row.type === 'income' ? theme.income : theme.text} />
                        ) : null}
                      </Row>
                    </Animated.View>
                  );
                })}
              </View>
            ) : null}
            {/* The true line about where the read happens. */}
            <ThemedText type="meta" themeColor="textSecondary" testID="import-scan-privacy">
              {history ? t('historyRunningCompact') : t('importProgressPrivacy')}
            </ThemedText>
          </Section>
        ) : !history && showManual ? (
          <Section index={0} style={styles.intro} testID="import-paste">
            <TextInput
              accessibilityLabel={t('pasteBankMessagesA11y')}
              value={text}
              // A verdict is about the text that produced it. Editing
              // the box makes it stale, so it goes when the text does.
              onChangeText={(value) => {
                clearPasteSource();
                setText(value);
                setPasteVerdict(null);
                setNotice(null);
              }}
              multiline
              placeholder={t('bankMessageExample')}
              placeholderTextColor={theme.textTertiary}
              style={[
                styles.textarea,
                {
                  backgroundColor: theme.backgroundElement,
                  borderColor: theme.controlBorder,
                  color: theme.text,
                  textAlign: state.language === 'ar' ? 'right' : 'left',
                  fontFamily: state.language === 'ar' ? Fonts.arabic : Fonts.sans,
                },
              ]}
            />
            <View style={styles.parseRow}>
              <EButton
                palette={band}
                size="compact"
                variant="secondary"
                label={t('parsePastedText')}
                onPress={() => runParse(text)}
                disabled={!text.trim()}
                style={styles.parseAction}
              />
              <EButton
                palette={band}
                size="compact"
                variant="quiet"
                style={styles.parseAction}
                label={t('trySample')}
                onPress={() => {
                  // In the ledger's own currency: a fixed AED sample was
                  // refused as a currency mismatch on every other ledger.
                  const sample = pasteSampleForLedger(
                    state.ledgerMoney ?? ledgerMoneySpec(ledgerCurrencyCode()),
                  );
                  clearPasteSource();
                  setText(sample);
                  runParse(sample);
                }}
              />
            </View>
            {/* The statement section below says this together with its own line; local-only mode has no statements. */}
            {state.privateMode && <ThemedText type="meta" testID="import-paste-privacy" themeColor="textSecondary">
              {pasteOnlyDisclosure(state.language === 'ar' ? 'ar' : 'en')}
            </ThemedText>}
            {/* B's screen ended with a "Stop pasting" card linking to the
                iPhone setup wizard. Deliberately not carried across: the
                same job is done below by <SupplementImports />, which offers
                the relay, forwarded email and PDF paths through a translated
                copy layer, and the card's two sentences exist in no i18n key
                (contracts.test.js bans an English literal here). If it comes
                back it needs t() keys with ar: values, and its href is
                /ios-setup — iphone-setup.tsx was the losing filename and is
                gone. */}
          </Section>
        ) : null}

        {/* The answer to a tap that could not do what it offered. It sits
            above the plan because it is the reason the plan is empty, or the
            reason there is no plan at all. */}
        {(pasteReviewCount > 0 || historyCapacityWaiting) && !scanning && !firstRun ? (
          <Section index={1}>
            <EButton palette={band} label={historyCapacityWaiting ? t('historyReviewAction') : tf('genericReviewCount', { count: pasteReviewCount, s: pasteReviewCount === 1 ? '' : 's' })}
              onPress={() => router.push('/review-alerts')} />
          </Section>
        ) : null}
        {notice !== null && !scanning && (
          <Section index={1}>
            <View accessibilityLiveRegion="polite">
              <Block>
                <View style={styles.unreadRow}>
                  <Icon name="alert" size={17} color={theme.warning} />
                  <View style={styles.rowText}>
                    <ThemedText type="small">{notice.title}</ThemedText>
                    <ThemedText type="meta" themeColor="textTertiary">
                      {notice.body}
                    </ThemedText>
                  </View>
                </View>
              </Block>
            </View>
            {validIosHistorySessionId(history) &&
              historyCommitState === 'source-retained' && (
                <EButton
                  palette={band}
                  label={t('retryHistoryRead')}
                  variant="secondary"
                  onPress={() => setHistoryAttempt((attempt) => attempt + 1)}
                />
              )}
            {history && (
              historyCommitState === 'cleanup-failed' ||
              historyCommitState === 'source-cleanup-failed' ||
              historyCommitState === 'cancel-cleanup-failed'
            ) && (
              <EButton
                palette={band}
                label={t('deleteStagedMessages')}
                variant="secondary"
                onPress={leaveScreen}
              />
            )}
            {historyCommitState === 'storage-failed' && (
              <EButton
                palette={band}
                label={t('retrySecureSave')}
                variant="secondary"
                disabled={applying}
                onPress={retrySecureSave}
              />
            )}
            {history && (
              historyCommitState === 'cleanup-failed' ||
              historyCommitState === 'source-cleanup-failed' ||
              historyCommitState === 'cancel-cleanup-failed' ||
              historyCommitState === 'storage-failed'
            ) && (
              <EButton
                palette={band}
                label={t('leaveImportScreen')}
                variant="quiet"
                onPress={leaveProtectedSessionForExpiry}
              />
            )}
          </Section>
        )}

        {plan !== null && !scanning && (
          <>
            <Section index={1}>
              <View style={[styles.stats, { borderColor: theme.cardBorder, backgroundColor: theme.card }]}>
                {(
                  [
                    [plan.txCount, t('matchedLabel'), theme.text],
                    [plan.newAccountCount, t('cardsTitle'), theme.text],
                    [
                      unreadCount + categoryOnlyCount,
                      history ? t('skippedLabel') : categoryOnlyCount > 0 ? t('review') : t('unreadLabel'),
                      unreadCount + categoryOnlyCount > 0 ? theme.warning : theme.textTertiary,
                    ],
                  ] as const
                ).map(([value, label, color], i) => (
                  <View
                    key={label}
                    style={[
                      styles.statCell,
                      i > 0 && { borderStartWidth: 1, borderStartColor: theme.cardBorder },
                    ]}>
                    <ThemedText type="small" tabular style={[styles.statFigure, { color }]}>
                      {value}
                    </ThemedText>
                    <ThemedText type="nano" style={{ color }}>
                      {label}
                    </ThemedText>
                  </View>
                ))}
              </View>
              {skippedCount > 0 && (
                <ThemedText type="meta" themeColor="textTertiary" style={styles.skipped}>
                  {skippedCount} {t('alreadyFiledSkipped')}
                </ThemedText>
              )}
              {plan.healedCount > 0 && (
                <ThemedText type="meta" style={{ color: theme.income }}>
                  {tf('improvedExistingEntries', {
                    count: plan.healedCount,
                    ending: plan.healedCount === 1 ? 'y' : 'ies',
                  })}
                </ThemedText>
              )}
            </Section>

            {plan.batch.newDues.length > 0 && (
              <Section index={2}>
                <SectionHeader title={plan.batch.newDues.length > PREVIEW_LIMIT
                  ? `${t('statements')} · ${PREVIEW_LIMIT}/${plan.batch.newDues.length}`
                  : t('statements')} />
                {previewDues.map((due, i) => (
                  <Block key={`${due.accountId}-${due.dueDate}-${i}`}>
                    <Row>
                      <View style={styles.rowText}>
                        <ThemedText type="smallBold">{accountName(due.accountId) || t('card')}</ThemedText>
                        <ThemedText type="meta" themeColor="textSecondary">
                          {tf('dueDate', { date: `${shortDate(due.dueDate)} ${due.dueDate.slice(0, 4)}` })}
                        </ThemedText>
                      </View>
                    </Row>
                    <Row>
                      <ThemedText type="meta" themeColor="textSecondary" style={styles.rowText}>
                        {t('genericStatementTotal')}
                      </ThemedText>
                      <Money fils={due.totalDueFils} moneySpec={plan.batch.importMoney} decimals />
                    </Row>
                    <Row last>
                      {due.minDueEstimated ? (
                        <ThemedText type="meta" themeColor="textSecondary">
                          {t('statementMinimumUnconfirmed')}
                        </ThemedText>
                      ) : (
                        <>
                          <ThemedText type="meta" themeColor="textSecondary" style={styles.rowText}>
                            {t('minimumDueLabel')}
                          </ThemedText>
                          <Money fils={due.minDueFils} moneySpec={plan.batch.importMoney} decimals />
                        </>
                      )}
                    </Row>
                  </Block>
                ))}
              </Section>
            )}

            {newBills.length > 0 && (
              <Section index={2}>
                <SectionHeader title={t('billRemindersDetected')} />
                {newBills.map((p, i) => {
                  const tracked = trackedBills.has(i);
                  return (
                    <Row key={`bill-${i}`} last={i === newBills.length - 1}>
                      <CategoryTile category={p.categoryGuess} />
                      <View style={styles.rowText}>
                        <ThemedText type="small" numberOfLines={1}>
                          {p.merchant}
                        </ThemedText>
                        <ThemedText type="meta" themeColor="textTertiary">
                          {categoryLabel(p.categoryGuess)}
                          {p.dueDay ? ` · ${tf('dueDay', { day: p.dueDay })}` : ''}
                        </ThemedText>
                      </View>
                      {!history && (
                        <EButton
                          palette={band}
                          size="compact"
                          variant={tracked ? 'quiet' : 'secondary'}
                          label={tracked ? t('tracked') : t('track')}
                          disabled={tracked || applying}
                          onPress={() => void trackReminder(p, i)}
                          style={styles.trackButton}
                        />
                      )}
                      {history && (
                        <ThemedText type="meta" themeColor="textTertiary">
                          {t('filesOnConfirm')}
                        </ThemedText>
                      )}
                    </Row>
                  );
                })}
              </Section>
            )}

            {previewRows.length > 0 && (
              <Section index={3}>
                <SectionHeader
                  title={
                    plan.txCount > PREVIEW_LIMIT
                      ? `${t('readyToFile')} · ${PREVIEW_LIMIT}/${plan.txCount}`
                      : t('readyToFile')
                  }
                />
                {previewRows.map((tx, i) => (
                  <Animated.View
                    key={`${tx.date}-${tx.title}-${i}`}
                    entering={
                      reducedMotion || i >= 6
                        ? undefined
                        : FadeInDown.delay(i * 45).duration(180)
                    }>
                    <Row last={i === previewRows.length - 1}>
                      <CategoryTile category={tx.category} />
                      <View style={styles.rowText}>
                        <ThemedText type="small" numberOfLines={1}>
                          {tx.title}
                        </ThemedText>
                        <ThemedText type="meta" themeColor="textTertiary" numberOfLines={1}>
                          {categoryLabel(tx.category)} · {shortDate(tx.date)}
                          {accountName(tx.accountId) ? ` · ${accountName(tx.accountId)}` : ''}
                        </ThemedText>
                      </View>
                      <Money
                        fils={tx.amountFils}
                        prefix={false}
                        sign={tx.type === 'income' ? 'plus' : 'minus'}
                        color={tx.type === 'income' ? theme.income : theme.text}
                      />
                    </Row>
                  </Animated.View>
                ))}
              </Section>
            )}

            {categoryOnlyCount > 0 && (
              <Section index={4}>
                <Block>
                  <View style={styles.unreadRow}>
                    <Icon name="alert" size={17} color={theme.warning} />
                    <ThemedText type="small" style={styles.rowText}>
                      {categoryOnlyCount} · {t('noCategoryYet')}
                    </ThemedText>
                  </View>
                </Block>
              </Section>
            )}

            {unreadCount > 0 && (
              <Section index={4}>
                <Block onPress={firstRun ? undefined : () => router.push('/accuracy')}>
                  <View style={styles.unreadRow}>
                    <Icon name="alert" size={17} color={theme.warning} />
                    <View style={styles.rowText}>
                      <ThemedText type="small">
                        {tf('unknownMessageFormats', {
                          count: unreadCount,
                          s: unreadCount === 1 ? '' : 's',
                        })}
                      </ThemedText>
                      <ThemedText type="meta" themeColor="textTertiary">
                        {t('shareMaskedFormatsHint')}
                      </ThemedText>
                    </View>
                    <Icon name="chevron-right" size={15} color={theme.textTertiary} />
                  </View>
                </Block>
              </Section>
            )}
          </>
        )}

        {/* The answer to a paste that filed nothing. It sits ABOVE the
            alternative routes and leaves them on screen, because "we cannot
            read this one" and "here are the other ways in" are one thought. */}
        {pasteVerdict !== null && !scanning && (
          <Section index={1}>
            <Block>
              <View style={styles.unreadRow}>
                <Icon
                  name="alert"
                  size={17}
                  color={pasteVerdict.kind === 'filed' ? theme.textTertiary : theme.warning}
                />
                <View style={styles.rowText}>
                  <ThemedText type="small">
                    {pasteVerdict.kind === 'filed'
                      ? t('upToDate')
                      : tf('unknownMessageFormats', {
                          count: pasteVerdict.count,
                          s: pasteVerdict.count === 1 ? '' : 's',
                        })}
                  </ThemedText>
                  <ThemedText type="meta" themeColor="textTertiary">
                    {pasteVerdict.kind === 'filed'
                      ? `${pasteVerdict.count} ${t('alreadyFiledSkipped')}`
                      : t(Platform.OS === 'ios' ? 'pasteHintIos' : Platform.OS === 'android' ? 'pasteHint' : 'pasteHintWeb')}
                  </ThemedText>
                </View>
              </View>
            </Block>
          </Section>
        )}

        {!history && !scanning && plan === null && (
          <Section index={2}>
            {/* The band already introduces statements where pasting is the way in. */}
            <SupplementImports intro={isSmsScanningAvailable()} />
          </Section>
        )}
        {!history && !firstRun && <EButton palette={band} variant="quiet" testID="import-teach-format"
          label={privateAlertFormatCopy(state.language).teachABankFormat}
          disabled={scanning || applying}
          onPress={() => router.push('/teach-bank-format')} />}
      </View>
      <ConfirmSheet
        visible={historyLeaveSession !== null && historyLeaveSession === history}
        palette={band}
        onClose={() => setHistoryLeaveSession(null)}
        question={t('historyLeaveReviewTitle')}
        body={t('historyLeaveReviewBody')}
        cancelLabel={t('historyKeepReviewing')}
        confirmLabel={t('historyDiscardAndLeave')}
        destructive
        onConfirm={confirmLeaveHistory}
      />
      <HistoryDetailsSheet
        visible={historyDetailsVisible}
        onClose={() => setHistoryDetailsVisible(false)}
      />
    </BandScaffold>
    </AmountsAlwaysShown>
  );
}

const styles = StyleSheet.create({
  sheet: {
    gap: 14,
  },
  bandBlock: {
    gap: 14,
    paddingTop: Spacing.one,
  },
  bandTiles: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  bandTilesStacked: {
    flexDirection: 'column',
  },
  intro: {
    gap: Spacing.three - 2,
  },
  historyCard: {
    borderWidth: 1,
    borderRadius: Radius.sheet,
    padding: 14,
    gap: 12,
  },
  historyCardHeading: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two + 2,
  },
  historySourceCounts: {
    gap: Spacing.half,
  },
  scanning: {
    gap: Spacing.three - 2,
  },
  panel: {
    height: PANEL_HEIGHT,
    borderRadius: 22,
    padding: 14,
    gap: 12,
    overflow: 'hidden',
  },
  panelLine: {
    height: 10,
    borderRadius: 5,
  },
  scanLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 2,
  },
  progressLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  progressHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  ring: {
    alignSelf: 'center',
    width: 184,
    height: 184,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringSvg: { position: 'absolute', top: 0, left: 0 },
  ringCopy: { alignItems: 'center', maxWidth: 136 },
  ringFigure: { fontSize: 44, lineHeight: 50, letterSpacing: -1.6, textAlign: 'center' },
  ringCaption: { textAlign: 'center' },
  sheetTitle: { fontSize: 17, lineHeight: 24 },
  liveFound: { gap: Spacing.one },
  textarea: {
    minHeight: 160,
    borderWidth: 1,
    borderRadius: Radius.control,
    padding: Spacing.three - 4,
    fontSize: 16,
    textAlignVertical: 'top',
  },
  parseRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two + 2,
  },
  parseAction: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', alignSelf: 'auto' },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderWidth: 1,
    borderRadius: 20,
    padding: 8,
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    gap: Spacing.half,
    paddingVertical: 11,
  },
  statFigure: {
    fontSize: 20,
    lineHeight: 24,
  },
  skipped: {
    paddingTop: Spacing.two,
  },
  rowText: {
    flex: 1,
    gap: Spacing.half,
  },
  trackButton: { alignSelf: 'center' },
  unreadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two + 2,
  },
});
