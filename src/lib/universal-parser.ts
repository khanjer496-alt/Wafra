import { creditSourceDisposition, informationalCreditReview, mentionsRefund } from '@/lib/credit-settlement-guards';
import { missingUniversalField, type UniversalBankEvent, type UniversalParseContext } from '@/lib/universal-types';
import {
  accountMovementDirection, cjkNonPostingVerdict, hasDeclinedWording, hasPackUnsettledWording, inspectMarketAlert, nonPostingTailVerdict,
  paysIntoReaderAccount,
} from '@/lib/alert-semantics';
import { runWithClauseMemo } from '@/lib/alert-draft';
import type { MoneyDirection, PostingStatus, UniversalMarket } from '@/lib/alert-market-pack-types';
import { extractUniversalFields } from '@/lib/universal-fields';
import { extractUniversalMoney, inspectUniversalMoneyDraft } from '@/lib/universal-money';
import {
  finalMovementRefusal, hasLocalizedVerificationCode, completedArabicPrincipalReturnTarget, withoutUnrelatedPendingTransactionStatus,
  isUnqualifiedCardCredit, isHedgedPrincipal, refundPrincipalStatus, isIncompletePrincipal, hasIncompletePrincipalReference,
  hasCompletedPrincipalReturn, hasSelectedRefundPredicate, hasClickLinkPrompt,
} from '@/lib/principal-posting-guards';
import { statedOutcome } from '@/lib/stated-outcome';
import {
  isReviewOnlyLatamInstitution,
  latamTemplateEvent,
  matchLatamTemplate,
} from '@/lib/latam-alert-templates';
import {
  isApplicationPurchaseOffer,
  isExpectedFutureMoneyNotice,
  isTransactionVerificationChallenge,
} from '@/lib/bank-alert-semantic-rules';

const emptyEvent = (issue: string): UniversalBankEvent => ({
    version: 1, decision: 'ignore', family: 'unknown', status: 'unknown', direction: 'unknown',
    amount: missingUniversalField(), statementTotal: missingUniversalField(), minimumDue: missingUniversalField(),
    balance: missingUniversalField(), creditLimit: missingUniversalField(), merchant: missingUniversalField(),
    transactionDate: missingUniversalField(), dueDate: missingUniversalField(), statementDate: missingUniversalField(),
    instrument: missingUniversalField(), observations: [], issues: [issue],
});

// These supply existing language vocabularies, not a claim about the source's
// country. ISO money remains inspectable outside this finite market registry.
const LANGUAGE_PACKS: readonly UniversalMarket[] = [
  'US', 'GB', 'FR', 'DE', 'ES', 'IT', 'NL',
  'IN', 'QA', 'KW', 'BH', 'OM', 'EG', 'JO',
];
const commonDirection = (directions: MoneyDirection[]): MoneyDirection => {
  const known = [...new Set(directions.filter((value) => value === 'debit' || value === 'credit'))];
  return known.length === 1 ? known[0] : 'unknown';
};
const conservativeStatus = (statuses: PostingStatus[]): PostingStatus => {
  for (const value of ['failed', 'future', 'informational', 'posted'] as const) {
    if (statuses.includes(value)) return value;
  }
  return 'unknown';
};

// Fixed grammar only, put together once: every message is looked through for all of it.
// Never cache message text, extracted values or parser results across people, messages or scans.
const phrase = (pattern: string, flags = 'iu'): RegExp => new RegExp(
  `(?:^|[^\\p{L}\\p{M}\\p{N}])(?:${pattern})(?=$|[^\\p{L}\\p{M}\\p{N}])`, flags);
/** A phrase whose every place in the message is judged. */
const every = (pattern: string): RegExp => phrase(pattern, 'giu');

const MERCHANT_STATE_TAIL = /\s+(?:неуспешн\p{L}*|невозможн\p{L}*|δεν\s+\p{L}+|не\s+\p{L}+|non\s+\p{L}+|nie\s+\p{L}+|σε\s+αναμον[ήη]|σε\s+εκκρεμ[όο]τητα|в\s+обработке|w\s+trakcie\s+realizacji|oczekuj\p{L}*|απορρ[ίι]φθηκε|ακυρ[ώω]θηκε|отклонен[аоы]?|отменен[аоы]?|odrzucon[aey]|anulowan[aey]|mislukt|denegad[oa]|niet\s+gelukt|successful(?:ly)?|completed|processed|declined|failed|rejected|cancell?ed|pending|refus[ée]e?|rejet[ée]e?|annul[ée]e?|en\s+attente|rechazad[oa]|pendiente|recusad[oa]|pendente|abgelehnt|ausstehend|storniert|geweigerd|rifiutat[oa]|berhasil|gagal|ditolak|exitos[oa]|sucesso|r[eé]ussi[e]?|erfolgreich|reddedildi)[.!\s]*$/iu;
const CASH_MACHINE_WORD = /(?<![\p{L}\p{N}])(?:atm|cash\s?machine|cashpoint|geldautomaat|geldautomat|bancomat|cajero(?:\s+autom[aá]tico)?|caixa\s+eletr[oô]nico)(?![\p{L}\p{N}])/iu;

const REVIEW_ONLY_ISSUER_HINT = /plin|interbank|bbva|scotiabank|santander|banamex/iu;

