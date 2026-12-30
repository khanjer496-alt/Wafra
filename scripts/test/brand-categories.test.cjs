// Curated brand table (src/lib/brand-categories.ts) and its fallback hook in
// universal-categorization.ts. Run: node scripts/test/brand-categories.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const load = require('../universal-test/load-ts.cjs').createLoader();
const brands = load('@/lib/brand-categories');
const { categorizeMerchant } = load('@/lib/universal-categorization');
const { CATEGORIES } = load('@/lib/categories');
const { LOCAL_BRANDS } = load('@/lib/local-brands');
const { STRUCTURAL_TITLES } = load('@/lib/sms-parser');
const { MERCHANTS } = require('../parser-ai/category/merchants.cjs');
const { DESCRIPTORS } = require('../parser-ai/category/brand-test-descriptors.cjs');

const { matchBrandCategory, compileBrandTable, compileLocalBrands, normalizeBrandDescriptor } = brands;
const expense = (merchant, market, extra = {}) => categorizeMerchant({ merchant, type: 'expense', meaning: 'purchase', market, ...extra });
const corpus = [...MERCHANTS.map((m) => m.descriptor), ...DESCRIPTORS.map((d) => d.descriptor)];

test('every table row compiles to an existing expense category', () => {
  const ids = new Set(CATEGORIES.filter((c) => c.type === 'expense').map((c) => c.id));
  const rows = compileBrandTable();
  assert.ok(rows.length > 1000);
  for (const row of rows) assert.ok(ids.has(row.category), `${row.table} ${row.pattern} -> ${row.category}`);
  assert.equal(new Set(rows.filter((r) => r.table !== 'GLOBAL').map((r) => r.table)).size, 30);
});

test('an ungated pattern text never maps to two categories', () => {
  const seen = new Map();
  for (const row of compileBrandTable()) {
    if (row.gate) continue;
    const prior = seen.get(row.pattern);
    assert.ok(!prior || prior === row.category, `${row.pattern}: ${prior} vs ${row.category}`);
    seen.set(row.pattern, row.category);
  }
});

test('the prefilter index returns exactly what a full scan returns', () => {
  const brute = (descriptor, market) => {
    const text = normalizeBrandDescriptor(descriptor);
    const hits = [];
    for (const b of [...compileBrandTable(), ...compileLocalBrands(market)]) {
      if (b.gate && b.gate !== market) continue;
      const m = b.regex.exec(text);
      if (m) hits.push({ b, start: m.index, end: m.index + m[0].length });
    }
    if (!hits.length) return null;
    let best = hits[0];
    const own = (h) => h.b.table === market;
    for (const h of hits) if (h.end - h.start > best.end - best.start || (h.end - h.start === best.end - best.start && own(h) && !own(best))) best = h;
    for (const h of hits) {
      if (h.b.category === best.b.category || (best.start === 0 && h.b.local && h.start >= best.end)) continue;
      if (!(h.start >= best.start && h.end <= best.end) || (h.end - h.start === best.end - best.start && !(own(best) && !own(h)))) return null;
    }
    return best.b.category;
  };
  for (const market of ['US', 'ES', 'NL', 'TR', 'CH', 'ZZ']) {
    for (const d of corpus) assert.equal(matchBrandCategory(d, market)?.category ?? null, brute(d, market), `${market}: ${d}`);
  }
});

for (const [descriptor, market, want] of [
  ['UBER *EATS PENDING', 'US', 'dining'], ['UBER *TRIP HELP.UBER.COM', 'US', 'transport'], ['UBEREATS 8005928996', 'GB', 'dining'],
  ['APPLE.COM/BILL 866-712-7753', 'FR', 'software'], ['AMZN MKTP US*2K4TR1', 'US', 'shopping'], ['PAYPAL *NETFLIX 4029357733', 'DE', 'entertainment'],
  ['GOOGLE *YOUTUBEPREMIUM', 'IN', 'entertainment'], ['GOOGLE *GOOGLE STORAGE', 'BR', 'software'], ['TESCO MOBILE', 'GB', 'telecom'],
  ['tesco stores 3345 london', 'GB', 'groceries'], ['KROGER0412', 'US', 'groceries'], ['DIA 2231 MADRID ES', 'ES', 'groceries'],
  ['JUMBO 1432 UTRECHT', 'NL', 'groceries'], ['JUMBO 1432 ZURICH', 'CH', 'shopping'], ['ŞOK MARKET KADIKOY', 'TR', 'groceries'],
  ['BİM BİRLEŞİK MAĞAZALAR', 'TR', 'groceries'], ['A101 KADIKOY', 'TR', 'groceries'],
]) {
  test(`brand: ${descriptor} (${market}) -> ${want}`, () => assert.equal(matchBrandCategory(descriptor, market)?.category, want));
}

