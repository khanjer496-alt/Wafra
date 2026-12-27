import { informationalCreditReview, hasUnsettledCreditToken, mentionsCredit, mentionsRefund, hasConditionalDebitLead, creditSourceDisposition } from '@/lib/credit-settlement-guards';
import { inspectUniversalAlert, routeAlertMarket, signedByKnownBank, type AlertMarketRoute, type UniversalAlertReview } from '@/lib/alert-market-detection';
import { hasUniversalInstitutionSender } from '@/lib/alert-institution-grammars';
import { activeCountryDateOrder, dateOrderForCountry, getActiveCountry } from '@/lib/country';
import {
  bestEffortAutoPostEnabled, decideBestEffortAutoPost, hasLinkFromUnregisteredSender, hasNonCompletedWording,
  isLimitChangeNotice, isNotAutoPostableMoney, isOffer, isSafeCardRepaymentReviewSource, isRegisteredAlertSender, isUnverifiedAlertSender, namesOwnInstrumentTail,
  eventCorroboratesDebit, isAbsentAlertSender, isUnaccountedDebit, namesOwnDebitInstrument, namesReaderInstrument, recordCorroboratesDebit,
  refusedOnlyByShopOrPromoWording,
  sharedSymbolCurrencyForCountry,
  type BestEffortInput,
  asksToCallBack,
} from '@/lib/best-effort-autopost';
import {
  interpretBankAlert,
  launchGrammarRefuses,
  type BankAlertInterpretation,
} from '@/lib/bank-alert-interpreter';
import {
  detectLaunchMarketFromAlert,
  detectLaunchMarketFromSender,
  getActiveMarket,
  ledgerCurrencyExponent,
  pinnedLedgerCurrencyCode,
} from '@/lib/markets';
import { isBnplProviderSource } from '@/lib/bnpl-providers';
import { isNonCashNotice, statesOpenCredit, completedDebitBesideCredit, displayMerchant, hasOwnMovementStatusSentence, isVetoedByOwnMovementStatus, moneyNoticeKind, nonPostingReason, hasOnlyUnsettledCredit, hasUnsettledPrincipal, isDestinationFreePaymentReceipt, parseSms, parseSmsBatch, withoutUncompletedRequestNotes, type ParsedSms } from '@/lib/sms-parser';
import type { CategoryId } from '@/lib/types';
import { CURRENCY_SYMBOL_CANDIDATES, currencyMinorUnits } from '@/lib/currency-metadata';
import { decideGulfNeighbourPosting, gulfNeighbourReadSource, isGulfNeighbourMarket } from '@/lib/gulf-neighbour-alerts';
import { ambiguousReceiptSide, inspectUniversalBankEvent, receiptMaskCount, signedReceiptSide } from '@/lib/universal-parser';
import { PACK_BOOKED_HEADING, PACK_UNSETTLED_WORDING } from '@/lib/alert-semantics';
import { alertMarketPack } from '@/lib/alert-market-packs';
import { normalizeAlertText } from '@/lib/alert-draft';
import { finalMovementRefusal, completedArabicPrincipalReturnTarget, withoutUnrelatedPendingTransactionStatus, hasExplicitPersonalMoneyClaim, hasClickLinkPrompt, hasTerseReturn, isIncompletePrincipal, hasSelectedCreditPredicate, hasNegatedPrincipalAssertion, isUnqualifiedCardCredit, isUnqualifiedCardRepayment, isQualifiedCardRepaymentReceipt, isUnpostedCardBalanceClaim, isCompletedCardBalanceReceipt } from '@/lib/principal-posting-guards';
import { statedOutcome } from '@/lib/stated-outcome';
import { unqualifiedCardCreditCurrencyAliases, extractUniversalMoney, inspectUniversalMoneyDraft } from '@/lib/universal-money';
import { isLatamOwnCardPayment, latamOwnTransferTitle, latamPolicySource, matchLatamTemplate } from '@/lib/latam-alert-templates';
import { categorizeMerchant, suggestUniversalCategory, type CategorySuggestion } from '@/lib/universal-categorization';
import type { FxQuote } from '@/lib/fx';
import { cachedReferenceQuote, convertForeignConfirmation, quoteFitsDay } from '@/lib/fx-rates';
import { missingUniversalField, type UniversalBankEvent, type UniversalField, type UniversalMoney, type UniversalParseContext } from '@/lib/universal-types';
import { isBrandName, matchBrandCategory } from '@/lib/brand-categories';
import { businessPayee, upiPayee } from '@/lib/business-payee';
import { financeName } from '@/lib/finance-app-identity';
import { countsWhatWasSpent, isStillToCome, withoutSideStories } from '@/lib/world-side-stories';
import type { ConfirmedLayoutMatch, LayoutView } from '@/lib/confirmed-layout';
import { dayStillToCome, homeBanking, withoutTownBehind, namesTheWriter, worldAgrees, worldAuthorised, worldBoughtWithCard, worldConfirmed, worldContradicts, worldCountry, worldDoubtsNotice, worldGaveBack, worldHeadingHoldsBack, worldNamesOtherMoney, worldPaysAnothersCard, worldKind, worldPaidSomebody, worldLayoutView, worldMovement, worldNamesBank, worldNamesOwnTail, worldOnlyOwes, worldOnlyPaper, worldSaysNoPayment, worldOverrules, worldOwnCard, worldPayee, worldPutsAside, worldQuotesReference, worldReachedPayee, worldReading, worldReadsOtherMoney, worldTellsWhen, worldTitleIsName, worldWithoutTheOthers, worldShop, worldRefusal, worldShowsBooking, type WorldEventContext } from '@/lib/world-alert-event';
import { leadsAstray, leadsToBanksOnly, settledWording, withoutPayDay } from '@/lib/world-alert-wording';
import { givesNumberToRing, isPrivateNumber, NOT_YOU, speaksAsI, wroteAPerson } from '@/lib/world-alert-doubt';
import { bankTellsOfMoney, codeTellsOfACard, isBanksHostName, isFinanceTextSender, opensWithABank, speaksForItsBank, tellsOwnAccount } from '@/lib/text-sender';
import { isReceiptLayout } from '@/lib/receipt-layout';
import { asciiDigits } from '@/lib/world-fold';
import { isSharedSign, mayHoldWorldMoney, quotesOnlyARate, scanWorldMoney, tellsWholeSum } from '@/lib/world-money';

type CurrencyAliasMap = NonNullable<UniversalParseContext['currencyAliases']>;

/** A note about the requested reversal, not a second movement or an income. */
export function inspectSupplementaryReversal(source: string, sender: string): UniversalBankEvent | null {
  const pair = completedDebitBesideCredit(source, { sender });
  if (!pair) return null;
  const debit = parseSms(pair.debit, undefined, { sender });
  if (debit?.kind !== 'transaction' || debit.type !== 'expense') return null;
  const market = detectLaunchMarketFromSender(sender);
  const currencyAliases: CurrencyAliasMap = market === 'AE' ? { 'درهم': ['AED'], 'دراهم': ['AED'] }
    : market === 'SA' ? { 'ريال': ['SAR'] } : {};
  // Read money from the reversal note ONLY. The debit's amount is never
  // borrowed to fill an unstated refund amount.
  // The posting splitter separates commas too. An appositional own amount
  // ("It, AED 100.00, has been refunded") still belongs to its note sentence.
  // Recover the verbatim note for informational facts only. Exclude the
  // selected debit span, not its entire sentence: a comma-joined note still
  // owns its explicit money. The posting proof above remains unchanged.
  const notes = source.split(/(?<=[.!?؟])\s+|[;؛\n]+/u).flatMap(sentence => {
    const start = sentence.indexOf(pair.debit);
    if (start < 0) return [sentence];
    if (sentence.lastIndexOf(pair.debit) !== start) return [];
    return [sentence.slice(0, start), sentence.slice(start + pair.debit.length)];
  }).filter(sentence => sentence.split(/(?<![0-9٠-٩۰-۹])[,،]|[,،](?![0-9٠-٩۰-۹])/u).some(part =>
      part.trim() && mentionsCredit(part) && pair.credit.includes(part.trim())));
  const noteSource = notes.length ? notes.join(' ') : pair.credit;
  const event = inspectUniversalBankEvent(noteSource, { sender, currencyAliases });
  // The generic reader may select a lone fee as its principal. That fee is
  // still not refund money: retain only this note's transaction/unknown spans,
  // never an overlapping labelled fee, balance or statement field.
  // Credit Review can relabel its selected field as a transaction. Recover
  // the money reader's original roles, admitting only candidates the event
  // already retained; identifiers/dates/references cannot re-enter here.
  const context = { sender, currencyAliases };
  const candidates = inspectUniversalMoneyDraft(noteSource, context).candidates;
  const retained = event.observations.flatMap(observation => observation.field.spans);
  const excluded = candidates.filter(candidate => !retained.some(span =>
    span.start === candidate.span.start && span.end === candidate.span.end)).map(candidate => candidate.span);
  const merchantSpans = event.merchant.evidence === 'explicit' ? event.merchant.spans : [];
  const originalMoney = extractUniversalMoney(noteSource, context, merchantSpans, excluded);
  const information = originalMoney.observations.filter(observation => observation.role !== 'transaction' && observation.role !== 'unknown');
  const owned = originalMoney.observations.filter(observation => observation.role === 'transaction' || observation.role === 'unknown')
    .flatMap(observation => observation.field.spans);
  const excludedInformation = candidates.filter(candidate => !owned.some(span =>
    span.start === candidate.span.start && span.end === candidate.span.end)).map(candidate => candidate.span);
  const ownMoney = information.length ? extractUniversalMoney(noteSource, context, merchantSpans, excludedInformation).amount : event.amount;
  const amount = ownMoney.evidence === 'explicit' ? ownMoney : missingUniversalField<UniversalMoney>();
  return { ...event, decision: 'review', family: 'refund', status: 'informational', direction: 'none',
    amount,
    statementTotal: missingUniversalField(), minimumDue: missingUniversalField(), balance: missingUniversalField(),
    creditLimit: missingUniversalField(), observations: amount.evidence === 'explicit'
      ? [{ role: 'transaction', field: amount }] : [],
    issues: [...new Set([...event.issues, 'supplementary-reversal-info'])] };
}

// Cheap supersets used only to decide whether market routing must run. The
// parser/reviewer remains the authority; matching one of these never imports.
// "QR" counts only beside a two-decimal figure (never "Scan QR 3 times" or
// "QR 123456"), and a dinar only with its country: a bare دينار is shared by
// several countries and is everyday speech.
// Peru's "S/" never counts after a letter, digit, slash or dot, so a short
// link path ("go.example/s/9Kx") does not read as soles.
export const REVIEW_MONEY_HINT = /\b(?:USD|GBP|EUR|INR|QAR|KWD|BHD|OMR|EGP|JOD|CAD|AUD|BRL|MXN|SGD|Rs\.?|KD|BD|RO|R\.O\.|LE|L\.E\.|JD)\b|\bQR\s{0,3}\d{1,3}(?:,\d{3})*\.\d{2}(?!\d)|(?<![\d.,])\d{1,3}(?:,\d{3})*\.\d{2}\s{0,3}QR\b|\b(?:COP|PEN)\s?\d|(?<![\p{L}\p{N}/.])S\/\.?\s?\d|[$€£₹]|ر\.ق|د\.ك|د\.ب|ر\.ع|ج\.م|د\.[أا]|دينار\s+(?:كويتي|بحريني)|ريال\s+(?:قطري|عماني)/iu;
// A code glued to its figure ("Amount:100SR", STC Bank) has no word boundary
// before it; the digit lookbehind admits it. Still a superset gate only.
const LAUNCH_MONEY_HINT = /(?:\b|(?<=\d))(?:AED|Dhs?\.?|SAR|SR)\b|د\.?[إا]\.?|دراهم|درهم|ر\.?\s?س\.?|ريال/iu;

export const hasBankAlertMoneyHint = (input: string): boolean => {
  // Keep the cheap admission filter aligned with the money reader on
  // full-width bank notifications, including ISO codes beside digits.
  const source = /[Ａ-Ｚａ-ｚ＄￥￡￦]/u.test(input) ? normalizeAlertText(input) : input;
  return REVIEW_MONEY_HINT.test(source) || LAUNCH_MONEY_HINT.test(source) ||
    /(?<![\p{L}\p{N}])TSh\s*\d/iu.test(source) ||
    [...source.matchAll(/(?<![A-Z])([A-Z]{3})(?![A-Z])/giu)]
      .some((match) => currencyMinorUnits(match[1]) !== null) ||
    // Case-insensitive only for multi-letter symbols ("Ksh" for KSh): a short
    // one lower-cased is inside ordinary words ("users", "hours", "Sharma").
    Object.keys(CURRENCY_SYMBOL_CANDIDATES).some((symbol) => symbol.length >= 3
      ? source.toLowerCase().includes(symbol.toLowerCase()) : source.includes(symbol));
};

/**
 * Cheap evidence that a final money movement MAY have posted.
 *
 * The universal parser is deliberately broad and expensive (~0.7ms/call on the
 * 30k research corpus). Running it after every regional-parser miss made history
 * import spend most of its CPU proving ordinary bills/offers/service notices
 * were not postings. This gate is only a superset admission test: matching it
 * never imports anything; it merely earns the worldwide parser.
 *
 * Keep the verbs aligned with the universal language packs. A known worldwide
 * institution sender bypasses this vocabulary gate below, so an unfamiliar
 * bank phrasing from a supported institution still reaches the full parser.
 */
// Unicode-aware boundaries: `\b` treats an accented letter as a non-letter,
// so "effectué" and "payé" never matched and French alerts were dropped here.
const UNIVERSAL_POSTED_EVENT_HINT =
  /(?<![\p{L}\p{N}])(?:purchase|purchased|debit(?:ed)?|credit(?:ed)?|charged|charge\s+(?:of|made)|deducted|spent|paid|payment|received|refund(?:ed)?|reversal|withdraw(?:n|al)?|withdrew|made\s+an?|was\s+made|used\s+for|deposit(?:ed)?|transferr(?:ed|ing)|sent|realizad[oa]|efetuad[oa]|zrealizowana|consumo|realizaste|lastschrift|paiement|gerçekleşmiştir|gelmiştir|alışveriş\w*|havale|virement|reçu|pix|enviado|enviou|recebeu|recebido|transaksi|berhasil|kaartbetaling|voltooid|cash\s+(?:withdrawal|advance)|used\s+(?:for|at|on)|transaction|completed|processed|successful|successfully|approved|authori[sz]ed|settled|posted|débité|crédité|effectué|payé|payée|belastet|abgebucht|bezahlt|gutgeschrieben|cargado|pagado|abonado|addebitato|pagata|accreditato|afgeschreven|betaald|bijgeschreven)(?![\p{L}\p{N}])|(?:خصم|دفع|شراء|سحب|تحويل|ايداع|إيداع|استرداد|استرجاع|تمت|تم|ご利用|利用金額|消费|支付|승인|डेबिट|क्रेडिट)/iu;

// A small family of real bank field-list alerts has amount + instrument +
// merchant but no verb at all. The 30k Jev benchmark found one such rescued FAB
// family ("cards ... AED <amount> ... at/to ..."). Keep this narrow and only
// for a sender the mature regional router already recognises.
const UNIVERSAL_FIELD_LIST_HINT =
  /\bcards?\b[\s\S]{0,120}\bAED\b[^\d]{0,12}\d[\s\S]{0,120}\b(?:at|to)\b/iu;

const UNIVERSAL_POSTED_STEM_HINT =
  /(?<![\p{L}\p{N}])(?:realiz(?:aste|ó|o|ado|ada)|pag(?:aste|ó|o|ou|amento|amentos)|compra(?:ste)?|recib(?:iste|ido|ida)|recebeu|envi(?:aste|ó|o|ou)|transfiri(?:ó|o|ste)|abon(?:aron|ó|o)|retir(?:o|aste|ada|ado)|saque|giro|cargo|d[ée]bito|cr[ée]dito|tarifa|usted\s+envi|pr[ée]lev\p{L}*|retrait|achat|d[ée]p[ôo]t|envoy[ée]e?|erhalten|gutschrift|zahlungseingang|kartenzahlung|umsatz|buchung|transaktion|abbuchung|überweisung|ueberweisung|operazione|eseguit[oa]|bonifico|prelievo|versamento|accredito|betaling|k[öo]p|betal(?:t|te)|f[åa]tt|sendt|skickat|ins[äa]ttning|uttag|p[łl]atno[śs][ćc]|przelew\p{L}*|platba|p[řr][íi]choz[íi]|yap[ıi]l\p{L}*|harcama\p{L}*|g[öo]nderil\p{L}*|[öo]deme\p{L}*|gelmi[sş]\p{L}*|aktar[ıi]m\p{L}*|didebe?t\p{L}*|dikredit\p{L}*|dibayar\p{L}*|ditransfer|menerima|bayar|tarik\s+tunai|transfer\s+masuk|umetuma|kimetolewa|txn|amt|(?:credit|debit)\s+alert|thanh\s+to[áa]n|chuy[ểe]n\s+(?:kho[ảa]n|ti[ềe]n)|wusool|gesendet|abgehoben|bargeld\p{L}*|op[ée]ration|aceptada|recibo|n[óo]mina|pagato|ricevuto|gelukt|ontvangen|bijschrijving|otrzyma[łl]\p{L}*|wys[łl]a[łl]\p{L}*|wp[łl]yn\p{L}*|wyp[łl]at\p{L}*|i[sş]lem\p{L}*|[cç]ekil\p{L}*|bhej|αγορ[άα]|αν[άα]ληψη|π[ίι]στωση|χρ[έε]ωση|πληρωμ[ήη]|покупк\p{L}*|оплат\p{L}*|перевод\p{L}*|списани\p{L}*|зачислен\p{L}*|пополнени\p{L}*|поступлени\p{L}*|сняти\p{L}*|yat[ıi]r[ıi]l\p{L}*|maa[sş]\p{L}*)(?![\p{L}\p{N}])|(?:입금|출금|송금|보냈|결제|お引出し|入金|支払|受け取|利用|支出|收入|转账|轉入|轉帳|消費|消费|付款|簽賬|刷卡|薪資|工资|ถอน|โอน|ใช้จ่าย|เงินเข้า|รับโอน|जमा|استلام|إضافة|اضافة)|(?<![^\n])[ \t]*[£$€][ \t]?\d[\d,]*\.\d{2}[ \t]+at[ \t]+\p{L}/iu;
// Statement field-list codes ("DR Amt:18,450", "CR 5,000.00"); upper-case only,
// so the title "Dr." or the word "cr" never earns the parser.
const UNIVERSAL_FIELD_CODE_HINT = /(?<![A-Za-z])(?:DR|CR)(?![A-Za-z])/u;

// The booked headings the language packs read (alert-semantics.ts BOOKED_HEADING_*).
const UNIVERSAL_BOOKED_HEADING_HINT =
  /(?<![\p{L}\p{N}])(?:ingreso|abono|adeudo|retirada|levantamento|pr[ée]l[èe]vement|acquisto|addebito|kartenumsatz|zahlung|lastschrift|belastung|geldeingang|bargeldbehebung|pinbetaling|pasbetaling|afschrijving|incasso|geldopname|uznanie|obci[ąa][żz]enie|wp[łl]yw|κατ[άα]θεση|भुगतान)(?![\p{L}\p{N}])/iu;

export const shouldTryUniversalPosting = (source: string, sender: string): boolean =>
  hasUniversalInstitutionSender(sender) ||
  UNIVERSAL_BOOKED_HEADING_HINT.test(source) ||
  UNIVERSAL_POSTED_EVENT_HINT.test(source) ||
  UNIVERSAL_POSTED_STEM_HINT.test(source) ||
  UNIVERSAL_FIELD_CODE_HINT.test(source) ||
  (!!detectLaunchMarketFromSender(sender) && UNIVERSAL_FIELD_LIST_HINT.test(source)) ||
  // An exact Latin American bank template ("Te yapeó S/ 20", "DAVIVIENDA:
  // Compra . Aprobado(a)") carries none of the generic posting verbs.
  matchLatamTemplate(source, { sender }) !== null;

// Review eligibility needs financial-alert context, not merely a currency in
// a personal conversation. None of these words grants automatic import.
// "sent to SCB PK A/C ****9901" (money sent INTO a masked bank account) is a
// bank's own wording: it keeps that refused, direction-ambiguous alert in
// Review (best-effort-autopost.ts inboundSentToOwnAccount). Deliberately not
// every masked "A/c XX1234", which would widen Review worldwide: only one the
// text itself says was credited or debited ("Your A/C XXXXX543758 is credited
// with INR ..."), so a bank credit refused for its link footer from an unknown
// sender waits in Review instead of being dropped as unrecognised.
const GENERIC_BANK_CONTEXT = /\b(?:(?:credit|debit|covered|prepaid|charge)\s+card|card\s+(?:purchase|payment|ending|number|no\b)|(?:your|available|current)\s+(?:account|balance|credit)|bank\s+(?:alert|account|fee|transfer|statement|notification)|(?:minimum|total)\s+(?:amount\s+)?due|(?:account|a\/?c)\s+(?:ending|number|no\b)|(?:a\/c|acc(?:oun)?t)\.?\s*(?:no\.?\s*)?[*xX•·]{2,}\d{2,6}\s+(?:is\s+|has\s+been\s+|was\s+)?(?:credited|debited)|sent\s+to\s+(?:your\s+)?(?:[A-Za-z][A-Za-z&]{1,2}\s+){0,3}(?:a\/c|acc(?:oun)?t)\.?\s*(?:no\.?\s*)?[*xX•·]+\d{2,6}|iban|swift|sepa|upi|neft|imps|statement|paiement\s+par\s+carte|kartenzahlung|kontoauszug|compra\s+con\s+tarjeta|pagamento\s+con\s+carta|rekeningoverzicht)\b|بطاق[هة]|حساب|رصيد|كشف\s+حساب|فاتور[هة]/iu;

/**
 * Wording that says money reached the reader: "You have received", "credited
 * to", "refund"; Portuguese/Spanish "recebeu", "Pix recebido", "estorno",
 * "recibiste", "te envió", "abonado"; French "reçu", "crédité"; German
 * "gutgeschrieben"; Malay/Indonesian "diterima", "dikreditkan".
 */
