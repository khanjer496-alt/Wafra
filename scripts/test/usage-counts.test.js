/**
 * Anonymous usage counts (src/lib/usage-counts.ts).
 *
 *  1. What is counted: auto-added rows (and those marked "Checking"), proofs
 *     and "Looks right" that confirm a marked row later, Review admissions,
 *     ignored not-a-transaction alerts, and an auto-added row the person
 *     undid, deleted or corrected (once per row), per path and market.
 *  2. The report never contains message text, amounts, merchants, senders,
 *     account, card, row or device identifiers: only the closed vocabulary.
 *  3. Nothing is recorded with the switch off or in Private Mode; the report
 *     goes to Pulse's app-counts endpoint, and an empty URL sends nothing.
 *  4. Ledger counts: only finished days are sent, at most one attempt a day, a random
 *     id per day that a retry reuses, and nothing older than a week.
 *  5. Activity: the day's opens, onboarding steps, entries, statements and
 *     budgets, from a closed list of whole numbers with no market or path.
 *  6. Wiring: every capture path counts through the same ledger wrapper, the
 *     switch and its copy exist in English and Arabic, and counts never
 *     travel in a backup.
 */
const fs = require('fs');
const path = require('path');

let pass = 0;
let fail = 0;
function ok(name, condition, detail = '') {
  if (condition) { pass += 1; console.log(`✓ ${name}`); }
  else { fail += 1; console.log(`✗ ${name}${detail ? ` — ${detail}` : ''}`); }
}

