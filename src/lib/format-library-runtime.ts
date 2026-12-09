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
  libraryCheckKey,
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
  type LibraryCheck,
  type LibraryDelta,
  type LibraryDirection,
  type LibraryProof,
} from '@/lib/format-library';
import { setFormatLibraryMatcher } from '@/lib/private-alert-format-runtime';
import { inductionSkeleton, inductionTemplateGap, solveTemplateInduction } from '@/lib/template-induction';
import { setTemplateInductionLibraryObserver, type ProofOutcome, type TemplateInductionPass } from '@/lib/template-induction-runtime';
import { pinnedLedgerCurrencyCode } from '@/lib/markets';
import { bytesToHex } from '@noble/hashes/utils.js';

/**
 * Internal builds set this public Worker origin at build time.
 */
export const FORMAT_LIBRARY_URL = process.env.EXPO_PUBLIC_FORMAT_LIBRARY_URL || '';

let active: FormatLibraryStore | null = null;
let sharing = false;
/** Demotions not yet handed to the store; re-applied over every new view until they are. */
let unflushed: LibraryDelta['demoted'] = [];

const APPROVAL_MAX_AGE_MS = 25 * 60 * 60 * 1000;
function currentPatterns(store: FormatLibraryStore | null, now = Date.now()) {
  if (!store) return [];
  const fresh = store.fetchedAt !== null && store.fetchedAt <= now && now - store.fetchedAt <= APPROVAL_MAX_AGE_MS;
  const patterns = store.patterns.filter((p) => !store.demoted.includes(p.id));
  return fresh ? patterns : patterns.map((p) => ({ ...p, hv: 0 }));
}
const installMatcher = () => setFormatLibraryMatcher(sharing && currentPatterns(active).length ? (source, sender, opts) => {
  const match = matchLibraryPattern(source, sender, currentPatterns(active), { market: opts.country ?? null, currency: pinnedLedgerCurrencyCode() });
  // matchLibraryPattern already refuses a senderless, transport-label or phone-number sender.
  return match.kind === 'match' ? { kind: 'match', id: match.id, fields: match.fields, autoAdd: match.autoAdd, checking: match.checking } : match;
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
  Promise<{ kind: LibraryProof; slot: number; balance: number | null; direction: LibraryDirection; formats: string[] } | null> {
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
    return { kind: 'balance', slot: verdict.slot, balance, direction: verdict.direction,
      formats: [cluster?.fmt, cluster?.tf].filter((id): id is string => typeof id === 'string') };
  }
  // Teach once: a booked message a format the person taught reads the same
  // way. Only a one-figure layout: one that prints a balance is shared only
  // with a balance proof, the one thing that shows a wording used both ways.
  const label = note.label;
  if (!label || label.currency !== pass.currency) return null;
  const parsed = inductionSkeleton(note.source, pass.currency, pass.digest);
  if (!parsed || parsed.values.length !== 1 || parsed.values[0] !== `${label.currency}:${label.amountMinor}`) return null;
  const own = await pass.matchingIds(note.source, note.sender, note.observedAt, { country: pass.country }).catch(() => []);
  const taught = own.find((row) => row.status === 'taught' && String(row.fields.amountMinor) === label.amountMinor &&
    row.fields.currency === label.currency && row.fields.direction === label.direction);
  return taught ? { kind: 'taught', slot: 0, balance: null, direction: label.direction, formats: [taught.id] } : null;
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
      if (pattern) delta.proofs.push({ p: pattern, k: proof.kind, at: note.observedAt, ...(proof.formats.length ? { f: proof.formats } : {}) });
    }
  }
  const checks = active ? settleLibraryChecks(pass, active) : null;
  if (checks && (checks.open.length || checks.closed.length)) delta.checks = { open: checks.open, closed: checks.closed };
  if (checks?.demotions.length) delta.demoted = [...delta.demoted, ...checks.demotions];
  if (!delta.proofs.length && !delta.demoted.length && !delta.checks &&
    (!active || delta.senders.every((key) => active!.senders.includes(key)))) return null;
  if (active) active = applyLibraryDelta(active, delta);
  return delta;
}

/** Outcomes for "Checking" rows this phone's own evidence settled; the capture path hands them to the planner. */
let outcomes: ProofOutcome[] = [];
export function takeFormatLibraryOutcomes(): ProofOutcome[] {
  const out = outcomes;
  outcomes = [];
  return out;
}

/**
 * A row a little-proven library pattern added is "Checking" until this
 * phone's own evidence about its template decides it: confirmed when the
 * template is trusted here (balance proofs with an anchor) with the same
 * direction; removed (and the person told) when the template here reads the
 * other way, even by the majority guess, or contradicts itself, or when the
 * pattern was demoted or revoked. Undecided rows stay marked.
 */
