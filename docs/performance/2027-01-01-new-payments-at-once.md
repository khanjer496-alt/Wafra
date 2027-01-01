# New payments at once, and a day that moves on (2027-01-01)

Owner's reports on 1.0.10 (Android): "Check why app is laggy slow and even gets
stuck doesn't get updated", and a picture of Home on 1 January that still stood
on 29 December with the refresh circle turning. Work for 1.0.11.

## What was wrong

1. **Every opening read two weeks of messages again.** After an update with a
   newer message reader, Wafra reads the last 14 days once more. It noted that as
   done only if no question stood open in Review. With a single one waiting it
   began again at every opening, and it saved nothing before the last message: new
   payments and pull to refresh waited behind it.
2. **A first history read that was paused or had failed kept every new message
   out**, until somebody resumed it.
3. **Today, 7 days, the month and the year were stored as the dates of the day on
   which they were picked.** Android keeps Wafra alive for days, so Home went on
   showing an old day, as "Custom".

## Measured

Android 16 emulator, the released app with its JavaScript replaced by 1.0.10 and
by the new code (before the second review, see below), both with the reader's
version raised by one to stand for an update. 14,682 invented payments, 601 messages, three questions in Review. An
emulator is not a phone: compare the columns, do not quote the times as phone
times. Nothing here was run on a real phone.

| | 1.0.10 | After |
|---|---|---|
| A bank text arrives 12 s after opening. It stands on Home after | 134 s | 1.2 s |
| Work of the app at the first opening after an update | 40 s, in front | 41 s, behind the scenes, once |
| Work at every further opening while a question waits | 40 s | 0.6 s |
| Busy while Home is scrolled during that first opening | 50 to 70 % | 0 to 3 % |
| Left on "Today" for three days | "Custom", three days old | "Today" |

"Busy" is the share of a second in which the app's JavaScript thread used the
processor.

## What changed

| Cause | Fix | Where |
|---|---|---|
| A scan read everything and then saved | It reads a page of what is new, saves it, and goes on with the next one. The scan mark moves with each page, so closing Wafra costs one page at the most | `inbox-pages.ts`, `capture.ts`, `inbox-catch-up.ts` |
| The re-read was part of the scan | It runs behind the scenes, page by page, and rests while somebody touches the screen, types, or has Wafra in the background. It is done once. What is new never waits for it | `inbox-catch-up.ts`, `foreground-history-priority.ts` |
| One question without an answer held back the scan mark and the receipt of the re-read | Both move on. Only a message whose question found no room in Review is remembered, by its time, and is read again alone once there is room | `capture-executor.ts`, `inbox-catch-up.ts` |
| A notice of a bank's app whose question found no room was read at every scan | It stays queued and is read again when there is room | `auto-import.ts` |
| A paused or failed history read blocked the scan | It no longer does once the history's first page is saved | `use-auto-import.ts` |
| The period was two dates | Today, 7 days, this month and this year follow the day. Any other period stays while somebody looks at it; who comes back on another day starts on the current month | `period.ts`, `use-today.ts`, `period-context.tsx` |

**Messages are read in the order in which they came.** A first version read the
newest first. An independent review showed what that costs: an "authorised"
message and its booking two days later became two payments if a page ended
between them, and so did one text that the phone had stored twice. The planner
joins a later message to an earlier row, so the reading has to follow the same
order. A page ends after 48 messages at the next pause of more than ten minutes
(the longest in which a text is delivered twice), and after 128 at the latest.
After a long time away the payments therefore appear from old to new.

**Pull to refresh gives one answer for everything new**, not for its first page,
and never "nothing new" in between.

**What follows from a mark that moves page by page.** A second review found four
cases, each with a test now. A full history read that the person starts while
pages are unread leaves the mark where it is (`use-history-import.ts`). A payment
added while Wafra was closed and deleted before its page is read stays deleted
(`capture.ts`). New pages have a loop of their own, so that a re-read which rests
for a long time does not hold them (`use-auto-import.ts`). And a backup says when
the texts of open questions came, because the next phone does not meet them by
reading everything again (`store.tsx`). Two smaller ones: a question is dropped
if its payment was added while the step was read, and a clock that is set back
does not stop the reader.

What is kept of this in the encrypted ledger are times, never a word of a message
(`AppState.inboxCatchUp`).

## Still open

The very first read of the whole history still goes from new to old, in pages.
Two faults come with it, both older than this work and also in 1.0.10: a phone
that stores every text twice can get one payment twice where a page ends, and an
"authorised" message and its booking by a bank outside the Gulf become two
payments if a page ends between them. The second one is for the planner to solve
(join an authorisation to a booking that is already in the ledger).

## Tests

`inbox-catch-up` (pages, order, interruptions, pairs of messages, waiting
questions, deletions, a backup on another phone, notices, an inbox that gives no
answer), `entitlement-recheck` (one scan at a time, new pages beside a resting
re-read, pull to refresh), `history-page`, `capture-review-admission`,
`foreground-history-priority`, `android-live-refresh`,
`period-provider-performance`, `use-today-resume`, `hidden-tab-period`.
`scripts/test/repair/android-phone.cjs` is a phone with the real reader, planner,
executor and ledger.
