# Shared format library

The Android internal-test build requires Play Integrity and hardware-backed
key enrollment for writes. The 10-phone auto-add threshold counts matching
votes from independently verified physical test phones. Other enrolled
keys can support Review suggestions. The prototype policy and measurements
below describe the earlier build.

In the sealed Android replay with 10 simulated verified contributors, first
transactions auto-added 111/134 (82.8%) versus 68/134 (50.7%) without the
library. Across the replay, 1,164/1,333 auto-added (87.3%) versus 1,109/1,333
(83.2%). There were 52 auto-add-eligible layouts and 430 library additions,
with zero wrong or junk library entries. Live attestation and the physical
cohort require a separate internal Play test.


29 November 2026, branch `feat/1.0.2-format-library` (from
`feat/1.0.2-logos-default`). Owner-approved. Code: `src/lib/format-library.ts`
(pure: skeletons, sealing, matching, the device store),
`src/lib/format-library-runtime.ts` (hooks, background contribution and
fetch), the Worker in `format-library-server/`. Measurement:
`scripts/parser-global-eval/library-eval.cjs`. Tests:
`scripts/test/format-library.test.js` (with the PII suite) and
`format-library-server/test/`.

## The idea in one paragraph

Teach once and balance-chain induction (`docs/design/template-induction.md`)
learn a bank's layout on one phone, from that phone's own messages. The next
person with the same bank starts from zero. The library shares the one thing
those proofs produce that is not personal: the **empty layout** (a skeleton of
fixed bank wording and typed slots) plus which slot is the amount, which is
the balance and which way the money goes. When at least N unrelated phones
proved the identical skeleton locally, the server publishes it; a phone that
hears from that sender downloads it and adds the first matching message
automatically, marked "Auto-added — check", through the same posting path and
the same vetoes as a taught format. No message, amount, name or merchant ever
leaves a phone, and a skeleton held by fewer than N phones is unreadable even
to the server.

## 1. The pattern (what can leave the phone)

A pattern is built on the phone from a message whose layout the phone has
**proved** (section 3), using the same tokeniser as induction
(`inspectLearnedSourceForInduction`):

| Token | Meaning |
|---|---|
| `w` + 12 hex | a fixed word or punctuation mark: `SHA-256("wafra-format-library-v1\0literal\0" + text)`, first 12 hex digits. The same on every phone (template induction uses a device-keyed digest instead, which cannot be compared between phones). |
| `$` | a money figure (amount, balance, fee) |
| `D` `T` | a date, a time |
| `#` | a number (reference, phone number, count) |
| `M` | a masked card or account tail (`*4821`) |
| `A` | an alphanumeric code (`TXN8F3K2`, `A101`) |
| `G` | the payee gap: the one run of words that varies between messages of the layout (merchant, payer) |
| `N` | a greeting name: the words after "Dear", "عزيزي", "Sayın"… up to the next comma or colon |

Plus: `s` = `SHA-256("wafra-format-library-v1\0sender\0" + market + "\0" + sender)`
(the normalised sender ID, never a phone number or e-mail address), `m` =
market (two letters), `c` = currency, `a` = ordinal of the amount `$`, `b` =
ordinal of the balance `$` or −1, `d` = `debit` or `credit`, `k` = proof kind
(`balance` or `taught`). The pattern's id is SHA-256 of its canonical JSON.

What makes a token a literal: the phone saw the **identical** public skeleton
in at least **3** of the person's own proved messages from that sender
(`LIBRARY_STATIC_MIN`). Anything that varied between them is already a slot
(`G`), so a merchant or payer that changes is never a literal. A phone refuses
to build a pattern at all when:

- the sender is absent (iPhone History), a phone number (7+ digits) or an
  e-mail address;
- the message holds an IBAN, an e-mail address or a link, even inside a slot;
- the market is the UAE or Saudi launch market (the shipping rules own them);
- fewer than two fixed words remain, or the skeleton is longer than 120 tokens.

