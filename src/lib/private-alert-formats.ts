import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { normalizeAlertText, type SourceSpan } from '@/lib/alert-draft';
import { isOwnerProfileClause, ownerProfilePrefixLength } from '@/lib/alert-source-ownership';
import { dateOrderForCountry } from '@/lib/country';
import { CURRENCY_SYMBOL_CANDIDATES, currencyMinorUnits, type CurrencyCode } from '@/lib/currency-metadata';
import {
  inspectLearnedSourceForPrivateMatching, learnFromConfirmation, matchLearnedFormat,
  normalizeLearnedSender, publicLearnedCurrencyCandidates,
  type LearnInput, type LearnedDateOrder, type LearnedFields, type LearnedTemplate,
  type MatchOptions, type TemplateToken,
} from '@/lib/learned-alert-formats';
import { extractUniversalMoney } from '@/lib/universal-money';
import { extractUniversalDates } from '@/lib/universal-dates';
import { inspectUniversalBankEvent } from '@/lib/universal-parser';
import {
  cellsOfSum, joinLayouts, layoutCells, layoutOf, layoutPieces, layoutWords, matchLayout, namedCells, readLayoutShape, sumKey,
  type LayoutDigest, type LayoutDraft, type LayoutSide,
} from '@/lib/confirmed-layout';

/** Private device format metadata. It never contains source text or extracted values. */
type PrivateAlertToken = Exclude<TemplateToken, { k: 'L' } | { k: 'NUM' } | { k: 'CARD' } | { k: 'ALNUM' }> |
  { k: 'L'; h: string } | { k: 'NUM' | 'CARD'; f: string; h?: string } | { k: 'ALNUM'; n: number; h?: string };
export interface PrivateAlertFormat {
  v: 1;
  id: string;
  senderDigest: string;
  sampleDigest: string;
  validatedSampleDigest: string | null;
  direction: 'debit' | 'credit';
  currency: string;
  exponent: number;
  /** Strictly allowlisted public spellings, never arbitrary source aliases. */
  aliases: Record<string, string>;
  dateOrder: LearnedDateOrder | null;
  tokens: PrivateAlertToken[];
  advisory: boolean;
  /**
   * draft: built from one example, not stored. validated: confirmed on a
   * second distinct message from the Teach screen; pre-fills Review only.
   * taught: the person confirmed a received message in Review; an exact match
   * may be auto-added, marked "Auto-added — check", until a correction or an
   * undo removes it.
   * induced: no one taught it; the phone's own running balances proved its
   * amount slot and direction (template-induction.ts). It auto-adds an exact
   * match received after it was made, with the same marker, and is removed
   * by the same correction or undo, or when a later balance contradicts it.
   */
  status: 'draft' | 'validated' | 'taught' | 'induced';
  createdAt: number;
  updatedAt: number;
  /** Authenticates every preceding field, including confirmation status. */
  sealDigest: string;
}
/**
 * A layout the person confirmed once in Review: "Paid ¤ at _ with card *" (confirmed-layout.ts). The next message of the same
 * sender with exactly this layout is added without a question, in whatever language it is written, with the "Auto-added —
 * check" mark. An undo or a correction of such a row removes the layout, like every other taught format.
 */
export interface ConfirmedLayoutFormat {
  v: 2;
  id: string;
  /** The digest of who writes such messages. */
  senderDigest: string;
  direction: 'debit' | 'credit';
  /** The currency the person confirmed; it decides what a plain "$" or a number without any currency means in this layout. */
  currency: string;
  exponent: number;
  /** Between the person's own accounts. */
  own: boolean;
  /** What the reader made of the confirmed message. A later one it sees the other way round is asked about again. */
  read: LayoutSide | null;
  /** The items of the layout, joined by spaces. */
  shape: string;
  /** The items that are the payment: more than one when the message prints it twice. */
  sums: number[];
  status: 'taught';
  createdAt: number;
  updatedAt: number;
  sealDigest: string;
}
export type StoredAlertFormat = PrivateAlertFormat | ConfirmedLayoutFormat;
export const isConfirmedLayout = (format: StoredAlertFormat): format is ConfirmedLayoutFormat => format.v === 2;
export interface PrivateAlertFormatStore { version: 1; templates: StoredAlertFormat[] }
export interface PrivateAlertMatchOptions extends MatchOptions {
  country?: string | null;
  dateOrder?: LearnedDateOrder | null;
}
type PrivateAlertFormatMatch = { kind: 'none' } |
  { kind: 'prefill'; fields: LearnedFields; templateId: string; autoAdd: boolean; induced: boolean };
/**
 * How a format's amount was grounded. 'principal': the person picked it and
 * the money reader agrees it is the message's one principal figure.
 * 'arithmetic': running balances proved which figure is the amount
 * (template-induction.ts), so a second figure the reader cannot place (a
 * balance in an unsupported language) does not refuse it.
 */
type PrivateAlertGrounding = 'principal' | 'arithmetic';
const groundingOf = (template: Pick<PrivateAlertFormat, 'status'>): PrivateAlertGrounding =>
  template.status === 'induced' ? 'arithmetic' : 'principal';
/*
 * An induced format is made "as of" the newest message that proved it (a
 * message clock, not the phone's): only a strictly later message is
 * automatic. Past messages, that one included, are offered in Review.
 */
type PrivateAlertLearnResult = { ok: true; template: PrivateAlertFormat } | { ok: false; reason: string };
type PrivateAlertValidationResult = { ok: true; template: PrivateAlertFormat; fields: LearnedFields } | { ok: false; reason: string };
/** Five banks and wallets with a dozen kinds of message each, in two wordings. */
export const PRIVATE_ALERT_FORMAT_MAX_TEMPLATES = 120;
const MAX_TOKENS = 160;
const DIGEST = /^[a-f0-9]{64}$/;
const MAX_EPOCH = 8_640_000_000_000_000;
const LAYOUT_KEYS = ['v', 'id', 'senderDigest', 'direction', 'currency', 'exponent', 'own', 'read', 'shape', 'sums', 'status', 'createdAt', 'updatedAt', 'sealDigest'];
const TEMPLATE_KEYS = ['v', 'id', 'senderDigest', 'sampleDigest', 'validatedSampleDigest', 'direction', 'currency', 'exponent', 'aliases', 'dateOrder', 'tokens', 'advisory', 'status', 'createdAt', 'updatedAt', 'sealDigest'];
const none = (): PrivateAlertFormatMatch => ({ kind: 'none' });
const refuse = (reason: string): { ok: false; reason: string } => ({ ok: false, reason });
const validKey = (key: unknown): key is Uint8Array => key instanceof Uint8Array && key.byteLength === 32;
const digest = (key: Uint8Array, domain: string, value: string): string =>
  bytesToHex(hmac(sha256, key, utf8ToBytes(`wafra-private-alert-v1\0${domain}\0${value}`)));
