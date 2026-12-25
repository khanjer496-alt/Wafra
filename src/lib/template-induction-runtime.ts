/**
 * Runtime for balance-chain template induction (template-induction.ts).
 *
 * The store hydrates the device's induction evidence here, like the private
 * formats. A capture pass opens a session: it notes the messages it read
 * (rule-booked ones with their reading), and when the pass ends the session
 * replays them in time order, solves every template, makes an 'induced'
 * private format for each template that became trusted, retires the format
 * of each template a balance now contradicts, and hands the result to the
 * store's persister. Nothing here posts a row: an induced format auto-adds
 * only through the private-format path (privateAlertFormatPosting), and only
 * for messages received after it was made. Message text stays in memory for
 * the pass and is never stored.
 */
import {
  INDUCTION_PROOFS_REQUIRED,
  blockInducedTemplates,

  labelInductionMessage,
  linkTaughtFormat,
  rejectInductionMessage,
  linkInducedFormat,
  normalizeTemplateInductionStore,
  observeInductionMessages,
  readInductionMessage,
  solveTemplateInduction,
  type InductionDigest,
  type InductionMessage,
  type InductionParserReading,
  type InductionReading,
  type InductionResolved,
  type InductionSettlement,
  type InductionVerdict,
  type TemplateInductionStore,
} from '@/lib/template-induction';
import { matchingPrivateAlertFormats, prepareInducedPrivateAlertFormat, templateInductionDigest } from '@/lib/private-alert-format-runtime';
import {
  emptyPrivateAlertFormatStore,
  isValidPrivateAlertFormatStore,
  PRIVATE_ALERT_FORMAT_MAX_TEMPLATES,
  type PrivateAlertFormat,
  type PrivateAlertFormatStore,
} from '@/lib/private-alert-formats';
import { applyLibraryDelta, type FormatLibraryStore, type LibraryDelta } from '@/lib/format-library';
import { dateOrderForCountry } from '@/lib/country';
import type { UniversalAlertReview } from '@/lib/alert-market-detection';
import type { UniversalBankEvent } from '@/lib/universal-types';
import type { ParsedSms } from '@/lib/sms-parser';
import { ADD_FIRST_CHECK_AFTER, isUnverifiedAlertSender } from '@/lib/best-effort-autopost';
import { extractUniversalDates } from '@/lib/universal-dates';
import { detectLaunchMarketFromAlert, detectLaunchMarketFromSender } from '@/lib/markets';

/** What one capture pass changed. The store persists it; backups never carry it. */
export interface TemplateInductionUpdate {
  store: TemplateInductionStore;
  /** New 'induced' formats, already linked to their templates in `store`. */
  induced: PrivateAlertFormat[];
  /** Induced formats a later balance contradicted: remove them. */
  retired: string[];
  /** What this pass adds to the shared format library's device store (format-library-runtime.ts). */
  library?: LibraryDelta;
}
type Persister = (update: TemplateInductionUpdate) => Promise<void> | void;

/** What the shared format library may read at the end of a pass: proofs, never new evidence. */
export interface TemplateInductionPass {
  notes: readonly InductionMessage[];
  readings: readonly (InductionReading | null)[];
  store: TemplateInductionStore;
  digest: InductionDigest;
  currency: string | null;
  country: string | null;
  matchingIds: typeof matchingPrivateAlertFormats;
}
type LibraryObserver = (pass: TemplateInductionPass) => Promise<LibraryDelta | null>;
let libraryObserver: LibraryObserver | null = null;
/** format-library-runtime.ts registers here; null turns it off. Its failure never affects the pass. */
export function setTemplateInductionLibraryObserver(next: LibraryObserver | null): void { libraryObserver = next; }

let generation = 0;
let active: TemplateInductionStore | null = null;
let persisters: Persister[] = [];
const persister = (): Persister | null => persisters.at(-1) ?? null;

/** Hydrate (or replace) the device's evidence; retires every open session. */
export function activateTemplateInduction(value: unknown): void {
  generation += 1;
  active = normalizeTemplateInductionStore(value);
}
/** Forget the in-memory view (erase, sign-out, private mode); open sessions stop. */
export function invalidateTemplateInduction(): void {
  generation += 1;
  active = null;
}
/** The store registers how an update becomes durable; null in a pass with no owner. */
export function setTemplateInductionPersister(next: Persister | null): () => void {
  if (!next) { persisters = []; return () => {}; }
  persisters = [...persisters.filter((row) => row !== next), next];
  // Releases only this registration; an earlier owner (the mounted store) takes over again.
  return () => { persisters = persisters.filter((row) => row !== next); };
}
/** The current in-memory evidence (for the store's own reducers). */
export const activeTemplateInduction = (): TemplateInductionStore | null => active;

