/**
 * A text keeps its first number, on the next phone too.
 *
 * Android numbers the texts of one phone. Copied to another phone a text keeps
 * its time, to the millisecond, and gets a new number. The ledger, the answers
 * in Review and the list of deleted payments know a text by number and time, so
 * read under the new number every one of them would come back as a new payment.
 *
 * A text takes the number of a known one when both are of the same millisecond,
 * the amount and the card digits the known one was read with still stand in the
 * text, and the known one is not itself in this inbox. One for one: two payments
 * of one millisecond stay two. Shop and side are not compared, because an update
 * reads the inbox again exactly where it has learned to read them better.
 */
import { canonicalCaptureSourceKey } from '@/lib/capture-source-identity';
import { announcedAmount, validAbsorbedSourceKeys } from '@/lib/dedupe';
import { originalMoneyOf } from '@/lib/fx';
import { saidByReview } from '@/lib/message-copies';
import type { AppState } from '@/lib/types';
import { asciiDigits } from '@/lib/world-fold';

interface InboxText {
  id: number | string;
  date: number;
  body: string;
}

/** The number to read each text of a page under: "a1005", or "a5" for the one the ledger knows as 5. */
export type InboxNames = (page: readonly InboxText[]) => string[];

type Remembered = Pick<AppState, 'transactions' | 'reviewTray' | 'deletedCaptures' | 'bestEffortUndone'>;

interface KnownText {
  key: string;
  name: string;
  /** Bare digits. */
  amounts: string[];
  /** Known without its amount: deleted, undone, or an amount the person may have corrected. Such a text is matched last. */
  unsure: boolean;
  last4?: string;
}

/** "6,450.00", "6450" and "645000" minor units are one figure: its digits, without zeros at the ends. */
const bare = (figure: string | number): string => String(figure).replace(/\D/g, '').replace(/^0+|0+$/g, '');

const figuresOf = (text: string): Set<string> => new Set(
  [...text.matchAll(/\d(?:[\d.,'’٬٫]*\d)?/g), ...text.matchAll(/\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?/g)].map(([figure]) => bare(figure)));

/** Every inbox text Wafra remembers from these moments. */
function knownTexts(state: Remembered, moments: ReadonlySet<number>): Map<number, KnownText[]> {
  const known = new Map<string, KnownText>();
  const note = (key: string, amounts: readonly (string | number)[] = [], unsure = amounts.length === 0, last4?: string) => {
    if (!key.startsWith('ha') || !moments.has(Number(key.slice(key.indexOf('t') + 1)))) return;
    const name = /^h(a\d+)t\d+$/.exec(key)?.[1];
    if (!name) return;
    const text = known.get(key) ?? { key, name, amounts: [], unsure: true, last4 };
    text.amounts.push(...amounts.map(bare));
    text.unsure &&= unsure;
    known.set(key, text);
  };
  for (const row of state.transactions) {
    const told = row.source === 'sms' && row.smsKey !== undefined && moments.has(row.ts ?? -1);
    if (!told && !row.absorbedSmsKeys) continue;
    const abroad = originalMoneyOf(row);
    const amounts = [row.amountFils, announcedAmount(row), ...(abroad ? [abroad.minorUnits] : [])];
    // Rows corrected before the announced amount was kept may not say it.
    const unsure = row.source !== 'sms' || (row.userEdited === true && row.announcedFils === undefined);
    if (told) note(canonicalCaptureSourceKey(row.smsKey!, row.ts), amounts, unsure, row.captureInstrument?.last4);
    for (const key of validAbsorbedSourceKeys(row.absorbedSmsKeys)) note(key, amounts, unsure);
  }
  const said = (amounts: readonly string[] | undefined) => (amounts ?? []).map((amount) => amount.slice(amount.lastIndexOf(':') + 1));
  for (const item of state.reviewTray?.pending ?? []) note(canonicalCaptureSourceKey(item.sourceKey, item.observedAt), said(saidByReview(item)?.amounts));
  for (const answer of state.reviewTray?.tombstones ?? []) note(canonicalCaptureSourceKey(answer.sourceKey), said(answer.said?.amounts));
  for (const key of [...Object.keys(state.deletedCaptures?.alerts ?? {}), ...state.bestEffortUndone ?? []]) note(key);

  const byMoment = new Map<number, KnownText[]>();
  // The highest number first, as the inbox is read.
  for (const text of [...known.values()].sort((a, b) => Number(b.name.slice(1)) - Number(a.name.slice(1)))) {
    const moment = Number(text.key.slice(text.key.indexOf('t') + 1));
    byMoment.set(moment, [...byMoment.get(moment) ?? [], text]);
  }
  return byMoment;
}

/** For one scan of the inbox, newest page first. */
export function inboxNamesFor(state: Remembered): InboxNames {
  const read = new Set<string>();
  const lent = new Map<string, string>();
  return (page) => {
    const own = page.map(({ id, date }) => `ha${id}t${date}`);
    for (const key of own) read.add(key);
    const known = knownTexts(state, new Set(page.map(({ date }) => date)));
    // Its number went to another text of the same millisecond on the page before: the two swap, so that neither is lost.
    const names = page.map(({ id }, index) => lent.get(own[index]) ?? `a${id}`);
    for (const matches of [
      (text: KnownText, figures: Set<string>) => text.amounts.some((amount) => figures.has(amount)),
      (text: KnownText) => text.unsure,
    ]) {
      page.forEach(({ id, date, body }, index) => {
        const texts = known.get(date);
        if (!texts || names[index] !== `a${id}` || texts.some((text) => text.key === own[index])) return;
        const plain = asciiDigits(body);
        const figures = figuresOf(plain);
        const same = texts.find((text) => !read.has(text.key) && (lent.get(text.key) ?? names[index]) === names[index] &&
          (!text.last4 || plain.includes(text.last4)) && matches(text, figures));
        if (!same) return;
        lent.set(same.key, names[index]);
        names[index] = same.name;
      });
    }
    return names;
  };
}