const foldedBody = (source: string): string => normalizeAlertText(source).trim().toLowerCase().replace(/\s+/gu, ' ');
const sourceDigest = (key: Uint8Array, source: string): string => digest(key, 'sample', foldedBody(source));
const epoch = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_EPOCH;
const iso = (value: unknown): value is string => typeof value === 'string' && /^[A-Z]{3}$/.test(value) && currencyMinorUnits(value) !== null;
// The legacy normalizer caps at64; never let a longer source identifier
// silently alias another sender through that truncation.
function privateSender(sender: string | null | undefined): string | null | undefined {
  if (sender == null) return null;
  if (typeof sender !== 'string' || sender.length > 128) return undefined;
  let normalized = sender.normalize('NFKC').trim().toUpperCase().replace(/\s+/gu, ' ');
  const dlt = normalized.match(/^[A-Z]{2}-([A-Z0-9]{4,})(?:-[A-Z])?$/u);
  if (dlt) normalized = dlt[1];
  return normalized.length > 64 ? undefined : normalizeLearnedSender(normalized);
}

/** Descriptor validation avoids evaluating untrusted getters while restoring. */
function ownRecord(value: unknown, allowed?: readonly string[], required: readonly string[] = []): Record<string, unknown> | null {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return null;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const keys = Reflect.ownKeys(descriptors);
    if (keys.length > 32 || keys.some((key) => typeof key !== 'string' || (allowed && !allowed.includes(key)))) return null;
    if (required.some((key) => !Object.hasOwn(descriptors, key))) return null;
    const out: Record<string, unknown> = {};
    for (const key of keys as string[]) {
      const descriptor = descriptors[key];
      if (!descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) return null;
      Object.defineProperty(out, key, { value: descriptor.value, enumerable: true });
    }
    return out;
  } catch { return null; }
}

function ownArray(value: unknown, max: number): unknown[] | null {
  try {
    if (!Array.isArray(value) || value.length > max || Object.getPrototypeOf(value) !== Array.prototype) return null;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (Reflect.ownKeys(descriptors).length !== value.length + 1) return null;
    const out: unknown[] = [];
    for (let i = 0; i < value.length; i++) {
      const descriptor = descriptors[String(i)];
      if (!descriptor || !descriptor.enumerable || !Object.hasOwn(descriptor, 'value')) return null;
      out.push(descriptor.value);
    }
    return out;
  } catch { return null; }
}

function readAliases(value: unknown): Record<string, string> | null {
  const record = ownRecord(value);
  if (!record || Object.keys(record).length > 8) return null;
  const aliases: Record<string, string> = {};
  for (const [spelling, currency] of Object.entries(record)) {
    if (!spelling || spelling.length > 8 || !iso(currency) || !publicLearnedCurrencyCandidates(spelling).includes(currency)) return null;
    Object.defineProperty(aliases, spelling, { value: currency, enumerable: true, writable: true, configurable: true });
  }
  return aliases;
}

