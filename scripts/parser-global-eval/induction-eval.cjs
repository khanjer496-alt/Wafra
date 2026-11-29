#!/usr/bin/env node
/**
 * Balance-chain template induction, measured.
 *
 * Replays per-sender message histories through what the app does with each
 * message, in this order (the same seams Android scanInbox and iPhone
 * History call):
 *
 *   rules      universal-launch-eval runCapturePath (the shipping parser)
 *   learned    runtime.read + privateAlertFormatPosting: a format the person
 *              taught (teach once) or one induction made ('induced'); a
 *              template the evidence contradicts is vetoed
 *   possible   admitPossibleTransaction: shown in Review; the simulated person
 *              confirms a real transaction with its labelled money (ONE TAP,
 *              which also teaches the format and labels the template) and
 *              answers "Not a transaction" otherwise
 *   induction  after every message, template-induction-runtime's session
 *              notes it (with the rule's or the person's reading) and
 *              finishes: trusted templates become 'induced' formats
 *
 * Modes:
 *   live      messages arrive one by one (each its own capture pass)
 *   history   the whole history is imported at once: rules first, then one
 *             induction pass; trusted templates' past messages are offered
 *             as one "add N past transactions" batch per sender
 *
 * Configurations (live): baseline = rules + teach once (induction off);
 * induction = rules + induction + teach once; label-free = rules +
 * induction with a person who never taps (what the phone learns alone).
 *
 * Histories: synthetic-histories.cjs (22 banks in 16 languages, 7 of them
 * adversarial) and, from PR #304's held-out set, a 10-message history for
 * every labelled transaction row (amount varied, balance recomputed).
 *
 *   bash scripts/test/build.sh && node scripts/parser-global-eval/induction-eval.cjs [--json] [--k N] [--gate] [--seed N]
 *
 * --gate exits 1 on any wrong money or junk added automatically, or when the
 * induction share automatic falls below its recorded floor.
 */
'use strict';

const path = require('node:path');
const { createHash } = require('node:crypto');
const { buildHistories } = require('./synthetic-histories.cjs');
const { loadSamples } = require('./run.cjs');
const { runCapturePath } = require('../universal-launch-eval/evaluate.cjs');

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
const induction = req('template-induction');
const inductionRuntime = req('template-induction-runtime');

const args = process.argv.slice(2);
const argValue = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const K = Number(argValue('--k', induction.INDUCTION_PROOFS_REQUIRED));
const SEED = Number(argValue('--seed', 7));
const PATHS = ['android-sms', 'ios-history'];

function configure(market, ledger) {
  setActiveCountry(market);
  const exponent = currencyMinorUnits(ledger);
  setLedgerCurrency(ledger, exponent === 0 || exponent === 3 ? exponent : 2);
  setActiveMarket(market === 'AE' || market === 'SA' ? market : 'ZZ');
  setBestEffortAutoPostEnabled(true);
}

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

const formatContext = (market, body, sender) => ({ country: market, dateOrder: dateOrderForCountry(market) ?? undefined,
  routedMarket: detectLaunchMarketFromAlert(body, sender) ?? detectLaunchMarketFromSender(sender) });

/** Rules first (the shipping seam). The same message always gets the same answer, so it is cached. */
const ruleCache = new Map();
function rules(history, message, sender, name, index) {
  const key = `${name}\u0000${history.id}\u0000${index}`;
  if (!ruleCache.has(key)) ruleCache.set(key, rulesUncached(history, message, sender, name, index));
  return ruleCache.get(key);
}
function rulesUncached(history, message, sender, name, index) {
  configure(history.market, history.ledger);
  const capture = runCapturePath({ id: `${history.id}-${index}`, country: history.market, ledger: history.ledger, sender, body: message.body }, name);
  if (!capture.accepted.length) {
    const event = capture.review?.find((r) => r.event)?.event ?? null;
    return { booked: null, event };
  }
  const p = capture.accepted[0];
  if (p.kind !== 'transaction') return { booked: { by: 'rules', nonTx: true }, event: null };
  return { booked: { by: 'rules', amt: p.amountFils, cur: p.currency, dir: p.type === 'income' ? 'credit' : 'debit' }, event: null };
}

