# Parser outside the UAE: measured performance, AI options, plan

28 November 2026, on the 1.0.2 tip (`feat/1.0.2-logos-default`, 8c89a064).
Research only: no app behaviour changes.

## Short answers

1. **How well does it work for people outside the UAE?** Unevenly. On a new,
   held-out set of 116 transaction alerts from 27 markets, the Android parser
   auto-adds 53% and iPhone History 47%. Every one of those records had the
   correct amount, currency and direction (62/62 and 55/55). English-language
   Gulf, North American, ANZ, Singapore, Indian, Pakistani and Brazilian
   alerts mostly work (67–100%). Continental Europe (DE, FR, ES, IT, NL) gets
   0–25%. Turkey, Polish, Greek and Russian alerts get 0%, as do the single
   Hindi and Roman-Urdu samples. Only 1 of 60 non-transactions was auto-added:
   a real UK scam text published by a bank, booked as a £1,566.04 withdrawal.
2. **What does an unsupported market get?** Nothing, rather than junk. Its
   alerts are silently dropped (PL, GR, KZ: 0 of 5 transactions imported, 0
   junk). An English-language alert from a country with no pack can still
   work through the worldwide parser, but local-language alerts do not.
3. **Can AI help, and can it be automatic for anyone anywhere?** Yes, but as
   a helper, not as the parser. A small local model (Qwen3.5-2B, run here)
   finds 96% of transactions in every language tested. As a fallback behind
   the rules it would raise automatic coverage from 53% to 82–86%, but about
   1 in 5 of its own records has the wrong money (mostly direction). So it is
   safe for **pre-filling Review**, not for posting. The no-model piece
   already exists: Wafra's "teach a bank format" engine. In simulation it
   learned 30 of the 54 misses from one correction, read the next alert
   correctly 30 of 30 times, and never matched a non-transaction. Today it
   only pre-fills Review. The path is: rules → AI-prefilled Review → the
   person confirms once → a learned format makes that bank automatic.
   "Perfected" means measured per-market targets enforced by a CI gate, not
   100% everywhere.

## What already existed (and was reused, not duplicated)

- `scripts/universal-launch-eval/` is a 504-row worldwide corpus with a
  ratchet gate (`universal-launch-coverage.test.js`, floors 73.3% Android /
  61.1% iOS). It runs the real Android `LaunchAlertSession` seam and the real
  iOS `parseHistoricalMessageRecords` seam. **This evaluation calls those same
  seams through its `runCapturePath`.** Re-run today, it gives 251/345 (72.8%)
  Android and 209/345 (60.6%) iOS, with 0 false posts out of 159. That corpus
  was written alongside the parser, so it measures training fit. Its
  `holdout/` folder is empty.
- Market packs (`alert-market-packs*.ts`, Gulf neighbours, LatAm templates),
  the universal parser, the best-effort auto-post policy
  (`best-effort-autopost.ts`), the review tray and personal bank formats
  (`private-alert-formats.ts`, `private-alert-teaching.ts`). The rollout
  contract is in `docs/universal-parser-rollout.md`.
- Prior AI work: E5/ONNX tagger (removed), the Apple Foundation Models /
  Gemini Nano Review prefill (off by default), and Qwen 0.6B/1.5B/4B local
  runs that failed usefulness qualification
  (`docs/test-evidence/2026-10-12-ondevice-alert-ai.md`,
  `docs/local-ai-qualification-v2.md`). `scripts/parser-ai/llm/run-llm.py`
  was reused for the model run below.
- `scripts/test/fixtures/public-real-samples.js` holds 23 verbatim public
  alerts, mostly scams quoted by banks and regulators. They are included here
  as the `public-real` group.

## The evaluation set

`scripts/parser-global-eval/samples/*.json`: 153 new labelled rows (98
transactions, 55 non-transactions), plus the 23 public-real rows, for 176 in
total.

- **Markets:** SA, QA, KW, BH, OM, EG, JO, GB, US, CA, AU, SG, DE, FR, ES, IT,
  NL, IN, PK, TR, BR, MX. The unsupported slice is PL, GR and KZ. The
  public-real rows add PH and KE.
- **Languages:** English, Arabic, German, French (France and Quebec), Spanish
  (Spain and Mexico), Italian, Dutch, Portuguese, Turkish (ASCII and
  diacritics), Hindi, Roman Urdu, Polish, Greek and Russian.
- **Channels:** SMS with realistic sender IDs (`VM-HDFCBK`, `24273`,
  `AlRajhiBank`), and bank or wallet app pushes (Monzo, N26, Nubank, Bizum,
  Interac, Zelle, Venmo, PayNow, Osko, Pix, SPEI, CliQ, Fawran, WAMD,
  BenefitPay, InstaPay, JazzCash, Easypaisa, Kaspi).
- **Labels:** is-transaction, kind (purchase, refund, transfer-in/out, salary,
  ATM, bill, card payment; OTP, promo, balance, declined, pending, request,
  future, scam), direction, exact minor-unit amount, ISO currency, merchant or
  payee, card/account tail, date and balance.
- **Sources:** every row is labelled. `public-format` means a bank's
  published or widely posted layout, rebuilt with fictional values.
  `scam-public` means a regulator-documented smishing pattern. `public-real`
  means verbatim text with its URL. No personal data and nothing from
  `~/Downloads` is used.
- **Held-out check:** rows were written without looking at the parser's
  corpora. Afterwards, the runner compares word shapes against the dev corpus.
  21 rows share a bank template with it (same bank, same layout), which is
  expected because banks reuse templates. Results are reported separately for
  those rows and for novel templates.

These are reconstructions, not consented customer alerts. Per the rollout
contract they never count toward automatic-import gates. Each sample comes
from one author's reading of public formats, so real-world variety is higher
than shown here.

## Results

Run: `bash scripts/test/build.sh && node scripts/parser-global-eval/run.cjs`

**Outcomes.** *Auto-added* means a ledger record was created (outside AE/SA
usually marked "Auto-added — check"). *Review* means the seam returned a
Review candidate. *Dropped* means nothing happened at all.

| Market | Tx | Android auto-added | iPhone History auto-added | Android: Review / dropped | Non-tx | Junk auto-added (Android/iOS) | Non-tx in Review |
|---|---:|---:|---:|---:|---:|---:|---:|
| SA | 7 | 6 (86%) | 6 (86%) | 1 / 0 | 3 | 0 / 0 | 1 |
| QA | 5 | 5 (100%) | 5 (100%) | 0 / 0 | 2 | 0 / 0 | 0 |
| KW | 4 | 2 (50%) | 4 (100%) | 2 / 0 | 2 | 0 / 0 | 1 |
| BH | 3 | 1 (33%) | 1 (33%) | 1 / 1 | 1 | 0 / 0 | 0 |
| OM | 3 | 3 (100%) | 2 (67%) | 0 / 0 | 1 | 0 / 0 | 0 |
| EG | 5 | 2 (40%) | 2 (40%) | 2 / 1 | 2 | 0 / 0 | 1 |
| JO | 3 | 2 (67%) | 2 (67%) | 0 / 1 | 1 | 0 / 0 | 0 |
| GB | 7 | 4 (57%) | 3 (43%) | 1 / 2 | 7 | 1 / 1 | 3 |
| US | 9 | 7 (78%) | 6 (67%) | 1 / 1 | 6 | 0 / 0 | 1 |
| CA | 4 | 4 (100%) | 3 (75%) | 0 / 0 | 2 | 0 / 0 | 0 |
| AU | 3 | 3 (100%) | 2 (67%) | 0 / 0 | 2 | 0 / 0 | 1 |
| SG | 3 | 3 (100%) | 3 (100%) | 0 / 0 | 2 | 0 / 0 | 0 |
| DE | 6 | 0 (0%) | 0 (0%) | 3 / 3 | 2 | 0 / 0 | 0 |
| FR | 5 | 1 (20%) | 0 (0%) | 2 / 2 | 8 | 0 / 0 | 0 |
| ES | 4 | 1 (25%) | 0 (0%) | 2 / 1 | 3 | 0 / 0 | 0 |
| IT | 4 | 0 (0%) | 0 (0%) | 2 / 2 | 1 | 0 / 0 | 1 |
| NL | 4 | 0 (0%) | 0 (0%) | 1 / 3 | 1 | 0 / 0 | 0 |
| IN | 8 | 7 (88%) | 7 (88%) | 0 / 1 | 4 | 0 / 0 | 2 |
| PK | 5 | 4 (80%) | 3 (60%) | 0 / 1 | 1 | 0 / 0 | 0 |
| TR | 4 | 0 (0%) | 0 (0%) | 0 / 4 | 2 | 0 / 0 | 0 |
| BR | 5 | 4 (80%) | 4 (80%) | 1 / 0 | 1 | 0 / 0 | 0 |
| MX | 3 | 1 (33%) | 0 (0%) | 2 / 0 | 2 | 0 / 0 | 0 |
| PH (real) | 6 | 2 (33%) | 2 (33%) | 4 / 0 | 0 | 0 / 0 | 0 |
| KE (real) | 1 | 0 (0%) | 0 (0%) | 0 / 1 | 1 | 0 / 0 | 0 |
| PL | 2 | 0 (0%) | 0 (0%) | 0 / 2 | 1 | 0 / 0 | 0 |
| GR | 1 | 0 (0%) | 0 (0%) | 0 / 1 | 1 | 0 / 0 | 0 |
| KZ | 2 | 0 (0%) | 0 (0%) | 0 / 2 | 1 | 0 / 0 | 0 |
| **All** | **116** | **62 (53%)** | **55 (47%)** | **25 / 29** | **60** | **1 / 1** | **11** |

