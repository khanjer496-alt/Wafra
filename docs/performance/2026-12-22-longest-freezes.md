# Longest freezes on a large ledger (2026-12-22)

Work for the version after 1.0.8, on top of the haptics and press work.

Measured in the real app: Hermes release build, iPhone 17 simulator (iOS 26.1),
15,000 synthetic payments and 44 accounts. "Longest freeze" is the longest gap
between two turns of the JS thread during the step. The two figures are two
separate runs. A simulator on a Mac is faster than a phone: compare the columns,
do not quote the milliseconds as phone times. Nothing here was run on a phone,
and nothing on Android.

| Step | Before, ms | After, ms |
|---|---|---|
| Home: choose Year | 512 / 504 | 135 / 134 |
| Home: back to Month | 144 / 165 | 70 / 67 |
| Transactions: type a search | 377 / 386 | 93 / 94 |
| Transactions: a second search | 388 / 389 | 79 / 80 |
| Transactions: clear the search | 404 / 378 | 68 / 68 |
| Transactions: scroll, all gaps added up | 1826 / 1786 | 541 / 473 |
| Open Transactions | 246 / 207 | 126 / 103 |
| Open Transfers | 190 / 238 | 110 / 109 |
| Open Settings | 192 / 196 | 129 / 132 |
| Open Merchants | 100 / 116 | 90 / 91 |
| Open Cards | 251 / 380 | 144 / 247 |

"After" was measured before the last two small corrections; the final code repeated it
within the noise. Launch did not change. Cards varies from run to run and
improved least: its own arithmetic fell from 288 to 9 ms in the profiler, and
drawing 44 accounts at once is what is left.

## What changed

| Cause | Fix | Where |
|---|---|---|
| Every total asked several times per payment whether it is a transfer, and parsed the evidence each time | The answer is remembered per row object and used only while the ten fields it reads, and the contents of its evidence and decision, are identical; a row edited in place is judged again | `transfer-reconciliation.ts`, `ledger.ts` |
| Choosing a period on Home recomputed the hidden Spending tab in the same turn | A hidden iOS tab keeps its period and catches up when idle, or with its first shown frame. Only the store waits for the frames after that: a budget link chooses a period and opens Spending in one tap | `period-context.tsx`, `ios-tab-gate.tsx` |
| Each Transactions row carried its own swipe gestures, nine animated values and three hidden buttons | One gesture on the list; a row gets its buttons when a swipe begins on it | `swipe-row.tsx` |
| The first letter typed prepared the search text of the whole ledger | Prepared in 6 ms slices once the field has focus; results are drawn as a transition | `transaction-filter.ts`, `transactions.tsx` |
| Cards, card spending and Bills judged every payment before looking at its date | The date is tested first; Cards and card spending also read only the period's part of the ledger | `cards.tsx`, `money-places.ts`, `bills.ts` |
| Settings built 250 country rows and a date formatter while the pickers were closed | Built when opened; the last label is remembered | `country-picker-sheet.tsx`, `ledger-currency-sheet.tsx`, `free-capture-copy.ts` |

## Behaviour that differs on purpose

Only one payment can be swiped open at a time. Touching anything else in the
list, including to scroll, closes it.

## Checked

- Old and new code side by side on about 194,000 generated row checks (malformed
  rows, unsorted ledgers, salary days, in-place edits): no total, verdict or search
  result differed. Independent review; its four findings are fixed, each with a test.
- Swipe on the simulator, English and Arabic: open by flick and by slow drag, open
  another, close by tap and swipe back, short drag, Delete asks first.
- Budget card on Home from an older month opens Spending with the limited filter,
  on the simulator.

Tests: `ledger-read-performance`, `hidden-tab-period`, `swipe-row-stability`.
