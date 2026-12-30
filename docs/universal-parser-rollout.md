# Universal parser rollout contract

The worldwide parser is a separate bounded context from the launch-tested UAE
and Saudi importer. New market packs may inspect and suggest, but they do not
enter the shipping auto-import router until their own bank/template fixtures
meet every gate below. A changed or unknown template falls back to review.
Since parser 77 one reader covers every country on the terms of an unverified
format: see "The worldwide reader".

## First-wave market packs

- United States, United Kingdom, France, Germany, Spain, Italy and Netherlands.
- India, Qatar, Kuwait, Bahrain, Oman, Egypt and Jordan.

The pack vocabulary is seeded from bank, central-bank and payment-network
documentation. Most US and European institutions publish alert categories but
not stable message bodies, so those seeds remain synthetic until consented,
locally redacted fixtures prove an exact institution/channel/template grammar.

## Second-wave market packs

- Canada, Australia, Brazil, Mexico and Singapore.
- Colombia and Peru (see "Latin American bank templates" below).

These packs are review-only on exactly the same terms as the first wave: "review-only" means no grammar in them is verified against consented real alerts. When the user's "Add new kinds of bank alerts automatically" setting is on (the default), the best-effort policy can still auto-add a clear completed alert from these banks with the "Auto-added — check" marker. The one certified second-wave rule (ANZ Osko credit) posts without a marker, following the US certified-template precedent; its evidence is standard-derived, not a consented real alert. They
add domestic rails (Interac e-Transfer; NPP/Osko/PayID/PayTo/BPAY; Pix/TED;
SPEI/CoDi/DiMo; PayNow/FAST/GIRO), ISO currency routing (CAD, AUD, BRL, MXN,
SGD), institution identities (RBC, TD Canada Trust, BMO; CommBank, ANZ,
Westpac, NAB; Itaú, Bradesco, Banco do Brasil, Nubank; BBVA México, Banorte,
Santander México, Citibanamex; DBS/POSB, OCBC, UOB) and Portuguese/Spanish
posting, failure, pending and request vocabulary.

Their evidence is `scripts/test/fixtures/public-alert-evidence.js`: eleven
second-wave rows (CA 2, AU 3, BR 1, MX 3, SG 2) reconstructed from issuer
documentation (`standard-derived`) or a public user report with every personal
field replaced (`community-derived`), next to 27 US rows of the same kind.
Values and names are fictional. None of them is a consented real alert, so none
counts toward the automatic-import gates below.

Six certification rules cite these rows (ANZ Osko credit, Itaú card purchase,
Banorte purchase, recurring charge and refund, DBS PayNow outgoing); Canada has
none because its only documented family, Interac Request Money, never posts.
Each rule is anchored to the whole documented template and still requires the
semantic layer to prove the event posted. Only the ANZ Osko credit states its
own completion ("received"). The Itaú, Banorte and DBS templates are headings
("compra …", "cargo recurrente …", "PayNow outgoing …") with no completion
verb, and the same headings open holds, requests, reversals, fraud questions,
promotions and limit changes. A heading is therefore not posted evidence: those
alerts are refused today and their rules stay inert until a template-specific
posting adapter exists. The fixture file pins this as a fail-closed known gap.

Market-specific vocabulary is scoped to its own pack. A bare `$` means CAD,
AUD, MXN or SGD only after an alert has been routed to that market by sender,
institution, ISO currency or a domestic rail; a US alert still reads `$` as USD
and an unrouted `$` stays ambiguous. Spanish "compra" and Portuguese "saque"
change only Mexican and Brazilian readings. Brands that also bank in another
supported market need a country-qualified identity: TD and BMO are US banks
too, BBVA and Santander are Spanish, and Scotiabank is omitted because its
alerts do not say whether they are Canadian or Mexican; "DBS Bank India" and
other named DBS subsidiaries are not Singapore evidence. ANZ, Westpac and DBS
also operate in New Zealand or Hong Kong, which have no pack; a bare `$` in
such an alert could be read as AUD/SGD. That is a known limitation, not
coverage for those countries.

Pending, authorization-hold, on-hold, approval-required, limit-change, request,
fraud-question and declined wording (English, Portuguese and Spanish) now keeps
an alert out of the posted state in every pack, unless the same clause states
completed settlement ("was debited", "foi debitado", "fue cargado") that is not
itself negated ("nothing was charged"). This is a clause-level guarantee: the
structured universal parser reads the clause that owns the amount, so a status
split off by a comma ("... recebido de JOAO, pendente"; equally "... received
from JOHN, pending confirmation" in English) is not yet vetoed on its
verified-app semantic-generalization path. That pre-existing gap affects every
market and is tracked separately from these packs. Other known gaps are pinned in the
fixture file: non-posted transfer/recurring rows read family `unknown`, and a
"was canceled" Zelle alert is refused as `unknown` rather than `failed`.

## Gulf neighbours (Qatar, Kuwait, Bahrain, Oman)

These four first-wave markets now have a posting rule of their own. Its
initial evidence was thin: when these rules were introduced, the collected
Qatar, Kuwait and Bahrain sources described alert services without supplying
message text. Later source collection adds public specimens; those do not
certify another automatic template. Oman has one Bank Muscat family whose
structure comes from three community-collected alerts. Those are not consented
real alerts and do not count toward
the gates below, and nothing here claims "Gulf coverage".

**Money.** A three-decimal figure written with one full stop and no comma
(`KWD 12.345`, `0.650 OMR`, `BD 4.250`) is a decimal, 12.345 KWD, only after
the alert is routed to Kuwait, Bahrain or Oman and only for that market's own
currency (`dotDecimalCurrencies` in the pack, read by `alert-draft.ts`). It is
never twelve thousand. Unrouted figures, other currencies on the same alert
(`USD 1.250`), comma-written figures (`KWD 12,500`) and repeated separators
keep their ambiguity, and the riyal (two decimals) never reads a three-digit
tail as a decimal. After routing, the packs also accept `QR` beside a
two-decimal figure (`QR 42.50`, `42.50 QR`; never "QR code", "Scan QR 3
times" or `QR 123456`), `ريال قطري`, `دينار كويتي`, `دينار بحريني` and
`ريال عماني`; a bare `ريال` or `دينار` is shared by several countries and is
never evidence. The pre-routing money hint (`REVIEW_MONEY_HINT`) follows the
same rule, so a chat saying "دينار" or "12 QR codes" never reaches the
worldwide router. A spelling the universal reader did not use as money stays
as written for the launch grammar, so "at BD 12 STORE" keeps its merchant
name instead of becoming "BHD 12 Store".

**Routing.** Brands that also bank elsewhere count as a market's institution
only when the alert also states that market's own currency (ISO code, unique
Arabic abbreviation, spelled-out currency, or the Latin abbreviation beside a
figure): QNB (Egypt), NBK (Egypt), KFH (Bahrain, Turkey), BBK, Ahli United,
Bank ABC, Burgan, Doha Bank, Gulf Bank, QIB and HSBC Oman. A QNB or NBK alert in
EGP is therefore no longer routed to Qatar or Kuwait. The reverse also holds:
a `CITI`/`Citibank` sender used to route to the US by name even when the alert
stated BHD or KWD; such an alert (neighbour money and no USD or `$`) is no
longer US evidence and stays unrouted. Every other Citi alert keeps its US
route. Standard Chartered has no grammar in any of the four markets, and an
`HSBC` sender stays ambiguous (it is a UAE launch sender and a UK one), so
neither routes by name. The UAE launch registry
is untouched: ADIB, Mashreq, Emirates NBD and the rest keep their routes, and
`scripts/test/gulf-neighbour-alerts.test.js` pins today's behaviour (an ADIB
QAR purchase on an AED ledger still posts through the launch grammar; a
Mashreq KWD alert on a KWD ledger still does not post).

Institutions, by reach: QA: QNB, Commercial Bank of Qatar, Doha Bank, QIB,
Masraf Al Rayan, Dukhan Bank. KW: NBK, KFH, Gulf Bank, Burgan, Boubyan,
Warba, Commercial Bank of Kuwait. BH: NBB, BBK, Ahli United, Bahrain Islamic
Bank, KFH Bahrain (and Bank ABC). OM: Bank Muscat, Bank Dhofar, National Bank
of Oman, Sohar International, Bank Nizwa, HSBC Oman. The banks added in this
pass have body (bank-name) identities only: no SMS sender id for them is
verified, so none was invented. Bank Muscat gained `BKMUSCAT`, the one extra
sender the research records.

Notification packages, pending Play verification and deliberately absent from
`trusted-bank-notification-packages.ts`: `com.vipera.ts.starter.QNB` (QNB; a
third-party audit site only, and QNB is multi-country). No package id for any
other QA/KW/BH/OM bank has been verified.

**Posting.** One decision, `decideGulfNeighbourPosting` in
`src/lib/gulf-neighbour-alerts.ts`, called from the same unproven-format seam
as every other non-launch alert (`parseUniversalPostedEvent` in
`launch-alert-parser.ts`, reached from `parse` and `parseUnproven`):

- It applies only when the router proves a single QA/KW/BH/OM route through a
  recognised institution. Anything else keeps the generic best-effort policy
  unchanged.
- **Best-effort (QA, KW, BH, and Oman beyond the one template).** The alert is
  read by the SAME launch grammar the UAE and Saudi Arabia use (`parseSms`),
  not by a new one. The market's own spellings are first rewritten to the ISO
  code, so the grammar reads them as exact foreign money (KWD keeps 12345
  thousandths). Its offline-table conversion and any balance snapshot are
  discarded. The row posts only when every check passes: the setting is on;
  the shared non-completed-wording guard and a limit-change guard find
  nothing; the alert states a completion verb; the grammar reads one
  transaction in exactly the market's currency; the universal reader, scoped
  to the same market, reads the same amount and does not contradict the
  direction; the date is not in the future; and foreign money has a dated
  rate on the device. The row carries the existing `bestEffort` marker
  ("Auto-added — check"). Anything else from such an institution goes to
  Review, with the amount filled once the currency is routed. The generic
  universal reader may not post it alone.
