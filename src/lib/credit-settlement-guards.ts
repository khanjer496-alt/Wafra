import { CURRENCY_MINOR_UNITS } from '@/lib/currency-metadata';
import { withoutGeneralNotes, withoutNotYou } from '@/lib/stated-outcome';
import type { UniversalBankEvent } from '@/lib/universal-types';
/** Qualifications of a credit, shared by posting, principal selection and informational Review. */
const normalized = new Map<string, string>();
export function normalizeCreditText(source: string): string {
  const cached = normalized.get(source);
  if (cached !== undefined) return cached;
  const text = source.normalize('NFKC')
    .replace(/\u0640(?=[0-9٠-٩۰-۹])/g, ' ')
    .replace(/[\u0640\u064B-\u0655\u0670\u200B-\u200F\u061C\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    // Preserve grammatical information before folding the Arabic letters: إن is if, أن is that.
    .replace(/(?<![ء-ي])([وف]?)أن(?![ء-ي])/g, '$1 that_ar ').replace(/(?<![ء-ي])([وف]?)إن(?![ء-ي])/g, '$1 if_ar ')
    // Written without its hamza, at the head of a clause and before what somebody has to do first: "ان وافق التاجر، تم استرداد …".
    .replace(/(^|[.!?؟\n،؛:;]\s*)([وف]?)ان(?=\s+(?:وافق|اكد|أكد|اعتمد|تحقق|قبل|لم|كان|كنت|رغبت|اردت|أردت)(?:ت|وا|م)?(?![ء-ي]))/g, '$1$2 if_ar ')
    .replace(/[أإآٱ]/g, 'ا').replace(/[ىئ]/g, 'ي').replace(/ؤ/g, 'و').replace(/ة/g, 'ه')
    .replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) - (c >= '۰' ? 0x06f0 : 0x0660)))
    .replace(/\bcharge[\s\-–—]*backs?\b/gi, 'chargeback')
    .replace(/[,:;\-–—،؛\n]/g, (c, at, whole) => /\d/.test(whole[at - 1] ?? '') && /\d/.test(whole[at + 1] ?? '') ? c : ' | ')
    .replace(/[.!?؟](?=\s|$)/g, ' || ').replace(/\s+/g, ' ').trim();
  if (normalized.size >= 64) normalized.delete(normalized.keys().next().value!);
  normalized.set(source, text);
  return text;
}
/** "pending" does not stand in "spending". */
export const EN_CREDIT_PENDING_STATUS = String.raw`(?<![A-Za-z])(?:under[-\s]+(?:process(?:ing)?|review|investigation)|in[-\s]+(?:process|progress|queue)|being\s+(?:processed|reviewed|initiated)|pending|awaiting|awaited|on\s+hold|queued|queuing|queueing|scheduled|provisional(?:ly)?|temporar(?:y|ily)|not\s+yet\s+(?:final|complete))\b`;
export const AR_CREDIT_PENDING_STATUS = String.raw`(?<![ء-ي])(?:(?:في\s+[اإ]نتظار|ب[اإ]نتظار)(?![ء-ي])|(?:قيد|تحت)\s+(?:ال)?(?:انتظار|معالج[هة]|تنفيذ|اجراء|إجراء|مراجع[هة]|دراس[هة]|تحقيق|تدقيق|تسوي[هة])|جار[يى]?[\u064B-\u0652]*\s+(?:ال)?(?:معالج[هة]|تنفيذ|تحقق|تدقيق|تسوي[هة])|مجدول[هة]?|معلق[هة]?|موقت[هة]?|لم\s+تتم\s+تسويت[هها]+\s+بعد)(?![ء-ي])`;
const PENDING = new RegExp(`${EN_CREDIT_PENDING_STATUS}|${AR_CREDIT_PENDING_STATUS}`, 'iu');
export const REFUND_REQUEST_NOUN_RE = /\b(?:(?:refund|reversal|chargeback)\s+(?:requests?|claims?|applications?)|requests?\s+(?:for|to)\s+(?:(?:a|the|your)\s+)?(?:refund|reversal|reverse|chargeback))\b|(?<![ء-ي])(?:طلب(?:ك|كم)?\s+(?:ال)?(?:ل?استرداد|ل?استرجاع|ل?عكس|اعاده|اعتراض)|طلبك\s+لاسترداد)(?![ء-ي])/iu;
export const isRefundRequest = (source: string): boolean => REFUND_REQUEST_NOUN_RE.test(normalizeCreditText(source).replace(/\|/g, ' '));
const CREDIT_MENTION = /\b(?:refund(?:ed|ing)?|reversal|revers(?:e[ds]?|ing)|return(?:ed|ing)?|chargeback|disputes?|credit(?:ed|ing)?(?!\s+card)|salary|payroll|deposit(?:ed)?)\b|(?<![ء-ي])و?(?:ب|ك|لل|ل)?(?:ال)?(?:استرداد|استرجاع|ارجاع|اعاده|عكس|اعتراض|ايداع|اضافه|راتب)(?:ه|ها)?(?![ء-ي])/iu;
const REFUND_MENTION = /\b(?:refund(?:ed|ing)?|reversal|revers(?:e[ds]?|ing)|chargeback)\b|(?<![ء-ي])و?(?:ب|ك|لل|ل)?(?:ال)?(?:استرداد|استرجاع|ارجاع|اعاده|عكس)(?:ه|ها)?(?![ء-ي])/iu;
const REVERSAL_NOTE_MENTION = /\b(?:refund(?:ed|ing)?|reversal|revers(?:e[ds]?|ing)|return(?:ed|ing)?|chargeback|disputes?|credited|crediting|credit(?!\s+(?:card|limit|account)))\b|(?<![ء-ي])و?(?:ب|ك|لل|ل)?(?:ال)?(?:استرداد|استرجاع|ارجاع|اعاده|عكس|اعتراض|ايداع|اضافه)(?:ه|ها)?(?![ء-ي])/iu;
// This is deliberately conservative. Always inspect the normalized ORIGINAL,
// never a merchant-masked, clause-selected or request-note-stripped derivative.
// #244: "subject to clearance" has Arabic forms (خاضع/يخضع "subject to" collection or verification, or to the merchant's or
// bank's approval, never to "terms", fees or a review of the message; مشروط "conditional"; مبدئي "provisional"; "under
// collection"; "not available until …"), and a credit can be called conditional, provisional or "the cheque is under
// clearing" in its next sentence. Footers ("some cheques are under clearing", "conditional cashback offers", "بطلب من",
// "لتسوية", "الخدمة غير متاحة حاليا") are not conditions on this credit.
const UNSETTLED_EN = /\b(?:if|unless|subject|upon|provided|once|when|after|until|pending|awaiting|queued|queuing|queueing|scheduled|process|progress|review|request(?:s|ed)?|requir\w*|approval|approve|verification|verify|clearance|eligible|may(?!\s+(?:₱|(?:PHP|P)\s?\d|natanggap|pumasok|dumating|nagpadala|bagong|ka(?:ng)?\b))|can|will|conditional(?:ly)?(?!\s+(?:cashback|offers?|rewards?|discounts?))|provisional(?:ly)?|(?:cheque|check|amount|credit|deposit|funds?)\s+(?:is|are)\s+under\s+(?:clearing|collection|reali[sz]ation))\b/iu;
const UNSETTLED_AR = /(?<![ء-ي\u0671-\u06d3])(?:if_ar|[وف]?(?:اذا|لو|(?<!من\s)عند|بعد|فور|حين|شرط|بشرط|شريطه|رهن|مرهون|(?:في\s+|ب)?انتظار|(?<!(?:تم|سند|اعيد|اعاده)\s)قيد(?!\s+ب?(?:مبلغ|راتب|حواله|ايداع|دفعه|\d))|(?<!حساب\s)جار[ي]?|طلب[ء-ي]*|يتطلب|تتطلب|موافقه|تحقق|تسويه|سوف|يمكن|(?:خاضع(?:ه)?|يخضع|تخضع)(?=(?:\s+[ء-ي]+){0,3}?\s+(?:(?:لل|ل|ال)?(?:تحصيل|تحقق|تدقيق)|(?:لل|ل)?عمليه\s+(?:ال)?(?:تحصيل|تحقق|تدقيق)|(?:لل|ل)?(?:موافقه|مراجعه)\s+(?:ال)?(?:تاجر|بنك))(?![ء-ي]))|مشروط(?:ه)?|مبديي(?:ه)?|موقت(?:ا|ه)?|تحت\s+(?:ال)?تحصيل|غير\s+متاح(?:ه)?\s+(?:حتي|لحين|الي\s+حين|بعد))|[وف]?(?:ال|بال|لل)(?:شرط|انتظار|طلب[ء-ي]*|موافقه|تحقق|تسويه))(?![ء-ي\u0671-\u06d3])/iu;
// What a bank prints under every alert is not a condition on this credit: whom to call about a movement the
// reader did not make, message rates, what the app can show, an approval code. Nor is the month of May.
const DISPUTE_CONTACT = String.raw`[^|]{0,28}(?:\|\s*)?(?:(?:please|pls|kindly|then|immediately|urgently|report|inform)\s+)*(?:call|dial|sms|text|fwd|forward|contact|report|inform|block|reply|chat|tap)\b`;
const STANDING_ADVICE = new RegExp([
  String.raw`\bif\s+(?:(?:this|it|(?:this\s+|the\s+)?transaction)\s+)?(?:(?:was|is|were|has)\s+)?(?:not|(?:was|is)n['’]?t)\s+(?:been\s+)?(?:done|used|made|initiated|authori[sz]ed|recogni[sz]ed|by\s+you|you)\b${DISPUTE_CONTACT}`,
  String.raw`\bif\s+(?:(?:this|it)\s+(?:is|was)\s+)?(?:unauthori[sz]ed|fraudulent|suspicious)\b${DISPUTE_CONTACT}`,
  String.raw`\bif\s+you\s+(?:did\s+not|didn['’]?t|have\s+not|haven['’]?t|do\s+not|don['’]?t)\s+(?:make|do|initiate|authori[sz]e|recogni[sz]e)\b${DISPUTE_CONTACT}`,
  // "Not expecting this money? With a joint A/C it may be meant for the other holder."
  String.raw`\bif\s+(?:it|this)(?:['’]?s|\s+is)\s+a\s+joint\s+(?:a\/?c|account)\b(?:\s*\|?\s*(?:it|this)\s+(?:may|might|could)\s+be\s+for\s+(?:your|the)\s+(?:joint|other)\s+(?:(?:a\/?c|account)\s+)?holder\b)?`,
  String.raw`\b(?:rates?|charges?|fees?)\s+may\s+apply\b`,
  String.raw`\byou\s+can\s+(?:now\s+|also\s+)?(?:access|view|check|see|track|download|transact|deposit\s+another)\b`,
  String.raw`\bapproval\s+(?:code|no|number|id)\b`,
  // "This amount will be added to your card's balance and is not a payment of what is due", "it can be used at points of sale".
  String.raw`يرجي\s+ملاحظه\s+(?:ان|that_ar)\s+هذا\s+المبلغ\s+سيتم\s+اضافته\s+الي\s+رصيد\s+بطاقت[^|]*`,
  String.raw`يمكن\s+استخدامه\s+في\s+نقاط\s+البيع[^|]*`,
  String.raw`\bcredits\s+post\s+cut\s*(?:\|\s*)?offs?\s+will\s+be\s+available\s+(?:the\s+)?next\s+day\b`,
  String.raw`\b\d{1,2}(?:st|nd|rd|th)?\s*(?:\|\s*)?may\b(?=\s*(?:\|\s*)?(?:\d|\||$))|\bmay\s*(?:\|\s*)?\d{1,2}(?:st|nd|rd|th)?\b(?=\s*(?:\|\s*)?(?:\d|\||at\b|$))`,
].join('|'), 'giu');
// Productive سـ + present-tense prefix, including conjunctions and folded first-person alef. This is a conservative
// Review hold, never proof of money. People, shops and time words begin the same way (سالم، ساره، سيف، سناء، ساعه،
// ستاربكس), so a listed noun is never a verb, and in a name's place ("من: …") only a verb banks really use is one.
const FUTURE_AR = /(?<![ء-ي])[وف]?س([يتنا])([ء-ي]{2,})(?![ء-ي])/gu;
const FUTURE_STEM = /^(?:ت?تم|ت?صل|ضاف|ودع|قوم|ظهر|كون|عاد|حول|دفع|خصم|حتسب|حصل|س?ترد|رد|رجع|عود|نعكس|س?تلم|ستغرق|بدا|راجع|تصل|تلقي|بلغ|صدر|فعل|لغي|صبح|دخل|تاح|حين|طبق|رسل|سدد|قبل|رفض|نفذ|عالج|كتمل|توفر|سمح|مكن|ستحق|ستكمل|جري|نتهي|ضيف|عيد|ستخدم|تخذ|بقي|ستمر|نشر|شعر|علم|خطر|بعث|سوي|قيد|ضع|دع)(?:ون|ان|ها|ه|هم|ك|كم|نا)?$/u;
const NOT_FUTURE = new RegExp(`^(?:${[
  'ا(?:لم|لمه|لمين|ره|ري|ريه|مي|ميه|مر|مره|مح|جد|جده|جي|هر|هره|دن|بق|بقه|بقا|طع|عد|عي|لي|مان|مسونج|مسونغ|مبا|بك|كو|سكو|فكو|ند|نت|ندويتش|ندوتش|عه|عات|عتين|حه|حل|حات|يق|يل|يد|كن|خن|خنه|بع|بعه|دس|دسه|لف|لفه|فيولا|يبر|لون|وند)',
  'ي(?:ف|فان|د|ده|دات|دي|اده|ادتي|ادتك|ادتكم|ادته|ادتها|ادتهم|ادتنا|تي|اره|ارات|نا|ناء|نما|رفس|رفيس|رفيسز|جما|منز|راميك|وله|احه|احي|احيه|اسه|لان|رين|كو|تروين|فورا|فوره|تيزن|كيوريتي|ل|لز|له|ستم|را|راج|هات|لا)',
  'ت(?:اربكس|ار|ارز|اندرد|ور|ورز|وديو|ايل|ي|ين|ون|ه|ر|اره|اير|يشن|ريت|يفن|يف|يل|يك|اد|ديو|وري|رن)',
  'ن(?:د|دس|دات|دي|ان|اء|ا|اب|ابل|ابشات|اك|ه|وات|وي|ويا|ويه|ت|تات|تر|ترال|غافوره|دوتش|بله|جر|بل|ام|يور|مار|اره|ديان|ون)',
].join('|')})$`, 'u');
const NAME_LEAD = /(?:^|[\s|])(?:من|الي|لصالح|باسم|اسم|حساب|المرسل|المستفيد|المحول|العميل|السيد|السيده|صاحب|from|to|by|name|sender|beneficiary)\s*(?:\|\s*)?(?:[ء-ي]+\s+){0,3}$/iu;
const hasFutureArabic = (original: string): boolean => {
  for (const found of original.matchAll(FUTURE_AR)) {
    const [, prefix, rest] = found;
    if (NOT_FUTURE.test(prefix + rest)) continue;
    // No bank writes "I will": a word in سا is a name or a noun unless it is one of the verbs above.
    const named = prefix === 'ا' || NAME_LEAD.test(original.slice(Math.max(0, found.index - 60), found.index));
    if (!named || FUTURE_STEM.test(rest)) return true;
  }
  return false;
};
// "Cheque deposits in A/C are subject to clearing" is true of every cheque; under a salary or a transfer it says nothing.
const CHEQUE_FOOTER = /\b(?:cheque|check|chq)\s+deposits\s+in\s+(?:your\s+)?(?:a\/?c|accounts?)\s+are\s+subject\s+to\s+(?:clearing|clearance|reali[sz]ation)\b/iu;
/**
 * "from Will Smith", "May Chen sent you", "Can Yılmaz", "Hi Will, …": people, and no verb. A bank that begins every word with a capital writes its verbs that way
 * too ("Refund Of ¤ From NOON Will Reflect In Your Card"), so a name stands where one belongs, and what follows is no verb of a promise. "CTY MAY" makes clothes in Vietnam, and "May pumasok na …" is how the
 * Philippines say that something is there.
 */
