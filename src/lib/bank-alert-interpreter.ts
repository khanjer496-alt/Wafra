import {
  automaticMeaning,
  isApplicationPurchaseOffer,
  isCompletedCashbackCredit,
  isExpectedFutureMoneyNotice,
  SEMANTIC_CANDIDATE_LANGUAGE,
} from '@/lib/bank-alert-semantic-rules';
import { readMerchantCategoryOverride } from '@/lib/categories';
import { withoutUnrelatedPendingTransactionStatus } from '@/lib/principal-posting-guards';
import { withoutNotYou } from '@/lib/stated-outcome';
import { asksToApprove, countsOfALimit, wonders } from '@/lib/world-alert-doubt';
import { daysIn, monthAlone } from '@/lib/world-days';
import {
  evidenceForMeaning,
  meaningFromParsed,
  reviewEvidence,
  semanticParsed,
} from '@/lib/bank-alert-semantic-output';
import type {
  BankAlertInterpretation,
  InterpretBankAlertInput,
} from '@/lib/bank-alert-semantic-types';
import {
  ledgerCurrencyExponent,
  pinnedLedgerCurrencyCode,
  withMarketPackForParsing,
} from '@/lib/markets';
import {
  creditNoteBesideDebit,
  completedDebitBesideCredit,
  hasArabicRefundHeading,
  hasMalformedBankAmount,
  hasOnlyUnsettledCredit,
  hasUnsettledPrincipal,
  isInformationOnlyAlert,
  isNonCashNotice,
  nonPostingReason,
  normalizeArabic,
  parseSms,
  refundSideNoteVerdict,
  statesOpenCredit,
  type ParsedSms,
} from '@/lib/sms-parser';
import {
  hasAffirmativeSettledMovement,
  launchPrincipalClassificationSource,
  inspectUnparsedLaunchAlert,
  inspectUnparsedLaunchSemantics,
  type UnparsedLaunchAlertDecision,
  type UnparsedLaunchSemanticDecision,
} from '@/lib/unparsed-launch-alert';

export type {
  AccountingMeaning,
  BankAlertInterpretation,
  InterpretationEvidence,
  InterpretBankAlertInput,
} from '@/lib/bank-alert-semantic-types';

const legacyResult = (
  parsed: ParsedSms,
  meaning = meaningFromParsed(parsed),
): BankAlertInterpretation => ({
  outcome: 'parsed',
  origin: 'legacy',
  parsed,
  meaning,
  evidence: ['legacy-parser'],
});

const GENERIC_PURCHASE_TITLES = new Set([
  'Card purchase',
  'Card payment',
  'Account debit',
  'Outgoing transfer',
  'Bank transfer',
  'Card',
]);

const isPostedCardPurchase = (source: string, legacy: ParsedSms, fee = false): boolean =>
  legacy.kind === 'transaction' && legacy.type === 'expense' && legacy.card !== null &&
  legacy.card.kind !== 'account' &&
  legacy.categoryGuess !== 'cash-withdrawal' &&
  // A bill paid by card is read as the bill it is; the fee line beneath a purchase makes no fee of any of them.
  (fee || (legacy.categoryGuess !== 'utilities' && legacy.categoryGuess !== 'telecom' && legacy.categoryGuess !== 'home-services')) &&
  legacy.cardPaymentSide === undefined &&
  legacy.paymentFlowSide === undefined &&
  (/\b(?:card\b[^.\n]{0,56}\b(?:charged|used)|(?:card\s+|pos\s+)?purchase(?:d)?\b)\b|شراء|دفع بالبطاق[هة]/iu.test(source) ||
    (legacy.merchant === 'Card purchase' &&
      /\b(?:debited|charged)\b[^.\n]{0,56}\b(?:using|from)\s+(?:your\s+)?card\b/iu.test(source)));

const protectedCardPurchaseResult = (legacy: ParsedSms): BankAlertInterpretation => {
  if (!legacy.transferHint) return legacyResult(legacy, 'card-purchase');
  return {
    outcome: 'parsed',
    origin: 'semantic',
    parsed: { ...legacy, transferHint: false },
    meaning: 'card-purchase',
    evidence: ['legacy-parser', 'card-purchase-language'],
  };
};

