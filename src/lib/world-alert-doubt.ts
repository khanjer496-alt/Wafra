/**
 * Sentences about money that are not, or not surely, a finished payment: it did not go through, somebody asks for it,
 * it adds up last week, it is only announced. One list for all languages. Everything here can only hold a payment back;
 * nothing here adds one. Imports nothing.
 */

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
  String.raw`(?<!\p{L})(?:nije|nisu|nismo|neće|není|neni|nebud[eu]|neby[lt]\p{L}*|nebol\p{L}*|nepro(?:b[ěe]h|š|s)\p{L}*|nepre(?:beh|š|s)\p{L}*|nepoda[řr]il\p{L}*|nelze|nemohl\p{L}*|nemožno|ni\s+(?:bil\p{L}*|uspel\p{L}*|uspešn\p{L}*|mogoče|izveden\p{L}*|odobren\p{L}*))(?!\p{L})`,
  String.raw`(?<!\p{L})(?:nem|nu\s+(?:a|au|s-a|s-au|am|este|poate|putem)|n-a|nuk|neįvyko|nepavyko|nebuvo|neatlikt\p{L}*|nepatvirtin\p{L}*|netika|neizdev\p{L}*|neizpild\p{L}*)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:δεν|δε|μην?)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:de[ğg]il(?:dir)?|deyil(?:dir)?|(?!(?:ah|moh?am|muham|meh|ham|sam)m?[ae]d)\p{L}{2,}(?:m[ae]d[ıi]|m[ae]m[ıi]şt?[ıi]?r?|m[ae]yaca[kğ]|m[ae]yece[kğ]|[ae]m[ae]z))(?!\p{L})`,
  String.raw`(?<!\p{L})(?:не|ні|нельзя|невозможно|неможливо|невъзможно|няма|нема|није|нису|неће|жоқ|жок|эмес|емес|\p{L}{2,}(?:м[ае]|п[ае]|б[ае])(?:д[ыіи]|ган|ген|йт|йди)|\p{L}*гүй)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:emas|oshmadi|\p{L}{2,}(?:madi|magan|maydi|mändir))(?!\p{L})`,
  String.raw`(?<!\p{L})(?:لم|لن|ليست?|غير\s+(?:مكتمل|ناجح|مقبول|كاف)\p{L}*|ي?تعذ?ّ?ر|عدم\s+(?:كفاي\p{L}*|[إا]تمام|نجاح|قبول)|لا\s+يمكن|نشد|نشده|نگرفت|نپذیرفت|نمی\s?\u200c?\p{L}+|ناموفق|نہیں|نہ|نەکرا|نەبوو)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:לא|טרם)(?!\p{L})`,
  'नहीं|नही|नाही|छैन|भएन|হয়নি|হয়নি|যায়নি|যায়নি|ਨਹੀਂ|નથી|નહીં|ନାହିଁ|இல்லை|வில்லை|లేదు|కాలేద|ಇಲ್ಲ|ಆಗಿಲ್ಲ|ಲಿಲ್ಲ|ഇല്ല|ില്ല|නොවීය|නොවුණ|නොහැකි|නැත',
  String.raw`ไม่|มิได้|ບໍ່|មិន|ពុំ|(?<!\p{L})(?:không|chưa|chua|tidak|belum|tak|hindi)(?!\p{L})`,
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
  String.raw`(?:لم|لست|ليس)\s+(?:تقم|تقوم\p{L}*|أنت|انت|تكن|تطلب|تنفذ|تجر)|لא\s+ביצעת|אם\s+לא|לא\s+(?:אתה|את|אני|זיהית|מזהה)|(?:ไม่)(?:ได้(?:ทำ|เป็น)|ใช่(?:คุณ|ท่าน)|ควร|รู้จัก)|không\s+(?:phải|chia\s+sẻ|cung\s+cấp|thực\s+hiện\s+giao)|(?:tidak|tak)\s+(?:melakukan|mengenal|membagikan|kongsi|anda)`,
  '本人(?:以外|で(?:は)?な)|心当たり|身に覚え|본인이\\s?아|요청하지\\s?않',
].join('|'), 'iu');
/** The bank never asks for the code, "do not share", "do not reply": advice, whatever noun it names. */
const ADVICE = /(?<!\p{L})(?:otp|pin|cvv|cvc|password|passcode|parol\p{L}*|пароль|код[аыу]?|passwort|kennwort|mot\s+de\s+passe|contrase\p{L}+|clave|senha|codice|hasł\p{L}+|kod\p{L}{0,2}|reply|respond|repondre|répondre|responder|antworten|rispondere|share|partager|compart\p{L}+|weitergeben)(?!\p{L})|رمز|كلمة|密码|密碼|暗証|비밀번호|รหัส/iu;
/** "456,00 kr. er tilbageført", "Rs. 450 spent": the point of a short word ends no sentence. */
export const SENTENCE_ENDS = /[.!?؟;](?=\s|$)(?!(?<=(?<!\p{L})(?:kr|rs|tk|rp|sh|ksh|руб|р|грн|лв|дин|ден|din|nr|no|tel|ref|st|ltd|inc|acc?t?)\.)\s+[\p{Ll}\p{Nd}])|[。！？；\n]/giu;
/** The sentence around a place in the text, with the mark that ends it. */
const sentenceAround = (source: string, place: number): { from: number; to: number } => {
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
  String.raw`(?<!\p{L})(?:est-ce\s+(?:bien\s+)?vous|c['’]?\s?[ée]tait\s+(?:bien\s+)?vous|[êe]tes[-\s]vous\s+[àa]\s+l|avez-vous\s|reconnaissez-vous|(?:fuiste|fue|eres|es|has\s+sido|ha\s+sido)\s+(?:t[úu]|usted|vos)|(?:la\s+|lo\s+)?reconoces?|(?:realiz|hic|autoriz)[aoi]?(?:s?te|ste)|has\s+(?:hecho|realizado))(?!\p{L})`,
  String.raw`(?<!\p{L})(?:(?:sei|eri)\s+(?:stat[oa]\s+)?tu|[èe]\s+stat[oa]\s+lei|(?:la\s+|lo\s+)?riconosc[ie]|hai\s+(?:effettuato|fatto|autorizzato)|(?:foi|foste|[ée])\s+(?:voc[êe]|tu)|(?:voc[êe]\s+)?reconhece|voc[êe]\s+fez)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:(?:var|er|är)\s+(?:det|dette|detta)\s+(?:du|deg|dig)|har\s+du\s+(?:gjort|brukt|godkänt|foretaget)|olitko\s+(?:se\s+)?sinä|teitkö|tunnistatko|(?:czy\s+)?to\s+(?:ty|pan|pani)|rozpoznajesz|(?:jste|byl[aiy]?\s+jste|ste)\s+to\s+vy|pozn[áa]v[áa]te|(?:ön|te)\s+volt\p{L}*|ai\s+fost\s+tu|recunoa[șs]te[țt]i|recuno[șs]ti)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:siz\s+mi(?:siniz|ydiniz)?|size\s+mi\s+ait|это\s+(?:были\s+)?вы|вы\s+(?:совершал|оплачивал)\p{L}*|це\s+(?:були\s+)?ви|εσείς|εσύ|αναγνωρίζετε|apakah\s+(?:ini\s+)?anda|adakah\s+(?:ini\s+)?anda|có\s+phải\s+(?:là\s+)?(?:bạn|quý\s+khách)|je,?\s+ni\s+wewe)(?!\p{L})`,
  String.raw`(?<!\p{L})هل\s+(?:هذا\s+[أا]نت|[أا]نت|قمت|كنت)|זה\s+(?:אתה|את)|האם\s+ביצעת|क्या\s+(?:यह\s+)?आप|(?:您|你)?本人(?:操作|交易|消[费費])?[吗嗎]|是否(?:为|為)?(?:您|你)?本人|ご本人|본인(?:이|의)?\s?(?:맞|거래)|ใช่(?:คุณ|หรือไม่|ไหม|มั้ย)|คุณ(?:เป็นผู้)?ทำรายการ`,
].join('|'), 'iu');
const NOT_IN_IT = /(?<!\p{L})(?:not|no|non|nicht|kein\p{L}{0,2}|não|nao|nie|не|ne|inte|ikke|niet|geen|ei|en|değil|nem|δεν|לא|ليس|لم|لست|không|bukan|tidak)(?!\p{L})|n['’]t(?!\p{L})|[不没沒非]|아니|아닌|ไม่|नहीं/iu;
/** "ใช่หรือไม่": the Thai "or not" that makes a question of any sentence says nothing against it. */
export const saysNot = (text: string): boolean => NOT_IN_IT.test(text.replace(/หรือ(?:ไม่|เปล่า)/g, ''));
/** "Reply YES or NO", "Responda SI o NO": what the bank is told decides whether the payment is made. */
const YES_OR_NO = /(?<!\p{L})(?:yes|y|s[íi]|oui|ja|tak|sim|да|так|evet|ναι|نعم|כן)["'”»]?\s*(?:or|o|ou|oder|of|eller|lub|или|або|veya|ή|أو|או|\/)\s*["'“«]?(?:no|n|non|nein|nee|nej|nei|nie|não|нет|ні|hayır|όχι|لا|לא)(?!\p{L})/iu;
/**
 * The bank asks before it tells ("Is this you? £45.60 at Amazon"), or afterwards whether it was the reader. "Not you?",
 * "Need help?" and "¿Quieres aplazarlo?" behind a payment are no such question.
 */
export const asksWhetherYou = (source: string, amount: { start: number; end: number }): boolean => {
  if (YES_OR_NO.test(source)) return true;
  for (const mark of source.matchAll(/\p{Script=Greek}/u.test(source) ? /[?？؟;](?=\s|$)/gu : /[?？؟](?=\s|$|\p{Lo})|か(?=[。\s]|$)/gu)) {
    const { from } = sentenceAround(source, mark.index!);
    const question = source.slice(from, mark.index!);
    if (saysNot(question) || /https?:\S*$|www\.\S*$/i.test(question)) continue;
    // "Paid ? 450.00 to Ramesh": the sign of the money, in letters the phone did not have.
    if (mark.index! < amount.start ? WAS_IT_YOU.test(question) || (/\S$/.test(question) && question.trim().split(/\s+/).length > 1) : WAS_IT_YOU.test(question)) return true;
  }
  return false;
};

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
  String.raw`запрос\p{L}*|просьб\p{L}*|сч[её]т\s+на\s+(?:оплату|сумму)|запит\p{L}*|рахунок\s+на|заявк\p{L}*|искане|фактур\p{L}*|zahtjev\p{L}*|zahtev\p{L}*|захтев\p{L}*|αίτημα|αίτηση|τιμολόγιο|(?:ödeme\s+|para\s+)?(?:isteği|istek|talebi|talep)|ödəniş\s+sorğusu|sorğu`,
  String.raw`طلب\p{L}*|فاتورة|درخواست|صورتحساب|בקש\p{L}+|חשבונית|permintaan\p{L}*|tagihan|invois|yêu\s+cầu|hóa\s+đơn|ombi|ankara|հայտ|մոთხოვნა|მოთხოვნა|ინვოისი`,
].join('|');
const PAPER_BEFORE = new RegExp(String.raw`(?<!\p{L})(?:${PAPERS})(?:\s+(?!paid|bezahlt|payée?|pagad|pagat|opłacon|оплачен)\p{L}+){0,3}\s*:?\s*¤`, 'iu');
const PAPER_BEHIND = new RegExp(String.raw`¤\s+(?:(?!(?:to|from|an|à|para|aan|till|til|do|dla)\s)\p{L}+\s+){0,2}?(?:${PAPERS})(?!\p{L})`, 'iu');
const PAPER_UNCASED = /(?:請求|リクエスト|청구|요청|请求|收款要求|अनुरोध|मांग|অনুরোধ|คำขอ|ใบแจ้งหนี้)/u;
/** Between the amount and the paper: "£45.00 for invoice 123" was paid for it. */
const FOR_PAPER = /¤\s+(?:for|für|pour|por|para|per|voor|for|för|za|za|pentru|за|για|için|untuk|cho|kwa)\s/iu;
/** Where a sentence whose amount is written as ¤ names the invoice or the request for it, or -1. */
export const requestAt = (told: string): number => {
  const before = told.search(PAPER_BEFORE);
  if (before >= 0) return before;
  const behind = FOR_PAPER.test(told) ? -1 : told.search(PAPER_BEHIND);
  return behind >= 0 ? behind : told.search(PAPER_UNCASED);
};

const PAYMENTS = String.raw`(?:(?:card|online|contactless)\s+)?(?:payment|purchase|transaction|transfer)`;
/** "Autoriza este pago", "Potwierdź płatność", "Verify card payment" above or in front of the amount: nothing is paid until the reader answers. */
const TO_APPROVE = new RegExp(String.raw`(?:^|[\n.!?:]\s*)(?:` + [
  String.raw`(?<!\p{L})(?:(?:please\s+)?(?:approve|confirm|authori[sz]e|verify|review)\s+(?:(?:this|your|the|a)\s+)?${PAYMENTS}(?!\p{L})|${PAYMENTS}\s+(?:verification|approval\s+(?:needed|required|request\p{L}*))(?!\p{L})|card\s+verification(?!\p{L})|(?:suspicious|unusual|unrecogni[sz]ed|suspected)\s+(?:${PAYMENTS}|activity)(?!\p{L}))`,
  String.raw`(?<!\p{L})(?:zahlung|kauf|[üu]berweisung|transaktion|kartenzahlung)\s+(?:jetzt\s+)?(?:freigeben|best[äa]tigen|autorisieren)(?!\p{L})|(?<!\p{L})(?:confirmez|validez|autorisez|approuvez)\s+(?:votre|ce|le|cet|cette|un)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:autori[zc][ae]|confirm[ae]|aprueb[ae]|valid[ae]|autorize|aprove)\s+(?:este|esta|tu|su|el|la|o|a|seu|sua)\s+(?:pago|compra|transferencia|operaci[óo]n|transacci[óo]n|pagamento|transa[çc][ãa]o|transfer[êe]ncia)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:autorizza|conferma|approva)\s+(?:il|la|questo|questa|l['’])\s*(?:pagamento|acquisto|transazione|operazione)(?!\p{L})|(?<!\p{L})(?:bevestig|autoriseer|keur)\s+(?:je|uw|deze|de)\s+(?:betaling|aankoop|transactie)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:potwierd[źz]|zatwierd[źz]|autoryzuj)\s+(?:p[łl]atno[śs][ćc]|transakcj[ęe]|zakup|przelew)(?!\p{L})|(?<!\p{L})(?:potvr[ďd]te|schvalte|schv[áa][ľl]te)\s+(?:platbu|transakc[iu]|n[áa]kup)(?!\p{L})|(?<!\p{L})onay\s+bekle(?:yen|niyor)|(?<!\p{L})(?:[öo]demeyi|i[şs]lemi)\s+onayla\p{L}*`,
  String.raw`(?<!\p{L})(?:godk[äa]nn|bekr[äa]fta|godkjenn|bekreft|godkend|bekr[æa]ft)\s+(?:betalning(?:en)?|k[öo]p(?:et)?|betaling(?:en)?|kj[øo]p(?:et)?|k[øo]b(?:et)?)(?!\p{L})|(?<!\p{L})(?:confirm[ăa]|confirma[țt]i|aprob[ăa]|autorizeaz[ăa])\s+(?:plata|tranzac[țt]ia)(?!\p{L})`,
  String.raw`(?<!\p{L})подтвердите\s+(?:оплату|плат[её]ж|покупку|операцию|перевод)|(?<!\p{L})підтвердьте\s+(?:оплату|платіж|покупку|операцію|переказ)|(?<!\p{L})(?:επιβεβαιώστε|εγκρίνετε)\s|(?<!\p{L})(?:hagyja|hagyd)\s+jóvá(?!\p{L})`,
  String.raw`(?:يرجى|الرجاء)\s+(?:الموافقة|تأكيد|اعتماد)\s+(?:على\s+)?(?:ال)?(?:عملية|دفع|شراء|معاملة)|(?:请|請)(?:确认|確認|授权|授權|批准)(?:付款|支付|交易)|(?:承認|確認)(?:待ち|が必要|してください)|(?:승인|확인)\s?(?:요청|필요|대기)`,
].join('|') + ')', 'iu');
export const asksToApprove = (lead: string): boolean => TO_APPROVE.test(lead);

/** "The overdraft fee charged to your account will be £5.00": the figure itself is still to come. */
export const WILL_BE = /(?<!\p{L})(?:will|shall|is\s+going\s+to)\s+(?:now\s+)?be\s*(?:only\s+)?¤|(?<!\p{L})(?:wird|werden)\s+¤\s+(?:betragen|kosten)|(?<!\p{L})(?:sera|ser[áa]|serán|sarà|serão)\s+(?:de\s+|di\s+)?¤/iu;
/** "… geschickt bekommen", "gestuurd gekregen", "fått överfört": the reader is the one it was sent to, though the sentence opens with "you have". */
export const GOT_SENT = /(?<!\p{L})(?:(?:geschickt|gesendet|gesandt|(?:ü|ue|u)berwiesen|transferiert|ausgezahlt|gezahlt|bezahlt)\s+(?:bekommen|erhalten|gekriegt)|(?:toe)?(?:gestuurd|overgemaakt|overgeboekt|gestort|betaald)\s+gekregen|f[åa]tt?(?:et)?\s+(?:tilsendt|overført|sendt|skickat|överfört))(?!\p{L})/iu;
/**
 * A mobile or other ordinary telephone number as the sender. Anyone can write from one, so what it says about money is asked
 * about. Not the short codes, the toll-free numbers of North America and the corporate numbers of China (106…) and Korea
 * (15xx-xxxx) that banks do use.
 */
export const isPrivateNumber = (sender: string | null | undefined): boolean => {
  const text = (sender ?? '').trim();
  if (!/^\+?[\d\s().-]+$/.test(text)) return false;
  const digits = text.replace(/\D/g, '');
  return digits.length >= 9 && !/^(?:86)?106\d{5,}$/.test(digits) && !/^(?:82)?0?1[5-9]\d{6}$/.test(digits) && !/^1?8(?:00|33|44|55|66|77|88)\d{7}$/.test(digits);
};
/** "If this was not you", "Nicht Sie?", "¿No fuiste tú?", "如非本人": the line a fake alert puts before the number it wants called. */
export const NOT_YOU = new RegExp([
  String.raw`(?<!\p{L})(?:(?:si\s+)?ce\s+n['’]?\s?(?:est|était|etait)\s+pas\s+vous|pas\s+vous\s*\?|n['’]?(?:êtes|etes)\s+pas\s+[àa]\s+l['’]?origine|nicht\s+(?:sie|du)\s*\?|(?:waren|warst)\s+(?:sie|du)\s+(?:das|es)?\s*nicht|no\s+(?:fuiste|has\s+sido|fue\s+usted|es\s+usted|eres\s+t[úu]|ha\s+sido|(?:la\s+|lo\s+)?reconoce\p{L}*)|n[ãa]o\s+(?:foi\s+voc[êe]|reconhece\p{L}*)|non\s+(?:sei\s+(?:stat\p{L}|tu)|[èe]['’]?\s+stat\p{L}|eri|riconosc\p{L}+)|niet\s+(?:jij|u)\s*\?|(?:was|bent)\s+(?:u|jij|je)\s+(?:dit|dat)\s+niet)`,
  String.raw`(?<!\p{L})(?:to\s+nie\s+(?:ty|pan)|nie\s+(?:ty|rozpozna\p{L}+)|nejste\s+to\s+vy|(?:nebyl|neprov[áa]d)\p{L}*\s+jste|nem\s+(?:ön|te)|nu\s+(?:ai|a[țt]i|recunoa\p{L}+)|(?:это\s+)?не\s+вы|не\s+соверша\p{L}+|це\s+не\s+ви|siz\s+değil\p{L}*|size\s+ait\s+değil\p{L}*|var\s+det\s+(?:ikke|inte)\s+(?:deg|dig|du)|(?:ikke|inte)\s+(?:deg|dig|du)\s*\?|bukan\s+(?:anda|kamu)|không\s+phải\s+(?:bạn|quý))(?!\p{L})`,
  String.raw`(?<!\p{L})(?:nicht\s+von\s+(?:ihnen|dir)|etkö\s+(?:se\s+ollut\s+)?sinä|et(?:te)?\s+(?:sinä|te)\s+(?:tehnyt|ollut)|δεν\s+(?:ήσασταν|είστε|ήσουν|το\s+κάνατε)\s+εσ\p{L}+|siz\s+(?:degil|deyil)\p{L}*|khong\s+phai\s+(?:ban|quy)|hindi\s+(?:ikaw|ba\s+ikaw)|nem\s+[öo]n\s+volt|nu\s+(?:e[șs]ti|sunte[țt]i)\s+(?:tu|dvs)|не\s+(?:сте|бяхте)\s+вие|ni(?:ste|si)\s+(?:to\s+)?(?:vi|ti)|neboli\s+ste\s+to\s+vy|ei\s+olnud\s+teie|tas\s+nebij\p{L}+\s+jūs|ne\s+jūs|сіз\s+емес|si\s+wewe|не\s+ви)(?!\p{L})`,
  String.raw`لست\s+[أا]نت|لم\s+تكن\s+[أا]نت|شما\s+نبودید|شما\s+نیستید|(?<!\p{L})לא\s+(?:אתה|את|ביצעת\p{L}*)(?!\p{L})|თქვენ\s+არ|դուք\s+չեք`,
  String.raw`ไม่ใช่คุณ|ไม่ได้(?:ทำ|เป็น)|لم\s+تقم|(?:[إا]ذا|[إا]ن)\s+لم|如非本人|非本人|本人(?:で|では)な|心当たり|본인(?:이)?\s?아(?:니|닐|닌)`,
].join('|'), 'iu');

/** One to four words with a capital that open a sentence: a person, or a company. The words behind them are tested without regard to capitals. */
const SOMEBODY = /^[^\p{L}¤]*((?:\p{Lu}[\p{L}\p{M}'’.&-]*\s){1,4})/u;
const NOBODY = /^(?:you|your|we|our|i|it|this|that|the|card|visa|mastercard|payment|purchase|transfer|se|ya|has|hemos|nous|vous|wir|sie|du|ihr|er|es|noi|abbiamo|autopay|today|total|вы|ты|мы|ви|ти|ми)$/iu;
/** Whether the sentence opens with somebody's name and goes on with one of these words. */
const bySomebody = (marked: string, goesOn: RegExp): boolean => {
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
  String.raw`(?:has\s+|just\s+)?(?:received|accepted|claimed|collected|got)\s+(?:your|the)\s+(?:¤|transfer|money|funds|e-?transfer|interac|zelle)`,
  String.raw`(?:ha\s+)?(?:recibido|recibi[óo]|aceptado|acept[óo]|cobrado|cobr[óo])\s+(?:tu|su)\s+(?:¤|bizum|transferencia|dinero|env[íi]o)`,
  String.raw`(?:recebeu|aceitou|resgatou)\s+(?:[oa]\s+)?(?:seu|sua|teu|tua)s?\s+(?:¤|pix|transfer\p{L}+|dinheiro)`,
  String.raw`a\s+(?:bien\s+)?(?:re[çc]u|accept[ée]|encaiss[ée])\s+(?:ton|ta|tes|votre|vos)\s+(?:¤|virement|argent|transfert|paylib|wero)`,
  String.raw`ha\s+(?:ricevuto|accettato)\s+(?:(?:il|la|i)\s+)?(?:tuo|tua|tuoi|suoi)\s+(?:¤|bonifico|soldi|denaro|trasferimento)`,
  String.raw`hat\s+(?:deine?n?|ihre?n?)\s+(?:¤|überweisung|geld|betrag|zahlung)[^.!?]{0,30}\s(?:erhalten|bekommen|angenommen)`,
  String.raw`heeft\s+(?:je|jouw|uw)\s+(?:¤|overboeking|geld|bedrag|overschrijving)[^.!?]{0,30}\s(?:ontvangen|geaccepteerd|aangenomen)`,
  String.raw`(?:otrzyma[łl]a?|odebra[łl]a?|przyj[ąę][łl]a?)\s+(?:twoje|twój|twoj|twoją|twoja)\s+(?:¤|przelew|pieni[ąa]dze|blik)`,
  String.raw`har\s+(?:mottagit|fått|tagit\s+emot|mottatt|modtaget|hentet)\s+(?:din|dina|dine|ditt|dit)\s+(?:¤|betaling|betalning|overførsel|overføring|överföring|penge|penger|pengar)`,
  String.raw`(?:p[řr]ijal|obdr[žz]el|dostal)a?\s+(?:va[šs]i|va[šs]e|va[šs]u|tvoje|tvou|tvoju)\s+(?:¤|platbu|peníze|peniaze)`,
  String.raw`(?:получил|принял|отримав|отримал|прийняв|прийнял)\p{L}*\s+(?:ваш|тво)\p{L}*\s+(?:¤|перевод|переказ|деньг\p{L}*|кошти)`,
  String.raw`gönderdiğin(?:iz)?\s+¤\S{0,6}\s+(?:aldı|kabul\s+etti|teslim\s+aldı)`,
].join('|') + ')', 'iu');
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
const WAS_PAID_YOU = /(?<!\p{L})your\s+(?:invoice|payment\s+request|money\s+request|request)(?!\p{L})[^.!?]{0,40}?\s(?:has\s+been|was|is|got)\s+(?:paid|settled)\s+by\s/iu;
/** "Emma spent ¤ at GREGGS with her card": a child's or a partner's card, told to the one who keeps an eye on it. */
const THEY_SPENT = new RegExp('^(?:' + [
  String.raw`(?:has\s+|just\s+)?(?:spent|used\s+(?:his|her|their)\s+card|bought)(?!\p{L})(?=[^.!?]{0,40}¤)|(?:has\s+|just\s+)?paid\s+¤\s+(?:at|to|for|with\s+(?:his|her|their))(?!\p{L})`,
  String.raw`(?:ha\s+gastado|gast[óo]|ha\s+pagado|pag[óo])\s+¤\s+(?:en|a|con)(?!\p{L})`, String.raw`(?:gastou|pagou)\s+¤\s+(?:em|no|na|a|com)(?!\p{L})`,
  String.raw`a\s+(?:d[ée]pens[ée]|pay[ée])\s+¤\s+(?:chez|[àa]|au|avec)(?!\p{L})`, String.raw`ha\s+(?:speso|pagato)\s+¤\s+(?:da|presso|in|a|con)(?!\p{L})`,
  String.raw`hat\s+(?:bei\s[^.!?¤]{2,40}\s)?(?:für\s)?¤\s(?:[^.!?]{0,40}\s)?(?:ausgegeben|bezahlt|gezahlt)(?!\p{L})`, String.raw`heeft\s+(?:bij\s[^.!?¤]{2,40}\s)?(?:voor\s)?¤\s(?:[^.!?]{0,40}\s)?(?:uitgegeven|betaald|besteed)(?!\p{L})`,
  String.raw`(?:wyda[łl]|zap[łl]aci[łl])a?\s+¤\s`, String.raw`(?:har\s+)?(?:spenderat|spenderade|handlade\s+f[öo]r|betalade|brukte|brugte|betalte|k[øo]bte|kj[øo]pte)\s+¤\s`, String.raw`(?:потратил|оплатил|заплатил|витратил|витратив|сплатил|сплатив)\p{L}{0,2}\s+¤\s`,
].join('|') + ')', 'iu');
/** Whose payment it is where the sentence (with ¤ for the amount) opens with somebody else. */
export const anothersMoney = (marked: string): 'reached' | 'paid-you' | 'spent' | null => (
  bySomebody(marked, REACHED_THEM) ? 'reached' : bySomebody(marked, PAID_YOU) || WAS_PAID_YOU.test(marked) ? 'paid-you' : bySomebody(marked, THEY_SPENT) ? 'spent' : null);
/**
 * "You spent ¤ at Tesco and ¤ at Pret A Manger": two payments in one sentence, each with its own shop. "5 x Apple zu ¤": one of
 * several, and the whole is not printed.
 */
const AT = String.raw`(?:at|@|bei|en|chez|presso|em|no|na|bij|hos|på|i|in|w|we|v|ve|u|в|во|у|la|da|to|an|a|à|à\s+la|for)`;
export const twoPayments = (marked: string): boolean => new RegExp(String.raw`¤\s+${AT}\s+[^¤.!?]{2,60}?(?:,|&|(?<!\p{L})(?:and|und|y|e|et|en|og|och|i|a|ja|και|и|та|ve|dan|at)(?!\p{L}))\s*(?:for\s+)?¤\s+${AT}\s+\p{L}`, 'iu').test(marked) ||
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
  String.raw`|בוטל[הו]?|הוחזר[הו]?|(?:تم\s+)?إلغاء(?:ها|ه)|ملغ(?:اة|ى|ي|ية)|مرتجع[ةه]?|برگشت\s+خورده?|لغو\s+شد|रद्द|დაბრუნდა|გაუქმდა|გაუქმებული\p{L}*|վերադարձվել|չեղարկվել`;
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
  String.raw`(?<!\p{L})(?:contesta[çc][ãa]o|reclama[çc][ãa]o|contestazione|disconoscimento|contesta[țt]i[aei]|reclama[țt]i[aei]|betwisting|klacht|reklamacj[aęei]|reklam[aá]c[ieu]|reklam[aá]ci[aóoeju]|panasz\p{L}*|αμφισβήτηση\p{L}*|indsigelse|reklamasjon|reklamaatio|kiistämi\p{L}+|претензи\p{L}|претензі\p{L}|оспариван\p{L}+|оскарженн\p{L}|рекламаци\p{L}|оспорван\p{L}+|reklamacij\p{L}+|prigovor\p{L}*|sanggahan|sengketa|pertikaian|khiếu\s+nại|tra\s+soát|malalamiko)(?!\p{L})(?:[^.!?\n]|\.\d){0,40}¤`,
  String.raw`(?:اعتراض|شكوى|شكوا|نزاع|הכחש|ערעור|מחלוקת|異議申立|調査依頼|คัดค้าน|ปฏิเสธรายการ)[^.!?\n]{0,60}¤`,
  String.raw`¤(?:[^.!?\n]|\.\d){0,60}(?:itiraz\p{L}*\s+(?:alın|değerlendir|kabul|sonuç|incele|ulaş)|이의\s?(?:신청|제기)|(?:异议|争议|拒付|申诉|爭議|申訴|異議)|विवाद|शिकायत)`,
  String.raw`(?:异议|争议|拒付|申诉|爭議|申訴|異議|이의\s?(?:신청|제기))[^。！？\n]{0,40}¤`,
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

/**
 * Paperwork about a payment that did not move: "Dauerauftrag … wurde erfasst", "Your dispute of $45.60 at …", "退款申请 … 已提交",
 * "a new purchase limit of $500.00". `told` is the sentence with ¤ for its amount; `taken` the words in it that say money was taken.
 */
export const isPaperwork = (told: string, taken: readonly string[]): boolean => {
  if (OBJECTION.test(told) || REFUND_ASKED.test(told) || LIMIT_OF.test(told) || BILL_FIXED.test(told) || LEAVE_TO_TAKE.test(told)) return true;
  const without = (word: RegExpExecArray): string => `${told.slice(0, word.index)} ${told.slice(word.index + word[0].length)}`;
  const order = ORDER_AT.exec(told);
  if (order && !taken.some((word) => !ORDER_SET_UP.test(word)) && (NEW_ORDER.test(told) || PERMANENT_NOTED.test(told) || ORDER_SET_UP.test(without(order)))) return true;
  const byItself = BY_ITSELF_AT.exec(told);
  return !!byItself && !taken.some((word) => !SET_UP_AT.test(word)) && SET_UP_AT.test(without(byItself));
};

/** What a bank tells its customers to keep to themselves. */
const SECRET = new RegExp([
  String.raw`(?<!\p{L})(?:otp|m?pins?|tan|mtan|pushtan|tac|cvv2?|cvc2?|nip|token|passcodes?|pass\s?words?|codes?|mot\s+de\s+passe|geheimzahl|passwort|kennwort|zugangsdaten|wachtwoord|pincode|\p{L}*code|contrase\p{L}+|claves?|c[óo]digos?|senhas?|codice|codici|lozink\p{L}*|geslo|salasana\p{L}*|tunnuslu\p{L}*|l[öo]senord\p{L}*|adgangskode\p{L}*|passord\p{L}*|kode\p{L}*|kod\p{L}*|k[óo]d\p{L}*|has[łl]\p{L}*|hesl\p{L}*|jelsz\p{L}*|parol\p{L}*|[şs]ifre\p{L}*|κωδικ\p{L}*|код\p{L}*|парол\p{L}*|п[иі]н\p{L}*|kata\s+(?:sandi|laluan)|ma\s+(?:otp|pin|xac\s+thuc)|mã\s+\p{L}+|m[ậa]t\s+kh[ẩa]u|namba\s+(?:ya|yako)\s+siri|nywila)(?!\p{L})`,
  String.raw`رمز|الرقم\s+السري|كلمة\s+(?:السر|المرور)|رمزك|کد|גלוי|קוד|סיסמ|验证码|密码|驗證碼|密碼|口令|暗証番号|認証番号|パスワード|비밀번호|인증번호|รหัส|ओटीपी|पिन|पासवर्ड|ওটিপি|পিন|კოდ|կոդ`,
].join('|'), 'iu');
/** "Never", "do not", "nobody", in the sentence of the secret. */
const KEEP_IT = new RegExp([
  String.raw`(?<!\p{L})(?:never|not|n['’]t|nobody|no\s+one|nunca|jam[áa]s|jamais|ne\s+\p{L}+\s+pas|no|n[ãa]o|nie|niemals|nicht|nooit|niet|mai|non|nigdy|nikdy|ne|soha|niciodat[ăa]|nu|asla|\p{L}+m[ae]y[ıi]n(?:[ıi]z)?|\p{L}+m[ae]z|ποτέ|μην?|δεν|aldrig|aldri|inte|ikke|[äa]lk?[äa]\p{L}*|koskaan|никогда|никому|не|ніколи|нікому|никога|nikad\p{L}*|nikoli|никад|kh[ôo]ng|đừng|dung|jangan|tidak|huwag|usi\p{L}*|kamwe|verm[əe]yin|heç)(?!\p{L})`,
  String.raw`n['’]t(?!\p{L})|لا\s|عدم|ابد|أبد|هرگز|ند[هی]|אל\s|לא\s|לעולם|请勿|請勿|切勿|勿|不要|不会|不會|不得|しない|ません|마세요|마십시오|않습니다|말고|ห้าม|อย่า|ไม่|न\s|नहीं|मत|কখনো|না(?!\p{L})|არ(?!\p{L})|մի(?!\p{L})`,
].join('|'), 'iu');
/** What nobody should do with it, or the bank will never do. "Not accepted: wrong code" holds no such word. */
const GIVE_AWAY = new RegExp([
  String.raw`(?<!\p{L})(?:share|disclose|reveal|give|tell|provide|send|forward|asks?|request|needed|compart\p{L}+|partilh\p{L}*|revel\p{L}+|com{1,2}uni\p{L}+|informe\p{L}*|forne\p{L}+|p[íie]d[iaeo]\p{L}*|solicit\p{L}*|divulg\p{L}*|partag\p{L}+|donne\p{L}*|transmett\p{L}+|demand\p{L}+|chied\p{L}+|fragen|weitergeben|geben|nennen|mitteilen|teilen|delen|deel|geef|vragen|vraag|podawa\p{L}*|podaj\p{L}*|udost[ęe]pni\p{L}*|pros[iz]\p{L}*|(?:ne)?sd[ěe]luj\p{L}*|(?:ne)?poskytuj\p{L}*|(?:ne)?oznamuj\p{L}*|spune\p{L}*|adja|ossza|k[ée]r\p{L}*|payla[şs]\p{L}*|s[öo]yleme\p{L}*|verme\p{L}*|isteme\p{L}*|μοιρ\p{L}+|κοινοποι\p{L}+|αποκαλ\p{L}+|ζητ\p{L}+|dela|l[äa]mna|uppge|fr[åa]ga\p{L}*|del|oplys\p{L}*|sp[øo]rg?\p{L}*|oppgi|jaa|kerro|luovuta|kysy\p{L}*)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:сообща|говори|передава|называ|спрашива|повідомля|кажіть|споделя|предоставя|саопштава|dijeli|otkriva|deli|kongsi|beritahu|berikan|bagikan|memberi|meminta|cung\s+c[ấa]p|chia\s+s[ẻe]|ibahagi|ibigay|toa|mpe|shiriki|payla[şs]|verm[əe])\p{L}*`,
  String.raw`تشارك|مشارك|تفصح|تعط|ترسل|تخبر|يطلب|نطلب|تطلب|افش|اطلاع|در\s+اختیار|למסור|תמסר|תמסור|לשתף|נבקש|泄露|洩露|透露|告知|提供|转发|告诉|告訴|索取|外洩|教え|伝え|共有|お聞き|알려|공유|요구|บอก|เปิดเผย|แจ้ง|แชร์|साझा|बता|शेयर|শেয়ার|বলবেন|გაუზიარ|გაანდ|հայտն|փոխանց`,
].join('|'), 'iu');
const WENT_WRONG = /(?<!\p{L})(?:declin|fail|reject|unsuccess|incorrect|wrong|invalid|expired|rechaz|recus|refus|abgelehnt|odrzuc|отклон|відхил)/iu;
/** Thai and Lao put no stop before the same advice: "… 7-ELEVEN 12/10 ห้ามบอกรหัส OTP กับผู้อื่น". */
const ADVICE_WITHOUT_STOP = /(?<=\S\s?)(?:(?:กรุณา|โปรด)?(?:ห้าม|อย่า)(?:บอก|เปิดเผย|แจ้ง|แชร์|ให้|ส่ง)|(?:ກະລຸນາ)?(?:ຫ້າມ|ຢ່າ)(?:ບອກ|ເປີດເຜີຍ|ແຈ້ງ|ແຊຣ໌|ໃຫ້|ສົ່ງ))[^\n\d]{0,40}(?:รหัส|ລະຫັດ|OTP|PIN)[^\n\d]*/giu;
/**
 * "Do not share your PIN or OTP with anyone", "请勿向任何人泄露验证码": the line under every alert, blanked. A line that holds
 * figures of its own is left as it is: there the code itself may stand.
 */
export const withoutAdvice = (source: string): string => {
  if (!SECRET.test(source) || !KEEP_IT.test(source)) return source;
  let text = source.replace(ADVICE_WITHOUT_STOP, (line) => ' '.repeat(line.length)); let from = 0;
  const cut = (to: number): void => {
    const line = source.slice(from, to);
    if (from > 0 && !/\p{Nd}{3}|\p{Nd}[.,]\p{Nd}|\p{Sc}/u.test(line) && SECRET.test(line) && GIVE_AWAY.test(line) && KEEP_IT.test(line) && !WENT_WRONG.test(line)) text = text.slice(0, from) + line.replace(/[^\n]/gu, (ch) => ' '.repeat(ch.length)) + text.slice(to);
    from = to;
  };
  for (const end of source.matchAll(SENTENCE_ENDS)) cut(end.index! + end[0].length);
  cut(source.length);
  return text;
};
