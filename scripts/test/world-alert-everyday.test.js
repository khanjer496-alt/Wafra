// The shortest things a bank app writes, in the words of some seventy languages, put together from small tables
// (fixtures/world-everyday/*.txt) instead of being listed one by one:
//
//   headings.txt       "Savings goal reached", "New card limit": over a sum, a card or a shop, none of them is a payment
//   not-paid.txt       a payment that is still to come, may come, was tried or waits for the reader
//   plain-notices.txt  "Card payment ¦ SHOP £12.40", "SHOP: −£12.40", "Refund ¦ £12.40, SHOP": added, with the right side,
//                      sum and shop
//   small-print.txt    what a bank prints in front of a payment or behind it changes nothing
//
// Each sentence is read by one phone, in turn Android and the iPhone that hands a notice over when it arrives, and each
// heading stands over one kind of line, in turn: together they cover every kind, and the test stays short.
// The sentences were written for this test. No native speaker has checked those of the rarer languages.
const fs = require('fs');
const path = require('path');
const { evaluate, told } = require('../parser-global-eval/world/run.cjs');

let pass = 0;
let fail = 0;
function ok(name, wrong) {
  if (wrong.length === 0) { pass += 1; console.log(`✓ ${name}`); }
  else { fail += 1; console.log(`✗ ${name} — ${wrong.length} differ\n  ${wrong.slice(0, 40).join('\n  ')}`); }
}

const SHOP = 'Blue Door Books';
const BRAND = 'Netflix';
const table = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', 'world-everyday', `${name}.txt`), 'utf8')
  .split('\n').filter((line) => line && !line.startsWith('# '));
const letters = (text) => String(text ?? '').normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
/** The digits of a sum without the zeros around them: "2 490 ₸" and 249000 minor units name the same one. */
const digits = (sum) => [...String(sum)].map((sign) => (/\p{Nd}/u.test(sign) ? sign : '')).join('').replace(/^0+|0+$/g, '');

let rows = 0;
/** "title ¦ text" from an app, read by one phone. */
const notice = (market, ledger, app, line, phone, more = {}) => {
  const at = line.indexOf(' ¦ ');
  rows += 1;
  return { id: `everyday-${rows}`, market, ledger, channel: 'push', app, sender: '', title: at < 0 ? '' : line.slice(0, at),
    body: (at < 0 ? line : line.slice(at + 3)).replace(/⏎/g, '\n'), phones: [phone], expect: { tx: false }, line, ...more };
};
const inTurn = (n) => (n % 2 ? 'live' : 'android');
const name = ({ row, phone }) => `${phone} ${row.market} ${row.line}`;
const isAdded = ({ kind, got }) => kind === 'auto' && !got.statement;

const UNDER = [(h, sum) => `${h} ¦ ${sum}`, (h, sum) => `${h} ¦ Visa •1234⏎${sum}`, (h, sum) => `${h}: ${sum}`, (h, sum) => `${h} ¦ ${sum} · Visa •1234`,
  (h, sum) => `${h} ¦ ${BRAND} ${sum}`, (h, sum) => `${h} ¦ ${SHOP}⏎${sum}`, (h, sum) => `${h}: ${BRAND} ${sum}`, (h, sum) => `${h} ¦ ${SHOP} ${sum} · Visa •1234`];