const MONEY_ARRIVED_CLAIM =
  /(?<!\p{L})(?:you\s+have\s+received|you\s+received|received\s+(?:from|for)|(?:is|has\s+been|was)\s+credited|credited\s+(?:to|in|into|with)|deposited|refund(?:ed)?|recebeu|recebid[oa]|creditad[oa]|estorno|recibiste|recibid[oa]|te\s+(?:envi[óo]|ha\s+enviado)|yape[óo]|abonad[oa]|acreditad[oa]|reembolso|devoluci[óo]n|re[çc]u|cr[ée]dit[ée]e?|gutgeschrieben|diterima|dikreditkan)(?!\p{L})/iu;
/**
 * Wording that says money LEFT the reader: "You paid", "spent", "sent to",
 * "was debited", "withdrawal", "Cash Out"; Spanish/Portuguese "Pagaste",
 * "Enviaste", "Pix enviado", "compra", "saque", "retiro", "cargado"; French "débité";
 * German "abgebucht", "belastet"; Italian "addebitato"; Dutch "afgeschreven";
 * Arabic "تم الخصم", "تم الدفع", "تم السحب"; and the completed debits the
 * language packs post ("Vous avez envoyé", "Hai pagato", "gesendet",
 * "overgemaakt", "zapłaciłeś", "gönderilmiştir", "списание", "χρεώθηκε",
 * "डेबिट"), so a held one reaches Review instead of being dropped.
 * From no sender or an unverified one, a debit that names none of the
 * reader's own cards or accounts is not auto-added (unverified-sender); this
 * lets it wait in Review on the same evidence terms as a credit claim.
 */
