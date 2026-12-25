'use strict';
// Every bank text this repo keeps as a sample, in one shape:
//   { source, id, country, ledger, sender, body, moved }
// moved: true when the sample says money moved, false when it must never be
// announced, null when the sample gives no verdict.
//
// The held-out sets (parser-global-eval/holdout*, universal-evidence-round2)
// are left out on purpose. They measure the parser, and stop measuring it once
// a pattern or a table has been written with them in view.
const fs = require('node:fs');
const path = require('node:path');

const SCRIPTS = path.join(__dirname, '..');
const LEDGER = {
  AE: 'AED', SA: 'SAR', QA: 'QAR', KW: 'KWD', BH: 'BHD', OM: 'OMR', EG: 'EGP', JO: 'JOD', US: 'USD', GB: 'GBP', CA: 'CAD', AU: 'AUD', NZ: 'NZD',
  IE: 'EUR', FR: 'EUR', DE: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR', AT: 'EUR', BE: 'EUR', PT: 'EUR', GR: 'EUR', FI: 'EUR',
  IN: 'INR', PK: 'PKR', BD: 'BDT', LK: 'LKR', KE: 'KES', NG: 'NGN', ZA: 'ZAR', GH: 'GHS', TR: 'TRY', PH: 'PHP', SG: 'SGD', MY: 'MYR', ID: 'IDR', TH: 'THB',
  VN: 'VND', JP: 'JPY', KR: 'KRW', CN: 'CNY', HK: 'HKD', TW: 'TWD', BR: 'BRL', MX: 'MXN', CO: 'COP', PE: 'PEN', CL: 'CLP', AR: 'ARS',
  CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK', HU: 'HUF', RO: 'RON',
};
const json = (file) => JSON.parse(fs.readFileSync(path.join(SCRIPTS, file), 'utf8'));
const list = (data) => (Array.isArray(data) ? data : data.rows ?? data.cases);
const files = (folder) => fs.readdirSync(path.join(SCRIPTS, folder)).filter((name) => name.endsWith('.json')).sort().map((name) => `${folder}/${name}`);

function bankTextSamples() {
  const out = [];
  const seen = new Set();
  const add = (source, id, country, body, { ledger, sender = '', moved = null } = {}) => {
    if (seen.has(body)) return;
    seen.add(body);
    out.push({ source, id, country, ledger: ledger ?? LEDGER[country] ?? 'USD', sender: sender ?? '', body, moved });
  };
  const fixture = (name) => require(path.join(__dirname, 'fixtures', name));

  for (const file of [...files('universal-launch-eval/corpus'), ...files('universal-launch-eval/regressions')]) {
    for (const r of list(json(file))) add(file, r.id, r.country, r.body, { ledger: r.ledger, sender: r.sender, moved: !!r.expect?.post });
  }
  for (const file of files('parser-global-eval/samples')) {
    for (const r of list(json(file))) add(file, r.id, r.market, r.body, { ledger: r.ledger, sender: r.sender, moved: !!r.expect?.tx });
  }
  for (const r of fixture('public-real-samples.js')) {
    add('public-real-samples.js', r.id, r.country, r.body, { ledger: r.label.amount?.currency, sender: r.sender, moved: !!r.label.shouldPost });
  }
  for (const name of ['global-alert-formats.js', 'public-alert-evidence.js']) {
    for (const r of fixture(name)) add(name, r.id, r.market, r.body, { sender: r.sender, moved: r.expected.status === 'posted' });
  }
  for (const r of fixture('latam-alert-fixtures.js')) {
    if (r.body) add('latam-alert-fixtures.js', `${r.n}-${r.id ?? r.kind}`, r.market ?? 'BR', r.body, { sender: r.sender, moved: { post: true, 'card-payment': true, never: false }[r.kind] ?? null });
  }
  const neighbours = fixture('gulf-neighbour-alert-fixtures.js');
  for (const r of neighbours.POSTING) add('gulf-neighbour-alert-fixtures.js', r.id, r.market, r.text, { ledger: r.ledger, sender: r.sender, moved: true });
  for (const r of neighbours.NEVER) add('gulf-neighbour-alert-fixtures.js', r.id, r.market, r.text, { ledger: r.ledger, sender: r.sender, moved: false });
  for (const name of ['qa001-card-repayments', 'qa001-near-variants', 'reviewer-six-class-probe12', 'ios-corpus-money']) {
    for (const r of json(`test/fixtures/${name}.json`).cases) add(`${name}.json`, r.id, r.market ?? 'AE', r.body, { sender: r.sender, moved: r.expected === 'refuse' ? false : null });
  }
  for (const name of ['saudi-bank-formats.js', 'uae-bank-formats.js']) {
    for (const r of fixture(name)) add(name, r.id, r.market, r.body, { sender: r.bank, moved: true });
  }
  fixture('enbd-transfer-capture.js').forEach((r, i) => add('enbd-transfer-capture.js', `enbd-${i}`, 'AE', r.body, { sender: 'ENBD', moved: true }));
  for (const r of json('test/fixtures/local-ai-bank-v2.json')) {
    add('local-ai-bank-v2.json', r.id, 'US', r.text, { ledger: /^[A-Z]{3}$/.exec(r.expected.currency_text ?? '')?.[0], moved: r.expected.decision === 'candidate' });
  }
  require('./instant-alert-reader.cjs').corpusMessages().forEach((body, i) => add('uae corpus', `corpus-${i}`, 'AE', body));
  fixture('instant-alert-preview-safety.cjs').forEach(([body], i) => add('instant-alert-preview-safety.cjs', `preview-${i}`, 'AE', body));
  for (const file of ['universal-evidence/independent-cases.json', 'universal-evidence/public-cases.json']) {
    for (const r of json(file).parser) add(file, r.id, r.country, r.body, { ledger: r.expected?.['amount.value']?.currency, moved: r.expected?.status === 'posted' });
  }
  return out;
}

/** The UAE and Saudi ones: the markets whose reading may never shift by accident. */
const gulfSamples = () => bankTextSamples().filter((r) => r.country === 'AE' || r.country === 'SA');

module.exports = { bankTextSamples, gulfSamples };