What a literal can still be: a word that was the same in all of one person's
messages, for example their own name printed without a greeting ("AHMED
KHAN: Purchase of …"). The phone cannot tell that word from bank boilerplate
in an unknown language. Section 2 is what keeps such a word from ever being
read.

## 2. Threshold sealing: the server cannot read a skeleton held by fewer than N phones

Each contribution is sealed so that the server can open a pattern only after
it holds N contributions of the identical pattern (the STAR construction,
"Distributed Secret Sharing for Private Threshold Aggregation Reporting",
without the randomness server):

- `key = SHA-256("wafra-fl-key\0" + canonical)`; the pattern is encrypted with
  AES-256-GCM under `key`, nonce = first 12 bytes of
  `SHA-256("wafra-fl-nonce\0" + canonical)`, AAD = the tag (convergent: every
  phone with the same pattern produces the same `box`).
- `key` is split with Shamir's scheme over GF(2⁸) (polynomial 0x11B), byte by
  byte, threshold N. The polynomial's coefficients are derived from the
  pattern (`SHA-256("wafra-fl-coef\0" + j + "\0" + canonical)`), so every
  phone holding it shares one polynomial; each phone evaluates it at its own
  random point x ∈ 1…255 (kept for the install).
- The server receives `tag` (the pattern id), `stag` (SHA-256 of the
  skeleton alone: `{v, s, m, c, t}`, without direction or slots), `s`, `m`,
  `d`, the share (x, y) and `box`.

With fewer than N shares the key is information-theoretically hidden, so a
pattern that is unique to one person (because it contains their name, an
account nickname, anything personal) is never decrypted and is deleted after
30 days. Limit: `tag` is an unkeyed hash, so someone who already knows a
bank's exact layout can confirm a guessed name by hashing guesses. An
oblivious PRF for the tag (STAR's randomness server) would close that; it is
not built.

## 3. Where proofs come from (contribution)

The library never creates a proof; it only records ones the phone already
made. At the end of every capture pass the induction session hands its
in-memory messages and readings to the library observer
(`setTemplateInductionLibraryObserver`, `template-induction-runtime.ts`):

- **balance**: the message's template is `trusted` by balance-chain induction
  (K = 2 chain proofs, direction anchored, no contradiction) and its direction
  is not a guess;
- **taught**: the message was booked with a reading that a format the person
  taught in Review also gives (teach once), and its template has no
  contradiction (`conflict`, `non-posting`, `blocked`). A layout that prints a
  balance is contributed only through a balance proof, because only the
  balance can show that one wording is used for money in and out.

Each observation adds 1 to that pattern's count in the phone's encrypted
`AppState.formatLibrary.pending` (public digests only; no text). At 3 the
pattern is queued; the queue is sent in the background at most once a day.
Built-in rules, AI pre-fills and the Teach screen's validated formats never
contribute.

## 4. Anti-poisoning

The threat is a scammer who uploads a fake "you received" pattern so that his
spoofed SMS adds money that never arrived. Layers, in order:

1. **N independent phones.** A pattern is published only when distinct
   contributors reach N = **3** for a debit pattern and N = **5** for a credit
   pattern (a credit is the scam direction and the rarer one). The threshold
   seal makes this cryptographic, not only a counter.
2. **Anonymous anti-sybil** (attestation is not available in this app yet,
   see below). A contributor is a random 128-bit install id, stored on the
   phone; the server keeps only an HMAC of it. A contributor counts toward
   publication only after it has existed for 72 hours, and the N contributors
   must come from at least 2 different networks (HMAC of the IPv4 /16 or IPv6
   /32 and of the Cloudflare ASN; no address is stored). Each contributor may
   send 20 contributions and 20 demotions per day; Cloudflare rate limiters
   cap each address before any database work.
3. **Reading conflict.** If anyone contributes the same skeleton with another
   reading (same `stag`, another tag: the other direction, or the amount and
   balance slots swapped), neither is published, and a published one is
   revoked. A flipped copy of a real bank's debit layout therefore blocks
   itself. Both sides must be established (a contributor past the 72-hour
   gate, or a published row), so one unaged request cannot block a real
   layout; one patient install can, which fails closed (Review). A junk box
   under a real tag forms its own vote group and cannot block the honest
   one (`format-library-server/README.md`).
4. **Trust threshold and "Checking".** The seal opens at N, but the server
   publishes only at N + 2 (debit 5, credit 7) when every contributor is
   under 7 days old or they span fewer than 3 networks, and it reports `n`,
   the distinct trusted contributors. On the phone a pattern with n < 10 adds
   its row with the proof engine's "Checking" mark (`checking:` format,
   `ADD_FIRST_CHECK_AFTER`), and only if the layout prints a balance; one
   without a balance waits in Review. The phone keeps each open check
   (pattern id, time, money, its own template id; no text) and settles it
   from its own evidence at the end of every capture pass: confirmed when its
   template is trusted here (balance proofs with an anchor) in the same
   direction; removed, tombstoned and reported (the proof engine's planner
   path) when the template here reads the other way, even by the majority
   guess, contradicts itself, or the pattern was demoted or revoked. Every
   library row, Checking or not, is watched: a contradiction demotes its
   pattern. iPhone capture does not yet carry these outcomes, so there a
   little-proven pattern waits in Review.
5. **Demotion votes.** A phone that sees a downloaded pattern contradicted
   (its balance did not move or moved the other way, or the person undid or
   corrected a row it added) demotes it locally at once and sends a demotion.
   Two distinct demoters revoke a pattern on the server; the next fetch drops
   it everywhere. A malicious demoter can only send a bank's messages back to
   Review (fails closed).
6. **Same sender only.** A downloaded pattern applies only to a message from
   the same normalised sender ID in the same market. It never applies to a
   senderless message (most iPhone History), Wafra's own transport labels
   (the iPhone notification and automation lanes), a sender with a space (a
   contact name), a phone-number or e-mail sender, or the UAE and Saudi
   launch markets. A payee gap may absorb at most 6 tokens on the receiving
   phone, so a status word cannot hide in it.
8. **Fail closed on the phone.** If the person's own formats exist but the
   device key cannot be read, no library pattern stands in for them. With
   "Share anonymous message patterns" off or in Private Mode, downloaded
   patterns stop matching too, because revocations no longer arrive.
7. **Every existing veto first.** Library matches enter through the private
   format path *after* the shipping rules and the person's own formats, and
   post only through `privateAlertFormatPosting`: codes, future dates,
   declines, refund scams, instalments, card repayments, the pinned ledger
   currency, the unverified-sender credit rule and the balance veto all apply
   unchanged.

**Attestation.** Play Integrity needs a Google Cloud project, a verdict
decoded on the server with Google credentials and a native module; App Attest
needs a native module and Apple key handling. Neither exists in this app
today and neither can be added without a native build, so 1.0.2 uses layer 2
instead. Its limits, honestly: one person with several phones on two
networks, patient for 72 hours, can still reach N. They then still need a
pattern that passes every local veto and a spoofed SMS from the bank's own
sender ID, which today's rules would also read. The Worker accepts an
optional `att` field and ignores it; adding verification there is the next
step (`format-library-server/README.md`).

## 5. Trust ladder on the phone

| State | Source | Effect |
|---|---|---|
| new | a layout no proof or library pattern covers | Review, as today |
| proved | proved locally (induction, teach once) **or** published by the library from 10+ phones | auto-adds, "Auto-added — check" |
| checking | published from fewer than 10 phones, and the layout prints a balance | added at once marked "Checking"; this phone's own evidence confirms or removes it |
| demoted | any local contradiction: a balance veto, an undo, a deletion or a correction of a row it added, or its template read the other way here | back to Review at once and for good on this phone; a demotion vote is sent |

A library match is issued like a taught format's (`lb_` + pattern id): the
balance veto checks it from the second message of the account on, exactly as
it checks a taught format, and a veto demotes it.

## 6. Server (`format-library-server/`)

A separate Cloudflare Worker, `wafra-format-library`, with its own D1
database (`wafra-format-library`). It shares nothing with `wafra-relay`.

- `POST /v1/contribute` `{v, tag, stag, s, m, d, k, x, y, box, cid}` → `{status: 'pending'|'published'|'revoked'}`
- `POST /v1/demote` `{v, tag, cid, reason: 'balance'|'correction'}` → `{status}`
- `GET /v1/patterns?p=ab,3f,…` (up to 64 two-hex prefixes of `s`) → `{patterns: [...], revoked: [tag, ...]}`; cacheable for an hour.

The phone fetches by **2-hex prefix** of each sender key it has messages
from, so the server sees buckets, not banks (with a few thousand senders
each bucket holds many). A phone that has heard from no sender yet asks for
its market's whole list (capped at 2000), so its very first messages can
match. Honest limits: `s`, `m`, `d`, `tag` and `stag` travel in clear next to
the HMAC'd install id, so the server can see which sender keys one install
contributes for (bank sender IDs are public, and contact names with a space
are refused) and confirm a guessed layout; published patterns are not
signed, so the phone trusts the Worker to have applied the threshold. Contributions and demotions carry no device
identifier other than the install id the server HMACs. Unpublished patterns
and their votes are deleted after 30 days; contributor rows after 90 days of
inactivity. Request bodies are never logged.

## 7. App

- `formatLibrary` in the encrypted `AppState`: pending counts, ids already
  sent, downloaded patterns, demoted ids, queued demotions, the public keys of
  the senders heard from, last fetch. It is excluded from backups and a
  restore keeps this phone's own; "Erase all data" erases it and the install
  secret. A row a library pattern added never labels this phone's own
  induction (another phone's claim must not become this phone's evidence).
- Settings → "Share anonymous message patterns", **on by default** (owner
  decision, 29 Nov 2026). Off, or Private Mode, sends nothing and stops
  fetching; downloaded patterns stay usable until cleared. This differs from
  the older opt-in "Help other Wafra users with this bank"
  (`docs/shared-alert-formats.md`), which sends wording, not sealed
  skeletons, and keeps its own consent.
- Contribution and fetch run from the foreground hook, at most once a day,
  15 s timeout, every failure silent.
- **Not wired to a URL in this branch.** `FORMAT_LIBRARY_URL` is empty until
  this branch is merged and released; with no URL nothing is fetched or sent.

## 8. Measurement

`bash scripts/test/build.sh && node scripts/parser-global-eval/library-eval.cjs --gate [--corpus <dir> --sealed]`

Every history (one bank as one phone sees it) is lived through by 6 other
simulated people (other seeds; for row corpora, every labelled row as a
10-message history of its layout with amounts varied per person). They use
the shipping seams (rules, teach once with one tap per Possible card,
balance induction) and the real library observer; their sealed
contributions go to a simulated server with the Worker's rules (threshold
seal, N = 3/5, reading conflict). The new person is measured alone and with
the library seeded only from the others. *First message* = the person's first
transaction message of that history; *pattern known* = messages a published
pattern fits. The sealed set `holdout-fresh-2` (323 rows, from the
`feat/1.0.2-autoadd` commit 7d3db265) was run with aggregates only; its rows
were never read.

