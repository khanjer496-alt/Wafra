/**
 * Sentences about money that are not, or not surely, a finished payment: it did not go through, somebody asks for it,
 * it adds up last week, it is only announced. One list for all languages. Everything here can only hold a payment back;
 * nothing here adds one.
 */
import { ANSWER, GIVE_AWAY, KEEP_IT, NOT_YOU, SECRET } from '@/lib/alert-notes';
import { KEPT_SECRET } from '@/lib/stated-outcome';
import { waitsForReader } from '@/lib/world-alert-approval';
import { foldText } from '@/lib/world-fold';

export { NOT_YOU };

/**
 * "Not" in the ways a bank says that a payment did not happen. Languages that build it into the verb (Turkish "alınamadı",
 * Kazakh "өтпеді", Swahili "hayakufanikiwa", Armenian "չի կատարվել") are matched by the verb's own ending or head.
 * "Yılmaz", "Korkmaz" and "Sönmez" are surnames: only "yapılamaz" and its like refuse.
 */
const NOT = new RegExp([
  String.raw`(?<!\p{L})(?:not|cannot|never|unable|no\s+longer|(?:was|were|is|are|has|have|had|did|does|could|would|should|ca|wo|ai)n['’]?t|don['’]t)(?!\p{L})`,
  String.raw`(?<!\p{L})n(?:['’]\s?|e\s+)(?:\p{L}+\s+){1,3}?(?:pas|plus|jamais)(?!\p{L})|(?<!\p{L})pas\s+(?:été|pu|encore|abouti|passée?|validée?|acceptée?|autorisée?)(?!\p{L})`,
  String.raw`(?<!\p{L})no\s+(?:se\s+(?:ha|han|pudo|pudieron|realiz[óo]|complet[óo]|proces[óo]|concret[óo]|efectu[óo]|aprob[óo]|autoriz[óo]|logr[óo])|ha|han|hemos|fue|fueron|pudo|pudimos|est[áa]|est[áa]n|es|ser[áa]|pas[óo]|sali[óo]|procedi[óo]|(?:l[oa]s?\s+|te\s+l[oa]s?\s+)?(?:acept[óo]|cobr[óo]|retir[óo]|recogi[óo])|l[oa]s?\s+(?:ha|han)|(?:aprobad|autorizad|aceptad|completad|realizad|procesad|exitos)\p{L}+)(?!\p{L})`,
  String.raw`(?<!\p{L})n[ãa]o\s+(?:(?:[oa]s?\s+)?(?:aceitou|resgatou|retirou)|foi|foram|p[ôo]de|pode|pudemos|conseguimos|est[áa]|[ée]|ser[áa]|deu|passou|houve|(?:autorizad|aprovad|conclu[íi]d|realizad|efetuad|processad|aceit)\p{L}+)(?!\p{L})`,
  String.raw`(?<!\p{L})non\s+(?:(?:l[oaie]|l['’])\s*(?:ha|hanno)|[èe]['’]?|sono|ha|hanno|abbiamo|pu[òo]['’]?|possiamo|siamo|sar[àa]|(?:andat|riuscit|autorizzat|eseguit|completat|accettat|approvat)\p{L}+)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:nicht|niemals|kein(?:e|en|er)?\s+(?:zahlung|buchung|abbuchung|überweisung|belastung|deckung)|niet|nooit|nie|ikke|aldri|aldrig|inte|ej|icke|ekki|ei|eivät|emme|pole)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:nije|nisu|nismo|neće|není|neni|nebud[eu]|neby[lt]\p{L}*|nebol\p{L}*|nepro(?:b[ěe]h|š|s)\p{L}*|nepre(?:beh|š|s)\p{L}*|nepoda[řr]il\p{L}*|nelze|nemohl\p{L}*|nemožno|ni\s+(?:bil\p{L}*|uspel\p{L}*|uspešn\p{L}*|mogoče|izveden\p{L}*|odobren\p{L}*|šl[aoie]?|š[eé]l|prišl\p{L}*|sprejet\p{L}*|potrjen\p{L}*|dokončan\p{L}*|opravljen\p{L}*|zaključen\p{L}*|plačan\p{L}*|izvršen\p{L}*|avtoriziran\p{L}*))(?!\p{L})`,
  String.raw`(?<!\p{L})(?:nem|nu\s+(?:a|au|s-a|s-au|am|este|poate|putem)|n-a|nuk|neįvyko|nepavyko|nebuvo|neatlikt\p{L}*|nepatvirtin\p{L}*|netika|neizdev\p{L}*|neizpild\p{L}*)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:δεν|δε|μην?)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:de[ğg]il(?:dir)?|deyil(?:dir)?|(?!(?:ah|moh?am|muham|meh|ham|sam)m?[ae]d)\p{L}{2,}(?:m[ae]d[ıi]|m[ae]m[ıi]şt?[ıi]?r?|m[ae]yaca[kğ]|m[ae]yece[kğ]|[ae]m[ae]z))(?!\p{L})`,
  String.raw`(?<!\p{L})(?:не|ні|нельзя|невозможно|неможливо|невъзможно|няма|нема|није|нису|неће|жоқ|жок|эмес|емес|\p{L}{2,}(?:м[ае]|п[ае]|б[ае])(?:д[ыіи]|ган|ген|йт|йди)|\p{L}*гүй)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:emas|oshmadi|\p{L}{2,}(?:madi|magan|maydi|mändir))(?!\p{L})`,
  String.raw`(?<!\p{L})(?:لم|لن|ليست?|غير\s+(?:مكتمل|ناجح|مقبول|كاف)\p{L}*|ي?تعذ?ّ?ر|عدم\s+(?:كفاي\p{L}*|[إا]تمام|نجاح|قبول)|لا\s+يمكن|نشد|نشده|نگرفت|نپذیرفت|نمی\s?\u200c?\p{L}+|ناموفق|نہیں|نہ|نەکرا|نەبوو)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:לא|טרם)(?!\p{L})`,
  'नहीं|नही|नाही|छैन|भएन|হয়নি|হয়নি|যায়নি|যায়নি|ਨਹੀਂ|નથી|નહીં|ନାହିଁ|இல்லை|வில்லை|లేదు|కాలేద|ಇಲ್ಲ|ಆಗಿಲ್ಲ|ಲಿಲ್ಲ|ഇല്ല|ില്ല|නොවීය|නොවුණ|නොහැකි|නැත',
  // "Giao dich … khong qua": without its accents "không" is also written in names, so only where the sentence ends in it.
  String.raw`(?<!\p{L})khong\s+(?:qua|thanh\s+cong|duoc)(?!\p{L})(?=\s*(?:[.,;!)\n]|$|do\s|vi\s))|ไม่(?!ใช้บัตร|มีบัตร)|มิได้|ບໍ່|មិន|ពុំ|(?<!\p{L})(?:không|chưa|chua|tidak|belum|(?<!-)tak(?!\s+(?:vir|op|in|by|te|van)(?!\p{L}))|hindi)(?!\p{L})`,
  String.raw`未(?:能|被|成|通|完|获|獲|入|支|扣|到)|没有|沒有|没能|沒能|无法|無法|不(?:成功|能|足|可|予)|ませんでした|なかった|できませ|できな|않았|않습|않은|못했|못하|안\s?되|안\s?됐|불가`,
  String.raw`(?<!\p{L})(?:haya(?:ku|ja)\p{L}+|hai(?:ku|ja|wez)\p{L}+|haku\p{L}{3,}|hazi(?:ku|ja)\p{L}+|hatu(?:ku|we)\p{L}+|bata\s+yi|ma\s?aha|lama\s+\p{L}+)(?!\p{L})|አል\p{L}{2,}ም|አይ\p{L}{2,}ም`,
  String.raw`(?<!\p{L})(?:ვერ|არ)(?!\p{L})|(?<!\p{L})չ\p{L}{2,}`,
].join('|'), 'giu');

/**
 * "Not" that speaks of the reader or of what the reader should do: "Not you?", "you did not make", "do not share", "ce n'est pas
 * vous", "no fuiste tú", "nicht Sie", "не вы", "ليس أنت". Tested right around the word.
 */
const NOT_ABOUT_IT = new RegExp([
  String.raw`(?:not|n['’]?t|never)\s+(?:be\s+)?(?:\p{L}+ly\s+)?(?:you|u|your|yours|yourself|me|done\s+by|made\s+by|by\s+you|initiated|recogni[sz]\p{L}*|make|made\s+(?:this|the|it)|authori[sz]e|initiate|perform|request|attempt|do|share\p{L}*|disclose\p{L}*|reveal|give|send\s+(?:us|your)|tell|repl\p{L}+|respond|click|open|call|ask|contact|need\p{L}*|required?|worry|forget|miss|let|use|provide|enter|hesitate|present|responsible|liable|includ\p{L}+|incl|affect|guarantee|an?|yet\s+(?:registered|activated)|reversible|refundable|be\s+(?:revers|cancel|refund|undo|recall|chang)\p{L}*|(?:revers|cancel|refund|undo|recall)\p{L}*)(?!\p{L})`,
  String.raw`(?:you|u)\s+(?:(?:did|do|have|had|were|are|was)\s?(?:n['’]?t|not)|never)(?!\p{L})`,
  String.raw`n['’](?:êtes|es|avez|as|étiez)\s|n['’]est\s+pas\s+(?:vous|toi|de\s+votre)|pas\s+(?:vous|toi)(?!\p{L})|(?<!\p{L})ne\s+(?:reconn|partag|communiqu|divulgu|r[ée]pond|cliqu|donn|transmett|vous\s+demand|sera\s+jamais\s+demand)`,
  String.raw`no\s+(?:ha\s+sido|fue|es)\s+(?:usted|t[úu]|ud|vos)(?!\p{L})|n[ãa]o\s+foi\s+(?:voc[êe]|tu)(?!\p{L})|non\s+(?:è|e['’]?|sono|sei|siete)\s+(?:stat\p{L}+\s+)?(?:tu|lei|voi)(?!\p{L})`,
  String.raw`nicht\s+(?:sie|du|von\s+(?:ihnen|dir)|selbst|erkannt|weiter|antworten|an\s+dritte)(?!\p{L})|(?:waren|warst|haben|hast|kennen|kennst|erkennen|erkennst)\s+(?:sie|du)\s+(?:\p{L}+\s+){0,3}nicht|niet\s+(?:jij|u|door\s+(?:jou|u)|zelf|herken)|(?:ikke|inte|ej)\s+(?:deg|dig|du|av\s+d[ei]g|selv|själv|gjort\s+av)(?!\p{L})`,
  String.raw`(?:nie|nije|nisi|niste)\s+(?:ty|ti|pan|pani|rozpozna|udost[ęe]pnia|odpowiada|podawa|przekazuj|prepozna|vi)|nem\s+(?:ön|te)(?!\p{L})|nu\s+(?:ați|ati|ai|e[șs]ti|r[ăa]spunde|divulga|recunoa)`,
  String.raw`не\s+(?:вы|ты|ви|ти|сообща|передав|называ|говор|отвеча|соверша|повідомля|передава|споделя|разпозна|ваш|твоя|твой)|δεν\s+(?:το\s+)?(?:αναγνωρ|εσείς|εσύ|κάνατε|έκανες|πραγματοποιήσατε)|(?:μην?)\s+(?:κοινοπ|μοιρ|δίν|απαντ)`,
  String.raw`(?:لم|لست|ليس)\s+(?:تقم|تقوم\p{L}*|أنت|انت|تكن|تطلب|تنفذ|تجر)|לא\s+ביצעת|אם\s+לא|לא\s+(?:אתה|את|אני|זיהית|מזהה)|(?:ไม่)(?:ได้(?:ทำ|เป็น)|ใช่(?:คุณ|ท่าน)|ควร|รู้จัก)|không\s+(?:phải|chia\s+sẻ|cung\s+cấp|thực\s+hiện\s+giao)|(?:tidak|tak)\s+(?:melakukan|mengenal|membagikan|kongsi|anda)`,
  '本人(?:以外|で(?:は)?な)|心当たり|身に覚え|본인이\\s?아|요청하지\\s?않',
  // "No fee": what the payment did not cost.
  String.raw`(?:کوئی\s+)?(?:فیس|چارج\p{L}*)\s+نہیں|(?:कोई\s+)?(?:शुल्क|फ़?ीस|चार्ज)\s+(?:नहीं|नाही|छैन)|(?:কোনো\s+)?(?:ফি|চার্জ)\s+(?:নেই|লাগেনি|হয়নি)|கட்டணம்\s+இல்லை|ไม่(?:มี|คิด)ค่า(?:ธรรมเนียม|บริการ)|không\s+(?:mất|tính|thu)\s+phí|(?:tidak|tak)\s+(?:ada|dikenakan|dikenai)\s+(?:biaya|caj|fi)|(?:没有|沒有)手[续續][费費]|수수료(?:가|는)?\s?(?:없|안)|ללא\s+עמלה|(?:kein(?:e|er)?|geen|ingen|brak|bez)\s+(?:gebühr\p{L}*|kosten|avgift\p{L}*|gebyr\p{L}*|opłat\p{L}*|poplatk\p{L}*)`,
].join('|'), 'iu');
/** The bank never asks for the code, "do not share", "do not reply": advice, whatever noun it names. */
const ADVICE = /(?<!\p{L})(?:otp|pin|cvv|cvc|password|passcode|parol\p{L}*|пароль|код[аыу]?|passwort|kennwort|mot\s+de\s+passe|contrase\p{L}+|clave|senha|codice|hasł\p{L}+|kod\p{L}{0,2}|reply|respond|repondre|répondre|responder|antworten|rispondere|share|partager|compart\p{L}+|weitergeben)(?!\p{L})|رمز|كلمة|密码|密碼|暗証|비밀번호|รหัส/iu;
/** "456,00 kr. er tilbageført", "Rs. 450 spent": the point of a short word ends no sentence. */
export const SENTENCE_ENDS = /[.!?؟;](?=\s|$)(?!(?<=(?<!\p{L})(?:kr|rs|tk|rp|sh|ksh|руб|р|г|грн|лв|дин|ден|din|nr|no|tel|ref|st|ltd|inc|acc?t?|dvs|dnvs|uds?|vds?|sra?|sig|kto|inkl|incl|zzgl|bzw|ca|tj|tzn|np|godz)\.)\s+[\p{Ll}\p{Nd}])(?!(?<=(?<![\d.,\p{Sc}]|\p{Sc}\s)\d{1,2}\.\s?(?:0?[1-9]|1[0-2])\.(?:\s?\d{2,4}\.)?)\s+\p{Ll})|[。！？；।॥။።។\n]|[۔։](?!\p{Nd})/giu;
/** The sentence around a place in the text, with the mark that ends it. */
export const sentenceAround = (source: string, place: number): { from: number; to: number } => {
  let from = 0; let to = source.length;
  for (const end of source.matchAll(SENTENCE_ENDS)) {
    const after = end.index! + end[0].length;
    if (after <= place) from = after; else { to = after; break; }
  }
  return { from, to };
};

