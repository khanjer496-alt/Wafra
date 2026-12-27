/**
 * What a bank says became of the payment it has just described: "… at BLUE HARBOR, DUBAI. Cancelled by merchant.",
 * "… لدى CARREFOUR مسترجعة", "Status: Refunded", "Returned Purchase of SAR 50.00". Banks put the word in front of the
 * receipt, behind the shop or its city, in brackets, in a sentence or on a line of its own, or in a status field.
 *
 * One place for all of them, so that a new word or a new position is added once. A hit never proves anything: it only
 * keeps the amount off the ledger until the person has looked at it.
 */
import { isStandingNote, NEXT_SENTENCE, NOTE_BORDERS, tellsWhomToCall } from '@/lib/alert-notes';
import { CURRENCY_MINOR_UNITS } from '@/lib/currency-metadata';

export type StatedOutcome = 'refused' | 'returned' | 'waiting';

const OUTCOMES: readonly StatedOutcome[] = ['refused', 'returned', 'waiting'];

/* ── English ──────────────────────────────────────────────────────────── */

const DONE = String.raw`(?:complet|approv|process|authori[sz]|charg|debit|accept|permitt|allow|honou?r|post|deduct|confirm|verifi|clear|execut)e?d`;
/** "Charge over set limit: $24.86": a limit above which the reader wants to be told, not one that stops a payment. */
const OWN_LIMIT = String.raw`(?:set|alerts?|notification|chosen|custom)\s`;
const EN_WORDS: Record<StatedOutcome, string> = {
  refused: String.raw`declined?|rejected|refused|refusal|denied|fail(?:ed|s|ure)|unsucc?ess?ful(?:ly)?|cancell?(?:ed|ation)|cancled|void(?:ed)?|annulled|aborted|timed[\s-]*out|time-?out|expired|blocked|stopped|` +
    String.raw`suspended|stalled|bounced|dropped|dishonou?red|unpaid|withheld|turned\s+down|knocked\s+back|withdrawn\s+by\s+(?:the\s+)?(?:merchant|shop|store|seller|retailer|bank)|` +
    String.raw`not\s+(?:been\s+)?(?:${DONE}|successful|paid)|(?:(?:did|has|have)\s+not|(?:did|has|have)n['’]?t)\s+(?:go|gone)\s+through|(?:could\s*n['’]?t|could\s*not|cannot|can['’]?t)\s+be\s+\p{L}+ed|` +
    String.raw`(?:you\s+)?(?:will\s+not|won['’]?t)\s+be\s+${DONE}|unable\s+to\s+(?:process|complete)|no\s+(?:amount|money|funds)\s+(?:(?:was|were|is|has|have|been)\s+)*(?:debited|charged|deducted|taken|moved|left)|` +
    String.raw`insufficient\s+(?:funds?|balance|limit)|(?:(?:you\s+)?(?:do|did)(?:n['’]?t|\s+not)\s+have\s+(?:enough|sufficient)|(?:there\s+(?:is|was)\s+)?not\s+enough)\s+(?:money|funds?|balance|credit|cash)(?:\s+(?:in|on|available)\b.*)?|(?:(?:daily|weekly|monthly|credit|card|spending|purchase)\s+)*limit\s+(?:(?:was|is|has\s+been)\s+)?(?:exceeded|reached)|(?:exceed(?:s|ed)|over)\s+(?:the\s+|your\s+)?(?:(?!${OWN_LIMIT})\p{L}+\s+)?limit|` +
    String.raw`(?:technical\s+|system\s+)?error|card\s+(?:is\s+|has\s+been\s+)?(?:expired|blocked|stopped|suspended|inactive|frozen)|(?:card|account|you)\s+(?:was|were|is|are|has|have)\s+not\s+(?:been\s+)?(?:charged|debited|billed)|` +
    String.raw`(?:merchant|shop|store|seller|retailer|bank|we)(?:['’]ve|\s+have|\s+has)?\s+(?:cancell?ed|declined|rejected|refused|voided|stopped|blocked)\s+(?:the|this|your|it)|(?:incorrect|wrong|invalid)\s+(?:pin|cvv|otp|card|password)`,
  returned: String.raw`reversed|refunded|returned|reversal|refund|charge[\s-]?back|(?:credited|charged|paid|sent|given)\s+back|re-?credited|money\s+back\s+(?:on|to|in)\s+your|(?:funds?|money)\s+returned|` +
    String.raw`(?:merchant|shop|store|seller|retailer|bank|we)(?:['’]ve|\s+have|\s+has)?\s+(?:reversed|refunded|returned|re-?credited)\s+(?:the|this|your|it)`,
  waiting: String.raw`pending|(?:on\s+|temporary\s+|(?:temp\s+)?auth(?:ori[sz]ation)?\s+)?hold|held|pre-?auth(?:ori[sz](?:ed|ation))?|reserv(?:ed(?!\s+for\s+purchase)|ation)|await(?:ing|s)|waiting\s+for|requires?\b|needs?\b|subject\s+to|` +
    String.raw`unconfirmed|enter\s+(?:the|your)\s+(?:otp|code|pin|password|one-time\s+\p{L}+)\s+to\s+(?:complete|confirm|approve|authori[sz]e|finish)|(?:approve|confirm|authori[sz]e)\s+(?:(?:it|this|(?:this|the|your)\s+(?:transaction|payment|purchase))\s+)?in\s+(?:the|your)\s+(?:\p{L}+\s+)?app|` +
    String.raw`in\s+(?:progress|process)|under\s+(?:process(?:ing)?|review|investigation|verification)|processing|being\s+\p{L}+ed|scheduled|requested(?!\s+by\s[^.!?\n]{1,80}?\s(?:was|were|has\s+been)\s+(?:authori[sz]ed|approved)\b)|initiated|incomplete|attempt(?:ed)?|upcoming|disputed|` +
    String.raw`due\s+(?:today|tomorrow|soon|on)|duplicated?|delayed|postponed|not\s+yet\s+\p{L}+|(?:will|to)\s+be\s+${DONE}|(?:if|once|when|upon|after|until|unless)\s+(?:it\s+is\s+)?(?:${DONE}|approval|confirmation)`,
};
/**
 * What may follow the word and still be the same statement: who did it, why, when, where the money went. A purchase that is
 * "pending settlement" has been made: the shop and the bank settle it among themselves two or three days later.
 */
const EN_TAIL = String.raw`(?:successfully|\d.*|(?:by|at|due|because|since|as|on|for|from|until|with|using|after|and|so|transaction|txn|trx|payment|purchase|card)\b.*)`;
const EN_TAILS: Record<StatedOutcome, string> = {
  refused: String.raw`${EN_TAIL}|(?:owing|limit|today|your)\b.*`,
  returned: String.raw`${EN_TAIL}|(?:to|into|in|within|today|unpaid|raised|issued|opened|funds|amount|money)\b.*`,
  waiting: String.raw`${EN_TAIL}|(?:your|this|the|(?:(?:further|merchant|bank|customer|user)\s+)?(?:approval|authori[sz]ation|confirmation|processing|verification|review|otp|pin|signature|action|clearance|posting))\b.*|` +
    String.raw`(?:merchant|bank|shop|store|seller|hotel)\s+to\s+\p{L}+.*|to\s+(?:complete|confirm|approve|authori[sz]e|finish)\b.*|` +
    String.raw`(?:today|tomorrow|tonight|soon|later|shortly|within|in)\b.*`,
};
/** "Subject to a 3% fee", "requires no action" say nothing about the payment itself. */
const NO_OBJECT = String.raw`(?:requires?|needs?|subject\s+to)\b(?!\s+(?:(?:your|an?|the|further|bank|merchant|customer|additional)\s+)*(?:approval|confirm|authori|otp|one-time|review|verif|signature|action|pin\b))`;
const EN_SUBJECT = String.raw`(?:(?:this|the|your|that|which|and|but)\s+)?(?:(?:(?:card|pos|online)\s+)?(?:transaction|trans|txn|trx|tran|purchase|payment|order|charge|debit|amount|it)\s+)?` +
  String.raw`(?:(?:is|was|were|has|have|had|got|been|still|now|currently|remains?|later|since|then|subsequently|already|just|also|and|but|successfully)\s+)*`;
const KIND = String.raw`(?:(?:pos|online|card|e-?commerce|cash|atm|mada|visa|mastercard|debit|credit|international|local|contactless|internet|purchase|payment)\s+)*(?:purchase|payment|transaction|txn|trx|withdrawal|transfer)\.?`;
const AMOUNT_LEAD = String.raw`\s*(?:(?:of|for|amount|value|worth)\s*)*[:=–-]?\s*(?:\p{Lu}{3}\s*)?`;
const HEAD = String.raw`(?:[^:\n]{2,40}:\s*)?(?:dear\s+(?:valued\s+)?customer[,!:]?\s*)?(?:your\s+)?`;
const END = String.raw`[\s!)\].*-]*$`;

const EN = OUTCOMES.map((outcome) => {
  const word = `${EN_SUBJECT}(?!${NO_OBJECT})(?:${EN_WORDS[outcome]})(?![\\p{L}\\p{N}])`, said = `${word}(?:\\s+(?:${EN_TAILS[outcome]}))?`;
  return {
    outcome,
    /** The whole piece says it. */
    whole: new RegExp(`^${said}${END}`, 'iu'),
    /** "Returned Purchase of SAR 50.00", "Purchase refunded of SAR 50.00", "Declined: AED 50.00 was …", "Declined your debit card … was used for". */
    front: new RegExp(`^${HEAD}(?:(?:${said}\\s+${KIND}|${KIND}\\s+${said})${AMOUNT_LEAD}$|${said}\\s*[:–-]\\s|${word}\\s+(?:thank\\s+you|your\\s+(?:\\p{L}+\\s+){0,3}card)\\b)`, 'iu'),
    /** A line above the amount: "PoS Purchase Declined", "CANCELLED Online Purchase". */
    heading: new RegExp(`^${HEAD}(?:${KIND}[\\s:–-]+${said}|${word}[\\s:–-]+${KIND})${END}`, 'iu'),
  };
});

/* ── Arabic, in folded spelling: ا for أ إ آ, ه for ة, ي for ى, ء for ؤ ئ ("sms-parser.ts" writes و and ي for those) ─ */

