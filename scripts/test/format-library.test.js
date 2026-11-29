/**
 * Shared format library (format-library.ts and its runtime).
 *
 *  1. Privacy: no PII survives into anything that can leave the phone
 *     (adversarial names, merchants, IBANs, phone numbers, Arabic names), and
 *     a skeleton held by fewer than N phones cannot be opened.
 *  2. Threshold sealing: debit N = 3, credit N = 5, tampering.
 *  3. Matching on a new phone: same sender, market and currency only.
 *  4. The device store: three distinct proofs, re-scans, demotion, votes.
 *  5. Runtime: a freshly approved library match posts after every veto,
 *     lower-confidence matches remain in Review, a balance contradiction
 *     demotes the layout, and a real capture pass contributes proofs.
 *  6. The network edge: signed wire fields, silent failures, no URL no calls.
 *  7. Wiring (source contracts).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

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

const fl = req('format-library');
const flRuntime = req('format-library-runtime');
const ti = req('template-induction');
const tiRuntime = req('template-induction-runtime');
const { createPrivateAlertFormatRuntime } = req('private-alert-format-runtime');
const formatRuntime = req('private-alert-format-runtime');
const review = req('private-alert-format-review');
const { setActiveCountry } = req('country');
const markets = req('markets');
const policy = req('best-effort-autopost');

const configure = (country, currency, exponent = 2) => {
  setActiveCountry(country); markets.setLedgerCurrency(currency, exponent); markets.setActiveMarket('ZZ');
  policy.setBestEffortAutoPostEnabled(true);
};
const keyed = (domain, value) => crypto.createHmac('sha256', 'test-device-key').update(`${domain}\0${value}`).digest('hex');
/** The public literal digest a pattern would hold for a word (folded as the tokeniser folds it). */
const literal = (word) => `w${crypto.createHash('sha256').update(`wafra-format-library-v1\0literal\0${word.normalize('NFC').toLowerCase()}`).digest('hex').slice(0, 12)}`;
const T0 = new Date(2026, 8, 1, 9, 0, 0).getTime();
const hour = 3600e3;
const pln = (minor) => `${String(Math.floor(minor / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},${String(minor % 100).padStart(2, '0')}`;

/** Messages through real induction (keyed digests): returns the store and the payee gap of each message. */
function induce(messages, currency) {
  const store = ti.observeInductionMessages(ti.emptyTemplateInductionStore(), messages.map((m, i) => ({ ...m, observedAt: m.observedAt ?? T0 + i * hour })),
    keyed, { currency }).store;
  return messages.map((m) => ti.inductionTemplateGap(store, m, keyed, { currency })?.gap ?? null);
}
const build = (source, options = {}) => fl.buildLibraryPattern({ source, sender: 'PKOBP', market: 'PL', currency: 'PLN', gap: null,
  amountSlot: 0, balanceSlot: null, direction: 'debit', ...options });
