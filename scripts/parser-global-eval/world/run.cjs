#!/usr/bin/env node
/**
 * The worldwide format library: how a payment is announced in every country, written from knowledge of how each
 * country's banks, wallets, Apple Pay and Google Pay word their alerts, with invented names, amounts and numbers.
 *
 * Every row goes through the app's own paths: Android's scan (scanInbox) for texts, bank-app and wallet
 * notifications; the iPhone's message History for the same texts, which carries no sender; and the iPhone's live
 * capture, which hands over a text with its sender, or a notice of an app the person chose without its name. The
 * outcome is what the person would see:
 *
 *   auto      a ledger record was added
 *   review    a complete one-tap question
 *   possible  a question with the amounts, where the kind of movement is unclear
 *   dropped   nothing
 *
 * library/       the rows the vocabulary and the reader were developed on
 * ../holdout-world/  written separately and scored once, after the reader was finished (see its README)
 *
 *   bash scripts/test/build.sh
 *   node scripts/parser-global-eval/world/run.cjs                  # totals
 *   node scripts/parser-global-eval/world/run.cjs --failures       # one line for every row that is not added and right
 *   node scripts/parser-global-eval/world/run.cjs --gate           # exit 1 when a floor in floors.json is missed or stale
 *   node scripts/parser-global-eval/world/run.cjs --write-floors
 *   node scripts/parser-global-eval/world/run.cjs --holdout [...]  # the same for holdout-world/
 *
 * These rows are reconstructions, not consented real alerts: they show what the reader understands, never that a
 * bank is supported (docs/parser-capabilities.md).
 */
'use strict';
const { fork } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../../..');
const BUILD = process.env.WAFRA_TEST_BUILD_DIR || path.join(ROOT, 'scripts/test/build');
const HOLDOUT = path.resolve(__dirname, '../holdout-world');
/** Monday 12 October 2026, midday: every row's dates are written around it. */
const NOW = Date.UTC(2026, 9, 12, 8);
const built = (name) => require(path.join(BUILD, name));
const md5 = (text) => crypto.createHash('md5').update(text).digest('hex');
/** The wallets every country shares, by their real package; every other app gets an invented one of its own. */
const WALLETS = [[/samsung|삼성월렛/i, 'com.samsung.android.spay'], [/google|ウォレット|Гаманець/i, 'com.google.android.apps.walletnfcrel']];
const packageOf = (row) => WALLETS.find(([name]) => name.test(row.app))?.[1] ?? `app.library.${md5(row.app).slice(0, 10)}`;

function prepare() {
  process.env.TZ = 'Asia/Dubai';
  const RealDate = Date;
  globalThis.Date = class FixedDate extends RealDate {
    constructor(...parts) { if (parts.length) super(...parts); else super(NOW); }
    static now() { return NOW; }
  };
  const phone = { notifications: [], inbox: [] };
  const plant = (name, value) => {
    const file = require.resolve(path.join(BUILD, name)); const loaded = new (require('node:module'))(file);
    loaded.exports = { __esModule: true, default: value }; loaded.loaded = true; require.cache[file] = loaded;
  };
  plant('notification-reader', { isAvailable: () => true, isEnabled: () => true, getCaptured: async () => phone.notifications, ackCaptured: async () => true });
  plant('sms-reader', {
    getInboxSms: async (since, before, beforeId, max) => phone.inbox.filter((row) => row.date >= since && (row.date < before || (row.date === before && row.id < beforeId))).slice(0, max),
    getReceived: async () => [], countInboxSms: async () => phone.inbox.length,
  });
  built('stub-react-native').Platform.OS = 'android';
  built('stub-secure-store').__keychain.items.set('wafra.database.key.v1', 'a5'.repeat(32));
  Object.assign(built('stub-expo-crypto'), {
    CryptoDigestAlgorithm: { SHA256: 'sha256' }, digestStringAsync: async (_, text) => crypto.createHash('sha256').update(text).digest('hex'),
  });
  // A phone that has been online holds dated rates; parsing itself never asks for one.
  require('./rates.cjs')(built);
  return phone;
}

