import { canonicalCaptureSourceKey, isUnboundAndroidSourceKey, isUsableCaptureSourceIdentity, liveMessageIdOf } from '@/lib/capture-source-identity';
import type { CaptureInstrument, CaptureSource, StatementOccurrence, Transaction, TransactionType } from '@/lib/types';

/**
 * Deciding whether a parsed message is one the ledger already has.
 *
 * This lives apart from auto-import.ts because that file imports react-native
 * and so cannot be tested — and this is the logic where being wrong shows up
 * as the user's salary appearing twice.
 *
 * There are three fingerprints and they answer different questions, because
 * the same real transaction can reach us through three capture channels:
 *
 *   inbox     the SMS provider's copy, stamped with when it stored the message
 *   delivery  the broadcast receiver's copy of the SAME SMS, stamped with the
 *             timestamp the carrier wrote into the PDU — seconds apart
 *   push      the bank's own app notification about the same event, in
 *             completely different words
 *
 * A fingerprint built out of the timestamp cannot see that the first two are
 * one message, and a fingerprint built out of the title cannot see that the
 * third is the same event. Hence three.
 */

/**
 * A ledger row promoted from an Apple Pay (Wallet) review.
 *
 * Wallet's observation UUID is not the bank's message identity, and the row's
 * title/account/date are explicit user decisions. Such a row may only ever be
 * matched by its exact receipt identity; import-plan binds it to a later bank
 * SMS under its own strict one-to-one rule. Generic title, cross-channel,
 * statement and hydration heuristics must never pair or delete it.
 */
export const APPLE_PAY_REVIEW_SOURCE_KEY = /^apple_pay_review_source_[a-f0-9]{32}$/;
export function isApplePayWalletRow(t: Pick<Transaction, 'source' | 'smsKey'>): boolean {
  return t.source === 'sms' && typeof t.smsKey === 'string' && APPLE_PAY_REVIEW_SOURCE_KEY.test(t.smsKey);
}

