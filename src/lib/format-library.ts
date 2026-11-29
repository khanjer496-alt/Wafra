import { sha256 } from '@noble/hashes/sha2.js';
import { hmac } from '@noble/hashes/hmac.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { gcm } from '@noble/ciphers/aes.js';
import { isAbsentAlertSender } from '@/lib/best-effort-autopost';
import { currencyMinorUnits } from '@/lib/currency-metadata';
import { normalizeLearnedSender, type InductionToken, type LearnedFields } from '@/lib/learned-alert-formats';
import { fitInductionTemplate, inductionSkeleton } from '@/lib/template-induction';

/**
 * SHARED FORMAT LIBRARY (pure; see docs/design/shared-format-library.md).
 *
 * A pattern is the empty layout of a bank message that this phone PROVED
 * (balance-chain induction or teach once): fixed words as public digests,
 * every figure, date, time, code, tail, greeting name and payee as a typed
 * slot, plus the sender key, market, currency, which money slot is the amount
 * and which the balance, and the direction. A contribution is sealed so the
 * server can read a pattern only once N phones sent the identical one
 * (threshold secret sharing of a key derived from the pattern). Nothing here
 * keeps or sends message text; the network edge is format-library-runtime.ts.
 */

/** Identical proved messages of one layout before its literals count as the bank's boilerplate. */
export const LIBRARY_STATIC_MIN = 3;
/** Distinct phones before the server may open (and publish) a pattern. */
export const libraryThreshold = (direction: 'debit' | 'credit'): number => (direction === 'credit' ? 5 : 3);
const MAX_TOKENS = 120;
const MAX_LIBRARY_GAP = 6;
const MAX_PENDING = 64;
const MAX_SENT = 256;
const MAX_PATTERNS = 512;
const MAX_DEMOTED = 2048;
const MAX_VOTES = 64;
const MAX_SENDERS = 64;
const MAX_CHECKS = 128;
const FORMAT_ID = /^pf_[a-f0-9]{64}$/u;
const CHECK_MONEY = /^[A-Z]{3}:[1-9]\d{0,15}$/u;
function readChecks(value: unknown): LibraryCheck[] {
  if (!Array.isArray(value)) return [];
  const out: LibraryCheck[] = [];
  for (const raw of value.slice(-MAX_CHECKS)) {
    const r = raw as Record<string, unknown> | null;
    if (r && typeof r.id === 'string' && HEX64.test(r.id) && typeof r.at === 'number' && Number.isFinite(r.at) && r.at >= 0 &&
      typeof r.m === 'string' && CHECK_MONEY.test(r.m) && typeof r.cl === 'string' && /^[a-f0-9]{24}$/u.test(r.cl)) {
      out.push({ id: r.id, at: r.at, m: r.m, cl: r.cl });
    }
  }
  return out;
}
const MAX_EPOCH = 8_640_000_000_000_000;
const HEX64 = /^[a-f0-9]{64}$/u;
const TOKEN = /^(?:w[a-f0-9]{12}|[$DTA#MGN])$/u;
const DOMAIN = 'wafra-format-library-v1';

export type LibraryDirection = 'debit' | 'credit';
export type LibraryProof = 'balance' | 'taught';
export interface LibraryPattern {
  v: 1;
  /** SHA-256 of the market and normalised sender ID. */
  s: string;
  m: string;
  c: string;
  t: string[];
  /** Ordinal of the amount among the pattern's `$` slots. */
  a: number;
  /** Ordinal of the balance `$`, or −1. */
  b: number;
  d: LibraryDirection;
}
export interface PublishedLibraryPattern extends LibraryPattern {
  id: string;
  /** Distinct trusted phones behind it (the Worker's count); below LIBRARY_TRUSTED_CONTRIBUTORS a row it adds shows "Checking". */
  n?: number;
}
/** Contributors at which a library pattern is trusted like a rule; fewer add rows as "Checking" until this phone confirms them. */
export const LIBRARY_TRUSTED_CONTRIBUTORS = 10;
export interface LibraryContribution {
  v: 1;
  tag: string;
  stag: string;
  s: string;
  m: string;
  d: LibraryDirection;
  k: LibraryProof;
  x: number;
  y: string;
  box: string;
}

const hex = (value: string): string => bytesToHex(sha256(utf8ToBytes(value)));
const publicDigest = (domain: string, value: string): string => hex(`${DOMAIN}\u0000${domain}\u0000${value}`);

/* ── sender ───────────────────────────────────────────────────────────── */

/**
 * The normalised sender ID a pattern may be bound to, or null: no sender
 * (iPhone History), a phone number, an e-mail address or an over-long value.
 */
export function librarySender(sender: string | null | undefined): string | null {
  // Wafra's own transport labels (iPhone automation and notification lanes) name no bank; a sender with
  // a space is a contact name, never a bank sender ID.
  if (typeof sender !== 'string' || !sender.trim() || sender.length > 64 || sender.includes('@') ||
    isAbsentAlertSender(sender) || /\s/u.test(sender.trim())) return null;
  let normalized = sender.normalize('NFKC').trim().toUpperCase().replace(/\s+/gu, ' ');
  const dlt = normalized.match(/^[A-Z]{2}-([A-Z0-9]{4,})(?:-[A-Z])?$/u);
  if (dlt) normalized = dlt[1];
  if ((normalized.match(/\d/gu) ?? []).length >= 7 || !/^[\p{L}\p{N}][\p{L}\p{N} ._&-]*$/u.test(normalized)) return null;
  return normalizeLearnedSender(normalized);
}
export const librarySenderKey = (sender: string, market: string): string => publicDigest('sender', `${market}\u0000${sender}`);
const MARKET = /^[A-Z]{2}$/u;
/** The launch markets' shipping rules own their banks; the library never applies there. */
const LAUNCH_MARKETS = new Set(['AE', 'SA']);

/* ── skeletons ────────────────────────────────────────────────────────── */

/** Anything that is an identifier wherever it sits refuses the whole message. */
const IDENTIFIER = /[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}(?:\s?[A-Z0-9]{1,4})?|[^\s@]+@[^\s@]+|https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|ly|me|io|co)\b/iu;
const GREETINGS = new Set(['dear', 'hi', 'hello', 'estimado', 'estimada', 'querido', 'querida', 'prezado', 'prezada', 'cher', 'chère',
  'caro', 'cara', 'sayın', 'sayin', 'drogi', 'droga', 'szanowny', 'szanowna', 'liebe', 'lieber', 'geehrte', 'geehrter', 'beste',
  'kepada', 'yth', 'kính', 'gửi', 'уважаемый', 'уважаемая', 'αγαπητέ', 'αγαπητή', 'عزيزي', 'عزيزتي', 'السيد', 'السيدة', 'عميلنا',
  'प्रिय', 'שלום', 'ndugu', 'mpendwa']);
const NAME_END = new Set([',', ':', '،', '，', '!', '.', '-']);

/**
 * Word runs that name the person: the words after a greeting up to the next
 * comma or colon (at most four). They become one `N` slot.
 */
function greetingNames(tokens: readonly InductionToken[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.k !== 'W' || !GREETINGS.has(token.v)) continue;
    let end = i + 1;
    while (end < tokens.length && tokens[end].k === 'W' && end - i <= 4) end++;
    const stop = tokens[end];
    if (end > i + 1 && end - i - 1 <= 4 && (!stop || (stop.k === 'P' && NAME_END.has(stop.v)))) { out.push([i + 1, end]); i = end; }
  }
  return out;
}