- **Certified (Oman, Bank Muscat, one family).** `om-bank-muscat-card-purchase-v1`
  (`gulf-neighbour-templates.ts`, also registered in
  `universal-template-certification.ts`) anchors the whole Arabic debit-card
  purchase alert: OMR on one side of a three-decimal amount, a masked account,
  the merchant (numeric terminal ids stripped), a `YYYY/MM/DD hh:mm:ss` date
  and the balance sentence, with nothing before or after. Delivered by Bank
  Muscat's own SMS sender, it posts without the marker, following the ANZ and
  US certified-template precedent. The same wording, future-date, money and FX
  guards still apply. Outside AE/SA every SMS path honours the best-effort
  setting, so this one does too. Bank Muscat's deposit, transfer, payment, ATM
  and refund alerts have no real sample, so they have no template. They take
  the marked grammar path or Review.
  The merchant slot accepts only a card descriptor (Latin letters, digits,
  space and `& ' * / -`, a full stop only inside a token), so a sentence such
  as "SHOP. ألغيت العملية" or "SHOP. Transaction failed" between the merchant
  and `بتاريخ` can never be read as part of the name. The template reader and
  the certification registry also check the WHOLE message against the shared
  non-completed wording guard plus template-only words (refunded, returned,
  blocked, disputed, `استرجاع/استرداد/إرجاع/إعادة`, `تعليق/إيقاف`, `بانتظار`,
  `قيد المراجعة`, `لا تشارك`, `إذا لم تقم`); certification no longer returns
  `automatic` on `event.status` alone.
- **Notifications.** The same decision owns a notification routed to QA/KW/BH/OM
  through a recognised institution: `auto-import.ts` lets
  `parseLaunchAlert` (and so `decideGulfNeighbourPosting`) decide, and the
  universal certification and Green semantic generalization never post such a
  row on their own. The best-effort setting gates Bank Muscat's template there
  as it does on SMS. (Certified templates in other countries keep their
  existing notification rule; the Gulf-neighbour rule is stricter because
  every neighbour post, template included, is under the setting.) What it
  leaves unread goes to the worldwide reader, which may add a heading-only
  notice from the bank's own app or its own text sender with the marker
  (parser 77).
- **Card bill payments** ("payment … towards your card", "Payment of QAR 200
  received" over "Credit Card **1234", "Your card 1234 bill of KWD 120.500 has
  been paid", "تم سداد فاتورة البطاقة …") move money between the person's own
  accounts and are never spending. This rule adds none of them. The worldwide
  reader adds those that name a credit card as "Card payment" (see "Money that
  is no spending"); the last two shapes wait in Review.
- **Heading-only notices** (an amount and a card with no completion verb) are
  never booked by this rule. The worldwide reader books one, marked, when it
  came from the bank's own app or its own text sender.
- **Never posted**, each pinned in English and Arabic: OTP and verification
  codes, declines, pending holds, promotions and cashback offers, balance-only
  notices, limit changes, mini-statements, bills and amounts due, future-dated
  alerts and template-shaped alerts carrying OTP wording. The shared
  non-completed guard (`best-effort-autopost.ts`, every marked path) now also
  refuses `ألغيت`, `لم تنجح`, `غير ناجحة`, `غير مكتملة`, a suspended or stopped
  card, `استرجاع/استرداد/إرجاع/إعادة المبلغ`, `بانتظار`, `قيد المراجعة`,
  "blocked" and a raised dispute.
- **What is said behind a finished payment.** "Amount refunded." makes it a
  refund, money that came back. "To be debited on 06/10/2026" leaves it the
  purchase of its own day. "إذا لم تقم بهذه العملية اتصل بنا" and "لا تشارك
  الرمز مع أحد" without a code are security footers on genuine alerts and hold
  nothing back on the marked path (they do break the exact template). With a
  code in it, the same footer makes the message a code.

**Conservative outcomes, by design.** These go to Review after this change
where they posted (marked) before, and are pinned in
`gulf-neighbour-alerts.test.js`:

- `Purchase of QAR 1.500 …`: a riyal never has three decimals, and the
  grouped reading (QAR 1,500) is not stated, so the figure is not trusted.
- `Purchase of KWD 1.234.500 …`: repeated full stops stay ambiguous even on a
  Kuwaiti route.
- `QR 123456 reference: …`: `QR` beside a bare integer is a code, not money.

Two that waited in Review until parser 77 are added now, marked, by the
worldwide reader:

- `You have sent KWD 50.000 to TEST PERSON` is an "Outgoing transfer".
- Body-only brands (Dukhan Bank, Bank Nizwa, National Bank of Oman, and the
  other body identities above) route by name even when the alert states
  another currency. `Bank Nizwa: USD 50.00 debited …` on a US/USD ledger is a
  foreign spend told by an Omani bank, no US alert: it is added in dollars,
  with Oman as its market. Multi-country brands keep the own-currency rule.

Fixtures: `scripts/test/fixtures/gulf-neighbour-alert-fixtures.js`, written in
Wafra's own words with fictional values and per-row provenance (`synthetic`
for every QA/KW/BH row; `community-derived` structure for OM-BM-1).

A routed alert reads numeric dates with its market's convention from the
country model (`src/lib/country.ts`, keyed by the same ISO code): Australia,
Brazil, Mexico and Singapore are day-first; Canada stays undecided, so an
ambiguous Canadian date is never guessed. Choosing one of these countries does
not select a launch parser pack; they keep the neutral pack.

The review interface now carries market-scoped institution candidates from
sender and body evidence for representative first-wave banks. Exact sender and
body agreement is identified; conflicts remain ambiguous; unknown senders stay
unknown. These research identities do not claim that a bank's message formats
are supported, and institution evidence never bypasses transaction safety.

## Latin American bank templates (Brazil, Colombia, Mexico, Peru)

Colombia and Peru are review-only packs on the same terms as the second wave:
COP and PEN, the Bre-B (and its "llave" keys), PSE, TransfiYa and Botón
Bancolombia rails, the Yape, Plin and CCI rails, Spanish second-person
preterites ("compraste", "pagaste", "recibiste", "te envió") as completion
words, and institution identities for Bancolombia, Davivienda, DaviPlata,
Nequi, Banco de Bogotá and Nu Colombia; BCP, Yape, Interbank, Plin, BBVA Perú
and Scotiabank Perú. Brazil gains Inter, C6 Bank, Caixa, Santander Brasil,
Mercado Pago and PicPay. Numeric dates are day-first in all four countries
(`src/lib/country.ts`). None of this is verified coverage: no consented real
alert exists for any of these banks, so every gate below stays closed.

### Posting rule: authorisation-time templates (a per-template exception)

Card alerts in these countries are sent when the card is AUTHORISED
("Compra … APROVADA", "Aprobado(a)", "Compra autorizada") and no later
posting alert follows. Everywhere else in this contract a bare approval or
authorisation is not posted evidence, and that remains true. By product
decision, approval wording counts as posted **only** inside one of the exact
per-bank templates in `src/lib/latam-alert-templates.ts` whose mode is
`approval`, and only when every one of these holds:

1. the whole message matches that bank's anchored template (prefix, field
   order and terminator; only the captured merchant/name/key text varies).
   Captured free text holds no `!`, `?`, `¡`, `¿` or line break. A dot is
   allowed anywhere, because real merchants and names abbreviate
   (`SUPERMERCADO STA. LUCIA`, `EXITO S.A.`, `CAJERO CRA. 7`, `SR. PEDRO`).
   The outside scan blanks a capture only up to its first sentence break
   (`. `), so everything after it stays visible to the guards and
   "MERCADO SOL. Compra estornada." cannot hide its second sentence inside
   the merchant;
2. the template captured a masked card or account (its last four digits);
3. nothing outside the captured merchant, name, key, place and concept text
   is negation (`não`, `no`, `rechaz…`, `recus…`, `negad…`, `insuficiente`,
   `cancelad…`, `bloquead…`), a two-step confirmation or question (`confirme`,
   `confirma tu`, `responda`, `responde`, `reconoces`, `foi você`, `SIM`, `?`),
   pending, hold or scheduled wording (`pendiente`, `pendente`, `en proceso`,
   `retenido`, `agendado`, `programado`, `será`), failed, returned, disputed,
   suspended or still-processing wording (`procesando`, `processando`,
   `devuelt…`, `devolvid…`, `falló`, `sin éxito`, `sem sucesso`, `en trámite`,
   `no se pudo`, `suspen…`, `contestad…`, `desfeit…`, `extorn…`, `erro(r)`,
   `failed`, `pending`, `refund…`, `revert…`, `void…`, `inválid…`,
   `em aberto`), a code, OTP or token, a loan, offer, limit or promotion
   (`empréstimo`, `pré-aprovado`, `cashback`, `cupom`, `limite`, `cupo`,
   `meses sin intereses`) or a link;
4. the captured merchant, name, key, place and concept text ITSELF holds no
   veto either: a negation phrase (`no realizada`, `não aprovada`), a
   decline, reversal or cancellation (`revers…`, `cancel…`, `estorn…`,
   `extorn…`, `reembols…`), the failed/returned/processing wording of point 3,
   a confirmation (`foi você`, `responda`), pending or
   scheduled wording (`pendiente`, `aguarde`, `agendamento`, `amanhã`,
   `mañana`, `em análise`) or a code. A hit there sends the alert to Review;
   it is never blanked out. Only a stand-alone `no`/`não` and offer words are
   left to the outside scan, so a merchant called "NO FRILLS" still posts.
   The outside scan blanks each capture by its exact span (match indices,
   with an ordered left-to-right fallback), never the first occurrence of the
   same text elsewhere in the message.

