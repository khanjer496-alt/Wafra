// One payment, told again when the money leaves the account: "authorised",
// then "booked"; PayPal's notice, then the bank's direct debit for PayPal. End
// to end through the Android capture path: notification queue and SMS inbox ->
// scanInbox -> buildImportPlan -> ledger.
//
// Every message is written for this test; no text comes from anyone's phone.
const fs = require('fs');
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
const { currencyMinorUnits } = require('./build/currency-metadata.js');
const { scanInbox } = require('./build/auto-import.js');
const { buildImportPlan } = require('./build/import-plan.js');
const { materializeImportBatch, applyMaterializedImportBatch } = require('./build/ledger-import.js');
const { reconcileCaptureDuplicates } = require('./build/dedupe.js');
const { applyHealPatch } = require('./build/heal.js');
const { isValidBackupState } = require('./build/backup-validation.js');
const { awaitsBooking, bookingOf, sameMoneyOut, BOOKED_WITHIN_MS } = require('./build/booked-payments.js');

const NOON = new Date(2026, 9, 12, 12, 0, 0).getTime();
const SECOND = 1000; const MINUTE = 60 * SECOND; const HOUR = 60 * MINUTE; const DAY = 24 * HOUR;

/** A ledger of one country, its regional reader and its own money. */
function ledgerOf(country, currency) {
  const marketId = country === 'AE' || country === 'SA' ? country : 'ZZ';
  markets.setActiveMarket(marketId);
  const exponent = currencyMinorUnits(currency);
  markets.setLedgerCurrency(currency, exponent);
  setActiveCountry(country);
  return {
    hydrated: true, privateMode: false, captureOptOut: false, accounts: [], transactions: [], budgets: [], bills: [], goals: [], cardDues: [],
    accountHints: {}, merchantOverrides: {}, billAliases: {}, knownBanks: [], lastScanTs: 0, parserVersion: 0, marketId, country,
    ledgerMoney: { schemaVersion: 2, currency, exponent }, reviewTray: { schemaVersion: 1, pending: [], tombstones: [] },
  };
}

let ids = 0; let captures = 0; let questions = [];
/** What the phone does with everything that has come: reads it, plans, and adds. */
async function drain(state, { notices = [], texts = [], now = NOON + 12 * DAY, as = (row) => row } = {}) {
  notificationRows = notices; inboxRows = texts;
  const scan = await scanInbox(0, {}, undefined, 'en-GB', {});
  const plan = buildImportPlan(scan.parsed.map(as), state, scan.newestTs, new Date(now), scan.declined);
  questions = plan.walletNearMatches ?? [];
  notificationRows = []; inboxRows = [];
  return applyMaterializedImportBatch(state, materializeImportBatch(plan.batch, state, (prefix) => `${prefix}-${++ids}`));
}
const push = (ts, appLabel, text, title = '') => ({ id: `00000000-0000-4000-8000-${String(++captures).padStart(12, '0')}`,
  pkg: `com.example.${appLabel.normalize('NFKD').toLowerCase().replace(/[^a-z]/g, '') || 'bank'}.mobile`, appLabel, title, text, ts });
const wallet = (ts, title, text) => ({ ...push(ts, 'Google Wallet', text, title), pkg: 'com.google.android.apps.walletnfcrel' });
const sms = (date, body, address = 'BARCLAYS') => ({ id: ++captures, date, body, address });
const spent = (state) => state.transactions.filter((row) => row.type === 'expense').map((row) => [row.title, row.amountFils, row.unbooked === true ? 'waits' : 'booked']);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

