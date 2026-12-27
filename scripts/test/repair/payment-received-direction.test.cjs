'use strict';
// "Payment received" is the receipt voice: on a card it is a repayment INTO the
// card (a transfer, never spending), on an account it is money arriving. The
// noun "payment" (Arabic "دفعة بمبلغ") is a debit word, and with no stated
// destination the AE/SA grammar booked the whole receipt as an expense titled
// "Account debit" (auto-posted from a bank sender; held in Review as a debit
// once the safety rule held senderless debits).
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const markets = load('@/lib/markets');
const country = load('@/lib/country');
const { parseSms } = load('@/lib/sms-parser');
const { createLaunchAlertSession } = load('@/lib/launch-alert-parser');
const { inspectSourceFreeRefusedAlert } = load('@/lib/auto-import');
const { isUnqualifiedCardRepayment } = load('@/lib/principal-posting-guards');
const at = Date.parse('2026-11-05T10:00:00Z');

function session(market = 'AE') {
  const currency = market === 'SA' ? 'SAR' : 'AED';
  country.setActiveCountry(market);
  markets.setActiveMarket(market);
  markets.setLedgerCurrency(currency, 2);
  return createLaunchAlertSession({ overrides: {}, activeMarket: market, pinnedCurrency: currency,
    bestEffort: { enabled: true, country: market } });
}

function read(market, sender, body) {
  const reader = session(market);
  const inspection = reader.inspect(body, sender);
  const parsed = reader.parse(body, sender, inspection, undefined, at);
  const refused = parsed ? null : inspectSourceFreeRefusedAlert({ source: body, sender, observedAt: at,
    channel: 'inbox', session: reader, existingInspection: inspection });
  return { parsed, refused };
}

const direction = (candidate) => candidate.event ? candidate.event.direction : candidate.direction;

// No destination: neither side is named, so the receipt is never an expense.
for (const [market, sender, body] of [
  ['AE', 'ADIB', 'Payment received AED 80.00.'],
  ['AE', 'ADCB', 'ADCB: Payment received AED 80.00. Thank you'],
  ['AE', 'ENBD', 'Your payment has been received. AED 80.00'],
  ['AE', '', 'Payment received AED 80.00.'],
  ['SA', 'AlRajhiBank', 'Payment received SAR 80.00.'],
  ['AE', 'ADIB', 'تم استلام دفعة بمبلغ 80.00 درهم'],
  ['SA', 'AlRajhiBank', 'تم استلام دفعة بمبلغ 80.00 ريال'],
  ['AE', '', 'تم استلام دفعة بمبلغ 80.00 درهم'],
  ['AE', 'ADIB', 'تم استلام دفعة بمبلغ AED 80.00'],
  ['AE', 'ADIB', 'تم استلام الدفعة بمبلغ 80.00 درهم'],
]) {
  test(`a destination-free payment receipt is never booked as spending (${market}, ${sender || 'no sender'}): ${body}`, () => {
    assert.equal(session(market) && parseSms(body, {}, { sender, observedAt: at }), null);
    const { parsed, refused } = read(market, sender, body);
    assert.equal(parsed, null, 'never auto-posted');
    if (refused.kind === 'review') assert.notEqual(direction(refused.candidate), 'debit');
    else assert.equal(refused.kind, 'ignored');
  });
}

test('a registered issuer\'s bare English receipt waits in Review as incoming money', () => {
  for (const [market, sender, body, currency] of [['AE', 'ADIB', 'Payment received AED 80.00.', 'AED'],
    ['SA', 'AlRajhiBank', 'Payment received SAR 80.00.', 'SAR']]) {
    const { refused } = read(market, sender, body);
    assert.equal(refused.kind, 'review');
    assert.equal(direction(refused.candidate), 'credit');
    assert.deepEqual(JSON.parse(JSON.stringify(refused.candidate.event.amount.value)),
      { currency, minorUnits: '8000', exponent: 2 });
  }
});

