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
  return { ...requireModule('@/lib/merchant-logo-resolver'), identities: requireModule('@/lib/verified-logo-identities') };
}

const response = rows => ({ ok: true, json: async () => rows });

// The reviewed identity table (docs/1.0.2-logo-review.md): every alias is written
// the way merchantBrandCandidate leaves a title, belongs to exactly one brand, and
// every brand's artwork is a validated URL on an allowed logo host.
{
  const m = load();
  const table = m.identities.verifiedMerchantIdentities();
  assert.ok(table.length >= 150, `the reviewed table covers the common GCC merchants (${table.length})`);
  const seen = new Map();
  for (const identity of table) {
    const logoUrl = m.identities.identityLogoUrl(identity);
    assert.ok(logoUrl, `${identity.canonicalName}: artwork URL validates`);
    const host = new URL(logoUrl).hostname;
    assert.ok(['cdn.brandfetch.io', 'is1-ssl.mzstatic.com'].includes(host), `${identity.canonicalName}: allowed host ${host}`);
    if (identity.logoUrl) {
      assert.equal(logoUrl, identity.logoUrl, `${identity.canonicalName}: the fixed icon is used as written`);
      assert.match(identity.logoUrl, /^https:\/\/is1-ssl\.mzstatic\.com\/image\/thumb\/.+\/256x256bb\.jpg$/,
        `${identity.canonicalName}: a fixed icon is an App Store artwork URL`);
    } else {
      assert.equal(logoUrl, `https://cdn.brandfetch.io/domain/${identity.domain}/fallback/404?c=1idPBg9EKr252UlBUPZ`);
    }
    assert.ok(identity.aliases.length > 0, identity.canonicalName);
    for (const alias of identity.aliases) {
      assert.ok(!seen.has(alias), `alias "${alias}" belongs to ${seen.get(alias)} and ${identity.canonicalName}`);
      seen.set(alias, identity.canonicalName);
      assert.equal(alias, alias.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim(), `alias "${alias}" is normalized`);
      assert.equal(m.merchantBrandCandidate(alias)?.toLowerCase(), alias, `alias "${alias}" survives title cleanup, so it can match`);
      assert.equal(m.identities.verifiedMerchantIdentity(alias)?.canonicalName, identity.canonicalName, alias);
    }
  }
  for (const bad of ['http://is1-ssl.mzstatic.com/a.jpg', 'https://is1-ssl.mzstatic.com.evil.example/a.jpg',
    'https://user@is1-ssl.mzstatic.com/a.jpg', 'https://is1-ssl.mzstatic.com:8443/a.jpg', 'https://example.com/logo.png', 'not a url']) {
    assert.equal(m.identities.officialLogoUrl(bad), null, `rejects ${bad}`);
  }
  // Only Brandfetch's CDN gets Wafra's Referer; Apple's icon CDN gets no extra header.
  assert.equal(m.identities.logoImageSource('https://cdn.brandfetch.io/domain/talabat.com/fallback/404?c=x').headers?.Referer,
    'https://wafra-app-azg.pages.dev/');
  assert.equal(m.identities.logoImageSource(m.identities.verifiedMerchantIdentity('keeta').logoUrl).headers, undefined);
}

