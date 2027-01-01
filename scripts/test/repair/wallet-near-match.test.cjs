'use strict';
// GAP 1: a bank SMS that near-matches an already-posted Apple Pay (Wallet)
// row, but fails the strict automatic binding rule, must never post silently
// as a second row. It becomes a source-bound Review item instead.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const load = require('./load-typescript.cjs');
const root = path.resolve(__dirname, '../../..');
const build = process.env.WAFRA_TEST_BUILD_DIR || path.join(root, 'scripts/test/build');
const cache = new Map();
const subjects = new Set(['import-plan', 'dedupe', 'notice-copies', 'wallet-near-match', 'parsed-review-event', 'review-promotion', 'alert-review-tray']);
function current(name) {
  if (cache.has(name)) return cache.get(name);
  if (!subjects.has(name)) return require(path.join(build, `${name}.js`));
  const file = path.join(root, `src/lib/${name}.ts`);
  const emitted = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const deps = {};
  for (const [, specifier] of emitted.matchAll(/require\(["']([^"']+)["']\)/g)) {
    assert.ok(specifier.startsWith('@/lib/'), specifier);
    deps[specifier] = current(specifier.slice(6));
  }
  const result = load(file, deps); cache.set(name, result); return result;
}
const { buildImportPlan } = current('import-plan');
const { settleWalletNearMatches, walletNearMatchesRetained, stageWalletNearMatches } = current('wallet-near-match');
const { planReviewPromotion, recordedPaymentBinding, walletDuplicateBinding } = current('review-promotion');
const { admitPreparedReviewAlert, emptyAlertReviewTray, pruneAlertReviewTray, resolveReviewAlert, REVIEW_ALERT_TTL_MS,
  recentlyLostReviewCount, recordPossibleDuplicatesPosted } = current('alert-review-tray');
const { canonicalCaptureSourceKey } = current('capture-source-identity');
const { reconcileCaptureDuplicates } = current('dedupe');
const { applyHealPatch } = current('heal');
const { applyInboxCatchUp, displacedFromReview } = current('inbox-catch-up');
const { setActiveMarket, setLedgerCurrency } = current('markets');
setActiveMarket('AE'); setLedgerCurrency('AED', 2);

const at = Date.parse('2026-09-23T12:00:00Z'), date = '2026-09-23', MIN = 60_000;
const wallet = extra => ({ id: 'wallet-confirmed', source: 'sms', viaPush: true, userEdited: true, titleEdited: true,
  smsKey: 'apple_pay_review_source_' + '1'.repeat(32), ts: at, date, amountFils: 25000, type: 'expense', title: 'Carrefour',
  category: 'groceries', accountId: 'chosen-card', ...extra });
const state = (transactions = [wallet()], extra = {}) => ({ hydrated: true, marketId: 'AE',
  ledgerMoney: { schemaVersion: 2, currency: 'AED', exponent: 2 }, transactions,
  accounts: [{ id: 'chosen-card', name: 'ADIB card', kind: 'card', cardType: 'credit', last4: '4417', bankName: 'ADIB', openingFils: 0, color: '#000' },
    { id: 'other-card', name: 'Other card', kind: 'card', cardType: 'credit', last4: '5528', bankName: 'ADIB', openingFils: 0, color: '#111' }],
  reviewTray: emptyAlertReviewTray(), budgets: [], bills: [], goals: [], cardDues: [], accountHints: {}, merchantOverrides: {},
  knownBanks: [], lastScanTs: 0, parserVersion: 0, ...extra });
const sms = extra => ({ kind: 'transaction', type: 'expense', amountFils: 25000, currency: 'AED', merchant: 'CARREFOUR MOE DXB',
  categoryGuess: 'groceries', date, smsTs: at + 5 * MIN, channel: 'inbox', bankHint: 'ADIB',
  card: { kind: 'credit', last4: '4417' }, sourceEventId: 'a'.repeat(64), ...extra });
// The store's actual reducer switch, with what its setReviewTray calls.
const storeText = fs.readFileSync(path.join(root, 'src/lib/store.tsx'), 'utf8');
const storeSource = ts.createSourceFile('store.tsx', storeText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const reduceNode = storeSource.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'reduceState');
const reduceState = (() => {
  const js = ts.transpileModule(reduceNode.getText(storeSource) + '\nmodule.exports = reduceState;',
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', 'applyHealPatch', 'applyInboxCatchUp', 'displacedFromReview', js)(
    module, module.exports, applyHealPatch, applyInboxCatchUp, displacedFromReview);
  return module.exports;
})();
const plan = (rows, s = state(), today = new Date(at + 10 * MIN)) => buildImportPlan(rows, s, 0, today);

test('Wallet posted, then a bank SMS with another descriptor 5 minutes later: Review item, no second ledger row', () => {
  for (const [patch, key] of [
    [{}, 'h' + 'a'.repeat(64)],
    [{ sourceEventId: undefined }, `s${at + 5 * MIN}-25000`],
    [{ sourceEventId: 'a123' }, `ha123t${at + 5 * MIN}`],
  ]) {
    const row = sms(patch);
    const result = plan([row]);
    assert.equal(result.txCount, 0, JSON.stringify(patch));
    assert.equal(result.batch.transactions.length, 0);
    assert.ok(!result.batch.updates.some(u => u.id === 'wallet-confirmed'), 'a near-match never binds automatically');
    assert.equal(result.walletNearMatches.length, 1);
    const [near] = result.walletNearMatches;
    assert.equal(near.row, row, 'the exact scanned row travels for queue acknowledgement');
    assert.equal(near.walletTransactionId, 'wallet-confirmed');
    assert.equal(near.review.attentionReason, 'possible-apple-pay-duplicate');
    assert.equal(near.review.kind, 'universal');
    assert.equal(near.review.observedAt, row.smsTs);
    assert.equal(canonicalCaptureSourceKey(near.review.sourceKey, near.review.observedAt), key,
      'the review is bound to the SMS identity, so promotion and rescans share one identity');
    assert.equal(near.review.event.amount.value.minorUnits, '25000');
    assert.equal(near.transaction.amountFils, 25000, 'the posting it would have made is kept for capacity fallback');
    assert.equal(near.transaction.smsKey, key);
    // Admission keeps it; exact source dedupe keeps a replay out of the tray.
    const admitted = admitPreparedReviewAlert(emptyAlertReviewTray(), near.review, at + 10 * MIN);
    assert.equal(admitted.outcome, 'admitted');
    assert.equal(admitted.state.pending[0].attentionReason, 'possible-apple-pay-duplicate');
    assert.equal(admitPreparedReviewAlert(admitted.state, near.review, at + 11 * MIN).outcome, 'duplicate');
  }
});

test('discarding invalid balance evidence keeps the original Wallet queue record', () => {
  const copied = Object.freeze(sms({ captureBalanceKey: 'invalid comparison' }));
  const result = plan([sms({ amountFils: 1200, sourceEventId: 'c'.repeat(64) }), copied]);
  assert.equal(result.walletNearMatches.length, 1);
  assert.equal(result.walletNearMatches[0].row, copied);
  assert.equal(result.walletNearMatches[0].transaction.captureBalanceKey, undefined);
});

test('the same batch push copy of a withheld SMS does not post either', () => {
  const result = plan([sms(), sms({ channel: 'push', smsTs: at + 5 * MIN + 400, sourceEventId: undefined })]);
  assert.equal(result.txCount, 0);
  assert.equal(result.walletNearMatches.length, 1);
});

test('strict automatic binding is unchanged', () => {
  const result = plan([sms({ merchant: 'CARREFOUR', smsTs: at + 1000 })]);
  assert.equal(result.txCount, 0);
  assert.equal(result.walletNearMatches.length, 0);
  assert.ok(result.batch.updates.some(u => u.id === 'wallet-confirmed'));
});

test('genuine separate purchases post: different amount, hours apart, other card, income, push or statements', () => {
  for (const patch of [{ amountFils: 26000 }, { smsTs: at + 120 * MIN + 1 }, { smsTs: at - 10 * MIN - 1 },
    { card: { kind: 'credit', last4: '5528' } }, { card: { kind: 'credit', last4: '9999' } },
    { type: 'income', categoryGuess: 'salary' }, { transferHint: true }, { captureSource: 'pdf' },
    { bankHint: 'Emirates NBD', card: { kind: 'credit', last4: '4417' } }]) {
    const result = plan([sms(patch)]);
    assert.equal(result.walletNearMatches.length, 0, JSON.stringify(patch));
    assert.equal(result.txCount, 1, JSON.stringify(patch));
  }
  // Boundaries: exactly ten minutes either side still asks. A slow text of the
  // same card asks for two hours, as it does when it comes live: Message
  // History used to add it as a second purchase.
  for (const smsTs of [at + 10 * MIN, at - 10 * MIN, at + 10 * MIN + 1, at + 120 * MIN]) {
    const { txCount, walletNearMatches: [near, ...more] } = plan([sms({ smsTs })]);
    assert.deepEqual([txCount, more.length, near?.review.attentionReason, near?.walletTransactionId],
      [0, 0, 'possible-apple-pay-duplicate', 'wallet-confirmed'], String(smsTs - at));
  }
});