### Results (29 Nov 2026, seed 7, 6 contributors, after the proof-engine merge)

Six contributors means every published pattern has n < 10, so every library
row is a "Checking" row and only layouts that print a balance add at all.

| Android SMS | first message alone → library | first 5 | all messages | pattern known: auto-added | wrong money / junk (library) |
|---|---:|---:|---:|---:|---:|
| languages (16 banks) | 31.3% → **68.8%** | 38.8% → 73.8% | 70.2% → 78.2% | 86.9% of 1,143 | 0 / 0 |
| adversarial (7 senders) | 0.0% → **33.3%** | 33.3% → 40.0% | 45.6% → 51.5% | 69.4% of 297 | 0 / 0 |
| dev rows | 71.1% → 71.1% | 89.8% → 89.8% | 92.2% → 92.2% | 91.4% of 290 (rules already) | 0 / 0 |
| holdout rows | 50.9% → 50.9% | 74.2% → 74.2% | 77.1% → 77.1% | 90.0% of 130 | 0 / 0 |
| **sealed holdout-fresh-2** | 50.7% → **55.2%** | 79.0% → 80.5% | 83.2% → 84.3% | 92.2% of 580 | 0 / 0 |

What moved the sealed first-message figure (same merged tree, one rule
switched off at a time):