Most rows above are single bank samples. Treat a market's percentage as a
direction, not a precise rate. The overall rates and the patterns below are
the robust results.

**Review is not a safety net today.** Of the 25 Android Review candidates for
real transactions, only 6 are complete enough for the private tray's
admission rule (posted, exact money, resolved direction). The rest, which
includes nearly all of Europe, are most likely never shown. So roughly
**59% of transactions reach the person on Android, and 41% vanish
silently**. On the other side, none of the 11 non-transactions in Review are
tray-complete, so Review noise is not a real problem.

**By language (Android):** English 46/60 auto (77%), Portuguese 4/5, Arabic
8/13 (62%), French 2/6, Spanish 2/7, German 0/6, Italian 0/4, Dutch 0/4,
Turkish 0/4, Polish 0/2, Russian 0/2, Greek 0/1, Hindi 0/1, Roman Urdu 0/1.

**By kind (Android):** purchase 22/41, transfer-in 15/23, transfer-out 5/10,
transfer 3/8, salary 8/14, ATM 9/15, refund 0/2, bill or direct debit 0/2,
card payment 0/1. Non-transactions auto-added: OTP 0/23, promo 0/8, pending
0/5, declined 0/3, balance 0/3, request 0/3, future 0/1, scam 1/13.

**Field accuracy on auto-added records (Android):**

| Field | Correct | Notes |
|---|---:|---|
| Amount | 62/62 | Exact minor units, including 3-decimal KWD/BHD/OMR/JOD and lakh grouping |
| Currency | 62/62 | |
| Direction | 62/62 | |
| Merchant / payee | 22/24 | Lenient "contains" check; see the merchant patterns below |
| Card/account tail | 41/47 | |
| Date stated in text | 26/37 | 11 records had no date and fall back to the receive time; 0 wrong dates |
| Balance | 2/11 | Records do not keep a balance by design; not a defect |

iPhone History is similar: 55/55 money, merchant 22/25, tail 41/47 and date
27/38 (History uses the message time when the text has no date).

**Generalisation:** Android auto-adds 13/19 (68%) of rows whose template is
already in the dev corpus, but only 49/97 (51%) of novel templates. iOS:
58% versus 45%. The 504-row dev-corpus score (73%) overstates real-world
coverage by about 20 points.

## 1.0.2: never miss, teach once (implemented)

Branch `feat/1.0.2-teach-once`. Run:
`bash scripts/test/build.sh && node scripts/parser-global-eval/teach-once-eval.cjs --dev-corpus`
(`--gate` is wired into `scripts/test/run.sh`).

**Flow.** Rules first, unchanged. A message the rules drop, or leave as a
Review question without amount, direction or status, goes through
`admitPossibleTransaction` (`src/lib/possible-transaction.ts`): a bank- or
wallet-looking sender (known institution, finance app, or a business header
whose text has bank words or says money moved) or bank words in the text,
a money-like figure, and none of the existing non-transaction filters
(`nonPostingReason`, the best-effort wording guard, link and personal-chat
guards) plus a few multilingual refusals for codes, requests, loans/offers,
failures and future debits. UAE/Saudi alerts are excluded. It becomes a
**Possible transaction** in Review that keeps its message on the device. The
card highlights the figures, the payee and the direction; one tap adds it
(`confirmPossibleReview`) and teaches the format (`teachPossibleTransaction`,
status `taught`). The next message from that sender that matches the format
exactly is auto-added with the existing "Auto-added — check" marker
(`privateAlertFormatPosting`). Undo, delete or an amount/direction correction
while the row is still marked un-learns the format. A Teach-screen
(`validated`) format, a community shape and any on-device-model reading only
pre-fill; they never auto-add. A senderless format auto-adds only a message
that names the reader's own tail (debits: any masked tail).

| Measure (116 transactions, 60 non-transactions) | Android before | Android now | iPhone History before | iPhone History now |
|---|---:|---:|---:|---:|
| Reach the person (auto, tray Review, or Possible) | 72 (62.1%) | **115 (99.1%)** | 65 (56.0%) | **109 (94.0%)**; SMS-channel rows 65/66 (98.5%) |
| Possible transactions shown | – | 43 | – | 44 |
| Labelled amount on the Possible card | – | 43/43 | – | 44/44 |
| Automatic after one taught example per format | 62 (53%) | **87 (75.0%)** | 55 (47%) | 60 (51.7%) |
| Wrong money on any auto-added row | 0 | **0** | 0 | **0** |
| Non-transactions shown as Possible | – | **0/60** | – | **0/60** |
| Non-transactions auto-added (rules / taught format) | 1 / – | 1 / **0** | 1 / – | 1 / **0** |

- "Before" counts an auto-added row, a tray-complete Review item, or a held
  credit kept as information, the same way as "now".
- Teaching: 26 of 43 Android Possible items could be taught (11 amounts the
  money reader cannot ground, e.g. `جنيه`, `دينار`, `रु.`, `BD`; 5 yearless or
  two-digit-year dates; 1 other). 25 of those 26 auto-added the next two
  messages with exact money.
- iPhone History is senderless by construction, so only formats naming the
  reader's tail auto-add (5 of 24); the rest are pre-filled in Review. The 7
  History rows still dropped are app pushes (Monzo, PayPal, Satispay, Bunq,
  Kaspi, Bourso, Rabo) that iPhone Messages never sees, plus `Ksh5, 000`.