(async () => {
  let calls = [];
  const inits = [];
  const data = new Map();
  const m = load({
    data,
    fetchImpl: async (url, init) => {
      calls.push(url);
      inits.push(init);
      if (url.includes('Aseer%20Time')) return response([
        { name: 'Aseer Time', domain: 'aseertime.com', claimed: false, brandId: 'aseer' },
        { name: 'Discover Aseer', domain: 'discoveraseer.com', claimed: false, brandId: 'other' },
      ]);
      if (url.includes('Cloudflare%20San%20Francisco')) return response([
        { name: 'Cloudflare', domain: 'cloudflare.com', claimed: true, brandId: 'cloudflare' },
        { name: 'Cloudflare', domain: 'cloudflare-quic.com', claimed: false, brandId: 'other' },
      ]);
      if (url.includes('Clemta.%20Lewes') || url.includes('Clemta%20Lewes')) return response([
        { name: 'Clemta', domain: 'clemta.com', claimed: true, brandId: 'clemta' },
        { name: 'Lewes Depot', domain: 'lewesdepot.org', claimed: false, brandId: 'lewes' },
      ]);
      if (url.includes('Torbox%20Sheridan')) return response([
        { name: 'TorBox', domain: 'torbox.app', claimed: true, brandId: 'torbox' },
        { name: 'Sheridan Media', domain: 'sheridanmedia.com', claimed: false, brandId: 'sheridan' },
      ]);
      if (url.includes('Apple%20Cafe')) return response([
        { name: 'Apple', domain: 'apple.com', claimed: true, brandId: 'apple' },
      ]);
      if (url.includes('Tamara%20Restaurant')) return response([
        { name: 'Tamara', domain: 'tamara.co', claimed: true, brandId: 'tamara' },
        { name: 'Tamara Restaurant', domain: 'tamararestaurant.com', claimed: false, brandId: 'restaurant' },
      ]);
      if (url.includes('Starbucks%20Secret%20Donation')) return response([
        { name: 'Starbucks', domain: 'starbucks.com', claimed: true, brandId: 'starbucks' },
      ]);
      if (url.includes('Talabat%20sales')) return response([
        { name: 'Talabat', domain: 'talabat.com', claimed: true, brandId: 'talabat' },
        { name: 'Salesforce', domain: 'salesforce.com', claimed: true, brandId: 'salesforce' },
      ]);
      // Made-up unclaimed exact names: only a domain that spells the name is
      // evidence of the merchant; claimed brands keep their own domains.
      if (url.includes('Qorvala')) return response([
        { name: 'Qorvala', domain: 'qorvala.io', claimed: false, brandId: 'qorvala' },
      ]);
      if (url.includes('Mirnaz')) return response([
        { name: 'Mirnaz', domain: 'mirnaz-trading-group.com', claimed: false, brandId: 'unrelated' },
      ]);
      if (url.includes('Velmora')) return response([
        { name: 'Velmora', domain: 'velmoragroup.com', claimed: true, brandId: 'velmora' },
      ]);
      if (url.includes('Sesame%20Al%20Ja%20Qlub')) return response([
        { name: 'Sesame', domain: 'sesamecare.com', claimed: false, brandId: 'wrong' },
        { name: 'Credit Sesame', domain: 'creditsesame.com', claimed: false, brandId: 'also-wrong' },
      ]);
      return response([]);
    },
  });

  for (const [title, domain] of [
    ['Choithrams Dubai', 'choithrams.com'], ['Nesto Hypermarket Sharjah', 'nestogroup.com'],
    ['Sharaf DG Dubai', 'sharafdg.com'], ['Starbucks Riyadh', 'starbucks.com'],
    ['ENOC', 'enoc.com'], ['Emirates Petroleum Com', 'enoc.com'], ['e& UAE', 'eand.com'],
    ['TALABAT', 'talabat.com'], ['CAREEM FOOD', 'careem.com'], ['NOON MINUTES', 'noon.com'],
    ['Carrefour Dubai', 'carrefour.com'], ['DEWA Bill', 'dewa.gov.ae'], ['ADDC', 'taqa.com'],
    ['OPENAI *CHATGPT SUBSCR', 'openai.com'], ['Google *YouTube', 'youtube.com'], ["McDonald's", 'mcdonalds.com'],
  ]) {
    const value = await m.resolveRemoteMerchantLogo(title);
    assert.equal(value?.domain, domain, title);
    assert.equal(value?.source, 'verified');
  }
  assert.equal(calls.length, 0, 'known shortcuts stay local and do not spend search requests');
  assert.equal(m.merchantBrandCandidate('PAYPAL *Aseer Time'), 'Aseer Time',
    'known payment-processor prefixes are removed before brand lookup');
  for (const generic of ['Pharmacy 330', 'Pharmacy', 'CLINIC', 'Gym 1234', 'Hospital Dubai']) {
    assert.equal(m.merchantBrandCandidate(generic), null, `${generic} names no brand, so it is never searched`);
  }
  assert.equal(m.merchantBrandCandidate('Aster Pharmacy'), 'Aster Pharmacy', 'a named pharmacy is still looked up');
  const callsBefore = calls.length;
  for (const [title, domain] of [['ADCB Credit Card •2518', 'adcb.com'], ['FAB Credit Card', 'bankfab.com'], ['ADCB', 'adcb.com']]) {
    const value = await m.resolveRemoteMerchantLogo(title);
    assert.equal(value?.domain, domain, `${title} uses its bank's reviewed domain`);
    assert.equal(value?.source, 'verified');
  }
  const livCard = await m.resolveRemoteMerchantLogo('Liv Credit Card');
  assert.match(livCard?.logoUrl ?? '', /^https:\/\/is1-ssl\.mzstatic\.com\//, "a Liv card row draws the bank's App Store icon");
  assert.equal(livCard?.id, 'official:liv.me');
  // Brandfetch's only "Keeta" (keeta.com) is another company and it has nothing for
  // Keeta's own domains, so Keeta draws its official App Store icon instead.
  for (const title of ['Keeta', 'KEETA', 'Keeta Food', 'Keeta Dubai']) {
    const keeta = await m.resolveRemoteMerchantLogo(title);
    assert.equal(keeta?.source, 'verified', title);
    assert.equal(keeta?.id, 'official:keeta-global.com', title);
    assert.equal(keeta?.logoUrl,
      'https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/3c/3b/09/3c3b09d2-674a-7e37-1814-e9a145fe8231/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/256x256bb.jpg',
      `${title}: Keeta's own App Store icon`);
  }
  for (const [title, host] of [['Salik Recharge', 'is1-ssl.mzstatic.com'], ['Lulu Hypermarket', 'is1-ssl.mzstatic.com'], ['Spotify', 'cdn.brandfetch.io']]) {
    assert.equal(new URL((await m.resolveRemoteMerchantLogo(title)).logoUrl).hostname, host, title);
  }
  assert.equal(await m.resolveRemoteMerchantLogo('Babyshop'), null, 'Babyshop keeps its letter: Brandfetch has another company under that name');
  assert.equal(calls.length, callsBefore, 'bank rows, reviewed brands and blocked names never spend a search');

  const aseer = await m.resolveRemoteMerchantLogo('Payment: Aseer Time Dubai AED 55.00 card ****1234');
  assert.equal(aseer?.domain, 'aseertime.com');
  assert.equal(aseer?.canonicalName, 'Aseer Time');
  assert.equal(aseer?.source, 'search');
  assert.equal(aseer?.logoUrl, 'https://cdn.brandfetch.io/domain/aseertime.com/fallback/404?c=1idPBg9EKr252UlBUPZ');
  assert.match(calls[0], /\/v2\/search\/Aseer%20Time\?c=1idPBg9EKr252UlBUPZ$/,
    'only the cleaned merchant name reaches Brand Search');
  assert.doesNotMatch(calls[0], /55|1234|Dubai/i, 'amount, account tail and location are removed before lookup');
  assert.ok(inits.length > 0 && inits.every(init => init?.credentials === 'omit'),
    'Brandfetch search sends no cookies, so no cookie can become a per-device identifier');
  // Brandfetch's terms: the request names the requesting site, and Brand Search results are never stored.
  assert.ok(inits.every(init => init.headers?.Referer === 'https://wafra-app-azg.pages.dev/'),
    'every search carries the Referer of Wafra\'s public site');
  assert.equal(new URL(APP_EXTRA.privacyPolicyUrl).origin + '/', 'https://wafra-app-azg.pages.dev/');
  assert.deepEqual([...data.keys()], [], 'no Brand Search result is written to device storage');

  const payout = await m.resolveRemoteMerchantLogo('Talabat sales');
  assert.equal(payout?.domain, 'talabat.com', 'claimed brand may match a harmless transaction descriptor suffix');
  assert.equal(payout?.source, 'search');

  assert.equal((await m.resolveRemoteMerchantLogo('Qorvala'))?.domain, 'qorvala.io',
    'an unclaimed exact name is accepted when its own domain spells it');
  assert.equal(await m.resolveRemoteMerchantLogo('Mirnaz'), null,
    'an unclaimed exact name on an unrelated domain is a guess, so the letter stays');
  assert.equal((await m.resolveRemoteMerchantLogo('Velmora'))?.domain, 'velmoragroup.com',
    'a claimed exact brand is accepted on its own domain');
  // The rule cannot know another company owns name.com: an unreviewed name whose
  // unclaimed Brandfetch hit sits on name.com is accepted. Brands where that is
  // wrong (Keeta on keeta.com) are fixed in the reviewed table, which runs first.
  assert.equal((await m.resolveRemoteMerchantLogo('Qorvala'))?.source, 'search');

  const ambiguous = await m.resolveRemoteMerchantLogo('Sesame Al Ja Qlub');
  assert.equal(ambiguous, null, 'a loose first search result must not become the merchant logo');

  for (const [title, domain] of [
    ['Cloudflare San Francisco', 'cloudflare.com'],
    ['Clemta. Lewes', 'clemta.com'],
    ['Torbox Sheridan', 'torbox.app'],
  ]) {
    const value = await m.resolveRemoteMerchantLogo(title);
    assert.equal(value?.domain, domain, `${title}: first claimed brand survives a location/acquirer suffix`);
    assert.equal(value?.source, 'search');
  }

  for (const title of ['Apple Cafe', 'Starbucks Secret Donation']) {
    assert.equal(await m.resolveRemoteMerchantLogo(title), null,
      `${title}: business/category suffix must not impersonate a famous brand`);
  }
  assert.equal((await m.resolveRemoteMerchantLogo('Tamara Restaurant'))?.domain, 'tamararestaurant.com',
    'an exact separate Brandfetch identity remains eligible instead of being rewritten to Tamara');

  const afterFirstPass = calls.length;
  assert.equal((await m.resolveRemoteMerchantLogo('Aseer Time'))?.domain, 'aseertime.com');
  assert.equal(await m.resolveRemoteMerchantLogo('Sesame Al Ja Qlub'), null);
  assert.equal(calls.length, afterFirstPass, 'positive and negative results are kept for the session');

  for (const title of [
    '', 'Incoming transfer', 'ATM withdrawal', 'Credit card payment', 'Salary',
    'https://secret.invalid/path', 'Unknown Shop\u202e',
  ]) {
    assert.equal(await m.resolveRemoteMerchantLogo(title), null, `non-merchant/unsafe title: ${title}`);
  }
  assert.equal(calls.length, afterFirstPass, 'generic financial rows and unsafe strings never start a search');

  // Records persisted by older builds are never read: a new session searches
  // again (session memory only), and upgrade cleanup deletes the old keys.
  const cached = {
    query: 'aseer time', expiresAt: Date.now() + 60_000, value: {
      id: 'brandfetch:aseertime.com', domain: 'aseertime.com', canonicalName: 'Aseer Time',
      logoUrl: 'https://attacker.invalid/private-name', confidence: 0.95, source: 'search',
    },
  };
  let cachedSearches = 0;
  const cachedResolver = load({
    data: new Map([['wafra:merchant-logo:v4:aseer%20time', JSON.stringify(cached)]]),
    fetchImpl: async () => { cachedSearches++; return response([{ name: 'Aseer Time', domain: 'aseertime.com', claimed: true }]); },
  });
  assert.equal((await cachedResolver.resolveRemoteMerchantLogo('Aseer Time')).logoUrl,
    'https://cdn.brandfetch.io/domain/aseertime.com/fallback/404?c=1idPBg9EKr252UlBUPZ');
  assert.equal(cachedSearches, 1, 'a stored record from an older build is not used');

  let failures = 0;
  const failing = load({ fetchImpl: async () => { failures++; throw new Error('offline'); } });
  assert.equal(await failing.resolveRemoteMerchantLogo('Global Example Merchant'), null);
  assert.equal(await failing.resolveRemoteMerchantLogo('Global Example Merchant'), null);
  assert.equal(failures, 2, 'transient network failures are not cached as a 24-hour no-logo result');

  const bounded = load({ fetchImpl: async () => response([]) });
  for (let i = 0; i < 180; i++) {
    // Keep the varying token away from the tail: terminal/location cleanup is
    // intentionally allowed to remove trailing numeric POS/store identifiers.
    await bounded.resolveRemoteMerchantLogo(`Synthetic ${i} Merchant`);
  }
  const cache = bounded.getMerchantLogoCacheDiagnostics();
  assert.ok(cache.memoryEntries <= cache.memoryLimit, 'merchant logo metadata cache is bounded');
  assert.equal(cache.memoryLimit, 128);
  assert.ok(cache.peakMemoryEntries <= cache.memoryLimit, 'merchant logo cache never exceeds its ceiling even transiently');
  assert.ok(cache.memoryEvictions > 0, 'older in-memory merchant metadata is evicted; nothing is kept on disk');

  let releaseSaturated;
  const saturatedGate = new Promise(resolve => { releaseSaturated = resolve; });
  const saturated = load({ fetchImpl: async () => { await saturatedGate; return response([]); } });
  const saturatedJobs = Array.from({ length: 40 }, (_, i) =>
    saturated.resolveRemoteMerchantLogo(`Queued Merchant ${i}`));
  await new Promise(resolve => setImmediate(resolve));
  const duringSaturation = saturated.getMerchantLogoCacheDiagnostics();
  assert.equal(duringSaturation.pendingEntries, duringSaturation.pendingLimit,
    'fast scrolling cannot retain more unresolved merchant jobs than the ceiling');
  assert.equal(duringSaturation.pendingLimit, 24);
  assert.ok(duringSaturation.saturatedResolutionDrops > 0,
    'off-screen enrichment falls back instead of creating an unbounded network backlog');
  releaseSaturated();
  await Promise.all(saturatedJobs);

  console.log('✓ merchant logos search globally from cleaned names, reject ambiguous/non-merchant matches, keep results for the session only, and draw only reviewed artwork hosts');
})().catch(error => { console.error(error); process.exitCode = 1; });