const AR_WORDS: Record<StatedOutcome, string> = {
  refused: String.raw`مرفوضه?|رفضت|(?:تم|تمت)\s+رفض(?:ها|ه)?|فشلت|فشل|فاشله?|ملغاه|ملغيه?|الغيت|(?:تم|تمت)\s+الغا(?:ء|[ءوي]?ها?)?|غير\s+(?:معتمده?|مصرح(?:\s+(?:بها|به))?|مكتمله?|ناجحه?|مقبوله?|منفذه?)|` +
    String.raw`لم\s+(?:تكتمل|تستكمل|تنجح|تتم|يتم|تنفذ|تقبل|تعتمد|يخصم|تخصم)|(?:قمنا|قام\s+(?:ال)?(?:تاجر|متجر|بنك))\s+ب(?:ايقاف|الغاء|رفض)|(?:ال)?رقم\s+(?:ال)?سري\s+(?:خاط\S*|غير\s+صحيح)|(?:ال)?رصيد(?:ك|كم)?\s+(?:غير\s+كاف\S*|لا\s+يكفي)|عدم\s+كفايه\s+الرصيد|(?:تم\s+)?تجاوز\s+(?:ال)?حد|` +
    String.raw`(?:ال)?بطاقه\s+(?:موقوفه|محظوره|منتهيه|غير\s+مفعله)|منتهيه?|متوقفه?|موقوفه?|محظوره?`,
  returned: String.raw`مسترجعه?|مسترده?|مرتجعه?|معكوسه?|(?:تم|تمت)\s+(?:استرجاع|استرداد|ارجاع|عكس|رد|اعاده)(?:ها|ه)?|استرجعت|استردت|ارجعت|عكست|اعيدت?\s+(?:ال)?(?:مبلغ|قيمه)`,
  waiting: String.raw`(?:يرجي|الرجاء)\s+(?:الموافقه|تاكيد|اعتماد)|معلقه?|(?:قيد|تحت)\s+(?:ال)?(?:مراجعه|معالجه|تنفيذ|انتظار|اجراء|تحقق|تدقيق)|جاري?\s+(?:ال)?(?:مراجعه|معالجه|تنفيذ|تحقق)(?:ها|ه)?|غير\s+نها[ءي]يه?|(?:في\s+|ب)انتظار|محجوزه?|حجز(?:\s+م[ءو]قت)?|مجدوله?|م[ءو]جله?|متاخره?|(?:سيتم|سوف\s+يتم)\s+(?:ال)?(?:خصم|تنفيذ|استكمال|اكمال|اتمام|معالجه|تسويه|سداد|دفع|سحب|اعتماد|مراجعه|تاكيد)(?:ها|ه)?|(?:ت|ي)تطلب|مطلوبه?|محاوله|متنازع\s+عليها`,
};
const AR_TAIL = String.raw`(?:هذه|هذا|(?:ال)?(?:عمليه|معامله|طلب|شراء|دفع|صلاحيه|خصم|مبلغ|بطاقه|تاجر)|من|بواسطه|بناء\S*|بسبب|لعدم|بتاريخ|في|الي|علي|حتي|لان|عبر|لاحقا|اليوم|غدا)(?=\s|$).*`;
const AR_TAILS: Record<StatedOutcome, string> = { refused: AR_TAIL, returned: AR_TAIL, waiting: String.raw`\S.*` };
const AR_SUBJECT = String.raw`(?:(?:هذه\s+)?(?:ال)?(?:عمليه|معامله|مبلغ)\s+)?(?:(?:هي|وهي|الان|حاليا|مازالت|كانت|انها)\s+)*`;
const AR_KIND = String.raw`(?:(?:ال)?عمليه\s+)?(?:ال)?(?:شراء|دفع|سحب|عمليه)(?:[\s-]*(?:pos|نقاط\s+(?:ال)?بيع|انترنت|عبر\s+\S+))?`;
const AR = OUTCOMES.map((outcome) => {
  const word = `(?:${AR_WORDS[outcome]})(?![ء-ي])`, said = `${word}(?:\\s+(?:${AR_TAILS[outcome]}))?`;
  return {
    outcome,
    whole: new RegExp(`^${AR_SUBJECT}${said}${END}`, 'iu'),
    front: new RegExp(`^(?:[^:\\n]{2,40}:\\s*)?(?:(?:${word}[\\s:–-]+(?:${AR_KIND})?|${AR_KIND}\\s+${said})\\s*(?:ب?مبلغ|ب?قيمه|ب)?\\s*[:=]?\\s*(?:\\p{Lu}{3}\\s*)?$|${said}\\s*[:–-]\\s)`, 'iu'),
    heading: new RegExp(`^(?:[^:\\n]{2,40}:\\s*)?(?:${AR_KIND}[\\s:–-]+${said}|${word}[\\s:–-]+${AR_KIND})${END}`, 'iu'),
  };
});

const FORMS = [...EN, ...AR];
const saidBy = (piece: string, form: 'whole' | 'front' | 'heading'): StatedOutcome | null =>
  FORMS.find((entry) => entry[form].test(piece))?.outcome ?? null;

/** Cheap first look: nearly every alert ends here. */
const ANY_OUTCOME = new RegExp(`(?<![\\p{L}\\p{N}])(?:${OUTCOMES.map((outcome) => `${EN_WORDS[outcome]}|${AR_WORDS[outcome]}`).join('|')})(?![\\p{L}\\p{N}])`, 'iu');

const STATUS_FIELD = new RegExp(String.raw`(?:^|[\n.;|,(،؛]\s*)(?:(?:(?:transaction|txn|trx|payment|purchase)\s+)?status\s*(?:is\s+|[:=-]\s*)|(?:ال)?حاله(?:\s+(?:ال)?(?:عمليه|طلب|دفع|معامله))?\s*[:=-]\s*|` +
  // The label in the languages that have their own word for it, before a word and never before a figure: "Stav: 1 234,56 Kč" is a balance.
  String.raw`(?:estado|situa[çc][ãa]o|statut|stato|stav|stare[a]?|(?:[iİ][şs]lem\s+)?durumu?|статус|состояние|стан|κατ[άα]σταση|tr[ạa]ng\s+th[áa]i|สถานะ(?:รายการ)?|(?:交易|支付)?(?:状态|狀態)|(?:取引)?(?:状態|ステータス)|상태|סטטוס|tila|[áa]llapot|st[áa]tusz|olek|b[ūu]sena|statusas|statuss)` +
  String.raw`(?:\s+(?:de\s+la\s+|de\s+|da\s+|do\s+|du\s+|della\s+|del\s+)?\p{L}+)?\s*[:=：]\s*(?=\p{L}))([^\n.;|,()،؛]{2,60})`, 'iu');
/**
 * What a status field says of a payment that went through, in the languages banks print it in. Every other word asks:
 * nobody can list all the ways of saying no.
 */