| Variant | first message with library | library rows | standing wrong rows, 5 aged sybils |
|---|---:|---:|---:|
| before the merge (no Checking, no N + 2) | 79.9% | 420 | – |
| merged, no Checking, no N + 2 | 82.1% | 426 | 69 |
| merged, N + 2 off | 53.7% | 60 | 0 |
| merged, Checking also without a balance | 80.6% | 420 | 47 of 69 |
| **merged, as shipped** | 53.7% | 60 | 0 |

(The variant rows predate the whole-unit fix below, which adds 1.5 points
to every figure.) The N + 2 threshold costs honest people nothing, because
they are aged and on their own networks. Almost all of the drop comes from
"Checking only with a balance": without a balance this phone has no evidence
that could ever remove a wrong row.

iPhone History is unchanged on every set (sealed 39.6% first message): it is
senderless, so by design no library pattern applies and none is contributed.
iPhone local capture with a real sender follows the Android rows.

The sealed set's "alone" configuration used to show 9 wrong rows. All of them
were simulation artefacts. A layout printing whole units only ("Rs 500", "12 €")
was given simulated amounts with a fraction the text cannot show, and the
reader booked exactly the figure printed. The proof engine's universal path
produced them in IN, and teach once in FR. `rowHistories` now keeps such
layouts at whole units, and WRONG is 0.

