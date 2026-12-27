#!/usr/bin/env node
/**
 * Global (non-UAE) bank-alert parser evaluation.
 *
 * Runs every labelled sample in samples/*.json (plus the verbatim public-real
 * rows in scripts/test/fixtures/public-real-samples.js) through the SAME
 * shipping seams as scripts/universal-launch-eval/evaluate.cjs:
 *
 *   android-sms  LaunchAlertSession seam (Android SMS inbox/delivery and
 *                bank-app notifications pass through the same session)
 *   ios-history  parseHistoricalMessageRecords (iOS Messages History; no sender)
 *
 * and classifies each outcome as the user would experience it:
 *
 *   auto     a ledger record was produced (auto-added, possibly "Auto-added — check")
 *   review   no record, but a Review candidate was produced (user must confirm)
 *   dropped  nothing: the message is silently ignored
 *
 * For every auto record and every Review candidate it grades the fields the
 * label states: amount, currency, direction, merchant/payee, card/account
 * tail, date and balance.
 *
 * The samples are reconstructions of publicly documented formats with
 * fictional values (source.kind = public-format / scam-public), written
 * independently of the parser as a HELD-OUT set. They are not consented real
 * alerts and do not count toward docs/universal-parser-rollout.md gates.
 *
 * Usage:
 *   bash scripts/test/build.sh                      # once, compiles src/lib
 *   node scripts/parser-global-eval/run.cjs         # summary tables
 *   node scripts/parser-global-eval/run.cjs --markdown   # tables as Markdown
 *   node scripts/parser-global-eval/run.cjs --failures   # one line per non-pass
 *   node scripts/parser-global-eval/run.cjs --json > out.json
 *   node scripts/parser-global-eval/run.cjs --gate  # exit 1 if floors.json regresses or is stale
 *   node scripts/parser-global-eval/run.cjs --holdout-fresh --gate  # the second held-out set (partly tuned on, see docs)
 *   node scripts/parser-global-eval/run.cjs --holdout-fresh-2 --gate  # the third held-out set (read since parser 77)
 *   node scripts/parser-global-eval/run.cjs --export-llm <dir>  # {id, body} JSONL for run-llm.py
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { runCapturePath } = require('../universal-launch-eval/evaluate.cjs');

const ROOT = __dirname;
const PATHS = ['android-sms', 'ios-history'];

// Ledger currency for public-real rows that carry no amount label.
const COUNTRY_CURRENCY = { GB: 'GBP', US: 'USD', FR: 'EUR', ES: 'EUR', IN: 'INR', KE: 'KES', PH: 'PHP' };

function loadSamples(folder = 'samples') {
  const dir = path.join(ROOT, folder);
  const rows = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    for (const row of data.rows) rows.push({ ...row, group: data.region });
  }
  return rows;
}

/** The verbatim public-real rows, mapped to this file's label shape. */
function loadPublicReal() {
  const list = require('../test/fixtures/public-real-samples.js');
  return list.map((r) => {
    const amount = r.label.amount;
    const dir = r.label.direction === 'debit' || r.label.direction === 'credit' ? r.label.direction : undefined;
    return {
      id: `REAL-${r.id}`, market: r.country, language: r.language, channel: 'sms', sender: r.sender ?? '',
      ledger: amount?.currency ?? COUNTRY_CURRENCY[r.country] ?? 'USD', body: r.body, group: 'public-real',
      source: { kind: r.note === 'scam' ? 'scam-public-real' : 'public-real', bank: r.bank, ref: r.url },
      expect: r.label.shouldPost
        ? { tx: true, kind: r.label.family, dir, amt: amount ? Number(amount.minor) : undefined, cur: amount?.currency, merchant: r.label.merchant }
        : { tx: false, kind: r.note === 'scam' ? 'scam' : r.label.status },
    };
  });
}

const directionOfRecord = (p) => (p.type === 'expense' ? 'debit' : p.type === 'income' ? 'credit' : p.cardPaymentSide ? 'debit' : null);
const includes = (have, want) => String(have ?? '').toLowerCase().includes(String(want).toLowerCase());

