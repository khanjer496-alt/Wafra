# Ledger responsiveness, December 12, 2026

Rounds one and two used the source of Android build 430 and iOS build 199,
`0c29e752`. The combined third round uses Android build 431 source
(`a104cb6a`), including the newer statement matching rules. Measurements
use synthetic data and Node 22.23.4 on a Mac. Phone frame times remain unverified.

## What changed

- The period provider only follows hydration and the salary day. It keeps
  an unchanged month stable, but publishes a new period when the same
  month key covers different dates. A manual selection still wins.
- Home and Spending check date order once per immutable transaction array.
  They locate the selected period by binary search and apply the existing
  reporting predicate within it. Unsorted history and dates that can
  break month ordering retain a full scan.
- For at least 1,000 transactions and a current transfer receipt, opening
  Transactions skips reconciliation when the receipt is empty and no row
  could require transfer handling, including balance-only suggestions.
  Other ledgers use the cached graph if available. Otherwise the screen
  paints first and requests the existing sliced reconciliation. It shows
  progress until row membership and totals are ready. A visible request
  can resume a waiting background build and still yields between slices.
  This trades some time to the first complete list for a responsive Back
  action and search field. The 6 ms slice budget is a target checked at
  existing checkpoints, not a strict upper bound.
- Filtering preserves day keys and only displayed day headers need date
  formatting. A direct merchant title match skips localized search text.
  Picker options are shared by immutable category catalog. Closed entry
  sheets no longer request a transaction index or follow ledger changes.

## First round measurements

The React provider test counted three period-dependent computations through
unchanged hydration before the change and one after. Two hundred scan-only
updates triggered 200 provider renders before and zero after. A hundred
category consumers built 200 picker arrays before and two after.

The timing comparison used the 15,000-row `hotPathLedger` fixture normalized
by the same steps as `ledger-hot-path-budget.test.cjs`, leaving 14,607 rows.
The two versions alternated order. Search and Home used 15 timed samples
after 5 warmups, with deep equality checks on each result. Search used a
fresh English index per query and excluded the time to build that index.
Home reused the same ledger snapshot with a salary day of 25.

| Median JavaScript work | Build 430 source | Local changes |
| --- | ---: | ---: |
| Search all history for `sample` | 19.54 ms | 6.01 ms |
| Search all history for `sample merchant 12` | 24.43 ms | 17.77 ms |
| Search all history for `coffee` | 15.06 ms | 13.97 ms |
| Home for October 2024 | 3.65 ms | 0.06 ms |
| Home for empty December 2026 | 7.89 ms | 0.05 ms |

The initial Transactions screen function took 28.22 ms before and 4.26 ms
after, using 13 timed samples after 3 warmups with fresh receipt and row
array identities. This excludes effects and native layout. It compares the
old synchronous list preparation to the new initial pending screen. The
remaining graph work and list render still have to finish.

## Second round, search and Spending

Ordinary Transactions browsing follows the selected reporting period.
Typing searches across dates until the query is cleared. Explicit date
choices and scoped links keep their filters. When those filters hide all
matches, **Search all transactions** clears the restrictions and keeps the
query. The list returns to the first result when the search changes.

Search covers merchant and display names, category labels in English and
Arabic, split categories, account names, banks, visible account suffixes and
transfer recipient names. Multiple words must match the same transaction.
The index is screen-local and never reads raw alerts. Search lists matching
transfers inline and keeps existing ledger exclusions and totals.

Use a signed amount or the ledger currency to restrict a search to amounts.
A bare number can also occur in a title or account suffix. Decimal prefixes
respect the ledger exponent. Dates refer to the recorded day, independent of
salary-month boundaries. Examples include `2026-08-18`, `18 Aug 2026`,
`١٨ أغسطس ٢٠٢٦`, `2026-08`, `today` and `أمس`. Ambiguous numeric day and
month order follows the device region.

With the same 14,607-row fixture, an alternating comparison against round one
used 13 timed samples after 3 warmups. Each query had a fresh English index
and the search timer excluded index construction. Five Spending calculations
used a fresh ledger array per sample. These are host JavaScript medians.