function loadLibrary(holdout = false) {
  const dir = holdout ? HOLDOUT : path.join(__dirname, 'library');
  return fs.readdirSync(dir).filter((file) => file.endsWith('.json')).sort()
    .flatMap((file) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')).rows.map((row) => ({ ...row, region: path.basename(file, '.json') })));
}

const directionOf = (row) => (row.type === 'expense' ? 'debit' : row.type === 'income' ? 'credit' : row.cardPaymentSide === 'receipt' ? 'credit' : row.cardPaymentSide ? 'debit' : null);
const plain = (text) => String(text ?? '').normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();

let prepared = null;
/** The outcome of every row in this process. */
async function evaluateHere(rows) {
  // The app's modules keep the first phone they were given.
  const phone = (prepared ??= prepare());
  const { scanInbox } = built('auto-import'); const { setActiveCountry } = built('country');
  const { setLedgerCurrency, setActiveMarket } = built('markets'); const { setBestEffortAutoPostEnabled } = built('best-effort-autopost');
  const { currencyMinorUnits } = built('currency-metadata'); const { admitPossibleTransaction, isIncompleteReviewEvent } = built('possible-transaction');
  const { runCapturePath } = require('../../universal-launch-eval/evaluate.cjs'); const { worth } = require('./rates.cjs');
  const configure = (row) => {
    setActiveCountry(row.market); const digits = currencyMinorUnits(row.ledger);
    setLedgerCurrency(row.ledger, digits === 0 || digits === 3 ? digits : 2);
    setActiveMarket(row.market === 'AE' || row.market === 'SA' ? row.market : 'ZZ'); setBestEffortAutoPostEnabled(true);
  };
  const settle = (parsed, reviews) => {
    if (parsed) return { kind: 'auto', got: { amount: parsed.amountFils, currency: parsed.currency, dir: directionOf(parsed), merchant: parsed.merchant, date: parsed.date, card: parsed.card?.last4 ?? null, format: parsed.bestEffort?.format ?? null, own: !!parsed.transferHint, category: parsed.categoryGuess, statement: parsed.kind === 'cardStatement' || parsed.kind === 'billDue' } };
    const event = reviews.map((review) => review.event).find(Boolean);
    if (event) return { kind: reviews.some((review) => review.possible) || isIncompleteReviewEvent(event) ? 'possible' : 'review',
      got: { amount: Number(event.amount?.value?.minorUnits), currency: event.amount?.value?.currency, dir: event.direction } };
    return reviews[0] ? { kind: 'review', got: { amount: reviews[0].amountFils ?? reviews[0].amountMinor, currency: reviews[0].currency, dir: reviews[0].direction ?? directionOf(reviews[0]) } } : { kind: 'dropped', got: null };
  };
  const android = async (row) => {
    configure(row); phone.notifications = []; phone.inbox = [];
    const text = row.channel === 'sms';
    if (text) phone.inbox = [{ id: 7, address: row.sender ?? '', body: row.body, date: NOW - 60_000 }];
    else phone.notifications = [{ id: `library-${md5(row.id)}`, pkg: row.pkg ?? packageOf(row),
      appLabel: row.app, title: row.title ?? '', text: row.body, ts: NOW - 60_000, sourceClass: row.sourceClass ?? 'financial-candidate' }];
    const scan = await scanInbox(0, {}, undefined, row.market, { notificationOnly: !text, includeNotificationQueue: !text });
    return settle(scan.parsed[0] ?? null, scan.reviewCandidates);
  };
  const iphone = (row) => {
    const seen = runCapturePath({ id: row.id, country: row.market, ledger: row.ledger, sender: '', body: row.body }, 'ios-history');
    if (seen.accepted?.[0]) return settle(seen.accepted[0], []);
    const asked = settle(null, (seen.review ?? []).map((review) => (review.event ? { event: review.event } : review)));
    if (asked.kind === 'review') return asked;
    configure(row);
    return admitPossibleTransaction(row.body, null, { ledgerCurrency: row.ledger, country: row.market, channel: 'sms', senderTrust: 'contact', observedAt: NOW - 60_000 })
      ? { kind: 'possible', got: null } : asked;
  };
  let handed = 0;
  // The rules first, then what the app asks about when they leave a message alone (ios-local-capture.ts).
  const live = async (row) => {
    configure(row); handed += 1; const notice = row.channel !== 'sms';
    const { parseLocalMessageRecord, parseLocalMessageRecordPossible, preflightLocalMessageRecord } = built('local-message-record'); const { createLaunchAlertSession } = built('launch-alert-parser');
    const record = JSON.stringify({ v: 1, id: `00000000-0000-4000-8000-${String(handed).padStart(12, '0')}`, text: notice ? [row.title, row.body].filter(Boolean).join('\n') : row.body,
      sender: notice ? 'Wafra Notification' : row.sender || 'Wafra Automation', source: notice ? 'notification' : 'message', observedAt: new Date(NOW - 60_000).toISOString() });
    const session = createLaunchAlertSession({ overrides: {}, activeMarket: row.market === 'AE' || row.market === 'SA' ? row.market : 'ZZ', pinnedCurrency: row.ledger, bestEffort: { enabled: true, country: row.market } });
    const market = preflightLocalMessageRecord(record, new Date(NOW))?.market ?? null;
    const seen = await parseLocalMessageRecordPossible(record, new Date(NOW), market, session, { read: async () => null }, undefined, parseLocalMessageRecord(record, new Date(NOW), market, session));
    return seen.kind === 'parsed' ? settle(seen.row, []) : seen.kind === 'review' ? settle(null, [seen.candidate ?? seen.item]) : { kind: 'dropped', got: null };
  };
  // Google's and Samsung's wallets are on no iPhone, and Apple's hands over a tap with its own fields (ios-apple-pay-record.ts).
  const onPhones = (row) => [['android', android], ...(row.channel === 'sms' ? [['iphone', iphone]] : []), ...(row.channel === 'wallet' || WALLETS.some(([name]) => name.test(row.app ?? '')) ? [] : [['live', live]])]
    .filter(([name]) => !row.phones || row.phones.includes(name));
  const judge = (row, { kind, got }) => {
    const want = row.expect;
    if (kind !== 'auto') return kind;
    // A card statement or a bill to come is kept as what it is, and counts as no payment.
    if (!want.tx) return got.statement ? 'dropped' : 'false';
    const converted = want.cur !== row.ledger && got.currency === row.ledger && worth(got.amount, got.currency, want.amt, want.cur);
    const money = converted || (got.amount === want.amt && got.currency === want.cur);
    // What pays off a card leaves the account and reaches the card. It is neither spending nor income, whichever side the words tell.
    const side = !got.dir || got.dir === want.dir || (want.kind === 'card-payment' && got.own);
    return money && !got.statement && side ? 'added' : 'wrong';
  };
  const results = [];
  for (const row of rows) for (const [name, run] of onPhones(row)) {
    const outcome = await run(row); results.push({ row, phone: name, ...outcome, verdict: judge(row, outcome) });
  }
  return results;
}

/**
 * The outcome of every row on each phone: [{ row, phone, kind, got, verdict }], in the order of the rows. No row knows of
 * another, so a long list is shared out between processes.
 */
async function evaluate(rows, processes = Math.min(4, os.availableParallelism())) {
  if (processes < 2 || rows.length < 200) return evaluateHere(rows);
  const parts = await Promise.all(Array.from({ length: processes }, (_, part) => new Promise((resolve, reject) => {
    const worker = fork(__filename, ['--part'], { serialization: 'advanced' });
    worker.once('message', resolve); worker.once('error', reject);
    worker.once('exit', (code) => reject(new Error(`a part of the rows was not read (exit ${code})`)));
    worker.send(rows.filter((_row, index) => index % processes === part));
  })));
  const outcomes = rows.map(() => []);
  parts.forEach((results, part) => results.forEach(({ at, ...outcome }) => outcomes[at * processes + part].push(outcome)));
  return rows.flatMap((row, index) => outcomes[index].map((outcome) => ({ row, ...outcome })));
}

/** What each phone added, got wrong, and how often the shop, the day and the card of an added row are right. */
function totals(results) {
  const out = {};
  for (const { row, phone, got, verdict } of results) {
    const sum = (out[phone] ??= { payments: 0, others: 0, added: 0, wrong: 0, false: 0, asked: 0, silent: 0, shops: 0, shopRight: 0, days: 0, dayRight: 0, cards: 0, cardRight: 0, cardWrong: 0 });
    sum[row.expect.tx ? 'payments' : 'others'] += 1;
    if (verdict === 'false') sum.false += 1;
    if (!row.expect.tx) continue;
    if (verdict === 'wrong') sum.wrong += 1; else if (verdict === 'dropped') sum.silent += 1; else if (verdict !== 'added') sum.asked += 1;
    if (verdict !== 'added') continue;
    sum.added += 1; const want = row.expect; const shop = plain(want.merchant); const title = plain(got.merchant);
    if (shop) { sum.shops += 1; if (title && (shop.includes(title) || title.includes(shop))) sum.shopRight += 1; }
    if (want.date) { sum.days += 1; if (got.date === want.date) sum.dayRight += 1; }
    // A card bill keeps the card it paid, and an account that ends in fewer than three digits names none.
    const card = want.tail && String(want.tail).length > 2 ? String(want.tail).slice(-4) : null;
    if (want.kind === 'card-payment') continue;
    if (card) { sum.cards += 1; if (got.card === card) sum.cardRight += 1; }
    if (got.card && got.card !== card) sum.cardWrong += 1;
  }
  return out;
}

const AT_LEAST = ['payments', 'others', 'added', 'shopRight', 'dayRight', 'cardRight'];
const AT_MOST = ['wrong', 'false', 'silent', 'cardWrong'];
/** Beside the rows, never among them: every .json in holdout-world/ is a sheet of rows. */
const floorsFile = (holdout) => (holdout ? `${HOLDOUT}-floors.json` : path.join(__dirname, 'floors.json'));
const readFloors = (holdout = false) => JSON.parse(fs.readFileSync(floorsFile(holdout), 'utf8'));
/** Every missed floor, and every floor an improvement has left behind. */
function gate(sums, floors) {
  const problems = [];
  for (const phone of Object.keys(floors)) for (const [names, worse] of [[AT_LEAST, (now, was) => now < was], [AT_MOST, (now, was) => now > was]]) for (const name of names) {
    const now = sums[phone]?.[name]; const was = floors[phone][name];
    if (now === was) continue;
    problems.push(`${phone} ${name}: ${now} ${worse(now, was) ? 'misses' : 'is better than'} the recorded ${was}${worse(now, was) ? '' : ' (run --write-floors)'}`);
  }
  return problems;
}

/** One outcome in words, for tests that pin what the person sees: "added debit 550 JPY | FamilyMart | 1234". */
const told = ({ kind, got }) => {
  if (kind === 'dropped') return 'nothing';
  const money = got?.amount ? `${got.amount} ${got.currency}` : '';
  if (kind !== 'auto') return [kind === 'review' ? 'asks' : 'asks which way', got?.dir === 'unknown' ? null : money && got.dir, money].filter(Boolean).join(' ');
  return [`${got.statement ? 'statement' : `added ${got.dir}`} ${money}`, got.merchant, got.card, got.own ? 'not spending' : null].filter(Boolean).join(' | ');
};

module.exports = { loadLibrary, evaluate, totals, gate, readFloors, told };

if (require.main === module && process.argv[2] === '--part') process.once('message', async (rows) => {
  const place = new Map(rows.map((row, at) => [row, at]));
  process.send((await evaluateHere(rows)).map(({ row, ...outcome }) => ({ at: place.get(row), ...outcome })), () => process.exit(0));
});
else if (require.main === module) (async () => {
  const flags = new Set(process.argv.slice(2)); const holdout = flags.has('--holdout');
  const results = await evaluate(loadLibrary(holdout)); const sums = totals(results);
  for (const [phone, sum] of Object.entries(sums)) console.log(`${phone}: ${sum.added} of ${sum.payments} payments added (${Math.round((sum.added / sum.payments) * 100)}%), ${sum.wrong} wrong, ${sum.asked} asked, ${sum.silent} silent; ` +
    `${sum.false} of ${sum.others} other messages added; shop or person right ${sum.shopRight} of ${sum.shops}, day ${sum.dayRight} of ${sum.days}, card ${sum.cardRight} of ${sum.cards} (${sum.cardWrong} wrong)`);
  if (flags.has('--failures')) for (const { row, phone, kind, got, verdict } of results) if (verdict === 'wrong' || verdict === 'false' || (row.expect.tx && verdict !== 'added')) console.log(`${phone} ${verdict === kind ? '' : `${verdict} `}${kind} ${row.id} ${got ? `${got.amount} ${got.currency} ${got.dir}` : ''} | ${`${row.title ? `[${row.title}] ` : ''}${row.body}`.replace(/\s+/g, ' ').slice(0, 170)}`);
  if (flags.has('--write-floors')) fs.writeFileSync(floorsFile(holdout), `${JSON.stringify(Object.fromEntries(Object.entries(sums).map(([phone, sum]) => [phone, Object.fromEntries([...AT_LEAST, ...AT_MOST].map((name) => [name, sum[name]]))])), null, 2)}\n`);
  if (flags.has('--gate')) { const problems = gate(sums, readFloors(holdout)); for (const problem of problems) console.error(problem); process.exit(problems.length ? 1 : 0); }
})().catch((error) => { console.error(error); process.exit(1); });
