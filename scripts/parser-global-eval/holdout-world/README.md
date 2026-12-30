# holdout-world: 519 alerts nobody tuned the reader to

Three authors each wrote one file on 23 December 2026: `west.json` (174 rows, 45 countries), `middle.json` (183 rows,
63 countries) and `east-latin.json` (162 rows, 42 countries). They were given the row format, a list of countries and
one instruction about difficulty: make the messages that are *not* payments (codes, declines, offers, bills, balance
notices, future payments) as hard to tell from a payment as real ones are. They were told not to open the practice
library in `../world`, its results, or any parser source, and they wrote from what they know of each country's banks,
wallets, Apple Pay and Google Pay. No row is a copied message. Bank names, senders and app names are as the authors
remember them and were **not** checked: never use this folder as a list of trusted senders or packages.

386 rows are payments that should be added, 133 are messages that should not.

## The first score is the honest one

The files stayed closed until 15:55 on 23 December 2026, when both readers were run over them once, before anyone had
read a row:

| | payments added | wrong amount or side | asked in Review | silent | others added |
|---|---|---|---|---|---|
| New reader, Android | 355 of 386 (92 %) | 2 | 24 | 5 | 2 of 133 |
| Version 1.0.8, Android | 79 of 386 (20 %) | 2 | 213 | 92 | 2 of 133 |
| New reader, iPhone texts | 209 of 242 (86 %) | 1 | 30 | 2 | 1 of 98 |
| Version 1.0.8, iPhone texts | 57 of 242 (24 %) | 2 | 131 | 52 | 0 of 98 |

After that run the misses were read and most of them fixed, so **every later score is a practice score** and proves only
that nothing has got worse. `../holdout-world-floors.json` holds that later score as a floor, checked by
`node --js-regexp-modifiers scripts/parser-global-eval/world/run.cjs --holdout --gate`.

For a new honest number, write a new set the same way and run it once before reading it. Do not extend this one.

## What it cannot show

These are realistic invented messages, not messages banks sent. A bank may word its alerts in a way none of the authors
thought of. Say "92 % of 386 unseen, realistic payments from 150 countries", never "92 % of all banks".