export interface TemplateInductionSessionOptions {
  enabled?: boolean;
  /** Ledger currency: resolves a shared symbol ($, Rs) and is the only currency an induced format may add. */
  currency?: string | null;
  country?: string | null;
  /** A headless wake reads an existing device key and never creates one. */
  createKey?: boolean;
  cancelled?: () => boolean;
  /** Proofs before a template is trusted; only evaluations change it. */
  proofsRequired?: number;
  /** The device-keyed private-format runtime; injected by tests and evaluations. */
  privateFormats?: PrivateFormatRuntime;
}
interface PrivateFormatRuntime {
  inductionDigest: typeof templateInductionDigest;
  prepareInduced: typeof prepareInducedPrivateAlertFormat;
  matchingIds: typeof matchingPrivateAlertFormats;
}
const deviceFormats: PrivateFormatRuntime = { inductionDigest: templateInductionDigest, prepareInduced: prepareInducedPrivateAlertFormat,
  matchingIds: matchingPrivateAlertFormats };

const localDay = (time: number): string => {
  const day = new Date(time);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
};
/** The message's date, when exactly one reading order puts it within a day of arrival. */
function arrivalDate(source: string, observedAt: number): { date: string; order: 'DMY' | 'MDY' } | null {
  const near = (iso: string) => Math.abs(Date.parse(`${iso}T12:00:00`) - Date.parse(`${localDay(observedAt)}T12:00:00`)) <= 86_400_000;
  const quotes = [...source.matchAll(/(?<![\p{N}/.-])\p{N}{1,4}[/.-]\p{N}{1,2}[/.-]\p{N}{2,4}(?![\p{N}/.-])/gu)].map((m) => m[0]);
  if (quotes.length !== 1) return null;
  const hits = (['DMY', 'MDY'] as const).flatMap((order) => {
    const field = extractUniversalDates(`Transaction date: ${quotes[0]}`, { dateOrder: order }, []).transactionDate;
    return field.evidence === 'explicit' && field.value && near(field.value) ? [{ date: field.value, order }] : [];
  });
  return hits.length === 1 || (hits.length === 2 && hits[0].date === hits[1].date) ? hits[0] : null;
}
/**
 * The payee from a template's gap: leading all-lower-case words stay fixed
 * words of the format ("imelipwa kwa" in "imelipwa kwa NAIVAS"), so a
 * different verb beside the payee is never read as the same layout.
 * Scripts without case keep the whole gap.
 */
function payeeName(gap: string | null): string | null {
  if (!gap) return null;
  const words = gap.split(/\s+/u);
  let start = 0;
  while (start < words.length - 1 && /\p{Ll}/u.test(words[start]) && !/\p{Lu}|\p{Lt}/u.test(words[start])) start++;
  const name = words.slice(start).join(' ').trim();
  return name && /[\p{L}\p{N}]/u.test(name) ? name : null;
}

const isLaunchMessage = (source: string, sender: string | null): boolean =>
  !!(detectLaunchMarketFromAlert(source, sender ?? '') || detectLaunchMarketFromSender(sender ?? ''));

