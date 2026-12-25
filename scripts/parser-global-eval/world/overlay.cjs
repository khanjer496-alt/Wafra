'use strict';
/**
 * Hand-kept additions to the regional word sheets: words every language needs that the sheets do not
 * list, and corrections. One line per language and meaning, phrases separated by "|". Accents, Arabic
 * letter forms and case do not matter (the compiler folds them as the app does).
 *
 *   intoYours   "to your account": turns a neutral "sent" or "paid" into money in
 *   neutral     verbs and nouns that do not say which way on their own ("transferred", "payment")
 *   nouns       a movement named, not reported as finished: needs a ledger line around it
 *   summary     totals over a period, never one payment
 *   threshold   "less than", "up to": the figure after it is a condition
 *   conditional "if you did not…": what follows is advice, not news
 *   notice      a mandate set up, instalments arranged, a limit changed: no money moved
 */
const lines = (text) => Object.fromEntries(text.trim().split('\n').map((line) => { const at = line.indexOf(':'); return [line.slice(0, at).trim(), line.slice(at + 1).split('|').map((word) => word.trim()).filter(Boolean)]; }));

exports.conditional = lines(`
en: if|in case|unless|should you|not you|you can|can be used|you may
es: si|en caso|caso contrario|puedes|puede usar|podes|puede
ca: si|en cas
pt: se|caso|voce pode|pode usar|podes
fr: si|en cas|vous pouvez|tu peux
it: se|nel caso|qualora|puoi|puo
ro: daca|in cazul
de: wenn|falls|sollten|sofern|konnen sie|kannst du
nl: als|indien|mocht
af: indien|as jy
sv: om du|om ni|om detta|ifall
nb: hvis|dersom
da: hvis|safremt
is: ef|getur greitt|getið greitt|hægt að greiða
fi: jos|mikali
et: kui
lv: ja
lt: jei|jeigu
pl: jesli|jezeli|gdyby
cs: pokud|jestlize|v pripade
sk: ak|pokial|v pripade
sl: ce|v primeru
hr: ako|ukoliko
bs: ako|ukoliko
cnr: ako|ukoliko
sr: ako|ukoliko|ако|уколико
mk: ако|доколку|ako|dokolku
bg: ако|в случай|ako
sq: nese
el: αν|εαν|σε περιπτωση
hu: ha|amennyiben
ru: если|в случае|esli|можете|можно
uk: якщо|у разі|yakshcho
kk: егер
ky: эгер
uz: agar|агар
tg: агар
tk: eger
mn: хэрэв|хэрвээ
az: eger
tr: eger|degilse|halinde|bilginiz disindaysa|size ait degilse
ar: اذا|في حال|ان لم|ما لم|لو|يمكن استخدامه|يمكنك|بامكانك
fa: اگر|در صورت|چنانچه
ur: اگر
he: אם|במידה|במקרה
hi: यदि|अगर
mr: जर
ne: यदि
bn: যদি
ta: இல்லையெனில்|என்றால்
si: නම්
th: หาก|ถ้า|กรณี
lo: ຖ້າ|ຫາກ
km: ប្រសិនបើ
my: အကယ်၍
vi: neu
id: jika|apabila|bila|kalau|bukan anda
ms: jika|sekiranya|bukan anda
fil: kung
zh-Hans: 如果|如有|如非|如您|若|如需|如未
zh-Hant: 如果|如有|如非|如您|若|如需|如未|如閣下
ja: 場合|もし|心当たりのない|覚えのない
ko: 아닐|아니라면|아니신|않은 경우|경우
sw: kama hukufanya|ikiwa|endapo
am: ከሆነ|ካልሆኑ
so: haddii
ht: si
rw: niba
mg: raha
ka: თუ
hy: եթե
pap: si
`);

exports.intoYours = lines(`
en: into your|to your account|to your a/c|to your acc|to your acct|to your ac|in your account|in your a/c|to your card|to your wallet|to your bank account|to your mobile money|to your savings|to your current|in your favour|in your favor|to you by|to you from|to you
es: a tu cuenta|a su cuenta|en tu cuenta|en su cuenta|a tu favor|a su favor|a tu tarjeta|para ti de|a ti|a usted
ca: al teu compte|al seu compte
pt: na sua conta|na tua conta|em sua conta|para a sua conta|para a tua conta|para sua conta|para voce|a seu favor|na conta de voce|pra voce|a voce
fr: sur votre compte|a votre compte|vers votre compte|sur ton compte|en votre faveur|sur votre wallet|sur votre carte|a vous|a toi
it: sul tuo conto|sul suo conto|sul vostro conto|a tuo favore|a suo favore|sulla tua carta|verso il tuo conto
ro: in contul tau|in contul dvs|in contul dumneavoastra|in contul dv|pe cardul tau
de: auf ihr konto|auf dein konto|auf ihrem konto|auf deinem konto|zu ihren gunsten|an dich|an sie
nl: op je rekening|op uw rekening|naar je rekening|naar uw rekening|op jouw rekening|aan jou|aan u
af: in jou rekening|na jou rekening
sv: till ditt konto|pa ditt konto|in pa kontot
nb: til din konto|inn pa din konto|inn pa konto
da: til din konto|ind pa din konto
is: inn a reikning
fi: tilillesi|tilillenne
et: sinu kontole|teie kontole|kontole laekus
lv: jusu konta|tava konta|uz jusu kontu
lt: i jusu saskaita|i tavo saskaita|jusu saskaitoje
pl: na twoje konto|na twoj rachunek|na twoim koncie|na panstwa rachunek|na pana rachunek|na pani rachunek|do ciebie|dla ciebie
cs: na vas ucet|na tvuj ucet|na vasem uctu|na vasi kartu
sk: na vas ucet|na tvoj ucet|na vasom ucte
sl: na vas racun|na vasem racunu
hr: na vas racun|na vasem racunu|na tvoj racun
bs: na vas racun|na vasem racunu
cnr: na vas racun|na vasem racunu
sr: na vas racun|na vasem racunu|на ваш рачун
mk: на вашата сметка|на вашата трансакциска сметка|na vasata smetka|на вашата картичка|во вашата сметка
bg: по вашата сметка|по сметката ви|по сметка ви|po smetkata vi|във вашата сметка
sq: ne llogarine tuaj|ne llogarine tende
el: στον λογαριασμο σας|στο λογαριασμο σας|στην καρτα σας
hu: szamlajara|szamladra|az on szamlajan
ru: на ваш счет|на вашу карту|на ваш счёт|на счет вашей|вам на карту|na vash schet
uk: на ваш рахунок|на вашу картку|на вашу карту
kk: шотыныз|картаныз|шотыңызға|картаңызға
ky: эсебиниз|эсебиңизге|картаңызга
uz: hisobingizga|kartangizga|ҳисобингизга|картангизга
az: hesabiniza|kartiniza
tk: hasabynyza
tr: hesabiniza|hesabina|kartiniza|cuzdaniniza|hesabiniza gelen
mn: таны дансанд|таны данс руу|dansand tani
ar: الي حسابك|في حسابك|لحسابك|الي حسابكم|لحسابكم|بحسابك|الي محفظتك|في محفظتك|لمحفظتك|الي بطاقتك|علي حسابكم لصالحكم|علي حسابك|علي حسابكم|الي رصيد محفظتك|لرصيد محفظتك|في رصيد محفظتك|الي رصيدك|لرصيدك|في رصيدك|علي رصيدك|الي رقمك|لرقمك|علي رقمك|الي رصيد حسابك|لرصيد حسابك|الي رصيد بطاقتك|الي محفظتكم|لمحفظتكم|الي رقمكم
fa: به حساب شما|به حسابتان|به كارت شما
ur: آپ کے اکاؤنٹ میں|آپکے اکاؤنٹ میں
he: לחשבונך|לחשבון שלך|לחשבונכם|בחשבונך
hi: आपके खाते में|आपके अकाउंट में
mr: आपल्या खात्यात|तुमच्या खात्यात
ne: तपाईंको खातामा
bn: আপনার অ্যাকাউন্টে|আপনার হিসাবে|আপনার একাউন্টে
ta: உங்கள் கணக்கில்
si: ඔබගේ ගිණුමට|ඔබේ ගිණුමට
th: เข้าบัญชี|เข้าบช|เข้าบ/ช|เข้าบัญชีของคุณ
lo: ເຂົ້າບັນຊີ
km: ចូលគណនី
my: သင့်အကောင့်သို့
vi: vao tk|vao tai khoan|den tai khoan cua ban
id: ke rekening anda|ke rekeningmu|ke rekening kamu|ke akun kamu|ke saldo|ke rekening tujuan anda
ms: ke akaun anda|ke dalam akaun anda
fil: sa iyong account|sa account mo|sa iyong gcash
zh-Hans: 到您账户|入您账户|至您账户|到您的账户|您账户收入
zh-Hant: 到您的帳戶|至您帳戶|存入您|入您的帳戶|至閣下戶口|存入閣下
ja: お客様の口座に|あなたの口座に
sw: kwenye akaunti yako|katika akaunti yako|kwa akaunti yako
am: ወደ ሂሳብዎ|በሂሳብዎ|ሂሳብዎ ላይ ገቢ
so: akoonkaaga|xisaabtaada
rw: kuri konti yawe
mg: ao amin'ny kaontinao
ht: sou kont ou
pap: riba bo kuenta|den bo kuenta
ka: თქვენს ანგარიშზე
hy: ձեր հաշվին
`);

/** Verbs and rails of sending money to somebody: they say what kind of payment it was, never which way it went. */
exports.sending = lines(`
en: sent|transferred|transfered|transfer|remitted|wired|send money|money sent|payshap payment|cliq transfer|e-transfer
es: enviaste|enviado|has enviado|has transferido|transferiste|transferido|transferimos|enviamos|pago movil|sinpe movil|cuenta destino
ca: has enviat|enviat|transferit
pt: enviaste|enviou|enviado|transferiste|transferiu|transferido|conta destino
gl: enviaches|enviado
fr: envoye|avez envoye|as envoye|transfere|avez transfere|as transfere|vire
it: hai inviato|inviato|trasferito|bonifico|giroconto
ro: ai trimis|trimis|ati trimis|transferat|transfer
de: gesendet|uberwiesen|ueberwiesen|gesandt
nl: overgemaakt|overboeking|gestuurd|verstuurd|tikkie
af: gestuur|oorgeplaas|oorbetaling
sv: skickade|du skickade|skickat|overforing|overfort|swishat|swishade
nb: sendte|du sendte|sendt|overforing|overfort|vippset
da: sendte|du sendte|sendt|overforsel|overfort
is: sendir|millifaersla
fi: lahetit|lahetetty|siirto|tilisiirto|lähetettiin
et: saatsid|saatsite|saadetud|ulekanne
lv: nosutijat|nosutiji|nosutits|parskaitijums|parskaitits
lt: issiuntete|issiunte|issiusta|pervedete|pervesta|pervedimas
pl: wyslales|wyslalas|wyslano|wyslane|przelew|przelales|przelałeś|przelałaś
cs: poslali jste|odeslali jste|odeslano|poslal jste|prevod|protiucet
sk: poslali ste|odoslali ste|odoslane|prevod|protiucet
sl: poslali ste|nakazali ste|nakazano|prenos
hr: poslali ste|prijenos|poslano
bs: poslali ste|prenos|poslano
cnr: poslali ste|prenos|poslato
sr: послали сте|пренос|послато|poslali ste|prenos|poslato
mk: испративте|трансфер|испратено|isprativte|transfer
bg: изпратихте|превод|изпратен|наредихте превод|izpratihte|prevod
sq: derguat|transferte|derguar
el: εστειλες|στειλατε|εστειλατε|απεσταλη|μεταφορα
hu: elkuldve|elkuldott|kuldtel|kuldott|atutalas|atutaltal|ellenszamla|elküldtél|utaltál|átutaltál|küldtél
ru: перевод|отправлен|отправлено|отправили|вы отправили|переведено|перевели|perevod|otpravlen|otpravleno
uk: переказ|відправлено|надіслано|ви надіслали|perekaz
kk: аударым|аударылды|жібердіңіз|жіберілді
ky: которуу|которулду|жонотулду
uz: o'tkazma|o'tkazildi|yuborildi|yubordingiz|ўтказма|ўтказилди|юборилди
tg: интикол|фиристода шуд
tk: ugradyldy|gecirildi
mn: шилжүүлсэн|шилжүүлэг|шилжүүлэв
az: gonderildi|gonderdiniz|kocurme|kocuruldu
tr: gonderdiniz|gonderildi|gonderilmistir|havale|eft|para gonderme|para transferi
ka: გადარიცხვა|გაიგზავნა|გადაირიცხა|gadaricxva
hy: փոխանցում|ուղարկվել|փոխանցվել|ուղարկել եք
ar: تحويل|حواله|ارسال|ارسلت|ارسلنا|تم الارسال|محوله|حولت
fa: انتقال|کارت به کارت|حواله|انتقال داده شد|ارسال شد
ur: بھیجے|بھیج دیے|منتقل
he: העברה|הועבר|העברת|נשלחו|נשלח|שלחת
hi: भेजे|भेजा|भेज दिए|ट्रांसफर|हस्तांतरित|अंतरित
bn: পাঠানো|পাঠিয়েছেন|সেন্ড মানি|স্থানান্তর
mr: पाठवले|हस्तांतरित
ne: पठाउनुभयो|पठाइयो|ट्रान्सफर|रकमान्तर
si: යවන ලදී|මාරු
ta: அனுப்பப்பட்டது|அனுப்பினீர்கள்|பரிமாற்ற
th: โอนเงินออก|โอนเงินไป|โอนไป|โอนเงิน|โอนออก|โอนสำเร็จ
lo: ໂອນ
km: ផ្ទេរ
my: လွှဲ|ပို့
vi: chuyen khoan|chuyen tien|da chuyen|chuyen den|ck den|ck cho
id: transfer|kirim|terkirim|mengirim|dikirim|mentransfer
ms: pindahan|dipindahkan|dihantar|pindah wang|menghantar|memindahkan
fil: nagpadala|ipinadala|naipadala|padala
ko: 이체|송금|보냈
ja: 振込|送金|振替|送りました|送金しました|送金済み
zh-Hans: 转账|转出|汇出|汇款
zh-Hant: 轉帳|轉賬|轉出|匯出|匯款
sw: imetumwa|umetuma|umetumwa|zimetumwa|kutuma
rw: wohereje|yoherejwe
rn: warungitse
mg: nandefa|nalefa
so: ayaad u dirtay|waxaad u dirtay|la diray
am: ልከዋል|ተልኳል|አስተላልፈዋል|ተላልፏል
ht: ou voye|voye
`);

exports.neutral = lines(`
en: sent|paid|transferred|transfered|transfer|payment|transaction|made|processed|completed|successful|payment of|transaction of|your payment of|transaction with|was completed|is successful|has been sent|was processed|has been processed|transfer successful|payment successful|sent to|paid to|payment made|money sent|trf to|was applied to|your payment of|was posted|has been posted|posted on|posted to|went through|gone through|was more than your|was more than the|is more than your|was above your|was over your|exceeds your alert|exceeded your alert
es: enviado|pagado|transferido|realizado|realizada|realizo|transferencia|pago|exitosa|exitoso|envio|operacion|transaccion|pago de|transferencia de|aprobada|aprobado|procesado|procesada|aceptado|aceptada|pago aceptado
ca: enviat|pagat|transferit|realitzat|realitzada
pt: enviado|pago|transferido|realizado|realizada|efetuado|efetuada|efectuado|efectuada|concluido|concluida|transferencia|pagamento|pagamento de|transferencia de|aprovada|aprovado|autorizada|autorizado
fr: envoye|paye|vire|effectue|effectuee|execute|executee|reussi|reussie|virement|paiement|paiement de|transaction|a ete traite|a ete effectue|a ete effectuee|traite avec succes|a ete valide
it: inviato|pagato|effettuato|effettuata|eseguito|eseguita|disposto|bonifico|pagamento|autorizzato|autorizzata|trasferito
ro: trimis|platit|efectuat|efectuata|procesat|transferat|transfer|plata|realizata|realizat
de: uberwiesen|ueberwiesen|gesendet|bezahlt|gezahlt|ausgefuhrt|ausgefuehrt|durchgefuhrt|durchgefuehrt|gebucht|zahlung|uberweisung|verbucht|umsatz|kartenumsatz|war erfolgreich|wurde erfolgreich|ist erfolgreich|erfolgreich ausgeführt|erfolgreich durchgeführt
nl: overgemaakt|betaald|verstuurd|verzonden|uitgevoerd|gelukt|betaling|overschrijving|overboeking|geboekt|verwerkt
af: betaal|gestuur|oorgeplaas|betaling|oorplasing
sv: skickat|skickade|betalat|betald|overfort|genomford|overforing|betalning
nb: sendt|betalt|overfort|gjennomfort|overforing|betaling
da: sendt|betalt|overfort|gennemfort|overforsel|betaling
fi: lahetetty|maksettu|siirretty|maksu|siirto|suoritettu|onnistui
et: saadetud|makstud|kantud|makse|ulekanne|tehtud
lv: nosutits|samaksats|parskaitits|maksajums|parskaitijums|veikts
lt: issiusta|sumoketa|pervesta|mokejimas|pervedimas|atliktas|ivykdytas|mokėjimas kortele|naujas mokėjimas kortele
pl: przelano|wyslano|zaplacono|zrealizowano|zrealizowana|zrealizowany|przelew|platnosc|wykonano|transakcja|operacja|transakcje
cs: odeslano|zaplaceno|provedena|provedeno|platba|prevod|uhrazeno
sk: odoslane|zaplatene|vykonana|platba|prevod|uhradene|zrealizovana
sl: poslano|placano|izvedeno|nakazilo|placilo|izvedena
hr: poslano|placeno|izvrseno|izvrsena|uplata|transakcija|placanje|prijenos
bs: poslano|placeno|izvrseno|izvrsena|transakcija|placanje|prenos
cnr: poslato|placeno|izvrseno|izvrsena|transakcija|placanje|prenos
sr: poslato|placeno|izvrseno|izvrsena|transakcija|placanje|prenos|извршена|плаћање|пренос|трансакција
mk: испратено|платено|извршена|трансакција|плаќање|трансфер|isprateno|izvrsena|transakcija|плаќањето|трансакцијата
bg: изпратен|изпратихте|платено|извършена|плащане|превод|наредихте|izvarshena|plashtane|prevod|плащането|транзакцията|преводът
sq: dergua|paguar|kryer|transferuar|pagese|transferte
el: σταλθηκε|πληρωθηκε|πραγματοποιηθηκε|πληρωμη|μεταφορα|εμβασμα|ολοκληρωθηκε
hu: elkuldve|kifizetve|atutalva|teljesult|atutalas|fizetes|utalas|sikeres volt|sikeresen megtörtént|megtörtént
ru: отправлено|отправлен|переведено|оплачено|выполнен|выполнено|исполнено|успешно|перевод|платеж|операция|оплата|otpravleno|perevedeno|perevod|platezh|uspeshno|ispolneno|принят|принята|принято
uk: надіслано|переказано|сплачено|виконано|успішно|переказ|платіж|операція
kk: жіберілді|аударылды|төленді|аударым|төлем|орындалды
ky: жөнөтүлдү|которулду|төлөндү|которуу|төлөм
uz: yuborildi|o'tkazildi|to'landi|o'tkazma|to'lov|юборилди|ўтказилди|тўланди|bajarildi|muvaffaqiyatli
tg: фиристода шуд|гузаронида шуд|пардохт|интиқол
az: gonderildi|kocuruldu|odenildi|kocurme|odenis|ugurla
tr: gonderildi|gonderilmistir|yapildi|yapilmistir|transfer edildi|transfer edilmistir|gerceklesti|gerceklesmistir|odendi|havale|eft|fast|islem|islemi|havale gonderilmistir|havale yapilmistir|eft gonderilmistir|eft yapilmistir|islemi yapilmistir|islem yapilmistir|odeme|odemen|odemeniz|islemin|isleminiz
mn: илгээсэн|шилжүүлсэн|төлсөн|гүйлгээ|шилжүүлэг|төлбөр|шинэ гүйлгээ
ar: تم تحويل|تم ارسال|تم التحويل|تم الدفع|تحويل|حواله|تحويل ناجح|تمت العمليه|عمليه|بنجاح|تم دفع|تم سداد|دفع|سداد|تسديد|مدفوعات|الأداء
fa: ارسال شد|انتقال|پرداخت|واريز شد|انجام شد|موفق|پرداخت شد
ur: بھیج دیے|ادا کر دیے|منتقل|ادائیگی|کامیاب
he: הועבר|נשלח|שולם|העברה|תשלום|בוצע|בוצעה
hi: भेजे गए|भेजा गया|भुगतान|हस्तांतरित|सफल|ट्रांसफर
bn: পাঠানো হয়েছে|পরিশোধ|স্থানান্তর|সফল|পেমেন্ট
th: โอนเงินสำเร็จ|ชำระเงินสำเร็จ|โอนเงิน|ชำระเงิน|ทำรายการสำเร็จ|โอน|จ่ายเงิน|สำเร็จ|รายการใหม่
vi: chuyen tien thanh cong|da chuyen|chuyen tien|giao dich|thanh cong|da gui|thanh toan
id: berhasil|terkirim|dikirim|transfer|pembayaran|transaksi|telah dibayar|mengirim|mengirimkan
ms: berjaya|dihantar|dibayar|pemindahan|bayaran|transaksi
fil: naipadala|ipinadala|nabayaran|bayad|matagumpay
zh-Hans: 转账|汇款|支付|付款|交易|转账成功|付款成功|支付成功
zh-Hant: 轉帳|轉賬|匯款|支付|付款|交易|轉帳成功|付款成功
ja: 振込|送金|支払い|決済|取引|振込完了|決済完了
ko: 이체|송금|결제완료|이체완료|송금완료|거래
sw: imetumwa|umetuma|imelipwa|umelipa|malipo|muamala
am: ተልኳል|ተከፍሏል|ክፍያ|ዝውውር
km: ការទូទាត់|ប្រតិបត្តិការ
hy: վճարում|վճարումը
`);

exports.nouns = lines(`
en: purchase|withdrawal|withdraw|transaction|payment|transfer|deposit|card|cash|atm|pos|bill|debit|credit|direct|online|goods|service|fee|charge|refund|abm|acb|cheque|mobile|merchant
es: compra|consumo|retiro|extraccion|pago|cargo|transferencia|giro|operacion|debito|credito|avance|disposicion|deposito|abono|ingreso|devolucion|reintegro|recarga|adeudo|recibo|domiciliacion|envio|automatico|transaccion|transacciones|operaciones|acreditacion|cobro|gasto
ca: compra|carrec|reintegrament|pagament|transferencia|ingres|abonament|devolucio|transaccio|operacio
pt: compra|saque|levantamento|pagamento|transferencia|debito|credito|deposito|estorno|recarga|pix|ted|doc|tpa|atm|cartao|automatico|conta|transacao|operacao
fr: achat|paiement|retrait|virement|operation|prelevement|depot|versement|remboursement|debit|credit|envoi|carte|tpe|dab|gab|facture|depense|internet|e-commerce|transaction|transactions|operations
it: acquisto|pagamento|prelievo|bonifico|spesa|operazione|addebito|accredito|versamento|rimborso|ricarica|carta|storno|transazione|transazioni|operazioni
ro: plata|retragere|cumparare|cumparaturi|tranzactie|transfer|depunere|incasare|rambursare|debitare|creditare|incasari
de: zahlung|kartenzahlung|abhebung|uberweisung|ueberweisung|lastschrift|umsatz|einkauf|abbuchung|belastung|gutschrift|einzahlung|auszahlung|eingang|zahlungseingang|geldeingang|gehaltseingang|barabhebung|kartenumsatz|ruckerstattung|karte
nl: betaling|pinbetaling|opname|geldopname|overboeking|overschrijving|incasso|afschrijving|bijschrijving|storting|terugbetaling|aankoop|automatische|kaart
af: aankoop|onttrekking|betaling|oorplasing|deposito|terugbetaling|debiet|krediet|kaartaankoop|inbetaling|transaksie
sv: kop|kortkop|betalning|uttag|insattning|overforing|aterbetalning|kontantuttag|autogiro|dragning|inbetalning
nb: kjop|varekjop|betaling|uttak|innskudd|overforing|refusjon|kontantuttak|avtalegiro|minibankuttak|innbetaling
da: kob|kortkob|betaling|haevning|indbetaling|udbetaling|overforsel|refusion|kontanthaevning|indsaettelse
is: kaup|greidsla|uttekt|innborgun|millifaersla|endurgreidsla|ttekt
fi: osto|korttiosto|maksu|nosto|pano|siirto|palautus|kateisnosto|tilisiirto|veloitus|hyvitys|korttimaksu|tilillepano
et: ost|makse|kaardimakse|valjavott|sissemakse|ulekanne|tagastus|sularaha|valjaminek|laekumine|tehing
lv: pirkums|maksajums|iznemsana|iemaksa|parskaitijums|atmaksa|izmaksa
lt: pirkimas|mokejimas|isgryninimas|inesimas|pervedimas|grazinimas|nurasymas|iskaitymas|isemimas|iplaukos|operacija
pl: zakup|platnosc|wyplata|przelew|wplata|zwrot|obciazenie|uznanie|transakcja|karta|gotowki|blik|autoryzacja|operacja|transakcje|zasilenie
cs: platba|nakup|vyber|prevod|vklad|vraceni|transakce|karta|kartou|hotovosti|inkaso|uhrada|vydaj|prijem
sk: platba|nakup|vyber|prevod|vklad|vratenie|transakcia|karta|kartou|hotovosti|inkaso|uhrada|prijem|vydaj
sl: nakup|placilo|dvig|nakazilo|polog|vracilo|transakcija|bremenitev|dobropis|priliv|odliv|kartica|obremenitev
hr: kupovina|placanje|isplata|uplata|prijenos|povrat|transakcija|podizanje|gotovine|terecenje|odobrenje|kartica|priljev|odljev|kupnja|zaduzenje|priliv
bs: kupovina|placanje|isplata|uplata|prenos|povrat|transakcija|podizanje|gotovine|zaduzenje|odobrenje|kartica|priliv|odliv|terecenje
cnr: kupovina|placanje|isplata|uplata|prenos|povrat|transakcija|podizanje|gotovine|zaduzenje|odobrenje|kartica|priliv|odliv|terecenje
sr: kupovina|placanje|isplata|uplata|prenos|povracaj|transakcija|podizanje|gotovine|zaduzenje|odobrenje|kartica|priliv|odliv|куповина|плаћање|исплата|уплата|пренос|повраћај|трансакција|подизање|готовине|задужење|одобрење|прилив|одлив|terecenje|povrat|терећење|поврат
mk: купување|плаќање|подигање|уплата|исплата|трансфер|поврат|трансакција|готовина|прилив|одлив|kupuvanje|plakjanje|podiganje|uplata|isplata|transfer|povrat|transakcija|priliv|odliv|плаќањето|трансакцијата|купувањето|podignuvanje|zadolzuvanje|задолжување|подигнување|odobruvanje|одобрување
bg: покупка|плащане|теглене|превод|вноска|възстановяване|транзакция|постъпление|операция|pokupka|plashtane|teglene|prevod|vnoska|tranzakciya|postaplenie|operaciya|пос|атм|плащането|транзакцията|преводът|покупката|zadalzhavane|задължаване|vnasyane|внасяне|zaveryavane|заверяване
sq: blerje|pagese|terheqje|transferte|depozite|rimbursim|transaksion|debitim|kreditim|depozitim
el: αγορα|πληρωμη|αναληψη|μεταφορα|καταθεση|επιστροφη|συναλλαγη|χρεωση|πιστωση|εμβασμα|καρτα|agora|analipsi|chreosi|xreosi|hreosi|epistrofi|katathesi|pistosi|pliromi|metafora|synallagi
hu: vasarlas|kartyas|kartya|fizetes|keszpenzfelvetel|atutalas|befizetes|visszaterites|tranzakcio|terheles|jovairas|utalas|beszedes|levonas
ru: оплата|покупка|снятие|списание|перевод|пополнение|зачисление|возврат|поступление|расход|приход|выдача|наличных|платеж|операция|oplata|pokupka|snyatie|spisanie|perevod|popolnenie|zachislenie|vozvrat|postuplenie|rashod|prihod|vydacha|nalichnyh|platezh
uk: оплата|покупка|купівля|зняття|списання|переказ|поповнення|зарахування|повернення|видача|готівки|платіж|операція|надходження|oplata|kupivlya|spysannya|zarahuvannya|popovnennya|perekaz|pokupka|spisannya|znyattya|nadhodzhennya|zarakhuvannya
kk: сатып|алу|төлем|аударым|толықтыру|шешіп|қайтару|түсім|шығыс|есептен|операция
ky: төлөм|которуу|толуктоо|чыгаруу|сатып|алуу|кайтаруу
uz: xarid|to'lov|o'tkazma|to'ldirish|naqd|yechish|qaytarish|харид|тўлов|ўтказма|тўлдириш|нақд|ечиш|oplata|popolnenie|kirim|chiqim
tg: пардохт|интиқол|хариди|пурра|кунии|гирифтани|нақд
tk: toleg|satyn|almak|gecirim
mn: худалдан|авалт|зарлага|орлого|гүйлгээ|төлбөр|шилжүүлэг|zarlaga|orlogo|guilgee
az: odenis|kocurme|medaxil|mexaric|nagd|alis|emeliyyat|cixarilis|geri|nagdlasdirma|nagdlashdirma
tr: harcama|alisveris|odeme|havale|eft|fast|para|cekme|yatirma|iade|islem|odemesi|harcamasi|nakit|avans|odemen|odemeniz|islemin|isleminiz|islemi
ar: شراء|سحب|تحويل|ايداع|خصم|سداد|دفع|حواله|نقدي|عمليه|صراف|الي|استرجاع|قيد|دائن|مدين|حركه|مشتريات|صادر|صادره|وارد|وارده|داخليه|محليه|قسط|رسوم|مبلغ|فاتوره|بطاقه|ائتمانيه|باستخدام|visa|mada|mastercard|من|حساب|اقتطاع|الاداء|تسديد|مدفوعات
fa: خريد|برداشت|واريز|انتقال|پرداخت|كارمزد|قبض|كارت|حقوق|عودت
ur: خریداری|ادائیگی|منتقلی|رقم|نکالنے|جمع
he: רכישה|משיכה|העברה|הפקדה|תשלום|זיכוי|חיוב|החזר|מזומן|עסקה|קניה
hi: भुगतान|खरीद|निकासी|जमा|ट्रांसफर|नामे|लेनदेन
bn: পেমেন্ট|ক্যাশ|আউট|ইন|খরচ|জমা|উত্তোলন
vi: rut|tien|thanh|toan|chuyen|nap|giao|dich|chi|tieu|mua|hang|mat|gd|gd:-|gd:+|ps:-|ps:+
id: pembayaran|pembelian|tarik|tunai|transfer|setor|transaksi|debet|kredit|dana|masuk|keluar|uang|top|up
ms: bayaran|pembelian|pengeluaran|tunai|pemindahan|transaksi|deposit
fil: bayad|padala|withdrawal|deposit|transfer|cash|in|out
sw: malipo|muamala|kutoa|kuweka|uhamisho|ununuzi
hy: elq|ելք|gnum|գնում|կանխիկացում|mutq|մուտք|վճարում|վճարումը
ka: gadakhda|gadaxda|ganaghdeba|გადახდა|განაღდება|ჩარიცხვა|charicxva|charitskhva
am: ክፍያ|ዝውውር
`);

