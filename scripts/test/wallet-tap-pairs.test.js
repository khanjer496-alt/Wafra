// One purchase, two alerts: the phone wallet's own notice of a tap and the
// bank's alert about it. End to end through the Android capture path:
// notification queue and SMS inbox -> scanInbox -> buildImportPlan -> ledger.
//
// Every message is written for this test; no text comes from anyone's phone.
const path = require('path');
const { createHash } = require('crypto');

let pass = 0;
let fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log(`✓ ${name}`); }
  else { fail++; console.log(`✗ ${name}`, detail === undefined ? '' : JSON.stringify(detail)); }
}

let inboxRows = [];
let notificationRows = [];
const smsReader = {
  async getInboxSms(sinceMs, beforeDateMs, beforeId, max) {
    return inboxRows
      .filter((row) => row.date >= sinceMs && (row.date < beforeDateMs || (row.date === beforeDateMs && row.id < beforeId)))
      .sort((a, b) => b.date - a.date || b.id - a.id).slice(0, max);
  },
  async getReceived() { return []; },
};
const notificationReader = {
  isAvailable: () => true,
  isEnabled: () => true,
  async getCaptured() { return notificationRows.map((row) => ({ sourceClass: 'financial-candidate', ...row })); },
  async ackCaptured() { return true; },
  async clearCaptured() { return true; },
};
const installNativeStub = (moduleName, value) => {
  const resolved = require.resolve(path.join(__dirname, 'build', moduleName));
  require.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports: { __esModule: true, default: value }, children: [], paths: [] };
};
installNativeStub('sms-reader.js', smsReader);
installNativeStub('notification-reader.js', notificationReader);
process.env.EXPO_PUBLIC_WAFRA_ANDROID_NOTIFICATION_CAPTURE_BETA = '1';
const expoCrypto = require('./build/stub-expo-crypto.js');
expoCrypto.CryptoDigestAlgorithm = { SHA256: 'sha256' };
expoCrypto.digestStringAsync = async (_algorithm, data) => createHash('sha256').update(data, 'utf8').digest('hex');
require('./build/stub-secure-store.js').__keychain.items.set('wafra.database.key.v1', 'a5'.repeat(32));
require('./build/stub-react-native.js').Platform.OS = 'android';
const markets = require('./build/markets.js');
const { setActiveCountry } = require('./build/country.js');
markets.setActiveMarket('AE');
markets.setLedgerCurrency('GBP', 2);
setActiveCountry('GB');
const { scanInbox } = require('./build/auto-import.js');
const { buildImportPlan } = require('./build/import-plan.js');
const { materializeImportBatch, applyMaterializedImportBatch } = require('./build/ledger-import.js');
const { reconcileCaptureDuplicates } = require('./build/dedupe.js');
const { isValidBackupState } = require('./build/backup-validation.js');
const { pairWalletTaps, settleWalletTaps, settleConfirmedAlert, WALLET_TAP_PAIR_MS, WALLET_TAP_NAMED_PAIR_MS } = require('./build/wallet-tap-pairs.js');
const { planReviewPromotion, recordedPaymentBinding } = require('./build/review-promotion.js');
const { admitPreparedReviewAlert, emptyAlertReviewTray, resolveReviewAlert } = require('./build/alert-review-tray.js');
const { applyHealPatch } = require('./build/heal.js');

const EMPTY = {
  hydrated: true, privateMode: false, captureOptOut: false, accounts: [], transactions: [], budgets: [], bills: [], goals: [], cardDues: [],
  accountHints: {}, merchantOverrides: {}, billAliases: {}, knownBanks: [], lastScanTs: 0, parserVersion: 0, marketId: 'GB', country: 'GB',
  ledgerMoney: { schemaVersion: 2, currency: 'GBP', exponent: 2 }, reviewTray: { schemaVersion: 1, pending: [], tombstones: [] },
};
const NOON = new Date(2026, 9, 12, 12, 0, 0).getTime();
const SECOND = 1000; const MINUTE = 60 * SECOND;

let ids = 0; let captures = 0;
const apply = (state, plan) => applyMaterializedImportBatch(state, materializeImportBatch(plan.batch, state, (prefix) => `${prefix}-${++ids}`));
async function drain(state, options = {}) {
  const scan = await scanInbox(0, {}, undefined, 'en-GB', options);
  const plan = buildImportPlan(scan.parsed, state, scan.newestTs, new Date(NOON + 60 * MINUTE), scan.declined);
  notificationRows = [];
  return apply(state, plan);
}
const wallet = (ts, title, text) => ({ id: `00000000-0000-4000-8000-${String(++captures).padStart(12, '0')}`,
  pkg: 'com.google.android.apps.walletnfcrel', appLabel: 'Google Wallet', title, text, ts });
const bank = (ts, title, text) => ({ id: `00000000-0000-4000-9000-${String(++captures).padStart(12, '0')}`,
  pkg: 'co.uk.getmondo', appLabel: 'Monzo Bank', title, text, ts });
const sms = (date, body, address = 'BARCLAYS') => ({ id: ++captures, date, body, address });
const restart = (state) => { const saved = JSON.parse(JSON.stringify(state)); return { ...saved, transactions: reconcileCaptureDuplicates(saved.transactions) }; };
const paid = (state) => state.transactions.filter((row) => row.type === 'expense').map((row) => [row.title, row.amountFils, row.walletTap ? 'tap' : row.walletTapTs ? 'bank+tap' : 'bank']);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** One scan as the app does it: the rows it adds, and the questions it leaves in Review. */
const read = async (state, notices, texts) => {
  notificationRows = notices; inboxRows = texts;
  const clock = Date.now; Date.now = () => NOON + 60 * MINUTE;
  try {
    const scan = await scanInbox(0, {}, undefined, 'en-GB');
    const plan = buildImportPlan(scan.parsed, state, scan.newestTs, new Date(NOON + 60 * MINUTE), scan.declined);
    const reviewTray = [...scan.reviewCandidates, ...plan.walletNearMatches.map((match) => match.review)]
      .reduce((tray, review) => admitPreparedReviewAlert(tray, review, NOON + 60 * MINUTE).state, state.reviewTray);
    notificationRows = []; inboxRows = [];
    return apply({ ...state, reviewTray }, plan);
  } finally { Date.now = clock; }
};
const left = (state) => [...paid(state).map(([title]) => title), ...state.reviewTray.pending.map(() => '?')];
/** "Add" on the open question, as the store does it: refused, or the ledger after it. */
const add = (state, title, extra = {}) => {
  const [item] = state.reviewTray.pending;
  if (!item) return { ...state, reason: 'nothing to add' };
  const { amount, instrument, merchant } = item.event;
  const plan = planReviewPromotion(state, { reviewId: item.id, type: 'expense', title: title ?? merchant.value, category: 'charity', accountId: 'card', date: '2026-10-12', betweenOwnAccounts: false,
    universal: { confirmed: true, postingStatus: 'posted', amount: amount.value ?? amount.alternatives[0], ...(instrument.evidence === 'ambiguous' ? { instrument: instrument.alternatives[0] } : {}),
      expectedSourceKey: item.sourceKey, expectedObservedAt: item.observedAt }, ...extra }, `added-${++ids}`, NOON + 60 * MINUTE,
  { base: 'EUR', quote: 'GBP', rate: 0.872, date: '2026-10-12' });
  if (plan.outcome !== 'added') return { ...state, ...plan, reviewTray: plan.reviewTray ?? state.reviewTray };
  const settled = settleConfirmedAlert(state, plan.transaction);
  return { ...state, reviewTray: plan.reviewTray, transactions: [settled.row, ...settled.ledger] };
};
const separately = (state, title) => { const [item] = state.reviewTray.pending;
  return add(state, title, { separatePurchase: { confirmed: true, expectedSourceKey: item?.sourceKey, expectedObservedAt: item?.observedAt } }); };