test('two SMS near one Wallet row are two Review items, never merged or silently counted', () => {
  const result = plan([sms(), sms({ sourceEventId: 'b'.repeat(64), smsTs: at + 6 * MIN })]);
  assert.equal(result.txCount, 0);
  assert.equal(result.walletNearMatches.length, 2);
  assert.notEqual(result.walletNearMatches[0].review.sourceKey, result.walletNearMatches[1].review.sourceKey);
});

test('an SMS read a month late still asks, and its question gets the full time to be answered', () => {
  const late = new Date(at + REVIEW_ALERT_TTL_MS);
  const result = plan([sms()], state(), late);
  assert.equal(result.txCount, 0);
  assert.equal(result.walletNearMatches.length, 1);
  assert.equal(result.walletNearMatches[0].review.expiresAt, late.getTime() + REVIEW_ALERT_TTL_MS);
});

// The near-match lane is its own lane of fifty (CEO d81a0462): only a full
// near-match lane takes this residual path; a full Message lane cannot.
test('capacity: a full possible-duplicate lane posts (or defers) instead of evicting or dropping the SMS', () => {
  const result = plan([sms()]);
  const empty = settleWalletNearMatches(result, emptyAlertReviewTray(), at + 10 * MIN);
  assert.equal(empty.reviews.length, 1);
  assert.equal(empty.plan.batch.transactions.length, 0);
  assert.equal(empty.deferred.length, 0);
  let tray = emptyAlertReviewTray();
  const base = result.walletNearMatches[0].review;
  for (let i = 0; i < 50; i += 1) {
    const suffix = String(i).padStart(4, '0');
    tray = admitPreparedReviewAlert(tray, { ...base, id: 'fill_review_id_' + suffix,
      sourceKey: 'fill_review_source_' + suffix, observedAt: at + 6 * MIN + i,
      expiresAt: at + 6 * MIN + i + REVIEW_ALERT_TTL_MS }, at + 10 * MIN).state;
  }
  assert.equal(tray.pending.length, 50);
  const posted = settleWalletNearMatches(result, tray, at + 10 * MIN);
  assert.equal(posted.reviews.length, 0);
  assert.equal(posted.plan.batch.transactions.length, 1, 'a visible duplicate is recoverable, a dropped charge is not');
  assert.equal(posted.plan.txCount, 1);
  const deferred = settleWalletNearMatches(result, tray, at + 10 * MIN, 'defer');
  assert.equal(deferred.reviews.length, 0);
  assert.equal(deferred.deferred.length, 1);
  assert.equal(deferred.plan.batch.transactions.length, 0);
  // A plan without the field (older mocks) passes through.
  const bare = { txCount: 0, batch: { transactions: [] } };
  assert.equal(settleWalletNearMatches(bare, tray, at).plan, bare);
  // Retention check is exact-source and survives a tombstone.
  const staged = admitPreparedReviewAlert(emptyAlertReviewTray(), base, at + 10 * MIN).state;
  assert.equal(walletNearMatchesRetained(staged, [base], at + 10 * MIN), true);
  assert.equal(walletNearMatchesRetained(emptyAlertReviewTray(), [base], at + 10 * MIN), false);
});

test('promotion asks, the separate-purchase override posts exactly once, and a rescan never re-adds it', () => {
  const row = sms();
  const near = plan([row]).walletNearMatches[0];
  const tray = admitPreparedReviewAlert(emptyAlertReviewTray(), near.review, at + 10 * MIN).state;
  const before = state([wallet()], { reviewTray: tray });
  before.accounts.push({ id: 'plain-card', name: 'Card', kind: 'card', openingFils: 0, color: '#222' });
  const review = tray.pending[0];
  const input = extra => ({ reviewId: review.id, type: 'expense', title: 'CARREFOUR MOE DXB', category: 'groceries',
    accountId: 'chosen-card', date, betweenOwnAccounts: false,
    universal: { confirmed: true, postingStatus: 'posted', amount: review.event.amount.value,
      expectedSourceKey: review.sourceKey, expectedObservedAt: review.observedAt }, ...extra });
  assert.equal(planReviewPromotion(before, input(), 'tx-new', at + 11 * MIN).reason, 'possible-duplicate');
  assert.equal(planReviewPromotion(before, input({ accountId: 'plain-card' }), 'tx-new', at + 11 * MIN).reason,
    'possible-duplicate', 'choosing another card still asks about the flagged Wallet purchase');
  const separate = { separatePurchase: { confirmed: true, expectedSourceKey: review.sourceKey, expectedObservedAt: review.observedAt } };
  const added = planReviewPromotion(before, input(separate), 'tx-new', at + 11 * MIN);
  assert.equal(added.outcome, 'added');
  assert.equal(added.transaction.amountFils, 25000);
  const after = { ...before, transactions: [...before.transactions, added.transaction], reviewTray: added.reviewTray };
  assert.equal(planReviewPromotion(after, input(separate), 'tx-again', at + 12 * MIN).reason, 'not-found');
  const rescan = plan([row], after, new Date(at + 12 * MIN));
  assert.equal(rescan.txCount, 0, 'the promoted row owns the SMS identity');
  assert.equal(rescan.walletNearMatches.length, 0);
});

test('a decision made in Review is honoured by a rescan after the review window', () => {
  const row = sms();
  const near = plan([row]).walletNearMatches[0];
  for (const outcome of ['duplicate', 'dismissed', 'expired']) {
    const staged = admitPreparedReviewAlert(emptyAlertReviewTray(), near.review, at + 10 * MIN).state;
    // Expiry is recorded only by pruning (resolve refuses 'expired' by design).
    const decided = outcome === 'expired'
      ? pruneAlertReviewTray(staged, at + 10 * MIN + REVIEW_ALERT_TTL_MS + 86_400_000)
      : resolveReviewAlert(staged, near.review.id, outcome, at + 11 * MIN);
    const late = new Date(at + REVIEW_ALERT_TTL_MS + 5 * 86_400_000);
    const result = plan([row], state([wallet()], { reviewTray: decided }), late);
    assert.equal(result.txCount, 0, `${outcome}: never a silent second copy`);
    assert.equal(result.walletNearMatches.length, 1, outcome);
    // Collectors re-stage it: the live decision keeps it retained without a new item.
    const settled = settleWalletNearMatches(result, decided, late.getTime());
    assert.equal(settled.plan.batch.transactions.length, 0);
    assert.equal(walletNearMatchesRetained(decided, settled.reviews, late.getTime()), true);
  }
});

test('a review the tray refuses is posted in the same batch instead of being dropped behind the cursor', async () => {
  const result = plan([sms()]);
  let tray = emptyAlertReviewTray();
  const refused = stageWalletNearMatches(result, () => tray, () => ({ admitted: 0, durable: Promise.resolve() }));
  assert.equal(refused.plan.batch.transactions.length, 1, 'fallback posting before importBatch runs');
  assert.equal(refused.plan.txCount, 1);
  await refused.settle();
  const kept = stageWalletNearMatches(result, () => tray, items => {
    for (const item of items) tray = admitPreparedReviewAlert(tray, item, at + 10 * MIN).state;
    return { admitted: items.length, durable: Promise.resolve() };
  });
  assert.equal(kept.plan.batch.transactions.length, 0);
  assert.equal(kept.admitted, 1);
  await kept.settle();
  assert.throws(() => stageWalletNearMatches(result, () => emptyAlertReviewTray(), undefined), /not kept for Review/);
});

test('a bank-app notification near an unbound Wallet row goes to Review exactly like an SMS', () => {
  const push = sms({ channel: 'push', sourceEventId: undefined, notificationObservationId: '11111111-1111-4111-8111-111111111111' });
  const result = plan([push]);
  assert.equal(result.txCount, 0);
  assert.equal(result.walletNearMatches.length, 1);
  const [near] = result.walletNearMatches;
  assert.equal(near.row, push);
  assert.equal(near.review.channel, 'push');
  assert.equal(canonicalCaptureSourceKey(near.review.sourceKey, near.review.observedAt), `s${push.smsTs}-25000`);
  assert.equal(admitPreparedReviewAlert(emptyAlertReviewTray(), near.review, at + 10 * MIN).outcome, 'admitted');
  // Same rule: other amounts and clocks still post; strict binding still ignores push.
  assert.equal(plan([{ ...push, amountFils: 26000 }]).txCount, 1);
  assert.equal(plan([{ ...push, smsTs: at + 121 * MIN }]).txCount, 1);
  const exact = plan([{ ...push, merchant: 'Carrefour', smsTs: at + 1000 }]);
  assert.ok(!exact.batch.updates.some(u => u.id === 'wallet-confirmed'), 'push never binds automatically');
  assert.equal(exact.walletNearMatches.length, 1);
});

