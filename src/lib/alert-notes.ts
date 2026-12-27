/**
 * The small print a bank puts beneath any alert, whoever paid whom: "The payment will appear on your next statement.",
 * "We never ask for your PIN.", "Messaggio automatico, non rispondere.", "Transfers made after 5 pm are processed on the
 * next working day." Not one of them says anything about the payment above it, yet they are full of the words that hold a
 * payment back: will, may, not, code, loan. Each kind below names its topic AND what is said of it, and a sentence that
 * tells what became of this payment, or asks for something before it goes through, belongs to none of them.
 */

const w = (list: string): string => String.raw`(?<!\p{L})(?:${list})(?!\p{L})`;
const anyOf = (...lists: string[]): RegExp => new RegExp(lists.join('|'), 'iu');

/** A figure of the message's own: money, a code, a card. The hour of a cut-off and the day of a statement are none. */
const HOURS = /(?<![\p{Nd}.,])\p{Nd}{1,2}(?:[:.h٫]\p{Nd}{2})(?:\s?(?:uhr|uur|h|hrs|am|pm))?(?![\p{Nd}.,]\p{Nd})/giu;
const OWN_FIGURE = /\p{Nd}{3}|\p{Nd}[.,٫]\p{Nd}|\p{Sc}/u;
const A_LINK = /https?:\/\/|(?<!\p{L})www\.|(?<![\p{L}\p{Nd}@.])(?:[\p{L}\p{Nd}-]+\.)+[a-z]{2,10}\/\S/iu;
/** "If this was not you, do not reply, but call us": a sentence that begins with a condition is about this payment. */
const IF_FIRST = /^[\s"'“(*-]*(?:(?:if|unless|wenn|falls|sollte[nst]*|si|se(?=\s+(?:n[ãa]o|non|voc[êe]|hai|sei|foi|for|tiver|quiser|desejar|precisar|desconhec\p{L}+|reconhec\p{L}+|riconosc\p{L}+|l['’]|la|il|tu|quest[oa])(?!\p{L}))|als|je[śs]li|je[żz]eli|если|якщо|ако|ako|jika|kalau|apabila|n[ếe]u|om|hvis|dersom|jos|pokud|jestli|ak|ha|dac[ăa]|αν|εάν|εαν|kama|kung|agar|əgər|егер|եթե|თუ)(?!\p{L})|[اأإ]ذا|لو\s|اگر|אם\s|यदि|अगर|যদি|หาก|ถ้า|如|若|もし|만약)/iu;

/** What became of this payment, or what is still asked for it. */
const NO_NOTE = anyOf(
  w(String.raw`declin\p{L}*|fail\p{L}*|reject\p{L}*|refus\p{L}*|unsuccess\p{L}*|insufficient|revers\p{L}*|cancel\p{L}*|void\p{L}*|on\s+hold|suspend\p{L}*|frozen|fraud\p{L}*|suspicious|approve|confirm|verif(?:y|ied)|validate|authori[sz]e|accept|claim|release|unlock|activate|abgelehnt|fehlgeschlagen|storniert|gesperrt|best[äa]tig\p{L}*|freigeb\p{L}*|freigabe`),
  w(String.raw`rejet[ée]\p{L}*|[ée]chou[ée]\p{L}*|annul[ée]\p{L}*|bloqu[ée]\p{L}*|confirmez|confirmer|valide[rz]|rechaz\p{L}*|fall(?:[óo]|id[oa])|deneg\p{L}*|anul\p{L}*|bloque\p{L}*|confirm[ea]\p{L}{0,2}|autoric[ea]\p{L}*|recusad\p{L}*|negad[oa]|falh\p{L}*|estornad\p{L}*|bloquead\p{L}*|rifiutat\p{L}*|fallit\p{L}*|bloccat\p{L}*|conferma\p{L}*`),
  w(String.raw`geweigerd|mislukt|geannuleerd|afgewezen|geblokkeerd|bevestig\p{L}*|odrzuc\p{L}*|nieudan\p{L}*|zablokowan\p{L}*|potwierd[źz]\p{L}*|reddedil\p{L}*|ba[şs]ar[ıi]s[ıi]z\p{L}*|iptal\p{L}*|onayla\p{L}*|отклон[её]н\p{L}*|отказан\p{L}*|неуспеш\p{L}*|отмен[её]н\p{L}*|подтверди\p{L}*|заблокирован\p{L}*|відхилен\p{L}*|відмовлен\p{L}*|скасован\p{L}*|підтверд\p{L}*`),
  w(String.raw`avvisad\p{L}*|nekad\p{L}*|bekr[äa]fta\p{L}*|afvist|bekr[æa]ft\p{L}*|avvist|bekreft\p{L}*|hyl[äa]t\p{L}*|vahvista\p{L}*|zam[íi]tnut\p{L}*|potvr[ďd]\p{L}*|elutas[íi]t\p{L}*|er[őo]s[íi]tse\p{L}*|respins\p{L}*|confirma[țt]i|απορρ[ίι]φθ\p{L}*|επιβεβαι[ώω]\p{L}*|отхвърлен\p{L}*|потвърд\p{L}*|odbijen\p{L}*|potvrdite|одбијен\p{L}*|потврди\p{L}*`),
  w(String.raw`ditolak|gagal|dibatalkan|konfirmasi\p{L}*|setujui|sahkan|t[ừu]\s+ch[ốo]i|th[ấa]t\s+b[ạa]i|kh[ôo]ng\s+th[àa]nh\s+c[ôo]ng|x[áa]c\s+nh[ậa]n|imeshindikana|imekataliwa|thibitisha|kumpirmahin|tinanggihan`),
  String.raw`مرفوض|رفض|فشل|ملغ|[اإ]لغا|ت[اأ]كيد|(?<![\u0620-\u064a])[اأ]ك[ّ]?د|وافق|نا\s?موفق|ناکام|تصدیق|נדח|נכשל|בוטל|לאשר|אשר(?!ת)|अस्वीकृत|विफल|असफल|रद्द|पुष्टि|ব্যর্থ|বাতিল|নিশ্চিত\s+কর|ปฏิเสธ|ล้มเหลว|ไม่สำเร็จ|ยกเลิก|ยืนยัน|失败|失敗|拒绝|拒絕|撤销|撤銷|是否|确认|確認し|承認|できませんでした|실패|거절|취소|승인해|უარყოფილ|დაადასტურ|մերժվ|հաստատ`,
);

/** What a payment is listed on, later. Never the account or the balance: there it says that the money has yet to arrive. */
const PAPER = anyOf(
  w(String.raw`(?:e-?)?statements?|(?:next|monthly|upcoming|following)\s+(?:\p{L}+\s+)?(?:bill|invoice)|\p{L}*(?:ausz[üu]g(?:e|en|s)?|abrechnung(?:en)?)|relev[ée]s?|prochaine\s+facture|extractos?|estados?\s+de\s+cuenta|res[úu]men(?:es)?|(?:pr[óo]xim[oa]|siguiente)\s+factura|extratos?|(?:na|da|em|sua|tua|pr[óo]xima|seguinte)\s+(?:sua\s+|tua\s+|pr[óo]xima\s+)?faturas?|estratt[oi]\s+conto|rendiconto`),
  w(String.raw`\p{L}*afschrift(?:en)?|(?:maand|rekening)overzicht|wyci[ąa]g\p{L}*|(?:hesap\s+)?(?:ekstre|[öo]zet)\p{L}*|выписк\p{L}+|випис[кц]\p{L}+|извлечени\p{L}+|извод\p{L}*|izvod\p{L}*|izvat\p{L}+|izvad\p{L}+|izpisk\p{L}+|kontoutdrag\p{L}*|kontoudtog\p{L}*|kontoutskrift\p{L}*|opg[øo]relse\p{L}*|faktura\p{L}*`),
  w(String.raw`tiliot\p{L}+|laskul\p{L}+|v[ýy]pis\p{L}*|\p{L}*kivonat\p{L}*|extras(?:ul|ului)(?:\s+de\s+cont)?|extras\s+de\s+cont|αντ[ίι]γραφ\p{L}+|εκκαθαριστικ\p{L}+|(?:rekening|tagihan|lembar\s+tagihan)\s+(?:koran|berikut\p{L}*|bulan)|penyata|sao\s+k[êe]|taarifa\s+(?:ya|yako)|i[šs]ra[šs]\p{L}+|izrakst\p{L}*|v[äa]ljav[õo]t\p{L}*|[çc][ıi]xar[ıi][şs]\p{L}*|ko['’ʻ]chirma\p{L}*|үзінді\p{L}*`),
  String.raw`كشف|صورت\s?حساب|اسٹیٹمنٹ|(?:דף|דפי)\s+ה?(?:פירוט|חשבון)|स्टेटमेंट|স্টেটমেন্ট|ใบแจ้งยอด|สเตทเม|账单|帳單|賬單|結單|结单|明細|명세서|청구서|ამონაწერ|քաղվածք`,
);
const IS_LISTED = anyOf(
  w(String.raw`appears?|show(?:s|n)?(?:\s+up)?|reflect(?:s|ed)?|listed|included|itemi[sz]ed|(?:be|is)\s+(?:ready|available|generated|issued|sent|on)|erschein(?:t|en)|sehen|finden|steh(?:t|en)|(?:ist|sind|wird|werden)\s+(?:\p{L}+\s+)*(?:sichtbar|aufgef[üu]hrt|ausgewiesen|verf[üu]gbar|erstellt)|appara[îi]tra|appara[îi]t|figurera|visible|disponible|retrouve[rz]\p{L}*`),
  w(String.raw`aparecer[áa]n?|aparece|(?:se\s+)?(?:reflejar[áa]n?|refleja|ver[áa]|mostrar[áa]|incluir[áa]|cargar[áa])|ver[áa]s|figurar[áa]|entrar[áa]|constar[áa]|(?:estar[áa]|ser[áa]|fica(?:r[áa])?)\s+(?:\p{L}+\s+)?(?:refletid[oa]|lan[çc]ad[oa]|vis[íi]vel|inclu[íi]d[oa]|dispon[íi]vel|list[oa]|disponible)`),
  w(String.raw`comparir[àa]|apparir[àa]|sar[àa]\s+(?:visibile|disponibile|riportat[oa]|presente)|trover(?:ai|à)|vedrai|zie(?:t|n)|verschijnt|staat|komt|pojawi|zobaczysz|znajdziesz|b[ęe]dzie\s+(?:widoczn|dost[ęe]pn|uwzgl[ęe]dnion)\p{L}*|yans[ıi]\p{L}*|g[öo]r[üu]n\p{L}*|yer\s+al\p{L}*`),
  w(String.raw`появ\p{L}+|отраз\p{L}+|отображ\p{L}+|будет\s+(?:отражен|доступн|включен|готов)\p{L}*|з['’ʼ]?явит\p{L}+|відобраз\p{L}+|буде\s+(?:відображен|доступн|готов)\p{L}*|(?:ще\s+)?(?:се\s+)?(?:появи|покаже|отрази)|(?:ще\s+)?бъде\s+(?:отразен|вид|готов)\p{L}*|pojavi\p{L}*|prikaza\p{L}*|vidljiv\p{L}*|syns|visas|kommer|fremg[åa]r|vises|n[äa]kyy`),
  w(String.raw`objev[íi]|objav[íi]|uvid[íi]te|najdete|n[áa]jdete|megjelen\p{L}*|l[áa]that\p{L}*|szerepel\p{L}*|(?:va|vor)\s+(?:ap[ăa]rea|fi\s+(?:vizibil|disponibil|inclus)\p{L}*|figura)|se\s+va\s+reg[ăa]si|εμφαν\p{L}+|φανε[ίι]|(?:akan\s+)?(?:muncul|tampil|tercantum|ditampilkan|dipaparkan|tertera)|hi[ểe]n\s+th[ịi]|xu[ấa]t\s+hi[ệe]n|th[ểe]\s+hi[ệe]n`),
  w(String.raw`itaonekana|(?:bus|b[ūu]s)\s+(?:rodom|matom|atspind)\p{L}*|par[āa]d[īi]s\p{L}*|kuvatakse|n[äa]htav|[əe]ks\s+olun\p{L}*|g[öo]r[üu]n[əe]c[əe]k|ko['’ʻ]rin\p{L}*|көрсетіл\p{L}*`),
  String.raw`(?:س|سوف\s+)?(?:ت|ي)(?:ظهر|نعكس|درج|توفر|كون\s+(?:متاح|جاهز))|(?:י|ת)ופיע|יהיה\s+זמין|نمایش|ظاہر|دکھائ|दिखेग|दिखाई|দেখা\s+যাবে|แสดง|ปรากฏ|显示|顯示|出现|出現|列入|列示|计入|計入|反映|記載|表示|표시|반영|기재|포함|გამოჩნდ|აისახ|կհայտնվ|կարտացոլ`,
);
/** "Tu fecha de corte es el 20 de octubre", "Hesap kesim tarihiniz 20 Ekim". */
const CLOSING_DAY = anyOf(
  w(String.raw`(?:statement|billing|closing)\s+(?:date|cycle|closes)|fecha\s+de\s+(?:corte|cierre)|(?:data\s+de\s+)?fechamento\s+da\s+fatura|date\s+d['’]arr[êe]t[ée]|(?:hesap\s+)?kesim\s+tarih\p{L}*|abrechnungs(?:datum|tag|stichtag)|дата\s+(?:формирования\s+)?выписки|tanggal\s+cetak|tarikh\s+penyata`),
  String.raw`تاريخ\s+(?:إصدار\s+)?(?:ال)?كشف|結帳日|结账日|账单日|賬單日|締め日|결제\s*기준일`,
);

/** "The final amount may differ", "Ostateczna kwota może się różnić", "實際金額以帳單為準": the rate, the tip, the petrol pump. */
const MAY_DIFFER = anyOf(
  w(String.raw`(?:may|might|can|could|will)\s+(?:\p{L}+\s+){0,2}(?:change|vary|differ|be\s+(?:\p{L}+\s+)?(?:different|adjusted|updated|higher|lower))|(?:is|are)\s+(?:subject\s+to\s+change|approximate|an\s+estimate|indicative)|(?:kann|k[öo]nnen|k[öo]nnte)(?!\p{L})[^.!?\n]*(?:abweichen|variieren|[äa]ndern|anders)`),
  w(String.raw`(?:peut|peuvent|pourrait)(?!\p{L})[^.!?\n]*(?:varier|diff[ée]rer|changer|[êe]tre\s+(?:diff[ée]rent|ajust[ée]|modifi[ée]))|(?:puede|pueden|podr[íi]an?|podr[áa]n?)(?!\p{L})[^.!?\n]*(?:variar|cambiar|diferir|ser\s+(?:distint[oa]|diferente)s?|ajustarse)|(?:pode|podem|poder[áa])(?!\p{L})[^.!?\n]*(?:variar|mudar|diferir|sofrer|alterar|ser\s+(?:diferente|ajustado))`),
  w(String.raw`(?:pu[òo]|possono|potrebbe)(?!\p{L})[^.!?\n]*(?:variare|cambiare|differire|essere\s+divers\p{L}+)|(?:kan|kunnen)(?!\p{L})[^.!?\n]*(?:afwijken|verschillen|wijzigen|veranderen|anders)|mo[żz]e(?!\p{L})[^.!?\n]*(?:r[óo][żz]ni[ćc]|zmieni[ćc]|ulec|inna)|de[ğg]i[şs]ebilir|farkl[ıi]\s+olabilir|(?:de[ğg]i[şs]iklik|farkl[ıi]l[ıi]k)\s+g[öo]sterebilir`),
  w(String.raw`мо(?:жет|гут)(?!\p{L})[^.!?\n]*(?:отличаться|измениться|меняться|быть\s+изменен\p{L}*)|мо(?:же|жуть)(?!\p{L})[^.!?\n]*(?:відрізнятис\p{L}+|змінитис\p{L}+|змінюватис\p{L}+)|може(?!\p{L})[^.!?\n]*(?:различава|промени|отличава|разликува|разликовати|променити)|mo[žz]e(?!\p{L})[^.!?\n]*(?:razlikovati|promijeniti|promeniti|odstupati|razlikuje|razlikovat)|lahko(?!\p{L})[^.!?\n]*(?:razlikuje|spremeni)`),
  w(String.raw`kan(?!\p{L})[^.!?\n]*(?:[äa]ndras|skilja|avvika|variera|[æa]ndre\s+sig|[æa]ndres|afvige|variere|v[æa]re\s+anderledes|endre\s+seg|endres|avvike)|voi(?:vat)?(?!\p{L})[^.!?\n]*(?:muuttua|poiketa|vaihdella|erota)|m[ůu][žz]e(?!\p{L})[^.!?\n]*(?:li[šs]it|zm[ěe]nit)|m[ôo][žz]e(?!\p{L})[^.!?\n]*(?:l[íi][šs]i[ťt]|zmeni[ťt])|elt[ée]rhet\p{L}*|v[áa]ltozhat\p{L}*|m[óo]dosulhat\p{L}*`),
  w(String.raw`(?:poate|pot)(?!\p{L})[^.!?\n]*(?:diferi\p{L}*|varia|modifica|schimba)|(?:μπορε[ίι]|ενδ[έε]χεται)\s+να(?!\p{L})[^.!;\n]*(?:διαφ[έε]ρει|αλλ[άα]ξει|μεταβληθε[ίι]|διαφοροποιηθε[ίι])|(?:dapat|bisa|mungkin|boleh)(?!\p{L})[^.!?\n]*(?:berbeda|berubah|berbeza)|c[óo]\s+th[ểe]\s+(?:thay\s+[đd][ổo]i|kh[áa]c|ch[êe]nh\s+l[ệe]ch)`),
  w(String.raw`gali(?!\p{L})[^.!?\n]*(?:skirtis|keistis)|var(?!\p{L})[^.!?\n]*(?:at[šs][ķk]irties|main[īi]ties)|v[õo]ib(?!\p{L})[^.!?\n]*(?:erineda|muutuda)|(?:inaweza|huenda)(?!\p{L})[^.!?\n]*(?:kubadilika|kutofautiana)|d[əe]yi[şs][əe]\s+bil[əe]r|f[əe]rql[əe]n[əe]\s+bil[əe]r|(?:o['’ʻ]zgarishi|farq\s+qilishi)\s+mumkin|(?:өзгеруі|ерекшеленуі)\s+мүмкін|maaaring\s+(?:magbago|mag-?iba)`),
  String.raw`قد\s+(?:ي|ت)(?:ختلف|تغير)|قابل\s+للتغيير|(?:עשוי|עלול|יכול)\p{L}*\s+להשתנות|ممکن\s+است[^.\n]*(?:تغییر|متفاوت)|(?:مختلف|تبدیل)\s+ہو\s+سکت|(?:बदल|अलग\s+हो|भिन्न\s+हो)\s+सकत|(?:পরিবর্তিত\s+হতে|ভিন্ন\s+হতে|বদলাতে)\s+পারে|อาจ(?:จะ)?(?:มีการ)?(?:เปลี่ยน|แตกต่าง|ต่าง|ไม่ตรง)|(?:可能|或)(?:会|會)?(?:有所)?(?:不同|变动|變動|变化|變化|差异|差異|调整|調整)|以[^。\n]{0,14}(?:为准|為準|为主|為主)`,
  String.raw`異なる(?:場合|こと)が(?:あり|ござい)|変動する(?:場合|こと)|(?:다를|달라질|변경될|변동될|상이할)\s*수\s*(?:있|도)|შეიძლება[^.\n]*(?:შეიცვალოს|განსხვავდებოდეს)|կարող\s+է[^։\n]*(?:փոխվել|տարբերվել)`,
);

/** The transfers, the payments: many, so none of them is this one. Always at the head of its sentence. */
const MANY = new RegExp(String.raw`^[\s"'“(*-]*(?:` + [
  String.raw`(?:(?:please\s+note(?:\s+that)?|note|all|any|some|most|bank|card|international|domestic|pending|online)[\s:,]+)*(?:transfers|payments|purchases|transactions|deposits|withdrawals|orders|requests|che(?:ques|cks))`,
  String.raw`(?:(?:alle|manche|einige|ausstehende|vorgemerkte)\s+)?(?:[üu]berweisungen|zahlungen|ums[äa]tze|buchungen|auftr[äa]ge|lastschriften|k[äa]ufe|transaktionen)|(?:(?:les|certain(?:e)?s|tou(?:te)?s\s+les)\s+)?(?:virements|paiements|op[ée]rations|transactions|achats|ordres|d[ée]p[ôo]ts|retraits|demandes)`,
  String.raw`(?:(?:las|los|algun[ao]s|tod[ao]s\s+l[ao]s)\s+)?(?:transferencias|operaciones|pagos|compras|transacciones|[óo]rdenes|dep[óo]sitos|retiros|movimientos|solicitudes)|(?:(?:as|os|algu(?:ma|n)s|tod[ao]s\s+[ao]s)\s+)?(?:transfer[êe]ncias|compras|pagamentos|opera[çc][õo]es|transa[çc][õo]es|ordens|dep[óo]sitos|saques|pedidos)`,
  String.raw`(?:(?:i|le|gli|tutt[ie]\s+(?:i|le|gli)|alcun[ie])\s+)?(?:bonifici|operazioni|pagamenti|transazioni|ordini|acquisti|prelievi|versamenti)|(?:overboekingen|betalingen|transacties|opdrachten|aankopen|stortingen)|(?:przelewy|p[łl]atno[śs]ci|transakcje|zlecenia|operacje|wp[łl]aty)`,
  String.raw`(?:(?:все|некоторые)\s+)?(?:переводы|платежи|операции|покупки|заявки|транзакции)|(?:(?:усі|всі|деякі)\s+)?(?:перекази|платежі|операції|покупки|заявки|транзакції)|(?:преводите|преводи|плащанията|операциите|налози|плаћања|уплате)|(?:nalozi|uplate|pla[ćc]anja|transakcije|prijenosi|pla[čc]ila|nakazila)`,
  String.raw`(?:[öo]verf[öo]ringar|betalningar|transaktioner|overf[øo]rsler|betalinger|overf[øo]ringer|transaksjoner)|(?:tilisiirrot|maksut|siirrot|ostot)|(?:p[řr]evody|platby|transakce|p[řr][íi]kazy|prevody|transakcie|pr[íi]kazy)|(?:az?\s+)?(?:[áa]tutal[áa]sok|megb[íi]z[áa]sok|fizet[ée]sek|tranzakci[óo]k)|(?:transferurile|pl[ăa][țt]ile|opera[țt]iunile|tranzac[țt]iile)|(?:οι\s+)?(?:μεταφορ[έε]ς|πληρωμ[έε]ς|συναλλαγ[έε]ς|εντολ[έε]ς)`,
  String.raw`(?:pavedimai|mok[ėe]jimai|p[āa]rskait[īi]jumi|maks[āa]jumi|[üu]lekanded|maksed)|(?:transfer|transaksi|pembayaran|pemindahan)\s+(?:yang\s+)?(?:dilakukan\s+|dibuat\s+)?(?:setelah|selepas|sesudah|di\s+atas)|(?:c[áa]c\s+)?(?:giao\s+d[ịi]ch|l[ệe]nh\s+chuy[ểe]n\s+ti[ềe]n)\s+(?:th[ựu]c\s+hi[ệe]n\s+)?sau`,
].join('|') + String.raw`)(?!\p{L})|^[\s"'“(*-]*(?:جميع\s+|كل\s+|بعض\s+)?(?:ال)?(?:تحويلات|عمليات|مدفوعات|معاملات|مشتريات|حوالات|طلبات|[اإ]يداعات)|^\s*ה?(?:העברות|תשלומים|עסקאות|פעולות|הוראות|הפקדות)|^\s*(?:انتقال|تراکنش|پرداخت|حواله)\s?ها|^\s*(?:รายการ|การโอน|ธุรกรรม)(?:ที่)?(?:ทำ|โอน)?หลัง|^\s*\p{Nd}{1,2}(?:点|點|时|時|:\p{Nd}{2})(?:\p{Nd}{2}分)?(?:后|後|之后|之後|以后|以後|以降)|^\s*(?:오[전후]\s*)?\p{Nd}{1,2}시\s*이후|(?<!\p{L})\p{Nd}{1,2}(?:[:.]\p{Nd}{2})?['’]?(?:dan|den|ten|tan)\s+sonra`, 'iu');
/** …and when the bank deals with those: "on the next working day", "may take a few days". */
const LATER = anyOf(
  w(String.raw`(?:next|following|subsequent)\s+(?:working|business|banking|work)\s+day|(?:may|can|could|might|will|usually|normally|typically)\s+(?:\p{L}+\s+)?take|within\s+\p{Nd}{1,2}\s+(?:\p{L}+\s+)?(?:days|hours)|on\s+(?:working|business)\s+days`),
  w(String.raw`(?:n[äa]chsten|(?:darauf)?folgenden)\s+(?:\p{L}*arbeits|gesch[äa]fts|werk)tag|(?:k[öo]nnen|kann)(?!\p{L})[^.!?\n]*(?:dauern|tage)|jour\s+ouvr(?:[ée]|able)\s+(?:suivant|qui\s+suit)|prochain\s+jour\s+ouvr(?:[ée]|able)|peu(?:t|vent)\s+prendre|(?:siguiente|pr[óo]ximo)\s+d[íi]a\s+(?:h[áa]bil|laborable)|d[íi]a\s+(?:h[áa]bil|laborable)\s+siguiente|pueden?\s+(?:tardar|demorar|tomar)`),
  w(String.raw`(?:pr[óo]ximo|seguinte)\s+dia\s+[úu]til|dia\s+[úu]til\s+seguinte|podem?\s+(?:demorar|levar)|giorno\s+(?:lavorativo|bancario)\s+(?:successivo|seguente)|(?:possono|pu[òo])\s+richiedere|(?:eerst)?volgende\s+werkdag|kunnen\s+(?:\p{L}+\s+)*duren|nast[ęe]pnego\s+dnia\s+roboczego|(?:najbli[żz]szym|kolejnym|nast[ęe]pnym)\s+dniu\s+roboczym|mog[ąa]\s+(?:potrwa[ćc]|zaj[ąa][ćc])`),
  w(String.raw`(?:ertesi|izleyen|bir\s+sonraki|takip\s+eden)\s+(?:i[şs]\s+)?g[üu]n\p{L}*|на\s+следующий\s+(?:рабочий|банковский)\s+день|следующим\s+рабочим\s+дн[её]м|(?:может|могут)\s+занять|наступного\s+(?:робочого|банківського)\s+дня|(?:може|можуть)\s+(?:зайняти|тривати)|на\s+следващия\s+работен\s+ден|sl?j?ede[ćc](?:i|eg|ega)\s+radn(?:i|og|oga)\s+dan\p{L}*|наредног\s+радног\s+дана|naslednji\s+delovni\s+dan`),
  w(String.raw`n[äa]sta\s+(?:\p{L}*bank|arbets|var)dag\p{L}*|n[æa]ste\s+(?:bank|arbejds|virke|hver)\s?dag\p{L}*|seuraavana\s+(?:pankki|arki)p[äa]iv[äa]n[äa]|n[áa]sleduj[íi]c[íi]\s+pracovn[íi]\s+den|nasleduj[úu]ci\s+pracovn[ýy]\s+de[ňn]|k[öo]vetkez[őo]\s+(?:banki\s+)?munkanap\p{L}*|urm[ăa]toarea\s+zi\s+lucr[ăa]toare|επ[όο]μενη\s+εργ[άα]σιμη`),
  w(String.raw`kit[ąa]\s+darbo\s+dien[ąa]|n[āa]kamaj[āa]\s+darba\s+dien[āa]|j[äa]rgmisel\s+(?:t[öo][öo]|panga)p[äa]eval|hari\s+(?:kerja|bekerja|perniagaan)\s+berikut\p{L}*|ng[àa]y\s+l[àa]m\s+vi[ệe]c\s+(?:ti[ếe]p\s+theo|k[ếe]\s+ti[ếe]p)`),
  String.raw`(?:ال)?يوم\s+(?:ال)?عمل\s+(?:ال)?(?:تالي|قادم)|יום\s+ה?עסקים\s+הבא|روز\s+کاری\s+بعد|วันทำการถัดไป|(?:下一?|次)(?:个|個)?(?:工作日|營業日|营业日)|翌営業日|다음\s*영업일`,
);

/** What a bank tells its customers to keep to themselves. */
export const SECRET = new RegExp([
  String.raw`(?<!\p{L})(?:otp|m?pins?|tan|mtan|pushtan|tac|cvv2?|cvc2?|nip|token|passcodes?|pass\s?words?|codes?|mot\s+de\s+passe|geheimzahl|passwort|kennwort|zugangsdaten|wachtwoord|pincode|\p{L}*code|contrase\p{L}+|claves?|c[óo]digos?|senhas?|codice|codici|lozink\p{L}*|geslo|salasana\p{L}*|tunnuslu\p{L}*|l[öo]senord\p{L}*|adgangskode\p{L}*|passord\p{L}*|kode\p{L}*|kod\p{L}*|k[óo]d\p{L}*|has[łl]\p{L}*|hesl\p{L}*|jelsz\p{L}*|parol\p{L}*|[şs]ifre\p{L}*|κωδικ\p{L}*|код\p{L}*|парол\p{L}*|п[иі]н\p{L}*|kata\s+(?:sandi|laluan)|ma\s+(?:otp|pin|xac\s+thuc)|mã\s+\p{L}+|m[ậa]t\s+kh[ẩa]u|namba\s+(?:ya|yako)\s+siri|nywila)(?!\p{L})`,
  w(String.raw`(?:bank(?:ing)?|card|account|personal|login|security)\s+(?:details|data|information|credentials)|(?:bank|karten|konto|zugangs)daten|(?:donn[ée]es|coordonn[ée]es|informations)\s+(?:bancaires|personnelles)|(?:datos|informaci[óo]n)\s+(?:bancari[oa]s?|personal(?:es)?|de\s+tu\s+tarjeta)|dados\s+(?:banc[áa]rios|pessoais|do\s+cart[ãa]o)|dati\s+(?:bancari|personali|della\s+carta)|(?:bank|kaart)gegevens|dan(?:e|ych)\s+(?:karty|logowania|osobow\p{L}+)|kart\s+bilgi\p{L}*|(?:данные|данных|реквизиты)\s+карты|дан(?:і|их)\s+картки|data\s+(?:kartu|pribadi|rekening)|maklumat\s+(?:bank|kad|akaun)|th[ôo]ng\s+tin\s+(?:th[ẻe]|t[àa]i\s+kho[ảa]n|c[áa]\s+nh[âa]n)`),
  String.raw`رمز|الرقم\s+السري|كلمة\s+(?:السر|المرور)|رمزك|(?:معلومات|بيانات)\p{L}*\s+(?:ال)?(?:بنكي|مصرفي|شخصي|سري|بطاق)|کد|پن(?!\p{L})|پاس\s?ورڈ|גלוי|קוד|סיסמ|验证码|密码|驗證碼|密碼|口令|暗証番号|認証番号|パスワード|カード情報|비밀번호|인증번호|카드\s*정보|รหัส|ข้อมูลบัตร|ओटीपी|पिन|पासवर्ड|ওটিপি|পিন|পাসওয়ার্ড|კოდ|პინ|პაროლ|կոդ|գաղտնաբառ`,
].join('|'), 'iu');
/** "Never", "do not", "nobody", in the sentence of the secret. */
export const KEEP_IT = new RegExp([
  String.raw`(?<!\p{L})(?:never|not|n['’]t|nobody|no\s+one|nunca|jam[áa]s|jamais|ne\s+\p{L}+\s+pas|no|n[ãa]o|nie|niemals|nicht|nooit|niet|mai|non|nigdy|nikdy|nikomu|nikoho|(?:ne|nech|nebud)\p{L}{2,}(?:me|te|jte)|ne|soha|senkinek|niciodat[ăa]|nim[ăa]nui|nu|asla|kimse\p{L}*|\p{L}+m[ae]y[ıi]n(?:[ıi]z)?|\p{L}+m[ae]z|\p{L}+m[ıi]yor\p{L}*|ποτέ|καν[έε]ν\p{L}*|μην?|δεν|aldrig|aldri|inte|ikke|[äa]lk?[äa]\p{L}*|koskaan|emme|kenellek\p{L}+|никогда|никому|не|нe|ніколи|нікому|никога|никого|никому|няма|nikad\p{L}*|nikome|ne[ćc]emo|nemojte|nikoli|nikomur|никад\p{L}*|нећемо|немојте|никоме|kh[ôo]ng|đừng|dung|jangan|tidak|huwag|hindi|hinding-hindi|usi\p{L}*|kamwe|hatut\p{L}*|hatuta\p{L}*|yeyote|verm[əe]yin|heç|hech|ешқашан|ешкімге|niekada|niekam|nekad|nevienam|[äa]rge|kunagi|kellelegi)(?!\p{L})`,
  String.raw`n['’]t(?!\p{L})|لا\s|لن\s|عدم|ابد|أبد|مطلق|هرگز|ند[هی]|نکن|نہ(?!\p{L})|نہیں|کبھی|مت(?!\p{L})|אל\s|לא\s|לעולם|אין\s|请勿|請勿|切勿|勿|不要|不会|不會|不得|绝不|絕不|しない|ありません|いたしません|ません|마세요|마십시오|않습니다|않아요|말고|ห้าม|อย่า|ไม่|न\s|ना\s|नहीं|मत|कभी|কখনো|কাউকে|না(?!\p{L})|არ(?!\p{L})|არავის|არასდროს|ნუ(?!\p{L})|մի(?!\p{L})|երբեք`,
].join('|'), 'iu');
/** What nobody should do with it, or the bank will never do. "Not accepted: wrong code" holds no such word. */
export const GIVE_AWAY = new RegExp([
  String.raw`(?<!\p{L})(?:share|disclose|reveal|give|tell|provide|send|forward|asks?|request|needed|compart\p{L}+|partilh\p{L}*|revel\p{L}+|com{1,2}uni\p{L}+|informe\p{L}*|forne\p{L}+|p[íie]d[iaeo]\p{L}*|solicit\p{L}*|divulg\p{L}*|entreg\p{L}+|partag\p{L}+|donne\p{L}*|transmett\p{L}+|demand\p{L}+|chied\p{L}+|chieder\p{L}+|fragen|weitergeben|geben|nennen|mitteilen|teilen|delen|deel|geef|vragen|vraag|podawa\p{L}*|podaj\p{L}*|podani[ea]|udost[ęe]pni\p{L}*|pros[iz]\p{L}*|(?:ne)?sd[ěe]luj\p{L}*|(?:ne)?poskytuj\p{L}*|(?:ne)?oznamuj\p{L}*|cht[íi]t|cht[ěe]li|chcie[ťt]|[žz]i?[áa]d(?:at|a[ťt]|[áa]me)|p[ýy]ta[ťt]|pt[áa]t|(?:ne)?zdie[ľl]aj\p{L}*|(?:ne)?prez[rn]\p{L}+|spune\p{L}*|cere(?:m|[țt]i)?|solicit[ăa]m|dezv[ăa]lui\p{L}*|da[țt]i|adja|ossza|[áa]rulja|k[ée]r\p{L}*|payla[şs]\p{L}*|s[öo]yleme\p{L}*|verme\p{L}*|iste\p{L}*|sorma\p{L}*|talep|μοιρ\p{L}+|κοινοποι\p{L}+|αποκαλ\p{L}+|ζητ\p{L}+|δ[ίι]ν\p{L}+|δ[ώω]σ\p{L}+|dela|l[äa]mna|uppge|fr[åa]ga\p{L}*|del|giv|oplys\p{L}*|sp[øo]rg?\p{L}*|beder|oppgi|jaa|kerro|luovuta|kysy\p{L}*)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:сообща|говори|передава|называ|спрашива|прос[ия]|запрашива|повідомля|кажіть|запиту|споделя|предоставя|казва|пита|иска|поиска|саопштава|тражи|дели|dijeli|otkriva|deli|tra[žz]i|pita|zahtijeva|kongsi|beritahu|berikan|bagikan|memberi|meminta|cung\s+c[ấa]p|chia\s+s[ẻe]|h[ỏo]i|y[êe]u\s+c[ầa]u|ibahagi|ibigay|toa|mpe|shiriki|usimpe|usimwambie|kuuliza|payla[şs]|verm[əe]|ayt|berm|айт|бер|sakyk|pra[šs]|neizpaud|prasa|avalda|k[üu]si)\p{L}*`,
  String.raw`تشارك|مشارك|تفصح|تعط|ترسل|تخبر|يطلب|نطلب|تطلب|افش|اطلاع|در\s+اختیار|بتائ|شیئر|مانگ|پوچھ|למסור|תמסר|תמסור|לשתף|נבקש|תשתפו|泄露|洩露|透露|告知|提供|转发|告诉|告訴|索取|外洩|要求|教え|伝え|共有|お聞き|お尋ね|알려|공유|요구|묻지|บอก|เปิดเผย|แจ้ง|แชร์|ขอ|साझा|बता|शेयर|मांग|শেয়ার|বলবেন|জানাবেন|দেবেন|দিবেন|গაუზიარ|გაუზიარ|გაანდ|უთხრ|მისცე|მოგთხოვ|հայտն|փոխանց|ասե`,
].join('|'), 'iu');
/** "Do not share this code": the code of this very message. */
const THIS_CODE = anyOf(
  w(String.raw`(?:this|diese[nrsm]?|ce|cette|este|esta|esse|essa|questo|questa|deze|dit|ten|tego|tym|bu|этот|этого|этим|цей|цього|този|ovaj|ovu|тај|tento|toto|ezt?|acest|aceast[ăa]|αυτ[όο]ν?|denna|denne|dette|t[äa]t[äa])\s+(?:\p{L}+\s+)?(?:\p{L}*code\p{L}*|otp|pin\p{L}*|password\p{L}*|token|c[óo]digo|clave|senha|codice|kod\p{L}*|k[óo]d\p{L}*|[şs]ifre\p{L}*|код\p{L}*|парол\p{L}*|κωδικ\p{L}*|koodi\p{L}*)|(?:kode|otp|pin)\s+ini|m[ãa]\s+n[àa]y`),
  String.raw`هذا\s+(?:ال)?رمز|هذا\s+(?:ال)?كود|این\s+(?:رمز|کد)|קוד\s+זה|הקוד\s+הזה|(?:此|该|該|本)(?:验证码|驗證碼|密码|密碼|码|碼)|この(?:コード|番号|パスワード)|이\s*(?:번호|코드)|यह\s+(?:कोड|ओटीपी)|এই\s+(?:কোড|ওটিপি)|รหัสนี้`,
);

/** "This is an automated message. Please do not reply." */
const AUTOMATIC = anyOf(
  w(String.raw`(?:automated|automatic|auto-?generated|(?:system|computer)[\s-]generated)\s+(?:\p{L}+\s+)?(?:message|notification|alert|sms|e-?mail|text|response|advice|receipt)|(?:do\s+not|don['’]?t)\s+(?:reply|respond|answer)|(?:replies|responses)\s+(?:to\s+this\s+\p{L}+\s+)?(?:are|will)\s+not|(?:inbox|mailbox|number)\s+is\s+not\s+monitored|no[\s-]?reply`),
  w(String.raw`automatisch(?:e|en|er|es)?\s+(?:\p{L}+e\s+)?(?:nachricht|mitteilung|benachrichtigung|sms|e-?mail|bericht|melding)|antworten\s+sie\s+(?:bitte\s+)?nicht|nicht\s+(?:auf\s+diese\s+\p{L}+\s+)?(?:zu\s+)?(?:antworten|beantworte[nt])|niet\s+(?:\p{L}+\s+)*(?:antwoorden|beantwoord\p{L}*|reageren)|(?:message|sms|courriel|e-?mail)\s+(?:g[ée]n[ée]r[ée]\s+)?automati(?:que|quement)|ne\s+(?:pas\s+)?(?:y\s+)?r[ée]pond(?:re|ez|s)`),
  w(String.raw`(?:mensaje|correo|sms|notificaci[óo]n)\s+(?:generad[oa]\s+)?(?:es\s+)?autom[áa]tic(?:o|a|amente)|no\s+(?:responda[ns]?|respondas|contestes?|conteste|responder|contestar)|(?:mensagem|e-?mail|notifica[çc][ãa]o)\s+(?:gerad[ao]\s+)?autom[áa]tic(?:a|o|amente)|n[ãa]o\s+(?:responda|responder|respondas)|messaggio\s+(?:generato\s+)?automatic(?:o|amente)|non\s+risponde(?:re|te)`),
  w(String.raw`(?:wiadomo[śs][ćc]|sms|powiadomienie)\s+(?:\p{L}+\s+)?automatyczn(?:a|y|e|ie)|nie\s+odpowiada(?:[ćc]|j|jcie)|otomatik\s+(?:olarak\s+)?(?:\p{L}+\s+)*(?:mesaj\p{L}*|bildirim\p{L}*|g[öo]nderil\p{L}*|olu[şs]turul\p{L}*)|(?:yan[ıi]tlama|cevaplama|cevap\s+verme)y[ıi]n\p{L}*|автоматическ\p{L}+\s+(?:сообщени|уведомлени|письм)\p{L}*|не\s+(?:нужно\s+)?отвеча(?:йте|ть)`),
  w(String.raw`автоматичн\p{L}+\s+(?:повідомленн|лист|съобщени)\p{L}*|не\s+відповідайте|не\s+отговаряйте|не\s+одговарајте|automatsk[aeio]\s+(?:\p{L}+\s+)?(?:poruk|obavijest|obave[šs]tenj)\p{L}*|ne\s+odgovar(?:ajte|jajte)|samodejno\s+sporo[čc]ilo|automatisk[ta]?\s+(?:\p{L}+\s+)?(?:meddelande|besked|melding|sms|utskick)|inte\s+(?:att\s+)?(?:svara|besvaras)|svara\s+inte|ikke\s+(?:besvares|svares?|svar)`),
  w(String.raw`automaattinen\s+viesti|ei\s+voi\s+vastata|[äa]l[äa]\s+vastaa|automatick[áaéey]\s+(?:zpr[áa]v|spr[áa]v)\p{L}*|neodpov[íie]dejte|neodpovedajte|automatikus\s+(?:\p{L}+\s+)?(?:[üu]zenet|[ée]rtes[íi]t[ée]s)|ne\s+v[áa]laszoljon|mesaj\s+(?:generat\s+)?automat|nu\s+r[ăa]spun\p{L}*|αυτ[όο]ματο\s+μ[ήη]νυμα|μην?\s+απαντ[ήη]σετε|automatinis\s+prane[šs]imas|autom[āa]tisks\s+zi[ņn]ojums|automaatne\s+(?:s[õo]num|teade)`),
  w(String.raw`(?:dikirim|dibuat|dihasilkan|dijana)\s+(?:secara\s+)?(?:otomatis|automatik)|(?:tidak|jangan)\s+(?:membalas|balas|dibalas)|tin\s+nh[ắa]n\s+t[ựu]\s+[đd][ộo]ng|(?:kh[ôo]ng|[đd][ừu]ng)\s+(?:tr[ảa]\s+l[ờo]i|ph[ảa]n\s+h[ồo]i)|huwag\s+(?:mag-?reply|sumagot|tumugon)|usijibu|cavab\s+verm[əe]yin|javob\s+berma\p{L}*|жауап\s+берме\p{L}*`),
  String.raw`رسال[ةه]\s+(?:آلي|الي|تلقائي)\p{L}*|عدم\s+(?:ال)?رد|لا\s+(?:ترد|الرد)|پیام\s+(?:خودکار|سیستمی)|پاسخ\s+ندهید|جواب\s+نہ\s+دیں|خودکار\s+پیغام|(?:הודעה|נשלחה)[^.\n]*אוטומטי\p{L}*|אין\s+להשיב|(?:स्वचालित|सिस्टम\s+जनित)\s+संदेश|(?:उत्तर|जवाब)\s+न\s+दें|স্বয়ংক্রিয়\s+(?:বার্তা|মেসেজ)|(?:উত্তর|রিপ্লাই)\s+(?:দেবেন|দিবেন|করবেন)\s+না|ข้อความอัตโนมัติ|(?:อย่า|ไม่ต้อง|ห้าม)ตอบ`,
  String.raw`(?:系统|系統)?自[动動](?:发送|發送|发出|發出|生成|產生|产生|发|發)|(?:勿|不要)(?:直接)?(?:回复|回覆|回復)|自動(?:配信|送信|返信)|返信(?:は|に)?(?:でき|しない|いただ|頂い|なさら)|(?:자동|시스템)\s*(?:발송|으로\s*발송|생성)|회신(?:하지|이?\s*불가|할\s*수\s*없)|발신\s*전용|답장(?:하지|이?\s*불가|할\s*수\s*없)|ავტომატური\s+შეტყობინება`,
);

/** "You've spent £320.15 on groceries this month": the sum of many payments, told beneath one of them. */
const THIS_PERIOD = anyOf(
  w(String.raw`this\s+(?:month|week|year|billing\s+(?:cycle|period))|so\s+far|month[\s-]to[\s-]date|(?:diese[nrs]?|in\s+diesem)\s+(?:monat|woche|jahr)|ce\s+mois(?:[\s-]ci)?|cette\s+(?:semaine|ann[ée]e)|(?:este|en\s+lo\s+que\s+va\s+del?)\s+(?:mes|a[ñn]o)|(?:esta|nesta)\s+semana|(?:este|neste)\s+(?:m[êe]s|ano)|quest[oa]\s+(?:mese|settimana)|quest['’]\s?anno|deze\s+(?:maand|week)|dit\s+jaar`),
  w(String.raw`w\s+tym\s+(?:miesi[ąa]cu|tygodniu|roku)|bu\s+(?:ay|hafta|y[ıi]l|oy)|в\s+этом\s+(?:месяце|году)|на\s+этой\s+неделе|(?:цього|[ву]\s+цьому)\s+(?:місяц[яі]|тижн[яі]|ро(?:ку|ці))|този\s+месец|тази\s+седмица|ova?[jg]\s+(?:mjesec|mesec|tjedan)a?|овог\s+месеца|den\s+h[äa]r\s+(?:m[åa]naden|veckan)|i\s+(?:m[åa]nad|m[åa]neden)|denne\s+(?:m[åa]ned(?:en)?|uge|uken)`),
  w(String.raw`t[äa]ss[äa]\s+kuussa|t[äa]ll[äa]\s+viikolla|tento\s+(?:m[ěe]s[íi]c|mesiac|t[ýy]den|t[ýy][žz]de[ňn])|v\s+tomto\s+(?:m[ěe]s[íi]ci|mesiaci)|ebben\s+a\s+h[óo]nap\p{L}*|a\s+h[óo]napban|(?:luna|s[ăa]pt[ăa]m[âa]na)\s+aceasta|αυτ[όο]ν?\s+τον?\s+μ[ήη]να|αυτ[ήη]ν?\s+την?\s+εβδομ[άα]δα|(?:bulan|minggu)\s+ini|(?:th[áa]ng|tu[ầa]n)\s+n[àa]y|ngayong\s+(?:buwan|linggo)|mwezi\s+huu|wiki\s+hii|бұл\s+айда|осы\s+айда|bu\s+ayda`),
  String.raw`هذا\s+(?:ال)?(?:شهر|[اأ]سبوع)|החודש|השבוע|این\s+(?:ماه|هفته)|اس\s+(?:ماہ|مہینے|ہفتے)|इस\s+(?:महीने|माह|हफ्ते|सप्ताह)|এই\s+(?:মাসে|সপ্তাহে)|เดือนนี้|สัปดาห์นี้|本月|本周|本週|[這这][個个]?月|今月|今週|이번\s*(?:달|주)|ამ\s+თვეში|այս\s+ամիս`,
);
const WAS_SPENT = anyOf(
  w(String.raw`spen[dt]|spending|ausgegeben|ausgaben|d[ée]pens[ée]\p{L}*|d[ée]penses|gast(?:ado|ados|aste|[óo]|os|ou|ei|aram)|gastad[oa]s?|speso|spese|uitgegeven|uitgaven|gaf|wyda(?:[łl]e[śs]|[łl]a[śs]|no|tki|tk[óo]w)|harca\p{L}*|потрат\p{L}*|расход\p{L}*|витрат\p{L}*|похарч\p{L}*|разход\p{L}*|potro[šs]\p{L}*|потрош\p{L}*`),
  w(String.raw`handlat|spenderat|brukt|forbrukt|brugt|k[äa]ytt[äa]n\p{L}*|kulut\p{L}*|utrati\p{L}*|min[uú]l\p{L}*|k[öo]lt[öo]tt\p{L}*|cheltui\p{L}*|ξοδ[έε]ψ\p{L}*|δαπαν\p{L}*|belanja|menghabiskan|pengeluaran|perbelanjaan|chi(?:\s+ti[êe]u)?|gumastos|nagastos|umetumia|x[əe]rcl\p{L}*|sarfla\p{L}*|жұмса\p{L}*`),
  String.raw`[أا]نفقت|صرفت|[إا]نفاق|הוצאת|הוצאות|خرج\s+کر|خرچ|هزینه|खर्च|খরচ|ใช้(?:จ่าย|ไป)|消费|消費|支出|花费|花費|利用額|썼|쓰셨|사용(?:하|한|금액)|지출|დახარჯ|ծախս`,
);

/** "You earned 24 points", "24ポイント獲得しました": no money, whatever was "earned" or "received". */
const POINTS = new RegExp(String.raw`\p{Nd}[\p{Nd}.,\s]{0,9}(?:[\p{L}&]{2,14}\+\s)?(?:(?:reward|bonus|loyalty|membership|रिवॉर्ड|রিওয়ার্ড)\s*)?(?:(?:points?|pts|miles(?!\s+de)|puntos|millas|pontos|punti|punkte?n?|punkt[yóo]\p{L}*|punten|puan\p{L}*|балл\p{L}*|бонус\p{L}*|бал(?:и|ів|а|(?![.:]))|точки|po[äa]ng|poeng|pistett[äa]|bod(?:[ůyuov]\p{L}{0,2}|a)?|pont(?:ot|ok|okat)?|puncte|π[όο]ντ\p{L}+|bodov[ai]|поен\p{L}*|poin|mata|[đd]i[ểe]m|pointi|puntos|xal|ball|taškai|taškų|punkti|punktu)(?!\p{L})|نقط|نقاط|נקודות|امتیاز|پوائنٹ|คะแนน|积分|積分|点数|點數|ポイント|포인트|पॉइंट|পয়েন্ট|ქულ|միավոր)`, 'iu');
/** A sentence that also tells the payment stays. */
const TELLS_THE_PAYMENT = anyOf(
  w(String.raw`paid|payment|purchases?|spent|transactions?|bought|zahlung|kauf|bezahlt|paiement|achat|pay[ée]|compra|pago|pagaste|pagamento|acquisto|betaling|aankoop|p[łl]atno[śs][ćc]|zakup\p{L}*|[öo]deme\p{L}*|harcama\p{L}*|покупк\p{L}*|оплат\p{L}*|купівл\p{L}*|pembayaran|transaksi|thanh\s+to[áa]n|giao\s+d[ịi]ch|k[øo]p|k[øo]b|k[öo]p|ostos\p{L}*|platb\p{L}*|v[áa]s[áa]rl\p{L}*|pl[ăa]t[ăa]\p{L}*|αγορ\p{L}+|πληρωμ\p{L}+`),
  String.raw`شراء|دفع|عملية|רכיש|עסק|תשלום|खरीद|भुगतान|ক্রয়|পেমেন্ট|ซื้อ|ชำระ|支付|付款|消费|消費|支払|購入|결제|구매`,
);

/** "Split this purchase into 4 payments in the app", "Parcele esta compra em até 12x": an offer, and proof that there is a purchase. */
const IN_PARTS = anyOf(
  w(String.raw`(?:split|convert|turn|spread|divide|break|switch|change)\s+(?:(?:this|your|it|the|any)\s+)?(?:\p{L}+\s+){0,3}?(?:(?:in)?to|over|across)\s+(?:\p{L}+\s+)?(?:\p{Nd}{1,2}\s+)?(?:\p{L}+\s+){0,2}(?:payments|instal{1,2}ments?|emis?|months)|pay\s+(?:it\s+|this\s+)?(?:in|over)\s+(?:\p{Nd}{1,2}\s+)?(?:\p{L}+\s+)?(?:instal{1,2}ments?|months|emis?)`),
  w(String.raw`in\s+(?:\p{Nd}{1,2}\s+)?(?:\p{L}+\s+)?raten(?!\p{L})(?:[^.!?\n]*(?:aufteilen|umwandeln|zahlen))?|\p{L}*ratenzahlung|payer?\s+en\s+(?:plusieurs|\p{Nd}{1,2})\s+(?:fois|mensualit[ée]s)|(?:[ée]chelonnez|fractionnez|[ée]talez)(?!\p{L})[^.!?\n]*`),
  w(String.raw`(?:difiere|divide|difer[íi]|convierte|p[áa]sala?|paga|fracciona|aplaza)(?!\p{L})[^.!?\n]*(?:meses|cuotas|plazos|mensualidades|msi)|(?:parcele|parcelar|divida|dividir)(?!\p{L})[^.!?\n]*|em\s+at[ée]\s+\p{Nd}{1,2}\s?x|(?:rateizza|dilaziona|suddividi)(?!\p{L})[^.!?\n]*|(?:gespreid|in\s+termijnen|in\s+delen)(?!\p{L})[^.!?\n]*|(?:roz[łl][óo][żz]|zamie[ńn])(?!\p{L})[^.!?\n]*rat(?:y|ach)`),
  w(String.raw`(?:\p{Nd}{1,2}\s+)?taksi[td]\p{L}*\s+(?:b[öo]l\p{L}*|yapt[ıi]r\p{L}*|[çc]evir\p{L}*)|(?:разделите|разбейте|оформите)(?!\p{L})[^.!?\n]*(?:част\p{L}+|плат[её]ж\p{L}*|рассрочк\p{L}+)|(?:розділіть|розбийте|оформіть)(?!\p{L})[^.!?\n]*(?:частин\p{L}+|платеж\p{L}*|розстрочк\p{L}+)|(?:dela\s+upp|delbetala)(?!\p{L})[^.!?\n]*|(?:del\s+(?:op|opp)|delbetal)(?!\p{L})[^.!?\n]*`),
  w(String.raw`(?:rozlo[žz]te|rozd[ěe]lte)(?!\p{L})[^.!?\n]*|r[ée]szletfizet[ée]s\p{L}*|(?:transfer[ăa]|[îi]mparte|pl[ăa]te[șs]te)(?!\p{L})[^.!?\n]*\s[îi]n\s+rate|(?:cicil|ubah)(?!\p{L})[^.!?\n]*(?:cicilan|\p{Nd}\s?%|transaksi\p{L}*)|(?:tukar\p{L}*)(?!\p{L})[^.!?\n]*ansuran|tr[ảa]\s+g[óo]p(?=\s+\p{Nd}\s?%|[^.!?\n]*(?:[ứu]ng\s+d[ụu]ng|app))[^.!?\n]*|(?:μετατρ[έε]ψτε|μο[ίι]ρασε|χωρ[ίι]στε)(?!\p{L})[^.!;\n]*δ[όο]σεις`),
  String.raw`(?:قس[ّ]?ط|حو[ّ]?ل)(?![\u0620-\u064a])[^.!?؟\n]*(?:مشتريات|قسط|[اأ]قساط|بدون\s+(?:فوائد|فايدة))|לחלק\s+לתשלומים|(?:EMI|ईएमआई|किस्त)[^.!?।\n]*बदल|(?:EMI|ইএমআই|কিস্তি)[^.!?।\n]*(?:করুন|নিন)|(?:แบ่งชำระ|แบ่งจ่าย|ผ่อนชำระ|ผ่อน)[^\n]*(?:\p{Nd}\s?%|เดือน|แอป)|可[^。\n]{0,14}分期|(?:办理|辦理|申请|申請)[^。\n]{0,6}分期|(?:分割|リボ)払い(?:に|へ)[^。\n]*(?:変更|でき)|할부로\s*(?:전환|변경|바꿀)`,
);

/** "Beware of fake calls", "Evita fraudes", "谨防诈骗": a warning to everybody. */
const BEWARE = anyOf(
  w(String.raw`(?:beware|be\s+aware|be\s+(?:alert|careful|vigilant)|watch\s+out|stay\s+(?:safe|alert)|protect\s+yourself|don['’]?t\s+fall)(?!\p{L})[^.!?\n]*(?:scam\p{L}*|fraud\p{L}*|phish\p{L}*|fake|imposters?|spoof\p{L}*)|(?:vorsicht\s+vor|warnung\s+vor|achtung)(?!\p{L})[^.!?\n]*(?:betr[üu]g\p{L}*|phishing)|(?:attention|m[ée]fiez-vous|soyez\s+vigilants?)(?!\p{L})[^.!?\n]*(?:arnaques?|fraudes?|escro\p{L}+|hame[çc]onnage)`),
  w(String.raw`(?:evit[ae]|cuidado|prot[ée]g[ea]te|ten\s+cuidado|cu[íi]d[ae]te)(?!\p{L})[^.!?\n]*(?:fraudes?|estafas?|enga[ñn]os?)|(?:cuidado|evite|fique\s+atento)(?!\p{L})[^.!?\n]*(?:golpes?|fraudes?)|(?:attenzione|occhio)(?!\p{L})[^.!?\n]*(?:truff\p{L}+|frod\p{L}+)|(?:pas\s+op|wees\s+alert)(?!\p{L})[^.!?\n]*(?:fraude|oplicht\p{L}+|phishing)|uwa[żz]aj(?:cie)?(?!\p{L})[^.!?\n]*(?:oszust\p{L}*|wy[łl]udze\p{L}*)`),
  w(String.raw`doland[ıi]r[ıi]c[ıi]\p{L}*(?!\p{L})[^.!?\n]*dikkat\p{L}*|остерегайтесь(?!\p{L})[^.!?\n]*|(?:стережіться|остерігайтеся)(?!\p{L})[^.!?\n]*|(?:waspada|hati-hati|awas|berwaspada)(?!\p{L})[^.!?\n]*(?:penipu\p{L}*|modus|scam)|c[ảa]nh\s+gi[áa]c(?!\p{L})[^.!?\n]*|mag-?ingat(?!\p{L})[^.!?\n]*(?:scam\p{L}*|manloloko|phishing)|(?:pozor\s+na)(?!\p{L})[^.!?\n]*(?:podvod\p{L}*)|(?:jihadhari|tahadhari)(?!\p{L})[^.!?\n]*`),
  String.raw`(?:[اأ]حذر|احذروا|انتبه)[^.!?؟\n]*(?:احتيال|نصب|مزيف|وهمي)|היזהרו|(?:धोखाधड़ी|फ्रॉड)[^.!?।\n]*सावधान|সতর্ক\s+থাকুন|ระวังมิจฉาชีพ|(?:谨防|謹防|慎防|小心|警惕|注意防范)[^。\n]*(?:诈骗|詐騙|欺诈)|詐欺に(?:ご)?注意|사기[^.\n]*주의`,
);
/** …and never one about this payment: "Beware: this transaction may be fraudulent." */
const THIS_ONE = anyOf(
  w(String.raw`(?:this|the|your|that)\s+(?:\p{L}+\s+)?(?:transaction|purchase|payment|charge|transfer|activity)|diese[rsn]?\s+(?:zahlung|transaktion|[üu]berweisung)|(?:ce|cette)\s+(?:paiement|op[ée]ration|transaction)|est[ea]\s+(?:compra|pago|operaci[óo]n|transacci[óo]n|transa[çc][ãa]o|pagamento)|quest[oa]\s+(?:operazione|pagamento|transazione)`),
);

/** "A receipt has been sent to your email": sent, but no money. */
const A_RECEIPT = anyOf(
  w(String.raw`receipts?|confirmation|copy|quittung|beleg|zahlungsbeleg|re[çc]us?|justificatif|comprobantes?|recibos?|comprovantes?|ricevut[ae]|scontrino|bon|potwierdzeni\p{L}*|dekont\p{L}*|makbuz\p{L}*|чек\p{L}*|квитанци\p{L}*|kvitto\p{L}*|kvittering\p{L}*|kuit\p{L}*|[úu][čc]tenk\p{L}*|nyugt\p{L}*|chitan[țt]\p{L}*|απ[όο]δειξ\p{L}*|разписк\p{L}*|ra[čc]un|potvrd\p{L}*|bukti|struk|resit|h[óo]a\s+[đd][ơo]n|bi[êe]n\s+lai|resibo|risiti`),
  String.raw`[إا]يصال|קבלה|रसीद|রসিদ|ใบเสร็จ|收据|收據|回单|回單|レシート|領収書|영수증`,
);
const BY_MAIL = anyOf(
  w(String.raw`e-?mails?|mails?|correo|courriel|posta|poczt\p{L}*|почт\p{L}*|пошт\p{L}*|имейл\p{L}*|s[äa]hk[öo]post\p{L}*|e-?post\p{L}*|barua\s+pepe|surel|emel`),
  String.raw`بريد|מייל|ईमेल|ইমেইল|อีเมล|邮箱|郵箱|邮件|郵件|メール|이메일`,
);

/** "You can change your limits at any time." */
const YOU_CAN_SET = new RegExp(String.raw`(?:(?<!\p{L})(?:limits?|settings|preferences|notifications?|alerts?|plafonds?|l[íi]mites?|limiti|limiet\p{L}*|limit\p{L}*|limet\p{L}*|gr[äa]ns\p{L}*|gr[æa]ns\p{L}*|grens\p{L}*|limiitt?\p{L}*|kort\p{L}*rajoj\p{L}*|k[áa]rtyalimit\p{L}*|[όο]ρια|лимит\p{L}*|ліміт\p{L}*|h[ạa]n\s+m[ứu]c)(?!\p{L})|حدود|حد\s|המסגרת|מגבל|लिमिट|সীমা|วงเงิน|额度|額度|限额|限額|利用枠|限度額|한도)[^.!?。\n]*(?:(?<!\p{L})(?:change|adjust|manage|set|update|edit|modify|customi[sz]e|[äa]ndern|anpassen|modifier|g[ée]rer|ajuster|cambiar|modificar|gestionar|ajustar|alterar|modificare|cambiare|gestire|wijzigen|aanpassen|zmieni[ćc]|de[ğg]i[şs]tir\p{L}*|изменить|настроить|змінити|[äa]ndra|[æa]ndre|endre|muuttaa|zm[ěe]nit|zmeni[ťt]|m[óo]dos[íi]t\p{L}*|modifica|αλλ[άα]ξετε|промените|promijeniti|promeniti|mengubah|ubah|tukar|thay\s+[đd][ổo]i)(?!\p{L})|تغيير|تعديل|לשנות|बदल|পরিবর্তন|เปลี่ยน|调整|調整|更改|変更|변경)|(?<!\p{L})(?:change|adjust|manage|set|update|edit|modify|customi[sz]e|modifier|g[ée]rer|ajuster|cambiar|modificar|gestionar|ajustar|alterar|modificare|cambiare|gestire|mengubah|ubah|thay\s+[đd][ổo]i)\s+(?:(?:your|the|vos|votre|tus?|sus?|os|seus?|i|il\s+tuo|i\s+tuoi)\s+)?(?:\p{L}+\s+){0,2}(?:limits?|settings|preferences|notifications?|alerts?|plafonds?|l[íi]mites?|limiti|notifiche|avisos|alertas|h[ạa]n\s+m[ứu]c)(?!\p{L})`, 'iu');
/** "Remember to activate purchases on the internet": a hint for the next time. */
const FOR_NEXT_TIME = anyOf(w(String.raw`(?:recuerda|no\s+olvides|lembre-se\s+de|n[ãa]o\s+esque[çc]a\s+de|remember\s+to|don['’]?t\s+forget\s+to|n['’]oubliez\s+pas\s+(?:de|d['’])|ricorda(?:ti)?\s+di)\s*(?:activar|encender|habilitar|actualizar|ativar|atualizar|turn\s+on|switch\s+on|enable|update|activer|attivare|aggiornare)`));

/** "Upload your receipt in the app", "Bitte lade deinen Beleg hoch": what a company card wants for its books. */
const HAND_IT_IN = anyOf(
  w(String.raw`upload|add|attach|submit|send|snap|scan|take|provide|forward|share|reply\s+with|lade(?:n)?|hochladen|hinzuf[üu]gen|f[üu]ge|anh[äa]ngen|scanne\p{L}*|fotografier\p{L}*|reiche\p{L}*|einreichen|ajoute[rz]?|t[ée]l[ée]charge[rz]?|envoye[rz]|joi(?:gnez|ndre)|photographie[rz]?|a[ñn]ad[ei]\p{L}*|sub(?:e|ir|a)|adjunt\p{L}*|env[íi][ae]\p{L}*|agreg\p{L}*|escane\p{L}*`),
  w(String.raw`adicion\p{L}*|envi\p{L}*|anex\p{L}*|carreg\p{L}*|carica\p{L}*|aggiung\p{L}*|allega\p{L}*|invia\p{L}*|scansion\p{L}*|voeg|toevoegen|stuur|maak|dodaj\p{L}*|prze[śs]lij|za[łl][ąa]cz|wy[śs]lij|zeskanuj|ladda|l[äa]gg|skicka|bifoga|fota|last|legg|vedlegg|l[æa]g|upload\p{L}*|tilf[øo]j|lis[äa][äa]|lataa|l[äa]het[äa]|nahrajte|p[řr]ilo[žz]te|p[řr]idejte|y[üu]kle\p{L}*|ekle\p{L}*|g[öo]nder\p{L}*`),
  w(String.raw`adaug[ăa]\p{L}*|[îi]ncarc[ăa]\p{L}*|trimite\p{L}*|t[öo]ltsd|csatol\p{L}*|k[üu]ld\p{L}*|загрузите|добавьте|прикрепите|отправьте|завантажте|додайте|прикріпіть|надішліть|unggah|tambahkan|kirim\p{L}*|muat\s+naik|t[ảa]i|th[êe]m|g[ửu]i`),
  String.raw`(?<![\u0620-\u064a])(?:[اأ]رفع|[اأ]ضف|[اأ]رفق|حم[ّ]?ل|صو[ّ]?ر|[اأ]رسل)(?![\u0620-\u064a])|上传|上傳|提交|アップロード|업로드|첨부`,
);
/** Under what circumstances, in the middle of a sentence as well: "Para verilmediyse …" holds its condition in the verb. */
const IN_CASE = anyOf(
  w(String.raw`in\s+case|if|where|when|should|unless|en\s+caso\s+de|si|caso|em\s+caso\s+de|se|in\s+caso|qualora|sollte\p{L}*|falls|wenn|im\s+falle?|au\s+cas\s+o[ùu]|als|indien|je[śs]li|je[żz]eli|w\s+przypadku|pokud|jestli\p{L}*|v\s+p[řr][íi]pad[ěe]|ak|v\s+pr[íi]pade|ha|amennyiben|dac[ăa]|[îi]n\s+caz\p{L}*|om|ifall|hvis|dersom|jos|mik[äa]li|ako|u\s+slu[čc]aju|[čc]e|jika|bila|apabila|sekiranya|kalau|n[ếe]u|trong\s+tr[ưu][ờo]ng\s+h[ợo]p|kung|sakaling|ikiwa|kama|iwapo`),
  w(String.raw`если|в\s+случае|якщо|у\s+разі|ако|в\s+случай|у\s+случају|егер|агар|agar|[əe]g[əe]r|αν|εάν|εαν|σε\s+περίπτωση|(?:verilme|alama|alma|[çc][ıi]kma|[öo]denme|alına?ma)(?:di|m[ıi][şs]|d[ıi])\p{L}*(?:se|sa)\p{L}*|\p{L}*(?:ma|me)d[ıi]ysa\p{L}*`),
  String.raw`[إا]ذا|(?<![\u0620-\u064a])(?:لو|في\s+حال(?:[ةه])?)(?![\u0620-\u064a])|اگر|در\s+صورت|אם|במידה|यदि|अगर|यदि|যদি|หาก|ถ้า|กรณี|如|若|场合|場合|もし|경우|만약|თუ|եթե`,
);
/** Bank notes, as a cash machine holds them. */
const NOTES = anyOf(
  w(String.raw`cash|money|amount|(?:bank\s?)?notes|dinero|efectivo|billetes|plata|dinheiro|c[ée]dulas|notas|valor|argent|billets|esp[èe]ces|\p{L}*geld|scheine|contant[ei]|denaro|banconote|biljetten|got[óo]wk\p{L}*|pieni[ęe]dz\p{L}*|banknot\p{L}*|hotovos[tť]\p{L}*|pen[íi]ze|peniaze|bankovk\p{L}*|para\p{L}*|nakit\p{L}*|деньги|денег|наличн\p{L}*|купюр\p{L}*|гроші|готівк\p{L}*|кошт\p{L}*|пари(?:те)?|сума(?:та)?|банкноти(?:те)?`),
  w(String.raw`novac\p{L}*|gotovin\p{L}*|новац\p{L}*|готовин\p{L}*|bani\p{L}*|numerar\p{L}*|bancnote\p{L}*|k[ée]szp[ée]nz\p{L}*|p[ée]nz\p{L}*|χρ[ήη]ματα|μετρητ[άα]|χαρτονομίσματα|pengar\p{L}*|kontanter\p{L}*|sedlar\p{L}*|penger|sedler\p{L}*|penge\p{L}*|rah[ao]\p{L}*|k[äa]tei\p{L}*|setel\p{L}*|uang|tunai|wang|dana|ti[ềe]n(?:\s+m[ặa]t)?|pera|pesa|fedha|pul\p{L}*|na[ğg]d\p{L}*|naqd\p{L}*|ақша\p{L}*`),
  String.raw`نقود|نقد|(?<![\u0620-\u064a])(?:ال)?(?:مبلغ|كاش|فلوس|أموال)|وجه|پول|رقم|کیش|כסף|מזומן|पैसे|नकद|राशि|कैश|টাকা|নগদ|ক্যাশ|เงิน|现金|現金|[钞鈔]|紙幣|お金|현금|돈이|თანხ|ფულ|կանխիկ|գումար`,
);
/** "is not dispensed", "no entregó", "n'ont pas été délivrés", "عدم صرف": it stayed in the machine. */
const STAYED_INSIDE = anyOf(
  w(String.raw`(?:not|never|did\s?n['’]?t|was\s?n['’]?t|were\s?n['’]?t|is\s?n['’]?t|has\s?n['’]?t|have\s?n['’]?t)\s+(?:\p{L}+\s+){0,3}?(?:dispens\p{L}*|receiv\p{L}*|deliver\p{L}*|c[oa]me\s+out|given|get|got|gotten|collect\p{L}*|paid\s+out)|no\s+(?:cash|money|notes)\s+(?:\p{L}+\s+){0,3}(?:dispens\p{L}*|receiv\p{L}*|came\s+out)|non-?dispens\p{L}*`),
  w(String.raw`no\s+(?:\p{L}+\s+){0,4}?(?:entreg\p{L}*|dispens\p{L}*|recib\p{L}*|sali[óeod]\p{L}*|retir\p{L}*|obtuv\p{L}*)|n[ãa]o\s+(?:\p{L}+\s+){0,4}?(?:liberad\p{L}*|dispensad\p{L}*|entreg\p{L}*|sa[íi]\p{L}*|receb\p{L}*)|n(?:e\s|['’])\s?(?:\p{L}+\s+){0,3}?pas\s+(?:\p{L}+\s+){0,2}?(?:d[ée]livr\p{L}*|distribu\p{L}*|remis\p{L}*|sorti\p{L}*|re[çc]u\p{L}*|donn\p{L}*)`),
  w(String.raw`(?:kein\p{L}*|nicht)(?!\p{L})[^.!?\n]*?(?:ausgegeben|ausgezahlt|erhalten|bekommen|ausgeworfen|entnommen)|non\s+(?:\p{L}+\s+){0,3}?(?:erogat\p{L}*|ricevut\p{L}*|consegnat\p{L}*|uscit\p{L}*|prelevat\p{L}*)|(?:geen|niet)(?!\p{L})[^.!?\n]*?(?:uitgegeven|uitbetaald|ontvangen|gekregen|verstrekt)`),
  w(String.raw`nie\s+(?:\p{L}+\s+){0,3}?(?:wyda[łln]\p{L}*|wyp[łl]ac\p{L}*|otrzyma\p{L}*|wydano)|(?:nevyd[aá]\p{L}*|neobdr[žz]\p{L}*|nedost\p{L}*|nevyplat\p{L}*)|(?:neby[lť]\p{L}*|neboli?)\s+(?:\p{L}+\s+){0,2}?vyd\p{L}*|(?:verilme|alama|alma|[çc][ıi]kma|[öo]denme)\p{L}*|(?:не|ne)\s+(?:\p{L}+\s+){0,3}?(?:выда\p{L}*|получ\p{L}*|вышл\p{L}*|вида\p{L}*|отрим\p{L}*|вийшл\p{L}*|изда\p{L}*|излез\p{L}*|исплаћ\p{L}*)`),
  w(String.raw`ni(?:je|su|ste|so)\s+(?:\p{L}+\s+){0,3}?(?:ispla\p{L}*|izda\p{L}*|iza[šs]\p{L}*|dobil\p{L}*|primil\p{L}*|prejel\p{L}*)|није\s+(?:\p{L}+\s+){0,2}?\p{L}+|nu\s+(?:\p{L}+\s+){0,4}?(?:eliber\p{L}*|primit\p{L}*|distrib\p{L}*|ie[șs]i\p{L}*)|nem\s+(?:\p{L}+\s+){0,3}?(?:ad\p{L}*|kap\p{L}*|j[öo]tt\p{L}*|kiad\p{L}*)|δεν\s+(?:\p{L}+\s+){0,2}?(?:δ[όο]θηκ\p{L}*|εκδ[όο]θηκ\p{L}*|παραλ[άα]β\p{L}*|βγ[ήη]κ\p{L}*|λ[άα]β\p{L}*)`),
  w(String.raw`(?:inte|ikke)(?!\p{L})[^.!?\n]*?(?:matat\p{L}*|ut|utbetal\p{L}*|udbetal\p{L}*|f[åa]tt|f[åa]et|fick|fik|mottat\p{L}*|modtag\p{L}*|udleveret|utlevert)|ei\s+(?:\p{L}+\s+){0,3}?(?:tullut|annettu|saanut|saatu)|et(?:te)?\s+(?:\p{L}+\s+){0,2}?saa\p{L}+|tidak\s+(?:\p{L}+\s+){0,2}?(?:keluar|diterima|dikeluarkan)|kh[ôo]ng\s+(?:\p{L}+\s+){0,3}?(?:ra|nh[ậa]n|chi|tr[ảa])|hindi\s+(?:\p{L}+\s+){0,3}?(?:lumabas|natanggap|nakuha|naibigay|na-?dispense)`),
  w(String.raw`(?:haiku|haija|hazija|hazikut|hukupat|hukupoke|hujapat)\p{L}*|(?:berilma|olma|chiqma|берілме|алма|шықпа)\p{L}*|[çc][ıi]xmad\p{L}*|veril?m[əe]\p{L}*`),
  String.raw`(?:عدم|لم)\s+(?:يتم\s+|تتم\s+)?(?:ال)?(?:صرف|[إا]?ستلام|خروج|تستلم|يخرج|تخرج|يصرف|تصرف|ت?حصل)|(?:پرداخت|دریافت|خارج)\s*(?:ن|عدم)|نہیں\s+(?:نکل|مل)|לא\s+(?:יצא|התקבל|קיבלת|נמסר|סופק|הונפק|יצאו|התקבלו)|(?:नहीं|न)\s+(?:निकल|मिल|प्राप्त)|(?:না|নি)\s+(?:পে|বের|হ)|(?:পে|বের)\S*\s+না|ไม่(?:ออก|ได้รับ|จ่าย)|未(?:能)?(?:吐|出|取|收|领|領)|没有?(?:出|收|取|吐)|(?:出|受け取)\S{0,6}(?:ない|なかった|ません)|(?:나오|받|인출되)지\s*(?:않|못)|(?:არ|ვერ)\s+\S*(?:გაცემ|მიიღ|მიგიღ)|(?:չի|չեք)\s+(?:տրամադր|ստաց)`,
);
/** "If the cash was not dispensed, the amount will be returned within 48 hours": what the bank does then, beneath cash that was taken out. */
const keptItsCash = (sentence: string): boolean => IN_CASE.test(sentence) && NOTES.test(sentence) && STAYED_INSIDE.test(sentence);
/** "It can take a day until this credit is shown here": how fast the list in the app is. In the account or the balance, it has yet to arrive. */
const SLOW_TO_SHOW = /^\s*(?:(?:this|the|your|it)\s+)?(?:credit|payment|transaction|debit|transfer|purchase|deposit|it)?\s*(?:may|can|could|might)\s+take\s+(?:up\s+to\s+)?(?:\p{Nd}{1,2}|a\s+few|an?|some)\s+(?:hours?|hrs?|minutes?|mins?)\s+to\s+(?:show|appear|update|be\s+(?:shown|displayed|visible))(?:\s+up)?(?:\s+(?:here|in\s+(?:the|your)\s+(?:app|feed|activity|transactions|history)))?\s*[.!]?\s*$/iu;

/** "Our branches will be closed on 1 January", "Calls may be recorded", "Member FDIC". */
const THE_BANK_ITSELF = anyOf(
  w(String.raw`(?:branch(?:es)?|offices?|filialen?|agences?|oficinas?|sucursal(?:es)?|ag[êe]ncias?|filiali|sportelli|kantoren|oddzia[łl]y?|plac[óo]wki|[şs]ube\p{L}*|отделени[ея]|офисы?|відділення|клонов\p{L}*|poslovnic\p{L}*|ekspozitur\p{L}*|kontor\p{L}*|pobo[čc]k\p{L}*|fi[óo]k\p{L}*|sucursale\p{L}*|υποκαταστ[ήη]ματ\p{L}*|(?:kantor\s+)?cabang|cawangan|chi\s+nh[áa]nh)(?!\p{L})[^.!?\n]*(?<!\p{L})(?:closed|open|geschlossen|ge[öo]ffnet|ferm[ée]\p{L}*|ouvert\p{L}*|cerrad\p{L}*|abiert\p{L}*|fechad\p{L}*|abert\p{L}*|chius\p{L}*|apert\p{L}*|gesloten|nieczynn\p{L}*|zamkni[ęe]t\p{L}*|kapal[ıi]\p{L}*|закрыт\p{L}*|не\s+работают|зачинен\p{L}*|затворен\p{L}*|zatvoren\p{L}*|st[äa]ng\p{L}*|lukket|suljet\p{L}*|zav[řr]en\p{L}*|z[áa]rva|[îi]nchis\p{L}*|κλειστ\p{L}+|tutup|ditutup|[đd][óo]ng\s+c[ửu]a)`),
  w(String.raw`(?:calls|conversations)\s+(?:may|will|are)\s+(?:be\s+)?(?:recorded|monitored)|(?:bank|public)\s+holidays?|member\s+fdic|equal\s+housing\s+lender`),
  String.raw`(?:فروع|סניפ|สาขา|分行|网点|網點|支店|영업점|지점)[^.!?。\n]*(?:مغلق|سגור|סגור|ปิด|休息|关闭|關閉|休業|휴무)`,
);

/** "무료수신거부 080-000-0000": the number that ends such texts. */
const NO_MORE_OF_THESE = /^\s*[\[(]?\s*(?:무료\s*)?(?:수신\s*거부|거부)\s*[:)]?\s*[\d-]{7,14}\s*[\])]?\s*$/u;

