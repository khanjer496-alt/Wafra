'use strict';
/**
 * The heading a bank's app writes above its notice.
 *
 * "Movimiento en tu cuenta" over "Has pagado 45,60 € en ZARA" was read as one sentence, and a purchase became money that
 * had come into the account. On an iPhone the notice arrives as one text from an app nobody can name, and outside the
 * UAE and Saudi Arabia none of them was added. Every notice here is invented; the wordings are the ones banks use.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createHash } = require('node:crypto');
const file = (name) => path.join(__dirname, '../build', `${name}.js`);
const built = (name) => require(file(name));
const plant = (name, value) => {
  const id = require.resolve(file(name));
  require.cache[id] = { id, filename: id, loaded: true, exports: { __esModule: true, default: value }, children: [], paths: [] };
};
let notices = [];
plant('sms-reader', { getInboxSms: async () => [], getReceived: async () => [] });
plant('notification-reader', { isAvailable: () => true, isEnabled: () => true, getCaptured: async () => notices, ackCaptured: async () => true, clearCaptured: async () => true });
process.env.EXPO_PUBLIC_WAFRA_ANDROID_NOTIFICATION_CAPTURE_BETA = '1';
const crypto = built('stub-expo-crypto');
crypto.CryptoDigestAlgorithm = { SHA256: 'sha256' };
crypto.digestStringAsync = async (_algorithm, data) => createHash('sha256').update(data, 'utf8').digest('hex');
built('stub-secure-store').__keychain.items.set('wafra.database.key.v1', 'a5'.repeat(32));
built('stub-react-native').Platform.OS = 'android';
const markets = built('markets');
const { setActiveCountry } = built('country');
const { currencyMinorUnits } = built('currency-metadata');
const { scanInbox } = built('auto-import');
const { buildImportPlan } = built('import-plan');
const { readNoticeTitle, withoutNoticeHeading } = built('notice-heading');

const NOON = new Date(2026, 9, 12, 12).getTime();
const ledger = (country, currency) => {
  markets.setActiveMarket(country === 'AE' || country === 'SA' ? country : 'ZZ');
  markets.setLedgerCurrency(currency, currencyMinorUnits(currency));
  setActiveCountry(country);
};
let count = 0;
/** One notice as Android's notification access hands it over. */
async function android(country, currency, app, title, text, extra = {}) {
  ledger(country, currency);
  notices = [{ id: `00000000-0000-4000-8000-${String(++count).padStart(12, '0')}`, pkg: `com.example.${app.normalize('NFKD').toLowerCase().replace(/[^a-z]/g, '') || 'bank'}.mobile`,
    appLabel: app, title, text, ts: NOON, sourceClass: 'financial-candidate', ...extra }];
  try { return await scanInbox(0, {}, undefined, 'en-GB', { notificationOnly: true }); } finally { notices = []; }
}
const said = ({ parsed }) => parsed.map((row) => `${row.type} ${row.amountFils} ${row.merchant.toLowerCase()}`).join(' + ') || 'nothing added';

test('a mere heading is told from one that says something', () => {
  for (const [title, app = ''] of [['Transaction alert'], ['Movimiento en tu cuenta'], ['Mouvement sur votre compte'], ['Mutatie op je rekening'], ['Neue Kontobewegung'], ['Avviso di transazione'],
    ['Nova transação'], ['Transakcja kartą'], ['Операция по карте'], ['Kart işlemi'], ['Biến động số dư'], ['お知らせ'], ['交易提醒'], ['แจ้งเตือนรายการ'], ['Pemberitahuan transaksi'], ['إشعار معاملة'],
    ['Credit card transaction alert'], ['Activité sur votre carte de crédit'], ['BBVA: Movimiento', 'BBVA']]) assert.equal(readNoticeTitle(title, app), '', title);
  for (const title of ['Card payment', 'Money received', 'Payment declined', 'Has pagado', 'Virement reçu', 'Achat', 'Refund', 'Direct Debit', 'Compra con tarjeta', 'Dépôt sur votre compte', 'Debit alert', 'Starbucks', '']) {
    assert.equal(readNoticeTitle(title), title, title);
  }
  // "for JANE DOE" is whom the bank writes to; one word behind "for" may be the shop.
  assert.equal(readNoticeTitle('Transaction Alert for JANE DOE'), '');
  for (const title of ['Payment for Netflix', 'Alert for Netflix', 'Transaction alert for payment at Tesco', 'Merchant credit', 'Purchase return']) assert.equal(readNoticeTitle(title), title, title);
  // The reader's own account is worth reading; "crédito" beside a card is the kind of card, and no money that came in.
  assert.equal(readNoticeTitle('Movimiento en tu cuenta *1234'), 'cuenta *1234');
  assert.equal(readNoticeTitle('Movimiento tarjeta de crédito *1234'), 'tarjeta *1234');
  assert.equal(withoutNoticeHeading('Mutatie op je rekening\nJe hebt € 12,50 betaald'), 'Je hebt € 12,50 betaald');
  for (const text of ['Card payment\n£12.50 at Pret', 'You spent £12.50 at Pret', 'Transaction alert']) assert.equal(withoutNoticeHeading(text), text);
});