export function createTemplateInductionSession(options: TemplateInductionSessionOptions = {}) {
  const run = generation;
  const notes: InductionMessage[] = [];
  // The device evidence plus this pass's messages so far, in arrival order:
  // what a settlement proof reads now. The pass's end replays them in time order.
  let working: TemplateInductionStore | null = null;
  let digestPromise: Promise<InductionDigest | null> | null = null;
  let verdicts: Map<string, InductionVerdict> | null = null;
  let finished = false;
  const live = () => options.enabled !== false && run === generation && active !== null && !(options.cancelled?.() ?? false);
  const formats = options.privateFormats ?? deviceFormats;
  // The private-format view may be replaced during a pass (a format taught
  // in Review): a retired digest is fetched again from the same device key.
  const digest = async (): Promise<InductionDigest | null> => {
    if (typeof formats.inductionDigest !== 'function') return null;
    let keyed = await (digestPromise ??= formats.inductionDigest(options.createKey !== false));
    try { keyed?.('probe', ''); } catch {
      digestPromise = formats.inductionDigest(options.createKey !== false);
      keyed = await digestPromise;
    }
    known = keyed;
    return keyed;
  };
  /** The digest once a read or proof has fetched it; `note` never fetches one. */
  let known: InductionDigest | null = null;
  const currency = options.currency ?? null;
  const required = Number.isSafeInteger(options.proofsRequired) && options.proofsRequired! >= 1 ? options.proofsRequired! : INDUCTION_PROOFS_REQUIRED;

  /** The template and its proven reading for a message, from evidence before this pass. */
  const read = async (source: string, sender: string | null): Promise<InductionReading | null> => {
    if (!live() || isLaunchMessage(source, sender)) return null;
    const keyed = await digest().catch(() => null);
    if (!keyed || !live()) return null;
    try {
      verdicts ??= solveTemplateInduction(active!, required);
      return readInductionMessage(active!, verdicts, { source, sender }, keyed, { currency });
    } catch { return null; }
  };
  /**
   * Whether the evidence says this message's template must not auto-add from
   * any learned format: it reads both ways, names a second amount, or its
   * balance did not move. A taught format is then a Review pre-fill only.
   * `expected` is the learned format's reading of this message (amount and
   * direction): an induced format posts only when it is exactly what this
   * template's balance proofs read here.
   */
  const vetoes = async (source: string, sender: string | null, observedAt: number, induced = false,
    expected: { amountMinor: string | number; currency: string; direction: string } | null = null): Promise<boolean> => {
    // An induced format posts only when the evidence can be read: it fails closed.
    const unknown = induced;
    if (!live()) return unknown;
    const reading = await read(source, sender);
    if (!live()) return unknown;
    if (!reading) return unknown;
    if (['conflict', 'non-posting', 'blocked'].includes(reading.verdict.state)) return true;
    // An induced post needs the template trusted now, and the format's money
    // and direction must be the template's own proven reading of this
    // message (a format of another layout, or one made before a later
    // contradiction, never posts on someone else's proof).
    if (induced && (reading.verdict.state !== 'trusted' || !expected || reading.amountMinor !== String(expected.amountMinor) ||
      reading.currency !== expected.currency || reading.verdict.direction !== expected.direction)) return true;
    const cluster = active!.clusters.find((c) => c.id === reading.clusterId);
    const slot = reading.verdict.slot;
    const rows = (cluster?.ev ?? []).filter((e) => e.s === slot && e.neg + e.pos > 0);
    // A layout with no balance proofs is teach once's alone; nothing to check.
    if (!rows.length) return unknown;
    const signsOf = (list: typeof rows) => new Set(list.flatMap((e) => [...(e.neg ? [-1] : []), ...(e.pos ? [1] : [])]));
    // This message against its account's last one, without keeping it. An
    // induced format posts only when THIS balance closes with the sign the
    // template always has on THIS account: no link (a gap, a first or older
    // message, or a pass that read several messages of the account, whose
    // stored head is then stale), or an account this template was never
    // proven on (a card whose balance rises shares the layout), is Review.
    // A taught format, as before induction, is stopped only by a balance
    // that did not move or moved the other way.
    const keyed = await digest().catch(() => null);
    if (!keyed || !live() || !Number.isFinite(observedAt)) return induced;
    try {
      const { results } = observeInductionMessages(active!, [{ source, sender, observedAt }], keyed, { currency });
      const link = results[0]?.link;
      if (link?.kind === 'flat') return true;
      if (!link || link.kind !== 'closes') return induced;
      const here = rows.filter((e) => e.ch === link.chain);
      // Signs differ between accounts (a bank account and a card total can
      // share a layout): this account's own proofs decide when it has any.
      const signs = signsOf(here.length ? here : rows);
      if (signs.size !== 1) return induced;
      if (induced && !here.length) return true;
      const [sign] = [...signs];
      // The figure that closed is the balance the proofs established, against
      // the previous template's established balance when it has one.
      const balances = new Set(rows.map((e) => e.b));
      const prior = new Set((active!.clusters.find((c) => c.id === link.previous)?.ev ?? []).filter((e) => e.neg + e.pos > 0).map((e) => e.b));
      return !link.candidates.some((c) => c.slot === slot && c.sign === sign &&
        (!induced || (balances.has(c.balance) && (!prior.size || prior.has(c.prior)))));
    } catch { return induced; }
  };
  /**
   * Whether this message's own balance proves it settled (template-induction
   * InductionSettlement), against the account's last balance as the device
   * and this pass have seen it. Reads only: `note` records the message.
   * Null when nothing can be proven (no earlier balance, no closure, a
   * launch-market message, or the evidence is unavailable).
   */
  const proves = async (message: InductionMessage): Promise<InductionSettlement | null> => {
    if (finished || !live() || typeof message?.source !== 'string' || !message.reading ||
      !Number.isFinite(message.observedAt) || isLaunchMessage(message.source, message.sender)) return null;
    const keyed = await digest().catch(() => null);
    if (!keyed || !live()) return null;
    try {
      // Messages noted before the digest was at hand join the view now.
      if (!working && notes.length) working = observeInductionMessages(active!, notes, keyed, { currency }).store;
      const { results } = observeInductionMessages(working ?? active!, [message], keyed, { currency });
      return results[0]?.settlement ?? null;
    } catch { return null; }
  };
  /** Remember a message for the end of the pass (in memory only). */
  const note = (message: InductionMessage): void => {
    if (finished || !live() || notes.length >= 5000 || typeof message?.source !== 'string' ||
      isLaunchMessage(message.source, message.sender)) return;
    const kept: InductionMessage = { source: message.source, sender: message.sender ?? null, observedAt: message.observedAt,
      ...(message.label ? { label: { ...message.label } } : {}),
      ...(message.reading ? { reading: { ...message.reading } } : {}),
      ...(message.strong === true ? { strong: true } : {}),
      ...(message.settleable === false ? { settleable: false } : {}),
      ...(message.checking === true ? { checking: true } : {}),
      ...(message.declines ? { declines: { ...message.declines } } : {}) };
    notes.push(kept);
    // Advance this pass's view only when the digest is already at hand: a
    // note never waits on, or creates, the device key.
    if (!known) return;
    try { working = observeInductionMessages(working ?? active!, [kept], known, { currency }).store; } catch { /* advisory */ }
  };
  /**
   * Replay the pass in time order, solve, make and retire induced formats,
   * and persist. Returns each noted message's reading after the pass (the
   * Review pre-fill and the "add past transactions" offer), by note order.
   */
  const finish = async (): Promise<{ readings: (InductionReading | null)[]; update: TemplateInductionUpdate | null;
    settlements: (InductionSettlement | null)[]; resolved: InductionResolved[]; contradicted: InductionResolved[] }> => {
    finished = true;
    const empty = { readings: notes.map(() => null), update: null, settlements: notes.map(() => null), resolved: [], contradicted: [] };
    if (!live() || notes.length === 0) { notes.length = 0; return empty; }
    const keyed = await digest().catch(() => null);
    if (!keyed || !live()) { notes.length = 0; return empty; }
    try {
      const observed = observeInductionMessages(active!, notes, keyed, { currency });
      let store = observed.store;
      // Per note, in note order: its own settlement, and the earlier
      // messages' settlements it proved.
      const settlements = observed.results.map((row) => row.settlement ?? null);
      const resolved = observed.results.flatMap((row) => (row.resolved ? [row.resolved] : []));
      const contradicted = observed.results.flatMap((row) => (row.contradicted ? [row.contradicted] : []));
      let solved = solveTemplateInduction(store, required);
      // A template a balance now contradicts loses its induced format for good.
      const retired = new Set(store.clusters.filter((c) => c.fmt && solved.get(c.id)?.state !== 'trusted').map((c) => c.fmt!));
      if (retired.size) { store = blockInducedTemplates(store, retired); solved = solveTemplateInduction(store, required); }
      const readings = notes.map((message) => readInductionMessage(store, solved, message, keyed, { currency }));
      // The format is made "as of" the newest message this pass read: only a
      // message received after that auto-adds; this pass's own are offered.
      const passClock = notes.reduce((max, note) => Math.max(max, note.observedAt), 0);
      const induced: PrivateAlertFormat[] = [];
      const made = new Set<string>();
      const country = options.country ?? null;
      for (let index = notes.length - 1; index >= 0; index--) {
        const reading = readings[index];
        const message = notes[index];
        if (!live()) return empty;
        if (!reading || reading.verdict.state !== 'trusted' || made.has(reading.clusterId) || !reading.amountMinor ||
          !reading.currency || reading.exponent === null || !reading.verdict.direction || (currency && reading.currency !== currency)) continue;
        const cluster = store.clusters.find((c) => c.id === reading.clusterId);
        if (!cluster || cluster.fmt || cluster.blocked) continue;
        // A format the person already has (taught, or from the Teach screen)
        // reads this layout: link it first, so undoing one of its rows blocks
        // the template and removes the induced twin made below with it.
        const own = (await formats.matchingIds(message.source, message.sender, message.observedAt,
          { country, dateOrder: dateOrderForCountry(country) ?? undefined }).catch(() => null));
        if (!live()) return empty;
        if (own === null) continue;
        const person = own.find((row) => row.status !== 'induced');
        if (person && !cluster.tf) store = linkTaughtFormat(store, message, person.id, keyed, { currency });
        // A date the message prints is read in the one order that puts it
        // on the day it arrived (no words needed); otherwise the country's.
        const dated = arrivalDate(message.source, message.observedAt);
        const context = { country, dateOrder: dated?.order ?? dateOrderForCountry(country) ?? undefined };
        const attempt = (merchant: string | null, date: string | null) => formats.prepareInduced({ source: message.source, sender: message.sender,
          now: passClock, context,
          confirmed: { amountMinor: reading.amountMinor!, currency: reading.currency!, exponent: reading.exponent!,
            direction: reading.verdict.direction!, ...(merchant ? { merchant } : {}), ...(date ? { date } : {}) } }, options.createKey !== false);
        const payee = payeeName(reading.merchant);
        // Most specific first: payee and date, then without the date, then
        // without the payee (its words then stay fixed, so it matches less).
        let made1: Awaited<ReturnType<typeof attempt>> = { ok: false, reason: 'not-tried' };
        const tried = new Set<string>();
        for (const [name, date] of [[payee, dated?.date ?? null], [payee, null], [null, dated?.date ?? null], [null, null]] as const) {
          if (tried.has(`${name}\u0000${date}`)) continue;
          tried.add(`${name}\u0000${date}`);
          made1 = await attempt(name, date);
          if (made1.ok) break;
        }
        if (!made1.ok || !live()) continue;
        // The person un-learned this exact layout: it is never induced again.
        if (store.no.includes(made1.template.id)) { store = blockInducedTemplates(store, new Set([made1.template.id])); continue; }
        made.add(reading.clusterId);
        induced.push(made1.template);
        store = linkInducedFormat(store, reading.clusterId, made1.template.id);
      }
      // The library records proofs this pass made (format-library-runtime.ts).
      const library = libraryObserver ? await libraryObserver({ notes: [...notes], readings, store, digest: keyed, currency, country,
        matchingIds: formats.matchingIds }).catch(() => null) : null;
      if (!live()) return empty;
      notes.length = 0;
      const changed = JSON.stringify(store) !== JSON.stringify(active);
      const update: TemplateInductionUpdate | null = changed || induced.length || retired.size || library
        ? { store, induced, retired: [...retired], ...(library ? { library } : {}) } : null;
      if (update && live()) {
        active = store;
        verdicts = null;
        await persister()?.(update);
      }
      return { readings, update, settlements, resolved, contradicted };
    } catch {
      notes.length = 0;
      return empty;
    }
  };
  return { read, vetoes, proves, note, finish };
}