/** "Tom hasn't claimed it yet", "Max hat sie noch nicht angenommen", "Juan no los aceptó": the money sent has not reached anybody. */
const TAKEN_UP = new RegExp([
  String.raw`(?<!\p{L})(?:accepted|claimed|collected|redeemed|deposited\s+it|picked\s+(?:it|them)\s+up|angenommen|akzeptiert|abgeholt|eingel[öo]st|acept[óo]|aceptad[oa]s?|cobr[óo]|cobrad[oa]s?|retir[óo]|retirad[oa]s?|aceitou|aceit[oa]s?|aceitad[oa]s?|resgatou|accept[ée]e?s?|r[ée]cup[ée]r[ée]e?s?|encaiss[ée]e?s?)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:accettat[oaie]|accett[òo]|riscoss[oaie]|ritirat[oaie]|geaccepteerd|aangenomen|opgehaald|odebra[łl]\p{L}*|przyj[ąęa][łl]\p{L}*|zaakceptowa[łl]\p{L}*|accepterat|h[äa]mtat|akseptert|accepteret|modtaget|mottatt|hentet|hyv[äa]ksynyt|lunastanut|p[řr]ijal\p{L}*|vyzvedl\p{L}*|prevzal\p{L}*|elfogadta|[áa]tvette|acceptat\p{L}*|ridicat\p{L}*)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:принял\p{L}*|получил\p{L}*|забрал\p{L}*|прийня[вл]\p{L}*|отрима[вл]\p{L}*|приел\p{L}*|kabul\s+et\p{L}*|αποδέχ\p{L}+|αποδέχτηκε|παρέλαβ\p{L}*)(?!\p{L})`,
].join('|'), 'iu');
/** "This purchase does not earn bonus points", "It does not count towards your limit": something else about a payment that was made. */
const BESIDE_THE_POINT = /(?:not|n['’]?t)\s+(?:earn|qualify|count|affect|include|change|require|incur|attract)(?!\p{L})/iu;

/** Meanings of the reader's vocabulary (world-alert-reader.ts) that name or tell a payment. */
const PAYMENT = 'zZpntdhcaVsrbuqyijF';
/**
 * "The transaction did not push through", "Transakcja nie doszła do skutku", "செலுத்துதல் நடக்கவில்லை": the sentence with the
 * amount, or one that opens with the payment, says "not". Questions, conditions, advice and "not you" are not that.
 * `says(meanings, from, to)`: whether a word with one of those meanings stands there. `judged(place)`: the vocabulary knows this "not".
 */
export const saysNotDone = (
  source: string, amount: { start: number; end: number }, says: (meanings: string, from: number, to: number) => boolean, judged: (place: number) => boolean,
): boolean => {
  NOT.lastIndex = 0;
  for (let match = NOT.exec(source); match; match = NOT.exec(source)) {
    if (judged(match.index)) continue;
    const { from, to } = sentenceAround(source, match.index);
    const sentence = source.slice(from, to);
    if (/[?？؟]\s*$/.test(sentence) || says('I', from, to) || NOT_ABOUT_IT.test(source.slice(Math.max(from, match.index - 14), Math.min(to, match.index + match[0].length + 26)))) continue;
    const own = amount.start < to && amount.end > from;
    if (BESIDE_THE_POINT.test(source.slice(match.index, to))) continue;
    if (!own && from > amount.end && TAKEN_UP.test(sentence)) return true;
    if (own ? says('O', match.index - 24, to) : (!says(PAYMENT, from, from + 32) && !/^\s*(?:(?:sorry|unfortunately),?\s+)?(?:it|this|that)\s/iu.test(sentence)) || ADVICE.test(sentence)) continue;
    // "NOT JUST COFFEE", "Nie": a shop's name is printed large, and the text around it small.
    if (/^\p{Lu}/u.test(match[0]) && match.index > from + 2 && /\p{Ll}{3}/u.test(sentence) && (match[0].length < 3 || /^\p{Lu}+$/u.test(match[0]))) continue;
    return true;
  }
  return false;
};

/** "Is this you?", "Waren Sie das?", "¿Fuiste vos?": the bank asks whether the payment is the reader's. */
const WAS_IT_YOU = new RegExp([
  String.raw`(?<!\p{L})(?:(?:was|is)\s+(?:this|that|it)\s+(?:really\s+)?you|did\s+you\s+(?:just\s+)?(?:make|try|attempt|authori[sz]e|use|approve|do|spend|pay|send)|do\s+you\s+recogni[sz]e|have\s+you\s+(?:just\s+)?(?:made|used|authori[sz]ed))(?!\p{L})`,
  String.raw`(?<!\p{L})(?:(?:waren|sind)\s+sie\s+(?:das|es)|warst\s+du\s+(?:das|es)|haben\s+sie\s+(?:diese|das|gerade)|(?:er)?kenn(?:en\s+sie|st\s+du)|(?:was|ben|bent)\s+(?:jij|je|u)\s+(?:dit|dat|het)|herken(?:t|n)?\s+(?:je|u|jij)|heb(?:t)?\s+(?:je|u|jij)\s+(?:dit|deze))(?!\p{L})`,
  String.raw`(?<!\p{L})(?:est-ce\s+(?:bien\s+)?vous|c['’]?\s?[ée]tait\s+(?:bien\s+)?vous|[êe]tes[-\s]vous\s+[àa]\s+l|avez-vous\s|reconnaissez-vous|(?:fuiste|fue|eres|es|has\s+sido|ha\s+sido)\s+(?:t[úu]|usted|vos)|(?:la\s+|lo\s+)?reconoces?|(?:realiz|hic|autoriz|pag|compr|us)[aoi]?(?:s?te|ste)|ha[s]?\s+(?:hecho|realizado|pagado|comprado|autorizado|usado|gastado|enviado))(?!\p{L})`,
  String.raw`(?<!\p{L})(?:(?:sei|eri)\s+(?:stat[oa]\s+)?tu|[èe]\s+stat[oa]\s+lei|(?:la\s+|lo\s+)?riconosc[ie]|hai\s+(?:effettuato|fatto|autorizzato)|(?:foi|foste|[ée])\s+(?:voc[êe]|tu)|(?:voc[êe]\s+)?reconhece|voc[êe]\s+fez)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:(?:var|er|är)\s+(?:det|dette|detta)\s+(?:du|deg|dig)|har\s+du\s+(?:gjort|brukt|godkänt|foretaget)|olitko\s+(?:se\s+)?sinä|teitkö|tunnistatko|(?:czy\s+)?to\s+(?:ty|pan|pani)|rozpoznajesz|(?:jste|byl[aiy]?\s+jste|ste)\s+to\s+vy|pozn[áa]v[áa]te|(?:ön|te)\s+volt\p{L}*|ai\s+fost\s+tu|recunoa[șs]te[țt]i|recuno[șs]ti)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:siz\s+mi(?:siniz|ydiniz)?|size\s+mi\s+ait|это\s+(?:были\s+)?вы|вы\s+(?:совершал|оплачивал)\p{L}*|це\s+(?:були\s+)?ви|εσείς|εσύ|αναγνωρίζετε|apakah\s+(?:ini\s+)?anda|adakah\s+(?:ini\s+)?anda|có\s+phải\s+(?:là\s+)?(?:bạn|quý\s+khách)|(?:bạn|quý\s+khách)\s+(?:có\s+)?(?:vừa|đã|thực\s+hiện|thanh\s+toán|phải)|je,?\s+ni\s+wewe)(?!\p{L})`,
  String.raw`(?<!\p{L})هل\s+(?:هذا\s+[أا]نت|[أا]نت|قمت|كنت|[أا]جريت|تعرف|(?:هذه|هذا)\s+(?:ال)?(?:عملي|معامل|شراء|دفع|حرك)\p{L}*\s+(?:لك|منك|تخصك|تعود))|זה\s+(?:אתה|את)|האם\s+ביצעת|क्या\s+(?:यह\s+)?आप|(?:您|你)?本人(?:操作|交易|消[费費])?[吗嗎]|是否(?:为|為)?(?:您|你)?本人|ご本人|본인(?:이|의)?\s?(?:맞|거래)|ใช่(?:คุณ|หรือไม่|ไหม|มั้ย)|คุณ(?:เป็นผู้)?ทำรายการ`,
].join('|'), 'iu');
const NOT_IN_IT = /(?<!\p{L})(?:not|no|non|nicht|kein\p{L}{0,2}|não|nao|nie|не|ne|inte|ikke|niet|geen|ei|en(?=\s+(?:ole|tunnista|tehnyt|tehny|hyv[äa]ks\p{L}+|maksanut|ostanut|k[äa]ytt[äa]nyt|tied[äa])(?!\p{L}))|değil|nem|δεν|לא|ليس|لم|لست|không|bukan|tidak|ne(?:byl|bol|jst|poznáv|rozpozn|proved|prov[áa]d|urob|realizov)\p{L}*|ni(?:ste|si|je)|nu(?=\s+(?:ai|a[țt]i|e[șs]ti|sunte\p{L}*|recuno\p{L}*|dvs|tu)(?!\p{L}))|neat\p{L}+|nav|nebij\p{L}*|nebuvo\p{L}*)(?!\p{L})|n['’]t(?!\p{L})|[不没沒非]|아니|아닌|ไม่|नहीं/iu;
/** Every "not" in a message, whatever it speaks of. */
export const notsIn = (source: string): { start: number; end: number }[] => { NOT.lastIndex = 0; return [...source.matchAll(NOT)].map((word) => ({ start: word.index, end: word.index + word[0].length })); };
/** "ใช่หรือไม่": the Thai "or not" that makes a question of any sentence says nothing against it. */
/** …and so does the last word of "Bạn có vừa thanh toán … không?". In Portuguese "no" stands before a place: "Fez uma compra no CONTINENTE?" */
const IN_THE = /(?<!\p{L})[Nn]o(?=\s+(?:\p{Lu}[\p{L}\p{M}]|valor|dia|cart[ãa]o|site|app|d[ée]bito|cr[ée]dito|montante|estabelecimento))/gu;
export const saysNot = (text: string): boolean => NOT_IN_IT.test(text.replace(/หรือ(?:ไม่|เปล่า)|(?:ph[ảa]i\s+)?kh[ôo]ng\s*$/giu, '').replace(IN_THE, ''));
/** "Reply YES or NO", "Responda SI o NO": what the bank is told decides whether the payment is made. */
const YES_OR_NO = /(?<!\p{L})(?:yes|y|s[íi]|oui|ja|tak|sim|да|так|evet|ναι|نعم|כן)["'”»]?\s*(?:or|o|ou|oder|of|eller|lub|или|або|veya|ή|أو|או|\/)\s*["'“«]?(?:no|n|non|nein|nee|nej|nei|nie|não|нет|ні|hayır|όχι|لا|לא)(?!\p{L})/iu;
/**
 * The bank asks before it tells ("Is this you? £45.60 at Amazon"), or afterwards whether it was the reader. "Not you?",
 * "Need help?" and "¿Quieres aplazarlo?" behind a payment are no such question.
 */
/** "Jos tunnistat maksun, vastaa …", "If this was you, reply YES": the bank waits for the reader's word before it lets the payment through. */
const IF_YOU_KNOW_IT = new RegExp([
  String.raw`(?<!\p{L})(?:if\s+(?:you\s+(?:(?:do\s+)?recogni[sz]e|(?:have\s+)?(?:made|authori[sz]ed|attempted|initiated|approve))|(?:this|it|that)\s+(?:was|is)\s+you)|jos\s+(?:tunnistat|teit|olet\s+teh)|(?:om|hvis)\s+(?:du\s+(?:(?:kender|kjenner|k[äa]nner)\s+(?:igen|igjen|du)|gjenkjenner|genkender|har\s+gjort|gjorde)|det\s+(?:var|er|[äa]r)\s+(?:du|dig|deg))|(?:wenn|falls)\s+(?:sie|du)\s+(?:das\s+waren|das\s+warst|diese)|als\s+(?:u|je|jij)\s+(?:dit|deze)|si\s+(?:vous\s+(?:reconnaissez|[êe]tes)|(?:lo\s+|la\s+)?reconoce[s]?|fuiste|fue\s+usted|t[úu]\s+hiciste)|se\s+(?:(?:lo\s+|la\s+)?riconosc[ie]|sei\s+stat[oa]|(?:voc[êe]\s+)?reconhece|foi\s+voc[êe])|je[śs]li\s+(?:to\s+(?:ty|pan)|rozpozna\p{L}*)|pokud\s+(?:jste\s+to|transakci|platbu)|ak\s+(?:ste\s+to|transakciu|platbu)|dac[ăa]\s+(?:recuno\p{L}*|ai\s+f[ăa]cut|dumneavoastr[ăa])|если\s+(?:это\s+(?:были\s+)?вы|вы\s+(?:соверш|подтвер)\p{L}*)|якщо\s+(?:це\s+(?:були\s+)?ви|ви\s+(?:здійсн|підтв)\p{L}*)|jika\s+(?:anda\s+)?(?:mengenali|melakukan|benar)|n[ếe]u\s+(?:đ[úu]ng|quý\s+khách\s+(?:thực\s+hiện|đã)))(?!\p{L})[^\n?]{0,70}?(?<!\p{L})${ANSWER}(?!\p{L})`,
  String.raw`(?:如|若)(?:果)?(?:为|為|是|系|係)?(?:您|你)?本人[^\n。]{0,20}(?:回[复覆復]|回传)|ご本人[^\n。]{0,20}(?:返信|ご回答)|본인[^\n.]{0,20}(?:회신|답장|답변)|[إا]ذا\s+(?:كنت|قمت)[^\n؟]{0,50}(?:[أا]رسل|رد|[أا]جب)(?!\p{L})|אם\s+(?:ביצעת|זה\s+את)[^\n?]{0,50}(?:השב|השיבו|שלח)`,
].join('|'), 'iu');
/** "Did you pay? We confirm your purchase of ¤": the question is the writer's own, and the next sentence answers it. */
const ANSWERED = /^[?？؟\s]*(?:we\s+(?:hereby\s+|can\s+)?confirm|this\s+is\s+to\s+confirm|yes[,:]|نؤكد)(?!\p{L})/iu;
export const asksWhetherYou = (source: string, amount: { start: number; end: number }): boolean => {
  if (YES_OR_NO.test(source) || IF_YOU_KNOW_IT.test(source)) return true;
  for (const mark of source.matchAll(/\p{Script=Greek}/u.test(source) ? /[?？؟;](?=\s|$)/gu : /[?？؟](?=\s|$|\p{Lo})|か(?=[。\s]|$)/gu)) {
    const { from } = sentenceAround(source, mark.index!);
    const question = source.slice(from, mark.index!);
    if (saysNot(question) || /https?:\S*$|www\.\S*$/i.test(question) || (mark.index! < amount.start && ANSWERED.test(source.slice(mark.index!)))) continue;
    // "Paid ? 450.00 to Ramesh": the sign of the money, in letters the phone did not have.
    if (mark.index! < amount.start ? WAS_IT_YOU.test(question) || (/\S$/.test(question) && question.trim().split(/\s+/).length > 1) : WAS_IT_YOU.test(question)) return true;
  }
  return false;
};

/** What stands in front of a payment nobody is sure of: "whether", "ob", "czy", "дали", "apakah", and "if" behind a word for checking, asking or telling. */
const UNSURE_AHEAD = new RegExp(String.raw`(?<!\p{L})(?:${[
  String.raw`whether|ob|hvort|huruvida|hvorvidt|czy|zda(?:li)?|da\sli|je(?:su|ste|smo)?\sli|дали|да\sли|је\sли|\p{L}+\sли|apakah|adakah|sama\sada|האם|(?:مما|عما|ما|فيما|هل|كه)\s(?:اذا|ايا|كيا)|ايا|هل|արդյոք|कि\sक्या`,
  String.raw`(?:(?:double-?)?check(?:ing)?|confirm(?:ing)?|verify(?:ing)?|see|tell|know|notify|advise|ask(?:ing)?|wonder(?:ing)?|sure|find\sout)\s(?:\p{L}+\s){0,2}if`,
  String.raw`(?:controleer|check|bevestig|weten|meld|nagaan|kijk|zien|kontroleer|kyk|weet)\s(?:\p{L}+\s){0,2}of`,
  String.raw`(?:verifi\p{L}*|confirm\p{L}*|dites|dis|indiqu\p{L}*|signal\p{L}*|savoir|assur\p{L}*|control\p{L}*|comprueb\p{L}*|comprob\p{L}*|comprov\p{L}*|revis\p{L}*|diga\p{L}*|dinos|avis\p{L}*|saber|asegur\p{L}*|consult\p{L}*)(?:-\p{L}+)?\s(?:\p{L}+\s){0,3}s(?:i|['’]\p{L}+)`,
  String.raw`(?:verifi\p{L}*|confir\p{L}*|confer\p{L}*|indiqu\p{L}*|indic\p{L}*|diga\p{L}*|avis\p{L}*|saber|certifi\p{L}*|consult\p{L}*|cheque|controll\p{L}*|dica|dicci|sapere|comunic\p{L}*|comprob\p{L}*)\s(?:\p{L}+\s){0,3}se`,
  String.raw`(?:kontroll?er\p{L}*|kolla|bekrafta|meddela|efter|veta|sjekk|bekreft|beskjed|tjek|bekr(?:ae|æ)ft|vite|vide|besked)\s?,?\s(?:\p{L}+\s){0,2}om`,
  String.raw`(?:tarkista\p{L}*|varmista\p{L}*|vahvista\p{L}*|kerro\p{L}*|ilmoita\p{L}*)\s?,?\s?(?:\p{L}+\s){0,2}\p{L}{2,}ko`,
  String.raw`(?:kontrolli\p{L}*|kinnita\p{L}*|teata\p{L}*)\s?,?\s?(?:\p{L}+\s){0,2}kas|(?:parbaud\p{L}*|apstiprin\p{L}*|pazino\p{L}*)\s?,?\s?(?:\p{L}+\s){0,2}vai|(?:patikrin\p{L}*|patvirtin\p{L}*|pranes\p{L}*)\s?,?\s?(?:\p{L}+\s){0,2}ar`,
  String.raw`(?:over\p{L}*|skontroluj\p{L}*|potvrd\p{L}*|oznam\p{L}*)\s?,?\s?(?:\p{L}+\s){0,2}ci|(?:preveri\p{L}*|potrdi\p{L}*|sporoci\p{L}*)\s?,?\s?(?:\p{L}+\s){0,2}ali|(?:перевір\p{L}*|підтверд\p{L}*|повідом\p{L}*|вкаж\p{L}*)\s?,?\s?(?:\p{L}+\s){0,2}чи|(?:праверц\p{L}*|пацвердз\p{L}*)\s?,?\s?(?:\p{L}+\s){0,2}ці`,
  String.raw`(?:verific\p{L}*|confirm\p{L}*|comunic\p{L}*|spun\p{L}*|anunt\p{L}*|asigur\p{L}*)\s?,?\s?(?:\p{L}+\s){0,3}daca|(?:ελεγξ\p{L}*|ελεγχ\p{L}*|επιβεβαι\p{L}*|ενημερωσ\p{L}*|πειτε|πες)\s(?:\p{L}+\s){0,3}(?:αν|εαν)|(?:kontrollo\p{L}*|verifiko\p{L}*|konfirmo\p{L}*)\s(?:\p{L}+\s){0,3}nese|hogy\s(?:\p{L}+\s){0,3}\p{L}+-e`,
  String.raw`(?:בדקו|בדוק|ודאו?|אשרו?)\s(?:\p{L}+\s){0,2}אם|(?:kiem\stra|xac\snhan|biet)\s(?:\p{L}+\s){0,3}(?:xem|lieu)|(?:pakisuri|suriin|tingnan|kumpirmahin|ipaalam)\s(?:\p{L}+\s){0,3}kung|(?:angalia|thibitisha|hakikisha|tujulishe)\s(?:\p{L}+\s){0,2}(?:kama|ikiwa|iwapo)|(?:შეამოწმეთ|დაადასტურეთ)\s?,?\s?(?:\p{L}+\s){0,3}თუ`,
].join('|')})(?!\p{L})`, 'u');
/** …and behind it, where the verb stands last: "ulaşıp ulaşmadığını", "是否已到账", "かどうか", "완료되었는지", "হয়েছে কি না". */
const UNSURE_BEHIND = new RegExp([
  String.raw`(?<!\p{L})(\p{L}{2,})[iu]p-?\s?\1\p{L}{0,3}m[ae][dz]\p{L}+|(?<!\p{L})(?:van|\p{L}+(?:t|ik|[aeo]k))-e(?![\p{L}-])|(?:gan|magan|kan|qan)\p{L}*ligini\s?(?:tekshir|tasdiq)|(?:ғанын|генін|қанын|кенін)\s?(?:тексер|раста)|(?:ганын|генин|канын|кенин)\s?(?:текшер|ыраста)|эсэхийг`,
  String.raw`是否|かどうか|[었았했됐였한된]는지|(?:여부|인지)를?\s?(?:확인|알려)|หรือ(?:ไม่|ยัง|เปล่า)|ຫຼືບໍ່|ຫລືບໍ່|ឬ(?:នៅ|អត់|ទេ)|သလား`,
  String.raw`या\sनहीं|(?:की|कि)\sनाह[ीि]|कि\sछैन|কি\s?না(?!\p{L})|يا\sنهيں|என்பதை\p{M}*[\p{L}\p{M}]*\s?(?:சரிபார்|உறுதி)|లేదో|ಎಂದು\sಪರಿಶೀಲಿಸಿ|ഉണ്ടോ\sഎന്ന|કે\sનહીં|ਜਾਂ\sਨਹੀਂ|(?:මද|වද|ද)\s?(?:යන්න|කියා)`,
  String.raw`(?<!\p{L})(?:hay\schua|hay\skhong|chua|atau\s(?:tidak|belum))\s*[.!?]?\s*$|(?:መሆኑን|ሱን|ቱን)\s?ያረጋግጡ`,
].join('|'), 'u');
/** "Please check whether your transfer of ¤ was received", "请确认您…转账¤是否已到账": the writer does not know that it happened. */
export const wonders = (source: string, amount: { start: number; end: number }): boolean => {
  const { from, to } = sentenceAround(source, amount.start);
  return UNSURE_AHEAD.test(`${foldText(source.slice(from, amount.start))} `) || UNSURE_BEHIND.test(foldText(source.slice(amount.end, Math.max(to, amount.end))));
};

/**
 * How a sentence opens that tells of a case and of nothing that happened, in folded letters. Behind a word that means something else in the next
 * country ("Si" is a title in Manila, "Om" a name in Delhi, "als" also "when") stand the words that follow it, or the countries it is read in.
 */
const A_CASE = (words: readonly string[]): RegExp => new RegExp(String.raw`^[^\p{L}\p{N}]*(?:(?:[^\s,:!]+\s){0,6}[^\s,:!]+\s?(?:[,:!]|[-–|](?=\s))\s?)?(?:` + words.join('|') + ')', 'u');
const SUPPOSES = A_CASE([
  String.raw`(?:if\s(?:you|your|this|it|that|the|an?|someone|somebody|anyone|we|money|not|there|payment|any|he|she|they|ever)|in\scase|should\s(?:you|we|your)|in\sthe\sevent)(?!\p{L})`,
  String.raw`(?:(?:falls|wenn|sofern|sollten?|solltest)\s(?:sie|du|ihr|ihnen|dir|euch|der|die|das|den|dem|es|er|ein\p{L}{0,2}|nicht|jemand|man|wir)|(?:indien|mocht(?:en)?)\s(?:u|je|jij|er|de|het|dit|deze|iemand|een|niet))(?!\p{L})`,
  String.raw`(?:jesli|jezeli|gdyby|jesliby|o\sile|w\sprzypadku|w\srazie|pokud|jestlize|kdyby(?:ste)?|paklize|kdyz\s(?:jste|jsi|vam|ti|se)|v\spripade|keby(?:ste)?|ukoliko|u\sslucaju|v\sprimeru|amennyiben)(?!\p{L})`,
  String.raw`(?:уколико|доколку|ако|у\sслучаjу|у\sслучају|во\sслучаj|во\sслучај|в\sслучай|при\sположение|если|в\sслучае|якщо|[ув]\sразі|якшчо|егер|эгер(?:де)?|агар(?:да)?|хэрэв|хэрвээ)(?!\p{L})`,
  String.raw`(?:hvis|dersom|ifall\s(?:du|ni|det)|jeigu|jei|sayet|εαν|αν(?!\.)|σε\sπεριπτωση|jekk|haddii|niba|jikalau|kalau|sekiranya|apabila|andaikata|seandainya|dalam\shal|ikiwa|endapo|iwapo|ne\scofte\sse)(?!\p{L})`,
  String.raw`(?:en\s(?:el\s)?caso\s(?:de|que)|em\scaso\sde|no\scaso\sde|(?:nel|in)\scaso|qualora|au\scas\sou|dans\sle\scas|in\scazul|s'ils?)(?!\p{L})`,
  String.raw`(?:اذا|في\sحاله?|بحال|ان\sكنت|لو\s(?:كنت|استلمت|وصلك|وصلتك|جالك|حد)|اگر|چنانچه|در\sصورتي?)(?!\p{L})`,
  String.raw`(?:אם\s(?:קיבלת|לא|אתה|את|מישהו|העברת|שילמת|ביצעת|הכסף|הגיע|נכנס|אינך|זה)(?!\p{L})|במקרה\s[שו]|במידה\sו)`,
  String.raw`(?:यदि|अगर|जर|যদি|ਜੇ|ਜੇਕਰ|જો|თუ|եթե)(?![\p{L}\p{M}])`,
  'หาก|ถ้า|กรณี|ในกรณี|ຖ້າ|ຫາກ|ກໍລະນີ|ប្រសិនបើ|បើ|အကယ်၍|如果|假如|倘若|假若|若是|要是|万一|萬一|如(?=[您你非有遇收發发])|若(?=[您你非有是为為遇收發发])|もし|만약|만일|혹시',
]);
const SUPPOSES_THERE: readonly (readonly [RegExp, RegExp])[] = [
  [/^(?!PH|IT|SM|VA|IN)/, A_CASE([String.raw`si\s(?:vous|tu|ce|cette|cet|l'\p{L}+|les|une?|on|quelqu'un|votre|ton|ta|vos|jamais|no|has|ha|hemos|han|heu|hem|vas|va|us|et|recib\p{L}+|usted(?:es)?|te|le|se|la|lo|el|una|alguien|est[aeo]|fue|fuiste|hiciste|hizo|realiz\p{L}+|reconoc\p{L}+|desconoc\p{L}+|envi\p{L}+|pag\p{L}+|necesit\p{L}+|quier\p{L}+|ves|ve|sus?|tus|ya|nunca|cree\p{L}*|autoriz\p{L}+)(?!\p{L})`])],
  [/^(?:IT|SM|VA|CH)$/, A_CASE([String.raw`se\s(?:hai|avete|ha|avess[ei]|aveste|non|ti|vi|qualcuno|una?|il|la|lo|le|i|quest[oa]|ricev\p{L}+|sei|siete|fosse|tu|voi|invece)(?!\p{L})`])],
  [/^(?:PT|BR|AO|MZ|CV|GW|ST|TL|MO)$/, A_CASE([String.raw`(?:se\s(?:voce|tu|nao|alguem|receb\p{L}+|envi\p{L}+|pag\p{L}+|fez|fizeste|os?|as?|uma?|tiver\p{L}*|desconhec\p{L}*|reconhec\p{L}*|est[ae]|for|foi|houve\p{L}*|ja)|caso\s(?:voce|tu|nao|tenhas?|receb\p{L}*|o|a|seja|algum\p{L}*|desconhec\p{L}*|est[ae]))(?!\p{L})`])],
  [/^(?:RO|MD)$/, A_CASE([String.raw`daca(?!\p{L})`])],
  [/^(?:NL|BE|SR|AW|CW|SX|BQ)$/, A_CASE([String.raw`als\s(?:u|je|jij|er|de|het|dit|deze|iemand|een|niet)(?!\p{L})`])],
  [/^(?:ZA|NA)$/, A_CASE([String.raw`(?:as|indien)\s(?:jy|u|iemand|die|jou|hierdie)(?!\p{L})`])],
  [/^SK$/, A_CASE([String.raw`(?:ak\s(?:ste|si|by|sa|vam|ti|to|mate|nie|ide|ne\p{L}+|dostan\p{L}*)|ked\s(?:ste|si))(?!\p{L})`])],
  [/^(?:HR|BA|RS|ME|XK|SI|MK)$/, A_CASE([String.raw`(?:ako|ce)\s(?:ste|si|ne|niste|nisi|je|vam|ti|se|bi|biste|neko|netko|nekdo|dobi\p{L}*|primi\p{L}*|prejm\p{L}*)(?!\p{L})`])],
  [/^HU$/, A_CASE([String.raw`(?:ha|abban\saz\sesetben)(?!\p{L})`])], [/^BY$/, A_CASE([String.raw`калі(?!\p{L})`])],
  [/^(?:TR|CY|AZ|TM)$/, A_CASE([String.raw`eger(?!\p{L})`])], [/^(?:UZ|TJ|KG|KZ|AF)$/, A_CASE([String.raw`agar(?:da)?(?!\p{L})`])],
  [/^(?:SE|FI|AX|NO|DK)$/, A_CASE([String.raw`(?:om\s(?:du|ni|nagon|noen|nogen|det|inte|ikke|en|pengar\p{L}*|betalning\p{L}*)|jos\s(?:olet(?:te)?|et(?:te)?|sait\p{L}*|saat\p{L}*|joku|sinulle|tilille|tama|se|teit|en|tunnist\p{L}*))(?!\p{L})`])],
  [/^IS$/, A_CASE([String.raw`ef\s(?:(?:þ|th)(?:u|er|a[ðd])|einhver)(?!\p{L})`])], [/^EE$/, A_CASE([String.raw`kui\s(?:olete|oled|saite|said|saate|te|sa|teie|keegi|see|ei)(?!\p{L})`])],
  [/^LV$/, A_CASE([String.raw`ja\s(?:esat|esi|jus|tu|sanem\p{L}*|nees\p{L}*|kads|tas|sis)(?!\p{L})`])], [/^(?:AL|XK|MK|ME)$/, A_CASE([String.raw`nese(?!\p{L})`])],
  [/^(?:ID|MY|SG|BN|TL)$/, A_CASE([String.raw`(?:jika|bila)(?!\p{L})`])], [/^PH$/, A_CASE([String.raw`(?:kung|kapag|sakaling|pag)(?!\p{L})`])], [/^VN$/, A_CASE([String.raw`(?:neu|trong\struong\shop)(?!\p{L})`])],
  [/^(?:KE|TZ|UG|RW|BI|CD)$/, A_CASE([String.raw`kama\s(?:u|ha|hu)\p{L}+`])], [/^HT$/, A_CASE([String.raw`si\s(?:w|ou)(?!\p{L})`])], [/^GB$/, A_CASE([String.raw`os\s(?:ydych|na|nad|ydy|yw|cawsoch)(?!\p{L})`])],
];
/** The same where the verb says "if" at the end: "300,00 TL aldıysanız", "300円を受け取った場合は", "₩300,000을 받으셨다면". A finished verb in between has told the payment. */
const SUPPOSED_BEHIND: readonly (readonly [RegExp, RegExp, RegExp])[] = [
  // "hisseniz", "kasanız" are a share and a safe: the ending stands behind the letters of a verb.
  [/^(?:TR|CY|AZ)$/, /(?<!\p{L})(?:\p{L}*(?:[rzkly]|m[iu]s)s[ae]n[iu]z|iseniz|\p{L}+[dt][iu]ys[ae]n|\p{L}+n[iu]zs[ae])(?!\p{L})/u, /\p{L}{2,}(?:[dt][iu]|m[iu]st[iu]r|d[iu]r)(?!\p{L})/u],
  [/^(?:UZ|KZ|KG|TM)$/, /(?<!\p{L})(?:\p{L}*s[aeo]ng?iz|\p{L}*с[аеоө][ңн](?:ыз|із|уз|үз|из))(?!\p{L})/u, /\p{L}{2,}(?:[dt][iy]|[дт][ыіиу])(?!\p{L})/u],
  [/^MN$/, /\p{L}с[аэоө]н\sбол(?!\p{L})/u, /\p{L}(?:лаа|лээ|лоо|лөө)(?!\p{L})/u],
  [/^JP$/, /(?:場合|たら(?=[、,\s]|$)|なら(?:ば)?(?=[、,\s]|$))/u, /ました|です|ます|(?:利用|支払い?|入金|出金|引落し?|振込)(?=[\s,(（]|$)/u],
  [/^KR$/, /(?:(?<!라)면(?=[\s,]|$)|[신은한된]\s?경우)/u, /니다|어요|아요|했음|완료|(?:승인|결제|출금|입금|이체|사용)(?=[\s,([]|$)/u],
  [/^(?:BD|IN)$/, /(?:থাকলে|পেলে|থাকেন)/u, /(?:হয়েছে|করেছেন|পেয়েছেন)/u], [/^MM$/, /(?:လျှင်|ပါက)/u, /(?:ပြီးပါပြီ|ခဲ့(?:ပါ)?သည်)/u], [/^ET$/, /ከሆነ/u, /(?:ተደርጓል|ሆኗል)/u],
];
/** "If the payment of ¤ was not made by you": it is the payment that is in doubt. "From someone you don't know" says who sent it. */
const NOT_DONE = /(?<!\p{L})(?:(?:was|is|were|has\sbeen)\s?(?:not|n't)|(?:was|is|were|has)n'?t|no\s(?:fue|es\stuy|la\s(?:hiciste|hizo|realiz)|lo\s(?:hiciste|hizo|realiz)|has\ssido)|nao\s(?:foi|e\s(?:sua|seu))|n'(?:a|est|etait|avez)\s(?:\p{L}+\s)?pas|non\s(?:e\s(?:stat|tu)|l'hai|sei\sstat)|не\s(?:был|соверш|оформ|ваш|ви\s|вы\s)|nie\s(?:zostal|byl|jest)|ne(?:byla?|bolo?|bola|ni)(?!\p{L})|nije|ni\sbil|nu\s(?:a\sfost|iti|va\sapartine)|nicht\s(?:kenn|erkenn|selbst|veranlass|autoris|durch|von\s(?:ihnen|dir)))/u;
/** "… reply YES": it asks about a payment that is waiting. */
const WANTS_A_WORD = /(?<!\p{L})(?:reply|respond\p{L}*|contest\p{L}*|antwort\p{L}*|rispond\p{L}*|repond\p{L}*|ответ\p{L}*|odpowiedz|odpovez\p{L}*|svara?|yanitla\p{L}*|رد|اجب|回复|回覆)(?!\p{L})/u;
const NOT_AT_THE_END = /(?<!\p{L})(?:\p{L}*m[ae](?:d[iu]ys|m[iu]ss|zs)[ae]n\p{L}*|degil\p{L}*)|ない|覚え|않|아니|못|n'\p{L}+\s(?:\p{L}+\s)?pas(?!\p{L})/u;
/**
 * "If you received ¤ from someone you don't know, tell us", "Wenn Sie ¤ von einem Unbekannten erhalten haben, …": the bank explains what to do in a
 * case it only imagines, and nothing happened. "If you did not make the payment of ¤ at NOON, call us" asks about a payment there was.
 */
export const supposes = (source: string, amount: { start: number; end: number }, country: string | null, shown: boolean): 'asked' | 'supposed' | null => {
  const { from, to } = sentenceAround(source, amount.start); const here = country ?? '';
  const ahead = source.slice(from, amount.start); const behind = source.slice(amount.end, Math.max(to, amount.end)); const head = foldText(ahead);
  if (!SUPPOSES.test(head) && !SUPPOSES_THERE.some(([there, words]) => there.test(here) && words.test(head))) {
    const last = SUPPOSED_BEHIND.find(([there]) => there.test(here));
    if (!last) return null;
    const rest = foldText(behind); const verb = last[1].exec(rest);
    if (!verb || verb.index > (/^(?:JP|KR)$/.test(here) ? 28 : 60) || last[2].test(rest.slice(0, verb.index)) || last[2].test(head)) return null;
  }
  const clause = behind.split(/[,،，、]/u)[0]; const folded = `${head} ${foldText(clause)}`;
  return shown || saysNot(ahead) || NOT_AT_THE_END.test(folded) || NOT_DONE.test(foldText(clause)) || WANTS_A_WORD.test(foldText(behind)) || (/^(?:DE|AT|CH|LI|LU|NL|BE|ZA|NA|HU|IN|NP)$/.test(here) && saysNot(clause)) || /(?:desconoc|desconhec|disconosc)(?:es?|en|emos|iste|iera|ieras|i|ete|em|er)(?!\p{L})|unauthori|unrecogni/u.test(folded) ? 'asked' : 'supposed';
};

/** "SOMEONE made a ¤ transaction with BESTBUY", "Alguien usó tu tarjeta por ¤", "有人使用您的卡消费¤": the bank does not know that it was the reader. */
const BY_WHOM_NOBODY_KNOWS = new RegExp([
  String.raw`(?<!\p{L})(?:someone|somebody|an?\sunknown\sperson)(?:\selse)?\s(?:(?:has|just|may\shave|is)\s){0,2}(?:made|used|using|tried|trying|attempted|spent|paid|charged|withdrew|bought)(?!\p{L})`,
  String.raw`(?<!\p{L})alguien\s(?:(?:ha|acaba\sde|esta)\s)?(?:hizo|hecho|us[oa]\p{L}*|realiz\p{L}+|intent\p{L}+|pag[oa]\p{L}*|gast[oa]\p{L}*|retir[oa]\p{L}*|compr[oa]\p{L}*)(?!\p{L})|(?<!\p{L})alguem\s(?:(?:esta|acabou\sde)\s)?(?:fez|us(?:ou|ando)|realiz\p{L}+|tent\p{L}+|pagou|gastou|comprou|sacou)(?!\p{L})`,
  String.raw`(?<!\p{L})quelqu'un\s(?:a|vient\sd[e'])\s?(?:fait|effectue|utilis\p{L}+|paye|depense|essaye|tente|retire)(?!\p{L})|(?<!\p{L})qualcuno\s(?:ha|sta)\s(?:fatto|effettuato|usa\p{L}+|utilizza\p{L}+|pagato|speso|provato|tentato|prelevato)(?!\p{L})|(?<!\p{L})cineva\sa\s(?:facut|folosit|platit|cheltuit|incercat|retras)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:jemand|iemand)\s(?:hat|heeft)(?!\p{L})[^.!?]{0,80}?\s(?:getatigt|bezahlt|benutzt|verwendet|versucht|ausgegeben|abgehoben|gemaakt|betaald|gebruikt|geprobeerd|uitgegeven|opgenomen)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:nagon|noen|nogen)\s(?:har\s)?(?:gjort|anvant|brukt|brugt|forsokt|forsogt|betalat|betalt|handlat|handlet|provat|provde)(?!\p{L})|(?<!\p{L})joku\s(?:on\s)?(?:tehnyt|kaytti|kayttanyt|maksanut|maksoi|yritti|yrittanyt|nosti)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:ktos|nekdo|niekto|netko|neko|некой|неко|някой)\s(?:(?:je|се|е|sa|se)\s)?(?:zaplacil|uzyl|dokonal|probowal|wydal|wyplacil|provedl|pouzil|utratil|vybral|pokusil|vykonal|platio|koristio|potrosio|pokusao|placal|uporabil|poskusil|платио|користио|потрошио|плати|използва|направи|опита|користеше|потроши)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:кто-то|хтось|нехта)\s(?:совершил|оплатил|использовал|пытал\p{L}*|попытал\p{L}*|потратил|снял|здійснив|оплатив|використав|намага\p{L}*|витратив|зняв)(?!\p{L})|(?<!\p{L})καποιος\s(?:εκανε|χρησιμοποιησε|πληρωσε|ξοδεψε|προσπαθησε)(?!\p{L})|(?<!\p{L})valaki\s(?:[^.!?]{0,60}?\s)?(?:fizetett|vasarolt|hasznalta?|probalt|felvett|koltott)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:birisi|biri|kimse)\s[^.!?]{0,80}?(?:yapti|kullandi|harcadi|odedi|denedi|yapmaya)(?!\p{L})|(?<!\p{L})seseorang\s(?:telah\s|sudah\s|baru\ssaja\s)?(?:melakukan|menggunakan|memakai|mencoba|cuba|membayar|membelanjakan)(?!\p{L})|(?<!\p{L})(?:ai\sdo|co\snguoi)\s(?:da\s|vua\s|dang\s)?(?:thuc\shien|su\sdung|dung|thanh\stoan|chi\stieu|co\sgang)`,
  String.raw`(?<!\p{L})(?:شخص\sما|احدهم|احد\sما|شخص)\s(?:قام|استخدم|اجري|حاول|دفع|اشتري)(?!\p{L})|(?:قام|حاول)\s(?:شخص\sما|احدهم)(?!\p{L})|(?<!\p{L})מישהו\s(?:ביצע|השתמש|שילם|ניסה|משך)|किसी\sने|কেউ\sএকজন|有人(?:使用|用|在|尝试|嘗試|試圖|试图|消费|消費|刷)|誰かが|何者かが|누군가|มีคน|มีผู้`,
].join('|'), 'u');
export const madeBySomeone = (told: string): boolean => BY_WHOM_NOBODY_KNOWS.test(foldText(told));

/** "Last week", "im September", "上个月": the time over which an app adds payments up. A month with a day beside it is a date. */
const NO_DAY = String.raw`(?!\p{L})(?!\.?,?\s+\d{1,2}(?!\d))`;
export const PAST_PERIOD = new RegExp([
  String.raw`(?<!\p{L})(?:(?:last|past|previous)\s+(?:\d+\s+|few\s+)?(?:weeks?|months?|years?|days|weekend)|yesterday)(?!\p{L})|(?<!\p{L})(?:in|during)\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)${NO_DAY}`,
  String.raw`(?<!\p{L})(?:(?:semaine|mois|année)\s+(?:derni[èe]re?|pass[ée]e?|pr[ée]c[ée]dente?)|hier|en\s+(?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre))${NO_DAY}`,
  String.raw`(?<!\p{L})(?:(?:semana|mes|m[êe]s|a[ñn]o|ano)\s+(?:pasad[oa]|passad[oa]|anterior)|ayer|ontem|en\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)|em\s+(?:janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro))${NO_DAY}`,
  String.raw`(?<!\p{L})(?:scors[oa]\s+(?:settimana|mese|anno)|(?:settimana|mese|anno)\s+scors[oa]|ieri|(?:a|in|nel\s+mese\s+di)\s+(?:gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre))${NO_DAY}`,
  String.raw`(?<!\p{L})(?:(?:letzte|vergangene|vorige)[nrs]?\s+(?:woche|monat|jahr)|gestern|im\s+(?:januar|jänner|februar|märz|april|mai|juni|juli|august|september|oktober|november|dezember)|(?:vorige|afgelopen)\s+(?:week|maand|jaar)|gisteren|in\s+(?:januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december))${NO_DAY}`,
  String.raw`(?<!\p{L})(?:(?:sidste|forrige|siste|förra)\s+(?:uge|uke|vecka\p{L}*|måned\p{L}*|månad\p{L}*|år\p{L}*)|i\s+(?:januari?|februari?|mars|marts|april|maj|mai|juni|juli|augusti?|september|oktober|november|december|desember)|viime\s+(?:viikolla|kuussa|vuonna)|\p{L}+kuussa|í\s+síðust[ua]\s+\p{L}+)${NO_DAY}`,
  String.raw`(?<!\p{L})(?:(?:zeszł|ubiegł|poprzedni|minion|ostatni)\p{L}*\s+(?:tygodni\p{L}*|miesiąc\p{L}*|miesiącu|roku)|wczoraj|we?\s+(?:styczniu|lutym|marcu|kwietniu|maju|czerwcu|lipcu|sierpniu|wrześniu|październiku|listopadzie|grudniu)|(?:minul|uplynul|předchoz)\p{L}*\s+(?:týd\p{L}+|měsíc\p{L}*|mesiac\p{L}*|ro[kc]\p{L}*)|včera|ve?\s+(?:lednu|únoru|březnu|dubnu|květnu|červnu|červenci|srpnu|září|říjnu|listopadu|prosinci|januári|februári|marci|apríli|máji|júni|júli|auguste|septembri|októbri|novembri|decembri))${NO_DAY}`,
  String.raw`(?<!\p{L})(?:múlt\s+(?:héten|hónapban|évben)|tegnap|(?:január|február|március|április|május|június|július|augusztus|szeptember|október|november|december)[bn]\p{L}n|(?:săptămâna|luna|anul)\s+(?:trecut[ăa]?|anterio\p{L}+)|ieri|[îi]n\s+(?:ianuarie|februarie|martie|aprilie|mai|iunie|iulie|august|septembrie|octombrie|noiembrie|decembrie))${NO_DAY}`,
  String.raw`(?<!\p{L})(?:(?:prošl|prethodn|protekl|prejšnj|pretekl|прошл|претходн|протекл)\p{L}*\s+(?:tj?ed[a]?n\p{L}*|nedelj\p{L}*|sedmic\p{L}*|mj?esec\p{L}*|godin\p{L}*|let\p{L}*|недељ\p{L}*|седмиц\p{L}*|месец\p{L}*|годин\p{L}*)|jučer|juče|včeraj)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:(?:на\s+)?прошл\p{L}+\s+(?:недел\p{L}+|месяц\p{L}*|год\p{L}*)|прошедш\p{L}+\s+(?:недел\p{L}+|месяц\p{L}*)|вчера|вчора|[вз]а?\s+(?:январ[еь]|феврал[еь]|март[е]?|апрел[еь]|ма[ей]|июн[еь]|июл[еь]|август[е]?|сентябр[еь]|октябр[еь]|ноябр[еь]|декабр[еь])|(?:минул|попередн)\p{L}+\s+(?:тижн\p{L}+|тиждень|місяц\p{L}*|рок\p{L}*)|[ув]\s+(?:січні|лютому|березні|квітні|травні|червні|липні|серпні|вересні|жовтні|листопаді|грудні)|(?:миналат[а]?|миналия|предходн\p{L}+)\s+(?:седмица|месец|година)|през\s+(?:януари|февруари|март|април|май|юни|юли|август|септември|октомври|ноември|декември)|(?:минатат?а?|минатиот)\s+(?:недела|месец|година)|(?:өткен|былтыр|өтк\p{L}+)\s+(?:апта\p{L}*|ай\p{L}*|жұма\p{L}*))${NO_DAY}`,
  String.raw`(?<!\p{L})τ(?:ην|ον)\s+(?:περασμέν[ηο]|προηγούμεν[ηο])\s+(?:εβδομάδα|μήνα|χρόνο)|(?<!\p{L})(?:χθες|χτες|τον\s+(?:Ιανουάριο|Φεβρουάριο|Μάρτιο|Απρίλιο|Μάιο|Ιούνιο|Ιούλιο|Αύγουστο|Σεπτέμβριο|Οκτώβριο|Νοέμβριο|Δεκέμβριο))${NO_DAY}`,
  String.raw`(?<!\p{L})(?:(?:geçen|geçtiğimiz|önceki|keçən|ötən)\s+(?:hafta\p{L}*|həftə\p{L}*|ay|yıl|il)|dün|dünən|(?:ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık)\s+ayında|(?:o['’]?tgan)\s+(?:hafta\p{L}*|oy\p{L}*)|(?:javën|muajin)\s+e\s+kaluar)(?!\p{L})`,
  String.raw`(?:ال[أا]سبوع|الشهر|العام)\s+(?:الماضي|السابق|المنصرم)|(?<!\p{L})[أا]مس(?!\p{L})|خلال\s+(?:شهر\s+)?(?:يناير|فبراير|مارس|[أا]بريل|مايو|يونيو|يوليو|[أا]غسطس|سبتمبر|[أا]كتوبر|نوفمبر|ديسمبر)(?!\s*[\p{Nd}])|(?:هفته|ماه|سال)\s*[‌\s]?ی?\s?(?:گذشته|قبل|پیش)|(?:پچھلے|گزشتہ)\s+(?:ہفتے|ماہ|مہینے|سال)|ב(?:שבוע|חודש|שנה)\s+(?:שעבר|שעברה|הקודם)|(?<!\p{L})אתמול`,
  'पिछले\\s+(?:हफ्ते|हफ़्ते|सप्ताह|महीने|माह|साल)|बीते\\s+(?:हफ्ते|महीने)|गत\\s+(?:সপ্তাহে|মাসে)|গত\\s+(?:সপ্তাহে|মাসে|বছর)|(?:สัปดาห์|อาทิตย์|เดือน|ปี)(?:ที่แล้ว|ที่ผ่านมา|ก่อน)|เมื่อวาน',
  String.raw`(?<!\p{L})(?:(?:tuần|tháng|năm)\s+(?:trước|qua|rồi|vừa\s+(?:qua|rồi))|hôm\s+qua|(?:minggu|bulan|tahun)\s+(?:lalu|kemarin|lepas|sebelumnya)|semalam|kemarin|noong\s+nakaraang\s+\p{L}+|nakaraang\s+(?:linggo|buwan)|(?:wiki|mwezi|mwaka)\s+(?:iliyopita|uliopita|jana)|jana)(?!\p{L})`,
  '上(?:一?[周週]|个?月|個?月|星期|年)|昨[天日]|先[週月]|昨年|지난\\s?(?:주|달|해)|저번\\s?(?:주|달)|어제',
].join('|'), 'iu');

/** "You paid $12.50 last time": a payment of some other day, told beside today's business. */
export const LAST_TIME = /(?<!\p{L})(?:last\s+time|la\s+derni[èe]re\s+fois|letztes\s+mal|la\s+[úu]ltima\s+vez|l['’]ultima\s+volta|da\s+[úu]ltima\s+vez|de\s+vorige\s+keer|ostatnim\s+razem|minule|legutóbb|data\s+trecută|в\s+прошлый\s+раз|минулого\s+разу|geçen\s+sefer|terakhir\s+kali|lần\s+trước)(?!\p{L})|المرة\s+السابقة|上次|前回|지난번|पिछली\s+बार|ครั้งที่แล้ว/iu;

/** What a request for money is called: an invoice, a bill, "solicitud de pago", "betaalverzoek", "ödeme isteği". */
const PAPERS = [
  String.raw`(?:invoices?|bills?)(?!\s+pay)|(?:money\s+|payment\s+)?requests?|quotes?|estimates?|payment\s+links?|rechnung\p{L}*|\p{L}*anforderung\p{L}*|zahlungsaufforderung\p{L}*|geldanfrage\p{L}*|anfrage|mahnung`,
  String.raw`factures?|demandes?|lien\s+de\s+paiement|facturas?|solicitud(?:es)?|petici[óo]n(?:es)?|enlace\s+de\s+pago|fattur[ae]|richiest[ae]|fatura|cobran[çc]a|pedido|solicita[çc][ãa]o|boleto|facturen|factuur|betaalverzoek\p{L}*|verzoek\p{L}*|betaallink|tikkie`,
  String.raw`faktura\p{L}*|faktur\p{L}{0,3}|\p{L}*anmodning\p{L}*|forespørsel|begäran|räkning\p{L}*|betalningsbegäran|(?:maksu)?pyynt\p{L}*|lasku\p{L}*|prośb\p{L}*|wezwani\p{L}*|żądani\p{L}*|žádost\p{L}*|žiadosť|výzv\p{L}*|kérés\p{L}*|kérelem|számla|számlát|cerere\p{L}*|solicitare\p{L}*|factur[ăa]`,
  // "Анна отправила вам счёт на ¤" is an invoice; "на счёт на ¤" and "со счёта" tell of an account.
  String.raw`запрос\p{L}*|просьб\p{L}*|(?<!(?<!\p{L})(?:на|в|во|с|со|по)\s+(?:(?:ваш|твой|свой|мой|другой|его|е[её]|их)\s+)?)сч[её]т\s+на(?:\s+(?:оплату|сумму))?|запит\p{L}*|(?<!(?<!\p{L})(?:на|в|у|з|зі|із|поповнил[аи]|поповнив|поповнено|поповнення)\s+(?:(?:ваш|твій|свій|мій|інший|його|її|їх)\s+)?)рахунок\s+на|заявк\p{L}*|искане|фактур\p{L}*|zahtjev\p{L}*|zahtev\p{L}*|захтев\p{L}*|αίτημα|αίτηση|τιμολόγιο|(?:ödeme\s+|para\s+)?(?:isteği|istek|talebi|talep)|ödəniş\s+sorğusu|sorğu`,
  String.raw`طلب\p{L}*|فاتورة|درخواست|صورتحساب|בקש\p{L}+(?!\s+ל(?:אישור\s+)?(?:עסק|רכיש))|חשבונית|permintaan\p{L}*|tagihan|invois|yêu\s+cầu|hóa\s+đơn|ombi|ankara|հայտ|მოთხოვნა|ინვოისი`,
  // "Your loan application for ¤ has been received", "Je leenaanvraag van ¤".
  String.raw`applications?|\p{L}*antrag\p{L}{0,3}|\p{L}*aanvra(?:ag|gen)|\p{L}*ansökan|\p{L}*ansökning\p{L}*|\p{L}*søknad\p{L}*|\p{L}*ansøgning\p{L}*|\p{L}*hakemu(?:s|kse)\p{L}*|\p{L}*umsókn\p{L}*|\p{L}*taotlus\p{L}*|\p{L}*taotluse|wnios(?:ek|ku)|vlog[aeo]|paraišk\p{L}*|prašym\p{L}*|pieteikum\p{L}*|pieprasījum\p{L}*|\p{L}*igénylés\p{L}*|\p{L}*kérelm\p{L}*`,
  String.raw`domanda|proposta|petici[óo]n(?:es)?|молб\p{L}*|молба\p{L}*|барањ\p{L}*|заявлени\p{L}*|заяв[аи]|өтініш\p{L}*|арыз\p{L}*|өтүнмө\p{L}*|ariza\p{L}*|başvuru\p{L}*|müraciət\p{L}*|αίτησ[ήη]|αίτημά|kërkes\p{L}*|aplikim\p{L}*|\p{L}*aansoek\p{L}*|pengajuan|permohonan|maombi|განაცხად\p{L}*|հայտ\p{L}*|հարցում\p{L}*|хүсэлт\p{L}*`,
].join('|');
/** "Your bill was paid …", "Your application was approved and ¤ …": what follows is about the money, and no longer about the paper. */
const PAPER_SETTLED = String.raw`paid|bezahlt|payée?|pagad|pagat|opłacon|оплачен|approv|grant|genehmigt|bewilligt|approuv|accord|aprob|aprov|conced|approvat|accettat|goedgekeurd|godkän|bevilja|godkjent|innvilget|godkendt|bevilget|hyväksy|zatwierdz|schvál|jóváhagy|одобр|схвал|погодж|onayland|təsdiq|tasdiq|мақұлда|disetujui|diluluskan|duyệt|imeidhinish|naaprub|εγκρίθηκ|odobren|patvirtin|apstiprin|heaks|დამტკიც|հաստատ|miratua|samþykkt|موافق|اعتماد|تایید|منظور`;
const PAPER_BEFORE = new RegExp(String.raw`(?<!\p{L})(?:${PAPERS})(?:\s+(?!${PAPER_SETTLED})\p{L}+){0,5}\s*:?\s*¤`, 'iu');
const PAPER_BEHIND = new RegExp(String.raw`¤\s+(?:(?!(?:to|from|an|à|para|aan|till|til|do|dla)\s)\p{L}+\s+){0,2}?(?:${PAPERS})(?!\p{L})`, 'iu');
const PAPER_UNCASED = /(?:請求|リクエスト|청구|요청|请求|收款要求|अनुरोध|मांग|অনুরোধ|คำขอ|ใบแจ้งหนี้)|(?:आवेदन|অর্জি|আবেদন|ඉල්ලුම්පත|ඉල්ලීම|விண்ணப்ப|ใบสมัคร|申请|申請|申し?込|신청|ማመልከቻ|ጥያቄዎ)(?![^。！？!?\n]*(?:发放|發放|放款|到账|到帳|入账|入帳|撥款|拨款|批准|核准|입금|지급|실행|승인|支給|振込|入金|承認|เข้าบัญชี|อนุมัติ|जमा|स्वीकृत|मंजूर|জমা|অনুমোদ|බැර|අනුමත|வரவு|ገቢ|ጸድቋል))/u;
/** Between the amount and the paper: "£45.00 for invoice 123" was paid for it. */
const FOR_PAPER = /¤\s+(?:for|für|pour|por|para|per|voor|for|för|za|za|pentru|за|για|için|untuk|cho|kwa)\s/iu;
/** "Je opdracht van € 24,90 aan … is ontvangen": the order to pay, not the money. */
const ORDERS = String.raw`(?:(?:payment|transfer)\s+)?(?:orders?|instructions?)|\p{L}*opdracht\p{L}*|(?:zahlungs|[üu]berweisungs)?auftrag\p{L}*|ordres?|ordin[ei]|[óo]rden(?:es)?|ordem|ordens|\p{L}*uppdrag\p{L}*|\p{L}*oppdrag\p{L}*|toimeksian\p{L}*|zlecen\p{L}*|dyspozycj\p{L}*|p[řr][íi]kaz\p{L}*|nalog\p{L}*|megb[íi]z[áa]s\p{L}*|ordin(?:ul)?|поручени\p{L}*|распоряжени\p{L}*|доручення|розпорядження|нареждане\p{L}*|налог\p{L}*|εντολή|talimat\p{L}*`;
const ORDER_BEFORE = new RegExp(String.raw`(?<!\p{L})(?:${ORDERS})(?:\s+(?!paid|bezahlt|payée?|pagad|pagat|opłacon|оплачен)\p{L}+){0,3}\s*:?\s*¤`, 'iu');
/** In small letters only: "… returned your ¤" over "The order could not be completed" tells of two things. */
const ORDER_BEHIND = new RegExp(String.raw`¤\s+(?:(?!(?:to|from|an|à|para|aan|till|til|do|dla)\s)\p{Ll}+\s+){0,2}?(?:${ORDERS})(?!\p{L})`, 'u');
/** Where a sentence whose amount is written as ¤ names the invoice or the request for it, or -1. */
export const requestAt = (told: string): number => {
  const before = told.search(PAPER_BEFORE);
  if (before >= 0) return before;
  const behind = FOR_PAPER.test(told) ? -1 : told.search(PAPER_BEHIND);
  return behind >= 0 ? behind : told.search(PAPER_UNCASED);
};
/** The same for an order to pay: whoever received it has the paper, and nobody the money yet. */
export const orderAt = (told: string): number => {
  const before = told.search(ORDER_BEFORE);
  return before >= 0 || FOR_PAPER.test(told) ? before : told.search(ORDER_BEHIND);
};

const PAYMENTS = String.raw`(?:(?:card|online|contactless)\s+)?(?:payment|purchase|transaction|transfer)`;
/** "Autoriza este pago", "Potwierdź płatność", "Verify card payment" above or in front of the amount: nothing is paid until the reader answers. */
const TO_APPROVE = new RegExp(String.raw`(?:^|[\n.!?:]\s*)(?:` + [
  // South-east Asia: "suspicious", "unusual", and "please confirm".
  String.raw`(?:รายการ|ธุรกรรม|การใช้จ่าย|ยอด)[^\n.!?]{0,20}(?:น่าสงสัย|ผิดปกติ)|(?:ລາຍການ|ທຸລະກຳ|ທຸລະກໍາ)[^\n.!?]{0,20}(?:ໜ້າສົງໄສ|ຫນ້າສົງໄສ|ຜິດປົກກະຕິ)|ប្រតិបត្តិការ[^\n.!?]{0,20}(?:គួរ(?:ឱ្យ|ឲ្យ|អោយ)សង្ស័យ|មិនប្រក្រតី)|(?:กรุณา|โปรด)(?:ยืนยัน|อนุมัติ)(?:การ)?(?:ชำระ|จ่าย|โอน|ทำรายการ|รายการ)|ກະລຸນາ(?:ຢືນຢັນ|ອະນຸມັດ)|សូម(?:បញ្ជាក់|អនុម័ត|អនុញ្ញាត)|(?<!\p{L})(?:vui\s+l[òo]ng|h[ãa]y|c[ầa]n)\s+(?:x[áa]c\s+nh[ậa]n|ph[êe]\s+duy[ệe]t|x[áa]c\s+th[ựu]c)|(?:mohon|silakan|harap|segera|sila)\s+(?:konfirmasi|setujui|sahkan|luluskan|verifikasi)|(?:paki-?\s?(?:confirm|kumpirma|aprubahan)|kumpirmahin|aprubahan)|(?:fav[óo]r|favor)\s+(?:konfirma|aprova)`,
  String.raw`(?<!\p{L})(?:(?:please\s+)?(?:approve|confirm|authori[sz]e|verify|review)\s+(?:(?:this|your|the|a)\s+)?${PAYMENTS}(?!\p{L})|${PAYMENTS}\s+(?:verification|approval\s+(?:needed|required|request\p{L}*))(?!\p{L})|card\s+verification(?!\p{L})|(?:suspicious|unusual|unrecogni[sz]ed|suspected)\s+(?:${PAYMENTS}|activity)(?!\p{L}))`,
  // "Suspicious transaction of ¤", in the words of the fake alert and of the real one that stopped it: nobody paid.
  String.raw`(?<!\p{L})(?:(?:verd[äa]chtige|ungew[öo]hnliche|auff[äa]llige)r?\s+(?:transaktion|zahlung|buchung|[üu]berweisung|abbuchung|aktivit[äa]t)|(?:verdachte|ongebruikelijke|ongewone)\s+(?:transactie|betaling|afschrijving|activiteit)|(?:transaction|op[ée]ration|activit[ée])\s+(?:suspecte|inhabituelle)|(?:paiement|achat|virement|d[ée]bit)\s+(?:suspect|inhabituel))(?!\p{L})`,
  String.raw`(?<!\p{L})(?:(?:transacci[óo]n|compra|operaci[óo]n|actividad|transfer[êe]ncia|transa[çc][ãa]o|transacci[óo]|opera[çc][ãa]o|movimenta[çc][ãa]o|cargo|pago|movimiento|movimento|pagamento|c[àa]rrec|moviment)\s+(?:sospechos[oa]|inusual|suspeit[oa]|sospit[óo]s\p{L}*|at[íi]pic[oa])|(?:transazione|operazione|attivit[àa]|pagamento|addebito|movimento|bonifico)\s+(?:sospett[oa]|anomal[oa]|insolit[oa])|(?:tranzac[țt]i[ea]|plat[ăa]|activitate)\s+(?:suspect[ăa]|neobi[șs]nuit[ăa]))(?!\p{L})`,
  String.raw`(?<!\p{L})(?:(?:podejrzan|nietypow)\p{L}+\s+(?:transakcj|p[łl]atno|przelew|operacj)\p{L}*|(?:podez[řr]el|podozriv|neobvykl)\p{L}+\s+(?:transakc|platb|p[řr]evod|oper[áa]c)\p{L}*|(?:gyan[úu]s|szokatlan)\s+(?:tranzakci|fizet|terhel|v[áa]s[áa]rl|utal)\p{L}*|(?:sumnjiv|sumljiv|neuobi[čc]ajen)\p{L}+\s+(?:transakcij|pla[ćc]anj|pla[čc]il|aktivnost)\p{L}*)`,
  String.raw`(?<!\p{L})(?:(?:подозрител|сомнител|съмнител|необича|необичн|підозріл|незвичн|сумнив|сомнителн)\p{L}+\s+(?:операц|транзакц|трансакц|платеж|платёж|платіж|переказ|перевод|списан|плащан|плаќањ|покупк|активност)\p{L}*|(?:ύποπτ|ασυνήθιστ)\p{L}+\s+(?:συναλλαγ|κίνησ|πληρωμ|δραστηρι)\p{L}*|(?:[şs][üu]pheli|ola[ğg]and[ıi][şs][ıi]|[şs][üu]bh[əe]li)\s+(?:i[şs]lem|harcama|[öo]deme|hareket|[əe]m[əe]liyyat)\p{L}*)`,
  String.raw`(?<!\p{L})(?:(?:misst[äa]nkt|ovanlig|mistenkelig|uvanlig|mist[æa]nkelig|us[æa]dvanlig)\s+(?:transaktion|transaksjon|k[öo]p|k[øo]b|kj[øo]p|betalning|betaling|overf[øo]r\p{L}*|aktivitet)|ep[äa](?:ilytt[äa]v|tavalli)\p{L}*\s+(?:tapahtum|maksu|ostos|siirto)\p{L}*|(?:grunsamleg|óvenjuleg|ovenjuleg)\p{L}*\s+(?:f[æa]e?rsl|gre[iï][ðd]sl|millif[æa]e?rsl)\p{L}*|(?:kahtlane|ebatavaline)\s+(?:tehing|makse|[üu]lekanne)|aizdom[īi]g\p{L}+\s+(?:dar[īi]jum|maks[āa]jum)\p{L}*|[įi]tartin\p{L}+\s+(?:operacij|mok[ėe]jim|pervedim)\p{L}*)`,
  String.raw`(?<!\p{L})(?:(?:transaksi|aktivitas|aktiviti|pembayaran|bayaran)\s+(?:yang\s+)?(?:mencurigakan|meragukan|tidak\s+(?:wajar|biasa))|giao\s+d[ịi]ch\s+(?:đ[áa]ng\s+ng[ờo]|b[ấa]t\s+th[ườu]+ng|nghi\s+ng[ờo])|kahina-?hinalang\s+(?:transaksyon|transaction|bayad)|muamala\s+(?:wa\s+)?(?:kutiliwa|unaotiliwa)\s+shaka|shubhali\s+(?:operatsiya|to['‘’ʻ]?lov)|күдікті\s+(?:операция|төлем|аударым)\p{L}*|шектүү\s+(?:операция|төлөм)\p{L}*)`,
  String.raw`(?:عملي[ةه]|معامل[ةه]|حرك[ةه]|نشاط)\s+(?:مشبوه|غير\s+معتاد|غير\s+اعتيادي)\p{L}*|(?:עסקה|פעילות|העברה)\s+(?:חשודה|חריגה)|חיוב\s+(?:חשוד|חריג)|تراکنش\s+(?:مشکوک|غیرعادی)|مشکوک\s+(?:ٹرانز|لین\s+دین|ادائیگی)\p{L}*|संदिग्ध\s+(?:लेनदेन|ट्रांजैक्शन|ट्रांज़ैक्शन|गतिविधि|भुगतान)|সন্দেহজনক\s+(?:লেনদেন|পেমেন্ট)|(?:可疑|异常|異常)(?:交易|消费|消費|转账|轉賬|轉帳)|不審な(?:取引|ご?利用|お?支払い?)|(?:의심|이상)\s?(?:스러운\s?)?거래|(?:รายการ|ธุรกรรม)(?:ที่)?(?:ต้องสงสัย|ผิดปกติ|น่าสงสัย)|საეჭვო\s+(?:ტრანზაქცია|გადახდა|ოპერაცია)|կասկածելի\s+(?:գործարք|վճարում)`,
  String.raw`(?<!\p{L})(?:zahlung|kauf|[üu]berweisung|transaktion|kartenzahlung)\s+(?:jetzt\s+)?(?:freigeben|best[äa]tigen|autorisieren)(?!\p{L})|(?<!\p{L})(?:confirmez|validez|autorisez|approuvez)\s+(?:votre|ce|le|cet|cette|un)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:autori[zc][ae]|confirm[ae]|aprueb[ae]|valid[ae]|autorize|aprove)\s+(?:este|esta|tu|su|el|la|o|a|seu|sua)\s+(?:pago|compra|transferencia|operaci[óo]n|transacci[óo]n|pagamento|transa[çc][ãa]o|transfer[êe]ncia)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:autorizza|conferma|approva)\s+(?:il|la|questo|questa|l['’])\s*(?:pagamento|acquisto|transazione|operazione)(?!\p{L})|(?<!\p{L})(?:bevestig|autoriseer|keur)\s+(?:je|uw|deze|de)\s+(?:betaling|aankoop|transactie)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:potwierd[źz]|zatwierd[źz]|autoryzuj)\s+(?:p[łl]atno[śs][ćc]|transakcj[ęe]|zakup|przelew)(?!\p{L})|(?<!\p{L})(?:potvr[ďd]te|schvalte|schv[áa][ľl]te)\s+(?:platbu|transakc[iu]|n[áa]kup)(?!\p{L})|(?<!\p{L})onay\s+bekle(?:yen|niyor)|(?<!\p{L})(?:[öo]demeyi|i[şs]lemi)\s+onayla\p{L}*`,
  String.raw`(?<!\p{L})(?:godk[äa]nn|bekr[äa]fta|godkjenn|bekreft|godkend|bekr[æa]ft)\s+(?:betalning(?:en)?|k[öo]p(?:et)?|betaling(?:en)?|kj[øo]p(?:et)?|k[øo]b(?:et)?|[öo]verf[öo]ring(?:en)?|overf[øo]r(?:ing(?:en)?|sel(?:en)?))(?!\p{L})|(?<!\p{L})(?:confirm[ăa]|confirma[țt]i|aprob[ăa]|autorizeaz[ăa])\s+(?:plata|tranzac[țt]ia)(?!\p{L})`,
  String.raw`(?<!\p{L})подтвердите\s+(?:оплату|плат[её]ж|покупку|операцию|перевод)|(?<!\p{L})підтвердьте\s+(?:оплату|платіж|покупку|операцію|переказ)|(?<!\p{L})(?:επιβεβαιώστε|εγκρίνετε)\s|(?<!\p{L})(?:hagyja|hagyd)\s+jóvá(?!\p{L})`,
  // The same order in the languages of the Balkans, the Baltics, the Nordics and Central Asia, and further on.
  String.raw`(?<!\p{L})(?:(?:miratoni|aprovoni|konfirmoni|autorizoni)\s+(?:pages[ëe]n|transaksionin|blerjen|transfert[ëe]n)|(?:odobrite|potvrdite|autorizirajte|autorizujte|одобрите|потврдите|ауторизујте)\s+(?:pla[ćc]anj|transakcij|kupovin|kupnj|uplat|prijenos|prenos|плаћањ|трансакциј|куповин|уплат|пренос)\p{L}*|(?:potrdite|odobrite)\s+(?:pla[čc]il|nakup|transakcij)\p{L}*|(?:одобрете|потврдете|потвърдете|авторизирайте)\s+(?:го\s+|ја\s+)?(?:плащан|плаќањ|трансакц|покупк|превод)\p{L}*)`,
  String.raw`(?<!\p{L})(?:(?:patvirtinkite|patvirtink|autorizuokite)\s+(?:mok[ėe]jim|operacij|pirkin|pavedim|pervedim)\p{L}*|(?:apstipriniet|apstiprini|autoriz[ēe]jiet)\s+(?:maks[āa]jum|dar[īi]jum|pirkum|p[āa]rskait[īi]jum)\p{L}*|(?:kinnitage|kinnita|autoriseerige)\s+(?:makse|ost|tehing|[üu]lekanne)\p{L}*|(?:sta[ðd]festu|sam[þth]+ykktu)\s+(?:grei[ðd]slu|f[æa]e?rslu|kaup|millif[æa]e?rslu)\p{L}*|(?:vahvista|hyv[äa]ksy)\s+(?:maksu|ostos|osto|siirto|tapahtum)\p{L}*)`,
  String.raw`(?<!\p{L})(?:(?:[öo]d[əe]ni[şs]i|[əe]m[əe]liyyat[ıi])\s+(?:t[əe]sdiq(?:l[əe]yin|\s+edin)|onaylay[ıi]n)|(?:to['‘’ʻ]?lovni|operatsiyani|xaridni)\s+tasdiqla(?:ng|sh)|(?:төлемді|операцияны|аударымды)\s+раста(?:ңыз|у)|(?:төлөмдү|операцияны|которууну)\s+(?:ырастаңыз|тастыктаңыз)|(?:төлбөр|гүйлгээ|шилжүүлг)\p{L}*\s+баталгаажуул\p{L}*|(?:setujui|sahkan|luluskan)\s+(?:pembayaran|transaksi|pembelian|bayaran|pindahan)|(?:aprubahan|kumpirmahin)\s+(?:ang\s+)?(?:bayad|transaksyon|transaction|payment|transfer)|(?:thibitisha|idhinisha)\s+(?:malipo|muamala))(?!\p{L})`,
  String.raw`(?:დაადასტურეთ|დაადასტურე)\s+(?:გადახდა|ტრანზაქცია|ოპერაცია|გადარიცხვა)|(?:հաստատեք|հաստատիր)\s+(?:վճարում|գործարք|փոխանցում)\p{L}*|(?:پرداخت|تراکنش|خرید|انتقال)\s+را\s+ت[اأ]یید\s+کنید|(?:נא|יש)\s+לאשר\s+(?:את\s+)?(?:ה)?(?:תשלום|עסקה|רכישה|העברה)|ادائیگی\s+کی\s+(?:تصدیق|منظوری)|(?:भुगतान|लेनदेन|ट्रांजैक्शन|खरीद)\s+(?:को\s+)?(?:स्वीकृत|मंज़ूर|मंजूर|कन्फर्म|सत्यापित)\s+करें|(?:পেমেন্ট|লেনদেন)\s*(?:টি\s+)?(?:অনুমোদন|নিশ্চিত)\s+করুন|(?:ክፍያ(?:ውን)?|ግብይቱን)\s+(?:ያረጋግጡ|ያጽድቁ)`,
  // The payment by card, where the order names it in one word, behind an adjective or first: "Bevestig kaartbetaling", "Bekräfta kortbetalning", "कार्ड भुगतान की पुष्टि करें".
  String.raw`(?<!\p{L})(?:(?:bevestig|autoriseer|keur)\s+(?:(?:je|uw|deze|de|jou|die|hierdie)\s+)?(?:kaart|pin|online)?\s?(?:betaling|aankoop|transactie|transaksie)|er[őo]s[ií]ts[de]\s+meg|hagy(?:d|ja)\s+j[óo]v[áa]|(?:godk[äa]nn|bekr[äa]fta|godkjenn|bekreft|godkend|bekr[æa]e?ft)\s+\p{L}{3,10}\s?(?:betalning(?:en)?|k[öo]p(?:et)?|betaling(?:en)?|kj[øo]p(?:et)?|k[øo]b(?:et)?))(?!\p{L})`,
  String.raw`(?<!\p{L})(?:(?:vahvista|hyv[äa]ksy)\s+(?:kortti|verkko|mobiili)(?:maksu|osto)\p{L}*|(?:kinnitage|kinnita)\s+(?:kaardi|neti)(?:makse|ost)\p{L}*|(?:apstipriniet|apstiprini)\s+kartes\s+(?:maks[āa]jum|pirkum)\p{L}*|(?:potvrdi(?:te)?|odobri(?:te)?|потврди(?:те)?|одобри(?:те)?)\s+(?:karti[čc]n\p{L}+\s+|картичн\p{L}+\s+)?(?:pla[ćc]anj|transakcij|kupovin|kupnj|плаћањ|плаќањ|трансакц|куповин|покупк)\p{L}*|potrdi\s+(?:pla[čc]il|nakup|transakcij)\p{L}*|підтверд(?:іть|и)\s+(?:оплату|платіж|покупку|операцію|переказ)|подтверди\s+(?:оплату|плат[её]ж|покупку|операцию|перевод)|(?:konfirmoj?e?|mirato|aprovo|autorizo)\s+(?:pages[ëe]n|transaksionin|blerjen|transfert[ëe]n)|kart(?:la)?\s+(?:[öo]demesini|[öo]demenizi|[öo]demeyi|i[şs]lemini|i[şs]leminizi|harcamas[ıi]n[ıi]|al[ıi][şs]veri[şs]ini)\s+onayla(?:y[ıi]n(?:[ıi]z)?)?)(?!\p{L})`,
  String.raw`(?:(?:डेबिट\s+|क्रेडिट\s+)?कार्ड\s+)?(?:भुगतान|लेनदेन|पेमेंट|ट्रांजैक्शन|खरीद)\s+(?:की\s+|को\s+)?(?:पुष्टि|स्वीकृत|मंज़ूर|मंजूर|कन्फर्म|सत्यापित)\s+कर(?:ें|िए|िये)|(?:कार्ड\s+)?(?:भुक्तानी|कारोबार|खरिद)\s+(?:पुष्टि|स्वीकृत|स्वीकार|प्रमाणित)\s+गर्नुहोस्|(?:कार्ड\s+)?(?:पेमेंट|व्यवहार)(?:ची|ला|ाची)?\s+(?:पुष्टी|मंजूर)\s+करा|(?:কার্ড\s+)?(?:পেমেন্ট|লেনদেন)\s*(?:টি\s+)?(?:অনুমোদন|নিশ্চিত)\s+কর(?:ুন|ো)|(?:கார்டு\s+|அட்டை\s+)?(?:பேமெண்ட்|பேமெண்டை|கட்டணத்தை|பரிவர்த்தனையை|கொடுப்பனவை)\s+(?:உறுதிப்படுத்த|உறுதி\s*செய்ய|அங்கீகரிக்க)[\p{L}\p{M}]*|(?:කාඩ්(?:පත්)?\s+)?(?:ගෙවීම|ගනුදෙනුව)\s+(?:තහවුරු|අනුමත)\s+කරන්න|کارڈ\s+(?:ادائیگی|لین\s?دین|ٹرانزیکشن)\s+کی\s+(?:تصدیق|منظوری)|پرداخت\s+(?:با\s+کارت|کارتی)\s+را\s+ت[اأ]یید\s+کنید`,
  // "אשר" is "which" as well, so only the word that opens the sentence is the order.
  String.raw`(?:^|[\n.!:¦]\s*)אשרי?\s+(?:את\s+)?ה?(?:תשלום|עסקה|רכישה|העברה)|אשרו\s+(?:את\s+)?ה?(?:תשלום|עסקה|רכישה|העברה)|(?:[أا]ك(?:د|دي|دوا)|وافقي?)\s+(?:على\s+)?(?:ال)?(?:دفع|عملي[ةه]|شراء|معامل[ةه])(?!\p{L})|(?:დაადასტურეთ|დაადასტურე)\s+ბარათით\s+გადახდა|(?:հաստատեք|հաստատիր)\s+քարտով\s|የካርድ\s+ክፍያ(?:ውን)?\s+(?:ያረጋግጡ|ያጽድቁ)|(?:请|請)(?:确认|確認|授权|授權|批准)(?:您的|你的|本次|此次|该笔|此笔|這筆|这笔)?(?:银行卡|信用卡|借记卡|储蓄卡|銀行卡|金融卡|簽帳卡|卡片|卡)?(?:付款|支付|交易|刷卡|消费|消費)|(?:カード|クレジットカード|デビットカード)?(?:決済|お?支払い?|取引|購入)を(?:承認|確認)して(?:ください|下さい)|(?:카드\s?)?(?:결제|거래|구매|출금|이체)(?:를|을)?\s?(?:확인|승인)(?:하세요|해\s?주세요|하십시오|해\s?주십시오|이\s?필요)`,
  String.raw`(?:يرجى|الرجاء)\s+(?:الموافقة|تأكيد|اعتماد)\s+(?:على\s+)?(?:ال)?(?:عملية|دفع|شراء|معاملة)|(?:请|請)(?:确认|確認|授权|授權|批准)(?:付款|支付|交易)|(?:请|請)(?:以|用|使用|通过|通過|透过|透過|在|于|於)[^，。,¤\n]{1,24}?(?:核准|批准|授权|授權|确认|確認)|(?:承認|確認)(?:待ち|が必要|してください)|(?:승인|확인)\s?(?:요청|필요|대기)`,
].join('|') + ')', 'iu');
/** "Suspicious", "unusual", in the languages Wafra reads. */
const SUSPICIOUS = String.raw`suspicious|suspected|unusual|unrecogni[sz]ed|sospechos[oa]|inusual|suspeit[oa]|incomum|suspecte?s?|inhabituel(?:le)?|sospett[oa]|insolit[oa]|verd[äa]chtig\p{L}*|ungew[öo]hnlich\p{L}*|verdachte?|ongebruikelijke?|misst[äa]nkt?|ovanlig|mistenkelig|uvanlig|mist[æa]nkelig|us[æa]dvanlig|ep[äa]ilytt[äa]v\p{L}*|grunsamleg\p{L}*|podejrzan\p{L}+|nietypow\p{L}+|podez[řr]el\p{L}+|podozriv\p{L}+|neobvykl\p{L}+|gyan[úu]s|szokatlan|suspect[ăa]|neobi[šs]n\p{L}+|sumnjiv\p{L}*|sumljiv\p{L}*|neobi[čc]aj\p{L}+|подозрител\p{L}+|съмнител\p{L}+|сомнител\p{L}+|підозріл\p{L}+|необичн\p{L}+|сумнив\p{L}+|ύποπτ\p{L}+|ασυνήθιστ\p{L}+|dyshimt\p{L}+|kahtla(?:ne|se|st)|aizdom[īi]g\p{L}+|[įi]tartin\p{L}+|ne[įi]prast\p{L}+|[şs][üu]pheli|ola[ğg]and[ıi][şs][ıi]|[şs][üu]bh[əe]li|shubhali|күмәнді|шектүү|[şs]übheli|шубҳанок|сэжигтэй|საეჭვო|կասկածելի|חשוד[הים]*|חריג[הים]*|مشبوه[ةه]?|مريب[ةه]?|غير\s+(?:معتاد|اعتيادي)[ةه]?|مشکوک|مشكوك[ةه]?|संदिग्ध|संशयास्पद|शंकास्पद|সন্দেহজনক|சந்தேகத்திற்\p{L}+|சந்தேகத்துக்\p{L}+|සැක\s?(?:සහිත|කටයුතු)|అనుమానాస్పద|ಅನುಮಾನಾಸ್ಪದ|സംശയാസ്പദ\p{L}*|શંકાસ્પદ|ਸ਼ੱਕੀ|可疑|异常|異常|不審な|疑わしい|의심(?:스러운|되는)|비정상|น่าสงสัย|ผิดปกติ|ໜ້າສົງໄສ|ຫນ້າສົງໄສ|ຜິດປົກກະຕິ|គួរ(?:ឱ្យ|ឲ្យ|អោយ)សង្ស័យ|សង្ស័យ|သံသယ(?:ဖြစ်ဖွယ်|ရှိ)|đ[áa]ng\s+ng[ờo]|b[ấa]t\s+th[ườu]+ng|nghi\s+ng[ờo]|mencurigakan|meragukan|kahina-?hinala(?:ng)?|kaduda-?duda(?:ng)?|ya\s+kutiliwa\s+shaka|shaki\s+leh|አጠራጣሪ|iteye\s+(?:amakenga|impungenge)|mampiahiahy|verdagte|ongewone|suspeit[au]|sisp[èe]k|sospechoso`;
/** "350,000 ကျပ် သံသယဖြစ်ဖွယ် ထုတ်ယူမှု", "5.000 TL şüpheli işlem": where the sum comes first, the word stands right behind it. */
const SUSPECTED = new RegExp(String.raw`^[^\n.,;:!?。，、；：！？¤]{0,18}?(?<!\p{L})(?:${SUSPICIOUS})(?!\p{L})|^[^\n.,;:!?。，、；：！？¤]{0,8}(?:可疑|异常|異常|不審な|疑わしい|의심|น่าสงสัย|ผิดปกติ|သံသယ|គួរ|ຜິດປົກກະຕິ)`, 'iu');
/** "Hubo una transacción inusual con su tarjeta … de ¤": in the middle of the sentence, in small letters, so that no shop's name is taken for it. */
const SUSPICIOUS_BEFORE = new RegExp(String.raw`(?:(?<!\p{L})(?:${SUSPICIOUS})(?!\p{L})|ต้องสงสัย|น่าสงสัย|ผิดปกติ|可疑|不審な|疑わしい|의심\s?(?:거래|결제|스러운|되는)|သံသယ|សង្ស័យ|ໜ້າສົງໄສ|ຜິດປົກກະຕິ)[^.!?\n]*$`, 'u');
/** "輕按此處以驗證你的卡 … 的網上交易 ¤", "Tap here to approve the payment of ¤": it waits for the reader's finger. */
const TAP_TO_APPROVE = new RegExp([
  String.raw`(?<!\p{L})(?:tap|click|press|touch)\s+(?:here\s+|below\s+|this\s+)?to\s+(?:verify|approve|confirm|authori[sz]e)(?!\p{L})|(?<!\p{L})(?:toca|pulsa|presiona|toque|clique)\s+(?:aqu[íi]\s+)?para\s+(?:verificar|aprobar|aprovar|confirmar|autorizar)(?!\p{L})|(?<!\p{L})(?:appuyez|touchez|cliquez)\s+(?:ici\s+)?pour\s+(?:v[ée]rifier|approuver|confirmer|valider|autoriser)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:tocca|premi|clicca)\s+(?:qui\s+)?per\s+(?:verificare|approvare|confermare|autorizzare)(?!\p{L})|(?<!\p{L})tipp(?:e|en\s+sie)\s+(?:hier\s*)?,?\s*um\s[^.!?\n¤]{0,60}(?:zu\s+(?:best[äa]tigen|verifizieren|genehmigen)|freizugeben)|(?<!\p{L})(?:tik|klik)\s+(?:hier\s+)?om\s[^.!?\n¤]{0,60}te\s+(?:bevestigen|controleren|keuren|autoriseren)`,
  String.raw`(?:輕按|轻按|點按|点按|按此|按一下|點擊|点击|輕觸|轻触)[^，。,¤\n]{0,10}?(?:驗證|验证|核實|核实|確認|确认|批准|授權|授权)|タップして\s?(?:承認|確認|認証)|(?:탭|눌러)\p{L}{0,2}\s?(?:승인|확인|인증)|แตะ(?:ที่นี่)?เพื่อ(?:ยืนยัน|อนุมัติ)|(?<!\p{L})(?:nhấn|chạm|bấm)\s+(?:vào\s+đây\s+)?để\s+(?:xác\s+(?:nhận|thực)|phê\s+duyệt)`,
].join('|'), 'iu');
/** "Purchase request of … Open the app to approve.", "طلب شراء بمبلغ … للموافقة افتح التطبيق": where the reader has to go before anything is paid. */
const OPEN_TO_APPROVE = new RegExp([
  String.raw`(?<!\p{L})(?:open|visit|go\s+to|log\s?in\s?to|sign\s?in\s?to)\s+(?:(?:the|your|our)\s+)?(?:[\p{L}&'’.-]+\s+){0,3}app(?:lication)?\s+to\s+(?:verify|approve|confirm|authori[sz]e)(?!\p{L})|(?<!\p{L})to\s+(?:approve|authori[sz]e|confirm)(?:\s+(?:it|this|the\s+\p{L}+))?,?\s+(?:please\s+)?(?:open|log\s?in|sign\s?in|go\s+to|use)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:abr[ae]|entr[ae]|ingres[ae]|acced[ae]|acess[ae])\s+(?:(?:a|en|no|na|o|la|el|tu|su|nuestra)\s+){0,2}(?:app|aplicaci[óo]n|aplicativo|aplica[çc][ãa]o)\s+para\s+(?:aprobar|aprovar|autorizar|confirmar)\p{L}*|(?<!\p{L})para\s+(?:aprobar|aprovar|autorizar|confirmar)(?:-?l[ao]s?|-?[ao]s?)?,?\s+(?:abr|entr|ingres|acced|acess|us)[ae](?!\p{L})`,
  String.raw`(?<!\p{L})ouvrez\s+(?:l['’]\s?|votre\s+)appli?(?:cation)?\s+pour\s+(?:la\s+|le\s+|l['’]\s?)?(?:valider|approuver|confirmer|autoriser)(?!\p{L})|(?<!\p{L})pour\s+(?:la\s+|le\s+|l['’]\s?)?(?:valider|approuver|confirmer|autoriser),?\s+(?:ouvrez|connectez|rendez)(?!\p{L})|(?<!\p{L})apri\s+l['’]\s?app\s+per\s+(?:approvare|autorizzare|confermare)\p{L}*|(?<!\p{L})per\s+(?:approvar|autorizzar|confermar)\p{L}+,?\s+(?:apri|accedi|entra)(?!\p{L})`,
  String.raw`(?<!\p{L})[öo]ffne(?:n\s+sie)?\s+(?:die|deine|ihre)\s+[\p{L}-]*app[^.!?\n]{0,40}(?:freizugeben|zu\s+(?:best[äa]tigen|genehmigen|autorisieren))|(?<!\p{L})zu[mr]\s+(?:freigeben|freigabe|best[äa]tigen|best[äa]tigung|genehmigen)\s+(?:bitte\s+)?(?:die\s+)?[\p{L}-]*app\s+[öo]ffnen|(?<!\p{L})open\s+(?:de|je|uw)\s+[\p{L}-]*app\s+om[^.!?\n]{0,40}(?:goed\s+te\s+keuren|te\s+(?:bevestigen|autoriseren|accorderen))`,
  String.raw`(?<!\p{L})(?:для\s+подтверждения|чтобы\s+подтвердить|щоб\s+підтвердити|для\s+підтвердження),?\s+(?:откройте|войдите|зайдите|відкрийте|увійдіть)|(?<!\p{L})(?:откройте|відкрийте)\s+\p{L}+,?\s+(?:чтобы|щоб)\s+(?:подтвердить|підтвердити)|(?<!\p{L})onaylamak\s+i[çc]in\s+(?:\p{L}+\s+){0,2}uygulama\p{L}*|(?<!\p{L})otw[óo]rz\s+aplikacj[ęe],?\s+(?:aby|[żz]eby)\s+(?:zatwierdz|potwierdz|autoryz)\p{L}+`,
  String.raw`(?<!\p{L})(?:للموافق[ةه]|للاعتماد|للت[أا]كيد|لت[أا]كيد|لاعتماد)(?:\s+\p{L}+){0,3}?\s*[,،:]?\s*(?:[أا]فتح|[أا]دخل|سجل|[إا]ستخدم|توجه|قم\s+ب)|(?<!\p{L})(?:[أا]فتح|[أا]دخل)\p{L}*\s+(?:\p{L}+\s+){1,3}(?:للموافق[ةه]|للاعتماد|للت[أا]كيد|لت[أا]كيد|لاعتماد)(?!\p{L})`,
].join('|'), 'iu');
/** "£12.40 to Blue Door Books. Tap to confirm it was you": the same behind a sum of which nothing says that it was paid. */
export const tapsToApprove = (tail: string): boolean => TAP_TO_APPROVE.test(tail) || OPEN_TO_APPROVE.test(tail);
/** "Suspicious payment", "Şüpheli ödeme" as the heading of a notice, however it is written. */
const SUSPICIOUS_TITLE = new RegExp(String.raw`(?<!\p{L})(?:${SUSPICIOUS}|ต้องสงสัย)(?!\p{L})|ต้องสงสัย|可疑|不審な`, 'iu');
export const namesSuspicion = (title: string): boolean => SUSPICIOUS_TITLE.test(title);
export const asksToApprove = (lead: string): boolean => TO_APPROVE.test(lead) || TAP_TO_APPROVE.test(lead) || SUSPICIOUS_BEFORE.test(lead) || waitsForReader(lead);
/** "Betal ¤ til …", "Zahle ¤ an …", "Pay ¤ to …": the order on the approval screen. Languages whose order is also the noun or the past are left out. */
const PAY_IT = /(?:^|[\n.!?:]\s*)(?:betal|betala|betaal|zahle|zahlen\s+sie|bezahle|bezahlen\s+sie|[üu]berweise|[üu]berweisen\s+sie|pay|send|transfer|payez|envoyez|pague|envie|paghi|zap[łl]a[ćc]|zapla[ťt](?:te)?|pla[ťt]te|po[šs]lete|platite|plăti[țt]i|pl[ăa]te[șs]te|[öo]de(?:yin)?|g[öo]nder(?:in)?|оплатите|заплатите|переведите|сплатіть|заплатіть|платете|πληρώστε|maksa|maksake|samaksājiet|sumok[ėe]kite|borga[ðd]u|grei[ðd]du|fizessen|fizess)\s*$/iu;
const TO_SOMEBODY = /^\s*(?:to|til|till|an|aan|à|ao|para|a|al|ad|do|pro|pre|za|к|на|для|до|στ[ον]\p{L}{0,2}|lui|kom|to\s+the)\s+\S/iu;
export const ordersToPay = (lead: string, tail: string): boolean => PAY_IT.test(lead) && TO_SOMEBODY.test(tail);
/** "Pagamento aggiornato da ¤ a ¤": what was held at a filling station became what was filled; the payment itself was told before. */
export const wasUpdated = (told: string): boolean => /(?<!\p{L})(?:updated|aggiornat[oa]|actualizad[oa]|atualizad[oa]|aktualisiert|mise?\s+[àa]\s+jour|bijgewerkt|zaktualizowan[aey]|aktualizov[aá]n[aoy]?|uppdaterad|opdateret|oppdatert|p[äa]ivitetty|обновл[её]н[аоы]?|оновлен[аоиій]{0,2}|актуализиран[аоы]?|g[üu]ncellendi|ενημερώθηκε|actualizat[ăa]?|a[žz]urirano?|posodobljeno?|friss[íi]t\p{L}*|atnaujint\p{L}*|atjaunin\p{L}*|uuendatud|uppf[æa]e?rt)(?!\p{L})[^.!?\n¤]{0,16}¤[^.!?\n¤\d]{1,8}¤/iu.test(told);
/** "That's ¤ more than last month": an app comparing bills, which it told about when they were paid. */
export const comparesPayments = (text: string): boolean => /(?<!\p{L})(?:(?:more|less|higher|lower)\s+than\s+(?:last|the\s+previous|the\s+(?:week|month|quarter|year)\s+before|(?:in\s+)?(?:January|February|March|April|May|June|July|August|September|October|November|December)|your\s+usual|usual|your\s+average)|(?:up|down)\s+on\s+(?:last|the\s+previous|the\s+(?:week|month|quarter|year)\s+before|January|February|March|April|May|June|July|August|September|October|November|December|your\s+usual)|m[áa]s\s+que\s+(?:el|la)\s+(?:mes|a[ñn]o|semana)\s+(?:pasad[oa]|anterior)|de\s+(?:plus|moins)\s+que\s+(?:le\s+mois|l['’]ann[ée]e|la\s+semaine)\s+(?:derni|pr[ée]c)\p{L}+|(?:mehr|weniger)\s+als\s+(?:im\s+)?(?:letzten|vorigen|vergangenen)\s+(?:monat|jahr)|a\s+(?:mais|menos)\s+(?:do\s+)?que\s+(?:no\s+)?(?:m[êe]s|ano)\s+(?:passado|anterior)|in\s+(?:pi[ùu]|meno)\s+rispetto\s+al(?:lo|la|l['’])?\s*(?:mese|anno|settimana)\s+(?:scors[oa]|precedente)|meer\s+dan\s+(?:vorige|afgelopen)\s+(?:maand|week|jaar))(?!\p{L})/iu.test(text);
export const isSuspected = (tail: string): boolean => SUSPECTED.test(tail);

/** A budget and a limit, as folded text writes them. What is used up of one is a count of payments told before. A Danish "budgetkonto" is an account. */
const A_BUDGET = [
  String.raw`\p{L}*(?:budg|budz|budjet|budsj|buxhet|bujet)\p{L}*|buget\p{L}*|bjudzet\p{L}*|butce\p{L}*|budce\p{L}*|byudjet\p{L}*|\p{L}*eelarve\p{L}*|rozpoct\p{L}*|proracun\p{L}*|orcament\p{L}*|presupuest\p{L}*|pressupost\p{L}*|bajet\p{L}*|belanjawan|anggaran\p{L}*|badyet|ngan\ssach`,
  String.raw`koltseg(?:keret|vet)\p{L}*|бюджет\p{L}*|буџет\p{L}*|προυπολογισμ\p{L}*|\p{L}*תקציב\p{L}*|\p{L}*(?:ميزاني|بودجه|بجٹ)\p{L}*`,
].join('|');
const A_CEILING = [
  String.raw`\p{L}*limi[te]\p{L}*|limiit\p{L}*|\p{L}*rahmen\p{L}*|\p{L}*(?:grans|grense|graense|grenze)\p{L}*|\p{L}*keret\p{L}*|\p{L}*raja(?:sta|lta|a|n)?\p{L}*|okvir\p{L}*|plafond\p{L}*|cupo|kuota|kvot\p{L}*|quotas?|had|kikomo|(?:ma)?lengo|han\smuc`,
  String.raw`л[иі]м[иі]т\p{L}*|ορι(?:ο|ου|α|ων)|\p{L}*(?:מסגרת|תקרת)\p{L}*|\p{L}*سقف\p{L}*|(?:ال)?حد(?:ك|ود|ي|كم|ودك|ه)?`,
].join('|');
export const A_LIMIT = `${A_BUDGET}|${A_CEILING}`;
const NO_POCKET = String.raw`(?!\p{L})(?<!konto\p{L}*)(?!\s(?:accounts?|cards?|pots?|konto|cuenta|compte|carte|conta|conto)(?!\p{L}))`;
/** "You've spent $124.00" + "of your (¤) dining budget", "12,40 €" + "deines Monatsbudgets", "124 €" + "budjetistasi". */
const LEFT_OVER = String.raw`(?:left|free|rest\p{L}*|remain\p{L}*|avail\p{L}*|verf\p{L}*|disp\p{L}*|kalan|kvar|igjen|tilbage|ostal\p{L}*|остал\p{L}*|остан\p{L}*|доступ\p{L}*|залиш\p{L}*|sisa|baki|con\slai|(?:ال)?(?:متاح|متبقي|باقي|متوفر)\p{L}*)(?!\p{L})`;
const usedOf = (list: string, more = '(?!)'): RegExp => new RegExp(String.raw`^[\d.,\s]*(?:\p{Sc}|(?!${LEFT_OVER})[\p{L}'’.]{1,6}(?:-\p{L}{1,3})?)?\s?(?:${[
  String.raw`(?:of|out\sof|from|against|towards?|de|du|des|sur|del|dels|do|da|dos|das|di|dei|dal|della|din|von|aus|deines|ihres|eures|van|uit|av|af|fra|fran|ze?|zo|od|iz|sa?|от|од|из|со?|з|зі|із|від|απο|dari|daripada|tu|trong|ng|kutoka|kwenye|ya|من|از|מתוך)\s(?:[\p{L}'’]+\s){0,3}?(?:[^\s\p{L}]{0,3}\s?\d[\d.,\s]*(?:\p{Sc}|[\p{L}.]{1,4})?\s)?(?:[\p{L}&'’-]+\s){0,4}?(?:${list})`,
  String.raw`(?:of|out\sof|de|du|del|do|di|dello|ihres|deines|von|van|av|af|z|ze|от|из)\s(?:[\p{L}'’]+\s){0,3}?(?:overdr\p{L}*|decouvert|descubierto|scoperto|fido|dispo|dispositions?\p{L}*|dispokredit\p{L}*|дебет\p{L}*|овердрафт\p{L}*|(?:isa|atm|cash|withdrawal|fair\suse|fee-free|roaming)\s(?:\p{L}+\s)?allowance)`,
  // "budjetistasi", "költségkeretedből", "מהתקציב": the word says "of" itself.
  String.raw`(?:[\p{L}'’-]+\s){0,3}?(?=\p{L}*(?:(?:sta|lta)\p{L}*|b[eo]l)(?!\p{L})|מ)(?:${list})`,
].join('|')})${NO_POCKET}|${more}`, 'u');
const OF_A_BUDGET = usedOf(A_BUDGET, String.raw`^[\d.,\s]*(?:บาท|฿)?\s?(?:ไป\s?)?(?:จาก|ของ)\s?งบ`);
const OF_A_CEILING = usedOf(A_CEILING, String.raw`^[\d.,\s]*(?:บาท|฿)?\s?(?:ไป\s?)?(?:จาก|ของ)\s?วงเงิน`);
/** "Aylık bütçenizden" + "¤ harcadınız", "अपने बजट में से" + "₹…", "今月の予算のうち", "本月预算已使用", "이번 달 예산 중". */
const BUDGET_USED = /(?<!\p{L})\p{L}*(?:butce|budce)\p{L}*(?:dan|den|in|nin|un)\s\p{Sc}?$|बजट\s(?:में\sसे|से|का|के)\s?\p{Sc}?$|予算(?:のうち|から|の中から|より)、?\s?\p{Sc}?$|(?:预算|預算)(?:已经?|中)?(?:使用|用|花|消费|消費|支出)(?:了|掉)?\s?\p{Sc}?$|예산\s?(?:중|에서|의)\s?\p{Sc}?$/u;
const CEILING_USED = /(?<!\p{L})\p{L}*limit\p{L}*(?:dan|den|in|nin|un)\s\p{Sc}?$|(?:सीमा|लिमिट)\s(?:में\sसे|से|का|के)\s?\p{Sc}?$|(?:限度額|利用可能枠)(?:のうち|から|の中から|より)、?\s?\p{Sc}?$|(?:额度|額度|限额|限額)(?:已经?|中)?(?:使用|用|花|消费|消費|支出)(?:了|掉)?\s?\p{Sc}?$|한도\s?(?:중|에서|의)\s?\p{Sc}?$/u;
/** Whether the sum between these two pieces only tells how much of a budget or a limit is used up. A shop or a card behind "deducted from your limit" makes that a payment. */
export const countsOfALimit = (before: string, after: string): 'budget' | 'limit' | null => {
  // "Amount: 50 SAR⏎Available limit: 9,950 SAR": the next line has a sum of its own. "… $124.00⏎of your dining budget" runs on.
  const [lead, tail] = [foldText(before.slice(-60)), foldText(after.slice(0, 120).replace(/\n(?!\s?\p{Ll})[\s\S]*/u, ''))];
  return OF_A_BUDGET.test(tail) || BUDGET_USED.test(lead) ? 'budget' : OF_A_CEILING.test(tail) || CEILING_USED.test(lead) ? 'limit' : null;
};

/** "The overdraft fee charged to your account will be £5.00": the figure itself is still to come. */
export const WILL_BE = /(?<!\p{L})(?:will|shall|is\s+going\s+to)\s+(?:now\s+)?be\s*(?:only\s+)?¤|(?<!\p{L})(?:wird|werden)\s+¤\s+(?:betragen|kosten)|(?<!\p{L})(?:sera|ser[áa]|serán|sarà|serão)\s+(?:de\s+|di\s+)?¤/iu;
/** "… geschickt bekommen", "gestuurd gekregen", "fått överfört": the reader is the one it was sent to, though the sentence opens with "you have". */
export const GOT_SENT = /(?<!\p{L})(?:(?:geschickt|gesendet|gesandt|(?:ü|ue|u)berwiesen|transferiert|ausgezahlt|gezahlt|bezahlt)\s+(?:bekommen|erhalten|gekriegt)|(?:toe)?(?:gestuurd|overgemaakt|overgeboekt|gestort|betaald)\s+gekregen|f[åa]tt?(?:et)?\s+(?:tilsendt|overført|sendt|skickat|överfört))(?!\p{L})/iu;
/**
 * No bank says "I", "my" or "me" of its customer's money. "Me" is "with" in Albania ("me kartë", "me telefon"), so it takes the English word
 * before it or the Romance verb behind it; "mes" is a month in Spain, and "Mon 12 Oct" a day.
 */
const FIRST_PERSON = new RegExp(`(?<![\\p{L}'’])(?:${[
  '(?<=(?<!\\p{L})(?:to|for|with|from|by|of|on|and|let|pay|pays|paid|owe[sd]?|sen[dt]|gave|give|len[dt]|tell|told|ask|asked|help|got|get|cost|made|make|remind|buy|bought|treat|treated|charged?|reimbursed?|stuur|betaal|leen|per|con)\\s)me',
  'me(?=\\s+(?:(?:lo|la|los|las|le|te|os|as)\\s+)?(?:pag(?!es[ëe])\\p{L}+|env[ií]\\p{L}*|deb(?!it)\\p{L}+|dev\\p{L}+|doi\\p{L}*|mand\\p{L}+|transf(?!ert)\\p{L}+|cobr\\p{L}+|prest\\p{L}+|compr\\p{L}+|pas(?:[oó]|aste|ou|sou)|regal\\p{L}+|invit\\p{L}+|di[oó]|diste|deu|deram|h?an?|has|hai|rembours\\p{L}+|vers\\p{L}+|envoie\\p{L}*|paie\\p{L}*)(?!\\p{L}))',
  "my|mine|ich|mir|mich|mein(?:e[mnrs]?)?|hab|j['’]ai|moi|mon(?![.,]?\\s*\\d)|mes(?!\\s+(?:de|del|pasado|anterior|actual|passat)(?!\\p{L}))(?<!(?:al|del|este|ese|por|cada|un|el|por)\\s+mes)|yo|he|mis|mio|eu|meu|minha|ik|mij|mijn|jag|jeg|mitt",
  'ho(?=\\s+(?:gi[àa]\\s+|appena\\s+|solo\\s+|anche\\s+)?\\p{L}{1,}(?:ato|uto|ito|eso|sso|sto|tto|rto|nto)(?!\\p{L}))', 'pagu(?:ei|é)|gast(?:ei|é)|compr(?:ei|é)|mand(?:ei|é)|envi(?:ei|é)|transfer(?:i|í)|receb[ií]|recib[ií]',
  '(?:zapłaci|kupi|wysła|wyda|dosta|przela)ł[ae]m', 'zaplatila?\\s+js?[eo]m|jsem\\s+zaplatila?|zaplatila?\\s+som|plati(?:o|la)\\s+sam|sam\\s+plati(?:o|la)', 'я|мне|меня|мені|мене', 'ödedim|harcadım|gönderdim|yatırdım|bana|benim',
  'أنا|انا|لقد\\s+دفعت', 'मैंने|मेरे|मेरा|मुझे', 'میں\\s+نے|میرا|مجھے|پرداخت\\s+کردم|خریدم', 'আমি|আমার|আমাকে', 'aku|gue', 'ako', 'εγώ|πλήρωσα|αγόρασα|έστειλα', 'fizettem|vettem|küldtem', 'maksoin|ostin|lähetin|minä', 'שילמתי|קניתי|אני',
].join('|')})(?!\\p{L})|払った(?:よ|から|ので|けど|ね)|(?:俺|私|僕)が|내가\\s|제가\\s|나는\\s|我(?![行司们們的国國])`, 'iu');
/** "I" with what somebody did. Alone the letter is "in" in Sweden, "and" in Poland, and the Roman numeral of a mall. */
const I_DID = /(?<![\p{L}'’])(?:I['’](?:ve|m|d|ll)|[Ii]\s+(?:(?:just|have|had|already|only|also|really|finally|still)\s+)*(?:paid|spent|got|bought|sent|have|had|was|am|will|need|want|owe|lent|think|love|can|could|did|do|don['’]t|ordered|used|received|saw|went|left|put|made|picked|took|found|hope|know|forgot|gave|tried|charged|booked))(?!\p{L})/u;
/** "EU", "MIR", "Mijn ING", "My Barclays", "my.uzcard.uz": letters that stand for something, and what an app or its address is called. */
const NO_PRONOUN = /(?<!\p{L})(?:\p{Lu}{2,}(?!\p{L})|(?:[Mm]y|[Mm]ein|[Mm]on|[Mm]i|[Mm]ijn|[Mm]in|[Mm]eu)[.-](?=\p{L})|(?:My|Mein|Mon|Mi|Mijn|Min|Mitt|Meu|Minha)\s+(?=\p{Lu}))/gu;
/** "Bhai Rs.5000 aap ke account mein …", "Yaar …", "Перевела тебе …": how friends and family write, and no bank. */
const AMONG_FRIENDS = /^\P{L}*(?:bhai(?:ya|jaan)?|yaar|bhabhi|dude|mum|mom|dad|habibi|habibti|schatz|liebling|kanka)(?![\p{L}'’])(?!\s*(?:bank|pay|money)(?!\p{L}))|(?<!\p{L})(?:тебе|тебя|твой|твою|твоя|твоей)(?!\p{L})/iu;
/** Whether the sentence that tells of the money was written by a person: a text whose sender is no bank, or that has none. */
export const wroteAPerson = (told: string): boolean => speaksAsI(told) || AMONG_FRIENDS.test(told);
/** Somebody writes of what they themselves paid, in an app's chat or above a notice. */
export const speaksAsI = (text: string): boolean => I_DID.test(text) || FIRST_PERSON.test(text.replace(NO_PRONOUN, ' '));

/**
 * A mobile or other ordinary telephone number as the sender. Anyone can write from one, so what it says about money is asked
 * about. Not the short codes, the toll-free numbers of North America and the corporate numbers of China (106…) and Korea
 * (15xx-xxxx) that banks do use.
 */
export const isPrivateNumber = (sender: string | null | undefined): boolean => {
  const text = (sender ?? '').trim();
  if (!/^\+?[\d\s().-]+$/.test(text)) return false;
  const digits = text.replace(/\D/g, '');
  // Longer than any telephone number of South Africa, and the lines Iran keeps for companies (+98 2000 …; blu writes from 0999 998 7641).
  if (/^27\d{10,}$/.test(digits) || /^98(?:[1-5]000|9000)\d{2,}$/.test(digits) || digits === '989999987641') return false;
  return digits.length >= 9 && !/^(?:86)?106\d{5,}$/.test(digits) && !/^(?:82)?0?1[5-9]\d{6}$/.test(digits) && !/^1?8(?:00|33|44|55|66|77|88)\d{7}$/.test(digits);
};

/** Whoever wants to be rung or written to: the number behind it is the bank's, and has to be the same every time. */
export const RINGS = new RegExp([
  String.raw`(?<!\p{L})(?:call|dial|ring|whats?\s?app|contact|help\s?line|hot\s?line|tel|llam\p{L}*|marc\p{L}+|ligue|ligar|appele[zr]|contactez|anrufen|rufen|bel(?:len)?|chiam\p{L}+|contatt\p{L}+|zadzwo\p{L}+|zavol\p{L}+|hívj\p{L}+|sunați|звоните|позвоните|дзвон\p{L}+|зателефонуйте|arayın\p{L}*|arayin\p{L}*|hubungi|tawag\p{L}*|tumawag|gọi|piga|wac)(?!\p{L})`,
  String.raw`اتصل|الاتصال|تماس|致电|致電|拨打|撥打|來電|来电|客服|문의|고객센터|โทร|কল|कॉल|संपर्क|அழை|కాల్|חייג|התקשר|ደውል`,
].join('|'), 'giu');
/** "If it wasn't you, ring 0800 000 0000", "Nao foi voce? Ligue 0800 …": words to ring somebody, and the number in the same line. */
export const givesNumberToRing = (source: string): boolean => [...source.matchAll(RINGS)].some(({ 0: word, index }) =>
  /^[^\n]{0,48}?(?<![\p{L}\d])\+?\(?\d(?:[\s().-]{0,2}\d){6,}/u.test(source.slice(index! + word.length)));

/** One to four words with a capital that open a sentence: a person, or a company. The words behind them are tested without regard to capitals. */
const SOMEBODY = /^[^\p{L}¤]*((?:\p{Lu}[\p{L}\p{M}'’.&-]*\s){1,4})/u;
const NOBODY = /^(?:you|your|we|our|i|it|this|that|the|card|visa|mastercard|payment|purchase|transfer|se|ya|has|hemos|nous|vous|wir|sie|du|ihr|er|es|noi|abbiamo|autopay|today|total|вы|ты|мы|ви|ти|ми)$/iu;
/**
 * "Você pagou ¤ a …", "Usted gastó ¤", "Lei ha speso ¤", "U heeft ¤ betaald", "Pani zapłaciła ¤": the polite word for the reader, which
 * goes with the verb of a third person. The short ones, which are people's names as well, only with their verb.
 */
const YOU_POLITELY = new RegExp(String.raw`^[^\p{L}¤]*(?:` + [
  String.raw`voc[êe]s?|usted(?:es)?|uds?\.?|vds?\.?|vost[èe]s?|vostede|t[úu]|vos|jij|je|jy|[öo]n[öo]k|ön|siz(?:ler)?|сиз|сіз|вие|шумо|pa[ńn]stwo|dvs\.?|dumneavoastr[ăa]|j[ūu]s|teie|anda|kamu|awak|qu[ýy]\s+kh[áa]ch|wewe|ikaw|դուք|εσείς|þ[úu]`,
  String.raw`lei\s+ha|u\s+(?:heeft|hebt|betaalde|ontving|kreeg)|ni\s+har|de\s+har|te\s+(?:olette|maksoitte)|vi\s+(?:ste|har)|vy\s+(?:jste|ste)|b[ạa]n\s+(?:đ[ãa]|v[ừu]a|da|vua|nh[ậa]n)|ju\s+(?:keni|paguat|d[ëe]rguat|mor[ëe]t|pranuat|shpenzuat|bl[ëe]t)`,
  String.raw`pani?\s+(?:zap[łl]aci[łl]|wyda[łl]|op[łl]aci[łl]|dokona[łl]|otrzyma[łl]|przela[łl]|wys[łl]a[łl]|kupi[łl]|wyp[łl]aci[łl]|wp[łl]aci[łl])a?`,
].join('|') + String.raw`)(?!\p{L})`, 'iu');
/** Whether the sentence opens with somebody's name and goes on with one of these words. */
const bySomebody = (marked: string, goesOn: RegExp): boolean => {
  if (YOU_POLITELY.test(marked)) return false;
  const head = SOMEBODY.exec(marked);
  if (!head) return false;
  const names = head[1].trim().split(' ');
  // "You've just spent …".
  if (names.some((name) => NOBODY.test(name.split(/['’]/)[0]))) return false;
  let at = head[0].length - head[1].length;
  return names.some((name) => { at += name.length + 1; return goesOn.test(marked.slice(at)); });
};
/** "Ana ha recibido tu Bizum de ¤", "Anna hat deine ¤ erhalten", "Tom accepted your ¤": the reader's money, in somebody else's hands. */
const REACHED_THEM = new RegExp('^(?:' + [
  String.raw`(?:(?:has|have|just|now|already)\s+){0,2}(?:received|accepted|claimed|collected|got|has)\s+(?:your|the)\s+(?:¤|transfer|money|funds|e-?transfer|interac|zelle)`,
  String.raw`(?:ya\s+)?(?:ha\s+)?(?:recibido|recibi[óo]|aceptado|acept[óo]|cobrado|cobr[óo]|tiene)\s+(?:ya\s+)?(?:tus?|sus?)\s+(?:¤|bizum|transferencia|dinero|env[íi]o)`,
  String.raw`(?:j[áa]\s+)?(?:recebeu|aceitou|resgatou|tem)\s+(?:j[áa]\s+)?(?:os?\s+|as?\s+)?(?:seu|sua|teu|tua)s?\s+(?:¤|pix|transfer\p{L}+|dinheiro)`,
  String.raw`(?:ja\s+)?(?:t[ée]|ha\s+(?:rebut|acceptat|cobrat))\s+(?:ja\s+)?(?:els?\s+teus?|la\s+teva|els?\s+seus?|la\s+seva|els?\s+vostres?|la\s+vostra)\s+(?:¤|bizum|transfer[èe]ncia|diners)`,
  // "Carla Vidal ja té els 85,00 €", "Célia Nhantumbo já tem 8.000 MT na conta": theirs now.
  String.raw`(?:ja\s+t[ée]\s+(?:els\s+)?|ya\s+tiene\s+(?:los\s+)?|j[áa]\s+tem\s+(?:os\s+)?|ha\s+gi[àa]\s+(?:i\s+)?|a\s+d[ée]j[àa]\s+(?:les\s+)?|already\s+has\s+(?:the\s+)?|now\s+has\s+(?:the\s+)?|are\s+deja\s+(?:cei\s+)?|ma\s+ju[żz]\s+|m[áa]\s+u[žz]\s+|hat\s+(?:jetzt|bereits|schon)\s+(?:die\s+)?|heeft\s+(?:nu|al)\s+(?:de\s+)?|har\s+(?:nu|redan|allerede|nå)\s+(?:de\s+)?)¤`,
  String.raw`a\s+(?:(?:bien|déjà|deja)\s+)?(?:re[çc]u|accept[ée]|encaiss[ée])\s+(?:ton|ta|tes|votre|vos)\s+(?:¤|virement|argent|transfert|paylib|wero|envoi)`,
  String.raw`ha\s+(?:gi[àa]\s+)?(?:ricevuto|accettato|incassato)\s+(?:(?:il|la|i)\s+)?(?:tuo|tua|tuoi|suo|suoi|vostro)\s+(?:¤|bonifico|soldi|denaro|trasferimento)`,
  String.raw`a\s+primit\s+(?:cei\s+|banii\s+|suma\s+de\s+|transferul\s+(?:t[ăa]u|dvs\.?|dumneavoastr[ăa])|(?:¤\s+)(?=(?:trimi[șsş]i|de\s+la\s+(?:tine|dvs|dumneavoastr[ăa]))))`,
  // Haitian Creole and Papiamento.
  String.raw`(?:(?:deja|fèk|te|gen\s+tan)\s+)?(?:jwenn|resevwa|touche|gen)\s+(?:¤\s+ou\s+(?:yo|a|an|la|voye|te\s+voye)|(?:lajan|transfè)\s+ou(?!\p{L}))`,
  String.raw`a\s+(?:haña|hana|risib[íi]|ricibi)\s+(?:e\s+)?(?:¤\s+(?:di|ku|cu)\s+bo(?!\p{L})|bo\s+(?:¤|transferencia|placa|sèn))`,
  String.raw`(?:hat|haben)\s+(?:die\s+)?(?:(?:deine?n?|ihre?n?|eure?n?)\s+)(?:¤|überweisung|geld|betrag|zahlung)[^.!?]{0,30}\s(?:erhalten|bekommen|angenommen|empfangen)`,
  String.raw`(?:hat|haben)\s+(?:die\s+)?¤\s+(?:erhalten|bekommen|angenommen|empfangen)(?=[^.!?]{0,20}(?:von\s+(?:dir|ihnen|euch)|[.!]|$))`,
  String.raw`(?:heeft|hebben)\s+(?:zojuist\s+|net\s+)?(?:je|jouw|uw)\s+(?:¤|overboeking|geld|bedrag|overschrijving|betaling)[^.!?]{0,30}\s(?:ontvangen|geaccepteerd|aangenomen)`,
  String.raw`(?:(?:ju[żz]\s+)?(?:otrzyma[łl]a?|odebra[łl]a?|przyj[ąę][łl]a?|dosta[łl]a?|ma)|ma\s+ju[żz])\s+(?:ju[żz]\s+)?(?:twoje|twój|twoj|twoją|twoja|twoich|pa[ńn]stwa)\s+(?:¤|przelew|pieni[ąa]dze|blik)`,
  String.raw`(?:har\s+(?:(?:n[åu]|just|allerede|redan)\s+)?(?:mottagit|fått|fået|tagit\s+emot|mottatt|modtaget|hentet)|fikk|fik|fick|mottok|modtog|mottog)\s+(?:din|dina|dine|ditt|dit)\s+(?:¤|betaling|betalning|overførsel|overføring|överföring|penge|penger|pengar)`,
  String.raw`(?:hefur\s+(?:fengið|móttekið|tekið\s+við)|fékk|tók\s+við)\s+(?:¤\s+(?:frá\s+(?:þér|yður)|þín\p{L}*)|(?:greiðslu|millifærslu)\p{L}*\s+(?:þín\p{L}*|frá\s+þér))`,
  String.raw`(?:(?:on\s+)?(?:saanut|vastaanottanut|hyväksynyt)|sai|vastaanotti|hyväksyi)\s+(?:(?:lähettämäsi|siirtämäsi|maksamasi|sinulta)\s+¤|¤\s+sinulta|(?:maksusi|siirtosi|rahasi))`,
  String.raw`(?:(?:u[žz]\s+)?(?:p[řr]ijala?|obdr[žz]ala?|obdr[žz]ela?|dostala?|m[áa])|m[áa]\s+u[žz])\s+(?:u[žz]\s+)?(?:va[šs](?:i|e|u|ich)|tv(?:oje|ou|oju|[ýo]ch|ojich))\s+(?:¤|platbu|pen[íi]ze|peniaze)`,
  String.raw`megkapta\s+(?:az?\s+)?(?:(?:[öo]n(?:t[őo]l)?|t[őo]led|k[üu]ld[öo]tt|[áa]tutalt|elk[üu]ld[öo]tt|utalt)\s+){0,2}(?:¤|utal[áa]s[áa]?t|p[ée]nzt)`,
  String.raw`je\s+(?:(?:upravo|pravkar|ve[ćc])\s+)?(?:primi(?:o|la)|dobi(?:o|la)|prejel[ai]?|dobil[ai]?|preuze(?:o|la))\s+(?:va[šs]ih|tvojih|va[šs]u|tvoju|va[šs]e|tvoje|va[šs]|tvoj)\s+(?:¤|uplatu|transfer|pla[čc]ilo|novac|denar)`,
  String.raw`(?:је\s+(?:управо\s+)?(?:примио|примила|добио|добила)|(?:ги\s+|го\s+)?(?:доби|прими|получи|прие))\s+(?:твоите|вашите|вашия|твоя|ваших|твојих|вашу|твоју)\s+(?:¤|превод|уплату|уплатата|парите|новац)`,
  String.raw`(?:έλαβε|πήρε|αποδέχτηκε|αποδέχθηκε)\s+(?:(?:τα|το|τη|την)\s+)?(?:¤\s+(?:σου|σας|που\s+έστειλ\p{L}+|από\s+(?:εσένα|εσάς|σένα|σας))|(?:χρήματα|μεταφορά|πληρωμή)\s+(?:σου|σας))`,
  String.raw`(?:(?:on\s+)?(?:k[äa]tte\s+)?saanud|sai(?:\s+k[äa]tte)?|v[õo]ttis\s+vastu)\s+(?:sinu|teie)\s+(?:¤|makse|[üu]lekande|raha)`,
  String.raw`(?:ir\s+)?sa[ņn][ēe]m(?:a|usi|is)\s+(?:j[ūu]su|tavus?|tavu)\s+(?:¤|maks[āa]jumu|p[āa]rskait[īi]jumu|naudu)`,
  String.raw`(?:jau\s+)?gav(?:o|usi|[ęe]s)\s+(?:j[ūu]s[ųu]|tavo)\s+(?:¤|mok[ėe]jim[ąa]|pervedim[ąa]|pinigus)`,
  String.raw`(?:получил|принял|отримав|отримал|прийняв|прийнял)\p{L}*\s+(?:ваш|тво)\p{L}*\s+(?:¤|перевод|переказ|деньг\p{L}*|кошти)`,
  String.raw`(?:gönderdiğin(?:iz)?|yolladığın(?:ız)?|göndərdiyin(?:iz)?|köçürdüyün(?:üz)?|siz\s+(?:yuborgan|o[‘’'ʻ]?tkazgan)|сіз\s+(?:жіберген|аударған)|сиз\s+(?:жөнөткөн|которгон)|siz(?:iň)?\s+(?:iberen|geçiren)|таны\s+(?:илгээсэн|шилжүүлсэн))\s+¤\S{0,8}\s+(?:хүлээн\s+)?(?:aldı|kabul\s+etti|teslim\s+aldı|qəbul\s+etdi|oldi|qabul\s+qildi|алды|қабылдады|кабыл\s+алды|aldy|авлаа|авсан)`,
  String.raw`(?:(?:telah|sudah|dah)\s+)?(?:menerima|terima)\s+(?:(?:transfer(?:an)?|kiriman|uang|pindahan|bayaran|wang)(?:mu(?!\p{L})|\s+(?:kamu|anda|awak))|¤\s+(?:kiriman|transferan|pindahan)(?:mu(?!\p{L})|\s+(?:kamu|anda|awak)))`,
  String.raw`(?:đã\s+)?nhận(?:\s+được)?\s+¤\s+(?:(?:do|mà)\s+)?(?:bạn|quý\s+khách|anh|chị)\s+(?:(?:vừa|đã)\s+)?(?:gửi|chuyển)`,
  String.raw`(?:amepokea|imepokea)\s+(?:¤\s+(?:kutoka\s+kwako|uliyo(?:tuma|mtumia)|zako)|(?:pesa|malipo)\s+(?:yako|zako))`,
].join('|') + ')', 'iu');
/**
 * The same where no capital opens a name, or the name does not come first: "استلمت سارة ¤ منك", "नेहा को आपके ¤ मिल गए", "한지민님이
 * 내가 보낸 ¤을 받았어요", "Natanggap na ni Rowena ang ¤ mo".
 */
const REACHED_THEM_TOO = new RegExp([
  // "R250.00 landed with Ana Lima".
  String.raw`¤\s+(?:(?:has|have)\s+)?(?:(?:just|now)\s+)?(?:landed|arrived|is\s+(?:now\s+)?)\s*(?:safely\s+)?with\s+(?!(?:you|us|your|our|the|an?|this|that|no|all|any|immediate|effect)(?!\p{L}))\p{L}`,
  String.raw`(?<!\p{L})(?:[اأ]?ستلم|تسل[ّ]?م)(?:ت)?\s+(?!\p{L}*(?:حساب|بطاق|محفظ))(?:\p{L}+\s+){1,4}?(?:حوالتك|تحويلك|(?:مبلغ\s+)?¤\s+(?:منك|الذي\s+[أا]رسلته|التي\s+[أا]رسلتها|المرسل))(?!\p{L})`,
  String.raw`(?<!\p{L})(?:קיבל[הו]?|קבל[הו]?)\s+(?:(?:את\s+)?(?:ה-?)?¤\s+(?:ש(?:שלחת|העברת)|ממך)|ממך\s+¤|את\s+(?:ההעברה|הכסף)\s+(?:שלך|ששלחת))`,
  String.raw`¤\s+(?:ارسالی\s+)?شما\s+را\s+دریافت\s+کرد|(?:پول|مبلغ)\s+(?:ارسالی\s+)?شما\s+را\s+دریافت\s+کرد`,
  String.raw`کو\s+آپ\s+(?:کے|کی|کا)\s+(?:بھیج\p{L}*\s+(?:ہوئے\s+|گئے\s+|گئی\s+)?)?(?:¤|رقم|پیسے)\s+(?:مل|موصول)`,
  String.raw`को\s+आपके?\s+(?:भेजे\s+(?:हुए\s+|गए\s+)?)?(?:¤|पैसे|रुपये)\s+मिल`, String.raw`(?:यांना|ला)\s+तुमचे\s+(?:¤|पैसे)\s+मिळाले`, String.raw`तुमचे\s+(?:¤|पैसे)\s+(?:(?!तुम्हाला)[\p{L}\p{M}.]+\s+){1,4}?(?:यांना|ला)\s+मिळाले`, String.raw`आपके\s+(?:¤|पैसे)\s+(?:[\p{L}\p{M}.]+\s+){1,4}?को\s+मिल`, String.raw`(?:तक|के\s+पास)\s+आपके\s+(?:¤|पैसे)\s+पह[ुु][ंँ]च`, String.raw`(?:यांच्यापर्यंत|यांच्याकडे)\s+तुमचे\s+(?:¤|पैसे)\s+पोहोच`, String.raw`(?:ले|लाई)\s+तपाईं(?:ले|को)\s+(?:पठाएको\s+)?¤\s+(?:प्राप्त|पा)`,
  String.raw`আপনার\s+(?:পাঠানো\s+)?(?:¤|টাকা)\s+পেয়েছেন`, String.raw`உங்கள்\s+¤\s+(?:ஐ\s+)?பெற்ற`, String.raw`உங்கள்\s+(?:¤|பணம்)\s+(?:[\p{L}\p{M}.]+\s+){1,4}?(?:சென்றடைந்த|சென்று\s+சேர்ந்த|கிடைத்த)`, String.raw`(?:අතට|වෙත|ගිණුමට)\s+ඔබේ\s+(?:¤|මුදල)\s*(?:ක්\s+)?(?:පත්\s+වු|ළඟා)`, String.raw`আপনার\s+(?:¤|টাকা)\s+(?:[\p{L}\p{M}.]+\s+){1,4}?(?:পেয়েছেন|কাছে\s+পৌঁছ)`,
  String.raw`მიიღო\s+(?:თქვენი|შენი|თქვენგან|შენგან)\s+(?:¤|გადმორიცხვა|გზავნილი)`, String.raw`(?:ստացավ|ստացել\s+է)\s+(?:ձեր|քո|ձեզանից|քեզանից)\s+(?:ուղարկած\s+)?¤`,
  String.raw`(?:对方|對方|朋友|收款人|收款方|好友)已?(?:经|經)?(?:成功)?(?:确认|確認)?(?:收款|收到|收取|领取|領取|接收|收下)`,
  // "阿杰已收款，转账金额¤", "¤已轉入林佩珊的帳戶": the reader's money, now with somebody named.
  String.raw`(?<!\p{L})(?![您你本])\p{L}{1,12}?已(?:经|經)?(?:确认|確認)?收(?:款|钱|錢)(?=[，,。\s]*(?:(?:转账|轉賬|轉帳)?(?:金额|金額)[:：]?\s?)?¤)`,
  String.raw`¤\s?已(?:经|經|成功)?(?:转入|轉入|进入|進入|存入|汇入|匯入)\s?(?![您你閣阁本]|(?:活期|定期|储蓄|儲蓄|信用|银行|銀行|零[钱錢]|[数數]字|[个個]人|[贵貴]|指定|[绑綁]定|尾[号號]|理[财財]|[余餘][额額]|[电電]子|[证證]券|支付[宝寶]|微信|我))\p{L}{2,12}的(?:[账帳賬][户戶]|[户戶]口|[钱錢]包)`,
  // "ብር 1,200 ለሄለን መኮንን ደርሷል", "$15 waxaa heshay Khadra Yuusuf", "Ar 5 000 tonga any amin'i Fara".
  String.raw`¤\s+ለ(?!እርስዎ|ሂሳብዎ)[\p{L}\p{M}. ]{3,40}?\s+(?:ደርሷል|ደርሶታል|ደርሷታል)|ለ(?!እርስዎ|ሂሳብዎ)[\p{L}\p{M}. ]{3,40}?\s+¤\s+(?:ደርሷል|ደርሶታል|ደርሷታል)`,
  String.raw`¤\s+waxaa\s+(?:heshay|helay)\s+\p{Lu}`, String.raw`¤\s+(?:yageze|yagezeyo)\s+kuri\s+(?!konti\s+y(?:awe|anyu))\p{Lu}`, String.raw`¤\s+tonga\s+any\s+amin`, String.raw`¤\s+(?:zimefika|imefika|zimemfikia|imemfikia)\s+(?:kwa\s+)?\p{Lu}`,
  String.raw`さんが\s?(?:(?:あなた|お客さま|お客様)(?:からの|の|が送った|から)\s?)?¤\s?(?:を|の送金を)?\s?(?:受け?取|受領)`,
  String.raw`님[이께]\s?(?:서\s?)?(?:(?:내가|회원님이|고객님이|제가)\s?(?:보낸|송금한|이체한)\s?)?¤\s?(?:을|를)?\s?(?:받았|받으셨|수령)`,
  // "조은별님에게 ¤이 전달되었어요"
  String.raw`(?<!고객|회원|손)님(?:에게|께)\s?¤\s?[이을]?\s?(?:전달|전송|송금|이체|보내)(?:되었|됐|했|하였|드렸)`,
  String.raw`ได้รับ(?:เงิน)?(?:โอน)?\s*¤\s*(?:จาก(?:คุณ|ท่าน)|ของ(?:คุณ|ท่าน)|ที่(?:คุณ|ท่าน)(?:โอน|ส่ง))`, String.raw`(?:ผู้รับ|ปลายทาง)ได้รับเงิน`,
  String.raw`(?<!\p{L})(?:na-?)?natanggap\s+na\s+ni\s+\p{Lu}[\p{L} .]{1,30}?\s+ang\s+(?:¤|padala|pera|ipinadala)`, String.raw`(?<!\p{L})pumasok\s+na\s+sa\s+account\s+ni\s`,
].join('|'), 'iu');
/** "Ingrid Moen har mottatt ¤" under "Overføringen din er fremme": whose money it was is said beside it. */
const THEY_GOT = new RegExp(String.raw`^(?:(?:jau|juba|ju[żz]|u[žz]|ve[ćc]|že|вече|уже|вже|веќе|већ|allerede|redan|jo|j[áa]|ya|ja|gi[àa]|d[ée]j[àa]|schon|bereits|al|deja|m[áa]r|ήδη)\s+)?(?:` + [
  String.raw`(?:(?:has|have|just|now|already)\s+){0,2}(?:received|got)\s+(?:the\s+)?¤(?!\s+from)`, String.raw`(?:ya\s+)?(?:ha\s+)?(?:recibido|recibi[óo])\s+(?:los\s+|el\s+|la\s+)?¤(?!\s+de(?!\p{L}))`, String.raw`(?:j[áa]\s+)?recebeu\s+(?:os?\s+)?¤(?!\s+d[eoa](?!\p{L}))`,
  String.raw`a\s+(?:bien\s+)?re[çc]u\s+(?:les\s+)?¤(?!\s+de(?!\p{L}))`, String.raw`ha\s+ricevuto\s+(?:i\s+)?¤(?!\s+da(?!\p{L}))`, String.raw`ha\s+rebut\s+(?:els\s+)?¤(?!\s+de(?!\p{L}))`, String.raw`a\s+primit\s+(?:cei\s+)?¤(?!\s+de\s+la(?!\p{L}))`,
  String.raw`hat\s+(?:die\s+)?¤\s+(?:erhalten|bekommen|empfangen)`, String.raw`heeft\s+(?:de\s+)?¤\s+(?:ontvangen|gekregen)`, String.raw`(?:har\s+(?:mottagit|fått|fået|mottatt|modtaget)|fikk|fik|fick|mottok|modtog|mottog)\s+(?:de\s+)?¤(?!\s+fr[åa]n?(?!\p{L}))`,
  String.raw`(?:on\s+saanut|sai)\s+¤`, String.raw`(?:hefur\s+fengið|fékk)\s+¤(?!\s+frá)`, String.raw`(?:otrzyma[łl]a?|dosta[łl]a?|odebra[łl]a?)\s+¤(?!\s+od(?!\p{L}))`, String.raw`(?:obdr[žz]ela?|dostala?|obdr[žz]ala?|p[řr]ijala?)\s+¤(?!\s+od(?!\p{L}))`,
  String.raw`megkapta\s+(?:az?\s+)?¤`, String.raw`je\s+(?:primi(?:o|la)|dobi(?:o|la)|prejela?|dobila?)\s+¤(?!\s+od(?!\p{L}))`, String.raw`(?:получил|отримал|отримав)\p{L}*\s+¤(?!\s+(?:от|від)(?!\p{L}))`, String.raw`(?:получи|доби|прими|је\s+(?:примио|примила|добио|добила))\s+¤(?!\s+(?:от|од)(?!\p{L}))`,
  String.raw`(?:έλαβε|πήρε)\s+(?:τα\s+)?¤(?!\s+από)`, String.raw`(?:on\s+)?(?:sai|saanud)\s+(?:k[äa]tte\s+)?¤`, String.raw`(?:ir\s+)?sa[ņn][ēe]m(?:a|usi|is)\s+¤`, String.raw`gav(?:o|usi|[ęe]s)\s+¤`, String.raw`¤\S{0,8}\s+(?:aldı|oldi|олди|алды|авлаа|авсан|aldy|гирифт|(?:қабул|qabul|qəbul|kabul)\s+(?:кард|etdi|etti|qildi|қилди)|хүлээн\s+авлаа|მიიღო|(?:է\s+)?ստաց(?:ավ|ել))(?!\p{L})`, String.raw`(?:მიიღო|ստացավ|ստացել\s+է)\s+¤`,
  String.raw`(?:(?:ги|го|je|ga|ih|их|га)\s+)?(?:dobi|prejme|доби|прими|получи|получи\s+си)\s+¤(?!\s+(?:od|от|од)(?!\p{L}))`, String.raw`(?:telah|sudah|dah)\s+(?:menerima|terima)\s+¤`, String.raw`đã\s+nhận(?:\s+được)?\s+¤(?!\s+t[ừu])`, String.raw`ame(?:pokea|pata)\s+¤(?!\s+kutoka)`, String.raw`ya(?:bonye|kiriye|hawe)\s+¤(?!\s+(?:avuye|aturutse))`, String.raw`het\s+(?:nou\s+)?(?:jou\s+)?¤\s+(?:gekry|ontvang)(?!\s+van)`, String.raw`(?:ayaa|wuxuu|waxay)\s+¤\s+hel(?:ay|ey)`, String.raw`nahazo\s+¤(?!\s+avy)`, String.raw`¤\s+(?:ተቀብሏል|ተቀብላለች|ደርሶታል|ደርሷታል|አግኝቷል|አግኝታለች)`, String.raw`(?:te\s+|fèk\s+)?(?:resevwa|jwenn)\s+¤(?!\s+(?:nan|de)\s)`, String.raw`a\s+(?:risib[íi]|ricibi|haña|hana)\s+¤(?!\s+di(?!\p{L}))`,
].join('|') + ')', 'iu');
/** "Omar Haddad has the money", told with ¤ elsewhere: see `anothersMoney`. */
export const theyGotIt = (marked: string): boolean => bySomebody(marked, THEY_GOT);
/** "ACME LTD paid your invoice for ¤", "Jan heeft je Tikkie van ¤ betaald": the reader was paid. */
const PAID_YOU = new RegExp('^(?:' + [
  String.raw`(?:has\s+|just\s+)?(?:paid|settled)\s+your\s+(?:invoice|request|payment\s+request|money\s+request|bill)`,
  String.raw`(?:ha\s+)?(?:pagado|pag[óo])\s+(?:tu|su)\s+(?:factura|solicitud|cobro)`,
  String.raw`pagou\s+(?:a\s+|o\s+)?(?:sua|tua|seu|teu)\s+(?:fatura|cobran[çc]a|pedido)`,
  String.raw`a\s+(?:pay[ée]|r[ée]gl[ée])\s+(?:ta|votre)\s+(?:facture|demande)`,
  String.raw`ha\s+(?:pagato|saldato)\s+la\s+(?:tua|sua)\s+(?:fattura|richiesta)`,
  String.raw`hat\s+(?:deine|ihre)\s+(?:rechnung|anfrage|geldanforderung)[^.!?]{0,40}\s(?:bezahlt|beglichen|überwiesen)`,
  String.raw`heeft\s+(?:je|jouw|uw)\s+(?:factuur|tikkie|betaalverzoek|verzoek)[^.!?]{0,30}\sbetaald`,
  String.raw`har\s+(?:betalat|betalt)\s+(?:din|dit)\s+(?:faktura|förfrågan|forespørsel|anmodning|regning)`,
  String.raw`(?:op[łl]aci[łl]|zap[łl]aci[łl])a?\s+(?:twoj[ąa]|twój)\s+(?:faktur[ęe]|pro[śs]b[ęe]|rachunek)`,
].join('|') + ')', 'iu');
/** "₭19,000 paid by SOK DARA (*123) on Dec 20 via …", "$5.10 is paid via QR scan by /SOK DARA/…": told to the one who was paid. A card, a wallet and the reader stand behind "by" as well. */
const PAID_BY_SOMEBODY = /¤\s+(?:(?:is|was|has\s+been)\s+)?(?:[Pp]aid|PAID)\s+(?:(?:[Vv]ia|VIA|[Tt]hrough|[Uu]sing)\s+(?:[\p{L}\p{Nd}-]+\s+){1,3}?)?(?:by|BY)\s+\/?(?!(?:[Yy]ou|YOU)(?!\p{L}))(?![^,.;(\n]{0,48}(?<!\p{L})(?:[Cc]ard|CARD|[Aa]ccount|ACCOUNT|A\/?[Cc]|[Vv]isa|VISA|[Mm]aster\s?[Cc]ard|MASTERCARD|Amex|AMEX|[Cc]redit|CREDIT|[Dd]ebit|DEBIT|[Cc]ash|CASH|[Cc]heque|[Pp]hone|\p{L}*[Pp]ay|PAY|[Ww]allet|WALLET|QR|KHQR|UPI|[Tt]ransfer|TRANSFER)(?!\p{L}))\p{Lu}[\p{L}.'’-]+/u;
const WAS_PAID_YOU = /(?<!\p{L})your\s+(?:invoice|payment\s+request|money\s+request|request)(?!\p{L})[^.!?]{0,40}?\s(?:has\s+been|was|is|got)\s+(?:paid|settled)\s+by\s/iu;
/** "Emma spent ¤ at GREGGS with her card": a child's or a partner's card, told to the one who keeps an eye on it. */
const THEY_SPENT = new RegExp('^(?:' + [
  String.raw`(?:has\s+|just\s+)?(?:spent|used\s+(?:his|her|their)\s+card|bought)(?!\p{L})(?=[^.!?]{0,40}¤)|(?:has\s+|just\s+)?paid\s+¤\s+(?:at|to|for|with\s+(?:his|her|their))(?!\p{L})|(?:has\s+|just\s+)?paid\s+(?!(?:you|your|the|an?|back|in|off|out|up|for|via|by|to|with|his|her|their)(?!\p{L}))\p{L}[\p{L}.'’-]*(?:\s+\p{L}[\p{L}.'’-]*)?\s+¤`,
  String.raw`(?:ha\s+gastado|gast[óo]|ha\s+pagado|pag[óo])\s+¤\s+(?:en|a|con)(?!\p{L})`, String.raw`(?:gastou|pagou)\s+¤\s+(?:em|no|na|a|com)(?!\p{L})`,
  String.raw`a\s+(?:d[ée]pens[ée]|pay[ée])\s+¤\s+(?:chez|[àa]|au|avec)(?!\p{L})`, String.raw`ha\s+(?:speso|pagato)\s+¤\s+(?:da|presso|in|a|con)(?!\p{L})`,
  String.raw`hat\s+(?:bei\s[^.!?¤]{2,40}\s)?(?:für\s)?¤\s(?:[^.!?]{0,40}\s)?(?:ausgegeben|bezahlt|gezahlt)(?!\p{L})`, String.raw`heeft\s+(?:bij\s[^.!?¤]{2,40}\s)?(?:voor\s)?¤\s(?:[^.!?]{0,40}\s)?(?:uitgegeven|betaald|besteed)(?!\p{L})`,
  String.raw`(?:wyda[łl]|zap[łl]aci[łl])a?\s+¤\s`, String.raw`(?:har\s+)?(?:spenderat|spenderade|handlade\s+f[öo]r|betalade|brukte|brugte|betalte|k[øo]bte|kj[øo]pte)\s+¤\s`, String.raw`(?:потратил|оплатил|заплатил|витратил|витратив|сплатил|сплатив)\p{L}{0,2}\s+¤\s`,
].join('|') + ')', 'iu');
/** Whose payment it is where the sentence (with ¤ for the amount) opens with somebody else. */
export const anothersMoney = (marked: string): 'reached' | 'paid-you' | 'spent' | null => (
  bySomebody(marked, REACHED_THEM) || REACHED_THEM_TOO.test(marked) ? 'reached' : bySomebody(marked, PAID_YOU) || WAS_PAID_YOU.test(marked) || PAID_BY_SOMEBODY.test(marked) ? 'paid-you' : bySomebody(marked, THEY_SPENT) ? 'spent' : null);
/**
 * "You spent ¤ at Tesco and ¤ at Pret A Manger": two payments in one sentence, each with its own shop. "5 x Apple zu ¤": one of
 * several, and the whole is not printed.
 */
const AT = String.raw`(?:at|@|bei|en|chez|presso|em|no|na|bij|hos|på|i|in|w|we|v|ve|u|в|во|у|la|da|to|an|a|à|à\s+la|for)`;
const SPENT_TWICE = new RegExp(String.raw`¤\s+${AT}\s+[^¤.!?]{2,60}?(?:,|&|(?<!\p{L})(?:and|und|y|e|et|en|og|och|i|a|ja|και|и|та|ve|dan|at)(?!\p{L}))\s*(?:for\s+)?¤\s+${AT}\s+\p{L}`, 'iu');
export const twoPayments = (marked: string): boolean => SPENT_TWICE.test(marked) ||
  /(?<![\p{L}\d.,])(?:[2-9]|[1-9]\d{1,3})\s?[x×]\s?\p{L}[^¤\n.!?]{1,40}?\s(?:zu|à|a|at|@|je|for|per|por|za|по)\s+(?:je\s+)?¤/iu.test(marked);

/** "Because a payment was declined": why a fee was taken, and no word about the fee. */
const REASON = /(?<!\p{L})(?:because|due\s+to|following|suite\s+[àa]|en\s+raison|weil|wegen|aufgrund|porque|debido\s+a|por\s+(?:un\p{L}?|la|el)\s+(?:pago|cheque|devoluci\p{L}+|recibo)|perch[ée]|a\s+causa|omdat|wegens|z\s+powodu|kv[ůu]li|kv[ôo]li|din\s+cauza|miatt|nedeniyle|λόγω|p[åa]\s+grund|p[åa]\s+grunn|koska|из-за|через|поради|zbog|karena|kerana|por\s+causa|devido\s+a|بسبب|בגלל)(?!\p{L})|因为|因為|由于|由於|ため/giu;
/** Each sentence of the text, and what stands behind "because" as one of its own. "แล้ว" closes a Thai sentence. */
export const storiesOf = (source: string): { from: number; to: number }[] => {
  const cuts = [...source.matchAll(SENTENCE_ENDS), ...source.matchAll(/แล้ว(?=\s)/g)].map((end) => end.index! + end[0].length).concat([...source.matchAll(REASON)].map((word) => word.index!)).sort((a, b) => a - b);
  const out: { from: number; to: number }[] = []; let from = 0;
  for (const cut of [...cuts, source.length]) { if (cut > from) out.push({ from, to: cut }); from = Math.max(from, cut); }
  return out;
};
/** "Returned", "cancelled", "reversed", printed behind a payment. A refund says it too, so it is read only where the money seems to go out. */
const UNDONE_WORDS = String.raw`returned|reversed|cancell?ed|voided|bounced|dishonou?red|unpaid|recalled|revoked|rescinded` +
  String.raw`|retourn[ée]{1,2}s?|annul[ée]{1,2}s?|rejet[ée]{1,2}s?|impay[ée]{1,2}s?|devuelt[oa]s?|reversad[oa]s?|cancelad[oa]s?|anulad[oa]s?|rechazad[oa]s?|retornad[oa]s?|impagad[oa]s?` +
  String.raw`|estornad[oa]s?|devolvid[oa]s?|stornat[oiae]|annullat[oiae]|insolut[oiae]|respint[oiae]|zur(?:ü|ue|u)ckgegeben|r(?:ü|ue|u)ckgeleitet|zur(?:ü|ue|u)ckgebucht|zur(?:ü|ue|u)ckgewiesen|storniert` +
  String.raw`|teruggeboekt|teruggestort|geannuleerd|gestorneerd|zwr[óo]con[eya]|anulowan[eya]|cofni[ęe]t[eya]|wycofan[eya]|vr[áa]cen[oayý]?|zru[šs]en[oayýáé]?|stornov[áa]n[oayýáé]?|vr[áa]ten[éáýoa]` +
  String.raw`|returnat[ăa]?|anulat[ăa]?|stornat[ăa]?|t(?:ö|o)r(?:ö|o)lve|sztorn[óo]\p{L}*|visszautas[íi]tva|iade\s+edildi|[iİı]ptal(?:\s+edildi)?|επιστρ[άα]φηκε|ακυρ[ώω]θηκε` +
  String.raw`|tilbagef(?:ø|o)rt|tilbakef(?:ø|o)rt|annulleret|kansellert|annullert|[åa]terkallat?|annullera[dt]|returnera[dt]|makulera[dt]|palautettu|peruttu|peruutettu|tagastatud|t(?:ü|u)histatud|atcelts|anul[ēe]ts|atgriezts|at[šs]aukta|gr[ąa][žz]inta|anuliuota` +
  String.raw`|возвращ[её]н[аоы]?|отмена|отмен[её]н[аоы]?|ожидание|аннулирован[аоы]?|повернен[оаі]|скасован[оаі]|скасування|анульован[оаі]|върнат[аои]?|отменен[аои]?|анулиран[аои]?|сторниран[аои]?` +
  String.raw`|vra[ćc]en[oa]?|otkazan[oa]?|storniran[oa]?|poni[šs]ten[oa]?|preklican[oa]?|враћен[оа]?|отказан[оа]?|поништен[оа]?|вратен[оа]?|откажан[оа]?|dikembalikan|dibatalkan|dipulangkan|imerudishwa|imeghairiwa|imefutwa|l[əe][ğg]v\s+edildi|қайтарылды|жойылды` +
  String.raw`|בוטל[הו]?|הוחזר[הו]?|(?:تم\s+)?إلغاء(?:ها|ه)|ملغ(?:اة|ى|ي|ية)|مرتجع[ةه]?|برگشت\s+خورده?|لغو\s+شد|रद्द|বাতিল|ரத்து|අවලංගු|రద్దు|ರದ್ದು|റദ്ദാ|રદ|ਰੱਦ|დაბრუნდა|გაუქმდა|გაუქმებული\p{L}*|վերադարձվել|չեղարկվել`;
const UNDONE_WHOLE = String.raw`[已被]?(?:取消|撤销|撤銷|退回|冲正)(?:済み?|完了|成功|しました|されました)?|振替不能|引落不能|返却|취소(?:됨|완료|되었습니다)?|미처리|반송|ยกเลิก(?:แล้ว)?`;
const UNDONE = new RegExp(String.raw`(?<!\p{L})(?:${UNDONE_WORDS})(?!\p{L})|(?<![\p{L}\p{M}])(?:${UNDONE_WHOLE})(?=[\s.,;:!。、，)）\]】]|$)`, 'giu');
const UNDONE_ALONE = new RegExp(String.raw`^\s*(?:${UNDONE_WORDS}|${UNDONE_WHOLE})\s*$`, 'iu');
/** Whether a word is one of these. */
export const isUndone = (word: string): boolean => UNDONE_ALONE.test(word);
/** "Hemos devuelto el recibo de ENDESA de 45,60 €", "We have cancelled your payment of £45.60": the paper, not the money, comes behind the word. */
const TOOK_BACK = /(?<!\p{L})(?:devuelto|anulado|cancelado|rechazado|retourné|annulé|rejeté|devolvemos|cancelamos|cancelled|canceled|returned|reversed|stopped|recalled)\s+(?:el|la|tu|su|un|una|le|votre|o|a|seu|sua|your|the|this)\s+(?:recibo|domiciliaci\p{L}+|cargo|pago|adeudo|compra|prélèvement|paiement|chèque|pagamento|débito|boleto|payment|direct\s+debit|standing\s+order|cheque|check|purchase|debit)(?!\p{L})/iu;
/**
 * "PAYMENT GBP 45.60 TO VODAFONE RETURNED ACCOUNT 1234", "Débito automático VIVO de R$ 45,60 devolvido", "4,560円 NETFLIX 取消".
 * `labels(from, to)`: whether a word for a card, an account or a day stands there; behind any other capital the word is part of a name
 * ("RETURNED SOLDIERS CLUB").
 */
export const cameBack = (source: string, amount: { start: number; end: number }, labels: (from: number, to: number) => boolean): boolean => {
  const { from, to } = storiesOf(source).find((story) => amount.start >= story.from && amount.start < story.to) ?? sentenceAround(source, amount.start);
  const before = TOOK_BACK.exec(source.slice(from, amount.start));
  if (before) return true;
  UNDONE.lastIndex = amount.end;
  for (let word = UNDONE.exec(source); word; word = UNDONE.exec(source)) {
    const end = word.index + word[0].length;
    // Behind the amount's own sentence only a sentence that is nothing else: "… NETFLIX. Отмена".
    if (word.index >= to) { const own = sentenceAround(source, word.index); if (source.slice(own.from, own.to).replace(/[\s.!]+/g, ' ').trim() !== word[0].trim()) return false; }
    const next = /^\s*(\p{Lu}[\p{L}\p{M}'’&-]*)/u.exec(source.slice(end));
    if (/^\p{Lu}/u.test(word[0]) && next && !labels(end, end + next[0].length)) {
      UNDONE.lastIndex = end;
      const another = UNDONE.exec(source);
      if (!another || another.index > end + 2) { UNDONE.lastIndex = end; continue; }
    }
    return true;
  }
  return false;
};

/** Whether a title takes back what stands under it: "Payment returned", "Transfer Reversed", "Köpet ångrat", "Merchant credit". */
export const titleUndoes = (title: string): boolean => { UNDONE.lastIndex = 0; return UNDONE.test(title) || /(?<!\p{L})(?:merchant\s+credit|(?:purchase|sales?)\s+return|charge-?back)(?!\p{L})/iu.test(title); };
/** "… was taken from your account by VODAFONE in error": a payment nobody meant to take. */
const WRONGLY = new RegExp(String.raw`(?<!\p{L})(?:in\s+error|by\s+mistake|mistakenly|erroneously|irrt[üu]mlich\p{L}*|versehentlich|f[äa]lschlich\p{L}*|par\s+erreur|[àa]\s+tort|por\s+(?:error|equivocaci[óo]n|engano|erro)|indevidamente` +
  String.raw`|per\s+errore|erroneamente|per\s+vergissing|ten\s+onrechte|omy[łl]kowo|przez\s+pomy[łl]k[ęe]|omylem|chybn[ěe]|t[ée]ved[ée]sb[őo]l|din\s+gre[șs]eal[ăa]|av\s+misstag|felaktigt|ved\s+en\s+fe[ij]l|vahingossa` +
  String.raw`|по\s+ошибке|ошибочно|помилково|по\s+грешка|yanl[ıi]şl[ıi]kla|sehven)(?!\p{L})|بالخطأ|عن\s+طريق\s+الخطأ|בטעות|誤って|실수로`, 'iu');
/** "It's back in your account now", "Das Geld ist wieder auf Ihrem Konto", "El dinero ya está de vuelta en tu cuenta". */
const PUT_BACK = new RegExp([
  String.raw`(?<!\p{L})(?:it|this|that|they|the\s+(?:money|amount|payment|funds))(?:['’](?:s|re)|\s+(?:is|are|was|were|has\s+been|have\s+been))\s+(?:now\s+|already\s+)?(?:put\s+|paid\s+|sent\s+|added\s+)?back\s+(?:in|into|to|on)\s+your(?!\p{L})`,
  String.raw`(?<!\p{L})(?:ist|sind|wurde)\s+(?:wieder|zurück)\s+auf\s+(?:ihrem|deinem|ihr|dein)\s`, String.raw`(?<!\p{L})(?:de\s+vuelta|de\s+nuevo|otra\s+vez)\s+en\s+(?:tu|su)\s+cuenta(?!\p{L})|(?<!\p{L})de\s+volta\s+(?:[àa]|na)\s+(?:sua|tua)\s+conta(?!\p{L})`,
  String.raw`(?<!\p{L})de\s+(?:retour|nouveau)\s+sur\s+(?:votre|ton)\s+compte(?!\p{L})|(?<!\p{L})di\s+nuovo\s+(?:sul|nel)\s+(?:tuo|suo)\s+conto(?!\p{L})|(?<!\p{L})(?:weer|terug)\s+op\s+(?:je|uw)\s+rekening(?!\p{L})`,
].join('|'), 'iu');
/** "This has been corrected to $0.00", "auf 38,20 € korrigiert": the amount of before no longer holds. */
const CORRECTED = new RegExp([
  String.raw`(?<!\p{L})(?:corrected|adjusted|amended|revised|changed|reduced|lowered)\s+(?:down\s+)?(?:from\s+\S+\s+)?to\s+\D{0,4}\d`, String.raw`(?<!\p{L})auf\s+\D{0,4}\d[^.!?]{0,20}?\s(?:korrigiert|angepasst|geändert|reduziert)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:corrig[ée]e?|ajust[ée]e?|modifi[ée]e?|ramen[ée]e?|corregid[oa]|ajustad[oa]|modificad[oa]|reducid[oa]|corrigid[oa]|alterad[oa]|corrett[oa]|rettificat[oa]|modificat[oa]|gecorrigeerd|aangepast|skorygowan[eay]|zmienion[eay])\s+(?:à|a|para|naar|na)\s+\D{0,4}\d`,
].join('|'), 'iu');
/**
 * Whether the text says that the payment was a mistake, was put right, or that its money is back. `says(meanings, from, to)` as above;
 * `cameIn`: "Amazon refunded £45.60. It's back in your account" tells of one movement, not of two.
 */
export const wasPutRight = (source: string, amount: { start: number; end: number }, cameIn: boolean, says: (meanings: string, from: number, to: number) => boolean): boolean => {
  const own = sentenceAround(source, amount.start);
  const told = source.slice(own.from, own.to);
  if (WRONGLY.test(told) || CORRECTED.test(told)) return true;
  for (let from = own.to; from < source.length;) {
    const { to } = sentenceAround(source, from);
    const text = source.slice(from, to);
    if (!/[?？؟]\s*$/.test(text) && !says('ILBAW', from, to) && ((!cameIn && PUT_BACK.test(text)) || CORRECTED.test(text))) return true;
    if (to <= from) break;
    from = to;
  }
  return false;
};

/** Orders a bank only keeps: a standing order, a mandate. Set up, changed or ended, they move nothing by themselves. */
const ORDER = [
  String.raw`standing\s+(?:order|instruction)s?`, String.raw`direct\s+debit(?:\s+(?:instruction|mandate))?`, String.raw`(?:e-?)?mandates?`, String.raw`autopay`, String.raw`dauerauftr\p{L}+`, String.raw`\p{L}*mandat\p{L}*`, String.raw`einzugserm\p{L}+`,
  String.raw`(?:virement|ordre)\s+permanent`, String.raw`domicili\p{L}+`, String.raw`(?:doorlopende|bestendige)\s+(?:machtiging|opdracht)`, String.raw`\p{L}*machtiging`, String.raw`periodieke\s+over\p{L}+`,
  String.raw`orden\s+permanente`, String.raw`ordem\s+permanente`, String.raw`ordine\s+permanente`, String.raw`bonifico\s+(?:ricorrente|periodico|continuativo)`, String.raw`transferencias?\s+(?:peri[óo]dicas?|programadas?|recurrentes?)`, String.raw`transfer[êe]ncia\s+(?:recorrente|programada|agendada|peri[óo]dica)`, String.raw`autoriza[çc][ãa]o\s+de\s+d[ée]bito`,
  String.raw`zleceni[ea]\s+sta[łl]\p{L}+`, String.raw`polecenie\s+zap[łl]aty`, String.raw`trval\p{L}+\s+p[řr][íi]kaz\p{L}*`, String.raw`(?:svolen[íi]|s[úu]hlas)\s+(?:k\s+inkasu|s\s+inkasom)`, String.raw`plat[ăa]\s+(?:recurent|programat)[ăa]`, String.raw`ordin(?:ul)?\s+de\s+plat[ăa]\s+(?:programat|recurent)`,
  String.raw`állandó\s+(?:átutalási\s+)?megbízás\p{L}*`, String.raw`csoportos\s+beszedés\p{L}*`, String.raw`\p{L}*talimat\p{L}*`, String.raw`πάγια[ςν]?\s+εντολ\p{L}+`, String.raw`stående\s+(?:överföring|order)\p{L}*`, String.raw`fast(?:e)?\s+overf(?:ø|o)r(?:sel|ing)\p{L}*`, String.raw`(?:betalings|efaktura-?)avtale\p{L}*`, String.raw`betalingsaftale\p{L}*`,
  String.raw`toistuva\p{L}*(?:\s+(?:maksu|siirto)\p{L}*)?`, String.raw`e-lasku\p{L}+`, String.raw`(?:регулярн|постоянн|постійн)\p{L}+\s+(?:плат[её]ж|платіж|перевод|переказ|поручени|дорученн)\p{L}*`, String.raw`(?:постоян|трај|постојан|трае?н)\p{L}*\s+(?:нареждан|налог)\p{L}*`, String.raw`trajn\p{L}+\s+nalog\p{L}*`,
  String.raw`püsi(?:korraldus|makse)\p{L}*`, String.raw`regulār\p{L}+\s+maksājum\p{L}+`, String.raw`periodin\p{L}+\s+mokėjim\p{L}+`, String.raw`urdh[ëe]r\p{L}*\s+(?:i\s+|të\s+)?p[ëe]rhersh\p{L}+`, String.raw`הורא(?:ת|ה)\s+קבע`, String.raw`הרשא(?:ת|ה)\s+(?:לחיוב|חיוב)`,
  String.raw`(?:ال)?[أا]مر(?:\s+(?:ال)?دفع)?\s+(?:ال)?(?:دائم|مستديم)`, String.raw`(?:ال)?تعليمات\s+(?:ال)?(?:دائمة|مستديمة)`, String.raw`(?:ई-?)?मैंडेट`, String.raw`arahan\s+tetap`, String.raw`lệnh\s+(?:chuyển\s+tiền\s+)?định\s+kỳ`, String.raw`მუდმივ\p{L}+\s+(?:საგადახდო\s+)?დავალებ\p{L}*`, String.raw`մշտական\s+հանձնարար\p{L}*`, String.raw`常行指示`,
].join('|');
/** The same payment made by itself: a real debit too, so it takes a word that it was only set up. */
const BY_ITSELF = [
  String.raw`(?:automatic|recurring|scheduled|repeating|pre-?authori[sz]ed)\s+(?:payment|transfer|debit|deposit)s?`, String.raw`auto-?\s?pay(?:ment)?s?`, String.raw`debit\s+order`, String.raw`(?:virement|prélèvement)\s+(?:automatique|programmé|récurrent)`, String.raw`(?:d[ée]bito|pago|cargo|ahorro|pix|pagamento)\s+(?:autom[áa]tico|recurrente|recorrente|programado)`, String.raw`addebito\s+(?:diretto|automatico)`,
  String.raw`debit\s+direct`, String.raw`(?:düzenli|otomatik)\s+(?:ödeme|transfer|havale|eft)\p{L}*`, String.raw`autogiro\p{L}*`, String.raw`betalingsservice\p{L}*`, String.raw`avtalegiro\p{L}*`, String.raw`suoraveloit\p{L}+`, String.raw`авто(?:плат[её]ж|платіж|перевод|переказ|пополнени|поповненн)\p{L}*`, String.raw`директен\s+дебит`,
  String.raw`(?:ال)?(?:خصم|سداد|دفع|تحويل)\s+(?:ال)?(?:تلقائي|آلي|مباشر|دوري|مجدول)\p{L}*`, String.raw`(?:پرداخت|برداشت)\s+(?:خودکار|مستقیم|مستمر)`, String.raw`ऑटो\s?-?पे`, String.raw`auto\s?-?deb[ei]i?t`, String.raw`(?:transfer|pembayaran)\s+(?:terjadwal|otomatis|rutin|berkala)`, String.raw`(?:thanh\s+toán|trích\s+nợ|chuyển\s+tiền)\s+(?:tự\s+động|định\s+kỳ)`,
  String.raw`(?:โอน|หัก(?:บัญชี)?|ชำระ(?:เงิน)?|จ่าย(?:บิล)?)(?:เงิน)?(?:อัตโนมัติ|ล่วงหน้า)`, String.raw`(?:定額)?自動(?:送金|振込|引落|引き落とし|振替)|口座振替|定期(?:送金|振込)`, String.raw`(?:자동|정기|예약)\s?(?:이체|납부|송금)`, String.raw`(?:自动|自動|定期|预约|預約)(?:转账|轉賬|轉帳|扣款|扣繳|扣费|还款|還款|缴费|繳費|付款|续费)|代扣`,
  String.raw`ავტომატურ\p{L}+\s+გადა(?:ხდ|რიცხვ)\p{L}*`, String.raw`ավտոմատ\p{L}*\s+(?:վճար|փոխանց)\p{L}*`, String.raw`(?:daimi|avtomatik)\s+(?:ödəniş|köçürmə)\p{L}*`,
].join('|');
const SET_UP = [
  String.raw`set\s?-?up|created|registered|added|amended|changed|modified|updated|activated|enabled|enrolled|established|deleted`, String.raw`erfasst|eingerichtet|angelegt|erstellt|geändert|gelöscht|aktiviert|hinterlegt|widerrufen`, String.raw`créée?|mise?\s+en\s+place|modifiée?|programmée?|activée?|ajoutée?|supprimée?|résiliée?`,
  String.raw`aangemaakt|ingesteld|toegevoegd|gewijzigd|geactiveerd|geregistreerd|verwijderd|stopgezet`, String.raw`cread[oa]|de\s+(?:alta|baja)|activad[oa]|modificad[oa]|configurad[oa]|adherid[oa]|adhesi[óo]n|creaste|activaste|programaste`, String.raw`cadastrad[oa]|criad[oa]|ativad[oa]|alterad[oa]|aderiu|cadastro`,
  String.raw`attivat[oa]|creat[oa]|impostat[oa]|inserit[oa]|modificat[oa]|revocat[oa]`, String.raw`utworzon[eya]|ustanowion[eya]|dodan[eya]|zmienion[eya]|zarejestrowan[eya]|aktywowan[eya]|usuni[ęe]t[eya]`, String.raw`z[řr][íi]zen\p{L}?|zalo[žz]en\p{L}?|vytvo[řr]en\p{L}?|zm[ěe]n[ěe]n\p{L}?|zriaden\p{L}?|zadan\p{L}?|nastaven\p{L}?|aktivov[áa]n\p{L}?`,
  String.raw`creată|setat[ăa]?|activat[ăa]?|ad[ăa]ugat[ăa]?|configurat[ăa]?`, String.raw`létrehoz\p{L}*|létrejött|rögzít\p{L}*|beállít\p{L}*|módosít\p{L}*|aktivál\p{L}*`, String.raw`oluşturuldu|tanımlandı|kaydedildi|eklendi|güncellendi|başlatıldı`, String.raw`δημιουργήθηκε|καταχωρ[ήί]\p{L}+|ενεργοποιήθηκε|ορίστηκε|τροποποιήθηκε|προστέθηκε`,
  String.raw`skapa[td]s?|registrera[td]s?|upplag[dt]|ändra[td]s?|godkän[dt]|tillag[dt]|anslut\p{L}+`, String.raw`oprettet|tilmeldt|ændret|registreret|tilføjet|slettet|opprettet|registrert|endret|lagt\s+til`, String.raw`luotu|lisätty|tallennettu|rekisteröity|muutettu|perustettu|otettu\s+käyttöön|aktivoitu`,
  String.raw`(?:создан|подключ[её]н|настроен|добавлен|активирован|оформлен|измен[её]н|включ[её]н|створен|підключен|налаштован|додан|активован|змінен|увімкнен|създаден|регистриран|добавен|активиран|отворен|креиран|уговорен|постављен|променен)\p{L}*`, String.raw`(?:ugovoren|otvoren|kreiran|aktiviran|postavljen|dodan|ustvarjen|odprt|izmijenjen|spremenjen)\p{L}*`,
  String.raw`loodud|lisatud|sõlmitud|muudetud|aktiveeritud|izveidots|pievienots|aktivizēts|mainīts|noslēgts|sukurtas|nustatytas|pridėtas|aktyvuotas|pakeistas|sudarytas|krijuar|regjistruar|aktivizuar|shtuar|ndryshuar`, String.raw`(?:נפתח|הוקמ|הוגדר|עודכנ|נוספ|נקלט|הופעל)\p{L}*`, String.raw`إنشاء|انشاء|تفعيل|تسجيل|إضافة|اضافة|تعديل|إعداد|إلغاء|تحديث`, String.raw`(?:فعال|ثبت|ایجاد|اضافه)\s+شد`,
  String.raw`सेट|रजिस्टर|सक्रिय|पंजीकृत`, String.raw`didaftarkan|terdaftar|dibuat|diaktifkan|ditambahkan|diubah|diset|disetel|diwujudkan`, String.raw`đăng\s+ký|thiết\s+lập|cài\s+đặt|kích\s+hoạt|khởi\s+tạo`, String.raw`(?:ჩაირთ|დაემატ|გააქტიურ|შეიქმნ|დარეგისტრირ)\p{L}*`, String.raw`(?:ստեղծվ|ակտիվաց|գրանցվ|ավելաց)\p{L}*`, String.raw`(?:yaradıl|aktivləşdiril|qoşul)\p{L}*|əlavə\s+(?:edil|olun)\p{L}*`, String.raw`imesajiliwa|imeanzishwa|imewekwa|umejisajili`,
].join('|');
/** Said of an order these mean "taken down"; said of a payment they mean that it was made. */
const ORDER_TAKEN = String.raw`verildi|alındı|autorizad[oa]`;
const SET_UP_WHOLE = String.raw`ตั้ง(?:รายการ|ค่า|เวลา)|สมัคร|ลงทะเบียน|登録|申込|申し込み|設定|受付|受け付け|変更|解約|등록|신청|설정|변경|해지|签约|簽約|设置|設置|设定|开通|開通|登记|登記|创建|建立|新增`;
const NEW_WORD = String.raw`new|neuer?|neues|nieuwe?|nuev[oa]|nov[oa]|nuov[oa]|nou[ăa]?|nouve(?:au|lle)|now[eya]|nov[ýáé]|új|yeni|νέα|ny(?:tt|e)?|uusi|нов\p{L}{1,2}|uus|jauns|naujas|mới|baru|baharu|ახალი|նոր|जो?नया|नई`;
const ORDER_AT = new RegExp(String.raw`(?<!\p{L})(?:${ORDER})(?!\p{L})`, 'iu');
const BY_ITSELF_AT = new RegExp(String.raw`(?<![\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Arabic}\p{Script=Hebrew}])(?:${BY_ITSELF})`, 'iu');
const SET_UP_AT = new RegExp(String.raw`(?<!\p{L})(?:${SET_UP})(?!\p{L})|${SET_UP_WHOLE}`, 'iu');
const ORDER_SET_UP = new RegExp(String.raw`(?<!\p{L})(?:${SET_UP}|${ORDER_TAKEN})(?!\p{L})|${SET_UP_WHOLE}`, 'iu');
const NEW_ORDER = new RegExp(String.raw`(?<!\p{L})(?:${NEW_WORD})\s+(?:\p{L}+\s+)?(?:${ORDER})(?!\p{L})|(?<!\p{L})(?:${ORDER})\s+(?:${NEW_WORD}|חדש\p{L}?|جديد[ةه]?)(?!\p{L})`, 'iu');
const PERMANENT_NOTED = /(?<!\p{L})(?:virement|ordre)\s+permanent(?:[^.!?\n]|\.\d){0,80}enregistré/iu;

/** What the reader objected to, asked back or was only promised, told with the payment it is about. */
const OBJECTION = new RegExp([
  String.raw`(?<!\p{L})(?:your\s+(?:dispute|complaint|claim|chargeback)|(?:dispute|complaint|chargeback|claim)\s+(?:of|for|about|over|on|regarding))(?!\p{L})(?:[^.!?\n]|\.\d){0,60}¤`,
  String.raw`(?<!\p{L})(?:(?:ihre|die|eine)\s+)?(?:reklamation|beanstandung|umsatzreklamation|kartenreklamation)(?!\p{L})(?:[^.!?\n]|\.\d){0,40}¤`,
  String.raw`(?<!\p{L})(?:(?:votre|la|une)\s+)?(?:contestation|réclamation)(?!\p{L})(?:[^.!?\n]|\.\d){0,40}¤`,
  String.raw`(?<!\p{L})(?:(?:tu|su|la|una)\s+)?(?:reclamaci[óo]n|aclaraci[óo]n|disputa|impugnaci[óo]n|controversia)(?!\p{L})(?:[^.!?\n]|\.\d){0,40}¤`,
  String.raw`(?<!\p{L})(?:contesta[çc][ãa]o|reclama[çc][ãa]o|contestazione|disconoscimento|contesta[țt]i[aei]|reclama[țt]i[aei]|betwisting|klacht|reklamacj[aęei]|reklam[aá]c[ieu]|reklam[aá]ci[aóoeju]|reklamáció\p{L}*|panasz\p{L}*|αμφισβήτησ\p{L}*|indsigelse\p{L}*|reklamasjon\p{L}*|reklamation\p{L}*|reklamaatio\p{L}*|kiistämi\p{L}+|kvörtun\p{L}*|претензи\p{L}*|претензі\p{L}*|оспариван\p{L}+|оскарженн\p{L}|рекламаци\p{L}*|оспорван\p{L}+|reklamacij\p{L}+|prigovor\p{L}*|pretenzij\p{L}*|pretensioon\p{L}*|ankes\p{L}*|sanggahan|keluhan|(?:peng)?aduan|komplain|laporan\s+anda|sengketa|pertikaian|reklamo|khiếu\s+nại|tra\s+soát|malalamiko|საჩივარ\p{L}*|բողոք\p{L}*)(?!\p{L})(?:[^.!?\n]|\.\d){0,40}¤`,
  String.raw`(?:اعتراض|شكوى|شكوا|نزاع|הכחש|ערעור|מחלוקת|異議申立|調査依頼|คัดค้าน|ปฏิเสธรายการ)[^.!?\n]{0,60}¤`,
  String.raw`¤(?:[^.!?\n]|\.\d){0,60}(?:itiraz\p{L}*\s+(?:alın|değerlendir|kabul|sonuç|incele|ulaş)|이의\s?(?:신청|제기)|(?:异议|争议|拒付|申诉|爭議|申訴|異議)|विवाद|शिकायत)`,
  String.raw`(?:异议|争议|拒付|申诉|爭議|申訴|異議|이의\s?(?:신청|제기))[^。！？\n]{0,40}¤`,
  String.raw`¤(?:[^.!?\n]|\.\d){0,70}(?:شکایت|অভিযোগ|गुनासो|तक्रार|පැමිණිල්ල|புகார்|шағым\p{L}*|şikay[eə]t\p{L}*|shikoyat\p{L}*|ቅሬታ|お申し出|異議)`,
].join('|'), 'iu');
const REFUND_ASKED = new RegExp([
  String.raw`(?<!\p{L})(?:refund\s+(?:request|claim|application)|request(?:ed)?\s+(?:for\s+)?(?:a\s+|your\s+)?refund|demandes?\s+de\s+remboursement|(?:rück)?erstattungsantrag|solicitud\s+de\s+(?:devoluci[óo]n|reembolso)|(?:pedido|solicita[çc][ãa]o)\s+de\s+(?:reembolso|estorno|devolu[çc][ãa]o)|richiesta\s+di\s+rimborso|wniosek\s+o\s+zwrot|[žz][áia]dos[tť]\s+o\s+vr[áa]\p{L}+)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:iade\s+taleb\p{L}*|(?:запрос|заявк[аи]|заявление|запит|заявка)\s+на\s+(?:возврат|повернення)|verzoek\s+(?:om|tot)\s+terugbetaling|terugbetalingsverzoek|αίτημα\s+επιστροφής|anmodning\s+om\s+(?:refusion|tilbagebetaling|refusjon)|begäran\s+om\s+återbetalning|palautuspyyntö\p{L}*|cerere\p{L}*\s+de\s+(?:rambursare|retur)|permintaan\s+(?:refund|pengembalian)|yêu\s+cầu\s+hoàn\s+tiền|zahtjev\s+za\s+povrat)(?!\p{L})`,
  String.raw`طلب\s+(?:ال)?(?:استرداد|استرجاع)|בקש(?:ת|ה)\s+(?:ל)?(?:ה)?(?:החזר|זיכוי)|退款申请|退款申請|退款請求|退货申请|退貨申請|환불\s?(?:신청|요청)|返金(?:申請|依頼|リクエスト)|ขอคืนเงิน`,
].join('|'), 'iu');
const LIMIT_OF = /(?<!\p{L})(?:purchase|spending|spend|transaction|withdrawal|card|credit|daily|cash|payment)\s+limit(?:\s+(?:of|is|to|now|at|has\s+been\s+set\s+to|set\s+to|raised\s+to|increased\s+to|changed\s+to))?\s*:?\s*¤/iu;
/** "ご利用確定金額は¤です", "10月の利用確定 ¤", "Total lançado na fatura: ¤": the month's bill is known, nothing was paid yet. */
const BILL_FIXED = /(?<!\p{L})(?:total|valor|montante|saldo|subtotal)\s+lan[çc]ad[oa](?!\p{L})|(?<!(?:compra|pagamento|transa[çc][ãa]o|despesa|d[ée]bito|gasto|saque)(?!\p{L})[^\n]{0,80})lan[çc]ad[oa]s?\s+n[ao]s?\s[^.!?\n:¤]{0,30}(?:fatura|extra[ct]+o)[^.!?\n:¤]{0,20}[:\s-]*¤|(?:\d{1,2}月|[今当先]月)(?:の|分|ご|お|は)[^\n]{0,24}確定|確定(?:した)?(?:金額|額)|(?:金額|額|分|明細)[がはの]?\s?確定/iu;
/** "You have authorised DEWA to debit ¤ every month", "Vous avez autorisé EDF à prélever ¤": leave to take money, which nobody took yet. */
const LEAVE_TO_TAKE = new RegExp([
  String.raw`(?<!\p{L})(?:authori[sz]ed|allowed|permitted|gave\s+permission\s+(?:to|for))\s+[^.!?\n]{1,40}?\s+to\s+(?:debit|take|collect|charge|deduct|withdraw|pull|bill)(?!\p{L})`,
  String.raw`(?<!\p{L})autoris[ée]e?s?\s+[^.!?\n]{1,40}?\s+[àa]\s+(?:pr[ée]lever|d[ée]biter|encaisser)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:autoriz\p{L}{1,4}|permit\p{L}{1,4}|autoritzat)\s+[^.!?\n]{1,40}?\s+a\s+(?:cargar|cobrar|debitar|adeudar|descontar|carregar)(?!\p{L})`,
  String.raw`(?<!\p{L})autorizzat[oa]\s+[^.!?\n]{1,40}?\s+(?:ad?|di)\s+(?:addebitare|prelevare|riscuotere|incassare)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:erm[äa]chtigt|bevollm[äa]chtigt|autorisiert)(?!\p{L})[^.!?\n]{0,60}(?:einzuziehen|abzubuchen|zu\s+belasten)`,
  String.raw`(?<!\p{L})(?:gemachtigd|toestemming\s+gegeven)(?!\p{L})[^.!?\n]{0,60}(?:af\s+te\s+schrijven|te\s+incasseren)`,
  String.raw`(?<!\p{L})(?:upoważni\p{L}+|zezwoli\p{L}+)\s+[^.!?\n]{1,40}?\s+(?:do|na)\s+(?:pobr\p{L}+|pobier\p{L}+|obciąż\p{L}+)`,
  String.raw`(?<!\p{L})(?:разрешили|позволили|дозволили|дали\s+согласие)(?!\p{L})[^.!?\n]{1,60}(?:спис[аы]\p{L}+|снима\p{L}+|списув\p{L}+)`,
  String.raw`(?:تفويض|فوضت|فوّضت|خولت|صرحت)\s+[^.!?\n]{1,40}?\s+(?:ب(?:ال)?|ل|أن\s+ت?)?(?:خصم|سحب|اقتطاع)`,
  String.raw`(?<!\p{L})(?:mengizinkan|membenarkan)\s+[^.!?\n]{1,40}?\s+(?:mendebit|mendebet|menagih|memotong)(?!\p{L})`,
].join('|'), 'iu');

/** "otomatik talimatınızla … hesabınızdan alındı": taken from the account, and no instruction received. */
const OUT_OF = /(?:hesab|kart)\p{L}*[dt][ae]n\s/iu;
/** "Your order of ¤ has been sent": goods on their way. What they cost was paid, or will be, and is told apart. */
const GOODS = new RegExp([
  String.raw`(?<!\p{L})(?:(?:your|the|ang|iyong|inyong)\s+order|(?:din|dit)\s+ordre|bestellung\p{L}*|bestelling\p{L}*|beställning\p{L}*|bestilling\p{L}*|tilau(?:s|kse)\p{L}*|pöntun\p{L}*|commandes?|pedido|encomenda|ordine(?!\s+(?:di\s+)?(?:bonifico|pagamento))|zamówieni\p{L}*|objednávk\p{L}*|rendelés\p{L}*|comanda|narudžb\p{L}*|porudžbin\p{L}*|naročil\p{L}*|porosi\p{L}*|tellimu\p{L}*|pasūtījum\p{L}*|užsakym\p{L}*|buyurtma\p{L}*|sifariş\p{L}*|sipariş\p{L}*|pesanan|oda\s+yako|đơn\s+hàng)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:поръчк\p{L}*|наруџбин\p{L}*|поруџбин\p{L}*|нарачк\p{L}*|заказ\p{L}*|замовленн\p{L}*|тапсырыс\p{L}*|буюртма\p{L}*|захиалг\p{L}*|παραγγελί\p{L}*|შეკვეთ\p{L}*|պատվեր\p{L}*|ה?הזמנ(?:ה|ת)\p{L}*|طلب(?:ك|كم|يتك|يتكم|يتكِ)|سفارش\p{L}*|آرڈر|ትዕዛዝ\p{L}*)(?!\p{L})`,
  'ऑर्डर|অর্ডার|ඇණවුම|अर्डर|คำสั่งซื้อ|ຄຳສັ່ງຊື້|ការបញ្ជាទិញ|အော်ဒါ|订单|訂單|注文|주문',
].join('|'), 'iu');
const SHIPPED = new RegExp([
  String.raw`(?<!\p{L})(?:shipped|sent|dispatched|versandt|versendet|verschickt|verzonden|verstuurd|gestuur|skickat\p{L}*|sendt?|afsendt|lähetetty|envoyée?s?|expédiée?s?|enviad[oa]s?|expedid[oa]s?|spedit[oa]|inviat[oa]|wysłan\p{L}*|nadan\p{L}*|odeslán\p{L}*|odoslan\p{L}*|elküldt\p{L}*|feladt\p{L}*|expediat\p{L}*|trimis\p{L}*|poslan\p{L}*|poslat\p{L}*|odposlan\p{L}*|u\s+dërgu\p{L}*|dërgua\p{L}*|saadetud|nosūtīt\p{L}*|išsiųst\p{L}*|jo['‘’ʻ]natil\p{L}*|göndəril\p{L}*|gönderil\p{L}*|kargo\p{L}*|dihantar|dikirim\p{L}*|imetumwa|gửi(?:\s+đi)?|naipadala)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:изпратен\p{L}*|послат\p{L}*|испратен\p{L}*|отправлен\p{L}*|відправлен\p{L}*|надіслан\p{L}*|жіберілді|жөнөтүлдү|юборилди|илгээ\p{L}*|στάλθηκε|απεστάλη|გაიგზავნა|გამოიგზავნა|ուղարկվ\p{L}*|נשלח\p{L}*|(?:تم\s+)?(?:شحن|إرسال|ارسال)|أ?رسل\p{L}*|ارسال\s+شد|بھیج\p{L}*|ተልኳል|ተላከ)(?!\p{L})`,
  'भेज|পাঠান|পাঠানো|යවා|पठाइ|จัดส่ง|ส่ง|ສົ່ງ|ផ្ញើ|ပို့|发货|發貨|出货|出貨|寄出|発送|발송|배송',
].join('|'), 'iu');
/** "Кредитният Ви лимит беше увеличен на ¤", "Din kreditgrænse er hævet til ¤": how much may be spent from now on. */
const LIMIT_SET = new RegExp(String.raw`(?<!\p{L})(?:${A_LIMIT})(?!\p{L})[^.!?\n¤]{0,60}(?:raised|increased|lowered|reduced|changed|set|erh[oö]ht|gesenkt|ge[aä]ndert|augmente|releve|modifie|porte|aumentad[oa]|modificad[oa]|aumentat[oa]|h[æa]e?vet|for?hojet|forh[øo]jet|s[æa]e?nket|[æa]e?ndret|hojts|sankts|andrats|okt|endret|hevet|senket|nostettu|korotettu|laskettu|muutettu|zwiekszon\p{L}*|podniesion\p{L}*|zmienion\p{L}*|zvysen\p{L}*|zmenen\p{L}*|povecan\p{L}*|promijenjen\p{L}*|crescut|majorat\p{L}*|modificat\p{L}*|увеличен\p{L}*|повишен\p{L}*|повышен\p{L}*|изменен\p{L}*|намален\p{L}*|снижен\p{L}*|променен\p{L}*|збільшен\p{L}*|змінен\p{L}*|зголемен\p{L}*|αυξηθηκε|αλλαξε|yukseltildi|artirildi|guncellendi|artirilib)(?!\p{L})[^.!?\n¤]{0,16}¤`, 'u');
/**
 * Paperwork about a payment that did not move: "Dauerauftrag … wurde erfasst", "Your dispute of $45.60 at …", "退款申请 … 已提交",
 * "a new purchase limit of $500.00". `told` is the sentence with ¤ for its amount; `taken` the words in it that say money was taken.
 */
export const isPaperwork = (told: string, taken: readonly string[]): boolean => {
  if (GOODS.test(told) && SHIPPED.test(told) && taken.every((word) => SHIPPED.test(word) || GOODS.test(word))) return true;
  if (OBJECTION.test(told) || REFUND_ASKED.test(told) || LIMIT_OF.test(told) || LIMIT_SET.test(foldText(told)) || BILL_FIXED.test(told) || LEAVE_TO_TAKE.test(told)) return true;
  const without = (word: RegExpExecArray): string => `${told.slice(0, word.index)} ${told.slice(word.index + word[0].length)}`;
  const order = ORDER_AT.exec(told);
  if (order && !taken.some((word) => !ORDER_SET_UP.test(word) || OUT_OF.test(word)) && (NEW_ORDER.test(told) || PERMANENT_NOTED.test(told) || ORDER_SET_UP.test(without(order)))) return true;
  const byItself = BY_ITSELF_AT.exec(told);
  return !!byItself && !taken.some((word) => !SET_UP_AT.test(word) || OUT_OF.test(word)) && SET_UP_AT.test(without(byItself));
};

const WENT_WRONG = /(?<!\p{L})(?:declin|fail|reject|unsuccess|incorrect|wrong|invalid|expired|rechaz|recus|refus|abgelehnt|odrzuc|отклон|відхил)/iu;
/** Thai and Lao put no stop before the same advice: "… 7-ELEVEN 12/10 ห้ามบอกรหัส OTP กับผู้อื่น". */
const ADVICE_WITHOUT_STOP = /(?<=\S\s?)(?:(?:กรุณา|โปรด)?(?:ห้าม|อย่า)(?:บอก|เปิดเผย|แจ้ง|แชร์|ให้|ส่ง)|(?:ກະລຸນາ)?(?:ຫ້າມ|ຢ່າ)(?:ບອກ|ເປີດເຜີຍ|ແຈ້ງ|ແຊຣ໌|ໃຫ້|ສົ່ງ))[^\n\d]{0,40}(?:รหัส|ລະຫັດ|OTP|PIN)[^\n\d]*/giu;
/** Chinese carries it on behind a comma: "付款成功64元，請注意詐騙，請勿向他人提供…驗證碼…". */
const ADVICE_BEHIND_COMMA = /(?<=[，,；;]\s?)(?:[為为](?:了)?(?:保障|確保|确保|維護|维护)[您你][^。！\n\d]{0,30}[，,]\s?)?(?:[請请](?:[您你])?(?:謹防|谨防|慎防|小心|勿|不要|避免)|切勿|[請请]注意防[範范]|[您你]應?应?避免)[^。！\n\d]*(?:密碼|密码|驗證碼|验证码|OTP)[^。！\n\d]*/giu;
/** "Responda BL2211 para bloquear o cartão", "Reply BL2211 to block your card": what to answer when the payment was somebody else's. */
export const REPLY_TO_BLOCK = /(?<!\p{L})(?:respond[ae]|reply|envi[ea]|send|text)\s+(?:SMS\s+)?(?:com\s+|con\s+|with\s+)?[A-Z]{2,5}\s?\d{2,6}\s+(?:para|to|se\s+(?:quiser|deseja[r]?)|si\s+(?:quiere|desea)|if\s+you\s+(?:want|wish)\s+to)\s+(?:bloque\p{L}+|block|cancel\p{L}*)(?!\p{L})[^.!?\n]*/giu;
/**
 * "Do not share your PIN or OTP with anyone", "Keep your one-time code confidential", "请勿向任何人泄露验证码": the line under every alert, blanked. A line that holds
 * figures of its own is left as it is: there the code itself may stand.
 */
export const withoutAdvice = (told: string): string => {
  const source = told.replace(REPLY_TO_BLOCK, (line) => ' '.repeat(line.length));
  if (!SECRET.test(source) || !(KEEP_IT.test(source.replace(/避免/gu, '不要')) || KEPT_SECRET.test(source))) return source;
  let text = source.replace(ADVICE_BEHIND_COMMA, (line) => ' '.repeat(line.length)).replace(ADVICE_WITHOUT_STOP, (line) => ' '.repeat(line.length)); let from = 0;
  const cut = (to: number): void => {
    const line = source.slice(from, to);
    if (from > 0 && !/\p{Nd}{3}|\p{Nd}[.,]\p{Nd}|\p{Sc}/u.test(line) && SECRET.test(line) && ((GIVE_AWAY.test(line) && KEEP_IT.test(line)) || KEPT_SECRET.test(line)) && !WENT_WRONG.test(line)) text = text.slice(0, from) + line.replace(/[^\n]/gu, (ch) => ' '.repeat(ch.length)) + text.slice(to);
    from = to;
  };
  for (const end of source.matchAll(SENTENCE_ENDS)) cut(end.index! + end[0].length);
  cut(source.length);
  return text;
};