// The Arabic receipt names no side either. Its unit ("درهم", "ريال") and its
// noun "دفعة" are read the way a held credit's are: it waits in Review with
// the amount filled in and the direction left to the person, never dropped.
for (const [market, sender, body, currency] of [
  ['AE', 'ADIB', 'تم استلام دفعة بمبلغ 80.00 درهم', 'AED'],
  ['SA', 'AlRajhiBank', 'تم استلام دفعة بمبلغ 80.00 ريال', 'SAR'],
  ['AE', 'ADIB', 'تم استلام دفعة بمبلغ AED 80.00', 'AED'],
  ['AE', 'ADIB', 'تم استلام الدفعة بمبلغ 80.00 درهم', 'AED'],
]) {
  test(`a registered issuer's bare Arabic receipt waits in Review, direction open (${market}): ${body}`, () => {
    const { parsed, refused } = read(market, sender, body);
    assert.equal(parsed, null, 'never auto-posted');
    assert.equal(refused.kind, 'review');
    assert.equal(refused.candidate.kind, 'universal');
    assert.equal(direction(refused.candidate), 'unknown');
    assert.deepEqual(JSON.parse(JSON.stringify(refused.candidate.event.amount.value)),
      { currency, minorUnits: '8000', exponent: 2 });
  });
}

// On a card: a repayment into the card, kept on the existing settlement path.
for (const sender of ['ADCB', '']) {
  test(`a qualified card receipt stays a card repayment, never spending (${sender || 'no sender'})`, () => {
    session();
    const body = 'Payment received AED 500.00 on your card ending 2517. Thank you';
    const parsed = parseSms(body, {}, { sender, observedAt: at });
    assert.equal(parsed.kind, 'cardPayment');
    assert.equal(parsed.cardPaymentSide, 'receipt');
    assert.equal(parsed.transferHint, true);
    assert.equal(parsed.card.last4, '2517');
  });
}

for (const [market, sender, body] of [
  ['AE', 'ADCB', 'Payment received AED 500.00 towards your card ending 2517.'],
  ['AE', '', 'Payment received AED 500.00 towards your credit card ending 2517.'],
  ['AE', 'ADIB', 'تم استلام دفعة بمبلغ 80.00 درهم لبطاقتك المنتهية 4417'],
  ['SA', 'AlRajhiBank', 'تم استلام سداد بمبلغ 80.00 ريال على بطاقتك الائتمانية'],
]) {
  test(`a card receipt outside the qualified grammar is never a purchase (${market}, ${sender || 'no sender'}): ${body}`, () => {
    session(market);
    assert.equal(parseSms(body, {}, { sender, observedAt: at }), null);
    const { parsed, refused } = read(market, sender, body);
    if (parsed) {
      // The launch grammar's own kind, or the worldwide reader's marked row: both stay outside spending and income.
      if (parsed.bestEffort) assert.deepEqual([parsed.kind, parsed.merchant], ['transaction', 'Card payment']);
      else assert.equal(parsed.kind, 'cardPayment');
      assert.equal(parsed.transferHint, true);
    } else if (refused.kind === 'review') {
      assert.notEqual(direction(refused.candidate), 'debit');
    } else {
      assert.equal(refused.kind, 'ignored');
    }
  });
}