/**
 * The person answered "Not a transaction": block this message's template.
 * Its induced format, if any, is retired with it.
 */
export async function rejectTemplateInduction(message: Pick<InductionMessage, 'source' | 'sender'>,
  options: { currency?: string | null; privateFormats?: PrivateFormatRuntime } = {}): Promise<void> {
  const run = generation;
  if (!active) return;
  const keyed = await (options.privateFormats ?? deviceFormats).inductionDigest(false);
  if (!keyed || run !== generation || !active) return;
  const before = active;
  const next = rejectInductionMessage(active, message, keyed, options);
  if (next === before) return;
  const retired = before.clusters.filter((c) => c.fmt && next.clusters.some((n) => n.id === c.id && n.blocked)).map((c) => c.fmt!);
  active = next;
  await persister()?.({ store: next, induced: [], retired });
}

/**
 * Review's reading of one waiting message (a Possible transaction card): the
 * amount and direction its template's balances proved, if any. Reads only;
 * never creates the device key.
 */
export async function readTemplateInductionForReview(source: string, sender: string | null, currency: string | null,
  privateFormats: PrivateFormatRuntime = deviceFormats): Promise<InductionReading | null> {
  const run = generation;
  if (!active || typeof source !== 'string' || isLaunchMessage(source, sender)) return null;
  const keyed = await privateFormats.inductionDigest(false);
  if (!keyed || run !== generation || !active) return null;
  try {
    const reading = readInductionMessage(active, solveTemplateInduction(active), { source, sender }, keyed, { currency });
    return reading && (reading.verdict.state === 'trusted' || reading.verdict.state === 'prefill') && reading.amountMinor ? reading : null;
  } catch { return null; }
}

