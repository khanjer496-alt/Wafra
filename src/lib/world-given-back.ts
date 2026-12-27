/**
 * Money the reader gives back: "You refunded £12.40 to Ana Reed", "Je hebt Ana € 12,40 terugbetaald", "Você devolveu R$ 12,40 a Ana Reed".
 * The word is the one for a refund, and what tells the two apart is who did it. `WorldReader` (world-alert-reader.ts) knows no persons
 * of a verb, so they are written out here: only "you" and the forms that mean nobody else.
 */

const word = (parts: string): string => String.raw`(?<!\p{L})(?:${parts})(?!\p{L})`;
/** Within one sentence; a full stop inside a sum or an initial ends none. */
const WITHIN = String.raw`(?:(?!\.\s)[^!?\n¡¿؟。！？।]){0,80}?`;

/** The verb stands behind "you", or ends in it. */
const YOU_GAVE = new RegExp([
  word(String.raw`you(?:['’]ve|\s+have)?\s+(?:(?:just|successfully|already|now|fully|partially)\s+){0,2}(?:refunded|reimbursed|repaid|returned|paid\s+back|sent\s+back|gave\s+back|(?:issued|sent|gave|made|processed|initiated)\s+(?:an?\s+|the\s+)?(?:\p{L}+\s+)?refunds?|(?:gave|sent|issued)\s+(?:\p{L}[\p{L}.'’-]*\s+){1,4}?an?\s+(?:\p{L}+\s+)?refund|(?:sent|paid|gave|transferred)\s+(?:\p{L}[\p{L}.'’-]*\s+){0,3}¤\s+back(?!\s+(?:to|into|on|onto)\s+(?:your|the\s+card)))`),
  word(String.raw`(?:du\s+hast|sie\s+haben|hast\s+du)(?!\p{L})${WITHIN}(?<!\p{L})(?:zur(?:ü|ue|u)ck(?:gezahlt|bezahlt|erstattet|gegeben|(?:ü|ue|u)berwiesen|gesendet|geschickt)|r(?:ü|ue|u)ckerstattet|erstattet)(?!\s+(?:bekommen|erhalten|gekriegt))`),
  word(String.raw`(?:je|jij|u)\s+(?:hebt|heeft)(?!\p{L})${WITHIN}(?<!\p{L})(?:terug(?:betaald|gestort|bezahlt|gestuurd|gegeven|overgemaakt)|vergoed)(?!\s+gekregen)|jy\s+het(?!\p{L})${WITHIN}(?<!\p{L})terug(?:betaal|gestuur|gegee)`),
  word(String.raw`(?:vous\s+avez|tu\s+as)\s+(?:(?:bien|d[ée]j[àa]|correctement|int[ée]gralement)\s+){0,2}(?:rembours[ée]|rendu|restitu[ée]|retourn[ée]|renvoy[ée]|revers[ée]|(?:effectu[ée]|fait|[ée]mis|envoy[ée])\s+(?:un|le)\s+remboursement)`),
  word(String.raw`(?:has|usted\s+ha|ud\.?\s+ha)\s+(?:devuelto|reembolsado|reintegrado|(?:hecho|realizado|enviado|emitido)\s+(?:una?|la|el)\s+(?:devoluci[óo]n|reembolso))|devolviste|reembolsaste|reintegraste|(?:hiciste|realizaste|enviaste|emitiste)\s+(?:una?|la|el)\s+(?:devoluci[óo]n|reembolso)`),
  // "Devolveu ¤ a Rita Alves": in Portugal the app speaks to its user this way; with a name in front of it, it is about somebody else.
  String.raw`^\P{L}*(?:devolveu|reembolsou)\s+¤\s+(?:a|ao|à|para)\s+(?!voc[êe]|si(?!\p{L})|(?:a\s+)?(?:sua|tua|seu|teu))`,
  word(String.raw`voc[êe]\s+(?:j[áa]\s+|acabou\s+de\s+)?(?:devolve[ur]|reembols(?:ou|ar)|estorn(?:ou|ar)|restitui[ur]|(?:fez|realizou|enviou|efetuou)\s+(?:uma?|o|a)\s+(?:devolu[çc][ãa]o|reembolso|estorno))|devolveste|reembolsaste|estornaste|restitu[íi]ste`),
  word(String.raw`(?:hai|lei\s+ha)\s+(?:(?:appena|gi[àa]|correttamente)\s+)?(?:rimborsato|restituito|reso|(?:effettuato|fatto|inviato|emesso)\s+(?:un|il)\s+rimborso)|(?:has|heu)\s+retornat|vas\s+retornar`),
  word(String.raw`(?:(?:i|le|l|o)-)?(?:ai|a[țt]i)\s+(?:returnat|rambursat|restituit|[îi]napoiat)|(?:zwr[óo]ci|odda)[łl](?:e[śs]|a[śs])|(?:zwr[óo]cili|oddali)[śs]cie`),
  word(String.raw`du\s+har\s+(?:(?:lige|just|nettopp|precis)\s+)?(?:[åa]terbetalat|[åa]terbetalt|returnerat|(?:betalat|skickat)\s+tillbaka|refunderet|tilbagebetalt|returneret|refundert|tilbakebetalt|returnert|(?:betalt|sendt)\s+(?:tilbake|tilbage))|du\s+(?:[åa]terbetalade|(?:betalade|skickade)\s+tillbaka|refunderede|refunderte|tilbakebetalte|tilbagebetalte|(?:betalte|sendte)\s+(?:tilbake|tilbage))`),
  word(String.raw`palautit|hyvitit|maksoit\s+takaisin|olet\s+(?:palauttanut|hyvitt[äa]nyt|maksanut\s+takaisin)|[þth]+[úu]\s+(?:endurgreiddir|hefur\s+endurgreitt)|tagastasi(?:d|te)|maksi(?:d|te)\s+tagasi|ole(?:d|te)\s+tagastanud|j[ūu]s\s+atmaks[āa]j[āa]t|gr[ąa][žz]in(?:ote|ai)`),
  word(String.raw`(?:vr[áa]til[aiy]?|refundoval[aiy]?)\s+(?:j?ste|jsi|si)|(?:j?ste|jsi)\s+(?:vr[áa]til[aiy]?|refundoval[aiy]?)|(?:vratili|refundirali|vrnili)\s+ste|ste\s+(?:vratili|refundirali|vrnili)|(?:вратили|рефундирали)\s+сте|сте\s+(?:вратили|рефундирали)|вративте`),
  word(String.raw`visszafizett[ée]l|visszautalt[áa]l|visszak[üu]ldt[ée]l|visszat[ée]r[íi]tett[ée]l|[öo]n\s+${WITHIN}(?<!\p{L})vissza(?:fizetett|utalt|k[üu]ld[öo]tt|t[ée]r[íi]tett)`),
  word(String.raw`вы\s+(?:успешно\s+)?(?:вернули|возвратили|возместили|(?:сделали|оформили|отправили)\s+возврат)|ты\s+верну(?:л|ла)|ви\s+(?:успішно\s+)?(?:повернули|відшкодували)|ти\s+поверну(?:в|ла)|вы\s+вярнулі|(?:вие\s+)?(?:върнахте|възстановихте)|ти\s+върна`),
  word(String.raw`сіз${WITHIN}(?<!\p{L})қайтар(?:дыңыз|ып\s+жібердіңіз)|siz${WITHIN}(?<!\p{L})qaytardingiz|iade\s+ett(?:in|iniz)|geri\s+(?:g[öo]nderd|[öo]ded|verd)in(?:iz)?|(?:geri\s+)?qaytard[ıi]n(?:[ıi]z)?|geri\s+[öo]d[əe]din(?:iz)?`),
  word(String.raw`επιστρ[έε]ψατε|επ[έε]στρεψες|αποζημι[ώω]σατε|(?:ju\s+)?(?:rimbursuat|keni\s+(?:kthyer|rimbursuar))|դուք\s+(?:${WITHIN}\s)?վերադարձրել\s+եք|վերադարձրեցիք|თქვენ\s+(?:${WITHIN}\s)?დააბრუნეთ`),
  String.raw`(?<!\p{L})(?:قمت|قمتم)\s+(?:ب(?:إعادة|اعادة|إرجاع|ارجاع|رد|استرداد)|بـ\s?(?:إعادة|رد|إرجاع))(?!\p{L})|(?<!\p{L})(?:[أا]عدت|[أا]رجعت|رددت)(?=\s+(?:مبلغ|¤|إلى|الى|ل))|شما\s${WITHIN}(?:برگرداندید|بازگرداندید|مسترد\s+کردید|عودت\s+دادید)|آپ\s+نے\s${WITHIN}(?:واپس\s+(?:کی|کر|بھیج)|ریفنڈ\s+ک)`,
  String.raw`(?<!\p{L})(?:החזרת|החזרתם|זיכית|זיכיתם)\s+(?:¤|ל\p{L}+\s+(?:\p{L}+\s+)?¤|תשלום|כסף)`,
  String.raw`(?:आपने|तुम्ही|तपाईंले)\s${WITHIN}(?:वापस\s+(?:कि|कर|भेज|लौटा)|लौटा|परत\s+(?:के|दि|पाठव)|फिर्ता\s+(?:गर्नु|पठाउनु|दिनु)|रि(?:फं|फ़ं|फ्यू?ं)ड\s+(?:कि|के|गर्नु))|আপনি\s${WITHIN}(?:ফেরত\s+(?:দিয়েছেন|পাঠিয়েছেন|দিলেন)|রিফান্ড\s+করেছেন)|நீங்கள்\s${WITHIN}திருப்பி\s?(?:அனுப்பி|செலுத்தி|கொடுத்|அளித்)|మీరు\s${WITHIN}తిరిగి\s+(?:పంపారు|చెల్లించారు|ఇచ్చారు)`,
  word(String.raw`(?:anda|kamu)\s+(?:telah\s+|sudah\s+|berhasil\s+)?(?:mengembalikan|memulangkan|me-?refund|membayar\s+(?:balik|kembali)|mengirim\s+refund)|(?:b[ạa]n|qu[ýy]\s+kh[áa]ch)\s+(?:(?:đ[ãa]|v[ừu]a|da|vua)\s+)?(?:ho[àa]n(?:\s+(?:l[ạa]i|tr[ảa]|ti[ềe]n))?|tr[ảa]\s+l[ạa]i)`),
  word(String.raw`nag-?refund\s+(?:ka|kayo)|ibinalik\s+(?:mo|ninyo)|(?:umem|umewa|mmem|ume)rejesha|umerejeshea`),
  String.raw`คุณ(?:ได้)?(?:ทำการ)?(?:คืนเงิน|โอนคืน|ส่งคืน)|(?:คืนเงิน|โอนคืน)[^\n]{0,24}?¤[^\n]{0,12}?ให้\s?(?!คุณ|ท่าน|ลูกค้า|บัญชี|บัตร|แก่คุณ|กับคุณ)[ก-ฮเ-ไ]|(?<!お客)さん(?:へ|に)[^。\n]{0,40}(?:返金|返送|返還)しました|(?<!고객|회원)님에게\s?[^\n]{0,30}?(?:환불|반환|돌려|되돌려)\s?(?:했|하였|보냈|주었|줬)|(?<!고객|회원)님께\s?[^\n]{0,30}?되?돌려\s?(?:보냈|주었|줬)`,
  String.raw`(?<![向给給为為])[您你](?:已(?:经|經)?)?(?:成功)?(?:(?:向|给|給)[^，,。\n]{1,40}?)?(?:退款|退還|退还|返还|返還|退回)(?:了)?\s?(?:¤|给|給|至|到|$)`,
].join('|'), 'iu');
/** The reader sent a thing back, or a direct debit they did not agree to: that brings money in. */
const NOT_MONEY = new RegExp(word(String.raw`(?:an?|the|your|this|some|\d+)\s+(?:items?|orders?|purchases?|products?|goods|parcels?|packages?)|items?|goods|direct\s+debits?|lastschrift\p{L}*|einzug|artikel|bestellung|paket|ware|incasso\p{L}*|bestelling|pakket|pr[ée]l[èe]vements?|articles?|commandes?|colis|produits?|` +
  String.raw`recibos?|adeudos?|domiciliaci\p{L}+|art[íi]culos?|pedidos?|productos?|produtos?|itens|item|d[ée]bitos?\s+dire(?:c)?tos?|addebit[oi]|articol[oi]|ordin[ei]|prodott[oi]|produs\p{L}*|comand\p{L}+|towar\p{L}*|produkt\p{L}*|zam[óo]wieni\p{L}*|varan?|vare(?:n|r)?|ordern?|tuotte\p{L}*|tilaukse\p{L}*|товар\p{L}*|заказ\p{L}*|замовлен\p{L}*|пръчк\p{L}*|[üu]r[üu]n\p{L}*|sipari[şs]\p{L}*|منتج\p{L}*|طلب\p{L}*|سلع\p{L}*|מוצר|הזמנה|barang|s[ảa]n\s+ph[ẩa]m`), 'iu');