| Operation | Round one | Round two |
| --- | ---: | ---: |
| Search for `45.6`, same three matches | 26.71 ms | 17.63 ms |
| Search for `coffee`, no matches | 18.13 ms | 13.63 ms |
| Search for `sample`, same 13,480 matches | 9.08 ms | 7.78 ms |
| Merchant ranks, category changes, weekdays, comparable spending and same-day totals | 23.82 ms | 1.50 ms |

The new search also found a ledger amount for `AED 45.60`, 12 transactions
for `2026-08-18` and 1,939 matches for `المطاعم` in English. Each previously
returned zero. The browser test in `scripts/e2e/e2e-large-ledger.mjs` verifies
an older purchase, explicit date filters, recovery from an empty result, a
transfer with zero net contribution and restoration of the original total.

## Third round, correctness and remaining stalls

| Reproduction | Correction |
| --- | --- |
| A low-confidence alert re-read restored message text in Private Mode. | Redact incoming and queued updates. On open, remove any legacy excerpts after necessary decline repairs. Preserve provisional transfer status for paused imports. |
| Equal charges with different stated balances survived planning but could collapse during application or on restart. | Preserve a local comparison of the alert wording and the reported figure through application, authoritative corrections and backups. |
| A manual full payment made on the statement issue date could leave the selected statement open or reduce the prior cycle. | Prefer a unique explicit manual payment link for the same card, preserving earlier bank dates and generic bank-only allocation rules. |
| Duplicate copies showed a paid entry beside an outstanding balance for the same statement. | Display the fullest copy per account and due date. The underlying payment calculation still considers all evidence. Zero-balance cycles are not payments. |
| Cash out could count an unrelated purchase as a second repayment on legacy rows sharing an id. Ask used unrelated spending rows for its coverage. | Match the actual contributing posting and report its funding account and day. Suppress unsafe evidence links for ambiguous ids. |
| Review counted older unchecked entries that its link could not reach. Calendar search disagreed with Transactions. | Show unchecked entries across dates unless explicitly restricted, including marked transfers. Use the same matcher for the eight-row Calendar preview and the full list. |

The optional `captureBalanceKey` holds two comparison digests. It can veto
a loose duplicate match when otherwise equivalent alert text reports a
different balance. It cannot establish a positive match or affect an account
balance directly. Exact provider identity takes precedence. The digests
can be compared across copies of a backup and should be treated as private
ledger data. The fix does not reconstruct transactions previously lost or
distinguish legacy copies with no surviving evidence.

The single-alert planner still checks exact source identities, statement
occurrences, Wallet bindings and absorbed keys across the validated ledger.
It narrows only the heuristic indexes for an ordinary single alert. Duplicate
repair skips amount-based indexes for unique amounts and still checks
provider keys and bank event identities. A differential probe of 600 seeded
ledgers matched full indexing, including reversed order and amount corrections.

### Timing variability

Two paired runs alternated unmodified `a104cb6a` and the local changes on
14,607 normalized rows. Each entry is a median of 11 timed calls after three
warmups. A new transaction array was supplied for each plan and application.
Warm cash queries reused the same immutable ledger. The runs checked full
output equality for the synthetic purchase. Other builds were running.

| JavaScript task | First run, baseline → local | Second run, baseline → local |
| --- | ---: | ---: |
| Plan a single credit card alert | 109.04 → 31.44 ms | 76.92 → 26.89 ms |
| Apply that alert | 156.88 → 98.84 ms | 145.20 → 173.00 ms |
| Reopen Cash out for September | 16.61 → 0.20 ms | 10.43 → 0.17 ms |

Application time varied in that round. A captured instrument can change
transfer ownership, so the full reconciliation still runs. All ten large
ledger budget tests passed. In three further stress runs the unchanged
timing gates passed 26, 29 and 28 of 29 checks. The misses involved the
cold month summary and parsing 128 or 1,000 messages.

On the 15,000-row web fixture, tapping See all until a transaction was
visible and passed a pointer hit test took 762, 406, 342, 204 and 219 ms.
This includes browser automation and two paint frames. The first visit
still deserves profiling on a release phone.

## Follow-up against `16914fd8`

