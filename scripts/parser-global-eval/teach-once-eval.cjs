#!/usr/bin/env node
/**
 * "Never miss, teach once" on the held-out global set.
 *
 * For every labelled row, on both capture paths, this runs what the app now
 * does with a message:
 *
 *   rules     the shipping seams (run.cjs / runCapturePath): auto-added, a
 *             Review item, or nothing
 *   possible  possible-transaction.ts admitPossibleTransaction, the catch-all
 *             the capture pipelines call when the rules dropped the message or
 *             left its Review question incomplete
 *   teach     the person confirms the Possible transaction once with the
 *             labelled amount, direction and (when it is in the text) payee:
 *             the same privateTeachingChoices / buildPrivateTeachingInput /
 *             runtime.prepareTaught calls the store's teachPossibleTransaction
 *             makes, against a real device-keyed runtime
 *   next      two later messages in the same layout (the principal's leading
 *             digit changed, as teach-eval.cjs does) go through the rules
 *             first, then through runtime.read + privateAlertFormatPosting,
 *             exactly as Android scanInbox and iPhone History do
 *   isolate   every taught format against every non-transaction: none may
 *             be auto-added
 *
 * It reports the share of transactions that reach the person, what the
 * Possible card proposes, how many become automatic after one taught
 * example, wrong money on every auto-added row, and junk.
 *
 *   bash scripts/test/build.sh && node scripts/parser-global-eval/teach-once-eval.cjs [--json] [--dev-corpus] [--gate]
 *
 * --gate exits 1 when wrong money or junk auto-adds appear, when junk shown
 * as possible exceeds 1, when Android reach drops below 98%, or when the
 * automatic-after-teaching count falls below its recorded floor.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { loadSamples, loadPublicReal, evaluate } = require('./run.cjs');
const { runCapturePath, OBSERVED_AT } = require('../universal-launch-eval/evaluate.cjs');

const BUILD = process.env.WAFRA_TEST_BUILD_DIR || path.join(__dirname, '..', 'test', 'build');
const req = (name) => require(path.join(BUILD, name));
const possibleTx = req('possible-transaction');
const { privateTeachingChoices, buildPrivateTeachingInput } = req('private-alert-teaching');
const { createPrivateAlertFormatRuntime } = req('private-alert-format-runtime');
const { privateAlertFormatPosting } = req('private-alert-format-review');
const { extractUniversalMoney } = req('universal-money');
const { setActiveCountry, dateOrderForCountry } = req('country');
const { setLedgerCurrency, setActiveMarket, detectLaunchMarketFromAlert, detectLaunchMarketFromSender } = req('markets');
const { setBestEffortAutoPostEnabled } = req('best-effort-autopost');
const { currencyMinorUnits } = req('currency-metadata');

const PATHS = ['android-sms', 'ios-history'];

/** The same ledger setup as universal-launch-eval's configure(). */
function configure(row) {
  setActiveCountry(row.market);
  const exponent = currencyMinorUnits(row.ledger);
  setLedgerCurrency(row.ledger, exponent === 0 || exponent === 3 ? exponent : 2);
  setActiveMarket(row.market === 'AE' || row.market === 'SA' ? row.market : 'ZZ');
  setBestEffortAutoPostEnabled(true);
}

/** A device-keyed runtime with an in-memory secret, as on a phone. */
function deviceRuntime() {
  let secret = null;
  const runtime = createPrivateAlertFormatRuntime({
    isNative: () => true,
    readSecret: async () => secret,
    writeSecret: async (value) => { secret = value; },
    removeSecret: async () => { secret = null; },
    randomBytes: async () => new Uint8Array(32).map((_, i) => (i * 53 + 7) & 255),
  });
  runtime.activate({ version: 1, templates: [] });
  return runtime;
}