/** "You've spent £12.30 today": decides only between two figures, never refuses one. */
exports.today = lines(`
en: today
es: hoy
pt: hoje
fr: aujourd'hui
it: oggi
de: heute
nl: vandaag
sv: idag|i dag
nb: i dag
da: i dag
fi: tanaan
pl: dzis|dzisiaj
cs: dnes
sk: dnes
hu: ma
ro: astazi|azi
el: σημερα
bg: днес
hr: danas
sr: danas|данас
ru: сегодня
uk: сьогодні
tr: bugun
ar: اليوم
he: היום
hi: आज
th: วันนี้
vi: hom nay
id: hari ini
ms: hari ini
fil: ngayon
zh-Hans: 今日|今天
zh-Hant: 今日|今天
ja: 本日|今日
ko: 오늘
`);

exports.threshold = lines(`
en: less than|more than|at least|up to|upto|minimum of|a minimum of|over|above|below|under|exceeds|exceed|exceeding|as low as|as little as|starting from|starts from|of up to|maximum of|max of|no more than|not more than|or more|or less|and above|or above|or higher|instead of|down from|rather than
es: por debajo de|por encima de|menos de|mas de|al menos|hasta|minimo de|superior a|superiores a|inferior a|inferior al minimo fijado de|superior al importe fijado de|minimo fijado de|importe fijado de|a partir de|mayor a|mayores a|menor a|desde solo|maximo de|no mas de|o mas|en lugar de|en vez de
ca: menys de|mes de|fins a|superior a|a partir de
pt: menos de|mais de|ate|minimo de|superior a|superiores a|inferior a|a partir de|acima de|abaixo de|pelo menos|no maximo|maximo de|ou mais|em vez de|ao invés de
fr: moins de|plus de|au moins|jusqu'a|superieur a|superieurs a|inferieur a|a partir de|minimum de|des|maximum|maxi|ou plus|au lieu de
it: meno di|piu di|almeno|fino a|superiore a|inferiore a|a partire da|oltre|sotto i|minimo di|massimo|fino ad|o piu|invece di|al posto di
ro: mai putin de|mai mult de|cel putin|pana la|peste|sub|incepand de la|de la|maxim|sau mai mult
de: weniger als|mehr als|mindestens|bis zu|von uber|ab|bis|maximal|hochstens|oder mehr|statt|anstatt|anstelle von
nl: minder dan|meer dan|minimaal|minstens|tot|vanaf|boven|onder|maximaal|of meer|in plaats van
sv: mindre an|mer an|minst|upp till|over|under|fran|hogst|eller mer|istället för
nb: mindre enn|mer enn|minst|opptil|over|under|fra|maks|hoyst|eller mer|i stedet for
da: mindre end|mere end|mindst|op til|over|under|fra|hojst|eller mere|i stedet for
fi: vahintaan|enintaan|jopa|yli|alle|alkaen
et: vahemalt|kuni|ule|alates
lv: vismaz|lidz|virs|no
lt: maziausiai|iki|virs|nuo
pl: powyzej|ponizej|co najmniej|minimum|nawet|juz od|az do|do|maksymalnie|lub wiecej|zamiast
cs: vice nez|mene nez|alespon|az|nad|pod|jiz od|do|maximalne|místo
sk: viac ako|menej ako|aspon|az|nad|uz od|do|maximalne
hu: legalabb|legfeljebb|akar|tobb mint|kevesebb mint|felett|alatt
el: λιγοτερο απο|περισσοτερο απο|τουλαχιστον|εως|ανω των|μεχρι|κατω απο
bg: повече от|по-малко от|поне|до|над|под
hr: manje od|vise od|najmanje|do|iznad|preko
sr: manje od|vise od|najmanje|do|iznad|preko|мање од|више од|најмање
ru: менее|более|не менее|свыше|до|от|минимум|menee|bolee|svyshe|и более|и выше|вместо
uk: менше|більше|не менше|понад|до|від|мінімум|і більше|замість
tr: en az|en fazla|uzeri|altinda|ustunde|azami|ye kadar|a kadar|e kadar|kadar|ve uzeri|yerine
az: en azi|yuxari
ar: اقل من|اكثر من|حتي|يصل الي|لا يقل عن|لا يتجاوز|ابتداء من|تبدا من|بحد ادني|يزيد عن
fa: كمتر از|بيشتر از|حداقل|تا سقف|حداكثر
he: פחות מ|יותר מ|לפחות|עד|מעל|מתחת ל
hi: कम से कम|तक|से अधिक|न्यूनतम
bn: কমপক্ষে|পর্যন্ত|সর্বনিম্ন|সর্বোচ্চ
th: มากกว่า|น้อยกว่า|อย่างน้อย|สูงสุด|ขั้นต่ำ|ไม่เกิน|ต่ำกว่า|เกิน
vi: it nhat|toi da|toi thieu|len den|tren|duoi|tu
id: minimal|maksimal|hingga|s/d|mulai dari|di atas|di bawah|kurang dari|lebih dari
ms: sekurang-kurangnya|sehingga|minimum|maksimum|kurang daripada|lebih daripada
fil: hindi bababa sa|hanggang|minimum na|mahigit
zh-Hans: 低于|高于|不低于|最高|至少|满|超过|不足|最低|高达
zh-Hant: 低於|高於|不低於|最高|至少|滿|超過|不足|最低|高達
ja: 以上|未満|最大|最低|以内
ko: 이상|이하|미만|최대|최소|초과
sw: chini ya|zaidi ya|angalau|hadi|kuanzia
`);

exports.summary = lines(`
en: spent today|last week|this week|last month|this month|so far|week in review|month in review|monthly summary|weekly summary|weekly report|year to date|total spent|total spending|your spending|spending summary|spent in total|spending report|in the past
es: este mes|esta semana|mes pasado|semana pasada|resumen|en lo que va|gastaste en total|total gastado
pt: este mes|nesta semana|esta semana|mes passado|semana passada|resumo|total gasto|gastos do mes
fr: ce mois|cette semaine|mois dernier|semaine derniere|depense aujourd'hui|depuis le debut|depenses de la semaine|recapitulatif
it: questo mese|questa settimana|mese scorso|settimana scorsa|riepilogo|speso oggi|hai speso in totale
de: diese woche|diesen monat|letzte woche|letzten monat|wochenruckblick|ausgaben im|ausgaben heute|heute ausgegeben|bisher ausgegeben
nl: deze week|deze maand|vorige maand|vorige week|vandaag uitgegeven|uitgegeven deze
sv: denna vecka|denna manad|forra manaden|hittills i
nb: denne uken|denne maneden|forrige maned|hittil i
da: denne uge|denne maned|sidste maned|indtil videre
fi: tassa kuussa|talla viikolla|viime kuussa|viime viikolla
pl: w tym miesiacu|w tym tygodniu|zeszlym miesiacu|podsumowanie|wydales w|wydalas w|wydane dzis
cs: tento mesic|tento tyden|minuly mesic|prehled vydaju
hu: ezen a heten|ebben a honapban|mult honapban|mult heten
ro: luna aceasta|saptamana aceasta|luna trecuta|ai cheltuit astazi
ru: за неделю|за месяц|итоги|в этом месяце|на этой неделе|расходы за
uk: за тиждень|за місяць|цього місяця|цього тижня|витрати за
tr: bu ay|bu hafta|gecen ay|toplam harcama|harcama ozeti|haftalik
ar: هذا الشهر|هذا الاسبوع|الشهر الماضي|اجمالي مصروفاتك|ملخص|اجمالي انفاقك
he: החודש|השבוע|בחודש שעבר|סיכום
vi: thang nay|tuan nay|tong chi tieu|tong ket|thang truoc
id: bulan ini|minggu ini|bulan lalu|total pengeluaran|ringkasan
ms: bulan ini|minggu ini|bulan lepas|jumlah perbelanjaan
th: เดือนนี้|สัปดาห์นี้|เดือนที่แล้ว|ยอดรวม|สรุป
zh-Hans: 累计|本月|本周|上月|上周|月度账单
zh-Hant: 累計|本月|本週|上月|上週|月結
ja: 今月|今週|先月|先週|合計利用
ko: 누적|이번 달|이번달|이번 주|지난달|지난주|총 지출
hi: इस महीने|इस सप्ताह|पिछले महीने
sw: mwezi huu|wiki hii|mwezi uliopita
`);

/** "We received your payment": the customer paid. A card issuer writes it about the card, everyone else about a bill. */
/** News that no money moved, whatever figure it prints: a mandate set up, instalments arranged, a limit changed. */
/** "Zahlung genehmigt", "Payment approved": done, for a payment. "Ihr Kredit … wurde genehmigt" is a loan offered. */
exports.approved = lines(`
en: approved|authorised|authorized|confirmed|accepted|has been approved|was approved|has been accepted|has been confirmed|was accepted|was confirmed
es: autorizado|autorizada|autorizaste|aprobado|aprobada|aceptado|aceptada|confirmado|confirmada|se autorizo|se aprobo|ha sido autorizado|ha sido autorizada|ha sido aprobado|ha sido aprobada
ca: autoritzat|autoritzada|aprovat|aprovada|confirmat|confirmada
gl: autorizado|autorizada|aprobado|aprobada
pt: autorizado|autorizada|autorizou|aprovado|aprovada|confirmado|confirmada|foi autorizado|foi autorizada|foi aprovado|foi aprovada
fr: autorise|autorisee|approuve|approuvee|accepte|acceptee|valide|validee|confirme|confirmee|a ete accepte|a ete acceptee|a ete approuve|a ete approuvee
it: autorizzato|autorizzata|approvato|approvata|confermato|confermata|accettato|accettata|e stato approvato|e stata approvata|e stato autorizzato|e stata autorizzata|autorizzati|autorizzate
ro: aprobat|aprobata|autorizat|autorizata|confirmat|confirmata|acceptat|acceptata|a fost aprobat|a fost aprobata|a fost autorizata
de: autorisiert|angefragt|genehmigt|bewilligt|freigegeben|bestatigt|bestaetigt|akzeptiert
nl: goedgekeurd|geautoriseerd|geaccepteerd|bevestigd
af: goedgekeur|gemagtig
da: godkendt|bekraftet|bekraeftet
nb: godkjent|bekreftet
sv: godkand|godkant|godkants|godkandes|bekraftad|bekraftat|bekraftats
is: samthykkt|samþykkt|stadfest
fi: hyvaksytty|vahvistettu
et: kinnitatud|heaks kiidetud
lv: apstiprinats|apstiprinata
lt: patvirtinta|patvirtintas|autorizuota|autorizuotas
pl: zatwierdzona|zatwierdzono|zatwierdzony|autoryzowana|autoryzowano|zautoryzowana|zautoryzowano|zautoryzowany|zaakceptowana|zaakceptowano|zaakceptowany|potwierdzona|potwierdzono
cs: schvalena|schvaleno|schvalen|autorizovana|autorizovano|potvrzena|potvrzeno
sk: schvalena|schvalene|autorizovana|potvrdena|potvrdene
hu: jovahagyva|jovahagyott|jovahagytuk|engedelyezve|engedelyeztuk|elfogadva|elfogadtuk
hr: autorizirana|autorizirano|potvrdena|potvrdeno|potvrdjeno|prihvaceno|prihvacena
bs: autorizirana|autorizovana|potvrdena|potvrdeno|prihvaceno
sr: autorizovana|autorizovano|potvrdjena|potvrdjeno|potvrdena|potvrdeno|prihvaceno|prihvacena
cnr: autorizovana|potvrdjeno|potvrdeno|prihvaceno
sl: odobren|odobreno|odobrena|avtorizirano|avtorizirana|potrjeno|potrjena|potrjen
bg: одобрена|одобрено|одобрен|авторизация|оторизация|оторизирана|оторизирано|потвърдена|потвърдено|потвърден|приета|прието
mk: авторизирана|потврдена|потврдено|прифатена
ru: одобрен|одобрена|одобрено|авторизация|авторизован|авторизована|авторизовано|подтвержден|подтверждена|подтверждено|принят|принята|принято
uk: схвалено|схвалена|схвалений|авторизація|авторизовано|авторизована|підтверджено|підтверджена|підтверджений|прийнято|прийнята
be: адобрана|адобраны|пацверджана|пацверджаны
kk: мақұлданды|расталды|қабылданды
ky: ырасталды|жактырылды
uz: tasdiqlandi|tasdiqlangan|qabul qilindi|тасдиқланди
tg: тасдиқ шуд
az: tesdiqlendi|tesdiq edildi|tesdiq olundu|təsdiqləndi|təsdiq edildi|təsdiq olundu
tr: onaylandi|onaylanmistir|onaylanmis|kabul edildi
el: εγκριθηκε|εγκεκριμενη|εγκεκριμενο|επιβεβαιωθηκε
sq: u miratua|eshte miratuar|miratuar|u konfirmua
hy: հաստատված է|հաստատվել է|հաստատվեց
ka: დადასტურებულია|დადასტურდა|დამტკიცდა
ar: تمت الموافقة على|تمت الموافقة|تم اعتماد|معتمدة|تم تاكيد|تم قبول
he: אושרה|אושר|אושרו
fa: تایید شد|تائید شد|تأیید شد
ur: منظور ہو گئی|منظور کر لی گئی|منظور ہوگئی
hi: स्वीकृत|अधिकृत|मंजूर|मंज़ूर
bn: অনুমোদিত|অনুমোদন করা হয়েছে|নিশ্চিত হয়েছে
ne: स्वीकृत|अनुमोदित
id: disetujui|telah disetujui|dikonfirmasi|terkonfirmasi
ms: diluluskan|telah diluluskan|disahkan|telah disahkan
fil: naaprubahan|aprubado|kumpirmado|nakumpirma
vi: được chấp thuận|đã được duyệt|được phê duyệt|được duyệt|được xác nhận|đã xác nhận
th: อนุมัติแล้ว|ได้รับอนุมัติ|ได้รับการอนุมัติ|ยืนยันแล้ว
lo: ອະນຸມັດແລ້ວ
km: ត្រូវបានអនុម័ត
my: အတည်ပြုပြီး
zh-Hans: 已授权|获批准|已获批准|已批准|已核准|已确认|获授权
zh-Hant: 已授權|獲批准|已獲批准|已批准|已核准|已確認|獲授權
ja: 承認されました|承認済み|承認しました
ko: 승인되었습니다|승인됐습니다
sw: imeidhinishwa|imeidhinishwa kikamilifu|imethibitishwa
am: ጸድቋል|ተረጋግጧል
so: waa la ansixiyay|waa la xaqiijiyay
`);

/** "Zahlung erfolgreich", "Payment completed": what went through is what the reader paid, unless another word says that it came in. */
exports.finished = lines(`
en: completed|successful|successfully|processed|settled|cleared|has cleared|posted|has posted|went through|transfer complete|payment complete|purchase complete|transaction complete|withdrawal complete|deposit complete|transfer is complete|payment is complete|transaction is complete|transaction now complete
es: completado|completada|exitoso|exitosa|con exito|procesado|procesada|ejecutado|ejecutada|efectuado|efectuada|registrado|registrada|finalizado|finalizada|concretado|concretada|realizado|realizada
ca: completat|completada|realitzat|realitzada|efectuat|efectuada
gl: completado|completada|realizado|realizada
pt: concluido|concluida|bem-sucedido|bem-sucedida|lançada|lançado|lancada|lancado|processado|processada|liquidado|executado|executada|efetuado|efetuada|efectuado|efectuada|registrado|registrada|registado|registada|finalizado|finalizada|efetivado|efetivada|realizado|realizada|com sucesso
fr: reussi|reussie|traite|traitee|execute|executee|effectue|effectuee|enregistre|enregistree|finalise|finalisee|realise|realisee|comptabilise|comptabilisee|avec succes
it: completato|completata|riuscito|riuscita|elaborato|elaborata|eseguito|eseguita|effettuato|effettuata|registrato|registrata|contabilizzato|contabilizzata|andato a buon fine|andata a buon fine|concluso|conclusa|con successo
ro: finalizata|finalizat|reusita|reusit|efectuata|efectuat|procesata|procesat|inregistrata|inregistrat|realizata|cu succes
de: abgeschlossen|erfolgreich|verarbeitet|ausgefuhrt|ausgefuehrt|durchgefuhrt|durchgefuehrt|erledigt|getatigt|erfasst|vorgenommen
nl: voltooid|geslaagd|gelukt|verwerkt|uitgevoerd|voldaan|succesvol
af: suksesvol|voltooi|verwerk
da: gennemfort|udfort|behandlet|bogfort|registreret|lykkedes
nb: gjennomfort|utfort|behandlet|bokfort|registrert|vellykket
sv: genomford|genomfort|utford|behandlad|bokford|registrerad|registrerat|lyckades|lyckad|lyckat|slutford|slutfort
is: tokst|framkvaemd|lokid
fi: suoritettu|onnistui|onnistunut|kasitelty|kirjattu|tehty|toteutettu|valmis
et: onnestus|tehtud|teostatud|edukas
lv: veiksmigs|veiksmigi|izpildits|izpildita|veikts|veikta
lt: sekmingas|sekmingai|sekminga|ivykdytas|ivykdyta|atliktas|atlikta
pl: zakonczona|zakonczono|zakonczony|zrealizowana|zrealizowano|zrealizowany|wykonana|wykonano|wykonany|przetworzona|zaksiegowana|zaksiegowano|zaksiegowany|udana|udany|dokonano|pomyslnie
cs: dokoncena|dokonceno|provedena|provedeno|uspesna|uspesne|uspesny|zpracovana|zauctovana|zauctovano|uskutecnena|realizovana|probehla|probehlo
sk: dokoncena|dokoncene|vykonana|zrealizovana|uspesna|uspesne|uspesny|spracovana|zauctovana|uskutocnena|prebehla|prebehlo
hu: sikeres|sikeresen|sikerult|teljesult|vegrehajtva|megtortent|feldolgozva|konyvelve|teljesitve|lezarult
hr: uspjesno|uspjesna|uspjesan|izvrseno|izvrsena|obradeno|obradjeno|provedena|provedeno|proknjizena|realizirana
bs: uspjesno|uspjesna|izvrseno|izvrsena|obradeno|provedena|proknjizena|realizovana
sr: uspesno|uspesna|uspesan|izvrseno|izvrsena|obradjeno|realizovana|realizovano|proknjizena
cnr: uspjesno|uspjesna|izvrseno|izvrsena|realizovana
sl: uspesno|uspesna|uspesen|izvedeno|izvedena|opravljeno|opravljena|knjizeno
mk: успешно|успешна|извршено|извршена|реализирана
bg: успешно|успешна|успешен|завършена|завършено|извършено|извършена|обработена|изпълнен|изпълнено|осчетоводена
ru: успешно|успешный|успешна|завершен|завершена|завершено|обработан|проведен|проведена|проведено|выполнен|выполнена|выполнено|исполнен|исполнено|совершен|совершена|прошел|прошла|прошло
uk: успішно|успішний|успішна|завершено|завершена|оброблено|проведено|виконано|здійснено|пройшла|пройшов
be: паспяхова|выканана|завершана
kk: сәтті|орындалды|сәтті өтті|аяқталды
ky: ийгиликтүү|аткарылды
uz: muvaffaqiyatli|bajarildi|yakunlandi|amalga oshirildi
az: ugurla|ugurlu|tamamlandi|uğurla|uğurlu|tamamlandı|icra olundu
tr: tamamlandi|basarili|basariyla|gerceklesti|gerceklestirildi|yapildi|islendi|alindi
el: ολοκληρωθηκε|επιτυχης|επιτυχως|εκτελεστηκε|πραγματοποιηθηκε|καταχωρηθηκε
sq: u krye|me sukses|u kryer|u perfundua|e suksesshme
hy: հաջողությամբ|կատարված է|կատարվել է|կատարվեց
ka: წარმატებით|შესრულდა|განხორციელდა|წარმატებულია
ar: تمت بنجاح|بنجاح|تم تنفيذ|اكتملت|ناجحة|منفذة
he: בוצע|בוצעה|הושלם|הושלמה|הצליח|הצליחה|בהצלחה
fa: انجام شد|موفق|با موفقیت
ur: کامیاب|کامیابی سے|مکمل
hi: सफल|सफलतापूर्वक|पूर्ण|हो गया|पूरा हुआ
bn: সফল|সফলভাবে|সম্পন্ন|সম্পন্ন হয়েছে
ne: सफल|सफलतापूर्वक|सम्पन्न
ta: வெற்றிகரமாக|வெற்றி
te: విజయవంతమైంది|విజయవంతంగా
si: සාර්ථකයි|සාර්ථකව
id: berhasil|sukses|selesai|diproses|telah dilakukan
ms: berjaya|selesai|diproses|telah dilakukan
fil: matagumpay|tagumpay|nakumpleto|natapos
vi: thành công|hoàn tất|hoàn thành|đã xử lý|đã thực hiện
th: สำเร็จ|เรียบร้อย|เสร็จสิ้น|เสร็จสมบูรณ์
lo: ສຳເລັດ|ສໍາເລັດ
km: ជោគជ័យ|បានជោគជ័យ
my: အောင်မြင်|အောင်မြင်ပါသည်|အောင်မြင်ပါသည်။|အောင်မြင်သည်|အောင်မြင်ပြီးဖြစ်သည်
zh-Hans: 成功|已完成|已处理|交易完成|完成
zh-Hant: 成功|已完成|已處理|交易完成|完成
ja: 完了|完了しました|処理されました|成立|ご利用確定|利用確定|ご利用が確定|利用が確定|売上確定
ko: 완료|완료되었습니다|처리되었습니다|성공
mn: амжилттай|хийгдлээ
sw: imefanikiwa|imekamilika|yamefanyika|yamefanikiwa|umefanikiwa|kwa mafanikio|yamekamilika|umekamilika
am: ተሳክቷል|በተሳካ ሁኔታ|ተጠናቋል
so: si guul leh|guul
rw: byagenze neza|bwagenze neza
mg: vita soa aman-tsara|nahomby
ht: reyisi|konplete
`);

/** "Your card was used at …": beside the card and a shop it has paid; alone it says nothing. */
exports.used = lines(`
en: used|utilised|utilized|thank you for using|thanks for using|thank you for the use of
es: gracias por usar|gracias por utilizar|gracias por el uso de|usada|usado|utilizada|utilizado|usaste|has usado|has utilizado|utilizaste|se usó|se ha usado|se utilizó|se ha utilizado|usó|utilizó
pt: obrigado por usar|obrigado por utilizar|obrigada por usar|usado|usada|utilizado|utilizada|usou|usaste|utilizou|utilizaste
fr: utilisée|utilisé|avez utilisé|as utilisé|avoir utilisé|avoir utilise
it: usata|usato|utilizzata|utilizzato|hai usato|hai utilizzato|grazie per aver usato|grazie per aver utilizzato
de: verwendet|benutzt|genutzt|eingesetzt
nl: gebruikt
da: brugt|anvendt|benyttet
nb: brukt|benyttet|anvendt
sv: använts|använt|använd|använde|används
fi: käytetty|käytettiin|on käytetty|käytit
is: notað|notaði|notaðir|var notað|hefur verið notað
pl: użyta|użyto|użyłeś|użyłaś|została użyta|użyta została
cs: použita|použito|použili jste|použil jste|použila jste|použil jsi|byla použita
sk: použitá|použili ste|použil si|použila si|bola použitá|použitie karty
hu: használta|használtad|használták|felhasználták|kártyáját használták
ro: folosit|folosită|utilizat|utilizată|ai folosit|ați folosit
bg: използвана|използвахте|е използвана|беше използвана
mk: користена|искористена|користевте|искористивте
hr: korištena|korišten|koristili ste|iskorištena|upotrijebljena
sr: korišćena|коришћена|koristili ste|користили сте|iskorišćena|искоришћена
bs: korištena|koristili ste|iskorištena|korišćena
cnr: korišćena|koristili ste|iskorišćena
sl: uporabljena|uporabili ste|uporabil si|uporabila si
sq: përdor|u përdor|përdorur|është përdorur|keni përdorur
el: χρησιμοποιήθηκε|χρησιμοποιήσατε|χρησιμοποίησες
tr: kullanıldı|kullandınız|kullandın|kullanılmıştır
az: istifadə edildi|istifadə etdiniz|istifadə olunub|istifadə olundu
ru: использована|использовали|была использована|использовалась|использовано
uk: використана|використали|використано|було використано|була використана
be: выкарыстана|выкарысталі|была выкарыстана
et: kasutati|kasutasid|kasutasite|on kasutatud
lv: izmantota|izmantojāt|izmantoji|tika izmantota|jūsu karte izmantota
lt: panaudota|panaudojote|panaudojai|buvo panaudota|naudojote|naudota
ca: utilitzada|usada|has utilitzat|has usat|s'ha utilitzat|s'ha usat
gl: usada|utilizada|usaches|utilizouse|usouse
ka: გამოყენებულია|გამოიყენეთ|გამოყენებულ იქნა|გამოიყენე
hy: օգտագործվել է|օգտագործեցիք|օգտագործվել
kk: пайдаланылды|қолданылды|пайдаландыңыз|қолдандыңыз
ky: колдонулду|пайдаланылды|колдондуңуз
uz: ishlatildi|foydalanildi|ishlatdingiz|foydalandingiz
tg: истифода шуд|истифода шудааст|истифода бурдед
mn: ашиглагдлаа|ашигласан|ашиглав|ашиглалаа
ar: شكرا لاستخدام|شكرا لاستخدامك|شكرا لاستخدامكم|شكراً لاستخدام|شكراً لاستخدامك|شكراً لاستخدامكم|تم استخدام|استخدمت|تم استعمال|استعملت|لقد استخدمت
he: נעשה שימוש|בוצע שימוש|השתמשת|שימש|שימשה
fa: استفاده شد|استفاده شده|استفاده کردید
ur: استعمال ہوا|استعمال کیا گیا|استعمال ہوئی
hi: इस्तेमाल किया गया|उपयोग किया गया|इस्तेमाल हुआ|उपयोग हुआ|इस्तेमाल किया|उपयोग किया
bn: ব্যবহার করা হয়েছে|ব্যবহৃত হয়েছে|ব্যবহার হয়েছে|ব্যবহার করেছেন
ne: प्रयोग गरियो|प्रयोग भएको छ|प्रयोग गरिएको छ|प्रयोग गर्नुभयो
si: භාවිතා කර ඇත|භාවිතා කරන ලදී|භාවිත කර ඇත
ta: பயன்படுத்தப்பட்டது|பயன்படுத்தினீர்கள்
te: ఉపయోగించబడింది|ఉపయోగించారు
id: digunakan|telah digunakan|dipakai|menggunakan kartu|terima kasih telah menggunakan
ms: digunakan|telah digunakan|terima kasih kerana menggunakan|terima kasih telah menggunakan
vi: được sử dụng|đã được sử dụng|đã sử dụng thẻ|được dùng
th: ถูกใช้|มีการใช้บัตร|ใช้บัตร|คุณใช้บัตร
fil: ginamit|nagamit|ginamit mo
zh-Hans: 被使用|已使用|使用了|已用于
zh-Hant: 被使用|已使用|使用了|已用於
ja: 利用|利用されました|使用されました|使われました|ご利用がありました|利用がありました|使用しました
ko: 사용되었습니다|사용됐어요|사용됨|사용되었어요|사용했어요
km: ត្រូវបានប្រើ|បានប្រើ|ត្រូវបានប្រើប្រាស់
lo: ຖືກໃຊ້|ໄດ້ໃຊ້ບັດ
my: အသုံးပြုခဲ့သည်|အသုံးပြုထားသည်|အသုံးပြုခဲ့ပါသည်
am: ጥቅም ላይ ውሏል|ተጠቅመዋል
af: is gebruik|jy het gebruik
sw: imetumika|imetumiwa|ilitumika|umetumia kadi
so: la isticmaalay|loo isticmaalay
rw: yakoreshejwe|ikoreshejwe
ht: te itilize|itilize
`);