/** The person confirms a Possible transaction: teach once (as store.teachPossibleTransaction does). */
async function teach(history, message, sender, reading, runtime, origins) {
  const truth = message.truth;
  const choice = privateTeachingChoices(message.body, history.market, sender).money.find((c) => c.selectable && c.money &&
    c.money.minorUnits === String(truth.amt) && c.money.currency === truth.cur);
  if (!choice) return false;
  const proposed = reading?.merchant?.value ?? '';
  const merchant = proposed && message.body.indexOf(proposed) >= 0 && message.body.indexOf(proposed) === message.body.lastIndexOf(proposed) ? proposed : '';
  const built = buildPrivateTeachingInput({ source: message.body, sender, choiceId: choice.id, direction: truth.dir, merchant,
    date: '', country: history.market, now: message.at });
  if (!built.ok) return false;
  const taught = await runtime.prepareTaught(built.input);
  if (!taught.ok) return false;
  origins.formats.set(taught.template.id, taught.template);
  origins.kind.set(taught.template.id, 'taught');
  runtime.activate({ version: 1, templates: [...origins.formats.values()] });
  return true;
}

const correct = (booked, truth) => truth.tx && booked.amt === truth.amt && booked.cur === truth.cur && booked.dir === truth.dir;

async function replayLive(history, name, config) {
  const runtime = deviceRuntime();
  const origins = { formats: new Map(), kind: new Map() };
  const useInduction = config !== 'baseline';
  const taps = config !== 'label-free';
  inductionRuntime.activateTemplateInduction(induction.emptyTemplateInductionStore());
  const privateFormats = { inductionDigest: runtime.inductionDigest, prepareInduced: runtime.prepareInduced, matchingIds: runtime.matchingIds };
  const trustedAt = new Map();
  let seen = 0;
  inductionRuntime.setTemplateInductionPersister((update) => {
    for (const template of update.induced) {
      origins.formats.set(template.id, template);
      origins.kind.set(template.id, 'induced');
      trustedAt.set(template.id, seen);
    }
    for (const id of update.retired) origins.formats.delete(id);
    runtime.activate({ version: 1, templates: [...origins.formats.values()] });
  });
  const outcomes = [];
  for (let index = 0; index < history.messages.length; index++) {
    const message = history.messages[index];
    seen = index + 1;
    // The app folds an exact re-delivery (same sender and text within minutes) before parsing.
    if (history.messages.slice(Math.max(0, index - 5), index).some((m) => m.body === message.body && m.sender === message.sender &&
      message.at - m.at < 10 * 60_000)) { outcomes.push({ index, truth: message.truth, booked: null, shown: null, folded: true }); continue; }
    const sender = name === 'ios-history' ? '' : message.sender;
    const truth = message.truth;
    const ruled = rules(history, message, sender, name, index);
    let booked = ruled.booked;
    let shown = null;
    let guess = null;
    let label = booked && !booked.nonTx ? { amountMinor: String(booked.amt), currency: booked.cur, direction: booked.dir } : null;
    const session = useInduction ? inductionRuntime.createTemplateInductionSession({ currency: history.ledger, country: history.market, privateFormats, proofsRequired: K }) : null;
    if (!booked) {
      configure(history.market, history.ledger);
      const context = formatContext(history.market, message.body, sender);
      const match = await runtime.read(message.body, sender, message.at, context);
      let posted = match?.autoAdd ? privateAlertFormatPosting(message.body, sender, message.at, match, context) : null;
      if (posted && session && await session.vetoes(message.body, sender || null, message.at)) posted = null;
      if (posted) {
        booked = { by: origins.kind.get(match.templateId) ?? 'learned', amt: posted.amountFils, cur: posted.currency,
          dir: posted.type === 'income' ? 'credit' : 'debit', formatId: match.templateId };
        // An induced format's own output never labels its template.
        if (booked.by === 'taught') label = { amountMinor: String(booked.amt), currency: booked.cur, direction: booked.dir };
      } else {
        const incomplete = !ruled.event || possibleTx.isIncompleteReviewEvent(ruled.event);
        const prefill = session ? await session.read(message.body, sender || null) : null;
        const balanceProven = !!prefill && ['trusted', 'prefill'].includes(prefill.verdict.state) && !!prefill.amountMinor;
        const reading = incomplete ? possibleTx.admitPossibleTransaction(message.body, sender || null, { ledgerCurrency: history.ledger,
          country: history.market, channel: message.channel === 'push' ? 'push' : 'sms', senderTrust: name === 'ios-history' ? 'contact' : 'header',
          balanceProven }) : null;
        shown = reading ? 'possible' : ruled.event ? 'review' : null;
        if (prefill && truth.tx && prefill.verdict.guessed) guess = prefill.verdict.direction === truth.dir && prefill.amountMinor === String(truth.amt);
        if (shown) {
          const exactPrefill = !!prefill && prefill.amountMinor === String(truth.amt) && prefill.currency === truth.cur &&
            prefill.verdict.direction === truth.dir;
          if (taps && !truth.tx && session) await inductionRuntime.rejectTemplateInduction({ source: message.body, sender: sender || null },
            { currency: history.ledger, privateFormats });
          if (taps && truth.tx) {
            booked = { by: 'tap', amt: truth.amt, cur: truth.cur, dir: truth.dir, exactPrefill };
            label = { amountMinor: String(truth.amt), currency: truth.cur, direction: truth.dir };
            if (reading) await teach(history, message, sender, reading, runtime, origins);
          }
        }
      }
    }
    if (session) {
      session.note({ source: message.body, sender: sender || null, observedAt: message.at, label });
      await session.finish();
    }
    if (process.env.DEBUG_HISTORY === history.id && name === 'android-sms' && config === 'induction') {
      const r = session ? await inductionRuntime.readTemplateInductionForReview(message.body, sender || null, history.ledger, privateFormats) : null;
      console.error(index, truth.kind, booked?.by ?? shown ?? '-', r ? `${r.verdict.state}/${r.verdict.proofs}/${r.verdict.direction}` : 'no-reading', [...origins.kind.values()].join(','));
    }
    outcomes.push({ index, truth, booked, shown, guess });
  }
  inductionRuntime.setTemplateInductionPersister(null);
  return { outcomes, trustedAt, origins };
}

