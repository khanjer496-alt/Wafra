#!/usr/bin/env node
/**
 * Proof engine, measured: what is added with NO tap, instantly and within
 * 24 hours, when each simulated person's messages are replayed in time order.
 *
 * Per message, the order the app uses (Android scanInbox, iPhone History and
 * live capture):
 *
 *   rules       the shipping seams (universal-launch-eval runCapturePath)
 *   learned     runtime.read + privateAlertFormatPosting, behind the
 *               induction vetoes: a format balance-chain induction made from
 *               rule-booked anchors (nobody taps here, so nothing is taught)
 *   proof       template-induction-runtime balanceProvenPosting: the
 *               account's last balance ± exactly this amount is this
 *               balance, so the money moved; then the unproven-format policy
 *               with that proof (every wording, sender, family, date and
 *               currency veto still runs)
 *   review      everything else waits in Review. A settlement still pending
 *               (a credit whose previous balance could have been forged, or
 *               a debit whose two figures could each be the amount) is
 *               added by itself when a later message of the same account
 *               closes on its balance: "auto-confirm later"
 *
 * After every message the induction session notes it and finishes, exactly
 * as one capture pass does. The person never taps.
 *
 * People:
 *   synthetic   synthetic-histories.cjs: 22 banks in 16 languages, 7 of
 *               them adversarial (duplicates, declines with a balance, holds,
 *               fees, two accounts, mixed wording, reward points)
 *   rows        every labelled row of the chosen set as a four-message
 *               timeline of its own layout: two earlier alerts (the account
 *               has a history), the row, and a later alert (amounts varied,
 *               balance recomputed from the labelled balance). Gaps follow an exponential cadence with a
 *               20-hour mean, so about 70% of next alerts arrive within 24h.
 *               A non-transaction row is replayed after an earlier alert
 *               whose balance it does not move (a decline, code, offer or
 *               notice prints the balance unchanged), except a card
 *               repayment, whose money does leave
 *   adversarial proof-adversarial.cjs: scam copies from numeric senders and
 *               on iPhone, declines followed by a balance, duplicates on two
 *               channels, refunds, future payments, OTP then declined
 *
 * Coverage counts the labelled rows only (the timeline's context alerts are
 * not counted), so "instant" is directly comparable with run.cjs. Wrong
 * money, junk and double counting are counted on every message.
 *
 *   bash scripts/test/build.sh
 *   node scripts/parser-global-eval/proof-eval.cjs [--holdout | --holdout-fresh | --holdout-fresh-2] [--json] [--gate]
 *
 * With a held-out flag only the aggregate is printed, never a row. --gate
 * exits 1 on any wrong money, junk or double count added by a proof, or when
 * the dev share automatic falls below its recorded floor.
 */
'use strict';

const path = require('node:path');
const { createHash } = require('node:crypto');
const { loadSamples, loadPublicReal } = require('./run.cjs');
const { buildHistories } = require('./synthetic-histories.cjs');
const { adversarialPeople } = require('./proof-adversarial.cjs');
const { runCapturePath, OBSERVED_AT } = require('../universal-launch-eval/evaluate.cjs');

const BUILD = process.env.WAFRA_TEST_BUILD_DIR || path.join(__dirname, '..', 'test', 'build');
const req = (name) => require(path.join(BUILD, name));
const { createPrivateAlertFormatRuntime } = req('private-alert-format-runtime');
const { privateAlertFormatPosting } = req('private-alert-format-review');
const { extractUniversalMoney } = req('universal-money');
const { setActiveCountry, dateOrderForCountry } = req('country');
const { setLedgerCurrency, setActiveMarket, detectLaunchMarketFromAlert, detectLaunchMarketFromSender } = req('markets');
const policy = req('best-effort-autopost');
const { currencyMinorUnits } = req('currency-metadata');
const { createLaunchAlertSession } = req('launch-alert-parser');
const induction = req('template-induction');
const inductionRuntime = req('template-induction-runtime');

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const PATHS = ['android-sms', 'ios-history'];
const DAY = 24 * 3600e3;
const ANY_ALPHA = flag('--checking-any-alpha');
const fresh2 = flag('--holdout-fresh-2');
const freshOne = flag('--holdout-fresh');
const heldOut = flag('--holdout') || freshOne || fresh2;
const FOLDER = fresh2 ? 'holdout-fresh-2' : freshOne ? 'holdout-fresh' : flag('--holdout') ? 'holdout' : null;