/** Country, money, app, heading, text, what it says. */
const PURCHASES = [
  ['ES', 'EUR', 'BBVA', 'Movimiento en tu cuenta', 'Has pagado 45,60 € en ZARA', 'expense 4560 zara'],
  ['FR', 'EUR', 'BoursoBank', 'Mouvement sur votre compte', 'Paiement de 45,60 € chez FNAC', 'expense 4560 fnac'],
  ['NL', 'EUR', 'ING', 'Mutatie op je rekening', 'Je hebt € 45,60 betaald bij ALBERT HEIJN', 'expense 4560 albert heijn'],
  ['DE', 'EUR', 'Sparkasse', 'Kontobewegung', 'Kartenzahlung REWE: -45,60 EUR. Konto *1234', 'expense 4560 rewe'],
  ['GB', 'GBP', 'Monzo', 'Account activity', 'You spent £4.35 at Pret A Manger', 'expense 435 pret a manger'],
  ['US', 'USD', 'Chase', 'Transaction alert', 'You made a $24.86 transaction with TARGET on card ending 1234', 'expense 2486 target'],
];

test('under a mere heading, or the app\'s own name, a notice is read as if it had none', async () => {
  for (const [country, currency, app, heading, text, expected] of PURCHASES) {
    for (const title of ['', heading, app]) {
      const scan = await android(country, currency, app, title, text);
      assert.equal(said(scan), expected, `${app} "${title}"`);
      // The row keeps the whole notice: it is by that text that the same notice is known again.
      assert.equal(scan.parsed[0].raw, `${title} ${text}`.trim(), `${app} "${title}"`);
    }
  }
});

test('a heading that says what became of the money is read, whatever finance word is in it', async () => {
  // "Card", "credit" and "pay" made the reader take these headings for the app's own name, and leave them out.
  for (const [country, currency, app, heading, text, expected] of [
    ['GB', 'GBP', 'Monzo', 'Card declined', '£24.99 at Tesco', 'nothing added'],
    ['IN', 'INR', 'HDFC Bank', 'Card payment declined', 'Rs.249.00 spent on card XX1234 at BIG BAZAAR', 'nothing added'],
    ['GB', 'GBP', 'Starling Bank', 'Card payment pending', 'Your card ending 1234 was used for £24.99 at Tesco', 'nothing added'],
    ['GB', 'GBP', 'Monzo', 'Card code 482913', '£24.99 at Tesco', 'nothing added'],
    ['AE', 'AED', 'Liv', 'Card declined', 'Purchase of AED 50.00 with card ending 1234 at CARREFOUR. Avl Bal AED 500.00', 'nothing added'],
    ['GB', 'GBP', 'Monzo', 'Card refund', '£24.99 at Tesco', 'income 2499 tesco'],
    ['GB', 'GBP', 'Monzo', 'Credit alert', '£250.00 from ACME LTD', 'income 25000 incoming transfer'],
    // A word of the app's name that tells a side when it stands alone.
    ['FR', 'EUR', 'Crédit Mutuel', 'Crédit sur votre compte', '250,00 € de ACME SARL', 'income 25000 incoming transfer'],
    ['GB', 'GBP', 'Virgin Money', 'Money in your account', '£24.99 from ACME LTD', 'income 2499 incoming transfer'],
  ]) assert.equal(said(await android(country, currency, app, heading, text)), expected, `${heading} over ${text}`);
  assert.equal(readNoticeTitle('Crédit Mutuel', 'Ma Banque Crédit Mutuel'), '');
  assert.equal(readNoticeTitle('Virgin Money', 'Virgin Money Mobile Banking'), '');
});

