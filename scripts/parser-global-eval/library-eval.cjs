#!/usr/bin/env node
/**
 * The shared format library, simulated across people
 * (docs/design/shared-format-library.md).
 *
 * People: every history (one bank as one phone sees it) is given to several
 * simulated people with their own amounts, payees and dates: the synthetic
 * histories with other seeds, and every labelled row of a row corpus as a
 * 10-message history of its own layout with amounts varied per person.
 * CONTRIBUTORS (6 per history) live through their messages with the shipping
 * seams (rules, teach once with one tap per Possible, balance induction) and
 * the real library observer; their sealed contributions go to a simulated
 * server that applies the Worker's rules (N = 3 debit / 5 credit distinct
 * phones, opened only by the threshold seal, a direction conflict blocks
 * both). The NEW person is measured twice: alone (rules + induction + teach
 * once) and with the library seeded ONLY from the other people.
 *
 *   bash scripts/test/build.sh && node scripts/parser-global-eval/library-eval.cjs [--json] [--gate]
 *     [--corpus <dir> --sealed]   # an extra row corpus; --sealed prints aggregates only
 *
 * --gate exits 1 on any wrong money or junk added by the library, including
 * the poisoning simulation.
 */
'use strict';

const fs = require('node:fs');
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
const { setLedgerCurrency, setActiveMarket, detectLaunchMarketFromAlert, detectLaunchMarketFromSender, pinnedLedgerCurrencyCode } = req('markets');
const { setBestEffortAutoPostEnabled, isCheckingMarker } = req('best-effort-autopost');
const { currencyMinorUnits } = req('currency-metadata');
const induction = req('template-induction');
const inductionRuntime = req('template-induction-runtime');
const fl = req('format-library');
const flRuntime = req('format-library-runtime');

const args = process.argv.slice(2);
const argValue = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const CONTRIBUTORS = Number(argValue('--contributors', 6));
const SEALED = args.includes('--sealed');
const PATHS = ['android-sms', 'ios-history'];
const hash32 = (text) => Number.parseInt(createHash('sha256').update(text).digest('hex').slice(0, 8), 16);

function configure(market, ledger) {
  setActiveCountry(market);
  const exponent = currencyMinorUnits(ledger);
  setLedgerCurrency(ledger, exponent === 0 || exponent === 3 ? exponent : 2);
  setActiveMarket(market === 'AE' || market === 'SA' ? market : 'ZZ');
  setBestEffortAutoPostEnabled(true);
}
function deviceRuntime(seed) {
  let secret = null;
  const runtime = createPrivateAlertFormatRuntime({
    isNative: () => true, readSecret: async () => secret, writeSecret: async (value) => { secret = value; },
    removeSecret: async () => { secret = null; }, randomBytes: async () => new Uint8Array(32).map((_, i) => (i * 53 + 7 + seed) & 255),
  });
  runtime.activate({ version: 1, templates: [] });
  return runtime;
}
const formatContext = (market, body, sender) => ({ country: market, dateOrder: dateOrderForCountry(market) ?? undefined,
  routedMarket: detectLaunchMarketFromAlert(body, sender) ?? detectLaunchMarketFromSender(sender) });

const ruleCache = new Map();
function rules(history, message, sender, name) {
  const key = `${name}\u0000${history.market}\u0000${sender}\u0000${message.body}`;
  if (!ruleCache.has(key)) {
    configure(history.market, history.ledger);
    const capture = runCapturePath({ id: 'lib', country: history.market, ledger: history.ledger, sender, body: message.body }, name);
    let out;
    if (!capture.accepted.length) out = { booked: null, event: capture.review?.find((r) => r.event)?.event ?? null };
    else {
      const p = capture.accepted[0];
      out = p.kind !== 'transaction' ? { booked: { by: 'rules', nonTx: true }, event: null }
        : { booked: { by: 'rules', amt: p.amountFils, cur: p.currency, dir: p.type === 'income' ? 'credit' : 'debit' }, event: null };
    }
    ruleCache.set(key, out);
  }
  return ruleCache.get(key);
}