const FINE = new RegExp(String.raw`^\s*(?:(?:is|was|has\s+been)\s+)*(?:(?:the\s+)?(?:transaction|txn|payment|purchase|[iİ][şs]lem)[\s_]+)?(?:` + [
  String.raw`succ?ess?\p{L}*|approved?|completed?|posted|paid|ok|done|settled|cleared|accepted|executed|processed|active|live|good|normal|closed|confirmed|captured|valid|verified|authenticated|authori[sz]ed|finali[sz]ed|final|passed|booked`,
  String.raw`(?:debited|credited|received|charged|sent|delivered|transferred)(?!\s+back)|purchase|sale|online|instant|contactless|chip(?:\s+(?:and|&|\+)\s+pin)?|0{1,3}(?=\s*$)|[syac](?=\s*$)|100\s?%(?:\s+complete)?|not\s+disputed|no\s+action\s+(?:is\s+)?(?:needed|required)`,
  // Arabic, Persian, Hebrew
  String.raw`(?:ال)?(?:ناجحه?|مقبوله?|مكتمله?|منفذه?|معتمده?|موافق\S*|نشطه?|فعاله?|م[ءو]كده?|مدفوعه?|مسدده?|نهاءيه?|مفوتره?|منتهيه?(?!\s+الصلاحيه)|مغلقه?|صحيحه?|نجاح)|نجحت|تمت?|موفق|בוצעה?|אושרה?|הושלמה?`,
  // German, Dutch, Scandinavian, Finnish
  String.raw`gebucht|verbucht|ausgef[üu]hrt|durchgef[üu]hrt|erfolgreich|erfolgt|abgeschlossen|bezahlt|beglichen|genehmigt|erledigt|autorisiert|best[äa]tigt|belastet|uitgevoerd|voltooid|geslaagd|betaald|verwerkt|goedgekeurd|afgerond|akkoord|genomf[öo]rd|klar|bokf[öo]rd|betald|godk[äa]nd|gjennomf[øo]rt|bokf[øo]rt|betalt|godkjent|fullf[øo]rt|gennemf[øo]rt|bogf[øo]rt|godkendt|suoritettu|maksettu|hyv[äa]ksytty|valmis|sam[þt]ykkt|loki[ðd]`,
  // French, Spanish, Portuguese, Italian, Catalan, Romanian
  String.raw`valid[ée]e?|effectu[ée]e?|accept[ée]e?|termin[ée]e?|r[ée]ussie?|d[ée]bit[ée]e?|comptabilis[ée]e?|autoris[ée]e?|ex[ée]cut[ée]e?|pay[ée]e?|succ[èe]s|confirm[ée]e?|approuv[ée]e?|r[ée]gl[ée]e?`,
  String.raw`completad[ao]|exitos[ao]|[ée]xito|aprobad[ao]|realizad[ao]|pagad[ao]|procesad[ao]|autorizad[ao]|confirmad[ao]|aceptad[ao]|ejecutad[ao]|liquidad[ao]|contabilizad[ao]|finalizad[ao]|cobrad[ao]|conclu[íi]d[ao]|aprovad[ao]|efetuad[ao]|pag[ao]|sucesso|efetivad[ao]|processad[ao]|aceite|executad[ao]`,
  String.raw`completat[ao]|eseguit[ao]|autorizzat[ao]|approvat[ao]|riuscit[ao]|contabilizzat[ao]|accettat[ao]|confermat[ao]|pagat[ao]|conclus[ao]|addebitat[ao]|finalizat[ăa]?|procesat[ăa]?|aprobat[ăa]?|reu[șsş]it[ăa]?|acceptat[ăa]?|efectuat[ăa]?|confirmat[ăa]?|pl[ăa]tit[ăa]?`,
  // Polish, Czech, Slovak, Hungarian, Baltic and South Slavic languages, Greek, Turkish
  String.raw`zrealizowan[aoy]|zaksi[ęe]gowan[aoy]|wykonan[aoy]|zatwierdzon[aoy]|zako[ńn]czon[aoy]|rozliczon[aoy]|op[łl]acon[aoy]|zaakceptowan[aoy]|autoryzowan[aoy]|za[úu][čc]tov[áa]n[aoéáyý]|proveden[aoéáyý]|dokon[čc]en[aoéáyý]|[úu]sp[ěe][šs]n[aoéáyý]|schv[áa]len[aoéáyý]|zaplacen[aoéáyý]|zrealizovan[aoéáyý]|vykonan[aoéáyý]|potvrzen[aoéáyý]|potvrden[aoéáyý]|sikeres|teljes[üu]lt|k[öo]nyvelt|j[óo]v[áa]hagyott|fizetve`,
  String.raw`uspje[šs]n[aoi]|uspe[šs]n[aoi]|odobren[aoi]|izvr[šs]en[aoi]|izveden[aoi]|proveden[aoi]|proknji[žz]en[aoi]|realizovan[aoi]|realiziran[aoi]|potvr[đd]en[aoi]|potrjen[aoi]|pla[ćc]en[aoi]|pla[čc]an[aoi]|[įi]vykdyta|atlikta|patvirtinta|s[ėe]kminga|izpild[īi]ts|apstiprin[āa]ts|veiksm[īi]gs|teostatud|kinnitatud|[õo]nnestus|(?:e\s+)?suksesshme|(?:e\s+)?(?:aprovuar|miratuar)`,
  String.raw`επιτυχ[ήη]ς|επιτυχ[ίι]α|ολοκληρ[ώω]θηκε|ολοκληρωμ[έε]νη|εγκρ[ίι]θηκε|εγκεκριμ[έε]νη|ba[şs]ar[ıi]l[ıi]|onayland[ıi]|onayl[ıi]|tamamland[ıi]|ger[çc]ekle[şs]ti|[öo]dendi|kabul\s+edildi|u[ğg]urlu|t[əe]sdiql[əe]ndi`,
  // Russian, Ukrainian, Bulgarian and their neighbours, the Caucasus and Central Asia
  String.raw`успешн[аоы]?|успішн[аоий]*|успяшн[аоы]|паспяхов[аоы]|выполнен[аоы]?|исполнен[аоы]?|проведен[аоы]?|одобрен[аоы]?|завершен[аоы]?|завершён|оплачен[аоы]?|подтвержден[аоы]?|принят[аоы]?|виконан[аоий]*|проведен[аоий]*|схвален[аоий]*|підтверджен[аоий]*|оплачен[аоий]*|изпълнен[аои]?|потвърден[аои]?|платен[аои]?|извршен[аои]?|потврден[аои]?|сәтті|орындалды|амжилттай|წარმატებული|შესრულებული|დადასტურებული|հաստատված|կատարված|հաջողված`,
  // Asia and Africa
  String.raw`berhasil|sukses|selesai|lunas|disetujui|diterima|terbayar|berjaya|diluluskan|lulus|matagumpay|aprubado|imefanikiwa|imekamilika|imekubaliwa|muvaffaqiyatli|bajarildi|th[àa]nh\s+c[ôo]ng|ho[àa]n\s+(?:th[àa]nh|t[ấa]t)|[đd][ãa]\s+(?:thanh\s+to[áa]n|duy[ệe]t|ho[àa]n\s+th[àa]nh)|(?:ทำรายการ|รายการ)?(?:สำเร็จ|อนุมัติ(?:แล้ว)?)(?=\s*$)|ສຳເລັດ|ជោគជ័យ|အောင်မြင်`,
  String.raw`सफल|स्वीकृत|সফল|(?:お?支払い?|決済|処理)?(?:完了|成功|承認)(?:しました|済み?)?|(?:交易|支付|付款|扣款|刷卡|處理|处理)?(?:已)?(?:成功|完成|授權|授权|核准|入帳|入账)|(?:결제|거래|승인|이체|처리)?(?:승인|완료|정상|성공)(?:되었습니다|됨)?`,
].join('|') + String.raw`)(?!\p{L})`, 'iu');
/** "Payment status: Success", "Estado: Aprobada": a sentence that is a status field, and says the payment went through. */
export const saysItWentThrough = (sentence: string): boolean => {
  const field = STATUS_FIELD.exec(fold(sentence.trim()));
  return !!field && field.index === 0 && FINE.test(field[1]) && saidBy(field[1].trim(), 'whole') === null;
};
/** "Not authorised by you", "لم تتم من قبلك": a warning to the reader, not a verdict on the payment. */
const ASKS_THE_READER = /\bnot\s+(?:\p{L}+\s+)+by\s+(?:you|yourself)\b|^(?:this\s+)?(?:was\s+)?not\s+(?:you|yours)\b|من\s+قبلك|بواسطتك|(?<![ء-ي])منك(?![ء-ي])/iu;
const INSTRUCTION = /^\s*(?:please|pls|kindly|call|contact|sms|text|reply|report|dial|ring|tap|click|visit|block|ignore|send|اتصل|ارسل|يرجي|الرجاء|للابلاغ|للاستفسار)(?!\p{L})/iu;
const CONDITION = /(?:\b(?:if|unless|when|once|whether|before|until|avoid|be|being|to|or|no|not|never|can|may|might|could|cannot|for|any|previously|earlier|previous)|(?<![ء-ي])(?:اذا|ان|لو|حال|حاله|عند|عن|لم|لن|لا|قد|او|كل|اي))\s*$/iu;
const ASIDE = /(?<![ء-ي])(?:اذا|لو|في\s+حال|للابلاغ|ابلغ|للاستفسار|للاعتراض|اتصل|(?:يرجي|الرجاء)(?!\s+(?:الموافقه|تاكيد|اعتماد)))(?![ء-ي])/u;
/** The word is about this and not about the payment: "ZARA but the card was blocked", "وطلب الاسترداد قيد المعالجة". */
const OF_SOMETHING_ELSE = /(?:\b(?:card|account|request|deposit|refund|credit|cashback|salary|delivery|offer|rewards?|points|subscription|app|password|pin|otp)|(?<![ء-ي])\S*(?:سابق|ايداع|استرداد|طلب|راتب|بطاق|حساب)\S*)$/iu;
/** Which way the money had gone. "Salary credit of AED 10,000.00 was reversed" took back what the person had received. */
const HAD_COME_IN_OR_GONE_OUT = /\b(salary|sal\s+pay|payroll|credit(?!\s+card)|credited|cash\s?back|deposit(?:ed)?|interest|incentive|received|refund(?:ed)?)\b|(?<![ء-ي])(?:ال)?(راتب|ايداع|استرداد)|\b(?:purchase|payment|spent|used|paid|pos|transaction|trx|txn|withdraw\p{L}*|debit\p{L}*)\b|شراء|دفع|خصم|سحب/giu;
/** Money of its own: the words are about another amount. */
const MONEY = new RegExp(`(?<!\\p{L})(?:${Object.keys(CURRENCY_MINOR_UNITS).join('|')}|Dhs?\\.?|SR)\\s?\\d|\\d[\\d,]*\\.\\d{2}(?!\\d)|\\d\\s*(?:درهم|دراهم|ريال)|[$€£]\\s?\\d`, 'u');
/** "AED 250.00 was debited from your card": the money has left, and a word about approval or a promise to return it does not bring it back. */
const HAS_LEFT = /\b(?:was|were|is|has\s+been|have\s+been)\s+(?:successfully\s+)?(?:debited|deducted)\b(?!\s+back)|(?<![ء-ي])تم\s+خصم(?![ء-ي])/iu;
const WILL_COME_BACK = /\b(?:will|shall)\s+(?:then\s+)?be\s+(?:automatically\s+)?(?:reversed|refunded|returned|re-?credited|credited\s+back)\b|(?<![ء-ي])(?:سيتم|سوف\s+يتم)\s+(?:ارجاع|رد|استرداد|استرجاع|اعاده|عكس)(?![ء-ي])/iu;
/** "It has been refunded to your card in error", "تم عكس المبلغ إلى المستفيد": beside a debit that has left, the guards for debits with a note decide. */
const CAME_BACK_TO = /\b(?:reversed|refunded|returned|credited)\s+(?:back\s+)?(?:in)?to\b|(?<![ء-ي])(?:استرداد|استرجاع|ارجاع|عكس|رد|اعاده)\s+المبلغ\s+(?:الي|ل)/iu;
/** A subject whose verb is still to come: "Your refund, AED 100.00, has been credited", "Reversal: under process". */
const REFUND_OF_ITS_OWN = /^\s*(?:(?:and|but|your|the|an?|any)\s+)*(?:\p{L}+\s+)?(?:refund|reversal|charge[\s-]?back|cash\s?back)(?:\s+(?:request|amount|transaction))?\s*$/iu;
/** "If approved, your refund request will be processed": the condition is of what follows. */
const CONDITION_OF_THE_REST = /^\s*(?:if|once|when|upon|after|until|unless|subject\s+to)\b/iu;
const MONEY_FIRST = new RegExp(`^\\s*(?:${MONEY.source})`, 'u');
/** The balance or the limit starts another field, with or without a full stop in front. */
const NEXT_FIELD = /(?=\b(?<!insufficient\s+)(?:(?:avl|avail(?:able)?|your|new|current|remaining|cr|credit|card)[\s.]*)*(?:bal(?:ance)?|limit)\b(?!\s+exceeded)[^\n]*\d)|(?=(?<![ء-ي])(?:ال)?رصيد(?:ك)?(?![ء-ي])(?!\s+(?:غير|لا)\s)[^\n]*\d)/iu;
/** "Avl Balance is AED 900.00.", "Avail R5000.", "11Oct 14:22.": fields of the receipt, and no sentence of the bank's. */
const ONLY_FIELDS = /^[\s\u0001]*(?:(?:(?:your|the|new|current|remaining|updated|total|account|card|credit|debit)\s+)*(?:avl|avail(?:able)?|bal(?:ance)?|limit|(?:ال)?رصيد)(?!\p{L})[^!?؟\n]*\d[\d.,\s\p{L}\p{Sc}]*|\d{1,2}\s?\p{L}{3}(?:\s?\d{2,4})?)?[\s\u0001]*[.;]?\s*$/iu;
/** Dates and clocks stand between a name and its statement and say nothing about it. */
const WHEN = /(?:(?<!due\s+)\b(?:on|at|dated)\s+)?(?<![\d.])\d{1,4}[-/.](?:\d{1,2}|\p{L}{3})[-/.]\d{2,4}(?!\d)|(?:\b(?:on|at)\s+)?(?<!\d)\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]m\b)?/giu;
/** Behind a shop, and written like it, this may belong to the name: "AL MAYA FOOD PROCESSING", "HOUSE HOLD". */
const ALSO_A_NAME = /^(?:processing|refund|hold|reservation)$/iu;
/** "at THE CANCELLED": an article alone names no shop, so the word may belong to the name. That is for the person to say. */
const ARTICLE = /^(?:the|la|le|el|los|las|les|der|die|das|il|lo)$/iu;
/** "At: RESERVED", "لدى: RESERVED": what stands in the shop's own field is the shop. */
const SHOPS_FIELD = /^\s*(?:at|to|from|merchant(?:\s+name)?|shop|store|لدي|عند|من|(?:ال)?(?:تاجر|متجر))\s*$/iu;
/** The fashion chain, alone on the line under the amount. A hold names its place: "RESERVED at SHELL". */
const RESERVED_SHOP = /^\s*RESERVED\s*$/u;
/** "Has been initiated and credited to your card", "is being reversed and was credited": what was waiting has happened. */
const CAME_TO_BE = new RegExp(String.raw`\b(?:(?:requested|initiated|scheduled|pending|held)\s+(?:and|but)\s+|(?:and|but)\s+(?:it\s+)?(?:was|has\s+(?:now\s+)?been|have\s+been|is\s+now)\s+)(?:(?:now|successfully|since|already)\s+)*` +
  String.raw`(?:${DONE}|credited|refunded|paid|settled|successful)\b`, 'iu');
