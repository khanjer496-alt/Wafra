'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const markets = load('@/lib/markets');
const country = load('@/lib/country');
const { createLaunchAlertSession } = load('@/lib/launch-alert-parser');
const { iosRepaymentEvidence } = load('@/lib/ios-repayment-evidence');

const sender = 'Wafra Notification';
const at = Date.parse('2026-08-10T10:00:00Z');
country.setActiveCountry('AE');
markets.setActiveMarket('AE');
markets.setLedgerCurrency('AED', 2);
const session = createLaunchAlertSession({ overrides: {}, activeMarket: 'AE', pinnedCurrency: 'AED',
  bestEffort: { enabled: false, country: 'AE' } });
function parse(text) {
  const parsed = session.parse(text, sender, session.inspect(text, sender), 'AE', at);
  assert.ok(parsed, 'fixture must pass the shipping parser');
  return parsed;
}
const read = text => iosRepaymentEvidence(text, parse(text), at);

const debit = 'Wio: AED 1,000.00 has been debited from your account XXXX5678 towards payment of Credit Card ending 4321.';
const receipt = 'Emirates NBD: Payment of AED 1,000.00 received towards your Credit Card ending 4321. Thank you.';
const adc = 'ADCB: AED 1,500.00 debited from Acc XXX1122 towards Credit Card XXX2518 payment on 10-08-2026. Avl.Bal is AED 18,500.00';
const funding = { side: 'debit', cardLast4: '4321', fundingLast4: '5678', fundingBank: 'Wio' };
const credited = { side: 'receipt', cardLast4: '4321', issuer: 'Emirates NBD' };

test('a funding header never becomes the issuer, even when the alert names both banks', () => {
  assert.deepEqual(read(debit), funding);
  assert.deepEqual(read(debit.replace('Wio: ', 'Wio Bank\n')), funding);
  assert.deepEqual(read(debit.replace('Wio: ', '').replace('your account', 'your Wio account')), funding);
  assert.deepEqual(read(debit.replace('Credit Card', 'your ENBD Credit Card')), { ...funding, issuer: 'Emirates NBD' });
  assert.deepEqual(read(receipt), credited);
  assert.deepEqual(read(receipt.replace('Emirates NBD: ', '').replace('your Credit', 'your ENBD Credit')), credited);
  assert.deepEqual(read(receipt.replace('. Thank you.', ' from your Wio account XXXX5678.')),
    { ...credited, fundingLast4: '5678', fundingBank: 'Wio' });
});

test('same-bank paired alerts preserve leading zeros and never infer missing endpoints', () => {
  const a = 'FAB: AED 1,000.00 has been deducted from your account 0002 towards payment of your Credit Card ending 5444.';
  const b = 'FAB: Payment of AED 1,000.00 received towards your Credit Card ending 5444. Thank you.';
  assert.deepEqual(read(a), { side: 'debit', cardLast4: '5444', fundingLast4: '0002', fundingBank: 'FAB' });
  assert.deepEqual(read(b), { side: 'receipt', cardLast4: '5444', issuer: 'FAB' });
});

test('the card leg comes from explicit receipt wording and side, including legacy expense-typed receipts', () => {
  const paid = 'ENBD: Your Credit Card 4782********4321 Has Been Paid AED 1,000.00. Thank you for banking with us.';
  assert.equal(parse(paid).type, 'expense');
  assert.deepEqual(read(paid), credited);
  assert.deepEqual(read('ENBD: Payment of AED 1,000.00 has been received on your Credit Card 5492********4321.'), credited);
  assert.deepEqual(read('ENBD: Thank you for your payment of AED 1,000.00 towards your Credit Card 4321. Available limit is now AED 20,000.00'), credited);
  assert.deepEqual(read('We have received your payment of AED 4,120.55 towards your RAKBANK Credit Card ending 7712.'),
    { side: 'receipt', cardLast4: '7712', issuer: 'RAKBANK' });
  assert.deepEqual(read('ADIB: Your payment of AED 1,500.00 has been received towards your ADIB Covered Card ending 4417.'),
    { side: 'receipt', cardLast4: '4417', issuer: 'ADIB' });
});

test('the completed ADCB transfer is eligible, a stated balance is never its principal or proof of time', () => {
  const parsed = parse(adc);
  assert.equal(parsed.kind, 'transaction');
  assert.equal(parsed.amountFils, 150000);
  assert.deepEqual(read(adc), { side: 'debit', cardLast4: '2518', fundingLast4: '1122', fundingBank: 'ADCB' });
  assert.equal(iosRepaymentEvidence(adc, { ...parsed, amountFils: 1850000 }, at), null);
  assert.equal(iosRepaymentEvidence(adc, { ...parsed, date: '2026-08-09' }, at), null);
  assert.equal(iosRepaymentEvidence(adc, parsed, at - 86400000), null);
  const timed = adc.replace('10-08-2026', '10-08-2026 13:30');
  assert.equal(read(timed).eventTs, Date.parse('2026-08-10T09:30:00Z'));
  assert.equal(iosRepaymentEvidence(timed.replace('13:30', '14:01'), parsed, at), null);
  assert.equal(iosRepaymentEvidence(timed.replace('13:30', '24:30'), parsed, at), null);
  assert.equal(iosRepaymentEvidence(adc.replace('10-08-2026', '31-02-2026'), { ...parsed, date: '2026-02-31' }, at), null);
});