// Paying your own card is a transfer, never income. "received a payment" and
// "received payment amount" read as money in (CREDIT_CLAUSE_RE) and the
// receipt was auto-added as income; it now waits in Review as a card
// settlement, like the "we have received your payment of ..." form already did.
for (const [market, sender, body, currency] of [
  ['AE', 'ADCB', 'We have received a payment of AED 500.00 towards your credit card ending 2517', 'AED'],
  ['AE', 'ADCB', 'Received payment of AED 500.00 towards your card ending 2517', 'AED'],
  ['AE', 'ENBD', 'Dear Customer, we have received payment amount AED 500.00 towards your Credit Card XXXX2517', 'AED'],
  ['AE', '', 'We have received a payment of AED 500.00 towards your credit card ending 2517', 'AED'],
  ['SA', 'AlRajhiBank', 'We have received a payment of SAR 500.00 towards your credit card ending 2517', 'SAR'],
  ['AE', 'ADCB', 'Payment received AED 500.00 into your credit card account ending 2517', 'AED'],
  ['AE', 'ADCB', 'Received payment of AED 500.00 into your credit card ending 2517', 'AED'],
  ['AE', 'ADCB', 'AED 500.00 has been credited to your card ending 2517 towards payment', 'AED'],
  ['AE', 'ADCB', 'AED 500.00 has been credited to your card ending 2517 towards payment. Avl limit AED 9,500.00', 'AED'],
  ['AE', '', 'AED 500.00 has been credited to your card ending 2517 towards payment', 'AED'],
  ['AE', 'ADCB', 'AED 500.00 has been credited to your card ending 2517 towards repayment', 'AED'],
  ['AE', 'ADCB', 'AED 500.00 credited to your card ending 2517 towards payment', 'AED'],
  ['AE', 'ADCB', 'AED 500.00 has been credited to your card ending 2517 toward payment', 'AED'],
  ['AE', 'ADCB', 'AED 500.00 has been credited to your card ending 2517 towards payment of your outstanding dues', 'AED'],
  ['AE', 'ADCB', 'We have received a payment of AED 500.00 towards your credit card ending 2517 via online banking', 'AED'],
  ['AE', 'ADCB', 'We have received a payment of AED 500.00 towards your credit card ending 2517 via Smart Pay', 'AED'],
  ['AE', 'ADCB', 'We have received a payment of AED 500.00 towards your credit card ending 2517 from account ending 1234', 'AED'],
  ['AE', 'ADCB', 'We have received a payment of AED 500.00 towards your credit card ending 2517. Apply for a salary transfer loan today', 'AED'],
  ['AE', 'ADCB', 'ADCB: Received payment of AED 500.00 towards your card ending 2517', 'AED'],
  ['AE', 'ADCB', 'Hi, received payment of AED 500.00 towards your card ending 2517', 'AED'],
  // Insurance alone is a card product or premium, not money arriving.
  ['AE', 'ADCB', 'AED 500.00 credited to your card ending 2517 towards payment of insurance premium', 'AED'],
  ['AE', 'ADCB', 'Dear Customer, we have received a payment of AED 500.00 towards your credit card ending 2517 including insurance', 'AED'],
  ['AE', 'ADCB', 'Card Shield Insurance: we have received a payment of AED 500.00 towards your credit card ending 2517', 'AED'],
]) {
  test(`a payment received towards your card is never income (${market}, ${sender || 'no sender'}): ${body}`, () => {
    session(market);
    const core = parseSms(body, {}, { sender, observedAt: at });
    if (core) assert.equal(core.kind, 'cardPayment');
    const { parsed, refused } = read(market, sender, body);
    if (parsed) {
      assert.equal(parsed.kind, 'cardPayment');
      assert.equal(parsed.transferHint, true);
      return;
    }
    assert.equal(refused.kind, 'review');
    assert.equal(refused.candidate.event.family, 'card-payment', 'information, not a draft to confirm as income');
    assert.equal(refused.candidate.event.direction, 'credit', 'the same direction as every held card receipt');
    assert.deepEqual(JSON.parse(JSON.stringify(refused.candidate.event.amount.value)),
      { currency, minorUnits: '50000', exponent: 2 });
  });
}

