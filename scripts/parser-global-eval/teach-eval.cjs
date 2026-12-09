#!/usr/bin/env node
/**
 * "Learn a bank once" simulation, with no model: for every labelled
 * transaction the rule parser does NOT auto-add, pretend the person teaches
 * it through the shipping personal-format flow (Import bank activity → Teach
 * a bank format), then check whether the NEXT alert from that bank in the
 * same layout is read correctly.
 *
 *   teach     buildPrivateTeachingInput + createPrivateAlertFormat on the sample
 *             (the person picks the labelled amount and direction, and the
 *             merchant when it appears verbatim)
 *   confirm   validatePrivateAlertFormat on a second variant (amount changed)
 *   read      matchPrivateAlertFormat on a third variant (amount changed again)
 *   isolate   the same format must not match any non-transaction sample
 *
 * Variants change only the principal's leading digit, so this measures
 * layout learning, not unseen wording. It exercises src/lib/private-alert-*
 * exactly as compiled for the app; nothing is persisted.
 *
 *   bash scripts/test/build.sh && node scripts/parser-global-eval/teach-eval.cjs
 */
'use strict';

const path = require('node:path');
const { loadSamples, loadPublicReal, evaluate } = require('./run.cjs');

const BUILD = process.env.WAFRA_TEST_BUILD_DIR || path.join(__dirname, '..', 'test', 'build');
const req = (name) => require(path.join(BUILD, name));
const { privateTeachingChoices, buildPrivateTeachingInput } = req('private-alert-teaching');
const { createPrivateAlertFormat, validatePrivateAlertFormat, matchPrivateAlertFormat } = req('private-alert-formats');
const { extractUniversalMoney } = req('universal-money');
const { OBSERVED_AT } = require('../universal-launch-eval/evaluate.cjs');

const KEY = new Uint8Array(32).map((_, i) => (i * 37 + 11) & 255);
const bump = (d) => String((Number(d) % 9) + 1);

/** Changes the principal's first digit in the text; returns the new body and expected minor units. */
function variant(body, amt, times) {
  const money = extractUniversalMoney(body);
  const obs = money.observations.find((o) => o.field.value && Number(o.field.value.minorUnits) === amt);
  const span = obs?.field.spans?.[0];
  if (!span) return null;
  const text = body.slice(span.start, span.end);
  const at = text.search(/[1-9]/);
  if (at < 0) return null;
  let digit = text[at];
  for (let i = 0; i < times; i += 1) digit = bump(digit);
  const s = String(amt);
  return {
    body: body.slice(0, span.start) + text.slice(0, at) + digit + text.slice(at + 1) + body.slice(span.end),
    amt: Number(digit + s.slice(1)),
  };
}

function main() {
  const rows = [...loadSamples(), ...loadPublicReal()];
  const rules = new Map(evaluate(rows).filter((r) => r.path === 'android-sms').map((r) => [r.id, r]));
  const negatives = rows.filter((r) => !r.expect.tx);
  const out = { candidates: 0, teachable: 0, confirmed: 0, readCorrect: 0, readWrong: 0, isolationBreaks: 0, refused: {} };
  const perMarket = {};
  for (const row of rows) {
    const e = row.expect;
    if (!e.tx || rules.get(row.id)?.outcome === 'auto' || e.amt === undefined || !e.dir) continue;
    out.candidates += 1;
    const m = (perMarket[row.market] ??= { n: 0, learned: 0 });
    m.n += 1;
    const refuse = (why) => { out.refused[why] = (out.refused[why] ?? 0) + 1; };
    const choices = privateTeachingChoices(row.body, row.market, row.sender);
    const choice = choices.money.find((c) => c.selectable && c.money && Number(c.money.minorUnits) === e.amt && c.money.currency === e.cur);
    if (!choice) { refuse('amount-not-offered'); continue; }
    const merchant = e.merchant && row.body.includes(e.merchant) ? e.merchant : '';
    const built = buildPrivateTeachingInput({ source: row.body, sender: row.sender ?? '', choiceId: choice.id,
      direction: e.dir, merchant, date: '', country: row.market, now: OBSERVED_AT });
    if (!built.ok) { refuse(`teach:${built.reason}`); continue; }
    const learned = createPrivateAlertFormat(built.input, KEY);
    if (!learned.ok) { refuse(`learn:${learned.reason}`); continue; }
    out.teachable += 1;
    const second = variant(row.body, e.amt, 1);
    const third = variant(row.body, e.amt, 2);
    if (!second || !third) { refuse('no-variant'); continue; }
    const opts = { now: OBSERVED_AT, country: row.market };
    const valid = validatePrivateAlertFormat(learned.template, second.body, row.sender ?? '', KEY, opts);
    if (!valid.ok) { refuse(`confirm:${valid.reason}`); continue; }
    out.confirmed += 1;
    const store = { version: 1, templates: [valid.template] };
    const hit = matchPrivateAlertFormat(third.body, row.sender ?? '', store, KEY, opts);
    if (hit.kind === 'prefill' && Number(hit.fields.amountMinor) === third.amt && hit.fields.direction === e.dir) {
      out.readCorrect += 1; m.learned += 1;
    } else if (hit.kind === 'prefill') out.readWrong += 1;
    else refuse('read:no-match');
    for (const neg of negatives) {
      if (matchPrivateAlertFormat(neg.body, neg.sender ?? '', store, KEY, { now: OBSERVED_AT, country: neg.market }).kind !== 'none') out.isolationBreaks += 1;
    }
  }
  console.log(`rule misses with labelled amount+direction: ${out.candidates}`);
  console.log(`teachable on first alert: ${out.teachable}; confirmed by a second alert: ${out.confirmed}; third alert read correctly: ${out.readCorrect}, wrongly: ${out.readWrong}`);
  console.log(`non-transaction samples matched by a learned format: ${out.isolationBreaks}`);
  console.log(`refusals: ${JSON.stringify(out.refused)}`);
  console.log('per market (learned/missed): ' + Object.keys(perMarket).sort().map((k) => `${k} ${perMarket[k].learned}/${perMarket[k].n}`).join(', '));
}

main();
