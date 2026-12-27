'use strict';
/**
 * Two ways in which one text did harm.
 *
 * A bank that begins every word with a capital writes its promises that way too ("Refund Of … Will Appear On Your Card"), and
 * "Will", "May" and "Can" are also people. Taken for a name, the promise was booked as money that had come.
 *
 * And a pattern that can divide one long run of letters, stars or blank lines in many ways tries them all. JavaScript cannot be
 * stopped inside a pattern: the app hangs, and meets the same message again at every start.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const built = (name) => require(path.join(__dirname, '../build', `${name}.js`));
const { hasUnsettledCreditToken } = built('credit-settlement-guards');
const { createLaunchAlertSession } = built('launch-alert-parser');
const { setActiveCountry } = built('country');
const { setActiveMarket, setLedgerCurrency } = built('markets');

const NOW = Date.UTC(2026, 9, 12, 8);
const HOMES = { AE: ['AE', 'AED'], SA: ['SA', 'SAR'], US: ['ZZ', 'USD'] };
const read = (country, sender, body) => {
  const [market, currency] = HOMES[country];
  setActiveCountry(country); setActiveMarket(market); setLedgerCurrency(currency, 2);
  const session = createLaunchAlertSession({ overrides: {}, activeMarket: market, pinnedCurrency: currency, bestEffort: { enabled: true, country } });
  const inspection = session.inspect(body, sender);
  return market === 'ZZ' ? session.parseUnproven(body, sender, inspection, NOW, null) : session.parse(body, sender, inspection, undefined, NOW);
};
test.after(() => { setActiveCountry(null); setActiveMarket('AE'); setLedgerCurrency('AED', 2); });

const PROMISES = [
  ['AE', 'EmiratesNBD', 'Your Salary Of AED 4,200.00 Will Show In Account Ending 2211 On 28 Oct.'],
  ['AE', 'ADCB', 'Dear Customer, The Refund Of AED 64.00 From Blue Door Books Will Appear On Your Card Ending 2211 In 3 Working Days.'],
  ['AE', 'ADCB', 'Refund AED 64.00 Blue Door Books Credit Card Ending 2211. The Amount May Take 7 Days.'],
  ['AE', 'EmiratesNBD', 'You Can Win AED 640.00 On Your Card Ending 2211.'],
  ['SA', 'AlRajhiBank', 'Transfer Of SAR 640.00 To Your Account Ending 2211 Will Reach You Tomorrow.'],
  ['US', '24273', 'Chase: Your $64.00 Refund From Blue Door Books Will Show On Your Card Ending 2211 Soon.'],
];
test('a promise printed with capitals adds no money', () => {
  for (const [country, sender, body] of PROMISES) {
    assert.equal(hasUnsettledCreditToken(body), true, body);
    assert.equal(read(country, sender, body), null, body);
    // The same promise in small letters was always one.
    assert.equal(read(country, sender, body.replace(/\b(Will|May|Can|Show|Appear|Take|Win|Reach)\b/g, (word) => word.toLowerCase())), null, body);
  }
});

test('somebody called Will, May or Can is no promise', () => {
  for (const body of ['You received $64.00 from Will Smith.', 'May Chen sent you $64.00.', 'From: Can Yilmaz\n$64.00 has been credited to your account ending 2211.', 'Hi Will, $64.00 has been credited to your account ending 2211.'])
    assert.equal(hasUnsettledCreditToken(body), false, body);
  const row = read('US', '24273', 'Chase: You received $64.00 from Will Smith. It is in your account ending 2211.');
  assert.deepEqual([row?.type, row?.amountFils], ['income', 6400]);
});

/** What stands around the run, and the run: 600 signs, more than four joined texts. */
const RUNS = {
  letters: 'abcdefghij', capitals: 'ABCDEFGHJK', digits: '1234567890', stars: '*', masks: 'XXXX****', dashes: '-', dots: '.', 'blank lines': '\n', spaces: ' ', tabs: '\t', 'letters and dashes': 'ab-', 'Arabic words': 'شراء من بطاقة ', 'Arabic letters': 'مبلغ', 'Chinese signs': '消费支付宝', 'marks on a letter': 'a\u0301',
};
const FRAMES = {
  'behind a payment': (run) => `Purchase of AED 64.00 at BLUE DOOR BOOKS with card ending 2211. ${run}`,
  'in the shop’s place': (run) => `Purchase of AED 64.00 at ${run} with card ending 2211. Avl limit AED 900.00`,
  'before a credit': (run) => `Your account ending 1201 ${run} has been credited with AED 640.00`,
  'below an advert': (run) => `Purchase of AED 64.00 at BLUE DOOR BOOKS with card ending 2211.\n\nEnjoy more with your card.\n\n${run}`,
  'before a refund': (run) => `${run}+ REFUNDED AED 64.00 to your card ending 2211`,
};
const timed = () => {
  const took = [];
  // The first text of its kind waits until the engine has prepared every pattern, once for Latin letters and once for all others. That is no run.
  for (const around of Object.values(FRAMES)) for (const word of ['BLUE DOOR', 'باب أزرق']) read('AE', 'ADCB', around(word));
  for (const [frame, around] of Object.entries(FRAMES)) for (const [kind, run] of Object.entries(RUNS)) {
    const body = around(run.repeat(Math.ceil(600 / run.length)).slice(0, 600));
    const start = process.hrtime.bigint();
    read('AE', 'ADCB', body);
    took.push([`${kind} ${frame}`, Number(process.hrtime.bigint() - start) / 1e6]);
  }
  return took;
};
// Phones run patterns step by step. The engine of this test would first spend seconds on compiling the largest ones, so it is told not to.
if (process.argv.includes('--time-the-runs')) { process.stdout.write(JSON.stringify(timed())); process.exit(0); }

test('one long run of anything holds no message up', () => {
  const took = JSON.parse(execFileSync(process.execPath, ['--js-regexp-modifiers', '--regexp-interpret-all', __filename, '--time-the-runs'], { encoding: 'utf8' }));
  assert.equal(took.length, Object.keys(FRAMES).length * Object.keys(RUNS).length);
  // Against each other and no clock, so that a slow machine changes nothing: those that hung took sixty times as long as most, and more.
  const usual = took.map(([, ms]) => ms).sort((a, b) => a - b)[took.length >> 1];
  assert.deepEqual(took.filter(([, ms]) => ms > 25 * usual).map(([name, ms]) => `${name}: ${ms.toFixed(0)} ms, usually ${usual.toFixed(0)}`), []);
});
