import { currencyMinorUnits } from '@/lib/currency-metadata';
import { getActiveCountry } from '@/lib/country';
import { isUnboundAndroidSourceKey, isUsableCaptureSourceIdentity } from '@/lib/capture-source-identity';
import type { FxQuote } from '@/lib/fx';
import { convertForeignConfirmation, quoteFitsDay, type ReferenceConversion } from '@/lib/fx-rates';
import { nonPostingReason, STRUCTURAL_TITLES, type ParsedSms } from '@/lib/sms-parser';
import { hasLinkCallToAction, hasClickLinkPrompt, hasMobileMoneyCallback, isLeadingNumericDiscountOffer, isUnqualifiedPeerTransferClaim, isUnqualifiedCardRepayment, isQualifiedCardRepaymentReceipt, isUnpostedCardBalanceClaim } from '@/lib/principal-posting-guards';
import type { BestEffortFormatPrefix, BestEffortMarker, CaptureInstrument } from '@/lib/types';
import type { UniversalBankEvent, UniversalMoney } from '@/lib/universal-types';
import { hasPackUnsettledWording, paysIntoReaderAccount } from '@/lib/alert-semantics';
import { withoutGeneralNotes } from '@/lib/stated-outcome';
import { givesNumberToRing, isPrivateNumber, NOT_YOU } from '@/lib/world-alert-doubt';

/**
 * BEST-EFFORT AUTOMATIC POSTING FOR UNPROVEN BANK-ALERT FORMATS.
 *
 * Only the UAE and Saudi launch grammars (years of real-alert fixtures) and
 * the certified worldwide templates are PROVEN formats. Every other country
 * and message format is unproven: its grammar is either synthetic or the
 * bank-agnostic universal parser. By explicit product decision such an alert
 * may still be added automatically, but ONLY when this one policy says the
 * message proves a single completed money movement on its own. The row is
 * then marked (`bestEffort`) so the person can confirm, edit or undo it.
 *
 * Everything this function refuses goes to Review exactly as before. It never
 * widens the AE/SA launch parser or a certified template: callers must use it
 * only after those proven paths declined, and never for an alert routed to a
 * launch market (the mature parser's refusal there is deliberate evidence).
 *
 * Guardrails, all required:
 *  - the setting "Auto-add alerts from unverified bank formats" is on;
 *  - the universal parser reads status `posted` (never pending, future,
 *    failed, informational) and no wording in the text says otherwise
 *    (pending/hold/authorisation, request, declined/failed, reversed/
 *    cancelled, OTP/verification, fraud check/unusual attempt/restriction,
 *    initiated refund/bank-details ask, promotion, statement/bill/due,
 *    scheduled), including lure wording (money owed or waiting to be
 *    released, apply/register now, shop order notices, dispute desks);
 *  - from a phone number of 7+ digits, an e-mail address, a generic header
 *    ("INFO") or a BLANK sender (iOS History, pasted text), a credit (or a
 *    debit whose only hook is "Not you? call") must name one of the reader's
 *    own accounts or cards by its tail, or match an exact certified bank
 *    template when the sender is blank (unverifiedMoneyClaim);
 *  - a supported money-movement family whose direction matches its wording
 *    (purchases/fees/withdrawals/utilities/recurring are debits, refunds are
 *    credits, transfers must say which way) with no direction issue;
 *  - exactly one principal amount: no unresolved role, no second competing
 *    transaction figure (a balance or limit is role-separated and allowed);
 *  - an explicit currency: an ISO code or a symbol the parser proved, or a
 *    shared symbol (`$`, `¥`, `Rs`) resolved ONLY through the user's own
 *    country's currency — a `$` alert for a user in Germany stays in Review;
 *  - a transaction date that is not in the future;
 *  - foreign money converts with a dated rate already on the device (or the
 *    card's own charged figure); without one the alert waits in Review.
 * Duplicate protection is not repeated here: posted rows still pass the
 * import planner's duplicate guard and Wallet near-match holding.
 */

export type BestEffortRefusal =
  | 'disabled'
  | 'launch-market'
  | 'not-posted'
  | 'non-posting-wording'
  | 'unverified-sender'
  | 'heading-only'
  | 'unsupported-family'
  | 'direction-unclear'
  | 'amount-unclear'
  | 'competing-amounts'
  | 'currency-unclear'
  | 'future-dated'
  | 'ledger-currency-unknown'
  | 'fx-rate-unavailable'
  | 'invalid-money';

export type BestEffortDecision =
  | {
      outcome: 'post';
      /** Ledger-currency minor units (converted when the alert was foreign). */
      amountFils: number;
      /** Currency of amountFils: the ledger's, or the alert's own when unpinned. */
      currency: string;
      /** The alert's own money, after any country-resolved symbol. */
      original: UniversalMoney;
      /** Present only when foreign money was converted. */
      conversion: ReferenceConversion | null;
      /** Explicit date the alert states, never inferred. */
      date: string | null;
      marker: BestEffortMarker;
    }
  | { outcome: 'review'; reason: BestEffortRefusal };

export interface BestEffortInput {
  source: string;
  /**
   * The message before the worldwide reader took harmless sentences out of `source`. "Not you? Call …" is no refusal, and is
   * the hook of a fake alert all the same.
   */
  told?: string;
  /** The complete message as it came: the reader never sees "Need help? Call …" or "History: https://…" of an old one. */
  said?: string;
  /** A text from a name or a number code on no list of banks and wallets ("TxtAlert", "28000"). */
  unlisted?: boolean;
  event: UniversalBankEvent;
  /** The persisted setting; OFF restores review-first for unproven formats. */
  enabled: boolean;
  /** The user's ISO country (country.ts); resolves shared currency symbols only. */
  country: string | null;
  /** Market the router proved for this alert, when single. */
  routedMarket: string | null;
  /** Launch market proven by the sender, if any. */
  launchSenderMarket?: string | null;
  /** Ledger currency and exponent; null means not pinned yet. */
  ledgerCurrency: string | null;
  ledgerExponent: number | null;
  /** When the alert was observed (epoch ms), for future-date and rate-day checks. */
  observedAt?: number;
  /** Network-free dated rate lookup (rates already on this device). */
  fxLookup?: (base: string, quote: string, date: string) => FxQuote | null;
  /**
   * The capture's sender ID, when known: decides whether a link may stand,
   * whether a money claim is unverified, and whether a promo footer may stand aside.
   */
  sender?: string;
  /**
   * The text matched an exact certified bank template (latam-alert-templates).
   * With a blank sender the template stands in for it; a phone number,
   * e-mail or generic sender is still an unverified money claim.
   */
  exactTemplate?: boolean;
  /** The worldwide reader found the reader's own card or account in a language namesReaderInstrument does not know. */
  ownInstrument?: boolean;
  /** Nobody is named as the sender, and the text answers for itself: a bank's name in front, or the number the money was booked under. */
  accounted?: boolean;
  /** Every address in the text is a bank's own (world-alert-wording.ts leadsToBanksOnly). */
  bankLinks?: boolean;
  /**
   * The alert says the reader's own card was paid off (world-alert-reader.ts). It is booked as the app's own "Card payment",
   * outside spending and income, so neither the family nor "paid … to your card" stands in its way. Every other veto runs.
   */
  cardBill?: boolean;
  /**
   * The person confirmed a message of the same sender with exactly these words (confirmed-layout.ts). What the words mean,
   * which figure is the payment and whose message it is have been answered: only the setting, a private number, the
   * currency, the size of the sum and the day are still checked.
   */
  confirmed?: boolean;
  /** Code-owned format prefix from the shared list. Never source text. */
  formatPrefix?: BestEffortFormatPrefix;
  /**
   * The account's own balance proved this message settled (template-induction
   * InductionSettlement, state 'proven'): its balance is the last one ±
   * exactly this amount. It stands in only for the status and side the words
   * could not prove (an unread status, a booked heading, an unnamed family or
   * an unresolved amount role). Every wording, code, link, sender, family,
   * date and currency veto below still runs, and the words may not say the
   * other side.
   */
  settlement?: {
    amountMinor: string;
    currency: string;
    direction: 'debit' | 'credit';
    /**
     * Proven from both sides: a LATER message of the account continued from
     * this one's balance (InductionResolved). Nobody can make a later real
     * alert continue from a balance that was never real, so a record with no
     * sender at all (iPhone History) needs no own-tail stand-in for one.
     */
    twoSided?: boolean;
    /**
     * 'checking' (ADD_FIRST_CHECK_AFTER): nothing proved the settlement yet.
     * The source is a proven bank sender, the amount is printed with its
     * currency and the words name the side; only the unread status stands
     * open. Added at once, marked "Checking", and confirmed or removed when
     * proof or a decline arrives. Every veto still runs.
     */
    basis?: 'balance' | 'checking';
  } | null;
}

/**
 * ADD FIRST, CHECK AFTER. The owner's decision (29 Nov 2026): until proofs
 * alone add 99% of real transactions, a message from a proven bank sender
 * (an OS-verified bank-app package, or a registered sender ID in a market
 * that enforces registration) whose only doubt is an unread status is added
 * at once, marked "Checking", instead of waiting in Review. A balance proof,
 * a second channel or a learned format confirms it; a decline of the same
 * money removes it and says so. Never for a numeric or sender-less source,
 * never when any veto fires, never when the side or the amount is open.
 * Switch it off here; nothing else changes.
 */
export const ADD_FIRST_CHECK_AFTER = true;

/** A "Checking" row (added first, still waiting for its proof). */
export const isCheckingMarker = (marker: { format?: unknown } | null | undefined): boolean =>
  typeof marker?.format === 'string' && marker.format.startsWith('checking:');

/**
 * Markets whose regulator registers every alphanumeric SMS sender ID and
 * stops unregistered ones at the network: the UAE (TDRA), Saudi Arabia
 * (CST), India (TRAI DLT headers), Singapore (IMDA SSIR: an unregistered ID
 * arrives as "Likely-SCAM", never as the bank's) and Qatar, Kuwait, Bahrain
 * and Oman (sender names registered with the operator regulator). There a
 * phone or a bulk aggregator cannot send as "HDFCBK". Elsewhere (the UK, the
 * EU, the Americas) an aggregator can set any header, so a header alone is
 * no proof of who sent it. Deliberately small; absent = not proven.
 */
const REGISTERED_SENDER_ID_MARKETS: ReadonlySet<string> = new Set(['AE', 'SA', 'IN', 'SG', 'QA', 'KW', 'BH', 'OM']);

/**
 * An SMS sender only the registered business can use: an alphanumeric
 * header (registeredAlphaSender: never a phone number, e-mail or generic
 * word) in a market that enforces sender-ID registration. A numeric sender,
 * even a short code, is never this proof. Provenance only: it never proves
 * that the money moved.
 */
export const isUnforgeableSmsSender = (sender: string | undefined, market: string | null | undefined): boolean =>
  typeof sender === 'string' && /[A-Za-z]/.test(sender) && registeredAlphaSender(sender) &&
  !!market && REGISTERED_SENDER_ID_MARKETS.has(market.toUpperCase());

/**
 * Official currency of countries whose currency shares a symbol with others.
 * Only these are needed: an unshared symbol (€, £, ₹, R$) is already proven
 * by the parser. Deliberately small and explicit; absent = no resolution.
 */
const SHARED_SYMBOL_COUNTRY_CURRENCY: Readonly<Record<string, string>> = {
  // `$`
  US: 'USD', PR: 'USD', GU: 'USD', VI: 'USD', AS: 'USD', MP: 'USD', EC: 'USD', SV: 'USD',
  CA: 'CAD', AU: 'AUD', NZ: 'NZD', SG: 'SGD', HK: 'HKD', MX: 'MXN', AR: 'ARS', CL: 'CLP', CO: 'COP',
  // `kr` (krona/krone/króna share the abbreviation)
  SE: 'SEK', NO: 'NOK', DK: 'DKK', IS: 'ISK',
  // `¥`
  JP: 'JPY', CN: 'CNY',
  // `Rs`
  IN: 'INR', PK: 'PKR', LK: 'LKR', NP: 'NPR', MU: 'MUR', SC: 'SCR',
  EG: 'EGP', SD: 'SDG', SS: 'SSP',
};

/** Exposed for tests and the settings copy; never a general country→currency map. */
export const sharedSymbolCurrencyForCountry = (country: string | null | undefined): string | null =>
  (country && SHARED_SYMBOL_COUNTRY_CURRENCY[country.toUpperCase()]) || null;

/** Countries whose own banking writes a three-decimal currency with a dot decimal point. */
const THREE_DECIMAL_COUNTRY_CURRENCY: Readonly<Record<string, string>> = {
  KW: 'KWD', BH: 'BHD', OM: 'OMR', JO: 'JOD',
};

const LAUNCH_MARKETS = new Set(['AE', 'SA']);

const POSTABLE_FAMILIES = new Set<UniversalBankEvent['family']>([
  'purchase', 'cash-withdrawal', 'refund', 'fee', 'utility', 'recurring-payment', 'transfer',
]);

const BLOCKING_ISSUES = new Set([
  'amount-role-unresolved',
  'posting-status-unresolved',
  // The worldwide reader met a word it cannot explain beside a payment nobody said was made.
  'unread-wording',
  'direction-unresolved',
  'direction-conflict',
  'multiple-event-adapter-required',
  'authentication-not-posting',
  'authentication-or-otp',
  'pending-not-posting',
  'promotion-not-posting',
  'settlement-adapter-required',
  'failed-not-posting',
]);

/**
 * Independent wording guard. The universal parser already classifies status;
 * this second, deliberately broad net refuses anything whose text says the
 * money has not (or not yet, or not really) moved. False refusals only cost a
 * Review tap; a false post costs trust. Covers English plus the first-wave
 * European languages, Portuguese and Arabic.
 */
