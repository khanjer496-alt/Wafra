/**
 * The sentences of an alert that tell another story than the payment before them: "Cashback akan masuk besok", "Your next bill is
 * due on 15/10", "Eine zweite Zahlung wurde abgelehnt", "The money will be credited shortly". Banks and wallets add such a line to
 * a finished payment, and its words ("will", "failed", "due", "win") would hold that payment back.
 *
 * Only a sentence behind one with a figure is looked at, and only one whose subject is named here. A sentence about the payment
 * itself ("It was declined", "This payment is pending") is never one of them.
 */
import { withoutGeneralNotes } from '@/lib/stated-outcome';
import { countsOfALimit, NOT_YOU, SENTENCE_ENDS, withoutAdvice } from '@/lib/world-alert-doubt';

const any = (...parts: string[]): RegExp => new RegExp(parts.join('|'), 'iu');
const word = (parts: string): string => String.raw`(?<!\p{L})(?:${parts})(?!\p{L})`;

/** Points, cashback, coupons, offers. */
const REWARD = any(
  word(String.raw`cash\s?back\p{L}*|points?|bonus(?:es)?|rewards?|coupons?|vouchers?|miles|scratch|prizes?|puntos|premios?|cup[óo]n\p{L}*|descuentos?|pontos|milhas|cupo[mn]s?|descontos?|punti|premi|sconti?|remises?|r[ée]ductions?|bons?\s+d['’]achat`),
  word(String.raw`punkte?n?|gutschein\p{L}*|rabatt\p{L}*|pr[äa]mien?|punten|korting\p{L}*|punkt(?:y|[óo]w)|kupon\p{L}*|rabat\p{L}*|nagrod\p{L}*|body|bod[ůu]|odm[ěe]n\p{L}*|kup[óo]n\p{L}*|pont(?:ok|ot)|puncte|bonus\p{L}*|po[äa]ng|piste(?:it[äa]|tt[äa])`),
  word(String.raw`puan\p{L}*|indirim\p{L}*|hediye\p{L}*|poin|diskon|hadiah|[đd]i[ểe]m|ho[àa]n\s+ti[ềe]n|[ưu]u\s+[đd][ãa]i|zawadi|(?:use|with|enter)\s+(?:the\s+)?(?:promo\s+)?code\s+\p{Lu}{3,}\d*|code\s+\p{Lu}{3,}\d*\s+einl[öo]sen`),
  String.raw`\d\s?%\s+(?:off|back)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:к[еэ]шб[еэ]к|бонус|балл|бал(?:и|ів|ове)|купон|скидк|знижк|подар|награ|πόντ|κουπ[όο]ν|εκπτωσ)\p{L}*`,
  'نقاط|نقطة|كاش\\s?باك|استرداد\\s+نقدي|قسيمة|مكافأ|جائزة|امتیاز|تخفیف|נקודות|קאשבק|קופון|הטבה|红包|紅包|积分|積分|點數|点数|优惠|優惠|返现|返現|回饋|ポイント|クーポン|キャッシュバック|特典|抽選',
  '포인트|쿠폰|캐시백|리워드|적립|혜택|คะแนน|แต้ม|แคชแบ็ก|เครดิตเงินคืน|คูปอง|ส่วนลด|कैशबैक|पॉइंट|कूपन|इनाम|ক্যাশব্যাক|পয়েন্ট|কুপন|ქულ|ბონუს|միավոր|բոնուս',
);
/** The next payment, bill or instalment. */
const NEXT = any(
  // A loan paid out names the day of its first instalment.
  word(String.raw`(?:first|1st)\s+(?:re)?payment|first\s+(?:monthly\s+)?instal?ment|primer(?:a\s+cuota|\s+pago)|primeir(?:a\s+(?:parcela|presta[çc][ãa]o)|o\s+pagamento)|premi[èe]re\s+(?:[ée]ch[ée]ance|mensualit[ée])|erste\s+(?:rate|zahlung)|prima\s+rat[aă]|unang\s+(?:bayad|hulog)|(?:angsuran|cicilan|ansuran)\s+pertama|malipo\s+ya\s+kwanza|первый\s+плат[её]ж|ilk\s+(?:taksit|ödeme)`),
  word(String.raw`(?:next|upcoming|following)\s+(?:\p{L}+\s+)?(?:payment|purchase|bill|statement|instal?ment|charge|debit|order|renewal|repayment|transfer)s?|pr[óo]xim[oa]s?\s+(?:pagos?|compras?|facturas?|cuotas?|cobros?|cargos?|vencimientos?|recibos?|cobran[çc]as?|pagamentos?|faturas?|parcelas?)`),
  word(String.raw`prochaine?s?\s+(?:paiement|achat|facture|[ée]ch[ée]ance|pr[ée]l[èe]vement|mensualit[ée]|relev[ée])|n[äa]chste[nrsm]?\s+(?:zahlung|rechnung|rate|einkauf|abbuchung|lastschrift|kauf)|prossim[oa]\s+(?:pagamento|acquisto|rata|addebito|fattura|bolletta)`),
  word(String.raw`volgende\s+(?:betaling|aankoop|factuur|rekening|termijn|afschrijving|incasso)|(?:nast[ęe]pn|kolejn)\p{L}+\s+(?:p[łl]atno|zakup|rat|rachun|faktur|obci[ąa][żz]|sp[łl]at)\p{L}*|(?:dal[šs]|[ďd]al[šs]|p[řr][íi][šs]t)\p{L}+\s+(?:platb|n[áa]kup|spl[áa]tk|faktur|inkas)\p{L}*`),
  word(String.raw`k[öo]vetkez[őo]\s+(?:fizet|v[áa]s[áa]rl|t[öo]rleszt|sz[áa]ml|r[ée]szlet)\p{L}*|(?:plata|rata|factura)\s+urm[ăa]toare|urm[ăa]toarea\s+(?:plat|rat|factur)\p{L}*|επόμεν\p{L}+\s+(?:πληρωμ|αγορ|δόσ|λογαριασμ|χρέωσ)\p{L}*`),
  word(String.raw`n[äa]sta\s+(?:betalning|k[öo]p|faktura|r[äa]kning|dragning)|n[æe]ste\s+(?:betaling|k[øo]b|kj[øo]p|faktura|regning|trekk)|seuraava\p{L}*\s+(?:maksu|lasku|osto|er[äa])\p{L}*|sonraki\s+(?:[öo]deme|fatura|taksit|al[ıi][şs]veri[şs])\p{L}*|n[öo]vb[əe]ti\s+[öo]d[əe]ni[şs]\p{L}*|keyingi\s+to['‘’ʻ]?lov\p{L}*`),
  word(String.raw`(?:следующ|наступн|следващ|сле[дћ]ећ)\p{L}+\s+(?:оплат|плат|списан|покупк|взнос|внес|сч[её]т|рахун|вноск|рат)\p{L}*|(?:sljede[ćc]|slede[ćc]|naslednj)\p{L}+\s+(?:pla[ćčc]|ra[čc]un|rat|kupn|kupov|obrok)\p{L}*|келесі\s+төлем\p{L}*`),
  word(String.raw`(?:pembayaran|tagihan|angsuran|cicilan|transaksi|bil|ansuran|belian)\s+(?:berikutnya|selanjutnya|seterusnya)|(?:thanh\s+to[áa]n|h[óo]a\s+[đd][ơo]n|k[ỳy])\s+(?:ti[ếe]p\s+theo|k[ếe]\s+ti[ếe]p|sau)|susunod\s+na\s+(?:bayad|bill|bayarin)|malipo\s+(?:yajayo|yanayofuata)`),
  '(?:الدفعة|الفاتورة|القسط|العملية)\\s+(?:القادم|التالي|المقبل)\\p{L}*|(?:התשלום|החיוב|החשבון)\\s+הבא|下次|下一(?:次|笔|筆|期)|次回|お?引き?落とし?(?:予定)?日|お?支払い?予定日|다음\\s?(?:결제|청구|납부)|결제\\s?예정일|(?:งวด|บิล|การชำระ\\p{L}*)ถัดไป|अगल[ीाे]\\s+(?:भुगतान|किस्त|बिल)|পরবর্তী\\s+(?:পেমেন্ট|বিল|কিস্তি)',
);
/** A payment beside this one, and the other things a bank writes about. */
const OTHER = any(
  word(String.raw`(?:another|a\s+second|the\s+other|one\s+more)\s+(?:payment|purchase|transaction|transfer|charge)|(?:charge|payment|purchase)\s+you\s+tried\s+(?:before|earlier)|(?:payment|money)\s+request\s+(?:from|for)|(?:couldn['’]?t|could\s+not|unable\s+to)\s+round`),
  word(String.raw`your\s+(?:\p{L}+\s+)?(?:loan|overdraft|fuliza|pot|space|vault|round-?ups?)(?:\s+(?:request|application|transfer|repayment|payment|top-?up))?|your\s+(?:request|application|order)\s+for\s+(?:a|an|the|your)\s+(?:new\s+|replacement\s+|second\s+|virtual\s+)?(?:\p{L}+\s+)?(?:card|loan|account|cheque\s?book)`),
  word(String.raw`(?:zweite|andere|weitere)\p{L}{0,2}\s+(?:zahlung|buchung|[üu]berweisung|abbuchung)|(?:autre|deuxi[èe]me|seconde?)\s+(?:paiement|achat|op[ée]ration|virement)|(?:otr[oa]|segund[oa])\s+(?:pago|compra|cargo|operaci[óo]n|transferencia)|(?:outr[oa]|segund[oa])\s+(?:pagamento|compra|transa[çc][ãa]o|transfer[êe]ncia)`),
  word(String.raw`(?:altr[oa]|second[oa])\s+(?:pagamento|acquisto|operazione|bonifico)|(?:andere|tweede)\s+(?:betaling|aankoop|transactie|overboeking)|betaalverzoek\s+van|(?:inn|drug)\p{L}+\s+(?:p[łl]atno|transakcj|przelew|zakup)\p{L}*|(?:jin|druh|in)\p{L}+\s+(?:platb|transakc|p[řr]evod)\p{L}*|(?:m[áa]sik|m[áa]sodik)\s+(?:fizet|v[áa]s[áa]rl|tranzakc)\p{L}*`),
  word(String.raw`(?:alt[ăa]|a\s+doua)\s+(?:plat|tranzac)\p{L}*|(?:annan|andra|anden|annen)\s+(?:betalning|betaling|transaktion|transaksjon|k[öø]p|k[øo]b|kj[øo]p)\p{L}*|(?:toinen|muu)\s+(?:maksu|osto|tapahtuma)\p{L}*|(?:ba[şs]ka|di[ğg]er|ikinci)\s+(?:bir\s+)?(?:[öo]deme|i[şs]lem|al[ıi][şs]veri[şs]|harcama)\p{L}*`),
  word(String.raw`(?:друг|втор|ещ[её]\s+одн|інш)\p{L}+\s+(?:оплат|плат[её]ж|платіж|покупк|операц|перевод|переказ|транзакц)\p{L}*`),
  '(?:دفعة|عملية|معاملة)\\s+(?:أخرى|ثانية)|另一(?:笔|筆)|另外一(?:笔|筆)|第二(?:笔|筆)|別の(?:お?支払い?|決済|取引)|다른\\s?(?:결제|거래)|(?:อีก)?รายการอื่น|อีกรายการ',
);
/** What the person may do or will be sent, with no word on the payment. */
const NOTICE = any(
  word(String.raw`you(?:['’]?ll|\s+will)\s+(?:get|receive)\s+(?:a|an|your|the)\s+(?:e-?)?(?:receipt|invoice)|if\s+(?:something|anything)(?:['’]s|\s+is)?\s+(?:looks\s+)?wrong|p[íi]dele\s+que\s+confirme|recibir[áa]s?\s+(?:el|un|tu|su)\s+(?:recibo|comprobante)|(?:du\s+erh[äa]ltst|sie\s+erhalten)\s+(?:eine|die|deine|ihre)\s+(?:quittung|rechnung)`),
  word(String.raw`(?:quieres|deseas|puedes|quer|deseja|pode|vuoi|puoi|voulez-vous|veux-tu|pouvez)\s+(?:l[ao]\s+|le\s+)?(?:aplazar|fraccionar|diferir|parcelar|rateizzar|[ée]taler)\p{L}*`),
);
/** "Want to spread the cost with Flex?": an offer that is a question. One that asks to approve or confirm is about the payment. */
const OFFERS = any(
  word(String.raw`want|would\s+you\s+like|fancy|prefer|did\s+you\s+know|need|m[öo]chtest?\s+du|m[öo]chten\s+sie|willst\s+du|voulez-vous|tu\s+veux|veux-tu|quieres|deseas?|quer|vuoi|vuole|wil\s+je|wilt\s+u|chcesz|chcete|chce[šs]|szeretn\p{L}+|vrei|dori[țt]i|θέλ\p{L}+|vill\s+du|vil\s+du|haluat\p{L}*|хочешь|хотите|хочете|хочеш|ister\s+mis\p{L}+|mau`),
);
const APPROVAL = /(?<!\p{L})(?:approv|confirm|authori[sz]|accept|verif|cancel|genehmig|best[äa]tig|valid|autoris|aprob|autoriz|aprov|conferm|goedkeur|bevestig|potwierd|zatwierd|potvrd|подтверд|підтверд|onayla)\p{L}*/iu;
/** "It will be credited within minutes": the receiver's side of money that has left. */
const FOLLOWS = any(
  word(String.raw`(?:it|this|the\s+(?:amount|money|funds|transfer))\s+(?:will\s+(?:be\s+(?:credited|delivered|available|deposited|received)|arrive|reach)|should\s+(?:arrive|reach))|(?:der\s+betrag|das\s+geld)\s+(?:wird|kommt)\s+[^.!?]{0,40}(?:gutgeschrieben|an)`),
  word(String.raw`(?:il|elle|le\s+montant|l['’]argent)\s+(?:sera\s+(?:cr[ée]dit[ée]e?|disponible|vers[ée]e?|re[çc]ue?)|arrivera)|se\s+(?:acreditar[áa]|abonar[áa])|(?:el\s+(?:dinero|importe|monto)|la\s+transferencia)\s+(?:llegar[áa]|estar[áa]\s+disponible)|(?:o\s+(?:valor|dinheiro))\s+(?:ser[áa]\s+creditado|cair[áa]|chegar[áa])`),
  word(String.raw`(?:l['’]importo|il\s+denaro)\s+(?:(?:ti|le|vi)\s+)?(?:(?:sar[àa]|verr[àa])\s+[^.!?]{0,20}(?:accreditat|disponibil|versat)\p{L}*|arriver[àa])|het\s+(?:bedrag|geld)\s+(?:(?:wordt|komt)\s+[^.!?]{0,40}(?:bijgeschreven|aan|op)|staat\s+(?:binnen|morgen|uiterlijk|over|volgende|pas|meestal)(?!\p{L})[^.!?]{0,40}\sop)|(?:kwota|pieni[ąa]dze|[śs]rodki)\s+(?:zostan|b[ęe]d|dotr|trafi)\p{L}*|(?:деньги|средства|сумма)\s+(?:поступ|буд|прид|дойд)\p{L}*|(?:гроші|кошти|сума)\s+(?:надійд|буд|прийд)\p{L}*`),
  word(String.raw`(?:para|tutar)\p{L}*\s+[^.!?]{0,40}(?:ge[çc]ecek|ula[şs]acak|yatacak|aktar[ıi]lacak)|(?:dana|uang|wang)\s+akan\s+(?:masuk|diterima|sampai|dikreditkan)|ti[ềe]n\s+s[ẽe]\s+(?:[đd][ưu][ợo]c|[đd][ếe]n)`),
  'س(?:يتم|وف\\s+يتم)\\s+(?:إضافة|إيداع|تحويل|قيد)\\s+(?:المبلغ|الأموال)|سيصل\\s+المبلغ|(?:款项|资金|款項)(?:将|將|预计|預計)[^。]{0,16}(?:到账|到帳|入账|入帳)|(?:เงิน|ยอดเงิน)จะเข้า',
);
/** The words of a payment that did not happen. Beside them only another payment's name lets a sentence go. */
const DENIED = any(
  word(String.raw`(?:un)?success\p{L}*|(?:declin|fail|reject|refus|revers|cancel|return|annul|rejet|echou|[ée]chou|rechaz|recus|devuel|anulad|estorn|negad|respint|rifiut|annullat|abgelehnt|fehlgeschlag|storn|abgebroch|geweiger|mislukt|geannul|odrzuc|nieudan|anulowan|zam[íi]tnu|zamietnu|ne[úu]sp|sikertelen|elutas|e[șs]uat|avvis|nekad|misslyck|mislyk|hyl[äa]tt|ep[äa]onnist|afvist)\p{L}*`),
  word(String.raw`(?:ba[şs]ar[ıi]s[ıi]z|reddedil|iptal|gagal|ditolak|dibatalkan|th[ấa]t\s+b[ạa]i|kh[ôo]ng\s+th[àa]nh\s+c[ôo]ng|отклон|отказ|отмен|неусп|не\s+усп|не\s+удал|відхил|скасов|неуспіш|απορρ[ίι]φ|απ[έε]τυχ|ακυρ|pending|processing|on\s+hold|not\s+(?:been\s+)?(?:completed?|processed|made|go\s+through))\p{L}*`),
  'فشل|رفض|مرفوض|لم\\s+تتم|ملغ|إلغاء|נכשל|נדח|סורב|בוטל|失败|失敗|未成功|拒|取消|不成功|ไม่สำเร็จ|ปฏิเสธ|ยกเลิก|실패|거절|취소|असफल|विफल|अस्वीकृत|ব্যর্থ|বাতিল|ვერ|უარყ|მერժ|մերժ|ձախող',
);
const NOT_YOU_IN_ENGLISH = /(?<!\p{L})(?:not|(?:was|is|did|do)n['’]?t)\s+(?:you|yours|me|make\s+this|recogni[sz]e)(?!\p{L})/iu;
/** The payment itself, by name. */
const PAYMENT = any(
  word(String.raw`(?:payment|purchase|transaction|transfer|pago|compra|transacci|operaci|transferen|pagament|acquist|transazion|operazion|bonific|paiement|achat|virement|op[ée]ration|zahlung|kauf|[üu]berweis|umsatz|buchung|betaling|aankoop|overboeking|transacti|p[łl]atno|zakup|przelew|transakc|platb|n[áa]kup|p[řr]evod|fizet|v[áa]s[áa]rl|utal[áa]s|tranzac|plata|achizi)\p{L}*`),
  word(String.raw`(?:betalning|k[öo]p|[öo]verf[öo]ring|k[øo]b|kj[øo]p|overf[øo]r|maksu|osto|siirto|оплат|плат[её]ж|платіж|покупк|перевод|переказ|операц|транзакц|πληρωμ|αγορ|συναλλαγ|μεταφορ|[öo]deme|al[ıi][şs]veri[şs]|harcama|i[şs]lem|havale|pembayaran|transaksi|pembelian|belian|bayaran|thanh\s+to[áa]n|giao\s+d[ịi]ch|malipo|muamala)\p{L}*`),
  'الدفع|دفع|شراء|عملي|معامل|تحويل|חיוב|תשלום|עסקה|רכישה|העברה|支付|付款|消费|消費|交易|转账|轉帳|支払|決済|利用|振込|取引|결제|이체|거래|승인|ชำระ|จ่าย|โอน|รายการ|भुगतान|लेनदेन|পেমেন্ট|লেনদেন',
);
/** "because a payment was declined": why a fee was taken. */
const WHY_A_FEE = /(?<!\p{L})(?:because|due\s+to|following|suite\s+[àa]|en\s+raison|weil|wegen|porque|debido\s+a|perch[ée]|a\s+causa|omdat|wegens|z\s+powodu|kv[ůu]li|miatt|из-за|через)(?!\p{L})/iu;
const FEE_TAKEN = /(?<!\p{L})(?:fee|frais|commission|geb[üu]hr|comisi[óo]n|tarifa|taxa|commissione|kosten|op[łl]at\p{L}|prowizj\p{L}|poplat\p{L}*|d[íi]j\p{L}*|комисси\p{L}|комісі\p{L})(?!\p{L})/iu;
/** A card or an account by its digits, a balance: the sentence belongs to the payment. */
const OWN_DETAILS = /(?<![\d.,\p{Sc}])(?!20\d\d(?!\d))\d{4}(?![\d.,]*\d)|[*xX•#]\d{3,4}(?!\d)|(?<!\p{L})(?:balance|saldo|solde|kontostand|zostatek|zůstatek|egyenleg|sold|υπόλοιπο|остаток|баланс|залишок|bakiye)(?!\p{L})|رصيد|יתרה|余额|餘額|残高|잔액|คงเหลือ|शेष|(?:https?:|www\.)/iu;
/** Enough words to be a sentence: "BONUS", "Rewards Cafe" on a line of its own is the shop. */
const isSentence = (line: string): boolean => (/[\p{Ll}\p{Lu}]/u.test(line)
  ? (line.match(/\p{L}[\p{L}\p{M}'’-]*/gu) ?? []).length >= (/\?/.test(line) ? 2 : 3) && /(?<!\p{L})\p{Ll}{3}/u.test(line)
  : line.replace(/[^\p{L}]/gu, '').length >= 6);

const isAside = (line: string, fromApp: boolean): boolean => {
  if (!isSentence(line) || OWN_DETAILS.test(line)) return false;
  if (OTHER.test(line)) return true;
  // "If this was not you, decline and call us": from the bank's own app only, for fake texts say it too.
  if (fromApp && (NOT_YOU.test(line) || NOT_YOU_IN_ENGLISH.test(line))) return true;
  const next = NEXT.exec(line); const denied = DENIED.exec(line);
  // "Kolejna płatność została odrzucona": the next one was, this one was not.
  if (denied) return !!next && next.index < denied.index;
  return !!next || (/[?？؟]/.test(line) && OFFERS.test(line) && !APPROVAL.test(line)) || FOLLOWS.test(line) || NOTICE.test(line) || (REWARD.test(line) && !PAYMENT.test(line));
};
/** "… reward. Scratch to open it": behind a prize and no payment, it says that the prize is not there yet. */
const UNOPENED = /^\s*(?:(?:just\s+)?(?:tap|swipe|open)\s+(?:to|and)\s+)?(?:scratch|unwrap|spin|gratte[rz]?|raspa\p{L}*|gratta\p{L}*|rubbel\p{L}*)(?!\p{L})(?!\s+cards?(?!\p{L}))/iu;
/** "£12", "12,40 €", "Rp45.600", "NT$456", "450 บาท"; not the "12" inside a reference. */
const MONEY = /\p{Sc}\s?\p{Nd}|\p{Nd}\s?\p{Sc}|(?<![\p{L}\p{Nd}])(?:\p{Nd}[\p{Nd}.,٫٬' \u00a0\u202f]{0,24}\p{Nd}|\p{Nd})\s?\p{L}{1,6}|(?<![\p{L}\p{Nd}])\p{L}{1,4}\.?\s?\p{Nd}[\p{Nd}.,٫٬]{0,24}(?![\p{L}\p{Nd}])/u;
/**
 * "£24.90 at Northshop You've spent £61.30 today", "Heute hast du 61,30 € ausgegeben", "Total gasto hoje: R$ 61,30", "本月已消費NT$3,102":
 * what the day or the month has come to, behind the payment that was told. One that names a shop is a payment of its own.
 */
const SPENT_WORDS = String.raw`spent|spend|spending|gast(?:ad[oa]s?|aste|ou|o|ei)|d[ée]pens(?:[ée]e?s?|es)|ausgegeben|ausgaben|spes[oae]|uitgegeven|uitgaven|spenderat|forbrukt|brukt|brugt|k[äa]ytt[äa]nyt|kulutta?nut|wyda(?:no|[łl]e[śs]|[łl]a[śs]|li[śs]cie|tki)|utratil\p{L}{0,2}|minul\p{L}{0,2}|k[öo]lt[öo]tt\p{L}{0,5}|cheltuit|potro[šs]i\p{L}{1,3}|porabil\p{L}{0,2}|похарчи\p{L}{0,4}|изхарчи\p{L}{0,4}|потроши\p{L}{1,3}|витрати\p{L}{1,3}|витрачено|потрати\p{L}{1,3}|потрачено|жұмсады\p{L}{0,3}|ξοδ[έε]ψ\p{L}{1,4}|ξ[όο]δεψ\p{L}{1,3}|harcad\p{L}{1,4}|harcama\p{L}{0,3}|x[əe]rcl[əe]\p{L}{0,6}|sarfladi\p{L}{0,3}|menghabiskan|dibelanjakan|pengeluaran|belanja|chi\s+ti[êe]u|umetumia|nagastos|ginastos|kulutasite|kulutasid|iztērēj\p{L}{0,3}|išleid\p{L}{0,3}|eyddir`;
const PERIOD_WORDS = String.raw`today|so\s+far|this\s+(?:week|month|year)|in\s+total|altogether|hoy|esta\s+semana|este\s+(?:mes|a[ñn]o|m[êe]s)|en\s+total|hoje|n?este\s+m[êe]s|n?esta\s+semana|no\s+total|aujourd['’]hui|cette\s+semaine|ce\s+mois(?:-ci)?|au\s+total|heute|diese\s+woche|diesen?\s+monat|insgesamt|bisher|oggi|questa\s+settimana|questo\s+mese|in\s+totale|vandaag|deze\s+(?:week|maand)|in\s+totaal|i\s?dag|denn?a?\s+(?:h[äa]r\s+)?(?:veckan?|m[åa]naden?)|denne\s+(?:uge|uken?|m[åa]ned(?:en)?)|totalt|i\s+alt|t[äa]n[äa][äa]n|t[äa]ll[äa]\s+viikolla|t[äa]ss[äa]\s+kuussa|yhteens[äa]|dzi[śs]|dzisiaj|w\s+tym\s+(?:tygodniu|miesi[ąa]cu)|[łl][ąa]cznie|dnes|tento\s+(?:t[ýy]den|t[ýy][žz]de[ňn]|m[ěe]s[íi]c|mesiac)|celkem|celkovo|ma|ezen\s+a\s+h[ée]ten|ebben\s+a\s+h[óo]napban|eddig|[öo]sszesen|a(?:zi|st[ăa]zi)|s[ăa]pt[ăa]m[âa]na\s+aceasta|luna\s+aceasta|[îi]n\s+total|danas|ovaj\s+mjesec|ov(?:og|e)\s+(?:mjeseca|meseca|tjedna|nedelje|sedmice)|ta\s+mesec|ukupno|skupaj|днес|този\s+месец|тази\s+седмица|общо|денес|данас|овог\s+месеца|укупно|сьогодні|цього\s+(?:місяця|тижня)|усього|загалом|сегодня|в\s+этом\s+месяце|на\s+этой\s+неделе|всего|итого|бүгін|осы\s+айда|σ[ήη]μερα|αυτ[όο]ν\s+τον\s+μ[ήη]να|αυτ[ήη]\s+την\s+εβδομ[άα]δα|συνολικ[άα]|bug[üu]n|bu\s+(?:ay|hafta|oy)|toplam(?:da)?|c[əe]mi|jami|hari\s+ini|bulan\s+ini|minggu\s+ini|total|h[ôo]m\s+nay|th[áa]ng\s+n[àa]y|tu[ầa]n\s+n[àa]y|t[ổo]ng\s+c[ộo]ng|leo|mwezi\s+huu|wiki\s+hii|jumla|ngayong\s+(?:araw|buwan|linggo)|t[äa]na|sel\s+kuul|[šs]odien|[šs]omēnes|[šs]iandien|[šs][įi]\s+m[ėe]nes[įi]|[íi]\s+dag`;
const A_SUM = String.raw`(?:\p{Sc}\s?|\p{L}{1,4}[.$]?\s?)?\p{Nd}[\p{Nd}.,٫٬'’ \u00a0\u202f]*(?:\s?(?:\p{Sc}|\p{L}{1,4}\.?(?!\p{L})))?(?:-\p{L}{1,3})?`;
/** "you've", "hast du bereits", "vous avez": what stands around the word for spending. A shop's name is none of them. */
const WHO_SPENT = String.raw`(?:(?:you(?:['’]?ve|\s+have)?|now|already|that['’]s|hai|has|hast|du|sie|haben|habt|ihr|vous|avez|tu|as|nous|avons|ni|har|de|dere|je|hebt|heb|heeft|jij|olet|voc[êe]|j[áa]|llevas|ya|ste|si|jste|ai|a[țt]i|сте|си|ви|ты|вы|вже|уже|ju[żz]|bereits|al|schon|d[ée]j[àa]|gi[àa]|allerede|redan|jo|u[žz]|jau|вие|ти|siz|anda|kamu|telah|sudah|b[ạa]n|[đd][ãa]|έχετε|έχεις|ήδη|um)[\s,]+){0,4}`;
const NO_SHOP_BEHIND = String.raw`(?!\s*(?:at|with|chez|bei|beim|en|em|na|no|da|presso|bij|hos|u|w|v|в|у|στο|la|di|sa)\s+["“«'‘]?\p{Lu}|['’]\p{L})`;
const TALLIES: readonly RegExp[] = [
  // "You've spent £12.40 today", "Hai speso 12,40 € oggi"
  String.raw`(?<!\p{L})${WHO_SPENT}(?:${SPENT_WORDS})(?!\p{L})(?:\s+[\p{L}'’]{1,10}){0,2}\s*:?\s*${A_SUM}(?:\s+[\p{L}'’]{1,10}){0,2}\s+(?:${PERIOD_WORDS})(?!\p{L})${NO_SHOP_BEHIND}`,
  // "Heute hast du 61,30 € ausgegeben", "Bugün 613,00 TL harcadın", "So far this month you've spent $310.20"
  String.raw`(?<!\p{L})(?:(?:${PERIOD_WORDS})(?!\p{L})[\s,:]+){1,2}${WHO_SPENT}${A_SUM}(?:\s+[\p{L}'’]{1,12}){0,2}\s+(?:${SPENT_WORDS})(?!\p{L})${NO_SHOP_BEHIND}`,
  String.raw`(?<!\p{L})(?:(?:${PERIOD_WORDS})(?!\p{L})[\s,:]+){1,2}${WHO_SPENT}(?:${SPENT_WORDS})(?!\p{L})(?:\s+[\p{L}'’]{1,10}){0,2}[\s:]*${A_SUM}(?:\s+(?:on|in|for|en|em|pour|f[üu]r|per|su|voor|p[åa]|til)\s+\p{L}+(?:\s+(?:&|and|y|e|et|und|en|og|och)\s+\p{L}+)?)?${NO_SHOP_BEHIND}`,
  // "Total gasto hoje: R$ 61,30", "Spent today: €61.30", "Total dépensé ce mois-ci : 310,20 €"
  String.raw`(?<!\p{L})(?:total\p{L}{0,2}\s+)?(?:${SPENT_WORDS})(?!\p{L})(?:\s+[\p{L}'’]{1,10}){0,2}\s+(?:${PERIOD_WORDS})(?!\p{L})\s*[:=]?\s*${A_SUM}${NO_SHOP_BEHIND}`,
  // "$61.30 spent today", "613,00 ₴ витрачено сьогодні"
  String.raw`(?<![\p{L}\p{Nd}.,])(?:(?:that['’]s|that\s+is|now)\s+)?${A_SUM}\s+(?:${SPENT_WORDS})(?!\p{L})(?:\s+[\p{L}'’]{1,10}){0,2}\s+(?:${PERIOD_WORDS})(?!\p{L})${NO_SHOP_BEHIND}`,
  // Arabic, Hebrew, Persian
  String.raw`(?:(?:اليوم|هذا\s+الشهر|هذا\s+الأسبوع|حتى\s+الآن|إجمالي|היום|החודש|השבוע|סך\s+הכל|امروز|این\s+ماه)[\s:]+)?(?:لقد\s+)?(?:أنفقت|انفقت|صرفت|إنفاقك|مصروفاتك|مصاريفك|הוצאת|הוצאות|خرج\s+کرد\p{L}*)[\s:]+(?:(?:اليوم|هذا\s+الشهر|هذا\s+الأسبوع|حتى\s+الآن|היום|החודש|השבוע|امروز|این\s+ماه)[\s:]+)?${A_SUM}(?:\s+(?:اليوم|هذا\s+الشهر|هذا\s+الأسبوع|حتى\s+الآن|היום|החודש|השבוע|امروز|این\s+ماه))?`,
  // Chinese, Japanese, Korean, Thai
  String.raw`(?:今日|今天|本月|本周|本週|当月|當月|当日|當日|今月|今週|今年)(?:の|已|累计|累計|共|总|總|您|你)*(?:消费|消費|支出|刷卡|使用|花费|花費|花了|ご?利用)(?:合計|総額|金额|金額|总额|總額|額|累計)?(?:为|為|共|は|が|了)?\s*[:：]?\s*${A_SUM}(?:です)?`,
  String.raw`(?:오늘|이번\s?(?:달|주)|당월|금월|이달)\s?(?:의\s)?(?:누적|합계|총)?\s?(?:사용|이용|결제|지출)?(?:금액|액)?\s?[:：]?\s*${A_SUM}\s?(?:을|를)?\s?(?:사용|지출|결제|이용|썼|쓰셨)[\p{L}]{0,6}`,
  String.raw`(?:오늘|이번\s?(?:달|주)|당월|금월|이달)\s?(?:의\s)?(?:누적|합계|총)\s?(?:사용|이용|결제|지출)?(?:금액|액)?\s?[:：]?\s*${A_SUM}`,
  String.raw`(?:วันนี้|เดือนนี้|สัปดาห์นี้)\s?(?:คุณ|ท่าน)?\s?(?:ได้)?ใช้(?:จ่าย|เงิน)?(?:ไป)?(?:แล้ว)?\s*${A_SUM}`,
].map((shape) => new RegExp(shape, 'giu'));
/** The parts of the text behind its first amount, one for each sentence. "แล้ว" closes a Thai sentence. */
const laterSentences = (source: string): { from: number; to: number }[] => {
  const cuts = [...source.matchAll(SENTENCE_ENDS), ...source.matchAll(/แล้ว(?=\s)/g)].map((end) => end.index! + end[0].length).sort((a, b) => a - b);
  const out: { from: number; to: number }[] = []; let from = 0;
  for (const cut of [...cuts, source.length]) {
    if (cut > from && from > 0 && MONEY.test(source.slice(0, from))) out.push({ from, to: cut });
    from = Math.max(from, cut);
  }
  return out;
};
const EACH_FIGURE = /\p{Nd}[\p{Nd}.,٫٬'’\u00a0\u202f]*/gu;
/** "You've spent £124.00 of your £200.00 Groceries budget." behind the payment that was told. */
const tellsOfALimit = (line: string): boolean => [...line.matchAll(EACH_FIGURE)].some((sum) => !!countsOfALimit(line.slice(0, sum.index), line.slice(sum.index! + sum[0].length)));
const blank = (text: string, from: number, to: number): string => text.slice(0, from) + text.slice(from, to).replace(/[^\n]/gu, (ch) => ' '.repeat(ch.length)) + text.slice(to);

/** "Need help? Call 0800 000 1111", "You won a prize: http://…": what a fake text wants to be answered with. */
const HOOK = /https?:|www\.|\p{L}\.\p{L}{2,8}\/|(?:\p{Nd}[ \u00a0().-]{0,2}){7,}/iu;
/** "Blue Door Books £3.20 / You've spent £12.40 today": only an app the reader pays with counts what they spent. */
export const countsWhatWasSpent = (source: string): boolean => TALLIES.some((shape) => [...source.matchAll(shape)].some(({ index }) => MONEY.test(source.slice(0, index))));
/**
 * The alert without those sentences and without "Never share your PIN", every other letter at its own place. In a text that
 * no known bank sent (`unknown`), a line with a link or a number to call stays: it is what tells a fake from a real one.
 */
export const withoutSideStories = (source: string, fromApp: boolean, unknown = false): string => {
  let text = withoutAdvice(withoutGeneralNotes(source));
  for (const { from, to } of laterSentences(source)) if ((isAside(source.slice(from, to), fromApp) || tellsOfALimit(source.slice(from, to))) && !(unknown && HOOK.test(source.slice(from, to + 40))) &&
    !(UNOPENED.test(source.slice(from, to)) && !PAYMENT.test(source.slice(0, from)))) text = blank(text, from, to);
  for (const shape of TALLIES) for (const match of text.matchAll(shape)) if (MONEY.test(text.slice(0, match.index))) text = blank(text, match.index, match.index + match[0].length);
  const why = WHY_A_FEE.exec(text);
  if (why && FEE_TAKEN.test(text.slice(0, why.index)) && MONEY.test(text.slice(0, why.index)) && !/\p{Nd}/u.test(text.slice(why.index))) text = blank(text, why.index, text.length);
  return text;
};
/** Whether one of them says that the money is still to come: nothing has arrived for a reader who is to receive it. */
export const isStillToCome = (source: string): boolean => laterSentences(source).some(({ from, to }) => FOLLOWS.test(source.slice(from, to)));
