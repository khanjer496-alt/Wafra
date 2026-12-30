/**
 * The delivery-time banner, checked against real bank messages.
 *
 * InstantAlert.kt runs in an Android broadcast receiver with no JavaScript
 * engine, so it cannot call the real parser and reads the message with its own
 * blunt patterns instead. That is a second reader of the same text, which is
 * exactly the shape of thing that drifts — the store's duplicate copy of the
 * healing rules is the cautionary tale in this repo.
 *
 * So this suite does not restate those patterns. It EXTRACTS them from the
 * Kotlin source and runs them here, which means it can never test a stale
 * copy: change the Kotlin and this either still passes or tells you what you
 * broke. Only the ten lines of control flow around them are restated, and
 * they are marked below.
 *
 * Java and JavaScript regex agree on everything these patterns use — \b,
 * (?:...), character classes, alternation, case-insensitivity. Nothing here
 * relies on a construct where the two engines differ.
 *
 * What is being asserted is one-sided on purpose. A missing banner costs the
 * user nothing: the message is still imported on the next scan. A WRONG
 * banner — announcing a charge that never happened, or quoting a number the
 * message does not contain — is the thing worth failing a build over.
 */
const parser = require('./build/sms-parser');

let pass = 0;
let fail = 0;
function ok(name, cond, detail) {
  if (cond) {
    pass += 1;
    console.log(`✓ ${name}`);
  } else {
    fail += 1;
    console.log(`✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

/* ── Pull the real patterns out of the Kotlin ────────────────────────── */
// The extraction itself lives in kotlin-source.js, shared with
// kotlin-regex.test.js — which compiles these same strings on a real JVM,
// because Java is the engine the app runs them on and this file's engine is
// not.

const { constant } = require('./kotlin-source');

/* ── The control flow around them, restated ──────────────────────────── */
// Shared with export-instant-alert-fixture.cjs, which checks the iPhone reader
// against the same restatement.

const { kotlinPatterns, createReader, shownAmount, corpusMessages } = require('./instant-alert-reader.cjs');
const patterns = kotlinPatterns();
const { BANK_WORD_RE } = patterns;
const { read, announce } = createReader(patterns);

ok('the Kotlin patterns can be read out of the source',
  constant('InstantAlert', 'CUR').includes('AED') && patterns.REFUSE_RE.source.includes('otp'));

for (const [body, expected] of require('./fixtures/instant-alert-preview-safety.cjs')) {
  const got = read(body);
  ok(`preview amount is grounded: ${body}`,
    expected === null ? got === null : got?.currency === expected.currency && got?.figure === expected.figure &&
      got?.credit === (expected.credit ?? false),
    JSON.stringify(got));
}

/* ── The corpus: every real bank message we have ─────────────────────── */

const corpus = corpusMessages();
ok('the redacted corpus is broad, not a handful', corpus.length > 80, `${corpus.length}`);

/* ── Safety: never announce something that did not happen ────────────── */

{
  // The strongest property available: if the real parser refuses a message,
  // the banner must refuse it too. Everything the parser throws away is
  // something that named an amount and moved no money.
  const wrong = corpus.filter((m) => parser.parseSms(m, '2026-07-20T10:00:00Z') === null && read(m));
  ok('nothing the parser refuses produces a banner', wrong.length === 0,
    wrong.slice(0, 2).map((m) => m.replace(/\n/g, ' ⏎ ').slice(0, 90)).join(' || '));
}

{
  // Statements and bill reminders quote the largest figures a bank ever
  // sends. Announcing one as a charge is the single worst thing this can do.
  const wrong = corpus.filter((m) => {
    const p = parser.parseSms(m, '2026-07-20T10:00:00Z');
    return p && (p.kind === 'cardStatement' || p.kind === 'billDue') && read(m);
  });
  ok('no statement or bill reminder is announced as a charge', wrong.length === 0,
    wrong.slice(0, 2).map((m) => m.replace(/\n/g, ' ⏎ ').slice(0, 90)).join(' || '));
}

{
  // When it does speak, the number must be the transaction's. Foreign
  // currency is excluded because the banner shows what the message said and
  // the parser shows the converted dirhams — both correct, not comparable.
  const wrong = [];
  for (const m of corpus) {
    const r = read(m);
    if (!r || !/^(AED|DHS?)$/i.test(r.currency)) continue;
    const p = parser.parseSms(m, '2026-07-20T10:00:00Z');
    if (!p) continue;
    const fils = Math.round(parseFloat(r.figure.replace(/,/g, '')) * 100);
    if (fils !== p.amountFils) wrong.push(`${r.figure} vs ${p.amountFils / 100}`);
  }
  ok('a banner never quotes a figure other than the charge', wrong.length === 0,
    wrong.slice(0, 3).join(' | '));
}

{
  // The merchant is a preview, so it may be rougher than the parser's — but
  // it must not be a banking word dressed up as a shop.
  const wrong = [];
  for (const m of corpus) {
    const name = read(m)?.merchant;
    if (name && BANK_WORD_RE.test(name.split(' ')[0])) wrong.push(name);
  }
  ok('a banner never names a banking word as the merchant', wrong.length === 0, wrong.slice(0, 3).join(' | '));
}

/* ── The traps that are specific to reading a message twice ──────────── */

const cases = [
  ['Payment of AED 34.47 to Example Market with Credit Card ending 1234. Avl Cr. Limit is AED 18,764.51.', true, 'a completed ENBD payment-of alert is not silently missed'],
  ['Payment of AED 34.47 to Example Market with Credit Card ending 1234 was declined.', false, 'payment wording never overrides a decline'],
  ['Your payment of AED 34.47 will be charged tomorrow.', false, 'a scheduled payment is not an immediate charge'],
  ['Pending payment of AED 34.47 to Example Market with Credit Card ending 1234.', false, 'a pending payment is not a completed card alert'],
  ['Payment of AED 34.47 to Example Market with Credit Card ending 1234 is pending.', false, 'a pending suffix cannot be ignored'],
  ['Credit Card Purchase\nCard No XXXX1234\nAED 174.00\nEXAMPLE SHOP\n07/09/26 12:02\nAvl Bal AED 14980.91\nSeptember statement due on 26/09/2026\nPay school fees in 12 instalments at 0% interest with no fees. Conditions apply.', true, 'a separate school-fee offer cannot silence a completed card purchase'],
  ['Credit Card Purchase\nCard No XXXX1234\nAED 174.00\nDECLINED\nPay school fees in 12 instalments.', false, 'trimming an offer cannot remove the transaction refusal'],
  ['Credit Card Purchase\nCard No XXXX1234\nAED 174.00\nEXAMPLE SHOP\nPay school fees in 12 instalments.\nTransaction declined.', false, 'a refusal after the promotional paragraph still blocks the banner'],
  ['Credit Card Purchase\nCard No XXXX1234\nAED 174.00\nEXAMPLE SHOP\nPay school fees in 12 instalments.\nتم رفض العملية', false, 'an Arabic refusal after the offer line still blocks the banner'],
  ['Credit Card Purchase\nCard No XXXX1234\nAED 174.00\nEXAMPLE SHOP\nPay school fees in 12 instalments.\nWill be deducted tomorrow.', false, 'future-charge text outside the offer is retained and refused'],
  ['Pay school fees in 12 instalments. Purchase of AED 174.00 with card ending 1234 qualifies.', false, 'promotional purchase wording alone never qualifies for trimming'],
  // A genuine purchase carrying a statement footer. Refusing on the word
  // "statement" would have silenced every ADCB credit-card charge.
  ['Credit Card Purchase\nCard No XXXX3749\nAED 267.00\nOFF PRICE GENERAL TRAD SHARJAH ARE\n11/07/26 19:38\nAvl Bal AED 9235.93\nJuly statement due on 27/07/2026', true, 'a purchase with a statement footer still gets a banner'],
  // The reminder on its own moves no money.
  ['Your ADCB credit card statement is ready. Total due AED 714.74, minimum due AED 100.00, due on 18/08/2026.', false, 'a statement reminder gets no banner'],
  ['Your OTP for the transaction of AED 500.00 is 448122. Do not share it with anyone.', false, 'an OTP gets no banner'],
  ['Your card ending 1234 was declined for AED 500.00 due to insufficient balance.', false, 'a declined charge gets no banner'],
  ['Payday sale! Up to AED 500 cashback when you shop now. T&Cs apply.', false, 'a promo gets no banner'],
  ['Your purchase of AED 1,101.75 will be charged to your card tomorrow.', false, 'a preview of tomorrow gets no banner'],
  ['Available Balance AED ····1985.47 on your account.', false, 'a masked balance gets no banner'],
  ['Your salary of AED 28,537.50 has been credited to your account 0002.', true, 'a salary credit gets a banner'],
  ['Purchase of AED 150.00 with Debit Card ending 2518 at BISSAN MEDICAL CENTRE, DUBAI. Avl Balance is AED 2,024.14.', true, 'an ordinary purchase gets a banner'],
  ['Payment of INR 270 (AED 10.96) was done at Craft docs using your Wio Personal card 68XX with Own AED funds', true, 'a Wio completed push gets a banner'],
  ['Thank you for using your card ending 0000 for GHS 120.00 at MAC LEGENDARY ENTERPRISE on 21-SEP-2023. Avl.Limit: AED 56,458.26', true, 'a Mashreq GHS purchase gets a banner'],
];
for (const [message, expected, name] of cases) {
  ok(name, !!read(message) === expected);
}
ok('the ENBD banner merchant does not include card wording',
  read('Payment of AED 34.47 to Example Market with Credit Card ending 1234. Avl Cr. Limit is AED 1,000.00.')?.merchant === 'Example Market');

// Arabic. A customer whose bank writes to them in Arabic got no banner at all
// — the app claimed instant alerts and was silent for every charge they made.
{
  const arabic = [
    ['تم خصم مبلغ 150.00 درهم من حسابك رقم 1234 لدى بيسان الطبي', true, 'an Arabic debit gets a banner'],
    ['عملية شراء بمبلغ AED 250.00 لدى نون من بطاقتك المنتهية 8575', true, 'Arabic wording with a Latin amount gets a banner'],
    ['تم إيداع الراتب بمبلغ 12,000.00 درهم في حسابك', true, 'an Arabic salary credit gets a banner'],
    ['سحب نقدي بمبلغ 500.00 درهم من بطاقتك المنتهية 1234', true, 'an Arabic ATM withdrawal gets a banner'],
    // The Arabic counterparts of the English refusals: a statement that says a
    // balance is due has moved no money, in either language.
    ['المبلغ المستحق على بطاقتك 5,000.00 درهم', false, 'an Arabic statement gets no banner'],
    ['الرصيد المتاح في حسابك 3,200.00 درهم', false, 'an Arabic balance notice gets no banner'],
  ];
  for (const [message, expected, name] of arabic) {
    ok(name, !!read(message) === expected, JSON.stringify(read(message)));
  }

  // Arabic digits with their own decimal and thousands marks. The figure used to be cut
  // at the mark, so "٨٤٫٦٠" was announced as 84 and "١٬٢٥٠٫٥٠" as 1.
  for (const [text, amount] of [
    ['تم خصم مبلغ ٨٤٫٦٠ درهم من بطاقتك المنتهية بـ ٤٤٢١ لدى كارفور', '٨٤٫٦٠'],
    ['تم خصم مبلغ AED ٨٤٫٦٠ من بطاقتك المنتهية بـ ٤٤٢١ لدى كارفور', '٨٤٫٦٠'],
    ['سحب نقدي بمبلغ ٥٠٠٫٠٠ درهم من بطاقتك المنتهية ٤٤٢١', '٥٠٠٫٠٠'],
    ['تم خصم مبلغ ١٬٢٥٠٫٥٠ درهم من حسابك لدى كارفور', '١٬٢٥٠٫٥٠'],
  ]) {
    const whole = read(text);
    ok(`Arabic digits are announced whole: ${amount}`, whole && whole.amount.replace(/[^\p{Nd}٫٬.,]/gu, '') === amount, whole && whole.amount);
  }
  const r = read('تم خصم مبلغ 150.00 درهم من حسابك رقم 1234 لدى بيسان الطبي');
  ok('the Arabic banner quotes the charge', r?.figure === '150.00', r?.figure);
  ok('the Arabic banner names the shop', r?.merchant === 'بيسان الطبي', r?.merchant);

  // The suffix form exists only for Arabic script. A Latin code after digits
  // is a card number followed by a currency, and reading it as an amount put
  // "001" on the banner where the charge should have been.
  const trap = read('Purchase of AED 10.00 with Card ending 001 SR at CARREFOUR');
  ok('digits before a Latin currency are not the amount', trap?.figure === '10.00', trap?.figure);
}

{
  const r = read('Purchase of AED 150.00 with Debit Card ending 2518 at BISSAN MEDICAL CENTRE, DUBAI. Avl Balance is AED 2,024.14.');
  ok('the banner names the shop', r?.merchant === 'BISSAN MEDICAL CENTRE', r?.merchant);
  ok('the banner names the card', r?.last4 === '2518', r?.last4);
  ok('the banner quotes the charge, not the balance', r?.figure === '150.00', r?.figure);
}

{
  const r = read('Thank you for using your card ending 0000 for GHS 120.00 at MAC LEGENDARY ENTERPRISE. Avl.Limit: AED 56,458.26');
  ok('the native preview reads the GHS charge, not the AED limit',
    r?.currency === 'GHS' && r?.figure === '120.00', JSON.stringify(r));
}

// The shop's name ends where the day, the card or the next sentence begins.
{
  const { NAMED, SILENT } = require('./fixtures/instant-alert-names.cjs');
  for (const [body, name] of NAMED) ok(`the banner names ${name}: ${body.slice(0, 60)}`, read(body)?.merchant === name, JSON.stringify(read(body)));
  for (const body of SILENT) ok(`no banner: ${body}`, read(body) === null, JSON.stringify(read(body)));
}

/* ── Amounts written with a symbol: $45.20, £12.50, 12,50 € ──────────── */
// The same table runs through Java, Swift and the shipping Kotlin; see its
// header. Codes are read first and unchanged, so a symbol can only add a
// banner where there was none.
{
  const table = require('./fixtures/instant-alert-symbols.cjs');
  const said = (got) => JSON.stringify(got && [shownAmount(got), got.credit ? 'in' : 'out', got.merchant, got.last4]);
  for (const [rows, credit] of [[table.SPENT, false], [table.RECEIVED, true]]) {
    for (const [body, amount, shop, card, source] of rows) {
      const got = read(body);
      ok(`${source}: ${credit ? 'received' : 'spent'} ${amount}`,
        said(got) === JSON.stringify([amount, credit ? 'in' : 'out', shop, card]), said(got));
    }
  }
  for (const [written, shown] of table.AMOUNTS) {
    const got = read(table.FRAME.replace('{}', () => written));
    ok(`${JSON.stringify(written)} ${shown === null ? 'gets no banner' : `is repeated as ${shown}`}`, shownAmount(got) === shown, said(got));
  }
  for (const [body, shown] of table.TRAPS) ok(`the right number or none: ${body}`, shownAmount(read(body)) === shown, said(read(body)));
  for (const [body, source] of table.SILENT) ok(`silent (${source}): ${body.replace(/\n/g, ' ⏎ ').slice(0, 70)}`, read(body) === null, said(read(body)));
  for (const more of table.TAKEN_BACK) ok(`silent once the text adds: ${more}`, read(table.GENUINE + more) === null, said(read(table.GENUINE + more)));
  for (const more of table.HARMLESS) ok(`still announced with: ${more}`, shownAmount(read(table.GENUINE + more)) === '$45.20', said(read(table.GENUINE + more)));
  for (const [sender, may] of table.SENDERS) {
    ok(`a symbol amount from ${JSON.stringify(sender)} is ${may ? 'announced' : 'held back'}`, (announce(sender, `${table.GENUINE}.`) !== null) === may);
    ok(`the sender ${JSON.stringify(sender)} changes nothing for an amount with a code`,
      announce(sender, 'Purchase of AED 50 at NOON with card 1234.')?.amount === 'AED 50');
  }
  // The marks keep "$45.20" in reading order inside an Arabic title.
  ok('a symbol amount is wrapped so Arabic text cannot reorder it', read(`${table.GENUINE}.`)?.amount === '\u2066$45.20\u2069');
  ok('an amount with a code is written as before', read('Purchase of AED 50 at NOON with card 1234.')?.amount === 'AED 50');
}

/* ── How much of the redacted corpus actually speaks ────────────────── */

{
  const spoken = corpus.filter((m) => read(m)).length;
  const real = corpus.filter((m) => {
    const p = parser.parseSms(m, '2026-07-20T10:00:00Z');
    return p && p.kind !== 'cardStatement' && p.kind !== 'billDue';
  }).length;
  console.log(`\n  banners: ${spoken} of ${real} transaction fixtures (${Math.round((spoken / (real || 1)) * 100)}%)`);
  // Silence on everything would pass every assertion above. This is the floor
  // that stops "post nothing, ever" from looking like a healthy suite.
  ok('most transaction fixtures do get a banner', spoken >= real * 0.6, `${spoken}/${real}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