/**
 * The public skeleton of a message: induction's tokens under a public digest,
 * with `gap` (token indices of the payee run, from the phone's own template)
 * as one `G` and greeting names as one `N`. Null when the message must not be
 * described at all.
 */
function publicSkeleton(source: string, currency: string, gap: [number, number] | null):
  { tok: string[]; values: (string | null)[]; signs: (-1 | 0 | 1)[]; tokens: InductionToken[]; at: number[] } | null {
  if (typeof source !== 'string' || source.length > 4096 || IDENTIFIER.test(source)) return null;
  const parsed = inductionSkeleton(source, currency, publicDigest);
  if (!parsed || parsed.skeleton.length > MAX_TOKENS) return null;
  const names = greetingNames(parsed.tokens);
  const [g, end] = gap && gap[1] > gap[0] ? gap : [-1, -1];
  if (names.some(([a, b]) => a < end && b > g)) return null;
  const tok: string[] = [];
  // at[n]: the message token each skeleton position starts at.
  const at: number[] = [];
  for (let i = 0; i < parsed.skeleton.length; i++) {
    at.push(i);
    if (i === g) { tok.push('G'); i = end - 1; continue; }
    const name = names.find(([a]) => a === i);
    if (name) { tok.push('N'); i = name[1] - 1; continue; }
    tok.push(parsed.skeleton[i]);
  }
  return { tok, values: parsed.values, signs: parsed.signs, tokens: parsed.tokens, at };
}

