'use strict';
/**
 * A bank that writes no verb ("Purchase of AED 86.40 with Credit Card ending
 * 1234 at CARREFOUR MARINA, DUBAI") is read field by field to its end. 1.0.8
 * ended a known shop at its brand and a restaurant at its type, so the branch
 * or district behind it was an unread word and the payment only asked.
 * Everything here is invented; no text comes from a real message.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const country = load('@/lib/country');
const markets = load('@/lib/markets');
const { createLaunchAlertSession } = load('@/lib/launch-alert-parser');
const { inspectSourceFreeRefusedAlert } = load('@/lib/auto-import');
const at = new Date(2026, 9, 12, 12).getTime();

function read(text, cc = 'AE', cur = 'AED', sender = cc === 'AE' ? 'EmiratesNBD' : 'AlRajhiBank') {
  country.setActiveCountry(cc); markets.setActiveMarket(cc); markets.setLedgerCurrency(cur, 2);
  const session = createLaunchAlertSession({ overrides: {}, activeMarket: cc, pinnedCurrency: cur, bestEffort: { enabled: true, country: cc } });
  const parsed = session.parse(text, sender, session.inspect(text, sender), undefined, at);
  return parsed && parsed.kind === 'transaction' ? { type: parsed.type, amount: parsed.amountFils, shop: parsed.merchant } : null;
}

const formats = (cur) => [
  (shop) => `Purchase of ${cur} 86.40 with Credit Card ending 1234 at ${shop}, DUBAI. Avl Cr. Limit is ${cur} 12,000.00`,
  (shop) => `Purchase of ${cur} 86.40 at ${shop} with Debit Card ending 1234. Avl Bal ${cur} 900.00`,
  (shop) => `Purchase of ${cur} 86.40 with Debit Card ending 1234 at ${shop} on 10/10/2026`,
  (shop) => `Purchase of ${cur} 86.40 with Debit Card ending 1234 at ${shop}. Avl Bal ${cur} 900.00`,
  (shop) => `PURCHASE OF ${cur} 86.40 WITH DEBIT CARD ENDING 1234 AT ${shop}. AVL BAL ${cur} 900.00`,
];

const SHOPS = [
  'CARREFOUR', 'CARREFOUR MARINA', 'CARREFOUR AL BARSHA', 'Carrefour Marina', 'CARREFOUR 12 AL BARSHA', 'CARREFOUR - MARINA', 'MCDONALDS DEIRA', "MCDONALD'S MARINA",
  'KFC AL BARSHA', 'STARBUCKS JBR', 'STARBUCKS #1023 JBR', 'STARBUCKS DUTY FREE T3', 'IKEA FESTIVAL CITY', 'ENOC AL QUOZ', 'ADNOC 802 KHALIFA CITY', 'UBER *TRIP MARINA',
  'SPINNEYS (MARINA)', 'LULU HYPERMARKET AL BARSHA', 'ASTER PHARMACY MARINA', 'AL MADINA SUPERMARKET KARAMA', 'BLUE HARBOR CAFE JBR', 'SILVER TRADING DEIRA',
  // A word of the name that ends like a verb is still the name.
  'THREE BROTHERS CAFE', 'GOLDEN FORKS CAFE DEIRA', 'Golden Forks Deira', 'SAMS BURGERS JBR', 'NOON MINUTES DARK STORE 14', 'SHAKES AND FRIES MARINA',
];

for (const [cc, cur] of [['AE', 'AED'], ['SA', 'SAR']]) {
  test(`${cc}: a shop with its branch or district is one name, in every format without a verb`, () => {
    for (const shop of SHOPS) for (const [index, format] of formats(cur).entries()) {
      const got = read(format(shop), cc, cur);
      assert.ok(got && got.type === 'expense' && got.amount === 8640, `${shop} / format ${index}: ${JSON.stringify(got)}`);
      const first = shop.split(/[\s*-]/)[0].replace(/'/g, '').slice(0, 4).toLowerCase();
      assert.ok(got.shop.replace(/['’]/g, '').toLowerCase().startsWith(first), `${shop} / format ${index} became ${got.shop}`);
    }
  });

  test(`${cc}: what became of the money, written behind the name, is never the shop's branch`, () => {
    for (const shop of ['CARREFOUR', 'CARREFOUR MARINA', 'BLUE HARBOR', 'BLUE HARBOR CAFE', 'HARBOR', 'BLUE HARBOR, DUBAI']) {
      for (const outcome of ['refunded', 'returned', 'REFUNDED', 'declined', 'failed', 'cancelled', 'rejected', 'unsuccessful', 'blocked', 'timed out', 'stalled', 'on hold', 'not completed', 'requires approval', 'was declined',
        'DECLINED', 'FAILED', 'CANCELLED', 'ON HOLD', 'NOT COMPLETED', 'REQUIRES APPROVAL']) {
        for (const [index, format] of formats(cur).entries()) {
          const got = read(format(`${shop} ${outcome}`), cc, cur);
          assert.ok(!got || got.type !== 'expense', `${shop} ${outcome} / format ${index}: ${JSON.stringify(got)}`);
        }
      }
    }
  });
}

test('a refusal behind the name also wins over a verb in front of it', () => {
  for (const [text, sender] of [
    ['Trx. of AED 42.10 on your a/c ****1234 at BLUE HARBOR cancelled. Avl Bal is AED 1234.56', 'ADIB'],
    ['Your Credit Card XXX1234 was used for AED50.00 at BLUE HARBOR declined on 11/10/2026. Avl. Cr.limit is AED4,000.00', 'ADCBAlert'],
    ['Card ending 1234 was charged AED 47.99 at CARREFOUR MARINA failed. Available balance AED 99,999.00.', 'FAB'],
    ['AED 89.50 spent at BLUE HARBOR rejected on Card 1234.', 'Mashreq'],
    ['Payment of AED 86.40 to BLUE HARBOR declined with Debit Card ending 1234.', 'EmiratesNBD'],
  ]) assert.equal(read(text, 'AE', 'AED', sender), null, text);
});

test('a shop whose own name holds such a word keeps its payments', () => {
  for (const shop of ['ACCESS DENIED CAFE', 'FAILED BAKERY', 'VOIDED GAMES', 'EXPIRED VINYL STORE', 'TIMEOUT MARKET']) {
    const got = read(`Purchase of AED 86.40 with Debit Card ending 1234 at ${shop} on 10/10/2026`);
    assert.ok(got && got.type === 'expense' && got.amount === 8640, `${shop}: ${JSON.stringify(got)}`);
  }
});

test('a reversed purchase is money back from the shop, not from a shop called "… reversed"', () => {
  for (const line of ['BLUE HARBOR reversed on 10/10/2026', 'BLUE HARBOR REVERSED', 'BLUE HARBOR, DUBAI REVERSED']) {
    const got = read(`Purchase of AED 86.40 with Debit Card ending 1234 at ${line}. Avl Bal AED 900.00`);
    assert.deepEqual(got, { type: 'income', amount: 8640, shop: 'Blue Harbor' }, line);
  }
});

test('what is not booked because of the word behind the shop is asked or kept as declined, never lost', () => {
  markets.setActiveMarket('AE'); markets.setLedgerCurrency('AED', 2); country.setActiveCountry('AE');
  const session = createLaunchAlertSession({ overrides: {}, activeMarket: 'AE', pinnedCurrency: 'AED', bestEffort: { enabled: true, country: 'AE' } });
  for (const line of ['THE CANCELLED', 'BLUE HARBOR refunded', 'BLUE HARBOR returned', 'BLUE HARBOR, DUBAI refunded', 'BLUE HARBOR VOIDED']) {
    const source = `Purchase of AED 86.40 with Debit Card ending 1234 at ${line}. Avl Bal AED 900.00`;
    for (const channel of ['inbox', 'push']) {
      const decision = inspectSourceFreeRefusedAlert({ source, sender: 'EmiratesNBD', observedAt: at, channel, session });
      assert.equal(decision.kind, 'review', `${channel}: ${line}`);
      const { event } = decision.candidate;
      assert.equal(event.amount.value?.minorUnits, '8640', line);
      assert.equal(event.status, 'informational', `${line}: nobody adds it with one tap`);
    }
  }
  // Behind a shop's name "cancelled" has one meaning only: the alert is listed among the declined ones.
  for (const line of ['BLUE HARBOR cancelled', 'BLUE HARBOR CANCELLED on 10/10/2026']) for (const channel of ['inbox', 'push']) {
    const source = `Purchase of AED 86.40 with Debit Card ending 1234 at ${line}. Avl Bal AED 900.00`;
    assert.equal(inspectSourceFreeRefusedAlert({ source, sender: 'EmiratesNBD', observedAt: at, channel, session }).kind, 'declined', `${channel}: ${line}`);
  }
});

test('a condition or a promise behind the shop is not its branch', () => {
  for (const tail of ['IF APPROVED', 'PENDING APPROVAL', 'requires confirmation', 'REFUND SOON']) {
    const got = read(`Purchase of AED 86.40 with Debit Card ending 1234 at CARREFOUR ${tail}. Avl Bal AED 900.00`);
    assert.equal(got, null, `${tail}: ${JSON.stringify(got)}`);
  }
});

test('words that say nothing about the payment leave the amount and the shop as they are', () => {
  // The regional grammar stops at a word it cannot place; the worldwide reader then judges the sentence, as in every other country.
  for (const tail of ['AED', 'GET CASHBACK', 'soared']) {
    const got = read(`Purchase of AED 86.40 with Debit Card ending 1234 at CARREFOUR ${tail}. Avl Bal AED 900.00`);
    assert.ok(got && got.type === 'expense' && got.amount === 8640 && /^carrefour/i.test(got.shop), `${tail}: ${JSON.stringify(got)}`);
  }
});