test('a matching explicit reference survives as a digest only, independently of side and observation time', () => {
  const suffix = ' Ref: QP567891.';
  const a = read(debit + suffix);
  const b = read(receipt + suffix);
  assert.match(a.reference, /^[a-f0-9]{64}$/);
  assert.equal(a.reference, b.reference);
  assert.notEqual(a.reference, read(receipt + ' Ref: QP567892.').reference);
  assert.deepEqual(a, { ...funding, reference: a.reference });
  assert.doesNotMatch(JSON.stringify(a), /QP567891|XXXX|1,000|debited/);
  for (const ref of ['QP567891', 'AE550000123456789101112', '1234567812345678', 'OTP567891']) {
    assert.equal(iosRepaymentEvidence(debit + ' Ref: ' + ref + '.',
      { ...parse(debit), reference: ref === 'QP567891' ? 'different' : ref }, at), null);
  }
});

test('missing or contradictory source facts, bank identities and account roles cannot qualify', () => {
  const parsed = parse(debit);
  const paid = parse(receipt);
  assert.equal(iosRepaymentEvidence(debit, parsed, NaN), null);
  for (const changes of [
    { bestEffort: {} }, { learnedFormatId: 'unproven' }, { transferHint: false }, { type: 'income' },
    { kind: 'billDue' }, { amountFils: 100001 }, { currency: 'SAR' }, { fxSource: 'fallback' }, { originalCurrency: 'USD' },
    { bankHint: 'FAB' }, { cardPaymentSide: undefined }, { cardPaymentSide: 'receipt' },
    { card: null }, { card: { kind: 'account', last4: '5678' } }, { card: { kind: 'credit', last4: '1234' } },
  ]) assert.equal(iosRepaymentEvidence(debit, { ...parsed, ...changes }, at), null);
  for (const body of [
    debit.slice(5), debit.replace('Wio:', 'Not Wio:'), debit.replace('Wio:', 'Wio FAB:'),
    debit.replace('your account', 'your FAB account'), debit.replace('Credit Card', 'Unknown Credit Card'),
    debit.replace('XXXX5678', 'XXXX567'), debit.replace('XXXX5678', '123XXX56XXX78'),
    debit.replace('XXXX5678', '1234567890125678'), debit.replace('4321', '5555444433334321'),
    debit.replace('account', 'debit card'), debit.replace('Credit Card', 'account'),
    debit.replace('your account XXXX5678', 'your account'), debit.replace('AED ', ''),
    debit.replace('AED', 'USD'), debit.replace('1,000.00', '10,00.00'), debit.replace('1,000.00', '1000.001'),
  ]) assert.equal(iosRepaymentEvidence(body, parsed, at), null, body);
  for (const body of [
    receipt.slice('Emirates NBD: '.length), receipt.replace('your Credit Card', 'your FAB Credit Card'),
    receipt.replace('Credit Card', 'card'), receipt.replace('Credit Card', 'Debit Card'),
    receipt.replace('received', 'pending'), receipt.replace('received', 'not received'),
    receipt.replace('. Thank you.', ' from a third party account XXXX5678.'),
  ]) assert.equal(iosRepaymentEvidence(body, paid, at), null, body);
});

test('even with permissive upstream facts, prompts, reversals and a second movement fail closed', () => {
  const parsed = parse(debit);
  for (const body of [
    'OTP 123456. ' + debit, debit.replace('has been', 'will be'), debit.replace('debited', 'refunded'),
    debit.replace('has been', 'has not been'), debit.replace('debited', 'scheduled to be debited'),
    debit + ' Tap https://example.org to confirm.', debit + ' Security code: 123456.', debit + ' Reversed.',
    debit + ' Refund of AED 1,000.00.', debit + ' AED 1,000.00 sent to Mustafa.', debit + ' ' + receipt,
    debit + ' Fee AED 2.00.', debit + ' Available balance: USD 1,000.00.', debit.replace('Wio', 'Wio\u202e'),
  ]) assert.equal(iosRepaymentEvidence(body, parsed, at), null, body);
});

test('SAR notifications use the Saudi market bank names and cannot inherit a UAE bank alias', () => {
  country.setActiveCountry('SA');
  markets.setActiveMarket('SA');
  markets.setLedgerCurrency('SAR', 2);
  try {
    const reader = createLaunchAlertSession({ overrides: {}, activeMarket: 'SA', pinnedCurrency: 'SAR',
      bestEffort: { enabled: false, country: 'SA' } });
    const sa = text => {
      const parsed = reader.parse(text, sender, reader.inspect(text, sender), 'SA', at);
      assert.equal(parsed?.currency, 'SAR');
      return iosRepaymentEvidence(text, parsed, at);
    };
    assert.deepEqual(sa(debit.replace('Wio: AED', 'ALRAJHI: SAR')), { ...funding, fundingBank: 'Al Rajhi' });
    const notice = receipt.replace('Emirates NBD:', 'SNB:').replace('AED', 'SAR');
    assert.deepEqual(sa(notice), { ...credited, issuer: 'SNB AlAhli' });
    assert.equal(iosRepaymentEvidence(notice.replace('SNB:', 'FAB:'), reader.parse(notice, sender, reader.inspect(notice, sender), 'SA', at), at), null);
  } finally {
    country.setActiveCountry('AE');
    markets.setActiveMarket('AE');
    markets.setLedgerCurrency('AED', 2);
  }
});
