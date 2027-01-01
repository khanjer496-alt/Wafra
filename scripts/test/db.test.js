/**
 * The native persistence contract.
 *
 * WHAT HAPPENED. Signed Android Releases v41 and v42 lost everything across a
 * force-stop. Tap Start with sample data, Home fills with the UAE demo ledger,
 * use the app for minutes, force-stop, relaunch the same APK: onboarding is
 * back and the ledger is gone. On disk, `wafra-private.db` sat at 4096 bytes
 * with a 12392-byte WAL — one page and exactly three WAL frames, which is the
 * `CREATE TABLE` from the very first open and nothing else, ever. The mtimes
 * never moved off creation. Not one write in the app's life had landed.
 *
 * WHY. `state-storage.native.ts` wrote through
 * `db.withExclusiveTransactionAsync`. That helper does not run on the database
 * you called it on. It calls `Transaction.createAsync(db)`, which opens a
 * SECOND native connection to the same path with `useNewConnection: true`,
 * configured with nothing but the fields of `SQLiteOpenOptions`.
 * `SQLiteOpenOptions` has no cipher key field — there is no way to give that
 * connection a key — and `PRAGMA key` is per-connection state. So on a
 * SQLCipher database the transaction connection is UNKEYED, and the first
 * statement it prepares cannot decrypt page 1.
 *
 * Reads never went near it: `getItem` and `multiGet` use the keyed handle, so
 * hydration worked perfectly and truthfully reported that nothing was stored.
 * `multiSet` and `multiRemove` were the only two callers of the exclusive
 * transaction, and they were every write the app had.
 *
 * CORROBORATION, which is the part that turns this from a good story into a
 * diagnosis. The release logcat's SQLCipher mlock storm (errno 12, ENOMEM
 * against RLIMIT_MEMLOCK) appears at SAMPLE DISPATCH — at write time. A
 * SQLCipher connection allocates and locks its secure memory when it is
 * CONSTRUCTED. A design with one connection makes that noise once, at open.
 * Seeing it at every write is the second connection being built, in the logs,
 * on the device. The mlock warnings are not the bug; they are the fingerprint
 * of it.
 *
 * WHAT THIS FILE PINS. Four things now, because the fix grew a recovery path:
 *
 *   1. Our side never uses the exclusive transaction again, and the write path
 *      keeps the properties that made it safe to stop using it — including the
 *      ones a grep for a function name cannot see: that `destroy` is actually
 *      serialised, and that a queued write acquires its database INSIDE the
 *      queue rather than capturing a handle someone is about to close.
 *   2. A failed hydration reaches a recovery screen and never reaches
 *      onboarding, retry cannot flicker through onboarding on its way, and an
 *      erase that succeeded is not reported as a failure.
 *   3. Diagnostics cannot leak a ledger row, a key or a merchant name — by
 *      construction, not by blocklist — and cannot report one error four
 *      times.
 *   4. The build actually compiles SQLCipher in.
 *
 * Only a signed Release build can prove the fix. This file proves the cause
 * and holds the shape of the fix in place between builds.
 */
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