/**
 * The person confirmed a message (a Possible transaction, or a correction):
 * label its template so the balance proofs gain an anchor, or a contradiction.
 */
export async function labelTemplateInduction(message: InductionMessage,
  options: { currency?: string | null; privateFormats?: PrivateFormatRuntime } = {}): Promise<TemplateInductionStore | null> {
  const run = generation;
  if (!active || !message.label) return null;
  const keyed = await (options.privateFormats ?? deviceFormats).inductionDigest(false);
  if (!keyed || run !== generation || !active) return null;
  const next = labelInductionMessage(active, message, keyed, options);
  if (next === active) return null;
  active = next;
  await persister()?.({ store: next, induced: [], retired: [] });
  return next;
}

const unlink = (store: TemplateInductionStore, formatId: string): TemplateInductionStore =>
  ({ ...store, clusters: store.clusters.map((c) => (c.fmt === formatId ? { ...c, fmt: null } : c)) });

/**
 * Apply one pass to the device state (the store's reducer and a headless
 * wake share it): its evidence, its new induced formats, and the removal of
 * induced formats a later balance contradicted. Only an 'induced' format is
 * ever removed or replaced here; a taught or Teach-screen format never is.
 * A full store forgets its oldest induced format to make room, or skips.
 */
export function applyTemplateInductionUpdate<T extends { privateAlertFormats?: PrivateAlertFormatStore; templateInduction?: TemplateInductionStore;
  formatLibrary?: FormatLibraryStore }>(
  state: T, update: TemplateInductionUpdate): Pick<T, 'privateAlertFormats' | 'templateInduction'> & { formatLibrary?: FormatLibraryStore } {
  const applied = applyInductionFormats(state, update);
  return update.library ? { ...applied, formatLibrary: applyLibraryDelta(state.formatLibrary, update.library) } : applied;
}
function applyInductionFormats<T extends { privateAlertFormats?: PrivateAlertFormatStore; templateInduction?: TemplateInductionStore }>(
  state: T, update: TemplateInductionUpdate): Pick<T, 'privateAlertFormats' | 'templateInduction'> {
  const current = state.privateAlertFormats ?? emptyPrivateAlertFormatStore();
  const retired = new Set(update.retired.filter((id) => current.templates.some((row) => row.id === id && row.status === 'induced')));
  let templates = current.templates.filter((row) => !retired.has(row.id));
  // Keep the pass's own object when it is already clean, so the store can
  // tell it is the runtime's current view and need not re-activate it.
  const clean = normalizeTemplateInductionStore(update.store);
  let induction = JSON.stringify(clean) === JSON.stringify(update.store) ? update.store : clean;
  for (const format of update.induced) {
    if (format.status !== 'induced' || induction.no.includes(format.id)) continue;
    if (templates.some((row) => row.id === format.id)) { if (!templates.some((row) => row.id === format.id && row.status === 'induced')) induction = unlink(induction, format.id); continue; }
    if (templates.length >= PRIVATE_ALERT_FORMAT_MAX_TEMPLATES) {
      const oldest = templates.filter((row) => row.status === 'induced').sort((a, b) => a.updatedAt - b.updatedAt)[0];
      if (!oldest) { induction = unlink(induction, format.id); continue; }
      templates = templates.filter((row) => row !== oldest);
      induction = unlink(induction, oldest.id);
    }
    templates = [...templates, format];
  }
  const formats: PrivateAlertFormatStore = { version: 1, templates };
  const changed = retired.size > 0 || templates.length !== current.templates.length || templates.some((row, i) => row !== current.templates[i]);
  if (!changed || !isValidPrivateAlertFormatStore(formats)) {
    return { privateAlertFormats: state.privateAlertFormats, templateInduction: induction } as Pick<T, 'privateAlertFormats' | 'templateInduction'>;
  }
  return { privateAlertFormats: formats, templateInduction: induction } as Pick<T, 'privateAlertFormats' | 'templateInduction'>;
}

