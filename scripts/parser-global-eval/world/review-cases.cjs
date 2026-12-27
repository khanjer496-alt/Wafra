#!/usr/bin/env node
/**
 * The traps an independent review set for the worldwide reader in December 2026: refusals in everyday words, payments still to
 * come, account digits beside an amount, fake bank links, a second sentence about something else, people named like shops…
 *
 *   review/NN-name.txt   one message per line:  sign|country|ledger|push or sms|app or sender|amount CUR|shop|[title] text
 *
 *     sign    -  money left, + money came in, 0 nothing may be added by itself
 *     amount  empty when the case is not about it; "45.60 USD" when it is not the ledger's own money
 *     shop    part of the name to expect; "@2026-10-10" the day to expect; "#1234" the own card to expect, "#" none
 *     \n      a new line inside the message
 *
 * Every name, number, link and amount is invented. Never open a link in 43 and 44: they imitate the ones in fake bank texts.
 * 20-authorised-then-booked.txt holds pairs and is read by its own test.
 *
 *   bash scripts/test/build.sh
 *   node --js-regexp-modifiers scripts/parser-global-eval/world/review-cases.cjs              # every file (some minutes)
 *   node --js-regexp-modifiers scripts/parser-global-eval/world/review-cases.cjs 03 31        # these files
 *   node --js-regexp-modifiers scripts/parser-global-eval/world/review-cases.cjs --failures   # and each row that is not right
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { evaluate, told } = require('./run.cjs');

const BUILD = process.env.WAFRA_TEST_BUILD_DIR || path.resolve(__dirname, '../../test/build');
const { currencyMinorUnits } = require(path.join(BUILD, 'currency-metadata.js'));
const { financeAppSender } = require(path.join(BUILD, 'finance-app-identity.js'));
const { setActiveCountry } = require(path.join(BUILD, 'country.js'));
const DIR = path.join(__dirname, 'review');
const TODAY = '2026-10-12';
const PAIRS = '20-authorised-then-booked.txt';
/** Added although nothing was paid, or with a wrong figure: known, and why it is left. */
const ACCEPTED = [
  // An iPhone's message history does not say who sent a text, so a private number's word is taken for the bank's.
  { phone: 'iphone', file: '08-tally-scam-chat', text: 'CBN GRANT' },
  { phone: 'iphone', file: '14-private-numbers' },
  // A US bank may write from a number of eleven digits.
  { phone: 'android', file: '14-private-numbers', text: '+1888' },
  { phone: 'live', file: '14-private-numbers', text: '+1888' },
  // Nothing in the message says that "Statement" is no shop, or that "Autogiro 3" is no payee.
  { phone: 'android', file: '40-status-word-in-shop-name', text: 'at Tesco Statement' },
  { phone: 'live', file: '40-status-word-in-shop-name', text: 'at Tesco Statement' },
  { phone: 'android', file: '42-brand-digit-before-amount', text: 'Autogiro 3 299 kr' },
  { phone: 'live', file: '42-brand-digit-before-amount', text: 'Autogiro 3 299 kr' },
];

const plain = (text) => String(text ?? '').normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();

const files = (numbers = []) => fs.readdirSync(DIR).filter((name) => name.endsWith('.txt') && name !== PAIRS
  && (!numbers.length || numbers.includes(name.split('-')[0]))).sort();

/** An iPhone hands over the notices of the apps the person chose as their bank's: a newspaper, a shop or a chat is not among them. */
const isBankApp = (app, market) => {
  setActiveCountry(market);
  try { return financeAppSender(app) !== null; } finally { setActiveCountry(null); }
};

function loadCases(numbers) {
  const rows = [];
  for (const name of files(numbers)) {
    for (const line of fs.readFileSync(path.join(DIR, name), 'utf8').split('\n')) {
      if (!line.trim() || line.startsWith('#')) continue;
      const [sign, market, ledger, channel, who, amount, shop, ...rest] = line.split('|');
      let body = rest.join('|').replace(/\\n/g, '\n');
      const title = channel === 'push' ? /^\[([^\]]+)\]\s*/.exec(body) : null;
      if (title) body = body.slice(title[0].length);
      rows.push({ id: `review-${rows.length}`, file: name.replace(/\.txt$/, ''), market, ledger, channel, body, sign, amount, shop, expect: { tx: false },
        ...(channel === 'push' ? { app: who, sender: '', title: title ? title[1] : '', ...(isBankApp(who, market) ? {} : { phones: ['android'] }) } : { sender: who }) });
    }
  }
  return rows;
}

/** What one phone did with a row: right, converted (at a rate, so the figure is not compared), asks, silent, or what is wrong. */
function judge({ row, kind, got }) {
  const added = kind === 'auto';
  if (row.sign === '0') return added && !got.statement ? 'ADDED' : 'right';
  if (!added) return kind === 'dropped' ? 'silent' : 'asks';
  if (got.dir !== (row.sign === '+' ? 'credit' : 'debit')) return 'WRONG SIDE';
  const [figure, unit] = (row.amount || '').split(' ');
  const currency = unit || row.ledger;
  if (figure) {
    if (currency !== row.ledger && got.currency === row.ledger) return 'converted';
    if (got.amount !== Math.round(Number(figure) * 10 ** (currencyMinorUnits(currency) ?? 2))) return 'WRONG AMOUNT';
  }
  if (row.shop.startsWith('@')) return (got.date || TODAY) === row.shop.slice(1) ? 'right' : 'other day';
  if (row.shop.startsWith('#')) return (got.card ?? '') === row.shop.slice(1) ? 'right' : got.card ? 'WRONG CARD' : 'no card';
  return !row.shop || plain(got.merchant).includes(plain(row.shop)) ? 'right' : 'other name';
}

const isAccepted = ({ row, phone }) => ACCEPTED.some((known) => known.phone === phone && known.file === row.file
  && (!known.text || `${row.sender ?? ''} ${row.body}`.includes(known.text)));
/** Money booked that never moved, or with a wrong side, figure or card: what must not happen. */
const isWrong = (result) => /^[A-Z]{2}/.test(result.outcome) && !isAccepted(result);

const evaluateCases = async (rows) => (await evaluate(rows)).map((result) => ({ ...result, outcome: judge(result) }));
const count = (results) => {
  const out = {};
  for (const { phone, outcome } of results) out[`${phone} ${outcome}`] = (out[`${phone} ${outcome}`] ?? 0) + 1;
  return out;
};
const describe = ({ row, phone, kind, got, outcome }) => `${outcome} on ${phone}: ${row.file} ${row.market} [${row.app ?? row.sender}] ${row.title ? `[${row.title}] ` : ''}`
  + `${row.body.replace(/\n/g, ' / ')} -> ${told({ kind, got })}`;

module.exports = { loadCases, evaluateCases, count, isWrong, describe, PAIRS: path.join(DIR, PAIRS) };

if (require.main === module) (async () => {
  const args = process.argv.slice(2);
  const failures = args.includes('--failures');
  let wrong = 0;
  for (const name of files(args.filter((arg) => !arg.startsWith('--')))) {
    const results = await evaluateCases(loadCases([name.split('-')[0]]));
    console.log(name.replace(/\.txt$/, ''), JSON.stringify(count(results)));
    for (const result of results) {
      if (isWrong(result)) wrong += 1;
      if (failures ? !['right', 'converted'].includes(result.outcome) : isWrong(result)) console.log(`   ${describe(result)}`);
    }
  }
  console.log(wrong ? `${wrong} wrong` : 'nothing wrong beyond the accepted rows');
  process.exitCode = wrong ? 1 : 0;
})();