/** A capital inside the sentence, or a script that has none: somebody or something is named beside the verb. */
export const namesSomebody = (told: string): boolean => /[^\s.!?:]\s+\p{Lu}[\p{L}\p{M}]|\p{Lo}/u.test(told.trim());

/** Whether a sentence, its sum written as ¤, says that the reader is who gave the money back. */
export const youGaveBack = (told: string): boolean => YOU_GAVE.test(told) && !NOT_MONEY.test(told);

/** "Refund sent", "Rimborso inviato": a shop sends one to the reader, and the reader one to a friend. */
const REFUND_SENT = new RegExp([
  word(String.raw`refund\s+(?:has\s+been\s+|was\s+)?(?:given|sent|made)|(?:erstattung|r[üu]ckzahlung)\s+(?:gesendet|verschickt|geleistet)|remboursement\s+(?:envoy[ée]|[ée]mis|effectu[ée])|(?:reembolso|devoluci[óo]n|devolu[çc][ãa]o|estorno)\s+(?:enviad|emitid|realizad|efetuad|feit)[oa]|rimborso\s+(?:inviato|emesso|effettuato)`),
  word(String.raw`terugbetaling\s+(?:verstuurd|verzonden|gedaan)|zwrot\s+(?:wys[łl]any|zrealizowany)|(?:[åa]terbetalning|refusjon|refusion|tilbagebetaling|tilbakebetaling)\s+(?:skickad|sendt|gjord)|hyvitys\s+l[äa]hetetty|(?:refundace|vr[áa]cen[íi]|vr[áa]tenie)\s+(?:odesl[áa]n[oa]|odoslan[ée])|возврат\s+(?:отправлен|сделан)|повернення\s+(?:надіслано|відправлено)|iade\s+g[öo]nderildi|(?:pengembalian|refund)\s+(?:dana\s+)?(?:dikirim|dihantar)`),
].join('|'), 'iu');
/**
 * "Credit reversed", "Interest reversed", "Gutschrift ¤ zurückgebucht": what had come in was taken back. "Purchase reversed" and "refund" say the opposite,
 * and so does everything that names the reader's account as the place it went to.
 */