/** Message text reduced to what two captures of the same SMS must agree on. */
export function bodyPrint(body: string): string {
  return body.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * An explicit transaction clock at SECOND precision — the same source as the
 * Android re-post guard (NotificationRepostIdentity.TRANSACTION_DATETIME_RE)
 * and auto-import's CARRIER_DUPLICATE_DATETIME_RE; kotlin-regex.test.js pins
 * all three byte-for-byte. Minute precision is refused on purpose: a terminal
 * double-tap inside one minute is two real charges with identical text.
 */
export const CAPTURE_EVENT_CLOCK_RE = /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\s+\d{1,2}:\d{2}:\d{2}\b/;
const CAPTURE_EVENT_CLOCKS = new RegExp(CAPTURE_EVENT_CLOCK_RE.source, 'g');
const CAPTURE_EVENT_MONEY_BEFORE =
  /(?<![\p{L}\p{N}])(aed|dhs?|sar|sr|qar|kwd|bhd|omr|egp|inr|pkr|php|usd|eur|gbp|cad|aud|jpy|cny|chf|try|ghs|د\.إ|ر\.س|درهم|ريال)\s*([0-9][0-9,]*(?:\.[0-9]+)?)/gu;
const CAPTURE_EVENT_MONEY_AFTER = /(?<![0-9.,])([0-9][0-9,]*(?:\.[0-9]+)?)\s*(د\.إ|ر\.س|درهم|ريال)/gu;
const CAPTURE_EVENT_IDENTITY = /^e1:([0-9a-f]{16}):([0-9a-f]{16}|-)$/;

/** NFKC, ASCII digits, no invisible format characters, single spaces, lower case. */
function normalizeAlertText(value: string): string {
  return value.normalize('NFKC')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
    .replace(/٫/g, '.')
    .replace(/٬/g, ',')
    .replace(/\p{Cf}+/gu, '')
    .replace(/[\s\p{Z}]+/gu, ' ')
    .trim()
    .toLowerCase();
}

function canonicalAlertNumber(value: string): string {
  let number = value.replace(/,/g, '');
  if (number.includes('.')) number = number.replace(/0+$/, '').replace(/\.$/, '');
  number = number.replace(/^0+/, '');
  return !number || number.startsWith('.') ? `0${number}` : number;
}

function canonicalAlertCurrency(value: string): string {
  if (value === 'dh' || value === 'dhs' || value === 'د.إ' || value === 'درهم') return 'aed';
  if (value === 'sr' || value === 'ر.س') return 'sar';
  return value;
}

/** 64-bit non-cryptographic digest (cyrb53-style, two 32-bit lanes) as 16 hex. */
function alertDigest(value: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < value.length; i++) {
    const ch = value.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

/**
 * The bank event an alert describes, independent of when it was delivered.
 *
 * A bank app can post one alert several times (an owner's ADCB app posted
 * the same charge three times, minutes apart). Each copy's capture key is
 * `s{postTime}-{amount}`, and the push↔push title rule stops at two minutes,
 * so a copy that slipped past the native re-post guard became a second row.
 * When the alert text states its own transaction clock to the second, that
 * clock plus the parsed money and card IS the event, whatever the delivery
 * time: `e1:<core>:<extra>`, where
 *
 *   core  = bank identity | card last4 | direction | currency | amount |
 *           every explicit clock with seconds
 *   extra = the alert's remaining money figures (typically the available
 *           balance or limit), `-` when it states none
 *
 * Both parts are opaque digests: the identity is only ever compared for
 * equality and must not add readable balances to the ledger or backups.
 * Undefined — no identity, old behaviour — without a clock at second
 * precision, a stated bank and card, or local source text.
 */
export function captureEventIdentity(input: {
  raw?: string;
  amountFils: number;
  type: TransactionType;
  currency?: string;
  captureInstrument?: CaptureInstrument;
}): string | undefined {
  const instrument = input.captureInstrument;
  if (typeof input.raw !== 'string' || !instrument?.bankIdentity || !/^\d{4}$/.test(instrument.last4) ||
    !Number.isSafeInteger(input.amountFils) || input.amountFils <= 0) return undefined;
  const surface = normalizeAlertText(input.raw);
  const clocks = new Set<string>();
  for (const match of surface.matchAll(CAPTURE_EVENT_CLOCKS)) {
    const [d, m, y, hh, mm, ss] = match[0].split(/[^0-9]+/).map(Number);
    // Batch stamps and ambiguous AM/PM clocks cannot prove a unique charge.
    if ((hh === 0 && mm === 0 && ss === 0) || (hh === 23 && mm === 59 && ss === 59) ||
      hh > 23 || mm > 59 || ss > 59 || d < 1 || d > 31 || m < 1 || m > 12 ||
      /^\s*[ap]\.?m\.?\b/.test(surface.slice((match.index ?? 0) + match[0].length))) return undefined;
    clocks.add(`${d}/${m}/${y < 100 ? y + 2000 : y} ${hh}:${mm}:${ss}`);
  }
  if (clocks.size !== 1) return undefined;
  const money: { at: number; token: string }[] = [];
  for (const match of surface.matchAll(CAPTURE_EVENT_MONEY_BEFORE)) {
    money.push({ at: match.index ?? 0, token: `${canonicalAlertCurrency(match[1])}:${canonicalAlertNumber(match[2])}` });
  }
  for (const match of surface.matchAll(CAPTURE_EVENT_MONEY_AFTER)) {
    money.push({ at: match.index ?? 0, token: `${canonicalAlertCurrency(match[2])}:${canonicalAlertNumber(match[1])}` });
  }
  money.sort((a, b) => a.at - b.at);
  // The first figure is the charge, already held to by amountFils; the rest
  // is what a same-second repeat cannot share and a truncated copy may lack.
  const others = [...new Set(money.slice(1).map((m) => m.token).filter((t) => t !== money[0]?.token))].sort();
  const core = [instrument.bankIdentity, instrument.last4, input.type, input.currency ?? '', input.amountFils,
    [...clocks].sort().join(',')].join('|');
  return `e1:${alertDigest(core)}:${others.length ? alertDigest(others.join(',')) : '-'}`;
}

/** The same bank event: equal core, and equal remaining money unless one side states none. */
export function sameCaptureEvent(a: string | undefined, b: string | undefined): boolean {
  const x = a ? CAPTURE_EVENT_IDENTITY.exec(a) : null;
  const y = b ? CAPTURE_EVENT_IDENTITY.exec(b) : null;
  return !!x && !!y && x[1] === y[1] && (x[2] === '-' || y[2] === '-' || x[2] === y[2]);
}

/**
 * Both alerts state their event, and they are different events: another
 * clock/amount/card, or the same one with different remaining money (a
 * same-second repeat). Used only between two copies from the SAME bank app,
 * whose clocks come from one generator; an SMS and a push may stamp one event
 * a few seconds apart, so this is never a veto across channels.
 */
export function distinctCaptureEvents(a: string | undefined, b: string | undefined): boolean {
  const x = a ? CAPTURE_EVENT_IDENTITY.exec(a) : null;
  const y = b ? CAPTURE_EVENT_IDENTITY.exec(b) : null;
  return !!x && !!y && !(x[1] === y[1] && (x[2] === '-' || y[2] === '-' || x[2] === y[2]));
}

/** Day, amount and name — the everyday duplicate check. */
function dedupeKey(date: string, amountFils: number, title: string): string {
  return `${date}|${amountFils}|${title.toLowerCase()}`;
}

/**
 * Day, amount and direction — everything a push notification can be held to,
 * since it words the same event differently from the SMS about it.
 */
function crossChannelKey(date: string, amountFils: number, type: string): string {
  return `${date}|${amountFils}|${type}`;
}

/**
 * Titles a capture can carry that name no merchant at all.
 *
 * A bank push often says only "Card purchase"; the SMS about that same charge
 * says "COSTA COFFEE". Those two legitimately describe one event, which is why
 * the cross-channel fingerprint drops the title. But dropping it entirely made
 * every AED 25 charge within two minutes of another AED 25 charge the same
 * event, and the loser was deleted rather than shown — so the title is ignored
 * only when one side does not state one.
 */
/** Words a bank prints for a transfer, in its alerts and statement descriptors. */
/** FAB's two alerts of one transfer arrive about a second apart. */
const TRANSFER_ALERT_PAIR_MS = 10_000;
const TRANSFER_WORDING = /(?<![\p{L}\p{N}])(?:transfers?|remittance|trf|ft|wire|ipp|iban|swift)(?![\p{L}\p{N}])|حوالة|تحويل/iu;

const GENERIC_CAPTURE_TITLES = new Set([
  'card purchase',
  'card transaction',
  'purchase',
  'transaction',
  // Below this line: sms-parser's STRUCTURAL_TITLES, lowercased — every title
  // the parser assigns from the SHAPE of a message rather than from a merchant
  // it read. The salary SMS says "Incoming transfer" and the bank's push about
  // it says "Salary credited"; neither names a party, so neither can be
  // compared to one.
  //
  // Restated rather than imported ON PURPOSE: this module has no dependencies
  // beyond types, which db.test.js asserts by loading it with a require() that
  // throws. import-plan.test.js pins the two lists in sync instead. Drift here
  // fails safe — a title that stops being treated as generic under-merges, and
  // a visible duplicate is always better than a charge that disappears.
  'atm withdrawal',
  'bank fee',
  'annual card fee',
  'annual bank fee',
  'account maintenance fee',
  'service charge',
  'overlimit fee',
  'insufficient balance fee',
  'late payment fee',
  'overdraft fee',
  'vat fee',
  'cash deposit',
  'cheque',
  'parking',
  'outgoing transfer',
  'incoming transfer',
  'refund',
  'credit reversal',
  'invoice payment',
  'inward remittance',
  'bank transfer',
  'own account transfer',
  'card payment',
  'payment',
  'account debit',
  'telegraphic transfer',
  'outward remittance',
  'mobile recharge',
]);

/**
 * Whether a push title and an SMS title can be describing one merchant.
 *
 * Deliberately generous in one direction only: the two channels truncate the
 * same trade name differently ("The One" / "The One Home"), so a whole-word
 * prefix counts, but two names that share no prefix are two merchants and
 * must stay two rows.
 */
export function sameMerchantCapture(a: string, b: string): boolean {
  const x = a.trim().toLowerCase();
  const y = b.trim().toLowerCase();
  if (!x || !y) return true;
  if (x === y) return true;
  if (GENERIC_CAPTURE_TITLES.has(x) || GENERIC_CAPTURE_TITLES.has(y)) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return long.startsWith(`${short} `);
}

export type CaptureChannel = 'inbox' | 'delivery' | 'push';

export interface DuplicateCandidate {
  /** Stored user decisions survive replay of their authoritative source row. */
  userEdited?: boolean;
  titleEdited?: boolean;
  date: string;
  amountFils: number;
  title: string;
  type: TransactionType;
  /** Ephemeral retained source evidence for an evidenced parser correction. */
  raw?: string;
  /** `s{timestamp}-{amount}`, when the message carried a timestamp. */
  smsKey?: string;
  /** Capture time, independent of the channel-specific SMS fingerprint. */
  ts?: number;
  /** Parsed second-precision event time; different instants veto loose matches. */
  textClock?: number;
  channel?: CaptureChannel;
  /** The app of a notice, where it is known. Not that of a UAE or Saudi bank, whose alerts keep their own rules. */
  app?: string;
  /** Structured ingest provenance; PDF/CSV are statement rows. */
  captureSource?: CaptureSource;
  /**
   * Opaque id of the one statement upload a PDF/CSV row came from. Rows of the
   * same upload are never duplicates of each other (a statement lists a
   * genuine repeat twice); rows of different uploads are matched one-to-one.
   */
  statementImportId?: string;
  /** Stable zero-based row within a validated statement file. */
  statementRowIndex?: number;
  statementOccurrences?: Transaction['statementOccurrences'];
  /** Bank identity a statement named for itself, when it named one. */
  statementBank?: string;
  transferEvidence?: Transaction['transferEvidence'];
  /** Resolved account/card. Required for high-confidence settlement pairing. */
  accountId?: string;
  captureInstrument?: CaptureInstrument;
  eventKind?: 'transaction' | 'cardPayment';
  /** Which bank alert described the card settlement. Opposite sides are one event. */
  cardPaymentSide?: 'debit' | 'receipt';
  /** Proven funding endpoint. Equal card, amount and time cannot override a conflict. */
  cashOutAccountId?: string;
  /** Set only for rows already in the ledger, so a later SMS can replace them. */
  id?: string;
  /** A phone wallet's own notice of a tap (wallet-tap-pairs.ts). */
  walletTap?: boolean;
  /** The bank's alert has found its tap. */
  walletTapTs?: number;
  /**
   * One GUID-less iOS live Message (queue-UUID observation). Never merged with
   * another live observation; bound to at most one History copy.
   */
  liveObservation?: boolean;
  /** captureEventIdentity() of the alert, when its text stated a clock with seconds. */
  eventIdentity?: string;
  captureBalanceKey?: string;
  /**
   * Post-transaction balance/limit the alert itself stated (minor units).
   * Ephemeral batch evidence: two otherwise identical alerts that state
   * DIFFERENT balances are two movements ("AED 5,000.00 debited … balance
   * 161,447.88", then "… 156,447.88" a minute later), never one re-delivery.
   */
  statedBalanceFils?: number;
  /** Available credit or a text-only amount cannot be compared to a ledger balance. */
  alertOnlyBalance?: boolean;
  /**
   * Transfer facts for pairing FAB's two alerts of one transfer (see
   * ambiguousTransferPairs): the source said "account/card"
   * (sourceKindAmbiguous), and the counterparty the alert named, if any.
   */
  transferSourceAmbiguous?: boolean;
  transferCounterparty?: { last4?: string; name?: string };
}

/**
 * A message identity a stored row absorbed (Transaction.absorbedSmsKeys):
 * canonical, and complete with no clock beside it. A notice or a live copy
 * has no id of its own, only its clock and amount: "s1763100000000-2500".
 */
// `[t]` (not `t(`) keeps the import-time translation contract's scanner quiet.
const ABSORBED_SOURCE_KEY = /^(?:h(?:[a-f0-9]{64}|a(?:0|[1-9]\d{0,39})[t](?:0|[1-9]\d{0,15}))|s\d{10,16}-[1-9]\d{0,15})$/;
export const MAX_ABSORBED_SOURCE_KEYS = 8;
/** The name under which a row remembers a message that told of it. */
export function toldSourceKey(smsKey: string | undefined, ts: number | undefined): string | undefined {
  if (!smsKey || !isUsableCaptureSourceIdentity(smsKey, ts)) return undefined;
  const key = canonicalCaptureSourceKey(smsKey, ts);
  return ABSORBED_SOURCE_KEY.test(key) ? key : undefined;
}
/** Only a message that can be read again. */
export function absorbableSourceKey(smsKey: string | undefined, ts: number | undefined): string | undefined {
  const key = toldSourceKey(smsKey, ts);
  return key?.startsWith('h') ? key : undefined;
}
export const validAbsorbedSourceKeys = (keys: unknown): string[] =>
  Array.isArray(keys)
    ? keys.slice(0, MAX_ABSORBED_SOURCE_KEYS).filter((key): key is string => typeof key === 'string' && ABSORBED_SOURCE_KEY.test(key))
    : [];

/**
 * What the row's message said. The person may have corrected the amount since:
 * "4.50", with the tip 5.40. Rows corrected before `announcedFils` was kept
 * still say it in a key of clock and amount.
 */
export const announcedAmount = (row: Pick<Transaction, 'amountFils' | 'announcedFils' | 'userEdited' | 'smsKey'>): number =>
  row.announcedFils ?? (row.userEdited ? Number(/^s\d+-([1-9]\d*)$/.exec(row.smsKey ?? '')?.[1] ?? row.amountFils) : row.amountFils);
/** Whether an alert of this amount can be about the row. */
export const saidAmount = (row: Parameters<typeof announcedAmount>[0], amountFils: number): boolean =>
  row.amountFils === amountFils || announcedAmount(row) === amountFils;

/** A payment typed in by hand that no message has told of yet: "Lunch 25.00". It has a day and no clock. */
export const isUntoldTypedRow = (t: Transaction): boolean =>
  t.source !== 'sms' && !t.smsKey && t.captureSource === undefined && validAbsorbedSourceKeys(t.absorbedSmsKeys).length === 0;

interface DuplicateGuard {
  /** True when the ledger already has this, by any of the three tests. */
  has(c: DuplicateCandidate): boolean;
  /**
   * Existing row consumed by the most recent `has` call, when there was one.
   * Reading clears the value. Import planning uses this to promote a live
   * capture to an exact historical Message identity instead of dropping that
   * identity before the reducer can preserve later, distinct history rows.
   */
  takeMatchedId(): string | null;
  /**
   * After a `has` that dropped FAB's second alert of one transfer (see
   * ambiguousTransferPairs): the row the first alert is, as a stored id or the
   * in-batch candidate that becomes it. Reading clears the value. The planner
   * keeps the dropped alert's identity on that row (absorbedSmsKeys). `told`:
   * the other copy of a message that row already remembers.
   */
  takeAbsorbed(): { targetId: string | null; candidate: DuplicateCandidate | null; told?: true } | null;
  /** Who has told of a stored row, by its id, or of one this import adds, by its candidate. */
  heardOf(row: Heard['row']): Heard | undefined;
  /**
   * After a `has`: the row that the alert turned out to be one more word about,
   * and whether it is the first notice of its app there. The planner then keeps
   * the app on that row. Reading clears the value.
   */
  takeJoined(): { row: Heard['row']; newApp: boolean } | null;
  /**
   * The id of an existing PUSH row this SMS is the better version of, if any.
   *
   * A bank app posts its notification the instant the card is used and the
   * SMS reaches the provider's inbox a moment later, so which one this app
   * sees first is a race. The push copy is worded differently and parses
   * worse, so when the SMS finally arrives it must REPLACE that row — not sit
   * beside it, which is what happened, and is what made a charge appear twice
   * shortly after notification access was granted.
   */
  supersedes(c: DuplicateCandidate): string | null;
  /**
   * Mark a superseded push row as spent.
   *
   * `supersedes` is a QUESTION and is asked twice about the same message, so
   * it cannot consume anything itself. The caller says so once it has acted.
   * Without this, one push row answered every SMS of the same value in the
   * next two minutes: each SMS queued a patch against the SAME id, the store
   * keyed those patches by id and kept the last, and two genuine charges
   * became one row — with the first message's money simply gone.
   */
  consume(id: string): void;
  /** Consume ordinary capture indexes while preserving card-settlement pairing capacity. */
  consumeCapture(id: string): void;
  /**
   * Only a posting going into this very batch can accept a claim before it has a ledger id.
   * `joined`: the row that `c` is one more word about.
   */
  add(c: DuplicateCandidate, posting?: Pick<Transaction, 'statementOccurrences'>, joined?: Heard): void;
  /** Mirror a planned claim on an existing transaction in the page-local index. */
  claimStatement(id: string, claim: PostedOccurrence): void;
  hasStatementOccurrence(key: string): boolean;
}

/**
 * How close two captures of the same money must be to be the same event.
 *
 * The inbox stamps the provider's time and the delivery receiver stamps the
 * carrier's; they differ by seconds. Two genuine identical charges — the same
 * coffee bought twice — are minutes apart at the very least.
 */
export const SAME_EVENT_MS = 120_000;
/** Push and SMS clocks may drift, but a day-wide match erases real purchases. */
const CROSS_CHANNEL_EVENT_MS = 120_000;
/**
 * The same card event on the OTHER channel, when the alerts prove it.
 *
 * A bank app does not always post its notification when the SMS lands: an
 * owner's ADCB credit-card push arrived 10 min 48 s after the SMS about the
 * same charge (same card digits, amount and merchant), so the two-minute
 * window above booked it twice. Beyond two minutes a push and an SMS pair only
 * on evidence the bare money cannot supply: both alerts state the SAME card or
 * account digits, both NAME the same merchant (a generic "Card purchase" never
 * qualifies, unless the text prints the minute at which the other alert came),
 * neither row was edited, and the match is nearest-first and
 * one-to-one. Two identical charges on one channel never use this path; they
 * keep the two-minute same-event rule, so two equal coffees stay two.
 */
const CROSS_CHANNEL_INSTRUMENT_EVENT_MS = 15 * 60_000;
/** A text can be held up for hours. When it prints the minute of the app's notice, it is still about that payment. */
const HELD_UP_TEXT_MS = 12 * 60 * 60_000;
/** Debit-account confirmation and card receipt can be several minutes apart. */
export const CARD_PAYMENT_PAIR_MS = 30 * 60_000;

/** How far apart two alerts are: by when they came, or by the minute that the bank prints in its text. */
export const alertsApart = (a: { at: number; clock?: number }, b: { at: number; clock?: number }): number =>
  Math.min(Math.abs(a.at - b.at), Math.abs((a.clock ?? a.at) - (b.clock ?? b.at)));

/** Explicitly different bank event clocks must survive every loose match. */
function differentTextClock(a: number | undefined, b: number | undefined): boolean {
  return Number.isSafeInteger(a) && Number.isSafeInteger(b) && a! >= 0 && b! >= 0 && a !== b;
}

/** The timestamp inside `s{ts}-{amount}`, or null if there isn't one. */
function keyTime(smsKey: string | undefined): number | null {
  const m = smsKey?.match(/^s(\d+)-/);
  return m ? Number(m[1]) : null;
}

function candidateTime(c: Pick<DuplicateCandidate, 'ts' | 'smsKey'>): number | null {
  return Number.isFinite(c.ts) ? c.ts! : keyTime(c.smsKey);
}

/** The wallet posts its notice again within 20 seconds. Later, "TfL £1.75" is another tap, and is never folded into the first. */
export const SAME_TAP_MS = 20_000;
/** A phone wallet's tap (wallet-tap-pairs.ts): when it was, and whether it still waits for its bank alert. */
export interface Tap { at: number; waiting: boolean }
export const tapOf = (row: { walletTap?: boolean; walletTapTs?: number; ts?: number }): Tap | undefined =>
  row.walletTap ? { at: row.ts ?? NaN, waiting: true } : row.walletTapTs !== undefined ? { at: row.walletTapTs, waiting: false } : undefined;
/** Each has a tap of its own: two purchases, however alike the bank's alerts are. */
export const anotherTap = (a: Tap | undefined, b: Tap | undefined): boolean => !!a && !!b && Math.abs(a.at - b.at) > SAME_TAP_MS;

interface SeenEvent {
  heard?: Heard;
  captureBalanceKey?: string;
  cashOutAccountId?: string;
  /** Only a changed title makes the stored merchant unavailable for matching. */
  titleEdited?: boolean;
  textClock?: number;
  ts: number | null;
  channel: CaptureChannel;
  id?: string;
  /** What this capture called the merchant, for the compatibility test above. */
  title: string;
  captureInstrument?: CaptureInstrument;
  /** Any manual edit protects the row from lagged heuristic pairing. */
  userEdited?: boolean;
  tap?: Tap;
  /** One capture explains one event on the other channel, not every one. */
  consumed?: boolean;
}

interface SeenStatementPairEvent {
  posting?: Pick<Transaction, 'statementOccurrences'>;
  date: string;
  amountFils: number;
  type: TransactionType;
  title: string;
  /** The person renamed this ledger row: its title is theirs, not the bank's. */
  renamed?: boolean;
  /** A stored row the ledger treats as a transfer, or whose alert carried transfer evidence. */
  transfer?: boolean;
  /** The running balance the bank stated after this movement, when known. */
  statedBalanceFils?: number;
  accountId?: string;
  captureInstrument?: CaptureInstrument;
  captureSource?: CaptureSource;
  statementImportId?: string;
  /** Stable zero-based row within a validated statement file. */
  statementRowIndex?: number;
  statementOccurrences?: Transaction['statementOccurrences'];
  statementBank?: string;
  transferEvidence?: Transaction['transferEvidence'];
  id?: string;
  consumed: boolean;
}

export function isStatementCaptureSource(source: CaptureSource | undefined): boolean {
  return source === 'pdf' || source === 'csv';
}

/**
 * Whether a stored capture and an incoming one can be one event, merchant-wise.
 *
 * A title the user typed is not a merchant name at all — the ledger row may
 * read "Weekly shop" — so only a title edit skips merchant comparison.
 * Category/account edits retain the original merchant evidence. Beside a phone
 * wallet's tap a typed title proves nothing: the tap's own rules
 * (wallet-tap-pairs.ts) have looked at the pair before, and ask when unsure.
 */
function crossChannelPair(row: SeenEvent, c: DuplicateCandidate): boolean {
  if (anotherTap(tapOn(row), tapOf(c))) return false;
  return (row.titleEdited === true && !row.tap?.waiting && !c.walletTap) || sameMerchantCapture(row.title, c.title);
}

const compatibleFunding = (a: { cashOutAccountId?: string }, b: { cashOutAccountId?: string }) =>
  !a.cashOutAccountId || !b.cashOutAccountId || a.cashOutAccountId === b.cashOutAccountId;

/** Both alerts state the same card/account digits; absence proves nothing here. */
function sameStatedInstrument(a?: CaptureInstrument, b?: CaptureInstrument): boolean {
  return !!a && !!b && /^\d{4}$/.test(a.last4) && a.last4 === b.last4 &&
    compatibleCaptureInstrument(a, b);
}

/** Both titles name a merchant, and the same one (whole-word prefix allowed). */
function sameNamedMerchant(a: string, b: string): boolean {
  const x = a.trim().toLowerCase();
  const y = b.trim().toLowerCase();
  return !!x && !!y && !GENERIC_CAPTURE_TITLES.has(x) && !GENERIC_CAPTURE_TITLES.has(y) &&
    sameMerchantCapture(x, y);
}

/**
 * The strong-evidence push/SMS pairing beyond the two-minute window; see
 * CROSS_CHANNEL_INSTRUMENT_EVENT_MS. Exported for the hydration repair and
 * tests; callers still enforce opposite channels and one-to-one consumption.
 */
function laggedCrossChannelEvent(
  a: { ts: number | null; title: string; captureInstrument?: CaptureInstrument; userEdited?: boolean; textClock?: number; tap?: Tap },
  b: { ts: number | null; title: string; captureInstrument?: CaptureInstrument; userEdited?: boolean; textClock?: number; tap?: Tap },
): boolean {
  // A phone's tap comes at the till. Minutes after the bank's alert it is the next coffee (wallet-tap-pairs.ts has looked at the pair before).
  const tapAfter = (tap: typeof a, bank: typeof a) => tap.tap?.waiting === true && tap.ts! - bank.ts! > CROSS_CHANNEL_EVENT_MS;
  if (a.ts === null || b.ts === null || tapAfter(a, b) || tapAfter(b, a)) return false;
  // "A/c XX1234 debited INR 250.00 Dt 12-10-26 12:05:05", which came at 12:12 and names no shop, was paid when the notice came.
  const paidTogether = (a.textClock !== undefined || b.textClock !== undefined) &&
    closeEnough(a.textClock ?? a.ts, b.textClock ?? b.ts, CROSS_CHANNEL_EVENT_MS);
  return !differentTextClock(a.textClock, b.textClock) &&
    a.userEdited !== true && b.userEdited !== true &&
    sameStatedInstrument(a.captureInstrument, b.captureInstrument) &&
    (paidTogether ? sameMerchantCapture(a.title, b.title) : sameNamedMerchant(a.title, b.title)) &&
    closeEnough(a.ts, b.ts, paidTogether ? HELD_UP_TEXT_MS : CROSS_CHANNEL_INSTRUMENT_EVENT_MS);
}

/**
 * Nearest unconsumed capture on the other channel that the lagged rule pairs
 * with `c`: an SMS row for an incoming push (`wanted: 'inbox'`), or a stored
 * push row for an incoming SMS (`wanted: 'push'`).
 */
function nearestLaggedCrossChannel(
  rows: readonly SeenEvent[],
  c: DuplicateCandidate,
  mine: number | null,
  wanted: 'inbox' | 'push',
): SeenEvent | undefined {
  if (mine === null) return undefined;
  let best: SeenEvent | undefined;
  for (const row of rows) {
    if (row.consumed || heardFrom(row.heard, c, mine) || row.ts === null || !compatibleFunding(row, c) || conflictingAlertBalances(row, c) || anotherTap(tapOn(row), tapOf(c))) continue;
    if (wanted === 'push' ? row.channel !== 'push' || !row.id : row.channel === 'push') continue;
    if (!laggedCrossChannelEvent({ ...row, tap: tapOn(row) }, { ts: mine, title: c.title, captureInstrument: c.captureInstrument, textClock: c.textClock, tap: tapOf(c) })) continue;
    if (!best || nearer(row, best, c, mine)) best = row;
  }
  return best;
}
const nearer = (a: SeenEvent, b: SeenEvent, c: DuplicateCandidate, mine: number): boolean => {
  const [first, second] = [a, b].map((row) => alertsApart({ at: row.ts!, clock: row.textClock }, { at: mine, clock: c.textClock }));
  return first! < second!;
};

const NEXT_APP = ' · ';
/** The apps that told of a row (Transaction.noticeApp). */
export const appsOf = ({ noticeApp }: Pick<Transaction, 'noticeApp'>): string[] => noticeApp?.split(NEXT_APP) ?? [];
/** "PhonePe" and "HDFC Bank" are "PhonePe · HDFC Bank". */
export const withApp = (known: string | undefined, more: string | undefined): string | undefined => {
  if (!known || !more) return known ?? more;
  const all = [...new Set([...appsOf({ noticeApp: known }), ...appsOf({ noticeApp: more })])].join(NEXT_APP);
  return all.length <= 120 ? all : known;
};

/** Who has told of a row so far. */
export interface Heard {
  /** The row's id or, in an import, its candidate. */
  row: string | DuplicateCandidate;
  apps: string[];
  /** When the notices came. */
  notices: number[];
  /** Whether a text did. */
  text: boolean;
  /** The tap of the phone that it stands for. */
  tap?: Tap;
}
export const heardOf = (t: Pick<Transaction, 'id' | 'viaPush' | 'ts' | 'absorbedSmsKeys' | 'noticeApp' | 'walletTap' | 'walletTapTs'>): Heard => {
  const keys = validAbsorbedSourceKeys(t.absorbedSmsKeys);
  const notices = keys.flatMap((key) => { const at = /^s(\d+)-/.exec(key); return at ? [Number(at[1])] : []; });
  const apps = appsOf(t);
  // A notice that came within two minutes of the bank's text left only the name of its app.
  if (t.ts !== undefined && (t.viaPush === true || apps.length > notices.length)) notices.push(t.ts);
  return { row: t.id, apps, notices, text: t.viaPush !== true || keys.some((key) => key.startsWith('h')), tap: tapOf(t) };
};
const tapOn = (row: Pick<SeenEvent, 'tap' | 'heard'>): Tap | undefined => row.heard?.tap ?? row.tap;
type Teller = Pick<DuplicateCandidate, 'channel' | 'app'>;
const hear = (heard: Heard | undefined, { channel, app }: Teller, at: number | null): void => {
  if (heard && channel !== 'push') heard.text = true;
  if (!heard || channel !== 'push' || at === null) return;
  heard.notices.push(at);
  if (app && !heard.apps.includes(app)) heard.apps.push(app);
};
/**
 * Whoever told of a payment tells of another one the next time, however close
 * and alike: a second text, or a second notice of one app. Within two minutes
 * an app may only have posted its notice again.
 */
export const heardFrom = (heard: Heard | undefined, { channel, app }: Teller, at: number | null): boolean => {
  if (!heard || at === null) return false;
  if (channel !== 'push') return heard.text;
  return (app && heard.apps.length > 0 ? heard.apps.includes(app) : heard.text && heard.notices.length > 0) &&
    !heard.notices.some((notice) => Math.abs(notice - at) <= SAME_EVENT_MS);
};
/** The same of two stored rows, a notice's and a text's. */
const toldApart = (a: Transaction, b: Transaction): boolean => {
  const [notice, text] = a.viaPush ? [a, b] : [b, a];
  return heardFrom(heardOf(notice), {}, text.ts ?? null) || heardFrom(heardOf(text), { channel: 'push', app: appsOf(notice)[0] }, notice.ts ?? null);
};

/** One message a row remembers (absorbedSmsKeys), by when it came. */
interface ToldClock {
  id: string;
  /** A text of the inbox, not a notice or a live copy. */
  retained: boolean;
  /** The bank's notice, kept by the row of another app's (notice-copies.ts): a text can be its other copy. */
  notice?: boolean;
  /** That row knows its shop and, from the bank, its card. */
  row?: Transaction;
  ts: number;
  amountFils: number;
  type: TransactionType;
  used: boolean;
}

/** The remembered messages whose other copy has not come yet: the notice without its text, the live copy without its History one. */
function unpairedToldClocks(t: Transaction, keys: readonly string[]): ToldClock[] {
  const clocks: ToldClock[] = keys.flatMap((key) => {
    const own = /^s(\d+)-(\d+)$/.exec(key);
    const inbox = /^ha\d+t(\d+)$/.exec(key);
    if (!own && !inbox) return [];
    return [{ id: t.id, retained: !own, ts: Number((own ?? inbox)![1]), amountFils: own ? Number(own[2]) : t.amountFils,
      type: t.type, used: false }];
  });
  // Apple's id has no clock: it is the copy of one of the live messages beside it.
  let history = keys.filter((key) => /^h[a-f0-9]{64}$/.test(key)).length;
  return clocks.filter((clock) => {
    if (clock.retained) return !clocks.some((other) => !other.retained && Math.abs(other.ts - clock.ts) <= SAME_EVENT_MS);
    if (history > 0) { history -= 1; return false; }
    return !clocks.some((other) => other.retained && Math.abs(other.ts - clock.ts) <= SAME_EVENT_MS);
  });
}

/** "Boots", or another card, is not the bank's text about "Zalando", which its app told of too. The plan has the last word (import-plan.ts). */
const namesAnother = (row: Transaction, c: DuplicateCandidate): boolean =>
  !compatibleCaptureInstrument(row.captureInstrument, c.captureInstrument) ||
  (!GENERIC_CAPTURE_TITLES.has(c.title.trim().toLowerCase()) && (row.titleEdited === true || !sameMerchantCapture(row.title, c.title)));

/** One occurrence filed under a day/amount/title fingerprint. */
interface SeenOccurrence {
  captureBalanceKey?: string;
  textClock?: number;
  ts: number | null;
  id?: string;
  /** A retained Apple Message has an exact, opaque GUID-derived identity. */
  historyIdentity: boolean;
  /** One GUID-less iOS live Message; see DuplicateCandidate.liveObservation. */
  liveObservation: boolean;
  /** A row with no event clock explains one later capture, not all of them. */
  consumed: boolean;
  captureInstrument?: CaptureInstrument;
  type: TransactionType;
  /** Statement provenance, so a statement from another upload is left to its own matcher. */
  statement?: Pick<DuplicateCandidate, 'captureSource' | 'statementImportId'>;
  /** A bank-app notification copy, and the event its text stated (captureEventIdentity). */
  push?: boolean;
  eventIdentity?: string;
  /** See DuplicateCandidate.statedBalanceFils. */
  statedBalanceFils?: number;
  tap?: Tap;
  heard?: Heard;
}

/** Two stated balances that both exist and disagree prove two movements. */
function differentStatedBalance(a: number | undefined, b: number | undefined): boolean {
  return Number.isSafeInteger(a) && Number.isSafeInteger(b) && a !== b;
}

/**
 * The post-transaction balance/limit figure an alert's text states, in
 * hundredths, for DUPLICATE EVIDENCE only ("Avl. card bal is 14939.05",
 * "Your available account balance is AED 3,120.00"). Never a snapshot: it
 * may name no currency. Undefined when the text states none.
 */
const STATED_BALANCE_RE =
  /\b(?:avl|avail|available)\.?\s+(?:card\s+|account\s+|a\/c\s+)?(?:bal(?:ance)?|limit|lmt)\.?\s*(?:is|:)?\s*(?:[A-Z]{3}\.?\s*)?(\d{1,3}(?:,\d{3})+\.\d{2}|\d+\.\d{2})(?!\d)/i;
export function statedBalanceInText(raw: unknown): number | undefined {
  if (typeof raw !== 'string') return undefined;
  const figure = raw.match(STATED_BALANCE_RE)?.[1];
  if (!figure) return undefined;
  const value = Math.round(Number(figure.replace(/,/g, '')) * 100);
  return Number.isSafeInteger(value) ? value : undefined;
}

// A minute-precision card alert can contain no stable event id. Keep two
// opaque comparisons, even when the source body is discarded. Only an
// otherwise identical message with a different stated balance is a veto.
// Equality never proves a duplicate, and no card limit becomes cash evidence.
export function captureBalanceKey(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const match = STATED_BALANCE_RE.exec(raw);
  if (!match) return undefined;
  const end = match.index + match[0].length;
  // Delayed notifications can arrive together even though each reports its
  // own purchase time. Ignore only the clock after a labeled transaction
  // date, retaining the actual day, instrument, amount and merchant.
  const template = bodyPrint(raw.slice(0, end - match[1].length) + '#' + raw.slice(end))
    .replace(/\b((?:trx|transaction) date:? \d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}) \d{1,2}:\d{2}(?::\d{2})?\b/g, '$1 #');
  const value = canonicalAlertNumber(match[1]);
  return 'b1:' + alertDigest(template) + ':' + alertDigest(template + '|' + value);
}

interface BalanceEvidence { captureBalanceKey?: string; raw?: string }
/** Older rows can still distinguish two real charges using their retained
 * excerpts. Preserve only that comparison before permanently removing text. */
export function withoutCaptureText(tx: Transaction): Transaction {
  if (!Object.hasOwn(tx, 'raw')) return tx;
  const { raw, ...clean } = tx;
  if (!clean.captureBalanceKey && clean.source === 'sms' && !isStatementCaptureSource(clean.captureSource) &&
      !isApplePayWalletRow(clean) && !clean.cardPaymentSide) {
    const key = captureBalanceKey(raw);
    if (key) clean.captureBalanceKey = key;
  }
  return clean;
}

export function conflictingAlertBalances(a: BalanceEvidence, b: BalanceEvidence): boolean {
  const left = a.captureBalanceKey ?? captureBalanceKey(a.raw);
  if (!left) return false;
  const right = b.captureBalanceKey ?? captureBalanceKey(b.raw);
  return !!right && left !== right && left.slice(0, 20) === right.slice(0, 20);
}

/** One stored or batch capture filed under its stated bank event. */
interface SeenIdentityEvent {
  eventIdentity: string;
  ts: number | null;
  push: boolean;
  id?: string;
  /** Its cross-channel entry, so a push explained by an SMS consumes that SMS there too. */
  cross?: SeenEvent;
}

/** Only facts from the alerts can prove two captures describe different instruments. */
export function compatibleCaptureInstrument(a?: CaptureInstrument, b?: CaptureInstrument): boolean {
  if (!a || !b) return true;
  // One bank's text ends its account in three digits ("072****318") and its app in four: the same end is no conflict.
  if (a.last4 !== b.last4 && (a.last4.length === b.last4.length || Math.min(a.last4.length, b.last4.length) < 3 ||
    !(a.last4.endsWith(b.last4) || b.last4.endsWith(a.last4)))) return false;
  if (a.bankIdentity && b.bankIdentity && a.bankIdentity !== b.bankIdentity) return false;
  return a.kind === 'unknown' || b.kind === 'unknown' || a.kind === b.kind;
}

/** Keep every compatible fact when a fuller message omits bank or card kind. */
export function mergeCaptureInstrument(
  preferred?: CaptureInstrument,
  secondary?: CaptureInstrument,
): CaptureInstrument | undefined {
  if (!preferred) return secondary;
  if (!secondary || !compatibleCaptureInstrument(preferred, secondary)) return preferred;
  return {
    ...secondary,
    ...preferred,
    last4: preferred.last4.length < secondary.last4.length ? secondary.last4 : preferred.last4,
    kind: preferred.kind === 'unknown' ? secondary.kind : preferred.kind,
    ...(preferred.bankIdentity || secondary.bankIdentity
      ? { bankIdentity: preferred.bankIdentity || secondary.bankIdentity } : {}),
  };
}

interface SeenCardPayment {
  cashOutAccountId?: string;
  liveObservation: boolean;
  date: string;
  ts: number | null;
  side: 'debit' | 'receipt';
  title: string;
  historyIdentity: boolean;
  id?: string;
  /** One bank-side alert can consume only one card-side receipt. */
  paired: boolean;
}

interface SeenManualPayment {
  /** One explicit Mark-paid row can explain one alert on each bank side. */
  consumedSides: Set<'debit' | 'receipt' | 'unknown'>;
}

function closeEnough(a: number | null, b: number | null, windowMs: number): boolean {
  return a !== null && b !== null && Math.abs(a - b) <= windowMs;
}

export function sameOrAdjacentDate(a: string, b: string): boolean {
  const aTime = Date.parse(`${a}T12:00:00Z`);
  const bTime = Date.parse(`${b}T12:00:00Z`);
  return (
    Number.isFinite(aTime) &&
    Number.isFinite(bTime) &&
    Math.abs(aTime - bTime) <= 86_400_000
  );
}

const OBSERVATION_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The GUID-less iOS live Message a row came from. Up to 1.0.8 a row confirmed in Review knew it only by its question's key. */
export function messageObservationIdOf(
  t: Pick<Transaction, 'source' | 'viaPush' | 'messageObservationId' | 'smsKey'>,
): string | undefined {
  if (t.source !== 'sms' || t.viaPush === true) return undefined;
  const id = t.messageObservationId ?? liveMessageIdOf(t.smsKey);
  return typeof id === 'string' && OBSERVATION_UUID_RE.test(id) ? id.toLowerCase() : undefined;
}

/** A live Message that has not yet bound a History identity. */
function isLiveMessageObservationRow(t: Transaction): boolean {
  return t.smsKey?.startsWith('h') !== true && messageObservationIdOf(t) !== undefined;
}

interface DuplicateGuardOptions {
  /** Only the planner's one ordinary alert may use a narrowed heuristic index. */
  singleAlert?: Pick<DuplicateCandidate, 'amountFils' | 'ts'>;
  /** The reader these alerts went through. A live row another version read may carry a title this one would not give. */
  parserVersion?: number;
  /** Issuer identity of a ledger account, for statement/alert compatibility. */
  accountBankIdentity?: (accountId: string) => string | undefined;
  /**
   * An account reference that attributes nothing — the unassigned holdings a
   * statement with no card/account digits lands on. Such a holding cannot
   * establish ownership for matching different files or live alerts.
   */
  unresolvedAccount?: (accountId: string) => boolean;
  /**
   * What a ledger account is: a bank `account`, or a card of a known type
   * (`card` when its type is unknown). Lets a bank-account statement row meet
   * the debit-card alert for the same purchase, which lands on the card.
   */
  accountInstrument?: (accountId: string) => 'account' | 'debit' | 'credit' | 'card' | undefined;
  /**
   * A staging reference for an alert whose instrument tail matched more than
   * one account. It names the tail the alert stated but attributes no
   * account. Defaults to import-plan's unassignedCardRef holdings.
   */
  ambiguousAccount?: (accountId: string) => boolean;
}

/** import-plan.ts unassignedCardRef: `__unassigned-card__:<bank>:<kind>:<last4>`. */
const UNASSIGNED_CARD_HOLDING = /^__unassigned-card__:[^:]*:[a-z]+:\d{2,6}$/;

/**
 * Days a statement row may trail the live alert for the same event. Many
 * statements print only the POSTING date, which follows the purchase by up to
 * three days; one day the other way covers time-zone and midnight stamps.
 */
const STATEMENT_POSTING_LAG_DAYS = 3;
const STATEMENT_EARLY_DAYS = 1;

function dayNumber(date: string): number | undefined {
  const time = Date.parse(`${date}T12:00:00Z`);
  return Number.isFinite(time) ? Math.floor(time / 86_400_000) : undefined;
}

/** Statement day minus alert day, when both are valid dates. */
function statementLagDays(statementDate: string, captureDate: string): number | undefined {
  const s = dayNumber(statementDate);
  const c = dayNumber(captureDate);
  return s === undefined || c === undefined ? undefined : s - c;
}

function withinPostingLag(lag: number | undefined): boolean {
  return lag !== undefined && lag >= -STATEMENT_EARLY_DAYS && lag <= STATEMENT_POSTING_LAG_DAYS;
}

const STATEMENT_IMPORT_ID = /^[a-f0-9]{32}$/;

/** The upload a statement row came from, when the relay named one. */
export function statementUploadOf(
  row: Pick<DuplicateCandidate, 'captureSource' | 'statementImportId'>,
): string | undefined {
  return isStatementCaptureSource(row.captureSource) && typeof row.statementImportId === 'string' &&
    STATEMENT_IMPORT_ID.test(row.statementImportId) ? row.statementImportId : undefined;
}

/** Stable file occurrence identity; legacy rows intentionally have none. */
export function statementRowKey(
  row: Pick<DuplicateCandidate, 'captureSource' | 'statementImportId' | 'statementRowIndex'>,
): string | undefined {
  const upload = statementUploadOf(row);
  return upload && Number.isInteger(row.statementRowIndex) && row.statementRowIndex! >= 0 && row.statementRowIndex! < 200
    ? `${upload}:${row.statementRowIndex}` : undefined;
}

type PostedOccurrence = StatementOccurrence & Required<Pick<StatementOccurrence, 'date' | 'amountFils' | 'type' | 'title'>>;

export function statementOccurrence(
  importId: string, rowIndex: number, date: string, amountFils: number, type: TransactionType, title: string,
  facts: Pick<DuplicateCandidate, 'captureInstrument' | 'transferEvidence' | 'statedBalanceFils' | 'alertOnlyBalance'>,
): PostedOccurrence {
  return {
    importId, rowIndex, date, amountFils, type, title: title.normalize('NFKC').trim().replace(/\s+/g, ' '),
    ...(facts.captureInstrument ? { captureInstrument: facts.captureInstrument } : {}),
    ...(!facts.alertOnlyBalance && Number.isSafeInteger(facts.statedBalanceFils) ? { statedBalanceFils: facts.statedBalanceFils } : {}),
    ...(facts.transferEvidence?.statement ? { transferEvidence: facts.transferEvidence } : {}),
  };
}

function statementKeys(row: Pick<DuplicateCandidate,
  'captureSource' | 'statementImportId' | 'statementRowIndex' | 'statementOccurrences'>): string[] {
  const primary = statementRowKey(row);
  return [...new Set([
    ...(primary ? [primary] : []),
    ...(row.statementOccurrences ?? []).flatMap((claim) => {
      const key = statementRowKey({ captureSource: 'pdf', statementImportId: claim.importId, statementRowIndex: claim.rowIndex });
      return key ? [key] : [];
    }),
  ])];
}

/**
 * Two statement rows from different uploads. Their relay clocks are coarse
 * and restart at midday for every file, so neither a shared `s{ts}-{amount}`
 * nor a title within the event window says they are one event; only the
 * one-to-one statement matcher may pair them. An untagged statement row
 * predates upload ids and is necessarily from another upload than a tagged one.
 */
export function fromDifferentStatementUploads(
  a: Pick<DuplicateCandidate, 'captureSource' | 'statementImportId'>,
  b: Pick<DuplicateCandidate, 'captureSource' | 'statementImportId'>,
): boolean {
  if (!isStatementCaptureSource(a.captureSource) || !isStatementCaptureSource(b.captureSource)) return false;
  const left = statementUploadOf(a);
  const right = statementUploadOf(b);
  return (left !== undefined || right !== undefined) && left !== right;
}

/** Transfer titles on a statement are often generic. Explicitly conflicting
 * source facts veto a loose match; agreement alone is never an identity. */
export function conflictingStatementReferences(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  const normalize = (value: string) => normalizeAlertText(value).replace(/[\s/-]/g, '');
  const left = normalize(a);
  const right = normalize(b);
  return !!left && !!right && left !== right;
}

export function conflictingStatementTransfers(
  a?: Transaction['transferEvidence'], b?: Transaction['transferEvidence'],
): boolean {
  if (!a || !b) return false;
  return a.currency !== b.currency || conflictingStatementReferences(a.reference, b.reference) ||
    !compatibleCaptureInstrument(a.counterparty, b.counterparty) ||
    (a.explicitOwn === true && b.explicitExternal === true) ||
    (a.explicitExternal === true && b.explicitOwn === true);
}

const sameDescriptor = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Words a card network or bank appends AFTER the merchant: country codes and
 * names, cities, districts and malls, legal forms and branch markers. They may
 * only EXTEND a phrase both sides already share word for word; they are never
 * stripped before comparing, so "AIR ARABIA" / "AIR KUWAIT", "CITY CENTRE
 * DEIRA" / "CITY CENTRE MIRDIF" and "Dubai Mall" / "DUBAI TAXI" stay apart.
 * The same purchase reads "Starbucks" in the SMS and "STARBUCKS DUBAI MALL
 * DUBAI ARE" on the statement; a PDF and a CSV of one month differ by " ARE".
 */
const DESCRIPTOR_EXTENSION_NOISE = new Set([
  // Countries (ISO alpha-2/alpha-3 and names) networks print after the city.
  'ae', 'are', 'uae', 'sa', 'sau', 'ksa', 'us', 'usa', 'gb', 'gbr', 'uk', 'ie', 'irl', 'nl', 'nld', 'lu', 'lux',
  'sg', 'sgp', 'ind', 'eg', 'egy', 'kw', 'kwt', 'qa', 'qat', 'bh', 'bhr', 'om', 'omn', 'jo', 'jor', 'de', 'deu',
  'fr', 'fra', 'tr', 'tur', 'pk', 'pak', 'ph', 'phl', 'ca', 'can', 'au', 'aus', 'hk', 'hkg', 'cn', 'chn', 'se', 'swe',
  'united', 'arab', 'emirates', 'saudi', 'arabia',
  // UAE cities, districts and malls.
  'dubai', 'sharjah', 'ajman', 'abu', 'dhabi', 'fujairah', 'ras', 'khaimah', 'rak', 'umm', 'quwain', 'uaq',
  'dxb', 'auh', 'shj', 'ain', 'alain', 'khor', 'fakkan', 'hatta', 'moe', 'dfc', 'jlt', 'jbr', 'marina', 'barsha',
  'jumeirah', 'jumeira', 'deira', 'karama', 'bur', 'mirdif', 'festival', 'mall', 'city', 'centre', 'center',
  'downtown', 'ibn', 'battuta', 'nakheel', 'mussafah', 'musaffah', 'yas', 'reem', 'saadiyat', 'qusais', 'nahda',
  'satwa', 'garhoud', 'quoz', 'jvc', 'silicon', 'oasis', 'al',
  // Saudi cities and districts.
  'riyadh', 'jeddah', 'jiddah', 'dammam', 'khobar', 'makkah', 'mecca', 'madinah', 'medina', 'madina', 'taif',
  'tabuk', 'abha', 'buraidah', 'buraydah', 'jubail', 'yanbu', 'dhahran', 'qassim', 'hail', 'najran', 'jazan',
  'jizan', 'khamis', 'mushait', 'hofuf', 'ahsa', 'qatif', 'olaya', 'olaiya', 'tahlia', 'malaz', 'ruh', 'jed', 'dmm',
  'الرياض', 'جدة', 'جده', 'الدمام', 'الخبر', 'مكة', 'المدينة', 'دبي', 'الشارقة', 'ابوظبي', 'أبوظبي',
  // Other cities networks commonly print for online merchants.
  'doha', 'kuwait', 'manama', 'muscat', 'cairo', 'amman', 'london', 'dublin', 'cork', 'amsterdam', 'luxembourg',
  'singapore', 'stockholm',
  // Legal forms, branch markers and billing suffixes.
  'llc', 'ltd', 'limited', 'fze', 'fzco', 'fzc', 'fzllc', 'fz', 'est', 'inc', 'corp', 'co', 'plc', 'gmbh', 'wll',
  'spc', 'pjsc', 'psc', 'bv', 'ab', 'br', 'branch', 'site', 'no', 'bill', 'payment',
]);
/**
 * Words a network prints for the SAME service of a brand ("CAREEM RIDE",
 * "UBER *TRIP", "AMAZON MKTPLACE", "CARREFOUR HYPER"). Anything else after a
 * shared brand may be a sub-brand or another business — "UBER EATS", "CAREEM
 * FOOD", "AMAZON PRIME", "NOON FOOD", "EMIRATES NBD", "AMAZON CAFE" — and is
 * never folded into the shorter name.
 */
const DESCRIPTOR_SAME_SERVICE = new Set([
  'ride', 'rides', 'trip', 'hyper', 'hypermarket', 'mktp', 'mktplace', 'marketplace',
]);
/** Acquirer/processor and channel words a bank prints BEFORE the merchant. */
const DESCRIPTOR_HEAD_NOISE = new Set([
  'pos', 'purchase', 'pur', 'ecom', 'ecommerce', 'nfc', 'iap', 'gpay', 'paypal', 'pp', 'sq', 'tst', 'sumup', 'mada',
  'شراء', 'نقاط', 'بيع', 'مشتريات', 'عملية', 'عمليه', 'مدى',
]);
/** Processor brand spellings that name the same merchant. */
const DESCRIPTOR_ALIASES: Record<string, string[]> = {
  urbanclap: ['urban', 'company'],
  amzn: ['amazon'],
  itunes: ['apple'],
};

/**
 * The words a descriptor names, in order: processor/channel prefix and web
 * suffix removed, nothing else. Location, legal and number words are kept;
 * descriptorOverlap decides where they may be ignored.
 */
function statementMerchantWords(value: string): string[] {
  const text = normalizeAlertText(value)
    .replace(/^(?:nfc|iap)\s*-\s*\(g-pay\)\s*-\s*/i, '')
    .replace(/^(?:paypal|gpay|pos|sq|tst|pp)\s*\*\s*/i, '')
    .replace(/^(?:(?:apple|google|samsung)\s*pay|g-pay)\b\s*[-*:]?\s*/i, '')
    .replace(/^(?:(?:debit|credit)\s+card|card)\s+purchase\b\s*[-*:]?\s*/i, '')
    .replace(/\bl\.l\.c\.?/g, 'llc')
    .replace(/\bwww\./g, '')
    // NOON.COM, AMAZON.AE, TALABAT.COM.SA: the web suffix is not the name.
    .replace(/(?<=[\p{L}\p{N}])\.(?:com|net|org|co|io|me|app|ae|sa)(?:\.(?:ae|sa|uk))?(?![\p{L}\p{N}])/gu, ' ');
  // Combining marks are significant in many scripts (e.g. Hindi vowel signs).
  // Dropping them made different merchant names compare as the same words.
  let words = text.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean)
    .flatMap((word) => DESCRIPTOR_ALIASES[word] ?? [word]);
  while (words.length > 1 && DESCRIPTOR_HEAD_NOISE.has(words[0])) words = words.slice(1);
  return words;
}

