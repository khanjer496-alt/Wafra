// The worldwide format library (scripts/parser-global-eval/world): every country's bank texts, bank-app
// notifications, Apple Pay and Google Pay wording, read through the app's own Android and iPhone paths.
//
//  - neither phone may add fewer payments, or get fewer shops, days or cards right, than floors.json records,
//  - neither phone may add a wrong amount, a wrong side, or more messages that are not payments,
//  - and an improvement must be recorded (`run.cjs --write-floors`), so a later change cannot quietly undo it.
//
// The rows are written from knowledge of each country's formats with invented values. They show what the reader
// understands; they are not evidence that a bank is supported (docs/parser-capabilities.md).
const { loadLibrary, evaluate, totals, gate, readFloors } = require('../parser-global-eval/world/run.cjs');

let pass = 0;
let fail = 0;
function ok(name, condition, detail) {
  if (condition) { pass += 1; console.log(`✓ ${name}`); }
  else { fail += 1; console.log(`✗ ${name}`, detail === undefined ? '' : JSON.stringify(detail)); }
}

(async () => {
  const rows = loadLibrary();
  const ids = rows.map((row) => row.id);
  ok('row ids are unique', new Set(ids).size === ids.length, ids.filter((id, i) => ids.indexOf(id) !== i));
  const incomplete = rows.filter((row) => !/^[A-Z]{2}$/.test(row.market) || !/^[A-Z]{3}$/.test(row.ledger) || !['sms', 'push', 'wallet'].includes(row.channel)
    || (row.channel !== 'sms' && !row.app) || typeof row.body !== 'string' || typeof row.expect?.tx !== 'boolean'
    || (row.expect.tx && !(Number.isInteger(row.expect.amt) && row.expect.amt > 0 && /^[A-Z]{3}$/.test(row.expect.cur) && ['debit', 'credit'].includes(row.expect.dir))));
  ok('every row states its country, currency, channel and answer', incomplete.length === 0, incomplete.map((row) => row.id));
  const markets = new Set(rows.map((row) => row.market));
  ok(`the library covers every region (${rows.length} rows, ${markets.size} countries)`, rows.length >= 1600 && markets.size >= 180, markets.size);

  const results = await evaluate(rows);
  const wrong = results.filter((result) => result.verdict === 'wrong').map(({ row, phone, got }) => `${phone} ${row.id} ${got.amount} ${got.currency} ${got.dir}`);
  ok('no payment is added with a wrong amount, currency or side', wrong.length === 0, wrong);
  const problems = gate(totals(results), readFloors());
  ok('both phones are at the floors in floors.json', problems.length === 0, problems);

  // Written by three authors who saw neither the rows above nor the reader. Its first score is in its README; since then
  // its misses have been read, so here it only proves that nothing got worse.
  const unseen = loadLibrary(true);
  const later = await evaluate(unseen);
  const mistakes = later.filter((result) => result.verdict === 'wrong').map(({ row, phone, got }) => `${phone} ${row.id} ${got.amount} ${got.currency} ${got.dir}`);
  ok(`the ${unseen.length} alerts of holdout-world add no wrong amount, currency or side`, unseen.length === 519 && mistakes.length === 0, mistakes);
  const drops = gate(totals(later), readFloors(true));
  ok('both phones are at the floors in holdout-world-floors.json', drops.length === 0, drops);

  console.log(`\nworld-alert-library: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((error) => { console.error(error); process.exit(1); });