test('money "from" somebody, told by the bank\'s own app and nothing else, came in, and its row asks what it was', async () => {
  for (const [country, currency, app, heading, text, expected] of [
    ['GB', 'GBP', 'Lloyds Bank', 'Account update', '£250.00 from ACME LTD', 'income 25000 incoming transfer'],
    ['DE', 'EUR', 'N26', 'Umsatz auf deinem Konto', '250,00 € von ACME GmbH', 'income 25000 incoming transfer'],
    ['IN', 'INR', 'HDFC Bank', 'Bank account alert', '₹500 from Ravi Kumar', 'income 50000 incoming transfer'],
    ['GB', 'GBP', 'Monzo', 'Monzo', '£250.00 from Jane Doe', 'income 25000 incoming transfer'],
  ]) {
    const scan = await android(country, currency, app, heading, text);
    assert.equal(said(scan), expected, text); assert.equal(scan.parsed[0].transferHint, true, text);
  }
  // "At" is a shop's word alone.
  assert.equal(said(await android('GB', 'GBP', 'Monzo', 'Monzo', '£24.99 at Tesco')), 'expense 2499 tesco');
});

test('the shop in a heading stays when the text knows none', async () => {
  for (const [country, currency, app, heading, text, expected] of [
    ['AU', 'AUD', 'Up', '🍔 Grill\'d', "-$24.90. You've got $612.35 left in Spending.", "expense 2490 grill'd"],
    ['PK', 'PKR', 'NayaPay', 'You paid foodpanda', 'Rs. 1,495.00 from your Visa card. Remaining balance: Rs. 7,320.66', 'expense 149500 foodpanda'],
    ['UA', 'UAH', 'Privat24', 'Платіж успішний', 'Нафтогаз: 1 284,37 грн. Картка *5527.', 'expense 128437 нафтогаз'],
    // The name ends where the heading, or the sentence behind it, goes on.
    ['GR', 'EUR', 'myAlpha Mobile', 'Πληρωμή ΔΕΗ', 'Η πληρωμή 87,43 € πραγματοποιήθηκε από τον λογαριασμό *2206. Νέο υπόλοιπο: 1.044,18 €', 'expense 8743 δεη'],
    ['GB', 'GBP', 'Halifax', 'Direct Debit paid', 'BRITISH GAS took £96.00 from your Reward Current Account ending 3018 on 12 October.', 'expense 9600 british gas'],
    ['MX', 'MXN', 'BBVA México', 'Pagaste un servicio', 'CFE por $743.00 con cargo a tu cuenta •6073. Guía CIE 0081229450', 'expense 74300 cfe'],
    // "Reminder" is no name, and a fee has none.
    ['CN', 'CNY', '支付宝', '入账提醒', '退款到账：45.60元已退回您的余额 淘宝', 'income 4560 refund'],
    ['SA', 'SAR', 'BSF Mobile', 'خصم رسوم', 'الخدمة: إصدار بطاقة بدل فاقد\nمبلغ: 34.50 ر.س شامل الضريبة\nمن حساب: **4752\nفي: 2026-10-08 12:00', 'expense 3450 bank fee'],
  ]) assert.equal(said(await android(country, currency, app, heading, text)), expected, `${heading} over ${text}`);
});

test('the shop in a heading is the shop, and not the bank, the pot or the town under it', async () => {
  for (const [country, currency, app, heading, text, expected] of [
    ['GB', 'GBP', 'Curve', 'Tesco', '£24.99 on Barclays ••1234', 'expense 2499 tesco'],
    ['DE', 'EUR', 'N26', 'REWE', '-24,99 € Lebensmittel', 'expense 2499 rewe'],
    ['GB', 'GBP', 'Monzo', 'Blue Lantern Cafe', 'You paid £24.99 in London', 'expense 2499 blue lantern cafe'],
    ['DE', 'EUR', 'N26', 'REWE', 'Du hast 24,99 € in Berlin bezahlt', 'expense 2499 rewe'],
    ['FR', 'EUR', 'BoursoBank', 'Carrefour', 'Paiement de 24,99 € à Lyon', 'expense 2499 carrefour'],
    ['ES', 'EUR', 'BBVA', 'Mercadona', 'Has pagado 24,99 € en Madrid', 'expense 2499 mercadona'],
    // The town in the heading, and the shop behind "en".
    ['ES', 'EUR', 'BBVA', 'Madrid', 'Has pagado 24,99 € en Mercadona', 'expense 2499 mercadona'],
    ['NG', 'NGN', 'Kuda', 'Transaction Alert for JANE DOE', 'You spent NGN2,490.00 at SHOPRITE', 'expense 249000 shoprite'],
    ['JP', 'JPY', '三井住友カード', 'カード利用', '490円 セブンイレブンで利用', 'expense 490 セブンイレブン'],
  ]) assert.equal(said(await android(country, currency, app, heading, text)), expected, `${heading} over ${text}`);
});