(async () => {
  /* ── Twenty-six banks that write twice ──────────────────────────────────── */
  const pairs = fs.readFileSync(path.join(__dirname, '../parser-global-eval/world/review/20-authorised-then-booked.txt'), 'utf8')
    .split('\n').filter((line) => line && !line.startsWith('#')).map((line) => line.split('|'));
  ok('the file still holds its pairs', pairs.length >= 26, pairs.length);
  // The Japanese card's first alert is a plain notice of use, as every payment's is, and its second writes the shop in other
  // letters. The Australian booking runs the shop and the card together, so its shop is not read and the person says.
  const TWO_ROWS = new Set(['JP']); const QUESTION = new Set(['AU']);
  for (const [country, currency, app, first, second] of pairs) {
    for (const [name, gap] of [['a minute', MINUTE], ['two days', 2 * DAY]]) {
      const empty = ledgerOf(country, currency);
      let state = await drain(empty, { notices: [push(NOON, app, first)] });
      const before = state.transactions.length;
      state = await drain(state, { notices: [push(NOON + gap, app, second)] });
      const rows = spent(state);
      const expected = TWO_ROWS.has(country) ? 2 : 1; const asks = QUESTION.has(country) ? 1 : 0;
      ok(`${country} ${app}: authorised, booked ${name} later is ${asks ? 'a question' : expected === 1 ? 'one payment' : 'two rows'}`,
        rows.length === expected && before === 1 && (expected === 2 || asks || rows[0][2] === 'booked') && questions.length === asks,
        { rows, before, questions: questions.length });
    }
  }

  {
    // Rakuten's flash notice comes at once and has only the amount. The full one names the shop some days later.
    let state = await drain(ledgerOf('JP', 'JPY'), { notices: [push(NOON, '楽天カード', '【速報版】カード利用のお知らせ 利用日 2026/10/12 利用金額 4,560円')] });
    ok('a flash notice is a payment without a shop, and waits', same(spent(state).map((row) => row.slice(1)), [[4560, 'waits']]), spent(state));
    state = await drain(state, { notices: [push(NOON + 3 * DAY, '楽天カード', 'カード利用のお知らせ 利用日 2026/10/12 利用先 ローソン 利用金額 4,560円')] });
    ok('…the full one gives it its shop', same(spent(state), [['ローソン', 4560, 'booked']]) && state.transactions[0].date === '2026-10-12', spent(state));
  }

  /* ── PayPal, and other apps that take the money later ───────────────────── */
  for (const [country, currency, app, first, bank, second, title] of [
    ['GB', 'GBP', 'PayPal', 'You paid £23.40 to Zalando', 'Barclays', '£23.40 paid to PAYPAL PAYMENT', 'Zalando'],
    ['GB', 'GBP', 'PayPal', 'You authorised a payment of £23.40 GBP to Zalando', 'Lloyds', 'Direct Debit: £23.40 to PAYPAL', 'Zalando'],
    ['DE', 'EUR', 'PayPal', 'Sie haben 23,40 € an Zalando gezahlt', 'DKB', '-23,40 EUR PayPal Europe S.a.r.l. et Cie', 'Zalando'],
    ['FR', 'EUR', 'PayPal', 'Vous avez payé 23,40 € à Fnac', 'Boursobank', 'Prélèvement PAYPAL EUROPE : -23,40 €', 'Fnac'],
    ['US', 'USD', 'Venmo', 'You paid $12.40 to Blue Bottle Coffee', 'Bank of America', 'Debit of $12.40 to VENMO posted to your checking account - 1234', 'Blue Bottle Coffee'],
    ['DE', 'EUR', 'Klarna', 'Du hast 23,40 € an H&M bezahlt', 'DKB', '-23,40 EUR Klarna Bank AB', 'H&M'],
    ['CH', 'CHF', 'TWINT', 'Zahlung an Coop: CHF 23.40', 'UBS', 'TWINT Belastung CHF 23.40', 'Coop'],
    ['DK', 'DKK', 'MobilePay', 'Du har betalt 50,00 kr. til Netto', 'Danske Bank', 'MobilePay Netto -50,00 kr.', 'Netto'],
  ]) {
    let state = await drain(ledgerOf(country, currency), { notices: [push(NOON, app, first)] });
    ok(`${country}: ${app}'s notice makes the row and waits for the bank`, same(spent(state).map((row) => row[2]), ['waits']) && spent(state)[0][0] === title, spent(state));
    state = await drain(state, { notices: [push(NOON + 2 * DAY + 5 * HOUR, bank, second)] });
    ok(`${country}: ${bank}'s line for ${app} two days later is that payment`, state.transactions.length === 1 && spent(state)[0][0] === title && spent(state)[0][2] === 'booked' && questions.length === 0, spent(state));
    ok('…the row keeps the day it was paid', state.transactions[0].date === '2026-10-12', state.transactions[0].date);
  }
  {
    const paypal = (ts, amount, shop) => push(ts, 'PayPal', `You paid £${amount} to ${shop}`);
    let state = await drain(ledgerOf('GB', 'GBP'), { notices: [paypal(NOON, '23.40', 'Zalando')] });
    let next = await drain(state, { notices: [push(NOON + 2 * DAY, 'Barclays', '£23.40 paid to PAYPAL *SPOTIFY')] });
    {
      // 1.0.8 kept neither the app nor that the bank's own word was still to come.
      const { transactions: [{ noticeApp: _app, unbooked: _waits, ...row }], ...ledger } = await drain(ledgerOf('GB', 'GBP'), { notices: [paypal(NOON, '23.40', 'Zalando')] });
      const old = { ...ledger, transactions: [row] };
      const asked = await drain(old, { texts: [sms(NOON + DAY, 'Barclays: £23.40 paid to PAYPAL PAYMENT')] });
      ok('the bank\'s line for a PayPal payment of before the update is asked about', asked.transactions.length === 1 && questions.length === 1, spent(asked));
      const other = await drain(old, { texts: [sms(NOON + DAY, 'Barclays: £23.40 paid to ZALANDO')] });
      ok('…a line that does not name PayPal is another payment', other.transactions.length === 2 && questions.length === 0, spent(other));
    }
    ok('another shop behind PayPal is another payment', next.transactions.length === 2, spent(next));
    next = await drain(state, { notices: [push(NOON + 2 * DAY, 'Barclays', '£23.40 paid to TESCO')] });
    ok('a line that does not name PayPal is another payment', next.transactions.length === 2, spent(next));
    next = await drain(state, { notices: [push(NOON + 2 * DAY, 'Barclays', '£23.45 paid to PAYPAL PAYMENT')] });
    ok('another amount is another payment', next.transactions.length === 2, spent(next));
    next = await drain(state, { notices: [push(NOON + 9 * DAY, 'Barclays', '£23.40 paid to PAYPAL PAYMENT')] });
    ok('nine days later is another payment', next.transactions.length === 2, spent(next));
    next = await drain(state, { notices: [paypal(NOON + DAY, '23.40', 'Zalando')] });
    ok('PayPal again is another payment', next.transactions.length === 2, spent(next));
    next = await drain(next, { notices: [push(NOON + 2 * DAY, 'Barclays', '£23.40 paid to PAYPAL PAYMENT'), push(NOON + 3 * DAY, 'Barclays', '£23.40 paid to PAYPAL PAYMENT')] });
    ok('…and each has its own debit', next.transactions.length === 2 && spent(next).every((row) => row[2] === 'booked'), spent(next));
    next = await drain(next, { notices: [push(NOON + 4 * DAY, 'Barclays', '£23.40 paid to PAYPAL PAYMENT')] });
    ok('a third debit is a payment PayPal did not tell of', next.transactions.length === 3, spent(next));

    // The debit is told by the bank's app and by its text.
    next = await drain(state, { notices: [push(NOON + 2 * DAY, 'Barclays', '£23.40 paid to PAYPAL PAYMENT')] });
    next = await drain(next, { texts: [sms(NOON + 2 * DAY + 20 * SECOND, 'Barclays: A Direct Debit of £23.40 to PAYPAL left your account ending 1234.')] });
    ok('the text about the same debit adds nothing', next.transactions.length === 1, spent(next));
    next = await drain(state, { notices: [push(NOON + 2 * DAY, 'Barclays', '£23.40 paid to PAYPAL PAYMENT')],
      texts: [sms(NOON + 2 * DAY + 20 * SECOND, 'Barclays: A Direct Debit of £23.40 to PAYPAL left your account ending 1234.')] });
    ok('…nor when both come in one scan', next.transactions.length === 1, spent(next));
  }

  /* ── Money sent, and the word that it is there ──────────────────────────── */
  {
    const outgoing = (state) => state.transactions.filter((row) => row.type === 'expense').length;
    const app = (name) => (ts, text) => ({ notices: [push(ts, name, text)] });
    const text = (ts, body) => ({ texts: [sms(ts, body, 'HBL')] });
    for (const [name, country, currency, send, first, arrive, second, gap, rows, asked] of [
      ['Wise says that the money is there', 'GB', 'GBP', app('Wise'), 'You sent £200.00 to Maria Lopez', app('Wise'), 'Your £200.00 transfer to Maria Lopez has arrived', HOUR, 1, 0],
      ['…three days later too', 'GB', 'GBP', app('Wise'), 'You sent £200.00 to Maria Lopez', app('Wise'), 'Your £200.00 transfer to Maria Lopez has arrived', 3 * DAY, 1, 0],
      ['…after a week it is the next one', 'GB', 'GBP', app('Wise'), 'You sent £200.00 to Maria Lopez', app('Wise'), 'Your £200.00 transfer to Maria Lopez has arrived', 7 * DAY, 2, 0],
      ['money for another company that arrived', 'GB', 'GBP', app('Wise'), 'You sent £200.00 to Northshop Ltd', app('Wise'), 'Your £200.00 transfer to Harbour Books Ltd has arrived', HOUR, 2, 0],
      ['a bank\'s texts at both ends', 'PK', 'PKR', text, 'Rs 5,000.00 debited from A/c XX1234 to Ayesha Khan', text, 'Rs 5,000.00 has been credited to the beneficiary account of Ayesha Khan', 40 * MINUTE, 1, 0],
      ['a card at a shop, then money that arrived', 'GB', 'GBP', app('Monzo'), 'You spent £200.00 at NORTHSHOP with card ending 1234', app('Monzo'), 'Your £200.00 transfer to Maria Lopez has arrived', HOUR, 2, 0],
    ]) {
      let state = await drain(ledgerOf(country, currency), send(NOON, first));
      ok(`${name}: the first message makes a row`, outgoing(state) === 1 && state.transactions.length === 1, spent(state));
      const [early, late] = [send(NOON, first), arrive(NOON + gap, second)];
      state = await drain(state, late);
      ok(`${name}: ${rows === 1 ? 'one payment' : 'two rows'}`, state.transactions.length === rows && questions.length === asked, { rows: spent(state), questions: questions.length });
      const together = await drain(ledgerOf(country, currency), { notices: [...early.notices ?? [], ...late.notices ?? []], texts: [...early.texts ?? [], ...late.texts ?? []] });
      ok(`${name}: the same when both are read at once`, together.transactions.length === rows, spent(together));
    }
  }

  /* ── The next payment at that price, soon after a late word or a second notice ── */
  {
    // T the bank's text, A its app, P PayPal, W the phone's wallet. The number is the second, then come the shop and the card.
    const TELLS = {
      T: (ts, shop, last4) => ({ texts: [sms(ts, `Barclays: You paid £1.75 to ${shop} on 12/10/2026 with card ending ${last4}.`)] }),
      A: (ts, shop, last4) => ({ notices: [push(ts, 'Barclays', `You paid £1.75 to ${shop} with your card ending ${last4}`)] }),
      P: (ts, shop) => ({ notices: [push(ts, 'PayPal', `You paid £1.75 to ${shop}`)] }),
      W: (ts, shop) => ({ notices: [wallet(ts, shop, '£1.75 with Visa •••• 1234')] }),
      // H the bank's app when it has only authorised the payment, C a text that prints the second it was paid.
      H: (ts, shop, last4) => ({ notices: [push(ts, 'Barclays', `£1.75 authorised at ${shop} on your card ending ${last4}`)] }),
      C: (ts, shop, last4) => ({ texts: [sms(ts, `Barclays: You paid £1.75 to ${shop} on 12/10/2026 12:00:00 with card ending ${last4}.`)] }),
    };
    const edited = (patch) => (state) => ({ ...state, transactions: state.transactions.map((row) => ({ ...row, ...patch, userEdited: true,
      ...(patch.title ? { titleEdited: true } : {}), ...(patch.amountFils ? { announcedFils: row.amountFils } : {}) })) });
    const [COSTA, BOOTS, PAYPAL] = [['COSTA COFFEE', '1234'], ['BOOTS UK', '5678'], ['PAYPAL *ZALANDO', '1234']];
    for (const [name, steps, expected] of [
      ['a text, and the bank\'s app three minutes late', [[['T', 0, ...COSTA]], [['A', 190, ...COSTA]]], [1, 0]],
      ['…then a text of another shop and card', [[['T', 0, ...COSTA]], [['A', 190, ...COSTA]], [['T', 250, ...BOOTS]]], [2, 0]],
      ['…then a text of that shop: the person says', [[['T', 0, ...COSTA]], [['A', 190, ...COSTA]], [['T', 250, ...COSTA]]], [1, 1]],
      ['PayPal, the bank\'s app the next day, then a text of another shop and card', [[['P', 0, 'Zalando']], [['A', 90_000, ...PAYPAL]], [['T', 90_050, ...BOOTS]]], [2, 0]],
      ['PayPal, the bank\'s text the next day, then its app about another shop and card', [[['P', 0, 'Zalando']], [['T', 90_000, ...PAYPAL]], [['A', 90_050, ...BOOTS]]], [2, 0]],
      ['PayPal, then the bank\'s app and its text', [[['P', 0, 'Zalando']], [['A', 90_000, ...PAYPAL]], [['T', 90_050, ...PAYPAL]]], [1, 0]],
      ['…and one more text within that minute', [[['P', 0, 'Zalando']], [['A', 90_000, ...PAYPAL]], [['T', 90_020, ...PAYPAL], ['T', 90_050, ...PAYPAL]]], [2, 0]],
      ['PayPal twice in three minutes, the first text between them, then the second', [[['P', 0, 'Zalando'], ['T', 27, ...PAYPAL], ['P', 125, 'Zalando']], [['T', 166, ...PAYPAL]]], [2, 0]],
      ['PayPal twice in three minutes, then both texts in one read', [[['P', 0, 'Zalando']], [['P', 150, 'Zalando']], [['T', 54, ...PAYPAL], ['T', 181, ...PAYPAL]]], [2, 0]],
      ['PayPal, given another category by hand, its text, and the next payment by text', [[['P', 0, 'Zalando']], 'edit', [['T', 10, ...PAYPAL]], [['T', 1400, ...PAYPAL]]], [2, 0]],
      ['a tap no bank told of, then a tap with the bank\'s notice', [[['W', 0, 'Costa']], [['W', 200, 'Costa'], ['A', 201, ...COSTA]]], [2, 0]],
      // Wafra may not be opened for days. Then the payment and its booking are read together, and the booking is still the later one.
      ['PayPal and the bank\'s text of the next day, in one read', [[['P', 0, 'Zalando'], ['T', 90_000, ...PAYPAL]]], [1, 0]],
      ['PayPal and the bank\'s text and app of the next day, in one read', [[['P', 0, 'Zalando'], ['T', 90_000, ...PAYPAL], ['A', 90_030, ...PAYPAL]]], [1, 0]],
      ['PayPal twice and one text of the next day, in one read', [[['P', 0, 'Zalando'], ['P', 4000, 'Zalando'], ['T', 90_000, ...PAYPAL]]], [2, 0]],
      ['authorised, and booked by text three days later, in one read', [[['H', 0, ...COSTA], ['T', 260_000, ...COSTA]]], [1, 0]],
      ['a tap and its text 20 minutes later, in one read: the person says', [[['W', 0, 'Costa'], ['T', 1200, ...COSTA]]], [1, 1]],
      ['…one by one the same', [[['W', 0, 'Costa']], [['T', 1200, ...COSTA]]], [1, 1]],
      ['a tap, and five minutes later the same price on that card at a shop of another name: the person says', [[['W', 0, 'Blue Cup']], [['T', 300, 'SUMUP BC LTD', '1234']]], [1, 1]],
      ['…on another card it is another payment', [[['W', 0, 'Blue Cup']], [['T', 300, 'SUMUP BC LTD', '5678']]], [2, 0]],
      ['…half an hour later too, for no bank has told of the tap yet', [[['W', 0, 'Blue Cup']], [['T', 1800, 'SUMUP BC LTD', '1234']]], [1, 1]],
      ['…three hours later it is another payment', [[['W', 0, 'Blue Cup']], [['T', 10_800, 'SUMUP BC LTD', '1234']]], [2, 0]],
      // A tap comes at the till, so one that comes long after the bank's alert is most likely the next coffee.
      ['a text, and a tap at that shop eleven minutes later: the person says', [[['T', 0, ...COSTA]], [['W', 700, 'Costa']]], [1, 1]],
      ['…an hour later it is the next coffee', [[['T', 0, ...COSTA]], [['W', 4200, 'Costa']]], [2, 0]],
      // Banks' texts can be held up.
      ['the bank\'s app, and its text 25 minutes later: the person says', [[['A', 0, ...COSTA]], [['T', 1500, ...COSTA]]], [1, 1]],
      ['…a text that prints the time of the notice is surely the same', [[['A', 0, ...COSTA]], [['C', 1500, ...COSTA]]], [1, 0]],
      ['…also five hours later', [[['A', 0, ...COSTA]], [['C', 18_000, ...COSTA]]], [1, 0]],
      ['…a text of another shop is another payment', [[['A', 0, ...COSTA]], [['T', 1500, 'BOOTS UK', '1234']]], [2, 0]],
      ['the bank\'s app, renamed by hand, and its text six minutes later: the person says', [[['A', 0, ...COSTA]], edited({ title: 'Breakfast' }), [['T', 360, ...COSTA]]], [1, 1]],
      ['…marked as a transfer by hand: the person says', [[['A', 0, ...COSTA]], edited({ isTransfer: true }), [['T', 360, ...COSTA]]], [1, 1]],
      ['app and text of one coffee, and 25 minutes later app and text of the next', [[['A', 0, ...COSTA], ['T', 20, ...COSTA]], [['A', 1500, ...COSTA]], [['T', 1520, ...COSTA]]], [2, 0]],
      // Only the app said "authorised". What app and text both tell of the next day may be the next purchase there.
      ['authorised, and the next day a payment that app and text tell of: the person says', [[['H', 0, ...COSTA]], [['A', 86_400, ...COSTA]], [['T', 86_420, ...COSTA]]], [1, 1]],
      ['…told by the app alone it is the booking', [[['H', 0, ...COSTA]], [['A', 86_400, ...COSTA]]], [1, 0]],
      ['authorised at Costa, a payment at Boots on that card, and Costa booked in the same read', [[['H', 0, ...COSTA]], [['T', 90_000, 'BOOTS UK', '1234'], ['A', 91_000, ...COSTA]]], [1, 1]],
      // The person has halved the amount or given it another name. The bank still books what it said.
      ['PayPal, the amount corrected by hand, and the bank\'s text', [[['P', 0, 'Zalando']], edited({ amountFils: 90 }), [['T', 90_000, ...PAYPAL]]], [1, 0]],
      ['authorised, the amount corrected by hand, and booked', [[['H', 0, ...COSTA]], edited({ amountFils: 90 }), [['A', 90_000, ...COSTA]]], [1, 0]],
      ['PayPal, renamed by hand, and the bank\'s plain line', [[['P', 0, 'Zalando']], edited({ title: 'New shoes' }), [['T', 90_000, 'PAYPAL PAYMENT', '1234']]], [1, 0]],
      ['…a line that names a shop: the person says', [[['P', 0, 'Zalando']], edited({ title: 'New shoes' }), [['T', 90_000, 'PAYPAL *SPOTIFY', '1234']]], [1, 1]],
    ]) {
      let state = ledgerOf('GB', 'GBP'); let asked = 0;
      for (const step of steps) {
        if (step === 'edit') { state = edited({ category: 'charity' })(state); continue; }
        if (typeof step === 'function') { state = step(state); continue; }
        const alerts = step.map(([who, second, shop, last4]) => TELLS[who](NOON + second * SECOND, shop, last4));
        state = await drain(state, { notices: alerts.flatMap((alert) => alert.notices ?? []), texts: alerts.flatMap((alert) => alert.texts ?? []) });
        asked += questions.length;
      }
      ok(`${name}: ${expected[0]} on the ledger, ${expected[1]} asked`, same([state.transactions.length, asked], expected), { rows: spent(state), asked });
    }
  }

  {
    // UAE and Saudi banks book nothing days later, but their texts can be slow too.
    const tap = (ts, amount = 'AED 23.00') => wallet(ts, 'Lulu Hypermarket', `${amount} with Visa •••• 1234`);
    const told = (ts, shop = 'LULU HYPERMARKET') => sms(ts, `AED 23.00 was spent at ${shop} on your Debit Card ending 1234 on 12/10/2026.`, 'ADCB');
    let state = await drain(ledgerOf('AE', 'AED'), { notices: [tap(NOON)] });
    let next = await drain(state, { texts: [told(NOON + 20 * MINUTE)] });
    ok('AE: a text 20 minutes after the tap is asked about', next.transactions.length === 1 && questions.length === 1, spent(next));
    next = await drain(state, { texts: [told(NOON + 3 * HOUR)] });
    ok('…three hours later it is another payment', next.transactions.length === 2 && questions.length === 0, spent(next));
    // Paid by card with the phone, and four minutes later by M-PESA.
    state = await drain(ledgerOf('KE', 'KES'), { notices: [wallet(NOON, 'Carrefour', 'KES 450.00 with Visa •••• 1234'), push(NOON + 8 * SECOND, 'KCB', 'KES 450.00 spent at CARREFOUR on card ending 1234')] });
    ok('KE: a tap and the bank\'s notice are one row', state.transactions.length === 1, spent(state));
    next = await drain(state, { notices: [push(NOON + 4 * MINUTE, 'M-PESA', 'You have paid KES 450.00 to CARREFOUR')] });
    ok('…M-PESA to that shop four minutes later is another payment', next.transactions.length === 2, spent(next));
  }

  /* ── The same purchase every day ────────────────────────────────────────── */
  {
    const authorised = (ts) => push(ts, 'Barclays', '£3.50 at Costa authorised on your card ending 1234');
    const booked = (ts) => push(ts, 'Barclays', '£3.50 paid to COSTA COFFEE 3021 from card ending 1234');
    const notices = [];
    for (let day = 0; day < 5; day++) { notices.push(authorised(NOON + day * DAY)); notices.push(booked(NOON + day * DAY + 26 * HOUR)); }
    let state = ledgerOf('GB', 'GBP');
    for (const notice of [...notices].sort((a, b) => a.ts - b.ts)) state = await drain(state, { notices: [notice] });
    ok('five mornings, five coffees, read one by one', state.transactions.length === 5 && spent(state).every((row) => row[2] === 'booked') && questions.length === 0, spent(state));
    state = await drain(ledgerOf('GB', 'GBP'), { notices });
    ok('…and read in one go', state.transactions.length === 5 && spent(state).every((row) => row[2] === 'booked') && questions.length === 0, spent(state));

    state = await drain(ledgerOf('GB', 'GBP'), { notices: [authorised(NOON), authorised(NOON + 3 * HOUR)] });
    ok('two authorisations are two payments', state.transactions.length === 2, spent(state));
    state = await drain(state, { notices: [booked(NOON + DAY), booked(NOON + DAY + 5 * SECOND)] });
    ok('…also when the bank books both at once', state.transactions.length === 2, spent(state));
  }

  /* ── Texts ──────────────────────────────────────────────────────────────── */
  {
    const first = sms(NOON, 'Barclays: £45.60 at Tesco authorised on your card ending 1234.');
    const second = sms(NOON + 2 * DAY, 'Barclays: £45.60 paid to TESCO STORES 3021 from card ending 1234.');
    let state = await drain(ledgerOf('GB', 'GBP'), { texts: [first] });
    ok('a text that says authorised waits', same(spent(state).map((row) => row[2]), ['waits']), spent(state));
    state = await drain(state, { texts: [first, second] });
    ok('the same card and shop two days later: one payment', state.transactions.length === 1 && spent(state)[0][2] === 'booked' && questions.length === 0, spent(state));
    ok('reading the inbox again changes nothing', same(spent(await drain(state, { texts: [first, second] })), spent(state)) && questions.length === 0, spent(state));
    const older = { ...state, parserVersion: 0, lastScanTs: 0 };
    ok('…nor after an update', same(spent(await drain(older, { texts: [first, second] })), spent(state)) && questions.length === 0);
    const saved = JSON.parse(JSON.stringify(state)); saved.transactions = reconcileCaptureDuplicates(saved.transactions);
    ok('…nor a restart', same(spent(await drain(saved, { texts: [first, second] })), spent(state)));

    state = await drain(ledgerOf('GB', 'GBP'), { texts: [first] });
    let next = await drain(state, { texts: [first, sms(NOON + 2 * DAY, 'Barclays: £45.60 paid to TESCO STORES 3021 from card ending 9876.')] });
    ok('another card is another payment', next.transactions.length === 2 && questions.length === 0, spent(next));
    next = await drain(state, { texts: [first, sms(NOON + 2 * DAY, 'Barclays: £45.60 paid to SHELL from card ending 1234.')] });
    ok('the same card but another shop asks', next.transactions.length === 1 && questions.length === 1 && questions[0].walletTransactionId === state.transactions[0].id &&
      questions[0].review.attentionReason === 'possible-same-payment', { rows: spent(next), questions });
    next = await drain(state, { texts: [first, sms(NOON + 2 * DAY, 'Barclays: You paid £45.60 to TESCO STORES 3021.')] });
    ok('no card to compare: the same shop asks', next.transactions.length === 1 && questions.length === 1, { rows: spent(next), questions: questions.length });
    next = await drain(state, { texts: [first, sms(NOON + 2 * DAY, 'Barclays: You paid £45.60 to SHELL.')] });
    ok('no card and another shop is another payment', next.transactions.length === 2 && questions.length === 0, spent(next));
    ok('a backup with a waiting row is accepted', isValidBackupState(JSON.parse(JSON.stringify(state))));
    ok('…and one that says anything else there is not', !isValidBackupState({ ...state, transactions: state.transactions.map((row) => ({ ...row, unbooked: 'yes' })) }));

    // The person has renamed the row and moved it to another category.
    const edited = { ...state, transactions: state.transactions.map((row) => ({ ...row, title: 'Tesco big shop', category: 'groceries', userEdited: true })) };
    next = await drain(edited, { texts: [first, second] });
    ok('a row the person edited stays as they left it, and is booked', next.transactions.length === 1 && same(spent(next), [['Tesco big shop', 4560, 'booked']]), spent(next));
  }

  /* ── A phone wallet's tap, and a bank that only tells of bookings ───────── */
  {
    let state = await drain(ledgerOf('DE', 'EUR'), { notices: [wallet(NOON, 'Rewe', '23,40 € mit Visa •••• 1234')] });
    ok('the tap is a payment of its own', state.transactions.length === 1 && state.transactions[0].walletTap === true, state.transactions[0]);
    let next = await drain(state, { notices: [push(NOON + 20 * HOUR, 'DKB', '-23,40 EUR REWE Markt GmbH')] });
    ok('the bank\'s line for that shop the next day asks', next.transactions.length === 1 && questions.length === 1, { rows: spent(next), questions: questions.length });
    next = await drain(state, { notices: [push(NOON + 20 * HOUR, 'DKB', '-23,40 EUR Shell')] });
    ok('another shop is another payment', next.transactions.length === 2 && questions.length === 0, spent(next));
    state = await drain(ledgerOf('AE', 'AED'), { notices: [wallet(NOON, 'Costa Coffee', 'AED 23.40 with Visa •••• 1234')] });
    next = await drain(state, { texts: [sms(NOON + 20 * HOUR, 'Purchase of AED 23.40 with Debit Card ending 1234 at COSTA COFFEE, DUBAI. Avl Balance is AED 1,250.10.', 'EmiratesNBD')] });
    ok('a UAE bank tells of every payment at once, so there the next day\'s coffee is a new one', next.transactions.length === state.transactions.length + 1 && questions.length === 0, spent(next));
  }

  {
    // An iPhone's Apple Pay row, and the bank's texts about it: at once, or only when it books the payment. A text binds to
    // such a row by itself only when the bank and the kind of card are known, as they are for the banks with a grammar of their own.
    const known = (row) => ({ ...row, bankHint: 'Barclays', card: { ...row.card, kind: 'debit' } });
    const applePay = { id: 'w1', type: 'expense', amountFils: 4560, category: 'groceries', accountId: 'visa', title: 'Tesco', date: '2026-10-12', ts: NOON,
      source: 'sms', smsKey: `apple_pay_review_source_${'a1'.repeat(16)}`, captureInstrument: { last4: '1234', kind: 'unknown' } };
    const home = { ...ledgerOf('GB', 'GBP'), transactions: [applePay],
      accounts: [{ id: 'visa', name: 'Barclays Debit Card •1234', kind: 'card', cardType: 'debit', bankName: 'Barclays', last4: '1234', balanceFils: 0 }] };
    let state = await drain(home, { texts: [sms(NOON + 30 * SECOND, 'Barclays: £45.60 at TESCO authorised on your debit card ending 1234.')], as: known });
    ok('the bank\'s text binds to the Apple Pay row, and its booking may still come', state.transactions.length === 1 && state.transactions[0].walletBound === true &&
      state.transactions[0].unbooked === true && questions.length === 0, { rows: state.transactions, questions });
    state = await drain(state, { texts: [sms(NOON + 2 * DAY, 'Barclays: £45.60 paid to TESCO STORES 3021 from debit card ending 1234.')] });
    ok('…and then it is that row\'s', state.transactions.length === 1 && state.transactions[0].unbooked === undefined && questions.length === 0, { rows: spent(state), questions });
    state = await drain(home, { texts: [sms(NOON + 2 * DAY, 'Barclays: £45.60 paid to TESCO STORES 3021 from debit card ending 1234.')] });
    ok('a bank that only tells of the booking: the person is asked', state.transactions.length === 1 && questions.length === 1 && questions[0].walletTransactionId === 'w1', { rows: spent(state), questions });
  }

  /* ── An app that pays from a bank account, and the bank's own word ───────── */
  {
    const listed = (state) => state.transactions.map((row) => `${row.type === 'income' ? '+' : '-'}${row.amountFils} ${row.title.toLowerCase()}${row.isTransfer ? ' (transfer)' : ''}`);
    const alert = ([channel, from, text, title = ''], ts) => channel === 'push' ? { notices: [push(ts, from, text, title)] } : { texts: [sms(ts, text, from)] };
    const both = (...alerts) => ({ notices: alerts.flatMap((one) => one.notices ?? []), texts: alerts.flatMap((one) => one.texts ?? []) });
    const HDFC = (who, amount = 250) => ['sms', 'VM-HDFCBK', `Sent Rs.${amount}.00 From HDFC Bank A/C *1234 To ${who} On 12/10/26 Ref 628412345678 Not You? Call 18002586161`];
    const KUMAR = ['push', 'PhonePe', '₹250 paid to Kumar Stores', 'Payment successful'];
    const one = [
      ['IN', 'INR', KUMAR, HDFC('KUMAR STORES'), '-25000 kumar stores'],
      ['IN', 'INR', ['push', 'Google Pay', 'to Kumar Stores', 'You paid ₹250.00'], ['sms', 'VK-SBIUPI', 'Dear UPI user A/C X1234 debited by 250.0 on date 12Oct26 trf to KUMAR STORES Refno 628412345678. If not u? call 1800111109. -SBI'], '-25000 kumar stores'],
      ['IN', 'INR', ['push', 'Paytm', 'Rs.250 paid to Kumar Stores from HDFC Bank', 'Paid ₹250 to Kumar Stores'], ['sms', 'AX-ICICIT', 'ICICI Bank Acct XX234 debited for Rs 250.00 on 12-Oct-26; KUMAR STORES credited. UPI:628412345678. Call 18002662 for dispute.'], '-25000 kumar stores'],
      // The bank names no shop. The app does, and it was a purchase.
      ['IN', 'INR', ['push', 'PhonePe', 'Paid ₹250 to Kumar Stores'], ['sms', 'JD-KOTAKB', 'Sent Rs.250.00 from Kotak Bank AC X1234 to kumar.stores@ybl on 12-10-26.UPI Ref 628412345678. Not you, kotak.com/fraud'], '-25000 kumar stores', 'asks'],
      ['IN', 'INR', ['push', 'PhonePe', 'Paid ₹250 to Kumar Stores'], ['sms', 'BZ-PNBSMS', 'A/c XX1234 debited INR 250.00 Dt 12-10-26 12:04:05 thru UPI:628412345678.Bal INR 4120.50 Not u?Fwd this SMS to 9264092640 -PNB'], '-25000 kumar stores', 'asks'],
      ['IN', 'INR', ['push', 'CRED', '₹1,250 paid to Reliance Fresh'], ['sms', 'VM-AXISBK', 'INR 1250.00 debited A/c no. XX1234 12-10-26 12:11:05 UPI/P2M/628412345678/RELIANCE FRESH Not you? SMS BLOCKUPI Cust ID to 919951860002'], '-125000 reliance fresh'],
      ['IN', 'INR', ['push', 'PhonePe', 'Paid ₹250 to Kumar Stores'], ['push', 'HDFC Bank', 'Rs.250.00 debited from A/c XX1234 for UPI to KUMAR STORES'], '-25000 kumar stores'],
      // Money for a person, and from one.
      ['IN', 'INR', ['push', 'Google Pay', 'You paid Rahul Sharma ₹500.00'], HDFC('RAHUL SHARMA', 500), '-50000 outgoing transfer (transfer)', 'asks'],
      ['IN', 'INR', ['push', 'Google Pay', 'Rahul Sharma paid you ₹500.00'], ['sms', 'VM-HDFCBK', 'Credit Alert! Rs.500.00 credited to HDFC Bank A/c XX1234 on 12-10-26 from VPA rahul@okaxis (UPI 628412345678)'], '+50000 incoming transfer (transfer)', 'asks'],
      ['US', 'USD', ['push', 'Zelle', 'You sent $50.00 to Anna Lopez'], ['sms', 'BofA', 'BofA: Zelle payment of $50.00 sent to ANNA LOPEZ from checking acct 1234 on 10/12.'], '-5000 outgoing transfer (transfer)', 'asks'],
      ['SE', 'SEK', ['push', 'Swish', 'Du har skickat 250 kr till Anna Berg'], ['push', 'Swedbank', 'Swish till Anna Berg: -250,00 kr'], '-25000 outgoing transfer (transfer)', 'asks'],
      // The service's own notice and its own text.
      ['KE', 'KES', ['push', 'M-PESA', 'KES 450.00 paid to NAIVAS SUPERMARKET'], ['sms', 'MPESA', 'SJC2ABC345 Confirmed. Ksh450.00 paid to NAIVAS SUPERMARKET. on 12/10/26 at 12:05 PM.New M-PESA balance is Ksh1,250.00. Transaction cost, Ksh0.00.'], '-45000 naivas supermarket'],
      ['KE', 'KES', ['push', 'M-PESA', 'You have sent KES 450.00 to JOHN KAMAU'], ['sms', 'MPESA', 'SJC2ABC346 Confirmed. Ksh450.00 sent to JOHN KAMAU 0712345678 on 12/10/26 at 12:05 PM. New M-PESA balance is Ksh1,250.00. Transaction cost, Ksh7.00.'], '-45000 outgoing transfer (transfer)'],
      ['PH', 'PHP', ['push', 'GCash', 'You have paid PHP 250.00 to 7-ELEVEN'], ['sms', 'GCash', 'You have paid P250.00 of GCash to 7-Eleven on 10-12-2026 12:05 PM. Ref. No. 123456789.'], '-25000 7-eleven'],
      ['KR', 'KRW', ['push', '카카오페이', '스타벅스에서 12,500원을 결제했어요.'], ['sms', '15447200', '[Web발신] 신한카드(1234)승인 홍*동 12,500원(일시불)10/12 12:05 스타벅스 누적345,000원'], '-12500 스타벅스'],
    ];
    for (const [country, currency, app, bank, row, textFirst] of one) {
      const wrong = [];
      for (const gap of [20 * SECOND, 200 * SECOND, 14 * MINUTE]) for (const [first, second] of [[app, bank], [bank, app]]) for (const scans of [1, 2]) {
        const [early, late] = [alert(first, NOON), alert(second, NOON + gap)];
        let state = ledgerOf(country, currency); let asked = 0;
        for (const seen of scans === 1 ? [both(early, late)] : [early, late]) { state = await drain(state, seen); asked += questions.length; }
        // Read again after an update: the row stays what it is.
        const again = await drain(state, { texts: both(early, late).texts });
        // The text came first and is stored without its words: too little to join what comes minutes later unasked.
        const mayAsk = textFirst === 'asks' && first === bank && scans === 2 && gap > 2 * MINUTE;
        if (!(mayAsk ? state.transactions.length === 1 && asked <= 1 : same(listed(state), [row]) && asked === 0) || !same(listed(again), listed(state))) wrong.push([gap / SECOND, first === app ? 'app first' : 'bank first', scans, listed(state), asked, listed(again)]);
      }
      ok(`${country}: ${app[1]} and ${bank[1]} tell of one payment, ${row}`, wrong.length === 0, wrong);
    }
    // One amount, two payments: two rows, or a question.
    const two = [
      ['another shop, by card', 'IN', 'INR', KUMAR, ['sms', 'VM-HDFCBK', 'Spent Rs.250.00 On HDFC Bank Card 4321 At BIG BAZAAR On 2026-10-12:12:08:05. Not You? To Block+Reissue Call 18002586161'], 8],
      ['cash from a machine', 'IN', 'INR', ['push', 'Google Pay', 'You paid Rahul Sharma ₹500.00'], ['sms', 'VM-HDFCBK', 'Withdrawn Rs.500 From HDFC Bank Card x4321 At SBI ATM KORAMANGALA On 2026-10-12:12:08:05 Bal Rs.4120.50 Not You? Call 18002586161'], 8],
      ['the same app again', 'IN', 'INR', KUMAR, KUMAR, 8, 2],
      ['two such apps', 'IN', 'INR', KUMAR, ['push', 'Google Pay', 'You paid Kumar Stores ₹250.00'], 8, 2],
      ['the same shop, an hour later', 'IN', 'INR', KUMAR, HDFC('KUMAR STORES'), 60],
      ['the same shop, three hours later', 'IN', 'INR', KUMAR, HDFC('KUMAR STORES'), 185, 2],
      ['a direct debit', 'IN', 'INR', KUMAR, ['sms', 'VM-HDFCBK', 'Rs.250.00 debited from HDFC Bank A/C XX1234 on 12-10-26 towards ACH D- NETFLIX. Avl bal INR 4120.50'], 8],
      ['the price of a card', 'IN', 'INR', ['push', 'PhonePe', 'Paid ₹118 to Kumar Stores'], ['sms', 'SBIINB', 'Dear Customer, your A/C XX1234 is debited by Rs 118.00 on 12/10/26 towards annual ATM card charges. -SBI'], 8, 2],
      ['cash paid in', 'IN', 'INR', ['push', 'PhonePe', 'Received ₹500 from Rahul Sharma'], ['sms', 'SBIINB', 'Dear Customer, Rs 500.00 deposited in cash in your A/C XX1234 on 12/10/26 at CDM KORAMANGALA. -SBI'], 8],
      ['cash from an agent', 'KE', 'KES', ['push', 'M-PESA', 'You have sent KES 500.00 to JOHN KAMAU'], ['sms', 'MPESA', 'SJC2ABC346 Confirmed.on 12/10/26 at 12:08 PMWithdraw Ksh500.00 from 123456 - AGENT KIOSK New M-PESA balance is Ksh1,250.00. Transaction cost, Ksh29.00.'], 8, 2],
      ['a cash machine and Zelle', 'US', 'USD', ['push', 'Zelle', 'You sent $50.00 to Anna Lopez'], ['push', 'Chase', 'You withdrew $50.00 from an ATM with card 1234'], 8, 2],
      ['a petrol station and Zelle', 'US', 'USD', ['push', 'Zelle', 'You sent $50.00 to Anna Lopez'], ['push', 'Chase', '$50.00 at SHELL OIL with card 1234'], 8],
      ['a supermarket and Swish', 'SE', 'SEK', ['push', 'Swish', 'Du har skickat 250 kr till Anna Berg'], ['push', 'Swedbank', 'Kortköp 250,00 kr ICA MAXI'], 8],
      ['a wallet with its own balance', 'ID', 'IDR', ['push', 'GoPay', 'Pembayaran Rp50.000 ke Kopi Kenangan berhasil'], ['push', 'Livin', 'Pembayaran Rp50.000 di INDOMARET dengan kartu *1234 berhasil'], 8, 2],
    ];
    for (const [what, country, currency, a, b, minutes, exactly] of two) {
      const wrong = [];
      for (const [first, second] of [[a, b], [b, a]]) for (const scans of [1, 2]) {
        const [early, late] = [alert(first, NOON), alert(second, NOON + minutes * MINUTE)];
        let state = ledgerOf(country, currency); let asked = 0;
        for (const seen of scans === 1 ? [both(early, late)] : [early, late]) { state = await drain(state, seen); asked += questions.length; }
        if (state.transactions.length + asked < 2 || (exactly && state.transactions.length !== exactly)) wrong.push([scans, listed(state), asked]);
      }
      ok(`${what}: no payment is lost`, wrong.length === 0, wrong);
    }
    // Two equal payments a few minutes apart, each told by the app and by the bank, in every order the four can come.
    const [appAt, bankAt] = [(ts) => alert(KUMAR, ts), (ts) => alert(HDFC('KUMAR STORES'), ts)];
    for (const [order, alerts] of Object.entries({
      'app, bank, app, bank': [appAt(NOON), bankAt(NOON + 3 * MINUTE), appAt(NOON + 5 * MINUTE), bankAt(NOON + 9 * MINUTE)],
      'app, app, bank, bank': [appAt(NOON), appAt(NOON + 5 * MINUTE), bankAt(NOON + 7 * MINUTE), bankAt(NOON + 9 * MINUTE)],
      'bank, app, bank, app': [bankAt(NOON), appAt(NOON + SECOND), bankAt(NOON + 6 * MINUTE), appAt(NOON + 6 * MINUTE + SECOND)],
      'bank, bank, app, app': [bankAt(NOON), bankAt(NOON + 5 * MINUTE), appAt(NOON + 6 * MINUTE), appAt(NOON + 7 * MINUTE)],
    })) {
      const atOnce = await drain(ledgerOf('IN', 'INR'), both(...alerts));
      let state = ledgerOf('IN', 'INR');
      for (const seen of alerts) state = await drain(state, seen);
      ok(`${order}: two payments of ₹250 are two rows`, [atOnce, state].every((ledger) => same(listed(ledger), ['-25000 kumar stores', '-25000 kumar stores'])), [listed(atOnce), listed(state)]);
    }
    // The person's own words stay.
    let named = await drain(ledgerOf('IN', 'INR'), alert(one[4][3], NOON));
    named = { ...named, transactions: named.transactions.map((row) => ({ ...row, title: 'Fruit for Friday', titleEdited: true, userEdited: true })) };
    named = await drain(named, alert(one[4][2], NOON + 20 * SECOND));
    ok('a name the person wrote is not replaced by the shop of the notice', same(named.transactions.map((row) => row.title), ['Fruit for Friday']), listed(named));
  }
  {
    const listed = (state) => state.transactions.map((row) => `${row.type === 'income' ? '+' : '-'}${row.amountFils} ${row.title}`);
    const sent = push(NOON, 'Wise', 'You sent £200.00 to Maria Lopez.');
    const there = (ts) => push(ts, 'Wise', 'Your £200.00 transfer to Maria Lopez has arrived.');
    const after = async (...notices) => { let state = ledgerOf('GB', 'GBP'); for (const notice of notices) state = await drain(state, { notices: [notice] }); return listed(state); };
    const out = '-20000 Outgoing transfer';
    ok('Wise: "sent", and a day later "has arrived", is one transfer', same(await after(sent, there(NOON + DAY)), [out]) && same(listed(await drain(ledgerOf('GB', 'GBP'), { notices: [sent, there(NOON + DAY)] })), [out]));
    ok('sent twice and arrived twice is two', same(await after(sent, push(NOON + HOUR, 'Wise', 'You sent £200.00 to Maria Lopez.'), there(NOON + DAY), there(NOON + DAY + HOUR)), [out, out]));
    ok('a word of arrival that nothing was told of is a transfer', same(await after(there(NOON)), [out]) && same(await after(there(NOON), push(NOON + DAY, 'Wise', 'You sent £200.00 to Maria Lopez.')), [out, out]));
    ok('next week\'s transfer is another', same(await after(sent, there(NOON + 7 * DAY)), [out, out]));
    ok('two people who pay the same are two', same(await after(push(NOON, 'Wise', 'You received £200.00 from Maria Lopez.'), push(NOON + DAY, 'Wise', '£200.00 from Peter Low has been received.')), ['+20000 Incoming transfer', '+20000 Incoming transfer']));
  }

  /* ── Equal payments close together: an app tells of each of them once ───── */
  {
    // P PhonePe, G Google Pay, B the bank's own app, T its text, U a text that names no shop. The number is the minute, @ the one that text prints.
    const TELLS = {
      P: (ts, shop) => ({ notices: [push(ts, 'PhonePe', `₹250 paid to ${shop}`, 'Payment successful')] }),
      G: (ts, shop) => ({ notices: [push(ts, 'Google Pay', `You paid ${shop} ₹250.00`)] }),
      B: (ts, shop) => ({ notices: [push(ts, 'HDFC Bank', `Rs.250.00 debited from A/c XX1234 for UPI to ${shop.toUpperCase()}`)] }),
      T: (ts, shop) => ({ texts: [sms(ts, `Sent Rs.250.00 From HDFC Bank A/C *1234 To ${shop.toUpperCase()} On 12/10/26 Ref 6284${String(ts).slice(-8)} Not You? Call 18002586161`, 'VM-HDFCBK')] }),
      U: (ts, shop, printed) => ({ texts: [sms(ts, `A/c XX1234 debited INR 250.00 Dt 12-10-26 12:${String(printed ?? Math.floor((ts - NOON) / MINUTE)).padStart(2, '0')}:05 thru UPI:4445${String(ts).slice(-8)}.Bal INR ${9000 - Math.round((ts - NOON) / MINUTE)}.00 Not u?Fwd this SMS to 9264092640 -PNB`, 'BZ-PNBSMS')] }),
    };
    const alertOf = (word) => { const [, kind, minute, printed, shop = 'Kumar Stores'] = /^(\w)([\d.]+)(?:@(\d+))?(?:=(.*))?$/.exec(word); return TELLS[kind](NOON + Number(minute) * MINUTE, shop, printed); };
    const together = (words) => ({ notices: words.flatMap((word) => alertOf(word).notices ?? []), texts: words.flatMap((word) => alertOf(word).texts ?? []) });
    for (const [name, line, payments] of [
      ['PhonePe and the bank\'s text, twice in three minutes', 'P0 T0.5 P3 T3.5', 2],
      ['the text first, both times', 'T0 P0.5 T3 P3.5', 2],
      ['both notices before both texts', 'P0 P3 T4 T5', 2],
      ['PhonePe, the bank\'s app and its text', 'P0 B0.3 T0.6', 1],
      ['…and all three again five minutes later', 'P0 B0.3 T0.6 P5 B5.3 T5.6', 2],
      ['the bank\'s app first and a slow text', 'B0 P0.3 T8', 1],
      ['…and a second payment a minute after that text', 'B0 P0.3 T8 B9 P9.3 T9.6', 2],
      ['a slow text, and the next payment\'s at once', 'P0 T9 P10 T10.5', 2],
      ['texts that name no shop', 'P0 U0.5 P3 U3.5', 2],
      ['…with the bank\'s app beside them', 'P0 B0.2 U0.5 P3 B3.2 U3.5', 2],
      ['a slow text without a shop, and the bank\'s app with it', 'P0 U7 B7.2', 1],
      ['three payments in five minutes, the last text slow', 'P0 T0.2 B0.3 P2.5 T2.6 B2.7 P5 B5.1 T9', 3],
      ['PhonePe, and then Google Pay', 'P0 T0.1 G3 T3.2', 2],
      ['PhonePe and Google Pay before both texts', 'P0 G3 T3.2 T3.3', 2],
      ['two shops within a minute', 'P0=Ravi_Stores P0.7=Kumar_Stores U1 U1.4', 2],
      ['Google Pay at one shop, PhonePe at another two minutes later', 'G0=Ravi_Stores T0.1=Ravi_Stores P2=Kumar_Stores U2.2', 2],
      ['the bank\'s app, and its text without a shop seven minutes late', 'B0 U7@0', 1],
      ['…with PhonePe\'s notice, and the next payment before that text', 'B0 P0.1 B4 P4.1 U7@0 U7.4@4', 2],
      ['the bank\'s app twice within three minutes, and two slow texts without a shop', 'B0 B3 U5@0 U6@3', 2],
      ['PhonePe posting its notice again', 'P0 P0.4 T0.6', 1],
      ['…after the text', 'P0 T0.6 P1.2', 1],
    ]) {
      const words = line.replace(/_/g, ' ').split(/ (?=[A-Z][\d.]+)/);
      for (const [mode, goes] of [['read one by one', words.map((word) => [word])], ['read in one go', [words]]]) {
        let state = ledgerOf('IN', 'INR'); let asked = 0;
        for (const go of goes) {
          state = await drain(state, together(go)); asked += questions.length;
          // The app is closed and opened again.
          state = { ...state, transactions: reconcileCaptureDuplicates(state.transactions) };
        }
        const titles = state.transactions.map((row) => row.title.toLowerCase()).sort();
        const shops = line.includes('Ravi') ? ['kumar stores', 'ravi stores'] : Array(payments).fill('kumar stores');
        ok(`${name}, ${mode}: ${payments === 1 ? 'one payment' : `${payments} payments`}`, same(titles, shops) && asked === 0 && isValidBackupState(state), { titles, asked });
      }
    }
    // The phone was tapped, the bank's notice and its slow text come together later: the tap is the payment they tell of.
    for (const [name, country, currency, tap, alerts] of [
      ['Chase', 'US', 'USD', (ts) => wallet(ts, 'Starbucks', '$12.50 with Visa •••• 1234'),
        (ts, late) => ({ notices: [push(ts + 5 * SECOND, 'Chase', 'You made a $12.50 transaction with Starbucks on card 1234')],
          texts: [sms(ts + late, 'Chase: You made a $12.50 transaction with STARBUCKS on your card ending in 1234 on Oct 12, 2026', '24273')] })],
      ['ENBD', 'AE', 'AED', (ts) => wallet(ts, 'Costa Coffee', 'AED 23.40 with Visa •••• 1234'),
        (ts, late) => ({ notices: [push(ts + 5 * SECOND, 'ENBD X', 'Purchase of AED 23.40 with Credit Card ending 1234 at COSTA COFFEE, DUBAI. Avl Cr. Limit is AED 9,900.00')],
          texts: [sms(ts + late, 'Purchase of AED 23.40 with Credit Card ending 1234 at COSTA COFFEE, DUBAI. Avl Cr. Limit is AED 9,900.00', 'EmiratesNBD')] })],
    ]) {
      for (const late of [30 * SECOND, 5 * MINUTE, 12 * MINUTE]) {
        let state = await drain(ledgerOf(country, currency), { notices: [tap(NOON)] });
        const first = state.transactions[0];
        state = await drain(state, alerts(NOON, late));
        ok(`${name}: a tap, then the notice with a text ${late / 1000} seconds after it, is one payment`,
          state.transactions.length === 1 && first.walletTap === true && !state.transactions[0].walletTap && questions.length === 0, state.transactions);
        state = await drain(state, { notices: [tap(NOON + 40 * MINUTE)] });
        state = await drain(state, alerts(NOON + 40 * MINUTE, late));
        ok(`${name}: …and the next tap at the same price is a second one`, state.transactions.length === 2 && !state.transactions.some((row) => row.walletTap) && questions.length === 0, state.transactions);
      }
    }
    // M-PESA's app and its text, and a bank in the United States: the same everywhere but for the home banks of the UAE and Saudi Arabia.
    for (const [name, country, currency, first, second] of [
      ['M-PESA', 'KE', 'KES', (ts) => ({ notices: [push(ts, 'M-PESA', 'KES 450.00 paid to NAIVAS SUPERMARKET')] }),
        (ts) => ({ texts: [sms(ts, `SJ${String(ts).slice(-8)} Confirmed. Ksh450.00 paid to NAIVAS SUPERMARKET. on 12/10/26 at 12:0${Math.floor((ts - NOON) / MINUTE)} PM.New M-PESA balance is Ksh${5000 - Math.round((ts - NOON) / MINUTE)}.00. Transaction cost, Ksh0.00.`, 'MPESA')] })],
      ['Chase', 'US', 'USD', (ts) => ({ notices: [push(ts, 'Chase', 'You made a $12.50 transaction with Starbucks on card 1234')] }),
        (ts) => ({ texts: [sms(ts, 'Chase: You made a $12.50 transaction with STARBUCKS on your card ending in 1234 on Oct 12, 2026', '24273')] })],
    ]) {
      const alerts = [first(NOON), second(NOON + 30_000), first(NOON + 4 * MINUTE), second(NOON + 4 * MINUTE + 30_000)];
      let state = ledgerOf(country, currency); for (const alert of alerts) state = await drain(state, alert);
      const atOnce = await drain(ledgerOf(country, currency), { notices: alerts.flatMap((alert) => alert.notices ?? []), texts: alerts.flatMap((alert) => alert.texts ?? []) });
      ok(`${name}: the same twice in four minutes, by app and by text, is two payments`, spent(state).length === 2 && spent(atOnce).length === 2 && questions.length === 0, { state: spent(state), atOnce: spent(atOnce) });
    }
  }

  /* ── A tap says which payment an alert tells of ─────────────────────────── */
  {
    // Abroad a tap is worth what Wafra's rate says and the bank books another sum. Read together they made two rows.
    for (const late of [3, 5, 10, 14]) {
      const state = await drain(ledgerOf('AE', 'AED'), { notices: [wallet(NOON, 'Carrefour', '€62.40 with Visa •••• 1234')],
        texts: [sms(NOON + late * MINUTE, 'Purchase of AED 271.15 with Debit Card ending 1234 at CARREFOUR MOE, PARIS. Avl Balance is AED 5,310.00.', 'EmiratesNBD')] });
      ok(`a tap in Paris and the bank's text ${late} minutes later, read together, are one row`, state.transactions.length === 1, { rows: spent(state), questions: questions.length });
    }
    // Authorised on Monday with no tap; Wednesday's payment at the same shop and price has a tap of its own.
    const monday = { notices: [push(NOON, 'Barclays', '£31.60 at TESCO STORES 3297 authorised with your card ending 1234.')] };
    const wednesday = NOON + 2 * DAY;
    const second = [
      { notices: [wallet(wednesday, 'Tesco', '£31.60 with Visa •••• 1234')] },
      { notices: [push(wednesday + 6 * SECOND, 'Barclays', 'You paid £31.60 to TESCO STORES 3297 with your card ending 1234.')] },
      { texts: [sms(wednesday + MINUTE, 'Barclays: You paid £31.60 to TESCO STORES 3297 on 14/10/2026 with card ending 1234.')] },
    ];
    const booked = { notices: [push(NOON + 3 * DAY, 'Barclays', '£31.60 was paid to TESCO STORES 3297 from your card ending 1234.')] };
    const together = (...parts) => ({ notices: parts.flatMap((part) => part.notices ?? []), texts: parts.flatMap((part) => part.texts ?? []) });
    for (const [name, readings] of [['one by one', [monday, ...second, booked]], ['once a day', [monday, together(...second), booked]], ['all at the end', [together(monday, ...second, booked)]],
      ['without the last word, one by one', [monday, ...second]], ['without the app\'s notice, at the end', [together(monday, second[0], second[2])]]]) {
      let state = ledgerOf('GB', 'GBP'); let asked = 0;
      for (const reading of readings) { state = await drain(state, reading); asked += questions.length; }
      ok(`the next purchase with a tap of its own is not the old authorisation: ${name}`, state.transactions.length === 2 && asked === 0, { rows: spent(state), asked });
    }
  }

  /* ── The rule itself ────────────────────────────────────────────────────── */
  const told = (over) => ({ at: NOON, notice: true, app: 'Barclays', title: 'Tesco', words: 'Tesco', transfer: false, homeBank: false, ...over });
  const card = (last4, kind = 'debit') => ({ last4, kind });
  for (const [name, first, later, expected] of [
    ['the same app and shop', {}, { title: 'TESCO STORES 3021' }, 'booked'],
    ['before the authorisation', {}, { at: NOON - MINUTE }, null],
    ['the last minute of the week', {}, { at: NOON + BOOKED_WITHIN_MS }, 'booked'],
    ['a minute later than that', {}, { at: NOON + BOOKED_WITHIN_MS + MINUTE }, null],
    ['another bank\'s app', {}, { app: 'Monzo' }, null],
    ['a card, then the account it draws on', { card: card('1234') }, { card: card('9876', 'account') }, 'booked'],
    ['two cards', { card: card('1234') }, { card: card('9876') }, null],
    ['one card, two shops', { card: card('1234') }, { card: card('1234'), title: 'Shell' }, 'maybe'],
    ['a text of a bank not known, the same shop', {}, { app: undefined, notice: false }, 'maybe'],
    ['a row 1.0.8 made of PayPal\'s notice, whose app it did not keep', { app: undefined, nameless: true }, { title: 'Tesco', words: 'PAYPAL *TESCO', processor: 'PayPal' }, 'maybe'],
    ['such a row, and a bank that does not speak of PayPal', { app: undefined, nameless: true }, { title: 'Tesco', words: 'TESCO STORES' }, null],
    ['a structural title names no shop', { title: 'Card payment' }, { title: 'Card payment', app: undefined }, null],
  ]) ok(`${name}: ${expected}`, bookingOf(told(first), told({ at: NOON + HOUR, ...later })) === expected, bookingOf(told(first), told({ at: NOON + HOUR, ...later })));
  ok('only spending that is authorised or paid ahead waits', awaitsBooking({ type: 'expense', channel: 'push', authorised: true }, 'Barclays') &&
    awaitsBooking({ type: 'expense', channel: 'push' }, 'PayPal') && awaitsBooking({ type: 'expense', channel: 'push' }, 'Cash App') &&
    !awaitsBooking({ type: 'expense', channel: 'inbox' }, 'PayPal') && !awaitsBooking({ type: 'income', channel: 'push' }, 'PayPal') &&
    !awaitsBooking({ type: 'expense', channel: 'push' }, 'Barclays') && !awaitsBooking({ type: 'expense', channel: 'push' }, 'PayPay') &&
    !awaitsBooking({ type: 'expense', channel: 'push', authorised: true, walletTap: true }, 'Google Wallet'));
  ok('foreign money is compared as the shop charged it', sameMoneyOut({ amountFils: 4100, originalCurrency: 'USD', originalAmountMinor: 4999 }, { amountFils: 4133, originalCurrency: 'USD', originalAmountMinor: 4999 }) &&
    !sameMoneyOut({ amountFils: 4100, originalCurrency: 'USD', originalAmountMinor: 4999 }, { amountFils: 4100, originalCurrency: 'EUR', originalAmountMinor: 4999 }));
  const row = { id: 'a', type: 'expense', amountFils: 100, category: 'other', accountId: 'cash', title: 'Tesco', date: '2026-10-12', source: 'sms' };
  for (const userEdited of [false, true]) {
    const waiting = applyHealPatch({ ...row, userEdited }, { id: 'a', unbooked: true });
    ok(`the flag is set and cleared${userEdited ? ' on an edited row' : ''}`, waiting.unbooked === true && !('unbooked' in applyHealPatch(waiting, { id: 'a', unbooked: false })));
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