const NON_COMPLETED_WORDING: readonly RegExp[] = [
  // Korean cancellation/decline/hold/limit/advert words, Chinese/Japanese
  // reversal and pre-authorisation, Polish not-completed and holds, Hindi
  // credited-back and reversal.
  /취소|거절|거부|불가|반려|대기|가승인|실패|한도|캐시백|할인|쿠폰|이벤트|撤销|冲正|取消|预授权|預授權|\bnie\s+zosta|\boczekuje\b|\bblokada\b|वापस|रिवर्स|रद्द/iu,
  // pending / holds / authorisations
  /\bpending\b|\bon\s+hold\b|\bhold\s+(?:placed|of|on|for)\b|\bpre-?auth(?:ori[sz](?:ation|ed))?\b|\bauthori[sz]ation\s+(?:hold|request|only)\b|\bblocked\s+amount\b|\bamount\s+(?:blocked|reserved)\b|\breserved\b|\bprocessing\b|\bin\s+progress\b|\bawaiting\b/iu,
  /\ben\s+attente\b|\bausstehend\b|\bvorgemerkt\b|\breserviert\b|\bpendiente\b|\bretenid[oa]\b|\bin\s+attesa\b|\bin\s+behandeling\b|\bgereserveerd\b|\bpendente\b|\bem\s+processamento\b|معلق|قيد\s+(?:المعالجة|التنفيذ)|محجوز/iu,
  // requests / collect / approval asks
  /\brequest(?:ed|s|ing)?\b|\bcollect\s+request\b|\bapprove\s+(?:this|the)\b|\bconfirm\s+(?:this|the|your)\s+(?:payment|transaction|purchase)\b|\bdemande\b|\banfrage\b|\bsolicitud\b|\brichiesta\b|\bverzoek\b|\bsolicita[çc][aã]o|طلب(?!ات(?!\p{L}))/iu,
  // declined / failed / unsuccessful
  /\bdeclin(?:e|ed|ing)\b|\bfail(?:ed|ure|s)?\b|\bunsuccessful\b|\bnot\s+(?:been\s+)?(?:processed|completed|successful|approved|authori[sz]ed)\b|\brejected\b|\binsufficient\b|\brefus(?:[ée]e?|ed)?(?!\p{L})|(?<!\p{L})[ée]chou[ée]|\babgelehnt\b|\bfehlgeschlagen\b|\brechazad[oa]\b|\brifiutat[oa]\b|\bnon\s+riuscit[oa]\b|\bgeweigerd\b|\bmislukt\b|\brecusad[oa]\b|\bnegad[oa]\b|مرفوض|رفض|فشل|لم\s+تتم/iu,
  // reversed / cancelled / void
  /\brevers(?:al|ed|e)\b|\bchargeback\b|\bcancel(?:l)?(?:ed|ation)\b|\bvoid(?:ed)?\b|\bannul[ée]|\bstorniert\b|\banulad[oa]\b|\bannullat[oa]\b|\bgeannuleerd\b|\bcancelad[oa]\b|عكس|إلغاء|الغاء|ملغ/iu,
  // OTP / verification / codes
  /\botp\b|\bone[-\s]?time\s+(?:pass(?:word|code)?|code|pin)\b|\bverification\s+code\b|\bsecurity\s+code\b|\bpasscode\b|\bdo\s+not\s+share\b|\bnever\s+share\b|\b2fa\b|\bverify\s+(?:this|the|your)\s+(?:transaction|payment|purchase)\b|\bcode\s+(?:de\s+)?(?:v[ée]rification|s[ée]curit[ée])|\bbest[äa]tigungscode\b|\bc[óo]digo\s+de\s+(?:verificaci[óo]n|seguran[çc]a|verifica[çc][aã]o)\b|\bcodice\s+(?:di\s+)?(?:verifica|sicurezza)\b|رمز\s+(?:التحقق|التفعيل)|كلمة\s+(?:المرور|السر)\s+لمرة/iu,
  // promotions
  /\bcashback\b|\bcash\s+back\b|\bdiscount\b|\b\d{1,3}\s?%\s*off\b|\boffers?\b|\bpromo(?:tion|code)?\b|\bvoucher\b|\bcoupon\b|\bwin\b|\bgiveaway\b|\bredeem\b|\bangebot\b|\brabatt\b|\bpromoci[óo]n\b|\bdescuento\b|\bsconto\b|\bkorting\b|\bdesconto\b|\bpromo[çc][aã]o|عرض|تخفيض/iu,
  // statements / bills / dues / reminders / balance-only
  /\bstatement\b|\bminimum\s+(?:amount\s+)?(?:due|payment)\b|\btotal\s+(?:amount\s+)?due\b|\bamount\s+due\b|\bdue\s+(?:date|on|by)\b|\bpayment\s+due\b|\bbill\s+(?:is\s+)?(?:due|generated|ready)\b|\breminder\b|\boverdue\b|\brelev[ée](?!\p{L})|\bkontoauszug\b|\bextracto\b|\bestratto\s+conto\b|\brekeningoverzicht\b|\bfatura\s+(?:fechada|vence)\b|كشف\s+(?:ال)?حساب|مستحق|تذكير|الحد\s+الأدنى/iu,
  // fraud checks and unconfirmed authorisations: the bank is asking, holding
  // or investigating, not reporting a completed charge ("is under review",
  // "after an unusual … purchase attempt", "We need to confirm a … purchase",
  // "checking recent activity", "Restrictions were placed on card …")
  /\bunder\s+review\b|\bunusual\b|\bsuspicious\s+(?:activity|transaction|purchase|attempt|login)\s+(?:was\s+|has\s+been\s+)?(?:detected|noticed|flagged|identified)\b|\b(?:detected|noticed|flagged)\s+(?:a\s+|some\s+)?suspicious\b|\battempt(?:ed|s)?\b|\bneed\s+to\s+(?:confirm|verify)\b|\bchecking\s+(?:(?:recent|some|your)\s+)*(?:activity|transactions?|purchases?)\b|\brestrictions?\s+(?:(?:was|were|has|have)\s+(?:been\s+)?)?(?:placed|applied|added)\b|\b(?:card|account)\s+(?:(?:has|have)\s+been\s+|is\s+(?:now\s+)?|was\s+)?(?:temporarily\s+)?(?:blocked|frozen|suspended|locked|restricted)\b|\bwas\s+(?:this|that|it)\s+(?:transaction\s+)?(?:you|yours)\b|\breply\s+(?:with\s+)?["']?(?:yes|y)["']?\s+(?:or|if)\b/iu,
  // initiated (not completed) refunds and phishing-style "update your bank
  // details to receive your refund" asks
  /\brefund\s+(?:has\s+been\s+|is\s+|was\s+)?initiated\b|\brefund\b[^.\n]{0,48}?\b(?:has\s+been|is|was)\s+initiated\b|\b(?:should|will)\s+reflect\s+(?:in|within)\s+\d|\binitiated\s+(?:a\s+|your\s+)?refund\b|\bupdate\s+(?:your\s+)?(?:bank|account|kyc|card|pan)\s+(?:details|information|info)\b|\bto\s+receive\s+(?:your|the)\s+refund\b/iu,
  // fraud questions: the bank (or a fraudster posing as one) is asking
  // whether the customer made it, which is not a report that it posted
  /\bdid\s+(?:you|u)\s+(?:make|authori[sz]e|initiate|attempt|do)\b|\bwas\s+(?:this|that|it)\s+(?:made\s+by\s+)?(?:you|yours)\b|\breply\s+(?:with\s+)?["']?(?:yes|y)["']?\s*(?:\/|or|,)\s*["']?(?:no|n)["']?\b|\b(?:respond|reply|text)\s+(?:with\s+)?["']?(?:yes|y)["']?(?=[\s.,;!]|$)|\bverify\s+(?:this|the)\s+(?:transaction|purchase|payment|charge|activity)\b|\bverify\s+(?:your\s+)?account\s+activity\b|\bif\s+(?:this\s+(?:transaction\s+)?was\s+|it\s+was\s+)?not\s+(?:made\s+by\s+|done\s+by\s+|initiated\s+by\s+)?you\b[^.\n]{0,60}?\b(?:click|tap|visit|follow|open)\b|\bif\s+(?:you\s+)?did\s+not\s+(?:make|authori[sz]e|authenticate|initiate)\b[^.\n]{0,60}?\b(?:click|tap|visit|follow|open|check\s+here)\b|\bverifique\b|\bsi\s+no\s+(?:reconoce|ha\s+sido\s+usted)\b/iu,
  // lures: refund/grant/prize bait asking the reader to act ("You will
  // receive a tax refund of $573.00 ... confirm your information")
  /\bclaim\b|\bcongrat(?:s|ulations?)\b|\byou\s+(?:have\s+|'ve\s+)?won\b|\byou\s+will\s+receive\b|\bcan\s+be\s+credited\b|\beligible\s+for\b|\bconfirm\s+(?:your\s+)?(?:information|info|details|identity)\b|\bupdate\s+(?:your\s+)?(?:details|kyc|information|info)\b|\bkyc\b|\b(?:click|tap)\s+(?:here|below|on\s+(?:the|this)\s+link|(?:the|this)\s+link)\b|\bverify\s+your\s+(?:account|identity|details)\b|\b(?:you|card|account)\s+(?:\(?do\s+not\)?\s+)?(?:has|have)\s+(?:an?\s+)?(?:outstanding\s+)?(?:tax\s+)?refund\s+of\b|\breply\s+with\s+your\s+(?:bank|account|card|details)\b|\buse\s+code\b/iu,
  // activation / verification / PIN code messages quote an amount they are
  // authorising, never one that moved
  // (any case: "Savings a/c ACTIVATION CODE is: 434165"); OTP and PIN stay
  // upper-case only so the words "pin" and "otp" in prose are not codes.
  /\bactivation\s+code\b|\bverification\s+code\b|\bauth(?:entication|ori[sz]ation)\s+code\b|\bshare\s+(?:this|the)\s+code\b/iu,
  /\bOTP\b|\bPIN\b/u,
  // offers phrased as an amount off a future purchase
  /\bflash\s+sale\b|\boff\s+(?:your|on\s+(?:your|the|all))\s+(?:next\s+|first\s+)?(?:purchase|order|bill|booking|ride|meal|trip)s?\b/iu,
  // future / scheduled / mandates
  /\bwill\s+(?:be|have\s+been)\s+(?:debited|charged|deducted|paid|processed|collected|credited|received)\b|\bscheduled\b|\bupcoming\b|\bstanding\s+(?:instruction|order)\b|\bmandate\b|\bpre-?debit\b|\bauto-?pay\s+(?:set|scheduled|registered)\b|\bsera\s+(?:d[ée]bit[ée]|pr[ée]lev[ée])|\bwird\s+(?:abgebucht|belastet)\b|\bser[áa]\s+(?:cargad[oa]|debitad[oa])\b|\bsar[àa]\s+addebitat[oa]\b|\bwordt\s+afgeschreven\b|سيتم/iu,
  // A sentence after a debit that takes it back, stops it or leaves it open
  // (Gulf-neighbour review): cancelled/unsuccessful/incomplete, card
  // suspended, the amount returned, awaiting confirmation, under review, a
  // share-the-code footer; "to be debited", "blocked", a raised dispute.
  // "If you did not make this transaction, call us" is a security footer on
  // genuine completed alerts and is deliberately NOT here.
  /ألغيت|أُلغيت|لم\s+تنجح|غير\s+ناجحة?|غير\s+مكتملة?|(?:تعليق|إيقاف|ايقاف)\s+(?:ال)?بطاق|(?:استرجاع|استرداد|إرجاع|ارجاع|إعادة|اعادة)\s+المبلغ|بانتظار|قيد\s+المراجعة|لا\s+تشارك|\bamount\s+(?:has\s+been\s+|was\s+)?(?:refunded|returned)\b|\bto\s+be\s+(?:debited|charged|deducted|collected)\b|\bblocked\b|\bdispute\s+(?:raised|registered|logged|lodged|opened|filed|initiated)\b|\bdisputed\b/iu,
  // Money that is owed, waiting or promised rather than moved (reported
  // smishing, round 7): "you're due a tax refund", "we owe you a refund",
  // "we have to refund you", "I will refund you", "entitled to",
  // "ready for disbursement", "refund payment link", "use the payment link
  // to receive", "eligible to get", "due to receive"; the "sent to you by
  // mistake, kindly send it back" reversal scam.
  /\byou(?:'re|\s+are)\s+due\s+(?:a|an|your)\b|\bwe\s+owe\s+you\b|\b(?:have|need)\s+to\s+refund\s+you\b|\b(?:i|we)\s+will\s+(?:refund|repay|return)\b|\bentitled\s+to\b|\bready\s+for\s+disbursement\b|\brefund\s+(?:payment\s+)?link\b|\b(?:click|tap|use|open|pay\s+(?:via|through|using|with))\s+(?:on\s+)?(?:the|this|our|a)\s+(?:payment\s+)?link\b|\bpayment\s*link\s+to\s+(?:receive|claim|get|collect|deposit|accept)\b|\beligible\s+to\s+(?:get|receive|claim)\b|\bdue\s+to\s+receive\b|\bsend\s+(?:it|the\s+(?:money|amount|funds))?\s*back\b|\bby\s+mistake\b|\b(?:sent|credited|transferred|deposited)\s+(?:to\s+(?:you|your\s+\w+)\s+)?in\s+error\b|\bwas\s+a\s+mistake\b|\bwrongly\s+(?:sent|credited|transferred)\b/iu,
  // The reader must act before the money is theirs: "to deposit the funds",
  // "to receive the amount", "download and withdraw it now", "collect your
  // refund", "follow the steps", "complete the form", "submit a refund
  // application", "provide your account details". A completed alert reports;
  // it never asks for a step to release the money.
  /\b(?:to|and)\s+(?:deposit|accept|collect|release|receive|withdraw)\s+(?:your\s+|the\s+|this\s+)?(?:funds?|money|refund|payment|amount|deposit|cash)\b|\bwithdraw\s+it\s+now\b|\b(?:get|collect|claim)\s+your\s+(?:\S+\s+){0,2}refund\b|\bfollow\s+the\s+steps\b|\bcomplete\s+(?:your|the|this|a)\s+(?:\w+\s+){0,2}(?:form|return|application|verification|registration)\b|\bsubmit\s+(?:a|an|your|the)\s+(?:\w+\s+)?(?:application|form|claim)\b|\bprovide\s+(?:us\s+)?(?:with\s+)?your\s+(?:full\s+name|account|bank|card)\b/iu,
  // A charge the sender still holds open or wants confirmed: "we have noticed
  // a purchase", "please confirm the following", "to confirm please call",
  // "you can view or cancel this payment"; a dormant account to activate.
  /\bnoticed\s+(?:a|an|the|some)\s+(?:\w+\s+)?(?:purchase|transaction|charge|payment|debit)\b|\bconfirm\s+(?:the\s+)?following\b|\bto\s+confirm,?\s+(?:please\s+)?(?:call|reply|click|visit)\b|\bcancel\s+(?:this|the)\s+(?:payment|transaction|transfer|order)\b|\bdormant\b|\bto\s+activate\s+(?:your|the|this)\s+(?:\w+\s+){0,2}(?:account|card)\b/iu,
  // Future collection: the shop's "amount to be paid / when it ships" is not
  // money that moved (the shop-notice words are in PROMO_AND_SHOP_WORDING).
  /\b(?:will|wil|wl)\s+be\s+(?:refunded|deposited)\b|\b(?:to|must)\s+be\s+paid\b|\bwhen\s+it\s+ships\b/iu,
  // Still to happen, in SMS shorthand or the French subjunctive: a cheque in
  // clearing that "wl be paid if in order", "click to pay", a refund
  // waiting "to deposit", an amount that "soit
  // débité" unless the reader updates their identity.
  /\b(?:wl|wil)\s+be\s+(?:paid|debited|credited|charged)\b|\b(?:click|tap)\s+to\s+pay\b|\bto\s+deposit\b|\bsoit\s+(?:d[ée]bit[ée]|pr[ée]lev[ée])|\bmettre\s+[àa]\s+jour\s+vos?\b/iu,
  // A security question that sends the reader to a link: "If this trx.
  // wasn't done by you, click ...".
  /\b(?:wasn'?t|was\s+not)\s+(?:done|made|initiated)\s+by\s+you\b[^\n]{0,30}?\b(?:click|tap|visit)\b/iu,
  // THE SAME NET FOR THE OTHER LANGUAGES THE UNIVERSAL PARSER READS. Declines,
  // holds, cancellations, one-time codes, requests, scheduled debits, bills
  // and adverts, in words that the arms above do not know. Latin words carry
  // Unicode boundaries (an accented letter is a letter); each stem is
  // literal with an optional letter tail, so the scan stays linear.
  // Portuguese/Spanish/Italian: cancelled, denied, in review, not authorised.
  /(?<![\p{L}\p{N}])(?:cancelou|cancelamento|cancelaci[óo]n|anulaci[óo]n|negou|recusou|denegad[oa]|declinad[oa]|em\s+an[áa]lise|en\s+revisi[óo]n|n[ãa]o\s+(?:foi\s+)?(?:autoriz|aprov|conclu|process|efetu)\p{L}*|no\s+(?:fue\s+)?(?:autoriz|aprob|proces|complet)\p{L}*|annullat\p{L}*|in\s+elaborazione|non\s+(?:autorizzat|eseguit|riuscit)\p{L}*|negat[oa])(?![\p{L}\p{N}])/iu,
  // Turkish (the bare word "iptal" appears in ordinary "reply RET to cancel"
  // footers, so only the passive "iptal edil-" counts).
  /(?<![\p{L}\p{N}])(?:reddedil\p{L}*|ba[sş]ar[ıi]s[ıi]z|beklemede|provizyon\p{L}*(?!\s+(?:al[ıi]nd[ıi]|al[ıi]nm[ıi][şs]t[ıi]r|onayland[ıi]|onaylanm[ıi][şs]t[ıi]r|verildi|verilmi[şs]tir))|iptal\s+edil\p{L}*|yetersiz|[sş]ifre\p{L}*|do[gğ]rulama\s+kodu|onay\s+kodu|tek\s+kullan[ıi]ml[ıi]k|talep\p{L}*|yap[ıi]lacak|edilecek|hat[ıi]rlat\p{L}*|son\s+[öo]deme|ekstre\p{L}*|kampanya\p{L}*|indirim\p{L}*)(?![\p{L}\p{N}])/iu,
  // Indonesian/Malay.
  /(?<![\p{L}\p{N}])(?:gagal|ditolak|tertunda|dibatalkan|pembatalan|menunggu|kode\s+(?:otp|verifikasi|rahasia)|kod\s+(?:tac|pengesahan)|jangan\s+(?:berikan|bagikan|kongsi)|akan\s+(?:didebe?t|dikenakan|dikredit)|permintaan|permohonan|promo\p{L}*|diskon|jatuh\s+tempo|tagihan\s+anda)(?![\p{L}\p{N}])/iu,
  // Swedish/Danish/Norwegian.
  /(?<![\p{L}\p{N}])(?:nekad\p{L}*|avvisad\p{L}*|avvist|afvist|afvis\p{L}*|reserver(?:at|et|t|ing)|reservasjon|f[öo]rfallo\p{L}*|forfald|forfalt|misslyckad\p{L}*|mislykket|mislyktes|avbruten|avbrutt|afbrudt|annulleret|kansellert|tilbud|bekr[äæa]ft[ae]\s+(?:din|ditt|dit|k[öo]pet|betalingen|betalningen))(?![\p{L}\p{N}])/iu,
  // Scandinavian and German COMPOUNDS ("betalningsförfrågan", "Zahlungsanforderung"):
  // the stem is the tail of a longer word, so no left boundary is possible.
  /f[öo]rfr[åa]gan|foresp[øo]rsel|foresp[øo]rgsel|anmodning|rabatt|kampanj|erbjudande|engangskode|eng[åa]ngskod|verifierings?kod|sikkerhedskode|sikkerhetskode|anforderung|aufforderung/iu,
  // Czech/Slovak/Polish.
  /(?<![\p{L}\p{N}])(?:zam[ií]tnut\p{L}*|zamietnut\p{L}*|odm[ií]tnut\p{L}*|blokac\p{L}*|rezervac\p{L}*|ov[eě][řr]ovac[ií]\s+k[óo]d|jednor[áa]zov\p{L}*|nedokon[čc]en\p{L}*|selhal\p{L}*|splatn\p{L}*|upom[ií]nk\p{L}*|nab[ií]dk\p{L}*|odrzucon\p{L}*|nieudan\p{L}*|anulowan\p{L}*|zablokowan\p{L}*|rezerwac\p{L}*|kod\s+(?:sms|autoryzac\p{L}*|weryfikac\p{L}*)|has[łl]o\s+jednorazowe|promocj\p{L}*|zaplanowan\p{L}*|termin\s+p[łl]atno[śs]ci)(?![\p{L}\p{N}])/iu,
  // Vietnamese and Swahili.
  /(?<![\p{L}\p{N}])(?:kh[ôo]ng\s+th[àa]nh\s+c[ôo]ng|th[ấa]t\s+b[ạa]i|t[ạa]m\s+gi[ữu]|m[ãa]\s+(?:otp|x[áa]c\s+th[ựu]c)|b[ịi]\s+t[ừu]\s+ch[ốo]i|ch[ờo]\s+x[ửu]\s+l[ýy]|khuy[ếe]n\s+m[ãa]i|[ưu]u\s+[đd][ãa]i|nh[ắa]c\s+n[ợo]|imeshindwa|haikufanikiwa|inasubiri|imekataliwa|nambari\s+ya\s+siri|punguzo|imeghairiwa|kumbusho|itakatwa|utakatwa)(?![\p{L}\p{N}])/iu,
  // German/Dutch requests, one-time codes and standing orders. Only the
  // compound TAN apps are listed: a bare "TAN" is also a common surname.
  /(?<![\p{L}\p{N}])(?:einmalpasswort|einmalcode|dauerauftrag|betaalverzoek|betaalverzoeken|eenmalige\s+code)(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])(?:pushTAN|photoTAN|smsTAN|chipTAN)(?![\p{L}\p{N}])/u,
  // Codes, adverts and referral lures in the languages the universal grammar
  // now posts (German, Dutch, Italian, Spanish, French, Polish, Greek,
  // Russian): a completed alert never asks the reader to invite or redeem.
  /(?<![\p{L}\p{N}])(?:gutschein\p{L}*|startguthaben|pr[äa]mie|willkommensbonus|sicherheitscode|einl[öo]sen|freunde\s+ein|nodig\s+(?:een\s+)?vriend|vriend\s+uit|parrain\p{L}*|invita\s+un\s+amico|codice\s+(?:otp|di\s+conferma|per)|non\s+comunicarlo|no\s+lo\s+compartas|kod\s+(?:do\s+potwierdzenia|sms|autoryzac\p{L}*)|nie\s+podawaj|κωδικ\p{L}*|μην\s+τον\s+γνωστοποι\p{L}*|код\s+(?:подтверждения|для|из\s+смс)|никому\s+не\s+(?:сообщайте|говорите|передавайте)|бонус\p{L}*|кешб[эе]к\p{L}*|акци[яи])(?![\p{L}\p{N}])/iu,
  // Approval prompts, reminders, autopay and invoices: money still to move.
  /(?<![\p{L}\p{N}])(?:freigeben|freigabe|best[äa]tige(?:n)?\s+(?:die|deine|ihre)\s+zahlung|напоминани\p{L}*|автопл[ао]т[её]ж\p{L}*|сч[её]т\s+выставлен|оплатите|к\s+оплате|ingepland|alınacak\p{L}*|alinacak\p{L}*)(?![\p{L}\p{N}])/iu,
  // Scripts without word spaces (Thai, Japanese, Chinese, Korean, Hindi): no
  // boundary is possible, so these are whole holds/codes/adverts.
  /ไม่สำเร็จ|ถูกปฏิเสธ|รอดำเนินการ|รหัส\s*OTP|ยกเลิก|ระงับ|โปรโมชั่น|ส่วนลด|ครบกำหนด|ค้างชำระ|拒否|失敗|失败|拒绝|拒絕|保留|仮売上|認証コード|ワンタイム|キャンペーン|キャンセル|取り消し|引き落とし予定|請求予定|お支払い期限|验证码|驗證碼|校验码|动态密码|動態密碼|处理中|處理中|冻结|凍結|预约|預約|优惠|優惠|账单|帳單|还款日|還款日|逾期|인증\s*번호|인증\s*코드|결제\s*예정|출금\s*예정|청구\s*예정|연체|\(광고\)|ओटीपी|विफल|असफल|लंबित|अनुरोध|ऑफर|कैशबैक/u,
];

/**
 * A fake order charge: a shop order number beside a callback or dispute hook
 * ("charged $349 for a recliner, order id AMZ1649. If you DO NOT, contact
 * us"). A wallet payment with an order ID and no hook ("Paid Rs.120 to GREEN
 * GROCERS. Order ID ...") is untouched.
 */
const ORDER_REFERENCE = /\border[\s-]*(?:id|#|no\b\.?|number)/iu;
const ORDER_CALLBACK_HOOK =
  /\b(?:not\s+you|not\s+(?:done|made)\s+by\s+you|wasn'?t\s+you|if\s+(?:you\s+)?(?:did|do)\s+not|if\s+(?:it|this)\s+(?:was|is)\s+not|dispute|helpline|ring\s+us|call\s+(?:us|immediately|now))\b/iu;
/**
 * "If any dispute, please report on <phone>": a dispute desk offered for a
 * charge, not a bank's security footer. "Call 1800... for dispute" IS a real
 * FASTag footer and is deliberately not matched.
 */
const DISPUTE_DESK = /\bif\s+any\s+(?:query\s+or\s+)?dispute\b/iu;

/**
 * LATIN AMERICAN WORDING, SCOPED TO BR/CO/MX/PE. Spanish and Brazilian
 * Portuguese purchase/security codes, two-step confirmations ("foi você?",
 * "responde SI"), scheduled Pix, bills and reminders, loan and limit offers,
 * transactions under analysis or unfinished. Applied only to an alert routed
 * to one of these markets, a person in one of them, or money in BRL/COP/MXN/
 * PEN: "token", "confirme" or "programado" in a US alert ("your Apple Pay
 * token", a cafe called CONFIRME) must not change what a US alert does.
 */
const LATAM_MARKETS: ReadonlySet<string> = new Set(['BR', 'CO', 'MX', 'PE']);
const LATAM_CURRENCIES: ReadonlySet<string> = new Set(['BRL', 'COP', 'MXN', 'PEN']);
const LATAM_NON_COMPLETED_WORDING: readonly RegExp[] = [
  /(?<!\p{L})(?:c[óo]digo\s+(?:de\s+)?(?:seguridad|autorizaci[óo]n|autoriza[çc][ãa]o|confirmaci[óo]n|confirma[çc][ãa]o|acceso|acesso|compra|transacci[óo]n)|c[óo]d\.\s*de\s+seguridad|tu\s+c[óo]digo|es\s+tu\s+c[óo]digo|clave\s+din[áa]mica|token)(?!\p{L})/iu,
  /(?<!\p{L})(?:foi\s+voc[êe]|fuiste\s+t[úu]|reconoces|reconhece|responda|responde\s+(?:s[íi]|sim|no|n[ãa]o|cancelar)|confirma\s+(?:tu|su)\s+(?:pago|compra|transacci[óo]n|operaci[óo]n)|confirme)(?!\p{L})/iu,
  /(?<!\p{L})(?:agendad[oa]|programad[oa]|se\s+(?:cargar|debitar)[áa]|en\s+proceso|em\s+processamento|em\s+an[áa]lise|en\s+an[áa]lisis|vence(?:\s+amanh[ãa])?|vencimento|pago\s+m[íi]nimo|tienes\s+un\s+pago|completa\s+tu\s+pago|fa[çc]a\s+o\s+pagamento|j[áa]\s+pode\s+agendar|novo\s+boleto|sua\s+fatura\s+(?:de\s+R\$\s?[\d.,]+\s+)?(?:est[áa]\s+dispon[íi]vel|fechou|vence)|a\s+fatura\s+do\s+cart[ãa]o\s+fechou)(?!\p{L})/iu,
  // Loan OFFERS only: a loan repayment ("pagamento do empréstimo") is real money.
  /(?<!\p{L})(?:empr[ée]stimo\s+foi\s+aprovado|pr[ée]-?aprovad[oa]|pr[ée]-?aprobad[oa]|cr[ée]dito\s+(?:de\s+R?\$\s?[\d.,]+\s+)?dispon[íi]vel|simul(?:ar|e)|limite\s+subiu|cupo\s+disponible|ganhe|garanta|cupom|invista|meses\s+sin\s+intereses)(?!\p{L})/iu,
  /(?<!\p{L})(?:n[ãa]o\s+(?:conclu[íi]d[oa]|aprovad[oa]|autorizad[oa]|realizad[oa])|no\s+fue\s+posible|no\s+(?:aprobad[oa]|autorizad[oa]))(?!\p{L})/iu,
  // A movement already reversed, returned, failed, disputed, suspended or
  // still processing ("Consumo extornado", "Pix devolvido", "en trámite").
  // Participles only: a refund NOUN ("extorno de S/ 20", "estorno de compra")
  // can announce money really credited and is left to the other guards.
  /(?<!\p{L})(?:extornad[oa]|estornad[oa]|reversad[oa]|devuelt[oa]|devolvid[oa]|sin\s+[ée]xito|sem\s+sucesso|fallid[oa]|fall[óo]|procesando|processando|n[ãa]o\s+processad[oa]|en\s+tr[áa]mite|desfeit[oa]|contestad[oa]|suspendid[oa]|suspens[oa]|no\s+se\s+pudo)(?!\p{L})/iu,
];

/** Temporary holds/charges are never a completed movement. */
const TEMPORARY_HOLD = /\btemporary\s+(?:authori[sz]ation|hold|charge|debit|block)\b|\bhold\s+amount\b/iu;
/**
 * "Authorised"/"authorisation" alone describes an approval, which may still be
 * released or change; only posted/completed/settled wording makes it money.
 */
/** "$238.00 was authorized online at RIDGELINE.COM" is how a card's purchase is told, and no hold. */
const AUTHORISATION = /\bauthori[sz](?:ation|ed(?!\s+(?:online\s+)?(?:at|with|by)\s+[\p{Lu}\d]))\b/iu;
const COMPLETED = /\b(?:completed|posted|settled)\b/iu;

/**
 * Wording that withdraws or questions the money sentence it sits beside:
 * fraud prompts ("Fraud alert", "Was this you?", "that we blocked"), an
 * advert ("Earn $5 every time…"), an accept-the-money prompt, a question or a
 * condition about the payment itself ("Has JORDAN paid you $48.20?", "If
 * JORDAN LEE paid you $48.20, mark it received").
 */
const NOT_A_SETTLED_FACT: readonly RegExp[] = [
  // A leading cashback invitation quotes a reward to earn. The launch
  // semantic fallback must not rebuild its purchase wording as a new debit.
  /^\s{0,20}(?:Dear\s+Customer[,!:]\s*)?(?:[^\n.!?\p{N}]{0,40}?[،,!:\s]\s{0,8})?احصل\s+عل[ىي]\s+(?:استرداد|استرجاع)\s+نقدي/iu,
  // A conditional footer ("In case the transaction is suspicious, call …",
  // "If you notice unusual activity …") is advice, not a fraud prompt.
  /\bfraud\s+alert\b|(?<!\b(?:if|in\s+case|should)\b[^.!?\n]{0,60})\b(?:suspicious\s+(?:activity|transaction|charge|payment|login|purchase)|unusual\s+activity)\b|\bif\s+it\s+was\s+you\b|\bwas\s+this\s+you\b|\bwe\s+(?:have\s+)?(?:blocked|stopped|declined|locked)\b|(?<!\b(?:if|in\s+case|should|can|could|may)\b[^.!?\n]{0,60})\blocked\b|\bunder\s+review\b/iu,
  // An earn-per-event advert ("Earn $5 every time a friend has paid you"),
  // not a rewards tagline ("Earn 5% back on groceries").
  /\bearn\s+(?:up\s+to\s+)?(?:[$€£₹]\s?\d|\d[\d.,]*\s*(?:%|[A-Z]{3}\b))(?:[^.!?\n]|\.\d){0,40}?\b(?:when|every\s+time|each\s+time|for\s+every)\b|\btap\s+to\s+accept\b/iu,
  // Fraud and verification prompts beside the money sentence.
  // A security code, or a bare "Code 123456"; an auth/approval/merchant/MCC
  // code is a receipt field, not a challenge.
  /\bdid\s+you\s+(?:authori[sz]e|make|attempt|use)\b|\breply\s+(?:y|yes|n|no|1|2)\b|(?<!\b(?:if|in\s+case|should)\b[^.!?\n]{0,40})\brecogni[sz]e\b|\bflagged\b|\bheld\b|\b(?:otp|one[-\s]time|verification|security)\s+code\b|(?<!\b(?:auth|authori[sz]ation|approval|merchant|branch|postal|zip|sort|mcc|promo|category|reference|ref|biller|bsb)\s+)\bcode\s*:?\s*\d{4,}\b/iu,
  // An unnamed payer ("Somebody paid you $500!") or a question about it.
  /\b(?:someone|somebody|anyone|anybody|a\s+friend)\s+(?:has\s+)?(?:paid|sent)\s+you\b|\b(?:if|whether)\s+(?:they|he|she|you|[\p{L}]+)\s+(?:have\s+|has\s+)?(?:paid|sent)\s+you\b/iu,
  /(?:^|[.!?\n:]\s*)(?:has|have|did|does|do|is|was|were)\s+(?:[^.!?\n]|\.\d){0,80}?\d(?:[^.!?\n]|\.\d){0,40}\?/iu,
  /(?:^|[.!?\n:]\s*)(?:if|when|once|unless)\b(?:[^.!?\n]|\.\d){0,80}?\b(?:paid|made|sent|received|charged|spent|debited|credited)\b(?:[^.!?\n]|\.\d){0,40}?(?:[$€£₹]\s?\d|\b[A-Z]{3}\s?\d)/iu,
];

/**
 * Text that quotes money which is not a new movement of the person's own
 * cash, so a best-effort reading must not post it:
 *  - a past purchase "converted to EMI/instalments" (the purchase was already
 *    posted; the plan changes how it is repaid);
 *  - airtime RECEIVED (phone credit, not money; buying airtime still posts);
 *  - a merchant's order notice ("Your FoodApp Order #… was paid", "Your order
 *    #12345 has shipped. You paid $50.00 …"), which repeats the bank's own
 *    debit alert for the same payment;
 *  - a fund crediting UNITS for a contribution (own money moved into an
 *    investment; the bank side already shows it leaving).
 */
const NOT_A_NEW_MOVEMENT: readonly RegExp[] = [
  /\bconverted\s+(?:in)?to\s+(?:an?\s+)?(?:emi|instal(?:l)?ments?|instal(?:l)?ment\s+plan)\b/iu,
  /\breceived\s+(?:an?\s+)?airtime\b/iu,
  /\b(?:money\s+market|unit\s+trust|mutual|investment)\s+fund\b[\s\S]{0,120}?\b\d[\d,.]*\s+units\b/iu,
];

/**
 * A merchant's order notice ("Your FoodApp Order #… was paid", "Your order
 * #12345 has shipped. You paid $50.00 …") repeats the bank's own debit alert
 * for the same payment. A wallet's or bank's own debit that merely carries an
 * order id ("Paid Rs.120.00 to GREEN GROCERS. Order ID: 77120334. Updated
 * Balance: Wallet Rs 880.00") states the payer's own balance, which a merchant
 * cannot know: that is the movement itself and stays postable.
 */
const MERCHANT_ORDER_RECEIPT =
  /\border\s*(?:#|no\.?|number|id)\s*[:.-]?\s*[A-Z0-9-]*\d[\s\S]{0,80}?\b(?:paid|payment)\b|\b(?:paid|payment)\b[\s\S]{0,40}?\border\s*(?:#|no\.?|number|id)\s*[:.-]?\s*[A-Z0-9-]*\d/iu;
const OWN_BALANCE_STATED =
  /\b(?:updated|avl\.?|available|new|closing|current)\s+(?:wallet\s+|account\s+|a\/c\s+)?bal(?:ance)?\b|\bbal(?:ance)?\s*(?:is|:)\s*(?:[A-Z]{3}|Rs\.?|[$£€₹])/iu;

/**
 * "You paid $4,493.74 to your Venture X Card…(9792)": a payment to the
 * person's own card settles earlier purchases, so posting it as an ordinary
 * movement counts them twice. The universal reader does not recognise this
 * wording as a card payment, so it is simply not auto-posted. The card is a
 * named product ("… to your Venture X Card", "… to your credit card"), never
 * "to your friend using your debit card".
 */
const OWN_CARD_PAYMENT = /\b(?:[Yy]ou\s+)?paid\b(?:[^.\n]|\.\d){0,40}?\bto\s+your\s+(?:(?:[A-Z][\p{L}\p{N}&.'’-]*|credit|charge)\s+){0,4}?[Cc]ard\b/u;

/**
 * Never auto-posted by the unverified-format policy or a certified template:
 * a smishing link call-to-action, wording that withdraws the money sentence,
 * or money that is not a new movement. Deliberately NOT part of
 * hasNonCompletedWording, which also gates user-taught (learned) templates in
 * every market: those keep their own, older contract. Such a message is not
 * auto-added; whether it then reaches Review is the refusal inspector's
 * decision (on the iPhone History path most of these are simply not imported).
 */
/** An offer that opens the message. After a payment the same words are its footer and change nothing. */
const OFFER_OPENING: readonly RegExp[] = [
  // "Get AED 100.00 off your next purchase at NOON with your card".
  /^\s*(?:Dear\s+[^\n,!:]{1,30}[,!:]\s*)?(?:get|enjoy|save|take|grab|use|here(?:'|’)?s)\b(?:[^.!?\n]|\.\d){0,60}?\boff\s+(?:on\s+)?(?:your\s+)?(?:next|first)\b/iu,
  // "احصل على خصم 100 ريال على عملية الشراء القادمة": "discount", not "deducted".
  /^\s{0,20}(?:[^\n.!?\p{N}]{0,40}?[،,!:\s]\s{0,8})?احصل\s+عل[ىي]\s+خصم/iu,
  /^\s{0,20}(?:[^\n.!?\p{N}]{0,40}?[،,!:\s]\s{0,8})?خصم[^\n.]{0,48}(?:طلبك|شراءك|شرائك|مشترياتك|(?:عملي[ةه]\s+)?الشراء)\s+(?:ال)?(?:قادم|تالي|[أا]ول)/iu,
];
/** "2 points for every INR 100 spent", "1 AED on every AED 100 you spend": the rate of a reward, when it is the only money printed. */
const REWARD_RATE = /(?<!\p{L})(?:every|each|per)\s+(?:(?:[A-Z]{2,3}|Rs\.?|[$€£₹])\s?)?\d[\d.,]*(?:\s?(?:[A-Z]{3}|[$€£₹]))?\s+(?:(?:that\s+)?you\s+)?(?:spent|spend|spending)\b/giu;
const onlyRewardRate = (source: string): boolean => {
  const rest = source.replace(REWARD_RATE, ' ');
  return rest !== source && !/(?:\bRs\.?|[$€£₹])\s?\d|\d\s?[$€£₹]/u.test(rest) &&
    ![...rest.matchAll(/\b([A-Z]{3})\s?\d|\d\s?([A-Z]{3})\b/gu)].some((money) => currencyMinorUnits(money[1] ?? money[2]) !== null);
};
/** "Branch Teller Services are charged at AED 52.5 per transaction", "الرسوم 5 ريال لكل عملية": what each use costs, and nobody has used it. */
const PRICE_PER_USE = /(?:(?<![A-Z])(?:[A-Z]{3}|Rs\.?|Dhs?\.?)\s?|[$€£₹]\s?)?\d[\d.,]*(?:\s?(?:[A-Z]{3}(?![A-Z])|[$€£₹]|درهم|ريال|ر\.س|د\.إ))?\s+(?:(?:per|for\s+(?:each|every))\s+(?:transaction|transfer|withdrawal|use|visit|cheque|check|page|request)(?!\p{L})|(?:لكل|عن\s+كل)\s+(?:عملي[ةه]|معامل[ةه]|تحويل[ةه]?|حوال[ةه]|سحب|طلب|شيك|كشف|زيار[ةه])(?!\p{L}))/gu;
const onlyPricePerUse = (source: string): boolean => {
  const rest = source.replace(PRICE_PER_USE, ' ');
  return rest !== source && !/(?:\bRs\.?|\bDhs?\.?|[$€£₹])\s?\d|\d\s?(?:[$€£₹]|درهم|ريال|ر\.س|د\.إ)/u.test(rest) &&
    ![...rest.matchAll(/\b([A-Z]{3})\s?\d|\d\s?([A-Z]{3})\b/gu)].some((money) => currencyMinorUnits(money[1] ?? money[2]) !== null);
};
/** Advertising and price lists, whatever money and shop they name: never a payment and never a question for Review. */
export const isOffer = (source: string): boolean => OFFER_OPENING.some((opening) => opening.test(source)) || onlyRewardRate(source) || onlyPricePerUse(source);
const notAutoPostableMoney = (source: string, repaymentReview: boolean): boolean => {
  if (hasClickLinkPrompt(source) || hasMobileMoneyCallback(source) || isUnqualifiedPeerTransferClaim(source) ||
    isUnpostedCardBalanceClaim(source) || isLeadingNumericDiscountOffer(source) ||
    (!repaymentReview && isUnqualifiedCardRepayment(source)) || hasLinkCallToAction(source) || isOffer(source)) return true;
  const wording = neutraliseBenignShapes(source);
  return NOT_A_SETTLED_FACT.some((pattern) => pattern.test(wording)) ||
    NOT_A_NEW_MOVEMENT.some((pattern) => pattern.test(source)) ||
    (MERCHANT_ORDER_RECEIPT.test(source) && !OWN_BALANCE_STATED.test(source));
};
export const isNotAutoPostableMoney = (source: string): boolean => notAutoPostableMoney(source, false);
/** Only the repayment hold itself is exempted; all other wording vetoes remain. */
export const isSafeCardRepaymentReviewSource = (source: string): boolean =>
  (isUnqualifiedCardRepayment(source) || isQualifiedCardRepaymentReceipt(source)) && !notAutoPostableMoney(source, true);

/**
 * A link next to the money. Lures always carry one ("confirm your
 * information in the link"); a genuine alert from a registered bank header
 * sometimes has an app/history link in its footer. So a link blocks
 * auto-add unless the sender is a registered header, short code or app
 * package (see registeredAlphaSender): from a phone number, an e-mail
 * address, a generic
 * "INFO"-style header or an unknown sender, the row goes to Review at most.
 * www./domain arms are lower-case only: an upper-case "WWW.GRAB.COM" or
 * "AMZN.COM/BI" is a card descriptor naming the merchant, not a link to tap.
 */
const LINK_RE =
  /\bhttps?:\/\/|\bwww\.[a-z0-9-]|\b(?:bit\.ly|tinyurl\.com|t\.co|goo\.gl|cutt\.ly|rb\.gy|is\.gd|ow\.ly|shorturl\.at)\/|\b[a-z0-9][a-z0-9-]{0,62}\.[a-z]{2,24}\/[\w-]/u;
const GENERIC_SENDER = /^(?:info|infos|alert|alerts|notice|notify|sms|msg|message|verify|secure|security|service|support|update|bank|banking)$/i;
/**
 * A sender a stranger cannot simply type: an operator-registered alphanumeric
 * header ("AD-HDFCBK", "EmiratesNBD"), a carrier short code of three to six
 * digits, or an installed app's package name (push). Never a full phone
 * number, an e-mail address or a generic word such as "INFO".
 */
const registeredAlphaSender = (sender: string | undefined): boolean => {
  if (typeof sender !== 'string') return false;
  const raw = sender.trim();
  if (/^\d{3,6}$/.test(raw)) return true;
  if (/^[a-z][a-z0-9_]*(?:\.[a-z0-9_]+){2,}$/i.test(raw) && !raw.includes('@')) return true;
  const id = raw.replace(/^[A-Z]{2}-/, '').replace(/-[A-Z]$/, '');
  // A two-letter header ("CA" Crédit Agricole, "SG") is operator-registered
  // like a longer one; no personal phone can send from either.
  if (/^[A-Za-z]{2}$/.test(id)) return true;
  return /^[A-Za-z][A-Za-z0-9 ]{2,15}$/.test(id) && (id.match(/[A-Za-z]/g) ?? []).length >= 3 &&
    !GENERIC_SENDER.test(id);
};
export const hasLinkFromUnregisteredSender = (source: string, sender?: string): boolean =>
  LINK_RE.test(source) && !registeredAlphaSender(sender);
/**
 * A sender nobody is accountable for, when one IS present: a full phone
 * number (seven or more digits), an e-mail address or a generic "INFO"-style
 * word. Narrower than !registeredAlphaSender on purpose: a short or
 * punctuated bank header ("SG", "SANLAM_UT", "T-CASH") is not a person's
 * phone. NO sender at all (an iOS History record, a pasted text, the AI path
 * without one) is NOT unverified: the text alone decides, through the wording
 * guard and the link gate, exactly as before this rule existed.
 *
 * An ordinary telephone number adds nothing at all, whatever the text names
 * (isPrivateNumber, asked in decideBestEffortAutoPost). What is left for this
 * rule are the numbers firms have: toll-free ones in North America and short
 * national ones such as Swedbank Latvia's 29610101. Their credits that do not
 * name the own account or card tail wait in Review.
 */
/** The lines Iran keeps for companies, written without the country's code: 1000…, 2000…, 3000…. In Denmark such a number may be anybody's. */
const IRANIAN_LINE = /^[1-5]000\d{3,10}$/;
const KOREAN_BUSINESS_NUMBER = /^1(?:5(?:22|33|44|66|77|88|99)|6(?:00|33|44|61|66|70|88)|8(?:00|11|33|44|55|66|77|99))-?\d{4}$/;
export const isUnverifiedAlertSender = (sender: string | undefined): boolean => {
  const raw = typeof sender === 'string' ? sender.trim() : '';
  if (!raw) return false;
  // Korea's nationwide business numbers (1588-xxxx, 1599-xxxx …) can only belong to a company; card firms and banks send from them.
  if (KOREAN_BUSINESS_NUMBER.test(raw) || (IRANIAN_LINE.test(raw) && getActiveCountry() === 'IR')) return false;
  if (raw.includes('@') || /^\+?[\d\s().-]{7,}$/.test(raw)) return true;
  return GENERIC_SENDER.test(raw.replace(/^[A-Z]{2}-/, '').replace(/-[A-Z]$/, ''));
};
/**
 * No sender anyone could be accountable for at all: blank (iPhone History,
 * pasted text) or one of Wafra's own transport labels, which carry no issuer
 * identity. Swift's notification adapter normalizes the same labels.
 */
export const isAbsentAlertSender = (sender: string): boolean =>
  !sender.trim() || /^Wafra (?:Automation|Notification)$/.test(sender.trim());
/** Exposed for the Review admission in launch-alert-parser.ts. */
export const isRegisteredAlertSender = (sender: string | undefined): boolean => registeredAlphaSender(sender);

/**
 * The alert names one of the reader's own accounts or cards by its visible
 * tail, and the tail sits next to an own-instrument word: "A/c XX4410",
 * "Card x4410", "card ending 2201", "card ending in 4421", "Acct: ******1736",
 * "account 3231", "account 0312XXXXX4410", "cheq a/c..123456", "a/c *917",
 * Arabic "حساب رقم XXXX1234", "بطاقة …1234". A masked figure anywhere else is
 * NOT the reader's: a payer's phone ("from JOHN DOE 0712***678"), a reference
 * ("Ref *4410") or a USSD code ("Dial *334#"). A fully masked "a/c XXXXXX"
 * names nothing. A masked IBAN after the account word ("Your account
 * BH19BBKUXXXXXXXXXXXX74", BBK) names its tail like any other mask.
 * So does a dash-grouped mask ("your account XXXX-XXXXX6-001", Emirates
 * Islamic's official sample).
 */
const OWN_INSTRUMENT_TAIL =
  /(?:\b(?:a\/c|acc(?:oun)?t|acct|card|ending|wallet(?:\s+(?:no\.?|number))?)\b|(?<!\p{L})(?:حساب|بطاق[ةه])(?:\s+رقم)?|(?<![\p{L}\p{N}])(?:konto|compte|cuenta|conta|conto|rekening|rachun\p{L}*|karte|carte|tarjeta|carta|cart[ãa]o|kaart|kart\p{L}*|κ[άα]ρτ\p{L}*|λογαριασμ\p{L}*|карт\p{L}*|сч[её]т\p{L}*)(?![\p{L}\p{N}]))\.?\s*(?:no\.?|number|#)?\s*:?\s*(?:ending\s+(?:in|with)\s+)?(?:(?:[*xX•·]{2,}[\d*xX•·]*-){1,3}[\d*xX•·]*\d{2,6}|(?:[A-Z]{2}\d{2}[A-Z]{0,4})?\d{0,6}[*xX•·…]+\s?-?\d{2,6}|\.{2,3}\s?\d{2,6}|\d{3,6})(?![\d#])/iu;
// Kotak writes "AC X1234". The abbreviation is upper-case only: as a
// case-insensitive word "ac" is an air conditioner, a "Ref AC 1234" label...
// so it gets its own case-sensitive pattern with the same masked-figure tail.
const OWN_AC_ABBREVIATION_TAIL =
  /(?<![\p{L}\p{N}])AC\b\.?\s?:?\s?(?:(?:[*xX•·]{2,}[\d*xX•·]*-){1,3}[\d*xX•·]*\d{2,6}|\d{0,6}[*xX•·…]+\s?-?\d{2,6})(?![\d#])/gu;
const OWN_INSTRUMENT_TAIL_ALL = new RegExp(OWN_INSTRUMENT_TAIL.source, 'giu');
/**
 * The tail must be the READER's. A payer's account or card is named after a
 * payer word ("You have received AED 5,000.00 from account XXXX9876 of JOHN",
 * "credited from card 1234 holder JOHN", "من: …") and never counts. The
 * reader's is named after an owner word ("to/into/in/on/with your … account
 * XX1234", "الى", "في") or opens a clause ("A/c XX8360 Credited …", "Dear
 * Customer, Acct XX552 is credited").
 */
// In the pack languages too: "de la cuenta ***1234", "von Konto ***1234", "van rekening", "od", "от", "από".
const PAYER_BEFORE = /(?:\b(?:from|sender|by|of)|(?<!\p{L})من|(?<![\p{L}\p{N}])(?:von|vom|de|du|des|da|dal|dalla|del|desde|van|od|z|ze|от|со|с|από|απο)(?![\p{L}\p{N}]))[ \t]*:?[ \t]*(?:(?:the|a|an|la|el|le|les|l['’]|der|die|dem|das|het|il|lo|o|ihrem|ihres|einem|einer)[ \t]*)?$/iu;
const PAYER_CLAUSE_BEFORE = /(?:\bfrom|\bsender|(?<![\p{L}\p{N}])(?:von|vom|van|de|da|od|z|ze|от|από|auftraggeber|absender|ordenante|remitente|nadawca|ordinante|[ée]metteur|opdrachtgever)(?![\p{L}\p{N}]))[ \t:]+[^\n]{1,60}?[.;,(]\s*[(]?\s*$/iu;
const PAYER_NAME_BEFORE = /(?:\bfrom|(?<![\p{L}\p{N}])(?:von|vom|van|de|da|od|z|ze|от|από))[ \t]+[^.;:\n]{1,40},[ \t]*$/iu;
// The pack languages' possessives name the reader's own: "en tu cuenta", "sur votre compte", "auf Ihr Konto", "na sua conta".
const OWNER_BEFORE =
  /(?:\b(?:your|to|in|into|on|with|using)|(?<!\p{L})(?:الى|إلى|الي|في|على)|(?<![\p{L}\p{N}])(?:tu|tua|tuo|votre|ton|ta|ihr\p{L}*|dein\p{L}*|uw|jouw|seu|sua|su|twoj\p{L}*|twoi\p{L}*|ваш\p{L}*|тво\p{L}*|σας|σου)(?![\p{L}\p{N}]))[ \t]*:?[ \t]*(?:[^\s.,;:!?'’]+[ \t]+){0,2}$/iu;
// A product name may sit between "your" and the tail ("credited to your Flexi
// Debit Visa ending 4321"). Three words, none possessive: "your friend's Visa"
// names someone else's card.
const OWNER_YOUR_BEFORE = /\byour[ \t]+(?:[^\s.,;:!?'’]+[ \t]+){0,3}$/iu;
const CLAUSE_START_BEFORE = /(?:^|[\n.,;:!?(])[ \t]*(?:dear[ \t]+(?:customer|client|member)[ \t]*,?[ \t]*)?$/iu;
/**
 * On a CREDIT, the destination preposition or the credit heading itself names
 * the account the money went into, in the pack languages as English "to"
 * does: "sul conto ***3317", "auf Konto ***9031", "op rekening ***4410", "na
 * conta ***9912", "Uznanie rachunku ***7720", "Πίστωση λογαριασμού ***3302".
 * Only for credits: on a debit "na kartu"/"to account" names the payee.
 */
const CREDIT_DESTINATION_BEFORE =
  /(?<![\p{L}\p{N}])(?:sul|sulla|nel|sur|auf|aufs|op|naar|na|no|em|en|στον|στο|на|w|uznanie|π[ίι]στωση|accredito|gutschrift|bijschrijving|ingreso|abono|zachislenie|зачисление)[ \t]*:?[ \t]*$/iu;
/** A field label naming the destination account: "To: **1234", "الى: 1234", "حساب: XX1234". */
const OWN_FIELD_TAIL = /(?:^|\n)[ \t]*(?:to|الى|إلى|الي|حساب)[ \t]*:[ \t]*[*xX•·]*\d{3,4}(?![\d#])/iu;
/**
 * The alert already said whose instrument it is ("Your card has been credited
 * CHF 32.70 Refund ZKB Visa Debit card no. xxxx 5387"): a later tail with no
 * payer word in front of it is that same own card or account.
 */
const YOUR_INSTRUMENT_EARLIER = /\byour[ \t]+(?:[\p{L}]+[ \t]+){0,2}(?:card|account|a\/c|acct)\b/iu;
/** On a DEBIT "from" is the reader's own origin ("paid from cheq a/c..123456"). */
const DEBIT_ORIGIN_BEFORE = /\bfrom[ \t]+(?:[^\s.,;:!?]+[ \t]+){0,2}$/iu;
/** Wording that makes an undirected text a credit, for the payer-word rule. */
const CREDIT_CUE = /\b(?:credited|received|deposited|incoming|inward|refund(?:ed)?)\b|(?<!\p{L})(?:وارد|ايداع|إيداع|استلام)/iu;
const ownInstrumentTailIn = (text: string, direction?: 'credit' | 'debit' | 'unknown'): boolean => {
  if (OWN_FIELD_TAIL.test(text)) return true;
  const credit = direction === 'credit' || ((direction === undefined || direction === 'unknown') && CREDIT_CUE.test(text));
  for (const match of [...text.matchAll(OWN_INSTRUMENT_TAIL_ALL), ...text.matchAll(OWN_AC_ABBREVIATION_TAIL)]) {
    const at = match.index ?? 0;
    const before = text.slice(0, at);
    const near = before.slice(-48);
    if (credit && PAYER_BEFORE.test(near)) continue;
    // "von Max Mustermann, Konto ***1234": a tail right after the payer's name is the payer's.
    if (credit && PAYER_NAME_BEFORE.test(near)) continue;
    // A tail that opens the clause after a payer clause ("von Max Mustermann. Konto ***1234",
    // "Auftraggeber: …; Cuenta ***1234") is the payer's too, unless an owner word names it.
    const payerClause = credit && PAYER_CLAUSE_BEFORE.test(before.slice(-96)) && !OWNER_BEFORE.test(near) && !OWNER_YOUR_BEFORE.test(near);
    if (payerClause) continue;
    if (OWNER_BEFORE.test(near) || OWNER_YOUR_BEFORE.test(near) || CLAUSE_START_BEFORE.test(before) || (!credit && DEBIT_ORIGIN_BEFORE.test(near)) ||
      // Only a masked figure: a bare "100" after "Uznanie rachunku" is the amount's start.
      (credit && CREDIT_DESTINATION_BEFORE.test(near) && /[*xX•·…]|\.{2}/u.test(match[0])) ||
      YOUR_INSTRUMENT_EARLIER.test(before)) return true;
  }
  return false;
};
/**
 * Exposed for tests and the launch path: whether the text names the reader's
 * own card or account by its tail. `direction`, when known, decides whether
 * "from" names a payer (credit) or the reader's own origin (debit); without
 * it, credit wording in the text decides.
 */
export const namesOwnInstrumentTail = (text: string, direction?: 'credit' | 'debit'): boolean =>
  ownInstrumentTailIn(text, direction);
/**
 * A DEBIT's tail is the reader's own: money leaves from the reader's own card
 * or account, so no payer can be named the way "from account XXXX9876 of
 * JOHN" names one on a credit. Any visible tail directly beside an
 * instrument word counts, in the languages the packs read ("card ending with
 * 6737", "Carte terminant par 7316", "Karte endet auf 8624", "tarjeta
 * terminada en 6712", "cartão final 5438", "Kaart eindigend op 9361",
 * "بطاقتك المنتهية 1234", "カード末尾：7146", "尾号4826", "4827 ile biten
 * kartınızla", "karta *4821", "κάρτα *4821", "картой *4821", "आपके खाते
 * XX4821", "card 68XX", "123-******-12345"), as does a tail the grammar itself read off the
 * reader's card. A tail after a payee word ("to account XXXX1234", "إلى")
 * is the payee's and does not.
 */
const TAIL_MASK = String.raw`[*xX•·…#.]`;
// Bounded on every side: a masked figure ("****1182", "4xxx-xxxx-xxxx-1234",
// "0123xxx789", "..4410", "###1234"), a mask after the visible digits
// ("68XX"), a bare three-to-six digit tail, or one with a check digit ("45-X").
const DEBIT_TAIL_FIGURE = String.raw`(?:[\d*xX•·…#.-]{0,24}?${TAIL_MASK}{2}[ \t-]?\d{2,6}|${TAIL_MASK}\d{3,6}|\d{2,4}${TAIL_MASK}{2,}|\d{2,6}-[\dxX]|\d{3,6})(?![\d.,٫/-]?\d|\p{L})`;
const DEBIT_INSTRUMENT_TAIL = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(card|cards|carte|karte|tarjeta|carta|cart[ãa]o|kaart|pas|account|acc|acct|a\/c|compte|konto|cuenta|conto|conta|rekening|rek|akaun|akaunti|kad|kart\p{L}*|rachun\p{L}*|hesab\p{L}*|hesap|κ[άα]ρτ\p{L}*|λογαριασμ\p{L}*|карт\p{L}*|сч[её]т\p{L}*|खात[\p{L}\p{M}]*|कार्ड|wallet|visa|mastercard|bancomat|บัตร[\p{L}\p{M}]*|(?:ال)?بطاق\p{L}*|(?:ال)?حساب\p{L}*|(?:ال)?محفظ\p{L}*)` +
  String.raw`((?:[ \t]{1,3}[\p{L}.ºª°]{1,14}){0,3})[ \t]{0,3}[:#]?(?:[ \t]{0,3}\n)?[ \t]{0,3}(${DEBIT_TAIL_FIGURE})` +
  String.raw`|(?:账户|帳戶|账号|帳號|卡|尾号|尾號|尾数|尾數|末四碼|末尾(?:4桁)?|口座(?:番号)?)[ \t]*[:：]?[ \t]*(?:[xX*]{0,4})\d{3,4}(?!\d)` +
  String.raw`|(?<![\p{L}\p{N}])\d{4}[ \t]+ile[ \t]+biten(?!\p{L})` +
  // A dash-grouped account number masked in the middle ("123-******-12345")
  // is an account in its own right, with or without an instrument word.
  String.raw`|(?<![\p{L}\p{N}-])\d{2,6}-[*xX•]{3,12}-\d{2,6}(?![\p{L}\p{N}-])`,
  'giu',
);
/** Words that put a figure in a price or a date, not on the card: "card payment of 1234 at". */
const NOT_A_TAIL_LINK = /^(?:of|for|at|on|amount|sum|total|value|date|el|le|am|du|del)$/iu;
// The payee word may be followed by the payee's name ("to JOHN SMITH account
// ending 1234", "to beneficiary JOHN SMITH acc 1234"), but never by the
// reader's own wording ("paid to AMAZON using your card ending 1234").
const PAYEE_BEFORE = /(?:\b(?:to|into|beneficiary|payee|recipient)|(?<!\p{L})(?:إلى|الى|الي|لـ))[ \t]*:?(?:[ \t]{1,3}[^\s.,;:!?]{1,24}){0,5}[ \t]{0,3}$/iu;
const READER_WORD = /(?<!\p{L})(?:your|using|with|from|by|via|on|you|votre|ihre|tu|su|sua|seu)(?!\p{L})/iu;
const payeeOwns = (before: string): boolean => {
  const match = PAYEE_BEFORE.exec(before);
  return !!match && !READER_WORD.test(match[0]);
};
// Local currency words too ("kartı 1500 TL", "картой 1500 руб"): the figure is a price.
const PRICE_AFTER = /^[ \t]*(?:[A-Z]{3}(?![A-Za-z])|[$€£¥₹₺₽₸]|(?:TL|zł|руб|грн|тг|रु)(?![\p{L}]))/u;
/** Every instrument tail a debit's text shows, with whether a payee word owns it. */
const debitTails = (text: string): { payee: boolean }[] => {
  const tails: { payee: boolean }[] = [];
  for (const match of [...text.matchAll(DEBIT_INSTRUMENT_TAIL), ...text.matchAll(OWN_AC_ABBREVIATION_TAIL)]) {
    const at = match.index ?? 0;
    const links = (match[2] ?? '').trim().split(/[ \t]+/u).filter(Boolean);
    // "Card XXX 250 AED": a figure the currency follows is the price, not a
    // tail; so is one after a currency code or a price/date word.
    if (links.some((word) => NOT_A_TAIL_LINK.test(word) || (/^[A-Z]{3}$/u.test(word) && currencyMinorUnits(word) !== null)) ||
      PRICE_AFTER.test(text.slice(at + match[0].length))) continue;
    tails.push({ payee: payeeOwns(text.slice(Math.max(0, at - 96), at)) });
  }
  return tails;
};
/**
 * `readLast4` is a tail a reader took off the text (the grammar's card, the
 * universal instrument). It counts only where the text shows it and no payee
 * word owns it: "You sent £500.00 to account XXXX1234" names the payee's.
 */
export const namesOwnDebitInstrument = (text: string, readLast4?: string | null): boolean => {
  const digits = typeof readLast4 === 'string' ? readLast4.match(/\d{2,}/)?.[0] : undefined;
  if (digits) {
    for (let at = text.indexOf(digits); at >= 0; at = text.indexOf(digits, at + 1)) {
      if (!payeeOwns(text.slice(Math.max(0, at - 96), at).replace(/[^\s]*$/u, ''))) return true;
    }
  }
  return debitTails(text).some((tail) => !tail.payee);
};
/**
 * Whether the text names the reader's own card or account for a movement in
 * this direction: on a credit by the own-tail rule (never a payer's), on a
 * debit by any tail beside an instrument word (namesOwnDebitInstrument).
 * Shared by every posting policy that holds a claim nobody stands behind:
 * this one, the launch-market grammar and the Gulf-neighbour policy.
 */
export const namesReaderInstrument = (text: string, direction: 'credit' | 'debit', readLast4?: string | null): boolean =>
  direction === 'credit' ? ownInstrumentTailIn(text, 'credit') : namesOwnDebitInstrument(text, readLast4);
/**
 * The callback hook of a fake purchase alert: it exists to make the reader
 * phone or visit someone ("Not you? Ring us", "If this wasn’t you please
 * call the fraud team", "If any dispute, call our helpline"). On a genuine
 * alert it sits next to a card or account tail.
 */
const CALLBACK_HOOK =
  /\b(?:not\s+(?:you|u|correct)|not\s+(?:done|made|authori[sz]ed)\s+by\s+you|(?:wasn|weren)['’]?t\s+you|if\s+(?:you\s+)?(?:did|do)\s+not|dispute|helpline|need\s+help|fraud\s+(?:team|department|line)|to\s+(?:cancel|stop|refuse)\s+(?:(?:this|the|your|it)\s+)?(?:(?:order|payment|transaction|purchase|subscription|charge|transfer)\s*)?,?\s*(?:please\s+)?(?:call|ring|contact|phone|dial)|(?:call|ring|dial)\s[^.!?\n]{0,24}\sto\s+(?:cancel|stop|refuse))\b/iu;
export const asksToCallBack = (source: string): boolean => CALLBACK_HOOK.test(source);
/** "Not you? Call 1-888-000-0000", "Se não foi você ligue …": in whatever language, with the number it wants rung. */
const wantsToBeRung = (source: string): boolean => (CALLBACK_HOOK.test(source) || NOT_YOU.test(source)) && givesNumberToRing(source);
/**
 * A transaction reference only the issuer's system writes: a reference label
 * followed by an identifier that carries a digit ("Ref 7XK2P9QJ", "TrxID
 * ABC1D2EF3G", "UPI:625412345678", "invoice # 123456"). The label alone ("Your
 * receipt will follow", "quote reference when you call") is not one.
 */
const ISSUER_REFERENCE_LABEL =
  /\b(?:ref(?:erence)?|txn|trx|tid|trxid|txnid|utr|rrn|upi|receipt|invoice|transaction|payment\s+id|clave(?:\s+de\s+rastreo)?|referencia|r[ée]f[ée]rence|referenz|riferimento|referans)\b|(?<!\p{L})(?:رقم\s+)?(?:المرجع|مرجع|العملية)(?!\p{L})/giu;
const ISSUER_REFERENCE_ID = /^\.?[ \t]{0,3}(?:(?:no|No|NO|number|id|ID|Id)\.?[ \t]{0,3})?[:#]?[ \t]{0,3}(?=[A-Z0-9-]{0,40}\d)[A-Z0-9][A-Z0-9-]{3,40}(?![A-Za-z0-9])/u;
const hasIssuerReference = (source: string): boolean =>
  [...source.matchAll(ISSUER_REFERENCE_LABEL)].some((match) =>
    ISSUER_REFERENCE_ID.test(source.slice((match.index ?? 0) + match[0].length)));
/**
 * AN UNACCOUNTED DEBIT: money said to have LEFT the reader with nothing that
 * ties it to the reader or to the issuer. From no sender (iPhone History,
 * pasted text) or a phone number, e-mail or generic header, a debit that
 * names none of the reader's own cards or accounts by its tail must give at
 * least one fact a bank or wallet records with a real movement (a present
 * phone, e-mail or generic sender gets no such allowance): the merchant
 * or payee (or the payee's own masked account), the transaction date, the resulting balance, limit or other
 * figure left, or an issuer reference. "A withdrawal of £1566.04 has been made from your
 * account." (a published UK smishing text) gives none of them, and a
 * callback hook ("If this wasn’t you please call …") with no tail is the
 * fake-purchase vishing shape whatever else it states. Either waits in
 * Review. This mirrors the credit rule, which needs the tail outright: a
 * fake "money arrived" text is worth more to a scammer than a fake debit.
 * Shared by every posting policy (this one, the launch-market grammar and
 * the Gulf-neighbour policy) so no route accepts what another holds.
 */
export const isUnaccountedDebit = (
  source: string,
  sender: string | undefined,
  readLast4: string | null | undefined,
  corroborated: () => boolean,
  /** Read by the UAE and Saudi grammar: "إذا لم تقم بهذه العملية اتصل بنا" stands under those banks' own purchases. */
  regional = false,
): boolean => {
  if (namesOwnDebitInstrument(source, readLast4)) return false;
  // A phone number, e-mail or generic header is a sender someone chose to
  // hide behind; its debit needs the tail outright, like a credit.
  if (isUnverifiedAlertSender(sender) || CALLBACK_HOOK.test(source) || (!regional && NOT_YOU.test(source))) return true;
  // A payee named with its own masked account ("sent to WANJIRU MAINA A/C
  // ****5520") is a recorded counterparty, like a merchant.
  return !(debitTails(source).some((tail) => tail.payee) || corroborated());
};
/** The universal reading's corroborating facts (isUnaccountedDebit). */
// A payee read only after a short pack-language preposition ("à Camille",
// "door ZIGGO", "do JAN KOWALSKI") is Review evidence: it does not stand in
// for a sender the way a merchant does.
const PAYEE_WORD_BEFORE = /(?:^|[^\p{L}\p{N}])(?:à|par|door|do)\s+$/u;
const corroboratingMerchant = (source: string, event: UniversalBankEvent): boolean =>
  event.merchant.evidence !== 'missing' &&
  !event.merchant.spans.some((span) => PAYEE_WORD_BEFORE.test(source.slice(Math.max(0, span.start - 8), span.start)));
export const eventCorroboratesDebit = (source: string, event: UniversalBankEvent): boolean =>
  corroboratingMerchant(source, event) || event.transactionDate.evidence === 'explicit' ||
  event.balance.evidence === 'explicit' || event.creditLimit.evidence === 'explicit' ||
  // A second figure beside the principal ("Available to withdraw today AED
  // 4,500.00", "المتاحة للشراء: 9950 SAR"): a posting that still resolved one
  // principal has set it aside as what is left, which only the issuer knows.
  event.observations.length > 1 || hasIssuerReference(source);
/**
 * A grammar's own reading corroborates the same way: a merchant it named (not
 * a title it minted for itself, "ATM withdrawal", "Account debit", "Card
 * purchase"), a stated date, a balance or a reference.
 */
export const recordCorroboratesDebit = (parsed: Pick<ParsedSms, 'merchant' | 'date' | 'reference' | 'snapshotFils'>): boolean =>
  !!parsed.date || parsed.snapshotFils !== null || !!parsed.reference ||
  (!!parsed.merchant.trim() && !STRUCTURAL_TITLES.has(parsed.merchant.trim()) && parsed.merchant.trim() !== 'Card purchase' &&
    !/^Card •/u.test(parsed.merchant.trim()));

/**
 * A MONEY CLAIM FROM A SENDER NOBODY IS ACCOUNTABLE FOR. Banks and wallets
 * alert from an operator-registered header, short code or app package. A
 * message from a personal phone number, an e-mail address or a generic "INFO"
 * header that says money ARRIVED but names none of the reader's own accounts
 * or cards is exactly the shape of the fake "Confirmed. You have received Ksh
 * 17,500" and "your tax refund of $258.44" texts. The same from a debit side,
 * with only a callback hook to show for it, is the fake-purchase vishing
 * text. Neither is refused: it waits in Review.
 *
 * A BLANK sender (an iOS 26 Messages History record — Find Messages exposes
 * no sender — or pasted text) is treated the same way for these two shapes.
 * A senderless record is the iPhone's main history path, and a fake "You
 * have received Ksh 17,500 …" with no lure word and no link would otherwise
 * be booked as income; such a credit waits in Review with its amount filled
 * (the Review admission in launch-alert-parser.ts lets it through), unless it
 * names the reader's own account or card tail or matched an exact certified
 * bank template (latam-alert-templates). A caller that does not know the
 * sender at all (`undefined`: the push semantic path, which has its own
 * package-trust gate) is unaffected.
 */
const unverifiedMoneyClaim = (
  source: string,
  event: UniversalBankEvent,
  sender: string | undefined,
  exactTemplate: boolean,
  ownInstrument: boolean,
  worldwide = false,
  accounted = false,
  told = source,
  unlisted = false,
  said = told,
): boolean => {
  const blank = typeof sender === 'string' && isAbsentAlertSender(sender);
  const tail = event.instrument.evidence === 'explicit' ? event.instrument.value?.last4 : null;
  // Whoever wants a number rung has to name the reader's own card or account, however bank-like the rest sounds.
  const hook = wantsToBeRung(told);
  if (!isUnverifiedAlertSender(sender) && !(blank && !exactTemplate)) {
    return unlisted && !exactTemplate && hook && !ownInstrument && event.balance.evidence !== 'explicit' &&
      !namesReaderInstrument(source, event.direction === 'credit' ? 'credit' : 'debit', tail);
  }
  if (event.direction === 'debit') {
    // "… for a laptop. Need help? Call 0800 …": the line with the number is put aside before an old message is read, and counts here.
    if ((hook || (blank && wantsToBeRung(said))) && !ownInstrument && !namesOwnDebitInstrument(source, tail)) return true;
    if (blank && accounted && !CALLBACK_HOOK.test(source)) return false;
    return isUnaccountedDebit(source, sender, tail, () => eventCorroboratesDebit(source, event));
  }
  // "Bank" or "INFO" over what is left on the account: a word for a sender, and the reader's own balance. A telephone number still has to name the account.
  if (event.direction === 'credit' && !blank && event.balance.evidence === 'explicit' && /^[\p{L}\s-]+$/u.test((sender ?? '').trim())) return false;
  // An old iPhone message never says who sent it. What is left on the account, the bank's name in front or the number the money was
  // booked under stand in for the sender, and an incoming transfer is asked about on its own row. A number to call does not.
  if (blank && event.direction === 'credit' && (event.balance.evidence === 'explicit' || accounted) && !CALLBACK_HOOK.test(source) && !hook) return false;
  // The worldwide reader has asked for more than four digits already where nobody is named as the sender (worldNamesOwnTail).
  return event.direction === 'credit' && !ownInstrument && ((worldwide && blank) || !namesReaderInstrument(source, 'credit'));
};

/**
 * A completed movement stated in the past ("spent", "debited", "credited",
 * "paid", "posted", "You made a $45.00 purchase", "Purchase of KWD 12.345",
 * "was used for", "is available in account ending"). A bare "purchase" or
 * "payment" noun is not one: "Make your first purchase using code ..." is an
 * advert.
 */
const COMPLETED_MOVEMENT =
  /\b(?:spent|debited|credited|paid|posted|withdrawn|transferred|received|charged|deposited|purchased|refunded)\b|\bmade\s+an?\s+\S+\s+(?:purchase|transaction|payment)\b|\b(?:purchase|payment|transaction)\s+of\s+(?:[A-Z]{3}|Rs\.?|[$£€₹])\s?\d|\bsent\s+(?:[A-Z]{3}|Rs\.?|[$£€₹])\s?\d|\bused\s+(?:for|at)\b|\bavailable\s+in\s+(?:your\s+)?(?:account|a\/c|acct|card)\b/iu;

/**
 * Trailing promotional footers banks append to completed alerts: "Apply now
 * for a personal loan", "Earn up to 7.5% on FD", "Get paid up to 2 days
 * early", "Track your order in the app", "To deposit cash anytime use our
 * CDM", "Reward points will be added". The sentence is set aside (never the
 * rest of the text) only when the alert states a completed movement AND names
 * the own card/account tail or comes from a registered header (with no link
 * in the message); a lure that
 * merely sounds like one keeps every veto.
 */
const PROMO_FOOTER_SENTENCE =
  /(?:^|(?<=[.!;\n]))(?:[^.!;\n]|\.(?=\d))*?\b(?:apply\s+(?:now|here|today)|earn\s+(?:over|up\s*to|upto|extra)|get\s+paid|track\s+your\s+(?:order|parcel|package|shipment|spending)|to\s+deposit\b(?:[^.!;\n]|\.(?=\d))*?\buse|reward\s+points?\s+will\s+be\s+added)\b(?:[^.!;\n]|\.(?=\d))*[.!]?/giu;

/**
 * A card or wallet descriptor is a NAME, not wording: "purchase at HURRY
 * CURRY OF TOKYO", "at PAY NOW PARKING", "with HURRY BURGER". The upper-case
 * run after a merchant preposition is masked before the advert and shop
 * arms below are tested. Case-sensitive on purpose: "Hurry! Use code" is
 * prose, not a descriptor.
 */
const MERCHANT_DESCRIPTOR =
  /((?:\b(?:at|to|from|with|on|in|by|via|for)|@|لدى:?)\s+(?:the\s+)?)(?!(?:APPLY|REGISTER|CLAIM|CLICK|TAP|REPLY|EARN|GET)\b)[A-Z][A-Z0-9&'’.-]*(?:\s+[A-Z0-9&][A-Z0-9&'’.-]*)*/gu;
const maskMerchantDescriptors = (source: string): string => source.replace(MERCHANT_DESCRIPTOR, '$1MERCHANT');

/**
 * Advert and shop wording, tested on the merchant-masked text: "apply now",
 * "register now", "Hurry!", "using code WELCOME300", "get paid $500", "earn
 * over Ksh7,700", "pay now", a shop's "will be delivered", "track your
 * order", "order confirmed".
 */
const PROMO_AND_SHOP_WORDING: readonly RegExp[] = [
  /\bapply\s+(?:now|here|today)\b|\bto\s+apply\b|\bregister\s+now\b|\bhurry\b|\b(?:using|apply|enter)\s+(?:the\s+)?(?:promo\s+|coupon\s+)?code\b|\bget\s+paid\b|\bearn\s+(?:over|up\s*to|upto|extra)\b|\bpay\s+now\b/iu,
  /\bwill\s+be\s+(?:added|delivered|shipped|dispatched)\b|\btrack\s+your\s+(?:order|parcel|package|shipment)\b|\border\s+(?:update|confirmed)\b/iu,
];

/**
 * Vetoes that a genuine completed alert naming the reader's own card or
 * account answers for itself: a refund that "is available" (a lure when it
 * names nothing; "is available in account ending 4410" when posted), a shop
 * order number beside a callback hook, a dispute desk.
 */
const REFUND_AVAILABLE = /\brefund\b[^\n]{0,30}?\b(?:is|are)\s+(?:now\s+)?(?:available|ready)\b/iu;

/**
 * The refund scam in the pack languages: money "sent by mistake" ("por error",
 * "irrtümlich", "per errore", "omyłkowy", "κατά λάθος") and a request to send
 * it back, or a fee to "confirm receipt". English "credited to you in error,
 * send it back" has its own arm (a mail footer "received this message in
 * error" is not one). A bank never writes this; no sender, template or tail
 * makes it postable.
 */
const MISTAKEN_CREDIT_LURE = {
  test: (source: string): boolean => CONFIRM_RECEIPT_FEE.test(source) || PLEASE_GIVE_IT_BACK.test(source) ||
    (SENT_BY_MISTAKE.test(source) && SEND_IT_BACK.test(source)),
};
/** "Tafadhali rudisha", "por favor devuélveme", "tolong kembalikan": copied beneath a receipt that was never real, as a favour to somebody. */
const PLEASE_GIVE_IT_BACK = /(?<![\p{L}\p{N}])(?:(?:please|pls|plz|kindly)\s+(?:return\s+(?:it|the\s+money|my\s+money)|give\s+(?:it|me)\s+back|refund\s+me|reverse\s+it)|(?:tafadhali|naomba|nakuomba)\s+(?:\p{L}+\s+)?(?:u|uni|ni)?rudish\p{L}*|(?:ni|uni)rudishi\p{L}*|(?:por\s+favor\s+)?(?:devu[ée]lv[ae]me|regr[ée]s[ae]me(?:lo)?|me\s+(?:devuelves?|regresas?)|devolv[ae]-me|me\s+devolv[ae])|(?:merci\s+de|veuillez|peux-tu|pouvez-vous)\s+(?:me\s+)?(?:le\s+)?(?:renvoyer|rendre)|(?:tolong|mohon)\s+(?:di)?(?:kembalikan|transfer\s+(?:balik|kembali))|(?:paki|pa)-?\s?(?:balik|sauli)|(?:l[üu]tfen\s+)?geri\s+(?:g[öo]nder(?:ir\s+misin)?|yolla)(?!\p{L}))(?![\p{L}\p{N}])/iu;
const SENT_BY_MISTAKE =
  /(?<![\p{L}\p{N}])(?:por\s+error|por\s+equivocaci[óo]n|irrt[üu]mlich\p{L}*|versehentlich|per\s+errore|par\s+erreur|por\s+engano|per\s+ongeluk|omy[łl]k\p{L}*|κατ[άα]\s+λ[άα]θος|по\s+ошибке)(?![\p{L}\p{N}])/iu;
const SEND_IT_BACK =
  /(?<![\p{L}\p{N}])(?:devu[ée]lv\p{L}*|devolv\p{L}*|devolva|restitu\p{L}*|zur[üu]ck\p{L}*|odes[łl]a\p{L}*|zwr[óo][ćc]\p{L}*|επιστρ[έε]ψ\p{L}*|верн\p{L}*|renvoy\p{L}*|terug\p{L}*)(?![\p{L}\p{N}])/iu;
const CONFIRM_RECEIPT_FEE = /\bconfirm\s+(?:the\s+)?receipt\b[^.\n]{0,60}?\b(?:fee|send(?:ing)?|pay(?:ing)?)\b/iu;
/**
 * A code challenge beside a movement in any language: "Ihre mobileTAN lautet
 * 482913", "Tu clave de confirmación es 482913", "Código de autenticação
 * 482913", "Je verificatiecode is 482913", "Hasło: 48291367". The figure is
 * what makes it a challenge, not the word alone.
 */
const ALERT_CODE_CHALLENGE =
  /(?<![\p{L}\p{N}])(?:(?:mobile|sms|push|photo|chip)tan|(?:ihre|deine|your)\s+tan|tan(?=\s*(?::|lautet))|(?:your|the)\s+(?:(?:verification|security|confirmation|one[-\s]?time|otp)\s+)?code(?=\s+is\b)|clave(?:\s+(?:de\s+)?(?:confirmaci[óo]n|seguridad|verificaci[óo]n|acceso|din[áa]mica|sms|otp))?|c[óo]digo\s+(?:de\s+)?(?:confirma[cç][ãa]o|confirmaci[óo]n|seguridad|seguran[çc]a|verificaci[óo]n|verifica[çc][ãa]o|autentica[çc][ãa]o|autenticaci[óo]n|acceso|acesso|sms|otp)|verificatiecode|bevestigingscode|has[łl]o(?:\s+(?:sms|jednorazowe))?|kod\s+(?:weryfikacyjny|potwierdzaj\p{L}*|sms|jednorazowy)|codice\s+(?:di\s+)?(?:conferma|sicurezza|verifica|otp)|κωδικ[όο]ς?\s+(?:επιβεβαίωσης|ασφαλείας|μιας\s+χρήσης)|код\s+(?:подтвержд\p{L}*|из\s+смс|для\s+(?:входа|оплаты|подтвержд\p{L}*)))\s*(?::|lautet|ist|es|is|é|est|è|wynosi|είναι|-)?\s*(?:is\s+)?\d{4,8}(?!\d|[.,]\d)/iu;

/**
 * An instalment offer on a purchase ("Spread the cost: convert to 6 monthly
 * instalments", "Pásala a plazos", "Divida em 6 prestações", "Betaal in 3
 * termijnen", "Rozłóż na raty", "en 4 fois", "δόσεις", "рассрочка"): the
 * amount may still be split or re-booked, so it waits in Review.
 */
const INSTALMENT_WORDING =
  /\bspread\s+the\s+cost\b|\b(?:pay|split|spread|convert|turn|break)\b[^.\n]{0,40}?\binstal(?:l)?ments?\b|\binstal(?:l)?ment\s+plan\b|(?<![\p{L}\p{N}])(?:a\s+plazos|en\s+\d+\s+(?:plazos|cuotas|meses)|meses\s+sin\s+intereses|presta[çc](?:ões|ão|oes)|parcel(?:as|ado|e)\s+(?:sem|em)|termijnen|na\s+raty|rozł[óo]ż|en\s+\d+\s+fois|δόσεις|δόσεων|рассрочк\p{L}*|in\s+\d+\s+rate|a\s+rate\s+(?:mensili|senza))(?![\p{L}\p{N}])/iu;
/**
 * A limit notice with a figure: the limit reached, exceeded, changed or still
 * available ("plafond 500,00 EUR atteint", "límite de 3.000,00 EUR
 * actualizado", "daily limit of $5,000 reached", "تم تجاوز الحد اليومي").
 */
const LIMIT_WORDING =
  /\b(?:daily|monthly|spending|withdrawal|purchase|card|credit)\s+limit\b[^.\n]{0,40}?\b(?:reached|exceeded|changed|updated|increased|decreased)\b|\blimit\s+(?:of\s+)?\S{0,4}\s?\d[\d.,]*\s+(?:reached|exceeded)\b|(?<![\p{L}\p{N}])(?:plafond\p{L}*|l[íi]mite\s+(?:de\s+)?\S{0,4}\s?\d[\d.,]*\s*\S{0,4}\s+(?:actualizad|alcanzad|superad|modificad)\p{L}*|limiet\p{L}*|limit\s+(?:erreicht|überschritten|geändert)|(?:تعديل|تغيير|رفع|تخفيض|تجاوز|زيادة)\s+(?:ال)?حد)(?![\p{L}\p{N}])/iu;

/**
 * The main event of a message is its first sentence that carries a money figure.
 * An instalment offer or a limit change there IS the message ("Spread the
 * cost of your €1,450.00 purchase over 12 months", "تم تعديل الحد اليومي …
 * إلى 20,000.00 ريال", "plafond 500,00 EUR atteint"); after a completed
 * purchase it is a footer ("… Split it into monthly instalments with Plan
 * It", "… الحد المتاح 487.500 د.ك", "Your daily spending limit has been
 * updated") and the purchase still posts, as the launch grammar does.
 */
// A money figure: a currency code, symbol or local unit beside the digits. A
// card tail ("بطاقة *5521") or a reference ("Ref 4821.") is not one.
const MONEY_FIGURE = /(?:(?<![A-Za-z])[A-Z]{3}(?![A-Za-z])|[$€£₹₽₸₺¥]|(?<![\p{L}])(?:Rs|SR|KD|BD|RO|QR|R|zł|TL|руб)\.?)\s?\d[\d.,]*|\d[\d.,]*\s?(?:(?<![A-Za-z])[A-Z]{3}(?![A-Za-z])|[$€£₹₽₸₺¥]|zł|TL|руб|ريال|درهم|دينار|جنيه|د\.[كبإا]|ر\.[قعس]|ج\.م)/u;
const mainEventSentence = (source: string): string =>
  source.split(/(?<=[.!?؟。])\s+|\n+/u).find((sentence) => MONEY_FIGURE.test(sentence)) ?? source;
const INSTALMENT_OFFER = { test: (source: string): boolean => INSTALMENT_WORDING.test(mainEventSentence(source)) };
const LIMIT_NOTICE = { test: (source: string): boolean => LIMIT_WORDING.test(mainEventSentence(source)) };
/** A limit change is never a posting, on the launch grammar too (launch-alert-parser.ts parse). */
export const isLimitChangeNotice = (source: string): boolean => LIMIT_NOTICE.test(source);
/** "Jordan L. paid you $35.00 for pizza. Accept it in the app.": nothing arrives until it is accepted. */
const ACCEPT_TO_RECEIVE = /\b(?:accept|claim)\s+(?:it|this|the\s+(?:payment|money|transfer))\b|\btap\s+to\s+accept\b/iu;

/**
 * The vetoes no format, however it was learned, may outrank: refund scams,
 * verification codes, instalment offers, limit notices and payments still to
 * be accepted. privateAlertFormatPosting (taught and induced formats) calls it.
 */
export const isGloballyVetoedMoneyWording = (source: string): boolean =>
  MISTAKEN_CREDIT_LURE.test(source) || ALERT_CODE_CHALLENGE.test(source) || INSTALMENT_OFFER.test(source) ||
  LIMIT_NOTICE.test(source) || ACCEPT_TO_RECEIVE.test(source);

const hardNonCompletedWording = (source: string, market?: string | null): boolean =>
  isUnpostedCardBalanceClaim(source) || nonPostingReason(source) !== null || NON_COMPLETED_WORDING.some((pattern) => pattern.test(source)) ||
  (!!market && LATAM_MARKETS.has(market) && LATAM_NON_COMPLETED_WORDING.some((pattern) => pattern.test(source))) ||
  TEMPORARY_HOLD.test(source) || (AUTHORISATION.test(source) && !COMPLETED.test(source)) || hasPackUnsettledWording(source) || MISTAKEN_CREDIT_LURE.test(source) || ALERT_CODE_CHALLENGE.test(source) || INSTALMENT_OFFER.test(source) || LIMIT_NOTICE.test(source) ||
  ACCEPT_TO_RECEIVE.test(source);

const softNonCompletedWording = (source: string, ownCompleted: boolean): boolean => {
  const masked = maskMerchantDescriptors(source);
  if (PROMO_AND_SHOP_WORDING.some((pattern) => pattern.test(masked))) return true;
  if (ownCompleted) return false;
  return REFUND_AVAILABLE.test(source) || (ORDER_REFERENCE.test(source) && ORDER_CALLBACK_HOOK.test(source)) ||
    DISPUTE_DESK.test(source);
};

/**
 * Words that LOOK like non-posting wording but, in these exact shapes, belong
 * to a completed alert. Each is set aside before the guards read the text; the
 * rest of the message is still tested in full, so a real promo, hold or
 * request in the same alert still refuses it. Every shape is narrow:
 *  - a card PRODUCT name ("your BMO CashBack Mastercard ending 8765") is not
 *    a cashback promotion (the card tail proves it is the reader's card);
 *  - an executed debit "has been debited ... as per your e-mandate (SI)" is
 *    the standing instruction having run, not a mandate being set up;
 *  - a reversal explicitly CREDITED back to the reader ("credited with Rs X
 *    towards reversal of UPI:...", "has been reversed and Ksh X is credited
 *    to your M-PESA account") is money that arrived; a reversal that is only
 *    initiated, pending, requested or debited never matches;
 *  - a bank's callback footer "Don't recognise it? Call 0800..." and its
 *    Spanish/Portuguese forms ("Si no reconoce la operación llame al ...",
 *    "Não reconhece? Ligue ..."). Unlike the English "did you authorise this?"
 *    prompt these only point to a phone line; a link or a reply-yes/no
 *    request still refuses through its own arm.
 */
const CARD_PRODUCT_NAME =
  /\bCash\s?[Bb]ack\s+(?:(?:World|Elite|Rewards)\s+)*(?:Mastercard|MasterCard|Visa|Card|Credit\s+Card)(?=\s+(?:ending|number|no\b|[x*•.]{2,}\s?\d|\(?\d{4}\b))/gu;
const EXECUTED_MANDATE_DEBIT =
  /(\b(?:has\s+been|was)\s+(?:debited|charged|deducted)\b(?:[^.\n]|\.(?=\S)){0,120}?\bas\s+per\s+(?:your\s+)?)(?:e-?)?mandate(?:\s*\(\w{1,6}\))?/giu;
const CREDITED_TOWARDS_REVERSAL =
  /(\b(?:is|has\s+been|was)\s+(?:successfully\s+)?credited\s+with\b(?:[^.\n]|\.(?=\S)){0,80}?\btowards\s+)reversal\b/giu;
const REVERSED_THEN_CREDITED_TO_YOU =
  /\brevers(?:al|ed|e)\b(?:[^.\n]|\.(?=\S)){0,200}?\b(?:is|has\s+been|was)\s+(?:successfully\s+)?credited\s+to\s+your\b/giu;
const RECOGNISE_CALLBACK_FOOTER =
  /(?<!\p{L})(?:(?:don['’]t|do\s+not|didn['’]t)\s+recogni[sz]e\b[^.!?\n]{0,30}\?\s*(?=(?:call|contact|ring|phone)\b)|si\s+no\s+(?:lo\s+|la\s+)?reconoc(?:e|es)\b[^.!?\n]{0,60}?(?=\bllam(?:a|e|ar)\b)|n[ãa]o\s+reconhece\b[^.!?\n]{0,40}?\??\s*(?=(?:ligue|ligar)\b))/giu;
// #190 wave 3 (ported, CEO 56bc3c4e): a completed alert may END with a bare fraud question ("… on 01/11/2026. Was this
// you?") or a reply-to-block footer ("… Not you? Reply NO to block your card."). Only at the very end of the message, with
// nothing after it: a leading "Was this you? Purchase …", "Was this you? Reply Y", "Reply YES to confirm" or any link keeps
// refusing through its own arm.
const CLOSING_FRAUD_FOOTER =
  /(?:^|(?<=[\s.!?]))(?:was\s+this\s+(?:you|yours)\s*[?？]|not\s+(?:you|u)\s*[?？]\s*(?:reply|text|sms|send)\s+["']?(?:no|n|block|stop|fraud)["']?(?:\s+to\s+(?:\d{3,8}|(?:block|freeze|lock|stop|report)\s+(?:it|(?:your\s+)?(?:(?:debit|credit)\s+)?(?:card|account))))?\s*[.!]?)\s*$/iu;
// This exact discount instruction names a promo code, not an OTP challenge.
const NUMERIC_DISCOUNT_CODE = /\b((?:use|enter)\s+)code(\s+\d{4,8}\s+to\s+get\s+\d{1,3}\s?%\s+off\b)/giu;
// Only closed advice clauses with no quoted digits are benign. A numbered
// challenge or a following enter/use/confirm instruction remains untouched.
const CODE_WARNING_NOUN = String.raw`(?:(?:(?:verification|security|authentication|one[-\s]?time)\s+)?codes?|otp(?:\s+code)?|pin|one[-\s]?time\s+password)`;
const CODE_SAFETY_WARNING = new RegExp(
  String.raw`(^|[.!?;,\r\n:])\s*(?:please\s+)?(?:(?:do\s+not|don['’]t|never)\s+(?:share|disclose|reveal)\s+(?:(?:your|the|this)\s+)?${CODE_WARNING_NOUN}(?:\s+with\s+(?:anyone|anybody|others))?(?:,?\s+including\s+(?:bank\s+staff|bank\s+employees))?|keep\s+(?:(?:your|the|this)\s+)?${CODE_WARNING_NOUN}\s+confidential)(?=\s*(?:[.!?;\r\n]|$))`,
  'giu',
);
const neutraliseBenignShapes = (source: string): string =>
  source
    .replace(CODE_SAFETY_WARNING, '$1 ')
    .replace(NUMERIC_DISCOUNT_CODE, '$1promo code$2')
    .replace(CARD_PRODUCT_NAME, 'card')
    .replace(EXECUTED_MANDATE_DEBIT, '$1instruction')
    .replace(CREDITED_TOWARDS_REVERSAL, '$1refund')
    .replace(REVERSED_THEN_CREDITED_TO_YOU, (span) => span.replace(/\brevers(?:al|ed|e)\b/giu, 'refunded'))
    .replace(RECOGNISE_CALLBACK_FOOTER, ' ')
    .replace(CLOSING_FRAUD_FOOTER, ' ');

/** The text the wording guard reads: promo footers set aside when the alert answers for itself. */
const wordingGuardText = (told: string, sender: string | undefined): { text: string; ownCompleted: boolean } => {
  const source = withoutGeneralNotes(told);
  // The movement must be stated OUTSIDE the footer: "Get paid $400 a week"
  // is the whole advert, not a completed payment beside one.
  const withoutFooters = source.replace(PROMO_FOOTER_SENTENCE, ' ');
  const completed = COMPLETED_MOVEMENT.test(withoutFooters);
  const ownCompleted = completed && ownInstrumentTailIn(withoutFooters);
  // A registered header alone answers only for a footer with no link in the
  // message: "Rs.25,00,000 has been Credited to your account. To get this
  // message, apply now ... http://..." is an advert dressed as a credit.
  const footerExempt = completed && (ownCompleted || (registeredAlphaSender(sender) && !LINK_RE.test(source)));
  return { text: neutraliseBenignShapes(footerExempt ? withoutFooters : source), ownCompleted };
};

/**
 * `market` (an ISO country or routed market) adds that region's own wording.
 * `sender`, when known, lets a registered header's promo footer stand aside.
 */
export const hasNonCompletedWording = (source: string, market?: string | null, sender?: string): boolean => {
  const { text, ownCompleted } = wordingGuardText(source, sender);
  return hardNonCompletedWording(text, market) || softNonCompletedWording(text, ownCompleted);
};

/**
 * Refused ONLY by advert, shop-notice, order-callback or dispute-desk wording,
 * never by a lure, hold, decline, code or future arm. From a registered
 * header such an alert ("Rs.200 paid to Swiggy from Paytm wallet. Order ID:
 * 9988. Need help? Contact 24x7 Helpline") reaches Review instead of being
 * dropped as unrecognised (launch-alert-parser.ts).
 */
export const refusedOnlyByShopOrPromoWording = (source: string, sender?: string): boolean => {
  const { text, ownCompleted } = wordingGuardText(source, sender);
  return !hardNonCompletedWording(text) && softNonCompletedWording(text, ownCompleted) &&
    COMPLETED_MOVEMENT.test(source.replace(PROMO_FOOTER_SENTENCE, ' '));
};

/** Whether an alert is Latin American by route, by the person's country, or by its money. */
const latamScope = (input: BestEffortInput): string | null => {
  if (input.routedMarket && LATAM_MARKETS.has(input.routedMarket)) return input.routedMarket;
  if (input.country && LATAM_MARKETS.has(input.country)) return input.country;
  // Only a RESOLVED currency counts: a bare "$" lists COP and MXN among its
  // alternatives in every market, and must not make a US alert Latin American.
  const currency = input.event?.amount?.value?.currency;
  return currency && LATAM_CURRENCIES.has(currency)
    ? ({ BRL: 'BR', COP: 'CO', MXN: 'MX', PEN: 'PE' } as Record<string, string>)[currency]
    : null;
};

const localIsoDay = (epochMs: number | undefined): string | null => {
  if (epochMs === undefined || !Number.isFinite(epochMs)) return null;
  const day = new Date(epochMs);
  if (!Number.isFinite(day.getTime())) return null;
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
};

const directionMatchesFamily = (event: UniversalBankEvent): boolean => {
  if (event.direction !== 'debit' && event.direction !== 'credit') return false;
  if (event.family === 'refund') return event.direction === 'credit';
  if (event.family === 'transfer') return true;
  return event.direction === 'debit';
};

/**
 * "PKR 4,750.00 sent to SCB PK A/C ***8821 from AYESHA KHAN via Raast" is an
 * INBOUND alert: the destination is a masked account at the alerting bank
 * (the reader's own), and "sent" is the payer's verb. The universal reader
 * sees "sent" and calls it a debit. When the only destination named is a bank
 * account reference (at most three institution abbreviations of two or three
 * letters, "SCB PK", then A/C and a masked tail; a payee name such as "BRIAN
 * DOE" is longer) and the text never says the money left "from your" account,
 * the direction is not knowable from wording, so it goes to Review instead of
 * being auto-added either way. "sent to HAMZA ALI ... from your A/C" (a named
 * payee, or an origin stated as yours) is untouched.
 */
const SENT_TO_ACCOUNT_REFERENCE =
  /\bsent\s+to\s+(?:your\s+)?(?:[A-Za-z][A-Za-z&]{1,2}\s+){0,3}(?:a\/c|acc(?:oun)?t)\.?\s*(?:no\.?\s*)?[*xX•·]+\d{2,6}\b/iu;
const FROM_YOUR_ORIGIN = /\bfrom\s+your\b/iu;
/**
 * "LAYLA HADDAD has received your bank transfer of EUR 144" is the payee
 * confirming the reader's OUTGOING transfer; "received" is the payee's verb.
 * Never auto-added as income.
 */
const PAYEE_RECEIVED_YOUR_TRANSFER = /\b(?:has|have)\s+(?:now\s+)?received\s+your\s+(?:\w+\s+){0,2}(?:transfer|payment|money|remittance)\b/iu;
/**
 * "Zahlung von 20,00 € an dich", "Betaling van € 14,25 aan jou door Jan",
 * "Перевод 500 ₽ вам": the reader is the destination, so a debit reading is
 * the wrong way round. Never auto-added as spending.
 */
const READER_AS_DESTINATION =
  /(?<![\p{L}\p{N}])(?:an\s+(?:dich|dir|sie|ihnen|euch)|aan\s+(?:jou|je|u|jullie)|à\s+(?:vous|toi)|a\s+(?:ti|te|usted|ustedes|vos)|dla\s+ciebie|вам|тебе)(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])(?:(?:an\s+(?:ihr\p{L}*|dein\p{L}*)|auf\s+(?:ihr|dein)(?:e[sr]?)?|auf\s+(?:ihrem|deinem)(?=\s+konto(?:[^.!?\n]|\.(?=\d)){0,60}(?:eingeg|gutgesch|angekomm|gelandet|eingezahl)))\s+(?:konto|iban)|aan\s+(?:uw|je|jouw|jullie)\s+rekening|à\s+(?:votre|ton)\s+compte|a\s+(?:su|tu)\s+cuenta|na\s+(?:tw[óo]j\s+rachunek|tw\p{L}*\s+rachun\p{L}*(?=(?:[^.!?\n]|\.(?=\d)){0,60}(?:wp[łl]yn|zaksi[ęe]g|dotar|wp[łl]ac))))(?![\p{L}\p{N}])/iu;
/** "CFE por $743.00 con cargo a tu cuenta", "Cargo por $201.84 M.N. a su cuenta": the account is what was charged. */
const CHARGED_TO_READER = /(?<![\p{L}\p{N}])(?:cargo|cargad[oa]s?|adeudo|adeudad[oa]s?|d[ée]bito|debitad[oa]s?|cobro|cobrad[oa]s?)(?![\p{L}\p{N}])[^;\n]{0,40}?(?<![\p{L}\p{N}])a\s+(?:su|tu)\s+cuenta(?![\p{L}\p{N}])|(?<!\p{L})pr[ée]l[èe]v(?:ement|[ée]e?s?)(?!\p{L})[^;\n]{0,60}?(?<!\p{L})sur\s+(?:votre|ton)\s+compte(?!\p{L})/giu;
const inboundSentToOwnAccount = (source: string): boolean =>
  SENT_TO_ACCOUNT_REFERENCE.test(source) && !FROM_YOUR_ORIGIN.test(source);

const validMoney = (money: UniversalMoney | null | undefined): money is UniversalMoney => {
  if (!money || typeof money.currency !== 'string' || !/^[A-Z]{3}$/.test(money.currency)) return false;
  const exponent = currencyMinorUnits(money.currency);
  if (exponent === null || exponent !== money.exponent) return false;
  if (typeof money.minorUnits !== 'string' || !/^[1-9]\d{0,15}$/.test(money.minorUnits)) return false;
  return Number.isSafeInteger(Number(money.minorUnits));
};

/**
 * The principal amount, or a refusal. A shared symbol ($, ¥, Rs) resolves
 * only when that is the sole reason for ambiguity: through the bank's own
 * routed market when there is one (a Chase alert means USD even for a user in
 * Mexico), otherwise through the user's country. A route whose market has no
 * shared-symbol currency leaves the symbol unclear. A result in another
 * currency than the ledger then needs a dated rate like any foreign charge.
 */
const resolvePrincipalMoney = (
  source: string,
  event: UniversalBankEvent,
  country: string | null,
  routedMarket: string | null,
): UniversalMoney | 'amount-unclear' | 'currency-unclear' => {
  // A ledger line prints a debit with its minus sign ("Lastschrift: -59,99 €"):
  // on a resolved debit the magnitude is the amount. A minus on a credit stays unclear.
  const magnitude = (money: UniversalMoney): UniversalMoney => event.direction === 'debit' && /^-[1-9]/.test(money.minorUnits)
    ? { ...money, minorUnits: money.minorUnits.slice(1) } : money;
  const field = { ...event.amount, value: event.amount.value ? magnitude(event.amount.value) : null,
    alternatives: event.amount.alternatives.map(magnitude) };
  if (field.evidence === 'explicit') {
    if (field.alternatives.length !== 0 || !validMoney(field.value)) return 'amount-unclear';
    return field.value;
  }
  if (field.evidence !== 'ambiguous') return 'amount-unclear';
  // LOCALE EVIDENCE FOR A THREE-DECIMAL FIGURE. "KWD 12.500" is kept
  // ambiguous by the reader (12.5 or 12,500) because nothing in the text says
  // which. The person's own country does, for its own currency: Kuwait,
  // Bahrain, Oman and Jordan print the full stop as the decimal point. Only
  // that exact case resolves: one currency, two readings,
  // the grouping reading exactly 1000x it, and the figure written with a
  // FULL STOP (a comma stays ambiguous).
  const localThreeDecimal = THREE_DECIMAL_COUNTRY_CURRENCY[(routedMarket ?? country ?? '').toUpperCase()];
  const figure = field.spans.length === 1 ? source.slice(field.spans[0].start, field.spans[0].end) : '';
  const [decimal, grouped] = [...field.alternatives].sort((a, b) => a.minorUnits.length - b.minorUnits.length);
  if (localThreeDecimal && field.issues.length > 0 && field.issues.every((issue) => issue === 'decimal-or-grouping') &&
    field.value === null && field.alternatives.length === 2 &&
    /^[^,]*\d\.\d{3}(?!\d)[^,]*$/.test(figure) &&
    validMoney(decimal) && decimal.currency === localThreeDecimal && grouped?.currency === localThreeDecimal &&
    BigInt(grouped.minorUnits) === BigInt(decimal.minorUnits) * 1000n) {
    return decimal;
  }
  // Otherwise only a currency-symbol ambiguity may be resolved. Any other
  // doubt (two numbers, a role question) stays with the person.
  // A dot-grouped peso ("$12.990", "$ 6.430") also carries
  // decimal-or-grouping, but only from the OTHER dollar currencies' readings:
  // the shared-symbol filter below then keeps the person's own currency, and
  // it resolves only when that currency has exactly ONE reading of the
  // figure (so a US "$12.990" stays unclear: USD reads it two ways).
  const symbolOnly = field.issues.length > 0 &&
    field.issues.every((issue) => issue === 'currency-symbol' || issue === 'currency-exponent' ||
      issue === 'decimal-or-grouping');
  if (!symbolOnly) return 'amount-unclear';
  const wanted = routedMarket
    ? sharedSymbolCurrencyForCountry(routedMarket)
    : sharedSymbolCurrencyForCountry(country);
  if (!wanted) return 'currency-unclear';
  const options = [...(field.value ? [field.value] : []), ...field.alternatives]
    .filter((money) => money && money.currency === wanted);
  const distinct = new Set(options.map((money) => `${money.minorUnits}/${money.exponent}`));
  if (distinct.size !== 1 || !validMoney(options[0])) return 'currency-unclear';
  return options[0];
};

/**
 * AMOUNT SHAPE MAY ONLY BLOCK. Mexican pesos print `1,234.56`; a dot used for
 * grouping (`$45.000`) or a comma decimal (`$1.234,56`) in an alert read as
 * MXN is the Colombian shape and goes to Review rather than becoming 45 or
 * 45,000 MXN. A Colombian card purchase under 50 pesos is almost certainly a
 * mangled `45.000`. Neither rule can route or change an amount.
 */
const amountShapeConflict = (
  source: string,
  event: UniversalBankEvent,
  principal: UniversalMoney,
): boolean => {
  const span = event.amount.spans.length === 1 ? event.amount.spans[0] : null;
  const figure = span ? source.slice(span.start, span.end).match(/\d[\d.,]*\d|\d/u)?.[0] ?? '' : '';
  // "Rs.2.5 lakh credited", "$1.2 million": the word behind the figure multiplies it.
  // "45,60 € K-Market": behind its currency a K is no thousand.
  if (span && /\p{Nd}$/u.test(source.slice(span.start, span.end)) && /^[ \u00a0]?k(?!\p{L}|-\p{L})/iu.test(source.slice(span.end)) &&
    // "Rs. 24,300.00 k obage card eken": Sinhala's "an amount of". No thousand is told to the cent.
    !/(?:[.,]00|\d[.,]\d{3}[.,]\d{2})$/.test(figure)) return true;
  if (span && /^[ \u00a0]?(?:lakhs?|lacs?|crores?|millions?|mill[óo]n|millones|milh[ãa]o|milh[õo]es|millionen|milion[iye]?|milioni|milion[óo]w|milyon|миллион(?:а|ов)?|мільйон(?:а|ів)?|mln|mio|mrd|billion|juta|ribu|triệu|nghìn|tỷ|тыс|млн|млрд)(?!\p{L})/iu.test(source.slice(span.end))) return true;
  if (principal.currency === 'MXN' && (/\d\.\d{3}(?!\d)/u.test(figure) || /,\d{2}$/u.test(figure))) return true;
  return principal.currency === 'COP' && event.family === 'purchase' && principal.exponent === 2 &&
    /^\d+$/.test(principal.minorUnits) && BigInt(principal.minorUnits) < 5000n;
};

/**
 * Exactly one principal figure. Balance/limit/due observations are separate
 * roles and allowed; a second transaction figure or an unlabelled one is not,
 * except a figure in the ledger currency beside a foreign charge (the card's
 * own converted amount), which the FX path validates against a dated rate.
 */
const hasCompetingAmounts = (
  event: UniversalBankEvent,
  principal: UniversalMoney,
  ledgerCurrency: string | null,
): boolean => {
  const principalRoles = event.family === 'fee' ? new Set(['transaction', 'fee']) : new Set(['transaction']);
  const statedLedger = (money: UniversalMoney | null): boolean =>
    !!money && !!ledgerCurrency && principal.currency !== ledgerCurrency && money.currency === ledgerCurrency;
  let principals = 0;
  for (const observation of event.observations) {
    const value = observation.field.value;
    // A period total or the person's alert threshold is never a second principal.
    if (observation.field.issues.includes('aggregate-money-field')) continue;
    if (observation.role === 'unknown') {
      if (statedLedger(value)) continue;
      return true;
    }
    if (!principalRoles.has(observation.role)) continue;
    if (statedLedger(value)) continue;
    principals += 1;
    const others = [...observation.field.alternatives, ...(value ? [value] : [])]
      .filter((money) => !(money.currency === principal.currency && money.minorUnits.replace(/^-/, '') === principal.minorUnits))
      // The grouping reading of a locale-resolved three-decimal figure is the
      // same printed number, not a second amount (see resolvePrincipalMoney).
      .filter((money) => !(observation.field.issues.includes('decimal-or-grouping') &&
        money.currency === principal.currency && /^\d+$/.test(money.minorUnits) &&
        BigInt(money.minorUnits) === BigInt(principal.minorUnits) * 1000n))
      .filter((money) => !statedLedger(money))
      // Once the person's country chose the currency of a shared symbol, the
      // OTHER candidate currencies' readings of that figure ("$35.000" as
      // USD 35.00) are not second amounts: they are the currencies the symbol
      // was not.
      .filter((money) => !(observation.field.issues.includes('currency-symbol') &&
        money.currency !== principal.currency));
    // A symbol ambiguity lists every candidate currency for the same figure.
    if (others.some((money) => money.minorUnits !== principal.minorUnits &&
      currencyMinorUnits(money.currency) === principal.exponent)) return true;
  }
  return principals !== 1;
};

const LAUNCH_ROUTE = (market: string | null | undefined): boolean => !!market && LAUNCH_MARKETS.has(market);

/**
 * Doubts a balance proof answers: the status and side the words left open,
 * and which figure is the amount. Never a code, a hold, a decline, an
 * offer, two events in one message or words that say both sides.
 */
const PROVEN_BY_BALANCE = new Set(['posting-status-unresolved', 'unread-wording', 'direction-unresolved', 'amount-role-unresolved']);

/** The proven amount, when the parser saw exactly that figure in the proven currency. */
const provenPrincipal = (
  event: UniversalBankEvent,
  proof: NonNullable<BestEffortInput['settlement']>,
): UniversalMoney | 'amount-unclear' | 'currency-unclear' => {
  const exponent = currencyMinorUnits(proof.currency);
  if (exponent === null || !/^[1-9]\d{0,15}$/u.test(proof.amountMinor)) return 'currency-unclear';
  const seen = event.observations.some((observation) => [observation.field.value, ...observation.field.alternatives]
    .some((money) => !!money && money.currency === proof.currency && money.exponent === exponent &&
      money.minorUnits.replace(/^-/u, '') === proof.amountMinor));
  return seen ? { currency: proof.currency, minorUnits: proof.amountMinor, exponent } : 'amount-unclear';
};

/**
 * A balance proof names two figures, the amount and the balance. A third
 * money figure (a fee, a foreign amount, a limit, a second movement) is
 * something the arithmetic did not explain: Review.
 */
const hasUnprovenFigures = (event: UniversalBankEvent, principal: UniversalMoney): boolean => {
  const figures = new Set<string>();
  for (const observation of event.observations) {
    if (observation.field.issues.includes('aggregate-money-field')) continue;
    const value = observation.field.value ?? observation.field.alternatives[0] ?? null;
    if (!value) continue;
    figures.add(`${value.currency}:${value.minorUnits.replace(/^-/u, '')}`);
  }
  figures.delete(`${principal.currency}:${principal.minorUnits}`);
  return figures.size > 1;
};

/**
 * A link on a record with NO sender (iOS History, pasted text) may stand when
 * the text itself answers for the alert: it states a completed movement on
 * the reader's own account or card tail, and the link carries no call to
 * action (hasLinkCallToAction, checked first through isNotAutoPostableMoney,
 * already refuses dispute/verify/claim links, shorteners used as bait and
 * lookalike hosts). UCO Bank's "A/c XX8360 Credited with Rs.6.00 … Report
 * Dispute https://bit.ly/… .For feedback https://rb.gy/…" is a real alert;
 * a phone number, e-mail or generic sender still never carries a link.
 */
const senderlessOwnAlertLink = ({ source, sender, event, bankLinks }: BestEffortInput): boolean =>
  (sender === undefined || isAbsentAlertSender(sender)) && !hasLinkCallToAction(source) &&
  // "Ostatok 1200,50 RUR … https://alfabank.ru/…", "More at www.emiratesislamic.ae": what is left, or the bank's own address.
  ((COMPLETED_MOVEMENT.test(source) && ownInstrumentTailIn(source)) || (event?.status === 'posted' && (event.balance.evidence === 'explicit' || bankLinks === true)));

/** The single decision for an unproven format. Pure: no storage, no network. */
/** "USD 35.00 (BHD 49.620)", "6.10BYN (456.50р)": what the bank took, printed in brackets right behind the foreign sum. */
const printedInBrackets = (source: string, event: UniversalBankEvent, ledgerCurrency: string | null | undefined): boolean =>
  !!ledgerCurrency && event.amount.spans.some((paid) => event.observations.some(({ field }) => field.value?.currency === ledgerCurrency &&
    field.spans.some((charged) => /^\s?[(（[]\s?[≈~=]?\s?$/u.test(source.slice(paid.end, charged.start)) && /^\s?[)）\]]/u.test(source.slice(charged.end)))));

export function decideBestEffortAutoPost(input: BestEffortInput): BestEffortDecision {
  const review = (reason: BestEffortRefusal): BestEffortDecision => ({ outcome: 'review', reason });
  const { event } = input;
  if (!input.enabled) return review('disabled');
  if (LAUNCH_ROUTE(input.routedMarket) || LAUNCH_ROUTE(input.launchSenderMarket ?? null)) {
    return review('launch-market');
  }
  const settlement = input.settlement ?? null;
  // A "Checking" add proves nothing: it opens only the unread status, and
  // only for a proven bank sender with a literal amount and a read side.
  const checking = settlement?.basis === 'checking' ? settlement : null;
  if (checking && (!ADD_FIRST_CHECK_AFTER || typeof input.sender !== 'string' || isAbsentAlertSender(input.sender) ||
    isUnverifiedAlertSender(input.sender) || !/[A-Za-z]/.test(input.sender) || !registeredAlphaSender(input.sender))) return review('unverified-sender');
  // Anyone can write from an ordinary telephone number, and print any four digits as "your account". Networks in South
  // Africa and Taiwan carry no sender names, so banks there have only such numbers (unverifiedMoneyClaim asks for the own digits).
  if (isPrivateNumber(input.sender) && !/^(?:ZA|TW)$/.test(input.routedMarket ?? input.country ?? '')) return review('unverified-sender');
  const proof = checking ? null : settlement;
  // A balance-proven settlement may stand in for an unread status, never for
  // a status the parser read as failed, pending, future or informational.
  if (!event || event.version !== 1 || event.decision !== 'review' ||
    (event.status !== 'posted' && !(settlement && event.status === 'unknown'))) {
    return review('not-posted');
  }
  // A pack-language heading alone is Review evidence (alert-semantics.ts HEADING_DEBIT).
  // A pack heading's side is the parser's own careful reading (withheld beside
  // a payer into the account or an income noun): enough for a "Checking" add,
  // which stays marked until proven, never for an unmarked one.
  if (event.issues.includes('booked-heading-only') && !settlement) return review('heading-only');
  const cardBill = input.cardBill === true && event.family === 'card-payment';
  if (input.confirmed === true) {
    const money = event.amount.value;
    return !money || amountShapeConflict(input.source, event, money) ? review('amount-unclear') : bookable(input, event, money, input.formatPrefix ?? 'universal', event.direction);
  }
  if (typeof input.source !== 'string' || hasNonCompletedWording(input.source, latamScope(input), input.sender) ||
    notAutoPostableMoney(input.source, cardBill)) {
    return review('non-posting-wording');
  }
  if (hasLinkFromUnregisteredSender(input.source, input.sender) && !senderlessOwnAlertLink(input)) {
    return review('non-posting-wording');
  }
  // Anybody can write from an e-mail address: a link anywhere in it, also in a sentence that is not read, leaves the payment to the person.
  if (input.sender?.includes('@') && LINK_RE.test(input.said ?? input.source)) return review('non-posting-wording');
  // The proof's side, applied before the claim and family checks below so
  // they judge the side the balance proved. The words may not say the other.
  if (proof && event.direction !== 'unknown' && event.direction !== proof.direction) return review('direction-unclear');
  // The side of a "Checking" add is the words' own, never the arithmetic's.
  if (checking && event.direction !== checking.direction) return review('direction-unclear');
  const judged: UniversalBankEvent = proof ? { ...event, direction: proof.direction } : event;
  const continued = proof?.twoSided === true && typeof input.sender === 'string' && isAbsentAlertSender(input.sender);
  if (!continued && unverifiedMoneyClaim(input.source, judged, input.sender, input.exactTemplate === true, input.ownInstrument === true, input.formatPrefix === 'world', input.accounted === true, input.told, input.unlisted === true, input.said)) return review('unverified-sender');
  // An unnamed family is allowed only with a balance proof; a statement,
  // balance or code message never is.
  // A "Checking" add also needs the family named, and a proven unnamed
  // family is a debit only: an unnamed credit could be a card repayment
  // received (on a card the arithmetic reads it as money in).
  if (!cardBill && (!(POSTABLE_FAMILIES.has(event.family) || (proof && event.family === 'unknown' && proof.direction === 'debit')) ||
    // "£2.40 cashback paid to your card": what the bank gave, and no repayment of the card.
    (OWN_CARD_PAYMENT.test(input.source) && !(event.direction === 'credit' && event.issues.includes('world-cashback'))))) {
    return review('unsupported-family');
  }
  if (!(proof && event.family === 'unknown') && !cardBill && !directionMatchesFamily(judged)) return review('direction-unclear');
  if (judged.direction === 'debit' && !cardBill && inboundSentToOwnAccount(input.source)) return review('direction-unclear');
  if (judged.direction === 'credit' && !cardBill && PAYEE_RECEIVED_YOUR_TRANSFER.test(input.source)) return review('direction-unclear');
  const told = input.source.replace(CHARGED_TO_READER, ' ');
  if (judged.direction === 'debit' && !cardBill && (READER_AS_DESTINATION.test(told) || paysIntoReaderAccount(told))) {
    return review('direction-unclear');
  }
  if (event.issues.some((issue) => BLOCKING_ISSUES.has(issue) && !(proof && PROVEN_BY_BALANCE.has(issue)) &&
    !(checking && issue === 'posting-status-unresolved'))) {
    return review(event.issues.some((issue) => issue.startsWith('direction')) ? 'direction-unclear' : 'not-posted');
  }

  const principal = proof ? provenPrincipal(event, proof) : resolvePrincipalMoney(input.source, event, input.country, input.routedMarket);
  if (typeof principal === 'string') return review(principal);
  if (amountShapeConflict(input.source, event, principal)) return review('amount-unclear');
  if (proof ? hasUnprovenFigures(event, principal) : hasCompetingAmounts(event, principal, input.ledgerCurrency)) return review('competing-amounts');
  // The amount a "Checking" add names is the one the parser printed.
  if (checking && (principal.currency !== checking.currency || principal.minorUnits !== checking.amountMinor)) return review('amount-unclear');
  return bookable(input, event, principal, checking ? 'checking' : input.formatPrefix ?? 'universal', judged.direction);
}

/** The last step: the day has come, and the sum can be written in the ledger's own money. */
function bookable(input: BestEffortInput, event: UniversalBankEvent, principal: UniversalMoney, prefix: BestEffortFormatPrefix, side: UniversalBankEvent['direction']): BestEffortDecision {
  const review = (reason: BestEffortRefusal): BestEffortDecision => ({ outcome: 'review', reason });
  const observedDay = localIsoDay(input.observedAt);
  const date = event.transactionDate.evidence === 'explicit' ? event.transactionDate.value : null;
  if (date !== null) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return review('future-dated');
    if (observedDay && date > observedDay) return review('future-dated');
  }

  const originalMinor = Number(principal.minorUnits);
  let amountFils = originalMinor;
  let currency = principal.currency;
  let conversion: ReferenceConversion | null = null;
  if (input.ledgerCurrency && input.ledgerCurrency !== principal.currency) {
    const exponent = input.ledgerExponent;
    if (exponent !== 0 && exponent !== 2 && exponent !== 3) return review('invalid-money');
    const day = date ?? observedDay;
    if (!day) return review('fx-rate-unavailable');
    const quote = input.fxLookup ? input.fxLookup(principal.currency, input.ledgerCurrency, day) : null;
    const converted = convertForeignConfirmation(
      event,
      { currency: principal.currency, minorUnits: originalMinor, exponent: principal.exponent },
      { currency: input.ledgerCurrency, exponent },
      quoteFitsDay(quote, day) ? quote : null,
      { requireQuoteForStated: true, bracketed: printedInBrackets(input.source, event, input.ledgerCurrency) },
    );
    if (converted === 'fx-rate-unavailable') return review('fx-rate-unavailable');
    if (converted === 'invalid-money') return review('invalid-money');
    // "−125,50 SEK / USD 75.00": the bank printed its own figure and it is not this money at any rate of the day.
    if (input.formatPrefix === 'world' && converted.fields.fxSource !== 'bank' && event.observations.some(({ role, field }) =>
      role === 'unknown' && field.value?.currency === input.ledgerCurrency && !field.issues.includes('aggregate-money-field'))) return review('competing-amounts');
    conversion = converted;
    amountFils = converted.amountFils;
    currency = input.ledgerCurrency;
  } else if (input.ledgerCurrency && input.ledgerExponent !== null &&
    input.ledgerExponent !== principal.exponent) {
    return review('invalid-money');
  }
  if (!Number.isSafeInteger(amountFils) || amountFils <= 0) return review('invalid-money');

  const market = input.routedMarket && /^[A-Z]{2}$/.test(input.routedMarket)
    ? input.routedMarket
    : input.country && /^[A-Z]{2}$/.test(input.country) ? input.country : 'ZZ';
  return {
    outcome: 'post',
    amountFils,
    currency,
    original: principal,
    conversion,
    date,
    marker: {
      v: 1,
      format: `${prefix}:${event.family}:${side}`,
      market,
    },
  };
}

/* ── Setting mirror ─────────────────────────────────────────────────────────
 * The persisted AppState flag is mirrored here (like country.ts) so parser
 * sessions created deep in capture pipelines honour it without threading the
 * store through every native adapter. Undefined in storage means ON: the
 * product default chosen for unproven formats. */
let bestEffortEnabled = true;

export function setBestEffortAutoPostEnabled(enabled: boolean | undefined): void {
  bestEffortEnabled = enabled !== false;
}

export function bestEffortAutoPostEnabled(): boolean {
  return bestEffortEnabled;
}

/** Bounded, durable identities of rows the person undid; rescans never re-add them. */
export const BEST_EFFORT_UNDO_CAP = 2000;

/**
 * The observation-time identity of one best-effort reading: time, ledger
 * currency and exact amount. Including the money means an undo can never
 * suppress a different movement that merely shares the timestamp.
 */
export const bestEffortObservationKey = (
  ts: number | undefined,
  currency: string | null | undefined,
  amountFils: number,
): string | null =>
  typeof ts === 'number' && Number.isFinite(ts) && typeof currency === 'string' && /^[A-Z]{3}$/.test(currency) &&
    Number.isSafeInteger(amountFils) && amountFils > 0
    ? `t${ts}:${currency}${amountFils}`
    : null;

interface BestEffortUndoRow {
  smsKey?: string;
  ts?: number;
  amountFils: number;
  bestEffort?: unknown;
  captureInstrument?: CaptureInstrument;
  cardPaymentSide?: 'debit' | 'receipt';
}

/** A weak settlement observation needs the same card, issuer and leg. A
 * timestamp/amount alone can describe payments to several different cards.
 * Missing scope proves nothing and never creates a generic payment key.
 */
export const bestEffortCardPaymentObservationKey = (
  row: BestEffortUndoRow,
  ledgerCurrency: string | null | undefined,
): string | null => {
  const observed = bestEffortObservationKey(row.ts, ledgerCurrency, row.amountFils);
  const instrument = row.captureInstrument;
  const bank = instrument?.bankIdentity;
  if (!observed || instrument?.kind !== 'credit' || !/^\d{4}$/.test(instrument.last4) ||
      typeof bank !== 'string' || !bank || bank !== bank.trim() || bank.length > 120 || /\p{C}/u.test(bank) ||
      (row.cardPaymentSide !== 'receipt' && row.cardPaymentSide !== 'debit')) return null;
  const key = `p${observed.slice(1)}:${encodeURIComponent(bank)}:credit:${instrument.last4}:${row.cardPaymentSide}`;
  return key.length <= 256 ? key : null;
};

const isCardPaymentUndoRow = (row: BestEffortUndoRow): boolean => {
  const marker = row.bestEffort;
  const format = marker && typeof marker === 'object' && 'format' in marker ? marker.format : undefined;
  return row.cardPaymentSide !== undefined ||
    (typeof format === 'string' && /(?:^|:)card-payment(?:$|:)/.test(format));
};

/** Exact native identity takes precedence; weak card settlements additionally
 * use their card/issuer/leg scope. Ordinary movement keys remain unchanged.
 */
export const bestEffortUndoKeys = (
  row: BestEffortUndoRow,
  ledgerCurrency: string | null | undefined,
): string[] => {
  const keys = new Set<string>();
  const cardPayment = isCardPaymentUndoRow(row);
  if (typeof row.smsKey === 'string' && row.smsKey && (!cardPayment ||
      (row.smsKey.startsWith('h') && isUsableCaptureSourceIdentity(row.smsKey, row.ts) &&
        !isUnboundAndroidSourceKey(row.smsKey)))) keys.add(row.smsKey);
  if (cardPayment) {
    const scoped = bestEffortCardPaymentObservationKey(row, ledgerCurrency);
    if (scoped) keys.add(scoped);
    return [...keys];
  }
  const observed = bestEffortObservationKey(row.ts, ledgerCurrency, row.amountFils);
  if (observed) keys.add(observed);
  return [...keys];
};

/** Tombstones for every marked row among `removed` (undo, delete, batch undo, account delete). */
export const tombstonesForRemoved = (
  existing: readonly string[] | undefined,
  removed: readonly BestEffortUndoRow[],
  ledgerCurrency: string | null | undefined,
): string[] | undefined => {
  const keys = removed.filter((row) => row.bestEffort).flatMap((row) => bestEffortUndoKeys(row, ledgerCurrency));
  return keys.length > 0 ? appendBestEffortUndo(existing, keys) : undefined;
};

export const appendBestEffortUndo = (existing: readonly string[] | undefined, keys: readonly string[]): string[] => {
  const next = [...(existing ?? []).filter((key) => !keys.includes(key)), ...keys];
  return next.length > BEST_EFFORT_UNDO_CAP ? next.slice(next.length - BEST_EFFORT_UNDO_CAP) : next;
};