const MONEY_LEFT_CLAIM =
  /(?<!\p{L})(?:you(?:\s+have|['’]ve)?\s+(?:paid|spent|sent|made)|(?:is|has\s+been|was|were)\s+(?:debited|charged|deducted|withdrawn|paid|sent)|debited|withdrawal|withdrawn|cash\s+out|(?:payment|purchase|transfer)\s+(?:of|made|successful)|(?:sent|paid)\s+to|pagaste|enviaste|realizaste|enviad[oa]|pagamento|compra|retiro|saque|cargad[oa]|d[ée]bit[ée]e?|abgebucht|belastet|addebitat[oa]|afgeschreven|envoy[ée]e?s?|gesendet|abgehoben|bezahlt|überwiesen|pagat[oa]|inviat[oa]|betaald|overgemaakt|zap[łl]aci[łl]\p{L}*|wys[łl]a[łl]\p{L}*|g[öo]nderil\p{L}*|[çc]ekil\p{L}*|списан\p{L}*|оплачен\p{L}*|переведен\p{L}*|χρε[ώω]θηκ\p{L}*|πληρ[ώω]θηκ\p{L}*|डेबिट|تم\s+(?:الخصم|خصم|الدفع|دفع|السحب|سحب|التحويل|تحويل))(?!\p{L})/iu;
/**
 * Something only a bank or wallet writes beside such a claim: a bank name
 * ("Swedbank", "Citibank"), a wallet,
 * account or rail word ("M-PESA", "Pix", "SPEI", "UPI", "Zelle", "Interac"),
 * a balance, a reference or transaction id, or an upper-case transaction code
 * ("QX81TR4KLM"). A chat ("you received Ksh 2,000 from me?") has none.
 */
const MONEY_CLAIM_EVIDENCE =
  /(?<!\p{L})(?:\p{L}*bank|banco|banque|wallet|carteira|billetera|account|acct|a\/c|conta|cuenta|compte|konto|rekening|balance|bal|avl|saldo|solde|ref(?:erence)?|txn|trx|tid|transaction|transfer|transferencia|transfer[êe]ncia|virement|[ée]-?transfer|pix|spei|aani|sarie|yape|plin|nequi|daviplata|m-?pesa|mpesa|upi|imps|neft|rtgs|zelle|interac|gcash|maya|paytm|jazzcash|easypaisa|momo|airtel\s+money)(?!\p{L})/iu;
const TRANSACTION_CODE = /\b(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{8,12}\b/u;
/** Stands for the app that wrote a notice, where the phone does not say which one it was. */
export const AN_APP = 'Banking app';
/** Explicit first-person chat cannot become an issuer alert through a money verb. */
export const hasPersonalMessagePrefix = (source: string, sender = ''): boolean => {
  const text = source.replace(/^\s*Dear\s+Customer[,!:]\s*/iu, '');
  if (hasExplicitPersonalMoneyClaim(text)) return true;
  // Elliptical chats omit "I" and may start with a casual filler. Explicit
  // personal wording stays refused even if a sender label names a bank.
  if (!/^\s*(?:(?:hi|hey|hello|lol|ok|just|so)\b[\s,!:]*)*(?:paid|spent|received)\b/iu.test(text)) return false;
  if (/\b(?:my\s+(?:account|card)|from\s+(?:me|you)|lol|remind\s+me)\b/iu.test(text)) return true;
  // A named issuer's courtesy footer is not personal chat. Keep other uses of
  // "thanks" personal, including on named senders, and keep absent senders strict.
  const personalThanks = isUnaccountableLaunchSender(sender)
    ? /\bthanks\b/iu : /\bthanks\b(?!\s+for\s+(?:banking|choosing)\b)/iu;
  if (personalThanks.test(text)) return true;
  const lacksBankEvidence = !GENERIC_BANK_CONTEXT.test(text) &&
    !MONEY_CLAIM_EVIDENCE.test(text) && !TRANSACTION_CODE.test(text);
  return lacksBankEvidence && (/\b(?:for\s+(?:lunch|dinner|breakfast|the\s+taxi)|on\s+groceries\s+today)\b/iu.test(text) ||
    isUnaccountableLaunchSender(sender));
};

// Only a leading principal-money claim is checked here. A posted purchase
// must survive a separate negated fee, balance update or bank-security footer.
const NEGATED_PRINCIPAL_MOVEMENT_RE = /^\s*(?:Dear\s+Customer[,!:]\s*)?((?:[A-Z]{3}|\p{Sc})\s*\d[\d,.]*)\s+(?:(?:has|have)\s+not\s+been|hasn['’]t\s+been|(?:was|were|is|are)\s+not|(?:was|were|is|are)n['’]t)\s+(?:transferred|debited|credited|deducted|charged|withdrawn|paid|deposited|refunded)\b/iu;
const hasNegatedPrincipalMovement = (source: string): boolean => {
  const match = NEGATED_PRINCIPAL_MOVEMENT_RE.exec(source);
  return !!match && hasBankAlertMoneyHint(match[1]);
};

/**
 * First- and second-person chat: the writer says THEY sent it, or asks
 * whether it arrived. A bank never writes "from me" or "did you get it".
 */
const PERSONAL_CHAT =
  /\b(?:from\s+me|i\s+(?:have\s+|'ve\s+|just\s+)?(?:sent|deposited|transferred|paid|refunded)|sent\s+it|did\s+(?:you|u)\s+(?:get|receive)|have\s+(?:you|u)\s+(?:got|received)|te\s+mandei|ukipata|nimekutumia)\b/iu;

// South African bank layouts can use a bare rand symbol plus a masked account
// field. This admits Review context only; the money reader still has to prove
// the actual principal, and it never supplies the destination's ownership.
const hasNativeCurrencyAccountContext = (source: string): boolean =>
  getActiveCountry() === 'ZA' && ZA_RAND_HINT.test(source) &&
  /\b(?:a\/c|acct?|account)\s*(?:ending(?:\s+in)?\s*|[.*x•·]{2,})\d{4,12}\b/iu.test(source) &&
  /(?<![\p{L}\p{N}])R\s?\d[\d,.]{0,20}\s+(?:(?:has\s+been|was)\s+)?(?:paid|debited|credited|deposited|received)\b/iu.test(source) &&
  !PERSONAL_CHAT.test(source) && !hasNonCompletedWording(source, null, '') &&
  !hasLinkFromUnregisteredSender(source, '');

export const hasGenericBankAlertContext = (source: string, sender = ''): boolean => {
  // Normalize shaped Arabic letters with the same length-preserving contract
  // as field extraction. This admits an alert to Review, not to posting.
  const text = /[\uFB50-\uFDFF\uFE70-\uFEFF]/u.test(source) ? normalizeAlertText(source) : source;
  if (GENERIC_BANK_CONTEXT.test(text) || detectLaunchMarketFromSender(sender) !== null ||
      hasUniversalInstitutionSender(sender)) return true;
  const accountFieldList = /^\s*(?:debit|credit)\s*!?\s*\r?\n/iu.test(text) &&
    /(?:^|\n)\s*(?:acct|acc|account|a\/?c)\s*:/iu.test(text) &&
    /(?:^|\n)\s*(?:amt|amount)\s*:/iu.test(text) && hasBankAlertMoneyHint(text);
  // Public Tanzanian receipt layouts pair their literal unit with principal,
  // balance and receipt identity. A bare wallet word or price is insufficient.
  // Their settlement status is still decided by the universal status guards.
  const walletReceipt = /(?<![\p{L}\p{N}])TSh\s*\d/iu.test(text) &&
    /\b(?:balance|bal\s*:)/iu.test(text) &&
    /\b(?:txn\s*id|transaction\s*id|receipt(?:\s*(?:no|number))?|ref(?:erence)?|id)\s*[:#]/iu.test(text) &&
    /\b(?:amount|txn\s+amt|you\s+have\s+received|cash\s+out\s+of)\b/iu.test(text) && !PERSONAL_CHAT.test(text);
  return accountFieldList || walletReceipt || hasNativeCurrencyAccountContext(text);
};

// Real iPhone History loses the sender for the owner's "Your Cr.Card ... was
// used for" alerts. The abbreviated card noun misses GENERIC_BANK_CONTEXT.
// Admit only this completed own-card shape to the reader below, then require
// explicit purchase facts. This is not bank, country or auto-post evidence.
// A visible last-four may be masked or bare; a full/grouped card number fails.
const SENDERLESS_USED_CARD_HINT = /^\s*your\s+(?:cr\.\s*)?card\s+(?:[*xX•·]{1,24}\s*)?(\d{4})(?![\p{L}\p{N}]|[ \t-]+\d)[ \t]+(?:was|has[ \t]+been)[ \t]+used[ \t]+for\b/iu;

/** The payer of a bare receipt, never the reader's own account or card. */
const NAMED_RECEIPT_PAYER = /(?<![\p{L}])من\s+(?!(?:ال)?(?:حساب|بطاق|رصيد|محفظ))\p{L}|\bfrom\s+(?!(?:your|my|the|a|an)\b)\p{L}/iu;
// A masked tail or a local posting heading may warrant reading a senderless
// receipt. Do not make either one generic bank context: that would also change
// the trust policy for automatic imports. Exclude requests and challenges
// before trying this additional, review-only path.
function mayBeStructuredReceipt(input: string): boolean {
  if (input.length > 4096) return false;
  const source = /[！-～]/u.test(input) ? normalizeAlertText(input) : input;
  const masks = receiptMaskCount(source);
  if (masks > 1 || (!masks && !PACK_BOOKED_HEADING.test(source))) return false;
  return hasBankAlertMoneyHint(source) && !PERSONAL_CHAT.test(source) &&
    !/[?؟？]|(?:https?:\/\/|www\.)|\b(?:send|pay|buy|apply|claim)\s+now\b/iu.test(source) && !PACK_UNSETTLED_WORDING.test(source) &&
    !nonPostingReason(source) && !moneyNoticeKind(source) && !isNotAutoPostableMoney(source) &&
    !hasNonCompletedWording(source, null, '') && !hasLinkFromUnregisteredSender(source, '');
}

function structuredReceiptReview(source: string, event: UniversalBankEvent): UniversalBankEvent | null {
  const value = event.amount.value;
  if (event.decision !== 'review' || event.amount.evidence !== 'explicit' || !value ||
    !/^-?[1-9]\d{0,15}$/u.test(value.minorUnits) || !Number.isSafeInteger(Number(value.minorUnits)) ||
    event.amount.spans.length !== 1 || event.instrument.evidence === 'ambiguous' ||
    event.issues.includes('multiple-event-adapter-required') || event.issues.includes('direction-conflict')) return null;
  const side = signedReceiptSide(normalizeAlertText(source), event);
  if (side) {
    // Confirmation consumes a positive magnitude plus a direction. The signed
    // source observation and its offsets are still available for inspection.
    const magnitude = { ...value, minorUnits: value.minorUnits.replace(/^-/, '') };
    return { ...event, direction: side, amount: { ...event.amount, value: magnitude },
      issues: event.issues.filter(issue => issue !== 'direction-unresolved') };
  }
  // The language reader has already resolved a direction and a single
  // principal. A heading without a completed verb needs independent bank
  // evidence, and always waits for confirmation.
  if (event.status !== 'posted' ||
    !['purchase', 'cash-withdrawal', 'transfer', 'refund', 'utility', 'fee'].includes(event.family) ||
    !event.observations.every(({ role }) => ['transaction', 'balance', 'credit-limit'].includes(role)) ||
    event.observations.filter(({ role }) => role === 'transaction').length !== 1 ||
    value.minorUnits.startsWith('-')) return null;
  if (event.direction !== 'debit' && event.direction !== 'credit') return null;
  if (ambiguousReceiptSide(source, event) || /\bfatura\b/iu.test(source)) return null;
  const ownInstrument = namesReaderInstrument(source, event.direction, event.instrument.value?.last4);
  if (!ownInstrument || !(receiptMaskCount(source) || event.issues.includes('booked-heading-only'))) return null;
  // Keep this question open to the same learned-format and confirmation
  // paths as an unrecognized text. A heading cannot establish settlement.
  return { ...event, status: 'unknown' };
}

/**
 * Where an alert was read, when the phone itself names who wrote it: an
 * installed app's notification, or a payment wallet's, which reports a
 * completed tap. A text message carries only a sender anyone may borrow.
 */
export interface AlertChannel {
  kind: 'app' | 'wallet';
  /** The notification's title, when it is not the app's own name. */
  title?: string;
  /** The title, when it is: "Barclays" over "£12.30 paid to TESCO STORES". No shop stands in it, and it may be left out of the text. */
  own?: string;
  /** The line above an iPhone's notice, where it is read with the text and tells of no shop. */
  heading?: string;
}

/** What the worldwide reader (world-alert-event.ts) needs: where the bank or the person is, and the ledger's money. */
const BROKER = /robin\s?hood|trade\s?republic|groww|etoro|fidelity|schwab|scalable|acorns|webull|zerodha|upstox|(?<!\p{L})xp(?!\p{L})|invest|trading|broker|stocks?(?!\p{L})|securities|证券|證券|証券|증권/iu;
/** "Discover Alert: 2211: A $64.00 credit …". */
const ITS_ALERT = /\s+(?:(?:credit\s+)?card\s+|bank\s+|account\s+)?alerts?$/iu;
/** "AMEX: Thank you! …", "Discover\nWe received …": the bank's name the text opens with, where no sender says it. */
const OPENS_WITH = /^\s*(?:[-*•]\s*)?([^\n:]{2,28}?)(?::\s|\n)/u;
const worldContext = (country: string | null, routedMarket: string | null, ledgerCurrency: string | null, observedAt: number | undefined, channel?: AlertChannel, app = '', foreignBank = false, paysWithIt = false): WorldEventContext => ({
  issuer: (source: string) => (app !== AN_APP && namesFinanceSender(app)) || [channel?.own, channel?.title, OPENS_WITH.exec(source)?.[1]?.replace(ITS_ALERT, '')].some((name) => !!name && financeName(name) !== null),
  ...(app && app !== AN_APP ? { writer: app } : {}),
  bank: (name: string) => financeName(name) !== null,
  country: worldCountry(routedMarket ?? country, ledgerCurrency), ledgerCurrency, ...(channel ? { [channel.kind]: true, title: channel.title, own: channel.own } : {}), ...messageDayContext(observedAt),
  ...(foreignBank || worldCountry(country, null) === null ? { openSign: true } : {}),
  // "Tesla $245.10" in a broker's app is a share price, and an app that is not named may be one, unless it counts what the reader spent.
  ...(channel?.kind === 'app' && app && (app !== AN_APP || paysWithIt) && !BROKER.test(app) ? { known: (name: string) => isBrandName(name, worldCountry(routedMarket ?? country, ledgerCurrency)) } : {}),
});
/** A notice's title or first line that is a plain name and says nothing of a payment: "Tesco", "Sam", "Daily Mail". */
export const isNameAboveNotice = (notice: string, title: string): boolean =>
  worldTitleIsName(notice, title, worldContext(getActiveCountry(), null, pinnedLedgerCurrencyCode(), undefined, { kind: 'app', title }));
/** "Sam" over "I paid £20 at Tesco": what somebody writes in the app's own chat is no notice of a payment. */
export const isChatMessage = (title: string | null | undefined, text: string): boolean => !!title && speaksAsI(text) && isNameAboveNotice(`${title} ${text}`, title);
/** Whether such a notice, read with its heading, is one to ask about. */
export const isDoubtedUnderHeading = (notice: string, title: string): boolean => {
  const context = worldContext(getActiveCountry(), null, pinnedLedgerCurrencyCode(), undefined, { kind: 'app', title });
  return worldDoubtsNotice(notice, context) || worldHeadingHoldsBack(notice, title, context);
};
/** What a notice says without the town behind "in", where its heading is the shop and the text names only that town. */
export const noticeWithoutTown = (title: string, text: string, name: string): string | null => withoutTownBehind(title, text, name, getActiveCountry() ?? '');
/** The worldwide reader disagrees with an event another reader would add: whether it happened, or which way it went. */
export const isContradictedAlert = (source: string, event: UniversalBankEvent, market: string | null, observedAt?: number, booked: UniversalMoney | null = null): boolean => {
  const context = worldContext(getActiveCountry(), market, pinnedLedgerCurrencyCode(), observedAt);
  return worldContradicts(source, event, context) || worldReadsOtherMoney(source, event, context, booked);
};
/** Codes, declines, holds and credits the first reader refused outright; the worldwide reader never reopens them. */
const REFUSED_OUTRIGHT = new Set(['authentication-not-posting', 'authentication-or-otp', 'failed-not-posting', 'pending-not-posting',
  'unsettled-credit-not-posting', 'supplementary-reversal-info']);
const refusedOutright = (event: UniversalBankEvent): boolean =>
  event.status === 'failed' || event.family === 'authentication' || event.issues.some((issue) => REFUSED_OUTRIGHT.has(issue));
/** The message as the wording guards should read it once the worldwide reader has found one finished payment in it. */
const plainWording = (source: string, sender: string, payment: UniversalBankEvent | null, world: WorldEventContext, review = false): string => payment
  ? settledWording(source, sender, worldReading(source, world), { country: world.country, counterparty: payment.merchant.spans, review, trusted: world.app || world.wallet ? 'app' : namesFinanceSender(sender) ? 'name' : null }) : source;
/** A refusal stands unless it rests only on words that finished payment explains: "PIN purchase", "OTP Bank", "never share your OTP". */
const staysRefused = (event: UniversalBankEvent, source: string, plain: string, sender: string, told?: UniversalBankEvent): boolean => {
  // "A/c XX2211 debited by Rs.640.00 … and A/c XX3322 credited", "£120 cash paid in … You can pay in £880 more this month":
  // only money still to come in was refused, and the payment that was read is another one.
  if (told?.status === 'posted' && event.status !== 'failed' && event.family !== 'authentication' && !event.issues.some((issue) => REFUSED_OUTRIGHT.has(issue) && issue !== 'unsettled-credit-not-posting') &&
    told.direction === 'debit' && event.issues.includes('unsettled-credit-not-posting')) return false;
  if (!refusedOutright(event) || plain === source) return refusedOutright(event);
  try { return refusedOutright(inspectUniversalBankEvent(plain, { sender })); } catch { return true; }
};
/**
 * "Refund of KES 456.00 from NAIVAS" in the bank's own app: the older reader waits for "credited" beside a refund. Here
 * the line holds nothing else, so no word says that the money is still on its way.
 */
const isPlainAppRefund = (first: UniversalBankEvent, second: UniversalBankEvent, source: string, world: WorldEventContext): boolean => {
  if (world.country === 'AE' || world.country === 'SA' || second.family !== 'refund' || second.direction !== 'credit' || second.merchant.value === null) return false;
  if (first.status === 'failed' || first.family === 'authentication' || first.issues.some((issue) => REFUSED_OUTRIGHT.has(issue) && issue !== 'unsettled-credit-not-posting')) return false;
  const told = worldReading(source, world);
  // "Refund of QAR 64.00 from … to card **2211, limit left QAR 1,200.00": a text has to show the card, and what is left.
  return told?.status === 'posted' && !told.unread && (!!world.app || (told.tail !== null && told.balance !== null));
};
/** One stated amount and the side it moved: all a person needs to confirm it. */
const readsWhole = (event: UniversalBankEvent): boolean =>
  event.amount.evidence === 'explicit' && event.amount.value !== null && (event.direction === 'debit' || event.direction === 'credit');

const MONEY_FIGURE = /[0-9٠-٩]+[.,٫][0-9٠-٩]{2}(?![0-9٠-٩])/gu;
/** "140,000", "14,76", "550.65": a figure printed the way sums are. */
const PLAIN_SUM = /(?<![\p{Nd}.,])\p{Nd}{1,3}(?:[.,٬]\p{Nd}{3})+(?![.,]?\p{Nd})|\p{Nd}[.,٫]\p{Nd}{2}(?![.,]?\p{Nd})/u;
/** Tense, negation and doubt, in English and Arabic: words that make "a payment of 50" something other than a payment made. */
const CARRIES_DOUBT = /\b(?:will|would|shall|may|might|can|could|should|must|cannot|not|never|no(?!\s?[.:#*]|\s\d)|if|unless|until|once|when|before|pending|request\p{L}*|schedul\p{L}*|attempt\p{L}*|tried|try|fail\p{L}*|declin\p{L}*|reject\p{L}*|cancel\p{L}*|revers\p{L}*|refund\p{L}*|return\p{L}*|due|to\s+be|about\s+to|going\s+to|initiated|process\p{L}*|authori[sz]\p{L}*|pre-?auth\p{L}*|hold|held|blocked|reserved)\b|n['’]t\b|(?<![ء-ي])(?:لم|لن|لا|لما|[إا]ذا|لو|سوف|قد|يمكن|س[يتن][ء-ي]{2,}|محاول[ء-ي]*|طلب[ء-ي]*|معلق[ء-ي]*|مرفوض[ء-ي]*|رفض|[إا]لغاء|فشل[ء-ي]*)(?![ء-ي])/iu;
/** "Jyske Bank", "PayPal": a sender name or app label that says it is a bank or a wallet. */
const namesFinanceSender = (sender: string): boolean => /\p{L}/u.test(sender) && (hasUniversalInstitutionSender(sender) || financeName(sender) !== null);
/** A text under a bank's or a wallet's own name, or from a number code whose text names the bank it speaks for. */
const isListedSender = (sender: string, source: string, world: WorldEventContext): boolean => {
  const name = sender.trim();
  return namesFinanceSender(name) || (/^\d{3,6}$/.test(name) ? !!world.issuer?.(source) || opensWithABank(source) : isFinanceTextSender(name, source));
};
/** "Thanks, Three", "Thank you for recharging your Jio number", "for parking at 12345": whoever writes this sold something. */
const SELLER_SIGNS = /(?<!\p{L})(?:thanks|thank you|merci|danke|gracias|obrigad[oa]|grazie)[,!\s]+(?:from\s+)?(\p{Lu}[\p{L}\d&'’ .-]{1,24})\s*$/iu;
/** "Your $12.40 charge at BLUE DOOR BOOKS was authorized", "Recibiste un pago móvil", from a short code: the words of the one who holds the account. */
const TELLS_OF_A_CHARGE = /\byour\s+\p{Sc}?\s?\d[\d.,]*\s+(?:charge|transaction|purchase)\s+(?:to|at|with)\s+\p{Lu}[^\n]{1,40}?\s+(?:was|has\s+been)\s+(?:authori[sz]ed|approved)\b|^\s*recibi(?:ste|[óo])\s+un\s+pago\s?m[óo]vil/iu;
/** "You received EGP 640.00 … on your card ***2211": money sent to the card, which only the one who issued it tells of. */
const INTO_YOUR_CARD = /(?<!\p{L})you\s+(?:have\s+)?received\s(?:[^.!?]|\.(?=\S))*?\s(?:to|on|in|into)\s+your\s+(?:\p{L}+\s+){0,2}card\s(?:\p{L}+\s+){0,3}[*•xX.]*\d{3,}/iu;
const SOLD = /(?<!\p{L})(?:thank(?:s| you) for (?:recharging|shopping|riding|parking|your (?:order|purchase|top-?up|recharge|visit|custom))|for your top-?up|for parking (?:at|in)|for meter)(?!\p{L})/iu;
/**
 * A shop's or a biller's own text: "T-Mobile: your payment of $70.00 was processed on card ending 1234". The reader's bank tells
 * of the same payment, so from a text message it waits in Review. A name that is a shop and a bank ("Rakuten") speaks as the
 * bank when the money was `paid` to somebody else: "charged 3,200円 at LAWSON".
 */
const sellerSpeaks = (source: string, sender: string, country: string | null, paid: string | null): boolean => {
  if (namesFinanceSender(sender) || INTO_YOUR_CARD.test(source)) return false;
  // "VK-BESCOM": how carriers in India dress a sender's name. "【楽天カード】…": a shop's group whose card company writes.
  const names = [sender.replace(/^[A-Z]{2}-|-[A-Z]$/g, ''), /^\s*([^\n:]{2,24}):\s+(?=[\p{L}\p{Sc}])/u.exec(source)?.[1] ?? '', /^\s*[【\[（(〔]([^】\]）)〕\n]{2,24})[】\]）)〕]/u.exec(source)?.[1] ?? '', SELLER_SIGNS.exec(source)?.[1] ?? ''].map((name) => name.trim()).filter(Boolean);
  const letters = (name: string): string => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const elsewhere = paid !== null && matchBrandCategory(paid, country) !== null &&
    !names.some((name) => letters(name) !== '' && (letters(paid).includes(letters(name)) || letters(name).includes(letters(paid))));
  return !names.some((name) => financeName(name) !== null) && (SOLD.test(source) || (!elsewhere && names.some((name) => isBrandName(name, country ?? undefined))));
};
/** The bank a message for Review names, by its sender or in its own words: a Chase dollar is a US dollar for a reader in Canada too. */
let named: { key: string; route: AlertMarketRoute } | null = null;
const namedRoute = (source: string, sender: string): AlertMarketRoute => {
  const country = getActiveCountry(); const ledger = pinnedLedgerCurrencyCode();
  const key = JSON.stringify([source, sender, country, ledger]);
  if (named?.key !== key) named = { key, route: routeAlertMarket({ source, sender, ...homeBanking(country, ledger) }) };
  return named.route;
};
/** The worldwide reader's context for Review, where no session has routed the message. */
const reviewContext = (source: string, sender: string, market: string | null | undefined): WorldEventContext => {
  const route = namedRoute(source, sender);
  return worldContext(getActiveCountry(), (route.decision === 'single' ? route.market : null) ?? market ?? null, pinnedLedgerCurrencyCode(), undefined, undefined, '', !market && route.foreignBank);
};
/** The worldwide reader's payment for Review, when the text itself shows it came from a bank or wallet. */
const worldEventForReview = (source: string, sender: string, market: string | null | undefined, referenceDay: string | undefined): UniversalBankEvent | null => {
  // Most of an inbox is talk. Finding out which bank wrote costs far more than seeing that no money is named.
  if (!mayHoldWorldMoney(source, worldCountry(getActiveCountry(), pinnedLedgerCurrencyCode())) && !hasBankAlertMoneyHint(source) &&
    !(/\p{Nd}/u.test(source) && hasUniversalInstitutionSender(sender))) return null;
  const world: WorldEventContext = { ...reviewContext(source, sender, market), referenceDay };
  if (!mayHoldWorldMoney(source, world.country) || hasPersonalMessagePrefix(source, sender) || hasNegatedPrincipalMovement(source) ||
    isUnpostedCardBalanceClaim(source) || moneyNoticeKind(source)) return null;
  const event = worldMovement(source, world);
  // "Bancolombia: Compra por …", "mBank: …": the bank opens its alert with its own name.
  const heading = /^\s*(\p{L}[\p{L}\d &.'-]{2,28}?)\s?:\s/u.exec(source)?.[1] ?? '';
  if (!event || !(worldNamesBank(source, world) || hasGenericBankAlertContext(source, sender) || namesFinanceSender(sender) || namesFinanceSender(heading) ||
    (event.family === 'transfer' && ((/^\d{3,6}$/.test(sender.trim()) && worldQuotesReference(source, world)) ||
      // "حوالة واردة / بـ:64 رس / من:… / في:11/10/26 21:47" on an iPhone, where no sender is known: laid out as a bank's own receipt.
      isReceiptLayout(source))))) return null;
  const plain = plainWording(source, sender, event, world, true);
  if (isNotAutoPostableMoney(plain) || hasLinkFromUnregisteredSender(plain, sender) || nonPostingReason(plain) === 'security-challenge') return null;
  // The older guards know tense, negation and doubt in English and Arabic ("was never charged", "may be made"). Where no
  // word of the message carries any, a heading above its amount ("Outward transfer / Amount: 90.12") is not unfinished.
  return event.amount.spans.some((span) => hasNegatedPrincipalAssertion(source, span) ||
    (event.direction !== 'credit' && isIncompletePrincipal(plain, span, CARRIES_DOUBT.test(plain)))) ? null : event;
};

/**
 * The same event with the side the words beside its amount give, when the older word lists read it the other way:
 * "£20.00 was sent to you by Alex" is not spending. In the UAE and Saudi Arabia their own grammar decides.
 */
export const withToldSide = (event: UniversalBankEvent, source: string, sender: string, market?: string | null, referenceDay?: string): UniversalBankEvent => {
  if (detectLaunchMarketFromAlert(source, sender)) return event;
  // "USD 100.00 was debited from your account and credited to the beneficiary": it names a side and says itself that it is
  // not sure. The other reader's, when it has one, is the better suggestion.
  if (readsWhole(event) && (event.issues.includes('direction-unresolved') || event.issues.includes('direction-conflict'))) {
    const read = worldEventForReview(source, sender, market, referenceDay);
    if (read && readsWhole(read) && read.direction !== event.direction) return read;
  }
  const world = reviewContext(source, sender, market);
  // "Stornirano plaćanje karticom … -850.00 RSD", "تم إلغاء الشراء بمبلغ …": the older reader hears that the payment is off, and not that its money is back.
  if (refusedOutright(event) && !worldReading(source, world)?.why.includes('paid-back')) return event;
  return worldOverrules(source, event.direction, world)
    // Without a word of the bank it came from, the side is the person's to tell.
    ? worldEventForReview(source, sender, market, referenceDay) ?? { ...event, direction: 'unknown', family: 'unknown', merchant: missingUniversalField() } : event;
};

/**
 * The message as the refusal rules should read it when it reports a finished
 * payment: without its own bank's link or a "never share your PIN" footer, so
 * neither drops it before Review. null when the worldwide reader finds none.
 */
export const settledPaymentForReview = (source: string, sender: string): string | null => {
  const payment = worldEventForReview(source, sender, null, undefined);
  return payment && plainWording(source, sender, { ...payment, merchant: missingUniversalField() },
    reviewContext(source, sender, null), true);
};

const NOTHING_PAID: ReadonlySet<string> = new Set(['promo', 'future', 'due', 'request', 'code', 'failed']);
/**
 * "You spent £342.00 this month with card ending 1234" adds up payments that each had their own alert; "Split your $45.00
 * purchase into 4", "Your $45.00 order has shipped" and "Rate your $45.00 purchase" talk about one, and "£1 = €1.15" about
 * none. Nothing to add or ask.
 */
export const isToldElsewhere = (source: string, sender = '', observedAt?: number): boolean => {
  const world = worldContext(getActiveCountry(), null, pinnedLedgerCurrencyCode(), observedAt);
  const reading = worldReading(source, world);
  if (!reading) return quotesOnlyARate(source, world);
  if (reading.why.some((word) => word === 'tally' || word === 'aside')) {
    // "في حالة موافقة التاجر، تم استرداد مبلغ …": what a UAE or Saudi bank says of a refund that hangs on somebody's word stays a question.
    return !(reading.family === 'refund' && reading.status === 'informational' && !reading.why.includes('tally') && detectLaunchMarketFromAlert(source, sender));
  }
  // Only a balance, or a limit that was changed. In the UAE and Saudi Arabia Review keeps listing it as a balance update.
  if (reading.why.includes('still')) return !detectLaunchMarketFromAlert(source, sender);
  // A card line still "pending" may be the only word of the payment; one with its day still to come is told again.
  // "Sua fatura fechou em R$ 1.234,56", "Savings goal reached: £500.00": a notice of something else, with no word that money moved.
  const notice = reading.status === 'informational' && reading.why.includes('notice') && !reading.marks.some(({ meaning }) => 'dcZKG'.includes(meaning));
  if (!(notice || NOTHING_PAID.has(reading.status) || reading.status === 'pending') || reading.balance || reading.principal?.sign || detectLaunchMarketFromAlert(source, sender)) return false;
  if (reading.why.includes('also-done')) return false;
  // "Get $50.00 at Nike", "Confirm your purchase of …": the words say that nothing was paid, and no card, account, day or time says
  // that the bank booked it. "Was declined" says it beside the card too, and so does "will be taken from account *1234 on 5 December".
  // Without that day, "85,00 EUR werden von Ihrem Konto *1234 abgebucht" may be the only word of the payment.
  return reading.status === 'failed' || (reading.status !== 'pending' && !reading.tail && !reading.dated) || ((reading.status === 'future' || reading.status === 'pending') && dayStillToCome(source, reading, world.referenceDay, { order: dateOrderForCountry(getActiveCountry()) }));
};

/**
 * "You spent £12.40 at Tesco. Your pot transfer failed.": the message with only the payment that was made, for Review to ask
 * about whatever the other sentence says. The UAE and Saudi grammar has its own rules for a second story.
 */
export const paymentToldAlone = (source: string, sender: string, market?: string | null): string | null =>
  /^(?:AED|SAR)$/.test(pinnedLedgerCurrencyCode() ?? '') || detectLaunchMarketFromSender(sender) ? null : worldWithoutTheOthers(source, reviewContext(source, sender, market));

/**
 * Generic evidence augments misses in every country; it is always review-only.
 * The older word lists come first and keep their refusals; what they leave
 * open or do not recognise is read in the words of every other language.
 * `market` is passed only for an alert routed to a Gulf neighbour, so its own
 * currency spellings (KD, ر.ع …) and three-decimal figures fill the amount.
 */
export const inspectGenericBankEventForReview = (
  source: string,
  sender = '',
  market?: string | null,
  sourceContext?: UniversalParseContext,
  /** The regional grammar has already read this alert as money that came in. */
  readAsIncome = false,
  /** When the message arrived, to tell a day still to come. */
  observedAt?: number,
): UniversalBankEvent | null => {
  const alone = paymentToldAlone(source, sender, market);
  if (alone) {
    const asked = inspectGenericBankEventForReview(alone, sender, market, sourceContext, readAsIncome, observedAt);
    if (asked) return { ...asked, decision: 'review' };
  }
  if (isOffer(source) || isToldElsewhere(source, sender, observedAt)) return null;
  const event = inspectListedWordsForReview(source, sender, market, sourceContext);
  // "حوالة واردة / المبلغ: 500 ريال / من: احمد": what a UAE or Saudi alert already gave the ledger is asked about only when
  // the older word lists ask. A reader that merely understands it too is no reason to take it out of the ledger.
  if (readAsIncome && detectLaunchMarketFromAlert(source, sender)) return event;
  const world = reviewContext(source, sender, market);
  // "VISA ••4588 | -EUR 25.10 … Il tuo codice: 123456": a signed line is not enough beside a one-time code in any language.
  if (event?.status === 'unknown' && worldRefusal(source, world) === 'code' && !detectLaunchMarketFromAlert(source, sender)) return null;
  if (event && readsWhole(event)) {
    return unsigned(withToldSide(event, source, sender, market ?? sourceContext?.market, sourceContext?.referenceDay));
  }
  // A statement known by its due date or minimum is not a payment whose amount is missing.
  if (event?.family === 'statement' && event.status === 'informational' && worldReading(source, world)?.status !== 'posted' &&
    [event.minimumDue, event.dueDate, event.statementTotal].some(({ evidence }) => evidence !== 'missing')) return event;
  // A refund told beside other amounts: what the UAE and Saudi rules say about their own banks' alerts stands.
  if (mentionsRefund(source) && (source.match(MONEY_FIGURE) ?? []).length > 1 && detectLaunchMarketFromAlert(source, sender)) return event;
  const read = worldEventForReview(source, sender, market ?? sourceContext?.market, sourceContext?.referenceDay);
  if (!event || !read) return read ?? event;
  if (BARE_RECEIPT.test(source) && !worldNamesBank(source, world) && detectLaunchMarketFromAlert(source, sender)) return withKnownMoney(event, read);
  return staysRefused(event, source, plainWording(source, sender, read, world, true), sender) ? withKnownMoney(event, read) : read;
};

/** "تصحيح سحب نقدي", "استرداد شراء الإنترنت", "تم شحن محفظتك", "تمت إضافة 200.00 ريال إلى محفظتك من بطاقة مدى": money that came to the reader. */
const SAYS_MONEY_CAME = new RegExp([
  String.raw`(?<!\p{L})(?:تصحيح|[إا]سترداد|[إا]سترجاع|[إا]رجاع|عكس|[إا]لغاء)\s+(?:(?:عملية|مبلغ)\s+)?(?:سحب|شراء|مشتريات)`,
  String.raw`(?<!\p{L})[إا]عاد[ةه]\s+مبلغ(?!\p{L})`,
  // "عكس عملية نقاط بيع", "رد مبلغ عملية شراء", and "رد مبلغ" as the heading of the receipt.
  String.raw`(?<!\p{L})(?:تصحيح|[إا]سترداد|[إا]سترجاع|[إا]رجاع|عكس|[إا]لغاء|رد)\s+(?:(?:عملي[ةه]|مبلغ|قيم[ةه])\s+){0,2}(?:سحب|شراء|مشتريات|نقاط\s+(?:ال)?بيع)`,
  String.raw`^\P{L}*رد\s+(?:ال)?مبلغ(?!\p{L})`,
  String.raw`(?<!\p{L})مشتريات\s+مرتجع[ةه](?!\p{L})`,
  // "Credit / Account XXXX0221 / AED 15,000.00", "CREDIT: AED 15,000.00 to A/C …", "Credit Alert": the first word says it. A card's name begins the same way.
  String.raw`^\s*(?:transfer\s+)?credit(?:\s+(?:alert|advice|notification))?\s*(?::|\n|\s(?=(?:to\s+)?(?:account|acct|a\/c)(?!\p{L})))`,
  String.raw`(?<!\p{L})شحن\s+محفظت`,
  String.raw`(?<!\p{L})تمت?\s+[إا]ضاف[ةه]\s[^\n]{0,60}\s[إا]ل[ىي]\s+محفظتك(?!\p{L})`,
  // "Your CITY RIDE purchase was decreased by AED 4.00"
  String.raw`(?<!\p{L})(?:purchase|payment|transaction|charge|order|fare)\s(?:was|has\sbeen)\s(?:decreased|reduced|lowered)\sby(?!\p{L})`,
].join('|'), 'iu');
/** "The transaction of AED 500.00 at NOON … has been reversed": nobody says whether that sum had gone out or come in. It is no spending, and a question. */
const WAS_REVERSED = /\b(?:transaction|purchase)\b(?:[^.\n]|\.(?=\d)){0,90}\b(?:has|have|was|been)\s+(?:been\s+)?reversed\b/iu;
/** "استرجاع نقدي 12 ريالا عند الدفع بالبطاقة …", "يتبقى لك إنفاق 120 درهما …": money back, or still to be spent. The shop and the card behind it make no payment of it. */
const OPENS_WITH_NO_SPENDING = /^\P{L}*(?:[إا]ستر(?:داد|جاع)\s+نقدي|[يم]?تبق[ىي]\s+(?:لك|لديك|عليك))(?!\p{L})/u;
/** "AED 870.00 transferred to ADAM NOUR A/C XXX1111 from HANA YUSUF": both ends by name, and the digits of one. Whose they are, the person knows. */
const NAMES_BOTH_ENDS = /\btransfer(?:red)?\b(?=[^\n]{0,120}\bfrom\s+(?!(?:your|my|the|own)\s)\p{L}{2})[^\n]{0,120}?\bto\s+(?!(?:your|my|the|own)\s)(?:\p{L}[\p{L}.'’-]*\s+){2,5}(?:a\/?c|acc(?:oun)?t|acct)\b/iu;
/** "AED 250.00 has been processed to your card": a charge or a refund, and which of the two is anybody's guess. */
const PROCESSED_TO_CARD = /(?:^|[.!\n]\s*)(?:[A-Z]{3}\s?)?([\d,]+(?:\.\d+)?)(?:\s?[A-Z]{3})?\s+(?:has\s+been|was|is)\s+processed\s+to\s+your\s+(?:card|account)\b/u;
/**
 * "Your payment has been received. AED 80.00", "تم استلام دفعة": a UAE or Saudi bank says it of money that came in and of
 * a bill that was paid. With no card, account or balance beside it, the side is the person's to tell.
 */
const BARE_RECEIPT = /\bpayment\b[^\n]{0,40}\breceived\b|\breceived\b[^\n]{0,20}\bpayment\b|[إا]ستلام\s+(?:ال)?(?:دفعة|دفعه|سداد)/iu;
/** "-412,87 EUR" whose side is known: a person confirms a size and a side, so the minus has done its work. */
const unsigned = (event: UniversalBankEvent): UniversalBankEvent => {
  const money = event.amount.value;
  return money?.minorUnits.startsWith('-') && event.direction === 'debit'
    ? { ...event, amount: { ...event.amount, value: { ...money, minorUnits: money.minorUnits.slice(1) } } } : event;
};
/** A refused alert still shows its money: "$612.38" the older reader left between nine dollars is the one the other reader chose. */
const withKnownMoney = (event: UniversalBankEvent, read: UniversalBankEvent): UniversalBankEvent => {
  const money = read.amount.value;
  return money && event.amount.value === null && event.amount.alternatives.some((other) => other.currency === money.currency && other.minorUnits === money.minorUnits)
    ? { ...event, amount: read.amount } : event;
};

const inspectListedWordsForReview = (
  source: string,
  sender: string,
  market?: string | null,
  sourceContext?: UniversalParseContext,
): UniversalBankEvent | null => {
  const creditReviewOnly = hasOnlyUnsettledCredit(source) || (mentionsCredit(source) && hasUnsettledCreditToken(source));
  if (hasPersonalMessagePrefix(source, sender) || (hasNegatedPrincipalMovement(source) && !creditReviewOnly) ||
    isUnpostedCardBalanceClaim(source)) return null;
  // An exact LatAm bank template is bank-alert context in its own right.
  const noContext = !hasGenericBankAlertContext(source, sender) && !matchLatamTemplate(source, { sender });
  const informationalRefundClaim = noContext && mentionsRefund(source) &&
    creditSourceDisposition(source) === 'review' && hasBankAlertMoneyHint(source);
  // A "money arrived" claim from a phone number, e-mail, generic header or
  // no sender has no bank context of its own. From an unverified sender the
  // best-effort policy will not auto-add it (unverified-sender); without a
  // sender the policy may still refuse it for another reason. Either way it
  // waits in Review instead of being dropped, so a genuine wallet credit is
  // never lost, provided it carries something only a bank or wallet writes
  // (a rail, a balance, a reference or transaction code) and is not a chat
  // ("you received Ksh 2,000 from me?"). A registered sender keeps the
  // context requirement, and a claim the wording guard already refuses
  // ("Congrats, INR 30,000 Can Be Credited ... Check Now") or that carries a
  // link ("... is credited to 98XXXXXXXX Register now d5m.example/x") is not
  // admitted this way.
  // A debit from the same senders that names no own card or account is held
  // by the same policy (isUnaccountedDebit) and waits in Review; the reader
  // below must still find one completed outgoing movement.
  const unaccountable = noContext && (!sender.trim() || isUnverifiedAlertSender(sender)) && !PERSONAL_CHAT.test(source) &&
    !hasNonCompletedWording(source, null, sender) && !hasLinkFromUnregisteredSender(source, sender);
  const claimAdmitted = unaccountable && MONEY_ARRIVED_CLAIM.test(source) &&
    (MONEY_CLAIM_EVIDENCE.test(source) || TRANSACTION_CODE.test(source));
  // Only a debit that names no own card or account is admitted here, on a
  // stated amount; whatever refused it, the reader below must still find one
  // completed outgoing movement. One that names a tail and was refused
  // ("Compra aprovada no cartão final 7302 … Compra estornada") stays refused.
  const debitClaimAdmitted = unaccountable && MONEY_LEFT_CLAIM.test(source) && hasBankAlertMoneyHint(source) &&
    !namesOwnDebitInstrument(source);
  // A completed movement from a registered header that only advert, shop
  // notice or order-callback wording refused ("Rs.200 paid to Swiggy from
  // Paytm wallet. Order ID: 9988. Need help? Contact 24x7 Helpline") also
  // waits in Review rather than being dropped.
  const footerAdmitted = noContext && !claimAdmitted && isRegisteredAlertSender(sender) &&
    refusedOnlyByShopOrPromoWording(source, sender);
  const senderlessCard = noContext && !sender.trim() ? SENDERLESS_USED_CARD_HINT.exec(source) : null;
  const cardAdmitted = !!senderlessCard && namesOwnInstrumentTail(source, 'debit') &&
    !moneyNoticeKind(source) && !nonPostingReason(source) && !isNotAutoPostableMoney(source) &&
    !hasNonCompletedWording(source, null, '') && !hasLinkFromUnregisteredSender(source, '');
  // A held Arabic credit-card receipt can lack the generic context spelling
  // and global currency alias. Admit its exact regional money to Review only.
  let cardCreditAliases: CurrencyAliasMap | undefined;
  const creditSource = /[\uFB50-\uFDFF\uFE70-\uFEFF]/u.test(source) ? normalizeAlertText(source) : source;
  const heldRepayment = isUnqualifiedCardRepayment(creditSource) || isQualifiedCardRepaymentReceipt(creditSource);
  const cardBalanceReceipt = isCompletedCardBalanceReceipt(creditSource);
  const safeCardBalanceReview = !nonPostingReason(source) &&
    !hasNonCompletedWording(source, null, sender) && !hasLinkFromUnregisteredSender(source, sender) &&
    (heldRepayment ? isSafeCardRepaymentReviewSource(source) : !isNotAutoPostableMoney(source));
  if (cardBalanceReceipt && safeCardBalanceReview && (heldRepayment ||
    isUnqualifiedCardCredit(creditSource, { start: 0, end: creditSource.length }))) {
    const active = getActiveMarket().id;
    const launch = detectLaunchMarketFromSender(sender) ??
      (isAbsentAlertSender(sender) && (active === 'AE' || active === 'SA')
        ? detectLaunchMarketFromAlert(source) : null);
    if (launch) cardCreditAliases = unqualifiedCardCreditCurrencyAliases(source, launch, sourceContext?.currencyAliases);
  }
  const needsReceipt = noContext && !informationalRefundClaim && !claimAdmitted && !debitClaimAdmitted &&
    !footerAdmitted && !cardAdmitted && !cardCreditAliases;
  if (needsReceipt && !mayBeStructuredReceipt(source)) return null;
  const context: UniversalParseContext = isGulfNeighbourMarket(market)
    ? { sender, market, dateOrder: dateOrderForCountry(market) ?? undefined }
    : sourceContext ? { ...sourceContext, sender }
      : universalSourceParseContext(hasUniversalInstitutionSender(sender)
        ? inspectUniversalAlert({ source, sender, ...homeBanking(getActiveCountry(), pinnedLedgerCurrencyCode()) }) : null, sender, getActiveCountry());
  // A bare receipt ("تم استلام دفعة بمبلغ 80.00 درهم") names no side. Its
  // regional unit is read like a held credit's, and its noun "payment"
  // (دفعة) is no debit: it waits in Review with the direction left open.
  const bareReceipt = isDestinationFreePaymentReceipt(source);
  const creditReviewMarket = creditReviewOnly || bareReceipt || creditSourceDisposition(source) !== 'not-credit'
    ? detectLaunchMarketFromSender(sender) : null;
  const creditReviewAliases: CurrencyAliasMap = creditReviewMarket === 'AE' ? { 'درهم': ['AED'], 'دراهم': ['AED'] }
    : creditReviewMarket === 'SA' ? { 'ريال': ['SAR'] } : {};
  // A tatweel used before a number is an amount separator. Replace it 1:1
  // for field reading so source spans remain exact; guards see the original.
  const moneySource = source.replace(/\u0640(?=[0-9٠-٩۰-۹])/g, ' ');
  let event = inspectUniversalBankEvent(isGulfNeighbourMarket(market)
    ? gulfNeighbourReadSource(moneySource, market) : moneySource, { ...context, currencyAliases: { ...creditReviewAliases, ...cardCreditAliases, ...context.currencyAliases } });
  // The receiving account is unproved, but this completed owned return still
  // owns its source money. Use a known issuer's literal unit only after the
  // shared principal proof succeeds; a parser miss never supplies that proof.
  const ownedReturnMarket = detectLaunchMarketFromSender(sender);
  if (moneySource.includes('استرداد') && moneySource.includes('حسابك') && moneySource.includes('المبلغ') &&
    (ownedReturnMarket === 'AE' || ownedReturnMarket === 'SA')) {
    const ownedAliases: CurrencyAliasMap = ownedReturnMarket === 'AE'
      ? { 'درهم': ['AED'], 'دراهم': ['AED'] } : { 'ريال': ['SAR'] };
    const candidate = inspectUniversalBankEvent(moneySource, { ...context,
      currencyAliases: { ...ownedAliases, ...context.currencyAliases } });
    if (candidate.amount.evidence === 'explicit' && candidate.amount.spans.length === 1 &&
      candidate.amount.value?.currency === (ownedReturnMarket === 'AE' ? 'AED' : 'SAR') &&
      candidate.status === 'informational' && candidate.direction === 'credit' &&
      completedArabicPrincipalReturnTarget(moneySource, candidate.amount.spans[0]) === 'account') event = candidate;
  }
  if (bareReceipt && event.direction === 'debit') {
    // A named payer ("... من أحمد علي", "... from AHMED ALI") is the credit
    // hint; with no one named the person picks the direction.
    event = NAMED_RECEIPT_PAYER.test(source) ? { ...event, direction: 'credit' }
      : { ...event, direction: 'unknown', issues: [...new Set([...event.issues, 'direction-unresolved'])] };
  }
  if (event.amount.spans.some(span => hasNegatedPrincipalAssertion(moneySource, span))) return null;
  const incompletePrincipal = event.amount.spans.some(span => {
    const leads = moneySource.slice(0, span.start).split(/(?<=[.!?])\s+|[;؛\n]/u);
    const lead = leads[leads.length - 1] ?? '';
    const tail = moneySource.slice(span.end).split(/(?<=[.!?])\s+|[;؛\n]/u)[0]
      .split(/\b(?:using|with|via|at|from|to|into|on|by|for|merchant|card|account|wallet)\b/iu)[0];
    // The same nominal receipt label can precede or follow its money field.
    // A later refund note cannot change that selected amount's ownership.
    const debit = /\b(?:debited|charged|deducted|spent|withdrawn|paid|purchased|used)\b/iu.test(lead + ' ' + tail) ||
      /\b(?:purchase|payment|withdrawal|transaction)\s+(?:(?:of|for|amount|value)\s*[:=]?\s*)*$/iu.test(lead) ||
      /^\s*(?:purchase|payment|withdrawal|transaction)\b/iu.test(tail);
    return (debit || event.direction === 'debit') && isIncompletePrincipal(moneySource, span, true);
  });
  // This amount belongs to an unfinished debit, not the later refund note.
  // Safe refusal also protects native's informational-credit preview from
  // displaying the purchase amount as an unstated/different refund amount.
  // A held card repayment ("we have received payment amount AED X towards
  // your Credit Card") is no unfinished expense: its label reads as a debit
  // lead, but the hold below already keeps it to typed, informational Review.
  const incompleteExpense = incompletePrincipal && !(heldRepayment && safeCardBalanceReview) &&
    !event.amount.spans.every(span => hasSelectedCreditPredicate(moneySource, span));
  if (incompleteExpense) {
    // "… at BLUE HARBOR refunded": the one amount is the one that came back, so it may be shown.
    const cameBack = event.amount.spans.some(span => hasTerseReturn(moneySource, span));
    if (mentionsCredit(source) && !cameBack) return null;
    // A structurally uncertain expense still belongs in informational Review.
    // Keep its own facts without granting confirmation or credit authority.
    event = { ...event, status: 'informational', direction: cameBack || event.direction === 'credit' ? 'unknown' : event.direction,
      issues: [...new Set([...event.issues, 'unsettled-credit-not-posting'])] };
  }
  // Unknown direction is not completion evidence. Keep the original token
  // hold on Review authority without inventing an incoming/outgoing direction.
  if (hasUnsettledCreditToken(source) && event.status === 'unknown' &&
    (event.direction === 'unknown' || event.direction === 'none')) {
    event = { ...event, status: 'informational',
      issues: [...new Set([...event.issues, 'unsettled-credit-not-posting'])] };
  }
  if (!incompleteExpense && !cardCreditAliases && !(event.direction === 'debit' && event.status === 'posted') &&
    (creditReviewOnly || (event.direction === 'credit' && hasUnsettledCreditToken(source)) ||
    (mentionsCredit(source) && (event.direction === 'unknown' || event.direction === 'none') &&
      (event.status === 'unknown' || event.status === 'informational')))) event = informationalCreditReview(source, event);
  if (event.decision !== 'review') return null;
  if (cardCreditAliases) {
    if (event.status !== 'posted' && event.status !== 'unknown') return null;
    // The regional past-tense receipt supplies the completion proof missing
    // from the generic reader. It authorises typed Review, never auto-add.
    event = { ...event, status: 'posted', family: 'card-payment' };
  } else if (heldRepayment && safeCardBalanceReview && (event.status === 'posted' || event.status === 'unknown')) {
    event = { ...event, family: 'card-payment' };
  }
  // A source-labelled credit limit is not a second purchase. Every other
  // extra figure remains refused: "used for X ... and Y ..." can otherwise
  // look like one explicit principal plus one unknown amount.
  const hasOtherCardMoney = cardAdmitted && event.observations.some(observation =>
    observation.role !== 'transaction' && observation.role !== 'credit-limit');
  if (cardAdmitted && (event.family !== 'purchase' || event.status !== 'posted' || event.direction !== 'debit' ||
    event.amount.evidence !== 'explicit' || !event.amount.value || event.amount.spans.length !== 1 ||
    hasOtherCardMoney ||
    event.observations.filter(observation => observation.role === 'transaction').length !== 1 ||
    event.instrument.evidence !== 'explicit' || event.instrument.spans.length !== 1 ||
    event.instrument.value?.kind !== 'card' || event.instrument.value.last4 !== senderlessCard?.[1])) return null;
  if (hasNativeCurrencyAccountContext(source) && !hasBankAlertMoneyHint(source) &&
    (event.amount.evidence !== 'explicit' || event.amount.value?.currency !== 'ZAR')) return null;
  if (needsReceipt) return structuredReceiptReview(source, event);
  // A known sender does not change the meaning of a printed sign. Preserve
  // existing Review facts if this is not a single signed ledger entry.
  if (!noContext && event.status === 'unknown' && event.direction === 'unknown' &&
    event.family === 'unknown' && mayBeStructuredReceipt(source)) {
    event = structuredReceiptReview(source, event) ?? event;
  }
  if (noContext && !informationalRefundClaim && !cardCreditAliases && !((event.direction === 'credit' || ((footerAdmitted || cardAdmitted || debitClaimAdmitted) && event.direction === 'debit')) &&
    event.status === 'posted' && event.amount.evidence !== 'missing')) return null;
  const hasGroundedMoney =
    event.amount.evidence !== 'missing' ||
    event.observations.some((observation) => observation.field.evidence !== 'missing');
  if (event.status === 'unknown' && event.family === 'unknown' &&
    event.instrument.evidence !== 'explicit' && !hasGroundedMoney) return null;
  return event;
};

/** Synchronous, network-free rate lookup used while parsing. */
export type ParseFxLookup = (base: string, quote: string, date: string) => FxQuote | null;

/**
 * The category and title an automatically posted worldwide row gets.
 *
 * Both posting seams below used to hard-code `other` for everything except
 * ATM and utility rows, so a Tesco, Spotify or REWE purchase posted in the
 * UK or Germany arrived uncategorized even though the worldwide merchant
 * vocabulary and brand table (universal-categorization.ts) already knew them,
 * and the SAME alert promoted from Review was categorized. One alert must get
 * one answer whichever door it came through, so this is the Review path's own
 * call. Transfers keep their structural title and stay uncategorized: whether
 * they are the user's own money is reconciliation's question, not a merchant's.
 */
const WORLD_SALARY_RE = /\b(?:salary|payroll|wages?|pay\s*cheque|paycheck|salaire|gehalt|lohn|salario|sueldo|n[óo]mina|sal[áa]rio|stipendio|salaris|maa[şs]|gaji)\b|راتب|رواتب|(?<!\p{L})(?:ال)?مرتب(?:ك|كم|ات)?(?!\p{L})|वेतन|工资|工資|薪资|薪資|薪水|薪金|给与|給与|給料|급여|월급|зарплат|заработн/iu;
const CARD_PRICE = /\b(?:towards|for)\s(?:[a-z]+\s){0,3}?atm[\s-]*(?:cum[\s-]*)?(?:debit[\s-]*)?(?:card[\s-]*)?(?:amc|annual|yearly|maintenance|(?:re-?)?issu\w*)?[\s-]*(?:amc|charges?|fees?)\b/i;
const universalRowCategory = (
  source: string,
  event: UniversalBankEvent,
  overrides: Record<string, CategoryId>,
  market: string | null,
): { category: CategoryId; deliberate: boolean; merchant: string } => {
  const explicit = event.merchant.evidence === 'explicit' ? event.merchant.value?.trim() ?? '' : '';
  // "debited by Rs 118 towards annual ATM card charges": what the card costs, and no cash.
  if (event.family === 'cash-withdrawal' && CARD_PRICE.test(source)) return { category: 'other', deliberate: true, merchant: /\b(?:annual|yearly|amc)\b/i.test(source) ? 'Annual card fee' : 'Bank fee' };
  if (event.family === 'cash-withdrawal') return { category: 'cash-withdrawal', deliberate: true, merchant: explicit };
  // Salary is the one incoming transfer whose purpose the wording states.
  if (event.direction === 'credit' && event.family === 'transfer' && (event.issues.includes('world-salary') || WORLD_SALARY_RE.test(source))) {
    return { category: 'salary', deliberate: true, merchant: 'Salary' };
  }
  // An instalment or phone credit whose purpose the wording states in its own language.
  if (event.direction === 'debit' && event.issues.includes('world-loan')) return { category: 'loan', deliberate: true, merchant: explicit };
  if (event.direction === 'debit' && event.issues.includes('world-airtime')) return { category: 'telecom', deliberate: true, merchant: explicit || 'Mobile recharge' };
  if (event.family === 'transfer' || (event.direction !== 'debit' && event.direction !== 'credit')) {
    return { category: 'other', deliberate: false, merchant: explicit };
  }
  const type = event.direction === 'credit' ? 'income' as const : 'expense' as const;
  const suggestion = suggestUniversalCategory(event, { type, overrides, market: market ?? undefined });
  if (event.family === 'utility' && suggestion.needsReview) {
    return { category: 'utilities', deliberate: true, merchant: suggestion.merchant || explicit };
  }
  return {
    category: suggestion.category,
    deliberate: !suggestion.needsReview,
    merchant: explicit ? suggestion.merchant || explicit : '',
  };
};

/**
 * COUNTRY CONVENTIONS FOR MONEY WITHOUT AN ISO CODE.
 *
 * Both apply only when the PERSON's country states the convention; nothing
 * here reads the ledger currency, and no other country is affected.
 *  - South Africa prints the rand as a bare "R" ("R450.00 paid from Cheq
 *    a/c"). A letter on its own is not a currency anywhere else.
 *  - Indian UPI/IMPS/NEFT account alerts often state no currency at all
 *    ("A/C X1234 debited by 450.0 ... trf to ZOMATO"). Only that exact shape
 *    is read as rupees: an account reference, a payment rail, a debited/
 *    credited-by figure, and no other money in the text.
 */
const COUNTRY_CURRENCY_ALIASES: Readonly<Record<string, CurrencyAliasMap>> = {
  ZA: { R: ['ZAR'] },
  // "您刷卡消費NT$249元": behind the figure 元 is only the word for the unit, and at home that is the country's own money.
  TW: { 元: ['TWD'] },
  HK: { 元: ['HKD'] },
  MO: { 元: ['MOP'] },
  // Philippine banks print the peso as a bare "P" ("used for P3,200.00").
  PH: { P: ['PHP'] },
};
const ZA_RAND_HINT = /(?<![\p{L}\p{N}])R\s?\d/u;
// A lone "P" is a letter ("P2 promo", "Pier 39", "Level P3"): it is a peso only
// beside a two-decimal figure ("P3,200.00"), never a bare integer.
const PH_PESO_HINT = /(?<![\p{L}\p{N}])P\s?\d{1,3}(?:,\d{3})*\.\d{2}(?![\d.,])/u;
const IN_IMPLICIT_RUPEE_RE = /\b(debited|credited)\s+(by|for|with)\s+(?=\d[\d,]*(?:\.\d{1,2})?\b)/i;
const countryReadSource = (source: string, country: string | null): string => {
  if (country !== 'IN' || hasBankAlertMoneyHint(source)) return source;
  if (!/\b(?:a\/c|acct?|account)\b/i.test(source) || !/\b(?:upi|imps|neft|rtgs)\b/i.test(source)) return source;
  return source.replace(IN_IMPLICIT_RUPEE_RE, '$1 $2 INR ');
};
const countryMoneyHint = (source: string, country: string | null): boolean =>
  (country === 'ZA' && ZA_RAND_HINT.test(source)) || (country === 'PH' && PH_PESO_HINT.test(source)) ||
  countryReadSource(source, country) !== source;

/**
 * A money field in the ledger currency, or null. An explicit figure must
 * already be in it; a shared symbol ($, Rs) resolves only through the
 * person's own country, exactly as the best-effort policy resolves it.
 */
const ledgerMinorOf = (
  field: UniversalField<UniversalMoney>,
  country: string | null,
  ledgerCurrency: string,
  ledgerExponent: number | null,
): number | null => {
  let money: UniversalMoney | null = null;
  if (field.evidence === 'explicit' && field.value && field.alternatives.length === 0) money = field.value;
  else if (field.evidence === 'ambiguous' && field.issues.length > 0 &&
    field.issues.every((issue) => issue === 'currency-symbol' || issue === 'currency-exponent' ||
      issue === 'decimal-or-grouping')) {
    // Same rule as resolvePrincipalMoney: a dot-grouped peso resolves only
    // when the person's own currency has exactly one reading of it.
    const wanted = sharedSymbolCurrencyForCountry(country);
    const options = [...(field.value ? [field.value] : []), ...field.alternatives].filter((m) => m.currency === wanted);
    if (new Set(options.map((m) => `${m.minorUnits}/${m.exponent}`)).size === 1) money = options[0];
  }
  if (!money || money.currency !== ledgerCurrency || (ledgerExponent !== null && money.exponent !== ledgerExponent)) return null;
  if (!/^[1-9]\d{0,15}$/.test(money.minorUnits)) return null;
  const minor = Number(money.minorUnits);
  return Number.isSafeInteger(minor) ? minor : null;
};

// Candidate payment context only; this never proves the paid card's kind.
const CREDIT_CARD_WORDS = /\b(?:credit|charge|covered)\s+card\b|\bcredit\s*card\b|\bbarclaycard\b|\bamerican\s+express\b|\bamex\b|\bcapital\s+one\b|\bdiscover\s+card\b/iu;
/** Not a card obligation at all: a loan/EMI statement that merely mentions a card. */
const NOT_CARD_OBLIGATION = /\b(?:loan|emi|mortgage|finance|instal?ment\s+plan)\b/iu;

/** The generic instrument field deliberately does not distinguish card kinds.
 * Read kind only beside its validated tail span, in the payment clause or a
 * standalone card heading. A debit/prepaid/gift number elsewhere cannot name
 * an unnumbered credit-card payment, even when both cards share their tail.
 */
const sourceNamesPaidCreditCard = (source: string, event: UniversalBankEvent, last4: string): boolean => {
  const template = matchLatamTemplate(source);
  if (template?.status === 'posted' && template.ownTransfer === 'card-payment') return template.paidCard === last4;
  const text = normalizeAlertText(source);
  const kindPrefix = /\b(credit|charge|covered|debit|prepaid|gift)\s*card\s*(?:(?:ending(?:\s+(?:in|with))?|no\.?|number|last\s*4)\s*)?[:#-]?\s*[\dXx*•·-]*(?:[ \t]+[\dXx*•·-]{1,40})*\s*$/iu;
  const boundary = /[!?;\n]|\.(?!\d)|(?<!\d)\./gu;
  // Rs. belongs to its validated monetary token, not a new sentence. Keep
  // indices unchanged so paid-card ownership still uses the original spans.
  const sentenceText = text.replace(/\bRs\.(?=\s*\d)/giu, token => token.replace('.', ' '));
  let paidCredit = false;
  for (const span of event.instrument.spans) {
    if (text.slice(span.start, span.end) !== last4) continue;
    const before = text.slice(Math.max(0, span.start - 120), span.start);
    const match = before.match(kindPrefix);
    if (!match) continue;
    if (/debit|prepaid|gift/i.test(match[1])) return false;
    const kindStart = span.start - before.length + match.index!;
    const prior = Array.from(sentenceText.slice(0, kindStart).matchAll(boundary)).at(-1);
    const clauseStart = prior ? prior.index! + prior[0].length : 0;
    const next = sentenceText.slice(span.end).search(boundary);
    const clauseEnd = next < 0 ? text.length : span.end + next;
    const clause = text.slice(clauseStart, clauseEnd);
    const standalone = /^(?:your|the)?\s*$/iu.test(text.slice(clauseStart, kindStart).trim()) &&
      text.slice(span.end, clauseEnd).trim() === '';
    if (/\b(?:payment|repayment)\b/iu.test(clause) || standalone) paidCredit = true;
  }
  return paidCredit;
};
/**
 * WORLDWIDE CARD PAYMENTS.
 *
 * A card payment is a settlement, not spending or income. Read it only when
 * the alert proves its own completed payment:
 *  - a payment must be a completed card-payment family alert that names the
 *    card's last four, in the ledger currency;
 *  - any refusal, code challenge, hold or pending wording stops it.
 * Unverified statements stay in typed Review: CardDue has no visible
 * best-effort provenance or Undo. The universal field reader retains their
 * total, minimum, deadline and instrument for that Review path.
 */
const universalCardPayment = (
  source: string,
  event: UniversalBankEvent,
  ledgerCurrency: string,
  ledgerExponent: number | null,
  country: string | null,
  observedAt?: number,
): Omit<ParsedSms, 'raw' | 'bestEffort'> | null => {
  if (event.family !== 'card-payment' || event.decision !== 'review' ||
    moneyNoticeKind(source) || nonPostingReason(source) ||
    (isNotAutoPostableMoney(source) && !isSafeCardRepaymentReviewSource(source))) return null;
  // An exact Latin American own card-bill template ("Pagaste ... en la tarjeta
  // de credito *4321 desde la cuenta *1234") names the paid card in Spanish.
  const latamCardPayment = event.family === 'card-payment' && isLatamOwnCardPayment(source);
  if (NOT_CARD_OBLIGATION.test(source) || (!CREDIT_CARD_WORDS.test(source) && !latamCardPayment)) return null;
  const today = localIsoDay(observedAt);
  if (event.status === 'failed' || event.issues.some((issue) =>
    issue === 'authentication-not-posting' || issue === 'pending-not-posting' || issue === 'failed-not-posting')) return null;
  const instrument = event.instrument.evidence === 'explicit' ? event.instrument.value : null;
  const last4 = instrument?.kind === 'card' && instrument.last4 && /^\d{4}$/.test(instrument.last4) ? instrument.last4 : null;
  if (!last4 || !sourceNamesPaidCreditCard(source, event, last4)) return null;
  if (event.family === 'card-payment' && event.status === 'posted' && last4 &&
    (event.direction === 'credit' || event.direction === 'debit')) {
    // The same completed-money guard every other worldwide posting passes:
    // reversed, processing, scheduled or auto-debit-later payments are not paid.
    if (hasNonCompletedWording(source, country)) return null;
    const amount = ledgerMinorOf(event.amount, country, ledgerCurrency, ledgerExponent);
    if (!amount) return null;
    const date = event.transactionDate.evidence === 'explicit' ? event.transactionDate.value : null;
    if (date && today && date > today) return null;
    const receipt = event.direction === 'credit';
    return {
      kind: 'cardPayment', type: receipt ? 'income' : 'expense', amountFils: amount, currency: ledgerCurrency,
      merchant: `Card •${last4} payment`, date, dueDay: null, minDueFils: null,
      card: { last4, kind: 'credit' }, cardPaymentSide: receipt ? 'receipt' : 'debit',
      reference: null, transferHint: true, snapshotFils: null, snapshotKind: null,
      categoryGuess: 'other', categoryDeliberate: true,
    };
  }
  return null;
};

const localIsoDay = (epochMs: number | undefined): string | null => {
  if (epochMs === undefined || !Number.isFinite(epochMs)) return null;
  const day = new Date(epochMs);
  if (!Number.isFinite(day.getTime())) return null;
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
};

/**
 * STRICT, UNMARKED universal posting for UAE/Saudi evidence only.
 *
 * Used by parse() when the sender or route is a launch market (AE/SA) but the
 * launch grammar declined and the ledger is not Gulf. This is the behaviour
 * that shipped before the best-effort policy existed, kept unchanged so a
 * UAE/Saudi sender is never treated as an "unverified format": no marker, and
 * the best-effort setting does not apply.
 *
 * This is the bank-agnostic production seam: no bank/sender registry is
 * required. The universal parser must prove one posted amount, one direction,
 * and an unambiguous ISO currency. Anything involving transfer ownership,
 * card settlement, statements, balances, bills/future events, authentication,
 * promotions, or unresolved fields remains in Review.
 */
const parseUniversalLaunchStrict = (
  source: string,
  sender: string,
  pinnedCurrency: string | null,
  pinnedExponent: number | null,
  fxLookup: ParseFxLookup,
  observedAt?: number,
  overrides: Record<string, CategoryId> = {},
  market: string | null = null,
): ParsedSms | null => {
  const event = inspectUniversalBankEvent(source, { sender, dateOrder: activeCountryDateOrder() });
  if (event.decision !== 'review' || event.status !== 'posted') return null;
  if (event.direction !== 'debit' && event.direction !== 'credit') return null;
  if (!['purchase', 'cash-withdrawal', 'refund', 'fee', 'utility', 'recurring-payment'].includes(event.family)) {
    return null;
  }
  if (event.amount.evidence !== 'explicit' || !event.amount.value) return null;
  const money = event.amount.value;
  const exponent = currencyMinorUnits(money.currency);
  if (exponent === null || exponent !== money.exponent || !/^\d+$/.test(money.minorUnits)) return null;
  const originalMinor = Number(money.minorUnits);
  if (!Number.isSafeInteger(originalMinor) || originalMinor <= 0) return null;
  const transactionDay = event.transactionDate.evidence === 'explicit' ? event.transactionDate.value : null;
  /**
   * FOREIGN MONEY ON A PINNED LEDGER IS CONVERTED, NEVER RELABELLED.
   *
   * A USD ledger receiving "EUR 45.00 spent at ..." posts the ledger-currency
   * equivalent and keeps EUR 45.00 on the row. The card's own charged ledger
   * figure wins when the alert states one; otherwise only a dated provider
   * rate ALREADY KNOWN on this device may convert (parsing never touches the
   * network). With neither, this returns null exactly as before and the alert
   * reaches Review, where promotion fetches the rate or keeps it pending.
   */
  let amountFils = originalMinor;
  let currency = money.currency;
  let fx: Partial<ParsedSms> = {};
  if (pinnedCurrency && pinnedCurrency !== money.currency) {
    if (pinnedExponent !== 0 && pinnedExponent !== 2 && pinnedExponent !== 3) return null;
    const day = transactionDay ?? localIsoDay(observedAt);
    if (!day) return null;
    const quote = fxLookup(money.currency, pinnedCurrency, day);
    const converted = convertForeignConfirmation(event, {
      currency: money.currency, minorUnits: originalMinor, exponent,
    }, { currency: pinnedCurrency, exponent: pinnedExponent },
    quoteFitsDay(quote, day) ? quote : null, { requireQuoteForStated: true });
    if (converted === 'fx-rate-unavailable' || converted === 'invalid-money') return null;
    amountFils = converted.amountFils;
    currency = pinnedCurrency;
    fx = converted.fields;
  } else if (pinnedExponent !== null && pinnedExponent !== money.exponent) {
    return null;
  }
  const blockedIssues = new Set([
    'amount-role-unresolved',
    'posting-status-unresolved',
    'direction-unresolved',
    'direction-conflict',
    'multiple-event-adapter-required',
    'authentication-not-posting',
    'pending-not-posting',
    'promotion-not-posting',
    'settlement-adapter-required',
    'failed-not-posting',
  ]);
  if (event.issues.some((issue) => blockedIssues.has(issue))) return null;

  const instrument = event.instrument.evidence === 'explicit' ? event.instrument.value : null;
  const card = instrument ? {
    last4: instrument.last4 ?? '',
    kind: instrument.kind === 'account' ? 'account' as const : 'unknown' as const,
  } : null;
  const classified = universalRowCategory(source, event, overrides, market);
  const merchant = classified.merchant
    ? classified.merchant
    : event.family === 'cash-withdrawal'
      ? 'ATM withdrawal'
      : event.family === 'refund'
        ? 'Refund'
        : event.direction === 'credit'
          ? 'Incoming transfer'
          : event.family === 'fee' ? 'Bank fee' : 'Account debit';
  const categoryGuess: CategoryId = classified.category;

  return {
    kind: 'transaction',
    type: event.direction === 'credit' ? 'income' : 'expense',
    amountFils,
    currency,
    ...fx,
    merchant,
    date: transactionDay,
    dueDay: null,
    minDueFils: null,
    card: card && card.last4 ? card : null,
    reference: null,
    transferHint: false,
    snapshotFils: null,
    snapshotKind: null,
    categoryGuess,
    categoryDeliberate: classified.deliberate,
    raw: source.trim(),
  };
};

/** A balance-proven settlement (best-effort-autopost BestEffortInput.settlement). */
export type BalanceSettlement = NonNullable<BestEffortInput['settlement']>;

interface UnprovenPostingContext {
  /** See LaunchAlertSession.parseUnproven. */
  settlement?: BalanceSettlement | null;
  enabled: boolean;
  country: string | null;
  routedMarket: string | null;
  /** Launch (AE/SA) sender evidence; the policy then refuses unconditionally. */
  launchSenderMarket: string | null;
  overrides?: Record<string, CategoryId>;
  /** The routed market's identified institution (Gulf-neighbour posting needs one). */
  institution?: { id: string; sender: boolean } | null;
  inspection: UniversalAlertReview | null;
  channel?: AlertChannel;
}

/** The identified institution of a single route, and whether the sender itself proved it. */
const routedInstitution = (inspection: UniversalAlertReview | null): { id: string; sender: boolean } | null => {
  const review = inspection?.route.decision === 'single' ? inspection.review?.institution : null;
  if (!review || review.decision !== 'identified' || !review.institution) return null;
  const candidate = review.candidates.find((item) => item.institution === review.institution);
  return { id: review.institution, sender: !!candidate?.evidence.includes('sender') };
};

/**
 * A registered sender's single identified issuer scopes its money aliases.
 * Its owned principal currency also supports the issuer's date convention;
 * a multinational bank's foreign-currency alert keeps the country fallback.
 * A bank name elsewhere in the body can be a merchant or beneficiary, so that
 * route alone cannot supply aliases or override the person's chosen country.
 * Conflicting issuers leave numeric dates unresolved even when country is set.
 * Callers may share this context with Review; it grants no posting authority.
 */
export const universalSourceParseContext = (
  inspection: UniversalAlertReview | null,
  sender: string,
  country: string | null,
): UniversalParseContext => {
  const route = inspection?.route;
  // A text without a sender names its bank before the first colon ("Chase: You made …"): alert-market-detection.ts counts it as one.
  const signed = routedInstitution(inspection)?.sender || (isAbsentAlertSender(sender) &&
    !!route?.candidates.some(({ market: named, evidence }) => named === route.market && evidence.includes('sender')));
  const market = route?.decision === 'single' && route.market !== 'AE' && route.market !== 'SA' && signed ? route.market : undefined;
  const issuerConflict = route?.decision === 'ambiguous' && route.reasons.some(reason =>
    reason === 'overlapping-sender' || reason === 'sender-institution-conflict' || reason === 'multiple-institutions');
  const homeCurrencies: readonly string[] = market ? alertMarketPack(market).currencies : [];
  // Informational balances, limits, fees and minimums cannot establish the
  // principal's source convention. Use the common field-ownership reader,
  // including its instrument/date/name exclusions, before selecting a token.
  const sourceFields = market && inspection?.review
    ? inspectUniversalBankEvent(inspection.review.draft.normalizedText, { sender, moneyMarket: market })
    : null;
  const principal = sourceFields?.amount.evidence === 'explicit' ? sourceFields.amount
    : sourceFields?.family === 'statement' && sourceFields.statementTotal.evidence === 'explicit'
      ? sourceFields.statementTotal : null;
  const sourceOwnCurrency = !!market && !!inspection?.review?.draft.candidates.some(candidate => {
    if (!principal?.spans.some(span => span.start === candidate.span.start && span.end === candidate.span.end) ||
        candidate.evidence === 'ambiguous-symbol' || candidate.interpretations.length === 0 ||
        !candidate.interpretations.every(value => homeCurrencies.includes(value.currency))) return false;
    if (candidate.evidence === 'iso-code') return true;
    // The routed draft can narrow a shared "$"/"Rs" alias. Re-read its exact
    // monetary token without the route before treating it as country evidence.
    // A pack-only literal unit (JD) has no global currency interpretation;
    // an already unique global unit (£) retains its original interpretation.
    const neutral = inspectUniversalBankEvent(candidate.sourceText);
    const neutralCurrencies = neutral.observations.flatMap(row =>
      row.field.value ? [row.field.value.currency] : row.field.alternatives.map(value => value.currency));
    return neutralCurrencies.length === 0 || neutralCurrencies.every(currency => homeCurrencies.includes(currency));
  });
  const dateOrder = issuerConflict ? null : dateOrderForCountry(sourceOwnCurrency ? market : country);
  const aliases = country ? COUNTRY_CURRENCY_ALIASES[country] : undefined;
  return { sender, ...(market ? { moneyMarket: market } : {}), ...(dateOrder ? { dateOrder } : {}),
    ...(aliases ? { currencyAliases: aliases } : {}) };
};

/**
 * The local day a message arrived, so a printed "10/10/26" or "le 09/10" can
 * be completed to that day's year (universal-dates.ts). No time, no clock.
 */
const messageDayContext = (observedAt: number | undefined): Pick<UniversalParseContext, 'referenceDay'> => {
  if (observedAt === undefined || !Number.isFinite(observedAt)) return {};
  const day = new Date(observedAt);
  return { referenceDay: `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}` };
};

/**
 * Promote only a self-proving universal event — an UNPROVEN format.
 *
 * This is the bank-agnostic production seam: no bank/sender registry is
 * required. Whether it may post is decided by exactly one policy,
 * decideBestEffortAutoPost (best-effort-autopost.ts): one completed amount,
 * one direction, an explicit (or country-resolved) currency, no non-posting
 * wording, no competing figure, and a dated rate for foreign money. Anything
 * else (statements, balances, bills/future events, authentication,
 * promotions, unresolved fields) stays in Review. Every row produced here
 * carries the `bestEffort` marker so the person can check it.
 *
 * FOREIGN MONEY ON A PINNED LEDGER IS CONVERTED, NEVER RELABELLED. The card's
 * own charged ledger figure wins when the alert states one; otherwise only a
 * dated provider rate ALREADY KNOWN on this device may convert (parsing never
 * touches the network). With neither, this returns null and the alert reaches
 * Review, where promotion fetches the rate or keeps it pending.
 */
/** "KWD 25.000 received from FAHAD": the person who paid is not a shop, so the row carries the app's own title for a transfer in. */
const arrivedFromPerson = (parsed: ParsedSms, source: string, world: WorldEventContext): ParsedSms => {
  if (parsed.type !== 'income' || parsed.transferHint || parsed.categoryDeliberate || parsed.categoryGuess !== 'other') return parsed;
  const reading = worldReading(source, world);
  return reading?.status === 'posted' && reading.direction === 'credit' && reading.family === 'transfer'
    ? { ...parsed, merchant: 'Incoming transfer', transferHint: true } : parsed;
};

/**
 * The card or account an AED or SAR alert names in a field the regional grammar does not read ("عبر:6543;مدى",
 * "From:0930"), and never the payee's ("To A/C:**3200") or a reference ("مرجع:XXXX4080"). A card bill keeps the card it paid.
 */
const withOwnCard = (parsed: ParsedSms | null, source: string, world: WorldEventContext): ParsedSms | null => {
  if (parsed?.kind !== 'transaction' || parsed.bestEffort || parsed.merchant === 'Card payment') return parsed;
  const card = worldOwnCard(source, parsed.card?.last4 ?? null, parsed.type === 'income' ? 'credit' : 'debit', world);
  return card === undefined ? parsed : { ...parsed, card: card && { last4: card.last4, kind: card.kind === 'account' ? 'account' : card.sort } };
};
/** The titles the grammar gives a payment whose shop it could not read. */
const UNNAMED = new Set(['Account debit', 'Card purchase']);
/** What the grammar took for a shop and is none: "شراء من نقاط البيع", "من البائع: Keeta", "من خلال مركز الاتصال", "see your monthly statement". */
const NO_SHOP = /^(?:monthly statement|(?:نقاط|نقط[ةه])\s+(?:ال)?بيع|البائع|خلال(?!\p{L}).*)$/iu;
/** "استرداد شراء", "Purchase Refund" as the heading: whatever the grammar called the credit, a shop sent it. */
const PURCHASE_CAME_BACK = /^\s*(?:(?:استرداد|استرجاع)\s+(?:عملية\s+)?شراء|(?:pos\s+|online\s+)?purchase\s+refund|refund(?:ed)?\s+purchase)(?![\p{L}])/iu;
const moneysOf = (parsed: ParsedSms, world: WorldEventContext) => [{ currency: parsed.currency ?? world.ledgerCurrency, minorUnits: parsed.amountFils },
  { currency: parsed.originalCurrency, minorUnits: parsed.originalMinorUnits ?? parsed.originalAmountMinor }];
/** Titles a payment keeps while nothing says who was paid. */
const TO_SOMEBODY = new Set(['Account debit', 'Outgoing transfer']);
/**
 * "حوالة صادرة / المستفيد: سامي الحربي", "You sent AED 64.00 to ANA R*****": a transfer the UAE and Saudi grammar knows
 * and could not name. Its own rule decides: a transfer to somebody carries the name and is money spent; one that names nobody
 * is "Outgoing transfer", as likely between the reader's own accounts, and is asked about.
 */
const withPayee = (parsed: ParsedSms, source: string, world: WorldEventContext): ParsedSms => {
  if (!UNNAMED.has(parsed.merchant) || parsed.transferHint || parsed.categoryGuess !== 'other') return parsed;
  const reading = worldReading(source, world);
  if (reading?.status !== 'posted' || reading.direction !== 'debit' || reading.family !== 'transfer' || !reading.marks.some(({ meaning }) => meaning === 't' || meaning === 'V')) return parsed;
  const name = worldPayee(source, moneysOf(parsed, world), world)?.text.replace(/^(?:to\s+)?[\d*xX•.\s-]*(?=\p{L}{2})/iu, '').trim();
  if (name && financeName(name) === null && !/\b(?:bank(?:ing)?|transfer|remittance|internet|telegraphic|swift)\b|بنك|مصرف|حوال/iu.test(name)) return { ...parsed, merchant: displayMerchant(name) };
  // A card alert that mentions transfers stays what it was.
  return parsed.merchant === 'Account debit' && (!name || /^(?:telegraphic|swift)\b/iu.test(name)) ? { ...parsed, merchant: 'Outgoing transfer', transferHint: true } : parsed;
};
/** "… do ZIELONY LISC SP. Z O.O.": a name ends at its first point, and in Poland what stands behind that point says that it is a company. */
const withItsForm = (name: string, source: string): string => {
  const end = source.indexOf(name) + name.length;
  return /\ssp(?:\.?\s?z)?$/iu.test(name) && /^\.?\s?(?:z\s?)?o\.?\s?o(?!\p{L})/iu.test(source.slice(end, end + 10)) ? name.replace(/(?:\.?\s?z)?$/iu, '. z o.o.') : name;
};
/**
 * Where people pay shops by transfer, the payee's name says the money was spent: "Sent Rs.250.00 … To SWIGGY",
 * "Pix … para PADARIA SOL LTDA". Only a name no person has counts; a person's stays a transfer the reader is asked
 * about. The UAE and Saudi grammar keeps its own rules for both.
 */
const withBusiness = (parsed: ParsedSms | null, source: string, world: WorldEventContext, overrides: Record<string, CategoryId>): ParsedSms | null => {
  if (parsed?.kind !== 'transaction' || parsed.type !== 'expense') return parsed;
  if (world.country === 'AE' || world.country === 'SA') return withPayee(parsed, source, world);
  const upi = world.country === 'IN' ? upiPayee(source) : null;
  // "sunil88", "VPA bharatpe.90065432": the address stands where a name should.
  const isAddress = (name: string): boolean => !!upi?.address && upi.address.toLowerCase().startsWith(name.replace(/^VPA\s+|@.*$/gi, '').toLowerCase());
  const address = isAddress(parsed.merchant);
  if (!TO_SOMEBODY.has(parsed.merchant) && !address) return parsed;
  const options = { overrides, market: world.country ?? undefined };
  const spent = (merchant: string, suggestion?: CategorySuggestion): ParsedSms => ({ ...parsed, merchant, transferHint: false,
    ...(!suggestion || suggestion.needsReview ? { categoryGuess: 'other' as const, categoryDeliberate: false } : { categoryGuess: suggestion.category, categoryDeliberate: true }) });
  const payee = worldPayee(source, moneysOf(parsed, world), world);
  for (const name of [...(payee && !isAddress(payee.text) ? [withItsForm(payee.text, source)] : []), ...(upi?.names ?? [])]) {
    const suggestion = businessPayee(name, options, !parsed.transferHint);
    if (suggestion) return spent(suggestion.merchant, suggestion);
  }
  // A shop's QR code took it, whatever the shop is called; anybody else's address is a person's.
  if (upi?.shop) return spent(upi.names[0] ? displayMerchant(upi.names[0]) : 'Payment');
  // "sent to EQUITY PAYBILL ACCOUNT for account 0712…": a bank's own number takes money into an account, often the reader's.
  const intoBank = !!payee && (/\bbank\b|\bpaybill\b|\bmoney transfer\b/i.test(payee.text) || financeName(payee.text) !== null);
  if (address || upi?.shop === false || intoBank) return { ...parsed, merchant: 'Outgoing transfer', transferHint: true, categoryGuess: 'other', categoryDeliberate: false };
  // "debited for Rs 230.00 on 27-Apr-22; SUNIL KUMAR credited": whoever was paid says more than "Account debit".
  return payee && !parsed.transferHint ? { ...parsed, merchant: displayMerchant(payee.text) } : parsed;
};
/** Titles that name nobody: the grammar's own words for money out, the wallet it left, a masked number or the code of the message. */
const NAMES_NOBODY = /^(?:account debit|card purchase|outgoing transfer|m-?pesa|(?:ال)?(?:توفير|جاري?|[إا]دخار)|(?=[^\s]*\d)[a-z\d]{9,12}|[x*•#.\s-]*\d*)$/iu;
/**
 * Money that paid a card bill or only changed pocket, told in words the regional grammar and the country packs book as money
 * spent: "debited … PMT TO XXXXXXXXXXXX2211", "تم خصم … لسداد بطاقتك الائتمانية", "used to fully pay your outstanding
 * Fuliza". Counted as spending it would be there twice, beside the purchases it paid for.
 */
const withOwnMoney = (parsed: ParsedSms | null, source: string, world: WorldEventContext): ParsedSms | null => {
  // "تم تحويل 700 ريال من حساب جاري *0011 إلى حساب الراتب *2233": the account is called so, and these are no wages.
  if (parsed?.kind === 'transaction' && parsed.type === 'income' && parsed.merchant === 'Salary' && /حساب\s+(?:ال)?راتب/u.test(source)) {
    const move = worldMovement(source, world);
    if (move?.status === 'posted' && move.issues.includes('own-accounts')) return { ...parsed, merchant: 'Own account transfer', transferHint: true, categoryGuess: 'other', categoryDeliberate: true };
  }
  if (parsed?.kind !== 'transaction' || parsed.type !== 'expense' || !NAMES_NOBODY.test(parsed.merchant)) return parsed;
  // "transferred from your account XXX1234 to your du account 0551234567": the phone company's account, which the grammar knows.
  // "… عبر الانترنت البنكي" is only the way it was sent.
  if (parsed.categoryDeliberate && parsed.categoryGuess !== 'other' && !(parsed.categoryGuess === 'telecom' && /(?<!\p{L})(?:عبر|خلال|طريق|بواسطة)\s+(?:ال)?[إا]نترنت/u.test(source))) return parsed;
  const event = worldMovement(source, world);
  const title = event?.status !== 'posted' ? null : event.family === 'card-payment' ? CARD_BILL_TITLE : event.issues.includes('own-accounts') ? 'Own account transfer' : null;
  return title ? { ...parsed, merchant: title, transferHint: true, categoryGuess: 'other', categoryDeliberate: true } : parsed;
};
/** The shop such an alert does name: "PoS By:6569;mada At:SHALAI BANT", or a wallet that puts it in the notification's title. */
const ITS_VERB = /(?<!\p{L})تمت?\s+(?:ال)?(?:خصم|سحب|شراء|دفع|سداد|تحويل|[إا]يداع|[إا]ضاف[ةه])(?!\p{L})/u;
const withShop = (parsed: ParsedSms | null, source: string, world: WorldEventContext, overrides: Record<string, CategoryId>): ParsedSms | null => {
  // "تمت إعادة 89.00 ر.س من Noon إلى بطاقتك": the word that leads on to the card is no part of the shop's name.
  const named = parsed?.kind === 'transaction' && !parsed.transferHint ? (parsed.type === 'income' ? /^(.*[^\s،,])\s+(?:[إا]ل[ىي]|عل[ىي]|في|من|عبر|لد[ىي])$/u.exec(parsed.merchant)?.[1] : undefined) ??
    // "لدى نمشي يوم 11 أكتوبر": the day is no part of it either.
    /^(.*[^\s،,])\s+(?:في\s+)?(?:يوم|بتاريخ)\s+[\d٠-٩]{1,2}(?:[\s/.-].*)?$/u.exec(parsed.merchant)?.[1] : undefined;
  if (parsed && named) return { ...parsed, merchant: named };
  // A refund keeps its category and only learns which shop gave the money back.
  const refund = parsed?.kind === 'transaction' && parsed.type === 'income' && (parsed.merchant === 'Refund' || NO_SHOP.test(parsed.merchant) ||
    (parsed.merchant === 'Incoming transfer' && PURCHASE_CAME_BACK.test(source)));
  // "Merch: TRADER JOES View recent activity at www.amexmobile.com": the bank's own address is no shop.
  const unnamed = parsed?.kind === 'transaction' && (UNNAMED.has(parsed.merchant) || NO_SHOP.test(parsed.merchant) || /^(?:https?:\/\/|www\.)/i.test(parsed.merchant) ||
    // "إشعار من مصرف الراجحي" over "تم خصم 120 ريال …": the bank and the verb behind it.
    ITS_VERB.test(parsed.merchant) || namesTheWriter(source, parsed.merchant, world.title) ||
    // "لدى لولو هايبرماركت في 11-10-2026": the word that leads on to the day.
    /\s(?:في|من|على|عن|[اإ]لى|يوم|بتاريخ)$/u.test(parsed.merchant));
  if (parsed?.kind !== 'transaction' || parsed.transferHint || (!refund && (parsed.type !== 'expense' || !unnamed))) return parsed;
  const shop = worldShop(source, moneysOf(parsed, world), world);
  if (!shop) return ITS_VERB.test(parsed.merchant) || namesTheWriter(source, parsed.merchant, world.title) ? { ...parsed, merchant: parsed.cardPurchase || parsed.bestEffort?.format.includes(':purchase:') ? 'Card purchase' : 'Account debit' } : NO_SHOP.test(parsed.merchant) ? { ...parsed, merchant: refund ? 'Refund' : 'Card purchase' } : parsed;
  if (refund) return { ...parsed, merchant: displayMerchant(shop.text) };
  const suggestion = categorizeMerchant({ merchant: shop.text, type: 'expense', overrides, market: world.country ?? undefined });
  const merchant = displayMerchant(suggestion.merchant || shop.text);
  return parsed.categoryDeliberate || suggestion.needsReview ? { ...parsed, merchant } : { ...parsed, merchant, categoryGuess: suggestion.category, categoryDeliberate: true };
};

/**
 * "AED 2,815.00 has been received in your account XXXX9001 from KHALID SAEED": the regional grammar is sure of the money, and
 * only what it was for is open. That used to hold the whole payment in Review. It is added now: money back as money back,
 * anything else as "Incoming transfer", which the app asks about on its own row and no total counts until it is answered
 * (transfer-reconciliation.ts). The sender's name is kept beside it (transfer-evidence.ts).
 */
const withOpenPurpose = (parsed: ParsedSms | null, source: string): ParsedSms | null => {
  if (parsed?.kind !== 'transaction' || parsed.type !== 'income' || parsed.transferHint || parsed.categoryGuess !== 'other' || parsed.categoryDeliberate) return parsed;
  return /^(?:refund|cashback)$/i.test(parsed.merchant) || mentionsRefund(source) ? { ...parsed, categoryDeliberate: true }
    : { ...parsed, merchant: 'Incoming transfer', transferHint: true };
};

/** "Online Purchase / Amount: SAR 115.00": a receipt's heading is its title, not the start of the sentence its amount
 *  stands in, where a word like "Online" would leave the purchase unproven. The worldwide reader has already read it. */
const receiptBody = (source: string, { bestEffort }: ParsedSms): string =>
  bestEffort?.format.startsWith('world:') && isReceiptLayout(source) ? source.replace(/^\s*[^\n]*/u, (heading) => ' '.repeat(heading.length)) : source;

const SHOP_FAMILIES: ReadonlySet<UniversalBankEvent['family']> = new Set(['purchase', 'unknown', 'utility', 'recurring-payment', 'refund']);

const parseUniversalPostedEvent = (
  source: string,
  sender: string,
  pinnedCurrency: string | null,
  pinnedExponent: number | null,
  fxLookup: ParseFxLookup,
  observedAt: number | undefined,
  context: UnprovenPostingContext,
): ParsedSms | null => {
  // The setting is checked before the (comparatively expensive) inspection.
  if (!context.enabled) return null;
  // A best-effort row is only ever written in the pinned ledger currency; an
  // unpinned ledger waits for Review (or a proven alert) to choose it.
  if (!pinnedCurrency) return null;
  const told = countryReadSource(source, context.country);
  const exactTemplate = matchLatamTemplate(told, { sender }) !== null;
  // "… Cashback akan masuk besok", "… Your next bill is due on 15/10": what the alert adds about something else is not read.
  const readSource = exactTemplate ? told : withoutSideStories(told, !!context.channel, !context.channel && (!sender.trim() || isUnverifiedAlertSender(sender)));
  const listed = inspectUniversalBankEvent(readSource,
    { ...universalSourceParseContext(context.inspection, sender, context.country), ...messageDayContext(observedAt) });
  // "Você enviou R$ 64,00 para … - agendamento via Pix": a certified layout that finds the payment still to come has said the last word.
  if (exactTemplate && context.settlement?.basis === 'checking' && listed.status !== 'posted') return null;
  // "Ksh1,500.00 sent to FAITH NJERI": money sent to somebody is a transfer, never spending at a shop of that name.
  const world = worldContext(context.country, context.routedMarket, pinnedCurrency, observedAt, context.channel, sender, context.inspection?.route.foreignBank, sender === AN_APP && countsWhatWasSpent(told));
  if (!context.channel && !exactTemplate && leadsAstray(told, sender, world.country, isBanksHostName)) return null;
  // "You approved a payment of £24.90 to Northshop. It will be taken on 20 Oct.": here the other sentence is about this very payment.
  if (readSource !== told && worldReading(told, world)?.why.includes('agreed')) return null;
  const kind = exactTemplate ? null : listed.family === 'purchase' ? worldKind(readSource, world)
    // "Card Charge" over "GREEN CAFE charged $18.20 to your … Card": no charge of the bank's own.
    : listed.family === 'fee' && listed.status === 'posted' && worldMovement(readSource, world)?.family === 'purchase' ? 'purchase' : null;
  // "el 10/10/26": it leaves a year of two digits alone, and the payment on the day the message came.
  const day = listed.decision === 'review' && listed.transactionDate.value === null ? worldMovement(readSource, world)?.transactionDate : undefined;
  // "You have sent Easyload of Rs 100.00 to 0345…": talk time for a telephone, and nobody got money.
  const recharge = !exactTemplate && listed.decision === 'review' && listed.direction === 'debit' && (listed.family === 'transfer' || (listed.family === 'purchase' && !listed.merchant.value)) ? worldMovement(readSource, world) : null;
  const first: UniversalBankEvent = { ...listed, ...(kind ? { family: kind } : {}), ...(day?.value ? { transactionDate: day } : {}),
    ...(recharge?.issues.includes('world-airtime') ? { family: 'utility' as const, merchant: recharge.merchant, issues: [...listed.issues, 'world-airtime'] } : {}) };
  // `$` resolves through the issuer's routed market first, as the policy does.
  const payment = universalCardPayment(readSource, first, pinnedCurrency, pinnedExponent,
    context.routedMarket ?? context.country, observedAt);
  if (payment) {
    return {
      ...payment,
      bestEffort: { v: 1, format: `universal:${first.family}:${first.direction}`, market: context.routedMarket ?? context.country ?? 'ZZ' },
      raw: source.trim(),
    };
  }
  // Qatar, Kuwait, Bahrain and Oman: read by the launch grammar (or an exact
  // certified bank template), never by the generic reader alone. A neighbour
  // alert this declines waits in Review. See gulf-neighbour-alerts.ts.
  const neighbour = decideGulfNeighbourPosting({
    source, sender, routedMarket: context.routedMarket, institution: context.institution ?? null,
    enabled: context.enabled, ledgerCurrency: pinnedCurrency, ledgerExponent: pinnedExponent,
    observedAt, fxLookup, overrides: context.overrides,
  });
  if (neighbour.outcome === 'post') return arrivedFromPerson(neighbour.parsed, readSource, world);
  // An alert those rules could not read may still be read in the bank's own words, by the same policy. A heading with no
  // verb needs the balance that shows it was booked; "sent KWD 50 to NAME" needs the reader's own account beside it.
  const unread = neighbour.outcome === 'review' && (neighbour.reason === 'grammar-unmatched' || neighbour.reason === 'not-posted' || neighbour.reason === 'no-completion-verb' ||
    // "… at CANVA has been reversed. New available balance …" and "used for USD 39.00 (BHD 14.870)": the policy below has its own say.
    neighbour.reason === 'non-posting-wording' || neighbour.reason === 'currency-mismatch' ||
    (neighbour.reason === 'readers-disagree' && (listed.amount.value === null || worldAgrees(readSource, listed, world)))) &&
    worldShowsBooking(readSource, world, !!context.institution?.sender || namesFinanceSender(sender));
  if (neighbour.outcome === 'review' && !unread) return null;
  // Yape's payee-side receipt check is not an OTP, and is never kept: the
  // wording guard and the stored excerpt see the message without it.
  const policySource = latamPolicySource(readSource, { sender });
  // An incoming transfer is asked about on its own row, so the hour it came is enough where nothing else says who wrote.
  const speaksOfMoney = (read: UniversalBankEvent): boolean => bankTellsOfMoney(source) || worldQuotesReference(policySource, world) || (read.family === 'transfer' && worldTellsWhen(policySource, world));
  const reading = isAbsentAlertSender(sender) ? worldReading(policySource, world) : null;
  // "Jeg har lige sendt dig 75 kr på MobilePay", "Bhai Rs.5000 aap ke account mein …": a person wrote it, whoever's name or number stands above.
  if (!context.channel && !exactTemplate && !namesFinanceSender(sender)) {
    const clause = worldReading(policySource, world)?.clause;
    if (clause && wroteAPerson(policySource.slice(clause.start, clause.end))) return null;
  }
  // "Purchase cancelled: 18.20 on card ****1234": what the reader's own purchase took is there again, and nobody gains by making that up. "Credit
  // Card **1234 / Payment of … received / Credit Limit: …": what the card's limit is, only its bank knows.
  const ownStory = !!reading && !givesNumberToRing(policySource) && !hasLinkFromUnregisteredSender(policySource, sender) &&
    ((reading.why.includes('paid-back') && (reading.tail !== null || reading.dated)) || (reading.tail !== null && reading.figures.some(({ role }) => role === 'L' || role === 'A')));
  const unlisted = !context.channel && !isAbsentAlertSender(sender) && !isListedSender(sender, policySource, world);
  const judge = (read: UniversalBankEvent, formatPrefix: 'universal' | 'world', wording = policySource) => decideBestEffortAutoPost({
    told: policySource,
    said: told,
    unlisted,
    // "ＳＥＮＤ ＮＯＷ" is "SEND NOW": the same places in the text, in plain letters.
    source: wording.replace(/[！-～]/gu, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0)),
    sender,
    event: read,
    enabled: context.enabled,
    country: context.country,
    routedMarket: context.routedMarket,
    launchSenderMarket: context.launchSenderMarket,
    ledgerCurrency: pinnedCurrency,
    ledgerExponent: pinnedExponent,
    observedAt,
    fxLookup,
    exactTemplate,
    ownInstrument: formatPrefix === 'world' && worldNamesOwnTail(policySource, world, isAbsentAlertSender(sender)),
    accounted: isAbsentAlertSender(sender) && (speaksForItsBank(source) || (read.direction === 'credit' && (ownStory || speaksOfMoney(read)))),
    bankLinks: isAbsentAlertSender(sender) && leadsToBanksOnly(source, world.country ?? null, isBanksHostName),
    cardBill: formatPrefix === 'world' && read.family === 'card-payment',
    formatPrefix,
    ...(context.settlement ? { settlement: context.settlement, formatPrefix: 'balance' as const } : {}),
  });
  // "Você enviou R$ 100,00 para Maria. O Pix voltou para a sua conta.": the words tell of both sides, and only the balance knows which one stayed.
  if (!exactTemplate && context.settlement?.basis === 'checking' && worldReading(policySource, world)?.why.includes('two-sides')) return null;
  let event = first;
  // Chase wrote "$12.34" to somebody in Canada: neither reader may take it for the reader's own dollar.
  const open = !!context.inspection?.route.foreignBank && first.amount.spans.some(({ start, end }) => isSharedSign(readSource.slice(start, end).replace(/[\p{Nd}\s.,'’٫٬+\-−–]/gu, '')));
  let decision: ReturnType<typeof judge> = unread || open ? { outcome: 'review', reason: 'not-posted' } : judge(first, 'universal');
  if (decision.outcome === 'post') {
    // Two readers must not disagree about whether, or which way, the money moved.
    const bill = exactTemplate ? null : worldMovement(policySource, world);
    if (bill?.family === 'card-payment' && bill.status === 'posted') {
      // "The $1,345.46 Online Bill Payment you made to CREDIT CARD 6818": the older reader took it for money received.
      event = bill; decision = judge(bill, 'world', plainWording(policySource, sender, bill, world));
    } else if (!exactTemplate && context.settlement?.basis !== 'balance') {
      // "$2,310.55 from COLES GROUP has landed in your account" is not money out: where every word beside the amount
      // tells one story, that story is judged. Any other disagreement waits.
      const otherSide = worldOverrules(policySource, first.direction, world) || worldPutsAside(policySource, world);
      if (!otherSide && worldContradicts(policySource, first, world)) return null;
      const second = otherSide || worldReadsOtherMoney(policySource, first, world, decision.original) ? worldMovement(policySource, world) : null;
      if (second) { event = second; decision = judge(second, 'world', plainWording(policySource, sender, second, world)); }
    }
  } else {
    // The words of 73 languages, read by the same policy. A shop's own
    // receipt repeats the bank's alert, so a text message has to show a bank.
    const second = worldMovement(policySource, world);
    if (!second || !(context.channel || context.settlement || hasUniversalInstitutionSender(sender) || worldNamesBank(policySource, world) ||
      // An old iPhone message has no sender: "BN SINPE Movil: Ha recibido …", "Recibiste un Pagomóvil … Ref: 028814406721".
      (isAbsentAlertSender(sender) && (speaksForItsBank(source) || leadsToBanksOnly(source, world.country ?? null, isBanksHostName) || (second.direction === 'credit' && second.family === 'transfer' && speaksOfMoney(second)))) ||
      // "Maya" in the Philippines, "OnePay", "Voltea Bank": the names the iPhone trusts as a bank's.
      (!isAbsentAlertSender(sender) && isListedSender(sender, policySource, world)) || (/^\d{3,6}$/.test(sender.trim()) && (TELLS_OF_A_CHARGE.test(policySource) || (second.direction === 'debit' && codeTellsOfACard(policySource)))))) return null;
    // The first reader saw a day still to come: only a reading that found the payment's own day may say otherwise.
    if (decision.reason === 'future-dated' && second.transactionDate.value === null) return null;
    const plain = plainWording(policySource, sender, second, world);
    if (staysRefused(first, policySource, plain, sender, second) && !isPlainAppRefund(first, second, policySource, world)) return null;
    event = second;
    decision = judge(second, 'world', plain);
  }
  if (decision.outcome !== 'post') return null;
  if (event.direction !== 'credit' && !exactTemplate && saysWhatBecameOfIt(policySource, event) && saysWhatBecameOfIt(withoutPayDay(policySource, worldReading(policySource, world)), event)) return null;
  // The older reader often books a payment without its shop, or takes "Explore A/C ending 2207" for one.
  // A bare "$" is money of the ledger's by now, whatever the older reader made of the sign.
  if (event === first && !exactTemplate && SHOP_FAMILIES.has(event.family)) {
    const shop = worldShop(policySource, [event.amount.value ?? decision.original], world);
    if (shop) event = { ...event, merchant: { value: shop.text.slice(0, 96), evidence: 'explicit', spans: [{ start: shop.start, end: shop.end }], alternatives: [], issues: [] } };
  }
  // "Payment of Rs. 299 received. Thank you for recharging" is no income, whoever sends it.
  if (!context.channel && !exactTemplate && event.balance.value === null && (sellerSpeaks(policySource, sender, world.country ?? null, event.merchant.value) || (event.direction === 'credit' && SOLD.test(policySource)))) return null;
  // A balance proof decided the side the words left open.
  const direction = context.settlement?.direction ?? event.direction;
  if (direction === 'credit' && readSource !== told && isStillToCome(told)) return null;
  const built = unprovenRow(source, readSource === source ? policySource : source, sender, event, direction, decision, context);
  const row = direction !== 'debit' ? built : { ...built,
    ...(worldAuthorised(policySource, world) ? { authorised: true as const } : {}), ...(worldReachedPayee(policySource, world) ? { reachedPayee: true as const } : {}) };
  if (exactTemplate) return row;
  const card = worldOwnCard(policySource, row.card?.last4 ?? null, direction, world);
  return card === undefined ? row : { ...row, card: card && { last4: card.last4, kind: card.kind } };
};

/** "Returned Purchase of SAR 50.00 …", "… at CARREFOUR. Status: Void": the bank says itself what became of the payment. */
const saysWhatBecameOfIt = (source: string, event: UniversalBankEvent): boolean => event.amount.spans.some((span) => statedOutcome(source, span) !== null);

/** "1,234.50", "20", "١٬٢٣٤٫٥٠": how banks in the UAE and Saudi Arabia print a sum. "1,23", "1.234,56" and "8 950.00" leave its size open. */
const printsPlainFigure = (source: string, event: UniversalBankEvent): boolean => event.amount.spans.every(({ start, end }) => {
  // "Amount 12.40" needs no currency from a bank at home; "CARREFOUR 89.50 DR" does.
  if (!hasBankAlertMoneyHint(source) && !/(?:amount|مبلغ|القيمة|بقيمة)[^\p{L}\d]{0,4}$/iu.test(source.slice(Math.max(0, start - 16), start))) return false;
  const figure = /\d[\d.,\s]*/u.exec(asciiDigits(source.slice(start, end)).replace(/٫/gu, '.').replace(/٬/gu, ','))?.[0].trim().replace(/[.,]$/u, '') ?? '';
  const places = /\.(\d+)$/u.exec(figure)?.[1].length ?? 0;
  return /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/u.test(figure) && places <= (event.amount.value ? currencyMinorUnits(event.amount.value.currency) ?? 2 : 2);
});

/** The app's own title for a card bill that was paid: outside spending and income, and never asked about (transfer-reconciliation.ts). */
const CARD_BILL_TITLE = 'Card payment';
/**
 * A card bill in a format nobody has proven, read on a route that could not take a settled statement back (an app's notice, the
 * iPhone): the same money as an ordinary "Card payment" row, which the person can check, move or undo like any other.
 */
export const asCheckableCardBill = (parsed: ParsedSms): ParsedSms => {
  if (parsed.kind !== 'cardPayment' || !parsed.bestEffort) return parsed;
  const { cardPaymentSide, ...row } = parsed;
  return { ...row, kind: 'transaction', type: cardPaymentSide === 'debit' ? 'expense' : 'income', merchant: CARD_BILL_TITLE,
    card: cardPaymentSide === 'debit' ? null : parsed.card };
};
/** The ledger row for an event the posting policy let through. `kept` is the text stored with it. */
const unprovenRow = (
  source: string, kept: string, sender: string, event: UniversalBankEvent, direction: UniversalBankEvent['direction'],
  decision: Extract<ReturnType<typeof decideBestEffortAutoPost>, { outcome: 'post' }>,
  context: Pick<UnprovenPostingContext, 'overrides' | 'routedMarket' | 'country'>,
): ParsedSms => {
  const instrument = event.instrument.evidence === 'explicit' ? event.instrument.value : null;
  const bill = event.family === 'card-payment';
  // The card a bill was paid for is a credit card; seen from the account that paid it, its digits say nothing of the account's.
  const card = instrument && !(bill && direction === 'debit' && instrument.kind === 'card') ? {
    last4: instrument.last4 ?? '',
    kind: bill && direction !== 'debit' ? 'credit' as const : instrument.kind === 'account' ? 'account' as const : 'unknown' as const,
  } : null;
  const transfer = event.family === 'transfer';
  // Transfer ownership is a separate reconciliation question: keep the
  // structural title so a recipient name cannot turn it into spending.
  const classified = universalRowCategory(source, event, context.overrides ?? {}, context.routedMarket ?? context.country);
  // A LatAm card-bill payment or own-account move keeps the app's own title
  // for it ("Card payment", "Own account transfer"), never a payee's.
  const ownTitle = !transfer ? null : event.issues.includes('own-accounts') ? 'Own account transfer' : latamOwnTransferTitle(kept, { sender });
  const merchant = bill ? CARD_BILL_TITLE : transfer
    ? ownTitle ?? (classified.category === 'salary' ? 'Salary' : direction === 'credit' ? 'Incoming transfer' : 'Outgoing transfer')
    : classified.merchant
      ? classified.merchant
      : event.family === 'cash-withdrawal'
        ? 'ATM withdrawal'
        : event.family === 'refund'
          ? event.issues.includes('world-cashback') ? 'Cashback' : 'Refund'
          : direction === 'credit'
            ? 'Incoming transfer'
            : event.family === 'fee' ? 'Bank fee' : 'Account debit';
  const categoryGuess: CategoryId = bill ? 'other' : classified.category;

  return {
    kind: 'transaction',
    type: direction === 'credit' ? 'income' : 'expense',
    amountFils: decision.amountFils,
    currency: decision.currency,
    ...(decision.conversion ? decision.conversion.fields : {}),
    bestEffort: decision.marker,
    merchant,
    date: decision.date,
    dueDay: null,
    minDueFils: null,
    card: card && card.last4 ? card : null,
    reference: null,
    // A salary credit is income whose purpose the wording states; marking it
    // a transfer stored it with isTransfer and kept it out of Income entirely.
    transferHint: bill || (transfer && classified.category !== 'salary'),
    snapshotFils: null,
    snapshotKind: null,
    categoryGuess,
    categoryDeliberate: bill || classified.deliberate,
    raw: kept.trim(),
  };
};

/**
 * A sender name some Gulf bank shares with the same institution elsewhere.
 *
 * HSBC sends as "HSBC" in the UAE and in the UK. The router already sees
 * this and reports the sender as overlapping, with a non-Gulf market among
 * the candidates. When that happens on a non-Gulf ledger and the alert's own
 * money is not AED/SAR, the name is not UAE evidence: treating it as one sent
 * a UK customer's GBP salary down the strict Gulf fallback, which refused it.
 * A Gulf-only name (FAB, ADCB) is never overlapping and stays launch evidence.
 */
const sharedSenderOutsideGulf = (
  source: string,
  inspection: UniversalAlertReview | null,
  pinnedCurrency: string | null,
  sender = '',
): boolean => {
  if (!pinnedCurrency || pinnedCurrency === 'AED' || pinnedCurrency === 'SAR' ||
    detectLaunchMarketFromAlert(source, '') !== null) return false;
  if (inspection?.route.decision === 'ambiguous') {
    return inspection.route.candidates.some((candidate) => candidate.market !== 'AE' && candidate.market !== 'SA');
  }
  // "NCB" is a bank in Libya, in Jamaica and in Saudi Arabia, and FAB one in Egypt too: where the reader lives in none of the two and
  // every sum is in the money of the ledger, their own country's bank wrote.
  const here = getActiveCountry();
  if (here && here !== 'AE' && here !== 'SA') {
    const sums = scanWorldMoney(source, { country: here, ledgerCurrency: pinnedCurrency }).filter(({ unit }) => unit !== null);
    if (sums.length ? sums.every(({ readings }) => readings.length === 1 && readings[0].currency === pinnedCurrency) : PLAIN_SUM.test(source)) return true;
  }
  // Routing never ran (the review gate only knows ~20 ISO codes, so an HKD or
  // THB alert returns no inspection): a worldwide institution's name plus ONE
  // ISO code that is the pinned non-Gulf currency is still not UAE evidence.
  // An app is labelled with its country ("HSBC HK"), and money may carry a symbol instead of a code.
  const named = sender.replace(/\s+(?:[A-Z]{2,3}|Hong Kong|Singapore|Malaysia|India|Malta|Australia|Canada|M[eé]xico|Egypt)$/u, '');
  if (inspection !== null || !(hasUniversalInstitutionSender(sender) || hasUniversalInstitutionSender(named))) return false;
  const units = scanWorldMoney(source, { country: worldCountry(getActiveCountry(), pinnedCurrency), ledgerCurrency: pinnedCurrency }).filter(({ unit }) => unit !== null);
  if (units.length > 0 && units.every(({ readings }) => readings.length === 1 && readings[0].currency === pinnedCurrency)) return true;
  const codes = new Set([...source.matchAll(/(?<![A-Za-z])([A-Z]{3})(?![A-Za-z])/gu)]
    .map((match) => match[1]).filter((code) => currencyMinorUnits(code) !== null));
  return codes.size === 1 && codes.has(pinnedCurrency);
};

/**
 * UAE/SAUDI sender and wording policy, after the regional grammar:
 *  - smishing, fraud prompts and not-a-new-movement wording never post,
 *    including when the sender label names a registered bank;
 *  - a present unverified sender (phone, e-mail or generic header) waits
 *    in Review, even when the body looks exactly like a bank template;
 *  - a blank sender or Wafra transport placeholder retains the grammar, but
 *    a credit must name the person's OWN account or card by its tail
 *    (namesOwnInstrumentTail: never a payer's "from account XXXX9876"; a
 *    field-labelled "To: **1234" counts), or it is not auto-posted: it waits
 *    in Review with its amount (heldLaunchCreditForReview, auto-import.ts).
 * The parser's own card identity is NOT evidence on a credit: it reads a
 * payer's "from card 1234" as readily as the reader's. A debit without an own
 * tail must not be an unaccounted debit (isUnaccountedDebit); a blank sender
 * includes Wafra's own transport labels (isAbsentAlertSender).
 * Other named headers keep the grammar's decision after the wording guard.
 */
// A credit must name the reader's own tail; a debit leaves the reader's own
// card, so the grammar's card tail counts, and without any tail it must still
// not be an unaccounted debit (isUnaccountedDebit, best-effort-autopost.ts).
// An old iPhone message has no sender. What is left on the account, the bank's name or reference, or the bank's own form
// ("حوالة واردة / بـSAR 64 / لـ2211 / من3322;NAME / 26/10/11 21:47") stand in for it, as in every other country:
// an incoming transfer is asked about on its own row, outside income, until the person answers.
const FORM_FIELD = /(?:^|[\n;،,\s])(?:(?:ال)?مبلغ|بـ|لـ|لحساب(?:ك|كم)?|الحساب|حساب\s+المرسل|[اإ]لى|الي|من|في|(?:ال)?رصيد|عبر|البطاق[ةه]|آيبان|amount|from|to|at|on|date|via|by|iban|acc(?:ount)?|card|balance|sender(?:\s+name)?|ref(?:erence)?(?:\.?\s?no\.?)?)\s?[:：]|(?:^|\s)(?:بـ|لـ|من)\s?(?=[\d*A-Z])/giu;
const DAY_AND_TIME = /\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}\D{1,12}\d{1,2}:\d{2}/u;
/** "**2211", "من2211*", "لبطاقتك التي تنتهي بـ 2211": digits the bank has shortened. */
const SHORTENED_DIGITS = /[*•xX×]{1,}\s?\d{3,4}(?!\d)|(?<!\d)\d{3,4}\s?[*•]|المنتهي[ةه]?\s+بـ?\s?\d{4}/u;
const isBanksForm = (source: string): boolean => {
  const fields = source.match(FORM_FIELD)?.length ?? 0;
  return fields >= 3 || (DAY_AND_TIME.test(source) && (fields >= 1 || SHORTENED_DIGITS.test(source))) ||
    /(?:لحساب|لبطاقت|حساب|بطاقت)(?:ك|كم)\s*(?:رقم\s*)?(?:[*•xX×]{1,}\s?\d{3,4}|المنتهي[ةه]?\s+بـ?\s?\d{4})/u.test(source);
};
const launchMovementAccounted = (source: string, sender: string, parsed: ParsedSms): boolean =>
  parsed.type === 'income' ? namesReaderInstrument(source, 'credit') ||
    (isAbsentAlertSender(sender) && !asksToCallBack(source) && (parsed.snapshotFils !== null || isBanksForm(source) || bankTellsOfMoney(source)))
    : !isUnaccountedDebit(source, sender, parsed.card?.last4, () => recordCorroboratesDebit(parsed) ||
      eventCorroboratesDebit(source, inspectUniversalBankEvent(source, { sender })), true) ||
      // "AED 64.00 was deducted from your account at a POS terminal. More at www.emiratesislamic.ae": the bank's own address.
      (isAbsentAlertSender(sender) && !NOT_YOU.test(source) && (speaksForItsBank(source) || leadsToBanksOnly(source, getActiveCountry(), isBanksHostName)));
/** No attested sender, or a phone number, e-mail or generic word. */
export const isUnaccountableLaunchSender = (sender: string): boolean =>
  isAbsentAlertSender(sender) || isUnverifiedAlertSender(sender);
/**
 * Credits held for an unverified sender, or an absent sender without an own
 * tail, wait in Review with their amount. Scam wording remains refused.
 */
export const isHeldLaunchMovement = (source: string, sender: string, parsed: ParsedSms | null): boolean =>
  !!parsed && isUnaccountableLaunchSender(sender) && parsed.kind === 'transaction' &&
  !isNotAutoPostableMoney(source) && (isUnverifiedAlertSender(sender) || !launchMovementAccounted(source, sender, parsed));
const launchSenderAnswersFor = (source: string, sender: string, parsed: ParsedSms): boolean => {
  // A familiar sender label cannot make a smishing call-to-action settled
  // money. Apply the same wording guard as the worldwide posting policy.
  const provedSettlement = parsed.kind === 'cardPayment' && parsed.transferHint === true &&
    parsed.card?.kind === 'credit' && /^\d{4}$/u.test(parsed.card.last4) &&
    parsed.currency === pinnedLedgerCurrencyCode() && parsed.fxSource !== 'fallback' &&
    isSafeCardRepaymentReviewSource(source) && !hasNonCompletedWording(source, null, sender);
  if (isNotAutoPostableMoney(withoutUncompletedRequestNotes(source)) && !provedSettlement) return false;
  if (!isAbsentAlertSender(sender)) return !isUnverifiedAlertSender(sender);
  if (parsed.kind !== 'transaction') return true;
  return launchMovementAccounted(source, sender, parsed);
};

export interface LaunchAlertSession {
  inspect(source: string, sender: string): UniversalAlertReview | null;
  parse(
    source: string,
    sender: string,
    inspection?: UniversalAlertReview | null,
    forcedMarket?: string,
    observedAt?: number,
    channel?: AlertChannel,
  ): ParsedSms | null;
  /**
   * Unproven-format posting ONLY (never the AE/SA launch grammar). For capture
   * channels that were review-only for non-launch senders: the result, when
   * any, carries the `bestEffort` marker; null means Review as before.
   */
  /**
   * `settlement`: the account's own balance proved this message settled
   * (template-induction InductionSettlement, 'proven'). It stands in for the
   * status and side only; every guard of the unproven path still runs.
   */
  parseUnproven(
    source: string,
    sender: string,
    inspection?: UniversalAlertReview | null,
    observedAt?: number,
    settlement?: BalanceSettlement | null,
    /** An app's notice, where the phone does not say whose (an iPhone's notification automation). */
    channel?: AlertChannel,
  ): ParsedSms | null;
  /**
   * The universal reading the unproven path would judge, for a settlement
   * proof to pick its figures from (amount, balance, the words' side). Never
   * a posting: null where that path would not read the message at all.
   */
  readForSettlement(source: string, sender: string, inspection?: UniversalAlertReview | null, observedAt?: number): UniversalBankEvent | null;
  /**
   * What a layout is kept or compared with (confirmed-layout.ts): null where no answer about a message may add the next one
   * by itself, as from a private number or under a format of the UAE and Saudi Arabia that is read by its own rules.
   */
  layoutView(source: string, sender: string, observedAt?: number, channel?: AlertChannel): LayoutView | null;
  /** The row for a message whose layout the person confirmed. Its words, its sender and its figures have been answered for. */
  parseConfirmed(source: string, sender: string, hit: ConfirmedLayoutMatch, observedAt?: number, channel?: AlertChannel): ParsedSms | null;
  detectedMarket(): 'AE' | 'SA' | null;
}

/** The Gulf's phone companies write about cards and balances as well, and a short code names nobody there: neither is a bank. */
const NO_GULF_BANK = /^(?:e&|etisalat|du|virgin\s*mobile(?:\s*uae)?|stc|mobily|zain(?:\s*ksa)?|lebara|salam(?:\s*mobile)?)$|^\+?[\d\s-]+$/i;

/**
 * One ordered capture session's launch-parser policy.
 *
 * Keeping routing, global-issuer refusal and the single Gulf-market lock here
 * lets the phone scanner and the private corpus audit execute exactly the same
 * decision. The session is intentionally stateful: once a corpus establishes
 * UAE or Saudi, a conflicting alert cannot silently switch money systems.
 */
export const createLaunchAlertSession = ({
  overrides,
  regionHint = null,
  pinnedCurrency = pinnedLedgerCurrencyCode(),
  activeMarket = getActiveMarket().id,
  fxLookup = (base, quote, date) => cachedReferenceQuote(base, quote, date),
  bestEffort = { enabled: bestEffortAutoPostEnabled(), country: getActiveCountry() },
}: {
  overrides: Record<string, CategoryId>;
  regionHint?: string | null;
  pinnedCurrency?: string | null;
  activeMarket?: string;
  /** Network-free dated rate lookup; defaults to rates already fetched this session. */
  fxLookup?: ParseFxLookup;
  /** Unproven-format policy inputs; defaults mirror the persisted setting and country. */
  bestEffort?: { enabled: boolean; country: string | null };
}): LaunchAlertSession => {
  const actualPinned = pinnedLedgerCurrencyCode();
  const pinnedExponent = pinnedCurrency
    ? pinnedCurrency === actualPinned
      ? ledgerCurrencyExponent()
      : currencyMinorUnits(pinnedCurrency)
    : null;
  let sessionMarket: 'AE' | 'SA' | null =
    pinnedCurrency === 'AED' ? 'AE' : pinnedCurrency === 'SAR' ? 'SA' : null;
  let detected: 'AE' | 'SA' | null = null;

  const inspect = (source: string, sender: string): UniversalAlertReview | null => {
    if (hasPersonalMessagePrefix(source, sender) || hasNegatedPrincipalMovement(source)) return null;
    // A bare "دينار" or "kr" hints at no country, but the bank that wrote it says whose money it cannot be.
    if (!REVIEW_MONEY_HINT.test(source) && (LAUNCH_MONEY_HINT.test(source) || !signedByKnownBank({ source, sender }))) return null;
    // A launch-tested issuer can quote any foreign transaction currency. Its
    // exact sender evidence already outranks that currency, and the universal
    // result cannot change the launch parser's decision. Avoid walking every
    // worldwide institution grammar for the common UAE/Saudi foreign-card
    // path; unknown and overlapping senders still take the full safe route.
    if (detectLaunchMarketFromSender(sender) && !hasUniversalInstitutionSender(sender)) return null;
    try {
      return inspectUniversalAlert({ source, sender, regionHint, ...homeBanking(bestEffort.country, pinnedCurrency) });
    } catch {
      return null;
    }
  };

  // Internal evidence adapter for the mature Gulf grammar. It is deliberately
  // not exposed on LaunchAlertSession: callers get one parser (`parse`) in
  // every country. Regional knowledge enriches that one decision instead of
  // becoming a second parser API with different behavior.
  const parseRegionalEvidence = (
    source: string,
    sender: string,
    inspection: UniversalAlertReview | null = null,
    forcedMarket?: string,
    observedAt?: number,
  ): Extract<BankAlertInterpretation, { outcome: 'parsed' }> | null => {
    if (pinnedCurrency && pinnedCurrency !== 'AED' && pinnedCurrency !== 'SAR') return null;
    // Most phone inbox rows are ordinary conversations, OTP-free service
    // notices, delivery updates, etc. On an AED/SAR ledger the old path still
    // ran the full launch-bank grammar over every one of them because the
    // active market supplied a default even when the message carried no money
    // or banking evidence. During a 10k-message history import that is a large
    // amount of pure CPU work. Fail fast only when BOTH broad evidence gates
    // are absent. Known launch/global institution senders remain eligible via
    // hasGenericBankAlertContext even when an unusual template omits currency.
    const moneyHint = hasBankAlertMoneyHint(source);
    // Automatic ledger rows always need an explicit monetary value. Sender
    // identity alone is enough for Review routing, but it cannot manufacture an
    // amount. In the 30k corpus 1,981 regional-interpreter calls had no money
    // evidence and not one produced a parsed row, so keep them out of the hot
    // auto-parse path and let the refusal/review seam handle them.
    if (!moneyHint) return null;
    if (
      inspection?.route.decision === 'single' &&
      inspection.route.market !== 'AE' &&
      inspection.route.market !== 'SA'
    ) return null;
    const routed = forcedMarket === 'AE' || forcedMarket === 'SA'
      ? forcedMarket
      : inspection?.route.decision === 'single' &&
          (inspection.route.market === 'AE' || inspection.route.market === 'SA')
        ? inspection.route.market
        : detectLaunchMarketFromAlert(source, sender);
    if (moneyHint && !routed) return null;
    const desired = routed ?? sessionMarket ?? activeMarket;
    if (desired !== 'AE' && desired !== 'SA') return null;
    if (sessionMarket && desired !== sessionMarket) return null;
    const interpretation = interpretBankAlert({
      source,
      sender,
      market: desired,
      overrides,
      observedAt,
    });
    const result = interpretation.outcome === 'parsed' ? interpretation : null;
    if (result && routed) {
      sessionMarket ??= routed;
      detected = routed;
    }
    return result;
  };

  const singleRoute = (inspection: UniversalAlertReview | null): string | null =>
    inspection?.route.decision === 'single' ? inspection.route.market : null;
  const worldOf = (inspection: UniversalAlertReview | null, observedAt?: number, channel?: AlertChannel, app?: string): WorldEventContext =>
    worldContext(bestEffort.country, singleRoute(inspection), pinnedCurrency, observedAt, channel, app, inspection?.route.foreignBank);
  /** The person's own country, or the bank's, writes money this way; the older hints know fewer spellings. */
  const mayHoldLocalMoney = (source: string, inspection: UniversalAlertReview | null): boolean =>
    mayHoldWorldMoney(source, worldCountry(singleRoute(inspection) ?? bestEffort.country, pinnedCurrency));
  const reportsPayment = (source: string, world: WorldEventContext): boolean =>
    worldMovement(withoutSideStories(countryReadSource(source, bestEffort.country), !!(world.app || world.wallet)), world) !== null;
  /**
   * "Recibiste 490,000.", "TRANSACAO APROVADA CARTAO FINAL 3443, REST SAKURA, 49,27": some banks never print a unit. The sum is
   * money when the reader finds a finished payment around it, and never in what a private number writes.
   */
  const tellsPlainSum = (source: string, sender: string, inspection: UniversalAlertReview | null, observedAt?: number, channel?: AlertChannel): boolean =>
    (PLAIN_SUM.test(source) || tellsWholeSum(source)) && (channel?.kind === 'app' || !isPrivateNumber(sender)) &&
    reportsPayment(source, worldOf(inspection, observedAt, channel));

  /**
   * What a UAE or Saudi bank reports in words the regional grammar was never taught: a receipt in a new layout ("Online
   * Purchase / Amount: SAR 115.00 / Card: *0150 / At: …"), a sentence of its own ("You have made a purchase of AED 97.99 on
   * your card ending 8632 at …"), a refund, a transfer that came in. The worldwide reader supplies the fields, the usual
   * sender and posting policies decide, and the row carries the "check" marker. A message that grammar turned down for its
   * meaning (launchGrammarRefuses) is not read again, nor a figure these banks never print ("AED 1,23").
   *
   * The phone's own wallet ("Costa Coffee / AED 27.00 with Visa •••• 7745") reports a tap that went through, here as in
   * every other country: the bank's alert for the same card and amount then takes the tap's place (wallet-tap-pairs.ts).
   */
  const parseSecondReading = (source: string, sender: string, observedAt?: number, channel?: AlertChannel): ParsedSms | null => {
    if (!bestEffort.enabled || (pinnedCurrency !== 'AED' && pinnedCurrency !== 'SAR')) return null;
    const home = pinnedCurrency === 'AED' ? 'AE' : 'SA';
    const tap = channel?.kind === 'wallet';
    const named = detectLaunchMarketFromSender(sender);
    // "Amount 12.40": a bank that signs its messages need not name the money it always means.
    const receipt = tap || isReceiptLayout(source);
    // Whichever bank's or wallet's app it is: the person installed it, and its name (or, on an iPhone, the person) says what it is.
    const app = channel?.kind === 'app' && (sender === AN_APP || namesFinanceSender(sender));
    if (!tap && (named ?? (isAbsentAlertSender(sender) || app ? home : null)) !== home) return null;
    if (!receipt && ((!named && !hasBankAlertMoneyHint(source) && !(isAbsentAlertSender(sender) && isBanksForm(source)) &&
      // "$82.24 spent at …": a card in dollars, told by its own app.
      !(app && mayHoldWorldMoney(source, home))) || launchGrammarRefuses(source, sender, home))) return null;
    const world = worldContext(home, null, pinnedCurrency, observedAt, channel);
    const event = worldMovement(source, world);
    // "Payment received AED 80.00", "Your payment has been received": no side is named, and only the person knows it.
    if (!tap && isDestinationFreePaymentReceipt(source)) return null;
    if (event?.status !== 'posted' || (tap && (event.family !== 'purchase' || event.direction !== 'debit')) || (!receipt && !printsPlainFigure(source, event))) return null;
    if (event.direction === 'credit' && receipt && !tap && (isNonCashNotice(source) || statesOpenCredit(source))) return null;
    if (event.direction !== 'credit' && saysWhatBecameOfIt(source, event)) return null;
    const decision = decideBestEffortAutoPost({
      source: plainWording(source, sender, event, world), sender, event, enabled: true, country: home, routedMarket: null, launchSenderMarket: null,
      ledgerCurrency: pinnedCurrency, ledgerExponent: pinnedExponent, observedAt, fxLookup, ownInstrument: worldNamesOwnTail(source, world, isAbsentAlertSender(sender)),
      accounted: isAbsentAlertSender(sender) && event.direction === 'credit' && (isBanksForm(source) || bankTellsOfMoney(source)),
      bankLinks: isAbsentAlertSender(sender) && leadsToBanksOnly(source, home, isBanksHostName),
      cardBill: event.family === 'card-payment', formatPrefix: 'world',
    });
    if (decision.outcome !== 'post') return null;
    const row = unprovenRow(source, source, sender, event, event.direction, decision, { overrides, routedMarket: null, country: home });
    return launchSenderAnswersFor(source, sender, row) ? row : null;
  };

  const parse = (
    source: string,
    sender: string,
    inspection: UniversalAlertReview | null = null,
    forcedMarket?: string,
    observedAt?: number,
    channel?: AlertChannel,
  ): ParsedSms | null => {
    if (moneyNoticeKind(source) || hasPersonalMessagePrefix(source, sender) || hasNegatedPrincipalMovement(source)) return null;
    // "تم تعديل الحد اليومي … إلى 20,000.00 ريال": the new limit is not money spent.
    if (isLimitChangeNotice(source)) return null;
    // A BNPL provider's restatement of a bank card charge (see
    // bnpl-providers.ts). The regional path already refuses it; the
    // worldwide fallback below must not resurrect it on an unpinned ledger.
    if (isBnplProviderSource(sender)) return null;
    const local = parseRegionalEvidence(source, sender, inspection, forcedMarket, observedAt)?.parsed ?? null;
    if (local) return launchSenderAnswersFor(source, sender, local) ? local : null;
    const second = parseSecondReading(source, sender, observedAt, channel);
    if (second) return second;
    // The worldwide parser is intentionally broader and therefore more
    // expensive. Ordinary conversations, delivery updates and generic service
    // SMS must not pay that cost after the launch parser already failed fast.
    // Money evidence OR bank-alert context is sufficient to preserve the
    // bank-agnostic universal seam for unknown institutions and countries.
    // Same rule for the worldwide parser: without explicit money it cannot
    // create a valid ledger row. Bank context is still consumed by the review
    // pipeline after this function returns null. The person's own country
    // may supply money a bare "R" or a currency-less UPI alert states.
    const gulfLedger = pinnedCurrency === 'AED' || pinnedCurrency === 'SAR';
    if (!hasBankAlertMoneyHint(source) && !countryMoneyHint(source, bestEffort.country) &&
      !matchLatamTemplate(source, { sender }) &&
      (gulfLedger || (!mayHoldLocalMoney(source, inspection) && !tellsPlainSum(source, sender, inspection, observedAt, channel)))) return null;
    if (!shouldTryUniversalPosting(source, sender) && (gulfLedger || !reportsPayment(source, worldOf(inspection, observedAt, channel, sender)))) return null;
    /**
     * ONE PUBLIC PARSER, WITH A MATURE LOCAL EVIDENCE PACK.
     *
     * On AED/SAR ledgers the AE/SA deterministic grammar has years of
     * high-specificity bank/biller/statement knowledge. If that pack refuses a
     * message, the broader worldwide grammar may still inspect it for Review,
     * but it must not silently resurrect the same message as a brand-new
     * posting. The 30k UAE corpus proved why: doing so recovered 197 rows but
     * introduced 139 high-confidence non-posting false positives, dominated by
     * temporary holds and promotions.
     *
     * This is not a second user-facing parser. LaunchAlertSession.parse remains
     * the single production entry point. The AE/SA pack is simply stronger
     * evidence inside that parser. A positively routed non-Gulf institution is
     * still allowed to use universal posting even when the user's current
     * device/region is Gulf.
     */
    const universalRouteIsNonGulf =
      inspection?.route.decision === 'single' &&
      inspection.route.market !== 'AE' &&
      inspection.route.market !== 'SA';
    // See sharedSenderOutsideGulf: a multinational sender name is not UAE
    // evidence for a non-Gulf alert on a non-Gulf ledger.
    const namedLaunchMarket = detectLaunchMarketFromSender(sender);
    const launchSenderMarket = namedLaunchMarket &&
      !sharedSenderOutsideGulf(source, inspection, pinnedCurrency, sender) ? namedLaunchMarket : null;
    // A single ordered capture/history session cannot change Gulf markets
    // through the broad universal fallback after regional evidence already
    // locked it. Without this guard, 50 UAE messages could establish AE and a
    // later Saudi sender could bypass that lock only because the mature Saudi
    // adapter correctly refused to switch sessionMarket.
    if (sessionMarket && launchSenderMarket && launchSenderMarket !== sessionMarket) return null;
    if (gulfLedger && (launchSenderMarket === 'AE' || launchSenderMarket === 'SA')) return null;
    if (gulfLedger && !universalRouteIsNonGulf) return null;
    const routedMarket = inspection?.route.decision === 'single' ? inspection.route.market : null;
    // UAE/Saudi evidence (sender or route) is never an "unverified format":
    // keep the strict, unmarked seam that shipped before, independent of the
    // best-effort setting.
    if (launchSenderMarket === 'AE' || launchSenderMarket === 'SA' ||
      routedMarket === 'AE' || routedMarket === 'SA') {
      return parseUniversalLaunchStrict(source, sender, pinnedCurrency, pinnedExponent, fxLookup, observedAt,
        overrides, launchSenderMarket ?? routedMarket);
    }
    return parseUniversalPostedEvent(source, sender, pinnedCurrency, pinnedExponent, fxLookup, observedAt, {
      enabled: bestEffort.enabled,
      country: bestEffort.country,
      routedMarket,
      launchSenderMarket: null,
      overrides,
      institution: routedInstitution(inspection),
      inspection,
      channel,
    });
  };

  const parseUnproven = (
    source: string,
    sender: string,
    inspection: UniversalAlertReview | null = null,
    observedAt?: number,
    settlement: BalanceSettlement | null = null,
    channel?: AlertChannel,
  ): ParsedSms | null => {
    // "Paid £2.80 at Transport for London" is a friend's text, or Revolut's notice: nobody chats through a bank's app.
    if (moneyNoticeKind(source) || hasPersonalMessagePrefix(source, channel ? AN_APP : sender) || hasNegatedPrincipalMovement(source)) return null;
    if (!bestEffort.enabled) return null;
    // Same rule as parse(): an SMS from a BNPL provider's sender ID reaches
    // this path (it is no launch-bank sender) and must not post as an
    // "unverified format" either.
    if (isBnplProviderSource(sender)) return null;
    // Nu Colombia's transfer-in prints a bare amount; only its exact template
    // (with Nu Colombia identity) makes that money.
    if (!hasBankAlertMoneyHint(source) && !countryMoneyHint(source, bestEffort.country) &&
      !matchLatamTemplate(source, { sender }) && !mayHoldLocalMoney(source, inspection) &&
      !tellsPlainSum(source, sender, inspection, observedAt, channel)) return null;
    // Posting words are what a settlement proof stands in for: the balance moved.
    if ((!settlement || settlement.basis === 'checking') && !shouldTryUniversalPosting(source, sender) &&
      !reportsPayment(source, worldOf(inspection, observedAt, channel))) return null;
    const routedMarket = inspection?.route.decision === 'single' ? inspection.route.market : null;
    // Same rule as parse(): see sharedSenderOutsideGulf.
    const namedLaunchMarket = detectLaunchMarketFromSender(sender);
    const launchSenderMarket = namedLaunchMarket &&
      !sharedSenderOutsideGulf(source, inspection, pinnedCurrency, sender) ? namedLaunchMarket : null;
    // AE/SA formats are PROVEN: when the mature grammar refused one, or the
    // alert is routed there, that refusal is the evidence. Never best-effort.
    if (launchSenderMarket || routedMarket === 'AE' || routedMarket === 'SA') return null;
    const gulfLedger = pinnedCurrency === 'AED' || pinnedCurrency === 'SAR';
    // "Khaleeji", "NewBankKSA": a bank no list has yet, over the reader's own card, account or balance, is judged as in every
    // other country. What the regional grammar turns down for its meaning stays out all the same.
    if (gulfLedger && routedMarket === null && (channel || isAbsentAlertSender(sender) || isUnverifiedAlertSender(sender) || NO_GULF_BANK.test(sender.trim()) ||
      isBrandName(sender, pinnedCurrency === 'AED' ? 'AE' : 'SA') || !tellsOwnAccount(source) ||
      launchGrammarRefuses(source, sender, pinnedCurrency === 'AED' ? 'AE' : 'SA'))) return null;
    // A best-effort row must never make an import batch mixed-currency.
    if (!pinnedCurrency) return null;
    return parseUniversalPostedEvent(source, sender, pinnedCurrency, pinnedExponent, fxLookup, observedAt, {
      enabled: bestEffort.enabled,
      country: bestEffort.country,
      routedMarket,
      launchSenderMarket,
      overrides,
      institution: routedInstitution(inspection),
      inspection,
      settlement,
      channel,
    });
  };

  // The event parseUniversalPostedEvent judges, read the same way, behind the
  // same cheap gates; no posting decision is made here.
  const readForSettlement = (
    source: string,
    sender: string,
    inspection: UniversalAlertReview | null = null,
    observedAt?: number,
  ): UniversalBankEvent | null => {
    if (moneyNoticeKind(source) || hasPersonalMessagePrefix(source, sender) || hasNegatedPrincipalMovement(source)) return null;
    if (!bestEffort.enabled || !pinnedCurrency || isBnplProviderSource(sender)) return null;
    if (!hasBankAlertMoneyHint(source) && !countryMoneyHint(source, bestEffort.country) && !mayHoldLocalMoney(source, inspection)) return null;
    try {
      const readSource = countryReadSource(source, bestEffort.country);
      const event = inspectUniversalBankEvent(readSource,
        { ...universalSourceParseContext(inspection, sender, bestEffort.country), ...messageDayContext(observedAt) });
      // Whole and settled, or refused outright: the older reading stands.
      if (event.status === 'posted' && readsWhole(event) && !refusedOutright(event)) return event;
      const world = worldOf(inspection, observedAt);
      const read = worldMovement(readSource, world);
      return read && !staysRefused(event, readSource, plainWording(readSource, sender, read, world), sender) ? read : event;
    } catch { return null; }
  };

  /** Where the ledger is kept in dirhams or riyals, or a bank of those countries wrote, the launch grammar decides. */
  const readsAtLaunch = (source: string, sender: string, inspection: UniversalAlertReview | null): boolean => {
    const routed = singleRoute(inspection);
    return pinnedCurrency === 'AED' || pinnedCurrency === 'SAR' || routed === 'AE' || routed === 'SA' ||
      (detectLaunchMarketFromSender(sender) !== null && !sharedSenderOutsideGulf(source, inspection, pinnedCurrency, sender));
  };
  const layoutView: LaunchAlertSession['layoutView'] = (source, sender, observedAt, channel) => {
    if (!bestEffort.enabled || !pinnedCurrency || isBnplProviderSource(sender) || moneyNoticeKind(source) ||
      hasPersonalMessagePrefix(source, channel ? AN_APP : sender) || hasNegatedPrincipalMovement(source)) return null;
    const inspection = inspect(source, sender);
    if (readsAtLaunch(source, sender, inspection) || (isPrivateNumber(sender) && !/^(?:ZA|TW)$/.test(singleRoute(inspection) ?? bestEffort.country ?? ''))) return null;
    const world = worldOf(inspection, observedAt, channel, sender);
    const view = worldLayoutView(source, world);
    return view && { ...view, money: { country: world.country, ledgerCurrency: pinnedCurrency } };
  };
  const parseConfirmed: LaunchAlertSession['parseConfirmed'] = (source, sender, hit, observedAt, channel) => {
    if (!bestEffort.enabled || !pinnedCurrency) return null;
    const inspection = inspect(source, sender);
    const routedMarket = singleRoute(inspection);
    const world = worldOf(inspection, observedAt, channel, sender);
    const event = worldConfirmed(source, world, hit);
    if (!event) return null;
    const decision = decideBestEffortAutoPost({
      source, sender, event, enabled: true, country: bestEffort.country, routedMarket, ledgerCurrency: pinnedCurrency, ledgerExponent: pinnedExponent,
      observedAt, fxLookup, confirmed: true, cardBill: event.family === 'card-payment',
    });
    if (decision.outcome !== 'post') return null;
    const row = unprovenRow(source, source, sender, event, hit.direction, decision, { overrides, routedMarket, country: bestEffort.country });
    const card = worldOwnCard(source, row.card?.last4 ?? null, hit.direction, world);
    const told = withOpenPurpose(detailed(card === undefined ? row : { ...row, card: card && { last4: card.last4, kind: card.kind } }, source, world), source);
    return told && { ...told, learnedFormatId: hit.templateId };
  };

  // All exits, including semantic reconstruction and early request-note
  // reparsing, pass the same original-text credit veto.
  const guard = (reader: typeof parse): typeof parse => (source, sender, inspection, forcedMarket, observedAt, channel) =>
    withOpenPurpose(detailed(judged(reader, source, sender, inspection, forcedMarket, observedAt, channel), source, worldOf(inspection ?? null, observedAt, channel)), source);
  const detailed = (parsed: ParsedSms | null, source: string, world: WorldEventContext): ParsedSms | null => withBusiness(withShop(withOwnMoney(withOwnCard(parsed, source, world), source, world), source, world, overrides), source, world, overrides);
  const judged = (reader: typeof parse, ...[source, sender, inspection, forcedMarket, observedAt, channel]: Parameters<typeof parse>): ReturnType<typeof parse> => {
    if (finalMovementRefusal(source)) return null;
    const holdCredit = hasUnsettledCreditToken(source);
    if (mentionsCredit(source) && hasConditionalDebitLead(source)) return null;
    const result = reader(source, sender, inspection, forcedMarket, observedAt, channel);
    // Every reader, semantic reconstruction included: a separate sentence that declines or reverses this movement.
    if (isVetoedByOwnMovementStatus(source, result)) return null;
    // "تم شراء بمبلغ … أوقف البطاقة هنا: https://…": a text under a bank's borrowed name that wants its reader at an address of its own.
    if (result?.kind === 'transaction' && !channel && (pinnedCurrency === 'AED' || pinnedCurrency === 'SAR') &&
      leadsAstray(source, sender, pinnedCurrency === 'AED' ? 'AE' : 'SA', isBanksHostName)) return null;
    // "Upcoming payment" over "Netflix subscription AED 39.00": that grammar was made for texts, which carry no heading.
    const heading = channel?.title ?? channel?.heading;
    // "… Your refund request is pending.", "Your transaction pending approval is separate.": what these rules have set aside for this payment before.
    const itself = withoutUncompletedRequestNotes(withoutUnrelatedPendingTransactionStatus(source));
    const headed = heading && source.startsWith(`${heading}\n`) ? `${heading} ${source.slice(heading.length + 1)}` : source;
    if (result?.kind === 'transaction' && (!result.bestEffort || (!!channel?.heading && !channel.title)) && (pinnedCurrency === 'AED' || pinnedCurrency === 'SAR') &&
      ((heading && worldHeadingHoldsBack(headed, heading, worldOf(inspection ?? null, observedAt, channel && { ...channel, title: heading }))) || [worldOnlyOwes, worldOnlyPaper, worldSaysNoPayment].some((tells) => tells(itself, worldOf(inspection ?? null, observedAt, channel))))) return null;
    // "شراء بمبلغ 38 ريال قطري": another country's riyals, which the other reader counts in the reader's own.
    if (result?.kind === 'transaction' && !result.bestEffort && (pinnedCurrency === 'AED' || pinnedCurrency === 'SAR') &&
      worldNamesOtherMoney(source, result.originalCurrency ?? result.currency, worldOf(inspection ?? null, observedAt, channel))) return parseSecondReading(source, sender, observedAt, channel);
    // The UAE and Saudi grammar knows its banks' words ("credited to your du account" is a bill paid). Where the other reader finds
    // the money coming in ("CREDIT: AED 15,000.00 to A/C …", "عكس شراء"), it is no spending: counted as income where the text says so, else asked.
    const known = result?.kind === 'transaction' && result.type === 'expense' && !result.bestEffort;
    const processed = known ? PROCESSED_TO_CARD.exec(source)?.[1].replace(/,/g, '') : undefined;
    if (known && processed && Math.round(Number(processed) * 100) === (result.originalMinorUnits ?? result.amountFils)) return null;
    const came = SAYS_MONEY_CAME.test(source);
    // "AED 500.00 transferred from your account XXXX1111 to your account XXXX2222": it came in as well, and is counted neither way.
    if (known && result.merchant !== 'Own account transfer' && (came || WAS_REVERSED.test(source) || OPENS_WITH_NO_SPENDING.test(source) || NAMES_BOTH_ENDS.test(source)) && worldOverrules(source, 'debit', worldOf(inspection ?? null, observedAt, channel))) {
      // "تصحيح سحب نقدي / مبلغ 91.72 SAR / مدى *0002": a withdrawal put right is money that came back.
      const other = came ? parseSecondReading(source, sender, observedAt, channel) : null;
      return other?.kind === 'transaction' && other.type === 'income' && !holdCredit ? other : null;
    }
    // "رواتب العمالة المنزلية … إلى: MARIA CRUZ", "AED 750.00 has been credited to the account of OMAR SALEM": no money of the reader's came in.
    const toSomebody = result?.kind === 'transaction' && result.type === 'income' && !result.bestEffort ? worldPaidSomebody(source, worldOf(inspection ?? null, observedAt, channel)) : null;
    if (toSomebody) {
      const other = toSomebody === 'wages' ? parseSecondReading(source, sender, observedAt, channel) : null;
      return other?.kind === 'transaction' && other.type === 'expense' ? other : null;
    }
    // "Credit Card payment of AED 77.00 at NORTH MARKET approved": a purchase, where these rules know the words as the card's bill or as a transfer.
    if (((known && (result.merchant === CARD_BILL_TITLE || result.transferHint)) || (result?.kind === 'cardPayment' && result.cardPaymentSide !== 'receipt' && !result.bestEffort && (pinnedCurrency === 'AED' || pinnedCurrency === 'SAR'))) &&
      worldBoughtWithCard(source, worldOf(inspection ?? null, observedAt, channel))) {
      const other = parseSecondReading(source, sender, observedAt, channel);
      if (other?.kind === 'transaction' && other.type === 'expense') return other;
    }
    // "AED 2,000.00 transferred from A/C … to NORTH BANK Credit Card …": what was bought with that card is told by its own bank, and counted there.
    if (known && result.merchant !== CARD_BILL_TITLE && result.merchant !== 'Own account transfer' && worldPaysAnothersCard(source, worldOf(inspection ?? null, observedAt, channel), !!result.transferHint)) {
      const other = parseSecondReading(source, sender, observedAt, channel);
      if (other?.kind === 'transaction' && other.merchant === CARD_BILL_TITLE) return other;
    }
    // "You refunded AED 64.00 to Ana Reed": the word for money that comes back, and the reader is who gave it.
    if (result?.kind === 'transaction' && result.type === 'income' && !result.bestEffort && worldGaveBack(source, worldOf(inspection ?? null, observedAt, channel))) {
      const other = parseSecondReading(source, sender, observedAt, channel);
      return other?.kind === 'transaction' && other.type === 'expense' ? other : null;
    }
    if (result?.kind === 'transaction' && result.type === 'expense') {
      // "Absa: Purchase of USD 45.00 at …": where the worldwide reader read the same payment, only an outcome the text itself states counts.
      const told = result.bestEffort && !result.bestEffort.format.startsWith('world:') ? worldMovement(source, worldOf(inspection ?? null, observedAt, channel)) : null;
      const agreed = told?.status === 'posted' && told.direction === 'debit' && told.amount.value?.currency === (result.originalCurrency ?? result.currency) &&
        Number(told.amount.value?.minorUnits) === (result.originalMinorUnits ?? result.amountFils);
      return hasUnsettledPrincipal(receiptBody(source, result), result, agreed || result.bestEffort?.format.startsWith('world:') ? 'stated' : true) ? null : result;
    }
    const pair = hasOwnMovementStatusSentence(source) ? null : completedDebitBesideCredit(source, { sender });
    const reason = pair ? nonPostingReason(source) : null;
    // The regional grammar can preserve its known debit. A clipped fragment
    // must never upgrade an uncertified worldwide format's posting authority.
    if (pair && (pinnedCurrency === 'AED' || pinnedCurrency === 'SAR') &&
      (reason === null || reason === 'pending-processing' || reason === 'declined') && !hasPersonalMessagePrefix(source, sender) &&
      !hasClickLinkPrompt(source) && !/https?:\/\/|www\./iu.test(source)) {
      const debit = reader(pair.debit, sender, inspect(pair.debit, sender), forcedMarket, observedAt, channel);
      if (debit?.kind === 'transaction' && debit.type === 'expense') return { ...debit, raw: source };
    }
    // "Your payment … was received and will show in your balance within 36 hours": the card's bill is paid, and only its balance still waits.
    // The worldwide reader has weighed every word of the payment's own sentence, and what a bank prints under it ("You can use it to buy load") is no condition.
    const held = holdCredit && (!result?.bestEffort?.format.startsWith('world:') || hasUnsettledCreditToken(source, true));
    return result?.kind === 'transaction' && result.type === 'income' && held && result.merchant !== CARD_BILL_TITLE ? null : result;
  };
  const guardedUnproven = (settlement: BalanceSettlement | null) => guard((source, sender, inspection, _forcedMarket, observedAt, channel) =>
    parseUnproven(source, sender, inspection, observedAt, settlement, channel));
  return { inspect, parse: guard(parse), parseUnproven: (source, sender, inspection, observedAt, settlement = null, channel) =>
    guardedUnproven(settlement)(source, sender, inspection, undefined, observedAt, channel), readForSettlement, layoutView, parseConfirmed, detectedMarket: () => detected };
};

/**
 * Manual paste uses the same money and semantic policy as capture. Pasted
 * text supplies no authenticated sender: body mentions may route an alert,
 * but never manufacture the issuer evidence needed for global review.
 * Retain the batch parser's bilingual-restatement deduplication.
 */
export const parsePastedBankAlerts = (
  text: string,
  overrides: Record<string, CategoryId>,
  onRefused?: (source: string) => void,
): ParsedSms[] => {
  const session = createLaunchAlertSession({ overrides });
  return parseSmsBatch(text, overrides, (source) => {
    // Paste has no authenticated issuer. Keep the mature AED/SAR deterministic
    // path automatic, but do not turn a structurally valid worldwide amount
    // into unattended money with no sender evidence. Refused global blocks are
    // handed to the caller's Review flow instead.
    const launchMarket = detectLaunchMarketFromAlert(source, '');
    const parsed = launchMarket
      ? session.parse(source, '', session.inspect(source, ''), launchMarket)
      : null;
    if (!parsed) onRefused?.(source);
    return parsed;
  });
};