const DONE_AFTER_ALL = new RegExp(String.raw`\b(?:was|is|has\s+been|have\s+been)\s+(?:successfully\s+)?(?:${DONE}|made|sent|paid|successful|transferred)\b`, 'iu');
const STARTED_ONLY = /\b(?:scheduled|requested|initiated|attempted|upcoming|delayed|postponed|pending)\b/iu;
const NAMED = /(?:^|\s)(?:(?:at|to|from|merchant)\b\s*:?|@|(?:لدي|عند|من)(?=[\s:])\s*:?)\s*(?=\S)/iu;
const SHORT_FORMS = /\b(?:acc?t?|no|ref|trx|txn|avl|st|mr|mrs|dr|co|ltd|inc|cr|bal|\p{L})\.$/iu;

const fold = (text: string): string => /[\u0600-\u06ff]/u.test(text)
  ? text.replace(/[\u064b-\u0655\u0670\u0640]/gu, '').replace(/[أإآٱ]/gu, 'ا').replace(/ة/gu, 'ه').replace(/ى/gu, 'ي').replace(/[ؤئ]/gu, 'ء')
  : text;

/**
 * Another payment, its costs, or money that did not come back to the reader: "تم إلغاء العملية السابقة من التطبيق",
 * "لم يتم خصم أي رسوم على هذه العملية", "It has been refunded to the merchant", "تم استرداد مبلغ" (an amount, not the amount).
 */
const ANOTHER = new RegExp(String.raw`\b(?:(?:previous|earlier|other|last)\s+(?:\p{L}+\s+)?(?:transaction|purchase|payment|order|attempt|request)|fees?|commission|separate|unrelated|to\s+the\s+(?:merchant|shop|store|seller)|refund(?:ed)?\b.*\b(?:and|but|then)\b.*\breversed)\b|` +
  // "Refund for your cancelled order has been credited", "It is not processed and credited to your card": a refund's own news.
  String.raw`\b(?:refund|reversal)\s+(?:for|of|on)\s+(?!(?:this|it|the\s+same|(?:the\s+)?(?:above|transaction|txn|trx|purchase|payment|amount|sale))\b)\p{L}|\bnot\s+(?:(?:yet|been)\s+)*\p{L}+ed\s+and\s+(?:credited|refunded|returned|reversed)\b|` +
  String.raw`(?<![ء-ي])(?:(?:ال)?(?:سابق|اخري|رسوم|عمول)[ء-ي]*|(?:استرداد|استرجاع|ارجاع|عكس|رد|اعاده)\s+(?:مبلغ(?![ء-ي])|.*\s(?:و|ثم\s+)(?:تم\s+)?عكس))`, 'iu');
const speaksOfAnother = (text: string): boolean => MONEY.test(text) || ASKS_THE_READER.test(text) || ASIDE.test(text) || ANOTHER.test(text);

/** A piece that is nothing but the statement. */
function wholeStatement(piece: string, next: string): StatedOutcome | null {
  const text = withoutDays(piece).trim();
  if (!text || !ANY_OUTCOME.test(text) || speaksOfAnother(text)) return null;
  const outcome = saidBy(text, 'whole');
  if (outcome === 'waiting' && CAME_TO_BE.test(text)) return null;
  // "Not authorised, call 800 …" speaks to a reader who did not pay; "Cancelled by merchant, please contact …" is a verdict.
  return outcome && /^(?:\S+\s+)?not\b/iu.test(text) && INSTRUCTION.test(next) ? null : outcome;
}

/** How a word is written, and a day or clock as `around` leaves it in the text. */
const lettering = (text: string): string => text === text.toUpperCase() ? 'capitals' : /^\p{Lu}/u.test(text) ? 'title' : 'small';
const DAY = '\u0001';
const withoutDays = (text: string): string => text.replaceAll(DAY, ' ');

/** Shops whose own name ends in such a word. */
const ENDS_LIKE_ONE = /(?<!\p{L})(?:lpp\s+reserved|work\s+in\s+progress|trial\s+(?:and|&)\s+error|adventures?\s+awaits?|keys?\s+duplicate|the\s+void)$/iu;