function settleLibraryChecks(pass: TemplateInductionPass, store: FormatLibraryStore):
  { open: LibraryCheck[]; closed: string[]; demotions: LibraryDelta['demoted'] } {
  const open: LibraryCheck[] = [];
  const known = new Set(store.checks.map(libraryCheckKey));
  for (const note of pass.notes) {
    if (note.label || !pass.currency) continue;
    const match = matchLibraryPattern(note.source, note.sender, currentPatterns(store),
      { market: pass.country, currency: pass.currency });
    // Every row a library pattern added is watched; only a "Checking" one can be removed by the outcome,
    // but any contradiction demotes the pattern so it adds nothing more here.
    if (match.kind !== 'match' || !match.autoAdd) continue;
    const cl = inductionTemplateGap(pass.store, note, pass.digest, { currency: pass.currency })?.clusterId;
    const check = { id: match.id, at: note.observedAt, m: `${match.fields.currency}:${match.fields.amountMinor}`, cl: cl ?? '' };
    if (cl && !known.has(libraryCheckKey(check))) { open.push(check); known.add(libraryCheckKey(check)); }
  }
  const verdicts = solveTemplateInduction(pass.store);
  const closed: string[] = [];
  const demotions: LibraryDelta['demoted'] = [];
  for (const check of [...store.checks, ...open]) {
    const pattern = store.patterns.find((p) => p.id === check.id);
    const verdict = verdicts.get(check.cl);
    let outcome: ProofOutcome['outcome'] | null = null;
    if (!pattern || store.demoted.includes(check.id)) outcome = 'contradict';
    else if (verdict && BLOCKING.has(verdict.state)) outcome = 'contradict';
    else if (verdict?.direction && (verdict.state === 'trusted' || verdict.state === 'prefill') && verdict.direction !== pattern.d) outcome = 'contradict';
    else if (verdict?.state === 'trusted' && !verdict.guessed && verdict.direction === pattern.d) outcome = 'confirm';
    if (!outcome) continue;
    if (outcome === 'contradict' && pattern && !store.demoted.includes(check.id)) demotions.push({ id: check.id, r: 'balance' });
    const [currency, amountMinor] = check.m.split(':');
    outcomes = [...outcomes, { outcome, smsTs: check.at, amountMinor, currency }].slice(-256);
    closed.push(libraryCheckKey(check));
  }
  return { open: open.filter((c) => !closed.includes(libraryCheckKey(c))), closed: closed.filter((key) => store.checks.some((c) => libraryCheckKey(c) === key)),
    demotions };
}
setTemplateInductionLibraryObserver(observeFormatLibraryPass);

/* ── network ─────────────────────────────────────────────────────────── */

type Transport = (url: string, init: RequestInit) => Promise<Response>;
type AuthorizeRequest = typeof import('@/lib/format-library-integrity').authorizeFormatLibraryRequest;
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
 * install's share point per pattern. The server derives the contributor
 * pseudonym from the attested key and ignores any client-selected identity.
 */
export async function syncFormatLibrary(input: {
  baseUrl: string; store: FormatLibraryStore; market: string | null; installSecret: Uint8Array; now: number; share: boolean;
  fetch?: Transport;
  authorize?: AuthorizeRequest;
  /** Re-checked before every request; false stops the exchange. */
  allowed?: () => boolean;
}): Promise<FormatLibrarySyncResult | null> {
  try {
    const base = input.baseUrl.replace(/\/+$/u, '');
    if (!base || !input.share || input.installSecret.length !== 32) return null;
    const transport = input.fetch ?? defaultTransport;
    const allowed = () => input.allowed?.() !== false;
    const post = async (action: 'contribute' | 'demote', body: unknown) => {
      if (!allowed()) return false;
      const integrity = input.authorize ? null : await import('@/lib/format-library-integrity');
      const authorize = input.authorize ?? integrity?.authorizeFormatLibraryRequest;
      if (!authorize) return false;
      const envelope = await authorize(base, action, JSON.stringify(body), allowed, transport);
      if (!envelope || !allowed()) return false;
      const res = await send(transport, `${base}/v1/${action}`, {
        method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json' },
        credentials: 'omit', redirect: 'error', body: envelope,
      }).catch(() => null);
      if (res?.status === 401) integrity?.forgetFormatLibraryRegistration(base);
      return res?.ok === true;
    };
    const sent: string[] = [];
    for (const row of libraryOutbox(input.store).slice(0, 20)) {
      const sealed = sealLibraryContribution(row.p, row.k, libraryShareX(input.installSecret, row.id));
      if (await post('contribute', sealed)) sent.push(row.id);
    }
    const votesSent: string[] = [];
    for (const vote of input.store.votes.slice(0, 20)) {
      if (await post('demote', { v: 1, tag: vote.id, reason: vote.r })) votesSent.push(vote.id);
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
  await (await import('@/lib/format-library-integrity')).eraseFormatLibraryIntegrityKey();
}