The capture comparison again used a single synthetic ADCB credit card
purchase on a normalized ledger. A new instrument still triggers full
matching. The matching pass stops collecting account evidence once it has
the two distinct observations it needs, checks clocks before parsing dates
and avoids pairing passes with no eligible rows. Duplicate checking reuses
source keys and allocates lists only for repeated identities.

Each cell shows the median of 11 alternating comparisons after three
warmups, with new transaction and receipt arrays each time. Full resulting
states matched in every pair.

| Rows | First run, prior → revised | Second run, prior → revised |
| ---: | ---: | ---: |
| 14,607 | 42.74 → 28.07 ms | 37.23 → 25.38 ms |
| 29,216 | 89.07 → 55.89 ms | 85.14 → 56.86 ms |

The stress test had supplied a month key called `all`. It now requests
`{ mode: 'all' }`, checks totals against every eligible posting and gives
the cold transfer rebuild fresh arrays. All timing limits stayed in place.
With six competing CPU processes on an eight-core Mac, the revised source
passed 30/30 in three consecutive runs. The prior source on the same
corrected test passed 29, 30 and 30. Median times for parsing 128 and
1,000 alerts fell from 121 to 100 ms and from 1,047 to 693 ms respectively.
The parser reuses a result only inside the current call, with no override
or FX callback. Differential checks across 1,507 inputs found no change.

On fresh 15,000-row web sessions, the median first tap on See all to a
visible row that passed a pointer hit test fell from 640 to 502 ms for
ordinary activity and from 981 to 545 ms with one own-account transfer.
These were three visits per build and scenario, alternating builds. The
times include browser automation, navigation and two paint frames. The
host was busy and individual samples varied, especially for transfers
(637–1,171 ms before, 536–639 ms after). The render regression separately
checks that a transfer-free ledger shows correct rows and totals on its
first render and never schedules a graph.

## Final release review

The issue-day allocation check also covers minimum and custom payments.
When a user records a partial manual payment, the receipt retains the
selected statement's due date. An edit to the amount, account, date or
payment role detaches the link. An unlinked bank receipt on the statement
issue day still cannot establish when the statement was issued. Older
partial receipts without a saved target retain the existing allocation rules.

Private Mode, restore and re-read cleanup preserve comparison evidence
before discarding a legacy SMS excerpt. A re-read with the exact retained
provider identity can seed missing evidence. A timestamp or equal amount
alone cannot supply it. These checks do not recreate already discarded
alerts or restore old message text.

For iOS History and live Messages, the reader derives the balance comparison
from the parser's temporary text before discarding it. The comparison can
rule out a duplicate when balances differ. It cannot establish a match or
set an account balance. The relay rejects this local field. UAE and Saudi
history checks compare the full ledger evidence across iOS and Android.

## Regression checks

Run the tests on the same machine without competing builds when comparing
timings. The deterministic checks cover result equality, salary boundaries,
unsorted and unusual dates, cancellation, retry, linked transfers, localized
labels and work counts. The host stress suite is sensitive to other CPU load.

```sh
bash scripts/test/build.sh
node scripts/test/ledger-stress.test.js
WAFRA_HOT_PATH_REPORT=1 node --test scripts/test/repair/ledger-hot-path-budget.test.cjs
node --test --test-concurrency=1 scripts/test/repair/{period-provider-performance,home-period-performance,dashboard-cost,category-catalog-harness,store-selection,transaction-search-work,transaction-ui-regression,launch-resume-performance,transfer-graph-slices}.test.cjs
node --test --test-concurrency=1 scripts/test/repair/{capture-balance-roundtrip,restore-privacy,import-plan-index-performance,cash-flow-performance,card-settlement-claim-lifecycle,card-statement-visibility,spending-scan-performance,transaction-search-scope}.test.cjs
node --test --test-concurrency=1 scripts/test/repair/{ios-live-uuid-history-dedupe,history-platform-parity,history-receipt-date-context,sms-parser-work}.test.cjs
```

For device acceptance, compare cold and warm opens, fast tab switching,
typing, scrolling and Back during a cold transfer lookup. Check an incoming
capture with a detail sheet open as well. This path can still request an
immediate assessment when the transfer receipt changes. Use a release build
with a synthetic ledger and measure input latency, frame times and time until
the first correct rows are usable.
