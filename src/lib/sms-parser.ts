import { EN_CREDIT_PENDING_STATUS, AR_CREDIT_PENDING_STATUS, hasCreditCondition, hasLeadingCreditCondition, hasPendingCreditStatus, normalizeCreditText, isRefundRequest, hasSettledCreditReceipt, hasPastCreditEvent, creditSourceDisposition, isHistoricalCreditClaim, creditQualificationScope, hasUnsettledCreditToken, completedDebitBesideCredit as splitDebitBesideCredit, hasConditionalDebitLead, mentionsCredit } from '@/lib/credit-settlement-guards';
import { categorySupportsType, readMerchantCategoryOverride } from '@/lib/categories';
import {
  bankFromMessage,
  bankFromSender,
  getActiveMarket,
  globalCategoryKeywords,
  keywordsForMarket,
  MARKETS,
} from '@/lib/markets';
import type { BestEffortMarker, CategoryId, PaymentProcessor, TransactionType } from '@/lib/types';
import { isCardNumberBeforeAmount, localMoneyPrefixPattern, malformedLocalMoneyTokens, opensADay } from '@/lib/bank-amount-tokens';
import { convertMinorUnits, currencyExponent, originalMoneyFields, type MinorExponent } from '@/lib/fx';
import { CURRENCY_MINOR_UNITS } from '@/lib/currency-metadata';
import { cachedReferenceQuote, quoteFitsDay } from '@/lib/fx-rates';
import { isBnplProviderSource } from '@/lib/bnpl-providers';
import { getActiveCountry } from '@/lib/country';
import { platformOfDescriptor } from '@/lib/brand-categories';
import { finalMovementRefusal, completedArabicPrincipalReturnTarget, withoutUnrelatedPendingTransactionStatus, hasExplicitPersonalMoneyClaim, hasLocalizedVerificationCode, hasClickLinkPrompt, hasLinkCallToAction, hasMobileMoneyCallback, isLeadingNumericDiscountOffer, isUnqualifiedPeerTransferClaim, isUnpostedCardBalanceClaim, isQualifiedCardRepaymentReceipt, isUnqualifiedCardCredit, isUnqualifiedCardRepayment, isCompletedPrincipalRefund, isCompletedExpensePrincipal, hasCompletedExpensePredicate, hasIncompletePrincipalReference, hasSelectedPendingTransaction, isHedgedPrincipal, isIncompletePrincipal, refundPrincipalStatus, type PrincipalSpan } from '@/lib/principal-posting-guards';
import { withoutGeneralNotes } from '@/lib/stated-outcome';
import { extractUniversalMoney } from '@/lib/universal-money';

/* ────────────────────────── Arabic normalisation ──────────────────────────
 *
 * UAE banks send the SAME alert in Arabic, in English, or with both halves in
 * one body — and the Arabic side arrives spelled a dozen equivalent ways.
 * Rather than a second parser, the message is normalised into ONE spelling so
 * the existing grammar can carry an Arabic vocabulary alongside its English
 * one.
 *
 * Two strings come out of it, deliberately:
 *
 *   source  the bank's own text, returned as `raw` and shown back to the user
 *   clean   source minus invisible marks — DELETIONS, so it is shorter
 *   folded  clean with orthography folded 1:1 — SAME LENGTH as clean
 *
 * All matching runs on `folded`; every substring shown to the user (a merchant
 * or biller name) is sliced out of `clean` at the folded match's offsets. That
 * only works because folding is strictly one code point to one code point: cut
 * the name out of `folded` instead and the user sees "هييه كهرباء" where the
 * bank wrote "هيئة كهرباء" — a corrupted merchant name that also splits the
 * merchant-override key in two.
 *
 * THE TRAP: every Arabic literal in this file is written POST-FOLD. No ة, no
 * ى, no أ إ آ, no ؤ, no ئ, no tatweel, no Arabic-Indic digits — a rule written
 * with them can never fire, because the input no longer contains them.
 */

/** Bidi controls, joiners, tatweel and harakat: decoration, never meaning. */
const INVISIBLE_RE =
  /[\u200B-\u200F\u061C\u202A-\u202E\u2066-\u2069\uFEFF\u0640\u064B-\u0655\u0670]/g;
const NBSP_RE = /[\u00A0\u2007\u202F]/g;

/**
 * Deletes what carries no meaning. A single RLM between "AED" and the digits
 * nulled an entire message, and banks inject them around every number in an
 * Arabic or bilingual body. Tatweel is elective letter-stretching used for RTL
 * justification ("درهــم" is "درهم"); harakat are vowel marks ("مطعمٌ" is
 * "مطعم"). Both appear inside templated bank alerts.
 */
export function stripInvisible(s: string): string {
  return s.replace(INVISIBLE_RE, '').replace(NBSP_RE, ' ');
}

/**
 * Strictly 1:1 orthography folding — the length of the string never changes,
 * which is what lets merchant names be sliced back out of the un-folded text.
 *
 * The digits are not cosmetic: JS `\d`, `\w` and `\b` are ASCII-only, so
 * NOTHING numeric matches until "١٢٣" becomes "123" (and `normalize('NFKC')`
 * will not do it — the mapping has to be explicit). The two separators are
 * money bugs in their own right: U+066C is a thousands separator, so
 * "AED 12٬345.67" was recorded as AED 12.00, a 1000x under-record with no
 * error and no null; U+066B is a decimal point, so "AED 150٫75" silently lost
 * its 75 fils.
 */
const FOLD_MAP: Record<string, string> = (() => {
  const m: Record<string, string> = {
    'آ': 'ا', 'أ': 'ا', 'إ': 'ا', 'ٱ': 'ا', // آ أ إ ٱ → ا
    'ى': 'ي', // ى → ي
    'ة': 'ه', // ة → ه
    'ؤ': 'و', // ؤ → و
    'ئ': 'ي', // ئ → ي
    '٫': '.', // ٫ arabic decimal separator
    '٬': ',', // ٬ arabic thousands separator
    '،': ',', // ، arabic comma
    '؛': ';', // ؛ arabic semicolon
  };
  for (let i = 0; i < 10; i++) {
    m[String.fromCharCode(0x0660 + i)] = String(i); // ٠-٩
    m[String.fromCharCode(0x06f0 + i)] = String(i); // ۰-۹ (extended)
  }
  return m;
})();
const FOLD_RE = /[\u0622\u0623\u0625\u0671\u0649\u0629\u0624\u0626\u066B\u066C\u060C\u061B\u0660-\u0669\u06F0-\u06F9]/g;

export function foldOrthography(s: string): string {
  return s.replace(FOLD_RE, (ch) => FOLD_MAP[ch] ?? ch);
}

/** Both stages, for callers that only need something matchable. */
export function normalizeArabic(s: string): string {
  return foldOrthography(stripInvisible(s));
}

/** Does this text contain Arabic script at all? Guards every Arabic-only rule. */
const ARABIC_RE = /[\u0600-\u06FF]/;
/** Arabic letters, post-fold. `\b` and `\w` are useless here — they are ASCII. */
const AR_LETTER = '\\u0621-\\u064A';

export interface ParsedCard {
  last4: string;
  /**
   * `unknown` when the message names a card but never says which sort.
   *
   * This used to fall back to `debit`, which is evidence the message did not
   * contain. "Card ending 7720" and "Credit Card ending 7720" are the same
   * physical card, but the invented debit made them two accounts — one real,
   * one a phantom that every later alert missed. A real ledger ended up with
   * twelve FAB accounts and four ADCB accounts for two cards, and because the
   * statement and the payment landed on different ones, no card ever showed as
   * settled.
   *
   * The resolver decides what to attach an unknown-kind alert to. The parser's
   * job is only to stop asserting a fact it was never told.
   */
  kind: 'credit' | 'debit' | 'account' | 'unknown';
}

/**
 * Bump whenever a parsing rule changes in a way that would read an ALREADY
 * IMPORTED message differently.
 *
 * A message is imported once — its fingerprint is remembered so it can never
 * arrive again — and the routine scan only ever looks at messages newer than
 * the last one it saw. So without this, every parser improvement applies only
 * to the future: the card payments a user has already received stay filed as
 * spending forever, however well the parser learns to read them.
 *
 * When this differs from the version recorded in state, the next scan re-reads
 * the whole inbox instead of the tail. Existing rows are not duplicated —
 * `seenSms` recognizes them by fingerprint — they are healed in place.
 *
 * 10: the merged parser. Every message in an existing ledger has to be re-read,
 * because the direction rules changed underneath them: a AED 10,000 salary
 * credited to an account was being stored as an EXPENSE, and a re-scan is the
 * only thing that reaches those rows. `healPatch`'s `directionChanged` branch
 * is what writes the corrected `type` back — a version bump without it produces
 * a full re-read that reads everything correctly and then stores nothing.
 *
 * 12: category coverage. Two new categories (`software`, `investing`) and a
 * large vocabulary extension, which means the stored CATEGORY on rows already
 * imported is now wrong on exactly the rows this was meant to fix — every AI
 * subscription still says Entertainment, every brokerage transfer still says
 * Other. Those rows are the point of the change and a re-read is the only thing
 * that reaches them.
 *
 * 13: bill reminders that were booked as charges. A due-date notice whose only
 * debit word was "if you have already paid" — or the "paid" inside POSTPAID —
 * imported as a real expense; one user carried twelve AED 775.81 e& charges for
 * a bill that was only ever due. Those rows are already in the ledger and
 * healPatch cannot delete a row, so the re-read is what reaches them: the
 * billDue branch of buildImportPlan now drops the expense the old parser made.
 *
 * 14: Grubtech out of Dining. It sells a POS system TO restaurants; the word
 * looks like food and is not. One user carried 55 charges of AED 1,295.63
 * against a dining budget for a software subscription. Correcting the rule
 * reaches those rows only through healPatch's new deliberate-category branch,
 * which needs this re-read to run.
 *
 * 15: Three parser changes landed on 14 without bumping it, which meant none
 * of them could reach a row already in the ledger. That is the whole point of
 * this number, so the miss is worth naming:
 *   - the e&/Etisalat bill receipt no longer writes the BILLER's figures onto
 *     the user's own account. Untouched, a stored row keeps a snapshot that
 *     set one user's debit card balance to AED 0.00 and reported AED 681.45
 *     owed on a card holding no debt;
 *   - MCD-<store code>, CENTRAL <mall>, Gowabi, Muang Boran, Don Muang,
 *     e-visa and Zain now have categories, and an existing row reaches them
 *     only through healPatch's deliberate-category branch, which needs this;
 *   - declined messages are recognised by an exported predicate the hydrate
 *     migration uses.
 *
 * 16: merchant/category reconciliation. Named person-to-person transfers and
 * bare payment processors are now marked as structurally understood instead
 * of repeatedly asking the user for a spending category; bounded merchant
 * evidence from the UAE accuracy corpus and the Saudi market pack reaches
 * already-imported rows through the normal heal path.
 *
 * 17: ATM withdrawals use their own expense category. The structural title is
 * exact, so stored parser-owned ATM rows can be re-filed without using the
 * machine's mall/street address or changing a category the user chose.
 *
 * 18: non-posted corpus repairs. Long OTP challenges whose merchant contained
 * punctuation, returned direct-debit requests and Google's temporary card
 * verification holds could all be mistaken for settled expenses. A full
 * re-read also repairs generic FAB credits that were hidden as self-transfers.
 *
 * 19: adversarial full-inbox safety. Explicit pending transactions are
 * suppressed, contact-number tails are removed from merchant identity, and
 * an outgoing payee can no longer create an income-only category. Import
 * planning also recognizes one retained local SMS across amount/FX parser
 * corrections, so this reread cannot append that message beside its old row.
 *
 * 20: income and obligation recovery from the owner corpus. FAB/Liv merchant
 * settlements from Delivery Hero are named Talabat sales instead of a generic
 * incoming transfer; SEWA reminders use their pay-by date; and current
 * utility/telecom reminders enter the same durable capture batch as ledger
 * rows. Unknown consumer-number nicknames no longer invent a utility category.
 *
 * 21: owner-ledger recovery retry. Re-read retained Android history after the
 * restricted-inbox fix so Talabat settlements and current utility reminders
 * that version 20 could not reach are offered again. Utility acronyms are now
 * whole words, so a merchant location such as CAUSEWAY cannot become SEWA.
 *
 * 22: stable Android inbox identity. Routine scans now retain the provider row
 * id and page by (date,id), so distinct same-millisecond/same-value alerts no
 * longer share an import key or disappear at a page boundary. Re-read history
 * once to promote legacy timestamp keys and recover any previously merged leg.
 *
 * 23: recurring-bill recovery. Arabic e& monthly statements now contribute a
 * due reminder with a masked account identity, and the history re-read gives
 * the commitment detector the complete registered-payee sequence it needs to
 * recover monthly utilities paid early or late.
 *
 * 24: reliable recurring-bill migration. Run the registered-payee history
 * repair again after moving parser-upgrade capture out of Home and into the
 * tabs shell, so opening directly onto Bills/Flow/Wallet cannot leave
 * Fishbasket, Fbinter, Nazemhome or other proven histories on the old parser.
 *
 * 25: multi-line descriptor recovery. Preserve Viator/Canva when their card
 * descriptor contains an opaque acquirer reference, and re-file other closed,
 * public merchant brands without assigning global meaning to user nicknames.
 *
 * 26: semantic accounting interpretation. Explicit posted-language evidence
 * now recognizes salary/payroll/WPS/remuneration, business payouts and
 * delivery/acquirer settlements, owned and external
 * transfers, card purchases and settlements, utility payments, ATM cash,
 * refunds and bank fees without depending on one bank sentence template.
 * Existing UAE/Saudi grammar results stay authoritative for money and specific
 * categories; the next Android scan revisits parser-owned rows only so safe
 * meaning corrections can heal in place. Ambiguous and future alerts remain
 * review-only or refused.
 *
 * 27: parser-version completion is now recorded only by a durable, completed
 * full Android inbox reread. Version 26 could be stamped by an incremental
 * scan that finished after an older backup was restored, leaving older salary,
 * business-payout and registered-bill receipts permanently unvisited. The
 * grammar is unchanged; this bump deliberately forces one truthful repair.
 *
 * 28: registered-biller identity recovery. Consumer-number payment receipts
 * now retain only their masked last four digits, allowing a later provider
 * reminder for the same account to be reconciled without title or amount
 * guessing. Existing Android history is reread once to add that safe identity.
 *
 * 29: exact Android provider-duplicate repair. Some OEM inbox providers store
 * one byte-identical bank alert twice under consecutive row ids less than one
 * second apart. Re-read existing Android history so the older proven duplicate
 * is retired; ordinary repeated payments and user-edited rows remain intact.
 *
 * 30: corpus identity repairs. FastPay's "account ending with" retains the
 * stated account tail, and a hyphenated ON-PUTTHA surname stays whole. Reread
 * retained history so parser-owned rows can recover their title and uniquely
 * resolved account through the existing guarded import healing path. Import
 * also retains source instrument evidence for duplicate matching and stops
 * unattributed snapshots from overwriting fallback accounts.
 *
 * 31: proactive parser safeguards. Biller-reference footers cannot rename
 * purchases or invent utility categories, user-pinned categories survive,
 * and bill identities require numeric evidence. Statement deadlines and
 * abbreviated total/minimum labels retain their separate meanings. Malformed
 * local-money tokens cannot be truncated into amounts or restored by semantic
 * fallback; unreadable balance tokens remain unknown.
 *
 * 32: statements require a readable total. A minimum-only reminder is not
 * evidence of the full debt and cannot create a settleable obligation. This
 * prevents new incorrect dues; persisted dues have no source provenance and
 * cannot safely be identified or deleted by comparing total and minimum.
 *
 * 33: a required/enter/use OTP123456 challenge cannot post merely because its
 * code label touches the digits. The shared non-posting classifier supplies
 * bounded repair evidence for retained, unedited legacy SMS rows only.
 *
 * 34: re-read retained Android history so legacy business payouts still named
 * Incoming transfer can recover their source-proven payer. Correcting the
 * transfer flag alone left generic titles eligible for own-account pairing.
 * Preserve completed purchase returns as income through semantic capture;
 * the words Credit Card describe the instrument, not a reversed income credit.
 * No new merchant-name-only income rule; user corrections remain protected.
 *
 * 35: recover source-proven business credits whose partially masked account
 * cannot be resolved. Keep them visible as unassigned income, never invent a
 * bank identity or write the quoted available balance onto a fallback account.
 *
 * 36: outgoing transfer-request receipts retain the explicit source instrument,
 * not the earlier beneficiary. A full Android reread repairs uniquely resolved
 * source accounts; guarded legacy identity promotion prevents duplicate rows
 * while preserving user edits and unresolved account-kind ambiguity.
 *
 * 37: completed cashback credits retain their income role through the launch
 * interpreter. Rechecks name them explicitly and remove obsolete card-payment
 * roles without changing amounts, account identities or user corrections.
 * Transfer rechecks retain bounded ownership evidence; masked source prefixes
 * never become account suffixes. Ownership decisions remain separate from
 * category guesses and survive rereads.
 *
 * 38: rerun existing version-37 histories to retain explicit transfer endpoints,
 * distinguish corroborating remittance alerts from additional postings, and
 * identify receiving-card receipts independently of the outgoing bank. Partly
 * masked transfer sources no longer inherit an unrelated first credit card.
 *
 * 39: recheck histories for ownership established by independent bank SMS.
 * Known account endpoints classify own transfers without requiring a matching
 * receipt; known credit-card destinations retain repayment semantics. No new
 * user decisions, account routing, amounts or fictitious receipt rows are made.
 *
 * 40: reread exact sources to repair cross-issuer fallback assignments for
 * unidentified payments. Amounts, dates and user edits remain unchanged.
 *
 * 41: rerun retained Android history after restoring conservative masked-account
 * routing and cash-flow accounting. Build 169 changed those rules without a
 * parser-version bump, so devices already stamped at 40 only scanned the inbox
 * tail and could leave older registered-biller receipts such as Fishbasket,
 * Fbinter and Nazemhome absent from Spending. This reread is deduplicated by
 * provider/source identity and heals existing rows in place; it does not create
 * a second copy of already-imported transactions.
 *
 * 42: friend-feedback accounting repair. Explicit moves to the user's own or
 * other account stay internal instead of becoming spending; bank-side e& /
 * Etisalat bill-pay keeps the provider name; and “bill to pay” reminders are
 * obligations rather than posted transactions. Re-read Android history once
 * so already-imported parser-owned rows can be healed in place.
 *
 * 43: registered bank bill-payment nicknames stop inheriting merchant-wide
 * category overrides. A name such as Fishbasket can be a saved bill nickname
 * for one consumer reference and a real merchant elsewhere. Re-read history so
 * those receipts return to safe bill-purpose handling, where user corrections
 * are scoped by the privacy-safe bill identity instead of the displayed name.
 *
 * 44: Jev-guided field/template repair. Re-read retained history to remove
 * balance/limit and promotional figures that older grammars could import as
 * transactions, restore newly supported posted formats and foreign-currency
 * field lists, and re-evaluate merchant/category normalization without changing
 * user-authored edits. Existing rows heal through the normal deduplicated
 * source-identity path rather than creating duplicate transactions.
 *
 * 45: unified-parser authority and offer-safety repair. Re-read retained
 * history so application/financing offers and other future/non-posting money
 * cannot be resurrected as transactions by semantic/worldwide fallback after
 * the mature AE/SA grammar refused them. Proven UAE/Saudi postings retain their
 * existing amounts, merchants and categories; worldwide parsing remains
 * available through the same launch-session entry point for other markets.
 *
 * 46: one-parser global consolidation. Re-read retained history through the
 * single LaunchAlertSession.parse boundary so every market uses the same money,
 * date, posting-status and safety semantics. The universal language layer now
 * activates every shipped market pack (including GB, KW, BH, OM, EG and JO),
 * while AE/SA bank knowledge remains an internal evidence adapter rather than a
 * second parser API. Existing source identities still dedupe/heal in place.
 *
 * 47: user-provided ADIB history and semantic edge-case repair. Preserve
 * own-account transfer titles, source-proven paid invoices, and reversed
 * incoming credits; classify ADIB subject-first card repayments and cheque
 * clearing correctly; retain explicit bank-profit income; accept compact
 * statement deadlines; refuse incorrect-CVV attempts; and keep the ADIB
 * account-side Covered Card payment as a transfer funding leg rather than
 * spending. Re-read retained Android history so legacy rows heal in place.
 *
 * 48: salary-language consistency repair. WPS, monthly/net pay, remuneration,
 * emoluments, paycheck/pay-cheque and singular wage credits now resolve to the
 * same Salary title/category across SMS parsing, semantic interpretation and
 * statement/import classification. Explicit salary wording also outranks the
 * generic "deposited into account" cash-deposit title. Existing parser-owned
 * salary rows are repaired through the resumable Android history coordinator;
 * future/offers/security messages remain non-posting.
 *
 * 49: distinguish a punctuated currency label ("AED. 3,500.00") from an
 * unspaced sub-unit amount ("AED.99"); v47 could inflate the latter 100x.
 * Apply that boundary to aliases such as Dhs and to full-token validation,
 * so punctuation cannot hide malformed grouping or excess decimal places.
 * Keep statement totals but discard contradictory minimums above that total.
 * Correct new transaction, statement and balance reads; re-read retained
 * sources to repair matching contradictory minimums. Stored transaction
 * amounts and statement totals require separate reconciliation.
 *
 * 50: preserve original foreign money and FX provenance on purchase-shaped
 * refunds, using the same local-amount precedence and plausibility safeguards
 * as ordinary transactions. This corrects future captures only; the audited
 * saved refunds already retain their foreign fields, so no full history
 * reread is requested and PARSER_BACKFILL_VERSION remains unchanged.
 *
 * 51: read the known ADIB subject-first card receipt's numeric date as MM/DD
 * only with ADIB sender evidence or its original UAE received day corroborating
 * that date. Expose the previous interpretation for exact-source repair during
 * re-import; retain generic DD/MM and all obligation deadlines. No automatic
 * Android history reread is requested; PARSER_BACKFILL_VERSION remains 49.
 *
 * 52: any payment whose payee is a BNPL provider (Tabby, Tamara, Postpay,
 * Cashew, incl. legal entity and domain descriptors) — card charge, direct
 * debit or bank transfer — is Shopping, and a BNPL name elsewhere in the body
 * (a BNPL provider's own card footer) no longer files the named merchant as
 * Loan. Bank loans and finance houses keep Loan.
 * Statement announcements without a deadline, Arabic pending purchases,
 * alerts stating two separate movements and alerts offering two candidate
 * amounts no longer post. Future captures only; heal.ts never re-files a
 * non-Other category, so PARSER_BACKFILL_VERSION remains 49.
 * 53: a message whose sender is a BNPL provider (Tabby, Tamara, Postpay,
 * Cashew — isBnplProviderSource) never parses: the bank's card charge to the
 * provider is the one real transaction, and the provider's restatement under
 * the shop's name double-counted it. Future captures only; rows an older
 * version already posted from a provider source are not deleted by a reread,
 * so PARSER_BACKFILL_VERSION remains 49.
 *
 * 54: salary credits post as Salary income. FAB's field-list credit with a
 * salary header ("Salary Credit / Account XXXX0002 / AED … / DD/MM/YYYY /
 * Balance …") is Salary instead of an uncategorised "Account credit" parked
 * in Review, and the unlabelled date field after the amount is its posting
 * date. "Payroll credit: AED …" and "A credit transaction of AED …" are
 * income, not dropped or booked as expenses. A date directly after the amount
 * no longer makes a flattened field list's amount token look malformed.
 * Future captures only; PARSER_BACKFILL_VERSION remains 49.
 *
 * 55: Emirates NBD's card due reminder ("Total Amt - AED …; Min Amt - AED …")
 * is a card statement due with its total, minimum and deadline. The dash
 * label matched neither figure, so the reminder was refused and the due never
 * reached Bills. A field list's posting-date field may state a two-digit
 * year (FAB sends "26/09/26" as often as "26/09/2026"); it was left undated
 * and filed on the day it was read. Future captures plus the bounded recent re-read;
 * PARSER_BACKFILL_VERSION remains 49.
 *
 * 56: bank-channel words such as Personal Internet Banking no longer classify
 * account debits as Telecom. Explicit completed transfers through that channel
 * retain transfer semantics without inventing own-account ownership. Future
 * captures and source-backed rereads only; missing notification text is never
 * reconstructed from amounts. PARSER_BACKFILL_VERSION remains 49.
 *
 * 57: ADCB's "Total due to avoid fin. charges" is a statement total;
 * "Pay min. AED..." supplies its minimum. Neither the minimum nor the late
 * fee can replace an unreadable total. Future captures plus the bounded recent reread;
 * PARSER_BACKFILL_VERSION remains 49.
 *
 * 58: accuracy pass. Credits FROM a person or employer are income, never an
 * own-account transfer; moves to your own account at another bank or in
 * another currency are transfers; OTPs naming a merchant domain, dated balance
 * enquiries and "If unauthorised" footers no longer post or delete money; the
 * account balance on an account-side card payment is no longer the card's
 * limit; Saudi labelled transfers/bill payments, Arabic card payments and
 * statements, wallet "sent" transfers and labelled field lists are read;
 * statements carry their stated issue date; subscription and channel-label
 * categories corrected. Future captures plus the bounded recent reread;
 * PARSER_BACKFILL_VERSION remains 49.
 * 59: e&'s amount-first receipt ("your payment of AED X for account N has been
 * received" + Amount Paid / Payment Channel lines) joins the biller-portal
 * receipt family: Etisalat / Telecom / receipt side / account bill identity,
 * no snapshot of the paying account, and never a "Transaction #:" title. A
 * loyalty paragraph after the receipt block no longer decides its category.
 * A biller's own customer number in a settlement ("received towards your
 * Etisalat account 9876") is no longer read as the user's bank account — it
 * minted a phantom "Account •9876" — and is kept as the bill identity instead.
 * Future captures plus the bounded recent reread; PARSER_BACKFILL_VERSION
 * remains 49.
 *
 * 60: worldwide pass. Worldwide card statements and card payments post as
 * statements and settlements; Korean, Chinese, Hindi, Spanish, Portuguese,
 * Polish, Peruvian, Ghanaian and German completed wordings; South African
 * rand and Indian currency-less UPI alerts; accented French alerts no longer
 * dropped before parsing. Future captures plus the bounded recent reread;
 * PARSER_BACKFILL_VERSION remains 49.
 *
 * 61: a card statement's issue date is read in more wordings (ISO, 28Aug26,
 * "01 Aug 2026", "generated on", FAB's "statement of the card ending with 3749
 * dated 01Aug26"), and a statement-date RANGE is read as no date. A
 * fraud-verification question ("Did you attempt …? Reply YES or NO") is never
 * a posted transaction. Future captures plus the bounded recent reread;
 * PARSER_BACKFILL_VERSION remains 49.
 *
 * 62: on top of 59. The amount-first e& receipt also accepts an e& sender ID
 * ("eandINF", "Etisalat") as biller evidence, so a receipt paid through
 * "Bank Website" is read; 59's card/minimum-due/outstanding/loan refusal still
 * runs first. A settlement's biller customer number ("towards your Etisalat
 * account 9876") is no longer emitted as `billIdentity` — it made bills.ts
 * refuse a settlement against a reminder keyed on e&'s Party-ID — and the row
 * matches on provider as before 59. The tail travels instead as
 * `billerAccountTail`, a fold guard bills.ts never reads, so a settlement for
 * one e& account cannot absorb a same-amount receipt for another. Future
 * captures plus the bounded recent reread; PARSER_BACKFILL_VERSION remains 49.
 *
 * 63: a first-line Arabic internet-purchase refund heading is income even
 * though it contains the purchase word. Future and request notices under
 * that heading still require independent completed-movement evidence.
 * Shared settled-refund suppression exemptions and full backfill stay unchanged.
 *
 * 64: Saudi launch repairs, measured on the Saudi research corpus.
 *  - Never post: Arabic code challenges (a "الرمز:" code field, "رمز التفعيل
 *    <code>", a "رمز شراء ... <code>" heading, a "رمز موقت" first line); an
 *    Arabic insufficient card balance ("رصيد ... لا يكفي", declined); points
 *    added to a cashback WALLET; a brokerage share-purchase confirmation.
 *  - Direction: the refund heading is the "استرداد شراء" family (bare,
 *    انترنت, PoS, عبر نقاط البيع) plus Alinma's "حواله عكسيه", and the semantic
 *    layer keeps it a refund, so history import and live capture agree with
 *    parseSms. An outgoing transfer to the user's own account ("حواله صادره
 *    لحسابك ...", "... بين حساباتك") is an own-account transfer, never income.
 *    A government-support deposit's usage note, a "DEPOSIT" inside a
 *    beneficiary NAME and ADCB's "Cr. transaction" no longer decide direction
 *    wrongly; "من صاحب العمل" is salary income; SAIB's unlabelled "حواله محليه"
 *    from the user's masked account is money out. STC Bank transfer headings
 *    and Al Rajhi "PoS By:" now post.
 *  - Dates (SA pack): a two-digit-year stamp beside a time is read year-first
 *    or day-first by evidence (one-digit year impossible, then received time,
 *    then dash = year-first); time-first and four-digit-year stamps are read.
 *  - Amount (SA pack): a labelled fee/VAT line yields only to a later TOTAL
 *    line, never to the transfer the fee was charged on.
 *  - UAE: an Arabic "الرصيد المتوفر" available balance is never the amount
 *    (an Emirates Islamic salary notice posted its balance AS the salary);
 *    Emirates Islamic's "١٫٨٠٠ درهم" (U+066B as thousands) is read as 1,800
 *    only with the Emirates Islamic sender, exactly three Arabic-Indic digits
 *    and the dirham word; otherwise it is still refused.
 *  - The semantic fallback honours the line-anchored code challenges and the
 *    non-cash notices, so it cannot rebuild them from a purchase word.
 *
 * PARSER_BACKFILL_VERSION 50 (owner-approved) re-reads saved rows for this
 * release. What that repairs and what it does not, stated plainly:
 *  - Repaired: the direction of UAE ADCB "A Cr. transaction of AED …" rows
 *    saved as EXPENSES, and of Saudi refunds/reversals saved as expenses and
 *    own-account moves saved as income (heal.ts repairs type/category).
 *  - Not repaired: a saved row the parser now refuses is kept, never deleted
 *    (store.tsx preserves it when parseSms returns null), so Emirates Islamic
 *    balance-as-salary rows and Saudi code-challenge/declined phantoms stay
 *    until the user removes them. Wrong Saudi DATES stay too: heal.ts changes
 *    a date only with a sourceDateCorrection proof, which today only the ADIB
 *    receipt template produces.
 * Future captures and the bounded recent reread get every change above.
 *
 * 65: worldwide (unverified-format) money, measured on the west and
 * github-global research corpora, plus one owner-approved UAE/Saudi repair.
 *  - Never auto-posted by the unverified-format policy or a certified
 *    template (Review only where the refusal inspector admits it): a link
 *    whose call to action is dispute/verify/cancel/claim/accept/log in when
 *    it is imperative at the link or the link is a shortener or lookalike
 *    host (smishing bait); fraud prompts (did you authorize, reply Y/N,
 *    flagged, held, a code), an unnamed payer, adverts, "tap to accept", and
 *    a question or condition about the payment; a purchase converted to
 *    EMI/instalments; airtime RECEIVED; a merchant's own order notice; a fund
 *    crediting units; "You paid $X to your … Card" (a settlement). Bank
 *    footers ("Not you? Visit chase.com/fraud", "Report Dispute <link>", "To
 *    cancel alerts, visit …", "To dispute this charge visit www.chase.com/…")
 *    do not stop a completed alert. User-taught templates are unaffected.
 *  - Direction: a sentence-initial "NAME paid you $X" (Venmo) is an incoming
 *    transfer; "FIRST LAST has received your bank transfer of €X" (N26) is
 *    money out only for an ALL-CAPS personal name; a fintech, an own space or a
 *    conditional subject leaves the direction to the person.
 *  - Read: Chase "online, phone, or mail transaction of $X with M" and the
 *    authorised-user "Header: NAME made a $X transaction with M" (capitals,
 *    never "someone"); Bank of America "… was deducted" and "Debit card N
 *    charge made online, by phone, or mail … for $X"; Revolut "You spent X €
 *    Available credit: Y €" (the available credit is a limit, never the
 *    amount). A Chase alert threshold, a Monzo "spent £X on your card today"
 *    and a Revolut "Spent today: €X" total are statistics, never the amount.
 *    "will have been debited" is future.
 *  - UAE/Saudi grammar (owner-approved): a completed instalment-plan
 *    conversion of an existing purchase ("… has been converted to EMI for 12
 *    months", "… converted into 12 instalments", "تم تقسيط مبلغ …") is not a
 *    new expense; an EMI or loan instalment DEBITED still posts.
 * Future captures and the bounded recent reread only; PARSER_BACKFILL_VERSION
 * remains 50. The worldwide rows carry the "Auto-added — check" marker and
 * can be undone. A saved UAE/Saudi EMI-conversion row would not be repaired
 * by a backfill anyway: a row the parser now refuses is kept, never deleted
 * (store.tsx preserves it), so the bump would cost a full reread for nothing.
 *
 * 66: PR #151 folded in (Gulf neighbours, LatAm templates, dataset fixes,
 * scam lures), measured on every research corpus.
 *  - UAE/Saudi grammar: an English or Arabic PURCHASE-REFUND heading ("Purchase
 *    Refund Amount: …", "PoS Purchase Refund By:…", "استرجاع شراء …") is money
 *    back, never new spending; "Cr.transaction" and "Cr transaction" join "Cr.
 *    transaction" as credits; OTP/purchase-confirmation codes, available-limit
 *    and help texts and a loyalty "Redemption Request registered … Amount
 *    Paid" never post; "Transaction Error … issue processing" is a decline;
 *    ADIB's three-digit masked tail names its card; a fund-transfer request
 *    acknowledgement is not income.
 *  - UAE/Saudi grammar, sender trust (fold review): from a BLANK sender
 *    (iPhone History) or a phone number, e-mail or generic word, a smishing
 *    link, fraud prompt or not-a-new-movement text never posts, and a credit
 *    naming no own account or card tail is not auto-posted (Aani/SARIE claims
 *    reach Review). Registered bank headers are unchanged.
 *  - Gulf neighbours (QA, KW, BH, OM): a recognised institution's alert is read
 *    by the launch grammar in marked best-effort mode, money only in the
 *    market's own currency (three decimals for KWD/BHD/OMR after routing);
 *    Bank Muscat's Arabic card purchase is a certified template. The same
 *    smishing-link/fraud-prompt gate as every other best-effort path applies.
 *  - Colombia, Mexico, Peru, Brazil: review-only packs plus exact certified
 *    per-bank templates.
 *  - Best-effort: more lure wording refused (money owed or waiting, act-first,
 *    unconfirmed charges, order id + callback, dispute desks); a link needs a
 *    registered sender, or a blank sender with an own-tail completed movement
 *    and no call to action; a credit from a phone number, e-mail, generic or
 *    BLANK sender that names no own tail waits in Review; promo footers and
 *    merchant names no longer veto a completed own-tail alert.
 *  - Ledger: two alerts stating different balances are not folded as
 *    duplicates within one batch, or when their texts differ (a stored row
 *    re-read by a parser that reads the balance differently stays one); two equal,
 *    opposite movements on two own accounts at the same bank whose stated
 *    balances each moved by the amount are SUGGESTED as one own transfer
 *    (the person is asked), never confirmed on that evidence alone.
 * Future captures and the bounded recent reread. PARSER_BACKFILL_VERSION
 * stays 50: main ships 49, and 50 (owner-approved, see 64) is unreleased in
 * this same batch, so its full reread already re-reads the saved UAE/Saudi
 * rows whose direction #151 corrects (a "Purchase Refund" heading or a
 * "Cr.transaction" saved as an expense). As 64 says, rows the parser now
 * refuses (codes, limit notices, redemptions) are kept, not deleted. If #151's
 * grammar changes ever ship apart from 50, they need their own bump.
 *
 * 67: source-backed statement totals/minimums and labelled account-side
 * repayments. Native worldwide fields preserve money roles and source spans;
 * uncertain ownership, ambiguous currency and non-completed events remain
 * unresolved. No additional full-history repair is requested.
 *
 * 68: retain explicit senderless own-card purchases in Review and distinguish
 * the labelled Cr.Limit footer from the purchase principal in native previews.
 * Future capture and the bounded recent reread use these corrected roles;
 * no automatic posting policy or additional full-history backfill is added.
 *
 * 69: a dirham code glued to its figure ("used for AED29.05", ADCB) is market
 * evidence for a record with no sender, as "AED 29.05" always was; a
 * hyphen-joined field label ("Fee-AED2.38") is not. With a sender, iPhone capture now routes the launch grammar from the sender alone,
 * as Android does (local-message-record.ts), and folds carrier re-deliveries
 * (auto-import.ts carrierRedeliveryIndexesOf); Android keeps one copy of an
 * adjacent provider duplicate that is also a carrier re-delivery. Also: a
 * completed "Purchase amount of ... has been refunded" credit is deliberately
 * "other", so it posts instead of waiting in income Review; a booking
 * reference after a descriptor star ("AIRBNB * HMFFQR29BF") keeps the
 * merchant; "CAREEM PAY TO <name>" is a person payment, not Transport; UAE
 * "AD-" advertising senders are ignored on both platforms; and iPhone honours
 * the unverified-format auto-add setting through Android's one policy. Future
 * capture and the bounded recent reread only: PARSER_BACKFILL_VERSION stays
 * 50: the Android loss (both of two adjacent copies) was three rows in a
 * 30k-message inbox, too few to justify a full-history reread on every
 * phone, and iPhone-captured rows keep no source text for a reread to reach.
 *
 * 70: selected-principal safety for capture and the bounded recent reread:
 * limits/aggregates cannot supply movement amounts, indicative cancellations
 * and estimated/pending refunds stay unposted, and explicit refund/chargeback
 * direction cannot be overwritten by semantic fallback. Destination-only own
 * transfers and unproved card receipts require Review. No full-history reparse
 * is requested; the historical-repair version remains 50.
 *
 * 71: capture safety rejects code-authorisation instructions, received refund
 * requests, Arabic cashback offers and whitespace-obscured refusals. Launch
 * posting also requires an accountable named sender and settled wording.
 * Historical-repair version stays 50; this does not request a full inbox reread.
 *
 * 72: #190's launch-safety guards (ported as behaviour, CEO 56bc3c4e). A money
 * notice that never moved money books nothing: negated payments and debits in
 * English and Arabic ("…was not paid", لم يتم خصم), purchase questions,
 * payment requests, conditional and promotional leads, balance- or limit-only
 * notices, examples, hedges, pending or under-process approvals and Arabic
 * returned/correction notices. Completed spends with a fraud question glued on
 * ("Unauthorised?", a closing "Was this you?") post again. Future capture and
 * the bounded recent re-read only (PARSER_RECOVERY_WINDOW_MS): the re-read adds
 * only messages with no outcome yet, matches stored rows by source identity,
 * and never removes a row that is not a proven decline, so it cannot duplicate
 * or delete existing rows. PARSER_BACKFILL_VERSION stays 50.
 *
 * 73: one shared "credit is settled to the user's own account" predicate,
 * English table (CEO 080fa431; its own bump because 72 shipped first, CEO
 * 40f47cb9). A refund or credit that is conditional, negated, pending, sent to
 * a third party or taken back never posts as income; a "processed" refund posts
 * only when it names the instrument by number or a balance line follows, and not
 * when the bank says it is not there yet (oracle v2.2). Beside a separate debit
 * such a note leaves the debit an expense, and a refund figure of its own goes
 * to Review. Non-refund "processed" alerts are untouched. Future capture and the
 * bounded recent re-read only: the re-read cannot remove an income row 72
 * already booked. PARSER_BACKFILL_VERSION stays 50.
 *
 * 74: the same predicate's Arabic table (تم/سيتم/جاري/لم يتم + the verbal
 * noun, the merchant forms قام/سيقوم/يقوم/لم يقم, conditional leaders, التاجر/
 * المستفيد, وتم عكسه/عن طريق الخطأ/بانتظار الموافقة, "سيظهر المبلغ"), Arabic
 * debits and figures for the D rules, and the session keeps parseSms's verdict
 * beside a debit. Future capture and the bounded recent re-read only; it cannot
 * remove an income row 73 already booked (issue #228). PARSER_BACKFILL_VERSION
 * stays 50.
 *
 * 75: worldwide alerts recognize additional decimal scripts and currency
 * layouts. A localized or grouped verification code also refuses a quoted
 * purchase across the regional and universal paths. Future captures and the
 * bounded recent reread only. PARSER_BACKFILL_VERSION stays 50.
 *
 * 76: two markers for logo search, and no change to any title, type,
 * category, amount, date or flag. A card charge paid through a payment link
 * (PAYPAL *, ZIINA*, MAMO*) keeps the service as `viaProcessor`; a card or
 * point-of-sale purchase that says nothing of a transfer, a payee or a payment
 * service is marked `cardPurchase`, the only kind of row whose name may be
 * searched. Future captures and the bounded recent re-read, which adds the
 * markers to rows already stored. PARSER_BACKFILL_VERSION stays 50.
 *
 * 77: one reader for every country (world-alert-reader.ts), under the policy
 * and the check marker of every other unverified format; see "The worldwide
 * reader" in docs/universal-parser-rollout.md. UAE and Saudi alerts keep their
 * grammar, with the printed riyal total of a foreign purchase and a shop's
 * outlet number read as well. The bounded recent re-read adds payments older
 * versions left out. A question they left in Review closes when its message is
 * booked now; one the person answered "not a transaction" stays answered
 * (import-plan.ts). PARSER_BACKFILL_VERSION stays 50.
 */
export const PARSER_VERSION = 77;
/**
 * Historical-repair contract for already-saved data.
 *
 * Keep this separate from PARSER_VERSION. Most parser releases should improve
 * only future captures; they must not automatically turn into a full retained-
 * inbox reread or a launch-time raw-row reparse on phones with years of SMS.
 * Bump this only when an existing persisted row/obligation is known to need
 * source-backed repair.
 */
export const PARSER_BACKFILL_VERSION = 50;

export type SnapshotKind = 'balance' | 'limit' | 'outstanding';

export interface ParsedSms {
  /**
   * transaction — money moved; billDue — a payment reminder;
   * cardStatement — credit card summary; date is null if its deadline is unknown;
   * cardPayment — payment received toward a credit card (a transfer, not spending).
   */
  kind: 'transaction' | 'billDue' | 'cardStatement' | 'cardPayment';
  type: TransactionType;
  amountFils: number;
  /** ISO 4217 currency of `amountFils` (the active market's ledger currency). */
  currency: string;
  /** Set only by the unproven-format policy (best-effort-autopost.ts). */
  bestEffort?: BestEffortMarker;
  /** The bank only authorised this card payment and may write again when it books it (booked-payments.ts). */
  authorised?: true;
  /** Says that the person's transfer has reached its payee: "Ana received your £20". The sending may have been told before (import-plan.ts). */
  reachedPayee?: true;
  /**
   * The device-keyed id of the format the person taught that added this row
   * (private-alert-format-review.ts privateAlertFormatPosting). On this device
   * only: an undo or a correction of the row un-learns that format.
   */
  learnedFormatId?: string;
  /**
   * Original foreign amount as legacy two-decimal minor units (major × 100),
   * present only when that representation is exact. See fx.ts originalMoneyOf.
   */
  originalAmountMinor?: number;
  /** ISO 4217 currency code of the original amount. */
  originalCurrency?: string;
  /** Exact original amount in the original currency's own ISO exponent. */
  originalMinorUnits?: number;
  /** ISO exponent of `originalMinorUnits` (JPY 0, USD 2, KWD 3). */
  originalExponent?: 0 | 2 | 3;
  /** Local-currency units per one original-currency unit. */
  fxRate?: number;
  /** Effective date of a dated reference rate (`fxSource: 'reference'`). */
  fxRateDate?: string;
  /**
   * `bank`: the alert stated the charged local amount; `fallback`: the offline
   * parser table; `reference`: a dated provider rate applied after parsing.
   */
  fxSource?: 'bank' | 'fallback' | 'reference';
  merchant: string;
  /** ISO date if the message contained one, otherwise null (caller defaults to today). */
  date: string | null;
  /** Prior date from this exact receipt template, only when source context proves a correction. */
  dateRepairFrom?: string;
  /** For billDue/cardStatement: the day of month it's due, when present. */
  dueDay: number | null;
  /** For cardStatement: minimum amount due, when present. */
  minDueFils: number | null;
  /** Card/account the message refers to, when identifiable. */
  card: ParsedCard | null;
  /**
   * For `cardPayment`: WHICH LEG of the settlement this message is — the
   * account the money left (`debit`) or the card it landed on (`receipt`).
   *
   * One payment produces two SMS, and importing both as money arriving on the
   * card settles the statement twice. Telling them apart was done downstream
   * by re-reading `raw`, which works on Android and cannot work on iOS: the
   * relay parses the message and drops the text before the row is ever sealed,
   * so by the time the phone sees it there is no wording left to read. The
   * side is therefore decided here, while the message is still in hand, and
   * travels as a structured field that survives the raw discard.
   *
   * Absent when the wording names neither leg, and absent on every other kind.
   * Consumers must keep treating that as "unknown", not as one side.
   */
  cardPaymentSide?: 'debit' | 'receipt';
  /**
   * For `cardStatement`: the ISO date the bank says the statement was ISSUED
   * ("Statement date 20/10/26"), never the due date. Payment allocation needs
   * it: a payment made before the statement was issued is already inside its
   * total and must not be counted against it a second time. Absent when the
   * message does not state it.
   */
  statementDate?: string;
  /** Bank transaction/reference identifier, with surrounding prose removed. */
  reference: string | null;
  /** Privacy-safe provider/account tail for a bill reminder, when stated. */
  billIdentity?: string;
  /**
   * Last four of the biller's own customer number a settlement names. A
   * payment-flow fold guard only, never a bill identity; see
   * Transaction.billerAccountTail.
   */
  billerAccountTail?: string;
  /** See Transaction.viaProcessor. */
  viaProcessor?: PaymentProcessor;
  /** See Transaction.cardPurchase. */
  cardPurchase?: true;
  /** Bank-side leg of a card payment / own-account transfer: money moved, not spent. */
  transferHint: boolean;
  /**
   * Two alerts can describe one bill-pay flow: a generic instant-transfer
   * funding leg and the bank's named consumer-biller confirmation. Keeping
   * the side lets the ledger retain the named purchase without counting the
   * internal funding movement as a second payment.
   */
  paymentFlowSide?: 'funding' | 'receipt';
  /** Balance / available-limit / outstanding figure the bank quoted, if any. */
  /**
   * The bank this message NAMES, when it names one before a card noun. Stronger
   * evidence than the sender ID, and the only thing that can tell two real
   * cards apart when they share their last four digits at different banks.
   */
  bankHint?: string;
  snapshotFils: number | null;
  snapshotKind: SnapshotKind | null;
  categoryGuess: CategoryId;
  /**
   * True when `categoryGuess` was DECIDED — by a vocabulary rule, a user
   * override, or a branch that knows what the row is. Absent when it is the
   * untouched fall-through default.
   *
   * It exists because `other` means two opposite things. A brokerage or a
   * crypto on-ramp is mapped to `other` on purpose (that money moved, it was
   * not spent), and so is a card settlement or a transfer between the user's
   * own accounts. Those rows are understood. A row that merely failed every
   * rule is not. The accuracy report treats an uncategorized row as a format
   * it could not read, which made every eToro and Capital.com purchase look
   * like a parser failure — 30-odd of them in one export.
   */
  categoryDeliberate?: boolean;
  /**
   * True when `categoryGuess` is the USER's stored merchant rule, not ours.
   *
   * `categoryDeliberate` cannot answer this: it is true for a vocabulary rule
   * and for a pin alike, which is right for the accuracy report ("the parser
   * was not asked") and wrong for `healPatch`, which reads it as "the row is
   * readable now" and drops the raw SMS. Dropping it on a PINNED row destroys
   * the only path back to an already-imported row — heal can rewrite a row but
   * never delete one, so `raw` plus a PARSER_VERSION bump is the only reach
   * later releases have — and it does so on exactly the rows the user cared
   * enough about to answer. Absent everywhere else, including on the relay,
   * where the Worker parses with no overrides at all.
   */
  categoryPinned?: boolean;
  raw: string;
}

/* ───────────────────────── Sender awareness ─────────────────────────
 *
 * NOT ONE real UAE bank SMS names its own bank in the body, except HSBC.
 * Checked against every message in scripts/test/fixtures/uae-accuracy-report.txt:
 * "From HSBC:" is the only in-body bank marker in the whole corpus. Every
 * other bank identifies itself through the SMS SENDER ID alone — "ADIB",
 * "RAKBANK", "Mashreq", or a notification package name like "ae.wio.personal".
 *
 * So a fixture that carries a bank name inside the body is LESS realistic, not
 * more, and per-bank grammar was impossible while `parseSms` could only see
 * the text. The sender arrives here as an OPTIONAL field on a third argument:
 * every existing caller, and every message whose sender is unknown, takes
 * exactly the path it took before.
 *
 * A profile is deliberately thin. Sender-gated rules earn their place only
 * when the BODY genuinely cannot settle the question — three do:
 *
 *   islamic  a Sharia-compliant issuer's credit card is a "Covered Card" and
 *            the word "credit" never appears anywhere in its alerts, so a
 *            kindless "Card" quoting an available LIMIT is a credit card. On
 *            a conventional bank the same sentence is a debit card.
 *   ownPot   the bank's own savings product. "GOAL", "SPACE" and "POT" are
 *            far too generic to match on their own — GOAL SPORTS and SPACE
 *            CAFE are real shops — and knowing which bank sent the message is
 *            the only thing that makes those nouns readable.
 *   brand    identifies how the sender names itself inside message bodies;
 *            sender-specific grammars may use that only with independent
 *            transaction evidence. A bank name alone never proves ownership
 *            of both sides of a transfer.
 */
export interface BankProfile {
  /** Bank name exactly as the active market pack knows it. */
  name: string;
  /** How the bank writes its OWN name inside a body, where it writes it at all. */
  brand: RegExp;
  /** Sharia-compliant issuer: "Covered Card", profit rather than interest, Murabaha rather than loan. */
  islamic?: boolean;
  /** In-house savings pot: a Liv Goal, a Wio Saving Space, an ENBD savings pot. */
  ownPot?: RegExp;
}

const BANK_PROFILES: Record<string, Omit<BankProfile, 'name'>> = {
  // Emirates NBD and Liv run on one core, so they share a grammar (real corpus
  // families A and E) and both offer the same savings pots under two names.
  'Emirates NBD': { brand: /\benbd\b|emirates\s*nbd|\bliv\b/i, ownPot: /\b(?:liv\s+)?goals?\b|\bsavings?\s+pot\b/i },
  Liv: { brand: /\bliv\b/i, ownPot: /\b(?:liv\s+)?goals?\b|\bsavings?\s+pot\b/i },
  // Wio is app-push-first and sends comparatively little SMS; "Saving Spaces"
  // is its savings-pot product and the one Wio noun worth trusting.
  Wio: { brand: /\bwio\b/i, ownPot: /\b(?:saving\s+)?spaces?\b/i },
  ADIB: { brand: /\badib\b/i, islamic: true },
  DIB: { brand: /\bdib\b|dubai\s*islamic/i, islamic: true },
  'Emirates Islamic': { brand: /emirates\s*islamic\b/i, islamic: true },
  'Sharjah Islamic': { brand: /\bsib\b|sharjah\s*islamic/i, islamic: true },
  'Ajman Bank': { brand: /ajman\s*bank/i, islamic: true },
  // The brand is the bank's NAME, never one of its products: "RAKMoneyTransfer
  // to AHMED KHALID" names a rail and a real payee, not a move inside the bank.
  RAKBANK: { brand: /\brak\s*bank\b|\brakbank\b/i },
  Mashreq: { brand: /\bmashreq\b|\bneo\b/i },
  ADCB: { brand: /\badcb\b/i },
  FAB: { brand: /\bfab\b|first\s*abu\s*dhabi/i },
  HSBC: { brand: /\bhsbc\b/i },
  CBD: { brand: /\bcbd\b/i },
  NBF: { brand: /\bnbf\b/i },
  CBI: { brand: /\bcbi\b/i },
};

/**
 * The bank an SMS sender ID / notification package belongs to, with whatever
 * per-bank grammar the parser knows about it. Returns null for an unknown or
 * absent sender, which is the same as not passing one at all.
 */
export function bankProfileForSender(sender?: string): BankProfile | null {
  const bank = bankFromSender(sender);
  if (!bank) return null;
  return { name: bank.name, ...(BANK_PROFILES[bank.name] ?? { brand: /x^/ }) };
}

// BNPL provider identity lives in its own pure registry; re-exported so the
// parser's callers and tests reach it from here too.
export { isBnplProviderSource };

/** Optional, per-call context. Everything here is additive: omit it and nothing changes. */
export interface ParseOptions {
  /**
   * SMS sender ID ("ADIB", "RAKBANK", "Mashreq") or the notification package
   * name a bank app posted under ("ae.wio.personal"). Used to disambiguate,
   * with ONE exception that decides: a BNPL provider source
   * (`isBnplProviderSource`) is never a transaction — its bank's card alert is.
   */
  sender?: string;
  /** Original source received timestamp in milliseconds, never the import time. */
  observedAt?: number;
  /**
   * Network-free dated rate lookup for a currency outside the offline table.
   * Defaults to rates already known on this device (fx-rates memory cache).
   */
  fxLookup?: (base: string, quote: string, date: string) => import('@/lib/fx').FxQuote | null;
}

/**
 * "Credit Card" is a NOUN PHRASE, not the verb "credited" — and neither is
 * "credit limit", "credit line" or "credit score". Reading them as direction
 * made `hasCredit` permanently true on every credit card, so an AED 89.50
 * grocery run arrived as AED 89.50 of Business REVENUE: the ledger moved twice
 * the amount, in the wrong direction, on the commonest message a UAE bank
 * sends.
 */
/**
 * The Arabic half of each list is the SAME vocabulary, written the way an
 * Arabic-locale handset receives it — one grammar, two scripts, never two
 * parsers. Every literal is post-fold (see the normalisation block above).
 *
 * Bare "دائن"/"وارد" are deliberately absent: they are substrings of ordinary
 * words. Only the anchored forms are safe.
 */
const AR_CREDIT_WORDS =
  'ايداع|اودع|قيد داين|راتب|مرتب|رواتب|استرداد|استرجاع|مسترد|اضيف|اضافه مبلغ|' +
  // "مستحقات اخري من صاحب العمل" — dues paid BY the employer. Anchored to the
  // employer as the SOURCE; "الي صاحب العمل" is not this.
  'من صاحب العمل|' +
  // The labelled Saudi header names the transfer's scope between the noun and
  // its direction: "حوالة محلية واردة" / "حوالة داخلية واردة". The adjacent
  // pair alone never matched it, so an incoming transfer had no direction.
  'حواله (?:(?:محليه|داخليه|دوليه|سريعه|فوريه) )?وارده|تحويل وارد';
// The BARE NOUN "credit" is stated positively rather than fenced off with a
// list of the nouns it must not precede. That list — card|limit|line|score|
// facility — was a list of the collisions someone had already been bitten by,
// and the next one is always a trade name: EMIRATES CREDIT UNION and CREDIT
// SUISSE both made `hasCredit` true, and on a terse field-list alert with no
// direction clause at all that is the whole decision. A AED 450 purchase came
// back as AED 450 of INCOME titled "Incoming transfer" — the spend gone,
// revenue in its place, and the shop's name thrown away so the row can never
// be recognised or overridden.
//
// So a bare "credit" now has to be doing a MONEY job: credit OF, credit TO,
// credit advice, credit AED. The verb "credited" is unchanged and still counts
// on its own, which is how every real credit alert in this corpus states it.
//
// "Payroll credit" is the same money job as "salary" (already listed): with
// only the lookahead form, "Payroll credit: AED 6,250.00 to account 1234"
// named no direction at all and was dropped, or — with a balance quoted —
// booked as an EXPENSE. Anchored to the noun pair, never bare "payroll", and
// never before a product noun: a "Payroll (Credit) Card" purchase must stay
// spending.
const CREDIT_WORDS = new RegExp(
  `credited|\\bcredit(?=\\s+(?:of|to|for|amount|advice|note|entry|txn|transaction|aed|dhs|sar)\\b)` +
    // "Cr." / "Cr" abbreviated (ADCB): "A Cr. transaction of AED 715.00 ...",
    // "A Cr.transaction of ...", "A Cr transaction of ...".
    `|\\bcr(?=(?:\\.\\s{0,3}|\\s{1,3})transaction\\s+(?:of|amount)\\b)` +
    `|\\bpayroll\\s+credit(?:ed)?\\b(?!\\s+(?:card|limit|line|facility))` +
    `|received|salary|refund(?:ed)?|deposit(?:ed)?|transferred to your|${AR_CREDIT_WORDS}`,
  'i',
);
/**
 * "credit transaction of/amount" — see creditTransactionOnly in parseSmsInner.
 * The /g copy exists only for blank(); .test() uses the non-global one.
 * The purchase-evidence list is what keeps a CARD's "Credit transaction of
 * AED 350.00 at NOON.COM on card …" a purchase.
 */
// "Cr." is the same word abbreviated: ADCB's "A Cr. transaction of AED 715.00
// on your account ... was successful" is money in ("A Dr. transaction" is its
// debit twin and stays one through DEBIT_WORDS). Also "Cr.transaction" and a
// dotless "Cr transaction".
const CREDIT_TRANSACTION_RE = /\b(?:credit\s{1,3}|cr(?:\.\s{0,3}|\s{1,3}))transaction\s+(?:of|amount)\b/i;
const CREDIT_TRANSACTION_ALL_RE = /\b(?:credit\s{1,3}|cr(?:\.\s{0,3}|\s{1,3}))transaction\s+(?:of|amount)\b/gi;
const CREDIT_TRANSACTION_PURCHASE_RE = /\b(?:card|visa|mastercard|merchant|pos)\b|\bat\s+[^\d\s]/i;
/**
 * Direction settled by the CLAUSE that says WHERE the money went. These beat
 * the word lists outright: "Your salary of AED 10,000 has been paid into your
 * account" carries both "salary" and "paid", and letting the two lists race
 * booked it as a AED 10,000 EXPENSE carrying the income-only salary category —
 * one message, a AED 20,000 swing in the month.
 */
// "...has been transferred from JOHN DOE to your account XXXX9876" puts the
// sender between the verb and the destination; it is money arriving.
const CREDITED_PASSIVE_RE = /\b(?:has|have)\s+been\s+(?:successfully\s+)?credited\b|\b(?:was|were|is)\s+(?:successfully\s+)?credited\b/i;
/** See the transfer-request guard in parseSmsInner. */
const TRANSFER_REQUEST_ACK_RE =
  /\brequest\s+(?:has\s+been\s+|was\s+)?received\s+for\s+(?:an?\s+|your\s+)?(?:fund|funds|money|own\s+account)?\s*transfer\b|\b(?:fund|funds|money)\s+transfer\s+request\b/i;
/** "Your GlobalCash Card ending with 2931 was loaded with SAR 100". */
const PREPAID_CARD_LOAD_RE =
  /\bcard\b[^\n]{0,60}?\b(?:was|has\s+been|is)\s+(?:successfully\s+)?(?:re)?loaded\s+with\b|\b(?:re)?loaded\s+(?:on|onto|to|into)\s+your\s+(?:\w+\s+){0,2}card\b/i;
/**
 * The receipt voice with the noun first: "Payment received AED 80.00",
 * "Your payment has been received", Arabic "تم استلام دفعة بمبلغ 80 درهم".
 * The noun "payment" (Arabic "دفعة بمبلغ") is a DEBIT word, and this wording
 * names no side: a card issuer receiving a repayment and an account receiving
 * money both say it, and neither is spending. The card form with a destination
 * card has its own settlement grammar (CARD_PAYMENT_RE, isQualifiedCardRepaymentReceipt);
 * an account destination is a credit clause (CREDIT_CLAUSE_RE). With neither,
 * the phrase alone never makes an expense (see parseSmsInner).
 */
const PAYMENT_RECEIVED_RE =
  /\bpayments?\s+(?:(?:has|have)\s+been\s+|was\s+|were\s+|is\s+)?(?:successfully\s+)?received\b|(?:تم\s+)?استلام\s+(?:ال)?(?:دفع[هة]|سداد)(?:\s+بمبلغ)?/iu;
const PAYMENT_RECEIVED_ALL_RE = new RegExp(PAYMENT_RECEIVED_RE.source, 'giu');
/**
 * The card a receipt landed on ("into your debit card"): its name is not a
 * debit verb. Only as the destination, and never before "at <merchant>": the
 * paying instrument ("via/using/with/by your debit card") stays debit evidence.
 */
const RECEIVING_CARD_NAME_RE = /\b(?:in|into|onto|to)\s+(?:your\s+)?(?:[\p{L}]+\s+){0,2}?(?:debit|prepaid)\s+card\b(?![^.\n]*\bat\s+\p{L})/giu;
const DEBITED_PASSIVE_RE =/\b(?:debited|deducted|charged|spent|withdrawn|paid\s+(?:to|at|for)|purchase[ds]?\b|used\s+(?:for|at))\b/i;
const CREDIT_CLAUSE_RE =
  /(?:credited|deposited|paid|transferred|remitted|added)\s+(?:back\s+)?(?:in)?to\s+(?:your|the|a\/?c)|\b(?:transferred|remitted|sent)\s+from\s+(?!your\b|my\b|the\b)(?:(?!\b(?:account|a\/c|ac|acc|acct|card|ending|wallet)\b)[^\d.\n*•·]){2,60}?\s+(?:in)?to\s+your\s+(?:\w+\s+){0,2}(?:account|a\/?c)\b|credited\s+(?:with|back)\b|received\s+(?:from|(?:a\s+)?(?:payment|transfer|amount))|\bpayment\s+(?:(?:has\s+been|was|is)\s+)?received\b(?:[^.\n]|\.\d){0,40}?\s(?:in|into|to)\s+your\s+(?:\w+\s+)?(?:account|acct|a\/?c)\b|\bcash\s+deposit(?:ed)?\b|refunded\s+to\s+your|reversed\s+to\s+your|\binward\s+remittance\b|(?:الي|في)\s+حسابك|لحسابك/i;
const DEBIT_CLAUSE_RE =
  /(?:debited|deducted|withdrawn|charged|paid|spent|transferred)\s+from\s+your|charged\s+to\s+your\s+(?:card|account)|من\s+حسابك|من\s+بطاقتك|من\s+رصيدك/i;
/**
 * The receipt voice that names neither side: no card, no account, no payer,
 * no biller ("Payment received AED 80.00.", "تم استلام دفعة بمبلغ 80 درهم").
 * parseSmsInner never books it; Review reads it with the direction open
 * (inspectGenericBankEventForReview), since the noun "payment" (دفعة) is no
 * debit and a bare receipt may be a card repayment as easily as money in.
 */
export function isDestinationFreePaymentReceipt(source: string): boolean {
  const text = normalizeArabic(source);
  return PAYMENT_RECEIVED_RE.test(text) && !DEBIT_WORDS.test(blank(text, PAYMENT_RECEIVED_ALL_RE)) &&
    !CREDIT_CLAUSE_RE.test(text) && !DEBIT_CLAUSE_RE.test(text) && !SENT_MONEY_RE.test(text) &&
    !billerSettlement(text) && !/\b(?:bills?|invoice|card|account|a\/c|acct|wallet)\b|فاتور|بطاق|حساب|محفظ/iu.test(text);
}
/**
 * The credit clause read backwards: when the account CREDITED belongs to a
 * BILLER, the money left the user.
 *
 * "Your payment of AED 200.00 has been credited to your du account 1234567"
 * is a phone bill being settled, and "credited to your" booked it as AED 200
 * of income — a 2x swing on one message, since the spend vanishes and revenue
 * appears in its place. Every UAE biller (du, Etisalat, DEWA, Salik) confirms
 * a settlement in this shape, and says it four ways: credited TO, received
 * TOWARDS, received FOR, posted TO. Covering only "credited" left the other
 * three booking bill payments as revenue.
 *
 * THE PAYEE HAS TO BE NAMED, and this is the whole safety of the rule. An
 * earlier version required nothing after "to your", so the bare noun in
 * "credited to your ACCOUNT" read as a biller — and money paid INTO the user's
 * own account, with a RISING balance quoted in the same sentence, was booked
 * as an EXPENSE. That is the identical 2x swing pointed the other way.
 *
 * The name also gives the row a title: it sits before the noun with none of
 * the prepositions MERCHANT_RE looks for, so these rows used to arrive titled
 * "Account debit" and could never group or carry an override.
 */
// Both word orders, because banks use both and only one was covered.
// Verb-first  — "...has been credited to your du account"
// Subject-first — "Your Etisalat account has been credited with AED 320.00"
// The second is what telecoms and toll operators actually send, and with only
// the first alternative present it read as money ARRIVING: an AED 320 phone
// bill became AED 320 of income, so the spend vanished and revenue appeared.
// Same 2x swing the verb-first rule was written to stop.
const BILLER_SETTLED_RE = new RegExp(
  String.raw`\b(?:credited|received|posted|applied)(?:\s+[^\n]{0,24}?)?\s+(?:to|towards?|for|against)\s+(?:your|the)\s+([A-Za-z][A-Za-z0-9 &.'\-]{0,24}?)\s+(?:bill\s+|postpaid\s+|prepaid\s+)?(?:account|wallet|a\/c)\b` +
    String.raw`|\byour\s+([A-Za-z][A-Za-z0-9 &.'\-]{0,24}?)\s+(?:bill\s+|postpaid\s+|prepaid\s+)?(?:account|wallet|a\/c)\s+(?:has\s+been|have\s+been|was|is|been)\s+(?:credited|recharged|topped[\s-]?up|reloaded|replenished)\b`,
  'i',
);
/** The user's OWN payment as the subject: "your payment ... has been credited". */
const PAYMENT_SUBJECT_RE = /\b(?:your|the|a)\s+payment\b/i;
/** Words that describe the account itself, never the biller that owns it. */
const NOT_A_BILLER_RE =
  /^(?:credit|debit|covered|charge|prepaid|postpaid|bank|savings?|current|salary|joint|linked|registered|new|old|other|same|main|primary|personal|business)$/i;
/**
 * A bank's OWN name is never the biller. "Profit of AED 34.22 has been
 * credited to your ADIB Savings Account" and "Your salary payment has been
 * credited to your RAKBANK Account" are money ARRIVING, and naming the bank as
 * the payee of the user's salary is worse than naming nobody.
 */
const BANK_NAME_RE =
  /\bbanks?\b|\badib\b|\badcb\b|\benbd\b|emirates\s*nbd|emirates\s*islamic|\bliv\b|\bwio\b|\bmashreq\b|\bneo\b|rak\s*bank|\brakbank\b|\bfab\b|first\s*abu\s*dhabi|\bhsbc\b|\bcbd\b|\bnbf\b|\bcbi\b|\bdib\b|dubai\s*islamic|\bsib\b|sharjah\s*islamic|ajman\s*bank|\bciti\b|standard\s*chartered/i;
/**
 * What a UAE biller IS, categorically. This is the discriminator that tells a
 * bare "credited to your du account" (a phone bill) apart from "credited to
 * your ADIB Savings Account" (money arriving): a biller is a named service
 * provider the category vocabulary recognises, and a bank or an account type
 * is not. When the user's own PAYMENT is the subject the sentence has already
 * said the money left, so any named payee will do.
 */
const BILLER_CATEGORIES: CategoryId[] = ['telecom', 'utilities', 'transport', 'government'];
/**
 * The biller a settlement message names, or null when the message is about
 * money arriving in the user's own account.
 */
function billerSettlement(prose: string): string | null {
  const m = prose.match(BILLER_SETTLED_RE);
  // Group 1 is the verb-first order, group 2 the subject-first one.
  const name = (m?.[1] ?? m?.[2])?.trim();
  if (!name || NOT_A_BILLER_RE.test(name) || BANK_NAME_RE.test(name)) return null;
  if (PAYMENT_SUBJECT_RE.test(prose)) return name;
  return BILLER_CATEGORIES.includes(guessCategory(name, 'expense')) ? name : null;
}
/**
 * THE BILLER'S OWN ACCOUNT NUMBER, when a settlement names one.
 *
 * "We have received AED 350.00 towards your Etisalat account 9876." — 9876 is
 * the customer's number AT ETISALAT. extractCard reads any "account NNNN" as
 * the user's own bank account, so the row carried card {9876, account} and the
 * import planner minted a phantom "Account •9876" from it. The digits belong to
 * the biller, so the card they produced is dropped. They are not re-emitted as
 * a bill identity either: see the settlement return site for why that broke
 * reminder matching. They survive only as `billerAccountTail`, the
 * payment-flow fold guard.
 *
 * Narrow on purpose: only the verb-first settlement order, only digits that sit
 * directly after "<biller> account", and only a payee the category vocabulary
 * recognises as a biller (telecom, utilities, transport, government) — never
 * merely "a payee after `your payment`", which is how an unlisted bank's name
 * could otherwise reach here. A bank or an account type is refused upstream by
 * billerSettlement itself.
 */
function billerOwnAccountTail(raw: string, biller: string): string | null {
  if (!BILLER_CATEGORIES.includes(guessCategory(biller, 'expense'))) return null;
  const m = raw.match(BILLER_SETTLED_RE);
  if (!m || m.index === undefined || !m[1]) return null;
  const after = raw.slice(m.index + m[0].length)
    .match(/^\s*(?:(?:number|no\.?)\s*)?[:#-]?\s*[·•X*]*(\d{4,})(?![\dX*·•])/i);
  return after ? after[1].slice(-4) : null;
}
/**
 * "إيداع باستخدام أبل باي", "شحن المحفظة عن طريق البطاقة": the heading of money that was put INTO the reader's account or wallet. The means
 * it was paid with ("باستخدام") is no use of a card, though "استخدام" is a debit word. Mobile credit ("شحن رصيد") is not this.
 */
const AR_FILLED_HEADING_RE = new RegExp(
  `(?:^|\\n)[ \\t]*(?:(?:تم|عمليه)[ \\t]+)?(?:(?:ال)?ايداع|(?:ال)?اضافه(?:[ \\t]+(?:اموال|مبلغ|مال))?|` +
    `(?:شحن|تعبئه|تعبيه|تغذيه|تمويل)[ \\t]+(?:ال|ل)?(?:محفظ|حساب|بطاق)[${AR_LETTER}]*)[ \\t]+` +
    `(?:باستخدام|بواسطه|عبر|عن طريق|من خلال)[ \\t]+[^\\n\\d]{2,30}(?=\\n|$)`, 'u');
/** The means of a payment ("باستخدام بطاقتك"): beside a word for money coming in it says nothing about the direction. */
const AR_MEANS_RE = /باستخدام/g;
// DEBIT_WORDS is market-compiled below (its payment guard embeds the currency).
// "صرف" is deliberately absent — it is the stem of "مصرف" (BANK), which
// appears in almost every alert, and it would have made hasDebit permanently
// true on Arabic messages the way "credit" did on English credit cards.
const AR_DEBIT_WORDS =
  'شراء|مشتريات|خصم|خصمت|سحب|قيد مدين|تم دفع|تم الدفع|عمليه دفع|دفعه بمبلغ|تم سداد|سداد بمبلغ|تسديد|تحويل صادر|' +
  'حواله (?:(?:محليه|داخليه|دوليه|سريعه|فوريه) )?صادره|تم تحويل|استخدمت|استخدام|' +
  // A labelled bill-payment receipt opens with its event on a line of its own
  // ("سداد فاتورة" then "المفوتر: STC"). Only that standalone header line is
  // a settled payment; "يرجى سداد فاتورة" in a reminder is a sentence, not a
  // header, and must keep reading as a bill due.
  // So are the card bill's own headings: "بطاقة ائتمانية:سداد", "سداد بطاقة ائتمانية".
  '(?:^|\\n)\\s*(?:سداد(?: فاتوره)?|سداد (?:ال)?بطاقه (?:ال)?ايتمان(?:يه)?|(?:ال)?بطاقه (?:ال)?ايتمان(?:يه)?[ \\t]*:[ \\t]*سداد)[ \\t]*(?=\\n)(?![\\s\\S]*(?:استحقاق|مستحق|يرجي|يرجى|جديده|قبل تاريخ|اخر موعد))';
// Bare "دفع" is NOT a debit verb anywhere in this file, and this is why:
// "مستحقة الدفع" ("due for payment") contains it, and isBillDue requires
// !hasDebit — so a bare pay-verb turned every Arabic bill REMINDER into a real
// posted expense the user never made. Only anchored forms ("تم دفع", "سداد
// بمبلغ") are safe. This is the Arabic twin of the `payment(?!\s+due…)` guard
// on DEBIT_WORDS.
// "due 20/08/2026" and "due 15 Aug 2026" are as common as "due on" and "due
// by", and recognising only the prepositional forms left a statement notice to
// fall through to the transaction path — where it became a AED 425 purchase at
// a merchant named "July Is Available", harvested out of "statement for July
// is available".
// "Pymt due" and the ISO date are the abbreviated card-summary block, which
// writes every label short and every date the other way round: "Last Stmt
// 2022-05-11 / Min Amt AED 154.32 / Pymt due 2022-06-06". Neither spelling was
// recognised, so a STATEMENT fell through to the transaction path and imported
// as a AED 154.32 purchase at a shop called "Last Stmt 2022-05-11" — spending
// the user never did, and no payment reminder for the money they do owe.
/** "صدرت فاتورة الكهرباء … بمبلغ 412.66 ريال. يرجى السداد قبل 2026/10/26": issued and still to be paid, though it says سداد. */
const AR_BILL_ISSUED_RE =
  /^(?![\s\S]*(?<![ء-ي])(?:تم|تمت)\s+(?:ال)?(?:سداد|دفع|خصم))[\s\S]*(?<![ء-ي])(?:صدرت|تم\s+اصدار)\s+(?:ال)?فاتور[\s\S]*(?<![ء-ي])(?:(?:يرجي|الرجاء|نرجو)\s+(?:ال)?(?:سداد|دفع)|(?:ال)?(?:سداد|دفع)\s+قبل)(?![ء-ي])/;
const BILL_DUE_WORDS = /\bdue\s+(?:on|by|date)\b|\bdue\s+(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{2,4})\b|\bbill\b.*\b(?:due|generated|payable|to\s+pay)\b|\bbill amount\b|\bamount\s+payable\b|\bpay\s+by\b|\b(?:payment|pymt)\s+due\b|\bmin(?:imum)?\s+(?:amount\s+)?due\b|مستحقه الدفع|مستحق الدفع|تاريخ الاستحقاق|الحد الادني للدفع|يرجي السداد/i;
/**
 * The two clauses a bill REMINDER ends with, neither of which says money moved.
 *
 * "Kindly disregard this message if you have already paid" is boilerplate on
 * every e&/du/DEWA due-date notice, and its "paid" is a HYPOTHETICAL about a
 * payment the user may or may not have made — the sentence exists precisely
 * because the biller does not know. But `hasDebit` is a word test, so that one
 * word made isBillDue false (it requires !hasDebit) and dropped the reminder
 * into the transaction path. The user's ledger carried twelve AED 775.81
 * "Due Date For Your E&" expenses for bills that were reminders, not charges —
 * AED 9,309 of spending that never happened.
 *
 * Blanked BEFORE the direction words read the body and nowhere else: the
 * clause tests, hasPostedEvidence and merchant extraction all still see the
 * whole message, so a genuine posting that happens to carry the same footer
 * loses nothing. What is removed here is only ever a conditional ("if ...
 * already paid") or an instruction ("to pay your bill, visit ...") — a real
 * debit is never stated inside either.
 */
const HYPOTHETICAL_PAYMENT_RE =
  /\b(?:if|in\s+case)\b[^.\n]{0,48}?\balready\b[^.\n]{0,32}?\b(?:paid|settled|cleared|made|processed|deducted|debited)\b/gi;
/**
 * A LATER sentence that states no movement yet: a condition ("If cancelled,
 * amount will be reversed") or a promise ("Any refund will be credited within
 * 7 days", "Cashback of AED 2.50 will be credited to your account"). Its
 * refund/credit words are not the direction of the purchase the first
 * sentence completed. The leading sentence is never blanked, so "...has been
 * reversed and will be refunded" keeps its own words.
 */
const FUTURE_FOOTER_SENTENCE_RE =
  /(?<=[.!?][ \t]+)(?:if\b(?:[^.!?\n]|\.(?=\d))*|(?:[^.!?\n]|\.(?=\d))*\bwill\s+be\s+(?:refunded|reversed|credited)\b(?:[^.!?\n]|\.(?=\d))*)[.!?]?/gi;
/** "To pay your bill, please visit ..." / "to settle the amount, call ..." */
const PAYMENT_INSTRUCTION_RE =
  /\bto\s+(?:pay|settle|clear)\b[^.\n]{0,64}?(?:,\s*(?:please|kindly)\b|\bplease\b|\bkindly\b|\bvisit\b|\bcall\b|\blog\s*in\b|\bsms\b)[^.\n]{0,64}/gi;
/**
 * Words that are never part of a biller's name, so the capture below may not
 * cross one. "The due date for your e& bill is nearing" matches at the FIRST
 * "the", and a capture that allowed any run of word characters titled the
 * reminder "Due Date For Your E&" — the biller's actual name, two words later,
 * lost to the article at the front of the sentence.
 */
const BILL_NAME_STOP = String.raw`(?:your|the|a|an|due|date|dates|for|of|to|by|on|next|last|latest|current|new|upcoming|total|amount|outstanding|monthly|unpaid|pay|paid|payment|this|that|it|is|was|has|have)\b`;
const BILL_NAME_WORD = String.raw`(?!${BILL_NAME_STOP})[A-Za-z0-9][A-Za-z0-9&.'\-]{0,20}`;
const BILL_MERCHANT_RE = new RegExp(
  String.raw`(?:your|the)\s+((?:${BILL_NAME_WORD}\s+){0,2}${BILL_NAME_WORD})\s+bill\b`,
  'i',
);
/** "فاتورة هيئة كهرباء ومياه دبي بمبلغ ..." — the biller follows the noun. */
const AR_BILL_MERCHANT_RE = new RegExp(
  `فاتوره\\s+([${AR_LETTER}][${AR_LETTER}0-9 &.'\\-]{2,40}?)(?=\\s*(?:بمبلغ|بقيمه|مستحق|لحساب|للحساب|رقم|عن\\s+شهر|لشهر|[,.;\\n]|$))`,
);

/** Credit-card statement: has "statement"/"total due" language plus a card reference. */
const STATEMENT_RE =
  // "Last Stmt" and "Min Amt" are the same two facts abbreviated. Both are
  // anchored to their qualifier and not left as bare "stmt": a purchase alert
  // ends "Pls refer stmt for exact amt", and a bare stem there would turn
  // every one of those purchases into a statement.
  /statement|\blast\s+stmt\b|\bstmt\s+(?:date|bal(?:ance)?)\b|total\s+(?:amount\s+)?due|total\s+billed\s+am(?:oun)?t|min(?:imum)?\s+(?:payment|amount\s+due|due)\b|\bmin\s+amt\b|outstanding\s+(?:amount|balance)\s+of|كشف الحساب|كشف حساب|اجمالي المبلغ المستحق|المبلغ الاجمالي المستحق|الحد الادني للدفع/i;
/** "Your statement is ready / has been generated" — the announcement itself. */
const STATEMENT_ANNOUNCEMENT_RE =
  /\bstatement\b(?:[^.\n]|\.\d){0,60}?\b(?:is\s+(?:now\s+)?(?:ready|available)|has\s+been\s+(?:generated|issued|prepared|sent|emailed|dispatched))\b/i;
/** Purchase-style verbs that disqualify the statement branch (NOT "paid"). */
const STATEMENT_TXN_BLOCK_RE = /purchase|was used|charged|withdraw|debited|spent/i;

/**
 * A BILLER'S OWN PAYMENT RECEIPT, in either language.
 *
 * Three labelled facts in one order: the account paid, the amount DUE, and the
 * amount PAID. The two figures are equal only while the bill is settled in
 * full — the moment they are not, the first figure in the body is the wrong
 * one, so the amount is read off the PAID label and nowhere else.
 *
 * Written post-fold, like every Arabic literal in this file: المبلغ المدفوع
 * carries no ة and no أ, so it is spelled exactly as the normaliser leaves it.
 * The currency is optional on BOTH sides because Arabic puts it after the
 * figure ("20 درهم") and English before it ("AED 408.45").
 */
const PORTAL_RECEIPT_RE =
  /(?:payment\s+to\s+(?:the\s+)?account\s+(?:number|no\.?)|لحساب رقم)\s*:?\s*[·•X*]*(\d{4,})[\s\S]*?(?:amount\s+paid|المبلغ المدفوع)\s*:?\s*(?:[A-Z]{3}|Dhs?)?\s*([\d,]+(?:\.\d{1,2})?)/i;
/**
 * THE SAME RECEIPT, OPENED THE OTHER WAY ROUND.
 *
 * e& (sender "eandINF") now heads the identical labelled block with the amount
 * first: "Hello, your payment of AED 313.95 for account 065000000 has been
 * received." followed by the same Amount Due / Amount Paid / Remaining Balance
 * / Payment Channel / Card Number lines as PORTAL_RECEIPT_RE's family. Without
 * this head it fell to the generic path, which titled the row with its
 * "Transaction #:" line, snapshotted the paying account to the biller's
 * "Remaining Balance: AED 0", and carried no payment-flow side.
 *
 * Three things are REQUIRED, and together they keep bank card repayments out:
 * a bare "account" + digits as the object of "payment ... for" (never "credit
 * card", "card no." or "towards your ..."), the "has been received" verb
 * directly after those digits, and the biller's own "Amount Paid:" label later
 * in the body — which is where the amount is read from, exactly as in the
 * original family. "Payment of AED 351.35 ... has been received and posted to
 * your account no 5552906" (an AutoPay echo) and "Your payment of AED 9251
 * against Credit Card no. XXX9426 was received" both fail it.
 *
 * AND THE SHAPE ALONE IS NOT ENOUGH. "your payment of AED 2,500.00 for account
 * XXXX4321 has been received. Amount Paid: AED 2,500.00" is just as plausible
 * from a bank about the user's own account, and this branch would have filed
 * it as a telecom receipt. So the head is only taken with positive biller
 * evidence — the Payment Channel line naming a RECEIPT_BILLERS biller, or a
 * RECEIPT_BILLER_SENDER_RE sender — and the receipt block must not mention
 * a credit card, a minimum due, a non-zero outstanding balance or a loan
 * (PORTAL_RECEIVED_REFUSE_RE, checked before the evidence, so a biller sender
 * never overrides it). Otherwise the message falls through to the generic
 * reader exactly as it did before this head existed. The
 * older PORTAL_RECEIPT_RE head is not gated: its whole corpus arrived without
 * sender IDs, half of it through anonymous channels.
 */
const PORTAL_RECEIVED_RE =
  /\bpayment\s+of\s+(?:[A-Z]{3}|Dhs?)\.?\s*[\d,]+(?:\.\d{1,2})?\s+for\s+account\s+(?:(?:number|no\.?)\s*:?\s*)?[·•X*]*(\d{4,})\s+has\s+been\s+received\b[\s\S]*?\bamount\s+paid\s*:?\s*(?:[A-Z]{3}|Dhs?)?\s*([\d,]+(?:\.\d{1,2})?)/i;
/**
 * Where the receipt's own labelled block ends and marketing begins.
 *
 * e& appends a loyalty paragraph after a blank line — "You've earned Smiles
 * points on this payment. Redeem them for savings on food, groceries,
 * shopping, travel, e& add-ons ..." — and the category vocabulary read
 * "groceries" out of it and filed a phone bill as Groceries. The category is
 * asked about the receipt alone: everything up to the first blank line after
 * the Amount Paid label, or up to the Smiles lead-in should a capture ever
 * arrive with its paragraphs flattened.
 */
// A card repayment or a loan, never a biller's receipt. "Outstanding Balance:
// AED 0" is how a receipt may label what is left on the biller account, so a
// zero outstanding is not a refusal.
const PORTAL_RECEIVED_REFUSE_RE =
  /\bcredit\s+card\b|\bmin(?:imum)?\.?\s+(?:amount\s+|payment\s+)?due\b|\boutstanding(?:\s+balance)?\s*:?\s*(?:[A-Z]{3}|Dhs?)?\.?\s*(?!0+(?:\.0+)?\b)\d|\bloan\b/i;
const PORTAL_RECEIPT_TAIL_RE = /\n[ \t]*\r?\n|\bYou['’]ve\s+earned\s+Smiles\b/i;
/** The line that says how the receipt was paid — and, very often, to whom. */
const PORTAL_CHANNEL_RE = /(?:payment\s+channel|تم الدفع عن طريق)\s*:?\s*([^\n]{2,60})/i;
/**
 * Billers that name themselves in a receipt's own channel line.
 *
 * Deliberately tiny, and read ONLY against that line — never against the whole
 * body. "اتصالات" is also the ordinary Arabic word for "communications", and a
 * table this size loose in the body is how a fish shop became a utility.
 * Nothing goes in here without a real message showing the biller naming itself.
 */
const RECEIPT_BILLERS: [RegExp, string][] = [
  // e& is Etisalat's current consumer brand. Keep the canonical ledger name
  // stable across old Etisalat receipts and newer "e& UAE" app receipts.
  [/(?:etisalat|اتصالات|(?:^|\s)e\s*(?:&|and)\s*(?:uae)?(?:\s|$))/i, 'Etisalat'],
];
/**
 * Sender IDs that ARE a biller, for the amount-first receipt head only.
 *
 * "eandINF" is the sender of the real iPhone capture that head was written
 * from; "Etisalat" is the biller's own name as a sender ID, not a bank's.
 * Nothing else is listed — no du, DEWA or SEWA receipt in this template has
 * been seen, and the branch defaults a silent category to telecom, so adding
 * a utility sender here would file its receipts as phone bills.
 */
const RECEIPT_BILLER_SENDER_RE = /^(?:eandinf|etisalat)$/i;
/** Payment INTO a card: settles dues rather than spending. */
// CARD_PAYMENT_RE is market-compiled below.

/**
 * Which leg of a card settlement the wording describes.
 *
 * The account side says money was DEBITED or DEDUCTED towards a payment, or
 * that payment INSTRUCTIONS were carried out. The card side says a payment was
 * RECEIVED or CREDITED, or that the card has been paid. Both arrive for one
 * settlement, and both parse as `cardPayment`, so the pair has to be
 * recognisable as a pair rather than as two payments.
 *
 * These are deliberately market-agnostic (no currency token) — the leg is a
 * fact about the verb, not about the amount — and they are deliberately the
 * same two patterns the import planner used to apply to `raw`, so a message
 * read on Android and the same message read through the iOS relay reach the
 * same answer. Changing one without the other is how the two platforms start
 * disagreeing about whether a card is paid.
 */
const CARD_PAYMENT_DEBIT_LEG_RE =
  /payment\s+instructions?|(?:debited|deducted)\b[\s\S]*towards?\s+(?:the\s+)?(?:payment|settlement|repayment)|\bpayment\b[\s\S]{0,100}?\b(?:card|covered\s+card|credit\s+card|charge\s+card)\b[\s\S]{0,80}?\b(?:was|has\s+been|is)\s+(?:debited|deducted)\s+from\s+your\s+(?:account|a\/?c)\b/i;
const CARD_PAYMENT_RECEIPT_LEG_RE =
  /(?:payment|amount)\b[\s\S]*(?:received|credited)|received\s+(?:your\s+)?payment|has\s+been\s+paid|thank you for (?:your )?payment/i;
/** A completed account-side field list; it names no destination card suffix. */
const CARD_PAYMENT_ACCOUNT_FIELD_RE =
  /^\s*payment\s+towards?\s+(?:your\s+)?(?:credit|covered|charge)\s+card\s+from\s+(?:your\s+)?(?:account|a\/?c)\b/i;

/** Undefined means the message named neither leg — never a guess. */
function cardPaymentLeg(raw: string): 'debit' | 'receipt' | undefined {
  if (CARD_PAYMENT_DEBIT_LEG_RE.test(raw) || CARD_PAYMENT_ACCOUNT_FIELD_RE.test(raw)) return 'debit';
  if (CARD_PAYMENT_RECEIPT_LEG_RE.test(raw)) return 'receipt';
  return undefined;
}

/**
 * OTP / verification messages describe an ATTEMPT, not a completed
 * transaction — and they quote the amount and the merchant, so every phrasing
 * this misses FABRICATES a purchase the user never made. The imperative form
 * ("Use 458213 to ...") is the commonest OTP shape of all and matched none of
 * the original six phrases.
 */
// The Arabic gate has to be here, not bolted on later: an Arabic OTP carries a
// real debit verb (شراء) AND a real amount, so the moment the Arabic
// vocabulary lands, every one of them would post as a purchase that never
// happened.
/**
 * The NOUNS a one-time code is called, in both scripts. On their own these are
 * not evidence of anything: "Do not share your OTP with anyone" is the most
 * widely printed footer on UAE card alerts, and it names the OTP exactly as a
 * real OTP message does. Naming alone therefore cannot be the discriminator —
 * see OTP_RE and OTP_FOOTER_RE below for the two halves it splits into.
 */
// "AUTHORISATION CODE" IS NOT OTP VOCABULARY. It is the acquirer's approval
// reference, printed on a POSTED card alert beside the amount it approved —
// "AED 250.00 spent at NOON with Credit Card 4110. Authorisation code: 123456."
// No bank has ever worded an OTP challenge that way; they say OTP, one-time
// password, or verification code. Listing it here deleted every posting that
// quoted its own approval reference, while the synonym "Approval code: 123456"
// on the identical message was imported. Two spellings of one field decided
// whether the user's money existed.
const OTP_CODE_WORD =
  String.raw`(?:\botp\b|one[\s-]?time\s+(?:password|pin|code|passcode)|(?:verification|validation|authentication|security|secure|access|confirmation)\s+code|3-?d\s*secure|\b3ds\b|رمز التحقق|رمز تحقق|كلمه المرور الموقته|كلمه السر لمره واحده)`;
/**
 * A 4-8 digit code, and not a figure. The trailing guard is what keeps a
 * balance out: "AED 5376.00" must never read as a one-time code.
 */
const OTP_CODE_DIGITS = String.raw`(?<![\d.,])\d{4,8}\b(?![.,]\d)`;
/**
 * A message whose SUBJECT is the code itself. The code is quoted, so the
 * message is the challenge and no money has moved — these suppress
 * unconditionally, because there is nothing else in them to protect.
 *
 * The discriminator is the DIGITS, not the noun. "A real OTP always names
 * itself" was the wrong test: a footer telling you never to share your OTP
 * names it too, and matching the bare noun deleted every purchase that carried
 * one — "AED 89.50 spent at CARREFOUR using Debit Card 1234. Avl Bal AED
 * 5,376.00. Do not share your OTP with anyone." vanished, while the identical
 * message ending "...your PIN" was imported. Five characters of footer decided
 * whether the user's money existed.
 */
const OTP_RE = new RegExp(
  // "Your OTP is 458213", "Security code 458213", "3D Secure: 458213",
  // "رمز التحقق ... هو 482910" — the noun and its digits in one clause.
  `${OTP_CODE_WORD}(?:\\s+(?:code|otp|password|pin|number))?\\s*(?:is|:|-|=|هو)?\\s*${OTP_CODE_DIGITS}` +
    // The noun and its digits must be in the SAME SENTENCE. This gap used to be
    // `[^\n]`, which let a "never share your OTP" FOOTER reach across the full
    // stop and bind to whatever number came next — "AED 89.50 spent at CARREFOUR
    // using Debit Card 1234. Do not share your OTP with anyone. Ref: 123456."
    // was read as a code challenge and deleted, while the same message with the
    // reference written without a colon was imported. `\.\d` is still allowed
    // through so the gap can cross a decimal point inside an amount.
    // A merchant's DOMAIN is not a sentence end either: "Your OTP for purchase
    // of AED 250.00 at NOON.COM ... is 482913" stopped at ".COM" and the
    // challenge was imported as a real AED 250 purchase. Only a known TLD may
    // be crossed, so "anyone.Ref: 123456" still cannot bind a footer to a
    // reference number.
    `|${OTP_CODE_WORD}(?:[^.\\n]|\\.\\d|\\.(?=(?:com|ae|sa|net|org|io|co|in|me)\\b)){0,80}?(?:\\bis\\b|[:=]|هو)\\s*${OTP_CODE_DIGITS}` +
    `|\\b\\d{4,8}\\s+is\\s+(?:your|the)\\s+(?:[a-z]+[\\s-]?){0,2}(?:code|otp|pin|password|passcode)\\b` +
    // Every code instruction is a challenge except this exact discount shape;
    // an allowlist of security verbs misses "proceed", "continue" and others.
    `|\\b(?:use|enter)\\s+(?:code\\s+)?\\d{4,8}\\s+to\\b(?!\\s+get\\s+\\d{1,3}\\s?%\\s+off\\b)` +
    // "Use 458213 for your purchase of AED 64.00": no noun at all, and the digits are what has to be typed in.
    `|\\b(?:use|enter)\\s+(?:code\\s+)?\\d{4,8}\\s+for\\s+(?:(?:your|the|this|an?)\\s+)?(?:[a-z]+\\s+){0,2}?(?:purchase|payment|transaction|transfer)\\b` +
    `|(?:code|otp|password|pin)\\s+(?:for|to\\s+complete)\\s+(?:your\\s+)?3-?d\\s*secure`,
  'i',
);
/**
 * FOOTER BOILERPLATE, not evidence of anything.
 *
 * "Do not disclose your PIN", "Never share your OTP", "Bank will never ask for
 * your verification code" and "3D Secure" are stapled to the foot of real
 * POSTED-transaction alerts by issuers all over the UAE — "AED 89.50 spent at
 * CARREFOUR using Debit Card 1234. Balance AED 5,376.00. Do not disclose your
 * PIN." is a purchase that happened. Matched unconditionally and tested first,
 * these phrases DELETED every purchase that carried one.
 *
 * So the whole naming vocabulary lives HERE, behind hasPostedEvidence, and
 * only ever suppresses a message that shows no posted transaction at all. The
 * unconditional half above keeps the messages that quote a code.
 */
const OTP_FOOTER_RE = new RegExp(
  `do not (?:share|disclose|reveal|give)|never (?:share|disclose|reveal|ask)|will never ask|beware of fraud` +
    `|${OTP_CODE_WORD}` +
    `|رمز سري|الرمز السري|لا تشارك|لا تفصح|لا تشاركه|لن يطلب البنك`,
  'i',
);

/**
 * A CODE CHALLENGE WITH A CLOCK ON IT — the worst phantom in the corpus.
 *
 * "DO NOT SHARE! The Auth code is 4606 for AED 272.00 at Next for card ending
 * 1354. Use in 5 mins." booked AED 272 at Next. So did five more, up to AED
 * 7,379.54. And these are not lone strays: the challenge is followed minutes
 * later by the POSTING for the very same purchase, so every online card
 * payment the user made was counted TWICE. The real inbox shows the pair —
 * "The Auth code is 2004 for AED 290.00 at THE VIOLE for card ending 1354"
 * and then "Purchase of AED 290.00 with Debit Card ending 1354 at FAT*THE
 * VIOLE, Dubai."
 *
 * WHY THE BARE PHRASE IS NOT THE ANSWER. "Authorisation code" was deliberately
 * removed from OTP_CODE_WORD (see the comment there) and must stay out: it is
 * also the ACQUIRER'S APPROVAL REFERENCE printed on a posted alert — "AED
 * 250.00 spent at NOON with Credit Card 4110. Authorisation code: 123456." —
 * and listing it deleted every posting that quoted its own approval reference.
 * The noun is genuinely ambiguous; a longer keyword list cannot fix that.
 *
 * THE DISCRIMINATOR IS THE CLOCK. A challenge is a code that EXPIRES: "Use in
 * 5 mins", "This code expires in 5 minutes", "OTP valid for 10 minutes". An
 * approval reference never expires — it is the receipt for money that has
 * already moved, and no issuer has ever put a countdown on one. So the rule is
 * a conjunction, and BOTH halves are needed:
 *   1. the message QUOTES a code — a code noun bound to its digits in the same
 *      sentence, exactly the OTP_RE standard, so a bare "do not share your
 *      OTP" footer on a real purchase cannot satisfy it; and
 *   2. that code has a VALIDITY WINDOW measured in seconds, minutes or hours.
 *
 * Candidates that were probed and REJECTED as the discriminator:
 *   - "if not requested, call ..." — a real posting carries the same clause.
 *     The corpus has "If this is not you; contact us immediately via Call or
 *     WhatsApp" on a genuine AED 750 transfer. A not-you imperative is a fraud
 *     footer, not a challenge marker, and FRAUD_FOOTER_RE already exists
 *     precisely because it appears on postings.
 *   - "the code is the subject of the sentence" — separates family 1 ("The
 *     Auth code is 4606 ...") but not the labelled-field posting reliably, and
 *     the corpus has no challenge WITHOUT a window to justify relaxing to it.
 * The window unit is deliberately restricted to sec/min/hour: "valid till 30
 * Nov" and "valid for 30 days" are offer and card-expiry wording that sits on
 * real messages.
 *
 * This one suppresses UNCONDITIONALLY, ahead of hasPostedEvidence, and that is
 * the whole point: a challenge carries an amount, a merchant AND a card, so it
 * looks exactly like posted evidence. The countdown is what proves the code
 * has not been used yet and therefore that nothing has posted.
 */
// The noun list adds the auth-code spellings that OTP_CODE_WORD must not
// carry. It is only ever read behind the window conjunct below — never by
// OTP_RE or OTP_FOOTER_RE, which still suppress on their own.
const CHALLENGE_CODE_WORD = String.raw`(?:auth(?:oris|oriz)?(?:ation)?\.?\s+code|${OTP_CODE_WORD})`;
// Banks redact the leading digits of the code itself ("is ····5969"), so the
// gap between "is" and the digits has to tolerate the mask characters. This is
// not "recovering" a masked figure — the code is not money, and only its
// PRESENCE is being read, never its value.
const CODE_MASK = String.raw`[\s·•*xX]{0,10}`;
const CODE_CHALLENGE_QUOTED_RE = new RegExp(
  // The gap runs to 120 characters — longer than OTP_RE's 80 — because the
  // challenge states the whole transaction between the noun and the code:
  // "OTP for transaction at www landmarkgroup com for AED 208.00 on your ADCB
  // Credit Card XXX7720 is 6786" is 92 characters of it, and at 80 that
  // message fabricated AED 208. `\.\d` keeps the gap inside one sentence while
  // still crossing the decimal point in "AED 1.00".
  `${CHALLENGE_CODE_WORD}(?:[^.\\n]|\\.\\d){0,120}?(?:\\bis\\b|[:=])${CODE_MASK}${OTP_CODE_DIGITS}` +
    // "The Auth code is 4606 for AED 272.00 ..." — noun, copula, digits.
    `|${CHALLENGE_CODE_WORD}\\s*(?:is|:|-|=)?${CODE_MASK}${OTP_CODE_DIGITS}`,
  'i',
);
/**
 * A challenge that puts the transaction description between "OTP/Auth Code
 * for" and the quoted code.
 *
 * The generic same-sentence matcher above deliberately stops at a full stop,
 * because crossing sentence boundaries lets an OTP footer bind to an unrelated
 * reference number. Real DoubleSecure merchants can themselves contain a full
 * stop ("Co. LL"), though, and long Aafaq descriptions can exceed its bounded
 * gap. "... code FOR ... IS <digits>" plus a validity window remains a closed
 * challenge shape, so this narrowly allows punctuation and a longer gap without
 * weakening the ordinary footer boundary.
 */
const CODE_CHALLENGE_FOR_RE = new RegExp(
  String.raw`\b(?:your\s+)?(?:double\s*secure\s+)?${CHALLENGE_CODE_WORD}\s+for\b[\s\S]{0,240}?\b(?:is|:)${CODE_MASK}${OTP_CODE_DIGITS}`,
  'i',
);
// THE COUNTDOWN HAS TO BE ABOUT THE CODE.
//
// The first two alternatives are IMPERATIVES ("use it in 5 mins", "enter within
// 2 minutes") — those have no subject to get wrong. The last two do, and
// leaving them subjectless meant any short-lived thing in the body armed the
// suppression: a real RTA Parking posting reading "Ticket valid for 60 minutes.
// Authorisation code: 123456." was DELETED, because a parking ticket expires and
// the message quotes its own approval reference. That is suppression beating
// evidence, which this file exists not to do. So "expires in" and "valid for"
// now require a CODE noun as their subject — a ticket, an offer and a card can
// all expire, and none of them is a challenge.
const CODE_SUBJECT = String.raw`(?:otp|code|password|passcode|pin)\b[^.\n]{0,12}?`;
const CODE_VALIDITY_WINDOW_RE = new RegExp(
  String.raw`\b(?:use|enter|submit)\b(?:[^.\n]{0,24}?)\bwithin\s+\d{1,3}\s*(?:sec|min|hour|hr)` +
    String.raw`|\b(?:use|enter|submit)\s+(?:it\s+|this\s+(?:\w+\s+){0,2})?in\s+\d{1,3}\s*(?:sec|min|hour|hr)` +
    String.raw`|${CODE_SUBJECT}\bexpires?\s+(?:in|after|within)\s+(?:the\s+next\s+)?\d{1,3}\s*(?:sec|min|hour|hr)` +
    String.raw`|${CODE_SUBJECT}\b(?:is\s+)?valid\s+(?:for|till|until|upto|up\s+to)\s+(?:the\s+next\s+)?\d{1,3}\s*(?:sec|min|hour|hr)`,
  'i',
);

/**
 * An instruction to approve a transaction is an authorisation request, not a
 * posting. Keep this word order deliberately imperative: "approve this card
 * purchase" has not moved money, while "your card purchase was approved" may
 * be the bank's completed authorisation alert and must continue through the
 * ordinary posted/non-posted evidence checks.
 */
const TRANSACTION_APPROVAL_REQUEST_RE =
  /(?:^|[.!?:]\s*)\s*(?:please\s+)?(?:tap\s+(?:here\s+)?to\s+)?(?:approve|confirm|authori[sz]e)\s+(?:this\s+|the\s+|your\s+)?(?:(?:[A-Z]{3}|Dhs?\.?)\s*\d[\d,]*(?:\.\d{1,3})?\s+)?(?:card\s+)?(?:purchase|payment|transaction|transfer)\b|\b(?:open|use)\s+(?:the\s+|your\s+)?(?:bank|mobile)?\s*app\s+to\s+(?:approve|confirm|authori[sz]e)\s+(?:this\s+|the\s+|your\s+)?(?:(?:[A-Z]{3}|Dhs?\.?)\s*\d[\d,]*(?:\.\d{1,3})?\s+)?(?:card\s+)?(?:purchase|payment|transaction|transfer)\b|^\s*(?:(?:يرجي|الرجاء)\s+(?:الموافقه|التاكيد)\s+علي|قم\s+ب?(?:الموافقه|تاكيد))\s+(?:عمليه\s+)?(?:شراء|دفع|تحويل)(?![\u0621-\u064A])/i;

/**
 * Explicit challenges may glue the code to OTP. Keep the request verb and
 * terminal code/continuation together: an ordinary "never share your OTP"
 * footer has no quoted code, and "USE OTP123456 CAFE" is still a seller.
 * Read the body because a trailing "requires OTP123456" can be swallowed by
 * the merchant extractor; blanking that mistaken merchant would hide the gate.
 */
const GLUED_OTP_REQUEST_RE = new RegExp(
  String.raw`\b(?:requires?|enter|use)\s+(?:your\s+)?otp${OTP_CODE_DIGITS}(?=\s*(?:[.!?;]|$|\b(?:to|for|within|before)\b))`,
  'i',
);

/**
 * Some issuers call the challenge only "code" or "PIN" and put the action
 * AFTER the digits:
 *
 *   "Code 458213 to complete your payment ..."
 *   "PIN 458213 to confirm this transaction ..."
 *
 * A bare `code 458213` is deliberately NOT enough. Posted receipts routinely
 * print an authorisation/approval code, and treating every numbered code as an
 * OTP would delete real purchases. Requiring an imperative completion verb +
 * transaction noun keeps this on the pre-posting side of that boundary.
 */
const TRANSACTION_CODE_REQUEST_RE = new RegExp(
  String.raw`\b(?:code|pin|password|passcode)\s*[:=-]?\s*${OTP_CODE_DIGITS}\s+(?:to|for)\s+(?:complete|confirm|authori[sz]e|authenticate|initiate|make)\s+(?:the\s+|this\s+|your\s+)?(?:payment|purchase|transaction|transfer)\b` +
    String.raw`|\b(?:use|enter)\s+(?:the\s+|your\s+)?(?:code|pin|password|passcode)\s*[:=-]?\s*${OTP_CODE_DIGITS}\s+(?:to|for)\s+(?:complete|confirm|authori[sz]e|authenticate|initiate|make)\s+(?:the\s+|this\s+|your\s+)?(?:payment|purchase|transaction|transfer)\b`,
  'i',
);

/**
 * A second issuer shape starts with the challenge noun, describes the protected
 * transaction, then gives the PIN at the end of the clause:
 *
 *   "PIN for transaction ... card ending 1234 ... AED 85.00 ... is 583214"
 *
 * Starting with PIN + naming a transaction + ending that same sentence with a
 * six-digit value is materially different from a posted receipt's trailing
 * "Authorisation code: 123456". Keep the order and start anchor strict.
 */
const PIN_TRANSACTION_CHALLENGE_RE = new RegExp(
  String.raw`^\s*pin\b(?:[^.\n]|\.\d){0,180}?\b(?:transaction|payment|purchase|transfer)\b(?:[^.\n]|\.\d){0,180}?\b(?:is|:)\s*${OTP_CODE_DIGITS}`,
  'i',
);

/**
 * Saudi Arabic code challenges, every one of which quoted a real amount, card
 * and shop and was posted as a purchase (Al Rajhi, Alinma). Post-fold text.
 *
 *   "الرمز:483920" on a line of its own   — the code IS the message's field
 *   "...استخدام رمز التفعيل 826417"        — an activation code, quoted
 *   "رمز شراء اونلاين 591037" (heading)    — a code for the purchase it names
 *   "رمز موقت" as the FIRST line           — a temporary-code notice
 *
 * A footer that only names the code ("ننصح بعدم مشاركة الرمز", "لا تشارك رمز
 * التفعيل", "لن نطلب منك الرمز الموقت") quotes no digits and is not at the
 * start, so a completed purchase carrying it keeps posting.
 */
const AR_CODE_CHALLENGE_RE = new RegExp(
  String.raw`(?:^|\n)[ \t]*(?:ال)?رمز[ \t]*:[ \t]*${OTP_CODE_DIGITS}[ \t]*(?:\r?\n|$)` +
    String.raw`|رمز[ \t]+(?:ال)?تفعيل[ \t]*:?[ \t]*${OTP_CODE_DIGITS}` +
    String.raw`|(?:^|\n)[ \t]*رمز[ \t]+(?:ال)?(?:شراء|دفع)(?:[ \t]+[^\s\d:]+){0,2}[ \t]*:?[ \t]*${OTP_CODE_DIGITS}` +
    String.raw`|^[ \t]*(?:ال)?رمز[ \t]+(?:ال)?موقت(?![ء-ي])`,
);

/**
 * Pre-auth holds are not postings; the real charge arrives as its own SMS, so
 * a missed hold double-counts — and holds live at hotels, car rentals and fuel
 * pumps, which is exactly where the amounts are large.
 */
// "حجز" alone means "booking" — a hotel reservation is a real purchase — so
// only the anchored hold phrasings are listed.
// "pending SETTLEMENT" is deliberately NOT here, and never was safe to add: a
// card purchase sits in "pending settlement" for two or three days AFTER it is
// authorised, and the bank says so on the alert for the purchase itself —
// "AED 250.00 purchase at NOON with Credit Card 4110 is currently pending
// settlement." That is a posting the user must see, and this pattern deleted
// it. Only "pending authorisation" and "pending transaction" describe money
// that has not moved. Note that a genuine hold quoted with a settlement
// footer still dies on the hold phrasing ("debited provisionally ... Pending
// settlement"), which is where the suppression belongs.
const PREAUTH_RE =
  /pre[\s-]?auth|auth(?:oris|oriz)ation\s+hold|\bauth\s+hold\b|amount\s+(?:has been\s+)?blocked|blocked on your(?:\s+\w+){0,2}\s+card|hold\s+(?:of|on|for|amount|placed)|\bon hold\b|temporary\s+(?:hold|charge|debit)|held on your (?:card|account)|earmark(?:ed)?|ring[\s-]?fenced|reserved on your card|has been (?:reserved|frozen)|provisional(?:ly)?\s+(?:debit|charge)|debited provisionally|pending\s+(?:transaction|authoris|authoriz)|not yet (?:posted|settled)|تم حجز|حجز مبلغ|مبلغ محجوز|تفويض مسبق/i;
/** Google's card-verification descriptor is the hold itself, not a merchant. */
const VERIFICATION_HOLD_DESCRIPTOR_RE = /\bgoogle\s*\*?\s*temporary\s+hold\b/i;
/**
 * THE RELEASE OF A HOLD IS THE SETTLEMENT NOTICE, not the hold.
 *
 * The comment above says the real charge "arrives as its own SMS" — and this
 * IS that SMS. Hotels, car rentals and fuel pumps word it exactly this way:
 * "AED 1,500.00 charged at ROVE HOTEL with Credit Card 4110. The authorisation
 * hold has been released." PREAUTH_RE fired on the one sentence that PROVES
 * the money moved, and AED 1,500 disappeared with no row and no error.
 *
 * So the release clause is blanked out before the hold patterns are tested.
 * Anchoring rather than gating on evidence is deliberate: a genuine hold
 * quotes an available balance too ("AED 300.00 has been blocked on your Card
 * 4110. Avl Cr AED 5,000.00"), so an evidence gate would have let every hold
 * through.
 */
const HOLD_RELEASE_RE =
  /(?:(?:the|your|this|an?|earlier|previous|original)\s+)*(?:pre[\s-]?auth(?:oris|oriz)ation|auth(?:oris|oriz)ation|temporary|blocked)?\s*hold(?:[^.\n]|\.\d){0,60}?\b(?:released|reversed|removed|lifted|cleared|refunded)\b|\bpre[\s-]?auth(?:oris|oriz)ation\s+(?:(?:has\s+been|is|was)\s+)?(?:released|reversed|removed|lifted|cleared)\b|\bblocked\s+amount(?:[^.\n]|\.\d){0,40}?\b(?:released|reversed|removed)\b|تم الافراج عن المبلغ المحجوز/gi;
/**
 * A decline says money did NOT move, while the same sentence still carries the
 * purchase verb and the amount — so negative evidence has to beat positive
 * evidence, and the list has to be exhaustive: every refusal phrase missing
 * here becomes a phantom expense. Issuer reason codes ("DO NOT HONOUR", "card
 * expired") arrive with no refusal verb at all and are the signal themselves.
 *
 * "reversed" deliberately does NOT live here any more — see REVERSAL_RE.
 *
 * TIME OUT MARKET DUBAI is a real, high-traffic food hall, and a bare
 * "time-?out" read its name as a reason code: an AED 32 lunch vanished with no
 * row and no error. A refusal is something that happened to the TRANSACTION,
 * so the phrasing has to be the verbal one ("timed out", "transaction
 * timeout") which no descriptor can contain. The same class of collision —
 * a shop whose name contains denied, failed, void, cancelled, invalid or
 * expired — is handled structurally by maskMerchantNames: this whole pattern
 * is tested against a body whose merchant descriptors have been blanked out.
 */
/**
 * THE UAE'S STANDARD FRAUD-REPORTING FOOTER, which is not a decline.
 *
 * "If this was not authorised by you, please call 600 54 0000" is stapled to
 * POSTED card alerts by nearly every issuer in the country, and DECLINED_RE's
 * `not authoris\w*` and `unauthoris` deleted the posting it was attached to.
 * The blast radius was every issuer that uses it.
 *
 * The footer is CONDITIONAL ("if this was not you...") or IMPERATIVE ("report
 * unauthorised use to..."). A real decline states the refusal in the
 * indicative, about the transaction itself: "Your transaction was not
 * authorised." So the footer is blanked out before the decline patterns are
 * tested, and the indicative form still suppresses.
 */
/**
 * The bank's CALL-CENTRE footer, which is not a party to the transaction.
 *
 * "For more information please call 600 51 5500 (+9715551511 if calling from
 * overseas)." — the merchant grammar reads "from overseas)" as a payee, and
 * nine real funds transfers in this corpus arrived titled "Overseas)". The
 * footer is taken out of the payee grammar's way rather than blocked with a
 * stop-list of words, because the same "from" introduces a real merchant
 * everywhere else in the message.
 *
 * Blanked, never deleted: every other offset into the body has to stay valid.
 */
const CONTACT_FOOTER_RE =
  /\(?\s*(?:\+?[\d·•X][\d·•X\s-]{4,})?\s*if\s+(?:calling|dialing|dialling)\s+from\s+(?:overseas|abroad|outside[^).\n]{0,20})\s*\)?/gi;
/** What that footer cannot do without. Looked for first: on a message of a thousand blank lines the pattern above takes seconds. */
const CALLING_FROM_RE = /if\s+(?:calling|dialing|dialling)\s+from\s/i;

// "If unauthorised, call 1800 111 1111" and "If not you, call ..." are the
// same footer in two words. Unblanked, "unauthorised" read as a refusal and a
// completed purchase that carried it was deleted as declined.
const FRAUD_FOOTER_RE =
  /\bif\s+(?:this|that|it|the\s+(?:above\s+)?(?:transaction|purchase|payment))\b[^.\n]{0,90}|\bif\s+you\s+(?:have\s*n[o']t|did\s*n[o']t|do\s*n[o']t|didn'?t|haven'?t|don'?t)\b[^.\n]{0,90}|\b(?:to\s+report|report|reporting)\s+(?:an?\s+|any\s+)?unauthoris\w*[^.\n]{0,60}|\b(?:to\s+report|report|reporting)\s+(?:an?\s+|any\s+)?unauthoriz\w*[^.\n]{0,60}|\bunauthoris\w*\s+(?:use|transactions?|access|activity)\b[^.\n]{0,40}|\bunauthoriz\w*\s+(?:use|transactions?|access|activity)\b[^.\n]{0,40}|\bin\s+case\s+of\s+(?:any\s+)?unauthoris\w*[^.\n]{0,60}|\bunauthori[sz]ed\s*[?？](?=\s|$)|\bnot\s+(?:done|made|initiated|authoris\w*|authoriz\w*)\s+by\s+you\b|\bif\s+(?:unauthoris\w*|unauthoriz\w*|not\s+(?:you|recogni[sz]ed|authoris\w*|authoriz\w*))\b[^.\n]{0,90}/gi;
/**
 * The refusal stated as something that happened TO the transaction.
 *
 * maskMerchantNames blanks the merchant DESCRIPTOR so a shop called TIMEOUT
 * MARKET cannot read as a reason code — but the descriptor swallows whatever
 * follows the shop's name, so masking could also HIDE the refusal: "Your
 * transaction of AED 250.00 at NOON declined due to insufficient funds" was
 * masked down to nothing and imported as a real AED 250 purchase titled "Noon
 * Declined Due To Insufficient Funds".
 *
 * This half is therefore tested against the UNMASKED body, and it can be:
 * every phrase here is verbal or clause-final, and no trade name contains
 * "declined due to", "was rejected" or "failed. Please retry". ACCESS DENIED
 * CAFE and TIME OUT MARKET stay safe because the bare nouns are not here.
 */
const DECLINED_VERB_RE =
  /\b(?:declined|rejected|refused|denied|failed|unsuccessful|timed\s+out)\s+(?:due\s+to|because|owing\s+to|for\s+(?:insufficient|want\s+of))\b|\b(?:was|is|were|are|has\s+been|have\s+been|been)\s+(?:declined|rejected|refused|denied|unsuccessful|dishonou?red)\b|\b(?:declined|rejected|failed|unsuccessful|timed\s+out)\s*[.!:;]|\btransaction\s+(?:has\s+)?(?:declined|failed|rejected)\b|\b(?:returned|rejected)\s+(?:a\s+)?(?:direct\s+)?debit\s+(?:request|instruction)\b|\bplease\s+(?:retry|try\s+again)\b|\bcould\s+not\s+be\s+(?:processed|completed|authoris\w*|authoriz\w*|approved|honou?red)\b|^\W{0,3}(?:transaction|payment|purchase)\s+error\s*[:!.\-]|\b(?:encountered|experienced|ran\s+into)\s+(?:an?\s+)?(?:issue|error|problem)\s+(?:while\s+)?processing\b/im;
const DECLINED_RE =
  /declin|reject(?:ed|ion)|refused|\bdenied\b|not\s+(?:approved|successful|authoris\w*|authoriz\w*|completed|processed|honou?red)|unapproved|disapproved|unauthoris|unauthoriz|unsuccessful|\binsufficient\s+(?:funds?|balance|credit)\b(?![^.\n]{0,24}\b(?:fee|charge|penalty)\b)|could not be (?:processed|completed|authoris\w*|authoriz\w*|approved|verified|honou?red)|unable to (?:process|complete|authoris\w*|authoriz\w*|approve)|has not been (?:processed|approved|completed)|did not (?:go through|succeed|complete)|\bfail(?:ed|ure|s)\b|was stopped|\baborted\b|\bterminated\b|\bvoided\b|\b(?:transaction|txn|purchase|payment|transfer|withdrawal|request)\b(?:[^.\n]|\.\d){0,40}?\s(?:was|is|has\s+been|been)\s+cancell?ed\b|exceeds\s+(?:your\s+)?(?:available\s+)?(?:limit|balance)|limit exceeded|do not honou?r|card\s+(?:has\s+)?expired|expired card|card is blocked|blocked for (?:online|international)|card restricted|invalid\s+(?:card|cvv|pin|otp|expiry|transaction)|\bis invalid\b|incorrect\s+(?:cvv|pin|otp|expiry)|wrong\s+(?:cvv|pin)|pin tries exceeded|no response from (?:the\s+)?issuer|\btimed\s+out\b|\b(?:transaction|txn|request|session|connection|response|network|terminal)\s+time-?\s?outs?\b|مرفوض|تم رفض|لم تتم|لم يتم تنفيذ|فشلت|رصيد غير كاف|غير كافي|عدم كفايه|معكوسه|(?<!(?:اذا|حال|لو)[^.\n]{0,24})(?:رصيد[ \t]+(?:ال)?(?:بطاقه|حساب)(?![ \t]+(?:ال)?نقاط)[^.\n]{0,40}لا\s+يكفي|رصيدك[^.\n]{0,24}لا\s+يكفي\s+(?:ل)?(?:اتمام|اكمال))/i;
/**
 * Money coming BACK. A reversal is a posting in the opposite direction, not a
 * refusal — but "reversed" sat in the decline list, so every reversal was
 * DISCARDED and the original expense stayed on the ledger with nothing to
 * offset it. Worse, the same event phrased with the noun ("a reversal of AED
 * 500 has been credited") parsed fine: two banks, one event, an AED 500
 * difference decided by grammar.
 *
 * A released pre-auth HOLD is not in here on purpose — the hold was never
 * posted, so crediting it would double-count against the settlement SMS.
 */
const REVERSAL_RE =
  /\brevers(?:ed|al)\b|charge-?\s?backs?\b|credited back|re-?credited|returned to your (?:card|account)/i;
/**
 * The opposite side of a refund: an earlier INCOMING credit was taken back.
 *
 * A generic "transaction ... reversed" is still a refund below. This pattern
 * is deliberately narrower: it requires the message to name an incoming-money
 * concept, say that it was reversed, AND say the money was reversed FROM the
 * user's account/card. That is enough to establish an outgoing movement without
 * turning ordinary purchase reversals into expenses.
 */
const INCOMING_CREDIT_REVERSAL_RE =
  /\b(?:salary|payroll|wages?|wps|incoming\s+(?:payment|transfer)|inward\s+remittance|deposit(?:ed)?|credit(?:ed)?)\b(?:[^.\n]|\.\d){0,120}?\b(?:was\s+|has\s+been\s+)?reversed\b(?:[^.\n]|\.\d){0,72}?\bfrom\s+(?:your|the)\s+(?:account|a\/?c|card)\b/i;
/**
 * A REFUND, recognised by the noun as well as by one verb phrase.
 *
 * This used to be the single literal `refunded to your (?:card|account)`, and
 * the phrasing every UAE issuer actually sends — "Refund of AED 150.00 has
 * been PROCESSED to your Debit Card ending 4502" — walked straight past it.
 * That mattered far more than a missing label, because direction then fell
 * through to the word lists, and DEBIT_WORDS contains a bare `debit(?:ed)?`
 * which the PRODUCT NAME "Debit Card" satisfies on its own. So the identical
 * sentence came back `income` on a credit card and `expense` on a debit card:
 * a AED 150 refund recorded as AED 150 of NEW spending, carrying the original
 * merchant's category. A 2x error on the commonest card in the corpus, and
 * invisible — every other field on the row is right.
 *
 * Three shapes, all of them observed:
 *   noun + destination  — "Refund of AED 150.00 ... processed/posted to your ..."
 *   passive verb        — "Your purchase of AED 300.00 at CARREFOUR ... has been refunded."
 *   multi-line header   — a line that reads exactly "Debit Card Refund"
 *
 * The gap clause is `(?:[^.\n]|\.\d)` rather than `[^.\n]`, because the amount
 * sits inside it and "150.00" would otherwise end the window at the decimal
 * point. The header alternative is deliberately anchored to a WHOLE line and
 * to the card-kind prefix banks actually print: a looser "any line containing
 * refund" would let a marketing line ("Get a refund on your first order") flip
 * a real purchase to income, which is this bug pointed the other way.
 */
const REFUND_RE =
  /\brefund(?:ed)?\b(?:[^.\n]|\.\d){0,40}?\b(?:to|into|onto|posted|processed|credited)\b|\b(?:has|have|had|been)\s+(?:been\s+)?refunded\b|^(?:(?:credit|debit|covered|prepaid|charge)\s+card\s+)?refund\b[ .\r]*$/im;
// This source-observed noun heading establishes refund direction, not a
// settled verb. Keep it out of REFUND_RE's pending/preauthorisation exemptions.
// Only the first whole line qualifies; merchant/help-footer mentions do not.
// The family is "استرداد" in front of one of the purchase headings Al Rajhi
// itself prints (bare "شراء", "شراء انترنت", "شراء PoS", "شراء عبر نقاط
// البيع"), plus Alinma's "حوالة عكسية" — a reverse transfer from a merchant
// back to the card. Closed list: a free trailing qualifier would let any
// first line that merely starts with the refund word decide direction.
const AR_PURCHASE_REFUND_HEADER_RE =
  /^(?:استرداد[ \t]+شراء(?:[ \t]+(?:ال)?انترنت|[ \t]+pos|[ \t]+(?:عبر[ \t]+)?نقاط[ \t]+البيع)?|حواله[ \t]+عكسيه)[ \t]*(?:\r?\n|$)/i;
// Contradictory notices are considered only under that exact first heading.
// Used only by blank(), never a stateful global .test().
const AR_PURCHASE_REFUND_NOTICE_RE = new RegExp(String.raw`\b(?:refund\s+request|request\s+for\s+(?:a\s+)?refund)\b(?:[^.\n]|\.\d){0,64}?\b(?:received|submitted|created|awaiting|pending)\b|\b(?:received|submitted|created)\b(?:[^.\n]|\.\d){0,48}?\b(?:refund\s+request|request\s+for\s+(?:a\s+)?refund)\b|(?<![ء-ي])و?(?:سيتم\s+(?:ال)?(?:استرداد|استرجاع)|تم\s+استلام\s+طلب\s+(?:ال)?(?:استرداد|استرجاع))(?:[^.\n]|\.\d)*` +
  // A status or request under the heading ("الحاله: قيد المعالجه", "Status:
  // Pending", a line opening "طلب استرداد ...") is not a completed refund.
  // The English words only on a STATUS line — "For disputes under review
  // call ..." is a help footer — and "طلب" only as the line's subject:
  // "بناء علي طلب الاسترداد المقدم منكم" is the completed refund's reason.
  String.raw`|قيد\s+(?:ال)?(?:معالجه|مراجعه|تنفيذ|انتظار)` +
  String.raw`|(?:^|\n)[ \t]*(?:status|الحاله)[ \t]*:?[ \t]*(?:pending|in\s+progress|under\s+review|processing)\b[^\n]*` +
  String.raw`|(?:^|\n)[ \t]*طلب\s+(?:ال)?(?:حواله|استرداد|استرجاع)[^\n]*` +
  // ...and a pending status stated in a sentence ABOUT this refund ("Your
  // refund request is under review", "Refund pending with merchant", "This
  // reversal is pending approval", "تم استلام طلبك ..."). Subject-scoped, so
  // "For disputes under review call ..." stays a harmless footer.
  String.raw`|\b(?:refund|reversal|request)\b[^.\n]{0,40}\b(?:is|remains)\s+(?:under\s+review|pending|being\s+processed)\b[^.\n]*` +
  String.raw`|\bpending\s+(?:with|approval)\b[^.\n]*|تم\s+استلام\s+طلبك[^.\n]*`,
  'gi');
// A completed ORIGINAL purchase cannot rescue an unfinished refund. Require
// a whole current-refund credit clause with an owned destination. Starting at
// the clause also excludes negated/hypothetical and previous-refund wording.
const AR_PURCHASE_REFUND_COMPLETED_RE =
  /(?:^|[.!?\n])[ \t]*(?:((?:(?:the|your|this)[ \t]+)?refund[ \t]+(?:was|has[ \t]+been)[ \t]+(?:successfully[ \t]+)?(?:credited|posted|refunded))[ \t]+(?:back[ \t]+)?(?:to|into)[ \t]+your[ \t]+(?:(?:credit|debit)[ \t]+)?(?:card|account)\b|(تم[ \t]+استرداد[ \t]+(?:ال)?مبلغ)[ \t]+(?:الي|في)[ \t]+(?:بطاقتك|حسابك))(?:[ \t]*[.!](?=\s|$)|[ \t]*\r?\n|[ \t]*$)/i;
/**
 * Saudi notices that quote money which never reached the user's cash
 * (post-fold). Both were posted as real rows:
 *   - points added to a card's cashback WALLET ("تم اضافه 7.59 ريال الي محفظه
 *     الاسترجاع النقدي") — redeemable later; the redemption is the movement,
 *     and it arrives as its own "الي رصيد بطاقتك" credit;
 *   - a brokerage's share-purchase confirmation ("تم تنفيذ عمليه شراء <company>
 *     لمحفظتك ... لعدد 3 سهم") — an investment-portfolio trade, not shopping
 *     and not a bank movement of its own.
 */
const AR_CASHBACK_WALLET_CREDIT_RE = /(?:الي|في)[ \t]+محفظه[ \t]+(?:ال)?استرجاع[ \t]+(?:ال)?نقدي/;
// Only the brokerage's own execution confirmation ("تم تنفيذ عمليه شراء|بيع"):
// "تم خصم مبلغ ... من حسابك ... لشراء اسهم" is the bank account's real debit.
const AR_SHARE_TRADE_RE = /تم[ \t]+تنفيذ[ \t]+عمليه[ \t]+(?:شراء|بيع)[\s\S]{0,160}?لمحفظتك[\s\S]{0,240}?لعدد[ \t]+[\d,]+[ \t]+(?:ال)?(?:سهم|اسهم)(?![ء-ي])/;
/**
 * The first line of an OUTGOING transfer whose destination is the user's own
 * account: "حواله صادره لحسابك الاستثماري ...", "حواله صادره: بين حساباتك".
 * "لحسابك" alone is CREDIT_CLAUSE_RE's money-arriving clause, which booked
 * this own-account move as business INCOME. Same convention as the English
 * own-account moves: an expense row carrying transferHint, titled
 * "Own account transfer", so it is excluded from spending and can pair.
 */
const AR_OWN_ACCOUNT_OUTGOING_RE =
  /^حواله[ \t]+(?:(?:محليه|داخليه)[ \t]+)?صادره[ \t]*:?[ \t]*(?:بين[ \t]+حساباتك|ل?حسابك)(?![ء-ي])/;
/** "تم تحويل 500.00 ر.س إلى حصالتك", "تم إيداع … في حصالة السفر": a savings jar of the user's own (STC Bank, D360, barq). */
const AR_OWN_JAR_RE = /(?:تم[ \t]+(?:تحويل|نقل|ايداع|اضافه|سحب)|حولت|نقلت|اضفت)[^\n]{0,60}?(?:الي|في|من)[ \t]+(?:ال)?حصال(?:ه|ت[كي])(?![ء-ي])/;
/**
 * A usage note under a government-support deposit ("حساب المواطن"): "يمكن
 * استخدامه في نقاط البيع ودفع الفواتير وسحب من مكائن المصرف" — it CAN BE USED
 * at points of sale, for bills and withdrawals. Capability, not a movement:
 * its withdrawal word turned the deposit into an expense titled with the ATM.
 * /g: only ever used by blank().
 */
const AR_USAGE_NOTE_RE = /(?:^|\n)[ \t]*يمكن[ \t]+استخدامه[ \t]+في[^\n]*/g;
/**
 * The value of a labelled Arabic destination field ("الي:BARQ SAFE AND
 * DEPOSIT CLIENT MONEY") is a beneficiary's NAME. Its words are free text, and
 * "DEPOSIT" in it made an outgoing transfer income. Blanked for the direction
 * words only. /g: only ever used by blank().
 */
const AR_DESTINATION_FIELD_VALUE_RE = /(?<=(?:^|\n)[ \t]*الي[ \t]*:)[^\n]*/g;
/**
 * SAIB's local-transfer alert names no direction word: heading "حواله محليه"
 * on its own line, then the user's own masked account as the source
 * ("منX7001") and a labelled beneficiary. A masked source account is the
 * user's: money leaving. An incoming transfer names itself ("حواله محليه
 * وارده") and is not this heading.
 */
// The beneficiary must be a NAME: a masked "الي: XXX7001" is the user's own
// account receiving money, and the masked source is then someone else's.
const AR_UNLABELLED_LOCAL_TRANSFER_OUT_RE =
  /^حواله[ \t]+محليه[ \t]*\r?\n(?=(?:[\s\S]*\n)?من[ \t]*:?[ \t]*[x*•]+\d{3,4}[ \t]*\r?\n)(?=(?:[\s\S]*\n)?الي[ \t]*:(?![ \t]*[x*•]+\d)[ \t]*[^\s\d])/i;
/**
 * Saudi headings that state direction and nothing else, each the WHOLE first
 * line of the alert (a sentence mentioning "incoming transfer" is not one):
 *   STC Bank  — "Internal incoming transfer", "Inward transfer (SARIE)",
 *               "Internal outward transfer", "Outward transfer (SARIE)"
 *   Al Rajhi  — "PoS By:4471;mada Amount:SAR 64 At:..." (legacy English)
 * None of them carried a word the direction lists know, so every one was
 * dropped. Refusals and code challenges are suppressed before these are read.
 */
const SA_TRANSFER_IN_HEADING_RE =
  /^(?:internal[ \t]+)?(?:incoming|inward)[ \t]+transfer(?:[ \t]*\(sarie\))?[ \t]*\r?\n/i;
const SA_TRANSFER_OUT_HEADING_RE =
  /^(?:internal[ \t]+)?(?:outward|outgoing)[ \t]+transfer(?:[ \t]*\(sarie\))?[ \t]*\r?\n/i;
const SA_POS_BY_HEADING_RE = /^pos[ \t]+by[ \t]*:[ \t]*\d{4}\b/i;
/**
 * A PURCHASE-REFUND heading on a field-list alert: "Purchase Refund Amount:
 * 46.20 SAR At: ...", "PoS Purchase Refund By:4417;mada Amount: ...", and the
 * Arabic "استرجاع شراء بـ88.40 SAR" (purchase return). The heading names no
 * destination, so REFUND_RE missed it and the "purchase" noun booked the
 * refund as NEW spending. Used for direction only — deliberately not part of
 * REFUND_RE, whose settled-refund reading may outrank pending vocabulary.
 * Declined/failed refunds are refused before direction is ever read.
 *
 * The Arabic alternative is "استرجاع" only: an "استرداد شراء" heading is
 * AR_PURCHASE_REFUND_HEADER_RE's, which is first-line-only and carries the
 * pending/request guards (AR_PURCHASE_REFUND_NOTICE_RE). Matching it anywhere
 * here would let "طلب استرداد شراء ... قيد المعالجه" bypass them.
 */
// FIRST LINE ONLY (no m flag): "No purchase refund for gift cards", "لطلب
// استرجاع شراء اتصل …" and a "سياسة استرجاع مشتريات" footer under a real
// purchase are help text, and booked those purchases as income. A heading
// that does open the alert gets the same request/pending/future guards as
// the "استرداد" heading (AR_PURCHASE_REFUND_NOTICE_RE in parseSmsInner).
const REFUND_HEADING_RE =
  /^\s*(?:(?:pos|online|card)\s+)?purchase\s+refund\b(?!\s+(?:request|policy|claim))|^\s*استرجاع\s+(?:عمليه\s+)?(?:شراء|مشتريات)(?![؀-ۿ])/i;
/**
 * A first line that is a purchase-refund REQUEST or FORECAST ("طلب استرجاع
 * شراء …", "سيتم استرداد شراء …"): no money has come back yet, and the purchase
 * word in it is the purchase being refunded, so neither income nor a new
 * expense. Refused.
 */
const AR_REFUND_NOTICE_HEADING_RE =
  /^\s*(?:طلب|سيتم)\s+(?:ال)?(?:استرجاع|استرداد)\s+(?:عمليه\s+)?(?:شراء|مشتريات)(?![؀-ۿ])/;
/** "تم استلام طلب استرجاع|استرداد …" anywhere: a received refund REQUEST, not money. */
const AR_REFUND_REQUEST_RECEIVED_RE = /تم\s+استلام\s+طلب(?:ك)?\s+(?:ال)?(?:استرجاع|استرداد)/;
const PROMO_RE =
  /cashback|voucher|promo|discount|t&cs?\b|terms apply|conditions apply|shop now|hurry|limited time|congratulations|you (?:could|can) win|opt-?out|\bdnd\d*\b|bit\.ly|wa\.me|tinyurl|payment plan|bonus|rewards? (?:on|program|draw)|earn \d+x|\boff (?:on )?your (?:next|first)\b|https?:\/\//i;
/**
 * AN OFFER SENTENCE, taken out of the payee grammar's way.
 *
 * MERCHANT_RE reads the whole body and extractMerchant returns the FIRST
 * "at/to/from" clause that survives its filters — and on a multi-line card
 * alert the real descriptor line carries no preposition at all, so the payee
 * grammar never sees it. Any promotional clause later in the message therefore
 * wins outright, and the ones banks actually append all name a brand:
 *
 *   "…OFF PRICE GENERAL TRAD SHARJAH ARE… Enjoy 10% Cashback at Carrefour."
 *     -> merchant "Carrefour", category groceries — a Sharjah trader's AED 267
 *        filed against a supermarket it has nothing to do with;
 *   "…Get up to 30% off at Noon.com with your card."  -> merchant "30% Off At Noon";
 *   "…for Salik on 11-02-2025… Redeem points at Sharaf DG." -> merchant "Sharaf Dg",
 *        beating a payee the fixtures pin.
 *
 * Blanked exactly the way CONTACT_FOOTER_RE is, and length-preserving for the
 * same reason: every other offset into the body stays valid.
 *
 * THE TRIGGER IS THE OFFER, NEVER THE NOUN. "cashback" on its own may not
 * qualify — it is the NAME of a UAE card product, and "Your Cashback Card 1234
 * purchase AED 89.50 at CARREFOUR" is a real purchase whose payee sits in the
 * same sentence. So a percentage only counts beside an offer word, or after an
 * offer verb; that also keeps "VAT @5% on toll transactions" out, which is a
 * real sentence carrying a real payee.
 *
 * The sentence boundary is a full stop that is NOT followed by a digit or a
 * space. A decimal point is always followed by a digit ("AED 267.00"), a
 * sentence end by a space or nothing, and a domain dot by a letter — so the
 * clause can span "Noon.com" without ever swallowing an amount or reaching
 * back into the posting sentence in front of it.
 */
const PROMO_SENTENCE_CHAR = String.raw`(?:[^.\n]|\.(?![\d\s]))`;
const PROMO_SENTENCE_RE = new RegExp(
  `${PROMO_SENTENCE_CHAR}*(?:` +
    String.raw`\d{1,3}\s*%\s*(?:off|cash\s?back|back|discount|interest|instal?ments?)` +
    `|(?:enjoy|get|save|earn|avail|grab|book|shop|redeem|flat|extra|exclusive|up\\s+to)\\b${PROMO_SENTENCE_CHAR}{0,40}?\\d{1,3}\\s*%` +
    `|\\bredeem\\b${PROMO_SENTENCE_CHAR}{0,40}?\\bpoints?\\b` +
    `|\\b(?:pay|manage)\\b${PROMO_SENTENCE_CHAR}{0,48}?\\b(?:utility|electricity|water|telecom|internet)\\s+bills?\\b${PROMO_SENTENCE_CHAR}{0,32}?\\b(?:app|online)\\b` +
    String.raw`|\bt&cs?\b|\bconditions\s+apply\b|\bterms\s+apply\b` +
    `)${PROMO_SENTENCE_CHAR}*`,
  'gi',
);
// Every promotional alternative above requires one of these tokens. Ordinary
// posted alerts can skip the unanchored sentence scan and its backtracking.
// Keep this test a superset: it only selects when to run the unchanged grammar.
const PROMO_SENTENCE_TRIGGER_RE =
  /%|\bredeem\b|\b(?:pay|manage)\b|\bt&cs?\b|\bconditions\s+apply\b|\bterms\s+apply\b/i;
/**
 * Evidence that money ACTUALLY moved — banks append promo footers to real
 * alerts ("...Avl Bal AED 5,376. 0% instalments... bit.ly/..."), so promo
 * markers alone must not discard a message that shows a transaction.
 *
 * The bare verbs matter as much as the long forms: PROMO_RE matches
 * "cashback", which is the NAME of the user's own card product, and requiring
 * "purchase of" meant "Your Cashback Card 1234 purchase AED 89.50 at
 * CARREFOUR" was deleted outright. A loyalty footer must never be able to
 * erase a real purchase. "purchase" still needs a figure or a card beside it —
 * on its own it is just as likely to be the OFFER of one ("Complete your first
 * purchase using your e& money card and get AED 15 cashback").
 */
// Two spellings of the same evidence were missing, and their absence DELETED
// real purchases rather than mislabelling them. `available limit` is the
// headroom every credit-card alert quotes — the list had "available balance"
// and "available credit" but not this one — and a bare `Balance AED 9774.87`
// on its own line is the balance footer of the largest family in the real
// corpus (the multi-line block: #6, #13, #42, #44, #101, #102, #108, #137).
// A "5% cashback at ENOC stations" footer on either shape trips PROMO_RE, and
// with no evidence to answer it the whole AED 10.00 purchase was discarded.
//
// The bare balance is LINE-ANCHORED on purpose: a loose `balance` appears in
// marketing all the time ("maintain a balance of AED 5,000 and get…"), and
// loosening it here would hand every such offer a licence to import.
const TXN_EVIDENCE_RE =
  /purchase (?:of|amount)|purchase\s+(?:aed|dhs?|sar)\b|\d{4}\s+purchase\b|was used for|\bused (?:for|at|on)\b|\bspent\b|\bdebited\b|\bdeducted\b|has\s+been\s+(?:debited|deducted|credited|received)|debited from|deducted from|credited to|withdraw|avl\.?\s*(?:bal|cr|limit)|available (?:balance|credit|limit)|(?:^|\n)\s*bal(?:ance)?\s+(?:aed|dhs?|sar)\b|bill amount|payment due|due (?:on|by|date)|pay by/i;

/**
 * The SHAPE of a posted transaction, as opposed to a word that happens to
 * appear in the body. TXN_EVIDENCE_RE above is deliberately loose — its job is
 * only to stop a PROMO footer deleting a real alert — and a bare "spent" or
 * "debited" is far too weak to overrule a suppression rule.
 *
 * This one names the CLAUSE: money that moved, in a sentence that says so.
 * "You spent AED 4,320.00 this month with your ADCB Credit Card" carries the
 * verb and a card and a figure, and is still a marketing summary, which is why
 * a summary is recognised by its own shape (SPEND_SUMMARY_RE) rather than by
 * failing this test.
 */
// The clauses on the second line are a FLOOR, not a whitelist of sentence
// shapes. Every one of them is a shape the rest of the parser already reads as
// a posting, and each was missing here — so a refund ("AED 350.00 refunded to
// your Credit Card 4110 by NOON"), an outgoing transfer, and a terse
// field-list alert ("Transaction alert: AED 89.50, CARREFOUR, Debit Card 1234,
// 31/07/2026") all scored as having NO evidence and were deleted by a security
// footer. A deleted refund is money the ledger keeps counting as spent.
const POSTED_CLAUSE_RE =
  /\b(?:purchase|transaction|payment|withdrawal|transfer|debit)\s+of\b|\b(?:has|have)\s+been\s+(?:successfully\s+)?(?:debited|deducted|credited|charged|paid|posted|processed|made|used|reversed|refunded)\b|\bwas\s+(?:successfully\s+)?(?:used|debited|deducted|charged|made|posted|processed|paid|spent)\b|\b(?:spent|debited|deducted|withdrawn|charged|paid|purchase)\s+(?:at|from|on|to|via|using|with)\b|\bavl\.?\s*(?:bal|balance|cr|limit)\b|\bavailable\s+(?:balance|limit|credit)\b|\b(?:refunded|reversed|credited|transferred|remitted|deposited)\s+(?:back\s+)?(?:to|from|into)\b|\b(?:transaction|txn|purchase|payment|card|debit|credit)\s+alerts?\b|\bnew\s+bal(?:ance)?\b|شراء بمبلغ|تم شراء|تم خصم|تم الخصم|تم سحب|تم دفع|تم الدفع|تم استرداد/i;

/**
 * SUPPRESSION MUST NEVER BEAT EVIDENCE.
 *
 * A body carrying an AMOUNT, a CARD or ACCOUNT, and a transaction clause is a
 * posting — whatever else it also contains. This is the gate every
 * boilerplate-shaped suppression rule has to pass before it is allowed to
 * delete a message, so that "do not disclose your PIN" and "3D Secure" go back
 * to being what they are: a footer on a real purchase.
 */
function hasPostedEvidence(raw: string, card: ParsedCard | null): boolean {
  if (amountWithFx(raw) === null) return false;
  if (!card) {
    // A settled refund can omit the masked card/account identity entirely:
    // "Purchase amount of AED X at Y on your Debit Card has been refunded..."
    // Requiring digits here drops a real credit even though the message gives a
    // final amount, merchant and settled refund verb. Keep this narrow to the
    // strong refund grammar so an offer mentioning refunds cannot self-admit.
    if (
      REFUND_RE.test(raw) &&
      (!!extractMerchant(raw, MERCHANT_RE) || !!extractArabicMerchant(raw, raw))
    ) {
      return true;
    }
    if (STRONG_SENDERLESS_POSTING_RE.test(raw)) {
      return true;
    }
    // A completed transfer remains money moved when the source is too masked
    // to identify. Do not make an invented four-digit prefix its admission
    // ticket; pending requests still fail the shared non-posting classifier.
    return extractOutgoingTransferParties(raw) !== null &&
      /\bfunds?\s+transfer\s+request\b(?:[^.\n]|\.\d)*?\b(?:has\s+been|was)\s+(?:successfully\s+)?(?:processed|completed)\b/i.test(raw);
  }
  if (POSTED_CLAUSE_RE.test(raw)) return true;
  // A field-list alert carries an amount, a card, a merchant and a date, and
  // no verb at all — the parser reads it as a purchase everywhere else, so the
  // gate must not apply a stricter standard than the code path it guards.
  return !!extractMerchant(raw, MERCHANT_RE) || !!extractArabicMerchant(raw, raw);
}

/**
 * A monthly SPEND SUMMARY is marketing about the ledger, not an entry in it.
 * "You spent AED 4,320.00 this month with your ADCB Credit Card" fabricated a
 * AED 4,320 purchase that never happened — every dirham of it was already on
 * the ledger, one real transaction at a time.
 *
 * What makes it a summary is that the figure is qualified by a REPORTING
 * PERIOD: no posted-transaction alert has ever said "this month" about the
 * amount it is reporting. It is still gated on the message naming no merchant,
 * so a bank that appends a spend-to-date footer to a real purchase keeps the
 * purchase.
 */
// The gap tolerates a decimal point but not a sentence end: `[^.\n]` alone
// could not cross "AED 4,320.00", so the rule never fired on the one message
// it was written for.
//
// A REPORTING PERIOD is a reporting period whether it is spelled "this month",
// "in the last 30 days" or "year to date". Covering only the first spelling
// left the sibling shapes fabricating the same AED 4,320 purchase.
const REPORTING_PERIOD = String.raw`(?:(?:this|last|current|past)\s+(?:month|week|year|quarter|billing\s+(?:cycle|period))|(?:in|over|during|for)\s+the\s+(?:last|past)\s+\d{1,3}\s+(?:days?|weeks?|months?)|(?:year|month|week|quarter)[\s-]?to[\s-]?date|to\s+date\b|so\s+far\s+this\s+(?:month|week|year))`;
const SPEND_SUMMARY_RE = new RegExp(
  String.raw`\bspent\b(?:[^.\n]|\.\d){0,60}?\b${REPORTING_PERIOD}` +
    String.raw`|\bso\s+far\s+this\s+(?:month|week|year)\b|\b(?:total|monthly|weekly|yearly)\s+spend(?:ing|s)?\b|\bspend(?:ing)?\s+(?:summary|breakdown|report|insights?|analysis)\b|\byour\s+(?:month|week)\s+in\s+review\b|انفقت خلال هذا الشهر|ملخص الانفاق`,
  'i',
);

/**
 * AN OFFER QUOTES A HYPOTHETICAL FIGURE.
 *
 * "Enjoy 0% instalment plans on purchases above AED 1,000.00 with your Mashreq
 * card" fabricated a AED 1,000 purchase, and "Offer: Purchase of AED 250.00 at
 * any store earns you double points" fabricated a AED 250 one. A threshold to
 * qualify for and a price at NO PARTICULAR SHOP are not postings: there is no
 * card, no merchant and no posting verb behind them.
 *
 * Gated on hasPostedEvidence all the same, so a bank that staples an offer to
 * a real alert keeps the transaction.
 */
// A DISCOUNT CEILING is not a purchase. "Get AED 100.00 off your next purchase
// at NOON with your ADCB card" booked a AED 100 expense at Noon — the figure is
// the most the user might SAVE, and the purchase is explicitly a future one.
//
// A LOYALTY RATE AND A QUALIFYING THRESHOLD are not purchases either, and the
// real inbox is full of them: "Savour exquisite Indian delicacies at Gazebo and
// earn 2 bonus TPs for every AED 1 spent" booked AED 1.00 at "Gazebo And Earn 2
// Bonus Tps", and "Get up to 10X Shukrans on AED150 spent" booked AED 150.00 at
// "10x Shukrans". Neither dirham exists.
//
// THE WORD "SPENT" CANNOT BE THE DISCRIMINATOR — it is the commonest posting
// verb in the UAE ("AED 89.50 spent at CARREFOUR"). What separates them is the
// GRAMMAR AROUND the figure:
//   - "for/on/per EVERY AED 1" is a RATE — a conversion factor, not a sum. A
//     posting never quantifies "every" dirham.
//   - "on AED150 spent" puts the amount behind a preposition as the CONDITION
//     to qualify; a posting makes the amount the subject ("AED 150.00 spent
//     at ..."), which is why the preposition is required here and why "spent
//     at" is untouched.
//   - "up to 10X" is a MULTIPLIER on a reward, not money.
// All of it stays behind the hasPostedEvidence gate below, so a bank that
// staples a rewards line to a real card alert keeps the transaction.
const OFFER_RE =
  /^\s*(?:(?:offer|promo(?:tion)?|deal)\s*[:!-]|عرض\b)|\bpurchases?\s+(?:above|over|worth|starting\s+(?:at|from))\s+(?:aed|dhs|sar)\b|\bat\s+any\s+(?:store|shop|merchant|outlet|retailer|branch)\b|\bon\s+purchases\s+(?:above|over)\b|\boff\s+your\s+(?:next|first)\b|\b(?:aed|dhs|sar)\s*[\d,]+(?:\.\d{1,2})?\s+off\b|\bup\s+to\s+(?:aed|dhs|sar)\s*[\d,]+(?:\.\d{1,2})?\s+(?:off|cashback|back)\b|\b(?:for|on|per)\s+(?:every|each)\s+(?:aed|dhs|sar)\s*[\d,]+(?:\.\d{1,2})?\b|\b(?:on|for)\s+(?:aed|dhs|sar)\s*[\d,]+(?:\.\d{1,2})?\s+spent\b|\bup\s+to\s+\d{1,3}\s*x\b|\beach\s+of\s+[\d,]+(?:\.\d{1,2})?\s*(?:aed|dhs|sar)\b/i;
// JavaScript's `\b` is ASCII-only, so Arabic word boundaries have to be
// expressed explicitly. A message that starts with "offer" is advertising,
// even when it quotes a salary or purchase amount.
const ARABIC_OFFER_RE = /^\s*عرض(?:\s|$)/u;

/**
 * Closed marketing shapes that can contain every ingredient of a purchase
 * alert — amount, card vocabulary, a merchant/brand and even the word "spent"
 * — while still describing only a promotion.
 *
 * These are intentionally NOT folded into OFFER_RE's posted-evidence gate. A
 * loyalty rate such as "earn 2 points for every AED 1 spent" can make the loose
 * posted evidence test true even though no AED 1 transaction happened. The
 * caller therefore gates these on SETTLED_MOVEMENT_RE instead: an actual
 * debit/charge in the same message always wins.
 */
const ARABIC_MARKETING_RE =
  /عرض|عروض|هديه|احصل\s+علي\s+(?:استرداد|استرجاع)\s+نقدي|لا\s+تفوت|تسوق\s+لدي|اشترك|للاشتراك|لعدم\s+استلام[^.\n]{0,40}الرسائل|قد\s+تربح|فرصه\s+(?:ربح|للفوز)|اربح|السحب\s+الكبير|اول\s+يوم\s+اشتراك\s+مجاني/i;
/** "احصل على خصم …", "خصم 20% على مشترياتك القادمة": the offer's own sentence. "خصم" is also "deducted", so it
 *  is taken out before anything is asked about the rest of the message. */
const ARABIC_NEXT_ORDER_RE =
  /احصل\s+علي\s+خصم[^.\n]*|خصم[^.\n]{0,48}(?:طلبك|شراءك|شرائك|مشترياتك|(?:عمليه\s+)?الشراء)\s+(?:ال)?(?:قادم|تالي|اول)[^.\n]*/i;
// A monthly bill can carry a marketing sentence underneath it. The bill is
// still an obligation, so its explicit total/deadline structure outranks any
// offer vocabulary in the footer.
const ARABIC_MONTHLY_BILL_RE =
  /فاتورتك\s+لشهر[\s\S]{0,220}?اجمالي\s+المبلغ\s+المستحق\s+دفعه\s+قبل\s+تاريخ/i;
const REWARD_RATE_RE =
  /\b(?:earn|get)\b[^.\n]{0,40}?\b(?:points?|touchpoints?|rewards?|miles?|tps?)\b[^.\n]{0,48}?\b(?:for|per)\s+(?:every\s+|each\s+)?(?:(?:aed|dhs?|sar)\s*[\d,.]+|[\d,.]+\s*(?:aed|dhs?|sar)\b)(?:\s+spent\b)?/i;
const PERCENT_PURCHASE_OFFER_RE =
  /\b(?:get|enjoy|save|avail|grab|extra|flat|up\s+to)\b[^.\n]{0,32}?\b\d{1,3}\s*%[^.\n]{0,64}?\bon\b[^.\n]{0,28}?\bpurchases?\b[^.\n]{0,28}?\b(?:aed|dhs?|sar)\b/i;
const MOBILE_CREDIT_CAMPAIGN_RE =
  /\b(?:participate|enter|join)\b[^.\n]{0,80}\b(?:offer|draw|prize|promotion|campaign)\b|\b(?:bonus|free)\b[^.\n]{0,60}\bmobile\s+credit\b|\bget\s+(?:up\s+to\s+)?(?:aed|dhs?|sar)\s*[\d,.]+\s+of\s+mobile\s+credit\b/i;
const FUTURE_PURCHASE_THRESHOLD_RE =
  /\b(?:spend|pay)\s+(?:aed|dhs?|sar)\s*[\d,.]+\s+(?:on|for)\s+(?:your\s+)?(?:next|first)\s+purchase\b|\b(?:next|first)\s+purchase\s+(?:of|worth)\s+(?:aed|dhs?|sar)\s*[\d,.]+\b|\b(?:get|receive|win)\s+(?:aed|dhs?|sar)\s*[\d,.]+\s+(?:back\s+)?on\s+(?:every|each|your)\s+purchases?\s+(?:of|worth)\s+(?:aed|dhs?|sar)\s*[\d,.]+\b/i;
const PURCHASE_THRESHOLD_OFFER_RE =
  /\b(?:on|for)\s+(?:a|any|your)\s+purchases?\s+of\s+(?:aed|dhs?|sar)\s*[\d,.]+\s+(?:or\s+more|and\s+(?:above|over)|minimum)\b/i;
const CONTEST_MARKETING_RE =
  /\b(?:chance|opportunity)\s+to\s+win\b|\bcash\s+prize\b|\b(?:entry|entries)\s+(?:to|into)\s+(?:the\s+)?(?:draw|raffle)\b|\bevery\s+(?:aed|dhs?|sar)\s*[\d,.]+\s+spent\b[^.\n]{0,60}\b(?:entry|entries|draw|raffle)\b/i;
const FINANCIAL_SALES_RE =
  /\bwe\s+offer\b[\s\S]{0,180}\b(?:personal\s+(?:loans?|finance)|credit\s+cards?|mortgages?|auto\s+finance)\b/i;
const APPLICATION_PURCHASE_OFFER_RE =
  /\bapply\b[\s\S]{0,180}\b\d{1,3}\s*%[\s\S]{0,120}\b\d{1,3}\s+months?\b[\s\S]{0,180}\bpurchases?\b|\bapply\b[\s\S]{0,180}\bpurchases?\b[\s\S]{0,180}\b\d{1,3}\s*%[\s\S]{0,120}\b\d{1,3}\s+months?\b/i;

/**
 * A FUTURE OR SCHEDULED EVENT HAS NOT MOVED ANY MONEY — and the bank sends the
 * real alert when it does, so posting it now counts it twice.
 *
 * "Your salary of AED 15,000.00 will be credited on 25 Aug", "A payment of AED
 * 1,000.00 is scheduled from your account 1234 tomorrow" and "Loan instalment
 * of AED 2,500.00 will be deducted from account 1234 on 05 Aug" were all
 * booked today, and every one of them arrives again as a real debit or credit.
 *
 * Anchored, not blanket: the modal has to GOVERN the money verb, and a message
 * that also states the money already moved keeps its row (a real posting with
 * a "the next instalment will be deducted on 05 Sep" footer is common).
 */
/**
 * A schedule states its own tense: nothing has been posted yet.
 *
 * Only the VERBAL forms are here. "Your scheduled payment of AED 1,000.00 has
 * been processed" uses "scheduled" as an adjective for a standing instruction
 * that just RAN, and treating the adjective as a schedule deleted the posting.
 */
const SCHEDULED_CLAUSE_RE =
  /\b(?:is|are|has\s+been|have\s+been|will\s+be)\s+scheduled\b(?:[^.\n]|\.\d)*/gi;
// "apply"/"applies" is the INTRANSITIVE form of the same forecast, and it is
// how a fee is announced rather than charged: "An overlimit fee of AED288.75
// will apply for usage exceeding credit limit". Every other verb here is
// listed twice, once as a participle ("will be charged") and once bare ("will
// charge"); this one only ever appears bare, because a fee applies, it is not
// applied by anyone. Without it six real overlimit WARNINGS booked AED 288.75
// each — AED 1,732.50 of spending that never happened.
//
// Arabic says "will" in more ways than سيتم: "سنخصم", "سوف نخصم", and in the Gulf and Egypt "راح ينخصم", "بنخصم 118.25 ر.س
// يوم 19 أكتوبر", "هيتم خصم". Done is "تم خصم", "خصمنا", "انخصم", which none of these can match.
const FUTURE_CLAUSE_RE =
  /\b(?:will|shall|would|going\s+to)\s+(?:not\s+)?(?:be\s+)?(?:auto[\s-]?)?(?:debited|deducted|credited|deposited|received|remitted|refunded|reversed|charged|applied|applicable|paid|posted|processed|collected|taken|transferred|withdrawn|deposit|receive|remit|refund|reverse|deduct|debit|charge|credit|apply|applies)\b(?:[^.\n]|\.\d)*|\bgets?\s+(?:auto(?:matically\s+|[\s-]*))?(?:debited|deducted|charged)\b(?:[^.\n]|\.\d)*|\bscheduled\s+(?:for|on|to\s+be)\b(?:[^.\n]|\.\d)*|سيتم\s+(?:خصم|اضافه|ايداع|تحويل|دفع|سداد)(?:[^.\n]|\.\d)*|(?<![ء-ي])(?:(?:سيتم|سوف\s+يتم|را?ح\s+يتم|[بهح]يتم)\s+(?:(?:تلقا[يئ]يا|اليا|اوتوماتيكيا|غدا|قريبا|لاحقا|شهريا)\s+)?(?:ال)?(?:خصم|سحب|حسم|استقطاع|اقتطاع)|(?:سوف|را?ح)\s+[نيت]ن?(?:خصم|سحب|حسم|قتطع|ستقطع)(?:ه|ها)?|[سبهح][نيت]ن?(?:خصم|سحب|حسم|قتطع|ستقطع)(?:ه|ها)?)(?![ء-ي])(?:[^.\n]|\.\d)*/gi;
/**
 * Tense evidence that the money ALREADY moved. A future or scheduled clause
 * sitting beside one of these is a footer on a real posting, not a forecast.
 */
// A PERCENTAGE IN FRONT OF "available limit" MAKES IT HEADROOM, NOT A FIGURE.
//
// "available balance"/"available limit" is in here because a bank quoting one
// is quoting the state of the account AFTER a posting — it is a figure, and a
// figure is proof the money moved. "Your Credit Card 9837 has less than 20%
// available limit for further usage. An overlimit fee of AED288.75 will apply"
// quotes no such figure: 20% is a PROPORTION of the limit, and the only
// dirham amount in the message is the fee that has not been charged yet.
// Reading that as settlement is what let the future-tense gate be beaten by a
// message whose entire subject is the future.
//
// The lookbehind is the whole discriminator and it is deliberately narrow: no
// posted alert has ever written "% available balance".
const SETTLED_TENSE_RE =
  /\b(?:has|have|had)\s+been\s+(?:successfully\s+)?(?:debited|deducted|credited|charged|paid|posted|processed|made|used|reversed|refunded|received|withdrawn|transferred|spent|blocked)\b|\bwas\s+(?:successfully\s+)?(?:debited|deducted|credited|charged|paid|spent|used|made|posted|processed|withdrawn|transferred|reversed|refunded)\b|\bwere\s+(?:debited|credited|charged|deducted)\b|\b(?:spent|debited|deducted|withdrawn|charged|purchased)\s+(?:at|from|on|via|using|with)\b|\bavl\.?\s*(?:bal|balance|cr|limit)\b|(?<!%\s)\bavailable\s+(?:balance|limit|credit)\b|\bnew\s+bal(?:ance)?\b|تم خصم|تم الخصم|تم شراء|تم سحب/i;

/**
 * Evidence that a MONEY MOVEMENT already happened, deliberately excluding an
 * available-balance/limit snapshot. A snapshot can accompany a forecast just
 * as easily as a posting, so it must never rescue a future salary, payout,
 * refund, fee or card payment after that future clause is removed.
 *
 * SETTLED_TENSE_RE remains broader for its existing statement/offer guards;
 * this narrower contract is only for deciding whether a separate future
 * clause is harmless footer text beside a real transaction.
 */
const SETTLED_MOVEMENT_RE =
  /\b(?:has|have|had)\s+been\s+(?:successfully\s+)?(?:debited|deducted|credited|charged|paid|posted|processed|made|used|reversed|refunded|received|withdrawn|transferred|spent|blocked)\b|\bwas\s+(?:successfully\s+)?(?:debited|deducted|credited|charged|paid|spent|used|made|posted|processed|withdrawn|transferred|reversed|refunded)\b|\bwere\s+(?:debited|credited|charged|deducted)\b|\b(?:spent|debited|deducted|withdrawn|charged|purchased)\s+(?:at|from|on|via|using|with)\b|\b(?:refunded|reversed|credited|transferred|remitted|deposited)\s+(?:back\s+)?(?:to|from|into)\b|\b(?:transaction|payment|transfer|purchase|withdrawal)\b[^.\n]{0,80}\b(?:completed|successful|succeeded|posted|processed)\b|تم خصم|تم الخصم|تم شراء|تم سحب|تم دفع|تم الدفع|تم استرداد/i;
/**
 * ONE ALERT, TWO MOVEMENTS. "Purchase posted: AED 40 at X. A separate refund
 * of AED 15 from Y was also credited" is two ledger entries; a row can hold
 * one, and posting the first silently drops the second. Only an explicit
 * "separate <movement>" stated as ALREADY DONE counts: two figures alone are
 * the ordinary amount-plus-balance alert, and "the fee will be charged as a
 * separate transaction" is a footer about the future, not a second movement.
 * The SEPARATE clause must state its own figure, and another figure must
 * remain outside it: "a separate transfer was made earlier today" beside an
 * available balance is a note about an earlier alert, not a second movement.
 */
const SEPARATE_MOVEMENT_RE = new RegExp(
  String.raw`\bseparate\s+(?:outgoing\s+|incoming\s+)?(?:refund|purchase|payment|transfer|debit|credit|transaction|withdrawal|charge|deposit|remittance)\b(?:[^.\n]|\.\d){0,80}?\b(?:was|were|has\s+been|have\s+been)\s+(?:also\s+)?(?:credited|debited|posted|charged|refunded|made|processed|completed|executed|transferred)\b` +
    // "وتم تنفيذ تحويل صادر منفصل بمبلغ AED 250" — (و)تم (done), never
    // سيتم (will be). The trailing بمبلغ figure belongs to the clause.
    `|(?<![${AR_LETTER}])و?تم\\s+(?:[${AR_LETTER}]+\\s+){0,2}(?:تحويل|حواله|عمليه|شراء|سحب|دفعه|خصم|ايداع)(?:\\s+[${AR_LETTER}]+){0,2}\\s+منفصله?(?![${AR_LETTER}])` +
    `(?:\\s+(?:بمبلغ|بقيمه)\\s+(?:[A-Z]{3}\\s*)?\\d[\\d,]*(?:\\.\\d+)?(?:\\s*(?:[A-Z]{3}|درهم|ريال))?)?`,
  'i',
);
/**
 * An alert whose AMOUNT field offers two candidates in the SAME currency for
 * one movement, or which says its corrected/revised amount is unconfirmed or
 * pending, does not establish what was charged. "USD 27.23 or AED 100.00" is
 * one charge in two currencies; a prize "AED X or AED Y" has no amount label.
 */
const AMBIGUOUS_AMOUNT_RE =
  /\bamount\s*:?\s*(AED|SAR|USD|EUR|GBP|QAR|KWD|BHD|OMR|Dhs?)\s*\d[\d,]*(?:\.\d+)?\s+or\s+\1\s*\d|\b(?:corrected|amended|revised)\s+(?:transaction\s+)?amount\b(?:[^.\n]|\.\d){0,40}?\b(?:not\s+(?:yet\s+)?(?:been\s+)?confirmed|unconfirmed|to\s+be\s+confirmed|pending|awaiting)\b/i;
/** A money figure. Non-global on purpose: it is only ever `.test()`ed. */
const MONEY_FIGURE_RE = /\b(?:[A-Z]{3}|Dhs?)\s*\d|\d(?:[\d,]*\.?\d*)\s*(?:[A-Z]{3}\b|Dhs?\b|درهم|ريال)/;
/** One movement stated as done in Arabic — a posted clause, not a notice. */
const AR_SETTLED_VERB_RE = new RegExp(
  // Definite forms too: تم الشراء / تم السحب / تم التحويل / تم السداد. And a
  // body that OPENS with the debit noun and its figure ("الخصم 100.00 درهم")
  // is the bank stating the debit, not a status.
  `(?<![${AR_LETTER}])و?تم\\s+(?:ال)?(?:خصم|شراء|سحب|دفع|تحويل|سداد)|^\\s*(?:ال)?خصم\\s+(?:مبلغ\\s+)?(?:[A-Z]{3}\\s*)?\\d`,
);
/**
 * "تمت" (it was completed). Vetoes only the قيد/معلقة idioms: an explicit
 * "لم يتم الخصم بعد" after it still says the debit has not happened.
 */
const AR_COMPLETED_RE = new RegExp(`(?<![${AR_LETTER}])و?تمت(?![${AR_LETTER}])`);
const STRONG_SENDERLESS_POSTING_RE =
  /\b(?:transaction|txn|payment|purchase|withdrawal|transfer|debit|credit)\b(?:[^.\n]|\.\d){0,120}?\b(?:amount\s+(?:of|is)|for|of)?\s*(?:[A-Z]{3}|Dhs?)\s*[\d,]+(?:\.\d{1,3})?(?:[^.\n]|\.\d){0,120}?\b(?:has\s+been|was|is)\s+(?:successfully\s+)?(?:paid|completed|processed|posted|debited|credited|charged|refunded|reversed|successful|succeeded)\b|\b(?:[A-Z]{3}|Dhs?)\s*[\d,]+(?:\.\d{1,3})?(?:[^.\n]|\.\d){0,96}?\b(?:has\s+been|was)\s+(?:successfully\s+)?(?:debited|deducted|credited|charged|paid|posted|processed|refunded|reversed|received|withdrawn|transferred)\b/i;
/**
 * Help/FAQ text and available-limit INFORMATION that quote a figure which did
 * not move. Each arm is anchored to the marker that makes the text
 * informational, never to the figure alone:
 *  - a leading "Help:" / "FAQ:" / "Tip:" heading;
 *  - a general statement of processing time ("refunds are usually credited
 *    within 7 working days");
 *  - the Arabic "معلومة:" / "ملاحظة:" (information / note) heading whose figure
 *    IS the available limit ("معلومة: ب 450.00 SR هو الحد المتاح"). A real
 *    purchase that merely ends with its available balance carries no such
 *    heading and is untouched. Post-fold, so ة is ه.
 */
const INFORMATION_ONLY_RE =
  /^\s*(?:help|faq|tip)\s*:|\b(?:refunds?|transfers?|payments?)\s+(?:are|is)\s+(?:usually\s+|normally\s+|typically\s+|generally\s+)?(?:processed|credited|completed|posted|reflected)\s+within\s+\d|(?:^|[^ء-ي])(?:معلومه|ملاحظه)\s*:[^\n]{0,24}?[\d.,]+\s*(?:[A-Za-z]{2,3}\.?\s*)?هو\s+(?:ال)?(?:حد|رصيد)\s+(?:ال)?متاح/i;
/**
 * A returned, bounced or dishonoured cheque is money that did NOT leave the
 * account. It is stated in the perfect tense ("has been returned unpaid"), so
 * the future gate cannot see it and DECLINED_RE never carried the wording.
 */
const RETURNED_UNPAID_RE =
  /\b(?:cheque|check|chq)\b[^\n]{0,60}?\b(?:returned|bounced|dishonou?red|unpaid|not\s+honou?red)\b|\breturned\s+unpaid\b|\bcheque\s+return(?:ed)?\b|شيك مرتجع|شيك معاد/i;
/**
 * A movement explicitly waiting for later processing/clearing. The settled
 * bank credit or debit arrives separately; importing this notice would either
 * double-count it or invent the wrong direction (Quick Cash is a disbursement,
 * not spending at the receiving bank).
 */
const PENDING_PROCESSING_RE =
  /\bquick\s+cash\b(?:[^.\n]|\.\d){0,160}?\bwill\s+be\s+processed\s+within\s+\d{1,3}\s+working\s+days?\b|\bhas\s+been\s+deposited\b(?:[^.\n]|\.\d){0,100}?\bsubject\s+to\s+(?:being\s+)?clear(?:ed|ance)\b|\b(?:cheque|check|chq)\b[^\n]{0,180}?\bsent\s+for\s+clearing\b|\b(?:cheque|check|chq)\b[\s\S]{0,220}?\bdeposit\s+will\s+be\s+confirmed\s+after\s+(?:successful\s+)?(?:cheque\s+)?clearing\b|\b(?:transaction|payment|transfer|purchase|withdrawal|fee|charge|debit|credit)\b(?:[^.\n]|\.\d){0,60}?\b(?:is|remains?)\s+(?:still\s+)?pending(?:\s+(?:processing|clearance|completion|debit|credit))?\b|\bpending\s+(?:debit|credit|posting|processing|clearance|completion)\b/i;
/**
 * The Arabic "still pending" statements, post-fold. قيد alone is a POSTING
 * verb ("تم قيد مبلغ" — an amount was entered), so it only counts in the fixed
 * idioms قيد الانتظار / قيد المعالجة / قيد التنفيذ (awaiting, being processed,
 * being executed). "لم يتم ... بعد" is "has not yet been" debited/paid, and
 * معلقة only when it qualifies the transaction noun itself.
 *
 * Every alternative must QUALIFY THE MOVEMENT inside one clause: the idiom is
 * also how a refund request, a transfer's onward status, or an app footer
 * ("الطلبات قيد التنفيذ") is described beside a debit that did happen. And the
 * caller skips it outright when a settled Arabic verb (AR_SETTLED_VERB_RE) is
 * present, because this is shared evidence that can delete a stored row.
 * The clause class admits "180.00" / "1,000" so a figure does not end it.
 */
// One clause AFTER the transaction noun. It ends at punctuation (a figure's
// "." or "," does not count), at a "و" opening a new clause, and at any other
// noun the idiom could be describing instead: a request, an order, a
// shipment/delivery, a refund, a deposit, a bill payment, the biller or bank.
const AR_OTHER_SUBJECT = `(?:ال)?(?:طلب|طلبات|شحن|شحنه|توصيل|استرداد|ايداع|سداد|مفوتر|بنك)`;
const AR_CLAUSE =
  `(?:(?!\\sو[${AR_LETTER}])(?!(?<![${AR_LETTER}])${AR_OTHER_SUBJECT})(?:[^.\\n,;]|[.,]\\d))`;
const AR_TXN_NOUN = `(?<![${AR_LETTER}])(?:ال)?(?:عمليه|معامله|حركه|شراء|خصم)(?![${AR_LETTER}])`;
/** The قيد/معلقة idioms, qualifying the transaction noun itself. */
const AR_PENDING_IDIOM_RE = new RegExp(
  `${AR_TXN_NOUN}${AR_CLAUSE}{0,60}?\\s*(?<![${AR_LETTER}])قيد\\s+(?:الانتظار|المعالجه|التنفيذ)(?![${AR_LETTER}])` +
    `|(?<![${AR_LETTER}])(?:عمليه|معامله|حركه)(?:\\s+[${AR_LETTER}]+){0,2}\\s+معلقه(?![${AR_LETTER}])`,
);
/** "(و)لم يتم (قيد) الخصم ... بعد" — not yet debited — after the transaction noun. */
const AR_NOT_YET_RE = new RegExp(
  `${AR_TXN_NOUN}${AR_CLAUSE}{0,80}?\\s(?:و)?لم\\s+يتم\\s+(?:قيد\\s+)?(?:الخصم|خصم[${AR_LETTER}]*|الدفع|دفع[${AR_LETTER}]*|القيد)\\s+بعد(?![${AR_LETTER}])`,
);
function arabicPendingPosting(body: string): boolean {
  if (AR_SETTLED_VERB_RE.test(body)) return false;
  return (AR_PENDING_IDIOM_RE.test(body) && !AR_COMPLETED_RE.test(body)) || AR_NOT_YET_RE.test(body);
}
const EXPECTED_FUTURE_MOVEMENT_RE =
  /\b(?:expected|anticipated)\b(?:[^.]|\.\d){0,80}\b(?:salary|payroll|wages|wps|payment|transfer|credit|deposit|refund|reversal|fee|charge|payout|settlement)\b|\b(?:salary|payroll|wages|wps|payment|transfer|credit|deposit|refund|reversal|fee|charge|payout|settlement)\b(?:[^.]|\.\d){0,80}\b(?:expected|anticipated)\b|(?:راتب|مرتب|دفع|تحويل|ايداع)[\s\S]{0,80}متوقع|سيصل[\s\S]{0,80}(?:راتب|مرتب|دفع|تحويل|ايداع)/iu;
// A loyalty "Redemption Request registered successfully ... Amount Paid: AED
// 240.00" is a request, not a posted cash movement.
// FIX4 (CEO 676bbe7a): a dot inside a name ("... at NOON.COM has been received") no longer ends the request clause; it used to
// post "Your refund request for the purchase amount of AED 250.00 at NOON.COM has been received." as a AED 250 purchase.
const REQUEST_RECEIVED_RE =
  /\b(?:(?:payment|transfer|purchase|redemption|refund)\s+request|request\s+for\s+(?:a\s+)?refund)\b(?:[^.]|\.(?=\S)){0,64}\b(?:received|submitted|created|awaiting|pending|registered|being\s+processed|in\s+progress|under\s+(?:review|process(?:ing)?))\b|\b(?:received|submitted|created)\b(?:[^.]|\.(?=\S)){0,48}\b(?:(?:payment|transfer|purchase|refund)\s+request|request\s+for\s+(?:a\s+)?refund)\b|تم\s+استلام\s+طلب\s+(?:سداد|دفع|تحويل)/iu;
const REQUEST_RECEIVED_BLANK_RE = new RegExp(REQUEST_RECEIVED_RE.source, 'giu');
// A request acknowledgement beside a COMPLETED credit ("Your refund request has been received.
// Refund of AED 100.00 from <merchant> has been credited to your card"). REFUND_RE's 40-character
// window cannot span that clause once the merchant is long or contains a dot, and the acknowledgement
// would then win and refuse a credit that already happened. The credit must be completed (auxiliary
// plus credited/refunded/posted), OWNED (your card/account, or the original/same card, account or
// payment method; not a merchant or beneficiary), ACTUAL (no conditional leader such as if/once/when
// before it; not in error, reversed or announced for later) and the requested amount, if the
// acknowledgement states one, must be the credited amount. Review c1379af4.
// OWNED destination: "your ... card/account/wallet/balance/payment method" (up to three words between), or the
// ORIGINAL/SAME card, account or payment method. A bare "your <anything>" is not enough ("your merchant"). Review 87943b58 R2.
const REFUND_OWNED_DESTINATION =
  String.raw`(?:your\b(?:\s+\S+){0,3}?\s+(?:card|account|wallet|balance|payment\s+(?:method|source))\b|the\s+(?:original\s+|same\s+)?(?:card|account|payment\s+(?:method|source))\b)`;
const REFUND_COMPLETED_CREDIT_RE = new RegExp(
  String.raw`(\brefund(?:ed)?\b(?:[^.\n]|\.(?=\S)){0,300}?)\b(?:has|have|had|was|were)\s+(?:been\s+)?(?:successfully\s+)?(?:credited|refunded|posted)\s+(?:back\s+)?(?:to|into|onto)\s+` +
  REFUND_OWNED_DESTINATION, 'gi');
// A leader counts only when it governs the credit: a comma between it and the credit ("After verification,
// the refund ...") ends its scope, while "If the refund ... has been credited" stays refused.
const REFUND_CREDIT_CONDITIONAL_LEAD_RE = /\b(?:if|once|when|whenever|after|until|unless|whether|as\s+soon\s+as)\b/gi;
const governsRefundCredit = (lead: string): boolean => {
  const leaders = [...lead.matchAll(REFUND_CREDIT_CONDITIONAL_LEAD_RE)];
  const last = leaders[leaders.length - 1];
  return last !== undefined && !lead.slice(last.index! + last[0].length).includes(',');
};
// Inside the clause only the lowercase wording counts, so a merchant named AFTER EIGHT or ONCE UPON still posts.
const REFUND_CREDIT_CONDITIONAL_INSIDE_RE = /\b(?:if|once|when|whenever|after|until|unless|whether)\b|\bas\s+soon\s+as\b/;
// A reversal anywhere after the credit (even in the next sentence) means it did not stay; a hold, a
// later credit or "subject to ... approval" in the same sentence means it is not an actual credit. Review 11a5b249.
// Review 341abedb: a credit that can still be taken back (temporary, on hold, under review, provisional, pending an
// investigation) is not income yet, and a footer that merely mentions reversals must not refuse a genuine credit. In the
// credit's own sentence "in error"/"reversed" count, and so does "and/but ... was cancelled/withdrawn/revoked" (not "for your
// cancelled order"). In LATER sentences only a taken-back credit counts: the credit/refund/amount (or "it") is reversed,
// cancelled, withdrawn, revoked, in error, on hold, temporary or under review; hedged sentences (if/may/can/unless) are skipped.
const REFUND_CREDIT_REVERSED_RE = /\b(?:in\s+error|reversed)\b|\b(?:and|but)\s+(?:(?:later|then|subsequently)\s+)?(?:was|were|has\s+been|had\s+been|is)\s+(?:\w+\s+)?(?:cancell?ed|withdrawn|revoked)\b/i;
const REFUND_CREDIT_LATER_RE = /\b(?:will\s+be\s+(?:credited|refunded|reversed|debited|deducted|returned|posted)|subject\s+to\s+(?:\w+\s+){0,2}(?:approval|review|confirmation|verification)|for\s+review|pending\s+(?:approval|review|investigation|verification|confirmation|clearance|settlement|release)|on\s+hold|under\s+(?:review|investigation)|provisional(?:ly)?|temporar(?:y|ily))\b/i;
const REFUND_CREDIT_TAKEN_BACK_RE = /\b(?:(?:this|the|that)\s+(?:credit|refund|amount)|it)\s+(?:\w+\s+){0,2}?(?:has\s+been|had\s+been|was|is|remains|will\s+be)\s+(?:\w+\s+){0,2}?(?:reversed|cancell?ed|withdrawn|revoked|in\s+error|on\s+hold|temporary|provisional|under\s+(?:review|investigation))\b/i;
const REFUND_HEDGED_SENTENCE_RE = /^\s*(?:if|in\s+case|should|unless)\b|\b(?:may|can|might|could|unless)\b/i;
function refundCreditNotFinal(remainder: string): boolean {
  const sentences = remainder.split(REFUND_SENTENCE_BREAK_RE);
  if (REFUND_CREDIT_REVERSED_RE.test(sentences[0]) || REFUND_CREDIT_LATER_RE.test(sentences[0])) return true;
  return sentences.slice(1).some((sentence) => !REFUND_HEDGED_SENTENCE_RE.test(sentence) && REFUND_CREDIT_TAKEN_BACK_RE.test(sentence));
}
// Only a real currency code counts ("REF 556677" is a reference), and the digits may follow it directly ("AED100"). Review 341abedb.
const REFUND_AMOUNT_RE = new RegExp(String.raw`(?:\b(?:${Object.keys(CURRENCY_MINOR_UNITS).join('|')})|\bDhs?\.?|\bSR\b|[$€£])\s*(\d[\d,]*(?:\.\d+)?)`, 'g');
const REFUND_SENTENCE_BREAK_RE = /[.!?](?=\s|$)|\n/g;
const REFUND_AMOUNT_AFTER_RE = /(\d[\d,]*(?:\.\d+)?)\s*(?:AED|SAR|USD|EUR|GBP|QAR|KWD|BHD|OMR|EGP|INR|PKR|JOD|Dhs?\b|SR\b)/g;
const refundAmounts = (text: string): number[] =>
  [...text.matchAll(REFUND_AMOUNT_RE), ...text.matchAll(REFUND_AMOUNT_AFTER_RE)].map((match) => Number(match[1].replace(/,/g, '')));
// The whole acknowledgement sentence, not only the words REQUEST_RECEIVED_RE matched: "We have received your
// refund request of AED 100.00" is matched up to "request", before its amount.
function refundRequestSentences(body: string): string {
  const parts: string[] = [];
  for (const request of body.matchAll(REQUEST_RECEIVED_BLANK_RE)) {
    const earlier = [...body.slice(0, request.index!).matchAll(REFUND_SENTENCE_BREAK_RE)].pop();
    const end = request.index! + request[0].length;
    const next = body.slice(end).search(REFUND_SENTENCE_BREAK_RE);
    parts.push(body.slice(earlier ? earlier.index! + 1 : 0, next < 0 ? body.length : end + next));
  }
  return parts.join(' ');
}
function hasCompletedRefundCredit(rest: string, request: string): boolean {
  const requested = refundAmounts(request);
  for (const match of rest.matchAll(REFUND_COMPLETED_CREDIT_RE)) {
    const at = match.index!;
    const breaks = [...rest.slice(0, at).matchAll(REFUND_SENTENCE_BREAK_RE)];
    const lead = rest.slice(breaks.length ? breaks[breaks.length - 1].index! + 1 : 0, at);
    if (governsRefundCredit(lead) || REFUND_CREDIT_CONDITIONAL_INSIDE_RE.test(match[1])) continue;
    const remainder = rest.slice(at + match[0].length);
    if (refundCreditNotFinal(remainder)) continue;
    // The credited amount may stand before the word "refund" or after the destination ("credited to your card for AED 100.00").
    const credited = refundAmounts(lead + match[0] + remainder.split(REFUND_SENTENCE_BREAK_RE)[0]);
    if (requested.some((amount) => !credited.includes(amount))) continue;
    return true;
  }
  return false;
}
// CEO decision 51818dc1: REFUND_RE decides direction and used to double as "settled", so a refund sentence that is
// conditional, negated, credited to someone else, made in error and reversed, or for another amount than the request
// still settled and posted income when its merchant fit REFUND_RE's 40-character window. The same guards now apply to
// every refund-credit clause, with or without an acknowledgement, whatever the merchant length.
// The second alternative is a lone "refunded" (group 1 unset); it only counts when negated with its own amount. Review 1e2ad89f.
const REFUND_CREDIT_SCAN_RE =
  /(?:(\brefund(?:ed)?\b(?:[^.\n]|\.(?=\S)){0,300}?)\b(?:credited|refunded|posted|returned)\b|\brefunded\b)(\s+(?:back\s+)?(?:to|into|onto)\s+[^.\n,;]{0,60})?/gi;
// Only a negation of the credit itself counts ("has not been credited"), not "the item you did not receive".
const REFUND_CREDIT_NEGATION_RE = /\b(?:(?:has|have|had|was|were|is|are)\s+(?:not|never)|(?:hasn|haven|wasn|weren|isn|aren)['’]t|yet\s+to\s+be)\s+(?:(?:yet|been|successfully)\s+){0,3}$/;
// A credit sent to a third party is not the reader's money. Deny-list, so an unusual but own destination ("Card ending 1234") still posts.
const REFUND_THIRD_PARTY_DESTINATION_RE = /^\s*(?:back\s+)?(?:to|into|onto)\s+(?:(?:the|a|an|your|his|her|their|its)\s+)?(?:\w+\s+){0,2}?(?:merchant|beneficiary|seller|vendor|recipient|payee|retailer|supplier|store|shop|restaurant|platform|marketplace)\b/i;
// A negated credit ("has not been credited") ends at an explicit new clause in the same sentence whose own credit is completed
// ("... and the refund has now been credited to your card"); a future or later-sentence credit does not lift it.
const REFUND_COMPLETED_AUXILIARY_RE = /\b(?:has|have|had|was|were)\s+(?:\w+\s+){0,2}$/;
// "... has not been credited and WAS debited from your account": the new clause has its own auxiliary, so the negation stops and the debit
// is judged by the ordinary rules (an expense). Without the auxiliary ("... credited and debited") the negation still covers it.
const REFUND_NEGATED_THEN_DEBIT_RE = /^\s*(?:,\s*)?(?:and|but)\s+(?:was|were|has\s+been|have\s+been|had\s+been)\s+(?:\w+\s+){0,2}?(?:debited|charged|deducted)\b/i;
function refundCreditNotActual(body: string, request: string): boolean {
  const requested = refundAmounts(request);
  let negatedEnd = -1;
  for (const match of body.matchAll(REFUND_CREDIT_SCAN_RE)) {
    const at = match.index!;
    const breaks = [...body.slice(0, at).matchAll(REFUND_SENTENCE_BREAK_RE)];
    const lead = body.slice(breaks.length ? breaks[breaks.length - 1].index! + 1 : 0, at);
    // "AED 100.00 is not refunded to your card" is no credit; "The delivery fee is not refunded" (no amount) is a footer.
    if (match[1] === undefined) {
      const sentence = lead + match[0] + body.slice(at + match[0].length).split(REFUND_SENTENCE_BREAK_RE)[0];
      if (REFUND_CREDIT_NEGATION_RE.test(lead)) {
        if (refundAmounts(sentence).length > 0) negatedEnd = at + match[0].length;
        continue;
      }
      // Review 4637ac64: a bare "has been refunded" that is later taken back ("The refund was reversed by the merchant"),
      // held or under review is no credit either, exactly as for the "refund … credited" form below.
      if (refundCreditNotFinal(body.slice(at + match[0].length - (match[2]?.length ?? 0)))) return true;
      continue;
    }
    if (governsRefundCredit(lead) || REFUND_CREDIT_CONDITIONAL_INSIDE_RE.test(match[1])) return true;
    if (REFUND_CREDIT_NEGATION_RE.test(match[1])) { negatedEnd = at + match[0].length; continue; }
    if (match[2] && REFUND_THIRD_PARTY_DESTINATION_RE.test(match[2])) return true;
    // From the credit verb on, destination included: "credited to your card in error and has been reversed".
    const remainder = body.slice(at + match[0].length - (match[2]?.length ?? 0));
    if (refundCreditNotFinal(remainder)) return true;
    if (requested.length > 0) {
      const credited = refundAmounts(lead + match[0] + remainder.split(REFUND_SENTENCE_BREAK_RE)[0]);
      if (requested.some((amount) => !credited.includes(amount))) return true;
    }
    if (negatedEnd >= 0 && REFUND_COMPLETED_AUXILIARY_RE.test(match[1]) && body.slice(negatedEnd, at).search(REFUND_SENTENCE_BREAK_RE) < 0) negatedEnd = -1;
  }
  return negatedEnd >= 0 && !REFUND_NEGATED_THEN_DEBIT_RE.test(body.slice(negatedEnd));
}
// Review 1e2ad89f: a refund sentence that states no amount of its own.
// - A negated "refunded" about something else ("The annual fee is not refunded to your card") settles nothing: it is
//   blanked, so it can never decide direction.
// - Beside a separate debit sentence with its own amount ("AED 250.00 was debited from your card ..."), a conditional refund
//   credit ("When a refund is credited to your card you will receive an SMS") is blanked too, so it neither refuses the debit
//   nor decides its direction. A completed refund of the debit itself ("It has been refunded to your card", "The refund
//   has been credited ...", "A refund of the same ...") is left alone, and so is any refund after a debit sentence that
//   itself says the debit was reversed.
//   Any other refund statement there is ambiguous and the alert is never auto-posted: a second movement with no amount
//   ("Refund for your cancelled order has been credited to your card") must not book the debit amount as income, and the
//   debit itself not refunded ("Your purchase has not been refunded") is a refund status, not a new purchase.
const REFUND_SIDE_NOTE_WORD_RE = /\brefund(?:ed)?\b/i;
const REFUND_SIDE_NOTE_DEBIT_RE = /\b(?:debited|charged|deducted|spent)\b/i;
// A debit sentence that says the debit came back ("... charged ... has been reversed") is not a separate debit. Review ae81e7b9.
// Only a completed reversal of the debit counts, not the bare word ("A returned cheque fee", "reversed charges apply"). Review f757be84.
const REFUND_SIDE_NOTE_RETURNED_RE = /\b(?:has\s+been|have\s+been|was|were|is\s+now)\s+(?:successfully\s+)?(?:reversed|refunded|returned)\b/i;
// The debit itself, or its unqualified refund ("The refund has been credited", "A refund of the same ..."). Review ae81e7b9.
// "The refund for your cancelled order" is qualified, so it may be another movement.
const REFUND_SIDE_NOTE_SAME_MOVEMENT_RE =
  /^\s*(?:it|(?:this|the|that|your)\s+(?:amount|transaction|purchase|charge|payment|debit)|(?:the|this|that)\s+refund(?=\s+(?:has|have|had|was|were|is)\b)|a\s+refund\s+of\s+(?:the\s+same|this|that))\b/i;
// A refund still to come ("It will be refunded") or under way ("The refund is being processed") is not a completed refund of
// the debit: the same-movement exemption needs a completed credit verb. Review f757be84.
const REFUND_SIDE_NOTE_FUTURE_RE = /\bwill\b/i;
// Refund matrix D3/D4 (CEO 711485d5, 1014684b): beside a separate debit, a refund note that is negated ("has not been
// refunded", "is not credited") or still pending ("is being processed", "will be credited") does not change the debit: it is
// blanked and the debit posts as an expense, never income.
const REFUND_SIDE_NOTE_NOT_SETTLED_RE =
  /\b(?:is|are|was|were|has|have|had|did|does)\s+not\b|\b(?:isn|aren|wasn|weren|hasn|haven|hadn|didn|doesn)['’]t\b|\bnot\s+(?:yet\s+)?been\b|\b(?:is|are)\s+being\b|\bwill\b/i;
const REFUND_SIDE_NOTE_COMPLETED_RE =
  /\b(?:has|have|had|was|were)\s+(?:been\s+)?(?:(?:successfully|fully|now)\s+)?(?:credited|refunded|reversed|returned|posted)\b/i;
// Android RC 396 F2: "AED 40.00 was debited … . Your reversal request is under process." — an amount-free reversal note that
// is conditional, negated, future or still in process, beside a separate debit, is a side note too: the bare "reversal"
// must not turn the debit into income. The refund-note rules above are unchanged.
const REVERSAL_SIDE_NOTE_WORD_RE = /\b(?:reversal|charge[ -]*backs?)\b/i;
// In-process statuses of a refund or reversal (RC 396 F2; Change Reviewer ad205bc6, Reviewer 85a61c6d). EN: after "is/are",
// after ":", "-" or "Status:", or bare "under/in process|progress"; a request verb ("has been raised/requested/lodged …",
// a bare "initiated" not "initiated by"). AR (post-fold): قيد/تحت … and جاري المعالجة/التنفيذ.
const EN_IN_PROCESS_STATUS = EN_CREDIT_PENDING_STATUS;
const EN_IN_PROCESS_LEAD = String.raw`(?:\b(?:is|are)\s+(?:(?:still|currently|now)\s+)?|\s*[:\-–]\s*(?:status\s*[:\-–]?\s*)?|\bstatus\s*(?:is\s+|[:\-–]\s*)|\s(?=(?:under|in)[-\s]+(?:process|progress)))`;
const EN_IN_PROCESS_REQUESTED = String.raw`\b(?:has\s+been|have\s+been|was|were)\s+(?:initiated|submitted|requested|raised|lodged|registered|logged)\b|\binitiated\b(?!\s+by)`;
const AR_IN_PROCESS_STATUS = AR_CREDIT_PENDING_STATUS;
const REVERSAL_SIDE_NOTE_IN_PROCESS_RE = new RegExp(`${EN_IN_PROCESS_LEAD}${EN_IN_PROCESS_STATUS}|${EN_IN_PROCESS_REQUESTED}`, 'i');
/** A debit sentence that itself states a reversal credit ("reversal of/for …", "reversed"), not "a reversal fee". */
const REVERSAL_CREDIT_PHRASE_RE = /\breversal\s+(?:of|for)\b|\breversed\b/i;
function refundSideNotes(body: string): { body: string; ambiguous: boolean } {
  if (!REFUND_SIDE_NOTE_WORD_RE.test(body) && !REVERSAL_SIDE_NOTE_WORD_RE.test(body)) return { body, ambiguous: false };
  const sentences: Array<{ start: number; text: string }> = [];
  let start = 0;
  for (const end of [...[...body.matchAll(REFUND_SENTENCE_BREAK_RE)].map((match) => match.index! + match[0].length), body.length]) {
    if (end > start) sentences.push({ start, text: body.slice(start, end) });
    start = Math.max(start, end);
  }
  const separateDebit = sentences.some(({ text }) => !REFUND_SIDE_NOTE_WORD_RE.test(text) &&
    REFUND_SIDE_NOTE_DEBIT_RE.test(text) && !REFUND_SIDE_NOTE_RETURNED_RE.test(text) && refundAmounts(text).length > 0);
  let out = body;
  let ambiguous = false;
  for (const { start: at, text } of sentences) {
    const word = REFUND_SIDE_NOTE_WORD_RE.exec(text);
    if (!word || refundAmounts(text).length > 0) continue;
    const lead = text.slice(0, word.index);
    const negated = word[0].toLowerCase() === 'refunded' && REFUND_CREDIT_NEGATION_RE.test(lead);
    // sameMovement: the note is about the debit itself; completedRefund: and says that refund already happened.
    const sameMovement = REFUND_SIDE_NOTE_SAME_MOVEMENT_RE.test(text) && !REFUND_SIDE_NOTE_FUTURE_RE.test(text);
    const completedRefund = sameMovement && REFUND_SIDE_NOTE_COMPLETED_RE.test(text);
    if (isUncompletedRefundRequest(text) || (negated && !sameMovement) || (separateDebit && (governsRefundCredit(lead) || REFUND_SIDE_NOTE_NOT_SETTLED_RE.test(text)))) {
      out = out.slice(0, at) + ' '.repeat(text.length) + out.slice(at + text.length);
    } else if (separateDebit && (negated || (REFUND_RE.test(text) && !completedRefund))) {
      ambiguous = true;
    }
  }
  const separateDebitForReversal = sentences.some(({ text }) => !REFUND_SIDE_NOTE_WORD_RE.test(text) &&
    !REVERSAL_CREDIT_PHRASE_RE.test(text) && REFUND_SIDE_NOTE_DEBIT_RE.test(text) && !REFUND_SIDE_NOTE_RETURNED_RE.test(text) &&
    refundAmounts(text).length > 0);
  for (const { start: at, text } of separateDebitForReversal ? sentences : []) {
    const word = REVERSAL_SIDE_NOTE_WORD_RE.exec(text);
    if (!word || REFUND_SIDE_NOTE_WORD_RE.test(text) || refundAmounts(text).length > 0) continue;
    if (isUncompletedRefundRequest(text) || governsRefundCredit(text.slice(0, word.index)) || REFUND_SIDE_NOTE_NOT_SETTLED_RE.test(text) ||
      REVERSAL_SIDE_NOTE_IN_PROCESS_RE.test(text)) {
      out = out.slice(0, at) + ' '.repeat(text.length) + out.slice(at + text.length);
    }
  }
  return { body: out, ambiguous };
}
/** For the semantic reader (bank-alert-interpreter): it must not re-read a refund side note as a refund credit. */
export function refundSideNoteVerdict(source: string): 'none' | 'side-note' | 'ambiguous' {
  const notes = refundSideNotes(source);
  return notes.ambiguous ? 'ambiguous' : notes.body !== source ? 'side-note' : 'none';
}

// ── One "credit is settled to the user's own account" predicate (CEO 080fa431 item 3; design v2, Change Reviewer
// 82667841 / 8f1dcaee). It finds the credit clause of each sentence and says whether that credit happened, to the
// reader, for good. It is a VETO only: a credit clause it does not find changes nothing, and income from other evidence
// (received, transfer in, salary, Cr, a credit heading) keeps its own path. PR 1: the English table.
export type CreditSettlement =
  | { verdict: 'settled' }
  | { verdict: 'not-settled'; reason: 'conditional' | 'negated' | 'pending' }
  | { verdict: 'refused'; reason: 'third-party' | 'taken-back' }
  | { verdict: 'unknown'; reason: 'processed-only' };
/** English credit verbs: participle, base and -ing forms. A base form is a verb only after a modal ("will refund"). */
const EN_CREDIT_WORDS = {
  verb: /\b(?:credit(?:ed|ing)?|refund(?:ed|ing)?|revers(?:ed|e|ing)|return(?:ed|ing)?|deposit(?:ed|ing)?|process(?:ed|ing)?)\b/gi,
  baseNeedsModal: /^(?:credit|refund|reverse|return|deposit|process)$/i,
  modalBefore: /\b(?:will|shall|would|can|could|to|did\s+not|does\s+not|do\s+not|didn['’]t|doesn['’]t|don['’]t|won['’]t)\s+(?:(?:not|soon|shortly)\s+)?$/i,
  // "a returned cheque", "the refunded amount", "(reversed charges apply)": an adjective, not a movement.
  determinerBefore: /(?:\b(?:the|a|an|your|my|our|their|his|her|its|this|that|any|no|non)[\s-]+|\(\s*)$/i,
  nounAfter: /^\s+(?:cheques?|checks?|charges?|fees?|items?|goods|orders?|payments?|transactions?|amounts?|mails?|cards?|limits?|balances?)\b/i,
  // "processed and credited": one clause, so the second verb is judged with the first one's auxiliaries.
  coordinated: /\b(?:credit|refund|revers|return|deposit|process)\w*\s+and\s+$/i,
  // Lowercase leaders anywhere, capitalised ones only (not "AFTER EIGHT" or "ONCE UPON" in a merchant name).
  conditional: /(?:^|[^\p{L}])(?:[Ii]f|[Oo]nce|[Ww]hen(?:ever)?|[Aa]fter|[Uu]ntil|[Uu]nless|[Ww]hether|[Aa]s\s+soon\s+as)(?![\p{L}])/gu,
  negatedBefore: /(?:\b(?:has|have|had|was|were|is|are|did|does|do|will|would|could|can|shall)\s+(?:not|never)|\b(?:hasn|haven|hadn|wasn|weren|isn|aren|didn|doesn|don|won|wouldn|couldn|can)['’]t|\byet\s+to\s+be|\bnot\s+(?:yet\s+)?been|\bnever\s+been)\s+(?:(?:yet|been|be|successfully|fully|now)\s+){0,3}$/i,
  pendingBefore: /\b(?:will|shall|would|may|might|can|could|should|must|is\s+going\s+to|are\s+going\s+to)\s+(?:(?:be|soon|shortly|now|then)\s+){0,2}$|\b(?:is|are|am)\s+(?:currently\s+|now\s+)?being\s+$/i,
  progressiveBefore: /\b(?:is|are|am|be)\s+(?:(?:currently|now)\s+)?$/i,
  destination: /\b(?:back\s+)?(?:to|into|onto)\s+[^.,;\n]{0,60}/i,
  // Cashback, rewards and points are not refund credits; their own rules already judge them.
  notARefundCredit: /\b(?:cash\s*back|rewards?|points|miles|bonus)\b/i,
};
/** `ar` is set on an Arabic clause: the aspect bound to its verbal noun, read when the clause is found. */
type CreditClause = { verbs: string[]; start: number; end: number; ar?: ArAspect; nounOnly?: boolean };
const EN_PROCESSED_REFUND_CONTEXT_RE = /\b(?:refund\w*|revers\w*|return\w*|charge\s*back\w*)\b/i;
const EN_PROCESSED_DESTINATION_RE = /^\s+(?:(?:and\s+\w+\s+)?(?:back\s+)?(?:to|into|onto)\b)/i;
// An instrument named by number (Change Reviewer 4eee941b): card or account, then optionally ending/no./number, then a masked
// block followed by 4+ digits, or 4+ digits. A date ("on 12/11/2026") or an amount does not count.
const EN_INSTRUMENT_NUMBER_RE =
  /\b(?:card|account|a\/c|acct)\.?\s*(?:(?:ending(?:\s+(?:in|with))?|no\.?|number|#)\s*:?\s*)?(?:[xX*•·]+\s*\d{4,}|\d{4,})\b/i;
const EN_BALANCE_LINE_RE = /\b(?:avl\.?|avail(?:able|\.)?)\s+(?:cr\.?\s+|credit\s+)?(?:bal(?:ance)?|limit)\b|\bbalance\s+(?:is|:)/i;
const EN_PROCESSED_NOT_YET_RE =
  /\b(?:will|shall|should)\s+(?:be\s+)?(?:reflect(?:ed)?|appear(?:ed)?|show(?:n)?|credited|available|visible|posted)\b|\bmay\s+take\s+(?:up\s+to\s+)?\d+(?:\s*[-–]\s*\d+)?\s+(?:working\s+|business\s+)?days?\b|\btakes?\s+(?:up\s+to\s+)?\d+(?:\s*[-–]\s*\d+)?\s+(?:working\s+|business\s+)?days?\s+to\s+(?:reflect|appear|show)\b/i;
const EN_MAY_TAKE_DAYS_RE = /\bmay\s+take\b/i;
// "… has not been credited and the refund has now been credited …": a new subject after and/but starts a new clause.
// "… and was later reversed" (no subject) or "… and the refund was reversed" (a take-back) stays the first clause's tail.
const EN_NEW_CLAUSE_RE = /(?:\b(?:and|but|while|whereas)\s+(?:the|this|that|your|a|an|it|its|our)\b|;)/i;
// "… is being reversed and was credited to your card": a completed credit-in verb with its own auxiliary is a new clause too;
// a following "reversed" never is ("… and was later reversed" takes the credit back).
const EN_NEW_COMPLETED_CREDIT_RE = /\b(?:and|but)\s+(?:(?:was|were|has\s+been|have\s+been|had\s+been)\s+(?:(?:now|then|also|successfully)\s+)?)$/i;
const EN_CREDIT_IN_RE = /^(?:credited|refunded|deposited|returned)$/i;
// "re-credited to card 1234 for reversed purchase": the reason names the debit that was undone, not this credit. Only that
// phrase is skipped by the take-back check; "… and reversed", "This credit was reversed" and "in error" still count.
const EN_CREDIT_REASON_RE =
  /\bfor\s+(?:(?:the|your|a|an)\s+)?(?:reversed|cancell?ed)\s+(?:purchases?|transactions?|payments?|charges?|orders?|debits?)\b/gi;
/**
 * The credit clauses of one sentence: each starts at a credit verb, with any "… and credited" coordinated after it.
 * `debitBeside`: the body also has a sentence that debits an amount.
 */
function enCreditClauses(sentence: string, debitBeside = false): CreditClause[] {
  if (EN_CREDIT_WORDS.notARefundCredit.test(sentence)) return [];
  const words = EN_CREDIT_WORDS.verb;
  words.lastIndex = 0;
  const clauses: CreditClause[] = [];
  for (let match = words.exec(sentence); match; match = words.exec(sentence)) {
    const at = match.index;
    const lead = sentence.slice(0, at);
    const word = match[0];
    const clause = clauses[clauses.length - 1];
    if (EN_CREDIT_WORDS.baseNeedsModal.test(word) && !EN_CREDIT_WORDS.modalBefore.test(lead) &&
      !(clause && EN_CREDIT_WORDS.coordinated.test(lead))) continue;
    if (/ing$/i.test(word) && !EN_CREDIT_WORDS.progressiveBefore.test(lead) && !EN_CREDIT_WORDS.pendingBefore.test(lead) &&
      !(clause && EN_CREDIT_WORDS.coordinated.test(lead))) continue;
    if (EN_CREDIT_WORDS.determinerBefore.test(lead) || EN_CREDIT_WORDS.nounAfter.test(sentence.slice(at + word.length))) continue;
    // "Your payment … has been processed", "A credit transaction … has been processed on your account": not a refund credit.
    // Without refund wording, a "processed to your card/account" destination counts only beside a separate debit (D7, "It
    // has been processed to your card."); alone it is ordinary income, a salary or a deposit (Change Reviewer 2aa1f668).
    if (/^process/i.test(word) && !(clause && EN_CREDIT_WORDS.coordinated.test(lead)) &&
      !EN_PROCESSED_REFUND_CONTEXT_RE.test(sentence) &&
      !(debitBeside && EN_PROCESSED_DESTINATION_RE.test(sentence.slice(at + word.length)))) continue;
    if (clause) {
      if (EN_CREDIT_WORDS.coordinated.test(lead) && at - clause.end <= 6) {
        clause.verbs.push(word.toLowerCase());
        clause.end = at + word.length;
        continue;
      }
      const between = sentence.slice(clause.end, at);
      const completedCredit = EN_CREDIT_IN_RE.test(word) && EN_NEW_COMPLETED_CREDIT_RE.test(between);
      const joint = EN_NEW_CLAUSE_RE.exec(between);
      if (!completedCredit && (!joint || REFUND_CREDIT_TAKEN_BACK_RE.test(sentence.slice(clause.end + joint.index)))) break;
    }
    clauses.push({ verbs: [word.toLowerCase()], start: at, end: at + word.length });
  }
  if (clauses.length === 0) {
    const noun = /\b(?:refund|reversal|chargeback)\b/i.exec(sentence);
    if (noun) clauses.push({ verbs: [], start: noun.index, end: noun.index + noun[0].length, nounOnly: true });
  }
  return clauses;
}
// Once/When/Whenever/After/As soon as govern the credit (a condition), except in one narrow, positive shape that says WHEN a
// completed refund happened: the leader, then an event noun ("After cancellation", "After your return") or that event in the
// past ("Once your order was cancelled"), then the refund's amount as the passive subject right before the completed credit
// verb ("AED 250.00 has been refunded", telegraphic "AED 250.00 refunded"), and no lowercase modal after the credit. "once
// again/more" is not a leader. Every other temporal lead governs: an amount right after the leader, an agent ("When the
// merchant / we / noon has refunded AED …"), any other verb ("When the merchant confirms AED …"). A list of governing shapes
// cannot be complete, so the exception is the list (Reviewer 956cb08a, 07a65c13, c204ca32; Change Reviewer a41046bc,
// 742367fa). Modals match in lowercase only: "on 12 May 2026" and "MAY STORES" are not "may". If/Unless/Until/Whether are
// unchanged.
const EN_TEMPORAL_LEADER_RE = /^(?:once|when(?:ever)?|after|as\s+soon\s+as)$/i;
const EN_EVENT_NOUN_PHRASE_RE = /^\s+(?:(?:your|the|this|our)\s+)?(?:(?:order|purchase|item|transaction|booking)\s+)?(?:cancell?ation|return|refund\s+request|verification|review|investigation|dispute(?:\s+resolution)?|chargeback|reversal)\s*,?\s*$/i;
const EN_PAST_EVENT_CLAUSE_RE = /^\s+(?:your|the|this)\s+(?:order|purchase|item|transaction|booking|dispute|request|claim|return)\s+(?:was|were|has\s+been|had\s+been)\s+(?:cancell?ed|returned|resolved|approved|reviewed|reversed|completed|received|processed)\s*,?\s*$/i;
const EN_PASSIVE_AMOUNT_RE = /(?:\b[A-Z]{3}|\bDhs?\.?)\s*\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s*(?:[A-Z]{3}|Dhs?)\b/;
const EN_COMPLETED_AUXILIARY_RE = /^\s*(?:(?:has|have|had)\s+(?:now\s+)?been|was|were)\s+(?:successfully\s+)?$/i;
const EN_LOWERCASE_MODAL_RE = /\b(?:will|can|may|shall|should|would|could|must)\b|['’]ll\b/;
// An ALL-CAPS alert (a sentence with no lowercase letter) writes its leaders and modals in capitals too (Change Reviewer
// 1ae30382). There an upper-case leader counts at the sentence start or right after a comma, never mid-sentence, where it may
// be a merchant name ("REFUND FROM AFTER EIGHT CAFE …"); and "MAY" is a modal only before a verb ("YOU MAY CHECK"), never in
// a date or a name ("12 MAY 2026", "MAY STORES").
const isAllCapsSentence = (sentence: string): boolean => /[A-Z]/.test(sentence) && !/[a-z]/.test(sentence);
const EN_CAPS_LEADER_RE = /(?:^\s*|[,;:]\s*)(?:IF|ONCE|WHEN(?:EVER)?|AFTER|UNTIL|UNLESS|WHETHER|AS\s+SOON\s+AS)(?![A-Za-z])/g;
// After BY/FROM/AT a caps "WILL"/"CAN" is a name ("BY WILL TRADING LLC", "FROM CAN TRAVEL LLC") (Change Reviewer 0c8c32fa).
const EN_CAPS_MODAL_RE =
  /(?<!\b(?:BY|FROM|AT)\s+)\b(?:WILL|CAN|SHALL|SHOULD|WOULD|COULD|MUST)\b|['’]LL\b|\bMAY\s+(?:NOT\s+|ALSO\s+)?(?:BE|HAVE|TAKE|REFLECT|APPEAR|SHOW|RECEIVE|CHECK|CONTACT|CALL|VIEW|USE|NEED|GET|SEE)\b/;
// A trailing condition on the credit ("… if approved", "… upon verification"), and for a refund a time window ("… within 7
// working days"), in the credit's own sentence: the money is not settled yet (Change Reviewer 1ae30382). A time window on a
// salary or a deposit ("available within 2 hours") is not a pending refund. Only the reassurance footer "if the transaction
// has been authorised by you, please ignore …" is not a condition (Reviewer b895dc2e), and only after "if"; "when confirmed
// by you" and "once approved by you, please ignore …" still are (Reviewer 3ca33c8f, b7717543).
const EN_CONDITION_VERB = String.raw`(?:(?:it|this|they|the\s+\w+)\s+(?:is|are|has\s+been|gets?)\s+)?(?:approved|authori[sz]ed|verified|confirmed|cleared|accepted|validated)\b`;
const EN_TRAILING_CONDITION_RE = new RegExp(String.raw`\b(?:once|when|provided(?:\s+that)?)\s+` + EN_CONDITION_VERB +
  String.raw`|\bif\s+` + EN_CONDITION_VERB + String.raw`(?!\s+by\s+you\b,?\s+(?:(?:please|kindly)\s+)?(?:ignore|disregard)\b)` +
  String.raw`|\b(?:upon|subject\s+to)\s+(?:(?:the|your|merchant|bank)\s+)?(?:approval|verification|confirmation|clearance|validation)\b`, 'i');
const EN_TIME_WINDOW_RE = /\bwithin\s+(?:the\s+next\s+)?\d+(?:\s*[-–]\s*\d+)?\s+(?:working\s+|business\s+|banking\s+)?(?:days?|hours?|weeks?)\b/i;
// A window that a later display verb takes ("… has been credited … and will reflect within 5 working days") says when the
// completed credit shows, as C12 and the same text as two sentences do; a window bound to the credit itself ("refunded to your
// card within 7 working days", "will be credited within 7 working days") still leaves it pending (both reviewers on #242).
const EN_DISPLAY_VERB_RE = /\b(?:will|should|may|can|might|could|would)\s+(?:only\s+|also\s+)?(?:reflect|appear|show|be\s+(?:visible|available|reflected|shown|displayed))\b/i;
// Only a refund makes a window a pending refund: a refund verb, or the word itself, not a name or "returns" ("RETURN LOGISTICS
// LLC", "Investment returns", "REVERSE MORTGAGE CO") (Change Reviewer 0c8c32fa).
const EN_REFUND_WORD_RE = /\b(?:refund\w*|charge\s*back\w*)\b/i;
// A later clause whose own subject is a known non-money object ("; your replacement card will be dispatched once approved")
// carries its own condition, not the credit's (Change Reviewer 0c8c32fa). Only such an allow-listed subject cuts the tail
// (Change Reviewer 823e08b4, Reviewer 3ca33c8f): "the cheque is subject to clearance", "the bank will release it", "the hold
// will be lifted" stay in the credit's tail, and so does any clause that refers back to the money ("your card will show it").
const EN_OTHER_SUBJECT_CLAUSE_RE = new RegExp(String.raw`(?:[;,]|\band\b)\s*(?:and\s+)?(?:your|the)\s+` +
  String.raw`(?:(?:new|replacement|physical|virtual|supplementary)\s+)?(?:card|pin|otp|password|passcode|profile|kyc|documents?|` +
  String.raw`cheque\s*book|statement\s+copy|address|e-?mail|mobile\s+number)\s+(?:will|shall|would|can|may|is|are|has)\b`, 'gi');
const EN_MONEY_WORD_RE = new RegExp(String.raw`\b(?:credit\w*|refund\w*|deposit\w*|revers\w*|return\w*|process\w*|charge\s*back\w*|` +
  String.raw`amount|funds?|money|balance|payment|transaction|dispute|claim|request|case|complaint|cheque|sum|transfer|hold|lien|` +
  String.raw`releas\w*|post\w*|clear\w*|it|its|them|this|these|those|same)\b`, 'i');
function creditOwnTail(tail: string): string {
  for (const clause of tail.matchAll(EN_OTHER_SUBJECT_CLAUSE_RE)) {
    if (!EN_MONEY_WORD_RE.test(tail.slice(clause.index!))) return tail.slice(0, clause.index);
  }
  return tail;
}
function leaderGovernsCredit(sentence: string, leader: RegExpMatchArray, clause: CreditClause): boolean {
  const word = leader[0].replace(/^[^\p{L}]+/u, '');
  const leaderEnd = leader.index! + leader[0].length;
  if (!EN_TEMPORAL_LEADER_RE.test(word)) return true;
  if (/^once$/i.test(word) && /^\s+(?:again|more)\b/i.test(sentence.slice(leaderEnd))) return false;
  if ((isAllCapsSentence(sentence) ? EN_CAPS_MODAL_RE : EN_LOWERCASE_MODAL_RE).test(sentence.slice(clause.end))) return true;
  const stretch = sentence.slice(leaderEnd, clause.start);
  const amount = EN_PASSIVE_AMOUNT_RE.exec(stretch);
  if (!amount) return true;
  const event = stretch.slice(0, amount.index).replace(/(?:the\s+)?refund\s+of\s*$/i, '');
  if (!EN_EVENT_NOUN_PHRASE_RE.test(event) && !EN_PAST_EVENT_CLAUSE_RE.test(event)) return true;
  const auxiliary = stretch.slice(amount.index + amount[0].length)
    .replace(/^\s+from\s+[^,;:]+?(?=\s+(?:has|have|had|was|were)\b)/i, ' ');
  const telegraphic = auxiliary.trim() === '' && /ed$/i.test(clause.verbs[0]);
  return !(telegraphic || EN_COMPLETED_AUXILIARY_RE.test(auxiliary));
}
// ── The Arabic table (CEO 080fa431, PR 2; design v2's AR column). It reads foldOrthography text (إ→ا, ى→ي, ة→ه, ؤ→و,
// Arabic digits and comma folded), which maps one character to one, so sentence offsets stay valid for blanking.
type ArAspect = 'settled' | 'headline' | 'pending' | 'negated';
const AR_NB = `(?<![${AR_LETTER}])`;
const AR_NA = `(?![${AR_LETTER}])`;
/** A credit verbal noun, with the merchant form's "ب" ("قام التاجر … باسترداد"), "و" and the article. */
// "رد" (return of money) only before "(ال)مبلغ": alone it also means "reply" (Reviewer e4fcce75).
const AR_CREDIT_NOUN_RE = new RegExp(`${AR_NB}(و|ب)?(?:ال)?(استرداد|استرجاع|ايداع|ارجاع|اعاده|عكس|معالجه|رد(?=\\s+(?:ال)?مبلغ))${AR_NA}`, 'g');
/** The noun names a request, a fee or a policy, not a movement ("طلب الاسترداد", "رسوم الاسترجاع"). */
const AR_NOT_A_MOVEMENT_BEFORE_RE = new RegExp(`${AR_NB}(?:طلب|طلبك|رسوم|سياسه|مبلغ)\\s+$`);
/** "إرجاع المنتج" / "استرجاع السلعة": a product return, not a money movement. */
const AR_GOODS_RETURN_AFTER_RE = new RegExp(`^\\s+(?:ال)?(?:منتج|سلعه|بضاعه|طلب|مشتريات)`);
/** Cashback, points and rewards are not refund credits; their own rules judge them ("استرداد نقدي" is cashback). */
const AR_NOT_A_REFUND_CREDIT_RE = new RegExp(
  `${AR_NB}[كبلو]?(?:ال)?(?:استرداد|استرجاع)\\s+(?:ال)?نقدي${AR_NA}|${AR_NB}كاش\\s*باك${AR_NA}|${AR_NB}[كبلو]?(?:ال)?(?:نقاط|مكافا[ته]|اميال)${AR_NA}`);
// The aspect bound to the noun, read from the words right before it. A merchant subject ("قام التاجر NOON.COM باسترداد")
// carries the aspect on its verb, a few words back.
const AR_MERCHANT_ASPECT_RE = new RegExp(
  `${AR_NB}(?:(لم|لن|لا)\\s+(?:يقم|يقوم|تقم|تقوم|نقم|نقوم)|(سي|سوف\\s+ي|ست|سوف\\s+ت|سن|سوف\\s+ن)قوم|(ي|ت|ن)قوم|(قام|قامت|قمنا))${AR_NA}(?:\\s+[^\\s,;\\n]+){0,4}\\s+$`);
const AR_NEGATED_BEFORE_RE = new RegExp(`${AR_NB}(?:لم|لن|لا)\\s+(?:يتم|تتم)(?:\\s+بعد)?\\s+$`);
const AR_PENDING_BEFORE_RE = new RegExp(`${AR_NB}(?:سيتم|ستتم|سوف\\s+(?:يتم|تتم)|جاري|جار|قيد|يتم|تتم|من\\s+المتوقع(?:\\s+ان)?(?:\\s+(?:يتم|تتم))?)\\s+$`);
const AR_SETTLED_BEFORE_RE = new RegExp(`${AR_NB}(?:قد\\s+)?(?:تم|تمت)\\s+$`);
/** A leader governs the clause unless a comma closes it first (design v2): إذا, عند(ما), بمجرد (أن), بعد أن, (في) حال, متى, حين. */
// "إن" folds to "ان", which is also "that": it is a leader only at the sentence start, before تم/يتم/كان (Reviewer e4fcce75).
// "إن" also leads after "و" and after a salutation comma ("عزيزي العميل، إن تم …") (Reviewer b329245d).
const AR_CONDITIONAL_RE = new RegExp(`${AR_NB}(?:و?(?:اذا|عندما|عند|بمجرد(?:\\s+ان)?|بعد\\s+ان|في\\s+حال(?:ه)?|حال(?:ه)?|متي|حينما|حين)|` +
  `(?<=(?:^|[,:])\\s*)و?ان(?=\\s+(?:قد\\s+)?(?:تم|يتم|كان)))${AR_NA}`, 'g');
/** A verbal noun right after a leader ("عند استرداد …", upon refunding) is its object: not yet a completed credit. */
const AR_LEADER_BEFORE_RE = new RegExp(`${AR_NB}و?(?:اذا|عندما|عند|بمجرد(?:\\s+ان)?|بعد\\s+ان|في\\s+حال(?:ه)?|حال(?:ه)?|متي|حينما|حين|فور|لدي|بعد)\\s+$`);
// As in English (Reviewer 956cb08a, 07a65c13, c204ca32; Change Reviewer a41046bc, 742367fa): عند/عندما/بمجرد/بعد أن/متى/حين
// govern the credit (a condition), except in one narrow positive shape that says WHEN a completed credit happened: the leader,
// then an event noun ("عند إلغاء الطلب", "عند مراجعة طلبك", "عند إرجاع المنتج") or that event in the past ("بعد أن تم إلغاء
// طلبك"), then تم + the credit, with no future or imperative main clause after it ("ستصلك", "سوف", "يرجى"). Any other verb
// after the leader ("عندما يؤكد التاجر …", "متى استلمنا …") or the credit right after it governs. إذا and (في) حال always do.
const AR_TEMPORAL_LEADER_RE = new RegExp(`^و?(?:عندما|عند|بمجرد(?:\\s+ان)?|بعد\\s+ان|متي|حينما|حين)$`);
const AR_FUTURE_MAIN_CLAUSE_RE = new RegExp(`${AR_NB}(?:س[يتن][${AR_LETTER}]{2,}|سوف\\s+[${AR_LETTER}]+|يرجي|الرجاء)`);
const AR_EVENT_OBJECT = `(?:\\s+(?:ال)?(?:طلب|طلبك|عمليتك|عمليه|معامله|شراء|منتج|سلعه|بضاعه|مشتريات))?`;
const AR_EVENT_BEFORE_CREDIT_RE = new RegExp(
  `^\\s*(?:(?:ال)?(?:الغاء|ارجاع|استرجاع|مراجعه|تحقق|اعتراض|نزاع)${AR_EVENT_OBJECT}|` +
  `(?:قد\\s+)?(?:تم|تمت)\\s+(?:ال)?(?:الغاء|ارجاع|استرجاع|مراجعه)${AR_EVENT_OBJECT})\\s+و?(?:قد\\s+)?(?:تم|تمت)\\s*$`);
const AR_THIRD_PARTY_DESTINATION_RE = new RegExp(`${AR_NB}(?:الي|لصالح)\\s+(?:ال)?(?:تاجر|مستفيد|بائع|متجر)${AR_NA}`);
// "المدفوع إلى التاجر … إلى بطاقتك": the original payment to the merchant, then the own destination (Change Reviewer b47be539).
const AR_PAID_TO_BEFORE_RE = new RegExp(`${AR_NB}(?:ال)?مدفوع(?:ه)?\\s+$`);
const AR_OWN_DESTINATION_RE = new RegExp(`${AR_NB}(?:الي|في|ل)\\s*(?:بطاقتك|حسابك)${AR_NA}`);
// "… تم خصمه عن طريق الخطأ", "كتعويض عن الخصم بالخطأ": the error is the charge that is being refunded, not this credit.
const AR_DEBIT_IN_ERROR_RE = new RegExp(`(?:خصم[${AR_LETTER}]*|الخصم|المدفوع[${AR_LETTER}]*)(?:\\s+[^\\s.]+){0,3}?\\s+(?:عن\\s+طريق\\s+(?:ال)?خطا|بالخطا)${AR_NA}`, 'g');
// In a LATER sentence only an explicit take-back of this credit counts, not an unrelated "طلبك الآخر قيد المراجعة".
const AR_TAKEN_BACK_LATER_RE = new RegExp(
  `${AR_NB}و?(?:تم|قد\\s+تم)\\s+(?:عكس|الغاو|الغا|سحب|استرجاع)(?:ه|ها)${AR_NA}|${AR_NB}و?(?:تم|قد\\s+تم)\\s+(?:عكس|الغاء|سحب)\\s+(?:هذا\\s+)?(?:ال)?(?:مبلغ|ايداع|استرداد)${AR_NA}`);
/** Taken back, in error or still awaiting approval, bound to this credit ("وتم عكسه لاحقاً", "عن طريق الخطأ", "بانتظار الموافقة"). */
const AR_TAKEN_BACK_RE = new RegExp(
  `${AR_NB}و?(?:تم|قد\\s+تم)\\s+(?:عكس|الغاو|الغا|سحب|استرجاع)(?:ه|ها)${AR_NA}|${AR_NB}عن\\s+طريق\\s+(?:ال)?خطا${AR_NA}|${AR_NB}بالخطا${AR_NA}` +
    `|${AR_NB}بانتظار\\s+(?:ال)?موافقه${AR_NA}|${AR_NB}قيد\\s+(?:ال)?(?:مراجعه|تحقيق)${AR_NA}|${AR_NB}(?:ب?صوره\\s+)?موقت(?:ه|ا)?${AR_NA}`);
// "قد" hedges only before a present verb ("قد يتم"); "وقد تم عكس المبلغ" is a completed take-back.
const AR_HEDGED_SENTENCE_RE = new RegExp(`${AR_NB}(?:اذا|في\\s+حال|يمكن|ربما|يحتمل)${AR_NA}|${AR_NB}قد\\s+[يت]`);
/** A processed refund to an instrument named by number ("بطاقتك المنتهية بـ 1234"), or a balance or limit line. */
const AR_INSTRUMENT_NUMBER_RE = new RegExp(
  `(?:بطاق|حساب)[${AR_LETTER}]*\\s+(?:(?:ال)?منتهي(?:ه)?\\s+(?:ب\\s*ـ*\\s*)?|رقم\\s+)(?:[xX*•·]+\\s*)?\\d{4,}`);
const AR_BALANCE_LINE_RE = new RegExp(`${AR_NB}(?:ال)?(?:رصيد|حد)\\s+(?:ال)?متاح${AR_NA}`);
/** "في حال الموافقة" / "عند التحقق" after the credit: a condition on it. */
const AR_TRAILING_CONDITION_RE = new RegExp(`${AR_NB}(?:في\\s+حال|حال|عند|بشرط|شرط)\\s+(?:ال)?(?:موافقه|اعتماد|تحقق|تاكيد|قبول)${AR_NA}`);
/** "خلال 7 أيام عمل" after a refund: within a time window, so not yet there. */
const AR_TIME_WINDOW_RE = new RegExp(`${AR_NB}خلال\\s+\\d+(?:\\s*[-–]\\s*\\d+)?\\s+(?:ايام|يوم|ساعه|ساعات|اسابيع|اسبوع)${AR_NA}`);
/** "… وسيظهر في كشف حسابك خلال 5 أيام عمل": a later display verb takes the window, as in English (Change Reviewer 0c8c32fa). */
const AR_DISPLAY_VERB_RE = new RegExp(`${AR_NB}و?(?:سيظهر|ستظهر|سينعكس|ستنعكس|يظهر|تظهر|سوف\\s+(?:يظهر|تظهر|ينعكس|تنعكس))${AR_NA}`);
/**
 * "نود إعلامك، أن تم …", "يسرنا إبلاغك: أن تم …": after a verb of informing, ان is "that", not "if" (both reviewers on #242).
 * The original letter decides first (Change Reviewer d08237a1, Reviewer b7717543): "أن" (hamza above) is "that" whatever
 * follows, so a courtesy line (". سيظهر المبلغ …", ". يرجى الاحتفاظ …") keeps the income; "إن" (hamza below) is "if". Only a
 * bare "ان" looks for an answer: in its own sentence ("… ستصلك رسالة", "… فيرجى/فنرجو تجاهل …", "… يمكنك …", "… فاعتبر …"),
 * or a next sentence led by ف or saying a message will reach you (". فيرجى …", ". ستصلك رسالة تأكيد").
 */
// Its suffix may carry diacritics ("نحيطكم علماً،").
const AR_INFORM_BEFORE_RE = new RegExp(`${AR_NB}(?:اعلام|ابلاغ|اخبار|افاده|نفيد|نحيط|نعلم|نخبر|نوكد|علما)[${AR_LETTER}\\u064B-\\u0652]*\\s*[,:]?\\s*$`);
const AR_ANSWER_RE = new RegExp(`${AR_NB}ف?(?:س[يتن][${AR_LETTER}]{2,}|سوف\\s+[${AR_LETTER}]+|يرجي|الرجاء|يمكنك|بامكانك|لا\\s+داعي)|` +
  `${AR_NB}ف?(?:نرجو|اعتبر)${AR_NA}|${AR_NB}ف(?:تحقق|اتصل|تجاهل|راجع|تواصل|لا)${AR_NA}`);
// A next sentence led by ف or saying a message will reach you answers a bare-alef ان, except a courtesy line that opens
// with an explicit new condition ("في حال(ة) وجود أي استفسار …", "في حال لم تتعرف …") or with فريق/فرع(نا)/فروع(نا) and
// no answer of its own ("فريق خدمة العملاء في خدمتك", not "فريقنا سيتواصل معك"). Bare "في" ("في هذه الحالة يرجى …") and
// "فقط" stay answers. Diacritics are dropped first, so "فِي حال" is the same opener. (Reviewer d2988328, e4c11467; Change
// Reviewer 879298d7, 7aab2921.)
const AR_NEXT_ANSWER_RE = new RegExp(`^\\s*(?:ف[${AR_LETTER}]|(?:ستصلك|سيصلك|ستتلقي|سوف\\s+(?:تصلك|يصلك|تتلقي)|سيتم\\s+(?:اشعارك|ابلاغك|اعلامك))${AR_NA})`);
const AR_NEXT_COURTESY_CONDITION_RE = new RegExp(`^\\s*في\\s+حال(?:ه)?\\s+(?:وجود|كان\\s+لديك|لديك|لم\\s+(?:تتعرف|تقم|تكن))${AR_NA}`);
const AR_NEXT_COURTESY_NOUN_RE = new RegExp(`^\\s*(?:فريق|فريقنا|فرع|فرعنا|فروع|فروعنا)${AR_NA}`);
/**
 * Answer words beyond AR_ANSWER_RE that a noun-led sentence can carry ("فريق خدمة العملاء يرجو منك تجاهل …", "… ينصحك
 * بتجاهل …", "فريقنا لا يطلب منك أي إجراء") (Reviewer ba7371a8).
 */
const AR_NEXT_NOUN_ANSWER_RE = new RegExp(`${AR_NB}[بلو]?(?:[يتن]رجو|تجاهل|اعتبر)${AR_NA}|` +
  // …but not the security line "… لا يطلب منك أبداً رمز التحقق" (Reviewer 2ae6e753).
  `${AR_NB}(?:لا|لن)\\s+(?:يطلب|يتطلب|يلزم)${AR_NA}(?!\\s+منك\\s+(?:ابدا\\s+)?(?:رمز|كلمه|بيانات|معلومات))`);
/** A ف-led answer inside a courtesy-condition sentence ("في حال وجود المبلغ في حسابك فيرجى تجاهل …"), not "فلا تتردد". */
const AR_NEXT_CONDITION_ANSWER_RE = new RegExp(`${AR_NB}ف(?:يرجي|لا(?!\\s+تتردد)|سوف|س[يتن]|يمكنك|تجاهل|اعتبر|نرجو)`);
/**
 * An inquiry or fraud-check condition ("في حال وجود أي استفسار …", "في حال لم تقم بهذه العملية …") is a courtesy footer whatever
 * ف-answer it carries (Change Reviewer 8924cf97, Reviewer 2ae6e753); only other subjects ("في حال وجود المبلغ …") are checked.
 */
const AR_NEXT_COURTESY_INQUIRY_RE = new RegExp(
  `^\\s*في\\s+حال(?:ه)?\\s+(?:(?:وجود|كان\\s+لديك|لديك)\\s+(?:اي(?:ه)?\\s+)?(?:استفسار|سوال|سؤال|ملاحظ)[${AR_LETTER}]*|` +
  // "لم تقم/تتعرف" only about this transaction, not "لم تقم بأي إجراء فسيتم إضافة المبلغ" (Change Reviewer 1ff64666, Reviewer 46d750e7).
  `لم\\s+(?:تتعرف\\s+علي|تقم\\s+ب)\\s*(?:هذه|هذا)?\\s*(?:ال)?(?:عمليه|معامله|حركه|دفعه|طلب)${AR_NA})`);
function arNextSentenceAnswers(rawNext: string): boolean {
  const next = rawNext.replace(/[\u064B-\u0652]/g, '');
  // (Change Reviewer e5dbdea7.)
  if (AR_NEXT_COURTESY_INQUIRY_RE.test(next)) return false;
  if (AR_NEXT_COURTESY_CONDITION_RE.test(next) && !AR_NEXT_CONDITION_ANSWER_RE.test(next)) return false;
  if (AR_NEXT_COURTESY_NOUN_RE.test(next) && !AR_ANSWER_RE.test(next) && !AR_NEXT_NOUN_ANSWER_RE.test(next)) return false;
  return AR_NEXT_ANSWER_RE.test(next);
}
/** "سيظهر المبلغ في حسابك خلال 5-7 أيام عمل": the processed money is not there yet. */
const AR_PROCESSED_NOT_YET_RE = new RegExp(
  `${AR_NB}(?:سيظهر|ستظهر|سينعكس|ستنعكس|سيضاف|ستضاف|سيتم\\s+(?:ايداع|اضافه|اظهار))${AR_NA}|${AR_NB}قد\\s+يستغرق[^.\\n]{0,40}?(?:يوم|ايام)${AR_NA}`);
const AR_VERB_GLOSS: Record<string, string> = {
  استرداد: 'refunded', استرجاع: 'refunded', ايداع: 'credited', ارجاع: 'returned', اعاده: 'returned', عكس: 'reversed', معالجه: 'processed',
  رد: 'refunded',
};
/**
 * The Arabic credit clauses of one folded sentence: a verbal noun with its aspect; "معالجه وايداع" is one clause.
 * `debitBeside`: the body also has a sentence that debits an amount. As in English (Change Reviewer 2aa1f668), "معالجه"
 * with no refund noun after it ("تمت معالجة راتبك …", a processed salary) is a credit clause only beside a debit.
 */
function arCreditClauses(sentence: string, debitBeside = false): CreditClause[] {
  if (AR_NOT_A_REFUND_CREDIT_RE.test(sentence)) return [];
  const clauses: CreditClause[] = [];
  const refundObject = new Set<CreditClause>();
  AR_CREDIT_NOUN_RE.lastIndex = 0;
  for (let match = AR_CREDIT_NOUN_RE.exec(sentence); match; match = AR_CREDIT_NOUN_RE.exec(sentence)) {
    const [, prefix, noun] = match;
    const at = match.index;
    const lead = sentence.slice(0, at);
    const clause = clauses[clauses.length - 1];
    const verb = AR_VERB_GLOSS[noun];
    // "معالجه وايداع" (processed and credited) joins the clause; "معالجه استرداد" (processing of a refund) is its object.
    if (clause && at - clause.end <= 2 && clause.verbs[clause.verbs.length - 1] === 'processed') {
      if (prefix === 'و') clause.verbs.push(verb);
      else if (verb !== 'processed') refundObject.add(clause);
      clause.end = at + match[0].length;
      continue;
    }
    if (AR_NOT_A_MOVEMENT_BEFORE_RE.test(lead)) continue;
    if ((noun === 'ارجاع' || noun === 'استرجاع' || noun === 'اعاده') &&
      AR_GOODS_RETURN_AFTER_RE.test(sentence.slice(at + match[0].length))) continue;
    let aspect: ArAspect | null = null;
    if (prefix === 'ب') {
      const merchant = AR_MERCHANT_ASPECT_RE.exec(lead);
      if (merchant) aspect = merchant[1] ? 'negated' : merchant[2] || merchant[3] ? 'pending' : 'settled';
    } else if (prefix !== 'و') {
      if (AR_NEGATED_BEFORE_RE.test(lead)) aspect = 'negated';
      else if (AR_SETTLED_BEFORE_RE.test(lead)) aspect = 'settled';
      else if (AR_PENDING_BEFORE_RE.test(lead) || AR_LEADER_BEFORE_RE.test(lead)) aspect = 'pending';
      else if (lead.trim() === '') aspect = 'headline';
    }
    if (!aspect) continue;
    // One clause per sentence, as in English: a later noun ("وتم عكسه") is the first clause's tail.
    if (clause) break;
    clauses.push({ verbs: [verb], start: at, end: at + match[0].length, ar: aspect });
  }
  return clauses.filter((c) => debitBeside || refundObject.has(c) || !c.verbs.every((verb) => verb === 'processed'));
}
function arCreditSettlement(sentence: string, clause: CreditClause, rawAfter: string, raw?: string): CreditSettlement {
  const after = foldOrthography(rawAfter);
  const lead = sentence.slice(0, clause.start);
  const next = after.split(REFUND_SENTENCE_BREAK_RE).find((text) => text.trim() !== '') ?? '';
  // Without the original text the letter is unknown, so ان stays a leader.
  const informedThat = (leader: RegExpMatchArray): boolean => {
    if (!/^و?ان$/.test(leader[0]) || raw === undefined || !AR_INFORM_BEFORE_RE.test(lead.slice(0, leader.index))) return false;
    const letter = raw[leader.index! + leader[0].length - 2];
    if (letter === 'أ') return true;
    if (letter !== 'ا') return false;
    return !AR_ANSWER_RE.test(sentence.slice(clause.end)) && !arNextSentenceAnswers(next);
  };
  const leaders = [...lead.matchAll(AR_CONDITIONAL_RE)].filter((leader) => !informedThat(leader));
  // Original hamza-below إن is unambiguously conditional with any subject or active verb.
  if (raw) leaders.push(...raw.slice(0, clause.start).matchAll(/(?<![ء-ي])و?إن(?![ء-ي])/g));
  leaders.sort((a, b) => a.index! - b.index!);
  const last = leaders[leaders.length - 1];
  const betweenLeaderAndCredit = last ? lead.slice(last.index! + last[0].length) : '';
  if (hasLeadingCreditCondition(lead) || (last && (!hasPastCreditEvent(lead) || AR_FUTURE_MAIN_CLAUSE_RE.test(sentence.slice(clause.end))) &&
    (!AR_TEMPORAL_LEADER_RE.test(last[0]) || !AR_EVENT_BEFORE_CREDIT_RE.test(betweenLeaderAndCredit) ||
      AR_FUTURE_MAIN_CLAUSE_RE.test(sentence.slice(clause.end)) || clause.ar !== 'settled'))) {
    return { verdict: 'not-settled', reason: 'conditional' };
  }
  if (clause.ar === 'negated') return { verdict: 'not-settled', reason: 'negated' };
  if (clause.ar === 'pending') return { verdict: 'not-settled', reason: 'pending' };
  const tail = sentence.slice(clause.end);
  const thirdParty = AR_THIRD_PARTY_DESTINATION_RE.exec(tail);
  if (thirdParty && !AR_PAID_TO_BEFORE_RE.test(tail.slice(0, thirdParty.index)) &&
    !AR_OWN_DESTINATION_RE.test(tail.slice(thirdParty.index + thirdParty[0].length))) return { verdict: 'refused', reason: 'third-party' };
  if (AR_TAKEN_BACK_RE.test(tail.replace(AR_DEBIT_IN_ERROR_RE, ' ')) ||
    after.split(REFUND_SENTENCE_BREAK_RE).some((text) => !AR_HEDGED_SENTENCE_RE.test(text) && AR_TAKEN_BACK_LATER_RE.test(text))) {
    return { verdict: 'refused', reason: 'taken-back' };
  }
  if (hasPendingCreditStatus(tail)) return { verdict: 'not-settled', reason: 'pending' };
  // As in English (Change Reviewer 1ae30382): "في حال الموافقة" (if approved) leaves the credit conditional, and for a refund
  // "خلال 7 أيام عمل" (within 7 working days) leaves it pending.
  if (AR_TRAILING_CONDITION_RE.test(tail) || hasCreditCondition(tail)) return { verdict: 'not-settled', reason: 'conditional' };
  const windowMatch = AR_TIME_WINDOW_RE.exec(tail);
  if (windowMatch && !AR_DISPLAY_VERB_RE.test(tail.slice(0, windowMatch.index)) &&
    clause.verbs.some((verb) => verb === 'refunded' || verb === 'returned' || verb === 'reversed')) {
    return { verdict: 'not-settled', reason: 'pending' };
  }
  if (clause.verbs.every((verb) => verb === 'processed')) {
    // Oracle v2.2 in Arabic: settled with the instrument's number or a balance line, unless the bank says it is not there yet.
    if ([tail, ...after.split(REFUND_SENTENCE_BREAK_RE)].some((text) => AR_PROCESSED_NOT_YET_RE.test(text))) {
      return { verdict: 'not-settled', reason: 'pending' };
    }
    if (AR_INSTRUMENT_NUMBER_RE.test(sentence) || AR_BALANCE_LINE_RE.test(tail + after)) return { verdict: 'settled' };
    return { verdict: 'unknown', reason: 'processed-only' };
  }
  return { verdict: 'settled' };
}
/**
 * The verdict for one sentence's credit clause; `after` is the text that follows the sentence, and `raw` the sentence before
 * foldOrthography (same offsets), which Arabic needs to tell "إن" (if) from "أن" (that).
 */
export function creditSettlement(sentence: string, clause: CreditClause, after = '', raw?: string): CreditSettlement {
  if (clause.ar) return arCreditSettlement(sentence, clause, after, raw);
  const lead = sentence.slice(0, clause.start).replace(EN_CREDIT_WORDS.coordinated, '');
  const leaders = [...lead.matchAll(EN_CREDIT_WORDS.conditional)];
  if (isAllCapsSentence(sentence)) leaders.push(...lead.matchAll(EN_CAPS_LEADER_RE));
  leaders.sort((a, b) => a.index! - b.index!);
  const last = leaders[leaders.length - 1];
  if (hasLeadingCreditCondition(lead) || (last && (!hasPastCreditEvent(lead) || (isAllCapsSentence(sentence) ? EN_CAPS_MODAL_RE : EN_LOWERCASE_MODAL_RE).test(sentence.slice(clause.end))) && leaderGovernsCredit(sentence, last, clause))) {
    return { verdict: 'not-settled', reason: 'conditional' };
  }
  if (EN_CREDIT_WORDS.negatedBefore.test(lead)) return { verdict: 'not-settled', reason: 'negated' };
  if (clause.nounOnly) {
    if (isUncompletedRefundRequest(sentence)) return { verdict: 'not-settled', reason: 'pending' };
    return hasSettledCreditReceipt(sentence + after)
      ? { verdict: 'settled' } : { verdict: 'not-settled', reason: 'pending' };
  }
  const first = clause.verbs[0];
  if (EN_CREDIT_WORDS.pendingBefore.test(lead) || (/ing$/.test(first) && EN_CREDIT_WORDS.progressiveBefore.test(lead)) ||
    !/ed$/.test(first)) return { verdict: 'not-settled', reason: 'pending' };
  const tail = sentence.slice(clause.end);
  const destination = EN_CREDIT_WORDS.destination.exec(tail);
  if (destination && REFUND_THIRD_PARTY_DESTINATION_RE.test(` ${destination[0]}`)) return { verdict: 'refused', reason: 'third-party' };
  if (refundCreditNotFinal((tail + after).replace(EN_CREDIT_REASON_RE, ' '))) return { verdict: 'refused', reason: 'taken-back' };
  const ownTail = creditQualificationScope(creditOwnTail(tail + after));
  if (hasPendingCreditStatus(ownTail)) return { verdict: 'not-settled', reason: 'pending' };
  if (EN_TRAILING_CONDITION_RE.test(ownTail) || hasCreditCondition(ownTail)) return { verdict: 'not-settled', reason: 'conditional' };
  const windowMatch = EN_TIME_WINDOW_RE.exec(ownTail);
  if (windowMatch && !EN_DISPLAY_VERB_RE.test(ownTail.slice(0, windowMatch.index)) &&
    (clause.verbs.some((verb) => /^(?:refund|revers|return)/i.test(verb)) || EN_REFUND_WORD_RE.test(sentence))) {
    return { verdict: 'not-settled', reason: 'pending' };
  }
  if (clause.verbs.every((verb) => verb.startsWith('process'))) {
    // Oracle v2.2 (CEO 73c34ef8, Change Reviewer 4eee941b): a processed refund is settled when it names the instrument by
    // number or a balance/limit line follows, unless a later sentence says the money is not there yet ("It will reflect in
    // your account within 5-7 working days"); a balance line does not override that. Otherwise it is Review (Q1).
    const later = [tail, ...after.split(REFUND_SENTENCE_BREAK_RE)];
    if (later.some((text) => EN_PROCESSED_NOT_YET_RE.test(text) && (EN_MAY_TAKE_DAYS_RE.test(text) || !REFUND_HEDGED_SENTENCE_RE.test(text)))) {
      return { verdict: 'not-settled', reason: 'pending' };
    }
    // The destination may run onto the next line ("processed to\naccount 1234"): read it up to the sentence's full stop.
    const destination = (tail + after).split(/[.!?](?=\s|$)/)[0];
    if (EN_INSTRUMENT_NUMBER_RE.test(sentence) || EN_INSTRUMENT_NUMBER_RE.test(destination) || EN_BALANCE_LINE_RE.test(tail + after)) {
      return { verdict: 'settled' };
    }
    return { verdict: 'unknown', reason: 'processed-only' };
  }
  return { verdict: 'settled' };
}
const CREDIT_SETTLEMENT_DEBIT_RE = new RegExp(
  String.raw`\b(?:debited|charged|deducted|spent|withdrawn|paid|purchased?)\b|${AR_NB}و?(?:قد\s+)?تم\s+(?:ال)?(?:خصم|شراء|سحب|دفع|سداد)${AR_NA}` +
  // "تمت عملية شراء …", "عملية شراء بمبلغ …", "تم استخدام بطاقتك لشراء …" (Change Reviewer b47be539).
  String.raw`|${AR_NB}عمليه\s+شراء${AR_NA}|${AR_NB}شراء\s+(?:بمبلغ|بقيمه)${AR_NA}|${AR_NB}استخدام\s+بطاقتك${AR_NA}`, 'i');
// The predicate's figures: refundAmounts, plus an Arabic currency word on either side ("250.00 درهم", "مبلغ درهم 250.00").
const AR_CREDIT_AMOUNT_RE = /(\d[\d,]*(?:\.\d+)?)\s*(?:درهم|دراهم|ريال|ر\.س)|(?:درهم|دراهم|ريال)\s*(\d[\d,]*(?:\.\d+)?)/g;
const creditAmounts = (text: string): number[] => [...refundAmounts(text),
  ...[...text.matchAll(AR_CREDIT_AMOUNT_RE)].map((match) => Number((match[1] ?? match[2]).replace(/,/g, '')))];
// A balance or limit line inside a note's sentence ("…، الرصيد المتاح 750.00 درهم", "…, available balance AED 750.00") is not
// a figure of the note's own (D1) (Change Reviewer b47be539).
const BALANCE_SEGMENT_RE = new RegExp(String.raw`\b(?:avl\.?|avail(?:able|\.)?)\s+(?:cr\.?\s+|credit\s+)?(?:bal(?:ance)?|limit)\b[^;\n]*|\bbalance\s+(?:is|:)[^;\n]*|` +
  `${AR_NB}(?:ال)?(?:رصيد|حد)\\s+(?:ال)?متاح${AR_NA}[^;\\n]*`, 'gi');
const noteAmounts = (text: string): number[] => creditAmounts(text.replace(BALANCE_SEGMENT_RE, ' '));
type SettlementSentence = { start: number; text: string; raw: string; clauses: CreditClause[] };
/** One sentence's verdict: a settled clause settles it; otherwise a refusal outranks a note that can be blanked. */
function sentenceSettlement(s: SettlementSentence, after: string): CreditSettlement {
  const verdicts = s.clauses.map((clause) => creditSettlement(s.text, clause, after, s.raw));
  return verdicts.find((v) => v.verdict === 'settled') ?? verdicts.find((v) => v.verdict === 'refused' || v.verdict === 'unknown') ??
    verdicts[0];
}
/** The body's sentences, folded (one character to one, so `start` indexes the original too), with their credit clauses. */
function settlementSentences(original: string): SettlementSentence[] {
  let body = foldOrthography(original);
  // Without a newline this unanchored expression retries every suffix of a long sentence.
  if (body.includes('\n')) body = body.replace(/[^.!?;\n]+\n/g, text =>
    creditAmounts(text).length === 0 && (hasCreditCondition(text) || /\b(?:if|unless|until|whether)\b|(?<![ء-ي])(?:ان|اذا|بشرط|شريطه|في\s+حال)(?![ء-ي])/i.test(text))
      ? text.replace(/\n/g, ' ') : text);
  const spans: { start: number; text: string; raw: string }[] = [];
  let start = 0;
  for (const end of [...[...body.matchAll(REFUND_SENTENCE_BREAK_RE)].map((match) => match.index! + match[0].length), body.length]) {
    if (end > start) spans.push({ start, text: body.slice(start, end), raw: original.slice(start, end) });
    start = Math.max(start, end);
  }
  const debitBeside = spans.some(({ text }) => CREDIT_SETTLEMENT_DEBIT_RE.test(text) && creditAmounts(text).length > 0);
  return spans.map((span) => {
    // An English sentence with an Arabic merchant name keeps the English table unless an Arabic clause is found.
    const ar = ARABIC_RE.test(span.text) ? arCreditClauses(span.text, debitBeside) : [];
    return { ...span, clauses: ar.length ? ar : enCreditClauses(span.text, debitBeside) };
  });
}
/**
 * The veto, in the oracle's first-match order (oracle.md v2 and its v2.1 note).
 * - Beside a separate debit sentence with its own amount (D rules): a credit clause with a figure of its own (D1), a third-party
 *   (D5), taken-back (D6) or processed-only (D7) clause refuses the alert; a conditional (D2), negated (D3) or pending (D4)
 *   clause is blanked and the debit is read again, never as income; a settled clause (D8) leaves the row alone.
 * - Otherwise only a clause carrying the posted amount can veto it, and only when no settled clause carries it (R rules):
 *   such income never posts, and neither does a refund-verb expense whose sentence names no debit.
 */
/**
 * For the launch session's semantic reader (bank-alert-interpreter): with no separate debit, the body's only credit clauses
 * that name a figure are all unsettled, so parseSms's refusal must not come back as a semantic credit. Veto only: a body
 * with no such clause, or with a settled one, returns false.
 */
export function hasOnlyUnsettledCredit(message: string): boolean {
  const sentences = settlementSentences(message);
  if (sentences.some((s) => s.clauses.length === 0 && CREDIT_SETTLEMENT_DEBIT_RE.test(s.text) && creditAmounts(s.text).length > 0)) return false;
  if (creditSourceDisposition(message) === 'review') return true;
  const verdicts = sentences.filter((s) => s.clauses.length > 0 && creditAmounts(s.text).length > 0)
    .map((s) => sentenceSettlement(s, message.slice(s.start + s.text.length)));
  return verdicts.length > 0 && verdicts.every((v) => v.verdict !== 'settled');
}
/**
 * The same question for a reader that takes a bank's bare heading at its word ("Purchase Refund / Amount: 46.20 SAR / At: …",
 * "Refund of AED 45.00 to your card 1234"): only what the text itself leaves open counts, that is a condition, a request, a
 * wait, somebody else's account, or a credit taken back.
 */
export function statesOpenCredit(message: string): boolean {
  if (hasUnsettledCreditToken(message) || hasPendingCreditStatus(message) || hasCreditCondition(message) || isHistoricalCreditClaim(message)) return true;
  return settlementSentences(message).some((s) => creditAmounts(s.text).length > 0 && s.clauses.some((clause) => clause.nounOnly
    ? isUncompletedRefundRequest(s.text) : creditSettlement(s.text, clause, message.slice(s.start + s.text.length), s.raw).verdict !== 'settled'));
}
type BesideDebit = { kind: 'no-debit' } | { kind: 'keep' } | { kind: 'refuse' } | { kind: 'blank'; text: string };
/**
 * The D rules, beside a separate debit sentence with its own amount: a credit note with a figure of its own (D1), a third-party
 * (D5), taken-back (D6) or processed-only (D7) note refuses; a settled note (D8) keeps the row; when every note is conditional
 * (D2), negated (D3) or pending (D4), they are blanked, with any "not there yet" follow-up, for the debit to be read again.
 */
function besideDebit(message: string, sentences: SettlementSentence[]): BesideDebit {
  const credits = sentences.filter((s) => s.clauses.length > 0);
  const debits = sentences.filter((s) => s.clauses.length === 0 && CREDIT_SETTLEMENT_DEBIT_RE.test(s.text) && creditAmounts(s.text).length > 0);
  if (credits.length === 0 || debits.length === 0) return { kind: 'no-debit' };
  const debitAmounts = debits.flatMap((s) => creditAmounts(s.text));
  const blank = (text: string, s: SettlementSentence) => text.slice(0, s.start) + ' '.repeat(s.text.length) + text.slice(s.start + s.text.length);
  let blanked = message;
  let settled = false;
  for (const s of credits) {
    if (noteAmounts(s.text).some((amount) => !debitAmounts.includes(amount))) return { kind: 'refuse' };
    const verdict = sentenceSettlement(s, message.slice(s.start + s.text.length));
    if (verdict.verdict === 'settled') settled = true;
    else if (verdict.verdict === 'not-settled') blanked = blank(blanked, s);
    else return { kind: 'refuse' };
  }
  if (settled || blanked === message) return { kind: 'keep' };
  // "It will reflect in your account within 5-7 working days" after a blanked note goes with it.
  const firstBlank = credits.find((s) => blanked.slice(s.start, s.start + s.text.length).trim() === '')!;
  for (const s of sentences) {
    if (s.start > firstBlank.start && s.clauses.length === 0 && creditAmounts(s.text).length === 0 &&
      (EN_PROCESSED_NOT_YET_RE.test(s.text) || AR_PROCESSED_NOT_YET_RE.test(s.text))) {
      blanked = blank(blanked, s);
    }
  }
  return { kind: 'blank', text: blanked };
}
/**
 * For the launch session's semantic reader: beside a separate debit, parseSms has judged the credit notes (oracle D rules).
 * 'blank': every note is conditional, negated or pending, so the debit stands. 'refuse': a note has a figure of its own, a
 * third party, a take-back or "processed" alone, so Review at most. Either way the reader must not book the note as income.
 */
export function creditNoteBesideDebit(message: string): 'none' | 'keep' | 'blank' | 'refuse' {
  const kind = besideDebit(message, settlementSentences(message)).kind;
  return kind === 'no-debit' ? 'none' : kind;
}
function vetoUnsettledCredit(message: string, parsed: ParsedSms, reparse: (text: string) => ParsedSms | null): ParsedSms | null {
  if (parsed.kind !== 'transaction') return parsed;
  const sentences = settlementSentences(message);
  const credits = sentences.filter((s) => s.clauses.length > 0);
  if (credits.length === 0) return parsed;
  const afterOf = (s: SettlementSentence) => message.slice(s.start + s.text.length);
  const beside = besideDebit(message, sentences);
  if (beside.kind === 'refuse') return null;
  if (beside.kind === 'keep') return parsed;
  if (beside.kind === 'blank') {
    const again = reparse(beside.text);
    return again && again.kind === 'transaction' && again.type === 'income' ? null : again;
  }
  const figures = [parsed.amountFils / 100, parsed.amountFils / 1000];
  if (parsed.originalMinorUnits !== undefined && parsed.originalExponent !== undefined) {
    figures.push(Number(parsed.originalMinorUnits) / 10 ** parsed.originalExponent);
  }
  const carrying = credits.filter((s) => creditAmounts(s.text).some((amount) => figures.includes(amount)));
  const verdicts = carrying.map((s) => ({ s, verdict: sentenceSettlement(s, afterOf(s)) }));
  if (verdicts.length === 0) return parsed;
  if (verdicts.some(({ verdict }) => verdict.verdict === 'settled')) return parsed;
  if (parsed.type === 'income') return null;
  // The expense's own figure in a sentence with no credit clause is the purchase itself ("تمت عملية شراء بمبلغ 250.00 درهم …"),
  // whatever its wording: an unsettled note beside it cannot take it away (Change Reviewer b47be539).
  if (sentences.some((s) => s.clauses.length === 0 && creditAmounts(s.text).some((amount) => figures.includes(amount)))) return parsed;
  const refundVerbExpense = verdicts.every(({ s }) => !CREDIT_SETTLEMENT_DEBIT_RE.test(s.text) &&
    !s.clauses.every((clause) => clause.verbs.every((verb) => verb.startsWith('process'))));
  return refundVerbExpense ? null : parsed;
}
const MANDATE_LIFECYCLE_RE =
  /\b(?:direct debit|auto[ -]?pay|standing order|mandate)\b(?:[^.]|\.\d){0,96}\b(?:will\s+(?:start|begin|commence|activate)|has\s+been\s+(?:created|registered|set\s*up|activated)|is\s+(?:now\s+)?active)\b|\b(?:created|registered|set\s*up|activated)\b(?:[^.]|\.\d){0,64}\b(?:direct debit|auto[ -]?pay|standing order|mandate)\b|تم\s+(?:تسجيل|انشاء|تفعيل)[^\n]{0,64}(?:امر\s+)?(?:خصم\s+(?:تلقايي|مباشر)|تعليمات\s+مستديمه)/iu;
const CONDITIONAL_PAYOUT_RE =
  /\b(?:merchant|business|seller|vendor|restaurant|platform|marketplace|aggregator|acquirer|sales?|delivery|courier|rider|driver)\b(?:[^.]|\.\d){0,160}\b(?:when|once|if)\s+(?:you\s+)?(?:are\s+)?(?:eligible|qualif(?:y|ied))\b|\b(?:merchant|business|seller|vendor|restaurant|platform|marketplace|aggregator|acquirer|sales?|delivery|courier|rider|driver)\b(?:[^.]|\.\d){0,160}\b(?:after\s+(?:(?:your\s+)?registration|you\s+(?:register|sign\s+up|open\s+(?:an?\s+)?account)|opening\s+(?:an?\s+)?account)|upon\s+(?:registration|sign[ -]?up|account\s+opening))\b/iu;
const CONDITIONAL_MOVEMENT_RE =
  /\b(?:salary|payroll|wages|wps|monthly\s+pay|remuneration|emoluments?|refund|payout|settlement|proceeds|earnings|disbursement)\b(?:[^.]|\.\d){0,144}\b(?:if|when|once|upon)\s+(?:it\s+is\s+|you\s+are\s+)?(?:approved|authori[sz]ed|verified)\b|\b(?:salary|payroll|wages|wps|monthly\s+pay|remuneration|emoluments?|refund|payout|settlement|proceeds|earnings|disbursement)\b(?:[^.]|\.\d){0,144}\bafter\s+(?:completing\s+)?(?:onboarding|registration|verification|account\s+opening)\b/iu;

/**
 * Currency-bound patterns compile from the ACTIVE MARKET's currency aliases
 * (AED/Dhs for the UAE, SAR/SR for Saudi...) and are lazily recompiled when
 * the market changes. Everything else in the grammar is market-agnostic.
 */
let AED_AMOUNT_RE = /x^/g;
let AED_SUFFIX_RE = /x^/g;
let MIN_DUE_RE = /x^/;
let TOTAL_DUE_RE = /x^/;
let CARD_PAYMENT_DUE_TOTAL_RE = /x^/;
let GENERATED_CARD_TOTAL_RE = /x^/;
let TOTAL_OF_MINIMUM_DUE_RE = /x^/;
let CARD_PAYMENT_ACCOUNT_POSTING_RE = /x^/;
/** TOTAL_DUE_RE's LABEL without its figure — see statementTotalFils. */
let TOTAL_DUE_LABEL_RE = /x^/;
let AR_MIN_DUE_RE = /x^/;
let AR_TOTAL_DUE_RE = /x^/;
let AR_TOTAL_DUE_LABEL_RE = /x^/;
let OUTSTANDING_RE = /x^/;
let BARE_BALANCE_RE = /x^/;
let SNAPSHOT_RE = /x^/;
let PLAIN_BALANCE_RE = /x^/;
let CARD_PAYMENT_RE = /x^/;
let CARD_RECEIPT_DATE_RE = /x^/;
let FIELD_LIST_DATE_RE = /x^/;
let FIRST_LOCAL_AMOUNT_RE = /x^/;
let DEBIT_WORDS = /x^/;
let SENT_MONEY_RE = /x^/;
let PAYMENT_FOR_RE = /x^/;
let FX_PREFIX_RE = /x^/;
let FX_SUFFIX_RE = /x^/;
/** ISO codes outside the offline table; matched only during a rate pass. */
let EXT_FX_PREFIX_RE = /x^/;
let EXT_FX_SUFFIX_RE = /x^/;
let compiledForMarket = '';

/**
 * CURRENCIES OUTSIDE THE OFFLINE TABLE ARE NEVER SILENTLY DROPPED.
 *
 * The table above is an approximation for ~40 travel corridors. A purchase
 * in any other ISO currency (NGN, ISK, UZS ...) used to make the whole alert
 * unparseable. Such a figure is now read in a second, explicit pass with a
 * rate supplied by the caller:
 *
 *   - 'reference': a dated provider quote already known on the device. The
 *     row posts converted, labelled `fxSource: 'reference'` with its date.
 *   - 'probe': rate 1, used only to recover the parsed facts (merchant, card,
 *     date, amount) so the purchase can wait in Review in its own currency
 *     until a rate exists. A probe row is NEVER returned as a posting.
 *
 * Outside those passes the extended codes are not matched at all, so every
 * alert the parser already handled parses exactly as before.
 */
type ExtendedRate = { rate: number; source: 'reference' | 'probe'; date?: string };
let extendedRates: ((code: string) => ExtendedRate | null) | null = null;
/**
 * Extended codes that are also everyday uppercase words or brands ("ALL 3
 * ITEMS", "TOP UP 50", "PEN 2"). Reading them as money is worse than asking.
 */
const EXTENDED_CODE_DENYLIST = new Set(['ALL', 'TOP', 'CUP', 'PEN', 'MOP', 'SOS', 'BOB', 'BAM', 'AMD']);
const extendedCurrencyCodes = (local: string): string[] => Object.keys(CURRENCY_MINOR_UNITS).filter((code) =>
  !(code in UNITS_PER_USD) && code !== local && !EXTENDED_CODE_DENYLIST.has(code) &&
  currencyExponent(code) !== null && !['BOV', 'CHE', 'CHW', 'COU', 'MXV', 'USN', 'UYI', 'XAD', 'XCG'].includes(code));

/**
 * The words that may sit between "your" and "card" in a card-settlement
 * clause. They are the PRODUCT NAME and nothing else — "your ADIB Covered
 * Card", "your RAKBANK Credit Card" — which is why the gap had to be widened
 * past one word in the first place.
 *
 * Tempering it is what stops the phrase crossing into the next clause. Each of
 * the listed words ENDS the noun phrase (a bill is not a card; "using" starts
 * a new prepositional phrase), so none of them can appear inside a card's own
 * name, and a card reached through one of them was never what the payment was
 * made towards.
 */
// The separator is `\s+` OR a dot glued to the next word. ADCB writes the
// abbreviation with no space — "towards Cr.Card XXX7720" — and requiring
// whitespace meant that spelling was not a card payment at all: it booked as
// plain spending with transferHint false, and since the account-side leg of the
// same settlement also parses, one payment landed on the ledger TWICE.
// `\.(?=\w)` and not `\.` so a sentence boundary cannot be crossed: "…towards
// your account. Card 1234 was used…" must stay two clauses.
const CARD_GAP =
  String.raw`(?:(?!(?:bill|invoice|loan|finance|mortgage|account|utility|electricity|water|instal?ment|using|via|with|through|from|to|for|by|on|at|and|of)\b)\w+(?:\s+|\.(?=\w))){0,3}?card`;

/**
 * WHICH card or account a balance figure belongs to, when the bank names it
 * between the balance noun and the figure: "available credit limit ON YOUR
 * RAKBANK CREDIT CARD ENDING 4711 is now AED 50,000.00".
 *
 * ONE string, used by both SNAPSHOT_FIGURE (which reads the figure AS a
 * balance) and BALANCE_PREFIX_RE (which stops extractAmountFils reading the
 * same figure as an AMOUNT). Those two were written separately and drifted:
 * the amount-side copy allowed only `(credit|debit|covered)? (card|a/c|account)`
 * and only the spellings `ending`/`ending with`, while the snapshot-side copy
 * also took `ending in`, `acct` and `a/c`. Every phrasing in the gap between
 * them was read as a balance by one and as a PURCHASE by the other:
 *
 *   "Available balance on your account ending IN 1234 is AED 42,000.00"
 *     -> a AED 42,000 expense whose snapshot is the same AED 42,000, which the
 *        doc-comment on extractAmountFils says must never happen again;
 *   "Your available credit limit on your RAKBANK Credit Card ending 4711 is
 *    now AED 50,000.00"
 *     -> a AED 50,000 expense, and with a payment sentence in front of it a
 *        AED 50,000 CARD PAYMENT that never happened.
 *
 * Sharing the string is the fix, not widening either copy: they cannot drift
 * again. The card side reuses CARD_GAP so an issuer and product name can sit
 * inside the phrase ("your ADIB Covered Card"), and the account side takes the
 * same tempered gap so an account TYPE can ("your savings account 1234").
 * Both gaps are bounded and both sit INSIDE an "on/for/of/in your ..." phrase
 * that has to start immediately after the balance noun, so neither can reach
 * across a sentence and swallow a real amount.
 */
const ACCOUNT_GAP =
  String.raw`(?:(?!(?:bill|invoice|loan|finance|mortgage|utility|electricity|water|instal?ment|using|via|with|through|from|to|for|by|on|at|and|of)\b)\w+\s+){0,2}?(?:a\/?c|acct?|account)`;
// "Your available balance on account XXX2501 as of 02/10/2026 is AED 5,450"
// is a balance enquiry reply. The dated qualifier sat between the noun and its
// figure, so the figure was not read as a balance and became an AED 5,450
// expense titled "Account debit".
const BALANCE_AS_OF =
  String.raw`(?:\s*,?\s*as\s+(?:of|on|at)\s+\d{1,2}[/.\-](?:\d{1,2}|[A-Za-z]{3})[/.\-]\d{2,4}` +
  String.raw`(?:\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)?)?`;
const BALANCE_REF_CLAUSE =
  String.raw`(?:\s*(?:on|for|of|in)\s+(?:your\s+)?(?:${CARD_GAP}|${ACCOUNT_GAP})` +
  String.raw`\s*(?:no\.?|number|ending(?:\s+(?:in|with))?)?\s*[\dXx*•\-]{0,16})?` + BALANCE_AS_OF;

/**
 * Units of each currency per 1 USD — cross rates derive from this table.
 *
 * A code that is NOT in here is not merely left unconverted: extractForeignAmount
 * refuses it, and on the multi-line alert shape that quotes only the foreign
 * figure ("Credit Card Purchase / Card No XXXX3644 / THB 1,850.00 / SOME SHOP /
 * …") there is no local figure to fall back to, so parseSms returns null and
 * the transaction disappears with no row and no error. The table held 19 codes
 * and none of the mainstream UAE travel and remittance corridors — Thailand,
 * Singapore, Hong Kong, Sri Lanka, Nepal, Bangladesh, Jordan — so a holiday's
 * worth of spending simply never arrived.
 *
 * These rates are a FALLBACK and are labelled as one: every row converted here
 * carries `fxSource: 'fallback'`, which is what tells fx.ts the figure may be
 * corrected later. An approximate rate on a visible row beats an exact rate on
 * a row that does not exist.
 */
const UNITS_PER_USD: Record<string, number> = {
  USD: 1, AED: 3.6725, SAR: 3.75, EUR: 0.85, GBP: 0.74, QAR: 3.64,
  KWD: 0.307, BHD: 0.377, OMR: 0.385, INR: 83.5, PKR: 283, PHP: 56,
  EGP: 48, CAD: 1.37, AUD: 1.52, JPY: 150, CNY: 7.2, CHF: 0.8, TRY: 41,
  JOD: 0.709, THB: 34, SGD: 1.29, HKD: 7.8, KRW: 1370, MYR: 4.3,
  IDR: 16200, LKR: 300, NPR: 134, BDT: 120, ZAR: 18, VND: 25400,
  SEK: 10.5, NOK: 10.7, DKK: 6.4, PLN: 3.9, ILS: 3.7, MAD: 9.8, LBP: 89500,
  // Current official reference rates when this parser version shipped. These
  // remain visibly labelled as fallback conversions and fx.ts may replace
  // them with the transaction-date rate later.
  AZN: 1.7, GEL: 2.6198,
};

function ensureCurrencyPatterns(): void {
  const m = getActiveMarket();
  if (compiledForMarket === m.id) return;
  compiledForMarket = m.id;
  // The aliases are folded with the same function the MESSAGE is folded with.
  // Without this the UAE symbol regresses to null the moment normalisation
  // lands: the pack writes "د\.إ", the input becomes "د.ا", and they stop
  // matching. Folding only touches Arabic letters, digits and separators —
  // never a backslash or a dot — so folding a regex SOURCE is safe.
  const aliases = m.currency.aliases.map(foldOrthography);
  const CUR = aliases.join('|');
  const PREFIX = localMoneyPrefixPattern(aliases);
  // Some banks omit the leading zero for sub-unit purchases ("AED .99").
  // Keep that form currency-anchored: accepting a bare ".99" anywhere would
  // turn decimal fragments in references and balances into transactions.
  const FIGURE = String.raw`(?:[\d,]+(?:\.\d{1,2})?|\.\d{1,2})`;
  // A few real bank templates punctuate the currency code itself ("AED.
  // 3,500.00 deposited to a/c"). Treat that full stop as label punctuation,
  // not as part of the amount. Require whitespace after label punctuation:
  // without it, "AED.99" loses its decimal and inflates 99 fils to AED 99.
  AED_AMOUNT_RE = new RegExp(`${PREFIX}\\s*(${FIGURE})`, 'gi');
  // See fieldListPostingDate: the date field directly after the MOVEMENT
  // amount field. FIRST_LOCAL_AMOUNT_RE finds that field (a field list states
  // the movement before the balance); FIELD_LIST_DATE_RE is anchored to it and
  // requires the date to END its field — line end, end of text, or the
  // balance field of a list flattened onto one line — so a date that runs on
  // into prose ("AED 250.00 01/12/2028 at …") is not a field.
  FIRST_LOCAL_AMOUNT_RE = new RegExp(`(?<![A-Za-z])(?:${PREFIX})\\s*${FIGURE}`, 'i');
  FIELD_LIST_DATE_RE = new RegExp(
    `^(?:${PREFIX})\\s*${FIGURE}(?:[^\\S\\n]*\\n[^\\S\\n]*|[^\\S\\n]+)` +
      // FAB states the same field with a two-digit year as often as four.
      `(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{4}|\\d{2})(?!\\d)(?![/.-]\\d)` +
      `(?=[^\\S\\n]*(?:\\n|$)|[^\\S\\n]+(?:bal(?:ance)?|avl|avail(?:able)?)\\b)`,
    'i');
  // The trailing guard covers Arabic too: without it "50 دار" would read its
  // first two letters as the currency symbol and invent an amount.
  AED_SUFFIX_RE = new RegExp(
    `(${FIGURE})\\s*(?:${CUR})(?![A-Za-z${AR_LETTER}])`, 'gi');
  // "Min Amt AED 154.32" is the abbreviated card-summary spelling of the same
  // figure. Missing it loses the bank-stated minimum even when the statement
  // total and deadline remain readable.
  // The observed "Pay min. AED462.48 ... AED241.50 late fees" footer labels
  // only the minimum. Keep the pay verb and dot so neither bare "min" nor
  // the later late-fee amount can supply it; the total remains independent.
  MIN_DUE_RE = new RegExp(
    `(?:min(?:imum)?(?:\\s+|\\.\\s*)(?:(?:amount\\s+)?due(?:\\s+amount)?|payment(?:\\s+(?:of|due))?|amt(?:\\s+due)?)|\\bpay\\s+min\\.)\\s*(?:of|:|is|[-\u2013](?=\\s))?\\s*(?:${PREFIX})\\s*(${FIGURE})`, 'i');
  // "Closing balance" and "statement balance" are what a statement calls its
  // total. Without them the branch fell through to first-amount extraction and
  // recorded the MINIMUM as the statement total — AED 425 owed on a AED 8,500
  // statement, which is the same class of error as reading a balance as an
  // amount, only quieter.
  //
  // "Amount due", "total outstanding" and "statement amount" are the same
  // figure under three more spellings, and all three were still falling
  // through to that first-amount fallback — so a statement that stated its
  // minimum FIRST recorded the minimum as the total, which is the exact
  // failure this pattern exists to prevent. The bare "amount due" alternative
  // needs the minimum guard, because "MINIMUM amount due AED 425.00" contains
  // it verbatim: without the lookbehind, widening this pattern would have
  // caused the very bug it is closing.
  // The LABEL is compiled on its own as well as with its figure, because
  // malformed balance sanitization must distinguish an obligation total from
  // an optional account snapshot. See sanitizeLocalMoney.
  const TOTAL_DUE_LABEL =
    // ADCB inserts this exact qualifier between the total label and amount.
    // Keep it literal: arbitrary text here could capture a minimum or late fee.
    `(?:total\\s+(?:(?:amount|amt)\\s+due|due(?:\\s+to\\s+avoid\\s+fin\\.\\s+charges)?|billed\\s+am(?:oun)?t|outstanding(?:\\s+(?:amount|balance))?)` +
    // A bill heading states its amount directly. Anchor the clause so
    // "minimum payment for credit card bill" cannot masquerade as a total.
    `|(?:^|[.!?;\\n]\\s*)(?:your\\s+)?(?:credit|covered)\\s+card\\s+bill` +
    `|closing\\s+balance|statement\\s+balance|new\\s+balance|statement\\s+amount` +
    // "Your statement for September 2026 is AED 8,900.40" states the total as
    // the statement's own amount. Anchored to a month name, so a sentence
    // about a statement in general cannot lend its figure to the total.
    `|statement\\s+(?:for|of)\\s+(?:the\\s+month\\s+(?:of\\s+)?)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?(?:[\\s,]+\\d{2,4})?` +
    // Emirates NBD's due reminder writes "Total Amt - AED 2,345.67; Min Amt -
    // AED 117.28". The bare abbreviation is a total only with that dash
    // label, so a purchase that merely mentions a "total amt" is untouched.
    `|total\\s+amt(?=\\s*[-\u2013]\\s)` +
    `|(?<!\\bmin\\s)(?<!\\bmin\\.\\s)(?<!\\bminimum\\s)amount\\s+due)`;
  TOTAL_DUE_RE = new RegExp(
    `${TOTAL_DUE_LABEL}\\s*(?:of|is|:|[-\u2013](?=\\s))?\\s*(?:${PREFIX})\\s*(${FIGURE})`, 'i');
  // This generated-statement sentence states the full amount immediately
  // after its credit-card identity, without a separate "total due" label.
  // Keep both the statement subject and issued tense; a payment, purchase,
  // headroom or minimum elsewhere cannot supply the debt.
  GENERATED_CARD_TOTAL_RE = new RegExp(
    `\\bstatement\\s+for\\s+(?:your\\s+)?(?:[A-Za-z]+\\s+){0,3}(?:credit|covered|charge)\\s+card\\s+[Xx*\u00b7\u2022\\d-]{4,24}\\s+of\\s+(?:${PREFIX})\\s*(${FIGURE})\\s+has\\s+been\\s+(?:generated|issued)\\b`, 'i');
  // "Total of X, minimum of Y is due by ..." names the two obligations
  // together. Bare "total of" can describe rewards and is never enough.
  TOTAL_OF_MINIMUM_DUE_RE = new RegExp(
    `\\btotal\\s+of\\s+(?:${PREFIX})\\s*(${FIGURE})\\s*(?:,|and|&)\\s*minimum\\s+of\\s+(?:${PREFIX})\\s*(${FIGURE})\\s+(?:is|are)\\s+due\\s+(?:by|on)\\b`, 'i');
  // Bind the funding identity, primary Amount and its Date in one field list.
  // A separate fee Amount/Date cannot repair an unreadable primary field.
  CARD_PAYMENT_ACCOUNT_POSTING_RE = new RegExp(
    `${CARD_PAYMENT_ACCOUNT_FIELD_RE.source}\\s*(?:no\\.?|number)?\\s*:?\\s*[Xx*\u00b7\u2022\\d-]{1,64}(?:\\s+[Xx*\u00b7\u2022\\d-]{1,64})?\\s+amount\\s*:\\s*(?:${PREFIX})\\s*(${FIGURE})\\s*(?:[,;]\\s*)?date\\s*:\\s*(\\d{1,2})[/.-](\\d{1,2})[/.-](\\d{2,4})(?=\\s|$|[.,;](?!\\d))`, 'i');
  CARD_PAYMENT_DUE_TOTAL_RE = new RegExp(
    `\\bcard\\b[^.\\n]{0,96}?\\bpayment\\s+is\\s+due\\s+on\\s+` +
    `\\d{1,2}[-\\s]+[A-Za-z]{3,9}(?:[-\\s]+\\d{2,4})?\\s+is\\s+` +
    `(?:${PREFIX})\\s*(${FIGURE})`, 'i');
  TOTAL_DUE_LABEL_RE = new RegExp(TOTAL_DUE_LABEL, 'i');
  // Arabic renders the currency AFTER the figure as often as before it
  // ("3,240.00 درهم"), so both due patterns make it optional on the left.
  // MIN_DUE_RE was English-only, which left every Arabic statement with a null
  // minimum — and a statement with no minimum produces no reminder.
  AR_MIN_DUE_RE = new RegExp(
    `(?:الحد الادني للدفع|الحد الادني المستحق|الحد الادني)\\s*(?:هو|:)?\\s*(?:${PREFIX})?\\s*(${FIGURE})`, 'i');
  const AR_TOTAL_DUE_LABEL =
    `(?:اجمالي المبلغ المستحق|المبلغ الاجمالي المستحق|اجمالي المستحق` +
    // The existing Arabic statement heading names amount due immediately
    // after the card. A minimum qualifier in between must not match it.
    `|كشف حساب البطاقه(?: الايتمانيه)?\\s+\\d{4}\\s+المبلغ المستحق` +
    // The same heading worded with the card's own label: "كشف حساب البطاقة
    // المنتهية 4833: المبلغ المستحق" / "بطاقة الائتمان المنتهية بـ 1234:
    // المبلغ المستحق". Still anchored to the card digits immediately before.
    `|(?:كشف حساب\\s+)?(?:ال)?بطاقه(?:\\s+(?:ال)?(?:ايتمانيه|ايتمان))?\\s+المنتهيه(?:\\s+بـ*)?\\s*\\d{4}\\s*[:،,]?\\s*المبلغ المستحق)`;
  AR_TOTAL_DUE_RE = new RegExp(
    `${AR_TOTAL_DUE_LABEL}\\s*(?:هو|:)?\\s*(?:${PREFIX})?\\s*(${FIGURE})`, 'i');
  AR_TOTAL_DUE_LABEL_RE = new RegExp(AR_TOTAL_DUE_LABEL, 'i');
  OUTSTANDING_RE = new RegExp(
    `\\boutstanding(?:\\s+(?:amount|balance))?\\s*(?:is|:|of)?\\s*(?:${PREFIX})?\\s*(${FIGURE})`, 'i');
  // A bare "Balance AED 9774.87" line. This is the balance footer of the
  // BIGGEST family in the real corpus (the multi-line block, #6/#13/#42/#101…)
  // and of every Wio shape, and neither SNAPSHOT_RE (which wants an
  // avl/available/remaining/total prefix) nor PLAIN_BALANCE_RE (which wants
  // your/current/new/net/a-c) could see it — so the corpus split silently into
  // a balance-bearing half and a balance-less half depending on whether the
  // bank happened to write "Available".
  //
  // Tight on purpose: the word has to OPEN a line or a clause and the currency
  // has to follow it immediately, so a passing mention ("...and the balance
  // updated") quotes nothing. A masked figure ("Balance AED ····5193.16")
  // fails the digit class and stays unknown rather than being guessed at.
  BARE_BALANCE_RE = new RegExp(
    `(?:^|[\\n.;])\\s*bal(?:ance)?\\s*(?:is|:)?\\s*(?:${PREFIX})\\s*(${FIGURE})`, 'i');
  // WHAT SEPARATES A BALANCE NOUN FROM ITS FIGURE, and nothing else.
  //
  // This used to be a bounded run of "any character that is not a digit or a
  // mask" — and what sits between the noun and the figure is routinely an
  // ACCOUNT NUMBER, which is digits. "Avl bal for a/c 9988 is AED 7,500.00"
  // therefore recorded a balance of AED 9,988.00: the gap stopped at the first
  // digit it met, which was the account's, and the real balance three words
  // later was never read. Every bank that names the account in its balance
  // footer had the same wrong figure stored, and a snapshot is what the Wallet
  // headline and the card-owed figure are computed from.
  //
  // Two changes, and they work as a pair:
  //   1. the account/card reference is matched EXPLICITLY, digits included, so
  //      the pattern steps over it instead of stopping on it;
  //   2. the figure must be introduced by a CURRENCY TOKEN, so nothing else
  //      that happens to be a number can be picked up in its place.
  // Neither alone is enough: (1) without (2) still reads a bare number, and
  // (2) without (1) simply loses the message.
  //
  // The currency requirement also keeps the masked-figure protection the old
  // digit class provided — "Avl Bal AED ····9235.93" has no digit run directly
  // after its currency token, so it stays unknown rather than reporting the
  // 9,235.93 fragment of a balance that may really be 129,235.93.
  // The currency may sit on EITHER side of the figure — "Avl Limit AED 5,939.00"
  // and "Avl bal 9,262.00 AED" are both real and both common — so the two
  // positions are alternatives, not a choice. Each branch captures the number;
  // `figureOf` below takes whichever one matched, which is why callers must
  // never index a fixed group for the amount.
  const SNAPSHOT_FIGURE =
    BALANCE_REF_CLAUSE +
    `\\s*(?:is|:|\\.|-|,)?\\s*(?:now|currently)?\\s*` +
    `(?:(?:${PREFIX})\\s*(${FIGURE})|(${FIGURE})\\s*(?:${CUR})(?![A-Za-z${AR_LETTER}]))`;
  // "Avl. Cr.limit is AED4417.96" is how ADCB writes the available headroom on
  // every card alert it sends — six of them in the real corpus — and the
  // separator after "Cr" is a FULL STOP, not a space. Requiring whitespace
  // there meant none of them quoted a limit at all, so an ADCB card showed no
  // headroom and its statement had nothing to reconcile against.
  SNAPSHOT_RE = new RegExp(
    `(?:avl|avail(?:able)?|remaining|total)\\.?\\s*(?:cr(?:edit)?\\.?\\s*)?(limit|bal(?:ance)?|outstanding)` +
      SNAPSHOT_FIGURE, 'i');
  // "Your balance is AED 401913.68" — balance quotes without an Avl/Total
  // prefix. Kept separate so bare "limit" mentions (daily limits, offers)
  // still need the availability prefix above.
  PLAIN_BALANCE_RE = new RegExp(
    `(?:your|current|new|updated|net|a\\/?c(?:count)?)\\s+bal(?:ance)?` + SNAPSHOT_FIGURE, 'i');
  // The word gap between "your" and "card" was ONE word, and the product name
  // every Islamic and most conventional issuers use is two — "your ADIB
  // Covered Card", "your RAKBANK Credit Card". A card-BILL settlement was
  // therefore parsed as fresh spending titled "Card purchase" with no transfer
  // hint: the exact double-count this branch exists to prevent, since the
  // card's own statement is already on the ledger.
  //
  // The second alternative is a word-order variant, not a synonym: "We have
  // received your payment of AED X towards your ... Card" puts "your" before
  // "payment", which the received/credited/processed form cannot reach however
  // wide its word gap is.
  //
  // The gap is TEMPERED (see CARD_GAP): widening it to three bare words let
  // the phrase step out of its own clause and land on a card mentioned in the
  // next one — "payment of AED 200.00 has been received for your electricity
  // bill using card 1234" was booked as a card settlement, so a real AED 200
  // utility bill left the spending total (transferHint means "not spending")
  // and the debit card was re-typed as credit.
  CARD_PAYMENT_RE = new RegExp(
    `payment\\s+(?:of\\s+(?:${CUR})\\s*[\\d,.]+\\s+)?(?:is\\s+|was\\s+|has\\s+been\\s+)?(?:received|credited|processed)\\s+(?:towards?|to|on|for)\\s+(?:your\\s+)?${CARD_GAP}` +
      `|received\\s+your\\s+payment\\s+(?:of\\s+(?:${CUR})\\s*[\\d,.]+\\s+)?(?:towards?|to|for|against)\\s+(?:your\\s+)?${CARD_GAP}` +
      `|payment\\s+of\\s+(?:${CUR})\\s*[\\d,.]+\\s+against\\s+(?:your\\s+)?${CARD_GAP}` +
      // ADIB receipt order: "your payment of AED 100.00 on 7/29/2020 for card
      // ending with **0121 has been credited". The destination card appears
      // BEFORE the credit verb, so the receipt-first alternatives above can
      // never reach it. Keep the optional gap to a date only; this must not
      // cross a bill/payee clause and turn a utility payment into settlement.
      `|(?:your\\s+)?payment\\s+of\\s+(?:${CUR})\\s*[\\d,.]+(?:\\s+on\\s+\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4})?\\s+for\\s+(?:your\\s+)?${CARD_GAP}\\s*(?:no\\.?|number|ending(?:\\s+(?:in|with))?)?\\s*[\\dXx*•-]{0,20}\\s+(?:has\\s+been|was|is)\\s+credited\\b` +
      // Card-first receipt order: "Payment of AED 412.30 towards your Credit
      // Card ending 5531 on 02/03/2026 was received". The card (and an
      // optional date) sit between "towards" and the receipt verb.
      `|payment\\s+of\\s+(?:${CUR})\\s*[\\d,.]+(?:\\s+on\\s+\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4})?\\s+towards?\\s+(?:your\\s+)?${CARD_GAP}\\s*(?:no\\.?|number|ending(?:\\s+(?:in|with))?)?\\s*[\\dXx*•-]{0,20}(?:\\s+on\\s+\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4})?\\s+(?:has\\s+been|was|is)\\s+(?:received|credited)\\b` +
      `|received\\s+payment\\s+for\\s+your\\s+${CARD_GAP}` +
      `|thank\\s+you\\s+for\\s+(?:your\\s+)?payment[^\\n]{0,48}?(?:towards?|to|for|against)\\s+(?:your\\s+)?${CARD_GAP}` +
      `|card\\s+(?:no\\.?\\s*)?[\\dXx*•]*\\s*has\\s+been\\s+paid` +
      // ADIB account-side subject order: "AED 42.10 payment for your Covered
      // Card was debited from your account". The card/settlement subject comes
      // before the debit verb, so the existing "debited ... towards payment"
      // alternative cannot reach it. Keep the destination card immediately
      // after payment-for and require the explicit debit-from-your-account
      // clause so an ordinary merchant "payment for X" cannot become a transfer.
      `|(?:${CUR})\\s*[\\d,.]+\\s+payment\\s+for\\s+(?:your\\s+)?${CARD_GAP}\\s+(?:was|has\\s+been|is)\\s+(?:debited|deducted)\\s+from\\s+your\\s+(?:account|a\\/?c)\\b` +
      // THE ACCOUNT-SIDE LEG. "AED 5,000.00 has been debited from your account
      // 1234 towards the payment of your Credit Card 4110" states a settlement
      // in the debit voice, and every alternative above is written in the
      // receipt voice ("received", "credited", "thank you for your payment").
      // Without this the leg fell through to the generic path and was imported
      // as AED 5,000 of SPENDING — the card was paid and the month showed the
      // payment twice, once as an expense and once as the receipt.
      //
      // It is also what makes `cardPaymentSide` reachable on this side at all:
      // CARD_PAYMENT_DEBIT_LEG_RE only ever runs inside this branch, so
      // dedupe.ts's settlement pairing had one of its two legs permanently
      // invisible.
      `|towards?\\s+(?:the\\s+)?(?:payment|settlement|repayment)\\s+of\\s+(?:your\\s+)?${CARD_GAP}` +
      // Al Rajhi's field list: "Credit Card:Payment / Card:Visa 7868 / Amount:SR 80".
      `|^\\s*credit\\s+card\\s*:\\s*payment\\s*\\n(?![\\s\\S]*\\b(?:due|please|kindly|reminder)\\b)` +
      // The same in Arabic: "بطاقة ائتمانية:سداد", Al Jazira's "بطاقة إئتمانية: تسديد", "سداد بطاقة ائتمانية".
      `|^\\s*(?:(?:ال)?بطاقه\\s+(?:ال)?ايتمان(?:يه)?\\s*:\\s*(?:سداد|تسديد)|(?:سداد|تسديد)\\s+(?:ال)?بطاقه\\s+(?:ال)?ايتمان(?:يه)?)\\s*\\n(?![\\s\\S]*(?:استحقاق|مستحق|يرجي|يرجى|قبل تاريخ|اخر موعد))`, 'i');
  // The exact subject-first receipt alternative above, with its own date
  // captured. No other card-payment wording inherits this bank's date order.
  CARD_RECEIPT_DATE_RE = new RegExp(
    `\\b(?:your\\s+)?payment\\s+of\\s+(?:${CUR})\\s*[\\d,.]+\\s+on\\s+(\\d{1,2})[/-](\\d{1,2})[/-](\\d{2}|\\d{4})\\s+for\\s+(?:your\\s+)?${CARD_GAP}\\s*(?:no\\.?|number|ending(?:\\s+(?:in|with))?)?\\s*[\\dXx*•-]{0,20}\\s+(?:has\\s+been|was|is)\\s+credited\\b`, 'i');
  // "Payment for GINNYS PLUS TRADING of AED 2.25 has been made using Credit
  // Card ending with 4110." The payee sits BEFORE the amount with none of the
  // prepositions MERCHANT_RE looks for, so every message in this format
  // arrived titled "Card purchase" — a third of one user's unread report, and
  // rows that could never group into a merchant or a subscription.
  PAYMENT_FOR_RE = new RegExp(
    `payment\\s+for\\s+([A-Za-z0-9][^\\n]{1,48}?)\\s+of\\s+(?:${CUR})\\s*[\\d,]`, 'i');
  // "was used" but not "has been used" cost the whole perfect tense — the
  // commonest verb form in UAE card alerts. On a credit card the message then
  // flipped to income; on an Islamic "Covered Card", which names neither
  // credit nor debit, it matched nothing at all and the purchase VANISHED.
  // The trailing card clause covers alerts with no verb whatsoever
  // ("AED 250.00 to ETISALAT via Credit Card 1234").
  // `\bpaid\b` and not bare `paid`: POSTPAID and PREPAID both contain it, and
  // "your Etisalat postpaid bill is due on 03/09" is the single commonest
  // telecom reminder in the UAE. Unanchored, that noun made hasDebit true, and
  // isBillDue requires !hasDebit — so the reminder became a posted expense for
  // money the user had not yet sent. Same failure the `payment(?!\s+due)`
  // guard beside it exists to prevent, one word later.
  // "transaction of" stays a debit word even after "credit": "Visa Credit
  // transaction of AED 350.00 at NOON.COM on card …" is a CARD purchase. The
  // account-side "A credit transaction of … Description: SALARY" is handled at
  // the call site (see creditTransactionOnly), not by weakening this list.
  DEBIT_WORDS = new RegExp(
    // "You were paid AED 450.00 by ACME LLC" is the one use of "paid" where the reader gets it.
    `purchase|debit(?:ed)?|deducted|spent|(?<!\\byou(?:\\s+(?:were|got|have\\s+been)|['’]ve\\s+been)\\s)\\bpaid\\b|payment(?!\\s+(?:due|of\\s+(?:${CUR})[\\d,. ]+(?:is\\s+)?received))|withdraw(?:n|al)?|\\bused\\b|utilis(?:e|ed)|utiliz(?:e|ed)|swiped|tapped|transacted|transaction\\s+(?:of|amount)|cash\\s+advance|charged|(?:via|using|through)\\s+(?:your\\s+)?(?:credit|debit|covered|charge|prepaid)\\s+card` +
      // "AED 500 has been TRANSFERRED from your account to MOHAMMED ALI" named
      // no verb either list knew — only the opposite-direction phrase
      // "transferred to your" was listed — so an outgoing transfer returned
      // null and the money simply vanished from the ledger while the balance
      // the app showed drifted from the real one. Money only ever disappeared
      // OUTWARDS, which is what kept it invisible. Direction is still decided
      // by the clause (transferred FROM your / TO your), never by this word.
      `|transferr(?:ed|ing)` +
      `|${AR_DEBIT_WORDS}`, 'i');
  // Wallets say SENT: "You have sent SAR 150.00 to Abdullah via stc pay".
  // Only the two money-subject forms — a bare "sent" is also the OTP and
  // statement notice ("sent to your mobile/email"). Read against the unmasked
  // prose, never the merchant-masked text: masking blanks "your email" after
  // "sent to" exactly as it blanks a payee, and the guard could not see it.
  SENT_MONEY_RE = new RegExp(
    `\\byou\\s+(?:have\\s+|just\\s+)?sent\\s+(?:${CUR})\\s*\\d` +
      `|(?:${CUR})\\s*[\\d,.]+\\s+(?:has\\s+been\\s+|was\\s+)?sent\\s+to\\b(?!\\s+(?:you|your|yours)\\b)`,
    'i');
  const codes = Object.keys(UNITS_PER_USD).filter((c) => c !== m.currency.code).join('|');
  // A foreign figure may carry its own currency's third decimal (KWD 12.345,
  // BHD, OMR, JOD). Reading only two decimals silently dropped it. Whether
  // the digits fit the currency's ISO exponent is decided per candidate in
  // extractForeignAmount, never by this pattern.
  const FX_FIGURE = String.raw`(?:[\d,]+(?:\.\d{1,3})?|\.\d{1,3})`;
  FX_PREFIX_RE = new RegExp(`\\b(${codes})[^\\S\\r\\n]*(?:[$£€¥][^\\S\\r\\n]?)?(${FX_FIGURE})`, 'i');
  // Same line only. "Card No XXXX4777 \n USD .00" used to read the card's last
  // four digits as USD 8,722 and file a 32,031.55 purchase for a message whose
  // amount was masked out entirely.
  FX_SUFFIX_RE = new RegExp(`(${FX_FIGURE})[^\\S\\r\\n]*(${codes})\\b`, 'i');
  // Uppercase only: an ISO code in a bank alert is written in capitals, and a
  // lowercase "all 50" or "top 10" is prose.
  const extended = extendedCurrencyCodes(m.currency.code).join('|');
  EXT_FX_PREFIX_RE = new RegExp(`\\b(${extended})[^\\S\\r\\n]*(${FX_FIGURE})`);
  EXT_FX_SUFFIX_RE = new RegExp(`(${FX_FIGURE})[^\\S\\r\\n]*(${extended})\\b`);
}

/**
 * Banks redact the leading digits of a figure: "Avl Bal AED ····9235.93",
 * "AED ····0000.00", "Card No XXXX4777". What survives is a FRAGMENT, not the
 * number. Reading it recorded a 9,235.93 balance for an account that might
 * hold 129,235.93, so any figure whose digits are preceded by a mask run is
 * unknowable and gets dropped rather than guessed.
 */
const MASKED_PREFIX_RE = /(?:[·•*]|[Xx]{3,})[^\S\r\n]*$/;
function isMaskedFigure(raw: string, index: number): boolean {
  return MASKED_PREFIX_RE.test(raw.slice(Math.max(0, index - 12), index));
}

/** Minor units of the ACTIVE currency per 1 unit of `code`. */
function fxMinorPerUnit(code: string): number {
  const mine = UNITS_PER_USD[getActiveMarket().currency.code] ?? 1;
  const theirs = UNITS_PER_USD[code];
  return (mine / theirs) * 100;
}
/**
 * Foreign-currency fallback: online subscriptions (ChatGPT, Claude, PayPal
 * charges...) often arrive as "USD 20.00" with no local-currency figure at
 * all. Rather than dropping the transaction, convert with an approximate
 * cross rate into the active market's currency. A local amount anywhere in
 * the message always wins over conversion.
 *
 * The whole reading is returned, not just the local figure, because the two
 * branches produce the SAME amount by different means and the row has to say
 * which: a bank-quoted local figure beside "USD 24.00" is a real rate the bank
 * charged, and a converted one is this table's guess. Stored as one
 * indistinguishable number, the later reference-rate backfill (fx.ts) cannot
 * tell which rows it may correct, so it either rewrites amounts the bank
 * actually charged or leaves every estimate uncorrected forever.
 */
interface ForeignAmount {
  /** Where the rate came from: the offline table, a provider quote, or a probe. */
  source: 'table' | 'reference' | 'probe';
  rateDate?: string;
  currency: string;
  /** Exact amount in the currency's OWN ISO exponent (JPY 1500, KWD 12345). */
  amountMinor: number;
  exponent: MinorExponent;
  localFils: number;
  rate: number;
}

/**
 * The foreign figure in two-decimal units (major × 100), possibly fractional
 * for a three-decimal amount. Local fils are two-decimal on the AED/SAR ledgers
 * this parser serves, so `local fils / this` is the local-per-foreign rate.
 */
function foreignHundredths(amount: Pick<ForeignAmount, 'amountMinor' | 'exponent'>): number {
  return amount.exponent === 3 ? amount.amountMinor / 10 : amount.amountMinor * 10 ** (2 - amount.exponent);
}

/**
 * "12.345" -> 12345 at exponent 3, "1,500" -> 1500 at exponent 0, without a
 * binary multiply. More fraction digits than the currency has are accepted
 * only when they are zeros ("JPY 1,500.00"); anything else is not an amount
 * in that currency and returns null.
 */
function foreignFigureToMinor(figure: string, exponent: MinorExponent): number | null {
  // "EUR 1.200" in a two-decimal currency is EUR 1,200.00 (a European
  // thousands dot) or EUR 1.20 with a padded third decimal. Nothing in the
  // text decides, and the trailing-zero rule below would silently pick 1.20.
  // The local-money twin already refuses "AED 5.000" (malformedLocalMoney-
  // Tokens); refuse the foreign figure the same way so the alert is reviewed.
  if (exponent === 2 && /^\d{1,3}\.\d{3}$/.test(figure.trim())) return null;
  const value = figure.replace(/,/g, '');
  const match = /^(\d*)(?:\.(\d+))?$/.exec(value);
  if (!match || (!match[1] && !match[2])) return null;
  const fraction = match[2] ?? '';
  if (fraction.length > exponent && /[1-9]/.test(fraction.slice(exponent))) return null;
  const digits = `${match[1] || '0'}${fraction.slice(0, exponent).padEnd(exponent, '0')}`;
  const minor = Number(digits);
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

/**
 * The FOREIGN figure a card alert quotes, or null.
 *
 * This used to take the FIRST regex hit in the body and convert it, with none
 * of the guards its local-currency twin (extractAmountFils) has spent this
 * whole file earning. A foreign BALANCE was therefore a purchase:
 *
 *   "Your USD account 1234 has been debited. Avl Bal is USD 5,000.00"
 *     -> a AED 18,362.50 expense, on a message that states no amount at all;
 *   "Avl Bal USD 1,200.00. Purchase of USD 50.00 at YAMM.COM …"
 *     -> AED 4,407.00, because the balance is simply earlier in the string
 *        than the purchase it deleted.
 *
 * So the candidates are walked in message order and each is put through the
 * same BALANCE_PREFIX_RE window extractAmountFils uses. Prefix candidates are
 * still preferred over suffix ones, which is the precedence the single-match
 * version had; ordering now only decides between figures of the same form.
 */
function extractForeignAmount(raw: string): ForeignAmount | null {
  /** Where the CODE starts (the balance window ends there) and where the digits do. */
  type Candidate = { at: number; digitsAt: number; code: string; num: string };
  const candidates: Candidate[] = [];
  const scanAll = (re: RegExp, codeGroup: 1 | 2, flags: string, into: Candidate[]) => {
    const scan = new RegExp(re.source, flags);
    let m: RegExpExecArray | null;
    while ((m = scan.exec(raw))) {
      const num = codeGroup === 1 ? m[2] : m[1];
      // Prefix form: the digits sit at the END of the match, after the code.
      // Suffix form: the match STARTS on them.
      const digitsAt = codeGroup === 1 ? m.index + m[0].length - num.length : m.index;
      // A clock is never money: "KRW 9:45 HANA STORE" names a time, and
      // reading its hour as KRW 9 booked a substitute for the real figure.
      if (raw[digitsAt + num.length] === ':' && /\d/.test(raw[digitsAt + num.length + 1] ?? '')) continue;
      if (raw[digitsAt - 1] === ':' && /\d/.test(raw[digitsAt - 2] ?? '')) continue;
      into.push({ at: m.index, digitsAt, code: m[codeGroup].toUpperCase(), num });
    }
  };
  const collect = (re: RegExp, codeGroup: 1 | 2, flags = 'gi') => scanAll(re, codeGroup, flags, candidates);
  collect(FX_PREFIX_RE, 1);
  if (!candidates.length) collect(FX_SUFFIX_RE, 2);
  if (!candidates.length && extendedRates) {
    collect(EXT_FX_PREFIX_RE, 1, 'g');
    if (!candidates.length) collect(EXT_FX_SUFFIX_RE, 2, 'g');
  }
  // A figure written against a currency code that is IMPOSSIBLE for that
  // currency's exponent ("812.40 JPY", "38.15 KRW": the yen and won have no
  // minor unit) is the transaction amount the parser cannot read, not a
  // reason to pick another number. Prefix candidates used to win outright,
  // so "Card purchase 812.40 JPY 7 SAKURA MART" booked JPY 7 from the
  // merchant's digit. Refuse the whole extraction instead (the alert goes to
  // Review). Zero-decimal currencies only; exponent-valid figures are left
  // to the walk.
  const attached: Candidate[] = [];
  scanAll(FX_PREFIX_RE, 1, 'gi', attached);
  scanAll(FX_SUFFIX_RE, 2, 'gi', attached);
  for (const c of attached) {
    if (!/\d/.test(c.num) || isMaskedFigure(raw, c.digitsAt)) continue;
    if (BALANCE_PREFIX_RE.test(raw.slice(Math.max(0, c.at - 56), c.at))) continue;
    if (currencyExponent(c.code) !== 0) continue;
    const fraction = c.num.replace(/,/g, '').split('.')[1] ?? '';
    if (/[1-9]/.test(fraction)) return null;
  }

  for (const c of candidates) {
    const extended = !(c.code in UNITS_PER_USD) ? extendedRates?.(c.code) ?? null : null;
    if (!(c.code in UNITS_PER_USD) && !extended) continue;
    if (isMaskedFigure(raw, c.digitsAt)) continue;
    // 56, exactly as extractAmountFils: the window has to hold a balance noun
    // plus the card reference that can sit between it and the figure.
    if (BALANCE_PREFIX_RE.test(raw.slice(Math.max(0, c.at - 56), c.at))) continue;
    // Each currency keeps its OWN exponent: KWD 12.345 is 12345 thousandths,
    // JPY 1,500 is 1500 yen. Storing everything as major × 100 lost the
    // third decimal of every dinar charge.
    const exponent = currencyExponent(c.code);
    if (exponent === null) continue;
    const amountMinor = foreignFigureToMinor(c.num, exponent);
    if (amountMinor === null) continue;
    if (extended) {
      // A provider quote converts with exact integer arithmetic; a probe
      // keeps the foreign minor units only to describe the purchase.
      let fils: number;
      try {
        fils = extended.source === 'probe'
          ? Math.max(1, Math.round(foreignHundredths({ amountMinor, exponent })))
          : convertMinorUnits(amountMinor, exponent, extended.rate, 2);
      } catch {
        return null;
      }
      if (extended.source === 'reference' && fils > MAX_PLAUSIBLE_AMOUNT_FILS) return null;
      return {
        source: extended.source,
        ...(extended.date ? { rateDate: extended.date } : {}),
        currency: c.code,
        amountMinor,
        exponent,
        localFils: fils,
        rate: extended.rate,
      };
    }
    const rate = fxMinorPerUnit(c.code) / 100;
    // Convert the integer foreign minor units directly. Multiplying the major
    // value by a repeating cross-rate first made exact half-fils values land a
    // binary hair below .5 (17 AZN became 3672.499999...), rounding one fils
    // down. The tiny relative tolerance restores positive decimal half-up
    // rounding without moving values that are not at a floating-point tie.
    const unroundedFils = foreignHundredths({ amountMinor, exponent }) * rate;
    const fils = Math.floor(
      unroundedFils + 0.5 + Number.EPSILON * Math.max(1, unroundedFils) * 4,
    );
    if (!Number.isFinite(fils) || fils <= 0 || fils > MAX_PLAUSIBLE_AMOUNT_FILS) return null;
    return {
      source: 'table',
      currency: c.code,
      amountMinor,
      exponent,
      localFils: fils,
      rate,
    };
  }
  return null;
}

function extractForeignAmountFils(raw: string): number | null {
  return extractForeignAmount(raw)?.localFils ?? null;
}
/**
 * A single SMS transaction above AED 1,000,000 is almost certainly a misread
 * balance, loan figure, or reference number — never spending.
 */
const MAX_PLAUSIBLE_AMOUNT_FILS = 100_000_000;
// "is NOW AED 50,000.00" is the same balance sentence as "is AED 50,000.00",
// and without the adverb the figure read as a transaction amount: "Thank you
// for your payment towards your RAKBANK Credit Card ending 4711. Your
// available limit is now AED 50,000.00" was imported as a AED 50,000 card
// payment, and auto-import turned the same figure into a CardDue of AED 50,000
// with a AED 2,500 minimum — thousands of dirhams of debt that does not exist.
// The balance noun and its figure are not always adjacent: a card reference
// routinely sits between them — "Your available credit limit ON CARD 4110 is
// now AED 42,000.00". With only the adjacent form recognised, that message
// stated no transaction amount and the parser took the LIMIT as one, inventing
// a AED 42,000 expense. Downstream it is worse than cosmetic: auto-import turns
// a statement into a CardDue of that size, i.e. thousands of dirhams of debt
// that does not exist.
//
// The gap is deliberately only a card/account reference rather than a general
// wildcard. A loose gap would let a real amount be read as a balance in
// "Balance AED 5,000. Purchase of AED 250 at NOON" — the opposite failure, and
// the one that silently deletes a purchase.
const BALANCE_PREFIX_RE = new RegExp(
  String.raw`(?:bal(?:ance)?|avl|avail(?:able)?|limit|outstanding|total|الرصيد المتاح|الرصيد الحالي|الحد المتاح|(?:ال)?حد\s+(?:ال)?ايتماني|المتاح|الرصيد|رصيدك)` +
    BALANCE_REF_CLAUSE +
    String.raw`\s*(?:is|:|\.|-|هو)?\s*(?:now|currently|الان)?\s*$` +
    String.raw`|(?:ال)?حد\s+(?:ال)?ا[يئ]تماني(?:\s+(?:ال)?(?:متاح|متبقي))?\s*(?::|هو)?\s*$` +
    String.raw`|(?:سقف|(?:ال)?حد)\s+(?:ال)?بطاق[هة](?:\s+(?:ال)?(?:متاح|متبقي)[هة]?)?\s*(?::|هو)?\s*$` +
    String.raw`|(?:ال)?حد\s+(?:ال)?(?:متبقي|متاح)\s*(?::|هو)?\s*$` +
    String.raw`|(?<![ء-ي])رصيدكم(?:\s+(?:ال)?(?:متاح|حالي|متوفر))?\s*(?::|هو)?\s*$` +
    String.raw`|(?<![ء-ي])رصيد\s+(?:(?:ال)?حساب|(?:ال)?بطاق[هة]|متاح|متوفر)\s*(?::|هو)?\s*$` +
    String.raw`|(?:ال)?مبلغ\s+(?:ال)?(?:متوفر|متاح|متبقي)\s*(?::|هو)?\s*$` +
    String.raw`|\bcredit\s+line\s*(?::|is|-)?\s*(?:now\s+)?$` +
    // Bare "balance" is a field heading; "شحن رصيد" is a mobile top-up.
    String.raw`|(?:^|[\n.!?;|])\s*رصيد\s*(?::|هو)?\s*$` +
    // "رصيد حسابك 202.00 درهم", "رصيدك الجديد 202.00 درهم": what is there now. "شحن رصيد حسابك" and "إلى رصيد بطاقتك" say where a sum went.
    String.raw`|(?<![ء-ي])(?<!(?:شحن|تعبئه|اضافه|زياده|الي)\s)(?:ال)?رصيد(?:ك|كم)?\s+(?:(?:حساب|بطاقت|محفظت)(?:ك|كم)|(?:ال)?(?:جديد|حالي|متاح|متبقي|متوفر))(?:\s+(?:ال)?(?:جديد|حالي|متاح|متبقي|متوفر))?\s*(?::|هو|الان)?\s*$` +
    // Emirates Islamic: "الرصيد المتوفر في حسابك رقم XXX-XXXXXX-0015 هو 1,000
    // درهم". The account clause above is English-only, so this balance was the
    // only figure left in a salary notice and was posted AS the salary.
    String.raw`|(?:الرصيد|رصيدك)\s+(?:المتوفر|المتاح)(?:\s+(?:في|ل)\s*حسابك)?(?:\s+رقم)?(?:\s+[\dXx*•\-]{3,24})?\s*(?:هو|:)?\s*$`,
  'i',
);
const BALANCE_SUFFIX_RE =
  /^[ \t]{0,3}(?:(?:is|are|=|remains?)\s+(?:now\s+)?(?:your|the)\s+(?:(?:current|new|remaining|total|available|avl\.?|avail\.?)\s+){0,2}(?:(?:credit|card|account)\s+)?(?:balance|bal\b|limit|line)|(?:(?:avl\.?|avail(?:able)?)\s+(?:credit\s+)?(?:bal(?:ance)?|limit|credit)|(?:credit\s+)?limit\s+available)\s*(?=[.,;!\n]|$))/i;

/** Keep bad balance tokens unknown; never truncate a transaction's own money. */
function sanitizeLocalMoney(raw: string): string | null {
  ensureCurrencyPatterns();
  const invalid = malformedLocalMoneyTokens(raw, getActiveMarket().currency.aliases.map(foldOrthography));
  if (!invalid.length) return raw;
  for (const token of invalid) {
    const prefix = raw.slice(Math.max(0, token.contextStart - 56), token.contextStart);
    // The existing parking-confirmation corpus quotes a settled two-decimal
    // Fee and an ancillary three-decimal VAT calculation. Do not turn that
    // tax detail into the transaction or discard the separately stated fee.
    const parkingTax = /\bVAT[-:\s]*$/i.test(prefix) &&
      /\bPlateNo[-:]\s*\d+/i.test(raw) && /\bTicketNo[-:]\s*\d+/i.test(raw) &&
      /\bFee[-:]\s*(?:AED|DHS)\s*\d+(?:\.\d{1,2})?(?![\d.,])/i.test(raw);
    if (parkingTax) continue;
    // A statement total is an obligation, even when its label also contains
    // "balance". Dropping it must not make the minimum look like the total.
    if (!BALANCE_PREFIX_RE.test(prefix) || TOTAL_DUE_LABEL_RE.test(prefix) ||
        AR_TOTAL_DUE_LABEL_RE.test(prefix)) return null;
  }
  // Preserve character positions used to slice merchant names out of clean.
  let sanitized = raw;
  for (const token of invalid.slice().reverse()) {
    sanitized = sanitized.slice(0, token.start) + ' '.repeat(token.end - token.start) +
      sanitized.slice(token.end);
  }
  return sanitized;
}

/**
 * Emirates Islamic's Arabic templates write U+066B (the Arabic DECIMAL
 * separator) as a THOUSANDS separator: "تمّ خصم ١٫٨٠٠ درهم" is AED 1,800 (its
 * English twin says AED 1,800.00). Read as a decimal it is AED 1.800 — a
 * three-decimal dirham figure that is refused today. Rewritten to U+066C only
 * when ALL of these hold, otherwise the figure keeps being refused:
 *   - the sender is Emirates Islamic (bank evidence, not body text);
 *   - Arabic-Indic digits, exactly THREE after the mark, no further grouping;
 *   - the dirham word follows: AED has two decimals, so three digits cannot be
 *     fils (a three-decimal dinar figure is never touched).
 * One character for one: positions used to slice merchant names survive.
 */
const EI_AR_THOUSANDS_RE = /([\u0660-\u0669])\u066B([\u0660-\u0669]{3})(?![\u0660-\u0669\u066B\u066C\u060C])(?=[ \t]*(?:درهم|دراهم))/g;
function issuerDigitGrouping(text: string, sender?: string): string {
  if (!sender || !text.includes('\u066B')) return text;
  return bankFromSender(sender)?.name === 'Emirates Islamic' ? text.replace(EI_AR_THOUSANDS_RE, '$1\u066C$2') : text;
}

/** Semantic fallback must honor the legacy parser's whole-token money refusal. */
export function hasMalformedBankAmount(message: string, sender?: string): boolean {
  return sanitizeLocalMoney(normalizeArabic(issuerDigitGrouping(message, sender))) === null;
}

/** Card identity: "Credit Card ending 1234", "Debit Card ..5678", "a/c XX9012", "card no. *1234". */
// "Covered Card" is what every Sharia-compliant issuer (DIB, ADIB, EIB, Ajman,
// SIB) calls its credit card — the words "credit card" never appear. Reading
// it as a debit card filed the card wrong AND stored its available HEADROOM as
// cash in an account, silently inflating net worth by a full credit limit.
const CARD_KIND_WORDS = /credit|covered|charge/i;
// The mask run is a SEPARATE optional piece from the word "ending", not one of
// a set of alternatives to it. ADCB really sends "Credit Card ending *** 6383"
// — the stars are the bank's own masking, not the accuracy report's — and an
// alternation could only ever match one of the two, so both real corpus
// messages in that format lost their card identity entirely and their rows
// could not be attached to any account.
// The labelled field-list form puts a colon after the noun — "Card: **4321
// (mada)", "Account: ***2501" — and without it the line named no card at all,
// so the row attached to no account.
// ADIB has written "card ending with *482" (one mask character and THREE
// digits) since 2021. A three-digit tail is accepted only behind a mask run,
// so a bare "card 482" never becomes a card identity. Not two digits: real
// ADIB alerts carry 3- and 4-digit tails only, and the corpus invariant holds
// a card identity to three or four digits (a two-digit tail collides one time
// in a hundred). Group 2 is the masked tail, group 3 the plain four digits.
// The THREE-digit tail sits directly behind the mask ("*482"); after a space
// only four digits are a tail ("*** 6383"). Neither may be the start of a
// decimal figure: "Credit Card XXX 250.00 AED" and "card ** 100.00" are
// amounts, not cards.
const CARD_RE =
  /(credit|debit|covered|charge|prepaid)?\s*card(?:\s*(?:no\.?|number))?\s*(?::\s*(?:visa|mada|master\s?card)\s+|:?\s*)(?:ending(?:\s+(?:in|with))?)?\s*(?:(?:\.\.+|x+|\*+|[·•]+)(?:\s*(?=\d{4}\b)|(?=\d{3}\b))(\d{3,4})|(\d{4}))\b(?![.,]\d)/i;
// ADIB's "your account *917" is the same three-digit masked tail as its card
// form; accepted only behind a mask run (group 1 masked, group 2 plain).
// Same tail rule as CARD_RE: "a/c *** 250 has been credited" is not •250.
const ACCOUNT_RE =
  /a\/?c(?:count)?\s*(?:no\.?|number)?\s*:?\s*(?:(?:\.\.+|x+|\*+|[·•]+)(?:\s*(?=\d{4}\b)|(?=\d{3}\b))(\d{3,4})|(?:ending(?:\s+(?:in|with))?)?\s*(\d{4}))\b(?![.,]\d)/i;
/** Account identity with a formatted masked middle: "095-XXX11XXX-0001". */
// FAB writes its account numbers this way, and the plain ACCOUNT_RE below
// stops at the first mask run — so "account no. 095-XXX11XXX-0001" either
// matched nothing or, worse, matched the leading "095" fragment. Every FAB
// direct-debit row therefore attached to no account at all.
const MASKED_ACCOUNT_RE =
  /(?:a\/?c(?:count)?|acct?|account)\s*(?:no\.?|number)?\s+(?:\d{1,4}[- ]?)?(?:[Xx*·•]+\d*)+(?:[- ]+)?(\d{4})\b/i;
/** Fully masked PAN like "4782********4833" — the LAST four digits identify the card. */
// Spaced or dashed groups too: "4567 XXXX XXXX 1234" is card •1234, never •4567.
const MASKED_PAN_RE = /\b\d{4,6}[\s-]?[Xx*•]{2,}(?:[\s-][Xx*•]{2,}){0,2}[\s-]?(\d{4})\b/;
/**
 * ADIB's compact alert omits the word "card": "XXX456789 was used for AED
 * ...". Restrict the shorter masked form to the completed-use phrase so a
 * masked account/reference cannot be promoted to a card by accident.
 *
 * The last FOUR of whatever it names, not the first four: "XXX456789" is a
 * nine-digit tail, and taking its head would file the card under 4567 while
 * every other alert for the same card said 6789.
 */
const USED_CARD_TAIL_RE = /[Xx*•]{2,}(\d{4,6})\s+was\s+used\s+for\b/i;
/**
 * Arabic attaches its possessives, so the card noun arrives as بطاقة /
 * البطاقة / بطاقتك / بالبطاقة — one STEM, five surface forms. Matching the
 * stem is what makes a single rule cover them all. "الائتمانية" (folded to
 * "الايتمانيه") is the Islamic-and-conventional word for credit; "الخصم" is
 * debit.
 */
// The stem is written WITHOUT the definite article, and the article is
// optional in the pattern instead. With "ال" baked into the constant, the
// indefinite form — "بطاقة ائتمان", which folds to "بطاقه ايتمان" and is how
// Etisalat's Arabic receipt names the card it was paid with — matched
// nothing and every one of those credit cards was typed DEBIT. That mints a
// second, phantom account for a card the user already has, and the statement
// and the payment then land on different ones so the card never shows settled.
const AR_CARD_KIND = 'ايتمان';
const AR_CARD_RE = new RegExp(
  `بطاق[${AR_LETTER}]{0,4}\\s*((?:ال)?${AR_CARD_KIND}[${AR_LETTER}]{0,3}|الخصم)?[^\\d\\n]{0,28}?(\\d{4})(?!\\d)`,
);
const AR_ACCOUNT_RE = new RegExp(
  `حساب[${AR_LETTER}]{0,3}\\s*(?:رقم)?[^\\d\\n]{0,20}?(\\d{4})(?!\\d)`,
);

/**
 * Transaction identifiers are useful for dedupe and support, but the label is
 * not part of the identifier. UAE alerts use REF, Reference No, IPI TT REF,
 * Txn ID and Transaction Reference interchangeably.
 *
 * Four characters is the floor. Anything shorter is much more likely to be a
 * sentence fragment after a bare "ref" than a bank-side identifier.
 *
 * Read off `clean` rather than the folded text: a reference is a literal the
 * user may have to quote back to their bank, and folding rewrites digits.
 */
const REFERENCE_LABEL_RE =
  /\b(?:ipi\s+tt\s+ref|file\s+ref|reference(?:\s+(?:no|number))?|ref|txn\s+(?:id|ref(?:erence)?)|transaction\s+(?:id|ref(?:erence)?))\b/i;
const REFERENCE_VALUE_RE =
  /^[\s.]*(?:no\.?|number)?\s*[:#-]?\s*([A-Z0-9][A-Z0-9Xx*·•-]{3,39})\b/i;

function extractReference(raw: string): string | null {
  const lower = raw.toLowerCase();
  const mayHaveReference =
    lower.startsWith('ref:') ||
    lower.includes(' ref:') ||
    lower.includes(' ref ') ||
    lower.includes(' reference') ||
    lower.includes(' txn id') ||
    lower.includes(' txn ref') ||
    lower.includes(' transaction id') ||
    lower.includes(' transaction ref');
  if (!mayHaveReference) return null;
  const label = raw.match(REFERENCE_LABEL_RE);
  if (!label || label.index === undefined) return null;
  const tail = raw.slice(label.index + label[0].length);
  return tail.match(REFERENCE_VALUE_RE)?.[1] ?? null;
}

/**
 * A provider-side account discriminator safe to retain with a Bill.
 *
 * Only the final four alphanumeric characters cross the parser boundary. The
 * full consumer/party/account number remains in the ephemeral SMS body and is
 * discarded with it. The label is part of the identity so an account tail and
 * a consumer tail cannot accidentally become the same obligation.
 */
function extractBillIdentity(raw: string): string | null {
  const matches = raw.matchAll(
    /\b(account|consumer|party|customer|contract|service)(?:\s*-?\s*(?:number|no\.?|id))?\s*[:#-]?\s*([A-Z0-9X*·•.-]{4,40})\b/gi,
  );
  for (const match of matches) {
    const value = match[2].replace(/[^A-Z0-9]/gi, '').toUpperCase();
    // "customer service" and "account ending" are prose, not identifiers.
    // Keep scanning so a preceding support sentence cannot hide a later ID.
    if (value.length >= 4 && /\d/.test(value)) {
      const kind = match[1].toLowerCase();
      return `${kind}:${value.slice(-4)}`;
    }
  }
  // e&'s Arabic eBill starts "للحساب رقم 065591849". Keep the same privacy
  // boundary as the English path: only the final four digits survive.
  const arabic = normalizeArabic(raw).match(
    /(?:للحساب|الحساب|حسابك|حساب)(?:\s+[\u0600-\u06ff&]+){0,5}\s+رقم\s*[:#-]?\s*([0-9X*·•-]{4,40})/,
  );
  if (!arabic) return null;
  const value = arabic[1].replace(/[^0-9X]/gi, '').toUpperCase();
  return value.length >= 4 ? `account:${value.slice(-4)}` : null;
}

// Auxiliaries and conjunctions end the descriptor and start a sentence about
// it. Without them the rest of the sentence became part of the name — "Acme
// Llc As Payment", "Zara And The" — and those rows can never group with the
// real merchant, so totals, subscriptions and category overrides all fragment.
// "and"/"but" are stopped only before "the": MARK AND SAVE is a shop.
const MERCHANT_STOP =
  // The Arabic block is a terminator too: "at CARREFOUR\nشراء بمبلغ..." is one
  // bilingual alert, and with no Arabic stop token the English merchant match
  // simply failed and the row arrived titled "Account debit".
  // ON-PUTTHA in the real corpus is a surname, not an "on <date>" clause.
  // Keep the existing prose boundary everywhere except inside a hyphenated word.
  String.raw`(?=\s*(?:[\u0600-\u06FF]|,|\.|;|\bon\b(?!-)|\bwith\b|\busing\b|\bvia\b|\bending\b|\bcard\b|\ba\/c\b|\bacc(?:ount)?\b|\bref\b|\btxn\b|\bdated\b|\bavl\b|\bavail(?:able)?\b|(?<!\bat\s+new\s+)\bbal(?:ance)?\b|\botp\b|\bfor\b|\bis\b|\bhas\b|\bhave\b|\bwas\b|\bwere\b|\bare\b|\bbeen\b|\bwill\b|\bdid\b|\bdoes\b|\bcould\b|\bwould\b|\bshould\b|\bas\b|\band the\b|\bbut the\b|\baed\b|\bdhs\b|\bsar\b|\busd\b|\beur\b|\bgbp\b|$))`;
/**
 * INTERIOR LABELS OF A HOST NAME: the ".shein" in "www.shein.com".
 *
 * The single-label tail already here kept "CAPITAL.COM" whole, and stopped
 * there — so a two-label host still lost everything. The capture ends at the
 * first position MERCHANT_STOP accepts, "." is one of those positions, and the
 * candidate that came back was the bare "WWW", which extractMerchant rejects
 * outright. Five real online purchases in this corpus arrived as "Card
 * purchase" for that one reason: "www.shein.com,Dubai-AE" and
 * "WWW.G2G.COM, SINGAPORE" among them.
 *
 * It is safe to add labels ONLY because the run still has to END in a known
 * TLD. "at ACME LTD.Please do not share your PIN" cannot use this path —
 * ".Please" leads nowhere that ends in .com — so it still stops at the full
 * stop, which is the behaviour the stop token exists for. Widening the
 * character class with a bare "." instead would have swallowed that whole
 * sentence into the merchant name.
 */
const HOST_LABELS = String.raw`(?:\.[A-Za-z0-9-]{1,24})*?`;
/**
 * LEADING INITIALS AND HONORIFICS — a different shape from a sentence end.
 *
 * "M.H. ALSHAYA-AMERICA", "M.H.AL SHAYA FOOT LOCK" and "DR.VRANJES-D085-ALSHAY"
 * are three real descriptors that each died on their FIRST character: the
 * capture stopped at the dot after "M" or "DR", leaving one or two letters,
 * which extractMerchant discards for having under three letters. All three
 * imported as "Card purchase".
 *
 * Two shapes, both anchored to the START of the descriptor, where a full stop
 * cannot be ending a sentence that has not begun:
 *   - two or more single-letter initials ("M.H.", "A.B.C."). One is not
 *     enough — "at A. Your balance is..." would qualify — and two in a row is
 *     a shape prose does not have.
 *   - a CLOSED list of honorifics. Not `[A-Za-z]{2,3}\.`, which would have
 *     eaten the "ABC." out of "at ABC. Avl bal AED 100" and then read "Avl" as
 *     the shop.
 */
const NAME_INITIALS = String.raw`(?:(?:(?:[A-Za-z]\.){2,}|\b(?:Dr|Mr|Mrs|Ms|Prof|St)\.)\s*)?`;
// "%" leads a real brand ("% ARABICA"); "·•" appear inside acquirer terminal
// IDs ("BLOOMFIELD TREAT-····5814"). Both used to break the match outright and
// cost the whole merchant name.
const MERCHANT_RE = new RegExp(
  // The optional domain tail keeps "CAPITAL.COM" and "Name.com, Inc" whole —
  // MERCHANT_STOP treats "." as a sentence end, so both used to arrive as
  // "Capital" and "Name".
  // "+" and "_" are inside a descriptor, never a sentence boundary. Without
  // them the match did not merely end early, it FAILED — neither character is
  // a MERCHANT_STOP either — so "at SP TODD SNYDER +····0068 USA" and "at
  // Simplex_Elastum, s@simplex.com" named no merchant at all and arrived as
  // "Card purchase". cleanDescriptor strips the phone tail afterwards.
  String.raw`(?:\bat|\bto|\bfrom|@)\s+(` +
    NAME_INITIALS +
    String.raw`[A-Za-z0-9%][A-Za-z0-9%·• &'\-*/()+_]{1,40}?(?:` +
    HOST_LABELS +
    // ".ai" for the BNPL host "WWW.TABBY.AI", which otherwise lost its name.
    String.raw`\.(?:com|ae|net|org|io|co|ai)\b)?)` +
    MERCHANT_STOP,
  'gi',
);
/**
 * A payment gateway's own DOMAIN, its field separator, then the real shop:
 * "at WWW.2C2P.COM*2C2P BOLT (M, BANGKOK".
 *
 * MERCHANT_RE cannot read this and must not be taught to: "." is one of its
 * stop tokens, deliberately, because a full stop ends a sentence far more
 * often than it continues a host name. So the whole descriptor was thrown
 * away — the candidate was the bare "WWW", which extractMerchant rejects —
 * and a real Bolt ride imported as "Card purchase".
 *
 * Anchored on a MULTI-LABEL host followed by a star, which is a shape no
 * prose sentence has.
 */
const GATEWAY_URL_MERCHANT_RE =
  /\b(?:at|to)\s+(?:https?:\/\/)?(?:www\.)?[A-Za-z0-9-]{2,}(?:\.[A-Za-z0-9-]{2,})+\s*\*\s*([A-Za-z0-9][A-Za-z0-9 &'.\-]{1,40}?)(?=\s*[,;(]|\s*$)/i;
/**
 * The bank's OWN CHANNEL CODE in front of the payee: "MB BILL DR:ETISALAT
 * TELEP DUBAI" is a bill paid to Etisalat through Mobile Banking.
 *
 * MERCHANT_RE cannot read it, for the same reason it cannot read a gateway
 * URL: its character class has no colon, and it must not gain one. A colon
 * ends a label far more often than it continues a descriptor — "Authorisation
 * code:", "Amount:", "Available balance:" are all in this corpus — and
 * widening the class would let every one of those become a merchant name.
 *
 * So this reads the shape instead, and the shape is unmistakable: an all-caps
 * channel word, then DR or CR for the direction, then a colon. No English
 * sentence looks like that. Without it the match failed outright rather than
 * ending early, and two real Etisalat bills — AED 450.45 and AED 313.95 —
 * arrived titled "Card purchase", which is a title no bill reminder can ever
 * reconcile against.
 *
 * This is also the ONLY record of those charges: the bank sent no SMS for
 * either, only an app notification.
 */
const CREDIT_FIELD_LIST_RE = /(?:^|\n)\s*credit\s+(?:account|a\/c)\s+[xX*·•]*\d{3,4}\s+(?:AED|SAR)\s*\d/i;
const CHANNEL_BILL_MERCHANT_RE =
  /\b(?:at|to)\s+(?:[A-Z]{2,4}\s+)?(?:BILL|TRF|TFR|PMT|PYMT|POS|ATM|PUR|PAY|UTIL)\s+(?:DR|CR)\s*:\s*([A-Za-z0-9][A-Za-z0-9 &'.\-]{1,40}?)(?=\s*[,;(]|\s+on\s|\s*$)/;
/**
 * The Arabic merchant clause: "لدى كارفور", "في مطعم الطازج".
 *
 * Three things here are load-bearing.
 *
 * 1. The preposition needs a LEFT boundary, and `\b` cannot give one — Arabic
 *    letters are not `\w`. Without `(?:^|[^ء-ي])`, "الي" matches inside
 *    "الآلي" (as in "الصراف الآلي", the ATM) and the machine becomes the shop.
 * 2. The plumbing stop-list is a negative lookahead INSIDE the pattern, not a
 *    `continue` in the caller. As a `continue` the global exec had already
 *    consumed past the real payee, and "من بطاقتك المنتهية ب4833 لدى مطعم
 *    الطازج" came back whole as the merchant name.
 * 3. "من" (from) is the dangerous one: it introduces the payee AND the card or
 *    account the money left. The lookahead is what tells them apart.
 */
const AR_NOT_MERCHANT =
  'حساب|الحساب|بطاق|البطاق|رصيد|الرصيد|جهاز|مبلغ|المبلغ|تاريخ|خلال|صراف|الصراف|رقم|خلال';
// The stop list has to know the BARE CONNECTORS too. ADIB, DIB and Emirates
// NBD write the payee and the funding card in the order "لدى <merchant>
// <connector> بطاقتك", and with no stop for the connector the capture ran
// straight through it: "كارفور باستخدام" instead of "كارفور". The same shop
// then has one identity per word order — four of them were reachable — and
// every merchant override, subscription grouping and per-merchant total
// fragments between them.
//
// باستخدام ("using your card") is the commonest of the four, more common than
// the من case; بواسطة, على and عبر complete the set. Every one of them is
// stopped ONLY when the PLUMBING follows it (باستخدام بطاقتك، من حسابك), never
// on its own: Arabic trade names begin with these words ("منازل الشام", "علي
// بابا") and a bare stop would cut those in half — the same bug pointed the
// other way.
const AR_CONNECTOR = 'من|باستخدام|بواسطه|علي|عبر|عن طريق|بحسابك';
// THE LABEL FORM, and a LATIN name after it.
//
// The Gulf's other Arabic shape is one field per line with a colon after each
// label — "لدى: Some merchant" / "مبلغ: 12.00 SAR" — and the shop on those
// lines is very often written in Latin script, because that is how the
// acquirer sent the descriptor. Requiring whitespace directly after the
// connector, and an Arabic first letter, meant the whole family returned the
// generic "Card purchase": the merchant was not mis-read, it was never looked
// for.
//
// Widening the capture to Latin letters is safe HERE and only here, because
// this rule runs solely as a fallback after the Latin merchant grammar has
// already failed on the same body (see the merchant block in parseSms). On a
// bilingual alert the English clause still wins.
const AR_MERCHANT_RE = new RegExp(
  // "المفوتر:" is the biller label on a labelled bill-payment receipt; the
  // payee of a "سداد فاتورة" is named there, never after لدى.
  // "من محفظتك لدي NORTHSHOP": the wallet that paid, and the shop behind the next word.
  `(?:^|[^${AR_LETTER}])(?:لدي|في|الي|عند|من|(?:ال)?مفوتر)\\s*:?\\s+(?!(?:${AR_NOT_MERCHANT})|(?:ال)?شراء\\s+(?:من|لدي)\\s|محفظ[${AR_LETTER}]*\\s+(?:[^\\n.:،]{1,24}\\s+)?(?:لدي|في|الي|عند)\\s)` +
    `([${AR_LETTER}A-Za-z][${AR_LETTER}A-Za-z0-9 '\\-&.]{1,40}?)` +
    `(?=\\s*(?:[,.;:\\n]|بالبطاق|ببطاق|بطاقت|البطاق|بطاق|بحساب|حساب|بتاريخ|بمبلغ|بقيمه|مبلغ\\s+\\d|عن\\s+طريق\\s|الرصيد|رصيد|المتاح|(?:${AR_CONNECTOR})\\s+(?:${AR_NOT_MERCHANT}|محفظ)|$))`,
  'g',
);

/**
 * Acquirer terminal ID glued to the descriptor: "GALADARI ICE CRE-151022".
 *
 * The version of this that only matched "····" was chasing a ghost: those dots
 * are the accuracy REPORT's own masking of digit runs, applied on export, not
 * something any bank sends. On the device the text is plain digits, so the
 * rule never fired where it mattered and "Bloomfield Treat-245814" stayed
 * split from "Bloomfield Treat".
 *
 * A space-separated YEAR is not a terminal id, and that is the only exception:
 * "SP LUETTI 1980" (real, 2x in the corpus) came back as "Sp Luetti" with the
 * half of the name that distinguishes it from every other Luetti cut off.
 * Shops name themselves after the year they opened; acquirer site numbers are
 * arbitrary, so "EMARAT 1049" must still lose its number — one petrol station
 * per forecourt is not a merchant. 19xx/20xx is the whole difference between
 * the two, and getting it wrong costs a name in one direction and splits a
 * chain into one merchant per site in the other.
 */
const TERMINAL_ID_RE = /(?:[-\s]+[·•X]{2,}\d*|-\d{4,}|\s(?!(?:19|20)\d{2}$)\d{4,})$/i;

// The date needs a lead-in word, and a NOUN is as valid a lead-in as a
// preposition: RAKBANK writes "Due date 18/08/2026" and Mashreq "Payment due
// date 18/08/2026" where ENBD writes "due on". One missing word left both
// banks' statements with date null and therefore dueDay null — and a
// cardStatement with no due day raises no reminder at all, so the user simply
// misses the payment.
const DATE_RE =
  /(?:\b(?:on|by|before|is)\b|\bdue\s+date\b|\bvalue\s+date\b|بتاريخ|تاريخ الاستحقاق|حتي تاريخ|بحلول)\s*:?\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/i;
// "03/07/26 05:53" — a bare date WITH a time is the transaction timestamp and
// beats any "statement due on <date>" footer later in the message.
const DATETIME_RE = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\s+\d{1,2}:\d{2}(?!\d)/;
// Bank Albilad's Arabic alert corpus uses a labelled, year-first timestamp on
// its own line: "في: 2019-05-07 23:44" (also with slashes). Keep the Arabic
// label and time mandatory so a reference fragment elsewhere cannot become a
// transaction date merely because it resembles ISO order.
const ARABIC_ISO_DATETIME_RE =
  /(?:^|\n)\s*في\s*:\s*(\d{4})[-/](\d{1,2})[-/](\d{1,2})\s+\d{1,2}:\d{2}(?!\d)/im;
/**
 * ISO order, which the region's own billers use and no other rule here could
 * read: "Transaction Date: 2022-03-11", "تاريخ المعاملة: 2020-04-15", "Pymt
 * due 2022-06-06". Every one of those messages was filed on the day it
 * happened to be imported instead of the day it happened — and on a statement,
 * on the day the payment was due.
 *
 * It keeps its LABEL. The four-digit-first shape is unambiguous on its own,
 * but requiring the label is what stops it reading a hyphenated reference or
 * an account fragment as a date.
 */
const ISO_DATE_RE = /(?:\bdate\b|\bdue\b|تاريخ)[^\d\n]{0,24}(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/i;
// HSBC opens every alert with the transaction date run together, no
// separators: "From HSBC: 24JUN25 DUBAI INTEGRATED ECO Purchase from...".
// Nothing else in the grammar could read it, so a quarter of the messages in
// the first accuracy export carried no date at all and were filed on the day
// they happened to be imported. Anchored to the bank's own prefix, because a
// bare \d\d[A-Z]{3}\d\d would find that shape inside reference numbers.
const HSBC_DATE_RE = /\bfrom\s+hsbc:\s*(\d{1,2})([A-Za-z]{3})(\d{2})\b/i;

// "الآلي" folds to "الالي" — a rule written with the madda can never fire.
const ATM_RE = /\bcash\s+withdrawal\b[\s\S]{0,32}(?:\b(?:aed|sar|dhs?)\b|\d)|\bcash\s+advance\b[\s\S]{0,96}\bcredit\s+card\b[\s\S]{0,48}\batm\b|\bwithdraw(?:n|al)\b|\batm\b[^.\n]{0,40}\b(?:cash|withdraw)\w*\b|\b(?:cash|withdraw)\w*\b[^.\n]{0,40}\batm\b|(?:تم\s+)?سحب\s+نقدي[\s\S]{0,32}(?:\b(?:aed|sar)\b|\d)|سحب[\s\S]{0,32}(?:الصراف الالي|صراف الي|جهاز الصراف)/i;
/** "حوالة محلية صادرة … رسوم:SR 0.58", "Debit transfer: International … Fees: .00": the fee line of a transfer, whose own title it is not. */
const TRANSFER_HEADING_RE =
  /^\s*(?:حوال[ةه]\s|تحويل\s|(?:debit|credit|outward|outgoing|inward|incoming|internal|local|international)\s+(?:(?:outward|outgoing|local|internal|international)\s+)?transfer\b)/iu;
const PURCHASE_HEADING_RE = /^\s*(?:(?:online|internet|pos|e-?commerce|international|local|card|in-?store)\s+){0,2}purchase\s*(?:\r?\n|:)|^\s*شراء[^\n]{0,40}(?:\r?\n|$)/iu;
const FEE_RE =
  /\bfees?\b|\bcharges?\s+(?:of|:)|service charge|\bvat\b|annual membership|رسوم|رسم خدمه|ضريبه القيمه المضافه/i;
const feeTitle = (raw: string): string => {
  if (/\binsufficient balance fee\b/i.test(raw)) return 'Insufficient balance fee';
  if (/\boverlimit fee\b/i.test(raw)) return 'Overlimit fee';
  if (/\blate payment fee\b/i.test(raw)) return 'Late payment fee';
  if (/\boverdraft fee\b/i.test(raw)) return 'Overdraft fee';
  if (/\b(?:monthly )?(?:account )?maintenance fee\b|\bmonthly account fee\b/i.test(raw)) {
    return 'Account maintenance fee';
  }
  if (/\bservice charge\b|رسم خدمه/i.test(raw)) return 'Service charge';
  if (/\bannual (?:membership|(?:credit )?card )?fee\b|\bannual membership\b/i.test(raw)) {
    return /\bcard\b/i.test(raw) ? 'Annual card fee' : 'Annual bank fee';
  }
  return 'Bank fee';
};
/**
 * A salary credit, for TITLING only — the category is decided separately.
 * "payroll" and "wages" are here because UAE employers on WPS use all three,
 * and "end of service" is not: a gratuity is income but it is not the monthly
 * salary the user is looking for.
 */
const SALARY_RE = /\bsalar(?:y|ies)\b|\bpayroll\b|\bwages?\b|\bwps\b|\bsal(?:ary)?\s+pay\b|\bmonthly\s+pay\b|\bnet\s+pay\b|\bremuneration\b|\bemoluments?\b|\bpay[ -]?cheques?\b|\bpaychecks?\b|راتب|الراتب|مرتب|رواتب|اجر شهري|اجور|من صاحب العمل/i;
const DEPOSIT_RE = /cash\s+deposit|\bcdm\b|deposit(?:ed)?\s+(?:in|into|to)\b|ايداع نقدي|جهاز الايداع/i;
/**
 * A prepaid AIRTIME top-up, which names no shop and never will.
 *
 * "recharge" ALONE is not the marker and must not become one: a Salik tag and
 * a nol card are recharged too, and both of those are transport. The airtime
 * noun beside it is what identifies the product — "Out of Credit Call Service"
 * is Etisalat's own name for the overdraft it settles out of the next top-up.
 */
const MOBILE_RECHARGE_RE =
  /\b(?:mobile|airtime|talktime|prepaid)\s+recharge\b|\brecharge\b[^\n]{0,80}?\b(?:call\s+service|airtime|talktime)\b|\bout\s+of\s+credit\s+call\s+service\b/i;

/**
 * Multi-line bank formats put the merchant on its own line with no
 * preposition at all:
 *   Credit Card Purchase / Card No XXXX4711 / EUR 2.99 /
 *   ALLDEBRID.COM MONTROUGE FRA / 03/07/26 05:53 / Avl Bal AED 13107.74
 * The first line after the amount line that isn't a date, card, or balance
 * line is the merchant descriptor.
 */
// "purchase" is deliberately NOT bare: real descriptors contain it
// ("WL *STEAM PURCHASE"), and dropping those lines cost the merchant. The
// plural form and the "card purchase" header are the noise.
const LINE_NOISE_RE =
  /\bcard\b|a\/?c\b|\baccount\s+(?:no|number|xx)|\bbal(?:ance)?\b|\blimit\b|statement|\bdue\b|payment\s+channel|\bpayment\b(?!\s*[A-Za-z])|purchases\b|purchase\s+of\b|debited|credited|\botp\b|\bref(?:erence)?\b|\btxn\b|\bavl\b|avail|value date|^date\b|paid upto|transaction\s+(?:date|time|id|ref)|^transaction\s*(?:#|no\b|number\b)|mode\s+of\s+payment|amount\s+(?:due|paid)|^remaining\b/i;
/**
 * A REWARD BADGE printed on its own line, which is not the acquirer descriptor.
 *
 * This is the reported production bug: a bank that prints "10% Cashback"
 * BETWEEN the amount and the shop name, and merchantFromLines taking the first
 * line after the amount that is not a date, a card or a balance. 305 rows
 * filed against a merchant called "10% Cashback" — with the right amount, the
 * right card, the right date and the right direction, so nothing looked
 * broken. Move the same badge BELOW the descriptor and the real shop wins,
 * which is exactly why it went unnoticed for so long.
 *
 * Anchored to the START of the line and to the badge's own SHAPE, not to the
 * bare vocabulary: a real trade name may contain "REWARDS" (loyalty shops
 * exist) and dropping every line that mentions it would cost the merchant on
 * a genuine purchase. No acquirer descriptor begins with a percentage, and no
 * acquirer descriptor is nothing but a reward noun and a figure.
 */
const LINE_PROMO_RE =
  /^(?:(?:up\s+to|flat|get|earn|enjoy|save|extra|additional)\s+)*\d{1,3}(?:\.\d+)?\s*%|^(?:earn|get)\s+\d{1,3}\s*x\b|^(?:cash\s?back|rewards?|points?)\b(?:\s+(?:earned|credited|awarded))?\s*[:.]?\s*(?:[\d,]+(?:\.\d{1,2})?)?\s*$/i;
const LINE_DATE_RE = /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/;
const TRAILING_PLACE_RE =
  /\s+(?:DXB|DUBAI|ABU DHABI|SHARJAH|AJMAN|ARE|UAE|FRA|USA|GBR|DEU|NLD|ESP|ITA|IRL|SGP|HKG|IND|SAU|KSA|LUX|CAN|AUS|CHE|SWE|POL|JPN|RIYADH|JEDDAH|QAT|GHA|KWT|BHR|OMN|JOR|LBN|EGY|TUR|THA|MYS|KOR|CHN|PAK|LKA|PHL|BGD|ZAF|KEN|NGA|MAR|GRC|PRT|BEL|AUT|DNK|NOR|FIN|CZE|RUS|BRA|MEX|NZL|VNM|IDN|TWN|MCO|LIE)$/i;

/**
 * Emirates and cities acquirers append to the descriptor field.
 *
 * The stray-letter allowance only applies when the place is SEPARATED from
 * the name ("AL NIMAR AL ABYADHd SHARJAH" — acquirer corruption). Allowing it
 * on a glued place ate the real last character of every truncated name:
 * "FRIENDS AVENUE CATERINDUBAI" came back as "Friends Avenue Cateri".
 */
const PLACE_TAIL_RE =
  /(?:[-\s]+[A-Za-z]?)?(?:DXB|DUBAI|ABU ?DHABI|SHARJAH|AJMAN|FUJAIRAH|UMM AL QUWAIN|AL AIN|RAK)$/i;

/**
 * Peels a LEADING token off a descriptor, but only when a real name is left.
 *
 * Peeling a first token has exactly one failure mode and it is silent: it eats
 * the first word of a shop whose name legitimately begins with a short one.
 * "ON TECHNOLOGIES FZ LLC", "AT TWENTY TWO HOUSE", "Z LOUNGE FZC", "AL BORJ
 * HOUES HOLD TR" and "DU" are all real merchants from this corpus, and none of
 * them may lose a word.
 *
 * Two things keep that safe. Every pattern passed in here is either separated
 * by a STAR — which no shop name contains, it is the acquirer's own field
 * separator — or is a literal acquirer code; and the peel is DISCARDED unless
 * at least four letters survive it, so a short name can never be peeled down
 * to a fragment.
 */
function peelPrefix(name: string, re: RegExp): string {
  const peeled = name.replace(re, '').trim();
  if (peeled === name) return name;
  return (peeled.match(/[A-Za-z]/g) ?? []).length >= 4 ? peeled : name;
}

/**
 * Strips the noise an acquirer wraps around a merchant name.
 *
 * The descriptor is a fixed-width field, so the city is regularly glued
 * straight onto a truncated name with no separator at all — "DUBAI INTEGRATED
 * ECONODUBAI", "FRIENDS AVENUE CATERINDUBAI", "Ziina  *CLEANTIZER SERDubai".
 * Splitting only on whitespace left the emirate inside the merchant, so the
 * same shop arrived under a different name from every bank that reported it
 * and no merchant override could ever cover them all.
 */
/**
 * The field's own name in front of the shop's. Al Rajhi writes "لدى:Wasel" and "لـSTC Pay", bills write
 * "Biller:002" beside "Service:SAUDI ELECTRIC COMPANY", and loans "For: Personal Loan".
 */
const FIELD_LABEL_RE = /^(?:لد[يى]|من|[إا]ل[يى]|ال[يى]|الخدم[هة]|(?:اسم\s+)?المتجر|التاجر|for|service|merchant|at|to)\s*[:：]\s*/iu;
/** A field that never holds a shop: the country, the biller's number, the bill's number, a fee, a card. */
const OTHER_FIELD_RE = /^(?:(?:دول[هة]|(?:ال)?مفوتر|الفاتور[هة]|biller|bill|country|fees?|charges?|vat|amount|balance|date|ref(?:erence)?|(?:ال)?رسوم|(?:ال)?مبلغ|(?:ال)?رصيد|المرجع|التاريخ)\s*[:：]|for\s+(?:account|consumer|customer)\s*$|card\s*[*•·]|\d[\dxX]*[*•·xX]{2,}[\dxX]*$)/iu;

function cleanDescriptor(name: string): string {
  if (OTHER_FIELD_RE.test(name.trim())) return '';
  let out = name
    .trim()
    .replace(FIELD_LABEL_RE, '')
    .replace(/^ل(?=[A-Za-z\d])/u, '') // "لPETROLY C"
    .replace(/^\d{2,};\s*(?=\p{L})/u, '') // "7700;NAME"
    .replace(/^(?:لد[يى]|من|[إا]?ل[يى]|في)$/u, '')
    .replace(/\s+(?:mada|apple|samsung|google)[\s-]pay\b.*$/i, '') // "KASBON CA / Mada-Pay *4179"
    .replace(/(?<![+·•])\s*\*?\s*[·•]{2,}\d{3,}$/u, '') // "LinkedInPreC *····8106", not the phone in "MUZZ LTD +····1111"
    .replace(/\s*\([^)]*\)?\s*/g, ' ') // "noon Food(Noon ECommerce)" → "noon Food"
    // Leading acquirer terminal id, masked on export: "····8730 TGI FRIDAYS".
    .replace(/^[·•X]{2,}\d*\s+/i, '')
    // ...and not when it is PayPal's own: "PAYPAL *INST XFER", "PAYPAL *PAY IN 4".
    .replace(/^(?!paypal\s*\*\s*(?:inst(?:ant)?\s|pay\s+in\s))(?:pos|tap|wl|sq|alp|eig|web|google|paypal|apl|amzn|mamo|ziina)\s*\*\s*/i, '')
    // Google bills through a help URL, not a location: "GOOGLE*FINART AI EXPE
    // G.CO/HELPPAY#CA US".
    .replace(/\s+G\.CO\/\S+(?:\s+[A-Za-z]{2,3})?$/i, '')
    // A branch code is the acquirer's, not the shop's: "CITY LIFE PHY BR5-1303"
    // is one pharmacy chain, and with the code left on, every branch of it was
    // a separate merchant that no override could ever cover.
    .replace(/[-\s]+BR\s?\d{1,4}(?:[-\s]\d{1,6})?$/i, '')
    .replace(TERMINAL_ID_RE, '') // "BLOOMFIELD TREAT-····5814"
    // Country BEFORE phone, because the acquirer prints them in that order and
    // a single pass the other way round left both: "SP TODD SNYDER +····0068
    // USA" kept its phone number, and a phone number in a merchant name splits
    // one shop into one merchant per branch that answered.
    .replace(/[-\s]*\b(?:AE|ARE|UAE|BH|BHR|SA|KSA|US|USA|GB|IN)$/i, '')
    .replace(/[\s,]*\+[\d·•X\s-]{6,}$/i, '') // "MUZZ LTD +····1111"
    // Some acquirers omit the plus sign and append a support/branch phone in
    // the same descriptor field. A run of at least eight phone-like digits is
    // not merchant identity; retaining it splits one shop by branch and shows
    // contact data as a title. Four-digit years and terminal ids remain under
    // the narrower rules above.
    .replace(
      /(?:^|[\s,]+)(?:[A-Z]{2}-)?\+?\d[\d\s()-]{6,}\d(?:\s+[A-Z]{2,16}){0,2}$/i,
      '',
    )
    .trim();
  // The gateway's own name, then its field separator, then the shop's:
  // "FAT*THE VIOLE" is The Viole — and the SAME purchase arrives again as the
  // plain descriptor "THE VIOLE", so leaving the prefix on files one shop
  // under two names. Deliberately generic: the star is the separator every
  // acquirer uses, and listing gateways one at a time never caught up.
  // ...unless what follows the star is the merchant's own BOOKING REFERENCE
  // rather than a shop: "AIRBNB * HMFFQR29BF LONDON GBR" is Airbnb, and
  // peeling it filed the stay as "HMFFQR29BF London" — a different title for
  // every booking. A reference is one upper-case run of 6-12 letters and
  // digits with at least two of each ("7ELEVEN" is a shop: one digit).
  const starred = /^([A-Za-z][A-Za-z0-9.\-& ]{1,14}?)\s*\*\s*([A-Z0-9]{6,12})(?![A-Za-z0-9])/.exec(out);
  if (starred && /\d[^\d]*\d/.test(starred[2]) && /[A-Z][^A-Z]*[A-Z]/.test(starred[2]) &&
    (starred[1].match(/[A-Za-z]/g) ?? []).length >= 3) {
    out = starred[1].trim();
  }
  // "PAPERBOX* I04112-28117733 CAMDEN DE": an invoice number, for the same reason.
  const invoiced = /^([A-Za-z][A-Za-z0-9.\-& ]{2,24}?)\s*\*\s*[A-Z]{0,3}[-#]?(?:[\d·•][-·•]{0,2}){6,}/.exec(out);
  if (invoiced) out = invoiced[1].trim();
  // A name the vocabulary knows ("NOON *FOOD", "APPLE *SERVICES") is the shop's own, not the gateway's.
  out = platformOfDescriptor(out, getActiveCountry(), (known) => normalizeServiceName(known) !== null ||
    classifyMerchantDescription(known, 'expense').categoryDeliberate, true) ?? out;
  out = peelPrefix(out, /^[A-Za-z0-9][A-Za-z0-9.\-&_ ]{0,14}\*\s*/);
  // "SP ALL-CHARMS", "SP LUETTI 1980", "SP TODD SNYDER" — one acquirer's
  // literal prefix, UPPER-CASE only so a mixed-case name starting with "Sp"
  // is left alone. "2C2P" is the Thai gateway behind WWW.2C2P.COM*2C2P BOLT.
  out = peelPrefix(out, /^SP\s+/);
  out = peelPrefix(out, /^2C2P\s+/i);
  // Terminal id in FRONT of the name: "D586-TEXAS RHOUSE", "PZD131 CENTRAL
  // PHUKET", "DB267 FO SHARJAH CORNI". Three letters at most and three digits
  // at least, which is the shape of a terminal id and not of a shop ("H2O",
  // "A2Z", "7-11" and "SHOP24" all fail it).
  out = peelPrefix(out, /^[A-Za-z]{1,3}\d{3,6}[-\s]\s*/);
  // Peel repeatedly: "TGI FRIDAYS DUBADUBAI" carries two. Never peel a name
  // down to nothing — a shop really can be called Dubai something.
  let prev = '';
  let peeledPlace = false;
  while (prev !== out) {
    prev = out;
    const peeled = out.replace(PLACE_TAIL_RE, '').trim();
    if (peeled !== out && (peeled.match(/[A-Za-z]/g) ?? []).length >= 3) {
      out = peeled;
      peeledPlace = true;
    }
  }
  // "AL NIMAR AL ABYADHdSHARJAH" → the lone lowercase letter left behind by
  // the peel is acquirer corruption, not the end of the name.
  if (peeledPlace && /[A-Z][a-z]$/.test(out)) out = out.slice(0, -1).trim();
  // A HOST NAME IS NOT A SHOP NAME. Now that MERCHANT_RE keeps a multi-label
  // host whole (HOST_LABELS), "www.shein.com" arrives intact and the parts of
  // it that identify the SHOP are the middle labels: the "www" is a
  // convention and the TLD is a registry. Left on, the row read "Www.shein"
  // and could never group with the same shop billed through any other
  // descriptor.
  //
  // The TLD list is the same one MERCHANT_RE will accept, so this can only
  // ever strip a suffix the merchant grammar itself put there.
  out = out.replace(/^www\./i, '').trim();
  return out.replace(/(?:\s+COM|\.(?:com|ae|net|org|io|co|ai))$/i, '').trim();
}

const MERCHANT_FIELD_LINE_RE =
  // "الي:" (post-fold "الى:") is the Saudi transfer beneficiary field.
  /^(?:merchant(?:\s+name)?|payee|beneficiary(?:\s+name)?|biller|vendor|store|shop|at|paid\s+to|to|الي)\s*:\s*(.+)$/i;
const NON_MERCHANT_FIELD_LINE_RE =
  /^(?:ref(?:erence)?(?:\s+no\.?)?|txn\s+(?:id|ref)|transaction\s+(?:id|type|ref)|type|channel|mode|status|terminal(?:\s+id)?|auth(?:ori[sz]ation)?(?:\s+code)?|approval(?:\s+code)?|country|city|time|card(?:\s+(?:no\.?|number))?|account(?:\s+(?:no\.?|number))?|a\/c|from|balance|avl\.?\s*bal(?:ance)?|available\s+(?:balance|limit)|limit)\s*:/i;

function merchantFromLines(raw: string): string {
  if (!raw.includes('\n')) return '';
  const codes = [
    ...Object.keys(UNITS_PER_USD),
    // Folded for the same reason ensureCurrencyPatterns folds them: the text
    // this runs against has already been normalised.
    ...getActiveMarket().currency.aliases.map(foldOrthography),
  ].join('|');
  const amountLineRe = new RegExp(`\\b(?:${codes})\\.?\\s*[\\d,]+(?:\\.\\d{1,2})?`, 'i');
  const lines = raw.split(/\r?\n+/).map((l) => l.trim()).filter(Boolean);
  const amountIdx = lines.findIndex((l) => amountLineRe.test(l));
  if (amountIdx < 0) return '';
  // A labelled block names its payee outright ("Merchant: TAMIMI MARKETS").
  // Read that field wherever it sits, label removed; the label must never
  // become part of the name the user sees and overrides by.
  for (const line of lines) {
    const labelled = line.match(MERCHANT_FIELD_LINE_RE);
    if (!labelled) continue;
    const value = labelled[1].trim();
    if ((value.match(/[A-Za-z]/g) ?? []).length < 3) continue;
    const service = normalizeServiceName(value);
    if (service) return service;
    const cleaned = cleanDescriptor(value.replace(/\s{2,}/g, ' '));
    if (cleaned.length >= 2 && cleaned.length <= 48) return cleaned;
  }
  for (const line of lines.slice(amountIdx + 1)) {
    // Any other labelled field (Ref:, Type:, Channel:, Balance:) is plumbing.
    if (NON_MERCHANT_FIELD_LINE_RE.test(line)) continue;
    if (LINE_DATE_RE.test(line)) continue;
    if (LINE_NOISE_RE.test(line)) continue;
    if (LINE_PROMO_RE.test(line)) continue;
    if (amountLineRe.test(line)) continue;
    if ((line.match(/[A-Za-z]/g) ?? []).length < 3) continue;
    // A known service before an opaque acquirer reference is still the
    // merchant: "VIATOR *IT-1234 London" and "CANVA* I1234-8428 Camden".
    // cleanDescriptor intentionally peels the token before a star for normal
    // gateway/sub-merchant shapes, so preserve a closed service match first.
    const service = normalizeServiceName(line);
    if (service) return service;
    // Acquirer descriptors are fixed-width fields padded with spaces:
    // "EXINITY ME LTD        Dubai           AE" and
    // "WL *STEAM PURCHASE    425-889-9642 WA US". Only drop the tail when it
    // actually looks like the acquirer's location/phone block — "Ziina  *qasr
    // al zain m Sharjah ARE" pads inside the merchant name, and cutting there
    // left the payment gateway as the merchant.
    const pad = line.search(/\s{2,}/);
    const tail = pad < 0 ? '' : line.slice(pad).trim();
    let cleaned =
      tail && /^[\d\s+()-]{6,}|^[A-Za-z .]{1,30}\s+[A-Z]{2,3}$/.test(tail)
        ? line.slice(0, pad).trim()
        : line.replace(/\s{2,}/g, ' ');
    let prev = '';
    while (prev !== cleaned) {
      prev = cleaned;
      cleaned = cleaned.replace(TRAILING_PLACE_RE, '');
    }
    cleaned = cleanDescriptor(cleaned);
    if (cleaned.length >= 2 && cleaned.length <= 48) return cleaned;
  }
  return '';
}

/** Debit messages that are actually transfers: paying a card bill, moving between own accounts. */
// The Arabic side uses the card STEM ("سداد بطاقتك"), so a literal "بطاقه"
// would miss every possessive form.
// MONEY THAT NEVER LEFT THE USER.
//
// The destination is the signal, and only the phrase "own account" was
// recognised — which is not how banks word it. "AED 500.00 was transferred from
// your account 1234 to YOUR ACCOUNT 5678" and "...to your SAVINGS ACCOUNT 5678"
// both landed as AED 500 of spending, so moving money into savings made the
// user look poorer by the amount they had just saved. Paying a credit card from
// a bank account had the same shape, and double-counted against the statement
// row already on the ledger.
//
// The possessive is what makes this safe: "to your savings account" is the
// user's, while "to Ahmed's account" or "to account 5678" is somebody else's
// and stays a real transfer out.
// Both halves are required. The destination alone marks every INCOMING credit
// as a transfer too ("AED 5,000 credited to your account 1234"), which strips
// real income out of the ledger — the same error pointed the other way. Money
// has to be leaving somewhere AND arriving somewhere the user owns.
// A bank or currency name may sit between "your" and the account noun: "to
// your Wio Account ending 5678", "to your USD Account XXX7777". Without them
// a move into the user's own account at another bank, or into their own
// currency account, was AED 2,500 of spending. The names are a closed list,
// never a free word: "to your du account" is a phone bill being paid, and a
// free qualifier would have hidden it as a transfer.
const OWN_ACCOUNT_QUALIFIER =
  String.raw`(?:savings?|current|deposit|call|salary|joint|linked|other|second(?:ary)?|new|` +
  String.raw`wio|liv|mashreq(?:\s+neo)?|neo|emirates\s+nbd|enbd|adcb|fab|adib|dib|rak\s?bank|cbd|hsbc|citi(?:bank)?|` +
  String.raw`emirates\s+islamic|al\s*rajhi|snb|alinma|riyad\s+bank|stc\s*pay|urpay|d360|revolut|wise|payoneer|zand|` +
  String.raw`usd|eur|gbp|aed|sar|inr|pkr|egp|qar|kwd|bhd|omr|jod|cad|aud|chf|jpy|cny|try|foreign\s+currency)`;
const OWN_DESTINATION_RE = new RegExp(
  String.raw`\bto\s+your\s+(?:own\s+)?(?:${OWN_ACCOUNT_QUALIFIER}\s+){0,2}(?:account|a\/c|wallet|pot|goal|credit\s+card|debit\s+card|card)\b`,
  'i');
// The money must leave the USER: "from your account", "from a/c XX12".
// "Salary transfer of AED 15,000.00 from ACME LLC has been credited to your
// account" moves money FROM someone else, and reading any "from" here marked
// salaries and repayments as own-account transfers, hidden from income.
const OUTGOING_MOVE_RE =
  /\b(?:transferred|transfer|debited|deducted|withdrawn|moved|sent|paid)\b(?:[^.\n]|\.\d){0,40}?\bfrom\s+(?:your\b|my\b|the\s+(?:account|a\/?c)\b|(?:(?:[A-Za-z]+\s+){0,2}(?:a\/?c|acc(?:oun)?t?|card)\b\s*(?:no\.?|number|ending(?:\s+(?:in|with))?)?\s*[:#]?\s*[\dXx*•·])|(?:(?:current|savings?|salary|checking|call|deposit|joint)\s+(?:a\/?c|acc(?:oun)?t?)\b)|(?:x+|\*+|[•·]+)\d{3,})/i;
// `Cr.Card` is listed explicitly alongside the spelled-out forms. This is the
// DEBIT leg of the same settlement CARD_GAP handles on the receipt side —
// "debited from your account 1234 towards Cr.Card XXX7720" — and with only the
// receipt leg recognised the account side still counted as spending. Both legs
// have to carry the hint, because it is the pair of them sharing a dedupe key
// that stops one payment landing on the ledger twice.
const TRANSFER_HINT_RE =
  /(?:towards?|for)\s+(?:payment\s+of\s+)?(?:your\s+(?:(?:credit|covered|charge|prepaid)\s+)?card|(?:credit|covered|charge|prepaid)\s+card|cr\.?\s*card|card\s+(?:no\.?\s*)?[\dXx*•])|(?:credit|covered|charge)\s+card\s+(?:bill\s+)?payment|c\/?c\s+payment|cc\s*pymt|crd\s*pmt|card\s*e-?pay|card\s+settlement|own\s+account\s+transfer|transfer\s+to\s+(?:your\s+)?own\s+account|self\s+transfer|سداد بطاق|سداد البطاق|تسديد بطاق|دفعه لبطاق|سداد مبلغ(?:[^.\n]|\.\d){0,40}?ل(?:ل)?بطاق\S*\s+(?:ال)?ايتمان|تحويل بين حساباتك|تحويل الي حسابك/i;

/**
 * The payment service a card descriptor names before its payee's star:
 * "PAYPAL *FARHANAUSMA", "PP*JOHNSMITH", "ZIINA*JOHN SMITH", "MAMO*QASR AL
 * ZAIN". The title loses the prefix (see cleanDescriptor); the row keeps the
 * fact, because what follows the star is as often a person as a shop.
 */
const PROCESSOR_PAYEE_RE = /(?:^|[^a-z0-9])(paypal|pp|ziina|mamo)\s*\*\s*[a-z0-9]/i;

/** The payment service a descriptor names before the payee's star, if any. */
function processorOf(text: string): PaymentProcessor | undefined {
  const name = PROCESSOR_PAYEE_RE.exec(text)?.[1].toLowerCase();
  if (name === undefined) return undefined;
  return name === 'pp' ? 'paypal' : (name as PaymentProcessor);
}

// What makes a message a card or point-of-sale purchase: the purchase word, a
// card that was used, charged or paid with, a debit at a named place, or the
// Arabic شراء / نقاط البيع / باستخدام بطاقة.
const CARD_PURCHASE_RE =
  /\b(?:purchase[ds]?|pos|spent|e-?commerce)\b|\bcard\b(?:[^.\n]|\.\d){0,80}?\b(?:used|charged|paid)\b|\b(?:used|charged)\b(?:[^.\n]|\.\d){0,40}?\bcard\b|\b(?:using|with)\s+(?:your\s+)?(?:(?:credit|debit|prepaid)\s+)?card\b|\bdebited\b(?:[^.\n]|\.\d){0,60}?\bat\s+[A-Za-z]|(?<![ء-ي])(?:شراء|مشتريات|نقاط\s+البيع|باستخدام\s+(?:ال)?بطاق)/i;
// Wording any transfer to a person uses, wherever it appears in the message,
// including money charged or paid TO someone ("charged USD 10.50 to Jane Doe").
const PEER_MONEY_RE =
  /\b(?:charged|paid)\b(?:[^.\n]|\.\d){0,40}?\bto\b(?!\s+(?:your|the|use)\b)|\b(?:sent|send|paid\s+to|payments?\s+to|transfer(?:red|s)?|trf|remit(?:ted|tance)?|aani|ipp|raast|zelle|paynow|upi|imps|neft|beneficiary|p2p)\b|المستفيد|مستفيد|تحويل|حوال[ةه]|[اإ]رسال/i;
// A payment service or wallet whose payee is as often a person as a shop,
// with or without its star: "PAYPAL *X", "PAYPAL INST XFER", "PP JOHNSMITH",
// "ZIINA X", "MAMO PAY X", "SQ X" (Square), "CASH APP*X", "STCPAY*X",
// "BENEFIT PAY X", "GCASH X", "REVOLUT X". "Al Maya" is a supermarket.
const PAYMENT_SERVICE_RE =
  /\b(?:paypal|pypl|pp|ziina|mamo|mamopay|sq|square|sumup|iz|izettle|stripe|payby|botim|payit|stcpay|stc\s+pay|cash\s*app|venmo|wise|apple\s+cash|benefit\s*pay|gcash|(?<!\bal[\s-])maya|wechat\s*pay|alipay|paytm|phonepe|urpay|remitly|payoneer|skrill|careem\s*pay|revolut|monzo|geidea|razorpay|tabby|tamara|al\s*ansari)\b/i;
// Any gateway's name and its star before the payee ("PAYBY*JOHN SMITH",
// "NETWORK*محمد", "ZETTLE_*X"), or after it ("JOHN SMITH*PAYPAL"):
// cleanDescriptor peels such a prefix from every title, so what follows the
// star may be a person. In every script and however it is spaced ("QLUB  *ANNA
// MEIER"); the star behind a card's digits ("بطاقة5306* من") belongs to them.
const STARRED_DESCRIPTOR_RE = /(?:[A-Za-z][A-Za-z0-9.&_]*|\p{L}[\p{L}\p{M}.&_]*)[^\S\n]*[*＊∗][^\S\n]*\p{L}/u;
// A payee's account, phone or address inside the shop's descriptor:
// "JOHN SMITH A/C 4521", "JOHN SMITH MOB 050...", "IBAN AE07...", an email.
// A mobile number with its country code and no "+" ("971 50 123 4567",
// "00966501234567", "91 98765 43210") is one too, and so is an IBAN with no
// "IBAN" before it ("AE070331234567890123456", "AE07 0331 2345 6789").
const PAYEE_DETAIL_RE = /\b(?:iban|a\/c|acct|acc\s*no|mob(?:\s*no)?)\b|\b0\d{2}[\s-]?\d{3}[\s-]?\d{3,4}\b|\+\d{8,}|\b(?:00)?(?:97[1-4]|96[5-8]|9[1-4]|880|977)[\s-]?[1-9]\d(?:[\s-]?\d){6,8}\b|\b[a-z]{2}\d{2}(?:(?=[a-z0-9]{11,30}\b)(?:[a-z]*\d){8}|(?:\s[a-z0-9]{4}){3,})/i;
// An exchange house, which pays people: "LULU EXCHANGE X", "UAE EXCHANGE X".
// Read in the payee's name only, since a purchase may state its exchange rate.
const EXCHANGE_HOUSE_RE = /\bexchange\b/i;

/**
 * A card or point-of-sale purchase and nothing else: purchase wording, no
 * transfer or payee wording anywhere outside the shop's name, and no payment
 * service. `payees` are the payee's name as the bank wrote it, before cleanup:
 * a phone or an account there ("KOFI MENSAH 0501234567") is a person's.
 * Transaction.cardPurchase; the only rows whose name may be searched.
 */
function isCardPurchaseMessage(raw: string, payees: readonly string[]): boolean {
  const prose = maskMerchantNames(raw);
  return CARD_PURCHASE_RE.test(prose) && !PEER_MONEY_RE.test(prose) && !PAYMENT_SERVICE_RE.test(raw) &&
    !STARRED_DESCRIPTOR_RE.test(raw) && !/\S@\S/.test(raw) &&
    ![...merchantDescriptors(raw), ...payees]
      .some((descriptor) => PAYEE_DETAIL_RE.test(descriptor) || EXCHANGE_HOUSE_RE.test(descriptor));
}

/**
 * A payee that is a BNPL provider and nothing else: the brand, its domain
 * descriptor (WWW.TABBY.AI), its legal entity (TAMARA FINANCE COMPANY, TABBY
 * FZ LLC) and an acquirer's trailing city/country. Any other word — "Tamara
 * Restaurant", "Cashew Cafe" — makes it a different business.
 */
const BNPL_PAYEE_RE =
  /^(?:www\.)?(?:tabby|tamara|postpay|cashew)(?:\.(?:ai|com|co|ae|sa))?(?:[\s,]+(?:fz[\s-]*llc|fzco|fze|llc|l\.l\.c\.?|finance|financing|company|co\.?|technologies|payments?|uae|ae|are|ksa|sa|sau|dubai|abu\s+dhabi|sharjah|riyadh|jeddah))*$/i;

/** Is this payee name a BNPL provider and nothing else? (Stored-row repair.) */
export function isBnplPayee(name: string): boolean {
  return BNPL_PAYEE_RE.test(name.trim());
}

const CATEGORY_KEYWORDS: [RegExp, CategoryId][] = [
  // Exchange houses move money; they do not sell anything. There is no
  // remittance category to file them under, so they resolve to `other` —
  // honestly unclassified rather than confidently wrong — and the
  // per-merchant categorise flow lets the user pin them once. This sits
  // first so no later consumption rule can claim them.
  [/\b(?:al\s*ansari|al\s*fardan|lulu|uae|sharaf|index|orient|wall\s*street|al\s*rostamani|gcc|joyalukkas)\s*exchange\b|\bexchange\s*(?:centre|center|house)\b|\bmoney\s*exchange\b|western\s*union|\bmoneygram\b/i, 'other'],
  // First, because a direct-debit instalment names a bank and would otherwise
  // fall through every other rule into "other". These three phrasings are
  // specific to standing debt instructions, not to utility direct debits.
  [/\bDD\s+instal?lments?\b|\bDDR\s+Reference\b|Direct\s+Debit\s+Service\s+Instructions?|\b(?:loan|finance|emi)\s+instal?lment\b|\b(?:car|auto|vehicle|home|personal|mortgage)\s+(?:loan|finance)\b|\bloan\s+(?:repayment|account|a\/c)\b|\binstal?lment\s+(?:due|paid|debited)\b/i, 'loan'],
  // Islamic finance, which is a third of UAE retail banking and had no entry
  // in this vocabulary at all. Murabaha (cost-plus sale) and Ijara (lease) are
  // what ADIB, DIB, Emirates Islamic, SIB and Ajman Bank call the product a
  // conventional bank calls a loan, and their instalments were landing in
  // Other — hiding the user's largest recurring outflow from the debt view.
  // Takaful is Islamic insurance, which the parser files under health.
  [/\bmurabaha?\b|\bijarah?\b|\bmusharaka?h?\b|\btawarruq\b|\bdiminishing\s+musharaka/i, 'loan'],
  // No BNPL provider names here. This list reads the WHOLE body, and a BNPL
  // name in a body is not a loan: a card charge to TABBY is the instalment of
  // a purchase (see BNPL_PAYEE_RE in categoryOf), and "Your Tabby Card limit
  // is now ..." is the footer of a purchase at a named merchant. As a body
  // keyword it filed both as Loan, and Loan unlocks the relaxed bill path.
  [/\btakaful\b/i, 'health'],
  // UAE merchants read off a real 300-message accuracy report. Acquirers
  // truncate the descriptor to 20-22 characters, so several of these
  // deliberately match the stub the bank sends ("CATERIN", "GOVERNMEN",
  // "NATIONAL PAR") rather than the merchant's full legal name.
  //
  // `texas r(oad)?house` matches BOTH renderings the acquirer sends — the full
  // name and the "TEXAS RHOUSE" stub. Bare `texas` is NOT here: it is a US
  // state, so it is the CITY field on any card used in Texas, and guessCategory
  // reads the whole message.
  [/caribou|caffe\s*nero|\bpeets?\b|tgi\s*fridays?|\btgif\b|cinnabon|cravia|bakemart|manazil al sham|al bait al shami|qalat trablus|alfatayir|aldumashqi|raydan|sultan saray|koshari|cookie dealer|malfoof|flurya|little neighborhood|friends\s?avenue|friendsavenue|caterin|chocolala|rabbash|arwa cake|cake n more|roti bhai|al tarbouch|buffalo\s+(?:jumeira|mirdif|wings)|cheese\s?cake|widerange fish|25 hours f and b|bloomfield treat|point seven|\bhutong\b|al baar wa al bahr|casa pons|al bahar al mutawasit|thai corner|golden city|\bgazebo\b|fujiyama|texas ?r(?:oad)?house|texas ?chicken/i, 'dining'],
  [/hyper\s?ramez|lavender al madina|mark\s*(?:and|&)\s*save|fresh good day|almed retail|\btops-patong\b|dubai refreshment|falcon ?pack/i, 'groceries'],
  [/max fashion|\bmax\b(?!imum|\s*(?:limit|amount))|new yorker|lefties|la senza|victoria\s?s secret|\bkoton\b|ardene|lovisa|\blevis\b|\bcider\b|mumuso|whsmith|rivoli|malabar gold|l'?oreal|stradivarius|genzy trendz|nice style|honeylove|globale/i, 'shopping'],
  [/alphamed|wellfit|pilates|\bwatsons?\b|oriana|al khabeer al awal/i, 'health'],
  // `car par` was the acquirer's TRUNCATION of "car park", and written with a
  // closing \b it matched only the truncation: "ISLAND PALACE CAR PARK", spelled
  // out in full, fell through every rule into Other. The optional tail covers
  // park/parks/parking as well as the stub.
  [/\blime\s*\*|\blime\s*(?:ride|auth|temp)\b|valtrans|\bcar\s*par(?:k\w*)?\b|golden bay car|yellow line car|smart green line car/i, 'transport'],
  // `fresha` came out of this list: it is a salon-booking platform, and it is
  // named in the personal-care rule below. Left here it would have kept every
  // haircut in Entertainment, since this rule runs first.
  //
  // This WAS one rule mixing leisure venues with software, all pointing at
  // `entertainment`. It is now two rules at the same position, because the
  // position is load-bearing and the categories are not the same thing: both
  // the Craft Docs and the Google Domains messages arrive on a CO-BRANDED card
  // — "your Etisalat Card ending with 0000" — and guessCategory reads the whole
  // body, so the card ISSUER's name decided the category and a domain renewal
  // was filed as a phone bill. The shop is what was bought from; the plastic it
  // was bought with is not. Both halves must therefore stay ABOVE telecom.
  [/meraas|al zajil fairs|tickets fy events|mushrif national|al safa park|global village|majid al futtaim cinemas?|al futtaim cin/i, 'entertainment'],
  // iCloud storage and Microsoft 365 / Gemini / Workspace seats are tools,
  // and the first two arrive under billing names (APPLE.COM/BILL, MSBILL) the
  // entertainment rule below would otherwise claim or nothing would.
  [/splitwise|camscanner|pixocial|pixelcut|\bfinart\b|scaleup|ar ruler|adobe|\bcanva\b|linkedin|\bzoho\b|\bcraft\s+docs?\b|google\s*\*?\s*domains|domains?\s+g\.co|icloud|(?:microsoft|\bmsft\b)(?!\s*\*?\s*(?:xbox|store\s+games))|msbill|office\s*365|google\s*\*?\s*(?:gemini|workspace|g\s?suite|cloud|ads?(?![a-z]))|\bgemini\s+(?:advanced|pro|ultra)\b|\bfigma\b|\bnotion\b|\bdropbox\b|1password|lastpass|nordvpn|expressvpn|surfshark|grammarly|evernote|todoist|calendly|mailchimp|\bshopify\b|squarespace|\bwix\.com|godaddy|\bslack\b|zoom\.us|\bjetbrains\b|\bgithub\b/i, 'software'],
  // Language and learning apps are education, not entertainment.
  [/duolingo|babbel|rosetta\s*stone|\bbusuu\b|brilliant\.org|masterclass|\bblinkist\b/i, 'education'],
  // Paid social and dating subscriptions are leisure spending.
  [/snapchat|\btinder\b|\bbumble\s*(?:app|boost|premium|inc|holding|trading\s+ltd)\b|\bhinge\s*(?:app|dating|\+|plus|premium|x)\b|x\s+corp\.?\s+paid|twitter\s+blue|\bx\s+premium\b/i, 'entertainment'],
  [/etoro|capital\.com|bfinity|bitfi|binance|crypto\.com|interactive brokers|saxo|exinity|banxa|trustwallet|national bonds|iqoption|vibed\.inc/i, 'investing'],
  [/netflix|spotify|anghami|shahid|\bosn\b|starz|disney(?!\s+(?:store|shop))\+?|amazon\s*prime|prime\s*video|you\s*tube\s*premium/i, 'entertainment'],
  [/\bunigaz\b/i, 'utilities'],
  // `lulu` carries a negative lookahead because Lulu Exchange is a
  // remittance house, not the hypermarket — a money transfer was being
  // filed as a grocery shop, which overstates consumption for exactly the
  // users who send money home every month.
  [/carrefour|\blulu\b(?!\s*(?:exchange|money|intl|international))|spinneys|union coop|choithram|grandiose|waitrose|nesto|al maya|west zone|viva supermarket|\bcoop\b|noon minutes|instashop|careem quik|talabat mart|kibsons|park\s*n\s*shop|wellcome\s+supermarket|plaza\s+vea|tottus|biedronka|[zż]abka|kaufland|barakat|el\s?grocer|freshtohome|fresh\s+to\s+home|family\s*mart|lawson|\b7-?11\b|\b7[ -]?eleven\b|mini ?mart\b|shams al buhaira super|hypermarket|superm\w*|grocer|fresh market|baqala/i, 'groceries'],
  [/karam al sham gents/i, 'personal-care'],
  [/uber\s*\*?\s*eats|talabat|deliveroo|zomato|noon food|careem food|eateasy|\bwolt\b|mamaesh|al deek al soori|restaurant|restoran|cafe|coffee|starbucks|costa|tim hortons|mc\s*donald|kfc|hardee|subway|shawarma|shaurma|cafeteria|dining|bakery|baklava|\bpide\b|pizza|burger|grill|chicken|broast|dunkin|krispy|baskin|papa john|pizza hut|domino|wingstop|five guys|shake shack|raising cane|jollibee|al ?baik|karak|chai|juice|catering|kitchen|bistro|donut|gelato|ice ?cream|sweets|pastr|foodcourt|food court|snack|falafel|biryani|mandi|machboos|kabab|kebab|hommus|manakish|allo beirut|wagamama|nando|chili|applebee|cheesecake|paul\b|shakespeare|arabian tea|barista|caribou|filli|karam|zaatar|maraheb|al safadi|automatic\b|\bkeeta\b|americana|kuwait food|restaur|\bsweets?\b|\bbake\b|bakeir|shawerm|noodle|sushi|ramen|bento|taco\b|wings\b|cookies|crumble|pinkberry|kcal\b|tortilla|arabica|hummus|galitos|\bfoods?\b|beverages/i, 'dining'],
  // `toll` carries a NEGATIVE LOOKAHEAD and it is not decoration: "call our
  // toll free number 600 54 0000" is a footer on ordinary purchase alerts from
  // several UAE banks, and a bare \btoll\b would have filed every one of them
  // as transport. What the rule is actually for is the road toll itself —
  // "deducted ... for VAT on toll transaction(s)", which is a Salik charge and
  // belongs beside Salik.
  [/careem(?!\s*food)|uber|yango|\btfl\b|transport\s+for\s+london|bolt\b|udrive|ekar|taxi|\brta\b|road\s*(?:&|and)\s*transport|\bnol\b|salik|darb|mawaqif|mawgif|parkin\b|enoc|eppco|adnoc(?!\s*(?:oasis|coop))|emarat|petrol|fuel|tyre|tire|car wash|autopro|quicklube|oil change|metro|tram|parking|valet|careem bike|\bgrab\b|moi traffic|traffic fines|\brafid\b|cafu\b|cafuae|www cafu|refueled|car cent(?:er|re)|\bdott\b|garage|spare parts|\bcar\s+rentals?\b|\brent-?\s?a-?\s?car\b|\bprkn\b|\bmetro\b|\bmotors\b|\bauto\s+(?:s|se|serv\w*|ac|repair|care|centre|center)\b|\btier\s+(?:[a-z]{2}\s+)?ride\b|mena mobility|cars\s?24|\bferr(?:y|ies)\b|\btolls?\b(?!\s*-?\s*free)/i, 'transport'],
  [/\b(?:dewa|sewa|sewapayment|fewa|addc|aadc|empower|lootah|tabreed|btu)\b|\b(?:saudi|federal|kuwait|qatar)\s+elec\w*|\bmarafiq\b|chilled water|electricity|cooling|utility|sewerage|ajmansewerage|\blpg\b|gas cylinder|\bwater\b(?!\s*park)/i, 'utilities'],
  // "out of credit call service" is Etisalat's own product name for the
  // airtime overdraft a top-up settles; a bare "recharge" is deliberately NOT
  // here, because Salik and nol are recharged too and those are transport.
  [/etisalat|\be&(?![a-z])|eand\b|\bdu\b|virgin mobile|swyp|telecom|mobile recharge|out of credit call service|internet|five telecom|wifi|\btelephone\b|\blandline\b/i, 'telecom'],
  // Word-bounded, for the same reason `\b7-?11\b` is: guessCategory reads the
  // WHOLE message, and a bare "rent" is a substring of current, currently,
  // different, parent and rental agency. "AED 250.00 purchase at NOON ... is
  // currently pending settlement" filed a Noon order under Rent.
  [/\brent(?:al|als|ed|ing)?\b|ejari|landlord/i, 'rent'],
  // Personal care and home services. Neither had a category, so a corpus full
  // of cleaners and salons piled into "other" — one cleaning company alone
  // appeared 15 times. Brand names first, then what the business IS.
  //
  // `salon`, `barber`, `spa`, `beauty`, `laundry`, `dry clean`, `hairdress`
  // and `washmen` came off the shopping rule below to get here. Shopping ran
  // first, so it was already claiming all of them: a haircut and a laundry
  // pickup were both filed as retail, which is why the gap did not show up as
  // "other" and went unnoticed. They are services, not purchases, and a limit
  // on Shopping should not move because someone had their hair cut.
  //
  // These sit ABOVE shopping deliberately. Moving the words without moving the
  // rules would be the same bug with the categories swapped.
  [/urbanclap|urban ?clap|justlife|just ?life|helpling|matic services|home ?maids?|maids? ?in ?minutes|cleantizer|clentizer|\bfixat\b|servicemarket|service ?market|hitches ?(?:&|and) ?glitches|\bserrurier\b|lock ?smith/i, 'home-services'],
  [/\bcleanin|\bcleaner|\blaundr|dry ?clean|\bironing\b|housekeep|house ?maid|maid ?service|pest ?control|handyman|\bplumb|\belectrician|\bac (?:service|repair|clean)|\bcarpent|\bmovers?\b|packers?(?: ?(?:&|and)? ?movers)?\b|deep ?clean|car ?wash|washmen/i, 'home-services'],
  [/fresha|\bglamb\b|\bnstyle\b|tips ?(?:&|and) ?toes|sisters? beauty|laura ?beauty|\bbeautyland\b|pastels? ?salon|\bzenora\b|the ?nail ?spa|qasr al zain/i, 'personal-care'],
  // `hair(?:cut|dress|...)` spelled the word out, so the acquirer's 22-character
  // truncation missed it: "HASSAN AL AZZEH HAIRDRE" is a barber and it read as
  // Other. `\bhaird\w*` covers hairdress/hairdresser/hairdressing/HAIRDRE at
  // once; the leading \b keeps it off "chair" and "mohair".
  //
  // `studio` is NOT here, and that is a decision rather than an omission. The
  // corpus's "AL MAZOON STUDIO" is a ladies' salon, but a studio is a gym, a
  // photographer, a yoga hall and a recording room just as often, and a wrong
  // category is worse than none because the user cannot see that it is wrong.
  // The compound `hair studio` below is safe and stays.
  [/\bsalo{1,2}n\b|\bbarber|\bspa\b|\bnails?\b|\bhaird\w*|\bhair(?:cut|\s?studio)|\bbeauty\b|\bgrooming\b|\bmassage\b|\bmani ?cure|\bpedi ?cure|\bwaxing\b|\bthreading\b|\btattoo\b|cosmetic ?(?:centre|center|clinic)/i, 'personal-care'],
  // TRANSLITERATED personal-care trade words — the twin of the `mataam` /
  // `makhbaz` / `saydaliya` block further down, for the category that had none.
  // These are TRANSLATIONS, not guesses about particular shops: hallaq is a
  // barber (حلاق), mashghal is a ladies' salon-workshop (مشغل), tajmeel is
  // beauty/cosmetics (تجميل). All three are already in the Arabic-script table
  // in markets.ts; this is the same vocabulary spelled the way an acquirer
  // prints it in Latin letters.
  //
  // `jamal` (جمال, beauty) is deliberately absent: it is also one of the
  // commonest men's names in the Gulf, so "JAMAL TRADING LLC" — a shop selling
  // anything at all — would have become a salon.
  [/\bhall?aq\w*|\bhilaqa\b|\bmashghal\b|\bmashgal\b|\btajmeel\b(?![^.\n]{0,24}\b(?:hospital|clinic|medical|polyclinic)\b)|\btajmil\b(?![^.\n]{0,24}\b(?:hospital|clinic|medical|polyclinic)\b)/i, 'personal-care'],
  // Three edits worth naming, because each one is a class rather than a shop:
  //
  // 1. `sun ?& ?sand` was written with the AMPERSAND only, and the acquirer
  //    spells it out: "SUN AND SAND SPORTS LLC" and "SUN AND SANDS SPORTS SHJ"
  //    both read as Other while the brand sat in this list the whole time.
  // 2. `house ?hold` now tolerates the transposition the descriptor actually
  //    carries — "AL BORJ HOUES HOLD TR". A typo'd descriptor must land where
  //    its correctly-spelled twin lands, or one chain becomes two categories.
  // 3. `[a-z]+cart` is the e-commerce naming convention (Cococart, Instacart),
  //    and the required prefix is what makes it safe: a BARE "cart" is a word
  //    in ordinary prose, "…cart" as one token is a storefront.
  [/amazon|noon(?!\s*(?:food|minutes))|shein|temu|aliexpress|tradeling|namshi|ounass|\bsivvi\b|ikea|home centre|homebox|home box|pan emirates|danube home|ace hardware|dragon ?mart|sharaf|jumbo|emax|virgin megastore|decathlon|sun\s*(?:&|and)\s*sands?\b|todd ?snyder|\b[a-z]+cart\b|nike|adidas|puma\b|\bh ?& ?m\b|zara\b|bershka|pull ?& ?bear|matalan|max fashion|centrepoint|splash\b|lifestyle|brands for less|daiso|miniso|mumzworld|firstcry|toys ?r ?us|dubizzle|mall\b|store|shop|boutique|tailor|tailo\b|perfume|jewel|gold ?souk|florist|flower|fashion|garment|abaya|red ?tag|landmark retail|citywalk|matajer|american eagle|hennes|uniqlo|sephora|skechers|lc waikiki|\basos\b|alibaba|duty ?free|dufry|\boutlet\b|jashanmal|hou[es]{2} ?hold|majid al futtaim|\bmaf\b|gmg consumer|al ?shaya|pull ?(?:&|and) ?bear|under armour|crc sports|yzy sply|\byeezy\b|\baiiz\b|brand folio|\bg o a t\b|\bqdf\b|\baneeq\b|\boff ?price\b/i, 'shopping'],
  // `\bphy\b` is the acquirer's abbreviation for a pharmacy — "CITY LIFE PHY
  // BR5-1303" — and it doubles as the stub of "physiotherapy". Both are health,
  // which is why one short token is safe here and would not be anywhere else.
  [/emirates health servic\w*|pharmacy|phcy|life pharm|bin sina|boots\b|supercare|clinic|hospital|aster|medcare|\bnmc\b|mediclinic|saudi german|burjeel|zulekha|prime medical|\bdental\b|medical|medic\b|polyclinic|physio|optic|vision|lab\b|diagnostic|x-?ray|derma|vet\b|veterinar|sukoon|\bdaman\b|\baxa\b|insuran|\bins\b|wathba|gym\b|fitness|classpass|padel|jiu[-\s]?jitsu|martial\s+arts|karate|taekwondo|phar\b|\bphy\b|pharma|sports? club|fit body|be ?fit\b|bodybuilding|\bseha\b|patient portal|bioniq|supplement|dietary supp|nutrition|ole for sports|sports? ?(?:playgr|ground|centre|center|complex|academy|arena|hall)|football|futsal|tennis|basketball|swimming|athletic|insura\w*/i, 'health'],
  [/school|university|college|tuition|academy|nursery|kindergarten|\bgems\b|taaleem|kumon|udemy|coursera|coursra|skillshare|training (?:center|centre)|institute/i, 'education'],
  [/emirates(?!\s*(?:nbd|islamic|coop))|flydubai|etihad|air arabia|airline|airways|\bhotel\b|rotana|marriott|hilton|hyatt|radisson|movenpick|sheraton|ibis\b|novotel|booking|airbnb|agoda|expedia|almosafer|musafir|wego\b|cleartrip|wizz|visa fee|travel|resort|oberoi|chedi|meridien|fairmont|loungekey|dragonpass|airport ?(?:companion|lounge)|dayuse|trip\.?\s?(?:dot ?)?com|viator|makemytrip|airasia|hoteltonight|daypass/i, 'travel'],
  // Moved OUT of this rule and into the `software` one below: openai, chatgpt,
  // anthropic, claude, getresponse, domain.com, godaddy, namecheap, hostinger
  // and `hosting`. A domain renewal and a cinema ticket are not one habit.
  // `alldebrid` / `real-debrid` stay, because those are download and streaming
  // services, not tools.
  //
  // `playgrou\w*` replaces the spelled-out `playground`: "ARD AL MALAIEB
  // PLAYGROU" is the acquirer's truncation, and `malaeb`/`malaieb` is ملاعب,
  // "pitches" — the transliterated word for the same thing.
  //
  // `abu dhabi media` is written out in full ON PURPOSE. A bare `media` would
  // have caught "DUBAI MEDIA C" — Dubai Media CITY, the free zone, which is the
  // CITY field on a real software purchase in this corpus, so the rule would
  // have filed a SaaS charge as a broadcaster.
  [/playstation|\bpsn\b|xbox|steam|nintendo|app store|google\s*\*?\s*(?:play|tv)\b|itunes|apple\.com|you\s*tube|national park|cinema|vox\b|reel\b|novo\b|roxy\b|imax|netflix|spotify|anghami|shahid|osn\b|starz|game\b|gaming|arcade|bowling|magic planet|kidzania|global village|ferrari world|yas island|img world|wild wadi|aquaventure|dubai parks|adventure|entertainment|theme park|water ?park|pla[yi]?grou\w*|palygrou\w*|\bmalaeb\b|\bmalaieb\b|ball talent|alldebrid|real-?debrid|\bmuzz\b|pm connect|tod\.?\s?tv|abu ?dhabi ?media|museum|prison island|x ?strike|billiard|snooker|\bgolf\b|shooting|leisure|theentertainer|little fox|g2a\b|cdkeys|oculus|stadia|al futtaim cin|\bcin\b|bounce\b/i, 'entertainment'],
  [/donat|charity|zakat|sadaqah|dubai cares|red crescent|beit al khair|dar al ber|gofundme/i, 'charity'],
  // Developer and AI tooling billed per seat. This rule already existed and
  // already carried a comment saying it was "a whole spending family the
  // vocabulary had no entry for" — it pointed at `entertainment` because that
  // was the closest thing available, not because anyone thought Vercel was
  // entertainment. It now points at the category it always meant.
  //
  // Two came OUT while relabelling, because they are content and not tools:
  // `muzz` (a dating app) and `pm connect` (a mobile-content biller) are on the
  // entertainment rule above.
  //
  // BRAND entries added from the accuracy corpus: pandadoc, copy.ai, hopper hq
  // and YAMM. The last one is worth naming — the report lists "YAMM.COM" under
  // entertainment and "YET ANOTHER MAIL MERGE" under software, and they are the
  // same Gmail add-on under two descriptors, which is precisely the kind of
  // split one canonical rule exists to close.
  //
  // `hopper hq` is spelled with its suffix ON PURPOSE: bare `hopper` is the
  // flight-booking app, which is travel.
  [/\bcursor\b|\blovable\b|\bcluely\b|\brork\b|\bloopcv\b|skywork|beautiful\.ai|resume-?now|\brezi\b|bettercv|kickresume|nanonoble|hostgator|namecheap|name\.com|hetzner|openrouter|presentations ?ai|mailsuite|vercel|netlify|supabase|railway\.app|replit|midjourney|perplexity|elevenlabs|runway\b|google ?one|fiverr|mailtrack|\bvpn\b|protonmail|openai|chat\s*gpt|anthropic|\bclaude\b|getresponse|domain\.com|godaddy|hostinger|\bhosting\b|pandadoc|copy\.?ai|hopper ?hq|yamm\.com|yet another mail merge|\bmail ?merge\b|grubtech|zoho(?:-books|\s+books)|template ?monster|\bfoodics\b|\bdeliverect\b/i, 'software'],
  // Leisure venues and cinema distributors. Deliberately no district names
  // here — "City Walk" appears in the descriptor of every shop and cafe in
  // it, and matching it sent a coffee roastery to entertainment.
  [/gulf film|al mamzar|mamzar park|\bcinema\b/i, 'entertainment'],
  // Finance houses: an instalment to one of these is debt, like a bank DD.
  [/aafaq|amlak|tamweel|dunia finance|\bfinance house\b|reem finance|\bal hilal\b/i, 'loan'],
  // Food-delivery and restaurant-tech processors: these are meals, whatever
  // the descriptor says.
  //
  // "qlub" is the strongest of these and the reason it leads: it is the UAE
  // QR table-payment platform, and it appends itself to the venue's own name
  // in the card descriptor ("Kokoro qlub, sharjah", "LaBoheme-Muntazahqlub",
  // "BreakbyMara-AlJqlub"). Every descriptor carrying it is a restaurant bill,
  // whatever the venue is called — nine of them sat in Other.
  // `grubtech` is deliberately NOT here, and it used to be. Grubtech sells a
  // POS/order-management system TO restaurants — it is a monthly software bill
  // for the operator, never a meal for a diner, and nobody has ever eaten at
  // one. The word looks like food and is not: 55 charges of AED 1,295.63 on
  // one user's card were filed as Dining, which is a four-figure hole in a
  // dining budget every month for a line item that belongs in Software.
  [/qlub|\botter\b|carriage|deliveryhero|delivery hero|talabat|maxzigoodfood|alsafadi|wardt alsham|al tahadi|la barra|brass monkey|si italiano|tareeq al khalidiah|aseer time|nightjar|alpha flight|kitopi|new star families(?! sprm)/i, 'dining'],
  // Transliterated Arabic trade words. Half the descriptors on a UAE card
  // statement are Arabic shop names in Latin letters, and an English-only
  // vocabulary can never read them — which is why so much landed in Other.
  //
  // These are translations, not guesses about particular shops: aseer is
  // juice, mataam is restaurant, makhbaz is bakery. The English equivalents
  // (juice, restaurant, bakery) are already in the rules above; this is the
  // same vocabulary written the way the acquirer prints it.
  [/\baseer\b|\bmataam\b|\bmat3am\b|\bmakhbaz\b|\bmakhbz\b|\bfurn\b|hal[ae]w[iy]?[ay]{1,2}t|\bhalawa\b|\bqahwa\b|\bgahwa\b|\bmashawi\b|\bmeshwi\b|\bmashwi\b|\bfatayer\b|\bfattayer\b|\bsaj\b|\bmandi\b|\bmatbakh\b/i, 'dining'],
  [/\bthimar\b|\bthimaar\b|\bkhudar\b|\bkhodar\b|\bkhudra\b|\blahm\b|\blahom\b|\bleham\b|\blahham\b|\bsamak\b|\bdajaj\b|\bdajaaj\b|\bbaqal\w*|\bbakal[ae]\b|\btamoor\b/i, 'groceries'],
  [/\bsaydal\w*|\bsaidal\w*|\bsydal\w*/i, 'health'],
  // AliPay / WeChat descriptors are marketplace purchases.
  [/\balp\*|weixin\*|taobao|otherretail|guangdong|personalservices/i, 'shopping'],
  // Brokerages, crypto on-ramps and savings certificates. This rule used to
  // point at `other`, with the comment "moving money, not spending it", and
  // that reading is still correct — what changed is that `other` was the wrong
  // way to say it. `other` is ALSO what the parser returns when it understood
  // nothing, and on screen the two are one word: a real export showed thirty-odd
  // eToro and Capital.com rows that the user could only read as "the app does
  // not know what this is". A named category says the same thing out loud, and
  // it groups, which "other" can never do.
  //
  // `iqoption` and `vibed.inc` are new from the accuracy corpus. Bare `cro`
  // (crypto.com's token, and how one descriptor arrives) is deliberately NOT
  // here — three letters with no context would fire inside far too much, and
  // `crypto.com` already claims that merchant by name.
  // Government sits AFTER transport/utilities so traffic fines, RTA and SEWA
  // keep their more specific buckets.
  //
  // `economic depart` only ever matched one word order, and the descriptor in
  // the corpus is the other one — "DEPARTMENT OF ECONOMIC". `department(s) of`
  // generalises it: in a UAE card descriptor that phrase is a government body,
  // and requiring the "of" is what keeps it off a DEPARTMENT STORE.
  [/smart dubai|smartdxbgov|digital sharjah|sharjah finance|govt of|government|ministry|ministries|municipality|sharjah police|dubai police|abu dhabi police|noqodi|ica smart|\bicp\b|vfs global|\bukvi\b|tasheel|amer cent|federal authority|immigration|dubai courts|al etihad credit|tahseel|dubai pay|\bmoi\b|\bmofa\b|emirates id|residency|prosecution|notary|\bgdrfa\b|economic depart|\bdep(?:t|artment)s?\s+of\b|\bded\b|governmen|muncipal|economic zone|free ?zone|\bdmcc\b|\bjafza\b|\bdafza\b|\bifza\b|\bshams\b|masdar city|dubai integrated eco/i, 'government'],
  [/salary|payroll|wages/i, 'salary'],
  // ── acquirer prefixes ──
  //
  // These sit below every brand rule and above the structural fallbacks,
  // because the sub-merchant always knows better: PAYPAL *REALDEBRID is a
  // Real-Debrid subscription and GOOGLE*YOUTUBEPREMIUM is YouTube, and both
  // are claimed by name long before anything here.

  // Card-verification holds, not purchases. Before the Play Store rule, which
  // would otherwise call this AED 4.00 an in-app purchase. `other` here is an
  // ANSWER — the row is understood — so it must not read as an unread format.
  [/\bwallet\s*temp\b/i, 'other'],
  // The BANK'S OWN subscription fee, charged to the user's own card ("has been
  // charged AED 24.90 for Liv. Prime"). Like `wallet temp`, `other` here is an
  // ANSWER and not a shrug: the app has no `fees` category, and inventing one
  // for a single product would be a bigger claim than this evidence supports.
  // What the rule buys is that the row stops being reported as an unread
  // format — the parser understood it perfectly, there is just nothing else
  // truthful to call it.
  [/\bliv\.? ?prime\b/i, 'other'],
  // Google bills the Play Store and in-app purchases through this prefix.
  [/google\s*\*/i, 'entertainment'],
  // ...whereas PayPal with NO star and no payee is the account-verification
  // charge PayPal makes when a card is added. The star is the whole
  // discriminator, which is why these are two rules and not one.
  [/\bpaypal\b/i, 'other'],
  // UAE checkout platform, and the UK retailer's UAE storefront: the glued
  // descriptor decomposes as NEXT + UAE + AED + ECOM. Matched whole, because
  // a bare `next` would match half the sentences in a bank SMS.
  [/\bzbooni\b|nextuaeaedecom/i, 'shopping'],
  // ── The same vocabulary in Arabic script ──
  //
  // The twin of the transliteration block above: half of what a UAE handset
  // receives is written in Arabic, and an English-only vocabulary can never
  // read it, so all of it landed in Other.
  //
  // Placement is deliberate — AFTER the brand rules (so a bilingual alert
  // resolves to the Latin brand and one merchant override covers both
  // spellings) and BEFORE the structural fallbacks (so "مطعم الطازج" is dining
  // and not whatever the generic groceries rule happens to catch).
  //
  // Every literal is post-fold: مقهى is written مقهي, قهوة is قهوه, صيدلية is
  // صيدليه. A rule written the natural way can never fire.
  [/مطعم|مطاعم|مقهي|قهوه|كافيه|مخبز|مخابز|حلويات|شاورما|بيتزا|برجر|مشاوي|فطاير|عصير|عصاير|كافتيريا|ماكولات|وجبات|مطبخ|بوفيه|كنافه|فلافل|بروست|ايس كريم|ايسكريم|شوكولاته|طلبات|ديليفرو|ستاربكس|ماكدونالدز|كريم فود/i, 'dining'],
  [/بقاله|بقالات|سوبرماركت|هايبرماركت|هايبر|تموين|خضار|خضروات|فواكه|ثمار|لحوم|اسماك|دواجن|تمور|جمعيه تعاونيه|التعاونيه|كارفور|لولو|سبينيز/i, 'groceries'],
  // "طبي" (medical) is BOUNDED, and that boundary is load-bearing: Arabic
  // letters are not `\w`, so an unanchored طبي matches inside تطبيق —
  // "application". Etisalat's own Arabic payment receipt says it paid through
  // "تطبيق إتصالات" (the Etisalat app), and 29 real telecom bills in this
  // corpus were filed as HEALTH by that one substring. The article and the
  // feminine/plural endings are spelled out so الطبية and طبيب still match.
  [/صيدليه|صيدليات|مستشفي|مستوصف|عياده|عيادات|(?:^|[^ء-ي])(?:ال)?طبي(?:ه|ات|ب|به|بات|ين)?(?![ء-ي])|مختبر|تحاليل|اسنان|بصريات|نظارات|مركز صحي|نادي رياضي|لياقه/i, 'health'],
  // "كريم" is both Careem and the word for cream, exactly like the English
  // careem/ice-cream collision the rule above already guards — hence the
  // explicit letter boundaries, since \b is meaningless here.
  [/بنزين|وقود|محطه وقود|تاكسي|سياره اجره|مواصلات|مواقف|سالك|رسوم مرور|مغسله سيارات|كراج|قطع غيار|مترو|(?:^|[^ء-ي])كريم(?![ء-ي])|اوبر|ادنوك|اينوك/i, 'transport'],
  [/كهرباء|مياه|تبريد|تكييف مركزي|صرف صحي|اسطوانه غاز|ديوا/i, 'utilities'],
  [/اتصالات|انترنت|شريحه|رصيد الجوال|شحن الجوال|هاتف|خط ارضي/i, 'telecom'],
  [/ايجار|عقد ايجار|المالك/i, 'rent'],
  [/مدرسه|مدارس|جامعه|كليه|حضانه|روضه|معهد|رسوم دراسيه|دورات تدريبيه/i, 'education'],
  [/طيران|رحله|تذاكر|فندق|فنادق|منتجع|حجز فندقي|سفر|سياحه/i, 'travel'],
  [/سينما|ملاهي|العاب|ترفيه|حديقه|منتزه|بولينج|نتفليكس|انغامي/i, 'entertainment'],
  [/تبرع|تبرعات|صدقه|زكاه|جمعيه خيريه|خيريه|بيت الخير|الهلال الاحمر/i, 'charity'],
  [/قرض|تمويل|قسط|اقساط|مرابحه|اجاره|تمويل شخصي|تمويل عقاري/i, 'loan'],
  [/بلديه|شرطه|وزاره|حكومه|حكوميه|مخالفه|مخالفات|الهجره|الجوازات|تصريح|اقامه|هويه/i, 'government'],
  [/محل(?![ء-ي])|محلات|متجر|سوق|مركز تجاري|مول|ازياء|ملابس|احذيه|عطور|مجوهرات|اثاث|الكترونيات|مكتبه|هدايا|صالون|حلاق|خياط|تجاره|تجاريه|ايكيا|(?:^|[^ء-ي])نون(?![ء-ي])|امازون|شين|نامشي|سنتربوينت/i, 'shopping'],
  // Structural fallbacks — what the merchant IS, when no brand matched.
  // These sit last so brand rules always win.
  //
  // "7-11" is word-bounded because it was unanchored, and guessCategory is fed
  // the WHOLE message: any card, account or reference number containing 711
  // ("Debit Card ending 4711") filed the row as groceries. `\b7-?11\b` cannot
  // match inside 4711 — the 4|7 junction is not a word boundary.
  [/hypermarket|supermarket|superm\w*|hyperm\w*|mini ?mart?\b|\bmart\b|grocer|baqala|coop\b|co-?op|vegetables|\bfruits?\b|butcher|fish market|meat\b|roastery|adnoc oasis|zoom\b|\b7-?11\b|\b7-?eleven\b|circle k|last chance|day to day|gala\b|west zone|foodstuff|tawfeer|tawpeek|vending|\bmarket\b|\bsupe\w*\b|sprmkt|spmkt|\bsprm\b|\bsmkt\b|now ?now|\bviva\b|smart seven|mazraat|janata|aswaaq|plus point|\bspices?\b|\bdates? (?:llc|tr|trading)\b|\bgro\b|\bgroc\b|\bhymkt\b|hypermkt|\bfoodstuff|nuts? (?:tr|llc)\b|\bbakala|dairy|\bmeats?\b/i, 'groceries'],
  // Three additions here rather than on a brand rule, because each is what the
  // place IS and the position is what makes them safe — every brand rule above
  // has already had its turn.
  //
  // `\bfoo\b` is the acquirer's truncation of FOOD ("AL WHAH INTERNATIONAL
  // FOO"), the same class as CATERIN and GOVERNMEN elsewhere in this table.
  // `\blebanan\b` is لبنان beside the `lebanese`/`libnan` already here.
  // `\blounge\b` is the one to watch: an AIRPORT lounge is travel, not dining,
  // and the travel rule above is what keeps it — `loungekey`, `dragonpass`,
  // `airport companion` and now `airport lounge` are all claimed there first.
  // Hotel and shisha lounges, which is what is left by the time control
  // reaches this line, are meals.
  [/\brest\b|\bres\b|\bresto\b|restur|caf[et]{2}eria|cafteria|cafet|coffe|caffeine|tea ?house|eater|diner\b|canteen|barbecu|\bbbq\b|burgr|\bgrill|charcoal|tacos?\b|shawerma|ice ?cre|icecre|frozen|chocolat|\bcandy\b|sweet ?shop|donuts?\b|waffle|crepe|creperie|smoothie|fruitpunch|fruit ?punch|thai ?food|\bsushi|noodl|\bwok\b|\bcocina\b|trattoria|pizzeria|steak|seafood|fish ?house|fish ?market|chinese|iranian|lebanese|libnan|\blebanan\b|portuguese|\bsoory\b|syrian|shamiah|lukmah|turkish|indian ?restaur|biriyani|kabsa|foodstuff ?tr\b|\bfoodco\b|\bcaf\b|\bfoo\b(?![^.\n]{0,20}\b(?:trading|tr\b|construction|contracting))|(?<!\b(?:tile|tiles|furniture|showroom|interior|interiors|carpet|kitchen|bath|sofa)\s)\blounge\b(?![^.\n]{0,20}\b(?:furniture|tile|tiles|showroom|trading|interiors?))/i, 'dining'],
  // "Centre" sits here, in the structural fallbacks, rather than with the
  // brands: a medical centre is health and a car centre is transport, and both
  // of those rules run earlier. By the time anything reaches this line, the
  // only centres left are the retail kind.
  [/trading|general trading|electronics|mobile(?:s| shop)|computer|stationery|bookshop|book ?store|gifts|accessories|garments|textile|readymade|footwear|shoes|optical shop|\bcent(?:er|re)\b|\bcentr[ei]\b|\bplaza\b|\bsouq\b|\bbazaar\b|garments?|ready ?made?|furniture|\bretail\b/i, 'shopping'],
];

/**
 * WHAT THE ACQUIRER CUT OFF — read against the MERCHANT NAME, never the body.
 *
 * The descriptor field is fixed width, so the last word of a shop's name is
 * routinely delivered as a stump: SUPERMARKET arrives as "SUP" or "SU",
 * CENTRE as "CEN". One rule keyed on the stump is worth more than a hundred
 * merchant entries — "AL BAIT ALHAMAWI SUP" alone is 33 rows in this corpus,
 * "ATLAS TOWER GIFT CEN" another 20 — and the main table already works this
 * way for the longer cuts (`\bsupe\w*\b`, `\bfoo\b`, CATERIN, GOVERNMEN).
 *
 * TWO THINGS MAKE THIS SAFE, AND NEITHER IS OPTIONAL.
 *
 * 1. It reads the MERCHANT, not the message. Every other table here is fed the
 *    whole SMS, and a two-letter stump loose in a body would file rows by
 *    whatever the bank happened to write in its footer. It is also the only
 *    reason the plain English words below can be here at all: "discount" and
 *    "gift" are promo-footer vocabulary — PROMO_RE matches both — so against a
 *    body they would categorise by advertisement. Against a shop's own name
 *    they say what the shop sells.
 * 2. It runs LAST, after every keyword table has had its turn, so it can only
 *    ever turn `other` into something. A rule here cannot take a category
 *    away from a row that already had one.
 *
 * The short stumps are anchored to the END of the descriptor AND behind a
 * word boundary, which is the only place a truncation can leave them. Nothing
 * here reaches a category that unlocks the relaxed bill path in
 * subscriptions.ts (utilities/telecom/rent/loan): a stump is a weak signal and
 * must never be able to mint a recurring bill.
 */
const TRUNCATED_DESCRIPTOR_KEYWORDS: [RegExp, CategoryId][] = [
  // SUPERMARKET. "AL BAIT ALHAMAWI SUP" (33x), "ABDULLA AND NASIR SU" (5x).
  // The main table's `\bsupe\w*\b` already covers every cut from SUPE on;
  // these are the two shorter ones, and end-anchoring is what keeps "SU" from
  // matching the start of a hundred ordinary words.
  [/\s(?:su|sup)$/i, 'groceries'],
  // CENTRE. "ATLAS TOWER GIFT CEN" (20x). The main table has `cent(er|re)`
  // and `centr[ei]`; CEN and CENT are the cuts it cannot see.
  [/\s(?:cen|cent|centr|cente)$/i, 'shopping'],
  // A gift shop and a discount store, both of them stated plainly in the
  // name: "ATLAS TOWER GIFT CEN", "AL WAHDA DISCOUNTS C" (8x). Body-unsafe,
  // merchant-safe — see (1) above.
  [/\bgifts?\b|\bdiscounts?\b|\bstationer/i, 'shopping'],
  // A shisha cafe is a meal out: "BAIT AL SHISHA SMOKI" (13x). CHICKEN is
  // here for its truncations; the four-letter cut "CHIC" is deliberately NOT,
  // because a boutique really is called chic and nothing in the descriptor
  // tells the two apart.
  [/\bshisha\b|\bsheesha\b|\bhookah?\b|\bchick\w*\b/i, 'dining'],
  // Cotton On's stationery brand, whole-name anchored: "typo" is an English
  // word, and only a descriptor that OPENS with it is the shop.
  [/^typo\b/i, 'shopping'],
  // An electronics or electrical-goods shop, as the acquirer truncates it:
  // "SALIM AL SHAMSI ELECT", "AL NOOR ELECTR". Merchant-only and run last, so
  // a utility ("DUBAI ELECTRICITY") or an electrician has already been claimed.
  [/\belect(?:r|ro|ron|roni|ronics?|rical)?$|\belectronics?\b/i, 'shopping'],
];

/**
 * An incoming credit that NAMES WHOEVER SENT IT.
 *
 * `b/o` ("by order of") is what a bank prints in front of the originator on an
 * inbound transfer, and a company suffix in the body is the other reliable
 * tell: an unnamed credit does not carry an LLC.
 *
 * Both markers are anchored on ONE side only, because the real message that
 * proved this arrives with the fields run together — "File Ref 1234535B/O
 * DELIVERY HERO TALABAT DB LLCTalabat Biweekly Payment". A leading \b before
 * the B and a trailing \b after the C both fail on that string, and it is a
 * genuine business payout.
 */
const ORIGINATOR_RE = /b\/o\b|\b(?:l\.?l\.?c|ltd\b|limited\b|fze|fzco|dmcc|plc\b|inc\b)/i;
const BUSINESS_INCOME_EVIDENCE_RE =
  /\b(?:invoice|client|customer|merchant\s+(?:payout|settlement)|net\s+(?:online\s+)?sales|payout|talabat|delivery\s+hero)\b/i;
const PAID_INVOICE_RE =
  /\binvoice(?:\s+(?:(?:no\.?|number|#)\s*)?[a-z0-9-]+)?\s+(?:was\s+|has\s+been\s+)?(?:paid|settled)\b/i;

/**
 * Closed originator names proven by merchant-settlement alert fixtures.
 *
 * These credits do not use the parser's ordinary `from <payer>` grammar. FAB
 * puts the originator after a transfer reference and sometimes glues `LLC`
 * directly to `Balance Net Online Sales`, so the row was counted as Business
 * but displayed as the unhelpful `Incoming transfer`.
 */
function businessIncomeTitle(raw: string): string | null {
  if (/\bdelivery\s+hero\s+talabat\s+db\s+l\.?l\.?c/i.test(raw)) return 'Talabat sales';
  if (PAID_INVOICE_RE.test(raw)) return 'Invoice payment';
  // Some banks put a corporate originator before the credit clause rather
  // than after `from`/`B/O`: "AED 11,507.73 sent by NETWORK INTERNATIONAL LLC
  // ... has been credited into your account". A legal suffix is strong
  // business-origin evidence; a person's name without one deliberately stays
  // an unclassified incoming transfer.
  const sentByCompany = raw.match(
    /\bsent\s+by\s+([A-Z][A-Z0-9 .&'\/-]{1,72}?\s+(?:L\.?L\.?C|LTD|LIMITED|PJSC|PSC|FZE|FZCO|DMCC|INC|PLC))\b/i,
  )?.[1];
  if (!sentByCompany) return null;
  const name = sentByCompany
    .replace(/\s+(?:L\.?L\.?C|LTD|LIMITED|PJSC|PSC|FZE|FZCO|DMCC|INC|PLC)\.?$/i, '')
    .trim();
  return titleCase(cleanDescriptor(name));
}

/**
 * Shared strict category compatibility. Other is valid in either direction,
 * while a merchant rule retains the direction in which the user chose it.
 */
export function overrideFitsDirection(category: CategoryId, type: TransactionType): boolean {
  return categorySupportsType(category, type);
}

/**
 * The category, AND whether the parser actually decided it.
 *
 * `other` means two opposite things and the caller has to be able to tell them
 * apart: a brokerage top-up or a card settlement is `other` on purpose, and a
 * row that merely failed every rule is `other` by default. `healPatch` uses the
 * difference to decide whether to keep the raw SMS for the accuracy report, and
 * the report itself uses it to decide whether a row is an unread format. Both
 * treated the two as one and reported every deliberate `other` as a parser
 * failure — 30-odd eToro and Capital.com rows in a single export.
 *
 * `pinned` is the third answer, and it is a different question from
 * `deliberate`: it says the category came from the USER's merchant rule rather
 * than from any rule of ours. `deliberate` is true for both, which is correct
 * for the accuracy report and wrong for `healPatch` — see the raw-retention
 * branch there for what it cost.
 */
function categoryOf(
  text: string,
  type: TransactionType,
  overrides?: Record<string, CategoryId>,
  merchant?: string,
  marketId?: 'AE' | 'SA' | null,
): { id: CategoryId; deliberate: boolean; pinned?: boolean } {
  if (overrides && merchant) {
    const hit = readMerchantCategoryOverride(overrides, merchant, type);
    // A rule pinned on a purchase does not get to file the refund of that
    // purchase. See `overrideFitsDirection`.
    if (hit && overrideFitsDirection(hit, type)) {
      return { id: hit, deliberate: true, pinned: true };
    }
  }
  // This function is exported and called from the store with a transaction
  // TITLE that never went through parseSms, so it cannot assume anything has
  // been folded. Normalising here is what makes one Arabic rule cover every
  // spelling of the same word, whoever the caller is.
  text = normalizeArabic(text);
  // Money coming IN is never dining/groceries/etc — a Talabat payout is
  // business revenue, not food spending. Refunds, reversals, chargebacks,
  // cashback and bank interest/profit are OFFSETS against an earlier expense,
  // not revenue, so they stay out of Business: calling a chargeback "business
  // income" is a claim about the user's tax position that nothing in the
  // message supports.
  if (type === 'income') {
    if (SALARY_RE.test(text)) {
      return { id: 'salary', deliberate: true };
    }
    if (
      // The Arabic half is the same offset vocabulary, post-fold: a refund
      // (استرداد/استرجاع/مسترد) or a reversal (عكس/ارجاع) arriving on an
      // Arabic-locale handset was filed as Business revenue.
      /refund|revers(?:al|ed)|charge-?\s?back|credited back|re-?credited|adjustment|waive[rd]|cashback|\binterest\b|\bprofit\b|\bcredited\s+(?:to|into)\s+your\s+(?:credit\s+|debit\s+)?card\b|استرداد|استرجاع|مسترد|ارجاع|عكس\s+(?:ال)?عمليه|حواله\s+عكسيه|كاش\s*باك|ارباح|عوائد/i.test(
        text,
      )
    ) {
      return { id: 'other', deliberate: true };
    }
    // Money arrived and we could not say from whom. `business` is a claim
    // about WHERE money came from, and a structurally-titled credit — the
    // parser's own words for "a credit with no payer in it" — is exactly the
    // case where there is no such claim to make. Filing those as revenue read
    // one real ledger as +AED 60,964 earned in a month, almost all of it
    // transfers between the user's own accounts and people paying them back.
    //
    // `deliberate: false` on purpose: this is the parser saying it does not
    // know, so the row stays visible in the accuracy report where the user can
    // correct it, instead of being hidden behind a confident wrong answer.
    //
    // "No payer" means no payer ANYWHERE in the message, not merely one the
    // merchant grammar failed to lift out. A Talabat payout arrives as
    // "credited ... B/O DELIVERY HERO TALABAT DB LLC Talabat Biweekly Payment":
    // the title is still the structural "Incoming transfer" because the payer
    // is not where a merchant is normally found, but the payer is plainly
    // there, and that is real business revenue. An originator marker or a
    // company suffix is enough to keep the claim.
    if (
      merchant &&
      STRUCTURAL_TITLES.has(merchant.trim()) &&
      !ORIGINATOR_RE.test(text) &&
      !PAID_INVOICE_RE.test(text)
    ) {
      return { id: 'other', deliberate: false };
    }
    // A named payer sending money into the user's account is not proof of
    // business revenue. Personal repayments and family transfers use exactly
    // this wording. Company/originator evidence above still permits Business;
    // otherwise keep the credit visible and ask rather than making a tax-like
    // claim from a person's name.
    if (
      !ORIGINATOR_RE.test(text) &&
      !BUSINESS_INCOME_EVIDENCE_RE.test(text) &&
      (/(?:\b(?:credited|transferred|sent)\b(?:[^.\n]|\.\d){0,100}?\b(?:to|into)\s+your\b(?:[^.\n]|\.\d){0,60}?\baccount\b(?:[^.\n]|\.\d){0,80}?|\breceived\b(?:[^.\n]|\.\d){0,100}?)\bfrom\s+[a-z]/i.test(
        text,
      ) ||
        // The labelled Arabic incoming-transfer header ("حوالة محلية واردة"
        // ... "من: <name>") is the same person-to-person wording.
        /حواله\s+(?:(?:محليه|داخليه|دوليه|سريعه|فوريه)\s+)?وارده|تحويل\s+وارد/.test(text))
    ) {
      return { id: 'other', deliberate: false };
    }
    // STC Bank's and barq's English for the same: "Inward transfer (SARIE) … From KHALED OMAR". It was added as revenue
    // until now, so it is still added, only no longer called that.
    if (!ORIGINATOR_RE.test(text) && !BUSINESS_INCOME_EVIDENCE_RE.test(text) &&
      /(?:^|\n)\s*(?:(?:inward|incoming|credit|internal\s+incoming)\s+transfer)\b/i.test(text)) {
      return { id: 'other', deliberate: true };
    }
    return { id: 'business', deliberate: true };
  }
  // Card-brand and processor labels do not describe the payee's business.
  // Keep the source descriptor otherwise: existing acquirers truncate names
  // before a meaningful suffix, and direct-debit/rent clauses carry event facts.
  // The bank's delivery/channel vocabulary is not the merchant's business.
  // In particular Internet Banking must never turn an account debit into Telecom.
  text = text.replace(/\b(?:(?:personal|business|corporate)\s+)?(?:internet|online|mobile|digital|telephone)\s+banking\b/gi, ' ');
  // ...and neither is the purchase CHANNEL. Al Rajhi heads every online card
  // purchase "شراء انترنت" (internet purchase); the Arabic telecom rule read
  // that label and filed a Netflix subscription as a phone bill.
  // ("شراء دولي بالإنترنت": bought abroad, over the internet.)
  text = text.replace(/(?:شراء|مشتريات|عمليه\s+شراء)\s+(?:(?:دولي|محلي|خارجي)ه?\s+)?(?:(?:عبر|من\s+خلال|علي)\s+)?(?:ال)?(?:انترنت|اونلاين)|\b(?:internet|online)\s+(?:purchase|transaction|txn|payment|shopping)\b|\bover\s+the\s+internet\b/gi, ' ');
  // A wallet is the rail, not the payee: "sent SAR 150.00 to Abdullah via stc
  // pay" read the wallet's "stc" as the phone company. A purchase whose PAYEE
  // is the wallet itself is still caught by the merchant guard below.
  text = text.replace(/\bstc\s*pay\b|\burpay\b|\b(?:apple|google|samsung)\s*pay\b|ابل\s*باي/gi, ' ');
  text = text.replace(/\betisalat(?=\s+(?:(?:credit|debit|covered)\s+)?card\s+(?:ending\b|no\.?\b|number\b|[Xx*\d]))/gi, ' ')
    .replace(/\bpaypal\s*\*\s*/gi, ' ');
  const merchantText = normalizeArabic(merchant ?? text);
  // Specific businesses beat a local pack's broad brand stem: Lulu Exchange
  // is not a supermarket, Danube Home is not Danube's grocery operation, and
  // an stc pay wallet movement is not evidence of a phone-service bill.
  if (/\b(?:al\s*ansari|al\s*fardan|lulu|uae|sharaf|index|orient|wall\s*street|al\s*rostamani|gcc|joyalukkas)\s*exchange\b|\bexchange\s*(?:centre|center|house)\b|\bmoney\s*exchange\b/i.test(merchantText)) {
    return { id: 'other', deliberate: true };
  }
  if (/\bstc\s*pay\b/i.test(merchantText)) return { id: 'other', deliberate: true };
  if (/\bdanube\s+home\b/i.test(merchantText)) return { id: 'shopping', deliberate: true };
  // The naming layer already refuses service-brand collisions with explicit
  // local trade activity. Category lookup must honor that same evidence too.
  if (LOCAL_TRADE_ACTIVITY_RE.test(merchantText)) {
    for (const [re, name] of SERVICE_NAMES) {
      if (AMBIGUOUS_SERVICES.has(name)) text = text.replace(re, ' ');
    }
  }
  if (merchant?.trim() === 'ATM withdrawal') {
    return { id: 'cash-withdrawal', deliberate: true };
  }
  // A processor-only descriptor is evidence that the bank understood the
  // payment rail but did not disclose the underlying shop. There is no honest
  // spending category to invent. Marking this as a deliberate `other` keeps it
  // out of the "needs categorising" queue while a processor plus a real payee
  // (for example "2C2P BOLT") still reaches the payee's category normally.
  if (merchant && /^(?:2c2p)$/i.test(merchant.trim())) {
    return { id: 'other', deliberate: true };
  }
  // ANY payment whose PAYEE is a BNPL provider — card charge, direct debit or
  // bank transfer — is an instalment of a purchase. The bank sent no alert for
  // the purchase itself, so this row is the only ledger record of that
  // spending: Shopping, as it was until a body-wide BNPL keyword briefly filed
  // it as Loan. It runs before the DD/loan-instalment keywords on purpose.
  // Read against the payee name only, and only when the name is the provider
  // and nothing else — "Tamara Restaurant" is a restaurant. Bank loans and
  // finance houses are not BNPL providers and keep Loan.
  if (merchant && BNPL_PAYEE_RE.test(merchant.trim())) {
    return { id: 'shopping', deliberate: true };
  }
  // Market-local vocabulary wins over the global baseline.
  const marketKeywords = marketId === null ? globalCategoryKeywords() :
    marketId === undefined ? getActiveMarket().keywords : keywordsForMarket(marketId);
  for (const [re, cat] of [...marketKeywords, ...CATEGORY_KEYWORDS]) {
    if (re.test(text) && overrideFitsDirection(cat, type)) {
      return { id: cat, deliberate: true };
    }
  }
  // Last, and only against the shop's own name. A structural title is the
  // parser's own words for "no payee here" — it is not a descriptor, and
  // reading truncation stumps out of one would be reading them out of our own
  // vocabulary.
  if (merchant && !STRUCTURAL_TITLES.has(merchant.trim())) {
    for (const [re, cat] of TRUNCATED_DESCRIPTOR_KEYWORDS) {
      if (re.test(merchant)) return { id: cat, deliberate: true };
    }
  }
  return { id: 'other', deliberate: false };
}

export function guessCategory(
  text: string,
  type: TransactionType,
  overrides?: Record<string, CategoryId>,
  merchant?: string,
): CategoryId {
  return categoryOf(text, type, overrides, merchant).id;
}

export interface MerchantClassification {
  merchant: string;
  categoryGuess: CategoryId;
  categoryDeliberate: boolean;
}

/**
 * Classify a statement/import description through the same merchant vocabulary
 * used by SMS without pretending the description is itself a bank alert.
 * Pass null for global vocabulary only; undefined retains the legacy active
 * market default, while an explicit market adds that country refinement.
 *
 * Statement rows already carry authoritative direction and amount. This seam
 * intentionally does not run `parseSms`, which could reinterpret a balance or
 * reference inside the narration as a second transaction. Unknown income is
 * also left for review: a transfer from a person is not automatically business
 * revenue merely because it arrived as a credit.
 */
export function classifyMerchantDescription(
  description: string,
  type: TransactionType,
  marketId?: 'AE' | 'SA' | null,
): MerchantClassification {
  const normalized = stripInvisible(description)
    .normalize('NFKC')
    .replace(/\s+/g, ' ')
    .trim();
  const merchant = normalizeServiceName(normalized) ?? normalized;

  if (type === 'income') {
    if (SALARY_RE.test(normalized)) {
      return { merchant, categoryGuess: 'salary', categoryDeliberate: true };
    }
    if (/\brefund\b|revers(?:al|ed)|charge-?\s?back|credited back|re-?credited|\bcashback\b|\binterest\b|\bprofit\b/i.test(normalized)) {
      return { merchant, categoryGuess: 'other', categoryDeliberate: true };
    }
    if (/\bmerchant\s+(?:payout|settlement)\b|\bsales?\s+proceeds\b|\bbusiness\s+income\b|\binvoice\s+(?:paid|payment)\b/i.test(normalized)) {
      return { merchant, categoryGuess: 'business', categoryDeliberate: true };
    }
    return { merchant, categoryGuess: 'other', categoryDeliberate: false };
  }

  // Statement narrations do not pass through the SMS title builder. Recognise
  // only a withdrawal phrase at the start of the bank's description, and
  // keep explicit fee/commission rows out so they can follow the fee rules.
  // The word boundary prevents ordinary names such as ATMOSPHERE from
  // becoming cash withdrawals.
  if (
    /^(?:atm\s+(?:cash\s+)?(?:withdrawal|wdl)\b|cash\s+(?:withdrawal|wdl)\b|سحب\s+نقدي\b)/iu.test(normalized) &&
    !/\b(?:fee|charge|commission)\b|رسوم|عمولة/iu.test(normalized)
  ) {
    return {
      merchant: 'ATM withdrawal',
      categoryGuess: 'cash-withdrawal',
      categoryDeliberate: true,
    };
  }

  const category = categoryOf(normalized, type, undefined, merchant, marketId);
  return {
    merchant,
    categoryGuess: category.id,
    categoryDeliberate: category.deliberate,
  };
}

/**
 * Canonical names for online services whose card descriptors vary
 * ("OPENAI *CHATGPT", "PAYPAL *REALDEBRID", "APPLE.COM/BILL"...). One clean
 * name per service also makes subscription detection group them correctly.
 */
const SERVICE_NAMES: [RegExp, string][] = [
  // A number that belongs to the name; longer ones behind a shop are its branch.
  [/^rema\s?1000\b/i, 'Rema 1000'],
  // Strong UAE merchant identities must win before generic descriptor cleanup.
  // "EMIRATES PETROLEUM COM" is a fuel descriptor, never Emirates airline.
  [/\bemirates\s+petroleum(?:\s+(?:com|company|products?))?\b|\beppco\b|\benoc\b/i, 'ENOC'],
  [/\betisalat\b|(?:^|\s)e\s*(?:&|and)\s*(?:uae)?(?:\s|$)/i, 'Etisalat'],
  [/openai|chat\s*gpt/i, 'ChatGPT'],
  [/anthropic|claude/i, 'Claude'],
  [/real-?debrid/i, 'Real-Debrid'],
  [/all-?debrid/i, 'AllDebrid'],
  [/\bnetflix\b/i, 'Netflix'],
  [/\bspotify\b/i, 'Spotify'],
  [/you\s*tube|yt\s*premium/i, 'YouTube Premium'],
  [/google\s*one|google\s*storage/i, 'Google One'],
  // Mashreq sends this one as "DOMAINS G.CO" and Google's own descriptor is
  // "GOOGLE *DOMAINS". Without a canonical name the two arrived as "Domains
  // G.co" and "Domains" — two different merchants, neither of which is a name
  // anyone would recognise, and a yearly renewal that could never group into
  // one subscription.
  [/google\s*\*?\s*domains|domains?\s+g\.co/i, 'Google Domains'],
  [/apple\.com|apple\s*services|itunes/i, 'Apple'],
  [/icloud/i, 'iCloud'],
  [/amazon\s*prime|prime\s*video/i, 'Amazon Prime'],
  // AFTER Amazon Prime, so the subscription keeps its own name. "AMZ*" is
  // Amazon Pay acting as the acquirer for someone else's checkout
  // ("AMZ*Centraldereservasc") — the money still went to Amazon, and the
  // gibberish sub-merchant reference is not a name anyone can recognise.
  [/\bamz\s*\*|\bamzn\b|(?<!caf[eé]\s)\bamazon\b/i, 'Amazon'],
  // Not the Disney Store: a shop is not the streaming subscription.
  [/\bdisney(?!\s+(?:store|shop|land|world|resort|park))(?:\s*\+|\s*plus\b)?|\bdisneyplus\b/i, 'Disney+'],
  [/\banghami\b/i, 'Anghami'],
  [/\bshahid\b/i, 'Shahid'],
  [/\bosn\b/i, 'OSN+'],
  [/\bstarz(?:\s*play)?\b/i, 'StarzPlay'],
  [/\bdeezer\b/i, 'Deezer'],
  [/\baudible\b/i, 'Audible'],
  [/\bdropbox\b/i, 'Dropbox'],
  [/\blinkedin\b/i, 'LinkedIn'],
  [/\badobe\b/i, 'Adobe'],
  // Word-bounded: "CANVAS TRADING" or "CANVAS HOME" must not become Canva.
  [/\bcanva\b/i, 'Canva'],
  [/\bviator\b/i, 'Viator'],
  [/\bwolt\b/i, 'Wolt'],
  [/zoho(?:-books|\s+books)/i, 'Zoho Books'],
  [/template ?monster/i, 'TemplateMonster'],
  [/tradeling/i, 'Tradeling'],
  [/microsoft\s*365|office\s*365/i, 'Microsoft 365'],
  [/steam\s*(?:purchase|games)|steampowered/i, 'Steam'],
  [/capital\.com/i, 'Capital.com'],
  [/name\.com/i, 'Name.com'],
  [/coursra\*|coursera/i, 'Coursera'],
  [/\bkeeta\b/i, 'Keeta'],
  [/grubtech/i, 'Grubtech'],
  [/getresponse/i, 'GetResponse'],
  [/domain\.com/i, 'Domain.com'],
  [/www\.grab\b|grab\.com/i, 'Grab'],
  [/instashop/i, 'InstaShop'],
  [/ajmansewerage/i, 'Ajman Sewerage'],
  [/liv\.?\s*prime/i, 'Liv Prime'],
  [/\bcafu\b|cafuae|www cafu/i, 'CAFU'],
  [/crypto\.com/i, 'Crypto.com'],
  [/\bbinance\b/i, 'Binance'],
  [/\bfiverr\b/i, 'Fiverr'],
  [/\bdiscord\b/i, 'Discord'],
  [/\bnotion\b/i, 'Notion'],
  [/\bmidjourney\b/i, 'Midjourney'],
  [/\bperplexity\b/i, 'Perplexity'],
  [/\bfigma\b/i, 'Figma'],
  [/\bduolingo\b/i, 'Duolingo'],
  [/\bsnapchat\b/i, 'Snapchat+'],
  [/google\s*\*?\s*gemini|\bgemini\s+(?:advanced|pro|ultra)\b/i, 'Google Gemini'],
  [/x\s+corp\.?\s+paid\s+features|twitter\s+blue/i, 'X Premium'],
  [/\bgithub\b/i, 'GitHub'],
  [/\btelegram\b/i, 'Telegram Premium'],
  [/xbox\s*game\s*pass/i, 'Xbox Game Pass'],
  [/\b(?:microsoft|msft)\s*\*?\s*xbox\b/i, 'Xbox'],
  // UAE names seen under three spellings each across HSBC, Liv and ENBD
  // descriptors. Canonicalising them is what lets one merchant override — and
  // subscription detection — cover all of them at once.
  [/urban\s?clap|urban company/i, 'UrbanClap'],
  [/justlife/i, 'Justlife'],
  [/cleantizer|clentizer/i, 'Cleantizer'],
  [/hellochef/i, 'HelloChef'],
  [/dubai integrated eco/i, 'Dubai Integrated Economic Zones'],
  [/friends\s?avenue|friendsavenue/i, 'Friends Avenue'],
  [/manazil al sham/i, 'Manazil Al Sham'],
  [/valtrans/i, 'Valtrans'],
  [/mark and save/i, 'Mark & Save'],
  [/hyper\s?ramez/i, 'Hyper Ramez'],
  [/almed retail/i, 'Almed Retail'],
  [/arabian unigaz|\bunigaz\b/i, 'Arabian Unigaz'],
  [/little neighborhood/i, 'Little Neighborhood'],
  [/\bshein\b/i, 'Shein'],
  // ORDER IS THE WHOLE SAFETY ARGUMENT FOR THE THREE ALSHAYA LINES BELOW.
  //
  // Alshaya is the FRANCHISE OPERATOR, not the shop: it runs Foot Locker,
  // Typo and Dr. Vranjes in the UAE, and its name is appended to their
  // descriptors as an operator suffix ("DR.VRANJES-D085-ALSHAY", where -D085-
  // is the acquirer's terminal id). So the brand rules have to be read FIRST,
  // or every one of those shops collapses into a single merchant called
  // Alshaya and no per-merchant total, override or subscription can tell them
  // apart again.
  //
  // The operator rule that follows them is anchored to the START of the
  // descriptor for the same reason: it may only claim a descriptor where
  // Alshaya is the named party ("M.H. ALSHAYA-AMERICA"), never one where it is
  // a suffix on somebody else's name.
  [/vranjes/i, 'Dr. Vranjes'],
  // `\b` is load-bearing: without it "BAREFOOT LOCKSMITH" contains "foot lock".
  [/\bfoot\s?lock(?:er)?/i, 'Foot Locker'],
  [/^m\.?\s?h\.?\s*al\s?shaya\b/i, 'M.H. Alshaya'],
  [/tgi\s*fridays?|\btgif\b/i, 'TGI Fridays'],
  [/caribou/i, 'Caribou Coffee'],
  [/caffe\s*nero/i, 'Caffe Nero'],
  [/new yorker/i, 'New Yorker'],
  [/lefties/i, 'Lefties'],
  [/mumuso/i, 'Mumuso'],
  [/laura beauty/i, 'Laura Beauty Salon'],
  [/ginnys plus/i, 'Ginnys Plus Trading'],
  [/al faan al raqi/i, 'Al Faan Al Raqi'],
  [/global village/i, 'Global Village'],
  [/\blime\s*\*|\blime\s*(?:ride|auth|temp)\b/i, 'Lime'],
  [/splitwise/i, 'Splitwise'],
  [/camscanner/i, 'CamScanner'],
  [/pixocial/i, 'Pixocial'],
  [/honeylove/i, 'HoneyLove'],
  [/playstation\s*plus|psn\s*plus/i, 'PlayStation Plus'],
  // The acquirer truncates to a fixed width and abbreviates, so one shop
  // arrives under several spellings. Canonicalising is what lets a merchant
  // override, a category and a subscription cover all of them at once.
  [/texas\s*r(?:oad)?house/i, 'Texas Roadhouse'],
  // "PHY" is the pharmacy, abbreviated: without the canonical name the row
  // read "City Life Phy Br5" and no health rule could see a pharmacy in it.
  [/city\s*life\s*ph(?:y|cy|arm)/i, 'City Life Pharmacy'],
  // "Simplex_Elastum, s@simplex.com" — the processor names itself twice, once
  // before the underscore and once in the support address.
  // Not `\b`: the underscore in "Simplex_Elastum" IS a word character, so a
  // word boundary never happens there and the rule could not fire on the one
  // descriptor it exists for.
  [/(?:^|[^A-Za-z])simplex(?![A-Za-z])/i, 'Simplex'],

  // ── Electricity and water billers ──
  //
  // A biller that arrives under several descriptors can never be recognised as
  // recurring: the FIXED tab needs two charges from the SAME merchant, and one
  // real ledger carried Sharjah's electricity authority as "Shj Elec Water
  // Auth", "Sharjah Elect And Water" AND "Sharjah Electricity & Water" — three
  // merchants of one charge each, so the utility never appeared at all.
  [/\bsewa\b|sewapayment|sewa\.gov|shj\s*elec|sharjah\s*elec(?:t|tricity)?(?:\s*(?:and|&)\s*water)?|sharjah\s*electricity\s*(?:and|&)\s*water/i, 'SEWA'],
  [/\bfewa\b|federal\s*electricity(?:\s*(?:and|&)\s*water)?|federal\s*elec/i, 'FEWA'],
  [/\bdewa\b|dubai\s*electricity(?:\s*(?:and|&)\s*water)?/i, 'DEWA'],
  [/\baadc\b|\baddc\b|al\s*ain\s*distribution|abu\s*dhabi\s*distribution/i, 'ADDC'],
  [/\betihad\s*water|\bewe\b/i, 'Etihad Water & Electricity'],
  [/\bempower\b|emirates\s*central\s*cooling/i, 'Empower'],
  [/\btabreed\b/i, 'Tabreed'],
  // What Google sells itself. Last, so that somebody else's app keeps its own name: "GOOGLE *Duolingo".
  [/google\s*\*?\s*cloud\b/i, 'Google Cloud'],
  [/google\s*\*?\s*(?:workspace|g\s?suite)/i, 'Google Workspace'],
  [/google\s*\*?\s*ads?(?![a-z])/i, 'Google Ads'],
  [/google\s*\*?\s*tv\b/i, 'Google TV'],
  [/google\s*\*?\s*fi\b/i, 'Google Fi'],
  [/google\s*\*?\s*play\b/i, 'Google Play'],
  [/^msft\b(?!.*xbox)/i, 'Microsoft'],
];

/**
 * Structurally-recognized titles: the row IS understood even though its
 * category may be the neutral one — these never need format reporting.
 */
export const STRUCTURAL_TITLES = new Set([
  'ATM withdrawal',
  'Bank fee',
  'Annual card fee',
  'Annual bank fee',
  'Account maintenance fee',
  'Service charge',
  'Overlimit fee',
  'Insufficient balance fee',
  'Late payment fee',
  'Overdraft fee',
  'VAT fee',
  'Cash deposit',
  'Cheque',
  'Parking',
  'Outgoing transfer',
  'Incoming transfer',
  'Refund',
  'Credit reversal',
  'Invoice payment',
  'Inward remittance',
  'Bank transfer',
  'Own account transfer',
  'Card payment',
  'Account debit',
  'Telegraphic transfer',
  'Outward remittance',
  'Mobile recharge',
  'Payment',
]);

/**
 * A stored neutral-category title that is an intentional parser conclusion,
 * not a merchant waiting for the user to classify it.
 *
 * `categoryDeliberate` exists only while an alert is being planned; the
 * compact ledger row intentionally does not persist parser confidence. These
 * bounded dynamic shapes preserve that distinction after hydration without
 * making every `other` merchant look understood. A named person-to-person
 * transfer is still real spending, so it must not be marked `isTransfer` and
 * excluded from totals merely to keep it out of the merchant-category chore.
 */
export function isDeliberateOtherTitle(title: string): boolean {
  const normalized = title.trim();
  return (
    STRUCTURAL_TITLES.has(normalized) ||
    /^Transfer to [\p{L}\p{M}][\p{L}\p{M} .'-]{0,80}$/u.test(normalized) ||
    /^Payment to [•Xx*·]{1,8}\d{2,4}$/u.test(normalized) ||
    /^2c2p$/i.test(normalized)
  );
}

/**
 * The BUSINESS ACTIVITY a UAE trade name states about itself.
 *
 * A dozen of the canonical names above are ordinary words, and a Sharjah or
 * Deira trade name built on one of them is not the global service:
 * SHAHID AUTO SPARE PARTS TR is a car-parts shop, not the MBC streaming
 * service; STARZ MENS SALOON is a barber; ADOBE INTERIOR DECOR LLC fits out
 * offices; NETFLIX CAR RENTAL rents cars. "Shahid" is the sharp one — it is a
 * common Arabic word and given name, so those trade names are ordinary here.
 *
 * The damage is worse than a wrong label, because SERVICE_NAMES exists so rows
 * GROUP: a monthly visit to the local shop merged into the user's real
 * streaming subscription, inflating it and corrupting subscription detection,
 * per-merchant totals and any override keyed on that name.
 *
 * Deliberately ACTIVITY words and not legal forms. "LLC", "FZE" and "TR" would
 * catch these same descriptors, and would also catch a real global brand that
 * files under a UAE entity — the guard has to be something no streaming
 * service's descriptor says about itself. A cafeteria, a saloon, a nursery or
 * a car rental is exactly that.
 */
const LOCAL_TRADE_ACTIVITY_RE =
  /\b(?:trad(?:ing|ers?)|caf[eé]|cafeteria|cafteria|restaurant|salo{1,2}n|nursery|kindergarten|garage|spare\s*parts|auto\s+(?:spare|parts|repair)|car\s+rental|rent\s+a\s+car|contracting|construction|real\s*estate|foodstuff|grocer(?:y|ies)|supermarket|hypermarket|laundry|tailoring|advertis(?:ing|ement)|marketing|electronics|interior|decor|technical\s+services|building\s+materials|used\s+furniture|mobile\s+phones?|cargo|tourism|perfumes?|textiles?|stationery|bakery|sweets|catering|pharmacy|clinic)\b/i;
/**
 * Canonical names that are ALSO ordinary words, and so may not claim a
 * descriptor that names a local business activity. Everything absent from this
 * set keeps matching exactly as before.
 */
const AMBIGUOUS_SERVICES = new Set([
  'Shahid', 'StarzPlay', 'Adobe', 'Amazon', 'Netflix', 'Disney+', 'Anghami',
  'Audible', 'Fiverr', 'LinkedIn', 'GitHub', 'Telegram Premium', 'Deezer',
  'Discord', 'Dropbox', 'Binance',
]);

/** Clean descriptor noise and map to a canonical service name when known. */
export function normalizeServiceName(merchant: string): string | null {
  const stripped = merchant
    .replace(/^(?:tap|alp|web|eig|sq|wl)\s*\*\s*/i, '') // processor prefixes: "TAP*Keeta"
    .replace(/^(?:paypal|google|gpay|apl|amzn|pos|ziina|mamo)\s*\*?\s*/i, '');
  for (const [re, name] of SERVICE_NAMES) {
    if (!(re.test(stripped) || re.test(merchant))) continue;
    // `continue`, not `return null`: a later rule may still recognise this
    // descriptor, and refusing one claim is not the same as refusing them all.
    if (AMBIGUOUS_SERVICES.has(name) && LOCAL_TRADE_ACTIVITY_RE.test(merchant)) continue;
    return name;
  }
  return null;
}

const ACRONYMS = new Set([
  'RTA', 'KFC', 'FAB', 'DEWA', 'SEWA', 'FEWA', 'ADCB', 'ENBD', 'ENOC', 'ADNOC',
  'VOX', 'PSN', 'NMC', 'DXB', 'AUH', 'HSBC', 'CBD', 'RAK', 'DIB', 'ATM', 'NOL', 'OSN',
]);

/** The title the grammar gives a shop's printed name: a known service by its own name, any other in plain capitals. */
export const displayMerchant = (name: string): string => normalizeServiceName(name) ?? titleCase(cleanDescriptor(name));

function titleCase(s: string): string {
  // Arabic has no letter case, so the split/lowercase/re-capitalise round trip
  // is pure risk here: it would collapse whitespace inside a merchant name and
  // mangle a mixed-script one for no gain at all.
  if (ARABIC_RE.test(s)) return s.trim();
  return s
    .split(/\s+/)
    .map((w) => {
      if (ACRONYMS.has(w.toUpperCase())) return w.toUpperCase();
      // A DIGIT BETWEEN LETTERS is a brand's own spelling, not a word to
      // re-case: "G2G", "H2O" and "A2Z" are all real shop names in this
      // corpus's shape, and the round trip turned them into "G2g", "H2o" and
      // "A2z". Letters on BOTH sides is the whole test — "SHOP24" and "7-11"
      // do not qualify, so an ordinary name with a branch number on the end
      // still title-cases as before.
      if (/^[A-Z]+\d+[A-Z]+$/.test(w)) return w;
      const lower = w.toLowerCase();
      return lower ? lower[0].toUpperCase() + lower.slice(1) : lower;
    })
    .join(' ');
}

/**
 * The transaction amount, or null.
 *
 * There is NO balance fallback, and there must never be one again. The
 * cardPayment, cardStatement and billDue branches used to ask for one, so when
 * a body stated no transaction amount at all the first figure was returned
 * even though BALANCE_PREFIX_RE had already identified it as a balance or an
 * available limit:
 *
 *   "Thank you for your payment towards your RAKBANK Credit Card ending 4711.
 *    Your available limit is now AED 50,000.00"
 *
 * came back as a AED 50,000 card payment whose snapshotFils was the SAME
 * number — the code asserting that one figure is both the balance and the
 * amount. Downstream, auto-import turns a statement into a CardDue with
 * totalDue = the limit and minDue = 5% of it: thousands of dirhams of debt
 * that does not exist. A message that does not state its amount is a message
 * we cannot import, and null says so.
 */
/** The start of a field-list LINE labelling the TOTAL charged (post-fold). */
const TOTAL_LINE_LABEL_RE = /^[ \t]*(?:total\b|اجمالي|المبلغ[ \t]+المستحق)[^\n\d]{0,40}$/i;
/** The start of a field-list LINE that is only "Total:", as SNB prints beside a foreign amount (post-fold). */
const BARE_TOTAL_LINE_RE = /^[ \t]*(?:total(?:[ \t]+amount)?|(?:ال)?اجمالي(?:[ \t]+المبلغ)?)[ \t]*:?[ \t]*(?:[A-Z]{3}[ \t]*)?$/i;
/** The start of a field-list LINE labelling a fee or VAT figure (post-fold). */
const FEE_LINE_LABEL_RE =
  /^[ \t]*(?:fees?|vat|charges?|commission|(?:ال)?رسوم|ضريبه)(?:[ \t&]+[^\n:\d]{0,24})?[ \t]*:?[ \t]*(?:[A-Z]{3}[ \t]*)?$/i;
function extractAmountFils(raw: string): number | null {
  // Gather candidates from both currency positions, in message order.
  const candidates: { index: number; end: number; value: number }[] = [];
  AED_AMOUNT_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = AED_AMOUNT_RE.exec(raw))) {
    const at = match.index + match[0].length - match[1].length;
    if (isMaskedFigure(raw, at) || opensADay(match[1], raw.slice(match.index + match[0].length, match.index + match[0].length + 12))) continue;
    candidates.push({ index: match.index, end: match.index + match[0].length, value: Math.round(Number(match[1].replace(/,/g, '')) * 100) });
  }
  AED_SUFFIX_RE.lastIndex = 0;
  while ((match = AED_SUFFIX_RE.exec(raw))) {
    // Skip digits glued to identifiers ("a/c XX9012 AED...", "041-339***-001
    // AED..." must not read the account fragment as an amount).
    const before = match.index > 0 ? raw[match.index - 1] : ' ';
    if (/[A-Za-z0-9*•·.\-/]/.test(before) || isCardNumberBeforeAmount(raw, match[1], match.index, match.index + match[0].length)) continue;
    const identityPrefix = raw.slice(Math.max(0, match.index - 40), match.index);
    if (
      /(?:\bcard\s*(?:no\.?|number|ending(?:\s+with)?|#)\s*|\b(?:account|acct|a\/c)\s*(?:no\.?|number|ending(?:\s+with)?|#)?\s*)$/i.test(
        identityPrefix,
      )
    ) continue;
    // Skip if this is the number part of a prefix match ("AED 100" also ends before "AED"? no —
    // but "AED 100.00 AED"-style doubles resolve identically, so duplicates are harmless).
    candidates.push({ index: match.index, end: match.index + match[0].length, value: Math.round(Number(match[1].replace(/,/g, '')) * 100) });
  }
  candidates.sort((a, b) => a.index - b.index);

  // A Saudi field list whose movement is FOREIGN states its fee as the first
  // local figure: "Amount: 23 USD / VAT: 0.00 SAR / Fees: 1.73 SAR / Total due
  // amount: 88.1 SAR" (STC Bank) imported a 1.73 SAR row. A figure on a line
  // LABELLED as a fee or VAT yields only to a later figure on a line labelled
  // as the TOTAL. Any other later figure — "Fee: 2.30 SAR for your transfer
  // of SAR 10,000" — is what the fee was charged ON, and the fee alert keeps
  // its fee. Saudi pack only: no UAE layout was observed.
  const lineBefore = (index: number): string => raw.slice(raw.lastIndexOf('\n', index - 1) + 1, index);
  const feeLine = (index: number): boolean => FEE_LINE_LABEL_RE.test(lineBefore(index));
  const totalLine = (index: number): boolean => TOTAL_LINE_LABEL_RE.test(lineBefore(index));
  const yieldsFeeLine = getActiveMarket().id === 'SA';
  for (const [i, c] of candidates.entries()) {
    if (!Number.isFinite(c.value) || c.value <= 0) continue;
    // 56, not 24: the window has to hold a balance noun plus the card
    // reference that can sit between it and the figure.
    const prefix = raw.slice(Math.max(0, c.index - 56), c.index);
    if (BALANCE_PREFIX_RE.test(prefix)) continue;
    if (BALANCE_SUFFIX_RE.test(raw.slice(c.end, c.end + 72))) continue;
    if (yieldsFeeLine && feeLine(c.index) && candidates.slice(i + 1).some((later) =>
      Number.isFinite(later.value) && later.value > 0 && later.index > c.index &&
      totalLine(later.index) &&
      !BALANCE_PREFIX_RE.test(raw.slice(Math.max(0, later.index - 56), later.index)))) continue;
    // "شراء … بـ BHD 6.400 / سعر الصرف: 9.95 / رسوم دولية: SAR 1.20": the purchase stands above its fee in
    // foreign money, and the fee is not what was bought. An alert whose heading is the fee itself keeps it.
    if (feeLine(c.index) && !FEE_LINE_LABEL_RE.test(raw.slice(0, raw.search(/\n|$/))) &&
      extractForeignAmount(raw.slice(0, raw.lastIndexOf('\n', c.index - 1) + 1)) !== null) continue;
    // THE TWO SKIPS ARE NOT THE SAME SKIP, and treating them alike was a
    // silent 50,000x error. A balance is genuinely not the amount, so the loop
    // moves past it and keeps looking. An OVER-CAP figure is different: it is
    // the transaction's own amount, stated in a sentence this parser has
    // decided it cannot trust. Carrying on then lands on the next figure in
    // the message — and a UAE remittance or property alert above the cap
    // almost always carries a "Fee AED 25.00 applied" footer, so
    //
    //   "AED 1,234,567.89 has been transferred from your account 1234 to ABC
    //    PROPERTIES. Fee AED 25.00 applied."
    //
    // imported as a AED 25.00 row. The cap's whole argument is that a figure
    // this size is not spending; it says nothing that makes the FEE the
    // transaction. Refuse the message instead — an unimported alert is
    // visible, a AED 25 row standing in for AED 1.2M is not.
    if (c.value > MAX_PLAUSIBLE_AMOUNT_FILS) return null;
    if (!yieldsFeeLine) return c.value;
    // "Amount:16.25USD(60.96 SAR) / Fee &VAT: 1.40 SAR / Total due amount:62.36 SAR": what left the account is the total,
    // when it is exactly the movement and the fees printed between them. A card statement prints no fee line.
    const later = candidates.slice(i + 1).filter((other) => Number.isFinite(other.value) && other.value > 0 && other.index > c.index);
    const total = later.find((other) => totalLine(other.index));
    const fees = total ? later.filter((other) => other.index < total.index && feeLine(other.index)).map((other) => other.value) : [];
    return total && fees.length > 0 && c.value + fees.reduce((sum, fee) => sum + fee, 0) === total.value ? total.value : c.value;
  }
  // "Amount: 24.99 USD / Total: 95.62 SAR": "total" usually heads a balance, but beside a foreign amount, on a line of its own
  // and as the only local figure, it is what the bank took for the purchase. The rate table must not guess it.
  if (yieldsFeeLine && extractForeignAmount(raw) !== null) {
    const totals = new Set(candidates.filter((c) => Number.isFinite(c.value) && c.value > 0 && c.value <= MAX_PLAUSIBLE_AMOUNT_FILS && BARE_TOTAL_LINE_RE.test(lineBefore(c.index))).map((c) => c.value));
    if (totals.size === 1) return [...totals][0];
  }
  return null;
}

/** "Fee charged / Fee: 1.15 SAR / for your transfer of SAR 5,000 to NAME": the fee was taken, not the transfer it was for. */
const FEE_FOR_WHAT_RE = /^(\s*fees?\s+(?:charged|deducted)\b[\s\S]{0,80}?)\bfor\s+(?:your|the|a)\s+(?:\w+\s+)?(?:transfer|payment|purchase|transaction|withdrawal)\b[\s\S]*$/i;
/** Shared money reading for transactions and purchase-shaped refunds. */
function transactionMoney(raw: string) {
  // Read as two halves rather than through amountWithFx, so the row can record
  // WHICH half produced the figure. `bankLocalFils !== null` beside a foreign
  // amount means the bank quoted the local value itself and the implied rate is
  // real; null means this file's cross-rate table guessed it. See ForeignAmount.
  const bankLocalFils = extractAmountFils(raw);
  const foreignCandidate = extractForeignAmount(raw.replace(FEE_FOR_WHAT_RE, '$1'));
  /**
   * A FOREIGN FIGURE THE LOCAL ONE CONTRADICTS IS NOT A CONVERSION.
   *
   * When the body states both halves, the implied rate between them is
   * recorded as `fxSource: 'bank'` — the marker that tells fx.ts this rate is
   * REAL and must not be corrected. That is the right reading of a genuine
   * dual-currency alert, and the wrong reading of a merchant whose name
   * happens to open with an ISO code and a number:
   *
   *   "AED 250.00 spent at CAD 3 TRADING LLC with Credit Card 1234"
   *     -> a CAD 3.00 purchase at 83.33 AED/CAD, stamped as the bank's own rate.
   *
   * The total on that row is right; only the annotation is invented. So the
   * annotation is dropped when the two halves cannot be the same money at any
   * plausible rate. The band is deliberately wide — a factor of eight either
   * side of this file's stale cross-rate table — because the table is a
   * fallback and a real bank rate may drift a long way from it. The collisions
   * this catches are off by 30x and 200x.
   */
  const fxImplausible =
    !!foreignCandidate &&
    bankLocalFils !== null &&
    (() => {
      const implied = bankLocalFils / foreignHundredths(foreignCandidate);
      const table = foreignCandidate.rate;
      if (!(implied > 0) || !(table > 0)) return true;
      const ratio = implied / table;
      return ratio > 8 || ratio < 1 / 8;
    })();
  const foreignAmount = fxImplausible ? null : foreignCandidate;
  const amountFils = bankLocalFils ?? foreignAmount?.localFils ?? null;
  if (!amountFils) return null;
  return {
    amountFils,
    ...(foreignAmount
      ? {
          ...originalMoneyFields({
            currency: foreignAmount.currency,
            minorUnits: foreignAmount.amountMinor,
            exponent: foreignAmount.exponent,
          }),
          fxRate:
            bankLocalFils !== null
              ? amountFils / foreignHundredths(foreignAmount)
              : foreignAmount.rate,
          fxSource: bankLocalFils !== null ? ('bank' as const)
            : foreignAmount.source === 'reference' ? ('reference' as const) : ('fallback' as const),
          ...(bankLocalFils === null && foreignAmount.source === 'reference' && foreignAmount.rateDate
            ? { fxRateDate: foreignAmount.rateDate } : {}),
        }
      : {}),
  };
}

function amountWithFx(raw: string): number | null {
  return extractAmountFils(raw) ?? extractForeignAmountFils(raw);
}

interface TtPaymentAmount {
  amountFils: number;
  type: 'income' | 'expense';
  originalAmountMinor?: number;
  originalCurrency?: string;
  originalMinorUnits?: number;
  originalExponent?: 2;
  fxRate?: number;
  fxSource?: 'fallback';
}

/**
 * HSBC TT alerts put an account fragment immediately before the amount. The
 * generic suffix matcher can read that fragment as money, so this branch must
 * remain prefix-only; unlike the old hand parser, it still preserves foreign
 * currency and conversion provenance.
 */
const extractTtPaymentAmount = (raw: string): TtPaymentAmount | null => {
  const ttIndex = raw.search(/\btt\s+payment\b/i);
  if (ttIndex < 0) return null;
  // Only the transfer clause may supply its money. A fee before "TT Payment"
  // and an available-balance figure after it are separate financial facts.
  const clause = raw.slice(ttIndex, ttIndex + 180).split(/\r?\n/)[0];
  const candidates = clause.matchAll(
    /\b(AED|DHS|SAR|USD|EUR|GBP)\s*([\d,]+(?:\.\d{1,2})?)\s*([+-])?/gi,
  );
  for (const match of candidates) {
    const at = match.index as number;
    if (BALANCE_PREFIX_RE.test(clause.slice(Math.max(0, at - 56), at))) continue;
    const code = match[1].toUpperCase() === 'DHS' ? 'AED' : match[1].toUpperCase();
    const major = Number(match[2].replace(/,/g, ''));
    if (!Number.isFinite(major) || major <= 0) continue;
    const originalAmountMinor = Math.round(major * 100);
    const localCode = getActiveMarket().currency.code;
    if (code === localCode) {
      if (originalAmountMinor > MAX_PLAUSIBLE_AMOUNT_FILS) return null;
      return { amountFils: originalAmountMinor, type: match[3] === '+' ? 'income' : 'expense' };
    }
    if (!(code in UNITS_PER_USD)) continue;
    const rate = fxMinorPerUnit(code) / 100;
    const amountFils = Math.round(major * rate * 100);
    if (!Number.isFinite(amountFils) || amountFils <= 0 ||
      amountFils > MAX_PLAUSIBLE_AMOUNT_FILS) return null;
    return {
      amountFils,
      type: match[3] === '+' ? 'income' : 'expense',
      originalAmountMinor,
      originalCurrency: code,
      // USD/EUR/GBP only: all two-decimal, so both spellings are the same figure.
      originalMinorUnits: originalAmountMinor,
      originalExponent: 2,
      fxRate: rate,
      fxSource: 'fallback',
    };
  }
  return null;
};

/**
 * WHAT A CREDIT-CARD STATEMENT SAYS IS OWED — or nothing at all.
 *
 * A statement states two figures and they are not interchangeable: the TOTAL
 * is the debt, the MINIMUM is the smallest payment that avoids a penalty. When
 * TOTAL_DUE_RE could not read the total, both statement branches fell back to
 * first-amount extraction — which returns whichever figure the bank printed
 * FIRST, and half of them print the minimum first. A AED 8,500 statement then
 * arrived as AED 425, the user reads the Bills tab, and believes that is the
 * whole debt. Same collapse when the total is MASKED ("Total amount due AED
 * ····8500.00") and the minimum beside it is not.
 *
 * A minimum-only summary is a real corpus shape, but the CardDue model has
 * no unknown-total state. Refuse it until a total is stated; promoting a
 * minimum, last payment or headroom into total debt can falsely settle a card.
 */
function statementTotalFils(raw: string): number | null {
  const totalMatch = raw.match(TOTAL_DUE_RE);
  if (totalMatch) return Math.round(Number(totalMatch[1].replace(/,/g, '')) * 100);
  const paired = raw.match(TOTAL_OF_MINIMUM_DUE_RE);
  if (paired) {
    // The pair states debt but does not itself name its owner. First-card
    // extraction cannot decide between different instruments in the body.
    if (!statementHasSingleCardOwner(raw)) return null;
    return Math.round(Number(paired[1].replace(/,/g, '')) * 100);
  }
  const legacyTotal = raw.match(CARD_PAYMENT_DUE_TOTAL_RE) ?? raw.match(AR_TOTAL_DUE_RE);
  if (legacyTotal) return Math.round(Number(legacyTotal[1].replace(/,/g, '')) * 100);
  const generated = raw.match(GENERATED_CARD_TOTAL_RE);
  if (!generated) return null;
  // The amount belongs to the card named in this generated-statement clause.
  // An earlier/later card cannot receive it through first-card extraction.
  const ownCard = extractCard(generated[0]);
  if (!ownCard || !statementHasSingleCardOwner(raw, ownCard.last4)) return null;
  return Math.round(Number(generated[1].replace(/,/g, '')) * 100);
}

/** Ownership guard for the two new statement-total grammars only. A cardless
 * summary remains cardless; an account tail or competing card never supplies
 * its identity. Legacy total-due labels retain their established behavior.
 */
function statementHasSingleCardOwner(raw: string, expectedTail?: string): boolean {
  if (ACCOUNT_RE.test(raw) || MASKED_ACCOUNT_RE.test(raw) || AR_ACCOUNT_RE.test(raw)) return false;
  const finalCard = extractCard(raw);
  if (finalCard?.kind === 'account' || finalCard?.kind === 'debit') return false;
  const maskedPan = new RegExp(MASKED_PAN_RE.source, 'g');
  const identities = new Set<string>();
  for (const match of raw.matchAll(maskedPan)) {
    if (saysDebit(transactionWindow(raw, endOf(match)))) return false;
    identities.add(match[1]);
  }
  const withoutPans = raw.replace(maskedPan, (match) => ' '.repeat(match.length));
  for (const match of withoutPans.matchAll(new RegExp(CARD_RE.source, 'gi'))) {
    if (/debit|prepaid/i.test(match[1] ?? '')) return false;
    identities.add(match[2] ?? match[3]);
  }
  for (const match of withoutPans.matchAll(new RegExp(AR_CARD_RE.source, 'g'))) {
    if ((match[1] ?? '').includes('الخصم')) return false;
    identities.add(match[2]);
  }
  if (!finalCard) return expectedTail === undefined && identities.size === 0;
  const ownerTail = expectedTail ?? finalCard.last4;
  return finalCard.last4 === ownerTail && identities.size === 1 && identities.has(ownerTail);
}

/** A contradictory minimum cannot become a payment obligation. Keep the
 * explicitly stated total; leave its minimum unknown instead of capping it
 * or inventing a replacement. Both numbered and cardless statements use this.
 */
function statementMinimumFils(raw: string, totalFils: number): number | null {
  const match = raw.match(MIN_DUE_RE) ?? raw.match(AR_MIN_DUE_RE);
  const figure = match?.[1] ?? raw.match(TOTAL_OF_MINIMUM_DUE_RE)?.[2];
  if (!figure) return null;
  const minimum = Math.round(Number(figure.replace(/,/g, '')) * 100);
  return Number.isSafeInteger(minimum) && minimum >= 0 && minimum <= totalFils ? minimum : null;
}

function extractMerchant(raw: string, re: RegExp): string {
  re.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(raw))) {
    // "at BLUE HARBOR reversed on 10/10": the small word behind the capitals is the news, not the shop.
    const candidate = match[1].trim().replace(/\s{2,}/g, ' ').replace(/^(\p{Lu}.*\S)\s(?:reversed|refunded|returned|REVERSED|REFUNDED|RETURNED)$/u, '$1');
    if (/^your\b/i.test(candidate) || /^(?:the |an? )?account\b/i.test(candidate)) continue;
    if (/^\d+$/.test(candidate)) continue; // bare digits are a card number, not a merchant
    if (/\d{4}[Xx*•]{2,}/.test(candidate) || /^\d{6,}/.test(candidate)) continue; // masked PANs
    if ((candidate.match(/[A-Za-z]/g) ?? []).length < 3) continue; // account numbers, "AED 1"
    // "your payment to the account number 4822" stops at "account", leaving a
    // bare article as the merchant. A row titled "The" helps nobody.
    // "date" is here for "spent AED 4,320.00 year TO DATE with your card": the
    // reporting-period phrase hides behind the same "to" a merchant uses, and
    // a row titled "Date" both invents a shop and defeats the spend-summary
    // gate, which only fires when the message names no merchant.
    if (/^(?:the|this|that|your|our|an?|and|for|to|date|available|balance|limit|january|february|march|april|may|june|july|august|september|october|november|december)$/i.test(candidate)) {
      continue;
    }
    if (/^\d+\s+(?:month|day|week|year|hr|hour|min)/i.test(candidate)) continue; // "up to 12 months"
    if (/^acc(?:[\s/.]|$)|^a\/?c\b|^cr\.?\s*card/i.test(candidate)) continue; // "from Acc/Cr.Card ...", "linked to acc. XXX"
    // "your funds transfer request of AED 4,070.80 to IBAN/Account/Card
    // XXXX8575" — the destination LABEL, not a payee. Thirty-six real
    // transfers in this corpus were filed against a merchant called "Iban/".
    // A transfer to an IBAN names nobody, and the structural title is the
    // honest answer (see the "Outgoing transfer" branch in parseSms).
    if (/^iban\b/i.test(candidate)) continue;
    if (/^(?:aed|dhs|sar|usd|eur|gbp)\b/i.test(candidate)) continue;
    if (/^www\.?$/i.test(candidate)) continue; // "at WWW.GRAB.COM" stops at the dot
    // Marketing sentences hide behind the same "to"/"for" the merchant uses:
    // "log in to View Your Statement", "pay now to Avoid Charges". Rows
    // titled "View Your Statement" and "Avoid Charges" were the result.
    // A descriptor never opens with an imperative or names the reader.
    if (
      // "settle" earns its place from a real telecom receipt: "AED 1.57 of you
      // last recharge have been used to settle the Out of Credit Call Service
      // Balance" was filed against a merchant named "Settle The Out Of Credit
      // Call Service". An infinitive of purpose after "to" is never a payee.
      /^(?:avoid|view|check|see|click|visit|call|contact|update|verify|confirm|download|enjoy|get|earn|save|know|learn|read|use|pay|settle|activate|renew|register|apply|explore|discover|manage|track|start|join|book|order|shop|win|claim|reply|dial|send|scan|switch|upgrade|unlock|redeem|collect|refer|share|follow|subscribe|opt)\b/i.test(
        candidate,
      )
    ) {
      continue;
    }
    // Deliberately no "us"/"we": HOMES R US is a shop, not a sentence about
    // the reader, and the guard deleted its name outright.
    if (/\b(?:you|your|yours|which|whom|their)\b/i.test(candidate)) continue;
    if (candidate) return candidate;
    if (re.lastIndex === match.index) re.lastIndex++;
  }
  return '';
}

/**
 * The body with its MERCHANT DESCRIPTORS blanked out, for suppression rules to
 * read.
 *
 * A shop's name is not a reason code. "AED 32.00 spent at TIMEOUT MARKET DUBAI
 * with Debit Card 1234" was deleted outright because Time Out Market — a real
 * food hall in Souk Al Bahar — read as a transaction timeout, and the decline
 * list is tested long before any merchant is extracted. The same collision is
 * waiting in every descriptor containing DENIED, FAILED, VOID, CANCELLED,
 * INVALID or EXPIRED, and listing shops that must not be suppressed is not a
 * strategy.
 *
 * So suppression is anchored instead: it reads the SENTENCE ABOUT the
 * transaction and never the name of the party to it. Blanking is done with
 * spaces so the string keeps its length and every other offset stays valid.
 */
/**
 * Blanks every match of `re` with spaces, keeping the string's LENGTH so every
 * other offset into it stays valid.
 *
 * This is how a footer is taken out of a suppression rule's way without taking
 * the transaction with it: the fraud-reporting footer, the hold-RELEASE
 * sentence and a future-tense clause are each removed from the text a
 * suppression pattern reads, so the pattern is left facing only the sentence
 * that is actually about this transaction.
 */
function blank(text: string, re: RegExp): string {
  return text.replace(re, (m) => ' '.repeat(m.length));
}

/**
 * The shop descriptors MERCHANT_RE reads after "at" or "@" in a message,
 * each with what trails it up to the next comma, full stop or linking word:
 * "at JOHN SMITH A/C 4521, DUBAI" ends its name before "A/C", but the account
 * still belongs to the payee.
 */
function merchantDescriptors(text: string): string[] {
  MERCHANT_RE.lastIndex = 0;
  const found: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = MERCHANT_RE.exec(text))) {
    if (m.index === MERCHANT_RE.lastIndex) MERCHANT_RE.lastIndex++;
    // "at" and "@" name the shop; "from your A/C" names the person's own account.
    if (!/^(?:at|@)/i.test(m[0])) continue;
    const end = m.index + m[0].length;
    const trail = (/^[^,;\n]*?(?=[,;\n]|\.(?!\d)|\s(?:on|from|with|by|for|using|via|in|avl|available|balance)\b|$)/i
      .exec(text.slice(end, end + 60)) ?? [''])[0];
    found.push(m[1] + trail);
  }
  return found;
}

function maskMerchantNames(text: string): string {
  MERCHANT_RE.lastIndex = 0;
  let out = text;
  let m: RegExpExecArray | null;
  while ((m = MERCHANT_RE.exec(text))) {
    if (m.index === MERCHANT_RE.lastIndex) MERCHANT_RE.lastIndex++;
    // Every one of these patterns ends with its capture group; the trailing
    // context is a zero-width lookahead.
    const start = m.index + m[0].length - m[1].length;
    out = out.slice(0, start) + ' '.repeat(m[1].length) + out.slice(start + m[1].length);
  }
  return out;
}

/**
 * The two-pass refusal test, in ONE place.
 *
 * `parseSmsInner` has always had it inline. It is a function now because a
 * second caller needs the identical answer — `isDeclinedMessage`, which the
 * ledger migration in accounts.ts uses as its evidence for deleting a row that
 * a current parser would never have created. Two copies of this expression
 * would mean a stored row could be deleted for a refusal the live parser no
 * longer sees, or kept for one it does; a shared function makes that
 * impossible by construction.
 *
 * `body` is the normalised text; `suppressible` is that text with merchant
 * descriptors and the fraud-reporting footer blanked out. Both are passed in
 * rather than recomputed because parseSmsInner already holds them and
 * maskMerchantNames walks a /g regex over the whole body.
 */
function declinedInBody(body: string, suppressible: string): boolean {
  if (DECLINED_RE.test(suppressible) || DECLINED_VERB_RE.test(body)) return true;
  if (!body.includes('تعذر')) return false;
  for (const match of body.matchAll(/(?<![ء-ي])تعذر(?:ت)?\s+(?:(?:اتمام|تنفيذ|اكمال)\s+)?(?:ال)?(?:عمليه(?:\s+(?:ال)?(?:شراء|دفع|تحويل|سحب))?|شراء|دفع|تحويل|معامله|حواله|سحب)(?![ء-ي])/gu)) {
    const before = body.slice(Math.max(0, match.index! - 40), match.index);
    if (/(?<![ء-ي])(?:اذا|لو|حال|حاله|عند|ان|لم|لن|لا)\s*$/u.test(before)) continue;
    return true;
  }
  return false;
}

export type NonPostingReason =
  | 'declined'
  | 'link-request'
  | 'security-challenge'
  | 'preauthorisation'
  | 'returned-unpaid'
  | 'pending-processing'
  | 'card-lifecycle';

/**
 * Card lifecycle notices can contain a last-3/last-4 number and an expiry date,
 * which are exactly the two shapes a permissive transaction parser can mistake
 * for money and a merchant/date. They describe the card itself, not movement
 * of money. Keep this structural and card-anchored so a real purchase at a
 * merchant whose name happens to contain "Expiring" is not suppressed.
 */
const CARD_LIFECYCLE_NOTICE_RE =
  /(?:\b(?:credit|debit|covered|prepaid)?\s*card\b[^.\n]{0,120}\bexpir(?:y|e[sd]?|ing)\b|\bexpir(?:y|e[sd]?|ing)\b[^.\n]{0,120}\b(?:credit|debit|covered|prepaid)?\s*card\b)/i;

/**
 * "الرقم السري لتأكيد شراء عبر الانترنت: 731905 ..." — the secret number to
 * CONFIRM an online purchase (post-fold). The subject is the code, so the
 * message is a challenge even when the digits are redacted, and the amount it
 * quotes is an attempt, never a purchase.
 */
const AR_PURCHASE_CONFIRMATION_CODE_RE = new RegExp(
  String.raw`(?:الرقم السري|الرمز السري|(?:ال)?رمز|كلمه السر|كلمه المرور)(?:\s*[:=]\s*|\s+)(?:${OTP_CODE_DIGITS}\s+)?(?:ل|ال)?(?:تاكيد|اتمام)\s+(?:عمليه\s+)?(?:ال)?(?:شراء|دفع|عمليه)`,
);

/**
 * A refusing word that the same sentence settles: "the money of an unsuccessful transaction, AED 64.00, was credited to your account" is
 * the money back, "Pre-Auth Final Capture" the shop taking what was held, "a charge or hold for $12.40 was placed on your card"
 * how Capital One tells of a purchase, and "was refunded. Please try again later" a refund.
 */
const SETTLED_ALL_THE_SAME_RE =
  /\b(?:unsuccessful|failed|declined)(?=\s+(?:transaction|purchase|payment|withdrawal|transfer)\b(?:[^.\n]|\.\d){0,80}?\b(?:has\s+been|was)\s+(?:credited|refunded|returned)\s+(?:back\s+)?(?:to|into|in)\s+your\b)|\bpre[\s-]?auth(?:ori[sz]ation)?(?=\s+(?:final\s+)?(?:capture|completion)\b)|\bor\s+hold\s+(?:for|of)(?=(?:[^.\n]|\.\d){0,60}?\bwas\s+placed\s+on\s+your\b)|(?<=\bhas\s+been\s+(?:refunded|reversed)\.\s{0,3})please\s+(?:re)?try(?:\s+again)?/gi;

function nonPostingReasonInBody(
  body: string,
  suppressible: string,
): NonPostingReason | null {
  // The two texts have the same length, and a shop's place is already blank in the second.
  for (const word of body.matchAll(SETTLED_ALL_THE_SAME_RE)) {
    const [from, to] = [word.index!, word.index! + word[0].length];
    body = body.slice(0, from) + ' '.repeat(to - from) + body.slice(to);
    suppressible = suppressible.slice(0, from) + ' '.repeat(to - from) + suppressible.slice(to);
  }
  // Match safety phrases regardless of horizontal spacing. Keep line breaks
  // intact: field-list headings and sentence-bounded code guards depend on them.
  if (/[^\S\r\n ]| {2}/u.test(body)) {
    body = body.replace(/[^\S\r\n]+/gu, ' ');
    suppressible = suppressible.replace(/[^\S\r\n]+/gu, ' ');
  }
  body = withoutUnrelatedPendingTransactionStatus(body);
  const verdict = finalMovementRefusal(body);
  if (verdict) return verdict;
  if (CARD_LIFECYCLE_NOTICE_RE.test(suppressible)) return 'card-lifecycle';
  if (declinedInBody(body, suppressible)) return 'declined';
  if (hasClickLinkPrompt(body) || hasLinkCallToAction(body)) return 'link-request';
  if (
    OTP_RE.test(body) ||
    hasLocalizedVerificationCode(body) ||
    GLUED_OTP_REQUEST_RE.test(body) ||
    TRANSACTION_CODE_REQUEST_RE.test(body) ||
    PIN_TRANSACTION_CHALLENGE_RE.test(body) ||
    AR_CODE_CHALLENGE_RE.test(body) ||
    TRANSACTION_APPROVAL_REQUEST_RE.test(body) ||
    AR_PURCHASE_CONFIRMATION_CODE_RE.test(body) ||
    ((CODE_CHALLENGE_QUOTED_RE.test(body) || CODE_CHALLENGE_FOR_RE.test(body)) &&
      CODE_VALIDITY_WINDOW_RE.test(body))
  ) {
    return 'security-challenge';
  }
  // A merchant descriptor may literally contain "TEMPORARY HOLD", while the
  // same final receipt says that hold HAS BEEN REFUNDED. A known verification
  // hold is still non-posting on BOTH sides: counting its release as income
  // would create money that never existed. Other settled refunds may outrank
  // generic preauthorisation/pending vocabulary.
  const requestReceived = REQUEST_RECEIVED_RE.test(body);
  // A refund side note that settles nothing is not read as a refund at all (refundSideNotes).
  const refundBody = refundSideNotes(body).body;
  // A request being processed cannot prove its own refund settled. A separate
  // current credit still can; remove request and future clauses before looking.
  const withoutRequest = requestReceived ? blank(blank(refundBody, REQUEST_RECEIVED_BLANK_RE), FUTURE_CLAUSE_RE) : refundBody;
  const settledRefund = (REFUND_RE.test(refundBody) && (!requestReceived || REFUND_RE.test(withoutRequest))) ||
    (requestReceived && hasCompletedRefundCredit(withoutRequest, refundRequestSentences(body)));
  if (refundCreditNotActual(refundBody, refundRequestSentences(body))) return 'pending-processing';
  if (VERIFICATION_HOLD_DESCRIPTOR_RE.test(body)) return 'preauthorisation';
  if (
    !settledRefund &&
    PREAUTH_RE.test(blank(suppressible, HOLD_RELEASE_RE))
  ) {
    return 'preauthorisation';
  }
  if (RETURNED_UNPAID_RE.test(body)) return 'returned-unpaid';
  if (!settledRefund && (PENDING_PROCESSING_RE.test(body) ||
    arabicPendingPosting(body) ||
    EXPECTED_FUTURE_MOVEMENT_RE.test(body) ||
    requestReceived || MANDATE_LIFECYCLE_RE.test(body) ||
    CONDITIONAL_PAYOUT_RE.test(body) || CONDITIONAL_MOVEMENT_RE.test(body))) {
    return 'pending-processing';
  }
  return null;
}

/**
 * Affirmative evidence that an alert did not create a settled ledger entry.
 *
 * This is intentionally smaller than "everything parseSms rejects". Offers,
 * summaries and malformed messages also return null, but none proves an older
 * parser-created row was imaginary. These outcomes do: a refusal, a code
 * challenge, a temporary authorisation hold, a returned unpaid instrument, or
 * a notice explicitly waiting for later processing/clearing.
 * The scanner retains only the message identity/timestamp for a guarded repair;
 * it never carries the body through this interface.
 */
export function nonPostingReason(message: string): NonPostingReason | null {
  const source = message.trim();
  if (!source) return null;
  const body = foldOrthography(stripInvisible(withoutGeneralNotes(source).trimEnd()));
  const suppressible = blank(maskMerchantNames(body), FRAUD_FOOTER_RE);
  return nonPostingReasonInBody(body, suppressible);
}

/**
 * Does the alert open with a Saudi refund heading ("استرداد شراء ...", "حواله
 * عكسيه")? Exported for bank-alert-interpreter: the purchase word UNDER the
 * heading is the purchase being refunded, and the semantic layer must not
 * rebuild parseSms's income row as a card-purchase expense from it — history
 * import and live capture disagreed with parseSms on exactly these alerts.
 */
export function hasArabicRefundHeading(message: string): boolean {
  return AR_PURCHASE_REFUND_HEADER_RE.test(normalizeArabic(message.trim()));
}

/**
 * A completed instalment-plan conversion of an EXISTING purchase ("… has been
 * converted to EMI for 12 months", "… converted into 12 instalments", Arabic
 * "تم تقسيط مبلغ …"). See parseSmsInner; listed here too so the semantic
 * fallback cannot rebuild it from the purchase word.
 */
const INSTALMENT_CONVERSION_NOTICE_RE =
  /\b(?:has|have)\s+been\s+(?:successfully\s+)?converted\s+(?:in)?to\s+(?:an?\s+)?(?:\d+\s+)?(?:(?:easy\s+)?instal(?:l)?ments?|emi|easy\s+payment\s+plan|instal(?:l)?ment\s+plan|epp)\b|(?:^|\s)(?:لقد\s+)?تم\s+تقسيط\s+مبلغ/iu;

function nonCashNoticeInBody(body: string): boolean {
  return AR_CASHBACK_WALLET_CREDIT_RE.test(body) || AR_SHARE_TRADE_RE.test(body) ||
    INSTALMENT_CONVERSION_NOTICE_RE.test(body);
}

/**
 * A notice quoting money that never reached the user's cash (cashback-wallet
 * points, a brokerage share trade). Not a NonPostingReason — nothing here is a
 * refusal that proves an older row imaginary — but the semantic fallback must
 * honour it, or it rebuilds the row from the purchase word parseSms refused.
 */
export function isNonCashNotice(message: string): boolean {
  return nonCashNoticeInBody(normalizeArabic(message.trim()));
}

/**
 * A help/FAQ text or an available-limit notice that quotes a figure which did
 * not move (see INFORMATION_ONLY_RE). Exported so the launch semantic fallback
 * cannot rebuild the "purchase" parseSms refused from the same words.
 */
export function isInformationOnlyAlert(message: string): boolean {
  return INFORMATION_ONLY_RE.test(foldOrthography(stripInvisible(message.trim())));
}

export function isNonPostingMessage(message: string): boolean {
  return nonPostingReason(message) !== null;
}

const AR_CASH_WITHDRAWAL_CORRECTION_ANY_RE = /^\s*تصحيح[ \t]+(?:عمليه[ \t]+)?سحب[ \t]+نقدي/;

const AR_WITHDRAWAL_FIELD_RE = /(?<![ء-ي])(?:سحب|صراف)(?![ء-ي])|\b(?:atm|withdrawal)\b/i;

const AR_CASH_WITHDRAWAL_CORRECTION_HEADER_RE =
  /^تصحيح[ \t]+(?:عمليه[ \t]+)?سحب[ \t]+نقدي[ \t]*:?[ \t]*(?:\r?\n|$)/;

// A conditional leader ("اذا تم ارجاع المبلغ …", "في حال تم …") makes it a footer about a possible return, not a
// statement that money came back: it must not turn the debit beside it into an unproven direction (port review, CEO 080fa431).
const AR_RETURNED_TO_OWN_RE = new RegExp(
  `(?:(?<![${AR_LETTER}])(?<!(?:اذا|عندما|عند|ان|حال)\\s+)و?تم\\s+(?:ارجاع|اعاده)\\s+(?:ال)?(?:مبلغ|[A-Z]{3}\\s*\\d|\\d)|(?<![${AR_LETTER}])اعاد\\s+(?:[^\\s]+\\s+){1,5}?(?:ال)?مبلغ(?![${AR_LETTER}]))(?:[^.\\n]|\\.(?=\\S)){0,80}?` +
    `(?<![${AR_LETTER}])(?:الي|في)\\s+(?:بطاقتك|بطاقتكم|حسابك|حسابكم)(?![${AR_LETTER}])`,
);

const AR_DEBIT_OR_PAYMENT_RE = new RegExp(`(?<![${AR_LETTER}])(?:ال)?(?:خصم|سحب|دفع|سداد)(?![${AR_LETTER}])`);

const FEE_PRICE_LEAD_RE =
  /(?:^|[\n.!?;|]\s{0,3}|^\W{0,4}[^\s:][^:\n]{0,30}:\s{0,3})(?:vat|fees?|charges?|commission|service\s+charges?)\s{0,3}:?\s{0,3}$/i;

const FEE_PRICE_TAIL_RE =
  /^\s{0,3}(?:[A-Z]{3}|Dhs?|SR)?\s{0,3}(?:(?:is|are)\s+)?(?:applicable|apply|applies|per\s+(?:transaction|transfer|withdrawal|month|request))\b/i;

const AR_FEE_PRICE_LEAD_RE =
  /(?:^|[\n.!?؟;|،]\s{0,3}|^\W{0,4}[^\s:][^:\n]{0,30}:\s{0,3})(?:(?:ال)?رسوم(?:\s+(?:ال)?(?:خدم[هة]|تحويل|سحب|معامل[هة]))?|ضريب[هة]\s+(?:ال)?قيم[هة]\s+(?:ال)?مضاف[هة]|(?:ال)?عمول[هة])\s{0,3}:?\s{0,3}$/;

const AR_FEE_CODE = String.raw`(?:ر\.س|ريال|درهم|دينار|ر\.ق|ر\.ع|د\.ك|د\.ب|د\.ا|جنيه|[A-Z]{3}|SR|Dhs?)`;

const AR_FEE_PRICE_TAIL_RE = new RegExp(
  String.raw`^\s{0,3}${AR_FEE_CODE}?\s{0,3}\.?\s{0,3}(?:تطبق|مطبق[هة]|تنطبق|تستحق|تستوفي|لكل\s+(?:عملي[هة]|تحويل|سحب|معامل[هة]))`);

const AR_FEE_THEN_DEBIT_RE = new RegExp(
  String.raw`^\s{0,3}${AR_FEE_CODE}?[^.\n؟!]{0,40}[.\n]\s{0,3}(?:تم\s+)?(?:خصم|سحب|تحويل|شراء|دفع|سداد)(?![ء-ي])[^\n]{0,40}?(?:${AR_FEE_CODE}\s{0,3}\d|\d[\d,]*(?:\.\d+)?\s{0,3}${AR_FEE_CODE})`);

const AR_FEE_TAKEN_RE = /^[^.\n؟!]{0,48}?(?:خصمت|تم\s+خصم|خصم|استوفيت|اقتطعت)/;

const INCOMING_MONEY_STATED_RE = new RegExp(
  String.raw`\byou\s+(?:have\s+|['’]ve\s+)?received\b|\bsent\s+you\b|\b(?:transfer|payment|deposit|money|funds?|remittance)\s+received\b|\breceived\s+from\b` +
    String.raw`|\b(?:incoming|inward)\s+(?:payment|transfer|remittance)\b|\bsalary\b(?!\s+(?:account|acct|a\/?c)\b)` +
    `|(?<![${AR_LETTER}])(?:حواله\\s+وارده|ايداع\\s+راتب|راتب|استلمت)(?![${AR_LETTER}])`,
  'i');

const REVERSAL_WORD_RE = new RegExp(String.raw`\brevers(?:ed|al)\b|(?<![${AR_LETTER}])(?:تم\s+)?عكس(?:ه|ها)?(?![${AR_LETTER}])`, 'i');

const RETURNED_TO_READER_RE =
  /\brefund|\bcredited\s+back\b|\bre-?credited\b|\breturned\s+to\s+your\b|\breversed\s+(?:to|into)\s+your\b|\breversal\s+of\b(?!\s+(?:your\s+)?(?:salary|incoming|inward|credit|deposit|transfer\s+received|cash\s+deposit))|\b(?:on|to|into)\s+your\s+(?:\w+\s+)?card\b|\bas\s+(?:an?\s+)?reversal\b|^\W{0,4}(?:payment|purchase|transaction|txn)\s+revers(?:ed|al)\b|\b(?:purchase|transaction|merchant|pos|card|payment)\s+reversal\b|\breversal\s+(?:credit|from)\b|\(\s*reversal\s*\)|\b(?:on|to)\s+(?:your\s+)?card\s+(?:no\.?\s*)?[x*•·]+\d|(?<![ء-ي])عكس\s+(?:عمليه\s+)?(?:شراء|سحب|خصم|دفع)(?![ء-ي])|^\W{0,4}(?:transaction\s+)?revers(?:al|ed)\s*:|\bcredited\s+(?:back\s+)?(?:to|into|in)\s+(?:your\s+)?(?:\w+\s+)?(?:account|acct|a\/?c|card)\b|\bcredited\s+(?:back\s+)?(?:to|into|in)\s+your\b|\breceived\b(?:[^.\n]|\.(?=\d)){0,40}?\b(?:back\s+)?(?:in|into|to)\s+your\s+(?:\w+\s+)?(?:account|acct|a\/?c|card)\b|\badded\s+(?:back\s+)?to\s+your\b|\breversed\s+(?:in|into|to)\s+your\b|(?<![ء-ي])(?:الي|ل)\s*(?:بطاقت|حساب)(?:ك|كم)(?![ء-ي])|^\W{0,4}(?:عكس\s+(?:عمليه\s+)?(?:شراء|سحب|خصم|دفع)|استرداد|استرجاع)(?![ء-ي])/i;

function feePriceFigure(raw: string, index: number): boolean {
  const before = raw.slice(Math.max(0, index - 48), index);
  if (AR_FEE_PRICE_LEAD_RE.test(before)) {
    const after = raw.slice(index, index + 80).replace(/^(?:[A-Z]{3}|Dhs?|SR)?\s{0,3}[\d,]{1,20}(?:\.\d{1,3})?/i, '');
    if (AR_FEE_TAKEN_RE.test(after)) return false;
    return AR_FEE_PRICE_TAIL_RE.test(after) || AR_FEE_THEN_DEBIT_RE.test(after);
  }
  if (!FEE_PRICE_LEAD_RE.test(before)) return false;
  const after = raw.slice(index, index + 60).replace(/^(?:[A-Z]{3}|Dhs?|SR)?\s{0,3}[\d,]{1,20}(?:\.\d{1,3})?/i, '');
  return FEE_PRICE_TAIL_RE.test(after) && !/^[^.\n;]{0,48}?\b(?:debited|deducted|charged|collected|taken|paid)\b/i.test(after);
}

export function reversedIncomingCredit(message: string): boolean {
  const body = foldOrthography(stripInvisible(message)).slice(0, 4000);
  // "Transfer received from X AED 500.00 into your account has been reversed":
  // the incoming credit itself was taken back.
  // Word order decides. A credit (or a refund / cashback) FOLLOWED by "is / has
  // been / was reversed" was taken back: "AED 500.00 credited to your account
  // … has been reversed", "The refund of AED 75.00 … has been reversed". A
  // debit "reversed and credited to your account" is money returned.
  const REVERSED_VERB = String.raw`\b(?:is|are|has\s+been|have\s+been|was|were)\s+reversed\b(?!\s+(?:to|into|in)\s+your\b)(?!\s+and\s+(?:the\s+amount\s+(?:is\s+|has\s+been\s+)?)?(?:credited|added|refunded|returned)\b)`;
  const REVERSED_AFTER = String.raw`(?:[^.\n]|\.(?=\d)){0,140}?` + REVERSED_VERB;
  const creditThenReversed = new RegExp(
    String.raw`\b(?:credited|deposited|added)\s+(?:to|into|in)\b` + REVERSED_AFTER +
      // A credit NOUN as the subject ("Refund of AED 75.00 … has been reversed",
      // "Salary … credited … as payroll transfer from … has been reversed").
      String.raw`|\b(?:refund|cashback|cash\s+back|reward|salary|interest|profit|payroll|bonus|dividend)\b` + REVERSED_AFTER, 'i');
  const incomingReversed = body.split(/[\n|]|\.(?!\d)/).some((sentence) =>
    (creditThenReversed.test(sentence) ||
      new RegExp(`(?:${INCOMING_MONEY_STATED_RE.source})` + REVERSED_AFTER, 'i').test(sentence)) &&
    !/\bcredited\s+back\b/i.test(sentence));
  if (incomingReversed) return true;
  // "You received AED 500.00 from X. The transfer has been reversed."
  if (INCOMING_MONEY_STATED_RE.test(body) &&
    /(?:^|[.\n|]\s*)(?:the|this|your)\s+(?:transfer|payment|credit|deposit|amount|transaction|remittance)\s+(?:has\s+been|was|is)\s+reversed\b(?!\s+(?:to|into|in)\s+your\b)(?!\s+and\s+(?:credited|added|refunded))/i.test(body) &&
    !/\bcredited\s+back\b/i.test(body)) return true;
  // An incoming credit with a REVERSED status of its own ("Salary … credited to
  // your account | REVERSED", "… (Reversed)") was taken back.
  if (INCOMING_MONEY_STATED_RE.test(body) && /(?:^|[\n|(\[]|\s[–—-]\s)[ \t]*reversed[ \t.!)\]]*(?=$|[\n|]|\s+ref\b)/i.test(body) &&
    !/\brefund|\bcredited\s+back\b/i.test(body)) return true;
  if (/\bcredited\s+(?:to|into|in)\b/i.test(body) && /(?:^|[\n|])[ \t]*(?:status[ \t]*:[ \t]*)?reversed[ \t.!]*(?=$|[\n|]|\s+ref\b)/i.test(body) &&
    !/\brefund|\bcredited\s+back\b|\b(?:purchase|pos|atm|withdrawal|payment|fee|charge|txn|trx|transaction)\b/i.test(body)) return true;
  if (RETURNED_TO_READER_RE.test(body)) return false;
  // The reversal must be said of THIS movement: its own clause (with the
  // heading line above it). "For reversal requests call …" is a footer.
  const principal = principalMoneyClause(body);
  if (!principal || principal === 'balance-only') return false;
  const before = principal.before.replace(/\s+$/, '');
  const lineAbove = before.slice(before.lastIndexOf('\n', before.lastIndexOf('\n') - 1) + 1);
  const firstLine = body.slice(0, Math.max(0, body.indexOf('\n')));
  const scope = firstLine + '\n' + lineAbove + ' ' + principal.clause;
  return INCOMING_MONEY_STATED_RE.test(body) && REVERSAL_WORD_RE.test(scope) &&
    !/\b(?:for|any|request|requests)\s+(?:a\s+)?reversal\b|(?<![ء-ي])(?:طلب|لطلب)\s+عكس/i.test(scope);
}

/**
 * MONEY NOTICES THAT NEVER MOVED MONEY, read on the PRINCIPAL money clause.
 *
 * An alert states its transaction in the first clause carrying a figure that
 * is not a balance; its footers ("Not you? Call …", "If you did not make this
 * transaction …", "في حال تم الخصم دون علمكم اتصلوا بنا") carry no figure of
 * their own. Each shape below puts that figure INSIDE a clause saying the
 * money did not, or has not yet, moved — and every one of them was booked:
 *   - negated:     "Your payment of AED 12.00 to CAREEM was not paid",
 *                  "41.00 AED has not been transferred to …",
 *                  "لم يتم سداد مبلغ 344.00 درهم إلى …", "لم يتم خصم … تم إلغاء العملية";
 *   - question:    "Did you make a AED 168.06 purchase at NOON? Reply YES or NO",
 *                  "هل قمت بعملية شراء بمبلغ 120.00 ر.س لدى نون؟ أرسل نعم أو لا";
 *   - request:     "Payment request: JOHN SMITH is asking you to pay 206.00 AED",
 *                  "لديك طلب دفع بمبلغ … من …";
 *   - conditional: "If you make a purchase over AED X at Y, we will send …",
 *                  "إذا قمت بعملية شراء بأكثر من …", "في حال تم خصم X من بطاقتك … دون علمك";
 *   - promotion:   "Spend Dhs 5,000.00 at X … and earn double points",
 *                  "احصل على استرداد نقدي 10% عند الشراء بأكثر من 5,000.00 د.إ".
 * Plus a body whose ONLY figures are balances ("Your available balance on your
 * Visa Debit ••1650 is AED 37,108.90" booked a AED 37,108.90 expense), and two
 * closed chat / reminder shapes.
 *
 * Scoping to the principal clause is the safety: a real purchase keeps its row
 * whatever its footer asks, conditions or negates, and a balance TRAILER after
 * a purchase is never the only figure. Deliberately NOT part of
 * nonPostingReason, which is evidence for deleting stored rows: these are
 * refused, not proven phantom.
 */
// A money figure, folded text. Codes are upper-case on purpose: a lower-case
// word glued to digits is not a currency. Over-detecting a figure only makes a
// refusal below rarer (the principal clause moves; "balance-only" fails).
// Also the Gulf-neighbour and Egyptian spellings ("QR 150.00", "13.000 RO",
// "د.ك", "جنيه"): the neighbour path reads alerts through this grammar too.
// The two-letter Gulf spellings (QR, KD, BD, RO, JD, LE) are money only
// beside a DECIMAL figure: "Ref RO 2231" or "LE 5" is a reference, and read as
// money it moved the refusal clause off the alert's own figure.
const NOTICE_CURRENCY = String.raw`(?:[A-Z]{3}(?![A-Za-z])|(?:[Aa][Ee][Dd]|[Ss][Aa][Rr]|[Uu][Ss][Dd]|[Ee][Uu][Rr]|[Gg][Bb][Pp]|[Qq][Aa][Rr]|[Kk][Ww][Dd]|[Bb][Hh][Dd]|[Oo][Mm][Rr]|[Ee][Gg][Pp]|[Jj][Oo][Dd]|[Ii][Nn][Rr])(?![A-Za-z])|(?:Dhs?|DHS?|dhs?|SR|Sr|sr)(?![A-Za-z])|ر\.س|د\.ا|درهم|ريال|ر\.ق|د\.ك|د\.ب|ر\.ع|ج\.م|جنيه|دينار)`;
const NOTICE_SHORT_CODE = String.raw`(?:QR|KD|BD|RO|JD|LE)`;
const NOTICE_MONEY_RE = new RegExp(
  String.raw`(?<![A-Za-z])${NOTICE_CURRENCY}\.?\s{0,3}[+\-−]?\s{0,3}\d[\d,]{0,20}(?:\.\d+)?|(?<![\w.,])[+\-−]?\d[\d,]{0,20}(?:\.\d+)?\s{0,3}${NOTICE_CURRENCY}` +
    String.raw`|(?<![A-Za-z])${NOTICE_SHORT_CODE}\.?\s?\d[\d,]{0,20}\.\d{2,3}(?!\d)|(?<![\w.,])\d[\d,]{0,20}\.\d{2,3}\s?${NOTICE_SHORT_CODE}(?![A-Za-z])`,
  'g',
);
/** Non-global copy, for .test() only. */
const NOTICE_MONEY_TEST_RE = new RegExp(NOTICE_MONEY_RE.source);
/** Digits that are an instrument number glued to a currency ("card ending 1234 AED 50"). */
const NOTICE_IDENTITY_PREFIX_RE =
  /(?:\bcard|\baccount|\bacct|\ba\/c|\bending(?:\s+(?:in|with))?|\bno\.?|\bnumber|#|بطاقه|حساب|رقم)\s*[:.]?\s*[*xX•·.\-]*\s*$/i;
/**
 * A clause that is ITSELF a balance or limit statement, up to its figure
 * ("Your available balance … is", "رصيدك الحالي", "الحد اليومي للمشتريات" —
 * the daily purchase limit). A limit is headroom, never an amount.
 */
const NOTICE_BALANCE_LEAD_RE = new RegExp(
  String.raw`(?:\b(?:bal(?:ance)?|avl|available\s+(?:credit|limit)|limit)\b|(?<![${AR_LETTER}])(?:ال)?رصيد(?:ك)?(?![${AR_LETTER}])|(?<![${AR_LETTER}])(?:ال)?حد\s+(?:ال)?متاح)` +
    String.raw`[^\n]{0,64}?(?:\bis|:|هو|(?:ال)?متاح|(?:ال)?حالي)\s*(?:now\s*|currently\s*)?(?:${NOTICE_CURRENCY}\.?\s*)?$` +
    String.raw`|(?<![${AR_LETTER}])(?:ال)?حد\s+(?:ال)?(?:يومي|شهري|اقصي|ايتماني)(?![${AR_LETTER}])[^\n\d]{0,40}(?:${NOTICE_CURRENCY}\.?\s*)?$`,
  'i',
);
const NOTICE_CLAUSE_END_RE = /\n|[|;!?؟？]|\.(?=\s|$)/g;
/**
 * A line break INSIDE one clause: the next line opens in lower case or with
 * the question mark ("…to CAREEM\nwas not paid.", "…at NOON\n?"), or the line
 * ends on a word that cannot end a clause ("If\nyou make …", "لم يتم\nخصم …",
 * "ربما\nتم خصم …"). Field lists open each line with a label and stay split.
 */
const NOTICE_LINE_CONTINUES_RE = /^[ \t]*(?:[a-z]|[?？؟])/;
/** "…to CAREEM\nWas not paid." / "…\nCouldn't be completed": a capitalised negation still continues the clause. */
const NOTICE_LINE_NEGATION_START_RE =
  /^[ \t]*(?:(?:was|were|is|are|has|have|had)(?:\s+not|n['’]t)\s+(?:yet\s+)?(?:been\s+)?(?:paid|debited|charged|processed|completed|sent|credited|deducted|approved|successful|transferred|withdrawn)\b|could(?:\s+not|n['’]?t)\s+be\s+(?:completed|processed|approved)\b)/i;
const NOTICE_LINE_OPEN_END_RE = new RegExp(
  String.raw`(?:\b(?:if|in\s+case|did\s+you|was|were|has|have|had|not)|(?<![${AR_LETTER}])(?:لم\s+يتم|لن\s+يتم|ما\s+تم|لم|لن|تعذر|ربما|قد|اذا|هل|في\s+حال|لو|يحتمل|يبدو|عند))[ \t]*$`,
  'i',
);
function noticeLineJoins(body: string, at: number): boolean {
  // A CRLF break or a blank line between the halves is the same break.
  const next = body.slice(at + 1, at + 48).replace(/^(?:[\r\n \t]|\\r)+/, '');
  const prior = body.slice(Math.max(0, at - 60), at).replace(/(?:[\r\n \t]|\\r)+$/, '');
  const previousLine = prior.slice(prior.lastIndexOf('\n') + 1);
  return NOTICE_LINE_CONTINUES_RE.test(next.slice(0, 3)) || NOTICE_LINE_NEGATION_START_RE.test(next) ||
    NOTICE_LINE_OPEN_END_RE.test(previousLine.slice(-40));
}

interface PrincipalMoneyClause {
  /** The clause text, and the part of it before the figure. */
  clause: string;
  lead: string;
  /** The boundary that ends the clause ("?", "؟", ".", "\n" or ""). */
  mark: string;
  /** The whole body before the figure (headings such as "Example:"), and after its clause. */
  before: string;
  after: string;
  /** The figure itself, as matched. */
  figure: string;
}

/**
 * The first clause carrying a non-balance figure; `null` when there is no
 * figure at all, `'balance-only'` when every figure is a balance.
 */
function principalMoneyClause(text: string): PrincipalMoneyClause | 'balance-only' | null {
  // An alert states its money near the top; bound the clause scan on very
  // long bodies (pasted statements) so it stays linear in practice.
  const body = text.slice(0, 4000);
  // Clause boundaries, once per body (a wrapped line is not one).
  const bounds: { index: number; mark: string }[] = [];
  NOTICE_CLAUSE_END_RE.lastIndex = 0;
  let bm: RegExpExecArray | null;
  while ((bm = NOTICE_CLAUSE_END_RE.exec(body))) {
    if (bm[0] === '\n' && noticeLineJoins(body, bm.index)) continue;
    bounds.push({ index: bm.index, mark: bm[0] });
  }
  NOTICE_MONEY_RE.lastIndex = 0;
  let sawMoney = false;
  let sawFee = false;
  let bi = 0;
  let m: RegExpExecArray | null;
  while ((m = NOTICE_MONEY_RE.exec(body))) {
    const at = m.index;
    const end = at + m[0].length;
    if (/^[+\-−]?\d/.test(m[0]) && NOTICE_IDENTITY_PREFIX_RE.test(body.slice(Math.max(0, at - 40), at))) {
      // Re-read from just after the instrument digits, so a currency glued
      // to them ("card 1234 AED 50.00") still opens the next figure.
      NOTICE_MONEY_RE.lastIndex = at + (/^[+\-−]?\d[\d,]*(?:\.\d+)?/.exec(m[0])?.[0].length ?? 1);
      continue;
    }
    sawMoney = true;
    // Figures come in order, so the boundary pointer only moves forward.
    while (bi < bounds.length && bounds[bi].index < at) bi++;
    const start = bi > 0 ? bounds[bi - 1].index + 1 : 0;
    let after = bi;
    while (after < bounds.length && bounds[after].index < end) after++;
    const stop = after < bounds.length ? bounds[after].index : body.length;
    const mark = after < bounds.length ? bounds[after].mark : '';
    const lead = body.slice(start, at);
    if (BALANCE_PREFIX_RE.test(body.slice(Math.max(0, at - 56), at)) || NOTICE_BALANCE_LEAD_RE.test(lead) ||
      BALANCE_SUFFIX_RE.test(body.slice(end, end + 48))) continue;
    // A fee SCHEDULE clause ("Charges QR 5 apply.") quotes a price, not the
    // movement: the alert's own figure is in a later clause.
    const feeClause = body.slice(start, stop);
    // The fee label must sit right before THIS figure and price wording right
    // after it (feePriceFigure): "Charges AED 5 apply on the payment request
    // of AED 206.00" skips the AED 5 price, never the AED 206 after it.
    if (feePriceFigure(body, at) &&
      !NOTICE_DONE_VERB_RE.test(feeClause) && !NOTICE_NEGATED_EN_RE.test(feeClause) &&
      !NOTICE_NEGATED_AR_RE.test(feeClause) && !NOTICE_NOTHING_CHARGED_RE.test(feeClause)) { sawFee = true; continue; }
    return { clause: body.slice(start, stop), lead, mark, before: body.slice(0, at), after: body.slice(stop), figure: m[0] };
  }
  // A fee figure is not a balance: a body of fee figures is no balance notice.
  return sawMoney && !sawFee ? 'balance-only' : null;
}

const NOTICE_MOVE_VERB = String.raw`(?:paid|debited|deducted|charged|transferred|credited|withdrawn|deposited|sent|received|refunded|posted|processed)`;
const NOTICE_NEGATED_EN_RE = new RegExp(
  String.raw`\b(?:(?:was|were|is|are|has|have|had)\s+not|(?:was|were|is|are|has|have|had)n['’]t)\s+(?:yet\s+)?(?:been\s+)?${NOTICE_MOVE_VERB}\b` +
    String.raw`|\b(?:could(?:\s+not|n['’]?t)|can(?:not|['’]t))\s+be\s+(?:completed|processed|approved|made|paid|authori[sz]ed|charged|debited)\b` +
    String.raw`|\b(?:were|was|are|is)\s+unable\s+to\s+(?:debit|deduct|charge|collect|process|complete)\b|\bunable\s+to\s+(?:debit|deduct|charge|collect)\b`,
  'i',
);
// "لم يتم سداد/خصم/تحويل …" — NOT done. "يتم" keeps AR_SETTLED_VERB_RE's "تم
// خصم" from matching inside it, so the negation is never read as settlement.
const NOTICE_NEGATED_AR_RE = new RegExp(
  `(?<![${AR_LETTER}])(?<!(?:هو|هي|الذي|التي)\\s)و?(?:لم|لن|ما)\\s+(?:يتم|تتم|يجر|تجر|تم|تمت)\\s+(?:(?:ال)?عمليه\\s+)?(?:ال)?(?:خصم|سداد|دفع|تحويل|شراء|سحب|ايداع|قيد|اضافه|ارجاع|استرداد)(?:ه|ها|هم)?(?![${AR_LETTER}])(?!\\s+(?:اي\\s+)?(?:رسوم|عموله|عمولات))` +
    // "تعذر خصم مبلغ …" — the debit could not be made.
    `|(?<![${AR_LETTER}])(?:تعذر|يتعذر|استحال)(?:\\s+علينا)?\\s+(?:ال)?(?:خصم|سداد|دفع|تحويل|شراء|سحب|تنفيذ|اتمام)(?![${AR_LETTER}])` +
    // "لم يقم ENOC بخصم 324.00 درهم" — the merchant did NOT debit it.
    `|(?<![${AR_LETTER}])و?لم\\s+(?:يقم|تقم)\\s+(?:[^\\s]+\\s+){0,4}?ب(?:خصم|سحب|تحصيل|اقتطاع)(?![${AR_LETTER}])` +
    // "لم يُخصم مبلغ …" (harakat stripped: "لم يخصم") — the imperfect verb.
    `|(?<![${AR_LETTER}])و?لم\\s+(?:ي|ت)(?:خصم|سدد|دفع|حول|سحب|قيد)(?:ه|ها)?(?![${AR_LETTER}])`,
);
/** A status FIELD saying the movement failed or waits ("الحالة: لم يتم الخصم", "Status: Pending"). */
const NOTICE_STATUS_FAILED_RE = new RegExp(
  String.raw`(?:^|\n|[.|;][ \t]*)[ \t]*(?:(?:ال)?حاله|status)[ \t]*:[ \t]*(?:لم\s+(?:يتم|تتم|تكتمل)|غير\s+ناجح(?:ه)?|failed|declined|unsuccessful|rejected|cancell?ed|not\s+(?:completed|processed|successful)|مرفوض|ملغي|ملغاه|فشل)`,
  'i',
);
const NOTICE_STATUS_PENDING_RE = new RegExp(
  String.raw`(?:^|\n|[.|;][ \t]*)[ \t]*(?:(?:ال)?حاله|status)[ \t]*:[ \t]*(?:pending|in\s+progress|processing|معلق|معلقه|قيد\s+(?:الانتظار|المعالجه|التنفيذ))`,
  'i',
);
/** "Nothing was charged to your card for the AED 77.75 order", "charged nothing". */
const NOTICE_NOTHING_CHARGED_RE =
  /\b(?:charged|debited|deducted|taken|billed)\s+nothing\b|\bnothing\s+(?:was|has\s+been|is|will\s+be)\s+(?:charged|debited|deducted|taken|billed)\b|\bno\s+(?:amount|money|payment)\s+(?:was|has\s+been)\s+(?:charged|debited|deducted|taken)\b/i;
const NOTICE_QUESTION_RE = new RegExp(
  String.raw`\b(?:did|do|have|were|are)\s+you\s+(?:just\s+)?(?:make|made|authori[sz]e|attempt|try|use|send|spend|initiate|perform|recogni[sz]e)\b` +
    `|(?<![${AR_LETTER}])هل\\s+(?:قمت|اجريت|استخدمت|حولت|دفعت|ارسلت|اشتريت|سحبت)(?![${AR_LETTER}])`,
  'i',
);
/** A yes/no challenge the reader must answer before anything is posted. */
/** The interrogative OPENS the money clause ("Did you make a AED X purchase", "هل اجريت …"): no mark needed. */
const NOTICE_QUESTION_OPEN_RE = new RegExp(
  String.raw`^\W{0,4}(?:[^\s:][^:\n]{0,30}:\s*)?(?:fraud\s+alert\s*:?\s*)?(?:did|have|were|are)\s+you\s+(?:just\s+)?(?:make|made|authori[sz]e|attempt|try|use|send|spend|initiate|perform)\b` +
    `|^\\W{0,4}(?:[^\\s:][^:\\n]{0,30}:\\s*)?هل\\s+(?:قمت|اجريت|استخدمت|حولت|دفعت|ارسلت|اشتريت|سحبت|تؤكد|توكد|تؤكدون|انت\\s+من\\s+(?:قام|اجري|قمت))(?![${AR_LETTER}])` +
    `|^\\W{0,4}(?:[^\\s:][^:\\n]{0,30}:\\s*)?(?:يرجي|الرجاء|نرجو|فضلا)\\s+(?:ال)?تاكيد(?![${AR_LETTER}])` +
    String.raw`|^\W{0,4}(?:[^\s:][^:\n]{0,30}:\s*)?please\s+(?:verify|confirm)\b`,
  'i',
);
/** "… card 1234. Was this you? Reply Y or N" / "Is this you? Reply 1": the challenge on the alert's own line. */
const NOTICE_SAME_LINE_CHALLENGE_RE =
  /\b(?:was|is)\s+(?:this|it)\s+(?:you|yours)\s*[?？]\s*(?:[–—|-]\s*)?(?:please\s+)?reply\s+(?:with\s+)?["'“]?(?:y|yes|n|no|1|2)\b|^\W{0,4}reply\s+(?:y|yes|1)\b|\bdid\s+you\s+(?:make|authori[sz]e|do)\s+(?:this|the)\s+(?:transaction|purchase|payment|transfer)\s*[?？]\s*(?:[–—|-]\s*)?(?:please\s+)?reply\b/i;
/** A challenge heading or closing line about the transaction ("Was this you?" / "هل هذه عمليتك؟" / "هل قمت بهذه العملية؟"). */
const NOTICE_CHALLENGE_LINE_RE = new RegExp(
  String.raw`^\W{0,4}(?:[^\s:][^:\n]{0,30}:\s*)?(?:was\s+this\s+(?:you|yours)|is\s+this\s+you|was\s+this\s+(?:transaction|purchase|payment)\s+(?:made\s+by\s+)?(?:you|yours))\s*[?？]` +
    `|^\\W{0,4}(?:[^\\s:][^:\\n]{0,30}:\\s*)?هل\\s+(?:هذه\\s+(?:عمليتك|العمليه\\s+لك)|قمت\\s+بهذه\\s+العمليه)\\s*[?？؟]` +
    // A closing "Was this you?" with no reply instruction is the bank's fraud
    // footer on a completed alert (wave 3: it must not refuse the posting). A
    // closing "Did you make this transaction?" still asks and still refuses.
    String.raw`|(?:^|\n)[ \t]*did\s+you\s+make\s+this\s+(?:transaction|purchase|payment)\s*[?？][ \t]*$` +
    `|(?:^|\\n)[ \\t]*هل\\s+(?:قمت|اجريت)\\s+بهذه\\s+العمليه\\s*[?？؟](?:[ \\t]*(?:ارسل|ارسال)\\s+(?:نعم|1)[^\\n]*)?(?:\\n[ \\t]*(?:رقم\\s+المرجع|ref)[^\\n]*)?[ \\t]*$`,
  'i',
);
/** The fraud footer phrase that may end a COMPLETED spend's clause before its "?" ("…, Not you? Call …"). */
const NOTICE_FOOTER_QUESTION_TAIL_RE = new RegExp(
  String.raw`(?:^|[\s,–-])(?:not\s+(?:you|u)|didn['’]t\s+(?:make|do)\s+(?:this|it)(?:\s+(?:transaction|purchase|payment|transfer|one))?|wasn['’]t\s+(?:it|this)?\s*you|unrecogni[sz]ed|unauthori[sz]ed(?:\s+(?:transaction|purchase|payment|transfer|use))?|ليس\s+انت|لست\s+انت` +
    String.raw`|not\s+(?:done|made|authori[sz]ed|initiated)\s+by\s+you|not\s+recogni[sz]ed|(?:looks?\s+)?suspicious|don['’]t\s+recogni[sz]e\s+(?:this|it))\s*$`,
  'i',
);
const NOTICE_REPLY_CHALLENGE_RE = new RegExp(
  String.raw`\breply\s+(?:with\s+)?["'“]?(?:yes|y|1)\b|\b(?:yes|y)\s*(?:or|/)\s*(?:no|n)\b` +
    `|(?<![${AR_LETTER}])ارسل\\s+(?:نعم|1)(?![${AR_LETTER}])|(?<![${AR_LETTER}])للتاكيد\\s+ارسل(?![${AR_LETTER}])`,
  'i',
);
const NOTICE_REQUEST_RE = new RegExp(
  String.raw`\b(?:is|are)\s+(?:asking|requesting)\s+(?:you\s+)?(?:to\s+(?:pay|send|transfer)\b|for\b)` +
    String.raw`|\b(?:payment|money|transfer)\s+request\s+(?:of|for)\b` +
    String.raw`|\brequested\b(?:[^.\n]|\.\d){0,60}?\bfrom\s+you\b` +
    String.raw`|\b(?:sent|send|transferred|forwarded)\s+you\s+(?:a\s+)?(?:payment\s+|money\s+)?request\b` +
    String.raw`|(?:^|[:\n]\s*)(?:payment|money|transfer|pay)\s+request\s*[:\-]` +
    `|(?<![${AR_LETTER}])طلب\\s+(?:[^\\s]+\\s+){1,4}منك(?![${AR_LETTER}])|(?<![${AR_LETTER}])يطلب\\s+منك(?![${AR_LETTER}])` +
    `|(?<![${AR_LETTER}])طلب\\s+(?:دفع|تحويل|سداد|اموال)(?![${AR_LETTER}])`,
  'i',
);
/** A request heading over the alert, or a request named in a later sentence. */
const NOTICE_REQUEST_HEAD_RE =
  /^\W*(?:[^\s:][^:\n]{0,30}:\s*)?(?:incoming\s+|new\s+)?(?:payment|money|transfer)\s+request\b|\bmoney\s+received\s+request\b|\bthis\s+is\s+a\s+(?:payment|money)\s+request\b/i;
/** A request that was then honoured is a completed movement, not a request. */
const NOTICE_REQUEST_DONE_RE = new RegExp(
  String.raw`\b(?:was|were|has\s+been|have\s+been)\s+(?:successfully\s+)?(?:paid|sent|completed|accepted|approved|transferred|debited|deducted|charged|processed|executed)\b|\byou\s+(?:have\s+)?(?:paid|sent)\b` +
    String.raw`|\b(?:is|was|has\s+been)\s+(?:now\s+)?(?:successfully\s+)?(?:completed|complete|successful|done)\b|\b(?:is|are)\s+(?:now\s+)?(?:successfully\s+)?(?:processed|executed)\b|\b(?:completed|executed|processed|paid|sent)\s+successfully\b` +
    `|(?<![${AR_LETTER}])و?تم\\s+(?:ال)?(?:تنفيذ|قبول|سداد|دفع|تحويل|خصم)(?![${AR_LETTER}])`,
  'i',
);
// The condition must open BEFORE the figure in its own clause. English needs a
// pronoun/article after "if" so a shop named "IF BOUTIQUE" is not a condition.
/** "عند الشراء بمبلغ 500 ر.س من نون تحصل على …": a condition opening the money clause. */
const NOTICE_WHEN_LEAD_AR_RE = new RegExp(
  `^\\W*(?:[^\\s:][^:\\n]{0,30}:\\s*)?عند\\s+(?:ال)?(?:شراء|دفع|سحب|تحويل|استخدام)(?![${AR_LETTER}])`,
);
const NOTICE_CONDITIONAL_LEAD_RE = new RegExp(
  String.raw`(?:^|[\s,:(])(?:if|in\s+case|should|unless|whenever)\s+(?:you|your|the|a|an|any|this|we|it)\b` +
    String.raw`|(?:^|[\s,:(])(?:if|in\s+case|should|unless|whenever)\s+\w{2,6}\s+(?:card|account|a\/c)\s+(?:is|was|gets|has)\b` +
    `|(?<![${AR_LETTER}])(?:اذا|لو|في\\s+حال|عند\\s+قيامك)(?![${AR_LETTER}])`,
  'i',
);
/** A condition opening AFTER the figure: where a fraud footer begins. */
const NOTICE_LATER_CONDITION_RE = new RegExp(
  String.raw`(?:^|[\s,(])(?:if|in\s+case|should|unless)\b` +
    `|(?<![${AR_LETTER}])(?:اذا|في\\s+حال|لو|ان\\s+لم)(?![${AR_LETTER}])`,
  'i',
);
/** "Spend <figure> …" opening its clause (after an optional "Bank:" prefix). */
const NOTICE_PROMO_SPEND_LEAD_RE =
  /^\s*(?:[^\s:][^:\n]{0,40}:\s*)?(?:spend|shop\s+for)\s+(?:(?:a\s+)?(?:minimum\s+of|over|more\s+than|at\s+least|only|just)\s+)?$/i;
const NOTICE_REWARD_RE = /\b(?:earn|get|win|receive|enjoy|unlock|collect)\b/i;
/** Arabic offer: an offer verb in the clause and a "more than" threshold on the figure. */
const NOTICE_PROMO_AR_VERB_RE = new RegExp(`(?<![${AR_LETTER}])(?:احصل|اكسب|اربح|استمتع|تمتع)(?![${AR_LETTER}])`);
const NOTICE_THRESHOLD_LEAD_AR_RE = new RegExp(
  `(?:(?<![${AR_LETTER}])ب?(?:اكثر|اعلي)\\s+من|بما\\s+يزيد\\s+عن)\\s*(?:${NOTICE_CURRENCY}\\.?\\s*)?$`,
);
/** Any word that says money moved; a balance-only body must have none. */
// Statement / due / minimum words make it an obligation (card statement, bill
// due), which its own branches read; never a pure balance notice.
const NOTICE_MOVEMENT_WORD_RE = new RegExp(
  String.raw`\b(?:spent|debited|deducted|credited|charged|withdrawn|withdrawal|transferred|transfer|paid|payment|purchased?|refund(?:ed)?|deposit(?:ed)?|received|sent|reversed|statement|due|minimum|overdue|recharged|topped[ -]up|cash[ -]?(?:out|in)|send\s+money|(?:cr|dr|debit|credit)\s*amt(?=\s*:))\b` +
    `|(?:خصم|شراء|سحب|ايداع|تحويل|حواله|استرداد|استرجاع|دفع|سداد|اضافه|ارجاع|مستحق|كشف|(?:ال)?حد\\s+(?:ال)?ادني)`,
  'i',
);
// First-person chat a bank never writes: an interjection opening the message,
// or an Arabic ask addressed to the reader ("حوّل لي نصيبك", "… وصلتك؟").
/**
 * ROUND-3 LAB SHAPES (each read on the principal clause or as a closing line):
 *   - a STATUS LINE after a completed-looking alert: "\nPENDING", "\nStatus:
 *     failed", "\nقيد المعالجة", "\nلم تتم العملية", "\nهل قمت بهذه العملية؟
 *     أرسل نعم", "\nTap to accept this payment";
 *   - a STATUS WORD glued to the payee name: "… لدى TALABAT ملغاة", "… at NOON
 *     PRE-AUTH". English needs the capitalised word to END the name ("PENDING
 *     GOODS LTD" is a shop). Not "REVERSED" (the compact "ATM WDL … REVERSED"
 *     alert IS the reversal posting) and not "PENDING" (a real descriptor reads
 *     "Dott PENDING, Dubai");
 *   - a THRESHOLD in place of the amount: "charged more than AED 500.00",
 *     "تم خصم أكثر من 500.00 ريال";
 *   - a LOOKALIKE-DOMAIN lure: "Verify at secure-bank.app", "للتحقق ادخل على
 *     bank-secure.com" — a bank never asks to verify a charge through a link.
 */
const NOTICE_STATUS_LINE_RE = new RegExp(
  String.raw`(?:\n|[.!][ \t]+)[ \t]*(?:PENDING|DECLINED|FAILED|CANCELL?ED|REJECTED|REVERSED|UNSUCCESSFUL|ON\s+HOLD|NOT\s+COMPLETED|PRE-AUTH)[ \t.!]*(?:[ \t][-–|][ \t][^\n]{1,30})?[^A-Za-z0-9؀-ۿ\n]{0,8}(?:\n[ \t]*[Xx*•·]{2,}\d{2,4}[ \t]*)?$|\n[ \t]*please\s+(?:verify|confirm)\s+this\s+(?:payment|transaction|purchase|transfer)\b[^\n]*$|\n[ \t]*status\s*:\s*(?:failed|declined|pending|rejected|cancell?ed)[ \t.!]*$|\n[ \t]*tap\s+to\s+accept\b` +
    String.raw`|\n[ \t]*was\s+this\s+(?:you|yours)\s*[?？]\s*reply\s+(?:with\s+)?["']?(?:yes|y)\b[^\n]*$` +
    `|\\n[ \\t]*(?:مرفوضه|مرفوض|ملغاه|ملغي|معلقه|قيد\\s+(?:المعالجه|الانتظار)|(?:لم|ما)\\s+(?:تتم|يتم|تم)(?:\\s+(?:ال)?(?:عمليه|خصم))?(?:\\s+(?:ال)?مبلغ)?|غير\\s+ناجح(?:ه)?|فشلت?(?:\\s+(?:ال)?عمليه)?)[ \\t.!]*$` +
    `|\\n[ \\t]*هل\\s+(?:قمت|اجريت)\\s+بهذه\\s+العمليه\\s*[?？؟]\\s*(?:ارسل\\s+(?:نعم|1)[^\\n]*)?$`,
  'i',
);
/** Case-SENSITIVE: a capitalised status word that ends the payee name. */
const NOTICE_STATUS_WORD_EN_RE =
  /\b(?:(?<!\d[ \t\u00a0]{0,3})REVERSED|DECLINED|FAILED|CANCELL?ED|REJECTED|ON\s+HOLD|NOT\s+COMPLETED|PRE-AUTH)(?=[ \t]*(?:$|[\n.,;·|])|[ \t]+(?:[oO][nN]|[wW][iI][tT][hH]|[uU][sS][iI][nN][gG]|[vV][iI][aA]|[wW][aA][sS]|[wW][eE][rR][eE]|[hH][aA][sS]|[hH][aA][vV][eE]|[iI][sS]|[pP][aA][iI][dD]|[pP][oO][sS][tT][eE][dD]|[cC][hH][aA][rR][gG][eE][dD]|[sS][eE][nN][tT]|[rR][eE][fF][uU][nN][dD][eE][dD]|[cC][rR][eE][dD][iI][tT][eE][dD]|[dD][eE][bB][iI][tT][eE][dD]|[aA][uU][tT][hH]|[rR][eE][fF]|[rR][eE][fF][eE][rR][eE][nN][cC][eE]|[aA][pP][pP][rR][oO][vV][aA][lL]|[mM][aA][dD][eE]|[aA][vV][aA][iI][lL][aA][bB][lL][eE]|[yY][oO][uU][rR]|[bB][aA][lL]|[bB][aA][lL][aA][nN][cC][eE]|[dD][eE][bB][iI][tT]|[cC][aA][rR][dD]|[aA][vV][lL])\b)/;
/** Title case only where the status ENDS the payee: "… Blue Heron Cafe Pre-auth", "… Garcia Pre-auth. Avl …". */
const NOTICE_STATUS_WORD_TITLE_RE = /\b(?:(?<!\d[ \t\u00a0]{0,3})Reversed|Declined|Failed|Cancell?ed|Rejected|On\s+Hold|Not\s+Completed|Pre-[Aa]uth)(?=[ \t]*(?:$|[\n.,;·|])|[ \t]+[Oo][Nn][ \t]+\d)/;
const NOTICE_STATUS_WORD_AR_RE = new RegExp(`(?<![${AR_LETTER}])(?:ملغاه|ملغيه|معلقه|مرفوضه)(?![${AR_LETTER}])`);
const NOTICE_THRESHOLD_LEAD_RE = new RegExp(
  String.raw`\b(?:more\s+than|above|over|exceeding|in\s+excess\s+of)\s*(?:${NOTICE_CURRENCY}\.?\s*)?$` +
    `|(?<![${AR_LETTER}])ب?(?:اكثر|اعلي)\\s+من\\s*(?:${NOTICE_CURRENCY}\\.?\\s*)?$`,
  'i',
);
// A hyphenated host ("bank-secure.com", "secure-bank.app") or a throwaway TLD
// ("….info", "….app", "….net"): a bank footer naming its own plain domain
// ("Verify on www.samplebank.com") is not a lure.
const LOOKALIKE_DOMAIN = String.raw`(?:https?:\/\/)?(?:www\.)?(?:[\w]+(?:\.[\w]+)*-[\w-]*(?:\.[\w-]+)+|[\w-]+(?:\.[\w-]+)*\.(?:info|xyz|top|click|ru|biz|tk|zip)(?![\w.]))`;
const NOTICE_LOOKALIKE_LURE_RE = new RegExp(
  String.raw`\b(?:verify|confirm|secure\s+your\s+(?:card|account))\b[^\n]{0,24}?(?:\bat\b|\bon\b|\bvia\b|:)\s*${LOOKALIKE_DOMAIN}` +
    `|(?<![${AR_LETTER}])(?:للتحقق|للتاكيد|لتحديث\\s+بياناتك)\\s+(?:ادخل|اضغط|زر|توجه)\\s+(?:علي|الي)\\s+${LOOKALIKE_DOMAIN}`,
  'i',
);
/** A call-back ask: from an unregistered sender (phone, e-mail) it is the lure itself. */
const NOTICE_CALL_BACK_RE = new RegExp(
  String.raw`\b(?:call|ring|reach\s+us\s+at|contact)\b[^\n]{0,30}?\+?\d[\d\s.-]{6,}` +
    `|(?<![${AR_LETTER}])اتصل[^\\n]{0,30}?\\+?\\d[\\d\\s.-]{6,}`,
  'i',
);
/** A sender a bank never uses: a phone number or an e-mail address. */
const UNREGISTERED_SENDER_RE = /^\s*\+?\d[\d\s-]{6,}\s*$|@/;
/** A call-back ask from a phone/e-mail sender. Exported for the launch semantic fallback. */
export function isUnregisteredCallBack(message: string, sender?: string): boolean {
  return !!sender && UNREGISTERED_SENDER_RE.test(sender) &&
    NOTICE_CALL_BACK_RE.test(foldOrthography(stripInvisible(message)));
}

const NOTICE_CHAT_RE = new RegExp(
  String.raw`^\s*(?:[^\s:][^:\n]{0,30}:\s*)?(?:lol|lmao|haha+|hehe+|omg|bro|dude)\b` +
    `|(?<![${AR_LETTER}])(?:حول|حولي|ارسل|ارسلي|رجع)\\s+لي(?![${AR_LETTER}])|(?<![${AR_LETTER}])نصيبك(?![${AR_LETTER}])|(?<![${AR_LETTER}])وصلتك\\s*[؟?]`,
  'i',
);
// "تذكير: فاتورة SALARY BAR بمبلغ 250.00 ريال مستحقة في …" — a bill reminder;
// the biller's name made it SALARY income. Arabic only: the English reminder
// family keeps its billDue reading elsewhere.
const NOTICE_AR_REMINDER_RE = new RegExp(
  `^\\s*(?:[^\\n:]{0,30}:\\s*)?تذكير\\s*:[\\s\\S]*(?<![${AR_LETTER}])(?:ال)?(?:مستحق|مستحقه|تستحق|يستحق)(?![${AR_LETTER}])`,
);

/**
 * ROUND-2 SHAPES, read on the same principal clause. Each names, in the
 * figure's own clause, why the figure did not (or not yet) move:
 *   - hedged:    "Your card may have been used for AED X at Y", "might have
 *                been charged", "It looks like X may have been spent",
 *                "ربما تم استخدام بطاقتك …", "قد يكون تم خصم X";
 *   - question (glued): "… has been used for AED X at Y, didn't make this?",
 *                "… or was it not you?", "…، ألست أنت؟", "…، أم لم تكن أنت؟" —
 *                the challenge is glued (comma / "or" / "أم") to the movement
 *                clause itself; a separate "Not you? Call …" sentence is not;
 *   - example:   an "Example:" / "For example," / "Sample alert." heading
 *                before the figure, "مثال:" / "على سبيل المثال";
 *   - limit:     "ATM withdrawal of AED X limit reached for today",
 *                "Contactless payments of up to X are available", "سحب نقدي
 *                حتى X: تم بلوغ الحد اليومي" — and no completed verb;
 *   - hold:      "may appear on your card", "requires approval", "for card
 *                verification", "بانتظار موافقتك", "خاضعة للتسوية النهائية";
 *   - returned:  "payment of X at Y was returned", "bounced back", "was sent
 *                back", "reported as fraud", "ارتدت حوالتك", "كعملية احتيال"
 *                (never "returned TO your card", which is a refund);
 *   - unclaimed: "Enroll to receive it", "Accept within 7 days", "Accept
 *                it?", "هل تقبله؟", "سجّل لاستلامه";
 *   - not-yet:   "is being sent", "has not arrived yet", "جارٍ إرسال",
 *                "لم تصل … بعد".
 */
const NOTICE_HEDGE_RE = new RegExp(
  String.raw`\b(?:may|might|could)\s+(?:have\s+)?been\s+(?:used|charged|debited|deducted|spent|made|paid|taken|withdrawn)\b|\bappears?\s+to\s+have\s+been\b|\bit\s+(?:seems|appears|looks\s+like)\b|\bseems\s+like\b|\bpossibly\s+(?:been\s+)?(?:charged|debited|deducted|used|paid|spent)\b` +
    `|(?<![${AR_LETTER}])(?:ربما|قد\\s+يكون|قد\\s+(?:يتم|تتم)\\s+(?:ال)?(?:خصم|سحب|تحويل|دفع|سداد|اقتطاع)|يحتمل(?:\\s+ان(?:ه|ها)?)?|من\\s+المحتمل\\s+ان(?:ه|ها)?|يبدو(?:\\s+ان(?:ه|ها)?)?)(?![${AR_LETTER}])`,
  'i',
);
/** "Possible transaction: AED X at …" heading. */
const NOTICE_POSSIBLE_HEAD_RE =
  /^\W*(?:[^\s:][^:\n]{0,30}:\s*)?possible\s+(?:transaction|charge|purchase|payment|debit)\s*:/i;
/** The figure's clause ends in a challenge glued to it; tested on the text after the figure. */
const NOTICE_GLUED_QUESTION_RE = new RegExp(
  String.raw`(?:,|-|–|\bor\b)\s*(?:was\s+(?:this|it)\s+(?:you|yours)|(?:you\s+)?didn['’]t\s+(?:you\s+)?make\s+(?:this|it)|did\s+you\s+not\s+make\s+(?:this|it)|was\s+(?:it|this)\s+not\s+you|wasn['’]t\s+(?:it|this)\s+you|really\s+not\s+you)\s*$` +
    `|(?:,|(?<![${AR_LETTER}])ام)\\s*(?:الست\\s+انت|لم\\s+تكن\\s+انت|لم\\s+تقم\\s+بها)\\s*$`,
  'i',
);
// Tested on the body's opening and on the money clause's lead only: a promo
// line ("Use code e.g. SAVE10") above a real purchase is not a heading.
const NOTICE_EXAMPLE_RE = new RegExp(
  // A label-only head counts too ("Example\n", "Sample alert\n", "مثال\n"),
  // and "e.g." opening the body.
  String.raw`^\W*(?:[^\s:][^:\n]{0,30}:\s*|[^\s:][^:\n]{0,30}\n\s*)?(?:for\s+example|example|sample(?:\s+(?:alert|message|notification|sms))?)\s*(?:[:.,–|-]|\n|$)|^\W*e\.g\.` +
    String.raw`|(?:^|[\n.!|–][ \t]{0,3})(?:[^\s:][^:\n]{0,30}:[ \t]{0,3})?sample\s+(?:alert|message|notification|sms)[ \t]{0,3}(?:[.:!]|\n|$)` +
    String.raw`|^\W*(?:[^\s:][^:\n]{0,30}:\s*)?(?:for\s+instance|e\.?g\.?)\s*[:,]` +
    `|^\\W*(?:[^\\s:][^:\\n]{0,30}:\\s*|[^\\s:][^:\\n]{0,30}\\n\\s*)?(?:(?:مثال|مثلا|نموذج)\\s*(?::|\\n|,|–|-|\\||$)|علي\\s+سبيل\\s+المثال)` +
    `|^\\W*(?:[^\\s:][^:\\n]{0,30}:\\s*)?(?:شكل|نموذج)\\s+(?:ال)?رساله(?:\\s+(?:ال)?جديده)?\\s*:`,
  'i',
);
/** "Avl bal … Example: A charge of …": an example label BEFORE the figure (a later "Example: pay with Apple Pay" is a promo). */
const NOTICE_EXAMPLE_BEFORE_RE = /(?:^|[\n.!|–])[ \t]{0,3}(?:for\s+example|example)[ \t]{0,3}:/i;
/** "Here is an example of our new alert: …" anywhere before the figure. */
const NOTICE_EXAMPLE_OF_RE =
  /\b(?:an?|the|our)\s+(?:sample|example)\s+of\s+(?:our|the|a|your)\s+(?:new\s+)?(?:alert|message|notification|sms)s?\b/i;
const NOTICE_LIMIT_EN_RE =
  /\blimit\s+(?:reached|applies|exceeded|has\s+been\s+(?:reached|exceeded))\b|\b(?:daily|monthly|weekly|spending)\s+limit\b|\b(?:are|is)\s+available\s+with\b/i;
/** "within your (daily) limit": inside the limit, not a limit notice. */
const NOTICE_WITHIN_LIMIT_RE = /\bwithin\s+(?:your|the|ur)\s+(?:[\w-]+\s+){0,3}?limits?\b/gi;
const NOTICE_UP_TO_LEAD_RE = new RegExp(
  String.raw`\bup\s+to\s*(?:${NOTICE_CURRENCY}\.?\s*)?$|(?<![${AR_LETTER}])حتي\s*(?:${NOTICE_CURRENCY}\.?\s*)?$`,
  'i',
);
/** A completed movement verb in the figure's clause: a limit notice has none. */
const NOTICE_DONE_VERB_RE = new RegExp(
  String.raw`\b(?:was|were|has\s+been|have\s+been)\s+(?:successfully\s+)?(?:used|debited|charged|deducted|spent|withdrawn|made|paid|transferred|credited)\b|\b(?:spent|debited|deducted|withdrawn|purchased)\b` +
    `|(?<![${AR_LETTER}])و?تم\\s+(?:ال)?(?:خصم|شراء|سحب|دفع|تحويل|سداد|استخدام)`,
  'i',
);
const NOTICE_HOLD_RE = new RegExp(
  String.raw`\b(?:requires?|needs?|awaiting|waiting\s+for)\s+(?:your\s+)?(?:approval|authori[sz]ation|confirmation)\b|\bmay\s+appear\s+on\s+your\s+(?:[\w&-]+\s+){0,3}?(?:card|account|a\/c|debit|credit)\b|\bfor\s+card\s+verification\b|\bsubject\s+to\s+final\s+settlement\b` +
    `|(?<![${AR_LETTER}])بانتظار\\s+(?:موافقتك|الموافقه|التاكيد|تاكيدك)|(?<![${AR_LETTER}])قيد\\s+الموافقه|(?<![${AR_LETTER}])خاضعه\\s+للتسويه`,
  'i',
);
/** An approval whose posting the bank says comes later (body-wide, beside an "approved" clause). */
const NOTICE_POSTS_LATER_RE = new RegExp(
  String.raw`\bfinal\s+amount\s+(?:will|may)\s+be\s+updated\b|\b(?:it|this(?:\s+(?:transaction|purchase|charge|payment))?)\s+(?:may|can|could)\s+take\s+(?:up\s+to\s+)?\d+(?:\s*-\s*\d+)?\s+(?:business\s+|working\s+)?days?\s+to\s+(?:post|reflect|appear)\b` +
    `|(?<![${AR_LETTER}])يستغرق\\s+قيدها`,
  'i',
);
const NOTICE_APPROVED_RE = new RegExp(String.raw`\b(?:was|has\s+been)\s+approved\b|(?<![${AR_LETTER}])تمت\s+الموافقه`, 'i');
const NOTICE_RETURNED_RE = new RegExp(
  String.raw`\b(?:was|has\s+been|were|have\s+been)\s+(?:returned|bounced(?:\s+back)?|sent\s+back)\b(?!\s+(?:back\s+)?(?:to|into|onto)\s+(?:your\s+)?(?:[\w&'-]+\s+){0,4}(?:card|account|a\/c|wallet))|\bbounced\s+back\b|\breported\s+as\s+(?:fraud|fraudulent)\b` +
    `|(?<![${AR_LETTER}])ارتدت(?![${AR_LETTER}])|(?<![${AR_LETTER}])كعمليه\\s+احتيال|(?<![${AR_LETTER}])تم\\s+الابلاغ\\s+عن`,
  'i',
);
/** A refund stated in the clause: "returned" there is the money coming back. */
const NOTICE_REFUND_WORD_RE = new RegExp(
  String.raw`\b(?:refund(?:ed)?|credited|reversed|reversal)\b|(?<![${AR_LETTER}])(?:استرداد|مسترد|استرجاع)(?![${AR_LETTER}])`,
  'i',
);
/** What to do after a fraud question: "… didn't make this? Call 600 …". */
const NOTICE_FOOTER_ACTION_RE = new RegExp(
  String.raw`^\s*(?:please\s+)?(?:call|contact|block|report|dial|visit)\b|^\s*(?:(?:ف|و)?اتصل|للابلاغ|يرجي\s+الاتصال)(?![${AR_LETTER}])`,
  'i',
);
/** Anywhere in the body: the money was sent back to its sender. */
const NOTICE_RETURNED_TO_SENDER_RE = /\breturned\s+to\s+(?:the\s+)?sender\b/i;
const NOTICE_UNCLAIMED_RE = new RegExp(
  String.raw`\b(?:enrol+|register|sign\s+up|join)\s+(?:now\s+)?to\s+(?:receive|claim|accept|collect|get)\s+(?:it|them|this|the\s+(?:money|payment|transfer|funds|amount)|your\s+(?:money|payment|transfer|funds))\b|\baccept\s+(?:it|them|this|the\s+(?:money|payment|transfer))\s*\?|\baccept\s+(?:it\s+)?within\s+\d+\s+days?\b|\bwaiting\s+for\s+you\s+to\s+(?:enrol+|accept|register|sign\s+up)\b` +
    `|(?<![${AR_LETTER}])هل\\s+تقبل(?:ه|ها)?(?![${AR_LETTER}])|(?<![${AR_LETTER}])لاستلام(?:ه|ها)(?![${AR_LETTER}])`,
  'i',
);
/** Money a person SENT the reader: the only clause an unclaimed notice opens with. */
const NOTICE_P2P_IN_RE = new RegExp(
  String.raw`\b(?:you\s+(?:have\s+|['’]ve\s+)?received|(?:sent|transferred|paid)\s+you)\b|(?<![${AR_LETTER}])ارسل\s+(?:لك|لكم)(?![${AR_LETTER}])`,
  'i',
);
const NOTICE_RENEWAL_RE = /\brenews\s+(?:tomorrow|today|on)\b|\bwill\s+(?:be\s+)?renew(?:ed)?\b|\bfree\s+trial\s+ends\b|\bis\s+coming\s+up\b/i;
/** Body-wide: the bank says this transaction is still being processed. */
const NOTICE_UNDER_PROCESS_RE =
  /\b(?:the\s+|this\s+|your\s+)?(?:transaction|payment|transfer|purchase)\s+is\s+(?:still\s+)?(?:under\s+process(?:ing)?|in\s+process|being\s+processed)\b/i;
const NOTICE_NOT_YET_RE = new RegExp(
  String.raw`\bwill\s+be\s+(?:approved|authori[sz]ed|confirmed)\b|\b(?:refund|payment|transfer|transaction|credit)\s+pending\b|\b(?:is|are)\s+being\s+(?:sent|processed|transferred|paid)\b|\b(?:has|have)\s+not\s+(?:yet\s+)?(?:arrived|reached)\b|\bnot\s+(?:yet\s+)?arrived\b|\bwill\s+be\s+taken\b` +
    `|(?<![${AR_LETTER}])جار(?:ي)?\\s+(?:ارسال|تحويل|تنفيذ|معالجه)(?![${AR_LETTER}])|(?<![${AR_LETTER}])لم\\s+(?:تصل|يصل)(?![${AR_LETTER}])`,
  'i',
);

export type MoneyNoticeKind =
  | 'status'
  | 'threshold'
  | 'lure'
  | 'unproven-direction'
  | 'hedged'
  | 'example'
  | 'limit'
  | 'hold'
  | 'returned'
  | 'unclaimed'
  | 'not-yet'
  | 'negated'
  | 'question'
  | 'request'
  | 'conditional'
  | 'promotion'
  | 'balance-only'
  | 'personal-chat'
  | 'reminder';

// A trailing "REVERSED" status on money the user RECEIVED: the credit was taken
// back, so the refund reading (money in) is the wrong direction. Review. A
// sentence ("salary credit … has been reversed") is read below, as before. An
// explicit return of money to the user ("reversed to your card", a refund,
// "credited back") keeps its reading.
const TRAILING_REVERSAL_MARK_RE = /(?<!\b(?:been|was|were|is|are|purchase|pos|atm|txn|transaction|payment|withdrawal|charge|debit|wdl|dr)\s{1,3})\breversed[\s.!]*$/i;
const NOTICE_INCOMING_STATED_RE = new RegExp(
  String.raw`\byou\s+(?:have\s+|['’]ve\s+)?received\b|\bsent\s+you\b` +
    String.raw`|\bincoming\s+(?:payment|transfer|remittance)\b|\bsalary\b|(?<![${AR_LETTER}])استلمت(?![${AR_LETTER}])`,
  'i');
const NOTICE_RETURNED_TO_USER_RE =
  /\brefund|\bcredited\s+back\b|\bre-?credited\b|\breturned\s+to\s+your\b|\breversed\s+(?:to|into)\s+your\b|\breversal\s+of\b/i;

/** A bank prefix joined by a dash or bar ("Emirates NBD – …", "ADCB | …") reads as "Emirates NBD: …". */
const NOTICE_PREFIX_CONNECTOR_RE = /^(\W{0,4}[^\s:\n][^:\n]{0,30}?)[ \t]+[–—|-][ \t]+/;
/** "Top up your balance to complete this payment": the payment has not gone through. */
/** "Your reversal request for AED 75.00 … has been received": a request, nothing moved yet. */
const NOTICE_REVERSAL_REQUEST_RE = /\b(?:reversal|refund|dispute|chargeback)\s+request\b(?:[^.\n]|\.(?=\d)){0,80}?\b(?:has\s+been\s+|was\s+|is\s+)?(?:received|registered|logged|submitted|raised)\b/i;
/**
 * "Reversal of AED 40.00 is under process", "عكس مبلغ 40.00 درهم قيد المعالجة": the refund or reversal that the figure's own
 * clause states is still under way, so nothing has arrived (Android RC 396 F2, App QA Lead corpus N06). Read on the core
 * clause only, like NOTICE_NOT_YET_RE: a side note beside a debit ("… debited … . The refund is being processed.") leaves
 * the debit to post.
 */
const NOTICE_REFUND_IN_PROCESS_RE = new RegExp(
  String.raw`\b(?:refund|reversal)s?\b(?:[^.\n;]|\.(?=\d)|;(?=\s*status\b)){0,80}?(?:${EN_IN_PROCESS_LEAD}${EN_IN_PROCESS_STATUS}|${EN_IN_PROCESS_REQUESTED})` +
    // "… - reversal pending", "refund awaited": the status right after the noun (Change Reviewer a3da9de8).
    String.raw`|\b(?:refund|reversal)s?\s+(?:pending|awaited|on\s+hold)\b` +
    `|(?<![${AR_LETTER}])(?:عكس|استرداد|استرجاع|ارجاع|اعاده)(?![${AR_LETTER}])(?:[^.\\n؟!،؛;]|\\.(?=\\d)){0,80}?${AR_IN_PROCESS_STATUS}`,
  'i',
);
/** The refund or reversal noun, which must come before the figure for the clause to be about this money. */
const NOTICE_REFUND_NOUN_RE = new RegExp(`\\b(?:refund|reversal)s?\\b|(?<![${AR_LETTER}])(?:عكس|استرداد|استرجاع|ارجاع|اعاده)(?![${AR_LETTER}])`, 'i');
/** A completed refund or reversal credit in the same clause ("… which was pending, has now been credited …", "تم استرداد …"). */
const NOTICE_REFUND_COMPLETED_RE = new RegExp(
  String.raw`\b(?:has|have|had)\s+(?:(?:now|already|just)\s+)?been\s+(?:(?:successfully|fully|now)\s+)?(?:credited|refunded|reversed|returned|deposited)\b` +
    String.raw`|\b(?:was|were)\s+(?:(?:successfully|fully|now)\s+)?(?:credited|refunded|reversed|returned|deposited)\b` +
    String.raw`|\band\s+(?:has\s+been\s+|was\s+)?(?:credited|refunded|reversed|returned|deposited)\s+(?:back\s+)?(?:to|into)\b` +
    `|(?<![${AR_LETTER}])تم\\s+(?:عكس|استرداد|استرجاع|ارجاع|ايداع|اضافه|اعاده)(?![${AR_LETTER}])`,
  'i',
);
/**
 * A telegraphic completed credit ("Reversal of AED 40.00 credited to your card …"), not under a modal or a condition; it
 * counts only before the in-process status ("…, your other reversal is under process"), never after it ("… is pending,
 * amount credited to your card upon approval") (Reviewer 1fce73a5).
 */
const NOTICE_REFUND_TELEGRAPHIC_CREDIT_RE =
  /(?<!\b(?:be|being|once|when|if|after|until|unless)\s+)\b(?:credited|refunded|reversed|returned|processed|deposited)\s+(?:back\s+)?(?:to|into)\s+your\b/i;
/** Remove only amount-free request sentences beside a separately stated movement. */
export function withoutUncompletedRequestNotes(message: string): string {
  if (!/request|طلب|claim|application|dispute/i.test(message) || hasActionableRefundRequest(message)) return message;
  const ends = [...message.matchAll(/[.!?](?=\s|$)|[;؛]|\n/g)].map(m => m.index! + m[0].length);
  ends.push(message.length);
  let start = 0;
  const parts = ends.map(end => { const part = { start, end, text: message.slice(start, end) }; start = end; return part; });
  const control = (text: string) => foldOrthography(stripInvisible(text));
  const independent = parts.some(p => creditAmounts(control(p.text)).length > 0 && !isUncompletedRefundRequest(p.text) && !isHistoricalCreditClaim(p.text) &&
    (CREDIT_SETTLEMENT_DEBIT_RE.test(control(p.text)) || NOTICE_REFUND_COMPLETED_RE.test(control(p.text))));
  if (!independent) return message;
  let out = message;
  for (const p of parts) if (isUncompletedRefundRequest(p.text) && !CREDIT_SETTLEMENT_DEBIT_RE.test(control(p.text))) {
    out = out.slice(0, p.start) + ' '.repeat(p.end - p.start) + out.slice(p.end);
  }
  return out;
}
function hasActionableRefundRequest(message: string): boolean {
  return isUncompletedRefundRequest(message) && /https?:\/\/|www\./i.test(message) &&
    /\b(?:click|tap|verify|confirm|update)\b|اضغط|تحقق|تاكيد|تأكيد/i.test(message);
}
/** A request records intent. Only a separate, completed money verb can establish a credit. */
function isUncompletedRefundRequest(text: string): boolean {
  return (isRefundRequest(text) || /\b(?:your|the)\s+dispute\b/iu.test(text) && hasPendingCreditStatus(text)) && !NOTICE_REFUND_COMPLETED_RE.test(normalizeCreditText(text).replace(/\|/g, ' '));
}
/** The text says a refund or reversal is still in process and states no completed credit for it. */
function refundInProcessUncompleted(text: string): boolean {
  const status = NOTICE_REFUND_IN_PROCESS_RE.exec(text);
  return status !== null && !NOTICE_REFUND_COMPLETED_RE.test(text) &&
    !NOTICE_REFUND_TELEGRAPHIC_CREDIT_RE.test(text.slice(0, status.index + status[0].length));
}
/** A ";"/"،" that ends a clause, not one that only introduces its status ("Reversal of AED 40.00; status: under process"). */
const NOTICE_CLAUSE_STOP_RE = /[;؛،](?!\s*status\b)/i;
/**
 * The figure's clause, up to the first ";" or "،" after the figure, says this refund or reversal is still in process. The
 * noun comes before the figure ("Reversal of AED 40.00 …") or right after it ("AED 40.00 refund is under process", Reviewer
 * 696b9c8f), so a debit clause that only mentions another refund keeps its debit.
 */
function refundInProcessClause(core: string, lead: string, figure: string): boolean {
  const stop = core.slice(lead.length).search(NOTICE_CLAUSE_STOP_RE);
  const head = stop < 0 ? core : core.slice(0, lead.length + stop);
  const nounFirst = NOTICE_REFUND_NOUN_RE.test(lead) || /^\s*(?:refund|reversal)s?\b/i.test(core.slice(lead.length + figure.length));
  return nounFirst && refundInProcessUncompleted(head);
}
/**
 * The body with every sentence (or ";"/"،" part) that says a refund or reversal is still in process, and states no completed
 * credit, blanked, and "reversal fee/charge" blanked: neither can make the message a reversal ("Purchase of AED 40.00 at
 * NOON. Reversal of AED 40.00 is under process." is the purchase; "… debited … for a reversal fee." is a debit). RC 396 F2.
 */
function withoutInProcessRefundSentences(body: string): string {
  let out = body.replace(/\breversal\s+(?:fees?|charges?)\b/gi, (fee) => ' '.repeat(fee.length));
  let start = 0;
  for (const end of [...[...body.matchAll(/[.!?](?=\s|$)|[;؛،](?!\s*status\b)|\n/gi)].map((match) => match.index! + match[0].length), body.length]) {
    const text = body.slice(start, end);
    if (end > start && (isUncompletedRefundRequest(text) || refundInProcessUncompleted(text))) {
      out = out.slice(0, start) + ' '.repeat(end - start) + out.slice(end);
    }
    start = Math.max(start, end);
  }
  return out;
}
const NOTICE_TOP_UP_RE = /\btop\s+up\s+(?:your\s+)?\w+\s+to\s+complete\b|^\W{0,4}(?:[^\s:][^:\n]{0,30}:\s*)?pending\s*(?::|(?:purchase|transaction|payment|charge|transfer|debit|withdrawal)\b)/i;
/**
 * A status standing as its OWN segment anywhere in the alert — a line, or the
 * part after " | " — with at most a bank suffix, a reference or an emoji
 * beside it: "ما تم خصم المبلغ", "لن يتم خصم المبلغ - Al Rajhi", "Please verify
 * this payment", "DECLINED ✅". Moved to the top, glued with a bar or followed
 * by "Ref: 1234", it still says the movement did not happen.
 */
const NOTICE_STATUS_SEGMENT_RE = new RegExp(
  String.raw`(?:^|\n|\||\s[–—]\s|\s-{1,2}[ \t]*|[(\[]\s*)[ \t]*(?:` +
    `(?:ما|لم|لن)\\s+(?:تم|تمت|يتم|تتم|تكتمل)(?:\\s+(?:ال)?(?:خصم|عمليه|تنفيذ|سداد|تحويل|دفع))?(?:\\s+(?:ال)?مبلغ)?` +
    `|غير\\s+ناجح(?:ه)?|مرفوض(?:ه)?|ملغ(?:ي|اه)|فشلت?(?:\\s+(?:ال)?عمليه)?|قيد\\s+(?:ال)?(?:معالجه|انتظار|تنفيذ)` +
    `|تعذر\\s+(?:ال)?(?:اتمام|تنفيذ|خصم)(?:\\s+(?:ال)?(?:عمليه|مبلغ))?|قد\\s+(?:يتم|تتم)\\s+(?:ال)?خصم(?:\\s+(?:ال)?مبلغ)?` +
    `|هل\\s+(?:تؤكد|توكد)\\s+(?:هذه\\s+)?(?:ال)?عمليه\\s*[?？؟]?|(?:يرجي|الرجاء)\\s+(?:ال)?تاكيد\\s+(?:ال)?عمليه(?:\\s+بالرد\\s+بنعم)?` +
    String.raw`|please\s+verify\s+this\s+(?:payment|transaction|purchase|transfer)|tap\s+to\s+accept(?:\s+this\s+(?:payment|transfer))?` +
    String.raw`|(?:could(?:n['’]?t|\s+not)|can(?:not|['’]t))\s+be\s+(?:completed|processed|approved)` +
    `|تم\\s+عكس(?:ها|ه)?(?:\\s+(?:ال)?(?:حواله|عمليه|مبلغ))?` +
    String.raw`|pending(?:\s+(?:approval|authori[sz]ation|confirmation))?|declined|failed|cancell?ed|rejected|reversed|unsuccessful|not\s+completed|on\s+hold)` +
    String.raw`[ \t.!]*(?:[ \t]+[-–][ \t]+[^\n|]{1,30}|[ \t]+(?:ref(?:erence)?|رقم\s+المرجع)(?:\s*(?:no\.?|number|#))?\s*[:.]?\s*[\w-]+)?[^A-Za-z0-9؀-ۿ\n|]{0,8}(?=\n|\||[)\]]|$)`,
  'i');
function moneyNoticeKindInBody(text: string): MoneyNoticeKind | null {
  if (hasActionableRefundRequest(text)) return 'request';
  const body = withoutUncompletedRequestNotes(text).replace(NOTICE_PREFIX_CONNECTOR_RE, '$1: ');
  // rc1's newer principal lifecycle reader understands wrapped refunds and
  // an explicit new settled clause after an earlier negation. Preserve that
  // proof instead of letting the older notice classifier veto it.
  if (/\brefund\b/i.test(body)) {
    const spans = [...body.matchAll(new RegExp(NOTICE_MONEY_RE.source, 'g'))]
      .map(match => ({ start: match.index!, end: match.index! + match[0].length }));
    const refund = principalRefundStatus(body, spans);
    if (refund === 'completed' || refund === 'paid-out') return null;
  }

  if (NOTICE_CHAT_RE.test(body)) return 'personal-chat';
  if (NOTICE_TOP_UP_RE.test(body) || (NOTICE_REVERSAL_REQUEST_RE.test(body) &&
    (!/\b(?:has\s+been|was|is)\s+(?:credited|refunded|deposited|returned)\b/i.test(body) ||
      /\b(?:once|when|after|until|will|shall)\b/i.test(body)))) return 'not-yet';
  if (TRAILING_REVERSAL_MARK_RE.test(body) && NOTICE_INCOMING_STATED_RE.test(body) &&
    !NOTICE_RETURNED_TO_USER_RE.test(body)) return 'unproven-direction';
  // SNB's "تصحيح سحب نقدي" (cash-withdrawal CORRECTION) is money coming back
  // only under its exact heading and with no withdrawal field of its own; a
  // "سحب نقدي" / "صراف:" line beneath it leaves the direction unproven, and
  // the semantic fallback must not rebuild it as a withdrawal either.
  if (AR_CASH_WITHDRAWAL_CORRECTION_ANY_RE.test(body) && (!AR_CASH_WITHDRAWAL_CORRECTION_HEADER_RE.test(body) ||
    AR_WITHDRAWAL_FIELD_RE.test(body.indexOf('\n') < 0 ? '' : body.slice(body.indexOf('\n') + 1)))) return 'unproven-direction';
  // Money "returned to your card/account" beside a debit, withdrawal, payment
  // or fee ("… في حسابك عن رسوم سحب نقدي", "… تم سحب مبلغ …") does not say
  // which way it went: Review, and no fee or debit branch may read it.
  if (AR_RETURNED_TO_OWN_RE.test(body) &&
    (AR_DEBIT_OR_PAYMENT_RE.test(body) || /(?<![ء-ي])(?:ال)?رسوم(?![ء-ي])/.test(body))) return 'unproven-direction';
  if (NOTICE_AR_REMINDER_RE.test(body) && !SETTLED_MOVEMENT_RE.test(body) && !AR_SETTLED_VERB_RE.test(body)) {
    return 'reminder';
  }
  const principal = principalMoneyClause(body);
  if (principal === null) return null;
  if (principal === 'balance-only') {
    return NOTICE_MOVEMENT_WORD_RE.test(body) ? null : 'balance-only';
  }
  const { clause, lead, mark } = principal;
  // "Your available balnace on your card … is AED X": an "available … is"
  // figure with no movement word anywhere is a balance, however it is spelt.
  if (!NOTICE_MOVEMENT_WORD_RE.test(body) && !/\b(?:after|txn|trx|transaction|using|used|spent)\b|(?<![ء-ي])(?:بعد|عمليه)(?![ء-ي])/i.test(body) &&
    /\bavail\w*|\bavl\b|متاح/i.test(lead)) return 'balance-only';
  // A fraud footer run into the same clause ("…on 12/10/2026, if this
  // transaction was not processed by you call …", "… في حال لم يتم الخصم من
  // قبلك اتصل") negates nothing about the figure: read the clause only up to
  // a condition opening after the figure.
  const tail = clause.slice(lead.length);
  const opener = NOTICE_LATER_CONDITION_RE.exec(tail);
  const core = opener ? clause.slice(0, lead.length + opener.index) : clause;
  if (NOTICE_NEGATED_EN_RE.test(core) || NOTICE_NEGATED_AR_RE.test(core) ||
    NOTICE_NOTHING_CHARGED_RE.test(core) || NOTICE_STATUS_FAILED_RE.test(body)) return 'negated';
  // Body-wide: a field list puts the payee (and its status word) on its own
  // line ("التاجر: NOON.COM ملغاة").
  const statusWord = NOTICE_STATUS_WORD_EN_RE.exec(body) ?? NOTICE_STATUS_WORD_TITLE_RE.exec(body);
  // "Order Cancelled" explains a refund; it never cancels the refund itself.
  const statusWordCounts = !!statusWord && !(/^cancel/i.test(statusWord[0]) && /\brefund/i.test(body)) &&
    // "Transaction REVERSED. AED 75.00 has been credited to your card": the reversal credit itself.
    !(/^reversed/i.test(statusWord[0]) && (/\brefund|\bcredited\s+(?:back\s+)?(?:to|into|in)\s+(?:your\s+)?(?:\w+\s+)?(?:card|account|a\/c)\b/i.test(body) ||
      /^\W{0,4}(?:[^\s:][^:\n]{0,30}:\s*)?(?:pos\s+)?(?:purchase|transaction|txn|trx)\b/i.test(body)));
  const segment = NOTICE_STATUS_SEGMENT_RE.exec(body);
  const segmentCounts = !!segment && !(/revers/i.test(segment[0]) && !INCOMING_MONEY_STATED_RE.test(body) && !reversedIncomingCredit(body) &&
    /\bcredited\s+(?:back\s+)?(?:to|into|in)\s+(?:your\s+)?(?:\w+\s+)?(?:card|account|a\/c)\b/i.test(body));
  if (NOTICE_STATUS_LINE_RE.test(body) || segmentCounts || statusWordCounts ||
    NOTICE_STATUS_WORD_AR_RE.test(body)) return 'status';
  if (NOTICE_LOOKALIKE_LURE_RE.test(body)) return 'lure';
  const asked = mark === '?' || mark === '؟' || mark === '？';
  // The question must ask about the figure: its interrogative opens before it.
  if (NOTICE_QUESTION_RE.test(lead) && (asked || NOTICE_REPLY_CHALLENGE_RE.test(body))) return 'question';
  // …or open the clause outright ("Did you make a AED X purchase at NOON"),
  // or stand as the alert's heading / closing line ("Was this you?").
  if (NOTICE_QUESTION_OPEN_RE.test(lead) || NOTICE_CHALLENGE_LINE_RE.test(body) ||
    NOTICE_SAME_LINE_CHALLENGE_RE.test(body)) return 'question';
  // A statement of the movement that itself ends in "?" ("تم إرجاع مبلغ …
  // إلى بطاقتك؟") asks; only the bank's "…, Not you?" footer phrase does not.
  if (asked && !NOTICE_FOOTER_QUESTION_TAIL_RE.test(tail) && !NOTICE_GLUED_QUESTION_RE.test(tail)) return 'question';
  // …or be glued onto the figure's own clause ("…, didn't make this?").
  // A "?" followed by what to DO about it ("…, didn't make this? Call …") is
  // the bank's fraud footer on a completed spend, not a question.
  if (asked && NOTICE_GLUED_QUESTION_RE.test(tail) &&
    (!NOTICE_FOOTER_ACTION_RE.test(principal.after.slice(1)) || /(?:الست|لم\s+تكن)\s+انت|لم\s+تقم\s+بها/.test(tail))) return 'question';
  if (NOTICE_EXAMPLE_RE.test(body) || NOTICE_EXAMPLE_RE.test(lead) || NOTICE_EXAMPLE_BEFORE_RE.test(principal.before) ||
    NOTICE_EXAMPLE_OF_RE.test(principal.before)) return 'example';
  if (NOTICE_HEDGE_RE.test(core) || NOTICE_POSSIBLE_HEAD_RE.test(body)) return 'hedged';
  if (NOTICE_HOLD_RE.test(clause) ||
    (NOTICE_APPROVED_RE.test(clause) && NOTICE_POSTS_LATER_RE.test(body))) return 'hold';
  if ((NOTICE_RETURNED_RE.test(core) || NOTICE_RETURNED_TO_SENDER_RE.test(body)) &&
    !NOTICE_REFUND_WORD_RE.test(clause)) return 'returned';
  // Money sent to the reader, with the ask to accept/enrol in this clause or
  // the next one: "You received X via Zelle. Enroll to receive it."
  // The ask may sit before the figure, after a blank line, or behind a bar.
  if (NOTICE_P2P_IN_RE.test(clause) &&
    NOTICE_UNCLAIMED_RE.test(principal.before.slice(-160) + ' ' + clause + ' ' + principal.after.slice(0, 160))) return 'unclaimed';
  if (NOTICE_NOT_YET_RE.test(core) || refundInProcessClause(core, lead, principal.figure) || NOTICE_UNDER_PROCESS_RE.test(body) ||
    NOTICE_STATUS_PENDING_RE.test(body)) return 'not-yet';
  // "A charge of QAR 701.46 at SPOTIFY renews tomorrow": an upcoming
  // renewal, unless the clause also says the charge was taken.
  if (NOTICE_RENEWAL_RE.test(core) && !NOTICE_DONE_VERB_RE.test(clause)) return 'not-yet';
  // A limit wording in the lead, or after the figure with no figure of its
  // own ("…, daily limit remaining AED 4,500.00" is a trailer, not this).
  const afterFigure = tail.slice(principal.figure.length);
  // "…within your daily limit" says the spend sat inside the limit; it is not
  // a limit notice (wave 3).
  const outsideWithinLimit = (text: string): string => text.replace(NOTICE_WITHIN_LIMIT_RE, ' ');
  const limitTail = NOTICE_MONEY_TEST_RE.test(afterFigure) ? '' : outsideWithinLimit(afterFigure);
  if (!NOTICE_DONE_VERB_RE.test(clause) &&
    (NOTICE_LIMIT_EN_RE.test(outsideWithinLimit(lead)) || NOTICE_LIMIT_EN_RE.test(limitTail) ||
      NOTICE_UP_TO_LEAD_RE.test(lead) && /\bavailable\b|حد/i.test(clause) ||
      /بلوغ\s+(?:ال)?حد|تجاوز\s+(?:ال)?حد/.test(limitTail))) return 'limit';
  if ((NOTICE_REQUEST_RE.test(clause) || NOTICE_REQUEST_HEAD_RE.test(body)) &&
    !NOTICE_REQUEST_DONE_RE.test(clause)) return 'request';
  if (NOTICE_CONDITIONAL_LEAD_RE.test(lead) || NOTICE_WHEN_LEAD_AR_RE.test(lead)) return 'conditional';
  if (NOTICE_PROMO_SPEND_LEAD_RE.test(lead) && NOTICE_REWARD_RE.test(body)) return 'promotion';
  if (NOTICE_THRESHOLD_LEAD_AR_RE.test(lead) && NOTICE_PROMO_AR_VERB_RE.test(clause)) return 'promotion';
  if (NOTICE_PROMO_AR_VERB_RE.test(lead) && new RegExp(`(?<![${AR_LETTER}])عند(?![${AR_LETTER}])`).test(clause)) return 'promotion';
  if (NOTICE_THRESHOLD_LEAD_RE.test(lead)) return 'threshold';
  return null;
}

/**
 * See principalMoneyClause. Exported so the launch semantic fallback cannot
 * rebuild the posting parseSms refused from the same words.
 */
export function moneyNoticeKind(message: string): MoneyNoticeKind | null {
  // "http://vf.eg/vfcash?id=…": the mark inside a link asks nobody anything.
  return moneyNoticeKindInBody(foldOrthography(stripInvisible(message.trim())).replace(/((?:https?:\/\/|www\.)[^\s?]*)\?(?=[^\s?])/gi, '$1 '));
}

/**
 * Does this message state that the transaction was REFUSED?
 *
 * Exported for one caller: `removeDeclinedTransactions` in accounts.ts, which
 * deletes ledger rows that an older parser imported from decline alerts. A
 * declined transaction moved no money, so the row is not a mislabelled expense
 * — it is an event that never happened, and healing (which only ever adds
 * information to a row) has no way to take it back.
 *
 * That migration must not delete a row merely because `parseSms` now returns
 * null for its stored text: `raw` is retained as a 300-character EXCERPT
 * (import-plan.ts), and a body truncated before its amount parses to null for
 * a reason that has nothing to do with the transaction being real. Truncation
 * can hide a refusal; it cannot invent one. So this is the affirmative half of
 * the evidence, and it answers the question the parser itself asks, about the
 * SMS text — never about the title the old parser wrote onto the row.
 */
export function isDeclinedMessage(message: string): boolean {
  return nonPostingReason(message) === 'declined';
}

// SNAPSHOT_RE and PLAIN_BALANCE_RE are market-compiled in
// ensureCurrencyPatterns, because both now require a currency token in front
// of the figure and the aliases for that come from the active market pack.
/**
 * The Arabic balance / limit footer. Kept separate rather than folded into
 * SNAPSHOT_RE because the two carry their kind differently: Arabic names the
 * kind in the phrase itself ("الحد المتاح" is headroom, "الرصيد المتاح" is
 * cash), where English splits it across an availability prefix and a noun.
 */
const AR_SNAPSHOT_RE =
  /(الحد المتاح|الرصيد المتاح|الرصيد الحالي|المبلغ المستحق|الرصيد|رصيدك|رصيد)\s*(?:هو|:)?[^0-9·•*\-\n]{0,12}([\d,]+(?:\.\d{1,2})?)/;
const MAX_SNAPSHOT_FILS = 1_000_000_000; // 10M in the local currency

/**
 * The figure a SNAPSHOT_FIGURE match found, from whichever of its two currency
 * positions matched. Indexing a fixed group here reads `undefined` half the
 * time — and `Number(undefined)` is NaN, which the range check below rejects,
 * so the snapshot would simply vanish for every bank that writes its currency
 * after the number.
 */
function figureOf(m: RegExpMatchArray, from: number): number | null {
  for (let i = from; i < m.length; i++) {
    if (m[i] === undefined) continue;
    const fils = Math.round(Number(m[i].replace(/,/g, '')) * 100);
    return Number.isFinite(fils) && fils >= 0 && fils <= MAX_SNAPSHOT_FILS ? fils : null;
  }
  return null;
}

/** A field list with a fee or VAT line of its own ("Fee &VAT: 1.40 SAR", "رسوم وضريبة: 1.99 SAR"). */
const printsFeeLine = (raw: string): boolean => [...raw.matchAll(/^[^\n\d]{0,60}(?=\d)/gm)].some(([label]) => FEE_LINE_LABEL_RE.test(label));

/** The balance / available-limit figure banks append to most alerts. */
function extractSnapshot(raw: string): { fils: number; kind: SnapshotKind } | null {
  const m = raw.match(SNAPSHOT_RE);
  if (m) {
    const fils = figureOf(m, 2);
    if (fils !== null) {
      const word = m[1].toLowerCase();
      return {
        fils,
        kind: word.startsWith('limit') ? 'limit' : word === 'outstanding' ? 'outstanding' : 'balance',
      };
    }
  }
  const plain = raw.match(PLAIN_BALANCE_RE);
  if (plain) {
    const fils = figureOf(plain, 1);
    if (fils !== null) return { fils, kind: 'balance' };
  }
  if (ARABIC_RE.test(raw)) {
    let ar = raw.match(AR_SNAPSHOT_RE);
    // Beside its own fee line "اجمالي المبلغ المستحق" is what this purchase cost, never what the card owes: read on to the balance.
    if (ar?.[1] === 'المبلغ المستحق' && getActiveMarket().id === 'SA' && printsFeeLine(raw)) ar = raw.slice(ar.index! + ar[0].length).match(AR_SNAPSHOT_RE);
    if (ar) {
      const fils = Math.round(Number(ar[2].replace(/,/g, '')) * 100);
      if (Number.isFinite(fils) && fils >= 0 && fils <= MAX_SNAPSHOT_FILS) {
        return {
          fils,
          kind: ar[1] === 'الحد المتاح' ? 'limit' : ar[1] === 'المبلغ المستحق' ? 'outstanding' : 'balance',
        };
      }
    }
  }
  const o = raw.match(OUTSTANDING_RE);
  if (o) {
    const fils = Math.round(Number(o[1].replace(/,/g, '')) * 100);
    if (Number.isFinite(fils) && fils >= 0 && fils <= MAX_SNAPSHOT_FILS) {
      return { fils, kind: 'outstanding' };
    }
  }
  // Last, because it is the loosest: an explicit "Avl"/"your"/"outstanding"
  // reading is always better evidence than a bare "Balance <currency> <n>".
  const bare = raw.match(BARE_BALANCE_RE);
  if (bare) {
    const fils = Math.round(Number(bare[1].replace(/,/g, '')) * 100);
    if (Number.isFinite(fils) && fils >= 0 && fils <= MAX_SNAPSHOT_FILS) {
      return { fils, kind: 'balance' };
    }
  }
  return null;
}

/**
 * A card with no kind word that quotes available HEADROOM rather than cash.
 * Only consulted for a Sharia-compliant issuer (see BankProfile.islamic): its
 * credit card is a "Covered Card" and the word "credit" appears nowhere in its
 * alerts, so on ADIB, DIB, Emirates Islamic, SIB or Ajman Bank a plain "your
 * ADIB Card ending 4417 ... your available limit is AED 8,240" is a CREDIT
 * card. The identical sentence from a conventional bank is a debit card, which
 * is why this needs the sender and cannot be read off the body.
 */
const LIMIT_EVIDENCE_RE = /available\s+(?:credit\s+)?limit|avl\.?\s*(?:cr\.?\s*)?limit|credit\s+limit|covered\s+card/i;

/**
 * The message SAYS credit, in its own words.
 *
 * `\bcr\.?\s*card\b` is the one that matters commercially: ADCB writes every
 * card alert as "Your Cr.Card XXX7720 was used for ...", six of them in the
 * real corpus, and none of the spelled-out forms below match it. Read as a
 * debit card, every ADCB purchase attached to a phantom debit account, so the
 * card's own statement and its payments landed somewhere else and it could
 * never show as settled.
 */
function saysCredit(raw: string): boolean {
  return (
    /(?:credit|covered|charge)\s+card/i.test(raw) ||
    /\bcr\.?\s*card\b/i.test(raw) ||
    /\d{4}\s*[;,]\s*credit\b/i.test(raw) ||
    /\d{4}\s*\(\s*credit\s*\)/i.test(raw)
  );
}

/**
 * The message SAYS debit.
 *
 * Deliberately narrow. "Debit Card" is the only phrasing that proves it; a
 * balance line or an ATM withdrawal is a debit-ish CONTEXT, not a statement
 * about which card was used, and treating context as proof is how the phantom
 * accounts were minted in the first place.
 */
function saysDebit(raw: string): boolean {
  // The kind-after-number form is the mirror of the credit rule above, and it
  // is how Arabic states it: "بطاقة: **4567;مدى" normalises to "**4567; debit".
  // مدى is Saudi Arabia's debit network, so that IS the message saying debit.
  return (
    /\bdebit\s+card\b/i.test(raw) ||
    /\bmada\s+card\b/i.test(raw) ||
    /\d{4}\s*[;,]\s*(?:debit|mada)\b/i.test(raw) ||
    // The English labelled line: "Card: **4321 (mada)".
    /\d{4}\s*\(\s*(?:debit|mada)\s*\)/i.test(raw)
  );
}

/**
 * The end of the clause the card number sits in.
 *
 * A break is a sentence end followed by whitespace, or a line end. Both halves
 * of that matter: UAE alerts are full of periods that end nothing — `AED300.00`,
 * `Acc/Cr.Card`, `App.Avl.Limit` — and every one of them is followed by a digit
 * or a letter rather than a space, so none of them splits a clause.
 */
const CLAUSE_BREAK_RE = /[.!?]\s|\n/;

/**
 * The stretch of message that is talking about THIS transaction: everything
 * from the start through the end of the clause carrying the card number.
 *
 * It runs from the start rather than from the card number because the header is
 * where banks put the type. FAB heads the message `Credit Card Purchase` and
 * names the card two lines down; Mashreq says `on your Mashreq Credit Card.` a
 * sentence before `Your Etisalat Card ending with 0000`. It runs THROUGH the
 * card's own clause rather than stopping at the digits because Arabic states
 * the type immediately after them — `**1234;الإئتمانية` reaches here as
 * `Card **1234; credit`.
 *
 * What it leaves out is everything after that clause, which is where the
 * marketing lives.
 */
function transactionWindow(raw: string, cardEnd: number): string {
  const brk = raw.slice(cardEnd).search(CLAUSE_BREAK_RE);
  return brk === -1 ? raw : raw.slice(0, cardEnd + brk);
}

/** Where a match ends, which is where its clause is still open. */
function endOf(m: RegExpMatchArray): number {
  return (m.index ?? 0) + m[0].length;
}

/**
 * credit if this transaction says so, debit if it says so, otherwise admit we
 * were not told.
 *
 * Read LOCALLY, because the type is a claim about the card that was charged and
 * a message says more than one thing. Scanning the whole message for the word
 * "credit" meant a footer could outvote the header:
 *
 *   Debit Card Purchase Card No 5492********4833 AED 45.00 STARBUCKS ...
 *   Apply for a Credit Card today.
 *
 * — an advert for a card the customer does not own, filing a debit-card coffee
 * against a credit card that may not exist. The transaction says `Debit Card`
 * in its own first three words; nothing below the transaction gets to overrule
 * that.
 */
function cardKindNear(
  raw: string,
  cardEnd: number,
  islamicCredit: boolean,
): ParsedCard['kind'] {
  const local = transactionWindow(raw, cardEnd);
  const credit = saysCredit(local);
  const debit = saysDebit(local);
  // Both, about one card, in one clause. There is no honest tie-break here:
  // whichever we picked would be a guess, and a guessed type mints a phantom
  // account that every later alert misses. `unknown` is the answer the resolver
  // knows how to ask about.
  if (credit && debit) return 'unknown';
  if (credit) return 'credit';
  if (debit) return 'debit';
  // The sender's own grammar, and only when the body gave limit evidence: a
  // Sharia-compliant issuer never writes the word "credit", so a kindless card
  // quoting available HEADROOM is a credit card there and a debit card
  // everywhere else. It is deliberately the LAST word — an explicit "Debit
  // Card" in the clause still wins.
  return islamicCredit ? 'credit' : 'unknown';
}

const TRANSFER_PARTY_LABEL =
  '(?:IBAN\\s*\\/\\s*)?account\\s*\\/\\s*card|account|(?:(?:credit|debit|covered|charge|prepaid)\\s+)?card';
const OUTGOING_TRANSFER_SOURCE_RE = new RegExp(
  `\\bfunds?\\s+transfer\\s+request\\b[\\s\\S]*?\\bfrom\\s+your\\s+(${TRANSFER_PARTY_LABEL})\\b`, 'i');
const TRANSFER_DESTINATION_RE = new RegExp(
  `\\bto\\s+(?:your\\s+)?(${TRANSFER_PARTY_LABEL})\\b`, 'i');

/**
 * The two named instruments in an outgoing transfer-request receipt. The
 * source after "from your" belongs to the row; the earlier destination does
 * not prove another account belongs to this user. Keep this evidence shared
 * with guarded reread repair, which must recognize the old beneficiary error.
 * A matched receipt with unreadable source digits returns source: null so a
 * caller cannot fall back to the beneficiary or to a later card footer.
 */
export function extractOutgoingTransferParties(message: string): {
  source: ParsedCard | null;
  destination: ParsedCard | null;
  /** The bank's account/card label leaves both account kinds possible. */
  sourceKindAmbiguous: boolean;
} | null {
  const raw = normalizeArabic(message);
  const source = raw.match(OUTGOING_TRANSFER_SOURCE_RE);
  if (!source) return null;
  const readParty = (label: string, afterLabel: string): ParsedCard | null => {
    // Isolate the immediate identity token. Reusing the general extraction
    // rules on the entire remaining message could steal a footer's card when
    // the actual source was masked beyond recognition.
    const identity = afterLabel.match(
      /^(?:\s*(?:no\.?|number))?\s*(?:ending(?:\s+(?:in|with))?)?\s*(?:[:#]\s*)?[Xx*·•\d.-]+(?:[ -]+\d{4}\b)?(?![\w.*·•-])/i,
    );
    if (!identity) return null;
    // Four digits before a mask are a prefix, never an account suffix. Keep
    // this guard before the general extractor, whose short-number fallback
    // otherwise reads 1234********56 as account 1234.
    const terminal = identity[0].trim().match(/(\d{4})\.?$/)?.[1];
    if (!terminal) return null;
    const parsed = extractCard(`${label}${identity[0]}`);
    if (parsed?.last4 !== terminal) return null;
    // A formatted account number may resemble a masked PAN. The explicit
    // source label is stronger evidence; account/card remains unknown.
    return parsed && /^account$/i.test(label) ? { ...parsed, kind: 'account' } : parsed;
  };
  const beforeSource = raw.slice(0, endOf(source) - source[1].length);
  const destination = beforeSource.match(TRANSFER_DESTINATION_RE);
  return {
    source: readParty(source[1], raw.slice(endOf(source))),
    destination: destination
      ? readParty(destination[1], beforeSource.slice(endOf(destination)))
      : null,
    sourceKindAmbiguous: /\baccount\s*\/\s*card$/i.test(source[1]),
  };
}

function extractCard(raw: string, bank?: BankProfile | null): ParsedCard | null {
  const outgoingTransfer = extractOutgoingTransferParties(raw);
  if (outgoingTransfer) return outgoingTransfer.source;
  const islamicCredit = !!bank?.islamic && LIMIT_EVIDENCE_RE.test(raw);
  // Masked PANs first: CARD_RE would otherwise grab the FIRST four digits of
  // "Credit Card 4782********4833" as the identity.
  const masked = raw.match(MASKED_PAN_RE);
  if (masked) {
    return { last4: masked[1], kind: cardKindNear(raw, endOf(masked), islamicCredit) };
  }
  const cardMatch = raw.match(CARD_RE);
  if (cardMatch) {
    const kindWord = cardMatch[1] ?? '';
    // A kind word attached to the number is the card describing itself, and
    // nothing else in the message competes with it. Otherwise read the clause
    // the number sits in — multi-line formats say "Credit Card Purchase" in the
    // header and "Card No XXXX4711" further down, and that header is inside the
    // window.
    const kind: ParsedCard['kind'] = CARD_KIND_WORDS.test(kindWord)
      ? 'credit'
      : /debit|prepaid/i.test(kindWord)
        ? 'debit'
        : cardKindNear(raw, endOf(cardMatch), islamicCredit);
    return { last4: cardMatch[2] ?? cardMatch[3], kind };
  }
  const usedTail = raw.match(USED_CARD_TAIL_RE);
  if (usedTail) {
    return {
      last4: usedTail[1].slice(-4),
      kind: cardKindNear(raw, endOf(usedTail), islamicCredit),
    };
  }
  const maskedAccount = raw.match(MASKED_ACCOUNT_RE);
  if (maskedAccount) return { last4: maskedAccount[1], kind: 'account' };
  const accMatch = raw.match(ACCOUNT_RE);
  if (accMatch) return { last4: accMatch[1] ?? accMatch[2], kind: 'account' };
  // Arabic last, and only when there IS Arabic: on a bilingual body the
  // English clause is what the rest of the machinery is tuned for, so it has
  // to win. Card before account — "كشف حساب البطاقة المنتهية 4833" names both,
  // and it is the card that the statement is about.
  if (ARABIC_RE.test(raw)) {
    const arCard = raw.match(AR_CARD_RE);
    if (arCard) {
      const kindWord = arCard[1] ?? '';
      const kind =
        kindWord.includes(AR_CARD_KIND) || (!kindWord && raw.includes(AR_CARD_KIND))
          ? 'credit'
          : 'debit';
      return { last4: arCard[2], kind };
    }
    const arAcc = raw.match(AR_ACCOUNT_RE);
    if (arAcc) return { last4: arAcc[1], kind: 'account' };
  }
  return null;
}

/**
 * Cuts a matched name out of the UN-folded text, at the folded match's own
 * offsets. Sound only because folding is strictly 1:1 — slice the name out of
 * the folded string instead and the user is shown "هييه كهرباء" for a bank
 * that wrote "هيئة كهرباء". Every one of these patterns ends with its capture
 * group (the trailing context is a zero-width lookahead), so the group starts
 * exactly `m[1].length` before the end of the match.
 */
function sliceUnfolded(clean: string, m: RegExpExecArray | RegExpMatchArray): string {
  const start = (m.index ?? 0) + m[0].length - m[1].length;
  return clean.slice(start, start + m[1].length).trim();
}

/** Al Rajhi's transfer line: the payee's last digits, then the name ("لـ7700;خالد عمر", "لـ****; خالد عمر"). */
const NUMBERED_PAYEE_RE = /(?:^|\n)\s*ل(?:ـ)?\s*[\d*xX]{2,}\s*;\s*([\p{L}][^\n;\d]{2,60})/u;

/** STC Bank's SARIE transfer names the person and then the person's bank: "From KHALED OMAR / From AL RAJHI BANK". */
const PARTY_AND_BANK_RE = /(?:^|\n)\s*(?:[Ff]rom|FROM|[Tt]o|TO)\s+(\p{L}[^\n:\d]{2,60})\n\s*(?:[Ff]rom|FROM|[Tt]o|TO)\s+(?:[^\n]*\b(?:BANK|[Bb]ank)\b[^\n]*|[A-Z]{3,5})\s*(?=\n|$)/u;

/** The Arabic payee clause, read off `folded` and returned in `clean` spelling. */
function extractArabicMerchant(folded: string, clean: string): string {
  if (!ARABIC_RE.test(folded)) return '';
  AR_MERCHANT_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = AR_MERCHANT_RE.exec(folded))) {
    if (m.index === AR_MERCHANT_RE.lastIndex) AR_MERCHANT_RE.lastIndex++;
    const candidate = sliceUnfolded(clean, m);
    // Three letters is the same floor the Latin path uses: below it a
    // candidate is a fragment, not a name. Either script counts — the labelled
    // format routinely carries a Latin descriptor on an Arabic label line, and
    // counting only Arabic letters threw those names away after finding them.
    if ((candidate.match(new RegExp(`[${AR_LETTER}A-Za-z]`, 'g')) ?? []).length < 3) continue;
    return candidate;
  }
  return '';
}

const MONTH_NAMES: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
// ADCB style: "due by Jul 19 2026"
const MONTH_DATE_RE = /\b(?:on|by|before)\s+([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/i;
/**
 * Mashreq puts the day first and may remove every separator:
 * "on 22Jan18 09:35 AM" / "on 21-SEP-2023 11:10 PM".
 */
// The trailing guard is `[^\d]` rather than `\s`, because a date is usually the
// last thing in the sentence: "Payment due on 05-Aug-2026." failed on the full
// stop alone, and import-plan.ts:457 drops a statement whose date is null — so
// the punctuation did not degrade the reminder, it deleted it. Still refuses to
// stop mid-number, since a digit is not `[^\d]`.
const DAY_MONTH_DATE_RE =
  /\b(?:on|by|before|is)\s+(\d{1,2})[-\s]?([A-Za-z]{3,9})[-\s]?(\d{2,4})(?=[^\d]|$)/i;

/**
 * Dates a statement introduces with PAY-BY language, as opposed to the date it
 * says it was generated on.
 *
 * `extractDate` takes the first date it can read, and "on" introduces the
 * generation date as readily as the deadline: "Total amount due AED 1,500.
 * Generated on 30/12/2026. Please pay by Jul 19 2027" filed the due on
 * 30 December — the statement date, seven months before the money was owed.
 * Every statement of that shape landed weeks early, and the Bills tab, the
 * overdue status and the payment-matching window are all built on this figure.
 *
 * A stated deadline therefore beats any other date in the message. Only the
 * statement branch uses this: on a purchase, "on <date>" IS the date, and the
 * "statement due on 27/07" footer such messages carry must keep losing to the
 * transaction's own timestamp.
 */
const DUE_BY_NUMERIC_RE = /\b(?:by|before)\s+(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/i;
const DUE_BY_NAMED_RE = /\b(?:by|before)\s+([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/i;
const DUE_BY_DAY_NAMED_RE =
  /\b(?:by|before)\s+(\d{1,2})[-\s]?([A-Za-z]{3,9})[-\s]?(\d{2,4})\b/i;
const ARABIC_MONTHS: Record<string, number> = {
  يناير: 1,
  فبراير: 2,
  مارس: 3,
  ابريل: 4,
  مايو: 5,
  يونيو: 6,
  يوليو: 7,
  اغسطس: 8,
  سبتمبر: 9,
  اكتوبر: 10,
  نوفمبر: 11,
  ديسمبر: 12,
};
const ARABIC_DUE_DATE_RE = new RegExp(
  `قبل\\s+تاريخ\\s+(\\d{1,2})\\s+(${Object.keys(ARABIC_MONTHS).join('|')})\\s+(\\d{4})`,
);
/**
 * A DEADLINE clause and the date it introduces — the same footer read from the
 * other side.
 *
 * DUE_BY_* above exist so a statement's deadline WINS. This exists so it
 * LOSES: on a posted purchase the statement/EMI footer is not the date the
 * money moved, and extractDate takes the first date-shaped token in the body
 * without caring which clause it came from. The whole clause is blanked, verb
 * and date together, so nothing is left for the looser date patterns to find.
 *
 * Every alternative names a deadline word — due, EMI, "pay ... by" — so the
 * transaction's own timestamp can never be inside one. `paid` is deliberately
 * not reachable: `\bpay\s` cannot match it, and "paid on 12/06/2026" is a
 * posting date, not a deadline.
 */
const DUE_DATE_TOKEN =
  String.raw`(?:\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[-\s]?[A-Za-z]{3,9}[-\s]?\d{2,4}|[A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{4})`;
const DUE_DATE_FOOTER_RE = new RegExp(
  String.raw`\bdue\s*(?:date)?\s*(?:is|on|by|before|:)?\s*${DUE_DATE_TOKEN}` +
    String.raw`|\bemi\s+(?:on|due|by)\s+${DUE_DATE_TOKEN}` +
    String.raw`|\bpay\s+(?:\w+\s+){0,3}?(?:by|before|on)\s+${DUE_DATE_TOKEN}`,
  'gi',
);
// "the payment due date of your FAB Credit Card ending with 4833 is 06-07-2026"
// — the due phrase and its date sit either side of the card clause, so the
// bridge between them is bounded rather than adjacent, and has to tolerate the
// digits in that clause. The anchor is the two-word "due date", which the
// amount phrasings ("total amount due AED ...") do not contain, and what
// follows must look like a date, so no amount can be read as one.
const DUE_PHRASE_NUMERIC_RE =
  /\b(?:payment\s+)?due\s+date\b[^\n]{0,60}?\b(?:is|on|:)\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/i;
const DUE_PHRASE_NAMED_RE =
  /\b(?:payment\s+)?due\s+date\b[^\n]{0,60}?\b(?:is|on|:)\s*([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/i;
// Direct deadline fields also omit "is" ("Due Date 23/07/26") or use
// "due on". Their date must beat any preceding statement-generation date.
const DUE_DIRECT_PREFIX = String.raw`\bdue\b\s*(?:date\b\s*)?(?:(?:is|on|by|before)\b\s*|:\s*)?`;
const DUE_DIRECT_NUMERIC_RE = new RegExp(
  DUE_DIRECT_PREFIX + String.raw`(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?!\d)`, 'i');
const DUE_DIRECT_DAY_NAMED_RE = new RegExp(
  DUE_DIRECT_PREFIX + String.raw`(\d{1,2})[-\s]?([A-Za-z]{3,9})[-\s]?(\d{2,4})(?!\d)`, 'i');
const DUE_DIRECT_NAMED_RE = new RegExp(
  DUE_DIRECT_PREFIX + String.raw`([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})(?!\d)`, 'i');

function namedDate(monthWord: string, day: string, year: string): string | null {
  const month = MONTH_NAMES[monthWord.slice(0, 3).toLowerCase()];
  const y = year.length === 2 ? 2000 + Number(year) : Number(year);
  return month ? isoDate(y, month, Number(day)) : null;
}

/**
 * The date a statement says it must be paid by, or null when it states none.
 * Statement-generation dates and message receipt dates are not deadlines.
 */
function extractDueDate(raw: string): string | null {
  const arabicNumeric = normalizeArabic(raw).match(
    /(?:تاريخ|موعد)\s+(?:ال)?استحقاق\s*:?\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?!\d)/i,
  );
  if (arabicNumeric) return numericDate(arabicNumeric[1], arabicNumeric[2], arabicNumeric[3]);
  const arabic = normalizeArabic(raw).match(ARABIC_DUE_DATE_RE);
  if (arabic) {
    const iso = isoDate(Number(arabic[3]), ARABIC_MONTHS[arabic[2]], Number(arabic[1]));
    if (iso) return iso;
  }
  // "يرجى السداد عبر سداد (رمز المفوتر 002) قبل 2026/10/26".
  const before = normalizeArabic(raw).match(/(?:السداد|سداد|الدفع|دفع)[^\n]{0,60}?\sقبل\s+(?:(?:تاريخ|يوم)\s+)?(?:(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})|(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}))(?!\d)/);
  if (before) {
    const iso = before[1] ? isoDate(Number(before[1]), Number(before[2]), Number(before[3])) : numericDate(before[4], before[5], before[6]);
    if (iso) return iso;
  }
  // An explicit "due date ... is X" is the most specific claim in the message.
  const phrase = raw.match(DUE_PHRASE_NUMERIC_RE);
  if (phrase) {
    const iso = numericDate(phrase[1], phrase[2], phrase[3]);
    if (iso) return iso;
  }
  const phraseNamed = raw.match(DUE_PHRASE_NAMED_RE);
  if (phraseNamed) {
    const iso = namedDate(phraseNamed[1], phraseNamed[2], phraseNamed[3]);
    if (iso) return iso;
  }
  const direct = raw.match(DUE_DIRECT_NUMERIC_RE);
  if (direct) return numericDate(direct[1], direct[2], direct[3]);
  const directDayNamed = raw.match(DUE_DIRECT_DAY_NAMED_RE);
  if (directDayNamed) return namedDate(directDayNamed[2], directDayNamed[1], directDayNamed[3]);
  const directNamed = raw.match(DUE_DIRECT_NAMED_RE);
  if (directNamed) return namedDate(directNamed[1], directNamed[2], directNamed[3]);
  // "pay by X" / "is due by X" / "minimum due AED 162.00 by 05/08/2026".
  const by = raw.match(DUE_BY_NUMERIC_RE);
  if (by) {
    const iso = numericDate(by[1], by[2], by[3]);
    if (iso) return iso;
  }
  const byNamed = raw.match(DUE_BY_NAMED_RE);
  if (byNamed) {
    const iso = namedDate(byNamed[1], byNamed[2], byNamed[3]);
    if (iso) return iso;
  }
  const byDayNamed = raw.match(DUE_BY_DAY_NAMED_RE);
  if (byDayNamed) {
    const iso = namedDate(byDayNamed[2], byDayNamed[1], byDayNamed[3]);
    if (iso) return iso;
  }
  // "Pymt due 2022-06-06" — the abbreviated block's deadline. Last, because
  // the phrases above are more specific claims about which date is the due one.
  const isoDue = raw.match(/\bdue\b[^\d\n]{0,24}(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/i);
  if (isoDue) {
    const iso = isoDate(Number(isoDue[1]), Number(isoDue[2]), Number(isoDue[3]));
    if (iso) return iso;
  }
  return null;
}

/**
 * Day-of-month fallback for statements that omit the year ("due on 25 Aug"
 * or "due 25/08"). The import pipeline only needs this stable day to roll the
 * reminder forward; inventing a year here would be less accurate than keeping
 * the full date unknown.
 */
function extractDueDay(raw: string): number | null {
  const full = extractDueDate(raw);
  if (full) return Number(full.slice(8));
  // A malformed full date is not a partial date. Otherwise regex backtracking
  // can reduce "30/02/2027" to a fabricated day/month fragment.
  if (DUE_DIRECT_NUMERIC_RE.test(raw) || DUE_DIRECT_DAY_NAMED_RE.test(raw) ||
      DUE_DIRECT_NAMED_RE.test(raw)) return null;
  const numeric = raw.match(new RegExp(
    DUE_DIRECT_PREFIX + String.raw`(\d{1,2})[/.-](\d{1,2})(?![\d/.-])`, 'i'));
  if (numeric) {
    return isoDate(2000, Number(numeric[2]), Number(numeric[1])) ? Number(numeric[1]) : null;
  }
  const named = raw.matchAll(new RegExp(
    DUE_DIRECT_PREFIX + String.raw`(?:(\d{1,2})[-\s]+([A-Za-z]{3,9})|([A-Za-z]{3,9})\.?\s+(\d{1,2}))(?!\w|\s*[-/]?\s*\d)`, 'gi'));
  for (const match of named) {
    const month = MONTH_NAMES[(match[2] ?? match[3]).slice(0, 3).toLowerCase()];
    const day = Number(match[1] ?? match[4]);
    // "total due AED 3,240" is money, not a month called AED and day 3.
    if (month && isoDate(2000, month, day)) return day;
  }
  return null;
}

/**
 * ISO string for a date that actually exists. A day past the end of its month
 * ("30/02") is rejected rather than emitted: `new Date('2026-02-30')` rolls
 * forward to 2 March, which silently files the transaction in the wrong month
 * and skews every monthly figure derived from it.
 */
function isoDate(y: number, month: number, day: number): string | null {
  if (!(y >= 2000 && y <= 2100 && month >= 1 && month <= 12 && day >= 1)) return null;
  const daysInMonth = new Date(Date.UTC(y, month, 0)).getUTCDate();
  if (day > daysInMonth) return null;
  return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Day/month from a numeric date, tolerating the US order when it's unambiguous. */
function numericDate(d: string, m: string, yRaw: string): string | null {
  const y = yRaw.length === 2 ? 2000 + Number(yRaw) : Number(yRaw);
  const first = Number(d);
  const second = Number(m);
  // The region writes DD/MM, so that reading is tried first. "12/25/2026" has
  // no valid DD/MM reading, and its MM/DD reading is unambiguous — before,
  // dates like this were dropped and the transaction silently took today.
  return isoDate(y, second, first) ?? isoDate(y, first, second);
}

/**
 * The ISSUE date a card statement states, read only off an explicit
 * statement-date label. Never the due date and never a generic "on <date>".
 *
 * The label may reach across the card it belongs to — FAB writes "Your
 * statement of the card ending with 3749 dated 01Aug26" — but never across a
 * "due". The date may be numeric (28/08/26), ISO (2026-08-28) or carry a month
 * name with or without spaces (28Aug26, 01 Aug 2026). A label followed by a
 * RANGE ("01/08/26 - 31/08/26", "01 Aug 2026 to 31 Aug 2026") states a period,
 * not a closing day, and is read as no date at all: its start would open the
 * payment window a full cycle early. A two-digit year after a space must not
 * be a clock or a count ("28 Aug 15:30", "28 Aug, 21 days").
 */
const STATEMENT_ISSUE_LABEL_RE =
  /\b(?:statement|stmt)(?:\s+of\s+(?:the\s+|your\s+)?(?:credit\s+)?card\s+(?:no\.?\s+|number\s+)?(?:ending\s+(?:with|in)\s+)?[X*•·\d]{4,})?\s*(?:is\s+)?(?:dated|date|dt\.?|generated\s+on|issued\s+on|prepared\s+on)\s*(?:is|:|-|on)?\s*/gi;
const STATEMENT_DATE_TOKEN_RE =
  /^(?:(\d{4})-(\d{2})-(\d{2})(?!\d)|(\d{1,2})[/.-](\d{1,2}|[A-Za-z]{3,9})[/.-](\d{2,4})(?!\d)|(\d{1,2})\s*([A-Za-z]{3,9})(?:\s*,?\s*(\d{4})(?![\d:])|(\d{2})(?![\d:])|\s*,?\s+(\d{2})(?![\d:])(?!\s*[A-Za-z])))/;
// A range needs a full second DATE after the separator: "01/08/26 - 21 days
// to pay" is a countdown, and treating it as a range lost the issue date.
const STATEMENT_DATE_RANGE_SEPARATOR_RE = /^\s*(?:-|–|—|to|till|until)\s*/i;
const isStatementDateRange = (after: string): boolean => {
  const separator = after.match(STATEMENT_DATE_RANGE_SEPARATOR_RE);
  if (!separator) return false;
  const second = after.slice(separator[0].length).match(STATEMENT_DATE_TOKEN_RE);
  return !!second && statementTokenDate(second) !== null;
};
const STATEMENT_ISSUE_DATE_AR_RE = /تاريخ\s+(?:ال)?كشف\s*:?\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?!\d)/;
function statementTokenDate(m: RegExpMatchArray): string | null {
  if (m[1] !== undefined) return isoDate(Number(m[1]), Number(m[2]), Number(m[3]));
  const [d, mo, y] = m[4] !== undefined ? [m[4], m[5], m[6]] : [m[7], m[8], m[9] ?? m[10] ?? m[11]];
  const year = y.length === 2 ? 2000 + Number(y) : Number(y);
  if (/^\d+$/.test(mo)) return numericDate(d, mo, y);
  const named = MONTH_NAMES[mo.slice(0, 3).toLowerCase()];
  return named ? isoDate(year, named, Number(d)) : null;
}
function extractStatementIssueDate(raw: string, dueDate: string | null): string | null {
  let date: string | null = null;
  STATEMENT_ISSUE_LABEL_RE.lastIndex = 0;
  for (let label = STATEMENT_ISSUE_LABEL_RE.exec(raw); label; label = STATEMENT_ISSUE_LABEL_RE.exec(raw)) {
    const rest = raw.slice(label.index + label[0].length);
    const token = rest.match(STATEMENT_DATE_TOKEN_RE);
    if (!token) continue;
    if (isStatementDateRange(rest.slice(token[0].length))) return null;
    date = statementTokenDate(token);
    break;
  }
  STATEMENT_ISSUE_LABEL_RE.lastIndex = 0;
  if (!date) {
    const ar = raw.match(STATEMENT_ISSUE_DATE_AR_RE);
    if (ar) date = numericDate(ar[1], ar[2], ar[3]);
  }
  // An issue date on or after the deadline is not an issue date.
  if (!date || (dueDate && date >= dueDate)) return null;
  return date;
}

/** The ADIB receipt template is MM/DD; unknown senders need original-day proof. */
function sourceBackedReceiptDate(
  raw: string,
  previous: string | null,
  options?: ParseOptions,
): { date: string; dateRepairFrom: string } | null {
  if (!previous || getActiveMarket().id !== 'AE') return null;
  const match = raw.match(CARD_RECEIPT_DATE_RE);
  if (!match || numericDate(match[1], match[2], match[3]) !== previous) return null;
  const year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
  const date = isoDate(year, Number(match[1]), Number(match[2]));
  if (!date || date === previous) return null;
  const bank = bankFromSender(options?.sender);
  // bankFromSender sees only the active pack and returns its first match.
  // Reject every competing known issuer, including cross-market and mixed
  // identities such as "ADIB SNB", before trusting ADIB or received-day proof.
  const sender = options?.sender?.trim() ?? '';
  if (sender && MARKETS.some((market) => market.banks.some(
    (candidate) => candidate.name !== 'ADIB' && candidate.re.test(sender),
  ))) return null;
  if (bank && bank.name !== 'ADIB') return null;
  if (!bank) {
    const observedAt = options?.observedAt;
    if (typeof observedAt !== 'number' || !Number.isFinite(observedAt)) return null;
    // UAE has a fixed UTC+4 offset. Never infer order from device timezone or
    // Date.now(): re-import may happen years after the message was received.
    const received = new Date(observedAt + 4 * 60 * 60 * 1000);
    if (!Number.isFinite(received.getTime()) || received.toISOString().slice(0, 10) !== date) return null;
  }
  return { date, dateRepairFrom: previous };
}

/**
 * The posting date of a FIELD-LIST alert, which labels nothing:
 *
 *   Salary Credit / Account XXXX0002 / AED 28500.00 / 26/09/2026 / Balance …
 *
 * DATE_RE needs a lead-in word ("on", "value date"), so this family arrived
 * with date null and was filed on the day it happened to be imported — a
 * history import put every month's salary on one day. Only the field that
 * DIRECTLY follows the MOVEMENT amount field — the first local figure, and
 * not one labelled as a balance — counts: next line, or next token when the
 * list is flattened onto one line, with a four-digit year, ending its field.
 * A date after an instalment, a balance or any later figure is not read by
 * this rule, nor is one later than the day the alert arrived. Posting date
 * only: the reminder/statement branches never consult it.
 */
function fieldListPostingDate(raw: string, options?: ParseOptions): string | null {
  ensureCurrencyPatterns();
  const first = raw.match(FIRST_LOCAL_AMOUNT_RE);
  if (!first || first.index === undefined) return null;
  // The first figure is the movement only when it is not itself the balance.
  if (BALANCE_PREFIX_RE.test(raw.slice(Math.max(0, first.index - 56), first.index))) return null;
  const m = raw.slice(first.index).match(FIELD_LIST_DATE_RE);
  const date = m ? numericDate(m[1], m[2], m[3]) : null;
  if (!date) return null;
  // A posting date cannot be later than the day the alert arrived. Same clock
  // rule as sourceBackedReceiptDate: the source's received time at the fixed
  // Gulf offset (UTC+4, the later of the launch markets), never Date.now().
  const observedAt = options?.observedAt;
  if (typeof observedAt === 'number' && Number.isFinite(observedAt)) {
    const received = new Date(observedAt + 4 * 60 * 60 * 1000);
    if (Number.isFinite(received.getTime()) && date > received.toISOString().slice(0, 10)) return null;
  }
  return date;
}

/**
 * SAUDI TIMESTAMPS: TWO-DIGIT YEARS IN EITHER ORDER.
 *
 * Saudi banks stamp an alert with a bare date beside its time, and the order
 * is not the region's DD/MM/YY. Al Rajhi writes "في:24-5-15 09:06" for
 * 15 May 2024 and Alinma "في 14:18 25-11-03" for 3 Nov 2025, both year-first;
 * Al Rajhi's newer layouts print "26/10/3 21:34" (year-first) and
 * "13/9/26 22:03" (day-first) in the same month, and SNB prints both too. Read
 * day-first, 38 of 50 posted Al Rajhi rows in the research corpus were filed
 * up to a decade away ("24-10-28" became 2028), and the time-first Alinma
 * stamp was not read at all, so the import day stood in for it.
 *
 * Only a date ADJACENT TO A TIME counts (either side), the same anchor
 * DATETIME_RE uses, so a reference number shaped like a date is never read.
 * The order is decided by evidence, strongest first:
 *   1. one reading is not a real date            -> the other;
 *   2. a one-digit end field cannot be a year    -> "26/10/3" year-first,
 *      "4/10/26" day-first;
 *   3. the source's received time: the date cannot be after the day the alert
 *      arrived (Riyadh, UTC+3, one day of slack) and of two valid readings the
 *      later one is nearer — the other is years earlier;
 *   4. no received time: a DASHED stamp reads year-first (every dashed
 *      two-digit stamp in the Saudi corpus is), a slashed one keeps day-first.
 * A four-digit-year-first stamp beside a time ("On: 2026-09-30 20:41", "في:
 * 11:34 2026-09-19") is unambiguous and read as such.
 * Applied only on the Saudi pack: UAE stamps are day-first and stay that way.
 */
const SA_SHORT_STAMP_AFTER_RE =
  /(?<![\d/.\\-])(\d{1,2})([-/\\])(\d{1,2})\2(\d{1,2})[ \t]+\d{1,2}:\d{2}(?!\d)/;
const SA_SHORT_STAMP_BEFORE_RE =
  /(?<![\d:])\d{1,2}:\d{2}(?::\d{2})?[ \t]+(\d{1,2})([-/\\])(\d{1,2})\2(\d{1,2})(?![\d/.\\-])/;
const SA_ISO_STAMP_AFTER_RE =
  /(?<![\d/.\\-])(20\d{2})([-/])(\d{1,2})\2(\d{1,2})[ \t]+\d{1,2}:\d{2}(?!\d)/;
const SA_ISO_STAMP_BEFORE_RE =
  /(?<![\d:])\d{1,2}:\d{2}(?::\d{2})?[ \t]+(20\d{2})([-/])(\d{1,2})\2(\d{1,2})(?![\d/.\\-])/;
const SA_UTC_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function saudiTimestampDate(raw: string, options?: ParseOptions): string | null {
  const iso = raw.match(SA_ISO_STAMP_AFTER_RE) ?? raw.match(SA_ISO_STAMP_BEFORE_RE);
  if (iso) {
    const date = isoDate(Number(iso[1]), Number(iso[3]), Number(iso[4]));
    if (date) return date;
  }
  const m = raw.match(SA_SHORT_STAMP_AFTER_RE) ?? raw.match(SA_SHORT_STAMP_BEFORE_RE);
  if (!m) return null;
  const [, a, separator, b, c] = m;
  const dayFirst = isoDate(2000 + Number(c), Number(b), Number(a));
  const yearFirst = isoDate(2000 + Number(a), Number(b), Number(c));
  if (!dayFirst || !yearFirst) return dayFirst ?? yearFirst;
  if (dayFirst === yearFirst) return dayFirst;
  if (a.length === 2 && c.length === 1) return yearFirst;
  if (a.length === 1 && c.length === 2) return dayFirst;
  const observedAt = options?.observedAt;
  if (typeof observedAt === 'number' && Number.isFinite(observedAt)) {
    const latest = new Date(observedAt + SA_UTC_OFFSET_MS + DAY_MS);
    if (Number.isFinite(latest.getTime())) {
      const limit = latest.toISOString().slice(0, 10);
      const allowed = [dayFirst, yearFirst].filter((date) => date <= limit).sort();
      // Neither reading can be true: leave it to the generic rules.
      if (!allowed.length) return null;
      if (allowed.length === 1) return allowed[0];
      // Both precede the receipt. A real alert arrives within days of its
      // movement, so take the reading in the 62 days before receipt; when
      // neither or both are (a pasted import, a stale clock), the receipt
      // time is no evidence and the separator default below decides.
      const floor = new Date(latest.getTime() - 63 * DAY_MS).toISOString().slice(0, 10);
      const recent = allowed.filter((date) => date >= floor);
      if (recent.length === 1) return recent[0];
    }
  }
  return separator === '-' ? yearFirst : dayFirst;
}

function extractDate(raw: string): string | null {
  // Each format falls through to the next: a numeric date that matched but
  // could not be resolved must not stop the named-month form from being read.
  const withTime = raw.match(DATETIME_RE);
  if (withTime) {
    const iso = numericDate(withTime[1], withTime[2], withTime[3]);
    if (iso) return iso;
  }
  const arabicIsoTime = raw.match(ARABIC_ISO_DATETIME_RE);
  if (arabicIsoTime) {
    const iso = isoDate(
      Number(arabicIsoTime[1]),
      Number(arabicIsoTime[2]),
      Number(arabicIsoTime[3]),
    );
    if (iso) return iso;
  }
  const hsbc = raw.match(HSBC_DATE_RE);
  if (hsbc) {
    const iso = namedDate(hsbc[2], hsbc[1], String(2000 + Number(hsbc[3])));
    if (iso) return iso;
  }
  const isoOrder = raw.match(ISO_DATE_RE);
  if (isoOrder) {
    const iso = isoDate(Number(isoOrder[1]), Number(isoOrder[2]), Number(isoOrder[3]));
    if (iso) return iso;
  }
  const numeric = raw.match(DATE_RE);
  if (numeric) {
    const iso = numericDate(numeric[1], numeric[2], numeric[3]);
    if (iso) return iso;
  }
  const named = raw.match(MONTH_DATE_RE);
  if (named) {
    const iso = namedDate(named[1], named[2], named[3]);
    if (iso) return iso;
  }
  // Last, because it is the loosest of the four: with the separators optional
  // it would otherwise read the leading digits of a numeric date as a day and
  // then fail on the month, stopping the forms above from being tried at all.
  const dayNamed = raw.match(DAY_MONTH_DATE_RE);
  if (dayNamed) {
    const iso = namedDate(dayNamed[2], dayNamed[1], dayNamed[3]);
    if (iso) return iso;
  }
  return null;
}

/**
 * Parses a single bank-alert SMS. Returns null for non-transaction messages.
 *
 * `options.sender` is the SMS sender ID or notification package the message
 * arrived under. With no sender or received-time context, messages retain the
 * default interpretation. Context may disambiguate a proven transaction's
 * fields; it never decides WHETHER a message is a transaction. `observedAt`
 * must be the source's original received timestamp, not when it was imported.
 */
function parseSmsInner(
  message: string,
  overrides?: Record<string, CategoryId>,
  options?: ParseOptions,
): ParsedSms | null {
  // `raw` stays the name the whole body matches against — it is now the
  // NORMALISED text. `source` is what the bank actually sent and is what every
  // return puts back in the `raw` FIELD: that string is shown to the user when
  // they report an unparsed format, so it has to be the bank's own words, not
  // ours. `clean` is the middle stage, and merchant names are sliced from it
  // so they keep the bank's spelling.
  const source = message.trim();
  if (!source) return null;
  // "Your balance may not include pending transactions" is about others than this one.
  const clean = issuerDigitGrouping(stripInvisible(withoutGeneralNotes(source).trimEnd()), options?.sender);
  const raw = sanitizeLocalMoney(foldOrthography(clean));
  if (raw === null) return null;
  const arabicPurchaseRefundHeader = AR_PURCHASE_REFUND_HEADER_RE.test(raw);
  // Either refund-heading family: the "استرداد" one above, or #151's English
  // "Purchase Refund" / Arabic "استرجاع شراء" first line. Both must clear the
  // same request/pending/future notice guard below.
  const purchaseRefundHeading = arabicPurchaseRefundHeader || REFUND_HEADING_RE.test(raw);
  // A received refund request is not money, unless this alert also states
  // the completed refund to the person's card/account (checked under a
  // heading by the notice guard below; here for any other first line).
  if (AR_REFUND_NOTICE_HEADING_RE.test(raw) ||
    (AR_REFUND_REQUEST_RECEIVED_RE.test(raw) && !AR_PURCHASE_REFUND_COMPLETED_RE.test(raw))) return null;
  ensureCurrencyPatterns();
  // The same for every branch of one message, so read once here. Both are
  // stamped onto all ten `return` sites below; a branch that quietly shipped
  // without `currency` would produce a row the FX and multi-market code reads
  // as local by default, which is silently wrong rather than visibly missing.
  const currency = getActiveMarket().currency.code;
  const reference = extractReference(clean);
  const bank = bankProfileForSender(options?.sender);
  // Read once, up here, because the SUPPRESSION rules below need it: a card or
  // account number beside an amount and a transaction clause is the evidence
  // that has to beat a boilerplate footer. extractCard is pure.
  const card = extractCard(raw, bank);

  // A refusal, code challenge, hold or returned instrument created no settled
  // ledger entry. Keep this single classifier shared with the rescan repair;
  // otherwise the live parser and the code that removes an older phantom can
  // disagree about the same message.
  const suppressible = blank(maskMerchantNames(raw), FRAUD_FOOTER_RE);
  if (nonPostingReasonInBody(raw, suppressible)) return null;
  // Money that never reached the user's cash: see AR_CASHBACK_WALLET_CREDIT_RE.
  if (nonCashNoticeInBody(raw)) return null;
  if (moneyNoticeKindInBody(raw)) return null;
  // Two movements in one alert, or one movement with two candidate amounts,
  // cannot become one row without dropping or guessing money. Refused here so
  // the alert stays for review; deliberately NOT in nonPostingReason, which is
  // evidence for deleting stored rows and these messages did move money.
  const separate = SEPARATE_MOVEMENT_RE.exec(suppressible);
  if (
    (separate &&
      MONEY_FIGURE_RE.test(separate[0]) &&
      MONEY_FIGURE_RE.test(
        suppressible.slice(0, separate.index) + ' ' + suppressible.slice(separate.index + separate[0].length),
      )) ||
    AMBIGUOUS_AMOUNT_RE.test(suppressible)
  ) {
    return null;
  }
  // Help/FAQ texts and available-limit information quote a figure that did
  // not move: "Help: refunds are credited within 7 days. Amount: SAR 18.25",
  // "شراء معلومة: ب 450.00 SR هو الحد المتاح" (the figure IS the available
  // limit). Refused here, not in nonPostingReason: they never were postings,
  // so they are no evidence for deleting a stored row either.
  if (INFORMATION_ONLY_RE.test(raw)) return null;
  // Read once: this is what every boilerplate-shaped suppression rule below
  // has to beat before it may delete a message.
  const posted = hasPostedEvidence(raw, card);
  // Footer boilerplate ("do not disclose your PIN", "never share your OTP",
  // "3D Secure") only gets to delete a message that shows no posted
  // transaction at all.
  if (OTP_FOOTER_RE.test(suppressible) && !posted) return null;
  // A monthly spend summary names no merchant. One that DOES name a merchant
  // is a real alert with a spend-to-date footer, and it keeps its transaction.
  if (SPEND_SUMMARY_RE.test(raw) && !extractMerchant(raw, MERCHANT_RE)) return null;
  // A threshold in an offer is a figure to qualify for, not one that moved.
  const statementEvidence =
    STATEMENT_RE.test(raw) &&
    BILL_DUE_WORDS.test(raw) &&
    (card !== null || /\b(?:credit|covered)\s*card\b|\bcard\s+statement\b/i.test(raw)) &&
    statementTotalFils(raw) !== null;
  // A multi-line bank field list is stronger than a promo footer appended
  // underneath it. FAB commonly writes:
  //   Credit Card Purchase / Card No XXXX1234 / AED 34.15 / MERCHANT / date
  //   ...then a "chance to win" campaign.
  // The campaign is marketing; the field list above it is still a real posting.
  const strongFieldListPosting =
    posted &&
    card !== null &&
    extractDate(raw) !== null &&
    /\b(?:credit|debit|covered|prepaid)\s+card\s+purchase\b/i.test(raw);
  if (ARABIC_NEXT_ORDER_RE.test(raw) && !hasPostedEvidence(blank(raw, ARABIC_NEXT_ORDER_RE), card)) return null;
  const marketingMovementText = blank(raw, REWARD_RATE_RE);
  // "You spent AED 45.00 at NOON with Card 1234. Earn 2 points for every AED 1 spent.": the points are the footer.
  const spentAtShop = /(?:^|[.!\n]\s*)you(?:['’]ve|\s+have)?\s+spent\s+(?:aed|dhs?|sar)\s?[\d,.]+\s+(?:at|from)\s+\S/i.test(marketingMovementText);
  if (
    (ARABIC_MARKETING_RE.test(raw) ||
      REWARD_RATE_RE.test(raw) ||
      PERCENT_PURCHASE_OFFER_RE.test(raw) ||
      MOBILE_CREDIT_CAMPAIGN_RE.test(raw) ||
      FUTURE_PURCHASE_THRESHOLD_RE.test(raw) ||
      PURCHASE_THRESHOLD_OFFER_RE.test(raw) ||
      CONTEST_MARKETING_RE.test(raw) ||
      FINANCIAL_SALES_RE.test(raw) ||
      APPLICATION_PURCHASE_OFFER_RE.test(raw)) &&
    !ARABIC_MONTHLY_BILL_RE.test(raw) &&
    !SETTLED_MOVEMENT_RE.test(marketingMovementText) &&
    !spentAtShop &&
    !strongFieldListPosting &&
    !statementEvidence
  ) {
    return null;
  }
  if ((OFFER_RE.test(raw) || ARABIC_OFFER_RE.test(raw)) && !posted && !statementEvidence) {
    return null;
  }
  // A future or scheduled event arrives AGAIN as a real debit or credit, so
  // posting it now counts the same money twice. Suppressed only when the
  // modal governs the ONLY money clause in the body and nothing says the
  // money has already moved.
  //
  // Both tests run against the body with the future clause BLANKED OUT, never
  // the body itself: "Loan instalment of AED 2,500.00 will be deducted from
  // account 1234" carries "deducted from", so reading the raw body made the
  // forecast its own evidence of settlement and nothing was ever suppressed.
  {
    const settled = blank(blank(raw, FUTURE_CLAUSE_RE), SCHEDULED_CLAUSE_RE);
    const refundSettled = purchaseRefundHeading
      ? blank(settled, AR_PURCHASE_REFUND_NOTICE_RE) : settled;
    // A noun field list cannot confirm its own forecast/request. Remove every
    // notice first, then require THIS refund's completed credit outside
    // merchant names; original purchases and balance/limit figures cannot
    // confirm that the separate refund moved money.
    if (purchaseRefundHeading && refundSettled !== raw) {
      const completion = AR_PURCHASE_REFUND_COMPLETED_RE.exec(refundSettled);
      if (!completion) return null;
      const subjectAndVerb = completion[1] ?? completion[2];
      const at = completion.index + completion[0].indexOf(subjectAndVerb);
      // The generic merchant mask can blank "your" in "to your card". The
      // full clause above proves ownership; its refund subject/verb must still
      // survive the length-preserving mask rather than come from a shop name.
      if (maskMerchantNames(refundSettled).slice(at, at + subjectAndVerb.length) !== subjectAndVerb) return null;
    }
    // A posting-noun clause opening a sentence ("Cash advance of AED 1,000.00
    // on your Credit Card 9876 at ATM") is the alert's own completed event; a
    // fee FOOTER forecasting a separate charge ("Cash advance fee AED 105.00
    // will be charged") must not make it a forecast too.
    // The forecast must sit in ANOTHER sentence: "Your purchase of AED 55.75
    // at TALABAT ... will be reversed tomorrow" forecasts the purchase itself.
    const postingNounClause = raw.split(/\n|[.!?](?=\s|$)/).some((sentence) =>
      /^\s*(?:(?:your|a)\s+)?(?:purchase|cash\s+advance|cash\s+withdrawal|withdrawal|transaction)\s+of\s+(?:[A-Z]{3}|Dhs?\.?)\s*[\d,]+(?:\.\d{1,3})?/i.test(sentence) &&
      !new RegExp(FUTURE_CLAUSE_RE.source, 'i').test(sentence) &&
      !new RegExp(SCHEDULED_CLAUSE_RE.source, 'i').test(sentence));
    const settledFieldList =
      card !== null &&
      extractAmountFils(settled) !== null &&
      (extractDate(settled) !== null || postingNounClause) &&
      (/\bcredit\s+card\s+purchase\b/i.test(settled) ||
        !!extractMerchant(settled, MERCHANT_RE) ||
        !!extractArabicMerchant(settled, settled));
    if (settled !== raw && !SETTLED_MOVEMENT_RE.test(settled) && !settledFieldList) return null;
  }
  // Telecom rate cards ("Make local calls for 5 AED/Minute") read like
  // purchases; a biller's own AutoPay receipt duplicates the bank-side SMS.
  if (/\d\s*(?:aed|dhs|sar)\s*\/\s*min(?:ute)?|roaming minutes/i.test(raw)) return null;
  // Fee schedules quote a price without charging it: "Branch Teller Services
  // are charged at AED 52.5 per transaction. Enjoy free banking at 430 ATMs".
  if (/\bare charged at\b|\bis charged at\b|\bper transaction\b/i.test(raw)) return null;
  if (/autopay service/i.test(raw)) return null;
  // "Amount will be deducted from next recharge" — nothing has moved yet.
  if (/deducted from (?:your )?next recharge|will be deducted from next/i.test(raw)) return null;
  // BNPL / tabby previews of TOMORROW's charge — the real charge arrives as
  // its own bank SMS, so importing these double-counts every instalment.
  if (
    /will be charged to your (?:default )?(?:card|payment method)|due tomorrow and will be charged|statement for (?:aed\s*)?[\d,.]+ is ready|charged to your (?:card|default payment method) (?:tomorrow|on \d)/i.test(
      raw,
    )
  ) {
    return null;
  }
  // Instalment-conversion offers quote an EXISTING purchase; payment
  // reminders and biller receipts duplicate messages already counted.
  //
  // Gated on evidence, exactly as PROMO_RE is three lines above. An EPP offer
  // is appended to the purchase alert BY DESIGN across ADCB, RAKBANK and
  // Emirates NBD — the offer only exists because a large purchase just posted
  // — so unconditionally this deleted the very purchases it advertised
  // against, and it hit large amounts specifically, since that is what banks
  // pitch EPP on.
  //
  // The evidence here has to be a SETTLED TENSE, not merely a posted clause: a
  // standalone conversion offer restates the purchase it is pitching against
  // in the present ("Pay as low as AED 226.8 per month for the purchase of AED
  // 7379.54 at ..."), and that purchase is already on the ledger from its own
  // alert. The alert itself says the money moved — "spent at", "was used",
  // "has been debited", or an available balance.
  //
  // THE PITCH ITSELF IS A MARKER, not only the product name. Emirates Islamic
  // sends the same offer without ever writing "easy payment plan" in the body:
  //
  //   "Pay as low as AED 74.87 per month for the purchase of AED 2246.14 at
  //    www.shein.com with credit card ending 7656 via clicking
  //    https://www.emiratesislamic.ae/eng/epp/?ref=..."
  //
  // and it booked a AED 74.87 purchase — the INSTALMENT quote, not even the
  // AED 2,246.14 it was pitching against, which is itself already on the
  // ledger from its own alert. An offered monthly figure is money nobody has
  // been charged.
  //
  // "purchase of AED" is NOT the marker and must never become one: it is the
  // commonest posting clause in this corpus. What identifies the pitch is the
  // MONTHLY QUOTE — a per-month figure offered ("as low as", "starting from",
  // "only") — or the issuer's own /epp/ landing path.
  // The pitch is also written in the OFFER voice, and only the accepted voice
  // was listed. "…is eligible for conversion into easy instalments", "…can be
  // converted to instalments at 0% interest" and the imperative "Convert your
  // AED 3,600.00 purchase at APPLE STORE … into 12 easy instalments" all
  // restate a purchase that is already on the ledger from its own alert, so
  // the month counted it twice — and banks pitch EPP on the LARGEST purchases,
  // which is where a duplicate hurts most.
  //
  // The `posted && SETTLED_TENSE_RE` escape hatch below covers all of them
  // unchanged: an EPP line stapled to a real alert ("…Avl Cr. Limit is AED
  // 5,000.00. Convert now to easy instalments.") still keeps its purchase.
  // A COMPLETED conversion notice ("Your purchase of AED 2,400.00 at CORNER
  // SHOP has been converted to EMI for 12 months", "… converted into 12
  // instalments", Arabic "تم تقسيط مبلغ …") restates a purchase that is
  // already on the ledger from its own alert. Unlike the offer voice below it
  // has no posted-alert escape: the settled tense IS the conversion, and
  // posting it counted the purchase twice. An instalment DEBITED from an
  // account ("EMI of AED 200.00 has been debited") is a real payment and is
  // not this shape.
  if (INSTALMENT_CONVERSION_NOTICE_RE.test(raw)) return null;
  if (
    /\*?convert now\*?|converted in(?:to)? instal?ments?|\bcan\s+be\s+converted\b|\bconvert\s+your\b(?:[^.\n]|\.\d){0,72}?\binto\b|\beligible\s+for\b(?:[^.\n]|\.\d){0,40}?(?:conversion|instal?ments?|payment\s+plan|0\s*%)|interest payment plan|easy payment plan|\b(?:enjoy|avail|get)\s+(?:easy\s+)?monthly\s+instal?ments?\s+on\s+your\s+purchase\b/i.test(raw) &&
    !(posted && SETTLED_TENSE_RE.test(raw))
  ) {
    return null;
  }
  if (
    (/\b(?:as\s+low\s+as|starting\s+(?:from|at)|only)\b(?:[^.\n]|\.\d){0,60}?\bper\s+month\b/i.test(raw) ||
      /https?:\/\/[^\s]*\/epp\//i.test(raw)) &&
    !(posted && SETTLED_TENSE_RE.test(raw))
  ) {
    return null;
  }
  if (/payment reminder|due date reminder|pay immediately to avoid|avoid blockage|is overdue\b/i.test(raw)) return null;
  const ajmanPaySettledReceipt =
    /\byour\s+transaction\s+(?:for|with)\s+an?\s+amount\s+of\s+(?:AED|Dhs?|SAR|USD|EUR|GBP|QAR|KWD|BHD|OMR)\s*[\d,.]+[\s\S]{0,180}?\bhas\s+been\s+successfully\s+paid\b/i.test(
      raw,
    );
  if (
    /rate our service|successfully redeemed|delivery associate/i.test(raw) ||
    (/thank you for using ajmanpay/i.test(raw) && !ajmanPaySettledReceipt)
  ) {
    return null;
  }

  // RTA / municipal parking confirmations:
  //   Confirmation / PlateNo-XXX / TicketNo-XXX / Fee-AED2.38 / Paid upto ...
  if (
    /\bplate(?:no|source)?\s*[-:]/i.test(raw) &&
    /\b(?:fee|paid)\s*[-:]?\s*(?:aed|dhs|[\d,])/i.test(raw)
  ) {
    // Both spellings exist: "Fee-AED2.38" and "Paid: 2 AED".
    const feeMatch =
      raw.match(/\b(?:fee|paid)\s*[-:]?\s*(?:aed|dhs)\s*([\d,]+(?:\.\d{1,2})?)/i) ??
      raw.match(/\b(?:fee|paid)\s*[-:]?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:aed|dhs)/i);
    const fils = feeMatch ? Math.round(Number(feeMatch[1].replace(/,/g, '')) * 100) : null;
    if (!fils || fils <= 0) return null;
    return {
      kind: 'transaction',
      type: 'expense',
      amountFils: fils,
      merchant: 'Parking',
      date: extractDate(raw),
      dueDay: null,
      minDueFils: null,
      card: null,
      transferHint: false,
      snapshotFils: null,
      snapshotKind: null,
      categoryGuess: 'transport',
      currency,
      reference,
      raw: source,
    };
  }

  // TWO DATES, because a message can carry two and they mean opposite things.
  //
  // `statedDate` is any date in the body — which is the right answer for a
  // REMINDER, where the deadline IS the date. `date` is the date of a posting,
  // and for that the deadline is exactly the wrong answer: extractDate takes
  // the first date-shaped token it can read, so
  //
  //   "Purchase of AED 96.00 with Credit Card 4110 at CARREFOUR, DUBAI.
  //    Avl Cr. Limit AED 5,000.00. Your statement payment due date is 26/12/2025."
  //
  // filed the purchase in December. The multi-line FAB shape was safe only by
  // accident — its own "15/12/25 22:34" line comes first and wins the race —
  // and single-line ENBD/Mashreq alerts carry no timestamp at all, so the
  // footer ran unopposed and booked the spend weeks into the future, sometimes
  // past today. Blanked here rather than inside extractDate for the same
  // reason there are two variables: on the billDue and cardStatement paths
  // that clause is the answer, and those branches read `statedDate`.
  const statedDate = extractDate(raw);
  const postingText = blank(raw, DUE_DATE_FOOTER_RE);
  const date = (getActiveMarket().id === 'SA' ? saudiTimestampDate(postingText, options) : null) ??
    extractDate(postingText) ?? fieldListPostingDate(postingText, options);
  const snapshot = extractSnapshot(raw);
  const snapshotFils = snapshot?.fils ?? null;
  let snapshotKind = snapshot?.kind ?? null;
  // On a credit card, "Avl Bal" is available CREDIT (limit headroom), not
  // money in an account — storing it as a balance made cards look rich.
  if (snapshotKind === 'balance' && card?.kind === 'credit') snapshotKind = 'limit';
  /**
   * THE ACCOUNT-SIDE LEG OF A CARD PAYMENT QUOTES THE ACCOUNT'S BALANCE, and
   * the card it names is not the account that balance belongs to.
   *
   * "AED 5,000.00 has been debited from your account 7001 towards the payment
   * of your Credit Card 4110. Available balance AED 3,000.00" resolves `card`
   * to 4110 — correctly, that is the card being paid — and the rule above then
   * relabelled the FUNDING ACCOUNT's remaining AED 3,000 as card 4110's
   * available credit. import-plan.ts and accounts.ts both write a snapshot
   * from this field, so the figure lands on the card.
   *
   * Dropped rather than re-attached: the account it describes is named in the
   * same sentence but is not this row's `card`, and inventing a second
   * snapshot target here would be guessing. Only when the phrase was a plain
   * BALANCE — an "avl limit" / "available credit" on this leg really is the
   * card's, and keeps working.
   */
  const fundingAccountBalance = snapshot?.kind === 'balance' && cardPaymentLeg(raw) === 'debit';
  const cardPaymentSnapshotFils = fundingAccountBalance ? null : snapshotFils;
  const cardPaymentSnapshotKind = fundingAccountBalance ? null : snapshotKind;

  /**
   * A collection reminder can look like a card-payment posting because it says
   * "deposit the overdue payment of AED ..." and names the credit card. No
   * payment has moved yet: the message is asking for the promised amount by a
   * future date and usually links to the statement.
   *
   * Keep the signature narrow: overdue + payment + credit-card identity + a
   * promised/deposit instruction. That combination describes the obligation,
   * not a receipt, and avoids stealing ordinary posted card-payment messages.
   */
  const overdueCardReminder = raw.match(
    /\boverdue\s+payment\s+(?:of\s+)?AED\s*([\d,]+(?:\.\d{1,2})?)\b/i,
  );
  if (
    overdueCardReminder &&
    card &&
    /\bcredit\s+card\b/i.test(raw) &&
    /\bpromis(?:e|ed|ing)\b/i.test(raw) &&
    /\bdeposit\b/i.test(raw)
  ) {
    const amountFils = Math.round(Number(overdueCardReminder[1].replace(/,/g, '')) * 100);
    if (Number.isSafeInteger(amountFils) && amountFils > 0) {
      const reminderDate = extractDueDate(raw) ?? extractDate(raw);
      return {
        kind: 'cardStatement',
        type: 'expense',
        amountFils,
        merchant: `Card •${card.last4}`,
        date: reminderDate,
        dueDay: reminderDate ? Number(reminderDate.slice(8)) : null,
        minDueFils: null,
        card: { ...card, kind: 'credit' },
        transferHint: false,
        snapshotFils,
        snapshotKind,
        categoryGuess: 'other',
        categoryDeliberate: true,
        currency,
        reference,
        raw: source,
      };
    }
  }

  /**
   * FAB also emits a terse FIELD-LIST credit with no verb at all:
   *
   *   Credit Account XXXX0004  AED 5000.00  ...  Balance AED 401913.68
   *
   * The generic direction parser quite reasonably refuses it: "Credit
   * Account" could be a product noun on an unknown sender, and without a verb
   * there is no generic posting clause. In FAB's sender-scoped grammar it is a
   * completed incoming account credit, though, and the real corpus contains a
   * repeated family of these alerts.
   *
   * Keep this sender-gated and shape-gated. The first AED figure after the
   * masked account is the movement; extractSnapshot independently reads the
   * later Balance figure. No FAB sender => no special interpretation.
   *
   * The same field list arrives with a SALARY header instead of "Account
   * activity" (the owner's own alert, account masked by them):
   *
   *   Salary Credit / Account XXXX0002 / AED 28500.00 / 26/09/2026 / Balance …
   *
   * Titled "Account credit" and left in `other`, that row is exactly what
   * shouldReviewParsedIncome parks in Review, so a salary never reached the
   * ledger. Only the HEADER before "Credit Account" can name it — a salary
   * word anywhere else in the body proves nothing about this movement — and a
   * salary ADVANCE or loan header is financing, not pay.
   */
  const fabAccountCredit = bank?.name === 'FAB'
    ? raw.match(
        /\bcredit\s+(?:account|a\/c)(?=\W)[\s\S]{0,32}?(?:[Xx*·•]+\s*)?(\d{4})\b[\s\S]{0,40}?\bAED\s*([\d,]+(?:\.\d{1,2})?)/i,
      )
    : null;
  if (fabAccountCredit) {
    const amountFils = Math.round(Number(fabAccountCredit[2].replace(/,/g, '')) * 100);
    const fabBalance = raw.match(/\bbalance\s*(?:is|:)?\s*AED\s*([\d,]+(?:\.\d{1,2})?)/i);
    const fabBalanceFils = fabBalance
      ? Math.round(Number(fabBalance[1].replace(/,/g, '')) * 100)
      : null;
    const fabHeader = raw.slice(0, fabAccountCredit.index ?? 0);
    const fabSalary = SALARY_RE.test(fabHeader) && !/\b(?:advance|loan|financ\w*)\b/i.test(fabHeader);
    const fabCategory = fabSalary ? categoryOf('Salary', 'income', overrides, 'Salary') : null;
    if (Number.isFinite(amountFils) && amountFils > 0) {
      return {
        kind: 'transaction',
        type: 'income',
        amountFils,
        merchant: fabSalary ? 'Salary' : 'Account credit',
        date,
        dueDay: null,
        minDueFils: null,
        card: { last4: fabAccountCredit[1], kind: 'account' },
        transferHint: false,
        snapshotFils: Number.isFinite(fabBalanceFils) ? fabBalanceFils : snapshotFils,
        snapshotKind: Number.isFinite(fabBalanceFils) ? 'balance' : snapshotKind,
        categoryGuess: fabCategory?.id ?? 'other',
        categoryDeliberate: fabCategory?.deliberate ?? false,
        ...(fabCategory?.pinned ? { categoryPinned: true as const } : {}),
        currency,
        reference,
        raw: source,
      };
    }
  }

  /**
   * Salik Arabic recharge confirmations can put the actual recharge as a bare
   * number after "مبلغ" while only the later remaining balance carries the
   * currency token:
   *
   *   "... اضافه مبلغ 50 ... باستخدام بطاقه ... رصيد ... 202.00 درهم"
   *
   * Generic money extraction can only see 202.00 there. Keep bare-number
   * parsing sender- and grammar-scoped instead of weakening the global parser.
   */
  const salikBareRecharge =
    /salik/i.test(options?.sender ?? '') && ARABIC_RE.test(raw)
      ? raw.match(/اضاف(?:ه)?\s+مبلغ\s*(?:قدره|بقيمه|:)?\s*([0-9][\d,]*(?:\.\d{1,2})?)/)
      : null;
  // Salik also sends a more dangerous sibling that says only "an amount was
  // added" and then quotes the NEW BALANCE. There is no transaction amount in
  // the SMS at all, so the only correct action is to refuse the row. Before
  // this guard the balance was silently imported as spending.
  if (
    /salik/i.test(options?.sender ?? '') &&
    ARABIC_RE.test(raw) &&
    /اضاف(?:ه)?\s+مبلغ\s+لحساب\s+سالك(?=\s|$)/.test(raw) &&
    /بطاق/.test(raw) &&
    /رصيد/.test(raw) &&
    !salikBareRecharge
  ) {
    return null;
  }
  if (salikBareRecharge && /بطاق/.test(raw) && /رصيد/.test(raw)) {
    const amountFils = Math.round(Number(salikBareRecharge[1].replace(/,/g, '')) * 100);
    if (Number.isSafeInteger(amountFils) && amountFils > 0 && amountFils <= MAX_PLAUSIBLE_AMOUNT_FILS) {
      return {
        kind: 'transaction',
        type: 'expense',
        amountFils,
        merchant: 'Salik',
        date,
        dueDay: null,
        minDueFils: null,
        card,
        transferHint: false,
        snapshotFils,
        snapshotKind,
        categoryGuess: 'transport',
        categoryDeliberate: true,
        currency,
        reference,
        raw: source,
      };
    }
  }

  /**
   * Some banks phrase a final refund around the original purchase rather than
   * "refund of": "Purchase amount of AED X at Y ... has been refunded".
   * The first money figure is the refund; a later available balance is only a
   * snapshot. The settled refund wording is strong enough to be bank-agnostic.
   */
  const purchaseRefund = !/\brefunded\b/i.test(raw) ? null : raw.match(
    /\bpurchase(?:\s+(?:amount|amt))?\s+(?:of\s+)?(?:[A-Z]{3}|Dhs?)\s*[\d,.]+\s+at\s+(.+?)\s+on\s+your\s+(?:credit|debit|covered|prepaid)?\s*card\b[\s\S]{0,120}?\bhas\b[\s\S]{0,24}?\brefunded\b/i,
  );
  // What the bank says HAPPENED to the purchase. "has not been refunded" is
  // no movement, and a partial refund's money is not the purchase figure this
  // branch reads; neither is a refund credit here (the refusal inspector may
  // still offer it in Review). Only the clean completed form is understood.
  const refundClause = purchaseRefund?.[0].match(/\bhas\b[\s\S]{0,24}?\brefunded\b$/i)?.[0] ?? '';
  if (purchaseRefund && /\b(?:not|never|partial(?:ly)?)\b/i.test(refundClause)) return null;
  const cleanRefund = /^has\s+been\s+(?:successfully\s+|fully\s+)?refunded$/i.test(refundClause.replace(/\s+/g, ' '));
  if (purchaseRefund) {
    const money = transactionMoney(raw);
    if (money) {
      const merchant = titleCase(purchaseRefund[1].trim().replace(/\s{2,}/g, ' '));
      return {
        kind: 'transaction',
        type: 'income',
        ...money,
        merchant: merchant || 'Refund',
        date,
        dueDay: null,
        minDueFils: null,
        card,
        transferHint: false,
        snapshotFils,
        snapshotKind,
        categoryGuess: 'other',
        // A completed refund is understood, not an unread credit — the same
        // as every other refund grammar here. Left undeliberate, the
        // income-review gate held every such Liv/ENBD refund in Review. Any
        // other wording around "refunded" stays for Review, as before.
        categoryDeliberate: cleanRefund,
        currency,
        reference,
        raw: source,
      };
    }
  }

  /**
   * Explicit merchant return receipts may not use the word "refund" at all:
   * "Return: <ref> is approved. AED 176.00 is now in your account/wallet."
   * The approved return + amount + destination is strong settled-credit
   * evidence and is intentionally sender-agnostic.
   */
  const approvedReturn = raw.match(
    /\breturn\s*:\s*[A-Z0-9-]{4,40}\s+is\s+approved\b[\s\S]{0,80}?\b(?:AED|Dhs?|SAR|USD|EUR|GBP|QAR|KWD|BHD|OMR)\s*[\d,.]+\s+is\s+now\s+in\s+your\s+(?:account|wallet)\b/i,
  );
  if (approvedReturn) {
    const amountFils = amountWithFx(raw);
    if (amountFils) {
      return {
        kind: 'transaction',
        type: 'income',
        amountFils,
        merchant: 'Refund',
        date,
        dueDay: null,
        minDueFils: null,
        card,
        transferHint: false,
        snapshotFils,
        snapshotKind,
        categoryGuess: 'other',
        categoryDeliberate: false,
        currency,
        reference,
        raw: source,
      };
    }
  }

  /**
   * Some payment gateways and insurers send a settled receipt without card or
   * account identity:
   *   "Your transaction for an amount of AED X ... was successful"
   *   "Your transaction with an amount of AED X has been successfully paid"
   *
   * The final-state verb is required; a bare "transaction amount" remains too
   * weak to import.
   */
  const settledAmountOnly = raw.match(
    /\byour\s+transaction\s+(?:for|with)\s+an?\s+amount\s+of\s+(?:AED|Dhs?|SAR|USD|EUR|GBP|QAR|KWD|BHD|OMR)\s*[\d,.]+[\s\S]{0,180}?\b(?:was\s+successful|has\s+been\s+successfully\s+paid)\b/i,
  );
  if (settledAmountOnly) {
    const amountFils = amountWithFx(raw);
    if (amountFils) {
      const insurance = /\bpremium\b|\bpolicy\s+(?:no\.?|number)\b/i.test(raw);
      const gateway = /ajmanpay/i.test(options?.sender ?? '') ? 'AjmanPay' : 'Payment';
      return {
        kind: 'transaction',
        type: 'expense',
        amountFils,
        merchant: insurance ? 'Insurance premium' : gateway,
        date,
        dueDay: null,
        minDueFils: null,
        card,
        transferHint: false,
        snapshotFils,
        snapshotKind,
        categoryGuess: 'other',
        categoryDeliberate: false,
        currency,
        reference,
        raw: source,
      };
    }
  }

  // This labelled account-side payment is a settlement even when the bank
  // omits the target card. Its account digits and balance describe funding,
  // so neither may become destination-card identity or headroom.
  const accountPaymentField = CARD_PAYMENT_ACCOUNT_FIELD_RE.test(raw);
  if (accountPaymentField && !REFUND_RE.test(raw) && !REVERSAL_RE.test(raw)) {
    const posting = raw.match(CARD_PAYMENT_ACCOUNT_POSTING_RE);
    if (!posting || Array.from(raw.matchAll(/\bamount\s*:/gi)).length !== 1 ||
        Array.from(raw.matchAll(/\bdate\s*:/gi)).length !== 1) return null;
    const accountPaymentDay = numericDate(posting[2], posting[3], posting[4]);
    if (!accountPaymentDay) return null;
    const observedDay = localIsoDay(options?.observedAt);
    if (observedDay && accountPaymentDay > observedDay) return null;
    const amountFils = Math.round(Number(posting[1].replace(/,/g, '')) * 100);
    if (!Number.isSafeInteger(amountFils) || amountFils <= 0 || amountFils > MAX_PLAUSIBLE_AMOUNT_FILS) return null;
    return {
      kind: 'cardPayment', type: 'expense', amountFils, merchant: 'Card payment',
      date: accountPaymentDay, dueDay: null, minDueFils: null, card: null,
      cardPaymentSide: 'debit', transferHint: true,
      snapshotFils: null, snapshotKind: null,
      categoryGuess: 'other', categoryDeliberate: true, currency, reference, raw: source,
    };
  }

  // Card payment received (transfer into the card) — before debit detection,
  // since these messages also contain the word "payment". Only credit cards
  // receive payments, whatever the message called the card.
  const qualifiedReceipt = card !== null && isQualifiedCardRepaymentReceipt(raw);
  if (qualifiedReceipt && !isQualifiedCardRepaymentReceipt(raw, currency)) return null;
  if (card?.kind !== 'account' && card && (CARD_PAYMENT_RE.test(raw) || qualifiedReceipt)) {
    const amountFils = amountWithFx(raw);
    if (!amountFils) return null;
    const side = qualifiedReceipt ? 'receipt' : cardPaymentLeg(raw);
    const correctedDate = side === 'receipt' ? sourceBackedReceiptDate(raw, date, options) : null;
    return {
      kind: 'cardPayment',
      type: 'expense',
      amountFils,
      merchant: `Card •${card.last4} payment`,
      date,
      ...correctedDate,
      dueDay: null,
      minDueFils: null,
      card: { ...card, kind: 'credit' },
      cardPaymentSide: side,
      transferHint: true,
      snapshotFils: cardPaymentSnapshotFils,
      snapshotKind: cardPaymentSnapshotKind,
      categoryGuess: 'other',
      categoryDeliberate: true,
      currency,
      reference,
      raw: source,
    };
  }

  // FAB-style card bill payment from the bank-account side:
  //   "Your payment instructions of AED 7,663.94 to 5492********4711 has
  //    been processed" — a transfer onto the card, never spending.
  if (/payment\s+instructions?\s+of/i.test(raw)) {
    const masked = raw.match(MASKED_PAN_RE);
    if (masked) {
      const amountFils = amountWithFx(raw);
      if (!amountFils) return null;
      return {
        // `cardPayment`, not `transaction`. This is the same event the branch
        // above reads, and only `cardPayment` is turned into an income-side
        // transfer on import — which is the only shape `allocatePayments`
        // credits. As a plain transaction the payment could never settle the
        // statement it just paid, and the card would go on reading as owed.
        kind: 'cardPayment',
        type: 'expense',
        amountFils,
        merchant: `Card •${masked[1]} payment`,
        date,
        dueDay: null,
        minDueFils: null,
        card: { last4: masked[1], kind: 'credit' },
        // The branch guard is the account-side wording itself, so this is
        // always 'debit'; it goes through the shared rule so the two card
        // payment branches can never drift apart.
        cardPaymentSide: cardPaymentLeg(raw),
        transferHint: true,
        snapshotFils: cardPaymentSnapshotFils,
        snapshotKind: cardPaymentSnapshotKind,
        categoryGuess: 'other',
        categoryDeliberate: true,
        currency,
        reference,
        raw: source,
      };
    }
  }

  // Bill-pay through the bank: "Your payment instructions of AED 313.95 to
  // homeinet for consumer number 4026 has been processed".
  //
  // "for consumer number" is the tell, and it is decisive: this is a
  // registered biller, so the payment is a bill. The payee is a nickname the
  // user chose when they set the biller up (homeinet, apthome, Offhome,
  // Villabill), which means no vocabulary can ever classify it and adding
  // names to a list would be endless. The structure is what we recognise;
  // the name becomes the title, and one correction from the user pins the
  // category for that payee forever.
  const billerPay = raw.match(
    /payment\s+instructions?\s+of\s+(?:[A-Z]{3}|Dhs?)?\s*[\d,.]+\s+to\s+(.+?)\s+for\s+consumer\s+number/i,
  );
  if (billerPay) {
    const amountFils = amountWithFx(raw);
    if (!amountFils) return null;
    const payee = billerPay[1].trim().replace(/\s{2,}/g, ' ');
    const merchant = normalizeServiceName(payee) ?? titleCase(payee);
    // A registered bill-pay nickname is not a merchant identity. Merchant-wide
    // user overrides must never classify it: "Fishbasket" can be a nickname for
    // SEWA here and a real restaurant on a card transaction elsewhere. Known
    // provider vocabulary still resolves normally; learned bill purpose is
    // applied later through the billIdentity-scoped alias layer.
    const cat = categoryOf(payee, 'expense', undefined, merchant);
    const registeredUtility =
      !cat.pinned && cat.id === 'other' && /home\s*inet|home\s*internet|villa\s*bill|apt\s*home|off\s*home/i.test(payee);
    return {
      kind: 'transaction',
      type: 'expense',
      amountFils,
      merchant,
      date,
      dueDay: null,
      minDueFils: null,
      card,
      transferHint: false,
      paymentFlowSide: 'receipt',
      snapshotFils,
      snapshotKind,
      // A consumer-number payment proves a registered biller, not what kind
      // of business it is. A user can nickname one "Fishbasket"; defaulting
      // every unknown nickname to Utilities confidently mis-filed that real
      // supplier payment. Known internet/electricity names still resolve
      // through categoryOf, while an unknown nickname stays visible in Other
      // until the user pins it once.
      categoryGuess: registeredUtility ? 'utilities' : cat.id,
      categoryDeliberate: cat.deliberate || registeredUtility,
      ...(cat.pinned ? { categoryPinned: true as const } : {}),
      currency,
      reference,
      raw: source,
    };
  }

  // Utility direct debits name the biller before the account: "AED 1,938.41
  // has been debited from your account no. 095-XXX11XXX-01 SEWA NO.-8765".
  // Without this the row title fell back to the generic "Card purchase".
  //
  // THE NAME HAS TO BE A NAME. "<WORD> NO.-<digits>" is the shape a biller
  // reference has, and it is equally the shape of the banking boilerplate that
  // follows a great many alerts: "ACCOUNT NO.-556677", "CARD NO.-4110",
  // "REF NO.-88213". Matched blindly, this branch took over the whole message,
  // titled a genuine card purchase "Account", and — because the branch also
  // forces `utilities` when the name classifies to nothing — filed it as a
  // utility bill. That is how a Starbucks run became an Account utility
  // payment, and A's invariants.test.js is what catches it.
  const NOT_A_BILLER_NAME =
    /\b(?:ACCOUNT|ACCT|A\/C|CARD|REF|REFERENCE|TXN|TRANSACTION|MOBILE|CUSTOMER|CONSUMER|INVOICE|BILL|POLICY|FILE|ORDER|TICKET|PLATE|TRN|IBAN|CHEQUE|CHECK)\b/i;
  const billerRef = raw.match(/\b([A-Z][A-Z ]{2,20}?)\s+NO\.?\s*[-:]\s*[\dX·]/);
  if (billerRef && !NOT_A_BILLER_NAME.test(billerRef[1].trim())) {
    const amountFils = amountWithFx(raw);
    if (amountFils) {
      const payee = billerRef[1].trim();
      const merchant = normalizeServiceName(payee) ?? titleCase(payee);
      // This branch is the one shape here that can be a CREDIT — a utility
      // refunding a closed account reads as "AED 412.00 has been credited ...
      // SEWA NO.-8765". Both lines below used to read `'expense'` regardless,
      // so that credit was filed `utilities`: a category the entry sheet does
      // not draw for an income row, leaving the user looking at Salary and
      // Business with neither selected. The direction is decided once and
      // both the row and its category are asked the same question.
      const type = CREDIT_WORDS.test(raw) && !DEBIT_WORDS.test(raw) ? 'income' : 'expense';
      // WHICH TEXT `categoryOf` IS ASKED ABOUT DEPENDS ON THE DIRECTION, and
      // getting that wrong survived the fix above. The two branches of
      // `categoryOf` read their argument for opposite things.
      //
      // On an EXPENSE it is a merchant-vocabulary lookup, and `payee` is the
      // shop's own name — the whole point of this branch. Handing it the raw
      // message instead would let bank boilerplate ("your ADCB CARD", "AVAILABLE
      // BALANCE") decide the category of a utility bill.
      //
      // On INCOME it is the salary/refund/reversal vocabulary, and those words
      // are never in the payee — they are in the message. Asked about "SEWA"
      // alone, `categoryOf` finds no refund word, falls through to its
      // named-payer branch and returns `business`: a refunded utility deposit,
      // four figures in this market, booked as business REVENUE. Its own
      // comment forbids exactly that ("calling a chargeback 'business income'
      // is a claim about the user's tax position that nothing in the message
      // supports"), and the branch could not see the words that would have
      // stopped it.
      //
      // `raw` rather than `payee + raw`: `payee` is a capture group OUT of
      // `raw`, so the message already contains it and concatenating adds
      // nothing but a second copy for the regexes to scan.
      const cat = categoryOf(type === 'income' ? raw : payee, type, overrides, merchant);
      return {
        kind: 'transaction',
        type,
        amountFils,
        merchant,
        date,
        dueDay: null,
        minDueFils: null,
        card,
        transferHint: false,
        snapshotFils,
        snapshotKind,
        // A reference number establishes no kind of service. Unknown payees
        // stay Other, and a user override always retains its own category.
        categoryGuess: cat.id,
        ...(cat.pinned ? { categoryPinned: true as const } : {}),
        currency,
        reference,
        raw: source,
      };
    }
  }

  // Biller-portal receipt, sent as a labelled block:
  //   Your payment to the account number ····4822 has been processed.
  //   Amount Due: AED 408.45 / Amount Paid: AED 408.45 / Remaining Balance: 0
  // "Amount Paid" is the figure that moved; "Amount Due" only happens to equal
  // it when the bill was settled in full. Naming the account beats the generic
  // fallback, and the labelled lines are not a merchant descriptor.
  //
  // ONE rule for both languages, because it is one biller sending one receipt
  // in whichever language the customer chose. The Arabic half — 56 messages
  // across five families in this corpus, the largest unread group in it —
  // states the same three things in the same order: لحساب رقم (to account
  // number), المبلغ المستحق (amount due), المبلغ المدفوع (amount PAID). It
  // fell through to the generic card path and arrived as "Card purchase",
  // with its amount taken from whichever figure came first rather than from
  // the label — which is right only for as long as the bill happens to be
  // settled in full. A PARTIAL payment would have recorded the amount DUE.
  //
  // ─── THIS IS NOT A CREDIT-CARD BILL PAYMENT. Do not make it one. ───
  //
  // It reads like one: an account number, an amount DUE, an amount PAID and a
  // REMAINING BALANCE is exactly the shape of a card settlement, and a diagnostic
  // that sees "Payment to •2543 … -681.45" filed as spending on a debit card
  // reasonably concludes the user's card payments are being lost. They are not.
  // The evidence that this payee is a BILLER and never a card:
  //
  //   - It is the same template, label for label, as the receipts pinned in
  //     parser.test.js whose own channel line says "Etisalat Mobile App" /
  //     "تطبيق إتصالات للهواتف الذكية". Only the CHANNEL differs in the samples
  //     that look card-like ("Bank Website", "جهازالمجيب الالي" = the IVR), and
  //     the channel says how the user paid, not who was paid. "Paid through my
  //     bank's website" is how people pay phone and utility bills.
  //   - The amounts are a round dirham figure plus 5% UAE VAT, every time:
  //     408.45 = 389.00, 681.45 = 649.00, 849.45 = 809.00, 450.45 = 429.00.
  //     Those are postpaid plan prices. A credit-card statement total is a
  //     month of arbitrary purchases and does not land on plan-price + VAT,
  //     twice, then repeat the identical figure for three months running.
  //   - Neither language names a card as the PAYEE. The only card field in the
  //     body is the funding instrument — "Card Number: NA" / "رقم البطاقة: NA" —
  //     and it is empty.
  //
  // The user's real card payments arrive in a different message entirely, the
  // "payment instructions of AED X to 5492********4833" shape handled above,
  // which already parses as `cardPayment`.
  //
  // What it would cost to reclassify: `transferHint` would pull a real monthly
  // telecom bill out of the spending total, a phantom CREDIT card would be
  // minted from a telecom account number, and `allocatePayments` would settle
  // a statement with money that never touched that card. Note also that the
  // corpus already contains a receipt whose payee account ends 4822 for a user
  // whose Liv DEBIT card ends 4822 — biller account fragments collide with card
  // fragments, so last-4 alone can never identify the payee. A payment credited
  // to the wrong card is worse than one credited to none.
  //
  // If a bank ever does send a card settlement in this template, the rule that
  // catches it must key on the body NAMING a credit card as the payee, and it
  // needs a real sample first.
  // The amount-first opening is ordinary bank wording on its own ("your
  // payment of AED 3,000.00 for account 4711 has been received" is also how a
  // card repayment can read), so it joins the family only when the body says
  // nothing about a card, a minimum due, an outstanding balance or a loan,
  // AND there is positive biller evidence: the channel line names a known
  // biller, or the sender ID is the biller's own (see PORTAL_RECEIVED_RE).
  // The refusal is checked first, so an e& sender never rescues a body that
  // reads like a card or loan repayment.
  const portalPay = raw.match(PORTAL_RECEIPT_RE) ?? (() => {
    const received = raw.match(PORTAL_RECEIVED_RE);
    if (!received) return null;
    // Only the receipt's own block is asked: an advert after it may say
    // "credit card", and the funding lines ("Mode of Payment : Credit Card",
    // "Card Number: 4111XXXXXXXX2518") say how the user paid, not what was paid.
    const blockEnd = (received.index ?? 0) + received[0].length;
    const tail = raw.slice(blockEnd).search(PORTAL_RECEIPT_TAIL_RE);
    const block = (tail < 0 ? raw : raw.slice(0, blockEnd + tail))
      .split('\n').filter((line) => !/^\s*(?:mode\s+of\s+payment|card\s+(?:no\.?|number))\b/i.test(line)).join('\n');
    if (PORTAL_RECEIVED_REFUSE_RE.test(block)) return null;
    // "Bank Website" names nobody; the sender may still be the biller.
    const channel = raw.match(PORTAL_CHANNEL_RE)?.[1] ?? '';
    const senderId = (options?.sender ?? '').replace(/[\s._-]/g, '');
    const billerNamed = (channel !== '' && RECEIPT_BILLERS.some(([re]) => re.test(channel))) ||
      RECEIPT_BILLER_SENDER_RE.test(senderId);
    return billerNamed ? received : null;
  })();
  if (portalPay) {
    // Last four, not first four: an unmasked account number would otherwise
    // label the row with its leading digits.
    const last4 = portalPay[1].slice(-4);
    const amountFils = Math.round(Number(portalPay[2].replace(/,/g, '')) * 100);
    // The biller names ITSELF in the channel line — "Payment Channel: Etisalat
    // Mobile App", "تم الدفع عن طريق: تطبيق إتصالات للهواتف الذكية" — and that
    // name is worth more than an account fragment: it is what groups this
    // month's bill with last month's, and what a merchant override or a
    // subscription can key on. A channel naming no biller ("Bank Website",
    // "Mode of Payment: Credit/Debit") keeps the account title, because
    // inventing a payee is the failure this whole file is built to avoid.
    const channel = raw.match(PORTAL_CHANNEL_RE)?.[1] ?? '';
    const biller = channel ? (RECEIPT_BILLERS.find(([re]) => re.test(channel))?.[1] ?? null) : null;
    const merchant = biller ?? `Payment to •${last4}`;
    if (amountFils > 0) {
      // The receipt block only; see PORTAL_RECEIPT_TAIL_RE. A user's merchant
      // override still wins, because categoryOf reads it off `merchant`.
      const blockEnd = (portalPay.index ?? 0) + portalPay[0].length;
      const tail = raw.slice(blockEnd).search(PORTAL_RECEIPT_TAIL_RE);
      const receiptText = tail < 0 ? raw : raw.slice(0, blockEnd + tail);
      const cat = categoryOf(receiptText, 'expense', overrides, merchant);
      /**
       * A RECEIPT IN THIS TEMPLATE IS A POSTPAID TELECOM BILL, EVEN WHEN THE
       * CHANNEL LINE NAMES NOBODY.
       *
       * The paragraph above is careful never to invent a PAYEE from a channel
       * that names none, and that still holds — `merchant` is untouched, and
       * "Payment to •2543" is what the row is called. This is the weaker,
       * separate claim that the row is a phone bill, and the evidence for it is
       * in the messages rather than in a hunch:
       *
       *   - The account fragment 2543 appears in this corpus TWICE in this
       *     template: once paid through "Etisalat Mobile App" and once through
       *     "Bank Website". Same biller account, two channels. The Arabic half
       *     does the same thing with "الموقع الإلكتروني لإتصالات" and the IVR.
       *     The channel says how the user paid, not who was paid — so the
       *     receipts with an anonymous channel are the same bills as the ones
       *     that name the biller, and those are already telecom.
       *   - Every amount is a round dirham figure plus exactly 5% UAE VAT:
       *     408.45 = 389.00, 681.45 = 649.00, 849.45 = 809.00, 450.45 = 429.00.
       *     Those are postpaid plan prices.
       *   - The only card field in the body is the funding instrument, and it
       *     is empty: "Card Number: NA" / "رقم البطاقة: NA".
       *
       * WHY THE ARITHMETIC IS NOT THE RULE. It cannot be: the real Arabic IVR
       * receipt paid 682.00 against 681.45 due, because you type whole dirhams
       * at a keypad. Plan-price-plus-VAT is what identifies the FAMILY, not what
       * identifies a message. The template is the rule.
       *
       * SCOPE, AND WHAT WOULD FALSIFY IT. This sits inside the `portalPay`
       * branch, so it can only ever reach a message that already matched
       * PORTAL_RECEIPT_RE — "payment to the account number NNNN … amount paid".
       * It cannot leak into the keyword tables, where "Amount Due" is also
       * credit-card-statement vocabulary and would file statements as phone
       * bills. And it defers to `cat` whenever the body decided anything at all,
       * so a user's merchant override wins, and so does a biller that names
       * itself anywhere the vocabulary can see it.
       *
       * `telecom` unlocks the relaxed bill path in subscriptions.ts, which is
       * the thing this file is otherwise careful not to hand out on a hunch.
       * Here it is the point: four AED 408.45 receipts to one account over four
       * months IS a monthly bill, and tracking it is what the user wants. The
       * exposure if this is ever wrong is a recurring bill filed as Telecom that
       * was really Utilities — a wrong label on a real bill, not a phantom one.
       *
       * If a receipt in this exact template ever turns up from a biller that is
       * not a telco, this is the line to narrow, and it will need that message
       * first.
       */
      const category: CategoryId = cat.deliberate ? cat.id : 'telecom';
      return {
        kind: 'transaction',
        type: 'expense',
        amountFils,
        merchant,
        date,
        dueDay: null,
        minDueFils: null,
        /**
         * THE ACCOUNT NUMBER IN THE HEAD IS THE BILLER'S, NOT THE USER'S.
         *
         * extractCard reads "account number ····2543" / "for account
         * XXXXX4567" as an account the user owns, and import-plan then minted
         * a phantom "Account •2543" from it and stamped the row's instrument
         * as alert-sourced. The digits belong to Etisalat; they survive only
         * as the bill identity parseSms derives from the body.
         *
         * ANY instrument carrying those last four is dropped, not only an
         * `account`: biller fragments collide with real card fragments (the
         * corpus has a 4822 biller account for a user whose Liv debit card
         * ends 4822), and crediting the payment to the wrong card is worse
         * than crediting it to none. A different instrument named elsewhere
         * (different digits) is kept.
         */
        card: card && card.last4 === last4 ? null : card,
        transferHint: false,
        // This is biller-side evidence for a payment. It remains useful when
        // captured alone, while payment-flow reconciliation can fold multiple
        // line receipts into one independently observed bank debit.
        paymentFlowSide: 'receipt',
        /**
         * EVERY FIGURE IN THIS RECEIPT BELONGS TO THE BILLER, NOT TO THE USER.
         *
         * "Remaining Balance: AED 0" is what is left owing on the ETISALAT
         * account after the bill was settled; "المبلغ المستحق: 681.45 درهم" is
         * what that account was asking for. Neither is a fact about the card or
         * the current account the money came OUT of — but this row is filed
         * against that account (it is the account the SMS arrived about), and
         * import-plan's `noteSnapshot` writes `snapshotFils`/`snapshotKind`
         * straight onto whatever account the row resolved to.
         *
         * So the generic `extractSnapshot` pass over the body did two things,
         * both silent and both wrong:
         *
         *   - the English receipt quoted a `balance` of 0, which set the paying
         *     Liv Debit Card's balance to AED 0.00 every time a telecom bill was
         *     paid, and it stayed there until a real alert overwrote it;
         *   - the Arabic receipt has no "remaining/available" prefix on its
         *     first figure, so المبلغ المستحق read as `outstanding` — and
         *     cardFigure() in cards.ts turns an `outstanding` snapshot into the
         *     headline OWED number on a credit card. Paying an AED 681.45 phone
         *     bill made a card report AED 681.45 of debt it did not have.
         *
         * This is the same mistake the card-payment branch above documents for
         * its funding-account leg, and it takes the same answer: drop the figure
         * rather than re-aim it. The account it describes is the biller's, is
         * not in the user's Accounts, and inventing a second snapshot target
         * here would be guessing.
         */
        snapshotFils: null,
        snapshotKind: null,
        categoryGuess: category,
        categoryDeliberate: true,
        ...(cat.pinned ? { categoryPinned: true as const } : {}),
        currency,
        reference,
        raw: source,
      };
    }
  }

  // HSBC account-to-account alerts put the direction in BOTH the preposition
  // and a sign suffix:
  //   "Transfer from 041-339***-001 AED 1,500.00-"  (money left)
  //   "Transfer to   041-339***-001 AED 1,500.00+"  (money arrived)
  // Requiring the pair to agree keeps a stray plus on the balance from
  // deciding direction and turns the two legs into explicit transfers rather
  // than spending/business income.
  const hsbcAccountTransfer = raw.match(
    /^from\s+hsbc:\s*\d{1,2}[a-z]{3}\d{2,4}\s+(?:(?:internet\s+banking\s+)?(?:debit|credit)\s+telegraphic\s+)?transfer\s+(from|to)\s+[\d*x.-]{6,32}\s+(?:aed|dhs?\.?)\s*([\d,]+(?:\.\d{1,2})?)\s*([+-])/i,
  );
  if (hsbcAccountTransfer) {
    const [, side, amountText, sign] = hsbcAccountTransfer;
    const agrees = (side.toLowerCase() === 'from' && sign === '-') ||
      (side.toLowerCase() === 'to' && sign === '+');
    const amountFils = Math.round(Number(amountText.replace(/,/g, '')) * 100);
    if (!agrees || !Number.isSafeInteger(amountFils) || amountFils <= 0) return null;
    return {
      kind: 'transaction',
      type: sign === '+' ? 'income' : 'expense',
      amountFils,
      merchant: 'Bank transfer',
      date,
      dueDay: null,
      minDueFils: null,
      card,
      transferHint: true,
      snapshotFils,
      snapshotKind,
      categoryGuess: 'other',
      categoryDeliberate: true,
      currency,
      reference,
      raw: source,
    };
  }

  // Telegraphic transfers / outward remittances — money moved between
  // accounts (usually abroad), not merchant spending.
  if (/issuance of telegraphic transfer|debit telegraphic transfer|^outward remittance/i.test(raw)) {
    const amountFils = amountWithFx(raw);
    if (!amountFils) return null;
    return {
      kind: 'transaction',
      type: 'expense',
      amountFils,
      merchant: /^outward remittance/i.test(raw) ? 'Outward remittance' : 'Telegraphic transfer',
      date,
      dueDay: null,
      minDueFils: null,
      card,
      transferHint: true,
      snapshotFils,
      snapshotKind,
      categoryGuess: 'other',
      currency,
      reference,
      raw: source,
    };
  }

  // HSBC-style "TT Payment to 041-339***-001 AED 1,108.00+" — an
  // inter-account transfer; "+" after the amount marks money arriving.
  if (/\btt\s+payment\b/i.test(raw)) {
    const amount = extractTtPaymentAmount(raw);
    if (!amount) return null;
    return {
      kind: 'transaction',
      ...amount,
      merchant: 'Bank transfer',
      date,
      dueDay: null,
      minDueFils: null,
      card,
      transferHint: true,
      snapshotFils,
      snapshotKind,
      categoryGuess: 'other',
      currency,
      reference,
      raw: source,
    };
  }

  // e& Arabic eBills are reminders, not postings. The same statement also
  // lists the previous balance and payments received, so the generic
  // direction detector sees credit language and refuses the bill-due path.
  // Read only the exact labelled total/deadline sentence, and require e&'s
  // own bill markers so an arbitrary Arabic amount cannot become a reminder.
  const arabicEandBill = raw.match(
    /اجمالي\s+المبلغ\s+المستحق\s+دفعه\s+قبل\s+تاريخ\s+\d{1,2}\s+[\u0600-\u06ff]+\s+\d{4}\s+هو\s*:\s*([\d,]+(?:\.\d{1,2})?)\s*\.?\s*درهم(?:ا)?/,
  );
  if (
    arabicEandBill &&
    /فاتورتك\s+لشهر/.test(raw) &&
    /(?:e&\s*uae|eand\.ae|اي\s+اند|اتصالات|\betisalat\b)/i.test(raw)
  ) {
    const dueDate = extractDueDate(raw);
    const amountFils = Math.round(Number(arabicEandBill[1].replace(/,/g, '')) * 100);
    if (!dueDate || !Number.isSafeInteger(amountFils) || amountFils <= 0) return null;
    return {
      kind: 'billDue',
      type: 'expense',
      amountFils,
      merchant: 'E&',
      date: dueDate,
      dueDay: Number(dueDate.slice(8)),
      minDueFils: null,
      card: null,
      transferHint: false,
      snapshotFils,
      snapshotKind,
      categoryGuess: 'telecom',
      categoryDeliberate: true,
      currency,
      reference,
      raw: source,
    };
  }

  /**
   * e& / Etisalat's Arabic DUE reminders use a different sentence from the
   * monthly eBill above. They say the bill is due today / nearing its due date,
   * and ask the customer to pay "مبلغ وقدره <amount> درهماً". Those are
   * obligations, not postings.
   *
   * This stays content-gated rather than Arabic-wide: the body must name
   * Etisalat, contain an actual bill noun, explicit due vocabulary, and quote a
   * dirham amount. A promotion from the same sender cannot satisfy all four.
   */
  const arabicEtisalatDueAmount = raw.match(
    /(?:مبلغ\s+وقدره|مبلغ|اجمالي\s+المبلغ(?:\s+المستحق)?)\s*([\d,]+(?:\.\d{1,2})?)\s*درهم(?:ا|اً)?/,
  );
  if (
    arabicEtisalatDueAmount &&
    /(?:اتصالات|e&\s*uae|eand\.ae|اي\s+اند|\betisalat\b)/i.test(raw) &&
    /فاتورتك|الفاتوره|فاتوره/.test(raw) &&
    /موعد\s+(?:ال)?استحقاق|تاريخ\s+(?:ال)?استحقاق|مستحق\s+الدفع|مستحقه\s+الدفع|يرجي\s+سداد|يرجى\s+سداد|يرجي\s+دفع|يرجى\s+دفع/.test(raw)
  ) {
    const amountFils = Math.round(Number(arabicEtisalatDueAmount[1].replace(/,/g, '')) * 100);
    if (Number.isSafeInteger(amountFils) && amountFils > 0) {
      // Inside this branch the date is already guarded by explicit Arabic due
      // vocabulary, so a plain numeric date is the deadline rather than (say)
      // a transaction date. This covers "موعد الاستحقاق 25/09/2026".
      const dueDate = extractDueDate(raw) ?? extractDate(raw);
      return {
        kind: 'billDue',
        type: 'expense',
        amountFils,
        merchant: 'E&',
        date: dueDate,
        dueDay: dueDate ? Number(dueDate.slice(8)) : null,
        minDueFils: null,
        card: null,
        transferHint: false,
        snapshotFils,
        snapshotKind,
        categoryGuess: 'telecom',
        categoryDeliberate: true,
        currency,
        reference,
        raw: source,
      };
    }
  }

  /**
   * du collection reminders restate the billing period and amount, then give a
   * deadline. Their footer may also say "if you've already paid", which makes a
   * word-only direction detector look like money moved even though this is only
   * an obligation. Bind the amount and deadline to the same du bill clause.
   */
  const duDatedBillDue = raw.match(
    /\bbill\s+of\s+(?:AED|Dhs?)\s*([\d,]+(?:\.\d{1,2})?)[\s\S]{0,180}?\bdu\s+account\b[\s\S]{0,120}?\bdue\s+on\s+(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?!\d)/i,
  );
  if (duDatedBillDue && !SETTLED_MOVEMENT_RE.test(raw)) {
    const amountFils = Math.round(Number(duDatedBillDue[1].replace(/,/g, '')) * 100);
    const dueDate = numericDate(duDatedBillDue[2], duDatedBillDue[3], duDatedBillDue[4]);
    if (Number.isSafeInteger(amountFils) && amountFils > 0 && dueDate) {
      return {
        kind: 'billDue',
        type: 'expense',
        amountFils,
        merchant: 'Du',
        date: dueDate,
        dueDay: Number(dueDate.slice(8)),
        minDueFils: null,
        card: null,
        transferHint: false,
        snapshotFils,
        snapshotKind,
        categoryGuess: 'telecom',
        categoryDeliberate: true,
        currency,
        reference,
        raw: source,
      };
    }
  }

  // An overdue du statement with no deadline must not become spending. Without
  // a concrete due day the Bills model cannot safely create an obligation, so
  // keep it non-posting until a dated reminder arrives.
  if (
    /\boverdue\s+bill\b/i.test(raw) &&
    /\bdu\s+account\b/i.test(raw) &&
    /\boverdue\b[^.\n]{0,48}?(?:AED|Dhs?)\s*[\d,]+(?:\.\d{1,2})?/i.test(raw) &&
    !SETTLED_MOVEMENT_RE.test(raw)
  ) return null;

  // A readable minimum plus card-statement context is not a money movement,
  // even when a compact/malformed deadline cannot satisfy BILL_DUE_WORDS.
  // Flattened history can contain "Pymt due2022-06-06"; falling through there
  // promoted its minimum into spending. Purchase verbs retain their own path.
  if (
    (card || /\b(?:credit|covered)\s*card\b|\bcard\s+statement\b/i.test(raw)) &&
    STATEMENT_RE.test(raw) &&
    !STATEMENT_TXN_BLOCK_RE.test(raw) &&
    (MIN_DUE_RE.test(raw) || AR_MIN_DUE_RE.test(raw)) &&
    statementTotalFils(raw) === null
  ) return null;

  // A card statement with no digits in it is still a statement.
  //
  // Without a card there is nothing to attach a due to, so this fell through
  // to the generic path — and an ADCB "statement is ready. Total due AED
  // 714.74, minimum due AED 100.00" imported as a bill from a payee called
  // "Bill payment", with the due attached to nothing. A message announcing a
  // CARD bill has to stay a card statement, so the import planner can hand it
  // to the one credit card that bank issued (import-plan.ts does exactly that,
  // and refuses when more than one card is eligible).
  //
  // Deliberately narrow: it demands "credit card", the Sharia-compliant
  // synonym "covered card", or "card statement", so a utility bill that
  // happens to say "total amount due" still reaches the billDue path it
  // belongs to.
  if (
    !card &&
    /\b(?:credit|covered)\s*card\b|\bcard\s+statement\b/i.test(raw) &&
    STATEMENT_RE.test(raw) &&
    BILL_DUE_WORDS.test(raw) &&
    !STATEMENT_TXN_BLOCK_RE.test(raw)
  ) {
    const amountFils = statementTotalFils(raw);
    if (!amountFils) return null;
    const minDueFils = statementMinimumFils(raw, amountFils);
    const dueDate = extractDueDate(raw);
    return {
      kind: 'cardStatement',
      type: 'expense',
      amountFils,
      merchant: 'Card statement',
      date: dueDate,
      dueDay: dueDate ? Number(dueDate.slice(8)) : extractDueDay(raw),
      ...(() => { const issued = extractStatementIssueDate(raw, dueDate); return issued ? { statementDate: issued } : {}; })(),
      minDueFils,
      card: null,
      transferHint: false,
      snapshotFils,
      snapshotKind,
      categoryGuess: 'other',
      categoryDeliberate: true,
      currency,
      reference,
      raw: source,
    };
  }

  // Credit-card statement with dues. Statements only exist for credit cards.
  // Purchase-style verbs mean this is a transaction with a "statement due"
  // footer, not the statement itself ("if already paid" footers must NOT
  // disqualify a real due reminder, so this deliberately excludes "paid").
  if (card && STATEMENT_RE.test(raw) && BILL_DUE_WORDS.test(raw) && !STATEMENT_TXN_BLOCK_RE.test(raw)) {
    // "Min payment of AED100 ... Total billed amt is AED1174.49" — the
    // stated total beats first-amount extraction (which would grab the min).
    // Arabic states both figures the same way English does, and if the total
    // is not read the row records the MINIMUM instead — AED 162 for a AED
    // 3,240 statement.
    const amountFils = statementTotalFils(raw);
    if (!amountFils) return null;
    const minDueFils = statementMinimumFils(raw, amountFils);
    const statementDue = extractDueDate(raw);
    return {
      kind: 'cardStatement',
      type: 'expense',
      amountFils,
      merchant: `Card •${card.last4}`,
      // A STATED deadline beats any other date in the body. "on" introduces
      // the generation date as readily as the deadline, so a statement that
      // said "Generated on 30/12/2026. Please pay by Jul 19 2027" was filed as
      // due seven months before the money was owed — and the Bills tab, the
      // overdue badge and the payment-matching window are all built on this
      // figure. Only this branch does it: on a purchase, "on <date>" IS the
      // date, and the "statement due on 27/07" footer such alerts carry must
      // keep losing to the transaction's own timestamp.
      date: statementDue,
      dueDay: statementDue ? Number(statementDue.slice(8)) : extractDueDay(raw),
      ...(() => { const issued = extractStatementIssueDate(raw, statementDue); return issued ? { statementDate: issued } : {}; })(),
      minDueFils,
      card: { ...card, kind: 'credit' },
      transferHint: false,
      snapshotFils,
      snapshotKind,
      categoryGuess: 'other',
      currency,
      reference,
      raw: source,
    };
  }

  // A statement ANNOUNCEMENT that reached here is informational. The two
  // statement branches above need a deadline or a readable minimum-due label;
  // "Your credit-card statement is ready. Total amount due AED 1,800.00;
  // minimum payment AED 90.00" has neither, and fell through to the generic
  // path as a AED 1,800 purchase. The total is a debt, not a movement.
  if (
    STATEMENT_ANNOUNCEMENT_RE.test(raw) &&
    statementTotalFils(raw) !== null &&
    !STATEMENT_TXN_BLOCK_RE.test(raw) &&
    !SETTLED_MOVEMENT_RE.test(raw)
  ) {
    return null;
  }

  // URLs carry misleading words ("sewapayment.tiny.us" is not a payment).
  // ...and a government-support deposit's usage note is not a movement.
  const prose = blank(blank(raw.replace(/https?:\/\/\S+/gi, ' '), AR_USAGE_NOTE_RE), FUTURE_FOOTER_SENTENCE_RE);
  // ...and so do the two clauses a reminder signs off with. See
  // HYPOTHETICAL_PAYMENT_RE: the direction WORDS read the body without them,
  // while every clause test below still reads `prose` in full.
  // ...and neither is a SHOP'S NAME. maskMerchantNames blanks the descriptor
  // the payee grammar reads, and it is applied here for exactly the reason it
  // was applied to the decline patterns: a word inside a trade name is not a
  // statement about the transaction. CREDIT_WORDS matches a bare
  // `credit(?:ed)?` guarded only against "credit card|limit|line|score|
  // facility", so
  //
  //   "AED 45.00 at CREDIT SUISSE DUBAI using Card 4110 on 30/07/2026"
  //
  // came back as INCOME — a AED 45 purchase became AED 45 of revenue, a 2x
  // swing decided by the shop's surname. ("using Card 4110" is not a debit
  // word either: DEBIT_WORDS' via/using/through alternative needs an explicit
  // card KIND in front of "card".) The clause tests below are untouched and
  // still read `prose` in full, so a direction stated in the sentence always
  // beats this, which is the order this file already insists on.
  const stated = blank(blank(
    blank(maskMerchantNames(prose), HYPOTHETICAL_PAYMENT_RE),
    PAYMENT_INSTRUCTION_RE,
  ), AR_DESTINATION_FIELD_VALUE_RE);
  // "A CREDIT transaction of AED 18,000.00 has been processed on your account
  // … Description: SALARY" is money arriving, yet DEBIT_WORDS' bare
  // "transaction of" booked it as an AED 18,000 expense titled "Account
  // debit". The phrase is exempted only when NOTHING else in the body is
  // purchase evidence — no card, merchant, POS or "at <payee>" — so "Visa
  // Credit transaction of AED 350.00 at NOON.COM on card …" and "Credit
  // Transaction Amount … Merchant … Card …" stay the card purchases they are.
  // Any other debit word still counts.
  const creditTransactionOnly =
    CREDIT_TRANSACTION_RE.test(stated) && !CREDIT_TRANSACTION_PURCHASE_RE.test(prose) &&
    !DEBIT_WORDS.test(blank(stated, CREDIT_TRANSACTION_ALL_RE));
  const arabicOwnAccountOutgoing = AR_OWN_ACCOUNT_OUTGOING_RE.test(raw) || AR_OWN_JAR_RE.test(raw);
  const saudiHeadings = getActiveMarket().id === 'SA';
  const statedCredit = CREDIT_WORDS.test(stated) || AR_FILLED_HEADING_RE.test(prose);
  // "PoS By:" is direction only when nothing else states one: "PoS By:… At:
  // PANDA Refund" is money coming back.
  const hasDebit = !creditTransactionOnly && (DEBIT_WORDS.test(statedCredit ? blank(stated, AR_MEANS_RE) : stated) || SENT_MONEY_RE.test(prose) ||
    arabicOwnAccountOutgoing || AR_UNLABELLED_LOCAL_TRANSFER_OUT_RE.test(raw) ||
    (saudiHeadings && (SA_TRANSFER_OUT_HEADING_RE.test(raw) ||
      (SA_POS_BY_HEADING_RE.test(raw) && !statedCredit))));
  const hasCredit = statedCredit || (saudiHeadings && SA_TRANSFER_IN_HEADING_RE.test(raw));
  // Carrier-billed store purchases ("App Store & Google Play bill") are
  // receipts, never utility bills — treating them as dues produced garbage
  // reminders with balance-sized amounts.
  const carrierBilling = /app\s*store|google play|play store|itunes/i.test(raw);
  const isBillDue = ((BILL_DUE_WORDS.test(raw) && !hasDebit) || AR_BILL_ISSUED_RE.test(raw)) && !hasCredit && !carrierBilling;

  // A refund or reversal reverses spending: money coming back IN, whatever
  // verbs the message uses ("Purchase amount of AED X ... has been refunded").
  // A refund side note never decides direction, and an ambiguous one never auto-posts (refundSideNotes, review 1e2ad89f).
  const refundNotes = refundSideNotes(prose);
  if (refundNotes.ambiguous) return null;
  const isIncomingCreditReversal = INCOMING_CREDIT_REVERSAL_RE.test(prose);
  const isRefund = !isIncomingCreditReversal &&
    // A blanked side note is not a reversal statement either ("… is not returned to your card", "… and was later reversed").
    (REFUND_RE.test(withoutInProcessRefundSentences(refundNotes.body)) || REVERSAL_RE.test(withoutInProcessRefundSentences(refundNotes.body)) || arabicPurchaseRefundHeader ||
      REFUND_HEADING_RE.test(prose));

  if (PROMO_RE.test(raw) && !TXN_EVIDENCE_RE.test(raw)) return null;
  // "AED 500.00 has been reversed to your Card ending 1234" names no verb from
  // either list and used to die right here — money returned, silently dropped.
  //
  // A TERSE FIELD-LIST ALERT names no verb either: "Txn alert: AED 45.00,
  // TALABAT, Credit Card 4110, 30/07/2026." The debit twin survived only by
  // accident — bare "debit" is in DEBIT_WORDS, while "credit" is guarded
  // against the noun phrase "Credit Card", so the identical alert parsed on a
  // debit card and vanished on a credit card. hasPostedEvidence already
  // encodes what a posting looks like without a verb (amount + card +
  // merchant); defer to it rather than requiring vocabulary the bank did not
  // use. Direction resolves below, and with no credit clause it settles on
  // expense — which is what a card alert with a merchant always is.
  if (!hasDebit && !hasCredit && !isRefund && !isBillDue && !hasPostedEvidence(raw, card)) {
    return null;
  }

  const money = transactionMoney(raw);
  if (!money) return null;

  // Direction is decided by the clause that says WHERE the money went, and
  // only falls back to the word lists when no clause said. An unordered race
  // between the two lists is what booked salaries as expenses and card
  // purchases as revenue: both lists match on the same sentence all the time.
  //
  // "credited to your account" settles it on its own. Those messages carry a
  // reference line naming the sender — "...B/O DELIVERY HERO TALABAT DB LLC
  // Talabat Biweekly Payment" — and the word Payment in it was enough to trip
  // the debit test, filing an incoming payout as spending.
  // ...and a credit clause whose credited ACCOUNT belongs to a biller is not a
  // credit at all: "Your payment of AED 200.00 has been credited to your du
  // account" is a phone bill being settled, and reading "credited to your" as
  // direction booked it as AED 200 of income. The payee has to be NAMED —
  // "credited to your account 1234" with a rising balance in the same sentence
  // is money arriving, and reading the bare noun as a biller turned it into an
  // expense: the same 2x swing pointed the other way.
  const billerPaid = billerSettlement(prose);
  // "... is not refunded to your card" in a blanked refund side note is no credit clause either.
  const creditClause = CREDIT_CLAUSE_RE.test(refundNotes.body) && !billerPaid;
  const debitClause = DEBIT_CLAUSE_RE.test(prose);
  const type: TransactionType = isBillDue || billerPaid || isIncomingCreditReversal ||
    arabicOwnAccountOutgoing
    ? 'expense'
    : isRefund || (creditClause && !debitClause)
      ? 'income'
      : debitClause || hasDebit || !hasCredit
        ? 'expense'
        : 'income';

  // A message whose only movement is that money WAS CREDITED cannot be
  // spending. "Your payment of AED 410.00 has been credited. Thank you" names
  // no destination; "payment" satisfied DEBIT_WORDS and booked it as an
  // expense. With no debit clause and no biller/bill/reversal explanation the
  // direction is unknown, so the alert goes to Review instead of guessing.
  if (type === 'expense' && !debitClause && !billerPaid && !isBillDue && !isIncomingCreditReversal &&
    CREDITED_PASSIVE_RE.test(stated) && !DEBITED_PASSIVE_RE.test(stated)) {
    return null;
  }
  // The field list of fabAccountCredit from nobody we know ("Credit Account XXXX0099
  // AED 320.00 Value Date …"): its first word is the side, so it is no expense.
  if (type === 'expense' && !debitClause && CREDIT_FIELD_LIST_RE.test(stated)) return null;
  // "Payment received AED 80.00." is the same case in the receipt voice: the
  // noun "payment" was its only debit word. Card repayments and account
  // credits with a stated destination were read above; a biller's or bill's
  // receipt ("Payment received for your DEWA bill") is the reader's expense.
  if (type === 'expense' && !debitClause && !billerPaid && !isBillDue && !isIncomingCreditReversal &&
    // The instrument's name ("into your debit card") is no debit word either.
    PAYMENT_RECEIVED_RE.test(stated) && !DEBIT_WORDS.test(blank(blank(stated, PAYMENT_RECEIVED_ALL_RE), RECEIVING_CARD_NAME_RE)) &&
    !SENT_MONEY_RE.test(prose) && !arabicOwnAccountOutgoing && !/\bbills?\b|\binvoice\b|فاتور/iu.test(prose)) {
    return null;
  }
  // A transfer REQUEST acknowledgement ("Request received for fund transfer of
  // AED 7,546", "Fund Transfer request of AED 3,000.00 ... received") says the
  // bank took an instruction; "received" is about the request, not money in.
  // With no clause crediting the reader's account it is never income.
  if (type === 'income' && !creditClause && TRANSFER_REQUEST_ACK_RE.test(stated)) return null;
  // A prepaid/travel card "was loaded with SAR 100" moves the reader's own
  // money onto their own card: neither spending nor income. Review decides.
  if (PREPAID_CARD_LOAD_RE.test(stated)) return null;

  let merchant = '';
  /** The descriptor before cleanup — ".com" survives here, so Capital.com and
   *  Name.com can still be recognised as the services they are. */
  let descriptor = '';
  /**
   * The body the PAYEE grammar reads: the same text with the bank's own
   * call-centre footer blanked out. Length-preserving, so the Arabic path can
   * still slice a name out of `clean` at these offsets.
   */
  const contactFreeText = blank(CALLING_FROM_RE.test(raw) ? blank(raw, CONTACT_FOOTER_RE) : raw, AR_USAGE_NOTE_RE);
  const payeeText = PROMO_SENTENCE_TRIGGER_RE.test(contactFreeText)
    ? blank(contactFreeText, PROMO_SENTENCE_RE)
    : contactFreeText;
  // English first in BOTH branches, always. On a bilingual body the two halves
  // name the same shop, and the Latin spelling is the one SERVICE_NAMES,
  // cleanDescriptor's acquirer heuristics, the merchant-override keys and
  // subscription grouping are all built around — resolving to "كارفور" when
  // "CARREFOUR" is right there would fragment every one of them.
  if (isBillDue) {
    const billMatch = raw.match(BILL_MERCHANT_RE);
    merchant = billMatch ? billMatch[1].trim() : extractMerchant(payeeText, MERCHANT_RE);
    if (!merchant) {
      const arBill = raw.match(AR_BILL_MERCHANT_RE);
      merchant = arBill ? sliceUnfolded(clean, arBill) : extractArabicMerchant(payeeText, clean);
    }
    // A utility reminder often names the biller only in its footer/domain:
    // "view SEWA magazine" / sewa.gov.ae, or an e& self-care link. The due
    // grammar correctly reads the amount and deadline but the generic payee
    // grammar has nothing to capture, leaving a structurally-known bill titled
    // "Bill payment". That title is deliberately refused by import-plan,
    // which meant the reminder vanished before Bills could ever show it.
    // Service-name normalization is a closed, tested vocabulary and is safer
    // than widening the payee regex over arbitrary footer prose.
    const namedBiller = normalizeServiceName(raw);
    if (namedBiller) merchant = namedBiller;
  } else {
    merchant = PARTY_AND_BANK_RE.exec(clean)?.[1].trim() ?? '';
    if (!merchant) merchant = extractMerchant(payeeText, MERCHANT_RE);
    if (!merchant) merchant = extractArabicMerchant(payeeText, clean);
    if (!merchant) merchant = NUMBERED_PAYEE_RE.exec(clean)?.[1].trim() ?? '';
    if (!merchant) {
      const gateway = raw.match(GATEWAY_URL_MERCHANT_RE);
      if (gateway) merchant = gateway[1].trim();
    }
    // The bank's own channel code in front of the payee: "MB BILL DR:ETISALAT
    // TELEP DUBAI". Runs through cleanDescriptor like any other descriptor, so
    // the trailing emirate is peeled the same way it is everywhere else.
    if (!merchant) {
      const channelBill = raw.match(CHANNEL_BILL_MERCHANT_RE);
      if (channelBill) merchant = cleanDescriptor(channelBill[1].trim());
    }
    if (!merchant) {
      const paymentFor = raw.match(PAYMENT_FOR_RE);
      if (paymentFor) merchant = paymentFor[1].trim();
    }
    // "...credited to your du account 1234567", "...received towards your DEWA
    // account" — the biller names itself before the noun, with none of the
    // prepositions MERCHANT_RE looks for.
    if (!merchant && billerPaid) merchant = billerPaid;
    // "...received for your electricity bill using card 1234" — the same
    // shape with the bill noun instead. BILL_MERCHANT_RE already reads it for
    // reminders; a POSTED bill payment deserves the same title rather than
    // the generic "Card purchase".
    if (!merchant && type === 'expense') {
      const billName = raw.match(BILL_MERCHANT_RE);
      if (billName) merchant = billName[1].trim();
    }
  }
  const explicitOwnAccountMove = /\b(?:transferred|moved|sent)\b[^.\n]{0,96}\bfrom\s+(?:your|my)\s+(?:account|a\/?c)\b[^.\n]{0,96}\b(?:to|into)\s+(?:(?:your|my)(?:\s+(?:own|other|new|second|current|salary|joint|call|fixed|i?-?sav(?:e|er|ings?)|investment|deposit|goal|usd|eur|gbp|multi-?currency)){0,3}|another\s+of\s+(?:your|my)|another|own)\s+(?:accounts?|a\/?c)\b/i.test(raw);
  const ownedDestinationMove = OWN_DESTINATION_RE.test(prose) && OUTGOING_MOVE_RE.test(prose);
  let transferHint =
    !isBillDue &&
    (explicitOwnAccountMove || TRANSFER_HINT_RE.test(raw) ||
      ownedDestinationMove || arabicOwnAccountOutgoing);
  descriptor = merchant;
  /** The payee as the bank wrote it, before any cleanup (see isCardPurchaseMessage). */
  let payeeAsWritten = merchant;
  merchant = cleanDescriptor(merchant);
  // A billing period is not a merchant. Some provider confirmations say
  // "...for August" before naming e& elsewhere in the body; the generic payee
  // grammar used to promote that month to the shop name. Once the false
  // descriptor is rejected, a closed service identity in the same message is
  // stronger evidence and gives the receipt its actual provider.
  if (/^(?:january|february|march|april|may|june|july|august|september|october|november|december)$/i.test(merchant)) {
    merchant = normalizeServiceName(raw) ?? '';
  }
  // HSBC embeds the merchant BEFORE the verb:
  //   "From HSBC: 30AUG23 MINISTRY OF HUMAN RE Purchase from 041-..."
  if (!merchant) {
    const hsbc = raw.match(/from hsbc:\s*\d{1,2}[a-z]{3}\d{2,4}\s+(.{3,40}?)\s+purchase from/i);
    if (hsbc) merchant = hsbc[1].trim();
    if (hsbc) payeeAsWritten = hsbc[1];
  }
  // Multi-line formats: the merchant sits on its own line after the amount.
  if (!merchant && !isBillDue && type === 'expense' && !transferHint) {
    const lineMerchant = merchantFromLines(raw);
    if (lineMerchant) merchant = lineMerchant;
  }
  // A known service named anywhere beats the looser payee heuristics below
  // ("WWW.GRAB.COM, BANGKOK" must resolve to Grab, not "for exact amt").
  if (!merchant && !isBillDue && type === 'expense' && !transferHint) {
    const svc = normalizeServiceName(raw);
    if (svc) merchant = svc;
  }
  // Transfer rails name the rail, not a shop: "for a FastPay transfer to
  // Khalid Rashid", "MOBILE BANKING TRANSFER TO AE····0021...", "for Fund
  // Transfer through Liv app". The money did leave, so these stay expenses —
  // but calling them "Card purchase" was wrong twice over, and a row that
  // reads "Transfer to Khalid Rashid" needs no category at all.
  let structuralMerchant = false;
  let peerPaymentTitle = false;
  const channelTransfer = !isBillDue && type === 'expense' &&
    /\b(?:debited|deducted)\b/i.test(prose) &&
    /\b(?:for|towards)\s+(?:an?\s+)?(?:funds?\s+)?transfer\s+(?:through|via|using)\s+(?:(?:personal|business|corporate)\s+)?(?:internet|online|mobile|digital)\s+banking\b/i.test(prose) &&
    !FEE_RE.test(prose);
  if (channelTransfer) {
    merchant = 'Outgoing transfer';
    structuralMerchant = true;
    transferHint = true;
  }
  if (isIncomingCreditReversal) {
    merchant = 'Credit reversal';
    structuralMerchant = true;
  } else if (explicitOwnAccountMove || ownedDestinationMove || arabicOwnAccountOutgoing) {
    merchant = 'Own account transfer';
    structuralMerchant = true;
  }
  // "RULE TRANSFER TO SAVINGS WITH ONE-SHOT SAVING" — an automated sweep into
  // the user's own savings pot. It is the clearest possible self-transfer, and
  // three of them were being counted as spending.
  const bankOwnedDestination = bank?.ownPot
    ? new RegExp(
        `\\b(?:to|into)\\s+(?:your\\s+)?(?:${bank.ownPot.source})`,
        'i',
      )
    : null;
  const bankOwnedMovement =
    bankOwnedDestination?.test(raw) === true &&
    ((type === 'expense' && /\b(?:debited|deducted|sent|moved)\b/i.test(raw)) ||
      /(?:\brule\s+transfer\b|\btransfer(?:red)?\b|\bmoved\b|\bsweep\b)/i.test(raw) ||
      /\bto\b[^.\n]{0,60}\bfrom\b/i.test(raw));
  if (
    !isBillDue &&
    // A savings pot has a NAME, and the name is rarely the word "savings":
    // Liv calls its default one "Emergency Funds" and sweeps into it with a
    // "RULE TRANSFER". Two of those, at AED 7,000 and AED 4,000, were being
    // counted as a month's spending.
    //
    // The two branded pot nouns are here because they are self-identifying:
    // Wio's product is a "Saving Space", and "LIV GOAL <name>" names the bank
    // before the noun, so neither can be mistaken for a shop; nor can "your
    // Goal Account", where an iPhone's notice names no bank. The bare nouns
    // (a "GOAL", a "SPACE", a "POT" with no brand in front) are NOT here —
    // they only become readable once the sender says which bank sent this,
    // which is what bank.ownPot below is for.
    (/transfer to savings|savings? (?:rule|goal|pot|plan)\b|round-?up saving|\brule\s+transfer\b|one-?shot\s+sav|\bemergency\s+funds?\b|\bsaving\s+spaces?\b|\bliv\s+goals?\b|\byour\s+goal\s+account\b/i.test(
      raw,
    ) ||
      // Sender-gated: money moving to one of THIS bank's explicitly named own
      // products. The bank brand alone is not enough: external salary and P2P
      // income are routinely described as "transferred to your FAB account".
      // The real "TO LIV FROM EMERGENCY FUNDS" form is already covered by the
      // explicit savings-pot evidence above.
      bankOwnedMovement)
  ) {
    merchant = 'Savings transfer';
    structuralMerchant = true;
    transferHint = true;
  }

  if (!isBillDue && type === 'expense') {
    const completedNamed = raw.match(
      /\byou(?:'ve|\s+have)\s+successfully\s+transferred\s+[A-Z]{3}\s+[\d,]+(?:\.\d{1,3})?\s+to\s+([A-Za-z][A-Za-z .'-]{0,40}?)\s*(?:[.;]|$)/i,
    );
    const named = raw.match(
      /\b(?:fastpay|instant|local|domestic|international|fund|mobile\s+banking)\s+transfer\s+to\s+([A-Za-z][A-Za-z .'\-]{2,40}?)\s*(?:[.,;]|\bif\b|$)/i,
    );
    // Careem Pay sends money to a PERSON through the card: the descriptor
    // "CAREEM PAY TO DHARAM" names the payee, and reading it as a Careem ride
    // filed person-to-person payments as Transport. "CAREEM PAY SALIK" (a toll
    // top-up, no "TO") is a purchase and stays one.
    const careemPayPeer = raw.match(
      /\bat\s+careem\s+pay\s+to\s+(?!careem\b)([A-Za-z][A-Za-z .'\-]{1,40}?)\s*\*?\s*(?:[.,;]|$|(?=\s+on\s+\d))/i,
    );
    const namedPayee = completedNamed?.[1] ?? named?.[1];
    if (namedPayee) {
      merchant = `Transfer to ${namedPayee.trim().replace(/\s{2,}/g, ' ')}`;
      structuralMerchant = true;
    } else if (careemPayPeer) {
      merchant = `Transfer to ${titleCase(careemPayPeer[1].trim().replace(/\s{2,}/g, ' '))}`;
      structuralMerchant = true;
      // The category reads the title, not the body: "careem" in the body is
      // the rail, and would file the payment as a ride.
      peerPaymentTitle = true;
    } else if (/\btransfer\s+to\s+[A-Z]{2}[\dX·•]/i.test(raw)) {
      merchant = 'Bank transfer';
      structuralMerchant = true;
    } else if (
      !merchant &&
      // "your funds transfer request of AED 4,070.80 to IBAN/Account/Card
      // XXXX8575 has been processed" — this bank never writes "fund transfer"
      // in the singular, and the request wording puts a word between the noun
      // and the destination, so neither existing spelling matched. Thirty-six
      // real transfers were counted as spending at a shop called "Iban/".
      /\bfunds?\s+transfer\b|\bfunds?\s+transferred\b/i.test(raw)
    ) {
      merchant = 'Outgoing transfer';
      structuralMerchant = true;
    }
  }

  // "debited ... for SALIK on", "sent to Dubai Islamic Bank as per your
  // Direct Debit instructions" — payee named after "for" / "sent to".
  if (!merchant && !isBillDue && type === 'expense' && !transferHint) {
    const payeeRe =
      /\b(?:for|sent\s+to)\s+([A-Za-z][A-Za-z &.'\-]{2,40}?)\s*(?:[.,;]|\bon\b|\bas\s+per\b|\bthrough\b|$)/gi;
    for (const m of raw.matchAll(payeeRe)) {
      const candidate = m[1].trim();
      // "…deducted from your account 1711 for VAT on toll transaction(s)
      // during June 2026" — a tax is what the money WAS, not who received it,
      // and the row arrived titled "Vat". The structural "VAT fee" title
      // below says the same thing without inventing a payee.
      if (/^vat\b|^value\s+added\s+tax\b/i.test(candidate)) continue;
      if (/^(?:aed|dhs|sar|usd|eur|gbp|your|the|payment|consumer|exact|pay\b|using|below)/i.test(candidate)) continue;
      if ((candidate.match(/[A-Za-z]/g) ?? []).length < 3) continue;
      merchant = candidate.replace(/\s+(?:PJSC|LLC|PSC|FZE)$/i, '').trim();
      break;
    }
  }
  // A Saudi purchase list names the shop on its own line: "Online Purchase / … / At: HARVARD B", "From: ANTHRO". Without it
  // the list's own fee line titled the row "Bank fee".
  if (!merchant && getActiveMarket().id === 'SA' && type === 'expense' && !transferHint && /^\s*(?:online|pos|e-?commerce|international|internet)\s+purchase\b/i.test(raw)) {
    const named = /\n[ \t]*(?:at|from|merchant)[ \t]*:[ \t]*(\p{L}[^\n:]{1,58})(?=\n|$)/iu.exec(raw)?.[1].trim() ?? '';
    if ((named.match(/\p{L}/gu) ?? []).length >= 3) merchant = named;
  }
  // "Fee charged / Fee: 1.15 SAR / for your transfer of SAR 5,000 to AHMED ALI": the bank kept it, and nobody named there got it.
  if (type === 'expense' && /^\s*(?:fees?\s+(?:charged|deducted)|خصم\s+رسوم)(?=[\s:]|$)/i.test(raw)) merchant = '';
  if (!merchant) {
    // No "at/to/from" clause — but a known service named ANYWHERE in the
    // message still identifies the row (many card descriptors put the
    // merchant at the end with no preposition). Generic "Card purchase"
    // titles can never group into subscriptions, so this matters.
    const service =
      !isBillDue && type === 'expense' && !transferHint ? normalizeServiceName(raw) : null;
    const businessTitle = !isBillDue && type === 'income' ? businessIncomeTitle(raw) : null;
    merchant = service ?? businessTitle ?? (isBillDue
      ? 'Bill payment'
      : type === 'income'
        ? /\bcash\s*back\b|\bcashback\b/i.test(raw) &&
          /\b(?:credited|posted|received|applied)\b/i.test(raw)
          ? 'Cashback'
          : /\brefund(?:ed)?\b/i.test(raw) || REVERSAL_RE.test(raw) || REFUND_HEADING_RE.test(raw)
          ? 'Refund'
          // Salary/remuneration/paycheck wording is stronger than the generic
          // deposit verb. "Remuneration ... was deposited into your account"
          // and "Paycheck ... deposited into account" are salary credits, not
          // cash-deposit events merely because the bank used "deposited".
          : SALARY_RE.test(raw)
            ? 'Salary'
            : DEPOSIT_RE.test(raw)
              ? 'Cash deposit'
              : /inward\s+remittance/i.test(raw)
                ? 'Inward remittance'
                : /\b(?:profit|interest)\b/i.test(raw)
                ? 'Bank profit'
              : 'Incoming transfer'
        : transferHint
          ? 'Card payment'
          : ATM_RE.test(raw)
            ? 'ATM withdrawal'
            : MOBILE_RECHARGE_RE.test(raw)
            ? 'Mobile recharge'
            : /cheque|\bchq\b/i.test(raw)
              ? 'Cheque'
              // "for VAT on toll transaction(s) during June 2026" states the
              // tax with no figure of its own beside it, so the "@5%" form
              // could not see it and the row was titled "Vat" — a payee the
              // government does not have.
              : /value\s+added\s+tax|\bvat\b\s*(?:@|¡)?\s*\d|\bvat\s+on\b|\bfor\s+vat\b/i.test(raw)
                ? 'VAT fee'
                // "Online Purchase / Amount: 20 USD / From: NORTHSHOP / Fees: 1.50 SAR": the fee line of a purchase.
                : FEE_RE.test(raw) && !TRANSFER_HEADING_RE.test(raw) && !(card && card.kind !== 'account' && PURCHASE_HEADING_RE.test(raw))
                  ? feeTitle(raw)
                  : /instant\s+transfer|local\s+transfer|social\s+transfer/i.test(raw)
                    ? 'Outgoing transfer'
                    // No card in the message means no card purchase: "An amount
                    // of AED 118.04 has been debited from your FAB account
                    // XXXX0002" names no payee at all, and saying "Card
                    // purchase" invented one.
                    : !card || card.kind === 'account'
                      ? 'Account debit'
                      : 'Card purchase');
  } else if (!structuralMerchant) {
    // Payment processors prefix their own descriptor: "ALP*Taobao",
    // "EIG*Hostgator.com", "V*bettercv.com", "GOOGLE*GOOGLE ONE". The prefix
    // is the acquirer, never the merchant, and it made identical shops read
    // as different ones.
    // Ziina and Mamo are UAE payment links: the shop's own name follows the
    // star, so "Ziina  *qasr al zain m" is Qasr Al Zain, not Ziina.
    // "HTTP WWW CARS24 COM" and "HTTP //WWW.BINANCE.COM" are URLs, not names.
    // When nothing survives the scheme and host prefix, a service named
    // anywhere in the message identifies the row better than "Www" does.
    const deUrled =
      merchant.replace(/^https?\s*[:/]*\s*(?:www[\s.]?)?/i, '').trim() ||
      normalizeServiceName(raw) ||
      merchant;
    const unprefixed = deUrled.replace(
      /^(?:alp|eig|sq|tap|web|v|paypal|google|gpay|apl|amzn|pos|ziina|mamo|wl)\s*\*\s*/i,
      '',
    );
    const cleanedMerchant = cleanDescriptor(
      (unprefixed || deUrled || merchant).replace(/[\s,;.*-]+$/, ''),
    );
    merchant =
      normalizeServiceName(descriptor || merchant) ??
      normalizeServiceName(merchant) ??
      (cleanedMerchant
        ? titleCase(cleanedMerchant)
        : type === 'income'
          ? 'Incoming transfer'
          : transferHint
            ? 'Card payment'
            : !card || card.kind === 'account'
              ? 'Account debit'
              : 'Card purchase');
  }
  // ATM messages usually name a location; the row is still a cash withdrawal.
  //
  // The CATEGORY has to be pinned along with the title, because guessCategory
  // reads the whole message and an ATM's street address is a shopping mall as
  // often as not: "ADIB ATM AL WAHDA MALL" filed as shopping, "ENBD ATM DEIRA
  // CITY CENTRE" as shopping (via "centre"), "MASHREQ ATM BURJUMAN" as other.
  // One event, three categories, decided by which street the machine stands
  // on. A withdrawal is cash leaving the account; what it is later spent on is
  // not in this message.
  let titlePinned = peerPaymentTitle;
  // The structural own-account title decides the category, never the bank
  // and account words around it ("في بنك الانماء" read as a utility).
  if (arabicOwnAccountOutgoing) titlePinned = true;
  if (!isBillDue && type === 'expense' && !transferHint && ATM_RE.test(raw)) {
    merchant = 'ATM withdrawal';
    titlePinned = true;
  }
  // Bank interest and explicit reversal-reference credits are completed money
  // events, not unidentified transfers. Keep this narrow recognition while
  // reverting the later masked-account routing/accounting experiment.
  if (!isBillDue && type === 'income') {
    const incomeText = raw.toLowerCase();
    if (/\bprofit\s+of\b(?:[^.\n]|\.\d){0,96}?\bcredited\s+to\s+your\s+(?:account|a\/?c)\b/i.test(raw)) {
      merchant = 'Bank profit';
      titlePinned = true;
    } else if (incomeText.includes('interest payout') ||
        (incomeText.includes('bonus multiplier') && incomeText.includes('interest'))) {
      merchant = 'Interest';
      titlePinned = true;
    } else if (incomeText.includes(' rev-') || incomeText.includes(' rev;') || incomeText.includes(' rev:')) {
      merchant = 'Refund';
      titlePinned = true;
    }
  }
  // A transfer the bank never gave a payee for is money moving between your
  // own places, not spending. The bank sends BOTH legs of a card settlement —
  // "instant transfer AED 10,089" and "payment instructions ... to
  // 5492****4833" — and with only the second leg flagged, the same 10,089 was
  // counted once as a transfer and once as spending, on the same day.
  //
  // A transfer that DOES name a person keeps its "Transfer to <name>" title
  // and stays an expense, because that money really did leave.
  //
  // Outgoing only. Including incoming here was a mistake that zeroed a user's
  // income: an unnamed transfer OUT is usually a self-move or a card
  // settlement, but an unnamed transfer IN is real money arriving — a salary,
  // someone paying you back — and excluding it is never right.
  if (type === 'expense' && (merchant === 'Outgoing transfer' || merchant === 'Bank transfer')) {
    transferHint = true;
  }

  // `payeeText` and not `raw`: an offer footer must not decide the CATEGORY
  // either. With the payee grammar fixed the row is titled correctly, and
  // "Enjoy 10% Cashback at Carrefour" stapled to a Sharjah trader's purchase
  // still filed it under groceries — the merchant right, the category still
  // borrowed from an advert. It is the same sentence and the same argument.
  const cat = categoryOf(titlePinned ? merchant : payeeText, type, overrides, merchant);
  const billDueDate = isBillDue ? extractDueDate(raw) ?? statedDate : null;
  // The same funding-account trap as the cardPayment branch above, on the
  // wording that stays a transfer-hinted transaction: "AED 3,120.55 debited
  // from Acc XXX1122 towards Credit Card XXX2518 payment ... Avl.Bal is AED
  // 9,872.30". `card` is the card being paid, and the balance is the ACCOUNT's;
  // relabelled as that card's limit it replaced the card's real headroom.
  const fundingBalance =
    transferHint && snapshot?.kind === 'balance' && card?.kind === 'credit' &&
    /\b(?:debited|deducted|transferred|paid)\b(?:[^.\n]|\.\d){0,40}?\bfrom\s+(?:your\s+)?(?:(?:savings?|current)\s+)?(?:a\/?c|acc(?:oun)?t?)\b/i.test(raw);
  // A biller's customer number is not the user's account; see
  // billerOwnAccountTail. Only the instrument extractCard took FROM that
  // number is dropped — a real card or account named elsewhere in the body
  // (different digits) is kept.
  //
  // The number is deliberately NOT emitted as `billIdentity`. bills.ts
  // compares identity tails across kinds and refuses a payment whose tail
  // differs from the reminder's, and a settlement's "account 9876" need not be
  // the number the reminder was keyed on: e&'s real due notice keys on the
  // Party-ID ("party:4835"). With the identity attached, an AED 775.81
  // settlement stopped settling that AED 775.81 reminder, which origin/main
  // marked paid. Without it the row matches on provider, exactly as before.
  //
  // It IS kept as `billerAccountTail`, which only payment-flow's biller-receipt
  // fold reads: without it, an e& receipt for account 2543 of the same amount
  // could be folded into this settlement for account 9876 and deleted.
  const billerAccount = billerPaid && !isBillDue ? billerOwnAccountTail(raw, billerPaid) : null;
  const viaProcessor = !isBillDue && type === 'expense' && !structuralMerchant && !transferHint
    ? processorOf(raw) : undefined;
  const cardPurchase = !isBillDue && type === 'expense' && !structuralMerchant && !transferHint && !peerPaymentTitle &&
    !viaProcessor && isCardPurchaseMessage(raw, [payeeAsWritten, merchant]);
  const billerOwnsCard = billerAccount !== null && card?.kind === 'account' && card.last4 === billerAccount;

  return {
    kind: isBillDue ? 'billDue' : 'transaction',
    type,
    ...money,
    merchant,
    // A REMINDER's date is its deadline, so it reads the unblanked body. A
    // POSTING's is not, and reads the body with the deadline clause removed.
    date: isBillDue ? billDueDate : date,
    dueDay: billDueDate ? Number(billDueDate.slice(8)) : null,
    minDueFils: null,
    card: billerOwnsCard ? null : card,
    ...(billerAccount ? { billerAccountTail: billerAccount } : {}),
    ...(viaProcessor ? { viaProcessor } : {}),
    ...(cardPurchase ? { cardPurchase: true as const } : {}),
    transferHint,
    snapshotFils: fundingBalance ? null : snapshotFils,
    snapshotKind: fundingBalance ? null : snapshotKind,
    // When the title is pinned, the TITLE is all guessCategory gets to read —
    // not the message, whose ATM address would otherwise decide it. A user
    // override on that title still wins, which is the one thing that should
    // always beat a structural guess.
    categoryGuess: cat.id,
    ...(cat.pinned ? { categoryPinned: true as const } : {}),
    // A row the parser named STRUCTURALLY — a savings sweep, "Transfer to
    // Khalid Rashid", a bank transfer — is understood even though no spending
    // category applies to it. Money moving between places has no category, and
    // reporting one of these as an unread format is what buried the real
    // misses in the accuracy report.
    categoryDeliberate:
      cat.deliberate || structuralMerchant || transferHint || STRUCTURAL_TITLES.has(merchant),
    currency,
    reference,
    raw: source,
  };
}

/**
 * Parses pasted text that may contain several messages separated by blank
 * lines.
 *
 * The blank-line split is what makes a BILINGUAL alert dangerous here: banks
 * send the English and Arabic halves of ONE purchase in one body, often with a
 * blank line between them, and each half parses perfectly on its own — so a
 * single AED 50 purchase arrived as two AED 50 rows and doubled the user's
 * spending. `parseSms` on the same text gives the correct single row; only the
 * paste path and the Worker go through the split.
 *
 * The collapse is deliberately narrow. Two blocks are the same event only when
 * they agree on amount, card, date, kind and direction AND they are in
 * DIFFERENT SCRIPTS — that is a restatement, not a repeat. Two same-amount,
 * same-card, same-day charges in one script are perfectly real (two Salik
 * tolls, two coffees), and deleting one of those would be the same bug pointed
 * the other way.
 *
 * ...and it was, because none of that compared the MERCHANT. An AED 50 card
 * purchase at Carrefour and an AED 50 card purchase at Starbucks, on the same
 * card and the same day, one alert in each language, agreed on every field the
 * test looked at — so the second one was deleted and the user's coffee simply
 * never happened.
 *
 * Merchants cannot be compared across scripts by name (the whole point is that
 * "كارفور" and "Carrefour" are the same shop), so the two names are compared
 * by TRANSLITERATION — the Arabic is romanised and both sides are reduced to
 * the consonant skeleton Arabic script actually writes.
 *
 * categoryGuess was tried as a proxy for identity and is far too coarse in
 * BOTH directions. It merged distinct shops — Amazon and نون are both
 * shopping, Carrefour and لولو are both groceries, Talabat and ستاربكس are
 * both dining, and each of those pairs lost a real purchase. And it split
 * restatements — the Latin brand table knows SHARAF DG is shopping and has no
 * entry for شرف دي جي, which guesses "other", so one AED 200 purchase became
 * AED 400 of spending. A guess of "other" means "I do not know"; it is not a
 * claim that this is a different shop.
 *
 * Where they do collapse, the LATIN row is the one kept, for the same reason
 * English wins inside parseSms: it carries the names everything downstream
 * groups by.
 */
/** A title that names no shop, so it can never contradict one that does. */
function namesNoMerchant(row: ParsedSms): boolean {
  return (
    STRUCTURAL_TITLES.has(row.merchant) ||
    row.merchant === 'Card purchase' ||
    row.merchant === 'Bill payment' ||
    /^Card •/.test(row.merchant)
  );
}

/**
 * Arabic spellings of LATIN LETTER NAMES. UAE brands with an initialism in
 * them are transliterated letter by letter — "SHARAF DG" is "شرف دي جي", where
 * دي is the letter D and جي is the letter G — so a character-level
 * romanisation alone can never line the two spellings up.
 */
const AR_LETTER_WORDS: Record<string, string> = {
  'اي': 'a', 'ايه': 'a', 'بي': 'b', 'سي': 'c', 'دي': 'd', 'اف': 'f', 'جي': 'g',
  'اتش': 'h', 'جيه': 'j', 'كي': 'k', 'ال': 'l', 'ام': 'm', 'ان': 'n', 'او': 'o',
  'كيو': 'q', 'ار': 'r', 'اس': 's', 'تي': 't', 'يو': 'u', 'في': 'v',
  'دبليو': 'w', 'اكس': 'x', 'واي': 'y', 'زد': 'z',
};
/** Post-fold Arabic letters to their nearest Latin sound. */
const AR_TO_LATIN: Record<string, string> = {
  'ا': 'a', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'j', 'ح': 'h', 'خ': 'kh',
  'د': 'd', 'ذ': 'd', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 's',
  'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': '', 'غ': 'gh', 'ف': 'f', 'ق': 'q',
  'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ي': 'y',
  'ء': '', 'پ': 'p', 'چ': 'ch', 'ژ': 'z', 'گ': 'g', 'ڤ': 'v',
};
function romanizeArabic(s: string): string {
  return s
    .split(/\s+/)
    .map(
      (w) =>
        AR_LETTER_WORDS[w] ??
        [...w].map((c) => AR_TO_LATIN[c] ?? (/[a-z0-9]/i.test(c) ? c : ' ')).join(''),
    )
    .join(' ');
}
/**
 * The CONSONANT SKELETON of a merchant name — what survives when the two
 * scripts are asked to agree.
 *
 * Arabic writes short vowels only as diacritics banks do not send, so the
 * vowels are dropped from both sides rather than guessed at. The letter
 * classes are the substitutions Arabic orthography is forced into: there is no
 * V (فيرجن is VIRGIN), no hard G (ميجاستور is MEGASTORE), and no P.
 */
function merchantKey(name: string): string {
  let s = normalizeArabic(name).toLowerCase();
  if (ARABIC_RE.test(s)) s = romanizeArabic(s);
  return s
    .replace(/[^a-z0-9]+/g, '')
    .replace(/c(?=[eiy])/g, 's') // CENTRE is سنتر, not كنتر
    .replace(/ph/g, 'f')
    .replace(/sh|ch/g, 's')
    .replace(/th/g, 't')
    .replace(/gh/g, 'g')
    .replace(/kh|ck|qu|q|c/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/v/g, 'f')
    .replace(/g/g, 'j')
    .replace(/p/g, 'b')
    .replace(/z/g, 's')
    // Doubling is a Latin spelling convention Arabic does not write, so it
    // goes BEFORE the vowels do. Collapsing afterwards instead reduced نون to
    // a single "n" and لولو to a single "l", and a one-letter skeleton is
    // treated as unknown — which silently merged Noon into Amazon and Lulu
    // into Carrefour, deleting a real purchase each time.
    .replace(/(.)\1+/g, '$1')
    .replace(/[aeiouwy]/g, '');
}

function merchantsAgree(a: ParsedSms, b: ParsedSms): boolean {
  if (a.merchant.trim().toLowerCase() === b.merchant.trim().toLowerCase()) return true;
  if (namesNoMerchant(a) || namesNoMerchant(b)) return true;
  const ka = merchantKey(a.merchant);
  const kb = merchantKey(b.merchant);
  // Only an EMPTY skeleton (a name of pure vowels) says nothing at all. A
  // one-consonant one still does: IKEA and ايكيا both reduce to "k", and
  // treating that length as unknown merged a Starbucks purchase into an IKEA
  // one — the second row was deleted and the coffee never happened.
  if (!ka || !kb) return true;
  return ka === kb;
}
/**
 * The parse, plus the bank the message NAMES.
 *
 * A wrapper rather than 27 edited return sites, and the hint is advisory: the
 * import planner prefers it over the sender when both exist, because a message
 * that spells out "Emirates NBD Credit Card" is stating its issuer, while a
 * sender ID only suggests one.
 */
/** Run one parse with extended (non-table) currency codes enabled. */
function withExtendedRates<T>(rates: (code: string) => ExtendedRate | null, run: () => T): T {
  const previous = extendedRates;
  extendedRates = rates;
  try {
    return run();
  } finally {
    extendedRates = previous;
  }
}

const localIsoDay = (epochMs: number | undefined): string | null => {
  if (epochMs === undefined || !Number.isFinite(epochMs)) return null;
  const day = new Date(epochMs);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
};

/**
 * The purchase the offline table could not price, parsed with a probe rate
 * so its facts are known. Only an ordinary transaction whose money came from
 * an extended-code figure qualifies; anything else returns null.
 */
function probeExtendedForeign(
  message: string,
  overrides: Record<string, CategoryId> | undefined,
  options: ParseOptions | undefined,
): ParsedSms | null {
  // Cheap prefilter: nearly every refused message names no extended code,
  // and must not pay for a second full parse.
  ensureCurrencyPatterns();
  if (!EXT_FX_PREFIX_RE.test(message) && !EXT_FX_SUFFIX_RE.test(message)) return null;
  const probe = withExtendedRates(() => ({ rate: 1, source: 'probe' }), () =>
    parseSmsInner(message, overrides, options));
  if (!probe || probe.kind !== 'transaction' || probe.fxSource === 'bank' ||
    typeof probe.originalCurrency !== 'string' || probe.originalCurrency in UNITS_PER_USD ||
    probe.originalMinorUnits === undefined || probe.originalExponent === undefined) return null;
  return probe;
}

/**
 * A foreign purchase this parser read but cannot price yet, restated in its
 * OWN currency (amount in that currency's minor units, no conversion fields)
 * for a Review item that waits for a rate. Null when the message is not such
 * a purchase or when parseSms can already post it.
 */
export function parseForeignAwaitingRate(
  message: string,
  overrides?: Record<string, CategoryId>,
  options?: ParseOptions,
): ParsedSms | null {
  ensureCurrencyPatterns();
  // Prefilter before any full parse: refused alerts almost never name one.
  if (!EXT_FX_PREFIX_RE.test(message) && !EXT_FX_SUFFIX_RE.test(message)) return null;
  if (parseSms(message, overrides, options)) return null;
  const probe = probeExtendedForeign(message, overrides, options);
  if (!probe) return null;
  const {
    originalAmountMinor: _legacy, originalCurrency, originalMinorUnits, originalExponent: _exponent,
    fxRate: _rate, fxRateDate: _rateDate, fxSource: _source, ...rest
  } = probe;
  return {
    ...rest,
    currency: originalCurrency!,
    amountFils: originalMinorUnits!,
    snapshotFils: null,
    snapshotKind: null,
  };
}

const FOREIGN_DOMESTIC_RAIL_RE = /\b(?:NEFT|IMPS|RTGS|UPI)\b/;
const CHARGEBACK_DEBIT_RE =
  /\bcharge-?\s?backs?\b(?:[^.\n]|\.\d){0,80}?\b(?:has\s+been\s+|was\s+|is\s+)?debited\s+from\s+(?:your\s+)?(?:account|a\/c|card)\b|\bdebited\b(?:[^.\n]|\.\d){0,80}?\bas\s+(?:a\s+)?charge-?\s?back(?:\s+reversal)?\b/i;

/** The local grammar's selected figure, not balances or another movement's money. */
function principalSpans(raw: string, parsed: ParsedSms): PrincipalSpan[] {
  const spans: PrincipalSpan[] = [];
  const code = parsed.originalCurrency;
  const original = parsed.originalMinorUnits ?? parsed.originalAmountMinor;
  const exponent = parsed.originalExponent ?? (code ? currencyExponent(code) : null) ?? 2;
  const foreign = code && original !== undefined && parsed.fxSource !== 'bank';
  const patterns = foreign
    ? [FX_PREFIX_RE, FX_SUFFIX_RE, EXT_FX_PREFIX_RE, EXT_FX_SUFFIX_RE]
    : [AED_AMOUNT_RE, AED_SUFFIX_RE];
  for (const pattern of patterns) {
    for (const match of raw.matchAll(new RegExp(pattern.source, 'gi'))) {
      const prefix = foreign && (pattern === FX_PREFIX_RE || pattern === EXT_FX_PREFIX_RE);
      const matchedCode = foreign ? match[prefix ? 1 : 2]?.toUpperCase() : null;
      if (foreign && matchedCode !== code) continue;
      if (BALANCE_PREFIX_RE.test(raw.slice(Math.max(0, match.index! - 56), match.index))) continue;
      if (BALANCE_SUFFIX_RE.test(raw.slice(match.index! + match[0].length, match.index! + match[0].length + 72))) continue;
      if (Math.round(Number(match[foreign && prefix ? 2 : 1].replace(/,/g, '')) * 10 ** (foreign ? exponent : 2)) ===
        (foreign ? original : parsed.amountFils)) {
        spans.push({ start: match.index!, end: match.index! + match[0].length });
      }
    }
  }
  // The selected grammar amount is its first non-balance occurrence. A later,
  // equal-valued balance, fee or independent refund is not a restatement of it.
  return spans.sort((a, b) => a.start - b.start).slice(0, 1);
}

/** Lifecycle scope reuses actual local/foreign token spans, including other amounts. */
function principalRefundStatus(raw: string, spans: readonly PrincipalSpan[]) {
  if (!/refund|استرداد/iu.test(raw)) return null;
  const monetarySpans = [AED_AMOUNT_RE, AED_SUFFIX_RE, FX_PREFIX_RE, FX_SUFFIX_RE, EXT_FX_PREFIX_RE, EXT_FX_SUFFIX_RE]
    .flatMap(pattern => [...raw.matchAll(new RegExp(pattern.source, 'gi'))]
      .map(match => ({ start: match.index!, end: match.index! + match[0].length })));
  return refundPrincipalStatus(raw, spans, monetarySpans);
}

function principalChargebackDebit(raw: string, span: PrincipalSpan | undefined): boolean {
  if (!span) return false;
  const before = raw.slice(Math.max(0, span.start - 60), span.start);
  const after = raw.slice(span.end, span.end + 120);
  return (/\bcharge-?\s?back(?:\s+of)?\s*$/i.test(before) &&
    /^\s*(?:(?:to\s+(?:your\s+)?account|on\s+(?:your\s+)?card)\s+[*xX\d]{2,20}\s+)?(?:has\s+been\s+|was\s+|is\s+)?debited\s+from\s+(?:your\s+)?(?:account|a\/c|card)\b/i.test(after)) ||
    /^\s*(?:has\s+been\s+|was\s+|is\s+)?debited\s+from\b[^.\n;]{0,60}\bas\s+(?:a\s+)?charge-?\s?back/i.test(after);
}

function principalNeedsTransferReview(raw: string, span: PrincipalSpan | undefined, parsed: ParsedSms): boolean {
  if (!span || parsed.transferHint || parsed.cardPaymentSide) return false;
  const before = raw.slice(Math.max(0, span.start - 80), span.start);
  const after = raw.slice(span.end, span.end + 100);
  // A destination-only own-account transfer does not identify the debited
  // source account. Do not create spending on the destination's last4.
  const destinationOnly = /\b(?:transferred|transfer\s+of)\s*$/i.test(before) &&
    /^\s*(?:to\s+(?:your\s+)?own\s+(?:account|a\/c)\s+[*xX\d]{2,20})\b/i.test(after);
  // A card-side receipt with no proved credit-card kind stays for Review.
  const cardReceipt = /\bcard\s+[*xX\d]{2,20}\s+payment\s+of\s*$/i.test(before) &&
    /^\s*(?:has\s+been\s+|was\s+)?received\b/i.test(after);
  return destinationOnly || cardReceipt;
}

/** Reuse the existing source-field reader when multiple monetary values compete.
 * This may withhold a mature reading, but never chooses a replacement amount.
 */
function hasUnsupportedPrincipal(raw: string, parsed: ParsedSms, selected: PrincipalSpan | undefined): boolean {
  const local = [...raw.matchAll(new RegExp(AED_AMOUNT_RE.source, 'gi')),
    ...raw.matchAll(new RegExp(AED_SUFFIX_RE.source, 'gi'))];
  const hasForeign = FX_PREFIX_RE.test(raw) || FX_SUFFIX_RE.test(raw);
  if (local.length < 2 && !hasForeign) return false;
  if (/^bank fee$/i.test(parsed.merchant)) return false;
  if (!selected) return false;
  // A Saudi field list's own total, chosen because its movement and fees add up to it (extractAmountFils).
  if (getActiveMarket().id === 'SA' && TOTAL_LINE_LABEL_RE.test(raw.slice(raw.lastIndexOf('\n', selected.start - 1) + 1, selected.start)) && printsFeeLine(raw)) return false;
  const clause = (span: PrincipalSpan) => {
    const stop = (at: number) => /[\n;!?،]/.test(raw[at]) ||
      (raw[at] === '.' && /^(?:\s|$)/.test(raw[at + 1] ?? '')) ||
      (raw[at] === ',' && !(/\d/.test(raw[at - 1] ?? '') && /\d/.test(raw[at + 1] ?? '')));
    let start = span.start, end = span.end;
    while (start > 0 && !stop(start - 1)) start--;
    while (end < raw.length && !stop(end)) end++;
    return { before: raw.slice(start, span.start), after: raw.slice(span.end, end), text: raw.slice(start, end) };
  };
  const aggregate = /\b(?:this\s+(?:month|cycle|week|year|period|statement)|so\s+far|to\s+date|budget|allowance|cumulative|spending\s+room|room\s+left|headroom|can\s+still\s+be\s+withdrawn)\b|\bof\s+(?:your|the)\s+(?:[A-Z]{3}\s*[\d,.]+\s+)?(?:(?:monthly|daily|weekly|card|spending|credit)\s+)?(?:limit|budget|allowance)\b|هذا\s+الشهر|حتي\s+الان|ميزاني[هة]|اجمالي|(?:من\s+)?(?:ال)?حد\s+(?:ال)?(?:شراء|سحب|يومي|شهري|مسموح)/i;
  const governed = (span: PrincipalSpan, own = clause(span)) => {
    if (aggregate.test(own.text)) return false;
    const before = own.before.trim() || raw.slice(Math.max(0, span.start - 64), span.start).trim();
    return /(?:\b(?:purchases?|purchased|spent|debited|credited|deducted|charged|withdrawn|withdrawal|withdrew|paid|payments?|transfer(?:red)?|sent|received|deposited|deposit|refund(?:ed)?|used\s+for|amount|amt|txn|transaction|pos|remittance|reversal|fees?)(?:\s+(?:of|for|with|by|worth|amounting\s+to))?(?:\s*\([^()]{1,16}\))?|(?<![ء-ي])(?:شراء|خصم|بمبلغ|مبلغ|المبلغ|سحب|تحويل|حواله|دفع|سداد|ايداع|اضافه|استرداد|قيمه|بقيمه|بـ|ب)(?![ء-ي]))\s*[:=\-]?\s*$/i.test(before) ||
      /^\s*(?:has\s+been|was|were|is|successfully)?\s*(?:spent|debited|credited|deducted|charged|withdrawn|paid|transferred|sent|received|deposited|refunded|reversed|used)\b/i.test(own.after);
  };
  const own = clause(selected);
  if (aggregate.test(own.text)) return true;
  const selectedIsGoverned = governed(selected, own);
  const country = getActiveCountry();
  // Reuse documented source conventions from the explicit country setting.
  // A pinned ledger currency alone never resolves a three-decimal token.
  const moneyMarket = country === 'KW' || country === 'BH' || country === 'OM' || country === 'JO' ? country : undefined;
  const proof = extractUniversalMoney(raw, { moneyMarket });
  const key = (value: { currency: string; minorUnits: string } | null) => value && `${value.currency}:${value.minorUnits}`;
  const selectedKey = parsed.originalCurrency && parsed.fxSource !== 'bank'
    ? `${parsed.originalCurrency}:${parsed.originalMinorUnits}` : `${parsed.currency}:${parsed.amountFils}`;
  const selectedIsFee = proof.observations.some(observation => observation.role === 'fee' &&
    observation.field.spans.some(span => span.start < selected.end && selected.start < span.end));
  const others = proof.observations.filter(observation => key(observation.field.value) !== selectedKey &&
    !observation.field.spans.some(span => span.start < selected.end && selected.start < span.end) &&
    !['balance', 'credit-limit', 'statement-total', 'minimum-due', 'fee', 'tax'].includes(observation.role));
  if (others.length === 0) return false;
  // An explicit original/charged pair is already established by the mature FX
  // selector. Only an unowned local limit/aggregate is rejected above.
  if (parsed.originalCurrency && parsed.fxSource === 'bank' && selectedIsGoverned) return false;
  return others.some(observation => {
    const other = observation.field.spans[0];
    if (!other) return false;
    const statedOriginal = [observation.field.value, ...observation.field.alternatives].some(value =>
      value !== null && value.currency === parsed.originalCurrency && Number(value.minorUnits) === parsed.originalMinorUnits &&
      value.exponent === parsed.originalExponent);
    if (parsed.fxSource === 'bank' && statedOriginal) {
      const gap = other.end <= selected.start ? raw.slice(other.end, selected.start) :
        selected.end <= other.start ? raw.slice(selected.end, other.start) : '';
      if (/^\s*(?:[(\[/=≈~]|equivalent(?:\s+to)?|equiv\.?|approx\.?|i\.?e\.?|بما\s+يعادل|ما\s+يعادل|يعادل)\s*$/i.test(gap)) return false;
    }
    const context = clause(other);
    // These are the mature parser's existing non-posting qualifiers, applied
    // only to the OTHER amount's clause. A promotional rate, threshold or
    // promised future movement cannot compete with a settled principal.
    if (REWARD_RATE_RE.test(context.text) || PERCENT_PURCHASE_OFFER_RE.test(context.text) ||
      FUTURE_PURCHASE_THRESHOLD_RE.test(context.text) || PURCHASE_THRESHOLD_OFFER_RE.test(context.text) ||
      APPLICATION_PURCHASE_OFFER_RE.test(context.text) ||
      new RegExp(FUTURE_CLAUSE_RE.source, 'i').test(context.text) ||
      new RegExp(SCHEDULED_CLAUSE_RE.source, 'i').test(context.text)) return false;
    if (aggregate.test(context.text) || BALANCE_PREFIX_RE.test(context.before) ||
      BALANCE_SUFFIX_RE.test(context.after)) return false;
    if (/\b(?:for|against|on|of)\s+(?:your|the)\s+(?:original\s+|earlier\s+|previous\s+)?(?:purchase|transaction|payment|charge|order)\s+(?:of|for)?\s*$|(?:لعمليه|عن\s+عمليه|من\s+عمليه)\s+(?:ال)?شراء\s+(?:بمبلغ|بقيمه)?\s*$/i.test(context.before)) return false;
    // A fee's source states the transfer it was charged ON, not a second
    // movement to import. Keep the independently labelled fee authoritative.
    if (selectedIsFee && /\b(?:for|on|against)\s+(?:your|the)\s+(?:transfer|withdrawal|payment|remittance)\s+(?:of|for)?\s*$|(?:علي|على)\s+(?:حواله|تحويل|سحب)\s+(?:بمبلغ|بقيمه)?\s*$/i.test(context.before)) return false;
    if (['pending', 'cancelled'].includes(principalRefundStatus(raw, [other]) ?? '')) return false;
    if (/\b(?:previous|earlier|prior|original)\s+(?:purchase|refund|chargeback|transaction)\b/i.test(context.before)) return false;
    return !selectedIsGoverned || governed(other, context);
  });
}

interface PrincipalContext {
  raw: string;
  spans: PrincipalSpan[];
  refund: ReturnType<typeof principalRefundStatus>;
}

/** Per-call only: never memoized or retained after the current parse returns. */
function readPrincipalContext(message: string, parsed: ParsedSms): PrincipalContext | null {
  ensureCurrencyPatterns();
  const raw = sanitizeLocalMoney(foldOrthography(stripInvisible(message.slice(0, 4000))));
  if (!raw) return null;
  const spans = principalSpans(raw, parsed);
  return { raw, spans, refund: principalRefundStatus(raw, spans) };
}

function hasUnsettledPrincipalInContext(context: PrincipalContext, parsed: ParsedSms): boolean {
  const { raw, spans, refund } = context;
  if (hasUnsupportedPrincipal(raw, parsed, spans[0])) return true;
  if (parsed.kind === 'transaction' && (isUnqualifiedCardRepayment(raw) || isQualifiedCardRepaymentReceipt(raw))) return true;
  if (parsed.type === 'income' && isUnqualifiedCardCredit(raw, spans[0])) return true;
  // A refund to an unnamed account cannot inherit the debited card's binding.
  if (parsed.type === 'income' && raw.includes('استرداد') && completedArabicPrincipalReturnTarget(raw, spans[0]) === 'account') return true;
  if (principalNeedsTransferReview(raw, spans[0], parsed)) return true;
  if (parsed.type === 'expense' && spans[0] &&
    /(?:تم\s+اضافه|تم\s+ايداع)\s*$/i.test(raw.slice(Math.max(0, spans[0].start - 50), spans[0].start)) &&
    /^\s*(?:الي|في)\s+بطاقتك\s+(?:ال)?ا[يئ]تماني[هة]/i.test(raw.slice(spans[0].end, spans[0].end + 70))) return true;
  if (parsed.type === 'income' && principalChargebackDebit(raw, spans[0])) return true;
  // These are capture refusals, not deletion proof for already saved rows.
  // A conditional or previous-movement footer cannot veto this principal.
  if (isIncompletePrincipal(raw, spans[0], parsed.type === 'expense')) return true;
  return isHedgedPrincipal(raw, spans) || refund === 'pending' || refund === 'cancelled' ||
    (refund === 'paid-out' && parsed.type === 'income') ||
    (parsed.type === 'expense' && (refund === 'completed' || isCompletedPrincipalRefund(raw, spans[0])));
}

/** Shared by the semantic fallback so it cannot restore a deliberately refused principal. */
export function hasUnsettledPrincipal(message: string, parsed: ParsedSms, expensePredicateOnly: boolean | 'stated' = false): boolean {
  if (parsed.kind !== 'transaction') return false;
  const context = readPrincipalContext(message, parsed);
  // A worldwide reading judged the sentence in its own words ("You have made a purchase of AED 64.00"). The closed English
  // proof below would refuse every verb it was not taught, so there only an outcome the text itself states counts.
  if (expensePredicateOnly === 'stated') return context ? isIncompletePrincipal(context.raw, context.spans[0]) : false;
  // A session expense has already passed its reader's amount/source checks.
  // Separate note amounts cannot erase it; repeat only the original predicate proof.
  if (expensePredicateOnly) return context ? isIncompletePrincipal(context.raw, context.spans[0], true) : false;
  return context ? hasUnsettledPrincipalInContext(context, parsed) : false;
}

/** One completed-expense proof, including the original principal aspect, for every caller. */
export function completedDebitBesideCredit(message: string, options?: ParseOptions): { debit: string; credit: string } | null {
  return proveDebitBesideCredit(message, options);
}

// Only the current parse can supply its whole-message result. Null is a checked refusal.
function proveDebitBesideCredit(message: string, options?: ParseOptions, whole?: ParsedSms | null): { debit: string; credit: string } | null {
  const prove = (clause: string, wholeRequired: boolean): boolean => {
    if (whole === undefined) whole = parseSmsCore(message, undefined, options);
    if (whole && whole.kind !== 'transaction') return false;
    // The nominal exception below requires a null whole. An income cannot prove
    // this split. Preserve the original reads when a custom rate lookup can run.
    if (wholeRequired && whole && whole.type !== 'expense' && !options?.fxLookup) return false;
    const parsed = parseSmsCore(clause, undefined, options);
    if (parsed?.kind !== 'transaction' || parsed.type !== 'expense') return false;
    // This verbatim source clause owns the selected debit, even if an equal
    // refund amount occurs earlier in the original message.
    const original = readPrincipalContext(clause, parsed);
    if (!original || !isCompletedExpensePrincipal(original.raw, original.spans[0])) return false;
    // A comma-selected receipt can omit a denial or qualification of THIS
    // charge. Locate its own selected money in the normalized original, then
    // require the same completion proof there before either split may post.
    const full = readPrincipalContext(message, parsed);
    const offset = full?.raw.indexOf(original.raw) ?? -1;
    if (!full || offset < 0 || full.raw.lastIndexOf(original.raw) !== offset || !original.spans[0] ||
      !isCompletedExpensePrincipal(full.raw, { start: offset + original.spans[0].start, end: offset + original.spans[0].end })) return false;
    // Clipping a statement or completed refund into an expense-shaped field
    // cannot authorize a fallback. The legacy receipt grammar now also needs
    // the same affirmative selected predicate, even when the whole reader
    // confuses a later completed credit or note with the already stated debit.
    // The broad reader can withhold a genuine nominal debit beside a pending
    // note. Only explicit completion on BOTH original spans can recover it;
    // its null result, a label or a terse fallback never supplies this proof.
    const nominal = /\b(?:purchase|payment|transfer|withdrawal|transaction)\s+(?:(?:of|for|amount|value)\s*[:=]?\s*)*$/iu.test(original.raw.slice(0, original.spans[0].start));
    const explicitNominal = !whole && nominal && hasCompletedExpensePredicate(original.raw, original.spans[0]) &&
      hasCompletedExpensePredicate(full.raw, { start: offset + original.spans[0].start, end: offset + original.spans[0].end });
    return !wholeRequired || explicitNominal || (whole?.kind === 'transaction' && whole.type === 'expense' &&
      parsed.amountFils === whole.amountFils && parsed.currency === whole.currency);
  };
  const legacy = splitDebitBesideCredit(message);
  if (legacy && prove(legacy.debit, false)) return legacy;
  return splitDebitBesideCredit(message, clause => prove(clause, true));
}

// A sentence of its own that states THIS movement did not stand: "Transaction declined.", "This transaction has been
// reversed.", "Txn Status: REVERSED", "تم رفض العملية.", "تم عكس العملية.", "لم تتم العملية.", on a line of its own too. Only a
// bare transaction, purchase, payment, charge or authorisation subject counts, with no figure of its own once a date or a
// reference is set aside; a question ("Transaction cancelled? …"), a footer about declined transactions in general, a
// declined refund request, "to dispute a transaction …" or a previous transaction's status does not.
const OWN_MOVEMENT_STATUS_EN = /^(?:(?:the|this|your)\s+)?(?:card\s+|pos\s+)?(?:transaction|purchase|payment|txn|charge|authori[sz]ation)\s+(?:(?:has|have)\s+been\s+|was\s+|is\s+|got\s+)?(?:declined|failed|unsuccessful|rejected|cancell?ed|reversed|reverted|voided|not\s+(?:been\s+)?(?:completed|processed|successful|approved))(?=\s*$|\s+(?:due\s+to|because|by|as\s+per|at\s+the\s+request)\b)|^(?:(?:transaction|txn)\s+)?status\s*\|?\s*(?:declined|failed|unsuccessful|rejected|cancell?ed|reversed|reverted|voided)(?=\s*$|\s+(?:due\s+to|because|by|as\s+per|at\s+the\s+request)\b)/iu;
const OWN_MOVEMENT_STATUS_AR = /^و?(?:قد\s+)?(?:تم|تمت)\s+(?:رفض|عكس|الغاء|استرجاع)\s+(?:هذه\s+)?(?:ال)?(?:عمليه|معامله)(?:\s+(?:ال)?شراء)?(?=\s*$|\s+(?:بسبب|لعدم|من\s+قبل|بناء))|^(?:هذه\s+)?(?:ال)?(?:عمليه|معامله)(?:\s+(?:ال)?شراء)?\s+(?:مرفوضه|ملغاه|ملغيه|معكوسه|فاشله|غير\s+(?:ناجحه|مكتمله)|لم\s+(?:تتم|تكتمل|تنجح))(?=\s*$|\s+(?:بسبب|لعدم|من\s+قبل|بناء))|^لم\s+(?:تتم|تكتمل|تنجح)\s+(?:هذه\s+)?(?:ال)?(?:عمليه|معامله)(?=\s*$|\s+(?:بسبب|لعدم|من\s+قبل|بناء))|^(?:فشلت|رفضت|الغيت)\s+(?:ال)?(?:عمليه|معامله)(?=\s*$|\s+(?:بسبب|لعدم|من\s+قبل|بناء))/u;
const STATUS_DATE_OR_REFERENCE_RE = /\b(?:on|dated)\s+\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?\b|\(?\s*\b(?:ref(?:erence)?|rrn|auth(?:ori[sz]ation)?\s+code)\b\.?\s*(?:no\.?|#)?\s*\|?\s*[a-z0-9-]+\s*\)?|بتاريخ\s+[\d/.-]+|(?:رقم\s+)?(?:المرجع|مرجع)\s*\|?\s*[\da-z-]+/giu;
// The money will come back ("Transaction failed. The amount will be reversed within 7 days."): it has left the account.
const PROMISED_RETURN_RE = /\b(?:will|shall)\s+(?:be\s+)?(?:reversed|refunded|returned|credited|reverted|released|reflect(?:ed)?|reverse|refund|return|credit)\b|(?<![ء-ي])(?:سيتم|سوف\s+يتم)\s+(?:ال)?(?:ارجاع|استرداد|عكس|اعاده|ايداع|استرجاع|رد)(?![ء-ي])|(?<![ء-ي])سيعاد(?![ء-ي])/iu;
// Money received by the customer in its own sentence: a refund, a reversal or chargeback (verb or noun, a heading too), a
// credit back, a deposit.
const CREDITED_SENTENCE_RE = /\b(?:credited|refunded|returned|reverted|deposited|received|refunds?|reversals?|chargebacks?)\b|(?<![ء-ي])(?:تم|تمت)\s+(?:ال)?(?:استرداد|ايداع|اضافه|ارجاع|استرجاع|رد)(?![ء-ي])|(?<![ء-ي])(?:[بل]?ال|[بل])?(?:مسترد|استرداد|استرجاع)(?![ء-ي])/iu;
// The debit's own figure: the purchase line of a refund heading ("Refund / AED 250.00 / Purchase at NOON.COM") names none.
const STATED_MONEY_RE = /(?:\b[a-z]{3}|[$€£])\s?\d|\d[\d,]*\.\d{2}\b|\d\s*(?:درهم|دراهم|ريال)/iu;
const USED_CARD_RE = /\b(?:was|has\s+been)\s+used\b|\bused\s+(?:at|for)\b/iu;
function ownMovementStatus(message: string): { expense: boolean; income: boolean } {
  // Questions are help lines, and a line break ends a sentence in the usual Gulf layout.
  let text = message.slice(0, 4000);
  if (/[?؟]/u.test(text)) text = text.replace(/[^\n.!?؟]*[?؟]/gu, ' ');
  if (text.includes('\n')) text = text.replace(/\s*\n+\s*/g, '. ');
  const sentences = normalizeCreditText(text).split('||').map((part) => part.replace(/^[\s|]+/u, '').trim()).filter(Boolean);
  const isStatus = (sentence: string) => {
    const bare = sentence.replace(STATUS_DATE_OR_REFERENCE_RE, ' ').replace(/[\s|()]+$/u, '').trim();
    return !/\d/u.test(bare) && (OWN_MOVEMENT_STATUS_EN.test(bare) || OWN_MOVEMENT_STATUS_AR.test(bare));
  };
  if (!sentences.some(isStatus) || sentences.some((sentence) => PROMISED_RETURN_RE.test(sentence))) return { expense: false, income: false };
  const others = sentences.filter((sentence) => !isStatus(sentence));
  const credited = others.filter((sentence) => CREDITED_SENTENCE_RE.test(sentence));
  // The debit is stated by this alert, with its own figure, outside any refund or credit sentence ("AED 250.00 charged at
  // NOON … has been credited back" and "Reversal of AED 250.00 for your purchase …" describe the credit, not a debit).
  const debit = others.some((sentence) => !credited.includes(sentence) && STATED_MONEY_RE.test(sentence) &&
    (CREDIT_SETTLEMENT_DEBIT_RE.test(sentence) || USED_CARD_RE.test(sentence)));
  return { expense: debit, income: debit && credited.length === 0 };
}
/** A debit with its own decline, failure, cancellation or reversal in a separate sentence moved no money. */
export const hasOwnMovementStatusSentence = (message: string): boolean => ownMovementStatus(message).expense;
/**
 * The veto for a reader's result. An expense never posts; nor does the income a reversal sentence alone would read
 * from the same debit (a debit and its own reversal in one alert moved nothing). A body with a credit sentence of its
 * own (a refund, a credit back) keeps that income.
 */
export function isVetoedByOwnMovementStatus(message: string, parsed: ParsedSms | null): boolean {
  if (parsed?.kind !== 'transaction') return false;
  const status = ownMovementStatus(message);
  return parsed.type === 'expense' ? status.expense : status.income;
}

/**
 * Review only, never a posting (#238). Beside a separate debit sentence, a credit note with a figure of its own (oracle D1)
 * keeps the alert off the ledger. When completedDebitBesideCredit cannot prove that debit either (a nominal "Debit Card
 * Purchase of …", "تمت عملية شراء …"), the purchase would reach neither the ledger nor Review. Returns the expense parseSms
 * reads from that one debit sentence alone, so its Review item carries the purchase's figure and direction and the note
 * stays context. Only when every other sentence is such a note with its own, different figure (or a balance line): a status
 * sentence ("Transaction declined.", "تم رفض العملية."), a figure-less note or a recap of this purchase keeps it out.
 */
export function debitBesideRefusedCreditNote(message: string, options?: ParseOptions): ParsedSms | null {
  if (completedDebitBesideCredit(message, options)) return null;
  const sentences = settlementSentences(message);
  if (besideDebit(message, sentences).kind !== 'refuse') return null;
  const debits = sentences.filter((s) => s.clauses.length === 0 && CREDIT_SETTLEMENT_DEBIT_RE.test(s.text) && creditAmounts(s.text).length > 0);
  if (debits.length !== 1 || /\b(?:due|minimum|statement|outstanding)\b|مستحق|الحد\s+الادني|كشف/iu.test(debits[0].text)) return null;
  const debitAmounts = creditAmounts(debits[0].text);
  const notes = sentences.filter((s) => s !== debits[0] && s.text.replace(BALANCE_SEGMENT_RE, ' ').replace(/[^\p{L}]/gu, '') !== '');
  // Every note names its own, different figure: a figure-less "This transaction has been reversed." is about the purchase.
  if (notes.length === 0 || notes.some((s) => s.clauses.length === 0 || noteAmounts(s.text).length === 0 ||
    creditAmounts(s.text).some((amount) => debitAmounts.includes(amount)))) return null;
  const parsed = parseSms(debits[0].raw.trim(), undefined, options);
  return parsed?.kind === 'transaction' && parsed.type === 'expense' ? parsed : null;
}

export function parseSms(
  message: string,
  overrides?: Record<string, CategoryId>,
  options?: ParseOptions,
): ParsedSms | null {
  // Evaluate the original BEFORE any core parser can mask merchants or notes.
  if (hasSelectedPendingTransaction(message) || finalMovementRefusal(message)) return null;
  const holdCredit = hasUnsettledCreditToken(message);
  if (hasClickLinkPrompt(message) || hasLinkCallToAction(message)) return null;
  if (mentionsCredit(message) && hasConditionalDebitLead(message)) return null;
  const parsed = parseSmsCore(message, overrides, options);
  // A debit whose own decline, failure, cancellation or reversal is stated in a separate sentence moved no money: no
  // expense (read whole or recovered beside a credit note) and no income read from its reversal.
  const status = ownMovementStatus(message);
  if (parsed?.kind === 'transaction' && status[parsed.type]) return null;
  if (parsed?.kind === 'transaction' && parsed.type === 'expense') return parsed;
  // The split proof uses the unoverridden reader. Reuse only an identical,
  // callback-free read, keeping clause and original principal checks intact.
  const whole = overrides === undefined && options?.fxLookup === undefined ? parsed : undefined;
  const pair = status.expense ? null : proveDebitBesideCredit(message, options, whole);
  const reason = pair ? nonPostingReason(message) : null;
  if (pair && (reason === null || reason === 'pending-processing' || reason === 'declined') && !hasActionableRefundRequest(message) &&
    !hasClickLinkPrompt(message) && !hasExplicitPersonalMoneyClaim(message) && !isBnplProviderSource(options?.sender)) {
    const debit = parseSmsCore(pair.debit, overrides, options);
    if (debit?.kind === 'transaction' && debit.type === 'expense') return { ...debit, raw: message };
  }
  return parsed?.kind === 'transaction' && parsed.type === 'income' && holdCredit ? null : parsed;
}

function parseSmsCore(
  message: string,
  overrides?: Record<string, CategoryId>,
  options?: ParseOptions,
): ParsedSms | null {
  // A quoted future purchase in a leading coupon invitation is not a posting.
  if (isLeadingNumericDiscountOffer(message) || isUnqualifiedPeerTransferClaim(message) ||
    hasMobileMoneyCallback(message) || isUnpostedCardBalanceClaim(message) ||
    hasExplicitPersonalMoneyClaim(message)) return null;
  // A BNPL provider restating an instalment its bank already alerted on; see
  // bnpl-providers.ts. Every kind, both directions: the provider's refund
  // notice duplicates the bank's refund credit exactly as its charge does.
  if (isBnplProviderSource(options?.sender)) return null;
  if (hasActionableRefundRequest(message)) return null;
  const withoutRequests = withoutUncompletedRequestNotes(message);
  if (withoutRequests !== message) {
    const movement = parseSms(withoutRequests, overrides, options);
    if (movement?.kind === 'transaction' && movement.type === 'expense') {
      const original = readPrincipalContext(message, movement);
      // Keep a reference back to THIS debit before removing request notes.
      // An unrelated cancelled/future credit does not qualify its principal.
      if (original?.spans[0] && hasIncompletePrincipalReference(original.raw.slice(original.spans[0].end))) return null;
    }
    return movement ? { ...movement, raw: message } : null;
  }
  let parsed = parseSmsInner(message, overrides, options);
  if (!parsed) {
    // A currency outside the offline table: convert only with a dated rate
    // already known on this device. Otherwise the alert is refused here and
    // parseForeignAwaitingRate hands it to Review; it is never dropped.
    ensureCurrencyPatterns();
    const probe = probeExtendedForeign(message, overrides, options);
    const day = probe ? probe.date ?? localIsoDay(options?.observedAt) : null;
    if (probe && day) {
      const local = getActiveMarket().currency.code;
      const lookup = options?.fxLookup ?? ((base: string, quote: string, date: string) =>
        cachedReferenceQuote(base, quote, date));
      const quote = lookup(probe.originalCurrency!, local, day);
      if (quoteFitsDay(quote, day) && quote.base === probe.originalCurrency && quote.quote === local) {
        const priced = withExtendedRates((code) => code === quote.base
          ? { rate: quote.rate, source: 'reference', date: quote.date } : null,
        () => parseSmsInner(message, overrides, options));
        if (priced && priced.fxSource === 'reference' && priced.originalCurrency === quote.base) parsed = priced;
      }
    }
  }
  if (!parsed) return null;
  if (parsed.kind === 'transaction') {
    const context = readPrincipalContext(message, parsed);
    if (context) {
      const { raw, spans, refund } = context;
      if (refund === 'paid-out' && parsed.type === 'income') {
        parsed = { ...parsed, type: 'expense', transferHint: false, categoryGuess: 'other', categoryDeliberate: true };
      } else if (parsed.type === 'expense' && (refund === 'completed' || isCompletedPrincipalRefund(raw, spans[0]))) {
        parsed = { ...parsed, type: 'income', transferHint: false, categoryGuess: 'other', categoryDeliberate: true,
          merchant: parsed.merchant.replace(/\s*(?:،|,)?\s*(?:و?تم\s+)?(?:استرداد|استرجاع|إرجاع|ارجاع)(?:ها|ه)\s*$/u, '').trim() || 'Refund' };
      }
      // A chargeback that explicitly left the account is not a refund credit.
      if (parsed.type === 'income' && principalChargebackDebit(raw, spans[0]) && CHARGEBACK_DEBIT_RE.test(raw)) {
        parsed = { ...parsed, type: 'expense', merchant: 'Chargeback reversal',
          categoryGuess: 'other', categoryDeliberate: true, transferHint: false };
      }
      if (hasUnsettledPrincipalInContext(context, parsed)) return null;
    }
  }
  // The shared credit-settled veto (CEO 080fa431), on the direction the principal context settled. A blanked re-read has
  // no credit clause left, so it cannot recurse twice.
  if (parsed.kind === 'transaction' && parsed.type === 'income' && hasOnlyUnsettledCredit(message)) return null;
  const vetted = vetoUnsettledCredit(message, parsed, (text) => parseSms(text, overrides, options));
  if (vetted !== parsed) return vetted;
  // An Indian domestic-rail (NEFT/IMPS/RTGS/UPI) movement in a foreign
  // currency is an account at a bank abroad: "HSBC" is a UAE sender too, and an
  // HSBC India credit of INR 3,200 was booked as AED income at the offline
  // fallback rate. A UAE/Saudi account never moves money over those rails, so
  // refuse it here (Review keeps it) instead of guessing a conversion.
  if (parsed.originalCurrency && parsed.originalCurrency !== getActiveMarket().currency.code &&
    parsed.fxSource !== 'bank' && FOREIGN_DOMESTIC_RAIL_RE.test(message)) {
    return null;
  }
  // The same obligation is named on both sides of its lifecycle: a provider
  // reminder calls it an account/party ID, while a bank bill-pay receipt often
  // calls it a consumer number. Keep the closed label + last4 on both. The
  // bills module may compare the tails only after month, amount and
  // one-to-one-claim checks have also succeeded.
  const billIdentity =
    parsed.kind === 'billDue' || parsed.paymentFlowSide === 'receipt'
      ? extractBillIdentity(message)
      : null;
  const named = bankFromMessage(message);
  return {
    ...parsed,
    ...(billIdentity ? { billIdentity } : {}),
    ...(named ? { bankHint: named.name } : {}),
  };
}

export function parseSmsBatch(
  text: string,
  overrides?: Record<string, CategoryId>,
  interpret?: (message: string) => ParsedSms | null,
): ParsedSms[] {
  const rows = text
    .split(/\n\s*\n/)
    .map((m) => interpret ? interpret(m) : parseSms(m, overrides))
    .filter((p): p is ParsedSms => p !== null);
  const out: ParsedSms[] = [];
  for (const row of rows) {
    const prev = out[out.length - 1];
    const restatement =
      prev &&
      prev.amountFils === row.amountFils &&
      (prev.card?.last4 ?? null) === (row.card?.last4 ?? null) &&
      prev.date === row.date &&
      prev.kind === row.kind &&
      prev.type === row.type &&
      merchantsAgree(prev, row) &&
      ARABIC_RE.test(prev.raw) !== ARABIC_RE.test(row.raw);
    if (!restatement) {
      out.push(row);
      continue;
    }
    if (ARABIC_RE.test(prev.raw) && !ARABIC_RE.test(row.raw)) out[out.length - 1] = row;
  }
  return out;
}
