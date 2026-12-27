/**
 * A question answered once teaches the wording of that message (src/lib/confirmed-layout.ts):
 *
 *  1. the next message in the same words is added by itself, with its own sum, day and shop;
 *  2. nothing else is: another sender, another number to ring, another link, a refusal, a balance, another side;
 *  3. what is kept holds no word, name, figure or number of the message, and cannot be edited into something else;
 *  4. an undo forgets it, a second answer replaces it, and the oldest goes when there are too many.
 *
 * Every message is invented.
 */
const path = require('path');

let pass = 0;
let fail = 0;
function ok(name, condition, detail = '') {
  if (condition) { pass += 1; console.log(`✓ ${name}`); }
  else { fail += 1; console.log(`✗ ${name}${detail ? ` — ${detail}` : ''}`); }
}

const req = (name) => require(path.join(__dirname, 'build', name));
const { createPrivateAlertFormatRuntime } = req('private-alert-format-runtime');
const { PRIVATE_ALERT_FORMAT_MAX_TEMPLATES, normalizePrivateAlertFormatStore, removePrivateAlertFormat } = req('private-alert-formats');
const { validateLayoutDraft } = req('confirmed-layout');
const { createLaunchAlertSession } = req('launch-alert-parser');
const { currencyMinorUnits } = req('currency-metadata');
const { setActiveCountry } = req('country');
const markets = req('markets');
const policy = req('best-effort-autopost');

const NOW = new Date(2026, 9, 12, 12, 0, 0).getTime();
const EMPTY = { version: 1, templates: [] };

/** One phone: a country, a currency and what was learned so far. */
const phone = (country, currency) => {
  let secret = null;
  const runtime = createPrivateAlertFormatRuntime({ isNative: () => true, readSecret: async () => secret,
    writeSecret: async (value) => { secret = value; }, removeSecret: async () => { secret = null; },
    randomBytes: async () => new Uint8Array(32).map((_, i) => (i * 41 + 5) & 255) });
  const exponent = currencyMinorUnits(currency);
  let store = EMPTY;
  runtime.activate(store);
  const configure = (on = true) => {
    setActiveCountry(country);
    markets.setLedgerCurrency(currency, exponent === 0 || exponent === 3 ? exponent : 2);
    markets.setActiveMarket(country === 'AE' || country === 'SA' ? country : 'ZZ');
    policy.setBestEffortAutoPostEnabled(on);
  };
  const told = (from, text) => {
    configure();
    const launch = createLaunchAlertSession({ overrides: {}, activeMarket: country === 'AE' || country === 'SA' ? country : 'ZZ', pinnedCurrency: currency, bestEffort: { enabled: true, country },
      fxLookup: (base, quote, date) => (base === 'EUR' && quote === 'GBP' ? { base, quote, rate: 0.86, date } : null) });
    const [author, sender, channel] = from.app ? [{ kind: 'app', app: from.app }, from.app, { kind: 'app' }] : from.sms ? [{ kind: 'text', sender: from.sms }, from.sms] : [{ kind: 'unsigned' }, ''];
    return { launch, sender, channel, message: { source: text, author, view: () => launch.layoutView(text, sender, NOW, channel) } };
  };
  return {
    get store() { return store; },
    use(next) { store = next; runtime.activate(store); },
    async draft(from, text) { return runtime.draftLayout(told(from, text).message); },
    /** The person answers the question about this message. */
    async answer(from, text, amount, direction, title = '', extra = {}) {
      const draft = await runtime.draftLayout(told(from, text).message);
      if (!draft) return false;
      const done = await runtime.confirmLayout(store, draft, { money: { currency: extra.currency ?? currency, minorUnits: String(amount), exponent: currencyMinorUnits(extra.currency ?? currency) }, direction, own: !!extra.own, title }, NOW);
      if (!done) return false;
      store = done.store; runtime.activate(store);
      return done.layout;
    },
    /** What the app books for a message before any rule reads it: "-1240 GBP NORTHSHOP", or null. */
    async reads(from, text) {
      const { launch, sender, channel, message } = told(from, text);
      const hit = await runtime.readLayout(message);
      const row = hit && launch.parseConfirmed(text, sender, hit, NOW, channel);
      return row ? `${row.type === 'income' ? '+' : '-'}${row.amountFils} ${row.currency} ${row.merchant}` : null;
    },
  };
};

const BANK = { sms: 'NORTHBANK' };
const APP = { app: 'North Bank' };
const NOBODY = {};

const suites = [];
const suite = (run) => suites.push(run);