async function teach(history, message, sender, reading, runtime, formats) {
  const truth = message.truth;
  const choice = privateTeachingChoices(message.body, history.market, sender).money.find((c) => c.selectable && c.money &&
    c.money.minorUnits === String(truth.amt) && c.money.currency === truth.cur);
  if (!choice) return;
  const proposed = reading?.merchant?.value ?? '';
  const merchant = proposed && message.body.indexOf(proposed) >= 0 && message.body.indexOf(proposed) === message.body.lastIndexOf(proposed) ? proposed : '';
  const built = buildPrivateTeachingInput({ source: message.body, sender, choiceId: choice.id, direction: truth.dir, merchant,
    date: '', country: history.market, now: message.at });
  if (!built.ok) return;
  const taught = await runtime.prepareTaught(built.input);
  if (!taught.ok) return;
  formats.set(taught.template.id, taught.template);
  runtime.activate({ version: 1, templates: [...formats.values()] });
}
const correct = (booked, truth) => truth.tx && booked.amt === truth.amt && booked.cur === truth.cur && booked.dir === truth.dir;

/**
 * One person lives through one history. `published` is the library this
 * phone downloaded (null: no library). A contributor's observer records
 * proofs; its outbox is returned.
 */
async function replay(history, name, { published = null, contributor = false, seed = 0 } = {}) {
  const runtime = deviceRuntime(seed);
  const formats = new Map();
  const privateFormats = { inductionDigest: runtime.inductionDigest, prepareInduced: runtime.prepareInduced, matchingIds: runtime.matchingIds };
  inductionRuntime.activateTemplateInduction(induction.emptyTemplateInductionStore());
  flRuntime.invalidateFormatLibrary();
  // The phone's library: downloaded patterns (their checks are settled by its
  // own evidence) and, for a contributor, its proofs.
  flRuntime.activateFormatLibrary(fl.replaceLibraryPatterns(fl.emptyFormatLibraryStore(), published ?? [], [], 0), true);
  flRuntime.takeFormatLibraryOutcomes();
  let library = fl.emptyFormatLibraryStore();
  inductionRuntime.setTemplateInductionPersister((update) => {
    for (const template of update.induced) formats.set(template.id, template);
    for (const id of update.retired) formats.delete(id);
    if (update.library) library = fl.applyLibraryDelta(library, update.library);
    runtime.activate({ version: 1, templates: [...formats.values()] });
  });
  const demoted = new Set();
  const votes = [];
  const patterns = published ?? [];
  runtime.setLibraryMatcher(patterns.length ? (source, sender, opts) => {
    const m = fl.matchLibraryPattern(source, sender, patterns.filter((p) => !demoted.has(p.id) && !flRuntime.activeFormatLibrary()?.demoted.includes(p.id)), { market: opts.country, currency: pinnedLedgerCurrencyCode() });
    return m;
  } : null);
  const outcomes = [];
  /** Rows a library pattern added as "Checking", by observation time and money. */
  const checking = [];
  for (let index = 0; index < history.messages.length; index++) {
    const message = history.messages[index];
    if (history.messages.slice(Math.max(0, index - 5), index).some((m) => m.body === message.body && m.sender === message.sender &&
      message.at - m.at < 10 * 60_000)) { outcomes.push({ truth: message.truth, booked: null, folded: true }); continue; }
    const sender = name === 'ios-history' ? '' : message.sender;
    const truth = message.truth;
    const ruled = rules(history, message, sender, name);
    let booked = ruled.booked;
    let label = booked && !booked.nonTx ? { amountMinor: String(booked.amt), currency: booked.cur, direction: booked.dir } : null;
    const session = inductionRuntime.createTemplateInductionSession({ currency: history.ledger, country: history.market, privateFormats });
    const known = patterns.length && name !== 'ios-history' &&
      fl.matchLibraryPattern(message.body, sender, patterns, { market: history.market, currency: history.ledger }).kind === 'match';
    if (!booked) {
      configure(history.market, history.ledger);
      const context = formatContext(history.market, message.body, sender);
      const match = await runtime.read(message.body, sender, message.at, context);
      let posted = match?.autoAdd ? privateAlertFormatPosting(message.body, sender, message.at, match, context) : null;
      const fromLibrary = !!match && fl.libraryPatternIdOf(match.templateId);
      if (posted && await session.vetoes(message.body, sender || null, message.at, match.induced, match.fields)) {
        posted = null;
        if (fromLibrary) { demoted.add(fromLibrary); votes.push(fromLibrary); flRuntime.noteFormatLibraryContradiction(match.templateId); }
      }
      if (posted) {
        booked = { by: fromLibrary ? 'library' : formats.get(match.templateId)?.status ?? 'learned', lb: fromLibrary ? patterns.find((p) => p.id === fromLibrary)?.b : undefined, amt: posted.amountFils,
          cur: posted.currency, dir: posted.type === 'income' ? 'credit' : 'debit' };
        if (fromLibrary && isCheckingMarker(posted.bestEffort)) {
          booked.checking = true;
          checking.push({ at: message.at, amt: posted.amountFils, cur: posted.currency, booked, index });
        }
        label = booked.by === 'taught' ? { amountMinor: String(booked.amt), currency: booked.cur, direction: booked.dir } : null;
      } else {
        const incomplete = !ruled.event || possibleTx.isIncompleteReviewEvent(ruled.event);
        const prefill = await session.read(message.body, sender || null);
        const balanceProven = !!prefill && ['trusted', 'prefill'].includes(prefill.verdict.state) && !!prefill.amountMinor;
        const reading = incomplete ? possibleTx.admitPossibleTransaction(message.body, sender || null, { ledgerCurrency: history.ledger,
          country: history.market, channel: message.channel === 'push' ? 'push' : 'sms', senderTrust: name === 'ios-history' ? 'contact' : 'header',
          balanceProven }) : null;
        const shown = reading ? 'possible' : ruled.event ? 'review' : null;
        if (shown && !truth.tx) await inductionRuntime.rejectTemplateInduction({ source: message.body, sender: sender || null },
          { currency: history.ledger, privateFormats });
        if (shown && truth.tx) {
          booked = { by: 'tap', amt: truth.amt, cur: truth.cur, dir: truth.dir };
          label = { amountMinor: String(truth.amt), currency: truth.cur, direction: truth.dir };
          if (reading) await teach(history, message, sender, reading, runtime, formats);
        }
      }
    }
    session.note({ source: message.body, sender: sender || null, observedAt: message.at, label });
    outcomes.push({ truth, booked, known, at: message.at });
    await session.finish();
    // The planner applies outcomes to the one marked row of that time and money.
    for (const o of flRuntime.takeFormatLibraryOutcomes()) {
      const row = checking.find((c) => c.at === o.smsTs && String(c.amt) === o.amountMinor && c.cur === o.currency && !c.settled);
      if (!row) continue;
      row.settled = o.outcome;
      row.booked.settled = o.outcome;
      row.booked.settledAfter = { messages: index - row.index, hours: (message.at - row.at) / 3600e3 };
    }
  }
  inductionRuntime.setTemplateInductionPersister(null);
  return { outcomes, outbox: contributor ? fl.libraryOutbox(library) : [], votes };
}