/** Money that came in when a salary, a transfer or "your account" stands beside it. A bill or a parcel arrives too. */
exports.arrived = lines(`
en: arrived|has arrived|landed|has landed|has come in
es: llegó|ha llegado|llegaron|han llegado|te llegó|entró|ha entrado
pt: chegou|chegaram|entrou|caiu
fr: est arrivé|est arrivée|sont arrivés|sont arrivées|vient d'arriver|bien arrivé
it: è arrivato|è arrivata|sono arrivati|arrivato|arrivata
de: angekommen|eingetroffen|eingegangen|ist da
nl: is binnen|zijn binnen|binnengekomen|aangekomen|gearriveerd
da: er kommet|er landet|ankommet|gået ind|er gået ind
nb: har kommet|er kommet|kommet inn|ankommet|er landet|kom inn
sv: har kommit|har landat|har anlänt|kom in
fi: saapui|saapunut|on saapunut|on tullut|saapuivat
is: er komin|er kominn|er komið|barst|hefur borist
pl: wpłynęło|wpłynęła|wpłynął|dotarło|dotarła|dotarł|nadszedł|nadeszła|nadeszło
cs: dorazil|dorazila|dorazilo|přišel|přišla|přišlo
sk: dorazila|dorazil|dorazilo|prišla|prišiel|prišlo|prišli
hu: megérkezett|megjött|beérkezett|érkezett
ro: a sosit|au sosit|a ajuns|au ajuns|a intrat|au intrat
bg: пристигна|пристигнаха|е пристигнала|е пристигнал
mk: пристигна|стигна|пристигнаа
hr: stigla|stigao|stiglo|pristigla|pristiglo|pristigao|sjela|legla
sr: стигла|стигао|стигло|stigla|stigao|stiglo|легла|legla|легло|leglo|пристигла|pristigla
bs: stigla|stigao|stiglo|legla|leglo|pristigla
sl: prispela|prispelo|prispel|je prispela|je prispelo
sq: arriti|mbërriti|ka ardhur|ka mbërritur|ka arritur
el: έφτασε|έφθασε|ήρθε|μπήκε
tr: geldi|yattı|geçti|ulaştı|gelmiştir|yatmıştır
az: gəldi|daxil oldu|çatdı|daxil olub
ru: пришла|пришёл|пришло|пришли|поступила|поступил|поступило|поступили
uk: прийшла|прийшов|прийшло|прийшли|надійшла|надійшов|надійшло|надійшли
be: прыйшла|прыйшоў|прыйшло|паступіла|паступіў|паступілі
et: saabus|on saabunud|laekus|on laekunud
lv: pienāca|ir pienākusi|ir pienācis|ir ienākusi
lt: atėjo|atkeliavo|įplaukė|pasiekė jūsų sąskaitą
ca: ha arribat|han arribat
gl: chegou|chegaron
ka: ჩაირიცხა|შემოვიდა|მოვიდა
hy: մուտքագրվել է|ստացվել է|եկել է
kk: келді|түсті|келіп түсті
ky: келди|түштү|келип түштү
uz: keldi|tushdi|kelib tushdi
tg: расид|омад|ворид шуд
mn: орлоо|ирлээ|орж ирлээ
ar: وصل|وصلت|وصلك|وصلتك|نزل|دخل
he: הגיע|הגיעה|נכנסה|נכנס
fa: رسید|واریز شد
ur: پہنچ گئی|پہنچ گئے|آ گئی|آ گئے
hi: आ गया|आ गई|आ गए|पहुंच गया|पहुँच गया
bn: এসেছে|এসে গেছে|পৌঁছেছে
id: sudah masuk|telah masuk|masuk|telah tiba
ms: telah masuk|sudah masuk|telah tiba
vi: đã về|đã đến|vừa về|về tài khoản
th: เข้าแล้ว|เข้าบัญชีแล้ว|มาถึงแล้ว
fil: dumating na|pumasok na|dumating
zh-Hans: 到账|已到账|到帐|已入账
zh-Hant: 到帳|已到帳|已入帳|到賬|已到賬
ja: 届きました|入りました|着金しました
ko: 들어왔어요|들어왔습니다|도착했어요|도착했습니다
sw: imefika|imeingia|umefika|umeingia
am: ደርሷል|ገብቷል
so: ayaa soo gaaray|soo gaaray
ht: rive
`);

exports.notice = lines(`
en: mandate created|mandate has been successfully created|mandate has been created|mandate is created|mandate registered|mandate is successfully created|mandate successfully created|mandate has been registered|mandate has been revoked|mandate revoked|mandate cancelled|validity extended|validity|fuliza m-pesa amount is|fuliza limit|received airtime of|received airtime|converted to emi|converted into emi|converted into instalments|converted to instalments|converted into installments|converted to installments|limit has been increased|limit has been changed|limit has been set|limit has been updated|new limit is|limit is now|unit price|subscription order|scheduled transfer changed|winnings|by mistake|sent in error|wrongly sent|kindly return|send it back|sent it by mistake|refund me|rate your|leave a review|how was your|tell us about your|review your purchase
ar: تم تقسيط|تقسيط مبلغ|تم تعديل حد|تم رفع حد|تم تغيير الحد|لعدد
ru: изменен автоперевод|автоперевод изменен|изменен лимит|лимит изменен|изменен|подключен автоплатеж|автоплатеж подключен
es: se ha creado el mandato|convertida a cuotas|compra diferida a|ha sido diferida
sw: kimakosa|nirudishie|kwa makosa
ka: ჩაირთო|ჩართულია|გააქტიურდა|გამოირთო
`);

exports.receipt = lines(`
en: received your payment|we received your|we have received your|we've received your|thank you for your payment|thanks for your payment|receipt of your payment|your payment has been received|your payment was received|got your payment|payment received. thank|payment has been received|received a payment on your|received your card payment|payment posted to your|we have received a payment|we have received payment|we've received a payment|we received a payment
es: recibimos tu pago|recibimos su pago|recibido tu pago|recibido su pago|gracias por tu pago|gracias por su pago|recibimos el pago de tu|recibimos el pago de su|tu pago fue recibido|su pago fue recibido|pago recibido en tu tarjeta|pago a tu tarjeta|pago a su tarjeta
ca: hem rebut el teu pagament
pt: recebemos seu pagamento|recebemos o seu pagamento|recebemos o teu pagamento|recebemos o pagamento|obrigado pelo pagamento|pagamento da fatura recebido|pagamento de fatura recebido|obrigado pelo seu pagamento
fr: recu votre paiement|merci pour votre paiement|merci de votre paiement|votre paiement a ete recu|votre paiement a bien ete recu|recu ton paiement|paiement recu. merci
it: ricevuto il tuo pagamento|ricevuto il suo pagamento|grazie per il pagamento|grazie per il tuo pagamento
ro: am primit plata|plata dumneavoastra a fost primita|multumim pentru plata
de: ihre zahlung erhalten|deine zahlung erhalten|zahlung ist bei uns eingegangen|dank fur ihre zahlung|dank fur deine zahlung|ihre zahlung ist eingegangen
nl: je betaling ontvangen|uw betaling ontvangen|bedankt voor je betaling|bedankt voor uw betaling
sv: mottagit din betalning|tack for din betalning|din betalning har mottagits
nb: mottatt din betaling|mottatt betalingen din|takk for betalingen
da: modtaget din betaling|tak for din betaling
fi: maksusi on vastaanotettu|olemme vastaanottaneet maksusi|kiitos maksustasi
pl: otrzymalismy twoja wplate|otrzymalismy wplate|dziekujemy za splate|dziekujemy za wplate|dziekujemy za platnosc
cs: prijali jsme vasi platbu|dekujeme za platbu|dekujeme za uhradu|obdrzeli jsme vasi platbu
sk: prijali sme vasu platbu|dakujeme za platbu|dakujeme za uhradu
hu: befizetese megerkezett|koszonjuk befizeteset|megkaptuk befizeteset|befizeteset megkaptuk
el: λαβαμε την πληρωμη|ευχαριστουμε για την πληρωμη|η πληρωμη σας ελημφθη
bg: получихме вашето плащане|благодарим за плащането|вашето плащане е получено
hr: zaprimili smo vasu uplatu|primili smo vasu uplatu|hvala na uplati
sr: primili smo vasu uplatu|hvala na uplati|primili smo uplatu
ru: ваш платеж получен|платеж принят|спасибо за оплату|получили ваш платеж|оплата получена|ваш платеж принят
uk: ваш платіж отримано|платіж прийнято|дякуємо за оплату|отримали ваш платіж
tr: odemeniz alinmistir|odemeniz alindi|odemeniz icin tesekkur|odemenizi aldik|odemeniz tarafimiza ulasmistir
az: odenisiniz qebul olundu|odenisiniz ucun tesekkur
ar: استلمنا دفعتكم|تم استلام دفعتكم|تم استلام دفعتك|استلمنا دفعتك|شكرا لسدادكم|شكرا لسدادك|تم استلام سدادكم|تم استلام سدادك|استلمنا سدادكم|شكرا علي السداد|تم استلام مبلغ سداد|تم استلام سداد
fa: پرداخت شما دريافت شد|از پرداخت شما سپاسگزاريم
he: תשלומך התקבל|קיבלנו את תשלומך|תודה על התשלום
hi: आपका भुगतान प्राप्त|भुगतान के लिए धन्यवाद
bn: আপনার পেমেন্ট পেয়েছি|পেমেন্ট গৃহীত
id: pembayaran anda telah kami terima|pembayaran anda telah diterima|terima kasih atas pembayaran|pembayaran kartu kredit anda telah|kami telah menerima pembayaran
ms: bayaran anda telah diterima|terima kasih atas bayaran|kami telah menerima bayaran
fil: natanggap namin ang iyong bayad|salamat sa iyong bayad|natanggap na ang iyong bayad
vi: da nhan duoc thanh toan|cam on quy khach da thanh toan|da nhan thanh toan the|nhan duoc khoan thanh toan
th: ได้รับชำระ|ขอบคุณสำหรับการชำระ|ได้รับการชำระ|ได้รับยอดชำระ
zh-Hans: 收到您的还款|还款成功|收到您的付款|还款已入账|已还款
zh-Hant: 收到您的繳款|收到閣下的付款|繳款成功|收到您的付款|收到閣下的還款|還款已入帳|收到您的還款
ja: ご入金を確認|お支払いを確認|お支払いありがとうございます
ko: 납부가 완료|납부해 주셔서|결제대금이 납부
sw: tumepokea malipo yako|asante kwa malipo
`);

/** "ending in", 尾号: the digits after it are a card's or an account's last ones. */
exports.tailBefore = lines(`
en: ending|ending in|ending with|ends in|ends with|last 4 digits|last four digits|last 4|last four
es: terminada en|terminado en|terminacion|term|term.|termina en|finalizada en|final|acabada en|acabado en|ultimos 4 digitos|que finaliza en
ca: acabada en|acabat en|que acaba en
pt: final|terminado em|terminada em|com final|terminacao|que termina em
fr: se terminant par|terminant par|finissant par|se finissant par|terminee par|termine par
it: terminante con|che termina con|che termina per|termina con|finale
ro: terminat in|terminata in|care se termina in|cu terminatia|finalizat in
de: endend auf|mit endung|endziffer|endnummer|mit den endziffern|endung
nl: eindigend op|eindigt op|met eindcijfers
sv: som slutar pa|slutar pa|slutsiffror
nb: som slutter pa|slutter pa
da: der slutter pa|slutter pa|med slutcifrene
fi: paattyva|joka paattyy|paattyen
pl: konczaca sie na|konczacej sie na|konczacy sie na|koncowka|o koncowce|zakonczona
cs: koncici na|koncici|s koncovkou
sk: konciaca na|konciacej na|s koncovkou
hu: vegu|vegzodo|vegzodesu
el: που ληγει σε|με ληξη|ληγει σε|ληγουσα σε
bg: завършваща на|завършващ на
hr: koja zavrsava na|zavrsava na|zavrsnim brojem
sr: koja se zavrsava na|zavrsava na|која се завршава на
ru: оканчивающейся на|оканчивается на|заканчивающейся на|с окончанием
uk: що закінчується на|закінчується на
tr: ile biten|sonu|son 4 hanesi|son dort hanesi|nolu
az: ile biten|sonu
ar: المنتهيه ب|المنتهي ب|تنتهي ب|ينتهي ب|المنتهيه بـ|اخر 4 ارقام|المنتهيه بالرقم|المنتهي بالرقم|رقم|المنتهيه|المنتهي
fa: منتهي به
he: המסתיים ב|המסתיימת ב|המסתיימת בספרות|המסתיים בספרות
hi: समाप्त होने वाले|अंतिम 4 अंक
th: ลงท้าย|ลงท้ายด้วย
vi: duoi|ket thuc bang|ket thuc|so cuoi
id: berakhiran|berakhir|yang berakhir dengan|dengan akhiran
ms: berakhir|yang berakhir dengan
fil: na nagtatapos sa|nagtatapos sa
zh-Hans: 尾号|尾号为|末四位|后四位|卡号末四位
zh-Hant: 末四碼|末四碼為|尾號|末4碼|卡號末四碼|後四碼|末四位|尾數|後五碼|後5碼|末五碼|末5碼|後4碼|後三碼|後3碼|末三碼|末3碼|後六碼|後6碼|末六碼|末6碼
ja: 下4桁|末尾|下四桁
ko: 끝자리|뒷자리|끝번호
sw: inayoishia
`);

exports.incoming = lines(`
en: incoming|inward|inbound|money in
es: entrante|recibida
ca: entrant|rebuda
pt: recebida|entrada
fr: entrant|recue
it: in entrata|in ingresso
ro: incasare|intrare
de: eingehend|eingehende|eingehender|zahlungseingang|geldeingang|gehaltseingang|gutschrift
nl: inkomende|binnenkomende|bijschrijving|bij:|bijgeschreven:
af: inkomende
sv: inkommande|insattning
nb: innkommende|innbetaling
da: indgaende|indbetaling|indgaet
fi: saapuva|tilillepano
et: laekumine|sissetulev
lv: ienakosais|ienakosa
lt: gaunamas|iplaukos
pl: przychodzacy|przychodzaca|uznanie
cs: prichozi
sk: prichadzajuca|prichadzajuci|pripisanie
sl: priliv|prejeti
hr: priljev|dolazna|dolazni
bs: priliv|dolazna
cnr: priliv|dolazna
sr: priliv|dolazna|прилив|долазна
mk: прилив|дојдовен|priliv
bg: входящ|входящо|постъпление|кредитен превод|vhodyasht
sq: hyres|hyrese
el: εισερχομενη|εισερχομενο|εισερχομενου
hu: beerkezo|bejovo|jovairas
ru: входящий|входящая|входящее|входящего|зачисление|приход|vhodyashiy|zachislenie|postupleniye|postuplenie
uk: вхідний|вхідна|вхідного|зарахування|надходження
kk: кіріс|түсім
ky: кириш
uz: kirim|кирим|kiruvchi
az: medaxil|daxilolma
tr: gelen
mn: орлого|orlogo
ar: وارده|وارد|الوارده|الوارد
fa: واريزي
he: נכנסת|נכנסים
th: เงินเข้า|รับโอน
vi: tien vao|gd:+|gd: +|ps:+
id: masuk|kredit
ms: masuk|kredit
zh-Hans: 转入|入账|收入
zh-Hant: 轉入|匯入|入帳|存入|收入
ja: 入金|振込入金|受取
ko: 입금
`);
exports.outgoing = lines(`
en: outgoing|outward|outbound|money out|send to m-pesa|send to mpesa|payment towards|payment to|transfer to|sent to|using credit card|using debit card|using your card|using your credit card|using your debit card|using card|with your card|with credit card|with debit card|with your credit card|with your debit card|by card
es: saliente|enviada|con tu tarjeta|con su tarjeta|con tarjeta|con la tarjeta|con tu cuenta
pt: enviada|saida|com o cartao|com seu cartao|com o seu cartao|com cartao|no cartao|no seu cartao|em seu cartao|com o teu cartao
fr: sortant|emis|sortante|avec votre carte|par carte|avec ta carte|avec la carte
it: in uscita|con la tua carta|con carta|con la carta
ro: plata|debitare
de: ausgehend|ausgehende|ausgehender|zahlungsausgang|lastschrift|abbuchung|belastung|mit ihrer karte|mit deiner karte|mit karte|mit der karte
nl: uitgaande|afschrijving|af:|afgeschreven:|met je pas|met uw pas|met je kaart|met je creditcard
af: uitgaande
sv: utgaende|uttag
nb: utgaende|trekk
da: udgaende|traek
fi: lahteva|tilioton|tililtasi|kortillasi|korttisi
et: valjaminev|teie kontolt|sinu kontolt|kaardiga
lv: izejosais|izejosa
lt: siunciamas|islaidos
pl: wychodzacy|wychodzaca|obciazenie|karta zakonczona|twoja karta|karta nr
cs: odchozi
sk: odchadzajuca|odchadzajuci|odpisanie
sl: odliv|poslani
hr: odljev|odlazna|odlazni
bs: odliv|odlazna
cnr: odliv|odlazna
sr: odliv|odlazna|одлив|одлазна
mk: одлив|odliv
bg: изходящ|изходящо|дебитен превод|izhodyasht
el: εξερχομενη|εξερχομενο
hu: kimeno|terheles|szamlajarol|kartyajaval|bankkartyajaval
ru: исходящий|исходящая|исходящее|списание|расход|ishodyashiy|spisanie
uk: вихідний|вихідна|списання|витрата
kk: шығыс|картаныздан|шотыныздан
uz: chiqim|чиқим|kartangizdan|hisobingizdan
az: mexaric|kartinizdan|hesabinizdan
tr: giden|kartinizdan|hesabinizdan|kartindan|hesabindan|kartiniz ile|kartinizla
mn: зарлага|zarlaga
ar: صادره|صادر|الصادره|الصادر
fa: برداشت
he: יוצאת
th: เงินออก|โอนออก
vi: tien ra|gd:-|gd: -|ps:-
id: keluar|debet|debit
ms: keluar|debit
zh-Hans: 转出|支出|付款方式|支付方式
zh-Hant: 轉出|匯出|支出|扣帳|付款方式|支付方式
ja: 出金|引落
ko: 출금
`);
exports.deposit = lines(`
en: deposit|cash deposit|direct deposit|cheque deposit|check deposit|mobile deposit
es: deposito|consignacion|ingreso
ca: ingres|diposit
pt: deposito
fr: depot|versement|remise de cheque
it: versamento|accredito
ro: depunere|alimentare
de: einzahlung|bareinzahlung
nl: storting
af: deposito
sv: insattning
nb: innskudd
da: indbetaling
fi: talletus|pano
et: sissemakse
lv: iemaksa
lt: inesimas
pl: wplata
cs: vklad
sk: vklad
sl: polog
hr: polog|uplata gotovine
sr: polog|uplata pazara|уплата готовине
bg: вноска|внасяне
sq: depozite|depozitim
el: καταθεση
hu: befizetes|keszpenzbefizetes
ru: пополнение|внесение|взнос наличных|popolnenie|vnesenie sredstv|vnesenie nalichnyh|vnesenie nalichnykh|vnesenie|vznos nalichnyh
uk: поповнення|внесення
kk: толықтыру
uz: to'ldirish|тўлдириш
tr: para yatirma|yatirma
ar: ايداع
he: הפקדה|הפקדת
id: setor|setoran|setor tunai
vi: nap tien|nop tien
th: ฝากเงิน|เงินฝาก
zh-Hans: 存款|存现
zh-Hant: 存款|存現
ja: お預け入れ|預入
sw: kuweka
`);

