import {
  authenticatePrivateAlertFormat,
  createPrivateAlertFormat,
  emptyPrivateAlertFormatStore,
  inducePrivateAlertFormat,
  isConfirmedLayout,
  layoutAuthorDigest,
  layoutDigestOf,
  layoutFromAnswer,
  answerFromLayout,
  matchPrivateAlertFormat,
  matchingPrivateAlertFormatIds,
  normalizePrivateAlertFormatStore,
  teachPrivateAlertFormat,
  validatePrivateAlertFormat,
  withConfirmedLayout,
  type ConfirmedLayoutFormat,
  type LayoutAnswer,
  type LayoutAuthor,
  type PrivateAlertFormat,
  type PrivateAlertFormatStore,
  type PrivateAlertMatchOptions,
} from '@/lib/private-alert-formats';
import { layoutCells, layoutPieces, layoutSum, matchLayout, readLayoutShape, type ConfirmedLayoutMatch, type LayoutDigest, type LayoutDraft, type LayoutPiece, type LayoutView } from '@/lib/confirmed-layout';
import type { LearnInput, LearnedFields } from '@/lib/learned-alert-formats';
import type { SharedAlertMatch, SharedMatchOptions } from '@/lib/shared-alert-formats';
import { privateAlertSourceDateContext } from '@/lib/private-alert-teaching';
import { inspectUniversalBankEvent } from '@/lib/universal-parser';
import { currencyMinorUnits } from '@/lib/currency-metadata';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

/** Matches downloaded community shapes; installed by shared-alert-format-active.ts. */
export type SharedMatcher = (source: string, sender: string | null | undefined, opts: SharedMatchOptions) => SharedAlertMatch;

/**
 * Matches downloaded shared-library patterns (format-library-runtime.ts): a
 * layout N phones proved. An auto-add verdict posts like a taught format.
 */
export type LibraryMatcher = (source: string, sender: string | null | undefined, opts: { country?: string | null }) =>
  { kind: 'none' } | { kind: 'match'; id: string; fields: LearnedFields; autoAdd: boolean; checking?: boolean };

/** Shared-shape matches are bound to the process-local capability object, not to a secret. */
const SHARED_MATCH_KEY = utf8ToBytes('wafra-shared-format-match-v1');

