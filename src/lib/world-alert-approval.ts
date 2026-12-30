/**
 * "You have a transaction to verify", "Une opération nécessite votre validation", "您有一笔交易待验证": the words in front of an amount that
 * say it still waits for the reader. The bank asks before it pays, and a second notice tells that it paid.
 *
 * Each language has two shapes: a payment "to verify", and one that "needs", "waits for" or "requires" it. A payment that has been
 * confirmed ("payment confirmed", "bestätigt", "подтверждена") is in none of them.
 */
const start = String.raw`(?<![\p{L}\p{M}])`;
/** At most two small words in between: "wartet auf Ihre Freigabe". */
const near = String.raw`\s+(?:[\p{L}\p{M}'’-]+\s+){0,2}?`;

const LATIN = [
  // English
  String.raw`(?:transaction|purchase|payment|transfer|operation|order|withdrawal)s?\s+(?:(?:that|which|you)\s+)?(?:(?:still\s+|yet\s+)?to\s+(?:be\s+)?|needs?\s+to\s+(?:be\s+)?|(?:has|have)\s+to\s+(?:be\s+)?|(?:must|should)\s+be\s+)(?:verif(?:y|ied)|authenticated?|confirm(?:ed)?|approved?|authori[sz]ed?|validated?)`,
  String.raw`(?:needs?|requires?|requiring|needing|await(?:s|ing)?|wait(?:s|ing)\s+for|pending|(?:transaction|purchase|payment|transfer)\s+for)${near}(?:verification|authentication|confirmation|approval|authori[sz]ation|validation)`,
  String.raw`(?:verification|authentication|confirmation|approval|authori[sz]ation|validation)\s+(?:is\s+)?(?:needed|required|requested|pending)`,
  // Spanish, Catalan, Galician
  String.raw`(?:por|para|sin|per|pendientes?\s+de|pendents?\s+de)\s+(?:verificar|autenticar|autentificar|confirmar|aprobar|aprovar|autorizar|autoritzar|validar)`,
  String.raw`(?:requier|requereix|necesit|necessit|precis|esper|pendient|pendent)\p{L}*${near}(?:verificaci|autenticaci|autentificaci|confirmaci|aprobaci|aprovaci|autorizaci|autoritzaci|validaci|ser\s+(?:verific|autentic|confirm|aprob|autoriz|valid))\p{L}*`,
  // Portuguese
  String.raw`(?:precis|requer|necessit|aguard|pendent|esper)\p{L}*${near}(?:verifica|autentica|confirma|aprova|autoriza|valida)\p{L}*`,
  String.raw`(?:a|para|por)\s+(?:verificar|autenticar|confirmar|aprovar|autorizar|validar)`,
  // French
  String.raw`[àa]\s+(?:v[ée]rifier|authentifier|confirmer|approuver|autoriser|valider)`,
  String.raw`(?:n[ée]cessit|requ(?:iert|i[èe]rent|[ée]rant)|attend|attente)\p{L}*\s+(?:(?:de|d['’]|une?|votre|ton|ta|la|vos)\s*){0,3}(?:v[ée]rification|authentification|confirmation|approbation|autorisation|validation)`,
  // Italian, Romanian
  String.raw`(?:da|di)\s+(?:verificare|autenticare|confermare|approvare|autorizzare|convalidare)`,
  String.raw`(?:richied|necessit|attes)\p{L}*${near}(?:verifica|autenticazione|conferma|approvazione|autorizzazione|convalida)`,
  String.raw`de\s+(?:verificat|autentificat|confirmat|aprobat|autorizat|validat)`,
  String.raw`(?:necesit[ăa]|a[șsş]teapt[ăa]|[îi]n\s+a[șsş]teptarea)${near}(?:verific|autentific|confirm|aprob|autoriz|valid)\p{L}*`,
  // German, Luxembourgish, Dutch, Afrikaans
  String.raw`(?:zu\s+(?:best[äa]tigen|verifizieren|authentifizieren|genehmigen|autorisieren|pr[üu]fen)|freizugeben|(?:zahlung|kauf|[üu]berweisung|transaktion|auftrag)\s+(?:zur\s+(?:freigabe|best[äa]tigung|authentifizierung)|authentifizieren|verifizieren|genehmigen))`,
  String.raw`(?:erforder|ben[öo]tig|wart|muss|m[üu]ssen)\p{L}*${near}(?:freigab|freigegeb|best[äa]tig|authentifizier|verifizier|genehmig|autorisier)\p{L}*|(?:freigabe|best[äa]tigung|authentifizierung|verifizierung|genehmigung)\s+(?:ist\s+)?(?:erforderlich|n[öo]tig|ausstehend|notwendig)`,
  String.raw`ze\s+(?:best[äa]tegen|verifiz[ée]ieren|autoris[ée]ieren)|(?:best[äa]tegung|fr[äa]igab)\s+(?:n[ée]ideg|erfuerderlech)`,
  String.raw`te\s+(?:verifi[ëe]ren|bevestigen|autoriseren|accorderen)|goed\s+te\s+keuren|(?:moet|wacht|vereist|vereisen|wag)\p{L}*${near}(?:verifi|bevestig|goedkeur|goedgekeurd|geverifieerd|autoris|geautoriseerd|akkoord)\p{L}*|(?:goedkeuring|bevestiging|verificatie|autorisatie|akkoord)\s+(?:is\s+)?(?:vereist|nodig|gevraagd)`,
  // Swedish, Norwegian, Danish, Icelandic, Faroese
  String.raw`(?:att|å|at)\s+(?:verifiera|bekr[äa]fta|godk[äa]nna|auktorisera|verifisere|bekrefte|godkjenne|autorisere|verificere|bekr[æa]fte|godkende)`,
  String.raw`(?:m[åa]ste|beh[öo]ver|v[äa]ntar\s+p[åa]|kr[äa]ver|m[åa]|skal|venter\s+p[åa]|krever|kr[æa]ver|trenger)${near}(?:verif|bekr[äaæe]f|godk[äae]nn|godkjenn|godkend|auktoris|autoris|autentis)\p{L}*`,
  String.raw`(?:[þ]arf|bi[ðd]ur|kr?ef?st|[þ]arfnast)\p{L}*${near}(?:sta[ðd]fest|sam[þ]ykk|au[ðd]kenn)\p{L}*`,
  // Finnish, Estonian, Latvian, Lithuanian, Hungarian, Basque
  String.raw`(?:vahvistetta|hyv[äa]ksytt[äa]v|todennetta|varmennetta)\p{L}+|(?:odottaa|odottava|vaatii|vaativa|tarvitsee)\p{L}*${near}(?:vahvist|hyv[äa]ks|todenn|varmenn|varmist|tunnist)\p{L}*|(?:vahvistusta|hyv[äa]ksynt[äa][äa]|hyv[äa]ksymist[äa]|todennusta)\s+(?:odottava|vaativa|odottaa|vaatii)\p{L}*`,
  String.raw`(?:kinnitamist|kinnitust|autoriseerimist|autentimist|heakskiitu)\s+(?:vaja|oota)\p{L}*|(?:ootab|vajab)${near}(?:kinnit|autoris|autent|heakski)\p{L}*`,
  String.raw`j[āa](?:apstiprina|autoriz[ēe]|autentific[ēe]|p[āa]rbauda)|(?:gaida|nepieciešam|nepieciesam|vajadz[īi]g)\p{L}*${near}(?:apstiprin|autoriz|autentifik|p[āa]rbaud)\p{L}*|(?:apstiprin[āa]jum|autoriz[āa]cij|autentifik[āa]cij)\p{L}*\s+(?:nepiecieš|gaida)\p{L}*`,
  String.raw`(?:reikia|b[ūu]tina|laukia|laukianti|reikalauja)${near}(?:patvirtin|autorizuo|autorizav|autentifik)\p{L}*|(?:patvirtinti|autorizuoti|patvirtinimo|patvirtinimas)\s+(?:reikia|b[ūu]tin|laukia|reikaling)\p{L}*`,
  String.raw`(?:j[óo]v[áa]hagy[áa]s|meger[őöo]s[íi]t[ée]s|hiteles[íi]t[ée]s|enged[ée]lyez[ée]s)\p{L}*\s+(?:v[áa]r|sz[üu]ks[ée]g|ig[ée]nyel)\p{L}*|(?:j[óo]v[áa]hagyand|meger[őöo]s[íi]tend|hiteles[íi]tend)\p{L}+|j[óo]v[áa]\s+kell\s+hagyni`,
  String.raw`(?:egiaztatu|baieztatu|berretsi|onartu)\s+behar\p{L}*|(?:baieztapen|egiaztapen|onarpen)\p{L}*\s+(?:zain|behar)\p{L}*`,
  // Polish, Czech, Slovak
  String.raw`do\s+(?:twoje\p{L}+\s+)?(?:zatwierdzenia|potwierdzenia|autoryzacji|weryfikacji|akceptacji|uwierzytelnienia)|(?:wymaga|oczekuj\p{L}+\s+na|czeka\p{L}*\s+na)${near}(?:zatwierdz|potwierdz|autoryz|weryfik|uwierzytelni|akceptacj)\p{L}*`,
  String.raw`(?:k|ke|na)\s+(?:va[šs]\p{L}*\s+)?(?:ov[ěe][řr]en[íi]|potvrzen[íi]|schv[áa]len[íi]|autorizaci|autentizaci|overenie|potvrdenie|schv[áa]lenie|autoriz[áa]ciu)|(?:vy[žz]aduje|[čc]ek(?:[áa]|aj[íi]c\p{L}*)\s+na|[čc]ak(?:[áa]|aj[úu]c\p{L}*)\s+na)${near}(?:ov[ěe][řr]en|overen|potvrzen|potvrden|schv[áa]len|autoriz|autentiz|autentif)\p{L}*`,
  // Croatian, Bosnian, Serbian, Montenegrin, Slovenian, Albanian, Maltese
  String.raw`za\s+(?:potvrdu|odobrenje|verifikacij[ue]|autentifikacij[ue]|autorizacij[ue]|potrditev|odobritev|preverjanje|avtorizacijo)|(?:[čc]eka|zahtijeva|zahteva|potrebuje|treba|potrebn\p{L}+)${near}(?:potvrd|odobr|verifik|autentif|autoriz|avtoriz|avtentik|potrdit|preverit)\p{L}*`,
  String.raw`(?:p[ëe]r\s+t['’]?\s?u|duhet\s+t[ëe]|k[ëe]rkon|pret|n[ëe]\s+pritje\s+t[ëe])${near}(?:verifik|konfirm|miratu|miratim|aprov|autoriz|autentif)\p{L}*`,
  String.raw`(?:te[ħh]tie[ġg]|je[ħh]tie[ġg]|jistenn\p{L}+|tistenn\p{L}+)${near}(?:verifik|konferm|approv|awtentik|awtorizz)\p{L}*`,
  // Turkish, Azerbaijani, Uzbek, Turkmen
  String.raw`(?:do[ğg]rula|onayla)\p{L}*\s+(?:gerek|bekle|laz[ıi]m)\p{L}*|onay(?:[ıi]n[ıi]z)?[ıi]?\s+(?:bekl|gerek|isten)\p{L}*`,
  String.raw`t[əe]sdiql[əe]nm[əe]li|(?:t[əe]sdiq|yoxlama)\p{L}*\s+(?:t[əe]l[əe]b|g[öo]zl[əe]|laz[ıi]m)\p{L}*`,
  String.raw`(?:tasdiqla|tasdiqi|tekshir|autentifikatsiya)\p{L}*\s+(?:kerak|zarur|lozim|talab|kut)\p{L}*|tassykla\p{L}*\s+(?:gerek|garaş)\p{L}*`,
  // Indonesian, Malay, Filipino, Vietnamese
  String.raw`(?:perlu|harus|mesti|menunggu|membutuhkan|memerlukan|butuh)${near}(?:di|peng|per)?(?:verifikasi|konfirmasi|setujui|setujuan|sahkan|esahan|autentikasi|otentikasi|otorisasi|lulus)\p{L}*|untuk\s+(?:di)?(?:verifikasi|konfirmasi|setujui|sahkan|autentikasi|otorisasi)`,
  String.raw`(?:kinakailangan|kailangan|naghihintay|hinihintay)\p{L}*${near}(?:i-?\s?)?(?:verif|kumpirma|confirm|aprub|approv|pag-?apruba|awtoris)\p{L}*`,
  String.raw`(?:c[ầa]n|ch[ờo]|ph[ảa]i|y[êe]u\s+c[ầa]u)\s+(?:đ[ượuo]+c\s+|b[ạa]n\s+)?(?:x[áa]c\s+(?:nh[ậa]n|th[ựu]c|minh)|ph[êe]\s+duy[ệe]t)`,
  // Swahili, Somali, Kinyarwanda, Malagasy, Haitian
  String.raw`(?:\p{L}*(?:hitaji|subiri))${near}(?:kuthibitish|uthibitish|idhini|kuidhinish|uhakiki|kuhakiki)\p{L}*`,
  String.raw`(?:u\s+baahan|sugay\p{L}*)${near}(?:xaqiijin|ansixin|oggolaansho)\p{L}*|(?:bikeneye|ikeneye|gikeneye|bitegereje|itegereje)${near}(?:kwemez|kugenzur|kwemer)\p{L}*`,
  String.raw`(?:mila|miandry)${near}(?:hamarin|fanamarin|fankato|ankato)\p{L}*|(?:bezwen|ap\s+tann)${near}(?:verif|konfim|konfime|apwouv|apwobasyon|otoriz)\p{L}*`,
];

