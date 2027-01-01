'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const load = require('./load-typescript.cjs');
const tray = require('../build/alert-review-tray.js');

function harness(options = {}) {
  const events = [];
  const at = Date.now();
  const missing = () => ({ value: null, alternatives: [], evidence: 'missing', spans: [], issues: [] });
  const reviews = (options.reviews ?? []).map((_, index) => tray.prepareUniversalReviewAlert({
    id: `history_page_review_${String(options.sameReviewId ? 0 : index).padStart(8, '0')}`,
    sourceKey: `history_page_source_${String(index).padStart(8, '0')}`, observedAt: at, channel: 'inbox',
    event: { version: 1, decision: 'review', family: 'card-payment', status: 'posted', direction: 'credit',
      amount: { ...missing(), value: { currency: 'AED', minorUnits: '50000', exponent: 2 }, evidence: 'explicit' },
      statementTotal: missing(), minimumDue: missing(), balance: missing(), creditLimit: missing(),
      merchant: missing(), transactionDate: missing(), dueDate: missing(), statementDate: missing(),
      instrument: missing(), observations: [], issues: [] },
  }));
  let dependencies;
  let allowed = true;
  let state = { historyImport: { status: 'paused' }, marketId: 'AE', merchantOverrides: {},
    hydrated: true, onboarded: true, captureOptOut: false, lastScanTs: options.lastScanTs ?? 0, reviewTray: tray.emptyAlertReviewTray() };
  const store = {
    state, getStateSnapshot: () => state, getStateGeneration: () => 1,
    setHistoryImportProgress: async () => {},
    setMarket: () => options.marketAllowed !== false,
    stageReviewAlerts: (items, _qualifications, _bindings, mode) => {
      events.push('review');
      const result = options.refuseAll
        ? { state: state.reviewTray, outcomes: items.map(() => 'refused') }
        : tray.admitPreparedReviewAlerts(state.reviewTray, items, Date.now(), mode);
      state.reviewTray = result.state;
      return { admitted: result.outcomes.filter(outcome => outcome === 'admitted').length,
        durable: options.reviewFailure ? Promise.reject(new Error('review write failed')) : Promise.resolve(),
        retention: () => options.refuseAll
          ? items.map(item => ({ sourceKey: tray.reviewSourceKeyOf(item), outcome: 'refused' }))
          : tray.reviewRetentionReceipts(state.reviewTray, items, Date.now()) };
    },
    importBatch: (batch) => {
      events.push('ledger');
      assert.equal(batch.historyImport, next);
      if (options.pauseOnWrite) allowed = false;
      return { durable: options.ledgerFailure ? Promise.reject(new Error('ledger write failed')) : Promise.resolve() };
    },
  };
  const native = { Platform: { OS: 'android' }, AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } };
  const hook = load(path.resolve(__dirname, '../../../src/hooks/use-history-import.ts'), {
    react: {
      useMemo: (factory) => factory(),
      useCallback: (fn) => fn,
      useEffect() {},
      useRef: (value) => ({ current: value }),
    },
    'react-native': native,
    '@/lib/alert-review-tray': tray,
    '@/lib/review-source-bindings': { collectLegacyReviewSourceKeys: () => [],
      withoutRecordedReviews: require('../build/review-source-bindings.js').withoutRecordedReviews },
    '@/lib/auto-import': {
      hasSmsPermission: async () => options.permission !== false,
      isSmsInboxAccessError: () => false, scanInbox: async () => { events.push('scan'); return page; },
      buildImportPlan: (...args) => { events.push('plan'); options.onPlan?.(args); return { batch: { transactions: [] } }; },
    },
    '@/lib/android-capture-sources': {
      androidSmsCaptureEnabled: current => !current.captureOptOut && (current.androidCaptureSources?.sms ?? true),
    },
    '@/lib/history-import': { subscribeHistoryImportRequest: () => () => {}, createHistoryImportCoordinator: (value) => { dependencies = value; return { run() {} }; } },
    '@/lib/android-history-background': { historyBackground: { canContinue: () => allowed, run: (job) => job(), cancel() {} } },
    '@/lib/purchases': { isProActive: () => true },
    '@/lib/launch-performance': { markLaunchPhase: () => events.push('mark') },
    '@/lib/foreground-history-priority': {
      waitForForegroundHistoryIdle: async () => {
        events.push('yield');
        if (options.pauseOnYield) allowed = false;
      },
    },
    '@/lib/store': { useStore: () => store },
  }, { setTimeout: (fn) => { events.push('yield'); if (options.pauseOnYield) allowed = false; fn(); return 1; } });
  hook.useHistoryImport();
  const next = { status: 'running', cursor: { beforeDateMs: 100, beforeId: 7 } };
  const page = {
    reviewCandidates: reviews, reviewSourceBindings: options.bindings ?? [],
    detectedLaunchMarket: options.market ?? null, parsed: [], declined: [], newestTs: 200,
    inboxHistoryComplete: false, scannedCount: 1000,
    commit: async () => { events.push('ack'); },
  };
  return { events, dependencies, page, next, scan: () => dependencies.scanPage(null), commit: () => dependencies.commitPage(page, next, () => allowed),
    pause: () => { allowed = false; }, replace: (value) => { state = value; } };
}