async function replayHistory(history, name) {
  const runtime = deviceRuntime();
  const origins = { formats: new Map(), kind: new Map() };
  inductionRuntime.activateTemplateInduction(induction.emptyTemplateInductionStore());
  inductionRuntime.setTemplateInductionPersister((update) => {
    for (const template of update.induced) { origins.formats.set(template.id, template); origins.kind.set(template.id, 'induced'); }
  });
  const session = inductionRuntime.createTemplateInductionSession({ currency: history.ledger, country: history.market, proofsRequired: K,
    privateFormats: { inductionDigest: runtime.inductionDigest, prepareInduced: runtime.prepareInduced, matchingIds: runtime.matchingIds } });
  const ruled = history.messages.map((message, index) => {
    const sender = name === 'ios-history' ? '' : message.sender;
    const r = rules(history, message, sender, name, index);
    session.note({ source: message.body, sender: sender || null, observedAt: message.at,
      label: r.booked && !r.booked.nonTx ? { amountMinor: String(r.booked.amt), currency: r.booked.cur, direction: r.booked.dir } : null });
    return r;
  });
  const { readings } = await session.finish();
  inductionRuntime.setTemplateInductionPersister(null);
  return history.messages.map((message, index) => {
    const reading = readings[index];
    const offer = !ruled[index].booked && reading && reading.verdict.state === 'trusted' && reading.amountMinor
      ? { amt: Number(reading.amountMinor), cur: reading.currency, dir: reading.verdict.direction } : null;
    return { truth: message.truth, rules: ruled[index].booked, offer, prefill: reading };
  });
}

