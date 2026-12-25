import { bankBrandForName } from '@/lib/markets';
import {
  isLogoCacheGenerationCurrent, logoCacheGeneration, logoLookupCallers, registerLogoCacheReset, type LogoLookupCallers,
} from '@/lib/logo-cache-lifecycle';
import { namesAPerson } from '@/lib/person-name';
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
const pending = new Map<string, { request: Promise<ResolvedBankLogo | null>; callers: LogoLookupCallers }>();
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

// What a bank or a credit union calls itself, in the scripts Wafra reads.
const BANK_WORDS = /\b(?:bank|banque|banca|banco|bancorp|bankasi|credit\s+union|building\s+society|financial)\b|بنك|مصرف|بانک/iu;

function safeBankName(value: string): string | null {
  if (typeof value !== 'string' || !value.trim() || value.length > 120) return null;
  if (/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/u.test(value)) return null;
  const clean = value.normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (/\p{Nd}{4,}/u.test(clean) || /\b(?:account|acct|card)\s*(?:x+|\*+)?\d{2,16}\b/iu.test(clean)) return null;
  const key = normalized(clean);
  if (key.length < 2 || /^\d+$/.test(key)) return null;
  return clean;
}

// What is left of a label once the words any bank's name uses are gone:
// "Sara's Bank" → "Sara", "Saad Financial Services" → "Saad".
const BANK_LABEL_WORDS = /'s\b|\b(?:bank|banque|banca|banco|bancorp|bankasi|credit\s+union|building\s+society|financial|finance|services?|group|company|corporation|corp|limited|ltd|plc|inc|holdings?|trust|union|society|account|accounts|of|the|my)\b|بنك|مصرف|بانک/giu;

