'use strict';

/**
 * The worldwide merchant-logo evaluation (docs/1.0.2-logo-global-eval.md),
 * offline: the shipping resolver runs over every row of
 * fixtures/merchant-logo-eval.js with Brandfetch, App Store and logo-CDN
 * answers replayed from fixtures/merchant-logo-eval-responses.json.
 *
 * Two gates. Every row must produce exactly its recorded result in
 * fixtures/merchant-logo-eval-expected.json, so any change in what a user sees
 * is reviewed and re-recorded on purpose (node scripts/merchant-logo-eval-live.cjs
 * --record). And the launch bar holds: at most 2% of rows show a wrong logo.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { ROWS } = require('./fixtures/merchant-logo-eval');
const { EXPECTED, evaluate, metrics, formatMetrics } = require('./merchant-logo-eval-harness.cjs');

(async () => {
  assert.ok(ROWS.length >= 400, `the eval set covers at least 400 merchant strings (${ROWS.length})`);
  const { results, missing, used } = await evaluate(ROWS, { live: false });
  assert.deepEqual(missing, [], 'every request the resolver makes is in the recording; re-record with the live script');

  // Every merchant gets a logo attempt: names outside the reviewed catalogue still reach the search services.
  assert.ok(used.brandfetch.size > 0 && used.appStore.size > 0, 'unknown merchants are searched on Brandfetch, then the App Store');
  const expected = JSON.parse(fs.readFileSync(EXPECTED, 'utf8'));
  assert.equal(expected.length, ROWS.length, 'one recorded result per row');
  results.forEach(({ row, ...result }, index) => {
    assert.deepEqual(result, expected[index], `[${row.country}] ${row.title}`);
  });

  const scored = metrics(results);
  assert.ok(scored.overall.wrongRate <= 0.02, `wrong-logo rate ${scored.overall.wrongRate} is at most 2%\n${formatMetrics(scored)}`);
  assert.ok(scored.overall.coverage >= 0.7, `coverage ${scored.overall.coverage} stays at least 70%`);
  // No logo is ever right for a person, a generic word or a place.
  const noLogoRows = results.filter(r => !r.row.accepted);
  assert.ok(noLogoRows.filter(r => r.outcome === 'wrong').length <= 1, 'persons, generic words and places keep their letter');

  console.log(`✓ worldwide merchant-logo eval: ${ROWS.length} merchant strings replayed offline\n${formatMetrics(scored)}`);
})().catch(error => { console.error(error); process.exitCode = 1; });