const bump = (d) => String((Number(d) % 9) + 1);
/** The principal's first digit changed in the text (teach-eval.cjs). */
function variant(body, amt, times) {
  const money = extractUniversalMoney(body);
  const obs = money.observations.find((o) => o.field.value && Math.abs(Number(o.field.value.minorUnits)) === amt);
  const span = obs?.field.spans?.[0];
  if (!span) return null;
  const text = body.slice(span.start, span.end);
  const at = text.search(/[1-9]/);
  if (at < 0) return null;
  let digit = text[at];
  for (let i = 0; i < times; i += 1) digit = bump(digit);
  const s = String(amt);
  return { body: body.slice(0, span.start) + text.slice(0, at) + digit + text.slice(at + 1) + body.slice(span.end),
    amt: Number(digit + s.slice(1)) };
}

const senderFor = (row, name) => (name === 'ios-history' ? '' : row.sender ?? '');
const formatContext = (row, body, sender) => ({ country: row.market, dateOrder: dateOrderForCountry(row.market) ?? undefined,
  routedMarket: detectLaunchMarketFromAlert(body, sender) ?? detectLaunchMarketFromSender(sender) });
const gateContext = (row, name) => ({ ledgerCurrency: row.ledger, country: row.market, channel: row.channel,
  senderTrust: name === 'ios-history' ? 'contact' : 'header' });

/** What reaches the person for one message (rules, then the catch-all). */
function reachOf(result, row, name) {
  if (result.outcome === 'auto') return { kind: 'auto', shownBefore: true };
  const sender = senderFor(row, name);
  const capture = runCapturePath({ id: row.id, country: row.market, ledger: row.ledger, sender, body: row.body }, name);
  const event = capture.review?.find((r) => r.event)?.event ?? null;
  const incomplete = !event || possibleTx.isIncompleteReviewEvent(event);
  // Before this change the person saw an auto-added row, a tray-complete
  // Review item or a retained (information) credit; count both sides alike.
  const retained = !!event && event.status === 'informational' && event.issues.includes('unsettled-credit-not-posting');
  const shownBefore = !!event && (result.reviewComplete || retained);
  if (incomplete) {
    configure(row);
    const reading = possibleTx.admitPossibleTransaction(row.body, sender || null, gateContext(row, name));
    if (reading) return { kind: 'possible', reading, shownBefore };
  }
  if (shownBefore) return { kind: 'review', shownBefore };
  return { kind: 'dropped', shownBefore };
}

async function teachOnce(row, name, reading, runtime) {
  const e = row.expect;
  const sender = senderFor(row, name);
  const tapped = reading.amounts.find((a) => a.money.minorUnits === String(e.amt) && a.money.currency === e.cur);
  if (!tapped) return { taught: false, why: 'amount-not-on-card' };
  const choice = privateTeachingChoices(row.body, row.market, sender).money.find((c) => c.selectable && c.money &&
    c.money.minorUnits === tapped.money.minorUnits && c.money.currency === tapped.money.currency);
  if (!choice) return { taught: false, why: 'not-teachable-amount' };
  // The card proposes the parser's payee; the person taps the label's words when it is wrong.
  const proposed = reading.merchant?.value ?? '';
  const labelled = e.merchant && row.body.includes(e.merchant) && row.body.indexOf(e.merchant) === row.body.lastIndexOf(e.merchant)
    ? e.merchant : '';
  const merchant = proposed && labelled && proposed.toLowerCase() === labelled.toLowerCase() ? proposed : labelled || proposed;
  const built = buildPrivateTeachingInput({ source: row.body, sender, choiceId: choice.id, direction: e.dir, merchant,
    date: '', country: row.market, now: OBSERVED_AT });
  if (!built.ok) return { taught: false, why: `teach:${built.reason}` };
  const taught = await runtime.prepareTaught(built.input);
  if (!taught.ok) return { taught: false, why: `learn:${taught.reason}` };
  runtime.activate({ version: 1, templates: [taught.template] });
  return { taught: true, template: taught.template };
}

