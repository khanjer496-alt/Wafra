# Balance-chain template induction

29 November 2026, branch `feat/1.0.2-template-induction` (from
`feat/1.0.2-teach-once`). Code: `src/lib/template-induction.ts` (pure),
`src/lib/template-induction-runtime.ts` (sessions, persistence), an
`'induced'` status in `src/lib/private-alert-formats.ts`. Measurement:
`scripts/parser-global-eval/induction-eval.cjs` over
`scripts/parser-global-eval/synthetic-histories.cjs` and PR #304's held-out
layouts. Tests: `scripts/test/template-induction.test.js`.

## The idea in one paragraph

A bank that prints a running balance proves its own format. Across one
account's time-ordered messages, the figure `a` and the figure `b` with
`b(n) = b(n-1) − a(n)` (or `+ a(n)`), exact to the minor unit, are the amount
and the balance, whatever language the rest of the message is in. Wafra
already keeps the phone's messages in memory while it imports them, so it can
check this arithmetic itself, learn the layout, and add the next message in
that layout automatically, with the same "Auto-added — check" marker and
Undo as teach once. No word is read, nothing leaves the phone, and nothing
in the past is added silently.

## Algorithm

### 1. Templates (no words understood)

Each message goes through the learned-format tokeniser
(`inspectLearnedSourceForInduction` in `learned-alert-formats.ts`). Money
figures become `$` slots with their single exact reading (currency, minor
units, an explicit `+`/`−` sign), dates `D`, times `T`, numbers `#`, masked
tails `M`, references `A`. Fixed words and punctuation become keyed digests
(HMAC with the private-format device key, truncated to 12 hex digits).

Messages from one sender that differ only in one run of tokens are the same
template with a payee gap `G`. The run may hold digits (`A101 MARKET`, a
phone number) but no money, date or time, and both sides of it keep at least
two fixed words. The payee is read verbatim from the gap.

### 2. Roles by arithmetic

An account is a sender plus the digits of its masked tail (`*4821`,
`x4821`, `•••• 4821`). Senderless iPhone History needs a masked tail: without
one, every bank would be one account.

For a message and its account's previous message, every (amount slot `i`,
sign `g`, balance slot `j`, previous balance slot `k`) with
`V[j] = P[k] + g·V[i]` in one currency is a closure.

A debit is symmetric: `a + b = P` also reads with `a` and `b` swapped. So a
closure is only a candidate. It is confirmed when the *next* message closes
its own chain on slot `j` of this one, which proves `j` is the balance. A
confirmed (template, account, amount slot, sign) is one proof. Two different
(slot, sign) pairs that both confirm prove nothing.

Other evidence:

- a message whose known balance slot did not move although it names an
  amount (a decline, a hold notice, a summary) marks its template
  non-posting;
- a re-delivered identical message is ignored;
- a message at or before the sender's last observed time only finds its
  template, so re-scans never count twice;
- a rule-booked message, or the person's confirmation, labels the slot whose
  value equals its amount (amount and direction);
- an explicit `+`/`−` on a figure labels its direction (never its amount).

### 3. Direction: sign is a constraint, not a direction