test('a heading that asks for consent, or takes the money back, keeps the payment under it a question', async () => {
  for (const [country, currency, app, heading, text] of [
    ['ES', 'EUR', 'Bizum', 'Autoriza este pago', 'Has pagado 24,99 € en ZARA'],
    ['PL', 'PLN', 'PKO BP', 'Potwierdź płatność', 'Zapłacono 24,99 PLN w BIEDRONKA'],
    ['NL', 'EUR', 'ING', 'Bevestig je betaling', 'Je hebt € 24,99 betaald bij Albert Heijn'],
    ['GB', 'GBP', 'Barclays', 'Verify card payment', 'You spent £24.99 at Tesco'],
    ['DE', 'EUR', 'DKB', 'Rückbuchung', 'Café Laterne -24,99 €'],
    ['ES', 'EUR', 'CaixaBankNow', 'Devolución', 'MERCADONA -24,99 €'],
    ['US', 'USD', 'Chase', 'Refund posted', 'Your card ending in 1234 was charged $24.86 at Blue Lantern Cafe'],
    ['US', 'USD', 'Chase', 'Merchant credit', 'You made a $24.86 transaction with TARGET'],
  ]) {
    const scan = await android(country, currency, app, heading, text);
    assert.equal(said(scan), 'nothing added', `${heading} over ${text}`);
    assert.equal(scan.reviewCandidates.length, 1, `${heading} over ${text} is asked`);
  }
  // What has happened is no request, and a purchase none.
  assert.equal(said(await android('GB', 'GBP', 'Barclays', 'Card payment confirmed', '£24.99 at Tesco with card ending 1234')), 'expense 2499 tesco');
});

test('"you were paid" is money that came in', async () => {
  for (const [country, currency, app, text, expected] of [
    ['GB', 'GBP', 'Monzo', 'You were paid £45.60 by ACME LTD', 'income 4560 incoming transfer'],
    ['IN', 'INR', 'PhonePe', 'You were paid ₹500 by Ravi Kumar', 'income 50000 incoming transfer'],
    ['DE', 'EUR', 'N26', 'Du wurdest bezahlt: 25,00 € von Anna Meier', 'income 2500 incoming transfer'],
    ['FR', 'EUR', 'Lydia', 'Tu as été payé 25,00 € par Jeanne', 'income 2500 incoming transfer'],
    ['IT', 'EUR', 'Intesa Sanpaolo', 'Marco ti ha pagato 25,00 €', 'income 2500 incoming transfer'],
    ['BR', 'BRL', 'Nubank', 'Ana pagou R$ 25,00 para você', 'income 2500 incoming transfer'],
    ['AE', 'AED', 'Liv', 'You have been paid AED 450.00 by ACME LLC', 'income 45000 incoming transfer'],
    // Nobody can say which way "a payment from" went.
    ['DE', 'EUR', 'N26', 'Zahlung von 25,00 € von Anna Meier', 'nothing added'],
    ['IT', 'EUR', 'Intesa Sanpaolo', 'Pagamento di 25,00 € da Marco Rossi', 'nothing added'],
    // The reader's own pot stands behind "from" here.
    ['NZ', 'NZD', 'Westpac', 'You paid JANE DOE $45.00 from Everyday. It should be there within a few minutes.', 'expense 4500 outgoing transfer'],
    ['IT', 'EUR', 'Intesa Sanpaolo', 'Pagamento di 25,00 € da ESSELUNGA con carta *1234', 'expense 2500 esselunga'],
  ]) assert.equal(said(await android(country, currency, app, app, text)), expected, text);
});