const OTHER_SCRIPTS = [
  // Russian, Ukrainian, Belarusian, Bulgarian, Macedonian, Serbian
  String.raw`${start}(?:(?:требу|ожида|ждёт|ждет|ждут|необходим|нужн|нужда|потребу|очіку|чека|потрібн|необхідн|треба|патрабу|неабходн|трэба|изисква|очаква|бара|потребн|захтева)\p{L}*${near}(?:подтвер|одобр|авториз|аутентиф|проверк|верифи|підтвер|схвал|автентиф|перевір|пацвяр|пацвер|адабр|аўтарыз|потвърд|удостовер|потврд|аутентик)\p{L}*|(?:на|для)\s+(?:подтвержден|підтверджен|пацвярджэн)\p{L}*|за\s+(?:потвърждение|потвърждаване|одобрение|одобряване|верификация|удостоверяване|потврда|потврдување|одобрување|верификација|одобрење)|(?:подтвержден|авторизац|підтверджен|пацвярджэн)\p{L}*\s+(?:требу|необходим|потріб|необхідн|патраб)\p{L}*)`,
  // Kazakh, Kyrgyz, Tajik, Mongolian
  String.raw`${start}(?:(?:раста|мақұлда|тексер|тастыкта|ырасто|бекит|бекіт)\p{L}*\s+(?:қажет|керек|күт|талап|зарыл)\p{L}*|(?:тасдиқ|санҷиш)\p{L}*\s+(?:лозим|зарур|талаб|интизор)\p{L}*|(?:баталгаажуул|зөвшөөр)\p{L}*\s+(?:шаардлага|хэрэг|хүлээ|ёстой)\p{L}*)`,
  // Greek, Georgian, Armenian
  String.raw`${start}(?:προς|για|απαιτεί\p{L}*|αναμένει|περιμένει|χρειάζεται|εκκρεμεί)${near}(?:επιβεβαίωσ|έγκρισ|επαλήθευσ|ταυτοποίησ|εξουσιοδότησ|επικύρωσ|εγκριθ|επιβεβαιωθ)\p{L}*`,
  String.raw`დასადასტურებელ\p{L}*|(?:დადასტურება|ვერიფიკაცია|ავტორიზაცია|დამოწმება)\p{L}*\s+(?:საჭირო|ელოდება|აუცილებელ|სჭირდება)\p{L}*|(?:საჭიროებს|ელოდება|ითხოვს|მოითხოვს)${near}(?:დადასტურ|ვერიფიკაცი|ავტორიზაცი|დამოწმებ)\p{L}*`,
  String.raw`(?:հաստատման|նույնականացման|վավերացման)\s+(?:ենթակա|սպաս|կարիք)\p{L}*|(?:սպասում|պահանջում)\s+է${near}(?:հաստատ|վավերաց|նույնականաց)\p{L}*`,
  // Hebrew, Arabic, Persian, Urdu
  String.raw`(?:ממתי(?:ן|נה|נים|נות)|מחכה|דורש\p{L}*|נדרש\p{L}*|זקוק\p{L}*)${near}[להב]*(?:אימות|אישור|הזדהות)\p{L}*|${start}(?:לאימות|לאישור\p{L}{0,2})(?!\p{L})`,
  String.raw`(?:تحتاج|يحتاج|تتطلب|يتطلب|بانتظار|انتظار|تنتظر|ينتظر|مطلوب|يلزم|بحاجة)\p{L}*\s*(?:[\p{L}\p{M}]+\s+){0,3}?(?:إلى\s+|الى\s+)?[لبو]*(?:ال|ل)?(?:تحقق|مصادق|ت[أا]كيد|موافق|اعتماد|توثيق|تفويض)\p{L}*`,
  String.raw`(?:نیازمند|نیاز\s+به|در\s+انتظار|منتظر)\s+(?:[\p{L}\p{M}]+\s+){0,2}?(?:ت[أا]یید|احراز|تصدیق)\p{L}*|(?:تصدیق|منظوری)\s+(?:طلب|درکار|کی\s+(?:ضرورت|منتظر)|کے\s+(?:منتظر|لیے))`,
  // Hindi, Marathi, Nepali, Bengali, Punjabi, Gujarati
  String.raw`(?:सत्यापन|सत्यापित|पुष्टि|अनुमोदन|स्वीकृति|प्रमाणीकरण|मंज़ूरी|मंजूरी)\s*(?:के\s+लिए|की\s+(?:आवश्यकता|ज़रूरत|जरूरत|प्रतीक्षा)|का\s+इंतज़ार|करने\s+की|आवश्यक|ज़रूरी|जरूरी|लंबित|हेतु)`,
  String.raw`(?:प्रमाणित|पुष्टि|प्रमाणीकरण|स्वीकृत|स्वीकृति)\s*(?:गर्न|को\s+लागि|बाँकी)|(?:पडताळणी|पुष्टी|मंजुरी|प्रमाणीकरण)\p{M}*\s*(?:आवश्यक|प्रलंबित|करणे|साठी|बाकी)`,
  String.raw`(?:যাচাই|নিশ্চিত|অনুমোদন|প্রমাণীকরণ)\p{M}*\s*(?:করা\s+)?(?:প্রয়োজন|প্রয়োজন|দরকার|বাকি|অপেক্ষ|করতে\s+হবে|আবশ্যক)`,
  String.raw`(?:ਤਸਦੀਕ|ਪੁਸ਼ਟੀ|ਮਨਜ਼ੂਰੀ|ਮਨਜ਼ੂਰੀ)\s*(?:ਲਈ|ਦੀ\s+ਲੋੜ|ਬਾਕੀ|ਜ਼ਰੂਰੀ|ਜ਼ਰੂਰੀ)|(?:ચકાસણી|પુષ્ટિ|મંજૂરી|પ્રમાણીકરણ)\s*(?:માટે|જરૂરી|બાકી|ની\s+જરૂર)`,
  // Tamil, Telugu, Kannada, Malayalam, Sinhala
  String.raw`(?:சரிபார்க்க|உறுதிப்படுத்த|அங்கீகரிக்க|ஒப்புதல்)\s*(?:வேண்டிய|வேண்டும்|தேவை|நிலுவை)`,
  String.raw`(?:ధృవీకరించా|ధృవీకరించ|నిర్ధారించా|ఆమోదించా)ల్సిన|(?:ధృవీకరణ|నిర్ధారణ|ఆమోదం)\s*(?:అవసరం|కోసం|కావాలి)`,
  String.raw`(?:ಪರಿಶೀಲಿಸ|ದೃಢೀಕರಿಸ|ಅನುಮೋದಿಸ)ಬೇಕಾದ|(?:ದೃಢೀಕರಣ|ಅನುಮೋದನೆ|ಪರಿಶೀಲನೆ)\s*(?:ಅಗತ್ಯ|ಬಾಕಿ|ಬೇಕು)|(?:സ്ഥിരീകരി|പരിശോധി|അംഗീകരി)ക്കേണ്ട|(?:സ്ഥിരീകരണം|അംഗീകാരം)\s*(?:ആവശ്യ|കാത്ത)`,
  String.raw`(?:සත්\u200d?යාපනය|තහවුරු|අනුමත)\s*(?:කළ\s+යුතු|කිරීමට|අවශ්\u200d?ය)`,
  // Thai, Lao, Khmer, Burmese
  String.raw`(?:ต้อง|รอ|โปรด|กรุณา)(?:การ|ให้คุณ|ให้)?(?:ยืนยัน|อนุมัติ|พิสูจน์)|(?:ຕ້ອງ|ລໍຖ້າ|ກະລຸນາ)(?:ການ)?(?:ຢືນຢັນ|ອະນຸມັດ)`,
  String.raw`(?:ត្រូវ(?:ការ)?|រង់ចាំ|សូម)(?:ការ)?(?:ផ្ទៀងផ្ទាត់|បញ្ជាក់|អនុម័ត|អនុញ្ញាត)|(?:အတည်ပြု|စစ်ဆေး|ခွင့်ပြု)(?:ရန်|ဖို့|ချက်)\s*(?:လိုအပ်|စောင့်|ကျန်)`,
  // Chinese, Japanese, Korean. "ご確認ください" and "확인하세요" only point to the details of a payment that was made.
  String.raw`(?<![无無不勿免毋])(?:待|需|需要|须|須|等待)(?:您|你)?的?(?:进行|進行|完成)?(?:验证|驗證|认证|認證|确认|確認|授权|授權|核实|核實|批准|核准|审批|審批)`,
  String.raw`(?:認証|承認|本人確認|本人認証|確認)(?:が|を)?(?:必要|待ち|要求|リクエスト)|(?:認証|承認)(?:を)?(?:お願い|してください)|(?:인증|승인|본인확인|본인인증|확인)(?:이|을|를)?\s?(?:필요|요청|대기)|(?:인증|승인)(?:을|를)?\s?(?:해\s?주세요|하세요|기다리)`,
  // Amharic
  String.raw`(?:ማረጋገጥ|ማጽደቅ|ማጽደቂያ|ማረጋገጫ)\s+(?:ያለብዎ|ያስፈልጋ|የሚያስፈልገ|የሚጠብቅ|በመጠባበቅ)\p{L}*`,
];

const WAITS = new RegExp(`${start}(?:${LATIN.join('|')})(?![\\p{L}\\p{M}])`, 'iu');
const WAITS_ELSEWHERE = new RegExp(OTHER_SCRIPTS.join('|'), 'iu');
/** "This is to confirm …", "Zur Bestätigung: …", "Thanks for the confirmation": told of a payment that was made. */
const CONFIRMS = /(?<!\p{L})(?:this\s+(?:is|message\s+is|sms\s+is|serves)|we\s+(?:write|are\s+writing)|writing)\s+to\s+confirm(?!\p{L})|(?<!\p{L})(?:thanks?|thank\s+you|gracias|obrigad[oa]|merci|grazie|danke|dank|tack|takk|tak|kiitos|dziękujemy|děkujeme|ďakujeme|hvala|mulțumim|спасибо|благодарим|дякуємо)\s[^.!?\n]{0,24}?(?:confirm|approv|bevestig|best[äa]tig|potw|potvr|подтвер|потвър|підтвер)\p{L}*/iu;

/** The words before the amount say that the payment is not made until the reader says so. */
export const waitsForReader = (lead: string): boolean => (WAITS.test(lead) || WAITS_ELSEWHERE.test(lead)) && !CONFIRMS.test(lead);