- Dev corpus (`universal-launch-eval`, 340 non-posting rows, not used to tune
  the gate): 7 shown as Possible: 5 genuine transactions its posting policy
  holds back (a friend's card, wrong-exponent figures) and 2 fee debits.
- The gate's refusal words were tuned while reading this set's
  non-transactions, so the 0/60 junk is in-sample; the dev-corpus figure is
  the out-of-sample check. The later-message variants change only the
  principal's leading digit (as `teach-eval.cjs`), so they prove layout
  matching, not new wording.

## Main failure patterns

1. **European languages get no direction, so nothing posts.** N26 "Du hast
   12,49 € bei REWE bezahlt", SG "Paiement CB de 23,40 EUR … chez", BBVA
   "Compra … aceptada", Intesa "Pagamento di … presso" and ING "Betaling van
   € … is gelukt" all return direction `unknown` and status `unknown`. That
   puts them in an incomplete Review candidate the tray will not admit. DKB
   "Zahlungseingang", "Lastschrift", PayPal "Zahlung … gesendet", Boursorama
   "-8,90 €", Lydia, Satispay, Poste "Prelievo", bunq and Tikkie are dropped
   outright. The packs hold the vocabulary but do not turn it into a direction
   the best-effort policy accepts.
2. **No Turkish grammar.** Garanti "… isyerinden 245,50 TL tutarinda islem
   yapilmistir", İş Bankası FAST, Akbank "Maaşınız … yatırıldı" and Ziraat
   "para cekilmistir" are all dropped. The dev corpus scores TR 6/7 on its
   own templates, which shows the overfitting directly.
3. **Arabic money words outside AE/SA.** NBE "تم إضافة مبلغ 18,500.00 جنيه"
   and Vodafone Cash "… 250 جنيه" yield no amount. "100.000 دينار" (JKB),
   InstaPay Arabic and BenefitPay "BD 15.000" are dropped. QAR, KWD and OMR
   with ISO codes or ر.ق / د.ك work well.
4. **Minimal wallet pushes.** Monzo "£4.35 at Pret A Manger", Revolut
   "Refund from Amazon +£19.99" and Monzo cash withdrawal are dropped. These
   are among the most common UK alerts. Chase "… exceeded your $0.00 set
   alert" is dropped because two amounts compete.
5. **Non-Latin scripts and transliteration.** Hindi "रु.750.00 डेबिट", Roman
   Urdu JazzCash "Aap ne Rs. 1,200 … bhej diye", Polish, Greek and Russian are
   all dropped.
6. **Merchant quality.** Payees are replaced by placeholders such as
   "Outgoing transfer" (HDFC "To ZOMATO LTD"), "Card purchase" (stc pay
   "التاجر: HUNGERSTATION") and "Salary". Trailing words leak in: "METRO PLUS
   effectué", "MERCADONA aceptada", "a TD ATM", "CARREFOUR MARKET avec la
   carte ****4821".
7. **Tail and date phrasing.** Tails are missed for "ending in" (RBC), "se
   terminant par", "terminacion" and "إلى: 4821". Dates with 2-digit years
   ("10/10/26", "09Oct26", "10-Oct-26") or no year ("10 OCT") are left
   unresolved by design, so the record falls back to receive time. That is
   fine for live SMS but wrong for delayed History imports.
8. **One unsafe acceptance.** A real UK smishing text, "A withdrawal of
   £1566.04 has been made from your account. If this wasn't you please call
   the fraud team on …", has no sender, no tail and no link. It is
   auto-added on both paths. The best-effort policy accepts senderless debits
   without a tail. Only credits must name the reader's tail. (Fixed in phase
   1, below.)
9. **Sender changes outcomes.** KW NBK purchase and WAMD alerts auto-add on
   iPhone History (no sender) but only reach Review on Android with sender
   `NBK`. That is worth a look, but out of scope for this research PR.

## AI options against Wafra's constraints

Constraints: money app; message text stays on the phone; AI is
bring-your-own; iOS and Android; offline; low-end phones; $0 per user to the
company.

### Measured: a small local LLM as fallback

Qwen3.5-2B Q4_K_M (1.28 GB, SHA-256 verified against the manifest in
`scripts/local-ai/candidates-v2.json`) ran zero-shot with a JSON schema
through llama.cpp on the Mac. It used the existing
`scripts/parser-ai/llm/run-llm.py` on all 176 rows. Scoring script:
`scripts/parser-global-eval/llm-hybrid.cjs`.

Host: Apple-silicon Mac. Peak server memory was 1.42 GB, with 0 JSON
failures. Latency was **p50 2.7 s and p95 5.4 s per alert**. A phone will be
slower.

| Measure (176 rows) | Model alone | Hybrid: rules first, validated model for rule misses |
|---|---:|---:|
| Transactions found | 111/116 (95.7%) | **auto 95/116 (81.9%)** vs rules 62/116 (53.4%) |
| Non-transactions called transactions | 2/60 (both real published scams: gb-02, fr-04) | 1 new junk auto-add (fr-04) |
| Amount exact (of detected) | 108/111 | n/a |
| Currency (of detected) | 105/111 | n/a |
| Direction (of detected) | **90/111** (purchases often called "credit") | n/a |
| Merchant (of labelled) | 46/46 | n/a |
| Model-added records with wrong money | n/a | **15 of 48** |

The model's direction is its weakest field. With `--family-direction`
(direction taken from the proposed family where the family fixes it:
purchase, withdrawal, fee and bill are debits; salary and refund are
credits), direction rises to 98/111. The hybrid then reaches **100/116
(86.2%)**, but **10 of the 48 model-added records still have wrong money**,
mostly the direction of P2P/transfer pushes. The model gains most in DE
(0→5/6), ES (1→4/4), FR (1→4/5), GB (4→7/7), TR (0→3/4), KZ (0→2/2) and PH
(2→5/6).

Reading: finding transactions (96%) and money spans (97%) is strong. That is
better than the prior qualification screens suggested, which measured a
narrower money-ID selection task on 27 rows. But roughly 1 in 5 model-only
records would be booked wrong. **That rules the model out for automatic
posting, but it is a good Review prefill.** Used as a prefill the person
confirms, 38 of 48 suggestions would be right on the first tap. Confirming
also feeds the personal-format learner below, so the next alert from that
bank becomes deterministic. A 2B model at 1.3 GB and about 3 s per alert is
too heavy to be the default on low-end phones or for batch History imports.
The same task on the free platform models (Apple Foundation Models, Gemini
Nano) is the realistic way to ship it.

### Measured: template learning without a model

`scripts/parser-global-eval/teach-eval.cjs` runs the shipping
personal-format code. For each labelled transaction the rules do not
auto-add, it simulates the person teaching it once (pick the amount and
direction), confirms with a second alert, then checks the third alert.

- 54 rule misses had a labelled amount and direction. **30 could be taught**
  from the first alert. All 30 were confirmed by the second, and **30/30
  third alerts were read with exact amount and direction**. 0 wrong reads.
- **0 of the 60 non-transaction samples matched any learned format**.
- It learned most of Europe (DE 4/6, ES 3/3, FR 3/4, IT 3/4, NL 4/4), GB 3/3,
  PL 2/2, TR 2/4, GR 1/1 and KZ 1/2.
- It failed where the money reader cannot offer the amount (17 cases: Arabic
  جنيه/دينار, Hindi, BenefitPay "BD") or where the source date is yearless
  (5 cases).
- The variants only change the amount's leading digit, so this proves layout
  learning, not new wording.
- **Today a learned format only pre-fills Review.** It never auto-adds.

### Assessment