const DEBITS: readonly RegExp[] = [
  every(String.raw`spend\s+at|sent\s+to`),
  every(String.raw`paiement(?:\s+par\s+carte)?\s+(?:effectué|réalisé|exécuté)`),
  every(String.raw`kartenzahlung\s+(?:erfolgreich|abgeschlossen)`),
  every(String.raw`compra\s+realizada(?:\s+con\s+tarjeta)?`),
  every(String.raw`(?:factura[\s\S]{0,100}pagada|pago\s+se\s+ha\s+completado)`),
  every(String.raw`compra\s+aprovada\s+no\s+cart[ãa]o`),
  every(String.raw`mensalidade[\s\S]{0,100}paga|pagamento\s+concluído`),
  every(String.raw`pagamento\s+con\s+carta\s+eseguito`),
  every(String.raw`acquisto\s+completato`),
  every(String.raw`kaartbetaling\s+voltooid`),
  every(String.raw`afgeschreven\s+voor\s+(?:een\s+)?pasbetaling`),
  every(String.raw`overboeking\s+voltooid[\s\S]{0,100}afgeschreven`),
  every(String.raw`alışveriş(?:iniz)?\s+(?:gerçekleşmiştir|tamamlandı)`),
  every(String.raw`تم\s+(?:سداد|خصم)`),
  /भुगतान\s+सफल\s+हुआ/gu,
  // Indonesian "transaksi ... berhasil" (transaction ... successful), a
  // card "charged to card ... at" shop, and Japan's card-usage notice.
  every(String.raw`transaksi[\s\S]{0,180}berhasil`),
  // Indian UPI account alerts: "A/C X2211 debited by 640.0 ... trf to BLUE DOOR BOOKS".
  every(String.raw`debited\s+by[\s\S]{0,80}?\btrf\s+to`),
  // Spanish/Portuguese/Polish/Peruvian finished card charges, a Ghanaian
  // mobile-money payment, and the Korean card approval (승인, never 승인취소).
  every(String.raw`se\s+ha\s+realizado\s+un\s+cargo`),
  every(String.raw`compra\s+de[\s\S]{0,40}efetuad[ao]`),
  every(String.raw`transakcja[\s\S]{0,100}zrealizowana`),
  every(String.raw`realizaste\s+un\s+consumo`),
  every(String.raw`payment\s+made\s+for`),
  // Wallet receipts ("Payment Tk 650.00 to SHOP successful"): a finished payee payment.
  every(String.raw`(?:^|[.\n]\s*)(?:payment|bill\s+pay(?:ment)?|merchant\s+pay(?:ment)?|(?:mobile\s+)?recharge)\b(?:[^.;\n]|\.\d){0,80}?\bsuccessful(?:ly)?`),
  // A German direct debit that has been charged (a single one is not a
  // subscription by itself; recurrence is the subscription detector's call).
  every(String.raw`lastschrift[\s\S]{0,100}\b(?:belastet|abgebucht)`),
  // Only the approval line itself: "[신한카드] 승인 12,000원 ...". 승인거절,
  // 승인대기, limit notices and adverts are not purchases.
  /\[[^\]]{1,12}카드\]\s*(?:해외\s*)?승인\s+[\d,]+원/gu,
  /डेबिट\s+(?:किया\s+गया|किए\s+गए)/gu,
  every(String.raw`charged\s+to\s+(?:your\s+)?card[\s\S]{0,60}\bat`),
  // Chase's authorised-user alert: a header, then the cardholder's name in
  // capitals: "Prime Visa 1234: ALEX made a $19.99 transaction with CAFE".
  // Case-sensitive on purpose; "someone/SOMEONE made …" is a fraud prompt.
  /(?:^|:[ \t]*)(?!(?:SOMEONE|SOMEBODY|ANYONE|ANYBODY|UNKNOWN)\b)[A-Z][A-Z'.-]+(?:[ \t]+[A-Z][A-Z'.-]+){0,3}[ \t]+made[ \t]+an?[ \t]+(?!(?:[^.;\n?]|\.\d){0,40}?\b(?:return|refund|credit)\b)(?:[^.;\n?]|\.\d){0,40}?\btransaction[ \t]+with\b/gu,
  // Japanese card-usage notices put the fields on later lines of the same message.
  /(?:カード)?ご?利用のお知らせ[\s\S]{0,300}?ご?利用金額/gu,
  /(?:カード利用|購入)が完了しました/gu,
  // A receipt heading line that states completion for the fields below it.
  /(?:^|[\s。])(?:付款完成|支付完成|付款成功|支付成功|支払い?完了|決済完了|送金完了|송금\s*완료)(?!后|後|时|時|する|され)/gu,
  /(?:消费|支付|付款)(?:成功|已完成)/gu,
  // Field-list ledger alerts: "Txn: Debit ... Amt: NGN25,000.00", "Amt: NGN7,850.00 DR",
  // "Debit Alert! Amt: ...". The labelled fields, not a heading alone, state the movement.
  every(String.raw`txn\s*(?:type)?\s*:\s*debit\s+(?:[^:]{1,60}:\s*[^:]{1,60}\s+)?(?:amt|amount)\s*:`),
  every(String.raw`debit\s+alert!?\s+(?:amt|amount)\s*:`),
  every(String.raw`(?:amt|amount)\s*:\s*(?:[A-Z]{3}\s?)?[\d.,]+\s+dr\b`),
];
const REFUNDS: readonly RegExp[] = [
  // A wallet's refund heading over its signed ledger line: "Refund from Amazon / +£19.99".
  /^\s*refund\s+from\b[^+\n]{0,60}?\+\s?(?:[£$€]|[A-Z]{3}\s?)\d[\d.,]*(?:\s?[A-Z]{3})?\s*$/giu,
  every(String.raw`remboursement\s+(?:non\s+)?reçu`),
  every(String.raw`remboursement\s+de[\s\S]{0,100}reçu\s+de`),
  every(String.raw`reembolso\s+recibido`),
  every(String.raw`rimborso\s+accreditato`),
  /(?:रिफंड|धनवापसी)[\s\S]{0,140}जमा\s+हो\s+(?:गई|गया)\s+है/gu,
  /退款到账|退款到賬|退款[^。]{0,90}已到账/gu,
];
const DEPOSITS: readonly RegExp[] = [
  every(String.raw`deposit\s*\/\s*transfer\s+to\s+your\s+account|überweisung\s+eingegangen|txn\s*(?:type)?\s*:\s*credit\s+(?:[^:]{1,60}:\s*[^:]{1,60}\s+)?(?:amt|amount)\s*:|credit\s+alert!?\s+(?:amt|amount)\s*:|(?:amt|amount)\s*:\s*(?:[A-Z]{3}\s?)?[\d.,]+\s+cr\b`),
  /入金のお知らせ|ご入金がありました/gu,
  /जमा\s+(?:किए|किये)\s+गए|खाते\s+में\s+जमा\s+हुए/gu,
];
// A completed transfer stated in Arabic names its source or destination
// account: "تم تحويل مبلغ ... من حسابك ... إلى أحمد" leaves the account,
// "... إلى حسابك" arrives in it. Only the possessive account decides.
// `تم` stands alone: "يتم" (is being) and "سيتم" (will be) are not done.
// A wallet or InstaPay transfer names the payee (a number, handle or name,
// never an own account) and closes with بنجاح: "تم تحويل 600 جنيه إلى
// name@instapay بنجاح", "تم تحويل مبلغ 250 جنيه لرقم 010… بنجاح".
const ARABIC_TRANSFER_OUT = /(?<!\p{L})تم\s+تحويل[\s\S]{0,80}?من\s+حسابك|(?<!\p{L})تم\s+(?:تحويل|إرسال|ارسال)\s+(?:مبلغ\s+)?\d[\d.,]*\s*[^\s\d]{0,12}\s+(?:(?:إلى|الى)\s+(?!حساب|رصيد|محفظ|رقمك)|ل(?:ل)?رقم(?!ك))[^\n]{1,80}?بنجاح/gu;
const ARABIC_TRANSFER_IN = /(?<!\p{L})تم\s+(?:تحويل|إيداع|ايداع|إضافة|اضافة)[\s\S]{0,80}?(?:إلى|الى|في)\s+حسابك/gu;
// Completed person-to-person transfers in other languages and wallets. Each
// is a finished verb, never a heading: "Pix enviado", "Você recebeu um Pix",
// "Virement reçu", "havale gelmiştir" (has arrived), "You have sent/received".
const TRANSFER_OUT = /(?<!\p{L})(?:pix\s+enviado|você\s+enviou\s+um\s+pix|you\s+have\s+(?:successfully\s+)?sent|money\s+sent\s+successfully\s+to|^\s*sent\s+(?:rs\.?|inr|₹)|has\s+enviado\s+un\s+bizum|send\s+money\s+successful(?:ly)?)(?!\p{L})/giu;
const TRANSFER_IN = /(?<!\p{L})(?:virement\s+reçu|você\s+recebeu\s+um\s+pix|pix\s+recebido|havale\s+gelmiştir|eft\s+gelmiştir|you\s+have\s+(?:successfully\s+)?received|has\s+recibido\s+un\s+bizum|bizum\s+recibido)(?!\p{L})/giu;
const CASH_OUT = every(String.raw`cash\s*out\s+(?!of\b)(?:[^.;\n]|\.\d){0,80}?\bsuccessful(?:ly)?|cash\s+out\s+of[\s\S]{0,140}?is\s+successful|processed\s+(?:a\s+)?debit\s+card\s+withdrawal\s*:|a\s+debit\s+transaction\s+from\s+withdrawal[\s\S]{0,140}?was\s+posted`);
// What stands around a finished verb, or inside its own words, and takes it back.
const CONDITION = phrase(String.raw`if|unless|si|se|wenn|falls|als|indien|agar|إذا|اذا|إن|هل`);
const TO_COME = phrase(String.raw`will|scheduled|upcoming|sera|será|wird`);
const TO_COME_ITSELF = phrase(String.raw`will|sera|será|wird`);
const NOT_SO = phrase(String.raw`no|not|never|cannot|(?:have|has|had|did|was|were|is|are|do|does|could|would|should|must|need|ought)n['’]t|can['’]t|won['’]t|pas|aucun|aucune|nessun|nessuna|geen|niet|nicht|kein(?:e[nmrs]?)?|não|nao|لم|لن|ليس|لا`);
const NOT_SO_ITSELF = phrase(String.raw`non|pas|jamais|niet|nicht|não|geen`);
const SAYS_DEBIT = phrase(String.raw`debited|charged|débité|belastet|abgebucht|cargado|addebitato|afgeschreven`);
const SAYS_CREDIT = phrase(String.raw`credited|crédité|gutgeschrieben|abonado|accreditato|bijgeschreven`);