/**
 * Whether a statement descriptor and an alert title can name one merchant.
 * The shorter phrase must open the longer one word for word, and every word
 * the longer one adds must be location/legal/branch noise, a store number, or
 * a same-service word: "Lulu Hypermarket" / "POS PURCHASE LULU HYPERMARKET AL
 * BARSHA DUBAI ARE", "Careem" / "CAREEM RIDE DUBAI ARE", "ENOC" / "ENOC 1023".
 * Two different store numbers ("ENOC 1023" / "ENOC 1088") are two stations.
 * Money and a day alone are not an identity: "NOON.COM 50.00" and "Carrefour
 * 50.00" are two purchases, and "Urban Company" is not "Urban Restaurant".
 */
const descriptorOverlap = (a: string, b: string): boolean => {
  const left = statementMerchantWords(a);
  const right = statementMerchantWords(b);
  const [short, long] = left.length <= right.length ? [left, right] : [right, left];
  if (short.length === 0 || !short.some((word) => /\p{L}/u.test(word)) ||
      !short.every((word, index) => word === long[index])) return false;
  return long.slice(short.length).every((word) =>
    /^\d+$/.test(word) || DESCRIPTOR_EXTENSION_NOISE.has(word) || DESCRIPTOR_SAME_SERVICE.has(word));
};
const settlementTitle = (value: string) => /^card(?:\s*•\s*\d{4})?\s+payment$/i.test(value.trim());

