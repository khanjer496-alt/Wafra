/**
 * What is still to be read of the phone's own text messages. Android only.
 *
 * Messages are read in the order in which they came, a page at a time
 * (inbox-pages.ts), and each page is saved with what it found. To the ledger a
 * long read is then the same as opening Wafra more often, and closing it costs
 * no more than one page. Up to 1.0.10 a scan read everything in one go and
 * saved nothing before the last message. After an update that was two weeks of
 * messages, and for as long as one question waited in Review it was two weeks
 * at every opening.
 *
 *  - `unread`: the last scan read one page of what is new. More follows from
 *    AppState.lastScanTs on.
 *  - `waiting`: when the messages came whose question found no room in Review.
 *    They alone are read again once there is room, first come, first asked.
 *  - `again`: the last two weeks, for a new version of the message reader
 *    (PARSER_RECOVERY_WINDOW_MS in capture.ts).
 *
 * Times only. Never a word of a message.
 */
import { requiresReviewRetention, reviewClaimSourceKeys, reviewSourceKeyOf, roomForMoneyReviews } from '@/lib/alert-review-tray';
import { androidSourceTime } from '@/lib/capture-source-identity';
import type { AppState } from '@/lib/types';

/** Messages to read again: those from `sinceMs` up to and with `untilMs`. */
export interface MessageStretch {
  sinceMs: number;
  untilMs: number;
  /** The message reader whose receipt (AppState.recentRereadParserVersion) is due once they are read. */
  parserVersion: number;
}

export interface InboxCatchUp {
  unread?: true;
  waiting?: number[];
  again?: MessageStretch;
}

/** What one scan changes of it, applied in the same write as the payments it found. */
export interface InboxCatchUpChange {
  /** Whether more is new than the page it read. */
  unread?: boolean;
  /** Messages whose question found no room. */
  waiting?: readonly number[];
  /** Waiting messages that were read again. One that found no room again is in `waiting` too, and goes to the end. */
  reread?: readonly number[];
  /** A newer message reader owes these. */
  again?: MessageStretch;
  /** One page of `from` is read. It goes on at `next`, or is done. */
  read?: { from: MessageStretch; next: number | null };
}

/** Waiting messages read again in one step. */
const WAITING_STEP = 24;
/** More questions than this nobody answers. The oldest are let go of first. */
const WAITING_LIMIT = 2_000;

const isTime = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

const sameStretch = (a: MessageStretch | undefined, b: MessageStretch | undefined): boolean =>
  a === b || (!!a && !!b && a.sinceMs === b.sinceMs && a.untilMs === b.untilMs && a.parserVersion === b.parserVersion);

const waitingOnce = (times: readonly number[]): number[] => {
  const once = [...new Set(times)];
  if (once.length <= WAITING_LIMIT) return once;
  const kept = new Set([...once].sort((a, b) => b - a).slice(0, WAITING_LIMIT));
  return once.filter((time) => kept.has(time));
};

const catchUpOf = (unread: boolean, waiting: number[], again: MessageStretch | undefined): InboxCatchUp | undefined =>
  unread || waiting.length > 0 || again
    ? { ...(unread ? { unread } : {}), ...(waiting.length > 0 ? { waiting } : {}), ...(again ? { again } : {}) } : undefined;

/** A saved or restored value, or nothing where it cannot be read. It never costs the ledger it came with. */
export function normalizeInboxCatchUp(value: unknown): InboxCatchUp | undefined {
  const { unread, waiting, again } = (value ?? {}) as { unread?: unknown; waiting?: unknown; again?: unknown };
  const { sinceMs, untilMs, parserVersion } = (again ?? {}) as Partial<MessageStretch>;
  return catchUpOf(unread === true,
    waitingOnce(Array.isArray(waiting) ? waiting.filter((time) => isTime(time) && time > 0) : []),
    isTime(sinceMs) && isTime(untilMs) && isTime(parserVersion) ? { sinceMs, untilMs, parserVersion } : undefined);
}