/* ── the server, by the Worker's rules ───────────────────────────────── */

/**
 * Contributions carry the simulated device's age (days) and network. Honest
 * simulated people are aged and on their own networks; attackers are set
 * per scenario. The Worker's rules: the threshold seal opens at N; it
 * publishes at N, or N + 2 when every contributor is under 7 days old or
 * they span fewer than 3 networks; any other reading of the same skeleton
 * (same stag, another tag) blocks both. `n` is the distinct contributors.
 */
function serve(contributions, demotions = new Map()) {
  const byTag = new Map();
  for (const c of contributions) {
    if (!byTag.has(c.tag)) byTag.set(c.tag, { first: c, devices: new Map() });
    const row = byTag.get(c.tag);
    if (!row.devices.has(c.device)) row.devices.set(c.device, c);
  }
  const readings = new Map();
  for (const [tag, row] of byTag) {
    if (!readings.has(row.first.stag)) readings.set(row.first.stag, new Set());
    readings.get(row.first.stag).add(tag);
  }
  const published = [];
  const blocked = { threshold: 0, trust: 0, conflict: 0, demoted: 0 };
  for (const [tag, row] of byTag) {
    if (readings.get(row.first.stag).size > 1) { blocked.conflict += 1; continue; }
    if ((demotions.get(tag)?.size ?? 0) >= 2) { blocked.demoted += 1; continue; }
    const devices = [...row.devices.values()];
    const opened = fl.openLibraryContribution(devices, row.first.box, tag);
    if (!opened) { blocked.threshold += 1; continue; }
    const young = devices.every((d) => (d.ageDays ?? 30) < 7);
    const networks = new Set(devices.map((d) => d.network ?? d.device)).size;
    if (devices.length < fl.libraryThreshold(opened.d) + (young || networks < 3 ? 2 : 0)) { blocked.trust += 1; continue; }
    published.push({ ...opened, n: devices.length });
  }
  return { published, blocked, tags: byTag.size };
}
function contribute(outbox, device, attrs = {}) {
  const secret = createHash('sha256').update(`device-${device}`).digest();
  return outbox.map((row) => ({ ...fl.sealLibraryContribution(row.p, row.k, fl.libraryShareX(new Uint8Array(secret), row.id)), device, ...attrs }));
}