type StructuralKind = 'salary' | 'atm' | 'card-payment' | 'transfer' | 'cash-deposit';
/**
 * The bank event a structural title or a statement descriptor names when it
 * names no merchant: the SMS says "Salary", the statement "SALARY ACME
 * TRADING LLC". Direction is held separately by the caller (same type).
 */
function structuralKindOf(value: string): StructuralKind | undefined {
  const text = value.toLowerCase().normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (/\b(?:salary|salaries|payroll|wps)\b|رواتب|راتب/u.test(text)) return 'salary';
  // "PAYMENT RECEIVED - THANK YOU" is how a card statement prints the same
  // settlement a PDF of that month reads as "Card payment".
  // Anchored: "DEBIT CARD PAYMENT CARREFOUR" is a purchase, not a settlement.
  if (settlementTitle(text) || /^(?:credit\s+)?card\s+(?:re)?payment\b|^payment\s+received\b|^سداد\s+بطاق/u.test(text)) {
    return 'card-payment';
  }
  // Deposits first: "ATM DEPOSIT" is not an ATM withdrawal.
  if (/\b(?:cash|atm|cdm)\s+deposit\b|ايداع\s+نقدي|إيداع\s+نقدي/u.test(text)) return 'cash-deposit';
  if (/\batm\b|\bcash\s+withdrawal\b|سحب\s+(?:نقدي|صراف)/u.test(text)) return 'atm';
  // Direction is not read here: the caller already requires the same type.
  if (/\b(?:incoming|inward|outgoing|outward|telegraphic|own\s+account|bank|funds)\s+(?:transfer|remittance)\b|حوالة|تحويل/u
    .test(text)) return 'transfer';
  return undefined;
}
/** Titles the parser assigns from a message's shape; they name no party. */
const BARE_STRUCTURAL_TITLE = /^(?:salary(?:\s+(?:credit|credited|transfer))?|راتب|atm withdrawal|cash withdrawal|cash deposit|incoming transfer|inward remittance|outgoing transfer|outward remittance|telegraphic transfer|own account transfer|bank transfer|card(?:\s*•\s*\d{4})?\s+payment)$/u;
/**
 * A structural capture title ("Salary", "ATM withdrawal", "Incoming
 * transfer") and a statement descriptor of the same kind of event. One side
 * must be the bare title: two descriptors naming different payers are not
 * one salary just because both say so.
 */
const structuralAgree = (a: string, b: string): boolean => {
  const x = a.trim().toLowerCase();
  const y = b.trim().toLowerCase();
  if (!BARE_STRUCTURAL_TITLE.test(x) && !BARE_STRUCTURAL_TITLE.test(y)) return false;
  const left = structuralKindOf(x);
  const right = structuralKindOf(y);
  if (!left || !right) return false;
  // Some banks word a salary credit as a plain incoming transfer.
  const salaryLike = (kind: StructuralKind) => kind === 'salary' || kind === 'transfer';
  return left === right || (salaryLike(left) && salaryLike(right));
};
export const statementDescriptorsAgree = (a: string, b: string): boolean =>
  sameDescriptor(a, b) || (settlementTitle(a) && settlementTitle(b)) || structuralAgree(a, b) ||
  (!GENERIC_CAPTURE_TITLES.has(a.trim().toLowerCase()) &&
    !GENERIC_CAPTURE_TITLES.has(b.trim().toLowerCase()) && descriptorOverlap(a, b));

// Exact sources, statement occurrences, absorbed keys and Wallet observations
// still index the complete validated snapshot. For a single new alert only
// build the costly title/time and cross-channel buckets it could consult.
function heuristicInputs(rows: Transaction[], alert: DuplicateGuardOptions['singleAlert']): Transaction[] {
  const eligible = (row: Transaction) => !isApplePayWalletRow(row) && row.walletBound !== true;
  if (!alert) return rows.filter(eligible);
  const { amountFils, ts } = alert;
  const legacyKey = Number.isFinite(ts) ? `s${ts}-${amountFils}` : null;
  const candidates: Transaction[] = [];
  const ids = new Set<string>();
  for (const row of rows) {
    // A corrupt id collision can change which occurrence consume(id) sees.
    if (ids.has(row.id)) return rows.filter(eligible);
    ids.add(row.id);
    if (!eligible(row)) continue;
    // Include all statement rows (including their one-minor-unit tolerance),
    // edited original amounts and evidence that survives money corrections.
    if (saidAmount(row, amountFils) || row.cardPaymentNotifications?.amountFils === amountFils ||
      row.captureEventIdentity !== undefined || isStatementCaptureSource(row.captureSource) ||
      row.smsKey === legacyKey) candidates.push(row);
  }
  return candidates;
}