// Money paid INTO a card is the reader's income unless the card is a credit
// card being repaid: salary, payroll and prepaid cards, a debit card, a
// refund, a named payer and the person's own "you have received" all stay
// what they were before the wider repayment grammar (income, or an income
// draft in Review), never card-payment information.
for (const [market, sender, body] of [
  ['AE', 'ENBD', 'Salary payment received AED 3,000.00 into your Ratibi card ending 1234'],
  ['AE', 'ENBD', 'Your salary payment received AED 3,000.00 into your card ending 1234'],
  ['AE', 'ADCB', 'You have received a payment of AED 750.00 to your debit card ending 4455'],
  ['AE', 'ADCB', 'You have received a payment of AED 750.00 to your prepaid card ending 4455'],
  ['AE', 'ADCB', 'Ahmed Ali sent you money. You have received a payment of AED 750.00 to your card ending 4455'],
  ['AE', 'ADCB', 'Received payment of AED 120.00 into your Visa card ending 4455 via Visa Direct'],
  ['AE', 'ADCB', 'Refund: payment received AED 120.00 into your card ending 4455'],
  ['GB', 'MONZO', 'You have received a payment of GBP 50.00 into your card ending 4455'],
  ['AE', 'ENBD', 'Payment received AED 3,000.00 into your payroll card ending 1234'],
  ['AE', 'ADCB', 'Payment received AED 300.00 in your prepaid card ending 4455'],
  ['US', 'CHASE', 'You received a payment of $50.00 to your debit card ending 4455'],
  ['AE', 'ADCB', 'AED 500.00 has been credited to your debit card ending 4455 towards payment'],
  ['AE', 'ADCB', 'AED 500.00 has been credited to your card ending 4455 towards refund'],
  ['AE', 'ADCB', 'AED 500.00 has been credited to your account ending 1234 towards payment of salary'],
  ['AE', 'ADCB', 'AED 500.00 credited to your card ending 4455 towards payment of insurance claim'],
]) {
  test(`money paid into a non-credit card stays income (${market}, ${sender}): ${body}`, () => {
    const currency = { AE: 'AED', GB: 'GBP', US: 'USD' }[market];
    country.setActiveCountry(market);
    markets.setActiveMarket(market);
    markets.setLedgerCurrency(currency, 2);
    const reader = createLaunchAlertSession({ overrides: {}, activeMarket: market, pinnedCurrency: currency,
      bestEffort: { enabled: true, country: market } });
    const inspection = reader.inspect(body, sender);
    const parsed = reader.parse(body, sender, inspection, undefined, at);
    if (parsed) {
      assert.equal(parsed.kind, 'transaction');
      assert.equal(parsed.type, 'income');
      return;
    }
    const refused = inspectSourceFreeRefusedAlert({ source: body, sender, observedAt: at, channel: 'inbox',
      session: reader, existingInspection: inspection });
    assert.equal(refused.kind, 'review');
    assert.notEqual(refused.candidate.event.family, 'card-payment');
    assert.equal(direction(refused.candidate), 'credit');
  });
}

// "into your debit card" names the receiving card, not a debit: the receipt
// is never booked as a purchase. Real debit-card spending stays spending.
for (const [sender, body] of [
  ['ADCB', 'Payment received AED 300.00 into your debit card ending 4455'],
  ['ADCB', 'Payment received AED 300 into your debit card ending 4455'],
  ['', 'Payment received AED 300.00 into your debit card ending 4455'],
  ['ADCB', 'Payment received AED 300.00 into your Visa debit card ending 4455'],
]) {
  test(`a payment received into a debit card is never an expense (${sender || 'no sender'}): ${body}`, () => {
    session();
    assert.notEqual(parseSms(body, {}, { sender, observedAt: at })?.type, 'expense');
    const { parsed, refused } = read('AE', sender, body);
    if (parsed) assert.notEqual(parsed.type, 'expense');
    else if (refused.kind === 'review') assert.equal(direction(refused.candidate), 'credit');
    else assert.equal(refused.kind, 'ignored');
  });
}
for (const [sender, body] of [
  ['ADCB', 'Purchase of AED 300.00 with your debit card ending 4455 at CARREFOUR'],
  ['ADCB', 'Payment of AED 300.00 made from your debit card ending 4455'],
  // The paying instrument is debit evidence; only a receiving card is blanked.
  ['ADCB', 'Payment received AED 300.00 using your debit card ending 4455 at CARREFOUR'],
  ['ENBD', 'Payment has been received for AED 300.00 with your debit card ending 4455 at SALIK'],
  ['ADCB', 'Your payment has been received AED 300.00 via your debit card ending 4455 at DEWA'],
  ['ADCB', 'Payment received AED 300.00 by debit card ending 4455 at Carrefour'],
  ['ADCB', 'Payment received AED 300.00 via your debit card ending 4455'],
  ['Etisalat', 'Payment received AED 300.00 via debit card ending 4455. Thank you'],
]) {
  test(`debit-card spending stays an expense (${sender}): ${body}`, () => {
    const { parsed } = read('AE', sender, body);
    assert.equal(parsed.kind, 'transaction');
    assert.equal(parsed.type, 'expense');
    assert.equal(parsed.amountFils, 30000);
  });
}

