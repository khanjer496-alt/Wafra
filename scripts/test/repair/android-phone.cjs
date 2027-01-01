'use strict';
// A person's Android phone: the real inbox reader, parser, planner, executor
// and reducer. Only the phone's own parts are stood in for: its message store,
// its queue of bank notifications, its permission and its key store. Synthetic
// messages only. Requires `bash scripts/test/build.sh`.
process.env.TZ = 'Asia/Dubai';
const { createHash } = require('node:crypto');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const { loadStore } = require('../../perf/load-store.cjs');

const ROOT = path.resolve(__dirname, '../../..');
const BUILD = path.join(ROOT, 'scripts/test/build');
const built = (name) => require(path.join(BUILD, name));

let inbox = [];
let notifications = [];
/** Whose words were looked at since `readDuring` began: the numbers of the texts and of the notices. */
let read = [];
/** A row the phone hands out. Its time may be looked at for nothing, its words cost the time of reading them. */
const handedOut = (row, words) => {
  let looked = false;
  return Object.defineProperty({ ...row }, words, { enumerable: true, get() {
    if (!looked) read.push(row.id);
    looked = true;
    return row[words];
  } });
};
const nativeStub = (name, value) => {
  const file = require.resolve(path.join(BUILD, name));
  require.cache[file] = { id: file, filename: file, loaded: true, exports: { __esModule: true, default: value }, children: [], paths: [] };
};
nativeStub('sms-reader.js', {
  getInboxSms: async (since, beforeDate, beforeId, max) => inbox
    .filter((row) => row.date >= since && (row.date < beforeDate || (row.date === beforeDate && row.id < beforeId)))
    .sort((a, b) => b.date - a.date || b.id - a.id).slice(0, max).map((row) => handedOut(row, 'body')),
  getReceived: async () => [],
});
nativeStub('notification-reader.js', {
  isAvailable: () => true, isEnabled: () => true, clearCaptured: async () => true,
  getCaptured: async () => notifications.map((row) => handedOut({ sourceClass: 'trusted-bank', appLabel: row.title, ...row }, 'text')),
  ackCaptured: async (ids) => { notifications = notifications.filter((row) => !ids.includes(row.id)); return true; },
});
process.env.EXPO_PUBLIC_WAFRA_ANDROID_NOTIFICATION_CAPTURE_BETA = '1';
const expoCrypto = built('stub-expo-crypto.js');
expoCrypto.CryptoDigestAlgorithm = { SHA256: 'sha256' };
expoCrypto.digestStringAsync = async (_algorithm, data) => createHash('sha256').update(data, 'utf8').digest('hex');
built('stub-secure-store.js').__keychain.items.set('wafra.database.key.v1', 'a5'.repeat(32));
built('stub-react-native.js').Platform.OS = 'android';
// No screen: nothing rests between two messages for a person who uses the phone.
built('stub-react-native.js').AppState.currentState = null;

const { store, reducer, build } = loadStore();
const autoImport = build('auto-import');
const { materializeImportBatch } = build('ledger-import');
const { PARSER_VERSION, PARSER_BACKFILL_VERSION } = build('sms-parser');
const tray = build('alert-review-tray');
const { inboxNamesFor } = build('inbox-names');
const catchUp = build('inbox-catch-up');

const relay = { isRelayPlatform: () => false, getRelayConfig: async () => null, getBackgroundRelayConfig: async () => null,
  syncRelay: async () => { throw new Error('unexpected relay'); } };
const capture = load(path.join(ROOT, 'src/lib/capture.ts'), {
  '@/lib/auto-import': { ...autoImport, hasSmsPermission: async () => true, isSmsScanningAvailable: () => true },
  '@/lib/background-relay-storage': {}, '@/lib/relay': relay, '@/lib/sms-parser': { PARSER_VERSION, PARSER_BACKFILL_VERSION },
  '@/lib/review-source-bindings': build('review-source-bindings'), '@/lib/inbox-catch-up': catchUp,
});
const { createCaptureExecutor } = load(path.join(ROOT, 'src/lib/capture-executor.ts'), {
  '@/lib/auto-import': autoImport, '@/lib/capture': capture, '@/lib/relay': relay,
  '@/lib/capture-trace': { captureTrace() {}, captureTraceEnabled: () => false },
});