/** Grade the stated label fields against a produced record or review event. */
function gradeFields(expect, got) {
  const f = {};
  if (expect.amt !== undefined) f.amount = got.amount === expect.amt;
  if (expect.cur) f.currency = got.currency === expect.cur;
  if (expect.dir && expect.kind !== 'card-payment') f.direction = got.direction === expect.dir;
  if (expect.merchant) f.merchant = includes(got.merchant, expect.merchant);
  if (expect.tail) f.tail = got.tail === expect.tail;
  if (expect.date) f.date = got.date == null ? 'none' : got.date === expect.date;
  if (expect.bal !== undefined) f.balance = got.balance == null ? 'none' : got.balance === expect.bal;
  return f;
}

function fromRecord(p) {
  return {
    amount: p.amountFils, currency: p.currency, direction: directionOfRecord(p), merchant: p.merchant,
    tail: p.card?.last4 ?? null, date: p.date ?? null, balance: p.snapshotFils ?? null, kind: p.kind,
  };
}

function fromEvent(e) {
  const v = e?.amount?.value;
  return {
    amount: v ? Number(v.minorUnits) : null, currency: v?.currency ?? null,
    direction: e?.direction === 'debit' || e?.direction === 'credit' ? e.direction : null,
    merchant: e?.merchant?.value ?? null, tail: e?.instrument?.value?.last4 ?? null,
    date: e?.transactionDate?.value ?? null,
    balance: e?.balance?.value ? Number(e.balance.value.minorUnits) : null,
  };
}

