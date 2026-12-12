import { bankBrandForName } from '@/lib/markets';
import { isLogoCacheGenerationCurrent, logoCacheGeneration, registerLogoCacheReset } from '@/lib/logo-cache-lifecycle';
import { brandfetchRequestHeaders, brandfetchSearchUrl, domainSpellsName, fallbackLogoUrl, identityLogoUrl, verifiedLogoUrl } from '@/lib/verified-logo-identities';

export interface ResolvedBankLogo {
  readonly id: string;
  readonly domain: string;
  readonly canonicalName: string;
  readonly logoUrl: string;
  readonly fallbackLogoUrl?: string;
  readonly source: 'market' | 'search';
}

type CacheRecord = { query: string; value: ResolvedBankLogo | null; expiresAt: number };
type BrandfetchSearchResult = { name?: unknown; domain?: unknown; claimed?: unknown };
const CACHE_PREFIX = 'wafra:bank-logo:v2:';
const POSITIVE_TTL_MS = 180 * 24 * 60 * 60 * 1000;
const NEGATIVE_TTL_MS = 24 * 60 * 60 * 1000;
const SEARCH_TIMEOUT_MS = 4_000;
const MAX_MEMORY_CACHE_ENTRIES = 64;
const MAX_PENDING_RESOLUTIONS = 8;
const memory = new Map<string, CacheRecord>();
const pending = new Map<string, Promise<ResolvedBankLogo | null>>();
let peakMemoryEntries = 0;
let peakPendingEntries = 0;
let memoryEvictions = 0;
let saturatedResolutionDrops = 0;

function remember(key: string, record: CacheRecord): void {
  memory.delete(key);
  memory.set(key, record);
  while (memory.size > MAX_MEMORY_CACHE_ENTRIES) {
    const oldest = memory.keys().next().value as string | undefined;
    if (!oldest) break;
    memory.delete(oldest);
    memoryEvictions += 1;
  }
  peakMemoryEntries = Math.max(peakMemoryEntries, memory.size);
}

function normalized(value: string): string {
  return value.normalize('NFKD').toLowerCase()
    .replace(/\p{M}+/gu, '')
    .replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ').trim();
}

function safeBankName(value: string): string | null {
  if (typeof value !== 'string' || !value.trim() || value.length > 120) return null;
  if (/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/u.test(value)) return null;
  const clean = value.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (/\p{Nd}{4,}/u.test(clean) || /\b(?:account|acct|card)\s*(?:x+|\*+)?\d{2,16}\b/iu.test(clean)) return null;
  const key = normalized(clean);
  if (key.length < 2 || /^\d+$/.test(key)) return null;
  return clean;
}

function cacheKey(name: string): string {
  return CACHE_PREFIX + encodeURIComponent(normalized(name));
}

/** Session memory only: Brandfetch's terms forbid storing Brand Search results. */
function readCached(candidate: string): ResolvedBankLogo | null | undefined {
  const key = cacheKey(candidate);
  const hot = memory.get(key);
  if (hot && hot.expiresAt > Date.now() && hot.query === normalized(candidate)) {
    remember(key, hot);
    return hot.value;
  }
  if (hot) memory.delete(key);
  return undefined;
}

function writeCached(candidate: string, value: ResolvedBankLogo | null, generation: number): void {
  if (!isLogoCacheGenerationCurrent(generation)) return;
  remember(cacheKey(candidate), {
    query: normalized(candidate),
    value,
    expiresAt: Date.now() + (value ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS),
  });
}

function bankNameCore(value: string): string {
  return normalized(value)
    .split(' ')
    .filter(token => !['bank', 'banco', 'banque', 'the', 'plc', 'inc', 'ltd', 'limited', 'group'].includes(token))
    .join(' ');
}