for (const [descriptor, market] of [
  ['DIA 2231 MADRID', 'US'], ['DIAMOND DRY CLEANERS', 'ES'], ['ACTION PLUMBING', 'US'], ['BIM BAP KOREAN', 'US'], ['D1 MOTORS', 'US'],
  ['TIMBERLAND OUTLET', 'IT'],['COOP BREWING', 'US'], ['A1012 STORE', 'TR'],
  ['MTA NYCT SUBWAY', 'US'], ['PAYPAL *FARHANAUSMA', 'US'], ['ORANGE COUNTY CHOPPERS', 'US'], ['TARGET SHOOTING RANGE', 'GB'],
  ['BOOTS AND SADDLES', 'US'], ['UBERALL GMBH', 'DE'], ['SHELLFISH SHACK', 'US'], ['A'.repeat(300), 'US'], ['', 'US'],
]) {
  test(`no brand claim: ${descriptor.slice(0, 40)} (${market})`, () => assert.equal(matchBrandCategory(descriptor, market), null));
}

test('the fallback never runs for AE/SA, a missing market or a malformed one', () => {
  for (const market of ['AE', 'SA', 'ae', ' sa ', undefined, null, '', 'GENERIC', 'U']) {
    for (const d of corpus) assert.notEqual(expense(d, market).reason, 'curated-brand-table', `${market}: ${d}`);
  }
});

// A named chain may correct the generic substring vocabulary only where the
// two DISAGREE (WHOLE FOODS MARKET read as dining through "food"). Where they
// agree, the vocabulary's own result, reason included, is unchanged. Only the
// reference behind a known shop's star goes from the title: COOP*O6DHRZ is COOP.
test('the brand table changes a vocabulary result only to correct a contradiction', () => {
  for (const market of ['US', 'GB', 'FR', 'ES', 'TR', 'IN', 'ZZ']) {
    for (const d of corpus) {
      const before = expense(d, undefined);
      if (before.source === 'unresolved' || before.category === 'other') continue;
      const after = expense(d, market);
      // What stands beside the chain in the shop's own language corrects it too: a Dutch "sportschool" is a gym, no school.
      const corrected = after.reason === 'curated-brand-table' || (after.source === 'merchant-activity' && before.source !== 'merchant-activity');
      if (corrected) assert.notEqual(after.category, before.category, `${market}: ${d}`);
      else assert.deepEqual(after, after.merchant === before.merchant ? before : { ...before, merchant: d.split('*')[0].trim() }, `${market}: ${d}`);
    }
  }
});

test('an activity word beside the chain outranks the chain', () => {
  for (const [d, m, category] of [['KROGER FUEL', 'US', 'transport'], ['SAFEWAY FUEL', 'US', 'transport'],
    ['TESCO PETROL', 'GB', 'transport'], ['SAINSBURYS PETROL', 'GB', 'transport'],
    ['AMAZON PRIME', 'US', 'entertainment'], ['TARGET OPTICAL', 'US', 'health']]) {
    assert.equal(expense(d, m).category, category, `${m}: ${d}`);
  }
});