/** No token of the pattern is the digest of any of these words, and its JSON holds none of them. */
const clean = (pattern, words) => {
  const json = JSON.stringify(pattern);
  const leaks = words.flatMap((w) => w.split(/[\s،,.]+/u).filter(Boolean)).filter((w) => pattern.t.includes(literal(w)) || json.includes(w));
  return { ok: leaks.length === 0 && pattern.t.every((t) => /^(?:w[a-f0-9]{12}|[$DTA#MGN])$/u.test(t)), leaks };
};

/* ── 1. Privacy ─────────────────────────────────────────────────────── */
{
  configure('PL', 'PLN');
  // Varying merchants become the payee gap of the phone's own template.
  const shops = ['BIEDRONKA', 'ZABKA SKLEP', 'LIDL POLSKA', 'Kawiarnia Ania Nowak'];
  let bal = 500000;
  const purchases = shops.map((shop, i) => { const amt = 1234 + i * 777; bal -= amt;
    return { source: `PKO: Płatność kartą *4821 na kwotę ${pln(amt)} PLN w ${shop}. Dostępne środki: ${pln(bal)} PLN`, sender: 'PKOBP' }; });
  const gaps = induce(purchases, 'PLN');
  const patterns = purchases.map((m, i) => build(m.source, { gap: gaps[i], balanceSlot: 1 }));
  const audit = clean(patterns[3], shops);
  ok('merchant and person names that vary become the payee slot, never a literal', patterns.every(Boolean) && patterns[3].t.includes('G') && audit.ok,
    JSON.stringify(audit.leaks));
  ok('every message of the layout gives the identical pattern (static literals only)', new Set(patterns.map(fl.libraryPatternId)).size === 1);

  // Greeting names (English and Arabic) are one N slot.
  const dear = ['AHMED KHAN', 'Maria Garcia Lopez'].map((name) => build(`Dear ${name}, your card *4821 was charged PLN 45,00 at shop. Thank you`));
  ok('a greeting name is the N slot, and two customers give one pattern', dear.every(Boolean) && dear[0].t.includes('N') &&
    fl.libraryPatternId(dear[0]) === fl.libraryPatternId(dear[1]) && clean(dear[0], ['AHMED', 'KHAN', 'Maria', 'Garcia']).ok);
  configure('EG', 'EGP');
  const arabic = ['محمد العتيبي', 'فاطمة الزهراء'].map((name) => fl.buildLibraryPattern({ source: `عزيزي ${name}، تم خصم 250.00 جنيه من بطاقتك *4821 لدى متجر. الرصيد 1,200.00 جنيه`,
    sender: 'CIB', market: 'EG', currency: 'EGP', gap: null, amountSlot: 0, balanceSlot: 1, direction: 'debit' }));
  ok('an Arabic greeting name is the N slot, and two customers give one pattern', arabic.every(Boolean) &&
    fl.libraryPatternId(arabic[0]) === fl.libraryPatternId(arabic[1]) && clean(arabic[0], ['محمد', 'العتيبي', 'فاطمة', 'الزهراء']).ok,
    JSON.stringify(arabic[0]?.t));
  configure('PL', 'PLN');

  // Identifiers refuse the whole message.
  const refused = [
    'PKO: Przelew 120,00 PLN na rachunek PL61 1090 1014 0000 0712 1981 2874 od JAN. Saldo 900,00 PLN',
    'PKO: Transfer 120,00 PLN to GB82WEST12345698765432 done. Balance 900,00 PLN',
    'PKO: Payment 50,00 PLN to jan.kowalski@example.com. Balance 900,00 PLN',
    'PKO: Payment 50,00 PLN. Details: https://pko.example/x?id=1. Balance 900,00 PLN',
    'PKO: Payment 50,00 PLN. Details www.pko-alert.com. Balance 900,00 PLN',
  ];
  ok('IBANs (spaced or not), e-mail addresses and links refuse the pattern', refused.every((s) => build(s) === null),
    JSON.stringify(refused.map((s) => !!build(s))));
  // Phone numbers and references are typed slots: no digit can leave.
  const phone = build('PKO: BLIK 75,00 PLN do +48 601 234 567 zrealizowany. Kod ref 99812. Saldo 1 000,00 PLN', { balanceSlot: 1 });
  ok('a phone number and a reference are number slots; the pattern holds no digit outside hex digests', !!phone &&
    phone.t.filter((t) => t === '#').length >= 4 && !phone.t.some((t) => /^\d/u.test(t)) && clean(phone, ['601', '234', '567', '99812']).ok);
  // Senders that could be a person.
  ok('no sender, a transport label, a contact name, a phone-number or e-mail sender builds nothing',
    [null, '', 'Wafra Notification', 'Wafra Automation', 'Anna Nowak', '+48601234567', '0501234567', 'alerts@bank.pl']
    .every((sender) => build('PKO: Płatność 10,00 PLN w SKLEP. Saldo 1 000,00 PLN', { sender }) === null));
  ok('the UAE and Saudi launch markets never build a pattern', ['AE', 'SA'].every((market) =>
    fl.buildLibraryPattern({ source: 'Purchase of AED 10.00 at SHOP. Avl bal AED 100.00', sender: 'ADCB', market, currency: 'AED', gap: null,
      amountSlot: 0, balanceSlot: 1, direction: 'debit' }) === null));

  // A static personal word (own name without a greeting) is a literal on
  // one phone, so the pattern is unique to that person: fewer than N
  // contributions never open, and three people with different names never do.
  const own = ['ANNA NOWAK', 'PIOTR ZIELINSKI', 'OLGA WISNIEWSKA'].map((name) =>
    build(`PKO ${name}: Płatność kartą *4821 na kwotę 12,00 PLN. Saldo 300,00 PLN`, { balanceSlot: 1 }));
  const sealed = own.map((p, i) => fl.sealLibraryContribution(p, 'balance', 10 + i));
  const sameName = [11, 12].map((x) => fl.sealLibraryContribution(own[0], 'balance', x));
  ok('three people whose layout carries their own name give three tags: none can be opened',
    new Set(sealed.map((c) => c.tag)).size === 3 && sealed.every((c) => fl.openLibraryContribution(sealed, c.box, c.tag) === null));
  ok('two phones of the same person-specific layout cannot open it either (N = 3)',
    fl.openLibraryContribution([sealed[0], ...sameName.slice(0, 1)], sealed[0].box, sealed[0].tag) === null);
  ok('a contribution never carries the pattern in clear: box is ciphertext, keys are fixed', sealed.every((c) =>
    Object.keys(c).sort().join() === 'box,d,k,m,s,stag,tag,v,x,y' && !c.box.includes(Buffer.from('PKO').toString('hex'))));
}

/* ── 2. Threshold sealing ───────────────────────────────────────────── */
{
  const debit = build('PKO: Płatność kartą *4821 na kwotę 12,00 PLN w SKLEP. Saldo 300,00 PLN', { balanceSlot: 1 });
  const credit = { ...debit, d: 'credit' };
  const d = [3, 70, 140, 250].map((x) => fl.sealLibraryContribution(debit, 'balance', x));
  const c = [3, 70, 140, 250, 9, 99].map((x) => fl.sealLibraryContribution(credit, 'taught', x));
  ok('a debit pattern opens with 3 distinct phones and not with 2', !!fl.openLibraryContribution(d.slice(0, 3), d[0].box, d[0].tag) &&
    !!fl.openLibraryContribution(d.slice(1), d[0].box, d[0].tag) && fl.openLibraryContribution(d.slice(0, 2), d[0].box, d[0].tag) === null);
  ok('a credit pattern needs 5', fl.openLibraryContribution(c.slice(0, 4), c[0].box, c[0].tag) === null &&
    fl.openLibraryContribution(c.slice(0, 5), c[0].box, c[0].tag)?.id === c[0].tag);
  ok('the same skeleton both ways shares stag, not tag', d[0].stag === c[0].stag && d[0].tag !== c[0].tag);
  const swapped = fl.sealLibraryContribution({ ...debit, a: 1, b: 0 }, 'balance', 3);
  ok('amount and balance slots swapped share stag too, so the server sees the conflict', swapped.stag === d[0].stag && swapped.tag !== d[0].tag);
  const tampered = { ...d[1], y: d[1].y.replace(/^../u, (b) => (Number.parseInt(b, 16) ^ 1).toString(16).padStart(2, '0')) };
  ok('a tampered share opens nothing', fl.openLibraryContribution([d[0], tampered, d[2]], d[0].box, d[0].tag) === null);
  const secret = new Uint8Array(32).fill(7);
  ok('an install\'s share point is fixed per pattern and in 1..255', fl.libraryShareX(secret, d[0].tag) === fl.libraryShareX(secret, d[0].tag) &&
    fl.libraryShareX(secret, d[0].tag) >= 1 && fl.libraryShareX(secret, d[0].tag) <= 255);
  ok('server and phone agree: the Worker fixtures open here', (() => {
    const fx = JSON.parse(read('format-library-server/test/fixtures.json'));
    return fl.openLibraryContribution(fx.debit.contributions.slice(0, 3), fx.debit.contributions[0].box, fx.debit.contributions[0].tag)?.id === fx.debit.pattern.id;
  })());
}

/* ── 3. Matching on a new phone ─────────────────────────────────────── */
let published;
{
  configure('PL', 'PLN');
  const shops = ['BIEDRONKA', 'ZABKA', 'LIDL'];
  let bal = 400000;
  const msgs = shops.map((shop, i) => { const amt = 999 + i * 101; bal -= amt;
    return { source: `PKO: Płatność kartą *4821 na kwotę ${pln(amt)} PLN w ${shop}. Dostępne środki: ${pln(bal)} PLN`, sender: 'PKOBP' }; });
  const gap = induce(msgs, 'PLN')[2];
  const pattern = build(msgs[2].source, { gap, balanceSlot: 1 });
  const shares = [5, 6, 7].map((x) => fl.sealLibraryContribution(pattern, 'balance', x));
  published = fl.openLibraryContribution(shares, shares[0].box, shares[0].tag);
  const fresh = 'PKO: Płatność kartą *4821 na kwotę 57,30 PLN w ROSSMANN DROGERIA. Dostępne środki: 2 000,00 PLN';
  const m = fl.matchLibraryPattern(fresh, 'PKOBP', [published], { market: 'PL', currency: 'PLN' });
  ok('a new phone reads its first message of that bank: amount, direction, payee', m.kind === 'match' && m.fields.amountMinor === 5730 &&
    m.fields.direction === 'debit' && m.fields.merchant === 'ROSSMANN DROGERIA', JSON.stringify(m));
  ok('same sender only: another sender, a senderless or phone-number sender gets nothing',
    ['PKO', 'MBANK', '', null, '+48601234567'].every((s) => fl.matchLibraryPattern(fresh, s, [published], { market: 'PL', currency: 'PLN' }).kind === 'none'));
  ok('same market and ledger currency only', fl.matchLibraryPattern(fresh, 'PKOBP', [published], { market: 'CZ', currency: 'PLN' }).kind === 'none' &&
    fl.matchLibraryPattern(fresh, 'PKOBP', [published], { market: 'PL', currency: 'EUR' }).kind === 'none' &&
    fl.matchLibraryPattern(fresh, 'PKOBP', [published], { market: 'AE', currency: 'PLN' }).kind === 'none');
  ok('a different wording (a credit verb) does not fit the debit pattern',
    fl.matchLibraryPattern('PKO: Wpływ kartą *4821 na kwotę 57,30 PLN od ROSSMANN. Dostępne środki: 2 000,00 PLN', 'PKOBP', [published],
      { market: 'PL', currency: 'PLN' }).kind === 'none');
  const both = [published, { ...published, d: 'credit' }].map((p) => ({ ...p, id: fl.libraryPatternId(p) }));
  ok('two downloaded patterns that read a message differently give nothing',
    fl.matchLibraryPattern(fresh, 'PKOBP', both, { market: 'PL', currency: 'PLN' }).kind === 'none');
  ok('a downloaded pattern whose id is not its content is dropped', fl.validatePublishedLibraryPattern({ ...published, a: 1, b: 0 }) === null &&
    fl.validatePublishedLibraryPattern(published)?.id === published.id && fl.validatePublishedLibraryPattern({ ...published, extra: 1 }) === null);
}
const approved = { ...published, n: 10, hv: 10 };

/* ── 4. The device store ────────────────────────────────────────────── */
{
  const p = build('PKO: Płatność kartą *4821 na kwotę 12,00 PLN w SKLEP. Saldo 300,00 PLN', { balanceSlot: 1 });
  let s = fl.emptyFormatLibraryStore();
  s = fl.recordLibraryProof(s, p, 'balance', T0);
  s = fl.recordLibraryProof(s, p, 'balance', T0);
  s = fl.recordLibraryProof(s, p, 'balance', T0 + hour);
  ok('a re-scan of the same message never counts twice; two messages are not enough', fl.libraryOutbox(s).length === 0 && s.pending[0].ts.length === 2);
  s = fl.recordLibraryProof(s, p, 'balance', T0 + 2 * hour);
  ok('three distinct proved messages queue the pattern', fl.libraryOutbox(s).length === 1);
  const sent = fl.markLibrarySent(s, [fl.libraryOutbox(s)[0].id], T0);
  ok('a sent pattern is never queued again', fl.libraryOutbox(fl.recordLibraryProof(sent, p, 'balance', T0 + 9 * hour)).length === 0);
  const own = fl.demoteLibraryPattern(s, fl.libraryPatternId(p), 'balance');
  ok('demoting an own unsent pattern drops it and sends no vote', own.pending.length === 0 && own.votes.length === 0 && own.demoted.length === 1);
  let dl = fl.replaceLibraryPatterns(fl.emptyFormatLibraryStore(), [published, { junk: 1 }], [], T0);
  ok('downloads are re-validated', dl.patterns.length === 1 && dl.fetchedAt === T0);
  dl = fl.demoteLibraryRows(dl, [{ learnedFormatId: `lb_${published.id}` }, { learnedFormatId: 'pf_' + 'a'.repeat(64) }]);
  ok('undo or correction of a row a library pattern added demotes it and queues a vote', dl.demoted.includes(published.id) &&
    dl.votes.length === 1 && dl.votes[0].r === 'correction');
  ok('a demoted pattern is not brought back by the next download', fl.replaceLibraryPatterns(dl, [published], [], T0 + 1).patterns.length === 0);
  ok('a revoked pattern is dropped by the next download', fl.replaceLibraryPatterns(fl.emptyFormatLibraryStore(), [published], [published.id], T0).patterns.length === 0);
  ok('a malformed store normalises to empty; a valid one round-trips', JSON.stringify(fl.normalizeFormatLibraryStore({ version: 2 })) ===
    JSON.stringify(fl.emptyFormatLibraryStore()) && JSON.stringify(fl.normalizeFormatLibraryStore(JSON.parse(JSON.stringify(dl)))) === JSON.stringify(dl));
  ok('fetch buckets are two-hex prefixes, de-duplicated', JSON.stringify(fl.libraryFetchPrefixes(['ab'.padEnd(64, '0'), 'ab'.padEnd(64, '1'), 'zz'])) === '["ab"]');
}

/* ── 5. Runtime ─────────────────────────────────────────────────────── */
const suites = [];
suites.push((async () => {
  configure('PL', 'PLN');
  let secret = null;
  const device = createPrivateAlertFormatRuntime({
    isNative: () => true, readSecret: async () => secret, writeSecret: async (v) => { secret = v; },
    removeSecret: async () => { secret = null; }, randomBytes: async () => new Uint8Array(32).map((_, i) => (i * 29 + 3) & 255),
  });
  device.activate({ version: 1, templates: [] });
  // The library installs its matcher in the shared runtime; drive this
  // isolated runtime with the same matcher function.
  const store = fl.replaceLibraryPatterns(fl.emptyFormatLibraryStore(), [approved], [], Date.now());
  flRuntime.activateFormatLibrary(store, true);
  device.setLibraryMatcher((source, sender, opts) =>
    fl.matchLibraryPattern(source, sender, flRuntime.activeFormatLibrary().patterns.filter((p) => !flRuntime.activeFormatLibrary().demoted.includes(p.id)),
      { market: opts.country, currency: markets.pinnedLedgerCurrencyCode() }));
  const context = { country: 'PL' };
  const at = T0 + 30 * 24 * hour;
  const fresh = 'PKO: Płatność kartą *4821 na kwotę 57,30 PLN w ROSSMANN. Dostępne środki: 2 000,00 PLN';
  const match = await device.read(fresh, 'PKOBP', at, context);
  const posted = match ? review.privateAlertFormatPosting(fresh, 'PKOBP', at, match, context) : null;
  ok('an approved library match posts as lb_ + id with the usual auto-added marker', !!match && match.templateId === `lb_${published.id}` &&
    match.autoAdd && !match.induced && !!posted && posted.amountFils === 5730 && posted.type === 'expense' && !!posted.bestEffort &&
    !policy.isCheckingMarker(posted.bestEffort) && posted.learnedFormatId === `lb_${published.id}`, JSON.stringify(posted && { a: posted.amountFils, t: posted.type }));
  ok('the launch markets never read a library pattern', (await device.read(fresh, 'PKOBP', at, { country: 'PL', routedMarket: 'AE' })) === null);
  const code = 'PKO: Płatność kartą *4821 na kwotę 57,30 PLN w Kod 123456. Dostępne środki: 2 000,00 PLN';
  const codeMatch = await device.read(code, 'PKOBP', at, context);
  ok('existing vetoes still apply first: a one-time-code message is never added', !codeMatch ||
    review.privateAlertFormatPosting(code, 'PKOBP', at, codeMatch, context) === null);
  const future = 'PKO: Płatność kartą *4821 na kwotę 57,30 PLN w ROSSMANN 01.12.2027. Dostępne środki: 2 000,00 PLN';
  const futureMatch = await device.read(future, 'PKOBP', at, context);
  ok('a future-dated message is never added', !futureMatch || review.privateAlertFormatPosting(future, 'PKOBP', at, futureMatch, context) === null);
  policy.setBestEffortAutoPostEnabled(false);
  ok('the auto-add switch off keeps library matches in Review', review.privateAlertFormatPosting(fresh, 'PKOBP', at, match, context) === null);
  policy.setBestEffortAutoPostEnabled(true);
  flRuntime.noteFormatLibraryContradiction(match.templateId);
  ok('a balance veto demotes the pattern at once: nothing matches afterwards, a vote is queued', flRuntime.activeFormatLibrary().demoted.includes(published.id) &&
    flRuntime.activeFormatLibrary().votes.length === 1 && (await device.read(fresh, 'PKOBP', at + hour, context)) === null);

  // Proofs from a real induction pass: a chain whose balances prove the layout.
  // A new phone: the demotion above belongs to the previous one (a demoted layout is never contributed).
  flRuntime.invalidateFormatLibrary();
  flRuntime.activateFormatLibrary(fl.emptyFormatLibraryStore(), true);
  tiRuntime.activateTemplateInduction(ti.emptyTemplateInductionStore());
  const updates = [];
  const release = tiRuntime.setTemplateInductionPersister((u) => { updates.push(u); });
  const privateFormats = { inductionDigest: device.inductionDigest, prepareInduced: device.prepareInduced, matchingIds: device.matchingIds };
  const names = ['BIEDRONKA', 'ZABKA', 'LIDL', 'ORLEN STACJA', 'ROSSMANN', 'Jan Kowalski'];
  let bal = 600000;
  const chain = Array.from({ length: 10 }, (_, i) => { const amt = 1000 + i * 313; bal -= amt;
    return { source: `PKO: Płatność kartą *4821 na kwotę ${pln(amt)} PLN w ${names[i % names.length]}. Dostępne środki: ${pln(bal)} PLN`,
      sender: 'PKOBP', observedAt: T0 + i * hour, amt }; });
  const session = tiRuntime.createTemplateInductionSession({ currency: 'PLN', country: 'PL', privateFormats });
  chain.forEach((m, i) => session.note({ source: m.source, sender: m.sender, observedAt: m.observedAt,
    label: i === 1 ? { amountMinor: String(m.amt), currency: 'PLN', direction: 'debit' } : null }));
  await session.finish();
  release();
  const library = updates.some((u) => u.library) ? tiRuntime.applyTemplateInductionUpdate({}, updates.find((u) => u.library)).formatLibrary : null;
  ok('a pass whose balances prove a layout queues exactly one pattern', !!library && fl.libraryOutbox(library).length === 1 &&
    fl.libraryOutbox(library)[0].k === 'balance' && fl.libraryOutbox(library)[0].p.t.includes('G'), JSON.stringify(library?.pending?.map((p) => p.ts.length)));
  const json = JSON.stringify(library);
  ok('the stored library holds no text, payee, amount or tail', !/PKO|BIEDRONKA|Kowalski|Dostępne|4821|1 000|1000/u.test(json) &&
    names.every((n) => n.split(' ').every((w) => !json.includes(literal(w)))));
  // Sharing off: the same pass records nothing.
  flRuntime.activateFormatLibrary(fl.emptyFormatLibraryStore(), false);
  tiRuntime.activateTemplateInduction(ti.emptyTemplateInductionStore());
  const off = [];
  const release2 = tiRuntime.setTemplateInductionPersister((u) => { off.push(u); });
  const s2 = tiRuntime.createTemplateInductionSession({ currency: 'PLN', country: 'PL', privateFormats });
  chain.forEach((m, i) => s2.note({ source: m.source, sender: m.sender, observedAt: m.observedAt,
    label: i === 1 ? { amountMinor: String(m.amt), currency: 'PLN', direction: 'debit' } : null }));
  await s2.finish();
  release2();
  ok('with sharing off a pass records no pattern', off.every((u) => !u.library));
  const delta = updates.find((u) => u.library).library;
  ok('a pass hands the store a change, applied over whatever the store holds by then', JSON.stringify(Object.keys(delta).sort()) === '["demoted","proofs","senders"]' &&
    fl.applyLibraryDelta(fl.demoteLibraryPattern(fl.emptyFormatLibraryStore(), published.id, 'correction'), delta).demoted.includes(published.id));
  formatRuntime.activatePrivateAlertFormats({ version: 1, templates: [] });
  flRuntime.activateFormatLibrary(store, true);
  const sharedOn = await formatRuntime.readPrivateAlertFormat(fresh, 'PKOBP', at, context);
  flRuntime.activateFormatLibrary(store, false);
  const sharedOff = await formatRuntime.readPrivateAlertFormat(fresh, 'PKOBP', at, context);
  ok('with sharing off downloaded patterns stop matching (revocations no longer arrive)', !!sharedOn?.autoAdd && sharedOff === null);
  for (const fetchedAt of [Date.now() - 26 * hour, Date.now() + hour]) {
    flRuntime.activateFormatLibrary({ ...store, fetchedAt }, true);
    const cached = await formatRuntime.readPrivateAlertFormat(fresh, 'PKOBP', at, context);
    ok(`a ${fetchedAt < Date.now() ? 'stale' : 'future-dated'} download can prefill but never auto-add`,
      cached?.kind === 'prefill' && !cached.autoAdd && review.privateAlertFormatPosting(fresh, 'PKOBP', at, cached, context) === null);
  }

  /* ── 6. Network edge ─────────────────────────────────────────────── */
  const calls = [];
  const transport = async (url, init) => {
    calls.push({ url, init });
    if (url.includes('/v1/patterns')) return { ok: true, status: 200, text: async () => JSON.stringify({ patterns: [published], revoked: [] }) };
    return { ok: true, status: 200, json: async () => ({ status: 'pending' }) };
  };
  const ready = { ...library, votes: [{ id: published.id, r: 'balance' }], senders: [published.s] };
  const signed = [];
  const authorize = async (base, action, body) => {
    const envelope = { kid: 'a'.repeat(43), token: `test-${action}`, signature: 'test-signature', body };
    signed.push({ base, action, envelope });
    return JSON.stringify(envelope);
  };
  const result = await flRuntime.syncFormatLibrary({ baseUrl: 'https://library.test/', store: ready, market: 'PL', installSecret: new Uint8Array(32).fill(3),
    now: T0, share: true, fetch: transport, authorize });
  const contribution = calls.find((c) => c.url.endsWith('/v1/contribute'));
  const envelope = contribution && JSON.parse(contribution.init.body);
  const body = envelope && JSON.parse(envelope.body);
  ok('a contribution signs the exact sealed fields with no client-chosen contributor identity', !!body &&
    Object.keys(envelope).sort().join() === 'body,kid,signature,token' && Object.keys(body).sort().join() === 'box,d,k,m,s,stag,tag,v,x,y' &&
    signed[0]?.base === 'https://library.test' && signed[0]?.action === 'contribute' && signed[0]?.envelope.body === envelope.body &&
    !/PKO|BIEDRONKA/u.test(contribution.init.body) && contribution.init.redirect === 'error' && contribution.init.credentials === 'omit');
  const demote = calls.find((c) => c.url.endsWith('/v1/demote'));
  const demotion = demote && JSON.parse(demote.init.body);
  ok('a demotion signs the exact tag and reason with no client-chosen contributor identity', !!demotion &&
    Object.keys(JSON.parse(demotion.body)).sort().join() === 'reason,tag,v' && signed[1]?.action === 'demote' &&
    signed[1]?.envelope.body === demotion.body && demote.init.redirect === 'error');
  const fetchCall = calls.find((c) => c.url.includes('/v1/patterns'));
  ok('the fetch asks for the market and two-hex buckets, never a sender', !!fetchCall &&
    fetchCall.url === `https://library.test/v1/patterns?m=PL&p=${published.s.slice(0, 2)}`, fetchCall?.url);
  const applied = flRuntime.applyFormatLibrarySync(ready, result, T0);
  ok('a sync marks sent, clears votes and stores the download', applied.sent.length === 1 && applied.votes.length === 0 && applied.patterns.length === 1);
  ok('a failing network is silent', (await flRuntime.syncFormatLibrary({ baseUrl: 'https://library.test', store: ready, market: 'PL',
    installSecret: new Uint8Array(32).fill(3), now: T0, share: true, authorize, fetch: async () => { throw new Error('down'); } })) === null);
  const beforeUnverified = calls.length;
  ok('unverified contributions and demotions stay queued without a POST', (await flRuntime.syncFormatLibrary({ baseUrl: 'https://library.test',
    store: ready, market: null, installSecret: new Uint8Array(32).fill(3), now: T0, share: true, fetch: transport,
    authorize: async () => null })) === null && calls.length === beforeUnverified);
  const none = [];
  ok('no URL, or sharing off, makes no call', (await flRuntime.syncFormatLibrary({ baseUrl: '', store: ready, market: 'PL', installSecret: new Uint8Array(32),
    now: T0, share: true, fetch: async (u) => { none.push(u); } })) === null && (await flRuntime.syncFormatLibrary({ baseUrl: 'https://x.test', store: ready,
    market: 'PL', installSecret: new Uint8Array(32), now: T0, share: false, fetch: async (u) => { none.push(u); } })) === null && none.length === 0);
})());

/* ── 5b. Physical-device threshold and contradiction handling ──────── */
suites.push(Promise.all(suites).then(async () => {
  configure('PL', 'PLN');
  const fresh = 'PKO: Płatność kartą *4821 na kwotę 57,30 PLN w ROSSMANN. Dostępne środki: 2 000,00 PLN';
  const matchPattern = (pattern) => fl.matchLibraryPattern(fresh, 'PKOBP', [fl.validatePublishedLibraryPattern(pattern)], { market: 'PL', currency: 'PLN' });
  const nine = matchPattern({ ...published, n: 12, hv: 9 });
  const ten = matchPattern(approved);
  ok('nine verified devices prefill in Review and ten permit auto-add', nine.kind === 'match' && !nine.autoAdd && nine.checking === true &&
    ten.kind === 'match' && ten.autoAdd && ten.checking === false);
  const legacy = matchPattern({ ...published, n: 12 });
  const inconsistent = matchPattern({ ...published, n: 9, hv: 10 });
  ok('legacy contributor counts and inconsistent verified counts cannot enable auto-add', legacy.kind === 'match' && !legacy.autoAdd &&
    inconsistent.kind === 'match' && !inconsistent.autoAdd);
  const noBalance = { ...published, b: -1, n: 4 };
  const nb = { ...noBalance, id: fl.libraryPatternId(noBalance) };
  const nbMatch = matchPattern(nb);
  ok('a pattern with no balance also needs ten verified devices for auto-add', nbMatch.kind === 'match' && !nbMatch.autoAdd &&
    matchPattern({ ...nb, n: 10, hv: 10 }).autoAdd);
  const device = createPrivateAlertFormatRuntime({ isNative: () => true, readSecret: async () => 'ab'.repeat(32), writeSecret: async () => {},
    removeSecret: async () => {}, randomBytes: async () => new Uint8Array(32) });
  device.activate({ version: 1, templates: [] });
  device.setLibraryMatcher((source, sender, opts) =>
    fl.matchLibraryPattern(source, sender, [{ ...published, n: 12, hv: 9 }], { market: opts.country, currency: 'PLN' }));
  const at = T0 + 40 * 24 * hour;
  const match = await device.read(fresh, 'PKOBP', at, { country: 'PL' });
  const event = match && review.privateAlertFormatReviewEvent(fresh, 'PKOBP', at, match, { country: 'PL' });
  ok('a pattern below the verified threshold supplies Review fields without creating a ledger row', event?.amount.value?.minorUnits === '5730' &&
    review.privateAlertFormatPosting(fresh, 'PKOBP', at, match, { country: 'PL' }) === null);

  // Even an approved pattern still loses to contradictory local balance evidence.
  const { id: _id, n: _n, hv: _hv, ...plain } = published;
  const flipped = { ...plain, d: 'credit' };
  const flippedPub = { ...flipped, id: fl.libraryPatternId(flipped), n: 10, hv: 10 };
  flRuntime.invalidateFormatLibrary();
  flRuntime.activateFormatLibrary(fl.replaceLibraryPatterns(fl.emptyFormatLibraryStore(), [flippedPub], [], Date.now()), true);
  tiRuntime.activateTemplateInduction(ti.emptyTemplateInductionStore());
  const privateFormats = { inductionDigest: device.inductionDigest, prepareInduced: device.prepareInduced, matchingIds: device.matchingIds };
  const release = tiRuntime.setTemplateInductionPersister(() => {});
  let bal = 700000;
  let contradictedAfter = null;
  for (let i = 0; i < 8 && contradictedAfter === null; i++) {
    const amt = 1100 + i * 271; bal -= amt;
    const shop = ['BIEDRONKA', 'ZABKA', 'LIDL', 'ROSSMANN'][i % 4];
    const m = { source: `PKO: Płatność kartą *4821 na kwotę ${pln(amt)} PLN w ${shop}. Dostępne środki: ${pln(bal)} PLN`, sender: 'PKOBP', observedAt: T0 + i * hour };
    const session = tiRuntime.createTemplateInductionSession({ currency: 'PLN', country: 'PL', privateFormats });
    session.note({ ...m, label: null });
    await session.finish();
    if (flRuntime.takeFormatLibraryOutcomes().some((o) => o.outcome === 'contradict')) contradictedAfter = i + 1;
  }
  release();
  ok('an approved but flipped pattern is contradicted by this phone\'s balances within five messages', contradictedAfter !== null && contradictedAfter <= 5,
    String(contradictedAfter));

  // Undo of a row the person's own taught format added withdraws that layout.
  const p = build('PKO: Płatność 12,00 PLN w SKLEP. Koniec', {});
  let st = fl.emptyFormatLibraryStore();
  for (const t of [1, 2, 3]) st = fl.recordLibraryProof(st, p, 'taught', T0 + t, ['pf_' + 'c'.repeat(64)]);
  ok('three taught proofs queue the layout, linked to the taught format', fl.libraryOutbox(st).length === 1 && st.pending[0].f[0] === 'pf_' + 'c'.repeat(64));
  const undone = fl.demoteLibraryRows(st, [{ learnedFormatId: 'pf_' + 'c'.repeat(64) }]);
  ok('undoing a row that taught format added removes the layout from the outbox', fl.libraryOutbox(undone).length === 0 && undone.demoted.length === 1);
  const sentThenUndone = fl.demoteLibraryRows({ ...fl.markLibrarySent(st, [st.pending[0].id], T0), pending: st.pending }, [{ learnedFormatId: 'pf_' + 'c'.repeat(64) }]);
  ok('one already sent gets a demotion vote', sentThenUndone.votes.some((v) => v.id === st.pending[0].id));
}));

/* ── 7. Wiring ──────────────────────────────────────────────────────── */
{
  ok('the library URL comes from explicit build configuration and otherwise defaults off',
    flRuntime.FORMAT_LIBRARY_URL === (process.env.EXPO_PUBLIC_FORMAT_LIBRARY_URL || ''));
  const store = read('src/lib/store.tsx');
  ok('backups exclude the library; restore keeps this phone\'s', /formatLibrary: _formatLibrary/.test(store) && /formatLibrary: current\.formatLibrary/.test(store));
  ok('undo and correction demote library rows', /demoteLibraryRows\(state\.formatLibrary, rows\)/.test(store));
  const auto = read('src/lib/auto-import.ts');
  ok('a library-added row never labels this phone\'s own proofs', /!libraryPatternIdOf\(booked\.learnedFormatId\)/.test(auto));
  ok('a balance veto of a library match demotes it on Android and iPhone local capture',
    /noteFormatLibraryContradiction\(match\.templateId\)/.test(auto) && /noteFormatLibraryContradiction\(match\?\.templateId\)/.test(read('src/lib/local-message-record.ts')));
  const settings = read('src/app/settings.tsx');
  const sync = read('src/hooks/use-format-library.ts');
  ok('sharing is on by default, an explicit opt-out wins, and it stays off in Private Mode', /messagePatternsSettingTitle/.test(settings) &&
    /state\.shareMessagePatterns !== false/.test(settings) &&
    [store, sync].every((source) => /state\.shareMessagePatterns !== false && state\.privateMode !== true/.test(source)));
  ok('an explicit opt-out of message pattern sharing survives an erase',
    /state\.shareMessagePatterns === false \? \{ shareMessagePatterns: false \}/.test(store) &&
    /authoritativeState\.current\.shareMessagePatterns === false \? \{ shareMessagePatterns: false \}/.test(store));
}

Promise.all(suites).then(() => {
  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
}).catch((error) => { console.error(error); process.exit(1); });