/** PR #304's held-out transaction rows as 10-message histories of their own layout. */
function heldOutHistories() {
  const rows = loadSamples().filter((row) => row.expect.tx && row.expect.amt && row.expect.dir && row.expect.cur === row.ledger);
  const out = [];
  for (const row of rows) {
    const money = extractUniversalMoney(row.body).observations.filter((o) => o.field.value && o.field.spans?.length === 1);
    const amountObs = money.find((o) => Math.abs(Number(o.field.value.minorUnits)) === row.expect.amt);
    if (!amountObs) continue;
    const balanceObs = row.expect.bal ? money.find((o) => o !== amountObs && Math.abs(Number(o.field.value.minorUnits)) === row.expect.bal) : null;
    const exp = currencyMinorUnits(row.ledger);
    const restyle = (original, minor) => {
      // Keep the original's spelling: its symbol, separators and decimals.
      const digits = original.match(/\d[\d.,'\s]*\d|\d/u)[0];
      const tail = digits.match(/[.,](\d+)$/u);
      const decimal = exp > 0 && tail && tail[1].length === exp ? digits.at(-(exp + 1)) : null;
      const group = /\d[.,'\s]\d{3}(?:\D|$)/u.test(digits) ? digits.replace(/^\d+/u, '').match(/^[.,'\s]/u)?.[0] : null;
      const whole = Math.floor(minor / 10 ** exp);
      const frac = exp ? String(minor % 10 ** exp).padStart(exp, '0') : '';
      const wholeText = group && group !== decimal ? String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, group) : String(whole);
      return original.replace(digits, decimal ? `${wholeText}${decimal}${frac}` : wholeText);
    };
    const spans = [amountObs, balanceObs].filter(Boolean).map((o) => o.field.spans[0]);
    const r = Number.parseInt(createHash('sha256').update(row.id).digest('hex').slice(0, 8), 16);
    let bal = row.expect.bal ?? null;
    const messages = [];
    for (let n = 0; n < 10; n++) {
      const amt = n === 0 ? row.expect.amt : Math.max(1, Math.round(row.expect.amt * (0.4 + ((r >> n) % 13) / 10)));
      if (bal !== null && n > 0) bal += row.expect.dir === 'credit' ? amt : -amt;
      if (bal !== null && bal <= 0) break;
      let body = row.body;
      const edits = [{ span: amountObs.field.spans[0], minor: amt }, ...(balanceObs && bal !== null ? [{ span: balanceObs.field.spans[0], minor: bal }] : [])]
        .sort((a, b) => b.span.start - a.span.start);
      for (const edit of edits) body = body.slice(0, edit.span.start) + restyle(body.slice(edit.span.start, edit.span.end), edit.minor) + body.slice(edit.span.end);
      messages.push({ body, sender: row.sender ?? '', at: new Date(2026, 8, 1 + n * 3, 10, 0, 0).getTime(), channel: row.channel,
        truth: { event: `${row.id}-${n}`, tx: true, kind: row.expect.kind, amt, cur: row.ledger, dir: row.expect.dir } });
    }
    void spans;
    out.push({ id: `heldout:${row.id}`, market: row.market, ledger: row.ledger, language: row.language, pol: balanceObs ? 'asset' : 'none',
      adversarial: null, heldOut: true, hasBalance: !!balanceObs, messages });
  }
  return out;
}

