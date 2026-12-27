'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { evaluateRows, runCapturePath, grade, OBSERVED_AT } = require('../../universal-launch-eval/evaluate.cjs');

// Fictional grammar fixtures test the evaluator boundary. They do not attest
// bank coverage, transport delivery, or final ledger mutation.
const base = { country: 'IN', ledger: 'INR', sender: 'UNLISTED-BANK', provenance: 'synthetic' };
const statement = { ...base, id: 'EVAL-STATEMENT', expect: { post: false },
  body: 'Cedar Bank Credit Card XX7642 statement is available. Total of INR 3,276.50 and minimum of INR 180.25 is due by 2026-11-04.' };
const repayment = { ...base, id: 'EVAL-REPAYMENT', expect: { post: false },
  body: 'Your payment of INR 432.10 towards your Credit Card ending 7642 has been received on 11/10/2026.' };

test('History evaluator uses the real v1 importer and keeps an unverified statement in typed Review', () => {
  const capture = runCapturePath(statement, 'ios-history');
  assert.equal(capture.boundary, 'historical-import');
  assert.deepEqual(capture.accepted, []);
  assert.equal(capture.counts.invalid, 0, 'the synthetic v1 envelope is valid');
  assert.equal(capture.counts.total, 1);
  assert.equal(capture.review.length, 1);
  assert.equal(capture.review[0].family, 'statement');
  assert.equal(capture.review[0].observedAt, OBSERVED_AT);
  assert.equal(JSON.stringify(capture).includes(statement.body), false, 'no raw source escapes the importer');
  const result = evaluateRows([statement], { onlyPath: 'ios-history' }).results[0];
  assert.equal(result.verdict, 'pass');
  assert.equal(result.acceptedCount, 0);
  assert.equal(result.reviewCount, 1);
  assert.deepEqual(result.reviewFamilies, ['statement']);
});

/** A paid card bill is an ordinary marked row on History: outside spending and income, and it settles no statement. */
const isMarkedCardPayment = (row) => {
  assert.equal(row.kind, 'transaction');
  assert.equal(row.merchant, 'Card payment');
  assert.equal(row.transferHint, true);
  assert.equal(row.amountFils, 43210);
  assert.equal(typeof row.bestEffort, 'object');
};

test('senderless History uses its own acceptance policy while Android remains a labelled parser seam', () => {
  const android = runCapturePath(repayment, 'android-sms');
  assert.equal(android.boundary, 'launch-alert-session');
  assert.equal(android.accepted.length, 1, 'Android parser can propose a marked repayment');
  assert.equal(android.accepted[0].kind, 'cardPayment');
  assert.equal(grade(repayment, android.accepted[0]).verdict, 'false-post',
    'a non-posting expectation must not hide an accepted settlement');
  const history = runCapturePath(repayment, 'ios-history');
  assert.equal(history.accepted.length, 1);
  isMarkedCardPayment(history.accepted[0]);
  assert.equal(JSON.stringify(history).includes(repayment.body), false, 'no raw source escapes the importer');
});

test('a negative expectation rejects accepted transactions, new debt, and card settlements', () => {
  const row = { ...base, expect: { post: false } };
  assert.equal(grade(row, null).verdict, 'pass');
  for (const kind of ['transaction', 'cardStatement', 'cardPayment']) {
    assert.equal(grade(row, { kind, currency: 'INR', amountFils: 43210 }).verdict, 'false-post', kind);
  }
});

test('only an exact, explicitly expected typed obligation can pass a non-spending expectation', () => {
  for (const kind of ['cardStatement', 'cardPayment']) {
    const obligation = { kind, amountMinor: 43210, currency: 'INR', card: { last4: '7642', kind: 'credit' },
      ...(kind === 'cardPayment' ? { cardPaymentSide: 'receipt' } : {}) };
    const row = { ...base, expect: { post: false, acceptedObligation: obligation } };
    const parsed = { kind, currency: 'INR', amountFils: 43210, card: obligation.card,
      ...(kind === 'cardPayment' ? { cardPaymentSide: 'receipt' } : {}) };
    assert.equal(grade(row, parsed).verdict, 'pass');
    assert.equal(grade(row, null).verdict, 'pass', 'holding an optional obligation is still safe');
    for (const wrong of [
      { ...parsed, amountFils: 12300 },
      { ...parsed, currency: 'USD' },
      { ...parsed, kind: kind === 'cardStatement' ? 'cardPayment' : 'cardStatement' },
      { ...parsed, kind: 'transaction' },
      { ...parsed, card: { last4: '1234', kind: 'credit' } },
      { ...parsed, card: { last4: '7642', kind: 'debit' } },
      ...(kind === 'cardPayment' ? [{ ...parsed, cardPaymentSide: 'debit' }] : []),
    ]) assert.equal(grade(row, wrong).verdict, 'wrong', JSON.stringify(wrong));
    assert.equal(grade({ ...row, expect: { post: false, acceptedObligation: { kind } } }, parsed).verdict, 'error',
      'a type label without exact native money must not become a blanket allowance');
    assert.equal(grade({ ...row, expect: { post: false, acceptedObligation: { kind } } }, null).verdict, 'error',
      'invalid obligation expectations cannot disappear when the parser abstains');
  }
});

test('a receipt allowed on one path is not thereby allowed on the other', () => {
  const row = { ...repayment, expectByPath: {
    'android-sms': { post: false, acceptedObligation: { kind: 'cardPayment', amountMinor: 43210,
      currency: 'INR', card: { last4: '7642', kind: 'credit' }, cardPaymentSide: 'receipt' } },
    'ios-history': { post: false },
  } };
  const results = evaluateRows([row]).results;
  assert.deepEqual(results.map((result) => result.verdict), ['pass', 'false-post']);
  assert.deepEqual(results.map((result) => result.acceptedCount), [1, 1]);
  assert.deepEqual(results.map((result) => result.reviewCount), [0, 0]);
});