// A claim, insurance, reimbursement or cashback is money arriving, not a
// card repayment, after "towards payment of" and in a title or greeting.
for (const body of [
  'AED 500.00 credited to your card ending 4455 towards payment of your claim',
  'AED 500.00 credited to your card ending 4455 towards payment of insurance claim',
  'AED 500.00 credited to your card ending 4455 towards payment of reimbursement',
  'Cashback, received payment of AED 50.00 towards your card ending 4455',
]) {
  test(`money arriving is not held as a card repayment: ${body}`, () => {
    assert.equal(isUnqualifiedCardRepayment(body), false);
  });
}

// A named payer is the credit hint on a bare Arabic receipt.
test('a bare Arabic receipt naming its payer waits in Review as incoming money', () => {
  const { parsed, refused } = read('AE', 'ADIB', 'تم استلام دفعة بمبلغ 80.00 درهم من أحمد علي');
  assert.equal(parsed, null);
  assert.equal(refused.kind, 'review');
  assert.equal(direction(refused.candidate), 'credit');
});

// Held receipts stay card settlements in Review: information, never a draft
// that could be confirmed as income.
for (const [market, sender, body] of [
  ['AE', 'ADCB', 'Payment received AED 500.00 towards your card ending 2517.'],
  ['AE', '', 'Payment received AED 500.00 towards your credit card ending 2517.'],
]) {
  test(`a held card receipt waits as a card payment, not income (${market}, ${sender || 'no sender'}): ${body}`, () => {
    const { parsed, refused } = read(market, sender, body);
    assert.equal(parsed, null);
    assert.equal(refused.kind, 'review');
    assert.equal(refused.candidate.event.family, 'card-payment');
  });
}

test('an explicit debit card is still not a credit repayment', () => {
  session();
  const parsed = parseSms('Payment received AED 300.00 on your debit card ending 4455. Thank you', {},
    { sender: 'ENBD', observedAt: at });
  assert.notEqual(parsed?.kind, 'cardPayment');
  assert.notEqual(parsed?.type, 'expense');
});

// On an account: money arriving.
for (const [market, sender, body, currency] of [
  ['AE', 'ENBD', 'Payment received AED 500.00 in your account XXXX1234. Avl bal AED 2,000.00', 'AED'],
  ['AE', 'ENBD', 'Payment received AED 500.00 to your account ending 1234.', 'AED'],
  ['AE', '', 'Payment received AED 500.00 in your account XXXX1234.', 'AED'],
  ['AE', 'ADIB', 'تم استلام دفعة بمبلغ 500.00 درهم في حسابك 1234', 'AED'],
  ['SA', 'AlRajhiBank', 'تم استلام دفعة بمبلغ 500.00 ريال في حسابك 1234', 'SAR'],
]) {
  test(`a payment received into an account is income (${market}, ${sender || 'no sender'}): ${body}`, () => {
    session(market);
    const parsed = parseSms(body, {}, { sender, observedAt: at });
    assert.equal(parsed.kind, 'transaction');
    assert.equal(parsed.type, 'income');
    assert.equal(parsed.amountFils, 50000);
    assert.equal(parsed.currency, currency);
    assert.equal(parsed.card.last4, '1234');
  });
}

// A biller's receipt is the reader paying a bill: still an expense.
for (const [sender, body] of [
  ['DEWA', 'Payment received for your DEWA bill AED 300.00'],
  ['ENBD', 'Payment of AED 200.00 has been received for your electricity bill using card 1234'],
]) {
  test(`a biller's payment receipt stays the reader's expense: ${body}`, () => {
    session();
    const parsed = parseSms(body, {}, { sender, observedAt: at });
    assert.equal(parsed.kind, 'transaction');
    assert.equal(parsed.type, 'expense');
  });
}