function configure(market, ledger) {
  setActiveCountry(market);
  const exponent = currencyMinorUnits(ledger);
  setLedgerCurrency(ledger, exponent === 0 || exponent === 3 ? exponent : 2);
  setActiveMarket(market === 'AE' || market === 'SA' ? market : 'ZZ');
  policy.setBestEffortAutoPostEnabled(true);
}

/** The capture session the shipping seams use (universal-launch-eval configure). */
function launchSession(market, ledger) {
  configure(market, ledger);
  return createLaunchAlertSession({ overrides: {}, pinnedCurrency: ledger, fxLookup: () => null,
    bestEffort: { enabled: true, country: market }, regionHint: market });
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

const ruleCache = new Map();
function rules(person, message, sender, name, index) {
  const key = `${name}\u0000${person.id}\u0000${index}`;
  if (ruleCache.has(key)) return ruleCache.get(key);
  configure(person.market, person.ledger);
  let booked = null;
  try {
    const capture = runCapturePath({ id: `${person.id}-${index}`, country: person.market, ledger: person.ledger, sender, body: message.body }, name);
    const p = capture.accepted[0];
    if (p) booked = p.kind !== 'transaction' ? { by: 'rules', nonTx: true }
      : { by: 'rules', amt: p.amountFils, cur: p.currency, dir: p.type === 'income' ? 'credit' : 'debit' };
  } catch { booked = null; }
  ruleCache.set(key, booked);
  return booked;
}

const debugCounts = new Map();
const correct = (booked, truth) => truth.tx && booked.amt === truth.amt && booked.cur === truth.cur && booked.dir === truth.dir;

/**
 * One person, one capture path, no taps. Returns per message: when (and by
 * what) it was added, if at all.
 */
async function replay(person, name, { proofs = true, checkFirst = false } = {}) {
  const runtime = deviceRuntime();
  const formats = new Map();
  const kinds = new Map();
  inductionRuntime.activateTemplateInduction(induction.emptyTemplateInductionStore());
  inductionRuntime.setTemplateInductionPersister((update) => {
    for (const template of update.induced) { formats.set(template.id, template); kinds.set(template.id, 'induced'); }
    for (const id of update.retired) formats.delete(id);
    runtime.activate({ version: 1, templates: [...formats.values()] });
  });
  const privateFormats = { inductionDigest: runtime.inductionDigest, prepareInduced: runtime.prepareInduced, matchingIds: runtime.matchingIds };
  const messages = [...person.messages].sort((a, b) => a.at - b.at);
  const out = [];
  for (let index = 0; index < messages.length; index++) {
    const message = messages[index];
    const truth = message.truth;
    // The app folds an exact re-delivery (same sender and text within minutes) before parsing.
    if (messages.slice(Math.max(0, index - 5), index).some((m) => m.body === message.body && m.sender === message.sender &&
      message.at - m.at < 10 * 60_000)) { out.push({ message, truth, booked: null, folded: true }); continue; }
    const sender = name === 'ios-history' ? '' : message.sender ?? '';
    let booked = rules(person, message, sender, name, index);
    let label = booked && !booked.nonTx ? { amountMinor: String(booked.amt), currency: booked.cur, direction: booked.dir } : null;
    const session = inductionRuntime.createTemplateInductionSession({ currency: person.ledger, country: person.market, privateFormats });
    let reading = null;
    let settleable = true;
    let pending = null;
    let checking = false;
    let declines = null;
    const strong = name === 'android-sms' && (message.channel === 'push' || policy.isUnforgeableSmsSender(sender, person.market));
    if (!booked) {
      configure(person.market, person.ledger);
      const context = formatContext(person.market, message.body, sender);
      const match = await runtime.read(message.body, sender, message.at, context);
      let posted = match?.autoAdd ? privateAlertFormatPosting(message.body, sender, message.at, match, context) : null;
      if (posted && await session.vetoes(message.body, sender || null, message.at, match.induced, match.fields)) posted = null;
      if (posted) booked = { by: kinds.get(match.templateId) ?? 'learned', amt: posted.amountFils, cur: posted.currency,
        dir: posted.type === 'income' ? 'credit' : 'debit' };
    }
    if (!booked && proofs) {
      const lsession = launchSession(person.market, person.ledger);
      const inspection = lsession.inspect(message.body, sender);
      const proven = await inductionRuntime.balanceProvenPosting({ session: lsession, induction: session, source: message.body,
        sender, observedAt: message.at, inspection, strong, ledgerCurrency: person.ledger, checkFirst,
        // --checking-any-alpha measures (never ships) "Checking" for every alphanumeric header.
        provenSender: strong || (ANY_ALPHA && name === 'android-sms' && /[A-Za-z]/.test(sender) && policy.isRegisteredAlertSender(sender)) });
      reading = proven.reading;
      settleable = proven.settleable;
      checking = proven.checking;
      declines = proven.declines;
      if (process.env.PROOF_DEBUG && truth.tx && (truth.measured || !heldOut)) {
        const toks = req('learned-alert-formats').inspectLearnedSourceForInduction(message.body, person.ledger) ?? [];
        const tail = toks.some((t, i) => t.k === 'M' || (t.k === '#' && t.digits.length >= 3 && t.digits.length <= 6 && toks[i - 1]?.k === 'P' && /^[*•xX]$/u.test(toks[i - 1].v)));
        const vals = toks.filter((t) => t.k === '$').map((t) => (t.currency && t.minor ? `${t.currency}:${t.minor}` : null));
        const rd = proven.reading;
        const fit = rd ? `cur=${new Set(vals.filter(Boolean).map((v) => v.split(':')[0])).size} amtSlot=${vals.filter((v) => v === `${rd.currency}:${rd.amountMinor}`).length} balSlot=${vals.filter((v) => v === `${rd.currency}:${rd.balanceMinor}`).length} nulls=${vals.filter((v) => !v).length}` : '';
        const why = !proven.reading ? 'no-reading' : !proven.settlement ? `no-closure dir=${proven.reading.direction} bal=${!!proven.reading.balanceMinor} amt=${!!proven.reading.amountMinor} tail=${tail} ${fit}`
          : proven.settlement.state === 'pending' ? `pending:${proven.settlement.waiting}:${proven.settleable}` : proven.parsed ? 'posted' : 'policy-refused';
        const key = heldOut ? `${name} ${why}` : `${name} ${person.id} ${why}`;
        debugCounts.set(key, (debugCounts.get(key) ?? 0) + 1);
        if (process.env.PROOF_DEBUG === 'text' && !heldOut && why === process.env.PROOF_WHY) console.error(person.id, message.body);
      }
      if (proven.parsed) {
        booked = { by: checking ? 'checking' : 'proof', amt: proven.parsed.amountFils, cur: proven.parsed.currency,
          dir: proven.parsed.type === 'income' ? 'credit' : 'debit' };
      }
      if (proven.settlement?.state === 'pending' && proven.settleable) pending = proven.settlement.waiting;
    }
    session.note({ source: message.body, sender: sender || null, observedAt: message.at, label,
      ...(reading ? { reading } : {}), ...(strong ? { strong: true } : {}), ...(settleable ? {} : { settleable: false }),
      ...(checking ? { checking: true } : {}), ...(declines ? { declines } : {}) });
    const { resolved, contradicted } = await session.finish();
    if (process.env.CK_DEBUG && person.id.includes("checking")) console.error(name, checkFirst, JSON.stringify({ checking, declines, contradicted, ck: inductionRuntime.activeTemplateInduction()?.senders.map((x) => x.ck) }));
    const row = { message, truth, booked: booked && !booked.nonTx ? { ...booked, at: message.at } : null, nonTx: !!booked?.nonTx, pending };
    out.push(row);
    // Auto-confirm later: a Review item whose settlement this message proved.
    for (const proof of resolved ?? []) {
      const earlier = out.find((o) => o.message.at === proof.at && o.pending && (!o.booked || o.booked.by === 'checking'));
      if (!earlier) continue;
      // A "Checking" entry the proof confirms keeps its row and its time; a
      // Review item is added now.
      if (earlier.booked) {
        if (!earlier.booked.confirmedAt && !earlier.booked.removedAt) earlier.booked.confirmedAt = message.at;
        continue;
      }
      earlier.booked = { by: 'later', amt: Number(proof.amountMinor), cur: proof.currency, dir: proof.direction, at: message.at };
    }
    // A decline of the same money from the same sender removes the "Checking" entry, and says so.
    // A balance that continues from before a proof-added row removes it too.
    for (const decline of contradicted ?? []) {
      const earlier = out.find((o) => o.message.at === decline.at && ['checking', 'proof', 'later'].includes(o.booked?.by) &&
        !o.booked.removedAt && !(o.booked.by === 'checking' && o.booked.confirmedAt));
      if (earlier) earlier.booked.removedAt = message.at;
    }
  }
  inductionRuntime.setTemplateInductionPersister(null);
  // The import planner's cross-channel duplicate guard (dedupe.ts
  // CROSS_CHANNEL_EVENT_MS): a proof-added row with the same money and side
  // as a row already added from another channel within two minutes is the
  // same event, and is not added again.
  // A "Checking" entry the other channel's added row describes is that row:
  // one entry, now confirmed by the second channel.
  for (const row of out) {
    if (!row.booked || !['proof', 'later', 'checking'].includes(row.booked.by)) continue;
    const twin = out.find((o) => o !== row && o.booked && o.booked.amt === row.booked.amt && o.booked.cur === row.booked.cur &&
      o.booked.dir === row.booked.dir && Math.abs(o.message.at - row.message.at) <= 120_000 &&
      (o.message.channel ?? 'sms') !== (row.message.channel ?? 'sms') && (o.booked.by === 'rules' || o.message.at < row.message.at));
    if (!twin) continue;
    if (twin.booked.by === 'checking' && row.booked.by !== 'checking' && !twin.booked.removedAt) {
      twin.booked.confirmedAt ??= row.message.at;
    }
    row.booked = null;
    row.deduped = true;
  }
  return out;
}

/* ── people from labelled rows ───────────────────────────────────────── */

const unit = (id, salt) => Number.parseInt(createHash('sha256').update(`${salt}:${id}`).digest('hex').slice(0, 8), 16) / 0xffffffff;
/** Exponential gap, 20-hour mean, between 20 minutes and 4 days. */
const gap = (id, salt) => Math.min(4 * DAY, Math.max(20 * 60_000, -Math.log(1 - Math.min(unit(id, salt), 0.999)) * 20 * 3600e3));

/** Rewrite the figures at `edits` (spans) in the original's own spelling. */
function rewrite(body, ledger, edits) {
  const exp = currencyMinorUnits(ledger);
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
  let out = body;
  for (const edit of [...edits].sort((a, b) => b.span.start - a.span.start)) {
    out = out.slice(0, edit.span.start) + restyle(out.slice(edit.span.start, edit.span.end), edit.minor) + out.slice(edit.span.end);
  }
  return out;
}

/** The single-span money observations of a row's text in its ledger currency. */
const figures = (body, ledger) => extractUniversalMoney(body).observations
  .filter((o) => o.field.value && o.field.spans?.length === 1 && o.field.value.currency === ledger);

/**
 * A labelled row as one account's three alerts: an earlier one, the row (at
 * the evaluation clock, so its own date checks match run.cjs), and a later
 * one. Amounts of the context alerts vary; the balance is recomputed.
 */
function rowTimeline(row) {
  const e = row.expect;
  const at = OBSERVED_AT;
  const base = { body: row.body, sender: row.sender ?? '', channel: row.channel };
  const before = at - gap(row.id, 'before');
  const after = at + gap(row.id, 'after');
  const figs = figures(row.body, row.ledger);
  if (e.tx) {
    const truth = (event, amt) => ({ event, tx: true, kind: e.kind, amt, cur: e.cur ?? row.ledger, dir: e.dir });
    const measured = { ...base, at, truth: { ...truth(row.id, e.amt), measured: true } };
    const amountObs = e.amt !== undefined ? figs.find((o) => Math.abs(Number(o.field.value.minorUnits)) === e.amt) : null;
    // The labelled balance, or (unlabelled) the one figure the parser itself
    // reads as the balance: the bank prints it on every alert of the layout.
    const parserBalances = figs.filter((o) => o !== amountObs && o.role === 'balance');
    const balanceObs = !amountObs ? null : e.bal !== undefined
      ? figs.find((o) => o !== amountObs && Math.abs(Number(o.field.value.minorUnits)) === e.bal)
      : parserBalances.length === 1 ? parserBalances[0] : null;
    const bal = balanceObs ? Math.abs(Number(balanceObs.field.value.minorUnits)) : null;
    if (!amountObs || !e.dir || e.cur !== row.ledger) return [measured];
    const r = Number.parseInt(createHash('sha256').update(row.id).digest('hex').slice(0, 8), 16);
    const earlierAmt = Math.max(1, Math.round(e.amt * (0.4 + ((r >> 8) % 13) / 10)));
    const priorAmt = Math.max(1, Math.round(e.amt * (0.4 + (r % 13) / 10)));
    const nextAmt = Math.max(1, Math.round(e.amt * (0.4 + ((r >> 4) % 13) / 10)));
    const sign = e.dir === 'credit' ? 1 : -1;
    // The earlier alerts' balances are the row's balance before the row (and
    // the alert before it) moved it: the account has a history, as in use.
    const priorBal = balanceObs ? bal - sign * e.amt : null;
    const earlierBal = balanceObs ? priorBal - sign * priorAmt : null;
    const nextBal = balanceObs ? bal + sign * nextAmt : null;
    if (balanceObs && (priorBal <= 0 || earlierBal <= 0 || nextBal <= 0)) return [measured];
    const variant = (amt, bal) => rewrite(row.body, row.ledger, [{ span: amountObs.field.spans[0], minor: amt },
      ...(balanceObs ? [{ span: balanceObs.field.spans[0], minor: bal }] : [])]);
    return [
      { ...base, body: variant(earlierAmt, earlierBal), at: before - gap(row.id, 'earlier'), truth: truth(`${row.id}-earlier`, earlierAmt) },
      { ...base, body: variant(priorAmt, priorBal), at: before, truth: truth(`${row.id}-before`, priorAmt) },
      measured,
      { ...base, body: variant(nextAmt, nextBal), at: after, truth: truth(`${row.id}-after`, nextAmt) },
    ];
  }
  // A non-transaction: an earlier alert whose balance it leaves unchanged.
  // A card repayment's money does leave: there the earlier balance closes.
  const measured = { ...base, at, truth: { event: row.id, tx: false, kind: e.kind, measured: true } };
  if (figs.length !== 2) return [measured];
  const [first, second] = figs;
  const a = Math.abs(Number(first.field.value.minorUnits));
  const b = Math.abs(Number(second.field.value.minorUnits));
  const repayment = e.kind === 'card-payment';
  const prior = repayment ? b + a : b;
  const body = rewrite(row.body, row.ledger, [{ span: first.field.spans[0], minor: Math.max(1, Math.round(a * 0.7)) },
    { span: second.field.spans[0], minor: prior }]);
  return [{ ...base, body, at: before, truth: { event: `${row.id}-before`, tx: false, kind: 'context' } }, measured];
}

/** Rows of one market on one phone: one person per market. */
function rowPeople(rows) {
  const byMarket = new Map();
  for (const row of rows) {
    if (!byMarket.has(row.market)) byMarket.set(row.market, { id: `rows:${row.market}`, market: row.market, ledger: row.ledger, messages: [] });
    const person = byMarket.get(row.market);
    // A market's rows may name different ledgers; one person per (market, ledger).
    const key = person.ledger === row.ledger ? person : (byMarket.get(`${row.market}:${row.ledger}`) ??
      byMarket.set(`${row.market}:${row.ledger}`, { id: `rows:${row.market}:${row.ledger}`, market: row.market, ledger: row.ledger, messages: [] })
        .get(`${row.market}:${row.ledger}`));
    // Each row's timeline is its own account: a distinct sender key keeps
    // rows of one bank from closing each other's balances.
    const offset = (key.rows = (key.rows ?? 0) + 1) * 20 * DAY;
    for (const m of rowTimeline(row)) key.messages.push({ ...m, at: m.at + offset });
  }
  return [...byMarket.values()];
}

/* ── tally ───────────────────────────────────────────────────────────── */

function tally(results, { measuredOnly }) {
  const t = { events: 0, instantRules: 0, instant: 0, within24h: 0, later: 0, laterBeyond: 0, missed: 0,
    byWay: { rules: 0, induced: 0, learned: 0, proof: 0, later: 0, checking: 0 }, wrong: 0, junk: 0, double: 0, doubleNew: 0, deduped: 0,
    wrongIds: [], junkIds: [],
    // Add first, check after: every "Checking" entry (all messages, not only the labelled rows).
    check: { added: 0, confirmed24h: 0, confirmedLater: 0, removed: 0, open: 0, wrong: 0, wrongRemoved: 0, wrongOpen: 0,
      rightRemoved: 0, wrongHours: [], wrongIds: [] },
    instantOrChecking: 0, confirmed24h: 0, removedProof: { wrong: 0, right: 0, hours: [] } };
  for (const out of results) {
    const byEvent = new Map();
    for (const o of out) {
      if (o.deduped) t.deduped += 1;
      const e = o.truth.event;
      if (!byEvent.has(e)) byEvent.set(e, []);
      byEvent.get(e).push(o);
    }
    for (const [event, rows] of byEvent) {
      const truth = rows[0].truth;
      for (const o of rows) {
        const b = o.booked;
        if (b?.removedAt && b.by !== 'checking') {
          // A proof-added row a later balance contradicted: shown, then removed.
          t.removedProof[correct(b, truth) ? 'right' : 'wrong'] += 1;
          if (!correct(b, truth)) t.removedProof.hours.push((b.removedAt - b.at) / 3600e3);
        }
        if (!b || b.by !== 'checking') continue;
        const c = t.check;
        c.added += 1;
        const right = correct(b, truth);
        if (b.removedAt) c.removed += 1;
        else if (b.confirmedAt) { if (b.confirmedAt - b.at <= DAY) c.confirmed24h += 1; else c.confirmedLater += 1; }
        else c.open += 1;
        if (!right) {
          c.wrong += 1;
          if (b.removedAt) { c.wrongRemoved += 1; c.wrongHours.push((b.removedAt - b.at) / 3600e3); }
          else { c.wrongOpen += 1; c.wrongIds.push(`${event}:${truth.tx ? 'wrong-money' : `junk(${truth.kind})`}${b.confirmedAt ? ':confirmed' : ''}`); }
        } else if (b.removedAt) c.rightRemoved += 1;
      }
      // A "Checking" entry the person sees until it is removed; the money
      // counts are of what stays (removed entries are corrected, not junk).
      const books = rows.filter((o) => o.booked && !o.booked.removedAt);
      const proven = books.filter((o) => o.booked.by !== 'checking' || o.booked.confirmedAt);
      if (!truth.tx) {
        const kept = books.filter((o) => o.booked.by !== 'checking');
        if (kept.length) { t.junk += kept.length; t.junkIds.push(`${event}:${kept[0].booked.by}`); }
        continue;
      }
      if (books.length > 1) {
        t.double += books.length - 1;
        if (books.some((o) => ['proof', 'later', 'checking'].includes(o.booked.by))) {
          t.doubleNew += books.length - 1;
          t.junkIds.push(`double:${event}:${books.map((o) => `${o.booked.by}@${o.message.channel ?? 'sms'}`).join('+')}`);
        }
      }
      for (const o of books) {
        if (o.booked.by === 'checking') continue;
        if (!correct(o.booked, truth)) { t.wrong += 1; t.wrongIds.push(`${event}:${o.booked.by}:${o.booked.amt}/${o.booked.dir}`); }
      }
      if (measuredOnly && !truth.measured) continue;
      t.events += 1;
      const arrival = Math.min(...rows.map((o) => o.message.at));
      if (books.some((o) => o.booked.at <= arrival)) t.instantOrChecking += 1;
      if (books.some((o) => (o.booked.by === 'checking' ? o.booked.confirmedAt ?? Infinity : o.booked.at) - arrival <= DAY)) t.confirmed24h += 1;
      const first = proven.map((o) => ({ ...o, booked: { ...o.booked, at: o.booked.by === 'checking' ? o.booked.confirmedAt : o.booked.at } }))
        .sort((a, b) => a.booked.at - b.booked.at)[0];
      if (!first) { t.missed += 1; continue; }
      const arrived = Math.min(...rows.map((o) => o.message.at));
      const delay = first.booked.at - arrived;
      t.byWay[first.booked.by] = (t.byWay[first.booked.by] ?? 0) + 1;
      if (first.booked.by === 'rules') t.instantRules += 1;
      if (delay <= 0) { t.instant += 1; t.within24h += 1; }
      else if (delay <= DAY) { t.later += 1; t.within24h += 1; }
      else { t.laterBeyond += 1; t.missed += 1; }
    }
  }
  return t;
}

const pct = (a, b) => (b ? `${(100 * a / b).toFixed(1)}%` : '–');

async function main() {
  const groups = {};
  if (heldOut) groups[FOLDER] = { people: rowPeople(loadSamples(FOLDER)), measuredOnly: true };
  else {
    const synthetic = buildHistories({ seed: 7 });
    groups['dev rows'] = { people: rowPeople([...loadSamples(), ...loadPublicReal()]), measuredOnly: true };
    groups['synthetic languages'] = { people: synthetic.filter((h) => !h.adversarial), measuredOnly: false };
    groups['synthetic adversarial'] = { people: synthetic.filter((h) => h.adversarial), measuredOnly: false };
  }
  groups.adversarial = { people: adversarialPeople(), measuredOnly: false };
  if (flag('--adversarial-only')) for (const key of Object.keys(groups)) if (key !== 'adversarial') delete groups[key];
  const report = { set: FOLDER ?? 'dev', addFirstCheckAfter: policy.ADD_FIRST_CHECK_AFTER, paths: {} };
  const hours = (list) => (list.length ? { median: +[...list].sort((a, b) => a - b)[Math.floor(list.length / 2)].toFixed(1), max: +Math.max(...list).toFixed(1) } : null);
  for (const name of PATHS) {
    report.paths[name] = {};
    for (const [group, { people, measuredOnly }] of Object.entries(groups)) {
      const runs = { rules: [], proofs: [], checking: [] };
      for (const person of people) {
        runs.rules.push(await replay(person, name, { proofs: false }));
        runs.proofs.push(await replay(person, name));
        runs.checking.push(await replay(person, name, { checkFirst: true }));
        if (flag('--trace') && group === 'adversarial') {
          for (const o of runs.checking.at(-1)) {
            const b = o.booked;
            console.log(`${name} ${person.id} ${o.truth.event} ${o.truth.tx ? `${o.truth.dir} ${o.truth.amt}` : `not-tx(${o.truth.kind})`} ` +
              `${o.message.channel ?? 'sms'} → ${o.folded ? 'folded' : o.deduped ? 'deduped' : b ? `${b.by} ${b.dir} ${b.amt}${b.confirmedAt ? ' confirmed' : ''}${b.removedAt ? ' REMOVED' : ''}` : o.pending ? `review (pending ${o.pending})` : 'review/none'} | ${o.message.body.slice(0, 70)}`);
          }
        }
      }
      const base = tally(runs.rules, { measuredOnly });
      const t = tally(runs.proofs, { measuredOnly });
      const c = tally(runs.checking, { measuredOnly });
      const hide = heldOut && group !== 'adversarial';
      report.paths[name][group] = { people: people.length, messages: people.reduce((sum, p) => sum + p.messages.length, 0),
        events: t.events,
        baseline: { instant: base.instant, within24h: base.within24h, wrong: base.wrong, junk: base.junk, double: base.double },
        instant: t.instant, within24h: t.within24h, later: t.later, laterBeyond: t.laterBeyond, byWay: t.byWay,
        wrong: t.wrong, junk: t.junk, double: t.double, doubleNew: t.doubleNew, deduped: t.deduped,
        removedProof: { wrong: t.removedProof.wrong, right: t.removedProof.right, hours: hours(t.removedProof.hours) },
        ...(hide ? {} : { wrongIds: t.wrongIds.slice(0, 12), junkIds: t.junkIds.slice(0, 12) }),
        checkFirst: { ...c.check, confirmed24hRows: c.check.confirmed24h, instant: c.instantOrChecking, confirmed24h: c.confirmed24h,
          otherWrong: c.wrong, otherJunk: c.junk, doubleNew: c.doubleNew,
          wrongKinds: c.check.wrongIds.reduce((m, id) => { const k = id.split(':').slice(1).join(':'); m[k] = (m[k] ?? 0) + 1; return m; }, {}),
          wrongHours: hours(c.check.wrongHours), wrongIds: hide ? undefined : c.check.wrongIds.slice(0, 12),
          junkIds: hide ? undefined : c.junkIds.slice(0, 12) },
      };
    }
  }
  if (process.env.PROOF_DEBUG) for (const [k, v] of [...debugCounts].sort()) console.error(v, k);
  if (flag('--json')) process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  else {
    console.log(`proof engine, no taps, set: ${report.set}`);
    for (const name of PATHS) {
      for (const [group, g] of Object.entries(report.paths[name])) {
        if (!g.people) continue;
        console.log(`\n== ${name} / ${group}: ${g.people} people, ${g.messages} messages, ${g.events} transactions counted ==`);
        console.log(`  rules + induction:     instant ${pct(g.baseline.instant, g.events)}, within 24h ${pct(g.baseline.within24h, g.events)}`);
        console.log(`  + proofs:              instant ${pct(g.instant, g.events)} (${g.instant}), within 24h ${pct(g.within24h, g.events)} (${g.within24h}); ` +
          `later >24h ${g.laterBeyond}`);
        console.log(`    first added by: ${Object.entries(g.byWay).filter(([k]) => k !== 'checking').map(([k, v]) => `${k} ${v}`).join(', ')}`);
        console.log(`    WRONG ${g.wrong} (before ${g.baseline.wrong}); junk ${g.junk} (before ${g.baseline.junk}); double ${g.double} ` +
          `(before ${g.baseline.double}, involving a proof ${g.doubleNew}); cross-channel twins folded ${g.deduped}`);
        if (g.removedProof.wrong || g.removedProof.right) console.log(`    proof rows a later balance removed: wrong ${g.removedProof.wrong}` +
          `${g.removedProof.hours ? ` (median ${g.removedProof.hours.median}h, max ${g.removedProof.hours.max}h on screen)` : ''}, right ${g.removedProof.right}`);
        if (g.wrongIds?.length) console.log(`    wrong: ${g.wrongIds.join(' ')}`);
        if (g.junkIds?.length) console.log(`    junk: ${g.junkIds.join(' ')}`);
        const k = g.checkFirst;
        console.log(`  + add first, check after: on screen at once ${pct(k.instant, g.events)} (${k.instant}), confirmed within 24h ${pct(k.confirmed24h, g.events)} (${k.confirmed24h})`);
        console.log(`    "Checking" entries ${k.added}: confirmed ≤24h ${k.confirmed24hRows}, confirmed later ${k.confirmedLater}, ` +
          `removed by a decline ${k.removed}, still checking ${k.open}`);
        console.log(`    wrong "Checking" entries ${k.wrong}: corrected ${k.wrongRemoved}${k.wrongHours ? ` (median ${k.wrongHours.median}h, max ${k.wrongHours.max}h on screen)` : ''}, ` +
          `never corrected ${k.wrongOpen}; right entries wrongly removed ${k.rightRemoved}; double counts ${k.doubleNew}`);
        if (k.wrong) console.log(`    never corrected by kind: ${JSON.stringify(k.wrongKinds)}`);
        if (k.wrongIds?.length) console.log(`    never corrected: ${k.wrongIds.join(' ')}`);
      }
    }
  }
  if (flag('--gate')) {
    const problems = [];
    for (const name of PATHS) for (const [group, g] of Object.entries(report.paths[name])) {
      if (g.wrong > g.baseline.wrong) problems.push(`${name}/${group}: ${g.wrong - g.baseline.wrong} automatic rows with wrong money from a proof`);
      if (g.junk > g.baseline.junk) problems.push(`${name}/${group}: ${g.junk - g.baseline.junk} junk rows added by a proof`);
      if (g.doubleNew) problems.push(`${name}/${group}: ${g.doubleNew} double bookings involving a proof`);
      if (g.within24h < g.baseline.within24h) problems.push(`${name}/${group}: proofs lost automatic rows`);
      if (g.checkFirst.doubleNew) problems.push(`${name}/${group}: ${g.checkFirst.doubleNew} double counts with "Checking" entries`);
      // Adversarial people: no wrong "Checking" entry may stay on screen.
      if (group === 'adversarial' && g.checkFirst.wrongOpen) {
        problems.push(`${name}/${group}: ${g.checkFirst.wrongOpen} wrong "Checking" entries never corrected`);
      }
    }
    for (const p of problems) console.error(`✗ ${p}`);
    if (!problems.length) console.error('✓ proof gate holds');
    process.exitCode = problems.length ? 1 : 0;
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
