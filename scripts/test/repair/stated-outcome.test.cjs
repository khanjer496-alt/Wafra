'use strict';
/**
 * What a bank says became of a payment: declined, reversed, on hold.
 *
 * Banks put the word in front of the receipt, behind the shop or its city, in
 * brackets, on a line of its own or in a status field. 1.0.8 knew some words in
 * some places, and booked "… at BLUE HARBOR, DUBAI. Cancelled by merchant." as
 * spending. Every text here is invented; none comes from a real message.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const country = load('@/lib/country');
const markets = load('@/lib/markets');
const { statedOutcome, withoutGeneralNotes } = load('@/lib/stated-outcome');
const { currencyMinorUnits } = load('@/lib/currency-metadata');
const { createLaunchAlertSession } = load('@/lib/launch-alert-parser');
const { inspectSourceFreeRefusedAlert } = load('@/lib/auto-import');
const at = new Date(2026, 9, 12, 12).getTime();

const outcomeOf = (text, amount = '50.00') => {
  const start = text.indexOf(amount);
  assert.ok(start >= 0, `no ${amount} in: ${text}`);
  return statedOutcome(text, { start, end: start + amount.length });
};
const all = (texts, wanted) => assert.deepEqual(texts.map((text) => [text, outcomeOf(text)]).filter(([, got]) => got !== wanted), []);

const receipt = (tail) => `Purchase of AED 50.00 with Debit Card ending 1234 at ${tail}`;

test('the word is found wherever a bank puts it', () => {
  all([
    receipt('BLUE HARBOR, DUBAI. Cancelled by merchant.'), receipt('BLUE HARBOR, DUBAI cancelled. Avl Bal AED 900.00'), receipt('BLUE HARBOR (Declined), DUBAI'),
    receipt('BLUE HARBOR - Declined by bank'), receipt('BLUE HARBOR\nTransaction failed'), receipt('BLUE HARBOR. Status: Rejected'), receipt('BLUE HARBOR, DUBAI on 10/10/2026 *Cancelled*'),
    receipt('BLUE HARBOR. The transaction was not approved due to insufficient funds.'), receipt('BLUE HARBOR. Not completed.'),
    'Declined: AED 50.00 was used at BLUE HARBOR with your card 1234', 'Cancelled Purchase of AED 50.00 at BLUE HARBOR', 'PoS Purchase Declined\nAmount: AED 50.00\nAt: BLUE HARBOR',
    'Declined your debit card 1234 was used for AED 50.00 at BLUE HARBOR',
  ], 'refused');
  all([
    receipt('BLUE HARBOR, DUBAI REFUNDED'), receipt('BLUE HARBOR. Reversed on 11/10/2026.'), receipt('BLUE HARBOR. Status: Refunded'), 'Returned Purchase of AED 50.00 at BLUE HARBOR',
    'PoS Purchase REFUNDED\nAED 50.00\nBLUE HARBOR',
  ], 'returned');
  all([
    receipt('BLUE HARBOR, DUBAI. Pending approval.'), receipt('BLUE HARBOR - Pending'), receipt('BLUE HARBOR. On hold until 12/10/2026.'), receipt('BLUE HARBOR (Awaiting confirmation)'),
    receipt('BLUE HARBOR. Status: In progress'), receipt('BLUE HARBOR. Payment status: under review'), receipt('BLUE HARBOR, DUBAI. Will be processed tomorrow.'),
    receipt('BLUE HARBOR 10/10/2026 *Hold*'), 'Scheduled payment of AED 50.00 to BLUE HARBOR', 'Pending thank you for using your card for AED 50.00 at BLUE HARBOR',
  ], 'waiting');
});

test('Arabic has its own words, in every spelling a phone or a bank uses', () => {
  const ar = (tail) => `شراء بمبلغ 50.00 ريال لدى ${tail}`;
  all([ar('المرسى الازرق مرفوضة'), ar('المرسى الازرق. تم رفض العملية'), ar('المرسى الازرق - ملغاة'), ar('المرسى الازرق. تم إلغاؤها'), ar('المرسى الازرق. تم الغاوها'), ar('المرسى الازرق. لم تكتمل العملية'),
    'عملية شراء ملغاة بقيمة 50.00 درهم لدى المرسى الازرق', ar('المرسى الازرق. حالة العملية: مرفوضة')], 'refused');
  all([ar('المرسى الازرق مسترجعة'), ar('المرسى الازرق. تم استرداد المبلغ'), 'عملية شراء مسترجعة بمبلغ 50.00 ريال لدى المرسى الازرق'], 'returned');
  all([ar('المرسى الازرق معلقة'), ar('المرسى الازرق. قيد المعالجة'), ar('المرسى الازرق. سيتم خصم المبلغ غدا'), ar('المرسى الازرق. بانتظار الموافقة')], 'waiting');
});

test('the networks\' own sign of a hold is a hold', () => {
  all([receipt('UBER* PENDING'), receipt('UBR* PENDING.UBER.COM'), receipt('GOOGLE *TEMPORARY HOLD'), receipt('LYFT *TEMP AUTH HOLD, DUBAI'),
    // The shop stands in front of the amount as often as behind it.
    'Kartenzahlung LIME*TEMP HOLD: -50.00 EUR. Konto *1234', 'UBR* PENDING.UBER.COM\n£50.00 with Visa •••• 1234', 'GOOGLE *TEMP HOLD G.CO/HELPPAY#\n£50.00'], 'waiting');
});

test('no country\'s bank books a hold as spending', () => {
  const layouts = [
    ['DE', 'EUR', 'N26', 'Du hast 12,50 € bei % ausgegeben.'], ['DE', 'EUR', 'Sparkasse', 'Kartenzahlung %: -12,50 EUR. Konto *1234'], ['FR', 'EUR', 'BoursoBank', 'Paiement carte de 12,50 € chez %'],
    ['ES', 'EUR', 'BBVA', 'Has pagado 12,50 € en % con tu tarjeta *1234'], ['IT', 'EUR', 'Intesa Sanpaolo', 'Pagamento di 12,50 EUR presso % con carta *1234'],
    ['US', 'USD', 'Chase', 'You made a $12.50 transaction with % on card ending 1234.'], ['GB', 'GBP', 'Revolut', 'Paid £12.50 at %'], ['GB', 'GBP', 'Google Wallet', '%\n£12.50 with Visa •••• 1234'],
    ['AE', 'AED', 'FAB', 'Your card ending 1234 was used for AED 12.50 at %, DUBAI. Avl Bal AED 4,000.00'], ['SA', 'SAR', 'AlRajhiBank', 'PoS Purchase\nBy:1234;mada\nAmount:SAR 12.50\nAt:%\n26/10/10 11:00'],
    ['IN', 'INR', 'HDFCBK', 'Rs.250.00 spent on HDFC Bank Card x1234 at % on 2026-10-11.'],
  ];
  const booked = [];
  for (const [cc, currency, sender, layout] of layouts) {
    country.setActiveCountry(cc); markets.setActiveMarket(cc === 'AE' || cc === 'SA' ? cc : 'ZZ'); markets.setLedgerCurrency(currency, 2);
    const session = createLaunchAlertSession({ overrides: {}, activeMarket: cc, pinnedCurrency: currency, bestEffort: { enabled: true, country: cc } });
    const read = (shop) => { const body = layout.replace('%', shop); return session.parse(body, sender, session.inspect(body, sender), undefined, at); };
    for (const hold of ['UBER* PENDING', 'UBR* PENDING.UBER.COM', 'GOOGLE *TEMPORARY HOLD', 'LYFT *TEMP AUTH HOLD', 'LIME*TEMP HOLD']) if (read(hold)) booked.push([sender, hold]);
    assert.equal(read('BLUE HARBOR')?.kind, 'transaction', `${sender}: the same layout with an ordinary shop is added`);
  }
  assert.deepEqual(booked, []);
});

test('a debit that has left stays one when its note is about giving money back', () => {
  const left = (note) => `AED 50.00 was debited from your card ending 1234 at NOON.COM on 10/10/2026. ${note}`;
  all([
    left('Refund for your cancelled order has been credited to your card.'), left('It is not processed and credited to your card.'), left('It has been refunded to your card in error.'),
    left('It has been reversed to the beneficiary.'), left('Transaction failed. The amount will be reversed within 7 working days.'), left('Subject to merchant confirmation.'),
    'تم خصم مبلغ 50.00 درهم من بطاقتك المنتهية بـ 1234 لدى NOON.COM. تم عكس المبلغ إلى المستفيد.',
  ], null);
  all([left('Transaction declined.'), left('Payment failed.')], 'refused');
  all([left('Reversed.'), left('Transaction refunded.')], 'returned');
});

test('a status that says all is well, or no status at all, changes nothing', () => {
  all([
    receipt('BLUE HARBOR, DUBAI on 10/10/2026. Avl Bal AED 900.00'), receipt('BLUE HARBOR. Status: Approved'), receipt('BLUE HARBOR. Transaction successful.'), receipt('BLUE HARBOR (Completed)'),
    'شراء بمبلغ 50.00 ريال لدى المرسى الازرق. حالة العملية: ناجحة',
  ], null);
});

test('a warning, a condition or a footer is about something else', () => {
  all([
    receipt('BLUE HARBOR. If declined, call 800 1234.'), receipt('BLUE HARBOR. Not authorised by you? Call 800 1234.'), receipt('BLUE HARBOR. Not made by you? Please call us to block your card.'),
    receipt('BLUE HARBOR. Your previous transaction was declined.'), receipt('BLUE HARBOR. Refund of AED 20.00 was initiated.'), receipt('BLUE HARBOR. No fees were charged.'),
    receipt('BLUE HARBOR. Your card request is pending.'), receipt('BLUE HARBOR. Insufficient balance? Top up in the app.'),
    'شراء بمبلغ 50.00 ريال لدى المرسى الازرق. لإلغاء العملية اتصل 8001234567', 'شراء بمبلغ 50.00 ريال لدى المرسى الازرق. تم إلغاء العملية السابقة من التطبيق.',
    'شراء بمبلغ 50.00 ريال لدى المرسى الازرق. لم يتم خصم أي رسوم على هذه العملية', 'شراء بمبلغ 50.00 ريال لدى المرسى الازرق. سيتم إيقاف الشراء عبر الانترنت بعد 3 محاولات',
    'شراء بمبلغ 50.00 ريال لدى المرسى الازرق. في حال تم إلغاء العملية يرجى التواصل مع المتجر.',
  ], null);
});

test('what was waiting has happened when the same sentence says so', () => {
  all(['Refund of AED 50.00 has been initiated and credited to your card.', 'Refund of AED 50.00 to card 1234 is being reversed and was credited to your card.'], null);
  all(['Refund of AED 50.00 will be debited and credited to your card.', 'Refund of AED 50.00 has been initiated.'], 'waiting');
});

test('a shop whose name ends with such a word is a shop', () => {
  all([receipt('AL MAYA FOOD PROCESSING, DUBAI'), receipt('BLUE HOUSE HOLD, DUBAI'), receipt('House of Grill Processing')], null);
  all([receipt('BLUE HARBOR processing'), receipt('Blue Harbor, Dubai Processing')], 'waiting');
});

/* ── What the app does with it ─────────────────────────────────────────── */