test('a heading that alone tells of an account is enough for a question, and "at SHOP" beneath it for a purchase', async () => {
  const told = await android('AE', 'AED', 'Botim Money', 'حركة على حسابك', 'AED 50.00 at CARREFOUR, DUBAI');
  assert.equal(said(told), 'expense 5000 carrefour');
  const scan = await android('AE', 'AED', 'Careem Pay', 'عملية', 'CARREFOUR AED 50.00');
  assert.equal(said(scan), 'nothing added'); assert.equal(scan.reviewCandidates.length, 1);
});

test('a payment that waits for the person\'s consent stays a question under the app\'s own name', async () => {
  const scan = await android('IT', 'EUR', 'Nexi', 'Nexi', 'Autorizza il pagamento di 45,60 € su Amazon.it');
  assert.equal(said(scan), 'nothing added');
});

test('where a heading runs into the text, the text alone names the shop', async () => {
  for (const [country, currency, app, heading, text, expected] of [
    ['FR', 'EUR', 'BoursoBank', 'Achat', 'Paiement de 45,60 € chez FNAC', 'expense 4560 fnac'],
    ['EG', 'EGP', 'CIB', 'تمت عملية الدفع', '£E 250.00 spent at Spinneys with card 1234', 'expense 25000 spinneys'],
    // The heading is the shop itself, and the text knows none.
    ['GB', 'GBP', 'Monzo', 'Starbucks', 'You spent £4.35 with your card ending 1234', 'expense 435 starbucks'],
  ]) assert.equal(said(await android(country, currency, app, heading, text)), expected, `${heading} over ${text}`);
});

test('a bank of the UAE is read with its heading, as it always was', async () => {
  const scan = await android('AE', 'AED', 'ADCB', 'Transaction alert', 'Your debit card XXX1234 was used for AED50.00 on 10/10/2026 at CARREFOUR, DUBAI-AE',
    { pkg: 'com.adcb.nexgen', sourceClass: 'trusted-bank' });
  assert.equal(said(scan), 'expense 5000 carrefour');
  assert.equal(scan.parsed[0].raw.startsWith('Transaction alert Your debit card'), true);
});

test('Yape\'s receipt check is not kept with the notice', async () => {
  const scan = await android('PE', 'PEN', 'Yape', 'Yape', 'Ana Ruiz te envió un pago por S/ 10. El cód. de seguridad es: 713');
  assert.equal(scan.parsed.length, 1);
  assert.equal(JSON.stringify(scan).includes('713'), false);
});

/* ── The iPhone ──────────────────────────────────────────────────────────── */

const local = built('local-message-record');
const { createLaunchAlertSession } = built('launch-alert-parser');
const ID = '55555555-5555-4555-8555-555555555555';
/** One notice as the notification automation hands it over: its text, and no app. */
async function iphone(country, currency, text) {
  ledger(country, currency);
  const now = new Date(NOON);
  const serialized = JSON.stringify({ v: 1, id: ID, text, sender: 'Wafra Notification', source: 'notification', observedAt: new Date(NOON - 60_000).toISOString() });
  const session = createLaunchAlertSession({ overrides: {}, activeMarket: country, pinnedCurrency: currency, bestEffort: { enabled: true, country } });
  const { market } = local.preflightLocalMessageRecord(serialized, now);
  return local.parseLocalMessageRecordPossible(serialized, now, market, session, { read: async () => null }, undefined, local.parseLocalMessageRecord(serialized, now, market, session));
}

test('a purchase told by a bank\'s app on an iPhone is added, with a mark to check', async () => {
  for (const [country, currency, app, heading, text, expected] of PURCHASES) {
    for (const notice of [text, `${heading}\n${text}`]) {
      const outcome = await iphone(country, currency, notice);
      assert.equal(outcome.kind, 'parsed', `${app}: ${notice}`);
      const { row } = outcome;
      assert.equal(`${row.type} ${row.amountFils} ${row.merchant.toLowerCase()}`, expected);
      assert.equal(row.channel, 'push');
      assert.equal(row.notificationObservationId, ID);
      assert.equal(row.sourceEventId ?? row.messageObservationId, undefined, 'an observation is no message');
      assert.equal(typeof row.bestEffort, 'object', 'marked "Auto-added — check"');
      assert.equal('raw' in row || 'sender' in row, false);
    }
  }
});