function withoutBankWords(name: string): string {
  return name.replace(BANK_LABEL_WORDS, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * A person's name anywhere in a bank label: the whole label or what is left of
 * it without bank words ("Sara's Bank", "Ahmed bank"), a part set apart by
 * brackets or a dash ("Kids bank (Omar)", "Bank - Fatima"), or a name that
 * ends it ("Savings bank Mona", "Rent bank Priya"). "Faisal Islamic Bank" is
 * still a bank's name.
 */
function namesAPersonInLabel(label: string): boolean {
  const rest = withoutBankWords(label);
  const words = normalized(rest).split(' ').filter(Boolean);
  return namesAPerson(label) || namesAPerson(rest)
    || rest.split(/[()[\]\-–—,/|:]+/u).some(part => part.trim() !== '' && part.trim() !== rest && namesAPerson(part.trim()))
    || (words.length > 1 && namesAPerson(words[words.length - 1]));
}

function marketBankLogo(known: { name: string; domain?: string; logoUrl?: string }): ResolvedBankLogo | null {
  if (!known.domain) return null;
  const identity = { domain: known.domain, logoUrl: known.logoUrl };
  const logoUrl = identityLogoUrl(identity);
  const fallback = fallbackLogoUrl(identity);
  return logoUrl ? Object.freeze({
    id: `bank:${known.domain}`, domain: known.domain, canonicalName: known.name, logoUrl, source: 'market',
    ...(fallback ? { fallbackLogoUrl: fallback } : {}),
  }) : null;
}

type KnownBank = NonNullable<ReturnType<typeof bankBrandForName>>;

/** The known bank's whole name somewhere in the label; the parser's own match is looser. */
function namesBank(candidate: string, known: KnownBank): boolean {
  return ` ${normalized(candidate)} `.includes(` ${normalized(known.name)} `);
}

/**
 * A known bank's name and something more ("Emirates NBD Sara", "Al Rajhi
 * Bank - Nayef"): the rest may be the owner's name, so only the known bank
 * is shown, from the phone.
 */
function namesBankAndMore(candidate: string, known: KnownBank): boolean {
  return namesBank(candidate, known)
    && withoutBankWords(` ${normalized(candidate)} `.replace(` ${normalized(known.name)} `, ' ')) !== '';
}

/**
 * The logo of a bank on the phone's own list, at once and without any request:
 * the part of resolveBankLogo that never searches. The widget snapshot stores
 * the address, so it may use only this. The caller checks local-only mode.
 */
export function knownBankLogo(bankName: string | undefined): ResolvedBankLogo | null {
  const candidate = bankName ? safeBankName(bankName) : null;
  const known = candidate ? bankBrandForName(candidate) : null;
  if (!candidate || !known) return null;
  return normalized(known.name) === normalized(candidate) || namesBankAndMore(candidate, known) ? marketBankLogo(known) : null;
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

/** null = a successful search with no confident match; undefined = transient lookup failure or nobody left to show it. */
async function searchBrandfetch(candidate: string, generation: number, gone: AbortSignal): Promise<ResolvedBankLogo | null | undefined> {
  const url = brandfetchSearchUrl(candidate);
  if (!url || gone.aborted || !isLogoCacheGenerationCurrent(generation)) return undefined;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timer = setTimeout(cancel, SEARCH_TIMEOUT_MS);
  // The account's tile left the screen: the request is cancelled, as on a timeout.
  gone.addEventListener('abort', cancel, { once: true });
  try {
    const response = await fetch(url, { method: 'GET', credentials: 'omit', headers: brandfetchRequestHeaders(), signal: controller.signal });
    if (!response.ok || gone.aborted || !isLogoCacheGenerationCurrent(generation)) return undefined;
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
    gone.removeEventListener('abort', cancel);
  }
}

/**
 * Resolve known banks locally, then use Brandfetch Search for other institution
 * names. `signal` is the tile's: once every tile showing the bank has
 * unmounted, a search not yet answered is cancelled.
 */
export async function resolveBankLogo(bankName: string | undefined, signal?: AbortSignal): Promise<ResolvedBankLogo | null> {
  const generation = logoCacheGeneration();
  if (generation === null || !bankName) return null;
  const candidate = safeBankName(bankName);
  if (!candidate) return null;
  const known = bankBrandForName(candidate);
  // Bank names learned by the launch parser are canonical. Keep those on the
  // no-search fast path; a loose substring match still does not authorize it.
  if (known?.domain && normalized(known.name) === normalized(candidate)) return marketBankLogo(known);
  // Any other name is searched only when it reads as a bank's: it contains a
  // known bank's whole name, or it says "bank" or "credit union". A restored
  // backup can hold any label ("Joint account with wife"), and a person's or a
  // pot's name ("Savings for family", "Ahmed personal") is never a bank's.
  // A known bank ("stc pay") matched above, on the phone.
  const namesKnownBank = !!known && namesBank(candidate, known);
  if (known && namesBankAndMore(candidate, known)) return marketBankLogo(known);
  // A restored label can append a free-form account holder or note. The
  // local bank match above is still safe. Never search the annotated label.
  if (/[()[\]|:–—,،\/]|\s-|-\s/u.test(candidate)) return null;
  // A digit is never searched: a known bank's own ("D360") matched above, a
  // label's ("My Bank 123") may be an account number.
  if ((!namesKnownBank && !BANK_WORDS.test(candidate)) || /\p{N}/u.test(candidate) || namesAPersonInLabel(candidate)) {
    return null;
  }
  const key = cacheKey(candidate);
  const active = pending.get(key);
  if (active && !active.callers.gone.aborted) {
    active.callers.join(signal);
    return active.request;
  }
  if (signal?.aborted) return null;
  if (pending.size >= MAX_PENDING_RESOLUTIONS) {
    saturatedResolutionDrops += 1;
    return null;
  }
  const callers = logoLookupCallers();
  callers.join(signal);
  const request = (async () => {
    const cached = readCached(candidate);
    if (cached !== undefined) return cached;
    const found = await searchBrandfetch(candidate, generation, callers.gone);
    if (!isLogoCacheGenerationCurrent(generation) || callers.gone.aborted) return null;
    if (found !== undefined) writeCached(candidate, found, generation);
    return isLogoCacheGenerationCurrent(generation) ? found ?? null : null;
  })().finally(() => {
    if (pending.get(key)?.request === request) pending.delete(key);
  });
  pending.set(key, { request, callers });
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
  for (const { callers } of pending.values()) callers.abandon();
  memory.clear();
  pending.clear();
  peakMemoryEntries = 0;
  peakPendingEntries = 0;
  memoryEvictions = 0;
  saturatedResolutionDrops = 0;
}

registerLogoCacheReset(clearBankLogoMemoryCache);