function scoredSearchResult(candidate: string, result: BrandfetchSearchResult): { value: ResolvedBankLogo; score: number } | null {
  if (typeof result.name !== 'string' || typeof result.domain !== 'string') return null;
  const logoUrl = verifiedLogoUrl(result.domain);
  if (!logoUrl) return null;
  const query = normalized(candidate);
  const name = normalized(result.name);
  if (!query || !name) return null;
  const exact = query === name;
  const compactQuery = query.replace(/\s/g, '');
  const compact = compactQuery === name.replace(/\s/g, '');
  const core = bankNameCore(candidate);
  const resultCore = bankNameCore(result.name);
  const claimed = result.claimed === true;
  // An unclaimed exact match counts only when the bank's own domain spells the
  // name, with or without "Bank" (arabbank.com, qnb.com), as the merchant
  // resolver requires.
  const exactBrand = exact && (claimed || domainSpellsName(compactQuery, result.domain)
    || (!!core && domainSpellsName(core.replace(/\s/g, ''), result.domain)));
  let score = exactBrand ? 100 : compact && claimed ? 94 : core && core === resultCore && claimed ? 90 : 0;
  if (!score) return null;
  if (claimed) score += 4;
  return {
    score,
    value: Object.freeze({
      id: `bank:${result.domain}`,
      domain: result.domain,
      canonicalName: result.name.trim(),
      logoUrl,
      source: 'search',
    }),
  };
}

/** null = a successful search with no confident match; undefined = transient lookup failure. */
async function searchBrandfetch(candidate: string, generation: number): Promise<ResolvedBankLogo | null | undefined> {
  const url = brandfetchSearchUrl(candidate);
  if (!url || !isLogoCacheGenerationCurrent(generation)) return undefined;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEARCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, { method: 'GET', credentials: 'omit', headers: brandfetchRequestHeaders(), signal: controller.signal });
    if (!response.ok || !isLogoCacheGenerationCurrent(generation)) return undefined;
    const raw = await response.json();
    if (!Array.isArray(raw)) return undefined;
    const ranked = raw
      .map(result => scoredSearchResult(candidate, result as BrandfetchSearchResult))
      .filter((value): value is { value: ResolvedBankLogo; score: number } => value !== null)
      .sort((a, b) => b.score - a.score);
    return ranked[0]?.value ?? null;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

// A free-form account name can be personal. Only the catalogue research
// tools can enable name discovery with explicit, public sample data.
export async function resolveBankLogo(
  bankName: string | undefined,
  mode: 'catalogue' | 'discovery' = 'catalogue',
): Promise<ResolvedBankLogo | null> {
  const generation = logoCacheGeneration();
  if (generation === null || !bankName) return null;
  const candidate = safeBankName(bankName);
  if (!candidate) return null;
  const known = bankBrandForName(candidate);
  // Bank names learned by the launch parser are canonical. Keep those on the
  // no-search fast path; a loose substring match still does not authorize it.
  if (known?.domain && normalized(known.name) === normalized(candidate)) {
    const identity = { domain: known.domain, logoUrl: known.logoUrl };
    const logoUrl = identityLogoUrl(identity);
    const fallback = fallbackLogoUrl(identity);
    return logoUrl ? Object.freeze({
      id: `bank:${known.domain}`, domain: known.domain, canonicalName: known.name, logoUrl, source: 'market',
      ...(fallback ? { fallbackLogoUrl: fallback } : {}),
    }) : null;
  }
  if (mode !== 'discovery') return null;
  const key = cacheKey(candidate);
  const active = pending.get(key);
  if (active) return active;
  if (pending.size >= MAX_PENDING_RESOLUTIONS) {
    saturatedResolutionDrops += 1;
    return null;
  }
  const request = (async () => {
    const cached = readCached(candidate);
    if (cached !== undefined) return cached;
    const found = await searchBrandfetch(candidate, generation);
    if (!isLogoCacheGenerationCurrent(generation)) return null;
    if (found !== undefined) writeCached(candidate, found, generation);
    return isLogoCacheGenerationCurrent(generation) ? found ?? null : null;
  })().finally(() => {
    if (pending.get(key) === request) pending.delete(key);
  });
  pending.set(key, request);
  peakPendingEntries = Math.max(peakPendingEntries, pending.size);
  return request;
}

/** Source-free process-lifetime counters for tester diagnostics. */
export function getBankLogoCacheDiagnostics() {
  return {
    memoryEntries: memory.size,
    memoryLimit: MAX_MEMORY_CACHE_ENTRIES,
    peakMemoryEntries,
    pendingEntries: pending.size,
    pendingLimit: MAX_PENDING_RESOLUTIONS,
    peakPendingEntries,
    memoryEvictions,
    saturatedResolutionDrops,
  };
}

function clearBankLogoMemoryCache(): void {
  memory.clear();
  pending.clear();
  peakMemoryEntries = 0;
  peakPendingEntries = 0;
  memoryEvictions = 0;
  saturatedResolutionDrops = 0;
}

registerLogoCacheReset(clearBankLogoMemoryCache);