/** "Already recorded" on the open question: the row it points at remembers the alert. */
const alreadyThere = (state) => {
  const [item] = state.reviewTray.pending; const binding = recordedPaymentBinding(state, item.id);
  return { ...state, reviewTray: resolveReviewAlert(state.reviewTray, item.id, 'duplicate', NOON + 60 * MINUTE), transactions: state.transactions.map((row) => (row.id !== binding?.id ? row
    : applyHealPatch(row, { id: row.id, absorbedSmsKeys: [binding.absorbedSmsKey], ...(binding.walletTapTs ? { walletTapTs: binding.walletTapTs } : {}) }))) };
};

(async () => {
  /* ── The tap alone, and both alerts in one scan ─────────────────────────── */
  notificationRows = [wallet(NOON, 'Blue Cup Coffee', '£4.50 with Visa •••• 1234')];
  let state = await drain(EMPTY);
  ok('a tap with no bank alert is a payment of its own', same(paid(state), [['Blue Cup Coffee', 450, 'tap']]), paid(state));
  ok('…and survives a restart', same(paid(restart(state)), paid(state)));

  notificationRows = [wallet(NOON, 'Blue Cup Coffee', '£4.50 with Visa •••• 1234'),
    bank(NOON + 3 * SECOND, 'Monzo', 'You paid £4.50 to SumUp *Bluecup with your card ending 1234')];
  state = await drain(EMPTY);
  ok('tap and bank alert in one scan are one payment, told by the bank', state.transactions.length === 1 && paid(state)[0][1] === 450 && paid(state)[0][2] === 'bank+tap', paid(state));

  /* ── The bank's alert comes later ───────────────────────────────────────── */
  notificationRows = [wallet(NOON, 'Blue Cup Coffee', '£4.50 with Visa •••• 1234')];
  state = await drain(EMPTY);
  inboxRows = [sms(NOON + 70 * SECOND, 'Barclays: You paid £4.50 to SUMUP *BC LTD on 12/10/2026 with card ending 1234.')];
  state = await drain(state);
  ok('a text 70 seconds later takes the place of the tap, whatever it calls the shop', state.transactions.length === 1 && paid(state)[0][2] === 'bank+tap' && !/Blue Cup/.test(paid(state)[0][0]), paid(state));
  ok('…the tap is remembered on the bank row', state.transactions[0].walletTapTs === NOON && state.transactions[0].walletTap === undefined, state.transactions[0]);
  ok('…reading the inbox again changes nothing', same(paid(await drain(state)), paid(state)), paid(await drain(state)));
  notificationRows = [wallet(NOON, 'Blue Cup Coffee', '£4.50 with Visa •••• 1234')];
  ok('…nor does the same wallet notice still on screen', same(paid(await drain(state)), paid(state)));
  notificationRows = [wallet(NOON + 20 * SECOND, 'Blue Cup Coffee', '£4.50 with Visa •••• 1234')];
  ok('…nor the wallet posting its notice again', same(paid(await drain(state)), paid(state)));
  ok('…nor a restart', same(paid(restart(state)), paid(state)));
  ok('a backup with these rows is accepted', isValidBackupState(JSON.parse(JSON.stringify(state))));

  /* ── The bank was first ─────────────────────────────────────────────────── */
  inboxRows = [sms(NOON, 'Barclays: You paid £12.30 to TESCO STORES 3297 on 12/10/2026 with card ending 1234.')];
  state = await drain(EMPTY);
  notificationRows = [wallet(NOON + 15 * SECOND, 'Tesco', '£12.30 with Visa •••• 1234')];
  state = await drain(state);
  ok('a tap after its bank alert adds nothing', state.transactions.length === 1 && paid(state)[0][2] === 'bank+tap', paid(state));

  /* ── Two real purchases stay two ────────────────────────────────────────── */
  inboxRows = [];
  notificationRows = [wallet(NOON, 'Bus', '£1.75 with Visa •••• 1234'), wallet(NOON + 80 * SECOND, 'Kiosk', '£1.75 with Visa •••• 1234'),
    bank(NOON + 2 * SECOND, 'Monzo', 'You paid £1.75 to TFL TRAVEL with your card ending 1234'),
    bank(NOON + 82 * SECOND, 'Monzo', 'You paid £1.75 to NEWS & CO with your card ending 1234')];
  state = await drain(EMPTY);
  ok('two taps and their two bank alerts are two payments', state.transactions.length === 2 && paid(state).every((row) => row[2] === 'bank+tap'), paid(state));

  notificationRows = [wallet(NOON, 'Bus', '£1.75 with Visa •••• 1234'), bank(NOON + 2 * SECOND, 'Monzo', 'You paid £1.75 to TFL TRAVEL with your card ending 1234')];
  state = await drain(EMPTY);
  notificationRows = [wallet(NOON + 6 * MINUTE, 'Kiosk', '£1.75 with Visa •••• 1234')];
  state = await drain(state);
  ok('a later tap of the same amount is a second payment', state.transactions.length === 2, paid(state));
  notificationRows = [bank(NOON + 6 * MINUTE + 5 * SECOND, 'Monzo', 'You paid £1.75 to NEWS & CO with your card ending 1234')];
  state = await drain(state);
  ok('…and its own bank alert takes its place', state.transactions.length === 2 && paid(state).every((row) => row[2] === 'bank+tap'), paid(state));

  notificationRows = [wallet(NOON, 'Blue Cup Coffee', '£4.50 with Visa •••• 1234'), bank(NOON + 5 * SECOND, 'Monzo', 'You paid £4.50 to PARK CAFE with your card ending 9876')];
  state = await drain(EMPTY);
  ok('another card is another payment', state.transactions.length === 2, paid(state));
  notificationRows = [wallet(NOON, 'Blue Cup Coffee', '£4.50 with Visa •••• 1234'), bank(NOON + 5 * SECOND, 'Monzo', 'You paid £4.55 to SumUp *Bluecup with your card ending 1234')];
  state = await drain(EMPTY);
  ok('another amount is another payment', state.transactions.length === 2, paid(state));

  /* ── Later than two minutes: only the same shop ─────────────────────────── */
  notificationRows = [wallet(NOON, 'Tesco', '£8.00 with Visa •••• 1234')];
  state = await drain(EMPTY);
  inboxRows = [sms(NOON + 6 * MINUTE, 'Barclays: You paid £8.00 to TESCO STORES 3297 on 12/10/2026 with card ending 1234.')];
  ok('six minutes later, the same shop: one payment', (await drain(state)).transactions.length === 1, paid(await drain(state)));
  const cityParking = await read({ ...state, reviewTray: emptyAlertReviewTray() }, [], [sms(NOON + 6 * MINUTE, 'Barclays: You paid £8.00 to CITY PARKING on 12/10/2026 with card ending 1234.')]);
  ok('six minutes later, a shop of another name: the person says', same(left(cityParking), ['Tesco', '?']), left(cityParking));
  inboxRows = [sms(NOON + 60 * SECOND, 'Barclays: You paid £8.00 to TESCO STORES 3297 on 12/10/2026 with card ending 1234.'),
    sms(NOON + 4 * MINUTE, 'Barclays: You paid £8.00 to CITY PARKING on 12/10/2026 with card ending 1234.')];
  ok('the bank\'s next alert for the same amount is a payment of its own', (await drain(state)).transactions.length === 2, paid(await drain(state)));

  /* ── What the person changed stays ──────────────────────────────────────── */
  inboxRows = [];
  notificationRows = [wallet(NOON, 'Blue Cup Coffee', '£4.50 with Visa •••• 1234')];
  state = await drain(EMPTY);
  state = { ...state, transactions: state.transactions.map((row) => ({ ...row, title: 'Coffee with Sam', titleEdited: true, category: 'gifts', userEdited: true })) };
  inboxRows = [sms(NOON + 40 * SECOND, 'Barclays: You paid £4.50 to SUMUP *BC LTD on 12/10/2026 with card ending 1234.')];
  state = await drain(state);
  ok('a tap the person has edited keeps their words and is still one payment', state.transactions.length === 1 && state.transactions[0].title === 'Coffee with Sam' &&
    state.transactions[0].category === 'gifts' && state.transactions[0].walletTap === undefined && state.transactions[0].walletTapTs === NOON, state.transactions);
  ok('…and stays one when the inbox is read again', (await drain(state)).transactions.length === 1, paid(await drain(state)));

  /* ── The rule itself ────────────────────────────────────────────────────── */
  const row = (extra) => ({ kind: 'transaction', type: 'expense', amountFils: 1710, currency: 'GBP', merchant: 'Louvre', categoryGuess: 'other', date: '2026-10-12', smsTs: NOON,
    channel: 'push', card: { last4: '1234', kind: 'credit' }, ...extra });
  const euro = { originalCurrency: 'EUR', originalMinorUnits: 2000, originalExponent: 2, fxSource: 'reference', fxRate: 0.855 };
  const kept = (rows, transactions = []) => (pairWalletTaps(rows, { ...EMPTY, transactions })?.rows ?? rows).map((item) => [item.merchant, item.amountFils]);
  ok('no wallet alert, nothing to do', pairWalletTaps([row({})], EMPTY) === null);
  ok('a tap abroad: the bank\'s own charge wins over the day\'s rate', same(kept([row({ walletTap: true, ...euro }), row({ merchant: 'MUSEE DU LOUVRE', amountFils: 1732, smsTs: NOON + SECOND })]), [['MUSEE DU LOUVRE', 1732]]));
  ok('…both print the euros', same(kept([row({ walletTap: true, ...euro }), row({ merchant: 'MUSEE DU LOUVRE', amountFils: 1890, ...euro, fxSource: 'bank', smsTs: NOON + SECOND })]), [['MUSEE DU LOUVRE', 1890]]));
  ok('…but not other euros', kept([row({ walletTap: true, ...euro }), row({ merchant: 'MUSEE DU LOUVRE', ...euro, originalMinorUnits: 2100, fxSource: 'bank', smsTs: NOON + SECOND })]).length === 2);
  ok('…nor an estimate far from the charge', kept([row({ walletTap: true, ...euro }), row({ merchant: 'MUSEE DU LOUVRE', amountFils: 1900, smsTs: NOON + SECOND })]).length === 2);
  // "€20.00 at Louvre" by the tap, "You paid £17.32 to LOUVRE" by a bank app that prints no card digits.
  const louvre = (extra) => kept([row({ walletTap: true, ...euro }), row({ merchant: 'MUSEE DU LOUVRE', amountFils: 1732, card: null, smsTs: NOON + 2 * SECOND, ...extra })]);
  ok('…without the card\'s digits the same shop is enough for an estimate', same(louvre({}), [['MUSEE DU LOUVRE', 1732]]), louvre({}));
  ok('…also when the tap prints none', kept([row({ walletTap: true, ...euro, card: null }), row({ merchant: 'MUSEE DU LOUVRE', amountFils: 1732, smsTs: NOON + SECOND })]).length === 1);
  ok('…but not another shop', louvre({ merchant: 'CAFE MARLY' }).length === 2);
  ok('…nor a shop the bank does not name', louvre({ merchant: 'Card purchase' }).length === 2);
  ok('…nor later than two minutes', louvre({ smsTs: NOON + WALLET_TAP_PAIR_MS }).length === 1 && louvre({ smsTs: NOON + WALLET_TAP_PAIR_MS + 1 }).length === 2);
  ok('…nor an amount more than five percent away', louvre({ amountFils: 1710 + 85 }).length === 1 && louvre({ amountFils: 1710 + 86 }).length === 2);
  ok('…nor the digits of another card', louvre({ card: { last4: '9876', kind: 'credit' } }).length === 2);
  ok('the digits of an account say nothing about the card', kept([row({ walletTap: true }), row({ merchant: 'LOUVRE SA', card: { last4: '9012', kind: 'account' }, smsTs: NOON + SECOND })]).length === 1);
  ok('a three-digit tail is the end of the four digits', kept([row({ walletTap: true }), row({ merchant: 'LOUVRE SA', card: { last4: '234', kind: 'credit' }, smsTs: NOON + SECOND })]).length === 1);
  ok('money in is not money out', kept([row({ walletTap: true }), row({ type: 'income', merchant: 'Refund', smsTs: NOON + SECOND })]).length === 2);
  ok('a transfer to a person is not the tap', kept([row({ walletTap: true }), row({ merchant: 'Outgoing transfer', transferHint: true, smsTs: NOON + SECOND })]).length === 2);
  ok('a statement line is left to the statement matcher', kept([row({ walletTap: true }), row({ merchant: 'LOUVRE', captureSource: 'pdf', smsTs: NOON + SECOND })]).length === 2);
  ok('two taps are never taken for each other', kept([row({ walletTap: true }), row({ walletTap: true, merchant: 'Shop', smsTs: NOON + SECOND })]).length === 2);
  ok('the nearest alert is the tap\'s own', same(kept([row({ walletTap: true, smsTs: NOON + 60 * SECOND, merchant: 'B' }), row({ merchant: 'FIRST', smsTs: NOON }), row({ merchant: 'SECOND', smsTs: NOON + 61 * SECOND })]), [['FIRST', 1710], ['SECOND', 1710]]));
  ok('exactly two minutes is the limit for another shop name', kept([row({ walletTap: true }), row({ merchant: 'OTHER', smsTs: NOON + WALLET_TAP_PAIR_MS })]).length === 1 &&
    kept([row({ walletTap: true }), row({ merchant: 'OTHER', smsTs: NOON + WALLET_TAP_PAIR_MS + 1 })]).length === 2);
  ok('exactly ten minutes is the limit for the same shop', kept([row({ walletTap: true }), row({ merchant: 'LOUVRE PARIS', smsTs: NOON + WALLET_TAP_NAMED_PAIR_MS })]).length === 1 &&
    kept([row({ walletTap: true }), row({ merchant: 'LOUVRE PARIS', smsTs: NOON + WALLET_TAP_NAMED_PAIR_MS + 1 })]).length === 2);

  const tapRow = { id: 'tap-1', type: 'expense', amountFils: 450, category: 'dining', accountId: 'a', title: 'Blue Cup Coffee', date: '2026-10-12', ts: NOON, source: 'sms',
    smsKey: `s${NOON}-450`, viaPush: true, walletTap: true, captureInstrument: { last4: '1234', kind: 'credit' } };
  const text = row({ amountFils: 450, merchant: 'SUMUP *BC', channel: 'inbox', smsTs: NOON + 30 * SECOND });
  const ledger = { ...EMPTY, transactions: [tapRow] };
  const pairs = pairWalletTaps([text], ledger);
  const plan = (transactions, updates = []) => settleWalletTaps({ batch: { transactions, updates } }, pairs, ledger).batch.updates;
  ok('the tap leaves when the bank\'s row arrives', same(plan([{ smsKey: `s${NOON + 30 * SECOND}-450` }]), [{ id: 'tap-1', remove: true }]), plan([{ smsKey: `s${NOON + 30 * SECOND}-450` }]));
  ok('the tap stays when the bank\'s row was deleted by the person and does not come back', plan([]).length === 0, plan([]));
  const bankRow = { ...tapRow, id: 'bank-1', walletTap: undefined, title: 'SUMUP *BC', ts: NOON + SECOND, smsKey: `s${NOON + SECOND}-450` };
  const bound = pairWalletTaps([row({ amountFils: 450, walletTap: true, merchant: 'Blue Cup Coffee' })], { ...EMPTY, transactions: [bankRow] });
  ok('a row that is also being improved keeps both changes', same(settleWalletTaps({ batch: { transactions: [], updates: [{ id: 'bank-1', title: 'SumUp Blue Cup' }] } }, bound, EMPTY).batch.updates,
    [{ id: 'bank-1', walletTapTs: NOON, title: 'SumUp Blue Cup' }]));
  const claim = { id: 'bank-1', absorbedSmsKeys: [`s${NOON}-450`] };
  ok('…in the patch the store keeps, the last one that changes something', same(settleWalletTaps({ batch: { transactions: [], updates: [claim, { id: 'bank-1', title: 'SumUp Blue Cup' }] } }, bound, EMPTY).batch.updates,
    [claim, { id: 'bank-1', walletTapTs: NOON, title: 'SumUp Blue Cup' }]));

  // A tap in the ledger and "Coffee 4.50" typed in beside it: the bank's text is about the tap. Nothing new to ask.
  const typed = { id: 'typed', source: 'manual', type: 'expense', amountFils: 450, category: 'dining', accountId: 'cash', title: 'Coffee', date: '2026-10-12' };
  const besideTyped = { ...EMPTY, accounts: [{ id: 'a', name: 'Card', kind: 'card', cardType: 'credit', last4: '1234', openingFils: 0, color: '#000' }], transactions: [tapRow, typed] };
  const told = buildImportPlan([text], besideTyped, text.smsTs, new Date(NOON + 60 * MINUTE));
  ok('the bank\'s text about a stored tap asks nothing about a payment typed in by hand', told.txCount === 1 && told.walletNearMatches.length === 0 &&
    same(told.batch.updates, [{ id: 'tap-1', remove: true }]), told);
  ok('…without a tap it does', buildImportPlan([text], { ...besideTyped, transactions: [typed] }, text.smsTs, new Date(NOON + 60 * MINUTE)).walletNearMatches.length === 1);

  // Two taps of the same amount; the bank's row for the first is stored and its app then repeats that alert. The second tap has
  // no bank alert yet, and must not leave because of the first one's echo.
  const second = { ...tapRow, id: 'tap-2', ts: NOON + 90 * SECOND, smsKey: `s${NOON + 90 * SECOND}-450`, title: 'Kiosk' };
  const claimed = { ...bankRow, walletTapTs: NOON };
  const echoed = { ...EMPTY, transactions: [second, claimed] };
  const echo = pairWalletTaps([row({ amountFils: 450, merchant: 'SUMUP *BC', smsTs: NOON + 20 * SECOND })], echoed);
  ok('the bank repeating the first alert does not take the second tap away', settleWalletTaps({ batch: { transactions: [], updates: [] } }, echo, echoed).batch.updates.length === 0);
  const free = { ...EMPTY, transactions: [second, bankRow] };
  const late = pairWalletTaps([row({ amountFils: 450, merchant: 'SUMUP *BC', smsTs: NOON + 60 * SECOND })], free);
  ok('…a bank row no tap has claimed yet does stand for it', same(settleWalletTaps({ batch: { transactions: [], updates: [] } }, late, free).batch.updates,
    [{ id: 'bank-1', walletTapTs: second.ts }, { id: 'tap-2', remove: true }]));

  /* ── A bank alert confirmed in Review ───────────────────────────────────── */
  const confirmed = { ...bankRow, id: 'review-1', userEdited: true, titleEdited: true, title: 'Coffee' };
  const settled = settleConfirmedAlert({ ...EMPTY, transactions: [tapRow, second] }, confirmed);
  ok('confirming the bank\'s alert in Review replaces its tap, and only that one', settled.row.walletTapTs === NOON && same(settled.ledger.map((item) => item.id), ['tap-2']), settled);
  const mine = { title: 'Coffee with Sam', titleEdited: true, category: 'gifts', userEdited: true };
  const touched = settleConfirmedAlert({ ...EMPTY, transactions: [{ ...tapRow, ...mine }, second] }, confirmed);
  ok('…a tap the person has edited keeps their words and takes the bank\'s identity', same(touched.ledger.map((item) => item.id), ['tap-2']) &&
    same(touched.row, { ...tapRow, ...mine, ts: confirmed.ts, smsKey: confirmed.smsKey, walletTap: undefined, walletTapTs: NOON }), touched);
  ok('…and a payment typed by hand replaces nothing', settleConfirmedAlert({ ...EMPTY, transactions: [tapRow] }, { ...confirmed, source: 'manual' }).ledger.length === 1);

  /* ── A tap confirmed in Review ──────────────────────────────────────────── */
  // "£4.50 (estimated)" is not the sum yet and "€20.00" has no rate yet: both taps wait in Review. The bank's text is a payment by itself.
  const withCard = { ...EMPTY, reviewTray: emptyAlertReviewTray(), accounts: [{ id: 'card', name: 'My card', kind: 'card', cardType: 'credit', openingFils: 0, color: '#000' }] };
  const short = wallet(NOON, 'Costa', '£4.50 (estimated)');
  const abroad = wallet(NOON, 'Louvre', '€20.00 with Visa •••• 1234');
  const barclays = (seconds, amount, shop, end = ' on 12/10/2026 with card ending 1234.') => sms(NOON + seconds * SECOND, `Barclays: You paid ${amount} to ${shop}${end}`);
  const words = ({ transactions: [item, ...more], reason }) => reason ? [reason] : [item.title, item.category, item.amountFils, item.walletTap ? 'tap' : item.walletTapTs === NOON ? 'bank+tap' : 'bank', more.length];
  for (const [name, tap, title, text, amount] of [
    ['a tap whose sum is an estimate', short, 'Costa', barclays(20, '£4.50', 'COSTA COFFEE'), 450],
    ['a tap abroad without a rate', abroad, 'Louvre', barclays(20, '£17.32', 'LOUVRE PARIS'), 1732],
    ['a tap abroad, under a title of one\'s own', abroad, 'Museum', barclays(20, '£17.32', 'LOUVRE PARIS'), 1732],
  ]) {
    const both = await read(withCard, [tap], [text]);
    ok(`${name} waits in Review, beside its bank text`, left(both).length === 2 && left(both)[1] === '?', left(both));
    const bankFirst = add(both, title);
    ok(`${name}: Add makes one payment, the bank's charge under the person's words`, same(words(bankFirst), [title, 'charity', amount, 'bank+tap', 0]) &&
      bankFirst.transactions[0].id === both.transactions[0].id && bankFirst.transactions[0].smsKey === both.transactions[0].smsKey &&
      bankFirst.transactions[0].bestEffort === undefined, bankFirst);
    const tapFirst = add(await read(withCard, [tap], []), title);
    ok(`${name}: added first, it still is a tap that waits for its bank alert`, words(tapFirst)[3] === 'tap', tapFirst);
    const told = await read(tapFirst, [], [text]);
    ok(`${name}: …and the bank's text then is that payment`, same(words(told), [title, 'charity', amount, 'bank+tap', 0]), told);
    for (const [when, state] of [['bank first', bankFirst], ['tap first', told]]) {
      const again = await read(restart(state), [tap], [text]);
      ok(`${name}, ${when}: …after a restart and both alerts once more too`, same(words(again), words(state)) && again.reviewTray.pending.length === 0, again);
      ok(`${name}, ${when}: …and in a backup`, isValidBackupState(JSON.parse(JSON.stringify(state))));
    }
  }
  const beside = (text) => read(withCard, [short], [text]);
  ok('another amount is another payment', add(await beside(barclays(20, '£4.60', 'COSTA COFFEE')), 'Costa').transactions.length === 2);
  ok('…and so is a later one', add(await beside(barclays(11 * 60, '£4.50', 'COSTA COFFEE')), 'Costa').transactions.length === 2);
  const own = await beside(barclays(20, '£4.50', 'COSTA COFFEE'));
  own.transactions = own.transactions.map((item) => ({ ...item, category: 'charity', userEdited: true }));
  ok('a bank row the person has edited stays as it is, needs no check any more, and stands for the tap',
    same(add(own, 'Costa').transactions, [{ ...own.transactions[0], bestEffort: undefined, walletTapTs: NOON }]), add(own, 'Costa'));
  own.transactions = own.transactions.map((item) => ({ ...item, title: 'With Sam', titleEdited: true }));
  ok('…renamed it no longer says the shop: the person is asked', add(own, 'Costa').reason === 'possible-duplicate' && add(own, 'Costa').transactionId === own.transactions[0].id, add(own, 'Costa'));
  const answered = add(await read(withCard, [short], []), 'Costa');
  answered.transactions = answered.transactions.map((item) => ({ ...item, amountFils: 540, announcedFils: 450 }));
  ok('an amount the person corrected stays theirs', same(words(await read(answered, [], [barclays(20, '£4.50', 'COSTA COFFEE')])), ['Costa', 'charity', 540, 'bank+tap', 0]));

  /* ── "Costa / £4.50": a tap that names no card is a payment all the same ── */
  const plain = wallet(NOON, 'Costa', '£4.50');
  const costa = (seconds, amount = '£4.50') => barclays(seconds, amount, 'COSTA COFFEE');
  const alone = await read(withCard, [plain], []);
  ok('a tap that names no card is added at once, marked, and asks nothing', same(paid(alone), [['Costa', 450, 'tap']]) &&
    !!alone.transactions[0].bestEffort && alone.reviewTray.pending.length === 0, alone);
  const itsText = costa(20);
  for (const [how, state] of [['the tap first', await read(alone, [], [itsText])], ['in one scan', await read(withCard, [plain], [itsText])],
    ['the text first', await read(await read(withCard, [], [itsText]), [plain], [])]]) {
    const again = await read(restart(state), [plain], [itsText]);
    ok(`…and with the bank's text it is one payment, ${how}`, same(paid(state).map(([, ...rest]) => rest), [[450, 'bank+tap']]) && state.reviewTray.pending.length === 0, left(state));
    ok(`…also after a restart and both alerts once more, ${how}`, again.transactions.length === 1 && again.reviewTray.pending.length === 0 && isValidBackupState(JSON.parse(JSON.stringify(again))), left(again));
  }
  ok('…another amount is another payment', (await read(alone, [], [costa(20, '£4.60')])).transactions.length === 2);
  ok('…and a text eleven minutes later is asked about', same(left(await read(alone, [], [costa(11 * 60)])), ['Costa', '?']), left(await read(alone, [], [costa(11 * 60)])));

  /* ── No card digits to compare, and another shop: the person is asked ────── */
  const tesco = wallet(NOON, 'Costa', '£4.50 with Visa •••• 1234');
  const spotify = barclays(50, '£4.50', 'SPOTIFY UK', '.');
  const app = (seconds, text) => bank(NOON + seconds * SECOND, 'Monzo', text);
  const next = [[], [barclays(100, '£4.50', 'BOOTS')]];
  for (const [name, scans, later] of [['the tap first', [[[tesco], []], [[], [spotify]]], next], ['the bank first', [[[], [spotify]], [[tesco], []]], next], ['both in one read', [[[tesco], [spotify]]], next],
    // A text so soon after the bank app's notice would be taken for the notice's own text.
    ['the bank\'s app, in one read', [[[tesco, app(5, 'You paid £4.50 to SPOTIFY UK')], []]], [[app(100, 'You paid £4.50 to BOOTS with your card ending 1234')], []]]]) {
    let state = withCard;
    for (const [notices, texts] of scans) state = await read(state, notices, texts);
    ok(`a tap and a direct debit of one price, ${name}: one row and one question`, state.transactions.length === 1 && left(state).length === 2, left(state));
    const [item] = state.reviewTray.pending; const [row] = state.transactions;
    ok('…it asks about that payment', item.attentionReason === 'possible-same-payment' && add(state).reason === 'possible-duplicate' && add(state).transactionId === row.id, add(state));
    const everything = scans.flatMap(([notices]) => notices); const inbox = scans.flatMap(([, texts]) => texts);
    ok('…once, however often both are read', same(left(await read(restart(state), everything, inbox)), left(state)));
    const two = separately(state);
    ok('…"Add as a separate payment" makes two, and one of them is the tap', two.transactions.length === 2 && two.transactions.filter((item) => item.walletTap).length === 1, two);
    ok('…which stay two', (await read(restart(two), everything, inbox)).transactions.length === 2 && isValidBackupState(JSON.parse(JSON.stringify(two))), paid(restart(two)));
    const { id, ...binding } = recordedPaymentBinding(state, item.id);
    const one = { ...state, transactions: [applyHealPatch(row, { id, walletTapTs: binding.walletTapTs, absorbedSmsKeys: [binding.absorbedSmsKey] })],
      reviewTray: resolveReviewAlert(state.reviewTray, item.id, 'duplicate', NOON + 60 * MINUTE) };
    ok('…"Already recorded" leaves the one, which now stands for both', id === row.id && one.transactions[0].walletTapTs === NOON && one.transactions[0].walletTap === undefined &&
      same(left(await read(restart(one), everything, inbox)), left(one)), one);
    const third = await read(one, ...later);
    ok('…so the next alert of that price is the next payment', third.transactions.length === 2 && third.reviewTray.pending.length === 0, left(third));
  }
  ok('the same shop is enough without digits', same(left(await read(withCard, [tesco], [barclays(50, '£4.50', 'COSTA COFFEE', '.')])), ['COSTA COFFEE']));
  ok('…and so is a bank alert that names no shop', (await read(withCard, [tesco], [sms(NOON + 5 * SECOND, 'Barclays: You spent £4.50 with your card.')])).transactions.length === 1);
  ok('…but later than two minutes another shop is another payment, without a question', same(left(await read(withCard, [tesco], [barclays(121, '£4.50', 'SPOTIFY UK', '.')])).sort(), ['Costa', 'Spotify']));
  const renamed = await read(withCard, [tesco], []);
  renamed.transactions = renamed.transactions.map((item) => ({ ...item, title: 'Coffee with Sam', titleEdited: true, userEdited: true }));
  ok('a renamed tap and a direct debit of its price: asked as well', same(left(await read(renamed, [], [spotify])), ['Coffee with Sam', '?']));
  const music = await read(withCard, [], [spotify]);
  music.transactions = music.transactions.map((item) => ({ ...item, title: 'Music', titleEdited: true, userEdited: true }));
  ok('…and the other way round', same(left(await read(music, [tesco], [])), ['Music', '?']));

  /* ── Two taps at one till ───────────────────────────────────────────────── */
  // "TfL £1.75" twice: the wallet's notice once more, or a second ticket. Only the person can say, or a bank that tells of both.
  const till = (seconds, shop = 'TfL', end = ' with Visa •••• 1234') => wallet(NOON + seconds * SECOND, shop, `£1.75${end}`);
  const fare = (seconds, shop = 'TFL TRAVEL') => barclays(seconds, '£1.75', shop);
  const byApp = (seconds, shop = 'TFL TRAVEL') => app(seconds, `You paid £1.75 to ${shop} with your card ending 1234`);
  const scanned = async (scans, state = withCard) => { for (const [notices, texts] of scans) state = await read(state, notices, texts); return state; };
  const together = (scans) => [[scans.flatMap(([notices]) => notices), scans.flatMap(([, texts]) => texts)]];
  const tap = (seconds) => [[till(seconds)], []];
  const bothSay = (seconds, shop) => [[byApp(seconds, shop)], [fare(seconds + 2, shop)]];
  for (const [name, scans, want] of [
    ['20 seconds later: the wallet\'s notice once more', [tap(0), tap(20)], 'one'],
    ['21 seconds later', [tap(0), tap(21)], 'asked'],
    ['two minutes later', [tap(0), tap(120)], 'asked'],
    ['later than two minutes', [tap(0), tap(121)], 'two'],
    ['at another shop', [tap(0), [[till(80, 'Pret')], []]], 'two'],
    ['with another card', [tap(0), [[till(80, 'TfL', ' with Visa •••• 9876')], []]], 'two'],
    ['the first told by the bank\'s text', [tap(0), [[], [fare(1)]], tap(80)], 'asked'],
    ['…under another name', [tap(0), [[], [fare(1, 'SUMUP *CB')]], tap(80)], 'asked'],
    ['the first told by the bank\'s app', [tap(0), [[byApp(1)], []], tap(80)], 'asked'],
    ['the first told by both', [tap(0), bothSay(1), tap(80)], 'asked'],
    ['the bank\'s text before the taps', [[[], [fare(0)]], tap(1), tap(81)], 'asked'],
    ['the bank tells of one after both', [tap(0), tap(80), [[], [fare(90)]]], 'asked'],
    ['…by its app', [tap(0), tap(80), [[byApp(81)], []]], 'asked'],
    ['both told by text', [tap(0), [[], [fare(1)]], tap(80), [[], [fare(81)]]], 'two'],
    ['both told by the app, half a minute apart', [tap(0), [[byApp(1)], []], tap(30), [[byApp(31)], []]], 'two'],
    ['both told by app and text, under another name', [tap(0), bothSay(1, 'SUMUP *CB'), tap(80), bothSay(81, 'SUMUP *CB')], 'two'],
    ['both told late', [tap(0), tap(80), [[], [fare(100), fare(110)]]], 'two'],
    ['ten seconds later, the bank\'s alert between them', [tap(0), [[byApp(1)], []], tap(10)], 'one'],
  ]) for (const [how, split] of [['a scan each', scans], ['one scan', together(scans)]]) {
    const state = await scanned(split); const rows = state.transactions.length; const asks = state.reviewTray.pending.length;
    ok(`two taps, ${name}, ${how}: ${{ one: 'one payment', asked: 'the second is asked about', two: 'two payments' }[want]}`,
      same([rows, asks], { one: [1, 0], asked: [1, 1], two: [2, 0] }[want]), left(state));
    const everything = async (after) => { const next = await scanned(together(scans), restart(after)); return [next.transactions.length, next.reviewTray.pending.length]; };
    ok('…also after a restart and everything once more', same(await everything(state), [rows, asks]) && isValidBackupState(JSON.parse(JSON.stringify(state))), await everything(state));
    if (want !== 'asked' || asks !== 1) continue;
    ok('…the question names the payment it may be', state.reviewTray.pending[0].attentionReason === 'possible-same-payment' && add(state).transactionId === state.transactions[0].id, add(state));
    ok('…"Already recorded" leaves one', recordedPaymentBinding(state, state.reviewTray.pending[0].id)?.id === state.transactions[0].id &&
      same(await everything(alreadyThere(state)), [1, 0]), alreadyThere(state));
    ok('…"Add as a separate payment" makes two', separately(state).transactions.length === 2 && same(await everything(separately(state)), [2, 0]), separately(state));
  }
  const wondering = await scanned([tap(0), tap(80)]);
  const explained = await read(wondering, [], [fare(1), fare(81)]);
  ok('a bank that tells of both answers the open question', same([explained.transactions.length, explained.reviewTray.pending.length], [2, 0]) &&
    same(explained.reviewTray.tombstones.map((item) => item.outcome), ['duplicate']), explained);
  const three = await scanned([tap(0), tap(40), tap(80)]);
  ok('three taps: two questions, each about the first', same(left(three), ['TfL', '?', '?']) && separately(separately(three)).transactions.length === 3, left(three));
  // An estimate is not added by itself, so both taps wait in Review. Added, the first is what the second may be.
  const estimate = ' (estimated)';
  const waitingBoth = await scanned([[[till(0, 'TfL', estimate)], []], [[till(80, 'TfL', estimate)], []]]);
  const firstAdded = add(waitingBoth, 'TfL');
  ok('two taps that both wait in Review: after the first is added, Add on the second asks', same(left(waitingBoth), ['?', '?']) && firstAdded.transactions.length === 1 &&
    add(firstAdded, 'TfL').reason === 'possible-duplicate' && add(firstAdded, 'TfL').transactionId === firstAdded.transactions[0].id, add(firstAdded, 'TfL'));
  ok('…"Add as a separate payment" makes two', separately(firstAdded, 'TfL').transactions.length === 2, separately(firstAdded, 'TfL'));
  const known = await scanned([tap(0), [[till(80, 'TfL', estimate)], []]]);
  ok('…beside a tap that is a payment already, too', add(known, 'TfL').reason === 'possible-duplicate', add(known, 'TfL'));
  ok('…but not under the name of another shop', add(known, 'Pret').transactions.length === 2, add(known, 'Pret'));
  // The second notice names no card, the first did: it may be the same tap told once more.
  const nameless = await scanned([tap(0), [[till(80, 'TfL', '')], []]]);
  ok('…and a second tap without a card, at the same shop for the same sum, is asked about', same(left(nameless), ['TfL', '?']) &&
    nameless.reviewTray.pending[0].attentionReason === 'possible-same-payment' && separately(nameless).transactions.length === 2, left(nameless));

  /* ── One tap, told by the bank's app and by its text ────────────────────── */
  for (const [name, scans] of [['both after the tap, in one scan', [tap(0), bothSay(1)]], ['all three in one scan', together([tap(0), bothSay(1)])], ['the tap last', [bothSay(1), tap(5)]],
    ['the tap with the app', [[[], [fare(3)]], [[till(0), byApp(1)], []]]], ['the tap with the text', [[[byApp(1)], []], [[till(0)], [fare(3)]]]]]) for (const shop of ['TFL TRAVEL', 'SUMUP *CB']) {
    const renamed = scans.map(([notices, texts]) => [notices.map((item) => ({ ...item, text: item.text.replace('TFL TRAVEL', shop) })), texts.map((item) => ({ ...item, body: item.body.replace('TFL TRAVEL', shop) }))]);
    const state = await scanned(renamed);
    ok(`one tap and two bank alerts as "${shop}", ${name}: one payment that knows its tap`, state.transactions.length === 1 && state.reviewTray.pending.length === 0 &&
      Math.abs(state.transactions[0].walletTapTs - NOON) <= 5 * SECOND, paid(state));
  }
  // The app writes "TFL TRAVEL", the text "THE TFL": one shop to a reader, two titles to the ledger.
  for (const [name, scans] of [['the tap first', [tap(0), [[byApp(1)], [fare(3, 'THE TFL')]]]], ['all three in one scan', [[[till(0), byApp(1)], [fare(3, 'THE TFL')]]]],
    ['the app first', [[[byApp(1)], []], [[till(0)], [fare(3, 'THE TFL')]]]], ['the text last', [[[till(0), byApp(1)], []], [[], [fare(3, 'THE TFL')]]]]]) {
    const state = await scanned(scans);
    ok(`one tap, told by app and text in two spellings, ${name}: one payment that knows its tap`, same([state.transactions.length, state.reviewTray.pending.length], [1, 0]) &&
      state.transactions[0].walletTapTs === NOON, left(state));
    const again = await scanned(together(scans), restart(state));
    ok('…also after a restart and everything once more', same(left(again), left(state)), left(again));
  }
  const bothSpelled = (seconds) => [[byApp(seconds)], [fare(seconds + 2, 'THE TFL')]];
  for (const [how, scans] of [['a scan each', [tap(0), bothSpelled(1), tap(80), bothSpelled(81)]], ['one scan', together([tap(0), bothSpelled(1), tap(80), bothSpelled(81)])],
    ['the texts last', [[[till(0), byApp(1)], []], [[till(80), byApp(81)], []], [[], [fare(3, 'THE TFL'), fare(83, 'THE TFL')]]]]]) {
    const state = await scanned(scans);
    ok(`two taps, each told in two spellings, ${how}: two payments`, same([state.transactions.length, state.reviewTray.pending.length], [2, 0]), left(state));
  }
  // The text of the first fare is read only with the tap and the text of the next one, and lies within two minutes of that one's notice.
  const readLate = [[[till(0), byApp(5)], []], [[byApp(156)], []], [[till(150)], [fare(54), fare(176)]]];
  const lateTexts = await scanned(readLate);
  ok('a text read late goes to its own tap, not to the next purchase: two payments', same([lateTexts.transactions.length, lateTexts.reviewTray.pending.length], [2, 0]) &&
    same(lateTexts.transactions.map((item) => [item.walletTapTs - NOON, item.ts - NOON].map((ms) => ms / SECOND)).sort((a, b) => a[0] - b[0]), [[0, 54], [150, 176]]),
    lateTexts.transactions.map((item) => [item.title, item.walletTapTs - NOON, item.ts - NOON]));
  const lateAgain = await scanned(together(readLate), restart(lateTexts));
  ok('…also after a restart and everything once more', same(left(lateAgain), left(lateTexts)), left(lateAgain));
  /* ── The bank's text minutes after the tap ──────────────────────────────── */
  // At the same shop it is that payment, a slow text. Under another name it may be a second one, so the person says.
  // Both read at once (the phone was off, or the app closed) end as they do one after the other.
  for (const [name, seconds, shop, want] of [['five minutes later at the same shop', 300, 'TFL TRAVEL', ['one', [1, 0]]], ['twelve minutes later at the same shop', 720, 'TFL TRAVEL', ['one', [1, 0]]],
    ['three minutes later under another name', 180, 'SUMUP *CB', ['asked', [1, 1]]], ['five minutes later under another name', 300, 'SUMUP *CB', ['asked', [1, 1]]],
    ['fourteen minutes later under another name', 840, 'SUMUP *CB', ['asked', [1, 1]]]]) {
    const scans = [tap(0), [[], [fare(seconds, shop)]]];
    for (const [how, split] of [['a scan each', scans], ['one scan', together(scans)]]) {
      const state = await scanned(split);
      ok(`a tap and its bank text ${name}, ${how}: ${want[0] === 'one' ? 'one payment' : 'one payment and one question'}`, same([state.transactions.length, state.reviewTray.pending.length], want[1]), left(state));
      const again = await scanned(together(scans), restart(state));
      ok('…also after a restart and everything once more', same(left(again), left(state)), left(again));
      if (want[0] === 'one') continue;
      ok('…"Add as a separate payment" makes two, which stay two', separately(state).transactions.length === 2 &&
        (await scanned(together(scans), restart(separately(state)))).transactions.length === 2, left(separately(state)));
      const said = await scanned(together(scans), restart(alreadyThere(state)));
      ok('…"Already recorded" leaves the one', same([said.transactions.length, said.reviewTray.pending.length], [1, 0]), left(said));
    }
  }
  const bankFirst = await read(withCard, [], [fare(0)]);
  notificationRows = [till(1)];
  const taught = buildImportPlan((await scanInbox(0, {}, undefined, 'en-GB')).parsed, bankFirst, 0, new Date(NOON + 60 * MINUTE)); notificationRows = [];
  ok('a scan that only teaches a payment its tap is worth saving', taught.txCount === 0 && taught.healedCount === 1 && same(taught.batch.updates, [{ id: bankFirst.transactions[0].id, walletTapTs: NOON + SECOND }]), taught);
  // The app says "Coffee" and the text "SUMUP *CB": the same card and price, but nothing says it is one shop.
  for (const [how, alerts] of [['a scan each', [[[byApp(1, 'CB Coffee')], []], [[], [fare(3, 'SUMUP *CB')]]]], ['one scan', [[[byApp(1, 'CB Coffee')], [fare(3, 'SUMUP *CB')]]]]]) {
    for (const [name, patch] of [['a tap', {}], ['a tap filed elsewhere', { category: 'charity', userEdited: true }]]) {
      const first = await scanned([tap(0)]); first.transactions = first.transactions.map((item) => ({ ...item, ...patch }));
      const state = await scanned(alerts, first);
      ok(`${name} and two bank alerts that name two shops, ${how}: one payment and a question`, same([state.transactions.length, state.reviewTray.pending.length], [1, 1]) &&
        state.transactions[0].walletTapTs === NOON, left(state));
    }
  }
  // The person filed the tap before the bank told of it. The row keeps the wallet's name, so the bank's other alert is not known by the shop.
  const filed = await scanned([tap(0)]); filed.transactions = filed.transactions.map((item) => ({ ...item, category: 'charity', userEdited: true }));
  const filedTold = await scanned([[[byApp(1, 'SUMUP *CB')], []], [[], [fare(3, 'SUMUP *CB')]]], filed);
  ok('a tap filed by the person, told by the app and then by text: asked, never added beside it', same(left(filedTold), ['TfL', '?']), left(filedTold));
  const account = app(1, 'You paid £1.75 to TFL TRAVEL from your account ending 9012');
  ok('the app\'s notice delivered once more is still that payment', same(left(await scanned([[[account], []], [[account], []]], filed)), ['TfL']), left(await scanned([[[account], []], [[account], []]], filed)));

  /* ── An amount the person corrected ─────────────────────────────────────── */
  const tipped = await read(withCard, [], [barclays(20, '£4.50', 'COSTA COFFEE')]);
  tipped.transactions = tipped.transactions.map((item) => ({ ...item, amountFils: 540, announcedFils: 450, userEdited: true }));
  const lateTap = await read(tipped, [tesco], []);
  ok('the late tap of a payment whose amount was corrected is that payment', same(words(lateTap), ['COSTA COFFEE', 'dining', 540, 'bank+tap', 0]) && lateTap.reviewTray.pending.length === 0, lateTap);

  /* ── The UAE and Saudi Arabia, whose banks text every purchase ───────────── */
  for (const [country, currency, sender, text] of [
    ['AE', 'AED', 'EmiratesNBD', 'Purchase of AED 27.00 with Debit Card ending 7745 at COSTA COFFEE 118, DUBAI. Avl Balance is AED 5,432.10.'],
    ['SA', 'SAR', 'AlRajhiBank', 'شراء عبر نقاط البيع\nبـ:27 SAR\nلدى:COSTA COFFEE 118\nعبر:7745;مدى\nفي:12/10/26 12:00'],
  ]) {
    markets.setActiveMarket(country); markets.setLedgerCurrency(currency, 2); setActiveCountry(country);
    const home = { ...EMPTY, marketId: country, country, ledgerMoney: { schemaVersion: 2, currency, exponent: 2 } };
    const tapped = (ts) => wallet(ts, 'Costa Coffee', `${currency} 27.00 with Visa •••• 7745`);
    inboxRows = []; notificationRows = [tapped(NOON)];
    let ledger = await drain(home);
    ok(`${country}: a tap is a payment, as in every other country`, same(paid(ledger), [['Costa Coffee', 2700, 'tap']]), paid(ledger));
    inboxRows = [sms(NOON + 20 * SECOND, text, sender)];
    ledger = await drain(ledger);
    ok(`${country}: the bank's text takes the tap's place`, paid(ledger).length === 1 && paid(ledger)[0][2] === 'bank+tap', paid(ledger));
    notificationRows = [tapped(NOON)];
    ledger = await drain(home);
    ok(`${country}: …also when both are read together`, paid(ledger).length === 1 && paid(ledger)[0][2] === 'bank+tap', paid(ledger));
    notificationRows = [tapped(NOON + 60 * MINUTE)];
    ledger = await drain(ledger);
    ok(`${country}: a second coffee an hour later is a second payment`, paid(ledger).length === 2, paid(ledger));
  }

  /* ── A payment app and the bank about one payment (notice-copies.ts) ─────── */
  const from = (pkg, appLabel) => (ts, title, text) => ({ ...bank(ts, title, text), pkg, appLabel });
  const paypal = from('com.paypal.android.p2pmobile', 'PayPal');
  for (const [country, currency, market, app, own, shop, account] of [
    ['DE', 'EUR', 'AE', paypal(NOON, 'PayPal', 'Sie haben 23,40 € an Zalando gezahlt'),
      from('com.starfinanz.smob.android.sfinanzstatus', 'Sparkasse')(NOON + 6 * SECOND, 'Kontowecker', 'Umsatz: -23,40 EUR PayPal Europe S.a.r.l. Zalando'), 'Zalando'],
    ['KR', 'KRW', 'AE', from('com.naverfin.payapp', '네이버페이')(NOON, '네이버페이', '스타벅스에서 6,500원 결제했어요'),
      sms(NOON + 6 * SECOND, '[Web발신]\n신한카드(1234)승인 홍*동 6,500원(일시불)10/12 12:00 네이버페이', '15447200'), /^스타벅스/, 'Card •1234'],
    ['VN', 'VND', 'AE', from('com.mservice.momotransfer', 'MoMo')(NOON, 'MoMo', 'Bạn đã thanh toán thành công 85.000đ cho Highlands Coffee'),
      from('com.VCB', 'Vietcombank')(NOON + 6 * SECOND, 'Thông báo VCB', 'Số dư TK VCB 0123456789 -85,000 VND lúc 12-10-2026 12:00:06. Số dư 4,310,000 VND. Ref MOMO Highlands Coffee'), 'Highlands Coffee'],
    ['AE', 'AED', 'AE', paypal(NOON, 'PayPal', 'You paid AED 27.00 to Costa Coffee'),
      sms(NOON + 6 * SECOND, 'Purchase of AED 27.00 with Debit Card ending 7745 at PAYPAL *COSTACOFFEE, DUBAI. Avl Balance is AED 5,432.10.', 'EmiratesNBD'), /^Costa/i, 'Emirates NBD Debit Card •7745'],
  ]) {
    markets.setActiveMarket(market); markets.setLedgerCurrency(currency, currency === 'KRW' || currency === 'VND' ? 0 : 2); setActiveCountry(country);
    const home = { ...EMPTY, marketId: country, country, reviewTray: emptyAlertReviewTray(),
      ledgerMoney: { schemaVersion: 2, currency, exponent: currency === 'KRW' || currency === 'VND' ? 0 : 2 } };
    const text = own.body !== undefined;
    const readBank = (state) => read(state, text ? [] : [own], text ? [own] : []);
    const readApp = (state) => read(state, [app], []);
    const right = (state) => left(state).length === 1 && (typeof shop === 'string' ? left(state)[0] === shop : shop.test(left(state)[0])) &&
      (!account || state.accounts.find((item) => item.id === state.transactions[0].accountId)?.name === account);
    for (const [name, after] of [['the app first', await readBank(await readApp(home))], ['both in one read', await read(home, text ? [app] : [own, app], text ? [own] : [])],
      ['the bank first', await readApp(await readBank(home))]]) {
      ok(`${country}, ${name}: one payment, under the shop's name${account ? ' and on the card the bank names' : ''}`, right(after), [left(after), after.accounts, after.transactions]);
      const again = await readApp(await readBank(restart(after)));
      ok(`${country}, ${name}: …after a restart and both alerts once more too`, right(again) && again.transactions.length === 1, left(again));
      ok(`${country}, ${name}: …and in a backup`, isValidBackupState(JSON.parse(JSON.stringify(after))));
    }
  }
  inboxRows = []; notificationRows = [];
  markets.setActiveMarket('AE'); markets.setLedgerCurrency('GBP', 2); setActiveCountry('GB');

  /* ── Two payments a minute apart, the first already known from its notice ── */
  // Both texts are read at once: one belongs to that notice, the other is the next payment.
  const zalando = (seconds) => paypal(NOON + seconds * SECOND, 'PayPal', 'You paid £1.75 to Zalando');
  const byCard = (seconds) => app(seconds, 'You paid £1.75 to PAYPAL *ZALANDO with your card ending 1234');
  const viaPaypal = (seconds) => fare(seconds, 'PAYPAL *ZALANDO');
  for (const [name, first, rest, patch] of [
    ['each told by the app and by text', [[byApp(8)], []], [[byApp(29)], [fare(29), fare(75)]]],
    ['…the first filed elsewhere by the person', [[byApp(8)], []], [[byApp(29)], [fare(29), fare(75)]], { category: 'charity', userEdited: true }],
    ['…the first renamed by the person', [[byApp(8)], []], [[byApp(29)], [fare(29), fare(75)]], { title: 'Mine', titleEdited: true, userEdited: true }],
    ['…the first corrected to £2.25 by the person', [[byApp(8)], []], [[byApp(29)], [fare(29), fare(75)]], { amountFils: 225, announcedFils: 175, userEdited: true }],
    ['…the app writes the shop shorter', [[byApp(8, 'TFL')], []], [[byApp(29, 'TFL')], [fare(29), fare(75)]]],
    ['PayPal told of the first', [[zalando(0)], []], [[], [viaPaypal(39), viaPaypal(47)]]],
    ['…under a name the person gave it', [[zalando(0)], []], [[], [viaPaypal(39), viaPaypal(47)]], { title: 'Mine', titleEdited: true, userEdited: true }],
    ['PayPal and the bank\'s app told of the first', [[zalando(0), byCard(5)], []], [[], [viaPaypal(39), viaPaypal(47)]]],
  ]) {
    const before = await scanned([first]); before.transactions = before.transactions.map((item) => ({ ...item, ...patch }));
    const state = await scanned([rest], before);
    ok(`two payments, ${name}: both stay`, same([before.transactions.length, state.transactions.length, state.reviewTray.pending.length], [1, 2, 0]), [left(before), left(state)]);
    const again = await scanned([rest], restart(state));
    ok('…also after a restart and both texts once more', same(left(again), left(state)), left(again));
  }

  // PayPal names no card. The bank's text of that payment does, so a tap of another card in the same read is no question.
  const byOtherCard = await scanned([[[zalando(0)], []], [[till(80, 'Pret')], [barclays(55, '£1.75', 'PAYPAL *ZALANDO', ' on 12/10/2026 with card ending 9876.')]]]);
  ok('PayPal, the bank\'s text about it and a tap of another card: two payments, no question', same([byOtherCard.transactions.length, byOtherCard.reviewTray.pending.length], [2, 0]), left(byOtherCard));
  // An open question is about one payment. Another one there, minutes before or after it, is not that payment's text.
  const other = (seconds) => app(seconds, 'You paid £1.75 to TFL TRAVEL with your card ending 9876');
  const otherText = (seconds) => barclays(seconds, '£1.75', 'TFL TRAVEL', ' on 12/10/2026 with card ending 9876.');
  const lunch = { id: 'typed', type: 'expense', amountFils: 175, category: 'dining', accountId: 'cash', title: 'Lunch', date: '2026-10-12', source: 'manual' };
  for (const [name, before, scans, want] of [
    ['its own text, then the next payment\'s', withCard, [[[], [fare(0)]], [[other(42)], []], [[], [otherText(72)]], [[], [otherText(191)]]], ['TFL TRAVEL', 'TFL TRAVEL', '?']],
    ['the text of an earlier payment, read late', { ...withCard, transactions: [lunch] }, [tap(700), [[], [fare(30)]]], ['Lunch', '?', '?']],
  ]) {
    const state = await scanned(scans, before);
    ok(`an open question and ${name}: nothing is lost`, same(left(state), want), left(state));
    const again = await scanned(together(scans), restart(state));
    ok('…also after a restart and everything once more', same(left(again), left(state)), left(again));
  }

  /* ── A long ledger and a long inbox stay quick ──────────────────────────── */
  const many = Array.from({ length: 20000 }, (_, i) => ({ ...bankRow, id: `b${i}`, ts: NOON - i * 7 * MINUTE, smsKey: `s${NOON - i * 7 * MINUTE}-450` }));
  const taps = Array.from({ length: 1500 }, (_, i) => ({ ...tapRow, id: `t${i}`, ts: NOON - i * 60 * MINUTE - 31 * SECOND, amountFils: 100000 + i }));
  const inbox = Array.from({ length: 5000 }, (_, i) => row({ amountFils: 450, smsTs: NOON - i * 7 * MINUTE }));
  const started = Date.now();
  pairWalletTaps(inbox, { ...EMPTY, transactions: [...many, ...taps] });
  ok('20,000 payments, 1,500 waiting taps and 5,000 texts are compared in under a second', Date.now() - started < 1000, Date.now() - started);

  console.log(`wallet-tap-pairs: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