function tallyLive(histories, results) {
  const t = { events: 0, auto: 0, rules: 0, induced: 0, taught: 0, tap: 0, tapExactPrefill: 0, missed: 0, wrong: 0, junk: 0, double: 0,
    junkShown: 0, taps: 0, wrongIds: [], junkIds: [], guessed: 0, guessedRight: 0 };
  histories.forEach((history, h) => {
    const byEvent = new Map();
    for (const o of results[h].outcomes) {
      if (o.guess !== null && o.guess !== undefined) { t.guessed += 1; if (o.guess) t.guessedRight += 1; }
      const e = o.truth.event;
      if (!byEvent.has(e)) byEvent.set(e, []);
      byEvent.get(e).push(o);
    }
    for (const [event, rows] of byEvent) {
      const truth = rows[0].truth;
      const books = rows.filter((o) => o.booked && !o.booked.nonTx);
      const autoBooks = books.filter((o) => o.booked.by !== 'tap');
      for (const o of books) if (o.booked.by === 'tap') t.taps += 1;
      if (!truth.tx) {
        if (autoBooks.length) { t.junk += autoBooks.length; t.junkIds.push(`${history.id}:${event}:${autoBooks[0].booked.by}`); }
        if (rows.some((o) => o.shown)) t.junkShown += 1;
        continue;
      }
      t.events += 1;
      if (books.length > 1) t.double += books.length - 1;
      for (const o of autoBooks) if (!correct(o.booked, truth)) { t.wrong += 1; t.wrongIds.push(`${history.id}:${event}:${o.booked.by}:${o.booked.amt}/${o.booked.dir}`); }
      const first = books[0];
      if (!first) { t.missed += 1; continue; }
      if (first.booked.by === 'tap') { t.tap += 1; if (first.booked.exactPrefill) t.tapExactPrefill += 1; }
      else { t.auto += 1; t[first.booked.by === 'rules' ? 'rules' : first.booked.by === 'induced' ? 'induced' : 'taught'] += 1; }
    }
  });
  return t;
}

function tallyHistory(histories, results) {
  const t = { events: 0, rules: 0, offered: 0, offeredWrong: 0, offeredJunk: 0, offerSenders: 0, rest: 0 };
  histories.forEach((history, h) => {
    let offers = 0;
    const counted = new Set();
    for (const o of results[h]) {
      if (counted.has(o.truth.event)) continue;
      if (o.offer) offers += 1;
      if (!o.truth.tx) { if (o.offer) t.offeredJunk += 1; continue; }
      counted.add(o.truth.event);
      t.events += 1;
      if (o.rules && !o.rules.nonTx) t.rules += 1;
      else if (o.offer) { t.offered += 1; if (!correct(o.offer, o.truth)) t.offeredWrong += 1; }
      else t.rest += 1;
    }
    if (offers) t.offerSenders += 1;
  });
  return t;
}

const pct = (a, b) => (b ? `${(100 * a / b).toFixed(1)}%` : '–');

