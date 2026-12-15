'use strict';

/**
 * Runs the shipping merchant-logo resolver over the worldwide evaluation set
 * (fixtures/merchant-logo-eval.js) and scores what a user would see.
 *
 * Network is either replayed from fixtures/merchant-logo-eval-responses.json
 * (the CI suite: offline and deterministic) or fetched live and recorded
 * (scripts/merchant-logo-eval-live.cjs). Three kinds of request are recorded:
 * Brandfetch Brand Search by name, Apple's App Store search by name and
 * storefront, and whether Brandfetch's logo CDN has artwork for a domain
 * (a /fallback/404 URL with no artwork leaves the letter, so it is no logo).
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { BAD_ARTWORK } = require('./fixtures/merchant-logo-eval');

const ROOT = path.resolve(__dirname, '../..');
const RESPONSES = path.join(__dirname, 'fixtures/merchant-logo-eval-responses.json');
const EXPECTED = path.join(__dirname, 'fixtures/merchant-logo-eval-expected.json');
const APP_EXTRA = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8')).expo.extra;
const REFERER = 'https://wafra-app-azg.pages.dev/';

const transpiled = new Map();
function transpile(filename) {
  if (!transpiled.has(filename)) {
    transpiled.set(filename, ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      fileName: filename,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText);
  }
  return transpiled.get(filename);
}

/** A fresh copy of the resolver modules: no cache, queue or rate window carries between rows. */
function loadResolver({ fetchImpl, srcDir = path.join(ROOT, 'src/lib') }) {
  const modules = new Map();
  const storage = {
    async getItem() { return null; }, async setItem() {}, async removeItem() {},
    async getAllKeys() { return []; }, async multiRemove() {},
  };
  function requireModule(id) {
    if (id === 'react-native') return { Platform: { OS: 'ios' } };
    if (id === '@react-native-async-storage/async-storage') return { __esModule: true, default: storage, ...storage };
    if (id === 'expo-constants') return { __esModule: true, default: { expoConfig: { extra: APP_EXTRA } } };
    if (modules.has(id)) return modules.get(id);
    if (!id.startsWith('@/lib/')) throw new Error(`unexpected import ${id}`);
    const filename = path.join(srcDir, id.slice(6) + '.ts');
    const exports = {};
    modules.set(id, exports);
    vm.runInNewContext(transpile(filename), {
      exports, require: requireModule, process: { env: {} }, fetch: fetchImpl,
      AbortController, setTimeout, clearTimeout, console, URL, URLSearchParams, Intl,
    }, { filename });
    return exports;
  }
  requireModule('@/lib/logo-cache-lifecycle').setLogoLookupsAllowed(true);
  return {
    resolver: requireModule('@/lib/merchant-logo-resolver'),
    country: requireModule('@/lib/country'),
  };
}

function readResponses() {
  try {
    return JSON.parse(fs.readFileSync(RESPONSES, 'utf8'));
  } catch {
    return { brandfetch: {}, appStore: {}, cdn: {}, siteIcon: {} };
  }
}