const AED = { schemaVersion: 2, currency: 'AED', exponent: 2 };
let serial = 0;
const makeId = (prefix) => `${prefix}-${Date.now()}-${++serial}-${100_000 + serial}`;
const asRows = (messages) => messages.map(([id, address, body, date]) => ({ id, address, body, date }));

function phone(messages) {
  inbox = asRows(messages);
  notifications = [];
  let state = reducer({ hydrated: false, transactions: [], accounts: [] }, { type: 'hydrate', state: {
    onboarded: true, language: 'en', marketId: 'AE', country: 'AE', ledgerMoney: AED, parserVersion: 999, recentRereadParserVersion: 999,
  } });
  const act = (action) => { state = reducer(state, action); return state; };
  const importBatch = (input) => {
    const batch = materializeImportBatch(input, state, makeId);
    act({ type: 'importBatch', ...batch });
    return { ids: batch.transactions.map((row) => row.id), durable: Promise.resolve() };
  };
  const executor = createCaptureExecutor({ ledger: {
    getState: () => state, getStateGeneration: () => 0, ensureDurable: async () => {}, setMarket: () => true, importBatch,
    stageReviewAlerts: (items, _qualifications, _bindings, mode) => {
      const batch = tray.admitPreparedReviewAlerts(state.reviewTray ?? tray.emptyAlertReviewTray(), items, Date.now(), mode);
      act({ type: 'setReviewTray', reviewTray: batch.state });
      return { admitted: batch.outcomes.filter((value) => value === 'admitted').length, durable: Promise.resolve(),
        retention: () => tray.reviewRetentionReceipts(state.reviewTray, items, Date.now()) };
    },
  } });
  const scan = () => executor.execute('routine');
  /** What the app goes on to read behind the scenes after a scan (use-auto-import.ts), or its first `steps` of it. */
  const behind = async (steps = Number.POSITIVE_INFINITY) => {
    const reader = { state: () => state, allowed: () => steps > 0, turn: async () => {} };
    try {
      await catchUp.readNewPages({ ...reader, scan: () => { steps -= 1; return scan(); } });
      await catchUp.readInboxCatchUp({ ...reader, step: () => { steps -= 1; return executor.execute('inbox-catch-up'); } });
    } catch (error) {
      // Nobody is told of it in the app either: the next scan starts it again.
      if (error.message !== 'The SMS inbox gave no messages') throw error;
    }
  };
  const open = async () => { await scan(); await behind(); };
  const olderReader = () => { state = { ...state, recentRereadParserVersion: PARSER_VERSION - 1 }; };
  return {
    act,
    get state() { return state; },
    set state(next) { state = next; },
    receive: (...rows) => { inbox.push(...asRows(rows)); },
    notify: (row) => { notifications.push(row); },
    scan, behind,
    /** Opening the app or pulling to refresh, and leaving it open until nothing is left to read. */
    refresh: open,
    /** A version with a newer message reader is installed. */
    update: olderReader,
    /** The first refresh after that. */
    refreshAfterUpdate: () => { olderReader(); return open(); },
    readDuring: async (work) => { read = []; await work(); return read.splice(0); },
    /** Import, "Read my messages": the full re-read the person asks for (import-sms.tsx). */
    readWholeInboxOnRequest: async () => {
      const found = await autoImport.scanInbox(0, state.merchantOverrides, undefined, undefined, { inboxNames: inboxNamesFor(state) });
      importBatch({ ...autoImport.buildImportPlan(found.parsed, state, found.newestTs, new Date(), found.declined).batch, parserRereadComplete: true });
    },
  };
}

module.exports = { phone, inbox: () => inbox, makeId, built, build, store, reducer, autoImport, catchUp, tray, materializeImportBatch, PARSER_VERSION };