async function main() {
  const synthetic = buildHistories({ seed: SEED });
  const heldOut = heldOutHistories();
  const groups = {
    languages: synthetic.filter((h) => !h.adversarial),
    adversarial: synthetic.filter((h) => h.adversarial),
    heldOut,
  };
  const only = argValue('--only', null);
  if (only) for (const key of Object.keys(groups)) groups[key] = groups[key].filter((h) => h.id === only);
  for (const key of Object.keys(groups)) if (!groups[key].length) delete groups[key];
  if (args.includes('--android-only')) PATHS.splice(1);
  const report = { k: K, seed: SEED, paths: {} };
  for (const name of PATHS) {
    report.paths[name] = {};
    for (const [group, histories] of Object.entries(groups)) {
      const g = report.paths[name][group] = { histories: histories.length, messages: histories.reduce((s, h) => s + h.messages.length, 0) };
      for (const config of ['baseline', 'induction', 'label-free']) {
        const results = [];
        for (const history of histories) results.push(await replayLive(history, name, config));
        g[config] = tallyLive(histories, results);
        if (config === 'induction') {
          g.trustedAfter = [];
          g.perHistory = {};
          histories.forEach((history, h) => {
            const live = tallyLive([history], [results[h]]);
            g.perHistory[history.id] = { events: live.events, rules: live.rules, induced: live.induced, taught: live.taught, tap: live.tap,
              missed: live.missed, wrong: live.wrong, junk: live.junk };
            for (const [id, at] of results[h].trustedAt) if (results[h].origins.kind.get(id) === 'induced') g.trustedAfter.push(at);
          });
        }
      }
      const hist = [];
      for (const history of histories) hist.push(await replayHistory(history, name));
      g.historyImport = tallyHistory(histories, hist);
    }
  }
  if (args.includes('--json')) { process.stdout.write(JSON.stringify(report, null, 2) + '\n'); }
  else {
    console.log(`template induction, K = ${K}, seed ${SEED}`);
    for (const name of PATHS) {
      for (const [group, g] of Object.entries(report.paths[name])) {
        console.log(`\n== ${name} / ${group}: ${g.histories} histories, ${g.messages} messages, ${g.baseline.events} transactions ==`);
        for (const config of ['baseline', 'induction', 'label-free']) {
          const t = g[config];
          console.log(`  ${config.padEnd(10)} automatic ${pct(t.auto, t.events)} (rules ${t.rules}, induced ${t.induced}, taught ${t.taught}); one tap ${t.tap} (prefill exact ${t.tapExactPrefill}); missed ${t.missed}; taps ${t.taps}; WRONG ${t.wrong}; junk auto ${t.junk}; double ${t.double}; non-tx shown ${t.junkShown}`);
          if (t.guessed) console.log(`      unanchored (guessed-direction) pre-fills right: ${t.guessedRight}/${t.guessed}`);
          if (t.wrongIds.length) console.log(`      wrong: ${t.wrongIds.slice(0, 8).join(' ')}`);
          if (t.junkIds.length) console.log(`      junk: ${t.junkIds.slice(0, 8).join(' ')}`);
        }
        const sorted = [...g.trustedAfter].sort((a, b) => a - b);
        if (sorted.length) console.log(`  templates trusted: ${sorted.length}; messages from the sender until trusted: median ${sorted[Math.floor(sorted.length / 2)]}, min ${sorted[0]}, max ${sorted.at(-1)}`);
        const hi = g.historyImport;
        console.log(`  history import: rules ${hi.rules}/${hi.events}, offered as a batch ${hi.offered} (wrong ${hi.offeredWrong}, junk ${hi.offeredJunk}) from ${hi.offerSenders} senders, left for Possible/teach ${hi.rest}`);
        if (args.includes('--per-history')) for (const [id, row] of Object.entries(g.perHistory)) console.log(`    ${id.padEnd(28)} ${JSON.stringify(row)}`);
      }
    }
  }
  if (args.includes('--gate')) {
    const AUTOMATIC_FLOOR = {
      'android-sms': { languages: 0.764, adversarial: 0.630, heldOut: 0.906 },
      'ios-history': { languages: 0.639, adversarial: 0.370, heldOut: 0.741 },
    };
    const problems = [];
    for (const name of PATHS) for (const [group, g] of Object.entries(report.paths[name])) {
      for (const config of ['induction', 'label-free']) {
        if (g[config].wrong) problems.push(`${name}/${group}/${config}: ${g[config].wrong} automatic rows with wrong money`);
        if (g[config].junk > g.baseline.junk) problems.push(`${name}/${group}/${config}: ${g[config].junk - g.baseline.junk} new junk rows added automatically`);
        if (g[config].double > g.baseline.double) problems.push(`${name}/${group}/${config}: ${g[config].double - g.baseline.double} new double bookings`);
      }
      if (g.historyImport.offeredWrong || g.historyImport.offeredJunk) problems.push(`${name}/${group}: batch offer with wrong money or junk`);
      // Ratchet (feat/1.0.2-autoadd, 29 Nov 2026): the induction share automatic may not fall below these.
      const floor = AUTOMATIC_FLOOR[name]?.[group];
      if (floor !== undefined && g.induction.auto / g.induction.events < floor) {
        problems.push(`${name}/${group}/induction: automatic ${(100 * g.induction.auto / g.induction.events).toFixed(1)}% < floor ${(100 * floor).toFixed(1)}%`);
      }
    }
    for (const p of problems) console.error(`✗ ${p}`);
    if (!problems.length) console.error('✓ induction gate holds');
    process.exitCode = problems.length ? 1 : 0;
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