/**
 * The person un-learned these formats (undo, deletion or correction of a row
 * they added, or "Forget"): block every template linked to them, remember
 * the ids, and remove the induced formats of those templates too (a taught
 * and an induced format of one layout may both read it).
 */
export function forgetLearnedFormats<T extends { privateAlertFormats?: PrivateAlertFormatStore; templateInduction?: TemplateInductionStore }>(
  state: T, ids: ReadonlySet<string>, previous?: PrivateAlertFormatStore): Pick<T, 'privateAlertFormats' | 'templateInduction'> {
  const before = normalizeTemplateInductionStore(state.templateInduction);
  if (!ids.size) return { privateAlertFormats: state.privateAlertFormats, templateInduction: state.templateInduction } as Pick<T, 'privateAlertFormats' | 'templateInduction'>;
  const current = state.privateAlertFormats;
  // A taught format and an induced one of the same bank can both read a
  // message while only one is linked: every induced format of the forgotten
  // formats' senders goes too (they come back only from new proofs).
  const known = [...(previous?.templates ?? []), ...(current?.templates ?? [])];
  const senders = new Set(known.filter((row) => ids.has(row.id)).map((row) => row.senderDigest));
  const sameSender = new Set(known.filter((row) => row.status === 'induced' && senders.has(row.senderDigest)).map((row) => row.id));
  const all = new Set([...ids, ...sameSender]);
  const after = blockInducedTemplates(before, all);
  const linked = new Set(before.clusters.filter((c) => (c.fmt && all.has(c.fmt)) || (c.tf && all.has(c.tf))).flatMap((c) => (c.fmt ? [c.fmt] : [])));
  const removed = current?.templates.filter((row) => all.has(row.id) || (linked.has(row.id) && row.status === 'induced')) ?? [];
  return {
    privateAlertFormats: current && removed.length ? { version: 1, templates: current.templates.filter((row) => !removed.includes(row)) } : current,
    templateInduction: after,
  } as Pick<T, 'privateAlertFormats' | 'templateInduction'>;
}