const canonical = (p: LibraryPattern): string => JSON.stringify({ v: 1, s: p.s, m: p.m, c: p.c, t: p.t, a: p.a, b: p.b, d: p.d });
/** The skeleton alone: the same words read with another direction OR another amount/balance slot conflict. */
const directionless = (p: LibraryPattern): string => JSON.stringify({ v: 1, s: p.s, m: p.m, c: p.c, t: p.t });
export const libraryPatternId = (p: LibraryPattern): string => hex(canonical(p));

export interface LibraryPatternInput {
  source: string;
  sender: string | null | undefined;
  market: string | null | undefined;
  currency: string;
  /** The payee run of this message under the phone's own template (inductionTemplateGap), or null. */
  gap: [number, number] | null;
  /** Ordinals among the message's money figures. */
  amountSlot: number;
  balanceSlot: number | null;
  direction: LibraryDirection;
}

/** A proved message's pattern, or null when anything in it could identify someone. */
export function buildLibraryPattern(input: LibraryPatternInput): LibraryPattern | null {
  try {
    const sender = librarySender(input.sender);
    const market = typeof input.market === 'string' && MARKET.test(input.market) ? input.market : null;
    if (!sender || !market || LAUNCH_MARKETS.has(market) || currencyMinorUnits(input.currency) === null ||
      (input.direction !== 'debit' && input.direction !== 'credit')) return null;
    const skeleton = publicSkeleton(input.source, input.currency, input.gap);
    if (!skeleton) return null;
    const { tok, values, signs } = skeleton;
    const a = input.amountSlot;
    const b = input.balanceSlot ?? -1;
    if (!Number.isInteger(a) || a < 0 || a >= values.length || !values[a]?.startsWith(`${input.currency}:`) ||
      !Number.isInteger(b) || b < -1 || b >= values.length || b === a) return null;
    // An explicit sign on the amount must agree with the direction.
    if ((signs[a] < 0 && input.direction === 'credit') || (signs[a] > 0 && input.direction === 'debit')) return null;
    if (tok.filter((t) => t.startsWith('w')).length < 2 || !tok.every((t) => TOKEN.test(t))) return null;
    return { v: 1, s: librarySenderKey(sender, market), m: market, c: input.currency, t: tok, a, b, d: input.direction };
  } catch { return null; }
}

/** Strict re-check of anything that came from storage or the network. */
export function validateLibraryPattern(value: unknown): LibraryPattern | null {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const row = value as Record<string, unknown>;
    const keys = Object.keys(row);
    if (keys.some((key) => !['v', 's', 'm', 'c', 't', 'a', 'b', 'd', 'id', 'n'].includes(key))) return null;
    const { s, m, c, t, a, b, d } = row;
    if (row.v !== 1 || typeof s !== 'string' || !HEX64.test(s) || typeof m !== 'string' || !MARKET.test(m) || LAUNCH_MARKETS.has(m) ||
      typeof c !== 'string' || !/^[A-Z]{3}$/u.test(c) || currencyMinorUnits(c) === null || (d !== 'debit' && d !== 'credit') ||
      !Array.isArray(t) || t.length < 3 || t.length > MAX_TOKENS || !t.every((x) => typeof x === 'string' && TOKEN.test(x)) ||
      t.filter((x) => x === 'G').length > 1 || t.filter((x) => (x as string).startsWith('w')).length < 2) return null;
    const money = t.filter((x) => x === '$').length;
    if (!Number.isInteger(a) || (a as number) < 0 || (a as number) >= money || !Number.isInteger(b) || (b as number) < -1 ||
      (b as number) >= money || a === b) return null;
    return { v: 1, s, m, c, t: [...t] as string[], a: a as number, b: b as number, d };
  } catch { return null; }
}
export function validatePublishedLibraryPattern(value: unknown): PublishedLibraryPattern | null {
  const pattern = validateLibraryPattern(value);
  const id = (value as { id?: unknown } | null)?.id;
  const n = (value as { n?: unknown } | null)?.n;
  if (!pattern || typeof id !== 'string' || id !== libraryPatternId(pattern)) return null;
  // An absent or malformed count is the least trust: every row it adds is "Checking".
  return { ...pattern, id, n: Number.isSafeInteger(n) && (n as number) >= 0 && (n as number) <= 1_000_000 ? n as number : 0 };
}

