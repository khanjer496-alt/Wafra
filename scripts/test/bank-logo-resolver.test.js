const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '../..');
const APP_EXTRA = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo.extra;
function load({ fetchImpl = async () => ({ ok: false, json: async () => [] }), data = new Map() } = {}) {
  const storage = {
    async getItem(k) { return data.get(k) ?? null; },
    async setItem(k, v) { data.set(k, v); },
    async removeItem(k) { data.delete(k); },
  };
  const modules = new Map();
  function requireModule(id) {
    if (id === 'react-native') return { Platform: { OS: 'ios' } };
    if (id === '@react-native-async-storage/async-storage') return storage;
    // The real app.json `extra`, as expo-constants exposes it on device.
    if (id === 'expo-constants') return { __esModule: true, default: { expoConfig: { extra: APP_EXTRA } } };
    if (modules.has(id)) return modules.get(id);
    assert.ok(id.startsWith('@/lib/'), id);
    const filename = path.join(root, 'src/lib', id.slice(6) + '.ts');
    const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      fileName: filename,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const exports = {};
    modules.set(id, exports);
    vm.runInNewContext(output, {
      exports, require: requireModule, process: { env: {} }, fetch: fetchImpl,
      AbortController, setTimeout, clearTimeout, console, URL,
    }, { filename });
    return exports;
  }
  requireModule('@/lib/logo-cache-lifecycle').setLogoLookupsAllowed(true);
  const resolver = requireModule('@/lib/bank-logo-resolver');
  return {
    ...resolver,
    marketBanks: requireModule('@/lib/markets').MARKETS.flatMap(market => market.banks),
    onboardingBanks: requireModule('@/lib/onboarding-bank-examples'),
    onboardingAlerts: requireModule('@/lib/onboarding-alert-examples'),
    verifiedLogoUrl: requireModule('@/lib/verified-logo-identities').verifiedLogoUrl,
  };
}

const response = rows => ({ ok: true, json: async () => rows });