test('the bank\'s name on the first line is no shop, and somebody else\'s name is somebody telling', async () => {
  for (const [country, currency, text, expected] of [
    ['DE', 'EUR', 'DKB\n24,99 € bei REWE', 'expense 2499 rewe'], ['ES', 'EUR', 'BBVA\nHas pagado 24,99 € en ZARA', 'expense 2499 zara'],
    ['GB', 'GBP', 'Barclays\nTransaction alert\nYou spent £24.99 at Tesco', 'expense 2499 tesco'], ['GB', 'GBP', 'Tesco\n£24.99 on Barclays ••1234', 'expense 2499 tesco'],
  ]) {
    const { kind, row } = await iphone(country, currency, text);
    assert.equal(kind, 'parsed', text); assert.equal(`${row.type} ${row.amountFils} ${row.merchant.toLowerCase()}`, expected, text);
  }
  for (const text of ['Sam\nPaid £20.00 to Leo for football', 'Daily Mail\nWoman charged £24.99 at Tesco for a bag', 'Leo Carter\nI paid £60.00 to Thames Water', 'Anna\n£24.99 at Tesco']) {
    assert.notEqual((await iphone('GB', 'GBP', text)).kind, 'parsed', text);
  }
});

test('money that came in is added on an iPhone as on Android, and its row asks what it was', async () => {
  for (const [country, currency, text, amount] of [['US', 'USD', 'Jane Doe paid you $12.50 for pizza', 1250], ['GB', 'GBP', 'Received £20.00 from Jane', 2000], ['NL', 'EUR', 'Je hebt € 25,00 van Jan de Vries ontvangen', 2500]]) {
    const { kind, row } = await iphone(country, currency, text);
    assert.equal(kind, 'parsed', text);
    assert.deepEqual([row.type, row.amountFils, row.merchant, row.transferHint], ['income', amount, 'Incoming transfer', true], text);
  }
});

test('codes, offers, requests and a friend\'s words are nothing, and the bank\'s number to call takes nothing back', async () => {
  for (const text of ['123456 is your one-time passcode. Never share it.', 'Get £20 cashback when you spend £100', 'Can you send me £20 please?', 'Paid you back £20 for dinner, thanks']) {
    assert.equal((await iphone('GB', 'GBP', text)).kind, 'ignored', text);
  }
  // The person chose this app for its payments, so its own number to call is no trick. Under somebody's name or number it is.
  assert.equal((await iphone('GB', 'GBP', 'You spent £45.00 at ARGOS. Not you? Call 0800 123 4567')).kind, 'parsed');
  for (const title of ['+44 7700 900123', 'Mum']) assert.equal((await iphone('GB', 'GBP', `${title}\nYou spent £45.00 at ARGOS. Not you? Call 0800 123 4567`)).kind, 'review', title);
  // "Pay later?" behind a purchase is an offer, and the purchase has happened.
  assert.equal((await iphone('ES', 'EUR', 'Has pagado 45,60 € en ZARA. ¿Quieres aplazarlo?')).kind, 'parsed');
});

test('a card such a notice names is not filed under the bank whose texts the person receives', async () => {
  const { row } = await iphone('GB', 'GBP', 'You spent £45.00 at ARGOS with your card ending 4417');
  const state = { hydrated: true, accounts: [], transactions: [], budgets: [], bills: [], goals: [], cardDues: [], accountHints: {}, merchantOverrides: {}, lastScanTs: 0, parserVersion: 0, knownBanks: ['ADIB'] };
  const plan = buildImportPlan([row], state, 0, new Date(NOON));
  assert.equal(plan.txCount, 1);
  assert.deepEqual(plan.batch.newAccounts.map(({ last4, bankName }) => [last4, bankName]), [['4417', undefined]]);
});

