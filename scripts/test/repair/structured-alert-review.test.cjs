'use strict';
// Fictional layouts, no bank registry, inferred country or trusted sender.
const assert = require('node:assert/strict');
const test = require('node:test');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const { createLaunchAlertSession, inspectGenericBankEventForReview: review } = load('@/lib/launch-alert-parser');
const { parseLocalMessageRecord, parseLocalMessageRecordPossible, LOCAL_NOTIFICATION_SENDER } = load('@/lib/local-message-record');
const { readPossibleTransaction, admitPossibleTransaction } = load('@/lib/possible-transaction');
const { parseHistoricalMessageRecords } = load('@/lib/historical-import');

const observedAt = '2026-10-08T14:00:00.000Z';
const now = new Date('2026-10-08T14:01:00.000Z');
const uuid = '5b076f8e-09d4-4b50-af1e-94060785613a';
/** `adds` false: the person turned automatic adding off, so every reading below waits in Review. */
const sessionFor = (currency, adds = true) => createLaunchAlertSession({
  overrides: {}, pinnedCurrency: currency, activeMarket: 'ZZ', fxLookup: () => null,
  bestEffort: { enabled: adds, country: null },
});

const examples = [
  ['Kort: ••4588\nBelopp: −125,50 SEK\nSaldo: 4050,10 SEK', 'SEK', '12550', '405010', 'debit'],
  ['ბარათი ****4588\nთანხა +125.50 GEL\nბალანსი 4050.10 GEL', 'GEL', '12550', '405010', 'credit'],
  ['เงินออก -THB 125.50\nบัตร ****4588\nคงเหลือ THB 1,234.00', 'THB', '12550', '123400', 'debit'],
  ['계좌 **4588\n-12500 KRW\n잔액: 40500 KRW', 'KRW', '12500', '40500', 'debit'],
  ['ধনরাশি: +BDT ১২৫.৫০\nকার্ড: ****৪৫৮৮\nব্যালেন্স: BDT ২০০.০০', 'BDT', '12550', '20000', 'credit'],
  ['धनराशि: -INR ३७.५०\nकार्ड: ****४५८८\nशेष: INR १२००.५०', 'INR', '3750', '120050', 'debit'],
  ['કાર્ડ: ****૪૫૮૮\n+INR ૨૫.૦૦\nબેલેન્સ: INR ૭૫.૦૦', 'INR', '2500', '7500', 'credit'],
  ['Отримано +125,50 UAH. Картка *4588. Залишок: 200 UAH.', 'UAH', '12550', '20000', 'credit'],
  ['VISA ••4588 | -EUR 25.10 | CAFE | 2026-10-08', 'EUR', '2510', null, 'debit'],
];

for (const [index, [source, currency, minorUnits, balance, direction]] of examples.entries()) {
  test(`signed format ${index + 1} retains exact ${currency} and side without asserting settlement`, () => {
    const event = review(source);
    assert.equal(event?.status, 'unknown');
    assert.equal(event.direction, direction);
    assert.equal(event.amount.value.currency, currency);
    assert.equal(event.amount.value.minorUnits, minorUnits);
    assert.equal(event.balance.value?.minorUnits ?? null, balance);
    assert.equal(event.instrument.value?.last4, '4588');
    const suggestion = readPossibleTransaction(source, null, { ledgerCurrency: currency });
    assert.equal(suggestion.direction, direction);
    assert.equal(suggestion.amounts.find(x => x.id === suggestion.amountId)?.money?.minorUnits, minorUnits);
    const waits = sessionFor(currency, false);
    assert.equal(waits.parseUnproven(source, '', waits.inspect(source, ''), now.getTime()), null);
    // A signed amount, the card's own digits and a balance or a day: the worldwide reader books it, marked to be
    // checked. Only a row that says exactly the same may be added.
    const session = sessionFor(currency);
    const row = session.parseUnproven(source, '', session.inspect(source, ''), now.getTime());
    assert.ok(row, source);
    assert.equal(row.type, direction === 'debit' ? 'expense' : 'income');
    assert.equal(String(row.amountFils), minorUnits);
    assert.equal(row.currency, currency);
    assert.equal(row.card?.last4, '4588');
    assert.match(row.bestEffort?.format ?? '', /^world:/, 'always marked, never presented as proven');
  });
}

test('signed magnitudes agree for known banks, notifications and senderless messages', () => {
  for (const sender of ['', 'CHASE', 'ENBD', 'DEUTSCHEBANK', 'HDFCBK', LOCAL_NOTIFICATION_SENDER]) {
    for (const [sign, direction] of [['-', 'debit'], ['+', 'credit']]) {
      const source = 'VISA ••4588 | ' + sign + '25.10 EUR | CAFE | 2026-10-08';
      const event = review(source, sender);
      assert.equal(event?.direction, direction, sender);
      assert.equal(event.amount.value.minorUnits, '2510', sender);
      assert.equal(event.status, 'unknown', sender);
      assert.equal(event.decision, 'review', sender);
    }
  }
});