/** What is added to the ledger, and the reader that looked. */
function read(cc, cur, sender, text) {
  country.setActiveCountry(cc); markets.setActiveMarket(cc === 'AE' || cc === 'SA' ? cc : 'ZZ'); markets.setLedgerCurrency(cur, currencyMinorUnits(cur) ?? 2);
  const session = createLaunchAlertSession({ overrides: {}, activeMarket: cc, pinnedCurrency: cur, bestEffort: { enabled: true, country: cc } });
  const inspection = session.inspect(text, sender);
  const market = cc === 'AE' || cc === 'SA' ? cc : null;
  const parsed = (market ? session.parse(text, sender, inspection, market, at) : null) ?? (market ? null : session.parseUnproven(text, sender, inspection, at));
  return { parsed, session };
}
function app(cc, cur, sender, text) {
  const { parsed, session } = read(cc, cur, sender, text);
  if (parsed) return `${parsed.kind} ${parsed.type}`;
  const kinds = ['inbox', 'push'].map((channel) => inspectSourceFreeRefusedAlert({ source: text, sender, observedAt: at, channel, session }));
  return kinds.map((decision) => decision.kind).join('/');
}

const BANKS = [
  ['AE', 'AED', 'EmiratesNBD', (shop, tail) => `Purchase of AED 50.00 with Debit Card ending 1234 at ${shop}, DUBAI${tail}. Avl Bal AED 900.00`],
  ['AE', 'AED', 'ADCBAlert', (shop, tail) => `Your debit card XXX1234 was used for AED50.00 on 10/10/2026 at ${shop}, DUBAI-AE${tail}`],
  ['AE', 'AED', 'FAB', (shop, tail) => `Card Purchase\nCard No XXXX1234\nAED 50.00\n${shop} DUBAI ARE\n10/10/26 11:00${tail}\nAvailable Balance AED 900.00`],
  ['SA', 'SAR', 'SAB', (shop, tail) => `PoS Purchase\nCard: *1234\nAmount: SAR 50.00\nAt: ${shop}${tail}\nOn: 2026-10-10 11:00`],
  ['SA', 'SAR', 'AlRajhiBank', (shop, tail) => `PoS Purchase\nCard:1234;mada\nAmount:SAR 50\nMerchant:${shop}${tail}\nDate:10/10/26 11:00`],
  ['GB', 'GBP', 'Barclays', (shop, tail) => `You paid £50.00 at ${shop} with your card ending 1234${tail}.`],
  ['US', 'USD', 'Chase', (shop, tail) => `You made a $50.00 transaction with ${shop} on card ending 1234${tail}.`],
];