/* ── 1. the same words again ───────────────────────────────────────────── */
suite(async () => {
  const gb = phone('GB', 'GBP');
  const first = 'North Bank: 12.40 GBP; place Blue Door Books; acct *1234; 12/10/26 09:15; left 340.10 GBP';
  ok('nothing is learned before an answer', await gb.reads(BANK, first) === null);
  ok('one answer teaches the wording', !!await gb.answer(BANK, first, 1240, 'debit', 'Blue Door Books'));
  ok('the same message is read by it', await gb.reads(BANK, first) === '-1240 GBP Blue Door Books', await gb.reads(BANK, first));
  const next = 'North Bank: 1,307.05 GBP; place Harbour Tea Rooms; acct *1234; 03/11/26 18:42; left 21.00 GBP';
  ok('so is the next one, with its own sum, day and shop', await gb.reads(BANK, next) === '-130705 GBP Harbour Tea Rooms', await gb.reads(BANK, next));
  const abroad = await gb.reads(BANK, 'North Bank: 24.90 EUR; place Marigold; acct *1234; 04/10/26 08:01; left 21.00 GBP');
  ok('one in another currency is worth what the rate says', abroad === '-2141 GBP Marigold', String(abroad));
  ok('and without a rate it is not booked', await gb.reads(BANK, 'North Bank: 24.90 CHF; place Marigold; acct *1234; 04/10/26 08:01; left 21.00 GBP') === null);

  const jp = phone('JP', 'JPY');
  ok('scripts without spaces too', !!await jp.answer({ sms: 'KITABANK' }, '北銀行 明細 店名:北町書店 金額:2,490円 残高:12,000円', 2490, 'debit', '北町書店') &&
    await jp.reads({ sms: 'KITABANK' }, '北銀行 明細 店名:みどり薬局 金額:780円 残高:11,220円') === '-780 JPY みどり薬局', String(await jp.reads({ sms: 'KITABANK' }, '北銀行 明細 店名:みどり薬局 金額:780円 残高:11,220円')));

  const eg = phone('EG', 'EGP');
  ok('and Arabic, money in', !!await eg.answer({ sms: 'NORTHBANK' }, 'بنك الشمال: حركة لصالحكم 250.00 جنيه حساب *1234 بيان سارة يوسف رصيد 900.00 جنيه', 25000, 'credit', 'سارة يوسف') &&
    /^\+110050 EGP/.test(await eg.reads({ sms: 'NORTHBANK' }, 'بنك الشمال: حركة لصالحكم 1,100.50 جنيه حساب *1234 بيان خالد منصور رصيد 2,000.50 جنيه') ?? ''));
});