const feePostingPrecedesVerb = (source: string): boolean => {
  const feeIndex = source.search(
    /\b(?:annual|monthly|maintenance|service|membership|renewal|overdraft|overlimit|late payment|insufficient balance|nsf)?\s*(?:card\s+|account\s+|bank\s+)?(?:fee|commission|charge)\b[\s\S]{0,80}\b(?:charged|debited|deducted)\b/iu,
  );
  if (feeIndex < 0) return false;
  const purchaseIndex = source.search(
    /\b(?:card\b[^.\n]{0,56}\b(?:charged|used)|(?:card\s+|pos\s+)?purchase(?:d)?\b)|شراء|دفع بالبطاق[هة]/iu,
  );
  return purchaseIndex < 0 || feeIndex <= purchaseIndex;
};

const isCompactCardCreditReturn = (source: string): boolean =>
  /\bcr\b/iu.test(source) && /\bcard\b/iu.test(source) &&
  /\b(?:pos|(?:card\s+)?pur)\b/iu.test(source);

/** Preserve an already-proven return of the purchase, not a reversed credit.
 * The card must directly precede the completed-return verb in the opening
 * purchase clause. "Credit Card" is an instrument, not money taken back.
 * parseSms still owns the amount, date, source and non-posting safeguards.
 * FIX4 (CEO 676bbe7a): a dot inside the shop name ("NOON.COM") no longer ends the clause, and the shop may follow the card
 * ("with Debit Card ending 1234 at NOON.COM has been refunded"), and the Liv/ENBD "Purchase amount ... on your Debit Card"
 * form may omit the card digits. CEO 1014684b: that form also names the user's own account ("on your account ending 1234
 * has been refunded"), a refund to the user like "to your card"; the "Purchase of" form still needs a card. Without this the
 * semantic reader booked the completed refund as a purchase on the launch session and native paths. */
const isCompletedCardPurchaseReturn = (source: string, legacy: ParsedSms): boolean =>
  legacy.kind === 'transaction' && legacy.type === 'income' &&
  legacy.categoryGuess === 'other' && !legacy.transferHint &&
  ((legacy.card !== null && legacy.card.kind !== 'account' &&
    /^(?:your\s+)?(?:card\s+|pos\s+)?purchase\s+of\b(?:[^.\n]|\.(?=\S)){0,160}?\b(?:with|using|on)\s+(?:your\s+)?(?:(?:credit|debit|covered)\s+)?card\s+(?:ending(?:\s+with)?\s+)?[x*\d -]{4,32}(?:\s+at\s+(?:[^.\n]|\.(?=\S)){1,80}?)?\s+(?:has\s+been|was)\s+(?:successfully\s+)?(?:reversed|refunded)\b/iu.test(source)) ||
    // The Liv/ENBD form names the purchase AMOUNT and its shop before the
    // card: "Purchase amount of AED 120.50 at NOON on your Credit Card ending
    // 1234 has been successfully refunded". Completed wording only.
    /^purchase\s+(?:amount|amt)\s+of\b(?:[^.\n]|\.(?=\S)){0,160}?\bon\s+your\s+(?:(?:(?:credit|debit|covered|prepaid)\s+)?card|account)(?:\s+(?:ending(?:\s+with)?\s+)?[x*\d -]{4,32})?\s+has\s+been\s+(?:successfully\s+|fully\s+)?refunded\b/iu.test(source)) &&
  !FUTURE_REFUND.test(source);
/** "…and will be refunded", "will be credited back": a refund not yet made. */
const FUTURE_REFUND = /\bwill\s+be\s+(?:refunded|reversed|credited)\b/iu;

const mistookInstrumentLast4ForAmount = (
  source: string,
  market: 'AE' | 'SA',
  legacy: ParsedSms | null,
): boolean => {
  const last4 = legacy?.card?.last4;
  if (!legacy || !last4 || legacy.amountFils !== Number(last4) * 100) return false;
  const currency = market === 'AE' ? 'AED' : 'SAR';
  const escapedLast4 = last4.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(
    String.raw`(?:\b(?:account|card|cc)|a\/?c)\b[^.\n]{0,24}\b${escapedLast4}\s+${currency}\s+[\d,.]+`,
    'iu',
  ).test(source);
};

