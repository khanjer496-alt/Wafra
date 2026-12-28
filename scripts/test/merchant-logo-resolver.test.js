const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '../..');
const APP_EXTRA = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo.extra;
/**
 * A virtual clock: timers fire in order of their due time, one per turn, and
 * time jumps to each due time, so Apple's per-minute window (the resolver
 * waits for a turn) passes instantly and timers due together wake together.
 * Timers a lookup clears first (its own 4s timeout) never move it.
 */
function virtualClock() {
  let now = Date.now();
  let nextId = 1;
  let driver = null;
  const timers = new Map();
  const RealDate = Date;
  class VirtualDate extends RealDate {
    static now() { return now; }
  }
  const drive = () => {
    driver = null;
    if (timers.size === 0) return;
    const [id, timer] = [...timers].reduce((a, b) => (b[1].due < a[1].due ? b : a));
    timers.delete(id);
    now = Math.max(now, timer.due);
    timer.callback();
    if (timers.size > 0 && !driver) driver = setImmediate(drive);
  };
  return {
    Date: VirtualDate,
    setTimeout(callback, ms = 0) {
      const id = nextId++;
      timers.set(id, { due: now + ms, callback });
      if (!driver) driver = setImmediate(drive);
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
  };
}

function load({ fetchImpl = async () => ({ ok: false, json: async () => [] }), data = new Map() } = {}) {
  const clock = virtualClock();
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
    // The transfer rules' hashing, for the logo scope rule below.
    if (id.startsWith('@noble/')) return require(id);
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
      AbortController, setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, Date: clock.Date, console, URL,
    }, { filename });
    return exports;
  }
  requireModule('@/lib/logo-cache-lifecycle').setLogoLookupsAllowed(true);
  const resolver = requireModule('@/lib/merchant-logo-resolver');
  return {
    ...resolver,
    // The app passes merchantLogoScope's answer; these tests exercise the search
    // path unless they say otherwise. The resolver's own default is on-device.
    resolveRemoteMerchantLogo: (title, signal, lookup = 'search') => resolver.resolveRemoteMerchantLogo(title, signal, lookup),
    resolveWithDefaultLookup: resolver.resolveRemoteMerchantLogo,
    identities: requireModule('@/lib/verified-logo-identities'),
    scope: requireModule('@/lib/merchant-logo-scope'),
    country: requireModule('@/lib/country'),
    lifecycle: requireModule('@/lib/logo-cache-lifecycle'),
    now: () => clock.Date.now(),
  };
}

const response = rows => ({ ok: true, status: 200, json: async () => rows });
// Brandfetch answers a list; Apple's App Store search answers { results }.
const empty = url => response(url.startsWith('https://itunes.apple.com/') ? { resultCount: 0, results: [] } : []);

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
    assert.ok(['cdn.brandfetch.io', 'is1-ssl.mzstatic.com', 't3.gstatic.com'].includes(host), `${identity.canonicalName}: allowed host ${host}`);
    const brandfetch = `https://cdn.brandfetch.io/domain/${identity.domain}/fallback/404?c=1idPBg9EKr252UlBUPZ`;
    const site = `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https%3A%2F%2F${identity.domain}&size=128`;
    if (identity.icon === 'site') {
      assert.equal(identity.logoUrl, undefined, `${identity.canonicalName}: a site icon or a fixed icon, not both`);
      assert.equal(logoUrl, site, `${identity.canonicalName}: the brand site's own icon, by its validated domain only`);
      assert.equal(m.identities.fallbackLogoUrl(identity), brandfetch, `${identity.canonicalName}: Brandfetch's if the site icon fails`);
    } else if (identity.logoUrl) {
      assert.equal(logoUrl, identity.logoUrl, `${identity.canonicalName}: the fixed icon is used as written`);
      assert.match(identity.logoUrl, /^https:\/\/is1-ssl\.mzstatic\.com\/image\/thumb\/.+\/256x256bb\.jpg$/,
        `${identity.canonicalName}: a fixed icon is an App Store artwork URL`);
    } else {
      assert.equal(logoUrl, brandfetch);
      assert.equal(m.identities.fallbackLogoUrl(identity), site, `${identity.canonicalName}: the site icon if Brandfetch has none`);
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
  // A tile asks for tile-sized artwork; Recap's large art, and a caller that gives no size, keep the original.
  const plain = 'https://cdn.brandfetch.io/domain/talabat.com/fallback/404?c=x';
  const tile = 'https://cdn.brandfetch.io/domain/talabat.com/w/192/h/192/fallback/404?c=x';
  for (const size of [24, 44, 64]) assert.equal(m.identities.logoImageSource(plain, size).uri, tile, `${size}pt tile`);
  assert.equal(m.identities.logoImageSource(plain).uri, plain);
  assert.equal(m.identities.logoImageSource(plain, 122).uri, plain);
  const apple = m.identities.verifiedMerchantIdentity('keeta').logoUrl;
  assert.equal(m.identities.logoImageSource(apple, 44).uri, apple, 'other hosts are untouched');
}