A falling balance is money out on a bank account, but a card that prints its
running total (Korean 누적, "Your balance is now $…") rises when money goes
out. So each proof says `direction(template) = sign × polarity(account)`.
The solver walks the graph of templates and accounts from the anchors
(rule-booked messages, the person's answers, explicit signs). One anchor
fixes a whole connected bank: one confirmed purchase makes the salary and
ATM templates of the same account known, and a purchase template shared by a
debit card and a credit card fixes both cards' polarity. Any inconsistent
constraint marks the component conflicted and nothing in it auto-adds.

Without an anchor, the direction is a guess: the majority of movements is
money out (true for bank accounts and cards alike). Guesses only pre-fill.

### 4. Trust ladder

| State | Meaning | Effect |
|---|---|---|
| `trusted` | one amount slot, ≥ K proofs (chain proofs + rule/person labels), direction anchored, no contradiction | an `'induced'` private format is made; a later exact match auto-adds |
| `prefill` | proven amount, fewer proofs or a guessed direction | Possible card pre-filled; "This amount and direction match the change in this account's balance" when not guessed |
| `conflict` | two slots, both signs in one account, or an inconsistent component | vetoes every learned auto-add of that layout (taught ones too) |
| `non-posting` | the balance did not move | same veto |
| `blocked` | undo, deletion or correction of an induced row, or "Not a transaction" | never auto-adds, never admits to Review again |

**K = 3** (see Results). A trusted template that later conflicts loses its
induced format (`retired`) and is blocked.

### 5. Composition

Rules first, unchanged. Then learned formats: a taught or induced format's
exact match is added through the existing `privateAlertFormatPosting`, after
a **balance veto** (`session.vetoes`): the message is linked to its account's
last message without keeping it; a balance that did not move, or moved the
other way or by another figure than this template always does, keeps it in
Review. Then Possible: a template whose balances proved its amount counts as
bank context for `admitPossibleTransaction` (`balanceProven`), so a bank in a
language no grammar knows still reaches the person; every code, promotion,
link and chat refusal still applies.

An induced format is made "as of" the newest message of the pass that proved
it. Only a message received after that auto-adds; the pass's own messages
stay as Possible items, pre-filled, and Review offers them together: **"Add
all 37 from PKOBP"** (`useProvenPossibleBatch`), never silently.

Where it runs: Android `scanInbox` (inbox, delivery buffer and bank-app
pushes noted during the pass, replayed in time order at the end), iPhone
History (`loadIosHistorySession`) and iPhone local capture
(`parseLocalMessageRecordPossible`, one message per pass). Parser-version
repair passes never learn. A closed-app Android wake reads the existing
device key and never creates one, and writes its evidence through the same
encrypted disk write as its rows.

### Changes to the private-format engine (extended, not duplicated)

- `'induced'` status: sealed like the others; an exact match auto-adds only
  when received after the format was made (`INDUCED_CLOCK_SKEW_MS`).
- Arithmetic grounding: the money reader need not place the second figure
  (a balance in an unsupported language); the amount must still be one
  explicit reading of the text, exactly once, not an aggregate. Through the
  issued (capability) match only, `ai-alert-source-contract.ts` treats that
  figure as the amount and the others as balance, resolves a shared symbol
  (`$`) to the currency the format learned, and does not read an "available
  limit" that moves with the amount as a credit limit. Statement totals,
  minimum due and dates still refuse.
- References that are not masked tails are varying slots in an induced
  format (balance proofs span many messages); tails stay pinned.
- A numeric date is read in the one order (DMY/MDY) that puts it on the day
  the message arrived.
- Several stored formats that read a message the same way (a taught format
  and the induced one of the same layout) no longer cancel each other; the
  person's wins. Formats that disagree still give nothing.
- Leading lower-case words of a payee gap stay fixed words of the format
  ("imelipwa kwa NAIVAS"), so a different verb beside the payee is not read
  as the same layout.

### Storage and privacy

`AppState.templateInduction` lives in the encrypted state like the private
formats. It holds keyed digests, slot counts, proof counters and, per
account, the last message's figures in minor units (needed to close the next
link). No message text, words, payees, tails or dates. It is excluded from
backups, emptied on restore, erased with "forget all formats" (the digests
use the same device key), and bounded (96 templates, 64 accounts, 64
senders). Message text is held in memory for the length of one pass only.

## Measurement

`bash scripts/test/build.sh && node scripts/parser-global-eval/induction-eval.cjs [--k N] [--seed N] [--per-history] [--gate]`

Histories, all fictional, from public layouts:

- **languages**: 16 banks in Polish, Greek, Indonesian, Vietnamese (signed
  and worded), Swahili (M-Pesa), Thai, Korean (a card whose total rises),
  Hebrew, German, Turkish, English (US card, UK push), Spanish, Russian,
  Portuguese; 20–200 messages each, 1,527 messages, 1,465 transactions,
  with codes, promotions, declines, balance notices and 12% of transactions
  that never produce a message;
- **adversarial**: 7 senders: two untailed accounts with round figures, fees
  (balance falls by amount + fee), one layout both ways with no sign, holds
  then postings plus declines with a balance plus monthly statement totals,
  foreign-currency purchases and reversals, a cashback wallet with an exact
  running total that is not money, re-deliveries plus SMS-and-push of the
  same payment; 755 messages;
- **held-out**: every labelled transaction row of PR #304 (68 usable)
  replayed as 10 messages of its own layout, amount varied and, where the
  row prints one (15 rows), the balance recomputed.

Each message goes through the real seams in the app's order. A simulated
person confirms every Possible transaction that is real (one tap, which also
teaches and labels) and answers "Not a transaction" otherwise. Counts are per
transaction event, so a double booking shows. *Live* = messages arrive one
by one; *history* = a whole history imported at once.

### Results (seed 7, K = 3)

Automatic = added with no tap on that message (rules, induced or taught).

| Android SMS | rules + teach once (baseline) | + induction | label-free (no person) |
|---|---:|---:|---:|
| languages: automatic | 45.2% | **78.8%** | 16.6% |
| languages: taps | 677 | **292** | 0 |
| languages: never shown | 126 | **18** | – |
| adversarial: automatic | 35.5% | **70.6%** | 0% |
| adversarial: wrong money | **5** (teach once) | **0** | 0 |
| held-out: automatic | 72.8% | 74.9% | 46.0% |
| wrong money / junk added | 0 / 0 (5 adversarial) | **0 / 0** | 0 / 0 |