test('Already recorded binds a Message identity to the Wallet row, so a rescan after the tray record expires adds nothing', () => {
  for (const row of [sms(), sms({ sourceEventId: undefined })]) {
    const near = plan([row]).walletNearMatches[0];
    assert.equal(near.review.walletTransactionId, 'wallet-confirmed');
    const tray = admitPreparedReviewAlert(emptyAlertReviewTray(), near.review, at + 10 * MIN).state;
    const before = state([wallet()], { reviewTray: tray });
    const binding = walletDuplicateBinding(before, near.review.id);
    assert.deepEqual({ ...binding }, { id: 'wallet-confirmed', smsKey: near.transaction.smsKey, viaPush: false, walletBound: true });
    // The store's "Already recorded" write: tombstone plus identity-only move.
    const resolved = resolveReviewAlert(tray, near.review.id, 'duplicate', at + 11 * MIN);
    assert.equal(resolved.tombstones.length, 1);
    const written = reduceState({ ...before, trustedNotificationPackages: [] },
      { type: 'setReviewTray', reviewTray: resolved, sourceKeyUpdates: [binding] });
    const bound = written.transactions[0];
    assert.equal(bound.smsKey, binding.smsKey);
    assert.equal(bound.viaPush, false);
    assert.equal(bound.walletBound, true);
    for (const field of ['ts', 'title', 'accountId', 'category', 'date', 'amountFils', 'userEdited', 'titleEdited']) {
      assert.equal(bound[field], wallet()[field], `${field} is preserved (clock and date stay consistent)`);
    }
    // Tray record gone (expired), months later a full rescan re-reads the alert.
    const later = state([bound], { reviewTray: emptyAlertReviewTray() });
    for (const today of [new Date(at + 12 * MIN), new Date(at + 200 * 86_400_000)]) {
      const rescan = plan([row], later, today);
      assert.equal(rescan.txCount, 0, JSON.stringify(row));
      assert.equal(rescan.walletNearMatches.length, 0);
      assert.equal(rescan.batch.transactions.length, 0);
    }
    // A bound row stays in the ten-minute net for the purchase's OTHER alert,
    // including a different-merchant push or another Message within 2 minutes.
    for (const [minutes, merchant, channel] of [[1, 'COSTA COFFEE', 'push'], [1, 'Carrefour', 'push'],
      [3, 'CARREFOUR', 'push'], [7, 'CARREFOUR', 'push'], [9, 'CARREFOUR', 'push'], [1, 'Carrefour', 'inbox']]) {
      const other = sms({ channel, sourceEventId: undefined, merchant, smsTs: at + minutes * MIN + 7 });
      const next = plan([other], later, new Date(at + 12 * MIN));
      assert.equal(next.txCount, 0, `bound Message then ${channel} ${merchant} +${minutes}m`);
      assert.equal(next.walletNearMatches.length, 1, `bound Message then ${channel} ${merchant} +${minutes}m`);
      // Adding that flagged alert asks first, on any account.
      const flagged = next.walletNearMatches[0].review;
      const withReview = { ...later, reviewTray: admitPreparedReviewAlert(emptyAlertReviewTray(), flagged, at + 12 * MIN).state };
      withReview.accounts = [...withReview.accounts, { id: 'plain-card', name: 'Card', kind: 'card', openingFils: 0, color: '#222' }];
      for (const accountId of ['chosen-card', 'plain-card']) {
        const add = extra => planReviewPromotion(withReview, { reviewId: flagged.id, type: 'expense', title: 'X',
          category: 'groceries', accountId, date, betweenOwnAccounts: false,
          universal: { confirmed: true, postingStatus: 'posted', amount: flagged.event.amount.value,
            expectedSourceKey: flagged.sourceKey, expectedObservedAt: flagged.observedAt }, ...extra }, 'tx-x', at + 13 * MIN);
        assert.equal(add().reason, 'possible-duplicate', accountId);
        assert.equal(add({ separatePurchase: { confirmed: true, expectedSourceKey: flagged.sourceKey,
          expectedObservedAt: flagged.observedAt } }).outcome, 'added');
      }
    }
    // Hydration never folds the bound decision into a different same-amount row.
    const other = { ...wallet(), id: 'other', smsKey: `s${at + 30_000}-25000`, ts: at + 30_000, userEdited: false,
      titleEdited: false, viaPush: true, title: 'Card purchase' };
    assert.equal(reconcileCaptureDuplicates([bound, other]).length, 2);
    assert.equal(reconcileCaptureDuplicates([other, bound]).length, 2);
  }
});

test('Already recorded on a notification keeps the Wallet row unbound so the SMS that follows still asks', () => {
  const push = sms({ channel: 'push', sourceEventId: undefined, smsTs: at + MIN });
  const near = plan([push]).walletNearMatches[0];
  const tray = admitPreparedReviewAlert(emptyAlertReviewTray(), near.review, at + 2 * MIN).state;
  assert.equal(walletDuplicateBinding(state([wallet()], { reviewTray: tray }), near.review.id), null,
    'a one-shot notification is never re-read; binding it would hide the Wallet row');
  const resolved = resolveReviewAlert(tray, near.review.id, 'duplicate', at + 3 * MIN);
  for (const minutes of [3, 6, 9]) {
    const next = plan([sms({ smsTs: at + minutes * MIN })], state([wallet()], { reviewTray: resolved }));
    assert.equal(next.txCount, 0, `push then SMS +${minutes}m`);
    assert.equal(next.walletNearMatches.length, 1);
  }
});

test('Already recorded binds only the still-unbound, still-matching Wallet row', () => {
  const near = plan([sms()]).walletNearMatches[0];
  const tray = admitPreparedReviewAlert(emptyAlertReviewTray(), near.review, at + 10 * MIN).state;
  const binding = rows => walletDuplicateBinding(state(rows, { reviewTray: tray }), near.review.id);
  assert.equal(binding([]), null, 'Wallet row deleted');
  assert.equal(binding([wallet({ smsKey: 'h' + 'c'.repeat(64) })]), null, 'already bound to another alert');
  assert.equal(binding([wallet({ amountFils: 26000 })]), null, 'amount edited');
  assert.equal(binding([wallet({ ts: at - 20 * MIN })])?.id, 'wallet-confirmed', 'a slow text, and the person says it is this one');
  assert.equal(binding([wallet({ ts: at - 8 * 86_400_000 })]), null);
  assert.equal(binding([wallet({ amountFils: 26000, announcedFils: 25000 })])?.id, 'wallet-confirmed', 'told of 250.00, corrected since');
  assert.equal(binding([wallet(), { ...wallet(), id: 'owner', smsKey: near.transaction.smsKey, viaPush: false }]), null,
    'another row already owns this exact alert');
  assert.equal(walletDuplicateBinding(state([wallet()], { reviewTray: tray }), 'missing'), null);
  // Android provider keys carry their own clock; they are never moved onto a Wallet row.
  const android = plan([sms({ sourceEventId: 'a123' })]).walletNearMatches[0];
  const androidTray = admitPreparedReviewAlert(emptyAlertReviewTray(), android.review, at + 10 * MIN).state;
  assert.equal(walletDuplicateBinding(state([wallet()], { reviewTray: androidTray }), android.review.id), null);
});

test('a held-back alert creates no account, learns no card facts and records no balance snapshot', () => {
  const accounts = [{ id: 'chosen-card', name: 'Card', kind: 'card', last4: '4417', openingFils: 0, color: '#000' }];
  const row = sms({ snapshotFils: 1_000_000, snapshotKind: 'limit' });
  const held = plan([row], state([wallet()], { accounts }));
  assert.equal(held.walletNearMatches.length, 1);
  assert.equal(held.newAccountCount, 0);
  assert.deepEqual({ ...held.batch.snapshots }, {});
  assert.deepEqual({ ...held.batch.bankNames }, {});
  assert.deepEqual({ ...held.batch.cardTypes }, {});
  assert.deepEqual({ ...held.batch.newHints }, {});
  // The same alert when it is actually posted still records them.
  const posted = plan([{ ...row, amountFils: 26000 }], state([wallet()], { accounts }));
  assert.equal(posted.txCount, 1);
  assert.ok(Object.keys(posted.batch.snapshots).length > 0);
});

test('the store dismisses with a Wallet binding only for Already recorded', () => {
  const body = storeText.slice(storeText.indexOf('const dismissReviewAlert = useCallback('));
  const handler = body.slice(0, body.indexOf('}, [dispatch, persist]);'));
  assert.match(handler, /outcome === 'duplicate'\s*\?\s*walletDuplicateBinding\(authoritativeState\.current, id\)/);
  assert.match(handler, /sourceKeyUpdates: \[binding\]/);
});

