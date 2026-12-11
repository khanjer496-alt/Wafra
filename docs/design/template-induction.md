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
| `trusted` | one amount slot, ≥ K balance (chain) proofs, direction anchored, no contradiction; rule or person labels anchor direction but never count as proofs | an `'induced'` private format is made; a strictly later exact match whose own balance closes auto-adds |
| `prefill` | proven amount, fewer proofs or a guessed direction | Possible card pre-filled; "This amount and direction match the change in this account's balance" when not guessed |
| `conflict` | two slots, both signs in one account, or an inconsistent component | vetoes every learned auto-add of that layout (taught ones too) |
| `non-posting` | the balance did not move | same veto |
| `blocked` | undo, deletion or correction of a row a learned format added (taught or induced), "Forget" on the Teach screen, or "Not a transaction" | never auto-adds, never admits to Review again; the format id is remembered so the layout is never induced again |

**K = 2** (see Results). A trusted template that later conflicts loses its
induced format (`retired`) and is blocked. When the person already has a
taught or Teach-screen format for the layout, the template is first linked
to it; undoing one of its rows then blocks the template and removes the
induced twin with it.

### 5. Composition

Rules first, unchanged. Then learned formats: a taught or induced format's
exact match is added through the existing `privateAlertFormatPosting`, after
a **balance veto** (`session.vetoes`): the message is linked to its account's
last stored message without keeping it.

- An **induced** format posts only when *this* message's balance closes
  against that message with the sign the template always has. A gap, a first
  or older message, or a pass that read several messages of the account (whose
  stored head is then stale) stays in Review. It fails closed: no evidence, a
  retired session or no key is Review. The template must be trusted at that
  moment, the format's amount and direction must be the template's own proven
  reading of this message, the account must have its own proof with that sign
  (one layout on a bank account and on a card whose total rises: the card's
  direction is unknown until its own balances prove it), and the figure that
  closes must be the proven balance slot. When a taught and an induced format
  agree on a message, the posting carries the person's format id and the
  induced proof (so it fails closed too, and undoing it removes both).
- A **taught** format keeps teach once's behaviour and is stopped only by a
  conflicting layout, a balance that did not move, or one that moved the
  other way. That closes the teach-once hole below; the automatic share rises
  in every group, and the held-out set is unchanged. Then Possible: a template whose balances proved its amount counts as
bank context for `admitPossibleTransaction` (`balanceProven`), so a bank in a
language no grammar knows still reaches the person; every code, promotion,
link and chat refusal still applies.

