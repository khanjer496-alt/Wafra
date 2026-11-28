#!/usr/bin/env node
/**
 * Scores a local-LLM run over the global eval set, alone and as a fallback
 * behind the rule parser ("rules first, AI only for what rules could not read").
 *
 * Input is the predictions JSONL that scripts/parser-ai/llm/run-llm.py writes
 * for the set exported by `run.cjs --export-llm <dir>`:
 *
 *   python3 -I scripts/parser-ai/llm/run-llm.py --model <file.gguf> \
 *     --sets <dir> --names global --out <out> --tag <tag>
 *   node scripts/parser-global-eval/llm-hybrid.cjs <out>/<tag>.global.jsonl [--family-direction]
 *
 * Validation applied to every model answer before it may count (the model
 * never gets the last word on money):
 *   - the amount text must occur verbatim in the message and parse to exact
 *     minor units for the currency's exponent;
 *   - the currency must map to an ISO code from a closed alias list ('$' only
 *     to the user's own dollar ledger);
 *   - the existing deterministic non-completion guard
 *     (best-effort-autopost hasNonCompletedWording) must find no OTP,
 *     pending, decline, promotion, request or future wording.
 * Only the android-sms rule outcome is used as the baseline.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { loadSamples, loadPublicReal, evaluate } = require('./run.cjs');

const BUILD = process.env.WAFRA_TEST_BUILD_DIR || path.join(__dirname, '..', 'test', 'build');
const policy = require(path.join(BUILD, 'best-effort-autopost'));
const { currencyMinorUnits } = require(path.join(BUILD, 'currency-metadata'));

const ALIASES = {
  '£': 'GBP', 'gbp': 'GBP', '€': 'EUR', 'eur': 'EUR', 'euro': 'EUR', 'euros': 'EUR', 'usd': 'USD', 'cad': 'CAD',
  'aud': 'AUD', 'sgd': 'SGD', 'mxn': 'MXN', 'inr': 'INR', 'rs': 'INR', 'rs.': 'INR', '₹': 'INR', 'rupees': 'INR',
  'pkr': 'PKR', 'try': 'TRY', 'tl': 'TRY', '₺': 'TRY', 'brl': 'BRL', 'r$': 'BRL', 'sar': 'SAR', 'ريال': 'SAR',
  'ر.س': 'SAR', 'qar': 'QAR', 'ر.ق': 'QAR', 'kwd': 'KWD', 'د.ك': 'KWD', 'bhd': 'BHD', 'bd': 'BHD', 'omr': 'OMR',
  'ر.ع': 'OMR', 'egp': 'EGP', 'جنيه': 'EGP', 'جم': 'EGP', 'jod': 'JOD', 'دينار': 'JOD', 'pln': 'PLN', 'zł': 'PLN',
  'kzt': 'KZT', '₸': 'KZT', 'kes': 'KES', 'ksh': 'KES', 'php': 'PHP', '₱': 'PHP', 'aed': 'AED',
};
const DOLLAR_LEDGERS = new Set(['USD', 'CAD', 'AUD', 'SGD', 'MXN']);
// 'Rs' is shared by INR, PKR, LKR and NPR: it follows the user's own rupee ledger.
const RUPEE_LEDGERS = new Set(['INR', 'PKR', 'LKR', 'NPR']);

function isoOf(text, ledger) {
  const t = String(text ?? '').trim().toLowerCase();
  if (!t) return null;
  if (t === '$' || t === 'us$') return DOLLAR_LEDGERS.has(ledger) ? (t === 'us$' ? 'USD' : ledger) : null;
  if ((t === 'rs' || t === 'rs.') && RUPEE_LEDGERS.has(ledger)) return ledger;
  return ALIASES[t] ?? (/^[a-z]{3}$/.test(t) ? t.toUpperCase() : null);
}

/** Exact minor units from an amount string, or null when the separators are ambiguous. */
function minorOf(text, exponent) {
  const s = String(text).replace(/[\s  ']/g, '').replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return null;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  let int = s; let frac = '';
  if (lastDot >= 0 && lastComma >= 0) {
    const dec = Math.max(lastDot, lastComma);
    int = s.slice(0, dec).replace(/[.,]/g, ''); frac = s.slice(dec + 1);
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = lastDot >= 0 ? '.' : ',';
    const parts = s.split(sep);
    const tail = parts[parts.length - 1];
    if (parts.length > 2 || (tail.length === 3 && exponent !== 3)) { int = parts.join(''); frac = ''; } else { int = parts.slice(0, -1).join(''); frac = tail; }
  }
  if (frac.length > exponent) return null;
  return Number(int + frac.padEnd(exponent, '0'));
}

// --family-direction: the model's own direction is its weakest field, so the
// direction is derived from the proposed family wherever the family fixes it.
const FAMILY_DIRECTION = { purchase: 'debit', withdrawal: 'debit', fee: 'debit', 'bill-payment': 'debit', salary: 'credit', refund: 'credit' };
const familyDirection = process.argv.includes('--family-direction');

function validate(row, p) {
  if (!p || !p.posting || p.status !== 'completed') return { ok: false, why: 'not-posting' };
  if (!p.amountText || !row.body.includes(p.amountText)) return { ok: false, why: 'amount-not-verbatim' };
  const cur = isoOf(p.currencyText, row.ledger);
  if (!cur) return { ok: false, why: 'currency-unmapped' };
  const exp = currencyMinorUnits(cur);
  const amt = minorOf(p.amountText, exp);
  if (amt == null || amt <= 0) return { ok: false, why: 'amount-unparsed' };
  const dir = familyDirection && FAMILY_DIRECTION[p.family] ? FAMILY_DIRECTION[p.family] : p.direction;
  if (dir !== 'debit' && dir !== 'credit') return { ok: false, why: 'no-direction' };
  if (policy.hasNonCompletedWording(row.body, null, row.sender ?? '')) return { ok: false, why: 'rule-guard' };
  return { ok: true, amt, cur, dir };
}

function main() {
  const file = process.argv[2];
  if (!file) throw new Error('usage: llm-hybrid.cjs <predictions.jsonl>');
  const preds = new Map(fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).map((p) => [p.id, p]));
  const rows = [...loadSamples(), ...loadPublicReal()].filter((r) => preds.has(r.id));
  const rules = new Map(evaluate(rows).filter((r) => r.path === 'android-sms').map((r) => [r.id, r]));

  const alone = { pos: 0, neg: 0, tp: 0, fp: 0, amount: 0, currency: 0, direction: 0, merchant: 0, merchantN: 0, rawFail: 0 };
  const hyb = { pos: 0, neg: 0, rulesAuto: 0, llmAdded: 0, llmAddedWrong: 0, llmJunk: 0, rejected: {} };
  const lat = [];
  const perMarket = {};
  for (const row of rows) {
    const p = preds.get(row.id);
    const e = row.expect;
    if (!p.raw_ok) alone.rawFail += 1;
    lat.push(p.ms);
    const said = !!p.posting && p.status === 'completed';
    if (e.tx) {
      alone.pos += 1;
      if (said) {
        alone.tp += 1;
        const cur = isoOf(p.currencyText, row.ledger);
        const amt = cur ? minorOf(p.amountText, currencyMinorUnits(cur)) : null;
        if (e.amt !== undefined && amt === e.amt) alone.amount += 1;
        if (e.cur && cur === e.cur) alone.currency += 1;
        const dir = familyDirection && FAMILY_DIRECTION[p.family] ? FAMILY_DIRECTION[p.family] : p.direction;
        if (e.dir && dir === e.dir) alone.direction += 1;
        if (e.merchant) { alone.merchantN += 1; if (String(p.merchant).toLowerCase().includes(e.merchant.toLowerCase())) alone.merchant += 1; }
      }
    } else {
      alone.neg += 1;
      if (said) alone.fp += 1;
    }

    // Hybrid: rules first; the model is consulted only when rules did not auto-add.
    const r = rules.get(row.id);
    const m = (perMarket[row.market] ??= { pos: 0, rules: 0, hybrid: 0, junk: 0 });
    if (e.tx) { hyb.pos += 1; m.pos += 1; } else hyb.neg += 1;
    if (r.outcome === 'auto') {
      if (e.tx) { hyb.rulesAuto += 1; m.rules += 1; m.hybrid += 1; }
      continue;
    }
    const v = validate(row, p);
    if (!v.ok) { hyb.rejected[v.why] = (hyb.rejected[v.why] ?? 0) + 1; continue; }
    if (!e.tx) { hyb.llmJunk += 1; m.junk += 1; continue; }
    const right = (e.amt === undefined || v.amt === e.amt) && (!e.cur || v.cur === e.cur) && (!e.dir || e.kind === 'card-payment' || v.dir === e.dir);
    if (right) { hyb.llmAdded += 1; m.hybrid += 1; } else hyb.llmAddedWrong += 1;
  }
  lat.sort((a, b) => a - b);
  const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)}%` : '–');
  console.log(`rows ${rows.length}; model JSON failures ${alone.rawFail}; latency p50 ${Math.round(lat[lat.length >> 1])} ms, p95 ${Math.round(lat[Math.floor(lat.length * 0.95)])} ms (Mac host, not a phone)`);
  console.log(`MODEL ALONE: transaction recall ${alone.tp}/${alone.pos} (${pct(alone.tp, alone.pos)}), non-transactions called transactions ${alone.fp}/${alone.neg} (${pct(alone.fp, alone.neg)})`);
  console.log(`  among detected: amount exact ${alone.amount}/${alone.tp}, currency ${alone.currency}/${alone.tp}, direction ${alone.direction}/${alone.tp}, merchant ${alone.merchant}/${alone.merchantN}`);
  console.log(`HYBRID (rules, then validated model): auto ${hyb.rulesAuto + hyb.llmAdded}/${hyb.pos} (${pct(hyb.rulesAuto + hyb.llmAdded, hyb.pos)}) vs rules ${hyb.rulesAuto}/${hyb.pos} (${pct(hyb.rulesAuto, hyb.pos)})`);
  console.log(`  model added ${hyb.llmAdded} correct, ${hyb.llmAddedWrong} with wrong money, ${hyb.llmJunk} non-transactions; rejected by validation: ${JSON.stringify(hyb.rejected)}`);
  console.log('  per market (rules → hybrid, junk): ' + Object.keys(perMarket).sort().map((k) => {
    const v = perMarket[k];
    return `${k} ${v.rules}→${v.hybrid}/${v.pos}${v.junk ? ` junk ${v.junk}` : ''}`;
  }).join(', '));
}

main();