const NO_VERB = /(?<=(?:^|[|:;,.!?(\n]|(?<!\p{L})(?:from|to|by|at|for|of|with|and|via|dear|hi|hello|name|sender|payee|beneficiary|From|To|By|Dear|Hi|Hello|von|an|de|di|da|van))\s*)(?<!\p{L})(?:Will|May|Can)\s+(?!(?:You|I|We|Be|Not|Apply|Take|Vary|Your|The|This|It|They|Have|Also|Only|Still|Now|Soon|Then|Reflect|Post|Arrive|Appear|Show|Complete|Reach|Earn|Get|Receive|Credit|Expire|Win|Redeem|Use|Enjoy|Avail|Claim|Pay|Settle|Process|Return|Land|Come|Go|Occur|Happen|Start|Begin|End|Close|Change|Remain|Stay|Follow|Need|Require|Include|Cost|Lose|Save|Collect|Withdraw|Transfer|Send|Deposit|Cancel|Refund|Reverse|Clear|Update|Contact|Call|Visit|Check|View|Access|Track|Continue|Result|Incur|Attract|Affect|Make|Add|Shop|Spend|Buy|Choose|Help|Let|See|Find|Convert|Split|Qualify|Run|Last|Vary|Issue|Release|Hold|Reach)(?!\p{L}))\p{Lu}[\p{Ll}'’-]+|(?<=(?<!\p{L})(?:[Dd]ear|[Hh]i|[Hh]ello|[Hh]ey)\s)(?:Will|May|Can)(?=\s?[|,!:])|(?<!\p{L})(?:CTY|CONG\s+TY|CTCP|TNHH)\s+(?:\p{Lu}+\s+){0,3}?MAY(?!\p{L})|(?<!\p{L})[Mm]ay\s+(?:na(?:tanggap|gpadala|gbayad|tanggal|ibayad|idagdag|kaltas|ipadala|kuha|ka-?credit)\p{L}*|na-\p{L}+|pumasok|dumating|bagong?|nag-?\p{Ll}{3,}|ipina\p{Ll}+|idini\p{Ll}+)(?!\p{L})/gu;
/** "… is back in your account after a cancelled trip", "refund for your returned item": why the money came back, and no condition on it. */
const CALLED_OFF = /\b(?:for|after|from|on|of|following|because\s+of|due\s+to)\s+(?:(?:the|a|an|your|this|that)\s+)?(?:cancell?ed|returned|failed|missed|undelivered|unfulfilled|faulty|incomplete)\s+(?:[a-z][\w'’-]*\s+){0,2}(?:orders?|trips?|rides?|bookings?|reservations?|flights?|tickets?|journeys?|items?|goods|deliver(?:y|ies)|stays?|tours?|subscriptions?|events?|appointments?|class(?:es)?|purchases?)\b/giu;
/** "Sam paid your request", "received … for your payment request": the request that this money answers, and none that waits. */
const ANSWERED = /\b(?:paid|accepted|fulfilled|completed)\s+your\s+(?:(?:money|payment)\s+)?requests?\b|\bfor\s+your\s+(?:(?:money|payment)\s+)?requests?\b(?!\s+(?:is|was|will|to|no|number|has|under|and)\b)/giu;
/** "بعد إلغاء الطلبية", "عن إرجاع المنتج": the same in Arabic. */
const CALLED_OFF_AR = /(?<![ء-ي])(?:بعد|بسبب|نتيجه|عن|مقابل|اثر)\s+(?:ال)?(?:الغاء|ارجاع|استرجاع|اعاده)\s+(?:ال)?(?:طلب(?:ك|كم|يه|يتك|يتكم)?|رحل(?:ه|تك|تكم)|حجز(?:ك|كم)?|تذكر(?:ه|تك)|شراء|مشتريات(?:ك|كم)?|منتج|سلعه|بضاعه)(?![ء-ي])/gu;
/**
 * A sentence that serves the reader and says nothing of the money: "You can use it to buy load, shop online, and more!", "Need help?
 * Call us when it suits you", "For details visit …". One that tells how to get the money ("Accept it once …", "verify to receive") is none.
 */
const SERVICE = /^(?:\|\s*)*(?:(?:please|pls|kindly|just|simply|now)\s+)*(?:you\s+can|(?:need|want|looking\s+for)\b|(?:any\s+)?(?:questions?|queries|concerns?|doubts?)\b|for\s+(?:more|any|help|details?|support|assistance|further|info\p{L}*|quer\p{L}+|enquir\p{L}+|inquir\p{L}+|questions?|complaints?)\b|to\s+(?:learn|see|view|manage|stop|opt|unsubscribe|know|dispute|report|block|check|download|find|contact|rate)\b|(?:call|contact|chat|dial|text|sms|e-?mail|visit|download|log\s?in|sign\s?in|open|tap|click|check|see|view|learn|read|follow|join|shop|refer|invite|rate|manage|track|reply|enjoy|earn|save|get|stay|keep|never|do\s+not|don['’]?t|beware|thank(?:s|\s+you)|terms|t&cs?|if\s+you\s+(?:have|need|think|suspect|believe|want|wish|require))\b)/iu;
const GETS_THE_MONEY = /\b(?:accept|claim|verif\w*|confirm\w*|release\w*|activat\w*|complet\w*|collect\w*|approv\w*|receive|unlock\w*|expir\w*|before|within|until|pending|once|unless)\b/iu;
const withoutService = (text: string): string => text.split(/\s*\|\|\s*/).filter((sentence) => !(SERVICE.test(sentence.trim()) && !GETS_THE_MONEY.test(sentence))).join(' || ');
/** `apart`: whether the sentences that only serve the reader are left out, where another reader has already found the payment finished. */
export const hasUnsettledCreditToken = (told: string, apart = false): boolean => {
  // "The final amount may change", "Transfers made after 5 pm are processed the next working day": beneath the credit, and none of it on this one.
  // Nor is "If you don't recognise this, …", which only says what somebody else should do.
  const source = withoutNotYou(withoutGeneralNotes(told));
  const text = (apart ? withoutService(normalizeCreditText(source)) : normalizeCreditText(source)).replace(STANDING_ADVICE, ' ').replace(NO_VERB, ' ').replace(CALLED_OFF, ' ').replace(CALLED_OFF_AR, ' ').replace(ANSWERED, ' ');
  const plain = text.replace(CHEQUE_FOOTER, ' ');
  const original = /\b(?:cheques?|checks?|chqs?|clg|cts)\b/iu.test(plain) ? text : plain;
  return UNSETTLED_EN.test(original) || UNSETTLED_AR.test(original) || hasFutureArabic(original);
};
const CREDIT_MENTION_SCAN = new RegExp(CREDIT_MENTION.source, 'giu');
export function mentionsCredit(source: string): boolean {
  const original = normalizeCreditText(source);
  CREDIT_MENTION_SCAN.lastIndex = 0;
  try {
    for (let match = CREDIT_MENTION_SCAN.exec(original); match; match = CREDIT_MENTION_SCAN.exec(original)) {
      if (match[0].toLowerCase() === 'credit' &&
        (/\b(?:available|avail|avl)\s*(?:\|+\s*)?$/iu.test(original.slice(Math.max(0, match.index - 24), match.index)) ||
          /^\s*(?:\|+\s*)?(?:card|limit)\b/iu.test(original.slice(match.index + match[0].length)))) continue;
      return true;
    }
    return false;
  } finally { CREDIT_MENTION_SCAN.lastIndex = 0; }
}
export const mentionsRefund = (source: string): boolean => REFUND_MENTION.test(normalizeCreditText(source));

/** A conditional debit quotation is not the separately completed debit we preserve. */
export function hasConditionalDebitLead(source: string): boolean {
  const text = normalizeCreditText(source);
  if (!REVERSAL_NOTE_MENTION.test(text)) return false;
  const amount = text.search(/\d/u);
  return amount >= 0 && /\b(?:debited|charged|purchase|spent|withdrawn)\b|(?:تم|تمت)\s+(?:ال)?(?:خصم|شراء|دفع|سحب)/iu.test(text) &&
    hasCreditCondition(text.slice(0, amount));
}

/** The source spans remain in the original spelling; normalization is detection only. */
export function completedDebitBesideCredit(source: string, provesExpense?: (clause: string) => boolean): { debit: string; credit: string } | null {
  if (!REVERSAL_NOTE_MENTION.test(normalizeCreditText(source)) || hasConditionalDebitLead(source)) return null;
  const parts = source.split(/(?<=[.!?؟])\s+|[;؛\n]+|(?<![0-9٠-٩۰-۹])[,،]|[,،](?![0-9٠-٩۰-۹])|\s+(?:but|while)\s+(?=(?:your|the)\s+(?:refund|reversal|charge[\s-]*back))|\s*[-–—]\s*(?=(?:refund|reversal|charge[\s-]*back)\b)/iu);
  if (parts.length < 2) return null;
  const debit = parts.filter(part => {
    const text = normalizeCreditText(part);
    return /\d/.test(text) &&
      (provesExpense ? provesExpense(part) :
        /\b(?:was\s+debited|has\s+been\s+debited|debited\s+from|charged|purchased|spent|paid\s+(?:at|to)|used\s+(?:at|for)|withdrawn\s+from|(?:made|successful)\s+(?:a\s+)?purchase)\b|(?:^|\|)\s*purchase\b|\b(?:debit|credit)\s+card\s+purchase\b|(?:تم|تمت)\s+(?:ال)?(?:خصم|شراء|دفع|سحب)/iu.test(text) &&
          !/\b(?:not|failed|declined|unsuccessful|rejected)\b|(?<![ء-ي])(?:لم|لن|فشل|رفض)(?![ء-ي])/iu.test(text));
  });
  // Account credit-limit/availability fields are not reversal notes. Keep
  // them with the original receipt so its balance/limit facts survive.
  const credit = parts.filter(part => !debit.includes(part) && REVERSAL_NOTE_MENTION.test(normalizeCreditText(part)));
  return debit.length === 1 && credit.length > 0 ? { debit: debit[0], credit: credit.join(' ') } : null;
}
const OWN_REFERENCE = /^(?:(?:this|the|that|same|your)\s+(?:credit|refund|amount|money|funds|reversal|cheque|check|dispute|claim|hold|lien|bank|sum|transfer|transaction|payment|deposit|approval|verification|confirmation|clearance|permission|consent)|(?:it|its|them)\b|(?:the\s+)?same\b|(?:this|these|those|they)\s+(?=(?:is|are|was|were|will|shall|has|have|can|could|would|may)\b)|status\b|(?:هذا|نفس|ذلك)\s+(?:ال)?(?:مبلغ|استرداد|ايداع)|(?:ال)?(?:مبلغ|استرداد|حاله)(?![ء-ي]))/iu;
// Qualifiers always see the same normalized original, before any field masking.
export function creditQualificationScope(source: string): string {
  return normalizeCreditText(source);
}
const EN_PAST_EVENT = /\b(?:after|once|when|following)\s+(?![^|.]*\b(?:will|would|shall|may|might|if|unless)\b)([^|.]*?)\b(?:approved|verified|confirmed|cleared|accepted|completed|cancell?ed|signed\s+off)\b/giu;
const AR_PAST_EVENT = /(?:بعد(?:\s+(?:ان|that_ar))?|عندما|حين)\s+(?:ان\s+)?(?:(?:قد\s+)?(?:وافق|اكد|اعتمد|تحقق)|(?:تم|تمت)\s+(?:ال)?(?:تحقق|تاكيد|اعتماد|موافقه|الغاء|ارجاع|استرجاع|مراجعه))/gu;
function withoutPastEvents(text: string): string {
  return text.replace(EN_PAST_EVENT, (all, subject) => !subject.trim() || /^(?:(?:successfully|fully|finally|already|just|now)\s*)+$/iu.test(subject.trim()) || /\b(?:is|are|gets?)\b/iu.test(subject) ? all : ' ').replace(AR_PAST_EVENT, ' ')
    .replace(/\bonce\s+(?:again|more)\b/gi, ' ')
    .replace(/\bafter\s+(?:(?:your|the|this)\s+)?(?:cancell?ation|return|refund\s+request|verification|clearance|review|investigation|dispute(?:\s+resolution)?|chargeback|reversal)\b/gi, ' ')
    .replace(/(?:عند|عندما|بمجرد(?:\s+(?:ان|that_ar))?|بعد(?:\s+(?:ان|that_ar))?)\s+(?:ال)?(?:الغاء|ارجاع|استرجاع|مراجعه|تحقق|اعتراض|نزاع)(?:\s+(?:ال)?(?:طلب|طلبك|عمليه|معامله|شراء|منتج|سلعه|بضاعه|مشتريات)){0,3}(?=\s+و?(?:قد\s+)?(?:تم|تمت)(?![ء-ي]))/g, ' ')
    .replace(/بعد\s+(?:ال)?تحقق(?:\s+من\s+(?:ال)?طلب)?/g, ' ')
    .replace(/عند\s+(?:الساعه|الوقت)\s+\d[\d:]*|تم\s+(?:ال)?تحقق\s+من\s+(?:ال)?عمليه/g, ' ');
}
export const hasPastCreditEvent = (text: string): boolean => {
  const scope = creditQualificationScope(text);
  return withoutPastEvents(scope) !== scope;
};
export const CREDIT_CONDITION_SOURCE = String.raw`\b(?:subject\s+to|conditional\s+(?:on|upon)|contingent\s+(?:on|upon)|depending\s+on|assuming|(?:as|so)\s+long\s+as|on\s+condition(?:\s+that)?|in\s+(?:the\s+)?event(?:\s+of)?|in\s+case(?:\s+of)?|provided(?:\s+that)?|providing(?:\s+that)?|if|unless|until|whether|till|should)\b|\b(?:once|when|after|upon)\s+|\bon\s+(?:(?:successful|final|merchant|bank)\s+)*(?:approval|verification|clearance|confirmation|receipt)\b|(?<![ء-ي])(?:if_ar|اذا|لو|في\s+حال(?:ه)?|بشرط|شريطه|شرط|رهن|مرهون|لحين|حتي|ريثما|بمجرد|عند|عندما|متي|حينما|حين)(?![ء-ي])|(?<![ء-ي])بعد\s+(?:ال)?(?:موافقه|اعتماد)(?![ء-ي])`;
const CONDITION_SCAN = new RegExp(CREDIT_CONDITION_SOURCE, 'giu');
export function hasCreditCondition(source: string): boolean {
  const original = normalizeCreditText(source);
  // Detect on the whole original. An additional, unrelated reporting sentence
  // (for example a business period ending "till <date>") is not a condition
  // on the completed credit. No merchant/company/request text is masked.
  CONDITION_SCAN.lastIndex = 0;
  try {
    for (let match = CONDITION_SCAN.exec(original); match; match = CONDITION_SCAN.exec(original)) {
      const prior = original.lastIndexOf('||', match.index);
      const end = original.indexOf('||', match.index);
      const sentence = original.slice(prior < 0 ? 0 : prior + 2, end < 0 ? original.length : end).trim();
      if (prior < 0 || CREDIT_MENTION.test(sentence) || OWN_REFERENCE.test(sentence) ||
        OWN_REFERENCE.test(original.slice(match.index + match[0].length).trim())) return true;
    }
    return false;
  } finally { CONDITION_SCAN.lastIndex = 0; }
}
export function hasPendingCreditStatus(source: string): boolean {
  const text = normalizeCreditText(source);
  const workflowText = text.replace(/\bas\s+requested\b/gi, ' ');
  const workflow = /\b(?:initiated|submitted|requested|raised|lodged|registered|logged)\b/iu.test(workflowText);
  const completedMoney = /\b(?:has|have|had)\s+(?:(?:now|already|just)\s+)?been\s+(?:(?:successfully|fully|now)\s+)?(?:credited|refunded|reversed|returned|deposited|posted)\b|\b(?:was|were)\s+(?:(?:successfully|fully|now)\s+)?(?:credited|refunded|reversed|returned|deposited|posted)\b|(?<!\b(?:be|being|if|once|when|until)\s+)\b(?:credited|refunded|reversed|returned|deposited|posted)\s+(?:back\s+)?(?:to|into|onto)\s+your\b/iu.test(text);
  const decisionState = text.replace(/\b(?:no|not)\s+(?:approval|verification|confirmation|clearance|permission|consent)\s+(?:is\s+)?(?:required|needed)\b/giu, ' ');
  const requiredDecision = /\b(?:approval|verification|confirmation|clearance|permission|consent)\s+(?:(?:is|remains?)\s+)?(?:required|needed|outstanding)\b/iu.test(decisionState);
  return PENDING.test(text) || requiredDecision || (workflow && !completedMoney) || /\b(?:will|would|shall|may|might|can|could)\s+(?:(?:not|soon|shortly|be|been)\s+)*(?:credit|refund|revers|return|deposit|receiv)\w*\b/iu.test(text);
}
export const hasLeadingCreditCondition = (source: string): boolean => hasCreditCondition(source);
export const isHistoricalCreditClaim = (source: string): boolean => /(?:^|\|)\s*(?:(?:a|the|your)\s+)?(?:previous|earlier|prior|old)\s+(?:refund|reversal|credit)\b/iu.test(normalizeCreditText(source));
export function hasSettledCreditReceipt(source: string): boolean {
  if (isHistoricalCreditClaim(source)) return false;
  const text = creditQualificationScope(source);
  if (hasCreditCondition(text) || hasPendingCreditStatus(text) || /\b(?:not|never)\s+(?:(?:yet|been|be|successfully)\s+)*(?:credited|refunded|reversed|returned|deposited|received|completed|settled)\b/iu.test(text)) return false;
  const head = /\b(?:credit(?!\s+card\b)(?:\s+(?:transaction|transfer|payment))?|refund|reversal|chargeback)\s+([\p{L}][\p{L}'’]*)\b/iu.exec(text);
  const monetaryHead = !head || /^(?:of|for|from|to|amount|has|have|had|was|were|is|are|received|arrived|credited|refunded|returned|reversed|deposited|posted|processed|successful|successfully|complete|completed|settled|done)$/iu.test(head[1]) || Object.hasOwn(CURRENCY_MINOR_UNITS, head[1].toUpperCase());
  // A completed process subject (an application, appeal, ticket...) is not the money subject.
  const actualMoneyVerb = /\b(?:credited|refunded|returned|reversed|deposited|posted)\s+(?:back\s+)?(?:to|into|onto|in|on)\s+(?:your|the\s+original)\b/iu.test(text);
  if (!monetaryHead && !actualMoneyVerb) return false;
  const receipt = /\b(?:credited|refunded|reversed|returned|deposited|posted|received|arrived|applied|processed|complete(?:d)?|successful|settled|done|paid\s+back)\b|(?<![ء-ي])(?:تم|تمت)\s+(?:(?:تاكيد|تنفيذ)\s+)?(?:ال)?(?:استرداد|استرجاع|ارجاع|اعاده|عكس|ايداع|اضافه|معالجه)/iu.test(text);
  if (!receipt) return false;
  // Request receipt/completion is not money receipt; a separate money verb is necessary.
  return !isRefundRequest(text) || /\b(?:credited|refunded|reversed|returned|deposited)\b|(?:تم|تمت)\s+(?:استرداد|ايداع|عكس)/iu.test(text);
}
export type CreditSourceDisposition = 'post' | 'review' | 'not-credit';
export function creditSourceDisposition(source: string): CreditSourceDisposition {
  const text = normalizeCreditText(source);
  if (mentionsCredit(source) && (hasUnsettledCreditToken(source) || hasPendingCreditStatus(source))) return 'review';
  // Headline completion is a refund/reversal rule. Typed account credits,
  // payroll and deposits retain their mature receipt grammar; the final
  // original-text token guard still governs ANY incoming transaction.
  if (!REFUND_MENTION.test(text)) return 'not-credit';
  if (/\b(?:cash\s*back|rewards?|points|miles|bonus)\b|(?:استرداد|استرجاع)\s+(?:ال)?نقدي/iu.test(text)) return 'not-credit';
  const sentences = text.split(/\s*\|\|\s*/);
  const index = sentences.findIndex(sentence => CREDIT_MENTION.test(sentence) && /(?:\b[A-Z]{3}\s*\d|\d[\d,.]*\s*(?:[A-Z]{3}\b|درهم|ريال))|(?:درهم|ريال)\s*\d/iu.test(sentence));
  if (index < 0) return 'not-credit';
  const owned = [sentences[index]];
  for (const later of sentences.slice(index + 1)) if (OWN_REFERENCE.test(later.trim())) owned.push(later);
  const scope = owned.join(' | ');
  const bareActiveCondition = /(?:^|\|)\s*و?ان\s+(?!(?:قد\s+)?(?:تم|يتم|كان)(?:\s|$))/u.test(scope);
  return bareActiveCondition || hasCreditCondition(scope) || hasPendingCreditStatus(scope) || !hasSettledCreditReceipt(scope) ? 'review' : 'post';
}

/** The existing Review contract: retain uncertain credit evidence, never confirmation authority. */
export function informationalCreditReview(source: string, event: UniversalBankEvent): UniversalBankEvent {
  const original = normalizeCreditText(source);
  const debitMovement = /\b(?:debited|charged|withdrawn|paid\s+out|used\s+(?:at|for)|spent)\b|(?:تم|تمت)\s+(?:ال)?(?:خصم|سحب|دفع)/iu.test(original);
  const refundClaim = mentionsRefund(source) && !debitMovement && !completedDebitBesideCredit(source);
  if (event.direction === 'debit' && event.status === 'posted' && !refundClaim) return event;
  if (event.family === 'authentication' || event.family === 'card-payment' ||
    event.issues.some(issue => /^(?:authentication|promotion)-not-posting$/.test(issue))) return event;
  const transactionFields = event.observations.filter(o => o.role === 'transaction' && o.field.evidence === 'explicit');
  let amount = event.amount.evidence !== 'missing' ? event.amount
    : transactionFields.length === 1 ? transactionFields[0].field : event.amount;
  if (amount.evidence === 'ambiguous' && amount.alternatives.length > 1 && amount.alternatives.every(money =>
    money.currency === amount.alternatives[0].currency && money.exponent === amount.alternatives[0].exponent &&
    money.minorUnits === amount.alternatives[0].minorUnits)) {
    // Equal quoted figures may describe a request and its credit. This proves
    // only the displayed value, never completion or a second posting.
    amount = { ...amount, value: amount.alternatives[0], evidence: 'explicit', alternatives: [] };
  }
  if (amount.evidence === 'missing') return event;
  const obligation = ['balance', 'statement', 'bill', 'card-payment'].includes(event.family);
  if (obligation && (transactionFields.length !== 1 || event.statementTotal.evidence === 'explicit' ||
    event.minimumDue.evidence === 'explicit')) return event;
  return { ...event, amount, decision: 'review', status: 'informational',
    family: refundClaim ? 'refund' : event.family === 'unknown' || obligation ? (/refund|reversal|charge[ -]*back|استرداد|استرجاع|عكس/iu.test(source) ? 'refund' : 'transfer') : event.family,
    direction: refundClaim || event.direction === 'unknown' || event.direction === 'none' ? 'credit' : event.direction,
    observations: event.observations.map(observation => observation.field.spans.some(span =>
      amount.spans.some(primary => primary.start === span.start && primary.end === span.end))
        ? { ...observation, role: 'transaction' as const } : observation),
    issues: [...new Set([...event.issues, 'unsettled-credit-not-posting'])] };
}

/** Unsettled bank money can be retained, while authentication, links and actual failures keep their refusal. */
export function canReviewCreditRefusal(source: string, reason: string | null): boolean {
  if (reason === null || reason === 'pending-processing') return true;
  if (reason !== 'declined') return false;
  return (hasCreditCondition(source) && /\b(?:if|unless|whether)\b[^.!?]{0,80}\b(?:rejected|declined)\b/iu.test(source)) ||
    /لم\s+(?:يتم|تتم)\s+(?:تسويت|تسويه|معالجه|تنفيذ)[^|]{0,20}\s+بعد/u.test(normalizeCreditText(source));
}