An induced format is made "as of" the newest message of the pass that proved
it. Only a strictly later message auto-adds; the pass's own messages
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
formats. It holds keyed digests, slot counts, proof counters, the ids of
linked and forgotten formats, message timestamps (each template's, account's
and sender's latest) and, per account, the last message's figures in minor
units (the amount and balance, needed to close the next link: the ledger
holds the same figures). No message text, words, payees or tail digits. It is excluded from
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

### Results (seed 7, K = 2)

Automatic = added with no tap on that message (rules, induced or taught).

| Android SMS | rules + teach once (baseline) | + induction | label-free (no person) |
|---|---:|---:|---:|
| languages: automatic | 45.2% | **78.0%** | 16.7% |
| languages: taps | 677 | **305** | 0 |
| languages: never shown | 126 | **18** | – |
| adversarial: automatic | 35.5% | **58.4%** | 0% |
| adversarial: wrong money | **5** (teach once) | **0** | 0 |
| held-out: automatic | 72.8% | 72.8% | 46.0% |
| wrong money / junk added, all groups | 5 / 0 | **0 / 0** | 0 / 0 |

| iPhone History | baseline | + induction |
|---|---:|---:|
| languages | 35.8% | 52.7% |
| adversarial | 20.3% (5 wrong) | 34.5% (0 wrong) |
| held-out | 42.8% | 42.8% |

A second seed (11; 1,848 + 596 messages) gives Android languages 26.8% →
about 75%, adversarial 46.3% (7 wrong) → 56% (0 wrong), and 0 wrong money or
junk on every path.

Per bank (Android, languages): induction carries Polish, Greek, Vietnamese
(worded), M-Pesa, Hebrew, the US card whose balance rises on purchases and
Russian (which the Possible gate alone never showed: 113 missed → 5) after
the first one-tap anchor; German and Turkish "available limit" alerts mix
taught and induced posts (Turkish: 0 → 53 automatic, because the induced
twin supplies the proven amount the taught format cannot ground). Spanish
and Portuguese stay teach-once territory. Signed-only Vietnamese still needs
a tap each (see limits).

Messages from a sender until a template is trusted: median 11 (min 4).
Held-out layouts (PR #304): no change; their 15 balance rows are already
read by the rules, and the rest have no balance. History import with no
person: batch offers only where a rule anchors the bank (37 transactions from
2 senders, 0 wrong); otherwise the bank waits for one tap, after which its
other layouts follow.

The five baseline wrong rows are a real teach-once hole: a layout whose
words are the same for money in and out ("Kwota 240,98 PLN. Saldo …"),
taught once as a debit, then adds credits as debits. The balance veto now
stops that on every path.

### Combined with #306–#309 (`feat/1.0.2-logos-default`, seed 7, K = 2)

After the merge the rules read far more (#307's language packs), so the
baseline rises and induction adds less on top; the hard requirement holds on
every path: 0 wrong money, 0 junk, no new double booking, no wrong batch offer.

| | Android baseline | Android + induction | iPhone baseline | iPhone + induction |
|---|---:|---:|---:|---:|
| languages: automatic | 45.7% | **76.5%** | 41.9% | **63.5%** |
| languages: never shown | 13 | 13 | 13 | 13 |
| adversarial: automatic | 61.5% (**5 wrong**) | 60.9% (0 wrong) | 46.4% (**5 wrong**) | 37.1% (0 wrong) |
| adversarial: never shown | 108 | 63 | 108 | 108 |
| held-out: automatic | 93.5% | 93.5% | 66.6% | 66.6% |
| wrong money / junk added | 5 / 0 | **0 / 0** | 5 / 0 | **0 / 0** |

On the adversarial senders the balance veto removes the five wrong teach-once
rows and also holds some right ones (a layout that reads both ways): those
go to Review (one tap), none is lost. History import offers 49 transactions
from 3 senders as a batch, 0 wrong. The parser held-out floors
(`floors.json`, `holdout-floors.json`) and the teach-once gate are unchanged.

### K

K = number of confirmed balance proofs (each confirmed one message later).
Android SMS, seed 7:

| K | languages automatic | adversarial automatic | wrong money | median messages to trust |
|---|---:|---:|---:|---:|
| 1 | 79.4% | 59.8% | 0 | 9 |
| **2** | **78.0%** | **58.4%** | **0** | **11** |
| 3 | 76.7% | 57.0% | 0 | 21 |
| 4 | 76.4% | 56.0% | 0 | 16 |

No K produced wrong money on these sets: safety comes from the structure
(confirmation one message later, the conflict and flat rules, the per-message
closure for induced posts), not from K. **K = 2 is chosen**: one closure can
be a coincidence (two untailed accounts, round figures); a second
independent one costs a few points against K = 1 and a few messages, while
K = 3 and 4 cost more messages for no measured safety gain.

### What label-free can and cannot do

The arithmetic proves the amount with no words. It cannot prove direction on
its own: polarity (bank account or card total) needs one anchor per bank. On
these histories the majority guess was right for 837 of 842 pre-fills, but
the misses are exactly the dangerous cases (a cashback wallet whose exact
running total is not money, a savings account that mostly receives). So
guesses pre-fill and never post. Measured: label-free adds only what rules
anchor (16.7%); one tap per bank, not per layout, unlocks the rest.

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
- **Unsupported Possible gate**: Russian alerts from a numeric sender reach
  Review only once their balances prove a layout; the first messages of such
  a bank are still missed (18 left overall).
- **Older History after live capture**: a message at or before a sender's
  newest observed time adds no proof, so an iPhone History import of older
  messages after live capture of that sender learns nothing (safe, slower).
- **Induced formats look like taught ones** on the Teach screen (listed as
  saved formats); forgetting one there blocks its layout.
- **Gaps cost induced posts**: a transaction with no message breaks the
  chain, so the next message goes to Review once, then the chain resumes.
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