test('strict automatic binding marks the row too, so the other alert of the purchase asks and Add refuses first', () => {
  const strict = sms({ merchant: 'Carrefour', smsTs: at + 1000 });
  const bound = plan([strict]);
  const update = bound.batch.updates.find(u => u.id === 'wallet-confirmed');
  assert.equal(update.walletBound, true);
  const row = applyHealPatch(wallet(), update);
  assert.equal(row.walletBound, true);
  assert.equal(row.title, 'Carrefour');
  const later = state([row]);
  assert.equal(plan([strict], later).txCount, 0, 'the bound Message itself is exact identity');
  const push = sms({ channel: 'push', sourceEventId: undefined, merchant: 'COSTA COFFEE', smsTs: at + 90_000 });
  const next = plan([push], later);
  assert.equal(next.txCount, 0);
  assert.equal(next.walletNearMatches.length, 1);
  const flagged = next.walletNearMatches[0].review;
  const withReview = { ...later, reviewTray: admitPreparedReviewAlert(emptyAlertReviewTray(), flagged, at + 3 * MIN).state };
  const add = planReviewPromotion(withReview, { reviewId: flagged.id, type: 'expense', title: 'Coffee', category: 'groceries',
    accountId: 'chosen-card', date, betweenOwnAccounts: false, universal: { confirmed: true, postingStatus: 'posted',
      amount: flagged.event.amount.value, expectedSourceKey: flagged.sourceKey, expectedObservedAt: flagged.observedAt } },
    'tx-y', at + 4 * MIN);
  assert.equal(add.reason, 'possible-duplicate');
  // Hydration keeps it apart from a different same-amount row.
  const other = { ...wallet(), id: 'other', smsKey: `s${at + 30_000}-25000`, ts: at + 30_000, userEdited: false,
    titleEdited: false, viaPush: true, title: 'Card purchase' };
  assert.equal(reconcileCaptureDuplicates([row, other]).length, 2);
});

test('a held-back alert posted on overflow keeps its account facts and balance snapshot', () => {
  const accounts = [{ id: 'chosen-card', name: 'Card', kind: 'card', last4: '4417', openingFils: 0, color: '#000' }];
  const result = plan([sms({ snapshotFils: 1_000_000, snapshotKind: 'limit' })], state([wallet()], { accounts }));
  assert.deepEqual({ ...result.batch.snapshots }, {});
  const refused = stageWalletNearMatches(result, () => emptyAlertReviewTray(), () => ({ admitted: 0, durable: Promise.resolve() }));
  assert.equal(refused.plan.batch.transactions.length, 1);
  assert.equal(refused.plan.batch.snapshots['chosen-card'].fils, 1_000_000);
  assert.equal(refused.plan.batch.bankNames['chosen-card'], 'ADIB');
  assert.equal(refused.plan.batch.cardTypes['chosen-card'], 'credit');
});

// A bound Wallet row stays out of the loose indexes, but a bank statement row
// for the same purchase must still pair with it one-to-one.
test('a statement row for a bound Wallet purchase is not added a second time', () => {
  const stmt = extra => ({ kind: 'transaction', type: 'expense', amountFils: 25000, currency: 'AED', merchant: 'CARREFOUR MOE DXB',
    date, dueDay: null, minDueFils: null, card: { last4: '4417', kind: 'credit' }, reference: null, transferHint: false,
    snapshotFils: null, snapshotKind: null, categoryGuess: 'groceries', categoryDeliberate: true,
    captureSource: 'pdf', smsTs: Date.parse(`${date}T12:00:00Z`) + 3 * MIN, statementImportId: 'f'.repeat(32), ...extra });
  const bound = wallet({ smsKey: 'h' + 'a'.repeat(64), viaPush: false, walletBound: true,
    captureInstrument: { last4: '4417', kind: 'credit' } });
  for (const [label, row, expected] of [['names the card', stmt(), 0], ['names no account', stmt({ card: null }), 1]]) {
    const result = buildImportPlan([row], state([bound]), 0, new Date(at + 86_400_000));
    assert.equal(result.txCount, expected, `statement that ${label}`);
    if (row.card === null) {
      assert.equal(result.batch.updates.some(update => update.remove || update.id === bound.id), false,
        'an unidentified account cannot consume or rewrite the bound Wallet purchase');
    }
  }
  // One-to-one: a second genuine statement purchase of the same amount still imports.
  const two = buildImportPlan([stmt(), stmt({ merchant: 'CARREFOUR MOE DXB 2' })], state([bound]), 0, new Date(at + 86_400_000));
  assert.equal(two.txCount, 1);
});

test('a statement row never strictly binds an unbound Wallet row', () => {
  const row = { kind: 'transaction', type: 'expense', amountFils: 25000, currency: 'AED', merchant: 'Carrefour',
    date, categoryGuess: 'groceries', card: { last4: '4417', kind: 'credit' }, bankHint: 'ADIB',
    captureSource: 'pdf', smsTs: at + MIN, statementImportId: 'e'.repeat(32) };
  const result = buildImportPlan([row], state(), 0, new Date(at + 86_400_000));
  assert.ok(!result.batch.updates.some(update => update.id === 'wallet-confirmed' && update.patch?.walletBound),
    'the Wallet row keeps its own identity');
});

test('an expired but unpruned review still counts as the user\'s open decision', () => {
  const row = sms();
  const near = plan([row]).walletNearMatches[0];
  const staged = admitPreparedReviewAlert(emptyAlertReviewTray(), near.review, at + 10 * MIN).state;
  const late = new Date(at + REVIEW_ALERT_TTL_MS + 5 * 86_400_000);
  const result = plan([row], state([wallet()], { reviewTray: staged }), late);
  assert.equal(result.txCount, 0, 'no silent second copy before the tray is pruned');
});

// CEO d81a0462: possible Apple Pay duplicates have their own bounded lane of 50
// (the foreign-currency pattern), so a full Message lane can never defer or
// double-post them. Only a full near-match lane takes the residual path: defer
// where the source is held (iOS), otherwise post WITH a counted, visible record.
const moneyFiller = (base, i) => {
  const suffix = String(i).padStart(4, '0');
  return { ...base, attentionReason: undefined, id: 'fill_review_id_' + suffix, sourceKey: 'fill_review_source_' + suffix,
    observedAt: at + 6 * MIN + i, expiresAt: at + 6 * MIN + i + REVIEW_ALERT_TTL_MS };
};
const nearFiller = (base, i) => {
  const suffix = String(i).padStart(4, '0');
  return { ...base, id: 'near_review_id_' + suffix, sourceKey: 'near_review_source_' + suffix,
    observedAt: at + 6 * MIN + i, expiresAt: at + 6 * MIN + i + REVIEW_ALERT_TTL_MS };
};
const fill = (make, base) => {
  let tray = emptyAlertReviewTray();
  for (let i = 0; i < 50; i += 1) tray = admitPreparedReviewAlert(tray, make(base, i), at + 10 * MIN, 'hold-source').state;
  return tray;
};

test('a full Message lane never defers or double-posts a near-match', async () => {
  const result = plan([sms()]);
  const base = result.walletNearMatches[0].review;
  const tray = fill(moneyFiller, base);
  assert.equal(tray.pending.length, 50, 'the Message lane is full of money reviews');
  for (const mode of ['post', 'defer']) {
    const settled = settleWalletNearMatches(result, tray, at + 10 * MIN, mode);
    assert.equal(settled.reviews.length, 1, `${mode}: staged as a Review item`);
    assert.equal(settled.deferred.length, 0, `${mode}: never deferred by the Message lane`);
    assert.equal(settled.plan.batch.transactions.length, 0, `${mode}: never posted next to the Apple Pay row`);
  }
  const admitted = admitPreparedReviewAlert(tray, base, at + 10 * MIN, 'hold-source');
  assert.equal(admitted.outcome, 'admitted');
  assert.equal(admitted.state.pending.length, 51);
  assert.ok(tray.pending.every(item => admitted.state.pending.some(kept => kept.id === item.id)), 'no kept money evicted');
  let live = tray;
  const staged = stageWalletNearMatches(result, () => live, items => {
    for (const item of items) live = admitPreparedReviewAlert(live, item, at + 10 * MIN, 'hold-source').state;
    return { admitted: items.length, durable: Promise.resolve() };
  });
  assert.equal(staged.plan.batch.transactions.length, 0);
  assert.equal(staged.admitted, 1);
  await staged.settle();
});