/** "Not accepted: wrong PIN", "Declined. This is an automated message": the outcome beside the small print. */
const SAYS_IT_FAILED = /(?<!\p{L})(?:declin|fail|reject|unsuccess|incorrect|wrong|invalid|expired|rechaz|recus|refus|abgelehnt|odrzuc|отклон|відхил)|رفض|مرفوض|فشل|失败|失敗|拒绝|拒絕|거절|실패|ปฏิเสธ|ไม่สำเร็จ/iu;
/** A sum told above: a day, an hour and the digits of a card are none. */
const NO_SUM = /\p{Nd}{1,4}[./-]\p{Nd}{1,2}[./-]\p{Nd}{2,4}|\p{Nd}{1,2}:\p{Nd}{2}(?::\p{Nd}{2})?|(?<!\p{Nd})[*•xX.]+\s?\p{Nd}{2,}|\p{Nd}{5,}/gu;
/** "Credit Card ending 2211": no sum either. */
const ITS_DIGITS = /(?:(?<!\p{L})(?:ending|ends|cards?|a\/c|acct|account|number|no\.?|in|with)|رقم|بطاق\p{L}*|حساب\p{L}*|بـ?)[\s:.]*\p{Nd}{4}(?!\p{Nd}|[.,]\p{Nd})/giu;
const tellsASum = (above: string): boolean => OWN_FIGURE.test(above.replace(NO_SUM, ' ').replace(ITS_DIGITS, ' '));
/** "Total Amt Due AED 100.00": the message is the statement itself, and its day is no small print. */
const OWED = /(?<!\p{L})(?:due|minimum|outstanding)(?!\p{L})|مستحق|الحد\s+ال[أا]دنى/iu;

