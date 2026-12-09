/**
 * Anonymous usage counts (src/lib/usage-counts.ts).
 *
 *  1. What is counted: auto-added rows (and those marked "Checking"), proofs
 *     and "Looks right" that confirm a marked row later, Review admissions,
 *     ignored not-a-transaction alerts, and an auto-added row the person
 *     undid, deleted or corrected (once per row), per path and market.
 *  2. The report never contains message text, amounts, merchants, senders,
 *     account, card, row or device identifiers: only the closed vocabulary.
 *  3. Nothing is recorded with the switch off or in Private Mode, and nothing
 *     is sent while USAGE_COUNTS_URL is empty.
 *  4. Days: only finished days are sent, at most one attempt a day, a random
 *     id per day that a retry reuses, and nothing older than a week.
 *  5. Wiring: every capture path counts through the same ledger wrapper, the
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

// ── 3b. nothing is sent while the URL is empty ─────────────────────────
(async () => {
  ok('USAGE_COUNTS_URL is empty on this branch: no build sends anything', usage.USAGE_COUNTS_URL === '');
  const report = usage.validateUsageReport({ v: 1, site: 'wafra', platform: 'ios', version: '1.0.2',
    days: [{ day: '2026-11-28', batch: 'c'.repeat(32), rows: [{ market: 'AE', path: 'ios-history', ignored: 2 }] }] });
  let calls = 0;
  const empty = await usage.sendUsageReport(usage.USAGE_COUNTS_URL, report, { fetch: async () => { calls += 1; return { ok: true, status: 202 }; } });
  ok('an empty URL makes no request', empty === 'failed' && calls === 0);
  let seen = null;
  const sent = await usage.sendUsageReport('https://pulse.example', report, {
    fetch: async (url, init) => { seen = { url, init }; return { ok: true, status: 202 }; } });
  ok('a configured URL posts the validated report only, without credentials', sent === 'sent' && seen.url === 'https://pulse.example/app-counts' &&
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
    days: { '2026-11-28': { 'ios-live|AE': { review: 2 } } }, rows: { 'tx-1': { p: 'ios-live', m: 'AE', d: '2026-11-28' } },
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
    /usageCounts: emptyUsageCountsStore\(\) \}/.test(storeSrc));
  ok('turning the switch off drops unsent counts', /case 'setShareUsageCounts':[\s\S]{0,200}usageCounts: emptyUsageCountsStore\(\)/.test(storeSrc));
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

  console.log(`\nusage-counts: ${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})().catch((error) => { console.error(error); process.exit(1); });
