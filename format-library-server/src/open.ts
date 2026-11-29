/**
 * The server half of the threshold seal (docs/design/shared-format-library.md
 * section 2). The client half is `sealLibraryContribution` and
 * `openLibraryContribution` in src/lib/format-library.ts; this file is a
 * WebCrypto copy of the open side and must stay byte-for-byte interoperable
 * with it. test/open.test.cjs opens the client-generated fixtures with it.
 *
 * Nothing here touches D1 or the request: it takes shares and a box and
 * either returns the canonical pattern text or says why it could not.
 */

/** Distinct contributors before a pattern may be opened. Credit is the scam direction. */
export const threshold = (direction: 'debit' | 'credit'): number => (direction === 'credit' ? 5 : 3);

const MAX_TOKENS = 120;
const HEX64 = /^[a-f0-9]{64}$/u;
const MARKET = /^[A-Z]{2}$/u;
const TOKEN = /^(?:w[a-f0-9]{12}|[$DTA#MGN])$/u;
/** The launch markets' shipping rules own their banks; the library never applies there. */
export const LAUNCH_MARKETS = new Set(['AE', 'SA']);
export const validMarket = (m: unknown): m is string => typeof m === 'string' && MARKET.test(m) && !LAUNCH_MARKETS.has(m);

/**
 * Each attempt is one 32-byte interpolation and one AES-GCM open of at most
 * 4 KB. Bounded so a pattern flooded with bogus shares cannot turn a cron
 * tick into a CPU sink; an honest pattern opens on the first attempt.
 */
const MAX_OPEN_ATTEMPTS = 32;

/* ── GF(2^8), polynomial 0x11B, generator 3 (the same tables as the client) ── */

const EXP = new Uint8Array(510);
const LOG = new Uint8Array(256);
{
  let v = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = v;
    EXP[i + 255] = v;
    LOG[v] = i;
    v ^= ((v << 1) ^ (v & 0x80 ? 0x11b : 0)) & 0xff;
  }
}
const mul = (a: number, b: number): number => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const div = (a: number, b: number): number => (a ? EXP[(LOG[a] + 255 - LOG[b]) % 255] : 0);

export interface Share {
  x: number;
  y: Uint8Array;
}

/** Lagrange interpolation at 0, byte by byte. Points must have distinct x. */
export function interpolate(points: readonly Share[]): Uint8Array {
  const key = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    let acc = 0;
    for (let k = 0; k < points.length; k++) {
      let basis = 1;
      for (let m = 0; m < points.length; m++) {
        if (m !== k) basis = mul(basis, div(points[m].x, points[m].x ^ points[k].x));
      }
      acc ^= mul(points[k].y[i], basis);
    }
    key[i] = acc;
  }
  return key;
}

/* ── helpers ──────────────────────────────────────────────────────────── */

const encoder = new TextEncoder();

export function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function bytesToHex(bytes: ArrayBuffer | Uint8Array): string {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(text: string): Promise<string> {
  return bytesToHex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
}

/** The seal's nonce is public, derived from the tag: first 12 bytes of SHA-256. */
async function nonce(tag: string): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(`wafra-fl-nonce\u0000${tag}`))).slice(0, 12);
}

/** AES-256-GCM open, the 128-bit tag appended to the ciphertext as @noble/ciphers writes it. Null on any failure. */
async function decrypt(key: Uint8Array<ArrayBuffer>, iv: Uint8Array<ArrayBuffer>, tag: string,
  box: Uint8Array<ArrayBuffer>): Promise<string | null> {
  try {
    const cryptoKey = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt']);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: encoder.encode(tag), tagLength: 128 }, cryptoKey, box);
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(plain);
  } catch {
    return null;
  }
}

/* ── share verification (once the text is known) ──────────────────────── */

/**
 * The seal's polynomial is derived from the pattern text itself (key and
 * coefficients, exactly as sealLibraryContribution), so once a pattern is
 * open every honest share is predictable: y = f(x). A vote whose y differs
 * is not from a phone holding this pattern.
 */
export async function sharePolynomial(text: string, n: number): Promise<Uint8Array[]> {
  const digest = async (value: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
  const out = [await digest(`wafra-fl-key\u0000${text}`)];
  for (let j = 1; j < n; j++) out.push(await digest(`wafra-fl-coef\u0000${j}\u0000${text}`));
  return out;
}

/** f(x) for a polynomial from sharePolynomial, hex: Horner exactly as the client. */
export function shareAt(poly: readonly Uint8Array[], x: number): string {
  const y = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    let acc = 0;
    for (let j = poly.length - 1; j >= 1; j--) acc = mul(acc ^ poly[j][i], x);
    y[i] = acc ^ poly[0][i];
  }
  return bytesToHex(y);
}

