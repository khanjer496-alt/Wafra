import {
  hasCarrierDuplicateIdentity,
  identifySourceFreeReviewAlert,
  inspectSourceFreeRefusedAlert,
  isUaeAdvertisingSender,
  parsedFinancialCandidateReview,
  shouldReviewParsedIncome,
  type CarrierCopyFacts,
} from '@/lib/auto-import';
import { captureBalanceKey, statedBalanceInText } from '@/lib/dedupe';
import {
  appleMessageReviewIdentity,
  isUniversalReviewAlert,
  prepareUniversalReviewAlert,
  type UniversalReviewAdmissionInput,
  type ReviewEntry,
} from '@/lib/alert-review-tray';
import { toISODate } from '@/lib/format';
import { isUnforgeableSmsSender } from '@/lib/best-effort-autopost';
import {
  iosBankSenderIdentity,
  type IosBankSenderRegistry,
} from '@/lib/ios-bank-senders';
import { AN_APP, asCheckableCardBill, hasBankAlertMoneyHint, hasPersonalMessagePrefix, isChatMessage, isNameAboveNotice, type AlertChannel, type LaunchAlertSession } from '@/lib/launch-alert-parser';
import type { createConfirmedLayoutSession, LayoutSource } from '@/lib/confirmed-layout-session';
import { isFinanceAppName, tellsOfPayment } from '@/lib/finance-app-identity';
import { namesACard } from '@/lib/world-alert-event';
import { noticeParts } from '@/lib/notice-heading';
import { withoutGeneralNotes } from '@/lib/stated-outcome';
import { isBrandName } from '@/lib/brand-categories';
import { speaksAsI } from '@/lib/world-alert-doubt';
import { tradesOf } from '@/lib/trade-words';
import { couldBeAPerson, isFinanceTextSender, opensWithABank, tellsOwnAccount, tellsReaderOfMoney } from '@/lib/text-sender';
import { createTemplateInductionSession } from '@/lib/template-induction-runtime';
import { noteFormatLibraryContradiction } from '@/lib/format-library-runtime';
import {
  MARKETS,
  bankFromSender,
  soleBankNamedInText,
  withMarketPackForParsing,
  bankIdentityForName,
  detectLaunchMarketFromAlert,
  detectLaunchMarketFromSender,
  pinnedLedgerCurrencyCode,
} from '@/lib/markets';
import type { DeclinedSms, ScannedSms } from '@/lib/import-plan';
import type { ParsedSms } from '@/lib/sms-parser';
import { buildTransferEvidence } from '@/lib/transfer-evidence';
import { parseIosApplePayRecord } from '@/lib/ios-apple-pay-record';
import { parsedObligationReviewEvent } from '@/lib/parsed-review-event';
import { iosRepaymentEvidence, type IosRepaymentEvidence } from '@/lib/ios-repayment-evidence';
import type { NotificationRepayment } from '@/lib/ios-notification-repayments';
import type { FxQuote, MinorExponent } from '@/lib/fx';
import { convertWithReferenceQuote, quoteFitsDay } from '@/lib/fx-rates';
import type { createAiAlertReviewSession } from '@/lib/ai-alert-reader';
import { mergeAiReviewEvent } from '@/lib/generic-review-entry';
import type { createPrivateAlertFormatSession } from '@/lib/private-alert-format-runtime';
import { canEnrichPrivateFormatReview, privateAlertFormatPosting, privateAlertFormatReviewEvent } from '@/lib/private-alert-format-review';
import { admitPossibleTransaction, isIncompleteReviewEvent, possibleTransactionEvent, readPossibleTransaction, type PossibleTransactionContext } from '@/lib/possible-transaction';
import { activeCountryDateOrder, getActiveCountry } from '@/lib/country';

const LOCAL_MESSAGE_RECORD_VERSION = 1 as const;
const MAX_LOCAL_MESSAGE_TEXT_BYTES = 16 * 1024;
const MAX_LOCAL_MESSAGE_SENDER_CHARACTERS = 80;
const LOCAL_MESSAGE_FUTURE_SKEW_MS = 5 * 60_000;
/** Shortcut input cannot attest which app actually delivered a notification. */
export const LOCAL_NOTIFICATION_SENDER = 'Wafra Notification';
export const LOCAL_APPLE_PAY_SENDER = 'Wafra Apple Pay';
/**
 * Sender values that name nobody: the store's placeholder and the words an
 * automation renders for a missing contact. The same vocabulary the native
 * preview treats as no sender (ios-background-alert-parser.ts).
 */
const ABSENT_SENDER_RE = /^(?:wafra(?:\s+(?:automation|shortcut))?|shortcut|automation|unknown|none|null)$/i;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256_EVENT_ID_RE = /^[0-9a-f]{64}$/;
const UTC_INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const UNSAFE_SENDER_RE = /[\u0000-\u001F\u007F-\u009F\u061C\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/u;
const ENVELOPE_KEYS = ['id', 'observedAt', 'sender', 'source', 'text', 'v'] as const;

const validLocalMessageId = (value: unknown): value is string =>
  typeof value === 'string' && (UUID_RE.test(value) || SHA256_EVENT_ID_RE.test(value));

interface LocalMessageEnvelope {
  v: typeof LOCAL_MESSAGE_RECORD_VERSION;
  id: string;
  text: string;
  sender: string;
  observedAt: string;
  source: 'message' | 'notification' | 'apple-pay';
}

interface LocalMessageRecordPreflight {
  id: string;
  observedAt: number | null;
  attribution: IosBankSenderAttribution | null;
  market: 'AE' | 'SA' | null;
  valid: boolean;
  /** Kept even for malformed Wallet payloads so they are never invalid-ACKed. */
  source?: 'apple-pay';
}

interface IosBankSenderAttribution {
  market: 'AE' | 'SA';
  bankId: string;
  bankHint: string;
}

export type LocalMessageParseOutcome =
  /** `market` is null only for an unproven-format row (`row.bestEffort`). */
  | { kind: 'parsed'; market: 'AE' | 'SA' | null; row: ScannedSms; milestone: 'financial';
      repaymentDebit?: IosRepaymentEvidence }
  | { kind: 'declined'; market: 'AE' | 'SA'; row: DeclinedSms; milestone: 'decline-candidate' }
  | { kind: 'review'; market: 'AE' | 'SA' | null; item: ReviewEntry; milestone: 'review-candidate' | 'none';
      /** Ephemeral until the queue can match it against the current ledger. Never part of the Review item. */
      repayment?: NotificationRepayment }
  | { kind: 'ignored'; market: 'AE' | 'SA' | null; milestone: 'none' }
  | { kind: 'held'; market: null; milestone: 'none' }
  | { kind: 'invalid'; milestone: 'none' };

export type LocalApplePayParseOutcome =
  | { kind: 'review'; market: null; item: ReviewEntry; milestone: 'none' }
  | { kind: 'held'; market: null; milestone: 'none' };

/** UTF-8 length with an explicit malformed-surrogate failure for Hermes. */
function localMessageUtf8Bytes(value: string): number | null {
  let bytes = 0;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const low = value.charCodeAt(index + 1);
      if (!Number.isInteger(low) || low < 0xdc00 || low > 0xdfff) return null;
      bytes += 4;
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return null;
    } else if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function parseLocalMessageObservedAt(value: unknown, nowMs: number): number | null {
  if (typeof value !== 'string' || !UTC_INSTANT_RE.test(value)) return null;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== value) return null;
  if (timestamp < 0 || timestamp > nowMs + LOCAL_MESSAGE_FUTURE_SKEW_MS) return null;
  return timestamp;
}

function hasExactEnvelopeKeys(value: Record<string, unknown>): boolean {
  const keys = Object.keys(value).sort();
  return keys.length === ENVELOPE_KEYS.length &&
    keys.every((key, index) => key === ENVELOPE_KEYS[index]);
}