test('empty-review page saves only the ledger/cursor, after a UI yield', async () => {
  const h = harness();
  assert.equal(await h.commit(), true);
  assert.deepEqual(h.events, ['yield', 'plan', 'yield', 'ledger', 'mark', 'ack']);
});
test('the planner is told when Wafra started the re-read itself, so deleted payments stay deleted', async () => {
  for (const [automatic, expected] of [[true, true], [undefined, false]]) {
    let planned;
    const h = harness({ onPlan: (args) => { planned = args; } });
    if (automatic) h.next.automatic = automatic;
    await h.commit();
    assert.equal(planned[6], expected);
  }
});
test('a history page gives a ledger its first scan mark, and leaves the one it has where it is', async () => {
  // The newest messages are read first. What came between the mark and them may not be read yet (inbox-catch-up.ts).
  for (const [lastScanTs, expected] of [[0, 200], [150, 150]]) {
    let planned;
    await harness({ lastScanTs, onPlan: (args) => { planned = args; } }).commit();
    assert.equal(planned[2], expected);
  }
});
test('review candidates retain their required durability before ledger planning', async () => {
  const h = harness({ reviews: [{ id: 'review' }] });
  await h.commit();
  assert.deepEqual(h.events, ['review', 'yield', 'plan', 'yield', 'ledger', 'mark', 'ack']);
});
test('a refused retention-required review cannot freeze the page (RC 396 F1)', async () => {
  // Two exact-money reviews that share a review id: the tray admits the first
  // and refuses the second for ever. Before the fix the page paused as
  // review-capacity, saved nothing, and every retry was refused again.
  const h = harness({ reviews: [{}, {}], sameReviewId: true });
  const result = await h.commit();
  assert.equal(result, true, 'the page commits instead of holding for a source the tray will never admit');
  assert.deepEqual(h.events, ['review', 'yield', 'plan', 'yield', 'ledger', 'mark', 'ack']);
});
test('a lone refused retention-required review also lets the page commit', async () => {
  const h = harness({ reviews: [{}], refuseAll: true });
  assert.equal(await h.commit(), true);
  assert.ok(h.events.includes('ledger'));
});
test('source-identity migration is NOT skipped when the review list is empty', async () => {
  const h = harness({ bindings: [{ legacyId: 'old', id: 'new' }] });
  await h.commit();
  assert.equal(h.events[0], 'review');
});
test('pause or generation invalidation before work leaves the cursor untouched', async () => {
  const h = harness(); h.pause();
  assert.equal(await h.commit(), false);
  assert.deepEqual(h.events, []);
});
test('pause during UI yield is rechecked before planning or writing', async () => {
  const h = harness({ pauseOnYield: true });
  assert.equal(await h.commit(), false);
  assert.deepEqual(h.events, ['yield']);
});
test('review write failure cannot advance ledger or acknowledge captured messages', async () => {
  const h = harness({ reviews: [{ id: 'review' }], reviewFailure: true });
  await assert.rejects(h.commit(), /review write failed/);
  assert.deepEqual(h.events, ['review']);
});
test('ledger write failure cannot acknowledge captured messages', async () => {
  const h = harness({ ledgerFailure: true });
  await assert.rejects(h.commit(), /ledger write failed/);
  assert.deepEqual(h.events, ['yield', 'plan', 'yield', 'ledger']);
});
test('pause during durable write leaves the native queue unacknowledged', async () => {
  const h = harness({ pauseOnWrite: true });
  assert.equal(await h.commit(), true);
  assert.deepEqual(h.events, ['yield', 'plan', 'yield', 'ledger', 'mark']);
});
test('currency-market rejection cannot stage, write, or acknowledge', async () => {
  const h = harness({ market: 'SA', marketAllowed: false });
  await assert.rejects(h.commit(), /market_mismatch/);
  assert.deepEqual(h.events, []);
});


test('resumed history refuses a missing app disclosure without reading or advancing the cursor', async () => {
  const h = harness({ permission: false });
  await assert.rejects(h.scan(), error => error.code === 'ERR_SMS_INBOX_ACCESS');
  assert.deepEqual(h.events, ['yield']);
});