/* ── threshold sealing (STAR without a randomness server) ─────────────── */

const EXP = new Uint8Array(510);
const LOG = new Uint8Array(256);
{
  let v = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = v; EXP[i + 255] = v; LOG[v] = i;
    v ^= ((v << 1) ^ (v & 0x80 ? 0x11b : 0)) & 0xff;
  }
}
const mul = (a: number, b: number): number => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const div = (a: number, b: number): number => (a ? EXP[(LOG[a] + 255 - LOG[b]) % 255] : 0);

const sealKey = (text: string) => sha256(utf8ToBytes(`wafra-fl-key\u0000${text}`));
/** Public (from the tag): the key is unique per pattern, so one nonce per tag never repeats under a key. */
const sealNonce = (tag: string) => sha256(utf8ToBytes(`wafra-fl-nonce\u0000${tag}`)).slice(0, 12);
const coefficient = (text: string, j: number) => sha256(utf8ToBytes(`wafra-fl-coef\u0000${j}\u0000${text}`));

/** This install's share point for a pattern: fixed, so a retry never reveals a second share. */
export const libraryShareX = (installSecret: Uint8Array, tag: string): number =>
  1 + (hmac(sha256, installSecret, utf8ToBytes(`wafra-fl-x\u0000${tag}`))[0] % 255);

/**
 * Seal a pattern: AES-256-GCM under a key derived from the pattern itself,
 * and one Shamir share (GF(2^8), threshold libraryThreshold) of that key at
 * this install's point x. Every phone with the identical pattern shares one
 * polynomial, so N distinct points recover the key; fewer reveal nothing.
 */
export function sealLibraryContribution(pattern: LibraryPattern, kind: LibraryProof, x: number): LibraryContribution {
  if (!Number.isInteger(x) || x < 1 || x > 255) throw new Error('share point out of range');
  const text = canonical(pattern);
  const tag = hex(text);
  const key = sealKey(text);
  const coefficients = Array.from({ length: libraryThreshold(pattern.d) - 1 }, (_, j) => coefficient(text, j + 1));
  const y = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    // Horner: ((c_{n-1}·x + c_{n-2})·x + … + c_1)·x + key
    let acc = 0;
    for (let j = coefficients.length - 1; j >= 0; j--) acc = mul(acc ^ coefficients[j][i], x);
    y[i] = acc ^ key[i];
  }
  const box = gcm(key, sealNonce(tag), utf8ToBytes(tag)).encrypt(utf8ToBytes(text));
  return { v: 1, tag, stag: hex(directionless(pattern)), s: pattern.s, m: pattern.m, d: pattern.d, k: kind, x,
    y: bytesToHex(y), box: bytesToHex(box) };
}

/**
 * What the server does once it holds enough shares (the Worker has its own
 * copy; tests and the evaluation use this one). Null with too few or
 * inconsistent shares, or when the opened pattern is not the tag's.
 */