/** The next message through the app's order: rules first, then the taught format. */
async function nextMessage(row, name, body, runtime) {
  const sender = senderFor(row, name);
  configure(row);
  const capture = runCapturePath({ id: `${row.id}-next`, country: row.market, ledger: row.ledger, sender, body }, name);
  if (capture.accepted.length) {
    const p = capture.accepted[0];
    return { by: 'rules', amount: p.amountFils, currency: p.currency, direction: p.type === 'income' ? 'credit' : 'debit' };
  }
  configure(row);
  const match = await runtime.read(body, sender, OBSERVED_AT, formatContext(row, body, sender));
  const posted = match ? privateAlertFormatPosting(body, sender, OBSERVED_AT, match, formatContext(row, body, sender)) : null;
  if (posted) return { by: 'learned', amount: posted.amountFils, currency: posted.currency, direction: posted.type === 'income' ? 'credit' : 'debit' };
  if (process.env.TEACH_DEBUG && match) console.error('prefill', name, row.id, JSON.stringify(match.fields), match.autoAdd, body);
  return { by: match ? 'review-prefill' : 'none' };
}

async function main() {
  const args = process.argv.slice(2);
  const rows = [...loadSamples(), ...loadPublicReal()];
  const results = evaluate(rows);
  const negatives = rows.filter((r) => !r.expect.tx);
  const report = {};
  for (const name of PATHS) {
    const t = { tx: 0, txSms: 0, reachBefore: 0, reach: 0, reachSms: 0, auto: 0, review: 0, possible: 0, dropped: [],
      possibleAmountOnCard: 0, possibleOneTap: 0, possibleDirectionKnown: 0, possibleDirectionWrong: 0,
      neg: 0, junkPossible: [], junkAutoRules: 0,
      teachCandidates: 0, taught: 0, notTaught: {}, autoAfterTeach: 0, rulesAfterTeach: 0, prefillAfterTeach: 0,
      missedAfterTeach: 0, wrongMoneyAuto: 0, wrongMoneyRules: 0, isolationBreaks: 0, perMarket: {} };
    for (const result of results.filter((r) => r.path === name)) {
      const row = rows.find((r) => r.id === result.id);
      const reach = reachOf(result, row, name);
      if (row.expect.tx) {
        t.tx += 1;
        const sms = row.channel !== 'push';
        if (sms) t.txSms += 1;
        if (reach.shownBefore) t.reachBefore += 1;
        if (result.wrongMoney) t.wrongMoneyRules += 1;
        if (reach.kind !== 'dropped') { t.reach += 1; if (sms) t.reachSms += 1; } else t.dropped.push(row.id);
        t[reach.kind === 'auto' ? 'auto' : reach.kind === 'review' ? 'review' : reach.kind === 'possible' ? 'possible' : 'x'] =
          (t[reach.kind === 'auto' ? 'auto' : reach.kind === 'review' ? 'review' : reach.kind === 'possible' ? 'possible' : 'x'] ?? 0) + 1;
        const m = (t.perMarket[row.market] ??= { tx: 0, before: 0, reach: 0, autoAfter: 0 });
        m.tx += 1;
        if (reach.shownBefore) m.before += 1;
        if (reach.kind !== 'dropped') m.reach += 1;
        if (result.outcome === 'auto') m.autoAfter += 1;
        if (reach.kind !== 'possible') continue;
        const e = row.expect;
        const onCard = reach.reading.amounts.find((a) => a.money.minorUnits === String(e.amt) && a.money.currency === e.cur);
        if (onCard) t.possibleAmountOnCard += 1;
        if (onCard && reach.reading.amountId === onCard.id) t.possibleOneTap += 1;
        if (reach.reading.direction !== 'unknown') {
          t.possibleDirectionKnown += 1;
          if (e.dir && reach.reading.direction !== e.dir) t.possibleDirectionWrong += 1;
        }
        if (e.amt === undefined || !e.dir) continue;
        t.teachCandidates += 1;
        const runtime = deviceRuntime();
        configure(row);
        const taught = await teachOnce(row, name, reach.reading, runtime);
        if (!taught.taught) { t.notTaught[taught.why] = (t.notTaught[taught.why] ?? 0) + 1; continue; }
        t.taught += 1;
        let allAuto = true;
        for (const times of [1, 2]) {
          const next = variant(row.body, e.amt, times);
          if (!next) { allAuto = false; t.notTaught['no-variant'] = (t.notTaught['no-variant'] ?? 0) + 1; break; }
          const outcome = await nextMessage(row, name, next.body, runtime);
          if (outcome.by === 'learned' || outcome.by === 'rules') {
            const wrong = outcome.amount !== next.amt || outcome.currency !== e.cur || outcome.direction !== e.dir;
            if (wrong && outcome.by === 'learned') t.wrongMoneyAuto += 1;
            if (wrong && outcome.by === 'rules') t.wrongMoneyRules += 1;
            if (outcome.by === 'rules') t.rulesAfterTeach += 1;
          } else { allAuto = false; if (outcome.by === 'review-prefill') t.prefillAfterTeach += 1; else t.missedAfterTeach += 1; }
        }
        if (allAuto) { t.autoAfterTeach += 1; m.autoAfter += 1; }
        for (const neg of negatives) {
          const sender = senderFor(neg, name);
          configure(neg);
          const match = await runtime.read(neg.body, sender, OBSERVED_AT, formatContext(neg, neg.body, sender));
          if (match && privateAlertFormatPosting(neg.body, sender, OBSERVED_AT, match, formatContext(neg, neg.body, sender))) t.isolationBreaks += 1;
        }
      } else {
        t.neg += 1;
        if (result.outcome === 'auto') t.junkAutoRules += 1;
        // Real money that must never be AUTO-added (a debit-worded salary credit,
        // an employer's payroll, a card repayment) may be shown for the person
        // to confirm: `expect.reviewOk`.
        else if (reach.kind === 'possible' && !row.expect.reviewOk) t.junkPossible.push(row.id);
      }
    }
    report[name] = t;
  }

  if (args.includes('--dev-corpus')) {
    const base = path.join(__dirname, '..', 'universal-launch-eval');
    const files = ['corpus', 'regressions'].flatMap((dir) => fs.readdirSync(path.join(base, dir))
      .filter((f) => f.endsWith('.json')).map((f) => path.join(base, dir, f)));
    const dev = files.flatMap((f) => { const d = JSON.parse(fs.readFileSync(f, 'utf8')); return Array.isArray(d) ? d : d.rows; });
    report.devCorpus = {};
    for (const name of PATHS) {
      let neg = 0; const shown = [];
      for (const row of dev) {
        if (row.paths && !row.paths.includes(name)) continue;
        const expect = row.expectByPath?.[name] ?? row.expect;
        if (expect.post) continue;
        neg += 1;
        const sender = name === 'ios-history' ? '' : row.sender ?? '';
        let capture;
        try { capture = runCapturePath(row, name); } catch { continue; }
        if (capture.accepted.length) continue;
        const event = capture.review?.find((r) => r.event)?.event ?? null;
        if (event && !possibleTx.isIncompleteReviewEvent(event)) continue;
        configure({ market: row.country, ledger: row.ledger });
        if (possibleTx.admitPossibleTransaction(row.body, sender || null, { ledgerCurrency: row.ledger, country: row.country,
          senderTrust: name === 'ios-history' ? 'contact' : 'header' })) shown.push(row.id);
      }
      report.devCorpus[name] = { negatives: neg, shownAsPossible: shown.length, ids: shown };
    }
  }

  if (args.includes('--json')) { process.stdout.write(JSON.stringify(report, null, 2) + '\n'); }
  else {
    const pct = (a, b) => (b ? `${(100 * a / b).toFixed(1)}%` : '–');
    for (const name of PATHS) {
      const t = report[name];
      console.log(`== ${name} ==`);
      console.log(`transactions reaching the person: before ${t.reachBefore}/${t.tx} (${pct(t.reachBefore, t.tx)}), now ${t.reach}/${t.tx} (${pct(t.reach, t.tx)}); SMS-channel rows ${t.reachSms}/${t.txSms} (${pct(t.reachSms, t.txSms)})`);
      console.log(`  auto-added by rules ${t.auto}, complete or retained Review ${t.review}, Possible transaction ${t.possible}, still dropped ${t.dropped.length}: ${t.dropped.join(' ')}`);
      console.log(`  Possible card: labelled amount on the card ${t.possibleAmountOnCard}/${t.possible}, proposed for one tap ${t.possibleOneTap}/${t.possible}, direction proposed ${t.possibleDirectionKnown} (wrong ${t.possibleDirectionWrong}), unknown → person picks ${t.possible - t.possibleDirectionKnown}`);
      console.log(`  teach once: ${t.taught}/${t.teachCandidates} confirmed items taught; next two messages auto-added ${t.autoAfterTeach}/${t.taught}; (rules took ${t.rulesAfterTeach}, Review prefill ${t.prefillAfterTeach}, missed ${t.missedAfterTeach})`);
      console.log(`  not taught: ${JSON.stringify(t.notTaught)}`);
      console.log(`  wrong money: on learned auto-adds ${t.wrongMoneyAuto}, on rule auto-adds ${t.wrongMoneyRules}`);
      console.log(`  junk (of ${t.neg} non-transactions): shown as Possible ${t.junkPossible.length} ${t.junkPossible.join(' ')}; auto-added by rules ${t.junkAutoRules}; auto-added by a taught format ${t.isolationBreaks}`);
      const automatic = t.auto + t.autoAfterTeach;
      console.log(`  automatic after one taught example per format: ${automatic}/${t.tx} (${pct(automatic, t.tx)}) vs rules alone ${t.auto}/${t.tx}`);
      console.log('  per market (reach before → now, automatic after teaching): ' + Object.keys(t.perMarket).sort()
        .map((k) => { const m = t.perMarket[k]; return `${k} ${m.before}→${m.reach}/${m.tx} auto ${m.autoAfter}`; }).join(', '));
    }
    if (report.devCorpus) {
      for (const name of PATHS) {
        const d = report.devCorpus[name];
        console.log(`dev corpus ${name}: ${d.shownAsPossible}/${d.negatives} non-posting rows shown as Possible: ${d.ids.join(' ')}`);
      }
    }
  }
  if (args.includes('--gate')) {
    const problems = [];
    for (const name of PATHS) {
      const t = report[name];
      if (t.wrongMoneyAuto) problems.push(`${name}: ${t.wrongMoneyAuto} learned auto-adds with wrong money`);
      if (t.isolationBreaks) problems.push(`${name}: ${t.isolationBreaks} non-transactions auto-added by a taught format`);
      if (t.junkPossible.length > 1) problems.push(`${name}: ${t.junkPossible.length} non-transactions shown as Possible`);
    }
    if (report['android-sms'].reach / report['android-sms'].tx < 0.98) problems.push('android-sms: reach below 98%');
    // Ratchet (feat/1.0.2-autoadd, 29 Nov 2026): automatic after one taught
    // example per format, on the tuned set, may not fall below these counts.
    const AUTOMATIC_FLOOR = { 'android-sms': 180, 'ios-history': 147 };
    for (const name of PATHS) {
      const automatic = report[name].auto + report[name].autoAfterTeach;
      if (automatic < AUTOMATIC_FLOOR[name]) problems.push(`${name}: automatic after teaching ${automatic} < floor ${AUTOMATIC_FLOOR[name]}`);
    }
    // The dev corpus's non-posting rows shown as Possible are 5 genuine
    // transactions its posting policy holds and 2 fee debits; more is junk.
    if (report.devCorpus) for (const name of PATHS) {
      if (report.devCorpus[name].shownAsPossible > 7) problems.push(`dev corpus ${name}: ${report.devCorpus[name].shownAsPossible} non-posting rows shown as Possible`);
    }
    for (const p of problems) console.error(`✗ ${p}`);
    if (!problems.length) console.error('✓ teach-once gate holds');
    process.exitCode = problems.length ? 1 : 0;
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