export function duplicateGuard(
  existing: Transaction[],
  sourceIdentityAlreadyValidated = false,
  options: DuplicateGuardOptions = {},
): DuplicateGuard {
  if (!sourceIdentityAlreadyValidated) {
    existing = existing.filter((row) => isUsableCaptureSourceIdentity(row.smsKey, row.ts));
  }
  let lastMatchedId: string | null = null;
  /** dedupeKey → the capture times filed under it. */
  const seen = new Map<string, SeenOccurrence[]>();
  /** The same stored row can appear in title and cross-channel indexes. */
  const seenById = new Map<string, SeenOccurrence>();
  /** Who has told of each row. Grows as alerts join it. */
  const heardBy = new Map<Heard['row'], Heard>();
  const heardOn = (t: Transaction): Heard => {
    const heard = heardBy.get(t.id) ?? heardOf(t);
    heardBy.set(t.id, heard);
    return heard;
  };
  let lastJoined: ReturnType<DuplicateGuard['takeJoined']> = null;
  /** The alert `c` tells of a row that is there. */
  const joins = (heard: Heard | undefined, c: DuplicateCandidate, at: number | null): void => {
    if (!heard) return;
    lastJoined = { row: heard.row, newApp: c.channel === 'push' && c.app !== undefined && !heard.apps.includes(c.app) };
    const tap = tapOf(c);
    if (tap) heard.tap ??= { ...tap, waiting: false };
    hear(heard, c, at);
  };
  /** Still-unbound live observations whose title is not this reader's own (renamed, or an older reading), for the title-free bind. */
  const renamedLiveObservations: { amountFils: number; occurrence: SeenOccurrence; renamed: boolean; balanceFils?: number }[] = [];
  const note = (
    key: string, ts: number | null, type: TransactionType, amountFils: number, smsKey?: string,
    id?: string, captureInstrument?: CaptureInstrument,
    flags: {
      liveObservation?: boolean; renamed?: boolean; boundLiveCopy?: boolean; liveBalanceFils?: number;
      statement?: Pick<DuplicateCandidate, 'captureSource' | 'statementImportId'>;
      push?: boolean; eventIdentity?: string; textClock?: number; statedBalanceFils?: number; captureBalanceKey?: string;
      told?: boolean; tap?: Tap; heard?: Heard;
      /** The entry of this row under its other amount, "4.50" and the corrected "5.40": one row explains one message. */
      same?: SeenOccurrence;
    } = {},
  ): SeenOccurrence | undefined => {
    // File row clocks are synthetic; only statement matching may use these rows.
    if (isStatementCaptureSource(flags.statement?.captureSource)) return undefined;
    const at = seen.get(key);
    const historyIdentity = smsKey?.startsWith('h') === true;
    const occurrence: SeenOccurrence = flags.same ?? {
      ts, id, type, captureInstrument, historyIdentity, textClock: flags.textClock,
      captureBalanceKey: flags.captureBalanceKey,
      ...(flags.tap ? { tap: flags.tap } : {}),
      ...(flags.heard ? { heard: flags.heard } : {}),
      ...(flags.push ? { push: true } : {}),
      ...(flags.eventIdentity ? { eventIdentity: flags.eventIdentity } : {}),
      ...(flags.statedBalanceFils !== undefined ? { statedBalanceFils: flags.statedBalanceFils } : {}),
      ...(flags.statement && isStatementCaptureSource(flags.statement.captureSource)
        ? { statement: { captureSource: flags.statement.captureSource,
          statementImportId: flags.statement.statementImportId } } : {}),
      liveObservation: flags.liveObservation === true && !historyIdentity,
      // A History row promoted from a live observation has already explained
      // its live copy; it can never absorb another live Message. A typed row
      // that remembers its message has explained the one it can.
      consumed: (historyIdentity && flags.boundLiveCopy === true) || flags.told === true,
    };
    if (at) at.push(occurrence);
    else seen.set(key, [occurrence]);
    if (id) seenById.set(id, occurrence);
    // A renamed live row, or one whose title a later statement re-worded
    // (its stated balance still identifies the Message).
    if (occurrence.liveObservation && (flags.renamed === true || flags.liveBalanceFils !== undefined)) {
      renamedLiveObservations.push({ amountFils, occurrence, renamed: flags.renamed === true,
        ...(flags.liveBalanceFils !== undefined ? { balanceFils: flags.liveBalanceFils } : {}) });
    }
    return occurrence;
  };
  /**
   * Bind one incoming History Message to one GUID-less live Message the user
   * renamed or confirmed in Review, that another parser version read
   * ("Purchase" then, "SHOPRITE IKEJA" now), or whose title a statement claim
   * re-worded ("Outward remittance" became the statement's "Outgoing transfer")
   * when both state the same running balance. An unedited live row parses to
   * the History copy's own title and pairs through the title rule; these
   * cannot, and its s-key carries the receipt time rather than the Message's own. Match by money,
   * direction, instrument and the same-event window, nearest first; the
   * occurrence is consumed so it explains exactly one History copy. Never the
   * reverse direction: a new live Message is not bound to History by money
   * alone, since a different merchant at the same amount is a real purchase.
   */
  const titleFreeObservationMatch = (c: DuplicateCandidate, mine: number | null): SeenOccurrence | undefined => {
    if (c.smsKey?.startsWith('h') !== true || mine === null) return undefined;
    let best: SeenOccurrence | undefined;
    for (const { amountFils, occurrence, renamed, balanceFils } of renamedLiveObservations) {
      if (occurrence.consumed || occurrence.ts === null || amountFils !== c.amountFils || conflictingAlertBalances(occurrence, c) ||
        occurrence.type !== c.type) continue;
      // Not renamed: the same stated balance must say it is the same Message.
      if (!renamed && (!Number.isSafeInteger(c.statedBalanceFils) || balanceFils !== c.statedBalanceFils)) continue;
      if (!compatibleCaptureInstrument(occurrence.captureInstrument, c.captureInstrument)) continue;
      const distance = Math.abs(occurrence.ts - mine);
      if (distance > SAME_EVENT_MS) continue;
      if (!best || distance < Math.abs(best.ts! - mine)) best = occurrence;
    }
    return best;
  };
  // Wallet rows, unbound or bound to one bank alert, keep only their exact
  // receipt identity (noteExact below). A non-exact alert near a bound row
  // goes to the planner's possible-duplicate Review, never a silent merge.
  const heuristicRows = heuristicInputs(existing, options.singleAlert);
  // An edited row still represents the original message. Never consume a
  // different bank payment simply because it equals the correction.
  const observedAmounts = (row: Transaction) => {
    const announced = row.userEdited ? row.cardPaymentNotifications?.amountFils ?? announcedAmount(row) : row.amountFils;
    return announced !== row.amountFils ? [announced, row.amountFils] : [row.amountFils];
  };
  for (const t of heuristicRows) {
    // Locally-created and migrated rows may have no SMS fingerprint but still
    // carry a precise event clock. Treating those as timeless made every
    // identical purchase later that day look like the same event.
    let same: SeenOccurrence | undefined;
    for (const amount of observedAmounts(t)) same = note(dedupeKey(t.date, amount, t.title), candidateTime(t), t.type, amount, t.smsKey, t.id,
      t.captureInstrument, {
        same,
        liveObservation: isLiveMessageObservationRow(t),
        renamed: t.userEdited === true || t.titleEdited === true ||
          (options.parserVersion !== undefined && t.readByParser !== options.parserVersion),
        ...(Number.isSafeInteger(t.statedBalanceFils) ? { liveBalanceFils: t.statedBalanceFils } : {}),
        boundLiveCopy: messageObservationIdOf(t) !== undefined,
        statement: t,
        push: t.source === 'sms' && t.viaPush === true,
        eventIdentity: t.captureEventIdentity, textClock: t.textClock,
        captureBalanceKey: t.captureBalanceKey ?? captureBalanceKey(t.raw),
        told: t.source !== 'sms' && validAbsorbedSourceKeys(t.absorbedSmsKeys).length > 0,
        tap: tapOf(t), ...(t.source === 'sms' ? { heard: heardOn(t) } : {}),
      });
  }
  // Delivery clocks can collide across cards; retain every candidate per key.
  const exactRows = new Map<string, DuplicateCandidate[]>();
  const statementRows = new Map<string, DuplicateCandidate>();
  const noteExact = (c: DuplicateCandidate) => {
    const primary = statementRowKey(c);
    if (primary) statementRows.set(primary, c);
    for (const claim of c.statementOccurrences ?? []) {
      const key = statementRowKey({ captureSource: 'pdf', statementImportId: claim.importId, statementRowIndex: claim.rowIndex });
      if (!key) continue;
      statementRows.set(key, claim.date !== undefined && claim.amountFils !== undefined && claim.type !== undefined
        // A debit-card alert's digits are not the bank account printed in
        // the file. Older claims did not retain that account's digits.
        ? { ...c, date: claim.date, amountFils: claim.amountFils, type: claim.type,
            captureInstrument: claim.captureInstrument, statedBalanceFils: claim.statedBalanceFils, transferEvidence: claim.transferEvidence,
            title: claim.title ?? c.title, userEdited: false, titleEdited: claim.title === undefined ? c.titleEdited : false }
        : c);
    }
    if (!c.smsKey) return;
    const key = canonicalCaptureSourceKey(c.smsKey, c.ts);
    if (isUnboundAndroidSourceKey(key)) return;
    const rows = exactRows.get(key) ?? [];
    rows.push(c);
    exactRows.set(key, rows);
  };
  for (const t of existing) noteExact(t);
  /** Canonical absorbed message identity → the stored row that absorbed it. */
  const absorbedBy = new Map<string, { id: string; typed: boolean }>();
  /**
   * The messages typed rows remember, by their clock. "Lunch 25.00" was the
   * bank app's notice of 12:00:03; the bank's text of 12:00:09, or Message
   * History's copy of a live message, is that payment again: the other kind of
   * copy, the same amount and side, within SAME_EVENT_MS, one for one. PayPal's
   * notice that remembers the bank's waits for the bank's text in the same way.
   */
  const toldClocks: ToldClock[] = [];
  for (const t of existing) {
    if (t.absorbedSmsKeys === undefined) continue;
    const keys = validAbsorbedSourceKeys(t.absorbedSmsKeys);
    const typed = t.source !== 'sms';
    for (const key of keys) if (!absorbedBy.has(key)) absorbedBy.set(key, { id: t.id, typed });
    if (typed) toldClocks.push(...unpairedToldClocks(t, keys));
    else if (t.viaPush === true && !keys.some((key) => key.startsWith('h'))) {
      toldClocks.push(...unpairedToldClocks(t, keys).slice(-1).map((clock) => ({ ...clock, notice: keys.length === 1, row: t })));
    }
  }
  const toldCopy = (c: DuplicateCandidate, mine: number | null): ToldClock | undefined => {
    if (toldClocks.length === 0 || mine === null || !c.smsKey || c.eventKind === 'cardPayment') return undefined;
    const retained = c.smsKey.startsWith('h');
    let best: ToldClock | undefined;
    for (const clock of toldClocks) {
      if (clock.used || (clock.notice ? c.channel === 'push' : clock.retained === retained) ||
        clock.type !== c.type || clock.amountFils !== c.amountFils ||
        Math.abs(clock.ts - mine) > SAME_EVENT_MS || (clock.row && namesAnother(clock.row, c)) ||
        // A booking of days later has its own rules (import-plan.ts bookingCopyFor).
        (clock.row && clock.ts - clock.row.ts! > CROSS_CHANNEL_INSTRUMENT_EVENT_MS)) continue;
      if (!best || Math.abs(clock.ts - mine) < Math.abs(best.ts - mine)) best = clock;
    }
    return best;
  };
  /** Rows of THIS import batch in exactRows (see balanceVeto). */
  const batchExactRows = new WeakSet<object>();
  /**
   * The different-stated-balance veto is batch evidence. Against a STORED
   * row it applies only when both texts are known and differ: a parser that
   * reads a balance differently from the same SMS on re-read must not turn
   * one stored movement into two.
   */
  const balanceVeto = (row: DuplicateCandidate | Transaction, c: DuplicateCandidate): boolean =>
    differentStatedBalance(row.statedBalanceFils, c.statedBalanceFils) &&
    (batchExactRows.has(row) ||
      (typeof row.raw === 'string' && typeof c.raw === 'string' && bodyPrint(row.raw) !== bodyPrint(c.raw)));
  const exactMatch = (key: string, c: DuplicateCandidate) =>
    (exactRows.get(canonicalCaptureSourceKey(key, c.ts)) ?? []).find((row) => key.startsWith('h') || (
      compatibleFunding(row, c) &&
      isStatementCaptureSource(row.captureSource) === isStatementCaptureSource(c.captureSource) &&
      !fromDifferentStatementUploads(row, c) &&
      (!statementRowKey(row) || !statementRowKey(c) || statementRowKey(row) === statementRowKey(c)) &&
      (row.type === c.type || c.eventKind === 'cardPayment' ||
        (row.raw !== undefined && c.raw !== undefined && bodyPrint(row.raw) === bodyPrint(c.raw))) &&
      compatibleCaptureInstrument(row.captureInstrument, c.captureInstrument) &&
      // A batch of alerts delivered in the same second for the same amount
      // shares one `s{ts}-{amount}` key; their stated balances (11,387.53,
      // 11,377.53, 11,367.53) still prove three purchases, never one.
      !balanceVeto(row, c) && !conflictingAlertBalances(row, c)
    ));
  /** A day/amount/direction key still needs a capture time to identify an event. */
  const crossChannel = new Map<string, SeenEvent[]>();
  /** Ledger rows by id, so `consume` does not have to scan every bucket. */
  const crossById = new Map<string, SeenEvent>();
  const noteCross = (key: string, event: SeenEvent) => {
    const rows = crossChannel.get(key);
    if (rows) rows.push(event);
    else crossChannel.set(key, [event]);
    if (event.id) crossById.set(event.id, event);
  };
  /**
   * Captures whose alert text stated its own clock to the second, by the
   * core of that event identity. A notification copy whose event is already
   * here is that event again, however long after it was delivered.
   */
  const byEventIdentity = new Map<string, SeenIdentityEvent[]>();
  const noteEventIdentity = (event: SeenIdentityEvent) => {
    const core = event.eventIdentity.slice(0, 20);
    const rows = byEventIdentity.get(core);
    if (rows) rows.push(event);
    else byEventIdentity.set(core, [event]);
  };
  /** Nearest capture of the same stated event; `pushOnly` limits it to unconsumed stored push rows. */
  const nearestSameEvent = (
    eventIdentity: string, mine: number | null, pushOnly: boolean, candidate: DuplicateCandidate,
  ): SeenIdentityEvent | undefined => {
    let best: SeenIdentityEvent | undefined;
    for (const event of byEventIdentity.get(eventIdentity.slice(0, 20)) ?? []) {
      if (!sameCaptureEvent(event.eventIdentity, eventIdentity) ||
        (event.cross && (conflictingAlertBalances(event.cross, candidate) || differentTextClock(event.cross.textClock, candidate.textClock) ||
          !sameStatedInstrument(event.cross.captureInstrument, candidate.captureInstrument) ||
          (event.cross.titleEdited !== true && !sameMerchantCapture(event.cross.title, candidate.title))))) continue;
      if (pushOnly && (!event.push || !event.id || event.cross?.consumed)) continue;
      if (!best) { best = event; continue; }
      const distance = (e: SeenIdentityEvent) => e.ts === null || mine === null ? Number.POSITIVE_INFINITY : Math.abs(e.ts - mine);
      if (distance(event) < distance(best)) best = event;
    }
    return best;
  };
  /**
   * Statement ↔ live-capture overlap cannot use the push/SMS clock/title rule.
   * Statements commonly provide a date-only timestamp and a card-network
   * descriptor while the live alert provides a real time and friendly merchant.
   * Match only when exactly one side is proven PDF/CSV and the resolved money
   * facts agree. Every row is consumable once, preserving repeated equal charges.
   */
  //
  // Every rule below needs the same or an adjacent day, so rows are bucketed
  // by day and a candidate reads only the nearby buckets instead of every SMS
  // row in the ledger. `seq` restores insertion order across buckets, so the
  // first/best match is the one a full scan would have picked.
  /**
   * FAB texts one transfer twice, a second apart: the request confirmation
   * ("…processed successfully from your account/card XXXX0002", no balance)
   * and the debit alert ("Outward Remittance Debit Account XXXX0002 …
   * Balance …"). The statement prints ONE row. Before this, a History import
   * after the statement healed the statement row with one alert and added
   * the other as a second movement.
   *
   * Deliberately narrow: exactly one side is that ambiguous "account/card"
   * confirmation without a balance, the other names the account; the same
   * account, KNOWN bank and tail, amount and direction, at most 10 s apart,
   * and no two different counterparties. Two transfers to
   * different people, or any pair from another bank's grammar, never pair
   * here. Bucketed by account, bank, tail, amount and direction, so a lookup
   * reads only its own bucket.
   */
  interface AmbiguousTransferAlert {
    ambiguous: boolean;
    ts: number;
    counterparty: { last4?: string; name?: string };
    targetId: string | null;
    candidate: DuplicateCandidate | null;
    paired: boolean;
  }
  const ambiguousTransferPairs = new Map<string, AmbiguousTransferAlert[]>();
  const ambiguousTransferById = new Map<string, AmbiguousTransferAlert[]>();
  const ambiguousTransferAlertOf = (row: {
    accountId?: string; amountFils: number; type: TransactionType; captureSource?: CaptureSource;
    captureInstrument?: CaptureInstrument; statedBalanceFils?: number;
    transferSourceAmbiguous?: boolean; transferCounterparty?: { last4?: string; name?: string };
  }, ts: number | null, targetId: string | null, candidate: DuplicateCandidate | null):
    { key: string; entry: AmbiguousTransferAlert } | null => {
    const instrument = row.captureInstrument;
    // Both sides carry the bank's own transfer form (transfer evidence, which
    // only generic transfer titles get); a "Transfer to <name>" never pairs.
    if (ts === null || !Number.isFinite(ts) || isStatementCaptureSource(row.captureSource) || !instrument ||
      !row.accountId || !/^\d{4}$/.test(instrument.last4) || row.transferCounterparty === undefined) return null;
    const ambiguous = row.transferSourceAmbiguous === true && instrument.kind === 'unknown';
    if (ambiguous ? Number.isSafeInteger(row.statedBalanceFils) : instrument.kind !== 'account') return null;
    const bank = instrument.bankIdentity ?? options.accountBankIdentity?.(row.accountId);
    if (!bank) return null;
    return {
      // Both alerts on the same account: a legacy "Card •0002" never absorbs
      // the bank account's debit (that stays a known duplicate, on the account).
      key: `${row.accountId}|${bank}|${instrument.last4}|${row.amountFils}|${row.type}`,
      entry: { ambiguous, ts, counterparty: row.transferCounterparty, targetId, candidate, paired: false },
    };
  };
  const noteAmbiguousTransferAlert = (alert: ReturnType<typeof ambiguousTransferAlertOf>) => {
    if (!alert) return;
    const bucket = ambiguousTransferPairs.get(alert.key);
    if (bucket) bucket.push(alert.entry);
    else ambiguousTransferPairs.set(alert.key, [alert.entry]);
    if (alert.entry.targetId) {
      const byId = ambiguousTransferById.get(alert.entry.targetId);
      if (byId) byId.push(alert.entry);
      else ambiguousTransferById.set(alert.entry.targetId, [alert.entry]);
    }
  };
  const differentParty = (a?: string, b?: string) => a !== undefined && b !== undefined && a.toLowerCase() !== b.toLowerCase();
  const ambiguousTransferPartner = (c: DuplicateCandidate): AmbiguousTransferAlert | undefined => {
    const mine = ambiguousTransferAlertOf(c, candidateTime(c), null, null);
    if (!mine) return undefined;
    let best: AmbiguousTransferAlert | undefined;
    for (const other of ambiguousTransferPairs.get(mine.key) ?? []) {
      if (other.paired || other.ambiguous === mine.entry.ambiguous ||
        Math.abs(other.ts - mine.entry.ts) > TRANSFER_ALERT_PAIR_MS ||
        differentParty(other.counterparty.last4, mine.entry.counterparty.last4) ||
        differentParty(other.counterparty.name, mine.entry.counterparty.name)) continue;
      if (!best || Math.abs(other.ts - mine.entry.ts) < Math.abs(best.ts - mine.entry.ts)) best = other;
    }
    return best;
  };
  const retireAmbiguousTransferAlerts = (targetId: string) => {
    for (const entry of ambiguousTransferById.get(targetId) ?? []) entry.paired = true;
  };
  /** Set by `consume`; the `add` right after it is that row's replacement. */
  let replacingId: string | null = null;
  let lastAbsorbed: ReturnType<DuplicateGuard['takeAbsorbed']> = null;
  const statementPairByDay = new Map<string | number, SeenStatementPairEvent[]>();
  const statementPairSeq = new Map<SeenStatementPairEvent, number>();
  const statementPairById = new Map<string, SeenStatementPairEvent>();
  // A relay page can interleave several files. Record the occurrence now so
  // the next row sees exactly what it would see after a save and reload.
  const rememberClaim = (row: SeenStatementPairEvent, claim: PostedOccurrence) => {
    const key = `${claim.importId}:${claim.rowIndex}`;
    if (statementRows.has(key)) return;
    row.statementOccurrences = [...(row.statementOccurrences ?? []), claim];
    if (row.posting) row.posting.statementOccurrences = row.statementOccurrences;
    // A claim is about the file's facts, including when an account statement
    // matched a debit-card alert with a different instrument and posting day.
    statementRows.set(key, { id: row.id, ...claim });
  };
  const statementPairDay = (date: string): string | number => {
    const time = Date.parse(`${date}T12:00:00Z`);
    return Number.isFinite(time) ? Math.floor(time / 86_400_000) : `raw:${date}`;
  };
  const noteStatementPair = (event: SeenStatementPairEvent) => {
    const day = statementPairDay(event.date);
    const rows = statementPairByDay.get(day);
    if (rows) rows.push(event);
    else statementPairByDay.set(day, [event]);
    statementPairSeq.set(event, statementPairSeq.size);
    if (event.id) statementPairById.set(event.id, event);
  };
  const statementPairNear = (date: string): SeenStatementPairEvent[] => {
    const day = statementPairDay(date);
    if (typeof day !== 'number') return statementPairByDay.get(day) ?? [];
    const near: SeenStatementPairEvent[] = [];
    const reach = Math.max(STATEMENT_POSTING_LAG_DAYS, STATEMENT_EARLY_DAYS);
    for (let d = day - reach; d <= day + reach; d++) {
      const rows = statementPairByDay.get(d);
      if (rows) near.push(...rows);
    }
    return near.sort((a, b) => statementPairSeq.get(a)! - statementPairSeq.get(b)!);
  };
  const ambiguous = (accountId: string | undefined) => !!accountId &&
    (options.ambiguousAccount ? options.ambiguousAccount(accountId) : UNASSIGNED_CARD_HOLDING.test(accountId));
  const unresolvedAccount = (accountId: string | undefined): boolean =>
    !accountId || ambiguous(accountId) || options.unresolvedAccount?.(accountId) === true;
  const bankOf = (row: Pick<SeenStatementPairEvent, 'statementBank' | 'captureInstrument' | 'accountId'>) =>
    row.statementBank ?? row.captureInstrument?.bankIdentity ??
      (row.accountId ? options.accountBankIdentity?.(row.accountId) : undefined);
  const banksCompatible = (a: string | undefined, b: string | undefined) => !a || !b || a === b;
  /** Set by statementPairMatch when its last match paired a statement account with a debit card. */
  let crossAccountPair = false;
  const statementPairMatch = (c: DuplicateCandidate): SeenStatementPairEvent | undefined => {
    crossAccountPair = false;
    const incomingStatement = isStatementCaptureSource(c.captureSource);
    const incomingUpload = incomingStatement ? statementUploadOf(c) : undefined;
    const occurrence = statementRowKey(c);
    // Instrument compatibility is checked per rule below: a bank-account
    // statement row and a debit-card alert state different digits by design.
    const open = statementPairNear(c.date).filter((row) => {
      if (row.type !== c.type) return false;
      // A live alert can pair only once. A reprint with an ordinal can
      // additionally match the same statement occurrence in ANOTHER file.
      if (row.consumed && !(occurrence && (statementRowKey(row) || row.statementOccurrences?.length))) return false;
      // Neither matching merchant text nor a generic transfer title can
      // override different movement facts. Exact file retries run separately.
      if ((!c.alertOnlyBalance && differentStatedBalance(row.statedBalanceFils, c.statedBalanceFils)) ||
          conflictingStatementTransfers(row.transferEvidence, c.transferEvidence)) return false;
      // With a multi-day posting window, one alert could be claimed by a row
      // in each of two statements (September's 29th, October's 1st) — two
      // different purchases, one of them silently lost. A claim from another
      // upload records that file's posted facts; a reprint of the same
      // purchase keeps its date and amount, a different purchase does not.
      // A weaker row (e.g. an SMS with no reference) must never bridge two
      // contradictory file rows, even when the files arrived on separate days.
      if (row.statementOccurrences?.some((claim) => {
        if (claim.importId === incomingUpload) return false;
        if ((!c.alertOnlyBalance && differentStatedBalance(claim.statedBalanceFils, c.statedBalanceFils)) ||
            conflictingStatementTransfers(claim.transferEvidence, c.transferEvidence)) return true;
        if (!incomingUpload) return false;
        return (claim.date !== undefined && claim.date !== c.date) ||
          (claim.amountFils !== undefined && claim.amountFils !== c.amountFils) ||
          (claim.title !== undefined && !statementDescriptorsAgree(claim.title, c.title)) ||
          !compatibleCaptureInstrument(claim.captureInstrument, c.captureInstrument) ||
          (!claim.captureInstrument && row.accountId !== c.accountId);
      })) return false;
      if (!occurrence) return true;
      const keys = statementKeys(row);
      // An existing transaction can explain only one occurrence in this file,
      // including when earlier occurrences arrived on a previous relay page.
      if (keys.some((key) => key.startsWith(`${incomingUpload}:`) && key !== occurrence)) return false;
      // A suppressed candidate (e.g. a pending Wallet review) is not a posting.
      return !!row.id || !!row.posting;
    });
    const claimable = (row: SeenStatementPairEvent): SeenStatementPairEvent => {
      if (occurrence && !statementKeys(row).includes(occurrence) && (row.statementOccurrences?.length ?? 0) >= 64) {
        throw new Error('Statement occurrence claim capacity exceeded');
      }
      return row;
    };
    // Statement day minus alert day for a statement/alert pair.
    const lagOf = (row: SeenStatementPairEvent) => incomingStatement
      ? statementLagDays(c.date, row.date) : statementLagDays(row.date, c.date);
    // Nearest posting first; a statement dated after the alert is the usual
    // direction, so it outranks one dated the day before.
    const lagScore = (row: SeenStatementPairEvent) => {
      const lag = lagOf(row) ?? Number.POSITIVE_INFINITY;
      return lag >= 0 ? lag * 10 : -lag * 10 + 5;
    };
    // 1. Statement <-> live capture on the SAME resolved account. Provenance
    // permits bounded posting drift, never a contradiction in merchant identity.
    if (c.accountId && !unresolvedAccount(c.accountId)) {
      const sameMoney = open.filter((row) =>
        !!row.accountId &&
        row.accountId === c.accountId &&
        compatibleCaptureInstrument(row.captureInstrument, c.captureInstrument) &&
        isStatementCaptureSource(row.captureSource) !== incomingStatement &&
        Math.abs(row.amountFils - c.amountFils) <= 1 &&
        banksCompatible(bankOf(row), bankOf(c)) &&
        withinPostingLag(lagOf(row)));
      let matches = sameMoney.filter((row) => statementDescriptorsAgree(row.title, c.title));
      if (!matches.length) {
        // The descriptor is not the only identity. The same running balance
        // after the movement is the bank stating it is the same movement
        // (two equal same-day movements leave different balances), so it
        // pairs whatever either side calls it.
        const sameBalance = !c.alertOnlyBalance && Number.isSafeInteger(c.statedBalanceFils)
          ? sameMoney.filter((row) => row.amountFils === c.amountFils && row.statedBalanceFils === c.statedBalanceFils)
          : [];
        // Without a balance, two transfer wordings ("Outward remittance",
        // "Transfer-MOB-LOCAL FT") name no party to disagree on — and a
        // transfer the person renamed keeps no wording at all — but only for
        // the ONE same-direction, exact same-amount row on this account inside
        // the posting window. An ATM withdrawal and a shop never pair this
        // way, and neither does a renamed purchase ("My lunch" is not "BOOK
        // SHOP" just because the money and the day agree). A renamed salary
        // credit still pairs with the bank's "Salary".
        const transferWording = (title: string) => TRANSFER_WORDING.test(title.normalize('NFKC'));
        if (sameBalance.length > 0) matches = sameBalance;
        else if (sameMoney.length === 1 && sameMoney[0].amountFils === c.amountFils &&
          ((transferWording(c.title) &&
            ((sameMoney[0].renamed === true && sameMoney[0].transfer === true) || transferWording(sameMoney[0].title))) ||
          // A salary the person renamed, against the bank's "Salary".
          (sameMoney[0].renamed === true && c.type === 'income' && structuralKindOf(c.title) === 'salary'))) {
          matches = sameMoney;
        }
      }
      if (matches.length) {
        matches.sort((a, b) => {
          const score = (row: SeenStatementPairEvent) => lagScore(row) + Math.abs(row.amountFils - c.amountFils);
          return score(a) - score(b);
        });
        return claimable(matches[0]);
      }
    }
    // 1b. A purchase made with a DEBIT card is alerted against the card and
    // printed on the ACCOUNT statement it draws from. Pair them only when
    // both sides positively name the same bank, the statement side is a bank
    // account, the alert side is a debit (or untyped) card, and the exact
    // amount, posting window and merchant agree. A credit card is a separate
    // liability and never pairs this way.
    if (c.accountId && !unresolvedAccount(c.accountId) && options.accountInstrument) {
      const statementSideIsAccount = (row: Pick<SeenStatementPairEvent, 'accountId' | 'captureInstrument'>) =>
        !!row.accountId && options.accountInstrument!(row.accountId) === 'account' &&
        (!row.captureInstrument || row.captureInstrument.kind === 'account' || row.captureInstrument.kind === 'unknown');
      const alertSideIsDebitCard = (row: Pick<SeenStatementPairEvent, 'accountId' | 'captureInstrument'>) => {
        if (!row.accountId) return false;
        const kind = options.accountInstrument!(row.accountId);
        const stated = row.captureInstrument?.kind;
        // Positive debit evidence is required — the account's card type or
        // the alert's own wording (mada is a debit card). An untyped card may
        // be a credit card, which is a separate liability.
        return (kind === 'debit' || kind === 'card') && (kind === 'debit' || stated === 'debit') &&
          (stated === undefined || stated === 'debit' || stated === 'unknown');
      };
      const matches = open.filter((row) => {
        if (!row.accountId || row.accountId === c.accountId || unresolvedAccount(row.accountId) ||
          isStatementCaptureSource(row.captureSource) === incomingStatement || row.amountFils !== c.amountFils) return false;
        const [statementSide, alertSide] = incomingStatement ? [c, row] : [row, c];
        if (!statementSideIsAccount(statementSide) || !alertSideIsDebitCard(alertSide)) return false;
        const left = bankOf(row);
        const right = bankOf(c);
        return !!left && left === right && withinPostingLag(lagOf(row)) &&
          statementDescriptorsAgree(row.title, c.title);
      });
      if (matches.length) {
        matches.sort((a, b) => lagScore(a) - lagScore(b));
        crossAccountPair = true;
        return claimable(matches[0]);
      }
    }
    // 1c. A live alert the planner could not attribute because its stated
    // tail matched two accounts (a senderless iPhone History alert beside an
    // older bankless "Account •0002") waits in a staging holding, so rule 1's
    // same-account test can never meet the statement row that IS that
    // movement — and a statement imported first was duplicated. Pair them
    // only on the alert's own stated instrument tail, the exact amount,
    // direction, the same posting day and agreeing descriptor, and only when
    // exactly ONE row qualifies; the statement row keeps its account and any
    // decision the person made. Either order.
    const statedTail = (row: Pick<SeenStatementPairEvent, 'captureInstrument'>) => row.captureInstrument?.last4;
    if (statedTail(c) && (incomingStatement ? !!c.accountId && !unresolvedAccount(c.accountId)
      : ambiguous(c.accountId))) {
      const matches = open.filter((row) => {
        if (isStatementCaptureSource(row.captureSource) === incomingStatement || row.amountFils !== c.amountFils) return false;
        const [statementSide, alertSide] = incomingStatement ? [c, row] : [row, c];
        return ambiguous(alertSide.accountId) && !!statementSide.accountId &&
          !unresolvedAccount(statementSide.accountId) &&
          statedTail(row) === statedTail(c) &&
          compatibleCaptureInstrument(row.captureInstrument, c.captureInstrument) &&
          banksCompatible(bankOf(statementSide), alertSide.captureInstrument?.bankIdentity) &&
          // The same posting day: with no account to anchor it, a statement
          // row may not absorb an equal transfer the next day.
          statementDescriptorsAgree(row.title, c.title) && row.date === c.date;
      });
      if (matches.length === 1) return claimable(matches[0]);
    }
    // 2. Statement <-> statement from ANOTHER upload: the same day, amount,
    // direction and account, whatever each file's row order put on the clock.
    // An unassigned holding or issuer name does not prove account ownership.
    // Different files need a positively resolved account as well as row facts.
    if (incomingUpload && c.accountId && !unresolvedAccount(c.accountId)) {
      const match = open.find((row) =>
        isStatementCaptureSource(row.captureSource) &&
        fromDifferentStatementUploads(row, c) &&
        compatibleCaptureInstrument(row.captureInstrument, c.captureInstrument) &&
        row.accountId === c.accountId &&
        row.amountFils === c.amountFils &&
        row.date === c.date &&
        banksCompatible(bankOf(row), bankOf(c)) &&
        statementDescriptorsAgree(row.title, c.title));
      if (match) return claimable(match);
    }
    // Bank/date/merchant/amount cannot identify which account an unlabelled
    // file describes. Preserve an uncertain overlap instead of deleting money.
    return undefined;
  };
  /** Opposite alerts for one card payment: bank-account debit + card receipt. */
  const cardPayments = new Map<string, SeenCardPayment[]>();
  const cardPaymentById = new Map<string, SeenCardPayment>();
  const noteCardPayment = (key: string, event: SeenCardPayment) => {
    const rows = cardPayments.get(key);
    if (rows) rows.push(event);
    else cardPayments.set(key, [event]);
    if (event.id) cardPaymentById.set(event.id, event);
  };
  const manualPayments = new Map<string, SeenManualPayment[]>();
  const noteManualPayment = (key: string) => {
    const rows = manualPayments.get(key);
    if (rows) rows.push({ consumedSides: new Set() });
    else manualPayments.set(key, [{ consumedSides: new Set() }]);
  };
  for (const t of heuristicRows) {
    if (t.source === 'sms' && !isStatementCaptureSource(t.captureSource)) {
      const cross: SeenEvent = {
        ts: Number.isFinite(t.ts) ? t.ts! : keyTime(t.smsKey),
        cashOutAccountId: t.cashOutAccountId,
        channel: t.viaPush ? 'push' : 'inbox',
        id: t.id,
        heard: heardOn(t),
        title: t.title,
        captureInstrument: t.captureInstrument,
        userEdited: t.userEdited,
        textClock: t.textClock,
        titleEdited: t.titleEdited,
        tap: tapOf(t),
        captureBalanceKey: t.captureBalanceKey ?? captureBalanceKey(t.raw),
      };
      for (const amount of observedAmounts(t)) noteCross(crossChannelKey(t.date, amount, t.type), cross);
      if (typeof t.captureEventIdentity === 'string' && CAPTURE_EVENT_IDENTITY.test(t.captureEventIdentity)) {
        noteEventIdentity({
          eventIdentity: t.captureEventIdentity, ts: cross.ts, push: t.viaPush === true, id: t.id, cross,
        });
      }
      // Rows keep their transfer evidence through any edit; a retitle must not
      // turn the stored half of a FAB pair back into a missing partner.
      if (t.transferEvidence !== undefined && t.captureInstrument !== undefined) {
        noteAmbiguousTransferAlert(ambiguousTransferAlertOf({
          ...t,
          transferSourceAmbiguous: t.transferEvidence.sourceKindAmbiguous === true,
          transferCounterparty: { last4: t.transferEvidence.counterparty?.last4, name: t.transferEvidence.counterpartyName },
        }, cross.ts, t.id, null));
      }
    }
    // Statement provenance is persisted on parser-owned rows, but older live
    // SMS rows legitimately have no captureSource at all. Index both groups;
    // the matcher itself requires exactly one side to be PDF/CSV.
    if (t.source === 'sms' || isStatementCaptureSource(t.captureSource)) {
      noteStatementPair({
        date: t.date,
        amountFils: t.amountFils,
        type: t.type,
        title: t.title,
        accountId: t.accountId,
        captureInstrument: t.captureInstrument,
        captureSource: t.captureSource,
        statementImportId: t.statementImportId,
        statementRowIndex: t.statementRowIndex,
        statementOccurrences: t.statementOccurrences,
        statementBank: t.statementBank,
        transferEvidence: t.transferEvidence,
        // The person typed this title over a parsed row's (titleEdited on a row
        // that kept its captured instrument). A category-only edit is not a
        // rename, and a row confirmed from Review (reviewConfirmed, or promoted
        // with no captured instrument) has no parsed title it replaced.
        renamed: t.titleEdited === true && t.captureInstrument !== undefined && t.reviewConfirmed !== true,
        // A transfer by the ledger's reading, or by the transfer evidence its
        // alert carried (a renamed row keeps that, not its wording).
        transfer: t.isTransfer === true || t.transferEvidence !== undefined,
        ...(Number.isSafeInteger(t.statedBalanceFils) ? { statedBalanceFils: t.statedBalanceFils } : {}),
        id: t.id,
        consumed: false,
      });
    }
    if (t.cardPaymentSide && !isStatementCaptureSource(t.captureSource)) {
      const leg: SeenCardPayment = {
        cashOutAccountId: t.cashOutAccountId,
        date: t.date,
        ts: Number.isFinite(t.ts) ? t.ts! : keyTime(t.smsKey),
        side: t.cardPaymentSide,
        liveObservation: isLiveMessageObservationRow(t),
        title: t.title,
        historyIdentity: t.smsKey?.startsWith('h') === true,
        id: t.id,
        paired: false,
      };
      for (const amount of observedAmounts(t)) noteCardPayment(`${amount}|${t.accountId}`, leg);
    }
    if (t.source === 'manual' && t.type === 'income' && t.isTransfer === true) {
      noteManualPayment(`${t.date}|${t.amountFils}|${t.accountId}`);
    }
  }
  // Bound Wallet rows stay out of the loose indexes above, but a bank
  // statement row for the same purchase must still pair with them one-to-one;
  // otherwise the statement would add the purchase a second time.
  for (const t of existing) {
    if (t.walletBound !== true || t.source !== 'sms') continue;
    noteStatementPair({
      date: t.date,
      amountFils: t.amountFils,
      type: t.type,
      title: t.title,
      accountId: t.accountId,
      captureInstrument: t.captureInstrument,
      captureSource: t.captureSource,
      statementImportId: t.statementImportId,
      statementRowIndex: t.statementRowIndex,
      statementOccurrences: t.statementOccurrences,
      statementBank: t.statementBank,
      transferEvidence: t.transferEvidence,
      statedBalanceFils: t.statedBalanceFils,
      id: t.id,
      consumed: false,
    });
  }

  return {
    has(c) {
      replacingId = null;
      lastAbsorbed = null;
      lastJoined = null;
      if (!isUsableCaptureSourceIdentity(c.smsKey, c.ts)) { lastMatchedId = null; return false; }
      lastMatchedId = null;
      const statementKey = statementRowKey(c);
      const statementRow = statementKey ? statementRows.get(statementKey) : undefined;
      if (statementRow) {
        // A file occurrence cannot change its posted financial facts on retry.
        // Hold the source for recovery instead of editing money or adding a copy.
        if ((!statementRow.userEdited && (statementRow.date !== c.date || statementRow.amountFils !== c.amountFils || statementRow.type !== c.type ||
            !compatibleCaptureInstrument(statementRow.captureInstrument, c.captureInstrument) ||
            conflictingStatementTransfers(statementRow.transferEvidence, c.transferEvidence) ||
            (!c.alertOnlyBalance && differentStatedBalance(statementRow.statedBalanceFils, c.statedBalanceFils)))) ||
            (!statementRow.userEdited && !statementRow.titleEdited && !statementDescriptorsAgree(statementRow.title, c.title))) {
          throw new Error('Statement row identity conflicts with stored financial facts');
        }
        if (statementRow.id) {
          const paired = statementPairById.get(statementRow.id);
          if (paired) paired.consumed = true;
        }
        lastMatchedId = statementRow.id ?? null;
        return true;
      }
      const exact = c.smsKey ? exactMatch(c.smsKey, c) : undefined;
      if (exact) {
        if (isStatementCaptureSource(c.captureSource) && exact.id) {
          const paired = statementPairById.get(exact.id);
          if (paired) paired.consumed = true;
        }
        lastMatchedId = exact.id ?? null;
        return true;
      }
      // FAB's second alert of a transfer, absorbed into a row on an earlier
      // import (ambiguousTransferPairs): the same Message again, whatever has
      // since happened to that row. Dropped as it was then, never a heal.
      const absorbing = absorbedBy.size > 0 && !isStatementCaptureSource(c.captureSource)
        ? absorbedBy.get(toldSourceKey(c.smsKey, c.ts) ?? '') : undefined;
      if (absorbing) {
        retireAmbiguousTransferAlerts(absorbing.id);
        // A typed row has its own words. What the message says is known for
        // this scan, so a second delivery of it is recognised by its title.
        if (absorbing.typed) this.add(c);
        return true;
      }
      // The live Shortcut/Android identity predates history GUID hashing, but
      // its `s{exact-message-time}-{amount}` key is still a strong bridge.
      // Use it before merchant-title matching so a parser upgrade (or a user's
      // corrected title) cannot leave the same Message counted twice. Consume
      // it one-to-one: another history GUID at the same second is a real row.
      if (c.smsKey?.startsWith('h') && Number.isFinite(c.ts)) {
        const legacyId = exactMatch(`s${c.ts}-${c.amountFils}`, c)?.id;
        const occurrence = legacyId ? seenById.get(legacyId) : undefined;
        if (legacyId && occurrence && !occurrence.consumed) {
          occurrence.consumed = true;
          lastMatchedId = legacyId;
          return true;
        }
      }
      const mine = candidateTime(c);
      // A bank-app notification whose stated event (clock to the second,
      // money, card) is already captured — as another copy of the same push
      // or as the bank SMS about it — is that event again, whenever it was
      // delivered. Many copies may fold into one row: they ARE one event.
      if (c.channel === 'push' && c.eventIdentity) {
        const same = nearestSameEvent(c.eventIdentity, mine, false, c);
        if (same) {
          // An SMS row now explains this push; it must not also explain a
          // different push through the money/clock rule below.
          if (!same.push && same.cross) same.cross.consumed = true;
          // Only another copy of the same push may be healed from this parse.
          lastMatchedId = same.push ? same.id ?? null : null;
          return true;
        }
      }
      if (c.eventKind === 'cardPayment' && c.accountId && !statementRowKey(c)) {
        const side = c.cardPaymentSide ?? 'unknown';
        const manual = (
          manualPayments.get(`${c.date}|${c.amountFils}|${c.accountId}`) ?? []
        ).find((row) => !row.consumedSides.has(side));
        if (manual) {
          manual.consumedSides.add(side);
          return true;
        }
      }
      if (isStatementCaptureSource(c.captureSource)) {
        const statementMatch = statementPairMatch(c);
        if (statementMatch) {
          if (statementRowKey(c)) {
            lastMatchedId = statementMatch.id ?? null;
            rememberClaim(statementMatch, statementOccurrence(c.statementImportId!, c.statementRowIndex!,
              c.date, c.amountFils, c.type, c.title, c));
            // Do not spend a statement's live-alert slot on a second file.
            if (!isStatementCaptureSource(statementMatch.captureSource)) statementMatch.consumed = true;
          } else statementMatch.consumed = true;
        }
        return statementMatch !== undefined;
      }
      if (c.eventKind === 'cardPayment' && c.accountId && c.cardPaymentSide) {
        const candidateIsHistory = c.smsKey?.startsWith('h') === true;
        const rows = cardPayments.get(`${c.amountFils}|${c.accountId}`) ?? [];
        const paired = rows.find(
          (row) =>
            !row.paired &&
            row.side !== c.cardPaymentSide &&
            compatibleFunding(row, c) &&
            sameOrAdjacentDate(row.date, c.date) &&
            closeEnough(row.ts, mine, CARD_PAYMENT_PAIR_MS),
        );
        if (paired) {
          paired.paired = true;
          lastMatchedId = paired.id ?? null;
          return true;
        }
        // Provider/delivery copies on the SAME side can still race by seconds.
        // Once an opposite side has been consumed, however, it cannot act as
        // a generic title duplicate for every later genuine receipt.
        const sameSide = rows.find(
          (row) =>
              // Exact historical identity was handled by seenSms. Two
              // different retained Messages on the same settlement side are
              // two events; an opposite side is still one settlement pair.
              !(candidateIsHistory && row.historyIdentity) &&
              !(c.liveObservation && row.liveObservation) &&
              compatibleFunding(row, c) &&
              (!(candidateIsHistory || row.historyIdentity) || !row.paired) &&
              row.side === c.cardPaymentSide &&
              // Seconds apart, but either side of midnight: the provider
              // stamped 23:59:58 and the delivery receiver 00:00:03, so an
              // exact date test filed one settlement as two. The event window
              // is what separates the copies from a genuine repeat — a real
              // second payment is minutes away, not seconds.
              sameOrAdjacentDate(row.date, c.date) &&
              row.title.toLowerCase() === c.title.toLowerCase() &&
            closeEnough(row.ts, mine, SAME_EVENT_MS),
        );
        if (sameSide) {
          // One live capture may account for one historical Message, not every
          // equal payment in the next two minutes.
          if (candidateIsHistory || sameSide.historyIdentity) sameSide.paired = true;
          lastMatchedId = sameSide.id ?? null;
          return true;
        }
      } else {
        const at = seen.get(dedupeKey(c.date, c.amountFils, c.title));
        if (at) {
          // Two different GUID-derived identities are two different retained
          // Apple Messages, even when the bank stamped both in the same
          // second. Exact re-imports were already caught by seenSms above.
          // Continue comparing against Android/live captures so importing
          // history after enabling live capture still removes overlap.
          // Likewise two GUID-less live observations are two delivered
          // Messages: the native queue stages each Message once.
          const incomingLive = c.liveObservation === true && !c.smsKey?.startsWith('h');
          // Two copies from the bank app that each state their event, and
          // state different ones (another second, or a different balance at
          // the same second), are two charges however close their delivery.
          const incomingPush = c.channel === 'push';
          const tap = tapOf(c);
          const comparable = at.filter((row) =>
            !anotherTap(tapOn(row), tap) &&
            !(incomingPush && heardFrom(row.heard, c, mine)) &&
            !differentTextClock(row.textClock, c.textClock) &&
            !conflictingAlertBalances(row, c) &&
            !differentStatedBalance(row.statedBalanceFils, c.statedBalanceFils) &&
            !(incomingPush && row.push === true && distinctCaptureEvents(row.eventIdentity, c.eventIdentity)) &&
            row.type === c.type &&
            !(row.statement && fromDifferentStatementUploads(row.statement, c)) &&
            compatibleCaptureInstrument(row.captureInstrument, c.captureInstrument) &&
            !(c.smsKey?.startsWith('h') && row.historyIdentity) &&
            !(incomingLive && row.liveObservation));
          const oneToOne = (occurrence: SeenOccurrence) => c.smsKey?.startsWith('h') === true ||
            incomingLive || occurrence.historyIdentity || occurrence.liveObservation;
          // Same day, same amount, same name. That is one event captured twice
          // UNLESS both sides carry a timestamp and those are far enough apart
          // to be two separate visits. Without this the second identical charge
          // of the day was silently dropped and the user's spending under-read
          // — the comment here claimed both rows survived; the code kept one.
          if (mine === null && comparable.length > 0) return true;
          // The nearest one: a text between two of PayPal's notices is of the first of them.
          const timed = comparable.filter(
            (occurrence) =>
              (!oneToOne(occurrence) || !occurrence.consumed) &&
              occurrence.ts !== null &&
              Math.abs(occurrence.ts - mine!) <= SAME_EVENT_MS,
          ).sort((a, b) => Math.abs(a.ts! - mine!) - Math.abs(b.ts! - mine!))[0];
          if (timed) {
            // Exact history/live overlap is one-to-one. Without consuming the
            // live occurrence it silences every distinct historical Message
            // the bank happened to timestamp in the same two-minute window.
            if (oneToOne(timed)) timed.consumed = true;
            joins(timed.heard, c, mine);
            lastMatchedId = timed.id ?? null;
            return true;
          }
          // A row with no event clock at all — every manually added row, since
          // add-transaction and the card-payment sheet write no `ts`. It does
          // explain the bank's message about it, but only ONE of them: treating
          // it as a permanent day-long veto meant a user who logged an AED 400
          // Salik top-up by hand lost the genuine second one nine hours later.
          const timeless = comparable.find((o) => o.ts === null && !o.consumed);
          if (timeless) {
            timeless.consumed = true;
            lastMatchedId = timeless.id ?? null;
            return true;
          }
        }
        const observation = titleFreeObservationMatch(c, mine);
        if (observation) {
          observation.consumed = true;
          lastMatchedId = observation.id ?? null;
          return true;
        }
      }
      // The other alert of a transfer FAB texted twice (ambiguousTransferPairs).
      const sibling = ambiguousTransferPairs.size > 0 ? ambiguousTransferPartner(c) : undefined;
      if (sibling) {
        sibling.paired = true;
        // Not a heal: the row keeps what the first alert (or its statement
        // row) gave it. This alert's stated balance has already reached the
        // account as its snapshot.
        lastAbsorbed = { targetId: sibling.targetId, candidate: sibling.candidate };
        return true;
      }
      const statementMatch = statementPairMatch(c);
      if (statementMatch) {
        statementMatch.consumed = true;
        // This alert is now that statement row: FAB's other alert of the same
        // transfer pairs with it there, so the pair stays one movement.
        if (!crossAccountPair) noteAmbiguousTransferAlert(ambiguousTransferAlertOf(c, mine, statementMatch.id ?? null, null));
        // Never let a later statement descriptor overwrite a richer live row.
        // In the reverse direction the live capture may heal the stored row,
        // which keeps its persisted statement provenance for future reimports.
        // Not across instruments: a debit-card alert healing an account
        // statement row would move a file occurrence onto the card and make
        // the next import of that same file conflict. The alert is dropped.
        if (!isStatementCaptureSource(c.captureSource) && !crossAccountPair) {
          lastMatchedId = statementMatch.id ?? null;
        }
        return true;
      }
      // Deliberately asymmetric. Only a PUSH is dropped for merely matching
      // the money, the day and the direction — SMS has the fuller text and
      // the better parse, so it wins. When the SMS is the one arriving
      // second, `supersedes` replaces the push row instead of dropping this.
      if (c.channel === 'push') {
        const rows = crossChannel.get(crossChannelKey(c.date, c.amountFils, c.type)) ?? [];
        const match = rows.find(
          (row) =>
            row.channel !== 'push' &&
            !row.consumed && !heardFrom(row.heard, c, mine) &&
            !conflictingAlertBalances(row, c) &&
            compatibleFunding(row, c) &&
            compatibleCaptureInstrument(row.captureInstrument, c.captureInstrument) &&
            !differentTextClock(row.textClock, c.textClock) &&
            crossChannelPair(row, c) &&
            closeEnough(row.ts, mine, CROSS_CHANNEL_EVENT_MS),
        ) ?? nearestLaggedCrossChannel(rows, c, mine, 'inbox');
        if (match) {
          // One SMS row accounts for one notification. Left uncounted, a
          // single AED 25 SMS silenced every AED 25 push in the next two
          // minutes, and the second real charge was never imported at all.
          // Where the app is known, another app may still tell of this text's payment, but not of another shop.
          if (!c.app || !match.heard) match.consumed = true;
          else if (GENERIC_CAPTURE_TITLES.has(match.title.trim().toLowerCase())) match.title = c.title;
          joins(match.heard, c, mine);
          lastMatchedId = match.id ?? null;
          return true;
        }
      }
      const told = toldCopy(c, mine);
      // A captured notice this text replaces is the closer match.
      if (told && !this.supersedes(c)) {
        told.used = true;
        lastAbsorbed = { targetId: told.id, candidate: null, told: true };
        return true;
      }
      return false;
    },
    takeMatchedId() {
      const id = lastMatchedId;
      lastMatchedId = null;
      return id;
    },
    heardOf(row) {
      return heardBy.get(row);
    },
    takeJoined() {
      const joined = lastJoined;
      lastJoined = null;
      return joined;
    },
    takeAbsorbed() {
      const absorbed = lastAbsorbed;
      lastAbsorbed = null;
      return absorbed;
    },
    supersedes(c) {
      if (!isUsableCaptureSourceIdentity(c.smsKey, c.ts)) return null;
      if (c.channel === 'push' || isStatementCaptureSource(c.captureSource)) return null;
      const mine = candidateTime(c);
      // The SMS about an event a stored push row already stated replaces
      // that row, however far apart they arrived; nearest first, one row.
      if (c.eventIdentity) {
        const same = nearestSameEvent(c.eventIdentity, mine, true, c);
        if (same?.id) return same.id;
      }
      const rows = crossChannel.get(crossChannelKey(c.date, c.amountFils, c.type)) ?? [];
      let best: SeenEvent | null = null;
      for (const row of rows) {
        if (
          row.channel !== 'push' ||
          !row.id ||
          row.consumed || heardFrom(row.heard, c, mine) ||
          conflictingAlertBalances(row, c) ||
          !compatibleCaptureInstrument(row.captureInstrument, c.captureInstrument) ||
          differentTextClock(row.textClock, c.textClock) ||
          !crossChannelPair(row, c) ||
          !closeEnough(row.ts, mine, CROSS_CHANNEL_EVENT_MS)
        ) {
          continue;
        }
        if (!best || nearer(row, best, c, mine!)) best = row;
      }
      const lagged = nearestLaggedCrossChannel(rows, c, mine, 'push');
      if (lagged?.id && (!best || nearer(lagged, best, c, mine!))) best = lagged;
      return best?.id ?? null;
    },
    consume(id) {
      replacingId = id;
      const row = crossById.get(id);
      if (row) row.consumed = true;
      const occurrence = seenById.get(id);
      if (occurrence) occurrence.consumed = true;
      const cardPayment = cardPaymentById.get(id);
      if (cardPayment) cardPayment.paired = true;
      const statementPair = statementPairById.get(id);
      if (statementPair) statementPair.consumed = true;
      // It has its text now. The notice it remembers waits for no other.
      for (const clock of toldClocks) if (clock.row && clock.id === id) clock.used = true;
    },
    consumeCapture(id) {
      // Exact source identity has accounted for this row in the ordinary
      // title/cross-channel indexes, but it has not consumed the other alert
      // for the same card settlement. Marking `paired` here made a repeated
      // history import offer the opposite debit/receipt leg as new every time.
      const row = crossById.get(id);
      if (row) row.consumed = true;
      const occurrence = seenById.get(id);
      if (occurrence) occurrence.consumed = true;
      const statementPair = statementPairById.get(id);
      if (statementPair) statementPair.consumed = true;
    },
    hasStatementOccurrence(key) {
      return statementRows.has(key);
    },
    claimStatement(id, claim) {
      const row = statementPairById.get(id);
      if (row) rememberClaim(row, claim);
    },
    add(c, posting, joined) {
      if (!isUsableCaptureSourceIdentity(c.smsKey, c.ts)) return;
      const ts = candidateTime(c);
      // consume(id) then add(c): c replaces that stored row (a supersede, a
      // protected push, a source correction). One movement, one pair entry.
      const replaced = replacingId;
      replacingId = null;
      if (replaced) retireAmbiguousTransferAlerts(replaced);
      noteAmbiguousTransferAlert(ambiguousTransferAlertOf(c, ts, c.id ?? replaced ?? null, c.id || replaced ? null : c));
      const heard: Heard = joined ?? (replaced ? heardBy.get(replaced) : undefined) ?? { row: c, apps: [], notices: [], text: false, tap: tapOf(c) };
      hear(heard, c, ts);
      heardBy.set(c, heard);
      note(dedupeKey(c.date, c.amountFils, c.title), ts, c.type, c.amountFils, c.smsKey, c.id,
        c.captureInstrument, {
          liveObservation: c.liveObservation === true, statement: c,
          push: c.channel === 'push', eventIdentity: c.eventIdentity, textClock: c.textClock,
          captureBalanceKey: c.captureBalanceKey,
          statedBalanceFils: c.statedBalanceFils, tap: tapOf(c), heard,
        });
      batchExactRows.add(c);
      noteExact(c);
      const cross: SeenEvent = {
        ts,
        cashOutAccountId: c.cashOutAccountId,
        channel: c.channel ?? 'inbox',
        captureBalanceKey: c.captureBalanceKey,
        textClock: c.textClock,
        id: c.id,
        title: c.title,
        captureInstrument: c.captureInstrument,
        tap: tapOf(c),
        heard,
      };
      if (!isStatementCaptureSource(c.captureSource)) {
        noteCross(crossChannelKey(c.date, c.amountFils, c.type), cross);
      }
      if (c.eventIdentity && CAPTURE_EVENT_IDENTITY.test(c.eventIdentity)) {
        noteEventIdentity({ eventIdentity: c.eventIdentity, ts, push: c.channel === 'push', id: c.id, cross });
      }
      noteStatementPair({
        posting,
        date: c.date,
        amountFils: c.amountFils,
        type: c.type,
        title: c.title,
        accountId: c.accountId,
        captureInstrument: c.captureInstrument,
        captureSource: c.captureSource,
        statementImportId: c.statementImportId,
        statementRowIndex: c.statementRowIndex,
        statementOccurrences: c.statementOccurrences,
        statementBank: c.statementBank,
        transferEvidence: c.transferEvidence,
        ...(!c.alertOnlyBalance && Number.isSafeInteger(c.statedBalanceFils) ? { statedBalanceFils: c.statedBalanceFils } : {}),
        id: c.id,
        consumed: false,
      });
      if (c.eventKind === 'cardPayment' && c.accountId && c.cardPaymentSide &&
        !isStatementCaptureSource(c.captureSource)) {
        noteCardPayment(`${c.amountFils}|${c.accountId}`, {
          cashOutAccountId: c.cashOutAccountId,
          date: c.date,
          ts,
          side: c.cardPaymentSide,
          liveObservation: c.liveObservation === true,
          title: c.title,
          historyIdentity: c.smsKey?.startsWith('h') === true,
          id: c.id,
          paired: false,
        });
      }
    },
  };
}