/** Extra words for the sheets' own meanings. */
exports.add = {
  neutralDone: lines(`
pl: opłacona|opłacone|opłacony|opłacono
cs: odeslali|jsme odeslali
fi: lähetettiin
sv: betalades|betaldes
tr: aktarıldı|aktarılmıştır
`),
  bill: lines(`
de: bankeinzug
en: giro deduction|giro debit|preauthorized debit|pre-authorised debit
`),
  transfer: lines(`
be: перавод|пераказ
eu: transferentzia
`),
  fee: lines(`
en: account maintenance fee|account fee|service charge|service charges|international transaction fee|foreign transaction fee|monthly account fee|incl tip|incl. tip|including tip|includes tip|inclusive of tip|tip of|tip included|gratuity of|incl gratuity
es: comisión de mantenimiento|cobro de comisión|comisión por|comisión de administración|comisión mantención|comisión de mantención|comisión mantenimiento|comisión por mantenimiento
pt: comissão de manutenção|comissão de manutenção de|taxa de manutenção
fr: frais de tenue de compte|frais bancaires|cotisation carte|commission d'intervention
it: canone mensile|spese di gestione|imposta di bollo
de: kartengebühr
nl: kosten betaalpakket|betaalpakket|pakketkosten|kosten rekening
nb: kortgebyr
fi: tilinhoitomaksu|korttimaksut
pl: opłata za prowadzenie konta|opłata za prowadzenie rachunku|opłata za kartę
cs: poplatek za vedení účtu
sk: poplatok za vedenie účtu
ro: comision administrare cont|comision de administrare
bg: такса обслужване|месечна такса|такса поддръжка
mk: надоместок за одржување
hr: naknada za vođenje računa|mjesečna naknada
sr: одржавање рачуна|održavanje računa
bs: održavanje računa
sl: vodenje računa
sq: tarifa mujore|mirëmbajtje llogarie
el: έξοδα τήρησης λογαριασμού
tr: hesap işletim ücreti|kart ücreti|yıllık kart ücreti|işlem ücreti
ru: плата за обслуживание
uk: обслуговування картки
be: камісія|плата за абслугоўванне
lt: komisinis mokestis|mėnesinis mokestis|aptarnavimo mokestis|komisinis|komisinį mokestį
ca: comissió de manteniment|quota
ka: მომსახურების საფასური
mn: үйлчилгээний хураамж|үйлчилгээний хөлс
vi: phí quản lý|phí duy trì
id: biaya bulanan|biaya
fil: bayad sa serbisyo
`),
  subscription: lines(`
en: auto debit|autodebit|auto-pay
es: cargo automático|débito automático|pago automático de|débito automático de
pt: débito automático|pagamento automático|débito direto|débito directo
it: addebito automatico|pagamento ricorrente|addebito ricorrente
de: dauerauftrag|wiederkehrende zahlung
nl: automatische incasso|automatische afschrijving
fi: suoraveloitus|toistuvaismaksu|e-laskun maksu
is: beingreiðsla|boðgreiðsla
pl: zlecenie stałe|polecenie zapłaty|płatność automatyczna
cs: trvalý příkaz|automatická platba
sk: trvalý príkaz|automatická platba|inkaso
hu: csoportos beszedés|állandó megbízás
ro: debitare directă|plată automată
bg: директен дебит|автоматично плащане|незабавно инкасо
mk: траен налог|автоматско плаќање
hr: trajni nalog|izravno terećenje|automatsko plaćanje
sr: трајни налог|trajni nalog|аутоматско плаћање|automatsko plaćanje|direktno zaduženje
bs: trajni nalog|automatsko plaćanje
sl: trajnik|trajni nalog|direktna obremenitev|direktna bremenitev
sq: debitim direkt|urdhër i përhershëm|pagesë automatike
el: πάγια εντολή|πάγια χρέωση|άμεση χρέωση|αυτόματη πληρωμή
tr: otomatik tahsilat|otomatik ödeme talimatı
ru: автосписание
uk: автосписання
be: аўтаплацеж|рэгулярны плацеж
et: püsikorraldus|otsekorraldus|püsimakse
lv: automātiskais maksājums
lt: tiesioginis debetas|automatinis mokėjimas
ca: domiciliació|rebut domiciliat|càrrec automàtic
ka: პირდაპირი დებეტი
hy: ավտովճարում|ավտոմատ վճարում
kk: тұрақты төлем
uz: avtomatik to'lov
ar: خصم مباشر|الخصم المباشر|خصم تلقائي|الدفع التلقائي|السداد التلقائي|دفع تلقائي
he: הוראת קבע|חיוב אוטומטי|תשלום אוטומטי
fa: پرداخت خودکار|برداشت خودکار
ur: آٹو ڈیبٹ|خودکار ادائیگی
hi: ऑटो डेबिट|ऑटो-पे|स्वचालित भुगतान
bn: অটো ডেবিট|অটো পেমেন্ট
id: autodebit|auto debet|debit otomatis|pembayaran otomatis
ms: autodebit|auto debit|debit terus|arahan tetap|bayaran automatik
vi: thanh toán tự động|trích nợ tự động|ủy nhiệm thu
th: หักบัญชีอัตโนมัติ|ตัดบัญชีอัตโนมัติ|ชำระอัตโนมัติ
fil: auto-debit|awtomatikong bayad
zh-Hans: 自动扣款|自动扣费|代扣
zh-Hant: 自動扣繳|自動扣款|自動轉帳|自動轉賬|代繳
ja: 口座振替|自動引落|自動引き落とし|自動引落し|自動支払い
ko: 자동이체|자동납부
af: debietorder|aftrekorder
`),
  loan: lines(`
de: kreditantrag|darlehensantrag|ratenkredit|rahmenkredit|sofortkredit|konsumkredit|autokredit|kreditanfrage|kreditwunsch|darlehen|privatkredit|onlinekredit|dispokredit|dispo
nl: leningaanvraag|kredietaanvraag|persoonlijke lening
sv: lan ansokan|laneansokan|lanelofte|privatlan|billan|bolan
nb: lanesoknad|forbrukslan|boliglan|billan
da: laneansogning|boliglan|billan|kviklan
fi: lainahakemus|lainahakemuksesi|asuntolaina|kulutusluotto
hu: kolcsonkerelem|hitelkerelem|hitelkerelme|szemelyi kolcson|kolcson|kolcsone|kolcsont|hitel|hitele|hitelt
et: laenutaotlus|laenutaotlust|laenuleping|laen|laenu
pl: pozyczka|pozyczki|pozyczke|kredyt|kredytu|wniosek kredytowy|wniosek o kredyt
cs: pujcka|pujcku|pujcky|uver|uveru
sk: pozicka|pozicku|pozicky|uver|uveru
hr: kredit|kredita|zajam|zajma|pozajmica|pozajmice
bs: kredit|kredita|zajam|zajma|pozajmica|pozajmice
sr: kredit|kredita|zajam|zajma|pozajmica|pozajmice
cnr: kredit|kredita|zajam|zajma|pozajmica|pozajmice
sl: kredit|kredita|posojilo|posojila
mk: кредит|кредитот|заем
bg: вашият кредит|потребителски кредит|бърз кредит|заем|заемът
ro: imprumut|imprumutul|creditul tau|creditul dvs|creditul dumneavoastra|creditul de|credit de nevoi personale|cererea de credit
lv: aizdevums|aizdevuma|kredits
lt: paskola|paskolos|kreditas
uk: кредит|кредиту|позика|позику|позики
be: крэдыт|пазыка
sq: kredia|hua|huaja|huaja juaj
el: δανειο|δανειου
gl: prestamo|hipoteca
`),
  account: lines(`
fr: compte de depot|compte depot
en: spending account|your spending account|checking account|everyday checking|everyday account
eu: kontua|kontuan|kontutik
gu: ખાતામાંથી|ખાતામાં|ખાતા|ખાતું
pa: ਖਾਤੇ|ਖਾਤਾ
kn: ಖಾತೆಯಿಂದ|ಖಾತೆಗೆ|ಖಾತೆ
ml: അക്കൗണ്ടിൽ നിന്ന്|അക്കൗണ്ടിൽ|അക്കൗണ്ട്
te: ఖాతా నుండి|ఖాతాలో|ఖాతా
ckb: هەژمارەکەت|هەژمار|حسابەکەت
`),
  cardPayment: lines(`
ru: погашение задолженности|погашена задолженность|погашение кредитной карты|погашение долга по карте
`),
  fromPerson: lines(`
ro: din contul|din cont
pt: da|do|da conta
es: desde|del|de la cuenta|desde la cuenta
it: dal|dalla|dai|dal conto
fr: depuis|du compte
zh-Hant: 由賬戶|由戶口|由帳戶|由您|由閣下|從賬戶|從戶口|從帳戶|從您
zh-Hans: 由账户|由您|从账户|从您
pl: z rachunku|z konta
cs: z uctu
sk: z uctu
ru: со счета
uk: з рахунку
de: vom konto|von konto
nl: van rekening
sv: fran konto
nb: fra konto
da: fra konto
hr: s racuna|sa racuna
sr: sa racuna|са рачуна
vi: tu tk|tu tai khoan
id: dari rekening
el: απο λογαριασμο
ar: من حساب
fi: maksajalta|lähettäjältä
si: ගෙන්|වෙතින්
ja: さんから|様から|さまから|ちゃんから|くんから
ko: 님으로부터|님에게서
`),
  cash: lines(`
en: withdraw|withdrew|atm withdrawal|cash withdrawal
ru: poluchenie nalichnymi|poluchenie nalichnykh|получение наличных|выдача наличных|vydacha nalichnyh|vydacha nalichnykh|снятие наличных|снятие в банкомате
it: prelievo bancomat|prelievo allo sportello|prelievo sportello|prelievo di contante|prelievo contanti|allo sportello|sportello atm
ro: retragere numerar|retragere de numerar|retragere bancomat|retragere atm
bg: теглене на atm|теглене от банкомат|теглене на каса|теглене на пари
mk: подигање на готовина|подигање од банкомат
sr: подизање новца|podizanje novca
bs: podizanje novca
sl: dvig na bankomatu|gotovinski dvig
el: ανάληψη μετρητών|ανάληψη από ατμ|ανάληψη από atm
uk: зняття в банкоматі
be: зняцце наяўных|выдача наяўных|наяўныя
tr: para çekimi|nakit çekme
az: nağd pul çıxarma|nağd vəsaitin çıxarılması
is: úttekt|úttekt í hraðbanka
et: sularaha väljamakse|väljamakse automaadist
lv: naudas izņemšana|skaidras naudas izņemšana|skaidrās naudas izņemšana
lt: išgryninimas
sq: tërheqje atm|tërheqje kesh|tërheqje parash
ca: retirada de caixer|retirada
ka: თანხის განაღდება|ნაღდი ფულის გატანა
hy: կանխիկացում բանկոմատից
kk: қолма-қол ақша алу|ақша шешу
ky: накталай акча алуу|акча чечүү
uz: naqd pul yechish|pul yechish
mn: бэлэн мөнгө авалт|бэлэн мөнгө авлаа|бэлнээр авлаа
vi: rút tiền mặt|rút tiền atm
ms: pengeluaran tunai|pengeluaran wang|keluaran tunai
`),
  limit: lines(`
ru: использовано|ispolzovano|в т.ч. кредит|в том числе кредит|v t.ch. kredit|v tom chisle kredit|кредитный лимит|kreditny limit
fr: decouvert autorise|montant autorise
`),
  purchase: lines(`
ar: عمليه انترنت|عمليه عبر الانترنت|عمليه نقاط البيع|عمليه شراء|لقد أنفقت|أنفقت|قمت بشراء|لقد اشتريت|قمت بعملية شراء|دفع بدون تلامس|دفعة بدون تلامس|شراء بدون تلامس|الدفع بدون تلامس|عملية لا تلامسية
bg: покупката|похарчихте|похарчи|купихте|пазарувахте|направихте покупка|безконтактно плащане|безконтактна покупка
mk: купувањето|потрошивте|потроши|купивте|бесконтактно плаќање|бесконтактна трансакција
en: you spent|you have spent|you've spent|you bought|you just spent|you purchased|contactless payment|contactless purchase|contactless transaction|tap to pay
es: gastaste|has gastado|usted gastó|compraste|has comprado|hiciste una compra|has hecho una compra|realizaste una compra|has realizado una compra|pago sin contacto|pago contactless|compra sin contacto|compra contactless|gasto en|gasto de|gasto con tarjeta
pt: você gastou|gastaste|você comprou|compraste|você fez uma compra|fizeste uma compra|realizaste uma compra|você realizou uma compra|pagamento contactless|pagamento por aproximação|compra por aproximação|pagamento sem contacto|compra contactless|compra no crédito|compra no débito|compra no crédito de|compra no débito de|compra com crédito|compra com débito|compra a crédito|compra a débito|gasto|gasto de|gasto em|gasto no cartão
fr: vous avez dépensé|tu as dépensé|vous avez acheté|tu as acheté|vous avez effectué un achat|paiement sans contact|achat sans contact
it: hai speso|ha speso|hai acquistato|hai comprato|hai fatto un acquisto|hai effettuato un acquisto|pagamento contactless|acquisto contactless|pagamento senza contatto|transazione contactless
de: ausgegeben|eingekauft|gekauft|kontaktlose zahlung|kontaktlose kartenzahlung|kontaktloses bezahlen|kontaktlos bezahlt
nl: uitgegeven|gekocht|gepind|contactloze betaling|contactloos betaald|contactloze aankoop|je spendeerde|je gaf uit|u gaf uit|je hebt uitgegeven
da: du har brugt|du brugte|du har handlet for|du har handlet|du har købt|du købte|kontaktløst køb
nb: du har brukt|du brukte|du har handlet for|du har handlet|du handlet for|du har kjøpt|du kjøpte|kontaktløst kjøp
sv: du har handlat för|du har handlat|du handlade för|du handlade|du har köpt|du köpte|du har spenderat|du spenderade|kontaktlös betalning
fi: käytit|olet käyttänyt|ostit|olet ostanut|lähimaksuosto
is: þú eyddir|þú hefur eytt|þú keyptir|þú hefur keypt|þú verslaðir|greiðsla með korti|kortagreiðsla|kortafærsla|greitt með korti
pl: wydałeś|wydałaś|wydano|kupiłeś|kupiłaś|zrobiłeś zakupy|zrobiłaś zakupy|płatność zbliżeniowa|transakcja zbliżeniowa|zakup zbliżeniowy
cs: utratili jste|utratil jste|utratila jste|utratil jsi|utratila jsi|nakoupili jste|nakoupil jste|nakoupila jste|nakoupil jsi|bezkontaktní platba|bezkontaktní nákup
sk: minuli ste|minul si|minula si|utratili ste|nakúpili ste|nakúpil si|nakúpila si|kúpili ste|bezkontaktná platba|bezkontaktný nákup
hu: költöttél|elköltöttél|ön költött|ön elköltött|vásároltál|ön vásárolt|vettél|érintéses fizetés|érintőkártyás fizetés|érintéses vásárlás
ro: ai cheltuit|ați cheltuit|ai cumpărat|ați cumpărat|ai făcut o cumpărătură|ați efectuat o cumpărătură|plată contactless|tranzacție contactless|cumpărătură|cumpărătura|achiziție
hr: potrošili ste|potrošio si|potrošila si|kupili ste|kupio si|kupila si|obavili ste kupnju|beskontaktno plaćanje|beskontaktna kupnja|beskontaktna transakcija|kartična transakcija|kartično plaćanje|kartična kupnja
sr: потрошили сте|potrošili ste|потрошио си|потрошила си|купили сте|kupili ste|beskontaktno plaćanje|бесконтактно плаћање|beskontaktna transakcija|бесконтактна трансакција|kartična transakcija|kartično plaćanje|картична трансакција|картично плаћање
bs: potrošili ste|potrošio si|potrošila si|kupili ste|beskontaktno plaćanje|beskontaktna transakcija|kartična transakcija|kartično plaćanje
cnr: potrošili ste|kupili ste|beskontaktno plaćanje
sl: porabili ste|zapravili ste|kupili ste|porabil si|porabila si|opravili ste nakup|brezstično plačilo|brezstični nakup|brezkontaktno plačilo|kartično plačilo|kartična transakcija|kartični nakup
uk: ви витратили|витратили|витрачено|ви купили|ви придбали|безконтактна оплата|безконтактний платіж|безконтактна покупка
be: вы выдаткавалі|выдаткавана|вы патрацілі|вы купілі|бескантактавая аплата|бескантактавы плацеж|аплата карткай|аплата картай|аплата карткі|аплата|пакупка|купля|новая аплата
ru: вы потратили|потрачено|вы купили|вы совершили покупку|ты потратил|ты потратила|бесконтактная оплата|бесконтактный платёж|бесконтактная покупка
el: ξοδέψατε|ξόδεψες|αγοράσατε|αγόρασες|κάνατε αγορά|έκανες αγορά|κάνατε μια αγορά|ανέπαφη συναλλαγή|ανέπαφη πληρωμή|ανέπαφη αγορά
sq: keni shpenzuar|ke shpenzuar|shpenzuat|keni blerë|ke blerë|bletë|pagesë pa kontakt|pagesa pa kontakt|pagesë kontaktless
et: kulutasid|kulutasite|ostsid|ostsite|oled kulutanud|viipemakse|viipekaardimakse
lv: jūs iztērējāt|iztērējāt|tu iztērēji|iztērēji|nopirkāt|jūs nopirkāt|bezkontakta maksājums|bezkontakta pirkums|jūs samaksājāt|samaksājāt
lt: išleidote|išleidai|nusipirkote|pirkote|apsipirkote|jūs išleidote|bekontaktis mokėjimas|bekontaktis atsiskaitymas|atsiskaitymas
ca: has gastat|heu gastat|vas gastar|has comprat|heu comprat|pagament sense contacte|compra sense contacte|pagament contactless
gl: gastaches|gastou vostede|mercaches|compraches|pagamento sen contacto|compra sen contacto
tr: harcadın|harcadınız|harcama yaptınız|harcama yaptın|satın aldınız|satın aldın|alışveriş yaptın|alışveriş yaptınız|temassız ödeme|temassız işlem|temassız alışveriş|temassız harcama
az: xərclədiniz|xərclədin|alış-veriş etdiniz|alış-veriş etdin|satın aldınız|satın aldın|təmassız ödəniş|təmassız əməliyyat|alış-veriş|alış veriş|alışveriş
kk: жұмсадыңыз|сіз жұмсадыңыз|сатып алдыңыз|түйіспесіз төлем|байланыссыз төлем
ky: сарптадыңыз|сиз сарптадыңыз|сатып алдыңыз
uz: sarfladingiz|siz sarfladingiz|xarid qildingiz|kontaktsiz to'lov
tg: шумо харҷ кардед|харҷ кардед|харид кардед
mn: та зарцууллаа|зарцуулсан|та худалдан авалт хийлээ|худалдан авалт хийлээ|картаар төлсөн
ka: დახარჯეთ|თქვენ დახარჯეთ|დახარჯე|იყიდეთ|შეიძინეთ|უკონტაქტო გადახდა
hy: դուք ծախսեցիք|ծախսեցիք|գնեցիք|դուք գնեցիք|անհպում վճարում|քարտով վճարում|վճարում քարտով|նոր վճարում|քարտով գնում
af: jy het spandeer|spandeer|jy het gekoop|bestee|kontaklose betaling|kontaklose aankoop
id: kamu belanja|anda berbelanja|kamu berbelanja|berbelanja|anda telah berbelanja|anda membelanjakan|kamu membelanjakan|anda bertransaksi|kamu bertransaksi|pembayaran nirsentuh|pembayaran tanpa sentuh|transaksi contactless|pembayaran contactless|pembayaran nirkontak
ms: anda berbelanja|anda telah berbelanja|anda membelanjakan|anda telah membelanjakan|anda telah membeli|bayaran tanpa sentuh|pembayaran tanpa sentuh|transaksi tanpa sentuh
vi: bạn đã chi tiêu|bạn vừa chi tiêu|bạn đã chi|quý khách đã chi tiêu|quý khách vừa chi tiêu|bạn đã mua|bạn vừa mua|đã chi tiêu|thanh toán không tiếp xúc|thanh toán không chạm|thanh toán contactless|thanh toán một chạm
fil: gumastos ka|nakabili ka|bumili ka|namili ka
th: คุณใช้จ่าย|คุณได้ใช้จ่าย|ท่านใช้จ่าย|คุณซื้อ|คุณได้ซื้อ|แตะจ่าย|ชำระแบบไร้สัมผัส|การชำระเงินแบบไร้สัมผัส
zh-Hans: 您消费|你消费|您已消费|你已消费|您消费了|你消费了|您购买了|非接触支付|感应支付|挥卡支付
zh-Hant: 您消費|您已消費|你消費|你已消費|您購買了|您消費了|感應付款|非接觸式支付|拍卡付款
ja: 利用しました|利用されました|ご利用されました|買い物をしました|お買い物をしました|購入しました|使いました|タッチ決済|非接触決済
ko: 사용했어요|사용하셨습니다|사용했습니다|썼어요|결제했어요|결제하셨습니다|결제했습니다|구매했어요|구매하셨습니다|비접촉 결제|터치 결제|컨택리스 결제
hi: आपने खर्च किए|आपने ख़र्च किए|खर्च किए|आपने खरीदारी की|खरीदारी की|संपर्क रहित भुगतान|कॉन्टैक्टलेस भुगतान
bn: আপনি খরচ করেছেন|খরচ করেছেন|কেনাকাটা করেছেন|আপনি কেনাকাটা করেছেন|কন্টাক্টলেস পেমেন্ট
ur: آپ نے خرچ کیے|خرچ کیے|آپ نے خریداری کی|خریداری کی
fa: خرج کردید|شما خرج کردید|خرید کردید|شما خرید کردید|خرید انجام دادید|پرداخت بدون تماس|پرداخت غیرتماسی
he: הוצאת סכום|קנית ב|רכשת ב|ביצעת רכישה|ביצעת עסקה|ביצעת קנייה|תשלום ללא מגע|עסקה ללא מגע
ne: तपाईंले खर्च गर्नुभयो|खर्च गर्नुभयो|किन्नुभयो|खरिद गर्नुभयो
si: ඔබ වියදම් කළා|ඔබ මිලදී ගත්තා|මිලදී ගන්නා ලදී|වියදම් කළා|වියදම් කර ඇත|වියදම් කරන ලදී|වියදම් විය
ta: செலவழித்தீர்கள்|நீங்கள் செலவழித்தீர்கள்|வாங்கினீர்கள்|நீங்கள் வாங்கினீர்கள்
te: ఖర్చు చేశారు|మీరు ఖర్చు చేశారు|కొనుగోలు చేశారు|మీరు కొనుగోలు చేశారు
km: អ្នកបានចំណាយ|លោកអ្នកបានចំណាយ|អ្នកបានទិញ
lo: ທ່ານໄດ້ໃຊ້ຈ່າຍ|ທ່ານໃຊ້ຈ່າຍ|ທ່ານໄດ້ຊື້
my: သုံးစွဲခဲ့သည်|ဝယ်ယူခဲ့သည်|သုံးစွဲခဲ့ပါသည်|ဝယ်ယူခဲ့ပါသည်
am: አውጥተዋል|ገዝተዋል|ወጪ አድርገዋል
sw: umetumia|ulitumia|umenunua|ulinunua|malipo bila kugusa
so: waxaad ku bixisay|waxaad iibsatay|waxaad isticmaashay
rw: mwakoresheje|waguze|mwaguze
rn: mwakoresheje|mwaguze
ht: ou depanse|ou achte
mg: nandany ianao|nividy ianao
pap: bo a gasta|bo a kumpra
eu: erosketa|erosi duzu
`),
  toPerson: lines(`
ro: in contul|in cont
fr: vers|a destination de|au profit de
zh-Hant: 至
fi: saajalle|vastaanottajalle
hu: részére|számára|javára
ru: для
si: වෙත
ja: さんに|様に|さまに|ちゃんに|くんに|さんへ|さまへ|さん宛|様宛
ko: 님에게|님께
`),
  debitNoun: lines(`
ar: كاش باك عكس|عكس كاش باك|عكس استرجاع نقدي|عكس الاسترجاع النقدي|بين حساباتك|بين حساباتي|مدفوعات|خصم مباشر
ru: пополнение копилки|пополнение вклада|popolnenie vklada|perevod s karty|перевод с карты|перевод со счета|perevod so scheta|перевод между своими счетами|между своими счетами|между счетами|poluchenie nalichnymi|poluchenie nalichnykh|получение наличных|выдача наличных|vydacha nalichnyh|vydacha nalichnykh
en: deduction of|charge on your|debit transfer|debit local transfer|debit internal transfer|debit of|debit alert|debit transaction|debit posted|debit on|between your accounts|between my accounts|between own accounts|own account transfer|charge over set limit|mobile recharge|airtime purchase|airtime topup|airtime top-up|repayment|repayment of|loan repayment|loan repayment of|transaction with|transaction at
es: entre tus cuentas|entre sus cuentas|entre mis cuentas
fr: entre vos comptes|entre mes comptes|entre tes comptes|débit
pt: entre suas contas|entre as suas contas|entre contas|compra no crédito de|compra no débito de|compra a crédito de|compra com crédito de
de: zwischen ihren konten|zwischen deinen konten|eigenubertrag|umbuchung
it: tra i tuoi conti|tra i suoi conti|giroconto
tr: hesaplariniz arasi|hesaplar arasi|kendi hesabiniza
zh-Hans: 付款金额|支付金额|消费金额
zh-Hant: 付款金額|支付金額|消費金額
nl: domiciliëring|automatische incasso
lv: skaidras naudas izņemšana
lt: grynųjų išėmimas|grynųjų pinigų išėmimas
mn: бэлэн мөнгө авалт
th: จ่าย
`),
  creditNoun: lines(`
he: זיכוי
ar: تصحيح سحب نقدي|تصحيح سحب|تصحيح شراء|تصحيح عملية|عكس عملية شراء|اضافه اموال|اضافه مبلغ|تغذيه محفظه|تغذيه المحفظه|شحن محفظه|شحن المحفظه|استلام|حواله عكسيه|تحويل عكسي|مستحقات اخري من صاحب العمل|مستحقات من صاحب العمل
ru: postupleniye|postuplenie|postupleniya|поступление|пополн|popoln|пополнен|капитализация|проценты на вклад|выплата процентов|начисление процентов
en: account funding|adding money to account|adding money|money added|wallet top up|wallet topup|wallet top-up|internal income|top up to wallet|credit transfer|credit local transfer|credit internal transfer|credit transfer local|credit transfer internal|credit on|a credit of|credit of|credit alert|credit posted|credit transaction|interest earned|interest paid|interest credited|interest payment
fr: credit de|credit sur votre|versement de|virement recu|remise de cheque
es: abono de|abono en|abono por|ingreso de|deposito de|credito de|crédito nómina|crédito de nómina|crédito pensión|crédito por transferencia|abono pensión|abono de pensión|abono nómina
pt: credito de|deposito de|credito em|crédito de vencimento|crédito de ordenado|crédito inss|crédito do inss|crédito salário|crédito de salário|crédito benefício|crédito de benefício|crédito fgts|crédito do fgts|crédito pix|crédito ted|crédito doc|crédito de proventos|crédito pensão|crédito de pensão|crédito aposentadoria
it: accredito di|accredito
de: gutschrift|gutschrift von|geldeingang|zahlungseingang|eingang
zh-Hans: 收款金额|到账金额|入账金额
zh-Hant: 收款金額|入帳金額
pl: wplyw na konto|wplyw srodkow|wplyw
tr: maaş ödemeniz|maaş ödemesi
`),
  refund: lines(`
en: merchant return|purchase return|return transaction|reverse transaction|reverse purchase|purchase reversal|transaction reversal|payment reversal|reversal of|merchandise return|transfer returned|returned with ref|returned to your|funds returned|returned the purchase|returned your purchase|returned the amount|returned the money|returned your money
ar: تصحيح سحب|تصحيح عملية|تصحيح شراء|عكس عملية|عكس شراء|عملية عكسية|حواله عكسيه|تحويل عكسي
es: ha devuelto|han devuelto|te han devuelto|devuelto
ko: 승인취소|결제취소|취소승인|매출취소|거래취소
el: επιστροφή χρημάτων|επιστροφή ποσού
ru: возврат средств|возврат денег|возврат покупки
uk: повернення коштів|повернення грошей|повернення покупки
ja: ご返金
lv: naudas atmaksa
lt: pinigų grąžinimas
et: raha tagasi
sq: kthim parash
ca: abonament
mn: мөнгөн буцаалт|буцаагдлаа
be: вяртанне|вяртанне сродкаў|вернута
de: zurückerstattet|rückerstattet|zurückgezahlt|zurück erstattet
`),
  salary: lines(`
ar: من جهة العمل|من جهة عملك|جهة العمل|صاحب العمل|مستحقات اخري|تحويل مرتب|المرتب|مرتبات|مرتب شهر|صرف مرتب|اضافة مرتب
pt: crédito de vencimento|vencimento creditado|crédito de ordenado|transferência de vencimento|pagamento de vencimento
fr: virement de salaire|virement salaire
hr: plaće|plaću|uplata plaće
sr: плате|плату|исплата зараде|uplata plate|уплата плате|plate|platu|zarade|zaradu|uplata zarade|зараде|зараду|уплата зараде
bs: plate|platu|uplata plate|plaće
sl: plače|plačo|nakazilo plače|prejem plače
mk: исплата на плата|плати|уплата на плата
bg: работна заплата
sk: výplatu
cs: výplatu
tr: maaş ödemesi|maaş ödemeniz
az: əməkhaqqı
hy: աշխատավարձը
kk: еңбекақы
ky: айлык
uz: oylik|maosh
lv: darba alga
is: laun hafa borist
be: зарплата|заработная плата|аванс
`),
  available: lines(`
ru: dostupnaya summa|доступная сумма|dostupno
en: available funds|funds available|available to spend|avlbl|avlbl amt|avlbl bal|avbl bal
`),
  debitDone: lines(`
en: has gone out|went out|gone from|has left|left your account|taken from|collected from|used your card|card used|is debited|debited with|debited by|bought|purchased|withdrawn from|you sent|you've paid|you paid|swiped|tapped|auto-debited|auto debited|autopaid|billed to your|has been billed to|was billed to|you've sent|you have sent|has received your|have received your transfer|withdraw ksh|withdraw tsh|withdraw ugx|has been collected|was collected|collected by|you wired|you remitted|have used your debit card|have used your credit card|have used your card|card was used|card has been used|card is used|was used for|was used at|you spent|you have spent|you've spent|you bought|you just spent|you purchased|you have paid|you withdrew|you've withdrawn|you have withdrawn|you just paid
es: has pagado|pagaste|reintegro en cajero|reintegro cajero|reintegro de efectivo|reintegro efectivo|hiciste|has enviado|enviaste|retiraste|has retirado|compraste|gastaste|se debito|se cargo|se cobro|se rebajo|se retiro|se descontaron|se desconto|debitamos|cobramos|cargamos|debitado|cargado|cobrado|descontado|se ha cargado|se ha realizado un cargo|te cobramos|transferiste|has transferido|has gastado|realizaste|cargado en|abonaste|hemos atendido|recibo atendido|atendido el recibo|has hecho una compra|has hecho un pago|has hecho una transferencia|has realizado una compra|has realizado un pago|usted gastó|hiciste una compra|realizaste una compra|sacaste|has sacado|se hizo un cargo|se ha hecho un cargo|se realizó un cargo|se efectuó un cargo|se aplicó un cargo|se hizo un retiro|se realizó un retiro|pagada|pagadas|pagados|cobrada|cobradas
ca: has pagat|s'ha carregat|has enviat|has retirat|carregat|has gastat|heu gastat|vas gastar|has comprat|heu comprat|heu pagat|has tret|heu enviat|has transferit
pt: pagaste|pagou|enviaste|voce pagou|voce enviou|voce transferiu|voce gastou|foi debitado|foi debitada|debitamos|cobramos|sacou|voce sacou|saiu da conta|saiu da sua conta|foi cobrado|descontado|gastaste|transferiste|foi levantado|levantaste|levantado|levantando|levantou|você gastou|você fez uma compra|fizeste uma compra|realizaste uma compra|você realizou uma compra|você pagou|você sacou|você retirou|você enviou|você transferiu|você fez um pix|fizeste uma transferência|você fez uma transferência|cobrança paga|paga com seu cartão|paga com o seu cartão|paga com cartão|pago com seu cartão|boleto pago
fr: vous avez paye|tu as paye|vous avez envoye|tu as envoye|vous avez retire|vous avez depense|a ete debite|a ete debitee|a ete preleve|a ete prelevee|nous avons preleve|payes|debites|retires|tu as dépensé|tu as acheté|vous avez effectué un achat|vous avez payé|tu as payé|vous avez réglé|tu as réglé|vous avez retiré|tu as retiré|tu as viré|tu as transféré
it: hai pagato|hai speso|hai prelevato|hai trasferito|abbiamo addebitato|e stato addebitato|scalato|scalati|prelevato|detratto|ha speso|hai acquistato|hai comprato|hai fatto un acquisto|hai effettuato un acquisto|ha pagato|ha prelevato|ha inviato|hai bonificato
ro: ai platit|ai trimis|ai retras|a fost debitat|a fost retrasa|s-au retras|debitat|debitata|achitat|ati platit|ati trimis|ati retras|a fost retinut|ai cheltuit|ați cheltuit|ai cumpărat|ați cumpărat|ai făcut o cumpărătură|ați efectuat o cumpărătură|ai plătit|ați plătit|ați retras|ai transferat|ați transferat
de: haben sie bezahlt|hast du bezahlt|wurde belastet|wurden abgebucht|wurde abgebucht|abgezogen|gezahlt|ausgegeben|geld gesendet|eingekauft|gekauft
nl: afgeschreven|betaald|je hebt betaald|je betaalde|opgenomen|gepind|uitgegeven|overgemaakt naar|gekocht|verstuurd|u betaalde|u hebt betaald|je rekende af|je spendeerde|je gaf uit|u gaf uit|je hebt uitgegeven|je stuurde|u stuurde|je hebt gestuurd|je maakte over|u maakte over|je haalde af|je nam op|u nam op
af: afgetrek|gedebiteer|onttrek|jy het betaal|jy het spandeer|spandeer|jy het gekoop|bestee|jy het onttrek|jy het gestuur|jy het oorgeplaas|betaal|het betaal|jy het bestee
sv: du betalade|du har betalat|har dragits|draget|debiterats|uttaget|dragits|du har swishat|har swishat|du swishade|swishade|du har handlat för|du har handlat|du handlade för|du handlade|du har köpt|du köpte|du har spenderat|du spenderade|du har tagit ut|du tog ut|du skickade|du har överfört|du överförde
nb: du betalte|du har betalt|er trukket|belastet|trukket|tatt ut|du har vippset|har vippset|du vippset|vippset|du har handlet for|du har handlet|du handlet for|du har kjøpt|du kjøpte|du har tatt ut|du tok ut|du har overført|du overførte
da: du betalte|du har betalt|er trukket|haevet|trukket|du har sendt|du har overført|du brugte|du har handlet for|du har handlet|du har købt|du købte|du har hævet|du hævede|du sendte|du overførte
fi: maksoit|olet maksanut|on veloitettu|veloitettu|nostettu|lahetit|veloitimme|olet käyttänyt|olet ostanut|olet nostanut|olet siirtänyt
et: maksid|debiteeriti|voeti valja|tasusid|debiteeritud|kulutasid|kulutasite|ostsid|ostsite|oled kulutanud|maksite|sa maksid|te maksite|võtsid välja|võtsite välja|saatsid|saatsite|kandsid üle|kandsite üle
lv: samaksaji|debetets|iznemts|noskaitits|jus samaksajat|jūs iztērējāt|iztērējāt|tu iztērēji|iztērēji|nopirkāt|jūs nopirkāt|samaksājāt|jūs izņēmāt|izņēmāt|izņēmi|jūs nosūtījāt|nosūtījāt|nosūtīji|pārskaitījāt|pārskaitīji|jūs samaksājāt|ieturēta|ieturēts|ieturēti|ieturētas
lt: sumokejai|sumokejote|nurasyta|nuskaiciuota|isgryninta|debetuota|išleidote|išleidai|nusipirkote|pirkote|apsipirkote|jūs išleidote|apmokėjote|išgryninote|išsiėmėte|pervedei|išsiuntei|atsiskaityta|atsiskaitėte|atsiskaitei|atsiskaičiau|atsiskaitėt
pl: zaplaciles|zaplacilas|wydales|wydalas|wyplaciles|pobralismy|potracono|odjeto|kupiles|wydano|wydal|wydala|przelałeś|przelałaś|zapłaciłeś|zapłaciłaś|kupiłaś|zrobiłeś zakupy|zrobiłaś zakupy|wypłaciłaś
cs: zaplatili jste|zaplatil jsi|odeslali jste|strhli jsme|strzeno|odepsano|vybrali jste|odecteno|utratili jste|utratil jste|utratila jste|utratil jsi|utratila jsi|nakoupili jste|nakoupil jste|nakoupila jste|nakoupil jsi|platili jste|vybral jsi|vybrala jsi|poslali jste|poslal jsi|poslala jsi|převedli jste|zaplacených|uhrazených|bylo zaplaceno|bylo uhrazeno|stržených|vybraných|odeslaných|bylo strženo|bylo vybráno|bylo odesláno|odešla platba|odešla částka|odešlo
sk: zaplatili ste|zaplatil si|odoslali ste|stiahli sme|strhnute|odpisane|vybrali ste|odpocitane|minuli ste|minul si|minula si|utratili ste|nakúpili ste|nakúpil si|nakúpila si|kúpili ste|zaplatila si|vybral si|vybrala si|poslal si|poslala si|previedli ste|zaplatených|zaplatená|uhradených|bolo zaplatených|bolo zaplatené|bolo uhradených|stiahnutých|strhnutých|vybratých|poslaných|odoslaných|bolo stiahnutých|bolo strhnutých|bolo vybratých|odišla platba|odišla suma|odišlo
sl: placali ste|placal si|odtegnili|dvignili|bremenili smo|poslali ste|porabili ste|zapravili ste|kupili ste|porabil si|porabila si|opravili ste nakup|dvignili ste|nakazali ste|plačala si
hr: platili ste|platio si|skinuto|podignuto|naplaceno|poslali ste|terecen|terecena|umanjen|si poslao|si poslala|poslao si|poslala si|platio si|platila si|poslao novac|uputio si|potrošili ste|potrošio si|potrošila si|kupili ste|kupio si|kupila si|obavili ste kupnju|uplatili ste|prebacili ste
bs: platili ste|skinuto|podignuto|naplaceno|poslali ste|zaduzen|zaduzena|si poslao|si poslala|poslao si|poslala si|platio si|platila si|poslao novac|uputio si|potrošili ste|potrošio si|potrošila si|kupili ste|uplatili ste|prebacili ste
cnr: platili ste|skinuto|podignuto|naplaceno|poslali ste|zaduzen|si poslao|si poslala|poslao si|poslala si|platio si|platila si|poslao novac|uputio si|potrošili ste|kupili ste|uplatili ste
sr: platili ste|skinuto|podignuto|naplaceno|poslali ste|zaduzen|zaduzena|скинуто|подигнуто|наплаћено|задужен|si poslao|si poslala|poslao si|poslala si|platio si|platila si|poslao novac|uputio si|потрошили сте|potrošili ste|потрошио си|потрошила си|купили сте|kupili ste|подигли сте|уплатили сте|uplatili ste|пребацили сте|prebacili ste
mk: плативте|исплатено|задолжена|повлечени|наплатено|plativte|zadolzena|потрошивте|потроши|купивте|подигнавте|префрливте
bg: платихте|изтеглихте|задължена|удържана|удържани|таксувана|платихте с|zadalzhena|platihte|похарчихте|похарчи|купихте|пазарувахте|направихте покупка|преведохте|наредихте превод
sq: ju paguat|keni paguar|u debitua|u terhoq|ju derguat|u zbrit|keni shpenzuar|ke shpenzuar|shpenzuat|keni blerë|ke blerë|bletë|ke paguar|keni tërhequr|ke tërhequr|tërhoqët|keni dërguar|ke dërguar|keni transferuar|transferuat
el: πληρωσατε|πληρωσες|χρεωθηκε|χρεωθηκαν|στειλατε|εστειλες|αφαιρεθηκε|ξοδεψατε|εγινε χρεωση|ξόδεψες|αγοράσατε|αγόρασες|κάνατε αγορά|έκανες αγορά|κάνατε μια αγορά|κάνατε ανάληψη|έκανες ανάληψη|μετέφερες
hu: fizettel|fizetett|levontuk|elkoltottel|leemeltuk|felvettel|utaltal|kifizettel|terheltuk|terheltunk|elküldtél|elküldött ön|átutaltál|átutalt ön|utaltál|küldtél|költöttél|ön költött|ön elköltött|vásároltál|ön vásárolt|vettél|ön fizetett|ön kifizetett|kivettél|ön felvett|ön küldött|ön átutalt
ru: списали|вы оплатили|вы потратили|вы сняли|удержано|удержана|вы заплатили|потрачено|списано|snyato|vy oplatili|vy pereveli|уменьшен на|деньги отправились|отправились|вы перевели|перевели|вы отправили|вы перечислили|вы успешно отправили|вы успешно перевели|вы купили|вы совершили покупку|ты потратил|ты потратила|вы сделали перевод
uk: ви сплатили|ви переказали|ви зняли|списано|утримано|ви надіслали|ви відправили|ви оплатили|ви заплатили|ви витратили|витратили|витрачено|ви купили|ви придбали
kk: төледіңіз|есептен шығарылды|алынды|аудардыңыз|шешілді|жұмсадыңыз|сіз жұмсадыңыз|сатып алдыңыз|сіз төледіңіз|сіз аудардыңыз|жібердіңіз|шешіп алдыңыз
ky: төлөдүңүз|кармалды|алынды|котордуңуз|сарптадыңыз|сиз сарптадыңыз|сатып алдыңыз|сиз төлөдүңүз|жөнөттүңүз|чечип алдыңыз
uz: to'ladingiz|yechildi|yechib olindi|ушлаб қолинди|тўладингиз|ечилди|o'tkazdingiz|yubordingiz|sarfladingiz|siz sarfladingiz|xarid qildingiz|siz to'ladingiz|pul o'tkazdingiz|yechib oldingiz
az: odediniz|silindi|cixarildi|tutuldu|gonderdiniz|odenildi|hesabdan cixarilib|xərclədiniz|xərclədin|alış-veriş etdiniz|alış-veriş etdin|satın aldınız|satın aldın|ödədin|ödəniş etdiniz|ödəniş etdin|nağdlaşdırdınız|çıxardınız|göndərdin|köçürdünüz|köçürmə etdiniz|ödəniş edildi|ödəniş etmisiniz|ödəmisiniz|ödəniş aparıldı|xərcləmisiniz|göndərmisiniz
tr: odediniz|gonderdiniz|harcadiniz|cektiniz|tahsil edildi|dusuldu|kesildi|cekilmistir|dusulmustur|odeme yaptiniz|odeme yapildi|alisveris yaptiniz|para gonderdiniz|satin aldiniz|harcadın|satın aldın|alışveriş yaptın|ödedin|ödeme yaptın|çektin|para çektiniz|para çektin|gönderdin|para gönderdiniz|para gönderdin|transfer ettiniz|transfer ettin|çekildi|çekilmiştir|tahsil edilmiştir|hesabınızdan kesildi|kartınızdan kesildi|hesabınızdan düşüldü
mn: төлсөн|зарлагадлаа|хасагдлаа|zarlagadlaa|шилжүүллээ|та зарцууллаа|зарцуулсан|та худалдан авалт хийлээ|худалдан авалт хийлээ|та төллөө|та шилжүүллээ|шилжүүлсэн|бэлнээр авлаа|төллөө|төлөв|төлбөр төллөө|төлбөр хийлээ|зарцууллаа|зарцуулав|илгээлээ|илгээсэн
ar: خصم من حسابك|تم خصم|دفعت|لقد دفعت|اشتريت|سحبت|حولت|ارسلت|تم اقتطاع|اقتطاع|قمت بدفع|قمت بشراء|قمت بسحب|قمت بارسال|خصمنا|سحب من|مدين|تم خصم مبلغ|لقد أنفقت|أنفقت|لقد اشتريت|قمت بعملية شراء|لقد سحبت|لقد حولت|لقد أرسلت|تم الأداء|تم أداء|الأداء بمبلغ|قمت بأداء
fa: برداشت شد|كسر شد|پرداخت كرديد|كسر گرديد|برداشت از|خرج كرديد|شما خرج کردید|خرید کردید|شما خرید کردید|خرید انجام دادید|شما پرداخت کردید|برداشت کردید|شما برداشت کردید|انتقال دادید|شما انتقال دادید
ur: کاٹ لیے|نکالے گئے|ادا کیے|ڈیبٹ|بھیجے|کٹوتی|آپ نے خرچ کیے|خرچ کیے|آپ نے خریداری کی|خریداری کی|آپ نے ادا کیے|آپ نے ادائیگی کی|آپ نے بھیجے|آپ نے نکالے|آپ نے منتقل کیے|ادا کیا|ادا کر دیے|ادائیگی کی|خرچ ہوئے|بھیج دیے|نکالے|نکلوائے|منتقل کیے
he: שילמת|חויב|חויבת|נמשך|נמשכו|שלחת|ירד מהחשבון|חוייב|העברת|משכת|הוצאת סכום|קנית ב|רכשת ב|ביצעת רכישה|ביצעת קנייה|ביצעת העברה|ביצעת תשלום|ביצעת משיכה|בוצע חיוב|חיוב בוצע|בוצע תשלום
hi: काटे गए|डेबिट|निकाले गए|आपने भुगतान|आपने भेजे|कट गए|डेबिट किए|खर्च|आपने खर्च किए|आपने ख़र्च किए|खर्च किए|आपने खरीदारी की|खरीदारी की|आपने भुगतान किया|भुगतान किया|आपने निकाले|आपने ट्रांसफर किए
mr: डेबिट|काढले|वजा
ne: डेबिट|निकालिएको|भुक्तानी गर्नुभयो|घटाइएको|तपाईंले खर्च गर्नुभयो|खर्च गर्नुभयो|किन्नुभयो|खरिद गर्नुभयो|तपाईंले भुक्तानी गर्नुभयो|तिर्नुभयो|पठाउनुभयो|निकाल्नुभयो
bn: কেটে নেওয়া|ডেবিট|উত্তোলন|পাঠিয়েছেন|খরচ করেছেন|পরিশোধ করেছেন|কর্তন|আপনি খরচ করেছেন|কেনাকাটা করেছেন|আপনি কেনাকাটা করেছেন|আপনি পরিশোধ করেছেন|আপনি পেমেন্ট করেছেন|আপনি পাঠিয়েছেন|আপনি উত্তোলন করেছেন|উত্তোলন করেছেন
ta: டெபிட்|எடுக்கப்பட்டது|கழிக்கப்பட்டது|செலுத்தப்பட்டது|செலவழித்தீர்கள்|நீங்கள் செலவழித்தீர்கள்|வாங்கினீர்கள்|நீங்கள் வாங்கினீர்கள்|செலுத்தினீர்கள்|நீங்கள் செலுத்தினீர்கள்|எடுத்தீர்கள்|அனுப்பினீர்கள்|நீங்கள் அனுப்பினீர்கள்
si: අඩු කර|ගෙවා ඇත|හර කර|ආපසු ගෙන|ඔබ වියදම් කළා|ඔබ මිලදී ගත්තා|මිලදී ගන්නා ලදී|ඔබ ගෙව්වා|ඔබ යැව්වා|යවා ඇත|වියදම් කළා|වියදම් කර ඇත|වියදම් කරන ලදී|වියදම් විය|ගෙවුවා|ගෙවීම සාර්ථකයි|ගෙවන ලදී|ගෙවීම සාර්ථක විය|යැව්වා|යවන ලදී|ආපසු ගත්තා|හර කර ඇත
th: หักบัญชี|ตัดบัญชี|หักเงิน|คุณโอน|คุณใช้จ่าย|ใช้จ่ายผ่าน|จ่ายแล้ว|ตัดเงิน|หักจาก|ถอนจาก|ถูกหัก|จ่ายเงินสำเร็จ|จ่ายเงินให้|จ่ายให้|คุณได้ใช้จ่าย|ท่านใช้จ่าย|คุณซื้อ|คุณได้ซื้อ|คุณชำระ|คุณได้ชำระ|คุณจ่าย|คุณได้จ่าย|คุณถอน|คุณถอนเงิน|คุณได้ถอน|คุณโอนเงิน|คุณได้โอน|ท่านโอนเงิน|ท่านชำระ|ท่านถอนเงิน
lo: ຖອນເງິນ|ໂອນອອກ|ຈ່າຍ|ຊຳລະ|ທ່ານໄດ້ໃຊ້ຈ່າຍ|ທ່ານໃຊ້ຈ່າຍ|ທ່ານໄດ້ຊື້|ທ່ານໄດ້ຈ່າຍ|ທ່ານຈ່າຍ|ທ່ານໄດ້ໂອນ|ທ່ານໂອນ|ທ່ານໄດ້ຖອນ|ທ່ານຖອນ
km: បានដក|បានផ្ទេរ|បានទូទាត់|បានបង់|អ្នកបានចំណាយ|លោកអ្នកបានចំណាយ|អ្នកបានទិញ|អ្នកបានបង់|អ្នកបានបង់ប្រាក់|លោកអ្នកបានបង់ប្រាក់|អ្នកបានផ្ទេរ|អ្នកបានផ្ទេរប្រាក់|លោកអ្នកបានផ្ទេរប្រាក់|អ្នកបានដក|អ្នកបានដកប្រាក់|បានបង់ប្រាក់|ការទូទាត់បានជោគជ័យ|បានចំណាយ|បានផ្ញើ|អ្នកបានផ្ញើ
my: ထုတ်ယူ|ပေးချေ|လွှဲပြောင်း|နုတ်ယူ|သုံးစွဲခဲ့သည်|ဝယ်ယူခဲ့သည်|သုံးစွဲခဲ့ပါသည်|ဝယ်ယူခဲ့ပါသည်|ပေးချေခဲ့သည်|ပေးချေခဲ့ပါသည်|ထုတ်ယူခဲ့သည်|ထုတ်ယူခဲ့ပါသည်|လွှဲခဲ့သည်|လွှဲခဲ့ပါသည်
vi: ban da chuyen|ban da thanh toan|ban vua chi|bi tru|tru tien|da tru|thanh toan thanh cong|ban da rut|ghi no|bạn đã chi tiêu|bạn vừa chi tiêu|bạn đã chi|quý khách đã chi tiêu|quý khách vừa chi tiêu|bạn đã mua|bạn vừa mua|đã chi tiêu|bạn vừa thanh toán|quý khách đã thanh toán|quý khách vừa thanh toán|bạn vừa rút|quý khách đã rút|bạn vừa chuyển|quý khách đã chuyển|bạn đã gửi|đã thanh toán
id: didebit|terpotong|dipotong|kamu telah membayar|anda telah membayar|anda telah transfer|dibelanjakan|telah didebet|kamu transfer|pembayaran berhasil|transfer berhasil|dibayarkan ke|telah dibayarkan|dibayarkan kepada|anda mengirim|anda telah mengirim|anda berhasil mengirim|anda baru saja mengirim|anda mentransfer|anda telah mentransfer|anda membayar|kamu belanja|anda berbelanja|kamu berbelanja|berbelanja|anda telah berbelanja|anda membelanjakan|kamu membelanjakan|anda bertransaksi|kamu bertransaksi|kamu membayar|anda baru saja membayar|anda menarik|anda telah menarik|kamu menarik|kamu tarik|kamu kirim|kamu telah mengirim|kamu mentransfer
ms: didebit|ditolak daripada|anda telah membayar|anda membayar|dikeluarkan|telah dibayar|telah ditolak|anda telah memindahkan|anda telah menghantar|anda menghantar|anda memindahkan|anda berbelanja|anda telah berbelanja|anda membelanjakan|anda telah membelanjakan|anda telah membeli|anda bayar|anda mengeluarkan|anda telah mengeluarkan
fil: nagbayad ka|nagpadala ka|ibinawas|kinaltas|nabawas|nagastos|gumastos ka|nakabili ka|bumili ka|namili ka|binayaran mo|nag-withdraw ka|nag-transfer ka|nakapagbayad ka
zh-Hans: 已扣款|已扣除|已转出|支付了|消费了|扣除|已取款|您支付|您转账|已支出|付款给|支付给|已付款给|转账给|您消费|你消费|您已消费|你已消费|您消费了|你消费了|您购买了|你支付|您已支付|你已支付|您付款|你付款|您已付款|您转出|您已转账|您取款|您提现|您支付了|你支付了
zh-Hant: 已扣款|已扣除|已轉出|消費了|扣帳|已支付|已繳|刷卡消費|您已轉帳|支出|扣款|提款|消費|付款給|支付給|轉賬給|轉帳給|您消費|您已消費|你消費|你已消費|您購買了|您消費了|您支付|您已支付|你已支付|您付款|您已付款|你已付款|您轉出|您轉帳|您提款|您已提款|您支付了
ja: 引き落とし|お支払い|支払われました|ご利用がありました|送金しました|引落|ご利用|利用しました|利用されました|ご利用されました|買い物をしました|お買い物をしました|購入しました|使いました|お支払いしました|支払いをしました|引き出しました|お支払い済み|支払い済み|支払いが完了|支払が完了|決済が完了|お会計が完了
ko: 출금되었습니다|결제되었습니다|결제됐어요|이체했어요|보냈습니다|사용|결제했어요|출금됐어요|나갔어요|사용했어요|사용하셨습니다|사용했습니다|썼어요|결제하셨습니다|결제했습니다|구매했어요|구매하셨습니다|출금했어요|보냈어요|송금했습니다|이체했습니다|인출했어요|인출했습니다
sw: umelipa|umetuma|umetoa|imetolewa|imekatwa|limekatwa|umenunua|umetumia|zimekatwa|imelipwa|ulitumia|ulinunua|ulilipa|ulitoa|ulituma
am: ተቀንሷል|ወጪ ተደርጓል|ወጪ ሆኗል|ከፍለዋል|ልከዋል|አውጥተዋል|ወጪ አድርገዋል
so: waxaad u dirtay|waxaad bixisay|waa laga jaray|ayaad ka bixisay|laga gooyay|waxaad kala baxday|waxaad ku bixisay|waxaad iibsatay|waxaad isticmaashay|waxaad dirtay
rw: wohereje|wishyuye|wabikuje|yavanywe|mwakoresheje|mwaguze|mwishyuye|mwohereje|mwabikuje
mg: nandefa|nandoa|nesorina|naloanao|nalefa|nandany ianao|nividy ianao|nandoa ianao|nandefa ianao|naka ianao
ht: ou voye|ou peye|ou retire|yo retire|ou depanse
pap: bo a paga|a wordo debita|bo a manda|bo a gasta|bo a kumpra|bo a saka
ka: ჩამოიჭრა|გადახდა|ჩამოგეჭრათ|გადარიცხეთ|გადაიხადეთ|დახარჯეთ|თქვენ დახარჯეთ|დახარჯე|იყიდეთ|შეიძინეთ|თქვენ გადაიხადეთ|გადაიხადე|გაანაღდეთ|გადარიცხე
hy: վճարվել է|ելքագրվել|փոխանցվել է|գանձվել|դուրս է գրվել|դուք ծախսեցիք|ծախսեցիք|գնեցիք|դուք գնեցիք|վճարեցիք|դուք վճարեցիք|կանխիկացրեցիք|փոխանցեցիք|դուք փոխանցեցիք|ուղարկեցիք
tet: ita selu|ita haruka
is: þú eyddir|þú hefur eytt|þú keyptir|þú hefur keypt|þú verslaðir|þú hefur greitt|þú borgaðir|þú hefur millifært|þú tókst út
be: вы выдаткавалі|выдаткавана|вы патрацілі|вы купілі|вы заплацілі|вы аплацілі|вы знялі|вы адправілі|вы перавялі|аплачана|аплочана|вашай карткай аплачана|аплацілі|аплаціў|заплацілі|спісана|патрачана|знята|пералічана
gl: gastaches|gastou vostede|mercaches|compraches|pagaches|retiraches|sacaches|enviaches|transferiches|pagou vostede
tg: шумо харҷ кардед|харҷ кардед|харид кардед|пардохт кардед|шумо пардохт кардед|гузаронидед|фиристодед
te: ఖర్చు చేశారు|మీరు ఖర్చు చేశారు|కొనుగోలు చేశారు|మీరు కొనుగోలు చేశారు|చెల్లించారు|మీరు చెల్లించారు|పంపారు|మీరు పంపారు|విత్‌డ్రా చేశారు|ఖర్చు అయ్యాయి|డెబిట్ అయ్యాయి|డెబిట్ చేయబడింది|డెబిట్ అయింది
rn: mwakoresheje|mwaguze|mwarishe|mwarungitse
eu: ordaindu duzu|ordaindu dituzu|ordaindu du|kargatu da|kobratu dizugu
tk: tölediňiz|tölendi|sarp etdiňiz
mt: ħallast|tħallset|ġiet iċċarġjata|ibgħatt
gu: ખર્ચ થયા|ખર્ચ થયો|ડેબિટ થયા|ડેબિટ કરવામાં આવ્યા|ચૂકવ્યા|ચૂકવવામાં આવ્યા|ઉપાડ્યા
pa: ਖਰਚ ਹੋਏ|ਖਰਚ ਕੀਤੇ|ਡੈਬਿਟ ਹੋਏ|ਡੈਬਿਟ ਕੀਤੇ ਗਏ|ਕੱਢੇ ਗਏ|ਭੁਗਤਾਨ ਕੀਤਾ
kn: ಖರ್ಚಾಗಿದೆ|ಖರ್ಚು ಮಾಡಲಾಗಿದೆ|ಡೆಬಿಟ್ ಆಗಿದೆ|ಡೆಬಿಟ್ ಮಾಡಲಾಗಿದೆ|ಕಡಿತಗೊಳಿಸಲಾಗಿದೆ|ಕಡಿತವಾಗಿದೆ|ಪಾವತಿಸಲಾಗಿದೆ
ml: ചെലവഴിച്ചു|ചെലവായി|ഡെബിറ്റ് ചെയ്തു|ഡെബിറ്റ് ചെയ്തിരിക്കുന്നു|പിൻവലിച്ചു|അടച്ചു
ckb: کەمکرایەوە|کەم کرایەوە|خەرج کرا|خەرجکرا|ڕاکێشرا|نێردرا|پارە درا|بڕدرا
`),
  creditDone: lines(`
en: has been credited|has been credit|have been credit|credited with|credited by|credited to|you received|you've received|you have received|has come in|came in|has been paid in|paid in|paid into|has sent you|sent you|just sent you|deposited into|has been deposited|money received|received from|arrived in|landed|refunded to|has refunded|topped up with|you earned|you've earned|you have earned|transfer returned|returned with ref|returned to your|was returned to|funds returned|you got a|you've got a|has landed|just landed|landed in your|has arrived|arrived in your|hit your account|has hit your|you got|you've got paid|gone into your|lodged to|lodged into|been lodged|lodgement of|lodgment of
es: has recibido|recibiste|te envio|te ha enviado|te transfirio|te llego|se acredito|se abono|se abonaron|se deposito|te depositaron|te depositamos|te devolvimos|te devolvieron|ha recibido|recibio|acreditado|acreditada|abonado|depositado|ingresado|ha ingresado|se ha abonado|reembolsado|devuelto|te enviaron|te transfirieron|se ha recibido|cobraste|has cobrado|cobraste tu|ha cobrado su|has cobrado tu|usted recibió|te han enviado|te han transferido|te han ingresado|has recibido una transferencia|te llegaron|le llegó|le llegaron|te entraron|te entró|te cayó|te cayeron|te abonaron
ca: has rebut|s'ha ingressat|abonat|t'ha enviat|heu rebut|ingressada|ingressats
pt: recebeu|recebeste|voce recebeu|te enviou|enviou-te|enviou para voce|caiu na conta|foi creditado|foi creditada|entrou|creditamos|recebido|recebida|estornado|devolvemos|foi depositado|você recebeu|você recebeu um pix
fr: vous avez recu|tu as recu|t'a envoye|vous a envoye|a ete credite|a ete creditee|a ete verse|a ete versee|avons credite|recus|credites|verses|rembourses|vous avez reçu|tu as reçu
it: hai ricevuto|ti ha inviato|ti ha mandato|e stato accreditato|abbiamo accreditato|ricevuti|accreditati|rimborsati|ti ha trasferito|ha ricevuto
ro: ai primit|ti-a trimis|a fost creditat|au intrat|a intrat|incasat|alimentat|primit|ati primit|creditat|creditata|incasare|rambursat|ați primit|ai încasat|ați încasat
de: haben sie erhalten|hast du erhalten|wurde gutgeschrieben|wurden gutgeschrieben|ist eingegangen|sind eingegangen|hat dir|hat ihnen|zuruckerstattet|erhalten von|eingelangt|ist eingelangt|eingetroffen|ist eingetroffen
nl: ontvangen|bijgeschreven|je hebt ontvangen|heeft je|gestort|teruggestort|heeft je betaald|binnengekomen|gekregen|u hebt ontvangen|je kreeg|u kreeg
af: ontvang|gekrediteer|gestort|inbetaal|terugbetaal|jy het ontvang
sv: du fick|du har fatt|har kommit in|insatt|mottagit|har skickat|krediterats|satts in|har swishat dig|swishade dig|swishat till dig|du har tagit emot|du mottog|du har mottagit
nb: du har mottatt|du mottok|har sendt deg|er godskrevet|satt inn|godskrevet|innbetalt|mottatt|har vippset deg|vippset deg|vippset til deg|du fikk
da: du har modtaget|du modtog|har sendt dig|er indsat|modtaget|krediteret|indbetalt|godskrevet|du har fået|du fik
fi: sait|olet saanut|on hyvitetty|saapunut|vastaanotit|hyvitetty|palautettu|talletettu|olet vastaanottanut|saapui tilille|tilillesi saapui|tilille saapui
et: laekus|said|krediteeriti|saite|tagastati|kanti teie|sa said|te saite|sulle laekus|teile laekus
lv: sanemti|ieskaitits|jus sanemat|kreditets|sanemat|atmaksats|jūs saņēmāt|tu saņēmi|saņēmi|ieskaitīta|ieskaitītas|ieskaitīta kontā|ieskaitīts kontā|ienākusi|ienācis
lt: gavote|gavai|iskaityta|gauta|ineste|grazinta|kredituota|jūs gavote
pl: przeslal ci|przeslala ci|przelal ci|przelala ci|wyslal ci|wyslala ci|przekazal ci|otrzymales|otrzymalas|dostales|dostalas|wplynelo|zasilono|zwrocilismy|przyszedl przelew
cs: prijali jste|obdrzeli jste|dorazilo|pripsali jsme|pripsano|prislo|prisly|vratili jsme|obdrzel jsi|dostali jste|dostal jsi|dostala jsi|připsaných|přijatých|bylo připsáno|bylo přijato|připsán|připsána|připsáno|připsány|byl připsán|byla připsána
sk: prijali ste|dostali ste|pripisali sme|pripisane|prislo|prisla|vratili sme|pripisana|obdržali ste|dostal si|dostala si|pripísaných|prijatých|bolo pripísaných|bolo prijatých|pripísaný|pripísaná|pripísané|bol pripísaný|bola pripísaná|bolo pripísané
sl: prejeli ste|prejel si|nakazali|knjizeno v dobro|vrnjeno|prispelo|dobili ste|prejela si
hr: primili ste|primio si|uplaceno|vraceno|stiglo|sjelo|pristiglo|odobren|odobrena|uplatio vam|dobili ste
bs: primili ste|uplaceno|vraceno|stiglo|pristiglo|odobren|dobili ste
cnr: primili ste|uplaceno|vraceno|stiglo|pristiglo|odobren|dobili ste
sr: primili ste|uplaceno|vraceno|stiglo|pristiglo|odobren|примили сте|уплаћено|враћено|добили сте|dobili ste
mk: примивте|уплатени|вратени|одобрена|primivte|uplateni|odobrena|уплатена на вашата сметка|уплатени на вашата сметка|уплатено на вашата сметка|уплатена на сметка|примени се
bg: получихте|постъпиха|постъпи|заверена|възстановена|възстановихме|poluchihte|zaverena|postapi|получи
sq: ju morret|keni marre|u kreditua|ju dergoi|u depozitua|u kthye|ke marrë|keni pranuar|pranuat
el: λαβατε|ελαβες|πιστωθηκε|πιστωθηκαν|κατατεθηκε|σας εστειλε|επιστραφηκε|εγινε πιστωση
hu: kaptal|kapott|erkezett|jovairtuk|jovairva|visszakaptad|jovairasra kerult|beerkezett|visszateritettuk|ön kapott
ru: вам перевели|вы получили|поступил|поступили|вам вернули|начислили|получено|вернули|vy poluchili|postupil|postupili|зачислили|зачислены|зачислено|зачислен|зачислена|poluchen perevod|получен перевод|увеличен на|пополнен на|пополнена на|zachislili|zachislen|zachisleny|poluchen platezh|получен платеж|polucheno|вам пришло|вам пришёл|вам поступил|вам поступило
uk: ви отримали|надійшло|зараховано|вам переказали|повернуто|вам надіслали|надійшли|вам надійшло|вам надійшов|зарахована|зарахований|зараховані|zarakhovana|zarakhovano|zarahovano|zarahovana
kk: түсті|алдыңыз|есептелді|сізге аударды|қайтарылды|салынды|сізге жіберді|сізге түсті
ky: түштү|алдыңыз|чегерилди|кайтарылды|сизге которду|сизге жөнөттү
uz: tushdi|oldingiz|sizga yubordi|hisobingizga tushdi|тушди|олдингиз|қайтарилди|qaytarildi|kelib tushdi|qabul qildingiz|sizga o'tkazdi
az: aldiniz|daxil oldu|yatirildi|qaytarildi|hesaba daxil olub|kocurub|pul aldınız|qəbul etdiniz|sizə göndərildi|sizə köçürüldü|hesabınıza köçürüldü|hesabınıza mədaxil edildi|mədaxil edildi|mədaxil olundu|mədaxil edilib|mədaxil olunub|mədaxil edilmişdir|mədaxil oldu
tr: aldiniz|size gonderdi|hesabiniza yatti|yatirildi|gelen havale|gelen eft|gelen fast|iade edildi|hesabiniza para geldi|yatmistir|gelmistir|gonderdi|para aldınız|para aldın|sana para gönderdi|size para gönderdi|hesabına para geldi|cashback kazandın|cashback kazandınız|iade kazandın|iade kazandınız|para iadesi kazandın|para iadesi kazandınız|bakiyene eklendi|bakiyenize eklendi|cüzdanına eklendi|cüzdanınıza eklendi|hesabına eklendi|hesabınıza eklendi|bakiyene yansıdı|bakiyenize yansıdı|hesabına yansıdı|hesabınıza yansıdı|kartınıza yansıdı|kartına yansıdı
mn: орлоо|орлого орлоо|хүлээн авлаа|orlogodloo|нэмэгдлээ|та хүлээн авлаа|таны дансанд орлоо|хүлээж авлаа|орж ирлээ|шилжүүлэг хүлээн авлаа
ar: استلمت|وصلك|وصلتك|تم استلام|لقد استلمت|تم اضافه|حصلت علي|تلقيت|تم ايداع|اودعنا|تم الاضافه|اضيف الي حسابك|اضفنا|ارسل لك|حول اليك|تم تحويل راتبك|تم ايداع راتبك|تم رد|دائن|لقد تلقيت|وصلك تحويل|وصلتك حوالة|وصلك مبلغ
fa: واريز شد|واريز به|دريافت كرديد|به حساب شما واريز|اضافه شد|عودت|برگشت داده شد|شما دریافت کردید
ur: موصول|وصول|جمع کر دیے|کریڈٹ|بھیجے ہیں|واپس کر دیے|آپ کو موصول ہوئے|موصول ہوئے|آپ کو ملے|وصول ہوئے|جمع ہوئے|آپ کے اکاؤنٹ میں جمع
he: קיבלת|זוכה|זוכית|הופקד|הופקדו|נכנס|נכנסו|הוחזר|התקבל|התקבלה|העביר לך|שלח לך
hi: जमा किए गए|क्रेडिट|प्राप्त हुए|आपको मिले|जमा हुए|प्राप्त|क्रेडिट किए|वापस किए|आपको प्राप्त हुए|आपके खाते में आए
mr: जमा|क्रेडिट|मिळाले
ne: क्रेडिट|जम्मा भएको|प्राप्त गर्नुभयो|प्राप्त भयो|थपिएको|तपाईंले प्राप्त गर्नुभयो
bn: জমা হয়েছে|ক্রেডিট|পেয়েছেন|গ্রহণ|যোগ হয়েছে|ফেরত|আপনি পেয়েছেন|আপনি গ্রহণ করেছেন
ta: வரவு|கிரெடிட்|பெறப்பட்டது|பெற்றீர்கள்|நீங்கள் பெற்றீர்கள்
si: බැර කර|ලැබී ඇත|ලැබුණි|බැර වී|ඔබට ලැබුණා|ලැබුණා|ලැබිණි|බැර කර ඇත
th: เงินเข้า|ได้รับเงิน|รับเงิน|โอนเงินให้คุณ|คืนเงินเข้า|เข้าบัญชีของคุณ|รับเงินจาก|ฝากเงินสำเร็จ|คุณได้รับ|คุณได้รับเงิน|คุณรับเงิน|ท่านได้รับเงิน
lo: ເງິນເຂົ້າ|ໄດ້ຮັບ|ໂອນເຂົ້າ|ຮັບເງິນ|ທ່ານໄດ້ຮັບ|ທ່ານໄດ້ຮັບເງິນ
km: បានទទួល|ទទួលបាន|ចូលគណនី|បានបញ្ចូល|អ្នកបានទទួល|អ្នកបានទទួលប្រាក់|លោកអ្នកបានទទួល|លោកអ្នកបានទទួលប្រាក់|បានទទួលប្រាក់
my: လက်ခံရရှိ|ဝင်ငွေ|ရရှိ|ပေးပို့ခဲ့သည်|လက်ခံရရှိခဲ့သည်|လက်ခံရရှိခဲ့ပါသည်
vi: ban vua nhan|ban da nhan|nhan duoc|cong tien|da cong|hoan tien|da hoan|ghi co|nhan tien|bạn đã nhận|bạn vừa nhận|bạn nhận được|bạn đã nhận được|quý khách đã nhận|quý khách vừa nhận|quý khách nhận được|bạn nhận|quý khách nhận
id: diterima|anda menerima|menerima|kamu mendapat|telah masuk|masuk ke rekening|dikreditkan|dikembalikan|uang masuk|transfer masuk|ditransfer ke kamu|kamu menerima|anda telah menerima|kamu telah menerima|kamu terima
ms: diterima|anda telah menerima|dikreditkan|dimasukkan|dipulangkan|telah diterima|bayaran diterima|anda menerima|anda terima
fil: nakatanggap ka|natanggap|nadagdag|pumasok|ibinalik|na-credit|natanggap mo|tumanggap ka
zh-Hans: 已到账|已入账|转入|收到|向您转账|已存入|收款|退还|向你转账|已收到|工资|您收到|你收到|您已收到|你已收到
zh-Hant: 已入帳|入帳|轉入|收到|已存入|收款|退還|退款|向您轉帳|已收到|存入|匯入|薪資|您收到|您已收到|你收到|你已收到
ja: ご入金|入金がありました|受け取り|返金|振込入金|から送金|チャージ|届きました|受取りました|入金されました|振込がありました|お振込がありました|お振込みがありました|振込みがありました|ご入金がありました
ko: 입금되었습니다|입금됐어요|받았습니다|보냈습니다|환불|들어왔어요|입금완료|받았어요|보내셨어요|받으셨습니다|입금되었어요
sw: umepokea|umepata|imewekwa|imeingia|zimeingia|umewekewa|amekutumia|imerudishwa|zimewekwa|ulipokea|imepokea
am: ገቢ ሆኗል|ተቀብለዋል|ገቢ ተደርጓል|ገብቷል|ተመላሽ
so: waxaad ka heshay|ayaad ka heshay|waxaa kuu soo diray|lagu shubay|lagu soo shubay|waxaad heshay|waxaad qaadatay
rw: wakiriye|yashyizwe|mwakiriye|wohererejwe
mg: nahazo|voaray|niditra|tafiditra|nahazo ianao|naharay ianao
ht: ou resevwa|voye ba ou|antre sou
pap: bo a risibi|a wordo kredita|a manda bo|bo a risibí
ka: ჩაირიცხა|მიიღეთ|ჩაგერიცხათ|დაბრუნდა|მიიღე|თქვენ მიიღეთ
hy: մուտքագրվել|ստացել եք|փոխանցել է ձեզ|վերադարձվել|ստացաք|դուք ստացաք|մուտքագրվել է
tet: ita simu
is: þú móttókst|hafa borist|hefur borist|hafa verið greidd|barst|bárust|hafa verið lögð inn
be: вы атрымалі|залічана|налічана|паступіла|паступілі|атрымана|вам перавялі
gl: recibiches
tg: гирифтед|қабул кардед
te: అందుకున్నారు|మీరు అందుకున్నారు|పొందారు|జమ అయ్యాయి|జమ చేయబడింది|క్రెడిట్ అయ్యాయి|క్రెడిట్ చేయబడింది|జమ అయింది
rn: mwakiriye|mwaronse
eu: jaso duzu|jaso dituzu|abonatu da|ordaindu dizute
mt: irċevejt|ġie kkreditat
gu: જમા થયા|ક્રેડિટ થયા|જમા કરવામાં આવ્યા|ક્રેડિટ કરવામાં આવ્યા
pa: ਜਮ੍ਹਾਂ ਹੋਏ|ਜਮ੍ਹਾ ਹੋਏ|ਕ੍ਰੈਡਿਟ ਹੋਏ|ਜਮ੍ਹਾਂ ਕੀਤੇ ਗਏ
kn: ಕ್ರೆಡಿಟ್ ಆಗಿದೆ|ಕ್ರೆಡಿಟ್ ಮಾಡಲಾಗಿದೆ|ಜಮೆಯಾಗಿದೆ|ಜಮಾ ಆಗಿದೆ|ಜಮಾ ಮಾಡಲಾಗಿದೆ
ml: ക്രെഡിറ്റ് ചെയ്തു|ക്രെഡിറ്റ് ചെയ്തിരിക്കുന്നു|നിക്ഷേപിച്ചു|ലഭിച്ചു
ckb: زیادکرا|زیاد کرا|وەرگیرا|خرایە سەر|گەیشت بە
`),
  failed: lines(`
en: could not|couldn't|can't be|cannot be|was not completed|was not approved|was not successful|was not processed|was not authorised|was not authorized|wasn't completed|wasn't approved|has not been processed|has not been completed|did not go through|unable to|has failed|reversed due|denied|no funds|low balance|low funds|void|voided|refused|was reverted|been reverted|payment reverted|is reverted|never received|have not received|haven't received|has not received|not been received|has not been made|have not been made|has not been paid|was not made|not been credited|not been debited|was not charged|were not charged|not been charged|no money has been|no money was|transaction error|payment error|processing error|error occurred|not honoured|not honored|invalid transaction|invalid card|reverted|not approved|not authorised|not authorized|not accepted|was not accepted|not confirmed|could not be approved|turned down|stopped a payment|stopped your payment|stop payment placed|payment expired|did not push through|didn't push through|could not push through|returned unpaid|was blocked|has been blocked|was stopped|has been stopped|was suspended|timed out|has timed out|was held for security|exceeds your limit|exceeds your daily limit|charge dropped|been dropped|was dropped|called off|rolled back|fallen off|then released|put it back|turned it down|corrected to|don't have enough money|do not have enough money|don't have enough funds|do not have enough funds|don't have enough balance|didn't have enough money|didn't have enough funds|did not have enough money|did not have enough funds|not enough money|not enough funds|not enough balance|not enough credit|not enough in your account|don't have sufficient|do not have sufficient|didn't have sufficient|did not have sufficient
es: rechazada|rechazado|rechazo|no se pudo|no pudimos|no fue posible|no autorizada|fallida|fallido|denegada|denegado|sin fondos|fondos insuficientes|saldo insuficiente|no procesada|no exitosa|no realizada|anulada|invalida|invalido|sin exito|suspendida|suspendido|con error|error en la|error al|error|no autorizado|no aprobado|no aprobada|no aceptado|no aceptada|no confirmada|no confirmado|no fue autorizada|no fue autorizado|no se autorizo|no ha ido bien|no fue bien|falta de fondos|falta de saldo|no salió bien|quedo sin efecto|quedo anulada|quedo anulado|detenida por seguridad|detenido por seguridad|frenada por seguridad|frenado por seguridad|paralizado|paralizada|expiro|ha expirado|ha caducado|excede tu limite|excede su limite|excede tu cupo|supera tu limite|supera su limite|bloqueada por seguridad|bloqueado por seguridad|fue bloqueada|fue bloqueado|fue detenida|fue detenido|fue suspendida|fue suspendido|suspendida por seguridad|suspendido por seguridad|ha sido bloqueada|ha sido bloqueado|ha sido suspendida|ha sido suspendido|se cayó|se anuló|quedó nula|quedó nulo|quedó anulada|quedó anulado|sin efecto|se echó para atrás|echado para atrás|echó atrás|se reversó|fue reversado|fue reversada|se canceló|no tienes saldo suficiente|no tiene saldo suficiente|no tienes suficiente saldo|no tienes suficiente dinero|no tiene suficiente saldo|tarjeta bloqueada|pin incorrecto
ca: rebutjada|rebutjat|denegada|no s'ha pogut|ha caducat|ha estat bloquejada|ha estat bloquejat|ha estat aturada|ha estat aturat|bloquejada per seguretat|bloquejat per seguretat
pt: recusada|recusado|negada|negado|nao autorizada|nao foi possivel|nao aprovada|falhou|saldo insuficiente|nao concluida|rejeitada|rejeitado|nao efetuada|nao realizada|sem saldo|erro|invalida|invalido|desfeita|desfeito|contestada|contestado|suspensa|suspenso|nao processada|nao processado|nao foi concluida|nao foi concluido|nao autorizado|nao aprovado|nao confirmado|nao confirmada|nao foi autorizada|nao foi autorizado|interrompido|interrompida|falta de saldo|falta de fundos|foi bloqueada|foi bloqueado|foi suspensa|foi suspenso|bloqueada por seguranca|bloqueado por seguranca|suspensa por seguranca|suspenso por seguranca|foi retida|foi retido|foi interrompida|foi interrompido|expirou|excede o seu limite|excede seu limite|ultrapassa o seu limite|ultrapassa seu limite|voltou para a sua conta|voltou para sua conta|foi desfeito|foi desfeita|foi desfeita|cancelou|nao tem saldo suficiente|cartao bloqueado|senha incorreta
fr: refuse|refusee|rejete|rejetee|echoue|echouee|n'a pas pu|impossible|solde insuffisant|provision insuffisante|non autorise|non aboutie|annulee|annule|a ete refuse|erreur|invalide|sans succes|non autorisee|non accepte|non acceptee|n'a pas ete autorise|n'a pas ete accepte|n'a pas ete acceptee|pas autorise|pas autorisee|non valide|non validee|interrompu|interrompue|faute de provision|défaut de provision|a expire|expiree|suspendu par securite|suspendue par securite|a ete suspendu|a ete suspendue|a ete bloque|a ete bloquee|bloque par securite|bloquee par securite|a ete stoppe|a ete stoppee|a ete conteste|a ete contestee|a ete retenu|a ete retenue|a ete empeche|a ete empechee|a ete interrompu|a ete interrompue|depasse votre plafond|depasse votre limite|depasse le plafond|extourné|extournée|a été annulé|a été annulée|annulée|annulé|pas assez d'argent|carte bloquee|code incorrect|aucun montant debite
it: rifiutata|rifiutato|negata|negato|non riuscita|non riuscito|non autorizzata|fallita|fallito|fondi insufficienti|saldo insufficiente|non andato a buon fine|non eseguito|non eseguita|respinta|annullata|stornata|errore|non valida|non valido|non accettata|non accettato|non e stato effettuato|non e stata effettuata|senza esito|non autorizzato|non approvato|non approvata|non e stato autorizzato|non e stata autorizzata|credito residuo insufficiente|credito insufficiente|interrotto|interrotta|e stata bloccata|e stato bloccato|e stata sospesa|e stato sospeso|bloccata per sicurezza|bloccato per sicurezza|sospesa per sicurezza|sospeso per sicurezza|e scaduta|supera il tuo limite|supera il limite|e stata interrotta|e stato interrotto|e stata fermata|e stato fermato|non è andato a buon fine|non è andata a buon fine|non andata a buon fine|stornato|revocato|revocata|è stato annullato|è stata annullata|non hai abbastanza|carta bloccata|pin errato
ro: respinsa|respins|refuzata|refuzat|esuata|esuat|fonduri insuficiente|nu a fost|sold insuficient|nereusita|anulata|neautorizat|neautorizata|nu a fost aprobata|nu a fost autorizata|nu a fost aprobat|întreruptă|întrerupt|a fost blocata|a fost blocat|a fost oprita|a fost oprit|a fost suspendata|a fost suspendat|a expirat|blocata din motive de securitate|blocat din motive de securitate|nu a reusit|depaseste limita|stornată|stornat|anulată|anulat|revocată|revocat|reversată
de: abgelehnt|fehlgeschlagen|nicht ausgefuhrt|nicht ausgefuehrt|nicht durchgefuhrt|nicht moglich|nicht genehmigt|zuruckgewiesen|storniert|unzureichende deckung|konnte nicht|konnten nicht|gescheitert|ungultig|fehlerhaft|geplatzt|erfolglos|nicht erfolgreich|nicht autorisiert|nicht freigegeben|nicht bestatigt|nicht bewilligt|nicht akzeptiert|abgebrochen|mangels deckung|nicht zustande gekommen|wurde gestoppt|wurde blockiert|wurde gesperrt|wurde ausgesetzt|wurde angehalten|wurde zuruckgehalten|wurde unterbrochen|ist abgelaufen|uberschreitet ihr limit|ubersteigt ihr limit|wurde gesperrt|wieder gutgeschrieben|irrtümlich|wieder aufgehoben|wurde aufgehoben|rückgängig gemacht|rückgängig|zurückgenommen|zurückgezogen|gestoppt|karte gesperrt|karte ist gesperrt|kein geld abgebucht|kein betrag abgebucht|nicht genug geld|nicht genugend guthaben|zu wenig guthaben|falsche pin|nicht belastet
nl: geweigerd|mislukt|afgewezen|niet gelukt|kon niet|onvoldoende saldo|niet uitgevoerd|geannuleerd|afgekeurd|ongeldig|niet geslaagd|niet goedgekeurd|niet geautoriseerd|niet geaccepteerd|niet bevestigd|afgebroken|is geblokkeerd|werd geblokkeerd|is tegengehouden|is gestopt|is opgeschort|is verlopen|is onderbroken|overschrijdt je limiet|overschrijdt uw limiet|ingetrokken|teruggeboekt|teruggedraaid|ongedaan gemaakt|gestorneerd|geblokkeerd|te weinig saldo|niet genoeg saldo|niet genoeg geld|saldo te laag|verkeerde pincode
af: afgekeur|geweier|misluk|onvoldoende fondse|kon nie|is geblokkeer|is gestop|het verval
sv: nekad|nekat|nekades|misslyckades|avvisad|avvisades|kunde inte|avbruten|medges ej|medgavs ej|tackning saknas|inte godkand|inte godkant|inte godkants|ej godkand|ej godkant|godkandes inte|godkandes ej|stoppades|har stoppats|sparrades|har sparrats|blockerades|har blockerats|har gatt ut|avbrots|ångrades|ångrat|ångrad|annullerat|annullerad|annullerats|annullerades|makulerat|makulerades|återkallad|återkallat|återförd|återfört|hävdes
nb: avvist|avslatt|mislyktes|kunne ikke|ikke gjennomfort|ikke dekning|ikke godkjent|ble ikke godkjent|ble stanset|stanset|ble stoppet|ble blokkert|er utlopt|ble holdt tilbake|angret|angres|annullert|kansellert|tilbakeført|reversert|makulert|hevet kjøpet
da: afvist|mislykkedes|kunne ikke|ikke gennemfort|ikke daekning|ikke godkendt|annulleret|blev ikke godkendt|blev stoppet|blev standset|blev blokeret|er udlobet|blev tilbageholdt|fortrudt|tilbageført|tilbagekaldt|ophævet
is: hafnad|mistokst|ekki naeg innistaeda|var stodvud|var stodvad|stodvud|rann ut|var lokad
fi: hylatty|epaonnistui|ei onnistunut|hylattiin|ei voitu|kate ei riita|peruutettu|ei hyvaksytty|ei hyvaksytta|pysaytetty|pysaytettiin|estetty|estettiin|keskeytetty|keskeytettiin|vanhentunut|vanhentui|peruttiin|peruttu|peruutettiin|peruuntui|perutettiin|mitätöity|mitätöitiin
et: ebaonnestus|tagasi lukatud|keelduti|ei onnestunud|puuduvad vahendid|ei kinnitatud|ei ole kinnitatud|jai tegemata|peatati|on peatatud|blokeeriti|on blokeeritud|aegus|on aegunud|tühistati|tühistatud|annulleeritud|tagasi kantud
lv: noraidits|noraidita|neizdevas|atteikts|nepietiek|nav apstiprinats|nav apstiprinata|netika apstiprinats|nav izdevies|nav izdevusies|tika apturets|apturets drosibas|tika bloketa|tika blokets|ir bloketa|ir blokets|atcelts|atcelta|anulēts|anulēta|atsaukts|atsaukta
lt: atmestas|atmesta|nepavyko|nepakanka|atsaukta|nesekminga|nepatvirtinta|nepatvirtintas|neautorizuota|sustabdyta|sustabdytas|uzblokuota|uzblokuotas|baigesi galiojimas|atšauktas|atšaukta|anuliuotas|anuliuota|stornuota|stornuotas
pl: odrzucona|nie powiodla|nieudana|odmowa|nie udalo|brak srodkow|nie zostala|nie zrealizowano|nieautoryzowana|nieprawidlowa|bledna|niezatwierdzona|nie zostala zatwierdzona|nie zatwierdzona|nie zostala zaakceptowana|niezaakceptowana|nie zaakceptowano|nie doszła do skutku|nie doszedł do skutku|nie doszło do skutku|brak środków|wstrzymane|wstrzymana|wstrzymany|wstrzymano|zablokowana|zablokowano|zablokowany|wygasla|wygaslo|zatrzymana|zatrzymano|przekracza limit|przekracza twoj limit|wycofana|wycofano|wycofany|wycofane|cofnięta|cofnięto|cofnięty|anulowana|anulowano|anulowany|anulowane|stornowana|stornowano|wystornowana|wystornowano
cs: zamitnuta|zamitnuto|zamitli|odmitnuta|odmitnuto|neuspesna|neuspesny|se nezdarila|nebyla|neprobehla|nedostatek|neprovedena|nezdarila|zrusena|neschvalena|nebyla schvalena|neautorizovana|neschvaleno|nepotvrzena|přerušena|přerušeno|nedostatek prostředků|pozastavena|pozastaveno|zastavena|zastaveno|zablokovana|zablokovano|vyprsela|vyprselo|prekracuje limit|prekracuje vas limit|stornována|stornován|stornováno|zrušena|zrušen|zrušeno|storno platby
sk: zamietnuta|zamietnute|zamietli|odmietnuta|neuspesna|nepodarilo|nepodarila|nedostatok|nebola|nevykonana|zrusena|neschvalena|nebola schvalena|neautorizovana|prerušená|nedostatok prostriedkov|pozastavena|pozastavene|zastavena|zastavene|zablokovana|zablokovane|vyprsala|vyprsalo|prekracuje limit|prekracuje vas limit|stornovaná|stornovaný|stornované|zrušená|zrušený|zrušené
sl: zavrnjena|zavrnjeno|neuspesna|neuspesno|ni uspelo|premalo sredstev|ni bila|preklicana|ni odobreno|ni odobrena|ni bilo odobreno|ni bila odobrena|neodobrena|zadrzana|zadrzano|ustavljena|ustavljeno|blokirana|blokirano|potekla|poteklo|stornirana|storniran|stornirano|preklican|preklicano|razveljavljena|razveljavljeno
hr: odbijena|odbijeno|neuspjesna|neuspjesno|nije uspjela|nije uspjelo|nedovoljno|nije provedena|nije izvrsena|nedostatna|nije odobrena|nije odobreno|nije odobren|neodobrena|nije autorizirana|zaustavljena|zaustavljeno|zaustavljen|obustavljena|obustavljeno|blokirana|blokirano|istekla|prelazi limit|stornirana|storniran|stornirano|otkazana|otkazan|otkazano|poništena|poništen|poništeno
bs: odbijena|odbijeno|neuspjesna|neuspjesno|nije uspjela|nedovoljno|nije izvrsena|nije odobrena|nije odobreno|nije odobren|zaustavljena|zaustavljeno|zaustavljen|obustavljena|obustavljeno|blokirana|blokirano|istekla|stornirana|storniran|stornirano|otkazana|otkazan|otkazano|poništena|poništen|poništeno
cnr: odbijena|odbijeno|neuspjesna|neuspjesno|nije uspjela|nedovoljno|nije izvrsena|nije odobrena|nije odobreno|nije odobren|zaustavljena|zaustavljeno|zaustavljen|obustavljena|obustavljeno|blokirana|blokirano|istekla
sr: odbijena|odbijeno|neuspesna|neuspesno|nije uspela|nedovoljno|nije izvrsena|одбијена|неуспешна|недовољно|nije odobrena|nije odobreno|nije odobren|neodobrena|zaustavljena|zaustavljeno|zaustavljen|obustavljena|obustavljeno|blokirana|blokirano|istekla|заустављена|заустављено|обустављена|обустављено|блокирана|блокирано|истекла|stornirana|storniran|stornirano|otkazana|otkazan|otkazano|poništena|poništen|poništeno|сторнирана|сторниран|сторнирано|отказана|отказан|отказано|поништена|поништен|поништено
mk: одбиена|неуспешна|недоволно|не е извршена|odbiena|neuspesna|nedovolno|не е одобрена|не е одобрено|не е прифатена|запрена|запрено|запрен|блокирана|блокирано|истече|задржана|задржано|zaprena|zapreno|blokirana|blokirano|откажано|откажана|откажан|сторнирана|сторнирано|сторниран|поништена|поништено|поништен
bg: отказана|отказано|неуспешна|неуспешно|недостатъчна|недостатъчни|отхвърлена|otkazana|neuspeshna|nedostatachna|не е одобрена|не е одобрено|не беше одобрена|неодобрена|не е потвърдена|не е приета|спряна|спряно|спрян|блокирана|блокирано|изтече|задържана|задържано|сторнирано|сторнирана|сторниран|отменено|отменена|отменен|анулирано|анулирана|анулиран
sq: refuzua|deshtoi|refuzuar|e pamjaftueshme|nuk u krye|i pamjaftueshem|u ndalua|u bllokua|ka skaduar|u pezullua
el: απορριφθηκε|απετυχε|απεριφθη|ανεπαρκες|δεν ολοκληρωθηκε|δεν εγινε|ακυρωθηκε|μη εγκεκριμενη|απορριψη|δεν εγκριθηκε|δεν επιβεβαιωθηκε|μπλοκαριστηκε|σταματησε|ανασταληκε|ανασταλθηκε|εχει λήξει|ακυρώθηκε|ακυρωμένη|ακύρωση|αντιλογίστηκε|αντιλογισμός|ανακλήθηκε
hu: elutasitva|elutasitottuk|sikertelen|nem sikerult|fedezethiany|nincs fedezet|visszautasitva|elutasitas|meghiusult|nem engedelyezett|nem engedelyeztuk|nincs jovahagyva|nem lett jovahagyva|megszakadt|nem jött létre|fedezethiány|leallitottuk|leallitasra kerult|felfuggesztettuk|felfuggesztve|letiltottuk|blokkoltuk|lejart|meghaladja a limit|visszavonták|visszavonva|visszavont|törölve|törölték|törölt|sztornózva|sztornózták|sztornó|érvénytelenítve
ru: отказ|отклонен|отклонена|отклонено|неуспешно|неуспешна|не удалось|недостаточно|не выполнен|не выполнена|не прошла|не прошел|отменена|отменен|otkaz|otklonen|otklonena|nedostatochno|neuspeshno|ne vypolnen|otmena operacii|otmena operatsii|otmena pokupki|отмена операции|отмена покупки|otmenena blokirovka|отменена блокировка|ошибка|недействительна|недействителен|не одобрен|не одобрена|не одобрено|не подтвержден|не подтверждена|не принят|не принята|не авторизован|не получилось оплатить|не получилось|не удалось оплатить|приостановлен|приостановлена|приостановлено|заблокирован|заблокирована|заблокировано|остановлен|остановлена|остановлено|превышает лимит|просрочен|возвращен|возвращена|возвращено|сторнирован|сторнирована|сторнировано|аннулирован|аннулирована|аннулировано|отменено|отозван|отозвана|неверный пин|неверный пин-код|карта заблокирована|средства не списаны
uk: відмова|відхилено|відхилена|неуспішно|не вдалося|недостатньо|не виконано|скасовано|скасована|помилка|недійсна|не схвалено|не схвалена|не підтверджено|не прийнято|не вийшло оплатити|не вдалося оплатити|призупинено|призупинена|заблоковано|заблокована|зупинено|зупинена|перевищує ліміт|анульовано|анульована|анульований|скасований|скасування|сторновано|відкликано
kk: қабылданбады|жеткіліксіз|сәтсіз|орындалмады|бас тартылды|тоқтатылды|бұғатталды|қайтарылды|жойылды|болдырылмады
ky: четке кагылды|жетишсиз|аткарылган жок|ийгиликсиз|токтотулду|блоктолду
uz: rad etildi|yetarli emas|amalga oshmadi|bekor qilindi|рад этилди|етарли эмас|амалга ошмади|otkaz|to'xtatildi|bloklandi|bekor boʻldi|бекор қилинди
az: imtina|redd edildi|kifayet qeder|ugursuz|kifayet etmir|legv edildi|dayandirildi|bloklandi|vaxti bitdi|ləğv edildi|ləğv olundu|ləğv edilib|geri qaytarıldı|geri qaytarılıb
tk: yetmeyar|sowsuz
tr: reddedildi|reddedilmistir|basarisiz|gerceklestirilemedi|yetersiz|yapilamadi|yapilamamistir|onaylanmadi|iptal edildi|iptal edilmistir|gerceklesmedi|gerceklesmemistir|tamamlanamadi|hatali|gecersiz|onaylanamadi|kabul edilmedi|alınamadı|alınamamıştır|tahsil edilemedi|zaman asimina ugradi|zaman asimi|durduruldu|bloke edildi|askiya alindi|limitinizi asiyor|iptal edilen|iptal oldu|geri döndü|geri alındı|geri çevrildi
mn: амжилтгүй|хүрэлцэхгүй|цуцлагдлаа|amjiltgui
ar: مرفوض|مرفوضه|تم رفض|رفض|لم تتم|لم يتم|فشل|فشلت|غير كاف|غير كافي|عدم كفايه|تعذر|غير ناجحه|ملغاه|تم الغاء|لم تنجح|رصيد غير كاف|لا يوجد رصيد كاف|لا يكفي|شيك مرتجع|تم ارجاع شيك|ارجاع الشيك|ارجاع شيك|بدون دفع|لم ينجح|لم تكتمل|لم يكتمل|لم تنفذ|لم ينفذ|غير ناجح|لم تقبل|لم يقبل|لم تعتمد|غير صالحه|غير صحيح|لم تتم الموافقة|لم يتم قبول|غير معتمدة|لم يتم اعتماد|تم ايقاف|موقوفه|تم حظر|محظوره|انتهت صلاحيه|تتجاوز الحد|يتجاوز الحد
fa: ناموفق|رد شد|كافي نيست|موجودي ناكافي|لغو شد|انجام نشد|مسدود شد|متوقف شد|منقضی شد|برگشت خورد|برگشت داده شد|باطل شد
ur: ناکام|مسترد|ناکافی|نہیں ہو سکی|منسوخ
he: נדחתה|נדחה|סורבה|סורב|נכשלה|נכשל|אין יתרה|לא אושרה|לא בוצעה|בוטלה|יתרה לא מספיקה|לא אושר|נחסמה|נחסם|הופסקה|פג תוקף|חורגת מהמסגרת|הוחזרה|הוחזר|בוטל
hi: असफल|विफल|अस्वीकृत|अपर्याप्त|नहीं हो सका|रद्द|अस्वीकार|रोक दिया गया|रोका गया|ब्लॉक किया गया
mr: अयशस्वी|नाकारला|अपुरी
ne: असफल|अस्वीकृत|अपर्याप्त
bn: ব্যর্থ|প্রত্যাখ্যান|অপর্যাপ্ত|বাতিল|সফল হয়নি|অসফল
ta: தோல்வி|நிராகரிக்கப்பட்டது|போதிய இருப்பு இல்லை|நடக்கவில்லை
si: අසාර්ථක|ප්‍රතික්ෂේප|ප්රතික්ෂේප|ප්‍රමාණවත් නොවේ|සිදු නොවීය|සිදු නොවුණි
th: ไม่สำเร็จ|ถูกปฏิเสธ|ไม่เพียงพอ|ล้มเหลว|ไม่สามารถ|ยกเลิก|ผิดพลาด|ไม่ถูกต้อง|ไม่ได้รับอนุมัติ|ไม่ได้รับการอนุมัติ|ไม่อนุมัติ|ถูกระงับ|ถูกบล็อก|หมดเวลา|เกินวงเงิน
lo: ບໍ່ສຳເລັດ|ຖືກປະຕິເສດ|ບໍ່ພຽງພໍ
km: មិនជោគជ័យ|បរាជ័យ|ត្រូវបានបដិសេធ|មិនគ្រប់គ្រាន់
my: မအောင်မြင်|ငြင်းပယ်|မလုံလောက်
vi: khong thanh cong|that bai|tu choi|khong du|bi huy|khong duoc chap nhan|khong thuc hien duoc|giao dich loi|loi giao dich|không được chấp thuận|không được duyệt|chưa được duyệt|bi chan|bi tam dung|bi dung|het han|vuot han muc|đã hủy|bị hủy|đã huỷ|bị huỷ
id: gagal|ditolak|tidak cukup|dibatalkan|tidak berhasil|tidak dapat|tidak valid|kesalahan|tidak disetujui|belum disetujui|diblokir|dihentikan|kedaluwarsa|ditangguhkan|melebihi limit|ditarik kembali
ms: gagal|tidak berjaya|tidak mencukupi|dibatalkan|tidak dapat|tidak diluluskan|disekat|dihentikan|tamat tempoh|ditangguhkan|melebihi had|ditarik balik
fil: hindi natuloy|hindi nagtagumpay|kulang ang|na-decline|hindi pumasok|nabigo|kinansela|nakansela|binawi|na-cancel|na-void
zh-Hans: 失败|被拒绝|余额不足|未成功|交易拒绝|已取消|不足|被拒|拒绝|入账撤销|入账取消|存入撤销|转入撤销|未获批准|未授权|未批准|未获授权|被拦截|已拦截|超时|已过期|被冻结|被阻止|超出限额|超过限额
zh-Hant: 失敗|被拒絕|餘額不足|未成功|交易拒絕|已取消|不足|被拒|拒絕|未獲批准|入帳撤銷|入賬撤銷|入帳取消|存入撤銷|未授權|未批准|未獲授權|被攔截|已攔截|逾時|已過期|被凍結|被阻止|超出限額|超過限額
ja: できませんでした|失敗|承認されませんでした|残高不足|エラー|キャンセル|否認|ご利用いただけません|入金取消|入金取り消し|振込取消|承認できません|承認されません|停止されました|ブロックされました|期限切れ|限度額を超え|限度額超過|送金されていません|送金していません|振り込まれていません|引き落とされていません|引き落としされていません|支払われていません|支払いされていません|決済されていません|処理されていません|完了していません|入金されていません|利用されていません|成立していません|受け付けていません
ko: 실패|거절|잔액부족|한도초과|승인거절|불가|거부|잔액 부족|한도 초과|정지|입금취소|입금 취소|입금이 취소|이체취소|이체 취소|송금취소|송금 취소|승인되지 않았습니다|승인 거절|차단되|차단됐|중단되|중단됐|시간 초과|시간초과
sw: haikufanikiwa|imeshindikana|imeshindwa|hakuna salio|salio halitoshi|imekataliwa|umeshindwa|hailingani|haijakamilika|haijaidhinishwa|hayakufanikiwa|hayajakamilika|umezuiwa|imezuiwa|umesimamishwa|imesimamishwa|muda umeisha|yamefutwa|imefutwa|umefutwa|imebatilishwa|yamebatilishwa|imerudishwa|yamerudishwa
am: አልተሳካም|በቂ ሂሳብ የለም|ውድቅ
so: ma guulaysan|kuma filna|waa la diiday|fashilmay
rw: ntibyakunze|ntahagije|byanze
mg: tsy nety|tsy ampy|nolavina
ht: echwe|pa pase|pa gen ase|refize
pap: no a logra|rechasa|insuficiente|denega
ka: უარყოფილია|წარუმატებელი|არასაკმარისი|ვერ შესრულდა|შეფერხდა|შეჩერდა|დაიბლოკა|შეჩერებულია|დაბლოკილია|გაუქმდა|გაუქმებულია|გაუქმებული|უკუგატარდა
hy: մերժվել|մերժված|անբավարար|չհաջողվեց|ձախողվել|արգելափակվել է|կասեցվել է|դադարեցվել է|չեղարկվել է|չեղարկված|չեղարկվեց
tet: falla|la susesu
be: прыпынена|прыпынена|заблакавана|спынена|адменена|адменены|ануляваны|скасаваны
gu: નિષ્ફળ|નિષ્ફળ ગયો|નિષ્ફળ થયો|નિષ્ફળ રહ્યો|નકારવામાં આવ્યો|નકારાયો|રદ કરવામાં આવ્યો|રદ થયો|અસફળ|થયો નથી|થયા નથી|અપૂરતું બેલેન્સ
pa: ਅਸਫਲ|ਅਸਫ਼ਲ|ਅਸਫਲ ਰਿਹਾ|ਨਾਮਨਜ਼ੂਰ|ਰੱਦ ਕੀਤਾ|ਰੱਦ|ਫੇਲ੍ਹ|ਨਹੀਂ ਹੋਇਆ|ਨਹੀਂ ਹੋਏ
kn: ವಿಫಲ|ವಿಫಲವಾಗಿದೆ|ವಿಫಲವಾಯಿತು|ನಿರಾಕರಿಸಲಾಗಿದೆ|ತಿರಸ್ಕರಿಸಲಾಗಿದೆ|ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ|ರದ್ದು|ಆಗಿಲ್ಲ|ಯಶಸ್ವಿಯಾಗಿಲ್ಲ
ml: പരാജയപ്പെട്ടു|നിരസിച്ചു|നിരസിക്കപ്പെട്ടു|റദ്ദാക്കി|വിജയിച്ചില്ല|പൂർത്തിയായില്ല|നടന്നില്ല
te: విఫలమైంది|విఫలమయింది|విఫలం|తిరస్కరించబడింది|తిరస్కరించారు|రద్దు చేయబడింది|రద్దు|జరగలేదు|పూర్తి కాలేదు
ckb: سەرکەوتوو نەبوو|ڕەتکرایەوە|رەتکرایەوە|هەڵوەشێندرایەوە|شکستی هێنا
`),
  pending: lines(`
en: on hold|hold of|has been held|temporary hold|authorization hold|awaiting|is processing|being processed|yet to be|not yet|will be posted|held until|to accept|to claim|claim your|accept it|accept the|to receive it|to release|funds blocked|amount blocked|pre-auth|pre auth|preauth|pre-authorization|pre-authorisation|pre authorization|pre authorisation|status: initiated|has been initiated|is initiated|was initiated|been initiated|subject to being cleared|subject to clearance|subject to clearing|subject to realisation|subject to realization|was attempted|attempted at|attempted on|deposit your money by|deposit your funds by|to deposit your money|deposit your money|deposit it by|tap to verify|to verify it|verify this payment|verify a payment|verify your payment|verify this transaction|verify the transaction|you're making|you are making|confirm this payment|approve this payment|approve this transaction|approve this purchase|waiting for your approval|needs your approval|on its way|on the way|on their way|to be approved|to be confirmed|to be authorised|to be authorized|awaiting approval|awaiting confirmation|pending approval|once approved|if approved|must be approved|needs to be approved|payment processing|processing payment|still processing
es: pendiente|en proceso|en revision|retenido|retenida|en espera|por confirmar|preautorizacion|bloqueo temporal|para liberar|por acreditar|aguarde|en camino|por autorizar|por aprobar|pendiente de aprobacion|pendiente de autorizacion|pendiente de confirmar|debe ser autorizada|debe ser aprobada
pt: pendente|em analise|em processamento|em processo|aguardando|agendada|agendado|bloqueio temporario|pre-autorizacao|para liberar|retido|aguarde|aguarda|em aberto|a caminho|aguardando aprovacao|aguardando confirmacao|pendente de aprovacao|a aprovar
fr: en attente|en cours de traitement|en cours|preautorisation|blocage temporaire|a confirmer|en suspens|veuillez patienter|en route|en chemin|a valider|en attente de validation|doit etre valide|doit etre validee|doit etre confirme|doit etre confirmee|attend votre validation|attend votre confirmation|attend votre accord|a ete signalee comme suspecte|a ete signale comme suspect|signalee comme suspecte
it: in attesa|in elaborazione|in corso|in sospeso|prenotata|preautorizzazione|da confermare|in lavorazione|attendere|attendi|da autorizzare|in attesa di approvazione|in attesa di autorizzazione|deve essere autorizzata|deve essere confermata
ro: in asteptare|in curs|blocata|blocat|preautorizare|in procesare|in curs de procesare|in asteptarea aprobarii|trebuie aprobata|trebuie confirmata
de: ausstehend|vorgemerkt|in bearbeitung|reserviert|reservierung|wartet auf|vorlaufig|geblockt|bitte warten|auf dem weg|unterwegs|genehmigt werden|freigegeben werden|bestatigt werden|autorisiert werden|bestaetigt werden|wartet auf freigabe|wartet auf bestatigung|kartenzahlung angefragt|kartenumsatz angefragt|umsatz angefragt
nl: in behandeling|gereserveerd|wacht op|in afwachting|reservering|nog niet|onderweg|goedgekeurd worden|worden goedgekeurd|bevestigd worden|worden bevestigd|wacht op goedkeuring|wacht op bevestiging
sv: reserverat|reserverad|vantar|behandlas|under behandling|preliminar
nb: reservert|venter|under behandling|avventer
da: reserveret|afventer|under behandling
fi: varattu|katevaraus|odottaa|kasittelyssa
et: broneeritud|ootel|menetluses
lv: rezervets|gaida|apstrade
lt: rezervuota|laukia|vykdoma|apdorojama
pl: oczekuje|w trakcie|zablokowane|rezerwacja|w realizacji|w drodze|do zatwierdzenia|do potwierdzenia|oczekuje na zatwierdzenie|oczekuje na potwierdzenie|musi zostac zatwierdzona
cs: blokace|blokovano|ceka na|zpracovava se|rezervace|nezauctovan|ceka na schvaleni|ceka na potvrzeni|ke schvaleni|k potvrzeni
sk: blokacia|blokovane|caka na|spracovava sa|rezervacia
hu: zarolas|zarolva|zaroltunk|fuggoben|feldolgozas alatt|foglalas|varakozik
el: σε εκκρεμοτητα|δεσμευση|δεσμευτηκε|υπο επεξεργασια|εκκρεμει
bg: блокирана|блокирани|в изчакване|обработва се|резервирана|blokirana
hr: rezervirano|rezervacija|u obradi|na cekanju|blokirano
sr: rezervisano|rezervacija|u obradi|na cekanju|blokirano|резервисано|у обради
ru: в обработке|ожидает|заморожено|заблокировано|холд|резерв|обрабатывается|предавторизация|v obrabotke|ожидает подтверждения|ожидает одобрения|требует подтверждения|должен быть подтвержден
uk: в обробці|очікує|заблоковано|резерв|обробляється
tr: beklemede|provizyon|bekleniyor|isleme alindi|bloke|onay bekliyor|islemde|onayinizi bekliyor|onaylanmasi gerekiyor|onaylanmayi bekliyor
az: gozlemede|bloklan|icradadir
ar: قيد المعالجه|معلق|معلقه|قيد التنفيذ|محجوز|حجز مبلغ|قيد الانتظار|بانتظار|قيد المراجعه|تفويض عبر الانترنت|تفويض شراء|تفويض مسبق|خاضعه لعمليه تدقيق|خاضع للتحصيل|خاضعه للتحصيل|برسم التحصيل|مؤقتا|بشكل مؤقت|بصوره مؤقته
fa: در انتظار|در حال پردازش|مسدود|رزرو
he: בהמתנה|ממתין|ממתינה|בטיפול|בהקפאה
hi: लंबित|प्रक्रिया में|रोक
bn: অপেক্ষমান|প্রক্রিয়াধীন
th: รอดำเนินการ|กำลังดำเนินการ|รอการยืนยัน|กันวงเงิน
vi: dang xu ly|cho xu ly|tam giu|phong toa|cho xac nhan
id: menunggu|sedang diproses|tertunda|diblokir|dalam proses
ms: sedang diproses|menunggu|tertangguh|ditahan
zh-Hans: 处理中|待确认|冻结|预授权|待入账|待领取|审核中
zh-Hant: 處理中|待確認|凍結|預授權|待入帳|待領取|審核中
ja: 処理中|保留|承認待ち|確認中|仮売上
ko: 처리중|대기|보류|가승인|처리 중|접수
sw: inasubiri|inashughulikiwa|inachakatwa
gu: બાકી છે|પ્રક્રિયામાં|પેન્ડિંગ
pa: ਬਕਾਇਆ ਹੈ|ਪੈਂਡਿੰਗ|ਪ੍ਰਕਿਰਿਆ ਵਿੱਚ
kn: ಬಾಕಿ ಇದೆ|ಪ್ರಕ್ರಿಯೆಯಲ್ಲಿದೆ|ಪೆಂಡಿಂಗ್
ml: തീർപ്പുകൽപ്പിച്ചിട്ടില്ല|പ്രോസസ്സിംഗ്|പെൻഡിംഗ്
te: పెండింగ్|ప్రాసెస్ అవుతోంది|పెండింగ్‌లో ఉంది
ckb: چاوەڕوانە|لە چاوەڕوانیدایە
`),
  future: lines(`
en: will cost|will increase|will change|will go out|will leave|will be paid|is due to|due to be taken|is coming up|coming up|will renew|renews on|renewing|next bill|will expire|tomorrow|is scheduled|has been scheduled|will be credited|will receive|we'll take|we will take|we'll charge|will be sent|to be paid|going out on|will soon be|will be made|will be transferred|will take place|is expected|expected on|expected by|will be deposited|will be applied|will be withdrawn|is planned|will come out|is set to|will charge|will take|will collect|will debit|will deduct|will bill|we'll collect|we will charge|we will collect|is going to be|leaves your account on|will leave your account|leaves account
es: se cargara|se cobrara|se debitara|sera cargado|sera cobrado|sera debitado|programado|programada|proximo cobro|proximo pago|se renovara|vence|vencera|recuerda|recordatorio|te cobraremos|manana|se realizara|se descontara|proximamente|previsto|prevista|previstos|previstas|se espera|se hará el|se cobrará el|se realizará el
pt: sera debitado|sera cobrado|sera debitada|sera cobrada|sera descontado|programado|programada|agendamento|proximo pagamento|vence|vencera|lembrete|amanha|sera realizado|sera efetuado|sera creditado|previsto|prevista|previstos|previstas
fr: sera preleve|sera prelevee|seront preleves|sera debite|sera debitee|seront debites|sera credite|sera effectue|programme|prochain prelevement|prochaine echeance|a venir|rappel|demain|sera renouvele|sera verse|echeance le|prevu|prevue|prevus|prevues|va etre|vont etre
it: verra addebitato|verra addebitata|sara addebitato|sara addebitata|verra effettuato|programmato|prossimo addebito|prossimo pagamento|scade|in scadenza|promemoria|domani|sara accreditato|si rinnovera|previsto|prevista|previsti|previste|verra|verranno
ro: va fi debitat|va fi debitata|va fi retinut|programat|programata|urmatoarea plata|scadenta|reamintim|maine|se va debita|se va retrage|va fi incasat|planificat|planificata|va fi efectuat|va fi efectuata
de: wird abgebucht|werden abgebucht|wird eingezogen|wird belastet|wird am|werden am|geplant|vorgesehen|nachste abbuchung|nachste zahlung|erinnerung|morgen|fallig am|demnachst|wird gutgeschrieben|wird verlangert|erwartet|voraussichtlich|angekundigt|wird|werden
nl: wordt afgeschreven|wordt binnenkort|zal worden|gepland|volgende betaling|herinnering|morgen|wordt geincasseerd|wordt verlengd|verloopt|verwacht|aangekondigd|wordt|worden|zal|zullen
sv: kommer att|dras den|planerad|paminnelse|imorgon|nasta betalning|forfaller|forvantas|beraknas
nb: vil bli|trekkes den|planlagt|paminnelse|i morgen|neste betaling|forfaller|forventes|forventet
da: vil blive|traekkes den|planlagt|pamindelse|i morgen|naeste betaling|forfalder|forventes|forventet
fi: veloitetaan|tullaan|eraantyy|muistutus|huomenna|seuraava maksu|odotetaan
et: voetakse maha|meeldetuletus|homme|jargmine makse|debiteeritakse
lv: tiks|atgadinajums|rit|nakamais maksajums
lt: bus nurasyta|primename|rytoj|kitas mokejimas|bus nuskaiciuota
pl: zostanie|zostana|pobierzemy|jutro|termin platnosci|przypominamy o|planowana|planowany|nadchodzi|przewidywana|przewidywany|przewidywane
cs: bude|budou|zitra|pripominame|splatnost|naplanovan|strhneme|nadchazejici|ocekavana|ocekavany|predpokladane
sk: bude|budu|zajtra|pripominame|splatnost|naplanovan|strhneme
sl: bo|bodo|jutri|opomnik|zapade|nacrtovan
hr: bit ce|ce biti|sutra|podsjetnik|dospijeva|zakazan|teretit cemo
bs: bit ce|ce biti|sutra|podsjetnik|dospijeva|zakazan
cnr: bice|ce biti|sutra|podsjetnik|dospijeva|zakazan
sr: bice|ce biti|sutra|podsetnik|dospeva|zakazan|биће|сутра|подсетник
bg: ще бъде|ще бъдат|утре|напомняме|падеж|предстои|shte bade
mk: ќе биде|ќе бидат|утре|потсетуваме|достасува
sq: do te|neser|kujtese|afati
el: θα χρεωθει|θα γινει|θα πιστωθει|αυριο|υπενθυμιση|προγραμματισμενη|ληγει|προσεχης|αναμενεται
hu: fogjuk|kerul levonasra|holnap|emlekezteto|esedekes|hamarosan|utemezett|levonasra kerul|várható|várhatóan
ru: будет|будут|спишем|завтра|напоминаем|напоминание|следующий платеж|предстоящий|запланирован|скоро|spishem|budet|napominaem|ожидается|планируется|предстоит
uk: буде|будуть|спишемо|завтра|нагадуємо|наступний платіж|заплановано|очікується|планується
kk: болады|ертең|ескертеміз|келесі төлем|шегеріледі
uz: bo'ladi|ertaga|eslatamiz|keyingi to'lov|бўлади|эртага|yechiladi|ечилади
az: olacaq|sabah|xatirladiriq|novbeti odenis|silinecek
tr: cekilecek|cekilecektir|tahsil edilecektir|tahsil edilecek|yarin|hatirlatma|odenecek|odenecektir|yapilacaktir|yatirilacaktir|son odeme|vadesi|yenilenecek|sonraki odeme|beklenmektedir|planlanan|yapilacak
ar: سيتم|سوف يتم|سوف|غدا|تذكير|نذكركم|نذكرك|القسط القادم|الدفعه القادمه|مجدول|سيخصم|يستحق|يتم تحويل|يتم خصم|يتم سحب|يتم ايداع|يتم اضافه|يتم سداد|يتم شحن|يتم الخصم|يتم التحويل|يتم السحب|جاري تحويل|جاري خصم|جاري تنفيذ|جاري معالجه|جار تحويل|جار تنفيذ|جار معالجه|من المتوقع|متوقع
fa: خواهد شد|فردا|يادآوري|سررسيد|قسط بعدي
ur: ہوگا|جائے گا|کل|یاد دہانی|آئندہ
he: יחויב|תחויב|ייגבה|מחר|תזכורת|מתוכנן|עתידי|יתבצע
hi: किया जाएगा|होगी|कल|याद दिलाना|देय|अगली किस्त|काटा जाएगा
bn: করা হবে|হবে|আগামীকাল|মনে করিয়ে|পরবর্তী কিস্তি
th: จะถูกหัก|จะหัก|พรุ่งนี้|แจ้งเตือนชำระ|ครบกำหนด|จะตัด|กำหนดชำระ|ตั้งเวลา|รายการล่วงหน้า
vi: se bi|se duoc|ngay mai|nhac|den han|sap den|se tu dong|se trich
id: akan|besok|pengingat|jatuh tempo|terjadwal|dijadwalkan
ms: akan|esok|peringatan|dijadualkan|perlu dibayar
fil: ipapasa|bukas|paalala|naka-schedule
zh-Hans: 将于|将从|将在|明天|即将|到期|预计
zh-Hant: 將於|將從|將在|明天|即將|到期|預計
ja: 予定|明日|引き落とし予定|次回|間もなく|引き落とします|引落します|引落予定|振替予定|お支払い予定
ko: 예정|내일|출금예정|결제예정|납부예정
sw: itakatwa|kesho|kumbusho|itatozwa|utalipa
gu: થશે|કરવામાં આવશે|કાપવામાં આવશે
pa: ਕੀਤਾ ਜਾਵੇਗਾ|ਕੱਟੇ ਜਾਣਗੇ|ਹੋਵੇਗਾ
kn: ಮಾಡಲಾಗುವುದು|ಆಗಲಿದೆ|ಕಡಿತವಾಗಲಿದೆ
ml: ചെയ്യും|ഈടാക്കും|ഡെബിറ്റ് ചെയ്യും
te: చేయబడుతుంది|అవుతుంది|డెబిట్ అవుతుంది|కట్ అవుతుంది
`),
  request: lines(`
en: is asking|asked you|requesting|has requested|wants you to|pay request|payment link|please send|please transfer|asks for|asks you to|sent a request|you sent a request|request sent|a request for|kindly pay|please deposit|kindly transfer|kindly deposit|please make a payment|please settle|please remit|i sent you|i have sent you|i just sent|i mistakenly sent|i accidentally sent|send it back|send back the|return the money|return my money|kindly return|please return|please refund|refund me
es: te solicita|solicita|solicitud de|te esta pidiendo|te pidio|te pide|pide que|quiere que|solicito|cobro pendiente|enlace de pago|confirma tu compra|confirma la compra|confirma el pago|confirma tu pago|autoriza la compra|autoriza tu compra|autoriza el pago|autoriza tu pago|confirme su compra|confirme la compra|confirme el pago|solicitado|solicitada|por favor pague|favor pagar|favor de pagar|realice el pago|realiza el pago|realice su pago|debes pagar|debe pagar|tienes que pagar|efectue el pago|te envie|le envie|te transferi|te deposite|te mande|devuelveme|devuelvemelo|devuelvalo|me lo devuelves|me puedes devolver|me puede devolver
pt: solicitou|solicita|pediu|pedido de|esta pedindo|cobranca|esta cobrando|link de pagamento|solicitado|solicitada|efetue o pagamento|realize o pagamento|faca o pagamento|favor pagar|pague agora|pague ate|te enviei|te mandei|lhe enviei|enviei por engano|transferi por engano|pode devolver|me devolve|mandei errado
fr: vous demande|te demande|demande de|a demande|souhaite recevoir|lien de paiement|veuillez payer|veuillez regler|merci de regler|merci de payer|veuillez verser|veuillez effectuer|je t'ai envoye|je vous ai envoye|me rendre|me rembourser|renvoyez-moi|renvoie-moi
it: ti chiede|ha richiesto|richiesta di|ti ha chiesto|chiede|richiesto|effettua il pagamento|si prega di pagare|la preghiamo di pagare|paga ora|ti ho mandato|ti ho inviato|le ho inviato|puoi restituirmi|puo restituirmi|mi restituisca
ro: iti cere|solicita|cerere de|a solicitat
de: fordert|anfrage|bittet|mochte von dir|zahlungsaufforderung|geldanforderung|bitte uberweisen|bitte zahlen|bitte begleichen|bitte bezahlen|ich habe dir|ich habe ihnen|zuruckuberweisen|bitte zuruck|zahlung angefragt|uberweisung angefragt|geld angefragt|betrag angefragt|kauf angefragt
nl: betaalverzoek|vraagt|verzoek|wil dat je|aangevraagd|gelieve te betalen|betaal via|betaal nu|ik heb je|ik heb u|terugstorten|per ongeluk gestuurd
sv: begar|begaran|vill ha|ber dig|betalningsforfragan
nb: ber om|betalingsforesporsel|krever|ber deg
da: anmoder|anmodning|beder|opkraever
fi: pyytaa|maksupyynto|pyynto
pl: prosi|prosba o|wezwanie do|prosimy o wplate|prosimy o zaplate|prosimy zaplacic|ureguluj|wyslalem|wyslalam|przelalem|przelalam|prosze o zwrot
cs: zada|zadost o|chce po vas
sk: ziada|ziadost o
hu: ker|fizetesi kerelem|kerese|kerelem
ru: запрос|запросил|просит|запрашивает|zapros|оплатите|внесите|переведите|пополните|погасите|просим оплатить|необходимо оплатить|нужно оплатить|необходимо внести|oplatite|vnesite|popolnite|я отправил|я отправила|я перевел|я перевела|верните пожалуйста|верните деньги|ошибся номером|ошиблась номером
uk: запит|просить|запитує|сплатіть|оплатіть|внесіть|переведіть|поповніть|погасіть|я надіслав|я надіслала|я переказав|поверніть будь ласка
tr: istiyor|talep|para istegi|odeme talebi|talep etti|lutfen odeyin|lutfen odeyiniz|odeyiniz|yatiriniz|lutfen yatirin|odemenizi yapin|odeme yapiniz|gonderdim|yolladim|attim|yatirdim|havale ettim|iade eder misin|iade eder misiniz|geri gonderir misin|geri gonderir misiniz|geri gonderin|geri yollar misin|iade edin
ar: يطلب|طلب تحويل|طلب دفع|طلب منك|يرجي الدفع|طلب مبلغ|يرجي السداد|يرجي تحويل|يرجي ايداع|الرجاء السداد|الرجاء الدفع|الرجاء تحويل|الرجاء ايداع|قم بالدفع|قم بتحويل|قم بسداد|مطلوب دفع|بادر بالسداد|حولت لك|ارسلت لك|رجع المبلغ|رجع الفلوس|بالغلط|رجعه لي|رجعها لي
he: מבקש|בקשת תשלום|ביקש|מבקשת
hi: अनुरोध|मांग रहे|कृपया भुगतान करें|भुगतान करें|जमा करें
bn: অনুরোধ|চেয়েছেন
th: ขอเงิน|เรียกเก็บ|ขอให้คุณจ่าย|คำขอ|กรุณาชำระ|โปรดชำระ|กรุณาโอน|โปรดโอน|กรุณาฝาก|กรุณาจ่าย|โปรดจ่าย
vi: yeu cau|de nghi|nhac no|vui long thanh toan|vui long chuyen|vui long nop|vui long dong|hay thanh toan|hay chuyen|chuyen nham|gui lai giup|tra lai giup
id: meminta|permintaan|tagihan dari|minta uang|silakan bayar|silakan transfer|silahkan transfer|silahkan bayar|segera bayar|mohon bayar|harap bayar|mohon transfer|harap transfer|segera transfer|segera lakukan pembayaran|lakukan pembayaran|saya kirim|saya transfer|salah transfer|tolong kembalikan|mohon dikembalikan
ms: meminta|permintaan|sila bayar|sila pindahkan|sila buat bayaran|saya hantar|tersilap hantar|tolong pulangkan
fil: humihingi|request|nagsend ako|pinadala ko|nagkamali ako|pakibalik|paki balik|ibalik mo
zh-Hans: 向您收款|请求|催款|待支付|向你发起|请支付|请付款|请缴纳|请缴费|请转账|请汇款|请充值|请存入|请还款|请完成支付|请使用快捷支付|请使用云闪付|转错了|请退还|请转回|麻烦转回
zh-Hant: 向您收款|請求|催款|待支付|請支付|請付款|請繳納|請繳費|請繳交|請轉帳|請轉賬|請匯款|請存入|請還款|轉錯了|請退還|請轉回
ja: 請求|リクエスト|支払い依頼|送金依頼|お支払いください|お支払い下さい|お振込みください|お振込ください|お振り込みください|ご入金ください|振り込んでください|送金してください|入金してください|お支払いをお願い|ご入金をお願い|間違えて送金|返金してください
ko: 요청|청구|송금 요청|결제 요청|입금하세요|입금하십시오|입금해 주세요|입금해주세요|입금해 주시기|입금바랍니다|입금 바랍니다|송금하세요|송금해 주세요|송금해주세요|송금 바랍니다|이체하세요|이체해 주세요|이체해주세요|이체 바랍니다|이체바랍니다|납부하세요|납부해 주세요|납부해주세요|납부 바랍니다|납부바랍니다|결제하세요|결제해 주세요|결제해주세요|결제 바랍니다|보내주세요|보내 주세요|잘못 보냈|잘못 송금|돌려주세요
sw: anaomba|ombi la|tafadhali lipa|lipa sasa|nimekutumia|kimakosa|naomba unirudishie|rudisha hela|rudisha pesa
fa: اشتباهي واريز|واريز كردم|برگردانيد
hy: վճարման հայտ|վճարման հարցում|հայտ է ուղարկել
gu: વિનંતી|માંગણી|ચૂકવો
pa: ਬੇਨਤੀ|ਮੰਗੇ ਹਨ|ਭੁਗਤਾਨ ਕਰੋ
kn: ವಿನಂತಿ|ಕೋರಿದ್ದಾರೆ|ಪಾವತಿಸಿ
ml: അഭ്യർത്ഥന|അഭ്യർത്ഥിച്ചു|അടയ്ക്കുക
te: అభ్యర్థన|అభ్యర్థించారు|చెల్లించండి
`),
  otp: lines(`
en: verification code|security code|authentication code|login code|your code|code is|code to|code for|use code|confirm this payment|confirm this purchase|to confirm this|to approve this|to verify this|enter this|enter the code|do not disclose|don't give|expires in|will expire in|use the code|using the code|with the code|to confirm the payment|to confirm the purchase|to confirm your payment|to confirm your purchase|to authorise the|to authorize the|to approve the payment|to approve the purchase
es: clave|contrasena|para confirmar|para autorizar|para validar|no lo compartas|no la compartas|no comparta|codigo de verificacion|codigo de seguridad|codigo de confirmacion|codigo de validacion|tu codigo|su codigo|codigo es|token|expira en|es tu clave|clave dinamica
pt: senha|token|codigo de verificacao|codigo de seguranca|codigo de confirmacao|seu codigo|o codigo|codigo e|codigo para|nao compartilhe|nao partilhe|nao informe|para confirmar|para autorizar|para validar|valido por
fr: mot de passe|ne communiquez|ne partagez|pour valider|pour confirmer|a usage unique|ne le communiquez|ne jamais|code de verification|code de confirmation|votre code|code est|code confidentiel
it: codice di sicurezza|codice di verifica|codice otp|il codice|codice per|codice e|tuo codice|non condividere|non comunicare|per confermare|per autorizzare|password|valido per|usa e getta
ro: parola|nu comunica|nu divulga|pentru confirmare|pentru autorizare|valabil
de: niemals weiter|nicht weitergeben|zur bestatigung|zur freigabe|gultig|passwort|freigabe|sicherheitscode|einmalpasswort
nl: deel deze|deel nooit|om te bevestigen|bevestigingscode|geldig|wachtwoord
sv: engangskod|dela aldrig|lamna aldrig|losenord|for att godkanna
nb: engangskode|del aldri|passord|for a godkjenne|bankid
da: engangskode|del aldrig|adgangskode|for at godkende|mitid
fi: tunnusluku|kertakayttoinen|vahvistuskoodi|ala jaa|salasana
pl: kod autoryzacji|haslo|nikomu nie|do potwierdzenia|wazny
cs: overovaci|heslo|nikomu nesdelujte|k potvrzeni|autorizacni kod|platny
sk: overovaci|heslo|nikomu|na potvrdenie|autorizacny kod
hu: jelszo|ellenorzo kod|ne adja|megerositeshez|ervenyes|jovahagyashoz
el: κωδικος|μην|μιας χρησης|για επιβεβαιωση|ισχυει
bg: код за|парола|не споделяйте|потвърждение
hr: lozinka|ne dijelite|za potvrdu|jednokratna|vrijedi
sr: lozinka|ne delite|za potvrdu|jednokratna|vazi|лозинка
ru: пароль|никому не|для подтверждения|код подтверждения|не сообщайте|parol|kod podtverzhdeniya|nikomu
uk: пароль|нікому не|для підтвердження|код підтвердження|не повідомляйте
tr: sifre|dogrulama kodu|onay kodu|paylasmayiniz|paylasmayin|kimseyle|sifreniz|gecerli
ar: رمز التحقق|رمز|كلمه المرور|لا تشارك|الرقم السري|صالح لمده|لتاكيد|رمز التفعيل|لا تفصح|لمره واحده
fa: رمز پويا|رمز|رمز يكبار مصرف|كد تاييد|رمزدوم
he: קוד|סיסמה|אל תמסור|לאישור|חד פעמי|אימות
hi: ओटीपी|साझा न करें|पासवर्ड|वैध
bn: ওটিপি|পাসওয়ার্ড|শেয়ার করবেন না|পিন
th: รหัส|ห้าม|อย่าบอก|ยืนยันตัวตน|หมดอายุ
vi: ma xac thuc|ma otp|mat khau|khong cung cap|hieu luc|khong chia se
id: kode verifikasi|kode otp|kode rahasia|kode anda|kode keamanan|jangan berikan|jangan bagikan|rahasia|kata sandi|berlaku hingga
ms: kod|jangan kongsi|jangan dedahkan|kata laluan|sah
fil: huwag ibahagi|code|huwag ibigay
zh-Hans: 验证码|动态密码|校验码|切勿|请勿泄露|有效|勿告知
zh-Hant: 驗證碼|動態密碼|一次性密碼|切勿|請勿洩漏|有效|密碼
ja: 認証コード|ワンタイムパスワード|確認コード|暗証番号|教えないで|パスワード
ko: 인증번호|비밀번호|타인에게|유효시간|인증코드|노출
sw: nywila|namba ya siri|usimpe|msimbo
gu: ઓટીપી|કોડ
pa: ਓਟੀਪੀ|ਕੋਡ
kn: ಒಟಿಪಿ|ಕೋಡ್
ml: ഒടിപി|കോഡ്
te: ఓటీపీ|కోడ్
ckb: کۆدی|کۆد
`),
  promo: lines(`
en: win a|won|get up to|earn up to|cash loan|instant loan|loan offer|limited offer|only today|% off|flat|hurry|free|no cost emi|interest free|zero interest|gift|bonus|lucky|draw|prize|congrats|claim|eligible|book now|shop now|deal|winnings|you have been blocked|reactivate your account|has been blocked call|avail now|avail this|avail of|to avail|avail your|avail loan|avail instant|avail up to|avail exclusive|off your next|off your first|off your order|off on your next|for every|to opt in|opt in to|approved for|you're approved|you are approved|you've been approved|you have been approved|get approved|can be used for|can be used at|can be used to
es: gana|aprovecha|obten|promocion|oferta|regalo|sorteo|premio|gratis|sin intereses|descuento|bono|felicidades|ganaste|participa|preaprobado|preaprobada|solicita ya|te prestamos|disponible para ti|hasta el
pt: ganhe|aproveite|oferta|promocao|sorteio|premio|gratis|sem juros|desconto|bonus|parabens|ganhou|pre-aprovado|contrate|participe|emprestimo de ate
fr: gagnez|profitez|offre|promotion|cadeau|tirage|prix|gratuit|sans frais|remise|bonus|felicitations|gagne|pre-approuve|beneficiez|tentez
it: vinci|approfitta|offerta|promozione|regalo|estrazione|premio|gratis|sconto|bonus|congratulazioni|hai vinto|preapprovato|richiedi ora|prestito fino
ro: castiga|profita|oferta|promotie|cadou|tragere|premiu|gratuit|reducere|bonus|felicitari|ai castigat|preaprobat
de: gewinnen|gewinne|sichern sie|sichere dir|angebot|aktion|geschenk|verlosung|preis|kostenlos|rabatt|bonus|gluckwunsch|gewonnen|vorab genehmigt|jetzt beantragen
nl: win|profiteer|aanbieding|actie|cadeau|gratis|korting|bonus|gefeliciteerd|gewonnen
sv: vinn|erbjudande|rabatt|gratis|bonus|grattis|vunnit|kampanj
nb: vinn|tilbud|rabatt|gratis|bonus|gratulerer|vunnet|kampanje
da: vind|tilbud|rabat|gratis|bonus|tillykke|vundet|kampagne
fi: voita|tarjous|alennus|ilmainen|bonus|onnittelut|voitit|etu
pl: wygraj|skorzystaj|promocja|prezent|losowanie|nagroda|gratis|bez oprocentowania|rabat|bonus|gratulacje|wygrales|zlap
cs: vyhrajte|ziskejte|nabidka|akce|darek|losovani|zdarma|sleva|bonus|gratulujeme|predschvalen|pujcka az
sk: vyhrajte|ziskajte|ponuka|akcia|darcek|zdarma|zlava|bonus|gratulujeme|predschvalen
hu: nyerjen|nyerj|ajanlat|akcio|ajandek|ingyen|kedvezmeny|bonusz|gratulalunk|elobiralt|hitel akar
el: κερδιστε|κερδισε|προσφορα|δωρο|κληρωση|δωρεαν|εκπτωση|συγχαρητηρια|προεγκεκριμενο
bg: спечелете|спечели|оферта|промоция|подарък|безплатно|отстъпка|бонус|поздравления|одобрен кредит
hr: osvojite|ponuda|akcija|poklon|besplatno|popust|bonus|cestitamo|preodobren
sr: osvojite|ponuda|akcija|poklon|besplatno|popust|bonus|cestitamo|освојите|понуда|попуст
ru: выиграйте|получите|предложение|акция|подарок|розыгрыш|бесплатно|скидка|бонус|поздравляем|одобрен кредит|одобрена|кредит до|кешбэк до|оформите|успейте
uk: вигравайте|отримайте|пропозиція|акція|подарунок|безкоштовно|знижка|бонус|вітаємо|кредит до|оформіть
tr: kazan|kazanin|firsat|kampanya|hediye|cekilis|ucretsiz|indirim|bonus|tebrikler|kazandiniz|faizsiz|onayli kredi|basvur|hemen
az: qazan|kampaniya|hediyye|endirim|pulsuz|bonus|tebrik
ar: اربح|اغتنم|عرض|هديه|سحب علي|جائزه|مجانا|بدون فوائد|خصم يصل|خصم حتي|مبروك|ربحت|تهانينا|قدم الان|تمويل يصل|احصل علي|فرصه|عروض
fa: برنده|جايزه|تخفيف|هديه|رايگان|جشنواره|قرعه كشي|تبريك
he: זכה|זכית|מבצע|הטבה|מתנה|הנחה|חינם|הגרלה|ברכות|הלוואה עד
hi: जीतें|ऑफर|इनाम|मुफ्त|छूट|बोनस|बधाई|लोन पाएं
bn: জিতুন|অফার|পুরস্কার|ফ্রি|ছাড়|বোনাস|অভিনন্দন
th: ลุ้น|โปร|ฟรี|ส่วนลด|รับเลย|ยินดีด้วย|สมัครเลย|พิเศษ|ดอกเบี้ย
vi: trung thuong|uu dai|khuyen mai|qua tang|mien phi|giam gia|chuc mung|co hoi|hoan den|vay den|tang ngay
id: menangkan|promo|hadiah|gratis|diskon|bonus|selamat anda|undian|pinjaman hingga|cashback hingga|klaim|dapatkan
ms: menangi|promosi|hadiah|percuma|diskaun|bonus|tahniah|cabutan|dapatkan|pinjaman
fil: manalo|promo|regalo|libre|diskwento|bonus|pagbati|i-claim
zh-Hans: 赢取|优惠|礼品|抽奖|免费|折扣|恭喜|立即申请|可享|领取红包|免费领|贷款额度|额度高达|满减|退订|参与活动|参加活动|优惠券
zh-Hant: 贏取|優惠|禮品|抽獎|免費|折扣|恭喜|立即申請|可享|免費領|貸款|迎新|回贈高達|參與活動|參加活動|優惠券
ja: キャンペーン|プレゼント|抽選|無料|割引|当選|おめでとう|お得|限定|最大
ko: 이벤트|혜택|경품|무료|할인|당첨|축하|대출한도|최대|수신거부|광고
sw: shinda|ofa|zawadi|bure|punguzo|bonasi|hongera|mkopo hadi|jishindie
am: ያሸንፉ|ሽልማት|ነፃ|ቅናሽ|እንኳን ደስ
so: guulayso|abaalmarin|bilaash|qiimo dhimis|hambalyo
ka: მოიგეთ|აქცია|საჩუქარი|უფასო|ფასდაკლება|ბონუსი|გილოცავთ
hy: շահեք|ակցիա|նվեր|անվճար|զեղչ|բոնուս|շնորհավորում
gu: ઓફર|છૂટ|કેશબેક મેળવો|લોન
pa: ਪੇਸ਼ਕਸ਼|ਛੋਟ|ਲੋਨ
kn: ಆಫರ್|ರಿಯಾಯಿತಿ|ಸಾಲ
ml: ഓഫർ|കിഴിവ്|വായ്പ
te: ఆఫర్|తగ్గింపు|రుణం
ckb: داشکاندن|ئۆفەر
`),
  dueOrStatement: lines(`
en: bill of|bill for|is payable|outstanding|total bill|bill amount|amount payable|please pay|pay before|balance due|payment is due|to avoid|arrears|minimum amount|new statement|your bill
es: vence el|fecha limite|pago minimo|total a pagar|estado de cuenta|monto a pagar|importe a pagar|su factura|tu factura|deuda|saldo vencido|cuota vence|resumen de cuenta|minimo a pagar|pagar antes|pago mensual|pago mensual de|mensualidad de|mensualidades de
pt: vence em|vencimento|pagamento minimo|total a pagar|extrato|fatura de|fatura fechada|valor a pagar|em atraso|fatura no valor|pague ate|divida
fr: a payer|a regler|date limite|montant minimum|releve|facture de|votre facture|impaye|montant du|echeance|avant le|solde du
it: da pagare|scadenza|estratto conto|importo minimo|fattura|bolletta di|bolletta|insoluto|entro il|saldo dovuto
ro: de plata|scadenta|extras de cont|suma minima|factura|restanta|pana la data|total de plata
de: fallig|faellig|zu zahlen|rechnung uber|kontoauszug|mindestbetrag|offener betrag|abrechnung|zahlbar bis|offen
nl: te betalen|vervaldatum|rekeningoverzicht|factuur|openstaand|afschrift|minimaal te betalen|uiterlijk
sv: att betala|forfallodag|faktura|kontoutdrag|minsta belopp|senast
nb: a betale|forfallsdato|faktura|kontoutskrift|minimumsbelop|senest|forfall
da: at betale|forfaldsdato|faktura|kontoudtog|senest|regning
fi: maksettava|erapaiva|lasku|tiliote|vahimmaismaksu|viimeistaan
et: maksta|tahtaeg|arve|valjavote
lv: jamaksa|termins|rekins|izraksts
lt: moketi|terminas|saskaita uz|israsas
pl: do zaplaty|termin|faktura na|wyciag|kwota do|zaleglosc|platne do
cs: k uhrade|splatnost|vypis|faktura|minimalni splatka|do data|dluzite|nedoplatek
sk: na uhradu|splatnost|vypis|faktura|minimalna splatka|nedoplatok
hu: fizetendo|hatarido|szamlakivonat|minimum fizetendo|tartozas|esedekes|szamla osszege|dijbekero
el: πληρωτεο|οφειλη|ληξη|λογαριασμος ποσου|ελαχιστη|αντιγραφο|εξοφληση εως|ποσο πληρωμης
bg: дължима|дължимо|падеж|извлечение|минимална|фактура|задължение|срок
hr: za platiti|dospijece|izvod|racun za|minimalni iznos|rok placanja|dugovanje
sr: za uplatu|dospece|izvod|racun za|minimalni iznos|rok placanja|dugovanje|за уплату|доспеће
ru: к оплате|задолженность|минимальный платеж|выписка|оплатите до|счет на сумму|срок оплаты|внесите|k oplate|zadolzhennost|начислен налог|начислены налоги|начислен штраф|начислен платеж|начислена пеня|начислены пени
uk: до сплати|заборгованість|мінімальний платіж|виписка|рахунок на|термін сплати|сплатіть до
tr: son odeme tarihi|asgari|ekstre|borcunuz|toplam borc|fatura tutari|odenecek tutar|faturaniz|donem borcu|ödeme günü geldi|son ödeme günü|ödeme zamanı geldi|ödeme vakti geldi
az: borc|odenilmelidir|son tarix|minimal odenis|cixaris
ar: المبلغ المستحق|مستحق|مستحقه|الحد الادني|كشف حساب|فاتوره|تاريخ الاستحقاق|يرجي السداد|واجب الدفع|متاخر|متاخرات|فاتورتكم|فاتورتك
fa: بدهي|سررسيد|صورتحساب|حداقل پرداخت|مهلت پرداخت|قبض شما
he: לתשלום|מועד אחרון|דף חשבון|חוב|יתרת חוב|פירוט חיובים
hi: देय|बकाया|न्यूनतम|बिल|अंतिम तिथि|विवरण
bn: বকেয়া|বিল|সর্বনিম্ন পরিশোধ|শেষ তারিখ|বিবরণী
th: ยอดชำระ|ครบกำหนด|ใบแจ้ง|ยอดค้าง|ชำระภายใน|ค่างวดที่ต้องชำระ
vi: han thanh toan|du no|sao ke|toi thieu|tien no|can thanh toan|hoa don|den han
id: jatuh tempo|tagihan|minimum pembayaran|total tagihan|tunggakan|bayar sebelum|lembar tagihan
ms: tarikh akhir|bil anda|bayaran minimum|tertunggak|penyata|baki tertunggak|perlu dibayar
fil: babayaran|takdang|bill mo|due sa
zh-Hans: 账单|应还|最低还款|还款日|到期还款|欠费|待还|应还款额
zh-Hant: 帳單|應繳|最低應繳|繳款截止|到期|欠款|結欠|賬單
ja: ご請求|請求額|お支払い期限|支払期日|ご利用明細|請求金額|請求確定|確定金額|確定額|金額確定|額確定|額が確定|分が確定|明細が確定|利用確定金額|利用確定額|ご利用確定金額|ご利用確定額
ko: 청구금액|카드값|카드 값|결제금액이 확정|결제금액 확정|이용대금이 확정|이용대금 확정|이용금액이 확정|이용금액 확정|납부|명세서|결제일|미납|연체|청구서|납부기한
sw: deni|unadaiwa|lipa kabla|ankara|bili|tarehe ya mwisho
gu: બાકી ચૂકવણી|છેલ્લી તારીખ|બિલ બાકી
pa: ਬਕਾਇਆ ਰਕਮ|ਆਖਰੀ ਮਿਤੀ
kn: ಪಾವತಿಸಬೇಕಾದ|ಕೊನೆಯ ದಿನಾಂಕ|ಬಾಕಿ ಮೊತ್ತ
ml: അടയ്‌ക്കേണ്ട|അവസാന തീയതി|കുടിശ്ശിക
te: చెల్లించవలసిన|చివరి తేదీ|బకాయి
is: eindaga|gjalddaga
`),
  balance: lines(`
en: bal|new bal|balance|a/c bal|clear bal|ledger bal|remaining|closing bal|you now have|now have
es: saldo|saldo actual|nuevo saldo|disponible|te queda|te quedan|le queda
pt: saldo|saldo atual|novo saldo|saldo apos|restam
fr: solde|nouveau solde|solde restant|il vous reste
it: saldo|disponibilita|nuovo saldo|saldo contabile|residuo
ro: sold|sold disponibil|sold curent
de: kontostand|saldo|neuer saldo|guthaben|restguthaben
nl: saldo|nieuw saldo|tegoed|resterend
sv: saldo|disponibelt|kvar pa
nb: saldo|disponibelt|gjenstar
da: saldo|disponibelt|restbelob
fi: saldo|kaytettavissa|jaljella
et: jaak|saldo|kontojaak
lv: atlikums|bilance
lt: likutis|likuciai|balansas
pl: saldo|stan konta|zostalo|pozostalo
cs: zustatek|zbyva|zustatek na uctu
sk: zostatok|zostava|disponibilny zostatok
sl: stanje|razpolozljivo|saldo
hr: stanje|raspolozivo|saldo|preostalo
bs: stanje|raspolozivo|saldo
cnr: stanje|raspolozivo|saldo
sr: stanje|raspolozivo|saldo|стање|расположиво
mk: состојба|салдо|расположливо|sostojba|saldo
bg: салдо|наличност|разполагаема|баланс|nalichnost|saldo|razpolagaema
sq: gjendja|balanca|bilanci|teprica
el: υπολοιπο|διαθεσιμο|νεο υπολοιπο|υπ.
hu: egyenleg|uj egyenleg|elerheto|rendelkezesre allo
ru: баланс|остаток|доступно|осталось|дост.|дост|balans|ostatok|dostupno|dost.|ost.|в запасе|bal
uk: баланс|залишок|доступно|зал.|bal|zalyshok
kk: қалдық|баланс|қолжетімді
ky: калдык|баланс|калдыгы
uz: qoldiq|balans|қолдиқ|баланс|ostatok|dostupno
az: qaliq|balans|mobil qaliq
tk: galyndy|balans
tr: bakiye|kalan bakiye|bakiyeniz|kullanilabilir bakiye|guncel bakiye
mn: үлдэгдэл|uldegdel|uldegdl|боломжит
ar: رصيد|الرصيد|رصيدك|المتبقي|الرصيد المتاح|رصيدكم|الرصيد الحالي
fa: مانده|موجودي
ur: بقایا|بیلنس|موجودہ بیلنس
he: יתרה|יתרתך|היתרה
hi: शेष|बैलेंस|उपलब्ध शेष|शेष राशि
bn: ব্যালেন্স|স্থিতি|অবশিষ্ট
ta: இருப்பு|மீதி
si: ශේෂය|ඉතිරි|ශේෂ
th: คงเหลือ|ยอดคงเหลือ|ยอดเงิน|เหลือ
lo: ຍອດເຫຼືອ|ເຫຼືອ|ຍອດເງິນ
km: សមតុល្យ|នៅសល់
my: လက်ကျန်
vi: so du|sdc|sd:|so du hien tai|sdkd
id: saldo|sisa saldo|saldo akhir|saldo anda
ms: baki|baki semasa|baki akaun|baki tersedia
fil: balanse|natitirang|balance
zh-Hans: 余额|可用余额|账户余额|剩余
zh-Hant: 餘額|結餘|可用餘額|剩餘
ja: 残高|口座残高|ご利用可能残高
ko: 잔액|잔고|남은 금액
sw: salio|salio lako|baki
am: ቀሪ|ቀሪ ሂሳብ|ሂሳብዎ
so: haraaga|hadhaaga|baaqiga
rw: asigaye|usigaranye|amafaranga asigaye
mg: solde|sisa
ka: ნაშთი|ბალანსი|დარჩენილი
hy: մնացորդ|հաշվեկշիռ
tet: saldu
eu: saldoa|saldo erabilgarria
gu: બેલેન્સ|બાકી રકમ
pa: ਬੈਲੇਂਸ|ਬਕਾਇਆ
kn: ಬ್ಯಾಲೆನ್ಸ್|ಶಿಲ್ಕು
ml: ബാലൻസ്|ബാക്കി
te: బ్యాలెన్స్|నిల్వ
ckb: باڵانس|ماوەی هەژمار|باڵانسی ماوە
`),
  card: lines(`
en: credit card|debit card|charge card|prepaid card|credit cards|virtual card|pay later|paylater|postpaid card
es: tarjeta de credito|tarjeta de debito|tarjeta credito|tarjeta debito|tarj. cred|tarj. deb
pt: cartao de credito|cartao de debito|cartao credito|cartao debito
fr: carte de credit|carte de debit|carte bancaire|carte bleue|carte de débit|carte débit|carte bancaire de débit
it: carta di credito|carta di debito
ro: card de credit|card de debit|cardul de credit|cardul de debit
de: kreditkarte|debitkarte|visa debit|debit mastercard
nl: creditcard|debitcard|betaalpas
sv: kreditkort|bankkort|betalkort|betalkort|debetkort
nb: kredittkort|bankkort|debetkort
da: kreditkort|dankort|betalingskort|debetkort
fi: luottokortti|pankkikortti|debit-kortti|credit-kortti|maksukortti
is: kreditkort|debetkort|kreditkorti|debetkorti
pl: karta kredytowa|karty kredytowej|karta kredytowa|karta debetowa|karty debetowej|karte kredytowa
cs: kreditni karta|kreditni kartou|kreditni karty|debetni karta|debetni kartou|debetni karty|platebni karta|platebni kartou|platebni karty
sk: kreditna karta|kreditnou kartou|kreditnej karty|debetna karta|debetnou kartou|debetnej karty|platobna karta|platobnou kartou|platobnej karty
hu: hitelkartya|bankkartya|betetkartya|hitelkartyas
hr: kreditna kartica|debitna kartica|kreditne kartice|debitne kartice|kreditnom karticom|debitnom karticom
sr: kreditna kartica|debitna kartica|platna kartica|kreditne kartice|debitne kartice|кредитна картица|дебитна картица|платна картица
bg: кредитна карта|дебитна карта|kreditna karta|debitna karta
el: πιστωτικη καρτα|χρεωστικη καρτα|πιστωτικης καρτας|χρεωστικης καρτας|πιστωτικη|πιστωτικης
ru: кредитная карта|кредитной карты|кредитной картой|кредитную карту|кредитной карте|дебетовая карта|дебетовой карты|дебетовой картой|дебетовой карте|кредитка
uk: кредитна картка|кредитної картки|кредитною карткою|кредитну картку|дебетова картка|дебетової картки|картка|картки|карткою|картку
tr: kredi karti|banka karti|kredi kartiniz|kredi kartinizdan|kredi kartinizla|banka kartinizla
id: kartu kredit|kartu debit|kartu debet|kartu
ms: kad kredit|kad debit|kad
vi: the tin dung|the ghi no|the td|the
th: บัตรเครดิต|บัตรเดบิต|บัตร
zh-Hans: 信用卡|借记卡|储蓄卡|贷记卡|银行卡
zh-Hant: 信用卡|金融卡|簽帳卡|扣賬卡|簽賬卡|提款卡
ja: クレジットカード|デビットカード|カード
ko: 신용카드|체크카드|카드
ar: بطاقه ائتمان|بطاقه الائتمان|بطاقتك الائتمانيه|البطاقه الائتمانيه|بطاقه ائتمانيه|بطاقه الخصم|بطاقه صراف|بطاقه مدي|بطاقه الصراف
fa: كارت اعتباري|كارت
he: כרטיס אשראי|כרטיס חיוב|כרטיס|כרטיסך
hi: क्रेडिट कार्ड|डेबिट कार्ड|कार्ड
bn: ক্রেডিট কার্ড|ডেবিট কার্ড|কার্ড
gl: tarxeta
eu: txartela|txartelarekin|txartelaz|txartel
mt: karta|bil-karta|bil-card
gu: કાર્ડ
pa: ਕਾਰਡ
kn: ಕಾರ್ಡ್
ml: കാർഡ്
te: కార్డు|కార్డ్
ckb: کارتەکەت|کارت
`),
  reference: lines(`
en: biller code|sort code|merchant code|store code|branch code|swift code|ifsc code|ifsc|bank code|authorization code|authorisation code|transaction code|reference code|promo code|country code|particulars|meter no|token|token no|exchange rate|fx rate|conversion rate|rate of|rate:|rate|units|by payment link|via payment link|through payment link|using payment link|approval no|approval number|approval code|confirmation number|confirmation code
es: codigo de comercio|codigo de operacion|codigo de autorizacion|codigo de referencia|codigo de seguimiento|clave de rastreo|tipo de cambio|tasa de cambio|t.c.|tasa|clave rastreo|cve rastreo|cve de rastreo|cve. rastreo|clave de rastreo spei
pt: codigo de autorizacao|codigo de autenticacao|codigo da transacao|taxa de cambio|cotacao|cambio
fr: code marchand|code operation|code autorisation|taux de change|taux|cours de change
it: codice di riferimento|codice autorizzazione|codice transazione|tasso di cambio|cambio
ro: curs de schimb|curs valutar|curs
de: wechselkurs|kurs|umrechnungskurs
nl: wisselkoers|koers
sv: vaxelkurs|kurs
nb: valutakurs|kurs
da: valutakurs|kurs
fi: vaihtokurssi|kurssi
pl: kurs wymiany|kurs|po kursie
cs: kurz|smenny kurz|zprava prijemci|zprava pro prijemce|prijemce|prijemci
sk: kurz|vymenny kurz|sprava pre prijemcu|prijemca|prijemcovi
hu: arfolyam|arfolyamon
el: ισοτιμια|τιμη συναλλαγματος
bg: курс|обменен курс|kurs
hr: tecaj|po tecaju
sr: kurs|po kursu|курс
ru: курс|по курсу|kurs|ballov nachisleno|баллов начислено|начислено баллов|бонусов начислено|nachisleno ballov|начислено бонусов
uk: курс|за курсом
tr: islem kodu|referans kodu|provizyon kodu|kur|doviz kuru|kuru
ar: سعر الصرف|سعر صرف|سعر التحويل
fa: نرخ ارز|نرخ
he: שער|שער המרה
th: อัตราแลกเปลี่ยน
vi: ty gia
id: kode transaksi|kode referensi|kode bank|kode unik|kurs|nilai tukar
ms: kadar tukaran|kadar pertukaran
zh-Hans: 汇率
zh-Hant: 匯率
ja: 為替レート|換算レート|レート
ko: 환율|적용환율
`),
  merchantBefore: lines(`
en: at|in|merchant|via|with|on
de: bei|an|handler
sv: hos|pa
nb: hos|pa|i
da: hos|i
is: hja
fi: kohteessa|yritykselle|kauppiaalle
et: kaupmees|kohas|poes|juures|kauplus
hu: helye|kereskedo
sl: na
pl: w|we|u
ru: в|место|магазин
uk: в|у
ko: 가맹점|가맹점명|상호명|상호
ja: 加盟店|利用先|ご利用先|で|店舗名|店名|利用店舗|利用店|支払先|加盟店名
zh-Hant: 喺|於|商店名稱|商戶名稱|特店名稱|商家名稱
lt: pas
si: හිදී
sw: katika|huko|dukani
be: у|на
lv: izmantota
az: ticarət nöqtəsi
zh-Hans: 商户名称|商户名|交易商户|商家名称|商家
gl: en|na|no
mt: għand|lil|fi
el: σε
`),
};