const BUILD = path.join(__dirname, 'build');
const req = (name) => require(path.join(BUILD, name));
const ROOT = path.join(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const markets = req('markets');
markets.setLedgerCurrency(null);
markets.setActiveMarket('AE');
const usage = req('usage-counts');
const { parseSms } = req('sms-parser');
const { buildImportPlan } = req('import-plan');
const { materializeImportBatch, applyMaterializedImportBatch } = req('ledger-import');

// 28 Nov 2026, local noon; "today" for the report is the 29th.
const DAY1 = new Date(2026, 10, 28, 12, 0, 0).getTime();
const NEXT_DAY = new Date(2026, 10, 29, 9, 0, 0).getTime();

const MERCHANT = 'TEST FRIED CHICKEN';
const SENDER = 'ADCBAlert';
const TEXT = `Credit Card XX7301 was used for AED290.00 on 25/09/2026 17:38:39 at ${MERCHANT}, Dubai-AE. Available limit AED41000.50`;
const TEXT2 = 'Credit Card XX7301 was used for AED17.25 on 25/09/2026 18:02:11 at SECRET BAKERY, Dubai-AE. Available limit AED40983.25';

const EMPTY = {
  hydrated: true, privateMode: false, captureOptOut: false,
  accounts: [], transactions: [], budgets: [], bills: [], goals: [], cardDues: [],
  accountHints: {}, merchantOverrides: {}, billAliases: {}, knownBanks: [],
  lastScanTs: 0, parserVersion: 0, marketId: 'AE', country: 'AE',
  reviewTray: { schemaVersion: 1, pending: [], tombstones: [] },
};

const scanned = (text, smsTs, extra = {}) => ({ ...parseSms(text, SENDER), raw: text, sender: SENDER, smsTs, channel: 'inbox', ...extra });

/** An in-memory capture ledger: the shipping materialize/apply pair, as the store and the disk adapter use it. */
function memoryLedger(initial) {
  const holder = { current: initial };
  let n = 0;
  return {
    holder,
    adapter: {
      getState: () => holder.current,
      importBatch: (input) => {
        const batch = materializeImportBatch(input, holder.current, (prefix) => `${prefix}-${++n}`);
        holder.current = applyMaterializedImportBatch(holder.current, batch);
        return { ids: batch.transactions.map((row) => row.id), durable: Promise.resolve() };
      },
      ensureDurable: async () => {},
      stageReviewAlerts: (items) => {
        const tray = holder.current.reviewTray;
        const fresh = items.filter((item) => !tray.pending.some((known) => known.id === item.id));
        holder.current = { ...holder.current, reviewTray: { ...tray, pending: [...tray.pending, ...fresh] } };
        return { admitted: fresh.length, durable: Promise.resolve() };
      },
    },
  };
}
const record = (holder) => (delta) => {
  holder.current = { ...holder.current, usageCounts: usage.applyUsageDelta(holder.current.usageCounts, delta) };
};

const reviewItem = (id, channel = 'inbox') => ({
  id: `android_message_review_id_${id}`, sourceKey: `android_message_review_source_${id}`, observedAt: DAY1,
  expiresAt: DAY1 + 86_400_000, channel, sender: SENDER, body: `Your card was charged AED 99.00 at ${MERCHANT}`,
});

// ── 1. what is counted ─────────────────────────────────────────────────
{
  const { holder, adapter } = memoryLedger({ ...EMPTY });
  const ledger = usage.countingCaptureLedger(adapter, usage.androidUsagePath, record(holder), () => DAY1);
  const plan = buildImportPlan([scanned(TEXT, DAY1 - 60_000), scanned(TEXT2, DAY1 - 30_000, { channel: 'push', viaPush: true })],
    holder.current, DAY1, new Date(DAY1));
  ok('the fixture plan posts two rows', plan.batch.transactions.length === 2, String(plan.batch.transactions.length));
  // One row arrives marked "Checking" (ADD_FIRST_CHECK_AFTER), the other plain.
  const input = { ...plan.batch, transactions: plan.batch.transactions.map((row, index) => index === 1
    ? { ...row, viaPush: true, bestEffort: { v: 1, format: 'checking:purchase:debit', market: 'AE' } } : row) };
  const receipt = ledger.importBatch(input);
  const day = usage.usageDay(DAY1);
  const buckets = holder.current.usageCounts.days[day];
  ok('a plain SMS row counts as auto-added on android-sms', buckets['android-sms|AE']?.autoAdded === 1, JSON.stringify(buckets));
  ok('a Checking notification row counts as auto-added and Checking', buckets['android-notification|AE']?.autoAdded === 1 &&
    buckets['android-notification|AE']?.autoAddedChecking === 1, JSON.stringify(buckets));
  ok('the counts land in the same write as the rows', holder.current.transactions.length === 2);
  const marked = receipt.ids[1];
  ok('the auto-added rows are remembered on the phone with their path', holder.current.usageCounts.rows[marked]?.p === 'android-notification' &&
    holder.current.usageCounts.rows[marked]?.c === 1);

  // A later proof confirms the Checking row.
  ledger.importBatch({ ...plan.batch, transactions: [], newAccounts: [], newHints: {}, newDues: [], snapshots: {}, bankNames: {},
    updates: [{ id: marked, clearBestEffort: true }] });
  ok('a proof that clears the mark counts as confirmed later',
    holder.current.usageCounts.days[day]['android-notification|AE']?.confirmedLater === 1);

  // Review admissions: only items the tray did not already hold.
  ledger.stageReviewAlerts([reviewItem('a1t1'), reviewItem('a2t2', 'push')]);
  ledger.stageReviewAlerts([reviewItem('a1t1')]);
  const after = holder.current.usageCounts.days[day];
  ok('Review admissions count once per item and path', after['android-sms|AE'].review === 1 && after['android-notification|AE'].review === 1,
    JSON.stringify(after));

  ledger.noteDeclined([{ channel: 'inbox', smsTs: DAY1, sender: SENDER }, { channel: 'push', smsTs: DAY1 }]);
  ok('not-a-transaction alerts count as ignored', holder.current.usageCounts.days[day]['android-sms|AE'].ignored === 1 &&
    holder.current.usageCounts.days[day]['android-notification|AE'].ignored === 1);

  // The person: a correction counts once per row; "Looks right" only for a still-marked row.
  const plain = receipt.ids[0];
  let store = usage.personUsage(holder.current.usageCounts, [{ id: plain }], 'correctedOrDeleted', DAY1);
  store = usage.personUsage(store, [{ id: plain }], 'correctedOrDeleted', DAY1);
  ok('a corrected or deleted auto-added row counts once', store.days[day]['android-sms|AE'].correctedOrDeleted === 1);
  store = usage.personUsage(store, [{ id: marked }], 'confirmedLater', DAY1);
  ok('"Looks right" on a row a proof already confirmed is not counted twice', store.days[day]['android-notification|AE'].confirmedLater === 1);
  const replayed = usage.applyUsageDelta(store, { day, events: [], settledRows: [marked] });
  ok('a proof arriving after "Looks right" is not counted again', replayed.days[day]['android-notification|AE'].confirmedLater === 1);
  store = usage.personUsage(store, [{ id: 'tx-manual-1' }], 'correctedOrDeleted', DAY1);
  ok('a row this phone did not auto-add is never counted', store.days[day]['android-sms|AE'].correctedOrDeleted === 1);
  holder.current = { ...holder.current, usageCounts: store };

  // A pasted or statement row is not a bank alert capture.
  const before = JSON.stringify(holder.current.usageCounts.days);
  ledger.importBatch({ ...plan.batch, transactions: plan.batch.transactions.map((row) => ({ ...row, captureSource: 'pdf' })) });
  ok('statement rows are not counted', JSON.stringify(holder.current.usageCounts.days) === before);

  // ── 2. the report carries only the closed vocabulary ─────────────────
  const batches = { [day]: 'a'.repeat(32) };
  const stamped = usage.stampUsageAttempt(holder.current.usageCounts, NEXT_DAY, batches);
  const report = usage.buildUsageReport(stamped, usage.dueUsageDays(stamped, NEXT_DAY), 'android', '1.0.2');
  const json = JSON.stringify(report);
  ok('a report is built for the finished day', report && report.days.length === 1 && report.days[0].day === day, json);
  const forbidden = [MERCHANT, 'SECRET BAKERY', SENDER, 'ADCB', '7301', '290', '29000', '17.25', '1725', '41000', 'Dubai',
    ...holder.current.transactions.flatMap((row) => [row.id, row.accountId, row.smsKey, row.title].filter(Boolean)),
    ...Object.keys(holder.current.usageCounts.rows)];
  const leaked = forbidden.filter((needle) => json.includes(String(needle)));
  ok('the report contains no content, amounts, senders or identifiers', leaked.length === 0, leaked.join(', '));
  const rowKeys = new Set(report.days.flatMap((entry) => entry.rows.flatMap((row) => Object.keys(row))));
  const allowed = new Set(['market', 'path', ...usage.USAGE_METRICS]);
  ok('each bucket has only market, path and the six counts', [...rowKeys].every((key) => allowed.has(key)), [...rowKeys].join(','));
  ok('the top level has only v, site, platform, version and days',
    Object.keys(report).sort().join(',') === 'days,platform,site,v,version' &&
    report.days.every((entry) => Object.keys(entry).sort().join(',') === 'batch,day,rows'));
  ok('the device-only row memo never leaves the phone', !json.includes('"rows":{') && !json.includes('"c":1'));
  ok('the report is the exact output of the validator', JSON.stringify(usage.validateUsageReport(report)) === json);
}

// ── 2b. the validator rebuilds rather than forwards ────────────────────
{
  const day = { day: '2026-11-28', batch: 'b'.repeat(32), rows: [{ market: 'AE', path: 'ios-live', autoAdded: 3, review: 1,
    merchant: MERCHANT, amount: 29000, sender: SENDER, deviceId: 'abc' }] };
  const report = usage.validateUsageReport({ v: 1, site: 'wafra', platform: 'ios', version: '1.0.2', days: [day],
    installId: 'stable-1', userId: 'u1' });
  const json = JSON.stringify(report);
  ok('extra fields anywhere are dropped by the validator', report && !/merchant|amount|sender|deviceId|installId|userId|FRIED|stable-1/.test(json), json);
  ok('a market that is not two letters is refused',
    usage.validateUsageReport({ v: 1, site: 'wafra', platform: 'ios', version: '1.0.2',
      days: [{ ...day, rows: [{ market: 'Dubai Mall', path: 'ios-live', autoAdded: 1 }] }] }) === null);
  ok('a path of the other platform is refused',
    usage.validateUsageReport({ v: 1, site: 'wafra', platform: 'android', version: '1.0.2', days: [day] }) === null);
  ok('a fractional or negative count is refused',
    usage.validateUsageReport({ v: 1, site: 'wafra', platform: 'ios', version: '1.0.2',
      days: [{ ...day, rows: [{ market: 'AE', path: 'ios-live', autoAdded: 1.5 }] }] }) === null &&
    usage.validateUsageReport({ v: 1, site: 'wafra', platform: 'ios', version: '1.0.2',
      days: [{ ...day, rows: [{ market: 'AE', path: 'ios-live', autoAdded: -1 }] }] }) === null);
  ok('a batch id must be 32 random hex', usage.validateUsageReport({ v: 1, site: 'wafra', platform: 'ios', version: '1.0.2',
    days: [{ ...day, batch: 'install-1234' }] }) === null);
  ok('markets are normalised to two letters or ZZ', usage.usageMarket('ae') === 'AE' && usage.usageMarket('United Arab Emirates') === 'ZZ' &&
    usage.usageMarketOf({ bestEffort: { market: 'in' } }, { marketId: 'ZZ', country: 'GB' }) === 'IN' &&
    usage.usageMarketOf(null, { marketId: 'ZZ', country: 'GB' }) === 'GB' && usage.usageMarketOf(null, { marketId: 'SA', country: 'GB' }) === 'SA');
}

// ── 3. switch and Private Mode ─────────────────────────────────────────
{
  for (const [name, patch] of [['Private Mode', { privateMode: true }], ['the switch off', { shareUsageCounts: false }]]) {
    const { holder, adapter } = memoryLedger({ ...EMPTY, ...patch });
    const ledger = usage.countingCaptureLedger(adapter, usage.androidUsagePath, record(holder), () => DAY1);
    const plan = buildImportPlan([scanned(TEXT, DAY1 - 60_000)], holder.current, DAY1, new Date(DAY1));
    ledger.importBatch(plan.batch);
    ledger.stageReviewAlerts([reviewItem('a9t9')]);
    ledger.noteDeclined([{ channel: 'inbox', smsTs: DAY1 }]);
    ok(`nothing is recorded with ${name}`, Object.keys(holder.current.usageCounts?.days ?? {}).length === 0 &&
      holder.current.transactions.length === 1);
  }
  ok('counting is allowed only when hydrated, outside Private Mode and with the switch on (default)',
    usage.usageCountsAllowed({ hydrated: true, privateMode: false }) &&
    !usage.usageCountsAllowed({ hydrated: true, privateMode: true }) &&
    !usage.usageCountsAllowed({ hydrated: true, privateMode: false, shareUsageCounts: false }) &&
    !usage.usageCountsAllowed({ hydrated: false, privateMode: false }));
  // One wrapper per inner ledger and path, so the shared iPhone coordinator stays shared.
  const shared = memoryLedger({ ...EMPTY });
  const sink = record(shared.holder);
  const a = usage.countingCaptureLedger({ ...shared.adapter }, usage.iosLiveUsagePath, sink);
  const b = usage.countingCaptureLedger({ ...shared.adapter }, usage.iosLiveUsagePath, sink);
  ok('wrapping the same ledger methods twice returns the same ledger', a === b && a.importBatch === b.importBatch &&
    a.stageReviewAlerts === b.stageReviewAlerts);
  ok('another path gets its own ledger', usage.countingCaptureLedger({ ...shared.adapter }, usage.iosHistoryUsagePath, sink) !== a);
  // A counting failure never stops a capture.
  const { holder, adapter } = memoryLedger({ ...EMPTY });
  const ledger = usage.countingCaptureLedger(adapter, () => { throw new Error('boom'); }, record(holder), () => DAY1);
  const plan = buildImportPlan([scanned(TEXT, DAY1 - 60_000)], holder.current, DAY1, new Date(DAY1));
  let threw = false;
  try { ledger.importBatch(plan.batch); ledger.noteDeclined([{ channel: 'inbox' }]); } catch { threw = true; }
  ok('a counting failure never stops the capture', !threw && holder.current.transactions.length === 1);
}

// ── 3b. where the report goes; an empty URL sends nothing ──────────────
(async () => {
  ok('USAGE_COUNTS_URL is Pulse\'s app-counts endpoint, over HTTPS', usage.USAGE_COUNTS_URL === 'https://pulse.nasidaapps.com/app-counts');
  const report = usage.validateUsageReport({ v: 1, site: 'wafra', platform: 'ios', version: '1.0.2',
    days: [{ day: '2026-11-28', batch: 'c'.repeat(32), rows: [{ market: 'AE', path: 'ios-history', ignored: 2 }] }] });
  let calls = 0;
  const empty = await usage.sendUsageReport('', report, { fetch: async () => { calls += 1; return { ok: true, status: 202 }; } });
  ok('an empty URL makes no request', empty === 'failed' && calls === 0);
  let seen = null;
  const sent = await usage.sendUsageReport(usage.USAGE_COUNTS_URL, report, {
    fetch: async (url, init) => { seen = { url, init }; return { ok: true, status: 202 }; } });
  ok('the report is posted to that URL as is: the validated report only, without credentials', sent === 'sent' &&
    seen.url === 'https://pulse.nasidaapps.com/app-counts' &&
    seen.init.method === 'POST' && seen.init.credentials === 'omit' && seen.init.body === JSON.stringify(report) &&
    Object.keys(seen.init.headers).join(',') === 'content-type');
  ok('a malformed-payload refusal drops the days; a server error keeps them',
    await usage.sendUsageReport('https://pulse.example', report, { fetch: async () => ({ ok: false, status: 400 }) }) === 'rejected' &&
    await usage.sendUsageReport('https://pulse.example', report, { fetch: async () => ({ ok: false, status: 503 }) }) === 'failed' &&
    await usage.sendUsageReport('https://pulse.example', report, { fetch: async () => { throw new Error('offline'); } }) === 'failed');

  // ── 4. days ──────────────────────────────────────────────────────────
  let store = usage.applyUsageDelta(undefined, { day: usage.usageDay(DAY1), events: [{ path: 'ios-live', market: 'AE', metric: 'review' }] });
  store = usage.applyUsageDelta(store, { day: usage.usageDay(NEXT_DAY), events: [{ path: 'ios-live', market: 'AE', metric: 'review' }] });
  ok('today is never sent, only finished days', usage.dueUsageDays(store, NEXT_DAY).join() === usage.usageDay(DAY1));
  ok('an attempt is due once there is a finished day', usage.usageCountsDue(store, NEXT_DAY));
  const stamped = usage.stampUsageAttempt(store, NEXT_DAY, { [usage.usageDay(DAY1)]: 'd'.repeat(32) });
  ok('at most one attempt a day', !usage.usageCountsDue(stamped, NEXT_DAY + 3_600_000) && usage.usageCountsDue(stamped, NEXT_DAY + 86_400_000));
  const retried = usage.stampUsageAttempt(stamped, NEXT_DAY + 86_400_000, { [usage.usageDay(DAY1)]: 'e'.repeat(32) });
  ok('a retry keeps the day\'s first random id', retried.batches[usage.usageDay(DAY1)] === 'd'.repeat(32));
  const dropped = usage.dropUsageDays(retried, [usage.usageDay(DAY1)]);
  ok('a sent day is dropped with its id', !dropped.days[usage.usageDay(DAY1)] && !dropped.batches[usage.usageDay(DAY1)] &&
    !!dropped.days[usage.usageDay(NEXT_DAY)]);
  const old = usage.applyUsageDelta(undefined, { day: '2026-10-01', events: [{ path: 'ios-live', market: 'AE', metric: 'review' }] });
  ok('a day older than a week is never sent', usage.dueUsageDays(old, NEXT_DAY).length === 0);
  const normalized = usage.normalizeUsageCountsStore({ v: 1, days: { 'bad': {}, '2026-11-28': { 'ios-live|AE': { review: 2, merchant: 5 },
    'ios-live|Dubai': { review: 1 }, 'x|AE': { review: 1 } } }, rows: { 'tx-1': { p: 'ios-live', m: 'AE', d: '2026-11-28', title: MERCHANT } },
    batches: { '2026-11-28': 'not-hex' }, lastAttemptAt: 'yesterday' });
  ok('a persisted store is re-validated field by field', JSON.stringify(normalized) === JSON.stringify({ v: 1,
    days: { '2026-11-28': { 'ios-live|AE': { review: 2 } } }, activity: {}, rows: { 'tx-1': { p: 'ios-live', m: 'AE', d: '2026-11-28' } },
    batches: {}, lastAttemptAt: null }), JSON.stringify(normalized));
  ok('garbage becomes the empty store', JSON.stringify(usage.normalizeUsageCountsStore('x')) === JSON.stringify(usage.emptyUsageCountsStore()));

  // ── 5. wiring ────────────────────────────────────────────────────────
  const storeSrc = read('src/lib/store.tsx');
  const i18n = read('src/lib/i18n.ts');
  const settings = read('src/app/settings.tsx');
  ok('the switch reads "Share anonymous usage counts" and is on by default',
    /usageCountsSettingTitle: \{\s*en: 'Share anonymous usage counts',\s*ar: '[^']+'/.test(i18n) &&
    /usageCountsSettingBody: \{\s*en: '[^']+',\s*ar: '[^']+'/.test(i18n) &&
    settings.includes("t('usageCountsSettingTitle')") && settings.includes('state.shareUsageCounts !== false'));
  ok('counts and their row ids never travel in a backup', /usageCounts: _usageCounts/.test(storeSrc) &&
    /\.\.\.incoming,[\s\S]{0,200}usageCounts: emptyUsageCountsStore\(\), formatLibrary:/.test(storeSrc) &&
    /usageCounts: current\.usageCounts,/.test(storeSrc));
  ok('turning the switch off drops unsent counts', /case 'setShareUsageCounts':[\s\S]{0,430}usageCounts: clearedUsageCounts\(state\.usageCounts\)/.test(storeSrc));
  ok('the person\'s undo, delete, correction and "Looks right" are counted in the reducer',
    (storeSrc.match(/personUsage\(state\.usageCounts/g) ?? []).length === 5);
  ok('every capture path counts through the same ledger wrapper',
    read('src/hooks/use-auto-import.ts').includes("countingCaptureLedger({") &&
    read('src/hooks/use-auto-import.ts').includes('androidUsagePath : iosLiveUsagePath') &&
    read('src/lib/android-live-background.ts').includes('countingCaptureLedger(diskLedgerAdapter(holder), androidUsagePath') &&
    read('src/app/import-sms.tsx').includes('iosHistoryUsagePath, recordUsageCounts'));
  ok('backfills are not counted as live capture: Android history and the full inbox re-read',
    !read('src/hooks/use-history-import.ts').includes('usage-counts') && !read('src/app/import-sms.tsx').includes('androidUsagePath'));
  ok('a background wake writes its ignored counts', /countingCaptureLedger\(diskLedgerAdapter\(holder\)[\s\S]{0,300}diskPersistence\.save\(holder\.current\)/
    .test(read('src/lib/android-live-background.ts')));
  ok('an erase keeps an opt-out', /shareUsageCounts === false \? \{ shareUsageCounts: false \}/.test(storeSrc));
  ok('ignored alerts are noted after the capture is durable', read('src/lib/capture-executor.ts').includes('noteNewDeclines(activeLedger, collected.declined, deferInbox') &&
    read('src/lib/ios-local-capture.ts').includes('input.ledger.noteDeclined?.(declined)'));
  ok('the upload runs from the capture owner on both tab shells',
    read('src/components/app-tabs-layout.tsx').includes('useUsageCounts();') &&
    read('src/components/app-tabs-layout.ios.tsx').includes('useUsageCounts();'));
  const hook = read('src/hooks/use-usage-counts.ts');
  ok('the upload is gated by the switch, Private Mode and the empty URL', hook.includes('!allowed || !USAGE_COUNTS_URL'));
  ok('the batch id is fresh randomness, not derived from the phone', hook.includes('Crypto.getRandomValues(new Uint8Array(16))') &&
    !/installationId|deviceId|getIosIdForVendor|androidId/.test(hook));


  // ── 6. activity ──────────────────────────────────────────────────────
  {
    const day1 = usage.usageDay(DAY1);
    const batch = 'a'.repeat(32);
    const report = (activity, rows = []) => usage.validateUsageReport({ v: 1, site: 'wafra', platform: 'ios', version: '1.0.2',
      days: [{ day: day1, batch, rows, ...(activity === undefined ? {} : { activity }) }] });
    const clean = report({ opened: 1, installAge: 'd2_7', tx_manual: 2, budgets_created: 0, merchant: 'X', amount: 45, statement_pdf: 1 });
    ok('activity is rebuilt from the closed list: unknown keys and zeros are dropped',
      JSON.stringify(clean?.days[0]) === JSON.stringify({ day: day1, batch, rows: [],
        activity: { opened: 1, tx_manual: 2, statement_pdf: 1, installAge: 'd2_7' } }), JSON.stringify(clean));
    ok('a day may carry activity with no rows, but not nothing at all',
      !!report({ onboarding_started: 1 }) && report({}) === null && report(undefined) === null && report({ tx_manual: 0 }) === null);
    ok('a bad activity value refuses the report', [
      { tx_manual: -1 }, { tx_manual: 1.5 }, { tx_manual: 10_001 }, { tx_manual: '3' }, { opened: 2, installAge: 'd0' },
      { opened: 1 }, { opened: 1, installAge: 'd3' }, { installAge: 'd0' }, { opened: 0, installAge: 'd0' }, 'opened', [1],
    ].every((bad) => report(bad) === null));
    ok('activity carries no market and no path', !JSON.stringify(report({ tx_sms: 1, market: 'AE', path: 'ios-live' })).match(/market|path/));
    const withRows = report({ budgets_updated: 1 }, [{ market: 'AE', path: 'ios-live', autoAdded: 1 }]);
    ok('rows and activity travel together in one day', withRows?.days[0].rows.length === 1 && withRows.days[0].activity.budgets_updated === 1);

    const ages = [[0, 'd0'], [1, 'd1'], [2, 'd2_7'], [7, 'd2_7'], [8, 'd8_30'], [30, 'd8_30'], [31, 'd31_90'], [90, 'd31_90'], [91, 'd90_plus']]
      .map(([days, want]) => usage.usageInstallAge(new Date(2026, 10, 28 - days, 23, 0).getTime(), DAY1) === want);
    ok('install age is whole local days since the first open, as a range', ages.every(Boolean), JSON.stringify(ages));
    ok('an unknown or future first open counts as today',
      usage.usageInstallAge(0, DAY1) === 'd0' && usage.usageInstallAge(DAY1 + 86_400_000, DAY1) === 'd0');

    let store = usage.emptyUsageCountsStore();
    store = usage.applyUsageDelta(store, usage.openedUsage(new Date(2026, 10, 20).getTime(), DAY1));
    store = usage.applyUsageDelta(store, usage.openedUsage(new Date(2026, 10, 20).getTime(), DAY1 + 3_600_000));
    ok('opened counts once per local day, with the install age of that first open',
      JSON.stringify(store.activity[day1]) === JSON.stringify({ opened: 1, installAge: 'd8_30', weekly_active: 1 }));
    store = usage.applyUsageDelta(store, usage.openedUsage(new Date(2026, 10, 20).getTime(), NEXT_DAY));
    ok('the next day counts its own open', store.activity[usage.usageDay(NEXT_DAY)]?.opened === 1);

    for (const step of ['onboarding_started', 'onboarding_started', 'onboarding_focus_selected', 'not_a_step']) {
      const delta = usage.funnelUsage(step, DAY1);
      if (delta) store = usage.applyUsageDelta(store, delta);
    }
    ok('funnel steps are counted per day; onboarding_started once per phone; other names are not',
      store.activity[day1].onboarding_started === 1 && store.activity[day1].onboarding_focus_selected === 1 &&
      usage.funnelUsage('not_a_step', DAY1) === null && store.onboardingStarted === true);
    const again = usage.applyUsageDelta(store, usage.funnelUsage('onboarding_started', NEXT_DAY));
    ok('a later launch during onboarding does not count onboarding_started again', !again.activity[usage.usageDay(NEXT_DAY)]?.onboarding_started);

    const entries = usage.transactionsUsage([{ source: 'manual' }, {}, { source: 'sms', captureSource: 'shortcut' },
      { source: 'sms', smsKey: `apple_pay_review_source_${'b'.repeat(32)}` }, { source: 'sms', captureSource: 'pdf' },
      { source: 'sms', captureSource: 'email' }], DAY1);
    ok('added rows count by how they came; statement rows are left to statements',
      JSON.stringify(entries.activity) === JSON.stringify({ tx_manual: 2, tx_shortcut: 1, tx_apple_pay: 1, tx_other: 1 }), JSON.stringify(entries));
    ok('a bulk batch of more than 25 rows is not counted row by row',
      usage.transactionsUsage(Array.from({ length: 26 }, () => ({ source: 'manual' })), DAY1) === null);

    const hour = 3_600_000;
    const promoted = [
      [{ channel: 'delivery', observedAt: DAY1 - hour }, { source: 'sms' }],
      [{ channel: 'push', observedAt: DAY1 - hour }, { source: 'sms', viaPush: true }],
      [{ channel: 'shortcut', observedAt: DAY1 - 2 * 24 * hour }, { source: 'sms', captureSource: 'shortcut' }],
      [{ channel: 'inbox', observedAt: DAY1 - hour }, { source: 'sms' }],
      [{ channel: 'delivery', observedAt: DAY1 - 4 * 24 * hour }, { source: 'sms' }],
      [{ channel: 'paste', observedAt: DAY1 - hour }, { source: 'sms' }],
      [{ channel: 'delivery', observedAt: DAY1 - hour }, { source: 'sms', captureSource: 'csv' }],
      [undefined, { source: 'sms' }],
    ].map(([review, row]) => usage.reviewPromotionUsage(review, row, DAY1)?.activity ?? null);
    ok('a Review confirmation counts only as a live capture: live channel, recent alert, not a statement row',
      JSON.stringify(promoted) === JSON.stringify([{ tx_sms: 1 }, { tx_bank_notification: 1 }, { tx_shortcut: 1 }, null, null, null, null, null]),
      JSON.stringify(promoted));
    // A promoted Review row is posted as a plain bank text (source 'sms', no
    // captureSource, no viaPush): the Review channel says how it came.
    const asPosted = [
      [{ channel: 'shortcut', observedAt: DAY1 - hour, sourceKey: 'h'.repeat(64) }, { source: 'sms' }],
      [{ channel: 'push', observedAt: DAY1 - hour, sourceKey: `local_review_source_${'a'.repeat(32)}` }, { source: 'sms' }],
      [{ channel: 'push', observedAt: DAY1 - hour, sourceKey: `apple_pay_review_source_${'c'.repeat(32)}` }, { source: 'sms' }],
      [{ channel: 'delivery', observedAt: DAY1 - hour, sourceKey: 'h'.repeat(64) }, { source: 'sms' }],
    ].map(([review, row]) => usage.reviewPromotionUsage(review, row, DAY1)?.activity ?? null);
    ok('a confirmed Shortcut alert is tx_shortcut and an app notification tx_bank_notification, though both post as bank texts',
      JSON.stringify(asPosted) === JSON.stringify([{ tx_shortcut: 1 }, { tx_bank_notification: 1 }, { tx_apple_pay: 1 }, { tx_sms: 1 }]),
      JSON.stringify(asPosted));

    const statements = usage.statementsUsage([{ name: 'March.PDF', rows: 42 }, { name: 'april.csv', rows: 3 },
      { name: 'x.qfx', rows: 1500 }, { name: 'empty.xlsx', rows: 0 }], DAY1);
    ok('a statement file counts once, with its row range and type from the extension only',
      JSON.stringify(statements.activity) === JSON.stringify({ statements_imported: 3, statement_rows_11_100: 1, statement_pdf: 1,
        statement_rows_1_10: 1, statement_csv: 1, statement_rows_1000_plus: 1, statement_ofx: 1 }), JSON.stringify(statements.activity));
    ok('budgets count as created or updated',
      usage.budgetUsage(true, DAY1).activity.budgets_created === 1 && usage.budgetUsage(false, DAY1).activity.budgets_updated === 1);

    let capped = usage.emptyUsageCountsStore();
    capped = usage.applyUsageDelta(capped, { day: day1, events: [], activity: { tx_manual: 9_999 } });
    capped = usage.applyUsageDelta(capped, { day: day1, events: [], activity: { tx_manual: 5 } });
    ok('an activity counter stops at 10000', capped.activity[day1].tx_manual === 10_000);

    // Sending: activity-only days are due, built and dropped like counted ones.
    const activityOnly = usage.applyUsageDelta(usage.emptyUsageCountsStore(), usage.budgetUsage(true, DAY1));
    ok('a day with only activity is due once finished', usage.dueUsageDays(activityOnly, NEXT_DAY).join() === day1);
    const built = usage.buildUsageReport({ ...activityOnly, batches: { [day1]: batch } }, [day1], 'android', '1.0.2');
    ok('it is reported with empty rows', JSON.stringify(built?.days) === JSON.stringify([{ day: day1, batch, rows: [], activity: { budgets_created: 1 } }]));
    ok('a sent day drops its activity too', !usage.dropUsageDays(activityOnly, [day1]).activity[day1]);
    const mixed = usage.applyUsageDelta(usage.applyUsageDelta(undefined,
      { day: day1, events: [{ path: 'ios-live', market: 'AE', metric: 'autoAdded' }] }), usage.budgetUsage(false, DAY1));
    const androidReport = usage.buildUsageReport({ ...mixed, batches: { [day1]: batch } }, [day1], 'android', '1.0.2');
    ok('rows of another platform are left out; the phone\'s own activity stays',
      androidReport?.days[0].rows.length === 0 && androidReport.days[0].activity.budgets_updated === 1);

    const persisted = usage.normalizeUsageCountsStore({ v: 1, days: {}, rows: {}, batches: {}, lastAttemptAt: null, onboardingStarted: true,
      activity: { [day1]: { opened: 1, installAge: 'd1', tx_manual: 3, merchant: 'X', tx_sms: -2 }, bad: { tx_manual: 1 },
        '2026-11-27': { opened: 1 } } });
    ok('persisted activity is re-validated: bad values, keys and days are dropped',
      JSON.stringify(persisted.activity) === JSON.stringify({ [day1]: { opened: 1, tx_manual: 3, installAge: 'd1' } }) &&
      persisted.onboardingStarted === true, JSON.stringify(persisted));
    ok('a store saved before activity existed loads with none',
      JSON.stringify(usage.normalizeUsageCountsStore({ v: 1, days: {}, rows: {}, batches: {}, lastAttemptAt: null }).activity) === '{}');
    ok('a sending report carries no identifier, name or text beyond the closed list',
      !/merchant|title|name|\.pdf|amount|deviceId|installId/i.test(JSON.stringify(built)));

    const live = { hydrated: true, privateMode: false, usageCounts: usage.emptyUsageCountsStore() };
    const opened = usage.openedUsage(DAY1, DAY1);
    ok('activity is recorded only with the switch on, Private Mode off and the ledger loaded',
      usage.recordedUsage(live, opened)?.activity[day1]?.opened === 1 &&
      usage.recordedUsage({ ...live, shareUsageCounts: false }, opened) === null &&
      usage.recordedUsage({ ...live, privateMode: true }, opened) === null &&
      usage.recordedUsage({ ...live, hydrated: false }, opened) === null && usage.recordedUsage(live, null) === null);
    const clearAllSrc = storeSrc.slice(storeSrc.indexOf("case 'clearAll':"), storeSrc.indexOf("case 'clearAll':") + 2500);
    ok('Erase all data deletes the counts and their activity, and keeps an opt-out',
      /usageCounts: emptyUsageCountsStore\(\)/.test(storeSrc) && /shareUsageCounts === false \? \{ shareUsageCounts: false \}/.test(clearAllSrc) &&
      !/usageCounts: state\.usageCounts/.test(clearAllSrc));

    // Wiring.
    const growth = read('src/lib/growth-funnel.ts');
    const union = [...growth.slice(growth.indexOf('type GrowthEvent ='), growth.indexOf(';', growth.indexOf('type GrowthEvent =')))
      .matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    ok('the funnel steps are exactly the onboarding funnel\'s events', JSON.stringify([...usage.USAGE_FUNNEL_STEPS].sort()) === JSON.stringify(union.sort()));
    ok('every activity count point is written with its change and gated like the other counters',
      /const withUsage = [\s\S]{0,200}const usageCounts = recordedUsage\(state, delta\);/.test(storeSrc) &&
      /insertSortedTransaction\(action\.transaction, state\.transactions\),\n\s*\.\.\.withUsage\(state, transactionsUsage\(\[action\.transaction\], Date\.now\(\)\)\)/.test(storeSrc) &&
      /budgets: \[\.\.\.others, action\.budget\],\n\s*\.\.\.\(previous\?\.limitFils === action\.budget\.limitFils \? \{\} : withUsage\(state, budgetUsage\(!previous, Date\.now\(\)\)\)\)/.test(storeSrc) &&
      /\.\.\.withUsage\(state, transactionsUsage\(action\.transactions, Date\.now\(\)\)\)/.test(storeSrc) &&
      /\.\.\.withUsage\(state, action\.usage\)/.test(storeSrc) &&
      /usage: reviewPromotionUsage\(reviewed, plan\.transaction, Date\.now\(\)\)/.test(storeSrc));
    ok('statement files are counted once, when their filing is durable, never in the design preview',
/await ensureDurable\(\);[\s\S]{0,400}queuedRetryContextRef\.current = null;\n(?:\s*\/\/[^\n]*\n)+\s*try \{\n\s*const usage = preview \? null : statementsUsage\(readFiles, Date\.now\(\)\);\n\s*if \(usage\) recordUsageCounts\(usage\);\n\s*\} catch \{/
        .test(read('src/components/supplement-imports.tsx')));
    ok('opens and funnel steps are recorded from the app root, so onboarding is covered',
      /useEffect\(\(\) => addGrowthEventSink\(\(step, payload\) => \{\s*const delta = funnelUsage\(step, Date\.now\(\), payload\);\s*if \(delta\) recordUsageCounts\(delta\);\s*\}\), \[recordUsageCounts\]\);/.test(hook) &&
      !hook.includes('setGrowthEventSink') &&
      /const now = Date\.now\(\);\s*if \(!active \|\| !allowed \|\| openedDays\?\.\[usageDay\(now\)\] \|\| activity\?\.\[usageDay\(now\)\]\?\.opened === 1\) return;\s*recordUsageCounts\(openedUsage\(firstOpenedAt, now, afterTrial\)\);/.test(hook) &&
      /activity: state\.usageCounts\?\.activity,/.test(hook) &&
      /<UsageActivityOwner \/>\s*<LockGate>/.test(read('src/components/app-root-layout.tsx')));
    ok('development and tester builds never send', hook.includes('!USAGE_COUNTS_URL || !usageCountsBuild()') &&
      /export const usageCountsAllowed = [\s\S]{0,200}&& usageCountsBuild\(\);/.test(read('src/lib/usage-counts.ts')) &&
      /typeof __DEV__ !== 'undefined' && __DEV__ === true\) && !isFounderUnlockBuild\(\)/.test(read('src/lib/usage-counts.ts')));

    // Development and tester builds record nothing, so a store build installed
    // over one has no tester counts to send.
    const live2 = { hydrated: true, privateMode: false, usageCounts: usage.emptyUsageCountsStore() };
    global.__DEV__ = true;
    const devRecorded = usage.recordedUsage(live2, usage.openedUsage(DAY1, DAY1));
    const devAllowed = usage.usageCountsAllowed(live2);
    global.__DEV__ = false;
    const releaseRecorded = usage.recordedUsage(live2, usage.openedUsage(DAY1, DAY1));
    delete global.__DEV__;
    ok('a development build (__DEV__) records nothing; a release build does',
      devRecorded === null && devAllowed === false && releaseRecorded?.activity[day1]?.opened === 1);
    const testerUsage = (() => {
      const names = ['founder-pro', 'usage-counts'].map((name) => require.resolve(path.join(BUILD, name)));
      const saved = names.map((name) => require.cache[name]);
      const env = process.env.EXPO_PUBLIC_WAFRA_FOUNDER_UNLOCK;
      try {
        names.forEach((name) => { delete require.cache[name]; });
        process.env.EXPO_PUBLIC_WAFRA_FOUNDER_UNLOCK = '1';
        return req('usage-counts');
      } finally {
        if (env === undefined) delete process.env.EXPO_PUBLIC_WAFRA_FOUNDER_UNLOCK; else process.env.EXPO_PUBLIC_WAFRA_FOUNDER_UNLOCK = env;
        names.forEach((name, i) => { if (saved[i]) require.cache[name] = saved[i]; else delete require.cache[name]; });
      }
    })();
    const testerHolder = memoryLedger({ ...EMPTY });
    const testerLedger = testerUsage.countingCaptureLedger(testerHolder.adapter, testerUsage.androidUsagePath,
      record(testerHolder.holder), () => DAY1);
    testerLedger.importBatch(buildImportPlan([scanned(TEXT, DAY1 - 60_000)], testerHolder.holder.current, DAY1, new Date(DAY1)).batch);
    ok('a tester build (the founder-unlock marker) records nothing: no activity, no capture counts',
      testerUsage.usageCountsBuild() === false && testerUsage.usageCountsAllowed(live2) === false &&
      testerUsage.recordedUsage(live2, testerUsage.openedUsage(DAY1, DAY1)) === null &&
      Object.keys(testerHolder.holder.current.usageCounts?.days ?? {}).length === 0 &&
      testerHolder.holder.current.transactions.length === 1 && usage.usageCountsBuild() === true);

    // The store's reducer, as written: a recording that changes nothing keeps the state.
    const ts = require('typescript');
    const storeAst = ts.createSourceFile('store.tsx', storeSrc, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const storeDecl = (name) => storeAst.statements.find((node) => (ts.isFunctionDeclaration(node) && node.name?.text === name) ||
      (ts.isVariableStatement(node) && node.declarationList.declarations.some((d) => d.name.getText(storeAst) === name))).getText(storeAst);
    const reduceState = (() => {
      const js = ts.transpileModule(`${storeDecl('withUsage')}\n${storeDecl('reduceState')}\nmodule.exports = reduceState;`,
        { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
      const mod = { exports: {} };
      new Function('module', 'exports', 'recordedUsage', 'budgetUsage', 'requireSelectedLedgerMoney', js)(mod, mod.exports,
        usage.recordedUsage, usage.budgetUsage, () => {});
      return mod.exports;
    })();
    const appState = { hydrated: true, privateMode: false, trialStartTs: DAY1, budgets: [], usageCounts: usage.emptyUsageCountsStore() };
    const firstOpen = reduceState(appState, { type: 'recordUsageCounts', delta: usage.openedUsage(DAY1, Date.now()) });
    const secondOpen = reduceState(firstOpen, { type: 'recordUsageCounts', delta: usage.openedUsage(DAY1, Date.now()) });
    ok('a second open the same day returns the identical state object (no re-render, no ledger write)',
      firstOpen !== appState && firstOpen.usageCounts.activity[usage.usageDay(Date.now())]?.opened === 1 && secondOpen === firstOpen);
    ok('a recording while counting is off returns the identical state object',
      reduceState({ ...appState, shareUsageCounts: false }, { type: 'recordUsageCounts', delta: usage.openedUsage(DAY1, Date.now()) }).usageCounts ===
        appState.usageCounts);
    const today = usage.usageDay(Date.now());
    const created = reduceState(appState, { type: 'upsertBudget', budget: { category: 'dining', limitFils: 50_000 } });
    const resaved = reduceState(created, { type: 'upsertBudget', budget: { category: 'dining', limitFils: 50_000 } });
    const changed = reduceState(resaved, { type: 'upsertBudget', budget: { category: 'dining', limitFils: 60_000 } });
    ok('a budget counts as created, then updated only when its limit changes',
      created.usageCounts.activity[today]?.budgets_created === 1 && !created.usageCounts.activity[today]?.budgets_updated &&
      resaved.usageCounts === created.usageCounts && changed.usageCounts.activity[today]?.budgets_updated === 1 &&
      changed.budgets.length === 1 && changed.budgets[0].limitFils === 60_000, JSON.stringify(changed.usageCounts.activity));

    // The funnel fans out: a later consumer cannot replace the usage counter.
    const funnel = req('growth-funnel');
    const heard = [];
    const offA = funnel.addGrowthEventSink((step) => { heard.push(`a:${step}`); });
    funnel.addGrowthEventSink(() => { throw new Error('broken sink'); });
    funnel.setGrowthEventSink((step) => { heard.push(`legacy:${step}`); });
    funnel.setGrowthEventSink((step) => { heard.push(`legacy2:${step}`); });
    funnel.trackGrowthEvent('onboarding_started');
    offA();
    funnel.setGrowthEventSink(null);
    funnel.trackGrowthEvent('onboarding_completed');
    ok('growth events reach every added sink and the one set sink; a failing sink stops none; removal is per sink',
      JSON.stringify(heard) === JSON.stringify(['legacy2:onboarding_started', 'a:onboarding_started']), JSON.stringify(heard));
    ok('no second background counter: Android background capture counts only through the ledger wrapper',
      !/AsyncStorage/.test(read('src/lib/usage-counts.ts')) && !read('src/lib/android-live-background.ts').includes('recordBackground'));
    ok('Private Mode shows the switch off and disabled, with a note',
      /subtitle=\{state\.privateMode \? t\('usageCountsPrivateModeNote'\) : t\('usageCountsSettingBody'\)\}\s*value=\{state\.shareUsageCounts !== false && !state\.privateMode\}\s*disabled=\{state\.privateMode\}/.test(settings) &&
      settings.includes('testID="settings-usage-counts"') && /usageCountsPrivateModeNote: \{\s*en: 'Off while Private Mode is on\.',\s*ar: '[^']+'/.test(i18n));
  }
  console.log(`\nusage-counts: ${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})().catch((error) => { console.error(error); process.exit(1); });