/**
 * Repair duplicates already persisted by older capture code.
 *
 * This is intentionally narrower than import-time matching. A migration is
 * allowed to merge only when source identity is strong: the exact same SMS
 * fingerprint, a push/SMS pair within the event window, or two byte-equivalent
 * parsed SMS rows within 30 seconds (provider inbox + delivery receiver), or
 * the opposite alerts for one card settlement on the exact same account.
 * A user-edited row is never removed or overwritten: when one strong-identity
 * copy is edited only the unedited copy is discarded; two edited copies stay.
 * Same-day/same-value alone is never enough. The fuller SMS otherwise wins
 * over a push, including its card account.
 */
export function reconcileCaptureDuplicates(transactions: Transaction[]): Transaction[] {
  const kept: Transaction[] = [];
  let changed = false;
  // The time/title, cross-channel and repayment comparisons all require
  // equal amounts on two SMS rows. Do not build or probe those buckets
  // for a unique amount. Exact source and stated-event indexes still see
  // every eligible row, including a re-read with a corrected amount.
  const repeatedAmount = new Map<number, boolean>();
  for (const row of transactions) {
    if (row.source === 'sms') repeatedAmount.set(row.amountFils, repeatedAmount.has(row.amountFils));
  }
  // Every capture and every launch run this over the whole ledger, so the
  // time-bucketed indexes are keyed on each row's own fingerprint alone and
  // hold flat lists in insertion order instead of one composite
  // `${fingerprint}|${bucket}` string per bucket. A bucket is an integer and
  // holds no "|", so such a string names exactly one (fingerprint, bucket)
  // pair: scanning a fingerprint's list for one bucket yields precisely the
  // rows, in precisely the order, the composite keys did, without building and
  // hashing a string per probe.
  // Source identities usually occur only once. Keep the first index inline,
  // promoting to an insertion-ordered list only when another row shares it.
  type IdentityIndex = Map<string, number | number[]>;
  const bySmsKey: IdentityIndex = new Map();
  /** crossChannelKey -> [crossBucket, laggedBucket, index, ...]. */
  const byCross = new Map<string, number[]>();
  /** dedupeKey -> [titleBucket, index, ...]. */
  const byTitle = new Map<string, number[]>();
  /** amount|account -> [cardPaymentBucket, index, ...]. */
  const byCardPayment = new Map<string, number[]>();
  /** captureEventIdentity core for rows whose alert stated its clock to the second. */
  const byEventIdentity: IdentityIndex = new Map();
  const eventIdentityCore = (t: Transaction): string | undefined =>
    typeof t.captureEventIdentity === 'string' && CAPTURE_EVENT_IDENTITY.test(t.captureEventIdentity)
      ? t.captureEventIdentity.slice(0, 20) : undefined;
  const pairedCardPayments = new Set<number>();
  /** A kept row that absorbed a lagged cross-channel copy explains exactly one. */
  const laggedAbsorbed = new Set<number>();

  const timeOf = (t: Transaction): number | null =>
    Number.isFinite(t.ts) ? t.ts! : keyTime(t.smsKey);

  const pushIndex = (map: IdentityIndex, key: string, index: number) => {
    const rows = map.get(key);
    if (rows === undefined) map.set(key, index);
    else if (typeof rows === 'number') map.set(key, [rows, index]);
    else rows.push(index);
  };
  const pushPair = (map: Map<string, number[]>, key: string, slot: number, index: number) => {
    const rows = map.get(key);
    if (rows) rows.push(slot, index);
    else map.set(key, [slot, index]);
  };
  const pushTriple = (map: Map<string, number[]>, key: string, slot: number, lagged: number, index: number) => {
    const rows = map.get(key);
    if (rows) rows.push(slot, lagged, index);
    else map.set(key, [slot, lagged, index]);
  };
  const bucket = (ts: number, width: number) => Math.floor(ts / width);
  // Unchanged rows can reuse the source key even for unique amounts. A merged
  // row must recompute all its keys, since the preferred capture can change.
  type TimeKeys = { cross: string; title: string };
  const noteAt = (
    row: Transaction,
    index: number,
    sourceKey?: string,
    keys?: TimeKeys,
  ) => {
    if (row.smsKey) pushIndex(bySmsKey, sourceKey ?? canonicalCaptureSourceKey(row.smsKey, row.ts), index);
    if (row.source === 'sms') {
      const core = eventIdentityCore(row);
      if (core !== undefined) pushIndex(byEventIdentity, core, index);
    }
    const ts = timeOf(row);
    if (ts === null || row.source !== 'sms' || !repeatedAmount.get(row.amountFils)) return;
    pushTriple(byCross, keys?.cross ?? crossChannelKey(row.date, row.amountFils, row.type),
      bucket(ts, CROSS_CHANNEL_EVENT_MS), bucket(ts, CROSS_CHANNEL_INSTRUMENT_EVENT_MS), index);
    pushPair(byTitle, keys?.title ?? dedupeKey(row.date, row.amountFils, row.title), bucket(ts, 30_000), index);
    if (row.cardPaymentSide && row.isTransfer === true) {
      pushPair(byCardPayment, `${row.amountFils}|${row.accountId}`, bucket(ts, CARD_PAYMENT_PAIR_MS), index);
    }
  };
  // Reusable, insertion-ordered, de-duplicated candidate lists: the Sets they
  // replace were allocated for every row although most rows match nothing.
  const candidates: number[] = [];
  const seenCandidates = new Set<number>();
  const laggedCandidates: number[] = [];
  const seenLagged = new Set<number>();
  const addCandidate = (index: number) => {
    if (seenCandidates.has(index)) return;
    seenCandidates.add(index);
    candidates.push(index);
  };
  const addIdentity = (rows: number | number[] | undefined) => {
    if (typeof rows === 'number') addCandidate(rows);
    else if (rows) for (const index of rows) addCandidate(index);
  };
  const addLagged = (index: number) => {
    if (seenLagged.has(index)) return;
    seenLagged.add(index);
    laggedCandidates.push(index);
  };
  // A Wallet review decision, "Add as a separate payment", or a phone wallet's
  // tap that import has compared with every bank alert (wallet-tap-pairs.ts):
  // only the exact source identity may fold such a row.
  const keptApart = (row: Transaction): boolean =>
    isApplePayWalletRow(row) || row.walletBound === true || row.separatePayment === true || row.walletTap === true;
  const isOppositeCardPaymentPair = (
    row: Transaction,
    prior: Transaction,
    rowTime: number | null,
  ): boolean =>
    row.isTransfer === true &&
    prior.isTransfer === true &&
    Boolean(row.cardPaymentSide) &&
    Boolean(prior.cardPaymentSide) &&
    row.cardPaymentSide !== prior.cardPaymentSide &&
    row.accountId === prior.accountId &&
    sameOrAdjacentDate(row.date, prior.date) &&
    row.amountFils === prior.amountFils &&
    closeEnough(rowTime, timeOf(prior), CARD_PAYMENT_PAIR_MS);

  for (const row of transactions) {
    if (!isUsableCaptureSourceIdentity(row.smsKey, row.ts)) {
      kept.push(row);
      continue;
    }
    if (row.source !== 'sms') {
      kept.push(row);
      noteAt(row, kept.length - 1);
      continue;
    }
    const rowTime = timeOf(row);
    if (candidates.length > 0) {
      candidates.length = 0;
      seenCandidates.clear();
    }
    if (laggedCandidates.length > 0) {
      laggedCandidates.length = 0;
      seenLagged.clear();
    }
    const rowSourceKey = row.smsKey ? canonicalCaptureSourceKey(row.smsKey, row.ts) : undefined;
    if (rowSourceKey !== undefined) addIdentity(bySmsKey.get(rowSourceKey));
    const rowEventCore = eventIdentityCore(row);
    if (rowEventCore !== undefined) addIdentity(byEventIdentity.get(rowEventCore));
    let rowKeys: TimeKeys | undefined;
    if (rowTime !== null && repeatedAmount.get(row.amountFils)) {
      rowKeys = {
        cross: crossChannelKey(row.date, row.amountFils, row.type),
        title: dedupeKey(row.date, row.amountFils, row.title),
      };
      const cross = byCross.get(rowKeys.cross);
      const titled = byTitle.get(rowKeys.title);
      const payments = row.cardPaymentSide && row.isTransfer === true
        ? byCardPayment.get(`${row.amountFils}|${row.accountId}`)
        : undefined;
      const crossSlot = bucket(rowTime, CROSS_CHANNEL_EVENT_MS);
      const laggedSlot = bucket(rowTime, CROSS_CHANNEL_INSTRUMENT_EVENT_MS);
      const titleSlot = bucket(rowTime, 30_000);
      const paymentSlot = bucket(rowTime, CARD_PAYMENT_PAIR_MS);
      for (let offset = -1; offset <= 1; offset += 1) {
        if (cross) {
          for (let at = 0; at < cross.length; at += 3) {
            if (cross[at] === crossSlot + offset) addCandidate(cross[at + 2]);
          }
          for (let at = 0; at < cross.length; at += 3) {
            if (cross[at + 1] === laggedSlot + offset) addLagged(cross[at + 2]);
          }
        }
        if (titled) {
          for (let at = 0; at < titled.length; at += 2) {
            if (titled[at] === titleSlot + offset) addCandidate(titled[at + 1]);
          }
        }
        if (payments) {
          for (let at = 0; at < payments.length; at += 2) {
            if (payments[at] === paymentSlot + offset) addCandidate(payments[at + 1]);
          }
        }
      }
    }
    const primaryAt = candidates.length === 0 ? undefined : candidates.find((index) => {
      const prior = kept[index];
      if (prior.source !== 'sms') return false;
      // Import already matched statement uploads one-to-one; a shared midday
      // clock between two uploads is not an event identity.
      if (fromDifferentStatementUploads(row, prior)) return false;
      if (statementRowKey(row) && statementRowKey(prior) && statementRowKey(row) !== statementRowKey(prior)) return false;
      const statementClock = isStatementCaptureSource(row.captureSource) || isStatementCaptureSource(prior.captureSource);
      if (statementClock && isStatementCaptureSource(row.captureSource) !== isStatementCaptureSource(prior.captureSource) &&
        !(row.smsKey?.startsWith('h') && rowSourceKey === prior.smsKey)) return false;
      const rowPinned = Boolean(row.userEdited || row.transferDecision);
      const priorPinned = Boolean(prior.userEdited || prior.transferDecision);
      const bothEdited = rowPinned && priorPinned;
      const rowSource = rowSourceKey;
      const priorSource = prior.smsKey ? canonicalCaptureSourceKey(prior.smsKey, prior.ts) : undefined;
      if (!compatibleFunding(row, prior) && !(rowSource?.startsWith('h') && rowSource === priorSource)) return false;
      // The delivery-time s-key is not unique to a movement. A proven
      // provider/GUID identity remains authoritative on a parser re-read.
      if (!statementClock && !(rowSource?.startsWith('h') && rowSource === priorSource) &&
        conflictingAlertBalances(row, prior)) return false;
      if (row.smsKey && rowSource && !isUnboundAndroidSourceKey(rowSource) && rowSource === priorSource &&
        (row.smsKey.startsWith('h') || (row.type === prior.type &&
          compatibleCaptureInstrument(row.captureInstrument, prior.captureInstrument)))) return !bothEdited;
      if (statementClock) return false;
      // Two notification-backed settlements have already passed the stricter
      // one-to-one matcher. A later hydration must not combine their receipts.
      if (row.cardPaymentNotifications && prior.cardPaymentNotifications) return false;
      if (row.cardPaymentNotifications || prior.cardPaymentNotifications) {
        if (!row.cardPaymentSide || !prior.cardPaymentSide || row.accountId !== prior.accountId ||
            rowPinned || priorPinned) return false;
      }
      // A reviewed event may fold with its exact same provider identity, but
      // amount/time heuristics cannot delete a decision or attach it to a
      // different event. Two independently reviewed rows require user review.
      if (row.transferDecision || prior.transferDecision) return false;
      if (keptApart(row) || keptApart(prior) || anotherTap(tapOf(row), tapOf(prior))) return false;
      if (
        !pairedCardPayments.has(index) &&
        !row.userEdited &&
        !prior.userEdited &&
        isOppositeCardPaymentPair(row, prior, rowTime)
      ) return true;
      // Distinct Apple Message identities survive hydration/migration too.
      // Opposite card-payment sides above are deliberately one settlement;
      // two distinct same-side messages are two real events.
      if (
        row.smsKey?.startsWith('h') &&
        prior.smsKey?.startsWith('h') &&
        rowSource !== priorSource
      ) return false;
      // Two GUID-less iOS live Messages are two delivered Messages; the
      // native queue stages each once, so heuristics must never fold them.
      if (
        isLiveMessageObservationRow(row) &&
        isLiveMessageObservationRow(prior) &&
        messageObservationIdOf(row) !== messageObservationIdOf(prior)
      ) return false;
      // One stated bank event (explicit clock to the second, money, card)
      // captured again from the bank app — a re-posted notification, or the
      // push beside its SMS — whenever each copy was delivered. Two SMS rows
      // keep the rules below; an edited copy is kept, never discarded.
      if (
        (row.viaPush === true || prior.viaPush === true) &&
        row.type === prior.type &&
        row.amountFils === prior.amountFils &&
        !differentTextClock(row.textClock, prior.textClock) &&
        sameMerchantCapture(row.title, prior.title) &&
        sameStatedInstrument(row.captureInstrument, prior.captureInstrument) &&
        sameCaptureEvent(row.captureEventIdentity, prior.captureEventIdentity)
      ) return !row.userEdited && !prior.userEdited;
      if (
        differentTextClock(row.textClock, prior.textClock) ||
        row.date !== prior.date ||
        row.amountFils !== prior.amountFils ||
        row.type !== prior.type ||
        !compatibleCaptureInstrument(row.captureInstrument, prior.captureInstrument)
      ) return false;
      const priorTime = timeOf(prior);
      if (row.viaPush !== prior.viaPush && (row.viaPush || prior.viaPush)) {
        return (
          !bothEdited && !toldApart(row, prior) &&
          // Money, day and direction are not an event identity on their own.
          // A push that says only "Card purchase" pairs with any SMS title,
          // but two rows that each NAME a different merchant are two charges,
          // and this branch was deleting one of them on every hydrate.
          (row.titleEdited === true ||
            prior.titleEdited === true ||
            sameMerchantCapture(row.title, prior.title)) &&
          closeEnough(rowTime, priorTime, CROSS_CHANNEL_EVENT_MS)
        );
      }
      return (
        !row.userEdited &&
        !prior.userEdited &&
        !row.viaPush &&
        !prior.viaPush &&
        dedupeKey(row.date, row.amountFils, row.title) ===
          dedupeKey(prior.date, prior.amountFils, prior.title) &&
        closeEnough(rowTime, priorTime, 30_000)
      );
    });
    // Second, narrower pass: only when nothing above matched may a push and an
    // SMS for the same stated card and named merchant pair across the lagged
    // window, nearest first and one-to-one. Neither row may be edited, so no
    // user decision is ever folded by this rule.
    let laggedAt: number | undefined;
    if (laggedCandidates.length > 0 && primaryAt === undefined && rowTime !== null && !row.userEdited && !row.transferDecision &&
      !keptApart(row)) {
      for (const index of laggedCandidates) {
        const prior = kept[index];
        const priorTime = timeOf(prior);
        if (row.cardPaymentNotifications || prior.cardPaymentNotifications || !compatibleFunding(row, prior) ||
          conflictingAlertBalances(row, prior) || anotherTap(tapOf(row), tapOf(prior))) continue;
        if (laggedAbsorbed.has(index) || prior.source !== 'sms' || priorTime === null ||
          prior.transferDecision || keptApart(prior) ||
          fromDifferentStatementUploads(row, prior) ||
          Boolean(row.viaPush) === Boolean(prior.viaPush) || toldApart(row, prior) ||
          row.date !== prior.date || row.amountFils !== prior.amountFils || row.type !== prior.type ||
          !laggedCrossChannelEvent(
            { ts: rowTime, title: row.title, captureInstrument: row.captureInstrument, userEdited: row.userEdited, textClock: row.textClock, tap: tapOf(row) },
            { ts: priorTime, title: prior.title, captureInstrument: prior.captureInstrument, userEdited: prior.userEdited, textClock: prior.textClock, tap: tapOf(prior) },
          )) continue;
        if (laggedAt === undefined ||
          Math.abs(priorTime - rowTime) < Math.abs(timeOf(kept[laggedAt])! - rowTime)) laggedAt = index;
      }
    }
    const duplicateAt = primaryAt ?? laggedAt;
    if (duplicateAt === undefined) {
      kept.push(row);
      noteAt(row, kept.length - 1, rowSourceKey, rowKeys);
      continue;
    }

    changed = true;
    const prior = kept[duplicateAt];
    const cardPaymentPair = isOppositeCardPaymentPair(row, prior, rowTime);
    const preferred = Boolean(row.userEdited || row.transferDecision) !== Boolean(prior.userEdited || prior.transferDecision)
      ? row.userEdited || row.transferDecision ? row : prior
      : row.userEdited !== prior.userEdited
      ? row.userEdited ? row : prior
      : cardPaymentPair
        ? row.cardPaymentSide === 'receipt' ? row : prior
        : prior.viaPush && !row.viaPush ? row : prior;
    const secondary = preferred === prior ? row : prior;
    const historicalIdentity = row.smsKey?.startsWith('h')
      ? row
      : prior.smsKey?.startsWith('h')
        ? prior
        : undefined;
    const debitSide = cardPaymentPair
      ? row.cardPaymentSide === 'debit' ? row : prior
      : undefined;
    kept[duplicateAt] = {
      ...secondary,
      ...preferred,
      // `viaPush` has to be assigned, not spread.
      //
      // A persisted SMS row has NO viaPush key — it is written as
      // `p.channel === 'push' || undefined` and JSON.stringify drops
      // undefined-valued keys — so spreading the preferred SMS row over the
      // push row could not clear `viaPush: true`. The merged row therefore
      // came back from storage still looking like a push capture, took the
      // cross-channel branch above on the NEXT hydrate, and ate another
      // genuine charge. Every launch, compounding.
      viaPush: preferred.viaPush,
      // Nor may the bank's text wait for a booking because PayPal's notice did.
      unbooked: preferred.unbooked,
      captureInstrument: mergeCaptureInstrument(preferred.captureInstrument, secondary.captureInstrument),
      // A live/history merge must retain the stable Message identity. If the
      // live `s...` key wins, the next distinct history GUID can merge into
      // the same row too and vanish. The opaque h-key also makes re-imports
      // exact after the first overlap reconciliation.
      smsKey: historicalIdentity?.smsKey ?? preferred.smsKey,
      ts: historicalIdentity?.ts ?? preferred.ts,
      // The receipt is the richer settlement record and remains canonical,
      // but cash left on the debit alert's date. Preserve that fact across a
      // midnight/weekend boundary so Cash out stays in the funding period.
      cashOutDate: debitSide?.cashOutDate ?? debitSide?.date ??
        preferred.cashOutDate ?? secondary.cashOutDate,
      // Preserve optional user-facing detail if only the poorer capture had
      // it; neither row is userEdited, but old builds could attach a note.
      ...(preferred.userEdited
        ? {}
        : {
            note: preferred.note ?? secondary.note,
            splits: preferred.splits ?? secondary.splits,
          }),
    };
    if (cardPaymentPair) pairedCardPayments.add(duplicateAt);
    // Any push/SMS fold has explained its one cross-channel copy; the lagged
    // rule may not attach a second, later push to the same row.
    if (primaryAt === undefined || Boolean(row.viaPush) !== Boolean(prior.viaPush)) {
      laggedAbsorbed.add(duplicateAt);
    }
    // Maps may retain the old row's keys at this index; every candidate is
    // revalidated above, and adding the preferred keys keeps future lookups
    // complete without an O(n) map cleanup.
    noteAt(kept[duplicateAt], duplicateAt);
  }

  return changed ? kept : transactions;
}