export function openLibraryContribution(shares: readonly { x: number; y: string }[], box: string, tag: string): PublishedLibraryPattern | null {
  try {
    const points = shares.filter((s, i) => Number.isInteger(s.x) && s.x >= 1 && s.x <= 255 && /^[a-f0-9]{64}$/u.test(s.y) &&
      shares.findIndex((o) => o.x === s.x) === i).map((s) => ({ x: s.x, y: hexToBytes(s.y) }));
    if (points.length < 2) return null;
    const key = new Uint8Array(32);
    for (let i = 0; i < 32; i++) {
      let acc = 0;
      for (const [k, share] of points.entries()) {
        let basis = 1;
        for (const [m, other] of points.entries()) if (m !== k) basis = mul(basis, div(other.x, other.x ^ share.x));
        acc ^= mul(share.y[i], basis);
      }
      key[i] = acc;
    }
    const text = new TextDecoder().decode(gcm(key, sealNonce(tag), utf8ToBytes(tag)).decrypt(hexToBytes(box)));
    const pattern = validateLibraryPattern(JSON.parse(text));
    if (!pattern || canonical(pattern) !== text || libraryPatternId(pattern) !== tag ||
      points.length < libraryThreshold(pattern.d)) return null;
    return { ...pattern, id: tag };
  } catch { return null; }
}

/* ── matching on the receiving phone ──────────────────────────────────── */

export type LibraryMatch = { kind: 'none' } | {
  kind: 'match'; id: string; fields: LearnedFields; checking: boolean;
  /**
   * Whether it may add at once. A little-proven pattern ("Checking") adds
   * only when it prints a balance, the one thing this phone's own evidence
   * can later confirm or contradict; without one it waits in Review.
   */
  autoAdd: boolean;
};
const NONE: LibraryMatch = { kind: 'none' };

/**
 * A downloaded pattern's reading of a message: only from the same normalised
 * sender in the same market and ledger currency, exactly one layout fitting,
 * the amount one exact figure whose explicit sign (if any) agrees. Never for
 * a senderless message or a launch market.
 */
export function matchLibraryPattern(source: string, sender: string | null | undefined,
  patterns: readonly PublishedLibraryPattern[], context: { market: string | null | undefined; currency: string | null | undefined }): LibraryMatch {
  try {
    const bank = librarySender(sender);
    const market = context.market;
    const currency = context.currency;
    if (!bank || !market || !MARKET.test(market) || LAUNCH_MARKETS.has(market) || !currency || currencyMinorUnits(currency) === null) return NONE;
    const key = librarySenderKey(bank, market);
    const candidates = patterns.filter((p) => p.s === key && p.m === market && p.c === currency);
    if (!candidates.length) return NONE;
    const skeleton = publicSkeleton(source, currency, null);
    if (!skeleton) return NONE;
    const hits: { id: string; d: LibraryDirection; minor: string; gap: [number, number]; n: number; b: number }[] = [];
    for (const pattern of candidates) {
      const gap = fitInductionTemplate(pattern.t, skeleton.tok);
      // A payee run longer than any bank's could be swallowing a status word.
      if (!gap || gap[1] - gap[0] > MAX_LIBRARY_GAP) continue;
      const money = skeleton.values;
      if (money.length !== pattern.t.filter((t) => t === '$').length) continue;
      const value = money[pattern.a];
      if (!value || !value.startsWith(`${currency}:`)) continue;
      const sign = skeleton.signs[pattern.a];
      if ((sign < 0 && pattern.d === 'credit') || (sign > 0 && pattern.d === 'debit')) continue;
      hits.push({ id: pattern.id, d: pattern.d, minor: value.slice(currency.length + 1), gap, n: pattern.n ?? 0, b: pattern.b });
    }
    // Two layouts that read the message differently give nothing.
    if (!hits.length || hits.some((h) => h.d !== hits[0].d || h.minor !== hits[0].minor)) return NONE;
    const hit = [...hits].sort((a, b) => a.id.localeCompare(b.id))[0];
    const amountMinor = Number(hit.minor);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) return NONE;
    const fields: LearnedFields = { amountMinor, currency, exponent: currencyMinorUnits(currency)!, direction: hit.d };
    const [g, end] = hit.gap;
    if (end > g) {
      const first = skeleton.tokens[skeleton.at[g]];
      const last = skeleton.tokens[skeleton.at[end - 1]];
      const payee = first && last ? source.slice(first.start, last.end).trim() : '';
      // Only a payee the posting can find again, exactly once, in this text.
      if (payee && /\p{L}/u.test(payee) && source.indexOf(payee) >= 0 && source.indexOf(payee) === source.lastIndexOf(payee)) fields.merchant = payee;
    }
    const checking = hits.some((h) => h.n < LIBRARY_TRUSTED_CONTRIBUTORS);
    return { kind: 'match', id: hit.id, fields, checking, autoAdd: !checking || hits.every((h) => h.b >= 0) };
  } catch { return NONE; }
}