/** Is there anything behind the first figure that could be a sentence of its own? */
export const NEXT_SENTENCE = /(?:[.!?؟;؛।۔։]["'»”)\]]*\s+|[。！？]\s*|\n\s*)\S|[)\d]\.\p{Lu}\p{Ll}+\s|\s(?:(?:무료)?수신거부|คุณได้รับ|แบ่งชำระ|แบ่งจ่าย|ยอดจริง|ผ่อน)/u;
/** Where a sentence ends in the scripts that have a stop of their own, or, like Thai, only a space. */
export const NOTE_BORDERS = /(?<=[।۔։])(?=\s|$)|(?<=[。！？])|(?<=[)\d]\.)(?=\p{Lu}\p{Ll}+\s)|(?=\s(?:(?:무료)?수신거부|คุณได้รับ|แบ่งชำระ|แบ่งจ่าย|ยอดจริง|ผ่อน))/u;

/** "Questions?", "¿Dudas?", "Besoin d'aide ?": the bank's help line, which the next sentence names. */
const HELP_ASKED = anyOf(
  w(String.raw`questions?|queries|enquir(?:y|ies)|need\s+(?:any\s+|more\s+|some\s+)?(?:help|assistance|support|info(?:rmation)?)|dudas?|preguntas?|consultas?|necesitas?\s+(?:m[áa]s\s+)?(?:ayuda|info(?:rmaci[óo]n)?)|d[úu]vidas?|precisa(?:ndo)?\s+de\s+(?:ajuda|suporte)|perguntas?|besoin\s+d['’]\s?(?:aide|assistance)`),
  w(String.raw`fragen|hilfe|vragen|hulp|domande|dubbi|(?:bisogno\s+di|serve)\s+(?:aiuto|assistenza|supporto)|fr[åa]gor|hj[äa]lp|sp[øo]rgsm[åa]l|sp[øo]rsm[åa]l|hj[æe]lp|kysytt[äa]v[äa][äa]|kysymyksi[äa]|apua|pytani[ae]|pomocy|dotazy?|ot[áa]zk[ayu]|pomoc|k[ée]rd[ée]s\p{L}*|seg[íi]ts[ée]g\p{L}*|[îi]ntreb[ăa]r[ie]|ajutor`),
  w(String.raw`pitanj[ae]|pomo[ćc]|vpra[šs]anj[ae]|питањ[ае]|прашањ[ае]|помош|помоћ|въпрос\p{L}*|помощ\p{L}?|вопрос\p{L}*|(?:за)?питання|допомог\p{L}+|сұрақ\p{L}*|көмек|soru\p{L}*|yard[ıi]m\p{L}*|sual\p{L}*|k[öo]m[əe]k|savol\p{L}*|yordam|bantuan|pertanyaan|soalan|h[ỗo]\s+tr[ợo]|tr[ợo]\s+gi[úu]p|th[ắa]c\s+m[ắa]c|tanong|tulong|ma?swali|msaada`),
  String.raw`استفسار|سؤال|[أا]سئلة|مساعد[ةه]|سوال|کمک|راهنمایی|مدد|שאלות|שאלה|עזרה|सवाल|प्रश्न|मदद|সাহায্য|প্রশ্ন|জিজ্ঞাসা|உதவி|సహాయం|สงสัย|สอบถาม|ช่วยเหลือ|疑[问問]|[问問][题題]|[帮幫]助|協助|ご不明|お困り|문의|궁금|도움`,
);
/** "Need cash?", "Precisa de dinheiro?", "Нужны деньги?": the bank's own offer of a loan opens with it, whatever sum comes behind. */
const MONEY_WANTED = anyOf(
  w(String.raw`(?:need|want|short\s+of|looking\s+for)\s+(?:(?:some|extra|more|quick|instant|fast|a|an|your)\s+)*(?:cash|money|funds|loan|credit)|necesitas?\s+(?:(?:m[áa]s|un|una)\s+)?(?:dinero|efectivo|plata|liquidez|pr[ée]stamo|cr[ée]dito)|precisa(?:ndo)?\s+de\s+(?:(?:mais|um)\s+)?(?:dinheiro|grana|empr[ée]stimo|cr[ée]dito)|besoin\s+(?:d['’]\s?(?:argent|un\s+(?:pr[êe]t|cr[ée]dit))|de\s+(?:liquidit[ée]s?|cash|tr[ée]sorerie))`),
  w(String.raw`(?:geld|bargeld|kredit)\s+(?:n[öo]tig|ben[öo]tigt|gebraucht)|brauch(?:en\s+sie|st\s+du)\s+(?:geld|bargeld|einen\s+kredit)|geld\s+nodig|lening\s+nodig|(?:bisogno\s+di|serv(?:e|ono))\s+(?:(?:un|dei)\s+)?(?:soldi|contanti|liquidit[àa]|prestito)|beh[öo]ver\s+du\s+(?:pengar|l[åa]na)|(?:brug\s+for|trenger\s+du)\s+(?:penge|penger|[åa]\s+l[åa]ne)|tarvitsetko\s+(?:rahaa|lainaa)`),
  w(String.raw`potrzebujesz\s+(?:got[óo]wki|pieni[ęe]dzy|po[żz]yczki|kredytu)|pot[řr]ebujete\s+(?:pen[íi]ze|p[ůu]j[čc]ku|peniaze|p[ôo][žz]i[čc]ku)|p[ée]nzre\s+van\s+sz[üu]ks[ée]ge|(?:ai|ave[țt]i)\s+nevoie\s+de\s+(?:bani|un\s+credit)|нужн[ыоа]\s+(?:деньги|наличные|кредит)|нужен\s+кредит|потрібн[іоа]\s+(?:гроші|готівка|кредит)|трябват\s+(?:ви\s+)?пари|(?:trebate|treba\s+vam)\s+(?:novac|gotovin\p{L}+|kredit)`),
  w(String.raw`(?:nakit|para|kredi)\p{L}*\s+(?:m[ıi]\s+)?(?:laz[ıi]m|ihtiyac\p{L}*)(?:\s+m[ıi]\s+var)?|pul\s+(?:laz[ıi]md[ıi]r|kerakmi)|kredit\s+(?:laz[ıi]md[ıi]r|kerakmi)|ақша\s+керек(?:\s+пе)?|butuh\s+(?:dana|uang|pinjaman)(?:\s+(?:cepat|tunai))?|perlu(?:kan)?\s+(?:wang|duit|pinjaman|tunai)|c[ầa]n\s+(?:ti[ềe]n|vay)(?:\s+\p{L}+)?|kailangan\s+(?:mo\s+)?(?:ba\s+)?ng\s+(?:pera|cash|extra)|unahitaji\s+(?:pesa|mkopo)`),
  String.raw`(?:تحتاج|محتاج|بحاجة|تبحث)\s+(?:إلى\s+|الى\s+|لـ?\s?|عن\s+)?(?:سيول[ةه]|تمويل|فلوس|سلف[ةه]|قرض|كاش|نقد)|צריכ(?:ים|ה)?\s+(?:כסף|הלוואה)|(?:पैसों?|पैसे|लोन|कैश)\s+(?:की\s+ज़?रूरत|चाहिए)|(?:টাকার?|লোন|ঋণ)\s+(?:দরকার|প্রয়োজন|লাগবে)|(?:پیسوں|رقم|قرض)\s+(?:کی\s+ضرورت|چاہیے)|ต้องการเงิน|需要(?:用)?[钱錢]|缺[钱錢]|急用[钱錢]|お金が必要|급전|돈이\s?필요`,
);
const A_QUESTION = /^[^\n]{2,70}[?？؟]\s*$/u;
/** The sentence just above, when it is one of those two questions: what follows is its answer. */
const lastSentence = (above: string): string => /[^.!?？؟\n]*[?？؟]\s*$/u.exec(above)?.[0].trim() ?? '';

/** One sentence of its own beneath the payment told `above` that says nothing about it. */
export function isStandingNote(sentence: string, above: string): boolean {
  if (!/\p{L}/u.test(sentence) || A_LINK.test(sentence)) return false;
  if (NO_MORE_OF_THESE.test(sentence)) return true;
  if (A_QUESTION.test(sentence.trim())) { if ((HELP_ASKED.test(sentence) || MONEY_WANTED.test(sentence)) && !NO_NOTE.test(sentence) && !OWN_FIGURE.test(sentence)) return true; }
  else {
    const asked = lastSentence(above);
    if (asked && sentence.length <= 160 && !NO_NOTE.test(sentence) && !NO_NOTE.test(asked) && !IF_FIRST.test(sentence) && (MONEY_WANTED.test(asked) || (HELP_ASKED.test(asked) && !/\p{Sc}/u.test(sentence)))) return true;
  }
  if (POINTS.test(sentence)) {
    const rest = sentence.replace(POINTS, ' ');
    if (!OWN_FIGURE.test(rest)) return !TELLS_THE_PAYMENT.test(rest) && !NO_NOTE.test(rest);
  }
  if (THIS_PERIOD.test(sentence) && WAS_SPENT.test(sentence)) return tellsASum(above) && !NO_NOTE.test(sentence);
  const plain = sentence.replace(HOURS, ' ');
  if (!OWN_FIGURE.test(plain) && (keptItsCash(plain) || SLOW_TO_SHOW.test(plain) || (A_RECEIPT.test(plain) && HAND_IT_IN.test(plain) && !NO_NOTE.test(plain.replace(A_RECEIPT, ' '))))) return true;
  if (IF_FIRST.test(sentence)) return false;
  if (IN_PARTS.test(plain)) return !NO_NOTE.test(plain) && (!OWN_FIGURE.test(plain) || /[满滿]\s?[\p{Nd},.]+\s?元/u.test(plain));
  if (OWN_FIGURE.test(plain)) return false;
  if (SECRET.test(plain) && KEEP_IT.test(plain) && GIVE_AWAY.test(plain)) return !THIS_CODE.test(plain) && !SAYS_IT_FAILED.test(plain);
  if (BEWARE.test(plain)) return !THIS_ONE.test(plain);
  if (A_RECEIPT.test(plain) && BY_MAIL.test(plain)) return !NO_NOTE.test(plain.replace(A_RECEIPT, ' '));
  if (NO_NOTE.test(plain)) return false;
  return AUTOMATIC.test(plain) || THE_BANK_ITSELF.test(plain) || (PAPER.test(plain) && IS_LISTED.test(plain)) || (CLOSING_DAY.test(plain) && tellsASum(above) && !OWED.test(above)) || MAY_DIFFER.test(plain) ||
    (MANY.test(sentence) && LATER.test(plain)) || YOU_CAN_SET.test(plain) || FOR_NEXT_TIME.test(plain);
}

/** "Reply", "answer", "odpověz": the bank waits for a word from the reader. */
export const ANSWER = String.raw`(?:reply|respond|answer|text|vastaa|svar[a]?|antwort\p{L}*|antwoord|r[ée]pond\p{L}*|respond\p{L}*|contest\p{L}*|rispond\p{L}*|odpowiedz\p{L}*|odpisz|odpov[ěe]\p{L}*|odpoved\p{L}*|v[áa]laszol\p{L}*|r[ăa]spund\p{L}*|yan[ıi]tla\p{L}*|ответ\p{L}*|відпов\p{L}*|отговор\p{L}*|одговор\p{L}*|odgovor\p{L}*|απαντ\p{L}*|vasta(?!\p{L})|atbildiet|atsakykite|balas\p{L}*|trả\s+lời|soạn|jibu|tumagon|sumagot)`;

/** "If this was not you", "Nicht Sie?", "¿No fuiste tú?", "如非本人": the line a fake alert puts before the number it wants called. */
export const NOT_YOU = new RegExp([
  String.raw`(?<!\p{L})(?:(?:si\s+)?ce\s+n['’]?\s?(?:est|était|etait)\s+pas\s+vous|pas\s+vous\s*\?|n['’]?(?:êtes|etes)\s+pas\s+[àa]\s+l['’]?origine|nicht\s+(?:sie|du)\s*\?|(?:waren|warst)\s+(?:sie|du)\s+(?:das|es)?\s*nicht|no\s+(?:fuiste|has\s+sido|fue\s+usted|es\s+usted|eres\s+t[úu]|ha\s+sido|(?:la\s+|lo\s+)?reconoce\p{L}*)|n[ãa]o\s+(?:foi\s+voc[êe]|reconhece\p{L}*)|non\s+(?:sei\s+(?:stat\p{L}|tu)|[èe]['’]?\s+stat\p{L}|eri|riconosc\p{L}+)|niet\s+(?:jij|u)\s*\?|(?:was|bent)\s+(?:u|jij|je)\s+(?:dit|dat)\s+niet)`,
  String.raw`(?<!\p{L})(?:to\s+nie\s+(?:ty|pan)|nie\s+(?:ty|rozpozna\p{L}+)|nejste\s+to\s+vy|(?:nebyl|neprov[áa]d)\p{L}*\s+jste|nem\s+(?:ön|te)|nu\s+(?:ai|a[țt]i|recunoa\p{L}+)|(?:это\s+)?не\s+вы|не\s+соверша\p{L}+|це\s+не\s+ви|siz\s+değil\p{L}*|size\s+ait\s+değil\p{L}*|var\s+det\s+(?:ikke|inte)\s+(?:deg|dig|du)|(?:ikke|inte)\s+(?:deg|dig|du)\s*\?|bukan\s+(?:anda|kamu)|không\s+phải\s+(?:bạn|quý))(?!\p{L})`,
  String.raw`(?<!\p{L})(?:nicht\s+von\s+(?:ihnen|dir)|etkö\s+(?:se\s+ollut\s+)?sinä|et(?:te)?\s+(?:sinä|te)\s+(?:tehnyt|ollut)|δεν\s+(?:ήσασταν|είστε|ήσουν|το\s+κάνατε)\s+εσ\p{L}+|siz\s+(?:degil|deyil)\p{L}*|khong\s+phai\s+(?:ban|quy)|hindi\s+(?:ikaw|ba\s+ikaw)|nem\s+[öo]n\s+volt|nu\s+(?:e[șs]ti|sunte[țt]i)\s+(?:tu|dvs)|не\s+(?:сте|бяхте)\s+вие|ni(?:ste|si)\s+(?:to\s+)?(?:vi|ti)|neboli\s+ste\s+to\s+vy|ei\s+olnud\s+teie|tas\s+nebij\p{L}+\s+jūs|ne\s+jūs|сіз\s+емес|si\s+wewe|не\s+ви)(?!\p{L})`,
  // "Stämmer det inte? Spärra kortet i appen", "Stimmt das nicht?", "¿No es correcto?"
  String.raw`(?<!\p{L})(?:st[äa]mmer\s+(?:det|detta|n[åa]got)\s+inte|(?:stemmer|passer)\s+(?:det|dette|noget)\s+ikke|k[äa]nner\s+du\s+inte\s+igen|(?:kjenner|kender)\s+du\s+ikke|(?:gjenkjenner|genkender)\s+du\s+ikke|stimmt\s+(?:das|etwas)\s+nicht|erkennst\s+du\s+(?:das|sie)?\s*nicht|erkennen\s+sie\s+(?:das|sie|diese\s+\p{L}+)?\s*nicht|klopt\s+(?:dit|er\s+iets|dat)\s+niet|herken\s+(?:je|u|jij)\s+(?:dit|deze\s+\p{L}+)?\s*niet|etk[öo]\s+tunnista|eik[öo]\s+(?:t[äa]m[äa]|t[äa]sm[äa][äa])|kannast\s+(?:þú|þu)\s+ekki|er\s+þetta\s+ekki\s+rétt|varst\s+þú\s+ekki)(?!\p{L})`,
  // South Asia, Africa and their neighbours: "अगर यह आपने नहीं किया", "আপনি না করে থাকলে", "እርስዎ ካልሆኑ".
  String.raw`(?:अगर|यदि)\s+(?:यह|ये|इसे)?\s*(?:लेनदेन\s+|भुगतान\s+)?(?:आपने|आप)\s+(?:यह\s+|ये\s+)?(?:[\p{L}\p{M}]+\s+)?न(?:हीं)?(?![\p{L}\p{M}])|(?:के(?:ला|ले|ली)|आपण|तुम्ही)\s+(?:[\p{L}\p{M}]+\s+)?नसल्यास|नगरेको\s+भए|नगर्नुभएको\s+भए|(?:आपनि|আপনি)\s+(?:এটি\s+|এই\s+)?না\s+(?:করে|হয়ে)\s+থাকলে|আপনি\s+না\s+হলে`,
  String.raw`(?:செய்யவில்லை|நீங்கள்\s+இல்லை|அல்ல)\s*(?:என்றால்|எனில்)|நீங்கள்\s+செய்யாவிட்டால்|නොකළේ\s+නම්|ඔබ\s+නොවේ\s+නම්|చేయకపోతే|మీరు\s+కాకపోతే|ಮಾಡದಿದ್ದರೆ|നിങ്ങളല്ലെങ്കിൽ|ചെയ്തിട്ടില്ലെങ്കിൽ|ન\s+કર્યું\s+હોય|ਨਹੀਂ\s+ਕੀਤਾ|اگر\s+(?:یہ\s+)?آپ\s+نے\s+(?:یہ\s+)?نہیں`,
  String.raw`እርስዎ\s+ካልሆኑ|ካላደረጉት|(?<!\p{L})(?:haddii\s+aanad|haddii\s+aad\s+aadan|niba\s+atari\s+wowe|raha\s+tsy\s+ianao|nie\s+jy\s+nie|kung\s+hindi\s+(?:ikaw|mo)|si\s+se\s+pa\s+ou|n[ëe]se\s+nuk\s+(?:jeni|e\s+keni)|kama\s+si\s+wewe|se\s+ita\s+la\s+halo)(?!\p{L})|ບໍ່ແມ່ນທ່ານ|(?:បើ)?មិនមែន(?:ជា)?អ្នក|သင်\s?မဟုတ်`,
  String.raw`لست\s+[أا]نت|لم\s+تكن\s+[أا]نت|شما\s+نبودید|شما\s+نیستید|(?<!\p{L})לא\s+(?:אתה|את|ביצעת\p{L}*)(?!\p{L})|თქვენ\s+არ|դուք\s+չեք`,
  String.raw`ไม่ใช่คุณ|ไม่ได้(?:ทำ|เป็น)|لم\s+تقم|(?:[إا]ذا|[إا]ن)\s+لم|如非本人|非本人|本人(?:で|では)な|心当たり|본인(?:이)?\s?아(?:니|닐|닌)`,
].join('|'), 'iu');
const NOT_YOU_IN_ENGLISH = /(?<!\p{L})(?:(?:was|is)\s*n['’]?o?t\s+(?:you|yours|(?:done|made|authori[sz]ed|initiated)\s+by\s+you)|not\s+(?:you|u|yours|(?:done|made|authori[sz]ed|initiated)\s+by\s+(?:you|u))|(?:did|do|have)\s*n['’]?o?t\s+(?:you\s+)?(?:make|made|do|done|authori[sz]ed?|initiated?|recogni[sz]ed?|expect(?:ed)?|perform(?:ed)?|request(?:ed)?))(?!\p{L})/iu;
/** Arabic says "if … not" of many things: only "you did not do it", "it was not you". */
const NOT_YOU_IN_ARABIC = /(?<![\u0620-\u064a])(?:لم\s+(?:تقم|تقومي?|تقوموا)\s+ب(?:هذه|هذا|[إا]جراء|تنفيذ|عمل|العملي|المعامل|الحوال)|لم\s+تكن\s+(?:هذه\s+)?(?:[أا]نت|صاحب|من\s+(?:قام|أجرى|نفذ))|لست\s+[أا]نت|لم\s+(?:تنفذ|تجرِ?|تجري|تطلب)\s+(?:هذه\s+|هذا\s+)?(?:ال)?(?:عملي|معامل|حوال|تحويل)|(?:مش|مو|مهو|ماهو)\s+[أا]نت|لا\s+(?:تعرف|تتعرف\s+على)\s+(?:هذه|هذا|العملي|المعامل))/u;
const ARABIC_CONDITION = /(?:[إا]ذا|[إا]ن)\s+لم/gu;
const DECIDES_IT = /(?<!\p{L})(?:approve|confirm|accept|decline|reject|otp|code|pin)(?!\p{L})/iu;
/**
 * "If you don't recognise this, freeze your card in the app.", "Not you? Call …", "إذا لم تقم بهذه العملية اتصل على …": a line for
 * somebody who did not do it. How the payment stands does not depend on it, unless the bank waits for an answer.
 */
export function tellsWhomToCall(sentence: string): boolean {
  const found = NOT_YOU_IN_ENGLISH.exec(sentence) ?? NOT_YOU_IN_ARABIC.exec(sentence) ?? NOT_YOU.exec(sentence.replace(ARABIC_CONDITION, (words) => ' '.repeat(words.length)));
  return !!found && (/[?？؟]\s*$/u.test(sentence) || IF_FIRST.test(sentence) || !/\p{L}/u.test(sentence.slice(0, found.index))) && !DECIDES_IT.test(sentence) && !new RegExp(ANSWER, 'iu').test(sentence);
}
