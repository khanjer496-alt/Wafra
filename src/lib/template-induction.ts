import { inspectLearnedSourceForInduction, normalizeLearnedSender, type InductionToken } from '@/lib/learned-alert-formats';
import { currencyMinorUnits } from '@/lib/currency-metadata';

/**
 * BALANCE-CHAIN TEMPLATE INDUCTION (deterministic, on device, no words read).
 *
 * A bank that prints a running balance proves its own format. Across one
 * sender's time-ordered messages, the figure `a` in message n and the figure
 * `b` with b_n = b_(n-1) − a_n (or + a_n), to the currency's minor unit,
 * are the amount and the balance, whatever language the rest is in. This
 * module learns that from the phone's own messages:
 *
 *  1. Templates. Each message is tokenised by the learned-format tokeniser
 *     (learned-alert-formats.ts). Its fixed words become keyed digests,
 *     figures, dates, times and codes become typed slots, and messages from
 *     one sender that differ only in one run of words (the payee) share a
 *     template with a gap ('G'). The words are never interpreted.
 *  2. Roles by arithmetic. For consecutive messages of one account (same
 *     sender and masked tail) the unique (amount slot, sign) that closes the
 *     balance chain is one proof for that template. Two slots or two signs
 *     that would both close it prove nothing.
 *  3. Direction. A falling balance is money out only on an asset account;
 *     a card's outstanding balance rises when money goes out. So the sign is
 *     a constraint, not a direction: template direction = sign × account
 *     polarity. One anchor fixes a whole connected bank: a rule-booked
 *     message, the person's confirmation, or an explicit +/− on the amount.
 *     Inconsistent constraints (a template both ways) block the component.
 *  4. Trust ladder. A template is `trusted` (may auto-add, marked
 *     "Auto-added — check") with ≥ INDUCTION_PROOFS_REQUIRED proofs, its
 *     direction anchored, one amount slot, and no contradiction: no other
 *     slot, no opposite sign, no link where the balance did not move, and
 *     not blocked. With fewer proofs or an unanchored direction it is only
 *     `prefill`. A contradiction later demotes it; an undo or a correction
 *     blocks it for good.
 *
 *  5. Settlement proof (one message). Once an account's last balance is
 *     known, a message whose own balance is that balance ± exactly its
 *     amount proves, on its own, that the money moved and which way: the
 *     arithmetic stands in for the status and direction words the parser
 *     could not read (a declined, future or code message prints the balance
 *     unchanged and closes nothing). See `InductionSettlement`.
 *
 * Stored: digests, slot counts, proof counters, and for each account the
 * last message's figures (minor units) so the next message can close the
 * chain, which of them was the balance, whether that balance was proven,
 * and the account's polarity once a rule or the person anchored it. Never
 * message text, words, payees or dates. Device only; backups carry none of
 * it (store.tsx).
 */