/* ── the phone's store (encrypted AppState.formatLibrary) ─────────────── */

interface LibraryPending {
  id: string; p: LibraryPattern; k: LibraryProof; ts: number[];
  /** The phone's own format(s) behind the proof (taught or induced): undoing a row they added withdraws it. */
  f?: string[];
}
/** A row a little-proven pattern added as "Checking", waiting for this phone's own evidence. */
export interface LibraryCheck { id: string; at: number; m: string; cl: string }
export interface FormatLibraryStore {
  version: 1;
  /** This phone's own proved patterns and the distinct message times that proved them. */
  pending: LibraryPending[];
  /** Ids already contributed. */
  sent: string[];
  /** Published patterns downloaded for this phone's senders. */
  patterns: PublishedLibraryPattern[];
  /** Ids this phone contradicted: never auto-added here again, never contributed. */
  demoted: string[];
  /** Demotion votes waiting to be sent. */
  votes: { id: string; r: 'balance' | 'correction' }[];
  /** Sender keys (public hashes) this phone hears from: only their two-hex buckets are fetched. */
  senders: string[];
  /** Open "Checking" rows (no text: pattern id, observation time, money, the device-keyed template id). */
  checks: LibraryCheck[];
  fetchedAt: number | null;
  sentAt: number | null;
}
export const emptyFormatLibraryStore = (): FormatLibraryStore =>
  ({ version: 1, pending: [], sent: [], patterns: [], demoted: [], votes: [], senders: [], checks: [], fetchedAt: null, sentAt: null });
const epoch = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_EPOCH;
const ids = (value: unknown, max: number): string[] =>
  Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === 'string' && HEX64.test(id)))].slice(-max) : [];

/** Schema filtering of a stored value; anything malformed is dropped. */
export function normalizeFormatLibraryStore(value: unknown): FormatLibraryStore {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value) || (value as { version?: unknown }).version !== 1) return emptyFormatLibraryStore();
    const row = value as Record<string, unknown>;
    const pending: LibraryPending[] = [];
    for (const raw of Array.isArray(row.pending) ? row.pending.slice(0, MAX_PENDING) : []) {
      const r = raw as Record<string, unknown> | null;
      const p = validateLibraryPattern(r?.p);
      if (!p || r?.id !== libraryPatternId(p) || (r.k !== 'balance' && r.k !== 'taught') || !Array.isArray(r.ts) ||
        !r.ts.every(epoch) || pending.some((x) => x.id === r.id)) continue;
      const f = Array.isArray(r.f) ? [...new Set(r.f.filter((x): x is string => typeof x === 'string' && FORMAT_ID.test(x)))].slice(-4) : [];
      pending.push({ id: r.id as string, p, k: r.k, ts: [...new Set(r.ts as number[])].slice(-LIBRARY_STATIC_MIN), ...(f.length ? { f } : {}) });
    }
    const patterns: PublishedLibraryPattern[] = [];
    for (const raw of Array.isArray(row.patterns) ? row.patterns.slice(0, MAX_PATTERNS) : []) {
      const p = validatePublishedLibraryPattern(raw);
      if (p && !patterns.some((x) => x.id === p.id)) patterns.push(p);
    }
    const votes = (Array.isArray(row.votes) ? row.votes : []).filter((v): v is { id: string; r: 'balance' | 'correction' } =>
      !!v && typeof v === 'object' && HEX64.test(String((v as { id?: unknown }).id)) &&
      ['balance', 'correction'].includes(String((v as { r?: unknown }).r))).slice(-MAX_VOTES).map((v) => ({ id: v.id, r: v.r }));
    return { version: 1, pending, sent: ids(row.sent, MAX_SENT), patterns, demoted: ids(row.demoted, MAX_DEMOTED), votes,
      senders: ids(row.senders, MAX_SENDERS), checks: readChecks(row.checks), fetchedAt: epoch(row.fetchedAt) ? row.fetchedAt : null, sentAt: epoch(row.sentAt) ? row.sentAt : null };
  } catch { return emptyFormatLibraryStore(); }
}