const isUnpostedSalaryPromotion = (source: string, legacy: ParsedSms): boolean =>
  legacy.categoryGuess === 'salary' &&
  /\b(?:salary|payroll|wps)\b(?:[^.\n]|\.(?=\d)){0,48}\b(?:advance\s+)?offer\b|\bsalary\s+advance\b/iu.test(source) &&
  /\b(?:apply\s+(?:now|today)|switch|open\s+(?:an?\s+)?account|sign\s*up|join)\b/iu.test(source) &&
  !hasAffirmativeSettledMovement(source);

const semanticDecision = (
  source: string,
  market: 'AE' | 'SA',
  fallback: UnparsedLaunchAlertDecision,
  legacy: ParsedSms | null,
): UnparsedLaunchAlertDecision | UnparsedLaunchSemanticDecision => {
  if (fallback.outcome === 'review') return fallback;
  // parseSms returning a row proves a settled movement survived its stricter
  // future-clause gate. Semantic interpretation may therefore inspect the
  // real clause even when a separate future-looking footer is present. A
  // parser miss keeps the conservative blanket refusal.
  return legacy ? inspectUnparsedLaunchSemantics(source, market, true) : fallback;
};

const parseSemanticReview = (
  source: string,
  market: 'AE' | 'SA',
  fallback: UnparsedLaunchAlertDecision,
  decision: Extract<UnparsedLaunchSemanticDecision, { outcome: 'review' }> |
    Extract<UnparsedLaunchAlertDecision, { outcome: 'review' }>,
  legacy: ParsedSms | null,
): BankAlertInterpretation | null => {
  if ('market' in decision.review && decision.review.market !== market) return null;
  const trustedInstitution = 'market' in decision.review;
  const evidence = reviewEvidence(decision.review, trustedInstitution);
  const classificationSource = decision.review.direction === 'debit'
    ? launchPrincipalClassificationSource(source, market) : source;
  const meaning = automaticMeaning(classificationSource, decision.review, legacy);
  if (!meaning) {
    if (!legacy && trustedInstitution && fallback.outcome === 'review') {
      return {
        outcome: 'review',
        meaning: fallback.review.direction === 'credit' ? 'generic-income' : 'unknown',
        review: fallback.review,
        evidence,
      };
    }
    return null;
  }
  const legacyMeaning = legacy ? meaningFromParsed(legacy) : null;
  // Merchant names and promotional footers are untrusted free text. A card
  // purchase already tied to a specific shop cannot become a salary, own
  // transfer, ATM withdrawal, fee or card settlement merely because that shop
  // (or a later footer) contains one of those words.
  if (legacy && meaning !== 'card-purchase' && isPostedCardPurchase(source, legacy, meaning === 'fee') &&
    !(meaning === 'fee' && feePostingPrecedesVerb(source)) &&
    !(meaning === 'refund' && decision.review.direction === 'credit' &&
      isCompactCardCreditReturn(source))) {
    return protectedCardPurchaseResult(legacy);
  }
  if (legacy && legacy.kind !== 'transaction' &&
    !(legacy.kind === 'cardPayment' && meaning === 'card-settlement')) {
    return legacyResult(legacy, legacyMeaning ?? meaningFromParsed(legacy));
  }
  const expectedType = decision.review.direction === 'credit' ? 'income' : 'expense';
  const expectedCardSide = decision.review.direction === 'credit' ? 'receipt' : 'debit';
  const needsNormalization = meaning === 'own-account-transfer' ||
    (meaning === 'external-transfer' && legacy?.transferHint === true) ||
    (meaning === 'utility-payment' && legacy?.paymentFlowSide !== 'receipt') ||
    (meaning === 'card-purchase' && legacy !== null &&
      GENERIC_PURCHASE_TITLES.has(legacy.merchant)) ||
    (meaning === 'card-settlement' &&
      (legacy?.type !== expectedType || legacy.cardPaymentSide !== expectedCardSide));
  if (legacy && legacyMeaning === meaning && !needsNormalization) {
    return legacyResult(legacy, meaning);
  }
  const parsed = semanticParsed(source, decision.review, legacy, meaning);
  if (!parsed || (!legacy && !trustedInstitution)) return null;
  return {
    outcome: 'parsed',
    origin: 'semantic',
    parsed,
    meaning,
    evidence: [...evidence, evidenceForMeaning(meaning)],
  };
};