function decodeLocalMessageEnvelope(
  serialized: string,
  nowMs: number,
): { envelope: LocalMessageEnvelope; observedAt: number } | null {
  if (typeof serialized !== 'string' || localMessageUtf8Bytes(serialized) === null) return null;
  let decoded: unknown;
  try {
    decoded = JSON.parse(serialized);
  } catch {
    return null;
  }
  if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) return null;
  const value = decoded as Record<string, unknown>;
  if (!hasExactEnvelopeKeys(value) || value.v !== LOCAL_MESSAGE_RECORD_VERSION ||
    !validLocalMessageId(value.id) ||
    typeof value.text !== 'string' ||
    typeof value.sender !== 'string' ||
    (value.source !== 'message' && value.source !== 'notification' && value.source !== 'apple-pay') ||
    (value.source === 'notification' &&
      (!UUID_RE.test(value.id) || value.sender !== LOCAL_NOTIFICATION_SENDER)) ||
    (value.source === 'apple-pay' &&
      (!UUID_RE.test(value.id) || value.sender !== LOCAL_APPLE_PAY_SENDER))) {
    return null;
  }
  const textBytes = localMessageUtf8Bytes(value.text);
  const senderBytes = localMessageUtf8Bytes(value.sender);
  const observedAt = parseLocalMessageObservedAt(value.observedAt, nowMs);
  if (textBytes === null || textBytes === 0 || textBytes > MAX_LOCAL_MESSAGE_TEXT_BYTES ||
    senderBytes === null || value.sender.length === 0 ||
    value.sender.length > MAX_LOCAL_MESSAGE_SENDER_CHARACTERS ||
    UNSAFE_SENDER_RE.test(value.sender) || observedAt === null) {
    return null;
  }
  return {
    envelope: value as unknown as LocalMessageEnvelope,
    observedAt,
  };
}

function canonicalBankId(name: string): string | null {
  return bankIdentityForName(name)?.replace(/\s+/g, '-') ?? null;
}

/**
 * Re-resolve Task 1's exact identity, then prove its canonical bank ID agrees
 * with the launch parser's market pack. Body text is never attribution input.
 */
export function attributeIosBankSender(
  sender: string,
  registry?: IosBankSenderRegistry,
): IosBankSenderAttribution | null {
  const identity = iosBankSenderIdentity(sender, registry);
  if (!identity) return null;
  const banks = MARKETS
    .filter((market) => market.id === identity.market)
    .flatMap((market) => market.banks)
    .filter((bank) => bank.re.test(sender) && canonicalBankId(bank.name) === identity.bankId);
  if (banks.length !== 1) return null;
  return { ...identity, bankHint: banks[0].name };
}

/**
 * The launch market that may route this record's parser — Android's rule.
 *
 * Android routes the UAE/Saudi grammar from the SMS sender alone
 * (auto-import.ts, detectLaunchMarketFromSender); a sender that names no
 * launch bank is never parsed as one, whatever currency its text quotes. The
 * body used to route every iPhone record too, so a telco bill, a delivery-app
 * receipt, a parking short code or a shop quoting "AED" reached the bank
 * grammar and was auto-posted where Android sent it to Review or ignored it.
 *
 * The body's currency routes only a record with NO sender to read: the
 * notification lane (no attested sender) and a Message the automation staged
 * without one (LOCAL_AUTOMATION_SENDER, blank, or another ABSENT_SENDER_RE
 * placeholder). A phone number, short code,
 * e-mail address or brand name is a sender, and it names no bank.
 */
function localRecordMarket(
  envelope: LocalMessageEnvelope,
  attribution: IosBankSenderAttribution | null,
): 'AE' | 'SA' | null {
  if (attribution) return attribution.market;
  // "400,00 DH" in Morocco, "8,700 ريال" in Yemen: a ledger in another money has no UAE or Saudi alert to route.
  if (envelope.source === 'notification' && !/^(?:AED|SAR)?$/.test(pinnedLedgerCurrencyCode() ?? '')) return null;
  const sender = envelope.sender.trim();
  const senderAbsent = envelope.source === 'notification' || sender === '' ||
    ABSENT_SENDER_RE.test(sender);
  return senderAbsent
    ? detectLaunchMarketFromAlert(envelope.text, envelope.sender)
    : detectLaunchMarketFromSender(envelope.sender);
}

/**
 * Validate a queue envelope into source-free page metadata. A null result has
 * no trustworthy ID and therefore cannot be acknowledged safely.
 */