/** The app's own drain, with a ledger kept in memory. */
function drains(currency, transactions) {
  const { createIosLocalCaptureCoordinator } = built('ios-local-capture');
  const { materializeImportBatch, applyMaterializedImportBatch } = built('ledger-import');
  const tray = built('alert-review-tray');
  let made = 0;
  let queue = [];
  let clock = NOON;
  let state = { hydrated: true, onboarded: true, transactions, budgets: [], bills: [], goals: [], cardDues: [], accountHints: {}, merchantOverrides: {},
    accounts: [{ id: 'card', name: 'My card', kind: 'card', last4: '4417', openingFils: 0, color: '#000' }], reviewTray: tray.emptyAlertReviewTray(),
    lastScanTs: 0, parserVersion: 0, marketId: 'ZZ', monthStartDay: 1, privateMode: true, captureOptOut: false,
    ledgerMoney: { schemaVersion: 2, currency, exponent: 2 }, localCaptureQualifications: [], notSubscriptions: [] };
  const list = async (limit) => queue.slice(0, limit).map((entry) => entry.serialized);
  const drop = async (ids) => { queue = queue.filter((entry) => !ids.includes(entry.id)); };
  const { drain } = createIosLocalCaptureCoordinator({
    native: { notificationCaptureSupported: true, getCaptureStatus: async () => ({ firstCapturedAt: null }), purgeExpired: async () => 0,
      listPendingRecords: list, listPendingRecordsIncludingNotifications: list, recordFirstCapturedAt: async () => {}, acknowledgeRecords: drop },
    ledger: {
      getState: () => state, getStateGeneration: () => 1, ensureDurable: async () => {}, setMarket: () => false,
      importBatch: (input) => {
        const batch = materializeImportBatch(input, state, (kind) => `${kind}-${++made}`);
        state = applyMaterializedImportBatch(state, batch);
        return { ids: batch.transactions.map((row) => row.id), qualificationIds: [], durable: Promise.resolve() };
      },
      stageReviewAlerts: (items, _qualifications, _bindings, mode) => {
        const batch = tray.admitPreparedReviewAlerts(state.reviewTray, items, clock, mode);
        state = { ...state, reviewTray: batch.state };
        return { admitted: batch.outcomes.filter((outcome) => outcome === 'admitted').length, qualificationIds: [], durable: Promise.resolve(),
          retention: () => tray.reviewRetentionReceipts(state.reviewTray, items, clock) };
      },
    },
    now: () => clock, retireShortcutCapture: async () => 'complete',
  });
  return async (source, text, seconds) => {
    clock = NOON + seconds * 1000;
    const id = `00000000-0000-4000-8000-${String(++made).padStart(12, '0')}`;
    queue.push({ id, serialized: JSON.stringify({ v: 1, id, text, sender: source === 'notification' ? 'Wafra Notification' : 'Barclays', source, observedAt: new Date(clock).toISOString() }) });
    await drain();
    return `${state.transactions.length} row, ${state.reviewTray.pending.length} question, ${queue.length} waiting`;
  };
}

test('one payment told by Apple Pay, the bank\'s app and a text is never two rows on an iPhone', async () => {
  const NOTICE = 'Barclays\nYou paid £12.30 to TFL TRAVEL CH with your card ending 4417.';
  const TEXT = 'Barclays: You paid £12.30 at TFL TRAVEL CH with your debit card ending 4417 on 12 Oct.';
  const tap = () => ({ id: 'tap', source: 'sms', viaPush: true, userEdited: true, titleEdited: true, reviewConfirmed: true, smsKey: `apple_pay_review_source_${'1'.repeat(32)}`,
    ts: NOON, date: '2026-10-12', amountFils: 1230, type: 'expense', title: 'TfL', category: 'transport', accountId: 'card' });
  ledger('GB', 'GBP');
  const beside = drains('GBP', [tap()]);
  assert.equal(await beside('notification', NOTICE, 8), '1 row, 1 question, 0 waiting');
  assert.equal(await beside('message', TEXT, 30), '1 row, 1 question, 0 waiting');
  // Without the tap the first of the two makes the row, and the other never makes a second.
  const first = drains('GBP', []);
  assert.equal(await first('notification', NOTICE, 8), '1 row, 0 question, 0 waiting');
  assert.equal(await first('message', TEXT, 30), '1 row, 0 question, 0 waiting');
  const second = drains('GBP', []);
  assert.equal(await second('message', TEXT, 8), '1 row, 0 question, 0 waiting');
  assert.equal(await second('notification', NOTICE, 30), '1 row, 1 question, 0 waiting');
  // The next shop is the next payment.
  assert.equal(await first('notification', 'Barclays\nYou paid £4.10 to PRET A MANGER with your card ending 4417.', 90), '2 row, 0 question, 0 waiting');
});