/** With `used`, only the answers this run asked for are kept, so the recording holds no stale requests. */
function writeResponses(store, used) {
  const sorted = (value = {}, keep) => Object.fromEntries(Object.keys(value).filter(key => !keep || keep.has(key)).sort().map(key => [key, value[key]]));
  fs.writeFileSync(RESPONSES, JSON.stringify({
    brandfetch: sorted(store.brandfetch, used?.brandfetch), appStore: sorted(store.appStore, used?.appStore), cdn: sorted(store.cdn, used?.cdn),
    siteIcon: sorted(store.siteIcon, used?.siteIcon),
  }, null, 1) + '\n');
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const PACE_MS = { appStore: 3_500, brandfetch: 1_200 };
const lastCall = { appStore: 0, brandfetch: 0 };

/** Paced, and patient with "Slow down" (429): both services rate-limit by address. */
async function politeFetch(url, init, kind) {
  for (let attempt = 0; ; attempt++) {
    await sleep(Math.max(0, lastCall[kind] + PACE_MS[kind] - Date.now()));
    lastCall[kind] = Date.now();
    const response = await fetch(url, init);
    if (response.ok) return response;
    if (response.status !== 429 && response.status < 500) {
      // Apple answers 400 for a storefront it does not have; the resolver reads that as no app.
      if (kind === 'appStore' && response.status === 400) return { json: async () => ({ resultCount: 0, results: [] }) };
      throw new Error(`${kind} ${response.status}`);
    }
    if (attempt >= 8) throw new Error(`${kind} ${response.status} after ${attempt + 1} tries`);
    await sleep(15_000 * 2 ** Math.min(attempt, 4));
  }
}

/** Only the fields the resolver reads are kept, so the recording stays small and reviewable. */
const trimBrandfetch = rows => (Array.isArray(rows) ? rows : []).map(row => ({
  name: row.name, domain: row.domain, claimed: row.claimed === true,
  ...(typeof row.qualityScore === 'number' ? { qualityScore: Math.round(row.qualityScore * 1000) / 1000 } : {}),
}));
const trimAppStore = body => ({
  resultCount: body.resultCount ?? 0,
  results: (body.results ?? []).map(row => ({
    trackName: row.trackName, sellerName: row.sellerName, artistName: row.artistName,
    sellerUrl: row.sellerUrl, bundleId: row.bundleId, artworkUrl512: row.artworkUrl512,
  })),
});

function requestKind(url) {
  const parsed = new URL(url);
  if (parsed.hostname === 'api.brandfetch.io') {
    return { kind: 'brandfetch', key: decodeURIComponent(parsed.pathname.replace(/^\/v2\/search\//, '')) };
  }
  if (parsed.hostname === 'itunes.apple.com') {
    return { kind: 'appStore', key: `${parsed.searchParams.get('country')}|${parsed.searchParams.get('term')}` };
  }
  throw new Error(`unexpected request ${url}`);
}

function makeFetch(store, { live, missing, used }) {
  return async (url, init = {}) => {
    const { kind, key } = requestKind(url);
    used?.[kind].add(key);
    if (!(key in store[kind])) {
      if (!live) {
        missing.push(`${kind}:${key}`);
        throw new Error('not recorded');
      }
      try {
        if (kind === 'appStore') {
          // Apple: "approximately 20 calls per minute". The recorder stays well under it.
          const response = await politeFetch(url, {}, 'appStore');
          store.appStore[key] = trimAppStore(await response.json());
        } else {
          const response = await politeFetch(url, { headers: { Referer: REFERER } }, 'brandfetch');
          store.brandfetch[key] = trimBrandfetch(await response.json());
        }
      } catch (error) {
        // A live answer that could not be fetched must not pass for "no logo".
        missing.push(`${kind}:${key} (${error.message})`);
        throw error;
      }
    }
    if (init.headers && kind === 'brandfetch' && init.headers.Referer !== REFERER) throw new Error('Brandfetch Referer missing');
    if (kind === 'appStore' && (init.credentials !== 'omit' || Object.keys(init.headers ?? {}).length > 0)) {
      throw new Error('App Store request carries a header or cookie');
    }
    const body = kind === 'brandfetch' ? store.brandfetch[key] : store.appStore[key];
    return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(body)) };
  };
}

/** Whether Brandfetch's CDN draws artwork for this domain (false = the letter stays). */
async function cdnHasLogo(store, domain, { live, missing, used }) {
  used?.cdn.add(domain);
  if (domain in store.cdn) return store.cdn[domain];
  if (!live) {
    missing.push(`cdn:${domain}`);
    return false;
  }
  for (let attempt = 0; ; attempt++) {
    await sleep(150);
    const response = await fetch(`https://cdn.brandfetch.io/domain/${encodeURIComponent(domain)}/fallback/404?c=1idPBg9EKr252UlBUPZ`, {
      method: 'GET', redirect: 'manual',
      headers: { Referer: REFERER, Accept: 'image/webp,image/*', 'User-Agent': 'Wafra/1.0 CFNetwork Darwin' },
    });
    if ((response.status === 429 || response.status >= 500) && attempt < 6) {
      await sleep(10_000 * 2 ** attempt);
      continue;
    }
    if (response.status !== 200 && response.status !== 404) throw new Error(`cdn ${response.status} for ${domain}`);
    store.cdn[domain] = response.status === 200 && /^image\//.test(response.headers.get('content-type') ?? '');
    break;
  }
  return store.cdn[domain];
}

/**
 * The pixel width of a site's own icon from Google's site-icon service, or 0
 * when it has none (404). The app refuses one under MIN_SITE_ICON_PIXELS.
 */
async function siteIconWidth(store, domain, { live, missing, used }) {
  store.siteIcon ??= {};
  used?.siteIcon.add(domain);
  if (domain in store.siteIcon) return store.siteIcon[domain];
  if (!live) {
    missing.push(`siteIcon:${domain}`);
    return 0;
  }
  await sleep(150);
  const response = await fetch(`https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=${encodeURIComponent(`https://${domain}`)}&size=128`);
  if (response.status !== 200 && response.status !== 404) throw new Error(`site icon ${response.status} for ${domain}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const png = bytes.subarray(1, 4).toString('latin1') === 'PNG';
  store.siteIcon[domain] = response.status === 200 && png ? bytes.readUInt32BE(16) : 0;
  return store.siteIcon[domain];
}

const MIN_SITE_ICON_PIXELS = 48;

/** Whether the app would draw this artwork URL, as the tile decides it. */
async function drawable(uri, store, options) {
  const url = new URL(uri);
  if (url.hostname === 'cdn.brandfetch.io') return cdnHasLogo(store, decodeURIComponent(url.pathname.split('/')[2]), options);
  if (url.hostname === 't3.gstatic.com') {
    return (await siteIconWidth(store, new URL(url.searchParams.get('url')).hostname, options)) >= MIN_SITE_ICON_PIXELS;
  }
  return true;
}

function domainAccepted(domain, accepted) {
  const host = domain.toLowerCase().replace(/^www\./, '');
  return accepted.some(want => host === want || host.endsWith(`.${want}`));
}

/** Score one row: what the user sees, and whether a person who knows the merchant would agree. */
async function evaluateRow(row, store, options) {
  const fetchImpl = makeFetch(store, options);
  const { resolver, country } = loadResolver({ fetchImpl, srcDir: options.srcDir });
  country.setActiveCountry(row.country);
  // Each row is a card purchase, so it gets the lookup merchantLogoScope gives one.
  const value = await resolver.resolveRemoteMerchantLogo(row.title, undefined, 'search');
  // The tile draws the first artwork that loads: the logo, then its fallback.
  let shown = null;
  for (const uri of value ? [value.logoUrl, value.fallbackLogoUrl].filter(Boolean) : []) {
    if (await drawable(uri, store, options)) {
      shown = uri;
      break;
    }
  }
  const drawn = shown !== null;
  const badArtwork = drawn && shown.startsWith('https://cdn.brandfetch.io/') && BAD_ARTWORK.includes(value.domain);
  const outcome = !drawn ? 'letter'
    : row.accepted && domainAccepted(value.domain, row.accepted) && !badArtwork ? 'correct' : 'wrong';
  return {
    title: row.title, country: row.country, outcome,
    domain: drawn ? value.domain : null, source: drawn ? value.source : null, logoUrl: shown,
  };
}

async function evaluate(rows, options = {}) {
  const store = options.store ?? readResponses();
  const missing = [];
  const used = { brandfetch: new Set(), appStore: new Set(), cdn: new Set(), siteIcon: new Set() };
  const results = [];
  for (const row of rows) {
    results.push({ row, ...(await evaluateRow(row, store, { ...options, missing, used })) });
  }
  return { results, missing, store, used };
}

function metrics(results) {
  const tally = list => {
    const total = list.length;
    const correct = list.filter(r => r.outcome === 'correct').length;
    const wrong = list.filter(r => r.outcome === 'wrong').length;
    const logoable = list.filter(r => r.row.accepted).length;
    return {
      rows: total, logoable, correct, wrong, letter: total - correct - wrong,
      precision: correct + wrong ? correct / (correct + wrong) : 1,
      wrongRate: total ? wrong / total : 0,
      coverage: logoable ? correct / logoable : 0,
    };
  };
  const byRegion = {};
  for (const result of results) (byRegion[result.row.region] ??= []).push(result);
  return {
    overall: tally(results),
    regions: Object.fromEntries(Object.entries(byRegion).map(([region, list]) => [region, tally(list)])),
  };
}

function formatMetrics({ overall, regions }) {
  const pct = n => `${(n * 100).toFixed(1)}%`;
  const line = (name, m) => `${name.padEnd(24)} rows ${String(m.rows).padStart(3)}  precision ${pct(m.precision).padStart(6)}  wrong ${pct(m.wrongRate).padStart(5)} (${m.wrong})  coverage ${pct(m.coverage).padStart(6)} (${m.correct}/${m.logoable})`;
  return [line('Overall', overall), ...Object.entries(regions).map(([name, m]) => line(name, m))].join('\n');
}

module.exports = { EXPECTED, RESPONSES, evaluate, metrics, formatMetrics, readResponses, writeResponses };