/** An opaque device secret; it never travels through ledger state or backups. */
const SECRET_NAME = 'wafra.private-alert-format.key.v1';
interface DeviceSecretAdapter {
  isNative(): boolean | Promise<boolean>;
  readSecret(): Promise<string | null>;
  writeSecret(value: string): Promise<void>;
  removeSecret(): Promise<void>;
  randomBytes(): Promise<Uint8Array>;
}
const nativeSecrets: DeviceSecretAdapter = {
  // NOT `(await import('react-native')).Platform`: a dynamic import of react-native makes Metro enumerate every export of
  // the module, which runs the deprecated lazy getters (PushNotificationIOS -> new NativeEventEmitter(null)) and throws a
  // fatal "Invariant Violation: `new NativeEventEmitter()` requires a non-null argument" on iOS (Erase all data crashed
  // the app here). A plain require reads only `Platform`, the same pattern capture.ts uses.
  async isNative() { return (require('react-native') as typeof import('react-native')).Platform.OS !== 'web'; },
  async readSecret() { return (await import('expo-secure-store')).getItemAsync(SECRET_NAME); },
  async writeSecret(value) {
    const secure = await import('expo-secure-store');
    await secure.setItemAsync(SECRET_NAME, value, {
      keychainAccessible: secure.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  },
  async removeSecret() { await (await import('expo-secure-store')).deleteItemAsync(SECRET_NAME); },
  async randomBytes() { return (await import('expo-crypto')).getRandomValues(new Uint8Array(32)); },
};
interface PrivateFormatMatch {
  kind: 'prefill';
  fields: LearnedFields;
  /**
   * Ephemeral in capture: only a learned auto-added row keeps it, on this
   * device, so an undo or correction can un-learn the format. Backups drop it.
   */
  templateId: string;
  /** The person taught this format from a received message (status 'taught'), or balances proved it ('induced'). Never true for shared shapes. */
  autoAdd: boolean;
  /** Balances, not the person, proved its amount (status 'induced'); see template-induction.ts. */
  induced: boolean;
  /** Another phone's balances or teach once proved this amount slot (a library pattern): arithmetic grounding, taught-format vetoes. */
  arithmetic?: boolean;
  /** A little-proven library pattern: the row is added marked "Checking" (best-effort-autopost ADD_FIRST_CHECK_AFTER). */
  checking?: boolean;
}
export interface PrivateAlertFormatSessionOptions extends PrivateAlertMatchOptions {
  enabled?: boolean;
  cancelled?: () => boolean;
  historyRepair?: boolean;
}
interface PrivateAlertFormatSource {
  source: string;
  sender: string | null | undefined;
  observedAt: number;
}
export interface LayoutMessage {
  /** The text; the title of a notice stands in its first line. */
  source: string;
  author: LayoutAuthor;
  /** Asked for only when there is something to compare or to keep. */
  view: () => LayoutView | null;
}
const inTwoAlphabets = (name: string): boolean => /\p{Script=Latin}/u.test(name) && /[^\P{L}\p{Script=Latin}]/u.test(name);
const issuedMatches = new WeakMap<object, (source: string, sender: string | null | undefined, observedAt: number) => boolean>();
const matchSignature = (key: Uint8Array, source: string, sender: string | null | undefined, observedAt: number) =>
  bytesToHex(hmac(sha256, key, utf8ToBytes(JSON.stringify(['wafra-private-format-match-v1', source, sender ?? null, observedAt]))));
/** Process-local capability: a copied, changed, or retired match is untrusted. */
export function isTrustedPrivateAlertFormatMatch(value: unknown, source: string, sender: string | null | undefined, observedAt: number): value is PrivateFormatMatch {
  if (!value || typeof value !== 'object') return false;
  try { return issuedMatches.get(value)?.(source, sender, observedAt) === true; }
  catch { return false; }
}
const decodeSecret = (value: string): Uint8Array | null => /^[a-f0-9]{64}$/.test(value)
  ? Uint8Array.from(value.match(/../g)!, (pair) => Number.parseInt(pair, 16)) : null;
const encodeSecret = (value: Uint8Array): string => Array.from(value, byte => byte.toString(16).padStart(2, '0')).join('');
/** Native scheduling controls are never part of the core's closed parse schema. */
const coreMatchOptions = (value: PrivateAlertMatchOptions, observedAt?: number): PrivateAlertMatchOptions => ({
  ...(value.country !== undefined ? { country: value.country } : {}),
  ...(value.dateOrder !== undefined ? { dateOrder: value.dateOrder } : {}),
  ...(value.routedMarket !== undefined ? { routedMarket: value.routedMarket } : {}),
  ...(value.launchRoute !== undefined ? { launchRoute: value.launchRoute } : {}),
  ...(value.postThreshold !== undefined ? { postThreshold: value.postThreshold } : {}),
  ...(observedAt !== undefined ? { now: observedAt } : value.now !== undefined ? { now: value.now } : {}),
});
const unambiguousSourceDate = (source: string, sender: string | null | undefined, expected: string | undefined) => {
  if (!expected) return true;
  const field = inspectUniversalBankEvent(source, { sender: sender ?? undefined }).transactionDate;
  return field.evidence === 'explicit' && field.value === expected;
};

/** Injectable secure boundary; construction and hydration perform no native IO. */
export function createPrivateAlertFormatRuntime(secrets: DeviceSecretAdapter = nativeSecrets) {
  let generation = 0;
  let ready = false;
  let formats: PrivateAlertFormatStore = emptyPrivateAlertFormatStore();
  let sharedMatcher: SharedMatcher | null = null;
  let libraryMatcher: LibraryMatcher | null = null;
  let cachedKey: Uint8Array | null = null;
  /** The layouts of the present store that this phone sealed, and the digests already made. */
  let layouts: ConfirmedLayoutFormat[] | null = null;
  let layoutDigests = new Map<string, string>();
  let keyQueue: Promise<unknown> = Promise.resolve();
  const serialized = <T,>(work: () => Promise<T>): Promise<T> => {
    const operation = keyQueue.then(work, work);
    keyQueue = operation.then(() => undefined, () => undefined);
    return operation;
  };
  const invalidate = () => {
    generation++;
    ready = false;
    formats = emptyPrivateAlertFormatStore();
    layouts = null;
    layoutDigests = new Map();
    cachedKey?.fill(0);
    cachedKey = null;
  };
  const activate = (value: unknown) => {
    // A new store view retires every pending match against the previous view.
    invalidate();
    formats = normalizePrivateAlertFormatStore(value);
    ready = true;
  };
  /** Public data, not secret: replaced wholesale; survives private invalidation. Null disables it. */
  const setSharedMatcher = (matcher: SharedMatcher | null) => { sharedMatcher = matcher; };
  /** Downloaded library patterns; replaced wholesale, null disables them. */
  const setLibraryMatcher = (matcher: LibraryMatcher | null) => { libraryMatcher = matcher; };
  const keyFor = async (create: boolean, run: number): Promise<Uint8Array | null> => {
    if (!ready || run !== generation) return null;
    if (cachedKey) return cachedKey;
    return serialized(async () => {
      if (!ready || run !== generation) return null;
      if (cachedKey) return cachedKey;
      if (!(await secrets.isNative()) || run !== generation) return null;
      const existing = await secrets.readSecret();
      if (!ready || run !== generation) return null;
      if (existing !== null) {
        const decoded = decodeSecret(existing);
        // Corrupt or restored keys must never silently become a new identity.
        if (!decoded) return null;
        cachedKey = decoded;
        return cachedKey;
      }
      if (!create) return null;
      const generated = await secrets.randomBytes();
      if (generated.length !== 32 || !ready || run !== generation) { generated.fill(0); return null; }
      await secrets.writeSecret(encodeSecret(generated));
      if (!ready || run !== generation) { generated.fill(0); return null; }
      cachedKey = generated;
      return cachedKey;
    });
  };
  const prepareFromInput = async (readInput: () => LearnInput | null, cancelled: () => boolean = () => false) => {
    const run = generation;
    try {
      if (cancelled()) return { ok: false as const, reason: 'cancelled' };
      const key = await keyFor(true, run);
      if (cancelled()) return { ok: false as const, reason: 'cancelled' };
      if (!key || run !== generation) return { ok: false as const, reason: 'device-key-unavailable' };
      const input = readInput();
      if (!input) return { ok: false as const, reason: 'cancelled' };
      const scoped = privateAlertSourceDateContext(input.source, input.sender, input.context);
      return createPrivateAlertFormat({ ...input,
        context: { ...input.context, country: scoped.country, dateOrder: scoped.dateOrder } }, key);
    } catch { return { ok: false as const, reason: 'device-key-unavailable' }; }
  };
  const prepare = (input: LearnInput) => prepareFromInput(() => input);
  /** One confirmation of a received message in Review: create and seal it as 'taught'. */
  const prepareTaught = async (input: LearnInput) => {
    const run = generation;
    const draft = await prepareFromInput(() => input);
    if (!draft.ok) return draft;
    try {
      const key = await keyFor(false, run);
      if (!key || run !== generation) return { ok: false as const, reason: 'device-key-unavailable' };
      return teachPrivateAlertFormat(draft.template, key, input.now);
    } catch { return { ok: false as const, reason: 'device-key-unavailable' }; }
  };
  /**
   * A template whose running balances proved its amount and direction
   * (template-induction.ts): create the format from that RECEIVED message,
   * grounded by arithmetic, and seal it as 'induced'. Never model output.
   */
  const prepareInduced = async (input: LearnInput, create = true) => {
    const run = generation;
    try {
      const key = await keyFor(create, run);
      if (!key || run !== generation) return { ok: false as const, reason: 'device-key-unavailable' };
      const scoped = privateAlertSourceDateContext(input.source, input.sender, input.context);
      const draft = createPrivateAlertFormat({ ...input, context: { ...input.context, country: scoped.country, dateOrder: scoped.dateOrder } },
        key, 'arithmetic');
      if (!draft.ok || run !== generation) return draft.ok ? { ok: false as const, reason: 'device-key-unavailable' } : draft;
      return inducePrivateAlertFormat(draft.template, key, input.now);
    } catch { return { ok: false as const, reason: 'device-key-unavailable' }; }
  };
  /**
   * The device-keyed digest template induction stores instead of words.
   * It stops working (throws) once this store view is retired, so a session
   * can never mix digests from two keys. `create` false in a headless wake.
   */
  const inductionDigest = async (create: boolean): Promise<((domain: string, value: string) => string) | null> => {
    const run = generation;
    try {
      const key = await keyFor(create, run);
      if (!key || run !== generation) return null;
      const cache = new Map<string, string>();
      return (domain: string, value: string) => {
        if (run !== generation || !ready) throw new Error('Template induction key retired');
        const name = `${domain}\u0000${value}`;
        let hex = cache.get(name);
        if (hex === undefined) {
          hex = bytesToHex(hmac(sha256, key, utf8ToBytes(`wafra-template-induction-v1\u0000${name}`)));
          if (cache.size < 4096) cache.set(name, hex);
        }
        return hex;
      };
    } catch { return null; }
  };
  /** The stored formats that read this message, with their readings (to supersede on a new confirmation). */
  const matchingIds = async (source: string, sender: string | null | undefined, observedAt: number,
    context: PrivateAlertMatchOptions = {}): Promise<{ id: string; fields: LearnedFields; status: PrivateAlertFormat['status'] }[]> => {
    const run = generation;
    if (!ready || formats.templates.length === 0) return [];
    try {
      const key = await keyFor(false, run);
      if (!key || run !== generation) return [];
      const scoped = privateAlertSourceDateContext(source, sender, context);
      return matchingPrivateAlertFormatIds(source, sender, formats, key, coreMatchOptions({ ...context, ...scoped }, observedAt));
    } catch { return []; }
  };
  const validateFromSample = async (template: PrivateAlertFormat,
    readSample: () => { source: string; sender: string | null } | null,
    options: PrivateAlertMatchOptions = {}, cancelled: () => boolean = () => false) => {
    const run = generation;
    try {
      if (cancelled()) return { ok: false as const, reason: 'cancelled' };
      const key = await keyFor(false, run);
      if (cancelled()) return { ok: false as const, reason: 'cancelled' };
      if (!key || run !== generation) return { ok: false as const, reason: 'device-key-unavailable' };
      const sample = readSample();
      if (!sample) return { ok: false as const, reason: 'cancelled' };
      const scoped = privateAlertSourceDateContext(sample.source, sample.sender, options);
      const result = validatePrivateAlertFormat(template, sample.source, sample.sender, key, coreMatchOptions({ ...options, ...scoped }));
      if (result.ok && scoped.issuerConflict && !unambiguousSourceDate(sample.source, sample.sender, result.fields.date)) {
        return { ok: false as const, reason: 'format-mismatch' };
      }
      return result;
    } catch { return { ok: false as const, reason: 'device-key-unavailable' }; }
  };
  const validate = (template: PrivateAlertFormat, source: string, sender: string | null | undefined, options: PrivateAlertMatchOptions = {}) =>
    validateFromSample(template, () => ({ source, sender: sender ?? null }), options);
  const canSave = async (template: PrivateAlertFormat): Promise<boolean> => {
    const run = generation;
    try {
      const key = await keyFor(false, run);
      return !!key && run === generation && authenticatePrivateAlertFormat(template, key) &&
        (template.status === 'validated' || template.status === 'taught' || template.status === 'induced');
    } catch { return false; }
  };
  const issue = (match: { fields: LearnedFields; templateId: string; autoAdd: boolean; induced?: boolean; arithmetic?: boolean; checking?: boolean }, key: Uint8Array, run: number,
    source: string, sender: string | null | undefined, observedAt: number): PrivateFormatMatch => {
    const issued: PrivateFormatMatch = Object.freeze({ kind: 'prefill' as const, fields: Object.freeze({ ...match.fields }),
      templateId: match.templateId, autoAdd: match.autoAdd === true, induced: match.induced === true,
      ...(match.arithmetic === true ? { arithmetic: true } : {}), ...(match.checking === true ? { checking: true } : {}) });
    const signature = matchSignature(key, source, sender, observedAt);
    issuedMatches.set(issued, (candidateSource, candidateSender, candidateTime) =>
      ready && run === generation && signature === matchSignature(key, candidateSource, candidateSender, candidateTime));
    return issued;
  };
  /** Read transient source only after secure IO, so a cancelled form can release it. */
  const readFromSource = async (readSource: () => PrivateAlertFormatSource | null,
    context: PrivateAlertMatchOptions = {}, cancelled: () => boolean = () => false): Promise<PrivateFormatMatch | null> => {
    const run = generation;
    if (cancelled() || !ready || (formats.templates.length === 0 && !sharedMatcher && !libraryMatcher) ||
      context.launchRoute || context.routedMarket === 'AE' || context.routedMarket === 'SA') return null;
    try {
      // The device key only exists for private formats; shared shapes need none.
      const key = formats.templates.length ? await keyFor(false, run) : null;
      if (cancelled() || !ready || run !== generation) return null;
      // The person's own formats could not be read: never let another phone's pattern stand in for them.
      if (formats.templates.length && !key && libraryMatcher) return null;
      const input = readSource();
      if (!input || cancelled() || run !== generation) return null;
      const { source, sender, observedAt } = input;
      const scoped = privateAlertSourceDateContext(source, sender, context);
      if (key) {
        const match = matchPrivateAlertFormat(source, sender, formats, key,
          coreMatchOptions({ ...context, ...scoped }, observedAt));
        if (match.kind === 'prefill') {
          if (scoped.issuerConflict && !unambiguousSourceDate(source, sender, match.fields.date)) return null;
          return issue(match, key, run, source, sender, observedAt);
        }
      }
      // Private formats declined: a library pattern other phones proved (same
      // sender only). It posts like a taught format, after every veto.
      if (libraryMatcher) {
        const proved = libraryMatcher(source, sender, { country: context.country });
        if (proved.kind === 'match') {
          if (scoped.issuerConflict && !unambiguousSourceDate(source, sender, proved.fields.date)) return null;
          return issue({ fields: proved.fields, templateId: `lb_${proved.id}`, autoAdd: proved.autoAdd, arithmetic: true, checking: proved.checking === true },
            SHARED_MATCH_KEY, run, source, sender, observedAt);
        }
      }
      // Private formats declined: community shapes that three unrelated people
      // taught identically. Prefill only; a 'post' verdict is deliberately
      // downgraded because a new source never posts without a person.
      if (!sharedMatcher) return null;
      const shared = sharedMatcher(source, sender, {
        now: observedAt, routedMarket: context.routedMarket, launchRoute: context.launchRoute,
        dateOrder: scoped.dateOrder ?? context.dateOrder ?? null,
      });
      if (shared.kind === 'none') return null;
      if (scoped.issuerConflict && !unambiguousSourceDate(source, sender, shared.fields.date)) return null;
      return issue({ fields: shared.fields, templateId: `sf_${shared.hash}`, autoAdd: false }, SHARED_MATCH_KEY, run, source, sender, observedAt);
    } catch { return null; }
  };
  const read = (source: string, sender: string | null | undefined, observedAt: number, context: PrivateAlertMatchOptions = {}) =>
    readFromSource(() => ({ source, sender, observedAt }), context);
  const session = (options: PrivateAlertFormatSessionOptions = {}) => {
    const run = generation;
    const isCurrent = () => options.enabled !== false && !options.historyRepair && !options.cancelled?.() && run === generation;
    const readSessionSource = async (readSource: () => PrivateAlertFormatSource | null, context: PrivateAlertMatchOptions = {}) => {
      if (!isCurrent()) return null;
      const result = await readFromSource(readSource, { ...options, ...context }, () => !isCurrent());
      return isCurrent() ? result : null;
    };
    return { isCurrent, readFromSource: readSessionSource,
      read: (source: string, sender: string | null | undefined, observedAt: number, context: PrivateAlertMatchOptions = {}) =>
        readSessionSource(() => ({ source, sender, observedAt }), context) };
  };
  /* ── layouts confirmed in Review (confirmed-layout.ts) ── */
  const layoutDigest = (key: Uint8Array): LayoutDigest => {
    const digest = layoutDigestOf(key);
    const kept = layoutDigests;
    return (domain, value) => {
      const name = `${domain}\u0000${value}`;
      let hex = kept.get(name);
      if (hex === undefined) { hex = digest(domain, value); if (kept.size < 8192) kept.set(name, hex); }
      return hex;
    };
  };
  const seen = (message: LayoutMessage): { view: LayoutView; pieces: LayoutPiece[] } | null => {
    if (typeof message.source !== 'string' || !message.source.trim() || message.source.length > 2400) return null;
    const view = message.view();
    const pieces = view?.open ? layoutPieces(message.source, view.money) : null;
    return view && pieces ? { view, pieces } : null;
  };
  /** What a question keeps so that its answer can teach the layout: digests, or null when the layout could not be told from others. */
  const draftLayout = async (message: LayoutMessage): Promise<LayoutDraft | null> => {
    const run = generation;
    try {
      const key = await keyFor(true, run);
      if (!key || run !== generation) return null;
      const author = layoutAuthorDigest(key, message.author);
      const read = author ? seen(message) : null;
      if (!author || !read) return null;
      const { view, pieces } = read;
      const unsigned = message.author.kind === 'unsigned';
      const currency = view.money.ledgerCurrency ?? null;
      const { cells, breaks, names } = layoutCells(message.source, pieces, layoutDigest(key), {
        name: view.name, ownTails: unsigned, tells: (start, end) => view.tells(start, end, 'name'),
        sums: { currency: currency ?? '', exponent: (currency ? currencyMinorUnits(currency) : null) ?? 2 },
      });
      return { v: 1, kind: message.author.kind, author, shape: cells.join(' '), breaks, names, read: view.read };
    } catch { return null; }
  };
  /** The confirmed layout this message has, or null. Costs nothing while no layout was ever confirmed. */
  const readLayout = async (message: LayoutMessage): Promise<ConfirmedLayoutMatch | null> => {
    const run = generation;
    if (!ready || !formats.templates.some(isConfirmedLayout)) return null;
    try {
      const key = await keyFor(false, run);
      if (!key || run !== generation) return null;
      layouts ??= formats.templates.filter(isConfirmedLayout).filter((layout) => authenticatePrivateAlertFormat(layout, key));
      const author = layoutAuthorDigest(key, message.author);
      const theirs = layouts.filter(({ senderDigest }) => senderDigest === author);
      const read = theirs.length ? seen(message) : null;
      if (!read) return null;
      const { view, pieces } = read;
      const cells = layoutCells(message.source, pieces, layoutDigest(key), { ownTails: message.author.kind === 'unsigned', tells: (start, end) => view.tells(start, end, 'gap') });
      const hits = theirs.flatMap((layout): ConfirmedLayoutMatch[] => {
        // The reader sees this one the other way round than the one that was confirmed: "in your account", not "in ANA's account".
        if (view.read !== null && view.read !== layout.read && view.read !== (layout.own ? 'own' : layout.direction)) return [];
        const items = readLayoutShape(layout.shape, true);
        const places = items && matchLayout(items, cells, layout.sums);
        if (!places) return [];
        const paid = layout.sums.map((sum) => pieces[places[sum][0]]);
        const sums = paid.map((piece) => layoutSum(piece, layout));
        const [money] = sums;
        if (!money || !sums.every((sum) => sum && sum.currency === money.currency && sum.minorUnits === money.minorUnits)) return [];
        const name = items!.indexOf('_');
        // A name that closes the message and goes on in another alphabet: perhaps the bank's word for what became of the payment.
        if (name >= 0 && items!.slice(name + 1).every((item) => item[0] === "'") && inTwoAlphabets(message.source.slice(pieces[places[name][0]].start, pieces[places[name][1] - 1].end))) return [];
        return [{ templateId: layout.id, money: { ...money, minorUnits: money.minorUnits.replace(/^-/, '') }, direction: layout.direction, own: layout.own,
          sum: { start: paid[0].start, end: paid[0].end }, name: name < 0 ? null : { start: pieces[places[name][0]].start, end: pieces[places[name][1] - 1].end } }];
      });
      const [first] = hits;
      if (!first || run !== generation) return null;
      // Two layouts that tell this message differently: only the person can say.
      return hits.every((hit) => hit.money.currency === first.money.currency && hit.money.minorUnits === first.money.minorUnits && hit.direction === first.direction && hit.own === first.own)
        ? hits.find(({ name }) => name) ?? first : null;
    } catch { return null; }
  };
  /** The store as it is once the person has answered a question that kept its layout, or null when that teaches nothing. */
  const confirmLayout = async (current: PrivateAlertFormatStore, draft: LayoutDraft, answer: LayoutAnswer, now: number): Promise<{ store: PrivateAlertFormatStore; layout: ConfirmedLayoutFormat } | null> => {
    const run = generation;
    try {
      const key = await keyFor(false, run);
      if (!key || run !== generation) return null;
      const layout = layoutFromAnswer(draft, answer, key, now);
      return layout && withConfirmedLayout(current, layout, draft, answer.money, key, now);
    } catch { return null; }
  };
  /** The payment a layout sees in a question that still waits in Review: one of the sums the question names, or null. */
  const answerWaiting = async <Money extends { currency: string; minorUnits: string; exponent: number }>(layout: ConfirmedLayoutFormat, draft: LayoutDraft, named: readonly Money[]): Promise<Money | null> => {
    const run = generation;
    try {
      const key = await keyFor(false, run);
      return key && run === generation && authenticatePrivateAlertFormat(layout, key) ? answerFromLayout(layout, draft, named, key) : null;
    } catch { return null; }
  };
  const eraseKey = async (): Promise<void> => {
    invalidate();
    await serialized(async () => {
      if (await secrets.isNative()) await secrets.removeSecret();
    });
  };
  return { activate, setSharedMatcher, setLibraryMatcher, invalidate, prepare, prepareTaught, prepareInduced, inductionDigest, matchingIds, prepareFromInput, validate, validateFromSample, canSave, read, readFromSource, session, draftLayout, readLayout, confirmLayout, answerWaiting, eraseKey };
}

const runtime = createPrivateAlertFormatRuntime();
export const activatePrivateAlertFormats = runtime.activate;
export const setSharedAlertFormatMatcher = runtime.setSharedMatcher;
export const setFormatLibraryMatcher = runtime.setLibraryMatcher;
export const invalidatePrivateAlertFormats = runtime.invalidate;
export const preparePrivateAlertFormat = runtime.prepare;
export const prepareTaughtPrivateAlertFormat = runtime.prepareTaught;
export const matchingPrivateAlertFormats = runtime.matchingIds;
export const prepareInducedPrivateAlertFormat = runtime.prepareInduced;
export const templateInductionDigest = runtime.inductionDigest;
export const validatePrivateAlertFormatSample = runtime.validate;
export const preparePrivateAlertFormatFromInput = runtime.prepareFromInput;
export const validatePrivateAlertFormatFromSample = runtime.validateFromSample;
export const canSavePrivateAlertFormat = runtime.canSave;
export const readPrivateAlertFormat = runtime.read;
export const createPrivateAlertFormatSession = runtime.session;
export const draftAlertLayout = runtime.draftLayout;
export const readConfirmedLayout = runtime.readLayout;
export const confirmAlertLayout = runtime.confirmLayout;
export const answerWaitingByLayout = runtime.answerWaiting;
export const erasePrivateAlertFormatKey = runtime.eraseKey;