test('a word every chain carries says nothing about its trade', () => {
  const wrong = [
    // British banks print nearly every purchase at Tesco as TESCO STORES 3297.
    ['TESCO STORES 3297', 'GB', 'groceries'], ['TESCO METRO 2211', 'GB', 'groceries'], ['TESCO EXTRA', 'GB', 'groceries'], ['ASDA STORES 4322', 'GB', 'groceries'], ['ALDI STORES', 'GB', 'groceries'],
    ['WM MORRISONS STORE', 'GB', 'groceries'], ['CO-OP GROUP FOOD', 'GB', 'groceries'], ['SAINSBURYS LOCAL', 'GB', 'groceries'], ['KROGER FOOD STORES', 'US', 'groceries'],
    ['EDEKA CENTER MUELLER', 'DE', 'groceries'], ['REWE MARKT GMBH', 'DE', 'groceries'], ['NETTO MARKEN-DISCOUNT', 'DE', 'groceries'], ['CARREFOUR MARKET', 'FR', 'groceries'], ['CARREFOUR EXPRESS', 'ES', 'groceries'],
  ].filter(([d, m, want]) => expense(d, m).category !== want).map(([d, m, want]) => [m, d, want, expense(d, m).category]);
  assert.deepEqual(wrong, []);
});

test('the pump, the travel desk and the food hall of a chain are what they say', () => {
  const wrong = [
    ['TESCO PFS 2323', 'GB', 'transport'], ['ASDA PAY @ PUMP', 'GB', 'transport'], ['SAMSCLUB #1234 GAS', 'US', 'transport'], ['COSTCO GAS #0123', 'US', 'transport'], ['EDEKA TANKSTELLE', 'DE', 'transport'],
    ['E.LECLERC STATION', 'FR', 'transport'], ['E.LECLERC DAC', 'FR', 'transport'], ['SUPER U STATION', 'FR', 'transport'],
    ['E.LECLERC VOYAGES', 'FR', 'travel'], ['COSTCO FOOD COURT', 'US', 'dining'], ['HARRODS FOOD HALL', 'GB', 'groceries'], ['M&S FOODHALL', 'GB', 'groceries'],
    // What a carrier calls travel is a fare.
    ['TfL Travel Charge', 'GB', 'transport'],
  ].filter(([d, m, want]) => expense(d, m).category !== want).map(([d, m, want]) => [m, d, want, expense(d, m).category]);
  assert.deepEqual(wrong, []);
});

test('two patterns that overlap are one chain, and the longer one says what it is', () => {
  assert.equal(matchBrandCategory('E.LECLERC', 'FR')?.category, 'groceries');
  assert.equal(matchBrandCategory('LECLERC STATION', 'FR')?.category, 'transport');
  assert.equal(matchBrandCategory('E.LECLERC STATION 24H', 'FR')?.category, 'transport');
});

test('a named chain corrects a generic substring reading', () => {
  assert.equal(expense('WHOLE FOODS MARKET', undefined).category, 'dining');
  assert.equal(expense('WHOLE FOODS MARKET', 'US').category, 'groceries');
  assert.equal(expense('WHOLE FOODS MARKET', 'US').reason, 'curated-brand-table');
  assert.equal(expense('WHOLE FOODS MARKET', 'AE').category, 'dining', 'AE/SA vocabulary is untouched');
});

test('a brand hit is labelled as vocabulary and not queued for review', () => {
  const r = expense('DIA 2231 MADRID', 'ES');
  assert.equal(r.category, 'groceries');
  assert.equal(r.source, 'merchant-vocabulary');
  assert.equal(r.reason, 'curated-brand-table');
  assert.equal(r.needsReview, false);
  assert.equal(expense('DIA 2231 MADRID', 'US').category, 'other');
});

test('user merchant rules and overrides still outrank the brand table', () => {
  assert.equal(expense('DIA 2231 MADRID', 'ES', { overrides: { 'expense:dia 2231 madrid': 'shopping' } }).category, 'shopping');
  assert.equal(expense('DIA 2231 MADRID', 'ES', { rules: [{ merchant: 'DIA 2231 MADRID', type: 'expense', category: 'health' }] }).category, 'health');
  assert.equal(expense('DIA 2231 MADRID', 'ES', { manualCategory: 'travel' }).category, 'travel');
});

test('income, refunds and transfers are untouched by the brand table', () => {
  assert.equal(categorizeMerchant({ merchant: 'TESCO STORES', type: 'income', market: 'GB' }).category, 'other');
  for (const meaning of ['refund', 'own-transfer', 'card-payment', 'fee']) {
    assert.equal(categorizeMerchant({ merchant: 'TESCO STORES', type: 'expense', meaning, market: 'GB' }).category, 'other');
  }
});