test('the 51st near-match takes the residual path: posted with a counted record, or deferred where the source is held', () => {
  const result = plan([sms()]);
  const base = result.walletNearMatches[0].review;
  const tray = fill(nearFiller, base);
  assert.equal(tray.pending.length, 50, 'the near-match lane is full');
  const posted = settleWalletNearMatches(result, tray, at + 10 * MIN, 'post');
  assert.equal(posted.reviews.length, 0);
  assert.equal(posted.plan.batch.transactions.length, 1, 'residual: the row posts');
  const key = canonicalCaptureSourceKey(base.sourceKey, base.observedAt);
  assert.deepEqual([...posted.plan.batch.possibleDuplicatesPosted], [key], 'and carries its Review evidence for the count');
  const deferred = settleWalletNearMatches(result, tray, at + 10 * MIN, 'defer');
  assert.equal(deferred.deferred.length, 1, 'iOS: the source stays held');
  assert.equal(deferred.plan.batch.transactions.length, 0);
  assert.equal(deferred.plan.batch.possibleDuplicatesPosted, undefined);
  const counted = recordPossibleDuplicatesPosted(tray, [key, key], at + 11 * MIN);
  assert.equal(recentlyLostReviewCount(counted, at + 11 * MIN, 'duplicate-posted'), 1, 'counted once, visibly');
  assert.equal(recentlyLostReviewCount(recordPossibleDuplicatesPosted(counted, [key], at + 12 * MIN), at + 12 * MIN, 'duplicate-posted'), 1);
  assert.equal(counted.pending.length, 50, 'the record never displaces a kept review');
});