export function preflightLocalMessageRecord(
  serialized: string,
  now: Date,
): LocalMessageRecordPreflight | null {
  const nowMs = now.getTime();
  if (!Number.isFinite(nowMs) || typeof serialized !== 'string') return null;
  let value: unknown;
  try {
    value = JSON.parse(serialized);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const object = value as Record<string, unknown>;
  if (!validLocalMessageId(object.id)) return null;
  const attribution = object.source === 'message' && typeof object.sender === 'string'
    ? attributeIosBankSender(object.sender)
    : null;
  const decoded = decodeLocalMessageEnvelope(serialized, nowMs);
  return {
    id: object.id,
    observedAt: decoded?.observedAt ?? null,
    attribution,
    market: decoded && decoded.envelope.source !== 'apple-pay'
      ? localRecordMarket(decoded.envelope, attribution)
      : null,
    valid: decoded !== null,
    ...(object.source === 'apple-pay' ? { source: 'apple-pay' as const } : {}),
  };
}

/**
 * An opaque in-memory key for one string: four independent 32-bit
 * multiplicative mixes of its UTF-16 units (128 bits) plus its length. It lets the drain recognise a byte-identical
 * copy after the Message text itself has been cleared. Never persisted.
 */
function opaqueTextKey(value: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  let h3 = 0x2545f491;
  let h4 = 0x9e3779b9;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
    h3 = Math.imul(h3 ^ code, 2246822507);
    h4 = Math.imul(h4 ^ code, 3266489909);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  h3 = Math.imul(h3 ^ (h3 >>> 16), 2654435761) ^ Math.imul(h4 ^ (h4 >>> 13), 1597334677);
  h4 = Math.imul(h4 ^ (h4 >>> 16), 2654435761) ^ Math.imul(h3 ^ (h3 >>> 13), 1597334677);
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return `${value.length.toString(16)}:${hex(h1)}${hex(h2)}${hex(h3)}${hex(h4)}`;
}

/**
 * The source-free facts Android's carrier re-delivery fold decides on
 * (auto-import.ts carrierRedeliveryIndexesOf), read from one queued Message
 * before its text is cleared. Only a valid `message` record has them: the
 * notification lane has its own replay guard, and Wallet rows are not SMS.
 */
export function localMessageCarrierFacts(
  serialized: string,
  now: Date,
): (Omit<CarrierCopyFacts, 'balance'> & { balance: number | undefined }) | null {
  const decoded = decodeLocalMessageEnvelope(serialized, now.getTime());
  if (!decoded || decoded.envelope.source !== 'message') return null;
  const { envelope, observedAt } = decoded;
  return {
    sender: opaqueTextKey(envelope.sender),
    copyKey: hasCarrierDuplicateIdentity(envelope.text)
      ? opaqueTextKey(`${envelope.sender}\u0000${envelope.text}`) : null,
    date: observedAt,
    balance: statedBalanceInText(envelope.text),
  };
}

/** Wallet observations are structured facts, never SMS text or bank attribution. */
export function parseLocalApplePayRecord(serialized: string, now: Date): LocalApplePayParseOutcome {
  const held: LocalApplePayParseOutcome = { kind: 'held', market: null, milestone: 'none' };
  if (!Number.isFinite(now.getTime())) return held;
  const decoded = decodeLocalMessageEnvelope(serialized, now.getTime());
  if (!decoded || decoded.envelope.source !== 'apple-pay') return held;
  const result = parseIosApplePayRecord(decoded.envelope.text, decoded.envelope.id, decoded.observedAt);
  return result.kind === 'review'
    ? { kind: 'review', market: null, item: result.item, milestone: 'none' }
    : held;
}

/**
 * Review identity for a message whose canonical source key is `smsKey`: the
 * same mapping as import-plan.ts walletNearMatchIdentity, so both paths give a
 * message one identity and promotion writes back exactly that smsKey.
 */
function messageReviewIdentity(smsKey: string): { id: string; sourceKey: string } | null {
  const apple = smsKey.match(/^h([a-f0-9]{64})$/);
  if (apple) return appleMessageReviewIdentity(apple[1]);
  const android = smsKey.match(/^h(a(?:0|[1-9]\d{0,39})t(?:0|[1-9]\d{0,15}))$/);
  if (android) {
    return { id: `android_wallet_review_id_${android[1]}`, sourceKey: `android_message_review_source_${android[1]}` };
  }
  if (/^s\d{10,16}-[1-9]\d{0,15}$/.test(smsKey)) return { id: `wallet_review_id_${smsKey}`, sourceKey: smsKey };
  return null;
}

function localReviewIdentity(id: string): { id: string; sourceKey: string } {
  const appleMessage = appleMessageReviewIdentity(id);
  if (appleMessage) return appleMessage;
  const opaque = id.replace(/-/g, '').toLocaleLowerCase('en-US');
  return {
    id: `local_review_id_${opaque}`,
    sourceKey: `local_review_source_${opaque}`,
  };
}

/** Preserve source facts; allow a source-owned profile exclusion to correct its own field. */
export function prepareAiEnrichedLocalReview(
  input: UniversalReviewAdmissionInput,
  existing?: ReviewEntry,
): ReviewEntry | null {
  if (input.event.decision !== 'review') return null;
  if (existing && (!isUniversalReviewAlert(existing) || (existing.event.family !== 'unknown' &&
    !(input.event.issues.includes('learned-format') && canEnrichPrivateFormatReview(existing.event))))) return null;
  const prior = existing && isUniversalReviewAlert(existing) ? existing.event : null;
  const item = prepareUniversalReviewAlert({
    ...input,
    event: prior ? mergeAiReviewEvent(prior, input.event) : input.event,
  });
  // An existing row owns its identity, delivery channel and expiry window.
  return item && existing ? { ...existing, event: item.event } as ReviewEntry : item;
}

/**
 * Enrich a refused record before its caller clears every ephemeral source
 * copy. The synchronous parser and all its financial outcomes stay intact.
 */
export async function parseLocalMessageRecordWithAi(
  serialized: string,
  now: Date,
  expectedMarket: 'AE' | 'SA' | null,
  session: LaunchAlertSession,
  ai: Pick<ReturnType<typeof createAiAlertReviewSession>, 'read'>,
  cancelled?: () => boolean,
  original?: LocalMessageParseOutcome,
  privateEnrichment = false,
): Promise<LocalMessageParseOutcome> {
  const baseline = original ?? parseLocalMessageRecord(serialized, now, expectedMarket, session);
  if (expectedMarket !== null || cancelled?.() ||
    (baseline.kind !== 'ignored' && !(baseline.kind === 'review' &&
      isUniversalReviewAlert(baseline.item) && (baseline.item.event.family === 'unknown' ||
        (privateEnrichment && canEnrichPrivateFormatReview(baseline.item.event))) &&
      !baseline.item.event.issues.includes('learned-format')))) return baseline;
  const decoded = decodeLocalMessageEnvelope(serialized, now.getTime());
  if (!decoded || decoded.envelope.source === 'apple-pay') return baseline;
  const { envelope, observedAt } = decoded;
  // A deliberate personal-message refusal must not become a model or learned
  // format proposal merely because its currency routes outside the Gulf.
  if (hasPersonalMessagePrefix(envelope.text, envelope.sender)) return baseline;
  try {
    if (baseline.kind === 'ignored') {
      const refusal = inspectSourceFreeRefusedAlert({ source: envelope.text, sender: envelope.sender,
        observedAt, channel: envelope.source === 'notification' ? 'push' : 'inbox', session });
      // A declined, security, future, promotional or other deliberate refusal
      // must never be resurrected by a model proposal.
      if (refusal.kind !== 'ignored' || refusal.reason !== 'unrecognized') return baseline;
    }
    const event = await ai.read(envelope.text, envelope.sender, observedAt);
    if (!event || cancelled?.()) return baseline;
    const item = prepareAiEnrichedLocalReview({
      ...localReviewIdentity(envelope.id), observedAt,
      channel: envelope.source === 'notification' ? 'push' : 'inbox', event,
    }, baseline.kind === 'review' ? baseline.item : undefined);
    return item ? { kind: 'review', market: null, item, milestone: 'none' } : baseline;
  } catch {
    return baseline;
  }
}

/** A ready, keyed local format can advise the same source-free Review lane. */
export async function parseLocalMessageRecordWithPrivateFormat(
  serialized: string,
  now: Date,
  expectedMarket: 'AE' | 'SA' | null,
  session: LaunchAlertSession,
  formats: Pick<ReturnType<typeof createPrivateAlertFormatSession>, 'read'>,
  cancelled?: () => boolean,
  original?: LocalMessageParseOutcome,
): Promise<LocalMessageParseOutcome> {
  const context = { country: getActiveCountry(), dateOrder: activeCountryDateOrder(), routedMarket: expectedMarket };
  return parseLocalMessageRecordWithAi(serialized, now, expectedMarket, session, {
    async read(source, sender, observedAt) {
      const match = await formats.read(source, sender, observedAt, context);
      return !match || cancelled?.() ? null : privateAlertFormatReviewEvent(source, sender, observedAt, match, context);
    },
  }, cancelled, original, true);
}

/**
 * "Teach once" and "never miss" for an iPhone Message or notification that
 * the rules dropped or left incomplete (after the learned and model prefill
 * above): an exact match of a format the person taught is added, marked
 * "Auto-added — check"; otherwise a bank-looking message with a money-like
 * figure becomes a Possible transaction that keeps its text on this device.
 * Model readings only pre-fill; they never reach the posting branch.
 */
export async function parseLocalMessageRecordPossible(
  serialized: string,
  now: Date,
  expectedMarket: 'AE' | 'SA' | null,
  session: LaunchAlertSession,
  formats: Pick<ReturnType<typeof createPrivateAlertFormatSession>, 'read'>,
  cancelled?: () => boolean,
  original?: LocalMessageParseOutcome,
): Promise<LocalMessageParseOutcome> {
  const baseline = original ?? parseLocalMessageRecord(serialized, now, expectedMarket, session);
  if (expectedMarket !== null || cancelled?.()) return baseline;
  // Balance-chain template induction sees each live message once, in order:
  // the rules' booking labels its template; the pass ends with this message.
  let induction: Pick<ReturnType<typeof createTemplateInductionSession>, 'read' | 'vetoes' | 'note' | 'finish'>;
  try { induction = createTemplateInductionSession({ currency: pinnedLedgerCurrencyCode(), country: getActiveCountry(), cancelled }); }
  catch { induction = { read: async () => null, vetoes: async (_source, _sender, _observedAt, induced = false) => induced, note: () => {}, finish: async () => ({ readings: [], update: null, settlements: [], resolved: [], contradicted: [] }) }; }
  const outcome = await possibleOutcome(serialized, now, expectedMarket, session, formats, induction, baseline, cancelled);
  try {
    const decoded = decodeLocalMessageEnvelope(serialized, now.getTime());
    if (decoded && decoded.envelope.source !== 'apple-pay' && hasBankAlertMoneyHint(decoded.envelope.text) && !cancelled?.()) {
      const trimmed = decoded.envelope.sender.trim();
      const row = outcome.kind === 'parsed' && !outcome.row.learnedFormatId && outcome.row.kind === 'transaction' ? outcome.row : null;
      induction.note({ source: decoded.envelope.text, observedAt: decoded.observedAt,
        sender: trimmed === '' || ABSENT_SENDER_RE.test(trimmed) ? null : trimmed,
        label: row && Number.isSafeInteger(row.amountFils) && row.amountFils > 0
          ? { amountMinor: String(row.amountFils), currency: row.currency, direction: row.type === 'income' ? 'credit' : 'debit' } : null });
      await induction.finish();
    }
  } catch { /* evidence is advisory */ }
  return outcome;
}

async function possibleOutcome(
  serialized: string,
  now: Date,
  expectedMarket: 'AE' | 'SA' | null,
  session: LaunchAlertSession,
  formats: Pick<ReturnType<typeof createPrivateAlertFormatSession>, 'read'>,
  induction: Pick<ReturnType<typeof createTemplateInductionSession>, 'vetoes' | 'read'>,
  baseline: LocalMessageParseOutcome,
  cancelled?: () => boolean,
): Promise<LocalMessageParseOutcome> {
  const prior = baseline.kind === 'review' && isUniversalReviewAlert(baseline.item) ? baseline.item : null;
  if (baseline.kind !== 'ignored' && !(prior && !prior.possible && (isIncompleteReviewEvent(prior.event) ||
    prior.event.issues.includes('ai-proposed') || prior.event.issues.includes('learned-format')))) return baseline;
  const decoded = decodeLocalMessageEnvelope(serialized, now.getTime());
  if (!decoded || decoded.envelope.source === 'apple-pay') return baseline;
  const { envelope, observedAt } = decoded;
  const notification = envelope.source === 'notification';
  const trimmed = envelope.sender.trim();
  const sender = trimmed === '' || ABSENT_SENDER_RE.test(trimmed) ? '' : trimmed;
  try {
    if (baseline.kind === 'ignored') {
      const refusal = inspectSourceFreeRefusedAlert({ source: envelope.text, sender,
        observedAt, channel: notification ? 'push' : 'inbox', session });
      if (refusal.kind !== 'ignored' || refusal.reason === 'promotion') return baseline;
    }
    const context = { country: getActiveCountry(), dateOrder: activeCountryDateOrder(), routedMarket: expectedMarket };
    const match = await formats.read(envelope.text, sender, observedAt, context);
    if (cancelled?.()) return baseline;
    let posting = match?.autoAdd ? privateAlertFormatPosting(envelope.text, sender, observedAt, match, context) : null;
    // Balances that contradict this template keep it in Review.
    if (posting && await induction.vetoes(envelope.text, sender || null, observedAt, match?.induced === true, match?.fields ?? null).catch(() => true)) {
      posting = null;
      noteFormatLibraryContradiction(match?.templateId);
    }
    // iPhone capture does not yet carry "Checking" outcomes back to the ledger: a
    // little-proven library pattern waits in Review here instead.
    if (posting && match?.checking === true) posting = null;
    if (cancelled?.()) return baseline;
    if (posting) {
      const { raw: _raw, ...structured } = posting;
      return { kind: 'parsed', market: null, row: { ...structured, ...cameAs(envelope, observedAt, structured.date) }, milestone: 'financial' };
    }
    const proven = await induction.read(envelope.text, sender || null).catch(() => null);
    if (cancelled?.()) return baseline;
    // "Sam" over "I paid £20 at Tesco" is somebody's own message, and "Facture à payer" over "EDF 82,40 €" is read as one line, as on Android.
    const told = notification ? toldOf(envelope) : null;
    if (told?.above && isChatMessage(told.above, told.text.slice(told.above.length).trim())) return baseline;
    const asked: PossibleTransactionContext =
      // A notice comes from the one app the person chose in their automation, for its payments: their question to answer.
      { ledgerCurrency: pinnedLedgerCurrencyCode(), country: context.country, channel: notification ? 'push' : 'inbox', senderTrust: 'contact', financeApp: notification, observedAt,
        balanceProven: !!proven && (proven.verdict.state === 'trusted' || proven.verdict.state === 'prefill') && !!proven.amountMinor };
    // "Kort ••4588" over "−125,50 SEK": in one line the two figures run together, and the lines are read as they stand.
    const reading = admitPossibleTransaction(told && readPossibleTransaction(told.text, sender || null, asked) ? told.text : envelope.text, sender || null, asked);
    if (!reading) return baseline;
    const item = prepareUniversalReviewAlert({
      ...localReviewIdentity(envelope.id), observedAt, channel: notification ? 'push' : 'inbox',
      event: possibleTransactionEvent(reading, prior?.event ?? null),
      possible: { v: 1, text: envelope.text, sender: sender || null },
    });
    if (!item) return baseline;
    // An existing row owns its identity, delivery channel and expiry window.
    return { kind: 'review', market: null, milestone: baseline.kind === 'review' ? baseline.milestone : 'none',
      item: prior ? { ...prior, event: item.event, possible: item.possible } : item };
  } catch {
    return baseline;
  }
}

/** The pair and day a currency-conflict purchase needs converted, or null. */
export function currencyConflictFxNeed(
  outcome: Extract<LocalMessageParseOutcome, { kind: 'parsed' }>,
  ledgerCurrency: string,
): { base: string; quote: string; date: string } | null {
  const { row } = outcome;
  if (row.kind !== 'transaction' || row.currency === ledgerCurrency) return null;
  // A local figure the parser derived from its OFFLINE table ("USD 20.00" with
  // no AED stated) is an estimate, not the debit. Converting it again would
  // post an invented rate under a reference label; it stays in Review.
  if (row.fxSource === 'fallback') return null;
  const date = row.date ?? (row.smsTs !== undefined && Number.isFinite(row.smsTs)
    ? toISODate(new Date(row.smsTs)) : null);
  return date ? { base: row.currency, quote: ledgerCurrency, date } : null;
}

/**
 * CONVERT, DON'T REFUSE: a launch-market purchase on a ledger kept in another
 * currency ("AED 73.45 at CARREFOUR" on a USD ledger).
 *
 * The amount that left the account is the one the alert states in its own
 * currency, so that is the original recorded on the row, converted with the
 * dated provider quote the caller obtained (`fxSource: 'reference'`, rate and
 * effective date kept). The parser's own foreign annotation (a USD figure the
 * AED card charged for) is replaced, because the AED debit is what moved.
 * A row whose AED figure came from the parser's offline table is never
 * converted: that figure is an estimate, not the debit.
 * Account snapshots stated in the alert's currency describe a different money
 * and are dropped rather than relabelled. Only ordinary transactions convert;
 * card payments, statements and bills keep their existing handling. Without a
 * valid quote this returns null and the caller keeps the Review item.
 */
export function convertCurrencyConflictRow(
  outcome: Extract<LocalMessageParseOutcome, { kind: 'parsed' }>,
  ledger: { currency: string; exponent: MinorExponent },
  quote: FxQuote | null | undefined,
): Extract<LocalMessageParseOutcome, { kind: 'parsed' }> | null {
  const need = currencyConflictFxNeed(outcome, ledger.currency);
  if (!need || !quoteFitsDay(quote, need.date)) return null;
  const { row } = outcome;
  // The Gulf parser's local figures are two-decimal fils by construction.
  const conversion = convertWithReferenceQuote(
    { currency: row.currency, minorUnits: row.amountFils, exponent: 2 },
    ledger.currency,
    ledger.exponent,
    quote,
  );
  if (!conversion) return null;
  const {
    originalAmountMinor: _legacy,
    originalCurrency: _currency,
    originalMinorUnits: _minor,
    originalExponent: _exponent,
    fxRate: _rate,
    fxRateDate: _rateDate,
    fxSource: _source,
    ...rest
  } = row;
  return {
    ...outcome,
    row: {
      ...rest,
      ...conversion.fields,
      amountFils: conversion.amountFils,
      currency: ledger.currency,
      snapshotFils: null,
      snapshotKind: null,
    },
  };
}

/**
 * A parsed row whose own currency this ledger cannot hold. Money-moving rows
 * (transactions and card payments) become a durable, source-free Universal
 * Review under the record's own review identity. Purchases require a dated
 * conversion at confirmation; card payments retain their settlement family
 * and cannot become ordinary spending. Informational kinds (statement, bill reminder)
 * move no money and return null for the caller to acknowledge as ignored.
 */
export function currencyConflictReview(
  outcome: Extract<LocalMessageParseOutcome, { kind: 'parsed' }>,
  recordId: string,
): Extract<LocalMessageParseOutcome, { kind: 'review' }> | null {
  const { row } = outcome;
  if (row.kind !== 'transaction' && row.kind !== 'cardPayment') return null;
  const observedAt = row.smsTs;
  if (observedAt === undefined || !Number.isSafeInteger(observedAt)) return null;
  const candidate = parsedFinancialCandidateReview(row, observedAt);
  if (!candidate || !('kind' in candidate) || candidate.kind !== 'universal') return null;
  const item = identifySourceFreeReviewAlert(
    { ...candidate, channel: row.channel === 'push' ? 'push' : 'inbox' },
    localReviewIdentity(recordId),
  );
  return item ? { kind: 'review', market: outcome.market, item, milestone: 'none' } : null;
}

/**
 * A bank alert that would post a second row for an Apple Pay purchase already
 * in the ledger becomes a Review item flagged as a possible Apple Pay
 * duplicate, bound to that Wallet row ("Already recorded" / "Add as a
 * separate purchase"). Source-free: built from the parsed row only.
 *
 * Its identity is the message's own source key (`smsKey`, as the planner
 * keys the row it would have posted), mapped exactly as the planner maps its
 * same-account possible duplicates. "Already recorded" can then bind the
 * message to the Wallet row, and a later re-read of the same message (History
 * import, rescan) finds it by identity. Only a key with no review mapping
 * falls back to the queue record's own identity.
 */
export function walletRepeatReview(
  outcome: Extract<LocalMessageParseOutcome, { kind: 'parsed' }>,
  recordId: string,
  walletTransactionId: string,
  smsKey?: string,
): Extract<LocalMessageParseOutcome, { kind: 'review' }> | null {
  const { row } = outcome;
  if (row.kind !== 'transaction' || row.type !== 'expense') return null;
  if (!/^[A-Za-z0-9_.:-]{1,128}$/.test(walletTransactionId)) return null;
  const observedAt = row.smsTs;
  if (observedAt === undefined || !Number.isSafeInteger(observedAt)) return null;
  const candidate = parsedFinancialCandidateReview(row, observedAt);
  if (!candidate || !('kind' in candidate) || candidate.kind !== 'universal') return null;
  const item = identifySourceFreeReviewAlert(
    { ...candidate, channel: row.channel === 'push' ? 'push' : row.captureSource === 'shortcut' ? 'shortcut' : 'inbox' },
    (smsKey ? messageReviewIdentity(smsKey) : null) ?? localReviewIdentity(recordId),
  );
  if (!item || !isUniversalReviewAlert(item)) return null;
  return {
    kind: 'review', market: outcome.market, milestone: 'none',
    item: { ...item, attentionReason: 'possible-apple-pay-duplicate', walletTransactionId },
  };
}

function sanitizedRefusal(
  envelope: LocalMessageEnvelope,
  observedAt: number,
  market: 'AE' | 'SA' | null,
  session: LaunchAlertSession,
  inspection: ReturnType<LaunchAlertSession['inspect']>,
  existingDecision?: ReturnType<typeof inspectSourceFreeRefusedAlert>,
  readAsIncome = false,
): Exclude<LocalMessageParseOutcome, { kind: 'parsed' } | { kind: 'invalid' }> {
  const channel = envelope.source === 'notification' ? 'push' : 'inbox';
  const decision = existingDecision ?? inspectSourceFreeRefusedAlert({
    source: envelope.text,
    sender: envelope.sender,
    observedAt,
    channel,
    session,
    existingInspection: inspection,
    readAsIncome,
  });
  if (decision.kind === 'declined') {
    if (market === null) return { kind: 'ignored', market, milestone: 'none' };
    return {
      kind: 'declined',
      market,
      row: {
        smsTs: observedAt,
        channel,
        // Message timestamps can collide at whole-second precision. Preserve
        // exact Apple identity so a decline cannot sweep an unrelated posting.
        // A notification's arrival time is not the identity of any Message.
        // Its UUID confines decline reconciliation to this exact queue record.
        ...(envelope.source === 'notification' || SHA256_EVENT_ID_RE.test(envelope.id)
          ? { sourceEventId: envelope.id } : {}),
        reason: decision.reason,
      },
      milestone: 'decline-candidate',
    };
  }
  if (decision.kind === 'review') {
    const item = identifySourceFreeReviewAlert(
      decision.candidate,
      localReviewIdentity(envelope.id),
    );
    if (item) return {
      kind: 'review', market, item,
      milestone: !isUniversalReviewAlert(item) && item.market === market
        ? 'review-candidate' : 'none',
    };
  }
  return { kind: 'ignored', market, milestone: 'none' };
}

/**
 * "Auto-add alerts from unverified bank formats" on iPhone: the same path
 * Android's SMS scan takes for a sender that names no UAE/Saudi bank
 * (LaunchAlertSession.parseUnproven, whose decideBestEffortAutoPost holds the
 * setting, the scam/OTP/decline/future/promotion gates, the own-tail rules and
 * the ledger-currency rule). The session carries the setting; off, this is
 * always null and the record goes to Review as before. A record staged
 * without a sender is read with a BLANK sender, as Android's policy reads one,
 * never under the placeholder's name. Only an ordinary transaction posts: an
 * unverified card settlement has no provider identity to replay safely, so it
 * waits in Review (as Android's delivery and push lanes hold it), and income
 * the launch policy reviews is reviewed here too.
 */
/** A forwarded message is someone else's alert, never the reader's own. */
const FORWARDED_BODY = /^\s*(?:fwd?|fw)\s*:|-{2,}\s*forwarded\s+message|\bbegin\s+forwarded\s+message\b/i;
/** The lure shape: "Not you? Call 1888…", "call +1 888 555 0100". */
const CALL_A_NUMBER_LURE = /\bnot\s+you\b|\b(?:call|dial|contact)\b[^.\n]{0,30}?\+?\d[\d\s().-]{6,}\d/i;
const TELLS_OF_THE_NAME = /^[^\p{L}\p{N}]*(?:(?:has\s+(?:just\s+)?)?(?:sent|paid)\s+you(?!\p{L})|(?:te|le|vous|ti)\s+(?:ha|a)\s+(?:enviado|pagado|transferido|envoy[ée]|pay[ée]|vers[ée]|vir[ée]|inviato|pagato)(?!\p{L})|te\s+(?:envi[óo]|pag[óo]|transfiri[óo])(?!\p{L})|t['’]a\s+(?:envoy[ée]|pay[ée]|vers[ée]|vir[ée])|hat\s+(?:dir|ihnen)\s|(?:te|lhe)\s+enviou|heeft\s+(?:je|jou|u)\s|przes[łl]a[łl]\(?a?\)?\s+(?:ci|tobie))/iu;
/** "📦 1 250.00₴", "TRAN S/ 25.00", "-12₴ Transport": the line above tells the sum, and is nobody's name. */
const HOLDS_A_SUM = /(?:\p{Sc}|(?<!\p{L})(?:[A-Z]{3}|S\/|R\$|Rs\.?|Rp\.?))\s?[-+−]?\d|\d\s?(?:\p{Sc}|(?:[A-Z]{3}|kr|zł|Kč|Ft|lei|руб|грн|元|円|원)(?!\p{L}))|\d[.,]\d{2}(?!\d)/u;
/** "Amazon" over "Received €12.40 from Amazon.", "Sam" over "You got £5 from Sam": the text speaks of the one named above it. */
const speaksOf = (text: string, above: string): boolean => {
  const at = text.toLowerCase().indexOf(above.toLowerCase());
  return at > 0 && !/^[\p{L}\p{N}]/u.test(text.slice(at + above.length)) && /(?<!\p{L})(?:from|by|von|de|di|da|van|fra|fr[åa]n|od|от|від|din|dari|nga|من)\s+$/iu.test(text.slice(0, at));
};
/** "+£12.40", "−24,90 lei": a sign and a sum are the whole notice. Nobody writes so to somebody else. */
const ONLY_A_SIGNED_SUM = /^\s*[-+−–]\s?(?:[\p{L}\p{M}\p{Sc}.'’ʻʼ]{1,6}\s?)?\p{Nd}[\p{Nd}.,'’٫٬\u00a0\u202f ]*(?:[\p{L}\p{M}\p{Sc}.'’ʻʼ]{1,6}\s?)?$/u;
/** "+44 7700 900123", "sam@example.com" above a notice: a message of somebody's, and no bank's. */
const SOMEBODYS_NUMBER = /^[^\p{L}\p{N}]*\d[\d\s().-]{5,}\d[^\p{L}\p{N}]*$|@[\p{L}\d-]+\./u;
/** What people call a payment they make each month: no person, and no shop. */
const A_BILLS_NAME = /^\P{L}*(?:(?:monthly|house|office|my)\s+)?(?:rent|mortgage|council\s+tax|insurance|electricity|water|gas|internet|broadband|phone|school\s+fees|tuition|groceries|miete|strom|loyer|alquiler|agua|affitto|aluguel|renda|huur|czynsz|hyra|husleje|husleie|vuokra|аренда|квартира|(?:ال)?[إا]يجار)\P{L}*$/iu;
/** "Luz" over "Se pagó tu recibo de …", "Kira" over a sum in lira: the electricity and the rent. Elsewhere they are what somebody is called. */
const isBillsName = (above: string, text: string): boolean => A_BILLS_NAME.test(above) || (/^\P{L}*luz\P{L}*$/iu.test(above) && /(?<!\p{L})(?:recibo|factura|fatura|adeud|domicili|d[ée]bito|cargo|cobr|pag[oóau])\p{L}*/iu.test(text)) ||
  (/^\P{L}*kira\P{L}*$/iu.test(above) && /₺|(?<!\p{L})(?:TL|TRY)(?!\p{L})/u.test(text));
/**
 * The reader picks the apps whose notices come here, and the iPhone does not say which one wrote. "Sam" over "Paid £20.00 to
 * Leo", "Daily Mail" over "Woman charged £24.99 at Tesco": a name above that is not the shop is somebody telling of a payment.
 * Nobody but the bank writes what is left on the account, or the digits of the card: "Jane" over "Spent €2.65 at Mercadona.
 * Balance: €17.82" is the card's own notice.
 */
function toldBySomebody(notice: string, above: string, parsed: ParsedSms, alone: (text: string) => ParsedSms | null): boolean {
  if (SOMEBODYS_NUMBER.test(above)) return true;
  if (HOLDS_A_SUM.test(above) || tellsOfPayment(above) || !isNameAboveNotice(notice, above)) return false;
  const text = notice.slice(notice.indexOf(above) + above.length).trim();
  if (ONLY_A_SIGNED_SUM.test(text)) return false;
  if (speaksAsI(text)) return true;
  // "Chase Freedom Unlimited (...8820)" over it: the card the notice is about.
  if (/(?:[*•●·xX#…]|\.{2,})\s?\d{4}(?!\d)/u.test(above)) return false;
  // The name of a card over "Blue Door Books / $12.40": the wallet's own notice of a tap.
  if (namesACard(above) && /^[^\n]{2,40}\n[^\n]{2,24}$/u.test(text)) return false;
  // "Jane Doe" over "Has sent you €35": of the one named above, and told by the app.
  if (tellsOwnAccount(text) || TELLS_OF_THE_NAME.test(text) || speaksOf(text, above)) return false;
  // "☕️ Pret A Manger" over "You spent £4.45": the picture is no part of the name.
  const bare = (name: string): string => name.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  // "ASOS" over "Refund of £32.00 received", "MIA Plăți Instant" over "You received 300 lei from Elena C.".
  if (parsed.type === 'income') return !(/(?:^|:)refund:/.test(parsed.bestEffort?.format ?? '') && (isBrandName(above, getActiveCountry()) || tradesOf(above).length > 0)) && !tellsReaderOfMoney(text, above);
  // "TfL" over "£22.00 paid to TfL Travel Charge", "Rent" over "You sent $1,450.00 to NORTH APARTMENTS": the name in full, and what it was for.
  if (isBillsName(above, text) || (bare(above).length > 2 && bare(parsed.merchant).startsWith(`${bare(above)} `))) return false;
  if (bare(parsed.merchant) !== bare(above)) return true;
  // "Anna" over "£24.99 at Tesco", and not "Tesco" over "£24.99 on Barclays": the text by itself has another shop.
  const other = alone(text)?.merchant.trim().toLowerCase();
  if (other?.startsWith(`${bare(above)} `)) return false;
  const at = other && other !== bare(above) ? text.toLowerCase().indexOf(other) : -1;
  return at > 0 && !isFinanceAppName(text.slice(at, at + other!.length)) &&
    /(?<!\p{L})(?:at|to|@|bei|chez|à|au|en|a|da|em|no|na|bij|aan|hos|til|till|w|u|v|в|у|на)\s+$/iu.test(text.slice(0, at));
}
/** Five or six digits are leased by name in the United States and Canada: "Wells Fargo: You sent …" from 93557 is no imitation. */
const isLeasedByTheBank = (sender: string, text: string): boolean => /^(?:US|CA)$/.test(getActiveCountry() ?? '') && /^\d{5,6}$/.test(sender) && opensWithABank(text);
/** A record as the reader that knows every country gets it: who wrote it, and what of a notice's heading belongs to the text. */
function toldOf(envelope: LocalMessageEnvelope): { notice: boolean; trimmed: string; sender: string; text: string; above: string | null; channel: AlertChannel | undefined } {
  // The person chose the app whose notices come here, as on Android: the iPhone does not say which one wrote, and only
  // what needs its name (whose card it was, a share price in a broker's app) stays unread.
  const notice = envelope.source === 'notification';
  const trimmed = notice ? '' : envelope.sender.trim();
  const sender = notice ? AN_APP : trimmed === '' || ABSENT_SENDER_RE.test(trimmed) ? '' : envelope.sender;
  // "Bạn đã thanh toán 249.000đ …" over "Không chia sẻ mã OTP …": the small print below makes no title of the line above it.
  const written = notice ? withoutGeneralNotes(envelope.text).trimEnd() : envelope.text;
  const { text: parts, above } = notice ? noticeParts(written, isFinanceAppName) : { text: envelope.text, above: null };
  // Android hands title and text over in one line, and the same notice has to read the same here.
  const text = above && parts.startsWith(`${above}\n`) ? `${above} ${parts.slice(above.length).trimStart()}` : parts;
  // "Amex" over "We received a payment on your account ending in X1007": the title says whose notice it is.
  const heading = notice ? envelope.text.split('\n', 1)[0].trim() : '';
  // "EDEKA" over "Du hast 23,47 € bezahlt.": the name above is the shop's, as on Android.
  const channel = notice ? { kind: 'app' as const, ...(isFinanceAppName(heading) ? { own: heading } : above && text.startsWith(above) ? { title: above } : {}) } : undefined;
  return { notice, trimmed, sender, text, above, channel };
}
/** The day, the time and the identity a record gives its row. A notice's names one observation in the queue, never the bank's own event (parseLocalMessageRecord). */
const cameAs = (envelope: LocalMessageEnvelope, observedAt: number, date: string | null | undefined) => ({
  date: date ?? toISODate(new Date(observedAt)),
  smsTs: observedAt,
  channel: envelope.source === 'notification' ? 'push' as const : 'inbox' as const,
  ...(envelope.source === 'notification' ? { notificationObservationId: envelope.id } : {
    ...(SHA256_EVENT_ID_RE.test(envelope.id) ? { sourceEventId: envelope.id } : {}),
    ...(UUID_RE.test(envelope.id) ? { messageObservationId: envelope.id } : {}),
  }),
});
const unprovenOutcome = (envelope: LocalMessageEnvelope, observedAt: number, parsed: ParsedSms, sender: string): Extract<LocalMessageParseOutcome, { kind: 'parsed' }> => {
  const notice = envelope.source === 'notification';
  const { raw: _raw, sender: _sender, ...structured } = parsed as ParsedSms & { sender?: unknown };
  const balanceKey = notice ? undefined : captureBalanceKey(_raw);
  return {
    kind: 'parsed',
    market: null,
    row: {
      ...structured,
      ...(balanceKey ? { captureBalanceKey: balanceKey } : {}),
      transferEvidence: buildTransferEvidence({ ...parsed, sender: notice ? '' : sender }, !notice),
      ...cameAs(envelope, observedAt, structured.date),
    },
    milestone: 'financial',
  };
};
function unprovenMessageRow(
  envelope: LocalMessageEnvelope,
  observedAt: number,
  session: LaunchAlertSession,
  inspection: ReturnType<LaunchAlertSession['inspect']>,
): Extract<LocalMessageParseOutcome, { kind: 'parsed' }> | null {
  const { notice, trimmed, sender, text, above, channel } = toldOf(envelope);
  // The iPhone Messages automation runs for EVERY text — iMessages, people
  // saved as contacts ("Mom", "John Smith"), phone numbers, e-mail handles —
  // which Android's SMS scan never hands this policy. A present sender must
  // be a bank's or a wallet's (isFinanceTextSender). A forwarded body never
  // auto-adds, from anyone, nor does a call-this-number lure, except under a
  // header only the bank can use, or a bank's name over the reader's own card
  // or account: banks from India to the US end every alert with "Not you? Call
  // 1800…", and a fake one does not know the digits. The rest waits in Review.
  if (!notice && sender !== '' && !isFinanceTextSender(trimmed, envelope.text)) return null;
  if (FORWARDED_BODY.test(envelope.text) ||
    (!notice && CALL_A_NUMBER_LURE.test(envelope.text) && !isUnforgeableSmsSender(trimmed, getActiveCountry()) && !isLeasedByTheBank(trimmed, envelope.text) && !(sender !== '' && tellsOwnAccount(envelope.text)))) return null;
  // "TRAN S/ 25.00" with "A ****123" below it: a first line that tells the sum is no title, and the lines are read as they stand.
  const read = session.parseUnproven(text, sender,
    sender === envelope.sender ? inspection : session.inspect(text, sender), observedAt, null, channel) ??
    (above && text !== envelope.text && HOLDS_A_SUM.test(above) ? session.parseUnproven(envelope.text, sender, session.inspect(envelope.text, sender), observedAt, null, { kind: 'app' }) : null);
  const parsed = read && asCheckableCardBill(read);
  // A row without the marker was read by a bank's own certified layout (gulf-neighbour-alerts.ts), as on Android.
  if (!parsed || parsed.kind !== 'transaction' || shouldReviewParsedIncome(parsed)) return null;
  if (above && toldBySomebody(envelope.text, above, parsed, (part) =>
    session.parseUnproven(part, sender, session.inspect(part, sender), observedAt, null, { kind: 'app' }))) return null;
  return unprovenOutcome(envelope, observedAt, parsed, sender);
}

type ConfirmedLayouts = ReturnType<typeof createConfirmedLayoutSession>;
/** The message as its layout is compared (confirmed-layout-session.ts): under the name of its sender or of the app above it, or, where the iPhone names nobody, under the reader's own card or account. */
const layoutSourceOf = (envelope: LocalMessageEnvelope, observedAt: number): LayoutSource => {
  const { notice, sender, text, channel } = toldOf(envelope);
  return { source: text, sender, observedAt, channel, author: notice ? { kind: 'app', app: channel?.own ?? '' } : sender ? { kind: 'text', sender } : { kind: 'unsigned' } };
};
/** A record outside the UAE and Saudi Arabia whose text can carry a layout. A forwarded message is someone else's alert. */
const recordWithLayout = (serialized: string, now: Date, expectedMarket: 'AE' | 'SA' | null): NonNullable<ReturnType<typeof decodeLocalMessageEnvelope>> | null => {
  const decoded = expectedMarket === null ? decodeLocalMessageEnvelope(serialized, now.getTime()) : null;
  return !decoded || decoded.envelope.source === 'apple-pay' || FORWARDED_BODY.test(decoded.envelope.text) ||
    (decoded.envelope.source === 'message' && isUaeAdvertisingSender(decoded.envelope.sender)) ? null : decoded;
};
/** A record worded like one the person confirmed in Review is added as they said, marked "Auto-added — check", before any rule reads it. Null for every other. */
export async function parseLocalMessageRecordConfirmed(
  serialized: string,
  now: Date,
  expectedMarket: 'AE' | 'SA' | null,
  layouts: Pick<ConfirmedLayouts, 'read'>,
  cancelled?: () => boolean,
): Promise<LocalMessageParseOutcome | null> {
  const decoded = recordWithLayout(serialized, now, expectedMarket);
  if (!decoded) return null;
  const { envelope, observedAt } = decoded;
  try {
    const told = layoutSourceOf(envelope, observedAt);
    const row = await layouts.read(told);
    // Balances that contradict this layout keep the record on the ordinary route.
    if (!row || await createTemplateInductionSession({ currency: pinnedLedgerCurrencyCode(), country: getActiveCountry(), cancelled })
      .vetoes(envelope.text, told.author.kind === 'text' ? envelope.sender.trim() : null, observedAt)) return null;
    return cancelled?.() ? null : unprovenOutcome(envelope, observedAt, row, told.sender);
  } catch { return null; }
}
/** A question keeps the layout of its message, so that the answer can teach it. */
export async function withRecordLayout(
  serialized: string,
  now: Date,
  expectedMarket: 'AE' | 'SA' | null,
  layouts: Pick<ConfirmedLayouts, 'draft'>,
  outcome: LocalMessageParseOutcome,
): Promise<LocalMessageParseOutcome> {
  if (outcome.kind !== 'review' || !isUniversalReviewAlert(outcome.item)) return outcome;
  const decoded = recordWithLayout(serialized, now, expectedMarket);
  const layout = decoded && await layouts.draft(layoutSourceOf(decoded.envelope, decoded.observedAt));
  return layout ? { ...outcome, item: { ...outcome.item, layout } } : outcome;
}

/** Parse one native queue record without returning Message text or sender. */
export function parseLocalMessageRecord(
  serialized: string,
  now: Date,
  expectedMarket: 'AE' | 'SA' | null,
  session: LaunchAlertSession,
): LocalMessageParseOutcome {
  const nowMs = now.getTime();
  if (!Number.isFinite(nowMs)) return { kind: 'invalid', milestone: 'none' };
  const decoded = decodeLocalMessageEnvelope(serialized, nowMs);
  if (!decoded) return { kind: 'invalid', milestone: 'none' };
  const { envelope, observedAt } = decoded;
  if (envelope.source === 'apple-pay') return parseLocalApplePayRecord(serialized, now);
  const isNotification = envelope.source === 'notification';
  const attribution = isNotification ? null : attributeIosBankSender(envelope.sender);
  const routedMarket = localRecordMarket(envelope, attribution);
  if (routedMarket !== expectedMarket) {
    return { kind: 'invalid', milestone: 'none' };
  }
  // A UAE advertising sender ("AD-ADCB") is never a movement and never a
  // Review card, on either platform (auto-import.ts isUaeAdvertisingSender).
  if (!isNotification && isUaeAdvertisingSender(envelope.sender)) {
    return { kind: 'ignored', market: expectedMarket, milestone: 'none' };
  }

  try {
    // This consumes every currency while refusing only explicit personal chat.
    // Do not gate unknown bank formats on a generic-context vocabulary: real
    // compact field lists can lack those words and still carry sound evidence.
    if (hasPersonalMessagePrefix(envelope.text, isNotification && expectedMarket === null ? AN_APP : envelope.sender)) {
      return { kind: 'ignored', market: expectedMarket, milestone: 'none' };
    }
    const inspection = session.inspect(envelope.text, envelope.sender);
    // Outside the UAE and Saudi Arabia a finished payment is read first, as on Android: the best-effort policy keeps
    // its own guard against codes, offers and refusals, and "Pay later?" behind a purchase does not undo it.
    const unprovenNotice = isNotification && expectedMarket === null ? unprovenMessageRow(envelope, observedAt, session, inspection) : null;
    if (unprovenNotice) return unprovenNotice;
    // Apply the same push promotion/non-posting policy as Android before a
    // permissive transaction grammar can mistake an offer for actual money.
    // Reuse this source-free decision on refusal; source text is never retained.
    const notificationDecision = isNotification ? inspectSourceFreeRefusedAlert({
      source: envelope.text,
      sender: envelope.sender,
      observedAt,
      channel: 'push',
      session,
      existingInspection: inspection,
    }) : undefined;
    if (notificationDecision?.kind === 'declined' && notificationDecision.reason === 'security-challenge') {
      return { kind: 'ignored', market: expectedMarket, milestone: 'none' };
    }
    if (notificationDecision?.kind === 'declined' ||
      (notificationDecision?.kind === 'ignored' && notificationDecision.reason !== 'unrecognized')) {
      return sanitizedRefusal(envelope, observedAt, expectedMarket, session, inspection, notificationDecision);
    }
    if (expectedMarket === null) {
      const unproven = isNotification ? null : unprovenMessageRow(envelope, observedAt, session, inspection);
      return unproven ?? sanitizedRefusal(envelope, observedAt, null, session, inspection, notificationDecision);
    }
    if (!isNotification && couldBeAPerson(envelope.sender, envelope.text)) {
      return sanitizedRefusal(envelope, observedAt, expectedMarket, session, inspection, notificationDecision);
    }
    // The person chose the app whose notices come here: money that came in needs no other proof of who told of it.
    const parsed = session.parse(
      envelope.text,
      isNotification ? AN_APP : envelope.sender,
      inspection,
      expectedMarket,
      observedAt,
      isNotification ? { kind: 'app', heading: noticeParts(envelope.text, isFinanceAppName).above ?? undefined } : undefined,
    );
    if (!parsed) {
      return sanitizedRefusal(envelope, observedAt, expectedMarket, session, inspection, notificationDecision);
    }
    // Keep the non-posting Review alternative until the queue can prove the
    // account identities, currency and replay status against the live ledger.
    // Some account-side templates parse as transfers rather than card receipts.
    const evidence = isNotification && !parsed.bestEffort && (parsed.kind === 'cardPayment' ||
      (parsed.kind === 'transaction' && parsed.transferHint && parsed.type === 'expense'))
      ? iosRepaymentEvidence(envelope.text, parsed, observedAt) : null;
    // A row with the check marker settles no statement and can be undone, so it needs neither endpoint.
    const bankRepayment = parsed.kind === 'transaction' && parsed.transferHint && !parsed.bestEffort &&
      parsed.type === 'expense' && (parsed.merchant === 'Card payment' || parsed.cardPaymentSide === 'debit');
    if (isNotification && (parsed.kind !== 'transaction' || evidence || bankRepayment)) {
      const event = parsedObligationReviewEvent(evidence || bankRepayment ? {
        ...parsed, kind: 'cardPayment', cardPaymentSide: evidence?.side ?? 'debit',
        card: evidence ? { kind: 'credit', last4: evidence.cardLast4 } : parsed.card,
      } : parsed);
      const item = event ? prepareUniversalReviewAlert({
        ...localReviewIdentity(envelope.id), observedAt, channel: 'push', event,
      }) : null;
      if (item) return {
        kind: 'review', market: expectedMarket, item, milestone: 'none',
        ...(evidence ? { repayment: { ...evidence, id: envelope.id.toLowerCase(), observedAt,
          date: parsed.date ?? toISODate(new Date(observedAt)), amountFils: parsed.amountFils, currency: parsed.currency } } : {}),
      };
      return sanitizedRefusal(envelope, observedAt, expectedMarket, session, inspection, notificationDecision);
    }
    if (shouldReviewParsedIncome(parsed)) {
      // Asked again knowing the row: the decision above was made before the parser read this alert.
      const refusal = sanitizedRefusal(envelope, observedAt, expectedMarket, session, inspection, undefined, true);
      if (refusal.kind === 'review') return refusal;
    }

    const parsedWithEphemeralSender = parsed as ParsedSms & { sender?: unknown };
    const {
      raw: _raw,
      sender: _sender,
      ...structured
    } = parsedWithEphemeralSender;
    // A record staged without a sender (the automation placeholder, the
    // notification lane) leaves the one bank the body names as its only bank
    // identity. A real sender reaches here only when it names a launch bank.
    const bankHint = structured.bankHint ?? bankFromSender(envelope.sender)?.name ??
      attribution?.bankHint ??
      withMarketPackForParsing(expectedMarket, () => soleBankNamedInText(envelope.text)?.name) ??
      undefined;
    if (attribution && canonicalBankId(bankHint ?? '') !== attribution.bankId) {
      return { kind: 'invalid', milestone: 'none' };
    }
    // Notification setup does not establish an issuer, and the planner never
    // fills it from the person's single known-bank answer (import-plan.ts):
    // the card's own digits find the account. The person chose the app, so
    // only a name above the notice that is somebody's keeps it in Review.
    if (isNotification && canonicalBankId(bankHint ?? '') === null) {
      const { above } = noticeParts(envelope.text, isFinanceAppName);
      if (above && toldBySomebody(envelope.text, above, parsed, (part) => session.parse(part, AN_APP, session.inspect(part, envelope.sender), expectedMarket, observedAt, { kind: 'app' }))) {
        return sanitizedRefusal(envelope, observedAt, expectedMarket, session, inspection, notificationDecision);
      }
    }
    // The bank sending a debit SMS need not have issued the destination
    // card. Resolve its two masked endpoints before normal account routing.
    const messagePayment = !isNotification && parsed.transferHint && bankHint &&
      (parsed.kind === 'cardPayment' || bankRepayment)
      ? iosRepaymentEvidence(envelope.text, parsed, observedAt) ??
        iosRepaymentEvidence(`${bankHint}: ${envelope.text}`, parsed, observedAt) : null;
    const repaymentDebit = messagePayment?.side === 'debit' && messagePayment.fundingBank &&
      canonicalBankId(messagePayment.fundingBank) === canonicalBankId(bankHint ?? '') ? messagePayment : undefined;
    // A failed endpoint check must never let the generic SMS resolver
    // manufacture a card at the paying bank.
    if (!isNotification && !repaymentDebit && (bankRepayment ||
        (parsed.kind === 'cardPayment' && parsed.cardPaymentSide === 'debit' &&
          /\b(?:debited|deducted)\s+from\b/i.test(envelope.text)))) {
      const event = parsedObligationReviewEvent({ ...parsed, kind: 'cardPayment', cardPaymentSide: 'debit' });
      const item = event ? prepareUniversalReviewAlert({
        ...localReviewIdentity(envelope.id), observedAt, channel: 'inbox', event,
      }) : null;
      return item ? { kind: 'review', market: expectedMarket, item, milestone: 'none' } :
        sanitizedRefusal(envelope, observedAt, expectedMarket, session, inspection);
    }
    const balanceKey = !isNotification && !repaymentDebit && parsed.kind === 'transaction'
      ? captureBalanceKey(_raw) : undefined;
    const row: ScannedSms = {
      ...structured,
      ...(balanceKey ? { captureBalanceKey: balanceKey } : {}),
      // Capture only masked endpoints/reference before the body is discarded.
      // Import planning downgrades this if local source routing is ambiguous.
      transferEvidence: buildTransferEvidence({ ...parsed, bankHint, sender: envelope.sender }, !isNotification),
      ...(bankHint ? { bankHint } : {}),
      ...(messagePayment?.reference && (repaymentDebit || messagePayment.side === 'receipt')
        ? { repaymentReference: messagePayment.reference } : {}),
      ...(repaymentDebit ? {
        kind: 'cardPayment' as const, cardPaymentSide: 'debit' as const,
        merchant: `Card •${repaymentDebit.cardLast4} payment`, bankHint: repaymentDebit.issuer,
        // An available balance attributed to the bank cannot rebase a card.
        snapshotFils: null, snapshotKind: null, transferEvidence: undefined,
      } : {}),
      // Receipt time dates a transaction, never an unstated card deadline.
      date: structured.kind === 'cardStatement' ? structured.date : structured.date ?? toISODate(new Date(observedAt)),
      smsTs: observedAt,
      channel: isNotification ? 'push' : 'inbox',
      market: expectedMarket,
      // Notification UUIDs identify queue observations, not bank events. Keep
      // them as ACK/review/decline receipts only; financial rows use existing push
      // time/merchant/instrument dedupe, including repeated OS notifications.
      // Only SHA-256(Message GUID) names a retained Apple Message. A Message
      // staged under a queue UUID (Apple withheld the GUID or its date, or the
      // automation passed plain text) is an observation like a notification:
      // without a history identity it is keyed `s{time}-{amount}` and stays
      // open to the same-event rule, so the History import copy of the same
      // Message (its GUID and real date, seconds apart) merges with it.
      ...(!isNotification && SHA256_EVENT_ID_RE.test(envelope.id) ? { sourceEventId: envelope.id } : {}),
      // The queue delivers each such Message once. Its UUID is kept only as a
      // durable "one live observation" marker so dedupe never folds a second
      // genuine identical purchase into it and binds it one-to-one to History.
      ...(!isNotification && UUID_RE.test(envelope.id) ? { messageObservationId: envelope.id } : {}),
      ...(isNotification ? { notificationObservationId: envelope.id } : {}),
    };
    return {
      kind: 'parsed',
      market: expectedMarket,
      row,
      ...(repaymentDebit ? { repaymentDebit } : {}),
      milestone: 'financial',
    };
  } catch {
    return { kind: 'invalid', milestone: 'none' };
  }
}
