/**
 * The wording guards in best-effort-autopost.ts refuse a message on single
 * words: "cashback", "OTP", "request", "reversed", any link. In a payment the
 * worldwide reader has already read as done, those same words are often a
 * footer, a bank's name or the shop's own name:
 *
 *   "You spent £27.80 at Waitrose. You earned £0.27 cashback."
 *   "OTP banka: Priliv 1.362,15 EUR na racun ...4490"
 *   "Rs.38.00 is debited A/c XX1234 … click kotak.com/fraud"
 *
 * This blanks only those shapes, and only when the reader found one finished
 * payment, so every other refusal still stands. Blanked characters become
 * spaces: positions in the text do not move.
 */
import { tellsWhomToCall } from '@/lib/alert-notes';
import { isPrivateNumber, NOT_YOU as NOT_YOUR_PAYMENT } from '@/lib/world-alert-doubt';
import { SPLIT_OFFER, type WorldReading } from '@/lib/world-alert-reader';

type Span = { start: number; end: number };
type Shape = readonly [pattern: RegExp, when?: (reading: WorldReading, source: string, trusted: boolean) => boolean];

const arrived = (reading: WorldReading): boolean => reading.direction === 'credit';
const returned = (reading: WorldReading): boolean => (reading.family === 'refund' || reading.family === 'cashback') && arrived(reading);
const spent = (reading: WorldReading): boolean => reading.direction === 'debit';
/** Its own card or account, or the balance after it: what a stranger's message does not carry. */
const accounted = (reading: WorldReading): boolean => reading.tail !== null || reading.balance !== null;

/** "You paid £24.90 at NORTHSHOP. The amount will be debited within 2 days.", in whatever language: when the money leaves the account. */
const saysWhenPaid = (reading: WorldReading, part: Span): boolean => spent(reading) && reading.status === 'posted' && reading.marks.some(({ meaning, start, end }) => meaning === 'F' && start >= part.start && end <= part.end) &&
  !reading.marks.some(({ meaning, start, end }) => 'XHOQPrcI'.includes(meaning) && start >= part.start && end <= part.end && !reading.marks.some((mark) => mark.meaning === 'F' && mark.start < end && mark.end > start));