(async () => {
  let n = 0;
  const headings = table('headings').flatMap((line) => {
    const [market, ledger, app, sum, ...heads] = line.split('|');
    return heads.map((head) => { n += 1; return notice(market, ledger, app, UNDER[n % 8](head, sum), inTurn(n >> 3)); });
  });
  ok(`${headings.length} headings of a notice that tells of no payment: nothing is added`, (await evaluate(headings)).filter(isAdded).map((seen) => `${name(seen)} => ${told(seen)}`));

  const waiting = table('not-paid').flatMap((line) => {
    const [market, ledger, app, sum, ...sentences] = line.split('|');
    return sentences.map((text, at) => notice(market, ledger, app, text.replace(/@/g, SHOP).replace(/%/g, BRAND).replace(/¤/g, sum), inTurn(at)));
  });
  ok(`${waiting.length} payments that are to come, may come, were tried or wait: nothing is added`, (await evaluate(waiting)).filter(isAdded).map((seen) => `${name(seen)} => ${told(seen)}`));

  const plain = table('plain-notices').flatMap((line, language) => {
    const [, market, ledger, app, sum, card, bought, moved, refund, direct, subscription, , , , charged] = line.split('|');
    const out = (shop) => [`${card} ¦ ${shop} ${sum}`, `${card} ¦ ${shop}⏎${sum}`, `${shop} ¦ ${card} ${sum}`, `${shop} ¦ ${card}: ${sum}`, `${card} ¦ ${sum} · ${shop}`, `${bought} ¦ ${shop}: ${sum}`, `${bought} ¦ ${sum}, ${shop}`,
      `${moved} ¦ ${shop}: -${sum}`, `${shop} ¦ -${sum}`, `${shop} ¦ −${sum}`, `-${sum} ${shop}`, `-${sum} ¦ ${shop}`, `${shop}: -${sum}`, `${direct} ¦ ${shop} ${sum}`, `${direct} ${shop}: ${sum}`, `${shop} ¦ ${direct} ${sum}`,
      charged.replace('@', shop).replace('¤', sum), `${shop} ${subscription}: ${sum}`, `${shop} ¦ ${subscription} ${sum}`];
    const back = (shop) => [`${refund} ¦ ${shop} ${sum}`, `${refund} ${shop}: ${sum}`, `${shop} ¦ ${refund} ${sum}`, `${refund} ¦ ${sum}, ${shop}`, `${refund}: ${sum}, ${shop}`, `${shop} ¦ +${sum}`, `+${sum} ${shop}`, `+${sum} ¦ ${shop}`];
    const each = (make, dir) => make(SHOP).map((first, at) => {
      const shop = (language + at) % 2 ? BRAND : SHOP;
      return notice(market, ledger, app, shop === SHOP ? first : make(BRAND)[at], inTurn((language + at) >> 1), { want: { dir, sum, shop: dir === 'debit' ? shop : null } });
    });
    return [...each(out, 'debit'), ...each(back, 'credit')];
  });
  ok(`${plain.length} plain notices of a payment or a refund: added with the right side, sum and shop`, (await evaluate(plain)).filter((seen) => {
    const { want } = seen.row; const { got } = seen;
    return !(isAdded(seen) && got.dir === want.dir && digits(got.amount) === digits(want.sum) && (!want.shop || letters(got.merchant).includes(letters(want.shop))));
  }).map((seen) => `${name(seen)} => ${told(seen)}`));

  const blocks = [];
  for (const line of table('small-print')) {
    if (line.startsWith('## ')) {
      const [language, market, ledger, ...senders] = line.slice(3).split(' '); const [sender, app] = senders.join(' ').split('|');
      blocks.push({ language, market, ledger, sender, app, before: [], behind: [] });
    } else {
      const block = blocks[blocks.length - 1]; const text = line.slice(3).replace(/⏎/g, '\n');
      if (line.startsWith('H: ')) block.before.push(text); else if (line.startsWith('F: ')) block.behind.push(text); else block[line[0]] = text;
    }
  }
  n = 0;
  const printed = blocks.flatMap((block) => {
    const message = (kind, body, phone) => (kind === 'B' ? { ...notice(block.market, block.ledger, block.app, body, phone), title: '', body }
      : { ...notice(block.market, block.ledger, '', body, phone), channel: 'sms', app: undefined, sender: block.sender, title: undefined, body });
    const alone = ['A', 'B', 'C'].flatMap((kind) => ['android', 'live'].map((phone) => ({ ...message(kind, block[kind], phone), alone: `${kind}${phone}` })));
    // A sentence behind another needs its full stop; in Thai a space parts them.
    const stop = (text) => (/[.!?。।۔]$/.test(text.trimEnd()) ? ' ' : /^(?:zh|ja)/.test(block.language) ? '。' : block.language === 'th' ? ' ' : '. ');
    const each = (notes, put) => notes.map((note) => { n += 1; const kind = 'ABC'[n % 3]; const phone = inTurn((n / 3) | 0); return { ...message(kind, put(block[kind], note, kind), phone), like: `${kind}${phone}` }; });
    return [...alone, ...each(block.before, (text, note, kind) => `${note}${kind === 'B' ? ' ' : '\n'}${text}`),
      ...each(block.behind, (text, note, kind) => (n % 2 ? `${text}${stop(text)}${note}` : `${text}${kind === 'B' ? '\n' : '\n\n'}${note}`))].map((row) => ({ ...row, block }));
  });
  const money = (seen) => told(seen).split(' | ')[0];
  const seen = await evaluate(printed); const alone = new Map(seen.filter(({ row }) => row.alone).map((one) => [`${one.row.block.language}${one.row.block.market}${one.row.alone}`, money(one)]));
  ok('every payment of small-print.txt is added by itself', [...alone].filter(([, outcome]) => !outcome.startsWith('added')).map(([key, outcome]) => `${key} => ${outcome}`));
  ok(`${seen.length - alone.size} greetings and standing sentences around them change nothing`, seen.filter(({ row }) => row.like)
    .filter((one) => money(one) !== alone.get(`${one.row.block.language}${one.row.block.market}${one.row.like}`)).map((one) => `${name(one).replace(/\n/g, '⏎')} => ${told(one)}`));

  console.log(`\nworld-alert-everyday: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((error) => { console.error(error); process.exit(1); });