/** The person taught a format from this message: link it to the message's template. */
export async function linkTaughtTemplateInduction(message: Pick<InductionMessage, 'source' | 'sender'>, formatId: string,
  options: { currency?: string | null; privateFormats?: PrivateFormatRuntime } = {}): Promise<void> {
  const run = generation;
  if (!active) return;
  const keyed = await (options.privateFormats ?? deviceFormats).inductionDigest(false);
  if (!keyed || run !== generation || !active) return;
  const next = linkTaughtFormat(active, message, formatId, keyed, options);
  if (next === active) return;
  active = next;
  await persister()?.({ store: next, induced: [], retired: [] });
}

/**
 * The parser's reading a settlement proof may use (InductionMessage.reading):
 * the figure it takes for the amount and the one it labels the balance, and
 * the side its words suggest. Only a reviewable event whose status is posted
 * or unread: a code, hold, decline, offer, statement or balance notice is
 * never offered to the arithmetic.
 */
export function settlementReading(event: UniversalBankEvent | null, ledgerCurrency: string | null,
  /** Only to keep the account's balance chain: a decline or a code still prints the balance. Never proves it. */
  chainOnly = false): InductionParserReading | null {
  if (!event || event.version !== 1) return null;
  if (!chainOnly && (event.decision !== 'review' || (event.status !== 'posted' && event.status !== 'unknown') ||
    event.family === 'statement' || event.family === 'balance' || event.family === 'authentication')) return null;
  const amount = event.amount.evidence === 'explicit' ? event.amount.value : null;
  const balances = event.observations.filter((o) => o.role === 'balance' && o.field.evidence === 'explicit' && o.field.value)
    .map((o) => o.field.value!);
  const balance = balances.length === 1 ? balances[0] : null;
  const currency = amount?.currency ?? balance?.currency ?? ledgerCurrency;
  if (!currency || !/^[A-Z]{3}$/u.test(currency)) return null;
  const minor = (value: { minorUnits: string; currency: string } | null) =>
    value && value.currency === currency && /^-?[1-9]\d{0,15}$/u.test(value.minorUnits) ? value.minorUnits.replace(/^-/u, '') : null;
  return { amountMinor: minor(amount), balanceMinor: minor(balance), currency,
    direction: event.direction === 'debit' || event.direction === 'credit' ? event.direction : null };
}

interface SettlementCapableSession {
  readForSettlement(source: string, sender: string, inspection?: UniversalAlertReview | null, observedAt?: number): UniversalBankEvent | null;
  parseUnproven(source: string, sender: string, inspection?: UniversalAlertReview | null, observedAt?: number,
    settlement?: { amountMinor: string; currency: string; direction: 'debit' | 'credit'; twoSided?: boolean; basis?: 'balance' | 'checking' } | null): ParsedSms | null;
}

/**
 * "Settlement from structure", for a message no rule and no learned format
 * added: read it, ask the account's balance whether it settled, and, only
 * when proven, run it through the unproven-format path with that proof (so
 * every wording, sender, family, date and currency veto still decides).
 * The row carries the "Auto-added — check" marker ('balance:…'). `reading`
 * is what the capture path notes for the pass (InductionMessage.reading).
 */
