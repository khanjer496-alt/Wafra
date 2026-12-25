'use strict';
// A bank text is read twice: by InstantAlert.kt for the banner as it arrives,
// and by the main parser when the app opens. For an amount written with a
// symbol ("$45.20", "12,50 €") the two must name the same amount and the same
// direction. A banner the ledger then contradicts is worse than no banner.
const test = require('node:test');
const assert = require('node:assert/strict');
const { kotlinPatterns, createReader, shownAmount } = require('../instant-alert-reader.cjs');
const { bankTextSamples, gulfSamples } = require('../bank-text-samples.cjs');
const table = require('../fixtures/instant-alert-symbols.cjs');
const { runCapturePath } = require('../../universal-launch-eval/evaluate.cjs');

const { read } = createReader(kotlinPatterns());
const samples = bankTextSamples();

/** "€1.234,56" as 123456 and "$1,234" as 123400. */
const hundredths = (figure) => Number(figure.replace(/[^0-9]/g, '')) * (/[.,][0-9]{2}$/.test(figure) ? 1 : 100);

/** What the main parser records by itself, with nothing for the person to confirm. */
function recorded({ id, country, ledger, sender, body }) {
  const [entry] = runCapturePath({ id, country, ledger, sender, body }, 'android-sms').accepted;
  if (entry?.kind !== 'transaction') return null;
  return { amount: entry.originalMinorUnits ?? entry.amountFils, credit: entry.type === 'income', transfer: entry.transferHint };
}

/** Whose ledger to read a text with when no sample says. */
const HOME = {
  '$': ['US', 'USD'], 'US$': ['US', 'USD'], 'CA$': ['CA', 'CAD'], 'C$': ['CA', 'CAD'], 'A$': ['AU', 'AUD'], 'AU$': ['AU', 'AUD'],
  'NZ$': ['NZ', 'NZD'], 'HK$': ['HK', 'HKD'], 'NT$': ['TW', 'TWD'], 'S$': ['SG', 'SGD'], 'MX$': ['MX', 'MXN'], '£': ['GB', 'GBP'],
  '€': ['IE', 'EUR'], '₦': ['NG', 'NGN'], 'GH₵': ['GH', 'GHS'], '₱': ['PH', 'PHP'], '₺': ['TR', 'TRY'],
};

test('every amount the banner shows with a symbol is the one the main parser records', () => {
  let shown = 0;
  for (const sample of samples) {
    const banner = read(sample.body);
    if (!banner?.symbol) continue;
    shown += 1;
    const entry = recorded(sample);
    assert.ok(entry, `${sample.id}: banner ${shownAmount(banner)}, nothing recorded`);
    assert.deepEqual([hundredths(banner.figure), banner.credit], [entry.amount, entry.credit], sample.id);
    assert.notEqual(sample.moved, false, `${sample.id} must never be announced`);
  }
  assert.ok(shown >= 83, `only ${shown} samples get a banner`);
});

test('every phrase in the table is recorded by the main parser, and no payment is a transfer to a person', () => {
  const known = new Map(samples.map((sample) => [sample.body, sample]));
  for (const [body, , , , source] of [...table.SPENT, ...table.RECEIVED]) {
    const banner = read(body);
    const [country, ledger] = HOME[banner.currency];
    const entry = recorded(known.get(body) ?? { id: source, country, ledger, sender: 'MYBANK', body });
    assert.ok(entry, `${source}: ${body}`);
    assert.deepEqual([hundredths(banner.figure), banner.credit], [entry.amount, entry.credit], `${source}: ${body}`);
    // The app sends no notice of its own for a transfer out (charge-alert.ts).
    if (!banner.credit) assert.notEqual(entry.transfer, true, `${source}: ${body}`);
  }
});

test('no UAE or Saudi sample is read by its symbol, so each reads as it did before', () => {
  const gulf = gulfSamples();
  assert.ok(gulf.length >= 352);
  for (const sample of gulf) assert.notEqual(read(sample.body)?.symbol, true, sample.id);
});

test('a text built to be slow is read quickly or not at all', () => {
  for (const [kind, body] of Object.entries(table.hostile(1900))) {
    const from = process.hrtime.bigint();
    read(body);
    assert.ok(process.hrtime.bigint() - from < 500_000_000n, kind);
  }
  assert.equal(read(`${table.GENUINE}.${' '.repeat(2000)}`), null, 'longer than any bank text');
});