const finalFallback = (
  fallback: UnparsedLaunchAlertDecision,
  legacy: ParsedSms | null,
): BankAlertInterpretation => {
  if (legacy) return legacyResult(legacy);
  if (fallback.outcome === 'review') {
    return {
      outcome: 'review',
      meaning: fallback.review.direction === 'credit' ? 'generic-income' : 'unknown',
      review: fallback.review,
      evidence: reviewEvidence(fallback.review, true),
    };
  }
  return {
    outcome: 'refuse',
    meaning: 'unknown',
    reason: fallback.reason,
    evidence: [],
  };
};

const FIRST_SUM = /(?:(?<!\p{L})(?:AED|SAR|SR|Dhs?\.?|USD|EUR|GBP|QAR|KWD|BHD|OMR|EGP|INR|PKR|TRY|JOD)|درهم|ريال|ر\.?\s?س|د\.?\s?إ|[$€£])\s?[\d٠-٩]|(?<![\d٠-٩])[\d٠-٩][\d٠-٩.,٫٬]*\s?(?:(?:AED|SAR|SR|Dhs?)(?!\p{L})|درهم|دراهم|ريال|ر\.?\s?س|د\.?\s?إ)/iu;
/** "تريد نتفليكس خصم 39.00 ريال", "يمكن للمتجر خصم ما يصل إلى …": what a shop wants to take, tried to take or may take. */
const WANTS_TO_TAKE = /(?<!\p{L})(?:[تي]ريد|[تي]رغب|[تي]حاول|حاولت?|يمكن|ممكن|[تي]عتزم|[تي]نوي|عايزه?|عاوزه?)\s(?:[^.،؛\n]{0,60}?[\s])?[يت]?(?:خصم|سحب|استقطاع|تحصيل)(?:\s+(?:ما\s+يصل\s+[إا]ل[ىي]|مبلغ|قيمة|حتى|لحد))*\s*$/u;
/** "You have a transaction to verify", "لديك عملية تنتظر موافقتك": the bank asks before it pays, and tells in a second alert that it paid. */
const waitsForApproval = (told: string): boolean => {
  // "Your transaction pending approval is separate! AED 250.00 was debited …": another transaction waits.
  const source = withoutUnrelatedPendingTransactionStatus(told);
  const sum = FIRST_SUM.exec(source);
  return !!sum && (asksToApprove(source.slice(0, sum.index)) || WANTS_TO_TAKE.test(source.slice(0, sum.index)) || wonders(source, { start: sum.index, end: sum.index + sum[0].length }));
};
const NAMES_A_CARD = /[*x•]{2,}\s?\d{3,4}(?!\d)|(?:ending|المنتهية|تنتهي)\D{0,12}\d{3,4}(?!\d)/iu;
const MONEY_SPENT = /(?<!\p{L})(?:spent|spend(?:ing)?|expenses|صرفت|[أا]نفقت|(?:ال)?مصروفات\p{L}*|(?:ال)?[إا]نفاق\p{L}*)(?!\p{L})/iu;
const IN_THE_MONTH = /(?:(?<!\p{L})(?:in|for|during|throughout|of)\s+(?:the\s+month\s+of\s+)?|(?:في|خلال|عن|لشهر|شهر)\s+)$/iu;
/** "You spent AED 12,400.00 in September", "مصروفاتك في سبتمبر": a whole month's payments in one figure. */
const totalsAMonth = (source: string, sum: number): boolean => {
  const from = Math.max(...['. ', '! ', '\n'].map((end) => source.lastIndexOf(end, sum) + 1)); const end = source.slice(sum).search(/[.!؟?](?:\s|$)|\n/u);
  const told = source.slice(from, end < 0 ? source.length : sum + end); const month = MONEY_SPENT.test(told) ? monthAlone(told) : null;
  return !!month && IN_THE_MONTH.test(told.slice(0, month.start)) && !daysIn(told).length;
};
/** "You have used AED 1,240.00 of your credit limit", "صرفت ¤ من ميزانيتك": what payments told before have come to. "… deducted from the limit of card ****1234" is one payment. */
const tellsOfALimit = (source: string): boolean => {
  const sum = FIRST_SUM.exec(source);
  if (!sum) return false;
  const counted = countsOfALimit(source.slice(0, sum.index), source.slice(sum.index + sum[0].length));
  return counted === 'budget' || ((counted === 'limit' || totalsAMonth(source, sum.index)) && !NAMES_A_CARD.test(source));
};