test('matching stays cheap enough for bulk imports', () => {
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < 2000; i++) matchBrandCategory(corpus[i % corpus.length], 'GB');
  const perCallMs = Number(process.hrtime.bigint() - t0) / 1e6 / 2000;
  assert.ok(perCallMs < 2, `${perCallMs.toFixed(3)} ms per call`);
});

// ── national names, country by country (src/lib/local-brands.ts) ─────────────────────────────────────────
const LOCAL = [
  ['SE', 'ICA KVANTUM LIDKOPING', 'groceries'], ['SE', 'Systembolaget 0123', 'groceries'], ['NO', 'REMA 1000 GRUNERLOKKA', 'groceries'], ['DK', 'FØTEX FOOD', 'groceries'], ['FI', 'K-CITYMARKET ESPOO', 'groceries'],
  ['PL', 'BIEDRONKA 1234 WARSZAWA', 'groceries'], ['PL', 'PGE OBROT', 'utilities'], ['CZ', 'ROHLIK.CZ', 'groceries'], ['HU', 'MVM NEXT', 'utilities'], ['GR', 'ΣΚΛΑΒΕΝΙΤΗΣ ΑΘΗΝΑ', 'groceries'], ['RS', 'MAXI 123 BEOGRAD', 'groceries'],
  ['UA', 'СІЛЬПО КИЇВ', 'groceries'], ['RU', 'ПЯТЁРОЧКА 4321', 'groceries'], ['RU', 'МТС', 'telecom'], ['KZ', 'MAGNUM ALMATY', 'groceries'], ['IL', 'שופרסל דיל', 'groceries'], ['IL', 'בשופרסל', 'groceries'],
  ['UG', 'UMEME YAKA', 'utilities'], ['SN', 'SENELEC WOYOFAL', 'utilities'], ['TZ', 'LUKU TANESCO', 'utilities'], ['BD', 'SHWAPNO DHANMONDI', 'groceries'], ['LK', 'KEELLS SUPER', 'groceries'],
  ['TH', 'เซเว่น อีเลฟเว่น', 'groceries'], ['KR', '쿠팡이츠', 'dining'], ['JP', 'セブン－イレブン', 'groceries'], ['JP', 'ｾﾌﾞﾝｲﾚﾌﾞﾝ', 'groceries'], ['CN', '美团', 'dining'], ['TW', '全聯福利中心', 'groceries'], ['HK', '美心MX', 'dining'],
  // Further names in the thirty countries of the table.
  ['US', 'PORTILLOS HOT DOGS 12', 'dining'], ['US', 'SMUD', 'utilities'], ['US', 'MENARDS 3214 DAVENPORT', 'shopping'], ['GB', 'WING YIP CROYDON', 'groceries'], ['GB', 'MENCAP', 'charity'], ['DE', 'RSAG KARTE', 'transport'], ['FR', 'SAPN PEAGE', 'transport'],
  ['ES', 'LLAOLLAO GRAN VIA', 'dining'], ['IT', 'TANNICO.IT', 'groceries'], ['NL', 'KRUIDVAT 7012 UTRECHT', 'personal-care'], ['TR', 'KIGILI FORUM', 'shopping'], ['BR', 'BRETAS 044', 'groceries'], ['IN', 'TNEB CHENNAI', 'utilities'],
  ['ID', 'HARI HARI PASAR SWALAYAN', 'groceries'], ['EG', 'KAZYON 311', 'groceries'], ['EG', 'فوكس سينما', 'entertainment'], ['ZA', 'BOARDMANS MENLYN', 'shopping'], ['KE', 'NAIVAS WESTLANDS', 'groceries'], ['NG', 'IBEDC PREPAID', 'utilities'],
  ['CL', 'COPEC RUTA 5', 'transport'], ['PE', 'TAMBO MIRAFLORES', 'groceries'], ['CR', 'AUTOMERCADO ESCAZU', 'groceries'], ['DO', 'SUPERMERCADO NACIONAL', 'groceries'],
];
test('national chains, utilities and phone companies are known at home, in their own script', () => {
  const wrong = LOCAL.map(([market, name, want]) => [market, name, want, matchBrandCategory(name, market)?.category]).filter(([, , want, got]) => want !== got);
  assert.deepEqual(wrong, []);
});
test('they mean nothing in another country', () => {
  const table = new Set(compileBrandTable());
  for (const [market, name] of LOCAL) for (const abroad of ['US', 'AE', 'SA', null].filter((country) => country !== market)) {
    const hit = matchBrandCategory(name, abroad);
    assert.ok(!hit || hit.table !== market || [...table].some((row) => row.table === market && row.pattern === hit.pattern), `${market} ${name} in ${abroad}: ${hit?.table} ${hit?.pattern}`);
  }
});
test('an everyday word is a shop only as the whole name, a short name only as the first word', () => {
  const hit = (name, market) => matchBrandCategory(name, market)?.category ?? null;
  assert.deepEqual(['SAIL AND ANCHOR', 'GULF BREEZE MOTEL', 'THE BLACKS ARMS'].map((name) => hit(name, 'GB')), [null, null, null]);
  assert.deepEqual(['GULF', 'GULF 1234 LEEDS', 'Gulf - Leeds', 'gulf.co'].map((name) => hit(name, 'GB')), ['transport', 'transport', 'transport', 'transport']);
  assert.deepEqual(['DSW 2231', 'DSW SHOES RENO', 'ACME DSW LLC'].map((name) => hit(name, 'US')), ['shopping', 'shopping', null]);
  assert.deepEqual(['ATM MILANO', 'ATM withdrawal', 'Bar Centrale'].map((name) => hit(name, 'IT')), ['transport', null, 'dining']);
});
test('every national row compiles to an existing category and never belongs to a country with its own grammar', () => {
  const ids = new Set(CATEGORIES.filter((c) => c.type === 'expense').map((c) => c.id));
  for (const country of Object.keys(LOCAL_BRANDS)) {
    assert.match(country, /^[A-Z]{2}$/); assert.ok(country !== 'AE' && country !== 'SA', country);
    for (const row of compileLocalBrands(country)) { assert.ok(ids.has(row.category), `${country} ${row.pattern}`); assert.equal(row.gate, country); }
  }
  assert.deepEqual(compileLocalBrands('__proto__'), []); assert.deepEqual(compileLocalBrands('AE'), []);
});
test('a shop is not found inside a person, a longer word or an ordinary phrase', () => {
  const none = [['HK', '陳美心'], ['HK', '陳翠華'], ['CN', '李永辉'], ['CN', '高德明'], ['CN', '苏宁'], ['TW', '林順發'], ['KR', '배민수'], ['JP', 'ヤマダ タロウ'], ['JP', 'ライオン'], ['JO', 'زينب احمد'], ['CI', 'DIALLO ET CIE'], ['CR', 'ICE CREAM'],
    ['MT', 'KINGS ARMS'], ['BW', 'BTC EXCHANGE'], ['TH', 'PURE YOGA'], ['RU', 'МТСЕНСК'], ['GR', 'ΟΤΕΛΟ']];
  assert.deepEqual(none.map(([market, name]) => [market, name, matchBrandCategory(name, market)]).filter(([, , hit]) => hit), []);
});
test('no national list renames the titles the app writes itself, or a word that says only what happened', () => {
  const titles = [...STRUCTURAL_TITLES, 'Card purchase', 'Top up', 'Top-up', 'Topup', 'Wallet top up', 'Cash withdrawal', 'Interest', 'Cashback', 'Withdrawal', 'Deposit',
    'Transfer', 'Bill payment', 'Loan payment', 'Loan repayment', 'Fee', 'Purchase', 'Direct debit', 'Standing order', 'Debit', 'Credit', 'Card', 'Account', 'Bank', 'Cash', 'Bill',
    'Online purchase', 'Online payment', 'Mobile payment', 'Utility payment', 'Subscription', 'Insurance', 'Unknown'];
  const renamed = Object.keys(LOCAL_BRANDS).flatMap((market) => titles.filter((title) => expense(title, market).category !== expense(title, null).category).map((title) => `${market}: ${title}`));
  assert.deepEqual(renamed, []);
});

test('at one length the reader\'s own country decides what a name sells', () => {
  assert.equal(matchBrandCategory('CIRCLE K', 'HK').category, 'groceries');
  assert.equal(matchBrandCategory('CITILINK', 'RU').category, 'shopping');
  assert.equal(matchBrandCategory('CITILINK', 'ID').category, 'travel');
});