/* ── 2. nothing else ───────────────────────────────────────────────────── */
suite(async () => {
  const gb = phone('GB', 'GBP');
  const line = (sum, shop, rest = '') => `Card notice: ${sum} GBP; place ${shop}; card *1234; help 0800 000 0000; see northbank.test/help${rest}`;
  await gb.answer(BANK, line('12.40', 'Blue Door Books'), 1240, 'debit', 'Blue Door Books');
  ok('the wording itself is known', await gb.reads(BANK, line('9.99', 'Marigold')) === '-999 GBP Marigold', await gb.reads(BANK, line('9.99', 'Marigold')));
  for (const [what, from, text] of [
    ['another sender', { sms: 'NORTHBNK' }, line('9.99', 'Marigold')],
    ['an app of the same name', { app: 'NORTHBANK' }, line('9.99', 'Marigold')],
    ['nobody named as the sender', NOBODY, line('9.99', 'Marigold')],
    ['another number to ring', BANK, line('9.99', 'Marigold').replace('0800 000 0000', '0900 000 0000')],
    ['another address', BANK, line('9.99', 'Marigold').replace('northbank.test', 'north-bank.test')],
    ['a refusal behind it', BANK, line('9.99', 'Marigold', ' declined')],
    ['a refusal inside the name', BANK, line('9.99', 'Marigold was declined')],
    ['a word less', BANK, line('9.99', 'Marigold').replace('Card notice', 'Notice')],
    ['another word', BANK, line('9.99', 'Marigold').replace('Card notice', 'Card refund')],
    ['a second sentence', BANK, `${line('9.99', 'Marigold')}. Reply YES to confirm`],
  ]) ok(`${what} is not read by it`, await gb.reads(from, text) === null, String(await gb.reads(from, text)));

  // A name that closes the message may be followed by the bank's word for what became of the payment, in a language whose
  // refusing words nobody listed. In other letters than the name, it is no part of it.
  const za = phone('ZA', 'ZAR');
  const closing = (shop) => `Card notice: 124.00 ZAR; card *2211; place ${shop}`;
  await za.answer(BANK, closing('Blue Door Books'), 12400, 'debit', 'Blue Door Books');
  ok('a longer name at the end is still a name', await za.reads(BANK, closing('Harbour Tea Rooms Café')) === '-12400 ZAR Harbour Tea Rooms Café', await za.reads(BANK, closing('Harbour Tea Rooms Café')));
  for (const [letters, word] of [['Arabic', 'رد کړل شو'], ['Ethiopic', 'አልተሳካም'], ['Thaana', 'ކެންސަލް']]) {
    const read = await za.reads(BANK, closing(`Marigold ${word}`));
    ok(`a word in ${letters} letters behind the name is not read by it`, read === null, String(read));
  }

  const us = phone('US', 'USD');
  await us.answer(APP, 'Activity: $12.40, balance $340.10', 1240, 'debit');
  ok('the figure in the same place is the sum, whatever it is', await us.reads(APP, 'Activity: $340.10, balance $12.40') === '-34010 USD Account debit', await us.reads(APP, 'Activity: $340.10, balance $12.40'));
  ok('figures the other way round are another wording', await us.reads(APP, 'Balance $340.10, activity: $12.40') === null);

  const signed = phone('DE', 'EUR');
  await signed.answer(APP, 'Umsatz Girokonto: -12,40 € Blumen Anders', 1240, 'debit', 'Blumen Anders');
  ok('a minus sign belongs to the wording', await signed.reads(APP, 'Umsatz Girokonto: -9,99 € Bäckerei Holm') === '-999 EUR Bäckerei Holm' && await signed.reads(APP, 'Umsatz Girokonto: +9,99 € Bäckerei Holm') === null,
    `${await signed.reads(APP, 'Umsatz Girokonto: -9,99 € Bäckerei Holm')} / ${await signed.reads(APP, 'Umsatz Girokonto: +9,99 € Bäckerei Holm')}`);

  const mine = phone('CA', 'CAD');
  await mine.answer(APP, 'Your transfer of $12.40 is now in Ana Lima’s account', 1240, 'debit', 'Ana Lima');
  ok('somebody\'s account is not the reader\'s', await mine.reads(APP, 'Your transfer of $80.00 is now in Tom Baker’s account') !== null && await mine.reads(APP, 'Your transfer of $80.00 is now in your account') === null,
    `${await mine.reads(APP, 'Your transfer of $80.00 is now in Tom Baker’s account')} / ${await mine.reads(APP, 'Your transfer of $80.00 is now in your account')}`);
});

/* ── 3. who may teach, and what is kept ────────────────────────────────── */
suite(async () => {
  const gb = phone('GB', 'GBP');
  for (const [what, from, text] of [
    ['a declined payment', BANK, 'North Bank: your card payment of 12.40 GBP at Blue Door Books was declined'],
    ['a payment still to come', BANK, 'North Bank: 12.40 GBP will be taken on 20 October by Blue Door Books'],
    ['a one-time code', BANK, 'North Bank: 482913 is your code for 12.40 GBP at Blue Door Books. Do not share it'],
    ['an advert', BANK, 'North Bank: get 12.40 GBP cashback when you spend 100.00 GBP before 31 October'],
    ['a request', APP, 'Sam Baker requests £12.40 from you'],
  ]) ok(`${what} teaches nothing`, !await gb.answer(from, text, 1240, 'debit', 'Blue Door Books'));
  ok('a private number teaches nothing', !await gb.answer({ sms: '+447700900123' }, 'North Bank: 12.40 GBP; place Blue Door Books; acct *1234', 1240, 'debit', 'Blue Door Books'));
  ok('a sum that is not in the message teaches nothing', !await gb.answer(BANK, 'North Bank: 12.40 GBP; place Blue Door Books; acct *1234', 1241, 'debit', 'Blue Door Books'));
  ok('without a sender, money in needs the reader\'s own digits', !await gb.answer(NOBODY, 'An amount of 12.40 GBP is now on the books of your current account today', 1240, 'credit'));
  ok('without a sender, a few words are too few', !await gb.answer(NOBODY, 'Paid 12.40 GBP', 1240, 'debit'));

  const uae = phone('AE', 'AED');
  ok('UAE texts stay with their own rules', await uae.draft({ sms: 'NORTHBANK' }, 'North Bank: 12.40 AED; place Blue Door Books; acct *1234') === null);

  const text = 'North Bank: 12.40 GBP; place Blue Door Books; acct *1234; ref QX77182; call 0800 000 0000';
  const draft = await gb.draft(BANK, text);
  const learned = await gb.answer(BANK, text, 1240, 'debit', 'Blue Door Books');
  const kept = JSON.stringify([draft, gb.store]);
  ok('neither the question nor the learned format holds a word, a name, a figure or a number of the message',
    !!learned && !['north', 'bank', 'place', 'blue', 'door', 'books', 'acct', '1234', '1240', '12.40', 'qx77182', '0800'].some((word) => kept.toLowerCase().includes(word)), kept.slice(0, 300));
  ok('a question carries it through a reload, and nothing malformed gets in', JSON.stringify(validateLayoutDraft(JSON.parse(JSON.stringify(draft)))) === JSON.stringify(draft) &&
    [null, 'x', {}, { ...draft, v: 2 }, { ...draft, shape: `${draft.shape} <b>` }, { ...draft, author: 'North Bank' }, { ...draft, kind: 'friend' }].every((bad) => validateLayoutDraft(bad) === null));

  /* a stored format that somebody edited is not used */
  const entry = gb.store.templates[0];
  for (const [what, change] of [['the other side', { direction: 'credit' }], ['another wording', { shape: entry.shape.split(' ').slice(1).join(' ') }], ['another sender', { senderDigest: '0'.repeat(entry.senderDigest.length) }]]) {
    gb.use({ version: 1, templates: [{ ...entry, ...change }] });
    ok(`a format changed to ${what} is not used`, await gb.reads(BANK, text) === null);
  }
  gb.use({ version: 1, templates: [entry] });
  ok('the untouched one still is', await gb.reads(BANK, text) === '-1240 GBP Blue Door Books');
  ok('it survives being saved and read again', JSON.stringify(normalizePrivateAlertFormatStore(JSON.parse(JSON.stringify(gb.store)))) === JSON.stringify(gb.store));
  gb.use(removePrivateAlertFormat(gb.store, entry.id));
  ok('after an undo it is forgotten', gb.store.templates.length === 0 && await gb.reads(BANK, text) === null);
});