| iPhone History | baseline | + induction |
|---|---:|---:|
| languages | 35.8% | 53.4% |
| adversarial | 20.3% (5 wrong) | 46.7% (0 wrong) |
| held-out | 42.8% | 43.8% |

Messages from a sender until a template is trusted: median 12 on Android
languages (min 3), 4 on held-out layouts (where the first tap anchors it).
History import (no person): batch offers only where a rule anchors the bank
(37 transactions from 2 senders, 0 wrong); otherwise everything waits for
one tap, after which the bank's other layouts follow.

The five baseline wrong rows are a real teach-once hole: a layout whose
words are the same for money in and out ("Kwota 240,98 PLN. Saldo …"),
taught once as a debit, then adds credits as debits. The balance veto now
stops that on every path, for taught formats too.

### K

| K | Android languages automatic | adversarial automatic | wrong money (all groups, both paths) | median messages to trust |
|---|---:|---:|---:|---:|
| 1 | 61.6% | 51.3% | 0 | 5 |
| 2 | 79.5% | 71.4% | 0 | 9 |
| 3 | 78.8% | 70.6% | 0 | 12 |
| 4 | 77.4% | 69.8% | 0 | 17 |

No K produced wrong money on these sets: the safety comes from the structure
(confirmation one message later, the conflict and flat rules, the veto), not
from K. K = 1 is worse because it trusts layouts before a contradiction can
show, and they are then retired. K = 2 and 3 are equal within noise. **K = 3
is chosen**: one more independent confirmation for three more messages, as
margin against arithmetic coincidences the synthetic set under-represents.

### What label-free can and cannot do

The arithmetic proves the amount with no words. It cannot prove direction on
its own: polarity (bank account or card total) needs one anchor per bank. On
these histories the majority guess was right for 837 of 842 pre-fills, but
the misses are exactly the dangerous cases (a cashback wallet whose exact
running total is not money, a savings account that mostly receives). So
guesses pre-fill and never post. Measured: label-free adds only what rules
anchor (16.6%); one tap per bank, not per layout, unlocks the rest.

## Failure modes and limits

- **Sign-only layouts** (Vietcombank `-150.000VND … SD …`, Revolut `+£`):
  the same words both ways. Direction is known per message, but a private
  format fixes one direction, so these stay one tap each (132 taps in the VN
  history). Next step: a sign literal in the format.
- **No balance**: nothing to prove; teach once and rule labels (3 labels
  make a layout trusted) cover it.
- **Fees in the balance** (amount + fee): no single figure closes the chain;
  such withdrawals are never proven (66 missed in the adversarial fee bank).
- **Holds**: the hold moves an available balance and is booked; its posting
  shows a flat balance and is not. A hold that is released without a
  message stays booked (marked "Auto-added — check").
- **Statement totals** that equal the net change since the last message
  would prove themselves in a bank that sends no per-transaction messages.
- **Money-reader misreads** (`*4821 22,34 PLN` read as one grouped figure)
  never close a chain, so they are never proven, but they are not fixed.
- **Shared symbols**: `$` in an induced format is read as the ledger's
  currency, as the existing country packs do.
- **Unsupported Possible gate**: Russian alerts from a numeric sender never
  reach Review until their balances prove a layout; the first messages of
  such a bank are still missed (18 left).
- **Two accounts without tails** interleave and mostly gap; they learn
  slowly but never wrongly in the adversarial set.
- **The Android inbox is read newest first**, so the in-pass veto links a
  message to the stored last message, which may be older than another new
  one; a wrong predecessor can only veto (Review), never post.
- Synthetic histories are one author's reconstruction of public formats.
  Real variety is larger; per-market claims need consented data.

## Conflicts expected with the other 1.0.2 branches

Merging #306/#307/#308 into `feat/1.0.2-logos-default`: this branch touches
the same files as #308 (`auto-import.ts`, `ios-history-import.ts`,
`local-message-record.ts`, `private-alert-formats.ts`,
`private-alert-format-runtime.ts`, `possible-transaction.ts`,
`possible-transaction-card.tsx`, `review-alerts.tsx`, `store.tsx`, `i18n.ts`,
`scripts/test/run.sh`, `teach-once.test.js`) and so must land after it.
#307's grammar packs change parser files: the iOS background parser
(`WafraBackgroundParser.js`, `.meta.json`, `ios-background-parser-source.generated.ts`)
will conflict and must be regenerated after the merge
(`node scripts/generate-ios-background-parser.cjs`), and `run.sh`'s
`EXPECTED_SUITES` count must be re-added.