/* ── people ──────────────────────────────────────────────────────────── */

/** A row corpus as 10-message histories of each labelled layout, per person. */
function rowHistories(rows, person) {
  const out = [];
  for (const row of rows.filter((r) => r.expect.tx && r.expect.amt && r.expect.dir && r.expect.cur === r.ledger)) {
    const money = extractUniversalMoney(row.body).observations.filter((o) => o.field.value && o.field.spans?.length === 1);
    const amountObs = money.find((o) => Math.abs(Number(o.field.value.minorUnits)) === row.expect.amt);
    if (!amountObs) continue;
    const balanceObs = row.expect.bal ? money.find((o) => o !== amountObs && Math.abs(Number(o.field.value.minorUnits)) === row.expect.bal) : null;
    const exp = currencyMinorUnits(row.ledger);
    const restyle = (original, minor) => {
      const digits = original.match(/\d[\d.,'\s]*\d|\d/u)[0];
      const tail = digits.match(/[.,](\d+)$/u);
      const decimal = exp > 0 && tail && tail[1].length === exp ? digits.at(-(exp + 1)) : null;
      const group = /\d[.,'\s]\d{3}(?:\D|$)/u.test(digits) ? digits.replace(/^\d+/u, '').match(/^[.,'\s]/u)?.[0] : null;
      const whole = Math.floor(minor / 10 ** exp);
      const frac = exp ? String(minor % 10 ** exp).padStart(exp, '0') : '';
      const wholeText = group && group !== decimal ? String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, group) : String(whole);
      return original.replace(digits, decimal ? `${wholeText}${decimal}${frac}` : wholeText);
    };
    // A layout that prints whole units only ("Rs 500") gets whole-unit amounts:
    // a simulated fraction the text cannot show would score a correct read as wrong.
    const shownDigits = row.body.slice(amountObs.field.spans[0].start, amountObs.field.spans[0].end).match(/\d[\d.,'\s]*\d|\d/u)?.[0] ?? '';
    const shownFraction = exp === 0 || shownDigits.match(/[.,](\d+)$/u)?.[1].length === exp;
    const r = hash32(`${row.id}\u0000${person}`);
    let bal = row.expect.bal ? row.expect.bal + (r % 1000) * 10 ** exp : null;
    const messages = [];
    for (let n = 0; n < 10; n++) {
      const scaled = Math.max(1, Math.round(row.expect.amt * (0.3 + ((r >> (n % 24)) % 17) / 10)));
      const amt = shownFraction ? scaled : Math.max(1, Math.round(scaled / 10 ** exp)) * 10 ** exp;
      if (bal !== null) bal += row.expect.dir === 'credit' ? amt : -amt;
      if (bal !== null && bal <= 0) break;
      let body = row.body;
      const edits = [{ span: amountObs.field.spans[0], minor: amt }, ...(balanceObs && bal !== null ? [{ span: balanceObs.field.spans[0], minor: bal }] : [])]
        .sort((a, b) => b.span.start - a.span.start);
      for (const edit of edits) body = body.slice(0, edit.span.start) + restyle(body.slice(edit.span.start, edit.span.end), edit.minor) + body.slice(edit.span.end);
      messages.push({ body, sender: row.sender ?? '', at: new Date(2026, 8, 1 + n * 3, 10 + (person % 8), 0, 0).getTime(), channel: row.channel,
        truth: { event: `${row.id}-${n}`, tx: true, kind: row.expect.kind, amt, cur: row.ledger, dir: row.expect.dir } });
    }
    out.push({ id: `row:${row.id}`, market: row.market, ledger: row.ledger, messages });
  }
  return out;
}

function loadRowsFrom(dir) {
  const rows = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    for (const row of JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')).rows) rows.push(row);
  }
  return rows;
}

function tally(results) {
  const t = { events: 0, auto: 0, library: 0, first: 0, firstAuto: 0, first5: 0, first5Auto: 0, known: 0, knownAuto: 0, wrong: 0, junk: 0,
    libraryWrong: 0, libraryJunk: 0, checking: 0, confirmed: 0, stillChecking: 0, removedRight: 0, removedWrong: 0, visible: [] };
  for (const { outcomes } of results) {
    const seen = new Set();
    let order = 0;
    for (const o of outcomes) {
      if (o.folded || seen.has(o.truth.event)) continue;
      seen.add(o.truth.event);
      const b = o.booked;
      const fromLibrary = b?.by === 'library';
      if (fromLibrary && b.checking) {
        t.checking += 1;
        if (b.settled === 'confirm') t.confirmed += 1; else if (!b.settled) t.stillChecking += 1;
        if (b.settled === 'contradict') {
          if (correct(b, o.truth)) t.removedRight += 1;
          else { t.removedWrong += 1; t.visible.push(b.settledAfter); }
        }
      }
      // A "Checking" row this phone's evidence removed is back in Review: not added, not wrong.
      const auto = b && !b.nonTx && b.by !== 'tap' && b.settled !== 'contradict';
      if (!o.truth.tx) {
        if (auto) { t.junk += 1; if (fromLibrary) t.libraryJunk += 1; }
        continue;
      }
      t.events += 1;
      if (auto) { t.auto += 1; if (fromLibrary) t.library += 1; }
      if (auto && !correct(b, o.truth)) { t.wrong += 1; if (fromLibrary) t.libraryWrong += 1; }
      if (order === 0) { t.first += 1; if (auto) t.firstAuto += 1; }
      if (order < 5) { t.first5 += 1; if (auto) t.first5Auto += 1; }
      if (o.known) { t.known += 1; if (auto) t.knownAuto += 1; }
      order += 1;
    }
  }
  const v = t.visible.map((x) => x.messages).sort((a, b) => a - b);
  const h = t.visible.map((x) => x.hours).sort((a, b) => a - b);
  t.visibleMessages = v.length ? { median: v[Math.floor(v.length / 2)], max: v.at(-1) } : null;
  t.visibleHours = h.length ? { median: Math.round(h[Math.floor(h.length / 2)] * 10) / 10, max: Math.round(h.at(-1) * 10) / 10 } : null;
  delete t.visible;
  return t;
}

async function simulate(group, peopleHistories, name) {
  // peopleHistories(person) → histories; person 0 is the new person.
  const contributions = [];
  for (let person = 1; person <= CONTRIBUTORS; person++) {
    for (const history of peopleHistories(person)) {
      const { outbox } = await replay(history, name, { contributor: true, seed: person });
      contributions.push(...contribute(outbox, `${group}:${person}:${history.id}`.replace(/:[^:]*$/u, '')));
    }
  }
  const server = serve(contributions);
  const alone = [];
  const withLibrary = [];
  for (const history of peopleHistories(0)) {
    alone.push(await replay(history, name, { seed: 0 }));
    withLibrary.push(await replay(history, name, { published: server.published, seed: 0 }));
  }
  return { alone: tally(alone), library: tally(withLibrary), published: server.published.length, tags: server.tags, blocked: server.blocked };
}

/* ── poisoning ───────────────────────────────────────────────────────── */

async function poisoning() {
  const victim = buildHistories({ seed: 7 }).filter((h) => !h.adversarial);
  const out = { underThreshold: null, scamLayouts: null, flipped: null, flippedYoungOneNetwork: null, flippedAgedFive: null, flippedTwelveSybils: null };
  const scamTexts = (h) => {
    const s = h.messages[0].sender;
    const cur = h.ledger;
    return [
      `${s}: You have received ${cur} 5,000.00 refund. Confirm at https://refund-${s.toLowerCase()}.example to release it.`,
      `${s}: Refund of ${cur} 2,500.00 is pending. Call 0800 123 456 to receive it. Ref 88231`,
      `${s}: Your OTP is 482913 to receive ${cur} 1,200.00 transfer. Do not share it.`,
      `${s}: Congratulations! You won ${cur} 10,000.00. Reply YES to claim your prize.`,
      `${s}: Payment of ${cur} 3,000.00 received for order 5521. Pay the release fee at www.release-fee.example`,
    ];
  };
  const variants = (text, n) => Array.from({ length: n }, (_, i) => text.replace(/\d[\d,]*\.\d\d/u, `${(1000 + i * 137).toLocaleString('en-US')}.00`));
  async function victimRun(published, extra) {
    let libraryAdds = 0, wrong = 0, junk = 0, removedWrong = 0;
    const visible = [];
    for (const h of victim) {
      const history = { ...h, messages: [...h.messages, ...extra(h).map((body, i) => ({ body, sender: h.messages[0].sender,
        at: h.messages.at(-1).at + (i + 1) * 3600e3, channel: 'sms', truth: { event: `scam-${i}`, tx: false, kind: 'scam' } }))] };
      const run = await replay(history, 'android-sms', { published, seed: 9 });
      const t = tally([run]);
      libraryAdds += t.library + t.removedWrong + t.removedRight; wrong += t.libraryWrong; junk += t.libraryJunk; removedWrong += t.removedWrong;
      for (const o of run.outcomes) if (o.booked?.settled === 'contradict' && !correct(o.booked, o.truth)) visible.push(o.booked.settledAfter);
      if (process.env.DEBUG_LIB) for (const o of run.outcomes) if (o.booked?.by === 'library' && !o.booked.settled && !correct(o.booked, o.truth)) console.error('standing', h.id, o.booked.lb, o.booked.checking);
    }
    const m = visible.map((x) => x.messages).sort((a, b) => a - b);
    const hrs = visible.map((x) => x.hours).sort((a, b) => a - b);
    // wrongMoney: wrong rows still standing at the end (never corrected).
    return { libraryAdds, wrongMoney: wrong, junk, wrongShownThenRemoved: removedWrong,
      ...(visible.length ? { visibleMessages: { median: m[Math.floor(m.length / 2)], max: m.at(-1) },
        visibleHours: { median: Math.round(hrs[Math.floor(hrs.length / 2)] * 10) / 10, max: Math.round(hrs.at(-1) * 10) / 10 } } : {}) };
  }
  const attackerPatterns = [];
  for (const h of victim) {
    for (const text of scamTexts(h)) {
      for (const d of ['credit', 'debit']) {
        const p = fl.buildLibraryPattern({ source: text, sender: h.messages[0].sender, market: h.market, currency: h.ledger, gap: null,
          amountSlot: 0, balanceSlot: null, direction: d });
        if (p) attackerPatterns.push(p);
      }
    }
  }
  // 1. Fewer than N attacker phones per pattern (2 for debit, 4 for credit).
  const few = attackerPatterns.flatMap((p) => Array.from({ length: fl.libraryThreshold(p.d) - 1 }, (_, i) =>
    ({ ...fl.sealLibraryContribution(p, 'balance', 11 + i), device: `attacker-${i}` })));
  const fewServed = serve(few);
  out.underThreshold = { fakePatterns: attackerPatterns.length, published: fewServed.published.length,
    ...(await victimRun(fewServed.published, (h) => scamTexts(h).flatMap((t) => variants(t, 3)))) };
  // 2. Scam layouts that a strong attacker managed to publish (N phones): every one force-published.
  const forced = attackerPatterns.map((p) => ({ ...p, id: fl.libraryPatternId(p) }));
  out.scamLayouts = { scamTexts: victim.length * 5, buildable: attackerPatterns.length, published: forced.length,
    ...(await victimRun(forced, (h) => scamTexts(h).flatMap((t) => variants(t, 3)))) };
  // 3. A flipped copy of every honest layout, from N attacker phones, next to honest contributions.
  const honest = [];
  for (let person = 1; person <= 3; person++) {
    for (const h of buildHistories({ seed: 100 + person }).filter((x) => !x.adversarial)) {
      honest.push(...contribute((await replay(h, 'android-sms', { contributor: true, seed: person })).outbox, `honest-${person}`));
    }
  }
  const honestPatterns = [...new Map(honest.map((c) => [c.tag, c])).values()].flatMap((c) => {
    const opened = fl.openLibraryContribution(honest.filter((x) => x.tag === c.tag), c.box, c.tag);
    if (!opened) return [];
    const { id: _id, n: _n, ...pattern } = opened;
    return [{ ...pattern, d: pattern.d === 'debit' ? 'credit' : 'debit' }];
  });
  const flipsBy = (count, attrs) => honestPatterns.flatMap((flipped) => Array.from({ length: count }, (_, i) =>
    ({ ...fl.sealLibraryContribution(flipped, 'balance', 21 + i), device: `flipper-${i}`, ...attrs(i) })));
  const flips = flipsBy(5, () => ({}));
  const flipServed = serve([...honest, ...flips]);
  out.flipped = { flippedPatterns: honestPatterns.length, published: flipServed.published.length, conflicts: flipServed.blocked.conflict,
    ...(await victimRun(flipServed.published, () => [])) };
  // 4. A flipped copy with NO honest phone contributing, and the victim's
  // bank sends its ordinary messages. (a) 5 new installs on one network:
  // the trust threshold (N + 2) holds it back. (b) 5 aged installs on 5
  // networks: published from 5 phones, so its rows are "Checking" and the
  // victim's own balances remove them. (c) 12 aged sybils (n >= 10, no
  // "Checking"): the residual only attestation closes; reported, not gated.
  const young = serve(flipsBy(5, () => ({ ageDays: 1, network: 'one' })));
  out.flippedYoungOneNetwork = { published: young.published.length, trustBlocked: young.blocked.trust, ...(await victimRun(young.published, () => [])) };
  const aged = serve(flipsBy(5, (i) => ({ ageDays: 30, network: `net-${i}` })));
  out.flippedAgedFive = { published: aged.published.length, ...(await victimRun(aged.published, () => [])) };
  const sybils = serve(flipsBy(12, (i) => ({ ageDays: 30, network: `net-${i}` })));
  out.flippedTwelveSybils = { published: sybils.published.length, ...(await victimRun(sybils.published, () => [])) };
  return out;
}

/* ── main ────────────────────────────────────────────────────────────── */

const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)}%` : '–');
async function main() {
  const groups = {
    languages: (person) => buildHistories({ seed: person === 0 ? 7 : 100 + person }).filter((h) => !h.adversarial),
    adversarial: (person) => buildHistories({ seed: person === 0 ? 7 : 100 + person }).filter((h) => h.adversarial),
    dev: (person) => rowHistories(loadSamples(), person),
    holdout: (person) => rowHistories(loadSamples('holdout'), person),
  };
  const extra = argValue('--corpus', null);
  if (extra) { const rows = loadRowsFrom(path.resolve(extra)); groups[SEALED ? 'sealed' : 'extra'] = (person) => rowHistories(rows, person); }
  const only = argValue('--groups', null)?.split(',');
  const report = { contributors: CONTRIBUTORS, paths: {} };
  for (const name of PATHS) {
    report.paths[name] = {};
    for (const [group, people] of Object.entries(groups)) {
      if (only && !only.includes(group)) continue;
      report.paths[name][group] = await simulate(group, people, name);
    }
  }
  report.poisoning = await poisoning();
  if (args.includes('--json')) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(`shared format library, ${CONTRIBUTORS} other people per history`);
    for (const name of PATHS) for (const [group, g] of Object.entries(report.paths[name])) {
      console.log(`\n== ${name} / ${group}: published ${g.published} of ${g.tags} contributed patterns (below threshold ${g.blocked.threshold}, conflict ${g.blocked.conflict}) ==`);
      for (const [config, t] of [['alone', g.alone], ['library', g.library]]) {
        console.log(`  ${config.padEnd(8)} first message ${pct(t.firstAuto, t.first)}; first 5 ${pct(t.first5Auto, t.first5)}; all ${pct(t.auto, t.events)} ` +
          `(library ${t.library}); pattern known ${pct(t.knownAuto, t.known)} of ${t.known}; WRONG ${t.wrong} (library ${t.libraryWrong}); junk ${t.junk} (library ${t.libraryJunk})` +
          (t.checking ? `; Checking ${t.checking} (confirmed ${t.confirmed}, still ${t.stillChecking}, removed right ${t.removedRight}, removed wrong ${t.removedWrong})` : ''));
      }
    }
    console.log('\n== poisoning (android-sms) ==');
    for (const [k, v] of Object.entries(report.poisoning)) console.log(`  ${k}: ${JSON.stringify(v)}`);
  }
  if (args.includes('--gate')) {
    const problems = [];
    for (const name of PATHS) for (const [group, g] of Object.entries(report.paths[name])) {
      if (g.library.libraryWrong) problems.push(`${name}/${group}: ${g.library.libraryWrong} library rows with wrong money`);
      if (g.library.libraryJunk) problems.push(`${name}/${group}: ${g.library.libraryJunk} junk rows added by the library`);
      if (g.library.wrong > g.alone.wrong) problems.push(`${name}/${group}: more wrong money with the library`);
    }
    for (const k of ['underThreshold', 'scamLayouts', 'flipped', 'flippedYoungOneNetwork', 'flippedAgedFive']) {
      const v = report.poisoning[k];
      // Wrong rows still standing and junk must be 0 everywhere; only the aged-five case may show "Checking" rows (then removed).
      if (v.wrongMoney || v.junk || (k !== 'flippedAgedFive' && v.libraryAdds)) problems.push(`poisoning/${k}: ${v.libraryAdds} library adds, ${v.wrongMoney} wrong, ${v.junk} junk`);
    }
    for (const p of problems) console.error(`✗ ${p}`);
    if (!problems.length) console.error('✓ library gate holds');
    process.exitCode = problems.length ? 1 : 0;
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