const CAME_IN = String.raw`(?:cash|cheque|check|account|loan|interest|salary|payroll|bank|direct)?\s?(?:credits?|deposits?|interest|cashback|bonus|salary|wages|incoming\s+(?:payment|transfer)|money\s+in)`;
const TAKES_BACK = new RegExp([
  word(String.raw`${CAME_IN}(?:\s+(?:of|for))?(?:\s+¤)?\s+(?:(?:has\s+been|was|is|got)\s+)?(?:reversed|revoked|recalled|clawed\s+back|taken\s+back)`),
  word(String.raw`(?:gutschrift|zinsen|geldeingang|eingang|bonus|einzahlung)(?:\s+(?:von|[üu]ber))?(?:\s+¤)?\s+(?:(?:wurde|ist)\s+)?(?:zur(?:ü|ue)ck(?:gebucht|genommen|gefordert)|storniert)`),
  word(String.raw`(?:cr[ée]dit|int[ée]r[êe]ts|versement|virement\s+re[çc]u|d[ée]p[ôo]t)(?:\s+de)?(?:\s+¤)?\s+(?:a\s+[ée]t[ée]\s+)?(?:annul[ée]s?|repris|contre-?pass[ée]s?)|(?:abono|ingreso|intereses|dep[óo]sito)(?:\s+de)?(?:\s+¤)?\s+(?:ha\s+sido\s+)?(?:anulad|revertid|retrocedid|reversad)[oa]s?`),
  word(String.raw`(?:accredito|interessi|versamento|bonifico\s+ricevuto)(?:\s+di)?(?:\s+¤)?\s+(?:[èe]\s+stat[oi]\s+)?(?:stornat|annullat|revocat)[oi]|(?:cr[ée]dito|dep[óo]sito|rendimento|pix\s+recebido)(?:\s+de)?(?:\s+¤)?\s+(?:foi\s+)?(?:estornad|revertid|cancelad|anulad)[oa]`),
  word(String.raw`(?:bijschrijving|storting|rente)(?:\s+van)?(?:\s+¤)?\s+(?:is\s+)?(?:teruggeboekt|teruggedraaid|gestorneerd)|(?:uznanie|wp[łl]ata|odsetki)(?:\s+¤)?\s+(?:zosta[łl][ao]?\s+)?(?:cofni[ęe]t|anulowan|wycofan)\p{L}*|(?:ins[äa]ttning|r[äa]nta|innskudd|indbetaling|innbetaling|rente)(?:\s+(?:p[åa]|av|af))?(?:\s+¤)?\s+(?:har\s+)?(?:[åa]terf[öo]rd|reversert|tilbagef[øo]rt|tilbakef[øo]rt)`),
  String.raw`(?<!\p{L})(?:عكس|إلغاء|الغاء)\s+(?:عملية\s+)?(?:إيداع|ايداع|راتب)|(?<!\p{L})ביטול\s+(?:זיכוי|הפקדה)|(?:入金|利息)(?:の)?(?:取消|取り消し)|(?:입금|이자)\s?(?:취소|환수)|(?:入[账帳賬]|存款|利息)(?:已)?(?:冲正|沖正|撤[销銷])`,
].join('|'), 'iu');
export const takesBack = (told: string): boolean => TAKES_BACK.test(told);