/** Completed movement predicates, independent of issuer/country selection. */
const completedMovement = (source: string): { status: PostingStatus; direction: 'debit' | 'credit'; family: UniversalBankEvent['family'] } | null => {
  const text = source.normalize('NFKC').replace(/\s+/gu, ' ');
  const statuses: PostingStatus[] = [];
  const matches = (pattern: RegExp): boolean => {
    let found = false;
    for (const match of text.matchAll(pattern)) {
      found = true;
      const prefix = text.slice(Math.max(0, match.index! - 100), match.index!)
        .split(/[;!?。।]|\.(?=\s|$)/u).at(-1) ?? '';
      const suffix = text.slice(match.index! + match[0].length, match.index! + match[0].length + 70);
      const conditional = CONDITION.test(prefix) || /如果|若|अगर|यदि/u.test(prefix) ||
        /^\s*(?:か|吗|嗎|m[ıiuü])(?=\s|[?,，]|$)/u.test(suffix) || /[?؟]/u.test(suffix);
      const future = TO_COME.test(prefix) ||
        TO_COME_ITSELF.test(match[0]);
      const negative = NOT_SO.test(prefix) ||
        NOT_SO_ITSELF.test(match[0]) ||
        /\bno\s+(?:(?:está|ha\s+sido)\s+)?(?:pagad[oa]|realizad[oa]|completad[oa]|recibid[oa])\b/iu.test(match[0]) ||
        /\bremboursement\s+non\s+reçu\b/iu.test(match[0]) ||
        /^\s*(?:नहीं|नहि|失败|失敗|尚未|未完成)/u.test(suffix);
      statuses.push(conditional ? 'informational' : future ? 'future' : negative ? 'failed' : 'posted');
    }
    return found;
  };
  const debit = DEBITS.map(matches).some(Boolean);
  const refund = REFUNDS.map(matches).some(Boolean);
  const deposit = DEPOSITS.map(matches).some(Boolean);
  const transferOut = matches(ARABIC_TRANSFER_OUT) || matches(TRANSFER_OUT);
  const transferIn = matches(ARABIC_TRANSFER_IN) || matches(TRANSFER_IN);
  const cashWithdrawal = matches(CASH_OUT);
  if (cashWithdrawal && !refund && !deposit && !transferIn) {
    const status = conservativeStatus(statuses);
    return { status, direction: 'debit', family: status === 'posted' ? 'cash-withdrawal' : 'unknown' };
  }
  if (transferOut !== transferIn && !debit && !refund && !deposit) {
    const status = conservativeStatus(statuses);
    return { status, direction: transferOut ? 'debit' : 'credit', family: status === 'posted' ? 'transfer' : 'unknown' };
  }
  const status = conservativeStatus(statuses);
  // Contradictory positive direction is unresolved; a negative qualification
  // still restricts posting even if another predicate appears in the clause.
  if (status !== 'posted' && statuses.length) return { status, direction: 'debit', family: 'unknown' };
  if (debit === (refund || deposit)) return null;
  return refund ? { status, direction: 'credit', family: 'refund' }
    : deposit ? { status, direction: 'credit', family: 'transfer' } : { status, direction: 'debit', family: 'purchase' };
};

/**
 * A bank's own ledger wording ("Acct XX123 is debited with INR 2,000", "A/C
 * ...6789 has been credited with PKR 145,000") proves money moved on the
 * reader's account and its direction, but often no family: the "why" lives in
 * a narration field or a payment-rail token. Fill ONLY an otherwise unknown
 * family from that evidence; this never sets status, direction or amount.
 * Without a narration a debit is generic spending and a credit an incoming
 * transfer (the same default the own-account credit rule already uses).
 */
