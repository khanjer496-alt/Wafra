/**
 * Balance-chain template induction (template-induction.ts and its runtime).
 *
 *  1. Templates: one layout per sender, with a payee gap; words never stored.
 *  2. Roles by arithmetic: the amount slot, the debit symmetry, credits.
 *  3. Direction: anchors, polarity across templates and accounts, guesses.
 *  4. Adversarial: mixed wording, declines, fees, two accounts, duplicates,
 *     currency changes, statements, codes, senderless History.
 *  5. Trust ladder, demotion, re-scans, store validation and caps.
 *  6. Runtime: induced formats, the "received after" rule, the vetoes that
 *     also protect teach once, Review admission and the device update.
 *  7. Wiring and privacy (source contracts): capture paths, store, backups.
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

const ti = req('template-induction');
const runtimeModule = req('template-induction-runtime');
const formats = req('private-alert-formats');
const { createPrivateAlertFormatRuntime } = req('private-alert-format-runtime');
const review = req('private-alert-format-review');
const possible = req('possible-transaction');
const { setActiveCountry } = req('country');
const markets = req('markets');
const policy = req('best-effort-autopost');

const digest = (domain, value) => crypto.createHmac('sha256', 'test-device-key').update(`${domain}\0${value}`).digest('hex');
const configure = (country, currency, exponent = 2) => {
  setActiveCountry(country); markets.setLedgerCurrency(currency, exponent); markets.setActiveMarket('ZZ');
  policy.setBestEffortAutoPostEnabled(true);
};
const T0 = new Date(2026, 8, 1, 9, 0, 0).getTime();
const hour = 3600e3;

/** Polish-style money: 1 234,56 */
const pln = (minor) => {
  const int = String(Math.floor(minor / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${int},${String(minor % 100).padStart(2, '0')}`;
};
const shops = ['BIEDRONKA', 'ZABKA', 'LIDL', 'ORLEN STACJA', 'ROSSMANN', 'A101 MARKET'];
const purchase = (amt, bal, n, tail = '4821') => `PKO: Płatność kartą *${tail} na kwotę ${pln(amt)} PLN w ${shops[n % shops.length]}. Dostępne środki: ${pln(bal)} PLN`;
const salary = (amt, bal, tail = '4821') => `PKO: Wpływ ${pln(amt)} PLN na rach. *${tail} od PRACODAWCA SA. Dostępne środki: ${pln(bal)} PLN`;

/** A chain of purchases (and a salary) with a consistent running balance. */
function chain({ count = 8, start = 500000, sender = 'PKOBP', salaryAt = -1, tail = '4821', t0 = T0 } = {}) {
  let bal = start;
  const out = [];
  for (let n = 0; n < count; n++) {
    if (n === salaryAt) { bal += 450000; out.push({ source: salary(450000, bal, tail), sender, observedAt: t0 + n * hour, truth: { amt: 450000, dir: 'credit' } }); continue; }
    const amt = 1234 + n * 977;
    bal -= amt;
    out.push({ source: purchase(amt, bal, n, tail), sender, observedAt: t0 + n * hour, truth: { amt, dir: 'debit' } });
  }
  return out;
}
const observeAll = (messages, store = ti.emptyTemplateInductionStore(), currency = 'PLN') =>
  ti.observeInductionMessages(store, messages, digest, { currency }).store;
const verdictOf = (store, message, currency = 'PLN') =>
  ti.readInductionMessage(store, ti.solveTemplateInduction(store), message, digest, { currency });
const label = (m) => ({ ...m, label: { amountMinor: String(m.truth.amt), currency: 'PLN', direction: m.truth.dir } });

/* ── 1. templates ─────────────────────────────────────────────────────── */
{
  const messages = chain({ count: 6 });
  const store = observeAll(messages);
  ok('purchases with different payees (A101 MARKET included) share one template with a payee gap',
    store.clusters.length === 1 && store.clusters[0].tok.includes('G'), JSON.stringify(store.clusters.map((c) => c.tok.join(' '))));
  const reading = verdictOf(store, messages[5]);
  ok('the payee is read verbatim from the gap', reading && reading.merchant === shops[5], JSON.stringify(reading));
  const json = JSON.stringify(store);
  ok('the store holds no words, payees, amounts as text, or tails',
    !/PKO|Płatność|BIEDRONKA|ZABKA|4821|Dostępne/u.test(json) && !json.includes('1 234'), json.slice(0, 200));
  ok('every stored token is a digest or a typed slot',
    store.clusters.every((c) => c.tok.every((t) => /^(?:w[a-f0-9]{12}|[$DTA#MG])$/.test(t))));
  const otp = observeAll([{ source: 'PKO: Kod 448812 do płatności 249,00 PLN w ALLEGRO. Nie podawaj go nikomu.', sender: 'PKOBP', observedAt: T0 }]);
  ok('a code message with one figure is a template with nothing proven', verdictOf(otp, { source: 'PKO: Kod 448812 do płatności 249,00 PLN w ALLEGRO. Nie podawaj go nikomu.', sender: 'PKOBP' }).verdict.state === 'none');
  ok('a message with no money figure is not observed at all',
    ti.observeInductionMessages(ti.emptyTemplateInductionStore(), [{ source: 'Twoje hasło zostało zmienione.', sender: 'PKOBP', observedAt: T0 }], digest).results[0].clusterId === null);
}

/* ── 2. roles by arithmetic ───────────────────────────────────────────── */
{
  const messages = chain({ count: 6 });
  const after2 = observeAll(messages.slice(0, 2));
  ok('a debit is symmetric (a + b = P): two messages prove nothing yet', verdictOf(after2, messages[1]).verdict.proofs === 0);
  const after3 = observeAll(messages.slice(0, 3));
  const r3 = verdictOf(after3, messages[2]);
  ok('the next message closing its chain on the balance confirms the amount slot', r3.verdict.proofs === 1 && r3.verdict.slot === 0,
    JSON.stringify(r3.verdict));
  const all = observeAll(messages);
  const r = verdictOf(all, messages[5]);
  ok('the amount is the moving figure, never the balance', r.amountMinor === String(messages[5].truth.amt) && r.currency === 'PLN', JSON.stringify(r));
  const store = observeAll(chain({ count: 6, salaryAt: 3 }));
  const sal = verdictOf(store, { source: salary(450000, 999999), sender: 'PKOBP' });
  ok('a credit (balance rises) proves its own template', sal && sal.verdict.slot === 0 && sal.verdict.proofs >= 1, JSON.stringify(sal && sal.verdict));
}

/* ── 3. direction ─────────────────────────────────────────────────────── */
{
  const messages = chain({ count: 8, salaryAt: 4 });
  const plain = observeAll(messages);
  const guess = verdictOf(plain, messages[7]);
  ok('with no anchor the direction is a guess and nothing is trusted', guess.verdict.state === 'prefill' && guess.verdict.guessed &&
    guess.verdict.direction === 'debit', JSON.stringify(guess.verdict));
  const anchored = observeAll(messages.map((m, i) => (i === 1 ? label(m) : m)));
  const trusted = verdictOf(anchored, messages[7]);
  ok('one rule-booked or confirmed purchase anchors it: trusted debit after K proofs', trusted.verdict.state === 'trusted' &&
    trusted.verdict.direction === 'debit' && !trusted.verdict.guessed, JSON.stringify(trusted.verdict));
  const sal = verdictOf(anchored, { source: salary(450000, 1), sender: 'PKOBP' });
  ok('the anchor reaches the salary template through the shared account (credit, not guessed)',
    sal && sal.verdict.direction === 'credit' && !sal.verdict.guessed, JSON.stringify(sal && sal.verdict));
  const labelsOnly = observeAll([0, 1, 2, 3].map((n) => ({ source: `PKO: Płatność ${pln(1000 + n)} PLN w ${shops[n]}.`, sender: 'PKOBP',
    observedAt: T0 + n * hour, label: { amountMinor: String(1000 + n), currency: 'PLN', direction: 'debit' } })));
  ok('rule or person labels alone (no balance) are never trusted', labelsOnly.clusters.every((c) => ti.solveTemplateInduction(labelsOnly).get(c.id).state !== 'trusted'));
  ok(`K is ${ti.INDUCTION_PROOFS_REQUIRED}: fewer proofs are only a pre-fill`,
    ti.solveTemplateInduction(anchored, 99).get(trusted.clusterId).state === 'prefill');
  // A card that prints its running total: purchases make it rise.
  let total = 100000;
  const card = [];
  for (let n = 0; n < 7; n++) {
    const amt = 2500 + n * 311; total += amt;
    card.push({ source: `[KB국민카드] *4821 승인 ${amt.toLocaleString('en-US')}원 일시불 ${shops[n % 4]} 누적 ${total.toLocaleString('en-US')}원`, sender: '15881688', observedAt: T0 + n * hour });
  }
  total -= 50000;
  card.push({ source: `[KB국민카드] 결제대금 50,000원 출금완료 누적 ${total.toLocaleString('en-US')}원`, sender: '15881688', observedAt: T0 + 9 * hour });
  card[0] = { ...card[0], label: { amountMinor: '2500', currency: 'KRW', direction: 'debit' } };
  const krw = ti.observeInductionMessages(ti.emptyTemplateInductionStore(), card, digest, { currency: 'KRW' }).store;
  const buy = ti.readInductionMessage(krw, ti.solveTemplateInduction(krw), card[6], digest, { currency: 'KRW' });
  ok('a card whose total rises on purchases: the anchored purchase stays a debit', buy.verdict.state === 'trusted' && buy.verdict.direction === 'debit',
    JSON.stringify(buy.verdict));
}

/* ── 4. adversarial ───────────────────────────────────────────────────── */
{
  // The same words both ways; only the balance says which.
  let bal = 500000;
  const mixed = [];
  for (let n = 0; n < 10; n++) {
    const credit = n % 4 === 3; const amt = credit ? 120000 + n : 2000 + n * 313;
    bal += credit ? amt : -amt;
    mixed.push({ source: `ING: Rachunek *4821. Kwota ${pln(amt)} PLN. Saldo ${pln(bal)} PLN`, sender: 'INGBANK', observedAt: T0 + n * hour });
  }
  const m = observeAll([label({ ...mixed[0], truth: { amt: 2000, dir: 'debit' } }), ...mixed.slice(1)]);
  ok('one layout that reads both ways is a conflict, never trusted', verdictOf(m, mixed[9]).verdict.state === 'conflict');
  // A decline prints the unchanged balance.
  const base = chain({ count: 6 });
  const last = base[5];
  const declined = { source: `PKO: Płatność kartą *4821 na kwotę 99,00 PLN w ${shops[1]}. Dostępne środki: ${pln(last.truth.amt ? 500000 - base.reduce((s, x) => s + x.truth.amt, 0) : 0)} PLN`,
    sender: 'PKOBP', observedAt: last.observedAt + hour };
  const flat = observeAll([...base, declined]);
  ok('a message whose balance did not move although it names an amount makes the template non-posting',
    verdictOf(flat, declined).verdict.state === 'non-posting', JSON.stringify(verdictOf(flat, declined).verdict));
  // Fee: balance falls by amount + fee.
  let fb = 1000000;
  const fee = [];
  for (let n = 0; n < 6; n++) {
    const amt = 10000 + n * 1000; fb -= amt + 250;
    fee.push({ source: `Mandiri: Tarik tunai Rp ${pln(amt)} biaya Rp 2,50 kartu *4821. Saldo Rp ${pln(fb)}`, sender: 'MANDIRI', observedAt: T0 + n * hour });
  }
  const fs1 = ti.observeInductionMessages(ti.emptyTemplateInductionStore(), fee, digest, { currency: 'IDR' }).store;
  ok('a withdrawal that also charges a fee proves nothing (no single figure closes the chain)',
    fs1.clusters.every((c) => c.ev.length === 0));
  // Duplicates: the same SMS twice.
  const dup = chain({ count: 6 });
  const twice = observeAll([...dup.slice(0, 4), { ...dup[3], observedAt: dup[3].observedAt + 2000 }, ...dup.slice(4)]);
  ok('a re-delivered message neither proves nor contradicts', verdictOf(twice, dup[5]).verdict.state !== 'non-posting' &&
    twice.clusters[0].flat === 0);
  // Re-scan: the same history again counts nothing twice.
  const once = observeAll(chain({ count: 8 }));
  const again = observeAll(chain({ count: 8 }), once);
  ok('a re-scan of the same messages counts no proof twice', JSON.stringify(once.clusters.map((c) => c.ev)) === JSON.stringify(again.clusters.map((c) => c.ev)));
  // Two accounts on one sender (two tails) keep two chains.
  const a = chain({ count: 6, tail: '4821', start: 500000 });
  const b = chain({ count: 6, tail: '7310', start: 200000, t0: T0 + hour / 2 });
  const two = observeAll([...a, ...b].sort((x, y) => x.observedAt - y.observedAt));
  const ra = verdictOf(two, a[5]);
  ok('two accounts on one sender (two tails) are two chains: amounts still proven', ra.amountMinor === String(a[5].truth.amt) && ra.verdict.proofs >= 3,
    JSON.stringify(ra.verdict));
  // Two accounts, no tails, interleaved: no false proof.
  const c = chain({ count: 6, tail: '', start: 500000 }).map((x) => ({ ...x, source: x.source.replace(' *', ' ') }));
  const d = chain({ count: 6, tail: '', start: 210000, t0: T0 + hour / 2 }).map((x) => ({ ...x, source: x.source.replace(' *', ' ') }));
  const mixedAccounts = observeAll([...c, ...d].sort((x, y) => x.observedAt - y.observedAt));
  const r = verdictOf(mixedAccounts, c[5]);
  ok('two untailed accounts interleaved never prove a wrong amount', !r.amountMinor || r.amountMinor === String(c[5].truth.amt), JSON.stringify(r));
  // Currency change: a foreign figure beside the ledger one.
  let tb = 800000;
  const fx = [];
  for (let n = 0; n < 6; n++) {
    const amt = 5000 + n * 1111; tb -= amt;
    fx.push({ source: `Akbank: *4821 kart BOOKING ${pln(Math.round(amt / 35))} EUR (${pln(amt)} TL) harcama. Bakiye ${pln(tb)} TL`, sender: 'AKBANK', observedAt: T0 + n * hour });
  }
  const fxs = ti.observeInductionMessages(ti.emptyTemplateInductionStore(), fx, digest, { currency: 'TRY' }).store;
  const fxr = ti.readInductionMessage(fxs, ti.solveTemplateInduction(fxs), fx[5], digest, { currency: 'TRY' });
  ok('a foreign-currency purchase: the ledger-currency figure is the proven amount', fxr.currency === 'TRY' && fxr.amountMinor === String(5000 + 5 * 1111),
    JSON.stringify(fxr));
  // Senderless History without a tail: no chain at all.
  const senderless = observeAll(chain({ count: 6, tail: '' }).map((x) => ({ ...x, sender: null, source: x.source.replace(' *', ' ') })));
  ok('senderless messages without a masked tail never form a chain', senderless.chains.length === 0 && senderless.clusters.every((cl) => cl.ev.length === 0));
  const tailed = observeAll(chain({ count: 6 }).map((x) => ({ ...x, sender: null })));
  ok('senderless messages with a masked tail do', tailed.chains.length === 1);
  // A monthly summary after per-transaction messages prints an unchanged balance.
  const st = chain({ count: 8 });
  let sbal = 500000 - st.reduce((s, x) => s + x.truth.amt, 0);
  const statement = (amt, bal2, at) => ({ source: `PKO: Suma wydatków ${pln(amt)} PLN. Dostępne środki: ${pln(bal2)} PLN`, sender: 'PKOBP', observedAt: at });
  const withStatements = observeAll([...st.slice(0, 4), statement(1000, 500000 - st.slice(0, 4).reduce((s, x) => s + x.truth.amt, 0), st[3].observedAt + 1000),
    ...st.slice(4)]);
  void sbal;
  ok('a statement total never proves itself against per-transaction messages',
    withStatements.clusters.filter((cl) => !cl.tok.includes('G')).every((cl) => cl.ev.every((e) => e.neg + e.pos === 0)));
}

/* ── 5. trust ladder, demotion, validation ────────────────────────────── */
{
  const messages = chain({ count: 8 });
  const anchored = observeAll(messages.map((m, i) => (i === 1 ? label(m) : m)));
  const id = verdictOf(anchored, messages[7]).clusterId;
  const wrong = ti.labelInductionMessage(anchored, { ...messages[7], label: { amountMinor: String(messages[7].truth.amt), currency: 'PLN', direction: 'credit' } }, digest, { currency: 'PLN' });
  ok('a person\'s opposite answer is a contradiction: the template is no longer trusted', ti.solveTemplateInduction(wrong).get(id).state === 'conflict');
  const linked = ti.linkInducedFormat(anchored, id, `pf_${'a'.repeat(64)}`);
  const blocked = ti.blockInducedTemplates(linked, new Set([`pf_${'a'.repeat(64)}`]));
  ok('an undo or correction of an induced row blocks its template for good', ti.solveTemplateInduction(blocked).get(id).state === 'blocked' &&
    blocked.clusters.find((c) => c.id === id).fmt === null);
  const rejected = ti.rejectInductionMessage(anchored, messages[7], digest, { currency: 'PLN' });
  ok('"Not a transaction" blocks the template', ti.solveTemplateInduction(rejected).get(id).state === 'blocked');
  const roundTrip = ti.normalizeTemplateInductionStore(JSON.parse(JSON.stringify(anchored)));
  ok('a stored store survives a save and reload unchanged', JSON.stringify(roundTrip) === JSON.stringify(anchored));
  const tampered = JSON.parse(JSON.stringify(anchored));
  tampered.clusters[0].tok.push('BIEDRONKA');
  tampered.chains[0].last.v[0] = 'PLN:12,00';
  const cleaned = ti.normalizeTemplateInductionStore(tampered);
  ok('a malformed or text-carrying record is dropped, never repaired into trust', cleaned.clusters.length === 0 && cleaned.chains.length === 0);
  ok('garbage restores to an empty store', JSON.stringify(ti.normalizeTemplateInductionStore({ version: 2 })) === JSON.stringify(ti.emptyTemplateInductionStore()) &&
    ti.normalizeTemplateInductionStore(null).clusters.length === 0);
  const many = [];
  for (let s = 0; s < 140; s++) many.push(...chain({ count: 2, sender: `BANK${s}`, t0: T0 + s * 10 * hour }));
  const capped = observeAll(many);
  ok('the store is bounded (templates, accounts, senders)', capped.clusters.length <= 96 && capped.chains.length <= 64 && capped.senders.length <= 64 &&
    JSON.stringify(capped).length < 200_000, `${capped.clusters.length}/${capped.chains.length}/${JSON.stringify(capped).length}`);
  const started = Date.now();
  observeAll(chain({ count: 400 }).map((m, i) => ({ ...m, observedAt: T0 + i * 60_000 })));
  ok('400 messages observe in well under a second on this host', Date.now() - started < 1500, `${Date.now() - started} ms`);
}

/* ── 6. runtime ───────────────────────────────────────────────────────── */
const suites = [];
suites.push((async () => {
  configure('PL', 'PLN');
  let secret = null;
  const device = createPrivateAlertFormatRuntime({
    isNative: () => true, readSecret: async () => secret, writeSecret: async (v) => { secret = v; },
    removeSecret: async () => { secret = null; }, randomBytes: async () => new Uint8Array(32).map((_, i) => (i * 29 + 3) & 255),
  });
  device.activate({ version: 1, templates: [] });
  const privateFormats = { inductionDigest: device.inductionDigest, prepareInduced: device.prepareInduced, matchingIds: device.matchingIds };
  const updates = [];
  let stored = { version: 1, templates: [] };
  runtimeModule.activateTemplateInduction(ti.emptyTemplateInductionStore());
  const release = runtimeModule.setTemplateInductionPersister((update) => {
    updates.push(update);
    stored = runtimeModule.applyTemplateInductionUpdate({ privateAlertFormats: stored }, update).privateAlertFormats ?? stored;
    device.activate(stored);
  });
  const messages = chain({ count: 12 });
  const pass1 = runtimeModule.createTemplateInductionSession({ currency: 'PLN', country: 'PL', privateFormats });
  messages.slice(0, 9).forEach((m, i) => pass1.note({ source: m.source, sender: m.sender, observedAt: m.observedAt,
    label: i === 1 ? { amountMinor: String(m.truth.amt), currency: 'PLN', direction: 'debit' } : null }));
  const { readings } = await pass1.finish();
  const induced = updates.flatMap((u) => u.induced);
  const pass1Store = updates.at(-1).store;
  ok('a pass that proves a template makes one induced format, linked to it', induced.length === 1 && induced[0].status === 'induced' &&
    updates.at(-1).store.clusters.some((c) => c.fmt === induced[0].id), JSON.stringify(updates.map((u) => u.induced.length)));
  ok('the pass\'s own messages are offered (trusted readings), never added', readings[8] && readings[8].verdict.state === 'trusted' &&
    readings[8].amountMinor === String(messages[8].truth.amt));
  const json = JSON.stringify(induced[0]);
  ok('the induced format stores digests and slots only', !/PKO|BIEDRONKA|Dostępne|4821/.test(json), json.slice(0, 160));
  const context = { country: 'PL' };
  const older = await device.read(messages[5].source, 'PKOBP', messages[5].observedAt, context);
  ok('a message received before the format was made only pre-fills (no silent backfill)', !!older && older.autoAdd === false);
  const next = messages[9];
  const match = await device.read(next.source, 'PKOBP', next.observedAt, context);
  const posted = match ? review.privateAlertFormatPosting(next.source, 'PKOBP', next.observedAt, match, context) : null;
  ok('the next message in that layout is added with the check marker and exact money',
    !!posted && posted.amountFils === next.truth.amt && posted.type === 'expense' && posted.bestEffort && posted.learnedFormatId === induced[0].id,
    JSON.stringify(posted && { a: posted.amountFils, t: posted.type }));
  const s2 = runtimeModule.createTemplateInductionSession({ currency: 'PLN', country: 'PL', privateFormats });
  ok('a balance that moved as the template always does is not vetoed', !(await s2.vetoes(next.source, 'PKOBP', next.observedAt)));
  // The account's last balance is messages[8]'s; this one claims money out but the balance rose.
  const lastBal = 500000 - messages.slice(0, 9).reduce((s, x) => s + x.truth.amt, 0);
  const rose = { source: purchase(4321, lastBal + 4321, 2), observedAt: next.observedAt };
  ok('a balance that moved the other way vetoes the auto-add', await s2.vetoes(rose.source, 'PKOBP', rose.observedAt));
  const unmoved = { source: purchase(4321, lastBal, 3), observedAt: next.observedAt };
  ok('a balance that did not move vetoes the auto-add', await s2.vetoes(unmoved.source, 'PKOBP', unmoved.observedAt));
  const reviewRead = await runtimeModule.readTemplateInductionForReview(next.source, 'PKOBP', 'PLN', privateFormats);
  ok('Review reads the proven amount and direction for the Possible card', reviewRead && reviewRead.amountMinor === String(next.truth.amt) &&
    reviewRead.verdict.direction === 'debit');
  ok('a Possible gate with a proven balance admits a layout with no bank words, still refusing codes',
    !!possible.admitPossibleTransaction('Kwota 12,30 PLN, KAWIARNIA. Razem 900,00 PLN', 'Anna', { country: 'PL', ledgerCurrency: 'PLN', senderTrust: 'contact', balanceProven: true }) &&
      !possible.admitPossibleTransaction('Kwota 12,30 PLN, KAWIARNIA. Razem 900,00 PLN', 'Anna', { country: 'PL', ledgerCurrency: 'PLN', senderTrust: 'contact' }) &&
      !possible.admitPossibleTransaction('Kod 448812: 12,30 PLN. Nie podawaj go nikomu.', 'Anna', { country: 'PL', ledgerCurrency: 'PLN', senderTrust: 'contact', balanceProven: true }));
  // The teach-once hole: a taught format on a layout that reads both ways.
  runtimeModule.activateTemplateInduction(ti.emptyTemplateInductionStore());
  let mb = 500000;
  const both = [];
  for (let n = 0; n < 8; n++) {
    const credit = n === 3 || n === 6; const amt = credit ? 150000 + n : 2000 + n * 313;
    mb += credit ? amt : -amt;
    both.push({ source: `ING: Rachunek *4821. Kwota ${pln(amt)} PLN. Saldo ${pln(mb)} PLN`, sender: 'INGBANK', observedAt: T0 + n * hour, credit });
  }
  for (const m of both.slice(0, 7)) {
    const s = runtimeModule.createTemplateInductionSession({ currency: 'PLN', country: 'PL', privateFormats });
    s.note({ source: m.source, sender: m.sender, observedAt: m.observedAt });
    await s.finish();
  }
  const s3 = runtimeModule.createTemplateInductionSession({ currency: 'PLN', country: 'PL', privateFormats });
  ok('a layout the balances show reading both ways vetoes every learned auto-add, taught ones included',
    await s3.vetoes(both[7].source, 'INGBANK', both[7].observedAt));
  // Applying an update never removes or replaces what the person taught.
  const taught = { ...induced[0], status: 'taught' };
  const kept = runtimeModule.applyTemplateInductionUpdate({ privateAlertFormats: { version: 1, templates: [taught] } },
    { store: ti.emptyTemplateInductionStore(), induced: [], retired: [taught.id] });
  ok('a retirement names only induced formats; a taught one with the same id stays',
    kept.privateAlertFormats.templates.length === 1 && kept.privateAlertFormats.templates[0].status === 'taught');
  // The format's own sample, and anything older, is never automatic.
  const sample = await device.read(messages[8].source, 'PKOBP', messages[8].observedAt, context);
  ok('the message a format was learned from is offered, not auto-added', !!sample && sample.autoAdd === false);
  // Several messages of one account in one pass: the chain head is stale for all but the first.
  runtimeModule.activateTemplateInduction(pass1Store);
  const multi = runtimeModule.createTemplateInductionSession({ currency: 'PLN', country: 'PL', privateFormats });
  const lastBal2 = 500000 - messages.slice(0, 9).reduce((s, x) => s + x.truth.amt, 0);
  const firstNew = { source: purchase(1111, lastBal2 - 1111, 1), observedAt: messages[8].observedAt + hour };
  const secondNew = { source: purchase(7777, lastBal2 - 1111 + 7777, 2), observedAt: messages[8].observedAt + 2 * hour };
  ok('in a pass that reads two new messages, the one whose balance cannot close against its true predecessor is not posted',
    !(await multi.vetoes(firstNew.source, 'PKOBP', firstNew.observedAt, true, { amountMinor: '1111', currency: 'PLN', direction: 'debit' })) &&
      await multi.vetoes(secondNew.source, 'PKOBP', secondNew.observedAt, true, { amountMinor: '7777', currency: 'PLN', direction: 'debit' }));
  ok('an induced match fails closed when the evidence cannot be read',
    await runtimeModule.createTemplateInductionSession({ enabled: false, privateFormats }).vetoes(firstNew.source, 'PKOBP', firstNew.observedAt, true) &&
      !(await runtimeModule.createTemplateInductionSession({ enabled: false, privateFormats }).vetoes(firstNew.source, 'PKOBP', firstNew.observedAt, false)));
  // Undo of a row the person's taught format added: an induced format of the same layout never returns.
  const id = induced[0].id;
  const forgot = runtimeModule.forgetLearnedFormats({ privateAlertFormats: stored, templateInduction: pass1Store }, new Set([id]));
  ok('un-learning a format removes it, blocks its template and remembers its id',
    !forgot.privateAlertFormats.templates.some((row) => row.id === id) && forgot.templateInduction.no.includes(id) &&
      forgot.templateInduction.clusters.some((c) => c.blocked));
  const again = runtimeModule.applyTemplateInductionUpdate({ privateAlertFormats: forgot.privateAlertFormats, templateInduction: forgot.templateInduction },
    { store: forgot.templateInduction, induced: [induced[0]], retired: [] });
  ok('a forgotten layout is never induced again, even with the same id', !again.privateAlertFormats.templates.some((row) => row.id === id));
  const twin = { ...induced[0], id: `pf_${'b'.repeat(64)}` };
  const linkedStore = { ...pass1Store, clusters: pass1Store.clusters.map((c) => (c.fmt ? { ...c, fmt: twin.id, tf: id } : c)) };
  const twinForgot = runtimeModule.forgetLearnedFormats({ privateAlertFormats: { version: 1, templates: [{ ...induced[0], status: 'taught' }, twin] },
    templateInduction: linkedStore }, new Set([id]));
  ok('undoing a taught row also removes the induced format of the same template', twinForgot.privateAlertFormats.templates.length === 0);
  // An unlinked taught format (taught before this build, or without a payee): its bank's induced formats go with it.
  const unlinkedTaught = { ...induced[0], id: `pf_${'c'.repeat(64)}`, status: 'taught' };
  const unlinked = runtimeModule.forgetLearnedFormats({ privateAlertFormats: { version: 1, templates: [induced[0]] },
    templateInduction: pass1Store }, new Set([unlinkedTaught.id]), { version: 1, templates: [unlinkedTaught, induced[0]] });
  ok('undoing a row of an unlinked taught format retires the same sender\'s induced formats and blocks their templates',
    unlinked.privateAlertFormats.templates.length === 0 && unlinked.templateInduction.no.includes(induced[0].id) &&
      unlinked.templateInduction.clusters.some((c) => c.blocked));
  // Persister ownership: a closed-app wake hands back to the mounted store.
  const calls = [];
  const storeRelease = runtimeModule.setTemplateInductionPersister(() => { calls.push('store'); });
  const wakeRelease = runtimeModule.setTemplateInductionPersister(() => { calls.push('wake'); });
  wakeRelease();
  runtimeModule.activateTemplateInduction(ti.emptyTemplateInductionStore());
  const s9 = runtimeModule.createTemplateInductionSession({ currency: 'PLN', country: 'PL', privateFormats });
  s9.note({ source: messages[0].source, sender: 'PKOBP', observedAt: messages[0].observedAt });
  await s9.finish();
  ok('releasing a wake\'s persister restores the store\'s', calls.join(',') === 'store', calls.join(','));
  storeRelease();
  // A format taught before induction existed (no link): no induced twin is made, the template is linked instead.
  configure('DE', 'EUR');
  const teaching = req('private-alert-teaching');
  let gb = 300000;
  const de = [];
  for (let n = 0; n < 8; n++) {
    const amt = 1500 + n * 377; gb -= amt;
    const eur = (m) => `${String(Math.floor(m / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${String(m % 100).padStart(2, '0')}`;
    de.push({ source: `Sparkasse: Kartenzahlung ${eur(amt)} EUR bei ${shops[n % 4]} mit Karte *4821. Kontostand: ${eur(gb)} EUR`, sender: 'Sparkasse',
      observedAt: T0 + n * hour, amt });
  }
  const choice = teaching.privateTeachingChoices(de[0].source, 'DE', 'Sparkasse').money.find((c) => c.selectable && c.money.minorUnits === String(de[0].amt));
  const built = choice && teaching.buildPrivateTeachingInput({ source: de[0].source, sender: 'Sparkasse', choiceId: choice.id, direction: 'debit',
    merchant: shops[0], date: '', country: 'DE', now: de[0].observedAt });
  const taughtFormat = built && built.ok ? await device.prepareTaught(built.input) : null;
  ok('(setup) a Sparkasse purchase can be taught', !!taughtFormat && taughtFormat.ok, JSON.stringify(built && !built.ok ? built : taughtFormat && taughtFormat.reason));
  if (taughtFormat && taughtFormat.ok) {
    stored = { version: 1, templates: [taughtFormat.template] };
    device.activate(stored);
    runtimeModule.activateTemplateInduction(ti.emptyTemplateInductionStore());
    const before = updates.length;
    const p2 = runtimeModule.createTemplateInductionSession({ currency: 'EUR', country: 'DE', privateFormats });
    de.forEach((m, i) => p2.note({ source: m.source, sender: m.sender, observedAt: m.observedAt,
      label: i === 1 ? { amountMinor: String(m.amt), currency: 'EUR', direction: 'debit' } : null }));
    await p2.finish();
    const after = updates.slice(before);
    const last = after.at(-1).store;
    ok('a layout the person already taught is linked to the taught format before any induced twin',
      last.clusters.some((c) => c.tf === taughtFormat.template.id));
    const forgotten = runtimeModule.forgetLearnedFormats({ privateAlertFormats: stored, templateInduction: last }, new Set([taughtFormat.template.id]));
    ok('undoing a row of that taught format blocks the template and removes its induced twin',
      forgotten.templateInduction.clusters.some((c) => c.blocked && c.tf === taughtFormat.template.id) &&
        !(forgotten.privateAlertFormats.templates.some((row) => row.status === 'induced')));
  }
  // One layout, two accounts ("card *" makes the tail a varying slot): the
  // balances proved it on *4821 only. A second card whose balance falls is
  // not known to be a bank account (a card total rises on purchases).
  configure('PL', 'PLN');
  runtimeModule.activateTemplateInduction(ti.emptyTemplateInductionStore());
  stored = { version: 1, templates: [] };
  device.activate(stored);
  const mb2 = (tail, amt, bal) => `MBANK: Operacja card *${tail}. Kwota ${pln(amt)} PLN. Saldo ${pln(bal)} PLN`;
  let mbal = 500000;
  const mAcc = [];
  for (let n = 0; n < 9; n++) { const amt = 1234 + n * 977; mbal -= amt; mAcc.push({ source: mb2('4821', amt, mbal), sender: 'MBANK', observedAt: T0 + n * hour, amt }); }
  const mPass = runtimeModule.createTemplateInductionSession({ currency: 'PLN', country: 'PL', privateFormats });
  mAcc.forEach((m, i) => mPass.note({ source: m.source, sender: m.sender, observedAt: m.observedAt,
    label: i === 1 ? { amountMinor: String(m.amt), currency: 'PLN', direction: 'debit' } : null }));
  await mPass.finish();
  ok('(setup) a two-account layout is induced from one account', stored.templates.some((row) => row.status === 'induced'));
  const card1 = { source: mb2('7777', 5000, 100000), sender: 'MBANK', observedAt: T0 + 20 * hour };
  const cardPass = runtimeModule.createTemplateInductionSession({ currency: 'PLN', country: 'PL', privateFormats });
  cardPass.note(card1);
  await cardPass.finish();
  const card2 = { source: mb2('7777', 30000, 70000), sender: 'MBANK', observedAt: T0 + 21 * hour };
  const cardMatch = await device.read(card2.source, 'MBANK', card2.observedAt, { country: 'PL' });
  const cardCheck = runtimeModule.createTemplateInductionSession({ currency: 'PLN', country: 'PL', privateFormats });
  ok('an induced format never posts on an account its template was not proven on (its direction there is unknown)',
    !!cardMatch && cardMatch.induced && cardMatch.autoAdd && await cardCheck.vetoes(card2.source, 'MBANK', card2.observedAt, true, cardMatch.fields));
  const own = { source: mb2('4821', 2222, mbal - 2222), sender: 'MBANK', observedAt: T0 + 22 * hour };
  const ownMatch = await device.read(own.source, 'MBANK', own.observedAt, { country: 'PL' });
  ok('on the account it was proven on, the same induced format still posts',
    !!ownMatch && ownMatch.induced && !(await cardCheck.vetoes(own.source, 'MBANK', own.observedAt, true, ownMatch.fields)));
  ok('an induced post whose reading is not the template\'s own proven reading (amount or direction) stays in Review',
    await cardCheck.vetoes(own.source, 'MBANK', own.observedAt, true, { ...ownMatch.fields, direction: 'credit' }) &&
      await cardCheck.vetoes(own.source, 'MBANK', own.observedAt, true, { ...ownMatch.fields, amountMinor: String(mbal - 2222) }) &&
      await cardCheck.vetoes(own.source, 'MBANK', own.observedAt, true, null));
  // The posting safety rule (isUnaccountedDebit, no-sender and phone-sender
  // checks) binds an induced format exactly as it binds a taught one.
  const safetyLayout = (amt, bal) => `Operacja ${pln(amt)} PLN w ${shops[amt % 4]}. Saldo ${pln(bal)} PLN`;
  const induceFrom = async (sender) => {
    runtimeModule.activateTemplateInduction(ti.emptyTemplateInductionStore());
    stored = { version: 1, templates: [] };
    device.activate(stored);
    let sb = 400000;
    const rows = [];
    for (let n = 0; n < 9; n++) { const amt = 1500 + n * 611; sb -= amt; rows.push({ source: safetyLayout(amt, sb), sender, observedAt: T0 + n * hour, amt }); }
    const pass = runtimeModule.createTemplateInductionSession({ currency: 'PLN', country: 'PL', privateFormats });
    rows.forEach((m, i) => pass.note({ source: m.source, sender, observedAt: m.observedAt,
      label: i === 1 ? { amountMinor: String(m.amt), currency: 'PLN', direction: 'debit' } : null }));
    await pass.finish();
    const next = { source: safetyLayout(2345, sb - 2345), observedAt: T0 + 10 * hour };
    const match = await device.read(next.source, sender, next.observedAt, { country: 'PL' });
    const posting = match && match.induced && match.autoAdd ? review.privateAlertFormatPosting(next.source, sender, next.observedAt, match, { country: 'PL' }) : null;
    return { induced: stored.templates.some((row) => row.status === 'induced'), match, posting };
  };
  const header = await induceFrom('MILLENNIUM');
  ok('(setup) from a bank header an induced format with no tail posts the next message', header.induced && !!header.posting &&
    header.posting.amountFils === 2345 && header.posting.type === 'expense', JSON.stringify(header.posting && header.posting.amountFils));
  const phone = await induceFrom('+48600123456');
  ok('from a phone number the same induced layout never auto-adds an unaccounted debit (the shared safety rule)',
    phone.induced && !!phone.match && phone.match.autoAdd && phone.posting === null, JSON.stringify({ induced: phone.induced, autoAdd: phone.match && phone.match.autoAdd }));
  configure('PL', 'PLN');
  release();
  runtimeModule.setTemplateInductionPersister(null);
  // Private format agreement and the empty-hit regression.
  const key = new Uint8Array(32).fill(7);
  ok('no stored format reading a message is "none", never an empty pre-fill',
    formats.matchPrivateAlertFormat('anything 12,00 PLN', 'X', { version: 1, templates: [] }, key, { now: T0 }).kind === 'none');
})());

/* ── 7. wiring and privacy (source contracts) ─────────────────────────── */
{
  const capture = read('src/lib/auto-import.ts');
  const history = read('src/lib/ios-history-import.ts');
  const local = read('src/lib/local-message-record.ts');
  const store = read('src/lib/store.tsx');
  const background = read('src/lib/android-live-background.ts');
  const runtimeSource = read('src/lib/template-induction-runtime.ts');
  ok('Android capture notes inbox, delivery and push messages, and finishes the pass after them',
    (capture.match(/noteInduction\(/g) ?? []).length >= 3 && /await inductionSession\.finish\(\)/.test(capture) &&
      capture.indexOf('inductionSession.finish()') > capture.lastIndexOf('noteInduction(source, sender, n.ts'));
  ok('every learned auto-add on every path passes the balance veto',
    /if \(await inductionSession\.vetoes\(body, sender \|\| null, ts, match\.induced, match\.fields\)\) (?:return null;|\{\s*\n\s*\/\/[^\n]*\n\s*noteFormatLibraryContradiction\(match\.templateId\);\s*\n\s*return null;)/.test(capture) &&
      /posting && await induction\.vetoes\(record\.text, sender \|\| null, observedAt, match\?\.induced === true, match\?\.fields \?\? null\)\.catch\(\(\) => true\)/.test(history) &&
      /posting && await induction\.vetoes\(envelope\.text, sender \|\| null, observedAt, match\?\.induced === true, match\?\.fields \?\? null\)\.catch\(\(\) => true\)/.test(local));
  ok('"Add all" keeps what the person chose on the card on screen',
    /item\.id === possibleItem\.id && possibleAnswer \? possibleAnswer : provenBatch\.confirmations\.get\(item\.id\)/.test(read('src/app/review-alerts.tsx')));
  ok('forgetting a format on the Teach screen forgets its layout too, and teaching links it',
    /dispatch\(\{ type: 'setPrivateAlertFormats', formats, forgotten: true \}\)/.test(store) && /if \(action\.forgotten\)/.test(store) && /await linkTaughtTemplateInduction\(/.test(store));
  ok('induction never posts by itself: no ledger row is built in the induction modules',
    !/\bprivateAlertFormatPosting\(|importBatch\(|amountFils/.test(runtimeSource) && !/amountFils/.test(read('src/lib/template-induction.ts')));
  ok('when induction cannot start, its stand-in still keeps an induced match in Review (fails closed)',
    [history, local].every((file) => /vetoes: async \(_source, _sender, _observedAt, induced = false\) => induced,/.test(file) &&
      !/vetoes: async \(\) => false/.test(file)));
  ok('parser-version repair passes never learn', /enabled: !options\.historyRepair/.test(capture));
  ok('a closed-app wake never creates the device key', /createKey: !options\.headless/.test(capture) && /headless: !liveLedgerAdapter/.test(background));
  ok('backups never carry the evidence, and a restore starts empty',
    /templateInduction: _templateInduction,/.test(store) && /templateInduction: emptyTemplateInductionStore\(\) \}/.test(store) &&
      /next\.templateInduction = action\.type === 'hydrate'\s*\? normalizeTemplateInductionStore\(next\.templateInduction\) : emptyTemplateInductionStore\(\);/.test(store));
  ok('an undo, delete or correction of an induced row blocks its template', (store.match(/unlearnInductionOf\(state,/g) ?? []).length >= 4);
  ok('forgetting all formats (and the device key) forgets the evidence too',
    /if \(action\.formats\.templates\.length === 0\) \{\s*return \{ \.\.\.state, privateAlertFormats: action\.formats, templateInduction: emptyTemplateInductionStore\(\) \};/.test(store) &&
      (store.match(/dispatch\(\{ type: 'setPrivateAlertFormats', formats, forgotten: true \}\)/g) ?? []).length === 2);
  ok('the person\'s confirmation labels the template; "Not a transaction" blocks it',
    /await labelTemplateInduction\(/.test(store) && /await rejectTemplateInduction\(/.test(store));
  ok('an induced format is stored like the other private formats (encrypted state, validated)',
    /format\.status === 'validated' \|\| format\.status === 'taught' \|\| format\.status === 'induced'/.test(store));
}

Promise.all(suites).then(() => {
  console.log(`\ntemplate-induction: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}, (error) => { console.error(error); process.exit(1); });
