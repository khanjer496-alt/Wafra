import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { bankIdentityForName, ledgerCurrencyCode } from '@/lib/markets';
import { currencyMinorUnits } from '@/lib/currency-metadata';
import type { Account, Transaction } from '@/lib/types';
import type {
  TransferAssessment, TransferDecision, TransferDecisionRequest, TransferDecisionBatchRequest, TransferEvidence,
  TransferMatch, TransferReconciliationResult, TransferReviewGroup,
} from '@/lib/transfer-reconciliation-types';

export type {
  TransferAssessment, TransferDecision, TransferDecisionRequest, TransferDecisionBatchRequest, TransferEvidence,
  TransferMatch, TransferReconciliationResult, TransferReviewGroup,
} from '@/lib/transfer-reconciliation-types';

type TransferRow = Transaction & {
  transferEvidence?: TransferEvidence;
  transferDecision?: TransferDecision;
  transferMatch?: TransferMatch;
};
type Instrument = NonNullable<TransferEvidence['counterparty']>;
type Ownership = 'own' | 'external' | 'unknown' | null;
type Basis = TransferMatch['basis'];
const WINDOW_MS = 3 * 86_400_000;
// How long an unanswered transfer waits: 30 days of bank activity after it (transferAnswerLapsed).
const TRANSFER_ANSWER_WINDOW_MS = 30 * 86_400_000;
// Evidence collisions must fail closed, without scanning a repeated-amount
// bucket quadratically. This bounds *work*, not an arbitrary winning subset.
const MAX_EVIDENCE_SCAN = 64;
const STRUCTURAL = /^(?:(?:outgoing|incoming|bank|own account|own|self|savings|telegraphic) transfer|(?:inward|outward) remittance)$/i;
const OWN_TITLE = /^(?:own(?: account)?|self|savings) transfer$/i;
const NON_TRANSFER_TITLE = /\b(?:salary|payroll|cash\s*back|cashback|refund|reversal|card repayment|credit card payment)\b/i;
const CARD_SETTLEMENT_TITLE = /(?:\bcard\b.*\b(?:payment|settlement)\b|\b(?:payment|settlement)\b.*\bcard\b)/i;
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const id = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 256 && value.trim() === value;
const clock = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15;
const minor = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const currency = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Z]{3}$/.test(value) && currencyMinorUnits(value) !== null;
const optional = (object: Record<string, unknown>, key: string, validate: (value: unknown) => boolean): boolean =>
  object[key] === undefined || validate(object[key]);

function isInstrument(value: unknown): value is Instrument {
  return record(value) && typeof value.last4 === 'string' && /^\d{4}$/.test(value.last4) &&
    typeof value.kind === 'string' && ['account', 'credit', 'debit', 'unknown'].includes(value.kind) &&
    optional(value, 'bankIdentity', bank => typeof bank === 'string' && bank.trim().length > 0 && bank.length <= 160);
}