/* ── 4. a second answer, another card, too many ───────────────────────────── */
suite(async () => {
  const gb = phone('GB', 'GBP');
  const line = (sum, name) => `Movement: ${sum} GBP; name ${name}; account *1234`;
  await gb.answer(BANK, line('12.40', 'Blue Door Books'), 1240, 'debit', 'Blue Door Books');
  await gb.answer(BANK, line('80.00', 'Marigold'), 8000, 'credit', 'Marigold');
  ok('another answer to the same wording replaces the first', gb.store.templates.length === 1 && await gb.reads(BANK, line('5.00', 'Marigold')) === '+500 GBP Marigold' || /^\+500 GBP/.test(await gb.reads(BANK, line('5.00', 'Marigold')) ?? ''),
    `${gb.store.templates.length} ${await gb.reads(BANK, line('5.00', 'Marigold'))}`);

  // The bank's own sender writes about the reader's cards only. Where nobody is named, the digits are all that says whose message it is.
  const card = (sum, tail) => `Card notice: ${sum} GBP; place Marigold; card *${tail}`;
  const two = phone('GB', 'GBP');
  await two.answer(BANK, card('12.40', '1234'), 1240, 'debit', 'Marigold');
  ok('the same bank about another card of the reader\'s is read', await two.reads(BANK, card('8.00', '9876')) === '-800 GBP Marigold', String(await two.reads(BANK, card('8.00', '9876'))));
  const bare = phone('GB', 'GBP');
  await bare.answer(NOBODY, card('12.40', '1234'), 1240, 'debit', 'Marigold');
  ok('without a sender only the card that was confirmed', await bare.reads(NOBODY, card('3.00', '1234')) === '-300 GBP Marigold' && await bare.reads(NOBODY, card('3.00', '9876')) === null,
    `${await bare.reads(NOBODY, card('3.00', '1234'))} / ${await bare.reads(NOBODY, card('3.00', '9876'))}`);

  const full = phone('GB', 'GBP');
  // A different bank each time: the wording of one says nothing about the other.
  for (let i = 0; i <= PRIVATE_ALERT_FORMAT_MAX_TEMPLATES; i += 1) {
    const word = String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26)).padEnd(6, 'q');
    await full.answer({ sms: `${word.toUpperCase()}BANK` }, 'Entry: amount 12.40 GBP; account *1234', 1240, 'debit');
  }
  ok(`at most ${PRIVATE_ALERT_FORMAT_MAX_TEMPLATES} are kept, the oldest goes`, full.store.templates.length === PRIVATE_ALERT_FORMAT_MAX_TEMPLATES, String(full.store.templates.length));
});

(async () => {
  for (const run of suites) await run();
  console.log(`\nconfirmed-layout: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((error) => { console.error(error); process.exit(1); });
