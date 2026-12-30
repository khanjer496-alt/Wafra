// The traps an independent review set for the worldwide reader (scripts/parser-global-eval/world/review): refusals in
// everyday words, payments still to come, account digits beside an amount, fake bank links, a second sentence about
// something else, people named like shops, and more, for bank texts and bank-app notifications of about 60 countries.
//
// Nothing may be added that never moved, and nothing with a wrong side, figure or card, on either phone; and no fewer
// payments may be read than the recorded floor. One row in five runs here. All of them (some minutes):
//   node --js-regexp-modifiers scripts/test/world-review-cases.test.js --all
const { loadCases, evaluateCases, isWrong, describe } = require('../parser-global-eval/world/review-cases.cjs');

/** Payments added and right, or converted, per phone. Raise it when the reader improves. */
const FLOORS = { sample: { android: 473, iphone: 130 }, all: { android: 2387, iphone: 647 } };

let pass = 0;
let fail = 0;
function ok(name, condition, detail) {
  if (condition) { pass += 1; console.log(`✓ ${name}`); }
  else { fail += 1; console.log(`✗ ${name}`, detail === undefined ? '' : detail); }
}

(async () => {
  const all = process.argv.includes('--all');
  const rows = loadCases().filter((_, i) => all || i % 5 === 2);
  const results = await evaluateCases(rows);
  const wrong = results.filter(isWrong).map(describe);
  ok(`${rows.length} reviewed messages: nothing is added that did not happen, or with a wrong side, figure or card`, !wrong.length, wrong.join('\n'));
  for (const phone of ['android', 'iphone']) {
    const payments = results.filter((result) => result.phone === phone && result.row.sign !== '0');
    const read = payments.filter(({ outcome }) => outcome === 'right' || outcome === 'converted').length;
    const floor = FLOORS[all ? 'all' : 'sample'][phone];
    ok(`${phone}: ${read} of ${payments.length} payments are added as the bank tells them (at least ${floor})`, read >= floor,
      payments.filter(({ outcome }) => outcome !== 'right' && outcome !== 'converted').map(describe).join('\n'));
    const silent = payments.filter(({ outcome }) => outcome === 'silent').map(describe);
    ok(`${phone}: hardly a payment is passed over in silence (${silent.length})`, silent.length <= payments.length * 0.03, silent.join('\n'));
  }
  console.log(`\nworld-review-cases: ${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})();