test('no bank\'s receipt becomes spending when it says the payment did not go through, and none is lost', () => {
  const wrong = [];
  for (const [cc, cur, sender, format] of BANKS) {
    assert.equal(app(cc, cur, sender, format('BLUE HARBOR', '')), 'transaction expense', `${sender}: the ordinary receipt is still added`);
    for (const tail of ['. Declined', '. Transaction cancelled', ' - Refunded', '. Reversed by merchant', ' (Pending)', '. On hold', '. Not completed', '. Transaction failed']) {
      const got = app(cc, cur, sender, format('BLUE HARBOR', tail));
      if (got.includes('expense') || got.includes('ignored')) wrong.push(`${sender} "${tail}": ${got}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test('the balance never stands in for a payment that did not go through', () => {
  // The refused amount stepped aside, and "charged … AED 500.00" was read as the payment: ten times too much.
  for (const text of ['Your debit card XXX1234 linked to acc. XXX810001 was used for AED50.00 on 10/10/2026 14:22:10 at BLUE HARBOR, DUBAI-AE (Your Card Was Not Charged). Avl.Bal AED 500.00.',
    'Purchase of AED 50.00 with Debit Card ending 1234 at BLUE HARBOR, ABU DHABI. Your card was not charged. Avl Bal AED 500.00']) assert.equal(app('AE', 'AED', 'ADCB', text), 'declined/declined', text);
});

test('a purchase that "has been reversed" is money back, and a bare "transaction" that was is a question', () => {
  for (const text of ['From HSBC: 10OCT26 PURCHASE of AED 50.00 at BLUE HARBOR *Has Been Reversed*',
    'Online purchase of AED 50.00 from Blue Harbor Karama, AL AIN on 10/10/2026 has been reversed using card 1234.',
    'Your purchase of AED 50.00 at BLUE HARBOR on card 1234 has been reversed.', 'Purchase of AED 50.00 at BLUE HARBOR with card 1234 has been refunded.']) {
    assert.equal(app('AE', 'AED', 'EmiratesNBD', text), 'transaction income', text);
  }
  // It does not say whether that money had gone out or come in.
  assert.equal(app('AE', 'AED', 'EmiratesNBD', 'The transaction of AED 500.00 at NOON on your Credit Card 1234 has been reversed.'), 'review/review');
});

test('a status word nobody here knows is a question in the UAE, and the world reader\'s to judge elsewhere', () => {
  const maib = (status) => `Op: Tovary i uslugi\nKarta: *4417\nStatus: ${status}\nSumma: 186.4 MDL\nDost: 5230.18\nData/vremya: 11.10.26 18:37\nAdres: LINELLA 41\nPodderzhka: +37322450603`;
  // "Odobrena" is "approved" and "Otklonena" is "declined"; the first is a payment like any other.
  assert.equal(app('MD', 'MDL', 'maib', maib('Odobrena')), 'transaction expense');
  assert.equal(app('MD', 'MDL', 'maib', maib('Otklonena')).includes('expense'), false);
  assert.equal(app('ID', 'IDR', 'BCA', 'BCA: Pembayaran QRIS Rp45.000 di KOPI KENANGAN. Status: Berhasil. 11/10/26 18:37'), 'transaction expense');
  assert.equal(app('AE', 'AED', 'EmiratesNBD', 'Purchase of AED 50.00 with Debit Card ending 1234 at NOON, DUBAI. Status: Parked. Avl Balance is AED 900.00'), 'review/review');
  // It may be the name of the shop.
  assert.equal(app('AE', 'AED', 'EmiratesNBD', 'Purchase of AED 50.00 with Debit Card ending 1234 at THE CANCELLED. Avl Balance is AED 900.00'), 'review/review');
});

test('an alert no reader can draft is still remembered as declined when the bank says so', () => {
  assert.equal(app('AE', 'AED', 'EmiratesNBD', 'عملية شراء ملغاة بقيمة 50.00 درهم لدى المرسى الازرق').includes('ignored'), false);
  // A bill that falls due is no payment that waits: it stays a question.
  assert.equal(app('AE', 'AED', 'EmiratesNBD', 'Credit card bill: Minimum payment AED 100.00 due on 25 Oct for card 1234.').split('/')[1], 'review');
});

/* ── What a bank says about payments in general ────────────────────────── */

test('a note about payments in general is not about this one', () => {
  const paid = 'You paid £12.50 at BLUE HARBOR with your card ending 1234.';
  for (const note of [
    'Your available balance may not include pending transactions.', 'Some transactions may still be pending.', 'For failed transactions, the amount will be refunded within 5 days.',
    'Refunds may take 5 to 7 days.', 'Refund, if any, will be credited to your card.', 'Ausstehende Zahlungen sind im Saldo nicht enthalten.', 'Les opérations en attente ne sont pas comprises dans le solde.',
    'Las compras pendientes no se incluyen en el saldo.', 'Compras pendentes podem não aparecer no saldo.', 'Le transazioni in attesa non sono incluse nel saldo.', 'Openstaande betalingen zijn niet meegeteld in het saldo.',
    'Saldo nie obejmuje: transakcje oczekujące.', 'Bekleyen işlemler bakiyeye dahil değildir.', 'قد لا يشمل الرصيد العمليات المعلقة.',
  ]) {
    const text = `${paid} ${note}`;
    const read = withoutGeneralNotes(text);
    assert.equal(read.trimEnd(), paid, note);
    assert.equal(read.length, text.length, 'every other letter keeps its place');
  }
  for (const text of [
    `${paid} Transaction pending.`, `${paid} Your transaction is pending.`, `${paid} This transaction may still be pending.`, `${paid} You have 2 pending transactions.`,
    `${paid} Refund of £5.00 is pending.`, 'Some transactions may still be pending. You paid £12.50 at BLUE HARBOR.', paid,
  ]) assert.equal(withoutGeneralNotes(text), text);
});

test('what a bank prints under every purchase does not keep one from being added', () => {
  const layouts = [
    ['AE', 'AED', 'FAB', 'Your card ending 1234 was used for AED 12.50 at BLUE HARBOR, DUBAI. Avl Bal AED 4,000.00.'],
    ['QA', 'QAR', 'QNB', 'QAR 12.50 was spent on your card 1234 at BLUE HARBOR on 10/10/2026.'],
    ['KW', 'KWD', 'NBK', 'KWD 12.500 was spent on your card 1234 at BLUE HARBOR on 10/10/2026.'],
    ['BH', 'BHD', 'NBB', 'BHD 12.500 was spent on your card 1234 at BLUE HARBOR on 10/10/2026.'],
    ['OM', 'OMR', 'bankmuscat', 'Your Debit Card ending 1234 was used for OMR 12.500 at BLUE HARBOR on 10/10/2026.'],
    ['US', 'USD', 'Chase', 'You made a $12.50 transaction with BLUE HARBOR on card ending 1234.'],
    ['GB', 'GBP', 'Barclays', 'You paid £12.50 at BLUE HARBOR with your card ending 1234.'],
    ['IN', 'INR', 'ICICIB', 'INR 1,250.00 spent on ICICI Bank Card XX1234 on 10-Oct-26 at BLUE HARBOR.'],
    ['NG', 'NGN', 'GTBank', 'Acct: ******1234 Amt: NGN5,000.00 DR Desc: POS PURCHASE BLUE HARBOR Date: 10-Oct-2026.'],
  ];
  const kept = [];
  for (const [cc, cur, sender, purchase] of layouts) {
    for (const note of ['', 'Your available balance may not include pending transactions.', 'For failed transactions, the amount will be refunded within 5 days.',
      'Never share your OTP, PIN or CVV with anyone.', 'We will never ask for your PIN.', 'T&Cs apply.']) {
      const got = app(cc, cur, sender, `${purchase} ${note}`.trim());
      if (got !== 'transaction expense') kept.push(`${sender} "${note}": ${got}`);
    }
    // The same place, and a word about this very payment.
    const waits = app(cc, cur, sender, `${purchase} Transaction pending.`);
    if (waits.includes('expense') || waits.includes('ignored')) kept.push(`${sender} "Transaction pending.": ${waits}`);
  }
  assert.deepEqual(kept, []);
});

/** One finished purchase in the words of five banks, with one more sentence behind it. */
const PAID = [
  ['AE', 'AED', 'EmiratesNBD', (note) => `Purchase of AED 50.00 with Debit Card ending 1234 at BLUE HARBOR, DUBAI. Avl Balance is AED 900.00. ${note}`],
  ['AE', 'AED', 'ADCBAlert', (note) => `Your debit card XXX1234 was used for AED50.00 on 10/10/2026 at BLUE HARBOR, DUBAI-AE. Avl.Bal AED 900.00. ${note}`],
  ['GB', 'GBP', 'Barclays', (note) => `You paid £50.00 at BLUE HARBOR on 11/10/2026 with card ending 1234. ${note}`],
  ['US', 'USD', 'Chase', (note) => `You made a $50.00 transaction with BLUE HARBOR on card ending 1234 on Oct 11, 2026. ${note}`],
  ['IN', 'INR', 'HDFCBK', (note) => `Rs.249.00 spent on card XX1234 at BLUE HARBOR on 11-10-26. ${note}`],
];

test('a sentence about payments in general leaves the purchase in front of it alone', () => {
  const wrong = [];
  for (const note of [
    'Refunds take 5 to 7 days.', 'No refund without receipt.', 'No refunds or exchanges.', 'Cancelled orders are refunded by the merchant.', 'Failed transactions are refunded automatically.',
    'Declined transactions do not affect your balance.', 'Transaction cannot be cancelled.', 'This payment is final and cannot be reversed.', 'Your card expires on 11/28.', 'Hold on to your receipt.',
    'A hold may apply for hotels and petrol stations.', 'This is not a hold.', 'Purchase requires no further action.', 'Transaction initiated by you.', 'Awaiting your feedback on our app.',
    'Payments made at weekends may show as pending until Monday.', 'Pending transactions are not included in your balance.', 'Rückerstattungen dauern 5 bis 7 Tage.', 'Les remboursements prennent 5 à 7 jours.',
    'Las devoluciones tardan de 5 a 7 días.', 'Terugbetalingen duren 5 tot 7 dagen.', 'Zwroty trwają od 5 do 7 dni.', 'Возврат средств занимает 5-7 дней.',
  ]) for (const [cc, cur, sender, paid] of PAID) { const got = app(cc, cur, sender, paid(note)); if (got !== 'transaction expense') wrong.push(`${sender} "${note}": ${got}`); }
  assert.deepEqual(wrong, []);
});

test('a sentence that says this one did not happen, went back or still waits keeps it off the ledger', () => {
  const wrong = [];
  for (const note of [
    'It was withdrawn by the merchant.', 'Transaction unconfirmed.', 'Transaction unsuccesful.', 'It is over your limit.', 'No money has left your account.', 'It was knocked back by your bank.', 'The payment has been withheld.',
    'We have returned the funds to your account.', "We've blocked it.", 'Your card is frozen.', 'Chargeback raised.', 'The transaction has not gone through.', 'No money was taken.', 'It has been turned down.',
    'You will not be charged.', "It couldn't be completed.", 'Your daily limit was exceeded.', 'The merchant has cancelled the transaction.', 'Waiting for the merchant to confirm.', 'Approve in the app to complete the payment.',
    'Enter the OTP to complete this purchase.', "You don't have enough money in your account.", 'Not enough funds.', 'You did not have sufficient balance.', 'Not yet charged.',
    'It is one of your pending transactions and has not been deducted from your balance.',
  ]) for (const [cc, cur, sender, paid] of PAID) { const got = app(cc, cur, sender, paid(note)); if (got.includes('expense') || got.includes('income')) wrong.push(`${sender} "${note}": ${got}`); }
  // Banks elsewhere say it in their own words.
  for (const [cc, cur, sender, text] of [
    ['DE', 'EUR', 'Sparkasse', 'Kartenzahlung 24,99 EUR bei REWE am 11.10.2026 mit Karte 1234. Karte gesperrt.'], ['DE', 'EUR', 'Sparkasse', 'Kartenzahlung 24,99 EUR bei REWE am 11.10.2026 mit Karte 1234. Kein Geld abgebucht.'],
    ['NL', 'EUR', 'ING', 'Je hebt 24,99 EUR betaald bij Albert Heijn met pas 1234. Te weinig saldo.'], ['RU', 'RUB', 'Sberbank', 'MIR-1234 11.10.26 14:22 Покупка 249р ПЯТЕРОЧКА. Неверный ПИН.'],
  ]) { const got = app(cc, cur, sender, text); if (got.includes('expense') || got.includes('income')) wrong.push(`${sender} "${text}": ${got}`); }
  assert.deepEqual(wrong, []);
});

test('a limit the reader set for alerts stops no payment, the card\'s own limit does', () => {
  const said = (text) => app('US', 'USD', '24273', text);
  for (const text of ['Charge over set limit: $24.86, Credit card 1234, TARGET T-1892, 10/11/26.', 'Card payment of $24.86 at TARGET with card ending 1234. Over your alert limit.']) assert.equal(said(text), 'transaction expense', text);
  for (const text of ['Purchase of $24.86 at TARGET with card ending 1234. Over your daily limit.', 'Purchase of $24.86 at TARGET with card ending 1234 is over your limit.']) assert.ok(!said(text).includes('expense'), text);
});

test('a status field is believed when it says that all went well, and asked about otherwise', () => {
  const wrong = [];
  const card = (note) => `Card payment £24.99 at Tesco with card ending 1234. ${note}`;
  for (const note of ['Status: Success', 'Payment status: Approved', 'Status: Gebucht', 'Status: Erfolgreich', 'Estado: Aprobada', 'Statut: Validé', 'Stato: Contabilizzato', 'Durum: Onaylandı', 'Статус: Исполнено', 'Stav: Zaúčtováno']) {
    const got = app('GB', 'GBP', 'Barclays', card(note)); if (got !== 'transaction expense') wrong.push(`${note}: ${got}`);
  }
  for (const note of ['Status: Declined', 'Status: Abgelehnt', 'Status: Zwevend', 'Estado: Rechazada', 'Statut: Refusé', 'Stato: Stornato', 'Durum: Reddedildi', 'Статус: Отклонено', 'Stav: Zamítnuto', 'Status: Blorbish']) {
    const got = app('GB', 'GBP', 'Barclays', card(note)); if (got.includes('expense')) wrong.push(`${note}: ${got}`);
  }
  assert.deepEqual(wrong, []);
});

test('元 behind NT$ or HK$, or alone in Taiwan, is the money of the place', () => {
  const amountOf = (...alert) => read(...alert).parsed?.amountFils ?? null;
  assert.equal(amountOf('TW', 'TWD', '玉山銀行', '您刷卡消費NT$249元 星巴克'), 24900);
  assert.equal(amountOf('TW', 'TWD', '玉山銀行', '您刷卡消費249元 星巴克'), 24900);
  assert.equal(amountOf('HK', 'HKD', 'HSBC', '您的信用卡簽賬HK$249.00元 於星巴克'), 24900);
  assert.equal(amountOf('CN', 'CNY', '95555', '您尾号1234的信用卡消费人民币249.00元 星巴克'), 24900);
});

test('RESERVED is a shop where the shop stands, and a hold everywhere else', () => {
  const wrong = [];
  for (const [cc, cur, sender, format] of BANKS) { const got = app(cc, cur, sender, format('RESERVED', '')); if (got !== 'transaction expense') wrong.push(`${sender}: ${got}`); }
  for (const [cc, cur, sender, hold] of [
    ['GB', 'GBP', 'Monzo', 'Reserved £50.00'], ['GB', 'GBP', 'Barclays', '£50.00 RESERVED at SHELL with your card ending 1234'], ['DE', 'EUR', 'N26', 'Reserved €50.00 at SHELL'],
    ['AE', 'AED', 'EmiratesNBD', 'Purchase of AED 50.00 with Debit Card ending 1234 at BLUE HARBOR, DUBAI. Reserved. Avl Bal AED 900.00'],
  ]) { const got = app(cc, cur, sender, hold); if (got.includes('expense')) wrong.push(`${sender} ${hold}: ${got}`); }
  assert.deepEqual(wrong, []);
  // What stands in the shop's field is a name only when it is the whole of it.
  all(['Purchase of AED 50.00 with Debit Card ending 1234 at THE STORE cancelled by merchant'], 'refused');
});
