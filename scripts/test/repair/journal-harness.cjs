'use strict';
/** Each listed day's cash-flow total, income + and spending − (dashboard-projection activityDayTotals). */
const dayTotals = (rows) => rows.reduce((map, row) => map.set(row.date, (map.get(row.date) ?? 0)
  + (row.type === 'income' ? row.amountFils : -row.amountFils)), new Map());
// Source-component contract harness, NOT React Native or a device renderer.
// It deliberately substitutes the OS, store and primitives. Real source owns
// composition and handlers; fixtures contain no personal data.
const path = require('node:path');
const fs = require('node:fs');
const load = require('./load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');
const icons = new Set([...fs.readFileSync(path.join(root, 'src/components/ui/icon.types.ts'), 'utf8').matchAll(/'([a-z-]+)'/g)].map((m) => m[1]));
const themeModule = load(path.join(root, 'src/constants/theme.ts'), { '@/global.css': {}, 'react-native': { Platform: { select: (o) => o.android } } });
const themes = themeModule.Colors;
function harness(options = {}) {
  const events = [];
  const language = options.language ?? 'en';
  const theme = themes[options.theme ?? 'light'];
  const react = {
    memo: (component) => component, isValidElement: (node) => !!node && typeof node === 'object' && !!node.props, useMemo: (fn) => fn(), useCallback: (fn) => fn,
    useState: (initial) => [typeof initial === 'function' ? initial() : initial, (value) => events.push(['state', value])],
    useRef: (value) => ({ current: value }), useEffect() {}, startTransition: (work) => work(), Fragment: 'Fragment',
  };
  const jsx = (type, props = {}, key) => typeof type === 'function' ? type(props) : ({ type, props, key });
  const runtime = { jsx, jsxs: jsx, Fragment: 'Fragment' };
  const amount = (fils) => (fils / 100).toLocaleString(language === 'ar' ? 'ar-AE' : 'en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const labels = { tabHome: language === 'ar' ? 'الرئيسية' : 'Home', tabFlow: language === 'ar' ? 'الإنفاق' : 'Spending', tabBills: language === 'ar' ? 'الفواتير' : 'Bills', tabWallet: language === 'ar' ? 'الحسابات' : 'Accounts', netAfterSpending: language === 'ar' ? 'الصافي بعد الإنفاق' : 'Net after spending',
    allActivity: language === 'ar' ? 'عرض الكل' : 'See all', settingsTitle: 'Settings', captureAndroidOn: 'SMS capture enabled',
    turnOnTracking: 'Enable bank alerts', captureRefreshFailed: 'Import failed', loadingLedger: 'Loading ledger',
    checkBankAlerts: 'Check bank alerts', plusWord: 'plus', minusWord: 'minus', transferLabel: 'Transfer',
    captureIosWaitingForAlert: 'Waiting for your next alert', captureIosOff: 'Capture is off', trialEndedBanner: 'Trial ended' };
  const t = (key) => labels[key] ?? key;
  const account = { id: 'bank', kind: 'bank', openingFils: 0, ...(options.knownBalance !== undefined ? { snapshotFils: options.knownBalance, snapshotKind: 'balance' } : {}), name: language === 'ar' ? 'الحساب اليومي · 1234' : 'Everyday account · 1234' };
  const transactions = options.transactions ?? [
    ['careem', 'Careem', 2950, 'dining', '2026-09-06'], ['carrefour', 'Carrefour', 21485, 'shopping', '2026-09-06'],
    ['spotify', 'Spotify', 2199, 'entertainment', '2026-09-05'], ['fuel', 'ENOC', 11300, 'transport', '2026-09-05'],
  ].map(([id, title, amountFils, category, date]) => ({ id, title, amountFils, category, date, accountId: 'bank', type: 'expense', source: 'sms' }));
  const state = {
    hydrated: options.hydrated ?? true, onboarded: true, language,
    captureOptOut: options.optOut ?? false, androidCaptureSources: options.androidCaptureSources, historyImport: options.history ?? null, privateMode: options.privateMode ?? true, artworkConsentV1: options.artworkConsentV1,
    trialStartTs: options.trialStartTs ?? 0,
    founderPro: options.founderPro ?? false,
    transactions: options.empty ? [] : transactions, accounts: options.accounts ?? [account], budgets: options.budgets ?? [], bills: [], cardDues: options.cardDues ?? [],
    notSubscriptions: [], merchantOverrides: {}, marketId: 'AE', ledgerMoney: { currency: 'AED', exponent: 2 },
    reviewTray: { pending: options.reviews ?? [] },
  };
  const dashboard = {
    hero: { netFils: 941300, incomeFils: 1450000, expenseFils: 508700 }, live: true,
    activityRows: state.transactions, accountById: new Map([['bank', account]]), internalTransactionIds: new Set(),
    activityDayTotals: options.dayTotals ?? dayTotals(state.transactions),
    unreadFormats: { count: 0, shouldPrompt: false }, uncategorised: { shouldPrompt: false, summary: { merchants: [], paymentPurposes: [], rowCount: 0, totalFils: 0 } },
    upcoming: { items: options.upcoming ?? (options.empty ? [] : [{ id: 'utility', title: 'Electricity', kind: 'bill',
      dateISO: '2026-09-09', daysLeft: 3, amountFils: 38000, overdue: false, urgent: false }]) },
  };
  const native = { View: 'View', ActivityIndicator: 'ActivityIndicator', Text: 'Text', TextInput: 'TextInput', Pressable: 'Pressable', RefreshControl: 'RefreshControl',
    useWindowDimensions: () => ({ width: options.width ?? 390, height: options.height ?? 844, fontScale: options.fontScale ?? (options.largeText ? 1.3 : 1) }),
    Platform: { OS: options.platform ?? 'android' }, StyleSheet: { create: (style) => style, flatten: (style) => Object.assign({}, ...(Array.isArray(style) ? style.flat(Infinity).filter(Boolean) : [style])), hairlineWidth: 1 },
    Alert: { alert: (message) => events.push(['alert', message]) }, AppState: { addEventListener: () => ({ remove() {} }) },
    // Home defers its insight projection until interactions settle. Run it
    // inline: these tests assert the settled screen, not the scheduling.
    InteractionManager: { runAfterInteractions: (task) => { task(); return { cancel() {} }; } } };
  const dependencies = {
    react, 'react/jsx-runtime': runtime, 'react-native': native,
    'expo-linear-gradient': { LinearGradient: (props) => jsx('Gradient', props) },
    // Balances now excludes corroborating transfer observations. Load the real
    // reconciler as well; a fake empty result would bypass that accounting rule.
    '@/lib/balances': load(path.join(root, 'src/lib/balances.ts'), {
      '@/lib/transfer-reconciliation': require('./load-transfer-ledger.cjs').core,
    }),
    '@/constants/theme': themeModule,
    'expo-router': { useRouter: () => ({ push: (route) => events.push(['route', route]) }) },
    '@react-navigation/native': { useIsFocused: () => true, useNavigation: () => ({ isFocused: () => true }), useFocusEffect: () => {} },
    '@/components/themed-text': { ThemedText: (props) => jsx('Text', props) },
    '@/components/ui/merchant-avatar': { MerchantAvatar: (props) => jsx('Avatar', props) },
    '@/components/ui/icon': { Icon: (props) => { if (!icons.has(props.name)) throw new Error(`Unknown icon ${props.name}`); return jsx('Icon', props); } },
    '@/components/ui/money': { Money: (props) => jsx('Money', props) },
    // Home's Today figure rolls its digits; rolling-money.test.cjs covers the roll, so here it renders as the Money it formats like.
    '@/components/ui/rolling-money': { RollingMoney: (props) => jsx('Money', props) },
    '@/components/recap/story-ticket': { StoryTicket: (props) => jsx('StoryTicket', props) },
    '@/components/recap/recap-logo-trigger': { RecapLogoTrigger: (props) => jsx('RecapLogoTrigger', props) },
    '@/components/ui/screen-scaffold': { ScreenScaffold: (props) => jsx('Scaffold', props) },
    '@/components/ui/states': { EmptyMonth: (props) => jsx('EmptyMonth', props), SkeletonRows: (props) => jsx('SkeletonRows', props) },
    '@/components/ui/toast': { useToast: () => ({ show: (message) => events.push(['toast', message]) }) },
    '@/components/lock-gate': { usePrivacyGateCleared: () => true },
    '@/hooks/use-language': { useLanguage: () => language },
    '@/hooks/use-today': { useReportingClock: () => react.useState(() => new Date()) },
    '@/hooks/use-ledger-money': { useLedgerMoney: () => null },
    '@/hooks/use-large-text-layout': { useLargeTextLayout: () => options.largeText ?? false },
    '@/hooks/use-theme': { useTheme: () => theme },
    '@/hooks/use-auto-import': { useAutoImport: () => ({ captureState: options.captureState ?? 'waiting-for-alert',
      needsPermission: options.needsPermission ?? false, runAutoImport: async () => { events.push(['scan']); } }) },
    '@/lib/categories': { getCategory: (category) => category, categoryLabel: (category) => category, isFixedCommitment: (category) => category === 'rent' || category === 'business' },
    '@/lib/format': { formatAmount: amount, clockTime: () => '',
      // The phone's own month, as the app counts it: in UTC the first hours of a month in the Gulf are still the last one.
      monthKey: (d) => d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` : String(d).slice(0, 7),
      monthStartISO: (key) => `${key}-01`, monthEndISO: (key) => { const [y, m] = key.split('-').map(Number); return `${key}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`; },
      shortDate: (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString(language === 'ar' ? 'ar-AE' : 'en-GB', { day: 'numeric', month: 'short' }),
      shortDateWithYear: (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString(language === 'ar' ? 'ar-AE' : 'en-GB', { day: 'numeric', month: 'short' }),
      friendlyDate: (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString(language === 'ar' ? 'ar-AE' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'short' }) },
    '@/lib/markets': { ledgerCurrencyCode: () => 'AED', ledgerCurrencyDisplay: () => 'AED' },
    '@/lib/i18n': { t, getLanguage: () => language, hasArabicScript: (s) => /[\u0600-\u06ff]/.test(s), tf: (key, values) => key === 'balanceCoverage' ? `${values.known} of ${values.total} account balances recorded` : key === 'historyImportLiveProgress' ? `${values.scanned} read · ${values.found} found` : `${key} ${values.count ?? ''}` },
    '@/lib/dashboard-projection': { projectDashboard: (request) => {
      if (request.surface === 'home' && request.includeInsights === false) return dashboard;
      throw new Error('Home requested an unexpected financial projection');
    }, projectHomeInsight: () => dashboard.insight ?? null },
    '@/lib/auto-import': { openSmsPermissionSettings: async () => events.push(['permissions']) },
    '@/lib/fx': { buildReferenceFxUpdates: async () => [] },
    '@/lib/leaving-soon': { daysPhrase: (days) => language === 'ar' ? `خلال ${days} أيام` : `In ${days} days` },
    '@/lib/upcoming-bills': { nextSevenPayments: () => options.weekDue ?? { count: 0, totalFils: 0, estimated: false } },
    '@/lib/launch-performance': { markLaunchPhase() {} },
    '@/lib/notifications': { syncPaymentReminders: async () => events.push(['reminders']) },
    '@/lib/reminders': { reminderScheduleInputsChanged: (before, after) => before !== after },
    '@/lib/period': { periodLabel: options.period ? require('../build/period.js').periodLabel
      : () => language === 'ar' ? 'سبتمبر 2026' : 'September 2026' },
    '@/lib/period-context': { usePeriod: () => ({ period: options.period ?? { mode: 'month', key: '2026-09' },
      setPeriod: p => events.push(['period', p]), resetPeriod: () => events.push(['resetPeriod']) }) },
    '@/lib/purchases': { isProActive: () => options.pro ?? true },
    '@/lib/onboarding': { normalizePreferredName: (value) => typeof value === 'string' && value.trim() ? value.trim() : null },
    '@/lib/store': { useStore: () => ({ state, getStateSnapshot: () => state, applyFxUpdates() {},
      dismissBackupReminder: () => { events.push(['dismiss-backup']); },
      setCaptureOptOut: async (value) => events.push(['optOut', value]), beginHistoryImport: async () => events.push(['resume']),
      unlockFounderPro: async () => { state.founderPro = true; events.push(['founder']); } }) },
  };
  for (const [module, name] of [['period-sheet', 'PeriodSheet'], ['entry-detail-sheet', 'EntryDetailSheet'],
    ['card-payment-sheet', 'CardPaymentSheet'], ['bill-detail-sheet', 'BillDetailSheet']]) {
    dependencies[`@/components/${module}`] = { [name]: (props) => jsx('Sheet', { ...props, name }) };
  }
  dependencies['@/lib/currency-metadata'] = load(path.join(root, 'src/lib/currency-metadata.ts'));
  dependencies['@/lib/ledger-money'] = load(path.join(root, 'src/lib/ledger-money.ts'), dependencies);
  dependencies['@react-native-async-storage/async-storage'] = { getItem: async () => null, setItem: async () => {} };
  dependencies['@/lib/home-widget-preferences'] = load(path.join(root, 'src/lib/home-widget-preferences.ts'));
  dependencies['@/lib/home-widgets'] = load(path.join(root, 'src/lib/home-widgets.ts'), dependencies);
  // Covered by home-goal-order-repair.test.cjs; Home's own tests need no storage repair.
  dependencies['@/lib/home-goal-order-repair'] = { repairGoalOrderedHomeOnce: async () => {} };
  dependencies['@/lib/home-today'] = load(path.join(root, 'src/lib/home-today.ts'), dependencies);
  dependencies['@/lib/transaction-source'] = load(path.join(root, 'src/lib/transaction-source.ts'), dependencies);
  dependencies['@/lib/transactions-copy'] = load(path.join(root, 'src/lib/transactions-copy.ts'), dependencies);
  dependencies['@/lib/capture-pause'] = load(path.join(root, 'src/lib/capture-pause.ts'), dependencies);
  dependencies['@/lib/capture-pause-state'] = { loadCapturePauseSnooze: async () => null, saveCapturePauseSnooze: async (at) => { events.push(['snooze', at]); },
    trackCaptureReadySince: async () => null, loadCaptureNotPaidYet: async () => null, saveCaptureNotPaidYet: async (at) => { events.push(['not-paid-yet', at]); } };
  // The rule itself: last-backup.test.cjs.
  dependencies['@/lib/backup-reminder'] = { backupReminder: () => options.backupDue ?? null };
  dependencies['@/lib/settings-copy'] = load(path.join(root, 'src/lib/settings-copy.ts'), dependencies);
  dependencies['@/hooks/use-capture-never-started'] = { useCaptureNeverStarted: () => options.neverStarted ?? { shown: false, route: null, notPaidYet() { events.push(['not-paid-yet']); } } };
  // The real clearance constant, with the button itself left as a marker.
  const { HOME_ADD_BUTTON_CLEARANCE } = load(path.join(root, 'src/components/home-add-button.tsx'), {
    ...dependencies, '@/hooks/use-tab-bar-clearance': { useTabBarClearance: () => 0 },
  });
  dependencies['@/components/home-add-button'] = { HOME_ADD_BUTTON_CLEARANCE, HomeAddButton: (props) => jsx('HomeAddButton', props) };
  dependencies['@/components/limit-sheet'] = { LimitSheet: (props) => jsx('Sheet', { ...props, name: 'LimitSheet' }) };
  dependencies['@/lib/widget-snapshot'] = load(path.join(root, 'src/lib/widget-snapshot.ts'), dependencies);
  dependencies['@/lib/widget-sync'] = { requestWidgetSnapshotSync: () => ({cancel() {}, done: Promise.resolve('written')}), invalidateWidgetSnapshotSync: async () => 'cleared' };
  dependencies['../../modules/wafra-widgets'] = { setWidgetSnapshot() {}, clearWidgetSnapshot() {} };
  // Widget inputs Home shares with the Widgets screen run from source, over
  // this harness's own ledger stubs (loaded on first use, once they exist).
  // The widgets hint is a boundary; widgets-screen.test.cjs renders it.
  Object.defineProperty(dependencies, '@/lib/widget-ledger', { enumerable: true, configurable: true, get() {
    const real = load(path.join(root, 'src/lib/widget-ledger.ts'), dependencies);
    Object.defineProperty(dependencies, '@/lib/widget-ledger', { value: real, enumerable: true, configurable: true, writable: true });
    return real;
  } });
  dependencies['@/components/widgets/widgets-hint'] = { WidgetsHint: (props) => jsx('WidgetsHint', props) };
  dependencies['@/components/ui/grow-bar'] = { GrowBar: (p) => ({ type: 'View', props: { style: [p.style, p.axis === 'width' ? { width: `${p.size}%` } : { height: p.size }] } }) };
  dependencies['@/lib/account-freshness'] = load(path.join(root, 'src/lib/account-freshness.ts'), dependencies);
  dependencies['@/lib/splits'] = dependencies['@/lib/splits'] ?? load(path.join(root, 'src/lib/splits.ts'), dependencies);
  if (options.render) {
    const svg = { __esModule: true, default: 'svg', Circle: 'circle', Line: 'line', Path: 'path', Rect: 'rect' };
    dependencies['react-native-svg'] = svg;
    dependencies['@/components/ui/platform-symbol'] = { PlatformSymbol: (props) => props.fallback };
    dependencies['@/components/themed-text'] = load(path.join(root, 'src/components/themed-text.tsx'), dependencies);
    dependencies['@/components/ui/money'] = load(path.join(root, 'src/components/ui/money.tsx'), dependencies);
    dependencies['@/components/ui/rolling-money'] = { RollingMoney: (props) => dependencies['@/components/ui/money'].Money(props) };
    dependencies['@/components/ui/icon'] = load(path.join(root, 'src/components/ui/icon.tsx'), dependencies);
    dependencies['@/lib/categories'] = {
      getCategory: (id) => ({ id, type: 'expense', icon: ({dining:'dining', shopping:'bag', entertainment:'play', transport:'car'})[id] ?? 'receipt' }),
      categoryLabel: (meta) => typeof meta === 'string' ? meta : ({dining:'Dining',shopping:'Shopping',entertainment:'Entertainment',transport:'Transport'})[meta.id] ?? meta.id,
      isFixedCommitment: (category) => category === 'rent' || category === 'business',
    };
    const { CategoryAvatar } = load(path.join(root, 'src/components/ui/category-avatar.tsx'), dependencies);
    dependencies['@/components/ui/merchant-avatar'] = { MerchantAvatar: (props) => CategoryAvatar(props) };
  }
  dependencies['@/lib/reference-copy'] = load(path.join(root, 'src/lib/reference-copy.ts'), dependencies);
  dependencies['@/components/wafra-logo'] = { WafraMark: () => null };
  dependencies['@/lib/ledger-light-copy'] = load(path.join(root, 'src/lib/ledger-light-copy.ts'), dependencies);
  dependencies['@/components/history-reading-status'] = load(path.join(root, 'src/components/history-reading-status.tsx'), dependencies);
  dependencies['@/lib/money-picture-progress'] = load(path.join(root, 'src/lib/money-picture-progress.ts'), dependencies);
  dependencies['@/components/money-picture-progress'] = load(path.join(root, 'src/components/money-picture-progress.tsx'), dependencies);
  // Design language E: real band palettes; the scaffold renders its band and
  // sheet as children; the pattern is a separately subscribed component.
  dependencies['@/hooks/use-band'] = { useBand: (id) => themeModule.BandPalettes[options.theme ?? 'light'][id], useBandScheme: () => options.theme ?? 'light' };
  dependencies['@/hooks/use-theme'].ThemeScope = { Provider: 'ThemeScope' };
  dependencies['@/components/ui/band-scaffold'] = { BandScaffold: (props) => jsx('BandScaffold', { ...props, children: [props.bandContent, props.children] }) };
  dependencies['@/components/ui/your-pattern'] = { YourPattern: (props) => jsx('YourPattern', props) };
  dependencies['@/components/ui/spring-pressable'] = { SpringPressable: (props) => jsx('Pressable', props) };
  for (const name of ['band-figure', 'stat-tile', 'week-tiles']) {
    dependencies[`@/components/ui/band/${name}`] = load(path.join(root, `src/components/ui/band/${name}.tsx`), dependencies);
  }
  // Left in budgets' coin stack is decoration hidden from assistive tech; the
  // count it draws is the real coin arithmetic.
  dependencies['@/lib/coin-math'] = load(path.join(root, 'src/lib/coin-math.ts'));
  dependencies['@/components/ui/coins/coin-stack'] = { CoinStack: (props) => ({ type: 'CoinStack', props }) };
  dependencies['@/components/ui/coins/coin-disc'] = { ghostTone: () => ({}) };
  // Home's coin motion (Today's coins, the average's day columns, In against
  // Spent, an arriving row) as its final frame: values hold what they are
  // given and runs never start, as Reduce Motion shows them.
  native.Animated = (() => {
    const run = { start() {}, stop() {} };
    class Value { constructor(value) { this.value = value; } setValue(value) { this.value = value; } interpolate() { return this; } }
    return { View: 'View', Value, timing: () => run, spring: () => run, delay: () => run, sequence: () => run, parallel: () => run };
  })();
  dependencies['@/hooks/use-reduced-motion'] = { useReducedMotion: () => true, useMotionPreference: () => ({ ready: true, reducedMotion: true }) };
  dependencies['@/components/ui/coins/coin-motion'] = load(path.join(root, 'src/components/ui/coins/coin-motion.ts'), dependencies);
  dependencies['@/components/ui/coins/coin-token'] = { CoinToken: (props) => ({ type: 'CoinToken', props }) };
  dependencies['@/components/reference-home-summary'] = load(path.join(root, 'src/components/reference-home-summary.tsx'), dependencies);
  dependencies['@/lib/merchant-spending-copy'] = load(path.join(root, 'src/lib/merchant-spending-copy.ts'));
  const bankIdentity = load(path.join(root, 'src/lib/markets.ts'));
  Object.assign(dependencies['@/lib/markets'], { bankIdentityForName: bankIdentity.bankIdentityForName, bankBrandForName: bankIdentity.bankBrandForName });
  dependencies['@noble/hashes/sha2.js'] = require('@noble/hashes/sha2.js');
  dependencies['@noble/hashes/utils.js'] = require('@noble/hashes/utils.js');
  dependencies['@/lib/transfer-reconciliation'] = load(path.join(root, 'src/lib/transfer-reconciliation.ts'), dependencies);
  // Home counts every transfer waiting, as the Transfers card does (transferWaitingSummary), from source.
  dependencies['@/lib/transfer-activity'] = load(path.join(root, 'src/lib/transfer-activity.ts'), dependencies);
  dependencies['@/lib/transfer-people'] = load(path.join(root, 'src/lib/transfer-people.ts'), dependencies);
  dependencies['@/lib/transfer-review-copy'] = load(path.join(root, 'src/lib/transfer-review-copy.ts'), dependencies);
  dependencies['@/lib/transfer-activity-copy'] = load(path.join(root, 'src/lib/transfer-activity-copy.ts'), dependencies);
  dependencies['@/lib/period'].inPeriod = require('../build/period.js').inPeriod;
  dependencies['@/components/transfer-review-notice'] = load(path.join(root, 'src/components/transfer-review-notice.tsx'), dependencies);
  dependencies['@/lib/ledger'] = load(path.join(root, 'src/lib/ledger.ts'), dependencies);
  dependencies['@/lib/haptics'] = { tapped() {} };
  const { TransactionRow } = load(path.join(root, 'src/components/transaction-row.tsx'), dependencies);
  dependencies['@/components/transaction-row'] = { TransactionRow };
  // Home v3: the Spent hero, the transactions list and the Needs you pill
  // from source, and the saved layout every case starts from (home-v3-harness.cjs).
  dependencies['@/hooks/use-app-active'] = { useAppActive: () => true };
  require('./home-v3-harness.cjs').installHomeV3(dependencies, { load, jsx, language, events, options });
  const { default: Home } = load(
    path.join(root, 'src/screens/journal-home-screen.tsx'),
    dependencies,
    { process: { env: { EXPO_PUBLIC_WAFRA_FOUNDER_UNLOCK: options.founderUnlock ? '1' : '0' } } },
  );
  let tabTree = null;
  if (options.render) {
    const interpolate = (v, a, b) => b[0] + (v-a[0])/(a[1]-a[0])*(b[1]-b[0]);
    dependencies['react-native-reanimated'] = { __esModule: true, default: { View: 'View' },
      ReduceMotion: { System: 'system' }, interpolate, useAnimatedStyle: (fn) => fn(),
      useSharedValue: (value) => ({ value }), withSpring: (value) => value };
    dependencies['react-native-safe-area-context'] = { useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 10, left: 0 }) };
    dependencies['@/components/ui/tab-bar-metrics'] = { useTabBarMetrics: () => ({ measuredHeight: 78, setMeasuredHeight() {} }) };
    require('./tab-gesture-harness.cjs')(dependencies);
    const { WafraTabBar } = load(path.join(root, 'src/components/tab-bar.tsx'), dependencies);
    tabTree = WafraTabBar({ state: { index: 0, routes: ['index','flow','bills','wallet'].map((name) => ({name,key:name})) },
      navigation: { emit: () => ({ defaultPrevented: false }), navigate: (name) => events.push(['route',name]) } });
  }
  return { tree: Home(), tabTree, events, theme, language, amount, jsx, TransactionRow, dashboard };
}
function walk(node, results = []) {
  if (Array.isArray(node)) { for (const item of node) walk(item, results); }
  else if (node && typeof node === 'object') { results.push(node); walk(node.props?.children, results); }
  return results;
}
const text = (node) => Array.isArray(node) ? node.map(text).join(' ') : node && typeof node === 'object'
  ? text(node.props?.children) : typeof node === 'string' || typeof node === 'number' ? String(node) : '';
module.exports = { harness, walk, text };