/* ── the pattern ──────────────────────────────────────────────────────── */

export interface PatternRow {
  tag: string;
  stag: string;
  s: string;
  m: string;
  d: 'debit' | 'credit';
}

/**
 * The same rules as validateLibraryPattern on the phone (minus its currency
 * table lookup, which is app data the Worker does not carry), plus: the text
 * must be the canonical serialisation byte for byte, hash to the tag, hash
 * without its direction to the stag, and agree with the row on s, m and d.
 */
export async function validPatternText(text: string, row: PatternRow): Promise<boolean> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return false;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const p = value as Record<string, unknown>;
  const keys = Object.keys(p);
  if (keys.length !== 8 || !['v', 's', 'm', 'c', 't', 'a', 'b', 'd'].every((k) => keys.includes(k))) return false;
  const { s, m, c, t, a, b, d } = p;
  if (p.v !== 1 || typeof s !== 'string' || !HEX64.test(s) || !validMarket(m) ||
    typeof c !== 'string' || !/^[A-Z]{3}$/u.test(c) || (d !== 'debit' && d !== 'credit') ||
    !Array.isArray(t) || t.length < 3 || t.length > MAX_TOKENS ||
    !t.every((x) => typeof x === 'string' && TOKEN.test(x)) ||
    t.filter((x) => x === 'G').length > 1 || t.filter((x) => (x as string).startsWith('w')).length < 2) return false;
  const money = t.filter((x) => x === '$').length;
  if (!Number.isInteger(a) || (a as number) < 0 || (a as number) >= money ||
    !Number.isInteger(b) || (b as number) < -1 || (b as number) >= money || a === b) return false;
  if (JSON.stringify({ v: 1, s, m, c, t, a, b, d }) !== text) return false;
  if (s !== row.s || m !== row.m || d !== row.d) return false;
  if ((await sha256Hex(text)) !== row.tag) return false;
  return (await sha256Hex(JSON.stringify({ v: 1, s, m, c, t }))) === row.stag;
}

export type OpenResult =
  | { kind: 'opened'; text: string }
  /** A key opened the box but what is inside is not this tag's pattern. */
  | { kind: 'invalid' }
  /** No candidate set of shares opened the box. */
  | { kind: 'locked' };

/** Size-n subsets of `items` (indices, lexicographic) with pairwise distinct x, at most `limit`. */
function* combinations(items: readonly Share[], n: number, limit: number): Generator<Share[]> {
  if (n > items.length) return;
  const idx = Array.from({ length: n }, (_, i) => i);
  let produced = 0;
  while (produced < limit) {
    const pick = idx.map((i) => items[i]);
    if (new Set(pick.map((p) => p.x)).size === n) {
      produced++;
      yield pick;
    }
    let i = n - 1;
    while (i >= 0 && idx[i] === items.length - n + i) i--;
    if (i < 0) return;
    idx[i]++;
    for (let j = i + 1; j < n; j++) idx[j] = idx[j - 1] + 1;
  }
}

/**
 * Try to open a pattern from its eligible shares (in arrival order). First
 * n-subsets with distinct x (so one bogus share cannot block an honest
 * pattern), then one share per distinct x all at once, as the client does.
 */
export async function openPattern(shares: readonly { x: number; y: string }[], boxHex: string,
  row: PatternRow): Promise<OpenResult> {
  const n = threshold(row.d);
  const seen = new Set<string>();
  const points: Share[] = [];
  for (const share of shares) {
    if (!Number.isInteger(share.x) || share.x < 1 || share.x > 255 || !HEX64.test(share.y)) continue;
    const id = `${share.x}:${share.y}`;
    if (seen.has(id)) continue;
    seen.add(id);
    points.push({ x: share.x, y: hexToBytes(share.y) });
  }
  if (new Set(points.map((p) => p.x)).size < n) return { kind: 'locked' };
  const iv = await nonce(row.tag);
  const box = hexToBytes(boxHex);
  const candidates: Share[][] = [...combinations(points, n, MAX_OPEN_ATTEMPTS)];
  const firstPerX = points.filter((p, i) => points.findIndex((o) => o.x === p.x) === i);
  if (firstPerX.length > n) candidates.push(firstPerX);
  for (const candidate of candidates) {
    const text = await decrypt(interpolate(candidate) as Uint8Array<ArrayBuffer>, iv, row.tag, box);
    if (text === null) continue;
    // GCM authenticated under the reconstructed key: the key is right, so a
    // bad body is the box's fault and no other share set will change it.
    return (await validPatternText(text, row)) ? { kind: 'opened', text } : { kind: 'invalid' };
  }
  return { kind: 'locked' };
}