/** Against the ledger as it is at the write: another scan may have changed it since this one began. */
export function applyInboxCatchUp(current: InboxCatchUp | undefined, change: InboxCatchUpChange): InboxCatchUp | undefined {
  let again = current?.again;
  const { read } = change;
  if (read && sameStretch(again, read.from)) {
    again = read.next === null ? undefined : { ...read.from, sinceMs: read.next };
  }
  if (change.again && change.again.parserVersion > (again?.parserVersion ?? 0)) {
    // What the last reader had not come to is read by this one.
    again = { ...change.again, sinceMs: Math.min(change.again.sinceMs, again?.sinceMs ?? Number.POSITIVE_INFINITY) };
  }
  const reread = new Set(change.reread);
  return catchUpOf(change.unread ?? current?.unread === true, waitingOnce([
    ...(current?.waiting ?? []).filter((time) => !reread.has(time)), ...(change.waiting ?? [])]), again);
}

/** When the messages came whose question left Review without an answer, to make room for another: they wait as well. */
export function displacedFromReview(before: AppState['reviewTray'], after: AppState['reviewTray'], now: number): number[] {
  const claims = new Set(reviewClaimSourceKeys(after, now));
  return before.pending
    .filter((item) => item.expiresAt > now && requiresReviewRetention(item) && !claims.has(reviewSourceKeyOf(item)))
    .map((item) => androidSourceTime(reviewSourceKeyOf(item)))
    .filter((time) => time !== null);
}

type Due = Pick<AppState, 'inboxCatchUp' | 'reviewTray' | 'lastScanTs'>;

/** Review as it was when nothing of what waits found room in it. Tried again once something there has changed. */
let fullReview: AppState['reviewTray'] | null = null;

/** What is read again next: the questions that waited, then the last two weeks. Nothing while more is new: that goes first. */
export function nextInboxCatchUp({ inboxCatchUp: left, reviewTray }: Pick<Due, 'inboxCatchUp' | 'reviewTray'>, now: number): Omit<InboxCatchUp, 'unread'> | null {
  if (!left || left.unread) return null;
  if (left.waiting && reviewTray !== fullReview) {
    const waiting = left.waiting.slice(0, Math.min(WAITING_STEP, roomForMoneyReviews(reviewTray, now)));
    if (waiting.length > 0) return { waiting };
  }
  return left.again ? { again: left.again } : null;
}

interface Reader {
  state: () => Due;
  allowed: () => boolean;
  /** Resolves when the next page or step may run. */
  turn: () => Promise<void>;
}

/**
 * Page after page of what is new, each an ordinary scan. It ends early when it
 * may not go on, or when a page got nowhere; the next scan starts it again. It
 * is apart from what is read again, which may be resting: nothing new waits
 * for that.
 */
export async function readNewPages(app: Reader & { scan: () => Promise<unknown> }): Promise<void> {
  const more = () => app.allowed() && app.state().inboxCatchUp?.unread === true;
  while (more()) {
    await app.turn();
    if (!more()) return;
    const mark = app.state().lastScanTs;
    await app.scan();
    if (app.state().lastScanTs <= mark) return;
  }
}

const movedOn = (before: Due['inboxCatchUp'], after: Due['inboxCatchUp']): boolean =>
  !sameStretch(before?.again, after?.again) || (after?.waiting?.length ?? 0) < (before?.waiting?.length ?? 0);

/** Step after step of what is read again, until nothing is due. It ends early in the same way. */
export async function readInboxCatchUp(app: Reader & { step: () => Promise<unknown> }): Promise<void> {
  const next = () => app.allowed() ? nextInboxCatchUp(app.state(), Date.now()) : null;
  while (next()) {
    await app.turn();
    const step = next();
    if (!step) return;
    const before = app.state();
    await app.step();
    const after = app.state();
    if (movedOn(before.inboxCatchUp, after.inboxCatchUp)) continue;
    if (!step.waiting) return;
    fullReview = after.reviewTray;
  }
}
