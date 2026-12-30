'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const load = require('../../universal-test/load-ts.cjs').createLoader();
const sms = load('@/lib/sms-parser');
const guards = load('@/lib/principal-posting-guards');
const fab = require('../fixtures/uae-bank-formats').find(row => row.id === 'fab-account-credit-with-reference');

test('a plain FAB credit reads the whole message once per call and skips impossible debit clauses', t => {
  // Count entries through the first core guard without depending on CPU speed.
  const reads = t.mock.method(guards, 'isLeadingNumericDiscountOffer');
  for (let i = 1; i <= 2; i++) {
    const parsed = sms.parseSms(fab.body);
    assert.equal(parsed.type, fab.expect.type);
    assert.equal(parsed.amountFils, fab.expect.amountFils);
    assert.equal(parsed.reference, fab.expect.reference);
    assert.equal(reads.mock.callCount(), i);
    assert.equal(reads.mock.calls[i - 1].arguments[0], fab.body);
  }
});

test('override and custom FX reads still use an independent whole-message proof', t => {
  const reads = t.mock.method(guards, 'isLeadingNumericDiscountOffer');
  for (const args of [[{}, { sender: fab.bank }], [undefined, { fxLookup: () => null }]]) {
    reads.mock.resetCalls();
    const parsed = sms.parseSms(fab.body, ...args);
    assert.equal(parsed.type, fab.expect.type);
    assert.equal(parsed.amountFils, fab.expect.amountFils);
    assert.equal(reads.mock.calls.filter(call => call.arguments[0] === fab.body).length, 2);
  }
});

test('the link shortcut retains every address form and the service footer exception', () => {
  // Existing best-effort-autopost fixtures, checked directly before other vetoes can hide a missed link.
  const bait = [
    'Your card ending 4421 was charged $612.00 at LAPTOP WORLD. If this was not you, dispute here: http://card-dispute-centre.example',
    'Your card was charged USD 45.00 at CITY MART. Verify the charge at www.card-verify.example',
    'Your account was credited NGN 7,500.00. Claim it here: bit.ly/claim-funds',
  ];
  for (const body of bait) assert.equal(guards.hasLinkCallToAction(body), true);
  assert.equal(guards.hasLinkCallToAction('Chase: You made a $24.86 purchase at NORTH STAR MARKET with card ending 4421. To cancel alerts, visit chase.com/alerts'), false);
});