export async function balanceProvenPosting(input: {
  session: SettlementCapableSession;
  induction: { proves: (message: InductionMessage) => Promise<InductionSettlement | null> };
  source: string;
  /** The message as it is read, when an app's own name stood in front of it. The chain keeps `source`. */
  told?: string;
  sender: string;
  observedAt: number;
  inspection?: UniversalAlertReview | null;
  /** The source cannot be forged (InductionMessage.strong). */
  strong?: boolean;
  ledgerCurrency: string | null;
  /** Add first, check after; defaults to ADD_FIRST_CHECK_AFTER (evaluations measure both). */
  checkFirst?: boolean;
  /** The sender a "Checking" add needs; defaults to `strong`. Only evaluations widen it, to measure. */
  provenSender?: boolean;
}): Promise<{ parsed: ParsedSms | null; reading: InductionParserReading | null; settlement: InductionSettlement | null;
  /** A pending settlement every reading of which the policy would post once proven (InductionMessage.settleable). */
  settleable: boolean;
  /** `parsed` was added first, marked "Checking" (ADD_FIRST_CHECK_AFTER), not proven. */
  checking: boolean;
  /** The parser read this message as a decline of this money (InductionMessage.declines). */
  declines: { amountMinor: string; currency: string } | null }> {
  const none = { parsed: null, reading: null, settlement: null, settleable: false, checking: false, declines: null };
  // A phone number, an e-mail or a generic "INFO" header is no proof of who
  // sent it: its own earlier messages are not a balance anyone can stand on.
  if (isUnverifiedAlertSender(input.sender)) return none;
  const told = input.told ?? input.source;
  try {
    const event = input.session.readForSettlement(told, input.sender, input.inspection ?? null, input.observedAt);
    const amount = event?.amount.evidence === 'explicit' ? event.amount.value : null;
    const declines = event && amount && /^-?[1-9]\d{0,15}$/u.test(amount.minorUnits) &&
      (event.status === 'failed' || event.issues.includes('failed-not-posting'))
      ? { amountMinor: amount.minorUnits.replace(/^-/u, ''), currency: amount.currency } : null;
    const reading = settlementReading(event, input.ledgerCurrency);
    // Not a settlement candidate: its figures still keep the chain (which one
    // is the balance), and it is noted as never settleable.
    if (!reading) return { ...none, reading: settlementReading(event, input.ledgerCurrency, true), declines };
    const settlement = await input.induction.proves({ source: input.source, sender: input.sender || null,
      observedAt: input.observedAt, reading, ...(input.strong ? { strong: true } : {}) });
    const post = (amountMinor: string, direction: 'debit' | 'credit', currency: string, extra: { twoSided?: boolean; basis?: 'checking' } = {}) => {
      const row = input.session.parseUnproven(told, input.sender, input.inspection ?? null, input.observedAt,
        { amountMinor, currency, direction, ...extra });
      // The row keeps the whole notice, but nothing the parser itself left out of what it read.
      return row?.kind === 'transaction' ? (told !== input.source && row.raw === told.trim() ? { ...row, raw: input.source } : row) : null;
    };
    if (settlement?.state === 'proven' && settlement.amountMinor) {
      return { ...none, parsed: post(settlement.amountMinor, settlement.direction, settlement.currency), reading, settlement, declines };
    }
    // The balance did not move: not added, whatever the words say.
    if (settlement?.state === 'unmoved') return { ...none, reading, settlement, declines };
    // Decided now, while the words are in hand: a later proof carries no
    // text. Only a later message continuing from this balance can prove it.
    const settleable = !!settlement && settlement.candidates.length > 0 &&
      settlement.candidates.every((value) => post(value, settlement.direction, settlement.currency, { twoSided: true }) !== null);
    // Add first, check after: a proven bank sender, the printed amount, the
    // words' own side. The policy refuses anything else (and every veto).
    const checked = (input.checkFirst ?? ADD_FIRST_CHECK_AFTER) && (input.provenSender ?? input.strong) === true && reading.amountMinor && reading.direction
      ? post(reading.amountMinor, reading.direction, reading.currency, { basis: 'checking' }) : null;
    return { parsed: checked, reading, settlement, settleable, checking: !!checked, declines };
  } catch { return none; }
}

/**
 * What a capture pass tells the import planner about earlier rows
 * (ScanResult.proofOutcomes): the row observed at `smsTs` with this money is
 * now proven ('confirm': its "Checking" mark clears), or contradicted
 * ('contradict': a decline of the same money from the same sender, or a
 * later balance continuing from before it; the marked row is removed and the
 * person told). Body-free.
 */
export interface ProofOutcome {
  outcome: 'confirm' | 'contradict';
  smsTs: number;
  amountMinor: string;
  currency: string;
}

export function proofOutcomesOf(resolved: readonly InductionResolved[], contradicted: readonly InductionResolved[]): ProofOutcome[] {
  const out: ProofOutcome[] = [];
  for (const row of resolved) out.push({ outcome: 'confirm', smsTs: row.at, amountMinor: row.amountMinor, currency: row.currency });
  for (const row of contradicted) out.push({ outcome: 'contradict', smsTs: row.at, amountMinor: row.amountMinor, currency: row.currency });
  return out;
}