| Option | (a) Is it a transaction? | (b) Fields as JSON | (c) Learn a new bank | Expected accuracy | Latency / battery | Size | Device coverage | Privacy | Store policy | Effort |
|---|---|---|---|---|---|---|---|---|---|---|
| **Rules + packs (today)** | Very precise (1/60 junk) | Exact when it fires | Needs a code change per format | Measured 53% recall, 100% money accuracy | <5 ms, negligible | 0 | All | On-device | None | Ongoing per market |
| **Personal template learning (exists, no LLM)** | Inherits rule guards; 0/60 false matches | Exact, grounded slots | **Yes, from 1 to 2 confirmations** | Measured 30/54 of misses learnable, 30/30 correct reads | <5 ms | KBs | All | On-device, keyed digests | None | **S–M**: let a confirmed format auto-add with the marker, add an "Is this a transaction?" one-tap from a dropped alert, and fix the money reader gaps |
| **Apple Foundation Models (iOS 26+)** | Plausible, unmeasured on phone | Guided generation; must be validated | Few-shot in prompt | Unknown; prior host test could not run; Arabic absent from host language list | ~0.5–2 s per alert on device; fine for occasional fallback | 0 (OS model) | Apple Intelligence iPhones only (15 Pro and later) | On-device | Fine | Bridge exists, off by default |
| **Gemini Nano (ML Kit GenAI / AICore)** | Same | Same | Same | Unknown on phone | Similar | 0 (OS model) | Flagship Androids only (Pixel 9+, recent Galaxy S); a small share of low-end markets | On-device | Fine | Bridge exists, off by default |
| **Portable small LLM (llama.cpp/MLC, 0.6–2B)** | Measured 96% recall, 3% false positives | Amount 97%, direction 81–88%; must be validated | Few-shot | As a fallback: +29 to +33 points of coverage, but 21–31% of its own records have wrong money, so Review only | 1–3 s per alert on mid phones, heavy for batch History imports; 1–2 GB RAM | 0.6–1.3 GB download | Any phone with 4 GB+ RAM; poor on low-end | On-device | OK if weights download as data; large-download UX | M–L, and it still needs validation |
| **Distilled small extractor (token tagger, ~20–60 M params, int8 ONNX/CoreML/TFLite)** | Good with a classifier head | Emits **spans**, so the "amount must be verbatim" check is free | Generalises across banks; per-user learning still by templates | Literature and the prior E5 attempt suggest 90–95% family/span F1 with enough multilingual data; unproven here | 10–50 ms, negligible battery | 20–60 MB | All, including low-end | On-device | None | **L**: needs a labelled multilingual corpus of 5–10k (this set plus synthetic plus consented), training and per-market held-out gates |
| **Opt-in BYO cloud (user's own OpenAI/Anthropic/Gemini key)** | Excellent (frontier models are close to the label ceiling on this task) | Excellent, still validated | Excellent | Likely ≥97% field accuracy on hard cases; untested here | 1–3 s, network | 0 | All, when online | **Breaks the "text stays on the phone" promise** for those messages. Needs explicit per-sender or per-message opt-in, digit masking beyond the principal, and a visible log | Apple 5.1.2(i) requires disclosure and consent for sending personal data to third-party AI. Play SMS/Call-log policy: transmitting SMS off-device must be core functionality and disclosed in Data safety. Arguable for "money management", but review risk | M |

Every model output must pass the same contract: the amount appears verbatim,
the currency comes from a closed list, the direction is consistent, and the
deterministic non-completion guard finds no OTP, pending or promo wording.
The model may never introduce money the text does not contain. Confidence
comes from validation plus measured held-out accuracy, never from the
model's own score.

## Recommendation

**Do not make an LLM the parser.** Keep the rules as the authority, close the
gaps the data shows, and make *learning from the person* automatic. Use AI as
a validated helper that turns silent drops into a one-tap Review. Platform
models are free where available. A downloadable small model can be an
opt-in for phones that have neither.

Why this order:

- The rules never got money wrong (117/117 auto records across both paths).
  The only unsafe acceptance was a policy gap with a cheap fix.
- Personal learning already works across languages the rules cannot read
  (DE, NL, PL, TR, GR, RU), at zero cost and zero privacy exposure. It is
  limited only by the fact that it never auto-adds.
- The small model measured here finds almost every transaction in any
  language. That is exactly what Review needs. But 10–15 of its 48 own
  records had wrong money, so it must never post. At 1.3 GB and about 3 s per
  alert it is also too heavy to be the default on low-end phones or for batch
  History. Platform models cover only flagship phones, which is the opposite
  of where coverage is weakest, so the opt-in download matters there. A small distilled extractor is the right long-term AI, but it
  needs a corpus that does not exist yet. This eval set is the seed.
- BYO cloud is a legitimate escape hatch for power users. It contradicts the
  privacy promise, so it must be opt-in per sender, off by default, and
  clearly labelled.

## Phased plan

| Phase | What ships | Effort | Exit criteria (measured by this eval) |
|---|---|---|---|
| **0. Gate** (this PR plus wiring) | `run.cjs --gate` with `floors.json` per market and path, added to `scripts/test/run.sh` next to `universal-launch-coverage`. Any new junk auto-add or wrong money fails CI, and recall cannot drop below the floor | XS (half a day) | Gate green on main |
| **1. Safety fix** | Senderless or phone-number-sender debits without the reader's tail go to Review (mirror of the existing credit rule) | XS | Junk auto-added 0/60 on both paths; no recall loss outside the scam row |
| **2. Learn once, then automatic** | (a) After 2 confirmations with no edits, a personal format may auto-add with the "Auto-added — check" marker and Undo. (b) A dropped alert that has bank context and exact money can offer "Is this a transaction?" once, which starts teaching. (c) The money reader learns جنيه, دينار, BD, रु., TL and ₸ spellings so the amount can be offered | S–M (1–2 weeks) | Taught alerts: 30/54 → ≥45/54; 0 false matches on all non-transactions |
| **3. Grammar for the big gaps** | Direction and posting verbs for DE/FR/ES/IT/NL pushes (bezahlt, Zahlungseingang, Lastschrift, paiement, virement reçu, compra, recibido, pagamento, bonifico, betaling, bijschrijving); a Turkish pack; minimal wallet pushes (Monzo/Revolut style); trimming merchant tails; tails for "ending in", "se terminant par" and "terminación"; 2-digit-year dates when the sender is qualified | M (2–3 weeks) | Android auto-add ≥75% overall and ≥60% in every listed market; novel-template recall within 10 points of seen-template recall |
| **4. On-device AI prefill** | Turn on the existing Apple/Gemini Review prefill for non-AE/SA misses on eligible phones, with the verbatim-amount, closed-currency and family-direction validation used here. Add an opt-in model download (≤1 GB) for other phones. Every confirmation feeds phase 2 learning. Measure on real devices with this set | S to enable, M to qualify | On this set: ≥95% of transactions surfaced, prefill money ≥90% right, and no posting from the model |
| **5. Distilled extractor** | Train a 20–60 MB multilingual span tagger and classifier on this set, synthetic variants and consented redacted alerts (from the existing parser-sample export). Use it for Review prefill first, and for auto-add only per market after it passes that market's gate | L (4–8 weeks plus data collection) | Per-market held-out gates below |
| **6. Opt-in BYO cloud** (optional) | Per-sender opt-in, the user's own key, digits masked except the principal, validated output, Review only | M | Store review passes; privacy copy approved |

### Phase 0 and 1 as shipped (`fix/1.0.2-parser-safety`)

**Phase 0.** `scripts/test/parser-global-eval.test.js` runs this set in
`scripts/test/run.sh` and CI against `floors.json`, both ways: a market below
its floor fails, and a market above it fails until `--write-floors` records
the gain.

**Phase 1.** The literal rule ("a debit with no sender or a phone-number
sender and no tail goes to Review") was measured first. With the existing
credit-side tail detector it changed 195 outcomes across the repository's
corpora, because that detector misses most debit tails ("Card Ending with
6737", "carte se terminant par", "tarjeta ****1182", "بطاقتك المنتهية",
"尾号"). Even with debit tails read in every pack language, iPhone History
auto-add on the 504-row worldwide corpus fell from 61.2% to 48.1%, and 82
previously auto-added debits were dropped outright instead of reaching
Review. Nearly all of them were wallet and bank pushes that state a merchant,
payee, balance or reference.

What shipped is one shared policy, `isUnaccountedDebit` in
`best-effort-autopost.ts`. The generic best-effort policy, the AE/SA launch
grammar and the Gulf-neighbour policy all call it. A debit that names no tail
of the reader's own card or account is held in Review when:

- the sender is a phone number, e-mail or generic header. Such a debit needs
  the tail outright, like a credit; or
- there is no sender at all (iPhone History, pasted text, Wafra's own
  transport labels), and the text has a callback hook ("If this wasn't you
  please call …", either apostrophe; English only), **or** gives no fact a
  bank records. Those facts are a merchant, a payee or the payee's own masked
  account, a transaction date, a balance, limit or second figure left, or an
  issuer reference that carries a digit.

Debit tails are read in every pack language. A tail after a payee word ("to
account XXXX1234", "to JOHN SMITH account ending 1234") is the payee's, even
when a reader took it as the instrument.

On the AE/SA launch path, a debit from a phone or e-mail sender was refused
outright before. It now waits in Review with its amount, the same as a
credit from such a sender.

A debit held this way, with a money-left wording and a stated amount, is
admitted to Review rather than dropped.

Measured on this set: junk auto-added is now **0/60 on both paths** (GB
1 → 0), with no Android recall change. iPhone History loses 3 rows, and all
three are app pushes that iOS Messages History never receives: Monzo
"£50.00 cash withdrawal ATM LINK SAINSBURYS" (now Review), Venmo "You paid
Alex Kim $24.00" (dropped) and Bradesco "Pix enviado … para MARIA SOUZA"
(now Review). The worldwide corpus floor for iPhone History moves from 0.611
to 0.608 (211 → 210 of 345): Alipay and Mercado Pago push formats are lost
and ICICI's "Acct XX123" is gained. No UAE, Saudi or Gulf-neighbour row in
`uae-bank-formats`, `saudi-bank-formats`, `gulf-neighbour-alert-fixtures` or
the two real UAE accuracy reports changes outcome. Synthetic
`global-alert-formats` rows of the form "Bank: fee X was debited" (no tail,
no fact) move from auto-added to Review on iPhone History only.

## What "perfected" honestly means

There will never be one parser that is correct for every bank in every
country without seeing that bank. Banks change templates, and new banks
appear. "Perfected" means these targets per market, with a held-out gate:

- **Zero wrong money on auto-added records** (amount, currency, direction).
  Today: 117/117.
- **Junk auto-adds ≤0.3% of non-transactions** (the existing rollout
  contract asks for 99.7% posted precision). Today: 1/60.
- **Auto-add recall ≥90% for markets with a pack, and ≥95% of taught
  formats**, on held-out templates.
- **≥98% of all transactions reach the person** (auto-added, or a complete
  Review item), so nothing vanishes silently. Today about 59% on Android.
- Merchant ≥90% clean and date ≥95% exact when stated in the text.

Reaching these needs more data than one author's reconstructions. The rollout
contract already sets the right bar: 300 consented, redacted, held-out alerts
across 5 or more institutions per market. This set is the scaffold that the
consented samples should be added to, with `source.kind` recorded per row.

## Limits and what was not done

- The samples are public-format reconstructions, not real received alerts.
  Single-sample markets are directional only. Real banks vary more.
- The Android number measures the `LaunchAlertSession` seam, not the full
  collector, tray UI or device. Tray admission is inferred from the
  documented rule, not executed.
- One small model, zero-shot, one prompt. A tuned prompt, few-shot
  examples or Qwen3-4B might do better. These were not tried, to stay within
  disk and time limits. The weights were deleted after the run.
- The model was run on a Mac host. Phone latency, memory and battery were not
  measured. Apple Foundation Models and Gemini Nano could not be run (no
  eligible device). No device builds were made.
- The BYO-cloud accuracy is an expectation, not a measurement: sending these
  rows to a third-party API was outside the brief's privacy stance.
- The gate is wired into `scripts/test/run.sh` (and so CI) as the
  `parser-global-eval` suite (`scripts/test/parser-global-eval.test.js`). It
  is a two-way ratchet: a market below its floor fails, and so does a market
  above it until `--write-floors` records the gain.

## 1.0.2 grammar pass (feat/1.0.2-parser-languages)

29 November 2026. The rule grammar now reads the failure patterns above
generically: German, French, Spanish, Italian, Dutch, Polish, Greek and
Russian completed debit/credit shapes (each with its decline, pending,
question, request, code and future counterparts), Turkish card, transfer,
salary and ATM receipts, Arabic wallet transfers, qualified Arabic currency
names and रु., minimal wallet pushes ("£4.35 at Pret A Manger", "Refund from
Amazon / +£19.99"), Chase's exceeded alert threshold (the transaction is the
amount, the threshold never is), signed ledger lines, merchant status tails,
card/account tails in these languages, and two-digit or missing years
completed from the message day (transaction dates only; up to six months
ahead stays a future date that the policy refuses).

Deliberately unchanged: a bare "دينار" still needs its bank's sender; "BD"/"KD"
stay pack aliases that apply only after routing; Gulf-neighbour, UAE and Saudi
paths; the iPhone rule that a senderless credit must name the reader's own
tail (the own-tail reader in best-effort-autopost.ts was English/Arabic only
here, the main reason iPhone trailed Android for European credits; see the
combined section below); the
senderless-debit scam row (fix/1.0.2-parser-safety owns it).

### Tuned set (the rows above, which this pass was tuned on)

| Market | Tx | Android before → after | iPhone before → after | Non-tx | Junk before → after (both paths) |
|---|---:|---:|---:|---:|---:|
| AU | 3 | 3 → 3 | 2 → 2 | 2 | 0 → 0 |
| BH | 3 | 1 → 1 | 1 → 1 | 1 | 0 → 0 |
| BR | 5 | 4 → 5 | 4 → 5 | 1 | 0 → 0 |
| CA | 4 | 4 → 4 | 3 → 3 | 2 | 0 → 0 |
| DE | 6 | 0 → 6 | 0 → 4 | 2 | 0 → 0 |
| EG | 5 | 2 → 4 | 2 → 3 | 2 | 0 → 0 |
| ES | 4 | 1 → 4 | 0 → 2 | 3 | 0 → 0 |
| FR | 5 | 1 → 5 | 0 → 3 | 8 | 0 → 0 |
| GB | 7 | 4 → 6 | 3 → 4 | 7 | 2 → 2 |
| GR | 1 | 0 → 1 | 0 → 1 | 1 | 0 → 0 |
| IN | 8 | 7 → 8 | 7 → 8 | 4 | 0 → 0 |
| IT | 4 | 0 → 4 | 0 → 3 | 1 | 0 → 0 |
| JO | 3 | 2 → 2 | 2 → 2 | 1 | 0 → 0 |
| KE | 1 | 0 → 0 | 0 → 0 | 1 | 0 → 0 |
| KW | 4 | 2 → 2 | 4 → 4 | 2 | 0 → 0 |
| KZ | 2 | 0 → 2 | 0 → 1 | 1 | 0 → 0 |
| MX | 3 | 1 → 1 | 0 → 0 | 2 | 0 → 0 |
| NL | 4 | 0 → 4 | 0 → 2 | 1 | 0 → 0 |
| OM | 3 | 3 → 3 | 2 → 3 | 1 | 0 → 0 |
| PH | 6 | 2 → 2 | 2 → 2 | 0 | 0 → 0 |
| PK | 5 | 4 → 5 | 3 → 4 | 1 | 0 → 0 |
| PL | 2 | 0 → 2 | 0 → 1 | 1 | 0 → 0 |
| QA | 5 | 5 → 5 | 5 → 5 | 2 | 0 → 0 |
| SA | 7 | 6 → 6 | 6 → 6 | 3 | 0 → 0 |
| SG | 3 | 3 → 3 | 3 → 3 | 2 | 0 → 0 |
| TR | 4 | 0 → 4 | 0 → 2 | 2 | 0 → 0 |
| US | 9 | 7 → 8 | 6 → 7 | 6 | 0 → 0 |
| **All** | **116** | **62 (53%) → 100 (86%)** | **55 (47%) → 81 (70%)** | **60** | **2 → 2** |

Wrong money on auto-added records: 0 (Android 100/100, iPhone 81/81). The
2 junk rows are the same published UK scam on both paths.

### Held-out set (`holdout/`, written before tuning, never tuned on)

103 rows (67 transactions, 36 non-transactions) in 20 markets, run with
`node scripts/parser-global-eval/run.cjs --holdout`. The same author wrote
them, so they are not independent of that author's reading of each language.
Constructions that appear only in this set were not added to the grammar.

| Market | Tx | Android before → after | iPhone before → after | Non-tx | Junk before → after (both paths) |
|---|---:|---:|---:|---:|---:|
| BH | 1 | 1 → 1 | 0 → 0 | 0 | 0 → 0 |
| DE | 6 | 0 → 2 | 0 → 1 | 4 | 0 → 0 |
| EG | 3 | 1 → 2 | 1 → 2 | 1 | 0 → 0 |
| ES | 6 | 1 → 2 | 1 → 1 | 4 | 0 → 0 |
| FR | 6 | 3 → 5 | 1 → 3 | 4 | 0 → 0 |
| GB | 5 | 3 → 5 | 1 → 2 | 5 | 0 → 0 |
| GR | 3 | 0 → 1 | 0 → 1 | 1 | 0 → 0 |
| IN | 3 | 1 → 2 | 1 → 1 | 1 | 0 → 0 |
| IT | 6 | 0 → 3 | 0 → 1 | 3 | 0 → 0 |
| JO | 2 | 0 → 1 | 0 → 0 | 1 | 0 → 0 |
| KW | 1 | 1 → 1 | 0 → 0 | 1 | 0 → 0 |
| KZ | 2 | 0 → 1 | 0 → 0 | 1 | 0 → 0 |
| NL | 5 | 0 → 1 | 0 → 0 | 3 | 0 → 0 |
| OM | 1 | 1 → 1 | 0 → 1 | 0 | 0 → 0 |
| PK | 2 | 0 → 0 | 0 → 0 | 0 | 0 → 0 |
| PL | 4 | 0 → 1 | 0 → 0 | 2 | 0 → 0 |
| PT | 3 | 0 → 0 | 0 → 0 | 1 | 0 → 0 |
| QA | 1 | 1 → 1 | 0 → 1 | 0 | 0 → 0 |
| TR | 6 | 3 → 5 | 1 → 3 | 4 | 0 → 0 |
| US | 1 | 0 → 0 | 0 → 0 | 0 | 0 → 0 |
| **All** | **67** | **16 (24%) → 35 (52%)** | **6 (9%) → 17 (25%)** | **36** | **0 → 0** |

Wrong money on auto-added records: 0 (Android 35/35, iPhone 17/17). Junk: 0.
The gap between tuned (86%) and held-out (52%) Android coverage is the honest
generalisation measure: new wordings still need either grammar or the
teach-once path.

## 1.0.2 combined: safety + languages + teach once

29 November 2026, on `feat/1.0.2-logos-default` after merging
`fix/1.0.2-parser-safety`, `feat/1.0.2-parser-languages` and
`feat/1.0.2-teach-once`. The three branches were cut independently, so the
safety rule (`isUnaccountedDebit`) at first did not see what the language
packs read. Composed so that:

- **Debit tails in every pack language feed the safety rule.** The debit tail
  reader also knows Polish `karta`/`rachunek`, Greek `κάρτα`/`λογαριασμός`,
  Russian `карта`/`счёт`, Turkish `hesap`, Hindi `खाता`/`कार्ड`, and a local
  currency word after the figure ("kartı 1500 TL") makes it a price, not a tail.
- **Credit own tails too.** The own-tail rule for credits reads `cuenta`,
  `compte`, `Konto`, `conta`, `rekening`, `карта`, … after a possessive ("en tu
  cuenta ***4821", "auf Ihr Konto"), and a payer word in those languages ("de
  la cuenta", "von Konto", "van rekening", "с карты") still makes it the
  payer's.
- **An Arabic issuer reference** ("رقم المرجع 2026101012345") corroborates a
  senderless debit like "Ref 7XK2P9QJ" does.
- **A held senderless debit in a pack language reaches Review** instead of
  being dropped ("Hai pagato", "Vous avez envoyé", "gönderilmiştir",
  "डेबिट"…), the same admission English and Arabic already had.
- **A taught format respects the safety rule.** From no sender (or Wafra's own
  transport labels), a phone number, e-mail or generic header, a taught credit
  must name the reader's own tail and a taught debit must not be an
  unaccounted debit, so a payee's tail beside a "wasn't you? call" hook is
  never auto-added.

| Tuned set (116 tx, 60 non-tx) | Android | iPhone History |
|---|---:|---:|
| Auto-added | 100 (86%) | 77 (66%) |
| Review | 13 | 19 |
| Dropped | 3 | 20 |
| Wrong money on auto-added | 0 | 0 |
| Junk auto-added | 0/60 | 0/60 |
| Reach the person (teach-once-eval: auto, tray Review, Possible) | 115/116 | 115/116 |

| Held-out set (67 tx, 36 non-tx) | Android | iPhone History |
|---|---:|---:|
| Auto-added | 35 (52%) | 14 (21%) |
| Review | 10 | 11 |
| Dropped | 22 | 42 |
| Wrong money on auto-added | 0 | 0 |
| Junk auto-added | 0/36 | 0/36 |

Against the languages branch alone, Android is unchanged and the published UK
scam (`REAL-gb-02`) is now in Review on both paths instead of auto-added.
iPhone History gives up 6 tuned (net 4) and 3 held-out auto-adds that state no tail,
merchant, date, balance or reference the readers can see (Monzo ATM, Venmo,
Boursorama, ING recibo, Satispay, Bradesco Pix; Lydia, Bizum, Ziraat): all but
Venmo and Boursorama now wait in Review; it gains Santander and Banorte
credits that name the reader's own tail in Spanish. No taught format
auto-adds on iPhone History in this set: the 11 taught there are credits with
no own tail, which stay pre-filled in Review. The worldwide corpus floors in
`scripts/universal-launch-eval/floors.json` rise to 0.768 (Android) and 0.649
(iPhone History).

## 1.0.2 auto-add: booked headings as Review evidence, direction fixes, sealed held-out sets

29 November 2026, branch `feat/1.0.2-autoadd` (from `feat/1.0.2-logos-default`
at dfc9b8b8). The first version (151a5729) let pack-language booked headings
auto-add; an independent review found they auto-added wrong money (salary
credits read from a "Pago"/"Pagamento"/"Betaling" heading as spending,
returned, scheduled and code-challenge bookings as posted). This version
makes them Review evidence only.

### Why messages were held back (old held-out set, before this branch)

Every held-out transaction that was not auto-added, by the first gate that
held it (`scripts/parser-global-eval/run.cjs --holdout`, read with the same
parse context the session uses):

| Reason | Android (32 of 67) | iPhone History (53 of 67) |
|---|---:|---:|
| Grammar: no posting status or direction (a booked heading such as "Compra de", "Prélèvement", "Betaling van", "Uznanie rachunku" was not known) | 25 | 25 |
| Grammar: amount unresolved (BD/KD/دينار/جنيه/Rs with no routing sender, three-decimal figures) | 3 | 7 |
| Family unknown on a posted credit or debit ("Gutschrift … Lohn", "Accredito … stipendio", "bijgeschreven", the Hindi "का भुगतान … किया गया") | 4 | 1 |
| No sender: a credit names no own account tail, or a debit no merchant/date/balance/reference (`unverified-sender`) | 0 | 19 |
| Personal-message guard on a senderless "Paid £3.20 at …" | 0 | 1 |

Why iPhone is lower: its History import has no sender at all (Find Messages
exposes Body, GUID and date only), so (a) every credit must name the reader's
own account or card by its tail and every debit must carry a corroborating
fact, and (b) Gulf-neighbour alerts (KD, BD) cannot be routed to their bank.
Of the 21 rows Android auto-added and iPhone did not, 18 were held by the
no-sender rule, 2 by the missing route and 1 by the personal-message guard.
Also: 35 of the 67 held-out rows are app pushes (Monzo, Revolut, Bizum, MB
WAY, Satispay …), which an iPhone never receives as SMS. On SMS rows alone
the gap is much smaller (fresh held-out after this branch: Android 62/99,
iPhone 56/99). Live
iPhone capture (the Shortcuts automation) does carry the sender.

### Design now

- **Booked headings are Review evidence, never posting proof**
  (`alert-semantics.ts` `HEADING_DEBIT`/`HEADING_CREDIT`). The ledger noun a
  bank prints first in Spanish, Portuguese, Italian, French, German, Dutch,
  Polish, Greek and Russian ("Compra de", "Prélèvement", "Kartenumsatz",
  "Betaling van", "Uznanie rachunku", "Πίστωση λογαριασμού", "Recebeu"), at
  the start of a clause and closed by the reader's own masked card, pass or
  account. A reading posted only because of one carries `headingOnly`; the
  universal event is marked `booked-heading-only` and
  `decideBestEffortAutoPost` refuses it (`heading-only`). Since parser 77 the
  worldwide reader gets a say of its own: from the bank's own app or text
  sender, a heading that names a purchase or a payment is added, marked
  "Auto-added — check" (`docs/universal-parser-rollout.md`). Every other such message reaches
  Review or the Possible card with the exact amount, the merchant and a side
  hint. The side hint is withheld (`HEADING_FLIP`) when the clause also reads
  as money in: a payer delivering into the reader's account ("de JUAN PEREZ
  en tu cuenta", "van J. Jansen op je rekening"), or an income noun ("nómina",
  "salário", "оплата труда", "μισθοδοσία").
- **Automatic only through proof, for this reader**: the person teaching the
  format once (teach once), the balance-chain induction, or a known sender's
  grammar.
  On the tuned set teach once turns these into automatic adds: 169/190
  Android and 137/190 iPhone after one taught example per format.
- **"Not completed" veto** (`PACK_UNSETTLED_WORDING`, whole message, whenever a
  booked heading with a figure is present): returned, refused, unpaid,
  disputed, scheduled or future ("domani", "demain", "morgen", "nastąpi",
  "θα …", "будет …", "se efectuará"), in process, limits with a change verb,
  instalment offers, codes. Such a heading is not even a confident Review
  side. And globally (`best-effort-autopost.ts`): refund-scam wording ("por
  error … devuélvelo", "irrtümlich … zurück", "confirm receipt by … admin
  fee"; a pack-language "by mistake" counts only beside a send-it-back verb),
  a verification code with its figure ("Ihre mobileTAN lautet 482913", "Tu
  clave de confirmación es 482913"; a transaction reference such as "Código
  de operación 12345678" or "Код авторизации" is not one), instalment offers
  and limit notices with a change verb. The English payroll/salary-deposit
  family line of 151a5729 is removed: it booked an employer's "Payroll deposit
  … sent to 12 employees" as income.
- **Payees after short pack prepositions** ("à Camille", "door ZIGGO", "do JAN
  KOWALSKI"; English "a" dropped) are read only as a last resort and never
  count as the corroboration a senderless debit needs.
- **Direction fixes kept**: "Jordan L. paid you $35.00" (the initial hid the
  payer) and "Salary R18,450.00 paid into acc ...2291" (an income noun opening
  the clause, nothing after the tail but a balance; never with a payee in
  brackets, a reference, "for" a name, "from" an account, or a business or
  payroll account) are credits; "R500.00 paid into acc …4410 by J
  SMITH" and the employer forms have no side and wait in Review; "R500.00 has
  been paid into your acc …" is income. "acc" is not an own-account word for
  a senderless credit ("R500.00 credited to acc ...1234" waits).
- **Every string from the review** is a row in
  `samples/review-traps.json` on both paths: non-transactions and
  debit-worded credits must never auto-add (`expect.reviewOk` marks real
  money that may be shown for the person to confirm).

### Not built, and why

- **An on-device model as a witness.** iPhone's limit is provenance (no
  sender), not reading; a model cannot tell a bank's text from a copy, the
  capture parse is synchronous, the existing seam (`ai-alert-reader.ts`) is an
  English/Arabic Review prefill behind `AI_ALERT_PREFILL_ENABLED`, and no CI
  run can measure it.

### Held-out sets, honestly labelled

- `holdout/` (28 Nov): read message by message for the loss breakdown above.
- `holdout-fresh/` (29 Nov, 219 rows): written by a separate author who read
  no parser code, but its two wrong-money rows were read and fixed, and it was
  committed together with the 151a5729 parser change. **Partly tuned on.**
- `holdout-fresh-2/` (29 Nov, 323 rows: 188 tx, 135 non-tx, 42 markets, 21
  languages, many trap shapes): written by another independent author,
  committed on its own (7d3db265) before this parser change, and never read by
  the person tuning. Only aggregate numbers were reported until parser 77;
  that round read its misses, so it is a practice set now.

### Numbers

| Set | Path | Base dfc9b8b8 | 151a5729 | This version |
|---|---|---:|---:|---:|
| Fresh-2 (sealed, 188 tx / 135 non-tx) | Android | 96 (51%), wrong 0, junk 5 | 107 (57%), wrong 1, junk 6 | 97 (52%), wrong 0, junk 5 |
| | iPhone History | 75 (40%), wrong 0, junk 5 | 85 (45%), wrong 1, junk 6 | 76 (40%), wrong 0, junk 5 |
| Fresh (partly tuned, 155 tx) | Android | 85, wrong 2 | 92 | 86, wrong 0 |
| | iPhone History | 62, wrong 1 | 68 | 62, wrong 0 |
| Old held-out (67 tx) | Android | 35 | 52 | 35 |
| | iPhone History | 14 | 27 | 14 |
| Tuned, original 116 | Android / iPhone | 100 / 77 | 100 / 78 | 100 / 77 |
| Teach once, automatic after one example (tuned 190; rules alone 137 / 106) | Android / iPhone | | 169 / 141 (on 187) | 168 / 136 |
| Induction, synthetic languages | Android / iPhone | 76.5% / 63.5% | 78.0% / 64.0% | 76.5% / 64.0% |

The 5 junk rows on fresh-2 are the same at base: by category, a UAE English
card repayment and a UAE English card statement (the app's card-obligation
records), a Saudi Arabic limit notice and a Bahraini Arabic card payment (the
launch-tested Gulf grammar; card-payment receipts are being changed on
`fix/1.0.2-parser-gaps`), and an Irish English instalment offer. They were not
opened, to keep the set sealed; `holdout-fresh-2-floors.json` ratchets them so
none may be added.

## 1.0.2 auto-add: re-review fixes (after 3fbad7d9)

Merged `feat/1.0.2-logos-default` (3d68ae2c) first. Then:

- **Vetoes read the main event only.** An instalment offer or a limit change
  vetoes when it is the message's first sentence with a figure ("Spread the
  cost of your €1,450.00 purchase …", "تم تعديل الحد اليومي … إلى 20,000.00
  ريال", "plafond 500,00 EUR atteint"). After a completed purchase it is a
  footer and the purchase posts, as the launch grammar does ("… الحد المتاح
  487.500 د.ك", "… Split it into monthly instalments with Plan It", "Your
  daily spending limit has been updated"). A limit change never posts on the
  launch grammar either (`isLimitChangeNotice` in LaunchAlertSession.parse).
- **TAN needs its label** (mobileTAN, "Ihre TAN", "TAN:", "TAN lautet"):
  "PayNow to TAN 91234567" is a payee. "Your code is 482913" is a code.
- **Payments still to be accepted** ("Accept it in the app") never post.
- **A payer paying into the reader's account** ("Оплата 500 ₽ от Иван И. на
  счёт ***1234") is never a debit, unless a biller's own debit verb says so
  ("Se ha cargado un recibo de … de IBERDROLA en tu Cuenta").
- **Card repayments held** (`principal-posting-guards.ts` WIDER_REPAYMENT):
  "Payment of AED 2,500.00 towards your Credit Card ending 6603 received from
  your account XXX2291" (ADCB) and "تم سداد مبلغ 200.000 د.ب لبطاقتك
  الائتمانية … من حسابك" (NBB) are repayments, not income or spending.
- **Taught and induced formats** call the same global vetoes
  (`isGloballyVetoedMoneyWording` in privateAlertFormatPosting).
- `samples/review-traps-2.json`: the re-review's must-post and must-not-post
  strings on both paths.

Final review of 455b2dcd: the main event is the first sentence with a
**money** figure (a currency beside the digits), so a card tail or reference
line ahead of "تم تعديل الحد اليومي …" or "Spread the cost …" does not hide
it; the reader's own masked card or account after "da"/"от" ("da carta
***1234", "от карты ***1234") is the origin of a payment, not a payer; and
"Payment of AED … towards your loan account … received from your account" is
a held repayment, like the credit-card form. Each is a row in
`samples/review-traps-2.json`.

**Fresh-2 is now partly seen.** The re-review read some of its rows (the
ADCB, SNB, AIB and NBB shapes above come from it), so it no longer measures
unseen generalisation. Its last junk row, a UAE English card statement read
as a card-obligation record, was not opened (the tooling refused to read the
set); `holdout-fresh-2-floors.json` holds AE at 1 junk on each path rather
than certifying 0.

| Set | Path | Base dfc9b8b8 | 3fbad7d9 | This version |
|---|---|---:|---:|---:|
| Fresh-2 (188 tx / 135 non-tx) | Android | 96, wrong 0, junk 5 | 97, wrong 0, junk 5 | 97, wrong 0, junk 1 |
| | iPhone History | 75, wrong 0, junk 5 | 76, wrong 0, junk 5 | 76, wrong 0, junk 1 |
| Re-review traps (9 must-post / 7 must-not) | Android | 9 posted, 7 junk | 0 posted, 7 junk | 9 posted, 0 junk |
| | iPhone History | 8 posted, 5 junk | 0 posted, 5 junk | 8 posted, 0 junk |
| Teach once, automatic after one example (tuned 199) | Android / iPhone | | | 177 / 144 |

## 1.0.2 shared format library

Simulated across people in `scripts/parser-global-eval/library-eval.cjs`;
results and limits in `docs/design/shared-format-library.md` section 8
(Android first-message auto-add on the sealed held-out set 50.7% → 55.2% with
6 contributors, where every row is "Checking" and only balance layouts add;
0 wrong money and 0 junk from the library, poisoning gate holds).

## Parser 77: every country (23 December 2026)

The sets above hold what could be collected. For most countries nothing public
shows how a bank writes, so this round wrote the alerts from knowledge instead:
bank texts, bank-app notices and Google Wallet taps for 190 countries in 83
languages, each with the money, side, shop, day and card digits a person would
read in it, and as many messages that are no payment. They are realistic, not
real. Read every number as "how well the reader follows such wording", never as
"this bank is supported".

- `scripts/parser-global-eval/world/library/`: 1,609 rows, 1,200 of them
  payments. The reader was built on these, so its score is a practice score.
- `scripts/parser-global-eval/holdout-world/`: 519 further rows from 150
  countries, sealed while the reader was built and scored once before anyone
  read a row. First run on Android: 355 of 386 payments added (92 %), 2 with
  the wrong money, 2 of 133 other messages added; version 1.0.8 on the same
  rows adds 79 (20 %). iPhone texts: 209 of 242 (86 %) against 57 (24 %). The
  misses were read afterwards, so the set is a practice set too, and its
  README says how to make a new one.
- `scripts/parser-global-eval/world/review/`: 67 files with 4,875 messages
  that two reviewers who had not built the reader wrote to break it: lures,
  adverts, refused and future payments, two stories in one message, other
  people's accounts, odd figures and signs, hostile lengths. The first build let
  380 of the first reviewer's messages through as payments that never happened
  and gave 312 the wrong amount; every one of those was repaired or is listed
  with its reason under `ACCEPTED` in `review-cases.cjs`.
  `scripts/test/world-review-cases.test.js` runs one in five on every test run
  and all of them with `--all`: nothing may be added that did not happen, or
  with a wrong side, figure, currency or card, and at least 2,387 of 2,611
  payments (Android) and 647 of 695 (iPhone) must still be added. These
  messages were read while the repairs were made, so the score says that the
  repairs hold, not how the reader does on messages nobody has seen.
- The second reviewer also wrote 300 everyday payments and 200 other messages
  from 122 countries that the reader had never seen. First run on Android: 281
  of 300 payments added right (94 %), 14 asked, 5 with a wrong or missing shop,
  none with a wrong amount or side; version 1.0.8 on the same messages gets 92
  right. iPhone texts: 140 of 154 (91 %) against 66. None of the 200 other
  messages was added. They are files 62 and 63 now, so they too have been read.
- What still asks, by design: money received by a text that names neither its
  sender nor the reader's own account, loans, bills that are not paid yet, and
  anything whose words allow two readings. A card bill that was paid is added
  as "Card payment", outside spending and income.

From 24 to 27 December the reader was also scored on 1,129 payments that real
banks had announced, collected from public sources in some 100 countries. They
are not ours to republish, so neither the messages nor copies of them are in the
repository. The first 551 came out at 73 % (Android), 69 % (live iPhone) and
65 % (old iPhone texts); the later sets, and what two more reviewers showed with
355 and 246 everyday payments and some 2,600 hostile messages, are in the table
under "How well it reads" in `docs/universal-parser-rollout.md`. Five more aimed
587 messages from 51 countries, 480 from 42, 516 from 47, 402 from 41 and 333 from 22 at
the newest rules. Every
class of wrong money found that way was repaired, and own variants of each are pinned with
their outcome on every phone in `scripts/test/fixtures/world-alert-cases.json`
(7,776 rows in 162 groups). Groups marked `never` may not add anything, whatever else
changes.

How the reader works and which rules it follows is in
`docs/universal-parser-rollout.md`, "The worldwide reader".

## How to run

```sh
bash scripts/test/build.sh
node scripts/parser-global-eval/run.cjs              # tables
node scripts/parser-global-eval/run.cjs --markdown   # tables as Markdown
node scripts/parser-global-eval/run.cjs --failures   # every non-pass, with what was read
node scripts/parser-global-eval/run.cjs --gate       # exit 1 on a per-market regression or an unrecorded gain
node scripts/parser-global-eval/run.cjs --holdout    # the held-out set (add --gate for holdout-floors.json)
node scripts/parser-global-eval/run.cjs --holdout-fresh --gate     # second held-out set (partly tuned on)
node scripts/parser-global-eval/run.cjs --holdout-fresh-2 --gate   # third held-out set (read since parser 77)
# Every country (after scripts/test/build.sh)
node --js-regexp-modifiers scripts/parser-global-eval/world/run.cjs --gate [--failures]
node --js-regexp-modifiers scripts/parser-global-eval/world/run.cjs --holdout --gate
node --js-regexp-modifiers scripts/parser-global-eval/world/review-cases.cjs [08 14 …] --failures
node scripts/parser-global-eval/teach-eval.cjs       # learn-once simulation
node scripts/parser-global-eval/run.cjs --export-llm /tmp/sets
python3 -I scripts/parser-ai/llm/run-llm.py --model <file.gguf> --sets /tmp/sets --names global --out /tmp/out --tag <tag>
node scripts/parser-global-eval/llm-hybrid.cjs /tmp/out/<tag>.global.jsonl
```

Adding a sample: add a row to the right `samples/*.json` with `source.kind`
and the label, run `--failures`, then `--write-floors` only when the change is
an intended improvement.

Recorded outputs from this run are in `scripts/parser-global-eval/results/`:
the rules tables, the teach simulation and the raw Qwen3.5-2B predictions and
stats, so `llm-hybrid.cjs` can be re-scored without the model.