/**
 * "We have received AED 2,490.00 towards your loan account", "تم استلام قسط القرض": the word is the lender's, and the money left the
 * reader. The regional grammar takes "received" for income; the second reading knows a repayment.
 */
const PAID_INTO_A_LOAN = new RegExp([
  String.raw`(?<!\p{L})(?:received|credited|deposited|applied|posted|paid)(?!\p{L})(?:[^.!?\n]|\.(?=\d)){0,60}?\s(?:towards?|to|into|in|against|on|for)\s+(?:your|the|ur)\s+(?:[\p{L}&'’-]+\s+){0,3}?(?:loan|mortgage|finance|financing|murabaha)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:received|credited|deposited|applied|posted)(?!\p{L})(?:[^.!?\n]|\.(?=\d)){0,60}?\s(?:your|the|ur)\s+(?:[\p{L}&'’-]+\s+){0,3}?(?:loan|mortgage|finance|financing|murabaha)\s+(?:instal+ments?|emi|re?-?payments?)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:loan|mortgage|finance|financing|murabaha)\s+(?:instal+ments?|emi|re?-?payments?)(?!\p{L})(?:[^.!?\n]|\.(?=\d)){0,60}?\s(?:received|credited|posted|applied)(?!\p{L})`,
  String.raw`(?:استلام|استلمنا|إيداع|ايداع|إضافة|اضافة|قيد)(?:[^.!؟\n]|\.(?=\d)){0,60}?(?:(?:لسداد|عن|من|على|لحساب|إلى\s+حساب|الى\s+حساب|في\s+حساب)\s+(?:قسط\s+|أقساط\s+|اقساط\s+)?|قسط\s+|أقساط\s+|اقساط\s+|ل)(?:ال)?(?:قرض|تمويل|مرابحة|رهن)`,
].join('|'), 'iu');

/**
 * Whether the regional grammar turned an alert down for what it SAYS (a promise, help text, an offer, a spoiled figure, a
 * credit still to come), and not because it never learnt the layout. Only the second kind may be read again
 * (launch-alert-parser.ts, parseSecondReading).
 */
export const launchGrammarRefuses = (told: string, sender: string, market: 'AE' | 'SA'): boolean => {
  // "If you did not do this, contact us." speaks to somebody else.
  const source = withoutNotYou(told);
  return isExpectedFutureMoneyNotice(source) || waitsForApproval(source) || tellsOfALimit(source) || isInformationOnlyAlert(source) || isNonCashNotice(source) || nonPostingReason(source) !== null ||
  withMarketPackForParsing(market, () => hasMalformedBankAmount(source, sender)) || isApplicationPurchaseOffer(source) ||
  refundSideNoteVerdict(source) !== 'none' || statesOpenCredit(source) || /^(?:blank|refuse)$/.test(creditNoteBesideDebit(source));
};

/**
 * Deep launch interpretation seam.
 *
 * Existing parser results are the baseline. Independent semantic evidence may
 * correct a closed set of self-proving accounting meanings, but never the
 * parser's amount/currency. Future, failed, statement, due-only, unknown-credit
 * and multi-money alerts remain non-posting or review. A new automatic row also
 * requires exact launch-institution sender evidence; sender-free semantics may
 * only correct a row the legacy parser already intended to import.
 */