(async () => {
  let calls = [];
  const appStoreCalls = [];
  const inits = [];
  const data = new Map();
  const m = load({
    data,
    fetchImpl: async (url, init) => {
      // Apple's App Store search (the second source) has nothing for these names.
      if (url.startsWith('https://itunes.apple.com/')) {
        appStoreCalls.push(url);
        return response({ resultCount: 0, results: [] });
      }
      calls.push(url);
      inits.push(init);
      if (url.includes('Aseer%20Time')) return response([
        { name: 'Aseer Time', domain: 'aseertime.com', claimed: false, brandId: 'aseer', qualityScore: 0.7 },
        { name: 'Discover Aseer', domain: 'discoveraseer.com', claimed: false, brandId: 'other' },
      ]);
      // The city is a listed place, so only the brand is searched.
      if (url.includes('/search/Cloudflare?')) return response([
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
        { name: 'Tamara Restaurant', domain: 'tamararestaurant.com', claimed: false, brandId: 'restaurant', qualityScore: 0.7 },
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
        { name: 'Qorvala', domain: 'qorvala.io', claimed: false, brandId: 'qorvala', qualityScore: 0.7 },
      ]);
      if (url.includes('Omar%20Khaled')) return response([
        { name: 'Omar Khaled', domain: 'omarkhaled.com', claimed: false, qualityScore: 0.37 },
      ]);
      if (url.includes('Mirnaz')) return response([
        { name: 'Mirnaz', domain: 'mirnaz-trading-group.com', claimed: false, brandId: 'unrelated', qualityScore: 0.7 },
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
  // Old transactions have no card-purchase marker. Both paths must use
  // the same verified app icon even with all name searches unavailable.
  const beforeYango = [calls.length, appStoreCalls.length];
  for (const title of ['Yango', 'YANGO RIDES DUBAI', 'Yango Ride', 'Yango Taxi', 'YANGO*TRIP', 'YANGO*RIDES DUBAI',
    'Yango *12345', 'يانغو', 'يانجو']) {
    const logo = await m.resolveWithDefaultLookup(title);
    assert.equal(logo?.id, 'official:yango.com', title);
    assert.equal(logo.source, 'verified');
    assert.ok(logo.logoUrl.includes('/8a5315a2-d61b-7019-582f-582d9d4c7020/'), 'the verified Yango ride app icon');
    assert.deepEqual(await m.resolveRemoteMerchantLogo(title), logo);
  }
  for (const title of ['Yango Play', 'Yango Car Repair', 'Yango Trading', 'يانغو للخياطة']) {
    assert.equal(await m.resolveWithDefaultLookup(title), null, title);
  }
  for (const title of ['YANGO*PLAY', 'Yango *Play', 'يانغو*للخياطة', 'Yango Rides*Play', 'Yango Taxi*Alice',
    'YANGO*1234 Alice Smith', 'Yango * 12 Bob', 'PAYPAL *YANGO*1234 Alice Smith', 'يانجو*١٢٣٤ علي']) {
    assert.equal(await m.resolveWithDefaultLookup(title), null, title);
    assert.equal(await m.resolveRemoteMerchantLogo(title), null, title);
  }
  assert.deepEqual([calls.length, appStoreCalls.length], beforeYango, 'no search for reviewed rides or unverified payees');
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
  assert.equal(payout?.domain, 'talabat.com', 'a reviewed brand followed by a harmless descriptor is that brand');
  assert.equal(payout?.source, 'verified');

  // A reviewed brand followed by its branch, area or mall is that brand, without a search;
  // a business-type word after it, a one-short-word alias or a bank name is not.
  const searchesBefore = calls.length;
  for (const [title, domain] of [
    ['ADNOC Khalidiya 579', 'adnoc.ae'], ['LULU HYPERMARKET AL WAHDA', 'luluhypermarket.com'],
    ['CARREFOUR CITY CENTRE MIRDIF', 'carrefour.com'], ['Talabat Mart JLT Cluster D', 'talabat.com'],
  ]) {
    const value = await m.resolveRemoteMerchantLogo(title);
    assert.equal(value?.domain, domain, title);
    assert.equal(value?.source, 'verified', title);
  }
  assert.equal(calls.length, searchesBefore, 'a reviewed brand with its branch name spends no search');
  assert.equal((await m.resolveRemoteMerchantLogo('APPLE PAY NOON'))?.domain, 'noon.com', 'a phone wallet before the merchant names the payment method');
  // Only brands marked `branches` match as a prefix: a name that is also a word,
  // a person or a place never does, whatever follows it.
  for (const title of ['Apple Cafe', 'Starbucks Secret Donation', 'Panda Express', 'Emirates Post', 'Noon Bakery', 'Careem Plumbing', 'Du Bai Gifts',
    'EMIRATES DRIVING COMPANY', 'EMIRATES RED CRESCENT', 'EMIRATES DRAW', 'EMIRATES HOSPITALS GROUP', 'EMIRATES PALACE',
    'PANDA WOK', 'PANDA GARDEN', 'COSTA CRUISES', 'THREE TUNS', 'THREE HORSESHOES PUB', 'STEAM CAR WASH',
    'SPLASH CAR WASH', 'CLAUDE MARTIN', 'APPLE TAXIS', 'INDIGO PAINTS', 'TESCO BANK', 'STARBUCKS RESERVE ROASTERY']) {
    const value = await m.resolveRemoteMerchantLogo(title);
    assert.ok(value?.source !== 'verified', `${title}: not the reviewed brand its first word names`);
  }

  assert.equal((await m.resolveRemoteMerchantLogo('Qorvala'))?.domain, 'qorvala.io',
    'an unclaimed exact name is accepted when its own domain spells it');
  assert.equal(await m.resolveRemoteMerchantLogo('Omar Khaled'), null,
    "a thin unclaimed profile (a person's own site) is never a merchant logo, even when its domain spells the name");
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

  const bounded = load({ fetchImpl: async url => empty(url) });
  for (let i = 0; i < 600; i++) {
    // A letters-only varying word: cleanup intentionally removes store numbers
    // and everything after one, so a digit would collapse the names.
    const word = i.toString(26).replace(/./g, c => String.fromCharCode(97 + parseInt(c, 26)));
    await bounded.resolveRemoteMerchantLogo(`Synthetic ${word} Merchant`);
  }
  const cache = bounded.getMerchantLogoCacheDiagnostics();
  assert.ok(cache.memoryEntries <= cache.memoryLimit, 'merchant logo metadata cache is bounded');
  assert.equal(cache.memoryLimit, 512);
  assert.ok(cache.peakMemoryEntries <= cache.memoryLimit, 'merchant logo cache never exceeds its ceiling even transiently');
  assert.ok(cache.memoryEvictions > 0, 'older in-memory merchant metadata is evicted; nothing is kept on disk');

  // Fast scrolling: lookups wait in one first-come line for three search slots.
  // A row still on screen is never dropped; a row that scrolls away leaves the
  // line without sending anything.
  let releaseSaturated;
  const saturatedGate = new Promise(resolve => { releaseSaturated = resolve; });
  const saturatedSearches = [];
  let inFlight = 0;
  let peakInFlight = 0;
  const saturated = load({ fetchImpl: async url => {
    if (!url.startsWith('https://api.brandfetch.io/')) return empty(url);
    saturatedSearches.push(decodeURIComponent(new URL(url).pathname.split('/').pop()));
    peakInFlight = Math.max(peakInFlight, ++inFlight);
    await saturatedGate;
    inFlight--;
    return empty(url);
  } });
  const queuedName = i => `Queued ${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))} Merchant`;
  const queuedRows = Array.from({ length: 40 }, () => new AbortController());
  const saturatedJobs = queuedRows.map((row, i) => saturated.resolveRemoteMerchantLogo(queuedName(i), row.signal));
  await new Promise(resolve => setImmediate(resolve));
  const duringSaturation = saturated.getMerchantLogoCacheDiagnostics();
  assert.equal(duringSaturation.pendingEntries, 40, 'every row on screen keeps its lookup; none is dropped');
  assert.equal(duringSaturation.searchLimit, 3);
  assert.equal(saturatedSearches.length, 3, 'at most three searches at once');
  assert.equal(duringSaturation.queuedSearches, 37, 'the rest wait their turn');
  for (let i = 10; i < 20; i++) queuedRows[i].abort();
  assert.equal(saturated.getMerchantLogoCacheDiagnostics().queuedSearches, 27, 'rows that scroll away leave the line at once');
  releaseSaturated();
  const saturatedResults = await Promise.all(saturatedJobs);
  assert.ok(saturatedResults.every(value => value === null));
  assert.ok(peakInFlight <= 3, 'never more than three searches in flight');
  assert.deepEqual(saturatedSearches, queuedRows.map((_, i) => queuedName(i)).filter((_, i) => i < 10 || i >= 20),
    'every row still on screen is searched, first come first served; no row that left is');
  const afterSaturation = saturated.getMerchantLogoCacheDiagnostics();
  assert.equal(afterSaturation.pendingEntries, 0, 'no unresolved work is retained');
  assert.equal(afterSaturation.abandonedLookups, 10);

  // A row that scrolls away while its lookup waits for a slot sends nothing; a
  // row whose search is already in flight cancels the request.
  let releaseBusy;
  const busyGate = new Promise(resolve => { releaseBusy = resolve; });
  const busySent = [];
  const busy = load({ fetchImpl: async (url, init) => {
    busySent.push({ url: decodeURIComponent(url), signal: init.signal });
    if (url.startsWith('https://api.brandfetch.io/')) await busyGate;
    return empty(url);
  } });
  const busyRows = [0, 1, 2].map(() => new AbortController());
  const busyJobs = busyRows.map((row, i) => busy.resolveRemoteMerchantLogo(`Busy ${'abc'[i]} Merchant`, row.signal));
  const waitingRow = new AbortController();
  const waitingJob = busy.resolveRemoteMerchantLogo('Waiting Zorvilo Merchant', waitingRow.signal);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(busySent.length, 3, 'three searches fill the slots; the fourth row waits');
  waitingRow.abort();
  busyRows[0].abort();
  assert.equal(busySent[0].signal.aborted, true, "the in-flight request of a row that scrolled away is cancelled");
  assert.equal(busySent[1].signal.aborted, false, 'the other rows\' requests are not');
  releaseBusy();
  assert.equal(await waitingJob, null);
  await Promise.all(busyJobs);
  assert.ok(!busySent.some(({ url }) => url.includes('Waiting Zorvilo')), 'a row gone before its turn never reaches Brandfetch or Apple');
  assert.ok(!busySent.some(({ url }) => url.startsWith('https://itunes.apple.com/') && url.includes('Busy a')),
    'a cancelled lookup does not go on to Apple');
  assert.equal(busySent.filter(({ url }) => url.startsWith('https://itunes.apple.com/')).length, 2, 'the rows still shown do');

  // A row that comes back right after scrolling away starts afresh instead of
  // sharing the abandoned lookup's empty answer.
  const returning = load({ fetchImpl: async url => (url.includes('/search/Zorvilo%20Returns?')
    ? response([{ name: 'Zorvilo Returns', domain: 'zorviloreturns.com', claimed: true }]) : empty(url)) });
  const leftRow = new AbortController();
  const left = returning.resolveRemoteMerchantLogo('Zorvilo Returns', leftRow.signal);
  leftRow.abort();
  const back = returning.resolveRemoteMerchantLogo('Zorvilo Returns', new AbortController().signal);
  assert.equal(await left, null);
  assert.equal((await back)?.domain, 'zorviloreturns.com', 'the remounted row gets the logo');

  console.log('✓ merchant logos search globally from cleaned names, reject ambiguous/non-merchant matches, keep results for the session only, and draw only reviewed artwork hosts');
})()
  .then(() => countryAndAppStore())
  .catch(error => { console.error(error); process.exitCode = 1; });

// The user's country ranks Brandfetch results, and Apple's App Store search is
// the second source, inside Apple's rate limit and only for rows still on screen.
async function countryAndAppStore() {
  const appStore = [];
  const m = load({
    fetchImpl: async url => {
      if (url.startsWith('https://itunes.apple.com/')) {
        appStore.push(url);
        const term = new URL(url).searchParams.get('term').toLowerCase();
        if (term === 'zorvilo') return response({ results: [
          { trackName: 'Zorvilo Fan Guide', sellerUrl: 'https://fans.example' },
          { trackName: 'Zorvilo - Food, Grocery & More', sellerUrl: 'https://www.zorvilo.com/', artworkUrl512: 'https://is4-ssl.mzstatic.com/x/512x512bb.jpg' },
        ] });
        // An app called exactly the name, by a developer whose site does not spell it: not evidence.
        if (term === 'sara khan') return response({ results: [{ trackName: 'Sara Khan', sellerUrl: 'https://portfolio-builder.app' }] });
        return response({ resultCount: 0, results: [] });
      }
      if (url.includes('/search/BRISKO?')) return response([
        { name: 'Brisko', domain: 'brisko.com', claimed: true },
        { name: 'Brisko Jordan', domain: 'brisko.com.jo', claimed: false, qualityScore: 0.7 },
      ]);
      if (url.includes('/search/VELTRANO?')) return response([{ name: 'Veltrano', domain: 'veltrano.es', claimed: false, qualityScore: 0.7 }]);
      if (url.includes('/search/BREVONI?')) return response([
        { name: 'Brevoni', domain: 'brevoni.com', claimed: false, qualityScore: 0.7 },
        { name: 'BREVONI', domain: 'brevoni.nl', claimed: false, qualityScore: 0.7 },
      ]);
      return response([]);
    },
  });
  m.country.setActiveCountry('JO');
  assert.equal((await m.resolveRemoteMerchantLogo('BRISKO 1234 AMMAN'))?.domain, 'brisko.com.jo',
    "the user's own country's site wins: \"Brisko Jordan\" on brisko.com.jo for a user in Jordan");
  m.country.setActiveCountry('GB');
  assert.equal((await m.resolveRemoteMerchantLogo('BRISKO STORES 3021'))?.domain, 'brisko.com',
    'for a user elsewhere the global brand wins');
  m.country.setActiveCountry('DE');
  assert.equal(await m.resolveRemoteMerchantLogo('VELTRANO'), null,
    "an unclaimed same-named business on another country's domain (veltrano.es for a user in Germany) is not the user's merchant");
  m.country.setActiveCountry('NL');
  assert.equal((await m.resolveRemoteMerchantLogo('BREVONI'))?.domain, 'brevoni.nl', 'a local site outranks a global one of the same name');

  m.country.setActiveCountry('QA');
  const zorvilo = await m.resolveRemoteMerchantLogo('ZORVILO DOHA');
  assert.equal(zorvilo?.source, 'app-store', 'no Brandfetch match: the App Store finds the app-first brand');
  assert.equal(zorvilo?.domain, 'zorvilo.com', "the app's own developer website names the brand");
  assert.equal(zorvilo?.logoUrl, 'https://cdn.brandfetch.io/domain/zorvilo.com/fallback/404?c=1idPBg9EKr252UlBUPZ',
    "the logo is the brand's site's, from Brandfetch: Apple's artwork may only promote apps, so it is never drawn");
  const query = new URL(appStore.find(url => /term=ZORVILO&/.test(url)));
  assert.deepEqual([...query.searchParams.keys()], ['term', 'entity', 'country', 'limit'], 'only the cleaned name and storefront go to Apple');
  assert.equal(query.searchParams.get('term'), 'ZORVILO', 'the city is removed before the name leaves the phone');
  assert.equal(query.searchParams.get('country'), 'qa', "the user's own storefront");
  assert.equal(await m.resolveRemoteMerchantLogo('Sara Khan'), null, 'an app named like a person is not the merchant');
  const before = appStore.length;
  await m.resolveRemoteMerchantLogo('ZORVILO DOHA');
  assert.equal(appStore.length, before, 'App Store answers are kept for the session too');

  // Apple: about 20 calls a minute. Wafra sends at most 15 in any minute and
  // lets at most 8 rows wait; a row that scrolls away before its turn is dropped.
  const sent = [];
  const appInits = [];
  let timed;
  timed = load({ fetchImpl: async (url, init) => {
    if (url.startsWith('https://itunes.apple.com/')) {
      sent.push({ at: timed.now(), term: new URL(url).searchParams.get('term') });
      appInits.push(init);
      if (/^Keep /.test(new URL(url).searchParams.get('term'))) return response({ results: [
        { trackName: new URL(url).searchParams.get('term'), sellerUrl: `https://${new URL(url).searchParams.get('term').replace(/\s/g, '').toLowerCase()}.com` },
      ] });
    }
    return empty(url);
  } });
  const gone = new AbortController();
  gone.abort();
  assert.equal(await timed.resolveRemoteMerchantLogo('Unlisted Brand', gone.signal), null);
  assert.equal(sent.length, 0, 'a row that is already gone never reaches Apple');
  assert.equal((await timed.resolveRemoteMerchantLogo('Unlisted Brand')), null);
  assert.equal(sent.length, 1, 'a dropped lookup is not remembered as a miss, so the row can try again');
  assert.ok(appInits.every(init => init.credentials === 'omit' && Object.keys(init.headers ?? {}).length === 0),
    'Apple gets no cookie, no Referer and no client ID');

  // A 'z' first: two bare letters can be a region code ("ca") that cleanup removes.
  const letters = i => `z${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`;
  const names = Array.from({ length: 40 }, (_, i) => `Brand ${letters(i)}`);
  await Promise.all(names.map(name => timed.resolveRemoteMerchantLogo(name)));
  const times = sent.map(call => call.at);
  for (const at of times) {
    assert.ok(times.filter(t => t >= at && t < at + 60_000).length <= 15, 'never more than 15 App Store calls in a minute');
  }
  assert.ok(sent.length > 16, 'rows past the first minute wait for their turn');
  assert.ok(sent.length < names.length + 1, 'rows beyond the waiting line keep their letter instead of queueing without bound');
  const sentBefore = sent.length;
  const neverSent = names.find(name => !sent.some(call => call.term === name));
  assert.ok(neverSent, 'some rows were dropped from the waiting line');
  await timed.resolveRemoteMerchantLogo(neverSent);
  assert.equal(sent.length, sentBefore + 1, 'a row that never got its turn asks Apple again; it was not cached as a miss');

  // Rows that scroll away free their place in line at once, and a merchant
  // still on screen in another row is not given the gone row's empty answer.
  const crowdSent = [];
  const crowd = load({ fetchImpl: async url => {
    if (url.startsWith('https://itunes.apple.com/')) {
      const term = new URL(url).searchParams.get('term');
      crowdSent.push(term);
      if (term === 'Keep Shown') return response({ results: [{ trackName: 'Keep Shown', sellerUrl: 'https://keepshown.com' }] });
    }
    return empty(url);
  } });
  await Promise.all(Array.from({ length: 15 }, (_, i) => crowd.resolveRemoteMerchantLogo(`Fill ${letters(i)}`)));
  const scrolled = Array.from({ length: 7 }, () => new AbortController());
  const waiting = scrolled.map((controller, i) => crowd.resolveRemoteMerchantLogo(`Gone ${letters(i)}`, controller.signal));
  const leaving = new AbortController();
  const staying = new AbortController();
  const first = crowd.resolveRemoteMerchantLogo('Keep Shown', leaving.signal);
  const second = crowd.resolveRemoteMerchantLogo('Keep Shown', staying.signal);
  // Let them reach the line (microtasks only: no timer may fire yet).
  for (let i = 0; i < 50; i++) await Promise.resolve();
  for (const controller of scrolled) controller.abort();
  leaving.abort();
  // The line is full (7 gone rows and Keep Shown); the 7 left, so these new rows get a place.
  const fresh = Array.from({ length: 7 }, (_, i) => crowd.resolveRemoteMerchantLogo(`Fresh ${letters(i)}`));
  assert.ok((await Promise.all(waiting)).every(value => value === null));
  await Promise.all(fresh);
  const freshTerms = crowdSent.filter(term => term.startsWith('Fresh '));
  assert.equal(freshTerms.length, 7, 'rows that scrolled away gave their place in line to rows on screen');
  assert.ok(!crowdSent.some(term => term.startsWith('Gone ')), 'a row that scrolled away is never searched');
  assert.equal((await second)?.domain, 'keepshown.com', 'the row still on screen gets the logo');
  assert.equal((await first)?.domain, 'keepshown.com', 'one lookup per merchant, shared by every row showing it');

  // Apple shows a rate limit as 403 or 429: neither is remembered as "no app".
  let limitedCalls = 0;
  const limited = load({ fetchImpl: async url => {
    if (!url.startsWith('https://itunes.apple.com/')) return empty(url);
    limitedCalls++;
    return { ok: false, status: 403, json: async () => ({}) };
  } });
  assert.equal(await limited.resolveRemoteMerchantLogo('Limited Brand'), null);
  assert.equal(await limited.resolveRemoteMerchantLogo('Limited Brand'), null);
  assert.equal(limitedCalls, 2, 'a throttled App Store search is retried, not cached for a day');

  // What never leaves the phone, to either service.
  const urls = [];
  const probe = load({ fetchImpl: async url => { urls.push(decodeURIComponent(url)); return empty(url); } });
  probe.country.setActiveCountry('GB');
  for (const title of ['Monzo Bank •1234', 'LULU 150.00', 'SPOTIFY 12,99 EUR', '12.99 SPOTIFY', 'ZARA 150.00 AED',
    'Purchase of 150.00 at LULU', 'Transfer to Ahmed Ali', 'Received from John Smith', 'Chase Credit Card 4821']) {
    await probe.resolveRemoteMerchantLogo(title);
  }
  for (const url of urls) {
    // The name sent: Brandfetch's search path, or Apple's term.
    const query = url.startsWith('https://itunes.apple.com/') ? new URL(url).searchParams.get('term')
      : url.replace(/^https:\/\/api\.brandfetch\.io\/v2\/search\//, '').replace(/\?.*$/, '');
    assert.doesNotMatch(query, /\p{N}|Ahmed|John/u, `no digit, amount, card number or person in ${url}`);
  }

  // A person, a family member or a personal pot is never searched, in either
  // language, and no digit of an amount, a reference or an IBAN leaves the phone.
  const personal = [];
  const people = load({ fetchImpl: async url => { personal.push(decodeURIComponent(url)); return empty(url); } });
  for (const title of ['حوالة إلى أحمد', 'تحويل من خالد', 'ارسال الى سارة', 'استلام من محمد', 'Ahmed Ali', 'Received Ahmed Ali',
    'Gift to Sara', 'Sent money to Ali', 'Paid 75 Sara', 'To Ahmed Ali', 'Mohammed Al Mansouri', 'Sara bin Rashid', 'احمد المنصوري',
    'Ref 123 Ahmed', 'Sender 1234', 'Venmo John', 'IBAN AE07 0331 2345 6789 0123 456', 'Private Family Shop', 'Savings for family',
    'Loan from dad', 'Dad account', 'Ahmed personal',
    // A name anywhere after "to", "from", "for" or "by", a transfer or remittance rail anywhere, a form of
    // address, South Asian and Persian names (ی ک ہ folded to their Arabic letters), a handle or an address.
    'Raju Kumar', 'Ahmed Khan', 'Mr John Smith', 'Syed Ahmed Hussain', 'علی رضایی', 'محمد رضا', 'Transfer JOHN SMITH',
    'FT JOHN SMITH', 'Western Union to JOHN SMITH', 'Instant transfer JOHN SMITH', 'IPP JOHN SMITH', 'Aani John Smith',
    'Wise John Smith', 'STC Pay Ahmed', 'Apple Cash John', 'Cash from Raju', 'Zelle JOHN SMITH', 'UPI/raju kumar/123',
    'UPI raju@okaxis', 'john@gmail.com', 'www.johnsmith.com', 'https://pay.me/john', 'لأحمد علي', 'لـ أحمد', 'حوالہ احمد',
    'واریز به علی', 'PAYPAL *JOHNSMITH', 'PP*RAJUKUMAR', 'Maid Priya', 'Driver salary Raju', 'Card ending', 'درهم', 'AED',
    // A kunya and a name, a family name last, and the parser's person-to-person title.
    'Abu Omar', 'Abo Alo', 'Umm Ahmed', 'ابو عمر', 'أم احمد', 'Anoop Kumar', 'Imran Khan', 'Arjun Nair', 'Priyanka Menon',
    'Maria Santos', 'Juan Dela Cruz', 'Kitchen by Sara', 'Food for mom', 'Rent for Sara', 'Transfer to Test Person',
    'Transfer to Priyanka Menon', 'Transfer to محمد سالم',
    // A four- or five-part Gulf name, a trade or a wallet before a name, and a Western name in any order.
    'Mohammed Ahmed Ali Alsh', 'Fatima Ahmed Mohd Alzaa', 'Saad Abdullah M Alqahta', 'Khalid Saeed Salem Alma',
    'Mohammed Abdullah Saad Alqahtani', 'Saadalqahtani', 'Coach Saad Alqahtani', 'Teacher Fatima Hassan', 'Barber Ahmed Ali',
    'Benefit Pay John Smith', 'Gcash John Smith', 'Al Ansari John Smith', 'Network Intl John Smith', 'Smith John', 'J Smith',
    'John Smith Jr', 'Kofi Mensah', 'الحربي محمد', 'محمد عبدالله سعد القحطاني مبلغ', 'عبدالرح',
    // Middle initials, a family name cut short, and the "Al…" family name first or after an initial.
    'Rashid K Almarri Alshamsi', 'Saeed R Almazrouei Alk', 'Fatima A Alzaabi Alm', 'Alqahtani Saad', 'M Alqahtani',
    'Coach M Alqahtani']) {
    assert.equal(await people.resolveRemoteMerchantLogo(title), null, title);
  }
  assert.deepEqual(personal, [], 'no person, family row or account fragment is sent to Brandfetch or Apple');
  // The reviewed catalogue still answers on the phone, and its brands are never searched.
  assert.equal((await people.resolveRemoteMerchantLogo('POS 482 NOON'))?.source, 'verified', '"POS 482 NOON" is noon');
  assert.equal((await people.resolveRemoteMerchantLogo('Carrefour Mall of Emirates'))?.domain, 'carrefour.com');
  // ...before any person check, on either lookup: "by", "for" and "from" after a brand are not a payee.
  for (const [title, domain] of [['Carrefour by Majid Al Futtaim', 'carrefour.com'], ['Talabat for Business', 'talabat.com'],
    ['Spinneys by Waitrose', 'spinneys.com'], ['Starbucks from Noon', 'starbucks.com'], ['Etisalat by e&', 'eand.com']]) {
    for (const lookup of ['search', 'on-device']) {
      assert.equal((await people.resolveRemoteMerchantLogo(title, undefined, lookup))?.domain, domain, `${title} (${lookup})`);
    }
  }
  assert.deepEqual(personal, []);
  // Every other merchant is still searched, by its cleaned name with no digit in it.
  for (const [title, query] of [['Zorvilo Kitchen', 'Zorvilo Kitchen'], ['Salik Auto', 'Salik Auto'], ['du Home Internet', 'du Home Internet'],
    ['POS 482 BRAVELLO', 'BRAVELLO'], ['POS 482 ZORVILO', 'ZORVILO'], ['Quintaro 77 Kitchen', 'Quintaro Kitchen'],
    ['Ostravia Bistro AED 55.00', 'Ostravia Bistro'],
    // A Western name is not guessed: these are shops, and a row passes 'search' only for a card purchase.
    ['John Lewis', 'John Lewis'], ['Paul Smith', 'Paul Smith'],
    // "by", "for" and "from" after the kind of shop it is, and a form of address before a trade.
    ['Brands For Less', 'Brands For Less'], ['Food for Thought', 'Food for Thought'], ['Pay by phone', 'Pay by phone'],
    ['Mr Baker', 'Mr Baker'], ['Mr Tailor', 'Mr Tailor'], ['Abu Ahmed Grocery', 'Abu Ahmed Grocery'],
    // A shop's name before its branch's road, even a road named after a ruler; and "Al…" brands.
    ['Zorvilo Hamdan St', 'Zorvilo Hamdan St'], ['Zorvilo Sheikh Zayed Rd', 'Zorvilo Sheikh Zayed Rd'],
    ['Zorvilo Khalid Bin Waleed', 'Zorvilo Khalid Bin Waleed'], ['Omar Alshamsi Trading', 'Omar Alshamsi Trading'],
    ['Ali Express', 'Ali Express']]) {
    personal.length = 0;
    await people.resolveRemoteMerchantLogo(title);
    assert.ok(personal.some(url => url.startsWith(`https://api.brandfetch.io/v2/search/${query}?`)), `${title}: Brandfetch is asked for "${query}"`);
    assert.ok(personal.some(url => url.startsWith(`https://itunes.apple.com/search?term=${query}&`)), `${title}: then Apple`);
  }

  // A row the app knows is a transfer, income or money movement asks the phone's catalogue only.
  personal.length = 0;
  assert.equal(await people.resolveRemoteMerchantLogo('Zorvilo Lounge', undefined, 'on-device'), null);
  assert.equal((await people.resolveRemoteMerchantLogo('كارفور', undefined, 'on-device'))?.domain, 'carrefour.com');
  assert.deepEqual(personal, [], 'an on-device lookup never leaves the phone');
  // A caller that does not say gets the phone's catalogue only.
  assert.equal(await people.resolveWithDefaultLookup('Zorvilo Lounge'), null);
  assert.equal((await people.resolveWithDefaultLookup('Starbucks'))?.domain, 'starbucks.com');
  assert.deepEqual(personal, [], 'the default lookup is on-device');
  assert.ok(!urls.some(url => url.startsWith('https://itunes.apple.com/') && /Chase|Monzo/.test(url)),
    'a bank or card row never goes to Apple');
  console.log('✓ merchant logos prefer the user\'s country, distrust foreign look-alikes, and use the App Store within Apple\'s limit');
}

{
  const { merchantBrandCandidate } = load();
  for (const title of ['POSTMATES', 'POSHMARK', 'Post Office', 'VisaDirect', 'Paymentology']) {
    assert.equal(merchantBrandCandidate(title), title, 'a brand must not be cut at a payment prefix');
  }
  for (const title of ['POS: CARREFOUR', 'POS-CARREFOUR', 'VISA *CARREFOUR', 'PURCHASE AT CARREFOUR',
    'CARREFOUR •١٢٣٤', 'CARREFOUR ١٢٣٫٤٥ AED']) {
    assert.equal(merchantBrandCandidate(title), 'CARREFOUR', title);
  }
}

{
  // Rows as the screens pass them: the one scope rule decides, then the resolver
  // looks up. A transfer of any answer, income of any category and a reminder the
  // person typed for help at home never leave the phone; a card purchase does.
  (async () => {
    const sent = [];
    const m = load({ fetchImpl: async url => { sent.push(decodeURIComponent(url)); return empty(url); } });
    // Marked a card purchase, so every case below is kept on the phone by its own rule.
    const row = overrides => ({ id: 'r', type: 'expense', title: 'Raju Kumar', category: 'other', amountFils: 50_000,
      date: '2026-12-01', accountId: 'bank', source: 'sms', smsKey: 'k', cardPurchase: true, ...overrides });
    const answered = ownership => ({ isTransfer: true, transferDecision: { version: 1, ownership, decidedAt: 1 } });
    for (const [label, title, lookup] of [
      ['external transfer after "someone else"', 'Raju Kumar', m.scope.merchantLogoScope(row(answered('external')))],
      ['declined transfer', 'Raju Kumar', m.scope.merchantLogoScope(row(answered('none')))],
      ['income filed under other', 'Zorvilo Kitchen', m.scope.merchantLogoScope(row({ type: 'income', title: 'Zorvilo Kitchen' }))],
      ['income from John Smith', 'John Smith', m.scope.merchantLogoScope(row({ type: 'income', title: 'John Smith' }))],
      ['typed reminder "Maid Priya"', 'Maid Priya', m.scope.billLogoScope({ title: 'Maid Priya', category: 'home-services' })],
      // The payee after PayPal's, Ziina's or Mamo's star is as often a person as a shop.
      ['PAYPAL *FARHANAUSMA', 'Farhanausma', m.scope.merchantLogoScope(row({ title: 'Farhanausma', viaProcessor: 'paypal' }))],
      ['ZIINA*JOHN SMITH', 'John Smith', m.scope.merchantLogoScope(row({ title: 'John Smith', viaProcessor: 'ziina' }))],
      ['MAMO*ZORVILO', 'Zorvilo', m.scope.merchantLogoScope(row({ title: 'Zorvilo', category: 'shopping', viaProcessor: 'mamo' }))],
      ['a person-to-person payment the parser titled', 'Transfer to Priyanka Menon',
        m.scope.merchantLogoScope(row({ title: 'Transfer to Priyanka Menon' }))],
      ['a family name last, filed under other', 'Anoop Kumar', m.scope.merchantLogoScope(row({ title: 'Anoop Kumar' }))],
    ]) {
      assert.equal(lookup, 'on-device', label);
      assert.equal(await m.resolveRemoteMerchantLogo(title, undefined, lookup), null, label);
    }
    assert.deepEqual(sent, [], 'none of these rows is searched');
    // A reviewed brand behind a processor still shows its catalogue logo, on the phone.
    const paypalSpotify = m.scope.merchantLogoScope(row({ title: 'Spotify', category: 'entertainment', viaProcessor: 'paypal' }));
    assert.equal(paypalSpotify, 'on-device');
    assert.equal((await m.resolveRemoteMerchantLogo('Spotify', undefined, paypalSpotify))?.domain, 'spotify.com');
    assert.deepEqual(sent, []);
    // Only a row proven to be a card purchase is searched. No marker (1.0.2,
    // a statement line), typed by hand, or renamed by the person: on the phone.
    for (const [label, overrides] of [
      ['1.0.2-era PayPal payee', { title: 'Farhanausma', cardPurchase: undefined }],
      ['1.0.2-era transfer payee', { title: 'Priyanka Menon', cardPurchase: undefined }],
      ['a statement line', { title: 'PAYPAL *ZORVILO', category: 'shopping', cardPurchase: undefined, captureSource: 'pdf' }],
      ['an unmarked purchase in a real category', { title: 'Zorvilo Kitchen', category: 'dining', cardPurchase: undefined }],
      ['hand-entered', { title: 'Lunch with Kofi', category: 'dining', source: 'manual', smsKey: undefined }],
      ['renamed by the person', { title: 'Lunch with Kofi', category: 'dining', userEdited: true, titleEdited: true }],
    ]) assert.equal(m.scope.merchantLogoScope(row(overrides)), 'on-device', label);
    // Category does not matter to a proven card purchase.
    assert.equal(m.scope.merchantLogoScope(row({ title: 'Zorvilo Kitchen', category: 'other' })), 'search');
    const purchase = m.scope.merchantLogoScope(row({ title: 'Paul Smith', category: 'shopping' }));
    assert.equal(purchase, 'search');
    await m.resolveRemoteMerchantLogo('Paul Smith', undefined, purchase);
    assert.ok(sent.some(url => url.startsWith('https://api.brandfetch.io/v2/search/Paul Smith?')), 'a card purchase is searched');
    console.log('✓ transfers, income and typed reminders are never searched; a card purchase is');
  })().catch(error => { console.error(error); process.exitCode = 1; });
}

{
  // A backup written by Wafra 1.0.2 (parser 75, catalogue-only logos): no row carries cardPurchase or
  // viaProcessor, and a restore keeps its rows exactly. Upgrading must search none of them, as 1.0.2 did,
  // while every reviewed brand keeps its catalogue logo.
  (async () => {
    const { isValidBackupState } = require('./build/backup-validation.js');
    const sent = [];
    const m = load({ fetchImpl: async url => { sent.push(decodeURIComponent(url)); return empty(url); } });
    const row = (id, overrides) => ({ id, type: 'expense', amountFils: 9_918, accountId: 'bank', date: '2026-06-15',
      ts: Date.UTC(2026, 5, 15, 13), source: 'sms', smsKey: `s-${id}`, ...overrides });
    const backup = JSON.parse(JSON.stringify({ transactions: [
      row('a', { title: 'Farhanausma', category: 'other' }),
      row('b', { title: 'Farhanausma', category: 'other',
        raw: 'Your Cr.Card XXX7720 was used for AED99.18 on 15/06/2024 17:49:27 at PAYPAL *FARHANAUSMA,9001-GB.' }),
      row('c', { title: 'Farhanausma', category: 'personal-care' }),
      row('d', { title: 'Johnsmith', category: 'other' }),
      row('e', { title: 'Priyanka Menon', category: 'home-services', amountFils: 50_000 }),
      row('f', { title: 'Sample Person', category: 'other', amountFils: 50_000 }),
      row('g', { title: 'PAYPAL *ZORVILO TAILOR', category: 'shopping', captureSource: 'pdf', smsKey: undefined }),
      row('h', { title: 'Lunch with Kofi', category: 'dining', source: 'manual', smsKey: undefined }),
      row('i', { title: 'Carrefour', category: 'groceries' }),
      row('j', { title: 'Starbucks', category: 'dining' }),
      row('k', { title: 'Zorvilo Kitchen', category: 'dining' }),
    ] }));
    assert.equal(isValidBackupState(backup), true, 'the 1.0.2 backup validates');
    const lookups = backup.transactions.map(tx => [tx.title, m.scope.merchantLogoScope(tx)]);
    assert.deepEqual(lookups.filter(([, lookup]) => lookup === 'search'), [], JSON.stringify(lookups));
    const logos = {};
    for (const [title, lookup] of lookups) logos[title] = (await m.resolveRemoteMerchantLogo(title, undefined, lookup))?.domain;
    assert.deepEqual(sent, [], 'nothing from the 1.0.2 backup leaves the phone');
    assert.equal(logos.Carrefour, 'carrefour.com', 'the catalogue answers on the phone');
    assert.equal(logos.Starbucks, 'starbucks.com');
    assert.equal(isValidBackupState({ transactions: [{ ...backup.transactions[0], cardPurchase: true }] }), true);
    assert.equal(isValidBackupState({ transactions: [{ ...backup.transactions[0], cardPurchase: 'yes' }] }), false);
    console.log('✓ a 1.0.2 backup restored into this build searches none of its rows and keeps catalogue logos');
  })().catch(error => { console.error(error); process.exitCode = 1; });
}

{
  // Messages as the parser reads them, through the one scope rule, to the resolver. Every transfer to a person,
  // payment-service payee and person-named row stays on the phone; a card purchase at a shop is searched.
  (async () => {
    const { parseSms } = require('./build/sms-parser.js');
    const sent = [];
    const m = load({ fetchImpl: async url => { sent.push(decodeURIComponent(url)); return empty(url); } });
    const asRow = (p) => ({ id: 'x', type: p.type, title: p.merchant, category: p.categoryGuess, amountFils: p.amountFils,
      date: '2026-10-05', accountId: 'bank', source: 'sms', smsKey: 'k',
      ...(p.transferHint ? { isTransfer: true } : {}), ...(p.paymentFlowSide ? { paymentFlowSide: p.paymentFlowSide } : {}),
      ...(p.cardPaymentSide ? { cardPaymentSide: p.cardPaymentSide } : {}),
      ...(p.viaProcessor ? { viaProcessor: p.viaProcessor } : {}), ...(p.cardPurchase ? { cardPurchase: true } : {}) });
    const uaeNames = ['ROHAN DSILVA', 'PRIYANKA MENON', 'AYESHA KHAN', 'JOHN SMITH', 'MARIA SANTOS'];
    const gulf = name => [
      ['ENBD', `AED 1,000.00 sent to ${name}.`],
      ['ENBD', `AED 1,000.00 sent to ${name} on 05/10/2026 from account XXX1234.`],
      ['ENBD', `Your transfer of AED 1,000.00 to ${name} has been completed. Ref 123456`],
      ['CBQ', `QAR 500.00 has been debited from your account XX1234 for a transfer to ${name} on 05/10/2026. Avl Bal QAR 4,500.00`],
      ['ADCB', `AED 500.00 transferred from your account XXX1234 to ${name} on 05/10/2026. Available balance AED 1,000.00`],
      ['Mashreq', `AED 300.00 sent to ${name} via Aani on 05/10/2026 from a/c XXX1234.`],
      ['ENBD', `Your fund transfer of AED 500.00 to ${name} from account XXX1234 was successful.`],
    ];
    const leaks = [
      ...uaeNames.flatMap(gulf),
      ...['ALICE SMITH', 'DANIEL WONG', 'FARAH ALI', 'LI WEI', 'VISHAL KAPOOR', 'MARIA GONZALEZ',
        'ALICE-SMITH', 'EVA_RODRIGUEZ', 'ALICESMITH'].map(name =>
        ['ENBD', `Purchase of AED 120.00 with Debit Card ending 1234 at ${name}, DUBAI. Avl Balance is AED 1,000.00`]),
      ...['PAYMENT LINK EMMA HART', 'PAYLINK DAVID WONG TAXI', 'QR PAY ALEXA BROWN', 'PAY_LINK EMMA HART'].map(name =>
        ['ADCB', `Your Cr.Card XXX7720 was used for AED50.00 on 15/06/2024 17:49:27 at ${name},DUBAI-AE. Avl. Cr.limit is AED4322.45`]),
      ['BOFA', 'BofA: You sent $250.00 to JOHN SMITH with Zelle(R). Ref# ABC123.'],
      ['BOFA', 'Bank of America: Zelle payment USD 95.00 to SAMPLE PERSON is paid.'],
      ['SCB', 'PKR 1,250.00 sent to HAMZA ALI via Raast from your A/C ****4410 on 06-Oct-26.'],
      ['SCB', 'Raast: PKR 4,750.00 sent to AYESHA KHAN MEEZAN A/C ***8821 from your SCB PK A/C ****4410 on 06-Oct-26. TID 61822'],
      ['DBS', 'DBS Bank: PayNow transfer SGD 88.00 to SAMPLE PAYEE was debited from your account.'],
      ['DBS', 'DBS Bank: PayNow outgoing SGD 88.00 to SAMPLE PAYEE.'],
      ['ADIB', 'تم تحويل مبلغ 500.00 درهم من حسابك رقم XXX1234 الى المستفيد SAMPLE PERSON بتاريخ 05/10/2026'],
      ['ADCB', 'تم تحويل 500 درهم من حسابك 1234 إلى عائشة سالم'],
      ['ADCB', 'Your Cr.Card XXX7720 was used for AED50.00 on 15/06/2024 17:49:27 at PAYPAL *FARHANAUSMA,9001-GB. Avl. Cr.limit is AED4322.45'],
      ['ADCB', 'Your Cr.Card XXX7720 was used for AED50.00 on 15/06/2024 17:49:27 at PAYPAL FARHANAUSMA,4029357733-GB. Avl. Cr.limit is AED4322.45'],
      ['ADCB', 'Your Cr.Card XXX7720 was used for AED50.00 on 15/06/2024 17:49:27 at PAYPAL INST XFER,4029357733-GB. Avl. Cr.limit is AED4322.45'],
      ['ADCB', 'Your Cr.Card XXX7720 was used for AED50.00 on 15/06/2024 17:49:27 at ZIINA JOHN SMITH,DUBAI-AE. Avl. Cr.limit is AED4322.45'],
      ['ADCB', 'Your Cr.Card XXX7720 was used for AED50.00 on 15/06/2024 17:49:27 at MAMO PAY QASR AL ZAIN,DUBAI-AE. Avl. Cr.limit is AED4322.45'],
      ['CHASE', 'Chase: Your card ending 9912 was charged USD 12.10 at SQ *SAMPLE PERSON on 09/21/2026. Available balance USD 12.40.'],
      ['BANK', 'Sample Bank: Your card ending 1234 was charged USD 10.50 to Jane Doe on 2026-09-08. Available balance USD 900.00.'],
    ];
    let rows = 0;
    for (const [sender, body] of leaks) {
      const p = parseSms(body, undefined, { sender });
      if (!p || p.kind !== 'transaction') continue;
      rows++;
      const lookup = m.scope.merchantLogoScope(asRow(p));
      assert.equal(lookup, 'on-device', `${body} -> ${p.merchant}`);
      await m.resolveRemoteMerchantLogo(p.merchant, undefined, lookup);
    }
    // The platform in front of the star is the shop. The passenger's name never reaches the row, so it cannot be asked for.
    for (const name of ['YANGO*12 ALICE SMITH', 'YANGO* 12 ERIK BAUER']) {
      const p = parseSms(`Your Cr.Card XXX7720 was used for AED50.00 on 15/06/2024 17:49:27 at ${name},DUBAI-AE. Avl. Cr.limit is AED4322.45`, undefined, { sender: 'ADCB' });
      assert.equal(p.merchant, 'Yango', name);
    }
    // Typed by hand, and a purchase the person renamed: on the phone too.
    for (const tx of [
      { id: 'm', type: 'expense', title: 'Lunch with Kofi', category: 'dining', amountFils: 4_000, date: '2026-10-05', accountId: 'cash', source: 'manual' },
      { id: 'r', type: 'expense', title: 'Kofi Mensah', category: 'dining', amountFils: 4_000, date: '2026-10-05', accountId: 'bank',
        source: 'sms', cardPurchase: true, userEdited: true, titleEdited: true },
    ]) {
      const lookup = m.scope.merchantLogoScope(tx);
      assert.equal(lookup, 'on-device', tx.title);
      await m.resolveRemoteMerchantLogo(tx.title, undefined, lookup);
    }
    assert.ok(rows >= leaks.length - 4, `most leak messages parse to a row (${rows}/${leaks.length})`);
    assert.deepEqual(sent, [], 'no transfer, payee or typed row leaves the phone');
    for (const [sender, body, title] of [
      ['ADCB', 'Your Cr.Card XXX7720 was used for AED42.00 on 02/11/2026 12:00:00 at ZORVILO KITCHEN,DUBAI-AE. Avl. Cr.limit is AED4280.45', 'Zorvilo Kitchen'],
      ['ENBD', 'Purchase of AED 50.00 with Debit Card ending 1234 at BLOOMFIELD TREATS, DUBAI.', 'Bloomfield Treats'],
      ['ENBD', 'Purchase of AED 50.00 with Debit Card ending 1234 at CITI TAXI, DUBAI.', 'Citi Taxi'],
    ]) {
      const p = parseSms(body, undefined, { sender });
      const lookup = m.scope.merchantLogoScope(asRow(p));
      assert.equal(lookup, 'search', body);
      await m.resolveRemoteMerchantLogo(p.merchant, undefined, lookup);
      assert.ok(sent.some(url => url.includes(title)), `${title} is searched`);
    }
    console.log('✓ transfers to people, payment-service payees, typed and renamed rows never leave the phone; card purchases do');
  })().catch(error => { console.error(error); process.exitCode = 1; });
}

{
  // Round 6: any gateway star, a payee's account or phone in the descriptor, a person-paid category, more
  // given names and Arabic family names, a parser status title, and plans built from such rows: none is searched.
  (async () => {
    const { parseSms } = require('./build/sms-parser.js');
    const { detectSubscriptions } = require('./build/subscriptions.js');
    const sent = [];
    const m = load({ fetchImpl: async url => { sent.push(decodeURIComponent(url)); return empty(url); } });
    const asRow = (p) => ({ id: 'x', type: p.type, title: p.merchant, category: p.categoryGuess, amountFils: p.amountFils,
      date: '2026-10-05', accountId: 'bank', source: 'sms', smsKey: 'k',
      ...(p.transferHint ? { isTransfer: true } : {}), ...(p.viaProcessor ? { viaProcessor: p.viaProcessor } : {}),
      ...(p.cardPurchase ? { cardPurchase: true } : {}) });
    const adcb = d => ['ADCB', `Your Cr.Card XXX7720 was used for AED50.00 on 15/06/2024 17:49:27 at ${d},DUBAI-AE. Avl. Cr.limit is AED4322.45`];
    const enbd = d => ['ENBD', `Purchase of AED 120.00 with Debit Card ending 1234 at ${d}, DUBAI. Avl Balance is AED 1,000.00`];
    const card = d => ['ENBD', `Your Card ending 1234 was used for AED 50.00 at ${d}.`];
    const rajhi = d => ['ALRAJHI', `شراء عبر نقاط البيع\nبطاقة مدى: 1234\nلدى: ${d}\nمبلغ: 50 SAR`];
    const leaks = [
      ...['PAYBY*JOHN SMITH', 'BOTIM PAY*JOHN SMITH', 'PAYIT*JOHN SMITH', 'NETWORK*JOHN SMITH', 'STRIPE*JOHN SMITH',
        'SUMUP *JOHN SMITH', 'SQ JOHN SMITH', 'SQUARE *JOHN SMITH', 'IZ *JANE DOE', 'CASH APP*JANE DOE', 'VENMO *JOHN SMITH',
        'WISE*JOHN SMITH', 'PYPL*JOHNSMITH', 'PP JOHNSMITH', 'TABBY*JOHN SMITH', 'NOON PAY*JOHN SMITH',
        'APPLE CASH*JOHN SMITH', 'STCPAY*ABDULLAH SAAD', 'URPAY*FAISAL', 'JOHN SMITH*PAYPAL'].map(adcb),
      ...['JOHN SMITH', 'SAAD ALQAHTANI', 'JOSE RIZAL', 'EMILY CLARKE', 'DR JOHN SMITH', 'MRS JANE DOE', 'ANAND', 'SHAJI',
        'SIMRAN', 'HAMZA', 'BILAL AHMAD', 'USMAN TARIQ', 'ZAINAB', 'ARJUN', 'DEEPA', 'THOMAS', 'NAYEF'].map(enbd),
      ...['JOHN SMITH for rent', 'JOHN SMITH IBAN AE070331234567890123456', 'JOHN SMITH 050 123 4567',
        'JOHN SMITH MOB 0501234567', 'JOHN.SMITH@GMAIL.COM', 'JOHN SMITH A/C 4521', 'JOHN SMITH ACCT ****4521'].map(card),
      ...['سعد القحطاني', 'نايف الشمري'].map(rajhi),
    ];
    for (const [sender, body] of leaks) {
      const p = parseSms(body, undefined, { sender });
      if (!p || p.kind !== 'transaction') continue;
      const lookup = m.scope.merchantLogoScope(asRow(p));
      await m.resolveRemoteMerchantLogo(p.merchant, undefined, lookup);
    }
    assert.deepEqual(sent, [], 'no gateway payee, named person or payee account leaves the phone');
    // A card purchase under a category often paid to a person, or a title holding a payee's details.
    const row = o => ({ id: 'r', type: 'expense', title: 'Zorvilo Kitchen', category: 'dining', amountFils: 500, date: '2026-10-05',
      accountId: 'bank', source: 'sms', cardPurchase: true, ...o });
    for (const category of ['rent', 'home-services', 'personal-care', 'charity', 'loan']) {
      assert.equal(m.scope.merchantLogoScope(row({ category })), 'on-device', category);
    }
    assert.equal(m.scope.merchantLogoScope(row({ title: 'Piano Lessons', category: 'education' })), 'on-device');
    assert.equal(m.scope.merchantLogoScope(row({ title: 'Bright Minds Academy', category: 'education' })), 'search');
    for (const title of ['Zorvilo Kitchen IBAN AE07', 'Zorvilo A/C', 'Zorvilo Acct', 'Zorvilo Mob', 'zorvilo@example.com']) {
      assert.equal(m.scope.merchantLogoScope(row({ title })), 'on-device', title);
    }
    assert.equal(m.scope.merchantLogoScope(row({})), 'search', 'a card purchase at a shop is still searched');
    // The parser's own titles are never searched, whatever the scope says.
    for (const title of ['Card purchase', 'Account debit', 'Pending Auth', 'Wallet Temp', 'Target Completed', 'Gift']) {
      assert.equal(await m.resolveRemoteMerchantLogo(title, undefined, 'search'), null, title);
    }
    assert.deepEqual(sent, [], 'no structural title is searched');
    // A plan inherits the scope of the charges it was found in.
    const monthly = (title, category, extra) => Array.from({ length: 6 }, (_, i) => ({ id: `${title}-${i}`, type: 'expense', title,
      category, amountFils: 50_000, date: `2026-0${i + 1}-05`, accountId: 'a', source: 'sms', ...extra })).reverse();
    for (const [title, category, extra] of [
      ['Emily Clarke', 'software', { source: 'manual' }],
      ['John Smith', 'software', { viaProcessor: 'paypal' }],
      ['John Smith', 'utilities', { titleEdited: true, userEdited: true, cardPurchase: true }],
      ['Zorvilo Cloud', 'software', {}],
    ]) {
      const [sub] = detectSubscriptions(monthly(title, category, extra), [], new Date('2026-06-20'));
      assert.ok(sub, `${title} is detected`);
      assert.equal(m.scope.subscriptionLogoScope(sub), 'on-device', `${title} ${JSON.stringify(extra)}`);
    }
    // A plan paid to a person is not searched, nor is the reminder made from it.
    const [named] = detectSubscriptions(monthly('Mohammed Abdullah Saad Alqahtani', 'utilities', { cardPurchase: true }), [],
      new Date('2026-06-20'));
    assert.equal(named.logoScope, 'on-device', 'a plan paid to a person');
    const billsSource = fs.readFileSync(path.join(root, 'src/app/(tabs)/bills.tsx'), 'utf8');
    assert.match(billsSource, /sub\.logoScope === 'search' \? \{\} : \{ logoScope: 'on-device' as const \}/,
      'a reminder made from a plan whose name may not be searched is marked');
    const reminder = { title: 'Mohammed Abdullah Saad Alqahtani', category: 'utilities', importIdentity: 'consumer:2222' };
    assert.equal(m.scope.billLogoScope({ ...reminder, logoScope: 'on-device' }), 'on-device', 'a marked reminder keeps its identity, not search');
    assert.equal(m.scope.billLogoScope({ ...reminder, title: 'Zorvilo Power', logoScope: 'on-device' }), 'on-device');
    assert.equal(m.scope.billLogoScope({ ...reminder, title: 'Zorvilo Power' }), 'search', "a bank notice's biller is searched");
    const { mergeImportedBills } = require('./build/bills.js');
    const [refreshed] = mergeImportedBills(
      [{ id: 'b', ...reminder, title: 'Zorvilo Power', amountFils: 100, dueDay: 5, paidMonths: [], autoDetected: true, logoScope: 'on-device' }],
      [{ id: 'n', ...reminder, title: 'Zorvilo Power', amountFils: 120, dueDay: 5, paidMonths: [], autoDetected: true }]);
    assert.equal(refreshed.logoScope, undefined, "the bank's own notice for that biller lifts the mark");
    const [plan] = detectSubscriptions(monthly('Zorvilo Cloud', 'software', { cardPurchase: true }), [], new Date('2026-06-20'));
    assert.equal(m.scope.subscriptionLogoScope(plan), 'search', 'a plan of proven card purchases is searched');
    console.log('✓ gateway payees, named people, payee accounts, person-paid categories and plans of such rows never leave the phone');
  })().catch(error => { console.error(error); process.exitCode = 1; });
}

// What a row can draw in its first frame. Asked through an effect only, every
// logo that scrolled in or came with a search result started as a letter.
{
  const asked = [];
  const m = load({ fetchImpl: async url => {
    asked.push(url);
    if (!url.startsWith('https://api.brandfetch.io/')) return empty(url);
    return response(url.includes('Zorvilo') ? [{ name: 'Zorvilo', domain: 'zorvilo.com', claimed: true, qualityScore: 0.9 }] : []);
  } });
  const plain = value => JSON.parse(JSON.stringify(value ?? null));
  (async () => {
    for (const title of ['Starbucks Dubai Mall', 'Carrefour by Majid Al Futtaim', 'ADCB Credit Card •2518']) {
      const known = m.knownMerchantLogo(title);
      assert.ok(known, `${title}: reviewed, so there at once`);
      assert.deepEqual(plain(known), plain(await m.resolveWithDefaultLookup(title)), title);
      assert.equal(m.knownMerchantLogo(title, 'search'), known, `${title}: the same object, so its tile is not built again`);
    }
    // Nothing to wait for: the row keeps its letter and no idle work is queued.
    for (const title of ['', 'Incoming transfer', 'Pharmacy', 'Mohammed Abdullah Saad Alqahtani', 'Unknown Shop\u202e']) {
      assert.equal(m.knownMerchantLogo(title, 'search'), null, `${title || 'no title'}: never searched`);
    }
    assert.equal(m.knownMerchantLogo('Zorvilo'), null, 'on the phone alone, an unlisted name has no logo');
    assert.deepEqual(asked, [], 'looking at what is known asks nobody');

    assert.equal(m.knownMerchantLogo('Zorvilo', 'search'), undefined, 'only a search can tell');
    const found = await m.resolveRemoteMerchantLogo('Zorvilo');
    assert.equal(found.domain, 'zorvilo.com');
    assert.equal(m.knownMerchantLogo('Zorvilo', 'search'), found, 'the next row has the answer in its first frame');
    assert.equal(m.knownMerchantLogo('POS Zorvilo 1234', 'search'), found, 'whatever else the bank wrote around the name');
    assert.equal(m.knownMerchantLogo('Zorvilo'), null, 'a row that may not be searched does not borrow a search result');
    assert.equal(m.knownMerchantLogo('Quimbrado', 'search'), undefined);
    assert.equal(await m.resolveRemoteMerchantLogo('Quimbrado'), null);
    assert.equal(m.knownMerchantLogo('Quimbrado', 'search'), null, 'a miss is known too');

    // Another country, another answer for the same title.
    m.country.setActiveCountry('BR');
    const brazil = m.knownMerchantLogo('Vivo');
    m.country.setActiveCountry('AE');
    assert.notDeepEqual(plain(m.knownMerchantLogo('Vivo')), plain(brazil), "Vivo is Brazil's phone company there only");

    const before = asked.length;
    const starbucks = m.knownMerchantLogo('Starbucks');
    assert.equal(m.knownMerchantLogo('Starbucks'), starbucks, 'worked out once');
    m.lifecycle.setLogoLookupsAllowed(false);
    assert.equal(m.knownMerchantLogo('Starbucks', 'search'), undefined, 'local-only mode answers nothing');
    m.lifecycle.setLogoLookupsAllowed(true);
    assert.equal(m.knownMerchantLogo('Zorvilo', 'search'), undefined, 'and forgets what was searched');
    assert.notEqual(m.knownMerchantLogo('Starbucks'), starbucks, 'and which titles were looked at');
    assert.equal(asked.length, before);
    console.log('✓ a known logo is answered at once: reviewed names, earlier searches and misses, per country, never in local-only mode');
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