function readToken(value: unknown): PrivateAlertToken | null {
  const row = ownRecord(value);
  if (!row) return null;
  const exact = (keys: readonly string[]): boolean => Object.keys(row).length === keys.length && keys.every((k) => Object.hasOwn(row, k));
  if (row.k === 'L') return exact(['k', 'h']) && typeof row.h === 'string' && DIGEST.test(row.h) ? { k: 'L', h: row.h } : null;
  if (row.k === 'AMT' || row.k === 'MER') return exact(['k']) ? { k: row.k } : null;
  if (row.k === 'BAL') return exact(['k', 'iso']) && iso(row.iso) ? { k: 'BAL', iso: row.iso } : null;
  const optionalDigest = row.h === undefined || (typeof row.h === 'string' && DIGEST.test(row.h));
  if (row.k === 'ALNUM') return exact(row.h === undefined ? ['k', 'n'] : ['k', 'n', 'h']) && optionalDigest && Number.isInteger(row.n) && (row.n as number) > 0 && (row.n as number) <= 64 ? { k: 'ALNUM', n: row.n as number, ...(row.h === undefined ? {} : { h: row.h as string }) } : null;
  const numeric = row.k === 'NUM' || row.k === 'CARD';
  if (!exact(numeric && row.h !== undefined ? ['k', 'f', 'h'] : ['k', 'f']) || !optionalDigest || typeof row.f !== 'string' || row.f.length > 32) return null;
  if (row.k === 'DATE' || row.k === 'DATEX') return /^(?:n[9Yy/.-]{3,20}|w[DM9Yy\s.,-]{3,28})$/u.test(row.f) ? { k: row.k, f: row.f } : null;
  if (row.k === 'TIME') return /^[9:A.]{3,24}$/u.test(row.f) ? { k: 'TIME', f: row.f } : null;
  if (row.k === 'CARD') return /^[x*•]*#{2,6}$/u.test(row.f) ? { k: 'CARD', f: row.f, ...(row.h === undefined ? {} : { h: row.h as string }) } : null;
  if (row.k === 'NUM') return /^[x9.,/:\-'#*•]{1,32}$/u.test(row.f) ? { k: 'NUM', f: row.f, ...(row.h === undefined ? {} : { h: row.h as string }) } : null;
  return null;
}

function readLayout(value: unknown): ConfirmedLayoutFormat | null {
  const row = ownRecord(value, LAYOUT_KEYS, LAYOUT_KEYS);
  if (!row || row.v !== 2 || typeof row.id !== 'string' || !/^pf_[a-f0-9]{64}$/u.test(row.id)) return null;
  if ([row.senderDigest, row.sealDigest].some((value) => typeof value !== 'string' || !DIGEST.test(value))) return null;
  if ((row.direction !== 'debit' && row.direction !== 'credit') || typeof row.own !== 'boolean' || row.status !== 'taught') return null;
  if (row.read !== null && row.read !== 'debit' && row.read !== 'credit' && row.read !== 'own') return null;
  if (!iso(row.currency) || row.exponent !== currencyMinorUnits(row.currency)) return null;
  if (!epoch(row.createdAt) || !epoch(row.updatedAt) || row.updatedAt < row.createdAt) return null;
  const items = readLayoutShape(row.shape, true);
  const sums = ownArray(row.sums, 8);
  if (!items || !sums?.length || !sums.every((sum, i) => Number.isInteger(sum) && (sum as number) > (i ? sums[i - 1] as number : -1) && /^[#¤]$/u.test(items[sum as number] ?? ''))) return null;
  return { v: 2, id: row.id, senderDigest: row.senderDigest as string, direction: row.direction, currency: row.currency, exponent: row.exponent as number,
    own: row.own, read: row.read as LayoutSide | null, shape: row.shape as string, sums: sums as number[], status: 'taught', createdAt: row.createdAt, updatedAt: row.updatedAt,
    sealDigest: row.sealDigest as string };
}

const readStored = (value: unknown): StoredAlertFormat | null => readTemplate(value) ?? readLayout(value);

function readTemplate(value: unknown): PrivateAlertFormat | null {
  const row = ownRecord(value, TEMPLATE_KEYS, TEMPLATE_KEYS);
  if (!row || row.v !== 1 || typeof row.id !== 'string' || !/^pf_[a-f0-9]{64}$/u.test(row.id)) return null;
  if ([row.senderDigest, row.sampleDigest, row.sealDigest].some((value) => typeof value !== 'string' || !DIGEST.test(value))) return null;
  if (row.direction !== 'debit' && row.direction !== 'credit') return null;
  if (!iso(row.currency) || row.exponent !== currencyMinorUnits(row.currency)) return null;
  if (row.dateOrder !== null && row.dateOrder !== 'DMY' && row.dateOrder !== 'MDY' && row.dateOrder !== 'YMD') return null;
  if (typeof row.advisory !== 'boolean' || (row.status !== 'draft' && row.status !== 'validated' && row.status !== 'taught' && row.status !== 'induced')) return null;
  if (!epoch(row.createdAt) || !epoch(row.updatedAt) || row.updatedAt < row.createdAt) return null;
  if (row.status !== 'validated' ? row.validatedSampleDigest !== null :
    typeof row.validatedSampleDigest !== 'string' || !DIGEST.test(row.validatedSampleDigest) || row.validatedSampleDigest === row.sampleDigest) return null;
  const aliases = readAliases(row.aliases);
  const rawTokens = ownArray(row.tokens, MAX_TOKENS);
  if (!aliases || !rawTokens?.length) return null;
  const tokens: PrivateAlertToken[] = [];
  for (const raw of rawTokens) { const token = readToken(raw); if (!token) return null; tokens.push(token); }
  const count = (kind: PrivateAlertToken['k']): number => tokens.filter((token) => token.k === kind).length;
  if (count('AMT') !== 1 || count('MER') > 1 || count('DATE') > 1 || count('L') < 2) return null;
  return { v: 1, id: row.id, senderDigest: row.senderDigest as string, sampleDigest: row.sampleDigest as string,
    validatedSampleDigest: row.validatedSampleDigest as string | null, direction: row.direction,
    currency: row.currency, exponent: row.exponent as number, aliases, dateOrder: row.dateOrder as LearnedDateOrder | null,
    tokens, advisory: row.advisory, status: row.status, createdAt: row.createdAt, updatedAt: row.updatedAt,
    sealDigest: row.sealDigest as string };
}

const capsulePayload = (template: PrivateAlertFormat): string => JSON.stringify([
  template.v, template.id, template.senderDigest, template.sampleDigest, template.validatedSampleDigest,
  template.direction, template.currency, template.exponent, Object.entries(template.aliases).sort(),
  template.dateOrder, template.tokens, template.advisory, template.status, template.createdAt, template.updatedAt,
]);
const shapePayload = (template: PrivateAlertFormat): string => JSON.stringify([
  template.senderDigest, template.direction, template.currency, template.exponent,
  Object.entries(template.aliases).sort(), template.dateOrder, template.tokens, template.advisory,
]);
function signed(template: PrivateAlertFormat, key: Uint8Array): PrivateAlertFormat {
  return { ...template, sealDigest: digest(key, 'seal', capsulePayload(template)) };
}
type LayoutContent = Pick<ConfirmedLayoutFormat, 'senderDigest' | 'direction' | 'currency' | 'exponent' | 'own' | 'read' | 'shape' | 'sums'>;
const layoutPayload = (layout: LayoutContent): string => JSON.stringify([
  layout.senderDigest, layout.direction, layout.currency, layout.exponent, layout.own, layout.read, layout.shape, layout.sums]);
const layoutSeal = (layout: Omit<ConfirmedLayoutFormat, 'sealDigest'>, key: Uint8Array): string =>
  digest(key, 'layout-seal', JSON.stringify([layout.id, layoutPayload(layout), layout.status, layout.createdAt, layout.updatedAt]));
const signedLayout = (content: LayoutContent, key: Uint8Array, createdAt: number, updatedAt: number): ConfirmedLayoutFormat => {
  const { senderDigest, direction, currency, exponent, own, read, shape, sums } = content;
  const layout = { v: 2 as const, id: `pf_${digest(key, 'layout', layoutPayload(content))}`, senderDigest, direction, currency, exponent, own, read, shape, sums,
    status: 'taught' as const, createdAt, updatedAt };
  return { ...layout, sealDigest: layoutSeal(layout, key) };
};

export function authenticatePrivateAlertFormat(value: unknown, key: Uint8Array): boolean {
  try {
    if (!validKey(key)) return false;
    const layout = readLayout(value);
    if (layout) return layout.id === `pf_${digest(key, 'layout', layoutPayload(layout))}` && layout.sealDigest === layoutSeal(layout, key);
    const template = readTemplate(value);
    return !!template && template.id === `pf_${digest(key, 'shape', shapePayload(template))}` &&
      template.sealDigest === digest(key, 'seal', capsulePayload(template));
  } catch { return false; }
}

export const emptyPrivateAlertFormatStore = (): PrivateAlertFormatStore => ({ version: 1, templates: [] });
/** Schema filtering only; callers must authenticate templates with the device key before use. */
export function normalizePrivateAlertFormatStore(value: unknown): PrivateAlertFormatStore {
  const row = ownRecord(value, ['version', 'templates'], ['version', 'templates']);
  const entries = row?.version === 1 ? ownArray(row.templates, PRIVATE_ALERT_FORMAT_MAX_TEMPLATES * 5) : null;
  if (!entries) return emptyPrivateAlertFormatStore();
  const seen = new Set<string>();
  const templates: StoredAlertFormat[] = [];
  for (const entry of entries) {
    const template = readStored(entry);
    if (!template || seen.has(template.id)) continue;
    seen.add(template.id); templates.push(template);
  }
  return { version: 1, templates: templates.sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id)).slice(0, PRIVATE_ALERT_FORMAT_MAX_TEMPLATES) };
}
export function isValidPrivateAlertFormatStore(value: unknown): value is PrivateAlertFormatStore {
  const row = ownRecord(value, ['version', 'templates'], ['version', 'templates']);
  const entries = row?.version === 1 ? ownArray(row.templates, PRIVATE_ALERT_FORMAT_MAX_TEMPLATES) : null;
  if (!entries) return false;
  const seen = new Set<string>();
  for (const entry of entries) { const template = readStored(entry); if (!template || seen.has(template.id)) return false; seen.add(template.id); }
  return true;
}
export function removePrivateAlertFormat(store: PrivateAlertFormatStore, id: string): PrivateAlertFormatStore {
  const safe = normalizePrivateAlertFormatStore(store);
  return { version: 1, templates: safe.templates.filter((template) => template.id !== id) };
}

function localDay(now: number): string {
  const date = new Date(now);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function sourceSnapshot(source: string, template: Pick<PrivateAlertFormat, 'currency' | 'aliases' | 'dateOrder'>, now: number) {
  const snapshot = inspectLearnedSourceForPrivateMatching(source, template.currency, template.aliases, template.dateOrder);
  return snapshot && !snapshot.dates.some((date) => date === null || date > localDay(now)) ? snapshot : null;
}

function readOptions(value: unknown): PrivateAlertMatchOptions | null {
  const row = ownRecord(value, ['now', 'postThreshold', 'routedMarket', 'launchRoute', 'country', 'dateOrder']);
  if (!row || !epoch(row.now)) return null;
  for (const field of ['routedMarket', 'country']) if (row[field] != null && (typeof row[field] !== 'string' || !/^[A-Za-z]{2}$/u.test(row[field]))) return null;
  if (row.launchRoute !== undefined && typeof row.launchRoute !== 'boolean') return null;
  if (row.dateOrder != null && !['DMY', 'MDY', 'YMD'].includes(row.dateOrder as string)) return null;
  return { now: row.now, country: row.country as string | undefined, dateOrder: row.dateOrder as LearnedDateOrder | undefined,
    routedMarket: row.routedMarket as string | undefined, launchRoute: row.launchRoute as boolean | undefined };
}

function matchOne(source: string, sender: string | null | undefined, template: PrivateAlertFormat, key: Uint8Array, options: PrivateAlertMatchOptions,
  grounding: PrivateAlertGrounding = groundingOf(template)): LearnedFields | null {
  if (!authenticatePrivateAlertFormat(template, key)) return null;
  const normalizedSender = privateSender(sender);
  if (normalizedSender === undefined) return null;
  if (digest(key, 'sender', normalizedSender ?? '<senderless>') !== template.senderDigest) return null;
  const requestedOrder = options.dateOrder ?? dateOrderForCountry(options.country ?? null);
  if (template.dateOrder && requestedOrder && template.dateOrder !== requestedOrder) return null;
  const snapshot = sourceSnapshot(source, template, options.now!);
  if (!snapshot) return null;
  const literals = new Map<string, string>();
  for (const literal of snapshot.literals) {
    const h = digest(key, 'literal', literal);
    if (literals.has(h) && literals.get(h) !== literal) return null;
    literals.set(h, literal);
  }
  const tokens: TemplateToken[] = [];
  for (const token of template.tokens) {
    if (token.k === 'L') { const literal = literals.get(token.h); if (literal === undefined) return null; tokens.push({ k: 'L', v: literal }); }
    else if (token.k === 'NUM' || token.k === 'CARD') tokens.push({ k: token.k, f: token.f });
    else if (token.k === 'ALNUM') tokens.push({ k: 'ALNUM', n: token.n });
    else tokens.push({ ...token });
  }
  // Plaintext anchors are reconstructed only from this new source, used by
  // the existing strict whole-message matcher, and never enter a stored object.
  const ephemeral: LearnedTemplate = { v: 1, id: template.id, key: 'ephemeral-private-format', sender: normalizedSender,
    direction: template.direction, currency: template.currency, exponent: template.exponent, aliases: template.aliases,
    dateOrder: template.dateOrder, tokens, advisory: template.advisory, confirmations: 1, blocked: false,
    createdAt: template.createdAt, updatedAt: template.updatedAt };
  const hit = matchLearnedFormat(source, sender, { version: 1, templates: [ephemeral] }, { ...options, postThreshold: 1001 }, (index, literal) => {
    const token = template.tokens[index];
    return (token.k !== 'NUM' && token.k !== 'CARD' && token.k !== 'ALNUM') || token.h === undefined || token.h === digest(key, 'fixed-number', literal.toLowerCase());
  });
  if (hit.kind === 'none') return null;
  if (hit.fields.merchant && !source.includes(hit.fields.merchant)) return null;
  const confirmation: LearnInput = { source, sender, now: options.now!, confirmed: hit.fields,
    context: { country: options.country, dateOrder: template.dateOrder } };
  if (!(grounding === 'arithmetic' ? amountGroundedOnce(confirmation) : principalGrounded(confirmation)) ||
    !confirmedSourceFieldsGrounded(confirmation)) return null;
  return { ...hit.fields };
}

export function matchPrivateAlertFormat(source: string, sender: string | null | undefined, store: PrivateAlertFormatStore, key: Uint8Array, options: PrivateAlertMatchOptions = {}, includeDraftId?: string): PrivateAlertFormatMatch {
  try {
    if (!validKey(key) || typeof source !== 'string' || !source.trim() || source.length > 1000 || (sender != null && (typeof sender !== 'string' || sender.length > 128))) return none();
    const safeOptions = readOptions(options);
    if (!safeOptions) return none();
    const hits: { templateId: string; fields: LearnedFields; autoAdd: boolean; induced: boolean }[] = [];
    for (const template of normalizePrivateAlertFormatStore(store).templates) {
      if (isConfirmedLayout(template) || (template.status === 'draft' && template.id !== includeDraftId)) continue;
      const fields = matchOne(source, sender, template, key, safeOptions);
      if (fields) hits.push({ templateId: template.id, fields, autoAdd: template.status === 'taught' ||
        (template.status === 'induced' && safeOptions.now! > template.createdAt), induced: template.status === 'induced' });
    }
    // Multiple independently taught layouts are not an authority to choose,
    // unless they all read the same money the same way (a taught format and
    // the balance-proven one of the same message): then the person's wins.
    if (hits.length === 0) return none();
    if (hits.length === 1) return { kind: 'prefill', ...hits[0] };
    const [first] = hits;
    const agree = hits.every((hit) => hit.fields.amountMinor === first.fields.amountMinor && hit.fields.currency === first.fields.currency &&
      hit.fields.exponent === first.fields.exponent && hit.fields.direction === first.fields.direction);
    if (!agree || hits.length > 3) return none();
    const chosen = hits.find((hit) => hit.autoAdd && !hit.induced) ?? hits.find((hit) => hit.autoAdd) ?? hits.find((hit) => !hit.induced) ?? first;
    // An agreeing induced format's balance proofs still say which figure
    // is the amount (and make the posting fail closed like an induced one).
    return { kind: 'prefill', ...chosen, induced: hits.some((hit) => hit.induced) };
  } catch { return none(); }
}

/**
 * Every stored format that reads this message, whatever it reads. A new
 * confirmation of the same message supersedes them all: either it agrees
 * (the reading is re-taught) or it corrects them (they are un-learned).
 */
export function matchingPrivateAlertFormatIds(source: string, sender: string | null | undefined, store: PrivateAlertFormatStore, key: Uint8Array, options: PrivateAlertMatchOptions = {}): { id: string; fields: LearnedFields; status: PrivateAlertFormat['status'] }[] {
  try {
    if (!validKey(key) || typeof source !== 'string' || !source.trim() || source.length > 1000 || (sender != null && (typeof sender !== 'string' || sender.length > 128))) return [];
    const safeOptions = readOptions(options);
    if (!safeOptions) return [];
    const out: { id: string; fields: LearnedFields; status: PrivateAlertFormat['status'] }[] = [];
    for (const template of normalizePrivateAlertFormatStore(store).templates) {
      if (isConfirmedLayout(template) || template.status === 'draft') continue;
      const fields = matchOne(source, sender, template, key, safeOptions);
      if (fields) out.push({ id: template.id, fields, status: template.status });
    }
    return out;
  } catch { return []; }
}

/** Sanitize the human confirmation before invoking the legacy pure inducer. */
function readLearnInput(value: unknown): LearnInput | null {
  const row = ownRecord(value, ['source', 'sender', 'confirmed', 'context', 'now'], ['source', 'confirmed', 'now']);
  if (!row || typeof row.source !== 'string' || !row.source.trim() || row.source.length > 1000 || !epoch(row.now)) return null;
  if (privateSender(row.sender as string | null | undefined) === undefined) return null;
  const confirmed = ownRecord(row.confirmed, ['amountMinor', 'currency', 'exponent', 'direction', 'merchant', 'date'], ['amountMinor', 'currency', 'exponent', 'direction']);
  const context = row.context === undefined ? {} : ownRecord(row.context, ['country', 'dateOrder', 'currencyAliases', 'routedMarket', 'launchRoute']);
  if (!confirmed || !context || !iso(confirmed.currency) || confirmed.exponent !== currencyMinorUnits(confirmed.currency) || !['debit', 'credit'].includes(confirmed.direction as string)) return null;
  if (!['string', 'number'].includes(typeof confirmed.amountMinor) || !/^[1-9]\d{0,15}$/u.test(String(confirmed.amountMinor)) || !Number.isSafeInteger(Number(confirmed.amountMinor))) return null;
  if (confirmed.merchant != null && (typeof confirmed.merchant !== 'string' || confirmed.merchant.length > 96)) return null;
  if (confirmed.date != null && (typeof confirmed.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(confirmed.date))) return null;
  for (const field of ['routedMarket', 'country']) if (context[field] != null && (typeof context[field] !== 'string' || !/^[A-Za-z]{2}$/u.test(context[field]))) return null;
  if (context.launchRoute !== undefined && typeof context.launchRoute !== 'boolean') return null;
  if (context.dateOrder != null && !['DMY', 'MDY', 'YMD'].includes(context.dateOrder as string)) return null;
  const currencyAliases: Record<string, CurrencyCode[]> = {};
  if (context.currencyAliases !== undefined) {
    const aliases = ownRecord(context.currencyAliases);
    if (!aliases || Object.keys(aliases).length > 8) return null;
    for (const [spelling, rawCodes] of Object.entries(aliases)) {
      const codes = ownArray(rawCodes, 10);
      const publicCodes = publicLearnedCurrencyCandidates(spelling);
      if (!codes?.length || spelling.length > 8 || publicCodes.length !== 1 || codes.length !== 1 || codes[0] !== publicCodes[0]) return null;
      currencyAliases[spelling] = [codes[0] as CurrencyCode];
    }
  }
  return { source: row.source, sender: row.sender as string | null | undefined, now: row.now,
    confirmed: confirmed as unknown as LearnInput['confirmed'], context: { ...context, currencyAliases } as LearnInput['context'] };
}

function principalGrounded(input: LearnInput): boolean {
  const merchant = input.confirmed.merchant?.trim();
  const at = merchant ? input.source.indexOf(merchant) : -1;
  const exclusions = merchant && at >= 0 && input.source.indexOf(merchant, at + 1) < 0 ? [{ start: at, end: at + merchant.length }] : [];
  const money = extractUniversalMoney(input.source, { currencyAliases: input.context?.currencyAliases }, exclusions);
  const desired = money.observations.filter((row) => row.field.evidence === 'explicit' && row.field.value?.currency === input.confirmed.currency && row.field.value.exponent === input.confirmed.exponent && row.field.value.minorUnits === String(input.confirmed.amountMinor));
  if (desired.length !== 1 || !['transaction', 'unknown', 'fee'].includes(desired[0].role) || desired[0].field.issues.includes('aggregate-money-field')) return false;
  if (desired[0].role === 'transaction') return money.observations.filter((row) =>
    ['transaction', 'unknown'].includes(row.role) && !row.field.issues.includes('aggregate-money-field')).length === 1;
  if (money.observations.filter((row) => ['transaction', 'unknown', 'fee'].includes(row.role)).length !== 1) return false;
  if (desired[0].role === 'unknown') return true;
  const event = inspectUniversalBankEvent(input.source, { sender: input.sender ?? undefined, currencyAliases: input.context?.currencyAliases });
  return event.family === 'fee' && event.status === 'posted';
}

/**
 * Arithmetic grounding: the confirmed figure is one explicit money reading
 * of this message, exactly once, not an aggregate. Which figure is the
 * amount was proven by the balance chain, not by the money reader's roles.
 */
function amountGroundedOnce(input: LearnInput): boolean {
  const merchant = input.confirmed.merchant?.trim();
  const at = merchant ? input.source.indexOf(merchant) : -1;
  const exclusions = merchant && at >= 0 && input.source.indexOf(merchant, at + 1) < 0 ? [{ start: at, end: at + merchant.length }] : [];
  // A shared symbol ($, Rs) is read as the confirmed currency, as the format will read it.
  const shared = Object.fromEntries(Object.entries(CURRENCY_SYMBOL_CANDIDATES)
    .filter(([, codes]) => codes.length > 1 && codes.includes(input.confirmed.currency as CurrencyCode))
    .map(([symbol]) => [symbol, [input.confirmed.currency as CurrencyCode]]));
  const money = extractUniversalMoney(input.source, { currencyAliases: { ...shared, ...input.context?.currencyAliases } }, exclusions);
  const desired = money.observations.filter((row) => row.field.evidence === 'explicit' && row.field.value?.currency === input.confirmed.currency &&
    row.field.value.exponent === input.confirmed.exponent && row.field.value.minorUnits === String(input.confirmed.amountMinor));
  return desired.length === 1 && !desired[0].field.issues.includes('aggregate-money-field') &&
    !['statement-total', 'minimum-due', 'credit-limit'].includes(desired[0].role);
}

const NUMBER_LABEL = /(?:\b(?:cards?(?:\s+(?:ending|number))?|accounts?(?:\s+(?:ending|number))?|acct|ref(?:erence)?(?:\s+(?:number|no|id))?|transaction\s+(?:id|ref)|tel(?:ephone)?|phone)(?:\s+no\.?)?|بطاقة|البطاقة|حساب|الحساب|رقم\s+(?:الحساب|المرجع|العملية)|المرجع)\s*[:#=-]?\s*[*•.xX]*\s*$/iu;

const NON_TRANSACTION_CLAUSE = /^(?:account\s+holder(?:\s+name)?|customer\s+name|card\s*holder(?:\s+name)?|owner\s+name|(?:account|card)\s+(?:opened|created|registered|issued|expires|opening\s+date|creation\s+date|registration\s+date|issuance\s+date|expiry(?:\s+date)?|expiration(?:\s+date)?)|(?:customer|member)\s+since|date\s+of\s+birth|birth\s+date|for\s+(?:help|support|offers?|promotions?|details)|need\s+(?:help|support)|customer\s+(?:support|care|service)|(?:please\s+)?(?:call|contact|visit|log\s*in)|(?:statement|header|due|support)\s+date|اسم\s+(?:صاحب\s+الحساب|مالك\s+الحساب|حامل\s+البطاق[ةه]|العميل)|صاحب\s+الحساب|حامل\s+البطاق[ةه]|تاريخ\s+(?:فتح\s+الحساب|إنشاء\s+الحساب|انشاء\s+الحساب|إصدار\s+البطاق[ةه]|اصدار\s+البطاق[ةه]|انتهاء\s+(?:البطاق[ةه]|الصلاحية)|الميلاد))(?=$|[^\p{L}\p{M}\p{N}])/iu;
const overlaps = (a: SourceSpan, b: SourceSpan): boolean => a.start < b.end && a.end > b.start;

function confirmedSourceFieldsGrounded(input: LearnInput): boolean {
  const normalized = normalizeAlertText(input.source);
  const dateOrder = input.context?.dateOrder ?? dateOrderForCountry(input.context?.country ?? null);
  const base = inspectUniversalBankEvent(input.source, { dateOrder: dateOrder ?? undefined,
    sender: input.sender ?? undefined, currencyAliases: input.context?.currencyAliases });
  if (base.issues.includes('direction-conflict') || ((base.direction === 'debit' || base.direction === 'credit') && base.direction !== input.confirmed.direction)) return false;
  const excluded: SourceSpan[] = [...base.instrument.spans, ...base.dueDate.spans, ...base.statementDate.spans];
  let start = 0;
  for (const separator of [...normalized.matchAll(/[\n;!?。।]|\.(?=\s|$)/gu), null]) {
    const end = separator?.index ?? normalized.length;
    const clause = normalized.slice(start, end);
    if (NON_TRANSACTION_CLAUSE.test(clause.trim()) || isOwnerProfileClause(clause)) {
      excluded.push({ start, end: start + ownerProfilePrefixLength(clause) });
    }
    const heading = clause.match(/^\s*[^:\n]{0,64}\bbank\b[^:\n]{0,32}:/iu);
    if (heading) excluded.push({ start, end: start + heading[0].length });
    start = end + (separator?.[0].length ?? 0);
  }
  for (const reference of normalized.matchAll(/\b(?:ref(?:erence)?(?:\s+(?:id|no\.?|number))?|(?:transaction|txn|customer|mandate)\s+(?:id|no\.?|number)|iban)\s*[:#-]?\s*([A-Z0-9*._-]{1,40})/giu)) {
    excluded.push({ start: reference.index!, end: reference.index! + reference[0].length });
  }
  if (input.confirmed.merchant?.trim()) {
    const merchant = input.confirmed.merchant.trim();
    const at = input.source.indexOf(merchant);
    if (at < 0 || input.source.indexOf(merchant, at + 1) >= 0 || excluded.some((span) => overlaps(span, { start: at, end: at + merchant.length }))) return false;
  }
  if (input.confirmed.date) {
    const masked = normalized.split('');
    for (const span of excluded) for (let i = span.start; i < span.end; i++) masked[i] = ' ';
    const money = extractUniversalMoney(input.source, { currencyAliases: input.context?.currencyAliases });
    const field = extractUniversalDates(masked.join(''), { dateOrder: dateOrder ?? undefined }, money.draft.candidates.map((candidate) => candidate.span)).transactionDate;
    if (field.evidence !== 'explicit' || field.value !== input.confirmed.date || field.spans.length !== 1 || !/\d{4}/u.test(normalized.slice(field.spans[0].start, field.spans[0].end))) return false;
  }
  return true;
}

export function createPrivateAlertFormat(value: LearnInput, key: Uint8Array, grounding: PrivateAlertGrounding = 'principal'): PrivateAlertLearnResult {
  try {
    if (!validKey(key) || (grounding !== 'principal' && grounding !== 'arithmetic')) return refuse('invalid-key');
    const input = readLearnInput(value);
    if (!input) return refuse('invalid-input');
    if (!(grounding === 'arithmetic' ? amountGroundedOnce(input) : principalGrounded(input))) return refuse('amount-not-grounded');
    if (!confirmedSourceFieldsGrounded(input)) return refuse('confirmed-field-not-grounded');
    const learned = learnFromConfirmation(input);
    if (learned.ok === false) return learned;
    if (input.confirmed.date && !learned.template.tokens.some((token) => token.k === 'DATE')) return refuse('date-not-grounded');
    // An induced format's caller found the one numeric date order that puts
    // this message's printed date on the day it arrived; its other dates
    // (never extracted) are read in that order so the format is usable.
    if (grounding === 'arithmetic' && learned.template.dateOrder === null && input.context?.dateOrder &&
      learned.template.tokens.some((token) => token.k === 'DATEX' && token.f.startsWith('n'))) {
      learned.template.dateOrder = input.context.dateOrder;
    }
    const snapshot = sourceSnapshot(input.source, learned.template, input.now);
    if (!snapshot) return refuse('invalid-or-future-source');
    const merchant = input.confirmed.merchant?.trim();
    const merchantStart = merchant ? input.source.indexOf(merchant) : -1;
    const variables = snapshot.variableNumbers.filter((span) => !(merchant && merchantStart >= 0 && span.start >= merchantStart && span.end <= merchantStart + merchant.length));
    let variableIndex = 0;
    const tokens: PrivateAlertToken[] = learned.template.tokens.map((token) => {
      if (token.k === 'L') return { k: 'L', h: digest(key, 'literal', token.v) };
      if (token.k !== 'NUM' && token.k !== 'CARD' && token.k !== 'ALNUM') return { ...token };
      const span = variables[variableIndex++];
      if (!span) throw Error('Unexpected numeric token alignment');
      const prefix = normalizeAlertText(input.source.slice(Math.max(0, span.start - 80), span.start));
      // Balance proofs span many messages, so a reference that is not a
      // masked account tail is a varying slot there, whatever its label.
      const maskedTail = /[*•xX]$/u.test(prefix) && /^\d{3,6}$/u.test(span.literal);
      return NUMBER_LABEL.test(prefix) || (grounding === 'arithmetic' && !maskedTail) ? { ...token }
        : { ...token, h: digest(key, 'fixed-number', span.literal.toLowerCase()) };
    });
    if (variableIndex !== variables.length) return refuse('numeric-source-alignment-failed');
    const template: PrivateAlertFormat = { v: 1, id: '', senderDigest: digest(key, 'sender', learned.template.sender ?? '<senderless>'),
      sampleDigest: sourceDigest(key, input.source), validatedSampleDigest: null, direction: learned.template.direction,
      currency: learned.template.currency, exponent: learned.template.exponent, aliases: learned.template.aliases,
      dateOrder: learned.template.dateOrder, tokens, advisory: learned.template.advisory, status: 'draft',
      createdAt: input.now, updatedAt: input.now, sealDigest: '' };
    template.id = `pf_${digest(key, 'shape', shapePayload(template))}`;
    const sealed = signed(template, key);
    if (!readTemplate(sealed) || !matchOne(input.source, input.sender, sealed, key, { now: input.now }, grounding)) return refuse('source-self-check-failed');
    return { ok: true, template: sealed };
  } catch { return refuse('invalid-input'); }
}

/**
 * Call only after the person confirmed a RECEIVED message in Review (never a
 * pasted one): one confirmation of a real bank message is the authority to
 * add the next exact match automatically, with the check marker.
 */
export function teachPrivateAlertFormat(value: PrivateAlertFormat, key: Uint8Array, now: number): PrivateAlertLearnResult {
  try {
    const template = readTemplate(value);
    if (!template || template.status !== 'draft' || !validKey(key) || !authenticatePrivateAlertFormat(template, key)) return refuse('invalid-template');
    if (!epoch(now) || now < template.createdAt) return refuse('invalid-observed-time');
    return { ok: true, template: signed({ ...template, status: 'taught', updatedAt: now }, key) };
  } catch { return refuse('invalid-input'); }
}

/**
 * Call only for a draft built with arithmetic grounding from a RECEIVED
 * message whose template's running balances proved its amount slot and
 * direction (template-induction.ts 'trusted'). Never from model output.
 */
export function inducePrivateAlertFormat(value: PrivateAlertFormat, key: Uint8Array, now: number): PrivateAlertLearnResult {
  try {
    const template = readTemplate(value);
    if (!template || template.status !== 'draft' || !validKey(key) || !authenticatePrivateAlertFormat(template, key)) return refuse('invalid-template');
    if (!epoch(now) || now < template.createdAt) return refuse('invalid-observed-time');
    return { ok: true, template: signed({ ...template, status: 'induced', updatedAt: now }, key) };
  } catch { return refuse('invalid-input'); }
}

/** Call only after the person confirms the second distinct received sample. */
export function validatePrivateAlertFormat(value: PrivateAlertFormat, source: string, sender: string | null | undefined, key: Uint8Array, options: PrivateAlertMatchOptions): PrivateAlertValidationResult {
  try {
    const template = readTemplate(value);
    const safeOptions = readOptions(options);
    if (!template || !safeOptions || !validKey(key) || !authenticatePrivateAlertFormat(template, key)) return refuse('invalid-template');
    if (typeof source !== 'string' || !source.trim() || source.length > 1000 || (sender != null && (typeof sender !== 'string' || sender.length > 128))) return refuse('invalid-input');
    const nextDigest = sourceDigest(key, source);
    if (nextDigest === template.sampleDigest || nextDigest === template.validatedSampleDigest) return refuse('distinct-source-required');
    if (safeOptions.now! < template.createdAt) return refuse('invalid-observed-time');
    const fields = matchOne(source, sender, template, key, safeOptions);
    if (!fields) return refuse('format-mismatch');
    const validated = signed({ ...template, status: 'validated', validatedSampleDigest: nextDigest, updatedAt: safeOptions.now! }, key);
    return { ok: true, template: validated, fields };
  } catch { return refuse('invalid-input'); }
}

/* ── layouts confirmed in Review ───────────────────────────────────────── */

/** Who wrote a message. An iPhone never says which app a notice came from: there every app is ''. */
export type LayoutAuthor = { kind: 'text'; sender: string } | { kind: 'app'; app: string } | { kind: 'unsigned' };
export const layoutAuthorDigest = (key: Uint8Array, author: LayoutAuthor): string | null => {
  if (author.kind === 'app') return digest(key, 'layout-app', author.app);
  // The same digest a taught format has, so that an undo finds everything learned from this sender (forgetLearnedFormats).
  const sender = author.kind === 'unsigned' ? '<senderless>' : privateSender(author.sender);
  return sender ? digest(key, 'sender', sender) : null;
};
/** Eight hex digits: enough to compare the words of one message with another's. */
export const layoutDigestOf = (key: Uint8Array): LayoutDigest => (domain, value) => digest(key, `layout-${domain}`, value).slice(0, 8);

/** What the person said about a question. `title` is the name they gave the payment. */
export interface LayoutAnswer {
  money: { currency: string; minorUnits: string; exponent: number };
  direction: 'debit' | 'credit';
  own: boolean;
  title: string;
}
/** Fewer of the bank's own words than this, and any other message of the sender could have the layout. */
const FEWEST_WORDS: Readonly<Record<LayoutDraft['kind'], number>> = { text: 2, unsigned: 3, app: 1 };
/** Nobody is named as the sender, and the reader's own card or account is not either: then the wording alone says whose message it is. */
const FEWEST_WORDS_ALONE = 6;

/** The layout an answered question teaches, or null when it cannot be told from other messages. */
export const layoutFromAnswer = (draft: LayoutDraft, answer: LayoutAnswer, key: Uint8Array, now: number): ConfirmedLayoutFormat | null => {
  const { money, direction, own } = answer;
  const cells = readLayoutShape(draft.shape, false);
  if (!validKey(key) || !cells || !epoch(now) || !iso(money.currency) || money.exponent !== currencyMinorUnits(money.currency)) return null;
  const hash = layoutDigestOf(key);
  const title = answer.title.trim() ? layoutPieces(answer.title, { country: null, ledgerCurrency: money.currency }) : null;
  // "Transfer to Emergency fund" is between the person's own accounts because of the name: that name stays part of the layout.
  const names = own ? [] : namedCells({ cells, breaks: draft.breaks, names: draft.names }, title ? layoutCells(answer.title, title, hash, { ownTails: false }).cells : []);
  const { items, itemOf } = layoutOf({ cells, breaks: draft.breaks, names });
  // The amount the person gave is not in the message, or it stands there as something else.
  const sums = [...new Set(cellsOfSum(cells, hash('sum', sumKey(money.currency, money.minorUnits))).map((cell) => itemOf[cell]))];
  if (!sums.length || sums.length > 8 || layoutWords(items) < FEWEST_WORDS[draft.kind]) return null;
  // Money that came in is what a fake message tells of, so there the digits have to be the reader's own.
  if (draft.kind === 'unsigned' && !items.some((item) => item[0] === '*') && (direction !== 'debit' || layoutWords(items) < FEWEST_WORDS_ALONE)) return null;
  return signedLayout({ senderDigest: draft.author, direction, currency: money.currency, exponent: money.exponent, own, read: draft.read, shape: items.join(' '), sums }, key, now, now);
};

const sameAnswer = (a: ConfirmedLayoutFormat, b: ConfirmedLayoutFormat): boolean => a.direction === b.direction && a.own === b.own;
/** The cells in which a stored layout finds the payment of this question, or null when the question has another layout. */
const paidCells = (layout: ConfirmedLayoutFormat, draft: LayoutDraft): string[] | null => {
  const items = readLayoutShape(layout.shape, true); const cells = readLayoutShape(draft.shape, false);
  const places = items && cells && layout.senderDigest === draft.author ? matchLayout(items, { cells, breaks: draft.breaks }, layout.sums) : null;
  return places && layout.sums.map((sum) => cells![places[sum][0]]);
};
/** The payment a stored layout sees in a question that still waits: one of the sums the question itself names, or null. */
export const answerFromLayout = <Money extends { currency: string; minorUnits: string; exponent: number }>(layout: ConfirmedLayoutFormat, draft: LayoutDraft, named: readonly Money[], key: Uint8Array): Money | null => {
  const cells = paidCells(layout, draft);
  if (!cells || (draft.read !== null && draft.read !== layout.read && draft.read !== (layout.own ? 'own' : layout.direction))) return null;
  const hash = layoutDigestOf(key);
  const fitting = named.filter((money) => { const sum = hash('sum', sumKey(money.currency, money.minorUnits)); return cells.every((cell) => cellsOfSum([cell], sum).length > 0); });
  return new Set(fitting.map(({ currency, minorUnits }) => sumKey(currency, minorUnits))).size === 1 ? fitting[0] : null;
};

/**
 * The stored formats once a question has been answered. A layout that covers the same message with another answer was wrong and
 * goes; one that differs from the new one only in a stretch the bank writes differently is joined with it.
 */
export const withConfirmedLayout = (store: PrivateAlertFormatStore, layout: ConfirmedLayoutFormat, draft: LayoutDraft, money: LayoutAnswer['money'], key: Uint8Array, now: number): { store: PrivateAlertFormatStore; layout: ConfirmedLayoutFormat } => {
  let learned = layout;
  let known: ConfirmedLayoutFormat | null = null;
  const said = layoutDigestOf(key)('sum', sumKey(money.currency, money.minorUnits));
  const kept: StoredAlertFormat[] = [];
  for (const row of normalizePrivateAlertFormatStore(store).templates) {
    if (!isConfirmedLayout(row) || row.senderDigest !== layout.senderDigest || !authenticatePrivateAlertFormat(row, key)) { kept.push(row); continue; }
    if (row.id === learned.id) { learned = signedLayout(learned, key, row.createdAt, now); continue; }
    const paid = paidCells(row, draft);
    if (paid) {
      if (!sameAnswer(row, layout) || !paid.every((cell) => cellsOfSum([cell], said).length > 0)) continue;
      if (row.read === layout.read) known = row;
      kept.push(row);
      continue;
    }
    const joined = sameAnswer(row, layout) && !row.own && row.read === layout.read ? joinLayouts(row.shape.split(' '), row.sums, learned.shape.split(' '), learned.sums) : null;
    if (joined) learned = signedLayout({ ...learned, shape: joined.items.join(' '), sums: joined.sums }, key, Math.min(row.createdAt, learned.createdAt), now);
    else kept.push(row);
  }
  if (known) return { store: { version: 1, templates: kept }, layout: known };
  let room = kept;
  // A full store forgets what was learned longest ago, never a format taught on the Teach screen.
  while (room.length >= PRIVATE_ALERT_FORMAT_MAX_TEMPLATES) {
    const oldest = room.filter((row) => row.status === 'induced').sort((a, b) => a.updatedAt - b.updatedAt)[0] ?? room.filter((row) => row.status === 'taught').sort((a, b) => a.updatedAt - b.updatedAt)[0];
    if (!oldest) return { store: { version: 1, templates: room }, layout: learned };
    room = room.filter((row) => row !== oldest);
  }
  return { store: { version: 1, templates: [...room, learned] }, layout: learned };
};
