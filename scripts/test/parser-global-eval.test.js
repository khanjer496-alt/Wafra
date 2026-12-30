// Held-out worldwide parser gate (scripts/parser-global-eval).
//
// Runs every labelled row in scripts/parser-global-eval/samples plus the
// verbatim public-real rows through the same Android LaunchAlertSession and
// iPhone History seams as universal-launch-coverage, and holds each market
// to its recorded floor in scripts/parser-global-eval/floors.json:
//
//  - no market may auto-add fewer transactions than its floor,
//  - no market may auto-add more non-transactions or more wrong money,
//  - no runtime error,
//  - and an improvement must be recorded (`run.cjs --write-floors`), so a
//    later change cannot silently give it back. Every evaluated market needs
//    a floor and every floor needs rows.
//
// The held-out set (holdout/, written before the grammar was tuned and never
// tuned on since) is held to holdout-floors.json the same two ways, so a
// grammar change cannot buy tuned-set coverage with held-out junk.
//
// The rows are public-format reconstructions with fictional values, not
// consented real alerts. They never count toward the automatic-import gates
// in docs/universal-parser-rollout.md.
const { loadSamples, loadPublicReal, evaluate, gate, readFloors, PATHS } = require('../parser-global-eval/run.cjs');

let pass = 0;
let fail = 0;
function ok(name, condition, detail) {
  if (condition) { pass += 1; console.log(`✓ ${name}`); }
  else { fail += 1; console.log(`✗ ${name}`, detail === undefined ? '' : JSON.stringify(detail)); }
}

const rows = [...loadSamples(), ...loadPublicReal()];
const ids = rows.map((row) => row.id);
ok('row ids are unique', new Set(ids).size === ids.length, ids.filter((id, i) => ids.indexOf(id) !== i));
ok('every row states its source kind', rows.every((row) => typeof row.source?.kind === 'string' && row.source.kind.length > 0),
  rows.filter((row) => !row.source?.kind).map((row) => row.id));

const results = evaluate(rows);
ok(`every row ran on both paths (${rows.length} rows x ${PATHS.length})`, results.length === rows.length * PATHS.length,
  { results: results.length });
const problems = gate(results);
for (const name of PATHS) {
  const mine = problems.filter((problem) => problem.startsWith(`${name} `));
  ok(`${name}: every market at its floors.json floor (auto-added, junk, wrong money, errors)`, mine.length === 0, mine);
}

const holdout = loadSamples('holdout');
const holdoutIds = holdout.map((row) => row.id);
ok('held-out row ids are unique and disjoint from the tuned set',
  new Set(holdoutIds).size === holdoutIds.length && holdoutIds.every((id) => !ids.includes(id)),
  holdoutIds.filter((id, i) => holdoutIds.indexOf(id) !== i || ids.includes(id)));
const holdoutResults = evaluate(holdout);
const holdoutProblems = gate(holdoutResults, readFloors('holdout-floors.json'));
for (const name of PATHS) {
  const mine = holdoutProblems.filter((problem) => problem.startsWith(`${name} `));
  ok(`${name}: every held-out market at its holdout-floors.json floor`, mine.length === 0, mine);
}

console.log(`\nparser-global-eval: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
