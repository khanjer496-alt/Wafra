/**
 * One message, known by two names.
 *
 * An iPhone message reaches Wafra live, under the id of the capture queue and
 * the time it arrived, and again from Message History, under Apple's own id and
 * the time it was sent. Nothing in the names says it is one message. What it
 * said does: when, how much, and which way the money went.
 */
import type { ReviewEntry } from '@/lib/alert-review-tray';
import { originalMoneyOf } from '@/lib/fx';
import type { ScannedSms } from '@/lib/import-plan';
import type { LedgerMoneySpec } from '@/lib/ledger-money';

/** Kept with the person's answer once the question is gone, so the message is known when it comes back. Never its words. */
export interface SaidPayment {
  at: number;
  /** "NGN:2:645000". More than one when the message names a price abroad and its ledger figure, or was unclear. */
  amounts: string[];
  side?: 'debit' | 'credit';
}

/** Live 18:42:15, in Message History 18:41:58: one message. Two minutes, the exact amount, never the opposite side. */
export const LIVE_COPY_MS = 120_000;
/** A message in dollars, "$": nine countries' dollars are possible readings of it. */
const MAX_AMOUNTS = 16;

const amountKey = (money: { currency: string; exponent: number; minorUnits: string | number }): string =>
  `${money.currency}:${money.exponent}:${money.minorUnits}`;

const said = (at: number | undefined, amounts: string[], side: string | undefined): SaidPayment | null => {
  const stated = [...new Set(amounts)].filter((amount) => !amount.endsWith(':0')).slice(0, MAX_AMOUNTS);
  return at === undefined || !Number.isSafeInteger(at) || stated.length === 0 ? null
    : { at, amounts: stated, ...(side === 'debit' || side === 'credit' ? { side } : {}) };
};

export const saidByReview = (item: ReviewEntry): SaidPayment | null => item.kind === 'universal'
  ? said(item.observedAt, [item.event.amount.value, ...item.event.amount.alternatives].flatMap((money) => money ? [amountKey(money)] : []),
    // A refund named inside a purchase alert states no direction of its own. It is never the purchase.
    item.event.direction === 'none' && item.event.family === 'refund' ? 'credit' : item.event.direction)
  : said(item.observedAt, [amountKey(item.amount)], item.direction);

export const saidByRow = (row: ScannedSms, ledger: LedgerMoneySpec): SaidPayment | null => {
  const abroad = originalMoneyOf(row);
  return said(row.smsTs, [amountKey({ ...ledger, minorUnits: row.amountFils }), ...(abroad ? [amountKey(abroad)] : [])],
    // The bank and the card tell one card payment from opposite sides.
    row.kind === 'transaction' ? (row.type === 'income' ? 'credit' : 'debit') : undefined);
};

/** The text an Apple Pay purchase was joined with when it came: "s1791964866000-1230" is when, and how much in the ledger's own money. */
export const saidByLiveKey = (smsKey: string | undefined, ledger: LedgerMoneySpec): SaidPayment | null => {
  const [, at, minorUnits] = /^s(\d+)-(\d+)$/.exec(smsKey ?? '') ?? [];
  return at === undefined ? null : said(Number(at), [amountKey({ ...ledger, minorUnits })], 'debit');
};

/** From saved storage. A damaged entry is dropped, never the answer it belongs to. */
export const validSaidPayment = (value: unknown): SaidPayment | null => {
  if (!value || typeof value !== 'object') return null;
  const { at, amounts, side } = value as Partial<SaidPayment>;
  return typeof at === 'number' && at >= 0 && Array.isArray(amounts) &&
    amounts.every((amount) => typeof amount === 'string' && /^[A-Z]{3}:[0-4]:[1-9]\d{0,39}$/.test(amount))
    ? said(at, amounts, side) : null;
};

/** One for one, nearest first: of two equal payments a minute apart, each finds its own copy. */
export function pairMessageCopies<Known, Read>(
  known: readonly (readonly [Known, SaidPayment | null])[],
  read: readonly (readonly [Read, SaidPayment | null])[],
): Map<Read, Known> {
  const byAmount = new Map<string, { read: Read; said: SaidPayment }[]>();
  for (const [entry, message] of read) {
    for (const amount of message?.amounts ?? []) {
      const same = byAmount.get(amount);
      if (same) same.push({ read: entry, said: message! });
      else byAmount.set(amount, [{ read: entry, said: message! }]);
    }
  }
  const fits: { known: Known; read: Read; apart: number }[] = [];
  for (const [entry, message] of known) {
    for (const amount of message?.amounts ?? []) {
      for (const copy of byAmount.get(amount) ?? []) {
        const apart = Math.abs(copy.said.at - message!.at);
        if (apart <= LIVE_COPY_MS && (!copy.said.side || !message!.side || copy.said.side === message!.side)) {
          fits.push({ known: entry, read: copy.read, apart });
        }
      }
    }
  }
  const pairs = new Map<Read, Known>();
  const taken = new Set<Known>();
  for (const fit of fits.sort((a, b) => a.apart - b.apart)) {
    if (taken.has(fit.known) || pairs.has(fit.read)) continue;
    taken.add(fit.known);
    pairs.set(fit.read, fit.known);
  }
  return pairs;
}