(async () => {
  const data = new Map();
  const calls = [];
  const inits = [];
  const m = load({
    data,
    fetchImpl: async (url, init) => {
      calls.push(url);
      inits.push(init);
      if (url.includes('Bank%20of%20America')) return response([
        { name: 'Bank of America', domain: 'bankofamerica.com', claimed: true },
        { name: 'Bank of America Private Bank', domain: 'privatebank.bankofamerica.com', claimed: false },
      ]);
      if (url.includes('Lloyds%20Bank')) return response([
        { name: 'Lloyds Bank', domain: 'lloydsbank.com', claimed: true },
      ]);
      if (url.includes('Societe%20Generale')) return response([
        { name: 'Société Générale', domain: 'societegenerale.com', claimed: true },
      ]);
      // Unclaimed exact names: only a domain that spells the name is evidence of the bank.
      if (url.includes('Qorvane%20Bank')) return response([
        { name: 'Qorvane Bank', domain: 'qorvanebank.com', claimed: false },
      ]);
      if (url.includes('Tervani%20Bank')) return response([
        { name: 'Tervani Bank', domain: 'tervani.com', claimed: false },
      ]);
      if (url.includes('Halvent%20Bank')) return response([
        { name: 'Halvent Bank', domain: 'halvent-holdings.net', claimed: false },
      ]);
      if (url.includes('Chase%20Savings')) return response([
        { name: 'Chase', domain: 'chase.com', claimed: true },
      ]);
      return response([]);
    },
  });

  for (const [name, domain] of [['FAB', 'bankfab.com'], ['Emirates NBD', 'emiratesnbd.com'], ['Al Rajhi', 'alrajhibank.com.sa']]) {
    const logo = await m.resolveBankLogo(name);
    assert.equal(logo.domain, domain);
    assert.equal(logo.source, 'market');
    assert.equal(logo.logoUrl, `https://cdn.brandfetch.io/domain/${domain}/fallback/404?c=1idPBg9EKr252UlBUPZ`);
  }
  // Market banks whose own domain has no correct logo on Brandfetch carry the bank's
  // App Store icon; the corrected domains resolve to their real Brandfetch logos.
  const liv = await m.resolveBankLogo('Liv');
  assert.equal(liv?.source, 'market');
  assert.match(liv?.logoUrl ?? '', /^https:\/\/is1-ssl\.mzstatic\.com\/image\/thumb\/.+\/256x256bb\.jpg$/,
    'Liv draws its own App Store icon, not liv.ae (another company on Brandfetch)');
  for (const [name, domain] of [['CBI', 'cbiuae.com'], ['Bank AlJazira', 'bankaljazira.com'], ['stc pay', 'stcbank.com.sa']]) {
    assert.equal((await m.resolveBankLogo(name))?.logoUrl, `https://cdn.brandfetch.io/domain/${domain}/fallback/404?c=1idPBg9EKr252UlBUPZ`, name);
  }
  for (const bank of m.marketBanks.filter(bank => bank.domain)) {
    assert.equal((await m.resolveBankLogo(bank.name))?.domain, bank.domain, `preserve market bank ${bank.name}`);
  }
  assert.equal(calls.length, 0, 'known launch-market banks stay on the local fast path');

  // The animated onboarding must never regress to UAE examples for global
  // users. Every country Wafra currently carries as a first-class preview gets
  // three real bank domains plus local grocery and utility artwork.
  const onboardingRegions = ['AE', 'SA', 'US', 'GB', 'FR', 'DE', 'ES', 'IT', 'NL', 'IN', 'QA', 'KW', 'BH', 'OM', 'EG', 'JO'];
  for (const regionId of onboardingRegions) {
    const region = m.onboardingBanks.onboardingBankRegion(null, regionId);
    assert.ok(region, `onboarding preview exists for ${regionId}`);
    assert.equal(region.id, regionId);
    assert.ok(region.currency, `onboarding currency exists for ${regionId}`);
    assert.equal(region.banks.length, 3, `onboarding carries exactly three bank examples for ${regionId}`);
    assert.equal(new Set(region.banks.map(bank => bank.domain)).size, 3, `onboarding bank domains stay distinct for ${regionId}`);
    for (const bank of region.banks) {
      assert.match(bank.domain, /^(?:[a-z0-9](?:[a-z0-9-]{0,62})\.)+[a-z]{2,24}$/i, `valid bank domain for ${bank.name}`);
      assert.ok(m.verifiedLogoUrl(bank.domain)?.startsWith('https://cdn.brandfetch.io/domain/'),
        `bank logo has a verified Brandfetch path for ${bank.name}`);
    }

    const alerts = m.onboardingAlerts.onboardingAlertExamples(region, {
      grocery: 'Grocery store', electricity: 'Electricity', salary: 'Salary',
    });
    assert.equal(alerts.length, 3);
    assert.ok(alerts[0].merchant.domain, `local grocery artwork exists for ${regionId}`);
    assert.ok(alerts[1].merchant.domain, `local utility artwork exists for ${regionId}`);
    assert.ok(m.verifiedLogoUrl(alerts[0].merchant.domain), `grocery logo domain is safe for ${regionId}`);
    assert.ok(m.verifiedLogoUrl(alerts[1].merchant.domain), `utility logo domain is safe for ${regionId}`);
    assert.ok(alerts.every(alert => alert.amount.includes(region.currency)), `sample money uses ${region.currency}`);
  }
  assert.equal(m.onboardingBanks.onboardingBankRegion(null, 'ZZ'), null,
    'an unsupported country stays neutral instead of borrowing another country’s banks');

  const boa = await m.resolveBankLogo('Bank of America');
  assert.equal(boa?.domain, 'bankofamerica.com');
  assert.equal(boa?.source, 'search');
  assert.match(calls[0], /\/v2\/search\/Bank%20of%20America\?c=1idPBg9EKr252UlBUPZ$/);
  assert.ok(inits.length > 0 && inits.every(init => init?.credentials === 'omit'),
    'Brandfetch search sends no cookies, so no cookie can become a per-device identifier');
  // Brandfetch's terms: the request names the requesting site, and Brand Search results are never stored.
  assert.ok(inits.every(init => init.headers?.Referer === 'https://wafra-app-azg.pages.dev/'),
    'every search carries the Referer of Wafra\'s public site');
  assert.equal(new URL(APP_EXTRA.privacyPolicyUrl).origin + '/', 'https://wafra-app-azg.pages.dev/');
  assert.deepEqual([...data.keys()], [], 'no Brand Search result is written to device storage');

  const lloyds = await m.resolveBankLogo('Lloyds Bank');
  assert.equal(lloyds?.domain, 'lloydsbank.com');
  assert.equal((await m.resolveBankLogo('Societe Generale Bank'))?.domain, 'societegenerale.com',
    'accent differences do not block a confident global bank match');
  const beforeUnlisted = calls.length;
  assert.equal(await m.resolveBankLogo('Societe Generale'), null,
    'a name the market table does not know and that does not say "bank" stays on the phone');
  assert.equal(calls.length, beforeUnlisted);
  assert.equal(await m.resolveBankLogo('Chase Savings'), null,
    'a claimed bank result still cannot replace a more specific unmatched account label');
  assert.equal((await m.resolveBankLogo('Qorvane Bank'))?.domain, 'qorvanebank.com',
    'an unclaimed exact name is accepted when its own domain spells it');
  assert.equal((await m.resolveBankLogo('Tervani Bank'))?.domain, 'tervani.com',
    'the domain may spell the name without "Bank"');
  assert.equal(await m.resolveBankLogo('Halvent Bank'), null,
    'an unclaimed exact name on an unrelated domain keeps the letter');

  const afterFirstPass = calls.length;
  assert.equal((await m.resolveBankLogo('Bank of America'))?.domain, 'bankofamerica.com');
  assert.equal(await m.resolveBankLogo('Chase Savings'), null);
  assert.equal(calls.length, afterFirstPass, 'bank search hits and misses are kept for the session');

  for (const name of ['Household savings 1234', 'Card **8575', 'Bank\u202e', undefined]) {
    assert.equal(await m.resolveBankLogo(name), null, `unsafe/private account label: ${name}`);
  }
  assert.equal(calls.length, afterFirstPass, 'account/card tails and unsafe strings never become bank searches');

  const cached = {
    query: 'bank of america', expiresAt: Date.now() + 60_000, value: {
      id: 'bank:bankofamerica.com', domain: 'bankofamerica.com', canonicalName: 'Bank of America',
      logoUrl: 'https://attacker.invalid/account', source: 'search',
    },
  };
  let cachedSearches = 0;
  const cachedResolver = load({
    data: new Map([['wafra:bank-logo:v2:bank%20of%20america', JSON.stringify(cached)]]),
    fetchImpl: async () => { cachedSearches++; return response([{ name: 'Bank of America', domain: 'bankofamerica.com', claimed: true }]); },
  });
  assert.equal((await cachedResolver.resolveBankLogo('Bank of America')).logoUrl,
    'https://cdn.brandfetch.io/domain/bankofamerica.com/fallback/404?c=1idPBg9EKr252UlBUPZ',
    'a stored record from an older build cannot choose the image host');
  assert.equal(cachedSearches, 1, 'a stored record from an older build is not used');

  let failures = 0;
  const failing = load({ fetchImpl: async () => { failures++; throw new Error('offline'); } });
  assert.equal(await failing.resolveBankLogo('Worldwide Example Bank'), null);
  assert.equal(await failing.resolveBankLogo('Worldwide Example Bank'), null);
  assert.equal(failures, 2, 'transient failures remain retryable instead of becoming cached misses');

  const bounded = load({ fetchImpl: async () => response([]) });
  for (let i = 0; i < 90; i++) {
    // Letters only: a name with a digit is never searched.
    const word = i.toString(26).replace(/./g, c => String.fromCharCode(97 + parseInt(c, 26)));
    await bounded.resolveBankLogo(`Synthetic ${word} Bank`);
  }
  const cache = bounded.getBankLogoCacheDiagnostics();
  assert.ok(cache.memoryEntries <= cache.memoryLimit, 'bank logo metadata cache is bounded');
  assert.equal(cache.memoryLimit, 64);
  assert.ok(cache.peakMemoryEntries <= cache.memoryLimit, 'bank logo cache never exceeds its ceiling even transiently');
  assert.ok(cache.memoryEvictions > 0, 'older in-memory bank metadata is evicted; nothing is kept on disk');

  let releaseSaturated;
  const saturatedGate = new Promise(resolve => { releaseSaturated = resolve; });
  const saturated = load({ fetchImpl: async () => { await saturatedGate; return response([]); } });
  const saturatedJobs = Array.from({ length: 20 }, (_, i) => saturated.resolveBankLogo(`Queued ${String.fromCharCode(97 + i)} Bank`));
  await new Promise(resolve => setImmediate(resolve));
  const duringSaturation = saturated.getBankLogoCacheDiagnostics();
  assert.equal(duringSaturation.pendingEntries, duringSaturation.pendingLimit,
    'Wallet cannot retain more unresolved bank-logo jobs than the ceiling');
  assert.equal(duringSaturation.pendingLimit, 8);
  assert.ok(duringSaturation.saturatedResolutionDrops > 0);
  releaseSaturated();
  await Promise.all(saturatedJobs);

  // An account named for a person or a pot is not a bank: never searched.
  const named = [];
  const personal = load({ fetchImpl: async url => { named.push(url); return response([]); } });
  for (const bankName of ['Savings for family', 'Dad account', 'Ahmed personal', 'Mohammed Al Mansouri', 'حساب عائلتي', 'Private Family',
    // A restored backup can hold any label: only a name that reads as a bank's is searched.
    'Joint account with wife', 'Holiday pot', 'Emergency fund', 'Wife bank', 'Olivia savings']) {
    assert.equal(await personal.resolveBankLogo(bankName), null, bankName);
  }
  assert.deepEqual(named, [], 'no person or family pot leaves the phone');
  await personal.resolveBankLogo('Faisal Islamic Bank');
  assert.equal(named.length, 1, 'a bank named after a person is still a bank');
  // A label that is a person's name and a bank word, or that holds a digit, is not a bank's name.
  for (const label of ["Sara's Bank", 'John Smith Bank', 'Raju Credit Union', 'Saad Financial Services', 'My Bank 123',
    'Bank 482 John', 'Ahmed bank', 'Priya Financial', 'Emily bank account']) {
    assert.equal(await personal.resolveBankLogo(label), null, label);
  }
  assert.equal(named.length, 1, 'none of those labels leaves the phone');
  // A known bank and a name: only the known bank, from the phone. Any bank word and a name: nothing.
  for (const label of ['Emirates NBD Sara', 'Al Rajhi Bank - Nayef', 'Emirates Islamic Bank (Maryam)', 'Kids bank (Omar)',
    'Bank of America - Alice Smith', 'Unknown Bank (Alice Smith)', 'Example Bank | Li Wei',
    'Bank of America / Alice Smith', 'Unknown Bank, Alice Smith', 'Unknown Bank، Alice Smith',
    'Savings bank Mona', 'Rent bank Priya', 'Bank Kofi', 'Kofi Bank', "Hubby's bank", 'Bank Muscat - Salim', 'Salim Bank Muscat',
    'Alqahtani Bank', 'Bank (S. Alqahtani)', 'Rashid K Almarri bank']) {
    const found = await personal.resolveBankLogo(label);
    assert.ok(found === null || found.source === 'market', label);
  }
  assert.equal(named.length, 1, 'no bank label with a person in it leaves the phone');
  await personal.resolveBankLogo('Alinma Bank');
  assert.equal(named.length, 2, 'an "Al…" word alone is a bank\'s name, not a person\'s');

  // A tile that unmounts cancels its bank's search; one gone before it starts sends nothing.
  let releaseTile;
  const tileGate = new Promise(resolve => { releaseTile = resolve; });
  const tileSent = [];
  const tiles = load({ fetchImpl: async (url, init) => { tileSent.push(init.signal); await tileGate; return response([]); } });
  const tile = new AbortController();
  const shown = tiles.resolveBankLogo('Unmounting Bank', tile.signal);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(tileSent.length, 1);
  tile.abort();
  assert.equal(tileSent[0].aborted, true, 'the request of a tile that left the screen is cancelled');
  releaseTile();
  assert.equal(await shown, null);
  const gone = new AbortController();
  gone.abort();
  assert.equal(await tiles.resolveBankLogo('Never Shown Bank', gone.signal), null);
  assert.equal(tileSent.length, 1, 'a tile already gone sends nothing');

  const bankAvatarSource = fs.readFileSync(path.join(root, 'src/components/ui/bank-avatar.tsx'), 'utf8');
  assert.match(bankAvatarSource, /cachePolicy=\{Platform\.OS === 'android' \? 'disk' : 'memory-disk'\}/,
    'Android remote bank artwork stays off the process-wide decoded-image memory cache');
  assert.match(bankAvatarSource, /requestIdleCallback/,
    'bank artwork enrichment cannot compete with the first navigation frame');

  console.log('✓ bank logos keep known local domains and onboarding stays country-localized');
})().catch(error => { console.error(error); process.exitCode = 1; });