/** "The transfer was cancelled.", "تم إلغاء العملية": a sentence of its own behind the money that came in. */
const CALLED_OFF = new RegExp([
  String.raw`(?:^|[.!\n])\s*(?:(?:the|this|your)\s+)?(?:transaction|credit|deposit|transfer|payment|entry)\s+(?:has\s+(?:now\s+|since\s+)?been|was|is|got)\s+(?:now\s+|since\s+)?(?:cancell?ed|reversed|recalled|revoked|voided|rejected|declined)\s*(?:[.!\n]|$)`,
  String.raw`(?:^|[.!؟\n])\s*(?:(?:و\s?)?(?:لقد\s+)?تم(?:ت)?\s+)?(?:إلغاء|الغاء|عكس|رفض)\s+(?:هذه\s+|هذا\s+)?(?:ال)?(?:عملية|معاملة|حوالة|إيداع|ايداع|تحويل|دفعة)(?:\s+(?:المذكورة|أعلاه|اعلاه|السابقة|بنجاح)){0,2}\s*(?:[.!،\n]|$)`,
].join('|'), 'iu');
export const wasCalledOff = (behind: string): boolean => CALLED_OFF.test(behind);
/** "… has been credited with ¤. This credit was since reversed.": it names what came in. "The transaction was reversed" behind a credit may be why it came. */
export const creditCalledOff = (behind: string): boolean => /(?:^|[.!\n])\s*(?:the|this|your)\s+(?:(?:cash|cheque|check|salary|direct)\s+)?(?:credit|deposit|salary|wages|top-?up)\s+(?:has\s+(?:now\s+|since\s+)?been|was|is)\s+(?:now\s+|since\s+)?(?:cancell?ed|reversed|recalled|revoked|voided|rejected|declined)\s*(?:[.!\n]|$)/iu.test(behind);

export const gaveSomebody = (told: string): boolean => REFUND_SENT.test(told) && !/(?<!\p{L})(?:to\s+(?:your|you)|from|auf\s+(?:ihr|dein)|von|vers\s+votre|sur\s+votre|de\s+la\s+part|a\s+(?:tu|su)|en\s+(?:tu|su)|[àa]\s+votre|para\s+(?:sua|seu)|n[oa]\s+(?:sua|seu)|sul(?:la)?\s+tu[ao]|op\s+(?:je|uw)|naar\s+(?:je|uw)|na\s+tw|(?:till|til)\s+(?:ditt|dit))/iu.test(told);
