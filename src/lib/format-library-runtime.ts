/**
 * Runtime for the shared format library (format-library.ts,
 * docs/design/shared-format-library.md).
 *
 * - Matching: the downloaded patterns become a matcher in the private-format
 *   runtime. A match auto-adds only for a message from the same sender ID,
 *   through privateAlertFormatPosting and every veto taught formats face.
 * - Proofs: at the end of each capture pass the induction session hands this
 *   module its in-memory messages and readings. A message whose layout this
 *   phone proved (balance chain, or teach once on a one-figure layout) is
 *   recorded as a public skeleton; at three distinct messages it is queued.
 * - Contradictions: a balance veto of a library match, or an undo or a
 *   correction of a row one added, demotes it here and queues a vote.
 * - Network: syncFormatLibrary sends the queue and fetches the patterns for
 *   this phone's senders. It resolves, never throws; nothing here sees text
 *   after the pass that read it.
 */
import {
  applyLibraryDelta,
  buildLibraryPattern,
  emptyFormatLibraryStore,
  formatLibraryFetchDue,
  libraryFetchPrefixes,
  libraryOutbox,
  libraryPatternIdOf,
  librarySender,
  librarySenderKey,
  libraryShareX,
  markLibrarySent,
  markLibraryVotesSent,
  matchLibraryPattern,
  normalizeFormatLibraryStore,
  replaceLibraryPatterns,
  sealLibraryContribution,
  type FormatLibraryStore,
  type LibraryDelta,
  type LibraryDirection,
  type LibraryProof,
} from '@/lib/format-library';
import { setFormatLibraryMatcher } from '@/lib/private-alert-format-runtime';
import { inductionSkeleton, inductionTemplateGap } from '@/lib/template-induction';
import { setTemplateInductionLibraryObserver, type TemplateInductionPass } from '@/lib/template-induction-runtime';
import { pinnedLedgerCurrencyCode } from '@/lib/markets';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

/**
 * The Worker (format-library-server/). Empty until the library branch is
 * merged and released: with no URL nothing is ever fetched or sent.
 */
export const FORMAT_LIBRARY_URL = '';

let active: FormatLibraryStore | null = null;
let sharing = false;
/** Demotions not yet handed to the store; re-applied over every new view until they are. */
let unflushed: LibraryDelta['demoted'] = [];

const currentPatterns = () => (active ? active.patterns.filter((p) => !active!.demoted.includes(p.id)) : []);
const installMatcher = () => setFormatLibraryMatcher(sharing && currentPatterns().length ? (source, sender, opts) => {
  const match = matchLibraryPattern(source, sender, currentPatterns(), { market: opts.country ?? null, currency: pinnedLedgerCurrencyCode() });
  // matchLibraryPattern already refuses a senderless, transport-label or phone-number sender.
  return match.kind === 'match' ? { ...match, autoAdd: true } : match;
} : null);

/**
 * Hydrate (or replace) the device's library store. `share` is the person's
 * "Share anonymous message patterns" choice outside Private Mode. Off, the
 * phone records, sends and fetches nothing, and downloaded patterns stop
 * matching too, because revocations no longer reach it.
 */
export function activateFormatLibrary(value: unknown, share: boolean): void {
  active = applyLibraryDelta(normalizeFormatLibraryStore(value), { proofs: [], senders: [], demoted: unflushed });
  sharing = share;
  installMatcher();
}
export function invalidateFormatLibrary(): void {
  active = null;
  sharing = false;
  unflushed = [];
  setFormatLibraryMatcher(null);
}
export const activeFormatLibrary = (): FormatLibraryStore | null => active;

/**
 * A balance veto stopped a library match (its balance did not move, or moved
 * the other way, or the layout reads both ways here): demote it at once. The
 * store receives it with the pass's update.
 */
export function noteFormatLibraryContradiction(formatId: unknown): void {
  const id = libraryPatternIdOf(formatId);
  if (!id || !active) return;
  unflushed = [...unflushed.filter((row) => row.id !== id), { id, r: 'balance' as const }];
  active = applyLibraryDelta(active, { proofs: [], senders: [], demoted: [{ id, r: 'balance' }] });
  installMatcher();
}

const BLOCKING = new Set(['conflict', 'non-posting', 'blocked']);