test('a bank heading with an instrument reaches structured Review for iOS history, live SMS and notifications', () => {
  const text = 'Compra de 18,35 EUR en PLAZA NORTE con tu tarjeta ****1187.';
  const session = sessionFor('EUR', false);
  const event = review(text);
  assert.equal(event?.amount.value.minorUnits, '1835');
  assert.equal(event?.merchant.value, 'PLAZA NORTE');
  assert.equal(event.status, 'unknown', 'remains eligible for the taught format and confirmation paths');
  assert.equal(event.direction, 'debit');
  for (const source of ['message', 'notification']) {
    const sender = source === 'message' ? 'Wafra Shortcut' : LOCAL_NOTIFICATION_SENDER;
    const record = JSON.stringify({ v: 1, id: uuid, observedAt, source, sender, text });
    const outcome = parseLocalMessageRecord(record, now, null, session);
    assert.equal(outcome.kind, 'review', source);
    assert.equal(outcome.milestone, 'none');
    assert.equal(outcome.item.event.amount.value.minorUnits, '1835');
    assert.equal(outcome.item.event.instrument.value.last4, '1187');
    assert.ok(!JSON.stringify(outcome).includes(text));
  }
  const history = parseHistoricalMessageRecords([JSON.stringify({
    v: 1, id: 'a'.repeat(64), text, receivedAt: observedAt,
  })], {}, now, new Set(), session);
  assert.equal(history.parsed.length, 0);
  assert.equal(history.reviewCandidates[0]?.event?.amount.value.minorUnits, '1835');
});

test('no structured shortcut to a transaction for conflicting, informational or unsafe layouts', () => {
  for (const source of [
    'VISA ••4588\n−125,50 SEK\n+75,00 SEK',
    'VISA ••4588\n−125,50 SEK\nUSD 75.00',
    'VISA ••4588\nSaldo: −125,50 SEK',
    'VISA ••4588\n−125,50 SEK\nOTP 123 456',
    'VISA ••4588\n−125,50 SEK\nhttps://example.com',
    'VISA ••4588 | -EUR 25.10 | CAFE\nＨＴＴＰＳ：／／ＥＸＡＭＰＬＥ．ＣＯＭ',
    'VISA ••4588 | -EUR 25.10 | CAFE\nＳＥＮＤ ＮＯＷ',
    'VISA ••4588\n−125,50 SEK\nPayment declined',
    'VISA ••4588\n−125,50 SEK\nPending authorization',
    'VISA ••4588\n−125,50 SEK\nVISA ••8845',
    'VISA ••4588\n-12.5.50 SEK',
    'VISA ••4588\n-25.00 $',
    'Buy now -EUR 10.00',
    'Pago de tarjeta de crédito ****1234 de 500,00 EUR desde cuenta ***7781',
    'Zahlung von PayPal 120,00 EUR auf Konto ***1234',
    'Compra de 21,90 EUR en PLAZA con tu tarjeta *8855 en 3 cuotas.',
  ]) {
    const result = review(source);
    assert.ok(!result || result.status === 'informational' || result.status === 'future', source);
  }
});

test('live iPhone Review shows editable suggestions without recording a charge or claiming setup success', async () => {
  const markets = load('@/lib/markets');
  const country = load('@/lib/country');
  country.setActiveCountry('SE');
  markets.setActiveMarket('ZZ');
  markets.setLedgerCurrency('SEK', 2);
  const session = sessionFor('SEK', false);
  const formats = { read: async () => null };
  for (const source of ['message', 'notification']) {
    const sender = source === 'message' ? 'Wafra Shortcut' : LOCAL_NOTIFICATION_SENDER;
    const capture = text => parseLocalMessageRecordPossible(
      JSON.stringify({ v: 1, id: uuid, observedAt, source, sender, text }), now, null, session, formats);
    const receipt = 'Kort ••4588\n−125,50 SEK\nSaldo 4 050,10 SEK';
    for (const [text, side] of [[receipt, 'debit'], [receipt.replace('−', '+'), 'credit']]) {
      const result = await capture(text);
      assert.equal(result.kind, 'review');
      assert.equal(result.milestone, 'none');
      assert.equal(result.item.event.status, 'unknown');
      assert.equal(result.item.event.direction, 'unknown', 'the saved question must stay editable');
      assert.equal(result.item.event.amount.value.minorUnits, '12550');
      const possible = result.item.possible;
      const display = readPossibleTransaction(possible.text, possible.sender, { ledgerCurrency: 'SEK', country: 'SE' });
      assert.equal(display.direction, side);
      assert.equal(display.amounts.find(amount => amount.id === display.amountId).money.minorUnits, '12550');
    }
    for (const negative of [receipt + '\nOTP 123 456', receipt + '\nDECLINED', 'Thank you for the coffee!']) {
      assert.equal((await capture(negative)).kind, 'ignored');
    }
  }
});

test('matching spaced thousands in two wallet fields permit only a review suggestion, with original offsets', () => {
  for (const [currency, unit, country] of [['KES', 'Ksh', 'KE'], ['USD', 'USD ', 'US']]) {
    const source = 'Confirmed. You have received ' + unit + '6, 250 from FRIEND. New wallet balance is ' + unit + '11, 700.';
    const context = { country, ledgerCurrency: currency };
    const reading = admitPossibleTransaction(source, '', context);
    assert.equal(reading?.direction, 'credit', source);
    assert.equal(reading.amounts.length, 2);
    assert.deepEqual(reading.amounts.map(a => source.slice(a.span.start, a.span.end)), [unit + '6, 250', unit + '11, 700']);
    assert.deepEqual(reading.amounts.map(a => a.money.minorUnits), ['625000', '1170000']);
    assert.equal(reading.amounts.find(a => a.id === reading.amountId).role, 'transaction');
    const session = sessionFor(currency);
    assert.equal(session.parseUnproven(source, '', session.inspect(source, ''), now.getTime()), null);
    for (const text of [source.split(' New')[0], source.replace('6, 250', '6, 25'),
      source.replace(unit + '11, 700', 'EUR 11, 700'), source + ' OTP 123 456.',
      source + ' Transaction declined.', source.replace('balance is', 'payment is')]) {
      assert.ok(!admitPossibleTransaction(text, '', context)?.amounts.some(a => a.id.startsWith('grouped-')), text);
    }
  }
});
