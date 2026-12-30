'use strict';
// An answer in Review teaches the wording of its message (src/lib/confirmed-layout.ts), and the next message in the same words
// is added by itself. An answer that is taken back takes its lesson back too: when the row it made is deleted or undone, or its
// amount or its side is corrected. A new name or category says nothing against the lesson.
//
// The shipping reducer with a layout the real reader learned. Invented messages. Requires `bash scripts/test/build.sh`.
process.env.TZ = 'Asia/Dubai';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { loadStore } = require('../../perf/load-store.cjs');

const { reducer, build } = loadStore();
const { createPrivateAlertFormatRuntime } = build('private-alert-format-runtime');
const { emptyPrivateAlertFormatStore } = build('private-alert-formats');
const { createLaunchAlertSession } = build('launch-alert-parser');
const { canonicalCaptureSourceKey } = build('capture-source-identity');

const NOW = Date.now();
const GBP = { schemaVersion: 2, currency: 'GBP', exponent: 2 };

let secret = null;
const runtime = createPrivateAlertFormatRuntime({ isNative: () => true, readSecret: async () => secret, writeSecret: async (value) => { secret = value; },
  removeSecret: async () => { secret = null; }, randomBytes: async () => new Uint8Array(32).map((_, i) => (i * 41 + 5) & 255) });
runtime.activate(emptyPrivateAlertFormatStore());

/** The wording of one bank's message, as an answer about it teaches it. */
const lesson = async (bank) => {
  build('country').setActiveCountry('GB'); build('markets').setLedgerCurrency('GBP', 2); build('markets').setActiveMarket('ZZ');
  const launch = createLaunchAlertSession({ overrides: {}, activeMarket: 'ZZ', pinnedCurrency: 'GBP', bestEffort: { enabled: true, country: 'GB' } });
  const text = `Card notice: 12.40 GBP; place Blue Door Books; acct *2211; left 340.10 GBP`;
  const draft = await runtime.draftLayout({ source: text, author: { kind: 'text', sender: bank }, view: () => launch.layoutView(text, bank, NOW) });
  assert.ok(draft, 'premise: this wording can be learned');
  return (store) => runtime.confirmLayout(store, draft, { money: { currency: 'GBP', minorUnits: '1240', exponent: 2 }, direction: 'debit', own: false, title: 'Blue Door Books' }, NOW);
};

/** Two answers, each with the row it made and the wording it taught. */
const answered = async () => {
  const first = await (await lesson('NORTHBANK'))(emptyPrivateAlertFormatStore());
  const second = await (await lesson('SOUTHBANK'))(first.store);
  const row = (id) => ({ id, source: 'sms', type: 'expense', amountFils: 1240, category: 'other', accountId: 'mine', title: 'Blue Door Books',
    date: '2026-10-12', ts: NOW, smsKey: canonicalCaptureSourceKey(`android_message_review_source_a${id}`, NOW) });
  let state = reducer({ hydrated: false, transactions: [], accounts: [] }, { type: 'hydrate', state: {
    onboarded: true, language: 'en', marketId: 'ZZ', country: 'GB', ledgerMoney: GBP, parserVersion: 999, recentRereadParserVersion: 999,
    accounts: [{ id: 'mine', name: 'North Bank', kind: 'bank', openingFils: 0, color: '#123456' }], transactions: [row('7'), row('8')], privateAlertFormats: second.store,
  } });
  for (const [id, layout] of [['7', first.layout], ['8', second.layout]]) state = reducer(state, { type: 'answerTaught', smsKey: row(id).smsKey, formatId: layout.id });
  const known = (next) => next.privateAlertFormats.templates.map((format) => format.id);
  assert.deepEqual(known(state).sort(), [first.layout.id, second.layout.id].sort(), 'premise: both are kept');
  return { state, known, first: first.layout.id, second: second.layout.id };
};

test('the row keeps the lesson its answer taught', async () => {
  const { state, first, second } = await answered();
  assert.deepEqual(['7', '8'].map((id) => state.transactions.find((row) => row.id === id).learnedFormatId), [first, second]);
  assert.equal(reducer(state, { type: 'answerTaught', smsKey: 'a99t1', formatId: first }), state, 'an answer without a row changes nothing');
});

for (const [how, action] of [
  ['its side is corrected', { type: 'editTransaction', id: '7', patch: { type: 'income', category: 'other' } }],
  ['its amount is corrected', { type: 'editTransaction', id: '7', patch: { amountFils: 12400 } }],
  ['it is deleted', { type: 'deleteTransaction', id: '7' }],
  ['it is undone with its import', { type: 'undoBatch', ids: ['7'] }],
]) test(`the lesson goes when ${how}, and the other one stays`, async () => {
  const { state, known, second } = await answered();
  const next = reducer(state, action);
  assert.deepEqual(known(next), [second]);
  assert.equal(next.transactions.find((row) => row.id === '7')?.learnedFormatId, undefined);
});

test('a new name, category or note says nothing against it', async () => {
  const { state, known } = await answered();
  const next = reducer(state, { type: 'editTransaction', id: '7', patch: { title: 'Birthday books', category: 'gifts' } });
  assert.equal(known(next).length, 2);
  assert.ok(next.transactions.find((row) => row.id === '7').learnedFormatId);
});

test('a row the reader added by itself keeps its own mark', async () => {
  const { state, first } = await answered();
  const auto = { ...state, transactions: state.transactions.map((row) => (row.id === '8' ? { ...row, learnedFormatId: undefined, bestEffort: { v: 1, format: 'world:purchase:debit', market: 'GB' } } : row)) };
  const next = reducer(auto, { type: 'answerTaught', smsKey: auto.transactions.find((row) => row.id === '8').smsKey, formatId: first });
  assert.equal(next, auto);
});

test('the store links every lesson to its row as soon as it is kept', () => {
  const store = fs.readFileSync(path.resolve(__dirname, '../../../src/lib/store.tsx'), 'utf8');
  const learn = store.slice(store.indexOf('const learnFromAnswer = useCallback'), store.indexOf('const confirmPossibleReview = useCallback'));
  assert.match(learn, /await keepLayout\([\s\S]*if \(layout\) await persist\(dispatch\(\{ type: 'answerTaught', smsKey: canonicalCaptureSourceKey\(item\.sourceKey, item\.observedAt\), formatId: layout\.id \}\)\)/);
});