Poisoning (Android, the 16 non-adversarial banks as victims):

| Attack | published | library adds | wrong money | junk |
|---|---:|---:|---:|---:|
| 78 fake patterns from fewer than N phones | 0 | 0 | 0 | 0 |
| 78 scam layouts (refund, OTP, prize, release fee, links) force-published | 78 | 0 | 0 | 0 |
| a flipped copy of 16 honest layouts from 5 phones each, beside honest phones | 0 (32 conflicts) | 0 | 0 | 0 |
| residual: the same flipped copies with **no** honest phone contributing | 16 | 8 | **8** | 0 |

The residual row is the honest limit of anonymous anti-sybil: someone with
5 aged installs on two networks, and no honest contributor for that layout,
can publish a flipped copy of a bank's wording; the victim's first message
in it is read the wrong way, the second is vetoed by the balance and the
pattern is demoted and voted down. Attestation (section 4) and a higher
credit threshold for layouts with few contributors are the fixes.

### What stands between this and 99%

- **iPhone History** has no sender, so it gains nothing; only local capture
  (with sender) and Android benefit.
- **Layouts nobody can contribute**: messages the Possible gate never shows
  (so no one teaches them), layouts with a second figure but no running
  balance (an available limit, a fee) which teach once may not share, and
  sign-only layouts (one wording both ways) which are never shared.
- **Credits need 5 phones**: a bank's rarer credit layouts publish late.
- **Rules misses on the new person's own first message** before any library
  exists for a new bank: the first 5–6 people of every bank still teach.
- These are synthetic histories by one author; real variety is larger.