/** Words the sheets list that would misread ordinary text. */
exports.remove = {
  ru: { topup: ['автоплатеж', 'автоплатёж'] },
  ko: { purchase: ['일시불'] },
  el: { cardPayment: ['πληρωμή σας'] },
  en: { debitDone: ['your payment of', 'payment of', 'purchase', 'withdraw', 'transaction of', 'transaction with', 'dr', 'was completed', 'was processed', 'has been processed', 'processed on', 'is successful'], failed: ['blocked', 'over limit', 'was not', "wasn't", 'not been'], promo: ['p.a.', 'avail'], available: ['funds'], purchase: ['till', 'toll', 'charge'],
    request: ['approve payment', 'authorise payment', 'authorize payment'], dueOrStatement: ['reminder', 'closing balance'], bill: ['token', 'prepaid', 'giro'], topup: ['load', 'prepaid'],
    transfer: ['sent', 'fast', 'transferred', 'send money'], loan: ['pay in 3', 'pay in 4'], cardPayment: ['payment received', 'to your credit card', 'autopay', 'auto pay'], pending: ['blocked'], otp: ['approve', 'valid for', 'code', 'anyone', 'secret', 'verification', 'expires', 'confirm this', 'to approve', 'to confirm', 'to verify', 'to authorise'],
    card: ['ending', 'ending in', 'ending with'] },
  es: { cashback: ['reintegro'], cash: ['reintegro'], card: ['terminacion', 'terminada en', 'terminado en', 'term', 'term.'], otp: ['codigo'] },
  pt: { card: ['final'], otp: ['codigo'] },
  is: { cashback: ['bonus'], promo: ['bonus'] },
  fr: { cardPayment: ['votre paiement de', 'votre paiement'], purchase: ['marchand'], cash: ['versement'], balance: ['reste'], card: ['se terminant par'], otp: ['code', 'valable'] },
  it: { otp: ['codice'] },
  tr: { card: ['ile biten'], otp: ['gecerli'] },
  da: { salary: ['su'] },
  de: { debitDone: ['du hast'] },
  he: { refund: ['זיכוי'] },
  lt: { dueOrStatement: ['iki'] },
  id: { otp: ['kode', 'berlaku'] },
  'zh-Hans': { future: ['提醒'], promo: ['领取'], otp: ['有效'] },
  'zh-Hant': { request: ['請款'], future: ['提醒'], otp: ['有效', '密碼'] },
  ja: { future: ['お知らせします'] },
};
/**
 * Territories and small states the sheets left out: people live and bank there too, and "$45.60" in the Cayman Islands
 * is not a US dollar. `codes: currency | how it is written | b(efore), a(fter), x (both) | grouping | decimals | languages`;
 * `_` among the grouping marks stands for the spaces French and Nordic banks use.
 */