/** Strict readers are also shared by backup validation; malformed metadata is never evidence. */
export function isTransferEvidence(value: unknown): value is TransferEvidence {
  return record(value) && value.version === 1 && currency(value.currency) &&
    (value.attribution === 'source' || value.attribution === 'fallback') &&
    optional(value, 'reference', ref => typeof ref === 'string' && ref.length <= 96) &&
    optional(value, 'counterparty', isInstrument) && optional(value, 'explicitOwn', own => own === true) &&
    optional(value, 'explicitExternal', external => external === true) && !(value.explicitOwn && value.explicitExternal) &&
    optional(value, 'sourceBank', bank => typeof bank === 'string' && bank.length > 0 && bank.length <= 160) &&
    optional(value, 'sourceAccountKey', key => typeof key === 'string' && /^[a-f0-9]{64}$/.test(key)) &&
    optional(value, 'sourceKindAmbiguous', flag => flag === true) &&
    optional(value, 'counterpartyName', name => typeof name === 'string' && name.trim() === name &&
      name.length >= 2 && name.length <= 80 && /^[\p{L}\p{M} .'&-]+$/u.test(name)) &&
    optional(value, 'endpointProof', proof => proof === 'explicit-transfer') &&
    optional(value, 'postingForm', form => typeof form === 'string' && ['transfer-detail', 'remittance-debit', 'credit-receipt'].includes(form)) &&
    optional(value, 'statement', statement => statement === true);
}

export function isTransferDecision(value: unknown): value is TransferDecision {
  return record(value) && value.version === 1 &&
    (value.ownership === 'own' || value.ownership === 'external' || value.ownership === 'none') &&
    clock(value.decidedAt) && optional(value, 'counterpartId', id) &&
    (value.ownership === 'own' || value.counterpartId === undefined);
}

export function isTransferMatch(value: unknown): value is TransferMatch {
  const signature = (s: unknown) => typeof s === 'string' && /^tr1:[a-f0-9]{64}$/.test(s);
  return record(value) && value.version === 1 && id(value.counterpartId) &&
    typeof value.basis === 'string' && ['reference', 'reciprocal-instruments', 'destination-and-receipt', 'user'].includes(value.basis) &&
    signature(value.signature) && signature(value.counterpartSignature);
}

/**
 * Validation memo for ONE synchronous reconciliation pass.
 *
 * A pass reads each row's evidence and decision several times (context,
 * ownership, receipts, pairing, grouping): about six strict validations per
 * row, each with regex and currency checks. On a 15k-row Hermes ledger that
 * repetition was a third of every transfer graph build, which runs at launch
 * (Home's transfer queue), on every transfer answer and on canonical captures.
 * The memo lives only while a pass runs and is dropped in `finally`, so a
 * verdict can never outlive the pass that computed it, and nothing outside a
 * pass (backup validation, row editors) ever sees a cached answer. Rows are
 * not mutated while a pass runs; keys are the validated objects themselves.
 */
let passCache: {
  evidence: WeakMap<object, boolean>;
  decision: WeakMap<object, boolean>;
  number: number;
} | null = null;
let passes = 0;

function newPassCache(): NonNullable<typeof passCache> {
  return { evidence: new WeakMap(), decision: new WeakMap(), number: ++passes };
}

function withPassCache<T>(work: () => T): T {
  if (passCache) return work();
  passCache = newPassCache();
  try {
    return work();
  } finally {
    passCache = null;
  }
}

/**
 * A synchronous READ-ONLY pass over rows that nothing mutates while it runs (the Transactions list's
 * projection and its transfer-id sweep). Inside it the per-row transfer verdicts are computed once per row
 * object instead of once per question asked about the row: the list asked up to five questions per row per
 * pass, 15,000 rows long. The memo is dropped when the pass ends, exactly like the graph build's.
 * What a row's own fields decide (`transferVerdict`) is remembered beyond the pass as well.
 */
export const withTransferRowCache: <T>(work: () => T) => T = withPassCache;

function validatedInPass(cache: WeakMap<object, boolean> | undefined, value: unknown, validate: (value: unknown) => boolean): boolean {
  if (!cache || value === null || typeof value !== 'object') return validate(value);
  let valid = cache.get(value);
  if (valid === undefined) {
    valid = validate(value);
    cache.set(value, valid);
  }
  return valid;
}

/**
 * The graph build is written once, as resumable steps (the `*Steps`
 * generators below), and driven two ways: to completion in one call by every
 * synchronous caller (reducer, import, Transfers' render), or in short slices
 * by `beginTransferReconciliation` for screens that can wait a few frames.
 * Each phase yields every YIELD_EVERY rows; a yield changes nothing about what
 * the phase computes.
 */
const YIELD_EVERY = 128;

function drain<T>(steps: Generator<void, T, void>): T {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

const evidenceOf = (tx: TransferRow): TransferEvidence | undefined =>
  validatedInPass(passCache?.evidence, tx.transferEvidence, isTransferEvidence) ? tx.transferEvidence : undefined;
const decisionOf = (tx: TransferRow): TransferDecision | undefined =>
  validatedInPass(passCache?.decision, tx.transferDecision, isTransferDecision) ? tx.transferDecision : undefined;
const manual = (tx: Transaction): boolean => tx.source !== 'sms' && !tx.smsKey;

/** A holding reference is deliberately NOT an account and proves no ownership. */
export function unassignedTransferAccountId(evidence: TransferEvidence): string {
  const bank = (evidence.sourceBank ?? 'unknown').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'unknown';
  const key = evidence.sourceAccountKey && /^[a-f0-9]{64}$/.test(evidence.sourceAccountKey) ? evidence.sourceAccountKey : 'unknown';
  return `__unassigned-transfer__:${bank}:${key}`;
}
export const isUnassignedTransferAccount = (accountId: string): boolean =>
  /^__unassigned-transfer__:[a-z0-9-]{1,80}:(?:[a-f0-9]{64}|unknown)$/.test(accountId);

/** Compatibility predicate for persisted masked-source buckets. A hashed
 * bucket remains identifiable for migrations/UI, but no longer proves that it
 * should participate in cash-flow or account routing. */
export const isObservedUnassignedTransferAccount = (accountId: string): boolean =>
  /^__unassigned-transfer__:[a-z0-9-]{1,80}:[a-f0-9]{64}$/.test(accountId);

/** Rows that are never an own-account transfer: card settlements and payment flows, salary, business and utility-style titles. */
const excludedFromTransfers = (tx: Transaction): boolean =>
  tx.cardPaymentSide !== undefined || tx.paymentFlowSide !== undefined ||
  tx.category === 'salary' || (tx.category === 'business' && !STRUCTURAL.test(tx.title.trim())) ||
  NON_TRANSFER_TITLE.test(tx.title) ||
  CARD_SETTLEMENT_TITLE.test(tx.title);

/**
 * What one row's own fields say about it as a transfer, with the fields read.
 *
 * Every total asks this about every row (`countsInTotals` alone asks five
 * times), and each screen walks the ledger several times: on a 15k-row ledger
 * a new period on Home spent most of its half second here, repeating the same
 * regex and evidence checks.
 *
 * Remembered per row object, and answered from memory only while all ten
 * fields are identical to the ones it was computed from, so a row still being
 * built (heal.ts edits its fresh copy) is judged again after each edit. The
 * evidence and decision are compared by content too: comparing a handful of
 * fields is far cheaper than validating them, and a correction inside one is
 * never answered from memory. A pass, in which nothing is edited, compares
 * them once.
 */
interface TransferVerdict {
  type: unknown; title: unknown; category: unknown; source: unknown; smsKey: unknown; isTransfer: unknown;
  cardPaymentSide: unknown; paymentFlowSide: unknown; evidence: unknown; decision: unknown;
  evidenceFields: unknown[]; instrumentFields: unknown[]; decisionFields: unknown[];
  /** The last pass that computed this or found the two still the same. */
  pass: number;
  candidate: boolean;
  declined: boolean;
  ownership: Ownership;
  /** An own-account transfer, or one whose ownership nobody has confirmed: in no Spending or Income total. */
  outsideTotals: boolean;
}
const transferVerdicts = new WeakMap<object, TransferVerdict>();

// What the strict readers above look at, and nothing else: an unknown extra field decides nothing.
const EVIDENCE_FIELDS = ['version', 'currency', 'attribution', 'reference', 'counterparty', 'explicitOwn', 'explicitExternal', 'sourceBank',
  'sourceAccountKey', 'sourceKindAmbiguous', 'counterpartyName', 'endpointProof', 'postingForm', 'statement'] as const;
const INSTRUMENT_FIELDS = ['last4', 'kind', 'bankIdentity'] as const;
const DECISION_FIELDS = ['version', 'ownership', 'decidedAt', 'counterpartId'] as const;
const NO_FIELDS: unknown[] = [];

const fieldsOf = (value: unknown, names: readonly string[]): unknown[] => record(value) ? names.map((name) => value[name]) : NO_FIELDS;
/** Only for the very object the fields were read from; anything but an object has none to edit. */
function sameFields(value: unknown, names: readonly string[], fields: unknown[]): boolean {
  if (!record(value)) return true;
  for (let i = 0; i < names.length; i++) if (value[names[i]!] !== fields[i]) return false;
  return true;
}
const instrumentOf = (evidence: unknown): unknown => record(evidence) ? evidence.counterparty : undefined;

function transferVerdict(tx: Transaction): TransferVerdict {
  const row = tx as TransferRow;
  const known = transferVerdicts.get(tx);
  if (known !== undefined && known.type === tx.type && known.title === tx.title && known.category === tx.category &&
    known.source === tx.source && known.smsKey === tx.smsKey && known.isTransfer === tx.isTransfer &&
    known.cardPaymentSide === tx.cardPaymentSide && known.paymentFlowSide === tx.paymentFlowSide &&
    known.evidence === row.transferEvidence && known.decision === row.transferDecision) {
    const pass = passCache?.number ?? 0;
    if (pass !== 0 && known.pass === pass) return known;
    if (sameFields(row.transferEvidence, EVIDENCE_FIELDS, known.evidenceFields) &&
      sameFields(instrumentOf(row.transferEvidence), INSTRUMENT_FIELDS, known.instrumentFields) &&
      sameFields(row.transferDecision, DECISION_FIELDS, known.decisionFields)) {
      known.pass = pass;
      return known;
    }
  }
  const candidate = readTransferCandidate(tx);
  const declined = decisionOf(row)?.ownership === 'none';
  const ownership = candidate ? readTransferOwnership(tx) : null;
  const verdict: TransferVerdict = {
    type: tx.type, title: tx.title, category: tx.category, source: tx.source, smsKey: tx.smsKey, isTransfer: tx.isTransfer,
    cardPaymentSide: tx.cardPaymentSide, paymentFlowSide: tx.paymentFlowSide,
    evidence: row.transferEvidence, decision: row.transferDecision,
    evidenceFields: fieldsOf(row.transferEvidence, EVIDENCE_FIELDS),
    instrumentFields: fieldsOf(instrumentOf(row.transferEvidence), INSTRUMENT_FIELDS),
    decisionFields: fieldsOf(row.transferDecision, DECISION_FIELDS),
    pass: passCache?.number ?? 0,
    candidate, declined, ownership,
    outsideTotals: (!declined && (ownership === 'own' || (ownership === null && tx.isTransfer === true))) ||
      (candidate && ownership === 'unknown'),
  };
  transferVerdicts.set(tx, verdict);
  return verdict;
}

export function isTransferCandidate(tx: Transaction): boolean {
  return transferVerdict(tx).candidate;
}

function readTransferCandidate(tx: Transaction): boolean {
  const row = tx as TransferRow;
  if ((tx.type !== 'income' && tx.type !== 'expense') || typeof tx.title !== 'string') return false;
  // The person's choice remains authoritative after a parser/category edit,
  // and must stay reachable so they can undo it from the same review surface.
  if (decisionOf(row)) return true;
  const possible = manual(tx) ? tx.isTransfer === true : evidenceOf(row) !== undefined || STRUCTURAL.test(tx.title.trim());
  return possible && !excludedFromTransfers(tx);
}

/**
 * Whether the entry sheet may offer the one-tap "Moved to my own account" (or
 * its reverse) on a row. Only an ordinary income or expense row that is not
 * already a candidate and that none of the system rules exclude: a card
 * payment, a payment flow, salary or a settlement title carries `isTransfer`
 * for the ledger's own reasons, and clearing it would count the money as
 * spending or income and break card allocation.
 */
export function canMarkOwnTransfer(tx: Transaction): boolean {
  if ((tx.type !== 'income' && tx.type !== 'expense') || typeof tx.title !== 'string') return false;
  return !isTransferCandidate(tx) && !excludedFromTransfers(tx);
}

/**
 * A row that no part of transfer reconciliation reads.
 *
 * Reconciliation looks at a row only when it is a transfer candidate, carries
 * a transfer flag/match/decision/evidence, carries a captured instrument (an
 * own-account/card observation in `knownTransferCounterparties`, a card
 * receipt, or an owned-transfer observation), or is a payment-flow or
 * card-payment side. Adding or removing a row with none of those cannot change
 * any other row's links or the internal-id set, so an exact receipt may be
 * carried across it. One rule for every caller that carries a receipt forward.
 */
export function isTransferInertTransaction(tx: Transaction): boolean {
  return !isTransferCandidate(tx) &&
    !tx.isTransfer &&
    tx.transferMatch === undefined &&
    tx.transferDecision === undefined &&
    tx.transferEvidence === undefined &&
    tx.captureInstrument === undefined &&
    tx.paymentFlowSide === undefined &&
    tx.cardPaymentSide === undefined;
}

/** The person said this row is not a transfer. It stays a candidate only so Undo is reachable. */
export function transferDeclined(tx: Transaction): boolean {
  return transferVerdict(tx).declined;
}

/**
 * An unanswered transfer Wafra stopped asking about: ownership still unknown,
 * and `normalizeTransferLinks` found it more than 30 days older than the
 * ledger's newest bank activity. Wafra stops asking about it: it leaves the
 * review queue and the waiting count. Totals do not change: like any transfer
 * of unknown ownership it stays out of Spending, Income and Net until the
 * person answers it from its entry, and an answer counts as always.
 */
export function transferAnswerLapsed(tx: Transaction): boolean {
  return tx.transferAnswerLapsed === true && isTransferCandidate(tx) && transferOwnership(tx) === 'unknown';
}

/**
 * A transfer Wafra is still asking about: a candidate whose ownership is
 * unknown and whose question has not lapsed. Totals do not read this (every
 * unknown transfer stays out of them until answered); only the question does.
 */
export function transferAwaitsAnswer(tx: Transaction): boolean {
  return isTransferCandidate(tx) && transferOwnership(tx) === 'unknown' && tx.transferAnswerLapsed !== true;
}

/** `isTransfer(tx) || (isTransferCandidate(tx) && transferOwnership(tx) === 'unknown')`, asked once: every total asks it of every row. */
export function transferOutsideTotals(tx: Transaction): boolean {
  return transferVerdict(tx).outsideTotals;
}

/** Row-local ownership only. Persisted links require the ledger-aware reconciler. */
export function transferOwnership(tx: Transaction): Ownership {
  return transferVerdict(tx).ownership;
}

/** Of a candidate. */
function readTransferOwnership(tx: Transaction): Ownership {
  const decision = decisionOf(tx);
  if (decision) return decision.ownership === 'none' ? null : decision.ownership;
  if (evidenceOf(tx)?.explicitExternal === true) return 'external';
  if ((manual(tx) && tx.isTransfer === true) || evidenceOf(tx)?.explicitOwn === true ||
    (tx.isTransfer === true && OWN_TITLE.test(tx.title.trim()))) return 'own';
  return 'unknown';
}

const hash = (text: string): string => bytesToHex(sha256(utf8ToBytes(text)));
// Explicitly project scalars so malformed restored metadata (including cycles)
// cannot crash a fingerprint or smuggle untracked fields into the signature.
const scalar = (value: unknown): string | number | boolean | null =>
  typeof value === 'string' || typeof value === 'boolean' ||
  (typeof value === 'number' && Number.isFinite(value)) ? value : null;
const fields = (value: unknown, keys: string[]): unknown[] | null =>
  record(value) ? keys.map(key => scalar(value[key])) : null;

export function transferFingerprint(tx: Transaction): string {
  const row = tx as TransferRow;
  const ev = record(row.transferEvidence) ? row.transferEvidence : undefined;
  return `tr1:${hash(JSON.stringify([
    fields(tx, ['id', 'type', 'amountFils', 'originalAmountMinor', 'originalCurrency', 'fxSource', 'fxRate',
      'fxRateDate', 'category', 'accountId', 'title', 'note', 'date', 'ts', 'source', 'smsKey',
      'isTransfer', 'userEdited', 'titleEdited', 'cardPaymentSide', 'paymentFlowSide', 'cashOutAccountId',
      'cashOutDate', 'paymentInstrumentSource', 'billIdentity']),
    fields(tx.captureInstrument, ['last4', 'kind', 'bankIdentity']),
    fields(ev, ['version', 'currency', 'attribution', 'reference', 'explicitOwn', 'explicitExternal',
      'sourceBank', 'sourceAccountKey', 'counterpartyName', 'endpointProof', 'postingForm', 'statement']),
    fields(ev?.counterparty, ['last4', 'kind', 'bankIdentity']),
    fields(row.transferDecision, ['version', 'ownership', 'decidedAt', 'counterpartId']),
    ...(ev?.sourceKindAmbiguous !== undefined ? [fields(ev, ['sourceKindAmbiguous'])] : []),
  ]))}`;
}

/**
 * Store snapshots keep transaction rows immutable: an unchanged row is the
 * exact same object in the next state. Reconciliation used to SHA-256 every
 * transfer candidate again after a one-row edit, which is needlessly expensive
 * on large Android ledgers. Cache only the reconciliation's read of the
 * fingerprint by row identity; the exported `transferFingerprint` above stays
 * uncached for callers that validate arbitrary/mutable input.
 *
 * WeakMap is important here: old ledger snapshots are never retained just to
 * make this cache work.
 */
const reconciliationFingerprintCache = new WeakMap<Transaction, string>();
function reconciliationFingerprint(tx: Transaction): string {
  const cached = reconciliationFingerprintCache.get(tx);
  if (cached !== undefined) return cached;
  const fingerprint = transferFingerprint(tx);
  reconciliationFingerprintCache.set(tx, fingerprint);
  return fingerprint;
}

function normalizedReference(value: string | undefined): string | undefined {
  if (!value || !/^[A-Za-z0-9\s/-]+$/.test(value)) return undefined;
  const ref = value.replace(/[\s/-]/g, '').toUpperCase();
  if (ref.length < 8 || ref.length > 64 || !/\d/.test(ref) || /^(.{1,4})\1+$/.test(ref) ||
    /^(?:0+|X+|NA|NONE|NULL|UNKNOWN|NOTAVAILABLE|REFERENCE|TRANSFER|PAYMENT|REF\d{1,4})$/.test(ref) ||
    /^(?:0123456789|1234567890|12345678|87654321|9876543210)$/.test(ref)) return undefined;
  if (/^\d+$/.test(ref)) {
    // Common compact dates and timestamps are clocks, not transaction references.
    if (/^(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:\d{6})?$/.test(ref) ||
      /^(?:0[1-9]|[12]\d|3[01])(?:0[1-9]|1[0-2])(?:19|20)\d{2}$/.test(ref) ||
      /^(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:19|20)\d{2}$/.test(ref)) return undefined;
  }
  return ref;
}

function sourceTime(tx: Transaction): number | undefined {
  if (tx.ts !== undefined) return clock(tx.ts) ? tx.ts : undefined;
  const match = typeof tx.smsKey === 'string' ? /^s(\d{10,16})-/.exec(tx.smsKey) : null;
  const value = match ? Number(match[1]) : undefined;
  return clock(value) ? value : undefined;
}

function sourceMoney(tx: Transaction, evidence: TransferEvidence): string | undefined {
  if (!minor(tx.amountFils)) return undefined;
  if (tx.originalCurrency !== undefined || tx.originalAmountMinor !== undefined) {
    if (!currency(tx.originalCurrency) || !minor(tx.originalAmountMinor) || tx.originalCurrency !== evidence.currency) return undefined;
    return `${tx.originalCurrency}:${tx.originalAmountMinor}`;
  }
  if (tx.fxSource !== undefined || tx.fxRate !== undefined || tx.fxRateDate !== undefined) return undefined;
  return `${evidence.currency}:${tx.amountFils}`;
}

const eligibleAccount = (account: Account | undefined): account is Account => !!account &&
  (account.kind === 'bank' || (account.kind === 'card' && account.cardType === 'debit'));

interface Entry {
  tx: TransferRow;
  at: number;
  money: string;
  instrument: string;
  counterparty?: string;
  capture: Instrument;
  counterpartyHint?: Instrument;
  counterpartyBank?: string;
  bank: string;
  reference?: string;
  referenceUnique: boolean;
  referenceReused: boolean;
}

interface Context {
  rows: Map<string, TransferRow>;
  duplicateIds: Set<string>;
  accounts: Map<string, Account>;
  entries: Map<string, Entry>;
  fingerprints: Map<string, string>;
  instrumentKey: (value: unknown, allowStatementTail?: boolean) => string | undefined;
  corroboratingOf: Map<string, string>;
  knownCounterparties: Map<string, Account>;
  /** Read once when the build starts, so a build in slices sees one ledger currency throughout. */
  ledgerCurrency: string;
}

function contextFingerprint(ctx: Context, transactionId: string): string | undefined {
  const cached = ctx.fingerprints.get(transactionId);
  if (cached !== undefined) return cached;
  const transaction = ctx.rows.get(transactionId);
  if (!transaction) return undefined;
  const fingerprint = reconciliationFingerprint(transaction);
  ctx.fingerprints.set(transactionId, fingerprint);
  return fingerprint;
}

/** Ownership and pairing are different questions. A completed transfer naming
 * an instrument independently observed in other bank SMS does not need a
 * same-amount receipt to establish ownership. Never learn from beneficiary
 * mentions, editable Wallet metadata alone, or our own inferred links. */
function* knownTransferCounterpartiesSteps(
  rows: Map<string, TransferRow>, duplicateIds: Set<string>, accounts: Account[],
  entries: Map<string, Entry>,
): Generator<void, Map<string, Account>, void> {
  let steps = 0;
  const bankCache = new Map<string, string | undefined>();
  const bankKey = (name: string | undefined): string | undefined => {
    if (!name) return undefined;
    if (!bankCache.has(name)) {
      const bank = bankIdentityForName(name);
      bankCache.set(name, bank && !/^(?:unknown|bank|unattributed|none|na|n a|unassigned)$/.test(bank) ? bank : undefined);
    }
    return bankCache.get(name);
  };
  const keyOf = (instrument: Instrument): string | undefined => {
    const bank = bankKey(instrument.bankIdentity);
    return bank && /^\d{4}$/.test(instrument.last4) ? JSON.stringify([bank, instrument.last4]) : undefined;
  };
  const kindOf = (account: Account): Instrument['kind'] => account.kind === 'bank' ? 'account' :
    account.kind === 'card' ? account.cardType ?? 'unknown' : 'unknown';
  // Count all account IDs and candidate identities before checking observations:
  // a duplicate without activity is still a collision, not a reason to pick one.
  const idCounts = new Map<string, number>();
  const byId = new Map<string, Account>();
  const byEndpoint = new Map<string, Account[]>();
  for (const account of accounts) {
    idCounts.set(account.id, (idCounts.get(account.id) ?? 0) + 1);
    byId.set(account.id, account);
    if (account.kind !== 'bank' && account.kind !== 'card') continue;
    const key = keyOf({ last4: account.last4 ?? '', kind: kindOf(account), bankIdentity: account.bankName });
    if (!key) continue;
    const bucket = byEndpoint.get(key) ?? [];
    bucket.push(account); byEndpoint.set(key, bucket);
  }
  // Two distinct source identities suffice to answer "an SMS other than this
  // one" without retaining a second full index of the user's financial history.
  const observations = new Map<string, Set<string>>();
  const sourceOf = (tx: Transaction): string | undefined =>
    typeof tx.smsKey === 'string' && tx.smsKey.length > 0 ? tx.smsKey :
      sourceTime(tx) === undefined ? undefined : `clock:${sourceTime(tx)}`;
  for (const tx of rows.values()) {
    if (++steps % YIELD_EVERY === 0) yield;
    if (observations.get(tx.accountId)?.size === 2) continue;
    const account = byId.get(tx.accountId), capture = tx.captureInstrument;
    const evidence = evidenceOf(tx), source = sourceOf(tx);
    if (duplicateIds.has(tx.id) || tx.userEdited || manual(tx) || !source || !account ||
        idCounts.get(account.id) !== 1 || !capture || !isInstrument(capture) ||
        capture.kind === 'unknown' || capture.kind !== kindOf(account) ||
        // A bank-side payment can name somebody else's beneficiary card. Only
        // card activity or its own receipt independently establishes ownership.
        (capture.kind === 'credit' && (tx.isTransfer || tx.cardPaymentSide !== undefined) &&
          (tx.cardPaymentSide !== 'receipt' || tx.type !== 'income')) ||
        capture.last4 !== account.last4 || !bankKey(capture.bankIdentity) ||
        bankKey(capture.bankIdentity) !== bankKey(account.bankName) ||
        (tx.transferEvidence !== undefined && !evidence) ||
        (evidence && (evidence.attribution !== 'source' ||
          (evidence.sourceBank && bankKey(evidence.sourceBank) !== bankKey(capture.bankIdentity)))) ||
        !minor(tx.amountFils)) continue;
    const sources = observations.get(account.id) ?? new Set<string>();
    sources.add(source);
    observations.set(account.id, sources);
  }
  const result = new Map<string, Account>();
  for (const entry of entries.values()) {
    if (++steps % YIELD_EVERY === 0) yield;
    const tx = entry.tx, evidence = evidenceOf(tx), cp = evidence?.counterparty;
    if (tx.userEdited || decisionOf(tx) || !cp || evidence?.endpointProof !== 'explicit-transfer' ||
        evidence.explicitExternal || !evidence.sourceBank || bankKey(evidence.sourceBank) !== entry.bank) continue;
    // Missing issuer information cannot be supplied by a globally unique tail:
    // a recipient at a different bank can have the same last four digits.
    const key = keyOf(cp);
    if (!key) continue;
    const candidates = (byEndpoint.get(key) ?? []).filter(account =>
      cp.kind === 'unknown' || kindOf(account) === 'unknown' || kindOf(account) === cp.kind);
    if (candidates.length !== 1) continue;
    const target = candidates[0];
    if (idCounts.get(target.id) !== 1 || target.id === tx.accountId || kindOf(target) === 'unknown' ||
        ![...(observations.get(target.id) ?? [])].some(source => source !== sourceOf(tx))) continue;
    // A bank debit going TO a known credit card is a repayment. A bank credit
    // coming FROM that card can be a cash advance; never call it repayment.
    if (kindOf(target) === 'credit' && tx.type !== 'expense') continue;
    result.set(tx.id, target);
  }
  return result;
}

function* contextSteps(transactions: Transaction[], accounts: Account[]): Generator<void, Context, void> {
  let steps = 0;
  const ledgerCurrency = ledgerCurrencyCode();
  const bankCache = new Map<string, string | undefined>();
  const normalizeBank = (name: string): string | undefined => {
    if (!bankCache.has(name)) {
      const normalized = bankIdentityForName(name);
      bankCache.set(name, normalized && !/^(?:unknown|bank|unattributed|none|na|n a|unassigned)$/.test(normalized)
        ? normalized : undefined);
    }
    return bankCache.get(name);
  };
  const accountById = new Map<string, Account>();
  const duplicateAccounts = new Set<string>();
  const accountKeys = new Map<string, string>();
  const identityCounts = new Map<string, number>();
  const tailOwners = new Map<string, string[]>();
  const tailKey = (kind: Instrument['kind'], last4: string): string => JSON.stringify([kind, last4]);
  for (const account of accounts) {
    if (!id(account.id)) continue;
    if (accountById.has(account.id)) duplicateAccounts.add(account.id);
    accountById.set(account.id, account);
    if (!eligibleAccount(account)) continue;
    const kind: Instrument['kind'] = account.kind === 'bank' ? 'account' : 'debit';
    if (typeof account.last4 === 'string' && /^\d{4}$/.test(account.last4)) {
      const tail = tailKey(kind, account.last4);
      tailOwners.set(tail, [...(tailOwners.get(tail) ?? []), account.id]);
    }
  }
  for (const duplicate of duplicateAccounts) accountById.delete(duplicate);
  const instrumentKey = (value: unknown, allowStatementTail = false): string | undefined => {
    if (!isInstrument(value) || value.kind === 'unknown' || value.kind === 'credit') return undefined;
    if (value.bankIdentity) {
      const bank = normalizeBank(value.bankIdentity);
      if (bank) return JSON.stringify([bank, value.kind, value.last4]);
    }
    if (!allowStatementTail) return undefined;
    const owners = tailOwners.get(tailKey(value.kind, value.last4)) ?? [];
    const liveOwners = owners.filter(owner => accountById.has(owner));
    return liveOwners.length === 1 ? `statement-account:${liveOwners[0]}` : undefined;
  };
  for (const account of accounts) {
    if (!id(account.id) || !eligibleAccount(account) || !accountById.has(account.id)) continue;
    const value = { last4: account.last4, kind: account.kind === 'bank' ? 'account' as const : 'debit' as const, bankIdentity: account.bankName };
    const key = instrumentKey(value) ?? instrumentKey(value, true);
    if (!key) continue;
    accountKeys.set(account.id, key);
    identityCounts.set(key, (identityCounts.get(key) ?? 0) + 1);
  }
  const rows = new Map<string, TransferRow>();
  const duplicateIds = new Set<string>();
  for (const tx of transactions) {
    if (++steps % YIELD_EVERY === 0) yield;
    if (rows.has(tx.id)) duplicateIds.add(tx.id);
    rows.set(tx.id, tx);
  }
  const entries = new Map<string, Entry>();
  const fingerprints = new Map<string, string>();
  const referenceCounts = new Map<string, number>();
  // Resolve an ambiguous "account/card" source kind only when a different
  // independently captured bank-account posting establishes that identity.
  const observedBankAccounts = new Set<string>();
  for (const tx of rows.values()) {
    if (++steps % YIELD_EVERY === 0) yield;
    if (duplicateIds.has(tx.id) || tx.userEdited || (tx.source !== 'sms' && !tx.smsKey)) continue;
    const account = accountById.get(tx.accountId);
    const capture = tx.captureInstrument;
    if (account?.kind !== 'bank' || capture?.kind !== 'account') continue;
    const key = instrumentKey(capture);
    if (key === accountKeys.get(account.id)) {
      observedBankAccounts.add(key!);
    }
  }
  for (const tx of rows.values()) {
    if (++steps % YIELD_EVERY === 0) yield;
    const evidence = evidenceOf(tx);
    // An observed reused reference stays reused when another row is reviewed
    // or reclassified. Count before semantic eligibility: later identifying a
    // salary or payment flow, or downgrading routing to fallback, does not
    // change the reference and issuer retained from the source alert.
    if (evidence && isInstrument(tx.captureInstrument) && tx.captureInstrument.bankIdentity) {
      const bank = normalizeBank(tx.captureInstrument.bankIdentity);
      const reference = normalizedReference(evidence.reference);
      if (bank && reference) {
        const scope = JSON.stringify([bank, reference]);
        referenceCounts.set(scope, (referenceCounts.get(scope) ?? 0) + 1);
      }
    }
    if (!isTransferCandidate(tx) || !id(tx.id)) continue;
    const account = accountById.get(tx.accountId);
    if (duplicateIds.has(tx.id) || !evidence || evidence.attribution !== 'source' ||
      (tx.userEdited && !decisionOf(tx)) || !eligibleAccount(account)) continue;
    const capture = tx.captureInstrument?.kind === 'unknown' && account?.kind === 'bank' &&
      ((evidence.sourceBank && bankIdentityForName(evidence.sourceBank) === bankIdentityForName(account.bankName) &&
        observedBankAccounts.has(accountKeys.get(account.id) ?? '')) || evidence.statement === true)
      ? { ...tx.captureInstrument, kind: 'account' as const } : tx.captureInstrument;
    const key = instrumentKey(capture, evidence.statement === true);
    const statementAccountKey = evidence.statement === true
      ? instrumentKey({
          last4: account.last4,
          kind: account.kind === 'bank' ? 'account' : 'debit',
        }, true)
      : undefined;
    const expectedKey = statementAccountKey ?? accountKeys.get(tx.accountId);
    if (!key || key !== expectedKey ||
        (evidence.statement !== true && identityCounts.get(key) !== 1)) continue;
    const at = sourceTime(tx);
    const money = sourceMoney(tx, evidence);
    if (at === undefined || !money) continue;
    const statementCounterparty = instrumentKey(evidence.counterparty, evidence.statement === true);
    const statementCounterpartyAccount = statementCounterparty?.startsWith('statement-account:')
      ? accountById.get(statementCounterparty.slice('statement-account:'.length)) : undefined;
    const sourceBank = tx.captureInstrument?.bankIdentity ? normalizeBank(tx.captureInstrument.bankIdentity) : undefined;
    entries.set(tx.id, { tx, at, money, instrument: key,
      counterparty: statementCounterparty,
      capture: capture!, counterpartyHint: evidence.counterparty,
      counterpartyBank: evidence.counterparty?.bankIdentity
        ? normalizeBank(evidence.counterparty.bankIdentity)
        : statementCounterpartyAccount?.bankName ? normalizeBank(statementCounterpartyAccount.bankName) : undefined,
      bank: sourceBank ?? (account.bankName ? normalizeBank(account.bankName) : undefined) ?? `account:${account.id}`,
      reference: normalizedReference(evidence.reference),
      referenceUnique: false, referenceReused: false });
  }
  // Banks sometimes repeat an account or batch reference on many payments.
  // Check its entire issuer scope before partitioning by amount/date; otherwise
  // two unrelated 100 and 50 payments each appear falsely unique in a bucket.
  const referenceKey = (entry: Entry): string => JSON.stringify([entry.bank, entry.reference]);
  for (const entry of entries.values()) {
    if (++steps % YIELD_EVERY === 0) yield;
    if (!entry.reference) continue;
    const count = referenceCounts.get(referenceKey(entry))!;
    entry.referenceUnique = count === 2;
    entry.referenceReused = count > 2;
  }
  const corroboratingOf = complementaryPostingPairs(entries);
  // External user choices may still have a companion bank confirmation, but
  // must never participate in automatic own-account matching.
  for (const [id, entry] of entries) {
    if (transferOwnership(entry.tx) === 'external' || transferDeclined(entry.tx)) entries.delete(id);
  }
  const knownCounterparties = yield* knownTransferCounterpartiesSteps(rows, duplicateIds, accounts, entries);
  return { rows, duplicateIds, accounts: accountById, entries, fingerprints, instrumentKey, corroboratingOf, knownCounterparties,
    ledgerCurrency };
}

/** Two narrowly identified issuer formats, not two arbitrary equal payments.
 * Keep both records and derive the secondary role again after every edit. */
function complementaryPostingPairs(entries: Map<string, Entry>): Map<string, string> {
  const buckets = new Map<string, Entry[]>();
  for (const entry of entries.values()) {
    if (entry.bank !== 'fab' || entry.tx.type !== 'expense' || entry.tx.userEdited) continue;
    const form = evidenceOf(entry.tx)?.postingForm;
    if (form !== 'transfer-detail' && form !== 'remittance-debit') continue;
    if (form === 'remittance-debit' && entry.tx.transferDecision) continue;
    const key = JSON.stringify([entry.instrument, entry.tx.accountId, entry.money]);
    const bucket = buckets.get(key) ?? []; bucket.push(entry); buckets.set(key, bucket);
  }
  const result = new Map<string, string>();
  for (const bucket of buckets.values()) {
    bucket.sort((a, b) => a.at - b.at);
    const matches = new Map<string, string[]>();
    for (const entry of bucket) {
      const candidates: string[] = [];
      let scanned = 0;
      for (let i = lowerBound(bucket, entry.at - 90_000); i < bucket.length && bucket[i].at <= entry.at + 90_000; i++) {
        if (++scanned > MAX_EVIDENCE_SCAN) { candidates.length = 0; break; }
        const other = bucket[i];
        if (entry.tx.id === other.tx.id || entry.tx.smsKey === other.tx.smsKey ||
            evidenceOf(entry.tx)?.postingForm === evidenceOf(other.tx)?.postingForm ||
            (entry.reference && other.reference && entry.reference !== other.reference)) continue;
        candidates.push(other.tx.id);
      }
      matches.set(entry.tx.id, candidates);
    }
    for (const entry of bucket) {
      if (evidenceOf(entry.tx)?.postingForm !== 'remittance-debit') continue;
      const candidates = matches.get(entry.tx.id)!;
      if (candidates.length === 1 && matches.get(candidates[0])?.length === 1) result.set(entry.tx.id, candidates[0]);
    }
  }
  return result;
}

function automaticBasis(a: Entry, b: Entry): Exclude<Basis, 'user'> | undefined {
  if (a.tx.type === b.tx.type || a.tx.accountId === b.tx.accountId || a.instrument === b.instrument ||
    a.money !== b.money || Math.abs(a.at - b.at) > WINDOW_MS) return undefined;
  if (a.bank === b.bank && a.reference && b.reference && a.reference !== b.reference) return undefined;
  // Counterparty evidence that explicitly contradicts a proposed partner wins
  // over a matching reference; a reference is not an excuse to ignore identity.
  const contradicts = (source: Entry, other: Entry): boolean => !!source.counterpartyHint && (
    source.counterpartyHint.last4 !== other.capture.last4 ||
    (source.counterpartyHint.kind !== 'unknown' && source.counterpartyHint.kind !== other.capture.kind) ||
    (source.counterpartyBank !== undefined && source.counterpartyBank !== other.bank));
  if (contradicts(a, b) || contradicts(b, a)) return undefined;
  if (a.referenceUnique && b.referenceUnique && a.bank === b.bank && a.reference && a.reference === b.reference) return 'reference';
  if (a.counterparty === b.instrument && b.counterparty === a.instrument) return 'reciprocal-instruments';
  const outgoing = a.tx.type === 'expense' ? a : b;
  const incoming = a.tx.type === 'income' ? a : b;
  if (evidenceOf(outgoing.tx)?.endpointProof === 'explicit-transfer' &&
      outgoing.counterparty === incoming.instrument && incoming.capture.kind === 'account' &&
      evidenceOf(incoming.tx)?.postingForm === 'credit-receipt') return 'destination-and-receipt';
  return undefined;
}

function manualPair(a: TransferRow, b: TransferRow, ctx: Context): boolean {
  const identifiable = (tx: TransferRow) => eligibleAccount(ctx.accounts.get(tx.accountId)) ||
    (isUnassignedTransferAccount(tx.accountId) && !!evidenceOf(tx)?.sourceBank);
  return a.id !== b.id && !ctx.duplicateIds.has(a.id) && !ctx.duplicateIds.has(b.id) &&
    isTransferCandidate(a) && isTransferCandidate(b) && a.type !== b.type && a.accountId !== b.accountId &&
    identifiable(a) && identifiable(b) &&
    minor(a.amountFils) && minor(b.amountFils);
}

function currentStoredPair(a: TransferRow, ctx: Context): boolean {
  const link = a.transferMatch;
  if (!isTransferMatch(link)) return false;
  const b = ctx.rows.get(link.counterpartId);
  const reverse = b?.transferMatch;
  if (!b || !isTransferMatch(reverse) || reverse.counterpartId !== a.id || reverse.basis !== link.basis ||
    link.signature !== contextFingerprint(ctx, a.id) || link.counterpartSignature !== contextFingerprint(ctx, b.id) ||
    reverse.signature !== contextFingerprint(ctx, b.id) || reverse.counterpartSignature !== contextFingerprint(ctx, a.id)) return false;
  if (link.basis === 'user') {
    const da = decisionOf(a); const db = decisionOf(b);
    return manualPair(a, b, ctx) && da?.ownership === 'own' && db?.ownership === 'own' &&
      da.counterpartId === b.id && db.counterpartId === a.id;
  }
  const ea = ctx.entries.get(a.id); const eb = ctx.entries.get(b.id);
  return !!ea && !!eb && automaticBasis(ea, eb) === link.basis;
}

const lowerBound = (entries: readonly { at: number }[], at: number): number => {
  let low = 0; let high = entries.length;
  while (low < high) {
    const middle = low + Math.floor((high - low) / 2);
    if (entries[middle].at < at) low = middle + 1; else high = middle;
  }
  return low;
};

interface ObservedRow { tx: Transaction; at: number; money: string; bank: string; credit: boolean }
interface OwnedTransferObservation extends ObservedRow {
  identity: string;
  /**
   * Most bank alerts repeat the source account/card instrument explicitly.
   * Some otherwise-strong transfer formats (notably a Liv outgoing transfer
   * paired with a FAB inward remittance) do not. Keep that distinction so the
   * relaxed path below can demand much tighter semantic/time evidence without
   * weakening ordinary transfer matching.
   */
  sourceInstrumentObserved: boolean;
  structuralRole?: 'outgoing' | 'incoming';
}

function observedReceipt(tx: Transaction, ctx: Context): ObservedRow | undefined {
  const account = ctx.accounts.get(tx.accountId);
  const capture = tx.captureInstrument;
  if (ctx.duplicateIds.has(tx.id) || tx.userEdited || tx.transferDecision ||
      (tx.source !== 'sms' && !tx.smsKey) || tx.type !== 'income' || tx.cardPaymentSide !== 'receipt' ||
      account?.kind !== 'card' || account.cardType !== 'credit' || capture?.kind !== 'credit' ||
      capture.last4 !== account.last4 || !capture.bankIdentity || !account.bankName ||
      bankIdentityForName(capture.bankIdentity) !== bankIdentityForName(account.bankName)) return;
  const at = sourceTime(tx);
  const money = sourceMoney(tx, { version: 1, currency: ctx.ledgerCurrency, attribution: 'source' });
  if (at === undefined || !money) return;
  return { tx, at, money, bank: bankIdentityForName(capture.bankIdentity)!, credit: true };
}

/** Enumerate all candidates in a bounded time/money bucket, never pick the
 * nearest greedily. Overflow is ambiguous on BOTH sides of a proposed pair. */
function uniqueObservedPairs(
  rows: ObservedRow[], windowMs: number, accepts: (a: ObservedRow, b: ObservedRow) => boolean,
): Map<string, string> {
  const buckets = new Map<string, ObservedRow[]>();
  for (const row of rows) { const bucket = buckets.get(row.money) ?? []; bucket.push(row); buckets.set(row.money, bucket); }
  const partners = new Map<string, string[]>();
  for (const bucket of buckets.values()) {
    bucket.sort((a, b) => a.at - b.at);
    let left = 0;
    for (const row of bucket) {
      while (left < bucket.length && bucket[left].at < row.at - windowMs) left++;
      const ids: string[] = [];
      let scanned = 0;
      for (let i = left; i < bucket.length && bucket[i].at <= row.at + windowMs; i++) {
        if (++scanned > MAX_EVIDENCE_SCAN) { ids.length = 0; break; }
        const other = bucket[i];
        if (row.tx.id !== other.tx.id && accepts(row, other)) ids.push(other.tx.id);
      }
      partners.set(row.tx.id, ids);
    }
  }
  const pairs = new Map<string, string>();
  for (const [id, candidates] of partners) {
    if (candidates.length === 1 && partners.get(candidates[0])?.length === 1 && partners.get(candidates[0])![0] === id)
      pairs.set(id, candidates[0]);
  }
  return pairs;
}

function* observedCardRepaymentsSteps(ctx: Context, pending: Set<string>, secondary: Set<string>): Generator<void, Map<string, string>, void> {
  if (!pending.size) return new Map();
  let steps = 0;
  const rows: ObservedRow[] = [];
  const receipts: ObservedRow[] = [];
  for (const entry of ctx.entries.values()) {
    if (++steps % YIELD_EVERY === 0) yield;
    if (!pending.has(entry.tx.id) || secondary.has(entry.tx.id) || entry.tx.type !== 'expense' ||
        entry.tx.transferDecision || entry.tx.userEdited || evidenceOf(entry.tx)?.endpointProof !== 'explicit-transfer') continue;
    rows.push({ tx: entry.tx, at: entry.at, money: entry.money, bank: entry.bank, credit: false });
  }
  for (const tx of ctx.rows.values()) {
    if (++steps % YIELD_EVERY === 0) yield;
    const receipt = observedReceipt(tx, ctx);
    if (receipt) { rows.push(receipt); receipts.push(receipt); }
  }
  const pairs = uniqueObservedPairs(rows, 86_400_000, (a, b) => {
    const debit = a.credit ? b : a, receipt = a.credit ? a : b;
    if (a.credit === b.credit || debit.tx.type !== 'expense' || debit.tx.accountId === receipt.tx.accountId ||
        (receipt.tx.cashOutAccountId && receipt.tx.cashOutAccountId !== debit.tx.accountId)) return false;
    const cp = evidenceOf(debit.tx)?.counterparty;
    return !!cp && (cp.kind === 'unknown' || cp.kind === 'credit') && cp.last4 === receipt.tx.captureInstrument?.last4 &&
      (!cp.bankIdentity || bankIdentityForName(cp.bankIdentity) === receipt.bank);
  });
  const confirmed = new Map([...pairs].filter(([id]) => ctx.rows.get(id)?.type === 'expense'));

  // Some banks (notably Liv) report an outward transfer without exposing the
  // beneficiary/card identity. If an independently identified OWNED credit
  // card reports an explicit repayment receipt for the exact amount within a
  // few minutes, that receipt supplies the missing endpoint evidence. Keep
  // this deliberately narrow: no named/partial counterparty, different banks,
  // one unique debit, one unique receipt, and a five-minute window.
  const implicitRows: ObservedRow[] = [...receipts];
  for (const tx of ctx.rows.values()) {
    if (++steps % YIELD_EVERY === 0) yield;
    if (!pending.has(tx.id) || secondary.has(tx.id) || confirmed.has(tx.id) || tx.type !== 'expense' ||
        tx.transferDecision || tx.userEdited || (tx.source !== 'sms' && !tx.smsKey)) continue;
    const ev = evidenceOf(tx);
    if (!ev?.sourceBank || ev.explicitExternal || ev.counterparty !== undefined || ev.counterpartyName !== undefined) continue;
    const at = sourceTime(tx), money = sourceMoney(tx, ev), bank = bankIdentityForName(ev.sourceBank);
    if (at === undefined || !money || !bank) continue;
    implicitRows.push({ tx, at, money, bank, credit: false });
  }
  const implicitPairs = uniqueObservedPairs(implicitRows, 5 * 60_000, (a, b) => {
    const debit = a.credit ? b : a, receipt = a.credit ? a : b;
    // A notification alone never identifies a funding bank by coincidence.
    return !receipt.tx.cardPaymentNotifications && !receipt.tx.cashOutAccountId &&
      a.credit !== b.credit && debit.tx.type === 'expense' &&
      debit.tx.accountId !== receipt.tx.accountId && debit.bank !== receipt.bank;
  });
  for (const [id, counterpartId] of implicitPairs) {
    if (ctx.rows.get(id)?.type === 'expense' && !confirmed.has(id)) confirmed.set(id, counterpartId);
  }
  return confirmed;
}

/**
 * A source-account observation that is strong enough to say "this is one of
 * the user's accounts", even when the bank never exposes four trailing
 * digits. The masked-account id is bank-scoped and SHA-256 derived by
 * transfer-evidence.ts; it is not a beneficiary or a guessed Wallet account.
 */
function ownedTransferObservation(tx: TransferRow, ctx: Context): OwnedTransferObservation | undefined {
  if (ctx.duplicateIds.has(tx.id) || tx.userEdited || tx.transferDecision ||
      (tx.source !== 'sms' && !tx.smsKey)) return;
  const ev = evidenceOf(tx);
  if (!ev?.sourceBank || ev.explicitExternal || ev.counterpartyName) return;
  const at = sourceTime(tx), money = sourceMoney(tx, ev), bank = bankIdentityForName(ev.sourceBank);
  if (at === undefined || !money || !bank) return;
  const structuralRole: OwnedTransferObservation['structuralRole'] =
    tx.type === 'expense' && /^(?:outgoing transfer|outward remittance|telegraphic transfer)$/i.test(tx.title.trim())
      ? 'outgoing'
      : tx.type === 'income' && /^(?:incoming transfer|inward remittance)$/i.test(tx.title.trim())
        ? 'incoming'
        : undefined;

  if (isUnassignedTransferAccount(tx.accountId)) {
    if (!ev.sourceAccountKey || !/^[a-f0-9]{64}$/.test(ev.sourceAccountKey)) return;
    return { tx, at, money, bank, credit: false, identity: `mask:${bank}:${ev.sourceAccountKey}`,
      sourceInstrumentObserved: true, ...(structuralRole ? { structuralRole } : {}) };
  }

  const account = ctx.accounts.get(tx.accountId);
  const capture = tx.captureInstrument;
  if (!eligibleAccount(account) || !account.bankName) return;
  const accountBank = bankIdentityForName(account.bankName);
  if (!accountBank || accountBank !== bank) return;

  if (isInstrument(capture) && capture.kind !== 'credit' && capture.bankIdentity &&
      capture.last4 === account.last4 && bankIdentityForName(capture.bankIdentity) === bank) {
    return { tx, at, money, bank, credit: false, identity: `account:${account.id}`,
      sourceInstrumentObserved: true, ...(structuralRole ? { structuralRole } : {}) };
  }

  // Some banks omit the source account digits from a completed transfer SMS.
  // Account routing + issuer identity alone is not enough for a generic credit
  // or debit. Admit only exact structural transfer/remittance language here;
  // the pair matcher below then requires the complementary role and a <=90s
  // clock match before it can become automatic ownership evidence.
  if (account.kind !== 'bank' || !structuralRole) return;
  return { tx, at, money, bank, credit: false, identity: `account:${account.id}`,
    sourceInstrumentObserved: false, structuralRole };
}

/**
 * Two independently observed owned source accounts, opposite directions,
 * exact money, and mutually unique clocks within five minutes are sufficient
 * to derive an internal move. This is deliberately narrower than the review
 * suggestion path: named recipients are excluded, same-account observations
 * are excluded, and any explicit endpoint contradiction wins.
 *
 * This closes the common masked-account pattern where Liv says only
 * "your account 095XXX11XXX01" and FAB separately reports the matching inward
 * remittance. Neither alert alone proves the destination's ownership; together
 * they do without forcing the user through hundreds of review rows.
 */
function* observedOwnedTransferPairsSteps(
  ctx: Context,
  pending: Set<string>,
  secondary: Set<string>,
  cardPairs: Map<string, string>,
): Generator<void, Map<string, string>, void> {
  if (!pending.size) return new Map();
  let steps = 0;
  const pairedReceipts = new Set(cardPairs.values());
  const rows: OwnedTransferObservation[] = [];
  for (const tx of ctx.rows.values()) {
    if (++steps % YIELD_EVERY === 0) yield;
    if (!pending.has(tx.id) || secondary.has(tx.id) || cardPairs.has(tx.id) || pairedReceipts.has(tx.id)) continue;
    const observed = ownedTransferObservation(tx, ctx);
    if (observed) rows.push(observed);
  }
  return uniqueObservedPairs(rows, 5 * 60_000, (a, b) => {
    const left = a as OwnedTransferObservation, right = b as OwnedTransferObservation;
    if (left.tx.type === right.tx.type || left.identity === right.identity) return false;
    if (!left.sourceInstrumentObserved || !right.sourceInstrumentObserved) {
      if (left.structuralRole === undefined || right.structuralRole === undefined ||
          left.structuralRole === right.structuralRole || Math.abs(left.at - right.at) > 90_000) return false;
    }
    const contradicts = (source: OwnedTransferObservation, target: OwnedTransferObservation): boolean => {
      const cp = evidenceOf(source.tx)?.counterparty;
      const targetCapture = target.tx.captureInstrument;
      if (!cp) return false;
      if (cp.bankIdentity !== undefined && bankIdentityForName(cp.bankIdentity) !== target.bank) return true;
      if (targetCapture !== undefined && cp.last4 !== targetCapture.last4) return true;
      if (cp.kind === 'credit') return true;
      return false;
    };
    return !contradicts(left, right) && !contradicts(right, left);
  });
}

/**
 * OWN-ACCOUNT PAIRS SUGGESTED BY THE BANK'S OWN BALANCE TRAIL.
 *
 * A generic "AED 2,000.00 was debited from your account *917 … balance
 * 3,120.00" and "AED 2,000.00 was credited to your account *348 … balance
 * 2,800.00" a minute later name no transfer at all. Equal money and close
 * clocks prove nothing on their own (a salary and an unrelated equal payment
 * coincide), so this tier pairs only when EVERY one of these holds:
 *  - one outgoing and one incoming leg, exact same amount, ledger currency;
 *  - on two DIFFERENT accounts already in the ledger, same issuer, distinct
 *    tails (credit cards are not own-account cash and are excluded);
 *  - generic posting titles, and the retained alert names no payer, payee or
 *    merchant ("to/from/at <name>");
 *  - within three minutes, and the pairing is mutually unique;
 *  - each alert states its post-transaction balance, and that balance equals
 *    the previous balance stated for the SAME account minus (debit) or plus
 *    (credit) the amount. That agreement on both accounts is the evidence.
 * No retained text or no previous stated balance means no pairing: today's
 * behaviour. Nothing is persisted; the pair is re-derived on every pass.
 * The result is only ever a "likely own" suggestion the person is asked
 * about, never a confirmed internal transfer (see the caller).
 */
const BALANCE_PAIR_WINDOW_MS = 3 * 60_000;
const BALANCE_PAIR_DEBIT_TITLE = /^(?:account debit|outgoing transfer|own account transfer)$/i;
const BALANCE_PAIR_CREDIT_TITLE = /^(?:incoming transfer|account credit|own account transfer)$/i;

// An empty internal-id receipt alone does not rule out external transfers or
// pending suggestions. Even a non-candidate can pair via its balance trail.
const possibleActivity = new WeakMap<readonly Transaction[], boolean>();
export function mayHaveTransferActivity(transactions: readonly Transaction[]): boolean {
  const cached = possibleActivity.get(transactions);
  if (cached !== undefined) return cached;
  const possible = transactions.some(tx => {
    if (tx.isTransfer || tx.transferEvidence || tx.transferDecision || tx.transferMatch || isTransferCandidate(tx)) return true;
    if (manual(tx) || (tx.statedBalanceFils === undefined && typeof tx.raw !== 'string')) return false;
    return (tx.type === 'expense' ? BALANCE_PAIR_DEBIT_TITLE : BALANCE_PAIR_CREDIT_TITLE).test(tx.title.trim());
  });
  possibleActivity.set(transactions, possible);
  return possible;
}

const STATED_ACCOUNT_BALANCE =
  /\b(?:avl|avail|available)\.?\s+(?:account\s+|a\/c\s+)?bal(?:ance)?\.?\s*(?:is|:)?\s*(?:[A-Z]{3}\.?\s*)?(-?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})(?!\d)/i;
// "debited from your account" / "credited to your account" are the legs
// themselves; any other to/from/at/by-order-of followed by a word names a party.
const NAMED_PARTY = /\b(?:to|from|at|b\/o|by\s+order\s+of|received\s+from|sent\s+to)\s+(?!(?:your|the|a|an|my)\b)[\p{L}]/iu;
const statedAccountBalance = (raw: unknown): number | undefined => {
  if (typeof raw !== 'string') return undefined;
  const figure = raw.match(STATED_ACCOUNT_BALANCE)?.[1];
  if (!figure) return undefined;
  const value = Math.round(Number(figure.replace(/,/g, '')) * 100);
  return Number.isSafeInteger(value) ? value : undefined;
};

function* balanceProvenOwnPairsSteps(ctx: Context, taken: (id: string) => boolean): Generator<void, Map<string, string>, void> {
  let steps = 0;
  if (currencyMinorUnits(ctx.ledgerCurrency) !== 2) return new Map();
  // Every retained alert with a stated balance, per account, in clock order.
  const trail = new Map<string, { tx: Transaction; at: number; balance: number }[]>();
  for (const tx of ctx.rows.values()) {
    if (++steps % YIELD_EVERY === 0) yield;
    if (ctx.duplicateIds.has(tx.id) || (tx.source !== 'sms' && !tx.smsKey) || !minor(tx.amountFils)) continue;
    const balance = Number.isSafeInteger(tx.statedBalanceFils) ? tx.statedBalanceFils
      : statedAccountBalance((tx as TransferRow & { raw?: unknown }).raw);
    if (balance === undefined) continue;
    const at = sourceTime(tx);
    if (at === undefined) continue;
    const list = trail.get(tx.accountId) ?? [];
    list.push({ tx, at, balance });
    trail.set(tx.accountId, list);
  }
  // Cheap arithmetic first: legs whose stated balance moved by exactly their
  // amount from the previous one stated for the same account.
  const consistent: { tx: Transaction; at: number; bank: string }[] = [];
  for (const [accountId, list] of trail) {
    const account = ctx.accounts.get(accountId);
    if (!eligibleAccount(account) || !account.bankName || typeof account.last4 !== 'string' ||
        !/^\d{3,4}$/.test(account.last4)) continue;
    const bank = bankIdentityForName(account.bankName);
    if (!bank) continue;
    list.sort((a, b) => a.at - b.at || (a.tx.id < b.tx.id ? -1 : a.tx.id > b.tx.id ? 1 : 0));
    for (let index = 1; index < list.length; index++) {
      if (++steps % YIELD_EVERY === 0) yield;
      const { tx, at, balance } = list[index];
      const previous = list[index - 1];
      if (previous.at === at) continue;
      const expected = tx.type === 'expense' ? previous.balance - tx.amountFils
        : tx.type === 'income' ? previous.balance + tx.amountFils : NaN;
      if (balance === expected) consistent.push({ tx, at, bank });
    }
  }
  // Only a leg with an opposite, equal, balance-consistent leg on another
  // account of the same bank inside the window can pair; the regex-heavy
  // eligibility checks run on those alone.
  const byMoney = new Map<number, typeof consistent>();
  for (const row of consistent) {
    const bucket = byMoney.get(row.tx.amountFils);
    if (bucket) bucket.push(row);
    else byMoney.set(row.tx.amountFils, [row]);
  }
  const rows: ObservedRow[] = [];
  for (const bucket of byMoney.values()) {
    if (bucket.length < 2) continue;
    bucket.sort((a, b) => a.at - b.at);
    let left = 0;
    for (const row of bucket) {
      if (++steps % YIELD_EVERY === 0) yield;
      while (left < bucket.length && bucket[left].at < row.at - BALANCE_PAIR_WINDOW_MS) left++;
      let counterpart = false;
      for (let i = left; i < bucket.length && bucket[i].at <= row.at + BALANCE_PAIR_WINDOW_MS; i++) {
        const other = bucket[i];
        if (other.tx.type !== row.tx.type && other.tx.accountId !== row.tx.accountId && other.bank === row.bank) {
          counterpart = true;
          break;
        }
      }
      if (!counterpart) continue;
      const { tx } = row;
      if (taken(tx.id) || tx.userEdited || decisionOf(tx as TransferRow) || excludedFromTransfers(tx) ||
          tx.originalCurrency !== undefined || tx.fxSource !== undefined) continue;
      const raw = (tx as TransferRow & { raw?: unknown }).raw;
      if (!(tx.type === 'expense' ? BALANCE_PAIR_DEBIT_TITLE : BALANCE_PAIR_CREDIT_TITLE).test(tx.title.trim()) ||
          (typeof raw === 'string' && NAMED_PARTY.test(raw)) || evidenceOf(tx)?.counterpartyName ||
          evidenceOf(tx)?.counterparty || evidenceOf(tx)?.explicitExternal) continue;
      rows.push({ tx, at: row.at, money: `${ctx.ledgerCurrency}:${tx.amountFils}`, bank: row.bank, credit: false });
    }
  }
  const lastFour = (tx: Transaction): string | undefined => ctx.accounts.get(tx.accountId)?.last4;
  return uniqueObservedPairs(rows, BALANCE_PAIR_WINDOW_MS, (a, b) =>
    a.tx.type !== b.tx.type && a.tx.accountId !== b.tx.accountId && a.bank === b.bank &&
    lastFour(a.tx) !== lastFour(b.tx));
}

function* suggestObservedPairsSteps(ctx: Context, pending: Set<string>, internal: Set<string>, secondary: Set<string>,
  cardPairs: Map<string, string>, byId: Map<string, TransferAssessment>): Generator<void, void, void> {
  if (!pending.size) return;
  let steps = 0;
  const pairedReceipts = new Set(cardPairs.values());
  const rows: ObservedRow[] = [];
  for (const tx of ctx.rows.values()) {
    if (++steps % YIELD_EVERY === 0) yield;
    if (ctx.duplicateIds.has(tx.id) || tx.userEdited || tx.transferDecision || secondary.has(tx.id) ||
        internal.has(tx.id) || pairedReceipts.has(tx.id) || cardPairs.has(tx.id)) continue;
    const receipt = observedReceipt(tx, ctx);
    if (receipt) { rows.push(receipt); continue; }
    const ev = evidenceOf(tx);
    if (!pending.has(tx.id) || !ev?.sourceBank || ev.explicitExternal || (tx.source !== 'sms' && !tx.smsKey)) continue;
    const at = sourceTime(tx), money = sourceMoney(tx, ev), bank = bankIdentityForName(ev.sourceBank);
    if (at === undefined || !money || !bank) continue;
    // Known bank provenance is not account ownership. This branch produces a
    // suggestion only, including masked/unassigned source accounts.
    rows.push({ tx, at, money, bank, credit: false });
  }
  const pairs = uniqueObservedPairs(rows, 86_400_000, (a, b) => {
    if (a.tx.type === b.tx.type || a.tx.accountId === b.tx.accountId || a.bank === b.bank || (a.credit && b.credit)) return false;
    const contradicts = (source: ObservedRow, target: ObservedRow): boolean => {
      const cp = evidenceOf(source.tx)?.counterparty;
      return !!cp && ((cp.bankIdentity !== undefined && bankIdentityForName(cp.bankIdentity) !== target.bank) ||
        (target.tx.captureInstrument !== undefined && cp.last4 !== target.tx.captureInstrument.last4) ||
        (cp.kind === 'credit' && !target.credit) || (cp.kind === 'account' && target.credit));
    };
    return !contradicts(a, b) && !contradicts(b, a);
  });
  const observed = new Map(rows.map(row => [row.tx.id, row]));
  for (const [id, otherId] of pairs) {
    if (!pending.has(id) || byId.get(id)?.status === 'ambiguous') continue;
    const row = observed.get(id)!, other = observed.get(otherId)!;
    // A named outgoing recipient can be the person's own name at another bank,
    // which settles more slowly. A payer named on a credit earns no extra time.
    const namedRecipient = (tx: Transaction) => tx.type === 'expense' && !!evidenceOf(tx)?.counterpartyName;
    const maxDelay = namedRecipient(row.tx) || namedRecipient(other.tx) ? 90 * 60_000 : 30 * 60_000;
    if (Math.abs(row.at - other.at) > maxDelay) continue;
    byId.set(id, { id, status: other.credit ? 'likely-card-repayment' : 'likely-own',
      reason: 'amount-time', counterpartId: otherId, candidateIds: [otherId] });
  }
}

function* reconcileSteps(ctx: Context): Generator<void, TransferReconciliationResult, void> {
  let steps = 0;
  const byId = new Map<string, TransferAssessment>();
  const internalIds = new Set<string>();
  // All unresolved candidates are assessed for automatic evidence, but only
  // rows with a credible own-account possibility are put in the user's review
  // queue. A generic bank transfer with no link to another owned account is a
  // cash-flow movement, not 1 of thousands of meaningless review chores.
  const unresolvedIds = new Set<string>();
  const pendingIds = new Set<string>();
  const userLinked = new Set<string>();
  const stale = new Set<string>();
  const corroboratingOf = ctx.corroboratingOf;
  const corroboratingIds = new Set(corroboratingOf.keys());
  const knownCardRepayments = new Map<string, string>();
  for (const tx of ctx.rows.values()) {
    if (++steps % YIELD_EVERY === 0) yield;
    const ownership = transferOwnership(tx);
    const declined = transferDeclined(tx);
    if ((ownership === null && !declined) || !id(tx.id)) continue;
    if (corroboratingIds.has(tx.id)) {
      byId.set(tx.id, { id: tx.id, status: 'corroborating-alert', reason: 'bank-confirmation',
        counterpartId: corroboratingOf.get(tx.id), candidateIds: [] });
      continue;
    }
    // "Not a transfer": no assessment, no queue, no link; it counts like any row.
    if (declined) continue;
    if (ctx.duplicateIds.has(tx.id)) {
      byId.set(tx.id, { id: tx.id, status: 'ambiguous', reason: 'multiple-candidates', candidateIds: [] });
      pendingIds.add(tx.id);
      continue;
    }
    if (ownership === 'external') {
      byId.set(tx.id, { id: tx.id, status: 'confirmed-external', reason: decisionOf(tx) ? 'user' : 'explicit-external', candidateIds: [] });
      continue;
    }
    const known = ctx.knownCounterparties.get(tx.id);
    if (known?.kind === 'card' && known.cardType === 'credit') {
      knownCardRepayments.set(tx.id, known.id);
      byId.set(tx.id, { id: tx.id, status: 'card-repayment', reason: 'known-card',
        counterpartyAccountId: known.id, candidateIds: [] });
    } else if (known) {
      internalIds.add(tx.id);
      byId.set(tx.id, { id: tx.id, status: 'confirmed-own', reason: 'known-account',
        counterpartyAccountId: known.id, candidateIds: [] });
    } else if (ownership === 'own') {
      internalIds.add(tx.id);
      byId.set(tx.id, { id: tx.id, status: 'counterpart-missing', reason: 'missing-counterpart', candidateIds: [] });
    } else {
      unresolvedIds.add(tx.id);
      byId.set(tx.id, { id: tx.id, status: 'ownership-unknown',
        reason: eligibleAccount(ctx.accounts.get(tx.accountId)) ? 'missing-evidence' : 'account-unresolved', candidateIds: [] });
    }
    if (tx.transferMatch !== undefined) {
      if (currentStoredPair(tx, ctx)) {
        if (tx.transferMatch.basis === 'user') {
          userLinked.add(tx.id);
          byId.set(tx.id, { id: tx.id, status: 'confirmed-own', reason: 'user',
            counterpartId: tx.transferMatch.counterpartId, candidateIds: [] });
        }
      } else {
        stale.add(tx.id);
        if (isTransferMatch(tx.transferMatch)) stale.add(tx.transferMatch.counterpartId);
      }
    }
  }

  // If one bank alert already states that a movement is between the user's own
  // accounts, use that as the ownership proof for a unique matching opposite
  // posting on another independently known account. This is much stronger than
  // guessing from amount/time alone: one side is already explicit-own, both
  // accounts are in the user's ledger, the amount/currency signature matches,
  // and the timestamps must be within five minutes. Ambiguity leaves every row
  // untouched and reviewable by stronger evidence later.
  if (internalIds.size && unresolvedIds.size) {
    const ownRows: TransferRow[] = [];
    const unresolvedRows: TransferRow[] = [];
    const movementTime = (tx: Transaction): number | undefined => {
      const exact = sourceTime(tx);
      if (exact !== undefined) return exact;
      const day = typeof tx.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(tx.date)
        ? Date.parse(`${tx.date}T12:00:00Z`) : NaN;
      return Number.isFinite(day) ? day : undefined;
    };
    const moneyKey = (tx: Transaction) => JSON.stringify([
      tx.amountFils,
      tx.originalCurrency ?? null,
      tx.originalAmountMinor ?? null,
    ]);
    for (const tx of ctx.rows.values()) {
      if (++steps % YIELD_EVERY === 0) yield;
      if (!internalIds.has(tx.id) && !unresolvedIds.has(tx.id)) continue;
      if (!minor(tx.amountFils) || movementTime(tx) === undefined ||
          !eligibleAccount(ctx.accounts.get(tx.accountId))) continue;
      // Only row-local explicit ownership may seed this automatic absorption.
      // A user-linked own transfer already has an authoritative counterpart and
      // must never be reused to "prove" a third row just because amount/time
      // happen to match.
      const rowLocalOwn = !decisionOf(tx) && (
        evidenceOf(tx)?.explicitOwn === true ||
        (manual(tx) && tx.isTransfer === true) ||
        (tx.isTransfer === true && OWN_TITLE.test(tx.title.trim()))
      );
      if (internalIds.has(tx.id) && rowLocalOwn && !isTransferMatch(tx.transferMatch)) ownRows.push(tx);
      else if (unresolvedIds.has(tx.id)) unresolvedRows.push(tx);
    }
    // The other endpoint the explicit-own alert itself names. A credit card
    // destination is a repayment, never a bank-account posting.
    const statedEndpoint = (own: TransferRow): Instrument | undefined => {
      const cp = evidenceOf(own)?.counterparty;
      return cp && /^\d{4}$/.test(cp.last4) ? cp : undefined;
    };
    const endpointBank = (name: string | undefined): string | undefined => {
      const bank = name ? bankIdentityForName(name) : undefined;
      return bank && !/^(?:unknown|bank|unattributed|none|na|n a|unassigned)$/.test(bank) ? bank : undefined;
    };
    /** True when the candidate's own account positively is the stated endpoint. */
    const landsOnEndpoint = (cp: Instrument, other: TransferRow): boolean => {
      const account = ctx.accounts.get(other.accountId);
      if (cp.kind === 'credit' || !account || account.last4 !== cp.last4) return false;
      const capture = other.captureInstrument;
      if (isInstrument(capture) && capture.last4 !== cp.last4) return false;
      const stated = endpointBank(cp.bankIdentity);
      return !stated || stated === endpointBank(account.bankName);
    };
    /** True when the candidate's account explicitly is NOT the stated endpoint. */
    const contradictsEndpoint = (cp: Instrument, other: TransferRow): boolean => {
      if (cp.kind === 'credit') return true;
      const account = ctx.accounts.get(other.accountId);
      const capture = other.captureInstrument;
      // Either the routed account or the bank's own captured tail agreeing
      // is enough; only a fully known, different tail is a contradiction.
      const tails = [account?.last4, isInstrument(capture) ? capture.last4 : undefined]
        .filter((tail): tail is string => typeof tail === 'string' && /^\d{4}$/.test(tail));
      if (tails.length > 0 && !tails.includes(cp.last4)) return true;
      const stated = endpointBank(cp.bankIdentity), actual = endpointBank(account?.bankName);
      return stated !== undefined && actual !== undefined && stated !== actual;
    };
    const absorbed = new Set<string>();
    const absorb = (own: TransferRow, counterpartId: string): void => {
      absorbed.add(own.id); absorbed.add(counterpartId);
      internalIds.add(counterpartId);
      unresolvedIds.delete(counterpartId);
      pendingIds.delete(counterpartId);
      byId.set(own.id, { id: own.id, status: 'confirmed-own', reason: 'explicit-ownership',
        counterpartId, candidateIds: [] });
      byId.set(counterpartId, { id: counterpartId, status: 'confirmed-own', reason: 'explicit-ownership',
        counterpartId: own.id, candidateIds: [] });
    };
    interface AbsorptionBucket {
      timed: { tx: TransferRow; at: number }[];
      byDate: Map<string, TransferRow[]>;
      untimedByDate: Map<string, TransferRow[]>;
    }
    const unresolvedBuckets = new Map<string, AbsorptionBucket>();
    for (const tx of unresolvedRows) {
      if (++steps % YIELD_EVERY === 0) yield;
      const key = JSON.stringify([moneyKey(tx), tx.type]);
      const bucket: AbsorptionBucket = unresolvedBuckets.get(key) ?? {
        timed: [], byDate: new Map(), untimedByDate: new Map(),
      };
      const sameDate = bucket.byDate.get(tx.date) ?? [];
      sameDate.push(tx); bucket.byDate.set(tx.date, sameDate);
      const exact = sourceTime(tx);
      if (exact !== undefined) bucket.timed.push({ tx, at: exact });
      else {
        const untimed = bucket.untimedByDate.get(tx.date) ?? [];
        untimed.push(tx); bucket.untimedByDate.set(tx.date, untimed);
      }
      unresolvedBuckets.set(key, bucket);
    }
    for (const bucket of unresolvedBuckets.values()) bucket.timed.sort((a, b) => a.at - b.at);
    const possible = new Map<string, string[]>();
    const reverseCount = new Map<string, number>();
    for (const own of ownRows) {
      const opposite = own.type === 'income' ? 'expense' : 'income';
      const bucket = unresolvedBuckets.get(JSON.stringify([moneyKey(own), opposite]));
      const exact = sourceTime(own);
      let candidates: TransferRow[] = [];
      // Index the same eligibility rule instead of scanning all historical
      // repeats of this amount. Two exact clocks use the five-minute window,
      // even across posting dates. If either clock is missing, require the
      // original equal-date fallback. Include every candidate in both cases:
      // mutual uniqueness below must still see all collisions.
      if (bucket && exact === undefined) candidates = bucket.byDate.get(own.date) ?? [];
      else if (bucket && exact !== undefined) {
        candidates = [...bucket.untimedByDate.get(own.date) ?? []];
        const first = lowerBound(bucket.timed, exact - 5 * 60_000);
        for (let index = first; index < bucket.timed.length && bucket.timed[index].at <= exact + 5 * 60_000; index++) {
          candidates.push(bucket.timed[index].tx);
        }
      }
      candidates = candidates.filter(other => other.accountId !== own.accountId);
      possible.set(own.id, candidates.map(row => row.id));
      for (const candidate of candidates) reverseCount.set(candidate.id, (reverseCount.get(candidate.id) ?? 0) + 1);
    }
    for (const own of ownRows) {
      const candidates = possible.get(own.id) ?? [];
      if (candidates.length !== 1 || reverseCount.get(candidates[0]) !== 1) continue;
      const counterpartId = candidates[0];
      const counterpart = ctx.rows.get(counterpartId);
      const endpoint = statedEndpoint(own);
      // The alert's own stated other account outranks amount and time.
      if (!counterpart || (endpoint && contradictsEndpoint(endpoint, counterpart))) continue;
      absorb(own, counterpartId);
    }
    // A delayed receiving leg. When the explicit-own alert names the other
    // account's last four digits, the opposite posting can arrive up to the
    // ordinary transfer window later (a day is common for savings and
    // cross-bank moves). Only an own alert with no plausible near candidate
    // is eligible; the candidate must be on the stated account, follow the
    // outgoing leg, carry the same money, and be mutually unique. A row that
    // was already a near candidate of another own alert is never taken.
    const nearCandidates = new Set<string>();
    for (const ids of possible.values()) for (const candidateId of ids) nearCandidates.add(candidateId);
    const waiting = ownRows.filter(own => {
      const endpoint = statedEndpoint(own);
      return !absorbed.has(own.id) && !!endpoint && endpoint.kind !== 'credit' && sourceTime(own) !== undefined &&
        !(possible.get(own.id) ?? []).some(candidateId => {
          const candidate = ctx.rows.get(candidateId);
          return !!candidate && !contradictsEndpoint(endpoint, candidate);
        });
    });
    if (waiting.length > 0) {
      // Indexed by stated account so unrelated equal amounts elsewhere in the
      // ledger cannot exhaust the bounded scan.
      const byAccount = new Map<string, { tx: TransferRow; at: number }[]>();
      for (const tx of unresolvedRows) {
        if (++steps % YIELD_EVERY === 0) yield;
        const at = sourceTime(tx);
        if (at === undefined || absorbed.has(tx.id) || nearCandidates.has(tx.id)) continue;
        const key = JSON.stringify([moneyKey(tx), tx.type, tx.accountId]);
        const bucket = byAccount.get(key) ?? [];
        bucket.push({ tx, at }); byAccount.set(key, bucket);
      }
      for (const bucket of byAccount.values()) bucket.sort((a, b) => a.at - b.at);
      const endpointAccounts = new Map<string, string[]>();
      for (const account of ctx.accounts.values()) {
        if (!eligibleAccount(account) || typeof account.last4 !== 'string') continue;
        endpointAccounts.set(account.last4, [...endpointAccounts.get(account.last4) ?? [], account.id]);
      }
      const delayed = new Map<string, string[]>();
      const delayedReverse = new Map<string, number>();
      for (const own of waiting) {
        const endpoint = statedEndpoint(own)!;
        const exact = sourceTime(own)!;
        const opposite = own.type === 'income' ? 'expense' : 'income';
        const ids: string[] = [];
        let scanned = 0;
        for (const accountId of endpointAccounts.get(endpoint.last4) ?? []) {
          if (accountId === own.accountId) continue;
          const bucket = byAccount.get(JSON.stringify([moneyKey(own), opposite, accountId])) ?? [];
          for (let index = lowerBound(bucket, exact - WINDOW_MS);
            index < bucket.length && bucket[index].at <= exact + WINDOW_MS; index++) {
            if (++scanned > MAX_EVIDENCE_SCAN) break;
            const { tx: other, at } = bucket[index];
            const outAt = own.type === 'expense' ? exact : at;
            const inAt = own.type === 'expense' ? at : exact;
            if (inAt >= outAt - 5 * 60_000 && landsOnEndpoint(endpoint, other)) ids.push(other.id);
          }
        }
        if (scanned > MAX_EVIDENCE_SCAN) ids.length = 0;
        delayed.set(own.id, ids);
        for (const candidateId of ids) delayedReverse.set(candidateId, (delayedReverse.get(candidateId) ?? 0) + 1);
      }
      for (const own of waiting) {
        const ids = delayed.get(own.id)!;
        if (ids.length !== 1 || delayedReverse.get(ids[0]) !== 1 || !ctx.rows.get(ids[0])) continue;
        absorb(own, ids[0]);
      }
    }
  }
  const indexes = new Map<string, Entry[]>();
  const keys = (entry: Entry, opposite = false): string[] => {
    const direction = opposite ? (entry.tx.type === 'income' ? 'expense' : 'income') : entry.tx.type;
    const result: string[] = [];
    if (entry.referenceUnique && entry.reference) result.push(JSON.stringify(['ref', entry.bank, entry.money, entry.reference, direction]));
    if (entry.counterparty) result.push(JSON.stringify(['instruments', entry.money,
      ...[entry.instrument, entry.counterparty].sort(), direction]));
    // Index both directions of a stated destination. The credit need not
    // repeat the outgoing bank's account number to corroborate receipt.
    if (!opposite) {
      result.push(JSON.stringify(['arrived', entry.money, entry.instrument, direction]));
      if (entry.counterparty && evidenceOf(entry.tx)?.endpointProof === 'explicit-transfer')
        result.push(JSON.stringify(['addressed', entry.money, entry.counterparty, direction]));
    } else {
      result.push(JSON.stringify(['addressed', entry.money, entry.instrument, direction]));
      if (entry.counterparty && evidenceOf(entry.tx)?.endpointProof === 'explicit-transfer')
        result.push(JSON.stringify(['arrived', entry.money, entry.counterparty, direction]));
    }
    return result;
  };
  for (const entry of ctx.entries.values()) {
    if (++steps % YIELD_EVERY === 0) yield;
    if (stale.has(entry.tx.id) || userLinked.has(entry.tx.id) || corroboratingIds.has(entry.tx.id) || knownCardRepayments.has(entry.tx.id)) continue;
    for (const key of keys(entry)) {
      const bucket = indexes.get(key);
      if (bucket) bucket.push(entry); else indexes.set(key, [entry]);
    }
  }
  for (const bucket of indexes.values()) bucket.sort((a, b) => a.at - b.at || a.tx.id.localeCompare(b.tx.id));
  const candidates = new Map<string, Map<string, Exclude<Basis, 'user'>>>();
  const overflow = new Set<string>();
  for (const entry of ctx.entries.values()) {
    if (++steps % YIELD_EVERY === 0) yield;
    if (stale.has(entry.tx.id) || userLinked.has(entry.tx.id) || corroboratingIds.has(entry.tx.id) || knownCardRepayments.has(entry.tx.id)) continue;
    const possible = new Map<string, Exclude<Basis, 'user'>>();
    for (const key of keys(entry, true)) {
      const bucket = indexes.get(key);
      if (!bucket) continue;
      const start = lowerBound(bucket, entry.at - WINDOW_MS);
      let scanned = 0;
      for (let i = start; i < bucket.length && bucket[i].at <= entry.at + WINDOW_MS; i += 1) {
        if (++scanned > MAX_EVIDENCE_SCAN) { overflow.add(entry.tx.id); break; }
        const candidate = bucket[i];
        const basis = automaticBasis(entry, candidate);
        if (basis) possible.set(candidate.tx.id, basis);
      }
    }
    candidates.set(entry.tx.id, possible);
  }
  for (const [txId, possible] of candidates) {
    if (++steps % YIELD_EVERY === 0) yield;
    const own = internalIds.has(txId);
    const ids = [...possible.keys()].sort();
    const only = ids.length === 1 ? ids[0] : undefined;
    const reverse = only ? candidates.get(only) : undefined;
    if (!overflow.has(txId) && only && reverse?.size === 1 && reverse.has(txId) && !overflow.has(only)) {
      internalIds.add(txId); pendingIds.delete(txId);
      unresolvedIds.delete(txId);
      byId.set(txId, { id: txId, status: 'confirmed-own', reason: possible.get(only)!,
        counterpartId: only, candidateIds: [] });
    } else if (!own && (ids.length > 0 || overflow.has(txId) || ctx.entries.get(txId)?.referenceReused)) {
      pendingIds.add(txId);
      byId.set(txId, { id: txId, status: 'ambiguous', reason: 'multiple-candidates', candidateIds: ids });
    }
  }
  const cardRepaymentPairs = yield* observedCardRepaymentsSteps(ctx, new Set([...unresolvedIds, ...knownCardRepayments.keys()]), corroboratingIds);
  for (const [debitId, receiptId] of cardRepaymentPairs) {
    unresolvedIds.delete(debitId);
    pendingIds.delete(debitId);
    byId.set(debitId, { id: debitId, status: 'card-repayment', reason: 'credit-card-receipt', counterpartId: receiptId, candidateIds: [] });
  }
  const observedOwnPairs = yield* observedOwnedTransferPairsSteps(ctx, unresolvedIds, corroboratingIds, cardRepaymentPairs);
  for (const [txId, counterpartId] of observedOwnPairs) {
    if (!unresolvedIds.has(txId) || !unresolvedIds.has(counterpartId)) continue;
    internalIds.add(txId); internalIds.add(counterpartId);
    unresolvedIds.delete(txId); unresolvedIds.delete(counterpartId);
    pendingIds.delete(txId); pendingIds.delete(counterpartId);
    byId.set(txId, { id: txId, status: 'confirmed-own', reason: 'amount-time', counterpartId, candidateIds: [] });
    byId.set(counterpartId, { id: counterpartId, status: 'confirmed-own', reason: 'amount-time', counterpartId: txId, candidateIds: [] });
  }
  // Asked lazily, only for the few legs that have a balance-proven partner.
  const repaidCards = new Set(cardRepaymentPairs.values());
  const settled = (id: string): boolean => internalIds.has(id) || corroboratingIds.has(id) ||
    cardRepaymentPairs.has(id) || repaidCards.has(id) || knownCardRepayments.has(id) || userLinked.has(id) ||
    stale.has(id) || (byId.get(id)?.status ?? 'ownership-unknown') !== 'ownership-unknown';
  const balancePairs = yield* balanceProvenOwnPairsSteps(ctx, settled);
  yield* suggestObservedPairsSteps(ctx, unresolvedIds, internalIds, corroboratingIds, cardRepaymentPairs, byId);
  // The balance trail is a SUGGESTION, never a confirmed own-account move: a
  // rent debit from one account and a friend's equal credit to another at the
  // same bank, a minute apart, move both balances by the amount too. Each leg
  // is asked about (pending), linked to its partner, and counted as ordinary
  // cash flow until the person says otherwise. Only legs nothing else has
  // classified are touched.
  for (const [txId, counterpartId] of balancePairs) {
    if (++steps % YIELD_EVERY === 0) yield;
    const counterpart = ctx.rows.get(counterpartId);
    if (!counterpart || balancePairs.get(counterpartId) !== txId) continue;
    if ((byId.get(txId)?.status ?? 'ownership-unknown') !== 'ownership-unknown') continue;
    byId.set(txId, { id: txId, status: 'likely-own', reason: 'amount-time', counterpartId,
      counterpartyAccountId: counterpart.accountId, candidateIds: [counterpartId] });
    pendingIds.add(txId);
  }
  // Suggestions are deliberately non-destructive: they are the small subset
  // worth asking the user about. Everything else unresolved defaults to normal
  // cash-flow treatment and remains editable from the transaction itself.
  for (const txId of unresolvedIds) {
    if (++steps % YIELD_EVERY === 0) yield;
    const status = byId.get(txId)?.status;
    if (status === 'likely-own' || status === 'likely-card-repayment') pendingIds.add(txId);
  }
  // A lapsed question is not asked again: its assessment stays (pairing and
  // the entry sheet still read it), but it leaves the review queue.
  for (const txId of pendingIds) {
    if (++steps % YIELD_EVERY === 0) yield;
    const tx = ctx.rows.get(txId);
    if (tx && transferAnswerLapsed(tx)) pendingIds.delete(txId);
  }
  const groups = new Map<string, TransferReviewGroup>();
  for (const txId of pendingIds) {
    if (++steps % YIELD_EVERY === 0) yield;
    const tx = ctx.rows.get(txId)!;
    const assessment = byId.get(txId)!;
    const ev = evidenceOf(tx);
    const cp = ev?.counterparty;
    const strong = ev?.attribution === 'source' ? ctx.instrumentKey(cp) : undefined;
    const key = JSON.stringify([tx.accountId, tx.type, assessment.status, assessment.reason, strong ?? null, ev?.counterpartyName ?? null]);
    const existing = groups.get(key);
    if (existing) existing.transactionIds.push(txId);
    else groups.set(key, { id: `transfer-group:${hash(key)}`, transactionIds: [txId], accountId: tx.accountId,
      direction: tx.type, status: assessment.status, ...(strong && cp ? { counterparty: { ...cp } } : {}),
      ...(ev?.counterpartyName ? { counterpartyName: ev.counterpartyName } : {}),
      bulkEligible: strong !== undefined && assessment.status !== 'ambiguous' && !assessment.status.startsWith('likely-') });
  }
  const orderedGroups = [...groups.values()];
  for (const group of orderedGroups) group.transactionIds.sort();
  orderedGroups.sort((a, b) => a.id.localeCompare(b.id));
  return { byId, internalIds, pendingIds, groups: orderedGroups, corroboratingIds, corroboratingOf, cardRepaymentPairs, knownCardRepayments };
}

function context(transactions: Transaction[], accounts: Account[]): Context {
  return drain(contextSteps(transactions, accounts));
}

function reconcile(ctx: Context): TransferReconciliationResult {
  return drain(reconcileSteps(ctx));
}

// Store arrays are immutable snapshots. Retain only their last paired result;
// replacing transactions OR accounts (including restore/erase) invalidates it.
let previous: { transactions: Transaction[]; accounts: Account[]; result: TransferReconciliationResult } | undefined;
// Counts writes to `previous`, so a build in slices can tell whether a newer
// graph was memoised while it was paused (and then leave that one in place).
let previousWrites = 0;
function remember(transactions: Transaction[], accounts: Account[], result: TransferReconciliationResult): void {
  previous = { transactions, accounts, result };
  previousWrites += 1;
}
/** Read a graph already built during normalization without starting a new one. */
export function cachedTransferGraph(transactions: Transaction[], accounts: Account[]): TransferReconciliationResult | undefined {
  return previous?.transactions === transactions && previous.accounts === accounts ? previous.result : undefined;
}
function memoizedReconcile(transactions: Transaction[], accounts: Account[], ctx?: Context): TransferReconciliationResult {
  const cached = cachedTransferGraph(transactions, accounts);
  if (cached) return cached;
  const result = withPassCache(() => reconcile(ctx ?? context(transactions, accounts)));
  remember(transactions, accounts, result);
  return result;
}

export function reconcileTransfers(transactions: Transaction[], accounts: Account[]): TransferReconciliationResult {
  return memoizedReconcile(transactions, accounts);
}

/** A graph build that runs in slices; see `beginTransferReconciliation`. */
interface SlicedTransferReconciliation {
  /**
   * Run for about `sliceMs` (at least one step), then stop at the next yield.
   * Returns the result once the build has finished, otherwise undefined.
   */
  step(sliceMs: number): TransferReconciliationResult | undefined;
}

/**
 * The same graph as `reconcileTransfers`, built in slices. Its validation memo
 * (see `passCache`) belongs to this one build and is installed only while a
 * slice runs, so a synchronous pass between slices never sees it. The arrays
 * must be immutable store snapshots; a caller whose ledger changed abandons
 * the build rather than finishing it. A finished build becomes the memoised
 * answer for exactly these arrays, as a synchronous build would, unless a
 * newer graph was memoised while it was paused. If a synchronous caller built
 * this same graph meanwhile, the build ends with that answer. A step that
 * throws fails the build: every later step throws the same error.
 */
export function beginTransferReconciliation(transactions: Transaction[], accounts: Account[]): SlicedTransferReconciliation {
  const memoised = () => cachedTransferGraph(transactions, accounts);
  const known = memoised();
  if (known) return { step: () => known };
  const writesAtStart = previousWrites;
  const cache = newPassCache();
  const steps = (function* build(): Generator<void, TransferReconciliationResult, void> {
    const ctx = yield* contextSteps(transactions, accounts);
    return yield* reconcileSteps(ctx);
  })();
  let result: TransferReconciliationResult | undefined;
  let failure: { error: unknown } | null = null;
  return {
    step(sliceMs) {
      if (result) return result;
      // A failed build stays failed: a finished generator would otherwise
      // report done with no result.
      if (failure) throw failure.error;
      // A synchronous caller may have built this exact graph while we were
      // paused; take its answer instead of finishing a second copy.
      const built = memoised();
      if (built) {
        result = built;
        return result;
      }
      const outer = passCache;
      passCache = cache;
      try {
        const startedAt = Date.now();
        let next = steps.next();
        while (!next.done && Date.now() - startedAt < sliceMs) next = steps.next();
        if (!next.done) return undefined;
        result = next.value;
      } catch (error) {
        failure = { error };
        throw error;
      } finally {
        passCache = outer;
      }
      // Memoise only when nothing newer was memoised meanwhile: a build of an
      // older ledger finishing late must not replace the current answer.
      if (previousWrites === writesAtStart) remember(transactions, accounts, result);
      return result;
    },
  };
}

/** The exact transaction ids analytics treats as internal after reconciliation. */
export function reconciliationInternalIds(result: TransferReconciliationResult): Set<string> {
  return new Set([
    ...result.internalIds,
    ...result.corroboratingIds,
    ...result.cardRepaymentPairs.keys(),
    ...result.knownCardRepayments.keys(),
  ]);
}

/**
 * Durable receipt for persisted ledgers already normalized by the current
 * transfer-link semantics. Increment when matching/link semantics or the
 * persisted derived receipt changes and existing saved ledgers need one pass.
 * 3: unanswered transfers older than the answer window lapse
 * (`transferAnswerLapsed`), so a saved ledger gets that pass once on upgrade.
 */
export const TRANSFER_NORMALIZATION_VERSION = 3;

/**
 * Statuses whose ownership nothing has settled, so the row can lapse. Unlike
 * transfer-activity's UNCONFIRMED_STATUSES it includes a likely card
 * repayment (queued, though Transfers does not list it) and leaves out
 * counterpart-missing (an explicit own transfer, already settled).
 */
const UNSETTLED_STATUSES: ReadonlySet<TransferAssessment['status']> =
  new Set(['ownership-unknown', 'ambiguous', 'likely-own', 'likely-card-repayment']);

/**
 * The day before which an unanswered transfer lapses: 30 days before the
 * newest bank activity in the ledger. The clock is when the newest bank or
 * statement row was received (its source time), never a row's editable date
 * or the device clock now, so an edited or misread date cannot close every
 * question and the same ledger always gives the same answer. A receipt clock
 * more than two days after the row's own date (a phone set to a wrong year,
 * a restored backup from one) is held to that date plus two days, so one bad
 * clock cannot close every question either.
 */
function transferAnswerCutoff(transactions: readonly Transaction[]): string | undefined {
  let newest: number | undefined;
  for (const tx of transactions) {
    if (manual(tx)) continue;
    const received = sourceTime(tx);
    // Clamping can only lower this clock. A later row can still be newer,
    // even if its posting date is earlier, so keep checking every clock.
    if (received === undefined || (newest !== undefined && received <= newest)) continue;
    const date = tx.date;
    const day = typeof date === 'string' ? Date.parse(`${date}T00:00:00Z`) : NaN;
    const at = Number.isFinite(day) ? Math.min(received, day + 2 * 86_400_000) : received;
    if (newest === undefined || at > newest) newest = at;
  }
  return newest === undefined ? undefined : new Date(newest - TRANSFER_ANSWER_WINDOW_MS).toISOString().slice(0, 10);
}

/**
 * Whether adding `added` to `transactions` moves the answer window past a
 * transfer that still waits, so the import must take the canonical path that
 * marks it (the incremental capture fast path skips normalizeTransferLinks).
 * The cutoff moves a day at a time, and every row before the old cutoff was
 * already settled by an earlier pass, so only the rows of the days it moved
 * over are read.
 */
export function transferAnswersLapseWith(transactions: readonly Transaction[], added: readonly Transaction[]): boolean {
  const before = transferAnswerCutoff(transactions);
  const moved = transferAnswerCutoff(added);
  if (moved === undefined || (before !== undefined && moved <= before)) return false;
  return transactions.some(tx => typeof tx.date === 'string' && tx.date < moved &&
    (before === undefined || tx.date >= before) && transferAwaitsAnswer(tx));
}

/**
 * Never changes amounts, routing, type, IDs or legacy transfer flags.
 *
 * Also closes stale questions: an unanswered transfer (ownership unknown, no
 * decision, nothing settling it, a unique id) dated before
 * `transferAnswerCutoff` gets `transferAnswerLapsed`. A history import of
 * years of alerts therefore asks only about its last month, and a live
 * transfer is asked about for a month. A row the person answered is never
 * marked; an answer outranks a mark, and Undo returns the row to it. The mark
 * is removed once evidence settles the row (its other leg arrives, say) or
 * its id stops being unique, so it never outlives the question it closed.
 */
export function normalizeTransferLinks(transactions: Transaction[], accounts: Account[]): Transaction[] {
  return withPassCache(() => normalizeTransferLinksInPass(transactions, accounts));
}

function normalizeTransferLinksInPass(transactions: Transaction[], accounts: Account[]): Transaction[] {
  const ctx = context(transactions, accounts);
  const result = memoizedReconcile(transactions, accounts, ctx);
  const answerCutoff = transferAnswerCutoff(transactions);
  let changed = false;
  const next = transactions.map((transaction): Transaction => {
    const tx = transaction as TransferRow;
    const assessment = result.byId.get(tx.id);
    const unsettled = !!assessment && UNSETTLED_STATUSES.has(assessment.status) && !ctx.duplicateIds.has(tx.id);
    const lapses = answerCutoff !== undefined && unsettled && typeof tx.date === 'string' && tx.date < answerCutoff &&
      transferAwaitsAnswer(tx);
    const unlapses = tx.transferAnswerLapsed === true && !decisionOf(tx) && !unsettled;
    const counterpart = assessment?.counterpartId ? ctx.rows.get(assessment.counterpartId) : undefined;
    const decision = decisionOf(tx);
    let nextDecision = decision;
    if (decision?.counterpartId && (!counterpart || assessment?.reason !== 'user')) {
      const { counterpartId: _removed, ...unlinked } = decision;
      nextDecision = unlinked;
    }
    let match: TransferMatch | undefined;
    if (counterpart && assessment?.status === 'confirmed-own' &&
      (assessment.reason === 'user' || assessment.reason === 'reference' || assessment.reason === 'reciprocal-instruments' || assessment.reason === 'destination-and-receipt')) {
      match = { version: 1, counterpartId: counterpart.id, basis: assessment.reason,
        signature: contextFingerprint(ctx, tx.id)!, counterpartSignature: contextFingerprint(ctx, counterpart.id)! };
    }
    const sameDecision = nextDecision === tx.transferDecision || (isTransferDecision(tx.transferDecision) && !!nextDecision &&
      nextDecision.ownership === tx.transferDecision.ownership && nextDecision.decidedAt === tx.transferDecision.decidedAt &&
      nextDecision.counterpartId === tx.transferDecision.counterpartId);
    const sameMatch = match === tx.transferMatch || (isTransferMatch(tx.transferMatch) && !!match &&
      match.counterpartId === tx.transferMatch.counterpartId && match.basis === tx.transferMatch.basis &&
      match.signature === tx.transferMatch.signature && match.counterpartSignature === tx.transferMatch.counterpartSignature);
    if (sameDecision && sameMatch && !lapses && !unlapses) return transaction;
    changed = true;
    const { transferMatch: _oldMatch, transferDecision: _oldDecision, ...rest } = tx;
    const { transferAnswerLapsed: _oldMark, ...unmarked } = rest;
    const kept = unlapses ? unmarked : rest;
    return { ...kept, ...(nextDecision ? { transferDecision: nextDecision } : {}), ...(match ? { transferMatch: match } : {}),
      ...(lapses ? { transferAnswerLapsed: true as const } : {}) };
  });
  return changed ? next : transactions;
}

/** Validate the complete request first; either every requested decision applies or none do. */
export function applyTransferDecision(
  transactions: Transaction[], accounts: Account[], request: TransferDecisionRequest,
): Transaction[] {
  if (!record(request)) throw new Error('Invalid transfer decision');
  return applyTransferDecisionBatch(transactions, accounts, {
    decisions: [request], expectedFingerprints: request.expectedFingerprints, now: request.now,
  });
}

/** Validate every selected item against the same snapshot before changing any row. */
export function applyTransferDecisionBatch(
  transactions: Transaction[], accounts: Account[], request: TransferDecisionBatchRequest,
): Transaction[] {
  return withPassCache(() => applyTransferDecisionBatchInPass(transactions, accounts, request));
}

function applyTransferDecisionBatchInPass(
  transactions: Transaction[], accounts: Account[], request: TransferDecisionBatchRequest,
): Transaction[] {
  if (!record(request) || !Array.isArray(request.decisions) || request.decisions.length === 0 ||
    !clock(request.now) || !record(request.expectedFingerprints)) throw new Error('Invalid transfer decision');
  const assignments = new Map<string, { ownership: TransferDecisionRequest['ownership']; counterpartId?: string }>();
  for (const decision of request.decisions) {
    if (!record(decision) || !Array.isArray(decision.ids) || decision.ids.length === 0 ||
      decision.ids.some(value => !id(value)) || new Set(decision.ids).size !== decision.ids.length ||
      !['own', 'external', 'none', null].includes(decision.ownership) ||
      (decision.counterpartId !== undefined && (!id(decision.counterpartId) || decision.ownership !== 'own' || decision.ids.length !== 1))) {
      throw new Error('Invalid transfer decision');
    }
    const selected = [...decision.ids, ...(decision.counterpartId ? [decision.counterpartId] : [])];
    for (const target of selected) {
      if (assignments.has(target)) throw new Error('A transfer entry was selected more than once');
      assignments.set(target, { ownership: decision.ownership,
        ...(decision.counterpartId ? { counterpartId: target === decision.ids[0] ? decision.counterpartId : decision.ids[0] } : {}) });
    }
  }
  // A standalone ownership correction needs no matching graph. Linked pairs
  // and legacy counterparty groups share one context and the current cached graph.
  const needsGraph = request.decisions.some(decision => decision.ids.length > 1 || decision.counterpartId !== undefined);
  const ctx = needsGraph ? context(transactions, accounts) : undefined;
  const rows = ctx?.rows ?? new Map<string, TransferRow>();
  const duplicateIds = ctx?.duplicateIds ?? new Set<string>();
  if (!ctx) for (const transaction of transactions) {
    if (rows.has(transaction.id)) duplicateIds.add(transaction.id);
    rows.set(transaction.id, transaction);
  }
  const targets = new Set(assignments.keys());
  for (const target of targets) {
    const tx = rows.get(target);
    if (!tx || duplicateIds.has(target) || !isTransferCandidate(tx) ||
      request.expectedFingerprints[target] !== transferFingerprint(tx)) throw new Error('Transfer review changed; open it again');
  }
  const assessment = ctx ? memoizedReconcile(transactions, accounts, ctx) : undefined;
  const eligibleGroups = new Map<string, TransferReviewGroup>();
  if (request.decisions.some(decision => decision.ids.length > 1)) {
    for (const group of assessment!.groups) if (group.bulkEligible) {
      for (const target of group.transactionIds) eligibleGroups.set(target, group);
    }
  }
  for (const decision of request.decisions) {
    if (decision.ids.length > 1) {
      // Legacy group actions still require one current, sourced counterparty.
      // Explicit selections enter as independent singleton or paired decisions.
      const group = eligibleGroups.get(decision.ids[0]);
      if (!group || decision.ids.some(target => eligibleGroups.get(target) !== group)) {
        throw new Error('Bulk transfer review requires one current known-counterparty group');
      }
    }
    if (decision.counterpartId) {
      const a = rows.get(decision.ids[0])!; const b = rows.get(decision.counterpartId)!;
      if (!manualPair(a, b, ctx!)) throw new Error('These entries cannot be linked as a transfer');
      for (const [tx, other] of [[a, b], [b, a]]) {
        const existingPartner = assessment!.byId.get(tx.id)?.counterpartId ?? decisionOf(tx)?.counterpartId;
        if ((existingPartner && existingPartner !== other.id) || transferOwnership(tx) === 'external') {
          throw new Error('Resolve the existing transfer decision before linking another entry');
        }
      }
    }
  }
  // Preserve decisions on the other side, but detach all links affected by this
  // change in the same returned snapshot. No partner can be silently stolen.
  const changedRows = new Map<string, TransferRow>();
  const detached = transactions.map((transaction): TransferRow => {
    const tx = transaction as TransferRow;
    const decision = decisionOf(tx);
    const touches = targets.has(tx.id) || (isTransferMatch(tx.transferMatch) && targets.has(tx.transferMatch.counterpartId)) ||
      (decision?.counterpartId !== undefined && targets.has(decision.counterpartId));
    if (!touches) return tx;
    const { transferMatch: _match, transferDecision: _decision, ...kept } = tx;
    let nextDecision: TransferDecision | undefined;
    const assignment = assignments.get(tx.id);
    if (assignment) {
      if (assignment.ownership !== null) nextDecision = { version: 1, ownership: assignment.ownership, decidedAt: request.now,
        ...(assignment.counterpartId ? { counterpartId: assignment.counterpartId } : {}) };
    } else if (decision) {
      const { counterpartId: _partner, ...ownDecision } = decision;
      nextDecision = ownDecision;
    }
    const changed = { ...kept, ...(nextDecision ? { transferDecision: nextDecision } : {}) };
    changedRows.set(tx.id, changed);
    return changed;
  });
  for (const decision of request.decisions) if (decision.counterpartId) {
    const a = changedRows.get(decision.ids[0])!; const b = changedRows.get(decision.counterpartId)!;
    const aSignature = transferFingerprint(a); const bSignature = transferFingerprint(b);
    a.transferMatch = { version: 1, counterpartId: b.id, basis: 'user', signature: aSignature, counterpartSignature: bSignature };
    b.transferMatch = { version: 1, counterpartId: a.id, basis: 'user', signature: bSignature, counterpartSignature: aSignature };
  }
  // Deliberately do not immediately re-pair an undone link. The next assessment
  // may still explain independent evidence, while the user's decision is gone.
  return detached;
}