/** The proof one noted message gives, or null. */
async function proofOf(pass: TemplateInductionPass, index: number):
  Promise<{ kind: LibraryProof; slot: number; balance: number | null; direction: LibraryDirection } | null> {
  const note = pass.notes[index];
  const reading = pass.readings[index];
  if (!reading || BLOCKING.has(reading.verdict.state)) return null;
  const verdict = reading.verdict;
  if (verdict.state === 'trusted' && !verdict.guessed && verdict.slot !== null && verdict.direction && reading.currency === pass.currency) {
    const cluster = pass.store.clusters.find((c) => c.id === reading.clusterId);
    const rows = (cluster?.ev ?? []).filter((e) => e.s === verdict.slot && e.neg + e.pos > 0);
    const votes = new Map<number, number>();
    for (const e of rows) votes.set(e.b, (votes.get(e.b) ?? 0) + e.neg + e.pos);
    const balance = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    return { kind: 'balance', slot: verdict.slot, balance, direction: verdict.direction };
  }
  // Teach once: a booked message a format the person taught reads the same
  // way. Only a one-figure layout: one that prints a balance is shared only
  // with a balance proof, the one thing that shows a wording used both ways.
  const label = note.label;
  if (!label || label.currency !== pass.currency) return null;
  const parsed = inductionSkeleton(note.source, pass.currency, pass.digest);
  if (!parsed || parsed.values.length !== 1 || parsed.values[0] !== `${label.currency}:${label.amountMinor}`) return null;
  const own = await pass.matchingIds(note.source, note.sender, note.observedAt, { country: pass.country }).catch(() => []);
  const taught = own.some((row) => row.status === 'taught' && String(row.fields.amountMinor) === label.amountMinor &&
    row.fields.currency === label.currency && row.fields.direction === label.direction);
  return taught ? { kind: 'taught', slot: 0, balance: null, direction: label.direction } : null;
}

/**
 * Registered with the induction session: what this pass adds (proofs, the
 * senders heard from, demotions). A change, never a whole store, so the
 * store applies it over whatever it holds by then. Null when there is none.
 */
export async function observeFormatLibraryPass(pass: TemplateInductionPass): Promise<LibraryDelta | null> {
  const delta: LibraryDelta = { proofs: [], senders: [], demoted: unflushed };
  unflushed = [];
  if (active && sharing && pass.currency && pass.country) {
    for (let index = 0; index < pass.notes.length; index++) {
      const note = pass.notes[index];
      const sender = librarySender(note.sender);
      if (!sender) continue;
      delta.senders.push(librarySenderKey(sender, pass.country));
      const proof = await proofOf(pass, index).catch(() => null);
      if (!proof) continue;
      const gap = inductionTemplateGap(pass.store, note, pass.digest, { currency: pass.currency })?.gap ?? null;
      const pattern = buildLibraryPattern({ source: note.source, sender: note.sender, market: pass.country, currency: pass.currency,
        gap, amountSlot: proof.slot, balanceSlot: proof.balance, direction: proof.direction });
      if (pattern) delta.proofs.push({ p: pattern, k: proof.kind, at: note.observedAt });
    }
  }
  if (!delta.proofs.length && !delta.demoted.length && (!active || delta.senders.every((key) => active!.senders.includes(key)))) return null;
  if (active) active = applyLibraryDelta(active, delta);
  return delta;
}
setTemplateInductionLibraryObserver(observeFormatLibraryPass);

/* ── network ─────────────────────────────────────────────────────────── */

type Transport = (url: string, init: RequestInit) => Promise<Response>;
const TIMEOUT_MS = 15_000;
const MAX_BODY_CHARS = 2 * 1024 * 1024;
declare const require: (id: string) => { fetch: (url: string, init: unknown) => Promise<unknown> };
const defaultTransport: Transport = async (url, init) => (await require('expo/fetch').fetch(url, init)) as Response;

async function send(transport: Transport, url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try { return await transport(url, { ...init, signal: controller.signal }); } finally { clearTimeout(timer); }
}

/** The changes one sync made; the store applies them to its current state. */
export interface FormatLibrarySyncResult {
  sent: string[];
  votesSent: string[];
  published: { patterns: unknown[]; revoked: string[] } | null;
}

/**
 * Send the queued contributions and demotions, then fetch when due.
 * `installSecret` (32 random bytes kept in the secure store) fixes this
 * install's share point per pattern and its contributor id; neither is
 * linked to any other identifier.
 */
