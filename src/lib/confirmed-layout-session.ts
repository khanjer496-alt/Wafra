/**
 * Layouts the person confirmed in Review, for the routes that read messages: Android's scan (auto-import.ts), the iPhone's live
 * queue (ios-local-capture.ts) and its history import (ios-history-import.ts).
 *
 * A message is compared with them before any rule reads it: the person has already said what exactly these words mean. A
 * question about a message keeps its layout, so that the answer can teach it. The cutting and comparing is done in
 * confirmed-layout.ts, the digests in private-alert-format-runtime.ts, and the reading and posting in launch-alert-parser.ts.
 */
import type { LayoutDraft } from '@/lib/confirmed-layout';
import type { AlertChannel, LaunchAlertSession } from '@/lib/launch-alert-parser';
import { draftAlertLayout, readConfirmedLayout, type LayoutMessage } from '@/lib/private-alert-format-runtime';
import type { LayoutAuthor } from '@/lib/private-alert-formats';
import type { ParsedSms } from '@/lib/sms-parser';

export interface LayoutSource {
  /** As the reader gets it: a notice's title and text in one line. */
  source: string;
  sender: string;
  author: LayoutAuthor;
  observedAt: number;
  channel?: AlertChannel;
}
export type ConfirmedRow = ParsedSms & { learnedFormatId: string };

/** The heading of a notice is a line of its own: no name runs from it into the text. Every place in the text stays where it was. */
const inLines = ({ source, channel }: LayoutSource): string => {
  const heading = channel?.title ?? channel?.own;
  return heading && source.startsWith(`${heading} `) ? `${heading}\n${source.slice(heading.length + 1)}` : source;
};

export const createConfirmedLayoutSession = (launch: Pick<LaunchAlertSession, 'layoutView' | 'parseConfirmed'>, options: { enabled?: boolean; cancelled?: () => boolean } = {}) => {
  const isCurrent = (): boolean => options.enabled !== false && !options.cancelled?.();
  const messageOf = (told: LayoutSource): LayoutMessage => ({ source: inLines(told), author: told.author, view: () => launch.layoutView(told.source, told.sender, told.observedAt, told.channel) });
  return {
    /** The row for a message with a confirmed layout, or null: every other message is read by the rules. */
    async read(told: LayoutSource): Promise<ConfirmedRow | null> {
      if (!isCurrent()) return null;
      const hit = await readConfirmedLayout(messageOf(told));
      return hit && isCurrent() ? launch.parseConfirmed(told.source, told.sender, hit, told.observedAt, told.channel) as ConfirmedRow | null : null;
    },
    /** What a question about this message keeps so that its answer can teach: digests, never a word. */
    async draft(told: LayoutSource): Promise<LayoutDraft | null> {
      if (!isCurrent()) return null;
      const draft = await draftAlertLayout(messageOf(told));
      return isCurrent() ? draft : null;
    },
  };
};
