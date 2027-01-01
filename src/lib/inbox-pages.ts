/**
 * The phone's inbox in pages, oldest first.
 *
 * A payment is often told of more than once: "authorised" on Monday and booked
 * on Wednesday, or one text that the phone stored twice. The planner joins the
 * later message to the earlier one, so a long read has to follow the order in
 * which they came. Android's reader gives the newest first; here is where the
 * oldest page of them ends, and it does not end between two that came within
 * minutes of each other.
 */
import type { InboxSms } from '../../modules/sms-reader';

/** The native reader: newest first, strictly before this date and id. */
type ReadInbox = (sinceMs: number, beforeDateMs: number, beforeId: number, max: number) => Promise<InboxSms[]>;

export interface InboxPage {
  /** Newest first. */
  messages: InboxSms[];
  /** When the last of them came, where more follow. */
  end: number | null;
}

/** After this many messages a page ends at the next long pause. */
const PAGE_MESSAGES = 48;
/** Without one it ends here at the latest, at the longest pause there was. */
const PAGE_LIMIT = 128;
/** Messages in one answer of the phone: more than a page, so that a few new ones are read once. */
const ANSWER = 256;

/** A page ends with the message of `end`; the one of `next` begins another. */
interface PageEnd { end: number; next: number }

/** Where pages end in these times, which run from old to new. */
export function pageEndsIn(times: readonly number[], quietMs: number): PageEnd[] {
  const ends: PageEnd[] = [];
  const pauseBefore = (index: number) => times[index] - times[index - 1];
  for (let start = 0; start + PAGE_MESSAGES < times.length;) {
    let cut = start + PAGE_MESSAGES;
    for (let index = cut; pauseBefore(cut) <= quietMs; index++) {
      // All that is left is one page.
      if (index === times.length) return ends;
      if (pauseBefore(index) > pauseBefore(cut)) cut = index;
      if (index === start + PAGE_LIMIT) break;
    }
    ends.push({ end: times[cut - 1], next: times[cut] });
    start = cut;
  }
  return ends;
}

/** The end of the page that begins at this time, from the last look through the inbox. Times only, while Wafra runs. */
const knownEnds = new Map<number, PageEnd>();

/** The oldest page of the messages from `sinceMs` up to and with `untilMs`. */
export async function oldestPage(read: ReadInbox, sinceMs: number, untilMs: number, quietMs: number): Promise<InboxPage> {
  const upTo = (time: number) => read(sinceMs, time, Number.MAX_SAFE_INTEGER, 2_000);
  const known = knownEnds.get(sinceMs);
  if (known && known.next <= untilMs) {
    const found = await upTo(known.next);
    const messages = found.filter(({ date }) => date <= known.end);
    // Only where the pause is still there: messages are deleted, and put back.
    if (messages.length > 0 && found[found.length - messages.length - 1]?.date === known.next) return { messages, end: known.end };
  }
  knownEnds.clear();
  const times: number[] = [];
  let before = { date: untilMs, id: Number.MAX_SAFE_INTEGER };
  let messages: InboxSms[];
  do {
    messages = await read(sinceMs, before.date, before.id, ANSWER);
    for (const message of messages) times.push(message.date);
    before = messages.at(-1) ?? before;
  } while (messages.length === ANSWER);
  let start = sinceMs;
  for (const page of pageEndsIn(times.reverse(), quietMs)) {
    knownEnds.set(start, page);
    start = page.end + 1;
  }
  const end = knownEnds.get(sinceMs)?.end;
  // No end: all of it is one page, and the first answer held it.
  return end === undefined ? { messages, end: null } : { messages: await upTo(end), end };
}