export const interpretBankAlert = ({
  source,
  sender,
  market,
  overrides = {},
  observedAt,
}: InterpretBankAlertInput): BankAlertInterpretation => {
  if (isExpectedFutureMoneyNotice(source)) {
    return { outcome: 'refuse', meaning: 'unknown', reason: 'non-posting', evidence: [] };
  }
  // Help text and available-limit information quote a figure that did not
  // move; "شراء معلومة: ب 450.00 SR هو الحد المتاح" must not be rebuilt as a
  // purchase from its "شراء" heading once parseSms has refused it.
  if (isInformationOnlyAlert(source)) {
    return { outcome: 'refuse', meaning: 'unknown', reason: 'non-posting', evidence: [] };
  }
  // A refused legacy parse is not permission to reconstruct the same money
  // through semantic fallback. Every launch result is a two-decimal AED/SAR
  // amount, including results created without a legacy row.
  const pinnedCurrency = pinnedLedgerCurrencyCode();
  if (pinnedCurrency && (pinnedCurrency !== (market === 'AE' ? 'AED' : 'SAR') ||
    ledgerCurrencyExponent() !== 2)) {
    return { outcome: 'refuse', meaning: 'unknown', reason: 'unsupported-currency', evidence: [] };
  }
  if (withMarketPackForParsing(market, () => hasMalformedBankAmount(source, sender))) {
    return { outcome: 'refuse', meaning: 'unknown', reason: 'unclear-amount', evidence: [] };
  }
  const legacy = withMarketPackForParsing(market, () =>
    parseSms(source, overrides, { sender, observedAt }));
  if (legacy?.kind === 'transaction' && (waitsForApproval(source) || tellsOfALimit(source) || (legacy.type === 'income' && PAID_INTO_A_LOAN.test(source)))) {
    return { outcome: 'refuse', meaning: 'unknown', reason: 'non-posting', evidence: [] };
  }
  // Application/financing copy may be appended to a real purchase alert. The
  // mature regional parser gets first right of refusal: only a message that it
  // did NOT prove as a posting may be suppressed by this sales-offer shape.
  if (!legacy && isApplicationPurchaseOffer(source) && !hasAffirmativeSettledMovement(source)) {
    return { outcome: 'refuse', meaning: 'unknown', reason: 'non-posting', evidence: [] };
  }
  // In a compact field list, "A/C 1234 AED 7,500" contains a currency-suffix
  // shape that the legacy parser may read as AED 1,234. Treat that specific
  // structural collision as no legacy result; the semantic inspector still
  // requires one unambiguous movement amount and a trusted institution.
  const capturedLegacy = mistookInstrumentLast4ForAmount(source, market, legacy) ? null : legacy;
  // Keep the explicit offset name, so an unrelated equal-value outgoing
  // transfer cannot consume this credit through generic transfer pairing.
  const cashback = capturedLegacy && isCompletedCashbackCredit(source, capturedLegacy);
  const cashbackCategory = cashback ? readMerchantCategoryOverride(overrides, 'Cashback', 'income') : undefined;
  const usableLegacy = cashback && capturedLegacy
    ? { ...capturedLegacy, merchant: 'Cashback', ...(cashbackCategory ? {
        categoryGuess: cashbackCategory, categoryDeliberate: true, categoryPinned: true as const,
      } : {}) }
    : capturedLegacy;
  // Review 1e2ad89f: a refund sentence with no amount beside the alert's own movement is not a refund credit, so the
  // semantic reader must not re-read the alert as one (it booked "AED 250.00 was debited ... When a refund is credited to
  // your card ..." as income). parseSms has already judged such a note: its row stands, and without one Review at most.
  if (refundSideNoteVerdict(source) !== 'none') {
    if (usableLegacy) return legacyResult(usableLegacy);
    const pending = inspectUnparsedLaunchAlert(source, sender);
    return pending.outcome === 'review'
      ? finalFallback(pending, null)
      : { outcome: 'refuse', meaning: 'unknown', reason: 'non-posting', evidence: [] };
  }
  // The shared credit-settled veto (CEO 080fa431): parseSms refused a credit that is conditional, negated, pending, sent to
  // someone else, taken back or only "processed"; the semantic reader must not book it as income. Review at most.
  if (!usableLegacy && hasOnlyUnsettledCredit(source)) {
    const pending = inspectUnparsedLaunchAlert(source, sender);
    return pending.outcome === 'review'
      ? finalFallback(pending, null)
      : { outcome: 'refuse', meaning: 'unknown', reason: 'non-posting', evidence: [] };
  }
  // Beside a separate debit (oracle D rules) parseSms has judged the credit notes too: the debit stands when every note is
  // unsettled, and a refusing note leaves Review at most. The semantic reader must not read such a note as a refund credit
  // (it booked "تم خصم … لم يتم استرداد المبلغ إلى بطاقتك." as income).
  const noteBesideDebit = creditNoteBesideDebit(source);
  if (noteBesideDebit === 'blank' || noteBesideDebit === 'refuse') {
    if (usableLegacy && !(usableLegacy.kind === 'transaction' && usableLegacy.type === 'income')) return legacyResult(usableLegacy);
    const pending = inspectUnparsedLaunchAlert(source, sender);
    return pending.outcome === 'review'
      ? finalFallback(pending, null)
      : { outcome: 'refuse', meaning: 'unknown', reason: 'non-posting', evidence: [] };
  }
  const semanticText = normalizeArabic(source).replace(/\s+/gu, ' ');
  if (usableLegacy && isCompletedCardPurchaseReturn(semanticText, usableLegacy)) {
    return legacyResult(usableLegacy, 'refund');
  }
  // A purchase the bank says WILL be refunded or credited back has not moved
  // money yet. Whatever parseSms read from it, the purchase words in the same
  // sentence are not independent debit evidence: the semantic reader used to
  // rebuild "has been reversed and will be refunded" as money OUT. Review at
  // most, as for the Arabic refund notice below.
  if (usableLegacy?.kind === 'transaction' && usableLegacy.type === 'income' &&
    FUTURE_REFUND.test(semanticText) && /\b(?:purchase|refund|revers)/iu.test(semanticText)) {
    const pending = inspectUnparsedLaunchAlert(source, sender);
    return pending.outcome === 'review'
      ? finalFallback(pending, null)
      : { outcome: 'refuse', meaning: 'unknown', reason: 'non-posting', evidence: [] };
  }
  // A Saudi refund heading over a purchase field list. parseSms already proved
  // the completed refund (its forecast/request guards run first); the purchase
  // word beneath the heading is not independent debit evidence.
  if (usableLegacy?.kind === 'transaction' && usableLegacy.type === 'income' &&
    hasArabicRefundHeading(source)) {
    return legacyResult(usableLegacy, 'refund');
  }
  if (usableLegacy && !SEMANTIC_CANDIDATE_LANGUAGE.test(semanticText)) {
    return legacyResult(usableLegacy);
  }
  const fallback = inspectUnparsedLaunchAlert(source, sender);
  // parseSms refused a refund-headed alert because an unfinished notice sits
  // under the heading. The purchase word beneath the heading is the purchase
  // being refunded, so the fallback must never rebuild it as money OUT:
  // Review at most.
  if (!usableLegacy && hasArabicRefundHeading(source)) {
    return fallback.outcome === 'review'
      ? finalFallback(fallback, null)
      : { outcome: 'refuse', meaning: 'unknown', reason: 'non-posting', evidence: [] };
  }
  // A legacy salary label inside an acquisition offer is not proof that money
  // moved. Keep this narrow: real bank alerts often use field-list purchase
  // headings plus promotional footers and must retain their legacy result.
  if (usableLegacy && fallback.outcome === 'refuse' &&
    isUnpostedSalaryPromotion(source, usableLegacy)) {
    return finalFallback(fallback, null);
  }
  const decision = semanticDecision(source, market, fallback, usableLegacy);
  if (decision.outcome === 'review') {
    const semantic = parseSemanticReview(source, market, fallback, decision, usableLegacy);
    if (semantic) {
      // A semantic refund label cannot borrow an independently proven debit's
      // price for an amount-free note. Preserve the mature receipt here too,
      // before callers that have no pinned ledger currency see the result.
      // Owned completed returns fail this separate-debit proof and keep their
      // existing credit/held routes. No nullable currency fallback is relaxed.
      if (semantic.outcome === 'parsed' && semantic.meaning === 'refund' &&
        semantic.parsed.kind === 'transaction' && semantic.parsed.type === 'income' &&
        usableLegacy?.kind === 'transaction' && usableLegacy.type === 'expense' &&
        withMarketPackForParsing(market, () => completedDebitBesideCredit(source, { sender }))) {
        return legacyResult(usableLegacy);
      }
      if (semantic.outcome === 'parsed' && withMarketPackForParsing(market, () =>
        hasUnsettledPrincipal(source, semantic.parsed))) {
        return usableLegacy ? legacyResult(usableLegacy) : finalFallback(fallback, null);
      }
      return semantic;
    }
  }
  return finalFallback(fallback, usableLegacy);
};