let pass = 0;
let fail = 0;
function ok(name, cond, detail) {
  if (cond) {
    pass += 1;
    console.log(`✓ ${name}`);
  } else {
    fail += 1;
    console.log(`✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const ROOT = path.join(__dirname, '../..');
function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}
function readIfPresent(rel) {
  try {
    return read(rel);
  } catch {
    return null;
  }
}

/**
 * The same trap perf-config.test.js documents: the comment explaining why an
 * API is banned is longer than the code, so a plain grep matches the
 * explanation and reads as the ban being violated.
 */
function stripComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\{\s*\/\/[^\n]*\n/g, '{\n')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/**
 * The body of the function or method whose header contains `header`, matched
 * by braces rather than by indentation.
 *
 * Several assertions below are about ORDER INSIDE ONE FUNCTION — "the database
 * is opened after the queue is entered", "the latch is cleared after the
 * destroy resolves". A file-wide regex cannot express those, and the version
 * of this file that tried was the reason a `destroy` that never called
 * `serialiseWrite` passed a test named "writes are serialised" for two
 * reviews: the name appeared elsewhere in the file, so the grep was satisfied.
 */
function bodyOf(source, header) {
  const start = source.indexOf(header);
  if (start === -1) return null;
  let i = source.indexOf('{', start);
  if (i === -1) return null;
  const open = i;
  let depth = 0;
  for (; i < source.length; i++) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, i);
    }
  }
  return null;
}

/** True when every needle appears, in the order given. */
function inOrder(body, ...needles) {
  let at = -1;
  for (const needle of needles) {
    const next = body.indexOf(needle, at + 1);
    if (next === -1) return false;
    at = next;
  }
  return true;
}

const storage = stripComments(read('src/lib/state-storage.native.ts'));

// ---------------------------------------------------------------------------
// 1. Our side.
// ---------------------------------------------------------------------------

ok('the encrypted write path never uses withExclusiveTransactionAsync',
  !/withExclusiveTransactionAsync/.test(storage),
  'it opens a second, unkeyed connection — every write through it fails to decrypt page 1 ' +
    'and the error was being swallowed two layers up. This is the v41/v42 data-loss bug');

/**
 * The narrower version of the same rule. `withExclusiveTransactionAsync` is not
 * the only way to end up on another connection, and `useNewConnection` is the
 * thing that actually breaks it — a new connection cannot be given the key.
 */
ok('the encrypted store never opens a second connection to the ledger',
  !/useNewConnection/.test(storage),
  'PRAGMA key is per-connection state and SQLiteOpenOptions cannot carry a key, so any ' +
    'second connection to this file is unkeyed by construction');

ok('writes take the write lock up front with BEGIN IMMEDIATE',
  /BEGIN IMMEDIATE/.test(storage),
  'withTransactionAsync stays on the keyed connection but expo documents it as interleavable ' +
    'with other async queries; a deferred BEGIN can lose the upgrade to a writer');

ok('every write transaction is committed and rolled back explicitly',
  /execAsync\('COMMIT'\)/.test(storage) && /execAsync\('ROLLBACK'\)/.test(storage),
  'BEGIN without both of these leaves the connection inside a transaction after a failure');

/**
 * A key that does not match the file is accepted silently by SQLCipher until
 * something decrypts page 1. Doing that deliberately at open is what makes a
 * key mismatch an attributable open failure instead of a mystery at first write.
 */
ok('opening the database verifies the key against page 1',
  /sqlite_master/.test(storage),
  'PRAGMA key never fails; only a read proves the key is right');

const openEncryptedBody = bodyOf(storage, 'async function openEncryptedDatabase');
ok('a retry waits for failed-handle cleanup before consulting the shared connection',
  !!openEncryptedBody &&
    inOrder(openEncryptedBody, 'await waitForDatabaseRecovery()', 'if (databasePromise)'),
  'expo-sqlite caches Android handles by path; checking databasePromise first can let a retry ' +
    'reuse a NativeDatabase that the previous failed open has not finished closing');

ok('open failures are attributed to a closed-vocabulary stage before arbitrary native text is dropped',
  !!openEncryptedBody &&
    inOrder(
      openEncryptedBody,
      "failureStage = 'sqlite-open'",
      "failureStage = 'cipher-key'",
      "failureStage = 'cipher-validation'",
      "failureStage = 'schema-init'",
      'recordStorageFailure(failureStage, error)',
    ),
  'ERR_UNEXPECTED by itself cannot tell support whether SecureStore, native SQLite open, ' +
    'SQLCipher page validation or schema bootstrap failed');

ok('a handle opened before a later initialization failure is closed before the retry rejects',
  !!openEncryptedBody &&
    inOrder(
      openEncryptedBody,
      'opened = db',
      'const recovery = beginDatabaseRecovery(opened)',
      'databasePromise = null',
      'await recovery',
      'throw error',
    ),
  'clearing the JS promise without closeAsync leaves expo-sqlite free to hand the same cached ' +
    'half-open handle straight back to Try again');

const recoverReadBody = bodyOf(storage, 'async function recoverSharedDatabaseAfterFailure');
ok('a native read failure retires the already-open shared connection before retry',
  !!recoverReadBody &&
    inOrder(
      recoverReadBody,
      'const opening = databasePromise',
      'const recovery = trackDatabaseRecovery',
      'databasePromise = null',
      'await recovery',
    ),
  'the incident was recorded as a read failure: keeping a resolved databasePromise would make ' +
    'Try again reuse the same failing NativeDatabase even though open itself had succeeded');

const singleReadBody = bodyOf(storage, 'async getItem(key)');
const batchReadBody = bodyOf(storage, 'async multiGet(keys)');
ok('single and batched hydration reads record distinct safe stages and recover the connection',
  !!singleReadBody && !!batchReadBody &&
    inOrder(singleReadBody, "recordStorageFailure('state-read', error)", 'await recoverSharedDatabaseAfterFailure()', 'throw error') &&
    inOrder(batchReadBody, "recordStorageFailure('state-batch-read', error)", 'await recoverSharedDatabaseAfterFailure()', 'throw error'),
  'support needs to distinguish the ledger metadata read from the chunk batch without retaining ' +
    'the native error message or any ledger content');

ok('ledger chunk hydration uses one batched SQLite read',
  /SELECT key, value FROM \$\{TABLE\} WHERE key IN/.test(storage) &&
    /getAllAsync<\{ key: string; value: string \}>/.test(storage),
  'cold launch must not execute one bridged SQLite query per 400-row transaction chunk');

// ---------------------------------------------------------------------------
// 1a. Serialisation, asserted structurally.
//
// The previous version of this section checked `/serialiseWrite/.test(storage)`
// and passed while `destroy` — named in the comment above `serialiseWrite` as
// the specific reason the queue exists — never called it once.
// ---------------------------------------------------------------------------

const destroyBody = bodyOf(storage, 'async destroy(prefix)');
ok('destroy is itself serialised against the write queue',
  !!destroyBody && /serialiseWrite\(/.test(destroyBody),
  'the queue exists precisely because destroy and migrateLegacyState write outside ' +
    'StoreProvider’s chain. A destroy that skips it can close the handle out from under ' +
    'an in-flight multiSet, and a multiSet can reopen the file between destroy’s close and ' +
    'its unlink — recreating the database the user just erased');

ok('the WHOLE destroy is inside the queue, not just its first step',
  !!destroyBody &&
    inOrder(
      destroyBody,
      'serialiseWrite(',
      'databasePromise = null',
      'SecureStore.deleteItemAsync',
      'SQLite.deleteDatabaseAsync',
      'AsyncStorage',
    ),
  'close, key deletion, file deletion and the legacy sweep have to be indivisible with ' +
    'respect to other writes; serialising only the close leaves the same window open');

/** Key before file, so a failed unlink leaves ciphertext with no key anywhere. */
ok('destroy still deletes the key before the database file',
  !!destroyBody &&
    destroyBody.indexOf('SecureStore.deleteItemAsync') <
      destroyBody.indexOf('SQLite.deleteDatabaseAsync'),
  'erase has to fail closed: if the file cannot be removed, what is left must already be ' +
    'undecryptable');

for (const method of ['async multiSet(entries)', 'async multiRemove(keys)']) {
  const body = bodyOf(storage, method);
  ok(`${method.replace(/async |\(.*/g, '')}: the database is acquired INSIDE the queued task`,
    !!body &&
      body.indexOf('serialiseWrite(') !== -1 &&
      body.indexOf('serialiseWrite(') < body.indexOf('openEncryptedDatabase('),
    'resolving the handle before queueing captures a connection that a destroy sitting ahead ' +
      'in the queue is about to close, and that a poisoned rollback is about to drop. The ' +
      'task then writes through a dead handle. Asking for the database when the task RUNS is ' +
      'the whole difference');
}

const multiSetBody = bodyOf(storage, 'async multiSet(entries)');
ok('large encrypted ledger saves batch changed chunks across the native SQLite bridge',
  !!multiSetBody &&
    /MULTISET_ROWS_PER_STATEMENT/.test(multiSetBody) &&
    /entries\.slice\(start, start \+ MULTISET_ROWS_PER_STATEMENT\)/.test(multiSetBody) &&
    /batch\.map\(\(\) => '\(\?, \?, \?\)'\)\.join\(', '\)/.test(multiSetBody) &&
    /await db\.runAsync\(/.test(multiSetBody) &&
    !/for \(const \[key, value\] of entries\)/.test(multiSetBody),
  'a 10k-20k row repair must not issue one awaited native execute per persisted 400-row chunk');

// ---------------------------------------------------------------------------
// 1b. A ROLLBACK that fails poisons the connection.
//
// expo-sqlite's Android module caches open databases by path and hands the same
// NativeDatabase back — `findCachedDatabase { ... }?.let { it.addRef() }` in
// SQLiteModule.kt — so dropping our promise and reopening by name returns the
// SAME connection, still inside the transaction the failed ROLLBACK left open.
// Every later BEGIN IMMEDIATE on it fails, with an error describing none of the
// real cause. Only a close actually releases it.
// ---------------------------------------------------------------------------

const recoveryCloseBody = bodyOf(storage, 'async function closeDatabaseForRecovery');
const recoveryTrackBody = bodyOf(storage, 'function trackDatabaseRecovery');
const recoveryBody = bodyOf(storage, 'function beginDatabaseRecovery');
ok('failed native handles are closed behind a shared recovery barrier',
  !!recoveryCloseBody && !!recoveryTrackBody && !!recoveryBody &&
    /closeAsync/.test(recoveryCloseBody) &&
    /recordStorageFailure\('connection-close'/.test(recoveryCloseBody) &&
    inOrder(recoveryTrackBody, 'const tracked', 'databaseRecoveryPromise = tracked', 'return tracked') &&
    /trackDatabaseRecovery\(closeDatabaseForRecovery\(db\)\)/.test(recoveryBody),
  'dropping a promise alone is not enough: the native cache would hand the same poisoned ' +
    'connection back to the next open, while a close failure still needs safe attribution');

const poisonBody = bodyOf(storage, 'async function poisonDatabase');
ok('a failed ROLLBACK installs the close barrier before dropping the shared handle',
  !!poisonBody &&
    inOrder(poisonBody, 'beginDatabaseRecovery(db)', 'databasePromise = null', 'await recovery'),
  'the barrier must exist before databasePromise becomes null or another read can race into ' +
    'openDatabaseAsync while the poisoned handle is still cached');

const writeTxnBody = bodyOf(storage, 'async function writeTransaction');
ok('the poison path is awaited from the ROLLBACK catch, before the original error is thrown',
  !!writeTxnBody &&
    inOrder(writeTxnBody, "execAsync('ROLLBACK')", 'await poisonDatabase(', 'throw error'),
  'awaited because this runs inside the write queue — finishing the close here is what ' +
    'guarantees the NEXT queued task cannot reopen the poisoned connection');

ok('the original error still wins attribution',
  !!writeTxnBody &&
    /catch \(rollbackError\)/.test(writeTxnBody) &&
    !/throw rollbackError/.test(writeTxnBody) &&
    /throw error/.test(writeTxnBody),
  'a ROLLBACK that also fails used to REPLACE the real cause, which is how the real cause ' +
    'stayed hidden. It must be recorded without being rethrown');

ok('the rollback problem is recorded exactly once',
  (storage.match(/recordStorageFailure\('rollback'/g) ?? []).length === 1,
  'once, in the poison path — not again on the way out, where it would displace the error ' +
    'that actually explains what the user lost');

// ---------------------------------------------------------------------------
// 2. Failures must not be silent, and must not be able to destroy data.
// ---------------------------------------------------------------------------

ok('the storage layer reports its failures',
  /recordStorageFailure/.test(storage),
  'persist() returns false and hydrate() presents onboarding; if neither end records anything, ' +
    'a total write failure is invisible — which is exactly how this shipped twice');

const store = stripComments(read('src/lib/store.tsx'));

/**
 * Load the pure hydration exports from store.tsx without mounting React
 * Native. The production functions themselves execute; only their platform
 * dependencies are replaced with deterministic test doubles. Transpiling at
 * test time means a focused `node db.test.js` never reads a stale build.
 *
 * `realModules` swaps named doubles back for the shipping modules out of
 * build/. Everything above this line wants the doubles — those assertions are
 * about the migration's own control flow and a real parser would make them
 * depend on the whole grammar. The pinned-merchant block at the bottom wants
 * the opposite: it is about what the REAL parser, the REAL heal and the REAL
 * override table do to each other across a launch, and every one of the three
 * doubles hides the defect it exists to catch.
 */
function loadHydrationExports(realModules = {}, captureProvider = false) {
  const ts = require('typescript');
  const execute = (rel, requireModule) => {
    const filename = path.join(ROOT, rel);
    const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
      fileName: filename,
    }).outputText;
    const loaded = { exports: {} };
    Function('require', 'module', 'exports', '__filename', '__dirname', output)(
      requireModule,
      loaded,
      loaded.exports,
      filename,
      path.dirname(filename),
    );
    return loaded.exports;
  };

  const sourceIdentity = execute('src/lib/capture-source-identity.ts', (id) => {
    throw new Error(`unexpected source identity dependency ${id}`);
  });
  const dedupe = execute('src/lib/dedupe.ts', (id) => {
    if (id === '@/lib/capture-source-identity') return sourceIdentity;
    throw new Error(`unexpected dedupe dependency ${id}`);
  });
  const parser = {
    PARSER_VERSION: 999,
    PARSER_BACKFILL_VERSION: 999,
    normalizeServiceName: (title) => title === 'Legacy service' ? 'Canonical service' : null,
    guessCategory: (title, _type, overrides) =>
      overrides?.[title.trim().toLowerCase()] ??
      (title === 'Unclassified merchant'
        ? 'dining'
        : title === 'ATM withdrawal'
          ? 'cash-withdrawal'
          : 'other'),
    parseSms: (raw) =>
      raw === 'now a statement'
        ? { kind: 'cardStatement' }
        : raw === 'now a bill'
          ? { kind: 'billDue' }
          : raw.startsWith('temporarily unsupported')
            ? null
            : { kind: 'transaction' },
  };
  const heal = {
    healPatch: (tx) => ({ id: tx.id, title: 'Reparsed merchant', category: 'dining', raw: null }),
    applyHealPatch: (tx, patch) => {
      const next = { ...tx, ...patch };
      if (patch.raw === null) delete next.raw;
      return next;
    },
  };
  const react = {
    createContext: () => ({}),
    useCallback: (fn) => fn,
    useContext: () => null,
    useEffect: () => {},
    useLayoutEffect: () => {},
    useMemo: (fn) => fn(),
    useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
    useRef: (value) => ({ current: value }),
    useState: (value) => [value, () => {}],
  };
  const identityState = (state) => state;
  const modules = {
    'expo-crypto': { randomUUID: () => require('node:crypto').randomUUID() },
    '@/lib/founder-pro': require('./build/founder-pro'),
    '@/lib/custom-categories': require('./build/custom-categories'),
    '@/lib/calendar-date': require('./build/calendar-date'),
    '@/lib/deleted-captures': require('./build/deleted-captures'),
    '@/lib/renamed-shop-rules': { rulesOfOldNames: () => (read) => read },
    '@/lib/backup-reminder': require('./build/backup-reminder'),
    '@/lib/private-alert-formats': require('./build/private-alert-formats'),
    '@/lib/private-alert-format-runtime': require('./build/private-alert-format-runtime'),
    // "Teach once" (Possible transactions): the real teaching input builder
    // and category suggestion, both pure.
    '@/lib/private-alert-teaching': require('./build/private-alert-teaching'),
    '@/lib/universal-categorization': require('./build/universal-categorization'),
    'react/jsx-runtime': {
      // StoreContext.Provider is the innermost element; the wrappers around it
      // (money locale, private mode, the selector handle) pass through the
      // store value already captured as their child. The harness renders the
      // provider without children, so the innermost element yields its value.
      jsx: (_type, props) => captureProvider
        ? (typeof props.children === 'object' && props.children !== null ? props.children : props.value)
        : {},
      jsxs: (_type, props) => captureProvider
        ? (typeof props.children === 'object' && props.children !== null ? props.children : props.value)
        : {},
      Fragment: Symbol('Fragment'),
    },
    react,
    // A UAE phone: these fixtures are launch-market ledgers, and the country
    // migration reads the device Region when a ledger predates `country`.
    'expo-localization': {
      useLocales: () => [{ languageCode: 'en' }],
      getLocales: () => [{ languageCode: 'en', regionCode: 'AE' }],
      useCalendars: () => [{ uses24hourClock: true }],
    },
    'react-native': {
      AppState: { addEventListener: () => ({ remove() {} }) },
      I18nManager: { isRTL: false, allowRTL() {}, forceRTL() {} },
      Platform: { OS: 'web' },
    },
    '@/lib/share-text': { cleanupGeneratedExports: async () => {} },
    '@/lib/backup-validation': require('./build/backup-validation'),
    '@/lib/transfer-reconciliation': require('./build/transfer-reconciliation'),
    '@/lib/accounts': {
      markCardsDistinct: identityState,
      mergeDuplicateAccounts: identityState,
      mergeRenewedCard: identityState,
      earlierCards: () => [],
      repairCardPaymentAccounts: identityState,
      repairDuplicateStatements: identityState,
      removeDeclinedTransactions: identityState,
    },
    '@/lib/format': { getMonthStartDay: () => 1, setMonthStartDay() {}, toISODate: () => '2026-08-03' },
    '@/lib/date-time-locale': { setDateTimeLocale() {} },
    '@/lib/theme-preference': { getThemePreference: () => 'system', setThemePreference() {} },
    '@/lib/amount-privacy': { loadAmountPrivacy: async () => {} },
    '@/lib/i18n': { getLanguage: () => 'en', detectLanguage: () => 'en', setLanguage() {} },
    '@/lib/system-language': require('./build/system-language'),
    // `setActiveMarket` returns whether the pack was applied: it refuses a pack
    // denominated differently from money the ledger already holds. The stub
    // says yes, which is the empty-ledger answer these fixtures start from.
    '@/lib/markets': {
      detectMarketId: () => 'AE',
      getActiveMarket: () => ({ id: 'AE' }),
      pinnedLedgerCurrencyCode: () => null,
      ledgerCurrencyExponent: () => 2,
      setActiveMarket: () => true,
      setLedgerCurrency() {},
      marketCurrencyCode: (id) => (id === 'SA' ? 'SAR' : 'AED'),
    },
    '@/lib/seed': { generateSeedTransactions: () => [], SEED_ACCOUNTS: [], SEED_BUDGETS: [] },
    '@/lib/heal': heal,
    '@/lib/sms-parser': parser,
    '@/lib/ledger': {
      internalTransferIds: () => new Set(),
      primeInternalTransferIds() {},
    },
    '@/lib/categories': require('./build/categories'),
    '@/lib/review-source-bindings': require('./build/review-source-bindings'),
    '@/lib/local-semantic-review': require('./build/local-semantic-review'),
    '@/lib/local-semantic-background-policy': require('./build/local-semantic-background-policy'),
    '@/lib/cards': { mergeImportedCardDues: (_existing, incoming) => incoming },
    // "Set today's balance" on a hand-kept account reads the real running figure.
    '@/lib/balances': require('./build/balances'),
    // Pure helpers for the Accounts/Bills redesign (applyBillEdit), real source.
    '@/lib/money-places': execute('src/lib/money-places.ts', (id) => require(id.replace('@/lib/', './build/'))),
    '@/lib/bills': require('./build/bills'),
    '@/lib/bill-alias': require('./build/bill-alias'),
    '@/lib/dedupe': dedupe,
    '@/lib/payment-flow': require('./build/payment-flow'),
    '@/lib/ledger-import': execute('src/lib/ledger-import.ts', (id) => require(id.replace('@/lib/', './build/'))),
    '@/lib/ledger-persistence': {
      createLedgerPersistence: () => ({ load: async () => null, save: async () => true }),
      LedgerResetError: class LedgerResetError extends Error {},
    },
    '@/lib/ledger-money': require('./build/ledger-money'),
    '@/lib/history-import': require('./build/history-import'),
    '@/lib/launch-performance': { markLaunchPhase() {} },
    '@/lib/onboarding': {
      allOnboardingGoalTitles: () => [],
      buildDeferredOnboardingPlan: () => null,
      mergeDeferredOnboardingPlan: (budgets, goals) => ({ budgets, goals }),
    },
    '@/lib/alert-review-tray': require('./build/alert-review-tray'),
    '@/lib/review-account': require('./build/review-account'),
    '@/lib/types': require('./build/types'),
    '@/lib/review-promotion': require('./build/review-promotion'),
    '@/lib/review-answer': require('./build/review-answer'),
    // The one spelling of a capture's source key: an answer in Review remembers which layout it taught.
    '@/lib/capture-source-identity': require('./build/capture-source-identity'),
    // Linked Wallet card planning (pure); the store owns only its write path.
    '@/lib/apple-pay-card-links': require('./build/apple-pay-card-links'),
    // Real quote cache; the store only reaches its network loader when a
    // foreign review is promoted, which this harness does not do.
    '@/lib/fx-rates': require('./build/fx-rates'),
    '@/lib/state-storage': { migrateLegacyState: async () => null, stateStorage: {} },
    '@/lib/storage-diagnostics': { recordStorageFailure: () => ({ category: 'unknown' }) },
    '@/lib/android-live-background-api': { waitForAndroidBackgroundCaptureIdle: async () => {} },
    '@/lib/trusted-bank-notification-packages': {
      bankNotificationAdmissionExpiresAt: () => Date.now() + 86_400_000,
    },
    // The REAL predicate, not a stub. It is what decides which rows a merchant
    // rule rewrites, and stubbing it here would let the store's blast radius
    // drift from the count the categorise screen prints beside the tap — the
    // exact drift the shared predicate exists to prevent.
    '@/lib/uncategorised': require('./build/uncategorised'),
    // Also the REAL module. sanitizeKnownBanks rewrites `parsed.knownBanks` on
    // every hydrate and accountsLabelledWithBank relabels accounts from it, so
    // both decide what a restored ledger actually contains. A stub here would
    // let hydration drift from what the app does, which is the one thing this
    // harness exists to pin.
    '@/lib/known-banks': require('./build/known-banks'),
    // The real country model: migration and the parser-pack choice are pure.
    '@/lib/country': require('./build/country'),
    // The real unproven-format policy: the store mirrors its setting and
    // writes its undo tombstones on hydrate/undo/delete.
    '@/lib/best-effort-autopost': require('./build/best-effort-autopost'),
    // The pure rule that joins a wallet's tap to the bank's own alert.
    '@/lib/wallet-tap-pairs': require('./build/wallet-tap-pairs'),
    // Public community bank shapes: pure validation, plus the on-device matcher switch.
    '@/lib/shared-alert-format-sync': require('./build/shared-alert-format-sync'),
    '@/lib/shared-alert-format-active': require('./build/shared-alert-format-active'),
    '@/lib/shared-alert-format-share': require('./build/shared-alert-format-share'),
    '@/lib/shared-alert-format-submit': { submitShapeAnonymously: async () => false, eraseSharingCredential: async () => {} },
    // Provider plumbing only: the locale key for memoised money text.
    '@/hooks/use-ledger-money': { MoneyLocaleProvider: ({ children }) => children },
    // Native widget bridge: clearAll only asks it to drop the widget summary.
    '../../modules/wafra-widgets': { clearWidgetSnapshot: () => {}, setWidgetSnapshot: () => {}, setAppPrivacy: async () => {} },
    '@/lib/logo-cache-lifecycle': { setLogoLookupsAllowed() {}, removeStoredLogoSearchResults: async () => {} },
    '@/lib/widget-sync': { invalidateWidgetSnapshotSync: async () => {}, requestWidgetSnapshotSync: () => ({ done: Promise.resolve('unchanged') }) },
    // The real selector helpers (dependency-free).
    '@/lib/store-selection': execute('src/lib/store-selection.ts', () => { throw new Error('store-selection has no imports'); }),
    // The real pause-boundary factory and rule (store.tsx builds StorePauseBoundary
    // from them at load). The boundary never renders in this harness.
    '@/lib/store-pause': execute('src/lib/store-pause.tsx', (id) => {
      if (id === 'react') return react;
      if (id === 'react/jsx-runtime') return { jsx: () => ({}), jsxs: () => ({}), Fragment: Symbol('Fragment') };
      if (id === '@/lib/store-selection') return execute('src/lib/store-selection.ts', () => { throw new Error('store-selection has no imports'); });
      throw new Error(`unexpected store-pause dependency ${id}`);
    }),
    // The real one-time BNPL category repair (it reads the real parser).
    '@/lib/bnpl-category-repair': require('./build/bnpl-category-repair'),
    '@/lib/subscriptions': require('./build/subscriptions'),
    // The real balance-chain induction modules: pure evidence, no native IO
    // until a capture pass asks for the device key.
    '@/lib/template-induction': require('./build/template-induction'),
    '@/lib/template-induction-runtime': require('./build/template-induction-runtime'),
    // The real anonymous usage counts: pure store helpers; no URL, so nothing is sent.
    '@/lib/usage-counts': require('./build/usage-counts'),
    // The real shared format library: pure store and matching; no URL, so no network.
    '@/lib/format-library': require('./build/format-library'),
    '@/lib/format-library-runtime': require('./build/format-library-runtime'),
    '@/lib/inbox-catch-up': require('./build/inbox-catch-up'),
    './balances': {},
    ...realModules,
  };
  return execute('src/lib/store.tsx', (id) => {
    if (Object.hasOwn(modules, id)) return modules[id];
    throw new Error(`unexpected store dependency ${id}`);
  });
}

const hydration = loadHydrationExports();
const { buildLaunchBenchmarkBackup } = require('./build/launch-benchmark.js');
const ledgerPersistenceSource = stripComments(read('src/lib/ledger-persistence.ts'));

{
  const dateLocale = require('./repair/load-typescript.cjs')(path.join(ROOT, 'src/lib/date-time-locale.ts'), {
    '@/lib/country-names': require('./build/country-names'),
  });
  let locales = [{ languageCode: 'en', languageTag: 'en-US', regionCode: 'GB' }];
  let calendars = [{ uses24hourClock: true }];
  const runtime = loadHydrationExports({
    'expo-localization': { useLocales: () => locales, getLocales: () => locales, useCalendars: () => calendars },
    '@/lib/date-time-locale': dateLocale,
  }, true);
  const at = new Date(2026, 10, 7, 14, 32);
  const date = () => dateLocale.regionalCivilDate('2026-11-07', 'en', { month: 'short', day: 'numeric' });
  const clock = () => dateLocale.regionalClock(at, 'en').replace(/[\u00a0\u202f]/g, ' ');
  // Model cached presentation from an earlier device setting: the provider
  // must install the current Region and hour cycle before any child formats.
  dateLocale.setDateTimeLocale({ languageTag: 'en-US', regionCode: 'US', uses24hourClock: false });
  runtime.StoreProvider({ children: null });
  ok('StoreProvider applies the actual device Region and 24-hour preference on its first render',
    date() === '7 Nov' && clock() === '14:32', JSON.stringify({ date: date(), clock: clock() }));

  calendars = [{ uses24hourClock: false }];
  runtime.StoreProvider({ children: null });
  ok('StoreProvider adopts an OS hour-cycle change on the next render without changing UI language',
    /^2:32 pm$/i.test(clock()), clock());

  // US order differs from the GB date above; a year-first Region such as JP
  // now keeps the month name too ("7 Nov", issue #268), so it cannot show this.
  locales = [{ languageCode: 'en', languageTag: 'en-US', regionCode: 'US' }];
  runtime.StoreProvider({ children: null });
  ok('StoreProvider adopts a changed device Region independently of an English language tag',
    date() === 'Nov 7', date());
  dateLocale.setDateTimeLocale(null);
}

ok('ledger metadata and transaction chunks are read under one native storage lease',
  /withSnapshotRead: \(task\) => serialiseWrite\(task\)/.test(storage) &&
    /withSnapshotRead[\s\S]*?storage\.withSnapshotRead[\s\S]*?readExistingSnapshot[\s\S]*?withSnapshotRead[\s\S]*?storage\.getItem[\s\S]*?storage\.multiGet/.test(ledgerPersistenceSource),
  'foreground hydration and a headless capture share one SQLCipher connection. Reading meta ' +
    'before a background write and chunks after it can produce a split snapshot or an uncoded ' +
    'native read failure; the complete snapshot read must hold the same queue as writes');

ok('legacy migration is outside the snapshot-read lease before the ledger is reread',
  /const readSnapshot[\s\S]*?readExistingSnapshot\(\)[\s\S]*?migrateLegacyState\(prefix\)[\s\S]*?readExistingSnapshot\(\)/.test(ledgerPersistenceSource),
  'legacy migration writes through the same encrypted queue, so attempting it while the read ' +
    'lease is held would deadlock behind itself');

ok('a failed hydration latches writes off',
  /mode = 'blocked'/.test(ledgerPersistenceSource) &&
    /if \(mode !== 'ready'\) return Promise\.resolve\(false\)/.test(ledgerPersistenceSource),
  'the state presented after a failed read was not read from disk. Saving it 700ms later is ' +
    'how an unreadable ledger becomes a destroyed one');

ok('a failed hydration is recorded, not just swallowed',
  /recordStorageFailure\('read'/.test(store),
  'the catch used to dispatch onboarded:false and nothing else');

ok('a failed save is recorded, not just swallowed',
  /recordStorageFailure\('write'/.test(store),
  'best-effort persistence still has to say when it made no effort at all');

/**
 * `storageFailure` must not be part of AppState. persist() writes every
 * AppState field except `hydrated`, so a failure flag living there would be
 * serialised into the record whose write just failed.
 */
const types = stripComments(readIfPresent('src/lib/types.ts') ?? '');
ok('the storage failure is not part of persisted AppState',
  !/storageFailure/.test(types),
  'it would be written into the very record that is failing to be written');

// ---------------------------------------------------------------------------
// 2a. The recovery surface.
//
// The old assertion here was `/storageFailure/.test(store)` under the name
// "the storage failure is exposed to the UI layer". It was true and it meant
// nothing: the store exposed the flag and NO SCREEN READ IT, so a device that
// could not read its ledger was still shown the welcome screen with "Start
// with sample data" on it.
// ---------------------------------------------------------------------------

const gateSrc = readIfPresent('src/components/onboarding-gate.tsx');
const recoverySrc = readIfPresent('src/components/storage-recovery.tsx');

if (!gateSrc || !recoverySrc) {
  ok('the recovery surface exists', false,
    `missing: ${!gateSrc ? 'src/components/onboarding-gate.tsx ' : ''}${
      !recoverySrc ? 'src/components/storage-recovery.tsx' : ''}`);
} else {
  const gate = stripComments(gateSrc);
  const recovery = stripComments(recoverySrc);

  ok('the onboarding gate consumes the storage failure',
    /storageFailure/.test(gate) && /hydrationFailed/.test(gate),
    'without reading it, the gate cannot tell a phone that has never run the app from one ' +
      'whose ledger it could not read — and it answers both with onboarding');

  ok('the gate hands the failure to a distinct recovery screen',
    /<StorageRecovery /.test(gate) &&
      /from '@\/components\/storage-recovery'/.test(gate),
    'the recovery state needs its own surface; reusing an onboarding step for it is how the ' +
      '"start over" button ends up on screen during a recoverable failure');

  ok('recovery is decided BEFORE the onboarding overlay is even computed',
    /showOverlay =\s*\n?\s*!showRecovery/.test(gate) &&
      gate.indexOf('if (showRecovery)') >= 0 &&
      gate.indexOf('if (showRecovery)') < gate.indexOf('if (!showOverlay'),
    'ordering is the guard. An early return placed after the overlay is built still lets a ' +
      'render of the welcome step through');

  /**
   * The recovery screen must be a dead end apart from retry and a confirmed
   * erase. Every identifier below is a route back into onboarding or into
   * writing something over the ledger we could not read.
   */
  const forbidden = [
    'loadDemoData',
    'setOnboarded',
    'startWithSample',
    'onboardPersonalizeCta',
    'buildOnboardingPlan',
    'importBatch',
  ].filter((name) => new RegExp(`\\b${name}\\b`).test(recovery));
  ok('the recovery screen offers no onboarding and no sample data',
    forbidden.length === 0,
    `found: ${forbidden.join(', ')} — every one of these writes over a ledger that is still ` +
      'on the device');

  ok('the recovery screen says the ledger was not changed',
    /storageRecoveryBody|storageRecoveryKeyBody/.test(recovery),
    'the single fact the user needs, and the one a generic error screen never gives them');

  ok('the recovery screen offers a real retry',
    /retryHydration/.test(recovery) && /storageRecoveryRetry/.test(recovery),
    '"force-stop and reopen" is not a recovery instruction to give someone whose ledger is ' +
      'on the line');

  ok('Android recovery does not show the iOS unlock hint',
    /Platform\.OS === 'ios' && !keyMismatch && !erased/.test(recovery),
    'the existing hint describes iOS protected storage; Android ERR_UNEXPECTED/SQLite recovery ' +
      'is not fixed by telling the user to unlock an already-unlocked phone');

  /**
   * Reachability, not source order. The erase handler is defined near the top
   * of the component and the button that opens the confirmation is near the
   * bottom, so comparing their offsets proves nothing — what matters is that
   * `clearAll` has exactly one call site, that its only caller is rendered
   * inside the confirmation branch, and that the button on the FIRST screen
   * opens that branch instead of erasing.
   */
  const eraseBody = bodyOf(recovery, 'const onErase = async');
  const confirmBranchAt = recovery.indexOf('if (confirmingErase)');
  ok('erase is behind a separate destructive confirmation',
    !!eraseBody &&
      /const cleanupCaptureQueue = isRelayPlatform\(\)/.test(eraseBody) &&
      /notificationReader\.clearCaptured\(\)/.test(eraseBody) &&
      /clearAll\(cleanupCaptureQueue\)/.test(eraseBody) &&
      (recovery.match(/clearAll\(/g) ?? []).length === 1 &&
      confirmBranchAt !== -1 &&
      confirmBranchAt < recovery.indexOf('onErase()') &&
      /storageRecoveryEraseCta[\s\S]{0,300}?setConfirmingErase\(true\)/.test(recovery) &&
      /storageRecoveryEraseTitle/.test(recovery) &&
      /storageRecoveryEraseConfirm/.test(recovery),
    'the only irreversible thing the app can do to itself must not be one tap away from a ' +
      'screen the user did not ask to be on');

  /**
   * Native error text must not reach the screen. The store hands over a
   * closed-vocabulary category; anything reading `.detail`, `.message` or
   * `.kind` here would be putting an arbitrary native string — possibly
   * carrying a merchant, an amount or the failing SQL — in front of the user
   * and into a screenshot.
   */
  ok('the recovery screen displays no native error detail',
    !/failure\.(detail|message|kind)/.test(recovery) &&
      !/storageFailure\.(detail|message|kind)/.test(recovery),
    'only `category`, which is a fixed vocabulary, may influence what is shown');
}

// ---------------------------------------------------------------------------
// 2b. Retry, and the erase latch.
// ---------------------------------------------------------------------------

const hydrateBody = bodyOf(store, 'const hydrate = useCallback');
ok('hydration clears the latch only AFTER a successful read',
  !!hydrateBody &&
    inOrder(
      hydrateBody,
      'await persistence.load()',
      'setHydrationFailed(false)',
      "dispatch({ type: 'hydrate'",
    ),
  'clearing it on the way in would reopen writes for the duration of a retry that is about ' +
    'to fail — and the debounced save fires in that window');

ok('an empty database counts as a successful read',
  !!hydrateBody &&
    /loaded = await persistence\.load\(\)[\s\S]*?let next: [^=]*= E2E_DEMO_LEDGER\s*\? demoState\(\)\s*:\s*\{ onboarded: false \}/.test(hydrateBody) &&
    /loaded = await persistence\.load\(\)[\s\S]*?if \(loaded\)[\s\S]*?setHydrationFailed\(false\)[\s\S]*?dispatch\(\{ type: 'hydrate', state: next, productActivityGranted \}\)/.test(hydrateBody),
  'a legitimately empty ledger and an unreadable one must not share a code path, but they ' +
    'must share the SUCCESS path — one `storageBlocked = false` reached by both, not a ' +
    'branch that leaves a genuinely new install latched off forever');

ok('transient encrypted read failures get exactly one automatic fresh-handle retry',
  !!hydrateBody &&
    /storageReadFailureMayRetry\(firstFailure\)/.test(hydrateBody) &&
    (hydrateBody.match(/await persistence\.load\(\)/g) ?? []).length === 2 &&
    /await new Promise<void>\(\(resolve\) => setTimeout\(resolve, 32\)\)/.test(hydrateBody),
  'the first ERR_UNEXPECTED batch read should not immediately replace the app with recovery, ' +
    'but retry must stay bounded to one fresh SQLCipher connection');

ok('the browser demo ledger is isolated to an explicit E2E export',
  /Platform\.OS === 'web'\s*&&\s*process\.env\.EXPO_PUBLIC_WAFRA_E2E_DEMO === '1'/.test(store) &&
    /EXPO_PUBLIC_WAFRA_E2E_DEMO=1 npx expo export/.test(
      fs.readFileSync(path.join(__dirname, '../e2e/run.sh'), 'utf8'),
    ),
  'production onboarding must never inherit the deterministic AED ledger used by browser tests');

const retryBody = bodyOf(store, 'const retryHydration = useCallback');
ok('the store exposes a retry that reruns hydration',
  !!retryBody && /await hydrate\(\)/.test(retryBody) && /retryHydration/.test(store),
  'the retry has to be the same read, not a second implementation of it');

ok('retry does not unlatch or clear the failure on its own',
  !!retryBody &&
    retryBody.indexOf('await persistence.reset') < retryBody.indexOf('setStorageFailure(null)') &&
    retryBody.indexOf('await persistence.reset') < retryBody.indexOf('setHydrationFailed(false)'),
  'clearing either one before the read resolves takes the recovery screen down and flickers ' +
    'onboarding into view mid-retry — with writes reopened while the outcome is unknown');

ok('an in-flight hydration can be superseded',
  /hydrationRun\.current !== run/.test(store) && /const run = \+\+hydrationRun\.current/.test(store),
  'a retry started while the first read is still running would otherwise let the older ' +
    'attempt dispatch its result last');

// ---------------------------------------------------------------------------
// 2c. Persisted-ledger migrations are lossless for authoritative user data.
// ---------------------------------------------------------------------------

{
  const now = Date.now();
  const validId = '40000000-0000-4000-8000-000000000001';
  const duplicateId = '40000000-0000-4000-8000-000000000002';
  const receipt = (id, kind, observedAt, expiresAt, extra = {}) => ({
    v: 1, id, kind, observedAt, expiresAt, ...extra,
  });
  const migrated = hydration.migratePersistedState({
    localCaptureQualifications: [
      receipt(validId, 'review', now - 2_000, now + 10_000),
      receipt(duplicateId, 'review', now - 1_000, now + 10_000),
      receipt(duplicateId, 'decline', now - 1_000, now + 10_000),
      receipt('40000000-0000-4000-8000-000000000003', 'review', now - 1_000, now),
      receipt('40000000-0000-4000-8000-000000000004', 'review', now - 1_000, now + 10_000,
        { body: 'must not hydrate' }),
    ],
  });
  ok('hydration fails closed and prunes encrypted local qualification receipts',
    JSON.stringify(migrated.localCaptureQualifications?.map((entry) => entry.id)) ===
      JSON.stringify([validId]) &&
      !JSON.stringify(migrated.localCaptureQualifications).includes('must not hydrate'),
    JSON.stringify(migrated.localCaptureQualifications));
}

{
  const saved = [];
  const persistence = {
    load: async () => null,
    save: async (snapshot) => {
      saved.push(JSON.parse(JSON.stringify(snapshot)));
      return true;
    },
    block() {},
    reset: async () => {},
    destroy: async () => {},
  };
  const runtime = loadHydrationExports({
    '@/lib/ledger-persistence': {
      createLedgerPersistence: () => persistence,
      LedgerResetError: class LedgerResetError extends Error {},
    },
  }, true);
  const ledger = runtime.StoreProvider({ children: null });
  const initialized = ledger.restoreBackup(JSON.stringify({
    app: 'wafra', version: 1, data: { transactions: [] },
  }));
  const consentPreserved = ledger.restoreBackup(JSON.stringify({
    app: 'wafra', version: 1, data: {
      transactions: [],
      captureOptOut: true,
    },
  }));
  ok('backup restore cannot replace this device’s local capture consent',
    initialized && consentPreserved && ledger.getStateSnapshot().captureOptOut === false,
    JSON.stringify(ledger.getStateSnapshot().captureOptOut));
  const warningId = '00000000-0000-0000-0000-00000000000A';
  const warningReceipt = ledger.recordIosCaptureWarning({
    dropped: 2,
    corrupt: true,
    recordedAt: 1_800_000_000_000,
    nativeWarningId: warningId,
  });
  const mismatchedWarningClear = ledger.clearIosCaptureWarning(
    '00000000-0000-0000-0000-00000000000B',
  );
  const matchingWarningClear = ledger.clearIosCaptureWarning(warningId);
  ok('iOS warning recovery compare-and-clears only the matching opaque generation',
    initialized && typeof warningReceipt?.durable?.then === 'function' &&
      !mismatchedWarningClear.cleared && matchingWarningClear.cleared &&
      ledger.getStateSnapshot().iosCaptureWarning === null &&
      saved.some((snapshot) => snapshot.iosCaptureWarning?.nativeWarningId === warningId) &&
      saved.at(-1).iosCaptureWarning === null,
    JSON.stringify({ mismatchedWarningClear, matchingWarningClear, latest: saved.at(-1) }));
  const now = Date.now();
  const reviewRecordId = '50000000-0000-4000-8000-000000000001';
  const reviewItem = {
    id: 'atomic_review_item_00001',
    sourceKey: 'atomic_review_source_001',
    observedAt: now - 2_000,
    expiresAt: now + 86_400_000,
    channel: 'inbox',
    parserVersion: 1,
    market: 'AE',
    institution: 'fab',
    grammar: {
      id: 'fab-launch-review', version: 1, channel: 'bank-alert',
      status: 'experimental', provenance: 'launch-registry',
    },
    amount: { currency: 'AED', minorUnits: '250000', exponent: 2 },
    direction: 'credit',
    family: 'transfer',
    rail: null,
    instrument: null,
  };
  const reviewReceipt = ledger.stageReviewAlerts([reviewItem], [{
    reviewId: reviewItem.id,
    qualification: { id: reviewRecordId, kind: 'review', observedAt: reviewItem.observedAt },
  }]);
  const reviewSnapshot = saved.at(-1);
  ok('the encrypted review write atomically contains admission and its exact qualification receipt',
    initialized && reviewReceipt.admitted === 1 &&
      JSON.stringify(reviewReceipt.qualificationIds) === JSON.stringify([reviewRecordId]) &&
      reviewSnapshot.reviewTray.pending.some((item) => item.id === reviewItem.id) &&
      reviewSnapshot.localCaptureQualifications.some((receipt) => receipt.id === reviewRecordId),
    JSON.stringify(reviewSnapshot));

  const declineRecordId = '50000000-0000-4000-8000-000000000002';
  const prior = {
    id: 'decline-atomic-row', type: 'expense', amountFils: 110800, category: 'other',
    accountId: 'main', title: 'Noon', date: '2026-08-25', source: 'sms',
  };
  const restored = ledger.restoreBackup(JSON.stringify({
    app: 'wafra', version: 1, data: { transactions: [prior] },
  }));
  const beforeMismatch = ledger.getStateSnapshot();
  let refused = null;
  try {
    refused = ledger.importBatch({
      importMoney: { schemaVersion: 2, currency: 'USD', exponent: 2 },
      transactions: [{ ...prior, title: 'Wrong currency' }], newAccounts: [], newHints: {},
      newDues: [], snapshots: {}, bankNames: {}, lastScanTs: 0,
    });
    refused?.durable?.catch(() => {});
  } catch {}
  ok('mismatched import returns rejected durability without synchronous throw or mutation',
    refused?.ids?.length === 0 && typeof refused?.durable?.then === 'function' &&
    ledger.getStateSnapshot() === beforeMismatch);
  let importReceipt = null;
  let validAttestationError = null;
  try {
    importReceipt = ledger.importBatch({
      importMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 },
      transactions: [], newAccounts: [], newHints: {}, newDues: [], newBills: [],
      snapshots: {}, bankNames: {}, cardTypes: {}, lastScanTs: 0,
      updates: [{ id: prior.id, remove: true }],
    }, [{
      qualification: { id: declineRecordId, kind: 'decline', observedAt: now - 1_000 },
      removedTransactionId: prior.id,
    }]);
  } catch (error) {
    validAttestationError = error;
  }
  const declineSnapshot = saved.at(-1);
  ok('the encrypted import write atomically contains decline removal and its exact qualification receipt',
    restored && !validAttestationError &&
      !declineSnapshot.transactions.some((row) => row.id === prior.id) &&
      declineSnapshot.localCaptureQualifications.some((receipt) => receipt.id === declineRecordId) &&
      JSON.stringify(importReceipt.qualificationIds) === JSON.stringify([declineRecordId]),
    String(validAttestationError ?? JSON.stringify(declineSnapshot)));
  ok('atomic qualification persistence contains no alert source attributes',
    !/(sender|body|merchant|amount|account|bank)/i.test(JSON.stringify(
      declineSnapshot.localCaptureQualifications,
    )), JSON.stringify(declineSnapshot.localCaptureQualifications));

  const emptyImport = (updates) => ({
    importMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 },
    transactions: [], newAccounts: [], newHints: {}, newDues: [], newBills: [],
    snapshots: {}, bankNames: {}, cardTypes: {}, lastScanTs: 0, updates,
  });
  const mapping = (id, removedTransactionId, extra = {}) => ({
    qualification: { id, kind: 'decline', observedAt: now - 1_000 },
    removedTransactionId,
    ...extra,
  });
  const second = { ...prior, id: 'decline-second-row' };
  const invalidAttestations = [
    ['empty/no-op batch', [], [mapping(
      '50000000-0000-4000-8000-000000000010', prior.id,
    )]],
    ['unrelated remove', [{ id: second.id, remove: true }], [mapping(
      '50000000-0000-4000-8000-000000000011', prior.id,
    )]],
    ['missing row', [{ id: 'missing-row', remove: true }], [mapping(
      '50000000-0000-4000-8000-000000000012', 'missing-row',
    )]],
    ['wrong transaction', [{ id: prior.id, remove: true }], [mapping(
      '50000000-0000-4000-8000-000000000013', second.id,
    )]],
    ['remove:false', [{ id: prior.id, remove: false }], [mapping(
      '50000000-0000-4000-8000-000000000014', prior.id,
    )]],
    ['duplicate native identity', [
      { id: prior.id, remove: true }, { id: second.id, remove: true },
    ], [
      mapping('50000000-0000-4000-8000-000000000015', prior.id),
      mapping('50000000-0000-4000-8000-000000000015', second.id),
    ]],
    ['duplicate removed identity', [{ id: prior.id, remove: true }], [
      mapping('50000000-0000-4000-8000-000000000016', prior.id),
      mapping('50000000-0000-4000-8000-000000000017', prior.id),
    ]],
    ['open mapping schema', [{ id: prior.id, remove: true }], [mapping(
      '50000000-0000-4000-8000-000000000018', prior.id, { sender: 'must-not-persist' },
    )]],
  ];
  for (const [name, updates, attestations] of invalidAttestations) {
    ledger.restoreBackup(JSON.stringify({
      app: 'wafra', version: 1, data: { transactions: [prior, second] },
    }));
    const writesBefore = saved.length;
    let error = null;
    try {
      ledger.importBatch(emptyImport(updates), attestations);
    } catch (caught) {
      error = caught;
    }
    ok(`decline attestation rejects ${name} before encrypted persistence`,
      error && saved.length === writesBefore &&
        !/(sender|body|merchant|amount|account|bank)/i.test(String(error)),
      JSON.stringify({ error: String(error), writesBefore, writesAfter: saved.length }));
  }

  {
    const pinned = { ...prior, id: 'decline-user-edited-row', userEdited: true };
    const forgedId = '50000000-0000-4000-8000-000000000019';
    ledger.restoreBackup(JSON.stringify({
      app: 'wafra', version: 1, data: { transactions: [pinned] },
    }));
    const writesBefore = saved.length;
    let receipt = null;
    let error = null;
    try {
      receipt = ledger.importBatch(emptyImport([{ id: pinned.id, remove: true }]), [
        mapping(forgedId, pinned.id),
      ]);
    } catch (caught) {
      error = caught;
    }
    const current = ledger.getStateSnapshot();
    ok('decline attestation rejects a remove:true patch when materialization preserves userEdited',
      error && receipt === null && saved.length === writesBefore &&
        current.transactions.some((row) => row.id === pinned.id) &&
        !current.localCaptureQualifications?.some((entry) => entry.id === forgedId) &&
        !/(sender|body|merchant|amount|account|bank)/i.test(String(error)),
      JSON.stringify({
        error: String(error), receipt, writesBefore, writesAfter: saved.length,
        transactions: current.transactions.map((row) => row.id),
        qualifications: current.localCaptureQualifications,
      }));
  }

  {
    const removable = { ...prior, id: 'decline-mixed-removable-row' };
    const pinned = {
      ...prior, id: 'decline-mixed-user-edited-row', userEdited: true,
    };
    const validId = '50000000-0000-4000-8000-000000000020';
    const forgedId = '50000000-0000-4000-8000-000000000021';
    ledger.restoreBackup(JSON.stringify({
      app: 'wafra', version: 1, data: { transactions: [removable, pinned] },
    }));
    const writesBefore = saved.length;
    let receipt = null;
    let error = null;
    try {
      receipt = ledger.importBatch(emptyImport([
        { id: removable.id, remove: true },
        { id: pinned.id, remove: true },
      ]), [
        mapping(validId, removable.id),
        mapping(forgedId, pinned.id),
      ]);
    } catch (caught) {
      error = caught;
    }
    const current = ledger.getStateSnapshot();
    ok('one surviving mapped row rejects the whole mixed decline batch atomically',
      error && receipt === null && saved.length === writesBefore &&
        current.transactions.some((row) => row.id === removable.id) &&
        current.transactions.some((row) => row.id === pinned.id) &&
        !current.localCaptureQualifications?.some(
          (entry) => entry.id === validId || entry.id === forgedId,
        ) && !/(sender|body|merchant|amount|account|bank)/i.test(String(error)),
      JSON.stringify({
        error: String(error), receipt, writesBefore, writesAfter: saved.length,
        transactions: current.transactions.map((row) => row.id),
        qualifications: current.localCaptureQualifications,
      }));
  }
}

const account = (id, extra = {}) => ({
  id,
  name: `Card •${id.slice(-4)}`,
  kind: 'card',
  openingFils: 0,
  color: '#000000',
  ...extra,
});
const due = (id, accountId, dueDate) => ({
  id,
  accountId,
  totalDueFils: 100000,
  minDueFils: 5000,
  dueDate,
  paidFils: 0,
});
const tx = (id, extra = {}) => ({
  id,
  type: 'expense',
  amountFils: 2500,
  category: 'other',
  accountId: 'card-0001',
  title: 'Ordinary merchant',
  date: '2026-08-01',
  source: 'sms',
  ...extra,
});

{
  const legacy = {
    accounts: [
      account('legacy-unknown', { cardType: undefined, snapshotFils: 500000, snapshotKind: 'balance' }),
      account('legacy-debit', { cardType: 'debit' }),
    ],
    cardDues: [
      due('old-unreplaced', 'legacy-unknown', '2025-01-01'),
      due('debit-due', 'legacy-debit', '2026-07-01'),
      due('orphan-due', 'missing-account', '2020-01-01'),
    ],
  };
  const migrated = hydration.migratePersistedState(legacy);
  const unknown = migrated.accounts.find((row) => row.id === 'legacy-unknown');
  const debit = migrated.accounts.find((row) => row.id === 'legacy-debit');
  ok('hydration preserves an unreplaced unsettled due older than 60 days',
    migrated.cardDues.some((row) => row.id === 'old-unreplaced'));
  ok('hydration preserves a due even when its legacy account cannot be repaired safely',
    migrated.cardDues.some((row) => row.id === 'orphan-due'));
  ok('a CardDue upgrades its legacy unknown account to credit and fixes snapshot semantics',
    unknown?.kind === 'card' &&
      unknown?.cardType === 'credit' &&
      unknown?.snapshotKind === 'limit' &&
      unknown?.snapshotFils === 500000);
  ok('a CardDue overrides a legacy debit fallback with authoritative credit evidence',
    debit?.kind === 'card' && debit?.cardType === 'credit');
}

{
  const backup = JSON.stringify({
    app: 'wafra',
    version: 1,
    data: {
      transactions: [],
      accounts: [
        account('backup-legacy', {
          cardType: 'debit',
          snapshotFils: 875000,
          snapshotKind: 'balance',
        }),
      ],
      cardDues: [due('backup-due', 'backup-legacy', '2025-03-01')],
    },
  });
  const restored = hydration.parseBackupForRestore(backup);
  const card = restored?.accounts?.find((row) => row.id === 'backup-legacy');
  ok('old backup restore applies the same due-authoritative migration as launch hydration',
    restored?.cardDues?.some((row) => row.id === 'backup-due') &&
      card?.kind === 'card' &&
      card?.cardType === 'credit' &&
      card?.snapshotKind === 'limit' &&
      card?.snapshotFils === 875000);
  ok('backup restore still rejects an invalid envelope',
    hydration.parseBackupForRestore(JSON.stringify({ app: 'not-wafra', data: { transactions: [] } })) === null);
  ok('backup restore rejects unknown future envelope versions',
    hydration.parseBackupForRestore(JSON.stringify({
      app: 'wafra', version: 2, data: { transactions: [] },
    })) === null);
  const benchmark = buildLaunchBenchmarkBackup(1_000, Date.UTC(2026, 0, 15));
  const restoredBenchmark = hydration.parseBackupForRestore(JSON.stringify(benchmark));
  ok('launch benchmark fixtures pass through the real backup restore parser',
    restoredBenchmark?.transactions?.length === 1_000 &&
      restoredBenchmark.transactions[0]?.title === 'Sample expense');
  const globalLedger = hydration.parseBackupForRestore(JSON.stringify({
      app: 'wafra',
      version: 1,
      data: {
        marketId: 'AE',
        ledgerMoney: { schemaVersion: 2, currency: 'KWD', exponent: 3 },
        transactions: [tx('mixed-money', { amountFils: 500 })],
      },
    }));
  ok('backup restore preserves an explicit global ledger currency independently of the launch parser pack',
    globalLedger?.ledgerMoney?.currency === 'KWD' &&
      globalLedger?.ledgerMoney?.exponent === 3 &&
      globalLedger?.transactions?.length === 1);
}

{
  const edited = [
    tx('edited-pan', { title: '4782********4833 User title', userEdited: true }),
    tx('edited-large', { amountFils: 100_000_001, userEdited: true }),
    tx('edited-income', { type: 'income', category: 'dining', userEdited: true }),
    tx('edited-service', { title: 'Legacy service', userEdited: true }),
    tx('edited-category', { title: 'Unclassified merchant', userEdited: true }),
    tx('edited-atm', { title: 'ATM withdrawal', category: 'other', userEdited: true }),
    tx('edited-raw', { title: 'My correction', raw: 'parser would replace this', userEdited: true }),
  ];
  const before = new Map(edited.map((row) => [row.id, JSON.stringify(row)]));
  const automatic = [
    tx('auto-pan', { title: '4782********4833 Machine title' }),
    tx('auto-large', { amountFils: 100_000_001 }),
    tx('auto-income', { type: 'income', category: 'dining' }),
    tx('auto-service', { title: 'Legacy service' }),
    tx('auto-category', { title: 'Unclassified merchant' }),
    tx('auto-atm', { title: 'ATM withdrawal', category: 'shopping' }),
    tx('auto-raw', { raw: 'reparse me' }),
  ];
  const migrated = hydration.migratePersistedState({ transactions: [...edited, ...automatic] });
  const byId = new Map(migrated.transactions.map((row) => [row.id, row]));
  ok('automatic hydration transforms preserve every userEdited row byte-for-byte',
    edited.every((row) => JSON.stringify(byId.get(row.id)) === before.get(row.id)),
    'masked PAN repair, income refile, service normalization, recategorization and raw ' +
      'reparse must leave exact persisted objects intact; large amounts are authoritative too');
  ok('the same hydration migration still repairs unedited rows',
    byId.get('auto-pan')?.title === 'Card payment' &&
      byId.get('auto-large')?.amountFils === 100_000_001 &&
      byId.get('auto-income')?.category === 'business' &&
      byId.get('auto-service')?.title === 'Canonical service' &&
      byId.get('auto-category')?.category === 'dining' &&
      byId.get('auto-atm')?.category === 'cash-withdrawal' &&
      byId.get('auto-raw')?.title === 'Reparsed merchant' &&
      byId.get('auto-raw')?.raw === undefined);
}

{
  const pinnedAtm = tx('pinned-atm', {
    title: 'ATM withdrawal',
    category: 'other',
  });
  const migrated = hydration.migratePersistedState({
    transactions: [pinnedAtm],
    merchantOverrides: { 'atm withdrawal': 'shopping' },
  });
  ok('a future ATM rule preserves the existing category during hydration',
    migrated.transactions[0]?.category === 'other');
  ok('the same ATM rule still applies to a newly parsed entry',
    require('./build/sms-parser').guessCategory('ATM withdrawal', 'expense', { 'atm withdrawal': 'shopping' }, 'ATM withdrawal') === 'shopping');
}

{
  const propertyTransfer = tx('property-transfer', {
    type: 'income',
    title: 'Property completion transfer',
    category: 'business',
    amountFils: 250_000_000,
    isTransfer: true,
  });
  const before = JSON.stringify(propertyTransfer);
  const migrated = hydration.migratePersistedState({ transactions: [propertyTransfer] });
  ok('hydration retains a legitimate persisted SMS transfer above AED 1M',
    migrated.transactions.length === 1 &&
      migrated.transactions[0].amountFils === 250_000_000 &&
      JSON.stringify(migrated.transactions[0]) === before);

  const unsupported = tx('unsupported-old-row', {
    title: 'Legacy property payment',
    category: 'business',
    raw: 'temporarily unsupported',
  });
  const unsupportedBefore = JSON.stringify(unsupported);
  const reparsed = hydration.migratePersistedState({ transactions: [unsupported] });
  ok('a temporary parser miss retains the persisted transaction and its raw evidence',
    reparsed.transactions.length === 1 &&
      JSON.stringify(reparsed.transactions[0]) === unsupportedBefore);
}

{
  const business = tx('anonymous-business', {
    type: 'income', title: 'Incoming transfer', category: 'business',
  });
  const dining = tx('anonymous-dining', {
    type: 'income', title: 'Inward remittance', category: 'dining',
  });
  const withPayer = tx('named-business', {
    type: 'income',
    title: 'Incoming transfer',
    category: 'business',
    raw: 'temporarily unsupported File Ref 123B/O ACME LLCClient payment',
  });
  const edited = tx('edited-anonymous-income', {
    type: 'income',
    title: 'Incoming transfer',
    category: 'business',
    userEdited: true,
  });
  const manual = tx('manual-anonymous-income', {
    type: 'income', title: 'Incoming transfer', category: 'business', source: 'manual',
  });
  const editedBefore = JSON.stringify(edited);
  const migrated = hydration.migratePersistedState({
    transactions: [business, dining, withPayer, edited, manual],
  });
  const byId = new Map(migrated.transactions.map((row) => [row.id, row]));
  ok('anonymous structural SMS income is migrated from business and spending to Other',
    byId.get(business.id)?.category === 'other' && byId.get(dining.id)?.category === 'other');
  ok('raw payer evidence prevents anonymous-income recategorization',
    byId.get(withPayer.id)?.category === 'business' &&
      byId.get(withPayer.id)?.raw === withPayer.raw);
  ok('anonymous-income migration stays narrow and preserves user intent',
    JSON.stringify(byId.get(edited.id)) === editedBefore &&
      byId.get(manual.id)?.category === 'business');

  const backup = JSON.stringify({
    app: 'wafra', data: { transactions: [business], accounts: [], cardDues: [] },
  });
  ok('backup restore also refiles legacy anonymous business income to Other',
    hydration.parseBackupForRestore(backup)?.transactions?.[0]?.category === 'other');
}

{
  const stale = tx('stale-remittance', {
    type: 'income',
    title: 'Inward remittance',
    isTransfer: true,
  });
  const edited = tx('edited-remittance', {
    type: 'income',
    title: 'Inward remittance',
    isTransfer: true,
    userEdited: true,
  });
  const neighbours = [
    edited,
    tx('raw-remittance', {
      type: 'income', title: 'Inward remittance', isTransfer: true, raw: 'still parsable',
    }),
    tx('manual-remittance', {
      type: 'income', title: 'Inward remittance', isTransfer: true, source: 'manual',
    }),
    tx('incoming-transfer', {
      type: 'income', title: 'Incoming transfer', isTransfer: true,
    }),
  ];
  const editedBefore = JSON.stringify(edited);
  const migrated = hydration.migratePersistedState({ transactions: [stale, ...neighbours] });
  const byId = new Map(migrated.transactions.map((row) => [row.id, row]));
  // A raw-bearing row used to be left alone here, on the reasoning that it
  // could reparse its way out. It could not: healing only ever ADDS the
  // transfer flag and never clears it, so those rows stayed stranded and their
  // income never counted. The parser no longer flags a remittance at all — the
  // ledger pairs it or keeps it as income — so every SMS row of this shape is
  // released. What must still be protected is unchanged: a row the user edited,
  // a manual entry, and a differently-titled "Incoming transfer".
  ok('hydration clears the stale SMS inward-remittance transfer flag, raw or not',
    byId.has(stale.id) && !('isTransfer' in byId.get(stale.id)) &&
      !('isTransfer' in byId.get('raw-remittance')) &&
      byId.get('manual-remittance')?.isTransfer === true &&
      byId.get('incoming-transfer')?.isTransfer === true);
  ok('the inward-remittance migration keeps userEdited rows byte-for-byte',
    JSON.stringify(byId.get(edited.id)) === editedBefore);

  const backup = JSON.stringify({
    app: 'wafra',
    data: { transactions: [stale], accounts: [], cardDues: [] },
  });
  const restored = hydration.parseBackupForRestore(backup);
  ok('backup restore clears the same stale inward-remittance transfer flag',
    restored?.transactions?.length === 1 &&
      restored.transactions[0].id === stale.id &&
      !('isTransfer' in restored.transactions[0]));
}

{
  const statement = tx('legacy-statement', { raw: 'now a statement' });
  const bill = tx('legacy-bill', { raw: 'now a bill' });
  const state = {
    transactions: [statement, bill],
    cardDues: [],
    bills: [],
    lastScanTs: 1785582000000,
  };
  const migrated = hydration.migratePersistedState(state);
  ok('hydration retains a raw row newly recognized as a card statement until a due exists',
    migrated.transactions.some((row) => row.id === statement.id) &&
      migrated.cardDues.length === 0 &&
      migrated.lastScanTs === state.lastScanTs);
  ok('hydration retains a raw row newly recognized as a bill until a bill exists',
    migrated.transactions.some((row) => row.id === bill.id) &&
      migrated.bills.length === 0 &&
      migrated.lastScanTs === state.lastScanTs);
}

{
  const first = tx('coffee-one', {
    title: 'Same coffee',
    amountFils: 2200,
    ts: 1785582000000,
    smsKey: 's1785582000000-2200',
  });
  const second = tx('coffee-two', {
    title: 'Same coffee',
    amountFils: 2200,
    ts: 1785582600000,
    smsKey: 's1785582600000-2200',
  });
  const genuine = hydration.finalizeHydrationTransactions([first, second]);
  ok('hydration preserves two genuine same-day equal purchases',
    genuine.length === 2 && genuine.some((row) => row.id === first.id) &&
      genuine.some((row) => row.id === second.id));

  const genuineInput = [first, second];
  const genuineIdentity = hydration.finalizeHydrationTransactions(genuineInput);
  ok('unchanged hydration preserves the transaction array identity',
    genuineIdentity === genuineInput);

  const editedIdentityRow = tx('edited-identity', {
    title: 'User corrected merchant',
    note: 'keep exactly',
    userEdited: true,
  });
  const editedIdentityInput = [editedIdentityRow, first];
  const editedIdentity = hydration.finalizeHydrationTransactions(editedIdentityInput);
  ok('unchanged hydration with a userEdited row preserves the transaction array identity',
    editedIdentity === editedIdentityInput);

  const edited = tx('edited-capture', {
    title: 'My coffee correction',
    note: 'keep exactly',
    userEdited: true,
    ts: 1785582000000,
    smsKey: 's1785582000000-2200',
  });
  const poorer = tx('poorer-capture', {
    title: 'Bank notification',
    viaPush: true,
    ts: 1785582001000,
    smsKey: edited.smsKey,
  });
  const before = JSON.stringify(edited);
  const reconciled = hydration.finalizeHydrationTransactions([poorer, edited]);
  ok('capture reconciliation preserves the userEdited winner byte-for-byte',
    reconciled.some((row) => row.id === edited.id && JSON.stringify(row) === before));

  const funding = tx('liv-funding', {
    title: 'Outgoing transfer',
    amountFils: 1216800,
    isTransfer: true,
    paymentFlowSide: 'funding',
    ts: Date.parse('2026-08-01T14:25:32Z'),
    smsKey: 's1785594332000-1216800',
  });
  const receipt = tx('fishbasket-receipt', {
    title: 'Fishbasket',
    amountFils: 1216800,
    paymentFlowSide: 'receipt',
    ts: Date.parse('2026-08-01T14:27:27Z'),
    smsKey: 's1785594447000-1216800',
  });
  const linkedPayment = hydration.finalizeHydrationTransactions([funding, receipt]);
  ok('hydration collapses a retained funding alert into its named bill receipt',
    linkedPayment.length === 1 && linkedPayment[0].id === receipt.id);
}

const persistedMigrationBody = bodyOf(store, 'export function migratePersistedState');
ok('the coarse pre-hydration day/amount/direction/title dedupe is gone',
  !!persistedMigrationBody &&
    !/const best = new Map/.test(persistedMigrationBody) &&
    !/importTs/.test(persistedMigrationBody) &&
    /finalizeHydrationTransactions/.test(store));

ok('hydration no longer ages out authoritative CardDue records',
  !!persistedMigrationBody &&
    !/60\s*\*\s*86400000/.test(persistedMigrationBody) &&
    !/cardDues\s*=\s*parsed\.cardDues\.filter/.test(persistedMigrationBody));

ok('hydration has no amount-only destructive transaction filter',
  !!persistedMigrationBody &&
    !/100_000_000/.test(persistedMigrationBody) &&
    !/amountFils\s*[<>]=?\s*\d+[\s\S]{0,120}?return \[\]/.test(persistedMigrationBody));

ok('a parser miss retains the old row instead of deleting it',
  !!persistedMigrationBody && /if \(!p\) return \[t\]/.test(persistedMigrationBody));

const restoreBackupBody = bodyOf(store, 'const restoreBackup = useCallback');
ok('backup restore migrates old state before dispatching it',
  !!restoreBackupBody &&
    inOrder(restoreBackupBody, 'parseBackupForRestore(json)', "dispatch({ type: 'restore'"));

{
  const markets = require('./build/markets');
  markets.setLedgerCurrency(null);
  markets.setActiveMarket('AE');
  markets.setLedgerCurrency('KWD', 3);
  const runtime = loadHydrationExports({ '@/lib/markets': markets });
  runtime.parseBackupForRestore(JSON.stringify({ app: 'wafra', data: {
    transactions: [], marketId: 'SA',
  } }));
  ok('backup preview preserves active parser and accounting context',
    markets.getActiveMarket().id === 'AE' && markets.pinnedLedgerCurrencyCode() === 'KWD' &&
    markets.ledgerCurrencyExponent() === 3);
  markets.setLedgerCurrency(null);
  markets.setActiveMarket('AE');
}
{
  let month = 1, theme = 'system', language = 'en';
  const runtime = loadHydrationExports({
    '@/lib/format': { setMonthStartDay: (v) => { month = v; }, getMonthStartDay: () => month },
    '@/lib/theme-preference': { setThemePreference: (v) => { theme = v; }, getThemePreference: () => theme },
    '@/lib/i18n': { detectLanguage: () => 'en', setLanguage: (v) => { language = v; }, getLanguage: () => language },
    '@/lib/accounts': { mergeDuplicateAccounts: () => { throw new Error('normalization failed'); } },
  }, true);
  const ledger = runtime.StoreProvider({ children: null });
  const before = ledger.getStateSnapshot();
  let result = 'threw';
  try { result = ledger.restoreBackup(JSON.stringify({ app: 'wafra', data: {
    transactions: [], monthStartDay: 20, themePreference: 'dark', language: 'ar',
  } })); } catch {}
  ok('normalization failure refuses restore without replacing ledger or preferences',
    result === false && ledger.getStateSnapshot() === before && month === 1 && theme === 'system' && language === 'en');
}

// External backups must be rejected before reducer side effects or replacement.
for (const [name, data] of [
  ['object accounts', { transactions: [], accounts: {} }],
  ['string budgets', { transactions: [], budgets: 'bad' }],
  ['negative expense', { transactions: [tx('invalid', { amountFils: -500, source: 'manual' })] }],
  ['fractional minor units', { transactions: [tx('invalid', { amountFils: 1.5, source: 'manual' })] }],
  ['impossible date', { transactions: [tx('invalid', { date: '2026-02-31', source: 'manual' })] }],
  ['duplicate transaction ids', { transactions: [tx('duplicate'), tx('duplicate')] }],
  ['invalid account reference type', { transactions: [tx('invalid', { accountId: {} })] }],
  ['invalid split total', { transactions: [tx('invalid', { splits: [{ category: 'other', amountFils: 1 }] })] }],
  ['invalid preferences', { transactions: [], monthStartDay: 90, appLock: 'false' }],
]) {
  ok(`backup rejects ${name}`, hydration.parseBackupForRestore(JSON.stringify({ app: 'wafra', version: 1, data })) === null);
}

// Capture identity controls duplicate reconciliation after restore. Only a
// four-digit tail and the closed instrument vocabulary may supply that proof.
for (const [name, captureInstrument] of [
  ['non-object capture identity', '4844'],
  ['null capture identity', null],
  ['incomplete capture tail', { last4: '44', kind: 'credit' }],
  ['non-digit capture tail', { last4: 'XX44', kind: 'credit' }],
  ['numeric capture tail', { last4: 4844, kind: 'credit' }],
  ['unknown capture kind', { last4: '4844', kind: 'cash' }],
  ['non-text capture bank', { last4: '4844', kind: 'credit', bankIdentity: {} }],
  ['empty capture bank', { last4: '4844', kind: 'credit', bankIdentity: '' }],
]) {
  const backup = { app: 'wafra', version: 1, data: {
    transactions: [tx('invalid-capture', { captureInstrument })],
  } };
  ok(`backup rejects ${name}`, hydration.parseBackupForRestore(JSON.stringify(backup)) === null);
}
for (const captureInstrument of [
  undefined,
  { last4: '0044', kind: 'unknown' },
  { last4: '4844', kind: 'credit', bankIdentity: 'enbd' },
]) {
  const restored = hydration.parseBackupForRestore(JSON.stringify({
    app: 'wafra', version: 1, data: {
      transactions: [tx('valid-capture', { captureInstrument, userEdited: true })],
    },
  }));
  ok(`backup preserves ${captureInstrument ? 'valid capture identity ' + captureInstrument.kind : 'legacy missing capture identity'}`,
    !!restored && JSON.stringify(restored.transactions[0].captureInstrument) === JSON.stringify(captureInstrument));
}

const { ledgerStateHasMoney } = require('./build/ledger-money');
ok('account-only ledgers pin their accounting currency',
  ledgerStateHasMoney({ accounts: [{ openingFils: 1 }] }) &&
    ledgerStateHasMoney({ accounts: [{ snapshotFils: 1 }] }) &&
    ledgerStateHasMoney({ accounts: [{ creditLimitFils: 1 }] }),
  'an opening balance, bank snapshot, or card limit must not be relabelled from AED to SAR');

const clearAllBody = bodyOf(store, 'const clearAll = useCallback');
ok('StoreProvider starts reset before it exposes the blank state',
  !!clearAllBody &&
    inOrder(
      clearAllBody,
      'hydrationRun.current += 1',
      'const resetOperation = persistence.reset(() => ({',
      "dispatch({ type: 'clearAll' })",
      'await resetOperation',
    ),
  'reset closes the module latch synchronously; dispatching first recreates the erase race');

ok('StoreProvider restores visible state only when erase itself failed',
  !!clearAllBody &&
    /resetError\?\.stage === 'initialize'/.test(clearAllBody) &&
    clearAllBody.indexOf("resetError?.stage === 'initialize'") <
      clearAllBody.indexOf("dispatch({ type: 'restore', state: previousState })") &&
    /recordStorageFailure\('destroy', original\)/.test(clearAllBody) &&
    /setHydrationFailed\(true\)/.test(clearAllBody),
  'an initialize failure follows a successful cryptographic erase, so restoring old data would lie');

const initializeFailureBody = clearAllBody?.slice(
  clearAllBody.indexOf("if (resetError?.stage === 'initialize')"),
  clearAllBody.indexOf("dispatch({ type: 'restore', state: previousState })"),
);
ok('post-erase initialization failure blocks the app and preserves its stage for truthful recovery',
  !!initializeFailureBody &&
    /setHydrationFailed\(true\)/.test(initializeFailureBody) &&
    /setStorageRecoveryState\(cleanupError \? 'erased-cleanup' : 'erased-initialize'\)/.test(initializeFailureBody) &&
    /throw new ClearAllError\(cleanupError \? 'cleanup' : 'initialize'/.test(initializeFailureBody) &&
    !/dispatch\(\{ type: 'restore'/.test(initializeFailureBody),
  'after cryptographic erase, ordinary editing must stay unavailable until storage reopens');

function loadLedgerPersistenceExports() {
  const ts = require('typescript');
  const filename = path.join(ROOT, 'src/lib/ledger-persistence.ts');
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename,
  }).outputText;
  const loaded = { exports: {} };
  Function('require', 'module', 'exports', '__filename', '__dirname', output)(
    (id) => { throw new Error(`unexpected ledger-persistence dependency ${id}`); },
    loaded,
    loaded.exports,
    filename,
    path.dirname(filename),
  );
  return loaded.exports;
}

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  const calls = [];
  const control = {
    readError: null,
    failSetCount: 0,
    destroyError: null,
    destroyGate: null,
    setGate: null,
  };
  const adapter = {
    async getItem(key) {
      calls.push({ op: 'get', key });
      if (control.readError) throw control.readError;
      return data.get(key) ?? null;
    },
    async multiGet(keys) {
      calls.push({ op: 'multiGet', keys: [...keys] });
      if (control.readError) throw control.readError;
      return keys.map((key) => [key, data.get(key) ?? null]);
    },
    async multiSet(entries) {
      const copied = entries.map(([key, value]) => [key, value]);
      calls.push({ op: 'set', entries: copied });
      const gate = control.setGate;
      control.setGate = null;
      if (gate) await gate;
      if (control.failSetCount > 0) {
        control.failSetCount -= 1;
        throw new Error('injected write failure');
      }
      for (const [key, value] of entries) data.set(key, value);
    },
    async multiRemove(keys) {
      calls.push({ op: 'remove', keys: [...keys] });
      for (const key of keys) data.delete(key);
    },
    async destroy(prefix) {
      calls.push({ op: 'destroy', prefix });
      if (control.destroyError) throw control.destroyError;
      if (control.destroyGate) await control.destroyGate;
      for (const key of [...data.keys()]) {
        if (key === prefix || key.startsWith(`${prefix}:`)) data.delete(key);
      }
    },
  };
  return { adapter, calls, control, data };
}

const ledgerModule = loadLedgerPersistenceExports();
const LEDGER_KEY = 'wafra/state/v1';
const testChunkTransactions = (transactions) => {
  const chunks = [];
  for (let end = transactions.length; end > 0; end -= 2) {
    chunks.push(JSON.stringify(transactions.slice(Math.max(0, end - 2), end)));
  }
  return chunks;
};
const createPersistence = (memory, migrateLegacyState = async () => false) =>
  ledgerModule.createLedgerPersistence({
    prefix: LEDGER_KEY,
    chunkSize: 2,
    currentChunkOrder: 'oldest-first',
    chunkTransactions: testChunkTransactions,
    storage: memory.adapter,
    migrateLegacyState,
  });
const snapshot = (name, transactions = []) => ({
  hydrated: true,
  onboarded: true,
  userName: name,
  transactions,
});

const asyncSuites = [];
asyncSuites.push((async () => {
  {
    const memory = memoryStorage();
    const persistence = createPersistence(memory);
    memory.control.readError = new Error('injected read failure');
    let loadFailed = false;
    try { await persistence.load(); } catch { loadFailed = true; }
    const setsBefore = memory.calls.filter((call) => call.op === 'set').length;
    const blocked = await persistence.save(snapshot('must-not-write'));
    ok('a failed load blocks every save without touching storage',
      loadFailed && blocked === false &&
        memory.calls.filter((call) => call.op === 'set').length === setsBefore);

    memory.control.readError = null;
    const empty = await persistence.load();
    const reopened = await persistence.save(snapshot('recovered'));
    ok('a successful retry distinguishes empty storage and reopens writes',
      empty === null && reopened === true &&
        JSON.parse(memory.data.get(LEDGER_KEY)).userName === 'recovered');
  }

  {
    const memory = memoryStorage();
    const persistence = createPersistence(memory);
    await persistence.load();
    persistence.block();
    ok('an explicit recovery block synchronously refuses every later save',
      await persistence.save(snapshot('must-not-write')) === false &&
        !memory.data.has(LEDGER_KEY));
  }

  {
    const memory = memoryStorage();
    let releaseFirst;
    let releaseSecond;
    const firstGate = new Promise((resolve) => { releaseFirst = resolve; });
    const secondGate = new Promise((resolve) => { releaseSecond = resolve; });
    let reads = 0;
    memory.adapter.getItem = async () => {
      reads += 1;
      if (reads === 1) {
        await firstGate;
        return null;
      }
      await secondGate;
      throw new Error('newer load failed');
    };
    const persistence = createPersistence(memory);
    const firstLoad = persistence.load();
    const secondLoad = persistence.load();
    releaseFirst();
    await firstLoad;
    const unsafeSave = persistence.save(snapshot('unsafe'));
    releaseSecond();
    try { await secondLoad; } catch {}
    ok('an older successful load cannot admit a save ahead of a newer failing load',
      await unsafeSave === false &&
        memory.calls.filter((call) => call.op === 'set').length === 0);
  }

  {
    const memory = memoryStorage();
    const events = [];
    const originalGet = memory.adapter.getItem;
    memory.adapter.getItem = async (key) => {
      events.push('get');
      return originalGet(key);
    };
    const persistence = createPersistence(memory, async () => {
      events.push('migrate');
      memory.data.set(LEDGER_KEY, JSON.stringify({ onboarded: true, transactions: [] }));
      return true;
    });
    await persistence.load();
    ok('load owns legacy migration and re-reads only after it succeeds',
      events.join(',') === 'get,migrate,get', events.join(','));
  }

  {
    const memory = memoryStorage();
    const persistence = createPersistence(memory);
    await persistence.load();
    let releaseDestroy;
    memory.control.destroyGate = new Promise((resolve) => { releaseDestroy = resolve; });
    let latest = snapshot('blank');
    let revision = 0;
    const reset = persistence.reset(() => ({ snapshot: latest, revision }));
    latest = snapshot('captured-during-erase', [{ id: 'fresh' }]);
    revision += 1;
    releaseDestroy();
    await reset;
    ok('reset persists activity that lands while encrypted destruction is pending',
      JSON.parse(memory.data.get(LEDGER_KEY)).userName === 'captured-during-erase' &&
        JSON.parse(memory.data.get(`${LEDGER_KEY}:tx:0`))[0].id === 'fresh');
  }

  {
    const memory = memoryStorage();
    const persistence = createPersistence(memory);
    await persistence.load();
    let releaseInitialize;
    memory.control.setGate = new Promise((resolve) => { releaseInitialize = resolve; });
    let latest = snapshot('before-initialize');
    let revision = 0;
    const reset = persistence.reset(() => ({ snapshot: latest, revision }));
    await Promise.resolve();
    await Promise.resolve();
    latest = snapshot('during-initialize', [{ id: 'fresh-during-write' }]);
    revision += 1;
    releaseInitialize();
    await reset;
    ok('reset reconciles activity that lands while blank initialization is pending',
      JSON.parse(memory.data.get(LEDGER_KEY)).userName === 'during-initialize' &&
        JSON.parse(memory.data.get(`${LEDGER_KEY}:tx:0`))[0].id === 'fresh-during-write');
  }

  {
    const memory = memoryStorage();
    let releaseLoad;
    const loadGate = new Promise((resolve) => { releaseLoad = resolve; });
    const originalGet = memory.adapter.getItem;
    memory.adapter.getItem = async (key) => {
      await loadGate;
      return originalGet(key);
    };
    const persistence = createPersistence(memory);
    const staleLoad = persistence.load();
    const blank = snapshot('blank');
    const reset = persistence.reset(() => ({ snapshot: blank, revision: 0 }));
    releaseLoad();
    await staleLoad;
    const refused = await persistence.save(snapshot('resurrected'));
    await reset;
    ok('an older load cannot reopen writes after reset has claimed the lifecycle',
      refused === false && JSON.parse(memory.data.get(LEDGER_KEY)).userName === 'blank');
  }

  {
    const memory = memoryStorage();
    const persistence = createPersistence(memory);
    await persistence.load();
    let releaseDestroy;
    memory.control.destroyGate = new Promise((resolve) => { releaseDestroy = resolve; });
    const blank = snapshot('blank');
    const reset = persistence.reset(() => ({ snapshot: blank, revision: 0 }));
    const reload = persistence.load();
    releaseDestroy();
    await reset;
    const between = await persistence.save(snapshot('too-early'));
    await reload;
    const after = await persistence.save(snapshot('after-reload'));
    ok('a load requested during reset remains the only operation that can reopen writes',
      between === false && after === true &&
        JSON.parse(memory.data.get(LEDGER_KEY)).userName === 'after-reload');
  }

  {
    const newer = [{ id: 'new-1' }, { id: 'new-2' }];
    const older = [{ id: 'old-1' }, { id: 'old-2' }];
    const current = memoryStorage({
      [LEDGER_KEY]: JSON.stringify({ txChunks: 2, txChunkOrder: 'oldest-first' }),
      [`${LEDGER_KEY}:tx:0`]: JSON.stringify(older),
      [`${LEDGER_KEY}:tx:1`]: JSON.stringify(newer),
    });
    const legacy = memoryStorage({
      [LEDGER_KEY]: JSON.stringify({ txChunks: 2 }),
      [`${LEDGER_KEY}:tx:0`]: JSON.stringify(newer),
      [`${LEDGER_KEY}:tx:1`]: JSON.stringify(older),
    });
    const currentLoaded = await createPersistence(current).load();
    const legacyLoaded = await createPersistence(legacy).load();
    ok('both chunk layouts reassemble byte-compatibly into newest-first rows',
      currentLoaded.transactions.map((row) => row.id).join(',') === 'new-1,new-2,old-1,old-2' &&
        legacyLoaded.transactions.map((row) => row.id).join(',') === 'new-1,new-2,old-1,old-2');
  }

  for (const edit of ['metadata-only', 'one-row']) {
    // Inline snapshots have no durable chunk bodies, even when their metadata
    // names the current layout. Reusing unchanged row identities here used to
    // replace the only full snapshot with metadata referencing missing chunks.
    const original = Array.from({ length: 5 }, (_, index) => ({
      id: `inline-${index}`, amountFils: 1000 + index,
    }));
    const memory = memoryStorage({
      [LEDGER_KEY]: JSON.stringify({
        transactions: original, txChunks: 0, txChunkOrder: 'oldest-first',
      }),
    });
    const persistence = createPersistence(memory);
    const loaded = await persistence.load();
    const transactions = edit === 'metadata-only' ? loaded.transactions
      : loaded.transactions.map((row, index) => index === 0
        ? { ...row, transferDecision: { ownership: 'external' } } : row);
    await persistence.save(snapshot('converted', transactions));
    const reloaded = await createPersistence(memory).load();
    ok(`inline ledger survives ${edit} save and a fresh persistence instance`,
      JSON.stringify(reloaded.transactions) === JSON.stringify(transactions) &&
        reloaded.transactions.length === 5,
      `expected 5 rows, reloaded ${reloaded.transactions.length}`);
    ok(`inline ${edit} conversion keeps exact money and row identities`,
      JSON.stringify(reloaded.transactions.map(({ id, amountFils }) => [id, amountFils])) ===
        JSON.stringify(original.map(({ id, amountFils }) => [id, amountFils])));
  }

  {
    // Chunk bodies are reused by ROW IDENTITY, not by re-serializing the whole
    // ledger on every save. Store snapshots are immutable, so a chunk made of
    // the same row objects has the same bytes; only a chunk holding a new or
    // replaced object is stringified and written.
    const memory = memoryStorage();
    const persistence = createPersistence(memory);
    await persistence.load();
    const oldest = { id: 'o1' }; const older = { id: 'o2' };
    const newer = { id: 'n1' }; const newest = { id: 'n2' };
    await persistence.save(snapshot('base', [newest, newer, older, oldest]));
    const setsAfterBase = memory.calls.filter((call) => call.op === 'set').length;
    const keysWritten = () => memory.calls.filter((call) => call.op === 'set').at(-1).entries.map(([key]) => key);

    // A fresh array of the very same objects: rows "changed" by identity,
    // bodies did not, so no chunk is written — only the meta key.
    await persistence.save(snapshot('same-rows', [newest, newer, older, oldest]));
    const sameRowsWrites = keysWritten();
    // Replacing one object in the newest chunk rewrites that chunk alone.
    await persistence.save(snapshot('edited', [{ id: 'n2', title: 'edited' }, newer, older, oldest]));
    const editedWrites = keysWritten();
    ok('an unchanged chunk is reused by row identity and never rewritten',
      memory.calls.filter((call) => call.op === 'set').length === setsAfterBase + 2 &&
        sameRowsWrites.length === 1 && sameRowsWrites[0] === LEDGER_KEY &&
        editedWrites.length === 2 && editedWrites.includes(`${LEDGER_KEY}:tx:1`) &&
        !editedWrites.includes(`${LEDGER_KEY}:tx:0`) &&
        JSON.parse(memory.data.get(`${LEDGER_KEY}:tx:1`))[0].title === 'edited' &&
        memory.data.get(`${LEDGER_KEY}:tx:0`) === JSON.stringify([older, oldest]));
  }

  {
    const memory = memoryStorage();
    const persistence = createPersistence(memory);
    await persistence.load();
    let release;
    memory.control.setGate = new Promise((resolve) => { release = resolve; });
    const first = persistence.save(snapshot('first', [{ id: 'a' }]));
    const second = persistence.save(snapshot('second', [{ id: 'b' }, { id: 'a' }]));
    release();
    await Promise.all([first, second]);
    ok('serialized saves leave the latest snapshot and matching chunk count on disk',
      JSON.parse(memory.data.get(LEDGER_KEY)).userName === 'second' &&
        JSON.parse(memory.data.get(LEDGER_KEY)).txChunks === 1 &&
        memory.calls.filter((call) => call.op === 'set').length === 2);
  }

  {
    const memory = memoryStorage();
    const persistence = createPersistence(memory);
    await persistence.load();
    const rows = Array.from({ length: 6 }, (_, index) => ({
      id: `history-${index}`,
      title: `row-${index}`,
    }));
    const running = (transactions) => ({
      ...snapshot('history-running', transactions),
      historyImport: {
        status: 'running', cursor: { beforeDateMs: 1, beforeId: 1 },
        scanned: 500, found: 100, startedAt: 1, updatedAt: 2, error: null,
      },
    });
    await persistence.save(running(rows));

    const edited = [...rows];
    edited[3] = { ...edited[3], title: 'healed' };
    const originalStringify = JSON.stringify;
    let transactionChunkSerializations = 0;
    JSON.stringify = function(value, ...args) {
      if (Array.isArray(value) && value.length > 0 &&
          value.every((row) => row && typeof row === 'object' && /^history-/.test(row.id ?? ''))) {
        transactionChunkSerializations += 1;
      }
      return originalStringify.call(JSON, value, ...args);
    };
    try {
      await persistence.save(running(edited));
    } finally {
      JSON.stringify = originalStringify;
    }
    ok('one history-page heal serializes only the chunk containing changed row identities',
      transactionChunkSerializations === 1,
      `${transactionChunkSerializations} transaction chunks serialized`);
  }

  {
    const rows = [{ id: 'n1' }, { id: 'n2' }, { id: 'o1' }, { id: 'o2' }];
    // Oldest-first bodies: chunk 0 holds the oldest rows, exactly as the
    // persistence module serializes them.
    const chunks = [JSON.stringify(rows.slice(2)), JSON.stringify(rows.slice(0, 2))];
    const memory = memoryStorage({
      [LEDGER_KEY]: JSON.stringify({ txChunks: 2, txChunkOrder: 'oldest-first' }),
      [`${LEDGER_KEY}:tx:0`]: chunks[0],
      [`${LEDGER_KEY}:tx:1`]: chunks[1],
    });
    const persistence = createPersistence(memory);
    await persistence.load();
    const edited = snapshot('edited', [{ ...rows[0], changed: true }, ...rows.slice(1)]);
    memory.control.failSetCount = 1;
    try { await persistence.save(edited); } catch {}
    await persistence.save(edited);
    const sets = memory.calls.filter((call) => call.op === 'set');
    ok('a failed save invalidates the diff cache so retry rewrites every chunk',
      sets.at(-1).entries.length === 3,
      `${sets.at(-1).entries.length} entries in retry`);
  }

  {
    const memory = memoryStorage();
    const persistence = createPersistence(memory);
    await persistence.load();
    await persistence.save(snapshot('old', [{ id: 'old' }]));
    memory.control.destroyError = new Error('injected destroy failure');
    const blank = snapshot('blank');
    const reset = persistence.reset(() => ({ snapshot: blank, revision: 0 }));
    const during = await persistence.save(snapshot('must-not-land'));
    let resetError = null;
    try { await reset; } catch (error) { resetError = error; }
    const after = await persistence.save(snapshot('also-blocked'));
    ok('a failed destroy blocks saves before, during, and after the failed reset',
      during === false && after === false &&
        resetError instanceof ledgerModule.LedgerResetError &&
        resetError.stage === 'destroy' &&
        JSON.parse(memory.data.get(LEDGER_KEY)).userName === 'old');
  }

  {
    const memory = memoryStorage();
    const persistence = createPersistence(memory);
    await persistence.load();
    let release;
    memory.control.setGate = new Promise((resolve) => { release = resolve; });
    const oldSave = persistence.save(snapshot('queued-old', [{ id: 'old' }]));
    const blank = snapshot('blank');
    const reset = persistence.reset(() => ({ snapshot: blank, revision: 0 }));
    const refused = await persistence.save(snapshot('resurrected', [{ id: 'old' }]));
    release();
    const [oldWritten] = await Promise.all([oldSave, reset]);
    const operations = memory.calls.filter((call) => call.op === 'set' || call.op === 'destroy');
    ok('reset supersedes queued saves, refuses resurrection, then writes blank after destroy',
      oldWritten === false && refused === false &&
        operations.map((call) => call.op).join(',') === 'destroy,set' &&
        JSON.parse(memory.data.get(LEDGER_KEY)).userName === 'blank');
  }

  {
    const memory = memoryStorage();
    const persistence = createPersistence(memory);
    await persistence.load();
    memory.control.failSetCount = 1;
    let resetError = null;
    const blank = snapshot('blank');
    try {
      await persistence.reset(() => ({ snapshot: blank, revision: 0 }));
    } catch (error) { resetError = error; }
    const blocked = await persistence.save(snapshot('must-stay-blocked'));
    await persistence.load();
    const retry = await persistence.save(snapshot('blank-retry'));
    ok('a blank initialization failure is distinct, blocks writes, and remains reload-retryable',
      resetError instanceof ledgerModule.LedgerResetError &&
        resetError.stage === 'initialize' && blocked === false && retry === true &&
        JSON.parse(memory.data.get(LEDGER_KEY)).userName === 'blank-retry');
  }
})());

// ---------------------------------------------------------------------------
// 3. Diagnostics may never leak a key or a ledger row, and may never throw.
// ---------------------------------------------------------------------------

const diagSrc = readIfPresent('src/lib/storage-diagnostics.ts');
if (!diagSrc) {
  ok('storage diagnostics module exists', false, 'src/lib/storage-diagnostics.ts is missing');
} else {
  const diag = stripComments(diagSrc);

  ok('diagnostics record to the console as well as to a file',
    /console\.warn/.test(diag),
    'on a SIGNED Android build the app is not debuggable, so `adb run-as` cannot read the ' +
      'sandbox — logcat is the only channel that can be retrieved from the build that ' +
      'actually reproduces the bug');

  ok('the log tag is fixed and greppable',
    /LOG_TAG = 'wafra:storage'/.test(diag),
    'an on-device measurement plan needs a string to filter logcat on');

  /**
   * Dead exports are not free here. Every one of these returns records built
   * from failure data, so a support screen that "just displays them" is a new
   * disclosure path — and there is no such screen. If one is ever built, it
   * should be built against a deliberate API rather than whatever was left
   * lying around.
   */
  const exported = [...diag.matchAll(/export (?:function|const) ([A-Za-z0-9_]+)/g)].map(
    (m) => m[1],
  );
  const appSources = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.tsx?$/.test(entry.name) && full !== path.join(ROOT, 'src/lib/storage-diagnostics.ts')) {
        appSources.push(fs.readFileSync(full, 'utf8'));
      }
    }
  })(path.join(ROOT, 'src'));
  const unused = exported.filter(
    (name) => !appSources.some((src) => new RegExp(`\\b${name}\\b`).test(src)),
  );
  ok('storage diagnostics exports nothing the app does not use',
    unused.length === 0,
    `unused: ${unused.join(', ')} — records assembled from failure data should not have ` +
      'readers that nothing calls');

  const MAX_DETAIL = Number((diagSrc.match(/const MAX_DETAIL = (\d+)/) ?? [])[1]);
  ok('MAX_DETAIL is a real number read from the module',
    Number.isInteger(MAX_DETAIL) && MAX_DETAIL > 0,
    'the bound assertion below is meaningless if this is NaN');

  /**
   * The redaction rules, exercised rather than grepped. `redact` is no longer
   * the privacy boundary — the allowlist below it is — but it is still the last
   * gate every console line passes through, and the PRAGMA case is the one way
   * this module could ever turn a storage bug into a key disclosure.
   */
  const redact = loadRedact(diagSrc);
  if (!redact) {
    ok('redact() is testable in isolation', false, 'could not extract redact() from the module');
  } else {
    const KEY = 'a'.repeat(64);

    ok('redact strips the key out of a failing PRAGMA',
      !redact(`Error executing PRAGMA key = "x'${KEY}'";`).includes(KEY),
      'the one way this module could turn a storage bug into a key disclosure');

    ok('redact strips a bare hex key',
      !redact(`near "${KEY}": syntax error`).includes(KEY),
      'the key reaches native as hex; it must not survive any framing');

    ok('redact strips quoted literals',
      !redact(`constraint failed: '{"amountFils":123456,"title":"Carrefour"}'`).includes(
        'Carrefour',
      ),
      'a bound parameter echoed back by native would be a ledger row in a log file');

    ok('redact still says which operation failed',
      /PRAGMA key/.test(redact(`Error executing PRAGMA key = "x'${KEY}'";`)),
      'a message redacted down to nothing is not a diagnostic. The statement name has to ' +
        'survive even though its argument must not');

    /**
     * The old form of this was `length < 400` against a cap of 240 — it passed
     * with the truncation removed entirely, and it passed with the cap raised
     * by half. Pinned to the constant instead: the cap plus the one ellipsis
     * character the truncation appends.
     */
    ok('redact truncates to exactly MAX_DETAIL plus the ellipsis',
      redact('x'.repeat(5000)).length === MAX_DETAIL + 1,
      `${redact('x'.repeat(5000)).length} chars for a cap of ${MAX_DETAIL}`);

    ok('redact does not throw on non-strings',
      safe(() => redact(undefined)) && safe(() => redact({ a: 1 })) && safe(() => redact(null)),
      'it runs inside catch blocks; throwing there would mask the failure it is reporting');
  }

  /**
   * The whole module is called from inside catch blocks around the user's
   * money. Every side-effecting path has to be individually guarded — a single
   * unguarded `file.write` would turn a recoverable storage failure into a
   * crash on the error path.
   */
  const bodies = diag.split(/export function |function /).slice(1);
  const effectful = bodies.filter((body) =>
    /console\.warn|diagnosticsFile\(\)|JSON\.parse|JSON\.stringify|ensureLoaded\(\)|scheduleFlush\(\)|flushNow\(\)/.test(
      body,
    ),
  );
  const unguarded = effectful
    .filter((body) => !/try\s*\{/.test(body))
    .map((body) => body.slice(0, body.indexOf('(')).trim());
  ok('every side-effecting diagnostics path is wrapped in try/catch',
    effectful.length > 0 && unguarded.length === 0,
    `unguarded: ${unguarded.join(', ')} (of ${effectful.length} effectful)`);

  ok('the diagnostics file write is throttled',
    /MIN_WRITE_INTERVAL_MS/.test(diag) && /lastWritten/.test(diag),
    'File.write is synchronous and runs on the JS thread. A failing device produces these in ' +
      'bursts — every debounced save, every retry — so rewriting the same twelve rows each ' +
      'time spends JS-thread time during the incident the user is trying to recover from');
}

// ---------------------------------------------------------------------------
// 3a. Diagnostics, actually executed.
//
// Everything above this line is a grep. These run the real module, because the
// property that matters — "an arbitrary native string cannot reach the record"
// — is not visible in the source. The old test asserted that `redact` removed
// QUOTED text, and a native error carrying an UNQUOTED merchant name, IBAN or
// amount sailed through it into logcat and onto disk.
// ---------------------------------------------------------------------------

const diagBuild = path.join(__dirname, 'build/storage-diagnostics.js');
if (!fs.existsSync(diagBuild)) {
  console.log('- storage-diagnostics not transpiled, skipping the executed diagnostics checks');
} else {
  const diagnostics = require(diagBuild);
  const warn = console.warn;
  const logged = [];
  console.warn = (line) => logged.push(String(line));
  try {
    /**
     * A native error of the worst realistic shape: no quotes anywhere, and a
     * merchant, an amount, an IBAN and a key all sitting in plain text. Every
     * one of these is in the message because expo-sqlite errors echo the
     * failing statement, and the ledger's values are what that statement binds.
     */
    const nasty = new Error(
      'insert failed for Carrefour Mall of the Emirates 1234.56 AED ' +
        'AE070331234567890123456 pragma key = x' + 'a'.repeat(64),
    );
    nasty.code = 'SQLITE_CORRUPT';
    const record = diagnostics.recordStorageFailure('write', nasty);
    const serialised = JSON.stringify(record) + '\n' + logged.join('\n');

    const leaks = [
      'Carrefour',
      'Emirates',
      '1234.56',
      'AE070331234567890123456',
      'a'.repeat(64),
    ].filter((needle) => serialised.includes(needle));
    ok('no part of an arbitrary native message reaches the record or the log',
      leaks.length === 0,
      `leaked: ${leaks.join(', ')} — this is why the message is classified and DROPPED ` +
        'rather than filtered. A blocklist only removes what someone thought of');

    ok('the record keeps a stable error code',
      record.code === 'SQLITE_CORRUPT',
      `code was ${JSON.stringify(record.code)} — an identifier-shaped code is what makes two ` +
        'reports comparable; without it every failure looks alike');

    ok('the record classifies the failure',
      record.category === 'corrupt',
      `category was ${JSON.stringify(record.category)}`);

    ok('the record keeps the error constructor',
      record.kind === 'Error',
      `kind was ${JSON.stringify(record.kind)}`);

    /**
     * The distinction the recovery screen depends on: a key that no longer
     * opens the file cannot be retried into working, and the screen must not
     * imply otherwise.
     */
    const mismatch = diagnostics.recordStorageFailure(
      'open',
      new Error('file is not a database'),
    );
    ok('a key mismatch is classified as one',
      mismatch.category === 'key-mismatch',
      `category was ${JSON.stringify(mismatch.category)} — the recovery screen chooses its ` +
        'copy from this, and offering "try again" for a lost key is a lie');

    /** An unrecognised message must degrade to useless, not to revealing. */
    const unknown = diagnostics.recordStorageFailure(
      'read',
      new Error('Talabat payout 500.00 to IBAN AE999999999999999999999'),
    );
    ok('an unrecognised message classifies as unknown and carries nothing',
      unknown.category === 'unknown' &&
        !JSON.stringify(unknown).includes('Talabat') &&
        !JSON.stringify(unknown).includes('500.00') &&
        unknown.code === null,
      JSON.stringify(unknown));

    const locked = new Error('database is locked');
    locked.code = 'SQLITE_BUSY';
    const lockedFailure = diagnostics.recordStorageFailure('state-batch-read', locked);
    ok('only transient read categories are eligible for one automatic retry',
      diagnostics.storageReadFailureMayRetry(unknown) === true &&
        diagnostics.storageReadFailureMayRetry(lockedFailure) === true &&
        diagnostics.storageReadFailureMayRetry(mismatch) === false &&
        diagnostics.storageReadFailureMayRetry(record) === false,
      'unknown/locked may recover on a freshly opened handle; key mismatch and corruption must ' +
        'fail closed without repeatedly touching the encrypted ledger');

    /** A merchant name is not an error code, however single-word it is. */
    const fakeCode = new Error('boom');
    fakeCode.code = 'Carrefour Mall';
    ok('a code that is not code-shaped is dropped',
      diagnostics.recordStorageFailure('write', fakeCode).code === null,
      'error.code is only kept in the shapes real codes come in — SQLITE_*, errno, ERR_*, ' +
        'or a bare result number');

    /**
     * One throw, four frames that each want to report it: openEncryptedDatabase
     * records `open`, multiSet records `write`, persist records `write` again,
     * and a durability caller records it once more. That filled the twelve-slot
     * ring buffer four times as fast and wrote the file on each one.
     */
    const shared = new Error('disk I/O error');
    const inner = diagnostics.recordStorageFailure('open', shared);
    logged.length = 0;
    const outerA = diagnostics.recordStorageFailure('write', shared);
    const outerB = diagnostics.recordStorageFailure('read', shared);
    ok('the same error object is recorded once, keeping the innermost operation',
      outerA === inner && outerB === inner && inner.op === 'open',
      `ops seen: ${inner.op}/${outerA.op}/${outerB.op} — the innermost frame is the one that ` +
        'knows the failure happened at open rather than merely somewhere under write');

    ok('a deduplicated report does no further logging',
      logged.length === 0,
      `${logged.length} extra console lines for an error already recorded`);
  } finally {
    console.warn = warn;
  }
}

/**
 * Pull `redact` out of the TypeScript source without a compiler. It is a pure
 * string function with no imports, so the body transpiles to itself once the
 * type annotations are gone.
 */
function loadRedact(source) {
  const start = source.indexOf('export function redact');
  if (start === -1) return null;
  let depth = 0;
  let i = source.indexOf('{', start);
  const open = i;
  for (; i < source.length; i++) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  const body = source.slice(open + 1, i);
  // The body reads module-level caps (MAX_DETAIL). Carry the plain-literal
  // constants in with it rather than duplicating their values here, so a change
  // to the cap is exercised instead of quietly diverging from what is tested.
  const consts = [...source.matchAll(/^(?:export )?const ([A-Z_]+) = ([^;\n]+);$/gm)]
    .map(([, name, expr]) => `const ${name} = ${expr};`)
    .join('\n');
  try {
    return new Function('input', `${consts}\n${body}`.replace(/:\s*string(?=[;\s=)])/g, ''));
  } catch {
    return null;
  }
}

function safe(fn) {
  try {
    fn();
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// 4. The upstream behaviour the diagnosis rests on.
//    Skipped rather than failed when node_modules is absent, matching
//    perf-config.test.js, so the suite still runs on a bare checkout.
// ---------------------------------------------------------------------------

const sqliteDb = readIfPresent('node_modules/expo-sqlite/build/SQLiteDatabase.js');
const sqliteOpts = readIfPresent('node_modules/expo-sqlite/build/NativeDatabase.d.ts');

if (!sqliteDb || !sqliteOpts) {
  console.log('- expo-sqlite not installed, skipping the upstream checks');
} else {
  /**
   * The mechanism. If this stops being true, the ban above is no longer
   * load-bearing and the comment explaining it is wrong.
   */
  ok('withExclusiveTransactionAsync still runs on a separate connection',
    /Transaction\.createAsync\(this\)/.test(sqliteDb) &&
      /useNewConnection:\s*true/.test(sqliteDb),
    'the entire diagnosis is that this helper does not run on the database you called it on');

  ok('the transaction connection is still built from SQLiteOpenOptions alone',
    /new ExpoSQLite\.NativeDatabase\(db\.databasePath, flattenOpenOptions\(options\)\)/.test(
      sqliteDb,
    ),
    'if it ever inherits connection state, an unkeyed transaction connection stops being ' +
      'inevitable and this should be re-measured rather than re-read');

  /**
   * The reason the second connection CANNOT be fixed by passing an option:
   * there is no option to pass. The day expo-sqlite adds one, this fails and
   * the right answer changes from "never use that helper" to "give it the key".
   *
   * The pattern used to be `/\bkey\?|cipher|password|passphrase/i`, which only
   * matched an OPTIONAL `key?` — the exact day expo added a REQUIRED `key:`
   * field, the check would have kept passing and the workaround would have
   * stayed in place for no reason. Matched as a property declaration now.
   */
  const optionsBlock = sqliteOpts.slice(
    sqliteOpts.indexOf('interface SQLiteOpenOptions'),
    sqliteOpts.indexOf('type FlattenedOpenOptions'),
  );
  ok('SQLiteOpenOptions still has no way to carry a cipher key',
    optionsBlock.length > 0 &&
      !/\bkey\s*\??\s*:/i.test(optionsBlock) &&
      !/\b(cipher|password|passphrase)\s*\??\s*:/i.test(optionsBlock),
    'if expo-sqlite gained a key option, the workaround in state-storage.native.ts is no ' +
      'longer the only fix and this file’s reasoning needs revisiting');

  /**
   * The alternative we DID move to. It has to stay on `this`.
   */
  const withTxn = sqliteDb.slice(
    sqliteDb.indexOf('async withTransactionAsync'),
    sqliteDb.indexOf('async withExclusiveTransactionAsync'),
  );
  ok('withTransactionAsync still runs on the calling connection',
    withTxn.length > 0 &&
      /this\.execAsync\('BEGIN'\)/.test(withTxn) &&
      !/createAsync/.test(withTxn),
    'this is the contrast that proves the exclusive variant is the odd one out');
}

const sqliteModule = readIfPresent(
  'node_modules/expo-sqlite/android/src/main/java/expo/modules/sqlite/SQLiteModule.kt',
);
if (!sqliteModule) {
  console.log('- expo-sqlite Android sources not installed, skipping the connection-cache check');
} else {
  /**
   * Why a poisoned connection has to be CLOSED and not merely forgotten. If
   * this cache ever goes away, dropping `databasePromise` would be sufficient
   * on its own and `poisonDatabase` is doing unnecessary work — but while it is
   * here, reopening by name returns the same connection with the failed
   * ROLLBACK's transaction still open.
   */
  ok('expo-sqlite still hands back a cached connection for the same path',
    /findCachedDatabase \{/.test(sqliteModule) && /it\.addRef\(\)/.test(sqliteModule),
    'if this changed, poisonDatabase’s close is no longer load-bearing and the comment ' +
      'explaining it is wrong');
}

// ---------------------------------------------------------------------------
// 5. SQLCipher has to actually be compiled in.
//
// `PRAGMA key` on a plain SQLite build is an UNRECOGNISED pragma, and SQLite
// ignores unrecognised pragmas WITHOUT ERROR. A build without SQLCipher writes
// the ledger in plaintext while every test above still passes and nothing at
// runtime says a word.
//
// This is checked in two places and NEITHER of them is the local `android/`
// directory. That directory is gitignored and regenerated: whatever is in it
// on someone's laptop says nothing about what the release build produces, and
// treating it as authoritative would be a test that passes because of a stale
// artefact. The release workflow runs `expo prebuild`, so the generated
// gradle.properties only exists inside that run — which is where the guard has
// to live.
//
// Independently confirmed on the artefact itself: the signed v43 APK was
// unpacked and `libexpo-sqlite.so` contains `sqlcipher` and `exsqlite3_key`
// symbols. That is the ground truth these two config checks stand in for
// between builds.
// ---------------------------------------------------------------------------

const appJson = readIfPresent('app.json');
if (!appJson) {
  console.log('- app.json not readable, skipping the SQLCipher build-config check');
} else {
  const config = JSON.parse(appJson);
  const plugins = config.expo?.plugins ?? [];
  const sqlitePlugin = plugins.find((p) => Array.isArray(p) && p[0] === 'expo-sqlite');
  ok('expo-sqlite is configured with useSQLCipher',
    !!sqlitePlugin && sqlitePlugin[1]?.useSQLCipher === true,
    'without it expo.sqlite.useSQLCipher is never written to gradle.properties, SQLITE_HAS_CODEC ' +
      'is not defined, and PRAGMA key is silently ignored — leaving the ledger in plaintext ' +
      'with nothing anywhere reporting a problem');
}

const workflow = readIfPresent('.github/workflows/build-apk.yml');
if (!workflow) {
  ok('the release workflow exists', false, '.github/workflows/build-apk.yml is missing');
} else {
  const prebuildAt = workflow.indexOf('expo prebuild');
  const guardAt = workflow.search(/expo\\?\.sqlite\\?\.useSQLCipher=true/);
  // The invocation, not the word. This was `indexOf('assembleRelease')`, which
  // takes the first occurrence ANYWHERE — so a comment further up the file
  // that merely named the step moved `gradleAt` above the guard and failed
  // this assertion, reporting a plaintext-ledger risk that did not exist. A
  // security check that cries wolf at prose is one people learn to re-run
  // until it passes. The property is unchanged: the guard must sit between
  // prebuild and the command that actually builds.
  // The release workflow may select a build variant inside a guarded run
  // block. Match the executable command itself, whether it is the whole `run:`
  // value or a line inside `run: |`; prose never starts with `./gradlew`.
  const gradleAt = workflow.search(/^\s*(?:run:\s*)?\.\/gradlew\s+assembleRelease\b/m);

  ok('the release workflow verifies SQLCipher after prebuild',
    guardAt !== -1,
    'app.json says what we asked for; only the generated gradle.properties says what we got. ' +
      'Nothing else in this repo can tell the difference');

  ok('the guard runs after prebuild and before Gradle',
    prebuildAt !== -1 && guardAt > prebuildAt && gradleAt !== -1 && guardAt < gradleAt,
    'after prebuild because that is when the file first exists; before Gradle so a plaintext ' +
      'APK is never built at all, rather than built and then discovered');

  ok('the guard fails the build rather than warning',
    /::error::[^\n]*useSQLCipher|::error::[^\n]*SQLCipher/.test(workflow) &&
      /useSQLCipher[\s\S]{0,400}?exit 1/.test(workflow),
    'a warning in a 15-minute build log is not a guard');
}

/* ── a pinned category survives the release that renames its merchant ────
 *
 * WHAT HAPPENED. `setMerchantOverride` used to stamp `userEdited` on every row
 * a merchant rule touched. That was laundering — hundreds of rows the user
 * never opened counted as hand-corrected — and c79a2d6 rightly stopped it. But
 * `userEdited` was also the thing that kept `healPatch` off those rows
 * (heal.ts returns null on it), and nothing replaced it.
 *
 * The trigger is already in this repo. a2838e4 added five `SERVICE_NAMES`
 * entries — Shein, Dr. Vranjes, Foot Locker, M.H. Alshaya — which is to say it
 * changed the title the parser produces for messages ALREADY on users' phones.
 * The retitle in `migratePersistedState` renames the row, the rule stays keyed
 * on the spelling the row no longer carries, and three things break at once:
 * the pin stops reaching the row and heal overwrites the user's category with
 * the parser's; `raw` is dropped as "readable now", which is the only path any
 * later release has back to an already-imported row; and `parserCoverage`
 * moves the row out of `decided` and into `categorised`, crediting the user's
 * own answer to the parser — the exact laundering c79a2d6 removed, arriving
 * through the back door.
 *
 * The blast radius is the opposite of harmless. heal's deliberate-category
 * branch requires `p.categoryGuess !== prior.category`, so it fires ONLY where
 * the new parser is confidently different from what the user pinned — which is
 * exactly why the user pinned it. It hits the highest-value pins.
 *
 * Nothing here is stubbed: the real parser renames the row, the real heal
 * decides what to do with it, and the real coverage function scores it.
 */
{
  const real = loadHydrationExports({
    '@/lib/sms-parser': require('./build/sms-parser'),
    '@/lib/heal': require('./build/heal'),
    '@/lib/renamed-shop-rules': require('./build/renamed-shop-rules'),
    '@/lib/ledger': require('./build/ledger'),
    // The real pack module, with only the device-locale probe pinned. Naming
    // its exports one at a time here meant every export the hydration path
    // later reached for — the ledger-currency pin among them — arrived as
    // `undefined` at call time rather than as a missing-stub failure.
    '@/lib/markets': { ...require('./build/markets'), detectMarketId: () => 'AE' },
  });
  const { parserCoverage } = require('./build/accuracy');
  const { normalizeServiceName } = require('./build/sms-parser');

  const SHEIN_SMS =
    'Purchase of AED 123.00 with card ending 1234 at WWW.SHEIN.COM on 01/07/2026';

  // The premise, asserted rather than assumed: this release renames the row.
  // If a future edit drops the Shein rule this block would pass vacuously.
  ok('the parser renames this merchant, which is what puts the pin at risk',
    normalizeServiceName('Www.shein.com') === 'Shein',
    String(normalizeServiceName('Www.shein.com')));

  const onDisk = () => ({
    transactions: [
      // The pinned row. `groceries` is the user's answer; the parser reads
      // this merchant as `shopping`, which is what makes heal's deliberate
      // branch fire. No `userEdited` — c79a2d6 stopped setting it, and this
      // fix must not put it back.
      {
        id: 'pinned', type: 'expense', amountFils: 12300, category: 'groceries',
        accountId: 'main', title: 'Www.shein.com', date: '2026-07-01',
        source: 'sms', raw: SHEIN_SMS,
      },
      // A row nobody pinned, carried alongside so this cannot pass by turning
      // heal off.
      {
        id: 'unpinned', type: 'expense', amountFils: 4500, category: 'other',
        accountId: 'main', title: 'Card purchase', date: '2026-07-02',
        source: 'sms',
        raw: 'Purchase of AED 45.00 with card ending 1234 at CARREFOUR, DUBAI on 02/07/2026',
      },
    ],
    merchantOverrides: { 'www.shein.com': 'groceries' },
    marketId: 'AE',
  });

  const before = onDisk();
  const coverageBefore = parserCoverage(before);
  const after = real.migratePersistedState(onDisk());
  const pinned = after.transactions.find((t) => t.id === 'pinned');
  const unpinned = after.transactions.find((t) => t.id === 'unpinned');
  const coverageAfter = parserCoverage(after);

  ok('the row still takes the parser\'s better name',
    pinned.title === 'Shein', pinned.title);
  ok('but the category the user pinned survives the rename',
    pinned.category === 'groceries', pinned.category);
  ok('and the pin is not laundered back into a hand edit',
    pinned.userEdited === undefined, String(pinned.userEdited));
  ok('the raw message survives, so a later release can still reach this row',
    pinned.raw === SHEIN_SMS, String(pinned.raw));

  // The rule follows the merchant. This is the half a per-row marker cannot
  // do: without it every FUTURE message from this shop arrives titled "Shein",
  // misses a rule keyed on "www.shein.com", and the screen's promise — "future
  // imports from {merchant} will use this category" — quietly stops holding.
  ok('the merchant rule is re-keyed onto the name the parser now produces',
    after.merchantOverrides.shein === 'groceries',
    JSON.stringify(after.merchantOverrides));
  ok('and the old key is kept, so a rescan of an old spelling still matches',
    after.merchantOverrides['www.shein.com'] === 'groceries',
    JSON.stringify(after.merchantOverrides));

  // Symptom (b): the same laundering c79a2d6 was written to remove.
  ok('the user\'s answer is not re-credited to the parser',
    coverageAfter.decided === coverageBefore.decided &&
      coverageAfter.categoryMeasured === coverageBefore.categoryMeasured,
    JSON.stringify({ before: coverageBefore, after: coverageAfter }));

  // Heal is still doing its job on everything else.
  ok('an unpinned row is still healed by the same pass',
    unpinned.title === 'Carrefour' && unpinned.category === 'groceries',
    JSON.stringify({ title: unpinned.title, category: unpinned.category }));
  ok('and its raw IS dropped, because the parser really did learn that one',
    unpinned.raw === undefined, String(unpinned.raw));

  // A shop no service table knows: 1.0.8 kept the charge's number in its name. The rule stays where the person made it.
  const LINKEDIN_SMS = 'From HSBC: 09JUN25 LinkedInPreC *12342201 Purchase from 041-340***-001 AED 188.99- by Card Ending with 6737. Your available balance is AED 2,907.89';
  const charge = { id: 'charge', type: 'expense', amountFils: 18899, category: 'education', accountId: 'main',
    title: 'Linkedinprec *····2201', date: '2025-06-09', source: 'sms', raw: LINKEDIN_SMS };
  const reread = (merchantOverrides) => real.migratePersistedState({ ...onDisk(), transactions: [charge], merchantOverrides }).transactions[0];
  ok('the launch re-read leaves the category of a rule made under the name the shop had, and its message',
    reread({ 'expense:linkedinprec *····2201': 'education' }).category === 'education' &&
      reread({ 'expense:linkedinprec *····2201': 'education' }).raw === LINKEDIN_SMS && reread({}).category === 'software',
    JSON.stringify([reread({ 'expense:linkedinprec *····2201': 'education' }), reread({})]));

  // Re-keying is idempotent and never overwrites an answer the user gave under
  // the canonical name themselves.
  const twice = real.migratePersistedState(real.migratePersistedState(onDisk()));
  ok('running the migration twice changes nothing further',
    twice.merchantOverrides.shein === 'groceries' &&
      twice.transactions.find((t) => t.id === 'pinned').category === 'groceries',
    JSON.stringify(twice.merchantOverrides));

  const bothKeys = onDisk();
  bothKeys.merchantOverrides = { 'www.shein.com': 'groceries', shein: 'shopping' };
  const kept = real.migratePersistedState(bothKeys);
  ok('an existing answer under the canonical key is not overwritten',
    kept.merchantOverrides.shein === 'shopping',
    JSON.stringify(kept.merchantOverrides));

  // A rule the LEDGER gives no evidence for is left where it is. SERVICE_NAMES
  // matches on substrings — that is how one shop stops arriving under six
  // spellings — so a hand-typed "Claudes Diner" canonicalises to Claude. Doing
  // that to a row is what already happens and the user is looking at the row;
  // doing it to a RULE would silently file their Claude subscription under
  // whatever they pinned a diner as.
  const handTyped = onDisk();
  handTyped.transactions = [{
    id: 'typed', type: 'expense', amountFils: 6000, category: 'dining',
    accountId: 'main', title: 'Claudes Diner', date: '2026-07-03',
    source: 'sms', userEdited: true, titleEdited: true,
  }];
  handTyped.merchantOverrides = { 'claudes diner': 'dining' };
  const notMoved = real.migratePersistedState(handTyped);
  ok('a rule the parser never produced a title for is not re-keyed',
    notMoved.merchantOverrides.claude === undefined,
    JSON.stringify(notMoved.merchantOverrides));

  // ...but a parser-owned row under the same name IS evidence, so the rule
  // moves. This is the case the whole block exists for and it must not be shut
  // off by the guard above.
  const evidenced = onDisk();
  evidenced.transactions = [{
    id: 'parsed', type: 'expense', amountFils: 6000, category: 'dining',
    accountId: 'main', title: 'Claudes Diner', date: '2026-07-03', source: 'sms',
  }];
  evidenced.merchantOverrides = { 'claudes diner': 'dining' };
  const moved = real.migratePersistedState(evidenced);
  ok('...but a rule the parser DID title a row with is re-keyed',
    moved.merchantOverrides.claude === 'dining',
    JSON.stringify(moved.merchantOverrides));

  /* ── the guard has to be evidence about THE KEY ──────────────────────────
   *
   * The two fixtures above only ever exercise one half of it: in both, the
   * canonical name appears nowhere in the ledger, so the rule was refused or
   * allowed purely on whether a row carried the OLD key. Every case below
   * carries a genuine, parser-owned row under the CANONICAL name for a reason
   * that has nothing to do with the pin — which is not a coincidence, it is
   * the normal state of any ledger that contains that merchant.
   *
   * The rule admitted exactly that. `!parserTitles.has(key) &&
   * !parserTitles.has(canonicalKey)` refused only when NEITHER was present, so
   * a real Claude subscription row was licence enough to move a pin the user
   * had typed on a diner. The subscription was then silently re-filed,
   * `isCandidate` dropped it as "already asked", every future charge took the
   * pin, and `parserCoverage` reported the user had answered for a merchant
   * they never named — the laundering c79a2d6 removed, through a new door.
   */
  const withUnrelatedCanonicalRow = (pinRow) => {
    const s = onDisk();
    s.transactions = [
      pinRow,
      // Entirely unrelated: the Anthropic subscription, read by the parser,
      // never touched by the user, filed correctly as software.
      {
        id: 'sub', type: 'expense', amountFils: 7300, category: 'software',
        accountId: 'main', title: 'Claude', date: '2026-07-05', source: 'sms',
        raw: 'Purchase of AED 73.00 with card ending 1234 at ANTHROPIC on 05/07/2026',
      },
    ];
    s.merchantOverrides = { 'claudes diner': 'dining' };
    return s;
  };

  for (const [label, pinRow] of [
    // The name is the user's: they retitled the row by hand.
    ['a row the user retitled by hand', {
      id: 'diner', type: 'expense', amountFils: 6000, category: 'dining',
      accountId: 'main', title: 'Claudes Diner', date: '2026-07-03',
      source: 'sms', userEdited: true, titleEdited: true,
    }],
    // `titleEdited` is a new field, so a row retitled before it existed
    // carries only `userEdited`. The guard cannot lean on `titleEdited`.
    ['a row retitled before titleEdited existed', {
      id: 'diner', type: 'expense', amountFils: 6000, category: 'dining',
      accountId: 'main', title: 'Claudes Diner', date: '2026-07-03',
      source: 'sms', userEdited: true,
    }],
    // Not an SMS row at all — typed into the app by hand.
    ['a hand-entered row', {
      id: 'diner', type: 'expense', amountFils: 6000, category: 'dining',
      accountId: 'main', title: 'Claudes Diner', date: '2026-07-03', source: 'manual',
    }],
  ]) {
    const out = real.migratePersistedState(withUnrelatedCanonicalRow(pinRow));
    const sub = out.transactions.find((t) => t.id === 'sub');
    ok(`an unrelated row under the canonical name is not evidence about the key (${label})`,
      out.merchantOverrides.claude === undefined,
      JSON.stringify(out.merchantOverrides));
    ok(`...so the subscription keeps the category the parser gave it (${label})`,
      sub.category === 'software', sub.category);
  }

  // And the case neither fixture above could reach at all: the pinned key has
  // NO rows left — the user deleted them, or an erase rebuilt the ledger from
  // the SMS store — while a real Claude row sits alongside. There is nothing
  // here connecting the two strings but a substring of SERVICE_NAMES.
  const orphanKey = withUnrelatedCanonicalRow(null);
  orphanKey.transactions = orphanKey.transactions.filter((t) => t !== null);
  const orphaned = real.migratePersistedState(orphanKey);
  ok('a key with no rows left is not re-keyed onto a merchant that happens to be there',
    orphaned.merchantOverrides.claude === undefined,
    JSON.stringify(orphaned.merchantOverrides));

  /* ── the ONE thing that links an old key to a name already renamed ───────
   *
   * When an earlier launch already did the retitle, no row carries the old key
   * any more and tier 1 is blind. The retained `raw` is the only surviving
   * link: the old spelling is the descriptor the message actually carried, so
   * a row now titled "Shein" whose raw still says WWW.SHEIN.COM connects the
   * two. Co-presence does not.
   */
  const alreadyRenamed = (raw) => ({
    marketId: 'AE',
    merchantOverrides: { 'www.shein.com': 'groceries' },
    transactions: [{
      id: 'r', type: 'expense', amountFils: 12300, category: 'groceries',
      accountId: 'main', title: 'Shein', date: '2026-07-01', source: 'sms',
      ...(raw ? { raw } : {}),
    }],
  });
  const linked = real.migratePersistedState(alreadyRenamed(SHEIN_SMS));
  ok('a retained raw message carrying the old spelling IS the link, so the rule moves',
    linked.merchantOverrides.shein === 'groceries',
    JSON.stringify(linked.merchantOverrides));

  // The honest half. Where the retitle already happened AND the raw is gone —
  // never kept on iOS, or stripped by the same heal pass that refiled the row —
  // the link is destroyed and nothing here can reconstruct it. Refusing costs
  // the user a rule that stops reaching future rows; guessing costs them a rule
  // they never set, applied silently and forever. Refusing is the lesser one,
  // and it is a refusal, not a repair — do not describe it as one.
  const unlinked = real.migratePersistedState(alreadyRenamed(null));
  ok('without that link the rule is left where it is, not guessed onto the new name',
    unlinked.merchantOverrides.shein === undefined &&
      unlinked.merchantOverrides['www.shein.com'] === 'groceries',
    JSON.stringify(unlinked.merchantOverrides));

  /* ── two spellings, one shop, two answers ────────────────────────────────
   *
   * "One shop pinned under six spellings" is the PREMISE of this whole block,
   * so two keys canonicalising onto one name is expected input. Iterating
   * `Object.entries` and taking the first writer let JSON key order decide it
   * — which is the order they were first pinned, so the OLDER answer won and
   * the newer one was dropped. There is no timestamp on an override, and a
   * row's `date` is when the shop was visited rather than when the user
   * answered, so nothing here can order two answers. It must not pick.
   */
  const twoSpellings = (overrides) => ({
    marketId: 'AE',
    merchantOverrides: overrides,
    transactions: [
      { id: 'a', type: 'expense', amountFils: 100, category: 'groceries', accountId: 'main',
        title: 'Www.shein.com', date: '2026-06-01', source: 'sms' },
      { id: 'b', type: 'expense', amountFils: 100, category: 'shopping', accountId: 'main',
        title: 'Shein Wholesale', date: '2026-07-01', source: 'sms' },
    ],
  });
  for (const order of [
    { 'www.shein.com': 'groceries', 'shein wholesale': 'shopping' },
    { 'shein wholesale': 'shopping', 'www.shein.com': 'groceries' },
  ]) {
    const out = real.migratePersistedState(twoSpellings(order));
    ok('two spellings disagreeing does not silently promote whichever was stored first',
      out.merchantOverrides.shein === undefined, JSON.stringify(out.merchantOverrides));
    ok('...and both old keys go on working, so no answer is lost',
      out.merchantOverrides['www.shein.com'] === 'groceries' &&
        out.merchantOverrides['shein wholesale'] === 'shopping',
      JSON.stringify(out.merchantOverrides));
  }

  // Agreement is not a conflict: there is only one answer to move.
  const agree = real.migratePersistedState(
    twoSpellings({ 'www.shein.com': 'shopping', 'shein wholesale': 'shopping' }),
  );
  ok('two spellings that agree still move the answer they share',
    agree.merchantOverrides.shein === 'shopping', JSON.stringify(agree.merchantOverrides));

  // A competing key with nothing left behind it has not been RULED OUT, it is
  // one nothing is known about. Dropping it from the vote for lack of evidence
  // hands the canonical name to whichever key still has rows — which is the
  // same "older answer wins" defect, wearing a smaller coat.
  const oneSideDeleted = twoSpellings({
    'www.shein.com': 'groceries', 'shein wholesale': 'shopping',
  });
  oneSideDeleted.transactions = oneSideDeleted.transactions.filter((t) => t.id === 'a');
  const partial = real.migratePersistedState(oneSideDeleted);
  ok('a competing answer whose rows are gone still blocks the other from taking the name',
    partial.merchantOverrides.shein === undefined,
    JSON.stringify(partial.merchantOverrides));

  // And the same when the competitor is a name the user typed. It gets no
  // evidence — the refusal above sees to that — but it still votes, because a
  // refusal costs one question and an invented rule costs every future charge.
  const typedCompetitor = {
    marketId: 'AE',
    merchantOverrides: { 'claudes diner': 'dining', 'anthropic claude': 'software' },
    transactions: [
      { id: 'diner', type: 'expense', amountFils: 6000, category: 'dining', accountId: 'main',
        title: 'Claudes Diner', date: '2026-07-03', source: 'sms', userEdited: true,
        titleEdited: true },
      { id: 'sub', type: 'expense', amountFils: 7300, category: 'software', accountId: 'main',
        title: 'Anthropic Claude', date: '2026-07-05', source: 'sms' },
    ],
  };
  const contested = real.migratePersistedState(typedCompetitor);
  ok('a hand-typed name competing for the same canonical key blocks the move too',
    contested.merchantOverrides.claude === undefined,
    JSON.stringify(contested.merchantOverrides));

  /* ── launch cost: one title index instead of rules x rows scans ───────────
   *
   * The re-key step used to scan the whole ledger (and lowercase every title)
   * once per merchant rule at every launch. It now answers from one
   * lowercased-title index. `reference` below is the previous algorithm,
   * verbatim, run on the same input; the two must agree on every rule, on a
   * ledger with scoped and unscoped keys, rules with no rows left, hand-typed
   * rows, competing categories under one canonical name, and raw-link evidence.
   */
  const { scopedMerchantOverrideKey } = require('./build/categories');
  const referenceRekey = (overrides, rows) => {
    const titleOf = (t) => t.title.trim().toLowerCase();
    const parserOwned = (t) => t.source === 'sms' && !t.userEdited && !t.titleEdited;
    const claims = new Map();
    for (const [key, category] of Object.entries(overrides)) {
      const scope = key.match(/^(income|expense):/)?.[1];
      const merchantKey = scope ? key.slice(scope.length + 1) : key;
      const canonical = normalizeServiceName(merchantKey);
      if (!canonical) continue;
      const canonicalMerchant = canonical.trim().toLowerCase();
      const canonicalKey = scope ? scopedMerchantOverrideKey(canonicalMerchant, scope) : canonicalMerchant;
      if (canonicalKey === key) continue;
      if (overrides[canonicalKey] !== undefined) continue;
      const under = rows.filter((t) => titleOf(t) === merchantKey && (!scope || t.type === scope));
      const evidenced =
        !under.some((t) => !parserOwned(t)) &&
        (under.length > 0 ||
          rows.some((t) => parserOwned(t) &&
            titleOf(t) === canonicalMerchant && (!scope || t.type === scope) &&
            typeof t.raw === 'string' && t.raw.toLowerCase().includes(merchantKey)));
      const claim = claims.get(canonicalKey);
      if (claim) { claim.categories.add(category); claim.evidenced ||= evidenced; }
      else claims.set(canonicalKey, { categories: new Set([category]), evidenced });
    }
    const settled = [...claims].filter(([, c]) => c.evidenced && c.categories.size === 1);
    if (!settled.length) return { ...overrides };
    const rekeyed = { ...overrides };
    for (const [canonicalKey, c] of settled) rekeyed[canonicalKey] = [...c.categories][0];
    return rekeyed;
  };

  // A deterministic ledger: ~30,000 rows over ~2,000 merchant rules.
  let seed = 20261111;
  const rand = (n) => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % n; };
  const services = ['netflix.com', 'amazon.ae order', 'spotify ab', 'adobe *creative', 'www.shein.com',
    'apple.com/bill', 'openai *chatgpt subscr', 'claudes diner', 'google *youtube', 'noon.com', 'carrefour'];
  const categoriesPool = ['shopping', 'dining', 'groceries', 'software', 'entertainment'];
  const overrides = {};
  const rows = [];
  // Services 0-4 and 8: every spelling agrees on one category, so the group moves onto
  // the canonical name. Services 5-6: spellings disagree, so nothing moves. Service 7:
  // the user already set the canonical name themselves, which outranks any re-key.
  overrides.claude = 'other';
  for (let i = 0; i < 2000; i += 1) {
    const s = i % services.length;
    const base = `${services[s]} ${i}`;
    const scope = i % 3 === 0 ? 'income:' : i % 3 === 1 ? 'expense:' : '';
    overrides[`${scope}${base}`] = s === 5 || s === 6
      ? categoriesPool[rand(categoriesPool.length)]
      : categoriesPool[s % categoriesPool.length];
  }
  const keys = Object.keys(overrides);
  for (let i = 0; i < 30000; i += 1) {
    const key = keys[rand(keys.length)];
    const scope = key.match(/^(income|expense):/)?.[1];
    const merchant = scope ? key.slice(scope.length + 1) : key;
    const kind = rand(10);
    const canonicalTitle = normalizeServiceName(merchant) ?? 'Other';
    rows.push({
      id: `r${i}`, type: scope ?? (rand(2) ? 'expense' : 'income'), amountFils: 100 + rand(5000),
      category: 'other', accountId: 'main', date: '2026-07-01',
      // 60% still carry the old spelling as their title (tier 1 evidence), 25% are
      // already renamed and keep the old spelling only in `raw` (tier 2), the rest unrelated.
      title: kind < 6 ? merchant.toUpperCase() : kind < 8.5 ? canonicalTitle : `Unrelated ${rand(500)}`,
      source: rand(9) === 0 ? 'manual' : 'sms',
      ...(rand(11) === 0 ? { userEdited: true } : {}),
      ...(rand(13) === 0 ? { titleEdited: true } : {}),
      ...(kind >= 6 && kind < 8.5 ? { raw: `Purchase at ${merchant.toUpperCase()} on 01/07` } : {}),
    });
  }
  const input = () => ({ marketId: 'AE', merchantOverrides: { ...overrides }, transactions: rows.map((t) => ({ ...t })) });
  const expected = referenceRekey(overrides, rows);
  const rekeyedCount = Object.keys(expected).length - Object.keys(overrides).length;
  ok('the large fixture really exercises the re-key (not a vacuous comparison)',
    rekeyedCount >= 3 && Object.keys(overrides).length >= 1500,
    `${rekeyedCount} re-keyed, ${Object.keys(overrides).length} rules`);
  // Count string lowercasing during the migration: a per-rule ledger scan does one
  // per row per rule (tens of millions here), the index does a few per row.
  const nativeLower = String.prototype.toLowerCase;
  let lowercased = 0;
  String.prototype.toLowerCase = function countedLowerCase() { lowercased += 1; return nativeLower.call(this); };
  let migrated;
  const LOWERCASE_BUDGET = 500_000;
  const t0 = Date.now();
  try { migrated = real.migratePersistedState(input()); } finally { String.prototype.toLowerCase = nativeLower; }
  const elapsed = Date.now() - t0;
  ok('the indexed migration re-keys exactly what the full-ledger scans did (2,000 rules x 30,000 rows)',
    JSON.stringify(Object.entries(migrated.merchantOverrides).sort()) ===
      JSON.stringify(Object.entries(expected).sort()),
    `${Object.keys(migrated.merchantOverrides).length} vs ${Object.keys(expected).length} keys`);
  console.log(`  (indexed re-key: ${lowercased} lowercasings, ${elapsed} ms)`);
  ok(`and it no longer lowercases every title once per rule (${lowercased} lowercasings)`,
    lowercased < LOWERCASE_BUDGET, `${lowercased} >= ${LOWERCASE_BUDGET}`);
  ok(`and the whole hydration migration of that ledger stays fast (${elapsed} ms)`, elapsed < 4000, `${elapsed} ms`);
  ok('every row survives the migration', migrated.transactions.length === rows.length, String(migrated.transactions.length));

}

/* ── an income pin is not an answer about an expense row ───────────────────
 *
 * `overrideFitsDirection` reached `categoryOf` and `applyMerchantOverride` and
 * stopped there. `parserCoverage` keyed `decided` on the pin's bare PRESENCE,
 * so an income pin — reachable by correcting a credit and tapping Remember —
 * moved that merchant's EXPENSE rows out of `categoryMeasured`, reporting "the
 * user already answered for this" about rows the rule can never touch. Those
 * rows are simultaneously struck off the categorise list by the same bare
 * check in `isCandidate`, so they are never asked about either: uncounted and
 * unaskable at once.
 */
{
  const { parserCoverage } = require('./build/accuracy');
  const { uncategorisedMerchants } = require('./build/uncategorised');

  const ledger = {
    accounts: [{ id: 'm', name: 'Main', kind: 'account' }],
    transactions: [
      { id: '1', type: 'expense', amountFils: 5000, category: 'other', accountId: 'm',
        title: 'Acme', date: '2026-07-01', source: 'sms' },
      { id: '2', type: 'expense', amountFils: 7000, category: 'other', accountId: 'm',
        title: 'Acme', date: '2026-07-02', source: 'sms' },
    ],
  };
  const withPin = (merchantOverrides) => ({ ...ledger, merchantOverrides });

  const income = parserCoverage(withPin({ acme: 'salary' }));
  ok('an income pin does not count a merchant\'s expense rows as answered',
    income.decided === 0 && income.categoryMeasured === 2,
    JSON.stringify(income));
  ok('...and those rows are still asked about on the categorise screen',
    uncategorisedMerchants(withPin({ acme: 'salary' })).merchants.some((m) => m.key === 'acme'),
    JSON.stringify(uncategorisedMerchants(withPin({ acme: 'salary' })).merchants.map((m) => m.key)));

  // The pin that CAN reach them still does both things, so this is a direction
  // check and not a way of ignoring merchantOverrides.
  const expense = parserCoverage(withPin({ acme: 'shopping' }));
  ok('an expense pin on expense rows is still the user\'s answer',
    expense.decided === 2 && expense.categoryMeasured === 0,
    JSON.stringify(expense));
  ok('...and stops the screen asking again',
    uncategorisedMerchants(withPin({ acme: 'shopping' })).merchants.length === 0,
    JSON.stringify(uncategorisedMerchants(withPin({ acme: 'shopping' })).merchants));
}

/* ── relay Shortcut-ingest retirement migration ────────────────────────────
 *
 * Production D1 databases predate the scoped flag, while a fresh install is
 * created directly from schema.sql. Exercise both paths with SQLite itself;
 * static wording checks alone cannot prove the ALTER applies or defaults an
 * existing device to enabled.
 */
{
  const relaySchema = read('server/schema.sql');
  const migration = readIfPresent(
    'server/migrations/2026-08-25-shortcut-ingest-retirement.sql',
  );
  const enabledColumn = /\bshortcut_ingest_enabled\s+INTEGER\s+NOT NULL\s+DEFAULT\s+1\s+CHECK\s*\(\s*shortcut_ingest_enabled\s+IN\s*\(\s*0\s*,\s*1\s*\)\s*\)/i;
  ok('relay retirement: the additive column is owned by the tracked migration',
    !enabledColumn.test(stripComments(relaySchema)));
  ok('relay retirement: the one-time migration is present and contains exactly one ALTER',
    migration !== null &&
      (stripComments(migration).match(/\bALTER\s+TABLE\b/gi) ?? []).length === 1 &&
      /ALTER\s+TABLE\s+devices\s+ADD\s+COLUMN\s+shortcut_ingest_enabled\s+INTEGER\s+NOT NULL\s+DEFAULT\s+1\s+CHECK\s*\(\s*shortcut_ingest_enabled\s+IN\s*\(\s*0\s*,\s*1\s*\)\s*\)/i
        .test(stripComments(migration)) &&
      !/\b(DROP|DELETE|UPDATE)\b/i.test(stripComments(migration)));

  if (migration !== null && !enabledColumn.test(stripComments(relaySchema))) {
    const db = new DatabaseSync(':memory:');
    db.exec(relaySchema);
    db.prepare('INSERT INTO vaults (id, created_at) VALUES (?, unixepoch())').run('legacy-vault');
    db.prepare(
      `INSERT INTO devices
         (id, vault_id, role, public_key, market, ingest_token_hash,
          sync_token_hash, admin_token_hash, created_at, last_seen)
       VALUES ('legacy-device', 'legacy-vault', 'owner', 'public', 'AE',
               'ingest-hash', 'sync-hash', 'admin-hash', unixepoch(), unixepoch())`,
    ).run();
    db.exec(migration);
    const column = db.prepare('PRAGMA table_info(devices)').all()
      .find((entry) => entry.name === 'shortcut_ingest_enabled');
    const legacy = db.prepare(
      'SELECT shortcut_ingest_enabled AS enabled FROM devices WHERE id = ?',
    ).get('legacy-device');
    let invalidFlagRejected = false;
    try {
      db.prepare(
        'UPDATE devices SET shortcut_ingest_enabled = 2 WHERE id = ?',
      ).run('legacy-device');
    } catch {
      invalidFlagRejected = true;
    }
    ok('relay retirement: migration adds a non-null integer flag with default one',
      column?.type === 'INTEGER' && column?.notnull === 1 && column?.dflt_value === '1' &&
        invalidFlagRejected,
      JSON.stringify(column));
    ok('relay retirement: an existing paired device remains enabled after migration',
      legacy?.enabled === 1, JSON.stringify(legacy));
    db.close();
  }
}

// Actual StoreProvider integration: generic reviews cannot borrow native proof,
// and identity-only repair commits before the next parser plan observes state.
asyncSuites.push((async () => {
  const saved = [];
  let writable = true;
  const runtime = loadHydrationExports({
    '@/lib/ledger-persistence': {
      createLedgerPersistence: () => ({ load: async () => null,
        save: async (snapshot) => { if (!writable) return false; saved.push(JSON.parse(JSON.stringify(snapshot))); return true; },
        block() {}, reset: async () => {}, destroy: async () => {} }),
      LedgerResetError: class LedgerResetError extends Error {},
    },
  }, true);
  const ledger = runtime.StoreProvider({ children: null });
  const money = { schemaVersion: 2, currency: 'CAD', exponent: 2 };
  const account = { id: 'generic-bank', name: 'Generic bank', kind: 'bank', last4: '1234', openingFils: 0, color: '#246A54' };
  ok('generic store fixture hydrates a native-currency ledger', ledger.restoreBackup(JSON.stringify({
    app: 'wafra', version: 1, data: { accounts: [account], transactions: [], ledgerMoney: money },
  })));
  const { inspectUniversalBankEvent } = require('./build/universal-parser.js');
  const { prepareUniversalReviewAlert } = require('./build/alert-review-tray.js');
  const now = Date.now();
  const item = prepareUniversalReviewAlert({ id: 'generic_store_review_0001', sourceKey: 'generic_store_source_0001',
    observedAt: now, channel: 'paste',
    event: inspectUniversalBankEvent('Refund CAD 25.00 credited to account 1234 on 2026-09-05.') });
  ok('real extractor and whitelist produce a generic credit review', !!item && item.event.direction === 'credit');
  const before = ledger.getStateSnapshot();
  let invalidProof = false;
  try { ledger.stageReviewAlerts([item], [{ reviewId: item.id, qualification: {
    id: '60000000-0000-4000-8000-000000000001', kind: 'review', observedAt: now,
  } }]); } catch { invalidProof = true; }
  ok('generic review rejects known-bank qualification before any state mutation',
    invalidProof && ledger.getStateSnapshot() === before);
  writable = false;
  const failed = ledger.stageReviewAlerts([item]);
  let rejectedWrite = false;
  try { await failed.durable; } catch { rejectedWrite = true; }
  ok('failed generic staging has no durable success or qualification receipt',
    rejectedWrite && failed.qualificationIds.length === 0);
  writable = true;
  await ledger.stageReviewAlerts([item]).durable;
  ok('retry persists the same proposal exactly once without native qualification',
    saved.at(-1).reviewTray.pending.filter((row) => row.id === item.id).length === 1 &&
    saved.at(-1).localCaptureQualifications.length === 0);
  const input = { reviewId: item.id, type: 'income', title: 'Refund', category: 'other',
    accountId: account.id, date: '2026-09-05', betweenOwnAccounts: false,
    universal: { confirmed: true, postingStatus: 'posted', amount: item.event.amount.value,
      expectedSourceKey: item.sourceKey, expectedObservedAt: item.observedAt } };
  const result = await ledger.promoteReviewAlert(input);
  const posted = ledger.getStateSnapshot();
  ok('generic credit confirmation persists Other income in its exact CAD scale',
    result === 'added' && posted.transactions.length === 1 && posted.transactions[0].amountFils === 2500 &&
    posted.transactions[0].category === 'other' && posted.transactions[0].type === 'income' &&
    posted.ledgerMoney.currency === 'CAD' && posted.ledgerMoney.exponent === 2 &&
    posted.reviewTray.pending.length === 0 && saved.at(-1).transactions.length === 1);
  let staleRefused = false;
  try { await ledger.promoteReviewAlert(input); } catch { staleRefused = true; }
  ok('a repeated UI confirmation cannot replay its cached transaction batch',
    staleRefused && ledger.getStateSnapshot().transactions.length === 1);

  const legacyHash = 'a'.repeat(64);
  const legacyKey = 'arc1_' + legacyHash;
  const old = { id: 'legacy-reviewed-row', type: 'expense', amountFils: 895000, category: 'shopping',
    accountId: account.id, title: 'My corrected shop', date: '2026-09-05', ts: now,
    source: 'sms', smsKey: legacyKey, userEdited: true, titleEdited: true, note: 'Keep this note' };
  ledger.restoreBackup(JSON.stringify({ app: 'wafra', version: 1,
    data: { accounts: [account], transactions: [old], ledgerMoney: money } }));
  const binding = { legacyId: 'ari1_' + legacyHash, legacySourceKey: legacyKey,
    id: 'ari1_' + 'b'.repeat(64), sourceKey: 'android_message_review_source_a17', observedAt: now };
  const identityReceipt = ledger.stageReviewAlerts([], undefined, [binding]);
  await identityReceipt.durable;
  const repaired = ledger.getStateSnapshot().transactions[0];
  ok('parsed-only legacy attestation durably rekeys identity without changing money or user fields',
    identityReceipt.admitted === 0 && repaired.smsKey === 'ha17t' + now &&
    JSON.stringify({ ...repaired, smsKey: legacyKey }) === JSON.stringify(old) &&
    saved.at(-1).transactions[0].smsKey === 'ha17t' + now);
})().catch((error) => ok('generic store integration completes', false, String(error))));

// iPhone Apple Pay through the real StoreProvider write path: the first
// confirmation per Wallet card remembers its account, later purchases from
// that card post once, and every fallback keeps today's Review behaviour.
asyncSuites.push((async () => {
  const saved = [];
  const runtime = loadHydrationExports({
    '@/lib/ledger-persistence': {
      createLedgerPersistence: () => ({ load: async () => null,
        save: async (snapshot) => { saved.push(JSON.parse(JSON.stringify(snapshot))); return true; },
        block() {}, reset: async () => {}, destroy: async () => {} }),
      LedgerResetError: class LedgerResetError extends Error {},
    },
  }, true);
  const ledger = runtime.StoreProvider({ children: null });
  const money = { schemaVersion: 2, currency: 'AED', exponent: 2 };
  const liv = { id: 'acc-liv', name: 'Liv', kind: 'bank', last4: '1234', openingFils: 0, color: '#246A54' };
  const spare = { id: 'acc-spare', name: 'Spare', kind: 'bank', last4: '5678', openingFils: 0, color: '#123456' };
  ok('Apple Pay link fixture restores an AED ledger', ledger.restoreBackup(JSON.stringify({
    app: 'wafra', version: 1, data: { accounts: [liv, spare], transactions: [], ledgerMoney: money },
  })));
  const { parseIosApplePayRecord } = require('./build/ios-apple-pay-record.js');
  const base = Date.now() - 6 * 60 * 60_000;
  const capture = (n, card = 'Apple Cash', amount = '25.00') => parseIosApplePayRecord(JSON.stringify({
    amount, ...(card === null ? {} : { cardOrPass: card }), currency: 'AED', merchant: 'Fixture Coffee',
  }), `aabbccdd-1234-4567-89ab-${String(n).padStart(12, '0')}`, base + n * 20 * 60_000).item;

  const first = capture(1);
  const unlinked = ledger.postLinkedApplePay([first]);
  await unlinked.durable;
  ok('an unlinked card posts nothing', unlinked.posted.length === 0 &&
    ledger.getStateSnapshot().transactions.length === 0);
  await ledger.stageReviewAlerts([first]).durable;
  ok('its purchase waits in Review with the card name kept on the item',
    ledger.getStateSnapshot().reviewTray.pending.some((item) => item.id === first.id && item.walletCardOrPass === 'Apple Cash'));
  const confirm = (item, accountId) => ledger.promoteReviewAlert({ reviewId: item.id, type: 'expense', title: 'Fixture Coffee',
    category: 'dining', accountId, date: '2026-10-16', betweenOwnAccounts: false,
    universal: { confirmed: true, postingStatus: 'posted', amount: item.event.amount.value,
      expectedSourceKey: item.sourceKey, expectedObservedAt: item.observedAt } });
  ok('first confirmation adds the purchase', await confirm(first, liv.id) === 'added');
  const linked = ledger.getStateSnapshot().applePayCardLinks;
  ok('first confirmation stores the link from the Wallet card to the chosen account',
    linked.length === 1 && linked[0].cardOrPass === 'Apple Cash' && linked[0].accountId === liv.id &&
    saved.at(-1).applePayCardLinks.length === 1 && saved.at(-1).applePayCardLinks[0].accountId === liv.id);

  const second = capture(2);
  const receipt = ledger.postLinkedApplePay([second], { fallbackTitle: 'Card payment' });
  await receipt.durable;
  const afterPost = ledger.getStateSnapshot();
  const row = afterPost.transactions.find((transaction) => transaction.smsKey === second.sourceKey);
  ok('a linked capture posts straight into the ledger on the linked account',
    receipt.posted.length === 1 && receipt.posted[0] === second.id && afterPost.transactions.length === 2 &&
    !!row && row.accountId === liv.id && row.amountFils === 2500 && row.type === 'expense' &&
    row.title === 'Fixture Coffee' && row.viaPush === true && row.ts === second.observedAt &&
    saved.at(-1).transactions.length === 2);
  ok('the posted capture never waits in Review and leaves its replay barrier',
    !afterPost.reviewTray.pending.some((item) => item.id === second.id) &&
    afterPost.reviewTray.tombstones.some((entry) => entry.sourceKey === second.sourceKey && entry.outcome === 'added'));
  const replay = ledger.postLinkedApplePay([second]);
  await replay.durable;
  const restaged = ledger.stageReviewAlerts([second]);
  await restaged.durable;
  ok('a linked capture posts once: a replayed receipt adds no row and no review',
    replay.posted.length === 0 && restaged.admitted === 0 && ledger.getStateSnapshot().transactions.length === 2);

  const other = ledger.postLinkedApplePay([capture(3, 'Liv Debit'), capture(4, null)]);
  await other.durable;
  ok('an unlinked card and a missing card name still go to Review', other.posted.length === 0 &&
    ledger.getStateSnapshot().transactions.length === 2);

  ledger.editAccount(liv.id, { archived: true });
  const archived = ledger.postLinkedApplePay([capture(5)]);
  await archived.durable;
  ok('a linked account that is now hidden falls back to Review', archived.posted.length === 0);
  ledger.editAccount(liv.id, { archived: false });
  const unhidden = ledger.postLinkedApplePay([capture(5)]);
  await unhidden.durable;
  ok('the same capture posts once the account is shown again', unhidden.posted.length === 1 &&
    ledger.getStateSnapshot().transactions.length === 3);

  ledger.deleteAccount(liv.id);
  const deleted = ledger.postLinkedApplePay([capture(6)]);
  await deleted.durable;
  ok('a deleted linked account falls back to Review and drops its link',
    deleted.posted.length === 0 && (ledger.getStateSnapshot().applePayCardLinks ?? []).length === 0);

  // Link again on the spare account, then forget it.
  const relink = capture(7);
  await ledger.stageReviewAlerts([relink]).durable;
  await confirm(relink, spare.id);
  ok('a later confirmation links the card to the newly chosen account',
    ledger.getStateSnapshot().applePayCardLinks[0].accountId === spare.id);
  const exported = JSON.parse(ledger.exportBackup());
  ok('a backup file never carries Wallet card names', !Object.hasOwn(exported.data, 'applePayCardLinks') &&
    !JSON.stringify(exported).includes('Apple Cash'));
  ok('restoring a backup keeps this iPhone\'s card links', ledger.restoreBackup(JSON.stringify(exported)) &&
    ledger.getStateSnapshot().applePayCardLinks.length === 1);
  await ledger.forgetApplePayCardLink('Apple Cash');
  ok('forget-link removes the link durably', ledger.getStateSnapshot().applePayCardLinks.length === 0 &&
    saved.at(-1).applePayCardLinks.length === 0);
  const forgotten = ledger.postLinkedApplePay([capture(8)]);
  await forgotten.durable;
  ok('after forgetting, the next purchase from that card asks in Review again', forgotten.posted.length === 0);
})().catch((error) => ok('Apple Pay card link store integration completes', false, String(error))));

// Gap B: relay, History and Android staging cannot hold their source back, so
// the Message lane still evicts at fifty. An evicted money review must leave a
// durable, countable tombstone through the real StoreProvider write path.
asyncSuites.push((async () => {
  const saved = [];
  const runtime = loadHydrationExports({
    '@/lib/ledger-persistence': {
      createLedgerPersistence: () => ({ load: async () => null,
        save: async (snapshot) => { saved.push(JSON.parse(JSON.stringify(snapshot))); return true; },
        block() {}, reset: async () => {}, destroy: async () => {} }),
      LedgerResetError: class LedgerResetError extends Error {},
    },
  }, true);
  const ledger = runtime.StoreProvider({ children: null });
  ledger.restoreBackup(JSON.stringify({ app: 'wafra', version: 1,
    data: { transactions: [], ledgerMoney: { schemaVersion: 2, currency: 'CAD', exponent: 2 } } }));
  const { inspectUniversalBankEvent } = require('./build/universal-parser.js');
  const trayModule = require('./build/alert-review-tray.js');
  const event = inspectUniversalBankEvent('Card purchase CAD 25.00 at MAPLE SHOP on 2026-09-05.');
  const start = Date.now() - 60_000;
  const review = (index) => trayModule.prepareUniversalReviewAlert({
    id: `history_review_id_${String(index).padStart(8, '0')}`,
    sourceKey: `history_review_source_${String(index).padStart(8, '0')}`,
    observedAt: start + index, channel: 'inbox', event });
  // History and relay keep their source (held cursor / withheld ACK), so they
  // stage with strict 'hold-source' admission (ReviewAdmissionMode).
  const HOLD = [undefined, undefined, 'hold-source'];
  await ledger.stageReviewAlerts(Array.from({ length: 50 }, (_, index) => review(index)), ...HOLD).durable;
  const receipt = ledger.stageReviewAlerts([review(50)], ...HOLD);
  await receipt.durable;
  const persisted = saved.at(-1).reviewTray;
  // Strict retention: acknowledged money evidence is never evicted to make room.
  // The 51st money review is deferred, its source stays held (no ACK, no cursor
  // advance), and nothing is lost, so no eviction tombstone is written.
  const receipts = receipt.retention();
  ok('history/relay staging over a full Message lane defers the new money review instead of evicting kept evidence',
    receipt.admitted === 0 && persisted.pending.length === 50 &&
      persisted.pending.some((item) => item.id === review(0).id) &&
      !persisted.pending.some((item) => item.id === review(50).id) &&
      !persisted.tombstones.some((item) => item.outcome === 'evicted') &&
      receipts.length === 1 && receipts[0].outcome === 'deferred',
    JSON.stringify({ tombstones: persisted.tombstones, receipts }));
  const reloaded = trayModule.normalizeAlertReviewTray(persisted, Date.now());
  ok('a deferred money review leaves no loss count after hydration',
    reloaded.pending.length === 50 && trayModule.recentlyLostReviewCount(reloaded, Date.now(), 'evicted') === 0);
  const again = ledger.stageReviewAlerts([review(0)], ...HOLD);
  await again.durable;
  ok('a re-read of a kept alert into the full lane is a duplicate, not a loss',
    again.admitted === 0 && again.retention()[0].outcome === 'pending' &&
      ledger.getStateSnapshot().reviewTray.pending.length === 50 &&
      trayModule.recentlyLostReviewCount(ledger.getStateSnapshot().reviewTray, Date.now(), 'evicted') === 0);
})().catch((error) => ok('history staging eviction integration completes', false, String(error))));

// Bounded default (CEO 4a8b6cee): a caller that does not keep its source (paste)
// stages without a mode, so the Message lane still trims at fifty. A trimmed money
// review must leave a durable, countable tombstone through the real StoreProvider.
asyncSuites.push((async () => {
  const saved = [];
  const runtime = loadHydrationExports({
    '@/lib/ledger-persistence': {
      createLedgerPersistence: () => ({ load: async () => null,
        save: async (snapshot) => { saved.push(JSON.parse(JSON.stringify(snapshot))); return true; },
        block() {}, reset: async () => {}, destroy: async () => {} }),
      LedgerResetError: class LedgerResetError extends Error {},
    },
  }, true);
  const ledger = runtime.StoreProvider({ children: null });
  ledger.restoreBackup(JSON.stringify({ app: 'wafra', version: 1,
    data: { transactions: [], ledgerMoney: { schemaVersion: 2, currency: 'CAD', exponent: 2 } } }));
  const { inspectUniversalBankEvent } = require('./build/universal-parser.js');
  const trayModule = require('./build/alert-review-tray.js');
  const event = inspectUniversalBankEvent('Card purchase CAD 25.00 at MAPLE SHOP on 2026-09-05.');
  const start = Date.now() - 60_000;
  const review = (index) => trayModule.prepareUniversalReviewAlert({
    id: `history_review_id_${String(index).padStart(8, '0')}`,
    sourceKey: `history_review_source_${String(index).padStart(8, '0')}`,
    observedAt: start + index, channel: 'inbox', event });
  await ledger.stageReviewAlerts(Array.from({ length: 50 }, (_, index) => review(index))).durable;
  const receipt = ledger.stageReviewAlerts([review(50)]);
  await receipt.durable;
  const persisted = saved.at(-1).reviewTray;
  const evicted = persisted.tombstones.filter((item) => item.outcome === 'evicted');
  ok('default bounded staging over a full Message lane persists an evicted tombstone for the lost money review',
    receipt.admitted === 1 && persisted.pending.length === 50 &&
      !persisted.pending.some((item) => item.id === review(0).id) &&
      evicted.length === 1 && evicted[0].sourceKey === review(0).sourceKey,
    JSON.stringify(persisted.tombstones));
  const reloaded = trayModule.normalizeAlertReviewTray(persisted, Date.now());
  const reloadedAgain = trayModule.normalizeAlertReviewTray(JSON.parse(JSON.stringify(reloaded)), Date.now());
  ok('the evicted count survives hydration exactly once',
    trayModule.recentlyLostReviewCount(reloaded, Date.now(), 'evicted') === 1 &&
      trayModule.recentlyLostReviewCount(reloadedAgain, Date.now(), 'evicted') === 1);
  const again = ledger.stageReviewAlerts([review(0)]);
  await again.durable;
  ok('a re-read of the evicted alert into a still-full lane is not a second loss',
    ledger.getStateSnapshot().reviewTray.pending.length === 50 &&
      trayModule.recentlyLostReviewCount(ledger.getStateSnapshot().reviewTray, Date.now(), 'evicted') === 1);
})().catch((error) => ok('bounded staging eviction integration completes', false, String(error))));

// Replacing the ledger invalidates the real session-only AI cache, including
// work queued before React can rerender the Review screen.
asyncSuites.push((async () => {
  const { localReviewAdvisor } = require('./build/local-semantic-review');
  // E5 is off by default: the shipped advisor queues nothing and shows no badge.
  const flags = require('./build/local-semantic-flags');
  ok('E5 review advice is off by default', flags.LOCAL_SEMANTIC_E5_ENABLED === false);
  {
    const offEvent = { decision: 'review', family: 'unknown', status: 'posted', issues: [],
      amount: { evidence: 'explicit', value: { currency: 'AED', minorUnits: '4500', exponent: 2 }, alternatives: [] } };
    const offItem = { kind: 'universal', id: 'synthetic-ai-review-off', sourceKey: 'synthetic-ai-source-off',
      observedAt: Date.now(), expiresAt: Date.now() + 60000, event: offEvent };
    await localReviewAdvisor.enqueue(offItem, offEvent, 'movement <money>');
    ok('default-off review advisor leaves no pending or unavailable badge', localReviewAdvisor.get(offItem) === null);
  }
  // The reset guarantees below still hold for research builds that opt in
  // (EXPO_PUBLIC_WAFRA_LOCAL_E5=1); simulate that build for this block.
  flags.LOCAL_SEMANTIC_E5_ENABLED = true;
  const runtime = loadHydrationExports({}, true);
  const ledger = runtime.StoreProvider({ children: null });
  const event = { decision: 'review', family: 'unknown', status: 'posted', issues: [],
    amount: { evidence: 'explicit', value: { currency: 'AED', minorUnits: '4500', exponent: 2 }, alternatives: [] } };
  const item = { kind: 'universal', id: 'synthetic-ai-review', sourceKey: 'synthetic-ai-source',
    observedAt: Date.now(), expiresAt: Date.now() + 60000, event };
  const pending = localReviewAdvisor.enqueue(item, event, 'movement <money>');
  ok('store reset fixture has real pending AI review advice', localReviewAdvisor.get(item)?.kind === 'pending');
  const previousGeneration = ledger.getStateGeneration();
  const background = require('./build/local-semantic-background-policy');
  background.setLocalSemanticAppActive(true);
  const cancelled = background.localSemanticBackgroundCancellation();
  const restored = ledger.restoreBackup(JSON.stringify({ app: 'wafra', version: 1, data: { transactions: [] } }));
  ok('successful ledger replacement synchronously clears stale AI review advice',
    restored && ledger.getStateGeneration() !== previousGeneration && localReviewAdvisor.get(item) === null);
  ok('ledger replacement invalidates optional AI work before returning', cancelled());
  await pending;
  ok('old queued AI work cannot repopulate advice after ledger replacement', localReviewAdvisor.get(item) === null);
  const privateCancelled = background.localSemanticBackgroundCancellation();
  const privateSaved = ledger.setPrivateMode(true);
  ok('enabling private mode cancels queued AI before persistence finishes', privateCancelled());
  await privateSaved;
  const captureCancelled = background.localSemanticBackgroundCancellation();
  const captureSaved = ledger.setCaptureOptOut(true);
  ok('capture opt-out cancels queued AI before persistence finishes', captureCancelled());
  await captureSaved;
  background.setLocalSemanticAppActive(false);
  flags.LOCAL_SEMANTIC_E5_ENABLED = false;
})().catch(error => ok('AI review generation reset integration completes', false, String(error))));

// Transfer decisions use the authoritative reducer snapshot and explicit
// encrypted-write acknowledgement, including edits before React re-renders.
asyncSuites.push((async () => {
  const snapshots = [];
  let writable = true;
  const runtime = loadHydrationExports({ '@/lib/ledger-persistence': {
    createLedgerPersistence: () => ({ load: async () => null, block() {}, reset: async () => {}, destroy: async () => {},
      save: async snapshot => { if (!writable) return false; snapshots.push(JSON.parse(JSON.stringify(snapshot))); return true; } }),
    LedgerResetError: class LedgerResetError extends Error {},
  } }, true);
  const ledger = runtime.StoreProvider({ children: null });
  const tx = { id: 'review-transfer', type: 'income', amountFils: 12345, category: 'other',
    accountId: 'review-bank', title: 'Incoming transfer', date: '2026-09-08', source: 'sms' };
  const backup = JSON.stringify({ app: 'wafra', version: 1, data: { transactions: [tx], accounts: [
    { id: tx.accountId, name: 'Test bank', kind: 'bank', openingFils: 0, color: '#123456' },
  ], ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 } } });
  ledger.restoreBackup(backup);
  const { transferFingerprint } = require('./build/transfer-reconciliation');
  const request = () => ({ ids: [tx.id], ownership: 'external', expectedGeneration: ledger.getStateGeneration(),
    expectedFingerprints: { [tx.id]: transferFingerprint(ledger.getStateSnapshot().transactions[0]) } });
  const stale = request();
  ledger.editTransaction(tx.id, { amountFils: 23456 });
  let rejected = false;
  try { await ledger.resolveTransfers(stale); } catch { rejected = true; }
  ok('transfer resolution rejects a hand edit before React rerenders without applying ownership',
    rejected && ledger.getStateSnapshot().transactions[0].transferDecision === undefined);
  await ledger.resolveTransfers(request());
  ok('transfer resolution acknowledges only the exact saved decision and edited amount',
    snapshots.at(-1).transactions[0].transferDecision.ownership === 'external' && snapshots.at(-1).transactions[0].amountFils === 23456);
  const replaced = request(); ledger.restoreBackup(backup);
  rejected = false; try { await ledger.resolveTransfers(replaced); } catch { rejected = true; }
  ok('a restored ledger invalidates an earlier transfer confirmation', rejected);
  writable = false;
  let failure;
  try { await ledger.resolveTransfers(request()); } catch (error) { failure = error; }
  ok('failed transfer persistence exposes retry fingerprints but never durable success',
    failure?.code === 'transfer-durability' && failure.expectedFingerprints[tx.id] === transferFingerprint(ledger.getStateSnapshot().transactions[0]));
  writable = true; await ledger.ensureDurable();
  ok('transfer durability retry persists the decision without reapplying it', snapshots.at(-1).transactions[0].transferDecision.ownership === 'external');
})().catch(error => ok('transfer store integration completes', false, String(error))));

{
  let calls = 0;
  let normalizeCalls = 0;
  let guessCalls = 0;
  const parser = {
    PARSER_VERSION: 999,
    PARSER_BACKFILL_VERSION: 999,
    normalizeServiceName: () => { normalizeCalls++; return null; },
    guessCategory: () => { guessCalls++; return 'other'; },
    parseSms: () => { calls++; return null; },
  };
  const h = loadHydrationExports({ '@/lib/sms-parser': parser });
  const options = { reuseCompletedReparse: true };
  const first = h.migratePersistedState({
    marketId: 'AE', parserVersion: 999,
    merchantOverrides: { cafe: 'dining' },
    transactions: [tx('retained-raw', { raw: 'temporarily unsupported source' })],
  }, options);
  ok('inbox parserVersion cannot bypass the first saved-SMS migration', calls === 1);
  const firstGuessCalls = guessCalls;
  const before = JSON.stringify(first.transactions);
  const repeat = h.migratePersistedState(JSON.parse(JSON.stringify(first)), options);
  ok('unchanged saved SMS do not re-enter the parser on the next launch', calls === 1);
  ok('a current hydration receipt skips the full row-local transform pass on the next launch',
    firstGuessCalls > 0 && guessCalls === firstGuessCalls,
    `first=${firstGuessCalls} repeat=${guessCalls}`);
  ok('cached startup retains exact transaction data and independent inbox receipt',
    JSON.stringify(repeat.transactions) === before && repeat.parserVersion === 999);
  parser.PARSER_VERSION++;
  const upgraded = h.migratePersistedState(JSON.parse(JSON.stringify(repeat)), options);
  ok('a runtime parser revision does not recheck retained raw SMS', calls === 1);
  // Saving a merchant rule must NOT re-read the whole ledger. `healPatch`
  // refuses to apply a pinned category to an existing row ("remember for
  // future" is a default for new rows), so the pass this used to trigger did
  // the work and threw the result away — while the rows a rule pins are
  // exactly the ones heal keeps `raw` on, so each new rule made the next
  // launch slower than the last.
  upgraded.merchantOverrides.cafe = 'shopping';
  h.migratePersistedState(upgraded, options);
  ok('a saved merchant rule does not re-read the ledger on the next launch', calls === 1);
  upgraded.marketId = 'SA';
  h.migratePersistedState(upgraded, options);
  ok('changed parser market invalidates saved-SMS parsing', calls === 2);
  h.migratePersistedState(upgraded);
  ok('ordinary migration callers still force saved-SMS repair', calls === 3);
  const beforeRestoreNormalize = normalizeCalls;
  // A pre-1.0.0 file (no 1.0.0 marker, no Android parser receipt) carrying a
  // copied startup receipt still gets the full repair.
  const { parserVersion: _inboxReceipt, ...olderBackup } = upgraded;
  const restored = h.parseBackupForRestore(JSON.stringify({ app: 'wafra', version: 1, data: olderBackup }));
  ok('restored backups cannot use a local startup receipt to bypass repair',
    restored && calls === 4 && normalizeCalls > beforeRestoreNormalize);
  // A 1.0.0 or later file is restored exactly (issue #262): its own build
  // already repaired these rows, so the receiving build does not re-read them.
  const beforeExactGuess = guessCalls;
  const exact = h.parseBackupForRestore(JSON.stringify({ app: 'wafra', version: 1, data: upgraded }));
  ok('a 1.0.0 backup restores its rows exactly without re-running the repairs',
    exact && calls === 4 && guessCalls === beforeExactGuess &&
      JSON.stringify(exact.transactions) === JSON.stringify(upgraded.transactions));
  // Upgrading to the grammar-only receipt must not cost a re-read. A stored
  // revision-1 receipt naming this same parser version and market already
  // proves the ledger was healed under this grammar, so it is accepted and
  // restamped rather than discarded for being the wrong shape.
  const legacyReceipt = JSON.stringify([
    1, parser.PARSER_BACKFILL_VERSION, 'SA', [['cafe', 'shopping']],
  ]);
  const legacy = { ...upgraded, hydrationReparseKey: legacyReceipt };
  const before1 = calls;
  const accepted = h.migratePersistedState(legacy, options);
  ok('a revision-1 receipt for this grammar is accepted without re-reading the ledger',
    calls === before1);
  ok('the accepted receipt is upgraded in place so later launches compare by equality',
    accepted.hydrationReparseKey === JSON.stringify([2, parser.PARSER_BACKFILL_VERSION, 'SA']));
  // ...but only when it genuinely names this grammar.
  const staleGrammar = {
    ...upgraded,
    hydrationReparseKey: JSON.stringify([1, parser.PARSER_BACKFILL_VERSION - 1, 'SA', []]),
  };
  const before2 = calls;
  h.migratePersistedState(staleGrammar, options);
  ok('a revision-1 receipt naming an older grammar still forces a re-read', calls > before2);
  const corrupt = { ...upgraded, hydrationReparseKey: 'not-json' };
  const before3 = calls;
  h.migratePersistedState(corrupt, options);
  ok('an unreadable receipt is repaired rather than trusted', calls > before3);

  // Narrowing the TRIGGER must not narrow the DATA: when an explicit historical
  // backfill change does
  // re-read the ledger, the current rules still reach the parser.
  let sawOverrides;
  parser.parseSms = (_raw, overrides) => { calls++; sawOverrides = overrides; return null; };
  parser.PARSER_BACKFILL_VERSION++;
  h.migratePersistedState(upgraded, options);
  ok('a backfill re-read still parses saved SMS against the current merchant rules',
    sawOverrides?.cafe === 'shopping');
  parser.parseSms = () => { throw new Error('synthetic parser failure'); };
  const failed = { ...upgraded, hydrationReparseKey: 'obsolete' };
  try { h.migratePersistedState(failed, options); } catch { /* Expected. */ }
  ok('failed startup parsing never stamps a completed receipt', failed.hydrationReparseKey === 'obsolete');
}

{
  let calls = 0;
  const parser = {
    PARSER_VERSION: 1000,
    PARSER_BACKFILL_VERSION: 1000,
    normalizeServiceName: () => null,
    guessCategory: () => 'other',
    parseSms: () => { calls++; return null; },
  };
  const androidRuntime = {
    AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
    I18nManager: { isRTL: false, allowRTL() {}, forceRTL() {} },
    Platform: { OS: 'android' },
  };
  const h = loadHydrationExports({
    'react-native': androidRuntime,
    '@/lib/sms-parser': parser,
  });
  const options = { reuseCompletedReparse: true };
  const upgrading = h.migratePersistedState({
    onboarded: true,
    marketId: 'AE',
    parserVersion: 999,
    hydrationReparseKey: JSON.stringify([2, 999, 'AE']),
    transactions: [tx('android-parser-upgrade', { raw: 'retained source for migration' })],
  }, options);
  ok('Android parser upgrades do not synchronously reparse retained SMS during launch', calls === 0);
  ok('Android hands the grammar receipt to durable history while parserVersion remains pending',
    upgrading.parserVersion === 999 &&
      upgrading.hydrationReparseKey === JSON.stringify([2, 1000, 'AE']));

  const sameVersionNeedsLocalRepair = h.migratePersistedState({
    onboarded: true,
    marketId: 'AE',
    parserVersion: 1000,
    hydrationReparseKey: 'missing-local-repair',
    transactions: [tx('android-local-repair', { raw: 'retained source for local repair' })],
  }, options);
  ok('Android still runs a missing same-version local repair once', calls === 1 && !!sameVersionNeedsLocalRepair);

  h.migratePersistedState({
    onboarded: true,
    marketId: 'AE',
    parserVersion: 999,
    hydrationReparseKey: JSON.stringify([2, 999, 'AE']),
    transactions: [tx('android-backup-repair', { raw: 'retained source in restored backup' })],
  });
  ok('backup-style migration still repairs retained SMS immediately on Android', calls === 2);
}

// ---------------------------------------------------------------------------
// One-time BNPL category repair. A body-wide BNPL keyword stored every payment
// to Tabby/Tamara/Postpay/Cashew, and every purchase on a BNPL card at a named
// merchant, as Loan; heal only re-files Other, so hydration repairs them once.
// ---------------------------------------------------------------------------
{
  const real = loadHydrationExports({
    '@/lib/sms-parser': require('./build/sms-parser'),
    '@/lib/heal': require('./build/heal'),
    '@/lib/ledger': require('./build/ledger'),
    '@/lib/markets': { ...require('./build/markets'), detectMarketId: () => 'AE' },
  });
  const BNPL_CARD_SMS =
    'You spent AED 96.50 at SAMPLE PIZZA RESTAURANT. Your Tabby Card limit is now AED 1,846.50.';
  const rows = [
    tx('bnpl-payee', { title: 'Tabby', category: 'loan', amountFils: 21450 }),
    tx('bnpl-entity', { title: 'Tamara Finance Company', category: 'loan', amountFils: 35000 }),
    tx('bnpl-card', { title: 'Sample Pizza Restaurant', category: 'loan', amountFils: 9650, raw: BNPL_CARD_SMS }),
    tx('bnpl-card-no-raw', { title: 'Sample Pizza Restaurant', category: 'loan', amountFils: 9650 }),
    tx('bnpl-edited', { title: 'Tabby', category: 'loan', userEdited: true }),
    tx('bnpl-ruled', { title: 'Postpay', category: 'loan' }),
    tx('bnpl-transfer', { title: 'Tabby', category: 'loan', isTransfer: true }),
    tx('bnpl-manual', { title: 'Tabby', category: 'loan', source: 'manual' }),
    tx('bank-loan', { title: 'Sample Islamic Finance', category: 'loan', amountFils: 334600 }),
    tx('bank-dd', { title: 'Sample Bank', category: 'loan', amountFils: 247000 }),
    tx('brand-word-business', { title: 'Tamara Restaurant', category: 'loan' }),
  ];
  const before = new Map(rows.map((row) => [row.id, JSON.stringify(row)]));
  const migrated = real.migratePersistedState({
    marketId: 'AE',
    transactions: rows.map((row) => ({ ...row })),
    merchantOverrides: { 'expense:postpay': 'loan' },
  });
  const byId = new Map(migrated.transactions.map((row) => [row.id, row]));
  ok('BNPL repair: a stored payment to a BNPL provider moves from Loan to Shopping',
    byId.get('bnpl-payee')?.category === 'shopping' && byId.get('bnpl-entity')?.category === 'shopping');
  ok("BNPL repair: a stored BNPL-card purchase gets the merchant's category from its retained SMS",
    byId.get('bnpl-card')?.category === 'dining', byId.get('bnpl-card'));
  ok('BNPL repair: without a retained SMS a BNPL-card purchase is left alone',
    byId.get('bnpl-card-no-raw')?.category === 'loan');
  ok('BNPL repair: only the category changes on a repaired row',
    JSON.stringify({ ...byId.get('bnpl-payee'), category: 'loan' }) === before.get('bnpl-payee'));
  ok('BNPL repair: user-edited, user-ruled, transfer and manual rows are untouched byte-for-byte',
    ['bnpl-edited', 'bnpl-ruled', 'bnpl-transfer', 'bnpl-manual']
      .every((id) => JSON.stringify(byId.get(id)) === before.get(id)));
  ok('BNPL repair: genuine bank loans, finance houses and brand-word businesses keep Loan',
    ['bank-loan', 'bank-dd', 'brand-word-business'].every((id) => byId.get(id)?.category === 'loan'));
  ok('BNPL repair: the receipt is stamped', migrated.bnplCategoryRepairVersion === 1);

  const again = real.migratePersistedState({ ...migrated, transactions: migrated.transactions.map((row) => ({ ...row })) });
  ok('BNPL repair: running it again changes nothing (idempotent)',
    JSON.stringify(again.transactions) === JSON.stringify(migrated.transactions));

  // Launch trusts its own receipt; without one it repairs once.
  const reparseKey = JSON.stringify([2, 999, 'AE']);
  const launchState = (extra) => ({
    onboarded: true, marketId: 'AE', parserVersion: 999, hydrationReparseKey: reparseKey,
    transactions: [tx('launch-bnpl', { title: 'Tabby', category: 'loan' })], ...extra,
  });
  const trusted = hydration.migratePersistedState(launchState({ bnplCategoryRepairVersion: 1 }),
    { reuseCompletedReparse: true });
  ok('BNPL repair: a launch with a current receipt does not walk the ledger again',
    trusted.transactions[0].category === 'loan');
  const first = hydration.migratePersistedState(launchState({}), { reuseCompletedReparse: true });
  ok('BNPL repair: a launch without the receipt repairs once and stamps it',
    first.transactions[0].category === 'shopping' && first.bnplCategoryRepairVersion === 1);

  // A retained SMS is re-read under the LEDGER's pack even on the launch path,
  // where the raw reparse is skipped and whatever pack was live stays live.
  {
    const realMarkets = require('./build/markets');
    realMarkets.setActiveMarket('AE');
    const saudi = real.migratePersistedState({
      onboarded: true, marketId: 'SA', parserVersion: 999,
      hydrationReparseKey: JSON.stringify([2, require('./build/sms-parser').PARSER_BACKFILL_VERSION, 'SA']),
      transactions: [tx('saudi-bnpl-card', {
        title: 'Sample Pizza Restaurant', category: 'loan', amountFils: 30000,
        raw: 'You spent SAR 300.00 at SAMPLE PIZZA RESTAURANT. Your Tabby Card limit is now SAR 1,846.50.',
      })],
    }, { reuseCompletedReparse: true });
    ok('BNPL repair: a Saudi BNPL-card purchase is re-read under the Saudi pack and repaired',
      saudi.transactions[0].category === 'dining', saudi.transactions[0]);
    realMarkets.setActiveMarket('AE');
  }

  // A backup is normalised by the receiving build, whatever receipt it carries.
  const restored = hydration.parseBackupForRestore(JSON.stringify({
    app: 'wafra', version: 1,
    data: { bnplCategoryRepairVersion: 1, transactions: [tx('restored-bnpl', { title: 'Tabby', category: 'loan' })] },
  }));
  ok('BNPL repair: a restored backup is repaired even if it carries a receipt',
    restored?.transactions?.[0]?.category === 'shopping' && restored?.bnplCategoryRepairVersion === 1);
}

// The erase-race contract in 2c is behavioural, so it settles after this file
// finishes executing. Counting before it lands would report a green run that
// never ran it.
// Erase all data (TestFlight 192, CEO 61e916a4): the native widget copy is
// cleared before any erase step that can throw, so a failure or crash part-way
// can never leave the Home widget showing erased money.
const eraseHarness = (overrides = {}) => {
  const events = [];
  const runtime = loadHydrationExports({
    '@/lib/ledger-persistence': {
      createLedgerPersistence: () => ({ load: async () => null, save: async () => true, block() {},
        reset: async () => { events.push('reset'); }, destroy: async () => {} }),
      LedgerResetError: class LedgerResetError extends Error {},
    },
    '../../modules/wafra-widgets': { clearWidgetSnapshot: () => { events.push('widget-clear'); }, setWidgetSnapshot: () => true },
    // The real seed: clearAll keeps its Cash account (SEED_ACCOUNTS[2]).
    '@/lib/seed': require('./build/seed'),
    // Node has no secure store; the format key erase is a native boundary here.
    '@/lib/private-alert-format-runtime': { ...require('./build/private-alert-format-runtime'),
      erasePrivateAlertFormatKey: async () => { events.push('format-key-erase'); } },
    ...overrides,
  }, true);
  return { events, runtime, ledger: runtime.StoreProvider({ children: null }) };
};
asyncSuites.push((async () => {
  const failing = eraseHarness({
    '@/lib/shared-alert-format-submit': { submitShapeAnonymously: async () => false,
      eraseSharingCredential: async () => { throw new Error('credential store unavailable'); } },
  });
  failing.ledger.restoreBackup(JSON.stringify({ app: 'wafra', version: 1, data: { transactions: [] } }));
  const failure = await failing.ledger.clearAll().then(() => null, (error) => error);
  ok('E1: erase clears the native widget before the ledger reset, even when a later cleanup step throws',
    failure !== null && failing.events.includes('widget-clear') &&
      failing.events.indexOf('widget-clear') < failing.events.indexOf('reset'),
    JSON.stringify({ events: failing.events, failure: failure && failure.name }));

})().catch((error) => ok('erase widget integration completes', false, String(error && error.stack || error))));

// "Teach once": a taught format survives hydration (upgrade-safe beside a
// legacy validated one), and an undo, a delete or a money correction of a
// row it added un-learns exactly that format. Backups never carry the link.
asyncSuites.push((async () => {
  const formats = require('./build/private-alert-formats');
  const key = new Uint8Array(32).map((_, i) => (i * 29 + 3) & 255);
  const now = Date.now() - 60_000;
  const teach = (sender) => {
    const draft = formats.createPrivateAlertFormat({ source: 'Du hast 12,49 € bei REWE bezahlt.', sender, now,
      confirmed: { amountMinor: '1249', currency: 'EUR', exponent: 2, direction: 'debit' }, context: { country: 'DE' } }, key);
    return draft.ok ? formats.teachPrivateAlertFormat(draft.template, key, now) : draft;
  };
  const taughtA = teach('N26');
  const taughtB = teach('DKB');
  const taughtC = teach('BUNQ');
  const legacyDraft = formats.createPrivateAlertFormat({ source: 'Du hast 12,49 € bei REWE bezahlt.', sender: 'ING', now,
    confirmed: { amountMinor: '1249', currency: 'EUR', exponent: 2, direction: 'debit' }, context: { country: 'DE' } }, key);
  const legacy = legacyDraft.ok ? formats.validatePrivateAlertFormat(legacyDraft.template, 'Du hast 22,49 € bei REWE bezahlt.', 'ING', key,
    { now: now + 1, country: 'DE' }) : legacyDraft;
  ok('teach once: one confirmation seals a taught format; the legacy two-sample format stays validated',
    taughtA.ok && taughtA.template.status === 'taught' && taughtA.template.validatedSampleDigest === null &&
      formats.authenticatePrivateAlertFormat(taughtA.template, key) && legacy.ok && legacy.template.status === 'validated',
    JSON.stringify([taughtA, legacy].map((row) => row.ok ? row.template.status : row.reason)));
  if (!taughtA.ok || !taughtB.ok || !taughtC.ok || !legacy.ok) return;
  const account = { id: 'acc-n26', name: 'N26', kind: 'bank', openingFils: 0, color: '#2DD4A8' };
  const row = (id, amount, format) => ({ id, type: 'expense', amountFils: amount, category: 'other', accountId: account.id,
    title: 'REWE', date: '2026-08-01', ts: now + amount, source: 'sms', smsKey: `s${now + amount}-${amount}`,
    bestEffort: { v: 1, format: 'universal:unknown:debit', market: 'DE' }, ...(format ? { learnedFormatId: format } : {}) });
  const stored = {
    onboarded: true, country: 'DE', ledgerMoney: { schemaVersion: 2, currency: 'EUR', exponent: 2 }, accounts: [account],
    transactions: [row('t-undo', 1249, taughtA.template.id), row('t-edit', 2249, taughtB.template.id), row('t-plain', 3249, null),
      row('t-delete', 4249, taughtC.template.id)],
    privateAlertFormats: { version: 1, templates: [taughtA.template, taughtB.template, taughtC.template, legacy.template] },
  };
  const saved = [];
  const runtime = loadHydrationExports({
    '@/lib/ledger-persistence': {
      createLedgerPersistence: () => ({ load: async () => JSON.parse(JSON.stringify(stored)),
        save: async (snapshot) => { saved.push(snapshot); return true; }, block() {}, reset: async () => {}, destroy: async () => {} }),
      LedgerResetError: class LedgerResetError extends Error {},
    },
  }, true);
  const ledger = runtime.StoreProvider({ children: null });
  const hydrated = await ledger.retryHydration();
  ok('the stored ledger hydrates', hydrated === true);
  const ids = () => (ledger.getStateSnapshot().privateAlertFormats?.templates ?? []).map((format) => format.id).sort();
  ok('upgrade: hydration keeps taught formats beside the existing validated one, and every learned row',
    JSON.stringify(ids()) === JSON.stringify([taughtA.template.id, taughtB.template.id, taughtC.template.id, legacy.template.id].sort()) &&
      ledger.getStateSnapshot().transactions.filter((tx) => tx.learnedFormatId).length === 3, JSON.stringify(ids()));
  const backup = JSON.parse(ledger.exportBackup());
  ok('a backup carries no taught-format link and no format', !JSON.stringify(backup).includes('learnedFormatId') &&
    !JSON.stringify(backup).includes(taughtA.template.id) && backup.data.privateAlertFormats === undefined);
  ledger.resolveBestEffort('t-plain', 'confirm');
  ok('confirming a row no format added changes no format', ids().length === 4);
  ledger.deleteTransaction('t-delete');
  ok('deleting a learned auto-added row un-learns its format (delete is an undo)',
    !ids().includes(taughtC.template.id) && ids().length === 3, JSON.stringify(ids()));
  ledger.resolveBestEffort('t-undo', 'undo');
  ok('undo of a learned auto-added row un-learns exactly its format',
    !ids().includes(taughtA.template.id) && ids().includes(taughtB.template.id) && ids().includes(legacy.template.id) &&
      !ledger.getStateSnapshot().transactions.some((tx) => tx.id === 't-undo'), JSON.stringify(ids()));
  ledger.editTransaction('t-edit', { title: 'REWE Markt' });
  ok('renaming a learned row is not a correction of its money', ids().includes(taughtB.template.id));
  ledger.editTransaction('t-edit', { amountFils: 2349 });
  const edited = ledger.getStateSnapshot().transactions.find((tx) => tx.id === 't-edit');
  ok('correcting the amount of a learned row un-learns its format and drops the link',
    !ids().includes(taughtB.template.id) && ids().includes(legacy.template.id) && edited && !edited.learnedFormatId,
    JSON.stringify({ ids: ids(), edited }));
})().catch((error) => ok('teach-once store integration completes', false, String(error && error.stack || error))));

Promise.all(asyncSuites).then(() => {
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
});