test('the importBatch reducer records the posted possible duplicates in the same write', () => {
  const store = storeText;
  const at = store.indexOf("case 'importBatch': {");
  const reducer = store.slice(at, at + 600);
  assert.match(reducer, /recordPossibleDuplicatesPosted\(/);
  assert.match(store, /possibleDuplicatesPosted/);
});

test('the Review screen counts posted possible duplicates beside the other overflow counts, in both languages', () => {
  const screen = fs.readFileSync(path.join(root, 'src/app/review-alerts.tsx'), 'utf8');
  const i18n = fs.readFileSync(path.join(root, 'src/lib/i18n.ts'), 'utf8');
  assert.match(screen, /recentlyLostReviewCount\(state\.reviewTray, now, 'duplicate-posted'\)/);
  assert.match(screen, /testID="review-alerts-duplicate-posted"[\s\S]{0,160}reviewAlertsDuplicatePostedCount/);
  const copy = /reviewAlertsDuplicatePostedCount: \{ en: '([^']+)', ar: '([^']+)' \}/.exec(i18n);
  assert.ok(copy && copy[1].includes('{count}') && copy[2].includes('{count}') && /[؀-ۿ]/.test(copy[2]));
});

test('a re-read after a residual posting adds no second row and no second count (Reviewer note 1)', () => {
  const row = sms();
  const result = plan([row]);
  const base = result.walletNearMatches[0].review;
  const full = fill(nearFiller, base);
  const posted = settleWalletNearMatches(result, full, at + 10 * MIN, 'post');
  assert.equal(posted.plan.batch.transactions.length, 1);
  const key = canonicalCaptureSourceKey(base.sourceKey, base.observedAt);
  const counted = recordPossibleDuplicatesPosted(full, [...posted.plan.batch.possibleDuplicatesPosted], at + 11 * MIN);
  const after = state([wallet(), { ...posted.plan.batch.transactions[0], id: 'residual-posted' }], { reviewTray: counted });
  const reread = plan([row], after, new Date(at + 12 * MIN));
  assert.equal(reread.txCount, 0, 'the posted row owns the bank alert identity');
  assert.equal(reread.walletNearMatches.length, 0, 'it is not withheld or staged again');
  const again = settleWalletNearMatches(reread, counted, at + 12 * MIN, 'post');
  assert.equal(again.plan.batch.possibleDuplicatesPosted, undefined, 'no second residual');
  assert.equal(recentlyLostReviewCount(recordPossibleDuplicatesPosted(counted, [key], at + 12 * MIN), at + 12 * MIN, 'duplicate-posted'), 1);
});

// "Weekly shop 250.00" typed in by hand, and then the bank's message about it (F12). A typed row has no clock and any
// account, so nothing proves the two are one payment: Review asks, once, and the row stays as the person wrote it.
const typed = extra => ({ id: 'typed', source: 'manual', date, amountFils: 25000, type: 'expense', title: 'Weekly shop',
  category: 'gifts', accountId: 'cash', ...extra });
const deliveries = { history: {}, live: { sourceEventId: undefined }, inbox: { sourceEventId: 'a123' },
  notice: { sourceEventId: undefined, channel: 'push' } };
/** The same message told once more: Message History after the live copy, the bank app's notice beside its text. */
const otherCopy = { live: { sourceEventId: 'b'.repeat(64) }, inbox: deliveries.notice, notice: { sourceEventId: 'a999' } };
const beside = (rows, reviewTray) => state(rows, reviewTray ? { reviewTray } : {});
const inReview = (result, tray = emptyAlertReviewTray()) => result.walletNearMatches.reduce((kept, near) =>
  admitPreparedReviewAlert(kept, near.review, at + 10 * MIN).state, tray);
const nothing = (result, why) => {
  assert.equal(result.txCount, 0, why);
  assert.equal(result.walletNearMatches.length, 0, why);
};
const add = (before, extra, now = at + 11 * MIN) => {
  const review = before.reviewTray.pending[0];
  return planReviewPromotion(before, { reviewId: review.id, type: 'expense', title: 'CARREFOUR MOE DXB', category: 'groceries',
    accountId: 'chosen-card', date, betweenOwnAccounts: false, universal: { confirmed: true, postingStatus: 'posted',
      amount: review.event.amount.value, expectedSourceKey: review.sourceKey, expectedObservedAt: review.observedAt }, ...extra }, 'tx-new', now);
};

test('a payment typed in by hand and then read from its message is asked about, never added beside it', () => {
  for (const [name, patch] of Object.entries(deliveries)) {
    const row = sms(patch);
    const result = plan([row], beside([typed()]));
    assert.equal(result.txCount, 0, name);
    assert.equal(result.batch.updates.length, 0, `${name}: nothing is joined unasked`);
    assert.equal(result.walletNearMatches.length, 1, name);
    const [near] = result.walletNearMatches;
    assert.equal(near.row, row);
    assert.equal(near.walletTransactionId, 'typed');
    assert.equal(near.review.attentionReason, 'possible-same-payment');
    assert.equal(near.review.walletTransactionId, 'typed');
    assert.equal(near.transaction.amountFils, 25000);
    const tray = inReview(result);
    assert.equal(tray.pending.length, 1);
    // Read again, or the bank's other copy of it, while the question waits.
    nothing(plan([row], beside([typed()], tray)), `${name}, again`);
    if (otherCopy[name]) nothing(plan([sms({ ...otherCopy[name], smsTs: row.smsTs + 9000 })], beside([typed()], tray)), `${name}, then its other copy`);
  }
  assert.equal(plan([sms({ type: 'income', merchant: 'ACME PAYROLL', categoryGuess: 'salary' })],
    beside([typed({ type: 'income', category: 'salary', title: 'Pay' })])).walletNearMatches.length, 1, 'money in as well');
});

test('another amount, side or day than the typed payment is added without a question', () => {
  for (const [name, row] of Object.entries({ amount: typed({ amountFils: 25100 }), side: typed({ type: 'income', category: 'salary' }),
    'the day before': typed({ date: '2026-09-22' }), 'a captured payment': typed({ source: 'sms', smsKey: 'h' + 'e'.repeat(64), ts: at - 60 * MIN }) })) {
    const result = plan([sms()], beside([row]));
    assert.equal(result.txCount, 1, name);
    assert.equal(result.walletNearMatches.length, 0, name);
  }
  assert.equal(plan([sms({ captureSource: 'pdf', statementImportId: 'f'.repeat(32) })], beside([typed()])).walletNearMatches.length, 0,
    'a statement line has its own comparison');
  // Paid on the 23rd, told on the 24th: both days count.
  assert.equal(plan([sms({ smsTs: at + 24 * 60 * MIN })], beside([typed()]), new Date(at + 25 * 60 * MIN)).walletNearMatches.length, 1);
  assert.equal(plan([sms({ smsTs: at + 24 * 60 * MIN })], beside([typed({ date: '2026-09-24' })]), new Date(at + 25 * 60 * MIN)).walletNearMatches.length, 1);
});

test('Already recorded keeps the typed payment as it was and remembers its message for every later read', () => {
  for (const [name, patch] of Object.entries(deliveries)) {
    const row = sms(patch);
    const tray = inReview(plan([row], beside([typed()])));
    const before = beside([typed()], tray);
    assert.deepEqual({ reason: add(before).reason, row: add(before).transactionId }, { reason: 'possible-duplicate', row: 'typed' },
      `${name}: Add asks first and names the row`);
    const binding = recordedPaymentBinding(before, tray.pending[0].id);
    assert.equal(binding.id, 'typed');
    const after = reduceState(before, { type: 'setReviewTray', recordedPayment: binding,
      reviewTray: resolveReviewAlert(tray, tray.pending[0].id, 'duplicate', at + 11 * MIN) });
    const [{ absorbedSmsKeys, ...kept }] = after.transactions;
    assert.deepEqual(kept, typed(), `${name}: words, day, account and amount are the person's`);
    assert.equal(absorbedSmsKeys.length, 1);
    // The question is long gone. The message, its other copy and a phone that delivers it twice add nothing.
    const later = beside(after.transactions);
    nothing(plan([row], later, new Date(at + 200 * 86_400_000)), `${name}: read again`);
    nothing(plan([row, { ...row }], later), `${name}: twice`);
    if (otherCopy[name]) nothing(plan([sms({ ...otherCopy[name], smsTs: row.smsTs + 9000 })], later), `${name}: its other copy`);
    // The next 250.00 of that day is another payment, and the typed row has had its message.
    const next = plan([sms({ smsTs: at + 60 * MIN, sourceEventId: 'd'.repeat(64) })], later, new Date(at + 61 * MIN));
    assert.equal(next.txCount, 1, `${name}: the next payment`);
    assert.equal(next.walletNearMatches.length, 0);
  }
});

test('two payments of one amount: the separate answer adds the second once', () => {
  const row = sms();
  const before = beside([typed()], inReview(plan([row], beside([typed()]))));
  const review = before.reviewTray.pending[0];
  const separate = { separatePurchase: { confirmed: true, expectedSourceKey: review.sourceKey, expectedObservedAt: review.observedAt } };
  const added = add(before, separate);
  assert.equal(added.outcome, 'added');
  const after = beside([typed(), added.transaction], added.reviewTray);
  nothing(plan([row], after, new Date(at + 12 * MIN)), 'the added row owns the message');
  // "Not a transaction" is an answer as well.
  const dismissed = resolveReviewAlert(before.reviewTray, review.id, 'dismissed', at + 11 * MIN);
  nothing(plan([row], beside([typed()], dismissed), new Date(at + 12 * MIN)), 'dismissed');
});

test('two typed payments and two messages: each message asks about a payment of its own', () => {
  const rows = [typed(), typed({ id: 'typed-2', title: 'Shoes', accountId: 'chosen-card' })];
  const both = plan([sms(), sms({ smsTs: at + 90 * MIN, sourceEventId: 'b'.repeat(64) })], beside(rows), new Date(at + 91 * MIN));
  assert.equal(both.txCount, 0);
  assert.deepEqual(Array.from(both.walletNearMatches, near => near.walletTransactionId).sort(), ['typed', 'typed-2']);
  const first = plan([sms()], beside(rows));
  assert.equal(first.walletNearMatches[0].walletTransactionId, 'typed-2', 'the one on the card the message names');
  const second = plan([sms({ smsTs: at + 90 * MIN, sourceEventId: 'b'.repeat(64) })], beside(rows, inReview(first)), new Date(at + 91 * MIN));
  assert.equal(second.walletNearMatches[0].walletTransactionId, 'typed');
  // One typed payment and two messages: either could be it, so both are asked.
  const either = plan([sms(), sms({ smsTs: at + 90 * MIN, sourceEventId: 'b'.repeat(64) })], beside([typed()]), new Date(at + 91 * MIN));
  assert.equal(either.txCount, 0);
  assert.equal(either.walletNearMatches.length, 2);
});

test('typed under the name the bank uses: the message is that row, and the next one is not', () => {
  const same = typed({ title: 'Carrefour Moe Dxb' });
  const first = plan([sms()], beside([same]));
  nothing(first, 'joined by its name and day, as before');
  assert.deepEqual(Array.from(first.batch.updates, update => ({ ...update, absorbedSmsKeys: [...update.absorbedSmsKeys] })),
    [{ id: 'typed', absorbedSmsKeys: ['h' + 'a'.repeat(64)] }], 'only the message is remembered');
  const later = beside([applyHealPatch(same, first.batch.updates[0])]);
  nothing(plan([sms()], later), 'read again');
  assert.equal(plan([sms({ smsTs: at + 90 * MIN, sourceEventId: 'b'.repeat(64) })], later, new Date(at + 91 * MIN)).txCount, 1,
    'the second 250.00 there that evening used to disappear into the typed row');
  // In one read the row's own message answers for it, wherever it stands in the inbox.
  const other = sms({ smsTs: at + 90 * MIN, sourceEventId: 'b'.repeat(64), merchant: 'ZARA DUBAI MALL' });
  for (const rows of [[sms(), other], [other, sms()]]) {
    const read = plan(rows, beside([same]), new Date(at + 91 * MIN));
    assert.equal(read.walletNearMatches.length, 0);
    assert.deepEqual([...read.batch.transactions].map(row => row.smsKey), ['h' + 'b'.repeat(64)]);
  }
});

test('a first scan of months of messages leaves the full time to answer', () => {
  const now = at + 80 * 86_400_000;
  const result = plan([sms()], beside([typed()]), new Date(now));
  assert.equal(result.txCount, 0);
  assert.equal(result.walletNearMatches[0].review.expiresAt, now + REVIEW_ALERT_TTL_MS);
  assert.equal(admitPreparedReviewAlert(emptyAlertReviewTray(), result.walletNearMatches[0].review, now).outcome, 'admitted');
});

test('a question about a typed payment that has since been deleted or changed no longer stands in the way', () => {
  const tray = inReview(plan([sms()], beside([typed()])));
  for (const rows of [[], [typed({ amountFils: 9900 })], [typed({ date: '2026-09-20' })]]) {
    const added = add(beside(rows, tray));
    assert.equal(added.outcome, rows[0]?.date === '2026-09-20' ? 'refused' : 'added', JSON.stringify(rows));
  }
  assert.equal(recordedPaymentBinding(beside([], tray), tray.pending[0].id), null);
});

// PayPal says "You paid AED 250.00 to Zalando"; six seconds later the bank's app says "-250.00 PayPal Europe S.a.r.l. Zalando" (F16).
// Two apps, two ways to write the shop, one payment.
const told = at + 5 * MIN;
const notice = (sender, merchant, raw, smsTs, extra) => sms({ channel: 'push', sourceEventId: undefined, bankHint: undefined, card: null,
  sender, merchant, raw, smsTs, ...extra });
const paypal = extra => notice('PayPal', 'Zalando', 'PayPal You paid AED 250.00 to Zalando', told, { categoryGuess: 'shopping', ...extra });
const bankApp = extra => notice('Sparkasse', 'Europe S.a.r.l', 'Kontowecker -250.00 AED PayPal Europe S.a.r.l. Zalando', told + 6000,
  { categoryGuess: 'other', ...extra });
/** A bank app that prints neither the shop nor PayPal. */
const plainBank = extra => bankApp({ merchant: 'LUX SERVICES', raw: 'Kontowecker -250.00 AED LUX SERVICES', ...extra });
const { applyMaterializedImportBatch, materializeImportBatch } = current('ledger-import');
let made = 0;
/** One scan after another, with the rows and the questions each leaves on the phone. */
const hear = (before, ...scans) => scans.reduce((kept, rows) => {
  const result = plan(rows, kept, new Date(told + 3 * MIN));
  return applyMaterializedImportBatch({ ...kept, reviewTray: inReview(result, kept.reviewTray) },
    materializeImportBatch(result.batch, kept, prefix => `${prefix}-${++made}`));
}, before);
const shown = after => [...after.transactions].map(row => row.title).sort().concat(Array.from(after.reviewTray.pending, () => '?'));
const counts = after => [after.transactions.length, after.reviewTray.pending.length];

test('one payment told by two apps is one row with the shop\'s name, in either order and in one read', () => {
  const orders = (first, second) => [[[first], [second]], [[second], [first]], [[first, second]], [[second, first]]];
  // The bank's line opens with the wallet: "MOMO Highlands Coffee".
  const momo = notice('MoMo', 'Highlands Coffee', 'MoMo You paid AED 250.00 to Highlands Coffee', told, { categoryGuess: 'dining' });
  const vcb = notice('Vietcombank', 'MOMO Highlands Coffee', 'VCB -250.00 AED. Ref MOMO Highlands Coffee', told + 6000);
  // The bank's text knows only the payment app.
  const naver = notice('네이버페이', '스타벅스', '네이버페이 스타벅스에서 결제했어요', told, { categoryGuess: 'dining' });
  const card = sms({ merchant: '네이버페이', raw: '신한카드(4417)승인 네이버페이', smsTs: told + 90_000, categoryGuess: 'shopping' });
  for (const [title, category, first, second] of [['Highlands Coffee', 'dining', momo, vcb], ['스타벅스', 'dining', naver, card]]) {
    for (const scans of orders(first, second)) {
      const after = hear(state([]), ...scans);
      assert.deepEqual(shown(after), [title], JSON.stringify(scans.map(rows => rows.map(row => row.merchant))));
      const [row] = after.transactions;
      assert.equal(row.category, category);
      assert.equal(row.absorbedSmsKeys.length, 1, 'the other alert is remembered');
      if (second === card) assert.equal(row.accountId, 'chosen-card', 'the card the bank names');
      // Both alerts once more: still on the screen, still in the inbox.
      assert.deepEqual(shown(hear(after, [first, second])), [title]);
    }
  }
  for (const scans of [[[paypal()], [bankApp()]], [[paypal(), bankApp()]], [[bankApp(), paypal()]]]) {
    assert.deepEqual(shown(hear(state([]), ...scans)), ['Zalando']);
  }
  // A stored row keeps no message text. "Europe S.a.r.l" alone names neither PayPal nor Zalando, so the person is asked.
  assert.deepEqual(shown(hear(state([]), [bankApp()], [paypal()])), ['Europe S.a.r.l', '?']);
});

test('two apps in one minute that do not name each other: the person is asked, once', () => {
  for (const scans of [[[paypal()], [plainBank()]], [[paypal(), plainBank()]]]) {
    const before = hear(state([]), ...scans);
    assert.deepEqual(shown(before), ['Zalando', '?'], `${scans.length} scans`);
    const [row] = before.transactions;
    const [review] = before.reviewTray.pending;
    assert.equal(review.attentionReason, 'possible-same-payment');
    assert.deepEqual(shown(hear(before, [plainBank()])), ['Zalando', '?'], 'the same notice again');
    // Add warns and names the row, also after the bank's text took that row over.
    const texted = { ...before, transactions: [{ ...row, viaPush: undefined, noticeApp: undefined, smsKey: `ha77t${told + 9000}`, ts: told + 9000 }] };
    for (const now of [before, texted]) {
      assert.deepEqual({ reason: add(now).reason, row: add(now).transactionId }, { reason: 'possible-duplicate', row: row.id });
      assert.deepEqual({ ...recordedPaymentBinding(now, review.id) }, { id: row.id, absorbedSmsKey: `s${told + 6000}-25000` });
    }
    const separate = { separatePurchase: { confirmed: true, expectedSourceKey: review.sourceKey, expectedObservedAt: review.observedAt } };
    const added = add(before, separate);
    assert.equal(added.outcome, 'added');
    const two = { ...before, transactions: [added.transaction, row], reviewTray: added.reviewTray };
    assert.equal(hear(two, [plainBank()]).transactions.length, 2, 'the added row owns its notice');
    // "Already recorded": the row is as it was and knows the notice, and the bank's text about it.
    const recorded = { ...before, reviewTray: emptyAlertReviewTray(), transactions: [applyHealPatch(row,
      { id: row.id, absorbedSmsKeys: [recordedPaymentBinding(before, review.id).absorbedSmsKey] })] };
    const text = merchant => sms({ merchant, smsTs: told + 100_000, sourceEventId: 'a9' });
    assert.deepEqual(counts(hear(recorded, [plainBank()], [text('Card payment')], [text('Card payment')])), [1, 0]);
    // The row does not know what the bank's notice called the shop, so another name may be another payment.
    assert.deepEqual(shown(hear(recorded, [plainBank()], [text('SERVICES SARL LUX')], [text('SERVICES SARL LUX')])), ['Zalando', '?']);
  }
});

test('two apps and two payments of one price: nothing is joined that could be real twice', () => {
  const shop = (sender, merchant, seconds, extra) => notice(sender, merchant, `${sender} You paid AED 250.00 to ${merchant}`, told + seconds * 1000, extra);
  const both = (first, second) => {
    const once = shown(hear(state([]), [first, second]));
    assert.deepEqual(shown(hear(state([]), [first], [second])), once, 'one scan or two');
    return once;
  };
  assert.deepEqual(both(shop('Monzo', 'Boots', 0), shop('Monzo', 'Greggs', 10)), ['Boots', 'Greggs'], 'one app never tells of a payment twice');
  assert.deepEqual(both(paypal(), bankApp({ smsTs: told + MIN })), ['Zalando'], 'a minute is the limit');
  assert.deepEqual(both(paypal(), bankApp({ smsTs: told + MIN + 1 })), ['Europe S.a.r.l', 'Zalando']);
  assert.deepEqual(both(paypal(), plainBank({ smsTs: told + MIN + 1 })), ['LUX SERVICES', 'Zalando']);
  assert.deepEqual(both(paypal(), bankApp({ amountFils: 25100 })), ['Europe S.a.r.l', 'Zalando'], 'another amount');
  assert.deepEqual(both(paypal(), bankApp({ type: 'income', categoryGuess: 'business' })), ['Europe S.a.r.l', 'Zalando'], 'money in');
  // Topped up from the bank, and sent on at once: two movements of one amount. The bank names the app, not who was paid.
  assert.deepEqual(both(shop('Monzo', 'Revolut', 0), shop('Revolut', 'Mary Roe', 20, { transferHint: true })), ['Revolut', '?']);
  // Two cards at one till.
  const digits = last4 => ({ card: { kind: 'credit', last4 }, bankHint: 'ADIB' });
  assert.deepEqual(both(shop('Curve', 'Tesco', 0, digits('4417')), shop('Monzo', 'Tesco Express', 5, digits('5528'))), ['Tesco', '?']);
  // "with Apple Pay" does not name the shop Apple.
  assert.deepEqual(both(shop('Monzo', 'Apple', 0), notice('Curve', 'Boots', 'Curve AED 250.00 at Boots with Apple Pay', told + 5000)), ['Apple', '?']);
  // Two orders of one price through PayPal, and the bank's app about each: every notice finds its own.
  const otto = paypal({ merchant: 'Otto', raw: 'PayPal You paid AED 250.00 to Otto', smsTs: told + 20_000 });
  const ottoBank = bankApp({ raw: 'Kontowecker -250.00 AED PayPal Europe S.a.r.l. Otto', smsTs: told + 27_000 });
  for (const scans of [[[paypal()], [bankApp()], [otto], [ottoBank]], [[paypal(), otto], [ottoBank, bankApp()]], [[paypal(), otto, bankApp(), ottoBank]]]) {
    // Both of the bank's notices once more, still on the screen: nothing is added, and each row knows its own.
    const after = hear(state([]), ...scans);
    assert.deepEqual(shown(after), ['Otto', 'Zalando'], `${scans.length} scans`);
    const again = hear(after, [bankApp()], [ottoBank]);
    assert.deepEqual(shown(again), ['Otto', 'Zalando'], `${scans.length} scans, and the notices again`);
    assert.deepEqual([...again.transactions].map(row => [row.title, [...row.absorbedSmsKeys].join()]).sort(),
      [['Otto', `s${told + 27_000}-25000`], ['Zalando', `s${told + 6000}-25000`]]);
  }
});

test('the bank\'s text beside another app\'s notice: two minutes when one names the other, otherwise asked within the minute', () => {
  const text = extra => sms({ merchant: 'EUROPE SARL LUX', raw: 'Card 4417: AED 250.00 at PAYPAL EUROPE SARL LUX', smsTs: told + 9000, sourceEventId: 'a7', ...extra });
  const mute = extra => text({ merchant: 'LUX SERVICES', raw: 'Card 4417: AED 250.00 at LUX SERVICES', ...extra });
  assert.deepEqual(shown(hear(state([]), [paypal()], [text({ smsTs: told + 2 * MIN })])), ['Zalando']);
  assert.deepEqual(shown(hear(state([]), [paypal()], [text({ smsTs: told + 2 * MIN + 1 })])), ['EUROPE SARL LUX', 'Zalando']);
  assert.deepEqual(shown(hear(state([]), [paypal()], [mute()])), ['Zalando', '?']);
  assert.deepEqual(shown(hear(state([]), [mute()], [paypal()])), ['LUX SERVICES', '?']);
  assert.deepEqual(shown(hear(state([]), [paypal()], [mute({ smsTs: told + MIN + 1 })])), ['LUX SERVICES', 'Zalando']);
  // A bank signs its own texts, and speaks of its own card. That names neither the app nor the shop of another payment.
  const greggs = notice('Barclays', 'Greggs', 'Barclays AED 250.00 at Greggs', told);
  const signed = extra => text({ merchant: 'Boots', raw: 'Barclays: AED 250.00 spent at Boots', ...extra });
  assert.deepEqual(shown(hear(state([]), [greggs], [signed()])), ['Greggs', '?']);
  assert.deepEqual(shown(hear(state([]), [greggs], [signed({ smsTs: told + 90_000 })])), ['Boots', 'Greggs']);
  const topUp = notice('Barclays', 'Monzo', 'Barclays AED 250.00 to Monzo', told);
  const spent = text({ merchant: 'Tesco', raw: 'Your Monzo card was used for AED 250.00 at Tesco', smsTs: told + 90_000 });
  assert.deepEqual(shown(hear(state([]), [topUp], [spent])), ['Monzo', 'Tesco']);
  // Two texts are two payments. The row has had its own.
  const second = mute({ smsTs: told + 40_000, sourceEventId: 'a8' });
  assert.deepEqual(shown(hear(state([]), [paypal()], [text()], [second])), ['LUX SERVICES', 'Zalando']);
  // The app's notice, the bank's notice and the bank's text: one payment, on the card the text names.
  const all = hear(state([]), [paypal()], [bankApp()], [mute({ merchant: 'Card payment', smsTs: told + 100_000 })]);
  assert.deepEqual(counts(all), [1, 0]);
  assert.equal(all.transactions[0].accountId, 'chosen-card');
  // A UAE bank's own app beside its own text is compared by the shop's name alone, as ever.
  const own = notice('EmiratesNBD', 'NOON', 'AED 250.00 spent at NOON', told + 3000);
  assert.deepEqual(shown(hear(state([]), [text({ merchant: 'Noon.com', raw: 'AED 250.00 at Noon.com', bankHint: 'Emirates NBD', card: null })], [own])), ['NOON', 'Noon.com']);
  // And two such banks are two payments.
  assert.deepEqual(shown(hear(state([]), [own], [notice('HSBC', 'Carrefour', 'AED 250.00 at Carrefour', told + 9000)])), ['Carrefour', 'NOON']);
});

test('an iPhone names no app: the bank a notice speaks of is the app, and an unknown one is asked about', () => {
  // local-message-record.ts books only a notice that names a bank it knows, and drops its sender and its text.
  const phone = (bankHint, merchant, seconds, extra) => notice(undefined, merchant, undefined, told + seconds * 1000, { bankHint, ...extra });
  const card = last4 => ({ card: { kind: 'credit', last4 } });
  const first = phone('ADIB', 'Carrefour', 0, card('4417'));
  assert.equal(hear(state([]), [first]).transactions[0].noticeApp, 'ADIB');
  for (const second of [phone('ADIB', 'Costa Coffee', 1, card('4417')), phone('ADIB', 'Carrefour', 1, card('5528')), phone('HSBC', 'Greggs', 1)]) {
    assert.deepEqual(shown(hear(state([]), [first], [second])).length, 2, second.merchant);
    assert.equal(shown(hear(state([]), [first], [second])).includes('?'), false, second.merchant);
  }
  // A row saved before the app was kept.
  const [{ noticeApp, ...old }] = hear(state([]), [paypal()]).transactions;
  assert.deepEqual(shown(hear(state([old]), [bankApp()])), ['Zalando', '?']);
  assert.deepEqual(shown(hear(state([old]), [sms({ smsTs: told + 9000, merchant: 'LUX SERVICES' })])), ['LUX SERVICES', 'Zalando'], 'beside a text as before');
});

test('a payment the person has edited keeps every word and only remembers the other app\'s notice', () => {
  const [row] = hear(state([]), [paypal()]).transactions;
  assert.equal(row.noticeApp, 'PayPal');
  const mine = { ...row, title: 'Shoes', category: 'gifts', userEdited: true, titleEdited: true };
  const [{ absorbedSmsKeys, ...kept }] = hear(state([mine]), [bankApp({ card: { kind: 'credit', last4: '4417' }, bankHint: 'ADIB' })]).transactions;
  assert.deepEqual(kept, { ...mine, noticeApp: 'PayPal · Sparkasse' });
  assert.deepEqual([...absorbedSmsKeys], [`s${told + 6000}-25000`]);
  // 275.00 with the tip: the bank's notice and its text still say 250.00.
  const tipped = { ...row, amountFils: 27_500, announcedFils: 25_000, userEdited: true };
  const after = hear(state([tipped]), [bankApp()], [sms({ merchant: 'Card payment', smsTs: told + 100_000, sourceEventId: 'a9' })]);
  assert.deepEqual([after.transactions[0].amountFils, ...shown(after)], [27_500, 'Zalando']);
});

test('a payment that PayPal and the bank\'s app told of takes the bank\'s text, and no other payment of that amount', () => {
  const card = last4 => ({ card: { kind: 'credit', last4 }, bankHint: 'ADIB' });
  const before = hear(state([]), [paypal()], [bankApp(card('4417'))]);
  assert.deepEqual(shown(before), ['Zalando']);
  assert.equal(before.transactions[0].captureInstrument.last4, '4417');
  const text = (merchant, seconds, extra) => sms({ merchant, raw: `Card: AED 250.00 at ${merchant}`, smsTs: told + seconds * 1000, sourceEventId: 'a9', ...card('4417'), ...extra });
  for (const seconds of [20, 100]) {
    const later = `${seconds} seconds later`;
    for (const shop of ['Card payment', 'Zalando', 'PAYPAL EUROPE SARL LUX']) {
      assert.deepEqual(counts(hear(before, [text(shop, seconds)], [text(shop, seconds)])), [1, 0], `${shop}, ${later}`);
    }
    // "Boots" for the same price on the same card: the bank's other name for it, or a payment nobody has told of yet.
    const asked = hear(before, [text('Boots', seconds)], [text('Boots', seconds)]);
    assert.deepEqual(shown(asked), ['Zalando', '?'], later);
    assert.equal(asked.reviewTray.pending[0].walletTransactionId, asked.transactions[0].id);
    // Then the bank's own text comes: it is the row's, and the question stays.
    assert.deepEqual(shown(hear(before, [text('Boots', seconds)], [text('Zalando', seconds + 5, { sourceEventId: 'aa' })])), ['Zalando', '?'], later);
  }
  // Two texts in one read are two payments, whether or not they name a shop.
  for (const [first, second] of [['Card payment', 'Card payment'], ['Card payment', 'PAYPAL EUROPE SARL LUX'], ['Zalando', 'Zalando']]) {
    const both = [text(first, 20), text(second, 60, { sourceEventId: 'aa' })];
    assert.deepEqual(counts(hear(before, both, both)), [2, 0], `${first}, then ${second}`);
  }
  // Another card is another payment. One that went through PayPal is asked about.
  assert.deepEqual(shown(hear(before, [text('Boots', 100, card('5528'))])), ['Boots', 'Zalando']);
  for (const seconds of [20, 100]) assert.deepEqual(shown(hear(before, [text('PAYPAL EUROPE SARL LUX', seconds, card('5528'))])), ['Zalando', '?']);
  // Three minutes after the bank's notice nothing waits for its text any more.
  assert.deepEqual(shown(hear(before, [text('Boots', 187)])), ['Boots', 'Zalando']);
});

test('a payment added as a separate one stays one: after a restart, and when the next message comes', () => {
  const bank = sms({ merchant: 'LUX SERVICES', raw: 'Card 4417: AED 250.00 at LUX SERVICES', smsTs: told, sourceEventId: 'a7' });
  const shoes = paypal({ smsTs: told + 30_000 });
  const before = hear(state([]), [bank], [shoes]);
  assert.deepEqual(shown(before), ['LUX SERVICES', '?']);
  const [review] = before.reviewTray.pending;
  const separate = { separatePurchase: { confirmed: true, expectedSourceKey: review.sourceKey, expectedObservedAt: review.observedAt } };
  for (const title of ['Zalando', 'Shoes for Sam']) {
    const added = add(before, { ...separate, title });
    assert.equal(added.transaction.separatePayment, true);
    const two = { ...before, transactions: [added.transaction, ...before.transactions], reviewTray: added.reviewTray };
    assert.equal(reconcileCaptureDuplicates([...two.transactions]).length, 2, `${title}: the next launch`);
    const next = hear(two, [sms({ amountFils: 900, merchant: 'BOOTS', smsTs: told + 2 * MIN, sourceEventId: 'a8' })]);
    assert.equal(next.transactions.length, 3, `${title}: the next message`);
    assert.equal(hear(next, [shoes], [bank]).transactions.length, 3, `${title}: both alerts again`);
  }
});

test('Add on any other question warns when an app told of that amount in the same minute', () => {
  const before = hear(state([]), [paypal()], [plainBank()]);
  const { attentionReason, walletTransactionId, ...plain } = before.reviewTray.pending[0];
  const asked = { ...before, reviewTray: { ...before.reviewTray, pending: [plain] } };
  const [row] = before.transactions;
  const text = extra => ({ ...row, viaPush: undefined, noticeApp: undefined, smsKey: 'h' + 'c'.repeat(64), ts: told + 6000 + 2 * MIN, ...extra });
  // The bank's text lags the notice by up to two minutes, and a tap that prints no card is a question of its own.
  for (const [name, patch] of Object.entries({ 'the same minute': {}, 'the text, two minutes later': text(), 'a phone wallet\'s tap': { walletTap: true } })) {
    const answer = add({ ...asked, transactions: [{ ...row, ...patch }] });
    assert.deepEqual({ reason: answer.reason, row: answer.transactionId }, { reason: 'possible-duplicate', row: row.id }, name);
  }
  for (const [name, patch] of Object.entries({ 'a minute later': { ts: told + 6000 + MIN + 1 }, 'the text, later than that': text({ ts: told + 6001 + 2 * MIN }),
    'another amount': { amountFils: 100 } })) {
    assert.equal(add({ ...asked, transactions: [{ ...row, ...patch }] }).outcome, 'added', name);
  }
});