/** One proved message of this phone. Its layout becomes contributable at LIBRARY_STATIC_MIN distinct messages. */
export function recordLibraryProof(store: FormatLibraryStore, pattern: LibraryPattern, kind: LibraryProof, observedAt: number,
  formats: readonly string[] = []): FormatLibraryStore {
  if (!epoch(observedAt)) return store;
  const id = libraryPatternId(pattern);
  if (store.demoted.includes(id) || store.sent.includes(id)) return store;
  const row = store.pending.find((p) => p.id === id);
  const f = [...new Set([...(row?.f ?? []), ...formats.filter((x) => FORMAT_ID.test(x))])].slice(-4);
  if (row && (row.ts.includes(observedAt) || row.ts.length >= LIBRARY_STATIC_MIN) && f.length === (row.f?.length ?? 0)) return store;
  const ts = row ? (row.ts.includes(observedAt) || row.ts.length >= LIBRARY_STATIC_MIN ? row.ts : [...row.ts, observedAt]) : [observedAt];
  const next: LibraryPending = { ...(row ?? { id, p: pattern }), k: row && row.k === 'balance' ? 'balance' : kind === 'balance' ? 'balance' : row?.k ?? kind,
    ts, ...(f.length ? { f } : {}) };
  const others = store.pending.filter((p) => p.id !== id);
  // Bounded: the least-proved layouts make room first.
  const pending = [...others, next].sort((a, b) => b.ts.length - a.ts.length || Math.max(...b.ts) - Math.max(...a.ts)).slice(0, MAX_PENDING);
  return { ...store, pending };
}

/** A bank sender this phone hears from (its public key only). */
export const recordLibrarySender = (store: FormatLibraryStore, key: string): FormatLibraryStore =>
  !HEX64.test(key) || store.senders.includes(key) ? store : { ...store, senders: [...store.senders, key].slice(-MAX_SENDERS) };

/** What one capture pass changes: applied by the store over its current state. */
export interface LibraryDelta {
  proofs: { p: LibraryPattern; k: LibraryProof; at: number; f?: string[] }[];
  senders: string[];
  demoted: { id: string; r: 'balance' | 'correction' }[];
  /** "Checking" rows opened by this pass, and the keys (`id|at|m`) of those it settled. */
  checks?: { open: LibraryCheck[]; closed: string[] };
}
export const libraryCheckKey = (check: Pick<LibraryCheck, 'id' | 'at' | 'm'>): string => `${check.id}|${check.at}|${check.m}`;
export function applyLibraryDelta(value: FormatLibraryStore | undefined, delta: LibraryDelta | null | undefined): FormatLibraryStore {
  let store = value ?? emptyFormatLibraryStore();
  if (!delta) return store;
  for (const row of delta.demoted ?? []) store = demoteLibraryPattern(store, row.id, row.r);
  for (const key of delta.senders ?? []) store = recordLibrarySender(store, key);
  for (const row of delta.proofs ?? []) {
    const pattern = validateLibraryPattern(row.p);
    if (pattern && (row.k === 'balance' || row.k === 'taught')) store = recordLibraryProof(store, pattern, row.k, row.at, row.f ?? []);
  }
  if (delta.checks) {
    const closed = new Set(delta.checks.closed);
    const known = new Set(store.checks.map(libraryCheckKey));
    const open = readChecks(delta.checks.open).filter((c) => !known.has(libraryCheckKey(c)) && !closed.has(libraryCheckKey(c)));
    store = { ...store, checks: [...store.checks.filter((c) => !closed.has(libraryCheckKey(c))), ...open].slice(-MAX_CHECKS) };
  }
  return store;
}

/** Own patterns ready to contribute. */
export const libraryOutbox = (store: FormatLibraryStore): LibraryPending[] =>
  store.pending.filter((p) => p.ts.length >= LIBRARY_STATIC_MIN && !store.sent.includes(p.id) && !store.demoted.includes(p.id));