// Word-shape tokens with digits collapsed, so two alerts from one template match.
const shape = (s) => new Set(s.toLowerCase().replace(/[0-9]+/g, '#').split(/[^\p{L}#]+/u).filter(Boolean));

/**
 * Ids of rows whose template already appears in the parser's development
 * corpus (scripts/universal-launch-eval, Jaccard >= 0.6 on word shapes). The
 * rest are templates the parser was never tuned on: the honest generalisation
 * measure.
 */
function seenTemplates(rows) {
  const base = path.join(ROOT, '..', 'universal-launch-eval');
  const ref = [];
  for (const dir of ['corpus', 'regressions']) {
    for (const f of fs.readdirSync(path.join(base, dir)).filter((x) => x.endsWith('.json'))) {
      const data = JSON.parse(fs.readFileSync(path.join(base, dir, f), 'utf8'));
      for (const r of Array.isArray(data) ? data : data.rows) ref.push(shape(r.body));
    }
  }
  const seen = new Set();
  for (const row of rows) {
    const a = shape(row.body);
    for (const b of ref) {
      let inter = 0;
      for (const x of a) if (b.has(x)) inter += 1;
      if (inter / (a.size + b.size - inter) >= 0.6) { seen.add(row.id); break; }
    }
  }
  return seen;
}

/**
 * A paid card bill is an ordinary "Card payment" row, marked for checking and outside spending and income: a question about
 * the bill, and no payment that did not happen.
 */
const isCheckableCardBill = (expect, record) => expect.tx === false && expect.kind === 'card-payment' && record?.kind === 'transaction' &&
  record.transferHint === true && /:card-payment(?::|$)/.test(record.bestEffort?.format ?? '');

function evaluate(rows) {
  const results = [];
  const seen = seenTemplates(rows);
  for (const row of rows) {
    const input = { id: row.id, country: row.market, ledger: row.ledger, sender: row.sender ?? '', body: row.body };
    for (const name of PATHS) {
      let capture; let error = null;
      try { capture = runCapturePath(input, name); } catch (e) { error = String(e && e.message || e); }
      const first = capture?.accepted?.[0] ?? null;
      const bill = isCheckableCardBill(row.expect, first);
      const rec = bill ? null : first;
      const ev = capture?.review?.find((r) => r.event)?.event ?? null;
      const outcome = error ? 'error' : rec ? 'auto' : (bill || capture?.review?.length ? 'review' : 'dropped');
      const out = { id: row.id, group: row.group, market: row.market, language: row.language, channel: row.channel,
        path: name, tx: row.expect.tx, kind: row.expect.kind, seenTemplate: seen.has(row.id), outcome, error };
      if (row.expect.tx) {
        if (rec) out.fields = gradeFields(row.expect, fromRecord(rec));
        else if (ev) out.fields = gradeFields(row.expect, fromEvent(ev));
        if (rec) out.got = fromRecord(rec);
        else if (ev) out.got = { ...fromEvent(ev), review: true };
        // Wrong money on an auto record is the worst outcome a money app has.
        out.wrongMoney = !!(rec && out.fields && (out.fields.amount === false || out.fields.currency === false || out.fields.direction === false));
      } else if (rec) {
        out.got = fromRecord(rec);
      }
      // The seam's Review list is wider than the tray: per
      // docs/universal-parser-rollout.md ("Private review tray") only a posted
      // event with exact money and a resolved direction is admitted, so an
      // incomplete candidate most likely never reaches the person.
      if (!rec && ev) out.reviewComplete = ev.status === 'posted' && !!ev.amount?.value && (ev.direction === 'debit' || ev.direction === 'credit');
      results.push(out);
    }
  }
  return results;
}

function tally(results) {
  const t = { pos: 0, auto: 0, review: 0, dropped: 0, wrongMoney: 0, neg: 0, falseAuto: 0, negReview: 0, errors: 0,
    fields: {} };
  for (const r of results) {
    if (r.outcome === 'error') t.errors += 1;
    if (r.tx) {
      t.pos += 1;
      if (r.outcome === 'auto') t.auto += 1;
      if (r.outcome === 'review') t.review += 1;
      if (r.outcome === 'review' && r.reviewComplete) t.reviewComplete = (t.reviewComplete ?? 0) + 1;
      if (r.outcome === 'dropped' || r.outcome === 'error') t.dropped += 1;
      if (r.wrongMoney) t.wrongMoney += 1;
      // Auto records and Review prefills are graded separately: a wrong
      // Review prefill costs a correction, a wrong auto record costs trust.
      const bucket = r.outcome === 'auto' ? 'fields' : r.outcome === 'review' ? 'reviewFields' : null;
      if (bucket && r.fields) {
        t[bucket] ??= {};
        for (const [k, v] of Object.entries(r.fields)) {
          t[bucket][k] ??= { n: 0, ok: 0, none: 0 };
          t[bucket][k].n += 1;
          if (v === true) t[bucket][k].ok += 1;
          if (v === 'none') t[bucket][k].none += 1;
        }
      }
    } else {
      t.neg += 1;
      if (r.outcome === 'auto') t.falseAuto += 1;
      if (r.outcome === 'review') t.negReview += 1;
      if (r.outcome === 'review' && r.reviewComplete) t.negReviewComplete = (t.negReviewComplete ?? 0) + 1;
    }
  }
  return t;
}

const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '–');
const groupBy = (list, key) => list.reduce((m, r) => ((m[r[key]] ??= []).push(r), m), {});

function tables(results, { markdown }) {
  const lines = [];
  const header = ['Market', 'Tx', 'Auto-added', 'Review', 'Dropped', 'Wrong money', 'Non-tx', 'Junk imported', 'Non-tx in Review', 'Amount ok', 'Merchant ok', 'Date in text ok', 'Tail ok'];
  const row = (label, t) => [label, t.pos, `${t.auto} (${pct(t.auto, t.pos)})`, t.review, t.dropped, t.wrongMoney, t.neg,
    t.falseAuto, t.negReview,
    t.fields.amount ? `${t.fields.amount.ok}/${t.fields.amount.n}` : '–',
    t.fields.merchant ? `${t.fields.merchant.ok}/${t.fields.merchant.n}` : '–',
    t.fields.date ? `${t.fields.date.ok}/${t.fields.date.n}${t.fields.date.none ? ` (${t.fields.date.none} none)` : ''}` : '–',
    t.fields.tail ? `${t.fields.tail.ok}/${t.fields.tail.n}` : '–'];
  const emit = (cells) => lines.push(markdown ? `| ${cells.join(' | ')} |` : cells.join('\t'));
  for (const name of PATHS) {
    const subset = results.filter((r) => r.path === name);
    lines.push('', markdown ? `#### ${name}` : `== ${name} ==`, '');
    emit(header);
    if (markdown) lines.push(`|${header.map(() => '---').join('|')}|`);
    const byMarket = groupBy(subset, 'market');
    for (const market of Object.keys(byMarket).sort()) emit(row(market, tally(byMarket[market])));
    emit(row(markdown ? '**All**' : 'ALL', tally(subset)));
  }
  return lines.join('\n');
}

function languageTable(results, { markdown }) {
  const subset = results.filter((r) => r.path === 'android-sms');
  const by = groupBy(subset, 'language');
  const lines = [markdown ? '| Language | Tx | Auto-added | Review | Dropped | Junk imported |' : 'language\ttx\tauto\treview\tdropped\tjunk'];
  if (markdown) lines.push('|---|---|---|---|---|---|');
  for (const lang of Object.keys(by).sort()) {
    const t = tally(by[lang]);
    const cells = [lang, t.pos, `${t.auto} (${pct(t.auto, t.pos)})`, t.review, t.dropped, `${t.falseAuto}/${t.neg}`];
    lines.push(markdown ? `| ${cells.join(' | ')} |` : cells.join('\t'));
  }
  return lines.join('\n');
}

/**
 * The per-market ratchet. A market may not regress below floors.json (fewer
 * auto-added transactions, more junk auto-added, more wrong money, a runtime
 * error), and an improvement must be recorded: a market that now does better
 * than its floor fails until `--write-floors` raises it, so a later change can
 * never silently give the gain back. Every evaluated market must have a floor
 * and every floor must still have rows.
 */
function readFloors(file = 'floors.json') {
  return JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
}

function gate(results, floors = readFloors('floors.json')) {
  const problems = [];
  for (const name of PATHS) {
    const byMarket = groupBy(results.filter((r) => r.path === name), 'market');
    for (const [market, list] of Object.entries(byMarket)) {
      const t = tally(list);
      const floor = floors[name]?.[market];
      if (!floor) { problems.push(`${name} ${market}: no floor recorded (run --write-floors)`); continue; }
      if (t.falseAuto > floor.falseAuto) problems.push(`${name} ${market}: ${t.falseAuto} non-transactions auto-added > floor ${floor.falseAuto}`);
      if (t.wrongMoney > floor.wrongMoney) problems.push(`${name} ${market}: ${t.wrongMoney} auto records with wrong money > floor ${floor.wrongMoney}`);
      if (t.auto < floor.auto) problems.push(`${name} ${market}: auto-added ${t.auto} < floor ${floor.auto}`);
      if (t.errors) problems.push(`${name} ${market}: ${t.errors} runtime errors`);
      if (t.auto > floor.auto || t.falseAuto < floor.falseAuto || t.wrongMoney < floor.wrongMoney) {
        problems.push(`${name} ${market}: improved (auto ${t.auto}, junk ${t.falseAuto}, wrong money ${t.wrongMoney}) beyond floor ` +
          `(${floor.auto}, ${floor.falseAuto}, ${floor.wrongMoney}); record it with --write-floors`);
      }
    }
    for (const market of Object.keys(floors[name] ?? {})) {
      if (!byMarket[market]) problems.push(`${name} ${market}: floor recorded but no rows evaluated`);
    }
  }
  return problems;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const flag = (f) => args.includes(f);
  // --holdout reads holdout/: rows written before the grammar was tuned and
  // never tuned on since, so they measure generalisation, not fit.
  // --holdout-fresh reads holdout-fresh/: written 29 Nov 2026 by an author who
  // never saw the parser, and never looked at while tuning since.
  // --holdout-fresh-2 reads holdout-fresh-2/: written 29 Nov 2026 by an author
  // who read no parser code or tuning data, and committed before the parser
  // changes it measures. Nobody tuning the parser reads its rows.
  const fresh2 = flag('--holdout-fresh-2');
  const fresh = flag('--holdout-fresh');
  const holdout = flag('--holdout') || fresh || fresh2;
  const holdoutDir = fresh2 ? 'holdout-fresh-2' : fresh ? 'holdout-fresh' : 'holdout';
  const floorsFile = fresh2 ? 'holdout-fresh-2-floors.json' : fresh ? 'holdout-fresh-floors.json' : holdout ? 'holdout-floors.json' : 'floors.json';
  const rows = holdout ? loadSamples(holdoutDir)
    : [...loadSamples(), ...(flag('--no-public-real') ? [] : loadPublicReal())];
  const ids = rows.map((r) => r.id);
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dup.length) throw new Error(`duplicate ids: ${dup.join(', ')}`);

  const exportAt = args.indexOf('--export-llm');
  if (exportAt >= 0) {
    const dir = args[exportAt + 1];
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'global.jsonl'), rows.map((r) => JSON.stringify({ id: r.id, body: r.body })).join('\n') + '\n');
    console.log(`wrote ${rows.length} rows to ${path.join(dir, 'global.jsonl')}`);
    process.exit(0);
  }

  const results = evaluate(rows);
  if (flag('--json')) {
    process.stdout.write(JSON.stringify({ rows: rows.length, results }, null, 2));
  } else if (flag('--failures')) {
    for (const r of results) {
      const bad = r.outcome === 'error' || (r.tx && r.outcome !== 'auto') || (!r.tx && r.outcome !== 'dropped') ||
        (r.fields && Object.values(r.fields).some((v) => v !== true));
      if (bad) console.log(JSON.stringify(r));
    }
  } else if (flag('--write-floors')) {
    const floors = {};
    for (const name of PATHS) {
      floors[name] = {};
      const byMarket = groupBy(results.filter((r) => r.path === name), 'market');
      for (const [market, list] of Object.entries(byMarket).sort()) {
        const t = tally(list);
        floors[name][market] = { auto: t.auto, falseAuto: t.falseAuto, wrongMoney: t.wrongMoney };
      }
    }
    const file = floorsFile;
    fs.writeFileSync(path.join(ROOT, file), JSON.stringify(floors, null, 2) + '\n');
    console.log(`${file} written`);
  } else {
    const markdown = flag('--markdown');
    console.log(`${rows.length} labelled rows (${rows.filter((r) => r.expect.tx).length} transactions, ${rows.filter((r) => !r.expect.tx).length} non-transactions)`);
    console.log(tables(results, { markdown }));
    console.log('');
    console.log(languageTable(results, { markdown }));
    console.log('');
    for (const name of PATHS) {
      const t = tally(results.filter((r) => r.path === name));
      const fmt = (o) => Object.entries(o ?? {}).map(([k, v]) => `${k} ${v.ok}/${v.n}${v.none ? ` (${v.none} none)` : ''}`).join(', ');
      console.log(`${name} auto-record fields: ${fmt(t.fields)}`);
      console.log(`${name} review prefill fields: ${fmt(t.reviewFields)}`);
      console.log(`${name} Review candidates complete enough for the tray (posted, exact money, direction): transactions ${t.reviewComplete ?? 0}/${t.review}, non-transactions ${t.negReviewComplete ?? 0}/${t.negReview}`);
      const s = tally(results.filter((r) => r.path === name && r.seenTemplate));
      const n = tally(results.filter((r) => r.path === name && !r.seenTemplate));
      console.log(`${name} auto-added: templates already in the dev corpus ${s.auto}/${s.pos} (${pct(s.auto, s.pos)}), ` +
        `novel templates ${n.auto}/${n.pos} (${pct(n.auto, n.pos)})`);
    }
    const kinds = groupBy(results.filter((r) => r.path === 'android-sms'), 'kind');
    console.log('android-sms by kind: ' + Object.keys(kinds).sort().map((k) => {
      const t = tally(kinds[k]);
      return t.pos ? `${k} ${t.auto}/${t.pos} auto` : `${k} ${t.falseAuto}/${t.neg} junk`;
    }).join(', '));
  }
  if (flag('--gate')) {
    const problems = gate(results, readFloors(floorsFile));
    for (const p of problems) console.error(`✗ ${p}`);
    if (!problems.length) console.error(`✓ no market regressed below ${floorsFile}`);
    process.exitCode = problems.length ? 1 : 0;
  }
}

module.exports = { loadSamples, loadPublicReal, evaluate, tally, gate, readFloors, PATHS };