/** Chain proofs (plus rule/person labels) before a template auto-adds; see docs/design/template-induction.md. */
export const INDUCTION_PROOFS_REQUIRED = 2;
const MAX_CLUSTERS = 96;
const MAX_CHAINS = 64;
const MAX_SENDERS = 64;
const MAX_TEMPLATE_TOKENS = 120;
const MAX_GAP = 12;
const MAX_EVIDENCE = 8;
const MAX_COUNT = 100_000;
const MAX_EPOCH = 8_640_000_000_000_000;
const DIGEST = /^[a-f0-9]{24}$/u;
const SLOT_TOKEN = /^(?:w[a-f0-9]{12}|[$DTA#MG])$/u;

/** Keyed digest of a domain-separated value (hex). Supplied by the device-key runtime. */
export type InductionDigest = (domain: string, value: string) => string;

interface ChainEvidence { ch: string; s: number; b: number; neg: number; pos: number }
interface SlotLabel { s: number; d: number; c: number; sd: number; sc: number }
export interface InductionCluster {
  id: string;
  snd: string;
  /** Skeleton: 'w' + digest per fixed word, typed slots, 'G' for the payee gap. */
  tok: string[];
  slots: number;
  ev: ChainEvidence[];
  lab: SlotLabel[];
  /** Links where this template's balance did not move although it names an amount. */
  flat: number;
  blocked: boolean;
  /** The induced private format made from this template, if any. */
  fmt: string | null;
  /** The format the person taught from a message of this template, if any. */
  tf: string | null;
  at: number;
}
/** A chain hypothesis: amount slot i, sign g, balance slot j, previous message's balance slot k. */
interface Hypothesis { i: number; g: -1 | 1; j: number; k: number }
/** A settlement the head message closed but could not prove alone: amount slot i, sign g, balance slot j, direction d (−1 out, +1 in). */
interface PendingSettlement { i: number; g: -1 | 1; j: number; d: -1 | 1 }
interface ChainHead {
  at: number;
  cl: string;
  v: (string | null)[];
  hyp: Hypothesis[];
  /** Which figure is this message's balance (−1 not known). */
  bs: number;
  /** 1 when that balance is authentic: a rule or the person booked the message, its source cannot be forged, or a proof closed on it. */
  ok: 0 | 1;
  /**
   * 1 when this balance continued the chain: the message closed against the
   * one before it. A balance that jumped (a missed alert, or a late notice
   * printing an old balance) is not one a later message may be proven on
   * alone.
   */
  cn: 0 | 1;
  /** Its own settlement, waiting for the next message to close on its balance. */
  pd: PendingSettlement[];
  /**
   * When this message closed: the balance it moved from (b) and its amount
   * (a), 'ISO:minor'. A later message that continues from b instead of from
   * this balance says this movement never happened: a contradiction.
   */
  px?: { b: string; a: string } | null;
}
interface InductionChain {
  id: string;
  snd: string;
  /** The account's last message: its template, figures (ISO:minor) and unconfirmed roles. */
  last: ChainHead | null;
  at: number;
  /**
   * The account's polarity, only from a rule- or person-booked message that
   * closed the chain: 1 an asset (the balance falls when money goes out), −1
   * a card's running total (it rises), 0 not known, 2 contradicted.
   */
  pol: -1 | 0 | 1 | 2;
  /**
   * How often the parser's side for a closing message agreed (ha) or
   * disagreed (hd) with the bank-account reading of its sign. Two or more
   * one way and none the other fixes the polarity when no rule has.
   */
  ha: number;
  hd: number;
}

/** The account's polarity: a rule's or the person's anchor, else a unanimous run of the parser's sides. */
const polarityOf = (chain: InductionChain): -1 | 0 | 1 | 2 => {
  if (chain.pol !== 0) return chain.pol;
  if (chain.ha >= 2 && chain.hd === 0) return 1;
  if (chain.hd >= 2 && chain.ha === 0) return -1;
  return 0;
};
/** An entry added from this sender as "Checking" (add first, check after): when, and its money ('ISO:minor'). */
interface OpenCheck { at: number; m: string }
interface InductionSender {
  id: string;
  seen: number;
  /** Open checks a later decline from the same sender may contradict (bounded, two days). */
  ck?: OpenCheck[];
}
export interface TemplateInductionStore {
  version: 1;
  clusters: InductionCluster[];
  chains: InductionChain[];
  senders: InductionSender[];
  /** Format ids the person un-learned (undo, correction, forget): never induced again. */
  no: string[];
}

export interface InductionMessage {
  source: string;
  sender: string | null;
  observedAt: number;
  /** What a rule booked, or what the person confirmed, for this exact message. */
  label?: { amountMinor: string; currency: string; direction: 'debit' | 'credit' } | null;
  /**
   * The parser's own reading, never a label: the figure it takes for the
   * amount and for the balance, and the side its words suggest. A settlement
   * proof uses it only to pick figures and to agree with the arithmetic.
   */
  reading?: InductionParserReading | null;
  /**
   * The source cannot be forged: an Android bank-app notification whose
   * package the OS verified, or a sender ID only a registered business can
   * send in its market (isRegisteredSenderIdMarket). Its balance needs no
   * earlier proof.
   */
  strong?: boolean;
  /**
   * False when the posting policy would refuse this message even with its
   * settlement proven (a wording, sender, family or currency veto): its
   * pending settlement is then never kept for a later message to prove.
   */
  settleable?: boolean;
  /** This message was added at once, marked "Checking": a later decline of the same money from this sender contradicts it. */
  checking?: boolean;
  /**
   * The parser read this message as declined or failed (money that never
   * moved), with this amount: it contradicts an open check of the same money
   * from the same sender in the day before.
   */
  declines?: { amountMinor: string; currency: string } | null;
}

export interface InductionParserReading {
  amountMinor: string | null;
  balanceMinor: string | null;
  currency: string;
  direction: 'debit' | 'credit' | null;
}

/**
 * SETTLEMENT FROM STRUCTURE. The account's last balance P is known (the
 * figure the previous message of the same sender and tail printed as its
 * balance), and this message prints an amount a and a balance b with
 * b = P − a or b = P + a, to the minor unit. Then the money moved, by a,
 * whatever language the words are in. The side is the sign times the
 * account's polarity: a known polarity (anchored by a rule- or
 * person-booked message), or, when none is known, the bank-account reading
 * only when the parser's words say the same side (so a salary read as
 * spending, whose balance rose, is never proven a debit).
 *
 *  proven   the arithmetic closed on one amount figure and one balance
 *           figure, the side is known, and the previous balance is one the
 *           chain can stand on: for a debit, booked, unforgeable or itself
 *           continuous with the balance before it; for a credit (the scam
 *           payoff), booked or proven, or this source unforgeable, and
 *           never from a sender-less record
 *  pending  it closed, but on a balance that could be stale or typed by
 *           whoever sent this one ('unanchored'), or a debit closes with
 *           either figure as the amount ('balance-slot'). The next message
 *           that closes on this one's balance proves it (`resolved` on that
 *           message's result): nobody can make a later real alert continue
 *           from a balance that was never real.
 */
export interface InductionSettlement {
  /** 'unmoved': the balance printed is the account's authentic last balance: the money did not move (a decline, a code, a notice). */
  state: 'proven' | 'pending' | 'unmoved';
  /** The proven amount; null while two figures could each be it. */
  amountMinor: string | null;
  /** Every amount the settlement could have (one, or the two figures of a 'balance-slot' wait). */
  candidates: string[];
  currency: string;
  direction: 'debit' | 'credit';
  waiting: 'unanchored' | 'balance-slot' | null;
}
/** An earlier message's pending settlement, proven by this one. */
export interface InductionResolved {
  /** The earlier message's observation time (its Review item's). */
  at: number;
  amountMinor: string;
  currency: string;
  direction: 'debit' | 'credit';
}
export interface InductionObservation {
  clusterId: string | null;
  link: InductionLink;
  settlement?: InductionSettlement | null;
  resolved?: InductionResolved | null;
  /** An earlier "Checking" entry from this sender this message contradicts (a decline of the same money). */
  contradicted?: InductionResolved | null;
}
const CHECK_WINDOW_MS = 24 * 3600e3;
/** A decline contradicts a "Checking" entry of the same money only this soon after it: a later retry may be another purchase. */
const DECLINE_WINDOW_MS = 2 * 3600e3;
const MAX_OPEN_CHECKS = 8;

export type InductionState = 'trusted' | 'prefill' | 'none' | 'conflict' | 'non-posting' | 'blocked';
export interface InductionVerdict {
  state: InductionState;
  slot: number | null;
  direction: 'debit' | 'credit' | null;
  /** Direction from the component's majority, not an anchor; never trusted. */
  guessed: boolean;
  proofs: number;
}
export interface InductionReading {
  clusterId: string;
  verdict: InductionVerdict;
  amountMinor: string | null;
  currency: string | null;
  exponent: number | null;
  /** The payee words in the gap, verbatim from this message. */
  merchant: string | null;
}
/**
 * Result of linking one message to its account's previous message. A closure
 * names its account (`chain`), the previous message's template (`previous`)
 * and, per candidate, the balance slot of this message and of the previous one.
 */
export type InductionLink = {
  kind: 'closes'; chain: string; previous: string;
  candidates: { slot: number; sign: -1 | 1; balance: number; prior: number }[];
} | { kind: 'flat' } | { kind: 'gap' } | { kind: 'none' };

export const emptyTemplateInductionStore = (): TemplateInductionStore => ({ version: 1, clusters: [], chains: [], senders: [], no: [] });
const MAX_FORGOTTEN = 128;

/* ── tokens ──────────────────────────────────────────────────────────── */

interface Parsed {
  tokens: InductionToken[];
  skeleton: string[];
  values: (string | null)[];
  signs: (-1 | 0 | 1)[];
  account: string;
}

const lit = (digest: InductionDigest, value: string): string => `w${digest('literal', value).slice(0, 12)}`;

function parse(source: string, currency: string | null, digest: InductionDigest): Parsed | null {
  const tokens = inspectLearnedSourceForInduction(source, currency);
  if (!tokens || tokens.length === 0 || tokens.length > MAX_TEMPLATE_TOKENS) return null;
  const skeleton: string[] = [];
  const values: (string | null)[] = [];
  const signs: (-1 | 0 | 1)[] = [];
  const tails: string[] = [];
  tokens.forEach((token, index) => {
    if (token.k === 'W' || token.k === 'P') skeleton.push(lit(digest, token.v));
    else skeleton.push(token.k);
    if (token.k === '$') {
      values.push(token.currency && token.minor && currencyMinorUnits(token.currency) === token.exponent ? `${token.currency}:${token.minor}` : null);
      signs.push(token.sign);
    }
    // A masked card or account tail: x1234, *1234, •••• 1234. It keys the
    // account chain; its digits are never stored, only a digest.
    const previous = tokens[index - 1];
    if (token.k === 'M' || (token.k === '#' && token.digits.length >= 3 && token.digits.length <= 6 &&
      previous?.k === 'P' && /^[*•xX]$/u.test(previous.v))) tails.push((token as { digits: string }).digits);
  });
  if (!values.some((value) => value !== null)) return null;
  return { tokens, skeleton, values, signs, account: [...new Set(tails)].join(',') };
}

const isWord = (token: string): boolean => token.startsWith('w');
/** A payee may hold digits (A101, 7-ELEVEN, a phone number) but no money, date or time, and starts with a name. */
const isPayee = (token: string): boolean => isWord(token) || token === 'A' || token === '#';
const payeeRun = (run: readonly string[]): boolean => run.length > 0 && run.length <= MAX_GAP && run.every(isPayee) &&
  (isWord(run[0]) || run[0] === 'A') && run.some((t) => isWord(t) || t === 'A');

/** The payee gap of `tok` against a message skeleton: [start, end) or null when it does not fit. */
function fit(tok: readonly string[], skeleton: readonly string[]): [number, number] | null {
  const g = tok.indexOf('G');
  if (g < 0) return tok.length === skeleton.length && tok.every((t, i) => t === skeleton[i]) ? [0, 0] : null;
  const suffix = tok.length - g - 1;
  const end = skeleton.length - suffix;
  if (end - g < 1 || end - g > MAX_GAP) return null;
  for (let i = 0; i < g; i++) if (tok[i] !== skeleton[i]) return null;
  for (let i = 0; i < suffix; i++) if (tok[g + 1 + i] !== skeleton[end + i]) return null;
  return payeeRun(skeleton.slice(g, end)) ? [g, end] : null;
}

/** A shared payee gap between an un-gapped template and a new skeleton, or null. */
function generalise(tok: readonly string[], skeleton: readonly string[]): string[] | null {
  if (tok.includes('G')) return null;
  let prefix = 0;
  while (prefix < tok.length && prefix < skeleton.length && tok[prefix] === skeleton[prefix]) prefix++;
  let suffix = 0;
  while (suffix < tok.length - prefix && suffix < skeleton.length - prefix &&
    tok[tok.length - 1 - suffix] === skeleton[skeleton.length - 1 - suffix]) suffix++;
  const a = tok.slice(prefix, tok.length - suffix);
  const b = skeleton.slice(prefix, skeleton.length - suffix);
  if (!payeeRun(a) || !payeeRun(b)) return null;
  // Both ends keep at least one fixed word: a template is never all gap.
  const fixed = [...tok.slice(0, prefix), ...tok.slice(tok.length - suffix)];
  if (fixed.filter(isWord).length < 2) return null;
  return [...tok.slice(0, prefix), 'G', ...tok.slice(tok.length - suffix)];
}

/* ── observing ───────────────────────────────────────────────────────── */

const clone = (store: TemplateInductionStore): TemplateInductionStore => ({
  version: 1,
  clusters: store.clusters.map((c) => ({ ...c, tok: [...c.tok], ev: c.ev.map((e) => ({ ...e })), lab: c.lab.map((l) => ({ ...l })) })),
  chains: store.chains.map((c) => ({ ...c, last: c.last ? { ...c.last, v: [...c.last.v], hyp: c.last.hyp.map((h) => ({ ...h })),
    pd: c.last.pd.map((p) => ({ ...p })), px: c.last.px ? { ...c.last.px } : null } : null })),
  senders: store.senders.map((s) => ({ ...s, ...(s.ck ? { ck: s.ck.map((c) => ({ ...c })) } : {}) })),
  no: [...store.no],
});

const senderKey = (sender: string | null): string => {
  const normalized = typeof sender === 'string' && sender.trim() ? normalizeLearnedSender(sender.normalize('NFKC')) : null;
  return normalized ?? '<senderless>';
};

const bump = (value: number): number => Math.min(MAX_COUNT, value + 1);

function findCluster(store: TemplateInductionStore, snd: string, skeleton: readonly string[]): { cluster: InductionCluster; gap: [number, number] } | null {
  for (const cluster of store.clusters) {
    if (cluster.snd !== snd) continue;
    const gap = fit(cluster.tok, skeleton);
    if (gap) return { cluster, gap };
  }
  return null;
}

/** Which slot carries `label`'s amount, when exactly one does. */
const labelSlot = (values: readonly (string | null)[], label: NonNullable<InductionMessage['label']>): number => {
  const want = `${label.currency}:${label.amountMinor}`;
  const hits = values.flatMap((value, index) => (value === want ? [index] : []));
  return hits.length === 1 ? hits[0] : -1;
};

const money = (value: string | null): { code: string; minor: bigint } | null => {
  if (!value) return null;
  const [code, minor] = value.split(':');
  return { code, minor: BigInt(minor) };
};

/**
 * Every (amount i, sign, balance j, previous balance k) with
 * V[j] = P[k] + sign × V[i] in one currency. A debit is symmetric (a + b = P
 * reads the same with a and b swapped), so a hypothesis is only confirmed
 * when the NEXT message closes its own chain on balance j.
 */
function closures(previous: readonly (string | null)[], values: readonly (string | null)[]): Hypothesis[] {
  const now = values.map(money);
  const before = previous.map(money);
  const out: Hypothesis[] = [];
  for (let i = 0; i < now.length; i++) {
    const a = now[i];
    if (!a || a.minor <= BigInt(0)) continue;
    for (let j = 0; j < now.length; j++) {
      const b = now[j];
      if (j === i || !b || b.code !== a.code) continue;
      for (let k = 0; k < before.length; k++) {
        const p = before[k];
        if (!p || p.code !== a.code) continue;
        if (b.minor === p.minor - a.minor) out.push({ i, g: -1, j, k });
        if (b.minor === p.minor + a.minor) out.push({ i, g: 1, j, k });
      }
    }
  }
  return out;
}

const establishedBalances = (cluster: InductionCluster | undefined): Set<number> =>
  new Set((cluster?.ev ?? []).filter((e) => e.neg + e.pos > 0 && e.b >= 0).map((e) => e.b));

function evict<T extends { at: number }>(rows: T[], max: number, keep: (row: T) => boolean = () => false): T[] {
  if (rows.length <= max) return rows;
  return [...rows].sort((a, b) => Number(keep(b)) - Number(keep(a)) || b.at - a.at).slice(0, max);
}

const sideOf = (direction: 'debit' | 'credit' | null | undefined): -1 | 0 | 1 => (direction === 'debit' ? -1 : direction === 'credit' ? 1 : 0);
const slotsOf = (values: readonly (string | null)[], currency: string, minor: string | null | undefined): number[] => {
  if (!minor || !/^[1-9]\d{0,15}$/u.test(minor)) return [];
  const want = `${currency}:${minor}`;
  return values.flatMap((value, index) => (value === want ? [index] : []));
};

/**
 * The settlement this message proves against its account's head (see
 * InductionSettlement). Pure: `previous` is the head before this message.
 */
function settle(previous: ChainHead, pol: InductionChain['pol'], parsed: Parsed, message: InductionMessage,
  cluster: InductionCluster | undefined, prior: InductionCluster | undefined): { settlement: InductionSettlement | null; pending: PendingSettlement[]; bs: number;
  /** The sign the arithmetic gave and the side the parser read, when both are single: for the account's polarity counters. */
  vote: { g: -1 | 1; hint: -1 | 1 } | null;
  /** The previous balance and the amount of a single closure (ChainHead.px). */
  from?: { b: string; a: string } | null } {
  const reading = message.reading ?? null;
  const currency = reading?.currency ?? null;
  const all = parsed.values.map((_, index) => index);
  const amountSlots = currency && reading?.amountMinor ? slotsOf(parsed.values, currency, reading.amountMinor) : all;
  const readBalance = currency && reading?.balanceMinor ? slotsOf(parsed.values, currency, reading.balanceMinor) : [];
  const established = [...establishedBalances(cluster)];
  const balanceSlots = readBalance.length === 1 ? readBalance : established.length === 1 ? established : all;
  const bs = readBalance.length === 1 ? readBalance[0] : established.length === 1 ? established[0] : -1;
  const none = { settlement: null, pending: [], bs, vote: null };
  if (pol === 2 || !reading || !currency || amountSlots.length !== 1 && reading.amountMinor) return none;
  // The previous balance: the figure the head printed as its balance, its
  // template's proven balance, or (unknown) any of its figures.
  // Never any figure of it: its amount could close by coincidence, and the
  // side would come out swapped.
  // In the same layout the balance sits in the same place: slot for slot.
  const priorEstablished = [...establishedBalances(prior)];
  const priorSlots = new Set(previous.bs >= 0 ? [previous.bs] : priorEstablished);
  const sameLayout = !priorSlots.size && !!cluster && previous.cl === cluster.id;
  if (!priorSlots.size && !sameLayout) return none;
  // The side the parser's words read, or an explicit sign printed on the amount ("-1.234,00").
  const hintOf = (slot: number): -1 | 0 | 1 => sideOf(reading.direction) || parsed.signs[slot] || 0;
  const anchor = pol === 1 || pol === -1 ? pol : 0;
  const found = closures(previous.v, parsed.values)
    .filter((h) => amountSlots.includes(h.i) && balanceSlots.includes(h.j) && (sameLayout ? h.k === h.j : priorSlots.has(h.k)) &&
      parsed.values[h.i]?.startsWith(`${currency}:`));
  const signs = new Set(found.map((h) => h.g));
  const hints = new Set(found.map((h) => hintOf(h.i)));
  const vote = signs.size === 1 && hints.size === 1 && [...hints][0] !== 0
    ? { g: [...signs][0], hint: [...hints][0] as -1 | 1 } : null;
  const options = new Map<string, PendingSettlement>();
  for (const h of found) {
    // Side = sign × polarity. Without a known polarity only the bank-account
    // reading is taken, and only when the words say the same side.
    const hint = hintOf(h.i);
    const d = anchor ? (h.g * anchor) as -1 | 1 : hint === h.g ? h.g : 0;
    if (!d || (hint && hint !== d)) continue;
    options.set(`${h.i}:${h.g}:${h.j}`, { i: h.i, g: h.g, j: h.j, d });
  }
  const list = [...options.values()];
  // Nothing closed, and the balance this message prints is the authentic
  // last balance: whatever its words say, the money did not move.
  if (!found.length && readBalance.length === 1 && previous.bs >= 0 && (previous.ok === 1 || previous.cn === 1) &&
    previous.v[previous.bs] === parsed.values[readBalance[0]] && reading.amountMinor) {
    return { settlement: { state: 'unmoved', amountMinor: reading.amountMinor, candidates: [], currency,
      direction: reading.direction ?? 'debit', waiting: null }, pending: [], bs, vote: null };
  }
  if (!list.length || list.length > 2 || new Set(list.map((p) => p.d)).size !== 1) return { ...none, vote };
  const direction = list[0].d < 0 ? 'debit' : 'credit';
  if (list.length === 2) {
    const candidates = list.map((p) => parsed.values[p.i]!.split(':')[1]);
    return { settlement: { state: 'pending', amountMinor: null, candidates, currency, direction, waiting: 'balance-slot' }, pending: list, bs: -1, vote };
  }
  const [only] = list;
  const amountMinor = parsed.values[only.i]!.split(':')[1];
  const k = found.find((h) => h.i === only.i && h.j === only.j && h.g === only.g)?.k ?? -1;
  const from = k >= 0 && previous.v[k] ? { b: previous.v[k]!, a: parsed.values[only.i]! } : null;
  // A forged credit is the scam; a forged debit takes nothing. A credit's
  // previous balance must be authentic (or this source unforgeable), and a
  // record with no sender proves a credit only through the next message.
  // A debit needs a previous balance that was itself continuous or authentic.
  const strong = message.strong === true;
  const senderless = typeof message.sender !== 'string' || !message.sender.trim();
  const anchored = only.d > 0 ? !senderless && (previous.ok === 1 || strong) : previous.ok === 1 || previous.cn === 1 || strong;
  if (!anchored) {
    return { settlement: { state: 'pending', amountMinor, candidates: [amountMinor], currency, direction, waiting: 'unanchored' }, pending: list, bs: only.j, vote, from };
  }
  return { settlement: { state: 'proven', amountMinor, candidates: [amountMinor], currency, direction, waiting: null }, pending: [], bs: only.j, vote, from };
}

/**
 * Add first, check after: remember an entry added as "Checking"; a decline of
 * the same money from the same sender within a day contradicts it, and a
 * later proof of it closes it. Mutates the sender's open checks.
 */
function settleChecks(sender: InductionSender, message: InductionMessage, at: number, resolved: InductionResolved | null,
  byBalance: InductionResolved | null, record: boolean): InductionResolved | null {
  let contradicted: InductionResolved | null = byBalance;
  let open = (sender.ck ?? []).filter((c) => at - c.at <= 2 * CHECK_WINDOW_MS);
  if (contradicted) open = open.filter((c) => c.at !== contradicted!.at);
  if (resolved) open = open.filter((c) => !(c.at === resolved.at && c.m === `${resolved.currency}:${resolved.amountMinor}`));
  const declined = message.declines;
  if (!contradicted && declined && /^[1-9]\d{0,15}$/u.test(declined.amountMinor)) {
    const m = `${declined.currency}:${declined.amountMinor}`;
    const hits = open.filter((c) => c.m === m && c.at < at && at - c.at <= DECLINE_WINDOW_MS);
    if (hits.length) {
      const hit = hits[hits.length - 1];
      contradicted = { at: hit.at, amountMinor: declined.amountMinor, currency: declined.currency, direction: 'debit' };
      open = open.filter((c) => c !== hit);
    }
  }
  if (record && message.checking === true) {
    const money = message.reading?.amountMinor && message.reading.currency ? `${message.reading.currency}:${message.reading.amountMinor}` : null;
    if (money) open = [...open, { at, m: money }].slice(-MAX_OPEN_CHECKS);
  }
  if (open.length) sender.ck = open; else delete sender.ck;
  return contradicted;
}

/** Mutates `next`. See observeInductionMessages. */
function observeInto(next: TemplateInductionStore, message: InductionMessage, digest: InductionDigest,
  currency: string | null, senderless: string): InductionObservation {
  if (typeof message?.source !== 'string' || !Number.isFinite(message.observedAt) || message.observedAt < 0) {
    return { clusterId: null, link: { kind: 'none' } };
  }
  const parsed = parse(message.source, currency, digest);
  if (!parsed) return { clusterId: null, link: { kind: 'none' } };
  const at = message.observedAt;
  const snd = digest('sender', senderKey(message.sender)).slice(0, 24);
  let sender = next.senders.find((row) => row.id === snd);
  const fresh = !sender || at > sender.seen;
  let hit = findCluster(next, snd, parsed.skeleton);
  if (!hit) {
    // Learn the payee gap from an un-gapped template of the same sender.
    let best: { cluster: InductionCluster; tok: string[] } | null = null;
    for (const cluster of next.clusters) {
      if (cluster.snd !== snd || cluster.slots !== parsed.values.length) continue;
      const tok = generalise(cluster.tok, parsed.skeleton);
      if (tok && (!best || tok.length > best.tok.length)) best = { cluster, tok };
    }
    if (best && !next.clusters.some((c) => c !== best!.cluster && c.snd === snd && fit(c.tok, parsed.skeleton))) {
      best.cluster.tok = best.tok;
      hit = { cluster: best.cluster, gap: fit(best.tok, parsed.skeleton)! };
    }
  }
  if (!hit) {
    const id = digest('cluster', `${snd}\u0001${parsed.skeleton.join('.')}`).slice(0, 24);
    if (next.clusters.some((c) => c.id === id)) return { clusterId: null, link: { kind: 'none' } };
    const cluster: InductionCluster = { id, snd, tok: parsed.skeleton, slots: parsed.values.length, ev: [], lab: [],
      flat: 0, blocked: false, fmt: null, tf: null, at };
    next.clusters.push(cluster);
    hit = { cluster, gap: [0, 0] };
  }
  const cluster = hit.cluster;
  if (!fresh) return { clusterId: cluster.id, link: { kind: 'none' } };
  cluster.at = Math.max(cluster.at, at);
  const slotLabel = (slot: number): SlotLabel => {
    let row = cluster.lab.find((l) => l.s === slot);
    if (!row) { row = { s: slot, d: 0, c: 0, sd: 0, sc: 0 }; cluster.lab.push(row); }
    return row;
  };
  let labelled = -1;
  if (message.label && /^[1-9]\d{0,15}$/u.test(message.label.amountMinor)) {
    labelled = labelSlot(parsed.values, message.label);
    if (labelled >= 0) {
      const row = slotLabel(labelled);
      if (message.label.direction === 'debit') row.d = bump(row.d); else row.c = bump(row.c);
    }
  }
  parsed.signs.forEach((sign, slot) => {
    if (!sign || parsed.values[slot] === null) return;
    const row = slotLabel(slot);
    if (sign < 0) row.sd = bump(row.sd); else row.sc = bump(row.sc);
  });
  // Senderless (iPhone History) chains need a masked tail: without one,
  // every bank's messages would be one account. A senderless record with no
  // tail (a wallet: "New M-PESA balance is ...") keeps a settlement-only chain
  // per currency: it never adds template evidence (proofs, flats, roles), and
  // since only exact arithmetic links two of its messages, another bank's
  // message in between merely breaks the chain.
  let result: InductionLink = { kind: 'none' };
  let settled: ReturnType<typeof settle> | null = null;
  let resolved: InductionResolved | null = null;
  let contradictedByBalance: InductionResolved | null = null;
  const currencies = new Set(parsed.values.flatMap((value) => (value ? [value.split(':')[0]] : [])));
  const wallet = snd === senderless && !parsed.account && currencies.size === 1 ? [...currencies][0] : null;
  if (snd !== senderless || parsed.account || wallet) {
    const ch = digest('chain', wallet ? `${snd}\u0001wallet:${wallet}` : `${snd}\u0001${parsed.account}`).slice(0, 24);
    let chain = next.chains.find((row) => row.id === ch);
    if (!chain) { chain = { id: ch, snd, last: null, at, pol: 0, ha: 0, hd: 0 }; next.chains.push(chain); }
    const previous = chain.last;
    let hypotheses: Hypothesis[] = [];
    if (previous && previous.at < at) {
      const duplicate = previous.cl === cluster.id && previous.v.length === parsed.values.length &&
        previous.v.every((value, index) => value === parsed.values[index]);
      // The same figures in the same layout: a re-delivery, or a decline of
      // the very message before it ("... odrzucona" fits the payee gap).
      if (duplicate) {
        const contradicted = sender ? settleChecks(sender, message, at, null, null, false) : null;
        return { clusterId: cluster.id, link: { kind: 'none' }, ...(contradicted ? { contradicted } : {}) };
      }
      const found = closures(previous.v, parsed.values);
      // The head's own settlement was waiting for this: a message that closes
      // on the head's balance proves that balance was real, so the head moved.
      const confirming = previous.pd.filter((p) => found.some((f) => f.k === p.j));
      let head: ChainHead = previous;
      // Nothing closes against the head's balance, but this message continues
      // from the balance the head moved FROM: the head's movement never
      // happened (a forged or declined alert the chain once believed).
      // A second message about the head's own movement repeats its figures
      // (the same amount, the same balance after): never a contradiction.
      // This message is never proven from it either.
      const repeats = parsed.values.some((value) => !!value && previous.v.includes(value));
      if (!found.length && previous.px && !repeats && closures([previous.px.b], parsed.values).length) {
        const [code, minor] = previous.px.a.split(':');
        contradictedByBalance = { at: previous.at, amountMinor: minor, currency: code, direction: 'debit' };
      }
      if (confirming.length === 1) {
        const p = confirming[0];
        const value = previous.v[p.i];
        if (value) {
          const [code, minor] = value.split(':');
          resolved = { at: previous.at, amountMinor: minor, currency: code, direction: p.d < 0 ? 'debit' : 'credit' };
          head = { ...previous, bs: p.j, ok: 1, cn: 1 };
        }
      }
      settled = settle(head, polarityOf(chain), parsed, message, cluster, next.clusters.find((c) => c.id === previous.cl));
      if (settled.vote) {
        if (settled.vote.hint === settled.vote.g) chain.ha = bump(chain.ha); else chain.hd = bump(chain.hd);
      }
      // A rule or the person booked this message, and it closed: that fixes
      // the account's polarity (sign × side). Never from a proof's own side.
      const side = message.label ? sideOf(message.label.direction) : 0;
      if (side && labelled >= 0 && chain.pol !== 2) {
        const signs = new Set(found.filter((f) => f.i === labelled).map((f) => f.g));
        if (signs.size === 1) {
          const polarity = ([...signs][0] * side) as -1 | 1;
          chain.pol = chain.pol === 0 || chain.pol === polarity ? polarity : 2;
        }
      }
      // Confirm the previous message's pending roles: this one closed its
      // chain on that message's balance slot, so that slot is a balance.
      const confirmed = wallet ? [] : previous.hyp.filter((h) => found.some((f) => f.k === h.j));
      const roles = new Set(confirmed.map((h) => `${h.i}:${h.g}`));
      let base: number | null = null;
      if (roles.size === 1) {
        const h = confirmed[0];
        const owner = next.clusters.find((c) => c.id === previous.cl);
        if (owner && !owner.blocked) {
          let row = owner.ev.find((e) => e.ch === ch && e.s === h.i && e.b === h.j);
          if (!row) {
            row = { ch, s: h.i, b: h.j, neg: 0, pos: 0 };
            owner.ev.push(row);
            if (owner.ev.length > MAX_EVIDENCE) owner.ev.splice(0, owner.ev.length - MAX_EVIDENCE);
          }
          if (h.g < 0) row.neg = bump(row.neg); else row.pos = bump(row.pos);
        }
        base = new Set(confirmed.map((c) => c.j)).size === 1 ? h.j : null;
      }
      const based = base === null ? found : found.filter((f) => f.k === base);
      hypotheses = wallet ? [] : labelled >= 0 ? based.filter((f) => f.i === labelled) : based;
      const distinct = new Set(hypotheses.map((h) => `${h.i}:${h.g}:${h.j}`));
      if (wallet) result = { kind: 'none' };
      else if (hypotheses.length) {
        const candidates = [...new Set(hypotheses.map((h) => `${h.i}:${h.g}:${h.j}:${h.k}`))].map((key) => {
          const [slot, sign, balance, prior] = key.split(':').map(Number);
          return { slot, sign: sign as -1 | 1, balance, prior };
        });
        result = { kind: 'closes', chain: ch, previous: previous.cl, candidates };
      } else {
        // The balance this template prints did not move from the balance the
        // previous message printed, although it names an amount: a decline,
        // a hold notice or a summary. Known balance slots only, so a constant
        // credit limit is not mistaken for one.
        const own = establishedBalances(cluster);
        const theirs = base !== null ? new Set([base]) : establishedBalances(next.clusters.find((c) => c.id === previous.cl));
        const flat = [...own].some((j) => [...theirs].some((k) => !!parsed.values[j] && parsed.values[j] === previous.v[k]));
        if (flat) { cluster.flat = bump(cluster.flat); result = { kind: 'flat' }; } else result = { kind: 'gap' };
      }
      hypotheses = distinct.size <= 4 ? hypotheses : [];
    }
    if (!previous || previous.at < at) {
      const unique = new Map(hypotheses.map((h) => [`${h.i}:${h.g}:${h.j}`, { i: h.i, g: h.g, j: h.j, k: -1 }]));
      const own = settled ?? settle({ at: -1, cl: cluster.id, v: [], hyp: [], bs: -1, ok: 0, cn: 0, pd: [] }, polarityOf(chain), parsed, message, cluster, undefined);
      const booked = labelled >= 0 && !!message.label;
      // A booked message of two figures: the one that is not the amount is its balance.
      const figures = parsed.values.flatMap((value, index) => (value ? [index] : []));
      const bookedBalance = booked && figures.length === 2 ? figures.find((index) => index !== labelled) ?? -1 : -1;
      chain.last = { at, cl: cluster.id, v: [...parsed.values], hyp: [...unique.values()],
        bs: own.bs >= 0 ? own.bs : bookedBalance,
        ok: booked || message.strong === true || own.settlement?.state === 'proven' ? 1 : 0,
        cn: booked || own.settlement ? 1 : 0,
        pd: message.settleable === false ? [] : own.pending.slice(0, 2),
        px: own.from ?? null };
    }
    chain.at = Math.max(chain.at, at);
  }
  if (!sender) { sender = { id: snd, seen: at }; next.senders.push(sender); }
  sender.seen = Math.max(sender.seen, at);
  const contradicted = settleChecks(sender, message, at, resolved, contradictedByBalance, true);
  return { clusterId: cluster.id, link: result, settlement: settled?.settlement ?? null, resolved, contradicted };
}

/**
 * Add messages to the store in time order. A message at or before its
 * sender's last observed time only finds its template, so a re-scan never
 * counts twice. Returns the new store and, per input message (input order),
 * its template id and how it linked to its account's previous message.
 */
export function observeInductionMessages(
  store: TemplateInductionStore,
  messages: readonly InductionMessage[],
  digest: InductionDigest,
  options: { currency?: string | null } = {},
): { store: TemplateInductionStore; results: InductionObservation[] } {
  const results: InductionObservation[] = messages.map(() => ({ clusterId: null, link: { kind: 'none' } }));
  try {
    const next = clone(normalizeTemplateInductionStore(store));
    const senderless = digest('sender', '<senderless>').slice(0, 24);
    const order = messages.map((_, index) => index)
      .sort((a, b) => (messages[a]?.observedAt ?? 0) - (messages[b]?.observedAt ?? 0) || a - b);
    for (const index of order) {
      try { results[index] = observeInto(next, messages[index], digest, options.currency ?? null, senderless); }
      catch { results[index] = { clusterId: null, link: { kind: 'none' } }; }
    }
    next.clusters = evict(next.clusters, MAX_CLUSTERS, (c) => !!c.fmt || c.blocked);
    next.chains = evict(next.chains, MAX_CHAINS);
    next.senders = evict(next.senders.map((s) => ({ ...s, at: s.seen })), MAX_SENDERS)
      .map(({ id, seen, ck }) => ({ id, seen, ...(ck?.length ? { ck } : {}) }));
    return { store: next, results };
  } catch {
    return { store, results };
  }
}

/* ── solving ─────────────────────────────────────────────────────────── */

/**
 * Every template's verdict. Direction is solved over the graph of templates
 * and accounts: each proof says direction(template) = sign × polarity(account).
 */
export function solveTemplateInduction(store: TemplateInductionStore, required = INDUCTION_PROOFS_REQUIRED): Map<string, InductionVerdict> {
  const out = new Map<string, InductionVerdict>();
  const safe = normalizeTemplateInductionStore(store);
  // One amount slot per template, from chain proofs and rule/person labels.
  const slotOf = new Map<string, number | 'ambiguous' | null>();
  const mixed = new Set<string>();
  for (const cluster of safe.clusters) {
    const slots = new Set([...cluster.ev.filter((e) => e.neg + e.pos > 0).map((e) => e.s),
      ...cluster.lab.filter((l) => l.d + l.c > 0).map((l) => l.s)]);
    slotOf.set(cluster.id, slots.size === 0 ? null : slots.size === 1 ? [...slots][0] : 'ambiguous');
    if (cluster.ev.some((e) => e.neg > 0 && e.pos > 0) || cluster.lab.some((l) => l.d > 0 && l.c > 0)) mixed.add(cluster.id);
  }
  // Graph: 'c:' template nodes (value = direction, −1 debit / +1 credit),
  // 'h:' account nodes (value = polarity, +1 asset / −1 liability).
  const edges = new Map<string, { to: string; sign: number }[]>();
  const edge = (a: string, b: string, sign: number) => {
    (edges.get(a) ?? edges.set(a, []).get(a)!).push({ to: b, sign });
    (edges.get(b) ?? edges.set(b, []).get(b)!).push({ to: a, sign });
  };
  const anchors = new Map<string, number>();
  const weight = new Map<string, number>();
  for (const cluster of safe.clusters) {
    const slot = slotOf.get(cluster.id);
    if (typeof slot !== 'number' || mixed.has(cluster.id) || cluster.blocked) continue;
    for (const e of cluster.ev) {
      if (e.s !== slot || e.neg + e.pos === 0) continue;
      edge(`c:${cluster.id}`, `h:${e.ch}`, e.neg > 0 ? -1 : 1);
      weight.set(cluster.id, (weight.get(cluster.id) ?? 0) + e.neg + e.pos);
    }
    const label = cluster.lab.find((l) => l.s === slot);
    // A rule or the person names the direction; an explicit sign on the
    // amount does too. Both ways at once is a contradiction.
    if (label) {
      const debit = label.d + label.sd > 0;
      const credit = label.c + label.sc > 0;
      if (debit && credit) mixed.add(cluster.id);
      else if (debit || credit) anchors.set(`c:${cluster.id}`, debit ? -1 : 1);
    }
  }
  const value = new Map<string, number>();
  const component = new Map<string, number>();
  const conflicted = new Set<number>();
  const anchored = new Set<number>();
  let next = 0;
  const nodes = [...new Set([...edges.keys(), ...anchors.keys()])].sort((a, b) => Number(anchors.has(b)) - Number(anchors.has(a)));
  for (const start of nodes) {
    if (component.has(start)) continue;
    const id = next++;
    const queue: string[] = [start];
    component.set(start, id);
    value.set(start, anchors.get(start) ?? -1);
    if (anchors.has(start)) anchored.add(id);
    while (queue.length) {
      const node = queue.shift()!;
      const own = value.get(node)!;
      for (const { to, sign } of edges.get(node) ?? []) {
        const want = own * sign;
        if (!component.has(to)) {
          component.set(to, id);
          value.set(to, want);
          queue.push(to);
        } else if (value.get(to) !== want) conflicted.add(id);
      }
      const anchor = anchors.get(node);
      if (anchor !== undefined) { anchored.add(id); if (anchor !== own) conflicted.add(id); }
    }
  }
  // An unanchored component's direction is a guess: most movements are
  // money out (purchases on a bank account and on a card alike).
  const flip = new Map<number, number>();
  for (let id = 0; id < next; id++) {
    if (anchored.has(id)) continue;
    let debits = 0; let credits = 0;
    for (const [node, comp] of component) {
      if (comp !== id || !node.startsWith('c:')) continue;
      const w = weight.get(node.slice(2)) ?? 0;
      if (value.get(node)! < 0) debits += w; else credits += w;
    }
    flip.set(id, credits > debits ? -1 : 1);
  }
  for (const cluster of safe.clusters) {
    const slot = slotOf.get(cluster.id);
    const label = typeof slot === 'number' ? cluster.lab.find((l) => l.s === slot) : undefined;
    const chainProofs = typeof slot === 'number' ? cluster.ev.filter((e) => e.s === slot).reduce((sum, e) => sum + e.neg + e.pos, 0) : 0;
    const proofs = chainProofs + (label ? label.d + label.c : 0);
    const node = `c:${cluster.id}`;
    const comp = component.get(node);
    const verdict = (state: InductionState, direction: 'debit' | 'credit' | null = null, guessed = false): InductionVerdict =>
      ({ state, slot: typeof slot === 'number' ? slot : null, direction, guessed, proofs });
    if (cluster.blocked) { out.set(cluster.id, verdict('blocked')); continue; }
    if (slot === 'ambiguous' || mixed.has(cluster.id) || (comp !== undefined && conflicted.has(comp))) { out.set(cluster.id, verdict('conflict')); continue; }
    if (cluster.flat > 0) { out.set(cluster.id, verdict('non-posting')); continue; }
    if (slot === null || slot === undefined || proofs === 0 || comp === undefined) { out.set(cluster.id, verdict('none')); continue; }
    const isAnchored = anchored.has(comp);
    const raw = value.get(node)! * (isAnchored ? 1 : flip.get(comp)!);
    const direction = raw < 0 ? 'debit' : 'credit';
    // Only balance proofs make a template trusted: rule or person labels
    // anchor its direction but never stand in for the arithmetic.
    out.set(cluster.id, verdict(isAnchored && chainProofs >= required ? 'trusted' : 'prefill', direction, !isAnchored));
  }
  return out;
}

/**
 * For the shared format library (format-library.ts): a message's tokens and
 * skeleton under any digest (the library passes a public one), the payee-gap
 * fit of a skeleton against a template, and the gap of a message's own
 * template in this store. Pure reads; nothing here changes the store.
 */
export function inductionSkeleton(source: string, currency: string | null, digest: InductionDigest):
  { tokens: InductionToken[]; skeleton: string[]; values: (string | null)[]; signs: (-1 | 0 | 1)[] } | null {
  try {
    const parsed = parse(source, currency, digest);
    return parsed ? { tokens: parsed.tokens, skeleton: parsed.skeleton, values: parsed.values, signs: parsed.signs } : null;
  } catch { return null; }
}
export const fitInductionTemplate = (tok: readonly string[], skeleton: readonly string[]): [number, number] | null => fit(tok, skeleton);
export function inductionTemplateGap(store: TemplateInductionStore, message: Pick<InductionMessage, 'source' | 'sender'>,
  digest: InductionDigest, options: { currency?: string | null } = {}): { clusterId: string; gap: [number, number] } | null {
  try {
    const parsed = parse(message.source, options.currency ?? null, digest);
    if (!parsed) return null;
    const hit = findCluster(normalizeTemplateInductionStore(store), digest('sender', senderKey(message.sender)).slice(0, 24), parsed.skeleton);
    return hit ? { clusterId: hit.cluster.id, gap: hit.gap } : null;
  } catch { return null; }
}

/** The template and its reading for one message, without changing the store. */
export function readInductionMessage(
  store: TemplateInductionStore,
  verdicts: Map<string, InductionVerdict>,
  message: Pick<InductionMessage, 'source' | 'sender'>,
  digest: InductionDigest,
  options: { currency?: string | null } = {},
): InductionReading | null {
  try {
    const parsed = parse(message.source, options.currency ?? null, digest);
    if (!parsed) return null;
    const snd = digest('sender', senderKey(message.sender)).slice(0, 24);
    const hit = findCluster(normalizeTemplateInductionStore(store), snd, parsed.skeleton);
    if (!hit) return null;
    const verdict = verdicts.get(hit.cluster.id);
    if (!verdict) return null;
    const value = verdict.slot === null ? null : parsed.values[verdict.slot] ?? null;
    const [currency, minor] = value ? value.split(':') : [null, null];
    const [g, end] = hit.gap;
    const merchant = end > g ? message.source.slice(parsed.tokens[g].start, parsed.tokens[end - 1].end) : null;
    return { clusterId: hit.cluster.id, verdict, amountMinor: minor, currency,
      exponent: currency ? currencyMinorUnits(currency) : null, merchant: merchant?.trim() || null };
  } catch { return null; }
}

/**
 * The person confirmed (or a rule booked) this message after it was first
 * observed: label its template with that reading. A reading that disagrees
 * with the balance proofs is a contradiction the solver will see.
 */
export function labelInductionMessage(
  store: TemplateInductionStore,
  message: InductionMessage,
  digest: InductionDigest,
  options: { currency?: string | null } = {},
): TemplateInductionStore {
  try {
    const label = message.label;
    if (!label || !/^[1-9]\d{0,15}$/u.test(label.amountMinor) || (label.direction !== 'debit' && label.direction !== 'credit')) return store;
    const parsed = parse(message.source, options.currency ?? null, digest);
    if (!parsed) return store;
    const next = clone(normalizeTemplateInductionStore(store));
    const snd = digest('sender', senderKey(message.sender)).slice(0, 24);
    const hit = findCluster(next, snd, parsed.skeleton);
    const slot = labelSlot(parsed.values, label);
    if (!hit || slot < 0) return store;
    let row = hit.cluster.lab.find((l) => l.s === slot);
    if (!row) { row = { s: slot, d: 0, c: 0, sd: 0, sc: 0 }; hit.cluster.lab.push(row); }
    if (label.direction === 'debit') row.d = bump(row.d); else row.c = bump(row.c);
    return next;
  } catch { return store; }
}

/**
 * The person said this message is not a transaction: its template never
 * auto-adds, and its balance proofs no longer bring it to Review.
 */
export function rejectInductionMessage(
  store: TemplateInductionStore,
  message: Pick<InductionMessage, 'source' | 'sender'>,
  digest: InductionDigest,
  options: { currency?: string | null } = {},
): TemplateInductionStore {
  try {
    const parsed = parse(message.source, options.currency ?? null, digest);
    if (!parsed) return store;
    const safe = normalizeTemplateInductionStore(store);
    const snd = digest('sender', senderKey(message.sender)).slice(0, 24);
    const hit = findCluster(safe, snd, parsed.skeleton);
    if (!hit || hit.cluster.blocked) return store;
    return { ...safe, clusters: safe.clusters.map((c) => (c.id === hit.cluster.id ? { ...c, blocked: true } : c)) };
  } catch { return store; }
}

/** Link an induced private format to its template, or forget the link. */
export function linkInducedFormat(store: TemplateInductionStore, clusterId: string, formatId: string | null): TemplateInductionStore {
  const safe = normalizeTemplateInductionStore(store);
  if (!safe.clusters.some((c) => c.id === clusterId)) return safe;
  return { ...safe, clusters: safe.clusters.map((c) => (c.id === clusterId ? { ...c, fmt: formatId } : c)) };
}

/**
 * An undo, a deletion or a correction of a row a learned format added (taught
 * or induced), the person forgetting a format, or a contradiction found later:
 * every template linked to those formats is blocked for good, and the ids
 * are remembered so the same layout is never induced again.
 */
export function blockInducedTemplates(store: TemplateInductionStore, formatIds: ReadonlySet<string>): TemplateInductionStore {
  const safe = normalizeTemplateInductionStore(store);
  const ids = [...formatIds].filter((id) => FORMAT_ID.test(id));
  if (!ids.length) return store;
  const hit = (c: InductionCluster) => (!!c.fmt && formatIds.has(c.fmt)) || (!!c.tf && formatIds.has(c.tf));
  return { ...safe, clusters: safe.clusters.map((c) => (hit(c) ? { ...c, blocked: true, fmt: null } : c)),
    no: [...new Set([...safe.no, ...ids])].slice(-MAX_FORGOTTEN) };
}

/** The person taught a format from this message: remember it on the message's template. */
export function linkTaughtFormat(store: TemplateInductionStore, message: Pick<InductionMessage, 'source' | 'sender'>,
  formatId: string, digest: InductionDigest, options: { currency?: string | null } = {}): TemplateInductionStore {
  try {
    if (!FORMAT_ID.test(formatId)) return store;
    const parsed = parse(message.source, options.currency ?? null, digest);
    if (!parsed) return store;
    const safe = normalizeTemplateInductionStore(store);
    const hit = findCluster(safe, digest('sender', senderKey(message.sender)).slice(0, 24), parsed.skeleton);
    if (!hit || hit.cluster.tf === formatId) return store;
    return { ...safe, clusters: safe.clusters.map((c) => (c.id === hit.cluster.id ? { ...c, tf: formatId } : c)) };
  } catch { return store; }
}

/* ── validation ──────────────────────────────────────────────────────── */

const plain = (value: unknown): value is Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};
const count = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= MAX_COUNT;
const epoch = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_EPOCH;
const has = (row: Record<string, unknown>, keys: readonly string[]): boolean =>
  Object.keys(row).length === keys.length && keys.every((key) => Object.hasOwn(row, key));
const MONEY_VALUE = /^[A-Z]{3}:[1-9]\d{0,15}$/u;
const FORMAT_ID = /^pf_[a-f0-9]{64}$/u;

function readCluster(value: unknown): InductionCluster | null {
  if (!plain(value) || !has(value, ['id', 'snd', 'tok', 'slots', 'ev', 'lab', 'flat', 'blocked', 'fmt', 'tf', 'at'])) return null;
  const { id, snd, tok, slots, ev, lab, flat, blocked, fmt, tf, at } = value;
  if (typeof id !== 'string' || !DIGEST.test(id) || typeof snd !== 'string' || !DIGEST.test(snd)) return null;
  if (!Array.isArray(tok) || tok.length < 2 || tok.length > MAX_TEMPLATE_TOKENS + 1 || !tok.every((t) => typeof t === 'string' && SLOT_TOKEN.test(t))) return null;
  if (tok.filter((t) => t === 'G').length > 1 || !count(slots) || slots < 1 || slots !== tok.filter((t) => t === '$').length) return null;
  if (!Array.isArray(ev) || ev.length > MAX_EVIDENCE || !Array.isArray(lab) || lab.length > slots) return null;
  const evidence: ChainEvidence[] = [];
  for (const row of ev) {
    if (!plain(row) || !has(row, ['ch', 's', 'b', 'neg', 'pos']) || typeof row.ch !== 'string' || !DIGEST.test(row.ch)) return null;
    if (!count(row.s) || row.s >= slots || !Number.isSafeInteger(row.b) || (row.b as number) < -1 || (row.b as number) >= slots || !count(row.neg) || !count(row.pos)) return null;
    evidence.push({ ch: row.ch, s: row.s, b: row.b as number, neg: row.neg, pos: row.pos });
  }
  const labels: SlotLabel[] = [];
  for (const row of lab) {
    if (!plain(row) || !has(row, ['s', 'd', 'c', 'sd', 'sc']) || !count(row.s) || row.s >= slots || labels.some((l) => l.s === row.s)) return null;
    if (![row.d, row.c, row.sd, row.sc].every(count)) return null;
    labels.push({ s: row.s, d: row.d as number, c: row.c as number, sd: row.sd as number, sc: row.sc as number });
  }
  if (!count(flat) || typeof blocked !== 'boolean' || (fmt !== null && (typeof fmt !== 'string' || !FORMAT_ID.test(fmt))) || !epoch(at)) return null;
  if (tf !== null && (typeof tf !== 'string' || !FORMAT_ID.test(tf))) return null;
  return { id, snd, tok: [...tok] as string[], slots, ev: evidence, lab: labels, flat, blocked, fmt: fmt as string | null, tf: tf as string | null, at };
}

function readChain(value: unknown): InductionChain | null {
  // Stores written before settlement proofs have no polarity or head proof fields.
  if (!plain(value) || !(has(value, ['id', 'snd', 'last', 'at']) || has(value, ['id', 'snd', 'last', 'at', 'pol', 'ha', 'hd']))) return null;
  const { id, snd, last, at } = value;
  const pol = value.pol ?? 0;
  const ha = value.ha ?? 0;
  const hd = value.hd ?? 0;
  if (typeof id !== 'string' || !DIGEST.test(id) || typeof snd !== 'string' || !DIGEST.test(snd) || !epoch(at)) return null;
  if ((pol !== -1 && pol !== 0 && pol !== 1 && pol !== 2) || !count(ha) || !count(hd)) return null;
  if (last === null) return { id, snd, last: null, at, pol, ha, hd };
  const legacy = plain(last) && has(last, ['at', 'cl', 'v', 'hyp']);
  if (!plain(last) || !(legacy || has(last, ['at', 'cl', 'v', 'hyp', 'bs', 'ok', 'cn', 'pd', 'px'])) || !epoch(last.at) ||
    typeof last.cl !== 'string' || !DIGEST.test(last.cl)) return null;
  if (!Array.isArray(last.v) || last.v.length < 1 || last.v.length > 32 || !last.v.every((v) => v === null || (typeof v === 'string' && MONEY_VALUE.test(v)))) return null;
  if (!Array.isArray(last.hyp) || last.hyp.length > 4) return null;
  const slots = last.v.length;
  const hyp: Hypothesis[] = [];
  for (const row of last.hyp) {
    if (!plain(row) || !has(row, ['i', 'g', 'j', 'k']) || !count(row.i) || !count(row.j) || row.i >= slots || row.j >= slots ||
      row.i === row.j || (row.g !== -1 && row.g !== 1) || row.k !== -1) return null;
    hyp.push({ i: row.i, g: row.g, j: row.j, k: -1 });
  }
  if (legacy) return { id, snd, last: { at: last.at, cl: last.cl, v: [...last.v] as (string | null)[], hyp, bs: -1, ok: 0, cn: 0, pd: [], px: null }, at, pol, ha, hd };
  const bs = last.bs;
  if (!Number.isSafeInteger(bs) || (bs as number) < -1 || (bs as number) >= slots || (last.ok !== 0 && last.ok !== 1) ||
    (last.cn !== 0 && last.cn !== 1)) return null;
  if (!Array.isArray(last.pd) || last.pd.length > 2) return null;
  const pd: PendingSettlement[] = [];
  for (const row of last.pd) {
    if (!plain(row) || !has(row, ['i', 'g', 'j', 'd']) || !count(row.i) || !count(row.j) || row.i >= slots || row.j >= slots ||
      row.i === row.j || (row.g !== -1 && row.g !== 1) || (row.d !== -1 && row.d !== 1)) return null;
    pd.push({ i: row.i, g: row.g, j: row.j, d: row.d });
  }
  const px = last.px;
  if (px !== null && !(plain(px) && has(px, ['b', 'a']) && typeof px.b === 'string' && MONEY_VALUE.test(px.b) &&
    typeof px.a === 'string' && MONEY_VALUE.test(px.a))) return null;
  return { id, snd, last: { at: last.at, cl: last.cl, v: [...last.v] as (string | null)[], hyp, bs: bs as number, ok: last.ok, cn: last.cn, pd,
    px: px ? { b: (px as { b: string }).b, a: (px as { a: string }).a } : null }, at, pol, ha, hd };
}

/** Schema filtering of a stored value; anything malformed is dropped, never repaired into trust. */
export function normalizeTemplateInductionStore(value: unknown): TemplateInductionStore {
  try {
    if (!plain(value) || value.version !== 1 || !Array.isArray(value.clusters) || !Array.isArray(value.chains) || !Array.isArray(value.senders)) {
      return emptyTemplateInductionStore();
    }
    const clusters: InductionCluster[] = [];
    for (const raw of value.clusters.slice(0, MAX_CLUSTERS)) {
      const cluster = readCluster(raw);
      if (cluster && !clusters.some((c) => c.id === cluster.id)) clusters.push(cluster);
    }
    const chains: InductionChain[] = [];
    for (const raw of value.chains.slice(0, MAX_CHAINS)) {
      const chain = readChain(raw);
      if (chain && !chains.some((c) => c.id === chain.id)) chains.push(chain);
    }
    const senders: InductionSender[] = [];
    for (const raw of value.senders.slice(0, MAX_SENDERS)) {
      if (!plain(raw) || !(has(raw, ['id', 'seen']) || has(raw, ['id', 'seen', 'ck'])) || typeof raw.id !== 'string' ||
        !DIGEST.test(raw.id) || !epoch(raw.seen) || senders.some((s) => s.id === raw.id)) continue;
      const ck = Array.isArray(raw.ck) && raw.ck.length <= MAX_OPEN_CHECKS &&
        raw.ck.every((c) => plain(c) && has(c, ['at', 'm']) && epoch(c.at) && typeof c.m === 'string' && MONEY_VALUE.test(c.m))
        ? (raw.ck as OpenCheck[]).map((c) => ({ at: c.at, m: c.m })) : [];
      senders.push({ id: raw.id, seen: raw.seen, ...(ck.length ? { ck } : {}) });
    }
    const no = Array.isArray(value.no) ? [...new Set(value.no.filter((id): id is string => typeof id === 'string' && FORMAT_ID.test(id)))].slice(-MAX_FORGOTTEN) : [];
    return { version: 1, clusters, chains, senders, no };
  } catch { return emptyTemplateInductionStore(); }
}
