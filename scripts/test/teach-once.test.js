/**
 * "Never miss, teach once".
 *
 *  1. Catch-all: a bank- or wallet-looking message with a money-like figure
 *     that no rule booked becomes a Possible transaction; codes, promotions,
 *     balances, requests, failures and chats do not.
 *  2. The Possible item keeps its message on this device only, through the
 *     tray's own validation, and loses it when answered.
 *  3. Teach once: one confirmation seals a 'taught' format; its exact match is
 *     auto-added with the check marker; a validated (Teach screen), shared or
 *     model reading never is; the auto-add setting, the ledger currency, the
 *     wording guards and the senderless-tail rule still hold.
 *  4. The capture wiring: only a taught format posts, model output only
 *     pre-fills, and every path keeps the message out of other items.
 */
const fs = require('fs');
const path = require('path');

let pass = 0;
let fail = 0;
function ok(name, condition, detail = '') {
  if (condition) { pass += 1; console.log(`✓ ${name}`); }
  else { fail += 1; console.log(`✗ ${name}${detail ? ` — ${detail}` : ''}`); }
}

const BUILD = path.join(__dirname, 'build');
const req = (name) => require(path.join(BUILD, name));
const ROOT = path.join(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

const possible = req('possible-transaction');
const tray = req('alert-review-tray');
const formats = req('private-alert-formats');
const { createPrivateAlertFormatRuntime } = req('private-alert-format-runtime');
const review = req('private-alert-format-review');
const teaching = req('private-alert-teaching');
const { setActiveCountry } = req('country');
const markets = req('markets');
const policy = req('best-effort-autopost');
const { sanitizeUniversalReviewEvent } = req('generic-review-entry');

const NOW = new Date(2026, 9, 12, 12, 0, 0).getTime();
const configure = (country, currency, exponent = 2) => {
  setActiveCountry(country);
  markets.setLedgerCurrency(currency, exponent);
  markets.setActiveMarket('ZZ');
  policy.setBestEffortAutoPostEnabled(true);
};
const admit = (body, sender, country, ledger, extra = {}) =>
  possible.admitPossibleTransaction(body, sender, { country, ledgerCurrency: ledger, ...extra });

/* ── 1. the catch-all gate ─────────────────────────────────────────────── */
{
  const monzo = admit('£4.35 at Pret A Manger\n☕ Coffee', 'Monzo', 'GB', 'GBP');
  const figure = monzo && monzo.amounts.find((amount) => amount.id === monzo.amountId);
  ok('a minimal wallet push the rules drop is a Possible transaction, its figure proposed',
    !!figure && figure.money.currency === 'GBP' && figure.money.minorUnits === '435' && !figure.currencyAssumed,
    JSON.stringify(monzo));
  const n26 = admit('Du hast 12,49 € bei REWE bezahlt.', null, 'DE', 'EUR', { senderTrust: 'contact' });
  ok('a senderless iPhone message that says money moved is admitted on its own words', !!n26);
  ok('a senderless chat with a price is not', !admit('Pizza was €12.50 tonight, see you there', null, 'DE', 'EUR', { senderTrust: 'contact' }));
  ok('an iPhone contact name is not a bank sender: a friend\'s "sent you" stays out',
    !admit('Sent you £20 for the tickets', 'John Smith', 'GB', 'GBP', { senderTrust: 'contact' }) &&
      !!admit('Sent you £20 for the tickets', 'MONZO', 'GB', 'GBP'));
  const known = admit('تم سحب 100.000 دينار من حسابك ***4821 عبر الصراف الآلي بتاريخ 09/10/2026', 'CAIRO AMMAN', 'JO', 'JOD')?.amounts[0];
  ok('a bare "دينار" in Jordan is the Jordanian dinar, with its three decimals', known?.money.currency === 'JOD' && known.money.minorUnits === '100000' &&
    known.money.exponent === 3 && !known.currencyAssumed, JSON.stringify(known));
  const jod = admit('Withdrawn 100.000 JDs from your account ***4821', 'CAIRO AMMAN', 'JO', 'JOD');
  const dinar = jod && jod.amounts[0];
  ok('a currency word the reader does not know yet still reaches the person, in the ledger currency, marked assumed',
    !!dinar && dinar.money.currency === 'JOD' && dinar.money.minorUnits === '100000' && dinar.money.exponent === 3 && dinar.currencyAssumed,
    JSON.stringify(jod && jod.amounts));
  const bourso = admit('Nouvelle opération : -8,90 € NETFLIX.COM', 'BOURSORAMA', 'FR', 'EUR');
  ok('a minus sign proposes money out and a positive figure',
    !!bourso && bourso.direction === 'debit' && bourso.amounts[0].money.minorUnits === '890', JSON.stringify(bourso));
  for (const [name, body, sender, country, ledger] of [
    ['a multilingual security code', 'mBank: Kod do potwierdzenia płatności 249,00 PLN w ALLEGRO: 33018822. Nie podawaj go nikomu.', 'mBank', 'PL', 'PLN'],
    ['a push TAN', 'Bitte geben Sie den Auftrag frei: Überweisung 120,00 EUR an Anna Schmidt. TAN: 482113', 'Sparkasse', 'DE', 'EUR'],
    ['an English OTP', 'Your OTP for transaction of QAR 560.00 at IKEA DOHA is 884213. Do not share it with anyone.', 'CBQ', 'QA', 'QAR'],
    ['a balance notice', 'Barclays: Your balance for account ending 4821 is £1,204.33 as at 7:00am 10 Oct. Available funds £1,154.33.', 'Barclays', 'GB', 'GBP'],
    ['a low-balance alert', 'Chase: Your available balance in account ending 4821 is $48.22, which is below your $100.00 alert setting.', 'Chase', 'US', 'USD'],
    ['a promotion', 'Jetzt 3,5 % Zinsen aufs Tagesgeld sichern – nur bis 31.10.! Mehr in der App.', 'ING', 'DE', 'EUR'],
    ['a payment request', "Daan stuurt je een Tikkie van € 7,00 voor 'Pizza'. Betaal via de link.", 'Tikkie', 'NL', 'EUR'],
    ['a failed transfer', 'Tu transferencia por S/ 850.00 a la cuenta ****4410 no pudo ser procesada.', 'Interbank', 'PE', 'PEN'],
    ['a future debit', 'Fifth Harbor Bank: A $52.00 transaction will be made on 11/05/2026 on your card ending in 1209.', 'FHBANK', 'US', 'USD'],
    ['a pre-approved loan', 'Pre-approved Personal Loan of Rs.5,00,000 ready for you! Instant disbursal in 10 sec.', 'HDFCBK', 'IN', 'INR'],
    ['a decline', 'A $212.30 transaction at BESTBUY.COM was declined on your card ending in 4821.', 'Chase', 'US', 'USD'],
    ['a pending card hold', 'Pending transaction of $89.00 at QANTAS AIRWAYS on your card ending 4821.', 'NAB', 'AU', 'AUD'],
  ]) ok(`${name} is not a Possible transaction`, !admit(body, sender, country, ledger), body);
  ok('a senderless fraud lure without the reader\'s own tail stays out',
    !admit('Votre virement de 2132.27 eur à bien été pris en compte. Si vous n’avez effectué aucune opération, appelez le 0189', null, 'FR', 'EUR', { senderTrust: 'contact' }));
  for (const [name, body, sender, country, ledger] of [
    ['a UAE alert (launch parser keeps it)', 'Your FAB card 1234 spend: 45.00 AED, Carrefour, 01/11/2026', 'FAB', 'AE', 'AED'],
    ['a shop offer from a business header', 'Get 2 pizzas for $9.99 today only! Reply STOP to opt out', 'DOMINOS', 'US', 'USD'],
    ['a shipping notice', 'Your order of $45.00 has shipped.', 'AMAZON', 'US', 'USD'],
    ['a courier fee lure', 'Your parcel is held: customs fee $12.50 required. Pay at fedex-pay.com', 'FEDEX', 'US', 'USD'],
  ]) ok(`${name} is not a Possible transaction`, !admit(body, sender, country, ledger), body);
  for (const [name, body, sender, country, ledger] of [
    ['a French alert with "Solde en cours"', 'Paiement de 25,00 EUR chez FNAC avec la carte ****4821. Solde en cours: 1200,00 EUR', 'LCL', 'FR', 'EUR'],
    ['a café named TAN', 'Card ****4821 purchase of £3.40 at TAN CAFE', 'Barclays', 'GB', 'GBP'],
    ['a dated purchase with an auth code', 'Barclays: Purchase of £12.00 at BOOTS on 01/11/2026 with card ****4821. Auth code 448812', 'Barclays', 'GB', 'GBP'],
  ]) ok(`${name} still reaches the person`, !!admit(body, sender, country, ledger), body);
  const sodimac = admit('Chase: Purchase of $23.450 made with your card ending 7731 at SODIMAC on 06/10/2026.', 'Chase', 'US', 'USD');
  ok('a figure in a currency the text does not name is shown but never pre-selected for one tap',
    !!sodimac && sodimac.amountId === null && sodimac.amounts.some((amount) => amount.currencyAssumed), JSON.stringify(sodimac && sodimac.amounts));
  ok('a BNPL provider restating a bank charge stays out',
    !admit('Your Tabby payment of AED 49.75 was successful.', 'Tabby', 'AE', 'AED'));
}

/* ── 2. the tray keeps the message on this device, and only for a question ── */
{
  const reading = admit('Du hast 12,49 € bei REWE bezahlt.', 'N26', 'DE', 'EUR');
  const event = possible.possibleTransactionEvent(reading);
  ok('the Possible event is an open question: status and direction unknown, money only from the text',
    event.status === 'unknown' && event.direction === 'unknown' && event.amount.evidence === 'explicit' &&
      event.amount.value.minorUnits === '1249' && !!sanitizeUniversalReviewEvent(event), JSON.stringify(event.amount));
  const aiPrior = { ...event, family: 'purchase', direction: 'debit', issues: ['ai-proposed'] };
  ok('a model (or learned) pre-fill stays exactly as it was; the Possible item only adds the message',
    possible.possibleTransactionEvent(reading, aiPrior) === aiPrior &&
      possible.possibleTransactionEvent(reading, { ...event, direction: 'debit' }).direction === 'unknown');
  // Two bare figures with no role word: the language packs now read "Доступно" as the balance, so a
  // Kaspi purchase with it has a principal and is no longer an example of this.
  const two = possible.possibleTransactionEvent(admit('MAGNUM CASH&CARRY 4 590 ₸, 182 310 ₸', 'Kaspi', 'KZ', 'KZT'));
  ok('two figures and no principal: the person chooses among exactly those',
    two.amount.evidence === 'ambiguous' && two.amount.alternatives.length === 2, JSON.stringify(two.amount));
  const source = { v: 1, text: 'Du hast 12,49 € bei REWE bezahlt.', sender: 'N26' };
  const item = tray.prepareUniversalReviewAlert({ id: 'possible_review_id_0001', sourceKey: 'possible_review_key_001',
    observedAt: NOW, channel: 'inbox', event, possible: source });
  ok('a Possible item keeps exactly its validated message and sender', JSON.stringify(item && item.possible) === JSON.stringify(source));
  const state = tray.admitPreparedReviewAlerts(tray.emptyAlertReviewTray(), [item], NOW).state;
  const reloaded = tray.normalizeAlertReviewTray(JSON.parse(JSON.stringify(state)), NOW + 1000);
  ok('the message survives an encrypted save and reload of the tray',
    reloaded.pending.length === 1 && tray.isPossibleTransactionReview(reloaded.pending[0]) &&
      reloaded.pending[0].possible.text === source.text);
  const resolved = tray.resolveReviewAlert(reloaded, item.id, 'added', NOW + 2000);
  const after = resolved.state ?? resolved;
  ok('answering it leaves a tombstone with no text', !JSON.stringify(after).includes('REWE') && after.pending.length === 0,
    JSON.stringify(after).slice(0, 300));
  const informational = tray.prepareUniversalReviewAlert({ id: 'possible_review_id_0002', sourceKey: 'possible_review_key_002',
    observedAt: NOW, channel: 'inbox', event: { ...event, status: 'informational' }, possible: source });
  ok('an information item never keeps a message', !!informational && informational.possible === undefined);
  for (const [name, value] of [
    ['an extra key', { ...source, extra: 1 }], ['a control character', { ...source, text: 'a\u0007b' }],
    ['an oversized text', { ...source, text: 'x'.repeat(1001) }], ['a long sender', { ...source, sender: 'S'.repeat(81) }],
  ]) ok(`a stored message with ${name} is dropped, not the item`, tray.validatePossibleTransactionSource(value) === null);
  ok('a senderless message is kept with a null sender',
    JSON.stringify(tray.validatePossibleTransactionSource({ v: 1, text: 'x', sender: null })) === JSON.stringify({ v: 1, text: 'x', sender: null }));
}

/* ── 3. teach once ─────────────────────────────────────────────────────── */
const deviceRuntime = () => {
  let secret = null;
  const runtime = createPrivateAlertFormatRuntime({ isNative: () => true, readSecret: async () => secret,
    writeSecret: async (value) => { secret = value; }, removeSecret: async () => { secret = null; },
    randomBytes: async () => new Uint8Array(32).map((_, i) => (i * 41 + 5) & 255) });
  runtime.activate({ version: 1, templates: [] });
  return runtime;
};
const teachInput = (body, sender, country, amount, direction, merchant = '') => {
  const choice = teaching.privateTeachingChoices(body, country, sender).money.find((row) => row.selectable && row.money.minorUnits === amount);
  return teaching.buildPrivateTeachingInput({ source: body, sender, choiceId: choice.id, direction, merchant, date: '', country, now: NOW });
};
const context = (country) => ({ country, routedMarket: null });

const suites = [];
suites.push((async () => {
  configure('DE', 'EUR');
  const runtime = deviceRuntime();
  const built = teachInput('Du hast 12,49 € bei REWE bezahlt.', 'N26', 'DE', '1249', 'debit', 'REWE');
  const taught = await runtime.prepareTaught(built.input);
  ok('one confirmation in Review seals a taught format', taught.ok && taught.template.status === 'taught' &&
    taught.template.validatedSampleDigest === null && formats.isValidPrivateAlertFormatStore({ version: 1, templates: [taught.template] }));
  runtime.activate({ version: 1, templates: [taught.template] });
  const next = 'Du hast 37,10 € bei REWE bezahlt.';
  const match = await runtime.read(next, 'N26', NOW, context('DE'));
  const row = match && review.privateAlertFormatPosting(next, 'N26', NOW, match, context('DE'));
  ok('the next exact match is auto-added, marked "Auto-added — check", linked to its format',
    match && match.autoAdd === true && row && row.amountFils === 3710 && row.currency === 'EUR' && row.type === 'expense' &&
      row.merchant === 'REWE' && row.bestEffort && row.bestEffort.format === 'universal:purchase:debit' &&
      row.learnedFormatId === taught.template.id && row.raw === '', JSON.stringify(row));
  ok('another sender in the same layout is not that format', !(await runtime.read(next, 'DKB', NOW, context('DE'))));
  ok('changed fixed words ("erhalten", money in) are not that format',
    !(await runtime.read('Du hast 37,10 € bei REWE erhalten.', 'N26', NOW, context('DE'))));
  const otherPayee = await runtime.read('Du hast 37,10 € bei LIDL bezahlt.', 'N26', NOW, context('DE'));
  ok('the taught payee slot reads a new payee', otherPayee && otherPayee.fields.merchant === 'LIDL');
  policy.setBestEffortAutoPostEnabled(false);
  ok('with auto-add switched off the match waits in Review', review.privateAlertFormatPosting(next, 'N26', NOW, match, context('DE')) === null);
  policy.setBestEffortAutoPostEnabled(true);
  configure('DE', 'USD');
  ok('money in another currency than the ledger waits in Review', review.privateAlertFormatPosting(next, 'N26', NOW, match, context('DE')) === null);
  configure('DE', 'EUR');
  ok('a copied or forged match object is not trusted',
    review.privateAlertFormatPosting(next, 'N26', NOW, { ...match }, context('DE')) === null &&
      review.privateAlertFormatPosting(next, 'N26', NOW, { kind: 'prefill', fields: match.fields, templateId: match.templateId, autoAdd: true }, context('DE')) === null);
  ok('the AE/SA launch markets keep their parser: no learned auto-add there',
    (await runtime.read(next, 'N26', NOW, { country: 'AE', routedMarket: 'AE' })) === null);
  ok('the stored formats that read a message are all found, to supersede on a new confirmation',
    JSON.stringify((await runtime.matchingIds(next, 'N26', NOW, context('DE'))).map((row) => [row.id, row.fields.amountMinor])) ===
      JSON.stringify([[taught.template.id, 3710]]));
})());

suites.push((async () => {
  // Upgrade safety: a format taught on the Teach screen (two samples, validated) keeps pre-filling only.
  configure('DE', 'EUR');
  const runtime = deviceRuntime();
  const built = teachInput('Du hast 12,49 € bei REWE bezahlt.', 'N26', 'DE', '1249', 'debit');
  const draft = await runtime.prepare(built.input);
  runtime.activate({ version: 1, templates: [] });
  const validated = await runtime.validate(draft.template, 'Du hast 22,49 € bei REWE bezahlt.', 'N26', { now: NOW, country: 'DE' });
  runtime.activate({ version: 1, templates: [validated.template] });
  const next = 'Du hast 37,10 € bei REWE bezahlt.';
  const match = await runtime.read(next, 'N26', NOW, context('DE'));
  ok('an existing validated format still pre-fills Review and never auto-adds',
    validated.ok && match && match.autoAdd === false && review.privateAlertFormatPosting(next, 'N26', NOW, match, context('DE')) === null &&
      !!review.privateAlertFormatReviewEvent(next, 'N26', NOW, match, context('DE')));
  ok('formats keep the same v1 record (no new stored field), so existing seals still verify',
    validated.template.v === 1 && Object.keys(validated.template).length === 16 &&
      formats.normalizePrivateAlertFormatStore({ version: 1, templates: [validated.template] }).templates.length === 1);
})());

suites.push((async () => {
  // Wording guards and the senderless rule apply to learned auto-add too.
  configure('FR', 'EUR');
  const runtime = deviceRuntime();
  const body = 'Paiement de 23,40 EUR chez CARREFOUR avec la carte ****4821.';
  const taught = await runtime.prepareTaught(teachInput(body, '', 'FR', '2340', 'debit').input);
  runtime.activate({ version: 1, templates: [taught.template] });
  const withTail = 'Paiement de 33,40 EUR chez CARREFOUR avec la carte ****4821.';
  const match = await runtime.read(withTail, '', NOW, context('FR'));
  ok('a senderless taught format posts only a message that names the reader\'s masked tail',
    taught.ok && match && !!review.privateAlertFormatPosting(withTail, '', NOW, match, context('FR')));
  const plain = await (async () => {
    const r = deviceRuntime();
    const t = await r.prepareTaught(teachInput('Du hast 12,49 € bei REWE bezahlt.', '', 'DE', '1249', 'debit').input);
    r.activate({ version: 1, templates: [t.template] });
    configure('DE', 'EUR');
    const m = await r.read('Du hast 37,10 € bei REWE bezahlt.', '', NOW, context('DE'));
    return { m, row: m && review.privateAlertFormatPosting('Du hast 37,10 € bei REWE bezahlt.', '', NOW, m, context('DE')) };
  })();
  ok('a senderless match with no tail waits in Review, pre-filled', !!plain.m && plain.row === null);
  const payer = await (async () => {
    const r = deviceRuntime();
    configure('US', 'USD');
    const t = await r.prepareTaught(teachInput('You have received USD 34.50 from your friend\'s Visa ending 5521 on 05/10/2026. Ref 7781', '', 'US', '3450', 'credit').input);
    if (!t.ok) return { taught: t };
    r.activate({ version: 1, templates: [t.template] });
    const body = 'You have received USD 44.50 from your friend\'s Visa ending 5521 on 05/10/2026. Ref 7781';
    const m = await r.read(body, '', NOW, context('US'));
    return { taught: t, m, row: m && review.privateAlertFormatPosting(body, '', NOW, m, context('US')) };
  })();
  ok('a senderless credit naming someone else\'s card tail is never auto-added', !payer.row, JSON.stringify(payer.taught && payer.taught.reason));
  // The posting safety rule every route shares (isUnaccountedDebit, best-effort-autopost.ts) binds a
  // taught format too: a payee's masked tail beside a "wasn't you? call" hook is not the reader's.
  const unaccounted = await (async () => {
    const r = deviceRuntime();
    configure('GB', 'GBP');
    const t = await r.prepareTaught(teachInput('You sent £500.00 to account XXXX1234. If this wasn\'t you call 0800 000 0000.', '', 'GB', '50000', 'debit').input);
    if (!t.ok) return { taught: t };
    r.activate({ version: 1, templates: [t.template] });
    const body = 'You sent £900.00 to account XXXX1234. If this wasn\'t you call 0800 000 0000.';
    const m = await r.read(body, '', NOW, context('GB'));
    return { taught: t, m, row: m && review.privateAlertFormatPosting(body, '', NOW, m, context('GB')) };
  })();
  ok('a senderless taught debit whose only tail is the payee\'s, beside a callback hook, waits in Review',
    unaccounted.taught.ok && !!unaccounted.m && unaccounted.row === null, JSON.stringify(unaccounted.taught.reason ?? unaccounted.row));
  const phone = await (async () => {
    const r = deviceRuntime();
    configure('GB', 'GBP');
    const t = await r.prepareTaught(teachInput('You\'ve received £350.00 from J SMITH. Reference: RENT SHARE', '+447700900123', 'GB', '35000', 'credit').input);
    if (!t.ok) return { taught: t };
    r.activate({ version: 1, templates: [t.template] });
    const body = 'You\'ve received £950.00 from J SMITH. Reference: RENT SHARE';
    const m = await r.read(body, '+447700900123', NOW, context('GB'));
    return { taught: t, m, row: m && review.privateAlertFormatPosting(body, '+447700900123', NOW, m, context('GB')) };
  })();
  ok('a credit taught from a phone-number sender is never auto-added without the reader\'s own tail',
    phone.taught.ok && !!phone.m && phone.row === null, JSON.stringify(phone.taught.reason ?? phone.row));
  ok('a wording guard (security code, request, failure) refuses learned auto-add',
    possible.possibleTransactionRefusal('Du hast 37,10 € bei REWE bezahlt. Code: 448812', 'N26', { country: 'DE' }) &&
      possible.possibleTransactionRefusal('Zahlung über 34,90 € an Zalando SE fehlgeschlagen.', 'PayPal', { country: 'DE' }));
})());

/* ── 4. capture wiring (source contracts) ─────────────────────────────── */
{
  const capture = read('src/lib/auto-import.ts');
  const history = read('src/lib/ios-history-import.ts');
  const local = read('src/lib/local-message-record.ts');
  const reviewSource = read('src/lib/private-alert-format-review.ts');
  const posting = reviewSource.slice(reviewSource.indexOf('export function privateAlertFormatPosting'));
  ok('learned auto-add reads only the private-format session, never the model session',
    /const match = await privateFormatSession\.read\(body, sender, ts, formatContext\);\s*if \(!match\?\.autoAdd\) return null;\s*const posting = privateAlertFormatPosting\(/.test(capture) &&
      !/aiReviewSession[\s\S]{0,200}privateAlertFormatPosting/.test(capture) &&
      /(?:const|let) posting = match\?\.autoAdd\s*\? privateAlertFormatPosting\(/.test(history) &&
      /(?:const|let) posting = match\?\.autoAdd \? privateAlertFormatPosting\(/.test(local));
  ok('the posting decision requires a trusted taught match and reads no model output',
    /match\.autoAdd !== true/.test(posting) && /privateAlertFormatReviewEvent\(source, sender, observedAt, match, context\)/.test(posting) &&
      !/ai-alert-reader|aiReview|ai-proposed/.test(posting) && /bestEffortAutoPostEnabled\(\)/.test(posting));
  ok('a model reading only pre-fills the Possible item (it is the prior, never the posting)',
    /possibleTransactionEvent\(reading, prior\)/.test(capture) && /possibleTransactionEvent\(reading, priorEvent\)/.test(history) &&
      /possibleTransactionEvent\(reading, prior\?\.event \?\? null\)/.test(local));
  ok('only the Possible item carries message text into the tray',
    /\.\.\.\(universal && possibleSource \? \{ possible: possibleSource \} : \{\}\)/.test(capture) &&
      /possible: \{ v: 1, text: record\.text, sender: sender \|\| null \}/.test(history) &&
      /possible: \{ v: 1, text: envelope\.text, sender: sender \|\| null \}/.test(local));
  ok('a held credit made informational never keeps the message',
    /decision\.candidate\.event\.status === 'unknown'\)\) possibleSource = null;/.test(capture));
  ok('a message already answered or waiting in Review is never auto-added by a taught format',
    /knownReviewSourceKeys\.has\(canonicalCaptureSourceKey\(identity\.sourceKey, ts\)\)/.test(capture) &&
      /const answered = knownReviewSources\.has\(canonicalCaptureSourceKey\(identity\.sourceKey, observedAt\)\);/.test(history) &&
      /if \(posting && !answered\) \{/.test(history));
  ok('a learned push requires an authorized app and sender and cannot override a held card payment',
    /!p && !heldPayment && autoAuthorized && \(learnedPush = confirmed \?\? \(sender \? await readLearnedPosting\(/.test(capture));
}

Promise.all(suites).then(() => {
  console.log(`\nteach-once: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}, (error) => { console.error(error); process.exit(1); });