const SHAPES: readonly Shape[] = [
  // Names: OTP Bank and its sisters, a purchase made with the card's PIN, a card called "Cash Back".
  [/\bOTP(?=\s*(?:bank\p{L}*|group|leasing|direkt|smart|k[aá]rtya)(?!\p{L}))|^\s*OTP(?=\s?:\s?(?:k[aá]rty|sz[aá]ml|[aá]tutal|k[eé]szp[eé]nz|v[aá]s[aá]rl|terhel|j[oó]v[aá]))/giu],
  [/\bPIN(?=\s+(?:purchase|sale|pos|debit|transaction|withdrawal)\b)/giu],
  [/\bcash\s?back(?=\s+(?:visa|master\s?card|amex|world|infinite|platinum|signature|credit|debit|card)\b)/giu],
  [/(?<=\bpurchase\s?(?:&|and|with|\+)\s?)cash\s?back\b/giu, spent],
  // "Card used for Meal and Culture": which purse of the card paid.
  [/(?<=^\s*card\s+(?:was\s+)?used\s+(?:for|with)\s+(?:\p{L}+\s+(?:and|&|e|y)\s+)?)(?:gift|voucher|vale|prize)\p{L}*/giu, spent],
  // "hoan tien 64,000 VND … theo chuong trinh khuyen mai", "as part of the spring promotion": why the money came.
  [/(?<!\p{L})(?:(?:theo|thu[ộo]c|t[ừu])\s+ch[ươuo]+ng\s+tr[ìi]nh(?:\s+(?:khuy[ếe]n\s+m[ãạa]i|[ưu]u\s+[đd][ãa]i|ho[àa]n\s+ti[ềe]n))*|as\s+part\s+of\s+(?:the|our|your)\s+(?:\p{L}+\s+){0,3}(?:promo\p{L}*|offer|campaign)|por\s+la\s+(?:promoci[óo]n|campa[ñn]a|oferta)|im\s+rahmen\s+(?:der|unserer|einer)\s+(?:aktion|kampagne)|dans\s+le\s+cadre\s+de\s+(?:l['’]\s?offre|la\s+(?:promotion|campagne)))(?!\p{L})/giu, arrived],
  // "VISA CASHBACK 1234 SU DUNG -150,000 VND": what the card is called, before its digits.
  [/\bcash\s?back(?=\s*[xX*•.]{0,8}\s?\d{4}(?![\d.,]))/giu, spent],
  // "Vous avez dépensé 12,40 € … et gagné 0,12 € de cashback": what the payment that was told has earned.
  [/(?<!\p{L})cash\s?back(?!\p{L})/giu, (reading) => spent(reading) && reading.status === 'posted' && reading.marks.some(({ meaning, end }) => meaning === 'd' && !!reading.principal && end <= reading.principal.start)],
  [/\bsafaricom\s+offers\b|\bdata\s+processing\b|\babove\s+your\s+set\s+threshold\s+amount\b/giu],

  // Safety advice. A message that brings a code is read as a code, never as a payment.
  [/\b(?:do\s+not|don['’]?t|never)\s+(?:share|disclose|reveal|give|tell|provide|send)\b[^.!\n]{0,90}?\b(?:otp|pin|cvv|cvc|passwords?|passcodes?|details|codes?|information|number)\b[^.!\n]{0,60}/giu],
  [/(?<!\p{L})(?:no\s+compartas?|nunca\s+compartas?|n[ãa]o\s+(?:compartilhe|informe|forne[çc]a)|ne\s+(?:communiquez|partagez|donnez)\s+(?:jamais|pas)|никому\s+не\s+(?:сообщайте|говорите|передавайте)|jangan\s+(?:beritahu|berikan|bagikan|kongsi)\p{L}*|kh[ôo]ng\s+(?:cung\s+c[ấa]p|chia\s+s[ẻe])|لا\s+(?:تشارك|تفصح|تعطي|ترسل))[^.!\n]{0,110}/giu],

  // "A $5.00 statement credit was posted to your card" gives money back, and is no statement; "… from your Amex Offer" says how it was earned.
  [/\bstatement(?=\s+credits?\b)/giu, (reading) => arrived(reading)],
  [/\boffers?\b/giu, (reading, source) => arrived(reading) && /\bstatement\s+credits?\b|\bcredit\s+from\s+your\b/iu.test(source)],
  // Orders and requests that were carried out.
  // "Your loan application was approved and ¤ has been deposited into your account", "Sam paid your request", "Your claim has been settled: ¤ was
  // paid into your account": what the money that came was asked for with.
  // …and never the last word of an address: "Details: rebate-desk.example/claim".
  [/(?<![\p{L}/.@=-])(?:(?:your|the|my|insurance|warranty|expense|travel|medical|health|dental)\s+(?:\p{L}+\s+)?claims?|claims?(?=\s+(?:(?:was|is|has\s+been)\s+)?(?:approved|accepted|settled|paid|granted|no\b|number|ref)))(?![\p{L}/=-])/giu, (reading) => arrived(reading) && reading.status === 'posted'],
  [/(?<!\p{L})(?:applications?|requests?|solicitud(?:es)?|petici[óo]n|pedido|solicita[çc][ãa]o|demandes?|richiest[ae]|domanda|\p{L}*antrag|anfrage|\p{L}*aanvraag|verzoek|\p{L}*ansökan|\p{L}*søknad\p{L}*|\p{L}*ansøgning|\p{L}*hakemu\p{L}+|wniosek|žádost|žiadosť|\p{L}*igénylés\p{L}*|kérelem|cerere\p{L}*|заявк\p{L}|запрос|запит|başvuru\p{L}*|talebi\p{L}*|pengajuan|permohonan|đơn\s+vay|hồ\s+sơ\s+vay)(?:\s+(?:de|di|do|of|for|na|на|o|pentru)\s+(?:un\s+|a\s+|an\s+)?(?:pr[eéê]st\p{L}+|empréstimo|cr[eéè]dit\p{L}*|loan|finan\p{L}+|кредит|půjčku|úvěr|pôžičku|pożyczkę|kredyt))?(?:(?:\s+(?:was|is|has\s+been|ha\s+sido|fue|foi|a\s+été|è\s+stata|wurde|har|on|została?|byla|bola|a\s+fost|была|anda|kamu))?\s+(?:approved|accepted|settled|granted|aprobad[oa]|aceptad[oa]|aprovad[oa]|aceit[oa]|acceptée|approuvée|approvata|accettata|genehmigt|bewilligt|goedgekeurd|godkän[dt]|godkjent|godkendt|hyväksytty|zatwierdzony|schválen[aá]|jóváhagyva|aprobată|одобрена|схвалено|onaylandı|disetujui|diluluskan))?(?!\p{L})/giu, (reading) => arrived(reading) && reading.status === 'posted'],
  [/(?<!\p{L})(?:standing\s+(?:order|instruction)|pre-?authori[sz]ed\s+(?:debit|payment|withdrawal|contribution)|авто-?плат[её]ж|автоплат[іи]ж|dauerauftrag|e-?mandate|mandate|ordre\s+permanent|orden\s+permanente|ordine\s+permanente|doorlopende\s+(?:opdracht|overboeking))(?!\p{L})/giu],
  [/\brequest(?=\s+(?:of|for)\s+(?:[A-Z]{2,3}|tk|rs|ksh|[₹$£€])\.?\s?\d)/giu],
  [/(?<!\p{L})ل?طلبك(?=\s+(?:من|رقم)(?!\p{L}))/gu, spent],
  [/\breserved(?=\s+for\s+purchase\b)/giu, spent],
  // "You authorized a payment of $23.40 USD to Target" is what PayPal writes under a payment that was made.
  [/\bauthori[sz](?:ed|ation)(?=\s+(?:on|for|from|at|with)\b)|(?<=\b(?:was|been)\s)authori[sz]ed\b|(?<=\*\d{4}\s)authori[sz]ed(?=\s+by\s+\p{Lu})|(?<=(?:^|[:.\n])\s*you(?:['’]ve|\s+have)?\s)authori[sz]ed(?=\s+(?:an?|the|your)\s+(?:\S+\s+)?(?:payment|purchase|transaction|charge)\b)|(?<=(?:^|[:.\n])\s*(?:card\s+)?(?:payment|purchase|transaction)\s)authori[sz]ed(?=\s*[:.–—-]\s*\p{Sc}?\d|\s+\p{Sc}\s?\d)|(?<=^\s*)authori[sz]ed(?=:\s*\p{Sc}?\d)/giu, spent],
  // "Payment card authorization" over an amount, a place and a day is what a bank's own app writes for a purchase; "Authorization Number: 123456" is a number.
  [/^\s*(?:(?:payment|debit|credit)\s+)?(?:card|transaction|payment|purchase)\s+authori[sz]ation(?!\p{L})/giu, (reading, _source, trusted) => spent(reading) && trusted && reading.dated],
  [/\bauthori[sz]ation\s*(?:number|no\.?|code|id|ref(?:erence)?)(?=\s*[:#.]?\s*[\dxX*]{3,})/giu],
  // "EUR1.00 requested by Paypal on your Credit Card was authorised".
  [/\brequested(?=\s+by\s+[^.\n]{2,60}?\bwas\s+authori[sz]ed\b)/giu, spent],
  // Absa heads every purchase "AUTHORISATION/AUTORISATIE - POS PURCHASE" and prints what is left.
  [/\bauthori[sz]ation\s*\/\s*autorisa(?:tie|sie)\b/giu, (reading) => spent(reading) && reading.balance !== null],
  [/\bto\s+reverse\b[^.\n]{0,60}/giu, spent],
  // "You can pay in another £880 before you reach your monthly limit", "The transfer is processed next on 14.10.2026".
  [/(?<!\p{L})you\s+can\s+(?:still\s+)?(?:deposit|withdraw|pay\s+in|add|top\s+up|spend|send|transfer)\s+(?:another|a\s+further|up\s+to|\p{Sc}?\d[\d.,]*\s+more)(?!\p{L})(?:[^.\n]|\.\d)*/giu],
  [/(?<!\p{L})(?:this|the|your)\s+(?:next\s+)?(?:transfer|payment|standing\s+order)\s+will\s+(?:next\s+)?be\s+(?:processed|executed|sent|paid|made)\s+(?:next\s+|again\s+)?on\s+[\d./-]+/giu, spent],
  // "Pre-Auth Final Capture", "pre-authorization completion": the hold became the payment.
  [/\bpre-?\s?auth(?:ori[sz]ation)?(?=\s+(?:final\s+)?(?:capture|completion)\b)/giu, spent],
  // "Se libera la retención de 12,40 EUR": the hold ends because the payment was made.
  [/(?<!\p{L})(?:se\s+(?:libera|ha\s+liberado|liber[óo])\s+el\s+importe\s+(?:retenido|bloqueado|reservado)|(?:the\s+)?(?:amount|funds|money)\s+(?:held|on\s+hold|blocked|reserved)\s+(?:is|are|was|were|has\s+been|have\s+been)\s+released|(?:the\s+)?hold\s+(?:is|was|has\s+been)\s+released|o\s+valor\s+(?:retido|bloqueado|reservado)\s+foi\s+liberado|le\s+montant\s+(?:retenu|bloqu[ée]|r[ée]serv[ée])\s+(?:est|a\s+[ée]t[ée])\s+(?:lib[ée]r[ée]|d[ée]bloqu[ée])|l['’]importo\s+(?:trattenuto|bloccato|riservato)\s+[èe]\s+stato\s+(?:liberato|sbloccato)|die\s+(?:vormerkung|reservierung)\s+wurde\s+(?:aufgehoben|gel[öo]scht))(?!\p{L})/giu, spent],
  // "A charge or hold for $85.82 … was placed on your card" is how Capital One tells of a purchase.
  [/(?<=\bcha?rge\s)or\s+hold(?=\s+(?:for|of)\b)/giu, spent],
  // "The money of an unsuccessful transaction, AED 64.00, was credited to your account": the money of a payment that failed is back.
  [/(?<!\p{L})(?:unsuccessful|failed|declined)(?=\s+(?:\p{L}+\s+)?(?:transaction|purchase|payment|withdrawal|transfer)(?!\p{L}))/giu, returned],

  // "الخدمة: مخالفات مرورية", "الخدمة رسوم طلب": what the bill was for, on a line of its own.
  [/^[ \t]*(?:ال)?خدم[ةه](?=\s*:|\s+\p{L})[^\n\d]*$/gmu, spent],
  // The bank takes back what it gave for a purchase that was returned.
  [/كاش\s?باك\s+عكس|عكس\s+(?:ال)?كاش\s?باك/gu, spent],

  // Malay: "telah ditolak daripada akaun anda" is taken off the account; "transaksi ditolak" was refused.
  [/(?<!\p{L})ditolak(?=\s+(?:(?:secara\s+)?automatik\s+)?dari(?:pada)?\s+(?:akaun|baki|kad|e-?dompet|dompet|had|e-?wallet)(?!\p{L}))/giu, spent],

  // Money that came back says how it had gone.
  [/(?<!\p{L})(?:rvsl(?:\s+failed)?|revers(?:al|ed|e)|cancell?(?:ed|ation)|estorn(?:ad[oa]|o)|extorn(?:ad[oa]|o)|devuelt[oa]|devolvid[oa]|cancelad[oa]|annul[ée]\p{L}*|storniert)(?!\p{L})|عكس|إلغاء|الغاء|승인취소|취소|取消|撤销/giu, returned],
  // A reward that has been paid out.
  [/(?<!\p{L})(?:cash\s?back|bonus|rewards?|promo|congrat(?:s|ulations?)|кешб[эе]к\p{L}*|бонус\p{L}*)(?!\p{L})|캐시백|ক্যাশব্যাক|कैशबैक/giu, returned],
  [/(?<!\p{L})(?:cash\s?back|кешб[эе]к\p{L}*)(?!\p{L})/giu, (reading) => arrived(reading) && accounted(reading)],
  [/^\s*congratulations?\b/giu, accounted],
  // "Kindly note this amount will be added to the card's balance and is not a payment of what is due."
  [/يرجى\s+ملاحظة\s+أن\s+هذا\s+المبلغ[^\n]*/gu, returned],

  // What a purchase earns, how it is split and what the bill will say.
  [/(?:\byou['’]?(?:ll|ve)?\s+(?:will\s+|have\s+|also\s+)?|\band\s+)?\bearn(?:ed)?\s+(?:up\s+to\s+)?(?:[^\s\d]{0,4}\s?\d[\d.,]*\s?%?\s*)?(?:(?:in|of)\s+)?(?:\p{L}+\s+){0,2}?(?:cash\s?back|points?|miles|rewards?)(?!\p{L})/giu],
  [/(?<!\p{L})(?:diferid[oa]\s+a|en|em|a)\s+\d{1,2}\s+(?:cuotas?|parcelas?|mensualidades|meses)(?!\p{L})/giu, spent],
  // Portuguese has one word for an instalment and for work that is done for somebody.
  [/(?<!\p{L})presta[çc][ãa]o\s+de\s+(?:servi[çc]os?|contas?)(?!\p{L})/giu],
  // "存入RMB640.00元，入账后还清2211账单欠款": what the money that came in paid off. "이벤트로 받은 용돈": won, and here.
  [/(?:入[账帳賬]后|入[账帳賬]後)?[还還]清\d{0,6}[账帳賬][单單]欠款/gu],
  [/이벤트/gu, (reading, source) => arrived(reading) && /입금|받은|받았|지급(?:됐|되었|완료)/u.test(source)],
  [/[實实][際际](?:[請请]款|入[帳账賬]|消[費费])?(?:金[額额]|[資资][訊讯])以[帳账賬][單单][為为][準准]/gu, spent],
  // "帳單繳費", "繳付賬單", "Prämie bezahlt": the bill and the premium that were paid.
  [/(?:账单|帳單|賬單)(?=(?:缴费|繳費|支付|繳付|付款|扣款))|(?<=缴|繳|繳付|支付)(?:账单|帳單|賬單)|(?<!\p{L})(?:(?:versicherungs|kranken(?:kassen|versicherungs)?)?pr[äa]mie(?=\s+(?:bezahlt|gezahlt|abgebucht|[üu]berwiesen|eingezogen)(?!\p{L}))|pr[äa]mien(?=zahlung|rechnung))/giu, (reading) => spent(reading) && reading.status === 'posted'],
  // "点击查看账单详情": a list to look at, under a payment that was made.
  [/(?:点击|點擊)?(?:查看|查閱|查阅)(?:账单|帳單|賬單)(?:详情|明细|詳情|明細)?|(?:账单|帳單|賬單)(?:详情|明细|詳情|明細)/gu],
  [/\bso\s+we\s+haven['’]t\s+refunded\s+it\b/giu, spent],
  [/\brepayment\s+of\b[^\n]{0,40}?\bdue\s+(?:on|by)\b/giu, (reading) => reading.family === 'loan'],
  [/рассрочк\p{L}*/giu, spent],
  // Peru's Yape prints three digits both people compare; an electricity top-up prints the meter's own code.
  [/\bc[óo]d(?:igo)?\.?\s+de\s+seguridad(?:\s+es)?\s*:?\s*\d{3}(?!\d)/giu],
  [/\b(?:code|token|c[óo]digo|kode)\s*:?\s*\d(?:[\s-]?\d){15,23}(?!\d)/giu, (_reading, source) => /\bkwh\b|\bunit[sé]\b|\bunidades\b/iu.test(source)],
];

/** Refusing words inside a shop's or a person's name: "Safaricom Offers", "Discount Tire", "KCB DATA PROCESSING CENTRE". */
const IN_A_NAME = /(?<!\p{L})(?:offers?|discounts?|win|promo\p{L}*|vouchers?|coupons?|processing|pending|statement|reminder|requests?|hold|reserved|redeem|claim|bonus|rewards?|gifts?|cash\s?back|cancel\p{L}*|returns?|refunds?|scheduled|mandate|otp|pin)(?!\p{L})/giu;
/** An offer in a sentence of its own, under a payment that names its card, account or balance. */
const OFFER = /\b(?:avail|get|enjoy|earn|win|use|download|save|pay|buy|transfer|refer|shop|spend|register|sign\s+up)\b[\s\S]*\b(?:cash\s?back|discounts?|offers?|gifts?|prizes?|vouchers?|coins?|points|bonus|win|convenience|free)\b/iu;
/** "[-E-Voucher-] $2.50 …", "[-EVCPlus-]": how a wallet signs its texts. A word for how the payment stands is no name. */
const SIGNED_IN_BRACKETS = /^\s*\[[-\s]*(?![^\]]*(?:remind|pend|fail|declin|offer|promo|otp|code|test|request|schedul|upcoming|cancel|refund|revers|reject|due|alert))[\p{L}\p{N}][\p{L}\p{N} .&-]{1,24}\]/giu;
/** When a loan is to be paid back. */
const PAID_BACK = /(?<!\p{L})(?:due|repay\p{L}*|instal?lments?|vence\p{L}*|vencimiento|venciment\p{L}*|échéance|rembours\p{L}*|fällig|rückzahlung|scaden\p{L}*|jatuh\s+tempo|cicilan|angsuran|срок|погашен\p{L}*|платеж\p{L}*|платёж\p{L}*|vade|taksit|rata|raty|spłat\p{L}*)(?!\p{L})|سداد|القسط|استحقاق|आगामी|किस्त|কিস্তি|到期|还款|還款|返済|상환/iu;
/** "If this wasn't you", in a sentence that only says whom to call. */
const NOT_YOU = /^[\s¿¡*(]*(?:(?:si|se|if)\s+)?(?:t[úu]\s+)?(?:(?:no|n[ãa]o)\s+(?:(?:l[oa]s?|te)\s+)?(?:reconoc(?:es|e|iste)|reconhece(?:u)?|fuiste\s+t[úu]|foi\s+voc[êe]|hiciste|realizaste|autorizaste|realizou)|not\s+(?:you|done\s+by\s+you))(?!\p{L})/iu;
const ASKS_A_REPLY = /\b(?:respond[ae]|reply|contesta|envi[ea])\s+(?:con\s+|with\s+|a\s+|to\s+)?(?:["'“]?(?:s[íi]|sim|no|n[ãa]o|yes|y|n|1|2)\b)|\?[^?]*\?/iu;

const LINK = /(?:https?:\/\/|\bwww\.)[^\s"'<>)\]]+|(?<![@\w.-])(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,24}\/[^\s"'<>)\]]*/gu;
/** "click", "tap here", "visit", "download the app:" just before a link. */
const LINK_PROMPT = /(?:(?:please\s+|pls\s+)?(?:click|tap|visit|press)(?:\s+(?:here|below|(?:on\s+)?(?:this|the)\s+link))?|\bposmotret\b[^.\n]{0,20}|\bvisita)\s*[:.-]?\s*["'“]?\s*$/iu;
/** Words that push the reader to act on a link: the shape of every fake alert in the test sets. */
const PUSHES = /\b(?:verif(?:y|ique|icar|iez)|confirm(?:e|ar|ez)?|validate|unlock|suspend(?:ed)?|restrict(?:ed)?|unauthori[sz]ed|block(?:ed)?|claim|urgent(?:ly)?|immediately|inmediatamente|within\s+\d+|cancel(?:e|a|ar)?(?:lo|la)?|dispute|report|refund|update|if\s+not|not\s+you|not\s+done|wasn['’]?t\s+you)\b/iu;
/** Hosts anyone can write under, and words that are no bank's name. */
const SHARED_HOSTS = new Set(['tinyurl', 'cutt', 'shorturl', 'tiny', 'lnkd', 'page', 'google', 'apps', 'blogspot', 'weebly', 'wixsite', 'verify', 'confirm', 'secure', 'security',
  'account', 'bank', 'banking', 'card', 'cards', 'payment', 'payments', 'login', 'help', 'support', 'refund', 'claim', 'update', 'alert', 'alerts', 'service', 'online', 'mobile', 'money', 'visit', 'click', 'transaction']);
const letters = (text: string): string => text.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Country endings anybody may register a name straight under for a few coins; banks there use .com, .co.in, .bank.in, .com.co. */
const OPEN_ENDINGS = new Set(['in', 'co', 'me', 'ly', 'la', 'cc', 'ws', 'to', 'vc', 'ag', 'ai', 'sh', 'so', 'tv', 'pw', 'ml', 'ga', 'cf', 'gq', 'tk', 'gg', 'gd', 'ms', 'bz', 'nu']);

/**
 * The name a host is registered under: "kotak" of kotak.com and m.kotak.co.in.
 * Nothing for a host dressed up as another ("santander.es-verificar.com") or
 * under an ending of another country: those are cheap to register.
 */
const hostName = (link: string, country: string | null): string | null => {
  const host = /^(?:https?:\/\/)?([^/:?#]+)/iu.exec(link)?.[1]?.toLowerCase().replace(/\.$/, '');
  if (!host) return null;
  const parts = host.split('.'); const home = country === 'GB' ? 'uk' : country?.toLowerCase() ?? '';
  const last = parts.at(-1)!;
  if (last !== 'com' && last !== 'bank' && last !== home) return null;
  const second = last === home && /^(?:com|co|net|org|or|ne|gov|gob|bank)$/.test(parts.at(-2) ?? '');
  const name = second ? parts.at(-3) : parts.at(-2);
  return name && (second || !OPEN_ENDINGS.has(last)) && /^[a-z0-9-]{3,}$/.test(name) && !SHARED_HOSTS.has(name) ? name : null;
};
/** Banks whose own address has a hyphen. "hsbc-help.com" costs a few coins, so no other hyphen is believed on its looks. */
const HYPHENED_BANKS = new Set(['credit-agricole', 'caisse-epargne', 'deutsche-bank', 'co-operativebank']);
/** The short links that banks in India print behind their own name. */
const BANK_SHORT_LINK = /^(?:https?:\/\/)?(?:[\w-]+\.)*(?:(?:hdfcbk|axbk)\.io|paytm\.me|p-y\.tm|phon\.pe|discvr\.co|t\.tb\.ru|sber\.ru|py\.pl|amex\.co|citi\.us|capital\.one|cash\.app|dana\.id|gjk\.id|toss\.im|maya\.ph|porto\.vc)(?=[/?#:]|$)/iu;
/** Three capitals that name no bank: an address made of them proves nothing. */
const NO_BANK = /^(?:atm|sms|otp|pin|usd|eur|gbp|inr|aud|cad|nzd|zar|php|you|not|now|pay|app|web|www|the|did|was)$/;
/** "Punjab & Sind Bank" behind punjabandsindbank.co.in: a bank's name of two to five words, written as one. */
const spelledOut = (told: string, name: string): boolean => {
  if (!name.includes('bank')) return false;
  const words = told.replace(/&/g, ' and ').split(/[^A-Za-z0-9]+/).filter(Boolean);
  return words.some((first, at) => {
    if (!/^[A-Z]/.test(first)) return false;
    let joined = first.toLowerCase();
    return words.slice(at + 1, at + 5).some((word) => { joined += word.toLowerCase(); return joined === name || `${joined}bank` === name; });
  });
};
/** Whether the bank that writes, or that the message names with a capital, owns the host. */
const ownHost = (link: string, source: string, sender: string, country: string | null, exactly = false): boolean => {
  if (BANK_SHORT_LINK.test(link)) return true;
  const name = hostName(link, country);
  if (!name) return false;
  // "FNB … Click www.fnb.co.za", "… https://www.kvb.co.in -KVB": three letters must be the whole name.
  if (name.length === 3) {
    return !NO_BANK.test(name) && (sender.toLowerCase().split(/[^a-z0-9]+/).includes(name) || new RegExp(`(?<![A-Za-z0-9])${name.toUpperCase()}(?![A-Za-z0-9])`).test(source.replace(LINK, ' ')));
  }
  if (name.includes('-')) return HYPHENED_BANKS.has(name);
  const from = letters(sender);
  if (from.length >= 4 && (from.includes(name) || (exactly ? name === `${from}bank` : name.includes(from) && name.length - from.length <= 6 && !SHARED_HOSTS.has(name.replace(from, ''))))) return true;
  const told = source.replace(LINK, ' ').normalize('NFKD');
  if (spelledOut(told, name)) return true;
  // "SBI Credit Card …" writes from sbicard.com, "KKBK" for kotak.com only when it names itself.
  return (told.match(/(?<![A-Za-z0-9])[A-Z][A-Za-z0-9]{2,}(?![A-Za-z0-9])/g) ?? []).some((word) => (word.length > 3 && word.toLowerCase() === name) || [`${word.toLowerCase()}card`, `${word.toLowerCase()}bank`].includes(name));
};
/**
 * "HSBC: Payment of £489.99 to AMAZON from card *1234. Not you? https://hsbc-help.com/stop": anybody can borrow a bank's
 * name as the sender. A text that says "not you?" and leads to an address that is not its bank's own is a question, in
 * every language.
 */
const NOT_YOU_IN_ENGLISH = /(?<!\p{L})(?:not\s+(?:you|u|yours|me)(?!\p{L})|(?:wasn['’]?t|isn['’]?t|was\s+not|is\s+not)\s+(?:you|me|done\s+by\s+you)(?!\p{L})|not\s+(?:done|made|authori[sz]ed|initiated|recogni[sz]ed)|(?:did\s+not|didn['’]?t|do\s+not|don['’]?t)\s+(?:you\s+)?(?:make|do|authori[sz]e|initiate|recogni[sz]e)|unrecogni[sz]ed|unauthori[sz]ed)/iu;
/** "Stornieren: dkbstorno.de", "Cancel at …": the same, told as an order. */
const CALL_IT_OFF = /(?<!\p{L})(?:cancel|stop|block|stornieren|sperren|annuler|bloquer|annulla|blocca|cancelar|cancele|bloquear|bloquea|bloqueie|anuluj|zablokuj|заблок\p{L}*|zrušit|iptal|отмен\p{L}*|скасув\p{L}*)(?:\s+(?:at|here|hier|ici|aquí|aqui|qui|it|this|via|on|auf|sur|en|na))*\s*[:>]?\s*(?=(?:https?:\/\/|www\.)?[a-z0-9-]+\.[a-z]{2,})/iu;
/**
 * "Anúlala en https://…", "Block your card here: …", "Zakwestionuj: …": an order to undo or to report the payment, in every language messages
 * come in. A bank's own address behind it is a service; any other is where the lure wanted its reader.
 */
const TO_STOP_IT = String.raw`(?:(?<!\p{L})(?:` + [
  String.raw`cancel|stop|block|dispute|report|reject|decline|reverse|freeze|lock|undo|contest|raise\s+a\s+dispute`,
  String.raw`an[uú]l[ae](?:l[oa]s?)?|canc[eé]l[ae](?:l[oa]s?)?|bloqu?[eé][ae](?:l[oa]s?)?|bloqu[eé]e(?:l[oa]s?)?|rech[aá](?:z[ae]|ce)(?:l[oa]s?)?|rep[oó]rt[ae](?:l[oa]s?)?|descono(?:ce|zca)(?:l[oa]s?)?|descon[oó](?:ce|zca)l[oa]s?|imp[uú]gn[ae](?:l[oa]s?)?|disp[uú]t[ae](?:l[oa]s?)?|recl[aá]m[ae](?:l[oa]s?)?|den[uú]nci[ae](?:l[oa]s?)?|det[eé]n(?:g[ae])?(?:l[oa]s?)?|revi[eé]rt[ae](?:l[oa]s?)?`,
  String.raw`(?:anul|cancel|bloque|rechaz|report|reclam|disput|denunci|impugn)ar(?:l[oa]s?)?|desconocer(?:l[oa]s?)?|detener(?:l[oa]s?)?|revertir(?:l[oa]s?)?`,
  String.raw`(?:cancel|anul|contest|recus|denunci|report|estorn)[ea](?:-[oa]s?)?|bloquei[ea](?:-[oa]s?)?|(?:contest|recus|estorn|suspend)[ae]r|suspenda(?:-[oa]s?)?`,
  String.raw`(?:annul|bloqu|contest|refus|signal|stopp|arr[êe]t|rejet)(?:er|ez)(?:-l[ae]s?)?|suspendez|faites\s+opposition`,
  String.raw`(?:annull|blocc|contest|rifiut|segnal|storn|ferm|revoc)(?:h?i|a|are|arla|arlo)(?:l[ao])?|disconosc(?:i|a|ere)(?:l[ao])?|sospend(?:i|a|ere)(?:l[ao])?`,
  String.raw`stornier(?:en|e|t|ung)|sperren?|blockieren?|widersprechen|widersprich|widerspruch|meld(?:en|e|et)|reklamier(?:en|e)|ablehnen|beanstanden|stoppen|abbrechen|widerrufen|r[üu]ckg[äa]ngig`,
  String.raw`annuleer|annuleren|blokke(?:er|ren)|betwist(?:en)?|weiger(?:en)?|meld(?:en)?|storne(?:er|ren)|stopzetten`,
  String.raw`avbryta?|annullera?|makulera|sp(?:[äæ]rra?|err)|blockera|blokk?er|stopp?a?|bestrid|reklamera?|anm[äa]l|anmeld|rapportera?|neka|avvisa?|afvis|avsl[åa]|[åa]ngra|angre|fortryd|kanseller|afbryd|g[øo]r\s+indsigelse`,
  String.raw`peruuta|keskeyt[äa]|est[äa]|sulje|kiist[äa]|ilmoita|hylk[äa][äa]|pys[äa]yt[äa]|reklamoi|mit[äa]t[öo]i|h[æa]ttu\s+vi[ðd]|afturkall(?:a|a[ðd]u)|l[æa]s(?:a|tu)|st[öo][ðd]va(?:[ðd]u)?|tilkynn(?:a|tu)|hafna(?:[ðd]u)?`,
  String.raw`anuluj|anulowa[ćc]|zablokuj|zablokowa[ćc]|zastrze[żz]|odrzu[ćc]|zg[łl]o[śs]|zakwestionuj|(?:za)?reklamuj|wstrzymaj|zatrzymaj|cofnij`,
  String.raw`zru[šs](?:te|it|i[ťt])?|(?:za)?blokuj(?:te)?|(?:za)?blokova[tť]|stornuj(?:te)?|stornova[tť]|odm[íi]tn[ěe]te|odmietnite|nahl[aá]s(?:te|it|i[ťt])|reklamuj(?:te)?|zastav(?:te|it|i[ťt])|rozporujte`,
  String.raw`mondja\s+le|t[öo]r[öo]lje|tiltsa\s+le|letilt[áa]s|jelentse|sztorn[óo]zza|utas[íi]tsa\s+el|vonja\s+vissza|[áa]ll[íi]tsa\s+le|lemond[áa]s|visszavon[áa]s|reklam[áa]lja`,
  String.raw`anula[țtţ]i|anuleaz[ăa]|bloca[țtţ]i|blocheaz[ăa]|contesta[țtţ]i|refuza[țtţ]i|refuz[ăa]|raporta[țtţ]i|raporteaz[ăa]|opri[țtţ]i|opre[șsş]te|respinge[țtţ]i|sesiza[țtţ]i`,
  String.raw`prekli[čc]i(?:te)?|blokiraj(?:te)?|zavrni(?:te)?|prijavi(?:te)?|storniraj(?:te)?|ustavi(?:te)?|ugovarjajte|reklamiraj(?:te)?|otka[žz]i(?:te)?|poni[šs]ti(?:te)?|odbij(?:te)?|zaustavi(?:te)?|ospori(?:te)?`,
  String.raw`отка[жз]и(?:те)?|откажете|поништи(?:те)?|поништете|блокира(?:й|ј)(?:те)?|одби[јй](?:те)?|пријави(?:те)?|пријавете|сторнира(?:й|ј)(?:те)?|заустави(?:те)?|запрете|оспори(?:те)?|оспорете|анулира(?:й|ј)(?:те)?|отхвърл(?:и|ете)|сигнализирайте|докладвайте|спр(?:и|ете)`,
  String.raw`отмен(?:а|и|ите|ить|ете)|(?:за)?блокир(?:уй|уйте|овать)|отклон(?:и|ите|ить)|оспор(?:ь|ьте|ить)|останов(?:и|ите|ить)|сообщ(?:и|ите|ить)|аннулир(?:уй|уйте|овать)|опротест(?:уйте|овать)`,
  String.raw`скасу(?:й|йте|вати)|(?:за)?блоку(?:й|йте|вати)|в[іи]дхил(?:и|[іи]ть|ити)|оскарж(?:те|ити)|зупин(?:и|[іи]ть|ити)|пов[іи]дом(?:те|ити)|анулю(?:й|йте|вати)|адмян(?:іце|іць)|заблаку(?:йце|й)|адхіліце|спыніце|паведаміце`,
  String.raw`anulo(?:ni|jeni)?|blloko(?:ni)?|refuzo(?:ni)?|raporto(?:ni)?|kund[ëe]rshto(?:ni)?|ndalo(?:ni)?|ακυρ[ώω]σ(?:τε|η)|ακ[ύυ]ρωση|μπλοκ[άα]ρ(?:ετε|ισμα)|φραγ[ήη]|απορρ[ίι]ψτε|αμφισβητ[ήη]στε|αναφ[έε]ρετε|σταματ[ήη]στε|δηλ[ώω]στε`,
  String.raw`t[üu]hista(?:ge|da)?|blokeeri(?:ge|da)?|keeldu(?:ge|da)?|vaidlusta(?:ge|da)?|teata(?:ge|da)?|peata(?:ge|da)?|atcel(?:iet|t)|blo[ķk][ēe](?:jiet|t)|noraid(?:iet|[īi]t)|apstr[īi]d(?:iet|[ēe]t)|zi[ņn]o(?:jiet|t)|aptur(?:iet|[ēe]t)|anul[ēe](?:jiet|t)|at[šs]auk(?:ite|ti)|(?:u[žz])?blokuo(?:kite|ti)|atmes(?:kite|ti)|u[žz]gin[čc](?:ykite|yti)|prane[šs](?:kite|ti)|sustabdy(?:kite|ti)|anuliuo(?:kite|ti)`,
  String.raw`[iİ]ptal(?:\s+(?:et(?:mek)?|edin(?:iz)?|i[çc]in))?|engelle(?:yin|mek)?|bloke\s+et?(?:din|in|mek)?|[iİ]tiraz(?:\s+(?:et(?:mek)?|edin(?:iz)?|i[çc]in))?|reddet(?:mek)?|reddedin|bildir(?:in|mek)?|durdur(?:un|mak)?|l[əe][ğg]v\s+e(?:t|din)|blokla(?:y[ıi]n|ng|sh|ň|mak)?|[iİ]mtina\s+edin|r[əe]dd\s+edin|etiraz\s+edin|dayand[ıi]r[ıi]n`,
  String.raw`bekor\s+qil(?:ing|ish)|rad\s+eting|shikoyat|xabar\s+bering|to['’ʻ]?xtat(?:ing|ish)|болдырма(?:ңыз|у)|тоқтат(?:ыңыз|у)|бұғатта(?:ңыз|у)|бас\s+тарт(?:ыңыз|у)|хабарла(?:ңыз|у)|жокко\s+чыгар(?:ыңыз|уу)|токтот(?:уңуз|уу)|бөгөттө(?:ңүз|ө)|кабарла(?:ңыз|оо)`,
  String.raw`бекор\s+(?:кунед|кардан)|қатъ\s+кунед|маҳкам\s+кунед|рад\s+кунед|хабар\s+диҳед|[ýy]atyr(?:y[ňn]|mak)|ret\s+edi[ňn]|habar\s+beri[ňn]|цуцла(?:арай|х)|блокло(?:орой|х)|хаалга(?:арай|х)|татгалз(?:аарай|ах)|мэдэгд(?:ээрэй|эх)|зогсоо(?:рой|х)?`,
  String.raw`გააუქმ(?:ეთ|ე)|დაბლოკ(?:ეთ|ე)|უარყავით|გაასაჩივრეთ|შეაჩერეთ|შეგვატყობინეთ|չեղարկ(?:եք|ել)|արգելափակ(?:եք|ել)|մերժ(?:եք|ել)|բողոքարկ(?:եք|ել)|կասեցր(?:եք|ու)|հայտնեք`,
  String.raw`(?:لا?ل?)?[إا]لغا[ءئ]\p{L}{0,3}|لإلغا[ءئ]\p{L}{0,3}|[أا]?لغِ?(?:ها|ه)?|[أا]وقف(?:ها|ه)?|ل?[إا]?يقاف\p{L}{0,3}|احظر(?:ها|ه)?|ل?حظر\p{L}{0,3}|اعترض|ل?لاعتراض|ارفض(?:ها|ه)?|ل?رفض(?:ها|ه)|[أا]بلغ|ل?ل[إا]بلاغ|بل[ّ]?غ|جم[ّ]?د(?:ها|ه)?|ل?تجميد\p{L}{0,3}`,
  String.raw`لغو(?:\s+کنید)?|مسدود\s+کنید|رد\s+کنید|اعتراض|گزارش\s+(?:دهید|کنید)|متوقف\s+کنید|منسوخ\s+کریں|بلاک\s+کریں|رپورٹ\s+کریں|مسترد\s+کریں|روکیں|لغوه\s+کړ[ئی]|بند\s+کړ[ئی]|هەڵوەش[ێی]نەوە|ڕابگرە`,
  String.raw`(?:ל|ה)?בטלו?|לביטול|חסמו|חסום|לחסימה|לחסום|דו?וחו?|לדיווח|לדווח|ערערו?|לערעור|לערער|דחו|דחה|לדחות|לדחייה|עצרו|עצור|לעצור|לעצירה|להכחשה`,
  String.raw`batalkan|batal|blokir|tolak|laporkan|lapor|sanggah|hentikan|sekat|pertikai|h[ủu][yỷ]|hu[ỷy]|ch[ặa]n|kh[óo]a|kho[áa]|t[ừu]\s+ch[ốo]i|khi[ếe]u\s+n[ạa]i|b[áa]o\s+c[áa]o|tra\s+so[áa]t`,
  String.raw`i-?cancel|kanselahin|i-?block|i-?report|i-?dispute|tanggihan|ihinto|itigil|bawiin|ghairi|futa|zuia|kataa|ripoti|simamisha|batilisha|sitisha|jooji|burburi|xannib|diid|hagarika|funga|anga|menyesha|foano|ajanony|sakano|lavina|soke|toshe|dakatar|fagil[eé]|kagbuo|khansela|misa|vimba|bika|rhoxisa|bhloka|kanselleer|blokkeer|betwis|rapporteer`,
  String.raw`anile|bloke|refize|rap[òo]te|kanpe|konteste|kansel[áa]|blokia|cancel·?l(?:a|eu)(?:-la)?|anul·?l(?:a|eu)(?:-la)?|bloquej(?:a|eu)|rebutj(?:a|eu)|denunci(?:a|eu)|ezeztatu|baliogabetu|blokeatu|ukatu|salatu|ikkan[ċc]ella|ibblokka|irrapporta|cealaigh|cuir\s+ar\s+ceal|canslo|canslwch|rhwystro|gwrthod|kansela|bloku|rejeita`,
].join('|') + String.raw`)(?!\p{L})|` + [
  String.raw`取消|撤销|撤銷|冻结|凍結|拒绝|拒絕|举报|舉報|申诉|申訴|拦截|攔截|挂失|掛失|止付|异议|異議|停止|キャンセル|ブロック|拒否|報告|中止|취소|차단|정지|신고|거절|이의|중지`,
  String.raw`ยกเลิก|ระงับ|บล็อก|ปฏิเสธ|แจ้ง|อายัด|คัดค้าน|ຍົກເລີກ|ລະງັບ|ບລັອກ|ປະຕິເສດ|ແຈ້ງ|បោះបង់|បិទ|រាយការណ៍|បដិសេធ|លុបចោល|ပယ်ဖျက်|ပိတ်|တိုင်ကြား|ငြင်းပယ်|ရပ်`,
  String.raw`रद्द|ब्लॉक|ब्लक|रिपोर्ट|अस्वीकार|रोकें|रोक्नुहोस्|थांबवा|शिकायत|तक्रार|বাতিল|ব্লক|রিপোর্ট|প্রত্যাখ্যান|বন্ধ\s+কর|অভিযোগ|રદ|બ્લોક|રિપોર્ટ|રોકો|ਰੱਦ|ਬਲਾਕ|ਰਿਪੋਰਟ|ਰੋਕੋ`,
  String.raw`ரத்து|தடுக்க|முடக்க|புகார்|రద్దు|బ్లాక్|రిపోర్ట్|ఆపండి|ರದ್ದು|ಬ್ಲಾಕ್|ವರದಿ|റദ്ദാക്ക|ബ്ലോക്ക്|റിപ്പോർട്ട്|തടയ|අවලංගු|අවහිර|වාර්තා|ሰርዝ|ይሰርዙ|ለመሰረዝ|አግድ|ያግዱ|ለማገድ|ሪፖርት`,
].join('|') + ')';
const STOPS_IT = new RegExp(TO_STOP_IT, 'iu');
const STOP_IT_THERE = new RegExp(TO_STOP_IT + String.raw`(?=(?:[^.!?？。\n]|\.(?=\S)){0,70}?(?:https?:\/\/|(?<!\p{L})www\.|(?<![@\w.-])(?:[a-z0-9][a-z0-9-]{1,62}\.){1,3}[a-z]{2,24}\/\S)|(?:\s+\p{L}{1,9}){0,3}\s*[:>–-]?\s*(?:[a-z0-9-]{3,62}\.){1,3}[a-z]{2,24}(?![\w@-]))`, 'iu');
/** "Haven't made this payment? Go to …", "¿Cargo erróneo? Entre en …", "Fehler? …": any question that an address answers. */
const ASKS_THEN_LINKS = /[?？؟](?=[^?？؟\n]{0,60}?(?:https?:\/\/|www\.|(?<![@\w.-])[a-z0-9][a-z0-9-]{1,62}\.[a-z]{2,12}(?![\w@-])))/iu;
/** An address without "https" and without a page: only read behind the question, for a shop may be called booking.com. */
const BARE_HOST = /(?<![@\w.-])(?:[a-z0-9][a-z0-9-]{1,62}\.)+[a-z]{2,12}(?![\w@.-]*[\w@])/gu;
/**
 * "Отримайте на картку до 14.10: https://…", "Claim it now: …", "Güncelleyin: …": an order that an address follows, in every language
 * messages come in. Behind a bank's own address it is a service; behind any other the money in front of it is the bait.
 */
const FETCH_IT = new RegExp(
  String.raw`(?:(?<!\p{L})(?:` + [
    String.raw`claim|collect|accept|confirm|verify|activate|withdraw|redeem|release|update|unlock|reschedule|log\s?in|sign\s?in|click|tap|pay\s+(?:now|here|it)`,
    String.raw`recl[aá]m[ae]\p{L}{0,2}|recib[ae]|reciban|cobr[ae]\p{L}{0,2}|confirm[ae]\p{L}{0,2}|verifi(?:ca|que)\p{L}{0,2}|activ[ae]\p{L}{0,2}|acept[ae]\p{L}{0,2}|retir[ae]\p{L}{0,2}|actuali[cz][ae]\p{L}{0,2}|ingres[ae]|entr[ae]\s+(?:en|a)|pulse|pulsa|haga\s+clic|haz\s+clic`,
    String.raw`resgat[ea]|receba|ative|ativa|aceite|aceita|atuali[sz][ea]|levante|acess[ea]|clique|valid[ea]`,
    String.raw`r[ée]clamez|recevez|r[ée]cup[ée]rez|confirmez|v[ée]rifiez|activez|acceptez|encaissez|retirez|actualisez|mettez|connectez-vous|cliquez|validez`,
    String.raw`ritira|ritiri|ricevi|riscuoti|conferm[ai]|verific[ah]i?|attiv[ai]|accetta|accetti|aggiorn[ai]|clicc[ah]i?|acced[ia]`,
    String.raw`abholen|best[äa]tigen|best[äa]tige|annehmen|einl[öo]sen|verifizieren|aktivieren|aktualisieren|anfordern|einloggen|anmelden|klicken`,
    String.raw`ophalen|bevestig(?:en)?|accepteer|verifieer|activeer|ontvang|inloggen|klik|vernieuw`,
    String.raw`h[äa]mta|hent|bekr[äa]fta|bekreft|bekr[æa]ft|godk[äa]nn|godkjenn|godkend|aktivera|aktiver|motta|modtag|indl[øo]s|l[öo]s\s+in|l[øo]s\s+inn|klicka|klikk|logga\s+in|logg\s+inn|log\s+ind`,
    String.raw`nouda|vahvista|hyv[äa]ksy|lunasta|aktivoi|vastaanota|klikkaa|kirjaudu|s[æa]ktu|sta[ðd]festu|sam[þt]h?ykktu|virkja[ðd]u|smelltu`,
    String.raw`odbierz|odebra[ćc]|potwierd[źz]|zaakceptuj|aktywuj|zweryfikuj|zaktualizuj|wyp[łl]a[ćc]|kliknij|zaloguj`,
    String.raw`vyzvedn[ěe]te|potvr[ďd]te|ov[ěe][řr]te|aktivujte|p[řr]ijm[ěe]te|uplatn[ěe]te|aktualizujte|z[íi]skejte|klikn[ěe]te|vyzdvihnite|overte|prijmite|uplatnite|z[íi]skajte|kliknite`,
    String.raw`vegye\s+[áa]t|er[őo]s[íi]tse|igazolja|aktiv[áa]lja|fogadja|v[áa]ltsa|friss[íi]tse|kattintson`,
    String.raw`ridica[țtţ]i|confirma[țtţ]i|verifica[țtţ]i|activa[țtţ]i|accepta[țtţ]i|revendica[țtţ]i|actualiza[țtţ]i|[îi]ncasa[țtţ]i|accesa[țtţ]i|da[țtţ]i\s+click`,
    String.raw`prevzemite|potrdite|preverite|aktivirajte|sprejmite|unov[čc]ite|posodobite|preuzmite|potvrdite|provjerite|proverite|prihvatite|iskoristite|a[žz]urirajte|podignite`,
    String.raw`преузмите|потврдите|проверите|активирајте|прихватите|подигните|преземете|потврдете|проверете|прифатете|подигнете|получете|потвърдете|активирайте|приемете|изтеглете|актуализирайте|кликнете`,
    String.raw`получите|получить|подтвердите|проверьте|активируйте|примите|заберите|оформите|обновите|перейдите|нажмите|войдите|отримайте|отримати|п[іи]дтверд[іи]ть|перев[іи]рте|активуйте|прийм[іи]ть|забер[іи]ть|оформ[іи]ть|онов[іи]ть|перейд[іи]ть|натисн[іи]ть|атрымайце|пацвердз[іи]це`,
    String.raw`merrni|konfirmoni|verifikoni|aktivizoni|pranoni|t[ëe]rhiqni|p[ëe]rdit[ëe]soni|klikoni|παραλάβετε|λάβετε|επιβεβαιώστε|επαληθεύστε|ενεργοποιήστε|αποδεχτείτε|εισπράξτε|ενημερώστε|διεκδικήστε|πατήστε|συνδεθείτε`,
    String.raw`v[õo]tke\s+vastu|kinnitage|kontrollige|aktiveerige|lunastage|uuendage|klikkige|sa[ņn]emiet|apstipriniet|p[āa]rbaudiet|aktiviz[ēe]jiet|pie[ņn]emiet|atjauniniet|noklik[šs][ķk]iniet|atsiimkite|gaukite|patvirtinkite|patikrinkite|aktyvuokite|priimkite|atnaujinkite|spustel[ėe]kite`,
    String.raw`al[ıi]n|almak\s+i[çc]in|onaylay[ıi]n|do[ğg]rulay[ıi]n|aktif\s+edin|etkinle[şs]tirin|kabul\s+edin|g[üu]ncelleyin|talep\s+edin|t[ıi]klay[ıi]n|giri[şs]\s+yap[ıi]n|t[əe]sdiql[əe]yin|yoxlay[ıi]n|q[əe]bul\s+edin|daxil\s+olun|klikl[əe]yin`,
    String.raw`oling|tasdiqlang|tekshiring|faollashtiring|bosing|алыңыз|растаңыз|тексеріңіз|қабылдаңыз|басыңыз|ырастаңыз|текшериңиз|тасдиқ\s+кунед|гиред|aly[ňn]|tassykla[ňn]|аваарай|баталгаажуулна|дарна\s+уу`,
    String.raw`მიიღეთ|დაადასტურეთ|შეამოწმეთ|დააჭირეთ|გაიარეთ|ստացեք|հաստատեք|ստուգեք|սեղմեք`,
    String.raw`[اأ]?ستلم\p{L}{0,2}|احصل|اضغط|[أا]ك[ّ]?د|تحقق|فع[ّ]?ل|حد[ّ]?ث|اقبل|[أا]دخل|سج[ّ]?ل|دریافت\s+کنید|ت[أا]یید\s+کنید|فعال\s+کنید|کلیک\s+کنید|مراجعه\s+کنید|وارد\s+شوید|وصول\s+کریں|تصدیق\s+کریں|حاصل\s+کریں|کلک\s+کریں`,
    String.raw`קבלו?|לקבלת|אשרו?|לאישור|אמתו?|לאימות|הפעילו?|עדכנו?|לחצו?|היכנסו?|לעדכון|לכניסה`,
    String.raw`klaim|ambil|konfirmasi|verifikasi|aktifkan|perbarui|tuntut|sahkan|kemas\s*kini|x[áa]c\s+nh[ậa]n|x[áa]c\s+minh|k[íi]ch\s+ho[ạa]t|b[ấa]m|nh[ấa]n|truy\s+c[ậa]p|c[ậa]p\s+nh[ậa]t|[đd][ăa]ng\s+nh[ậa]p`,
    String.raw`i-claim|kunin|tanggapin|kumpirmahin|i-verify|i-click|pindutin|i-update|dai|pokea|thibitisha|bofya|hakiki|sasisha|xaqiiji|guji|emeza|kanda|eis|bevestig`,
  ].join('|') + String.raw`)(?!\p{L})|` + [
    String.raw`领取|領取|点击|點擊|確認|确认|验证|驗證|登录|登入|更新|激活|啟用|查收|受け取り|受取|クリック|タップ|認証|ログイン|手続き|받으세요|받기|수령|확인|클릭|인증|로그인|신청`,
    String.raw`รับเงิน|รับสิทธิ์|ยืนยัน|กดรับ|คลิก|กดลิงก์|กดที่|อัปเดต|อัพเดท|เข้าสู่ระบบ|ຢືນຢັນ|ກົດ|ຮັບເງິນ|បញ្ជាក់|ចុច|ទទួល|နှိပ်|အတည်ပြု|လက်ခံ`,
    String.raw`प्राप्त\s+करें|पुष्टि\s+करें|क्लिक\s+करें|सत्यापित\s+करें|अपडेट\s+करें|पाएं|क्लिक\s+करा|मिळवा|গ্রহণ\s+করুন|নিশ্চিত\s+করুন|ক্লিক\s+করুন|যাচাই\s+করুন|பெறுங்கள்|உறுதிப்படுத்த|கிளிக்|లింక్|క్లిక్|పొందండి|ക്ലിക്ക്|ಕ್ಲಿಕ್|ક્લિક|ਕਲਿੱਕ|ක්ලික්|ලබාගන්න|ይቀበሉ|ያረጋግጡ|ይጫኑ`,
  ].join('|') + String.raw`)(?=(?:[^.!?？。\n]|\.(?=\S)){0,70}?(?:https?:\/\/|(?<!\p{L})www\.|(?<![@\w.-])(?:[a-z0-9][a-z0-9-]{1,62}\.){1,3}[a-z]{2,24}\/\S))`, 'giu');
/** "Download the MoMo App for a faster experience. Click here: https://…": a click alone, behind a word for the bank's app, only advertises it. */
const ONLY_CLICKS = /^(?:click|tap|puls[ae]|ha(?:ga|z)\s+clic|clique|cliquez|clicc\p{L}*|kli[ck]k?\p{L}*|smelltu|kattintson|da[țtţ]i\s+click|кликнете|нажмите|перейд\p{L}*|натисн\p{L}*|πατήστε|noklik\p{L}*|spustel\p{L}*|t[ıi]klay[ıi]n|bosing|басыңыз|დააჭირეთ|սեղմեք|اضغط|کلیک\s+کنید|کلک\s+کریں|לחצו?|b[ấa]m|pindutin|i-click|bofya|guji|kanda|点击|點擊|クリック|タップ|클릭|คลิก|กดที่|ກົດ|ចុច|နှိပ်|क्लिक\s+\p{L}+|ক্লিক\s+করুন|கிளிக்|క్లిక్|ക്ലിക്ക്|ಕ್ಲಿಕ್|ક્લિક|ਕਲਿੱਕ|ක්ලික්)$/iu;
const THE_APP = /(?<!\p{L})(?:apps?|app(?:en|ja|ka|ot|ul)|download|descarg\p{L}+|la\s+soo\s+d[ae]g|baix\p{L}+|t[ée]l[ée]charg\p{L}+|scarica|herunterladen|aplika\p{L}+|aplica\p{L}+|applica\p{L}+|приложени\p{L}+|застосун\p{L}+|додат\p{L}+|uygulama\p{L}*|unduh|تطبيق\p{L}*|التطبيق|تحميل|אפליקצי\p{L}+|ऐप|অ্যাপ|แอป|アプリ|앱|下载|下載)(?!\p{L})/iu;
/** "Do not click the link https://…", "No haga clic en …", "Klicken Sie nicht auf …", "请勿点击": the bank's own warning, and no order. */
const LEAVE_IT = /(?:(?<!\p{L})(?:(?:do|does|should|must)\s*(?:not|n['’]?t)|don['’]?t|never|avoid|cannot|(?<!(?:si|se)\s)(?:no|n[ãa]o)|nunca|jam[áa]s|jamais|ne|non|mai|nie|nigdy|nikdy|soha|n[ãa]o|jangan|[đd][ừu]ng|kh[ôo]ng|huwag|usi|не|ніколи|никогда|μην?)\s+(?:(?:ever|please|to|nunca)\s+)?|(?:لا|عدم)\s+(?:ت)?|(?:אל|לא)\s+(?:ת)?|(?:请勿|請勿|切勿|不要|勿)\s?|(?:อย่า|ห้าม)\s?)$/iu;
const LEAVE_IT_BEHIND = /^\s*(?:sie\s+)?(?:(?:bitte|jamais|ooit)\s+)?(?:nicht|nie|niemals|niet|nooit|ikke|inte|aldrig?|pas|jamais|[äa]l[äa])(?!\p{L})|^[^。.!?\n]{0,24}(?:しないで|しないよう|하지\s?마|금지)/iu;
const fetched = (source: string): number => {
  for (const match of source.matchAll(FETCH_IT)) {
    if (LEAVE_IT.test(source.slice(Math.max(0, match.index - 24), match.index)) || LEAVE_IT_BEHIND.test(source.slice(match.index + match[0].length, match.index + match[0].length + 40))) continue;
    if (!ONLY_CLICKS.test(match[0]) || !THE_APP.test(source.slice(Math.max(0, match.index - 90), match.index))) return match.index;
  }
  return -1;
};
/** "You paid £45 for dinner so I owe you half", "Paid $45 for the pizza mate": a friend writes. A bank never says "I". */
const A_FRIEND = [
  /(?<!\p{L})[Ii](?:['’](?:ll|m|ve|d)|\s+(?:will|owe|paid|bought|sent|got|just|am|can|still))(?!\p{L})/u,
  /(?<!\p{L})(?:te\s+(?:debo|devo|devuelvo|devolver[ée])|(?:je\s+te|j['’]te)\s+(?:dois|rembourse\p{L}*|rends)|(?:schulde|gebe?)\s+(?:dir|euch)|ti\s+(?:devo|rid[òo])|ik\s+betaal\s+je)(?!\p{L})/iu,
  /(?<![\p{L}-])(?:mate|bro|babe|lol|haha+)(?=\s*(?:[.!?,]|$))/u,
];
/** "Not you? Ring 0700 000 000. Urgent!": a bank asks to be called; only a thief shouts that it is urgent. */
const HURRIES = /(?<!\p{L})(?:urgent(?:e|ly)?|dringend|срочно|acil|عاجل|segera|pilne)\s*!/iu;
/** "qnb.com-secure.example": a bank's address spelled into another one, which only a thief does. */
const SPOOFED = /^(?:https?:\/\/)?(?:[^/:?#.\s]+\.)*?(?!www\.)[^/:?#.\s]+\.(?:com|net|org|bank)-[^/:?#.\s]+\./iu;
/** Where a bank's "update the app" leads. */
const APP_STORE = /^(?:https?:\/\/)?(?:(?:apps|itunes)\.apple|play\.google|appgallery\.huawei)\.com(?=[/?#:]|$)/iu;
/** The words of a lure in the name an address is registered under: "hdfcbkkyc.com", "icici-verify.in". */
const LURING_NAME = /kyc|verif|secur|login|signin|refund|claim|support|help|unblock|unlock|update|confirm|dispute|reward|bonus/iu;
const luringName = (link: string): boolean => {
  const labels = /^(?:https?:\/\/)?([^/:?#]+)/iu.exec(link)?.[1]?.toLowerCase().replace(/\.$/, '').split('.') ?? [];
  const second = labels.length > 2 && labels.at(-1)!.length === 2 && /^(?:com|co|net|org|or|ne|gov|gob|bank)$/.test(labels.at(-2)!);
  return LURING_NAME.test(labels.at(second ? -3 : -2) ?? '');
};
/** "Report Dispute https://…" beneath every alert of a bank names a service and gives no order. */
const REPORTS_DISPUTES = /\breport\s+dispute\b/giu;
/** "VM-HDFCBK": in India the network sells no header to anybody but the bank it names. */
const REGISTERED = /^[A-Z]{2}-([A-Z0-9]{3,9})(?:-[A-OQ-Z])?$/;
export const leadsAstray = (source: string, sender: string | undefined, country: string | null, isBank?: (name: string) => boolean): boolean => {
  if (A_FRIEND.some((words) => words.test(source))) return true;
  if ([...source.matchAll(LINK)].some(([link]) => SPOOFED.test(link))) return true;
  const registered = country === 'IN' ? REGISTERED.exec(sender?.trim() ?? '')?.[1] : undefined;
  // Such a header may carry a short link, and no address that borrows the bank's name for an order.
  if (registered && isBank?.(registered)) return [...source.matchAll(LINK), ...source.matchAll(BARE_HOST)].some(([link]) => luringName(link) && !ownHost(link, source, sender ?? '', country, true));
  const plain = source.replace(REPORTS_DISPUTES, (words) => ' '.repeat(words.length));
  const asked = [NOT_YOUR_PAYMENT, NOT_YOU_IN_ENGLISH, CALL_IT_OFF, STOP_IT_THERE, ASKS_THEN_LINKS].map((words) => words.exec(plain)?.index ?? -1).concat(fetched(plain)).filter((at) => at >= 0);
  if (!asked.length) return false;
  if (HURRIES.test(source)) return true;
  const behind = source.slice(Math.min(...asked));
  return [...source.matchAll(LINK), ...behind.matchAll(BARE_HOST)].some(([link]) => !APP_STORE.test(link) && !ownHost(link, source, sender ?? '', country, true) &&
    // "NAME, see kotak.com/fraud": an old message never says who wrote it, and the address is a bank's own.
    !(!sender?.trim() && isBank?.(hostName(link, country) ?? '')));
};
/** Every address the text prints is a bank's own: "www.emiratesislamic.ae", "s.sber.ru/ABCDE". */
export const leadsToBanksOnly = (source: string, country: string | null, isBank: (name: string) => boolean): boolean => {
  const links = [...source.matchAll(LINK), ...source.matchAll(BARE_HOST)].map(([link]) => link);
  return links.length > 0 && links.every((link) => { const name = hostName(link, country); return BANK_SHORT_LINK.test(link) || (name !== null && isBank(name)); });
};
/** "…/receipt/DJB2KX81QR" beside "Your transaction number is DJB2KX81QR". */
const carriesReference = (link: string, source: string): boolean =>
  (link.match(/[A-Z0-9]{8,}/g) ?? []).some((code) => /\d/.test(code) && source.replace(LINK, ' ').includes(code));

/** "Use the link below", "Haga clic en el siguiente enlace": the sentence before a link that stands alone. */
const POINTS_BELOW = /(?<!\p{L})(?:links?|url|enlaces?|liens?|liên\s+kết|ссылк\p{L}*|посиланн\p{L}*|tautan|pautan|bağlantı\p{L}*|odkaz\p{L}*|poveznic\p{L}*|hivatkozás\p{L}*|länk\p{L}*|lenke\p{L}*|linkki\p{L}*)(?!\p{L})|رابط|לינק|קישור|लिंक|লিংক|ลิงก์|リンク|링크|链接|連結|鏈接/iu;
const TRY_AGAIN = /^\s*(?:(?:please|kindly)\s+)?(?:try|retry)\s+(?:the\s+\p{L}+\s+|it\s+)?(?:again|later)(?!\p{L})/iu;
const sentences = (source: string): Span[] => {
  const out: Span[] = []; let start = 0;
  // "… 985.50 ج.م.استخدم …": Arabic has no capitals to open the next sentence with, and its short forms are single letters.
  for (const stop of source.matchAll(/[.!?](?=\s|$|\p{Lu}|[\p{Script=Arabic}\p{M}]{3,})|\s{2,}(?=\p{Lu}\p{Ll}+\s)|[。！？।॥።։]|\n+|[•|]|\*(?=\s|\p{Lu})/gu)) {
    const end = stop.index + stop[0].length;
    if (end > start) out.push({ start, end });
    start = end;
  }
  if (start < source.length) out.push({ start, end: source.length });
  return out;
};

/** The message without those sentences, every other letter at its own place. */
export const withoutPayDay = (source: string, reading: WorldReading | null): string => {
  const amount = reading?.principal;
  if (!reading || !amount) return source;
  return sentences(source).reduce((text, part) => (part.start > amount.end && saysWhenPaid(reading, part) ? text.slice(0, part.start) + ' '.repeat(part.end - part.start) + text.slice(part.end) : text), source);
};

/**
 * The message with its harmless words blanked, for the wording guards only.
 * `counterparty` is where the shop or person is named. For Review (`review`) any link under a
 * payment that names its account or balance is set aside too: a person looks
 * at the row before it counts. Never from a private telephone number.
 * `trusted` says that the bank's or the wallet's own app wrote ("app"), or a text under its name ("name"): under what an app
 * tells, a link is a service or an advert; under a text it is one where the payment has its day or hour, for a name can be borrowed.
 */
export const settledWording = (
  source: string, sender: string | undefined, reading: WorldReading | null,
  { country = null, counterparty = [], review = false, trusted = null }: { country?: string | null; counterparty?: readonly Span[]; review?: boolean; trusted?: 'app' | 'name' | null } = {},
): string => {
  if (!reading || (reading.status !== 'posted' && reading.status !== 'likely') || !reading.principal || (reading.direction === 'unknown' && !review)) return source;
  const blanks: Span[] = [];
  for (const name of counterparty) for (const word of source.slice(name.start, name.end).matchAll(IN_A_NAME)) {
    blanks.push({ start: name.start + word.index, end: name.start + word.index + word[0].length });
  }
  const money: Span[] = [reading.principal, reading.balance, reading.tail].filter((span): span is NonNullable<typeof span> => span !== null);
  const holdsMoney = (span: Span): boolean => money.some((item) => item.start < span.end && item.end > span.start);
  for (const [pattern, when] of SHAPES) {
    if (when && !when(reading, source, trusted !== null)) continue;
    for (const match of source.matchAll(pattern)) blanks.push({ start: match.index, end: match.index + match[0].length });
  }
  // "Achat annulé … Votre carte a été recréditée de 17.900 FCFA": why the money came back, not what became of it.
  if (arrived(reading)) blanks.push(...reading.reasons ?? []);
  // "Storno: INTERSPORT hat € 79,99 auf Ihre Karte zurückgebucht", in whatever language: the word for the refund itself.
  if (returned(reading)) blanks.push(...reading.marks.filter(({ meaning }) => meaning === 'r'));
  // "Des frais mensuels de 6,95 $ ont été imputés à votre compte": where the bank wrote the charge down. It paid nothing in.
  if (spent(reading)) for (const { meaning, start, end } of reading.marks) if (meaning === 'w' && reading.marks.some((mark) => mark.meaning === 'd' && mark.start < start && mark.end >= end)) blanks.push({ start, end });
  // "Hai pagato 4,50 € e ricevuto 0,45 € di Cashback": what the bank gives back for the payment, the figure and its word.
  if (spent(reading)) for (const { figure, role } of reading.figures) {
    const word = role === 'k' && figure !== reading.principal ? reading.marks.find(({ meaning, start, end }) => meaning === 'k' && (start >= figure.end ? start - figure.end <= 4 : end <= figure.start && figure.start - end <= 16)) : undefined;
    if (word) blanks.push({ start: Math.min(figure.start, word.start), end: Math.max(figure.end, word.end) });
  }
  for (const match of source.matchAll(SIGNED_IN_BRACKETS)) blanks.push({ start: match.index, end: match.index + match[0].length });
  const back = returned(reading);
  const own = accounted(reading);
  // "Gagnez jusqu'à 100 % de remboursement en payant au moins 1000F avec l'appli …": an offer in whatever language, in a
  // sentence of its own beneath a payment that names its account or its balance, and nothing in it of how a payment stands.
  const offered = (part: Span): boolean => part.start > reading.principal!.end && reading.marks.some(({ meaning, start, end, loose }) => meaning === 'P' && !loose && start >= part.start && end <= part.end) &&
    !reading.marks.some(({ meaning, start, end }) => 'XHODQF'.includes(meaning) && start >= part.start && end <= part.end);
  const parts = sentences(source);
  const refusedLinks: Span[] = [];
  for (const link of source.matchAll(LINK)) {
    const span = { start: link.index, end: link.index + link[0].length };
    const part = parts.find((item) => item.start <= span.start && item.end > span.start) ?? span;
    const before = source.slice(part.start, span.start);
    const theirs = ownHost(link[0], source, sender ?? '', country);
    // The bank's own app may say where to stop a card; under a name anybody can borrow, that is the lure.
    const calm = !PUSHES.test(before) && (trusted === 'app' || !STOPS_IT.test(before));
    // "Get our new app- http://…", "Use the app, play and win: http://…": an advert that has nothing to do with the payment above it.
    const advert = calm && (THE_APP.test(before.slice(-60)) || THE_APP.test(source.slice(span.end, Math.min(part.end, span.end + 40))) || reading.marks.some(({ meaning, start, end }) => (meaning === 'P' || meaning === 'k') && start >= part.start && end <= part.end));
    const known = trusted === 'app' || (trusted === 'name' && (advert || (spent(reading) && reading.dated)));
    const quoted = advert && !isPrivateNumber(sender) && reading.marks.some(({ meaning, end }) => meaning === 'R' && /^[\s:#.]*[\p{L}-]{0,6}\d{6,}/u.test(source.slice(end, end + 24)));
    const harmless = (review && !/^\s*\+?[\d\s().-]{7,}$/.test(sender ?? '')) || theirs ||
      (calm && (carriesReference(link[0], source) || (reading.balance !== null && (spent(reading) || reading.tail !== null)) || known || (own && advert))) || quoted;
    if (!harmless || !(own || theirs || known || quoted)) { refusedLinks.push(span); continue; }
    // "Use the link below to … ." and then nothing but the link.
    const at = parts.indexOf(part as Span); const above = at > 0 ? parts[at - 1] : null;
    if (above && !/\p{L}/u.test(before) && !holdsMoney(above) && POINTS_BELOW.test(source.slice(above.start, above.end)) && !PUSHES.test(source.slice(above.start, above.end))) blanks.push(above);
    const prompt = LINK_PROMPT.exec(before);
    // A sentence that only leads to the link goes with it; one that also holds the payment loses just the prompt.
    blanks.push(holdsMoney({ start: part.start, end: span.start }) ? { start: prompt ? part.start + prompt.index : span.start, end: span.end } : { start: part.start, end: span.end });
  }
  // "Your loan of ₱10,000.00 has been credited … First payment of ₱1,083.33 is due on Nov 12": the money is here; when it goes back is another matter.
  const lent = arrived(reading) && reading.marks.some(({ meaning }) => meaning === 'l');
  // "A $65.00 debit … was returned unpaid. An NSF fee of $10.00 has been charged": the sentence of the payment that failed.
  const charged = reading.family === 'fee' && spent(reading);
  for (const [order, part] of parts.entries()) {
    if (charged && !holdsMoney(part) && reading.marks.some(({ meaning, start, end }) => meaning === 'X' && start >= part.start && end <= part.end)) blanks.push(part);
    if (holdsMoney(part) || refusedLinks.some((link) => link.start < part.end && link.end > part.start)) continue;
    const text = source.slice(part.start, part.end);
    // "The payment … was refunded. Please try again later.": it had failed before, and the money is back.
    if ((back && TRY_AGAIN.test(text)) || (lent && PAID_BACK.test(text)) || (part.start > reading.principal.end && saysWhenPaid(reading, part)) || (own && (OFFER.test(text) || offered(part))) || ((own || trusted === 'app') && part.start > reading.principal.end && tellsWhomToCall(text) && !(parts[order + 1] && ASKS_A_REPLY.test(source.slice(parts[order + 1].start, parts[order + 1].end)))) || SPLIT_OFFER.test(text) || (NOT_YOU.test(text) && !ASKS_A_REPLY.test(text) &&
      // "Not you? Reply NO.": one footer in two sentences, which the policy knows as a whole.
      !(parts[order + 1] && ASKS_A_REPLY.test(source.slice(parts[order + 1].start, parts[order + 1].end))))) blanks.push(part);
  }
  if (!blanks.length) return source;
  let text = source;
  for (const { start, end } of blanks) if (end > start) text = text.slice(0, start) + ' '.repeat(end - start) + text.slice(end);
  return text;
};