/** A shop, or a place behind it, with the statement at its end: "CARREFOUR MARINA cancelled by merchant", "DUBAI REFUNDED". */
function behindName(piece: string, place: boolean, afterComma: string | null): StatedOutcome | null {
  const text = piece.replace(/\*/gu, ' ').trim();
  if (!ANY_OUTCOME.test(text) || speaksOfAnother(text) || ENDS_LIKE_ONE.test(withoutDays(text).trim())) return null;
  for (const word of text.matchAll(/(?<=\s)[^\s\u0001]/gu)) {
    const said = withoutDays(text.slice(word.index!)).trim(), outcome = saidBy(said, 'whole');
    if (!outcome) continue;
    if (outcome === 'waiting' && CAME_TO_BE.test(said)) return null;
    const lead = withoutDays(text.slice(0, word.index!)), named = NAMED.exec(lead);
    const name = lead.slice(named ? named.index + named[0].length : 0).replace(/[\s–-]+$/u, '');
    // "من RESERVED": a word that only introduces the name.
    if (!name || SHOPS_FIELD.test(name)) continue;
    if (CONDITION.test(name) || OF_SOMETHING_ELSE.test(name)) return null;
    // "لدى THE PENDING. الرصيد المتاح …": an Arabic sentence says what became of the payment in Arabic, and the Latin words are the shop.
    if (named && /[\u0600-\u06ff]/u.test(lead) && /^[\p{Script=Latin}\p{N}\s.&'’-]+$/u.test(name) && /^[\p{Script=Latin}\s]+$/u.test(said) &&
      lettering(said) === lettering(name.split(/\s/u).pop()!)) return null;
    if (ARTICLE.test(name)) return 'waiting';
    // Without "at" in front only a place or a shop counts: "DUBAI", "ABU DHABI", "MOE".
    if (!named && !/^(?:(?:[\p{Lu}\p{N}&][\p{L}\p{N}.'’&-]*|of|the|and|de|del|la|el|al)(?:\s+|$)){1,8}$/u.test(name) && !/^[ء-ي\s]{2,40}$/u.test(name)) continue;
    const apart = place || text.slice(0, word.index!).trimEnd().endsWith(DAY) || /\*\s*\p{L}+\s*\*/u.test(piece);
    if (!apart && ALSO_A_NAME.test(said) && lettering(said) === lettering(name.split(/\s/u).pop()!)) return null;
    // "Dott PENDING, PARIS": the network prints the word into the shop's own field.
    if (/^PENDING$/u.test(said) && afterComma !== null && /^\s*\p{Lu}/u.test(afterComma)) return null;
    return outcome;
  }
  return null;
}

/** Sentences and lines, without taking the dot of "acc." for an end. */
function sentencesOf(text: string): string[] {
  const parts: string[] = [];
  for (const part of text.split(/(?<=[.!?؟;؛])(?=\s|$)|(?=\n)/u)) {
    const last = parts[parts.length - 1];
    if (last !== undefined && !part.startsWith('\n') && SHORT_FORMS.test(last)) parts[parts.length - 1] = last + part;
    else parts.push(part);
  }
  return parts;
}

/* ── Notes about payments in general ──────────────────────────────────── */

const letters = (words: string): string => String.raw`(?<!\p{L})(?:${words})(?!\p{L})`;
/** "Pending transactions", "opérations en attente", "العمليات المعلقة": many of them, so none of them is this one. */
const MANY_THAT_WAIT = new RegExp([
  letters(String.raw`(?:pending|unposted|outstanding|unsettled|uncleared|unprocessed)\s+(?:(?:card|debit|credit|purchase|atm)\s+)?(?:transactions|charges|purchases|payments|items|activity|deposits|holds|authori[sz]ations|debits|credits|withdrawals|txns)`),
  letters(String.raw`(?:transactions|purchases|charges|payments|holds)\s+(?:made\s+(?:\p{L}+\s+){1,3})?(?:that\s+(?:are|have)\s+(?:still\s+|yet\s+to\s+)?(?:pending|not\s+(?:yet\s+)?(?:been\s+)?(?:posted|cleared|settled))|(?:may|might|can)\s+(?:still\s+)?(?:be|appear\s+as|show\s+as)\s+pending)`),
  letters(String.raw`(?:vorgemerkte|offene|ausstehende|noch\s+nicht\s+gebuchte)\p{L}?\s+(?:ums[äa]tzen?|zahlungen|buchungen|transaktionen)|(?:op[ée]rations|transactions|paiements|achats|d[ée]bits|mouvements)\s+(?:(?:encore|toujours)\s+)?(?:en\s+(?:attente|cours)|non\s+comptabilis[ée]e?s)`),
  letters(String.raw`(?:movimientos|operaciones|transacciones|compras|cargos|pagos|consumos)\s+(?:(?:a[úu]n|todav[íi]a)\s+)?(?:pendientes|en\s+(?:proceso|tr[áa]nsito)|no\s+contabilizad[oa]s)|(?:movimenti|operazioni|transazioni|pagamenti|spese)\s+(?:ancora\s+)?(?:in\s+(?:attesa|sospeso)|pendenti|non\s+(?:ancora\s+)?contabilizzat[ie])`),
  letters(String.raw`(?:compras|transa[çc][õo]es|lan[çc]amentos|movimentos|pagamentos|opera[çc][õo]es)\s+(?:ainda\s+)?(?:pendentes|em\s+(?:aberto|processamento))|(?:openstaande|gereserveerde|lopende|nog\s+niet\s+verwerkte)\s+(?:betalingen|transacties|aankopen|boekingen|reserveringen)`),
  letters(String.raw`(?:bekleyen|provizyondaki)\s+(?:i[şs]lem|harcama|[öo]deme)l[ea]r\p{L}*|(?:transakcj[ei]|p[łl]atno[śs]ci|operacj[ei]|zakupy)\s+(?:oczekuj[ąa](?:ce|cych)|nierozliczon(?:e|ych)|w\s+toku)|(?:(?:čekající|nezaúčtovan[ée])\s+(?:transakce|platby)|(?:čakajúce|nezaúčtované)\s+(?:transakcie|platby))`),
  letters(String.raw`(?:v[äa]ntande|reserverade|ventende|reservert[ea]?|reserverede)\s+(?:k[öo]p|transaktioner|betalningar|belopp|kj[øo]p|k[øo]b|transaksjoner|betalinger)|(?:odottavat|odottavia|varatut)\s+(?:maksut|maksuja|ostot|ostoja|tapahtumat|tapahtumia)|(?:f[üu]gg[őo]ben\s+l[ée]v[őo])\s+(?:tranzakci[óo]k|t[ée]telek)\p{L}*|(?:tranzac[țt]iile|pl[ăa][țt]ile)\s+[îi]n\s+(?:a[șs]teptare|curs)`),
  // These languages mark no plural: "Transaksi tertunda, saldo Anda belum terpotong" is this payment, "Saldo belum termasuk transaksi tertunda" is not.
  letters(String.raw`(?:transaksi|pembayaran|urus\s?niaga)\s+yang\s+(?:tertunda|belum\s+(?:selesai|diproses)|tertangguh)|(?<=(?:saldo|baki)(?!\p{L})[^.!?\n]{0,60})(?:transaksi|pembayaran|urus\s?niaga)\s+(?:tertunda|belum\s+(?:selesai|diproses)|tertangguh)`),
  letters(String.raw`(?:c[áa]c\s+|(?<=s[ốo]\s+d[ưu](?!\p{L})[^.!?\n]{0,60}))giao\s+d[ịi]ch\s+[đd]ang\s+(?:ch[ờo]|x[ửu]\s+l[ýy])`),
  letters(String.raw`(?:ожидающ|необработанн|незаверш[её]нн|обрабатываем|очікуван|незавершен)(?:ие|ые|их|ых|ими|ыми|і|ими)\s+(?:операци|платеж|покупк|списани|операці|транзакц)\p{L}+|(?:операции|платежи|операції|платежі)\s+в\s+обр(?:аботке|обці)|(?:εκκρεμείς|εκκρεμεις)\s+(?:συναλλαγ|πληρωμ|αγορ)\p{L}+`),
  String.raw`(?<![ء-ي])(?:و|ب|ل)?(?:ال)?(?:عمليات|معاملات|مشتريات|مدفوعات)\s+(?:ال)?(?:معلق[ةه]|قيد\s+(?:ال)?(?:تنفيذ|معالج[ةه]|انتظار|مراجع[ةه]))`,
].join('|'), 'iu');
/** What such a note is about: the balance or limit, and whether those payments are counted in it. */
const ABOUT_THE_BALANCE = new RegExp(String.raw`(?<!\p{L})(?:balance|funds|limit|available|amount|total|shown|includ|exclud|reflect|count(?:ed)?|deduct|may|might|saldo|salda|konto|verfügbar|enthalten|berücksichtig|solde|compris|inclu|plafond|disponib|incluid|incluy|reflej|refletem|aparec|contab|limite|bakiye|dahil|kontoen|ingår|ingar|inngår|indgår|sisälly|zůstat|zostat|zahrnut|egyenleg|tartalmaz|sold|` +
  String.raw`termasuk|baki|số\s+dư|остат|баланс|залиш|учтен|учит|враховано|υπόλοιπο|περιλαμβ|meegeteld|inbegrepen|uwzgl|ujęt)|رصيد|مشمول|تشمل|يشمل|متضمن`, 'iu');
/** "For failed transactions, the amount is refunded within 5 days", "Refunds may take 5 to 7 days", "Refund, if any, …": how the bank deals with them. */
const HOW_THEY_ARE_DEALT_WITH = new RegExp(String.raw`^\s*(?:(?:for|in\s+(?:the\s+)?case\s+of|regarding)\s+(?:any\s+|all\s+)?(?:failed|declined|unsuccessful|disputed|reversed|cancell?ed|refunded)(?:\s+or\s+(?:failed|declined|unsuccessful|disputed|reversed|cancell?ed|refunded))?\s+(?:\p{L}+\s+)?(?:transactions|payments|purchases|txns|transfers)(?!\p{L})|` +
  String.raw`(?:refunds?|reversals?|returns?)\s*,?\s+if\s+(?:any|applicable)(?!\p{L})|(?:(?:all|any|most|merchant|card)\s+)*(?:refunds|reversals|returns)\s+(?:(?:and|or|&)\s+\p{L}+\s+)?(?:may|can|could|will|must|usually|typically|normally|generally|always|are|take|need)(?!\p{L})|` +
  String.raw`(?:(?:our|the|see\s+(?:our|the))\s+)?(?:refunds?|returns?|exchanges?|cancellations?)(?:\s+(?:and|or|&)\s+(?:refunds?|returns?|exchanges?|cancellations?))?\s+(?:policy|period|terms|conditions|window|rules|only|accepted|possible)(?!\p{L})|(?:refunds|returns|exchanges)(?:\s+(?:and|or|&)\s+(?:refunds|returns|exchanges))?\s+(?:within|with|in)(?!\p{L})|` +
  String.raw`(?:there\s+(?:are|is)\s+)?no\s+(?:\p{L}+\s+){0,2}(?:refunds?|returns?|exchanges?)(?!\p{L})|(?:failed|declined|unsuccessful|disputed|reversed|cancell?ed|refunded|returned)\s+(?:(?:or|and)\s+\p{L}+\s+)?(?:card\s+)?(?:transactions|payments|purchases|txns|transfers|orders|bookings|charges)(?!\p{L})|` +
  String.raw`(?:(?:some|most|certain|recent|card)\s+)*(?:transactions|purchases|charges|payments)\s+(?:made\s+(?:\p{L}+\s+){1,3})?(?:may|might|can|could)\s|` +
  // The payment stands: "This payment is final and cannot be reversed." Or the sentence is about the card, the receipt, the reader.
  String.raw`(?:(?:this|the|your|that)\s+)?(?:transaction|payment|purchase|order|it)\s+(?:is\s+final(?!\p{L})|cannot\s+be\s+(?:cancell?ed|reversed|refunded|undone|recalled|changed)|can['’]t\s+be\s+(?:cancell?ed|reversed|refunded|undone|recalled|changed))|` +
  String.raw`(?:your|the|this)\s+(?:\p{L}+\s+){0,2}card\s+(?:\p{L}+\s+)?(?:expires|will\s+expire|is\s+(?:expiring|valid|due\s+to\s+expire))(?!\p{L})|(?:please\s+)?(?:hold\s+on\s+to|keep|retain)\s+(?:this|your|the)\s+(?:\p{L}+\s+)?(?:receipt|copy|message|sms|ticket)(?!\p{L})|` +
  String.raw`(?:(?:(?:this|the|your)\s+)?(?:transaction|payment|purchase)\s+)?(?:was\s+|is\s+)?(?:initiated|requested|made|performed)\s+by\s+you(?:\s+(?:in|via|through|on|using|with)\s+(?:\p{L}+\s*){1,4})?\s*[.!]?\s*$|await(?:ing|s)\s+your\s+(?:feedback|review|rating)(?!\p{L})|` +
  String.raw`a\s+(?:temporary\s+|pre-?authori[sz]ation\s+)?hold\s+(?:may|might|can)\s|this\s+is\s+not\s+a\s+hold(?!\p{L})|(?:no\s+(?:further\s+)?action\s+(?:is\s+)?(?:required|needed)|(?:(?:this|the|your)\s+)?(?:(?:transaction|payment|purchase)\s+)?requires\s+no\s+(?:further\s+)?action)(?!\p{L})|` +
  // The same about refunds in other languages: "Rückerstattungen dauern 5 bis 7 Tage", "Échange ou remboursement sous 14 jours".
  String.raw`(?:die\s+)?(?:r[üu]ckerstattungen|erstattungen|r[üu]ckzahlungen|gutschriften)\s+(?:dauern|k[öo]nnen|werden|erfolgen|sind)(?!\p{L})|keine\s+(?:r[üu]ckerstattung|erstattung|r[üu]ckgabe)(?:en)?(?!\p{L})|(?:r[üu]ckgabe|umtausch)(?:\s+(?:und|oder)\s+\p{L}+)?\s+(?:innerhalb|binnen|nur)(?!\p{L})|` +
  String.raw`(?:les\s+)?remboursements\s+(?:prennent|peuvent|sont|s['’]effectuent|se\s+font)(?!\p{L})|[ée]changes?\s+(?:ou|et)\s+remboursements?\s+(?:sous|dans|pendant)(?!\p{L})|(?:aucun|pas\s+de)\s+remboursement(?!\p{L})|` +
  String.raw`(?:las\s+|los\s+)?(?:devoluciones|reembolsos)\s+(?:(?:y|o)\s+\p{L}+\s+)?(?:tardan|pueden|se|en|son|est[áa]n|hasta|dentro)(?!\p{L})|(?:cambios\s+(?:y|o)\s+devoluciones)(?!\p{L})|(?:no\s+se\s+(?:aceptan|admiten|hacen)|sin)\s+(?:cambios|devoluciones|reembolsos)(?!\p{L})|` +
  String.raw`(?:i\s+)?rimborsi\s+(?:richiedono|possono|vengono|sono|avvengono)(?!\p{L})|(?:nessun|non\s+si\s+effettuano)\s+rimbors[oi](?!\p{L})|(?:resi|cambi)\s+(?:e|o)\s+(?:resi|cambi|rimborsi)(?!\p{L})|(?:os\s+|as\s+)?(?:reembolsos|estornos|devolu[çc][õo]es)\s+(?:levam|podem|demoram|s[ãa]o|em)(?!\p{L})|sem\s+(?:reembolso|devolu[çc][ãa]o)(?!\p{L})|` +
  String.raw`terugbetalingen\s+(?:duren|kunnen|worden|zijn)(?!\p{L})|geen\s+(?:terugbetaling|retour)(?:en)?(?!\p{L})|(?:retourneren|ruilen)\s+(?:binnen|kan)(?!\p{L})|(?:[åa]terbetalningar|refusjoner|tilbagebetalinger|refusioner|tilbakebetalinger)\s+(?:tar|tager|kan|sker|skjer)(?!\p{L})|palautukset\s+(?:kest|voi)\p{L}*|` +
  String.raw`zwroty\s+(?:trwaj[ąa]|mog[ąa]|s[ąa])(?!\p{L})|vr[áa]cen[íi]\s+pen[ěe]z\s+(?:trv[áa]|m[ůu][žz]e)(?!\p{L})|(?:a\s+)?visszat[ée]r[íi]t[ée]sek(?!\p{L})|(?:ramburs[ăa]rile|returnurile)\s+(?:dureaz[ăa]|pot|se)(?!\p{L})|возврат(?:ы)?\s+(?:(?:средств|денег)\s+)?(?:занима|осуществля|производ|може|могут)\p{L}*|` +
  String.raw`повернення\s+(?:коштів\s+)?(?:займа|трива|може)\p{L}*|[iİ]adeler\s+(?:\d|genel|en\s|birka[çc])|(?:proses\s+)?pengembalian\s+dana\s+(?:membutuhkan|memakan|dapat|memerlukan|akan\s+memakan)(?!\p{L})|(?:vi[ệe]c\s+)?ho[àa]n\s+ti[ềe]n\s+(?:m[ấa]t|c[óo]\s+th[ểe])(?!\p{L})|` +
  String.raw`(?:قد\s+)?[تي]ستغرق\s+(?:عمليات\s+|عمليه\s+|عملية\s+)?(?:ال)?(?:استرداد|استرجاع|[اإ]رجاع)|عمليات\s+(?:ال)?(?:استرداد|استرجاع|[اإ]رجاع)\s|لا\s+(?:يوجد|يمكن)\s+(?:استرداد|استرجاع|[اإ]رجاع)|مطلوب\s+تحديث\s+(?:ال)?بيانات)`, 'iu');
/** "It is one of your pending transactions", "This payment is still pending": this one, whatever else the sentence says. */
const OF_THIS_ONE = /(?<!\p{L})(?:this|your)\s+(?:transaction|purchase|payment|charge)(?!\p{L})|^\s*(?:it|this|that|es|sie|dies(?:e[rs]?)?|cela|[çc]a|esta|este|[ée]sta|[ée]ste|questa|questo|dit|deze|det|denna|ini|это|эта|це|ця|هذه|هذا)(?!\p{L})(?!\s+(?:\p{L}+\s+){0,2}(?:balance|amount|figure|total|limit|saldo|betrag|solde|montant|importe|importo|valor|bedrag|belopp|bel[øo]b|сумма|баланс|сума|رصيد|الرصيد|مبلغ|المبلغ)|\s+(?:may|might|does|do)(?:\s+not|n['’]t)\s+(?:yet\s+)?(?:include|reflect))|(?<!\p{L})one\s+of\s+(?:your|the|these)(?!\p{L})/iu;
const NOTE_WITH_FIGURES = /\p{Nd}{3}|\p{Nd}[.,٫]\p{Nd}|\p{Sc}/u;
/** "*966#", "#150#", "*901*1#": what one dials for the menu of the bank or the network. */
const MENU_CODE = /(?<![\p{L}\d*#])[*#]\s?\d{2,4}(?:\s?[*#]\s?(?:\d{1,12}|\p{L}{2,12}))*\s?#/gu;
/** …and what makes such a code more than a service: a payment that waits for it, or one the reader did not make. */
const DIAL_TO_ACT = /(?<!\p{L})(?:approv\p{L}*|confirm\p{L}*|validat\p{L}*|(?:un)?authori[sz]\p{L}*|complet\p{L}*|accept\p{L}*|finali[sz]\p{L}*|pin|password|pending|block|stop|cancel\p{L}*|fraud\p{L}*|disput\p{L}*|report\p{L}*|not\s+you|did\s+not|didn['’]?t|wasn['’]?t|valide[rz]|autoris\p{L}*|approuv\p{L}*|bloqu\p{L}*|annul\p{L}*|signal\p{L}*|contest\p{L}*|thibitish\p{L}*|idhinish\p{L}*|kubal\p{L}*|zuia|aprob\p{L}*|aprov\p{L}*|autoriz\p{L}*|konfirm\p{L}*|setuju\p{L}*|подтверд\p{L}*)(?!\p{L})|ت[اأ]كيد|موافق|[اإ]لغاء|حظر|[اإ]يقاف/iu;
/** "Dial *120*277# to withdraw. Expires 15 Oct.": money that has to be fetched in time is not there yet. */
const TO_FETCH_IT = /(?<!\p{L})(?:withdraw\p{L}*|cash\s?-?out|collect\p{L}*|claim\p{L}*|redeem\p{L}*|retir\p{L}*|retrait|encaiss\p{L}*|levant\p{L}*|sac(?:ar|que)|resgat\p{L}*|kutoa|tarik\p{L}*|cobrar|abheben|abholen|riscuot\p{L}*|podją[ćc]|снять|забрать)(?!\p{L})|سحب|استلام|صرف|اسحب|استلم/iu;
const LAPSES = /(?<!\p{L})(?:expir\p{L}*|valid\s+(?:for|until|till)|laps(?:es?|ing)|caduca\p{L}*|vence(?!\p{L})|v[áa]lid[oa]\s+(?:por|hasta|at[ée])|valable\s+(?:jusqu|pendant)|itaisha|verf[äa]llt|scade(?!\p{L})|wyga[śs]a|ważn[eya]\s+do|истекает|действует\s+до)|تنته[يى]|صالح\p{L}{0,2}\s+(?:حتى|لغاية|لمدة)/iu;
const OFFER_TALK = /(?<!\p{L})(?:offers?|vouchers?|coupons?|points?|rewards?|promo\p{L}*|gift|discount|deal|oferta|cupom|cup[óo]n|puntos|pontos|offre|bon)(?!\p{L})|عرض|عروض|قسيم|نقاط|خصم/iu;
/** "eWallet sent to you. Dial *120*…# to withdraw. Expires 15 Oct": it goes back to the sender unless somebody fetches it. */
export const waitsToBeFetched = (source: string): boolean => [...source.matchAll(new RegExp(LAPSES.source, 'giu'))].some((end) => {
  const around = source.slice(Math.max(0, end.index - 70), end.index + 70);
  return TO_FETCH_IT.test(around) && !OFFER_TALK.test(around);
});
/** "If you authorised this transaction, no further action is required": said to everybody, and nothing is asked of the one who paid. */
const IF_IT_WAS_YOU = new RegExp(String.raw`^\s*(?:` + [
  String.raw`(?:if|in\s+case)\s+(?:(?:it|this|that)\s+(?:was|is)\s+you|it['’]s\s+you|you['’]?(?:ve)?\s+(?:have\s+|did\s+)?(?:authori[sz]ed?|made?|initiated?|recogni[sz]ed?|performed?|requested|do))(?!\p{L})(?:(?!(?<!\p{L})(?:not|n['’]t)(?!\p{L}))[^.!?\n])*?(?:no\s+(?:further\s+|other\s+)?action|(?:please\s+|kindly\s+|safely\s+)?(?:ignore|disregard)(?!\p{L})|(?:don['’]?t|do\s+not)\s+(?:need|have)\s+to|nothing\s+(?:more|else|further|to\s+do|is\s+(?:required|needed)))`,
  String.raw`si\s+(?:fuiste\s+t[úu]|fue\s+usted|(?:la\s+|lo\s+)?(?:realiz(?:aste|ó)|hi(?:ciste|zo)|reconoces?|autoriz(?:aste|ó)))(?!\p{L})[^.!?\n]*?(?:no\s+(?:es\s+necesari[oa]|(?:tienes|tiene|debes|debe)\s+que|necesitas?|requiere)|ignor[ae]\p{L}*|haz\s+caso\s+omiso|haga\s+caso\s+omiso|desestim[ae]\p{L}*)`,
  String.raw`se\s+(?:foi\s+voc[êe]|voc[êe]\s+(?:fez|realizou|reconhece|autorizou)|reconhece|realizou)(?!\p{L})[^.!?\n]*?(?:desconsidere|ignore|n[ãa]o\s+(?:é\s+necess[áa]ri[oa]|precisa)|nenhuma\s+a[çc][ãa]o)`,
  String.raw`si\s+(?:vous\s+(?:[êe]tes\s+[àa]\s+l['’]origine|avez\s+(?:effectu[ée]|autoris[ée]|r[ée]alis[ée]|initi[ée])|reconnaissez)|c['’]est\s+(?:bien\s+)?vous)(?!\p{L})[^.!?\n]*?(?:aucune\s+(?:autre\s+)?action|ignorez|n['’]avez\s+rien\s+[àa]\s+faire|ne\s+tenez\s+pas\s+compte)`,
  String.raw`(?:wenn|falls)\s+sie\s+(?:diese|die|den|das|selbst)(?!\p{L})[^.!?\n]*?(?:autorisiert|get[äa]tigt|veranlasst|durchgef[üu]hrt|erkennen)(?!\p{L})[^.!?\n]*?(?:nichts\s+(?:weiter\s+)?(?:tun|unternehmen)|keine\s+(?:weitere\s+)?(?:aktion|ma[ßs]nahme)|ignorieren)`,
  String.raw`se\s+(?:sei\s+stato\s+tu|l['’]hai\s+(?:fatt|autorizzat|effettuat)[oa]|riconosci|hai\s+(?:effettuato|autorizzato))(?!\p{L})[^.!?\n]*?(?:non\s+(?:[èe]\s+necessari[oa]|devi)|ignora|nessuna\s+azione)`,
  String.raw`(?:als\s+(?:u|je|jij)\s+(?:dit|deze)|je[żz]eli\s+to\s+(?:ty|pan)|je[śs]li\s+to\s+(?:ty|pan))(?!\p{L})[^.!?\n]*?(?:hoeft?\s+(?:u|je)\s+niets|geen\s+(?:verdere\s+)?actie|negeer|nie\s+musisz|zignoruj|nic\s+nie\s+r[óo]b)`,
  String.raw`(?:bu\s+i[şs]lem(?:i)?|i[şs]lem(?:i)?)\s+(?:siz\s+yapt[ıi]ysan[ıi]z|size\s+aitse|bilginiz\s+dahilinde\s*yse)[^.!?\n]*?(?:gerek\s+yok|dikkate\s+almay[ıi]n)`,
  String.raw`(?:jika|kalau|apabila)\s+(?:anda|kamu)\s+(?:yang\s+)?(?:melakukan|membuat|mengenali)(?!\p{L})[^.!?\n]*?(?:abaikan|tidak\s+perlu|tiada\s+tindakan)|n[ếe]u\s+(?:qu[ýy]\s+kh[áa]ch|b[ạa]n)\s+(?:[đd][ãa]\s+)?(?:th[ựu]c\s+hi[ệe]n|t[ựu])[^.!?\n]*?b[ỏo]\s+qua`,
  String.raw`если\s+(?:это\s+(?:были\s+)?вы|вы\s+(?:совершили|подтверждали|узнаёте|узнаете))(?!\p{L})[^.!?\n]*?(?:ничего\s+(?:делать\s+)?не\s+(?:нужно|требуется)|проигнорируйте|не\s+обращайте)|якщо\s+(?:це\s+(?:були\s+)?ви|ви\s+здійснили)(?!\p{L})[^.!?\n]*?(?:нічого\s+(?:робити\s+)?не\s+(?:потрібно|треба)|проігноруйте)`,
  String.raw`(?:[اأإ]ذا|لو)\s+(?:كنت\s+(?:أنت|انت|قد)|قمت|قمتم)(?![\u0620-\u064a])[^.!?؟\n]*?(?:لا\s+(?:يلزم|داعي|تحتاج|حاجة|حاجه|يتطلب)|(?:يرجى\s+)?تجاهل)|kama\s+(?:ni\s+wewe|ulifanya)[^.!?\n]*?(?:puuza|hakuna\s+hatua)`,
].join('|') + ')', 'iu');
/** "Ne donnez à personne votre code PIN", "Keep your PIN safe": printed under every alert. */
const A_SECRET = /(?<!\p{L})(?:pins?|passwords?|passcodes?|otp|cvv2?|secret\s+codes?|security\s+codes?|codes?\s+(?:pin|secrets?|confidentiels?)|mots?\s+de\s+passe|mdp|contrase[ñn]as?|claves?|senhas?|palavras?[\s-]passe|parol[ae]|passw[öo]rt\p{L}*|geheimzahl|wachtwoord(?:en)?|pincode|has[łl][oa]|hesla|heslo|[şs]ifre\p{L}*|парол\p{L}*|пин(?:-?код)?\p{L}*|kata\s+(?:sandi|laluan)|m[ậa]t\s+kh[ẩa]u|nywila|neno\s+(?:la\s+)?siri|namba\s+(?:ya\s+|yako\s+ya\s+)?siri|lozink\p{L}*|jelsz\p{L}*|κωδικ\p{L}*)(?!\p{L})|كلمة\s+(?:المرور|السر)|الرقم\s+السري|رقمك\s+السري|رمز\s*ك?\s+السري|پن\s?کوڈ|पिन|पासवर्ड|পিন|পাসওয়ার্ড|รหัส|密码|密碼|暗証番号|비밀번호/iu;
export const KEPT_SECRET = new RegExp([
  letters(String.raw`(?:keep|store|guard|protect|safeguard|treat|maintain)\s+(?:[^.!?\n]*\s)?(?:safe(?:ly)?|secret|private|confidential(?:ly|ity)?|secure(?:ly)?|to\s+yourself)|(?:always\s+)?(?:protect|safeguard|guard)\s+your|hide\s+your`),
  letters(String.raw`(?:gardez|conservez|gardes?|prot[ée]gez|pr[ée]servez)(?:-(?:le|la|les))?(?!\p{L})[^.!?\n]*(?:confidentiel(?:le)?s?|secr[eè]te?s?|priv[ée]e?s?|en\s+lieu\s+s[ûu]r)?|(?:mant[ée]n|mantenga|guarda|guarde|protege|proteja|cuida|cuide|resguarda|resguarde)(?!\p{L})[^.!?\n]*(?:confidencial(?:es)?|secret[oa]s?|segur[oa]s?|privad[oa]s?|en\s+secreto|clave|contrase[ñn]a)`),
  letters(String.raw`(?:mantenha|guarde|proteja)(?!\p{L})[^.!?\n]*(?:sigilo|segredo|segur[oa]s?|confidenciais|confidencial|secret[oa]s?)|(?:mantieni|conserva|custodisci|proteggi|conservi|custodisca)(?!\p{L})[^.!?\n]*(?:riservat[oaie]|segret[oaie]|sicur[oaie])?`),
  letters(String.raw`(?:halten|bewahren|behandeln|sch[üu]tzen|halte|bewahre)(?!\p{L})[^.!?\n]*(?:geheim|sicher|vertraulich|ihre?n?|deine?n?)|(?:houd|bewaar|bescherm)(?!\p{L})[^.!?\n]*(?:geheim|veilig|voor\s+uzelf|uw|je)|(?:chro[ńn]|zachowaj|strze[żz])(?!\p{L})[^.!?\n]*|(?:chra[ňn]te|uchov[áa]vejte|uchov[áa]vajte|chr[áa][ňn]te)(?!\p{L})[^.!?\n]*`),
  letters(String.raw`(?:gizli|g[üu]venli)\s+tut\p{L}*|(?:храните|держите|берегите)(?!\p{L})[^.!?\n]*(?:тайне|секрете|никому)?|(?:зберігайте|тримайте|бережіть)(?!\p{L})[^.!?\n]*(?:таємниці|секреті)?|(?:rahasiakan|jaga(?:lah)?\s+(?:selalu\s+)?kerahasiaan|rahsiakan|jaga|simpan)(?!\p{L})[^.!?\n]*(?:kerahasiaan|rahasia|rahsia|pin|anda)?`),
  letters(String.raw`(?:gi[ữu]\s+b[íi]\s+m[ậa]t|b[ảa]o\s+m[ậa]t|b[ảa]o\s+v[ệe])(?!\p{L})[^.!?\n]*|(?:weka|tunza|linda|hifadhi)(?!\p{L})[^.!?\n]*(?:siri|salama)?|(?:φυλάξτε|κρατήστε)(?!\p{L})[^.!?\n]*(?:μυστικ|ασφαλ)\p{L}*`),
  String.raw`(?:حافظ|احتفظ|حافظوا)\s+(?:على|ب)?[^.!?؟\n]*(?:سر|سرية|سري|خاص|لنفسك)|गोपनीय\s+रख|गुप्त\s+रख|গোপন\s+রাখ|เก็บ[^.!?\n]*(?:เป็นความลับ|ให้ปลอดภัย)|(?:请|請)?(?:妥善)?保管|(?:请|請)?保密|厳重に管理|안전하게\s+보관`,
].join('|'), 'iu');
/** Words that only an advert says. */
const ADVERT = new RegExp([
  letters(String.raw`offers?|deals?|discounts?|promo(?:tion)?s?|sale|voucher|coupon|win|earn|enjoy|free|gifts?|prizes?|save|savings\s+of|exclusive|don['’]?t\s+miss|hurry|limited\s+time|subscribe|new\s+customers?`),
  letters(String.raw`offres?|remises?|r[ée]ductions?|profitez|gagnez|gratuit(?:e|es|s|ement)?|cadeaux?|[ée]conomisez|ne\s+manquez\s+pas|tentez|bon\s+plan|ofertas?|descuentos?|ahorra|gana|gratis|regalos?|aprovecha|disfruta|sorteo|no\s+te\s+lo\s+pierdas|descontos?|economize|poupe|ganhe|gr[áa]tis|aproveite|n[ãa]o\s+perca|sorteio|presente`),
  letters(String.raw`angebote?|rabatt\p{L}*|sparen|spare|gewinn\p{L}*|kostenlos|geschenk\p{L}*|offert[ae]|sconti|sconto|risparmia|vinci|regalo|approfitta|aanbieding\p{L}*|korting\p{L}*|bespaar|cadeau|f[ıi]rsat\p{L}*|indirim\p{L}*|kampanya\p{L}*|kazan\p{L}*|hediye\p{L}*|[üu]cretsiz|ka[çc][ıi]rma\p{L}*`),
  letters(String.raw`promocj\p{L}*|rabat\p{L}*|zni[żz]k\p{L}*|wygraj|sleva|slevy|akce|zdarma|vyhrajte|z[ľl]av\p{L}*|zadarmo|kedvezm[ée]ny\p{L}*|akci[óo]\p{L}*|nyer\p{L}*|reducer\p{L}*|c[âa][șsş]tig[ăa]|popust\p{L}*|nagrad\p{L}*|акци[яи]|скидк\p{L}*|выигра\p{L}*|бесплатн\p{L}*|подар\p{L}*|розыгрыш\p{L}*|акці[яї]|знижк\p{L}*|виграй\p{L}*|безкоштовн\p{L}*|подарун\p{L}*|προσφορ\p{L}*|έκπτωσ\p{L}*|κερδίστε|δωρεάν`),
  letters(String.raw`diskon|hemat|hadiah|menangkan|menangi|jangan\s+lewatkan|tawaran|jimat|percuma|[ưu]u\s+[đd][ãa]i|khuy[ếe]n\s+m[ãa]i|gi[ảa]m\s+gi[áa]|mi[ễe]n\s+ph[íi]|qu[àa]\s+t[ặa]ng|tr[úu]ng\s+th[ưu][ởo]ng|libre|manalo|ofa|punguzo|shinda|bure|zawadi`),
  String.raw`(?<![\u0620-\u064a])(?:و|ب|ل)?(?:ال)?(?:عرض|عروض|مجان[اًي]?|مجانا|هدايا|هدية|جوائز|جايزة|جائزة)(?![\u0620-\u064a])|(?<![\u0620-\u064a])(?:وف[ّ]?ر|وفري|اكسب|هتكسب|ا?ربح|استمتع|اشترك|(?:ما)?يتفوتش|متفوتش|لا\s+تفوت)(?![\u0620-\u064a])|خصم\s+(?:حتى\s+|يصل\s+[اإ]لى\s+)?[\d\u0660-\u0669]+\s*[%٪]|מבצע|הנחה|חינם|מתנה`,
  String.raw`优惠|優惠|折扣|抽奖|抽獎|免费|免費|礼品|禮品|赢取|贏取|キャンペーン|割引|無料|当たる|プレゼント|이벤트|할인|혜택|무료|당첨|ส่วนลด|โปรโมชั่น|ลุ้น|ฟรี|ऑफर|छूट|मुफ्त|जीतें|অফার|ছাড়|ফ্রি|জিতুন|சலுகை|தள்ளுபடி|ఆఫర్|తగ్గింపు`,
].join('|'), 'iu');
/** …and what no advert says: an account of the reader's, a payment that was made, or an order about it. */
const NO_ADVERT = new RegExp([
  String.raw`[*•xX.]{2,}\s?\d{2,}`,
  letters(String.raw`(?:your|ur|this|the)\s+(?:\p{L}+\s+)?(?:cards?|accounts?|a\/c|acct|balance|wallet|payment|transaction|purchase|transfer)|(?:was|were|has\s+been|have\s+been|is\s+being)\s+\p{L}+|(?:you\s+)?(?:paid|spent|received|sent|withdrew|transferred|debited|credited|charged|deducted|refunded|declined|failed)|claim|verify|confirm|activate|unlock|suspended|blocked|otp|pin|password|code`),
  letters(String.raw`(?:votre|vos|ton|mon)\s+(?:cartes?|comptes?|solde|paiement|virement|achat)|(?:tu|su|mi|tus|sus)\s+(?:tarjetas?|cuentas?|saldo|compra|pago)|(?:sua|seu|tua|teu)\s+(?:contas?|cart[ãa]o|saldo|compra|pagamento)|(?:ihr|dein)\p{L}*\s+(?:konto|karte|saldo|zahlung)|(?:tua|tuo|sua|suo)\s+(?:carta|conto|saldo)|d[ée]bit[ée]e?|cr[ée]dit[ée]e?|re[çc]u|recibi(?:ste|ó|do)|pagaste|cargad[oa]|abonad[oa]|debitad[oa]|creditad[oa]|confirm[ea]\p{L}{0,2}|v[ée]rifi\p{L}+|activ[ae]\p{L}{0,2}`),
  letters(String.raw`(?:kart|hesab)\p{L}*[ıi]n[ıi]z\p{L}*|(?:kartu|rekening|saldo|akaun|kad)\s+anda|t[àa]i\s+kho[ảa]n|th[ẻe]\s+c[ủu]a|списан\p{L}*|зачислен\p{L}*|(?:ваш|вашей|вашу)\p{L}*\s+(?:карт|сч[её]т)\p{L}*|подтверд\p{L}*|onayla\p{L}*|konfirmasi|verifikasi|x[áa]c\s+nh[ậa]n`),
  String.raw`(?:حساب|بطاقت|بطاقات|رصيد|محفظت)(?:ك|كم)(?![\u0620-\u064a])|(?<![\u0620-\u064a])تم(?:ت)?\s|(?<![\u0620-\u064a])(?:[اأ]ك[ّ]?د|تحقق|فع[ّ]?ل)(?![\u0620-\u064a])|您的(?:账户|帳戶|卡|余额|餘額)|已(?:支付|扣款|到账|入账)|お客さまの|고객님의|계좌|बैंक\s+खात|আপনার\s+(?:অ্যাকাউন্ট|কার্ড)`,
].join('|'), 'iu');
/** An advert in a paragraph of its own, beneath what the alert tells: "عرض اليوم! / وفّر 120 جنيها على اشتراك … / https://…". */
const isAdvert = (paragraph: string): boolean => /https?:\/\/|www\.|[%٪!！]/u.test(paragraph) && ADVERT.test(paragraph) && !NO_ADVERT.test(paragraph.replace(/(?:https?:\/\/|www\.)\S+/giu, ' '));
/** "Cash-In / https://…" below the advert: its heading and its link. */
const ITS_LINK = /^\s*(?:[\p{L}\p{M}\p{N}&'’.!-]+[ \t]+){0,4}(?:[\p{L}\p{M}\p{N}&'’.!-]+\s+)?(?:https?:\/\/|www\.)\S+\s*$/iu;
/** Each letter's place is kept, and the lines stay lines. */
const blanked = (text: string): string => text.replace(/[^\n]/gu, (sign) => ' '.repeat(sign.length));

/**
 * The alert without the sentences that speak of payments in general, each other letter at its own place: "Your available
 * balance may not include pending transactions.", "Las compras pendientes no se incluyen en el saldo." Only a sentence of
 * its own behind the first figure, with no figure in it, and never one that says "this payment".
 */
export function withoutGeneralNotes(original: string): string {
  const known = lately.find(({ told }) => told === original);
  if (known) return known.text;
  const text = notesBlanked(original);
  lately = [{ told: original, text }, ...lately.slice(0, 3)];
  return text;
}
/** A code that stands alone in its line, above or below "Do not share it": the message is about that code. */
const LONE_CODE = /(?:^|\n|[.!?:]\s)\s*\p{Nd}{3,4}[\s-]?\p{Nd}{0,4}\s*(?=$|\n|[.!?](?:\s|$))/u;
/** A sentence that speaks of payments in general, or of nothing the payment `above` depends on. */
function isGeneral(sentence: string, above: string, holdsCode: boolean, lapses: boolean): boolean {
  if (isStandingNote(sentence, above)) return !holdsCode;
  const menu = sentence.replace(MENU_CODE, ' ');
  if (NOTE_WITH_FIGURES.test(menu)) return false;
  return HOW_THEY_ARE_DEALT_WITH.test(sentence) || IF_IT_WAS_YOU.test(sentence) || (A_SECRET.test(sentence) && KEPT_SECRET.test(sentence)) ||
    (menu !== sentence && !DIAL_TO_ACT.test(menu) && !(lapses && TO_FETCH_IT.test(menu))) ||
    (MANY_THAT_WAIT.test(sentence) && ABOUT_THE_BALANCE.test(sentence.replace(MANY_THAT_WAIT, ' ')) && !OF_THIS_ONE.test(sentence));
}
/** The guards of one message ask one after the other for the same text. */
let lately: { told: string; text: string }[] = [];

function notesBlanked(original: string): string {
  const figure = original.search(/\p{Nd}/u);
  if (figure < 0 || !NEXT_SENTENCE.test(original.slice(figure))) return original;
  let from = 0, seen = false, source = original;
  if (/\n[^\S\n]*\n/u.test(original)) {
    let offered = false;
    for (const part of original.split(/(\n[^\S\n]*\n\s*)/u)) {
      const advert: boolean = seen && (isAdvert(part) || (offered && ITS_LINK.test(part) && !NO_ADVERT.test(part.replace(/(?:https?:\/\/|www\.)\S+/giu, ' '))));
      if (/\S/u.test(part)) offered = advert;
      if (advert) source = source.slice(0, from) + blanked(part) + source.slice(from + part.length);
      seen ||= /\p{Nd}/u.test(part);
      from += part.length;
    }
  }
  from = 0; seen = false;
  const holdsCode = LONE_CODE.test(source); const lapses = LAPSES.test(source);
  let text = source;
  for (const sentence of sentencesOf(source).flatMap((part) => part.split(NOTE_BORDERS))) {
    const to = from + sentence.length;
    if (seen && isGeneral(sentence, original.slice(0, from), holdsCode, lapses)) text = text.slice(0, from) + blanked(sentence) + text.slice(to);
    seen ||= /\p{Nd}/u.test(sentence);
    from = to;
  }
  return text;
}

/** …and without the line for somebody who did not do it: "If you don't recognise this, freeze your card in the app." */
export function withoutNotYou(source: string): string {
  const figure = source.search(/\p{Nd}/u);
  if (figure < 0 || !NEXT_SENTENCE.test(source.slice(figure))) return source;
  let from = 0, seen = false, text = source;
  for (const sentence of sentencesOf(source).flatMap((part) => part.split(NOTE_BORDERS))) {
    const to = from + sentence.length;
    if (seen && tellsWhomToCall(sentence)) text = text.slice(0, from) + blanked(sentence) + text.slice(to);
    seen ||= /\p{Nd}/u.test(sentence);
    from = to;
  }
  return text;
}

/**
 * What became of the payment whose amount stands at `span`, when the alert says so anywhere around it. An unknown word in
 * a status field is a question.
 */
export function statedOutcome(told: string, span: { start: number; end: number } | undefined): StatedOutcome | null {
  if (!span) return null;
  const source = withoutGeneralNotes(told);
  const outcome = around(source, span);
  if (!outcome) return null;
  const [lead, tail] = [fold(source.slice(0, span.start)), fold(source.slice(span.end))];
  if (HAS_LEFT.test(`${sentencesOf(lead).pop() ?? ''} ${sentencesOf(tail)[0] ?? ''}`) &&
    (outcome === 'waiting' || (outcome === 'refused' ? WILL_COME_BACK : CAME_BACK_TO).test(tail))) return null;
  if (outcome !== 'returned') return outcome;
  const kinds = [...lead.matchAll(HAD_COME_IN_OR_GONE_OUT)];
  // "PoS Purchase REFUNDED": the last word is the statement itself, and the purchase stands in front of it.
  while (kinds.length > 1 && /refund|استرداد/iu.test(kinds[kinds.length - 1][0])) kinds.pop();
  const last = kinds[kinds.length - 1];
  return last?.[1] || last?.[2] ? null : outcome;
}

const NETWORKS_HOLD = /\*\s*(?:temp(?:orary)?\s+(?:auth(?:ori[sz]ation)?\s+)?hold|pending)(?!\p{L})|(?<!\p{L})pending\.uber\.com/iu;

function around(source: string, span: { start: number; end: number }): StatedOutcome | null {
  const lead = fold(source.slice(0, span.start)), dated = fold(source.slice(span.end)).replace(WHEN, ` ${DAY} `), tail = withoutDays(dated);

  // "UBER* PENDING", "GOOGLE *TEMPORARY HOLD", "UBR* PENDING.UBER.COM": the network's own sign of a hold. The charge comes later.
  if (NETWORKS_HOLD.test(tail) || NETWORKS_HOLD.test(lead)) return 'waiting';

  // A status field speaks for itself.
  const field = STATUS_FIELD.exec(tail) ?? STATUS_FIELD.exec(lead);
  const inField = field && (saidBy(field[1].trim(), 'whole') ?? (FINE.test(field[1]) ? null : 'waiting'));
  if (inField) return inField;

  // In front: the amount's own line, then the lines and sentences above it.
  if (ANY_OUTCOME.test(lead)) {
    const before = sentencesOf(lead), own = (before.pop() ?? '').trimStart();
    const inFront = saidBy(own, 'front');
    if (inFront && !(STARTED_ONLY.test(own) && DONE_AFTER_ALL.test(sentencesOf(tail)[0] ?? ''))) return inFront;
    for (const piece of before) {
      const text = piece.replace(/[.!:\s]+$/u, '').trim();
      if (!ANY_OUTCOME.test(text) || speaksOfAnother(text)) continue;
      const outcome = saidBy(text, 'whole') ?? saidBy(text, 'heading');
      if (outcome) return outcome;
    }
  }

  // Behind: the receipt's own sentence, piece by piece, then the next sentence or any line of its own.
  if (!ANY_OUTCOME.test(tail)) return null;
  const sentences = sentencesOf(dated);
  const shopsLine = sentences.findIndex((sentence) => sentence.startsWith('\n') && sentence.trim() !== '');
  let spoken = 0;
  for (const [index, sentence] of sentences.entries()) {
    const ownLine = sentence.startsWith('\n'), itsOwn = index === 0 || ownLine;
    if (!itsOwn && ONLY_FIELDS.test(sentence)) continue;
    if (!itsOwn) spoken += 1;
    if (spoken > 1 && !ownLine || /[?؟]\s*$/u.test(sentence)) continue;
    const pieces = sentence.split(NEXT_FIELD)[0].replace(/[.!;؛]+\s*$/u, '').split(/([,،|:]|(?<!\d)\/|\/(?!\d)|\s[-–—]\s?|[()])/u);
    for (let at = 0; at < pieces.length; at += 2) {
      if (at > 0 && !itsOwn) break;
      const rest = pieces.slice(at + 2).join(' ').trim(), next = rest || (sentences[index + 1] ?? '');
      if (rest && /[,،:]/u.test(pieces[at + 1])) {
        if (REFUND_OF_ITS_OWN.test(pieces[at]) || (/\b(?:refund|reversal)\s*$/iu.test(pieces[at]) && MONEY_FIRST.test(rest))) break;
        if (CONDITION_OF_THE_REST.test(pieces[at])) continue;
      }
      const itsName = (pieces[at - 1] === ':' && SHOPS_FIELD.test(pieces[at - 2])) || (index === shopsLine && at === 0 && RESERVED_SHOP.test(pieces[at]));
      const outcome = (itsName ? null : wholeStatement(pieces[at], next)) ??
        (itsOwn ? behindName(pieces[at], at > 0, pieces[at + 1] === ',' ? pieces[at + 2] ?? null : null) : null);
      if (outcome) return outcome;
    }
  }
  return null;
}

/** "… using card ending 1234 is being made", "… remains to be made", "… was allegedly made": under way, still to do, or only claimed. */
const NOT_DONE_YET = new RegExp(String.raw`\b(?:(?:is|are|was|were|be|been)\s+(?:still\s+|now\s+|currently\s+)?being|(?:(?:remains?|needs?|ha(?:s|ve|d)|is|are|was|were|yet|still|due|about|going)\s+)+to\s+be|` +
  String.raw`(?:is|are|was|were|(?:has|have)\s+been)\s+(?:allegedly|reportedly|supposedly|purportedly))\s+(?:made|completed|processed|posted|charged|debited|paid|sent|transferred|credited|refunded|settled|done)\b`, 'iu');
const DONE_ALREADY = /\b(?:made|paid|spent|charged|debited|deducted|withdrawn|sent|transferred|received|credited|refunded|used)\b/iu;
/** Whether the words around an amount say that the payment is still to be made, or only claim it. */
export const isYetToBeDone = (lead: string, tail: string): boolean => {
  const undone = NOT_DONE_YET.exec(tail);
  return !!undone && !DONE_ALREADY.test(lead) && !DONE_ALREADY.test(tail.slice(0, undone.index));
};