Approval wording with no masked card (Bradesco Cartões, C6 Bank, Itaucard,
PicPay, the short "BB: Compra aprovada", "Compra aprovada no seu Nubank",
BBVA México "Compra autorizada"/"fue aprobada") matches a `review` template:
its money is grounded for Review and it never posts. A heading with no
completion or approval verb (BBVA México "Compra por $… con tarjeta *1234",
the Banorte control notices, the Itaú "compra com cartão" reconstruction)
also stays Review or refused; the Banorte and Itaú public-evidence rows remain
pinned known gaps. Generic approval wording outside a template keeps the
behaviour above (refuse or Review).

Templates whose own verb states completion ("Compraste", "Retiraste", "Você
enviou", "Você recebeu", "Yapeaste", "te envió un pago") are mode `posted` and
pass the same guards. An outside-text guard failure returns the message to the generic
parser, never to a template posting.

A posted template event is not an import by itself. From SMS and history it
goes through the best-effort policy above and is written with the
"Auto-added — check" marker (ledger currency, FX, future-date and duplicate
rules unchanged). From a bank-app notification, template certification
(`certifyUniversalTemplate`) returns `automatic` only when the router
independently identified the template's own institution from the sender or
body; a template the body alone matches (Nubank's purchase line names no bank)
is not issuer proof for that unmarked path.

| Country | Bank | Posts (mode `posted` / `approval`, masked card where approval) | Review only |
|---|---|---|---|
| BR | Nubank | card purchase (incl. instalment total), debit/credit "acaba de comprar", Pix out, Pix/transfer in, estorno, card-bill payment (a "Card payment" transfer), boleto paid (purchase, never a guessed utility) | feed line "… com Nubank final", "Compra aprovada no seu Nubank" |
| BR | Itaú | card purchase "Compra aprovada no cartão final NNNN", Pix out/in, TED in | Itaucard purchase (no masked card) |
| BR | Banco do Brasil, Caixa, Inter, Santander Brasil | card purchase with "final NNNN"; Inter Pix in | BB short form, Inter Mastercard |
| BR | Mercado Pago | "Você pagou" (incl. "próxima fatura" card purchase), reembolso | — |
| BR | Bradesco, C6 Bank, PicPay | — | card purchase/payment (no masked card) |
| CO | Bancolombia | credit/debit purchase (incl. "asociada a T.Cred"), ATM, transfer out (account, Bre-B), QR and Botón payments, PSE/bill payment, card-bill payment (the card-payment row for the paid card), cash advance (an own-account transfer), transfer in (account, llave), payroll (salary) | the older "le informa" generation |
| CO | Davivienda | purchase and advance "Aprobado(a) … Tarjeta *NNNN" (time only; the date is the observation day) | — |
| CO | Nequi, DaviPlata | "Pagaste … con Nequi"; P2P out/in (Nequi needs Nequi identity); DaviPlata "paso plata" | — |
| CO | Nu Colombia (needs "Nu Colombia" identity) | "Compra aprobada … terminada en NNNN"; transfer in with a bare `d.ddd.ddd,dd` amount | body-only purchase line |
| CO | Banco de Bogotá | — | purchase (synthetic evidence) |
| MX | BBVA México | SPEI out (the rail fixes MXN), ATM "Retiraste", transfer sent/received with concepto (needs BBVA México identity) | purchase heading, "Compra autorizada", cardless withdrawal, own-account traspaso |
| PE | Yape | received (incl. "te yapeó", "te yapearon"), sent | — |
| PE | BCP | "Realizaste un consumo … ****NNNN" | "Compra con tarjeta BCP", transfers |
| PE | Plin | — | received and sent |

Interbank, BBVA Perú, Scotiabank Perú, Santander México and Citibanamex are
identified for routing and Review only: any generic "posted" reading of an
alert naming them is downgraded to Review (`institution-review-only`).
"Interbank" and "Plin" need Peruvian context for this (soles, PEN, "Perú",
a Peru route or the bank's own sender): "Interbank transfer of $500.00" from
a US bank is not a Peruvian alert and keeps its US behaviour.

The Spanish and Portuguese non-completion wording the best-effort policy
refuses (purchase and security codes, "token", "confirme", "foi você",
scheduled Pix, bills, loan offers, "em análise", "en análisis", "en
proceso", and reversed, returned, failed, disputed or still-processing
participles such as "extornado", "estornada", "devuelta", "devolvido",
"fallida", "sin éxito", "sem sucesso", "procesando", "en trámite",
"contestada", "suspendida", "no se pudo") applies only to an alert routed
to BR/CO/MX/PE, a person in one of those countries, or money already
resolved as BRL/COP/MXN/PEN. A US alert paid "with your Apple Pay token"
or at a cafe called CONFIRME is unaffected.

### Money and routing

- A bare `$` is COP only after the alert is routed to Colombia and MXN only
  after it is routed to Mexico, by bank identity, a domestic rail (Bre-B,
  PSE, TransfiYa; SPEI, CoDi, DiMo) or an ISO code. PSE counts only with
  Colombian context (a COP figure, a Colombian issuer or Spanish payment
  wording): "PSE&G" and "PSE HOLDINGS" are US payees. Nu, Mercado Pago, BBVA,
  Santander, Scotiabank and Itaú are shared brands and route only with a
  country-qualified signal (`R$`, `S/`, an ISO code, "BBVA México", "BBVA
  Perú", "Nu Colombia", "Santander" next to `R$`). The person's own country
  still resolves `$` only through the existing best-effort shared-symbol map.
  `R$` and `S/` are currency evidence for Brazil and Peru; like CAD, a
  currency alone (with no rail or institution) does not route.
- Amount shape may only block. COP reads a 3-digit run after `.` or `,` as
  grouping (`$45.000` = 45,000 COP) and a final 2-digit run as decimals
  whichever mark it uses (`$33.335,00`, `$1,111,111.00`, `COP44.444,44`); a
  1-digit fraction or a malformed group (`$1.25.000`, `$45.5`) goes to Review,
  and so does a COP card purchase under 50 pesos (a mangled `45.000`). MXN is
  `1,234.56`: an MX-routed `$45.000` or `$1.234,56` goes to Review. PEN is
  `S/ 12,450.00`, `S/1.60` or Yape's whole `S/ 1.`; `US$` is never PEN. BRL is
  `R$ 1.234,56`; an instalment alert books its total, not the instalment.
  COP keeps exponent 2.
- Nu Colombia's bare `2.653.381,00` is money only inside its own template with
  Nu Colombia identity.

### Yape receipt check

Yape shows the payee a three-digit "código de seguridad" so a fake payment
screenshot can be spotted. It is a receipt check, not an OTP. Only inside the
exact Yape receipt template, that one clause is removed before the wording
guards run and before anything that might be stored (`policySource`); the
code never reaches the universal event, the Review tray or a ledger row. Any
other code wording, including a Yape-looking message outside the template,
keeps refusing.

### Duplicates

A Bancolombia cash advance arrives as the advance and a matching "Recibiste
una transferencia". Both read as transfers of the same amount (the advance as
an outgoing transfer from the card, the receipt as an incoming transfer), so
neither can be counted as income, and the import planner's duplicate guard
drops a rescan of either; the advance carries the app's "Own account
transfer" title. Card-bill payments are never spending: Bancolombia's names
the paid card, so it becomes the app's card-payment row for that card
(`Card •NNNN payment`, the debit side; notifications hand it to the
card-payment adapter rather than certifying it), and Nubank's, which names no
card, is a transfer titled "Card payment".

### Android notification packages (pending verification)

No LatAm package is in `TRUSTED_BANK_NOTIFICATION_PACKAGES`. These candidates
come from open-source apps that disagree with each other and must be checked
against Google Play before any is added: Colombia
`co.com.bancolombia.personas.superapp` (and legacy `com.todo1.mobile`),
`com.nequi.MobileApp`, `com.davivienda.daviviendaapp`,
`com.davivienda.daviplataapp`, `com.bancodebogota.bancamovil`; Mexico
`com.banorte.movil`, `mx.com.santander.supermovil`, `com.banamex.movil`; Peru
`com.bcp.innovacxion.yapeApp` (letter case differs between sources),
`com.bcp.bank.bcp`, `com.interbank.bond` or
`pe.com.interbank.mobilebanking`, `pe.com.bbva.bbvacontigo`; Brazil
`br.com.intermedium`, `com.c6bank.app`, `br.com.bb.android`, `com.itau`,
`com.bradesco`, `br.com.gabba.Caixa`, `com.santander.app`, `com.picpay`.
`com.nu.production`, `com.mercadopago.wallet`, `com.bbva.bbvacontigo` and
`com.grability.rappi` serve several countries and must never map to one
market.

Evidence: `scripts/test/fixtures/latam-alert-fixtures.js` (synthetic and
community-derived rows in Wafra's own words, fictional values; each shares
only the fixed template wording with public descriptions) and
`scripts/test/latam-alert-packs.test.js`.

## Automatic market routing

Each alert is routed on its own, from its sender/institution identity,
localized bank grammar, payment rail and currency evidence. Device region is
only a supporting hint: it cannot create a route, and it cannot override a bank
alert from another country. This matters for expatriates, travellers and
foreign cards. The country the reader chose settles only what the alert leaves
open: whose "$" is meant when the bank serves several countries, which bank a
short name stands for, and the order of day and month ("Whose money it is"
below).

The router returns `single`, `ambiguous` or `unknown`; it does not expose an
uncalibrated confidence percentage and it never returns the source or sender.
Generic USD/EUR symbols and English or Arabic text are no evidence of a
market. A brand that banks in several countries, such as HSBC, stays ambiguous
without market-specific evidence and is then read as the reader's own bank when
their country is one of them. Two independent consistent alerts can resolve a
provisional capture market; duplicate copies of one alert cannot manufacture
consensus.

Routing is not import authorization. UAE and Saudi automatic capture continues
through the launch parser. A route elsewhere only tells the readers which
country's money, words and dates to expect; whether a row is added is decided
by the policy under "Best-effort automatic posting".

## Private review tray

A global alert reaches the encrypted review tray only after the launch parser
returns no transaction and the worldwide inspector finds one posted,
institution-backed transaction with an exact currency, exponent, amount,
direction and supported family. Authentication, failed, future, statement,
balance and mandate-lifecycle messages are discarded rather than shown as
parser failures, and so is everything under "What is no payment" below. A
payment whose side, currency or amount stays open is asked about with that
field left empty. UAE and Saudi balance and limit notices are listed as balance
updates.

Tray items contain structured evidence only—no raw message, sender, account
reference, parser reason or candidate list. One exception (1.0.2, "never miss,
teach once"): a **Possible transaction**—a bank- or wallet-looking message with
a money-like figure that no rule booked—keeps its message text and sender in
the same encrypted tray so the person can see what they confirm and so that
confirmation can teach the format. It is on this device only, never in a
backup or export, and the text is gone when the item is answered, expires or
is evicted (tombstones keep no text). UAE/Saudi alerts are never Possible
transactions. See `src/lib/possible-transaction.ts`. Pending items expire after 30 days
and are capped at 50. Add/dismiss decisions leave only an expiring tombstone so
rescans do not nag the user: the opaque identity and, for a message, the time,
amount and side it stated, never its words. That is how the answer to a live
iPhone message still stands when Message History reads the same message under
Apple's own id (`src/lib/message-copies.ts`). Open questions are excluded from
editable backups; the person's answers go along in the same wordless form
(`reviewAnswers`), and a restore joins them with those of the phone. The tray
never creates transactions, bills or subscriptions automatically.

An alert about a payment the ledger may already have in other words is asked
about ("Possible duplicate") instead of being added beside it: one of the same
amount and side as a payment typed in by hand for that day, or as what another
app's notice said within the same minute. "Already recorded" leaves that row as
the person wrote it and only remembers the message (`absorbedSmsKeys`), so no
later read adds it. Fifty of these questions wait in a lane of their own; past
that the payment is added and counted on the Review screen.

Two apps about one payment are joined without a question only when one names the
other: PayPal says "Zalando", the bank says "PayPal Europe S.a.r.l. Zalando".
The amount and the side must be equal and the two notices at most one minute
apart, or two minutes for an app's notice and the bank's text. The row keeps the
shop's name and takes the bank's card. One app's second notice is a second
payment, and so are two texts, two UAE or Saudi banks' own apps, and two
different cards. The person is asked when an alert that names the app is of
another card, and when the bank's app told of the payment too and its text then
names another shop. See `src/lib/notice-copies.ts`.

Apps that pay with the money of a bank account (PhonePe and the other UPI apps,
M-PESA, Zelle, BLIK, Swish, Toss and so on) are always told of twice: by the app
at once, and by the bank's text, which may be slow and may name nobody. These
two have a quarter of an hour. For two hours after that the bank's word about
the same shop is asked about. The row takes the shop from the app and the
account from the bank.

Each app tells of a payment once, and so does the bank's text. "₹250 paid to
Kumar Stores" from PhonePe again five minutes later is the next payment, however
alike. That is why a row keeps the names of the apps that told of it
(`Transaction.noticeApp`). Within two minutes the same notice counts as posted
again.

A bank's text may be slow, or held up by the network for hours. When it prints
the minute of the payment, it finds the payment of that minute for twelve hours
(`HELD_UP_TEXT_MS` in `src/lib/dedupe.ts`). Without a minute, the same card at
the same shop is one payment for a quarter of an hour, and the same card and
amount is asked about for an hour (`LATE_TEXT_MS` in `notice-copies.ts`). After
that it is the next payment.

One payment may also be told twice days apart: "authorised", and later "booked";
or PayPal's "You paid €23.40 to Zalando", and on Thursday the bank's debit for
PayPal. The first word makes the row and marks it `unbooked`. For seven days a
booking of the same money, on the same card at the same shop or through the same
service, makes no row of its own; what only resembles it is asked about. Two
authorisations are two payments, and so are two bookings. When Wafra reads both
at once, days late, the booking is still put behind its payment. See
`src/lib/booked-payments.ts`.

A payment the phone's own wallet told of, and no bank has yet, waits the same
way: seven days, and two hours under a UAE or Saudi ledger, whose banks book
nothing days later. The bank's alert is asked about when the shop agrees, or
within two hours the card.

What the person changed or removed stays so (`src/lib/deleted-captures.ts`). A
corrected amount is compared by what the alert said (`announcedFils`), so the
bank's later text does not bring the old amount back as a second row. A payment
that was deleted, also one that went with its card and one from Apple Pay, is
remembered by the time and the amount of its messages, never by its words, and
is not added again when an update reads the inbox once more. A full re-read the
person asks for brings it back: that is the way to undo a mistake.

Message History on the iPhone brings the messages of the last days once more,
under Apple's own ids. What was already added, answered or joined to an Apple
Pay purchase is known by its time, amount and side
(`src/lib/message-copies.ts`), and nothing is asked twice.

Android performs review admission on-device. The iOS relay now provides the
same review fallback for known UAE/Saudi bank senders: it discards the message
text and sender, then seals only exact money, direction, institution, family,
masked instrument and opaque keyed identities to the phone. The app persists
that item in its encrypted tray before acknowledging the relay row. This is
launch-market parity, not worldwide parity; non-UAE/Saudi relay misses remain
discarded until their own threat model and rollout evidence exist.

## Ledger money staging

Persisted ledgers now carry an explicit ISO currency and minor-unit exponent
while keeping every existing UAE/Saudi `*Fils` integer unchanged. The first
schema accepts exponents 0, 2 and 3 so currencies such as JPY, AED/USD and KWD
have exact input/format primitives. This is storage preparation, not permission
to auto-import global alerts: import, FX, relay, reports and backup-version
contracts still need end-to-end currency enforcement before those rows may
enter the ledger.

India has stronger standardized evidence: NPCI publishes AEPS success,
decline, reversal, withdrawal, balance-enquiry and transfer alert families,
plus UPI collect-request and statement-narration standards. A collect request
or AutoPay pre-debit notice is future intent and must never post as spending.

Primary research starting points:

- [RBI electronic-transaction customer protection](https://rbi.org.in/commonman/Upload/English/Notification/PDFs/NOTI1506072017.PDF)
- [NPCI AEPS SMS standard](https://www.npci.org.in/PDF/AePS/circular/2019-20/Circular%2004%20-%20Standardization%20of%20SMS%20alerts%20to%20customers.pdf)
- [NPCI UPI collect-request standard](https://www.npci.org.in/PDF/npci/upi/circular/2018/Circular%2057.pdf)
- [NPCI UPI AutoPay](https://www.npci.org.in/product/autopay)
- [Chase alert categories](https://www.chase.com/personal/mobile-online-banking/login-alerts)
- [Bank of America alert categories](https://info.bankofamerica.com/en/digital-banking/alerts)
- [NatWest transaction-notification behavior](https://www.natwest.com/support-centre/payments/general/credit-card-transaction-notifications.html)
- [Banque de France banking glossary](https://www.banque-france.fr/fr/comites-consultatifs/ccsf/glossaire-du-ccsf)
- [Sparkasse account-alert categories](https://www.sparkasse.de/pk/produkte/konten-und-karten/banking/online-services/kontowecker.html)
- [CaixaBank alert taxonomy](https://www.caixabank.es/particular/caixamovil/alertaparticulares.html)
- [Banca d'Italia payment instruments](https://www.bancaditalia.it/compiti/sispaga-mercati/strumenti-pagamento/index.html)
- [Rabobank notification categories](https://www.rabobank.nl/particulieren/service/online-bankieren/pushmeldingen-instellen)
- [Qatar retail payment systems](https://www.qcb.gov.qa/en/Pages/Retail-payment-systems.aspx)
- [Central Bank of Kuwait transaction-alert requirement](https://www.cbk.gov.kw/en/cbk-news/announcements-and-press-releases/press-releases/2018/08/201808150943-press-release-cbk-instructions-to-local-banks-on-providing-free-text-messaging)
- [Central Bank of Bahrain payment landscape](https://www.cbb.gov.bh/wp-content/uploads/2022/11/The-Digital-Payment-Landscape-Report-2022.pdf)
- [Central Bank of Oman payment systems](https://cbo.gov.om/Pages/ElectronicFundsTransfer.aspx)
- [Central Bank of Egypt debit-card case study](https://www.cbe.org.eg/ar/consumer-protection/case-studies/debit-cards-case-study)
- [Central Bank of Jordan retail payment systems](https://cbj.gov.jo/EN/Pages/Retail_Payment_Systems)

## Decision order

1. Resolve authentication, failed, future, informational or posted status.
2. Ground amount and currency, preserving ambiguous interpretations.
3. Separate transaction amount from balance, limit, due and fee figures.
4. Resolve debit/credit direction.
5. Identify purchase, transfer, cash, refund, fee, utility or recurring family.
6. Suggest a category only when evidence is explicit.
7. Treat explicit recurring language as a recurring-payment candidate, then
   detect subscriptions across posted history; one merchant charge is never enough.

Mandates, standing instructions and direct-debit notices are structured
schedule evidence, not proof that the economic family is a cancellable
subscription. A utility, loan, insurance payment or investment can use the
same payment scheme. Lifecycle messages (create, modify, pause, resume,
cancel) remain informational; pre-debit notices remain future; neither writes
money. Full mandate/reference values are not copied into review reports.

When two nearby figures cannot be safely clause-scoped—for example a charge
immediately followed by an available balance—the review inspector refuses to
choose a primary amount. Exact bank-template grammar may later recover those
false negatives; the generic layer must not guess.

OTP/3DS, collect requests, pre-debit notices, declines, statements, balances,
marketing and phishing-like messages are forbidden imports even when they
contain a valid amount and merchant.

"Pending" anywhere in a message (also `pendente`, `pendiente`, `ausstehend`,
`en attente`, `in attesa`, `in behandeling`, `em processamento`, `awaiting`,
`معلق`) makes it non-posting: "Transfer … received from JOHN, pending
confirmation" stays reviewable but can never post, including through a
certified template. "Your payment to Jane was received by her/their bank"
describes the recipient's receipt, so its direction is left unresolved for
Review instead of being read as money in.

## The worldwide reader (parser 77)

The older worldwide reader knows the alert words of eight languages. Since
parser 77 a second reader understands a short bank alert in 83 languages and
in the money of 246 countries and territories. It has no authority of its
own: what it reads goes through the policy of every other unverified format
(`decideBestEffortAutoPost`, below), under the same setting, with the marker
`world:<family>:<direction>`, "Auto-added — check" and Undo.

| Module | What it answers |
| --- | --- |
| `world-money.ts` | every amount in a text, in each country's spelling, decimal mark and grouping; a figure that reads two ways stays open |
| `world-alert-reader.ts` | what happened: status, side, family, principal, balance, from the words beside the amount |
| `world-alert-event.ts` | the event for the policy: shop or payee, day, own pot; and whether another reader's event fits the words |
| `world-alert-wording.ts`, `alert-notes.ts` | which refusing words a finished payment explains ("OTP Bank", "never share your PIN"), and the small print under every alert |
| `world-alert-doubt.ts`, `world-alert-approval.ts` | sentences that question a payment: "is this you?", "approve it in the app", a suspicion, a request, "it did not go through" |
| `world-side-stories.ts`, `world-tallies.ts` | sums that are no payment: a total, an average, a goal, a bill to be paid, the terms of an offer, what is left to spend |
| `world-given-back.ts`, `stated-outcome.ts` | money the reader gives back, money that had come in and was taken back, and what the bank says became of a payment |
| `notice-heading.ts` | whether the heading of a notice tells anything, or stands above all of them |
| `world-days.ts`, `world-fold.ts` | days in words; one spelling for letters with and without accents |
| `world-own-digits.ts` | the reader's own card or account digits, never the payee's |
| `business-payee.ts`, `local-brands.ts`, `trade-words.ts` | whether a payee is a business, and what a shop sells, in 188 countries |
| `finance-app-identity.ts`, `finance-apps-at-home.ts` | banks and wallets by their app's name, and the names that mean a bank only in their own country (183 countries); `scripts/generate-android-capture-names.cjs` writes the phone's copy |
| `text-sender.ts`, `text-sender-at-home.ts` | whether a bank or a wallet wrote a text; names that count only for a reader who lives there (146 countries) |
| `notice-copies.ts` | one payment told by two apps |
| `confirmed-layout.ts`, `confirmed-layout-session.ts`, `private-alert-formats.ts`, `review-answer.ts` | what one answer in Review teaches |
| `receipt-layout.ts` | a bank's labelled receipt |
| `world-alert-data.generated.ts` | countries and vocabulary; `scripts/generate-world-alert-data.cjs` writes it from `scripts/parser-global-eval/world/words/` and `overlay.cjs`. Never edit it by hand |

### Which reading is added

1. **UAE and Saudi Arabia.** Their grammar comes first. A sentence it cannot
   read stays in Review. A labelled receipt (a heading, labelled fields, the
   minute it was booked) from a registered or absent sender may be added with
   the check marker. This reader is asked for a second opinion and can only hold
   a row back: the grammar was made for the alerts of its own banks and would
   take a one-time code "for a purchase of AED 64", a monthly total, an
   instalment offer or "payment is due" for the payment. It holds nothing back
   that the bank tells in its finished words (`TOLD_BY_ITS_BANK` in
   `world-alert-event.ts`), whatever else the text mentions.
2. **Qatar, Kuwait, Bahrain, Oman.** `decideGulfNeighbourPosting` comes first
   (see above). What it leaves unread goes to this reader only when the text
   shows a booking: a balance is printed, a finished verb stands beside the
   reader's own card or account, or the bank's own app or text sender says it.
3. **Everywhere else.** The older reader's event is added when the policy
   accepts it and this reader does not object. This reader can stop it (the
   words say it did not happen), turn its side (every word beside the amount
   tells one other story: "£20.00 was sent to you by …"), replace its amount
   (it took account digits or a balance) or file it as the reader's own move.
4. When the older reader has nothing to add, this reader's movement is judged
   by the policy. A refusal the older reader made outright (a code, a decline,
   a hold) is never reopened.

A bank's own app is trusted further than a text message, whose sender anyone
may borrow: a bare "Payment of €12.40 at LIDL" is done in the app and a
question by text, unless the text prints card digits, a day or a balance.

### Whose money it is

- A bank that also serves people in the reader's own country is read there
  (`ALSO_BANKS_IN`: ANZ in New Zealand, Citi in Hong Kong, SBI in Sri Lanka).
  Its "$" is then the reader's own dollar. A printed code always wins, and a
  ledger kept in another country's money keeps that country's route.
- A sign several countries share (`$`, `¥`, `£`, `Rs`, `kr`) belongs to the code
  or country printed beside it: "USD $45.60", "$45.60 (USD)", "$45.60 US",
  "JPY ¥4,500", "PKR Rs 4,500.00", "45.60 US dollars". Where the money is not
  called dollar (Mexico, Colombia, Chile, Brazil), "45.60 dólares" are American
  ones. So do the money's name in front of it ("消費美金$45.60", "人民幣¥1,280")
  and a unit in brackets ("Importe (USD): 45.60"). Until 1.0.8 the sign alone
  decided, and 45.60 dollars came out as 45.60 pesos (`signOwner` in
  `money-sign.ts`, test `whose-dollars`).
- A code that already has a figure in front of it is that figure's: "45 CAD.
  $1,250.00 available" is a payment of 45.00, and "500 MXN $28.50" is 500 pesos
  with the bank's own 28.50 dollars. Only a card's digits, a day, a clock or a
  reference hand the code on ("Card 1234 USD $45.60", "Debit Card 1234
  AED45.60"). After a name ("Walmart 1234 USD $45.60") nobody can tell a
  branch's number from a price, so Review asks and offers both monies. The
  ledger's own code ("WALMART 1234 CAD $45.60" in Canada) goes to the figure
  behind it when the text goes on with a card, a day or nothing; anything else
  is asked about.
- A figure with "balance", "available", "limit" or "fee" right behind it is not
  the payment, unless that word has a figure of its own ("WALMART 1234 CAD
  $45.60 Available balance: CAD $900.00" is 45.60). Neither is a day or a clock
  ("Purchase with card 500 AED 12/10/2026 14:30" is 500.00).
- Letters that are a name stay a name: "TOYS R US $45.60", "$450.00 DOLLAR
  TREE", "Dollar City". Three letters everybody at home reads as something else
  are a name there: CLP in Hong Kong (the power company), SSP in Britain, SCR in
  India. Any other code in the payee's place with nobody else named is not
  converted; Review asks.
- The letters of a country in front of "$" are the money's only where the words
  announce an amount ("You spent AU $45.60", "Amount: NZ $45.60"). At the end of
  a shop, a web address or a town they are the shop's: "KOGAN.COM.AU $63.38" and
  "OXXO, CANCUN, MX $45.60" are the reader's own dollars. "US $45.60" behind a
  shop is American money all the same, for that is how it is often written.
  Where the reader's own money is called dollar too ("SHEIN US $45.60" in
  Canada), and behind a town ("SEATTLE, US $45.60"), Review asks unless the
  bank's own conversion stands beside it.
- A figure beside a money sign nobody in the reader's country writes ("₨45.60"
  in Germany) is money of an unknown kind. It is never the ledger's own.
- Arabic money words change with the number in front of them: "5 جنيهات",
  "45 درهما", "9 ريالات عمانية". Each form is the same money
  (`NAMES_AND_SIGNS` in `world-money.ts`). A plural several countries share
  ("3 دنانير" without the country) stays open like the sign.
- An iPhone hands over a text without its sender. The bank's name before the
  first colon ("Chase: You made a $24.86 transaction") then counts as one, for
  the country, the money and the order of day and month. It earns no trust: a
  credit without an own account still waits in Review.
- Short bank names repeat around the world ("Caixa", "CIB", "BCP"). When such an
  alert prints the reader's own money and none of the other country's, it is the
  bank at home.
- A sign several countries share ("$", "kr", "دينار") stays open when no country
  is known, and when the bank that wrote serves only countries with other money
  (Chase for a reader in Canada, NBK for one in Jordan). Such a payment is never
  added; Review asks for it with the currency left empty.
- "09/21/2026" is one day everywhere, so it is read in every country; dates that
  fit two orders keep the country's own. A year in two digits ("el 10/10/26"),
  which the older reader leaves alone, is taken from this one.

### What is no payment

These are neither added nor asked about: codes, declined and announced payments
(a day still to come), requests, offers and reward rates, exchange rates,
parcels, ratings, "split this purchase", totals of a day, week or month, what
was spent on a kind of thing or on average, savings goals, what is left to spend
before a reward, what somebody could earn, bills that have to be paid, and
"5 transactions worth …". A pending card line may be the only word of a
payment, so it asks. `isToldElsewhere` and `isOffer` hold these rules; a
message they silence still takes back the row an older version wrongly made of
it.

- **Examples.** An amount in a sentence that opens with "Example:", "Ejemplo:",
  "مثال" or "例如" shows how an alert would read, and is silent.
- **Nothing moved.** A balance with its own column ("was EUR 214.66CR") and a
  limit that was changed ("von EUR 1.200,00 auf EUR 2.000,00") are silent. In
  the UAE and Saudi Arabia Review keeps listing them as a balance update.
- **A reward beside a payment** ("Hai pagato 4,50 € e ricevuto 0,45 € di
  Cashback") is not the payment. A reward alone is money received. What a month has
  earned, saved or left, told behind a payment at a named shop, takes nothing away
  from it; behind a month's spending it is one more figure of the summary
  (`BESIDE_THE_PAYMENT`).
- **What only asks.** An amount that is only near ("about $50"), one account
  credited and debited in one breath, and "your transfer to NAME" beside words
  of money coming in.
- **Somebody else's account.** "£50.00 has been credited to the account of Marta
  Berg", "auf das Konto von …", "на картку …" and "في حساب المستفيد" say where
  money went, not that the reader got it. It is never added as money received;
  Review asks which way it was.
- **A bank's account pays somebody.** In "¤ from NORTH BANK A/c *5512 credited to
  ANIL KUMAR" the reader may be either. Where that bank is the one that writes, its
  customer paid; where another bank writes, the name is the reader's (`isTheWriters`).
  Where the phone hides the sender, or the sender only begins like the bank's name,
  Review asks.
- **Totals.** "You have spent $512.00 with card 1234 since 2 October", "so far this
  quarter" and "from 2 to 12 October" count payments that were each told on their
  day (`OVER_A_TIME` in `world-tallies.ts`). "You spent £51.20 on your card" is one
  payment.
- **Codes.** A code to type in is no payment, though the text names the shop and
  the sum it is for ("123456 to pay £12.40 at Blue Door Books"). "Never share
  your code" under a payment is advice and holds nothing back. Neither does a
  number the payment carries itself, such as "Approval code 123456" behind a
  purchase the bank reports as done (`NUMBER_OF_PAYMENT`, `NUMBER_OF_APPROVAL`).
- **To be approved.** "Approve £12.40 to Blue Door Books", "… is waiting for your
  approval" and "Open the app to approve" come before the payment. The bank
  tells once more when it has paid.
- **Giving back.** "You refunded £12.40 to Ana Reed" is money that leaves, and is
  titled "Outgoing transfer" because it goes to a person. "The credit was
  reversed" takes back what had come in. "Your refund has started" and "¤ will
  be back in 5 days" are not money yet.
- **Offers.** "£3 back on your next order over £15" has its terms with it, and
  "You can earn £3 cashback" only a possibility. "Convert your spend of
  Rs.15,400.00 into 9 EMIs" is an offer about a payment told before. An offer
  printed under a payment that shows its card, day or balance takes nothing away
  from it.
- **Own pots.** Money moved into or out of a savings pot, jar or space of the
  reader's own is "Own account transfer", in about 25 languages. Interest, a
  friend's share and a business called a pot are not.
- **People and businesses.** A transfer to a name no person has is spending
  under that name; a transfer to anyone who may be a person keeps "Outgoing
  transfer", and that name never leaves the phone.
- **A shop over a bare amount** ("Tesco £2.80") is a purchase only in a bank's
  own app, only when the whole name is a shop that country knows, and never in
  a broker's app.

### Money that is no spending

These rows keep the balance right and stay outside spending and income.

- **The bill of a credit card.** Every purchase on the card has been counted on
  its own day, so the bill must not be counted again. The bill taken from the
  account ("Your credit card bill of £120.50 has been paid",
  "Kreditkartenabrechnung … abgebucht", "liquidación de tu tarjeta",
  "信用卡已还款") and the card company's thanks for it ("Thanks for your payment to
  your Barclaycard") are "Card payment", marked. The card company's name is enough
  ("£64.10 was paid from your account to BARCLAYCARD"); a shop whose name only
  sounds like one ("CARD FACTORY") is spending. Where the text names the card's
  digits, the bill of that card gets smaller. `PAYS_CREDIT` in
  `world-alert-reader.ts` holds the shapes. A bank's name before the word counts
  the same: "AED 2,000.00 transferred from A/C … to NORTH BANK Credit Card" is a
  bill too (`TO_ITS_CREDIT_CARD`), because the purchases on that card are told by
  its own bank.
- **Paid with the card.** Where somebody else is named as the one who was paid,
  it is a purchase: "Your payment of $12.40 to SPOTIFY was charged to your credit
  card", "Pago a SPOTIFY con cargo a tu tarjeta", and also "Credit card payment"
  over the name of a shop (`PUT_ON_CARD`, `NAMED_ON_CARD`, `worldBoughtWithCard`).
- **Wages the reader pays.** "Salary of AED 1,800.00 paid to … from your account" is
  an "Outgoing transfer", in the UAE and Saudi Arabia too. Wages are income only
  when the words show that they reached the reader: "credited", "received", or the
  name with the reader's own account digits. "Salary paid: … to NAME" without
  either is asked about.
- **Money that came in without a reason** is an "Incoming transfer". The row itself
  asks what it was, and it is no income until the person says so.

### The shop, the digits and the day

- Many banks keep one place for the shop: "MIGROS TICARET A.S. isyerinden",
  "ドトール（買物） 420円", "对方户名:…", "(PRLV SEPA FREE MOBILE)". `PAID_SHAPES` in
  `world-alert-event.ts` lists those places; one of them wins over any guess
  from the words around a name. A name in a later "if you do not recognise it"
  sentence is never the shop.
- Google Wallet and Samsung Wallet title a tap with the shop, so their title is
  the shop even when a word in it means something ("TfL Travel Charge").
- A heading that only says who writes ("Message from Citi", "Уведомление от
  Сбера", "إشعار من …") is taken off the notice before anything is read. It is
  never the shop (`WHO_WRITES`). One that names the payment ("Avis de
  prélèvement", "Aviso de compra") is read with the rest (`TELLS_OF_PAYMENT`).
- Card digits are the reader's own or none: the number money was sent to
  ("لرقم 010****2034") and the payer's account give the row nothing. Two or
  three printed digits stay unshown, because the app stores four.
- The printed day is read in each country's order, in the Thai, Taiwanese and
  Iranian calendars, and only when it is close to the day the message came. A
  day behind "Date:" goes before one inside a description.

### Who sent an iPhone text

An Android text carries the sender's registered name. The iPhone's automation
hands over any message, and names the sender the way the person saved it: "Mom",
"John Smith", "+44 7700 900123". `src/lib/text-sender.ts` therefore answers one
question before a live iPhone text may be added by itself: is this name a
bank's or a wallet's? It knows the names banks write under in all countries,
full bank names as people save them ("Commonwealth Bank", "Chase Alerts", "HSBC
UK"), and India's registered headers except the advertising ones. A name people
have too ("Dave", "Chase", "Marcus") counts only with the word bank behind it or
when the text gives the same name as its own. A phone number, an e-mail address
or anybody else's name is asked about, whatever the message says.

Message History gives no sender at all. There a message is added only when its
words show a finished booking on the reader's own card or account, or when the
text itself shows that a bank or a wallet wrote it.

A live record goes through two stages (`ios-local-capture.ts`). First the reading
every message gets, `parseLocalMessageRecord`. What stays open outside the UAE and
Saudi Arabia then goes to `parseLocalMessageRecordPossible`, which adds a movement
the words and the sender leave no doubt about and asks for everything else. An app
that is not named is trusted like a text: a shop over a sum is a question there.

### What one answer teaches

Words nobody listed are still the same words the next time. A question therefore
keeps the layout of its message: the words and signs in their order, around a
sum, a name, a day and a card (`confirmed-layout.ts`). When the person says what
it was, the next message of that sender with exactly this layout is added without
a question, and so are the waiting questions of the same layout. All of them carry
"Auto-added — check" and Undo.

- **What is kept.** No text: each word is a digest under a key that never leaves
  the phone, and sums, names, days and digits are not kept at all. Up to 120
  layouts; when it is full, the one learned longest ago goes, and what the person
  taught on purpose goes last.
- **What is learned.** Which figure is the payment, which way it went, and whether
  it stayed between the person's own accounts. The name is read anew each time.
- **What is not.** No layout is kept for the UAE and Saudi grammar, for a private
  number, for a message without words of its own, or where the answer cannot tell
  which figure was meant. The setting, the sender, the money, the size of the sum
  and the day are checked as before.
- **Taking it back.** Correcting the side or the amount of the row, deleting or
  undoing it removes what was learned from it. A new name or category does not. Tests: `confirmed-layout.test.js`,
  `answer-lesson-taken-back.test.cjs`.

### Shop names on card lines

- **Branch and place.** In the UAE and Saudi grammar a known shop or a kind of
  shop may be followed by its branch or district ("CARREFOUR MARINA", "ASTER
  PHARMACY KARAMA"), and a name may hold a word that ends in s ("THREE BROTHERS
  CAFE"). A word of status behind the name is never a branch: "BLUE HARBOR
  declined on 12/10" is a refusal, and so are cancelled, reversed, on hold and
  the like (`receiptMerchantLength` and `TERSE_REFUSAL` in
  `principal-posting-guards.ts`).
- **Lines with a star.** "UBER *TRIP HELP.UBER.COM", "DD *DOORDASH CHIPOTLE" and
  "PAYU*SWIGGY" are written by a payment service. The service's code is taken
  off, the platform keeps its name, and its category and logo follow
  (`platformOfDescriptor` in `brand-categories.ts`). Words behind a platform's
  star that could be a person ("PATREON *ANNA MEIER") are left as the bank wrote
  them and are never looked up as a logo.

### The UAE and Saudi Arabia

Their grammar still decides, with five additions, each covered by tests:

- a foreign purchase takes the riyal figure the bank prints as "Total"/"الإجمالي"
  instead of an estimate from the day's rate;
- a labelled transfer receipt that reaches the iPhone without a sender is asked
  about; before, it vanished;
- a Google Wallet or Samsung Wallet tap is added and then pairs with the bank's
  own alert, as in every other country; before, it was dropped;
- a known shop followed by its outlet number ("CARREFOUR 12, DUBAI", "ENOC SITE
  1065") is added; before, the number made it a question;
- a purchase taken back that Saudi banks tell in fields ("عكس عملية نقاط بيع",
  "رد مبلغ عملية شراء") is money back; before, it was booked as a second purchase.

### One tap, two notices (Android)

A payment by phone is announced by the wallet and again by the bank.
`wallet-tap-pairs.ts` keeps the bank's alert and lets the tap go: same side,
currency and amount, the same card, within two minutes, or within ten when both
name the same shop. Abroad the tap's figure is an estimate, so the bank's may be
up to five percent away within the two minutes. When either alert prints no card
digits and the two name different shops, it may be two payments, so the person is
asked. A tap confirmed in Review still looks for its bank's alert, and a payment
the person has edited or confirmed keeps their words and takes the bank's charge.
One tap pairs with one notice of the bank's app and with one text of the same
shop. The iPhone's Apple Pay rule is separate and unchanged.

Two taps at one till ("TfL £1.75" twice) are never merged without a word. Within
20 seconds the second is the wallet's notice posted once more. From then until
two minutes it can be a second ticket, so it is asked about in Review, beside the
first payment; another shop or another card is a payment of its own. When the
bank tells of both, they are two payments and an open question about the second
closes by itself. With one bank alert for two taps the first gets it and the
question stays.

### How well it reads

A number counts only for messages the reader had never met. Once the misses have
been looked at, the same set is practice. Each row below is the first run, and
was measured before anything was changed because of it.

| Set, first run | Android | iPhone, live | iPhone, old texts |
| --- | --- | --- | --- |
| `holdout-world`: 386 payments in 150 countries, written from knowledge | 92 % | not measured | 86 % |
| the same set, version 1.0.8 | 20 % | not measured | 24 % |
| a second closed set, written from knowledge | 94 % | 93 % | 89 % |
| messages real banks sent, found in public sources: 578 payments, collected in the third round | 77 % | 78 % | 77 % |
| the last 248 of them, from 33 countries | 78 % | 81 % | 77 % |
| an independent reviewer's 355 payments in 116 countries, written from memory | 98.6 % | 98.3 % | 98.0 % |
| another reviewer's 246 payments in 139 countries, written from memory | 99.6 % | 98.0 % | 99.2 % |

- **Real messages are harder than written ones.** Banks shorten, leave out and mix
  languages. After one answer per layout the last 248 reach 90, 90 and 85 %.
- **99 % is not reached on messages banks really sent**, and no sentence may claim
  it. What is left are layouts nobody has seen. Only messages from users can close that gap, and whether they may
  be sent is the users' decision.
- **Collected messages are not in this repository.** They belong to the people and
  banks that wrote them. The tests use invented lines only.
- **The last five reviews were no measure of daily life.** Their 587 messages from
  51 countries, 480 from 42, 516 from 47, 402 from 41 and 333 from 22 were aimed at the
  newest rules, to find where they reach too far. What they found was repaired, and own variants of each are
  pinned.
- None of these numbers says that a bank is supported.

What the tests hold on to is practice, there to stop a later change from undoing
anything: the floors in `holdout-world-floors.json` and `world/floors.json`
(`world-alert-library.test.js`), some 7,780 pinned lines on all three phones, a
third of them must never be added (`world-alert-cases.test.js`), everyday headings
and small print over ordinary payments (`world-alert-everyday.test.js`), and the parts
one by one (`world-alert-units.test.js`). A new honest number needs a new set (see
`scripts/parser-global-eval/holdout-world/README.md`).

### Patterns are worked out while the app is bundled

The reader's patterns name letters of every script (`\p{L}`), and the phone's
JavaScript engine spends most of its start-up writing them out. `scripts/metro/ready-patterns.cjs`
does that work while the app is bundled for production: it evaluates the patterns
that stand at the top level of `src/lib/*.ts` and writes them down finished, without
the names of letters. Development and tests run the source as it is, and
`ready-patterns.test.cjs` compares the two. Patterns belong at the top level of a
module; one built inside a function is worked out on the phone each time. On the
engine's command line the reader's modules load in 49 ms, against 1,342 ms without
this step and 146 ms in version 1.0.8.

The iPhone's instant notice reads with a copy of its own, one JavaScript file that
iOS evaluates for each alert that arrives in the background
(`scripts/generate-ios-background-parser.cjs`, at most 6 MiB and 96 modules). It has
two seconds and falls back to a notice without details. Loading it and reading the
first Saudi text takes about 0.4 s on a Mac without the faster engine, against
0.17 s in version 1.0.8.

## Fixture provenance

Every fixture must say whether it is:

- `standard-derived`: sanitized from a bank/network standard;
- `synthetic`: invented to exercise a grammar edge;
- `consented-redacted`: a real alert, redacted locally with explicit consent.

Synthetic and standard-derived fixtures can build and review a pack. They can
never contribute to an automatic-import score. Every benchmark fixture records
its institution, channel, template version and authoring/held-out split.
Evaluation uses only consented, redacted, held-out real alerts, and the gate
closes if one institution/channel/template version appears in both splits.

## Best-effort automatic posting (unverified formats)

The gates below decide when a pack becomes *verified*. Separately, by product
decision, an alert in an unverified format may be added before that, through
one policy only: `decideBestEffortAutoPost` in `src/lib/best-effort-autopost.ts`.
It never touches the UAE/Saudi launch grammar or a certified template. It never
runs for an AE/SA sender or an alert routed to AE/SA. When the launch grammar
declines such an alert on a non-Gulf ledger, the strict, unmarked universal seam
that shipped before this policy still applies, and the setting does not affect
it. Every guardrail is required:

- the setting "Add new kinds of bank alerts automatically" is on (the
  default; off restores review-first for every unverified format);
- the universal parser reads `posted`, and an independent wording guard finds
  no pending/hold/authorisation, request, declined/failed, reversed/cancelled,
  OTP/verification, promotion, statement/bill/due/reminder or future/scheduled/
  mandate language (English, French, German, Spanish, Italian, Dutch,
  Portuguese, Arabic; the worldwide reader asks the same of its own 83
  languages before the policy sees its event). Temporary authorisations, holds
  and charges are refused. A purchase the bank calls "authorised" or "approved"
  is the only word many banks ever send of it, so it is a payment. One it calls
  pending is never added: a text or notice that names the reader's card is asked
  about, a bare one may stay silent. Lure wording is refused whoever sent it:
  money owed, promised or waiting to be released ("you're due a refund",
  "due to receive", "entitled to", "to release the funds", "verify your
  details", "use the payment link to receive", "sent by mistake, send it
  back"), unconfirmed charges ("we noticed a purchase", "confirm the
  following") and future shop collection ("amount to be paid"). Advert and
  shop wording ("apply now", "Hurry", "using code", "get paid", "earn up to",
  "pay now", "will be delivered", "track your order") is tested with the
  merchant descriptor masked, so a shop called HURRY CURRY or PAY NOW PARKING
  is a name, not wording. A bank's own trailing promo footer ("Apply now for
  a personal loan", "Earn up to 7.5% on FD", "Get paid up to 2 days early",
  "Track your order", "To deposit cash anytime use ...", "Reward points will
  be added") is set aside only when the rest of the text states a completed
  movement and names the reader's own card or account tail or comes from a
  registered header. A shop order number with a callback hook, a "refund is
  available" line and an "If any dispute" desk are refused unless the text
  states a completed movement on the reader's own card or account tail;
- no link whose call to action is dispute/verify/cancel/claim/accept/log in
  (and similar): "If this wasn't you, dispute here: http://…" is smishing
  bait, so the money sentence before it is never posted. It counts when the
  action is imperative at the link ("here", "now", a colon), a weak verb
  (update, log in, sign in, receive, get) names the person's own details or
  money, or the link is a shortener, a lookalike registrable domain or a
  spoofed one ("chase.com-refund.example"); a weak verb with "now"/"here"/a
  colon counts unless the link is the header brand's own domain or an app
  store; in a "Not you?" sentence a hyphenated domain counts only when it
  borrows a brand or security word and is not the alert's own brand
  ("chase-x.example" does; "first-direct.com", "credit-agricole.fr",
  "co-operativebank.co.uk" do not). A purpose-clause footer to a plain domain
  ("To dispute this charge visit www.chase.com/dispute"), a bank subdomain
  ("Sign in at secure.chase.com"), an app store, "Report Dispute", "To cancel
  alerts, visit …" and "Not you? Visit chase.com/fraud" are not.
  The same check keeps a certified template out of automatic posting;
- no wording that withdraws or questions the money sentence: fraud prompts
  ("Fraud alert", "Was this you?", "Did you authorize this?", "Reply Y/N",
  "flagged", "held", a security or bare code — never an auth, approval or
  merchant code — "that we blocked", "under review"), an unnamed
  payer ("Somebody paid you $500!"),
  earn-per-event adverts ("Earn $5 every time…", not "Earn 5% back on
  groceries"), "Tap to accept", or a question or
  condition about the payment itself ("Has JORDAN paid you $48.20?", "If
  JORDAN LEE paid you $48.20, …");
- money that is a new movement of the person's own cash: a purchase converted
  to EMI/instalments, airtime received, a merchant's own order notice (it
  repeats the bank's debit alert) and a fund crediting units are not auto-added.
  A payment to the person's own credit card is added as "Card payment", which is
  neither spending nor income. Whether such a message then appears in Review is the refusal inspector's decision;
  on the iPhone History import most of them are not imported at all. These
  checks apply only to automatic posting; user-taught (learned) templates
  keep their own wording guard;
- no ordinary telephone number as the sender (`isPrivateNumber`: nine digits or
  more). Anybody can write from one and print any four digits as "your account",
  so such a text is asked about, whatever it says. Not counted as ordinary are the
  toll-free numbers of North America, the company lines of Iran, China (106…) and
  Korea (15xx to 19xx) and the longer codes of South Africa. In South Africa and
  Taiwan the networks carry no sender names and banks have only such numbers, so
  there the next rule decides;
- the unverified-sender rule. It applies to the numbers that are left (seven or
  more digits), an e-mail address or a generic word ("INFO", "ALERT", "SMS",
  ...), and to a BLANK sender: a credit from such a sender, or a debit
  whose only hook is a callback ("Not you? Call ..."), must name one of the
  reader's own cards or accounts by its tail next to an own-instrument word
  ("A/c XX4410", "card ending 4421", "Acct: ******1736", "حساب رقم XXXX1234",
  a masked IBAN "account BH19BBKUXXXXXXXXXXXX74").
  A masked figure elsewhere (a payer's phone "0712***678", "Ref *4410") does
  not count. Otherwise it waits in Review (`unverified-sender`). A registered
  alphanumeric header, a carrier short code (three to six digits) or an app
  package is not affected. A BLANK sender (an iOS Messages History record —
  iOS 26's Find Messages exposes no sender — or pasted text) is treated as
  unverified for these two shapes, because it is the iPhone's main history
  path and a fake "You have received Ksh 17,500 …" with no lure word and no
  link would otherwise be booked as income; such a credit waits in Review
  with its amount filled, unless it names the own tail, matched an exact
  certified bank template (latam-alert-templates) or carries what only a bank's
  or a wallet's own receipt carries (its wording with a reference or the new
  balance). A caller that does not
  know the sender at all (the push semantic path, which has its own
  package-trust gate) is unaffected. Known trade-off: the credits of a bank that
  alerts from a toll-free or a short national number (Swedbank Latvia's 29610101
  on Android) wait in Review when they print no own account or card tail;
- a link (http, www., a short-link or a lower-case domain path) blocks
  auto-add unless the sender is a registered header (two letters or more),
  short code or app package, or the sender is blank and the text states a
  completed movement on the own account or card tail with no call to action
  at the link (UCO's "A/c XX8360 Credited … Report Dispute <link>");
- a supported family (purchase, cash withdrawal, refund, fee, utility,
  recurring payment, transfer) whose direction matches it: refunds are
  credits, transfers must state their direction and post as transfers;
- exactly one principal amount (a role-separated balance is allowed);
- an explicit ISO currency or proven symbol. A shared symbol (`$`, `¥`, `Rs`)
  resolves only to the user's own country's currency, so a `$` alert for a
  user in Germany stays in Review;
- a date that is not in the future;
- foreign money converts only with a dated rate already on the device (or the
  card's own charged figure checked against one), otherwise Review with
  `fx-rate-unavailable`;
- a pinned ledger currency, so a best-effort row can never make a batch
  mixed-currency (an AED/SAR ledger additionally requires a single non-Gulf route).

Refusals of a "money arrived" claim from a phone number, e-mail, generic
header or no sender wait in Review rather than being dropped when the text
carries something only a bank or wallet writes (a rail such as M-PESA, Pix,
UPI or Zelle, a balance, a reference or a transaction code) and is not a
personal chat ("from me", "I sent it", "did you get it"). A completed
movement from a registered header refused only by advert, shop-notice or
order-callback wording also waits in Review.

Posted rows still pass the import planner's duplicate guard and Wallet
near-match hold. Each carries `bestEffort: {v, format, market}`, with
code-owned identifiers only and never message text. The format begins with the
reader that made the row: `universal`, `semantic`, `world`, `balance` (the
printed balances prove the movement), `checking` (a known bank whose only doubt
was an unread status) or `ai`. A best-effort row never
stores the message excerpt that low-confidence rows otherwise keep. The row is
shown as "Auto-added — check", with "Looks right" (clears the marker), edit
(saving clears it) and "Undo — remove" (after a confirmation). A proven reading
of the same alert that later merges into the row also clears the marker.
Undo, deletion, undoing the import batch and deleting the account all remove
marked rows and record bounded tombstones in the same state write: the exact
source key, plus the observation time with ledger currency and amount
(`t{ts}:{currency}{minor}`). Rescans, parser re-reads and History imports then
skip that reading. A different amount at the same time is a different movement
and is not suppressed. The setting is mirrored in the foreground store and in the
killed-process Android capture wake. A failed save reverts the switch. Transactions
can be filtered to "Auto-added to check", and Review links to that list.

Channels: Android SMS inbox and delivery, Android bank-app notifications
(including green semantic generalisation, which uses the same policy with the
`semantic` format prefix), the iOS Messages History import and iOS live capture
(`ios-local-capture.ts`), all under the same setting. The iPhone's instant
notice (`ios-background-alert-parser.ts`) reads with the policy off: it can say
what an alert states, and never adds a row. None of this is a claim of verified
coverage for any bank outside AE/SA.

An alert a recognised Qatari, Kuwaiti, Bahraini or Omani institution routes is
decided by `decideGulfNeighbourPosting` instead (see "Gulf neighbours" above).
It reads the alert with the launch grammar as it is, without widening it or
changing what it reads for AE/SA, under the same setting, marker, wording,
future-date and FX guardrails. What it declines stays in Review.

## AI reading of unrecognised alerts (optional on-device model)

The removed E5/ONNX tagger is inert. The current reader uses the existing
Apple Foundation Models/Gemini Nano bridge for **Review only**. Alert inference
is **off by default for launch** while usefulness remains unqualified. The
explicit experimental build flag `EXPO_PUBLIC_WAFRA_AI_ALERT_PREFILL=1` may
enable it for evaluation; no capture-triggered download occurs:

- **Scope:** unfamiliar ignored/unrecognized alerts or unknown-family generic
  Review, while source is still available in Android inbox/delivery/push,
  iOS live capture or Messages History. Known parsed rows, AE/SA routes,
  historical ledger repair, OTPs, statements, card payments, pending/failed/
  future activity and deliberate nonposting refusals are not model inputs.
- **Authority:** `ai-alert-source-contract.ts` enumerates deterministic source
  money IDs. The model can select one allowed ID, propose a family and copy
  short exact merchant/date quotes. It cannot output money values, currency,
  direction, completion or instrument identity. Ambiguous principals and
  calendars remain unresolved; balance/limit/fee decoys, due dates, issuer
  headers, account-holder/lifecycle fields and support text are excluded.
  Source ownership can correct a misread profile date/payee but cannot replace
  a genuine known field. Every result requires confirmation in Review.
- **Privacy and bounds:** no cloud inference, raw-source persistence or eager
  model download. Stored Review contains source-free facts and only closed
  provenance codes. One inference attempt per scan/drain/import, a 2.5-second
  whole-request deadline and opt-out/stale/cancellation checks protect capture.
  Missing, unsupported or invalid model output preserves deterministic handling.
- **Posting:** the current reader never calls the legacy `gateAiAlert` posting
  gate. Every legacy per-language automatic-posting gate stays off; toggling an
  environment flag cannot make this reader post. The verifier remains off.
- **Qualification:** local source tests and native source compilation pass,
  but eligible-phone usefulness, memory/latency and language coverage need
  real-device evidence. Apple host inference was unavailable and its reported
  languages omitted Arabic. Portable Qwen0.6B and Qwen2.5-1.5B candidates failed
  this mixed-provenance source usefulness evaluation. Neither is shipped. The
  separate personal bank-format flow is now implemented using keyed,
  authenticated structures and two distinct user-confirmed alerts. It fills
  eligible missing Review fields without model inference or automatic posting;
  it does not qualify a bank or change these model findings. See
  [private bank-format evidence](test-evidence/2026-10-12-private-bank-formats.md).

Evidence: [12 October source/model evaluation](test-evidence/2026-10-12-ondevice-alert-ai.md).
Older tagger results remain historical evidence in
`docs/test-evidence/2026-09-25-parser-ai-phase2.md`.

## Automatic-import gates

Per market/bank pack, automatic import requires:

- at least 300 consented, redacted held-out real fixtures across at least five institutions;
- at least 60 held-out non-posted alerts and 10 examples of every required
  purchase, transfer, cash, refund, fee, utility, recurring, statement, balance
  and authentication family;
- at least 20 failed/declined and 20 future/pre-debit held-out alerts;
- posted-vs-non-posted precision of at least 99.7%;
- posted-transaction recall of at least 95%;
- exact posting-status accuracy of at least 99%;
- exact amount, currency and direction of at least 99.5%;
- family precision of at least 98%;
- recurring-alert precision of at least 98%, preferring lower recall to false recurring labels;
- duplicate-creation rate no higher than 0.1%;
- zero forbidden imports;
- zero regressions in the complete UAE/Saudi suite.

These are engineering launch gates, not regulator-provided thresholds. Passing
them makes a pack eligible for a limited bank/template rollout; it does not
turn on an entire country. Physical shadow telemetry and user confirmation
remain required before broader enablement.

The recurring-alert metric measures single-message classification only. It is
not a subscription-accuracy claim. Subscription accuracy requires a separate
held-out sequence benchmark through the history-based detector, including
variable utilities, mandate lifecycle changes, cross-account fees and explicit
user dismissals.

## Source-backed extraction and history parity (parser 67)

Public source grammar now covers Arabic labelled purchases, remitters and
billers, one-to-one Arabic presentation forms, structured Debit/Credit account
fields, Tanzanian `TSh` principal/fee/balance fields, and explicitly processed
or posted withdrawals. A heading can state direction without proving completion.
The source spans still index the original text. Contracted negations such as
“haven’t processed” refuse the automatic path.

Paired “total of / minimum of … due” and generated credit-card statement
sentences retain native totals and minimums. Shared `Rs` remains ambiguous
without documented routing; incomplete date years stay unresolved. Fees,
rewards, other instruments and card prefixes cannot supply debt or target-card
identity. Labelled funding-account repayments retain the debit settlement role
without inventing the paid card or headroom.

Generic Review admission now reaches the source-backed receipt and field-list
layouts. It grants no institution certification. Since parser 77 a complete
labelled receipt may also be added with the check marker (see "Which reading is
added").

Card repayments: with the existing unverified import setting enabled, a completed
repayment that names a credit card is added as "Card payment" on every capture
path, History included (see "Money that is no spending"). The planner preserves
the best-effort marker and the Undo tombstone; repayments remain settlements
rather than ordinary spending. What the text leaves open (which card, whether it
was a credit card, an amount without its currency) stays in typed Review with the
payment's facts. Unverified statements stay in typed Review globally until debt
records have a visible provenance and Undo flow. Mature UAE/Saudi paths retain
their existing behavior.

The executable regressions use fictional values in public-source layouts.
The private research corpus is not posting ground truth or a worldwide accuracy
benchmark. See `docs/test-evidence/2026-10-11-universal-parser.md` for fresh local
verification and limits.