exports.countries = Object.fromEntries(`
AI MS: XCD | EC$ XCD $ | b | , | . | en
AS GU MH MP PW FM UM VG VI TC IO: USD | $ USD US$ | b | , | . | en
BQ: USD | $ USD US$ | b | ., | ,. | nl en pap
BM: BMD | $ BMD BD$ BM$ | b | , | . | en
KY: KYD | CI$ KY$ KYD $ | b | , | . | en
SX: XCG | XCG Cg Cg. NAf. NAf ANG | b | ., | ,. | en nl
GG IM JE GS: GBP | £ GBP | b | , | . | en
GI: GIP | £ GIP | b | , | . | en
FK: FKP | £ FKP | b | , | . | en
SH: SHP | £ SHP | b | , | . | en
CK NU PN TK: NZD | $ NZD NZ$ | b | , | . | en
CC CX KI NF NR TV: AUD | $ AUD A$ AU$ | b | , | . | en
FO GL: DKK | kr. kr DKK | x | . | , | da
AX: EUR | € EUR euro e | a | _ | , | sv fi
SJ: NOK | kr NOK | x | _. | , | nb
BL GF GP MF MQ PM RE TF YT: EUR | € EUR euros euro | a | _ | , | fr
NC PF WF: XPF | XPF F CFP FCFP F.CFP francs | a | _. | , | fr
LI: CHF | CHF Fr. SFr. sFr. | b | '’ | . | de
VA: EUR | € EUR euro Euro | x | . | , | it
XK: EUR | € EUR euro | x | ., | ,. | sq sr
EH: MAD | MAD DH Dh DHS د.م د.م. درهم | a | ._ | , | fr ar`.trim().split('\n').flatMap((line) => {
  const [codes, rest] = line.split(/: (.*)/s);
  const [currency, written, where, thousands, decimals, speaks] = rest.split(' | ');
  return codes.split(' ').map((code) => [code, { currency, written: written.split(' '), where: { b: 'before', a: 'after', x: 'both' }[where], thousands: [...thousands.replace('_', ' \u00a0\u202f')], decimals: [...decimals], speaks: speaks.split(' ') }]);
}));
/** More spellings of a country's money: Latin look-alikes in SMS, letters without their dots. */
exports.written = { AL: ['L', 'L.', 'lekësh'], MK: ['МКД'], RU: ['p', 'p.', 'r', 'r.'], BY: ['p', 'p.', 'r'], SA: ['رس', 'ر س'], AE: ['دإ'], KW: ['دك'], BH: ['دب'], QA: ['رق'], OM: ['رع'], EG: ['جم'] };
/** The languages banks write in, per country: settles which of two close languages a short alert is in. */
exports.speaks = Object.fromEntries(`NG:en GH:en KE:en,sw TZ:sw,en UG:en,sw RW:en,rw,fr BI:fr ET:en,am SO:so,en DJ:fr,ar SS:en ER:en ZA:en,af NA:en,af BW:en SZ:en LS:en ZM:en ZW:en MW:en
MZ:pt AO:pt MG:fr,mg MU:en,fr SC:en KM:fr CD:fr,sw CG:fr CM:fr,en GA:fr GQ:es,fr TD:fr,ar CF:fr ST:pt SN:fr CI:fr ML:fr BF:fr BJ:fr TG:fr NE:fr GN:fr GW:pt GM:en SL:en LR:en CV:pt MR:fr,ar
CN:zh-Hans HK:zh-Hant,en TW:zh-Hant MO:zh-Hant,en JP:ja KR:ko VN:vi TH:th,en ID:id MY:en,ms,zh-Hans SG:en,zh-Hans PH:en,fil KH:en,km LA:lo,en MM:my,en BN:en,ms TL:pt,tet
US:en,es CA:en,fr GB:en IE:en AU:en NZ:en MT:en,mt FJ:en PG:en SB:en VU:en,fr WS:en TO:en PL:pl CZ:cs SK:sk HU:hu RO:ro BG:bg HR:hr SI:sl RS:sr BA:bs,hr,sr ME:cnr,sr MK:mk,sq AL:sq XK:sq,sr MD:ro,ru
GR:el CY:el,en,tr EE:et,ru LV:lv,ru LT:lt UA:uk,ru BY:ru,be RU:ru DE:de AT:de LI:de CH:de,fr,it BE:nl,fr,de LU:fr,de,en NL:nl,en FR:fr ES:es,ca,gl,eu PT:pt IT:it AD:ca,es,fr MC:fr SM:it VA:it SE:sv NO:nb,en DK:da
FI:fi,sv IS:is BR:pt MX:es AR:es CO:es CL:es PE:es EC:es BO:es PY:es UY:es VE:es CR:es PA:es GT:es HN:es SV:es NI:es DO:es CU:es PR:es,en HT:ht,fr JM:en TT:en BB:en BS:en GY:en SR:nl BZ:en,es
CW:pap,nl,en AW:en,pap,nl SX:en,nl LC:en GD:en AG:en VC:en DM:en KN:en AE:en,ar SA:ar,en KW:en,ar BH:en,ar QA:en,ar OM:ar,en EG:ar,en JO:en,ar LB:en,ar,fr IQ:en,ar,ckb PS:ar,en SY:ar YE:ar SD:ar LY:ar
MA:fr,ar DZ:fr,ar TN:fr,ar IR:fa TR:tr IL:he,en,ar IN:en,hi,ta,mr,te,bn,kn,ml,gu,pa PK:en,ur BD:en,bn LK:en,si,ta NP:en,ne BT:en MV:en AF:en,fa GE:ka,en,ru AM:hy,en,ru AZ:az,ru KZ:ru,kk UZ:ru,uz KG:ru,ky TJ:ru,tg TM:tk,ru MN:mn`
  .split(/\s+/).map((row) => { const [code, languages] = row.split(':'); return [code, languages.split(',')]; }));