export function markLibrarySent(store: FormatLibraryStore, sent: readonly string[], now: number): FormatLibraryStore {
  return { ...store, sent: [...new Set([...store.sent, ...sent])].slice(-MAX_SENT),
    pending: store.pending.filter((p) => !sent.includes(p.id)), sentAt: epoch(now) ? now : store.sentAt };
}

/**
 * A contradiction on this phone (a balance veto, an undo or a correction of a
 * row the pattern added): never auto-add it here again, and vote to revoke.
 */
export function demoteLibraryPattern(store: FormatLibraryStore, id: string, reason: 'balance' | 'correction'): FormatLibraryStore {
  if (!HEX64.test(id) || store.demoted.includes(id)) return store;
  const downloaded = store.patterns.some((p) => p.id === id) || store.sent.includes(id);
  return { ...store, demoted: [...store.demoted, id].slice(-MAX_DEMOTED), pending: store.pending.filter((p) => p.id !== id),
    votes: downloaded ? [...store.votes.filter((v) => v.id !== id), { id, r: reason }].slice(-MAX_VOTES) : store.votes };
}

export const markLibraryVotesSent = (store: FormatLibraryStore, sent: readonly string[]): FormatLibraryStore =>
  ({ ...store, votes: store.votes.filter((v) => !sent.includes(v.id)) });

/** The downloaded list replaces the previous one; revoked and locally demoted ids are dropped. */
export function replaceLibraryPatterns(store: FormatLibraryStore, published: readonly unknown[], revoked: readonly string[], now: number): FormatLibraryStore {
  const drop = new Set([...revoked, ...store.demoted]);
  const patterns: PublishedLibraryPattern[] = [];
  for (const raw of published.slice(0, MAX_PATTERNS)) {
    const p = validatePublishedLibraryPattern(raw);
    if (p && !drop.has(p.id) && !patterns.some((x) => x.id === p.id)) patterns.push(p);
  }
  return { ...store, patterns, fetchedAt: epoch(now) ? now : store.fetchedAt };
}

/** The ids of rows a library pattern added (`lb_` + id). */
export const LIBRARY_FORMAT_ID = /^lb_([a-f0-9]{64})$/u;
export const libraryPatternIdOf = (formatId: unknown): string | null =>
  typeof formatId === 'string' ? LIBRARY_FORMAT_ID.exec(formatId)?.[1] ?? null : null;

/** Undo, deletion or correction of rows a library pattern added: demote each pattern. */
export function demoteLibraryRows(store: FormatLibraryStore | undefined, rows: readonly { learnedFormatId?: string }[]): FormatLibraryStore | undefined {
  if (!store) return store;
  let next = store;
  const own = new Set<string>();
  for (const row of rows) {
    const id = libraryPatternIdOf(row.learnedFormatId);
    if (id) next = demoteLibraryPattern(next, id, 'correction');
    else if (typeof row.learnedFormatId === 'string' && FORMAT_ID.test(row.learnedFormatId)) own.add(row.learnedFormatId);
  }
  // A row this phone's own (taught or induced) format added was undone or
  // corrected: every layout that format proved is withdrawn from the outbox,
  // and one already sent gets a demotion vote.
  for (const pending of next.pending.filter((p) => p.f?.some((f) => own.has(f)))) next = demoteLibraryPattern(next, pending.id, 'correction');
  return next;
}

/** Fetch at most once a day. */
export const FORMAT_LIBRARY_REFRESH_MS = 24 * 60 * 60 * 1000;
export const formatLibraryFetchDue = (store: Pick<FormatLibraryStore, 'fetchedAt'>, now: number): boolean =>
  store.fetchedAt === null || store.fetchedAt > now || now - store.fetchedAt >= FORMAT_LIBRARY_REFRESH_MS;

/** The two-hex buckets a fetch asks for: one per sender key this phone hears from. */
export const libraryFetchPrefixes = (senderKeys: Iterable<string>): string[] =>
  [...new Set([...senderKeys].filter((k) => HEX64.test(k)).map((k) => k.slice(0, 2)))].sort().slice(0, 64);