export async function syncFormatLibrary(input: {
  baseUrl: string; store: FormatLibraryStore; market: string | null; installSecret: Uint8Array; now: number; share: boolean;
  fetch?: Transport;
  /** Re-checked before every request; false stops the exchange. */
  allowed?: () => boolean;
}): Promise<FormatLibrarySyncResult | null> {
  try {
    const base = input.baseUrl.replace(/\/+$/u, '');
    if (!base || !input.share || input.installSecret.length !== 32) return null;
    const transport = input.fetch ?? defaultTransport;
    const cid = bytesToHex(hmac(sha256, input.installSecret, utf8ToBytes('wafra-fl-cid'))).slice(0, 32);
    const allowed = () => input.allowed?.() !== false;
    const post = (path: string, body: unknown) => !allowed() ? Promise.resolve(false) : send(transport, `${base}${path}`, {
      method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify(body),
    }).then((res) => res.ok).catch(() => false);
    const sent: string[] = [];
    for (const row of libraryOutbox(input.store).slice(0, 20)) {
      const sealed = sealLibraryContribution(row.p, row.k, libraryShareX(input.installSecret, row.id));
      if (await post('/v1/contribute', { ...sealed, cid })) sent.push(row.id);
    }
    const votesSent: string[] = [];
    for (const vote of input.store.votes.slice(0, 20)) {
      if (await post('/v1/demote', { v: 1, tag: vote.id, cid, reason: vote.r })) votesSent.push(vote.id);
    }
    let published: FormatLibrarySyncResult['published'] = null;
    if (allowed() && input.market && /^[A-Z]{2}$/u.test(input.market) && formatLibraryFetchDue(input.store, input.now)) {
      // Buckets of this phone's senders; a phone that has heard from none yet
      // asks for its market's list, so its first message can already match.
      const prefixes = libraryFetchPrefixes(input.store.senders);
      const query = `m=${input.market}${prefixes.length ? `&p=${prefixes.join(',')}` : ''}`;
      const res = await send(transport, `${base}/v1/patterns?${query}`, { method: 'GET', headers: { accept: 'application/json' } }).catch(() => null);
      if (res?.ok) {
        const text = await res.text();
        const body = text.length <= MAX_BODY_CHARS ? JSON.parse(text) as { patterns?: unknown; revoked?: unknown } : null;
        if (body && Array.isArray(body.patterns) && Array.isArray(body.revoked)) {
          published = { patterns: body.patterns, revoked: body.revoked.filter((id): id is string => typeof id === 'string') };
        }
      }
    }
    return sent.length || votesSent.length || published ? { sent, votesSent, published } : null;
  } catch { return null; }
}

/** The store's reducer: apply a sync to whatever the state is now. */
export function applyFormatLibrarySync(value: FormatLibraryStore | undefined, result: FormatLibrarySyncResult, now: number): FormatLibraryStore {
  let store = normalizeFormatLibraryStore(value ?? emptyFormatLibraryStore());
  if (result.sent.length) store = markLibrarySent(store, result.sent, now);
  if (result.votesSent.length) store = markLibraryVotesSent(store, result.votesSent);
  if (result.published) store = replaceLibraryPatterns(store, result.published.patterns, result.published.revoked, now);
  return store;
}

/** The install secret: created on first use, erased with Erase all. */
const SECRET_NAME = 'wafra.format-library.install.v1';
export async function formatLibraryInstallSecret(create: boolean): Promise<Uint8Array | null> {
  try {
    const secure = await import('expo-secure-store');
    const existing = await secure.getItemAsync(SECRET_NAME);
    if (existing && /^[a-f0-9]{64}$/u.test(existing)) return Uint8Array.from(existing.match(/../gu)!, (pair) => Number.parseInt(pair, 16));
    if (!create) return null;
    const bytes = (await import('expo-crypto')).getRandomValues(new Uint8Array(32));
    await secure.setItemAsync(SECRET_NAME, bytesToHex(bytes), { keychainAccessible: secure.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
    return bytes;
  } catch { return null; }
}
export async function eraseFormatLibraryInstallSecret(): Promise<void> {
  try { await (await import('expo-secure-store')).deleteItemAsync(SECRET_NAME); } catch { /* nothing to erase */ }
}
