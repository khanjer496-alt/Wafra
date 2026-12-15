#!/usr/bin/env node
'use strict';

/**
 * Re-run the worldwide merchant-logo evaluation against the live services.
 *
 *   node scripts/merchant-logo-eval-live.cjs            # every answer fetched now, prints metrics
 *   node scripts/merchant-logo-eval-live.cjs --record   # fetch only what the recording lacks, then
 *                                                       # rewrite the recording and expected results
 *   node scripts/merchant-logo-eval-live.cjs --replay   # score the recording, no network
 *
 * Only the eval set's cleaned merchant names are sent: to Brandfetch Brand
 * Search, to Apple's App Store search (kept under Apple's ~20 calls/minute),
 * and the found domains to Brandfetch's logo CDN and Google's site-icon service. A full run without a recording takes about 25
 * minutes because of Apple's limit. `--record` rewrites
 * scripts/test/fixtures/merchant-logo-eval-{responses,expected}.json, which
 * the offline suite (scripts/test/merchant-logo-eval.test.js) replays.
 * `--src <dir>` scores another copy of src/lib (a baseline) the same way.
 */
const fs = require('node:fs');
const { ROWS } = require('./test/fixtures/merchant-logo-eval');
const { EXPECTED, evaluate, metrics, formatMetrics, readResponses, writeResponses } = require('./test/merchant-logo-eval-harness.cjs');

const args = process.argv.slice(2);
const record = args.includes('--record');
const replay = args.includes('--replay');
const srcIndex = args.indexOf('--src');
const srcDir = srcIndex >= 0 ? args[srcIndex + 1] : undefined;

(async () => {
  // A plain live run starts empty so every answer is fetched now and only
  // reports; --record and --replay start from the recording.
  const store = record || replay ? readResponses() : { brandfetch: {}, appStore: {}, cdn: {}, siteIcon: {} };
  const { results, missing, used } = await evaluate(ROWS, { live: !replay, store, srcDir });
  console.log(formatMetrics(metrics(results)));
  for (const result of results.filter(r => r.outcome === 'wrong')) {
    console.log(`wrong: [${result.country}] ${result.title} -> ${result.domain} (${result.source}); accepted ${result.row.accepted?.join('|') ?? 'no logo'}`);
  }
  if (missing.length) console.log(`not recorded: ${missing.join(', ')}`);
  // A baseline run (--src) adds to the recording; a run of this tree keeps only what it used.
  if (record) writeResponses(store, srcDir ? undefined : used);
  if (record && !srcDir && missing.length === 0) {
    fs.writeFileSync(EXPECTED, JSON.stringify(results.map(({ row, ...result }) => result), null, 1) + '\n');
    console.log('recording and expected results written');
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