const LEDGER_VERB = /(?<![\p{L}\p{N}])(?:debited|credited|deducted|deduction|withdrawn|charged)(?![\p{L}\p{N}])/iu;
// An account/card word followed by a masked or numbered tail ("A/c no. XX1234",
// "Acct ***5678", "A/C ...6789", "A/cX1234"). A bare "from your account" is
// deliberately not enough: a generic debit with no family stays in Review.
const OWN_ACCOUNT = /(?<![\p{L}\p{N}])(?:a\/?c|acct?|account|card)\s*(?:no\.?|number|ending(?:\s+(?:in|with))?|#)?\s*:?\s*\d{0,4}[xX*•#.-]*\d{3,}/iu;
const LEDGER_RAIL = /(?<![\p{L}\p{N}])(?:debited|credited)\s+(?:via|thru|through|by|using)\s+(?:upi|imps|neft|rtgs|raast|ibft)(?![\p{L}\p{N}])/iu;
const NARRATION = /(?<![\p{L}\p{N}])(?:info|narration|narr|desc(?:ription)?|des|remarks?|particulars|details?|nd|ket|keterangan)\s*[:-]\s*([^\n]{1,100})/iu;
// The family fallback is the weakest evidence in this file, so it stands down
// for anything that looks like a challenge, code, lure or link; the posting
// policy still re-checks all of these independently.
const FALLBACK_REFUSED = /(?<![\p{L}\p{N}])(?:otp|passcode|verification\s+code|security\s+code|one[\s-]?time|do\s+not\s+share|prize|reward|lottery|winner|won|click|claim|collect\s+request)(?![\p{L}\p{N}])|https?:\/\/|www\.|(?<![\p{L}\p{N}])(?:is|was)\s+this\s+(?:you|yours|your\s+(?:transaction|payment|purchase))|(?<![\p{L}\p{N}])reply\s+(?:y|yes|n|no)(?![\p{L}\p{N}])/iu;
// "votre compte a été crédité", "dans votre compte", "hesabınıza ... gelmiştir", "rek Anda ... dikredit".
const OWN_ACCOUNT_CREDITED_WORLD = /(?<![\p{L}\p{N}])(?:(?:compte|konto|cuenta|conta)[^.;\n]{0,40}?(?:a\s+été\s+)?(?:crédité|gutgeschrieben|acreditad[oa]|creditad[oa])|(?:effectué|versé)e?\s+dans\s+votre\s+compte|hesab[ıi]n[ıi]za(?:[^.;\n]|\.\d){0,120}?(?:gelmi[sş]tir|geldi|yat[ıi]r[ıi]l\S*)|rek(?:ening)?\s+anda[^.;\n]{0,40}?(?:telah\s+)?dikredit)(?![\p{L}\p{N}])/iu;
const ownAccountMovementFamily = (
  source: string,
  direction: 'debit' | 'credit',
): UniversalBankEvent['family'] | null => {
  const text = source.normalize('NFKC');
  if (!LEDGER_VERB.test(text) || !(OWN_ACCOUNT.test(text) || LEDGER_RAIL.test(text)) || FALLBACK_REFUSED.test(text)) return null;
  const narration = NARRATION.exec(text)?.[1] ?? '';
  const scope = narration || text;
  if (direction === 'debit') {
    if (/(?<![\p{L}\p{N}])(?:atm|cash\s*w(?:dl|d|ithdrawal)|tarik\s+tunai)(?![\p{L}\p{N}])/iu.test(scope)) return 'cash-withdrawal';
    if (narration && /(?<![\p{L}\p{N}])(?:chgs?|charges?|fees?|commission)(?![\p{L}\p{N}])/iu.test(narration)) return 'fee';
  }
  // Person-to-person or inter-bank rails and transfer words are transfers.
  if (/(?<![\p{L}\p{N}])(?:p2a|neft|rtgs|imps|trf|transfer|salary|raast|ibft|instapay)(?![\p{L}\p{N}])/iu.test(text)) {
    return 'transfer';
  }
  return direction === 'debit' ? 'purchase' : 'transfer';
};

/** References are identifiers even when immediately followed by a currency. */
const referenceSpans = (text: string) => [...text.matchAll(
  /\b(?:ref(?:erence)?(?:\s+(?:id|no\.?|number))?|(?:transaction|txn|customer|mandate)\s+(?:id|no\.?|number)|iban)\s*[:#-]?\s*([A-Z0-9*._-]{1,40})/giu,
)].filter((match) => /\d/u.test(match[1])).map((match) => ({
  start: match.index! + match[0].length - match[1].length,
  end: match.index! + match[0].length,
}));

/**
 * Source-level non-posting facts cannot be discarded with an unfamiliar money
 * clause or swallowed by an overlong merchant extraction. These are complete
 * predicates/document labels from the independent evidence corpus, not bare
 * merchant keywords. They only restrict posting; they never establish it.
 */
const explicitNonPosting = (source: string, includeLifecycle = true): {
  status: PostingStatus;
  family?: UniversalBankEvent['family'];
} | null => {
  const text = source.normalize('NFKC').replace(/\s+/gu, ' ');
  const unconditional = (pattern: RegExp, excludeAdvice = false): boolean => [...text.matchAll(pattern)]
    .some((match) => {
      const prefix = text.slice(Math.max(0, match.index! - 160), match.index!)
        .split(/[.!?;](?=\s|$)/u).at(-1) ?? '';
      return !/\b(?:if|unless|wenn|falls|als|indien|si|se|eğer)\b|अगर|यदि/iu.test(prefix) &&
        !(excludeAdvice && /\b(?:never|avoid|do\s+not|don't)\b/iu.test(prefix));
    });
  if (unconditional(/\b(?:password|passcode)\s*[:=]\s*\d{4,8}\b/giu, true)) {
    return { status: 'informational', family: 'authentication' };
  }
  if (/\bauthori[sz]ation\s+approved\s*:/iu.test(text) && /\btemporary\s+hold\b/iu.test(text)) {
    return { status: 'informational' };
  }
  if (includeLifecycle && unconditional(/\b(?:transfer|payment|purchase)\s+request\s+(?:received|approved|accepted)\b/giu)) {
    return { status: 'informational' };
  }
  if (/^\s*(?:(?:tu|su)\s+)?estado\s+de\s+cuenta\b/iu.test(text)) {
    return { status: 'informational', family: 'statement' };
  }
  const declined = [
    // Explicit completed rejection, anchored to a clause so conditional advice
    // such as `إذا تم رفض السحب النقدي` cannot negate an unrelated purchase.
    /(?:^|[.!?;؟])\s*تم\s+رفض\s+(?:عملية\s+)?السحب\s+النقدي(?=\s|[.!?;؟]|$)/gu,
    /(?:^|[.!?;])\s*(?:your\s+)?(?:card\s+)?(?:payment|transaction|purchase)\s+(?:(?:was|is|has\s+been)\s+)?(?:declined|failed|rejected|not\s+approved)(?=\s*(?:[.!?;]|$))/giu,
    /\b(?:kartenzahlung|zahlung)\b[^!?]{0,180}\babgelehnt(?=\s*(?:[.!?]|$))/giu,
    /\b(?:betaling|kaartbetaling)\b[^!?]{0,180}\bgeweigerd(?=\s*(?:op\b|[.!?]|$))/giu,
    /\b(?:kart\s+)?ödemeniz\s+reddedildi(?=\s*(?:[.!?]|$))/giu,
    /\bpago\b[^!?]{0,180}\brechazado(?=\s*(?:[.!?]|$))/giu,
    /(?:^|[。.!?])\s*(?:カード決済|カード支払い|決済|支払い)(?:が|は)?拒否されました/gu,
  ];
  if (declined.some((pattern) => unconditional(pattern))) return { status: 'failed' };
  if (isExpectedFutureMoneyNotice(text)) {
    return { status: 'future' };
  }
  if (isApplicationPurchaseOffer(text)) return { status: 'informational' };
  if (!includeLifecycle) return null;
  if (unconditional(/\boverboeking\b[^!?]{0,180}\baangevraagd\b/giu)) return { status: 'informational' };
  if (unconditional(/\b(?:subscription|membership)\s+will\s+(?:renew|be\s+renewed)\b/giu) ||
    unconditional(/\bsubscrição\b[^.!?]{0,100}\bserá\s+renovada\b/giu) ||
    unconditional(/\bassinatura\b[^!?]{0,120}\bserá\s+cobrada\b/giu) ||
    unconditional(/定期購読[^。]{0,100}更新予定/gu)) return { status: 'future' };
  if (/^\s*(?:votre\s+)?facture\b[^.!?]{0,100}/iu.test(text) &&
    /\b(?:montant\s+à\s+payer|date\s+limite\s+de\s+paiement)\b/iu.test(text)) {
    return { status: 'future', family: 'bill' };
  }
  if (/^\s*(?:la\s+)?bolletta\b/iu.test(text) && /\b(?:da\s+pagare|scadenza)\b/iu.test(text)) {
    return { status: 'future', family: 'bill' };
  }
  if (/^\s*(?:आपका\s+)?बिजली\s+बिल/u.test(text) && /देय\s+राशि|भुगतान\s+की\s+अंतिम\s+तिथि/u.test(text)) {
    return { status: 'future', family: 'bill' };
  }
  if (/電気料金[^。]{0,50}請求/u.test(text) && /未払い|支払期限/u.test(text)) {
    return { status: 'future', family: 'bill' };
  }
  return null;
};

// A masked number is corroboration for a Review suggestion only. It cannot
// identify an issuer, an owner or even the type of account on its own.
const RECEIPT_MASK = /(?:[*•·＊]{1,12}|(?<![\p{L}\p{N}])[xXｘＸ]{2,12})[ \t]?\p{Nd}{4}(?!\p{Nd})/gu;
export const receiptMaskCount = (text: string): number => text.match(RECEIPT_MASK)?.length ?? 0;

// A heading can describe the other party's payment into this account.
// A decimal comma inside the amount is not a clause boundary.
export function ambiguousReceiptSide(source: string, event: UniversalBankEvent): boolean {
  if (event.issues.includes('direction-conflict')) return true;
  if (event.issues.includes('booked-heading-only') && receiptMaskCount(source) > 1) return true;
  if (event.direction !== 'debit' || event.amount.spans.length !== 1) return false;
  const { start, end } = event.amount.spans[0];
  return paysIntoReaderAccount(source) || paysIntoReaderAccount(source.slice(0, start) + '0' + source.slice(end));
}

/**
 * Some bank apps print a mini ledger, with no posting verb in any language
 * Wafra knows. A signed amount alongside a masked instrument and a separate
 * balance or structured line makes a useful direction suggestion. It says
 * nothing about settlement. Do not feed this hint back into automatic posting.
 */
export function signedReceiptSide(
  normalized: string, event: UniversalBankEvent,
): 'debit' | 'credit' | null {
  if (event.decision !== 'review' || event.status !== 'unknown' || event.direction !== 'unknown' ||
    event.family !== 'unknown' || event.amount.evidence !== 'explicit' || !event.amount.value ||
    event.amount.spans.length !== 1 || !event.issues.includes('amount-role-unresolved') ||
    event.issues.includes('direction-conflict') || event.issues.includes('pending-not-posting') ||
    event.instrument.evidence === 'ambiguous' || receiptMaskCount(normalized) !== 1) return null;

  const { start, end } = event.amount.spans[0];
  const token = normalized.slice(start, end);
  // The sign may be before an ISO code outside the money span (-EUR 20),
  // or part of the value (EUR -20, +20 EUR). A dash between fields, a
  // range or two competing signs do not determine the side.
  const prefix = normalized.slice(Math.max(0, start - 2), start);
  const leading = /(?:^|[\s:|;(])([+-])$/u.exec(prefix)?.[1];
  const internal = /([+-])(?=\d)/u.exec(token)?.[1];
  if (!!leading === !!internal || (internal && /[+\d-]$/u.test(prefix))) return null;
  if (!event.observations.every(({ role, field }) => field.evidence === 'explicit' &&
    field.spans.length === 1 && field.value?.currency === event.amount.value?.currency &&
    (role === 'balance' || (role === 'unknown' && field.spans[0].start === start &&
      field.spans[0].end === end)))) return null;
  const hasBalance = event.balance.evidence === 'explicit' && event.balance.spans.length === 1;
  const hasInstrumentLine = !!event.instrument.value?.last4 && /[\n|;]/u.test(normalized);
  if (!hasBalance && !hasInstrumentLine) return null;
  return (leading ?? internal) === '-' ? 'debit' : 'credit';
}

/**
 * Extract reviewable facts for any explicit ISO currency without requiring a
 * registered bank. Reuse the established numerical and semantic engines; this
 * seam adds field ownership, completeness and a common source-free result.
 * It never grants automatic posting eligibility or substitutes a capture date.
 */
export function inspectUniversalBankEvent(source: string, context: UniversalParseContext = {}): UniversalBankEvent {
  if (typeof source !== 'string' || !source.trim()) return emptyEvent('empty-input');
  if (source.length > 4096) return emptyEvent('input-too-long');
  if (hasLocalizedVerificationCode(source)) return { ...emptyEvent('authentication-not-posting'), family: 'authentication', status: 'informational', direction: 'none' };
  const verdict = finalMovementRefusal(source);
  if (!verdict) return readBankEvent(source, context);
  // A separate "pending approval" line still vetoes posting. Retain the
  // same informational refund as an inline qualifier, never a debit or a
  // confirmable movement quoted beside it.
  if (verdict === 'pending-processing' && mentionsRefund(source) && creditSourceDisposition(source) === 'review' &&
    !hasClickLinkPrompt(source) && !/https?:\/\/|www\./iu.test(source)) {
    const event = readBankEvent(source, context);
    if (event.family === 'refund' && event.direction === 'credit' && event.decision === 'review' &&
      event.status === 'informational' && !event.issues.includes('failed-not-posting') &&
      event.amount.evidence === 'explicit' && event.amount.spans.length === 1 &&
      hasSelectedRefundPredicate(source, event.amount.spans[0])) return event;
  }
  return { ...emptyEvent(verdict), status: verdict === 'declined' ? 'failed' : 'informational', direction: 'none' };
}

function readBankEvent(source: string, context: UniversalParseContext): UniversalBankEvent {
  source = withoutUnrelatedPendingTransactionStatus(source);
  // An exact Brazilian, Colombian, Mexican or Peruvian bank template owns its
  // whole message: its money, family, direction and posting decision come from
  // that template alone (src/lib/latam-alert-templates.ts).
  const latam = matchLatamTemplate(source, { market: context.market, sender: context.sender });
  if (latam) return latamTemplateEvent(source, latam);
  const draft = inspectUniversalMoneyDraft(source, context);
  const fields = extractUniversalFields(source, context, draft.candidates.map((candidate) => candidate.span));
  const money = extractUniversalMoney(source, context,
    fields.merchant.evidence === 'explicit' ? fields.merchant.spans : [],
    [...fields.instrument.spans, ...fields.transactionDate.spans, ...fields.dueDate.spans,
      ...fields.statementDate.spans, ...referenceSpans(draft.normalizedText)]);
  if (money.draft.reasons.includes('too-many-money-candidates')) return emptyEvent('too-many-money-candidates');
  const span = money.transactionSpan ?? { start: 0, end: source.length };
  const roleUnresolved = money.amount.issues.includes('amount-role-unresolved');
  let maskedSource = source;
  // A name such as DECLINED CAFE is not posting-state evidence. Offsets refer
  // to the original source, and replacing with spaces preserves their meaning.
  if (fields.merchant.evidence === 'explicit') {
    for (const merchant of fields.merchant.spans) {
      const start = merchant.start, end = merchant.end;
      // A generic "to NAME" extractor can include the recipient's terminal
      // deposit predicate. Preserve that predicate for an own INTERAC
      // transfer; its recipient name remains masked like every other name.
      const depositPredicate = /\byour\s+interac\s+e[ -]?transfer\s+of\b/iu.test(source.slice(span.start, start))
        ? source.slice(start, end).search(/\b(?:was|has\s+been)\s+deposited\b(?=\s*(?:[.,;!?]|$)|\s+(?:on|into|in|at|by|and)\b)/iu) : -1;
      let maskEnd = depositPredicate < 0 ? end : start + depositPredicate;
      // An over-long merchant tail ("Daraz Ltd successful", "CAFE refusé") must
      // not blank the lifecycle word that follows the name.
      const stateTail = MERCHANT_STATE_TAIL.exec(source.slice(start, maskEnd));
      if (stateTail) maskEnd = start + stateTail.index;
      if (maskEnd > start) {
        // "at an ATM" is extracted as a merchant, but the cash-machine word is
        // movement evidence (cash withdrawal), not a name: keep just that word.
        const atm = CASH_MACHINE_WORD.exec(source.slice(start, maskEnd));
        const keep = atm ? { at: start + atm.index, text: atm[0] } : null;
        maskedSource = maskedSource.slice(0, start) + ' '.repeat(maskEnd - start) + maskedSource.slice(maskEnd);
        if (keep) maskedSource = maskedSource.slice(0, keep.at) + keep.text + maskedSource.slice(keep.at + keep.text.length);
      }
    }
  }
  const semanticSource = maskedSource.slice(span.start, span.end);
  const packs = context.market ? [context.market] : LANGUAGE_PACKS;
  // Pack-independent vocabulary tests are shared across the packs of this one message only.
  const readPacks = (text: string) => runWithClauseMemo(() =>
    packs.map((market) => inspectMarketAlert(text, market, { sender: context.sender, world: true })));
  const scopedReadings = readPacks(semanticSource);
  // An unowned number has not earned a posting clause. Preserve negative and
  // informational context across line/sentence boundaries; flattened text is
  // for classification only, never the source of amounts or source spans.
  const wholeContext = maskedSource.replace(/[\n\r;!?]|\.(?!\d)/gu, ' ');
  const wholeReadings = roleUnresolved
    ? readPacks(wholeContext) : [];
  const separateInfo = money.observations.some((observation) =>
    ['balance', 'credit-limit', 'statement-total', 'minimum-due'].includes(observation.role));
  const wholeNegative = wholeReadings.some((reading) =>
    reading.status === 'failed' || reading.status === 'future' || reading.family === 'authentication');
  const readings = roleUnresolved && (wholeNegative || !separateInfo) ? wholeReadings : scopedReadings;
  let status = conservativeStatus(readings.map((reading) => reading.status));
  const families = [...new Set(readings.map((reading) => reading.family).filter((family) => family !== 'unknown'))];
  let family: UniversalBankEvent['family'] = families.length === 1 ? families[0] : 'unknown';
  // Language classification consumes the clause already selected by monetary
  // ownership instead of asking another parser to select the amount again.
  // A leading document predicate may describe the first monetary field (for
  // example Japanese label/value layouts). It cannot qualify a later amount.
  const firstPrincipal = money.amount.spans[0]?.start === draft.candidates[0]?.span.start;
  const questionTail = maskedSource.slice(span.end).match(/^\s*[?？؟]/u)?.[0].length ?? 0;
  const movement = completedMovement(maskedSource.slice(firstPrincipal ? 0 : span.start, span.end + questionTail));
  // Unknown amount ownership may not establish a posting, but it cannot erase
  // a directly negated, questioned or scheduled movement predicate either.
  // A labelled field list ("Txn: Debit / Acct / Amt / Bal") puts its verdict on a line before the
  // amount's own, outside the clause above. The label pair is the whole statement.
  const fieldList = !movement ? /(?:^|\n)\s*txn\s*(?:type)?\s*:\s*(debit|credit)\s*\n(?:[^\n]*\n)?\s*(?:amt|amount)\s*:/iu.exec(maskedSource) : null;
  const listed = fieldList
    ? { status: 'posted' as PostingStatus, direction: fieldList[1].toLowerCase() as 'debit' | 'credit',
      family: fieldList[1].toLowerCase() === 'debit' ? 'purchase' as const : 'transfer' as const }
    : null;
  const completion = !roleUnresolved || (movement ?? listed)?.status !== 'posted' ? movement ?? listed : null;
  if (completion) {
    if (completion.status !== 'posted' || status === 'unknown') status = completion.status;
    if (family === 'unknown' || (completion.direction === 'credit' && family === 'cash-withdrawal')) family = completion.family;
  }
  // A proven purchase owns its clause: a later reminder about another bill
  // must not cancel it. Unresolved posting needs the whole document context.
  const sourceControl = explicitNonPosting(source, false) ??
    explicitNonPosting(status === 'posted' && !roleUnresolved ? maskedSource.slice(span.start, span.end) : maskedSource);
  // A numeric challenge before an amount remains a challenge across line or
  // sentence boundaries. A separate non-numeric safety footer is different.
  const challengeHeader = /\b(?:otp|verification\s+code|security\s+code)\s*(?:is\s*)?[:=-]?\s*\p{N}/iu.test(
    source.slice(0, span.start),
  );
  const challenge = sourceControl?.family === 'authentication' || challengeHeader || /\botp(?=\d)/iu.test(semanticSource) ||
    (roleUnresolved && (draft.reasons.includes('authentication-or-otp') ||
      /\botp(?=\d)/iu.test(draft.normalizedText)));
  const controlText = roleUnresolved ? wholeContext : semanticSource;
  const pending = /\b(?:pending|awaiting)\s+(?:authori[sz]ation|approval|confirmation|processing|clearance)\b/iu.test(controlText);
  const explicitlyUnsuccessful = [...controlText.matchAll(
    /\bnot\s+(?:(?:yet|been|be|successfully)\s+){0,2}(?:successful|completed|processed|posted|approved|paid|debited|deducted|credited)\b/giu,
  )].some((match) => !/\bif(?:\s+\w+){0,6}\s*$/iu.test(
    controlText.slice(Math.max(0, match.index! - 65), match.index!),
  ));
  if (challenge || pending) status = 'informational';
  if (explicitlyUnsuccessful) status = 'failed';
  // Commas split money clauses, so a verdict later in the SAME sentence
  // ("... en TIENDA, pero fue rechazada") is outside the clause read above.
  const afterSpan = maskedSource.slice(span.end);
  const sentenceEnd = afterSpan.search(/[;!?\n。।]|\.(?=\s|$)/u);
  const sameSentence = sentenceEnd < 0 ? afterSpan : afterSpan.slice(0, sentenceEnd);
  if (status === 'posted' && hasDeclinedWording(sameSentence)) status = 'failed';
  // Later sentences with no money of their own may still state this movement's
  // lifecycle ("Transferencia no realizada", "Agendamento via Pix", "Refunded").
  if (status === 'posted' && !roleUnresolved) {
    let from = 0;
    for (const piece of afterSpan.split(/(?<=[;!?\n。।])|(?<=\.)(?=\s|$)/u)) {
      const start = span.end + from;
      from += piece.length;
      if (draft.candidates.some((candidate) => candidate.span.start < start + piece.length && candidate.span.end > start)) continue;
      const verdict = nonPostingTailVerdict(piece);
      if (verdict) { status = verdict; break; }
    }
  }
  // A short verdict line ahead of the amount's clause ("Thanh toán không thành
  // công" over "Bạn đã thanh toán 45.000đ ...") states that the movement below
  // it did not complete. Only a failure verdict counts here; scheduling and
  // pending words in a heading describe other things.
  if (status === 'posted' && !roleUnresolved) {
    for (const piece of source.slice(0, span.start).split(/(?<=[;!?\n。।])|(?<=\.)(?=\s|$)/u)) {
      if (piece.trim().length > 0 && nonPostingTailVerdict(piece) === 'failed') { status = 'failed'; break; }
    }
  }
  const cjkVerdict = status === 'posted' ? cjkNonPostingVerdict(source) : null;
  if (cjkVerdict) status = cjkVerdict;
  // A bank ASKING whether you made a payment has not told you that you did.
  // "Did you attempt a USD 1,299.00 purchase at TECH OUTLET? Reply YES or NO."
  // read as a posted purchase because the disclaimer after it sits outside the
  // amount's clause; widening that scope would let a disclaimer about one
  // transaction hide a second one, so the question itself is the evidence.
  // `unknown` keeps it reviewable while making it unpostable.
  if (!challenge && isTransactionVerificationChallenge(wholeContext) && status === 'posted') {
    status = 'unknown';
  }
  // A money clause that ends in a question ("Hai pagato 3,20 € a Bar
  // Centrale?") asks; it does not report. Kept reviewable, never postable.
  // Only a short question that ends on the money itself counts; a footer such
  // as "… 19:20:15 Not You?" or "Ref 6279.Small txns?" closes a longer clause.
  const askedAbout = maskedSource.slice(money.amount.spans[0]?.end ?? span.end, span.end);
  if (questionTail && status === 'posted' && !/\d/u.test(askedAbout) &&
    askedAbout.trim().split(/\s+/u).filter(Boolean).length <= 6) status = 'unknown';
  if (sourceControl) {
    status = sourceControl.status;
    if (sourceControl.family) family = sourceControl.family;
  }
  if (challenge) family = 'authentication';
  if (roleUnresolved && (status === 'posted' || status === 'unknown')) {
    status = 'unknown';
    family = 'unknown';
  }
  // "Pending" ANYWHERE in the message means the money has not settled yet
  // ("… received from JOHN, pending confirmation", "… recebido de JOAO,
  // pendente"). It is never a posting; the alert stays reviewable.
  const pendingAnywhere = /(?<!\p{L})(?:pending|pendente|pendiente|ausstehend|en\s+attente|in\s+attesa|in\s+behandeling|em\s+processamento|awaiting)(?!\p{L})|معلق/iu
    .test(source);
  if (pendingAnywhere && (status === 'posted' || status === 'unknown')) status = 'informational';
  // A refund expected later and an approximate principal are not settled facts,
  // even if a broad language pack recognizes the purchase/refund noun.
  const refundStatus = refundPrincipalStatus(source, money.amount.spans, money.draft.candidates.map(candidate => candidate.span));
  if (refundStatus === 'pending' || isHedgedPrincipal(source, money.amount.spans)) status = 'informational';
  if (refundStatus === 'cancelled') status = 'failed';
  const hasStatement = money.statementTotal.evidence !== 'missing' || money.minimumDue.evidence !== 'missing';
  const hasBalance = money.balance.evidence !== 'missing' || money.creditLimit.evidence !== 'missing';
  const hasAmount = money.amount.evidence !== 'missing';
  // An amount's local clause cannot erase its containing document type.
  // "Last payment received" inside a statement is historical information.
  const firstMoney = draft.candidates[0]?.span.start ?? source.length;
  let header = source.slice(0, firstMoney);
  if (fields.merchant.evidence === 'explicit') {
    for (const merchant of fields.merchant.spans) {
      const start = merchant.start, end = Math.min(firstMoney, merchant.end);
      if (end > start) header = header.slice(0, start) + ' '.repeat(end - start) + header.slice(end);
    }
  }
  // ADCB's supplied billing alert has no word "statement". Its document
  // heading still proves an obligation when its total is masked/unreadable;
  // neither the minimum nor the threatened late fee is a purchase choice.
  // Anchor to the start and the card so a purchase's reminder footer loses.
  const cardBillingHeader = /^\s*cr\.\s*card\s+[x*•·]*\d{4}\s+billing\s+alert\s*:/iu.test(source);
  const statementHeader = cardBillingHeader || sourceControl?.family === 'statement' ||
    inspectMarketAlert(header, context.market ?? 'US').family === 'statement';
  if (statementHeader || (hasStatement && (!hasAmount || status !== 'posted'))) {
    family = 'statement';
    status = 'informational';
  } else if (!hasAmount && hasBalance) {
    family = 'balance';
    status = 'informational';
  } else if (money.observations.some((observation) => observation.role === 'bill-due') && status !== 'posted') {
    family = 'bill';
    status = 'future';
  }
  // A credit-card bill payment is not fresh spending or business revenue.
  // Preserve it as a distinct fact until a settlement-specific adapter can
  // reconcile its bank/card sides. Generic "card payment at SHOP" is excluded.
  // A bank or product name may sit before the card noun ("towards your HDFC
  // Bank Credit Card"), and "We received your payment of $X to your credit
  // card" states the receipt before the payment.
  const cardSettlement = /\bpayment\b[\s\S]{0,100}\b(?:towards?|against)\s+(?:your\s+)?(?:[\p{L}&.-]+\s+){0,3}?(?:(?:credit|covered|charge)\s+)?card\b|\bpayment\b[\s\S]{0,100}\b(?:received|credited)\s+(?:to|on|for)\s+(?:your\s+)?(?:[\p{L}&.-]+\s+){0,3}?(?:credit|covered|charge)\s+card\b|\breceived\s+your\s+payment\b[\s\S]{0,100}\b(?:to|towards?|for|on)\s+(?:your\s+)?(?:[\p{L}&.-]+\s+){0,3}?(?:credit|covered|charge)\s+card\b/iu.test(semanticSource);
  // The exact supplied ADCB receipt places the amount before "against";
  // money ownership can leave that completed receipt's clause unresolved.
  // It still cannot be offered as a new expense/income in ordinary Review.
  const cardPaymentReceipt = /^\s*your\s+payment\b[^\n]{0,96}\bagainst\s+(?:your\s+)?(?:credit|covered)\s+card\b[^\n]{0,96}\bwas\s+received\b/iu.test(source);
  if (!statementHeader && (cardPaymentReceipt || (cardSettlement && status === 'posted'))) {
    family = 'card-payment';
    if (cardPaymentReceipt && status === 'unknown') status = 'posted';
  }
  // Multiple independently owned principal amounts are distinct movements or
  // unresolved event attribution, not alternative spellings of one amount.
  // A single candidate with multiple currency/decimal interpretations remains
  // explicitly selectable. A multi-principal document requires a split adapter.
  const multiplePostings = money.observations.filter((observation) => observation.role === 'transaction').length > 1;
  if (multiplePostings && status !== 'failed' && family !== 'statement' && family !== 'balance') {
    family = 'unknown';
    status = 'informational';
  }
  const knownDirection = commonDirection(readings.map((reading) => reading.direction));
  // Monetary ownership may start after a lead-in comma ("For example,").
  // For the first principal only, keep that prefix for negative qualification.
  // Positive ownership remains scoped to its own selected monetary clause.
  const accountDirection = accountMovementDirection(
    semanticSource,
    firstPrincipal ? maskedSource.slice(0, span.start) : '',
  );
  // A structured heading declares a movement's direction, not its settlement.
  // Keep noun-only layouts at unknown status; no country/sender trust is added.
  const structured = source.normalize('NFKC');
  const heading = structured.trimStart().split(/\r?\n/u, 1)[0].trim();
  let headingDirection: MoneyDirection = 'unknown';
  if (!roleUnresolved && money.amount.evidence !== 'missing') {
    if (/^(?:debit|credit)\s*!?$/iu.test(heading) &&
      /(?:^|\n)\s*(?:acct|acc|account|a\/?c)\s*:/iu.test(structured) &&
      /(?:^|\n)\s*(?:amt|amount)\s*:/iu.test(structured)) {
      headingDirection = /^credit/iu.test(heading) ? 'credit' : 'debit';
    } else if (/(?:^|\n)\s*مبلغ\s*:/u.test(structured)) {
      if (/^حوالة\s+(?:(?:محلية|داخلية|دولية|سريعة|فورية)\s+)?واردة(?=$|[\s:؛])/u.test(heading)) headingDirection = 'credit';
      else if (/^(?:شراء|سحب\s*:\s*صراف\s+آلي|سداد\s+فاتورة|مدفوعات\s+وزارة\s+الداخلية)(?=$|[\s:؛])/u.test(heading)) headingDirection = 'debit';
    }
  }
  // Money stated as CREDITED INTO the user's own account, with no purchase,
  // refund or fee wording, is an incoming transfer ("£2,450.00 has been
  // credited to your account ending 5678. Ref: SALARY OCT"). Left familyless
  // it could never post, so every salary outside the Gulf waited in Review.
  if (family === 'unknown' && status === 'posted' && knownDirection === 'credit' && !roleUnresolved &&
    /\b(?:credited|deposited)\s+(?:to|into|in)\s+(?:your\s+)?(?:\w+\s+){0,2}(?:a\/?c|acct|account)\b|\b(?:a\/?c|acct|account)\b[^.;\n]{0,30}?\b(?:has\s+been\s+|is\s+)?credited\s+(?:with|by)\b|\bdirect\s+deposit\b/iu.test(maskedSource)) {
    family = 'transfer';
  }
  // The same fact in other languages: the reader's own account stated as credited.
  if (family === 'unknown' && status === 'posted' && knownDirection === 'credit' && !roleUnresolved &&
    OWN_ACCOUNT_CREDITED_WORLD.test(source) && !FALLBACK_REFUSED.test(source)) {
    family = 'transfer';
  }
  // Commas separate money fields, but a following opposite posting verb can
  // still qualify this same amount. Inspect through its sentence, stopping
  // before the next amount; never treat a conflict as absent direction.
  const afterClause = maskedSource.slice(span.end);
  const sentenceTail = afterClause.search(/[;!?\n。।]|\.(?=\s|$)/u);
  const nextMoneyStart = draft.candidates.find((candidate) => candidate.span.start >= span.end)?.span.start ?? source.length;
  const directionEnd = Math.min(span.end + (sentenceTail < 0 ? afterClause.length : sentenceTail), nextMoneyStart);
  const directionText = maskedSource.slice(span.start, directionEnd);
  const explicitDebit = SAYS_DEBIT.test(directionText);
  const explicitCredit = SAYS_CREDIT.test(directionText);
  const directionConflict = (explicitDebit && (explicitCredit || completion?.direction === 'credit')) ||
    (explicitCredit && completion?.direction === 'debit') ||
    (headingDirection !== 'unknown' && knownDirection !== 'unknown' && headingDirection !== knownDirection) ||
    new Set(readings.map((reading) => reading.direction).filter((value) => value === 'debit' || value === 'credit')).size > 1 ||
    // A printed sign states the ledger side; contradicting words leave it to the person.
    (money.signedDirection !== null && [knownDirection, completion?.direction ?? 'unknown', headingDirection]
      .some((value) => (value === 'debit' || value === 'credit') && value !== money.signedDirection));
  // "Your payment to Jane was received by her bank" is the RECIPIENT's
  // receipt: never money arriving here. Without an explicit outgoing verb the
  // direction is left for the person to decide.
  const counterpartyReceipt = /\b(?:received|credited|accepted)\s+(?:by|to|at|in(?:to)?)\s+(?:her|his|their|the\s+(?:recipient|payee|beneficiary|receiver)(?:['’]s)?)\s+(?:bank|account)\b/iu
    .test(source);
  const readDirection = status === 'posted' || status === 'unknown'
    ? roleUnresolved || directionConflict ? 'unknown' : accountDirection !== null ? accountDirection : knownDirection === 'unknown'
      ? completion?.direction ?? (headingDirection !== 'unknown' ? headingDirection : money.signedDirection ?? 'unknown')
      : knownDirection : 'none';
  // "JAMIE ROE has received your bank transfer of €75" (N26) is the named
  // recipient acknowledging money that LEFT this account. Only a personal name
  // in capitals (2-4 words opening the message, no fintech or account noun)
  // proves that. "Trade Republic has received …" (a broker top-up), "Revolut
  // has received your transfer" (a top-up), "Your savings space has received
  // …", a mixed-case name and "Once JAMIE ROE has received …" leave the
  // direction to the person.
  const receivedYourTransfer = /\bhas\s+received\s+your\s+(?:bank\s+)?transfer\b/iu.test(source);
  const personSubject = source.match(
    /^\s*([A-Z][A-Z'’-]+(?:[ \t]+[A-Z][A-Z'’-]+){1,3})[ \t]+has[ \t]+received[ \t]+your[ \t]+(?:bank[ \t]+)?transfer\b/u,
  )?.[1] ?? null;
  const personReceivedYourTransfer = personSubject !== null &&
    !/\b(?:revolut|n26|paypal|wise|monzo|starling|bunq|venmo|cash\s*app|zelle|klarna|ltd|limited|inc|gmbh|plc|llc|bank|account|space|pocket|vault|savings|wallet|card)\b/iu.test(personSubject);
  let direction = counterpartyReceipt && readDirection === 'credit' ? 'unknown'
    : receivedYourTransfer && readDirection === 'credit' ? personReceivedYourTransfer ? 'debit' : 'unknown'
      : readDirection;
  // Reward/fee footers on purchases do not turn their debit into a card credit.
  // Only refuse a resolved incoming movement, after identifying repayments.
  if (direction === 'credit' && family !== 'card-payment' && isUnqualifiedCardCredit(source, money.amount.spans[0])) {
    status = 'informational';
    direction = 'none';
  }
  if (family === 'unknown' && families.length === 0 && status === 'posted' && !roleUnresolved && !directionConflict &&
    (direction === 'debit' || direction === 'credit') &&
    // A separate fee line may or may not be inside the charge: leave it to the person.
    !money.observations.some((observation) => observation.role === 'fee')) {
    family = ownAccountMovementFamily(maskedSource, direction) ?? family;
  }
  // Preserve source-level selected-movement refusals at the generic Review
  // boundary too. A confirmation cannot manufacture settlement of this source.
  // Folding these Arabic letters is length-preserving, so money spans stay bound.
  const statusSource = source.replace(/[أإآٱ]/gu, 'ا').replace(/ة/gu, 'ه').replace(/[ىئ]/gu, 'ي').replace(/ؤ/gu, 'و');
  // A status word of a language this reader does not know ("Status: Odobrena") is left to the reader that does.
  const selectedNonPosting = direction !== 'credit' && money.amount.spans.some(span =>
    isIncompletePrincipal(statusSource, span) || hasIncompletePrincipalReference(statusSource.slice(span.end)));
  const samePrincipalReturn = money.amount.spans.some(span => hasCompletedPrincipalReturn(source, span));
  const unresolvedReturnAccount = source.includes('استرداد') && money.amount.spans.some(span =>
    completedArabicPrincipalReturnTarget(source, span) === 'account');
  // "Was declined" is already the clearer answer: nothing is left to ask. "At THE CANCELLED" may be the shop.
  if (selectedNonPosting && !(status === 'failed' && money.amount.spans.some((span) => statedOutcome(source, span) === 'refused'))) status = 'informational';
  if (samePrincipalReturn) {
    family = 'refund'; direction = 'credit'; status = 'informational';
  }
  const creditReviewOnly = creditSourceDisposition(source) === 'review';

  const authentication = challenge || readings.some((reading) => reading.family === 'authentication');
  const promotion = [...readings, ...wholeReadings].some((reading) => reading.draft.reasons.includes('promotion'));
  const reviewable = hasAmount || hasStatement || hasBalance;
  const decision = reviewable && status !== 'failed' && !authentication && (!pending || creditReviewOnly) && !promotion ? 'review' : 'ignore';
  // Banks with synthetic-only evidence (Plin, Interbank, BBVA Perú, Santander
  // México, Citibanamex) are identified for Review but never post. Only with
  // that market's context: "Interbank transfer of $500.00" is a US alert.
  const reviewOnlyIssuer = status === 'posted' && REVIEW_ONLY_ISSUER_HINT.test(`${source} ${context.sender ?? ''}`) &&
    isReviewOnlyLatamInstitution(source, context.sender, context.market);
  if (reviewOnlyIssuer) status = 'unknown';
  // Posted only on a pack-language booked heading (alert-semantics.ts
  // HEADING_DEBIT): Review evidence, never posting proof. Beside wording that
  // it did not complete, or a code, limit or instalment offer, it is not even
  // a confident Review reading.
  const postedReadings = readings.filter((reading) => reading.status === 'posted');
  const headingOnly = status === 'posted' && completion?.status !== 'posted' && postedReadings.length > 0 &&
    postedReadings.every((reading) => reading.headingOnly === true);
  if (headingOnly && hasPackUnsettledWording(source)) {
    status = 'unknown';
    direction = 'unknown';
  }
  const issues = [
    ...(headingOnly ? ['booked-heading-only'] : []),
    ...money.amount.issues,
    ...money.observations.flatMap((observation) => observation.field.issues),
    ...Object.values(fields).flatMap((field) => field.issues),
    ...(status === 'unknown' ? ['posting-status-unresolved'] : []),
    ...(reviewOnlyIssuer ? ['institution-review-only'] : []),
    ...(direction === 'unknown' ? ['direction-unresolved'] : []),
    ...(directionConflict ? ['direction-conflict'] : []),
    ...(multiplePostings ? ['multiple-event-adapter-required'] : []),
    ...(fields.merchant.evidence === 'missing' ? ['merchant-unresolved'] : []),
    ...(hasAmount && fields.transactionDate.evidence === 'missing' ? ['transaction-date-unresolved'] : []),
    ...(family === 'statement' && money.statementTotal.evidence === 'missing' ? ['statement-total-unresolved'] : []),
    ...(family === 'statement' && fields.dueDate.evidence === 'missing' ? ['due-date-unresolved'] : []),
    ...(authentication ? ['authentication-not-posting'] : []),
    ...(pending || pendingAnywhere ? ['pending-not-posting'] : []),
    ...(selectedNonPosting || samePrincipalReturn ? ['unsettled-credit-not-posting'] : []),
    ...(cardSettlement ? ['settlement-adapter-required'] : []),
    ...(status === 'failed' ? ['failed-not-posting'] : []),
    ...(promotion ? ['promotion-not-posting'] : []),
  ];

  const event: UniversalBankEvent = {
    version: 1, decision, family, status, direction,
    amount: family === 'statement' || family === 'balance' ? missingUniversalField() : money.amount,
    statementTotal: money.statementTotal, minimumDue: money.minimumDue,
    balance: money.balance, creditLimit: money.creditLimit,
    ...fields,
    ...(unresolvedReturnAccount ? { instrument: missingUniversalField<NonNullable<UniversalBankEvent['instrument']['value']>>() } : {}),
    observations: money.observations, issues: [...new Set(issues)],
  };
  return creditReviewOnly ? informationalCreditReview(source, event) : event;
}
