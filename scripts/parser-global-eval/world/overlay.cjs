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
tet: se la'ós ita|se laos ita|se la'ós|karik la'ós|se ita la|karik|se lae|bainhira la'ós
en: if|in case|unless|should you|not you|you can|can be used|you may
es: si|en caso|caso contrario|puedes|puede usar|podes|puede|apenas|en cuanto|tan pronto como|tan pronto|una vez que
ca: si|en cas
pt: se|caso|voce pode|pode usar|podes|logo que|assim que|tão logo|uma vez que|depois que|quando recebermos|quando recebamos
fr: si|en cas|vous pouvez|tu peux|dès que|aussitôt que|une fois que
it: se|nel caso|qualora|puoi|puo
ro: daca|in cazul
de: wenn|falls|sollten|sofern|konnen sie|kannst du
nl: als|indien|mocht
af: indien|as jy|as jy nie|as dit nie jy|nie jy nie|indien nie|indien jy|as jy dit nie|nie deur jou gemaak nie|as jy nie hierdie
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
kk: егер|сіз болмасаңыз|сиз болмасаныз|бұл сіз болмасаңыз|бул сиз болмасаныз
ky: эгер|сиз эмес болсоңуз|сиз эмес болсонуз|бул сиз эмес болсоңуз|бул сиз эмес болсонуз
uz: agar|агар|siz bo'lmasangiz|siz bolmasangiz|сиз бўлмасангиз|bu siz bo'lmasangiz|bu siz bolmasangiz|бу сиз бўлмасангиз
tg: агар|агар ин шумо набошед
tk: eger|siz däl bolsaňyz|bu siz däl bolsaňyz
mn: хэрэв|хэрвээ|хийгээгүй бол|hiigeegui bol|та хийгээгүй бол|ta hiigeegui bol|herev
az: eger|sizə aid deyilsə|siz deyilsinizsə|siz etməmisinizsə|əgər
tr: eger|degilse|halinde|bilginiz disindaysa|size ait degilse|siz değilseniz|sen değilsen|siz yapmadıysanız|bu işlemi siz yapmadıysanız|bilginiz dışındaysa|bilgin dışındaysa|size ait değilse|eğer
ar: اذا|في حال|ان لم|ما لم|لو|يمكن استخدامه|يمكنك|بامكانك|اذا لم تقم|اذا ما كنت|اذا لم تكن|لو مش انت|اذا مو انت|في حال لم
fa: اگر|در صورت|چنانچه|اگر شما نبودید|در صورتی که|در صورت عدم انجام|در صورت عدم
ur: اگر|اگر یہ آپ نے نہیں کیا|اگر آپ نے نہیں
he: אם|במידה|במקרה|אם לא את|אם לא אתה|אם אינך|אם לא ביצעת|בכפוף|כפוף ל
hi: यदि|अगर|अगर यह आपने नहीं|यदि आपने नहीं|agar aapne nahi|agar
mr: जर|नसल्यास|केला नसल्यास|केले नसल्यास
ne: यदि|नगरेको भए|आफूले नगरेको भए|तपाईंले नगरेको भए
bn: যদি|আপনি না করে থাকলে|না করে থাকলে|যদি আপনি না
ta: இல்லையெனில்|என்றால்|நீங்கள் செய்யவில்லை என்றால்|செய்யவில்லை என்றால்|இல்லை என்றால்
si: නම්|නොකළේ නම්|ඔබ නොකළේ නම්
th: หาก|ถ้า|กรณี|หากไม่ใช่คุณ|หากท่านไม่ได้|หากคุณไม่ได้|ถ้าไม่ใช่คุณ|หากไม่ได้ทำ|กรณีไม่ใช่|หากมิได้
lo: ຖ້າ|ຫາກ|ຖ້າບໍ່ແມ່ນທ່ານ|ຖ້າທ່ານບໍ່ໄດ້|ຫາກບໍ່ແມ່ນທ່ານ|ຖ້າຫາກບໍ່ແມ່ນ|ກໍລະນີ
km: ប្រសិនបើ|បើមិនមែន|បើមិនមែនជាអ្នក|ប្រសិនបើមិនមែនជាអ្នក|ប្រសិនបើអ្នកមិនបាន|ក្នុងករណី|បើអ្នកមិនបាន
my: အကယ်၍|မဟုတ်ပါက|သင်မဟုတ်ပါက|သင် မဟုတ်ပါက|သင်မဟုတ်လျှင်|မလုပ်ခဲ့ပါက|သင်မလုပ်ခဲ့ပါက|သင် လုပ်ဆောင်ခြင်းမဟုတ်ပါက
vi: neu|nếu không phải|nếu bạn không|nếu không phải bạn|nếu quý khách không|trường hợp
id: jika|apabila|bila|kalau|bukan anda|jika bukan|bukan kamu|kalau bukan kamu|jika bukan anda|abaikan jika|jika anda tidak|jika tidak merasa|bila bukan anda|jika kamu tidak|kalo bukan
ms: jika|sekiranya|bukan anda|kalau|jika bukan anda|jika anda tidak|sekiranya bukan anda|jika ini bukan anda|kalau bukan anda|jika tidak
fil: kung|kung hindi ikaw|kung hindi mo|kung hindi ito ikaw|sakaling|kapag hindi|kapag
zh-Hans: 如果|如有|如非|如您|若|如需|如未|如非本人|如有疑问|若非本人|非本人操作|如不是您
zh-Hant: 如果|如有|如非|如您|若|如需|如未|如閣下|如非本人|如有疑問|若非本人|非本人|如不是您|唔係你|如非閣下
ja: 場合|もし|心当たりのない|覚えのない|心当たりがない|お心当たりがない|お心当たりのない|身に覚えのない|ご利用でない場合
ko: 아닐|아니라면|아니신|않은 경우|경우|본인이 아니|본인 사용이 아니|본인이 이용하지|본인 아닐|아니면
sw: kama hukufanya|ikiwa|endapo|iwapo|kama sio wewe|kama si wewe|kama hujafanya|kama hukufanya wewe|kama hukuidhinisha|ikiwa si wewe|ikiwa sio wewe
am: ከሆነ|ካልሆኑ|እርስዎ ካልሆኑ|ካልፈጸሙ|እርስዎ ካላደረጉት|እርስዎ ካልፈጸሙት|እርስዎ ካልፈጸሙ
so: haddii|haddii aanad|haddii aadan|haddii aanad adigu|haddii aanad adigu samayn|haddii aadan adigu
ht: si
rw: niba|niba atari wowe|niba atari mwe|niba utabikoze|niba atari wowe wabikoze
mg: raha|raha tsy ianao|raha tsy ianao no|raha tsy ianao no nanao|raha tsy nanao
ka: თუ|თუ ეს თქვენ არ ხართ|tu es tqven ar xart|tu es tkven ar khart|თუ ეს თქვენ არ იყავით|tu es tqven ar iyavit|tu es tkven ar iqavit|tu
hy: եթե|եթե գործարքը դուք չեք կատարել
pap: si
`);

exports.intoYours = lines(`
tet: ba ita-nia kartaun|ba ita-nia konta|iha ita-nia konta|ba ita-nia saldu|iha ita-nia kartaun|ba ita-nia karteira|ba ita-boot nia konta|iha ita-boot nia konta
ko: 고객님 계좌로|고객님의 계좌로|회원님 계좌로|회원님의 계좌로|내 계좌로|계좌로 들어왔어요|계좌로 입금|계좌에 입금|계좌에 들어|지갑에 충전|카드로 환불|카드로 취소
tg: ба ҳисоби шумо|ба хисоби шумо|ба корти шумо|ба кортатон|ба хисоб|дар корти шумо|дар корти шумост|дар ҳисоби шумо|дар хисоби шумо|ба ҳисобатон|ба хисобатон
en: into your|to your account|to your a/c|to your acc|to your acct|to your ac|in your account|in your a/c|to your card|to your wallet|to your bank account|to your mobile money|to your savings|to your current|in your favour|in your favor|to you by|to you from|to you
es: a tu cuenta|a su cuenta|en tu cuenta|en su cuenta|a tu favor|a su favor|a tu tarjeta|para ti de|a ti|a usted
ca: al teu compte|al seu compte
pt: na sua conta|na tua conta|em sua conta|para a sua conta|para a tua conta|para sua conta|para voce|a seu favor|na conta de voce|pra voce|a voce
fr: sur votre compte|a votre compte|vers votre compte|sur ton compte|en votre faveur|sur votre wallet|sur votre carte|a vous|a toi|dans votre compte|dans ton compte|à votre compte|à ton compte|sur ta carte|au compte|au crédit de votre compte|à votre solde|sur votre livret|sur ton livret|dans votre portefeuille|sur votre portefeuille
it: sul tuo conto|sul suo conto|sul vostro conto|a tuo favore|a suo favore|sulla tua carta|verso il tuo conto
ro: in contul tau|in contul dvs|in contul dumneavoastra|in contul dv|pe cardul tau|în contul tău|în contul dvs|în contul dumneavoastră|în cont|în contul meu|pe cardul tău|pe cardul dvs|pe card|pe contul tău|pe contul dvs|în portofel|în portofelul tău
de: auf ihr konto|auf dein konto|auf ihrem konto|auf deinem konto|zu ihren gunsten|an dich|an sie|auf Ihrem Konto|auf deinem Konto|auf Ihr Konto|auf dein Konto|auf Ihrer Karte|auf deiner Karte|auf Ihre Karte|auf deine Karte|auf Ihrem Girokonto|auf deinem Girokonto|auf Ihrem Tagesgeldkonto|auf deinem Tagesgeldkonto|auf Ihrem Sparkonto|auf deinem Sparkonto|auf deinem TWINT|auf Ihrem TWINT|auf dem Konto|auf Ihrem Privatkonto
nl: op je rekening|op uw rekening|naar je rekening|naar uw rekening|op jouw rekening|aan jou|aan u|op je betaalrekening|op uw betaalrekening|op je spaarrekening|op uw spaarrekening|op je zichtrekening|op uw zichtrekening|op je kredietkaart|op uw kredietkaart|op je kaart|op uw kaart|op je creditcard|op uw creditcard|aan je saldo
af: in jou rekening|na jou rekening|op jou kaart|op jou kredietkaart|in jou spaarrekening|by jou spaarrekening|op jou rekening|terug in jou rekening|terug op jou kaart|na jou kaart|nou op jou kredietkaart|na jou spaarrekening|in jou tjekrekening
sv: till ditt konto|pa ditt konto|in pa kontot|på ditt konto|in på ditt konto|in på kontot|på kontot|på sparkontot|in på sparkontot|på ditt sparkonto|på ditt kort|till ditt kort|på ditt lönekonto|på lönekontot
nb: til din konto|inn pa din konto|inn pa konto|på kontoen din|til kontoen din|inn på kontoen din|på konto|inn på konto|på kontoen|på sparekontoen din|på sparekonto|på kortet ditt|til kortet ditt|på brukskontoen|på lønnskontoen
da: til din konto|ind pa din konto|på din konto|ind på din konto|på kontoen|ind på kontoen|på dit kort|til dit kort|på din opsparing|på din opsparingskonto|på din lønkonto|på nemkontoen|på din nemkonto
is: inn a reikning|á reikninginn þinn|inn á reikninginn þinn|á reikning þinn|inn á reikning þinn|inn á þig|á kortið þitt|á reikninginn|inn á reikninginn|á sparireikninginn þinn|á sparireikning
fi: tilillesi|tilillenne|tililläsi|tilille|kortillesi|kortillasi|säästötilillesi|käyttötilillesi|saldoosi|saldoon
et: sinu kontole|teie kontole|kontole laekus|teie kontol|sinu kontol|teie kaardile|sinu kaardile|sinu kaardil|teie kaardil|sinu säästudele|kontole|kontol|kogumiskontole
lv: jusu konta|tava konta|uz jusu kontu|jūsu kontam|tavam kontam|jūsu krājkontam|uz jūsu kontu|uz tavu kontu
lt: i jusu saskaita|i tavo saskaita|jusu saskaitoje|jūsų sąskaitoje|tavo sąskaitoje|jūsų kortelėje|tavo kortelėje|į jūsų sąskaitą|į tavo sąskaitą|į jūsų kortelę|į tavo kortelę|sąskaitoje|kortelėje|taupomojoje sąskaitoje
pl: na twoje konto|na twoj rachunek|na twoim koncie|na panstwa rachunek|na pana rachunek|na pani rachunek|do ciebie|dla ciebie|na Twoje konto|na Twoim koncie|na Twój rachunek|na Twoim rachunku|na Twoją kartę|na karcie|na Twojej karcie|na Pana konto|na Pani konto|na Państwa konto|na Państwa rachunek|na konto oszczędnościowe|na Twój portfel|do Twojego portfela|na Twoje konto oszczędnościowe
cs: na vas ucet|na tvuj ucet|na vasem uctu|na vasi kartu|na váš účet|na tvůj účet|na vašem účtu|na tvém účtu|na kartě|na vaši kartu|na tvou kartu|na vaší kartě|na spořicí účet|na spořicím účtu|na vaše konto|na vašem kontě
sk: na vas ucet|na tvoj ucet|na vasom ucte|na váš účet|na tvoj účet|na vašom účte|na tvojom účte|na karte|na vašu kartu|na tvoju kartu|na vašej karte|na sporiaci účet|na sporiacom účte
sl: na vas racun|na vasem racunu|na vaš račun|na tvoj račun|na vašem računu|na tvojem računu|na vašo kartico|na tvojo kartico|na kartici|na vaši kartici|na varčevalni račun|na varčevalnem računu
hr: na vas racun|na vasem racunu|na tvoj racun|na vaš račun|na tvoj račun|na vašem računu|na tvom računu|na vašu karticu|na tvoju karticu|na kartici|na vašoj kartici|na tvojoj kartici|na štednju|na vašu štednju|na štedni račun|na vaš štedni račun
bs: na vas racun|na vasem racunu|na vaš račun|na tvoj račun|na vašem računu|na tvom računu|na vašu karticu|na tvoju karticu|na kartici|na vašoj kartici|na tvojoj kartici|na štednju|na vašu štednju|na štedni račun|na vaš štedni račun
cnr: na vas racun|na vasem racunu|na vaš račun|na tvoj račun|na vašem računu|na tvom računu|na računu|na vašu karticu|na tvoju karticu|na kartici|na vašoj kartici|na tvojoj kartici|na štednju|na vašu štednju|na štedni račun|na vaš štedni račun
sr: na vas racun|na vasem racunu|на ваш рачун|na vaš račun|na tvoj račun|на твој рачун|na vašem računu|на вашем рачуну|na tvom računu|на твом рачуну|na vašu karticu|на вашу картицу|na tvoju karticu|на твоју картицу|na kartici|на картици|na vašoj kartici|на вашој картици|na tvojoj kartici|на твојој картици|na štednju|на штедњу|na vašu štednju|на вашу штедњу|na štedni račun|на штедни рачун|na vaš štedni račun|на ваш штедни рачун
mk: на вашата сметка|на вашата трансакциска сметка|na vasata smetka|на вашата картичка|во вашата сметка|на твојата сметка|na tvojata smetka|на сметката|na smetkata|na vasata karticka|на твојата картичка|na tvojata karticka|на картичката|na kartickata|на вашиот штеден влог|na vasiot steden vlog|на штеден влог|na steden vlog|на штедната сметка|na stednata smetka|на вашата штедна сметка|na vasata stedna smetka
bg: по вашата сметка|по сметката ви|по сметка ви|po smetkata vi|във вашата сметка|po vashata smetka|по твоята сметка|po tvoyata smetka|vav vashata smetka|в сметката ви|v smetkata vi|по сметката|po smetkata|по картата ви|po kartata vi|по вашата карта|po vashata karta|по картата|po kartata|по спестовната ви сметка|po spestovnata vi smetka|по спестовната сметка|po spestovnata smetka|в портфейла ви|v portfeyla vi
sq: ne llogarine tuaj|ne llogarine tende|në llogarinë tuaj|në llogarinë tënde|në kartën tuaj|në kartelën tuaj|në kartën tënde|në kursimet tuaja|kursimeve tuaja|në llogari|në kartë|në kartelë|në llogarinë e kursimit
el: στον λογαριασμο σας|στο λογαριασμο σας|στην καρτα σας|στον λογαριασμό σας|στο λογαριασμό σας|στον λογαριασμό σου|στην κάρτα σας|στην κάρτα σου|στις καταθέσεις σας|στον λογαριασμό|στην κάρτα|στο πορτοφόλι σας
hu: szamlajara|szamladra|az on szamlajan|a számládra|a számlájára|számlájára|számládra|a számládon|a számláján|számláján|számládon|a kártyádra|kártyájára|a kártyájára|kártyádra|a kártyádon|a kártyáján|megtakarítási számlájára|a tárcádba
ru: на ваш счет|на вашу карту|на ваш счёт|на счет вашей|вам на карту|na vash schet|вашем счете|vashem schete|вашей карте|vashey karte|vashei karte|на вашем счете|na vashem schete|на вашей карте|na vashey karte|na vashei karte|na vashu kartu|на счете|na schete|на карте|na karte|вам на счет|vam na schet|vam na kartu|вашего счета пополнен|vashego scheta popolnen|на вашем вкладе|na vashem vklade|на ваш вклад|na vash vklad
uk: на ваш рахунок|на вашу картку|на вашу карту|на вашому рахунку|na vashomu rakhunku|на вашій картці|na vashiy karttsi|на рахунку|na rakhunku|на картці|na karttsi|вам на рахунок|vam na rakhunok|вам на картку|vam na kartku|вашому рахунку|vashomu rakhunku|вашій картці|vashiy karttsi
kk: шотыныз|картаныз|шотыңызға|картаңызға|шотынызга|картанызга|шотка|картага|картаңызда|картанызда|шотыңызда|шотынызда
ky: эсебиниз|эсебиңизге|картаңызга|эсебинизге|картанызга|эсебиңизде|эсебинизде|картаңызда|картанызда
uz: hisobingizga|kartangizga|ҳисобингизга|картангизга|ҳисобга|картага|hisobingizda|ҳисобингизда|kartangizda|картангизда|hamyoningizga|ҳамёнингизга
az: hesabiniza|kartiniza|hesabınıza|kartınıza|hesabınızda|kartınızda|hesabınızdadır|kartınızdadır|balansınıza
tk: hasabynyza|hasabyňyza|kartyňyza|kartyňyzda|hasabyňyzda
tr: hesabiniza|hesabina|kartiniza|cuzdaniniza|hesabiniza gelen|hesabına|hesabınıza|kartına|kartınıza|hesabında|hesabınızda|kartında|kartınızda|cüzdanına|cüzdanınıza|cüzdanında|vadesiz hesabına|vadesiz hesabınıza|vadesiz hesabında
mn: таны дансанд|таны данс руу|dansand tani|дансанд|dansand|дансандаа|dansandaa|tany dansand|картад|kartad|картад тань|kartad tani|таны картад|tany kartad|дансанд тань
ar: الي حسابك|في حسابك|لحسابك|الي حسابكم|لحسابكم|بحسابك|الي محفظتك|في محفظتك|لمحفظتك|الي بطاقتك|علي حسابكم لصالحكم|علي حسابك|علي حسابكم|الي رصيد محفظتك|لرصيد محفظتك|في رصيد محفظتك|الي رصيدك|لرصيدك|في رصيدك|علي رصيدك|الي رقمك|لرقمك|علي رقمك|الي رصيد حسابك|لرصيد حسابك|الي رصيد بطاقتك|الي محفظتكم|لمحفظتكم|الي رقمكم|لبطاقتك|لبطاقتكم|الي بطاقتكم|في بطاقتك|في محفظتكم|بمحفظتك|بحسابكم|في حسابكم|الي رصيدكم|لرصيدكم|في رصيدكم|لحسابكم الجاري|الي حسابكم الجاري
fa: به حساب شما|به حسابتان|به كارت شما|به حسابت|به کارتت|تو حسابت|به حساب تان|به کارت تان|در حساب شما|در حساب تان|در حسابت|به کیف پولت|به کیف پول شما|در کیف پول شما|به سپرده شما|be hesab shoma
ur: آپ کے اکاؤنٹ میں|آپکے اکاؤنٹ میں|آپ کے والٹ میں|آپ کے کارڈ میں|aap ke account mein|aap ke account main|apke account mein|aap ke wallet mein
he: לחשבונך|לחשבון שלך|לחשבונכם|בחשבונך|לכרטיסך|לכרטיס שלך|לארנק שלך|בחשבון שלך|לזכותך|אליך|לזכות חשבונך|ליתרתך
hi: आपके खाते में|आपके अकाउंट में|आपके बैंक खाते में|आपके बचत खाते में|आपके क्रेडिट कार्ड में|आपके डेबिट कार्ड में|आपके कार्ड में|आपके वॉलेट में|आपके बैंक अकाउंट में|aapke khate mein|aapke account mein|aapke khate me|aapke account me|apke khate me|apke account me|aapke wallet mein|aapke wallet me
mr: आपल्या खात्यात|तुमच्या खात्यात|तुमच्या बँक खात्यात|आपल्या बँक खात्यात|आपल्या बचत खात्यात|तुमच्या वॉलेटमध्ये|आपल्या वॉलेटमध्ये|तुमच्या Paytm वॉलेटमध्ये|आपल्या कार्डवर परत|tumchya khatyat|aaplya khatyat
ne: तपाईंको खातामा|तपाईंको वालेटमा|तपाईंको बचत खातामा|तपाईंको बैंक खातामा|tapaiko khatama|tapaiko khata ma
bn: আপনার অ্যাকাউন্টে|আপনার হিসাবে|আপনার একাউন্টে|আপনার কার্ডে|আপনার বিকাশ অ্যাকাউন্টে|আপনার সঞ্চয়ী হিসাবে|আপনার নগদ অ্যাকাউন্টে|apnar account e|apnar hisabe
ta: உங்கள் கணக்கில்|உங்கள் கணக்கிற்கு|உங்கள் கணக்குக்கு|உங்கள் சேமிப்புக் கணக்கில்|உங்கள் வங்கிக் கணக்கில்|உங்கள் வாலட்டில்|ungal kanakkil|ungal kanakkukku|ungal kanakkirku
si: ඔබගේ ගිණුමට|ඔබේ ගිණුමට|ඔබේ කාඩ්පතට|ඔබගේ කාඩ්පතට|ඔබගේ පසුම්බියට|obage ginumata
th: เข้าบัญชี|เข้าบช|เข้าบ/ช|เข้าบัญชีของคุณ|เข้าบัตรของคุณ|เข้าบัตร|เข้าวอลเล็ทของคุณ|เข้ากระเป๋า|เข้าวงเงิน|เข้ากระเป๋าเงิน|เข้าบัญชีของท่าน|เข้าบัตรของท่าน|เข้าวอลเล็ท
lo: ເຂົ້າບັນຊີ|ເຂົ້າບັນຊີທ່ານ|ເຂົ້າບັນຊີຂອງທ່ານ|ເຂົ້າບັດຂອງທ່ານ|ເຂົ້າກະເປົາເງິນຂອງທ່ານ|ສູ່ບັນຊີຂອງທ່ານ|ເຂົ້າກະເປົາເງິນ|ເຂົ້າບັດ
km: ចូលគណនី|ទៅកាតរបស់អ្នក|ចូលគណនីវិញ|ចូលគណនីរបស់អ្នក|ចូលគណនីរបស់លោកអ្នក|ទៅគណនីរបស់អ្នក|ចូលកាបូបរបស់អ្នក|ចូលកាតរបស់អ្នក|ទៅក្នុងគណនីរបស់អ្នក|ទៅកាតវិញ
my: သင့်အကောင့်သို့|သင့်အကောင့်ထဲ|သင့်အကောင့်ထဲသို့|သင့်စာရင်းထဲ|သင့်စာရင်းထဲသို့|သင့်ကတ်သို့|သင့်ကဒ်သို့|သင့်ဘဏ်စာရင်းသို့|သင့်စာရင်းသို့|သင့်ကတ်ထဲ|သင့်ကတ်ထဲသို့|သင့် wallet သို့|သင့်ဘဏ်စာရင်းထဲ
vi: vao tk|vao tai khoan|den tai khoan cua ban|vào tài khoản của bạn|về tài khoản của bạn|về thẻ|vào thẻ|vào thẻ của bạn|về thẻ của bạn|vào ví của bạn|vào ví|về ví|tới tài khoản của bạn|vào tài khoản của quý khách|vào số dư|vào tài khoản tiết kiệm của bạn
id: ke rekening anda|ke rekeningmu|ke rekening kamu|ke akun kamu|ke saldo|ke rekening tujuan anda|ke rekening tabungan anda|ke rekening tabunganmu|ke saldo anda|ke saldo kamu|ke saldomu|ke kartu kamu|ke kartu anda|ke kartumu|ke dompet kamu|ke dompet anda|ke akun anda|ke akunmu|ke tabungan anda|ke tabunganmu|ke dompetmu|ke kantong kamu|ke kantongmu
ms: ke akaun anda|ke dalam akaun anda|ke kad anda|ke dalam kad anda|ke dompet anda|ke baki anda|ke dalam baki anda|ke akaun simpanan anda|masuk ke akaun anda|ke e-dompet anda|ke dalam e-dompet anda|ke akaun bank anda|ke dompet digital anda
fil: sa iyong account|sa account mo|sa iyong gcash|sa gcash mo|sa wallet mo|sa card mo|sa iyong card|sa iyong wallet|sa balance mo|sa savings mo|sa iyong savings|sa maya mo|sa bank account mo|sa iyong balance
zh-Hans: 到您账户|入您账户|至您账户|到您的账户|您账户收入|至您的账户|至您的银行卡|到您的银行卡|到你的账户|到你的银行卡|到零钱|至您尾号|入您尾号|退回您的|退回你的|退回到您|退回至您|退回您的银行卡|退至您|退到您|退至你|退到你
zh-Hant: 到您的帳戶|至您帳戶|存入您|入您的帳戶|至閣下戶口|存入閣下|至您的帳戶|至您的|到你的戶口|到閣下戶口|至你的信用卡|至您的信用卡|退回您的信用卡|退回您的帳戶|存入你的|轉入您的帳戶|轉入你的帳戶|匯入您的帳戶|發放至您的|退還至您|退還至你|退回至您|退回至你|退至您|退至你|存入你的戶口|加入你的戶口|轉入你的戶口|匯入你的戶口|至閣下的
ja: お客様の口座に|あなたの口座に|お客さまの口座に|お客さま口座に|お客様口座に|ご指定の口座に|お受取口座に|残高に反映|残高に戻|残高に追加|残高に入|残高に加算|カードへ返|カードへのご返金|カードに返金|カードにご返金|口座に入金|口座にお振込|口座に振り込
sw: kwenye akaunti yako|katika akaunti yako|kwa akaunti yako|kwenye kadi yako|kwenye salio lako|kwenye m-pesa yako|kwenye simu yako|kwenye pochi yako|katika pochi yako|kwenye akaunti yenu|kwenda akaunti yako|kwenda kwenye akaunti yako|kwenye akaunti yako ya|kwa ajili yako
am: ወደ ሂሳብዎ|በሂሳብዎ|ሂሳብዎ ላይ ገቢ|በሂሳብዎ ላይ ተጨምሯል|ወደ ካርድዎ|ወደ ሂሳብ ቁጥርዎ|ወደ አካውንትዎ|በአካውንትዎ ገቢ|ወደ ቴሌብር ሂሳብዎ|ወደ ዋሌትዎ|ወደ እርስዎ|ሂሳብዎ ውስጥ ገብቷል|ወደ ሂሳብዎ ገቢ|wede hisabwo
so: akoonkaaga|xisaabtaada|ku soo dhacday xisaabtaada|xisaabtaada ku soo dhacday|xisaabtaada soo gashay|xisaabtaada soo gelisay|kaarkaaga ku soo noqday|ku shubay xisaabtaada|lagu daray xisaabtaada|lagu shubay xisaabtaada|lagu daray akoonkaaga|xisaabtaada lagu shubay|akoonkaaga lagu shubay
rw: kuri konti yawe|yageze kuri konti yawe|wageze kuri konti yawe|kuri konti yawe hashyizweho|kuri konti yawe hinjiye|kuri konti yawe hongeweho|yashyizwe kuri konti yawe|yinjiye kuri konti yawe|yongewe kuri konti yawe|yasubijwe kuri konti yawe
mg: ao amin'ny kaontinao|tao amin'ny kaontinao|tao amin'ny karatrao|ao amin'ny karatrao|ho an'ny kaontinao|tao amin'ny mvola-nao|taminao
ht: sou kont ou|nan kont ou|sou balans ou|sou kat ou
pap: riba bo kuenta|den bo kuenta|riba bo cuenta|na bo cuenta|na bo kuenta|riba bo tarheta|na bo tarheta|riba bo karchi|na bo karchi|na bo saldo|riba bo saldo
ka: თქვენს ანგარიშზე|tqvens angarishze|tkvens angarishze|angarishze|თქვენს ბარათზე|tqvens baratze|tkvens baratze|baratze|თქვენს ანაბარს|tqvens anabars|tkvens anabars|თქვენს ანაბარზე|tqvens anabarze|tkvens anabarze
hy: ձեր հաշվին|ձեր քարտին
`);

/** Verbs and rails of sending money to somebody: they say what kind of payment it was, never which way it went. */
exports.sending = lines(`
tet: haruka|haruka ona|manda|transfere
en: sent|transferred|transfered|transfer|remitted|wired|send money|money sent|payshap payment|cliq transfer|e-transfer|trf to|remitted to|has been remitted|was remitted|delivered to|has been delivered to|was delivered to|payment order|fund transfer|funds transfer|money transfer|bank transfer|wire transfer|reached|has reached|have reached|is with|landed with|has landed with|arrived with|has arrived with|now with
es: enviaste|enviado|has enviado|has transferido|transferiste|transferido|transferimos|enviamos|pago movil|sinpe movil|cuenta destino|llegó a|llegaron a|ya llegó a|ya llegaron a|ha llegado a|han llegado a|entregado a|entregados a
ca: has enviat|enviat|transferit
pt: enviaste|enviou|enviado|transferiste|transferiu|transferido|conta destino|chegou a|chegaram a|já chegou a|já chegaram a|entregue a|entregues a
gl: enviaches|enviado
fr: envoye|avez envoye|as envoye|transfere|avez transfere|as transfere|vire|envoi entre amis|envoi d'argent|virement entre personnes|sont chez|est chez|est arrivé chez|sont arrivés chez|bien arrivé chez|bien arrivés chez|remis à|virement interac|virement instantané
it: hai inviato|inviato|trasferito|bonifico|giroconto
ro: ai trimis|trimis|ati trimis|transferat|transfer
de: gesendet|uberwiesen|ueberwiesen|gesandt|überwiesen|geschickt|du schickst|du sendest|du überweist
nl: overgemaakt|overboeking|gestuurd|verstuurd|tikkie
af: gestuur|oorgeplaas|oorbetaling
sv: skickade|du skickade|skickat|overforing|overfort|swishat|swishade
nb: sendte|du sendte|sendt|overforing|overfort|vippset
da: sendte|du sendte|sendt|overforsel|overfort
is: sendir|millifaersla
fi: lahetit|lahetetty|siirto|tilisiirto|lähetettiin|siirrettiin|siirretty|siirsit|olet siirtänyt
et: saatsid|saatsite|saadetud|ulekanne
lv: nosutijat|nosutiji|nosutits|parskaitijums|parskaitits
lt: issiuntete|issiunte|issiusta|pervedete|pervesta|pervedimas
pl: wyslales|wyslalas|wyslano|wyslane|przelew|przelales|przelałeś|przelałaś|przelano|przelane
cs: poslali jste|odeslali jste|odeslano|poslal jste|prevod|protiucet|odeslali|odeslal|odeslala|poslali|poslal|poslala
sk: poslali ste|odoslali ste|odoslane|prevod|protiucet|odoslali|odoslal|odoslala|poslali|poslal|poslala
sl: poslali ste|nakazali ste|nakazano|prenos|poslal|poslala|poslali
hr: poslali ste|prijenos|poslano|poslao|poslala|poslali
bs: poslali ste|prenos|poslano|poslao|poslala|poslali
cnr: poslali ste|prenos|poslato
sr: послали сте|пренос|послато|poslali ste|prenos|poslato|poslao|poslala|poslali|послао|послала|послали
mk: испративте|трансфер|испратено|isprativte|transfer
bg: изпратихте|превод|изпратен|наредихте превод|izpratihte|prevod
sq: derguat|transferte|derguar
el: εστειλες|στειλατε|εστειλατε|απεσταλη|μεταφορα
hu: elkuldve|elkuldott|kuldtel|kuldott|atutalas|atutaltal|ellenszamla|elküldtél|utaltál|átutaltál|küldtél|átutalva|átutalt|elutalva|elutalt
ru: перевод|отправлен|отправлено|отправили|вы отправили|переведено|перевели|perevod|otpravlen|otpravleno|отправились|отправлены|perevedeno|perevedeny|otpravleny
uk: переказ|відправлено|надіслано|ви надіслали|perekaz|переказали|perekazaly|переказав|perekazav|переказала|perekazala|ви переказали|vy perekazaly
kk: аударым|аударылды|жібердіңіз|жіберілді
ky: которуу|которулду|жонотулду
uz: o'tkazma|o'tkazildi|yuborildi|yubordingiz|ўтказма|ўтказилди|юборилди
tg: интикол|фиристода шуд
tk: ugradyldy|gecirildi
mn: шилжүүлсэн|шилжүүлэг|шилжүүлэв
az: gonderildi|gonderdiniz|kocurme|kocuruldu
tr: gonderdiniz|gonderdin|gonderildi|gonderilmistir|havale|eft|para gonderme|para transferi|aktarıldı|aktarılmıştır|aktardınız|aktardın
ka: გადარიცხვა|გაიგზავნა|გადაირიცხა|gadaricxva
hy: փոխանցում|ուղարկվել|փոխանցվել|ուղարկել եք
ar: تحويل|حواله|ارسال|ارسلت|ارسلنا|تم الارسال|محوله|حولت
fa: انتقال|کارت به کارت|حواله|انتقال داده شد|ارسال شد
ur: بھیجے|بھیج دیے|منتقل
he: העברה|הועבר|הועברו|הועברה|העברת|העברתם|נשלחו|נשלח|נשלחה|שלחת|שלחתם
hi: भेजे|भेजा|भेज दिए|ट्रांसफर|हस्तांतरित|अंतरित
bn: পাঠানো|পাঠিয়েছেন|সেন্ড মানি|স্থানান্তর
mr: पाठवले|हस्तांतरित
ne: पठाउनुभयो|पठाइयो|ट्रान्सफर|रकमान्तर
si: යවන ලදී|මාරු
ta: அனுப்பப்பட்டது|அனுப்பினீர்கள்|பரிமாற்ற
th: โอนเงินออก|โอนเงินไป|โอนไป|โอนเงิน|โอนออก|โอนสำเร็จ|ส่งเงิน|โอนเงินให้|โอนให้
lo: ໂອນ|ສົ່ງເງິນ|ໂອນເງິນ|ໂອນເງິນໃຫ້
km: ផ្ទេរ|ផ្ញើប្រាក់|ផ្ទេរប្រាក់|វេរប្រាក់|ការវេរប្រាក់|ការផ្ទេរប្រាក់
my: လွှဲ|ပို့|ငွေပို့|ပေးပို့|ငွေလွှဲ|လွှဲပြောင်း
vi: chuyen khoan|chuyen tien|da chuyen|chuyen den|ck den|ck cho|chuyển nhanh|chuyển nhanh 24/7|chuyển nhanh 247|chuyển khoản nhanh|chuyển tiền nhanh|gửi tiền|chuyển khoản đi
id: transfer|kirim|terkirim|mengirim|dikirim|mentransfer|dana dikirim|kirim uang|kirim dana|dikirimkan|telah dikirim|ditransfer|telah ditransfer
ms: pindahan|dipindahkan|dihantar|pindah wang|menghantar|memindahkan|hantar|pindahkan|telah dihantar|telah dipindahkan|hantar wang|hantar duit|pindah
fil: nagpadala|ipinadala|naipadala|padala|na-send|ipadala|pinadala|sinend|na-transfer|nailipat|ipinadala na
ko: 이체|송금|보냈
ja: 振込|送金|振替|送りました|送金しました|送金済み
zh-Hans: 转账|转出|汇出|汇款
zh-Hant: 轉帳|轉賬|轉出|匯出|匯款
sw: imetumwa|umetuma|umetumwa|zimetumwa|kutuma|zimetumwa kwa|imetumwa kwa|kimetumwa kwa
rw: wohereje|yoherejwe
rn: warungitse
mg: nandefa|nalefa
so: ayaad u dirtay|waxaad u dirtay|la diray
am: ልከዋል|ተልኳል|አስተላልፈዋል|ተላልፏል
ht: ou voye|voye
`);

exports.neutral = lines(`
pap: transakshon|movementu
ht: tranzaksyon
kn: ವಹಿವಾಟು
ml: ഇടപാട്
te: లావాదేవీ
gu: વ્યવહાર
ka: ტრანზაქცია|tranzaqcia|tranzaktsia|ოპერაცია|operacia|operatsia|საბარათე ტრანზაქცია|sabarate tranzaqcia|sabarate tranzaktsia|საბარათე ოპერაცია|sabarate operacia|sabarate operatsia
be: аперацыя|транзакцыя|рух
gl: movemento|operación|transacción
is: færsla|hreyfing|kortafærsla
mg: fifanakalozana|ny fifanakalozana
so: macaamil|macaamilka|macaamilkii|dhaqdhaqaaqa
my: လုပ်ငန်းစဉ်|လုပ်ဆောင်မှု|ငွေစာရင်းလှုပ်ရှားမှု|လုပ်ငန်းစဉ်အသစ်
lo: ລາຍການ|ທຸລະກຳ|ແຈ້ງລາຍການ|ແຈ້ງເຕືອນລາຍການ|ລາຍການໃໝ່
tet: transasaun|transasaun foun|operasaun|movimentu konta|notifikasaun|detalle transasaun
si: බදු අඩු කිරීමෙන් පසු|ගනුදෙනුව|ගනුදෙනුවක්
ta: வரி பிடித்தம் போக|பரிவர்த்தனை
ne: कारोबार|कर कट्टी पछि
mr: व्यवहार|कर कपातीनंतर
en: sent|paid|transferred|transfered|transfer|payment|transaction|made|processed|completed|successful|payment of|transaction of|your payment of|transaction with|was completed|is successful|has been sent|was processed|has been processed|transfer successful|payment successful|sent to|paid to|payment made|money sent|trf to|was applied to|your payment of|was posted|has been posted|posted on|posted to|went through|gone through|was more than your|was more than the|is more than your|was above your|was over your|exceeds your alert|exceeded your alert|remitted to|has been remitted to|was remitted to|payment order|reached|has reached|have reached|is with|landed with|has landed with|arrived with|delivered to|has been delivered to|was delivered to|movement
es: enviado|pagado|transferido|realizado|realizada|realizo|transferencia|pago|exitosa|exitoso|envio|operacion|transaccion|pago de|transferencia de|aprobada|aprobado|procesado|procesada|aceptado|aceptada|pago aceptado|llegó a|llegaron a|ya llegó a|ya llegaron a|ha llegado a|han llegado a|entregado a|entregados a|movimiento|consumo
ca: enviat|pagat|transferit|realitzat|realitzada|moviment|operació|transacció
pt: enviado|pago|transferido|realizado|realizada|efetuado|efetuada|efectuado|efectuada|concluido|concluida|transferencia|pagamento|pagamento de|transferencia de|aprovada|aprovado|autorizada|autorizado|chegou a|chegaram a|já chegou a|já chegaram a|entregue a|entregues a|movimento|movimentação|operação|transação|transacção
fr: envoye|paye|vire|effectue|effectuee|execute|executee|reussi|reussie|virement|paiement|paiement de|transaction|a ete traite|a ete effectue|a ete effectuee|traite avec succes|a ete valide|sont chez|est chez|est arrivé chez|sont arrivés chez|bien arrivé chez|bien arrivés chez|opération|mouvement
it: inviato|pagato|effettuato|effettuata|eseguito|eseguita|disposto|bonifico|pagamento|autorizzato|autorizzata|trasferito|movimento|operazione|transazione
ro: trimis|platit|efectuat|efectuata|procesat|transferat|transfer|plata|realizata|realizat|tranzacție|tranzacția|tranzacţie|operațiune|operațiunea|operaţiune
de: uberwiesen|ueberwiesen|gesendet|bezahlt|gezahlt|ausgefuhrt|ausgefuehrt|durchgefuhrt|durchgefuehrt|gebucht|zahlung|uberweisung|verbucht|umsatz|kartenumsatz|war erfolgreich|wurde erfolgreich|ist erfolgreich|erfolgreich ausgeführt|erfolgreich durchgeführt|Transaktion|Transaktionen|Buchung|Kontobewegung|Kontobuchung|Kontoumsatz|Kartentransaktion|Kartenbuchung|Kartenverfügung|Kreditkartentransaktion|Kreditkartenbuchung
nl: overgemaakt|betaald|verstuurd|verzonden|uitgevoerd|gelukt|betaling|overschrijving|overboeking|geboekt|verwerkt|mutatie|kaarttransactie|pastransactie|kaartmutatie
af: betaal|gestuur|oorgeplaas|betaling|oorplasing|transaksie|kaarttransaksie
sv: skickat|skickade|betalat|betald|overfort|genomford|overforing|betalning|transaktion|kontohändelse|korttransaktion|kontotransaktion
nb: sendt|betalt|overfort|gjennomfort|overforing|betaling|transaksjon|bevegelse|kontobevegelse|korttransaksjon|kontotransaksjon
da: sendt|betalt|overfort|gennemfort|overforsel|betaling|transaktion|bevægelse|kontobevægelse|korttransaktion|kontotransaktion|postering
fi: lahetetty|maksettu|siirretty|maksu|siirto|suoritettu|onnistui|tapahtuma|tilitapahtuma|tilitapahtuman
et: saadetud|makstud|kantud|makse|ulekanne|tehtud|tehing|kaarditehing|kontotehing
lv: nosutits|samaksats|parskaitits|maksajums|parskaitijums|veikts|maksājuma uzdevums|darījums|operācija|kartes darījums
lt: issiusta|sumoketa|pervesta|mokejimas|pervedimas|atliktas|ivykdytas|mokėjimas kortele|naujas mokėjimas kortele|operacija|sandoris|transakcija|kortelės operacija
pl: przelano|wyslano|zaplacono|zrealizowano|zrealizowana|zrealizowany|przelew|platnosc|wykonano|transakcja|operacja|transakcje
cs: odeslano|zaplaceno|provedena|provedeno|platba|prevod|uhrazeno|transakce|pohyb|operace
sk: odoslane|zaplatene|vykonana|platba|prevod|uhradene|zrealizovana|transakcia|pohyb|operácia
sl: poslano|placano|izvedeno|nakazilo|placilo|izvedena|slikaj in plačaj|transakcija|promet
hr: poslano|placeno|izvrseno|izvrsena|uplata|transakcija|placanje|prijenos|plaćanje|nalog|platni nalog|promet|promjena
bs: poslano|placeno|izvrseno|izvrsena|transakcija|placanje|prenos|plaćanje|uplata|nalog|platni nalog|promet|promjena
cnr: poslato|placeno|izvrseno|izvrsena|transakcija|placanje|prenos|plaćanje|uplata|nalog|platni nalog|promet|promjena
sr: poslato|placeno|izvrseno|izvrsena|transakcija|placanje|prenos|извршена|плаћање|пренос|трансакција|plaćanje|uplata|уплата|nalog|налог|platni nalog|платни налог|promet|промет|promena|промена
mk: испратено|платено|извршена|трансакција|плаќање|трансфер|isprateno|izvrsena|transakcija|плаќањето|трансакцијата|промет|promet|движење|dvizenje|операција|operacija
bg: изпратен|изпратихте|платено|извършена|плащане|превод|наредихте|izvarshena|plashtane|prevod|плащането|транзакцията|преводът|операция|operatsiya|транзакция|tranzaktsiya|движение|dvizhenie
sq: dergua|paguar|kryer|transferuar|pagese|transferte|transaksion|transaksioni|veprim|lëvizje|pagesën|pagesës|pagesat
el: σταλθηκε|πληρωθηκε|πραγματοποιηθηκε|πληρωμη|μεταφορα|εμβασμα|ολοκληρωθηκε|συναλλαγή|κίνηση
hu: elkuldve|kifizetve|atutalva|teljesult|atutalas|fizetes|utalas|sikeres volt|sikeresen megtörtént|megtörtént|tranzakció|számlamozgás|művelet|kártyaművelet|bankkártyás tranzakció|kártyás tranzakció|kártyás művelet
ru: отправлено|отправлен|переведено|оплачено|выполнен|выполнено|исполнено|успешно|перевод|платеж|операция|оплата|otpravleno|perevedeno|perevod|platezh|uspeshno|ispolneno|принят|принята|принято|транзакция|tranzakciya|tranzaktsiia|движение|dvizhenie
uk: надіслано|переказано|сплачено|виконано|успішно|переказ|платіж|операція|транзакція|tranzaktsiya|рух|rukh
kk: жіберілді|аударылды|төленді|аударым|төлем|орындалды|операция|транзакция
ky: жөнөтүлдү|которулду|төлөндү|которуу|төлөм|операция|транзакция
uz: yuborildi|o'tkazildi|to'landi|o'tkazma|to'lov|юборилди|ўтказилди|тўланди|bajarildi|muvaffaqiyatli|operatsiya|оператсия|tranzaksiya|транзаксия|amaliyot|амалиёт
tg: фиристода шуд|гузаронида шуд|пардохт|интиқол|амалиёт|операция|транзаксия
az: gonderildi|kocuruldu|odenildi|kocurme|odenis|ugurla|əməliyyat|kart əməliyyatı|hesab hərəkəti
tr: gonderildi|gonderilmistir|yapildi|yapilmistir|transfer edildi|transfer edilmistir|gerceklesti|gerceklesmistir|odendi|havale|eft|fast|islem|islemi|havale gonderilmistir|havale yapilmistir|eft gonderilmistir|eft yapilmistir|islemi yapilmistir|islem yapilmistir|odeme|odemen|odemeniz|islemin|isleminiz|hareket|hesap hareketi|kart hareketi
mn: илгээсэн|шилжүүлсэн|төлсөн|гүйлгээ|шилжүүлэг|төлбөр|шинэ гүйлгээ|guilgee
ar: تم تحويل|تم ارسال|تم التحويل|تم الدفع|تحويل|حواله|تحويل ناجح|تمت العمليه|عمليه|بنجاح|تم دفع|تم سداد|دفع|سداد|تسديد|مدفوعات|الأداء|معاملة|حركة
fa: ارسال شد|انتقال|پرداخت|واريز شد|انجام شد|موفق|پرداخت شد|تراکنش
ur: بھیج دیے|ادا کر دیے|منتقل|ادائیگی|کامیاب|ٹرانزیکشن|لین دین
he: הועבר|נשלח|שולם|העברה|תשלום|בוצע|בוצעה|פעולה|תנועה|עסקה
hi: भेजे गए|भेजा गया|भुगतान|हस्तांतरित|सफल|ट्रांसफर|टीडीएस काटने के बाद|कर कटौती के बाद|टैक्स काटने के बाद|लेनदेन|लेन-देन|ट्रांजैक्शन|ट्रांज़ैक्शन|ट्रांसेक्शन
bn: পাঠানো হয়েছে|পরিশোধ|স্থানান্তর|সফল|পেমেন্ট|কর কর্তনের পর|কর বাদে|কর কাটার পর|উৎসে কর বাদে|লেনদেন|ট্রানজেকশন|ট্রানজ্যাকশন|ট্রান্সজেকশন
th: โอนเงินสำเร็จ|ชำระเงินสำเร็จ|โอนเงิน|ชำระเงิน|ทำรายการสำเร็จ|โอน|จ่ายเงิน|สำเร็จ|รายการใหม่|รายการ|แจ้งเตือนรายการ|ธุรกรรม|รายการบัญชี|รายการธุรกรรม|แจ้งรายการ|ความเคลื่อนไหวบัญชี
vi: chuyen tien thanh cong|da chuyen|chuyen tien|giao dich|thanh cong|da gui|thanh toan|biến động số dư|thông báo biến động|thông báo giao dịch|chi tiết giao dịch|giao dịch mới|gd|giao dịch
id: berhasil|terkirim|dikirim|transfer|pembayaran|transaksi|telah dibayar|mengirim|mengirimkan|aktivitas|mutasi|notifikasi transaksi|info transaksi|transaksi anda|transaksimu|detail transaksi|aktivitas transaksi|mutasi rekening|dana sebesar
ms: berjaya|dihantar|dibayar|pemindahan|bayaran|transaksi|pembayaran|aktiviti|makluman transaksi|transaksi anda|urus niaga anda|pergerakan akaun|pemindahan anda|pindahan anda
fil: naipadala|ipinadala|nabayaran|bayad|matagumpay|transaksyon|transaction|bayarin mo|galaw ng account
zh-Hans: 转账|汇款|支付|付款|交易|转账成功|付款成功|支付成功|银行交易
zh-Hant: 轉帳|轉賬|匯款|支付|付款|交易|轉帳成功|付款成功
ja: 振込|送金|支払い|決済|取引|振込完了|決済完了|明細はこちら|詳細はこちら|ご利用のお知らせ|お取引のお知らせ|お取引
ko: 이체|송금|결제완료|이체완료|송금완료|거래|상세보기|자세히 보기|자세히|내역 확인|거래 알림|거래알림|이용내역|결제내역|승인내역
sw: imetumwa|umetuma|imelipwa|umelipa|malipo|muamala|malipo yako|muamala wako|muamala wa kadi|muamala wa
am: ተልኳል|ተከፍሏል|ክፍያ|ዝውውር|ግብይት
km: ការទូទាត់|ប្រតិបត្តិការ|ប្រតិបត្តិការថ្មី|ការជូនដំណឹង|ព័ត៌មានប្រតិបត្តិការ|ចលនាគណនី
hy: վճարում|վճարումը|գործարք|գործառնություն|նոր գործարք|նոր գործառնություն
`);

exports.nouns = lines(`
pap: transakshon|movementu
ht: tranzaksyon
km: ប្រតិបត្តិការ
si: ගනුදෙනුව|ගනුදෙනුවක්
ta: பரிவர்த்தனை
kn: ವಹಿವಾಟು
ml: ഇടപാട്
te: లావాదేవీ
gu: વ્યવહાર
be: аперацыя|транзакцыя|рух
gl: movemento|operación|transacción
en: purchase|withdrawal|withdraw|transaction|payment|transfer|deposit|card|cash|atm|pos|bill|debit|credit|direct|online|goods|service|fee|charge|refund|abm|acb|cheque|mobile|merchant|movement
es: compra|consumo|retiro|extraccion|pago|cargo|transferencia|giro|operacion|debito|credito|avance|disposicion|deposito|abono|ingreso|devolucion|reintegro|recarga|adeudo|recibo|domiciliacion|envio|automatico|transaccion|transacciones|operaciones|acreditacion|cobro|gasto|movimiento
ca: compra|carrec|reintegrament|pagament|transferencia|ingres|abonament|devolucio|transaccio|operacio|moviment|operació|transacció
pt: compra|saque|levantamento|pagamento|transferencia|debito|credito|deposito|estorno|recarga|pix|ted|doc|tpa|atm|cartao|automatico|conta|transacao|operacao|movimento|movimentação|operação|transação|transacção
fr: achat|paiement|retrait|virement|operation|prelevement|depot|versement|remboursement|debit|credit|envoi|carte|tpe|dab|gab|facture|depense|internet|e-commerce|transaction|transactions|operations|opération|mouvement
it: acquisto|pagamento|prelievo|bonifico|spesa|operazione|addebito|accredito|versamento|rimborso|ricarica|carta|storno|transazione|transazioni|operazioni|movimento
ro: plata|retragere|cumparare|cumparaturi|tranzactie|transfer|depunere|incasare|rambursare|debitare|creditare|incasari|tranzacție|tranzacția|tranzacţie|operațiune|operațiunea|operaţiune
de: zahlung|kartenzahlung|abhebung|uberweisung|ueberweisung|lastschrift|umsatz|einkauf|abbuchung|belastung|gutschrift|einzahlung|auszahlung|eingang|zahlungseingang|geldeingang|gehaltseingang|barabhebung|kartenumsatz|ruckerstattung|karte|Transaktion|Transaktionen|Buchung|Kontobewegung|Kontobuchung|Kontoumsatz|Kartentransaktion|Kartenbuchung|Kartenverfügung|Kreditkartentransaktion|Kreditkartenbuchung
nl: betaling|pinbetaling|opname|geldopname|overboeking|overschrijving|incasso|afschrijving|bijschrijving|storting|terugbetaling|aankoop|automatische|kaart|mutatie|kaarttransactie|pastransactie|kaartmutatie
af: aankoop|onttrekking|betaling|oorplasing|deposito|terugbetaling|debiet|krediet|kaartaankoop|inbetaling|transaksie|kaarttransaksie
sv: kop|kortkop|betalning|uttag|insattning|overforing|aterbetalning|kontantuttag|autogiro|dragning|inbetalning|transaktion|kontohändelse|korttransaktion|kontotransaktion
nb: kjop|varekjop|betaling|uttak|innskudd|overforing|refusjon|kontantuttak|avtalegiro|minibankuttak|innbetaling|transaksjon|bevegelse|kontobevegelse|korttransaksjon|kontotransaksjon
da: kob|kortkob|betaling|haevning|indbetaling|udbetaling|overforsel|refusion|kontanthaevning|indsaettelse|transaktion|bevægelse|kontobevægelse|korttransaktion|kontotransaktion|postering
is: kaup|greidsla|uttekt|innborgun|millifaersla|endurgreidsla|ttekt|færsla|hreyfing|kortafærsla
fi: osto|korttiosto|maksu|nosto|pano|siirto|palautus|kateisnosto|tilisiirto|veloitus|hyvitys|korttimaksu|tilillepano|tapahtuma|tilitapahtuma|tilitapahtuman
et: ost|makse|kaardimakse|valjavott|sissemakse|ulekanne|tagastus|sularaha|valjaminek|laekumine|tehing|kaarditehing|kontotehing
lv: pirkums|maksajums|iznemsana|iemaksa|parskaitijums|atmaksa|izmaksa|darījums|operācija|kartes
lt: pirkimas|mokejimas|isgryninimas|inesimas|pervedimas|grazinimas|nurasymas|iskaitymas|isemimas|iplaukos|operacija|sandoris|transakcija|kortelės
pl: zakup|platnosc|wyplata|przelew|wplata|zwrot|obciazenie|uznanie|transakcja|karta|gotowki|blik|autoryzacja|operacja|transakcje|zasilenie
cs: platba|nakup|vyber|prevod|vklad|vraceni|transakce|karta|kartou|hotovosti|inkaso|uhrada|vydaj|prijem|pohyb|operace
sk: platba|nakup|vyber|prevod|vklad|vratenie|transakcia|karta|kartou|hotovosti|inkaso|uhrada|prijem|vydaj|pohyb|operácia
sl: nakup|placilo|dvig|nakazilo|polog|vracilo|transakcija|bremenitev|dobropis|priliv|odliv|kartica|obremenitev|promet
hr: kupovina|placanje|isplata|uplata|prijenos|povrat|transakcija|podizanje|gotovine|terecenje|odobrenje|kartica|priljev|odljev|kupnja|zaduzenje|priliv|promet|promjena
bs: kupovina|placanje|isplata|uplata|prenos|povrat|transakcija|podizanje|gotovine|zaduzenje|odobrenje|kartica|priliv|odliv|terecenje|promet|promjena
cnr: kupovina|placanje|isplata|uplata|prenos|povrat|transakcija|podizanje|gotovine|zaduzenje|odobrenje|kartica|priliv|odliv|terecenje|promet|promjena
sr: kupovina|placanje|isplata|uplata|prenos|povracaj|transakcija|podizanje|gotovine|zaduzenje|odobrenje|kartica|priliv|odliv|куповина|плаћање|исплата|уплата|пренос|повраћај|трансакција|подизање|готовине|задужење|одобрење|прилив|одлив|terecenje|povrat|терећење|поврат|promet|промет|promena|промена
mk: купување|плаќање|подигање|уплата|исплата|трансфер|поврат|трансакција|готовина|прилив|одлив|kupuvanje|plakjanje|podiganje|uplata|isplata|transfer|povrat|transakcija|priliv|odliv|плаќањето|трансакцијата|купувањето|podignuvanje|zadolzuvanje|задолжување|подигнување|odobruvanje|одобрување|промет|promet|движење|dvizenje|операција|operacija
bg: покупка|плащане|теглене|превод|вноска|възстановяване|транзакция|постъпление|операция|pokupka|plashtane|teglene|prevod|vnoska|tranzakciya|postaplenie|operaciya|пос|атм|плащането|транзакцията|преводът|покупката|zadalzhavane|задължаване|vnasyane|внасяне|zaveryavane|заверяване|operatsiya|tranzaktsiya|движение|dvizhenie
sq: blerje|pagese|terheqje|transferte|depozite|rimbursim|transaksion|debitim|kreditim|depozitim|transaksioni|veprim|lëvizje|pagesën|pagesës|pagesat
el: αγορα|πληρωμη|αναληψη|μεταφορα|καταθεση|επιστροφη|συναλλαγη|χρεωση|πιστωση|εμβασμα|καρτα|agora|analipsi|chreosi|xreosi|hreosi|epistrofi|katathesi|pistosi|pliromi|metafora|synallagi|συναλλαγή|κίνηση
hu: vasarlas|kartyas|kartya|fizetes|keszpenzfelvetel|atutalas|befizetes|visszaterites|tranzakcio|terheles|jovairas|utalas|beszedes|levonas|tranzakció|számlamozgás|művelet|kártyaművelet|bankkártyás|kártyás
ru: оплата|покупка|снятие|списание|перевод|пополнение|зачисление|возврат|поступление|расход|приход|выдача|наличных|платеж|операция|oplata|pokupka|snyatie|spisanie|perevod|popolnenie|zachislenie|vozvrat|postuplenie|rashod|prihod|vydacha|nalichnyh|platezh|транзакция|tranzakciya|tranzaktsiia|движение|dvizhenie
uk: оплата|покупка|купівля|зняття|списання|переказ|поповнення|зарахування|повернення|видача|готівки|платіж|операція|надходження|oplata|kupivlya|spysannya|zarahuvannya|popovnennya|perekaz|pokupka|spisannya|znyattya|nadhodzhennya|zarakhuvannya|транзакція|tranzaktsiya|рух|rukh
kk: сатып|алу|төлем|аударым|толықтыру|шешіп|қайтару|түсім|шығыс|есептен|операция|транзакция
ky: төлөм|которуу|толуктоо|чыгаруу|сатып|алуу|кайтаруу|операция|транзакция
uz: xarid|to'lov|o'tkazma|to'ldirish|naqd|yechish|qaytarish|харид|тўлов|ўтказма|тўлдириш|нақд|ечиш|oplata|popolnenie|kirim|chiqim|operatsiya|оператсия|tranzaksiya|транзаксия|amaliyot|амалиёт
tg: пардохт|интиқол|хариди|пурра|кунии|гирифтани|нақд|амалиёт|операция|транзаксия
tk: toleg|satyn|almak|gecirim
mn: худалдан|авалт|зарлага|орлого|гүйлгээ|төлбөр|шилжүүлэг|zarlaga|orlogo|guilgee
az: odenis|kocurme|medaxil|mexaric|nagd|alis|emeliyyat|cixarilis|geri|nagdlasdirma|nagdlashdirma|əməliyyat|kart|əməliyyatı|hesab|hərəkəti
tr: harcama|alisveris|odeme|havale|eft|fast|para|cekme|yatirma|iade|islem|odemesi|harcamasi|nakit|avans|odemen|odemeniz|islemin|isleminiz|islemi|hareket|hesap|hareketi|kart
ar: شراء|سحب|تحويل|ايداع|خصم|سداد|دفع|حواله|نقدي|عمليه|صراف|الي|استرجاع|قيد|دائن|مدين|حركه|مشتريات|صادر|صادره|وارد|وارده|داخليه|محليه|قسط|رسوم|مبلغ|فاتوره|بطاقه|ائتمانيه|باستخدام|visa|mada|mastercard|من|حساب|اقتطاع|الاداء|تسديد|مدفوعات|معاملة|حركة
fa: خريد|برداشت|واريز|انتقال|پرداخت|كارمزد|قبض|كارت|حقوق|عودت|تراکنش
ur: خریداری|ادائیگی|منتقلی|رقم|نکالنے|جمع|ٹرانزیکشن|لین|دین
he: רכישה|משיכה|העברה|הפקדה|תשלום|זיכוי|חיוב|החזר|מזומן|עסקה|קניה|פעולה|תנועה
hi: भुगतान|खरीद|निकासी|जमा|ट्रांसफर|नामे|लेनदेन|लेन-देन|ट्रांजैक्शन|ट्रांज़ैक्शन|ट्रांसेक्शन
bn: পেমেন্ট|ক্যাশ|আউট|ইন|খরচ|জমা|উত্তোলন|লেনদেন|ট্রানজেকশন|ট্রানজ্যাকশন|ট্রান্সজেকশন
vi: rut|tien|thanh|toan|chuyen|nap|giao|dich|chi|tieu|mua|hang|mat|gd|gd:-|gd:+|ps:-|ps:+|dịch
id: pembayaran|pembelian|tarik|tunai|transfer|setor|transaksi|debet|kredit|dana|masuk|keluar|uang|top|up|mutasi
ms: bayaran|pembelian|pengeluaran|tunai|pemindahan|transaksi|deposit
fil: bayad|padala|withdrawal|deposit|transfer|cash|in|out|transaksyon
sw: malipo|muamala|kutoa|kuweka|uhamisho|ununuzi
hy: elq|ելք|gnum|գնում|կանխիկացում|mutq|մուտք|վճարում|վճարումը|գործարք|գործառնություն|նոր
ka: gadakhda|gadaxda|ganaghdeba|გადახდა|განაღდება|ჩარიცხვა|charicxva|charitskhva|ტრანზაქცია|tranzaqcia|tranzaktsia|ოპერაცია|operacia|operatsia|საბარათე|sabarate
am: ክፍያ|ዝውውር|ግብይት
`);

/** "You've spent £12.30 today": decides only between two figures, never refuses one. */
exports.today = lines(`
my: ယနေ့|ယခု|စောစောက|ယခုလေးတင်
km: ថ្ងៃនេះ|អម្បាញ់មិញ|មុននេះបន្តិច|ឥឡូវនេះ
lo: ມື້ນີ້|ຫວ່າງກີ້|ຕອນນີ້
tet: ohin|foin|foin daudaun|agora daudaun|ohin loron
az: bu gün|bugün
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
th: วันนี้|เมื่อสักครู่|เมื่อครู่|เมื่อกี้|ตอนนี้
vi: hom nay|vừa xong|ngay bây giờ|sáng nay|chiều nay|tối nay
id: hari ini|barusan|tadi
ms: hari ini
fil: ngayon|ngayong araw|kanina|kani-kanina|kanina lang|ngayon lang|kakapasok lang
zh-Hans: 今日|今天
zh-Hant: 今日|今天
ja: 本日|今日
ko: 오늘
`);

exports.threshold = lines(`
af: of meer|meer as|minstens|tot en met
am: እስከ|በላይ|ቢያንስ|ከዚያ በላይ
mg: hatramin'ny|no ho miakatra|mihoatra ny|farafahakeliny|latsaky ny
rw: cyangwa arenga|kugeza ku|hejuru ya|munsi ya|igera ku
so: ilaa|ka badan|in ka badan|ugu yaraan|iyo wixii ka badan
my: အနည်းဆုံး|အများဆုံး|ထက်မပို|အထိ
km: យ៉ាងតិច|លើសពី|រហូតដល់|តិចជាង|ច្រើនជាង|មិនលើស|ចាប់ពី|ឡើងទៅ
lo: ຂຶ້ນໄປ|ຄົບ|ຢ່າງໜ້ອຍ|ຫຼາຍກວ່າ|ໜ້ອຍກວ່າ|ສູງສຸດ|ຕ່ຳສຸດ|ບໍ່ເກີນ
tet: menus|minimu|másimu|pelumenus|maizumenus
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
ar: اقل من|اكثر من|حتي|يصل الي|لا يقل عن|لا يتجاوز|ابتداء من|تبدا من|بحد ادني|يزيد عن|بدءا من
fa: كمتر از|بيشتر از|حداقل|تا سقف|حداكثر
he: פחות מ|יותר מ|לפחות|עד|מעל|מתחת ל
hi: कम से कम|तक|से अधिक|न्यूनतम
bn: কমপক্ষে|পর্যন্ত|সর্বনিম্ন|সর্বোচ্চ
th: มากกว่า|น้อยกว่า|อย่างน้อย|สูงสุด|ขั้นต่ำ|ไม่เกิน|ต่ำกว่า|เกิน
vi: it nhat|toi da|toi thieu|len den|tren|duoi|tu|tối thiểu|từ đồng trở lên|trở lên|vượt quá|ít hơn|nhiều hơn|không quá|dưới mức
id: minimal|maksimal|hingga|s/d|mulai dari|di atas|di bawah|kurang dari|lebih dari|setidaknya|paling sedikit|paling banyak|minimum|maksimum|sampai dengan|min.|maks.|minimal belanja|min. belanja
ms: sekurang-kurangnya|sehingga|minimum|maksimum|kurang daripada|lebih daripada|di atas|di bawah|tidak melebihi|minimum perbelanjaan|perbelanjaan minimum|ke atas sahaja
fil: hindi bababa sa|hanggang|minimum na|mahigit|at least|di bababa sa|hindi hihigit sa|pataas|minimum|maximum|pinakamababa|higit sa|lampas sa
zh-Hans: 低于|高于|不低于|最高|至少|满|超过|不足|最低|高达|消费满|单笔满|累计满|每满|满减
zh-Hant: 低於|高於|不低於|最高|至少|滿|超過|不足|最低|高達|簽賬滿|消費滿|單筆滿|累計滿|滿hk|滿nt|每滿
ja: 以上|未満|最大|最低|以内
ko: 이상|이하|미만|최대|최소|초과
sw: chini ya|zaidi ya|angalau|hadi|kuanzia
`);

exports.summary = lines(`
af: hierdie maand|hierdie week|verlede maand|totale besteding
am: በዚህ ወር|በዚህ ሳምንት|ባለፈው ወር|ጠቅላላ ወጪ|የወሩ ወጪ
mg: ity volana ity|tamin'ity volana ity|herinandro ity|fitambaran'ny fandaniana
rw: uku kwezi|iki cyumweru|ukwezi gushize|yose hamwe
so: bishan|bishii hore|toddobaadkan|wadarta kharashka|wadarta
my: စုစုပေါင်း|ယခုလ|ပြီးခဲ့သည့်လ|ယခုအပတ်|အကျဉ်းချုပ်|အစီရင်ခံစာ|စုစုပေါင်း သုံးစွဲ
km: ខែនេះ|ខែមុន|សប្តាហ៍នេះ|របាយការណ៍|ចំណាយសរុប|សង្ខេប
lo: ສະຫຼຸບ|ຍອດລວມ|ເດືອນນີ້|ເດືອນແລ້ວ|ເດືອນຜ່ານມາ|ອາທິດນີ້|ລາຍງານ
tet: rezumu|total gastu|total despeza|fulan ne'e|fulan liubá|semana ne'e|relatóriu|gastu total
fil: kabuuang gastos|buod|ngayong buwan|nakaraang buwan|noong nakaraang buwan|ngayong linggo|total na gastos|total na ginastos
si: ප්‍රකාශය|ප්‍රකාශනය
en: spent today|last week|this week|last month|this month|so far|week in review|month in review|monthly summary|weekly summary|weekly report|year to date|total spent|total spending|your spending|spending summary|spent in total|spending report|in the past|your spending changed|your spending increased|your spending decreased|your spending went up|your spending went down
es: este mes|esta semana|mes pasado|semana pasada|resumen|en lo que va|llevas gastado|llevas gastados|llevas gastada|llevas gastadas|gastaste en total|total gastado|tus gastos entre|sus gastos entre|gastos cambiaron|tus gastos cambiaron|tus gastos aumentaron|tus gastos disminuyeron|tus gastos del mes|sus gastos del mes|tus gastos bajaron|tus gastos subieron|gastaste menos|gastaste más
pt: este mes|nesta semana|esta semana|mes passado|semana passada|resumo|total gasto|gastos do mes|seus gastos entre|seus gastos aumentaram|seus gastos diminuíram|seus gastos do mês
fr: ce mois|cette semaine|mois dernier|semaine derniere|depense aujourd'hui|depuis le debut|depenses de la semaine|recapitulatif|encours|encours carte|encours de carte|encours de votre carte|encours de la carte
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
vi: thang nay|tuan nay|tong chi tieu|tong ket|thang truoc|tổng chi|tổng thu|báo cáo|báo cáo chi tiêu|bạn đã chi tiêu tổng cộng|tháng trước|tuần trước|năm nay|thống kê
id: bulan ini|minggu ini|bulan lalu|total pengeluaran|ringkasan|rekap|laporan|pengeluaranmu|pengeluaran bulan|ringkasan bulanan|total pengeluaranmu|minggu lalu|pengeluaran kamu|laporan bulanan|total pemasukan|jumlah pemasukan|jumlah pengeluaran|ringkasan pengeluaran|ringkasan pemasukan
ms: bulan ini|minggu ini|bulan lepas|jumlah perbelanjaan|ringkasan|perbelanjaan anda|laporan|minggu lepas|perbelanjaan bulan|jumlah perbelanjaan anda|jumlah pendapatan
th: เดือนนี้|สัปดาห์นี้|เดือนที่แล้ว|ยอดรวม|สรุป|ยอดใช้จ่ายรวม|เดือนก่อน|สัปดาห์ที่แล้ว|รายงาน|สรุปยอด|ยอดใช้จ่ายเดือนนี้
zh-Hans: 累计|本月|本周|上月|上周|月度账单|本月支出|本月消费|本周消费|月度报告|今年|上月支出|年度账单
zh-Hant: 累計|本月|本週|上月|上週|月結|本月支出|本月消費|月結單|月報|今年|消費分析
ja: 今月|今週|先月|先週|合計利用|今月の利用|今月のご利用|今月の支出|先月の利用|月間|集計|年間
ko: 누적|이번 달|이번달|이번 주|지난달|지난주|총 지출|이번 달 지출|이번달 지출|이번 주 지출|지난달 지출|총 사용|월간|주간 리포트|소비 리포트|올해
hi: इस महीने|इस सप्ताह|पिछले महीने
sw: mwezi huu|wiki hii|mwezi uliopita|jumla ya matumizi|matumizi yako|umetumia jumla ya
`);

/** "We received your payment": the customer paid. A card issuer writes it about the card, everyone else about a bill. */
/** News that no money moved, whatever figure it prints: a mandate set up, instalments arranged, a limit changed. */
/** "Zahlung genehmigt", "Payment approved": done, for a payment. "Ihr Kredit … wurde genehmigt" is a loan offered. */
exports.approved = lines(`
mg: nekena|nankatoavina|neken'ny banky|voamarina
rw: byemewe|yemewe|ryemejwe|ryemejwe ku ikarita|byemejwe|yemejwe|bwemejwe
tet: aprovadu|aprova ona|aprova tiha|hetan ona aprovasaun|hetan aprovasaun|autoriza ona|autorizadu|konfirma ona
si: අනුමතයි|අනුමත|අනුමත කර ඇත|අනුමත විය
ta: அங்கீகரிக்கப்பட்டது|அனுமதிக்கப்பட்டது
mr: मंजूर|मंजूर झाले|स्वीकृत
en: approved|authorised|authorized|confirmed|accepted|has been approved|was approved|has been accepted|has been confirmed|was accepted|was confirmed
es: autorizado|autorizada|autorizaste|aprobado|aprobada|aceptado|aceptada|confirmado|confirmada|se autorizo|se aprobo|ha sido autorizado|ha sido autorizada|ha sido aprobado|ha sido aprobada
ca: autoritzat|autoritzada|aprovat|aprovada|confirmat|confirmada
gl: autorizado|autorizada|aprobado|aprobada
pt: autorizado|autorizada|autorizou|aprovado|aprovada|confirmado|confirmada|foi autorizado|foi autorizada|foi aprovado|foi aprovada
fr: autorise|autorisee|approuve|approuvee|accepte|acceptee|valide|validee|confirme|confirmee|a ete accepte|a ete acceptee|a ete approuve|a ete approuvee
it: autorizzato|autorizzata|approvato|approvata|confermato|confermata|accettato|accettata|e stato approvato|e stata approvata|e stato autorizzato|e stata autorizzata|autorizzati|autorizzate
ro: aprobat|aprobata|autorizat|autorizata|confirmat|confirmata|acceptat|acceptata|a fost aprobat|a fost aprobata|a fost autorizata|aprobată|autorizată|acceptată
de: autorisiert|angefragt|genehmigt|bewilligt|freigegeben|bestatigt|bestaetigt|akzeptiert
nl: goedgekeurd|geautoriseerd|geaccepteerd|bevestigd
af: goedgekeur|gemagtig|is goedgekeur|is gemagtig|aanvaar
da: godkendt|bekraftet|bekraeftet
nb: godkjent|bekreftet
sv: godkand|godkant|godkants|godkandes|bekraftad|bekraftat|bekraftats
is: samthykkt|samþykkt|stadfest
fi: hyvaksytty|vahvistettu
et: kinnitatud|heaks kiidetud|autoriseeritud|aktsepteeritud
lv: apstiprinats|apstiprinata|apstiprināts|apstiprināta|autorizēts|autorizēta|akceptēts
lt: patvirtinta|patvirtintas|autorizuota|autorizuotas|leista
pl: zatwierdzona|zatwierdzono|zatwierdzony|autoryzowana|autoryzowano|zautoryzowana|zautoryzowano|zautoryzowany|zaakceptowana|zaakceptowano|zaakceptowany|potwierdzona|potwierdzono|autoryzowany
cs: schvalena|schvaleno|schvalen|autorizovana|autorizovano|potvrzena|potvrzeno|schválena|schváleno|schválen|schválená|autorizován|autorizována|autorizováno|autorizovaná|povolena
sk: schvalena|schvalene|autorizovana|potvrdena|potvrdene|schválená|schválené|schválený|autorizovaná|autorizovaný|autorizované|povolená
hu: jovahagyva|jovahagyott|jovahagytuk|engedelyezve|engedelyeztuk|elfogadva|elfogadtuk|jóváhagyva|jóváhagytuk|engedélyezve|engedélyeztük
hr: autorizirana|autorizirano|potvrdena|potvrdeno|potvrdjeno|prihvaceno|prihvacena|odobrena transakcija|transakcija odobrena|transakcija je odobrena|kupovina odobrena|kupnja odobrena|plaćanje odobreno|autorizovana|autorizacija uspješna
bs: autorizirana|autorizovana|potvrdena|potvrdeno|prihvaceno|odobrena transakcija|transakcija odobrena|transakcija je odobrena|kupovina odobrena|kupnja odobrena|plaćanje odobreno|autorizacija uspješna
sr: autorizovana|autorizovano|potvrdjena|potvrdjeno|potvrdena|potvrdeno|prihvaceno|prihvacena|odobrena transakcija|одобрена трансакција|transakcija odobrena|трансакција одобрена|transakcija je odobrena|трансакција је одобрена|kupovina odobrena|куповина одобрена|kupnja odobrena|купња одобрена|plaćanje odobreno|плаћање одобрено|autorizirana|ауторизирана|ауторизована|autorizacija uspješna|ауторизација успјешна
cnr: autorizovana|potvrdjeno|potvrdeno|prihvaceno|odobrena transakcija|transakcija odobrena|transakcija je odobrena|kupovina odobrena|kupnja odobrena|plaćanje odobreno|autorizirana|autorizacija uspješna
sl: odobren|odobreno|odobrena|avtorizirano|avtorizirana|potrjeno|potrjena|potrjen|avtorizacija|avtorizacija kartice
bg: одобрена|одобрено|одобрен|авторизация|оторизация|оторизирана|оторизирано|потвърдена|потвърдено|потвърден|приета|прието|odobrena|odobreno|odobren|авторизирана|avtorizirana|авторизиран|avtoriziran|авторизирано|avtorizirano|potvardena|potvardeno
mk: авторизирана|потврдена|потврдено|прифатена|одобрена трансакција|odobrena transakcija|трансакцијата е одобрена|transakcijata e odobrena|одобрено плаќање|odobreno plakanje|avtorizirana|авторизирано|avtorizirano
ru: одобрен|одобрена|одобрено|авторизация|авторизован|авторизована|авторизовано|подтвержден|подтверждена|подтверждено|принят|принята|принято|одобрены|odobreny|авторизация за рубежом|avtorizaciya za rubezhom|avtorizatsiia za rubezhom|авторизация по карте|avtorizaciya po karte|avtorizatsiia po karte|разрешено|razresheno|разрешена|razreshena
uk: схвалено|схвалена|схвалений|авторизація|авторизовано|авторизована|підтверджено|підтверджена|підтверджений|прийнято|прийнята|схвалені|skhvaleni|авторизація за кордоном|avtoryzatsiya za kordonom|авторизація за карткою|avtoryzatsiya za kartkoyu|дозволено|dozvoleno
be: адобрана|адобраны|пацверджана|пацверджаны
kk: мақұлданды|расталды|қабылданды
ky: ырасталды|жактырылды
uz: tasdiqlandi|tasdiqlangan|qabul qilindi|тасдиқланди
tg: тасдиқ шуд
az: tesdiqlendi|tesdiq edildi|tesdiq olundu|təsdiqləndi|təsdiq edildi|təsdiq olundu
tr: onaylandi|onaylanmistir|onaylanmis|kabul edildi
el: εγκριθηκε|εγκεκριμενη|εγκεκριμενο|επιβεβαιωθηκε|εγκρίθηκε|εγκεκριμένη|εγκεκριμένο|έγκριση
sq: u miratua|eshte miratuar|miratuar|u konfirmua|aprovuar|u aprovua|autorizuar|u autorizua
hy: հաստատված է|հաստատվել է|հաստատվեց
ka: დადასტურებულია|დადასტურდა|დამტკიცდა
ar: تمت الموافقة على|تمت الموافقة|تم اعتماد|معتمدة|تم تاكيد|تم قبول
he: אושרה|אושר|אושרו
fa: تایید شد|تائید شد|تأیید شد
ur: منظور ہو گئی|منظور کر لی گئی|منظور ہوگئی
hi: स्वीकृत|अधिकृत|मंजूर|मंज़ूर
bn: অনুমোদিত|অনুমোদন করা হয়েছে|নিশ্চিত হয়েছে|অনুমোদন পেয়েছে|অনুমোদিত হয়েছে|অনুমোদন
ne: स्वीकृत|अनुमोदित
id: disetujui|telah disetujui|dikonfirmasi|terkonfirmasi|sudah disetujui|disahkan|terotorisasi|diotorisasi
ms: diluluskan|telah diluluskan|disahkan|telah disahkan|sudah diluluskan|dibenarkan
fil: naaprubahan|aprubado|kumpirmado|nakumpirma|na-approve|na-approve na|na-confirm|aprubado na|inaprubahan|inaprubahan na
vi: được chấp thuận|đã được duyệt|được phê duyệt|được duyệt|được xác nhận|đã xác nhận|đã được phê duyệt|đã được chấp thuận|đã được xác nhận|phê duyệt thành công
th: อนุมัติแล้ว|ได้รับอนุมัติ|ได้รับการอนุมัติ|ยืนยันแล้ว|อนุมัติรายการแล้ว|ได้รับการอนุมัติแล้ว|อนุมัติสำเร็จ
lo: ອະນຸມັດແລ້ວ|ໄດ້ຮັບການອະນຸມັດແລ້ວ|ໄດ້ຮັບການອະນຸມັດ|ໄດ້ຮັບອະນຸມັດ|ຢືນຢັນແລ້ວ
km: ត្រូវបានអនុម័ត|ត្រូវបានយល់ព្រម|ត្រូវបានបញ្ជាក់|បានអនុម័ត|បានយល់ព្រម|ត្រូវបានអនុញ្ញាត
my: အတည်ပြုပြီး|ခွင့်ပြုပြီးပါပြီ|ခွင့်ပြုပြီး|ခွင့်ပြုခဲ့ပါသည်|အတည်ပြုပြီးပါပြီ|အတည်ပြုပြီးဖြစ်ပါသည်
zh-Hans: 已授权|获批准|已获批准|已批准|已核准|已确认|获授权|授权成功|核准成功|交易批准
zh-Hant: 已授權|獲批准|已獲批准|已批准|已核准|已確認|獲授權|交易核准|授權成功|獲批核|已獲批核|結果:核准|結果核准
ja: 承認されました|承認済み|承認しました|デビット承認|承認完了|承認いたしました
ko: 승인되었습니다|승인됐습니다|승인 완료|승인완료되었습니다|정상 승인|정상승인
sw: imeidhinishwa|imeidhinishwa kikamilifu|imethibitishwa|umeidhinishwa|yameidhinishwa|zimeidhinishwa|kimeidhinishwa|yameruhusiwa|umeruhusiwa|imeruhusiwa|imekubaliwa|umekubaliwa|yamekubaliwa
am: ጸድቋል|ተረጋግጧል|ተፈቅዷል|ተቀባይነት አግኝቷል
so: waa la ansixiyay|waa la xaqiijiyay|la oggolaaday|waa la oggolaaday|la ogolaaday|waa la ogolaaday|la ansixiyay|la aqbalay|waa la aqbalay
`);

/** "Zahlung erfolgreich", "Payment completed": what went through is what the reader paid, unless another word says that it came in. */
exports.finished = lines(`
tet: karrega ona|karrega tiha|karregadu|susesu|ho susesu|remata|remata ona|remata tiha|kompleta ona|kompletu|prosesa ona|prosesadu|prosesa tiha|finaliza ona|halo ona|halo tiha|rejista ona|efetuadu|konkluidu
mr: यशस्वी|यशस्वीरित्या|यशस्वी झाले|यशस्वी झाला|पूर्ण झाले|पूर्ण झाला|yashasvi|नोंदवला गेला|नोंदवला आहे|नोंदवला|नोंदविला गेला|नोंदवले गेले|नोंदविण्यात आला
tg: иҷро шуд|ичро шуд|иҷро гардид|ичро гардид|бомуваффақият|бомуваффакият|муваффақона|муваффакона|анҷом ёфт|анчом ёфт|қабул шуд|кабул шуд|гузашт|анҷом дода шуд|анчом дода шуд|тамдид шуд|пур шуд|пур карда шуд
tk: ýerine ýetirildi|üstünlikli|üstünlikli tamamlandy|tamamlandy|geçdi|kabul edildi|amala aşyryldy|geçirildi|hasaplandy|uzaldyldy|alyndy|doldy|dolduryldy
pap: completa|kompletá|a logra|aproba|aprobá|kla|hasi|hasí|a wordo hasi|a wòrdu hasi|registrá|registra|depositá|deposita
en: is now in|final capture|pre-auth final capture|pre-auth completion|preauth completion|completed|successful|successfully|processed|settled|cleared|has cleared|posted|has posted|went through|transfer complete|payment complete|purchase complete|transaction complete|withdrawal complete|deposit complete|transfer is complete|payment is complete|transaction is complete|transaction now complete|has been effected|was effected|has been executed|was executed|executed successfully|successfully executed|has been completed|is complete|is completed|was completed|has been cleared|has been settled|was settled|has been finalised|finalised|finalized|is done|went out fine|has gone through|collected|payment done|transfer done|transaction done|purchase done|bill payment done|recharged|reloaded|you have recharged|you recharged|redeemed|has been applied|have been applied|was applied|were applied
es: completado|completada|exitoso|exitosa|con exito|procesado|procesada|ejecutado|ejecutada|efectuado|efectuada|registrado|registrada|finalizado|finalizada|concretado|concretada|realizado|realizada|cursada|cursado|fue cursada|fue cursado|ha sido cursada|ha sido cursado|fue ejecutada|ha sido ejecutada|liquidada|liquidado|fue efectuada|fue efectuado|se efectuó|fue realizada|fue realizado|ha sido realizada|ha sido realizado|se realizó|se completó|ha sido completada|ha sido completado|fue procesada|fue procesado|se procesó|ha sido procesada|ha sido procesado|hecho|hecha|listo|acabas de realizar|acaba de realizar|acabas de hacer|acaba de hacer|acabas de efectuar|acaba de efectuar|se acaba de realizar|hizo un abono|realizó un abono|realizaste un abono|hiciste un abono|pago ha pasado|pago pasó|pago ya pasó|has recargado|ha recargado|recargaste|recargado|recargada
ca: completat|completada|realitzat|realitzada|efectuat|efectuada|feta|fet|aplicada|aplicat|s'ha fet correctament|correctament|executada|executat|processada|processat|liquidada|emesa|emès|acabes de fer|acabes de realitzar
gl: completado|completada|realizado|realizada
pt: concluido|concluida|bem-sucedido|bem-sucedida|lançada|lançado|lancada|lancado|processado|processada|liquidado|executado|executada|efetuado|efetuada|efectuado|efectuada|registrado|registrada|registado|registada|finalizado|finalizada|efetivado|efetivada|realizado|realizada|com sucesso|feito|feita|feitos|feitas|foi feito|foi feita|aceite|foi aceite|aceites|concluído|concluída|foi concluído|foi concluída|foi efetuado|foi efetuada|foi efectuado|foi efectuada|foi realizado|foi realizada|foi processado|foi processada|foi executado|foi executada|foi efetivado|foi efetivada|compensado|compensada|acabou de fazer|acaba de fazer|acabou de realizar|acaba de realizar|acabou de efetuar|pagamento passou|deu certo|recarregou|recarregado|recarregada|recarregaste|você recarregou
fr: réalisation de votre|la réalisation du|reussi|reussie|traite|traitee|execute|executee|effectue|effectuee|enregistre|enregistree|finalise|finalisee|realise|realisee|comptabilise|comptabilisee|avec succes|complété|complétée|a été complété|a été complétée|terminé|terminée|abouti|a abouti|bien effectué|bien effectuée|exécuté|exécutée|finalisé|finalisée|accompli|traité|traitée|a été traité|a été traitée|vous venez d'effectuer|vous venez de faire|vous venez de réaliser|tu viens d'effectuer|tu viens de faire|tu viens de réaliser|vient d'être effectué|vient d'être effectuée|paiement est passé|paiement est bien passé|achat est passé|virement est passé|paiement passé|vous avez rechargé|avez rechargé|rechargé|rechargée
it: completato|completata|riuscito|riuscita|elaborato|elaborata|eseguito|eseguita|effettuato|effettuata|registrato|registrata|contabilizzato|contabilizzata|andato a buon fine|andata a buon fine|concluso|conclusa|con successo|completati|perfezionato|perfezionata|a buon fine|hai ricaricato|ricaricato|ricaricata
ro: finalizata|finalizat|reusita|reusit|efectuata|efectuat|procesata|procesat|inregistrata|inregistrat|realizata|cu succes|finalizată|reușită|reușit|efectuată|executată|executat|procesată|înregistrată|înregistrat|aprobată|aprobat|acceptată|acceptat|realizată|realizat|s-a efectuat|s-a realizat|decontată|decontat|reîncărcat|reîncărcată|am reîncărcat|încărcat|încărcată
de: abgeschlossen|erfolgreich|verarbeitet|ausgefuhrt|ausgefuehrt|durchgefuhrt|durchgefuehrt|erledigt|getatigt|erfasst|vorgenommen|ausgeführt|wurde ausgeführt|durchgeführt|wurde durchgeführt|abgewickelt|vollzogen|getätigt|hat geklappt|eingezahlt|verbucht|wurde verbucht|gebucht|wurde gebucht|ist gebucht|ist durch|freigegeben|durchgegangen|ging durch|geglückt|aufgeladen
nl: voltooid|geslaagd|gelukt|verwerkt|uitgevoerd|voldaan|succesvol|is gelukt|is geslaagd|is uitgevoerd|werd uitgevoerd|is verwerkt|is voltooid|afgerond|is afgerond|goedgekeurd|is goedgekeurd|verricht|geboekt|is geboekt|werd geboekt|doorgegaan|opgewaardeerd|opgeladen|betaling gedaan|gedaan op je|gedaan op uw|gedaan aan|gedaan bij|gedaan naar
af: suksesvol|voltooi|verwerk|is voltooi|is verwerk|deurgevoer|klaar|aanvaar|is aanvaar|afgehandel|geslaag|bevestig|is bevestig|uitgevoer|is uitgevoer|goedgekeur
da: gennemfort|udfort|behandlet|bogfort|registreret|lykkedes|gennemført|er gennemført|blev gennemført|godkendt|er godkendt|blev godkendt|udført|er udført|blev udført|bogført|er bogført|blev bogført|er registreret|blev registreret|afsluttet|er afsluttet|fuldført|i orden|er i orden|fyldt op|er fyldt op|tanket op|er tanket op
nb: gjennomfort|utfort|behandlet|bokfort|registrert|vellykket|gjennomført|er gjennomført|ble gjennomført|fullført|er fullført|godkjent|er godkjent|ble godkjent|utført|er utført|bokført|er bokført|ble bokført|er registrert|ble registrert|ferdig|er klar|i orden|er i orden|var vellykket|annullert|fylt opp|fylt på|er fylt opp|er fylt på
sv: genomford|genomfort|utford|behandlad|bokford|registrerad|registrerat|lyckades|lyckad|lyckat|slutford|slutfort|genomförd|genomfört|genomförda|är genomförd|är genomfört|klar|klart|är klar|är klart|slutförd|slutfört|är slutförd|godkänd|godkänt|godkända|är godkänd|är registrerad|bokförd|bokfört|bokförts|har bokförts|bokfördes|utförd|utfört|är utförd|verkställd|har verkställts|insättning registrerad|fyllts på|fylldes på|laddad|laddat|påfylld
is: tokst|framkvaemd|lokid|framkvæmd|framkvæmt|var framkvæmd|er framkvæmd|samþykkt|var samþykkt|er samþykkt|lokið|er lokið|tókst|heppnaðist|móttekin|skráð|var skráð|skráður|bókuð|bókað|bókfærð|bókfært|endurnýjuð|endurnýjað|staðfest|afgreidd|afgreitt|fyllt á|var fyllt á|bætt við
fi: suoritettu|onnistui|onnistunut|kasitelty|kirjattu|tehty|toteutettu|valmis|hyväksytty|on hyväksytty|hyväksyttiin|on suoritettu|on valmis|on kirjattu|kirjattiin|vahvistettu|on vahvistettu|on toteutettu|on tehty|käsitelty|on käsitelty|kuitattu|ladattu|on ladattu|ladattiin
et: onnestus|tehtud|teostatud|edukas|edukalt|õnnestus|sooritatud|on teostatud|täidetud|on täidetud|kinnitatud|kinnitasime|lõpetatud|lõpule viidud|töödeldud|broneeritud ja debiteeritud|aktsepteeritud|laetud|on laetud|laadisid|laadisite|laeti|laadisime
lv: veiksmigs|veiksmigi|izpildits|izpildita|veikts|veikta|veiksmīgi|veiksmīgs|veiksmīga|izdevās|izpildīts|izpildīta|ir izpildīts|izpildījām|pabeigts|pabeigta|ir pabeigts|apstiprināts|apstiprināta|apstrādāts|apstrādāta|iegrāmatots|papildināts|papildināta|papildinājāt|papildinājām|papildināji
lt: sekmingas|sekmingai|sekminga|ivykdytas|ivykdyta|atliktas|atlikta|sėkmingai|sėkmingas|sėkminga|pavyko|atlikome|įvykdyta|įvykdytas|įvykdėme|užbaigtas|užbaigta|patvirtinta|patvirtintas|apdorota|apdorotas|užregistruota|papildyta|papildytas|papildėte|papildėme|sėkmingai užbaigtas|papildei
pl: zakonczona|zakonczono|zakonczony|zrealizowana|zrealizowano|zrealizowany|wykonana|wykonano|wykonany|przetworzona|zaksiegowana|zaksiegowano|zaksiegowany|udana|udany|dokonano|pomyslnie|udane|pomyślnie|pomyślna|pomyślny|powiodła się|powiodło się|powiódł się|powiodły się|wykonane|wykonaliśmy|zrealizowane|zrealizowaliśmy|zakończono|zakończona|zakończony|zakończone|zaksięgowano|zaksięgowana|zaksięgowany|zaksięgowane|przyjęliśmy|przyjęto|przyjęta|rozliczono|rozliczona|rozliczony|doładowany|doładowana|doładowano|doładowane|doładowaliśmy|doładowałeś|doładowałaś|płatność przeszła|transakcja przeszła|przelew przeszedł|udała się płatność|płatność udała się|dokonano wplaty|wplata zostala zaksiegowana
cs: dokoncena|dokonceno|provedena|provedeno|uspesna|uspesne|uspesny|zpracovana|zauctovana|zauctovano|uskutecnena|realizovana|probehla|probehlo|proběhla|proběhlo|proběhl|proběhly|proběhlo v pořádku|v pořádku|úspěšně|úspěšná|úspěšný|úspěšné|dokončen|dokončena|dokončeno|dokončeny|proveden|provedli jsme|schválena|schváleno|schválen|zaúčtován|zaúčtována|zaúčtováno|zaúčtovaná|zúčtován|zúčtována|zúčtováno|zpracována|zpracováno|zpracován|zrealizován|zrealizována|realizován|realizována|realizováno|uskutečněna|uskutečněno|hotovo|dobit|dobito|dobita|dobitý|dobitá|dobili jsme|autorizován|autorizována|autorizováno|autorizovaná|dobyto|platba prošla|platba vám prošla|transakce prošla|prošla platba|prošla transakce|platba úspěšně prošla|dobili jste|dobil jste|dobila jste
sk: dokoncena|dokoncene|vykonana|zrealizovana|uspesna|uspesne|uspesny|spracovana|zauctovana|uskutocnena|prebehla|prebehlo|prebehol|úspešne|úspešná|úspešný|úspešné|dokončený|dokončená|dokončené|vykonaná|vykonaný|vykonané|vykonali sme|schválená|schválené|schválený|zaúčtovaná|zaúčtovaný|zaúčtované|zúčtovaný|zúčtovaná|zúčtované|spracovaná|spracované|spracovaný|zrealizovaná|zrealizované|zrealizovaný|realizovaná|realizované|uskutočnená|uskutočnené|hotovo|prijatý|prijatá|dobitý|dobitá|dobité|dobili sme|dobili ste|autorizovaná|autorizovaný|autorizované|platba prešla|transakcia prešla|prešla platba|dobil si|dobila si
hu: sikeres|sikeresen|sikerult|teljesult|vegrehajtva|megtortent|feldolgozva|konyvelve|teljesitve|lezarult|sikerült|teljesült|teljesítve|teljesítettük|végrehajtva|végrehajtottuk|megtörtént|lezajlott|lekönyveltük|lekönyvelve|könyvelve|könyveltük|feldolgoztuk|befejeződött|feltöltve|feltöltöttük|feltöltöttünk|jóváhagyva|jóváhagytuk|engedélyezve|engedélyeztük|elfogadva|elfogadtuk|elvégeztük|feltöltöttél|feltöltötted|feltöltötte
hr: uspjesno|uspjesna|uspjesan|izvrseno|izvrsena|obradeno|obradjeno|provedena|provedeno|proknjizena|realizirana|uspješno|uspješna|uspješan|uspešno|uspešna|uspešan|izvršen|izvršena|izvršeno|izvršili smo|proveden|proveli smo|sproveden|sprovedena|sprovedeno|realizovan|realizovana|realizovano|realiziran|realizirano|završen|završena|završeno|proknjižen|proknjižena|proknjiženo|knjiženo|evidentirana|evidentirano|evidentiran|obrađen|obrađena|obrađeno|obračunato|obračunata|obračunat|dopunjen|dopunjena|dopunjeno|nadoplaćen|nadoplaćena|nadoplaćeno|gotovo|kredit je aktivan|kredit aktivan|plaćanje je prošlo|uplata je prošla|transakcija je prošla|kupnja je prošla
bs: uspjesno|uspjesna|izvrseno|izvrsena|obradeno|provedena|proknjizena|realizovana|uspješno|uspješna|uspješan|uspešno|uspešna|uspešan|izvršen|izvršena|izvršeno|izvršili smo|proveden|provedeno|proveli smo|sproveden|sprovedena|sprovedeno|realizovan|realizovano|realiziran|realizirana|realizirano|završen|završena|završeno|proknjižen|proknjižena|proknjiženo|knjiženo|evidentirana|evidentirano|evidentiran|obrađen|obrađena|obrađeno|obračunato|obračunata|obračunat|dopunjen|dopunjena|dopunjeno|nadoplaćen|nadoplaćena|nadoplaćeno|gotovo|kredit je aktivan|kredit aktivan|plaćanje je prošlo|uplata je prošla|transakcija je prošla|kupovina je prošla
sr: uspesno|uspesna|uspesan|izvrseno|izvrsena|obradjeno|realizovana|realizovano|proknjizena|uspješno|успјешно|uspješna|успјешна|uspješan|успјешан|uspešno|успешно|uspešna|успешна|uspešan|успешан|izvršen|извршен|izvršena|извршена|izvršeno|извршено|izvršili smo|извршили смо|proveden|проведен|provedena|проведена|provedeno|проведено|proveli smo|провели смо|sproveden|спроведен|sprovedena|спроведена|sprovedeno|спроведено|realizovan|реализован|реализована|реализовано|realiziran|реализиран|realizirana|реализирана|realizirano|реализирано|završen|завршен|završena|завршена|završeno|завршено|proknjižen|прокњижен|proknjižena|прокњижена|proknjiženo|прокњижено|knjiženo|књижено|evidentirana|евидентирана|evidentirano|евидентирано|evidentiran|евидентиран|obrađen|обрађен|obrađena|обрађена|obrađeno|обрађено|obračunato|обрачунато|obračunata|обрачуната|obračunat|обрачунат|dopunjen|допуњен|dopunjena|допуњена|dopunjeno|допуњено|nadoplaćen|надоплаћен|nadoplaćena|надоплаћена|nadoplaćeno|надоплаћено|gotovo|готово|kredit je aktivan|кредит је активан|kredit aktivan|кредит активан|plaćanje je prošlo|плаћање је прошло|uplata je prošla|уплата је прошла|transakcija je prošla|трансакција је прошла|kupovina je prošla|куповина је прошла
cnr: uspjesno|uspjesna|izvrseno|izvrsena|realizovana|uspješno|uspješna|uspješan|uspešno|uspešna|uspešan|izvršen|izvršena|izvršeno|izvršili smo|proveden|provedena|provedeno|proveli smo|sproveden|sprovedena|sprovedeno|realizovan|realizovano|realiziran|realizirana|realizirano|završen|završena|završeno|proknjižen|proknjižena|proknjiženo|knjiženo|evidentirana|evidentirano|evidentiran|obrađen|obrađena|obrađeno|obračunato|obračunata|obračunat|dopunjen|dopunjena|dopunjeno|nadoplaćen|nadoplaćena|nadoplaćeno|gotovo|kredit je aktivan|kredit aktivan
sl: uspesno|uspesna|uspesen|izvedeno|izvedena|opravljeno|opravljena|knjizeno|uspešno|uspešna|uspešen|uspela|uspelo|uspel|izveden|izvedli smo|izvršen|izvršena|izvršeno|opravljen|opravili smo|zaključen|zaključena|zaključeno|potrjena|potrjeno|potrjen|knjižen|knjižena|knjiženo|proknjiženo|obdelan|obdelana|obdelano|realiziran|realizirano|napolnili ste|napolnjen|napolnjena|napolnjeno|avtorizirana|avtoriziran|ste napolnili|napolnili|napolnili smo
mk: успешно|успешна|извршено|извршена|реализирана|uspesno|uspesna|успешен|uspesen|izvrseno|izvrsena|извршен|izvrsen|извршивме|izvrsivme|реализиран|realiziran|realizirana|реализирано|realizirano|завршено|zavrseno|завршена|zavrsena|завршен|zavrsen|прокнижена|proknizena|прокнижено|proknizeno|прокнижен|proknizen|евидентирана|evidentirana|евидентирано|evidentirano|обработена|obrabotena|обработено|obraboteno|дополнет|dopolnet|дополнета|dopolneta|дополнето|dopolneto|спроведена|sprovedena|спроведено|sprovedeno
bg: успешно|успешна|успешен|завършена|завършено|извършено|извършена|обработена|изпълнен|изпълнено|осчетоводена|uspeshno|uspeshna|uspeshen|izpalnen|izpalneno|изпълнена|izpalnena|изпълнихме|izpalnihme|izvarshena|izvarsheno|извършен|izvarshen|извършихме|izvarshihme|завършен|zavarshen|zavarshena|zavarsheno|завърши|zavarshi|осчетоводен|oschetovoden|oschetovodena|осчетоводено|oschetovodeno|обработен|obraboten|obrabotena|обработено|obraboteno|регистрирана|registrirana|регистрирано|registrirano|отчетена|otchetena|зареден|zareden|заредена|zaredena|заредено|zaredeno|готово|gotovo|авторизирана|avtorizirana|авторизиран|avtoriziran|авторизирано|avtorizirano|плащането премина|plashtaneto premina|плащането мина|plashtaneto mina|транзакцията премина|tranzaktsiyata premina|транзакцията мина|tranzaktsiyata mina|преводът премина|prevodat premina|заредихте|zaredihte
ru: внесен целиком|внесён целиком|внесен полностью|внесён полностью|принят к исполнению|принято к исполнению|prinyat k ispolneniyu|удалась|удался|удалось|успешно|успешный|успешна|завершен|завершена|завершено|обработан|проведен|проведена|проведено|выполнен|выполнена|выполнено|исполнен|исполнено|совершен|совершена|прошел|прошла|прошло|uspeshnyy|uspeshnyi|успешная|uspeshnaya|uspeshnaia|успешны|uspeshny|успешно выполнен|uspeshno vypolnen|прошла успешно|proshla uspeshno|прошел успешно|proshel uspeshno|прошло успешно|proshlo uspeshno|проведены|provedeny|выполнены|vypolneny|завершены|zaversheny|zavershen|завершилась|zavershilas|завершился|zavershilsya|zavershilsia|состоялась|sostoyalas|sostoialas|состоялся|sostoyalsya|sostoialsia|осуществлен|osuschestvlen|osushchestvlen|осуществлена|osuschestvlena|osushchestvlena|осуществлено|osuschestvleno|osushchestvleno|готово|gotovo|зачтен|zachten|зачтено|zachteno|зачтена|zachtena|учтен|uchten|учтено|uchteno|доставлен|dostavlen|доставлено|dostavleno|закрыт|zakryt|закрыта|zakryta|положили|polozhili|направлено|napravleno|вы пополнили|vy popolnili|пополнили|popolnili|внесен|vnesen|получен платеж|poluchen platezh
uk: успішно|успішний|успішна|завершено|завершена|оброблено|проведено|виконано|здійснено|пройшла|пройшов|виконаний|vykonanyy|виконана|vykonana|виконані|vykonani|завершений|zavershenyy|завершені|zaversheni|здійснений|zdiysnenyy|здійснена|zdiysnena|оброблена|obroblena|оброблений|obroblenyy|проведена|provedena|проведений|provedenyy|пройшло|proyshlo|успішні|uspishni|успішно виконано|uspishno vykonano|успішно завершено|uspishno zaversheno|вдалося|vdalosya|готово|hotovo|доставлено|dostavleno|ви поповнили|vy popovnyly|поповнили|popovnyly
be: паспяхова|выканана|завершана
kk: сәтті|орындалды|сәтті өтті|аяқталды|сәтті орындалды|сатти орындалды|сатти отти|сатти|өтті|отти|аякталды|жасалды|қабылданды|кабылданды|жүргізілді|жургизилди|салынды|есептелді|есептелди|ұзартылды|узартылды|толықтырдыңыз|толыктырдыныз|толықтырылды|толыктырылды|алынды
ky: ийгиликтүү|аткарылды|ийгиликтуу|ийгиликтүү аткарылды|ийгиликтуу аткарылды|өттү|отту|жүргүзүлдү|жургузулду|бүттү|бутту|аяктады|кабыл алынды|салынды|эсептелди|узартылды|толду|толуктадыңыз|толуктадыныз|толукталды|алынды
uz: muvaffaqiyatli|bajarildi|yakunlandi|amalga oshirildi|амалга оширилди|бажарилди|муваффақиятли|muvaffaqiyatli bajarildi|муваффақиятли бажарилди|muvaffaqiyatli amalga oshirildi|муваффақиятли амалга оширилди|якунланди|qabul qilindi|қабул қилинди|o'tdi|otdi|ўтди|hisoblandi|ҳисобланди|to'ldirildi|toldirildi|тўлдирилди|uzaytirildi|узайтирилди|olindi|олинди
az: ugurla|ugurlu|tamamlandi|uğurla|uğurlu|tamamlandı|icra olundu|icra edildi|icra edilib|uğurla icra olundu|uğurla tamamlandı|tamamlanıb|həyata keçirildi|aparıldı|yerinə yetirildi|qəbul edildi|qəbul olundu|yazıldı|yükləndi|əlavə edildi|əlavə olundu|yeniləndi|alındı
tr: tamamlandi|basarili|basariyla|gerceklesti|gerceklestirildi|yapildi|islendi|alindi|gerçekleşti|gerçekleşmiştir|gerçekleştirildi|gerçekleştirilmiştir|tamamlandı|tamamlanmıştır|yapıldı|yapılmıştır|başarılı|başarıyla|başarıyla tamamlandı|başarıyla gerçekleşti|işlendi|işlenmiştir|yerine getirildi|yerine getirilmiştir|sonuçlandı|yüklendi|yüklenmiştir|yüklediniz|yükledin|yatırdın|yatırdınız|yatırıldı|yatırılmıştır
el: ολοκληρωθηκε|επιτυχης|επιτυχως|εκτελεστηκε|πραγματοποιηθηκε|καταχωρηθηκε|επιτυχής|επιτυχώς|ολοκληρώθηκε|ολοκληρώθηκαν|πραγματοποιήθηκε|πραγματοποιήθηκαν|εκτελέστηκε|εκτελέστηκαν|εγκρίθηκε|εγκεκριμένη|καταχωρήθηκε|καταχωρίστηκε|ανανεώθηκε|ανανεώσατε
sq: u krye|me sukses|u kryer|u perfundua|e suksesshme|sukses|i suksesshëm|kryer|është kryer|u kryen|përfunduar|u përfundua|përfundoi|ekzekutuar|u ekzekutua|realizuar|u realizua|autorizuar|u autorizua|aprovuar|u aprovua|miratuar|u miratua|regjistruar|u regjistrua|procesuar|u procesua|rimbushur|u rimbush|rinovuar|u rinovua|konfirmuar
hy: հաջողությամբ|կատարված է|կատարվել է|կատարվեց|հաջողվեց|հաջողությամբ կատարվել է|ավարտվել է|հաստատված է|հաստատվել է|ընդունված է|լիցքավորվեց|լիցքավորվել է|համալրվել է|համալրեցիք|լիցքավորեցիք
ka: წარმატებით|შესრულდა|განხორციელდა|წარმატებულია|shesrulda|შესრულებულია|shesrulebulia|ganxorcielda|gankhortsielda|განხორციელებულია|ganxorcielebulia|gankhortsielebulia|warmatebit|tsarmatebit|წარმატებით შესრულდა|warmatebit shesrulda|tsarmatebit shesrulda|warmatebulia|tsarmatebulia|დასრულდა|dasrulda|დასრულებულია|dasrulebulia|გატარდა|gatarda|შეივსო|sheivso|შეავსეთ|sheavset|განახლდა|ganaxlda|ganakhlda|დადასტურებულია|dadasturebulia|დადასტურდა|dadasturda
ar: تمت بنجاح|بنجاح|تم تنفيذ|اكتملت|ناجحة|منفذة|تمت العمليه|العمليه تمت|تم بنجاح|تمت المعامله|المعامله تمت|تمت الحركه|الدفع تم|الشراء تم|السحب تم|مقبوله|منجزه|انجزت|تم انجاز|نفذت|نفذنا|خالصه|مدفوعه|مسدده|تجدد|تم تجديد|تجدد اشتراكك
he: בוצע|בוצעה|הושלם|הושלמה|הצליח|הצליחה|בהצלחה|נקלט|נקלטה|נקלטו|הועבר|הועברה|הועברו|הסתיימה|בוצעו|הוטען|הוטענה|נטען|נטענו|חודש|חודשה|הטענת|נטענה|הוטענו|טענת
fa: انجام شد|موفق|با موفقیت|انجام گردید|موفقیت آمیز|تکمیل شد|تکمیل گردید|تایید شد|تایید گردید|تأیید شد|تمدید شد|اجرا شد|movafagh
ur: کامیاب|کامیابی سے|مکمل|مکمل ہو گئی|منظور|منظور ہوئی|منظور شدہ|ہو گیا|تجدید ہو گئی|kamyabi se|kamyab|mukammal|mukammal ho gayi|لوڈ کامیاب|لوڈ ہو گیا
hi: सफल|सफलतापूर्वक|पूर्ण|हो गया|पूरा हुआ|पूरा हो गया|हो चुका है|सफल रहा|सफल हुआ|पूरी हो गई|safal|kamyab|safaltapurvak|पहुँच गए|पहुंच गए|पहुँच गया|पहुंच गया|पहुँच गई|पहुंच गई|का रिचार्ज किया|रिचार्ज हो गया|रिचार्ज सफल|रिचार्ज किया गया
bn: সফল|সফলভাবে|সম্পন্ন|সম্পন্ন হয়েছে|সফল হয়েছে|সফলভাবে সম্পন্ন|sofol|somponno|রিচার্জ করেছেন|রিচার্জ হয়েছে|রিচার্জ সফল|রিচার্জ করা হয়েছে
ne: सफल|सफलतापूर्वक|सम्पन्न|सम्पन्न भयो|सफल भयो|सफल भएको छ|भएको छ|safal
ta: வெற்றிகரமாக|வெற்றி|முடிந்தது|வெற்றி பெற்றது|வெற்றியடைந்தது
te: విజయవంతమైంది|విజయవంతంగా
si: සාර්ථකයි|සාර්ථකව|සාර්ථක|සාර්ථක විය|සම්පූර්ණයි|රීලෝඩ් කරන ලදී|රීලෝඩ් කළා|රීලෝඩ් සාර්ථකයි
id: berhasil|sukses|selesai|diproses|telah dilakukan|isi saldo berhasil|isi ulang berhasil|topup berhasil|top-up berhasil|pengisian berhasil|telah berhasil|sudah berhasil|telah terverifikasi|sudah terverifikasi|terverifikasi|tuntas|rampung|beres|telah selesai|sudah selesai|telah sukses|telah diproses|sudah diproses|sudah dilakukan|telah tercatat|tercatat|telah berhasil diproses|berhasil diproses|sudah berhasil diproses|sukses diproses|selesai diproses
ms: berjaya|selesai|diproses|telah dilakukan|tambah nilai berjaya|topup berjaya|top up berjaya|reload berjaya|telah berjaya|sudah selesai|telah selesai|dah siap|telah disahkan|telah diproses|sudah diproses|berjaya diproses|sudah berjaya|telah direkodkan|direkodkan|telah berjaya diproses|selesai diproses
fil: matagumpay|tagumpay|nakumpleto|natapos|na-load na|na-load|niloadan|na-top up|na-top-up|nag-top up ka|nag-cash in ka|nakapag-cash in ka|na-cash in|tapos na|tagumpay na|matagumpay na|naproseso na|na-process na|naiproseso|successful|kumpleto na|naisagawa|naisagawa na|naitala|nakarga na|nakargahan
vi: thành công|hoàn tất|hoàn thành|đã xử lý|đã thực hiện|nạp tiền thành công|nạp ví thành công|nạp thành công|đã nạp|đã được nạp|vừa nạp|đã hoàn tất|đã hoàn thành|đã thành công|đã xong|đã được xử lý|đã được thực hiện|đã xác nhận giao dịch
th: สำเร็จ|เรียบร้อย|เสร็จสิ้น|เสร็จสมบูรณ์|เติมเงินสำเร็จ|เติมเงินแล้ว|ทำรายการสำเร็จ|รายการสำเร็จ|ดำเนินการแล้ว|ดำเนินการเรียบร้อย|เสร็จแล้ว|สำเร็จแล้ว|เรียบร้อยแล้ว|ดำเนินการสำเร็จ|ยอดเงินเข้า
lo: ສຳເລັດ|ສໍາເລັດ|ຮຽບຮ້ອຍແລ້ວ|ສຳເລັດແລ້ວ|ດຳເນີນການສຳເລັດ|ດຳເນີນການແລ້ວ|ເຕີມເງິນສຳເລັດ|ເຕີມເງິນແລ້ວ|ຕື່ມເງິນແລ້ວ|ຕື່ມເງິນສຳເລັດ|ເຕີມສຳເລັດ|ເຕີມແລ້ວ|ຮຽບຮ້ອຍ
km: ជោគជ័យ|បានជោគជ័យ|បានសម្រេច|រួចរាល់|បានបញ្ចប់|បានដោយជោគជ័យ|ដោយជោគជ័យ|បានដំណើរការ|ត្រូវបានដំណើរការ|រួចហើយ|បញ្ចូលទឹកប្រាក់ជោគជ័យ|បញ្ចូលប្រាក់ជោគជ័យ|បញ្ចូលលុយជោគជ័យ|ចូលគណនីរួចរាល់
my: အောင်မြင်|အောင်မြင်ပါသည်|အောင်မြင်ပါသည်။|အောင်မြင်သည်|အောင်မြင်ပြီးဖြစ်သည်|ပြီးပါပြီ|သွင်းပြီးပါပြီ|ငွေဖြည့်ပြီးပါပြီ|ဖြည့်ပြီးပါပြီ|အောင်မြင်စွာ|အောင်မြင်ပါပြီ|ပြီးစီးပါပြီ|ပြီးမြောက်ပါသည်|ပြီးစီးပါသည်|ဆောင်ရွက်ပြီးပါပြီ|လုပ်ဆောင်ပြီးပါပြီ
zh-Hans: 成功|已完成|已处理|交易完成|完成|交易成功|成功交易|已生效|已入账单|已记入|已记账|已确认收货
zh-Hant: 成功|已完成|已處理|交易完成|完成|交易成功|成功交易|已記入|已記賬|已生效|已完成交易|已過賬|過賬
ja: 完了|完了しました|処理されました|成立|ご利用確定|利用確定|ご利用が確定|利用が確定|売上確定|確認しました|を確認しました|済みました|承りました|完了いたしました|成立しました|処理済み|チャージされました|チャージが完了|実行済み|振替済み|送金済み|支払済み|支払い済み|受付済み
ko: 완료|완료되었습니다|처리되었습니다|성공|처리됐습니다|완료됐어요|완료됐습니다|완료했어요|완료되었어요|처리 완료|정상 처리되었습니다|정상처리|충전 완료|충전완료
mn: амжилттай|хийгдлээ|amjilttai|амжилттай хийгдлээ|amjilttai hiigdlee|hiigdlee|хийгдсэн|hiigdsen|хийлээ|hiilee|гүйцэтгэгдлээ|guitsetgegdlee|биелэгдлээ|bielegdlee|цэнэглэгдлээ|tseneglegdlee|цэнэглэлээ|tseneglelee
sw: imefanikiwa|imekamilika|yamefanyika|yamefanikiwa|umefanikiwa|kwa mafanikio|yamekamilika|umekamilika|umenunua salio|umeongeza salio|umejaza salio|yamelipwa|yamethibitishwa|umethibitishwa|zimethibitishwa|yameidhinishwa|umeidhinishwa|zimeidhinishwa|zimefanikiwa|zimekamilika|limefanikiwa|limekamilika|kimekamilika|kimefanikiwa|umefaulu|yamefaulu|imefaulu|umekamilishwa|imekamilishwa|yamekamilishwa|imefanyika|umefanyika|zimefanyika|imekubaliwa|yamekubaliwa|umekubaliwa
am: ተሳክቷል|በተሳካ ሁኔታ|ተጠናቋል|ተፈጽሟል|ጸድቋል|ተረጋግጧል|ተከናውኗል|ተከፍሏል|በተሳካ ሁኔታ ተከናውኗል|በስኬት|በስኬት ተጠናቋል
so: si guul leh|guul|way guulaysatay|waa guulaysatay|waa lagu guulaystay|lagu guulaystay|si guul ah|waa la dhammaystiray|la dhammaystiray|way dhammaatay|waa dhammaatay|waa la fuliyay|la fuliyay|waa la aqbalay|la aqbalay|waa la oggolaaday|la oggolaaday|la ansixiyay|la xaqiijiyay|waad ku guulaysatay|ku shubtay|ugu shubtay|ku shubatay|ugu shubatay|waxaad ku shubtay|waxaad ugu shubtay
rw: byagenze neza|bwagenze neza|byagezeyo|yagezeyo|yakunze|ryakunze|bwakunze|byakunze|cyakunze|rwagenze neza|cyagenze neza|ryagenze neza|byemejwe|ryemejwe|bwemejwe|yemejwe|byemewe|ryemewe|bwemewe|yemewe|byarangiye|ryarangiye|bwakiriwe|byakozwe|yishyuwe neza|yaguzwe|zaguzwe
mg: vita soa aman-tsara|nahomby|voaefa|voaloa|tafita|tontosa|nekena|voamarina|nankatoavina|vita soa|vita ny|famindram-bola vita|efa vita|nividy fahana|nividy credit
ht: reyisi|konplete|fèt|fin fèt|a fèt|a reyisi|fini|anrejistre|konplè|pase byen
`);

/** "Your card was used at …": beside the card and a shop it has paid; alone it says nothing. */
exports.used = lines(`
mg: nampiasaina|nampiasaina tao amin'ny|nampiasaina tany amin'ny|nampiasaina tamin'ny
tet: uza ona|kartaun uza ona|uza tiha|uza iha|uza ona iha|uza kartaun
en: used|utilised|utilized|thank you for using|thanks for using|thank you for the use of
es: gracias por usar|gracias por utilizar|gracias por el uso de|usada|usado|utilizada|utilizado|usaste|has usado|has utilizado|utilizaste|se usó|se ha usado|se utilizó|se ha utilizado|usó|utilizó
pt: obrigado por usar|obrigado por utilizar|obrigada por usar|usado|usada|utilizado|utilizada|usou|usaste|utilizou|utilizaste
fr: utilisée|utilisé|avez utilisé|as utilisé|avoir utilisé|avoir utilise|utilisation de votre carte|utilisation de ta carte|votre carte a servi|votre carte a été utilisée|ta carte a été utilisée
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
id: digunakan|telah digunakan|dipakai|menggunakan kartu|terima kasih telah menggunakan|kartu anda digunakan|kartu digunakan|kartumu dipakai|kartu kamu dipakai|kartu kamu digunakan|kartumu digunakan|transaksi menggunakan|menggunakan kartu anda|baru saja digunakan|baru digunakan|digunakan di|digunakan untuk|dipakai di
ms: digunakan|telah digunakan|terima kasih kerana menggunakan|terima kasih telah menggunakan|kad anda digunakan|kad anda telah digunakan|guna kad|menggunakan kad|digunakan di|digunakan untuk|digunakan bagi|baru digunakan
vi: được sử dụng|đã được sử dụng|đã sử dụng thẻ|được dùng|phát sinh giao dịch|sử dụng thẻ|vừa được sử dụng|đã sử dụng|vừa sử dụng|thẻ được sử dụng|được dùng để|vừa phát sinh|phát sinh giao dịch chi tiêu|đã phát sinh giao dịch
th: ถูกใช้|มีการใช้บัตร|ใช้บัตร|คุณใช้บัตร|บัตรของคุณถูกใช้|บัตรถูกใช้|มีการใช้จ่าย|ใช้บัตรที่|ถูกนำไปใช้
fil: ginamit|nagamit|ginamit mo|ginamit ang card mo|nagamit ang card mo|ginamit ang iyong card|nagamit sa|ginamit sa
zh-Hans: 被使用|已使用|使用了|已用于
zh-Hant: 被使用|已使用|使用了|已用於
ja: 利用|利用されました|使用されました|使われました|ご利用がありました|利用がありました|使用しました
ko: 사용되었습니다|사용됐어요|사용됨|사용되었어요|사용했어요
km: ត្រូវបានប្រើ|បានប្រើ|ត្រូវបានប្រើប្រាស់|បានប្រើប្រាស់|កាតត្រូវបានប្រើ|បានប្រើកាត
lo: ຖືກໃຊ້|ໄດ້ໃຊ້ບັດ|ມີການໃຊ້ບັດ|ບັດຖືກໃຊ້|ບັດຂອງທ່ານຖືກໃຊ້|ໃຊ້ບັດ|ຖືກນຳໃຊ້
my: အသုံးပြုခဲ့သည်|အသုံးပြုထားသည်|အသုံးပြုခဲ့ပါသည်|အသုံးပြုပြီး|ကတ်ကို အသုံးပြု|ကတ်အသုံးပြု|ကဒ်အသုံးပြု|သင့်ကတ်ကို အသုံးပြု
am: ጥቅም ላይ ውሏል|ተጠቅመዋል|በካርድዎ ተጠቅመዋል|ካርድዎ ጥቅም ላይ ውሏል|ካርድዎ ጥቅም ላይ ውሎ
af: is gebruik|jy het gebruik|is gebruik by|is in die buiteland gebruik|jou kaart is gebruik|is by
sw: imetumika|imetumiwa|ilitumika|umetumia kadi|ilitumiwa|kadi yako imetumika|kadi yako imetumiwa|umetumia kadi yako
so: la isticmaalay|loo isticmaalay|lagu isticmaalay|waxaa lagu isticmaalay|waxaa la isticmaalay|waa la isticmaalay|ayaa lagu isticmaalay
rw: yakoreshejwe|ikoreshejwe|yakoreshejwe kuri|ikarita yawe yakoreshejwe|yakoreshejwe muri|ikarita yakoreshejwe
ht: te itilize|itilize
`);

/** Money that came in when a salary, a transfer or "your account" stands beside it. A bill or a parcel arrives too. */
exports.arrived = lines(`
mg: tonga|tonga tao|tafiditra|tonga ao
rw: yageze|wageze|yahageze|yagezeyo
my: ရောက်ရှိပါပြီ|ရောက်ပါပြီ|ဝင်ပါပြီ
km: បានមកដល់|បានចូលហើយ|បានចូលរួចហើយ|ចូលគណនីហើយ
lo: ເຂົ້າບັນຊີແລ້ວ|ເຂົ້າແລ້ວ|ມາຮອດແລ້ວ|ເງິນເຂົ້າແລ້ວ
tet: to'o ona|tama ona|mai ona|to'o tiha
tk: ýetdi|gowuşdy|geldi
pap: a yega|a jega|a yega na su destino
cnr: stigao do primatelja|stigao do primaoca|stiglo do primatelja|stiglo do primaoca|već je kod primatelja|već je kod primaoca|je kod primatelja|je kod primaoca|kod primatelja|kod primaoca|primalac je dobio|primatelj je dobio
en: arrived|has arrived|landed|has landed|has come in
es: llegó|ha llegado|llegaron|han llegado|te llegó|entró|ha entrado
pt: chegou|chegaram|entrou|caiu
fr: est arrivé|est arrivée|sont arrivés|sont arrivées|vient d'arriver|bien arrivé
it: è arrivato|è arrivata|sono arrivati|arrivato|arrivata
de: angekommen|eingetroffen|eingegangen|ist da
nl: is binnen|zijn binnen|binnengekomen|aangekomen|gearriveerd
da: er kommet|er landet|ankommet|gået ind|er gået ind|er fremme|fremme|kommet frem|er kommet frem|er nået frem|nået frem
nb: har kommet|er kommet|kommet inn|ankommet|er landet|kom inn|er fremme|fremme|kommet fram|har kommet fram|er framme|framme|har nådd|nådd
sv: har kommit|har landat|har anlänt|kom in|har nått|nått|kommit fram|har kommit fram|kom fram|är framme|framme
fi: saapui|saapunut|on saapunut|on tullut|saapuivat|perillä|on perillä|saapui perille|on saapunut perille
is: er komin|er kominn|er komið|barst|hefur borist|komin til skila|er komin til skila|skilaði sér|hefur skilað sér
pl: wpłynęło|wpłynęła|wpłynął|dotarło|dotarła|dotarł|nadszedł|nadeszła|nadeszło|dotarł do|dotarł już do|dotarły do|dotarło do|dotarła do|dotarł do odbiorcy|dotarły do odbiorcy|trafił do odbiorcy|doszedł do odbiorcy|doszły do odbiorcy|trafiły do odbiorcy|jest już u odbiorcy|są już u odbiorcy|dotarły|doszedł|doszły
cs: dorazil|dorazila|dorazilo|přišel|přišla|přišlo|dorazila k příjemci|dorazily k příjemci|je u příjemce|jsou u příjemce|doručena příjemci|připsána příjemci|dorazily
sk: dorazila|dorazil|dorazilo|prišla|prišiel|prišlo|prišli|dorazila príjemcovi|dorazili príjemcovi|je u príjemcu|sú u príjemcu|doručená príjemcovi|pripísaná príjemcovi|dorazili
hu: megérkezett|megjött|beérkezett|érkezett|odaért|célba ért|megérkezett a címzetthez|megérkezett a kedvezményezetthez
ro: a sosit|au sosit|a ajuns|au ajuns|a intrat|au intrat|a ajuns la destinatar|au ajuns la destinatar|a ajuns la beneficiar|au ajuns la beneficiar|a ajuns la|au ajuns la|a venit|au venit
bg: пристигна|пристигнаха|е пристигнала|е пристигнал|вече са при|veche sa pri|вече е при|veche e pri|пристигна при получателя|pristigna pri poluchatelya|пристигнаха при получателя|pristignaha pri poluchatelya|достигна до получателя|dostigna do poluchatelya|достигнаха до получателя|dostignaha do poluchatelya|са при получателя|sa pri poluchatelya|е при получателя|e pri poluchatelya
mk: пристигна|стигна|пристигнаа|стигна до примачот|stigna do primacot|стигнаа до примачот|stignaa do primacot|е кај примачот|e kaj primacot|се кај примачот|se kaj primacot|пристигна кај примачот|pristigna kaj primacot|примачот ги доби|primacot gi dobi
hr: stigla|stigao|stiglo|pristigla|pristiglo|pristigao|sjela|legla|stigao do primatelja|stigao do primaoca|stiglo do primatelja|stiglo do primaoca|već je kod primatelja|već je kod primaoca|je kod primatelja|je kod primaoca|kod primatelja|kod primaoca|primalac je dobio|primatelj je dobio
sr: стигла|стигао|стигло|stigla|stigao|stiglo|легла|legla|легло|leglo|пристигла|pristigla|stigao do primatelja|стигао до приматеља|stigao do primaoca|стигао до примаоца|stiglo do primatelja|стигло до приматеља|stiglo do primaoca|стигло до примаоца|već je kod primatelja|већ је код приматеља|već je kod primaoca|већ је код примаоца|je kod primatelja|је код приматеља|je kod primaoca|је код примаоца|kod primatelja|код приматеља|kod primaoca|код примаоца|primalac je dobio|прималац је добио|primatelj je dobio|приматељ је добио
bs: stigla|stigao|stiglo|legla|leglo|pristigla|stigao do primatelja|stigao do primaoca|stiglo do primatelja|stiglo do primaoca|već je kod primatelja|već je kod primaoca|je kod primatelja|je kod primaoca|kod primatelja|kod primaoca|primalac je dobio|primatelj je dobio
sl: prispela|prispelo|prispel|je prispela|je prispelo|prispelo k prejemniku|je že pri prejemniku|so že pri prejemniku|prispel do prejemnika
sq: arriti|mbërriti|ka ardhur|ka mbërritur|ka arritur|arritën te marrësi|arriti te marrësi|mbërriti te marrësi|mbërritën te marrësi|arritën|paratë arritën te marrësi
el: έφτασε|έφθασε|ήρθε|μπήκε|έφτασε στον παραλήπτη|έφτασαν στον παραλήπτη|παραδόθηκε στον δικαιούχο|έφτασαν στον|έφτασε στον|έφτασαν
tr: geldi|yattı|geçti|ulaştı|gelmiştir|yatmıştır|ulaşmıştır|geçmiştir|alıcıya ulaştı|alıcıya ulaşmıştır|alıcının hesabına geçti|alıcı hesabına geçti|karşı hesaba geçti
az: gəldi|daxil oldu|çatdı|daxil olub|çatıb|pul çatdı|alıcıya çatdı|ünvanına çatdı
ru: пришла|пришёл|пришло|пришли|поступила|поступил|поступило|поступили|дошел|doshel|дошли|doshli|дошло|doshlo|дошла|doshla|уже у получателя|uzhe u poluchatelya|uzhe u poluchatelia|деньги у получателя|dengi u poluchatelya|dengi u poluchatelia|доставлен получателю|dostavlen poluchatelyu|dostavlen poluchateliu|доставлены получателю|dostavleny poluchatelyu|dostavleny poluchateliu|деньги дошли|dengi doshli|получатель получил|poluchatel poluchil|уже получил|uzhe poluchil|уже получила|uzhe poluchila
uk: прийшла|прийшов|прийшло|прийшли|надійшла|надійшов|надійшло|надійшли|дійшов|diyshov|дійшли|diyshly|дійшло|diyshlo|дійшла|diyshla|вже в отримувача|vzhe v otrymuvacha|вже у отримувача|vzhe u otrymuvacha|доставлено отримувачу|dostavleno otrymuvachu|отримувач отримав|otrymuvach otrymav|вже отримав|vzhe otrymav|вже отримала|vzhe otrymala|гроші дійшли|hroshi diyshly
be: прыйшла|прыйшоў|прыйшло|паступіла|паступіў|паступілі
et: saabus|on saabunud|laekus|on laekunud|jõudis saajani|jõudis sekunditega saajani|jõudis saajale|on saajal|jõudis kohale|jõudis
lv: pienāca|ir pienākusi|ir pienācis|ir ienākusi|sasniedza adresātu|sasnieguši adresātu|jau sasnieguši adresātu|sasniedza saņēmēju|sasnieguši saņēmēju|ir pie saņēmēja|nonāca pie saņēmēja|sasnieguši|sasniedza
lt: atėjo|atkeliavo|įplaukė|pasiekė jūsų sąskaitą|pasiekė gavėją|jau pasiekė gavėją|jau pas gavėją|yra pas gavėją|pasiekė|gavėjas jau gavo|jau gavo
ca: ha arribat|han arribat
gl: chegou|chegaron
ka: ჩაირიცხა|შემოვიდა|მოვიდა|მიუვიდა|miuvida|მიაღწია|miagwia|miaghtsia
hy: մուտքագրվել է|ստացվել է|եկել է|տեղ հասավ|հասավ|գումարը տեղ հասավ
kk: келді|түсті|келіп түсті|тусти|келди|жетті|жетти|ақша жетті|акша жетти
ky: келди|түштү|келип түштү|жетти|акчаңыз жетти|акчаныз жетти|келип жетти
uz: keldi|tushdi|kelib tushdi|yetib bordi|етиб борди|pulingiz yetib bordi|пулингиз етиб борди|yetib keldi|етиб келди
tg: расид|омад|ворид шуд|пул расид|ба гиранда расид
mn: орлоо|ирлээ|орж ирлээ|хүрлээ|hurlee|хүлээн авагчид хүрлээ|huleen avagchid hurlee
ar: وصل|وصلت|وصلك|وصلتك|نزل|دخل|جات|جت|اجت|وصلو
he: הגיע|הגיעה|נכנסה|נכנס
fa: رسید|واریز شد|رسیده است|رسید به
ur: پہنچ گئی|پہنچ گئے|آ گئی|آ گئے|آگئے|آگئی|مل گئے
hi: आ गया|आ गई|आ गए|पहुंच गया|पहुँच गया
bn: এসেছে|এসে গেছে|পৌঁছেছে
id: sudah masuk|telah masuk|masuk|telah tiba|sudah sampai|telah diterima|sudah diterima|cair|sudah cair|sudah tiba|udah masuk|telah sampai
ms: telah masuk|sudah masuk|telah tiba|masuk|dah masuk|tiba|sudah sampai|telah sampai|sudah tiba|dah sampai
vi: đã về|đã đến|vừa về|về tài khoản|đã đến tài khoản|đã nhận được tiền|đã tới|đã đến tay|đã đến tài khoản người nhận
th: เข้าแล้ว|เข้าบัญชีแล้ว|มาถึงแล้ว
fil: dumating na|pumasok na|dumating|pumasok|nakarating|nakarating na|nasa account na|nakapasok na|kakapasok
zh-Hans: 到账|已到账|到帐|已入账
zh-Hant: 到帳|已到帳|已入帳|到賬|已到賬
ja: 届きました|入りました|着金しました
ko: 들어왔어요|들어왔습니다|도착했어요|도착했습니다
sw: imefika|imeingia|umefika|umeingia|zimefika|zimeingia|imewasili|zimewasili|imemfikia|zimemfikia|kimefika|yamefika
am: ደርሷል|ገብቷል|ደርሶታል|ደርሷታል|ደርሷቸዋል
so: ayaa soo gaaray|soo gaaray|soo gaartay|way soo gaartay|gaartay|gaadhay|soo gaadhay
ht: rive|antre
`);

exports.notice = lines(`
lo: ບັນລຸເປົ້າໝາຍ|ສົ່ງຄຳສັ່ງຊື້ແລ້ວ|ເພີ່ມຜູ້ຮັບໃໝ່|ປ່ຽນຄ່າທຳນຽມ|ໄດ້ຮັບໃບສະໝັກສິນເຊື່ອ
km: សម្រេចគោលដៅ|ការបញ្ជាទិញត្រូវបានផ្ញើ|អ្នកទទួលថ្មី|ការផ្លាស់ប្តូរថ្លៃសេវា|បានទទួលពាក្យសុំកម្ចី
my: ရည်မှန်းချက် ပြည့်မီ|အော်ဒါ ပို့ပြီး|လက်ခံသူအသစ်|ဝန်ဆောင်ခ ပြောင်းလဲ|ချေးငွေလျှောက်လွှာ လက်ခံရရှိ
mn: маргаан нээгдлээ|margaan neegdlee|гомдол бүртгэгдлээ|gomdol burtgegdlee|зорилгод хүрлээ|zorilgod hurlee|захиалга илгээгдлээ|zahialga ilgeegdlee|шинэ хүлээн авагч|shine huleen avagch|шимтгэлийн өөрчлөлт|shimtgeliin uurchlult|зээлийн хүсэлт хүлээн авлаа|zeeliin huselt huleen avlaa|таны хүсэлтийг хүлээн авлаа|tany huseltiig huleen avlaa|valyutyn hansh
ca: reclamació oberta|reclamació rebuda|disputa oberta|objectiu assolit|comanda enviada|devolució sol·licitada|nou beneficiari|beneficiari afegit|canvi de comissions|targeta de substitució|sol·licitud de préstec rebuda|targeta està en camí|tipus de canvi
is: mótmæli skráð|mótmæli móttekin|endurkrafa skráð|kvörtun móttekin|sparnaðarmarkmiði náð|markmiði náð|verðviðvörun|pöntun send|pöntunin er á leiðinni|beðið um endurgreiðslu|nýjum viðtakanda bætt við|nýr viðtakandi|föst millifærsla stofnuð|gjaldskrárbreyting|breyting á gjaldskrá|nýtt kort pantað|nýtt kort|lánsumsókn móttekin|umsókn móttekin|umsókn þín hefur borist|kortið þitt er á leiðinni|kortið er á leiðinni|kortið hefur verið sent|gengisviðvörun|staða kvörtunar|beiðni um peninga
sq: ankesë e hapur|ankesa u pranua|ankesa u regjistrua|kundërshtimi u regjistrua|mosmarrëveshje e hapur|kufiri ditor u ndryshua|kufiri u ndryshua|objektivi u arrit|objektivi i kursimit u arrit|paralajmërim buxheti|paralajmërim çmimi|porosia u dërgua|rimbursimi u kërkua|kërkesë për rimbursim|u shtua përfitues|përfitues i ri|u krijua urdhër i përhershëm|ndryshim i tarifave|ndryshim i komisioneve|kartë zëvendësuese|u porosit kartë|u mor kërkesa për kredi|kërkesa juaj u mor|morëm kërkesën tuaj|karta juaj është në rrugë|karta është në rrugë|karta juaj u dërgua|statusi i ankesës|kërkesë për para
hy: վեճը բացված է|վեճը գրանցված է|բողոքն ընդունված է|բողոքը գրանցված է|սահմանաչափը փոխվել է|նպատակը կատարված է|նպատակն իրագործված է|բյուջեի նախազգուշացում|գնի ծանուցում|պատվերն ուղարկված է|վերադարձը հայցված է|նոր ստացող|ավելացվել է նոր ստացող|մշտական հանձնարարականը ստեղծված է|սակագնի փոփոխություն|սակագների փոփոխություն|նոր քարտը պատվիրված է|վարկի հայտը ստացվել է|ձեր հայտը ստացվել է|ստացել ենք ձեր հայտը|քարտը ճանապարհին է|քարտն ուղարկվել է|փոխարժեքի ծանուցում|բողոքի կարգավիճակը|գումարի հարցում
ko: 이의 제기 접수|이의제기 접수|분쟁 접수|민원 접수|이의신청 접수|한도 변경|목표 달성|예산 초과|가격 알림|시세 알림|주문 발송|배송 시작|환불 요청|환불 신청|새 수취인 등록|수취인 등록|수취인 추가|자동이체 등록|자동이체 신청|수수료 변경|수수료 개정|카드 재발급|재발급 신청|대출 신청 접수|대출 신청이 접수|신청이 접수되었습니다|카드가 배송|카드 발송|환율 알림|민원 처리|송금 요청|서비스는 어떠셨나요
fil: binuksan ang dispute|natanggap ang dispute|natanggap ang reklamo|naitala ang dispute|binago ang daily limit|naabot ang savings goal|naabot ang goal|alerto sa badyet|alerto sa presyo|naipadala na ang order|hiniling ang refund|bagong tatanggap|bagong payee|naidagdag ang bagong tatanggap|na-set up ang standing order|pagbabago sa bayarin|kapalit na card|na-order ang bagong card|natanggap ang loan application|natanggap namin ang application|natanggap ang application mo|papunta na ang card|naipadala na ang card|update sa reklamo|hiling na pera
ms: pertikaian dibuka|pertikaian diterima|aduan diterima|pertikaian didaftarkan|sasaran simpanan dicapai|sasaran dicapai|amaran bajet|amaran harga|pesanan dihantar|pesanan dalam perjalanan|bayaran balik diminta|permintaan bayaran balik|penerima baharu|penerima baru|penerima ditambah|arahan tetap dibuat|perubahan caj|perubahan fi|kad gantian|kad baharu dipesan|permohonan pinjaman diterima|permohonan pembiayaan diterima|permohonan anda telah diterima|permohonan anda diterima|kad anda dalam perjalanan|kad telah dihantar|status aduan|permintaan wang
id: sanggahan dibuka|sanggahan diterima|sengketa dibuka|pengaduan diterima|keluhan diterima|target tabungan tercapai|target tercapai|peringatan anggaran|peringatan harga|pesanan dikirim|pesanan dalam perjalanan|pengembalian dana diminta|permintaan pengembalian dana|penerima baru|penerima ditambahkan|transfer berkala dibuat|transfer terjadwal dibuat|autodebet diaktifkan|perubahan biaya|penyesuaian biaya|kartu pengganti|kartu baru dipesan|pengajuan pinjaman diterima|pengajuan pinjaman anda diterima|pengajuan anda telah diterima|permohonan anda telah diterima|kartumu dalam perjalanan|kartu anda dalam perjalanan|kartu dalam pengiriman|kartu telah dikirim|peringatan kurs|status keluhan|permintaan uang
vi: đã mở khiếu nại|đã tiếp nhận khiếu nại|đã tiếp nhận tra soát|yêu cầu tra soát|đã thay đổi hạn mức|đạt mục tiêu tiết kiệm|đã đạt mục tiêu|cảnh báo ngân sách|cảnh báo giá|đơn hàng đã gửi|đơn hàng đang giao|đơn hàng đã được gửi|đã yêu cầu hoàn tiền|yêu cầu hoàn tiền|đã thêm người nhận|đã thêm người thụ hưởng|người nhận mới|đã tạo lệnh chuyển định kỳ|đã đăng ký chuyển tiền định kỳ|thay đổi biểu phí|điều chỉnh biểu phí|thay đổi phí|thẻ thay thế|đã đặt thẻ|đã nhận hồ sơ vay|đã nhận đơn vay|đã tiếp nhận hồ sơ|đã nhận hồ sơ|thẻ của bạn đang được giao|thẻ đang được giao|thẻ đã được gửi|thông báo tỷ giá|tình trạng khiếu nại|yêu cầu nhận tiền
th: เปิดเรื่องโต้แย้ง|รับเรื่องโต้แย้ง|คำร้องโต้แย้ง|รับเรื่องร้องเรียน|เปลี่ยนวงเงิน|ครบตามเป้าหมาย|ถึงเป้าหมายการออม|แจ้งเตือนงบประมาณ|แจ้งเตือนราคา|จัดส่งคำสั่งซื้อแล้ว|คำสั่งซื้อถูกจัดส่ง|ขอคืนเงินแล้ว|คำขอคืนเงิน|เพิ่มผู้รับใหม่|เพิ่มบัญชีผู้รับ|เพิ่มผู้รับโอน|ตั้งโอนเงินประจำแล้ว|ตั้งรายการโอนล่วงหน้า|เปลี่ยนค่าธรรมเนียม|ปรับค่าธรรมเนียม|เปลี่ยนแปลงค่าธรรมเนียม|สั่งบัตรใหม่|บัตรทดแทน|ได้รับใบสมัครสินเชื่อ|ได้รับคำขอสินเชื่อ|ได้รับใบสมัครของคุณ|บัตรของคุณกำลังจัดส่ง|กำลังจัดส่งบัตร|จัดส่งบัตรแล้ว|บัตรอยู่ระหว่างจัดส่ง|เรื่องร้องเรียน|คำขอรับเงิน|บริการของเราเป็นอย่างไร
si: ආරවුල විවෘත|පැමිණිල්ල ලියාපදිංචි|ආරවුල ලියාපදිංචි|සීමාව වෙනස් විය|ඉලක්කය සපුරා|අයවැය අනතුරු ඇඟවීම|මිල දැනුම්දීම|ඇණවුම යවා|ආපසු ගෙවීමක් ඉල්ලා|නව ප්‍රතිලාභියා|ප්‍රතිලාභියා එක් කළා|ස්ථාවර නියෝගය සකසා|ගාස්තු වෙනස්වීම|ගාස්තු වෙනස්|නව කාඩ්පතක් ඇණවුම්|ණය ඉල්ලුම්පත ලැබුණා|ඔබේ ඉල්ලුම්පත ලැබුණා|කාඩ්පත එවමින් පවතී|කාඩ්පත යවා ඇත|පැමිණිල්ලේ තත්ත්වය|මුදල් ඉල්ලීම
ta: புகார் பதிவு|தகராறு பதிவு|சர்ச்சை பதிவு|இலக்கு அடையப்பட்டது|ஆர்டர் அனுப்பப்பட்டது|புதிய பயனாளி|பயனாளி சேர்க்கப்பட்டார்|கட்டண மாற்றம்|கடன் விண்ணப்பம் பெறப்பட்டது|உங்கள் விண்ணப்பம் பெறப்பட்டது
bn: বিরোধ নথিভুক্ত|অভিযোগ গৃহীত|বিরোধ গৃহীত|অভিযোগ নথিভুক্ত|ডিসপিউট নথিভুক্ত|বিরোধ খোলা হয়েছে|সীমা পরিবর্তিত|সীমা পরিবর্তন|লক্ষ্য পূরণ|সঞ্চয়ের লক্ষ্য পূরণ|বাজেট সতর্কতা|মূল্য সতর্কতা|অর্ডার পাঠানো হয়েছে|রিফান্ডের অনুরোধ|নতুন প্রাপক|প্রাপক যোগ হয়েছে|নতুন বেনিফিশিয়ারি|অটো পেমেন্ট চালু হয়েছে|অটো পেমেন্ট চালু|ফি পরিবর্তন|চার্জ পরিবর্তন|নতুন কার্ডের অর্ডার|ঋণের আবেদন গৃহীত|ঋণের আবেদন পাওয়া গেছে|আপনার আবেদন গৃহীত|আপনার আবেদন পেয়েছি|কার্ড পথে আছে|কার্ড পাঠানো হয়েছে|অভিযোগের অবস্থা|টাকার অনুরোধ
ne: विवाद दर्ता|उजुरी दर्ता|विवाद प्राप्त|सीमा परिवर्तन|बचत लक्ष्य पूरा भयो|लक्ष्य पूरा भयो|बजेट सूचना|मूल्य सूचना|अर्डर पठाइयो|फिर्ता अनुरोध|नयाँ प्राप्तकर्ता|प्राप्तकर्ता थपियो|स्थायी आदेश बनाइयो|शुल्क परिवर्तन|नयाँ कार्ड अर्डर|ऋण आवेदन प्राप्त|तपाईंको आवेदन प्राप्त|कार्ड बाटोमा छ|कार्ड पठाइयो|गुनासोको अवस्था|पैसाको अनुरोध
mr: वाद नोंदवला|तक्रार नोंदवली|विवाद नोंदवला|नवीन लाभार्थी|लाभार्थी जोडला|शुल्कात बदल|ऑर्डर पाठवली|कर्ज अर्ज प्राप्त|तुमचा अर्ज प्राप्त|कार्ड पाठवले आहे
hi: विवाद दर्ज|शिकायत दर्ज|विवाद प्राप्त|विवाद खोला गया|सीमा बदली गई|सीमा बदल दी गई|बचत लक्ष्य पूरा|लक्ष्य पूरा हुआ|बजट अलर्ट|मूल्य अलर्ट|ऑर्डर भेजा गया|रिफंड का अनुरोध|नया लाभार्थी|लाभार्थी जोड़ा गया|ऑटोपे सेट किया गया|ऑटोपे चालू|शुल्क में बदलाव|शुल्क परिवर्तन|नया कार्ड ऑर्डर|नए कार्ड का अनुरोध|ऋण आवेदन प्राप्त|लोन आवेदन प्राप्त|आपका आवेदन प्राप्त|आवेदन प्राप्त हो गया|आवेदन प्राप्त हुआ|कार्ड रास्ते में है|कार्ड भेज दिया गया|कार्ड भेजा गया|शिकायत की स्थिति|पैसे का अनुरोध|बजट पार
ur: تنازع درج|تنازعہ درج|شکایت درج|اعتراض درج|تنازعہ موصول|روزانہ حد تبدیل|حد تبدیل|بچت کا ہدف مکمل|ہدف مکمل|بجٹ الرٹ|قیمت الرٹ|آرڈر بھیج دیا گیا|رقم واپسی کی درخواست|نیا وصول کنندہ|وصول کنندہ شامل|مستقل ہدایت بن گئی|مستقل ہدایت|فیس میں تبدیلی|متبادل کارڈ|قرض کی درخواست موصول|درخواست موصول ہو گئی|آپ کی درخواست موصول|کارڈ راستے میں ہے|کارڈ بھیج دیا گیا|شکایت کی صورتحال|رقم کی درخواست
fa: اعتراض ثبت شد|اعتراض شما ثبت شد|شکایت ثبت شد|اعتراض دریافت شد|سقف روزانه تغییر کرد|سقف تغییر کرد|هدف محقق شد|هدف پس‌انداز محقق شد|هشدار بودجه|هشدار قیمت|سفارش ارسال شد|درخواست بازگشت وجه|گیرنده جدید اضافه شد|گیرنده جدید|دستور پرداخت ایجاد شد|تغییر کارمزد|تغییر کارمزدها|کارت جایگزین|کارت جدید سفارش|درخواست وام دریافت شد|درخواست وام شما دریافت شد|درخواست شما دریافت شد|درخواست شما ثبت شد|کارت شما در راه است|کارت شما ارسال شد|وضعیت شکایت|درخواست پول
he: נפתח בירור|נפתחה מחלוקת|הכחשת עסקה|בירור עסקה נפתח|ערעור התקבל|הדיווח התקבל|מסגרת כרטיס חדשה|המגבלה היומית שונתה|המגבלה שונתה|המסגרת עודכנה|היעד הושג|יעד החיסכון הושג|התראת תקציב|התראת מחיר|ההזמנה נשלחה|ההזמנה בדרך|התבקש החזר|בקשה להחזר|נוסף מוטב חדש|מוטב חדש|הוראת קבע הוקמה|הוראת קבע נפתחה|שינוי עמלות|שינוי בעמלות|עדכון עמלות|כרטיס חלופי|הוזמן כרטיס|בקשת הלוואה התקבלה|בקשת ההלוואה התקבלה|בקשתך להלוואה התקבלה|קיבלנו את בקשתך|הכרטיס שלך בדרך|הכרטיס בדרך|הכרטיס נשלח|עדכון על התלונה|בקשת כסף|איך היינו
az: mübahisə açıldı|etiraz qeydə alındı|şikayət qeydə alındı|etiraz qəbul edildi|şikayətiniz qəbul edildi|hədəfə çatıldı|hədəfinə çatıldı|büdcə xəbərdarlığı|qiymət xəbərdarlığı|sifariş göndərildi|sifarişiniz yoldadır|geri ödəniş tələb edildi|geri qaytarma tələbi|yeni alıcı əlavə edildi|yeni alıcı|daimi ödəniş yaradıldı|avtomatik ödəniş yaradıldı|tarif dəyişikliyi|tariflər dəyişir|yeni kart sifariş edildi|kredit müraciəti qəbul edildi|müraciətiniz qəbul edildi|kartınız yoldadır|məzənnə bildirişi|şikayətinizin vəziyyəti|pul sorğusu|xidmətimizi qiymətləndirin
tr: itiraz açıldı|itirazınız alındı|itiraz alındı|itiraz kaydı oluşturuldu|harcama itirazı|itirazınız kaydedildi|hedefe ulaşıldı|hedefine ulaşıldı|birikim hedefine ulaşıldı|bütçe uyarısı|fiyat alarmı|sipariş gönderildi|siparişiniz yola çıktı|siparişiniz kargoya verildi|iade talep edildi|iade talebi|yeni alıcı eklendi|alıcı eklendi|yeni alıcı|ödeme talimatı oluşturuldu|düzenli ödeme talimatı oluşturuldu|otomatik ödeme talimatı oluşturuldu|ücret değişikliği|ücret değişikliği hakkında|yeni kart siparişi|yedek kart|yeni kart talebi|kredi başvurusu alındı|kredi başvurunuz alındı|başvurunuz alındı|başvurunuz alınmıştır|kartınız yolda|kartınız gönderildi|kartınız kargoya verildi|itirazınızın durumu|para isteği|bizi değerlendirin
uz: nizo ochildi|низо очилди|shikoyat qabul qilindi|шикоят қабул қилинди|e'tiroz qabul qilindi|etiroz qabul qilindi|эътироз қабул қилинди|murojaatingiz qabul qilindi|мурожаатингиз қабул қилинди|maqsadga erishildi|мақсадга эришилди|buyurtma jo'natildi|buyurtma jonatildi|буюртма жўнатилди|qaytarish so'raldi|qaytarish soraldi|қайтариш сўралди|yangi oluvchi qo'shildi|yangi oluvchi qoshildi|янги олувчи қўшилди|yangi oluvchi|янги олувчи|avtoto'lov ulandi|avtotolov ulandi|автотўлов уланди|avtoto'lov yoqildi|avtotolov yoqildi|автотўлов ёқилди|tarif o'zgardi|tarif ozgardi|тариф ўзгарди|tariflar o'zgardi|tariflar ozgardi|тарифлар ўзгарди|yangi karta buyurtma qilindi|янги карта буюртма қилинди|kredit uchun ariza qabul qilindi|кредит учун ариза қабул қилинди|kreditga ariza qabul qilindi|кредитга ариза қабул қилинди|arizangiz qabul qilindi|аризангиз қабул қилинди|kartangiz yo'lda|kartangiz yolda|картангиз йўлда|валюта курси|pul so'rovi|pul sorovi|пул сўрови
ky: талаш ачылды|арыз кабыл алынды|даттануу катталды|максатка жетти|буйрутма жөнөтүлдү|буйрутма жонотулду|кайтаруу суралды|жаңы алуучу кошулду|жаны алуучу кошулду|жаңы алуучу|жаны алуучу|автотөлөм кошулду|автотолом кошулду|тариф өзгөрдү|тариф озгорду|тарифтер өзгөрдү|тарифтер озгорду|насыяга өтүнмө кабыл алынды|насыяга отунмо кабыл алынды|кредитке арыз кабыл алынды|картаңыз жолдо|картаныз жолдо
kk: дау ашылды|шағым тіркелді|шагым тиркелди|шағымыңыз қабылданды|шагымыныз кабылданды|шағым қабылданды|шагым кабылданды|мақсатына жетті|максатына жетти|мақсатқа жетті|максатка жетти|бюджет туралы ескерту|баға ескертуі|бага ескертуи|тапсырыс жіберілді|тапсырыс жиберилди|тапсырыс жолда|қайтару сұралды|кайтару суралды|жаңа алушы қосылды|жана алушы косылды|жаңа алушы|жана алушы|автотөлем қосылды|автотолем косылды|тариф өзгерді|тариф озгерди|тарифтер өзгерді|тарифтер озгерди|жаңа карта тапсырыс берілді|жана карта тапсырыс берилди|жаңа картаға тапсырыс|жана картага тапсырыс|несиеге өтініш қабылданды|несиеге отиниш кабылданды|кредитке өтініш қабылданды|кредитке отиниш кабылданды|өтінішіңіз қабылданды|отинишиниз кабылданды|картаңыз жолда|картаныз жолда|валюта багамы|шағым мәртебесі|шагым мартебеси|ақша сұрау|акша сурау
be: спрэчка адкрыта|прэтэнзія прынята|мэта дасягнута|заказ адпраўлены|запыт на вяртанне|дададзены новы атрымальнік|новы атрымальнік|змяненне тарыфаў|перавыпуск карты|заяўка на крэдыт прынята|картка ў дарозе|запыт грошай
uk: спір відкрито|spir vidkryto|спір зареєстровано|spir zareyestrovano|претензію прийнято|pretenziyu pryynyato|претензію зареєстровано|pretenziyu zareyestrovano|звернення прийнято|zvernennya pryynyato|ціль досягнута|tsil dosyahnuta|ціль накопичення досягнута|tsil nakopychennya dosyahnuta|попередження про бюджет|poperedzhennya pro byudzhet|цінове сповіщення|tsinove spovishchennya|замовлення відправлено|zamovlennya vidpravleno|замовлення в дорозі|zamovlennya v dorozi|запит на повернення|zapyt na povernennya|заявка на повернення|zayavka na povernennya|додано нового отримувача|dodano novoho otrymuvacha|новий отримувач|novyy otrymuvach|автоплатіж підключено|avtoplatizh pidklyucheno|автоплатіж налаштовано|avtoplatizh nalashtovano|зміна тарифів|zmina taryfiv|зміна комісії|zmina komisiyi|перевипуск картки|perevypusk kartky|замовлено нову картку|zamovleno novu kartku|заявку на кредит прийнято|zayavku na kredyt pryynyato|заявка на кредит прийнята|zayavka na kredyt pryynyata|отримали вашу заявку|otrymaly vashu zayavku|вашу заявку прийнято|vashu zayavku pryynyato|картка в дорозі|kartka v dorozi|картку відправлено|kartku vidpravleno|сповіщення про курс|spovishchennya pro kurs|kurs valyut|статус претензії|status pretenziyi|запит грошей|zapyt hroshey
et: vaidlustus avatud|vaidlustus vastu võetud|vaidlustus registreeritud|kaebus vastu võetud|pretensioon vastu võetud|eesmärk saavutatud|säästueesmärk saavutatud|eelarve hoiatus|hinnahoiatus|tellimus saadetud|tellimus on teel|tagasimakse taotletud|tagasimakse taotlus|uus saaja lisatud|uus saaja|püsikorraldus loodud|hinnakirja muudatus|hinnakiri muutub|uus kaart tellitud|asenduskaart|laenutaotlus vastu võetud|laenutaotlus on vastu võetud|taotlus vastu võetud|saime sinu taotluse|saime teie taotluse|kaart on teel|kaart on saadetud|valuutakursi teavitus|pretensiooni seis|rahapalve
lv: atvērta pretenzija|pretenzija saņemta|saņemta pretenzija|pretenzija reģistrēta|strīds atvērts|mērķis sasniegts|uzkrājuma mērķis sasniegts|budžeta brīdinājums|cenas brīdinājums|pasūtījums nosūtīts|pasūtījums ir ceļā|pieprasīta atmaksa|atmaksas pieprasījums|pievienots jauns saņēmējs|jauns saņēmējs|izveidots regulārais maksājums|maksas izmaiņas|cenrāža izmaiņas|pasūtīta jauna karte|aizvietojošā karte|aizdevuma pieteikums saņemts|pieteikums saņemts|esam saņēmuši jūsu pieteikumu|karte ir ceļā|karte ir nosūtīta|valūtas kursa brīdinājums|pretenzijas statuss|naudas pieprasījums
lt: gauta pretenzija|pretenzija gauta|pretenzija užregistruota|užregistruota pretenzija|atidarytas ginčas|ginčas pradėtas|tikslas pasiektas|taupymo tikslas pasiektas|biudžeto įspėjimas|kainos įspėjimas|užsakymas išsiųstas|užsakymas pakeliui|paprašyta grąžinti pinigus|prašymas grąžinti pinigus|pridėtas naujas gavėjas|naujas gavėjas|sukurtas periodinis mokėjimas|įkainių pasikeitimas|keičiasi įkainiai|įkainių pakeitimai|užsakyta nauja kortelė|pakaitinė kortelė|paskolos paraiška gauta|gavome jūsų paraišką|gavome paraišką|paraiška gauta|kortelė jau pakeliui|kortelė pakeliui|kortelė išsiųsta|valiutos kurso įspėjimas|pretenzijos būsena|pinigų prašymas
mk: отворена рекламација|otvorena reklamacija|примена рекламација|primena reklamacija|рекламацијата е примена|reklamacijata e primena|целта е постигната|celta e postignata|нарачката е испратена|narackata e ispratena|барање за поврат|baranje za povrat|додаден нов примач|dodaden nov primac|нов примач|nov primac|креиран траен налог|kreiran traen nalog|траен налог е креиран|traen nalog e kreiran|промена на провизиите|promena na proviziite|промена на надоместоците|promena na nadomestocite|заменска картичка|zamenska karticka|нарачана нова картичка|naracana nova karticka|примено барање за кредит|primeno baranje za kredit|го примивме вашето барање|go primivme vaseto baranje|картичката е на пат|kartickata e na pat|вашата картичка е на пат|vasata karticka e na pat|известување за курсот|izvestuvanje za kursot|барање за пари|baranje za pari
sl: odprta reklamacija|reklamacija prejeta|prejeta reklamacija|reklamacija odprta|cilj dosežen|varčevalni cilj dosežen|opozorilo o proračunu|cenovni alarm|naročilo poslano|naročilo je na poti|zahtevano vračilo|zahtevek za vračilo|dodan nov prejemnik|nov prejemnik|trajni nalog odprt|trajnik odprt|trajnik ustvarjen|sprememba nadomestil|sprememba cenika|nadomestna kartica|naročena nova kartica|vloga za posojilo prejeta|vloga za kredit prejeta|prejeli smo vašo vlogo|kartica je na poti|kartica je bila poslana|obvestilo o tečaju|stanje reklamacije|zahtevek za denar
cnr: otvorena reklamacija|zaprimljena reklamacija|reklamacija zaprimljena|reklamacija primljena|primljena reklamacija|reklamacija otvorena|cilj ostvaren|cilj štednje ostvaren|upozorenje o proračunu|upozorenje o budžetu|cjenovni alarm|cenovni alarm|narudžba poslana|porudžbina poslata|narudžba je na putu|zatražen povrat|zatražen povraćaj|zahtjev za povrat|zahtev za povraćaj|dodan novi primatelj|dodat novi primalac|novi primatelj|novi primalac|trajni nalog otvoren|trajni nalog kreiran|promjena naknada|promena naknada|izmjena naknada|zamjenska kartica|zamenska kartica|naručena nova kartica|nova kartica je naručena|zaprimljen zahtjev za kredit|primljen zahtev za kredit|zaprimili smo vaš zahtjev|primili smo vaš zahtjev|primili smo vaš zahtev|kartica je na putu|kartica je poslana|kartica je poslata|obavijest o tečaju|obaveštenje o kursu|status reklamacije|zahtjev za novac|zahtev za novac
sr: otvorena reklamacija|отворена рекламација|zaprimljena reklamacija|запримљена рекламација|reklamacija zaprimljena|рекламација запримљена|reklamacija primljena|рекламација примљена|primljena reklamacija|примљена рекламација|reklamacija otvorena|рекламација отворена|cilj ostvaren|циљ остварен|cilj štednje ostvaren|циљ штедње остварен|upozorenje o proračunu|упозорење о прорачуну|upozorenje o budžetu|упозорење о буџету|cjenovni alarm|цјеновни аларм|cenovni alarm|ценовни аларм|narudžba poslana|наруџба послана|porudžbina poslata|поруџбина послата|narudžba je na putu|наруџба је на путу|zatražen povrat|затражен поврат|zatražen povraćaj|затражен повраћај|zahtjev za povrat|захтјев за поврат|zahtev za povraćaj|захтев за повраћај|dodan novi primatelj|додан нови приматељ|dodat novi primalac|додат нови прималац|novi primatelj|нови приматељ|novi primalac|нови прималац|trajni nalog otvoren|трајни налог отворен|trajni nalog kreiran|трајни налог креиран|promjena naknada|промјена накнада|promena naknada|промена накнада|izmjena naknada|измјена накнада|zamjenska kartica|замјенска картица|zamenska kartica|заменска картица|naručena nova kartica|наручена нова картица|nova kartica je naručena|нова картица је наручена|zaprimljen zahtjev za kredit|запримљен захтјев за кредит|primljen zahtev za kredit|примљен захтев за кредит|zaprimili smo vaš zahtjev|запримили смо ваш захтјев|primili smo vaš zahtjev|примили смо ваш захтјев|primili smo vaš zahtev|примили смо ваш захтев|kartica je na putu|картица је на путу|kartica je poslana|картица је послана|kartica je poslata|картица је послата|obavijest o tečaju|обавијест о течају|obaveštenje o kursu|обавештење о курсу|status reklamacije|статус рекламације|zahtjev za novac|захтјев за новац|zahtev za novac|захтев за новац
bs: otvorena reklamacija|zaprimljena reklamacija|reklamacija zaprimljena|reklamacija primljena|primljena reklamacija|reklamacija otvorena|cilj ostvaren|cilj štednje ostvaren|upozorenje o proračunu|upozorenje o budžetu|cjenovni alarm|cenovni alarm|narudžba poslana|porudžbina poslata|narudžba je na putu|zatražen povrat|zatražen povraćaj|zahtjev za povrat|zahtev za povraćaj|dodan novi primatelj|dodat novi primalac|novi primatelj|novi primalac|trajni nalog otvoren|trajni nalog kreiran|promjena naknada|promena naknada|izmjena naknada|zamjenska kartica|zamenska kartica|naručena nova kartica|nova kartica je naručena|zaprimljen zahtjev za kredit|primljen zahtev za kredit|zaprimili smo vaš zahtjev|primili smo vaš zahtjev|primili smo vaš zahtev|kartica je na putu|kartica je poslana|kartica je poslata|obavijest o tečaju|obaveštenje o kursu|status reklamacije|zahtjev za novac|zahtev za novac
hr: otvorena reklamacija|zaprimljena reklamacija|reklamacija zaprimljena|reklamacija primljena|primljena reklamacija|reklamacija otvorena|cilj ostvaren|cilj štednje ostvaren|upozorenje o proračunu|upozorenje o budžetu|cjenovni alarm|cenovni alarm|narudžba poslana|porudžbina poslata|narudžba je na putu|zatražen povrat|zatražen povraćaj|zahtjev za povrat|zahtev za povraćaj|dodan novi primatelj|dodat novi primalac|novi primatelj|novi primalac|trajni nalog otvoren|trajni nalog kreiran|promjena naknada|promena naknada|izmjena naknada|zamjenska kartica|zamenska kartica|naručena nova kartica|nova kartica je naručena|zaprimljen zahtjev za kredit|primljen zahtev za kredit|zaprimili smo vaš zahtjev|primili smo vaš zahtjev|primili smo vaš zahtev|kartica je na putu|kartica je poslana|kartica je poslata|obavijest o tečaju|obaveštenje o kursu|status reklamacije|zahtjev za novac|zahtev za novac
el: άνοιγμα αμφισβήτησης|αμφισβήτηση καταχωρήθηκε|η αμφισβήτησή σας|αμφισβήτηση συναλλαγής|ο στόχος επιτεύχθηκε|στόχος αποταμίευσης επιτεύχθηκε|ειδοποίηση προϋπολογισμού|ειδοποίηση τιμής|η παραγγελία στάλθηκε|η παραγγελία σας στάλθηκε|αίτημα επιστροφής χρημάτων|αίτημα επιστροφής|προστέθηκε νέος δικαιούχος|νέος δικαιούχος|δημιουργήθηκε πάγια εντολή|πάγια εντολή δημιουργήθηκε|αλλαγή χρεώσεων|αλλαγή προμηθειών|αλλαγή τιμολογίου|παραγγελία νέας κάρτας|κάρτα αντικατάστασης|ελήφθη η αίτηση δανείου|λάβαμε την αίτησή σας|λάβαμε το αίτημά σας|κάρτα σας είναι καθ' οδόν|κάρτα σας είναι στο δρόμο|κάρτα σας στάλθηκε|κάρτα σας απεστάλη|ειδοποίηση ισοτιμίας|εξέλιξη της αμφισβήτησης|αίτημα χρημάτων|πώς τα πήγαμε
bg: открито оспорване|otkrito osporvane|получено оспорване|polucheno osporvane|оспорването е прието|osporvaneto e prieto|рекламация е приета|reklamatsiya e prieta|приета рекламация|prieta reklamatsiya|открита рекламация|otkrita reklamatsiya|целта е постигната|tselta e postignata|целта за спестяване е постигната|tselta za spestyavane e postignata|предупреждение за бюджет|preduprezhdenie za byudzhet|ценова аларма|tsenova alarma|поръчката е изпратена|porachkata e izpratena|поръчката е на път|porachkata e na pat|заявено възстановяване|zayaveno vazstanovyavane|искане за възстановяване|iskane za vazstanovyavane|добавен нов получател|dobaven nov poluchatel|нов получател|nov poluchatel|добавен получател|dobaven poluchatel|създадено периодично нареждане|sazdadeno periodichno narezhdane|създаден периодичен превод|sazdaden periodichen prevod|промяна на таксите|promyana na taksite|промяна на тарифата|promyana na tarifata|поръчана нова карта|porachana nova karta|нова карта е поръчана|nova karta e porachana|получена молба за кредит|poluchena molba za kredit|получихме вашата молба|poluchihme vashata molba|получихме молбата|poluchihme molbata|molbata vi za kredit|картата ви е на път|kartata vi e na pat|картата е на път|kartata e na pat|картата ви е изпратена|kartata vi e izpratena|valuten kurs|статус на рекламацията|status na reklamatsiyata|искане за пари|iskane za pari|как се справихме|kak se spravihme
ro: contestație deschisă|contestație primită|contestație înregistrată|reclamație deschisă|reclamație înregistrată|dispută deschisă|obiectiv atins|obiectiv de economisire atins|alertă de buget|alertă de preț|alertă de curs|comandă expediată|comanda a fost expediată|comanda este pe drum|rambursare solicitată|cerere de rambursare|beneficiar nou adăugat|beneficiar adăugat|beneficiar nou|ordin de plată programat creat|ordin programat creat|modificare comisioane|modificarea comisioanelor|card de înlocuire|card nou comandat|cerere de credit primită|cererea de credit a fost primită|am primit cererea|am primit solicitarea|cardul tău este pe drum|cardul a fost expediat|cardul a fost trimis|stadiul reclamației|cerere de bani|cum ți s-a părut
hu: reklamáció megnyitva|reklamáció beérkezett|reklamáció rögzítve|panasz rögzítve|panaszát rögzítettük|cél elérve|megtakarítási cél elérve|költségkeret figyelmeztetés|árfolyamriasztás|rendelés elküldve|rendelés feladva|rendelése úton van|visszatérítés kérve|visszatérítési kérelem|kedvezményezett hozzáadva|új kedvezményezett|állandó megbízás létrehozva|díjváltozás|díjmódosítás|pótkártya|új kártya megrendelve|hiteligénylés beérkezett|hiteligénylése beérkezett|kölcsönigénylés beérkezett|megkaptuk hiteligénylését|megkaptuk az igénylését|igénylését megkaptuk|kártyája úton van|kártyáját elküldtük|kártyája postázva|árfolyamfigyelő|reklamáció állapota|pénzkérés|mennyire volt elégedett
sk: reklamácia prijatá|reklamácia podaná|reklamácia zaevidovaná|reklamácia otvorená|prijali sme reklamáciu|cieľ splnený|cieľ sporenia splnený|upozornenie na rozpočet|cenové upozornenie|objednávka odoslaná|objednávka je na ceste|žiadosť o vrátenie peňazí|žiadosť o vrátenie|pridaný nový príjemca|nový príjemca|trvalý príkaz zriadený|trvalý príkaz vytvorený|zmena poplatkov|zmena sadzobníka|náhradná karta|objednaná nová karta|žiadosť o úver prijatá|žiadosť o pôžičku prijatá|prijali sme vašu žiadosť|karta je na ceste|karta bola odoslaná|upozornenie na kurz|stav reklamácie|žiadosť o peniaze|ako ste boli spokojní
cs: reklamace přijata|reklamace podána|reklamace zaevidována|reklamace otevřena|přijali jsme reklamaci|cíl splněn|cíl spoření splněn|upozornění na rozpočet|cenové upozornění|kurzové upozornění|objednávka odeslána|objednávka je na cestě|žádost o vrácení peněz|žádost o vrácení|přidán nový příjemce|nový příjemce|trvalý příkaz zřízen|trvalý příkaz založen|trvalý příkaz vytvořen|změna poplatků|změna sazebníku|náhradní karta|objednána nová karta|žádost o půjčku přijata|žádost o úvěr přijata|přijali jsme vaši žádost|obdrželi jsme vaši žádost|karta je na cestě|karta byla odeslána|upozornění na kurz|stav reklamace|žádost o peníze|jak jste byli spokojeni
pl: reklamacja przyjęta|reklamacja złożona|reklamacja otrzymana|reklamacja zarejestrowana|reklamacja w toku|reklamację przyjęto|przyjęliśmy reklamację|cel osiągnięty|cel oszczędnościowy osiągnięty|alert budżetowy|alert cenowy|alert kursowy|zamówienie wysłane|zamówienie w drodze|wniosek o zwrot|dodano nowego odbiorcę|nowy odbiorca|dodano odbiorcę|utworzono zlecenie stałe|zlecenie stałe utworzone|zmiana opłat|zmiana tabeli opłat|zmiana cennika|kartę zastępczą|karta zastępcza|zamówiono nową kartę|zamówiono kartę|wniosek o kredyt przyjęty|wniosek o pożyczkę przyjęty|otrzymaliśmy twój wniosek|otrzymaliśmy wniosek|wniosek został przyjęty|karta jest w drodze|karta została wysłana|alert kursu walut|status reklamacji|prośba o pieniądze|oceń naszą obsługę
fi: reklamaatio avattu|reklamaatio vastaanotettu|reklamaatiosi|kiistäminen vastaanotettu|laskusi on valmis|lasku on valmis|laskusi on saapunut|säästötavoite saavutettu|tavoite saavutettu|budjettivaroitus|kurssihälytys|hintahälytys|tilaus lähetetty|tilaus on matkalla|hyvitystä pyydetty|palautusta pyydetty|saaja lisätty|uusi saaja|toistuvaismaksu luotu|toistuva maksu luotu|hinnastomuutos|hinnasto muuttuu|uusi kortti tilattu|kortti tilattu|korvaava kortti|lainahakemus vastaanotettu|lainahakemuksesi on vastaanotettu|hakemus vastaanotettu|hakemuksesi on vastaanotettu|korttisi on matkalla|kortti on matkalla|kortti on lähetetty|valuuttakurssihälytys|reklamaatiosi etenee|rahapyyntö|miten onnistuimme
da: indsigelse oprettet|indsigelse modtaget|indsigelse registreret|reklamation oprettet|reklamation modtaget|faktura er klar|regning er klar|opgørelse er klar|opsparingsmål nået|mål nået|budgetadvarsel|kursalarm|prisalarm|ordre afsendt|ordre på vej|tilbagebetaling anmodet|refusion anmodet|modtager tilføjet|ny modtager|fast overførsel oprettet|gebyrændring|ændring af gebyrer|ændrede gebyrer|erstatningskort|nyt kort bestilt|kort bestilt|låneansøgning modtaget|ansøgning modtaget|modtaget din ansøgning|modtaget din låneansøgning|dit kort er på vej|kortet er på vej|kort er sendt|valutakursalarm|nyt om din indsigelse|anmodning om penge|hvor tilfreds er du
nb: reklamasjon opprettet|reklamasjon mottatt|reklamasjon registrert|tvist opprettet|faktura er klar|fakturaen er klar|fakturaen din er klar|ny faktura er klar|sparemål nådd|mål nådd|budsjettvarsel|kursvarsel|prisvarsel|bestilling sendt|bestilling på vei|tilbakebetaling forespurt|refusjon forespurt|mottaker lagt til|ny mottaker|fast overføring opprettet|gebyrendring|endring i gebyrer|endrede gebyrer|erstatningskort|nytt kort bestilt|kort bestilt|lånesøknad mottatt|søknad mottatt|mottatt søknaden din|mottatt lånesøknaden|kortet ditt er på vei|kortet er på vei|kortet er sendt|kort er på vei|valutakursvarsel|oppdatering om reklamasjonen|forespørsel om penger|hvor fornøyd er du
sv: reklamation öppnad|reklamation mottagen|reklamation registrerad|ärende öppnat|faktura är klar|fakturan är klar|faktura är tillgänglig|ny faktura finns|din faktura har kommit|sparmål uppnått|mål uppnått|budgetvarning|kurslarm|prislarm|beställning skickad|beställning på väg|återbetalning begärd|mottagare tillagd|ny mottagare|stående överföring skapad|avgiftsändring|ändrade avgifter|ändring av avgifter|ersättningskort|nytt kort beställt|kort beställt|låneansökan mottagen|låneansökan har mottagits|mottagit din ansökan|mottagit din låneansökan|ansökan mottagen|kort är på väg|kort har skickats|kortet är på väg|valutakurslarm|uppdatering om din reklamation|begäran om pengar|hur nöjd är du
nl: betwisting geopend|betwisting ontvangen|klacht ontvangen|klacht geopend|geschil geopend|geschil ontvangen|factuur staat klaar|rekening staat klaar|overzicht staat klaar|factuur is klaar|spaardoel bereikt|doel bereikt|budgetwaarschuwing|budgetmelding|koersalarm|prijsalarm|bestelling verzonden|bestelling onderweg|terugbetaling aangevraagd|begunstigde toegevoegd|nieuwe begunstigde|periodieke overboeking ingesteld|automatische overboeking ingesteld|tariefwijziging|tarieven wijzigen|vervangende pas|nieuwe pas besteld|pas besteld|leenaanvraag ontvangen|kredietaanvraag ontvangen|aanvraag ontvangen|je aanvraag ontvangen|uw aanvraag ontvangen|pas is onderweg|kaart is onderweg|pas is verstuurd|wisselkoersalarm|update over je klacht|geldverzoek|hoe hebben we het gedaan
it: contestazione aperta|contestazione ricevuta|contestazione registrata|contestazione in corso|reclamo aperto|reclamo ricevuto|disputa aperta|estratto conto è pronto|estratto conto è disponibile|fattura è pronta|bolletta è pronta|obiettivo raggiunto|obiettivo di risparmio raggiunto|avviso budget|avviso di prezzo|allerta prezzo|ordine spedito|ordine in arrivo|rimborso richiesto|richiesta di rimborso|beneficiario aggiunto|nuovo beneficiario|bonifico ricorrente creato|bonifico periodico creato|variazione delle commissioni|modifica delle commissioni|variazione dei costi|carta sostitutiva|nuova carta ordinata|nuova carta richiesta|richiesta di prestito ricevuta|richiesta di finanziamento ricevuta|abbiamo ricevuto la tua richiesta|abbiamo ricevuto la sua richiesta|carta è in arrivo|carta è stata spedita|aggiornamento sul reclamo|richiesta di denaro|come ti sei trovato
pt: contestação aberta|contestação recebida|contestação registrada|contestação registada|contestação em análise|reclamação aberta|reclamação recebida|reclamação registada|disputa aberta|extrato está disponível|fatura está disponível|fatura está fechada|fatura fechou|extrato está pronto|meta atingida|meta de economia atingida|objetivo atingido|objetivo de poupança atingido|alerta de orçamento|alerta de preço|alerta de cotação|pedido enviado|encomenda enviada|pedido a caminho|reembolso solicitado|pedido de reembolso|solicitação de reembolso|favorecido adicionado|novo favorecido|beneficiário adicionado|novo beneficiário|ordem permanente criada|débito automático cadastrado|mudança de tarifa|alteração de comissões|alteração de tarifas|segunda via do cartão|cartão de substituição|novo cartão solicitado|cartão pedido|pedido de empréstimo recebido|pedido de crédito recebido|recebemos seu pedido|recebemos sua solicitação|recebemos o seu pedido|cartão está a caminho|cartão foi enviado|cartão já foi enviado|alerta de câmbio|andamento da contestação|ponto de situação da reclamação|pedido de dinheiro
fr: contestation ouverte|contestation reçue|contestation enregistrée|contestation en cours|contestation clôturée|litige ouvert|réclamation ouverte|réclamation reçue|réclamation enregistrée|relevé est disponible|relevé est prêt|facture est disponible|facture est prête|objectif atteint|objectif d'épargne atteint|alerte budget|alerte de budget|alerte de cours|alerte de prix|commande expédiée|commande envoyée|commande en route|remboursement demandé|demande de remboursement|bénéficiaire ajouté|nouveau bénéficiaire|virement permanent créé|virement permanent mis en place|changement de tarif|modification des tarifs|évolution des tarifs|carte de remplacement|nouvelle carte commandée|carte commandée|demande de prêt reçue|demande de crédit reçue|demande a bien été reçue|carte est en route|carte a été expédiée|carte a été envoyée|votre avis nous intéresse|demande d'argent
de: reklamation eröffnet|reklamation eingegangen|reklamation erhalten|reklamation erfasst|umsatzreklamation|reklamation abgeschlossen|widerspruch eingegangen|rechnung ist da|abrechnung ist da|rechnung ist fertig|abrechnung ist fertig|sparziel erreicht|ziel erreicht|budgetwarnung|budgetalarm|kursalarm|preisalarm|bestellung versandt|bestellung verschickt|bestellung ist unterwegs|erstattung beantragt|rückerstattung beantragt|empfänger angelegt|empfänger hinzugefügt|neuer empfänger|dauerauftrag eingerichtet|dauerauftrag angelegt|dauerauftrag gelöscht|gebührenänderung|änderung der gebühren|preisänderung|ersatzkarte|neue karte bestellt|karte wurde bestellt|kreditantrag eingegangen|antrag eingegangen|ihren kreditantrag erhalten|ihren antrag erhalten|karte ist unterwegs|karte wurde versandt|karte wurde verschickt|karte ist auf dem weg|wechselkurs-alarm|wechselkursalarm|geldanfrage
zh-Hant: 帐单已出|賬單已備妥|結單已備妥|月結單已備妥|電子結單已備妥|帳單已產生|帳單已寄出|爭議已受理|爭議已提交|拒付申請|否認交易|申訴已受理|投訴已受理|限額已變更|額度已調整|目標已達成|達成目標|預算提醒|超出預算|價格提醒|到價通知|訂單已出貨|已出貨|退款申請|已新增收款人|新增收款人|新增約定帳號|定期轉帳已設定|自動轉帳已設定|費率調整|手續費調整|收費調整|補卡申請|換卡申請|新卡已寄出|貸款申請已受理|貸款申請已收到|申請已受理|您的申請已收到|卡片寄送中|卡片已寄出|卡片配送|匯率到價通知|爭議款處理進度|滿意度調查|收款請求
zh-Hans: 账单已生成|账单已出|结单已备妥|争议已受理|争议已提交|拒付申请|否认交易|申诉已受理|投诉已受理|限额已修改|额度已调整|目标已达成|达成目标|预算提醒|超出预算|价格提醒|订单已发货|已发货|退款申请|已添加新收款人|新增收款人|添加收款人|定期转账已设置|自动转账已设置|费率调整|手续费调整|收费调整|补卡申请|换卡申请|新卡已寄出|贷款申请已受理|贷款申请已收到|申请已受理|您的申请已收到|卡片正在配送|卡片已寄出|卡片寄送|汇率提醒|投诉处理进度|满意度调查|收款请求
ja: 円に確定しました|円で確定しました|金額が確定|金額確定|請求が確定|請求確定|請求額が確定|請求額確定|お支払額が確定|お支払い額が確定|明細が確定|明細確定|異議申し立てを受付|異議申立てを受付|お申し出を受付|調査依頼を受付|お問い合わせを受付|限度額を変更|目標を達成しました|目標達成|予算超過|価格アラート|株価アラート|ご注文を発送|注文を発送しました|発送のお知らせ|返金を申請|返金申請|振込先を追加|新しい振込先|受取人を追加|定額自動送金を設定|自動送金を設定|手数料改定|手数料の改定|手数料変更|カードの再発行|再発行を受け付け|再発行カード|ローンのお申し込みを受け付け|お申し込みを受け付けました|お申込みを受け付けました|カードを発送しました|カードを発送いたしました|お申し出の状況|アンケートのお願い|送金リクエスト
af: ons het jou navraag ontvang|jou navraag|soos jy versoek het|is na verander|ons het jou versoek ontvang|geskil geopen|geskil ontvang|klagte ontvang|doelwit bereik|bestelling gestuur|terugbetaling aangevra|nuwe begunstigde|begunstigde bygevoeg|fooiverandering|vervangingskaart|leningsaansoek ontvang|aansoek ontvang|kaart is op pad
am: ቅሬታዎ|ቅሬታዎ ተመዝግቧል|ከፍ ብሏል|በጠየቁት መሰረት|ጥያቄዎ ተቀባይነት|ቅሬታ ተከፍቷል|ቅሬታዎ ተቀብሏል|ቅሬታ ተመዝግቧል|ቅሬታዎ ደርሶናል|ገደብ ተቀይሯል|ግብ ተሳክቷል|የበጀት ማስጠንቀቂያ|የዋጋ ማስጠንቀቂያ|ትዕዛዝ ተልኳል|ትዕዛዝዎ ተልኳል|ተመላሽ ገንዘብ ተጠይቋል|አዲስ ተቀባይ|ተቀባይ ታክሏል|ቋሚ ትዕዛዝ ተፈጥሯል|የክፍያ ለውጥ|የአገልግሎት ክፍያ ለውጥ|ምትክ ካርድ|የብድር ማመልከቻ ደርሷል|ማመልከቻዎ ደርሷል|ማመልከቻዎን ተቀብለናል|ካርድዎ በመንገድ ላይ|ካርድዎ ተልኳል|የቅሬታ ሁኔታ|የገንዘብ ጥያቄ
mg: fitarainanao|voarainay ny fitarainanao|novaina|araka ny nangatahinao|voarainay ny fangatahanao
rw: ikibazo cyawe|ikibazo cyawe cyanditswe|nk'uko wabisabye|ubusabe bwawe
so: cabashadaada|waa la diiwaangeliyay|codsigaaga waa la helay|waan helnay codsigaaga|cabasho la helay|hadafka waa la gaaray|dalabka waa la diray|qaataha cusub|codsiga amaahda waa la helay
en: mandate created|mandate has been successfully created|mandate has been created|mandate is created|mandate registered|mandate is successfully created|mandate successfully created|mandate has been registered|mandate has been revoked|mandate revoked|mandate cancelled|validity extended|validity|fuliza m-pesa amount is|fuliza limit|received airtime of|received airtime|converted to emi|converted into emi|converted into instalments|converted to instalments|converted into installments|converted to installments|limit has been increased|limit has been changed|limit has been set|limit has been updated|new limit is|limit is now|unit price|subscription order|scheduled transfer changed|winnings|by mistake|sent in error|wrongly sent|kindly return|send it back|sent it by mistake|refund me|rate your|leave a review|how was your|tell us about your|review your purchase|statement is ready|bill is ready|invoice is ready|statement is available|bill is available|invoice is available|statement is now available|dispute opened|dispute received|dispute closed|claim opened|goal reached|goal achieved|reached your goal|hit your goal|budget alert|budget warning|price alert|order shipped|order dispatched|order has shipped|order is on its way|order out for delivery|order delivered|refund requested|refund request received|payee added|new payee|beneficiary added|new beneficiary|recipient added|standing order set up|standing order created|standing order has been set up|standing order cancelled|direct debit set up|direct debit cancelled|fee change|change to our fees|changes to our fees|changes to your fees|replacement card|new card ordered|card reissued|new card is on its way|loan application received|application received|loan application has been received|application has been received|received your loan application|received your application|received your request|card is on its way|card is on the way|card has been shipped|card has been dispatched|card has been sent|card has been mailed|card is being delivered|card is out for delivery|exchange rate alert|dispute update|how did we do
ar: تم تقسيط|تقسيط مبلغ|تم تعديل حد|تم رفع حد|تم تغيير الحد|لعدد|تم شحن طلبك|شحن طلبك|شحن الطلب|تم شحن الطلب|شحن طلبيتك|شحنتك|تم فتح اعتراض|تم تسجيل اعتراض|تم استلام اعتراض|تم تقديم اعتراض|طلب اعتراض|تم فتح نزاع|تم تسجيل شكوى|تم استلام شكواك|تم تعديل الحد|تم تحديث الحد|تم تحقيق هدف|تم تحقيق الهدف|تم الوصول إلى الهدف|تنبيه الميزانية|تنبيه السعر|طلبك في الطريق|تم طلب استرداد|طلب استرداد|طلب استرجاع|تمت إضافة مستفيد|تم إضافة مستفيد|إضافة مستفيد جديد|مستفيد جديد|تم إنشاء أمر مستديم|تم إنشاء أمر دفع|تم تفعيل الدفع التلقائي|تغيير الرسوم|تعديل الرسوم|تحديث الرسوم|بطاقة بديلة|تم طلب بطاقة|إصدار بطاقة جديدة|تم استلام طلب القرض|تم استلام طلب التمويل|استلمنا طلبك|تم استلام طلبك|لقد استلمنا طلبك|بطاقتك في الطريق|تم إرسال بطاقتك|تم شحن بطاقتك|تحديث بشأن الشكوى|طلب أموال|اقتربت من هدفك|ما رأيك في خدمتنا
ru: изменен автоперевод|автоперевод изменен|изменен лимит|лимит изменен|изменен|подключен автоплатеж|автоплатеж подключен|спор открыт|spor otkryt|спор зарегистрирован|spor zaregistrirovan|спор принят|spor prinyat|spor priniat|претензия принята|pretenziya prinyata|pretenziia priniata|претензия зарегистрирована|pretenziya zaregistrirovana|pretenziia zaregistrirovana|обращение принято|obraschenie prinyato|obrashchenie priniato|обращение зарегистрировано|obraschenie zaregistrirovano|obrashchenie zaregistrirovano|чарджбэк открыт|chardzhbek otkryt|цель достигнута|cel dostignuta|tsel dostignuta|цель накоплений достигнута|cel nakopleniy dostignuta|tsel nakoplenii dostignuta|предупреждение о бюджете|preduprezhdenie o byudzhete|preduprezhdenie o biudzhete|ценовое оповещение|cenovoe opoveschenie|tsenovoe opoveshchenie|уведомление о цене|uvedomlenie o cene|uvedomlenie o tsene|заказ отправлен|zakaz otpravlen|заказ в пути|zakaz v puti|запрошен возврат|zaproshen vozvrat|запрос на возврат|zapros na vozvrat|заявка на возврат|zayavka na vozvrat|zaiavka na vozvrat|добавлен новый получатель|dobavlen novyy poluchatel|dobavlen novyi poluchatel|новый получатель|novyy poluchatel|novyi poluchatel|автоплатёж подключён|avtoplatezh podklyuchen|avtoplatezh podkliuchen|автоплатёж настроен|avtoplatezh nastroen|автоплатёж создан|avtoplatezh sozdan|изменение тарифов|izmenenie tarifov|изменение комиссии|izmenenie komissii|перевыпуск карты|perevypusk karty|заказана новая карта|zakazana novaya karta|zakazana novaia karta|новая карта заказана|novaya karta zakazana|novaia karta zakazana|заявка на кредит принята|zayavka na kredit prinyata|zaiavka na kredit priniata|заявка на кредит получена|zayavka na kredit poluchena|zaiavka na kredit poluchena|получили вашу заявку|poluchili vashu zayavku|poluchili vashu zaiavku|мы получили заявку|my poluchili zayavku|my poluchili zaiavku|ваша заявка принята|vasha zayavka prinyata|vasha zaiavka priniata|карта в пути|karta v puti|карта отправлена|karta otpravlena|оповещение о курсе|opoveschenie o kurse|opoveshchenie o kurse|kurs valyut|kurs valiut|статус претензии|status pretenzii|запрос денег|zapros deneg
es: se ha creado el mandato|convertida a cuotas|compra diferida a|ha sido diferida|reclamación abierta|reclamación recibida|reclamación registrada|reclamación en curso|disputa abierta|disputa recibida|disputa registrada|aclaración abierta|aclaración recibida|aclaración registrada|aclaración en proceso|controversia abierta|desconocimiento de compra|contracargo en proceso|extracto está listo|estado de cuenta está listo|factura está lista|factura está disponible|recibo está listo|objetivo alcanzado|objetivo de ahorro alcanzado|meta alcanzada|meta de ahorro alcanzada|alerta de presupuesto|alerta de cotización|alerta de precio|pedido enviado|pedido en camino|devolución solicitada|reembolso solicitado|solicitud de reembolso|solicitud de devolución|beneficiario añadido|beneficiario agregado|nuevo beneficiario|transferencia periódica creada|transferencia programada creada|pago domiciliado configurado|domiciliación creada|cambio de comisiones|cambio de tarifas|modificación de comisiones|tarjeta de reemplazo|reposición de tarjeta|nueva tarjeta solicitada|solicitud de préstamo recibida|solicitud de crédito recibida|hemos recibido tu solicitud|hemos recibido su solicitud|recibimos tu solicitud|recibimos su solicitud|tarjeta está en camino|tarjeta va en camino|tarjeta ha sido enviada|tarjeta fue enviada|novedades de tu reclamación|avance de tu aclaración|solicitud de dinero|cómo lo hemos hecho|cómo te atendimos
sw: kimakosa|nirudishie|kwa makosa|malalamiko yako|tumepokea malalamiko yako|tumepokea ombi lako|kimebadilishwa kuwa|umebadilishwa kuwa|pingamizi limefunguliwa|pingamizi limepokelewa|malalamiko yamepokelewa|mgogoro umefunguliwa|kikomo cha siku kimebadilishwa|lengo limefikiwa|lengo la akiba limefikiwa|tahadhari ya bajeti|tahadhari ya bei|oda imetumwa|agizo lako limetumwa|ombi la kurejeshewa pesa|ombi la kurejeshewa|mpokeaji mpya|mpokeaji ameongezwa|agizo la kudumu limewekwa|agizo la kudumu|mabadiliko ya ada|kadi mbadala|kadi mpya imeagizwa|ombi la mkopo limepokelewa|ombi lako la mkopo limepokelewa|kadi yako iko njiani|kadi yako imetumwa|hali ya malalamiko|ombi la pesa
ka: ჩაირთო|ჩართულია|გააქტიურდა|გამოირთო|დავა გაიხსნა|dava gaixsna|dava gaikhsna|პრეტენზია მიღებულია|pretenzia migebulia|pretenzia mighebulia|საჩივარი დარეგისტრირდა|sachivari daregistrirda|დავა დარეგისტრირდა|dava daregistrirda|ლიმიტი შეიცვალა|limiti sheicvala|limiti sheitsvala|მიზანი მიღწეულია|mizani migweulia|mizani mightseulia|ბიუჯეტის გაფრთხილება|biujetis gafrtxileba|biujetis gafrtkhileba|ფასის შეტყობინება|fasis shetyobineba|fasis shetqobineba|შეკვეთა გაიგზავნა|shekveta gaigzavna|დაბრუნება მოთხოვნილია|dabruneba motxovnilia|dabruneba motkhovnilia|ახალი მიმღები|axali mimgebi|akhali mimghebi|მიმღები დაემატა|mimgebi daemata|mimghebi daemata|მუდმივი დავალება შეიქმნა|mudmivi davaleba sheiqmna|mudmivi davaleba sheikmna|ტარიფის ცვლილება|tarifis cvlileba|tarifis tsvlileba|ტარიფების ცვლილება|tarifebis cvlileba|tarifebis tsvlileba|საკომისიოს ცვლილება|sakomisios cvlileba|sakomisios tsvlileba|ახალი ბარათი შეკვეთილია|axali barati shekvetilia|akhali barati shekvetilia|ბარათის აღდგენა|baratis agdgena|baratis aghdgena|სესხის განაცხადი მიღებულია|sesxis ganacxadi migebulia|seskhis ganatskhadi mighebulia|განაცხადი მიღებულია|ganacxadi migebulia|ganatskhadi mighebulia|თქვენი განაცხადი მივიღეთ|tqveni ganacxadi miviget|tkveni ganatskhadi mivighet|ბარათი გზაშია|barati gzashia|ბარათი გაიგზავნა|barati gaigzavna|valutis kursi|valutis kursis|საჩივრის სტატუსი|sachivris statusi|ფულის მოთხოვნა|fulis motxovna|fulis motkhovna
`);

exports.receipt = lines(`
my: ပေးချေမှုကို လက်ခံရရှိ|ပေးချေသည့်အတွက် ကျေးဇူးတင်|ပေးချေမှုအတွက် ကျေးဇူးတင်|ငွေပေးချေမှု လက်ခံရရှိ|ပေးဆောင်မှုအတွက် ကျေးဇူးတင်|ပေးဆောင်သည့်အတွက်
km: អរគុណសម្រាប់ការបង់ប្រាក់|អរគុណសម្រាប់ការទូទាត់|យើងបានទទួលការបង់ប្រាក់|យើងបានទទួលការទូទាត់|បានទទួលការបង់ប្រាក់|បានទទួលការទូទាត់
lo: ຂອບໃຈທີ່ຊຳລະ|ຂອບໃຈສຳລັບການຊຳລະ|ໄດ້ຮັບການຊຳລະ|ໄດ້ຮັບຊຳລະ|ໄດ້ຮັບເງິນຄ່າ
tet: obrigadu ba pagamentu|obrigadu ba ita-nia pagamentu|ami simu ona ita-nia pagamentu|simu ona pagamentu|pagamentu simu ona|obrigada ba pagamentu
en: received your payment|we received your|we have received your|we've received your|thank you for your payment|thanks for your payment|receipt of your payment|your payment has been received|your payment was received|got your payment|payment received. thank|payment has been received|received a payment on your|received your card payment|payment posted to your|we have received a payment|we have received payment|we've received a payment|we received a payment
es: recibimos tu pago|recibimos su pago|recibido tu pago|recibido su pago|gracias por tu pago|gracias por su pago|recibimos el pago de tu|recibimos el pago de su|tu pago fue recibido|su pago fue recibido|pago recibido en tu tarjeta|pago a tu tarjeta|pago a su tarjeta
ca: hem rebut el teu pagament
pt: recebemos seu pagamento|recebemos o seu pagamento|recebemos o teu pagamento|recebemos o pagamento|obrigado pelo pagamento|pagamento da fatura recebido|pagamento de fatura recebido|obrigado pelo seu pagamento
fr: recu votre paiement|merci pour votre paiement|merci de votre paiement|votre paiement a ete recu|votre paiement a bien ete recu|recu ton paiement|paiement recu. merci|accuse réception de votre règlement|accuse réception de votre paiement|a bien reçu votre paiement|a bien reçu votre règlement|a reçu votre paiement|a reçu votre règlement|avons bien reçu votre paiement|avons bien reçu votre règlement|avons reçu votre paiement|avons reçu votre règlement|votre paiement a bien été reçu|votre règlement a bien été reçu|merci pour votre règlement|merci de votre règlement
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
id: pembayaran anda telah kami terima|pembayaran anda telah diterima|terima kasih atas pembayaran|pembayaran kartu kredit anda telah|kami telah menerima pembayaran|terima kasih telah membayar|terima kasih sudah bayar|terima kasih sudah membayar|terima kasih telah melakukan pembayaran|pembayaran sudah kami terima|pembayaran diterima|pembayaran telah diterima|pembayaran telah kami terima|pembayaran kamu sudah kami terima|pembayaranmu sudah kami terima|pembayaranmu telah diterima
ms: bayaran anda telah diterima|terima kasih atas bayaran|kami telah menerima bayaran|terima kasih atas bayaran anda|terima kasih kerana membayar|bayaran diterima|bayaran telah diterima|bayaran anda diterima|bayaran anda telah kami terima|pembayaran diterima|pembayaran anda telah diterima|terima kasih atas pembayaran
fil: natanggap namin ang iyong bayad|salamat sa iyong bayad|natanggap na ang iyong bayad|salamat sa bayad|salamat sa pagbabayad|natanggap na ang bayad|natanggap na namin ang bayad|natanggap na ang bayad mo|natanggap namin ang bayad mo|salamat sa bayad mo|tinanggap namin ang bayad
vi: da nhan duoc thanh toan|cam on quy khach da thanh toan|da nhan thanh toan the|nhan duoc khoan thanh toan|đã nhận được khoản thanh toán|đã nhận thanh toán|cảm ơn bạn đã thanh toán|cảm ơn bạn đã trả|đã ghi nhận thanh toán|đã nhận tiền thanh toán
th: ได้รับชำระ|ขอบคุณสำหรับการชำระ|ได้รับการชำระ|ได้รับยอดชำระ|ได้รับค่างวด|ได้รับค่างวดรถ|ได้รับชำระค่างวด|ได้รับชำระเงิน|ได้รับชำระเงินแล้ว|ได้รับชำระแล้ว|ได้รับเงินชำระ|ได้รับเงินค่า|ขอบคุณที่ชำระ|ขอบคุณสำหรับการชำระเงิน|ได้รับยอดชำระแล้ว
zh-Hans: 收到您的还款|还款成功|收到您的付款|还款已入账|已还款
zh-Hant: 收到您的繳款|收到閣下的付款|繳款成功|收到您的付款|收到閣下的還款|還款已入帳|收到您的還款
ja: ご入金を確認|お支払いを確認|お支払いありがとうございます
ko: 결제대금이 납부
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
ro: terminat in|terminata in|care se termina in|cu terminatia|finalizat in|terminat în|se termină în|care se termină în
de: endend auf|mit endung|endziffer|endnummer|mit den endziffern|endung
nl: eindigend op|eindigt op|met eindcijfers
sv: som slutar pa|slutar pa|slutsiffror
nb: som slutter pa|slutter pa
da: der slutter pa|slutter pa|med slutcifrene
fi: paattyva|joka paattyy|paattyen
pl: konczaca sie na|konczacej sie na|konczacy sie na|koncowka|o koncowce|zakonczona
cs: koncici na|koncici|s koncovkou|končící na|končící|číslo karty|karta č.
sk: konciaca na|konciacej na|s koncovkou|končiaca na|končiaci na|číslo karty|karta č.
hu: vegu|vegzodo|vegzodesu|végű|végződő|végű kártyával|kártyaszám|számlaszám
el: που ληγει σε|με ληξη|ληγει σε|ληγουσα σε|που λήγει σε|λήγει σε|που τελειώνει σε|αριθμός κάρτας
bg: завършваща на|завършващ на|zavarshvashta na|zavarshvasht na|номер на карта|nomer na karta|карта №|karta №
hr: koja zavrsava na|zavrsava na|zavrsnim brojem|koja završava na|koja se završava na|završava na|završava s|broj kartice|kartica br.
sr: koja se zavrsava na|zavrsava na|која се завршава на|koja završava na|која завршава на|koja se završava na|završava na|завршава на|završava s|завршава с|broj kartice|број картице|kartica br.|картица бр.
ru: оканчивающейся на|оканчивается на|заканчивающейся на|с окончанием
uk: що закінчується на|закінчується на
tr: ile biten|sonu|son 4 hanesi|son dort hanesi|nolu|nolu kart|kart no|hesap no
az: ile biten|sonu|nömrəli|kart nömrəsi
ar: المنتهيه ب|المنتهي ب|تنتهي ب|ينتهي ب|المنتهيه بـ|اخر 4 ارقام|المنتهيه بالرقم|المنتهي بالرقم|رقم|المنتهيه|المنتهي
fa: منتهي به
he: המסתיים ב|המסתיימת ב|המסתיימת בספרות|המסתיים בספרות
hi: समाप्त होने वाले|अंतिम 4 अंक
th: ลงท้าย|ลงท้ายด้วย
vi: duoi|ket thuc bang|ket thuc|so cuoi|có đuôi|đuôi|cuối số|số đuôi
id: berakhiran|berakhir|yang berakhir dengan|dengan akhiran|berakhir di|yang berakhir|akhiran|nomor akhir
ms: berakhir|yang berakhir dengan|berakhir dengan|yang berakhir|digit akhir|hujung
fil: na nagtatapos sa|nagtatapos sa|huling apat|ending|ending in
zh-Hans: 尾号|尾号为|末四位|后四位|卡号末四位
zh-Hant: 末四碼|末四碼為|尾號|末4碼|卡號末四碼|後四碼|末四位|尾數|後五碼|後5碼|末五碼|末5碼|後4碼|後三碼|後3碼|末三碼|末3碼|後六碼|後6碼|末六碼|末6碼|卡尾|末4位|尾4位|最後四位|最後4位
ja: 下4桁|末尾|下四桁
ko: 끝자리|뒷자리|끝번호
sw: inayoishia|inayoishia na|yenye mwisho wa
af: eindig op|eindig in|eindigend op|wat eindig op
am: የመጨረሻ ቁጥሮች|መጨረሻው|የመጨረሻ 4 ቁጥሮች
bn: শেষ সংখ্যা|যার শেষ|শেষ ৪ সংখ্যা|শেষ চার সংখ্যা
bs: koja zavrsava na|koji zavrsava na|zavrsava na|zavrsava sa|zadnje cifre|posljednje cifre|koja završava na|koja se završava na|završava na|završava s|broj kartice|kartica br.
cnr: koja se zavrsava na|koja zavrsava na|zavrsava na|zadnje cifre|posljednje cifre|koja završava na|koja se završava na|završava na|završava s|broj kartice|kartica br.
et: mis lopeb|lopuga|lopeb numbritega|viimased numbrid|mis lõpeb|lõpuga|kaardi number|kaart
ht: ki fini pa|ki fini ak|fini pa|fini ak
hy: վերջացող|ավարտվող|վերջին թվանշանները|վերջին 4 թվանշանները
is: sem endar a|endar a|sem lykur a
ka: რომელიც მთავრდება|დამთავრებული|ბოლო ციფრები|ბოლო 4 ციფრი
kk: аяқталатын|соңғы сандары|соңғы 4 саны
km: ដែលបញ្ចប់ដោយ|បញ្ចប់ដោយ|លេខចុងក្រោយ|៤ខ្ទង់ចុងក្រោយ
ky: акыркы сандары|акыркы 4 саны
lo: ລົງທ້າຍດ້ວຍ|ລົງທ້າຍ|ເລກທ້າຍ
lt: kuri baigiasi|kurios baigiasi|baigiasi|besibaigianti|besibaigiancia|besibaigiancios|paskutiniai skaitmenys|kortelės numeris|kortelė
lv: kas beidzas ar|kuras beidzas ar|beidzas ar|ar beigam|pedejie cipari|ar beigu cipariem|kartes numurs|karte
mg: mifarana amin'ny|mifarana amin ny|mifarana amin'ny isa
mk: која завршува на|што завршува на|кој завршува на|завршува на|koja zavrsuva na|zavrsuva na|последни цифри|sto zavrsuva na|број на картичка|broj na karticka
mn: төгссөн|төгсгөлтэй|сүүлийн дугаар|сүүлийн 4 орон
mr: शेवटचे अंक|शेवटचे 4 अंक|शेवट
my: နောက်ဆုံးဂဏန်း|နောက်ဆုံး ၄ လုံး
ne: अन्तिम अंक|अन्तिम ४ अंक|अन्त्यमा
pap: ku ta kaba den|ku ta kaba na|ku ta termina na
rw: irangirana na|irangizwa na|irangira na|irangira kuri
si: අවසන් ඉලක්කම්|අවසන් ඉලක්කම් 4
sl: ki se konča na|ki se končuje na|se konča na|konča na|s končnico|zadnje številke|zadnje 4 številke|ki se konča z|končnica|številka kartice|kartice
so: ku dhammaada|ku dhammaata|ku dhamaada|ku dhamaata
sq: qe mbaron me|qe perfundon me|mbaron me|perfundon me|që mbaron me|përfundon me|me numër|numri i kartës|karta
ta: கடைசி இலக்கங்கள்|கடைசி 4 இலக்கங்கள்
tet: nebee remata ho|remata ho|ikus|dijitu ikus|númeru ikus
tg: рақамҳои охир|рақами охир
tk: soňky sanlary|soňky 4 sany
ur: آخری ہندسے|آخری 4 ہندسے
uz: oxirgi raqamlari|oxirgi 4 raqami|охирги рақамлари|охирги 4 рақами
`);

exports.incoming = lines(`
am: ገቢ ገንዘብ|የገባ ገንዘብ|ገቢ ዝውውር
mg: vola voaray|vola niditra|vola tafiditra
sw: pesa zilizoingia|fedha zilizoingia|malipo uliyopokea|pesa ulizopokea|uhamisho ulioingia
my: ငွေဝင်|ငွေဝင်စာရင်း|အဝင်ငွေ|ဝင်ငွေစာရင်း|ငွေလက်ခံ|ငွေလွှဲလက်ခံ
km: ប្រាក់ចូល|ប្រាក់ផ្ទេរចូល|ទទួលប្រាក់|ប្រាក់ទទួលបាន|ការផ្ទេរប្រាក់ចូល|ការទទួលប្រាក់|លុយចូល|ប្រតិបត្តិការចូល
lo: ເງິນເຂົ້າ|ໂອນເຂົ້າ|ເງິນໂອນເຂົ້າ|ຮັບໂອນ|ຮັບເງິນໂອນ|ລາຍການເງິນເຂົ້າ
tet: osan tama|transferénsia tama|transferensia tama|osan simu|kréditu tama|simu osan|entrada osan
fil: bagong credit|papasok na pera|pumasok na pera|perang pumasok|pera galing kay|natanggap na pera|padala mula kay|natanggap na padala
hy: մուտքային փոխանցում|ստացված փոխանցում
ka: შემოსული გადარიცხვა|shemosuli gadaricxva|shemosuli gadaritskhva|შემოსული თანხა|shemosuli tanxa|shemosuli tankha|შემომავალი გადარიცხვა|shemomavali gadaricxva|shemomavali gadaritskhva
tg: интиқоли воридотӣ|интиколи воридоти|интиқоли воридшуда|интиколи воридшуда|интиқоли даромад|интиколи даромад
tk: gelen geçirim|gelen pul
en: incoming|inward|inbound|money in
es: entrante|recibida
ca: entrant|rebuda
pt: recebida|entrada
fr: entrant|recue
it: in entrata|in ingresso
ro: incasare|intrare
de: eingehend|eingehende|eingehender|zahlungseingang|geldeingang|gehaltseingang|gutschrift
nl: inkomende|binnenkomende|bijschrijving|bij:|bijgeschreven:
af: inkomende|inkomende betaling|inkomende eft|inkomende oorplasing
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
kk: кіріс|түсім|кіріс аударым|кирис аударым|түскен аударым|тускен аударым
ky: кириш|кирген которуу|кирүүчү которуу|кируучу которуу|келген которуу
uz: kirim|кирим|kiruvchi|kiruvchi o'tkazma|kiruvchi otkazma|кирувчи ўтказма|kelgan o'tkazma|kelgan otkazma|келган ўтказма
az: medaxil|daxilolma|gələn köçürmə|daxil olan köçürmə|mədaxil köçürmə
tr: gelen|gelen transfer|gelen havale|gelen eft|gelen fast|gelen para
mn: орлого|orlogo|орлогын гүйлгээ|orlogyn guilgee|орлогын шилжүүлэг|orlogyn shiljuuleg|дансны орлого|dansny orlogo
ar: وارده|وارد|الوارده|الوارد|تحويل وارد|حواله وارده|التحويل الوارد|الحواله الوارده
fa: واريزي|وارده|حواله وارده|انتقال وارده|دریافتی
he: נכנסת|נכנסים|העברה נכנסת|לזכותך|לזכות חשבונך
th: เงินเข้า|รับโอน|แจ้งฝากเงิน|แจ้งเงินเข้า|เงินโอนเข้า|รายการเงินเข้า|รายการฝาก|โอนเงินเข้า|รับเงินโอน|รับโอนเงิน|มีเงินเข้า|มีเงินโอนเข้า|เงินเข้าบช|เงินเข้าบัญชี
vi: tien vao|gd:+|gd: +|ps:+|tiền về|tiền vào tài khoản|biến động tăng|gd tăng|ps tăng|phát sinh có|chuyển khoản đến|chuyển tiền đến tài khoản của bạn|nhận chuyển khoản|nhận tiền từ|giao dịch đến|ps có|ghi có tk
id: masuk|kredit|dana masuk|uang masuk|transfer masuk|transferan masuk|transaksi masuk|mutasi kredit|mutasi masuk|kiriman uang masuk|dana diterima|uang diterima|terima transfer|terima uang|terima dana
ms: masuk|kredit|wang masuk|duit masuk|pindahan masuk|pemindahan masuk|kemasukan wang|kemasukan|terimaan|bayaran masuk|dana masuk|wang diterima|duit diterima
zh-Hans: 转入|入账|收入|收款通知|入账通知|到账通知|转入通知|汇入通知
zh-Hant: 轉入|匯入|入帳|存入|收入|收款通知|入賬通知|入帳通知|到賬通知|到帳通知|轉入通知|匯入通知
ja: 入金|振込入金|受取
ko: 입금
`);
exports.outgoing = lines(`
am: ከሂሳብዎ|ከሂሳብዎ ላይ|ከሂሳብ ቁጥርዎ|ከሂሳብ ቁጥር|ከካርድዎ|ከካርድዎ ላይ|በካርድዎ|በቪዛ ካርድዎ|በካርድዎ በመጠቀም|ከአካውንትዎ|ከቴሌብርዎ|ከቴሌብር ሂሳብዎ|ከዋሌትዎ|ካርድዎን ተጠቅመው|ስልክዎን አስጠግተው|ከእርስዎ ሂሳብ|ke hisabwo|kehisabwo|be visa kardwo|be kardwo|bekardwo|kardwo
mg: tamin'ny kaontinao|tamin'ny karatrao|tamin'ny karatra|avy amin'ny kaontinao|avy tamin'ny kaontinao|niala tamin'ny kaontinao|nesorina tamin'ny kaontinao|nalaina tamin'ny kaontinao|nosintonina tamin'ny kaonty|tamin'ny finday|tamin'ny mvola|tany amin'ny kaontin'i|vola lasa|vola nalefa|vola nivoaka
rw: uvuye kuri konti yawe|avuye kuri konti yawe|avuye ku ikarita yawe|uvuye ku ikarita yawe|akurwa kuri momo yawe|akurwa kuri konti yawe|yavuye kuri konti yawe|yakuwe kuri konti yawe|yakuwe ku ikarita yawe|gukatwa ku ikarita yawe|gukatwa kuri konti yawe|ukoresheje ikarita yawe|ukoresheje telefoni|ukoresheje telefone|ukoresheje momo|ukoresheje ikarita|kuri konti ye|kuri konti ya
so: laga jaray xisaabtaada|laga jaray akoonkaaga|laga jaray kaarkaaga|xisaabtaada laga jaray|akoonkaaga laga jaray|kaarkaaga laga jaray|laga goostay xisaabta|laga goostay xisaabtaada|laga qaaday akoonkaaga|looga qaaday akoonkaaga|looga qaaday xisaabtaada|laga diray xisaabtaada|ka baxay kaarkaaga|ka baxday kaarkaaga|ka baxay xisaabtaada|ka baxday xisaabtaada|ka baxay akoonkaaga|kaarkaaga lagu isticmaalay|laga bixiyay xisaabtaada
sw: kutoka akaunti yako|kutoka kwenye akaunti yako|kutoka kwa akaunti yako|kutoka katika akaunti yako|kutoka kadi yako|kutoka kwenye kadi yako|kwa kadi yako|kwa kutumia kadi yako|kwa kadi ya|kutoka m-pesa yako|kutoka kwa m-pesa yako|kutoka kwenye m-pesa yako|kutoka airtel money yako|kutoka kwako|kwenye akaunti yake|kwa akaunti yake|katika akaunti yake|kutoka pochi yako|kutoka kwenye pochi yako|kutoka kwenye salio lako|kwenye akaunti yako ya crdb|pesa zilizotoka|fedha zilizotoka|uhamisho uliotoka
my: ငွေထွက်|ငွေထွက်စာရင်း|သင့်အကောင့်မှ|သင့်စာရင်းမှ|သင့်ကတ်မှ|သင့်ဘဏ်စာရင်းမှ|သင့်ကဒ်မှ|သင့်ကတ်ဖြင့်|သင့်ကဒ်ဖြင့်|သင့် wallet မှ|qr စကင်
km: ប្រាក់ចេញ|ការផ្ទេរប្រាក់ចេញ|ផ្ទេរប្រាក់ចេញ|ពីគណនីរបស់អ្នក|ពីគណនីរបស់លោកអ្នក|ពីកាតរបស់អ្នក|ពីកាតរបស់លោកអ្នក|តាមកាតរបស់អ្នក|លុយចេញ|ប្រតិបត្តិការចេញ|ពីកាបូបរបស់អ្នក|ស្កេនបង់|ស្កេនបង់ប្រាក់
lo: ເງິນອອກ|ໂອນອອກ|ຈາກບັນຊີຂອງທ່ານ|ຈາກບັນຊີທ່ານ|ຈາກບັດຂອງທ່ານ|ຈາກບັດທ່ານ|ລາຍການເງິນອອກ|ດ້ວຍບັດຂອງທ່ານ|ເຂົ້າບັນຊີຜູ້ຮັບ|ຜູ້ຮັບໄດ້ຮັບເງິນແລ້ວ|ສະແກນຈ່າຍ|ຫັກບັນຊີອັດຕະໂນມັດ
tet: osan sai|transferénsia sai|transferensia sai|husi ita-nia konta|husi ita-nia kartaun|husi ita-nia saldu|ho ita-nia kartaun|to'o ona iha konta|simu ona husi|osan saida
fil: mula sa account|mula sa iyong account|mula sa account mo|mula sa gcash mo|mula sa card mo|mula sa iyong card|mula sa balance mo|galing sa account mo|galing sa card mo|gamit ang card mo|gamit ang iyong card|gamit ang gcash mo|papunta kay|papunta sa account ni|sa account ni|natanggap na ni|natanggap ni|nakarating na kay|nakarating kay|perang lumabas|lumabas na pera
si: ඔබගේ ගිණුමෙන්|ඔබේ ගිණුමෙන්|ඔබගේ කාඩ්පතෙන්|obage ginumen|obe ginumen|card eken
ta: உங்கள் கணக்கிலிருந்து|உங்கள் கணக்கில் இருந்து|சேமிப்புக் கணக்கில் இருந்து|கணக்கிலிருந்து|உங்கள் கார்டிலிருந்து|ungal kanakkilirundhu|ungal kanakkilirunthu
bn: আপনার হিসাব থেকে|আপনার অ্যাকাউন্ট থেকে|আপনার একাউন্ট থেকে|আপনার কার্ড থেকে|apnar account theke|apnar hisab theke
ne: तपाईंको खाताबाट|तपाईंको बचत खाताबाट|तपाईंको कार्डबाट|तपाईंको वालेटबाट|tapaiko khata bata|tapaiko khatabata
mr: आपल्या खात्यातून|तुमच्या खात्यातून|आपल्या बचत खात्यातून|आपल्या कार्डवरून|तुमच्या कार्डवरून|tumchya khatyatun|aaplya khatyatun
hi: आपके खाते से|आपके अकाउंट से|आपके क्रेडिट कार्ड से|आपके डेबिट कार्ड से|आपके कार्ड से|आपके रुपे क्रेडिट कार्ड से|आपके बचत खाते से|बचत खाते से|आपके वॉलेट से|aapke khate se|aapke account se|apke khate se|apke account se|aapke card se
ur: آپ کے اکاؤنٹ سے|آپ کے کارڈ سے|آپ کے والٹ سے|اکاؤنٹ سے|کارڈ سے|aap ke account se|apke account se|aap ke card se
hy: ձեր հաշվից|ձեր քարտից|հաշվից|քարտից|ձեր քարտով
ka: ანგარიშიდან|angarishidan|ბარათიდან|baratidan|თქვენი ანგარიშიდან|tqveni angarishidan|tkveni angarishidan|თქვენი ბარათიდან|tqveni baratidan|tkveni baratidan|თქვენი ბარათით|tqveni baratit|tkveni baratit|გადარიცხვა|gadaricxva|gadaritskhva|მობილურის შევსება|mobiluris shevseba
tg: аз ҳисоби шумо|аз хисоби шумо|аз корти шумо|аз ҳисобатон|аз хисобатон|аз кортатон|аз корт|аз ҳисоб|аз хисоб
tk: hasabyňyzdan|kartyňyzdan|kartdan|hasapdan|hasabyna|kartyna|kartyňyz bilen
ky: эсебиңизден|эсебинизден|картаңыздан|картаныздан|картадан|эсептен|эсебине|картасына|картаңыз менен|картаныз менен
en: outgoing|outward|outbound|money out|send to m-pesa|send to mpesa|payment towards|payment to|transfer to|sent to|using credit card|using debit card|using your card|using your credit card|using your debit card|using card|with your card|with credit card|with debit card|with your credit card|with your debit card|by card|savings plan of|savings plan executed|savings plan has been executed
es: saliente|enviada|con tu tarjeta|con su tarjeta|con tarjeta|con la tarjeta|con tu cuenta|plan de ahorro ejecutado|plan de ahorro de|plan de inversión ejecutado
pt: enviada|saida|com o cartao|com seu cartao|com o seu cartao|com cartao|no cartao|no seu cartao|em seu cartao|com o teu cartao
fr: sortant|emis|sortante|avec votre carte|par carte|avec ta carte|avec la carte|plan d'épargne exécuté|plan d'épargne de|plan d'investissement exécuté
it: in uscita|con la tua carta|con carta|con la carta|piano di accumulo eseguito|piano di accumulo di
ro: plata|debitare
de: ausgehend|ausgehende|ausgehender|zahlungsausgang|lastschrift|abbuchung|belastung|mit ihrer karte|mit deiner karte|mit karte|mit der karte|sparplan ausgeführt|sparplan wurde ausgeführt|sparplanausführung|sparplan über
nl: uitgaande|afschrijving|af:|afgeschreven:|met je pas|met uw pas|met je kaart|met je creditcard|spaarplan uitgevoerd|spaarplan van
af: uitgaande|van jou rekening|van jou tjekrekening|van jou kaart|van jou spaarrekening|van jou kredietkaart|met jou kaart|met jou visa-kaart|met jou kredietkaart|met jou debietkaart|met kaart|vanaf a/k|vanaf rekening|vanaf jou rekening|van fnb-kaart|uit jou rekening|teen rekening|teen jou rekening|na sy rekening|na haar rekening|uitgaande betaling|uitgaande oorplasing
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
kk: шығыс|картаныздан|шотыныздан|шотыңыздан|картаңыздан|картадан|шоттан|шотына|картасына|картаңызбен|картанызбен
uz: chiqim|чиқим|kartangizdan|hisobingizdan|ҳисобингиздан|картангиздан|kartadan|картадан|hisobdan|ҳисобдан|hisobiga|ҳисобига|kartasiga|картасига|kartangiz bilan|картангиз билан
az: mexaric|kartinizdan|hesabinizdan|hesabınızdan|kartınızdan|kartdan|hesabdan|kartınızla
tr: giden|kartinizdan|hesabinizdan|kartindan|hesabindan|kartiniz ile|kartinizla|bankkart'ından|bankkart'ınızdan|bankkart'ınızla|kartınla|kartından|kartınızla|hesabından|hesabınızdan|kartınızdan|giden transfer|giden havale|giden eft|giden fast|bonus kartınızdan|bonus kartınızla
mn: зарлага|zarlaga|данснаас|dansnaas|картаас|kartaas|таны данснаас|tany dansnaas|таны картаас|tany kartaas|данснаасаа|dansnaasaa|картаасаа|kartaasaa|картаараа|kartaaraa
ar: صادره|صادر|الصادره|الصادر|من حسابك|من حسابكم|من بطاقتك|من بطاقتكم|من محفظتك|من محفظتكم|من رصيدك|من رصيدكم|ببطاقتك|ببطاقتكم|بواسطه بطاقتك|بواسطه بطاقتكم|باستخدام بطاقتك|باستعمال بطاقتك|باستعمال بطاقتكم|من حسابكم الجاري|تحويل صادر|حواله صادره
fa: برداشت|از حسابت|از حساب شما|از حسابتان|از کارتت|از کارت شما|از کارتتان|از حساب تان|از کارت تان|با کارتت|با کارت شما|از کیف پولت|از سپرده|az kart|az hesab|انتقال آنی|انتقال آنی پل
he: יוצאת|מחשבונך|מחשבונכם|מכרטיסך|מהחשבון שלך|מהכרטיס שלך|מהכרטיס|מהחשבון|מהארנק
th: เงินออก|โอนออก|จากบัญชีของท่าน|จากบัญชีของคุณ|จากบัญชีคุณ|จากบัตรของคุณ|จากบัตรของท่าน|จากบัตรคุณ|แจ้งถอนเงิน|แจ้งเงินออก|รายการเงินออก|รายการถอน|โอนเงินออก|ไปยังผู้รับ|ถึงผู้รับแล้ว|ผู้รับได้รับเงินแล้ว|เข้าบัญชีผู้รับ|เข้าบัญชีปลายทาง|ด้วยบัตรของคุณ|ผ่านบัตรของคุณ|จากวอลเล็ทของคุณ|สแกนจ่าย|สแกนจ่ายเงิน
vi: tien ra|gd:-|gd: -|ps:-|tiền ra khỏi|biến động giảm|gd giảm|ps giảm|phát sinh nợ|lệnh chuyển|lệnh chuyển nhanh|lệnh chuyển tiền|lệnh chuyển khoản|chuyển khoản đi|chuyển tiền đi|giao dịch đi|từ tài khoản của bạn|từ thẻ của bạn|từ tài khoản của quý khách|từ thẻ của quý khách|từ ví của bạn|từ số dư của bạn|bằng thẻ của bạn|bằng thẻ|tới người thụ hưởng|đến người thụ hưởng|cho người thụ hưởng|ps nợ|ghi nợ tk
id: keluar|debet|debit|dari rekening anda|dari rekeningmu|dari rekening kamu|dari saldo anda|dari saldo kamu|dari saldomu|dari kartu anda|dari kartu kamu|dari kartumu|dari tabungan anda|dari tabunganmu|dengan kartu anda|dengan kartu kamu|dengan kartumu|pakai kartu kamu|pakai kartumu|menggunakan kartu anda|menggunakan kartu kamu|sudah sampai ke|telah sampai ke|sampai ke rekening tujuan|sudah sampai di rekening|ke rekening tujuan|ke rekening penerima|sudah diterima oleh|telah diterima oleh|berhasil diterima oleh|sudah diterima penerima|telah diterima penerima|sudah masuk ke rekening tujuan|dana keluar|uang keluar|transfer keluar|transaksi keluar|mutasi keluar|mutasi debet|mutasi debit|m-transfer
ms: keluar|debit|daripada akaun anda|dari akaun anda|daripada kad anda|dari kad anda|dengan kad anda|menggunakan kad anda|guna kad anda|ke akaun penerima|sudah sampai ke akaun|telah sampai ke akaun|sudah sampai kepada|telah diterima oleh|sudah diterima oleh|daripada baki anda|daripada dompet anda|daripada e-dompet anda|wang keluar|duit keluar|pindahan keluar|pemindahan keluar|bayaran keluar
zh-Hans: 转出|支出|付款方式|支付方式|从您的账户|从你的账户|从您尾号|从尾号|自您的账户|由您的账户|从您的银行卡|从你的银行卡|从零钱|从零钱通|从余额宝|从您的零钱|从您的余额宝|从你的余额宝|从您的储蓄卡|转出通知|汇出通知
zh-Hant: 轉出|匯出|支出|扣帳|付款方式|支付方式|由閣下戶口|從閣下戶口|從閣下儲蓄戶口|由您的帳戶|從您的帳戶|自您的帳戶|自帳號|由你的戶口|從你的戶口|從你的帳戶|自您帳戶|從您帳戶|由閣下賬戶|從閣下賬戶|從您的口袋|從口袋|已從閣下|已由閣下|網銀轉帳|行動銀行轉帳|網路銀行轉帳|轉出通知|匯出通知
ja: 出金|引落|口座より|口座から|お客さまの口座より|お客様の口座より|お客さまの口座から|お客様の口座から|普通預金口座より|普通預金口座から|残高から|残高より|カードから
ko: 출금|고객님 계좌에서|고객님의 계좌에서|회원님 계좌에서|내 계좌에서|계좌에서|통장에서|고객님의 카드로|고객님 카드로 결제|내 카드로|잔액에서
`);
exports.deposit = lines(`
am: አስገብተዋል|ተቀማጭ|ጥሬ ገንዘብ አስገብተዋል|ተቀማጭ ተደርጓል|ገንዘብ አስገብተዋል
mg: nametraka|nametraka lelavola|nametraka vola|fametrahana lelavola|fametrahana vola|petra-bola|napetraka
rw: wabikije|mwabikije|kubitsa|kubitsa amafaranga|umaze kubitsa
so: dhigatay|waxaad dhigatay|dhigaal|deebaaji|dhigasho|lacag dhigasho
my: သွင်းပြီးပါပြီ|ငွေသွင်း|ငွေသား သွင်း|ငွေသွင်းခြင်း|အပ်ငွေ|ငွေအပ်|ငွေသားသွင်း|ငွေသွင်းခဲ့ပါသည်
km: ដាក់សាច់ប្រាក់|ការដាក់សាច់ប្រាក់|ដាក់ប្រាក់|ការដាក់ប្រាក់|ដាក់ប្រាក់ចូលគណនី|ប្រាក់បញ្ញើ
lo: ຝາກເງິນ|ຝາກເງິນສົດ|ເງິນຝາກ|ນຳຝາກ|ຝາກເຂົ້າບັນຊີ|ຝາກເງິນສົດເຂົ້າ
tet: depózitu|depózitu osan|depozitu osan|depózitu osan kash|hatama osan|ita depozita|depozita
fil: deposito|nagdeposito ka|nadeposito|idineposito|na-deposit|nagdeposit ka|dineposit mo|hulog na cash|naihulog sa account mo|cash deposit
ms: deposit|deposit tunai|depositan|anda telah mendeposit|anda mendepositkan|deposit cek|simpanan tunai|setoran
ko: 현금 입금|현금입금|창구입금|창구 입금|예금|예입|무통장입금|현금을 입금
si: මුදල් තැන්පතුව|මුදල් තැන්පතුවක්|තැන්පතුවක්
ta: ரொக்க டெபாசிட்|பண டெபாசிட்
bn: নগদ জমা|নগদ গ্রহণ|nogod grohon|nogod joma
ne: नगद जम्मा|नगद बुझाउनुभयो
mr: भरलेली रोख रक्कम|भरलेली रोख|रोख जमा|रोख रक्कम भरली|रोख रक्कम जमा
hi: कैश डिपॉज़िट|कैश डिपॉजिट|नकद जमा|cash jama|naqad jama
ur: کیش ڈپازٹ|نقد جمع|جمع کرائے|جمع کروائے
fa: وجه نقد در شعبه|پول نقد جمع|جمع نقدی|سپرده گذاری|واریز نقدی
hy: կանխիկով|համալրվել է կանխիկով
ka: თანხის შეტანა|tanxis shetana|tankhis shetana|შეიტანეთ|sheitanet|აპარატიდან შეიტანეთ|aparatidan sheitanet
mn: бэлнээр тушаалаа|belneer tushaalaa|тушаалаа|tushaalaa|орлого хийлээ|orlogo hiilee
tg: тавассути терминал|нақд андохтед|накд андохтед
tk: töleg terminaly arkaly|nagt goýduňyz
ky: терминалдан|накталай киргиздиңиз|накталай киргиздиниз|толуктоо
az: nağd əlavə|nağd mədaxil|terminal vasitəsilə
mk: депозит|depozit|депозит на готовина|depozit na gotovina|уплата на готовина|uplata na gotovina|положивте|polozivte|положено|polozeno|уплатен банкомат|uplaten bankomat|на уплатен банкомат|na uplaten bankomat
cnr: polog|polog gotovine|gotovinski polog|uplata gotovine|depozit gotovine|položili ste|položeno|uplatni bankomat|uplatno-isplatnom bankomatu|uplatno-isplatni bankomat|gotovine položeno|na blagajni
bs: polog|polog gotovine|gotovinski polog|uplata gotovine|depozit gotovine|položili ste|položeno|uplatni bankomat|uplatno-isplatnom bankomatu|uplatno-isplatni bankomat|gotovine položeno|na blagajni
is: innlögn reiðufjár|reiðufjárinnlögn|innlögn í hraðbanka
pap: depósito di sèn kèsh|deposito di placa cash|depósito kèsh|depósito na bankomátiko|deposito na bankomatico
ht: depo lajan kach|depo kach|depo lajan
en: deposit|cash deposit|direct deposit|cheque deposit|check deposit|mobile deposit|cash-in|cash in
es: deposito|consignacion|ingreso
ca: ingres|diposit
pt: deposito
fr: depot|versement|remise de cheque
it: versamento|accredito
ro: depunere|alimentare|depunere numerar|depunere de numerar|ATM-ul multifuncțional|ATM multifuncțional|ați depus|ai depus
de: einzahlung|bareinzahlung
nl: storting|cash ingestoken|cash gestort|contant gestort|cashstorting|contante storting|geldstorting|ingestoken aan de automaat|gestort aan de automaat|gestort bij de automaat
af: deposito|kontantdeposito|gedeponeer|inbetaal|kontant inbetaal|jy het gedeponeer
sv: insattning|insättning registrerad|kontantinsättning|kontantinsättning registrerad|insättningsautomat|insättning i automat
nb: innskudd|kontantinnskudd|innskudd i automat|innskuddsautomat|kontanter satt inn
da: indbetaling|kontantindbetaling|kontantindsættelse|indsættelse|indsat i automaten|indbetaling i automat
fi: talletus|pano|käteistalletus|talletusautomaatti|talletusautomaatilla|talletit
et: sissemakse|sularaha sissemakse|sissemakse automaadis|sularaha kontole
lv: iemaksa|skaidras naudas iemaksa|iemaksājāt|iemaksa bankomātā|iemaksa filiālē
lt: inesimas|grynųjų įnešimas|grynųjų pinigų įnešimas|įnešėte|įnešta|įnešimas bankomate|grynųjų įmokėjimas
pl: wplata|wpłata gotówki|wpłata gotówkowa|wpłatomat|wpłatomacie|wpłata we wpłatomacie|wpłata w oddziale|wpłata w placówce|wpłata w kasie|gotówką na konto|wpłaciłeś|wpłaciłaś|wpłacono gotówkę|wplaty|wplate
cs: vklad|vklad hotovosti|hotovostní vklad|vkladomat|vkladovém bankomatu|vklad v hotovosti|vložil jste|vložila jste|vložili jste
sk: vklad|vklad hotovosti|vklad v hotovosti|hotovostný vklad|vkladomat|vložili ste
sl: polog|polog gotovine|gotovinski polog|položili ste|položeno|prek bankomata
hr: polog|uplata gotovine|polog gotovine|gotovinski polog|depozit gotovine|položili ste|položeno|uplatni bankomat|uplatno-isplatnom bankomatu|uplatno-isplatni bankomat|gotovine položeno|na blagajni
sr: polog|uplata pazara|уплата готовине|полог|polog gotovine|полог готовине|gotovinski polog|готовински полог|uplata gotovine|depozit gotovine|депозит готовине|položili ste|положили сте|položeno|положено|uplatni bankomat|уплатни банкомат|uplatno-isplatnom bankomatu|уплатно-исплатном банкомату|uplatno-isplatni bankomat|уплатно-исплатни банкомат|gotovine položeno|готовине положено|na blagajni|на благајни
bg: вноска|внасяне|вноска на каса|vnoska na kasa|вноска в брой|vnoska v broy|внасяне в брой|vnasyane v broy|внасяне на банкомат|vnasyane na bankomat|внесохте|vnesohte|депозирахте|depozirahte|депозит в брой|depozit v broy
sq: depozite|depozitim|depozitë|depozitim cash|derdhje|derdhje në arkë|u derdhën në arkë|keni depozituar|në arkë
el: καταθεση|κατάθεση|κατάθεση μετρητών|καταθέσατε|μέσω ΑΠΣ|μέσω ΑΤΜ
hu: befizetes|keszpenzbefizetes|készpénzbefizetés|készpénz befizetés|befizettél|befizetés ATM-be|befizetős ATM|pénzbefizetés|készpénzbefizetés automatában
ru: пополнение|внесение|взнос наличных|popolnenie|vnesenie sredstv|vnesenie nalichnyh|vnesenie nalichnykh|vnesenie|vznos nalichnyh|внесение через терминал|vnesenie cherez terminal|внесение через инфокиоск|vnesenie cherez infokiosk|приняли наличные|prinyali nalichnye|priniali nalichnye|наличные приняты|nalichnye prinyaty|nalichnye priniaty|взнос наличными|vznos nalichnymi|пополнение наличными|popolnenie nalichnymi|вы внесли|vy vnesli|внесены наличные|vneseny nalichnye|через терминал|cherez terminal|через инфокиоск|cherez infokiosk
uk: поповнення|внесення|внесення готівки|vnesennya hotivky|внесено готівку|vneseno hotivku|внесок готівкою|vnesok hotivkoyu|поповнення готівкою|popovnennya hotivkoyu|прийняли готівку|pryynyaly hotivku|готівку прийнято|hotivku pryynyato|через термінал|cherez terminal|через касу|cherez kasu
kk: толықтыру|терминал арқылы|терминал аркылы|қолма-қол енгіздіңіз|колма-кол енгиздиниз|толыктыру
uz: to'ldirish|тўлдириш|kassasi orqali|кассаси орқали|naqd pul kiritildi|нақд пул киритилди|terminal orqali|терминал орқали
tr: para yatirma|yatirma|para yatırma|para yatırdın|nakit yatırma|nakit yatırıldı|nakit girişi|şube nakit girişi|yatırma işlemi|nakit yatırdınız|yatırdın|yatırdınız|yatırıldı|yatırılmıştır
ar: ايداع|ايداع نقدي|اودعت|اودعتم|وضعتم|وضعتي|تم ضخ|نقدا في حسابك|نقدا في حسابكم|حطيت|نقدا بالشباك|نقدا بالفرع
he: הפקדה|הפקדת|הפקדת מזומן|הפקדת שיק|הפקדתם
id: setor|setoran|setor tunai|setoran tunai|penyetoran|setoran awal|setor uang|anda menyetor|kamu setor|anda telah menyetor|kamu menyetor
vi: nap tien|nop tien|nộp tiền mặt|gửi tiền mặt|nộp tiền vào tài khoản|bạn đã nộp|quý khách đã nộp|nộp tiền tại
th: ฝากเงิน|เงินฝาก|ฝากเงินสดเข้า|ฝากเงินสำเร็จ|ฝากเงินเข้า|นำฝาก|ฝากเช็ค|ฝากเงินแล้ว
zh-Hans: 存款|存现|现金存款|柜面存款|atm存款|现金存入
zh-Hant: 存款|存現|現金存款|atm存款|現金存入|臨櫃存款|櫃檯存款|無卡存款
ja: お預け入れ|預入|現金お預け入れ|現金預入|お預入れ|現金入金|atm入金|atmお預け入れ
sw: kuweka|umeweka pesa|umeweka fedha|umeweka pesa taslimu|umeweka taslimu|amana|kuweka fedha|kuweka taslimu|uwekaji wa fedha|uwekaji wa pesa|uwekaji fedha
`);

/** Extra words for the sheets' own meanings. */
exports.add = {
  dateBefore: lines(`
af: datum|op|vandag
am: ቀን|ዛሬ|በቀን|በ
mg: daty|ny|androany
rw: ku itariki|ku itariki ya|ku wa
so: taariikhda|taar
sw: mnamo|tar|tar.|siku ya|mnamo tarehe
my: အချိန်|နေ့ရက်|ရက်နေ့|နာရီ
km: ម៉ោង|វេលាម៉ោង|វេលា|កាលពីថ្ងៃទី|នៅថ្ងៃទី|ពេលវេលា
lo: ເວລາ|ວັນທີ|ເມື່ອວັນທີ|ວັນເວລາ|ໃນວັນທີ
tet: tuku|loron|data|oras|iha loron
fil: petsa|oras|noong|nitong|alas|sa petsang
th: เวลา|ณ เวลา|วันเวลา|เมื่อวันที่|ในวันที่|ณ วันที่
vi: lúc|vào lúc|thời gian|ngày gd|thời điểm|lúc giờ
ms: masa|jam|pukul|tkh|pada tarikh|hari
id: pukul|waktu|pd tgl|pada tanggal|pada tgl|tgl.|pada pukul|pada jam|hari
ko: 거래일시|거래 일시|거래일|승인일시|결제일시|이용일시|사용일시|이체일시|입금일시|출금일시|날짜|시간|일자
ja: ご利用日|ご利用日時|お取引日|お取引日時|利用日時|取引日時|決済日時|支払日時|日付|時刻|お引き落とし日時|振込日|入金日
zh-Hant: 交易日|交易日期|消費日期|消費時間|刷卡時間|時間|生效日期|入帳日|轉帳時間
zh-Hans: 交易时间|交易日期|支付时间|付款时间|转账时间|到账时间|日期|时间
si: දින|වේලාව
ta: நேரம்
bn: সময়
ne: समय
mr: वेळ|वेळी
hi: तारीख|तारीख़|समय|tarikh
ur: تاریخ|مورخہ|وقت|بتاریخ
he: תאריך|בתאריך|ביום|שעה|בשעה
hy: ամսաթիվ|ժամ
ka: თარიღი|tarigi|tarighi|დრო|dro
mn: огноо|ognoo
tg: вақт|вакт|сана|рӯз|руз
tk: sene|wagty
uz: sana|сана|vaqti|вақти
ky: убактысы|күнү|куну
kk: күні|куни|уақыты|уакыты
az: tarix|tarixi
`),
  cashback: lines(`
af: rente|rente verdien|spaarrente|rente van|kontant terug|kontant-terug
am: ወለድ|የቁጠባ ወለድ|ትርፍ|የቁጠባ ትርፍ|ወለድዎ
mg: zanabola|zana-bola|zanabolan'ny tahiry|zanabolanao|tombom-bola
rw: inyungu|inyungu ku bwizigame|inyungu ku bwizigame bwawe|inyungu z'ubwizigame
so: faa'iido|faa'iidada|faa'iidada kaydka|macaash|macaashka|dib u celin ah
sw: gawio|gawio lako|riba|riba yako|riba ya akiba|faida|faida yako|faida ya akiba|riba iliyopatikana
my: စုငွေအတိုး|အတိုးငွေ|အတိုး|အပ်ငွေအတိုး|စုငွေအတိုးငွေ|လစဉ်အတိုး|အမြတ်ဝေစု
km: ចំណេញការប្រាក់|ការប្រាក់|ការប្រាក់សន្សំ|ការប្រាក់ប្រចាំខែ|ការប្រាក់បញ្ញើ|ភាគលាភ|ប្រាក់រង្វាន់ត្រឡប់
lo: ດອກເບ້ຍ|ດອກເບ້ຍປະຈຳເດືອນ|ດອກເບ້ຍເງິນຝາກ|ດອກເບ້ຍຮັບ|ເງິນປັນຜົນ|ດອກເບ້ຍເດືອນນີ້
tet: juru|juru poupansa|juru depózitu|juru fulan|osan-funan|dividendu|juru kreditadu
fil: interes|tubo|interest|interes sa ipon|kinita|kinita ng ipon|cash back|dibidendo|interest sa savings|kinitang interes
th: ดอกเบี้ยเดือนนี้|ดอกเบี้ยเงินฝาก|ดอกเบี้ยออมทรัพย์|ดอกเบี้ยรับ|ดอกเบี้ยเข้า|รับดอกเบี้ย|จ่ายดอกเบี้ย|เงินปันผล|ดอกเบี้ยสุทธิ|ผลตอบแทน|เครดิตเงินคืนเข้า
vi: lãi tiết kiệm|lãi tiền gửi|trả lãi tiền gửi|trả lãi tiết kiệm|lãi nhập gốc|tiền lãi|lãi suất tiền gửi|lãi tháng|lãi cuối kỳ|lãi hàng ngày|cổ tức|sinh lời|tiền lời|lãi không kỳ hạn|lãi ngày|lãi tài khoản|trả lãi tháng|trả lãi không kỳ hạn|trả lãi định kỳ
ms: keuntungan simpanan|keuntungan bagi akaun|keuntungan bulanan|keuntungan akaun|agihan keuntungan|kadar keuntungan|dividen|hibah|hibah bulanan|faedah simpanan|faedah bulanan|faedah diterima|faedah|pulangan pelaburan|keuntungan
id: bunga tabungan|bunga deposito|bunga simpanan|bunga bulan ini|bunga rekening|bunga bank|kredit bunga|bunga harian|bunga bersih|jasa giro|bagi hasil|imbal hasil|dividen|hasil investasi|bunga bulanan|bunga kantong|bunga bulan
ko: 예금이자|이자 지급|적금이자|배당금|포인트 적립|캐시백 적립|캐쉬백|페이백|리워드|이자입금
ja: お利息|利息|預金利息|普通預金利息|配当金|ポイント付与|キャッシュバック特典|先月分の特典|特典ポイント
zh-Hant: 刷卡現金回饋|簽賬回贈|消費回贈|現金回贈|回饋金|利息收入|存款利息|活存利息|定存利息|結息|股息|股利|配息|現金獎賞|獎賞錢|回饋入帳
zh-Hans: 现金奖励|返现金|存款利息|结息|利息收入|分红|股息|消费返现|现金返还|理财收益|昨日收益|收益到账
si: පොලිය|පොලී|ලාභාංශ
ta: வட்டி|காலாண்டு வட்டி|ஈவுத்தொகை
bn: মুনাফা|সুদ|লভ্যাংশ|munafa
ne: ब्याज|त्रैमासिक ब्याज|लाभांश
mr: व्याज|लाभांश|vyaj
hi: ब्याज|तिमाही ब्याज|लाभांश|byaj
ur: منافع|ماہانہ منافع
fa: سود|سود سپرده|سود علی الحساب|مفاد|مفاد حساب
he: ריבית|ריבית על הפיקדון|ריבית זכות|קאשבק|החזר קאשבק
ar: ارباح|الارباح|فوائد|الفوائد|ارباح الوديعه|ارباح شهريه|مكافاه|المكافاه|عوائد الوديعه|عوائد حسابك|عوائد شهريه|توزيع عوائد
hy: տոկոսներ|ավանդի տոկոսներ|քեշբեք
ka: საპროცენტო სარგებელი|saprocento sargebeli|saprotsento sargebeli|სარგებელი|sargebeli|პროცენტი|procenti|protsenti|ქეშბექი|qeshbeqi|keshbeki
mn: хадгаламжийн хүү|hadgalamjiin huu|хүү|huu|буцаан олголт|butsaan olgolt
tg: фоиз|фоизи пасандоз|кэшбэк
tk: göterim|göterimi|goýum göterimi|keşbek
uz: keshbek|кешбек|foiz|фоиз|foizlar|фоизлар|omonat foizi|омонат фоизи
ky: аманат пайызы|пайыз|кэшбэк
kk: сыйақы|сыйакы|депозит сыйақысы|депозит сыйакысы|кешбэк
az: keşbek|keşbeki|əmanət faizi|faiz|faizi
tr: faiz|faizi|faiz getirisi|getiri|getirin|mevduat faizi|nakit iade|para puan|parapuan
uk: відсотки на залишок|vidsotky na zalyshok|відсотки за депозитом|vidsotky za depozytom|проценти на залишок|protsenty na zalyshok|проценти за депозитом|protsenty za depozytom|нараховано відсотки|narakhovano vidsotky|виплата відсотків|vyplata vidsotkiv|капіталізація|kapitalizatsiya|капіталізація відсотків|kapitalizatsiya vidsotkiv
ru: проценты на остаток|procenty na ostatok|protsenty na ostatok|проценты по вкладу|procenty po vkladu|protsenty po vkladu|проценты по счету|procenty po schetu|protsenty po schetu|проценты по депозиту|procenty po depozitu|protsenty po depozitu|процентный доход|procentnyy dohod|protsentnyi dokhod|капитализация процентов|kapitalizaciya procentov|kapitalizatsiia protsentov|выплата процентов|vyplata procentov|vyplata protsentov|начислены проценты|nachisleny procenty|nachisleny protsenty|доход по вкладу|dohod po vkladu|dokhod po vkladu|возврат части покупок|vozvrat chasti pokupok
lt: palūkanos|palūkanų|palūkanos už indėlį|pinigų grąžinimas už pirkinius
lv: procenti|procentus|krājkonta procenti|naudas atmaksa par pirkumiem
et: intress|hoiuse intress|kogumiskonto intress|intressid|raha tagasi ostudelt
el: τόκοι|τόκων|πιστωτικοί τόκοι|τόκοι εξαμήνου|επιβράβευση
sq: interes|interesi|interesi i muajit|interesi mujor
bg: лихва|lihva|лихвата|lihvata|кешбек|keshbek|върнати пари от покупка|varnati pari ot pokupka
mk: камата|kamata|кешбек|kesbek
sl: obresti|obresti na varčevanju|pripis obresti|vračilo ob nakupu
cnr: kamata|kamate|kamatu|kamata na štednju|keš bek|povrat na kupnje|na štednju smo vam dopisali|dopisali smo vam|vratili smo vam|kamata na oročenu štednju
sr: kamata|камата|kamate|камате|kamatu|камату|kamata na štednju|камата на штедњу|keš bek|кеш бек|povrat na kupnje|поврат на купње|na štednju smo vam dopisali|на штедњу смо вам дописали|dopisali smo vam|дописали смо вам|vratili smo vam|вратили смо вам|kamata na oročenu štednju|камата на орочену штедњу
bs: kamata|kamate|kamatu|kamata na štednju|keš bek|povrat na kupnje|kamata na oročenu štednju
hr: kamata|kamate|kamatu|kamata na štednju|keš bek|povrat na kupnje|kamata na oročenu štednju
ro: dobândă|dobânda|bonificare dobândă|dobândă acumulată
hu: kamat|havi kamat|kamatjóváírás|megtakarításod|megtakarítása
sk: úroky|úrok|pripísané úroky|moneyback|z nákupov kartou sa vám vrátilo
cs: úroky|úrok|připsané úroky|spořicí účet vám vydělal
pl: odsetki|moneyback|odsetki od lokaty|odsetki z lokaty|odsetki od oszczędności|oszczędności zarobiły|zwrot za zakupy
is: innvextir|innlánsvextir|vaxtatekjur|arður|arðgreiðsla
fi: korkotuotto|talletuskorko|korkohyvitys|säästötilin korko|osinko|osinkotuotto|bonushyvitys
da: rentetilskrivning|renteindtægt|indlånsrente|renter tilskrevet|udbytte|bonusudbetaling
nb: renteinntekt|innskuddsrente|sparerenter|kreditrenter|utbytte|bonusutbetaling|kundeutbytte
sv: sparränta|ränteutbetalning|ränteintäkt|utdelning|återbäring|bonusutbetalning
nl: spaarrente|creditrente|cashback|dividend
de: Zinsgutschrift|Habenzinsen|Guthabenzinsen|Sparzinsen|Tagesgeldzinsen|Zinsertrag|Dividendengutschrift|Cashback-Gutschrift|Bonusgutschrift
pap: interes|interes di bo kuenta di spar
ht: enterè|enterè sou kanè epay
es: tu cashback|es tu cashback|cashback de|dinero de vuelta|devolución por compras|bonificación por compras
`),
  topup: lines(`
si: රීලෝඩ් කරන ලදී|රීලෝඩ් කළා|රීලෝඩ් සාර්ථකයි
es: recarga de tarjeta|recarga de cuenta|carga de tarjeta|carga de cuenta|has recargado|ha recargado|recarga celular|recarga de celular|recarga móvil
it: ricarica carta|ricarica conto|ricaricato|ricaricata|hai ricaricato|ricaricate|hai effettuato una ricarica
be: папаўненне рахунку|папаўненне карткі|папаўненне
af: lugtyd|lugtyd gelaai|data gelaai|gelaai|databundel gelaai|selfoonkrediet|voorafbetaalde lugtyd|data-bundel
am: የአየር ሰዓት|የአየር ሰዓት ተሞልቷል|ካርድ ተሞልቷል|ተሞልቷል|የሞባይል ካርድ|ጥቅል ገዝተዋል|ፓኬጅ|የኢንተርኔት ጥቅል|አየር ሰዓት
mg: fahana|fahan-kaonty|voavidy ny fahana|nividy fahana|crédit|nividy crédit|fahana finday|forfait
rw: inite|inite zaguzwe|waguze inite|amayinite|ama unite|wongereye inite|airtime|me2u|paki ya interineti|paki
so: hadal|hadal ah|waxaad ku shubatay|waxaad iibsatay hadal|hadalka|kaarka hadalka|airtime|xirmo|xirmada internetka|internet ah|data ah|ugu shubtay|ku shubtay|ku shubatay|ugu shubatay|waxaad ku shubtay|waxaad ugu shubtay
sw: salio la simu|umenunua salio|umenunua vocha|umenunua bando|umenunua kifurushi|umeongeza salio|umejaza salio|kujaza salio|muda wa hewani|umenunua muda wa maongezi|kifurushi cha|airtime|bando la|bando la intaneti|umejiunga na bando
my: ဖုန်းငွေဖြည့်|ငွေဖြည့်သွင်း|ဖုန်းဘေလ်|ဘေလ်ဖြည့်|ဖုန်းကတ်|ဒေတာဝယ်|ငွေဖြည့်ခြင်း|ငွေဖြည့်ကတ်
km: បញ្ចូលលុយ|បញ្ចូលទឹកប្រាក់ទូរស័ព្ទ|កាតទូរស័ព្ទ|បញ្ចូលប្រាក់ទូរស័ព្ទ|បញ្ចូលប្រាក់|បញ្ចូលប្រាក់ក្នុងកាបូប
lo: ເຕີມເງິນໂທລະສັບ|ເຕີມໂທລະສັບ|ຕື່ມເງິນໂທລະສັບ|ເຕີມເງິນມືຖື|ເຕີມເນັດ|ເຕີມມູນຄ່າ|ຕື່ມມູນຄ່າ|ເຕີມເງິນເຂົ້າ
tet: pulsa|karrega pulsa|karrega saldu|karrega telemovel|recarga|rekarga|karregamentu|top up|top-up|sosa pulsa|pulsa dadus
fil: cash-in|cash in mula|top up|top-up|niloadan mo|load para sa|prepaid load|eload|e-load|na-load na|load na|na-cash in|paload
th: เติมเงินมือถือ|เติมมือถือ|เติมเงินวอลเล็ท|เติมเน็ต|เติมเงินเข้า|เติมเงินทางด่วน|เติมเกม
vi: nạp điện thoại|nạp tiền điện thoại|nạp thẻ điện thoại|nạp thẻ cào|nạp vào ví|nạp tiền vào ví|nạp tiền ví|nạp data|nạp tài khoản|nạp tiền vào thẻ|tiền điện thoại|nạp tiền đt|mua thẻ cào|mua mã thẻ|thẻ cào
ms: top up|top-up|muat semula|isi semula|tambah nilai prabayar|kredit prabayar|prabayar|tambah nilai telefon|isi baki|tambah baki|muat naik baki|tambah nilai baki
id: top-up|isi pulsa|beli pulsa|paket data|beli paket data|isi kuota|isi token|isi saldo e-money|isi e-money|isi kartu|pengisian saldo|pengisian pulsa|top up saldo|topup saldo|top-up saldo
ko: 충전 완료|충전완료|충전되었습니다|충전됐어요|충전했어요|충전했습니다|자동충전|휴대폰 충전
ja: 残高チャージ|オートチャージ|チャージ額|チャージされました|チャージが完了
zh-Hant: 儲值成功|加值成功|增值成功|手機儲值|話費儲值|悠遊卡加值|自動加值|錢包增值|電話增值
zh-Hans: 话费充值|手机充值|充值话费|充值成功|余额充值|钱包充值|交通卡充值
bn: রিচার্জ হয়েছে|মোবাইল রিচার্জ|রিচার্জ সফল|রিচার্জ করেছেন|রিচার্জ করা হয়েছে
ne: मोबाइल टपअप|मोबाइल रिचार्ज|वालेटमा लोड|लोड गर्नुभयो
mr: वॉलेट रिचार्ज|वॉलेटमध्ये टाकले|मोबाइल रिचार्ज|टॉप-अप
hi: रिचार्ज किया|रिचार्ज हो गया|वॉलेट रिचार्ज|वॉलेट में डाले|वॉलेट में जोड़े|मोबाइल रिचार्ज|फास्टैग रिचार्ज|का रिचार्ज किया|रिचार्ज सफल|रिचार्ज किया गया
ur: بیلنس لوڈ|ری چارج|موبائل ریچارج|ریچارج|ایزی لوڈ|موبائل لوڈ
fa: شارژ سیم کارت|شارژ خط|شارژ همراه|شارژ تلفن|کریدت|کریدت تیلفون|کریدت تلفن|شارژ کیف پول|شارژ شد|sharj|شارژ حساب
he: הטענה|הטענת|הטענת טוקמן|טוקמן|הטענת ארנק|הטענת יתרה|הוטען|הוטענה|נטען|נטענה|הוטענו|טעינת כרטיס|טעינת חשבון|טעינת ארנק|טענת|נטענו
ar: شحن|شحنت|شحنتم|شحنتي|تم الشحن|شحنت رصيد|شحن خط|شحن الخط|شحن الجوال|شحن الموبايل|تعبئه|تعبئه الهاتف|تعبئه الخط|عبات|عباتم|عبيت|عبيتو|كرت شحن|كارت شحن|كارت اسياسيل|كارت زين|كارت كورك|كارت رصيد|كرت رصيد|بطاقه شحن|رصيد الهاتف|رصيد الموبايل|رصيد الجوال|رصيد المكالمات|تمويل المحفظه|تمويل محفظتك|تزويد المحفظه|تزويد محفظتك|شحن محفظتك|تعبئه المحفظه|تعبئه محفظتك|تغذيه محفظتك|شحن البطاقة|تعبئة المحفظة|تغذية الحساب|تغذية المحفظة|شحن محفظة
hy: լիցքավորվեց|լիցքավորվել է|հեռախոսահամարը լիցքավորվեց|լիցքավորում|համալրվել է|համալրեցիք|հաշվի համալրում|քարտի համալրում|լիցքավորեցիք
ka: მობილურის ბალანსი|mobiluris balansi|ბალანსის შევსება|balansis shevseba|შეივსო|sheivso|შევსება|shevseba|ანგარიშის შევსება|angarishis shevseba|ბარათის შევსება|baratis shevseba
mn: цэнэглэгдлээ|tseneglegdlee|цэнэглэлээ|tseneglelee|цэнэглэлт|tseneglelt|нэгж|negj|дугаар цэнэглэлт|dugaar tseneglelt|хэтэвч цэнэглэгдлээ|hetevch tseneglegdlee|хэтэвчээ цэнэглэлээ|hetevchee tseneglelee|хэтэвч цэнэглэлээ|hetevch tseneglelee|данс цэнэглэлт|dans tseneglelt|дансны цэнэглэлт|dansny tseneglelt
tg: тавозуни мобилӣ|тавозуни мобили|пур кардани тавозун|тавозуни телефон|пур шуд|пур карда шуд|пур кардед|пур кардани ҳисоб|пур кардани хисоб|пур кардани корт
tk: balansyňyz doldy|balans doldurmak|balansyňyz dolduryldy|balans doldy|hasabyňyz doldy
uz: telefon raqamini to'ldirish|telefon raqamini toldirish|телефон рақамини тўлдириш|raqam balansi|рақам баланси|to'ldirildi|toldirildi|тўлдирилди|to'ldirdingiz|toldirdingiz|тўлдирдингиз|hisobni to'ldirish|hisobni toldirish|ҳисобни тўлдириш|kartani to'ldirish|kartani toldirish|картани тўлдириш
ky: бирдик|бирдик салынды|баланс толуктоо|толду|толуктадыңыз|толуктадыныз|толукталды|эсепти толтуруу|картаны толтуруу
kk: бірлік|бирлик|бірлік салынды|бирлик салынды|нөмірді толықтыру|номирди толыктыру|теңгерім толықтырылды|тенгерим толыктырылды|мобильді баланс|мобильди баланс|толықтырдыңыз|толыктырдыныз|толықтырылды|толыктырылды|шотты толтыру|картаны толтыру
az: nömrə balansı|nömrənin balansı|balans artırma|kontur|mobil balans|balansı yükləndi|yükləndi
tr: kontör|kontör yükleme|tl yükleme|bakiye yükleme|yüklendi|yükleme|yüklediniz|cüzdana yükleme|paket yükleme|kontör geldi|hesap yükleme|karta yükleme|kart yükleme
uk: поповнення мобільного|popovnennya mobilnoho|поповнення номера|popovnennya nomera|мобільний|mobilnyy|мобільний зв'язок|mobilnyy zvyazok|поповнено номер|popovneno nomer|номер поповнено|nomer popovneno|поповнили мобільний|popovnyly mobilnyy|поклали на телефон|poklaly na telefon|поповнення рахунку телефону|popovnennya rakhunku telefonu|ви поповнили|vy popovnyly|поповнили|popovnyly|мобільного зв'язку|mobilnoho zvyazku|оплата мобільного|oplata mobilnoho
ru: на телефон|na telefon|мобильная связь|mobilnaya svyaz|mobilnaia sviaz|оплата связи|oplata svyazi|oplata sviazi|сотовая связь|sotovaya svyaz|sotovaia sviaz|оплата сотовой связи|oplata sotovoy svyazi|oplata sotovoi sviazi|пополнение мобильного|popolnenie mobilnogo|пополнение номера|popolnenie nomera|пополнение счета телефона|popolnenie scheta telefona|единицы зачислены|edinicy zachisleny|edinitsy zachisleny|единицы|edinicy|edinitsy|положили на телефон|polozhili na telefon|пополнен номер|popolnen nomer|номер пополнен|nomer popolnen|баланс телефона пополнен|balans telefona popolnen|вы пополнили|vy popolnili|пополнили|popolnili|оплата мобильной связи|oplata mobilnoy svyazi|oplata mobilnoi sviazi|мобильной связи|mobilnoy svyazi|mobilnoi sviazi|мобильную связь|mobilnuyu svyaz|mobilnuiu sviaz|сотовой связи|sotovoy svyazi|sotovoi sviazi|сотовую связь|sotovuyu svyaz|sotovuiu sviaz
lt: papildymas|sąskaitos papildymas|išankstinio mokėjimo|telefono papildymas|numerio papildymas|papildytas numeris|pildyk|ežys|kortelės papildymas|papildėte|papildei|papildytas|papildėt
lv: priekšapmaksas|priekšapmaksas karte|priekšapmaksas numurs|sarunu laiks|papildināšana|numura papildināšana|papildināts|konta papildināšana|kartes papildināšana|papildināta|papildinājāt|papildināji|papildināts numurs
et: kõnekaart|kõnekaardi laadimine|laadimine|ettemaksukaart|kõneaeg|laetud|konto täiendamine|kaardi laadimine
el: ανανέωση|ανανέωση χρόνου ομιλίας|χρόνου ομιλίας|χρόνος ομιλίας|ανανέωση καρτοκινητού|καρτοκινητό|ανανεώθηκε|φόρτιση κάρτας|φόρτιση λογαριασμού
sq: rimbushje|rimbushje celulari|rimbushja|rimbushur|u rimbush|kartë parapagimi|parapagim|minuta|mbushje llogarie|mbushje karte|mbushja e llogarise
bg: зареждане|zarezhdane|зареден|zareden|заредихте номер|zaredihte nomer|зареждане на ваучер|zarezhdane na vaucher|ваучер|vaucher|предплатена карта|predplatena karta|зареждане на предплатена карта|zarezhdane na predplatena karta|презареждане|prezarezhdane|зареден кредит|zareden kredit|захранване на сметка|zahranvane na smetka|захранване на карта|zahranvane na karta|заредихте|zaredihte|заредена|zaredena|заредено|zaredeno|зареди|zaredi
mk: дополнување|dopolnuvanje|дополнет кредит|dopolnet kredit|дополнување кредит|dopolnuvanje kredit|дополна|dopolna|дополнет|dopolnet|дополнето|dopolneto|електронска дополна|elektronska dopolna|припејд|pripejd
sl: polnitev|polnitev računa|predplačniško|predplačniško številko|predplačniški račun|napolnili ste številko|napolnili ste|polnitev kartice
cnr: dopuna|dopunu|dopune|nadoplata|nadoplaćen|nadoplaćeno|dopuna kredita|elektronska dopuna|dopuna za broj|dopuna za pripejd broj|dopunjen kredit|dopunjeno|bon za mobitel|prepaid
sr: dopuna|допуна|dopunu|допуну|dopune|допуне|nadoplata|надоплата|nadoplaćen|надоплаћен|nadoplaćeno|надоплаћено|dopuna kredita|допуна кредита|elektronska dopuna|електронска допуна|dopuna za broj|допуна за број|dopuna za pripejd broj|допуна за припејд број|dopunjen kredit|допуњен кредит|dopunjeno|допуњено|bon za mobitel|бон за мобител|prepaid|препаид
bs: dopuna|dopunu|dopune|nadoplata|nadoplaćen|nadoplaćeno|dopuna kredita|elektronska dopuna|dopuna za broj|dopuna za pripejd broj|dopunjen kredit|dopunjeno|bon za mobitel|prepaid
hr: dopuna|dopunu|dopune|nadoplata|nadoplaćen|nadoplaćeno|dopuna kredita|elektronska dopuna|dopuna za broj|dopuna za pripejd broj|dopunjen kredit|dopunjeno|bon za mobitel|prepaid
ro: reîncărcare|reîncărcat|cont telefonic|reîncărcare telefon|reîncărcare cartelă|cartelă|cartela|credit telefonic|suplinire|suplinire cont|suplinire card|suplinirea contului|suplinirea cardului
hu: egyenlegfeltöltés|mobilfeltöltés|mobilegyenleg-feltöltés|mobilegyenleg|kártyafeltöltés|feltöltőkártya|telefonfeltöltés|telefon feltöltve|egyenleg feltöltés|számla feltöltés|számla feltöltése|kártya feltöltése|feltöltöttél|feltöltötted|feltöltötte|feltöltve
sk: dobitie|dobitie kreditu|kredit dobitý|dobitý kredit|dobitie telefónu|predplatená karta|predplatenka|dobitý|dobitie účtu|dobitie karty|dobili ste|dobil si|dobila si|dobité
cs: dobití|dobití kreditu|dobití telefonu|kredit dobit|kredit dobitý|dobit kredit|předplacená karta|předplacenka|dobití účtu|dobití karty|dobili jste|dobil jste|dobila jste|dobito|dobil jsi|dobila jsi
pl: doładowanie|doładowanie telefonu|doładowanie konta|telefon doładowany|doładowano telefon|doładowany telefon|doładowanie numeru|numer doładowany|doładowano numer|prepaid
is: inneign á síma|símainneign|áfylling|frelsi|fyllt á|var fyllt á|fyllt á síma|inneign bætt við
fi: puheaika|puheaikaa|prepaid-lataus|liittymän lataus|ladattiin puheaikaa|ladattu|on ladattu|ladattiin|prepaid-liittymään|liittymään ladattiin|prepaid-liittymään ladattiin|tilin lataus|kortin lataus
da: taletid|taletidskort|optankning|tanket op|fyldt op|er fyldt op|er tanket op|opfyldning af konto|opfyldning af kort
nb: kontantkort|kontantkortet|ringetid|påfyll|påfylling|fylt opp med ringetid|fylt opp|fylt på|er fylt opp|er fylt på|fylles opp
sv: kontantkort|kontantkortsladdning|laddning av kontantkort|saldo har fyllts på|påfyllning|fyllts på|fylldes på|har fyllts på|påfylld|laddad|laddat|påfyllning av konto|påfyllning av kort|kontopåfyllning
nl: beltegoed|belkrediet|beltegoed opgeladen|opgeladen|herladen|opgewaardeerd|opwaardering|herlading
de: Guthaben aufgeladen|aufgeladen|Aufladung|Handyaufladung|Guthabenaufladung|Prepaid-Aufladung|Handyguthaben|kontoaufladung|kartenaufladung
pap: rekarga di selular|recarga di celular|rekarga
ht: rechaj telefòn|rechaj|minit
ca: recàrrega de mòbil|recàrrega del mòbil
fr: crédit d'appel|recharge gsm|recharge mobile|recharge téléphonique|crédit de communication|rechargé|rechargée|rechargés|rechargées|rechargee|recharge effectuée|chargement|chargement carte|chargement de carte|chargement de votre carte|chargement de la carte|chargement compte|chargement de votre compte|chargement effectué|vous avez rechargé|avez rechargé|crédit téléphonique
pt: carregamento de telemóvel|recarga de celular|recarga de telemóvel|recarga de crédito|compra de crédito|recarga|crédito feita|crédito de telemóvel|carregamento de conta|carregamento de cartão|recarga de cartão|recarregou|recarregado|recarregada|recarregaste|você recarregou|recarga celular
en: airtime|top-up|phone credit|mobile credit|jazz load|easyload|easy load|mobile load|recharge|you top-uped|you topped-up|you topuped
`),
  neutralDone: lines(`
is: tókst
ar: تم قيد
my: ခွင့်ပြုပြီးပါပြီ|အတည်ပြုပြီးပါပြီ|အောင်မြင်ပါသည်|ပြီးစီးပါပြီ|ဆောင်ရွက်ပြီးပါပြီ
km: បានសម្រេច|រួចរាល់|បានបញ្ចប់|បានជោគជ័យ|ត្រូវបានដំណើរការ|ត្រូវបានយល់ព្រម|ត្រូវបានបញ្ជាក់|បានបញ្ជាក់
lo: ໄດ້ຮັບການອະນຸມັດແລ້ວ|ໄດ້ຮັບການອະນຸມັດ|ໄດ້ຮັບອະນຸມັດ|ຮຽບຮ້ອຍແລ້ວ|ຢືນຢັນແລ້ວ|ສຳເລັດແລ້ວ|ດຳເນີນການແລ້ວ
tet: aprovadu|aprova ona|aprova tiha|hetan ona aprovasaun|hetan aprovasaun|konfirmadu|konfirma ona|prosesa ona|remata ona|kompleta ona|susesu
fil: na-approve|na-approve na|na-confirm|tapos na|kumpleto na|nakumpleto na|na-process na|naproseso na|matagumpay na|na-verify
vi: đã hoàn tất|đã hoàn thành|đã thành công|đã được xác nhận|đã được duyệt|đã được phê duyệt|đã được chấp thuận|đã được xử lý|đã được thực hiện
ms: telah berjaya|telah selesai|sudah selesai|telah diluluskan|telah disahkan|sudah diluluskan|telah diproses|telah dihantar
id: terverifikasi|sudah terverifikasi|telah terverifikasi|telah dikonfirmasi|sudah dikonfirmasi|telah berhasil|sudah berhasil|telah disetujui|sudah disetujui|telah selesai|sudah selesai|telah dikirim|telah tercatat
fr: sont chez|est chez|est arrivé chez|sont arrivés chez|bien arrivé chez|bien arrivés chez|transféré|transférés|transférée|transférées|viré|virés|virée|virées|envoyé|envoyés|envoyée|envoyées|versé|versés|versée|versées
es: llegó a|llegaron a|ya llegó a|ya llegaron a|ha llegado a|han llegado a|entregado a|entregados a
pt: chegou a|chegaram a|já chegou a|já chegaram a|entregue a|entregues a
en: remitted to|has been remitted to|was remitted to|reached|has reached|have reached|is with|landed with|has landed with|arrived with|delivered to|has been delivered to|was delivered to|moved from your account|moved out of your account|moved from your savings|moved from your checking|moved from your current account|moved to your other account|moved into your other account|moved to your savings|moved into your savings|moved to your checking|moved to your current account
pl: opłacona|opłacone|opłacony|opłacono
cs: odeslali|jsme odeslali
fi: lähetettiin
sv: betalades|betaldes
tr: aktarıldı|aktarılmıştır
`),
  bill: lines(`
af: munisipale rekening|munisipale|krag|voorafbetaalde krag|kragbewys|waterrekening|kragrekening|belasting|huur|huurgeld|skoolgeld|skoolfonds|versekering|versekeringspremie|premie|elektrisiteit|lisensie|rekening vereffen|telefoonrekening
am: የመብራት ሂሳብ|የውሃ ሂሳብ|የስልክ ሂሳብ|የኤሌክትሪክ|የመብራት|የውሃ|ግብር|የግብር ክፍያ|የቤት ኪራይ|ኪራይ|የትምህርት ቤት ክፍያ|የትምህርት ክፍያ|መብራት|ቀረጥ|የኢንሹራንስ|ኢንሹራንስ
mg: faktiora jiro|faktiora rano|jiro sy rano|faktioranao|hetra|ny hetra|hofan-trano|saram-pianarana|sokajin'ny hetra|fiantohana
rw: amashanyarazi|umusoro|imisoro|fagitire y'amazi|fagitire y'amashanyarazi|fagitire ya|fagitire yawe|ubukode|amafaranga y'ishuri|minerivali|ubwisungane|mituweli|ubwishingizi|umuriro w'amashanyarazi
so: biilka korontada|biilka biyaha|biilka internetka|biilka taleefanka|biilkaaga|korontada|koronto|canshuur|canshuurta|cashuur|cashuurta|kirada guriga|kirada|fiiga iskuulka|lacagta iskuulka|caymis
sw: stima|umeme|bili ya umeme|bili ya maji|bili ya stima|bili yako|malipo ya bili|malipo ya stima|malipo ya umeme|malipo ya maji|malipo ya kodi|kulipa bili|kodi ya nyumba|kodi ya pango|karo|karo ya shule|ada ya shule|bima|bima ya afya|malipo ya bima|leseni
my: မီတာခ|ရေဖိုး|ရေခွန်|လျှပ်စစ်မီတာခ|အင်တာနက်ဘေလ်|ဖုန်းဘေလ်|အိမ်ငှားခ|ကျောင်းလခ|အာမခံကြေး|အာမခံ|အခွန်|အမှိုက်ခွန်|ဘေလ်ပေးချေမှု|ဘေလ်ဆောင်|ဝင်ငွေခွန်|ကျောင်းစရိတ်
km: ថ្លៃអគ្គិសនី|អគ្គិសនី|ថ្លៃអ៊ីនធឺណិត|ថ្លៃអ៊ីនធឺណែត|ថ្លៃទូរស័ព្ទ|ថ្លៃផ្ទះ|ថ្លៃឈ្នួលផ្ទះ|ថ្លៃសាលា|ថ្លៃសិក្សា|ធានារ៉ាប់រង|បង់វិក្កយបត្រ|វិក័យប័ត្រ|បង់ថ្លៃភ្លើង|បង់ថ្លៃទឹក|ថ្លៃជួល|ពន្ធដារ|ថ្លៃសម្រាម
lo: ຄ່າໄຟ|ໃບບິນຄ່າໄຟ|ຄ່ານ້ຳ|ໃບບິນຄ່ານ້ຳ|ຄ່າອິນເຕີເນັດ|ຄ່າໂທລະສັບ|ຄ່າໂທ|ໃບບິນ|ຄ່າເຊົ່າ|ຄ່າຮຽນ|ຄ່າປະກັນໄພ|ປະກັນໄພ|ພາສີ|ຄ່າເທີມ|ປະກັນສັງຄົມ|ຊຳລະໃບບິນ|ຄ່າປັບໃໝຈາລະຈອນ|ຄ່າເຊົ່າເຮືອນ
tet: eletrisidade|ahi|bee|fatura|fatura bee|fatura ahi|selu ahi|selu bee|internet mensal|telefone|seguru|impostu|imposto|aluga uma|renda uma|propina|eskola|pagamentu eletrisidade|pagamentu bee|kontribuisaun|seguransa sosiál
fil: kuryente|bill sa kuryente|bill sa tubig|tubig|meralco bill|bill ng kuryente|bill ng tubig|internet bill|renta|upa|matrikula|tuition|buwis|amilyar|hulog sa sss|kontribusyon|insurance|philhealth|pag-ibig|bill sa internet|bill sa telepono|bayad sa kuryente|bayad sa tubig|bayad sa upa
th: ค่าน้ำประปา|ค่าไฟฟ้า|ค่าเน็ต|ค่ามือถือ|บิลค่าไฟ|บิลค่าน้ำ|ค่าโทร|ค่าประกัน|เบี้ยประกัน|ค่าเช่า|ค่าเทอม|ค่าส่วนกลาง|ภาษี|ค่าปรับจราจร|ประกันสังคม|ค่าหอ|ค่าห้อง|เบี้ยประกันภัย|ค่าเล่าเรียน|ค่าบริการมือถือ|บิลโทรศัพท์
vi: cước điện thoại|cước internet|cước di động|cước viễn thông|hóa đơn điện|hóa đơn nước|hóa đơn tiền điện|hóa đơn tiền nước|hóa đơn internet|hoá đơn điện|hoá đơn nước|tiền internet|tiền nhà|tiền thuê nhà|tiền mạng|học phí|bảo hiểm|phí bảo hiểm|bhyt|bhxh|nộp thuế|phạt nguội|vé tàu|tiền gas|phí chung cư|phí quản lý chung cư|trả sau|tiền thuế|thuế đất|thuế tncn|thuế thu nhập
ms: bil telefon|bil internet|bil gas|bil pembetungan|bil utiliti|bil elektrik dan air|bayar bil|cukai pintu|cukai tanah|cukai jalan|cukai|saman|zakat|insurans|premium insurans|takaful|sumbangan takaful|caruman|sewa|sewa rumah|yuran sekolah|yuran pengajian|perkeso|kwsp|cukai pendapatan|bil air dan elektrik
id: tagihan listrik|token listrik|tagihan air|tagihan telepon|tagihan internet|tagihan gas|tagihan bpjs|tagihan indihome|tagihan pln|tagihan pdam|tagihan pascabayar|tagihan hp|bayar tagihan|iuran|iuran bpjs|iuran bulanan|pajak|pbb|pascabayar|premi|premi asuransi|asuransi|uang sekolah|spp|kontrakan|uang kos|uang kost|sewa rumah|sewa kos|e-tilang|samsat|pajak kendaraan|zakat|infaq|sedekah|iuran sampah|tagihan listrik pln
ko: 지방세|국세|재산세|자동차세|주민세|소득세|부가세|건강보험료|국민연금|월세|임대료|등록금|학원비|수업료|전화요금|휴대폰요금|인터넷요금|난방비|도시가스|아파트관리비|과태료|범칙금|주차요금|통행료|전기료|수도료|가스비|수신료
ja: 家賃|水道局|納付|収納機関|税金|住民税|自動車税|固定資産税|国民年金|国民健康保険|社会保険料|保険料|電気代|ガス代|水道代|電話料金|通信料金|電話代|インターネット料金|nhk受信料|授業料|学費|管理費|駐車場代|払込票|コンビニ払い|コンビニ支払い|請求書支払い
zh-Hant: 電費賬單|水費賬單|煤氣賬單|電話賬單|上網費|寬頻費|寬頻|煤氣費|差餉|地租|稅款|薪俸稅|所得稅|牌照稅|燃料稅|地價稅|房屋稅|管理費|房租|租金|學費|停車費|健保費|勞保費|保費|保險費|第四台|網路費|信用卡費|規費
zh-Hans: 电费账单|水费账单|燃气账单|话费账单|宽带账单|信用账单支付|房租|租金|学费|物业管理费|停车费|车船税|个人所得税|税款|社保费|医保费|保费|保险费|天然气费|有线电视费|供暖费|取暖费
si: විදුලි බිල|ජල බිල|දුරකථන බිල|නිවාස කුලිය|වරිපනම්|බිල
ta: சொத்து வரி|தண்ணீர் கட்டணம்|எரிவாயு கட்டணம்|வீட்டு வாடகை|வாடகை|பள்ளிக் கட்டணம்|மொபைல் பில்
bn: আয়কর|ভূমি উন্নয়ন কর|এ-চালান|পানির বিল|গ্যাস বিল|ইন্টারনেট বিল|হোল্ডিং ট্যাক্স|বাড়ি ভাড়া|স্কুল ফি|টিউশন ফি
ne: बिजुली महसुल|खानेपानी महसुल|बहाल कर|घर बहाल कर|सम्पत्ति कर|राजस्व|घर भाडा|विद्यालय शुल्क|इन्टरनेट बिल
mr: मालमत्ता कर|पाणीपट्टी|घरपट्टी|पाणी बिल|गॅस बिल|शालेय शुल्क|भाडे|विमा हप्ता|मोबाइल बिल
hi: प्रॉपर्टी टैक्स|संपत्ति कर|हाउस टैक्स|पानी का बिल|पानी बिल|गैस बिल|पोस्टपेड बिल|चालान|स्कूल फीस|किराया|बीमा प्रीमियम|postpaid bill
ur: گیس کا بل|پانی کا بل|ٹوکن ٹیکس|ٹیکس|چالان|اسکول فیس|کرایہ
fa: قبض برق|قبض گاز|قبض آب|قبض موبایل|قبض تلفن|بل تیلفون|بل انترنت|عوارض|مالیات|جریمه|اجاره|شارژ ساختمان|ghabz
he: ארנונה|תשלום ארנונה|חשבון מים|חשבון גז|ועד בית|קנס|אגרה|חשבון טלפון|שכירות|שכר דירה
ar: فاتوره الكهرباء|فاتوره الماء|فاتوره المياه|فاتوره النت|فاتوره الانترنت|فاتوره الهاتف|فاتوره الغاز|الستاغ|الصوناد|اجور الكهرباء|اجور الماء|شركه الكهرباء|وزاره الكهرباء|وزاره الكهرباء والماء|ذمتكم|ذمتك|رسوم بلديه|سداد فاتوره
hy: հոսանքի վարձ|հոսանքի վարձը|գազի վարձ|ջրի վարձ|կոմունալ|հարկ|տուգանք
ka: დენის გადასახადი|denis gadasaxadi|denis gadasakhadi|გაზის გადასახადი|gazis gadasaxadi|gazis gadasakhadi|წყლის გადასახადი|wylis gadasaxadi|tsqlis gadasakhadi|კომუნალური|komunaluri|გადასახადი|gadasaxadi|gadasakhadi|ჯარიმა|jarima|ქირა|qira|kira
mn: цахилгааны төлбөр|tsahilgaany tulbur|дулааны төлбөр|dulaany tulbur|татвар|tatvar|торгууль|torguuli|сөх|suh
tg: пули барқ|пули барк|пули об|пули газ|хизматрасониҳои коммуналӣ|хизматрасонихои коммунали|андоз|ҷарима|чарима
tk: elektrik tölegi|gaz tölegi|suw tölegi|jemagat tölegi|salgyt|jerime
uz: elektr energiyasi uchun|электр энергияси учун|gaz uchun|газ учун|suv uchun|сув учун|kommunal|коммунал|kommunal to'lov|kommunal tolov|коммунал тўлов|soliq|солиқ|solig'i|soligi|солиғи|jarima|жарима
ky: жылуулук акысы|жарык акысы|суу акысы|газ акысы|коммуналдык төлөм|коммуналдык толом|салык|айып
kk: жарық ақысы|жарык акысы|су ақысы|су акысы|газ ақысы|газ акысы|коммуналдық төлем|коммуналдык толем|коммуналдық қызметтер|коммуналдык кызметтер|салық|салык|айыппұл|айыппул
az: kommunal|işıq pulu|qaz pulu|su pulu|abonent|kommunal ödəniş|vergi|rüsum|cərimə|icarə haqqı
tr: fatura|faturan|faturanız|fatura ödemesi|elektrik faturası|su faturası|doğalgaz faturası|telefon faturası|internet faturası|kurum ödemesi|kurum ödemeniz|mtv|motorlu taşıtlar vergisi|vergi|vergi ödemesi|kira|kira ödemesi|aidat|sgk|trafik cezası|belediye|otomatik ödeme|mtv borcu|mtv borcun|mtv borcunuz|mtv ödemesi|mtv taksiti
uk: рахунок за світло|rakhunok za svitlo|рахунок за газ|rakhunok za haz|за електроенергію|za elektroenerhiyu|електроенергія|elektroenerhiya|комунальні послуги|komunalni posluhy|оренда|orenda|податок|podatok|податки|podatky|штраф|shtraf|водоканал|vodokanal|осбб|osbb|домашній інтернет|domashniy internet
ru: счет за свет|schet za svet|счет за|schet za|за электроэнергию|za elektroenergiyu|za elektroenergiiu|за электричество|za elektrichestvo|электроэнергия|elektroenergiya|elektroenergiia|коммунальные услуги|kommunalnye uslugi|квартплата|kvartplata|аренда|arenda|налог|nalog|налоги|nalogi|фнс|fns|госуслуги|gosuslugi|штраф гибдд|shtraf gibdd|энергосбыт|energosbyt|газ|gaz|водоканал|vodokanal|домашний интернет|domashniy internet|domashnii internet
lt: sąskaita už|sąskaita už elektrą|sąskaita už dujas|komunaliniai|nuoma|nuomos|gpm|vmi|nekilnojamojo turto mokestis|mokestis už elektrą|mokestis už dujas|mokestis už vandenį|mokestis už internetą|mokestis už šildymą|mokestis už telefoną|mokesčiai už elektrą|mokesčiai už šildymą|mokesčiai už vandenį|mokestis uz elektra|mokestis uz dujas|mokestis uz vandeni|mokestis uz interneta
lv: rēķins|rēķinu|rēķina|elektrības rēķins|īre|nekustamā īpašuma nodoklis|valsts ieņēmumu dienests
et: arve|elektriarve|telefoniarve|üür|maamaks|maksu- ja tolliamet|korteriühistu
el: λογαριασμός ρεύματος|λογαριασμός ΔΕΗ|λογαριασμός νερού|λογαριασμός κινητού|ενφια|φόρος|ενοίκιο|τέλη κυκλοφορίας|κοινόχρηστα|πληρωμή λογαριασμού|πληρωμή του λογαριασμού|εξόφληση λογαριασμού
sq: fatura e ujit|fatura e dritave|fatura e energjisë|fatura e rrymës|fatura e telefonit|faturën|fatura|faturë|qira|qiraja|taksa|tatimi
bg: сметка за ток|smetka za tok|сметка за вода|smetka za voda|сметка за телефон|smetka za telefon|сметка за парно|smetka za parno|данък|danak|данъци|danatsi|наем|naem|задължение|zadalzhenie|погасено задължение|pogaseno zadalzhenie|битова сметка|bitova smetka
mk: сметка за струја|smetka za struja|сметката за струја|smetkata za struja|сметка за вода|smetka za voda|сметка за телефон|smetka za telefon|персонален данок|personalen danok|данок|danok|кирија|kirija|комуналии|komunalii|уплатница|uplatnica
sl: položnica|položnice|položnico|račun za elektriko|dohodnina|najemnina|račun za november
cnr: račun za struju|račun za vodu|račun za plin|račun za gas|račun za telefon|račun za internet|račun za|režije|komunalije|porez|porez na nepokretnosti|stanarina|najamnina|kirija|uplatnica|opća uplatnica|infostan
sr: račun za struju|рачун за струју|račun za vodu|рачун за воду|račun za plin|рачун за плин|račun za gas|рачун за гас|račun za telefon|рачун за телефон|račun za internet|рачун за интернет|račun za|рачун за|režije|режије|komunalije|комуналије|porez|порез|porez na nepokretnosti|порез на непокретности|stanarina|станарина|najamnina|најамнина|kirija|кирија|uplatnica|уплатница|opća uplatnica|опћа уплатница|infostan|инфостан
bs: račun za struju|račun za vodu|račun za plin|račun za gas|račun za telefon|račun za internet|račun za|režije|komunalije|porez|porez na nepokretnosti|stanarina|najamnina|kirija|uplatnica|opća uplatnica|infostan
hr: račun za struju|račun za vodu|račun za plin|račun za gas|račun za telefon|račun za internet|račun za|režije|komunalije|porez|porez na nepokretnosti|stanarina|najamnina|kirija|uplatnica|opća uplatnica|infostan
ro: factura|facturii|utilități|plata facturii|impozit|impozitul|chirie
hu: villanyszámla|gázszámla|vízszámla|számla kiegyenlítve|csekk|csekkbefizetés|közüzemi|közös költség|lakbér|albérlet|adó|telefonszámla
sk: nájom|nájomné|daňový úrad|poštová poukážka|daň z príjmov|daň z nehnuteľností|daň z motorových vozidiel
cs: složenka|SIPO|finanční úřad|nájem|nájemné|daň z příjmů|daň z nemovitostí|silniční daň
pl: rachunek za|faktura za|rachunek za prąd|przelew podatkowy|podatek|składka ZUS|czynsz|mandat|opłacona faktura
is: krafa|krafan|reikningur|rafmagnsreikningur|greiðsluseðill
fi: lasku|sähkölasku|puhelinlasku|vesilasku|e-lasku|laskun maksu|vakuutuslasku|kaasulasku|nettilasku
da: regning|regningen|elregning|faktura|girokort|fi-kort|indbetalingskort|forsikringspræmie|vandregning|varmeregning|telefonregning|mobilregning
nb: regning|regningen|strømregning|efaktura|e-faktura|faktura|forsikringspremie|vannregning|telefonregning|mobilregning
sv: räkning|räkningen|faktura|fakturan|elräkning|e-faktura|bankgiro|plusgiro|försäkringspremie|hyra|hyran|elavgift|vattenräkning|telefonräkning
nl: rekening van|factuur|factuur van|energierekening|waterrekening|telefoonrekening|gemeentebelasting|waterschapsbelasting|wegenbelasting|verzekeringspremie|zorgpremie|stroomrekening|gasrekening|internetrekening|huur
de: bankeinzug|Erlagschein|Zahlschein|eBill|QR-Rechnung|Stromrechnung|Gasrechnung|Handyrechnung|Telefonrechnung|Internetrechnung|Arztrechnung|Rechnung von
en: giro deduction|giro debit|preauthorized debit|pre-authorised debit
`),
  transfer: lines(`
sv: överföringen
nb: overføringen
da: overførslen
en: c2c|card2card|card to card|card-to-card|moved from your|moved out of your|moved to your|moved into your
af: oorplasing|internet-oorplasing|onmiddellike betaling|eft-betaling|geldoorplasing|elektroniese oorplasing
am: የገንዘብ ዝውውር|ዝውውርዎ|ገንዘብ መላክ|በኢትስዊች|በኢትስዊች በኩል|ትራንስፈር
mg: famindrana|fandefasana vola|famindram-bola any|famindrana vola|virement
rw: ihererekanya|ihererekanya ry'amafaranga|kohereza amafaranga|iyoherezwa ry'amafaranga|ekash
so: xawaalad|xawaaladda|xawilaad|wareejinta|wareejin lacageed|diritaanka lacagta|lacag dirid|lacag diris|lacag wareejin|sips
sw: uhamisho wa pesa|uhamisho wa fedha|kuhamisha pesa|kuhamisha fedha|kutuma hela|pesalink|muamala wa kutuma pesa
my: ငွေလွှဲမှု|ငွေလွှဲခြင်း|ငွေပို့|ငွေပေးပို့|လွှဲပြောင်းမှု|ငွေလွှဲပြောင်း
km: វេរប្រាក់|ការវេរប្រាក់|បាគង|ការផ្ទេរប្រាក់|ការផ្ញើប្រាក់|ប្រាក់ផ្ទេរ|bakong|ផ្ទេរលុយ|ផ្ញើលុយ
lo: ໂອນເງິນ|ສົ່ງເງິນ|ເງິນໂອນ|ການໂອນ
tet: transferénsia|haruka|manda osan|transfere|transfere osan|transferénsia internasional|r-timor|rtimor|envia osan
fil: transfer|instapay|pesonet|bank transfer|send money|remittance|paglipat|pagpapadala|padala mo|lipat
ms: pindahan wang|pemindahan|pemindahan wang|pindahan segera|pemindahan segera|rentas|interbank giro|pindahan antara bank|duitnow transfer|duitnow qr|transfer|kiriman wang
id: bi fast|kirim dana|pengiriman uang|pengiriman dana|transferan|transfer antar bank|transfer antar rekening|transfer bank|rtgs|skn|kliring|transfer online
ko: 계좌이체|계좌송금|간편송금|타행이체|당행이체|즉시이체|연락처송금
ja: 自動送金|定額自動送金|お振込|お振込み|お振り込み|ご送金|即時振込|口座間送金|自動振替|フリコミ|ﾌﾘｺﾐ
zh-Hant: 轉數|跨行轉帳|跨行匯款|即時轉帳|手機轉帳|手機號碼轉帳|本行轉賬|電匯|過戶
zh-Hans: 汇款|转钱|实时转账|跨行转账|跨行汇款|手机转账|快捷转账
ur: منتقل|ٹرانسفر|آئی بی ایف ٹی|ibft|raast
fa: انتقال وجه|انتقال پول|انتقال آنی|پول فرستاد|enteghal|enteghal vajh|kart be kart|paya|satna
he: העברה בנקאית|העברה מיידית|זיכוי מיידי|ההעברה|העברתך
ar: تحويل بنكي|التحويل الفوري|تحويل فوري|حواله فوريه|تحويل لحظي|امر الدفع|امر دفع|تحويلك|تحويلكم|حوالتك|حوالتكم
hy: փոխանցում|փոխանցումը|քարտից քարտ|բանկային փոխանցում
ka: გადარიცხვა|gadaricxva|gadaritskhva|მყისიერი გადარიცხვა|myisieri gadaricxva|mqisieri gadaritskhva|თანხის გადარიცხვა|tanxis gadaricxva|tankhis gadaritskhva
mn: шилжүүлэг|shiljuuleg|мөнгөн шилжүүлэг|mungun shiljuuleg|данс хооронд|dans hoorond
tg: интиқол|интикол|интиқоли маблағ|интиколи маблаг|интиқоли пул|интиколи пул|аз корт ба корт
tk: geçirim|geçirimiňiz|pul geçirim|kartdan karta
uz: o'tkazma|otkazma|ўтказма|pul o'tkazma|pul otkazma|пул ўтказма|kartadan kartaga|картадан картага|tezkor to'lov|tezkor tolov|тезкор тўлов
ky: которуу|которууңуз|которуунуз|акча которуу|картадан картага
kk: аударым|аударымыңыз|аударымыныз|жедел аударым|ақша аударымы|акша аударымы|картадан картаға|картадан картага
az: köçürmə|köçürməniz|pul köçürməsi|kartdan karta|ani köçürmə|transfer|hesabdan hesaba
tr: havale|eft|fast|transfer|para transferi|transferin|transferiniz|kolay adres|virman|havalen|havaleniz
uk: переказ коштів|perekaz koshtiv|переказ на картку|perekaz na kartku|переказ за номером картки|perekaz za nomerom kartky|миттєвий переказ|myttyevyy perekaz|миттєвий платіж|myttyevyy platizh|миттєвий платіж сеп|myttyevyy platizh sep|банківський переказ|bankivskyy perekaz|грошовий переказ|hroshovyy perekaz|переказ за номером телефону|perekaz za nomerom telefonu|переказали|perekazaly|переказав|perekazav|переказала|perekazala|переказано|perekazano|ви переказали|vy perekazaly
ru: перевод по сбп|perevod po sbp|перевод сбп|perevod sbp|по сбп|po sbp|перевод по номеру телефона|perevod po nomeru telefona|перевод по номеру карты|perevod po nomeru karty|перевод средств|perevod sredstv|перевод денег|perevod deneg|перевод на карту|perevod na kartu|банковский перевод|bankovskiy perevod|bankovskii perevod|быстрый перевод|bystryy perevod|bystryi perevod|быстрый платеж|bystryy platezh|bystryi platezh|мгновенный перевод|mgnovennyy perevod|mgnovennyi perevod|мгновенный платеж|mgnovennyy platezh|mgnovennyi platezh|перевод клиенту|perevod klientu|денежный перевод|denezhnyy perevod|denezhnyi perevod|сбербанк онлайн|sberbank onlayn|sberbank onlain
lt: pavedimas|pavedimą|pavedimo|momentinis mokėjimas|momentinis pavedimas|lėšų pervedimas|pervedimas|greitasis pavedimas
lv: pārskaitījums|pārskaitījuma|zibmaksājums|zibmaksājuma|tūlītējs pārskaitījums|zibensmaksājums|bankas pārskaitījums
et: ülekanne|ülekande|välkmakse|kiirmakse|maksekorraldus|pangaülekanne|välkülekanne
el: μεταφορά|μεταφοράς|έμβασμα|άμεση μεταφορά|άμεση πληρωμή|μεταφορά χρημάτων
sq: transfertë|transferta|transfertë e menjëhershme|transfer i menjëhershëm|transfer|transferi
bg: превод|prevod|превода|prevoda|преводът|prevodat|незабавен превод|nezabaven prevod|моментен превод|momenten prevod|блинк|blink|блинк превод|blink prevod|мигновен превод|mignoven prevod
mk: инстант пренос|instant prenos|инстант плаќање|instant plakanje|инстант трансфер|instant transfer|пренос|prenos|префрлање|prefrlanje|префрлањето|prefrlanjeto|трансфер|transfer|дознака|doznaka
sl: prenos|prenos sredstev|nakazilo|takojšnje plačilo|takojšnje nakazilo|Flik
cnr: instant plaćanje|instant prijenos|instant prenos|instant transfer|prijenos|prenos|doznaka|prenos na broj telefona|prijenos na broj mobitela
sr: instant plaćanje|инстант плаћање|instant prijenos|инстант пријенос|instant prenos|инстант пренос|instant transfer|инстант трансфер|prijenos|пријенос|prenos|пренос|doznaka|дознака|prenos na broj telefona|пренос на број телефона|prijenos na broj mobitela|пријенос на број мобитела
bs: instant plaćanje|instant prijenos|instant prenos|instant transfer|prijenos|prenos|doznaka|prenos na broj telefona|prijenos na broj mobitela
hr: instant plaćanje|instant prijenos|instant prenos|instant transfer|prijenos|prenos|doznaka|prenos na broj telefona|prijenos na broj mobitela
hu: azonnali utalás|azonnali átutalás|átutalás|utalás|átutalását|átutalásod|utalásod|átutalása|utalása
pl: przelew|przelewu|przelew natychmiastowy|przelew ekspresowy|Express Elixir|przelew na telefon|przelew krajowy|przelew zagraniczny
is: millifærsla|hraðfærsla
de: Vergütung an|Echtzeitüberweisung|Sofortüberweisung|Terminüberweisung
es: tef|transferencia electrónica|transferencia electrónica de fondos|transferencia inmediata|transferencia spei|transferencia bancaria|transferencia móvil|pasaste
be: перавод|пераказ
eu: transferentzia
`),
  fee: lines(`
ar: رسوم الخدمة|رسوم خدمة
af: diensfooi|maandelikse diensfooi|maandelikse fooi|maandelikse rekeningfooi|fooie|bankkoste|bankfooi|heffing|administrasiefooi|kontantfooi|sms-fooi|transaksiekoste|rekeningfooi
am: የአገልግሎት ክፍያ|የአገልግሎት ዋጋ|ኮሚሽን|ቫት|የኮሚሽን ክፍያ|የኤስኤምኤስ ክፍያ|የሂሳብ አያያዝ ክፍያ|የባንክ ክፍያ|የአገልግሎት ክፍያ ብር|yeagelglot kifiya|komishin
mg: sarany|saran'ny fitazonana|saran'ny fitazonana kaonty|saran'ny serivisy|sarany isam-bolana|saran'ny famindrana|saran'ny karatra|saram-pandefasana|frais|sarany amin'ny
rw: ikiguzi cya serivisi|ikiguzi cy'ubutumwa|ikiguzi cy'ubutumwa bugufi|amafaranga ya serivise|komisiyo|ikiguzi cyo kohereza|ikiguzi cya konti|ikiguzi cya serivise
so: khidmadda|khidmadda bangiga|khidmad bangi|khidmada|ajuuro|ajuurada|kharashka khidmadda|khidmadda bisha|kharashaadka
sw: ada ya|ada ya huduma|ada ya mwezi|ada za benki|ada ya muamala|makato ya|makato ya huduma|makato ya mwezi|makato ya benki|gharama ya|gharama ya kutuma|gharama ya huduma|gharama za benki|gharama ya muamala|tozo ya|tozo za serikali|ushuru wa forodha|komisheni
my: ဝန်ဆောင်မှုကြေး|ဝန်ဆောင်ကြေး|လွှဲခ|ငွေလွှဲခ|ဒဏ်ကြေး|ဒဏ်ငွေ|ကတ်နှစ်စဉ်ကြေး|sms ဝန်ဆောင်ခ|နောက်ကျကြေး|ကော်မရှင်
km: កម្រៃប្រតិបត្តិការ|កម្រៃជើងសារធនាគារ|ថ្លៃសេវាប្រចាំខែ|ថ្លៃសេវាប្រចាំឆ្នាំ|កម្រៃផ្ទេរប្រាក់|ប្រាក់ពិន័យ|ពិន័យ|ថ្លៃថែទាំគណនី|កម្រៃកាត|ថ្លៃសេវា sms|កម្រៃសេវាប្រចាំឆ្នាំ
lo: ຄ່າທຳນຽມ|ຄ່າທຳນຽມການໂອນ|ຄ່າທຳນຽມບັດ|ຄ່າທຳນຽມປະຈຳປີ|ຄ່າປັບ|ຄ່າປັບໃໝ|ຄ່າທຳນຽມ sms|ຄ່າບໍລິການ sms|ຄ່າຮັກສາບັນຊີ
tet: taxa|taxa servisu|taxa transferénsia|taxa mensal|taxa kartaun|taxa sms|taxa anual|komisaun|multa|kustu servisu|taxa manutensaun
th: ค่าธรรมเนียมรายปี|ค่าธรรมเนียมรายเดือน|ค่าธรรมเนียมการโอน|ค่าธรรมเนียมบัตร|ค่าธรรมเนียม sms|ค่าบริการ sms|ค่ารักษาบัญชี|ค่าธรรมเนียมถอนเงิน|เบี้ยปรับ|ดอกเบี้ยปรับ
ms: fi pengeluaran|fi transaksi|fi tahunan|fi perkhidmatan|fi bulanan|fi pindahan|fi pemindahan|fi meps|yuran|yuran perkhidmatan|yuran penyelenggaraan|caj bulanan|caj sms|caj lewat|caj lewat bayar|caj transaksi|caj pengurusan|penalti|duti setem|cukai perkhidmatan|fi kad|caj kad|caj tahunan
ko: 이체수수료|출금수수료|송금수수료|해외이용수수료|해외서비스수수료|atm수수료|계좌유지수수료|문자수수료|sms수수료|알림수수료|연체이자
ja: 振込手数料|他行宛振込手数料|atm手数料|時間外手数料|海外事務手数料|口座維持手数料|発行手数料|事務手数料|送金手数料
zh-Hant: 跨行手續費|轉帳手續費|匯款手續費|海外交易手續費|國外交易手續費|帳戶管理費|賬戶服務費|最低結存費|行政費|逾期罰款|循環息
zh-Hans: 短信通知服务费|通知服务费|服务费|小额账户管理费|跨行手续费|转账手续费|取现手续费|外汇兑换手续费|逾期费|利息罚款
si: සේවා ගාස්තු|වාර්ෂික ගාස්තු|කෙටි පණිවිඩ ගාස්තු|දඩ
ta: சேவைக் கட்டணம்|எஸ்எம்எஸ் கட்டணம்|ஆண்டுக் கட்டணம்|அபராதம்
bn: সার্ভিস চার্জ|বার্ষিক ফি|এসএমএস চার্জ|আবগারি শুল্ক|জরিমানা
ne: वार्षिक शुल्क|सेवा शुल्क|एसएमएस शुल्क|जरिवाना
mr: सेवा शुल्क|दंड|एसएमएस शुल्क|वार्षिक शुल्क
hi: सेवा शुल्क|एसएमएस शुल्क|वार्षिक शुल्क|मासिक शुल्क|जुर्माना|विलंब शुल्क
ur: چارجز|سروس چارجز|ایس ایم ایس چارجز|ایس ایم ایس الرٹ چارجز|سالانہ فیس|فیس|فیس کی کٹوتی|چارجز کی کٹوتی|سروس چارج کی کٹوتی
fa: کارمزد|کارمزد انتقال|کارمزد پیامک|هزینه پیامک|فیس|فیس انتقال|karmozd
he: עמלה|עמלת|עמלת פעולה|דמי כרטיס|דמי ניהול|דמי שירות|עמלות
hy: միջնորդավճար|սպասարկման վճար|սպասարկման միջնորդավճար|միջնորդավճարը
tg: комиссия|ҳаққи хизмат|хакки хизмат
tk: hyzmat haky|komissiýa|geçirim üçin hyzmat haky
uz: komissiya|комиссия|komissiyasi|комиссияси|xizmat haqi|хизмат ҳақи
ky: комиссия|комиссиясы|которуу комиссиясы|тейлөө акысы|тейлоо акысы
kk: комиссия|комиссиясы|аударым комиссиясы|қызмет көрсету ақысы|кызмет корсету акысы|қызмет ақысы|кызмет акысы
az: komissiya|komissiyası|xidmət haqqı
lv: komisija|komisija par|komisijas maksa|apkalpošanas maksa|mēneša maksa|kartes apkalpošana|konta apkalpošana|kartes apkalpošanu|konta apkalpošanu
et: teenustasu|kuutasu|hooldustasu|haldustasu|vahendustasu|kuupaketi teenustasu|tasu|kaardi kuutasu
cnr: naknada|naknade|naknadu|provizija|proviziju|naknada za vođenje računa|naknade za vođenje računa|naknada za paket računa|održavanje računa|mjesečna naknada|mesečna naknada|članarina|održavanje paketa|provizija banke|naknada za paket|naknada za održavanje računa|provizija za plaćanje u inostranstvu|provizija za plaćanje u inozemstvu
hu: számlavezetési díj|számlavezetési díját|kártyadíj|havi díj|havidíj|éves díj|jutalék|kezelési költség|tranzakciós díj|díjat|díj
is: þjónustugjald|færslugjald|árgjald|kortagjald|gjald|gjöld|úttektargjald
da: gebyr|månedsgebyr|årsgebyr|kortgebyr|valutatillæg|hævegebyr
sv: avgift|månadsavgift|årsavgift|kortavgift|valutapåslag|valutaväxlingsavgift|uttagsavgift|serviceavgift|tagit ut en avgift
en: account maintenance fee|account fee|service charge|service charges|international transaction fee|foreign transaction fee|monthly account fee|incl tip|incl. tip|including tip|includes tip|inclusive of tip|tip of|tip included|gratuity of|incl gratuity|monthly service fee|bank charges|bank charge|sms alert charges|sms charges|maintenance fee|maintenance charge|monthly fee|annual fee|card fee|atm fee|overdraft fee|late fee|wire fee|transfer fee|processing fee|stamp duty|ledger fee|vat charge|sms alert charge|alert charge|alert charges|sms charge|sms alert fee|chrg|chrgs|chgs|chg
es: comisión de mantenimiento|cobro de comisión|comisión por|comisión de administración|comisión mantención|comisión de mantención|comisión mantenimiento|comisión por mantenimiento|comisión por descubierto|comisión por sobregiro|intereses de descubierto|intereses por sobregiro|por mantenimiento de cuenta|mantenimiento de cuenta|cuota de manejo|cuota de administración|comisión por transferencia|comisión por retiro|comisión por uso de cajero|cargo por servicio|impuesto de sellos|gravamen a los movimientos financieros|gmf|4x1000
pt: comissão de manutenção|comissão de manutenção de|taxa de manutenção
fr: frais de tenue de compte|frais bancaires|cotisation carte|commission d'intervention|frais mensuels|frais de gestion|agios|frais de service
it: canone mensile|spese di gestione|imposta di bollo
de: kartengebühr|Entgelt|Kontoführung|Kontoführungsentgelt|Kontoführungsgebühr|Kontoentgelt|Grundgebühr|Jahresgebühr|Kartengebühr|Kartenentgelt|Spesen|Bankspesen|Fremdwährungsgebühr|Auslandseinsatzentgelt|Auslandseinsatzgebühr|Abhebegebühr|Transaktionsgebühr|Fremdspesen
nl: kosten betaalpakket|betaalpakket|pakketkosten|kosten rekening|kosten|bankkosten|beheerskosten|beheerkosten|wisselkosten|koersopslag|opnamekosten|transactiekosten|kaartkosten|jaarbijdrage
nb: kortgebyr|gebyr|månedsgebyr|årsgebyr|valutapåslag|uttaksgebyr|termingebyr
fi: tilinhoitomaksu|korttimaksut|palvelumaksu|kuukausimaksu|vuosimaksu|palkkio|valuutanvaihtokulu|valuutanvaihtopalkkio|toimitusmaksu|nostopalkkio
pl: opłata za prowadzenie konta|opłata za prowadzenie rachunku|opłata za kartę|opłata|opłatę|prowizja|prowizję|opłata miesięczna|opłatę za prowadzenie konta|opłata za obsługę|opłata za przewalutowanie
cs: poplatek za vedení účtu|poplatek|poplatku|poplatek za|poplatky|poplatek za vedení|měsíční poplatek|poplatek za výběr
sk: poplatok za vedenie účtu|poplatok|poplatku|poplatok za|poplatky|poplatok za vedenie|mesačný poplatok|poplatok za balík
ro: comision administrare cont|comision de administrare|comision|comisionul|comision de deservire|comision administrare|comision lunar|taxă de administrare|taxă lunară|taxa lunară|comision retragere
bg: такса обслужване|месечна такса|такса поддръжка|такса|taksa|такса за|taksa za|taksa obsluzhvane|такса обслужване на сметка|taksa obsluzhvane na smetka|mesechna taksa|годишна такса|godishna taksa|комисиона|komisiona|комисионна|komisionna|обслужване на сметка|obsluzhvane na smetka|обслужване на карта|obsluzhvane na karta
mk: надоместок за одржување|провизија|provizija|провизијата|provizijata|надомест|nadomest|надоместок|nadomestok|провизија за одржување|provizija za odrzuvanje|одржување на сметка|odrzuvanje na smetka|месечна провизија|mesecna provizija|провизија за одржување на сметка|provizija za odrzuvanje na smetka
hr: naknada za vođenje računa|mjesečna naknada|naknada|naknade|naknadu|provizija|proviziju|naknade za vođenje računa|naknada za paket računa|održavanje računa|mesečna naknada|članarina|naknada za paket|naknada za održavanje računa|provizija za plaćanje u inostranstvu|provizija za plaćanje u inozemstvu
sr: одржавање рачуна|održavanje računa|naknada|накнада|naknade|накнаде|naknadu|накнаду|provizija|провизија|proviziju|провизију|naknada za vođenje računa|накнада за вођење рачуна|naknade za vođenje računa|накнаде за вођење рачуна|naknada za paket računa|накнада за пакет рачуна|mjesečna naknada|мјесечна накнада|mesečna naknada|месечна накнада|članarina|чланарина|održavanje paketa|одржавање пакета|provizija banke|провизија банке|naknada za paket|накнада за пакет|naknada za održavanje računa|накнада за одржавање рачуна|provizija za plaćanje u inostranstvu|провизија за плаћање у иностранству|provizija za plaćanje u inozemstvu|провизија за плаћање у иноземству
bs: održavanje računa|naknada|naknade|naknadu|provizija|proviziju|naknada za vođenje računa|naknade za vođenje računa|naknada za paket računa|mjesečna naknada|mesečna naknada|članarina|održavanje paketa|provizija banke|naknada za paket|naknada za održavanje računa|provizija za plaćanje u inostranstvu|provizija za plaćanje u inozemstvu
sl: vodenje računa|nadomestilo|nadomestila|provizija|nadomestilo za vodenje računa|nadomestila za vodenje|mesečno nadomestilo|stroški vodenja
sq: tarifa mujore|mirëmbajtje llogarie|komision|komisioni|komision mirëmbajtjeje|tarifë|tarifa|tarifë mujore|mirëmbajtjeje|komision mirëmbajtje
el: έξοδα τήρησης λογαριασμού|προμήθεια|προμήθειας|έξοδα|τέλος|συνδρομή κάρτας
tr: hesap işletim ücreti|kart ücreti|yıllık kart ücreti|işlem ücreti|ücret|ücreti|komisyon|komisyonu|masraf|masrafı|bsmv|kart aidatı|havale ücreti|eft ücreti
ru: плата за обслуживание|комиссия за|komissiya za|komissiia za|комиссия банка|komissiya banka|komissiia banka|абонплата|abonplata|плата за карту|plata za kartu|плата за счет|plata za schet|плата за смс|plata za sms|плата за уведомления|plata za uvedomleniya|plata za uvedomleniia|обслуживание счета|obsluzhivanie scheta|ежемесячная плата|ezhemesyachnaya plata|ezhemesiachnaia plata|стоимость обслуживания|stoimost obsluzhivaniya|stoimost obsluzhivaniia|комиссию|komissiyu|komissiiu|комиссией|komissiey|komissiei|комиссии|komissii
uk: обслуговування картки|комісія за|komisiya za|комісія банку|komisiya banku|абонплата|abonplata|плата за|plata za|обслуговування рахунку|obsluhovuvannya rakhunku|обслуговування|obsluhovuvannya|місячна плата|misyachna plata|плата за картку|plata za kartku|комісією|komisiyeyu|комісії|komisiyi
be: камісія|плата за абслугоўванне|камісіяй|камісіі
lt: komisinis mokestis|mėnesinis mokestis|aptarnavimo mokestis|komisinis|komisinį mokestį|mokestis|paslaugų krepšelio mokestis|komisiniai|administravimo mokestis
ca: comissió de manteniment|quota
ka: მომსახურების საფასური|საკომისიო|sakomisio|momsaxurebis safasuri|momsakhurebis safasuri|ყოველთვიური საკომისიო|yoveltviuri sakomisio|qoveltviuri sakomisio
mn: үйлчилгээний хураамж|үйлчилгээний хөлс|шимтгэл|shimtgel|хураамж|huraamj|гүйлгээний шимтгэл|guilgeenii shimtgel|uilchilgeenii huraamj
vi: phí quản lý|phí duy trì|phí sms banking|phí chuyển khoản|phí rút tiền|phí thẻ|phí giao dịch|phí tin nhắn|phí thông báo|phí ngân hàng số|phí quản lý tài khoản|phí duy trì tài khoản|phí phạt|phí trễ hạn|phí phát hành|phí chuyển đổi ngoại tệ|phí tháng|phạt chậm trả|phí internet banking
id: biaya bulanan|biaya|biaya administrasi|biaya administrasi bulanan|biaya admin|biaya admin bulanan|biaya transfer|biaya layanan|biaya sms|biaya kartu|biaya tahunan|biaya notifikasi|biaya penarikan|biaya tarik tunai|biaya provisi|biaya transaksi|biaya keterlambatan|denda keterlambatan|potongan admin|bea meterai|bea materai|pajak bunga|biaya layanan sms|biaya pengelolaan|biaya penutupan
fil: bayad sa serbisyo|service fee para sa|bayad sa transaksyon|transaction fee|transfer fee|convenience fee|withdrawal fee|multa|annual fee|taunang bayad|late fee|penalty|singil sa serbisyo|buwanang singil|maintenance fee|bayad sa sms|dormancy fee
`),
  subscription: lines(`
am: ደንበኝነት|የደንበኝነት|የደንበኝነት ምዝገባ|በቋሚ ትዕዛዝ|ቋሚ ትዕዛዝ|ታድሷል|ታድሶልዎታል|በራስ ሰር
mg: famandrihana|famandrihanao|nohavaozina|nohavaozina ny|fanavaozana|abonnement|fandraisana anjara isam-bolana
rw: ifatabuguzi rya|ifatabuguzi ryawe|ryongerewe|ryongerewe igihe|abonema
so: rukunka|rukumo|is-qorista|waa la cusboonaysiiyay|la cusboonaysiiyay|waa la cusbooneysiiyay|la cusbooneysiiyay|cusboonaysiinta|xubinnimo
sw: usajili|usajili wa|usajili wako|uanachama|malipo ya kila mwezi|kimehuishwa|imehuishwa|umehuishwa|kimefanywa upya|imefanywa upya
my: လစဉ်ကြေး|အလိုအလျောက်|အလိုအလျောက် ဖြတ်တောက်|လစဉ်|သက်တမ်းတိုး|သက်တမ်းတိုးပြီး|အဖွဲ့ဝင်ကြေး|စာရင်းသွင်းကြေး|ပုံမှန်ပေးချေမှု|နှစ်စဉ်ကြေး
km: ការជាវប្រចាំខែ|ប្រចាំខែ|ការជាវ|បានបន្តដោយស្វ័យប្រវត្តិ|ដោយស្វ័យប្រវត្តិ|ស្វ័យប្រវត្តិ|ថ្លៃសមាជិក|កញ្ចប់ប្រចាំខែ|បន្តការជាវ|សមាជិកភាព
lo: ອັດຕະໂນມັດ|ປະຈຳເດືອນ|ຫັກບັນຊີອັດຕະໂນມັດ|ຕໍ່ອາຍຸອັດຕະໂນມັດ|ຄ່າສະມາຊິກ|ຕໍ່ອາຍຸ|ລາຍເດືອນ|ຕັດບັນຊີອັດຕະໂນມັດ|ຄ່າບໍລິການລາຍເດືອນ
tet: mensalidade|mensalidade internet|automátiku|automatiku|asinatura|subskrisaun|renova ona|renovasaun|renova automatiku|fulan-fulan|débitu diretu
si: ස්ථාවර නියෝගය|දායකත්වය
ta: சந்தா புதுப்பிப்பு|தானியங்கி கட்டணம்
ne: सदस्यता|अटो पे|स्वचालित भुक्तानी|स्वतः नवीकरण|नवीकरण गरियो
mr: सदस्यता|सबस्क्रिप्शन|ऑटो पेमेंट
mn: багц|bagts|багцын|bagtsyn|сарын хураамж|saryn huraamj|гишүүнчлэл|gishuunchlel|гишүүнчлэлийн төлбөр|gishuunchleliin tulbur
tg: обуна|обунаи|обунаи шумо
tk: abunalyk|abunalygy|abunalygyňyz|aýlyk töleg
ky: жазылуу|жазылуусу|жазылууңуз|жазылуунуз|айлык акысы
az: abunəlik|abunəliyi|abunəliyiniz|avtomatik ödəniş|aylıq haqq
cnr: pretplata|pretplatu|mjesečna pretplata|mesečna pretplata|trajni nalog|trajnim nalogom|izravno terećenje|direktno zaduženje|članarina
da: betalingsservice|leverandørservice|abonnement|medlemskab|kontingent
nb: avtalegiro|abonnement|medlemskontingent|kontingent
sv: autogiro|abonnemang|prenumeration|medlemsavgift
en: auto debit|autodebit|auto-pay
es: cargo automático|débito automático|pago automático de|débito automático de
pt: débito automático|pagamento automático|débito direto|débito directo
it: addebito automatico|pagamento ricorrente|addebito ricorrente
de: dauerauftrag|wiederkehrende zahlung|Dauerauftrag|Abo|Abonnement|Abo-Zahlung|Mitgliedsbeitrag|Abobeitrag
nl: automatische incasso|automatische afschrijving|domiciliëring|domiciliering|abonnement|lidmaatschap|contributie
fi: suoraveloitus|toistuvaismaksu|e-laskun maksu|suoramaksu|toistuva maksu|tilaus|jäsenmaksu
is: beingreiðsla|boðgreiðsla|áskrift|áskriftargjald|félagsgjald
pl: zlecenie stałe|polecenie zapłaty|płatność automatyczna|abonament|subskrypcja|subskrypcję|subskrypcji|składka członkowska|karnet
cs: trvalý příkaz|automatická platba|předplatné|předplatného|inkaso|členský příspěvek|permanentka
sk: trvalý príkaz|automatická platba|inkaso|predplatné|predplatného|SEPA inkaso|členský príspevok|permanentka
hu: csoportos beszedés|állandó megbízás|előfizetés|előfizetésed|előfizetése|előfizetési díj|tagdíj|bérlet
ro: debitare directă|plată automată|abonament|abonamentul|abonamentului|ordin permanent|plată recurentă
bg: директен дебит|автоматично плащане|незабавно инкасо|абонамент|abonament|абонамента|abonamenta|месечен абонамент|mesechen abonament|месечния ви абонамент|mesechniya vi abonament|постоянно нареждане|postoyanno narezhdane|direkten debit|членски внос|chlenski vnos
mk: траен налог|автоматско плаќање|претплата|pretplata|претплатата|pretplatata|месечна претплата|mesecna pretplata|traen nalog|членарина|clenarina
hr: trajni nalog|izravno terećenje|automatsko plaćanje|pretplata|pretplatu|mjesečna pretplata|mesečna pretplata|trajnim nalogom|direktno zaduženje|članarina
sr: трајни налог|trajni nalog|аутоматско плаћање|automatsko plaćanje|direktno zaduženje|pretplata|претплата|pretplatu|претплату|mjesečna pretplata|мјесечна претплата|mesečna pretplata|месечна претплата|trajnim nalogom|трајним налогом|izravno terećenje|изравно терећење|директно задужење|članarina|чланарина
bs: trajni nalog|automatsko plaćanje|pretplata|pretplatu|mjesečna pretplata|mesečna pretplata|trajnim nalogom|izravno terećenje|direktno zaduženje|članarina
sl: trajnik|trajni nalog|direktna obremenitev|direktna bremenitev|naročnina|naročnino|članarina
sq: debitim direkt|urdhër i përhershëm|pagesë automatike|abonim|abonimi|abonimin|anëtarësim
el: πάγια εντολή|πάγια χρέωση|άμεση χρέωση|αυτόματη πληρωμή|συνδρομή|συνδρομής|πάγια|μηνιαία συνδρομή
tr: otomatik tahsilat|otomatik ödeme talimatı|abonelik|aboneliğin|aboneliğiniz|üyelik|üyeliğin|üyeliğiniz|otomatik talimat|otomatik talimatınız|düzenli ödeme|otomatik yenileme
ru: автосписание|автооплата|avtooplata|постоянное поручение|postoyannoe poruchenie|postoiannoe poruchenie|абонемент|abonement|членский взнос|chlenskiy vznos|chlenskii vznos|продление подписки|prodlenie podpiski|подписка продлена|podpiska prodlena
uk: автосписання|автооплата|avtooplata|регулярний переказ|rehulyarnyy perekaz|постійне доручення|postiyne doruchennya|абонемент|abonement|абонементу|abonementu|підписки|pidpysky|підписку подовжено|pidpysku podovzheno
be: аўтаплацеж|рэгулярны плацеж
et: püsikorraldus|otsekorraldus|püsimakse|e-arve püsimakse|tellimus|tellimuse|liikmemaks
lv: automātiskais maksājums|abonements|abonementa|regulārais maksājums|tiešais debets|biedra nauda
lt: tiesioginis debetas|automatinis mokėjimas|prenumerata|prenumeratos|abonementas|abonemento|periodinis mokėjimas
ca: domiciliació|rebut domiciliat|càrrec automàtic
ka: პირდაპირი დებეტი|გამოწერა|gamowera|gamotsera|გამოწერა განახლდა|gamowera ganaxlda|gamotsera ganakhlda|ავტომატური გადახდა|avtomaturi gadaxda|avtomaturi gadakhda
hy: ավտովճարում|ավտոմատ վճարում|բաժանորդագրություն|բաժանորդավճար|բաժանորդավճարը|ամսական բաժանորդավճար
kk: тұрақты төлем|жазылым|жазылымы|жазылымыңыз|жазылымыныз|айлық ақы|айлык акы|автотөлем|автотолем
uz: avtomatik to'lov|obuna|обуна|obunasi|обунаси|obunangiz|обунангиз|avtoto'lov|avtotolov|автотўлов
ar: خصم مباشر|الخصم المباشر|خصم تلقائي|الدفع التلقائي|السداد التلقائي|دفع تلقائي|تجدد اشتراكك|تجديد اشتراكك|اشتراككم|اشتراك شهري|تم تجديد اشتراكك
he: הוראת קבע|חיוב אוטומטי|תשלום אוטומטי|מנוי|המנוי|מנוי חודשי|חידוש מנוי|המנוי שלך
fa: پرداخت خودکار|برداشت خودکار|اشتراک|اشتراک فیلیمو|تمدید اشتراک|به صورت خودکار
ur: آٹو ڈیبٹ|خودکار ادائیگی|سبسکرپشن|ماہانہ فیس|خودکار طریقے سے|رکنیت
hi: ऑटो डेबिट|ऑटो-पे|स्वचालित भुगतान|सब्सक्रिप्शन|सदस्यता|ऑटो पेमेंट|मासिक सदस्यता|मेंबरशिप|स्वतः नवीनीकरण|नवीनीकरण किया गया
bn: অটো ডেবিট|অটো পেমেন্ট|সাবস্ক্রিপশন নবায়ন|অটো পে থেকে|মাসিক সাবস্ক্রিপশন
id: autodebit|auto debet|debit otomatis|pembayaran otomatis|langganan bulanan|langganan otomatis|perpanjangan langganan|perpanjangan paket|perpanjangan|tagihan berkala|pembayaran berkala|pembayaran rutin|auto debit|auto-debet|auto-debit|autodebet bulanan|diperpanjang otomatis|telah diperpanjang|berhasil diperpanjang|iuran keanggotaan|keanggotaan
ms: autodebit|auto debit|debit terus|arahan tetap|bayaran automatik|autodebit bulanan|debit langsung|langganan bulanan|yuran langganan|bayaran berulang|diperbaharui secara automatik|telah diperbaharui|pembaharuan langganan|potongan automatik|bayaran bulanan|keahlian|yuran keahlian|bayaran berjadual
vi: thanh toán tự động|trích nợ tự động|ủy nhiệm thu|phí thuê bao|thuê bao|gia hạn|đã gia hạn|đã được gia hạn|gói cước|gói hội viên|hội viên|phí hội viên|phí thành viên|gói dịch vụ|gói premium|thuê bao tháng|đăng ký hàng tháng|gói đăng ký|tự động gia hạn|định kỳ|hàng tháng|trích tự động|tự động trừ
th: หักบัญชีอัตโนมัติ|ตัดบัญชีอัตโนมัติ|ชำระอัตโนมัติ|ค่าสมาชิกรายเดือน|ต่ออายุสมาชิก|ต่ออายุแล้ว|ต่ออายุสำเร็จ|รายปี|สมัครสมาชิกรายเดือน|แพ็กเกจ|แพ็กเกจรายเดือน|ค่าบริการรายเดือน|หักอัตโนมัติ|อัตโนมัติ
fil: auto-debit|awtomatikong bayad|subscription|na-renew|na-renew na|awtomatikong na-renew|buwanang bayad|buwanang subscription|membership|auto-renew|awtomatikong siningil|buwanan|auto debit
zh-Hans: 自动扣款|自动扣费|代扣|会员费|月费|年费会员|自动续订|续订|自动续费扣款|订阅服务
zh-Hant: 自動扣繳|自動扣款|自動轉帳|自動轉賬|代繳|定期收費|定期付款|會員費用|月費計劃|自動續費|續訂|訂閱服務|定期定額
ja: 口座振替|自動引落|自動引き落とし|自動引落し|自動支払い|サブスク|月額料金|年額|会費|定期課金|自動課金|定期便
ko: 자동이체|자동납부|정기구독|구독료|월정액|구독 갱신|자동갱신|멤버십 갱신|정기결제 완료
af: debietorder|aftrekorder|intekening|subskripsie|lidmaatskap|ledegeld|maandelikse intekening|is hernu|hernu
`),
  loan: lines(`
af: huislening|huislening se paaiement|leningpaaiement|persoonlike lening|motorpaaiement|voertuigfinansiering|verbandpaaiement|paaiement|paaiement van|leningsaldo
am: የብድርዎ|ብድርዎ|የብድር|የብድር ክፍያ|የብድርዎ ወርሃዊ ክፍያ|የብድር ተመላሽ|የብድር ክፍያዎ|የብድር ወርሃዊ ክፍያ
mg: famerenana trosa|famerenam-bola trosa|fandoavana trosa|trosanao|trosa volana|famerenana ny trosa|findramam-bola|indram-bola|fampindramana
rw: kwishyura inguzanyo|kwishyura inguzanyo yawe|inguzanyo yawe|ubwishyu bw'inguzanyo|ideni|ideni ryawe|umwenda
so: amaahda|amaahdaada|deynta|deyntaada|maalgelinta|maalgelinta guriga|maalgelin|qayb bille ah|qaybta bisha|murabaha|bixinta amaahda|bixinta deynta|qist
sw: mkopo wako|mkopo wa|kulipia mkopo|kulipa mkopo|malipo ya mkopo|marejesho ya mkopo|rejesho la mkopo|rejesho|deni la mkopo|fuliza
my: ချေးငွေ အရစ်ကျ|ချေးငွေပြန်ဆပ်|အရစ်ကျငွေ|အကြွေး|ချေးငွေဆပ်|ချေးငွေအတိုး|အိမ်ရာချေးငွေ|ကားချေးငွေ|အရစ်ကျပေးချေမှု|အရင်းနှင့်အတိုး
km: បង់រំលស់កម្ចី|រំលស់កម្ចី|រំលស់|ប្រាក់កម្ចី|សងកម្ចី|បង់កម្ចី|បង់រំលស់ឡាន|បង់រំលស់ផ្ទះ|ឥណទានផ្ទះ|ប្រាក់ដើមនិងការប្រាក់|សងបំណុល|បំណុល
lo: ຄ່າງວດເງິນກູ້|ຄ່າງວດ|ງວດທີ|ຄ່າງວດລົດ|ຄ່າງວດເຮືອນ|ຜ່ອນຊຳລະ|ຜ່ອນລົດ|ຊຳລະໜີ້|ໜີ້ສິນ|ຕົ້ນທຶນແລະດອກເບ້ຍ|ຊຳລະຄືນເງິນກູ້
tet: prestasaun|prestasaun empréstimu|empréstimu|prestasaun fulan|selu empréstimu|prestasaun karreta|prestasaun uma|deve|dívida|tusan
fil: hulog sa loan|hulog sa bahay|hulog sa sasakyan|hulog sa kotse|hulog sa motor|bayad sa loan|bayad sa utang|installment|hulugan|na-release na ang loan|inutang|amortisasyon|amortization|buwanang hulog
th: ค่างวดรถ|ค่างวดบ้าน|ผ่อนบ้าน|ผ่อนรถ|งวดที่|ชำระสินเชื่อ|ชำระเงินกู้|เงินกู้เข้า|สินเชื่อบุคคล|เงินต้นและดอกเบี้ย|ชำระคืนเงินกู้|ผ่อนชำระงวด|กยศ
vi: nợ gốc|nợ gốc và lãi|gốc và lãi|gốc lãi|vay mua nhà|vay mua xe|khoản trả góp|kỳ trả góp|trả góp kỳ|trả nợ|trả nợ khoản vay|thu nợ vay|thu nợ|đã thu nợ|khế ước|tiền vay|nợ vay|vay tiêu dùng|trả lãi vay|giải ngân khoản vay|thanh toán khoản vay|góp hàng tháng
ms: ansuran pinjaman|ansuran bulanan|ansuran kereta|ansuran rumah|ansuran pinjaman kereta|pinjaman kereta|pinjaman perumahan|pinjaman peribadi|bayaran ansuran|pembiayaan kereta|pembiayaan peribadi|pembiayaan perumahan|bayaran pinjaman|hutang|ptptn|bayaran balik pinjaman|pinjaman rumah
id: kpr|kredit kendaraan|kredit motor|kredit mobil|cicilan kpr|cicilan motor|cicilan mobil|cicilan rumah|cicilan pinjaman|angsuran kpr|angsuran pinjaman|angsuran kredit|angsuran motor|angsuran mobil|pokok pinjaman|pokok dan bunga|bunga pinjaman|bunga kredit|pencairan pinjaman|pinjaman online|pinjol|kta|utang|bayar cicilan|bayar angsuran|cicilan ke
ko: 상환|주택담보대출|신용대출|카드론|전세대출|학자금대출|대출이자|대출원금|대출상환|자동차할부|회차
ja: 住宅ローン|カードローン|ローン返済|ご返済|返済額|自動車ローン|分割返済|割賦
zh-Hant: 房貸|車貸|信貸|學貸|應繳本息|本息|分期貸款|私人貸款|按揭|樓按|供款|分期付款|貸款還款|貸款供款
zh-Hans: 应还本息|本息|个人住房贷款|住房贷款|房贷|车贷|按揭|分期还款|贷款还款|消费贷
si: නිවාස ණය|වාහන ණය|ණය වාරිකය
ta: நகைக் கடன்|வீட்டுக் கடன்|வாகனக் கடன்|தனிநபர் கடன்
bn: ব্যক্তিগত ঋণ|গৃহঋণ|গাড়ি ঋণ|ঋণের কিস্তি
ne: घर कर्जा|कर्जाको किस्ता|गाडी कर्जा|सवारी कर्जा
mr: वाहन कर्ज|गृह कर्ज|कर्जाचा हप्ता|कर्ज हप्ता
hi: ऋण खाता|गृह ऋण|वाहन ऋण|होम लोन|कार लोन
ur: کار فنانسنگ|فنانسنگ|ہوم لون|لون
fa: قسط وام|قسط تسهیلات|قسط قرضه|ghest|vam
he: הלוואתך|תשלום הלוואה|תשלום משכנתא
ar: قسط القرض|قسط السلفه|قسط التمويل|القسط عدد|قسط عدد|مرابحه|تمويل شخصي|التمويل الشخصي|قسط
hy: վարկ|վարկի|վարկի հերթական վճար|վարկի վճար|հիփոթեք
ka: სესხი|sesxi|seskhi|სესხის|sesxis|seskhis|სესხის შენატანი|sesxis shenatani|seskhis shenatani|სესხის გადახდა|sesxis gadaxda|seskhis gadakhda|განვადება|ganvadeba|იპოთეკა|ipoteka|სესხის დაფარვა|sesxis dafarva|seskhis dafarva
mn: зээл|zeel|зээлийн|zeeliin|зээлийн эргэн төлөлт|zeeliin ergen tulult|зээлийн төлбөр|zeeliin tulbur
tg: қарз|карз|қисти навбатии қарз|кисти навбатии карз|қисти қарз|кисти карз|қисти навбатӣ|кисти навбати|кредит
tk: karz|karzyňyz|karzyňyzyň|karz tölegi|kredit
uz: kredit|кредит|kredit bo'yicha|kredit boyicha|кредит бўйича|oylik badal|ойлик бадал|nasiya|насия|muddatli to'lov|muddatli tolov|муддатли тўлов|ipoteka|ипотека
ky: насыя|насыяңыз|насыяныз|насыяңыздын|насыяныздын|кредит|бөлүп төлөө|болуп толоо
kk: несие|несие бойынша|кезекті жарна|кезекти жарна|несие төлемі|несие толеми|бөліп төлеу|болип толеу|ипотека|жарна
az: kredit|kreditiniz|kredit üzrə|kredit ödənişi|taksit|ipoteka
tr: taksit|taksidi|kredi taksiti|konut kredisi|konut krediniz|konut kredinize|ihtiyaç kredisi|ihtiyaç krediniz|ihtiyaç kredinizin|taşıt kredisi|taksit tutarı|kredi ödemesi
ru: взнос по кредиту|vznos po kreditu|ежемесячный взнос|ezhemesyachnyy vznos|ezhemesiachnyi vznos|взнос по рассрочке|vznos po rassrochke|кредита|kredita|кредиту|kreditu|ипотека|ipoteka|ипотеки|ipoteki|ипотеке|ipoteke|займ|zaym|zaim|займа|zayma|zaima|займу|zaymu|zaimu|рассрочки|rassrochki|рассрочке|rassrochke|погашения кредита|pogasheniya kredita|pogasheniia kredita|в счет погашения кредита|v schet pogasheniya kredita|v schet pogasheniia kredita|лизинг|lizing|лизинговый платеж|lizingovyy platezh|lizingovyi platezh|кредитный договор|kreditnyy dogovor|kreditnyi dogovor|кредитному договору|kreditnomu dogovoru
is: afborgun|afborgun láns|afborgun af láni|húsnæðislán|bílalán|lán
ht: prè|prè a|vèsman prè
pt: descontamos do empréstimo|empréstimo m-pesa|parcela do empréstimo|prestação do empréstimo|prestação do crédito
en: repay your loan|loan repayment|loan instalment|loan installment|emi of|personal finance|home finance|auto finance|car finance|housing finance|finance account|finance installment|finance instalment|finance instalments|murabaha
de: kreditantrag|darlehensantrag|ratenkredit|rahmenkredit|sofortkredit|konsumkredit|autokredit|kreditanfrage|kreditwunsch|darlehen|privatkredit|onlinekredit|dispokredit|dispo|Kreditrate|Darlehensrate|Leasingrate|Tilgung|Kreditzahlung|Baufinanzierung|Hypothekarzins|Hypothekenrate
nl: leningaanvraag|kredietaanvraag|persoonlijke lening|maandaflossing|aflossing|kredietaflossing|hypotheekaflossing|hypotheek|woonkrediet|autolening|lening
sv: lan ansokan|laneansokan|lanelofte|privatlan|billan|bolan|ränta och amortering|amortering|lånebetalning|bolån|bolånebetalning|billån|lån
nb: lanesoknad|forbrukslan|boliglan|billan|terminbeløp|avdrag|renter og avdrag|boliglån|billån|lån
da: laneansogning|boliglan|billan|kviklan|ydelse på dit|låneydelse|afdrag|afdrag på lån|billån|boliglån|realkredit|lån
fi: lainahakemus|lainahakemuksesi|asuntolaina|kulutusluotto|lainan lyhennys|lyhennys|lainanlyhennys|lainanhoito|lainanhoitoerä|asuntolainan lyhennys|autolaina
hu: kolcsonkerelem|hitelkerelem|hitelkerelme|szemelyi kolcson|kolcson|kolcsone|kolcsont|hitel|hitele|hitelt|törlesztőrészlet|törlesztőrészletet|törlesztőrészlete|törlesztés|hiteltörlesztés|hitelrészlet|lakáshitel|személyi kölcsön|kölcsön|hiteled
et: laenutaotlus|laenutaotlust|laenuleping|laen|laenu|laenumakse|kodulaenu|kodulaen|laenu kuumakse|kodulaenu kuumakse|järelmaks|osamakse
pl: pozyczka|pozyczki|pozyczke|kredyt|kredytu|wniosek kredytowy|wniosek o kredyt|rata kredytu|rata pożyczki|rata kredytu hipotecznego|rata leasingu|spłata kredytu|spłata pożyczki|spłata raty|kredyt hipoteczny|kredytu hipotecznego|hipoteka|rata
cs: pujcka|pujcku|pujcky|uver|uveru|splátka úvěru|splátka hypotéky|splátka půjčky|splátka|hypotéka|hypotéky|úvěr|úvěru|půjčka|půjčky
sk: pozicka|pozicku|pozicky|uver|uveru|splátka úveru|splátka hypotéky|splátka pôžičky|splátka|hypotéka|hypotéky|úver|úveru|pôžička|pôžičky
hr: kredit|kredita|zajam|zajma|pozajmica|pozajmice|rata kredita|rata|rata zajma|anuitet|anuitet po kreditu|kreditu|stambeni kredit|otplata kredita|otplata
bs: kredit|kredita|zajam|zajma|pozajmica|pozajmice|rata kredita|rata|rata zajma|anuitet|anuitet po kreditu|kreditu|stambeni kredit|otplata kredita|otplata
sr: kredit|kredita|zajam|zajma|pozajmica|pozajmice|rata kredita|рата кредита|rata|рата|rata zajma|рата зајма|anuitet|ануитет|anuitet po kreditu|ануитет по кредиту|кредит|кредита|kreditu|кредиту|stambeni kredit|стамбени кредит|otplata kredita|отплата кредита|otplata|отплата|зајам|зајма|позајмица
cnr: kredit|kredita|zajam|zajma|pozajmica|pozajmice|rata kredita|rata|rata zajma|anuitet|anuitet po kreditu|kreditu|stambeni kredit|otplata kredita|otplata
sl: kredit|kredita|posojilo|posojila|obrok|obrok kredita|obrok posojila|anuiteta|stanovanjski kredit|hipotekarni kredit
mk: кредит|кредитот|заем|рата|rata|ратата|ratata|рата од кредит|rata od kredit|рата од кредитот|rata od kreditot|kredit|kreditot|ануитет|anuitet|zaem|станбен кредит|stanben kredit
bg: вашият кредит|потребителски кредит|бърз кредит|заем|заемът|вноска по кредит|vnoska po kredit|вноска по кредита|vnoska po kredita|вноската по кредита|vnoskata po kredita|месечна вноска|mesechna vnoska|месечната вноска|mesechnata vnoska|погасителна вноска|pogasitelna vnoska|кредит|kredit|кредита|kredita|zaem|заема|zaema|ипотека|ipoteka|ипотечен кредит|ipotechen kredit
ro: imprumut|imprumutul|creditul tau|creditul dvs|creditul dumneavoastra|creditul de|credit de nevoi personale|cererea de credit|rata creditului|rată credit|rata la credit|rată împrumut|rata împrumutului|credit ipotecar|rată|ratei|rambursare credit
lv: aizdevums|aizdevuma|kredits|kredīta maksājums|kredīts|kredīta|hipotekārais kredīts|līzings|līzinga maksājums|mājokļa kredīts
lt: paskola|paskolos|kreditas|paskolos įmoka|būsto paskola|būsto paskolos įmoka|lizingas|lizingo|kredito įmoka
uk: кредит|кредиту|позика|позику|позики|внесок за кредитом|vnesok za kredytom|щомісячний внесок|shchomisyachnyy vnesok|черговий внесок|cherhovyy vnesok|кредитом|kredytom|іпотека|ipoteka|іпотеки|ipoteky|іпотекою|ipotekoyu|розстрочка|rozstrochka|розстрочки|rozstrochky|розстрочкою|rozstrochkoyu|миттєва розстрочка|myttyeva rozstrochka|погашення кредиту|pohashennya kredytu|погашення|pohashennya|лізинг|lizynh
be: крэдыт|пазыка
sq: kredia|hua|huaja|huaja juaj|kësti|kësti i kredisë|këst|këstin|kredi|kredisë|huasë|hipotekë
el: δανειο|δανειου|δόση|δόση δανείου|δόση του δανείου|δανείου|δάνειο|στεγαστικό
gl: prestamo|hipoteca
`),
  account: lines(`
be: рахунку|на рахунку|вашым рахунку|на вашым рахунку|па вашым рахунку|рахунак
uk: рахунком|rakhunkom|за рахунком|za rakhunkom|вашим рахунком|vashym rakhunkom|за вашим рахунком|za vashym rakhunkom|твоїм рахунком|tvoyim rakhunkom|за твоїм рахунком|za tvoyim rakhunkom
af: a/k|rekeningnommer|jou rekening|jou tjekrekening|jou spaarrekening|rek nr|rek.
am: ሂሳብ ቁጥር|ሂሳብ ቁጥርዎ|አካውንት|አካውንትዎ|የባንክ ሂሳብ|የቁጠባ ሂሳብ|የቁጠባ ሂሳብዎ
mg: kaontinao|kaonty laharana|kaontinareo|kaonty|tahirinao|tahiry|kaonty mvola
rw: konti yanyu|konti ya|konti nimero|momo yawe|konti yawe ya|konti yo kwizigama
so: akoonkaaga|akoonka|akoon|xisaab|xisaab lambar|boorsadaada|boorsada|akoonkaaga evc|xisaabtaada
sw: akaunti ya|akaunti yako ya|akaunti yako namba|akaunti no|akaunti na.|pochi|pochi yako|m-pesa yako|airtel money yako|tigo pesa yako|halopesa yako|akaunti ya akiba
my: စာရင်း|စာရင်းနံပါတ်|သင့်အကောင့်|သင့်စာရင်း|သင့်ဘဏ်စာရင်း|အကောင့်နံပါတ်|ငွေစာရင်း|စုငွေစာရင်း|ပိုက်ဆံအိတ်
km: គណនីរបស់អ្នក|គណនីរបស់លោកអ្នក|គណនីសន្សំ|កាបូប|កាបូបលុយ|គណនីលេខ|គណនីចរន្ត
lo: ບັນຊີຂອງທ່ານ|ບັນຊີທ່ານ|ເລກທີບັນຊີ|ບັນຊີເງິນຝາກ|ກະເປົາເງິນ|ເງິນຝາກປະຢັດ
tet: ita-nia konta|konta poupansa|konta númeru|númeru konta|numeru konta|karteira|konta korrente|konta bankária
fil: account|iyong account|savings account|savings mo|maya mo|wallet mo|iyong wallet|acct|ipon mo|bank account
th: เลขบัญชีรับ|เลขบัญชี|บัญชีออมทรัพย์|บัญชีเงินฝาก|บัญชีของคุณ|บัญชีของท่าน|วอลเล็ท|กระเป๋าเงิน|บัญชีกระแสรายวัน
vi: tài khoản của bạn|tài khoản thanh toán|tài khoản số|tài khoản của quý khách|tài khoản tiết kiệm|số tk|tk số|ví điện tử|ví của bạn|tktt|sổ tiết kiệm|trên tài khoản của bạn|trên tài khoản của quý khách|trên tài khoản
ms: akaun anda|akaun simpanan|akaun semasa|no akaun|nombor akaun|akn|dompet|e-dompet|akaun simpanan anda|e-wallet|akaun bank
id: rekening anda|rekening kamu|rekeningmu|rekening tabungan|nomor rekening|no rekening|no. rekening|akun|akun anda|akun kamu|akunmu|dompet|dompet digital|tabungan anda|tabunganmu|giro
ko: 입출금계좌|급여통장|내 통장|주계좌|적금계좌|예금계좌|입금계좌
ja: 普通預金口座|貯蓄口座|お客さまの口座|お客様の口座|引落口座|ご利用口座|普通口座
zh-Hant: 儲蓄戶口|支票戶口|往來戶口|活期帳戶|活儲帳戶|薪轉帳戶|數位帳戶|存款帳戶
si: ඉතුරුම් ගිණුම|ඉතුරුම් ගිණුමේ|ginuma|ginumen|ginumata
ta: கணக்கில்|கணக்கு எண்|சேமிப்புக் கணக்கு|kanakku|kanakkil
bn: সঞ্চয়ী হিসাব|হিসাব নং|hisab
ne: बचत खाता|khata|खाताको
mr: बचत खाते|बचत खात्यात|khatyat|khate|khatyatun
hi: बचत खाता|बचत खाते|बचत खाते में|khate|khate me|khate mein|khata|khate se
ar: الحساب عدد|حسابكم الجاري|حسابك الجاري|حساب التوفير|حسابكم عدد|الحساب الجاري
tg: ҳисоби шумо|хисоби шумо
tk: hasabyňyz
uz: hisobingiz|ҳисобингиз
ky: эсебиңиз|эсебиниз|эсеп|эсебиңизден|эсебинизден
kk: шотыңыз|шотыныз|шот
tr: hesabın|hesabından|hesabınızdan|vadesiz hesabından|vadesiz hesabınızdan|vadeli hesabın|vadeli hesabınız|birikim hesabı|tasarruf hesabı
ru: сч|сч.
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
nl: kredietkaartbetaling
fr: prélèvement de votre encours carte|prélèvement encours carte|prélèvement de l'encours carte|prélèvement de l'encours de votre carte|prélèvement de votre encours cb|prélèvement encours cb|prélèvement de l'encours cb|prélèvement de votre encours de carte|encours carte prélevé|encours cb prélevé|votre encours carte a été prélevé|votre encours carte a été débité|débit de votre encours carte
zh-Hans: 信用卡缴费
zh-Hant: 信用卡繳費|繳信用卡
af: betaling ontvang op jou kredietkaart|betaling op jou kredietkaart|jou kredietkaartbetaling|betaling na jou kredietkaart|kredietkaart afbetaal
sw: malipo ya kadi ya mkopo|malipo ya kadi yako ya mkopo|umelipa kadi ya mkopo|umelipa kadi yako ya mkopo
my: ခရက်ဒစ်ကတ် ငွေပေးချေ|ခရက်ဒစ်ကတ် ပေးချေ|ခရက်ဒစ်ကတ် ပေးဆောင်
km: បង់កាតឥណទាន|ទូទាត់កាតឥណទាន|ការបង់ប្រាក់កាតឥណទាន
lo: ຊຳລະບັດສິນເຊື່ອ|ຊຳລະຍອດບັດສິນເຊື່ອ|ຈ່າຍບັດເຄຣດິດ
tet: selu kartaun kréditu|pagamentu kartaun kréditu
fil: bayad sa card|binayaran mo ang credit card|bayad sa iyong credit card|bayad sa credit card mo
vi: thanh toán thẻ tín dụng thành công|trả nợ thẻ tín dụng|thanh toán dư nợ thẻ tín dụng|thanh toán sao kê thẻ
ms: bayaran kad kredit|bayar kad kredit|bayaran bil kad kredit|bayaran kad kredit anda
id: bayar tagihan kartu kredit|pembayaran tagihan kartu kredit|pembayaran tagihan kk|pelunasan kk
tr: kredi kartı ödemeniz|kredi kartı ödemeniz alınmıştır|kredi kartı ödemeniz alındı|kart ödemeniz alındı|kart ödemeniz alınmıştır|kredi kartı borç ödemeniz alınmıştır|kredi kartı borç ödemeniz alındı|kart borcunuz ödendi|kredi kartı borcunuz ödendi
ru: халва погашено|погашение задолженности|погашена задолженность|погашение кредитной карты|погашение долга по карте
`),
  fromPerson: lines(`
af: deur|betaler|sender|gestuur deur|gekrediteer deur|ontvang van
am: ላኪ|የላኪ ስም|ከ
mg: avy amin'i|avy amin'ny|avy tamin'i|avy tamin'ny|mpandefa|nalefan'i|nalefan'ny|nandefasan'i|nandefasan'ny|naverin'ny
rw: aturutse kuri|aturutse kwa|avuye kwa|avuye muri|uvuye muri|biturutse kwa|uwohereje|yoherejwe na|na
so: ka socota|ka socda|ka timid|ka yimid|ka socotay|diraha|laga helay|uu soo diray
sw: kutoka kwa|mtumaji|aliyetuma|imetumwa na|zimetumwa na|umetumiwa na|kutoka akaunti ya|na
my: ပေးပို့သူအမည်|ငွေလွှဲသူ|ပို့သူ|ငွေပေးပို့သူ|ငွေလွှဲသူအမည်|အကောင့်မှ
km: អ្នកផ្ញើ|អ្នកផ្ទេរ|ឈ្មោះអ្នកផ្ញើ|ពីគណនី|ពីលោក|ពីលោកស្រី|គណនីប្រភព
lo: ຜູ້ໂອນ|ຜູ້ສົ່ງ|ຜູ້ສົ່ງເງິນ|ຊື່ຜູ້ໂອນ|ຈາກບັນຊີ|ບັນຊີຕົ້ນທາງ|ຜູ້ຝາກ
tet: remetente|haruka-na'in|orijen|husi konta|hosi konta|husi sr|husi sra
fil: mula|galing|galing sa|nagpadala|pinadala ni|sender
th: ผู้โอน|ผู้ส่งเงิน|ผู้ส่ง|ผู้ฝาก|ชื่อผู้โอน|บัญชีต้นทาง|ต้นทาง|จากบัญชี
ms: pengirim|nama pengirim|penghantar|pembayar|daripada akaun|diterima daripada|nama penghantar|dari akaun
ta: அனுப்பியவர்|அனுப்புநர்
bn: প্রেরক|prerok
ne: पठाउने
hi: प्रेषक|भेजने वाला
ur: بھیجنے والا|بھیجنے والے|کی جانب سے|کی طرف سے|bhejne wala|bhejne wale|ki taraf se|ki janib se
fa: فرستنده|ارسال کننده|واریز کننده|پرداخت کننده|از سوی|az taraf
he: שולח|שם השולח|מעביר|השולח|משלם
hy: ուղարկող|վճարող
ka: გამგზავნი|gamgzavni|გადამხდელი|gadamxdeli|gadamkhdeli
mn: илгээгч|ilgeegch|шилжүүлэгч|shiljuulegch
tg: фиристанда|фиристодагон|пардохткунанда
tk: iberiji|tarapyndan|ugradyjy|töleýji
uz: jo'natuvchi|jonatuvchi|жўнатувчи|yuboruvchi|юборувчи|kimdan|кимдан|to'lovchi|tolovchi|тўловчи
ky: жөнөтүүчү|жонотуучу|тарабынан|кимден
kk: жіберуші|жиберуши|кімнен|кимнен|атынан|төлеуші|толеуши
az: göndərən|göndərən tərəf|tərəfindən|ödəyən
tr: gönderen|gönderici|tarafından|gönderen adı
lt: mokėtojas|siuntėjas|nuo|iš
lv: maksātājs|sūtītājs|nosūtītājs|no
et: maksja|saatja|maksjalt
sq: dërguesi|dërgues|urdhëruesi|paguesi|pagues|nga
bg: наредител|nareditel|вносител|vnositel|изпращач|izprashtach|платец|platets|от|ot
mk: налогодавач|nalogodavac|уплаќач|uplakac|испраќач|isprakac|од|od
sl: plačnik|nalogodajalec|pošiljatelj|od
cnr: platitelj|uplatilac|uplatitelj|nalogodavac|nalogodavatelj|pošiljalac|pošiljatelj|od
bs: platitelj|uplatilac|uplatitelj|nalogodavac|nalogodavatelj|pošiljalac|pošiljatelj|od
hu: feladó|küldő|utaló|átutaló|megbízó|befizető|indító
is: frá|sendandi|greiðandi
pap: di|remitente
ht: moun ki voye|moun ki voye a|ekspeditè|peyè|nan men|bò kote
ca: ordenant|remitent|de part de|pagador
en: remitter|sender|originator|ordering party|paid by|deposited by|remitted by|transferred by|sent by
ro: din contul|din cont|expeditor|ordonator|plătitor
pt: da|do|da conta|remetente|ordenada por|ordenado por|ordenante|enviada por|enviado por|remetida por|remetido por|feita por|efetuada por|efectuada por|depositado por|depositada por|pagador
es: desde|del|de la cuenta|desde la cuenta
it: dal|dalla|dai|dal conto|ordinante|mittente|da parte di|inviato da|disposto da|dall
fr: depuis|du compte|émis par|emis par|de la part de|donneur d'ordre|employeur|expéditeur|envoyé par|versé par|payeur|ordonnateur
zh-Hant: 由賬戶|由戶口|由帳戶|由您|由閣下|從賬戶|從戶口|從帳戶|從您|匯款人|付款方|轉出帳戶|匯款銀行
zh-Hans: 由账户|由您|从账户|从您|付款人姓名|转账人|汇款人|打款人
pl: z rachunku|z konta|nadawca|zleceniodawca|wpłacający|płatnik|przelew od
cs: z uctu|odesílatel|plátce|protiúčet|příkazce
sk: z uctu|odosielateľ|platiteľ|protiúčet|príkazca
ru: со счета|плательщик|platelschik|platelshchik|от кого|ot kogo|отправитель перевода|otpravitel perevoda|от клиента|ot klienta
uk: з рахунку|платник|platnyk|від кого|vid koho|відправник переказу|vidpravnyk perekazu
de: vom konto|von konto|Auftraggeber|Auftraggeberin|Absender|Absenderin|Einzahler|Zahlungspflichtiger
nl: van rekening|opdrachtgever|afzender|betaler
sv: fran konto|från|avsändare|betalare|insättare
nb: fra konto|fra|avsender|betaler|innbetaler
da: fra konto|fra|afsender|betaler|indbetaler
hr: s racuna|sa racuna|platitelj|uplatilac|uplatitelj|nalogodavac|nalogodavatelj|pošiljalac|pošiljatelj|od
sr: sa racuna|са рачуна|platitelj|платитељ|uplatilac|уплатилац|uplatitelj|уплатитељ|nalogodavac|налогодавац|nalogodavatelj|налогодаватељ|pošiljalac|пошиљалац|pošiljatelj|пошиљатељ|od|од
vi: tu tk|tu tai khoan|người chuyển|bên chuyển|từ tk|từ stk|nguồn tiền|tk chuyển|tên người gửi|tài khoản nguồn|người trả tiền
id: dari rekening|nama pengirim|sumber|asal|rekening asal|rek asal|dari sdr|dari sdri|dari bpk|dari ibu|diterima dari|berasal dari|pengirim dana|dr
el: απο λογαριασμο|αποστολέας|εντολέας|καταθέτης|πληρωτής|από
ar: من حساب|من طرف|من عند|من قبل|الامر|المحول|من لدن|الدافع|المحيل|من السيد|من السيده|اسم المرسل
fi: maksajalta|lähettäjältä|maksaja|lähettäjä
si: ගෙන්|වෙතින්|එවන්නා|යවන්නා
ja: さんから|様から|さまから|ちゃんから|くんから|振込依頼人|ご依頼人|お振込人|送金者|送金人|送付元
ko: 님으로부터|님에게서|보낸 분|보낸 사람|보내는분|송금인|입금인|입금하신 분|출금계좌
`),
  cash: lines(`
af: kontant onttrek|kontantonttrekking|kontant getrek|kitsbank|outomatiese tellermasjien|onttrekking by
am: ከኤቲኤም|ከኤቲኤም ማሽን|ኤቲኤም|ጥሬ ገንዘብ|ጥሬ ገንዘብ አውጥተዋል|ገንዘብ አውጥተዋል|ከወኪል
mg: lelavola|fakana lelavola|naka lelavola|fisintonana vola|vola lelavola|nisintona lelavola|gab|dab
rw: kubikuza amafaranga|amafaranga mu ntoki|mu ntoki|wabikuje|mwabikuje|atm ya|ku mashini
so: caddaan|lacag caddaan ah|caddaan ah|lacag kala bax|atm-ka|kala baxday|wakiilka|lacag la baxid
sw: umetoa pesa|umetoa fedha|umetoa pesa taslimu|umetoa taslimu|pesa taslimu|fedha taslimu|taslimu|kutoa pesa taslimu|utoaji wa pesa|utoaji wa fedha|utoaji pesa|umetoa pesa atm|kutoka atm|kwenye atm
my: ငွေသားထုတ်|ငွေသားထုတ်ယူ|အေတီအမ်|ငွေထုတ်စက်|ငွေသားထုတ်ယူမှု|atm မှ ငွေထုတ်
km: ដកសាច់ប្រាក់|ការដកសាច់ប្រាក់|ម៉ាស៊ីន atm|ដកលុយ|បើកលុយ|ម៉ាស៊ីនអេធីអឹម|អេធីអឹម
lo: ຖອນເງິນສົດ|ກົດເງິນ|ຕູ້ atm|ຕູ້ເອທີເອັມ|ກົດເງິນສົດ|ເບີກເງິນສົດ
tet: levantamentu|levantamentu atm|foti osan iha atm|hasai osan iha atm|atm|osan iha atm|mákina atm
fil: nag-withdraw|na-withdraw|withdrawal|sa atm|atm|nag-withdraw ka ng|kumuha ka ng cash|cash mula sa atm
th: ถอนเงินสด|ถอนเงินไม่ใช้บัตร|กดเงิน|ตู้ atm|ถอนเงินจากตู้|เบิกเงินสด|ตู้เอทีเอ็ม
id: penarikan|penarikan atm|penarikan uang|ambil uang|ambil tunai|tarik uang|setor tunai di|setoran tunai di|mesin atm|tunai di atm|cash withdrawal
ko: 현금 인출|현금 출금|atm 출금|atm 인출|현금출금|cd 출금|창구출금|창구 출금
ja: atmお引き出し|atm出金|現金引き出し|お引出し|現金お引き出し
zh-Hant: atm提款|櫃員機提款|自動櫃員機|現金提款|櫃檯提款|跨行提款|無卡提款|撳錢|攞錢
zh-Hans: 自助取款|柜面取款|跨行取款|atm取款|柜台取现
ur: کیش|نقد|اے ٹی ایم سے
fa: عابر بانک|وجه نقد|دریافت وجه نقد|نقدی|ای تی ام|khodpardaz
he: מזומן|במזומן|מכשיר אוטומטי
ar: الشباك الاوتوماتيكي|الموزع الالي|شباك اوتوماتيكي|جهاز السحب الالي|الصراف|مكينه الصراف|ماكينه الصراف|السحب الالي|سحب كاش|كاش من الصراف|كاش من الماكينه|سحبت كاش|جهاز الصراف|جهاز الصراف الالي
tg: банкомат|гирифтани пули нақд|гирифтани пули накд|пули нақд|пули накд
tk: bankomat|bankomatdan|nagt pul|nagt pul almak
cnr: bankomat|bankomata|bankomatu|podizanje gotovine|isplata gotovine|isplata s bankomata|isplata sa bankomata|gotovina s bankomata|gotovina sa bankomata|podigli ste
hr: bankomat|bankomata|bankomatu|podizanje gotovine|isplata gotovine|isplata s bankomata|isplata sa bankomata|gotovina s bankomata|gotovina sa bankomata|podigli ste
hu: készpénzfelvét|készpénzfelvétel|bankautomatából|automatából|pénzfelvétel|felvettél|kivettél|ATM készpénzfelvét
sk: bankomat|bankomatu|z bankomatu|výber z bankomatu|výber hotovosti|vybrali ste
cs: bankomat|bankomatu|výběr z bankomatu|výběr hotovosti|vybral jste|vybrala jste|vybrali jste
pl: bankomat|bankomatu|bankomacie|z bankomatu|wypłata z bankomatu|wypłata gotówki|wypłata w bankomacie|wypłaciłeś|wypłaciłaś
fi: nosto|käteisnosto|automaattinosto|ottonosto|otto-automaatti|otto-automaatista|pankkiautomaatti|pankkiautomaatista
da: hævning|kontanthævning|automathævning|hæveautomat|pengeautomat
nb: uttak|minibankuttak|kontantuttak|minibank
sv: uttag|kontantuttag|bankomatuttag|bankomat|uttagsautomat
nl: geldopname|cashopname|geldafhaling|afhaling|geldautomaat|geldmaat|automaat|bankautomaat
de: Behebung|Barbehebung|Bankomatbehebung|Bargeldbezug|Bancomatbezug|Bezug am|Fremdautomat|Fremdautomaten|Bankomat|Bancomat|Geldautomat|Geldautomaten
pap: bankomátiko|bankomatico|atm
pt: levantamento multibanco|levantamento atm|levantamento em numerário|levantamento em atm|levantamento em caixa automático|saque|saque no caixa|levantaste|levantou|sacou
en: withdraw|withdrew|atm withdrawal|cash withdrawal
ru: poluchenie nalichnymi|poluchenie nalichnykh|получение наличных|выдача наличных|vydacha nalichnyh|vydacha nalichnykh|снятие наличных|снятие в банкомате|банкомате|bankomate|банкомата|bankomata|в банкомате|v bankomate|наличными|nalichnymi|snyatie nalichnyh|sniatie nalichnykh|snyatie v bankomate|sniatie v bankomate|выдано|vydano|сняли|snyali|sniali|вы сняли|vy snyali|vy sniali|выдача|vydacha
it: prelievo bancomat|prelievo allo sportello|prelievo sportello|prelievo di contante|prelievo contanti|allo sportello|sportello atm
ro: retragere numerar|retragere de numerar|retragere bancomat|retragere atm|bancomat|bancomatul|extragere numerar|eliberare numerar|ATM-ul|ați retras|ai retras
bg: теглене на atm|теглене от банкомат|теглене на каса|теглене на пари|банкомат|bankomat|банкомата|bankomata|теглене|teglene|teglene ot bankomat|изтеглихте|izteglihte|теглихте|teglihte|от банкомат|ot bankomat
mk: подигање на готовина|подигање од банкомат|банкомат|bankomat|банкоматот|bankomatot|подигање готовина|podiganje gotovina|подигнавте|podignavte|повлекување готовина|povlekuvanje gotovina|од банкомат|od bankomat
sr: подизање новца|podizanje novca|bankomat|банкомат|bankomata|банкомата|bankomatu|банкомату|podizanje gotovine|подизање готовине|isplata gotovine|исплата готовине|isplata s bankomata|исплата с банкомата|isplata sa bankomata|исплата са банкомата|gotovina s bankomata|готовина с банкомата|gotovina sa bankomata|готовина са банкомата|podigli ste|подигли сте
bs: podizanje novca|bankomat|bankomata|bankomatu|podizanje gotovine|isplata gotovine|isplata s bankomata|isplata sa bankomata|gotovina s bankomata|gotovina sa bankomata|podigli ste
sl: dvig na bankomatu|gotovinski dvig|bankomat|bankomata|bankomatu|dvig gotovine|dvignili ste
el: ανάληψη μετρητών|ανάληψη από ατμ|ανάληψη από atm|ανάληψη|ανάληψη από ATM|κάνατε ανάληψη
uk: зняття в банкоматі|готівка|hotivka|готівку|hotivku|готівки|hotivky|готівкою|hotivkoyu|банкоматі|bankomati|банкомату|bankomatu|в банкоматі|v bankomati|зняття готівки|znyattya hotivky|видача готівки|vydacha hotivky
be: зняцце наяўных|выдача наяўных|наяўныя
tr: para çekimi|nakit çekme|atm|bankamatik|bankamatikten|para çekme|para çektin|para çektiniz|nakit çekim|nakit avans|atm'den
az: nağd pul çıxarma|nağd vəsaitin çıxarılması|bankomat|nağdlaşdırma|nağd pul|nağd pulun verilməsi|bankomatdan
is: úttekt|úttekt í hraðbanka|reiðufjárúttekt|hraðbanki|hraðbanka
et: sularaha väljamakse|väljamakse automaadist|sularahaautomaat|sularahaautomaadist|automaadist|sularaha väljavõtt|pangaautomaat
lv: naudas izņemšana|skaidras naudas izņemšana|skaidrās naudas izņemšana|bankomāts|bankomātā|bankomāta|izņemta skaidra nauda|izņēmāt|izņemšana bankomātā
lt: išgryninimas|bankomatas|bankomate|bankomato|grynųjų išėmimas|grynųjų pinigų išėmimas|išgryninote|išgryninta|išėmėte
sq: tërheqje atm|tërheqje kesh|tërheqje parash|bankomat|bankomati|bankomatit|tërheqje|tërheqje cash|keni tërhequr|ATM
ca: retirada de caixer|retirada
ka: თანხის განაღდება|ნაღდი ფულის გატანა|ბანკომატი|bankomati|ბანკომატიდან|bankomatidan|განაღდება|ganagdeba|ganaghdeba|tanxis ganagdeba|tankhis ganaghdeba|გაანაღდეთ|gaanagdet|gaanaghdet
hy: կանխիկացում բանկոմատից|բանկոմատ|կանխիկացում|կանխիկացվել է|կանխիկ գումար
kk: қолма-қол ақша алу|ақша шешу|банкомат|колма-кол акша алу|қолма-қол ақша|колма-кол акша
ky: накталай акча алуу|акча чечүү|банкомат|накталай акча|накталай акча берүү|накталай акча беруу
uz: naqd pul yechish|pul yechish|bankomat|банкомат|bankomatdan|банкоматдан|naqd pul|нақд пул|нақд пул ечиш|naqd pul oldingiz|нақд пул олдингиз
mn: бэлэн мөнгө авалт|бэлэн мөнгө авлаа|бэлнээр авлаа|атм|atm|бэлэн мөнгө|belen mungu|belen mungu avlaa
vi: rút tiền mặt|rút tiền atm
ms: pengeluaran tunai|pengeluaran wang|keluaran tunai|pengeluaran atm|keluarkan wang|keluar duit|wang tunai|pengeluaran wang tunai|mesin atm|pengeluaran di atm|cdm|mesin deposit tunai|pengeluaran tunai atm
`),
  limit: lines(`
hy: վարկային սահմանաչափ|օրական սահմանաչափ|նոր սահմանաչափ|սահմանաչափ
ka: საკრედიტო ლიმიტი|sakredito limiti|დღიური ლიმიტი|dgiuri limiti|dghiuri limiti|ახალი ლიმიტი|axali limiti|akhali limiti
kk: несие лимиті|несие лимити|күндік лимит|кундик лимит|жаңа лимиті|жана лимити
ko: 이용 한도|일일 한도|카드 한도|한도
ja: 限度額|ご利用可能枠|利用可能枠|利用枠
zh-Hant: 信用額度|卡片額度|額度|每日限額|限額
zh-Hans: 信用额度|卡片额度|额度|每日限额|限额
fa: سقف اعتبار|سقف روزانه|سقف جدید
ar: الحد الائتماني|الحد اليومي|حد جديد|الحد الجديد|حد البطاقة|حد الصرف
he: מסגרת אשראי|המגבלה היומית
ne: क्रेडिट सीमा|दैनिक सीमा|नयाँ सीमा
ur: کریڈٹ کی حد|روزانہ حد|نئی حد|کریڈٹ لمٹ
bn: ক্রেডিট সীমা|দৈনিক সীমা|নতুন সীমা
sq: kufiri i kredisë|kufiri ditor|kufi i ri|kufiri i kartës|kufiri
et: krediidilimiit|päevalimiit|kaardi limiit
is: lánsheimild|kortaheimild|heimild|úttektarheimild|dagleg heimild
hu: hitelkeret|kártyalimit|napi limit|költési limit
fi: luottoraja|kortin raja|päiväraja|käyttöraja|ostoraja|nostoraja
da: kreditgrænse|kortgrænse|dagsgrænse|beløbsgrænse|grænse|kreditmaksimum
nb: kredittgrense|kortgrense|dagsgrense|beløpsgrense|grense|dagsgrensen|kortgrensen
sv: dagsgräns|kortgräns
af: kredietlimiet|daaglikse limiet|kaartlimiet|eft-limiet|daaglikse eft-limiet|jou limiet
am: ገደብዎ|የዝውውር ገደብዎ|ዕለታዊ ገደብ|ዕለታዊ የዝውውር ገደብዎ|የብድር ገደብ|የቀን ገደብ|የካርድ ገደብ|ገደብ
mg: fetran'ny|ny fetran'ny|fetra isan'andro|fetran'ny famindram-bola
rw: igipimo ntarengwa|igipimo ntarengwa cyo|igipimo cyo kohereza|ntarengwa
so: xadkaaga|xadka maalinlaha|xadka maalinlaha ah|xadka lacag diristaada|waxaa laga dhigay|laga dhigay
sw: kikomo cha|kikomo chako|kikomo chako cha|ukomo|ukomo wa|ukomo wako|kikomo cha mkopo|kikomo cha siku|kikomo kipya|kikomo cha kadi
my: ခရက်ဒစ်လီမိတ်|ကန့်သတ်ငွေပမာဏ
fil: credit limit|limit mo
th: วงเงินบัตร|วงเงินบัตรเครดิต|วงเงินต่อวัน
vi: hạn mức thẻ|hạn mức tín dụng|hạn mức chi tiêu|hm
ms: had transaksi|had kad|had perbelanjaan|had bulanan
id: limit kartu|limit harian|limit transaksi|limit kredit|plafon|batas harian|batas limit
hi: क्रेडिट सीमा|उपलब्ध सीमा|उपलब्ध लिमिट|लिमिट|दैनिक सीमा|नई सीमा
ru: использовано|ispolzovano|в т.ч. кредит|в том числе кредит|v t.ch. kredit|v tom chisle kredit|кредитный лимит|kreditny limit
fr: decouvert autorise|montant autorise
`),
  purchase: lines(`
tet: kompra|kompra ho kartaun|kompra online|sosa online|sosa iha|sosa ho kartaun|pagamentu ho kartaun|pagamentu kartaun|pagamentu qr|gazolina|kombustivel|kombustível|mina|skan qr|scan qr|skan no selu|uza kartaun|tap kartaun|gastu iha loja|enkomenda|kartaun uza ona
tk: ýangyç
ar: عمليه انترنت|عمليه عبر الانترنت|عمليه نقاط البيع|عمليه شراء|لقد أنفقت|أنفقت|قمت بشراء|لقد اشتريت|قمت بعملية شراء|دفع بدون تلامس|دفعة بدون تلامس|شراء بدون تلامس|الدفع بدون تلامس|عملية لا تلامسية
bg: покупката|похарчихте|похарчи|купихте|пазарувахте|направихте покупка|безконтактно плащане|безконтактна покупка
mk: купувањето|потрошивте|потроши|купивте|бесконтактно плаќање|бесконтактна трансакција
en: you spent|you have spent|you've spent|you bought|you just spent|you purchased|contactless payment|contactless purchase|contactless transaction|tap to pay|pay at pump|pay-at-pump|pay at the pump|fuel purchase
es: gastaste|has gastado|usted gastó|compraste|has comprado|hiciste una compra|has hecho una compra|realizaste una compra|has realizado una compra|pago sin contacto|pago contactless|compra sin contacto|compra contactless|gasto en|gasto de|gasto con tarjeta
pt: você gastou|gastaste|você comprou|compraste|você fez uma compra|fizeste uma compra|realizaste uma compra|você realizou uma compra|pagamento contactless|pagamento por aproximação|compra por aproximação|pagamento sem contacto|compra contactless|compra no crédito|compra no débito|compra no crédito de|compra no débito de|compra com crédito|compra com débito|compra a crédito|compra a débito|gasto|gasto de|gasto em|gasto no cartão|abasteceu|abasteceste|abastecimento|gasto internacional
fr: vous avez dépensé|tu as dépensé|vous avez acheté|tu as acheté|vous avez effectué un achat|paiement sans contact|achat sans contact
it: hai speso|ha speso|hai acquistato|hai comprato|hai fatto un acquisto|hai effettuato un acquisto|pagamento contactless|acquisto contactless|pagamento senza contatto|transazione contactless
de: ausgegeben|eingekauft|gekauft|kontaktlose zahlung|kontaktlose kartenzahlung|kontaktloses bezahlen|kontaktlos bezahlt|Bankomatkartenzahlung|Debitkartenzahlung|Kreditkartenzahlung
nl: uitgegeven|gekocht|gepind|contactloze betaling|contactloos betaald|contactloze aankoop|je spendeerde|je gaf uit|u gaf uit|je hebt uitgegeven|kaarttransactie|pastransactie
da: du har brugt|du brugte|du har handlet for|du har handlet|du har købt|du købte|kontaktløst køb
nb: du har brukt|du brukte|du har handlet for|du har handlet|du handlet for|du har kjøpt|du kjøpte|kontaktløst kjøp
sv: du har handlat för|du har handlat|du handlade för|du handlade|du har köpt|du köpte|du har spenderat|du spenderade|kontaktlös betalning
fi: käytit|olet käyttänyt|ostit|olet ostanut|lähimaksuosto
is: þú eyddir|þú hefur eytt|þú keyptir|þú hefur keypt|þú verslaðir|greiðsla með korti|kortagreiðsla|kortafærsla|greitt með korti
pl: wydałeś|wydałaś|wydano|kupiłeś|kupiłaś|zrobiłeś zakupy|zrobiłaś zakupy|płatność zbliżeniowa|transakcja zbliżeniowa|zakup zbliżeniowy
cs: utratili jste|utratil jste|utratila jste|utratil jsi|utratila jsi|nakoupili jste|nakoupil jste|nakoupila jste|nakoupil jsi|bezkontaktní platba|bezkontaktní nákup
sk: minuli ste|minul si|minula si|utratili ste|nakúpili ste|nakúpil si|nakúpila si|kúpili ste|bezkontaktná platba|bezkontaktný nákup
hu: költöttél|elköltöttél|ön költött|ön elköltött|vásároltál|ön vásárolt|vettél|érintéses fizetés|érintőkártyás fizetés|érintéses vásárlás|bankkártyás tranzakció|kártyás tranzakció
ro: ai cheltuit|ați cheltuit|ai cumpărat|ați cumpărat|ai făcut o cumpărătură|ați efectuat o cumpărătură|plată contactless|tranzacție contactless|cumpărătură|cumpărătura|achiziție
hr: potrošili ste|potrošio si|potrošila si|kupili ste|kupio si|kupila si|obavili ste kupnju|beskontaktno plaćanje|beskontaktna kupnja|beskontaktna transakcija|kartična transakcija|kartično plaćanje|kartična kupnja
sr: потрошили сте|potrošili ste|потрошио си|потрошила си|купили сте|kupili ste|beskontaktno plaćanje|бесконтактно плаћање|beskontaktna transakcija|бесконтактна трансакција|kartična transakcija|kartično plaćanje|картична трансакција|картично плаћање
bs: potrošili ste|potrošio si|potrošila si|kupili ste|beskontaktno plaćanje|beskontaktna transakcija|kartična transakcija|kartično plaćanje
cnr: potrošili ste|kupili ste|beskontaktno plaćanje
sl: porabili ste|zapravili ste|kupili ste|porabil si|porabila si|opravili ste nakup|brezstično plačilo|brezstični nakup|brezkontaktno plačilo|kartično plačilo|kartična transakcija|kartični nakup|avtorizacija kartice|nakup|poraba|spletna transakcija
uk: ви витратили|витратили|витрачено|ви купили|ви придбали|безконтактна оплата|безконтактний платіж|безконтактна покупка|авторизація за кордоном|avtoryzatsiya za kordonom
be: вы выдаткавалі|выдаткавана|вы патрацілі|вы купілі|бескантактавая аплата|бескантактавы плацеж|аплата карткай|аплата картай|аплата карткі|аплата|пакупка|купля|новая аплата
ru: вы потратили|потрачено|вы купили|вы совершили покупку|ты потратил|ты потратила|бесконтактная оплата|бесконтактный платёж|бесконтактная покупка|авторизация за рубежом|avtorizaciya za rubezhom|avtorizatsiia za rubezhom
el: ξοδέψατε|ξόδεψες|αγοράσατε|αγόρασες|κάνατε αγορά|έκανες αγορά|κάνατε μια αγορά|ανέπαφη συναλλαγή|ανέπαφη πληρωμή|ανέπαφη αγορά
sq: keni shpenzuar|ke shpenzuar|shpenzuat|keni blerë|ke blerë|bletë|pagesë pa kontakt|pagesa pa kontakt|pagesë kontaktless
et: kulutasid|kulutasite|ostsid|ostsite|oled kulutanud|viipemakse|viipekaardimakse
lv: jūs iztērējāt|iztērējāt|tu iztērēji|iztērēji|nopirkāt|jūs nopirkāt|bezkontakta maksājums|bezkontakta pirkums|jūs samaksājāt|samaksājāt
lt: išleidote|išleidai|nusipirkote|pirkote|apsipirkote|jūs išleidote|bekontaktis mokėjimas|bekontaktis atsiskaitymas|atsiskaitymas
ca: has gastat|heu gastat|vas gastar|has comprat|heu comprat|pagament sense contacte|compra sense contacte|pagament contactless
gl: gastaches|gastou vostede|mercaches|compraches|pagamento sen contacto|compra sen contacto
tr: harcadın|harcadınız|harcama yaptınız|harcama yaptın|satın aldınız|satın aldın|alışveriş yaptın|alışveriş yaptınız|temassız ödeme|temassız işlem|temassız alışveriş|temassız harcama|akaryakıt|yakıt
az: xərclədiniz|xərclədin|alış-veriş etdiniz|alış-veriş etdin|satın aldınız|satın aldın|təmassız ödəniş|təmassız əməliyyat|alış-veriş|alış veriş|alışveriş|yanacaq
kk: жұмсадыңыз|сіз жұмсадыңыз|сатып алдыңыз|түйіспесіз төлем|байланыссыз төлем|жанармай
ky: сарптадыңыз|сиз сарптадыңыз|сатып алдыңыз|күйүүчү май|куйуучу май|май куюу
uz: sarfladingiz|siz sarfladingiz|xarid qildingiz|kontaktsiz to'lov|yoqilg'i|yoqilgi|ёқилғи|benzin|бензин
tg: шумо харҷ кардед|харҷ кардед|харид кардед|сӯзишворӣ|сузишвори
mn: та зарцууллаа|зарцуулсан|та худалдан авалт хийлээ|худалдан авалт хийлээ|картаар төлсөн|шатахуун|shatahuun
ka: დახარჯეთ|თქვენ დახარჯეთ|დახარჯე|იყიდეთ|შეიძინეთ|უკონტაქტო გადახდა|საწვავი|sawvavi|satsvavi|ბენზინი|benzini
hy: դուք ծախսեցիք|ծախսեցիք|գնեցիք|դուք գնեցիք|անհպում վճարում|քարտով վճարում|վճարում քարտով|նոր վճարում|քարտով գնում|վառելիք|բենզին
af: jy het spandeer|spandeer|jy het gekoop|bestee|kontaklose betaling|kontaklose aankoop|aankoop|aankope|aanlyn transaksie|aanlyn aankoop|tik-en-betaal|tik en betaal|kaarttransaksie|kaartaankoop|pos-aankoop|vir aankoop|kaartbetaling|qr-betaling
id: kamu belanja|anda berbelanja|kamu berbelanja|berbelanja|anda telah berbelanja|anda membelanjakan|kamu membelanjakan|anda bertransaksi|kamu bertransaksi|pembayaran nirsentuh|pembayaran tanpa sentuh|transaksi contactless|pembayaran contactless|pembayaran nirkontak|belanja online|belanja di|transaksi belanja|transaksi pembelian|transaksi luar negeri|transaksi online|transaksi merchant|transaksi kartu|transaksi kartu kredit|transaksi kartu debit|pembayaran belanja|pembayaran pesanan|pembayaran order|beli bensin|isi bensin|bbm|bensin|pertalite|pertamax|solar|bayar pakai qris|scan qris|scan qr|gesek kartu|tap kartu|kamu beli|beli
ms: anda berbelanja|anda telah berbelanja|anda membelanjakan|anda telah membelanjakan|anda telah membeli|bayaran tanpa sentuh|pembayaran tanpa sentuh|transaksi tanpa sentuh|beli|pembelian dalam talian|belian dalam talian|belian runcit|transaksi luar negara|digunakan di luar negara|digunakan di|bayaran qr|imbas qr|imbas dan bayar|scan qr|petrol|minyak|isi minyak|isian minyak|diesel|ron95|sentuh kad|leret kad|urus niaga kad|belanja|pesanan|bayaran kad|pembayaran kad
vi: bạn đã chi tiêu|bạn vừa chi tiêu|bạn đã chi|quý khách đã chi tiêu|quý khách vừa chi tiêu|bạn đã mua|bạn vừa mua|đã chi tiêu|thanh toán không tiếp xúc|thanh toán không chạm|thanh toán contactless|thanh toán một chạm|giao dịch nước ngoài|giao dịch tại nước ngoài|giao dịch trực tuyến|giao dịch online|quét mã|quét qr|quẹt thẻ|cà thẻ|chạm thẻ|xăng dầu|đổ xăng|mua xăng|mua sắm|mua hàng online|thanh toán online|thanh toán đơn hàng|đơn hàng|thanh toán tại cửa hàng|sử dụng thẻ tại|thanh toán bằng thẻ|thanh toán quét mã|vietqr|chi tiêu thẻ
fil: gumastos ka|nakabili ka|bumili ka|namili ka|may gastos|gastos sa|gastos mo|nag-swipe|nagswipe|swipe|tap|qr scan|qr payment|scan to pay|scan-to-pay|gasolina|krudo|pagbili|pagbili sa|pinamili|pinamili mo|binili|order mo|kumain ka|bayad sa tindahan|binili mo|bayad para sa order|grocery|pinagbilhan
th: คุณใช้จ่าย|คุณได้ใช้จ่าย|ท่านใช้จ่าย|คุณซื้อ|คุณได้ซื้อ|แตะจ่าย|ชำระแบบไร้สัมผัส|การชำระเงินแบบไร้สัมผัส|เติมน้ำมัน|รายการเติมน้ำมัน|สแกนชำระ|ซื้อของ|ซื้อสินค้าออนไลน์|ชำระเงินออนไลน์|ชำระเงินผ่านบัตร|ชำระผ่านบัตร|จ่ายผ่านบัตร|จ่ายด้วยบัตร|รายการใช้จ่าย|รายการซื้อ|ยอดใช้จ่าย|ยอดซื้อ|รายการใช้บัตร|ค่าสินค้า|ค่าน้ำมัน|คำสั่งซื้อ|ใช้จ่ายต่างประเทศ|รายการต่างประเทศ|สแกน qr|ชำระค่าสินค้าและบริการ|จ่ายค่าสินค้า|รูดซื้อ
zh-Hans: 您消费|你消费|您已消费|你已消费|您消费了|你消费了|您购买了|非接触支付|感应支付|挥卡支付|加油|购物|网购|境外刷卡|境外消费|购买|用餐|打车|买单|付款码|扫码付|刷脸支付|一键支付|支付宝支付|微信支付消费|签账
zh-Hant: 您消費|您已消費|你消費|你已消費|您購買了|您消費了|感應付款|非接觸式支付|拍卡付款|加油|入油|購物|網購|海外消費|海外簽賬|國外交易|境外交易|行動支付|掃碼付款|掃碼支付|信用卡消費|簽帳|購買|用餐|叫車|買單|拍卡|嘟卡
ja: 利用しました|利用されました|ご利用されました|買い物をしました|お買い物をしました|購入しました|使いました|タッチ決済|非接触決済|カード決済|カード利用|カードご利用|海外利用|海外でのご利用|オンライン決済|コード決済|スマホ決済|qrコード決済|給油|お会計|お買上げ|ネットショッピング|通販
ko: 사용했어요|사용하셨습니다|사용했습니다|썼어요|결제했어요|결제하셨습니다|결제했습니다|구매했어요|구매하셨습니다|비접촉 결제|터치 결제|컨택리스 결제|해외결제|해외사용|해외이용|해외승인|간편결제|온라인결제|주유|일시불|구매|구입|주문결제|카드결제|카드사용|카드이용
hi: आपने खर्च किए|आपने ख़र्च किए|खर्च किए|आपने खरीदारी की|खरीदारी की|संपर्क रहित भुगतान|कॉन्टैक्टलेस भुगतान
bn: আপনি খরচ করেছেন|খরচ করেছেন|কেনাকাটা করেছেন|আপনি কেনাকাটা করেছেন|কন্টাক্টলেস পেমেন্ট
ur: آپ نے خرچ کیے|خرچ کیے|آپ نے خریداری کی|خریداری کی
fa: خرج کردید|شما خرج کردید|خرید کردید|شما خرید کردید|خرید انجام دادید|پرداخت بدون تماس|پرداخت غیرتماسی
he: הוצאת סכום|קנית ב|רכשת ב|ביצעת רכישה|ביצעת עסקה|ביצעת קנייה|תשלום ללא מגע|עסקה ללא מגע
ne: तपाईंले खर्च गर्नुभयो|खर्च गर्नुभयो|किन्नुभयो|खरिद गर्नुभयो
si: ඔබ වියදම් කළා|ඔබ මිලදී ගත්තා|මිලදී ගන්නා ලදී|වියදම් කළා|වියදම් කර ඇත|වියදම් කරන ලදී|වියදම් විය
ta: செலவழித்தீர்கள்|நீங்கள் செலவழித்தீர்கள்|வாங்கினீர்கள்|நீங்கள் வாங்கினீர்கள்|அட்டைக் கொடுப்பனவு|அட்டை கொடுப்பனவு|கார்டு பேமெண்ட்|அட்டை மூலம் பணம்
te: ఖర్చు చేశారు|మీరు ఖర్చు చేశారు|కొనుగోలు చేశారు|మీరు కొనుగోలు చేశారు
km: អ្នកបានចំណាយ|លោកអ្នកបានចំណាយ|អ្នកបានទិញ|ការទិញតាមកាត|ការទិញ|ទិញទំនិញ|ទិញអនឡាញ|បង់ប្រាក់តាមអនឡាញ|ទូទាត់តាមអនឡាញ|ស្កេនបង់|ស្កេនបង់ប្រាក់|ស្កេន|ស្កេន qr|ការទូទាត់តាមកាត|បង់តាមកាត|ការប្រើប្រាស់កាត|ការចំណាយ|ចាក់សាំង|សាំង|ប្រេងឥន្ធនៈ|ចាក់ប្រេង|អូសកាត|ការទូទាត់ទំនិញ|ការបញ្ជាទិញ|ការកុម្ម៉ង់
lo: ທ່ານໄດ້ໃຊ້ຈ່າຍ|ທ່ານໃຊ້ຈ່າຍ|ທ່ານໄດ້ຊື້|ຊື້ສິນຄ້າດ້ວຍບັດ|ຊື້ສິນຄ້າ|ຊື້ເຄື່ອງ|ຊື້ອອນລາຍ|ຊື້ຂອງ|ມີການໃຊ້ບັດ|ການໃຊ້ບັດ|ເຕີມນ້ຳມັນ|ນ້ຳມັນ|ສະແກນ|ສະແກນ qr|ສະແກນຊຳລະ|ຮູດບັດ|ແຕະບັດ|ຊຳລະດ້ວຍບັດ|ຈ່າຍດ້ວຍບັດ|ຊຳລະຄ່າສິນຄ້າ|ຈ່າຍຄ່າສິນຄ້າ|ຊຳລະເງິນອອນລາຍ|ລາຍການຊື້|ລາຍການໃຊ້ຈ່າຍ|ໃຊ້ຈ່າຍ|ຄ່າສິນຄ້າ|ຄຳສັ່ງຊື້|lao qr
my: သုံးစွဲခဲ့သည်|ဝယ်ယူခဲ့သည်|သုံးစွဲခဲ့ပါသည်|ဝယ်ယူခဲ့ပါသည်|ဆီဖိုး|လောင်စာဆီ|ဓာတ်ဆီ|ကတ်အသုံးပြုမှု|ကဒ်အသုံးပြုမှု|ကတ်ဖြင့် ဝယ်ယူမှု|ကတ်ဖြင့်ဝယ်ယူမှု|ဝယ်ယူမှု|အွန်လိုင်းဝယ်ယူမှု|mmqr|qr ငွေပေးချေမှု|qr စကင်|စကင်ဖတ်|ပစ္စည်းဝယ်|ဈေးဝယ်ခြင်း|သုံးစွဲမှု|မှာယူမှု|အော်ဒါ
am: አውጥተዋል|ገዝተዋል|ወጪ አድርገዋል|ዕቃ ገዝተዋል|ዕቃ|ግዢ|ግዥ|ግብይት|ለገዙት|የገዙት|የካርድ ግዢ|ሱቅ
sw: umetumia|ulitumia|umenunua|ulinunua|malipo bila kugusa|manunuzi ya|manunuzi kwa kadi|ununuzi|ununuzi wa|malipo ya kadi|malipo kwa kadi|malipo dukani|malipo ya mtandaoni|gusa ulipe|gusa na ulipe|umenunua bidhaa|kununua
so: waxaad ku bixisay|waxaad iibsatay|waxaad isticmaashay|iib|iibka|iibkii|iibsi|iibsiga|iibsasho|gadasho|bixinta kaarka|alaab|alaab dhan
rw: mwakoresheje|waguze|mwaguze|igurwa|igurwa ryakorewe|kugura|ubuguzi|guhaha|ibyo waguze|wahashye|wahashye ibya|ikarita yawe yakoreshejwe
rn: mwakoresheje|mwaguze
ht: ou depanse|ou achte
mg: nandany ianao|nividy ianao|fividianana|fandaniana|nividy entana|fandaniana tamin'ny karatra|fividianana tamin'ny karatra|entana mitentina
pap: bo a gasta|bo a kumpra
eu: erosketa|erosi duzu
`),
  toPerson: lines(`
af: begunstigde|betaal aan|ontvanger|oorgeplaas na|gestuur aan|betaling aan
am: ወደ|ተቀባይ|የተቀባይ ስም|ለ|wede
mg: mpandray|ho an'i|ho an'ny|any amin'ny|any amin'i|an'i|mpahazo
rw: ajya kuri|ajya kuri konti ya|uwakiriye|uwohererejwe|kwa|uhawe|kuri konti ya
so: qaataha|loo diray|loo gudbiyay|loo wareejiyay|u gudbisay|qofka helaya|u
sw: kwenda kwa|kwenda akaunti|kwenda akaunti ya|kwenye akaunti ya|katika akaunti ya|kwa akaunti ya|mpokeaji|aliyepokea|anayepokea|mlengwa
my: ထံသို့|လက်ခံမည့်သူ|လက်ခံသူအမည်|လက်ခံသူစာရင်း|ငွေလက်ခံသူ|လက်ခံသူအကောင့်|ဆိုင်သို့
km: អ្នកទទួល|អ្នកទទួលប្រាក់|ឈ្មោះអ្នកទទួល|ជូន|ទៅឲ្យ|ទៅឱ្យ|ទៅគណនី|គណនីអ្នកទទួល|គណនីទទួល
lo: ໄປຍັງ|ໄປຫາ|ຜູ້ຮັບ|ຜູ້ຮັບເງິນ|ຊື່ຜູ້ຮັບ|ບັນຊີຜູ້ຮັບ|ບັນຊີປາຍທາງ|ໄປທີ່
tet: benefisiáriu|benefisiariu|simu-na'in|ba konta|destinatáriu|destinatariu|naran simu-na'in
fil: tatanggap|receiver|recipient|papunta sa|para sa|kay|ipinadala kay|sa pangalan ni
th: ผู้รับเงิน|ผู้รับโอน|ผู้รับ|ไปยัง|บัญชีผู้รับ|บัญชีปลายทาง|ชื่อผู้รับ|ปลายทาง
vi: tới|tới người thụ hưởng|người thụ hưởng|đơn vị thụ hưởng|tên người nhận|bên nhận|tài khoản nhận|đến tài khoản|tới tài khoản|đến stk|đến số tài khoản|tk nhận|tk thụ hưởng|gửi đến|gửi tới|nhà cung cấp
ms: penerima|nama penerima|akaun penerima|penerima bayaran
id: tujuan|rekening tujuan|rek tujuan|nama penerima|penerima dana|atas nama|rek. tujuan|dikirim ke|ditransfer ke
zh-Hans: 收款账户|收款账号|对方账户|转账对象|付给|给商家
ta: பெறுநர்|பயனாளி|பயனாளிக்கு
bn: প্রাপক|prapok
ne: प्रापक|पाउने
mr: लाभार्थी
hi: लाभार्थी|प्राप्तकर्ता
ur: وصول کنندہ|بنام
fa: گیرنده|مقصد|ذینفع|دریافت کننده|girande
he: מוטב|נמען|שם המוטב|המוטב|לנמען
ar: لفائده|لحساب|لحساب المستفيد|المستفيده|الي حساب|في حساب|الي محفظه|للمستفيد|المرسل اليه|المستلم
hy: ստացող|շահառու
ka: მიმღები|mimgebi|mimghebi|ბენეფიციარი|beneficiari|benefitsiari
mn: хүлээн авагч|huleen avagch|хэнд|hend
tg: гиранда|ба фоидаи|ба номи
tk: alyjy|peýda görüji|kime
uz: qabul qiluvchi|қабул қилувчи|kimga|кимга|oluvchi|олувчи|foydasiga|фойдасига
ky: алуучу|кимге|бенефициар|пайдасына
kk: алушы|кімге|кимге|пайдасына|бенефициар
az: alan|alan tərəf|alıcı|benefisiar|adlı şəxsə|şəxsə
tr: alıcı|alıcı adı|alıcısı|alıcısına|lehtar|lehtarı|adlı kişiye|kişiye|adına
uk: отримувач платежу|otrymuvach platezhu|на користь|na koryst|бенефіціар|benefitsiar|на ім'я|na imya|одержувач|oderzhuvach|одержувачу|oderzhuvachu
lt: gavėjas|gavėjui|asmeniui|gavėjo
lv: saņēmējs|saņēmējam|adresātam|personai|par labu
et: saaja|saajale|saajani|nimele
el: δικαιούχος|δικαιούχου|λήπτης|παραλήπτης|υπέρ|προς
sq: përfituesi|përfitues|marrësi|marrës|për|në favor të|te
bg: получател|poluchatel|получателя|poluchatelya|бенефициент|benefitsient|в полза на|v polza na|към|kam|на|na
mk: примач|primac|примачот|primacot|налогопримач|nalogoprimac|корисник|korisnik|во корист на|vo korist na|кон|kon|на сметката на|na smetkata na
sl: prejemnik|prejemnika|za prejemnika|v korist|upravičenec|na račun
cnr: primatelj|primalac|primaocu|primatelju|korisnik|u korist|prema|naručitelj uplate za
sr: primatelj|приматељ|primalac|прималац|primaocu|примаоцу|primatelju|приматељу|korisnik|корисник|u korist|у корист|prema|према|naručitelj uplate za|наручитељ уплате за
bs: primatelj|primalac|primaocu|primatelju|korisnik|u korist|prema|naručitelj uplate za
hr: primatelj|primalac|primaocu|primatelju|korisnik|u korist|prema|naručitelj uplate za
sk: príjemca|v prospech|komu|protiúčet|pre
cs: příjemce|ve prospěch|komu|protiúčet
pl: odbiorca|odbiorcy|beneficjent|na rzecz|dla
is: til|viðtakandi
da: til|modtager|betalingsmodtager
nb: til|mottaker|betalingsmottaker
sv: till|mottagare|betalningsmottagare
nl: ten gunste van|begunstigde|ontvanger|t.n.v.
de: zugunsten|zu Gunsten|zugunsten von|Empfänger|Empfängerin|Begünstigter|Begünstigte
pap: beneficiario|benefisiario|pa
ht: benefisyè|moun k ap resevwa
it: a favore di|beneficiario|in favore di
ca: a nom de|beneficiari|a favor de
es: llegó a|llegaron a|ya llegó a|ya llegaron a|ha llegado a|han llegado a|entregado a|entregados a
pt: chegou a|chegaram a|já chegou a|já chegaram a|entregue a|entregues a
en: in favour of|in favor of|to the account of|reached|has reached|have reached|is with|landed with|has landed with|arrived with|delivered to|now with
ro: in contul|in cont|beneficiar|destinatar|în favoarea
fr: vers|a destination de|au profit de|sont chez|est chez|est arrivé chez|sont arrivés chez|à destination de|au folio de|au bénéfice de|en faveur de|bénéficiaire
zh-Hant: 至|收款方|收款帳號|轉入帳戶|受款人|對方帳戶|付給|給商家
fi: saajalle|vastaanottajalle|saaja|vastaanottaja
hu: részére|számára|javára|kedvezményezett|címzett|jogosult
ru: для|бенефициар|beneficiar|benefitsiar|бенефициару|beneficiaru|benefitsiaru|в пользу|v polzu|получатель платежа|poluchatel platezha|получатель перевода|poluchatel perevoda|на имя|na imya|na imia|клиент банка|klient banka
si: වෙත|ලබන්නා|wetha
ja: さんに|様に|さまに|ちゃんに|くんに|さんへ|さまへ|さん宛|様宛|あて|様あて|さまあて|お受取人|お受取人名|振込先口座|お振込先|送付先|様への|さんへの
ko: 님에게|님께|납부처|수납기관|수취인|수취인명|받는 분|받는 사람|받는사람명|입금계좌|받는계좌
`),
  debitNoun: lines(`
be: аплата рахунку|аплата электраэнергіі|аплата камунальных паслуг|аплата страхоўкі|аплата інтэрнэту|аплата сувязі
gu: બિલ ચુકવણી|વીજ બિલ ચુકવણી|લાઇટ બિલ ચુકવણી|વીમા ચુકવણી
te: బిల్ చెల్లింపు|బిల్లు చెల్లింపు|విద్యుత్ బిల్లు చెల్లింపు|కరెంట్ బిల్లు చెల్లింపు|బీమా చెల్లింపు
sw: malipo ya kiotomatiki|malipo ya moja kwa moja|makato ya kiotomatiki|makato ya moja kwa moja|malipo ya bili|malipo ya umeme|malipo ya bima|malipo ya maji|malipo ya kodi|malipo ya pango|malipo ya ada|malipo ya karo|malipo ya intaneti|malipo ya luku
af: kaarttransaksie|aanlyn transaksie|aanlyn aankoop|kontant onttrek|kontantonttrekking|kaartbetaling|betaling gemaak
am: ክፍያ|የካርድ ክፍያ|የክፍያ ደረሰኝ|ክፍያዎ|ግዢዎ|የግዢ|ቀጥታ ዴቢት|አውቶማቲክ ክፍያ|የክፍያ መጠየቂያ ክፍያ|የመብራት ክፍያ|የኤሌክትሪክ ክፍያ|የውሃ ክፍያ|የኢንሹራንስ ክፍያ|የቤት ኪራይ ክፍያ|የኢንተርኔት ክፍያ|የስልክ ክፍያ|የግብር ክፍያ|የቢል ክፍያ
mg: fandoavana|fandoavam-bola|fandoavana tamin'ny karatra|fakana vola|famindram-bola vita|fandaniana
rw: ubwishyu|ubwishyu bwa|kwishyura|igikorwa cyo kwishyura|kubikuza
so: lacag bixin|lacag bixinta|lacag bixintii|lacag kala bax|bixinta|bixintii|kharash garayn
my: ဝယ်ယူမှု|သုံးစွဲမှု|ပေးချေမှု|ငွေချေမှု|ငွေထုတ်ယူမှု|ငွေထုတ်ခြင်း|အသုံးစရိတ်|ငွေထွက်|ဖြတ်တောက်ငွေ|ဖြတ်တောက်မှု|ကျသင့်ငွေ|ဘေလ်ပေးချေမှု|မီတာခပေးချေမှု|မီးဖိုးပေးချေမှု|ရေဖိုးပေးချေမှု|အာမခံပေးချေမှု|အိမ်ငှားခပေးချေမှု|အင်တာနက်ဖိုးပေးချေမှု|ဖုန်းဘေလ်ပေးချေမှု
km: ការទិញ|ការចំណាយ|ការដកប្រាក់|ការបង់ប្រាក់|ការទូទាត់ប្រាក់|ការកាត់ប្រាក់|កាត់ប្រាក់|ប្រាក់ចេញ|ចំណាយ|ផ្ទេរប្រាក់ចេញ|បង់ប្រាក់|ស្កេនបង់|ការបង់វិក្កយបត្រ|ការបង់ថ្លៃភ្លើង|ការបង់ថ្លៃទឹក|ការបង់ថ្លៃទូរស័ព្ទ|ការបង់ថ្លៃអ៊ីនធឺណិត|ការបង់ថ្លៃជួល|ការបង់ធានារ៉ាប់រង|ការបង់ពន្ធ
lo: ໃຊ້ຈ່າຍ|ຫັກເງິນ|ຫັກບັນຊີ|ຕັດເງິນ|ຫັກຈາກ|ຊຳລະເງິນ|ຈ່າຍເງິນ|ລາຍຈ່າຍ|ຖອນຈາກ|ຊື້ສິນຄ້າ|ລາຍການຊື້|ຖອນເງິນສົດ|ເກັບຄ່າ|ໂອນໄປ|ໂອນໃຫ້|ຊຳລະຄ່າໄຟ|ຊຳລະຄ່ານ້ຳ|ຊຳລະໃບບິນ|ຊຳລະຄ່າໂທລະສັບ|ຊຳລະຄ່າອິນເຕີເນັດ|ຈ່າຍຄ່າໄຟ|ຈ່າຍບິນ
tet: pagamentu|pagamentu ba|pagamentu iha|kompra|kompra iha|levantamentu|despeza|gastu|débitu|debitu|selu ba|selu iha
fil: gastos|bayad mo|bayad kay|bayad sa|bayad para sa|pagbabayad|pagbayad|pagbili|withdrawal|pag-withdraw|bawas|kaltas|bayad sa bill|bayad sa kuryente|bayad sa tubig|bayad sa internet|bayad sa upa|bayad sa insurance|bayad sa buwis|bayad sa matrikula|pagbabayad ng bill|pagbabayad ng kuryente
vi: khoản chi|chi tiêu tại|thanh toán tại|thanh toán cho|thanh toán đơn hàng|thanh toán hóa đơn|thanh toán hoá đơn|giao dịch thanh toán|giao dịch mua hàng|giao dịch thẻ|giao dịch rút tiền|mua sắm|mua hàng tại|rút tiền mặt|rút tiền atm|trả tiền|trả tiền điện|thanh toán tiền điện|thanh toán tiền nước|thanh toán tiền mạng|thanh toán internet|thanh toán cước|thanh toán bảo hiểm|thanh toán phí bảo hiểm|thanh toán tiền nhà|thanh toán học phí|nộp tiền điện|đóng tiền điện
ms: perbelanjaan|pembelian|pengeluaran|bayaran kepada|bayaran di|bayaran untuk|bayaran qr|bayaran bil|belian|transaksi debit|transaksi belian|transaksi kad|pengeluaran tunai|pengeluaran tunai atm|pengeluaran atm|bayaran kad|pembayaran kad|bayaran bil elektrik|bayaran bil air|bayaran bil telefon|bayaran bil internet|bayaran insurans|bayaran takaful|bayaran sewa|bayaran cukai|bayaran yuran|bayaran saman|pembayaran bil|pembayaran insurans
id: pembayaran ke|pembayaranmu|pembayaran kamu|pembayaran di|pembayaran untuk|pembayaran qris|pembayaran tagihan|pembayaran belanja|pembayaran merchant|pengeluaran|penarikan|transaksi belanja|transaksi debit|transaksi kartu|transaksi pembelian|transaksi pembayaran|pembelian|belanja|pembayaran listrik|pembayaran tagihan listrik|pembayaran air|pembayaran pdam|pembayaran asuransi|pembayaran premi|pembayaran premi asuransi|pembayaran internet|pembayaran telepon|pembayaran pajak|pembayaran pbb|pembayaran sewa|pembayaran kos|pembayaran spp|pembayaran uang sekolah|pembayaran bpjs
ko: 해외사용|해외이용|해외승인|해외결제|카드사용|카드이용|카드승인|이용금액|사용금액|결제금액|승인금액|거래금액|주유|납부|납입|수납|지출|일시불|구매|상환
ja: デビット承認|デビット取引|デビットお取引|海外でのお取引|海外利用|カードご利用分|カード決済|払込|お払込|納付|返済額|ご返済|ご返済額|お会計|給油|お支払金額|ご利用金額|ご購入|お引き出し|お引出し|自動送金|定額自動送金|請求書支払い|請求書払い|電気料金の支払い|電気料金支払い|ガス料金の支払い|水道料金の支払い|保険料の支払い|保険料支払い|公共料金の支払い|公共料金支払い|家賃の支払い|家賃支払い|税金の支払い|電話料金の支払い|通信料の支払い|学費の支払い
si: මිලදී ගැනීම|ගෙවීම|භාවිතය|බිල් ගෙවීම|බිල්පත් ගෙවීම|විදුලි බිල් ගෙවීම|විදුලි බිල ගෙවීම|ජල බිල ගෙවීම|රක්ෂණ ගෙවීම
ta: கொள்முதல்|வெளிநாட்டுப் பரிவர்த்தனை|உணவு ஆர்டர்|பண எடுப்பு|செலவு|selavu|பற்று|தானியங்கி கட்டணம்|தானியங்கி பற்று|தானியங்கி கழிப்பு|அட்டைக் கொடுப்பனவு|அட்டை கொடுப்பனவு|கொடுப்பனவு
bn: কেনাকাটা|বিদেশে ব্যবহার|নগদ উত্তোলন|বিল পরিশোধ|কার্ড লেনদেন|খরচ|কেনা|বিল পেমেন্ট|বিদ্যুৎ বিল পেমেন্ট|গ্যাস বিল পেমেন্ট|পানির বিল পেমেন্ট|ইন্টারনেট বিল পেমেন্ট|বীমা পেমেন্ট|ভাড়া পেমেন্ট|কর পরিশোধ|ফি পেমেন্ট
ne: खरिद|किनमेल|विदेशमा प्रयोग|नगद निकासी|बिल भुक्तानी|बिजुली बिल भुक्तानी|बिजुलीको बिल भुक्तानी|खानेपानी बिल भुक्तानी|इन्टरनेट बिल भुक्तानी|बीमा भुक्तानी
mr: खरेदी|रोख काढणे|रोख रक्कम काढली|विदेशात वापर|चा व्यवहार|बिल पेमेंट|वीज बिल भरणा|वीजबिल भरणा|बिल भरणा|विमा भरणा
hi: ख़रीद|खरीद|ख़रीदारी|खरीदारी|नकद निकासी|निकासी|बिल भुगतान|ईंधन|मासिक शुल्क|वार्षिक शुल्क|एसएमएस शुल्क|ऋण भुगतान|का लेनदेन|बिजली बिल भुगतान|बिजली का भुगतान|पानी बिल भुगतान|गैस बिल भुगतान|बीमा भुगतान|बीमा प्रीमियम भुगतान|किराया भुगतान|कर भुगतान|फीस भुगतान|स्कूल फीस भुगतान
ur: ادائیگی|بل کی ادائیگی|آن لائن خریداری|بیرون ملک استعمال|بیرونِ ملک استعمال|ٹرانزیکشن|چارجز|ماہانہ فیس|سالانہ فیس|خودکار کٹوتی|خودکار ادائیگی|ڈائریکٹ ڈیبٹ|کٹوتی|بجلی کے بل کی ادائیگی|گیس کے بل کی ادائیگی|انشورنس کی ادائیگی|کرایہ کی ادائیگی|فیس کی ادائیگی
fa: برداشت وجه|خرید اینترنتی|تراکنش خرید|کارمزد|کارمزد انتقال|پرداخت قبض|پرداخت اینترنتی|دریافت وجه نقد|دریافت وجه نقد از خودپرداز|انتقال وجه|پرداخت قسط|فیس انتقال|استفاده از کارت|پرداخت بل|رسید qr|رسید خرید|رسید پرداخت|bardasht|bardasht az kart|kharid|kharid ba kart|pardakht|karmozd|karmozd enteghal|پرداختی|پرداخت بیمه|پرداخت حق بیمه|پرداخت اجاره|پرداخت شارژ ساختمان|پرداخت شهریه|پرداخت مالیات|پرداخت عوارض|پرداخت جریمه|پرداخت اینترنت|پرداخت برق
he: חיוב|עסקה בכרטיסך|עסקה באינטרנט|רכישה בחו"ל|רכישה באינטרנט|תשלום ארנונה|תשלום חשבון|משיכה|משיכת מזומן|העברה יוצאת|דמי כרטיס|דמי ניהול|עמלת פעולה|תשלום משכנתא|חיוב חודשי|תדלוק|תשלום הלוואה|החזר הלוואה|תשלום חשבון חשמל|תשלום חשמל|תשלום חשבון מים|תשלום מים|תשלום גז|תשלום ביטוח|תשלום שכר דירה|תשלום שכירות|תשלום קנס|תשלום מס|תשלום אינטרנט|תשלום טלפון|תשלום ועד בית|תשלום חשבונות
hy: գործարք|գնում|առցանց գնում|վճարում|միջնորդավճար|կանխիկացում|հերթական վճար|վարկի վճար|բաժանորդավճար|ամսավճար|հեռախոսահամարի լիցքավորում|հեռախոսի լիցքավորում|բջջային լիցքավորում|ավտովճարում|ավտոմատ վճարում|ուղղակի դեբետ|ավտոմատ գանձում|հաշվի վճարում|վճարում հաշվի|էլեկտրաէներգիայի վճարում|հոսանքի վճարում|գազի վճարում|ջրի վճարում|ապահովագրության վճարում|վարձի վճարում|ինտերնետի վճարում|հեռախոսի վճարում|հարկի վճարում|կոմունալ վճարում|տուգանքի վճարում
ka: გადახდა|gadaxda|gadakhda|შენაძენი|shenadzeni|ონლაინ შენაძენი|onlain shenadzeni|შესყიდვა|shesyidva|shesqidva|ტრანზაქცია|tranzaqcia|tranzaktsia|ტრანზაქცია საზღვარგარეთ|tranzaqcia sazgvargaret|tranzaktsia sazghvargaret|განაღდება|ganagdeba|ganaghdeba|თანხის განაღდება|tanxis ganagdeba|tankhis ganaghdeba|საკომისიო|sakomisio|სესხის შენატანი|sesxis shenatani|seskhis shenatani|ანგარიშსწორება|angarishsworeba|angarishstsoreba|ყოველთვიური გადასახადი|yoveltviuri gadasaxadi|qoveltviuri gadasakhadi|დენის გადასახადი|denis gadasaxadi|denis gadasakhadi|სესხის დაფარვა|sesxis dafarva|seskhis dafarva|გადასახადის გადახდა|gadasaxadis gadaxda|gadasakhadis gadakhda|დენის გადახდა|denis gadaxda|denis gadakhda|გაზის გადახდა|gazis gadaxda|gazis gadakhda|წყლის გადახდა|wylis gadaxda|tsqlis gadakhda|დაზღვევის გადახდა|dazgvevis gadaxda|dazghvevis gadakhda|ქირის გადახდა|qiris gadaxda|kiris gadakhda|ინტერნეტის გადახდა|internetis gadaxda|internetis gadakhda|კომუნალურის გადახდა|komunaluris gadaxda|komunaluris gadakhda|ჯარიმის გადახდა|jarimis gadaxda|jarimis gadakhda|ელექტროენერგიის გადახდა|eleqtroenergiis gadaxda|elektroenergiis gadakhda
tg: харид|пардохт|пардохти интернетӣ|пардохти интернети|пардохти онлайн|амалиёт дар хориҷа|амалиёт дар хорича|гирифтани пули нақд|гирифтани пули накд|комиссия|ҳаққи хизмат|хакки хизмат|пардохти моҳона|пардохти мохона|пардохти қарз|пардохти карз|қисти навбатӣ|кисти навбати|пардохти ҳисоб|пардохти хисоб|пардохти барқ|пардохти барк|пардохти об|пардохти суғурта|пардохти сугурта|пардохти хизматҳои коммуналӣ|пардохти хизматхои коммунали|пардохти интернет|пардохти андоз
tk: satyn alyş|onlaýn töleg|töleg|daşary ýurtda geçirilen amal|aýlyk töleg|karz tölegi|hyzmat haky|komissiýa
uz: xarid|харид|to'lov|tolov|тўлов|onlayn to'lov|onlayn tolov|онлайн тўлов|xorijdagi operatsiya|хориждаги оператсия|naqd pul yechish|нақд пул ечиш|komissiya|комиссия|xizmat haqi|хизмат ҳақи|kredit to'lovi|kredit tolovi|кредит тўлови|oylik to'lov|oylik tolov|ойлик тўлов|oylik badal|ойлик бадал|chiqim|чиқим|avtoto'lov|avtotolov|автотўлов|avtomatik to'lov|avtomatik tolov|автоматик тўлов|hisob to'lovi|hisob tolovi|ҳисоб тўлови|elektr energiyasi to'lovi|elektr energiyasi tolovi|электр энергияси тўлови|gaz to'lovi|gaz tolovi|газ тўлови|suv to'lovi|suv tolovi|сув тўлови|sug'urta to'lovi|sugurta tolovi|суғурта тўлови|ijara to'lovi|ijara tolovi|ижара тўлови|internet to'lovi|internet tolovi|интернет тўлови|telefon to'lovi|telefon tolovi|телефон тўлови|soliq to'lovi|soliq tolovi|солиқ тўлови|kommunal to'lov|kommunal tolov|коммунал тўлов|jarima to'lovi|jarima tolovi|жарима тўлови
ky: сатып алуу|интернет-төлөм|интернет-толом|төлөм|толом|чет өлкөдөгү операция|чет олкодогу операция|накталай акча беруу|накталай акча берүү|которуу комиссиясы|комиссия|кезектеги төлөм|кезектеги толом|насыя төлөмү|насыя толому|айлык акысы|автотөлөм|автотолом|автоматтык төлөм|автоматтык толом|эсепти төлөө|эсепти толоо|коммуналдык төлөм|коммуналдык толом|камсыздандыруу төлөмү|камсыздандыруу толому|салык төлөмү|салык толому
kk: сатып алу|төлем|толем|онлайн төлем|онлайн толем|интернет төлем|интернет толем|шетелдегі операция|шетелдеги операция|аударым комиссиясы|комиссия|қолма-қол ақша алу|колма-кол акша алу|кезекті жарна|кезекти жарна|несие төлемі|несие толеми|ай сайынғы төлем|ай сайынгы толем|айлық ақы|айлык акы|қызмет ақысы|кызмет акысы|автотөлем|автотолем|автоматты төлем|автоматты толем
az: ödəniş|kartla ödəniş|onlayn ödəniş|onlayn alış-veriş|alış-veriş|alış|alış əməliyyatı|xərc|məxaric|nağdlaşdırma|nağd pulun verilməsi|nağd pulun çıxarılması|xaricdə əməliyyat|komissiya|xidmət haqqı|aylıq haqq|aylıq ödəniş|kredit ödənişi|kommunal ödəniş|yanacaq hesablaşması|avtomatik ödəniş|birbaşa debet|avtoödəniş|faktura ödənişi|işıq pulu ödənişi|qaz pulu ödənişi|su pulu ödənişi|sığorta ödənişi|kirayə ödənişi|internet ödənişi|telefon ödənişi|vergi ödənişi|cərimə ödənişi|elektrik enerjisi ödənişi
uk: оплата карткою|oplata kartkoyu|оплата товарів|oplata tovariv|оплата товарів і послуг|oplata tovariv i posluh|оплата за qr|oplata za qr|купівля карткою|kupivlya kartkoyu|покупка карткою|pokupka kartkoyu|купівля в інтернеті|kupivlya v interneti|покупка в інтернеті|pokupka v interneti|покупка за кордоном|pokupka za kordonom|купівля за кордоном|kupivlya za kordonom|операція|operatsiya|операція карткою|operatsiya kartkoyu|операція за карткою|operatsiya za kartkoyu|транзакція|tranzaktsiya|транзакція за карткою|tranzaktsiya za kartkoyu|витрата|vytrata|витрати|vytraty|розрахунок|rozrakhunok|розрахунок карткою|rozrakhunok kartkoyu|платіж|platizh|платіж карткою|platizh kartkoyu|вихідний платіж|vykhidnyy platizh|вихідний переказ|vykhidnyy perekaz|видача|vydacha|видача готівки|vydacha hotivky|зняття в банкоматі|znyattya v bankomati|внесок|vnesok|щомісячний внесок|shchomisyachnyy vnesok|черговий внесок|cherhovyy vnesok|внесок за кредитом|vnesok za kredytom|погашення|pohashennya|погашення кредиту|pohashennya kredytu|дострокове погашення|dostrokove pohashennya|комісія за|komisiya za|комісія банку|komisiya banku|плата|plata|плата за|plata za|абонплата|abonplata|абонентська плата|abonentska plata|оренда|orenda|податок|podatok|штраф|shtraf|авторизація за кордоном|avtoryzatsiya za kordonom|оплата рахунку|oplata rakhunku|оплата рахунків|oplata rakhunkiv|оплата електроенергії|oplata elektroenerhiyi|оплата газу|oplata hazu|оплата води|oplata vody|оплата опалення|oplata opalennya|оплата інтернету|oplata internetu|оплата телефону|oplata telefonu|оплата зв'язку|oplata zvyazku|оплата страхування|oplata strakhuvannya|оплата страховки|oplata strakhovky|оплата оренди|oplata orendy|оплата комунальних|oplata komunalnykh|оплата комунальних послуг|oplata komunalnykh posluh|оплата податку|oplata podatku|оплата податків|oplata podatkiv|оплата штрафу|oplata shtrafu|оплата навчання|oplata navchannya
et: kaardimakse|kaardimakse välismaal|ost|kaardiost|kaarditehing|tehing|tehing kaardiga|tehing välismaal|ost välismaal|internetiost|veebiost|e-ost|väljaminev makse|väljuv makse|maksekorraldus|püsimakse|e-arve püsimakse|püsikorraldus|otsekorraldus|laenumakse|kodulaenu kuumakse|laenu kuumakse|kuumakse|kuumaks|osamakse|teenustasu|kuutasu|hooldustasu|haldustasu|tasu|vahendustasu|sularaha väljavõtt|sularaha väljamakse|sularahaautomaat|liikmemaks|liikmetasu|tellimus|üür|maamaks|trahv|arve tasumine|arve maksmine|elektriarve makse|elektriarve tasumine|gaasiarve makse|veearve makse|telefoniarve makse|internetiarve makse|kindlustusmakse|üürimakse|kommunaalarve makse|e-arve makse
el: πληρωμή με κάρτα|αγορά|αγορά με κάρτα|αγορές|ηλεκτρονική αγορά|διαδικτυακή αγορά|συναλλαγή με κάρτα|συναλλαγή στο εξωτερικό|αγορά στο εξωτερικό|πληρωμή λογαριασμού|πάγια εντολή|άμεση χρέωση|χρέωση|χρέωση κάρτας|δόση|δόση δανείου|η δόση|προμήθεια|έξοδα|έξοδα τήρησης|συνδρομή|μηνιαία συνδρομή|ανάληψη|ανάληψη μετρητών|ανάληψη από ATM|ανάληψη από ΑΤΜ|ενοίκιο|φόρος|πρόστιμο|ανανέωση χρόνου ομιλίας|ανανέωση|πληρωμή ρεύματος|πληρωμή νερού|πληρωμή ασφάλειας|πληρωμή ασφαλίστρων|πληρωμή ενοικίου|πληρωμή τηλεφώνου|πληρωμή φόρου|πληρωμή κοινοχρήστων|εξόφληση λογαριασμού
sq: pagesë me kartë|pagesë me kartelë|pagesa me kartë|blerje|blerje me kartë|blerje me kartelë|blerje online|transaksion online|transaksion jashtë vendit|transaksion me kartë|pagesë online|pagesë jashtë vendit|shpenzim|shpenzim me kartë|shpenzim me kartelë|dalje|dalje nga llogaria|debitim|debitim direkt|urdhër i përhershëm|kësti|këst|kësti i kredisë|kësti i huasë|komision|komisioni|komision mirëmbajtjeje|tarifë|tarifë mujore|abonim|abonimi|tërheqje|tërheqje parash|tërheqje cash|tërheqje nga bankomati|tërheqje në ATM|qira|qiraja|taksë|tatim|gjobë|rimbushje|rimbushje celulari|pagesa me qr|komision mirëmbajtje|pagesë fature|pagesa e faturës|pagesë e faturës|pagesë e energjisë elektrike|pagesë energjie|pagesë uji|pagesë sigurimi|pagesa e sigurimit|pagesë qiraje|pagesa e qirasë|pagesë interneti|pagesë telefoni|pagesë takse|pagesë tatimi
bg: плащане с карта|plashtane s karta|картово плащане|kartovo plashtane|покупка|pokupka|покупка с карта|pokupka s karta|картова операция|kartova operatsiya|онлайн покупка|onlayn pokupka|онлайн плащане|onlayn plashtane|интернет плащане|internet plashtane|плащане в чужбина|plashtane v chuzhbina|покупка в чужбина|pokupka v chuzhbina|транзакция в чужбина|tranzaktsiya v chuzhbina|трансакция в чужбина|transaktsiya v chuzhbina|изходящ превод|izhodyasht prevod|нареден превод|nareden prevod|директен дебит|direkten debit|постоянно нареждане|postoyanno narezhdane|периодично плащане|periodichno plashtane|вноска по кредит|vnoska po kredit|вноска по кредита|vnoska po kredita|месечна вноска|mesechna vnoska|месечната вноска|mesechnata vnoska|погасителна вноска|pogasitelna vnoska|такса|taksa|такса за|taksa za|такса обслужване|taksa obsluzhvane|такса обслужване на сметка|taksa obsluzhvane na smetka|месечна такса|mesechna taksa|годишна такса|godishna taksa|комисиона|komisiona|комисионна|komisionna|абонамент|abonament|месечен абонамент|mesechen abonament|теглене|teglene|теглене от банкомат|teglene ot bankomat|теглене на АТМ|teglene na atm|теглене на пари|teglene na pari|наем|naem|данък|danak|глоба|globa|зареждане на ваучер|zarezhdane na vaucher
mk: плаќање со картичка|plakanje so karticka|плаќање|plakanje|купување|kupuvanje|купување со картичка|kupuvanje so karticka|трансакција со картичка|transakcija so karticka|трансакција во странство|transakcija vo stranstvo|плаќање во странство|plakanje vo stranstvo|интернет купување|internet kupuvanje|онлајн плаќање|onlajn plakanje|онлајн купување|onlajn kupuvanje|потрошувачка|potrosuvacka|одлив|odliv|одлив од сметка|odliv od smetka|задолжување|zadolzuvanje|траен налог|traen nalog|директно задолжување|direktno zadolzuvanje|рата|rata|рата од кредит|rata od kredit|рата од кредитот|rata od kreditot|ратата|ratata|ануитет|anuitet|отплата|otplata|провизија|provizija|провизија за|provizija za|надомест|nadomest|надомест за|nadomest za|членарина|clenarina|претплата|pretplata|месечна претплата|mesecna pretplata|подигање готовина|podiganje gotovina|повлекување готовина|povlekuvanje gotovina|исплата на готовина|isplata na gotovina|кирија|kirija|данок|danok|дополнување|dopolnuvanje|казна|kazna|провизија за одржување на сметка|provizija za odrzuvanje na smetka|провизија за одржување|provizija za odrzuvanje|директна наплата|direktna naplata|автоматска наплата|avtomatska naplata|плаќање на сметка|plakanje na smetka|плаќање на сметки|plakanje na smetki|плаќање на струја|plakanje na struja|плаќање на вода|plakanje na voda|плаќање на осигурување|plakanje na osiguruvanje|плаќање на кирија|plakanje na kirija|плаќање на интернет|plakanje na internet|плаќање на телефон|plakanje na telefon|плаќање на данок|plakanje na danok
sl: plačilo s kartico|kartično plačilo|kartični nakup|nakup s kartico|nakup|spletni nakup|spletno plačilo|spletna transakcija|transakcija v tujini|plačilo v tujini|nakup v tujini|poraba|poraba v tujini|odliv|odliv z računa|obremenitev|direktna obremenitev|trajni nalog|obrok|obrok kredita|obrok posojila|anuiteta|odplačilo|nadomestilo|nadomestila|nadomestilo za|provizija|provizija za|članarina|naročnina|dvig|dvig gotovine|dvig na bankomatu|najemnina|položnica|dohodnina|globa|polnitev|plačilo položnice|plačilo položnic|plačilo računa|plačilo elektrike|plačilo vode|plačilo plina|plačilo zavarovanja|plačilo najemnine|plačilo interneta|plačilo telefona|plačilo dohodnine
cnr: plaćanje karticom|kupovina|kupovina karticom|kupnja|kupnja karticom|kartična transakcija|transakcija karticom|transakcija u inozemstvu|transakcija u inostranstvu|plaćanje u inozemstvu|plaćanje u inostranstvu|kupovina u inostranstvu|kupnja u inozemstvu|internet kupovina|online kupovina|online plaćanje|plaćanje na internetu|potrošnja|potrošnja karticom|odljev|odliv|odljev s računa|odliv sa računa|terećenje|trajni nalog|izravno terećenje|direktno zaduženje|rata kredita|rata zajma|anuitet|anuitet po kreditu|otplata kredita|otplata|naknada|naknada za|provizija|provizija za|članarina|pretplata|mjesečna pretplata|mesečna pretplata|isplata gotovine|isplata s bankomata|isplata sa bankomata|podizanje gotovine|podizanje novca|gotovina sa bankomata|gotovina s bankomata|gotovinska isplata|režije|stanarina|najamnina|porez|dopuna|dopuna kredita|elektronska dopuna|kazna|naknada za paket računa|naknada za paket|naknada za vođenje računa|naknada za održavanje računa|provizija za plaćanje u inostranstvu|provizija za plaćanje u inozemstvu|plaćanje računa|plaćanje struje|plaćanje vode|plaćanje plina|plaćanje osiguranja|plaćanje najma|plaćanje stanarine|plaćanje kirije|plaćanje poreza|plaćanje interneta|plaćanje telefona|plaćanje pričuve|plaćanje režija|plaćanje uplatnice|premija osiguranja
sr: plaćanje karticom|плаћање картицом|kupovina|куповина|kupovina karticom|куповина картицом|kupnja|купња|kupnja karticom|купња картицом|kartična transakcija|картична трансакција|transakcija karticom|трансакција картицом|transakcija u inozemstvu|трансакција у иноземству|transakcija u inostranstvu|трансакција у иностранству|plaćanje u inozemstvu|плаћање у иноземству|plaćanje u inostranstvu|плаћање у иностранству|kupovina u inostranstvu|куповина у иностранству|kupnja u inozemstvu|купња у иноземству|internet kupovina|интернет куповина|online kupovina|онлине куповина|online plaćanje|онлине плаћање|plaćanje na internetu|плаћање на интернету|potrošnja|потрошња|potrošnja karticom|потрошња картицом|odljev|одљев|odliv|одлив|odljev s računa|одљев с рачуна|odliv sa računa|одлив са рачуна|terećenje|терећење|trajni nalog|трајни налог|izravno terećenje|изравно терећење|direktno zaduženje|директно задужење|rata kredita|рата кредита|rata zajma|рата зајма|anuitet|ануитет|anuitet po kreditu|ануитет по кредиту|otplata kredita|отплата кредита|otplata|отплата|naknada|накнада|naknada za|накнада за|provizija|провизија|provizija za|провизија за|članarina|чланарина|pretplata|претплата|mjesečna pretplata|мјесечна претплата|mesečna pretplata|месечна претплата|isplata gotovine|исплата готовине|isplata s bankomata|исплата с банкомата|isplata sa bankomata|исплата са банкомата|podizanje gotovine|подизање готовине|podizanje novca|подизање новца|gotovina sa bankomata|готовина са банкомата|gotovina s bankomata|готовина с банкомата|gotovinska isplata|готовинска исплата|režije|режије|stanarina|станарина|najamnina|најамнина|porez|порез|dopuna|допуна|dopuna kredita|допуна кредита|elektronska dopuna|електронска допуна|kazna|казна|naknada za paket računa|накнада за пакет рачуна|naknada za paket|накнада за пакет|naknada za vođenje računa|накнада за вођење рачуна|naknada za održavanje računa|накнада за одржавање рачуна|provizija za plaćanje u inostranstvu|провизија за плаћање у иностранству|provizija za plaćanje u inozemstvu|провизија за плаћање у иноземству|plaćanje računa|плаћање рачуна|plaćanje struje|плаћање струје|plaćanje vode|плаћање воде|plaćanje plina|плаћање плина|plaćanje osiguranja|плаћање осигурања|plaćanje najma|плаћање најма|plaćanje stanarine|плаћање станарине|plaćanje kirije|плаћање кирије|plaćanje poreza|плаћање пореза|plaćanje interneta|плаћање интернета|plaćanje telefona|плаћање телефона|plaćanje pričuve|плаћање причуве|plaćanje režija|плаћање режија|plaćanje uplatnice|плаћање уплатнице|premija osiguranja|премија осигурања
bs: plaćanje karticom|kupovina|kupovina karticom|kupnja|kupnja karticom|kartična transakcija|transakcija karticom|transakcija u inozemstvu|transakcija u inostranstvu|plaćanje u inozemstvu|plaćanje u inostranstvu|kupovina u inostranstvu|kupnja u inozemstvu|internet kupovina|online kupovina|online plaćanje|plaćanje na internetu|potrošnja|potrošnja karticom|odljev|odliv|odljev s računa|odliv sa računa|terećenje|trajni nalog|izravno terećenje|direktno zaduženje|rata kredita|rata zajma|anuitet|anuitet po kreditu|otplata kredita|otplata|naknada|naknada za|provizija|provizija za|članarina|pretplata|mjesečna pretplata|mesečna pretplata|isplata gotovine|isplata s bankomata|isplata sa bankomata|podizanje gotovine|podizanje novca|gotovina sa bankomata|gotovina s bankomata|gotovinska isplata|režije|stanarina|najamnina|porez|dopuna|dopuna kredita|elektronska dopuna|kazna|naknada za paket računa|naknada za paket|naknada za vođenje računa|naknada za održavanje računa|provizija za plaćanje u inostranstvu|provizija za plaćanje u inozemstvu|plaćanje računa|plaćanje struje|plaćanje vode|plaćanje plina|plaćanje osiguranja|plaćanje najma|plaćanje stanarine|plaćanje kirije|plaćanje poreza|plaćanje interneta|plaćanje telefona|plaćanje pričuve|plaćanje režija|plaćanje uplatnice|premija osiguranja
hr: plaćanje karticom|kupovina|kupovina karticom|kupnja|kupnja karticom|kartična transakcija|transakcija karticom|transakcija u inozemstvu|transakcija u inostranstvu|plaćanje u inozemstvu|plaćanje u inostranstvu|kupovina u inostranstvu|kupnja u inozemstvu|internet kupovina|online kupovina|online plaćanje|plaćanje na internetu|potrošnja|potrošnja karticom|odljev|odliv|odljev s računa|odliv sa računa|terećenje|trajni nalog|izravno terećenje|direktno zaduženje|rata kredita|rata zajma|anuitet|anuitet po kreditu|otplata kredita|otplata|naknada|naknada za|provizija|provizija za|članarina|pretplata|mjesečna pretplata|mesečna pretplata|isplata gotovine|isplata s bankomata|isplata sa bankomata|podizanje gotovine|podizanje novca|gotovina sa bankomata|gotovina s bankomata|gotovinska isplata|režije|stanarina|najamnina|porez|dopuna|dopuna kredita|elektronska dopuna|kazna|naknada za paket računa|naknada za paket|naknada za vođenje računa|naknada za održavanje računa|provizija za plaćanje u inostranstvu|provizija za plaćanje u inozemstvu|plaćanje računa|plaćanje struje|plaćanje vode|plaćanje plina|plaćanje osiguranja|plaćanje najma|plaćanje stanarine|plaćanje kirije|plaćanje poreza|plaćanje interneta|plaćanje telefona|plaćanje pričuve|plaćanje režija|plaćanje uplatnice|premija osiguranja
ro: plata cu cardul|plată cu cardul|plată card|tranzacție cu cardul|tranzacție card|cumpărătură|cumpărături|cumpărare|achiziție|plată online|plată externă|operațiune peste hotare|operațiune în străinătate|debitare|debitare directă|plată factură|rată|rata creditului|rată credit|rată împrumut|comision|comision de deservire|comision lunar|taxă lunară|abonament|retragere|retragere numerar|retragere de la bancomat|retragere ATM|extragere numerar|eliberare numerar|impozit|chirie|reîncărcare telefon|plata facturii|plată factura|achitare factură|plată asigurare|plata asigurării|plată chirie|plata chiriei|plată impozit|plată utilități|plată energie|plată curent|plată gaz|plată apă|plată internet|plată telefon
hu: kártyás fizetés|kártyás vásárlás|vásárlás|bankkártyás vásárlás|bankkártyás fizetés|kártyahasználat|online vásárlás|online tranzakció|internetes vásárlás|internetes fizetés|külföldi vásárlás|külföldi költés|külföldi tranzakció|költés|terhelés|számlaterhelés|kártyaterhelés|kimenő utalás|kimenő átutalás|csoportos beszedés|állandó megbízás|állandó átutalás|csekkbefizetés|törlesztőrészlet|törlesztés|hiteltörlesztés|hitel törlesztés|számlavezetési díj|kártyadíj|éves díj|havi díj|tranzakciós díj|jutalék|készpénzfelvét|készpénzfelvétel|ATM készpénzfelvét|előfizetés|előfizetési díj|adóbefizetés|közös költség|lakbér|mobilfeltöltés|mobilegyenleg-feltöltés|számlabefizetés|villanyszámla befizetés|villanyszámla befizetése|gázszámla befizetés|gázszámla befizetése|vízszámla befizetés|telefonszámla befizetés|biztosítási díj befizetés|biztosítási díj befizetése|lakbér befizetés|számla befizetése|számlafizetés|díjbefizetés|közüzemi számla befizetés
pl: płatność kartą|transakcja kartą|transakcja zbliżeniowa|płatność zbliżeniowa|płatność BLIK|płatność internetowa|transakcja internetowa|transakcja zagraniczna|transakcja za granicą|płatność za granicą|płatność w internecie|zakup online|zakupy online|zakupy|polecenie zapłaty|zlecenie stałe|rata kredytu|rata pożyczki|rata leasingu|rata kredytu hipotecznego|spłata raty|spłata kredytu|spłata pożyczki|spłata karty|opłata za|prowizja|prowizja za|abonament|subskrypcja|wypłata z bankomatu|wypłata gotówki|wypłata BLIK|wypłata w bankomacie|przelew podatkowy|przelew wychodzący|mandat|czynsz|składka ZUS|opłata za prowadzenie konta|opłata za kartę|opłata miesięczna|rachunek za prąd|rachunek za gaz|rachunek za telefon|rachunek za internet|doładowanie telefonu|płatność za rachunek|płatność za prąd|płatność za gaz|płatność za wodę|płatność za internet|płatność za telefon|płatność za fakturę|opłata za prąd|opłata za gaz|opłata za wodę|opłata za internet|opłata za telefon|opłata za fakturę|składka ubezpieczeniowa|składka za ubezpieczenie|opłacona składka|zapłata za fakturę|zapłata faktury|opłata za mieszkanie
is: kortafærsla|erlend færsla|erlend kortafærsla|erlend kaup|kaup|kortagreiðsla|netgreiðsla|netkaup|krafa|krafan|krafa greidd|hraðgreiðsla|hraðfærsla|úttekt|úttekt í hraðbanka|reiðufjárúttekt|áskrift|áskriftargjald|afborgun|afborgun láns|afborgun af láni|húsnæðislán|húsaleiga|þjónustugjald|færslugjald|árgjald|kortagjald|félagsgjald|bílastæði|bílastæðagjald|eldsneyti|inneign á síma|símainneign|áfylling|beingreiðsla|boðgreiðsla|reglubundin greiðsla|greiðsla reiknings|greiðsla rafmagnsreiknings|greiðsla trygginga|greiðsla tryggingar|greiðsla húsaleigu|greiðsla símreiknings|greiðsla hitaveitu|greiðsla skatta|reikningsgreiðsla
fi: korttiosto|korttitapahtuma|korttiveloitus|korttimaksu|verkko-osto|verkkomaksu|verkkokauppaosto|lähimaksu|lähimaksuosto|ulkomaan ostos|ulkomaanosto|ulkomaan osto|osto ulkomailla|e-lasku|laskun maksu|laskunmaksu|suoramaksu|suoraveloitus|toistuva maksu|toistuva veloitus|tilisiirto|pikasiirto|nosto|käteisnosto|automaattinosto|ottonosto|nosto otto-automaatista|otto-automaatti|palvelumaksu|kuukausimaksu|vuosimaksu|valuutanvaihtokulu|valuutanvaihtopalkkio|lainan lyhennys|lyhennys|lainanlyhennys|lainanhoito|lainanhoitoerä|asuntolaina|asuntolainan lyhennys|vuokra|vuokranmaksu|vastike|hoitovastike|jäsenmaksu|vakuutusmaksu|jäännösvero|pysäköintimaksu|tankkaus|puheaika|puheaikaa|prepaid-lataus|polttoaine|sähkölaskun maksu|vesilaskun maksu|puhelinlaskun maksu|vakuutuksen maksu|vuokran maksu
da: kortkøb|dankortkøb|visakøb|kortbetaling|kortbetalinger|handel|handel på nettet|nethandel|netkøb|onlinekøb|online køb|køb i udlandet|køb i udenlandsk valuta|udenlandsk køb|betalingsservice|leverandørservice|regning|regningen|girokort|fi-kort|indbetalingskort|straksoverførsel|fast overførsel|hævning|kontanthævning|hævning i automat|automathævning|månedsgebyr|årsgebyr|kortgebyr|valutatillæg|ydelse|ydelse på dit|låneydelse|afdrag|afdrag på lån|billån|boliglån|realkredit|husleje|huslejen|abonnement|medlemskab|kontingent|restskat|parkeringsafgift|brændstof|taletid|taletidskort|betaling forsikring|betaling af forsikring|betaling af el|betaling af husleje|betaling af skat|regningsbetaling|fakturabetaling|huslejebetaling
nb: varekjøp|kortkjøp|korttransaksjon|netthandel|kjøp på nett|nettkjøp|kortbetaling|avtalegiro|efaktura|e-faktura|regning|regningen|straksbetaling|fast betaling|faste betalinger|faste oppdrag|minibankuttak|uttak|kontantuttak|månedsgebyr|årsgebyr|kortgebyr|valutapåslag|valutakjøp|utenlandskjøp|kjøp i utlandet|terminbeløp|avdrag|renter og avdrag|boliglån|husleie|husleia|abonnement|medlemskontingent|kontingent|restskatt|parkeringsavgift|bompenger|kontantkort|ringetid|påfyll|betaling forsikring|betaling av forsikring|betaling av strøm|betaling av husleie|betaling av skatt|regningsbetaling|fakturabetaling
sv: kortköp|korttransaktion|korttransaktioner|kortbetalning|utlandsköp|köp utomlands|köp i utlandet|onlineköp|internetköp|nätköp|e-handelsköp|autogiro|autogirobetalning|autogirodragning|e-faktura|räkning|räkningen|bankgiro|plusgiro|bankgirobetalning|direktöverföring|stående överföring|uttag|kontantuttag|bankomatuttag|uttag i bankomat|månadsavgift|årsavgift|kortavgift|valutapåslag|valutaväxlingsavgift|ränta och amortering|amortering|lånebetalning|bolån|bolånebetalning|hyra|hyran|hyresbetalning|abonnemang|prenumeration|medlemsavgift|skatteinbetalning|kvarskatt|parkeringsavgift|tankning|kontantkort|kontantkortsladdning|laddning av kontantkort|betalning försäkring|betalning av försäkring|betalning hyra|betalning av hyra|betalning av el|betalning av skatt|räkningsbetalning|fakturabetalning
pap: karchi usá den eksterior|transaccion online|kompra den eksterior|rekarga di selular|recarga di celular|abonnement|abonemento
ht: vèsman prè|vèsman prè a|kòmand nan peyi etranje|acha aletranje|rechaj telefòn|frè tranzaksyon|peman qr|abònman
ca: despesa a l'estranger|compra a l'estranger|pagament a l'estranger|recàrrega de mòbil|recàrrega del mòbil|domiciliació|comissió de manteniment|quota de la hipoteca|quota del préstec|pagament de factura|pagament de rebut|pagament de la llum|pagament d'assegurança|pagament de lloguer
cs: splátka|splátka úvěru|splátka hypotéky|splátka půjčky|platba kartou|nákup kartou|nákup online|platba na internetu|internetová platba|transakce kartou|karetní transakce|transakce na internetu|platba v zahraničí|útrata|útrata kartou|výdaj|výdaj na účtu|odchozí platba|odchozí úhrada|inkaso|trvalý příkaz|SIPO|poplatek|poplatek za|poplatek za vedení účtu|výběr|výběr z bankomatu|výběr hotovosti|předplatné|nájem|nájemné|složenka|dobití kreditu|dobití telefonu|platba faktury|úhrada faktury|platba za elektřinu|platba elektřiny|platba pojištění|platba pojistného|úhrada pojistného|platba nájmu|platba nájemného|platba za plyn|platba za vodu|platba za internet|platba za telefon|platba daně|úhrada složenky|platba složenky
sk: splátka|splátka úveru|splátka hypotéky|splátka pôžičky|platba kartou|nákup|nákup kartou|nákup online|platba na internete|internetová platba|transakcia kartou|kartová transakcia|transakcia na internete|zahraničná transakcia|platba v zahraničí|výdavok|odchádzajúca platba|odchádzajúca úhrada|odoslaná úhrada|inkaso|SEPA inkaso|trvalý príkaz|poplatok|poplatok za|poplatok za vedenie účtu|výber|výber z bankomatu|výber hotovosti|predplatné|nájom|nájomné|dobitie kreditu|šek|úhrada faktúry|platba faktúry|platba za elektrinu|platba elektriny|platba za plyn|platba za vodu|platba za internet|platba za telefón|platba poistenia|platba poistného|úhrada poistného|platba nájmu|platba nájomného|úhrada nájmu|platba dane|úhrada šeku
ar: سداد فاتورة لمرة واحدة|سداد لمرة واحدة|دفع لمرة واحدة|كاش باك عكس|عكس كاش باك|عكس استرجاع نقدي|عكس الاسترجاع النقدي|بين حساباتك|بين حساباتي|مدفوعات|خصم مباشر|اداء|اداء بالبطاقه|اداء بالبطاقه البنكيه|اداء فاتوره|خلاص لدي|خلاص فاتوره|خلاص بالبطاقه|معامله|معامله بالبطاقه|معامله شراء|حركه علي بطاقتك|حركه علي بطاقتكم|حركه شراء|عمليه شراء|عمليه كي نت|عمليه بالبطاقه|عمليه ببطاقتك|عمليه ببطاقتكم|عمليه علي بطاقتك|عمليه علي بطاقتكم|عمليه دفع|عمليه سحب|شراء الكتروني|شراء عبر الانترنت|مشتريات الكترونيه|دفع الكتروني|استقطاع|استقطاع قسط|استخلاص|استخلاص القسط|استخلاص قسط|اقتطاع القسط|اقتطاع قسط|تسديد قسط|تسديد القسط|سداد قسط|سداد القسط|رسوم شهريه|رسوم الخدمه|رسوم التحويل|عموله التحويل|رسوم الحساب|رسوم البطاقه|دفع فاتوره|تسديد فاتوره|تسويه ذمتكم|تسويه ذمتك|خصم بقيمة|خصم بمبلغ|حركة سحب|عملية خصم|حركة خصم|سداد الفاتورة|سداد فواتير|دفع الفاتورة|دفع فواتير|سداد التأمين|دفع التأمين|سداد قسط التأمين|دفع قسط التأمين|سداد الإيجار|دفع الإيجار|سداد الكهرباء|دفع الكهرباء|سداد المياه|دفع المياه|سداد الضريبة|دفع الضريبة|سداد الرسوم|دفع الرسوم|سداد مخالفة|دفع مخالفة|سداد مخالفات|دفع الإنترنت
ru: пополнение копилки|пополнение вклада|popolnenie vklada|perevod s karty|перевод с карты|перевод со счета|perevod so scheta|перевод между своими счетами|между своими счетами|между счетами|poluchenie nalichnymi|poluchenie nalichnykh|получение наличных|выдача наличных|vydacha nalichnyh|vydacha nalichnykh|оплата товаров|oplata tovarov|оплата картой|oplata kartoy|oplata kartoi|оплата по карте|oplata po karte|оплата товаров и услуг|oplata tovarov i uslug|оплата по qr|oplata po qr|оплата покупки|oplata pokupki|платеж|platezh|платеж по карте|platezh po karte|покупка картой|pokupka kartoy|pokupka kartoi|покупка по карте|pokupka po karte|покупка в интернете|pokupka v internete|покупка онлайн|pokupka onlayn|pokupka onlain|покупка за рубежом|pokupka za rubezhom|покупка за границей|pokupka za granicey|pokupka za granitsei|операция по карте|operaciya po karte|operatsiia po karte|транзакция|tranzakciya|tranzaktsiia|транзакция по карте|tranzakciya po karte|tranzaktsiia po karte|операция|operaciya|operatsiia|расходная операция|rashodnaya operaciya|raskhodnaia operatsiia|расчет|raschet|расчет картой|raschet kartoy|raschet kartoi|трата|trata|траты|traty|исходящий платеж|ishodyaschiy platezh|iskhodiashchii platezh|исходящий перевод|ishodyaschiy perevod|iskhodiashchii perevod|постоянное поручение|postoyannoe poruchenie|postoiannoe poruchenie|безналичная оплата|beznalichnaya oplata|beznalichnaia oplata|платеж по qr|platezh po qr|выдача|vydacha|снятие в банкомате|snyatie v bankomate|sniatie v bankomate|снятие наличных|snyatie nalichnyh|sniatie nalichnykh|кредит взнос|kredit vznos|ежемесячный взнос|ezhemesyachnyy vznos|ezhemesiachnyi vznos|взнос|vznos|взнос по кредиту|vznos po kreditu|взнос по рассрочке|vznos po rassrochke|очередной взнос|ocherednoy vznos|ocherednoi vznos|взнос за|vznos za|погашение|pogashenie|погашение долга|pogashenie dolga|частичное погашение|chastichnoe pogashenie|досрочное погашение|dosrochnoe pogashenie|в счет погашения кредита|v schet pogasheniya kredita|v schet pogasheniia kredita|комиссия за|komissiya za|komissiia za|комиссия банка|komissiya banka|komissiia banka|плата|plata|абонплата|abonplata|абонентская плата|abonentskaya plata|abonentskaia plata|оплата за обслуживание|oplata za obsluzhivanie|аренда|arenda|налог|nalog|штраф|shtraf|госпошлина|gosposhlina|авторизация за рубежом|avtorizaciya za rubezhom|avtorizatsiia za rubezhom|оплата счёта|oplata scheta|оплата электроэнергии|oplata elektroenergii|оплата электричества|oplata elektrichestva|оплата газа|oplata gaza|оплата воды|oplata vody|оплата отопления|oplata otopleniya|oplata otopleniia|оплата интернета|oplata interneta|оплата телефона|oplata telefona|оплата связи|oplata svyazi|oplata sviazi|оплата страховки|oplata strahovki|oplata strakhovki|оплата страхования|oplata strahovaniya|oplata strakhovaniia|оплата полиса|oplata polisa|оплата аренды|oplata arendy|оплата квартиры|oplata kvartiry|оплата коммунальных услуг|oplata kommunalnyh uslug|oplata kommunalnykh uslug|оплата жкх|oplata zhkh|oplata zhkkh|оплата жку|oplata zhku|оплата налога|oplata naloga|оплата налогов|oplata nalogov|оплата штрафа|oplata shtrafa|оплата обучения|oplata obucheniya|oplata obucheniia|оплата квитанции|oplata kvitancii|oplata kvitantsii|оплата услуг|oplata uslug
en: debit via|services payment|deduction of|charge on your|charge to|debit transfer|debit local transfer|debit internal transfer|debit of|debit alert|debit transaction|debit posted|debit on|between your accounts|between my accounts|between own accounts|own account transfer|charge over set limit|mobile recharge|airtime purchase|airtime topup|airtime top-up|repayment|repayment of|loan repayment|loan repayment of|transaction with|transaction at|charge or hold|chrge or hold|payment or withdrawal|standing order|direct debit|cash withdrawal|atm withdrawal|card purchase|card payment|recharge complete|recharge successful|pay at pump|pay-at-pump|pay at the pump|fuel purchase|tap to pay|contactless payment|pre-authorized debit|pre-authorised debit|preauthorized debit|pre-authorized withdrawal|preauthorized withdrawal|pre-authorized payment to|preauthorized payment to|pre-authorized bill payment|pre-authorized contribution|pre-authorized transfer|electricity payment|energy payment|power bill payment|electric bill payment|electricity bill payment|energy bill payment|gas bill payment|water bill payment|phone bill payment|mobile bill payment|internet bill payment|utility bill payment|hydro payment|hydro bill payment|insurance premium payment|premium payment|rent payment|tax payment|council tax payment|tuition payment|school fees payment|school fee payment|medical bill payment|bills payment|utility payment|insurance payment|broadband payment
es: entre tus cuentas|entre sus cuentas|entre mis cuentas|cargo domiciliado|cargos domiciliados|pago domiciliado|cobro domiciliado|pago de luz|pago de la luz|pago de electricidad|pago de energía|pago de agua|pago de gas|pago de seguro|pago del seguro|pago de tu seguro|pago de póliza|pago de la póliza|pago de prima|pago de alquiler|pago del alquiler|pago de renta|pago de arriendo|pago de teléfono|pago de internet|pago de impuesto|pago de impuestos|pago de tributos|pago de colegiatura|pago de colegio|pago de matrícula|pago de factura|pago de facturas|pago de tu factura|pago de la factura|pago de recibo|pago de recibos|pago de cuentas|pago de servicio|pago de servicios|pago servicios|pago de predial|pago de expensas|pago de condominio
fr: entre vos comptes|entre mes comptes|entre tes comptes|débit|hors canada|achat à l'étranger|paiement à l'étranger|transaction à l'étranger|dépense à l'étranger|achat en ligne|commande en ligne|paiement en ligne|paiement sans contact|retrait au distributeur|retrait dab|retrait au guichet|frais mensuels|frais de tenue de compte|commission d'intervention|cotisation carte|recharge gsm|recharge mobile|recharge téléphonique|crédit d'appel|règlement de facture|paiement de facture|domiciliation|ordre permanent|débit préautorisé|débit pré-autorisé|paiement préautorisé|paiement pré-autorisé|prélèvement préautorisé|prélèvement pré-autorisé|retrait préautorisé|retrait pré-autorisé|virement préautorisé|paiement assurance|paiement de l'assurance|paiement de votre assurance|paiement électricité|paiement de l'électricité|paiement loyer|paiement du loyer|paiement de loyer|paiement eau|paiement gaz|paiement internet|paiement téléphone|paiement mutuelle|paiement impôts|paiement des impôts|règlement facture|règlement de votre facture|règlement assurance|paiement scolarité|paiement cantine|prime d'assurance
pt: no crédito sem juros|no crédito com nupay|no débito com nupay|entre suas contas|entre as suas contas|entre contas|compra no crédito de|compra no débito de|compra a crédito de|compra com crédito de|gasto internacional|gasto no exterior|compra internacional|transação internacional|compra no exterior|levantamento multibanco|levantamento atm|levantamento em numerário|levantamento em atm|carregamento de telemóvel|carregamento do telemóvel|recarga de celular|recarga de telemóvel|recarga de crédito|compra de crédito|compra de credelec|pagamento ao estado|pagamento de serviços|pagamento por referência|pagamento por qr code|pagamento qr|mb way aceite|compra mb way|pagamento mb way|mb way|debito referente|debito ref|pagamento de luz|pagamento de energia|pagamento de água|pagamento de gás|pagamento de seguro|pagamento do seguro|pagamento de aluguel|pagamento de renda|pagamento de telefone|pagamento de internet|pagamento de imposto|pagamento de impostos|pagamento de tributos|pagamento de mensalidade|pagamento de condomínio|pagamento de conta|pagamento de contas|pagamento de boleto|pagamento de convênio
de: zwischen ihren konten|zwischen deinen konten|eigenubertrag|umbuchung|zahlung oder behebung|Auslandsumsatz|Auslandszahlung|Auslandseinsatz|Kartenumsatz|Kreditkartenumsatz|Kontobelastung|Kartenbelastung|Kreditkartenbelastung|Behebung|Barbehebung|Bargeldbehebung|Bankomatbehebung|Behebung am Bankomat|Bargeldbezug|Barbezug|Bankomatbezug|Bancomatbezug|Bancomat-Bezug|Bezug am|Bargeldabhebung|Barabhebung|Geldautomatenabhebung|Vergütung an|Vergütungsauftrag|Zahlungsauftrag|Onlinekauf|Online-Einkauf|Online-Zahlung|Internetzahlung|Internetkauf|Rechnungszahlung|Lastschrifteinzug|SEPA-Lastschrift|SEPA-Lastschrifteinzug|Kreditrate|Darlehensrate|Monatsrate|Leasingrate|Tilgung|Kontoführung|Kontoführungsgebühr|Kontoführungsentgelt|Kontoentgelt|Grundgebühr|Jahresgebühr|Kartengebühr|Kartenentgelt|Fremdwährungsgebühr|Auslandseinsatzentgelt|Auslandseinsatzgebühr|Sollzinsen|Überziehungszinsen|Handyaufladung|Handyguthaben|Prepaid-Aufladung|Guthabenaufladung|Parkgebühr|Mitgliedsbeitrag|Mietzahlung|Steuerzahlung|Echtzeitüberweisung|Sofortüberweisung|Terminüberweisung|Sammelüberweisung|stromzahlung|rechnungszahlung|mietzahlung|versicherungszahlung|beitragszahlung|prämienzahlung|gaszahlung|steuerzahlung|zahlung strom|zahlung versicherung|zahlung der versicherung|zahlung miete|zahlung der miete|zahlung gas|zahlung wasser|zahlung internet|zahlung steuer|zahlung krankenkasse|prämie bezahlt|versicherungsprämie|versicherungsbeitrag|krankenkassenbeitrag|krankenkassenprämie
it: tra i tuoi conti|tra i suoi conti|giroconto|rifornimento|rifornimento carburante|spesa all'estero|acquisto all'estero|pagamento all'estero|spesa online|prelievo bancomat|prelievo atm|rata del mutuo|rata del prestito|rata del finanziamento|addebito diretto|ricarica telefonica|avviso pagopa|bollettino|canone mensile|pagamento bolletta|pagamento bollette|pagamento della bolletta|pagamento bollettino|pagamento assicurazione|pagamento dell'assicurazione|pagamento affitto|pagamento dell'affitto|pagamento luce|pagamento gas|pagamento acqua|pagamento internet|pagamento telefono|pagamento tasse|pagamento f24|pagamento mav|pagamento utenze|pagamento utenza|pagamento fattura|pagamento canone|pagamento retta|pagamento multa|pagamento tari|pagamento imu|pagamento pagopa|premio assicurativo
tr: hesaplariniz arasi|hesaplar arasi|kendi hesabiniza|harcama|harcama işlemi|alışveriş|alışveriş işlemi|kart harcaması|kartlı harcama|online ödeme|online alışveriş|internet alışverişi|temassız ödeme|temassız işlem|kartla ödeme|kart kullanımı|yurt dışı harcama|yurt dışı işlem|yurt dışı kart kullanımı|yurtdışı harcama|para çıkışı|hesaptan çıkış|giden transfer|giden havale|giden eft|giden fast|otomatik ödeme|fatura ödemesi|taksit ödemesi|taksit tahsilatı|taksit tutarı|kredi taksiti|nakit çekim|para çekme|para çekimi|kart ücreti|havale ücreti|eft ücreti|işlem ücreti|yıllık kart ücreti|hesap işletim ücreti|vergi ödemesi|kira ödemesi|kurum ödemesi|fatura ödemeniz|elektrik faturası ödemesi|su faturası ödemesi|doğalgaz faturası ödemesi|telefon faturası ödemesi|internet faturası ödemesi|elektrik ödemesi|doğalgaz ödemesi|sigorta ödemesi|sigorta primi ödemesi|aidat ödemesi|okul ödemesi|trafik cezası ödemesi
zh-Hans: 付款金额|支付金额|消费金额|刷卡|加油|购物|购买|有一笔支出|的支出|境外刷卡|境外消费|境外交易|海外消费|支付订单|扣缴|代扣|代缴|扣收|划扣|花费|收取短信|收取账户|收取年费|收取手续费|收取服务费|生活缴费|电费缴费|水费缴费|燃气缴费|燃气费缴费|话费缴费|保险缴费|物业缴费|学费缴费|缴费支出|缴电费|缴水费|支付电费|支付保费|保费扣款|电费扣款|水费扣款
zh-Hant: 付款金額|支付金額|消費金額|匯出|支取|加油|入油|購物|購買|國外交易|國外交易通知|海外消費|海外交易|海外簽賬|境外交易|新交易|一項新交易|的支出|扣賬|扣繳|代繳|轉繳|定期收費|簽帳|銀碼|交易日|花費|提台幣|提外幣|提美金|提日圓|提新臺幣|提新台幣|帳單繳費|賬單繳費|電費繳費|水費繳費|瓦斯費繳費|電信費繳費|保費繳費|學費繳費|稅款繳費|繳付賬單|繳付帳單|繳付電費|繳付水費|繳付煤氣費|繳付保費|繳付租金|繳付學費|保費扣款|電費扣款|水費扣款|生活繳費|繳費扣款
nl: domiciliëring|automatische incasso|bestelling|bestelling bij|aankoop|aankoop bij|pinbetaling|kaartbetaling|contactloze betaling|online aankoop|online betaling|internetaankoop|incasso|domiciliering|periodieke overboeking|doorlopende opdracht|bestendige opdracht|instantoverschrijving|spoedoverschrijving|geldopname|cashopname|opname|afhaling|geldafhaling|cashafhaling|maandaflossing|aflossing|kredietaflossing|hypotheekaflossing|hypotheekrente|leningaflossing|bankkosten|beheerskosten|beheerkosten|kosten betaalpakket|betaalpakket|wisselkosten|koersopslag|debetrente|roodstandsrente|huurbetaling|maandhuur|contributie|lidmaatschap|parkeerkosten|parkeren|tankbeurt|beltegoed|belkrediet|buitenlandse transactie|transactie in het buitenland|betaling in het buitenland|aankoop in het buitenland|betaling verzekering|betaling van je verzekering|betaling zorgverzekering|betaling huur|betaling energie|betaling rekening|betaling belasting|betaling premie
lv: skaidras naudas izņemšana|kartes maksājums|maksājums ar karti|pirkums|pirkums ar karti|kartes pirkums|darījums|darījums ar karti|kartes darījums|darījums ārzemēs|pirkums ārzemēs|tēriņš|tēriņš ārzemēs|pirkums internetā|interneta pirkums|izejošais maksājums|izejošs maksājums|automātiskais maksājums|regulārais maksājums|e-rēķina automātiskā apmaksa|tiešais debets|kredīta maksājums|kredīta ikmēneša maksājums|ikmēneša maksājums|komisija|komisija par|komisijas maksa|apkalpošanas maksa|mēneša maksa|maksa par|abonements|abonēšanas maksa|izņemšana bankomātā|īre|nodoklis|sods|biedra nauda|rēķina apmaksa|rēķinu apmaksa|maksājums par elektrību|maksājums par gāzi|maksājums par ūdeni|maksājums par apkuri|maksājums par internetu|maksājums par telefonu|apdrošināšanas maksājums|apdrošināšanas prēmija|īres maksājums|nodokļa maksājums|nodokļu maksājums|komunālais maksājums
lt: grynųjų išėmimas|grynųjų pinigų išėmimas|mokėjimas kortele|kortelės mokėjimas|pirkinys|pirkimas|pirkimas kortele|pirkinys internetu|pirkimas internetu|pirkinys užsienyje|operacija|operacija kortele|kortelės operacija|operacija užsienyje|mokėjimas užsienyje|išlaidos|išeinantis mokėjimas|išeinantis pavedimas|periodinis mokėjimas|automatinis mokėjimas|e. sąskaitos automatinis apmokėjimas|tiesioginis debetas|paskolos įmoka|paskolos mokėjimas|būsto paskolos įmoka|mėnesinė įmoka|įmoka už|lizingo įmoka|mokestis|mokestis už|paslaugų krepšelio mokestis|aptarnavimo mokestis|mėnesinis mokestis|komisinis mokestis|komisiniai|prenumerata|abonementas|išgryninimas|nuoma|nuomos mokestis|bauda|sąskaitos papildymas telefonui|sąskaitos apmokėjimas|sąskaitų apmokėjimas|mokėjimas už elektrą|mokėjimas už dujas|mokėjimas už vandenį|mokėjimas už šildymą|mokėjimas už internetą|mokėjimas už telefoną|draudimo įmoka|draudimo mokėjimas|nuomos mokėjimas|mokesčių mokėjimas|apmokėta sąskaita
mn: бэлэн мөнгө авалт|худалдан авалт|hudaldan avalt|онлайн худалдан авалт|onlain hudaldan avalt|гадаад дахь гүйлгээ|gadaad dahi guilgee|зарлага|zarlaga|төлбөр|tulbur|шимтгэл|shimtgel|гүйлгээний шимтгэл|guilgeenii shimtgel|хураамж|huraamj|сарын хураамж|saryn huraamj|зээлийн төлбөр|zeeliin tulbur|зээлийн эргэн төлөлт|zeeliin ergen tulult|картын гүйлгээ|kartyn guilgee|бэлэн мөнгөний зарлага|belen mungunii zarlaga|qpay|qpay qr|qr төлбөр|qr tulbur|цахилгааны төлбөр төлөлт|tsahilgaany tulbur tulult|усны төлбөр төлөлт|usny tulbur tulult|дулааны төлбөр төлөлт|dulaany tulbur tulult|даатгалын төлбөр төлөлт|daatgalyn tulbur tulult|түрээсийн төлбөр төлөлт|tureesiin tulbur tulult|интернэтийн төлбөр төлөлт|internetiin tulbur tulult|утасны төлбөр төлөлт|utasny tulbur tulult|татварын төлбөр төлөлт|tatvaryn tulbur tulult|төлбөр төлөлт|tulbur tulult
th: จ่าย|หักภาษีเงินได้|หักภาษี ณ ที่จ่าย|หักภาษี|ชำระ|รายการเดบิต|เดบิตบัญชี|รายการหักบัญชี
`),
  creditNoun: lines(`
be: папаўненне рахунку|папаўненне карткі|залічэнне
af: inbetaling|kontantdeposito|salarisinbetaling|deposito ontvang
so: lacag soo gal|lacag soo gashay|lacag soo galay|lacag helid
my: ငွေဝင်|လက်ခံငွေ|ရရှိငွေ
km: ប្រាក់ផ្ទេរចូល|លុយចូល|ការទទួលប្រាក់
lo: ເພີ່ມຂຶ້ນ|ຮັບໂອນ|ຮັບເງິນໂອນ|ເງິນໂອນເຂົ້າ|ເງິນເຂົ້າບັນຊີ
tet: kréditu ba konta|entrada
vi: khoản tiền vào|giao dịch nhận tiền|nhận chuyển khoản
ms: kredit masuk|wang diterima|bayaran diterima daripada
id: dana masuk|kredit masuk|uang diterima|transferan masuk|penerimaan|pemasukan
ko: 예금이자|이자 입금|이자입금|판매대금|정산금|배당금|환급금|현금입금|급여입금|입금액|입금금액
ja: お利息|預金利息|普通預金利息|売上金|ご入金|お振込入金|振込入金|給与振込|配当金|還付金|お預入れ|ご返金
si: වැටුප|පොලිය|පොලී|මුදල් තැන්පතුව|මුදල් තැන්පතුවක්|විදේශ ප්‍රේෂණය|ලාභාංශ
ta: வட்டி|காலாண்டு வட்டி|ரொக்க டெபாசிட்|டெபாசிட்|ஈவுத்தொகை|வரவு
bn: মুনাফা|সুদ|লভ্যাংশ|নগদ জমা|নগদ গ্রহণ|রেমিট্যান্স|nogod grohon|nogod joma
ne: ब्याज|त्रैमासिक ब्याज|नगद जम्मा|लाभांश|रेमिट|रेमिट्यान्स
mr: व्याज|रोख जमा|परतावा|लाभांश
hi: ब्याज|तिमाही ब्याज|वेतन जमा|रिफंड|नकद जमा|कैश डिपॉज़िट|कैश डिपॉजिट|लाभांश|धनवापसी|byaj
ur: تنخواہ|پنشن|رقم کی واپسی|ریفنڈ|کیش ڈپازٹ|نقد جمع|منافع|ماہانہ منافع|وظیفہ
fa: واریز حقوق|حقوق|یارانه|سود سپرده|سود علی الحساب|برگشت وجه|استرداد وجه|استرداد|معاش|حواله وارده|انتقال وارده|جمع نقدی|مستمری|بازپرداخت|variz|variz be hesab|variz hoghoogh|hoghoogh|yaraneh|soud|شارژ حساب|شارژ کیف پول
hy: մուտքային փոխանցում|աշխատավարձ|կենսաթոշակ|թոշակ|նպաստ|կրթաթոշակ|ավանդի տոկոսներ|գումարի վերադարձ|քեշբեք|հաշվի համալրում|քարտի համալրում
ka: შემოსული თანხა|shemosuli tanxa|shemosuli tankha|შემოსავალი|shemosavali|შემოსული გადარიცხვა|shemosuli gadaricxva|shemosuli gadaritskhva|ჩარიცხვა|charicxva|charitskhva|ხელფასი|xelfasi|khelfasi|პენსია|pensia|სტიპენდია|stipendia|თანხის დაბრუნება|tanxis dabruneba|tankhis dabruneba|დაბრუნება|dabruneba|სარგებელი|sargebeli|საპროცენტო სარგებელი|saprocento sargebeli|saprotsento sargebeli|ქეშბექი|qeshbeqi|keshbeki|უკუგატარება|ukugatareba|ანგარიშის შევსება|angarishis shevseba|ბარათის შევსება|baratis shevseba
mn: орлого|orlogo|дансны орлого|dansny orlogo|цалин|tsalin|тэтгэвэр|tetgever|тэтгэмж|tetgemj|буцаалт|butsaalt|буцаан олголт|butsaan olgolt|хадгаламжийн хүү|hadgalamjiin huu|данс цэнэглэлт|dans tseneglelt|дансны цэнэглэлт|dansny tseneglelt
tg: интиқоли воридотӣ|интиколи воридоти|интиқоли воридшуда|интиколи воридшуда|воридот|даромад|музди меҳнат|музди мехнат|маош|нафақа|нафака|стипендия|баргардонидан|фоизи пасандоз|кэшбэк|пуркунӣ|пуркуни|пур кардани ҳисоб|пур кардани хисоб|пур кардани корт
tk: gelen geçirim|girdeji|aýlyk hak|aýlyk hakyňyz|zähmet haky|pensiýa|kömek puly|talyp haky|gaýtarma|goýum göterimi|keşbek
uz: kirim|кирим|tushum|тушум|kiruvchi o'tkazma|kiruvchi otkazma|кирувчи ўтказма|ish haqi|иш ҳақи|ish haqingiz|иш ҳақингиз|oylik maosh|ойлик маош|maosh|маош|pensiya|пенсия|stipendiya|стипендия|nafaqa|нафақа|qaytarish|қайтариш|keshbek|кешбек|hisobni to'ldirish|hisobni toldirish|ҳисобни тўлдириш|kartani to'ldirish|kartani toldirish|картани тўлдириш
ky: кирген которуу|кирүүчү которуу|кируучу которуу|келген которуу|пенсия|пенсияңыз|пенсияныз|айлык|айлыгыңыз|айлыгыныз|эмгек акы|жөлөкпул|жолокпул|стипендия|аманат пайызы|кайтаруу|толуктоо|эсепти толтуруу|картаны толтуруу
kk: кіріс аударым|кирис аударым|кіріс|кирис|түсім|тусим|жалақы|жалакы|жалақыңыз|жалакыныз|зейнетақы|зейнетакы|зейнетақыңыз|зейнетакыныз|жәрдемақы|жардемакы|шәкіртақы|шакиртакы|сыйақы|сыйакы|депозит сыйақысы|депозит сыйакысы|қайтарым|кайтарым|ақша қайтару|акша кайтару|толықтыру|толыктыру|шотты толтыру|картаны толтыру
az: mədaxil|daxilolma|daxil olan köçürmə|gələn köçürmə|əmək haqqı|əmək haqqınız|maaş|maaşınız|pensiya|pensiyanız|təqaüd|müavinət|qaytarılma|geri qaytarma|pul qaytarma|keşbek|keşbeki|əmanət faizi|kartın mədaxili|hesabın mədaxili|kart mədaxil
uk: вхідний переказ|vkhidnyy perekaz|вхідний платіж|vkhidnyy platizh|зарахування коштів|zarakhuvannya koshtiv|зарахування переказу|zarakhuvannya perekazu|надходження коштів|nadkhodzhennya koshtiv|повернення коштів|povernennya koshtiv|повернення грошей|povernennya hroshey|повернення покупки|povernennya pokupky|повернення товару|povernennya tovaru|повернення на картку|povernennya na kartku|внесення готівки|vnesennya hotivky|внесок готівкою|vnesok hotivkoyu|поповнення готівкою|popovnennya hotivkoyu|відсотки|vidsotky|відсотки на залишок|vidsotky na zalyshok|відсотки за|vidsotky za|відсотки за депозитом|vidsotky za depozytom|проценти|protsenty|проценти за депозитом|protsenty za depozytom|проценти на залишок|protsenty na zalyshok|виплата|vyplata|виплата відсотків|vyplata vidsotkiv|соціальна виплата|sotsialna vyplata|дивіденди|dyvidendy|премія|premiya|скасування списання|skasuvannya spysannya
lt: įplaukos|įplaukos į sąskaitą|gaunamas mokėjimas|gaunamas pavedimas|atlyginimas|darbo užmokestis|alga|pensija|vaiko pinigai|išmoka|stipendija|palūkanos|palūkanos už|pinigų grąžinimas|grąžinimas|grąžinimas į kortelę|permokos grąžinimas|grynųjų įnešimas|grynųjų pinigų įnešimas|grynųjų įmokėjimas|dividendai|sąskaitos papildymas|kortelės papildymas
lv: ienākošais maksājums|ienākošs maksājums|ienākošais pārskaitījums|ieskaitījums|alga|darba alga|pensija|pabalsts|ģimenes pabalsts|stipendija|procenti|procenti par|krājkonta procenti|naudas atmaksa|atmaksa|atgriezta nauda|naudas atgriešana|skaidras naudas iemaksa|iemaksa|iemaksa bankomātā|dividendes|konta papildināšana|kartes papildināšana
et: sissetulev makse|laekumine|laekumine kontole|palk|töötasu|pension|lastetoetus|peretoetus|stipendium|toetus|intress|hoiuse intress|kogumiskonto intress|tagastus|tagasimakse|raha tagastus|ostu tagastus|tulumaksu tagastus|sularaha sissemakse|sissemakse|dividend|konto täiendamine|kaardi laadimine
el: πίστωση|πίστωση λογαριασμού|εισερχόμενη μεταφορά|εισερχόμενο έμβασμα|μισθοδοσία|μισθός|σύνταξη|επίδομα|υποτροφία|τόκοι|τόκοι εξαμήνου|πιστωτικοί τόκοι|επιστροφή|επιστροφή χρημάτων|επιστροφή ποσού|επιστροφή φόρου|αντιλογισμός|κατάθεση|κατάθεση μετρητών|μέρισμα|φόρτιση κάρτας|φόρτιση λογαριασμού
sq: hyrje|hyrje në llogari|pagë|paga|rroga|rrogë|pension|pensioni|bursë|interes|interesi|interesi i muajit|rimbursim|rimbursimi|kthim|kthim parash|kthim fondesh|kthimi i parave|depozitë|depozitim|depozitë cash|depozitim cash|derdhje|derdhje në arkë|transfertë hyrëse|pagesë hyrëse|dividend|mbushje llogarie|mbushje karte|mbushja e llogarise
bg: постъпление|postaplenie|входящ превод|vhodyasht prevod|получен превод|poluchen prevod|заплата|zaplata|пенсия|pensiya|стипендия|stipendiya|детски надбавки|detski nadbavki|лихва|lihva|лихва по депозит|lihva po depozit|лихва по спестовна сметка|lihva po spestovna smetka|възстановяване|vazstanovyavane|възстановяване на сума|vazstanovyavane na suma|върнати пари|varnati pari|рефундиране|refundirane|вноска на каса|vnoska na kasa|вноска в брой|vnoska v broy|внасяне на пари|vnasyane na pari|внасяне в брой|vnasyane v broy|внасяне на банкомат|vnasyane na bankomat|дивидент|divident|захранване на сметка|zahranvane na smetka|захранване на карта|zahranvane na karta
mk: прилив|priliv|прилив на сметка|priliv na smetka|уплата на сметка|uplata na smetka|нова уплата|nova uplata|примена уплата|primena uplata|одобрување|odobruvanje|плата|plata|пензија|penzija|детски додаток|detski dodatok|стипендија|stipendija|камата|kamata|камата на штеден влог|kamata na steden vlog|поврат|povrat|поврат на средства|povrat na sredstva|поврат на пари|povrat na pari|враќање средства|vrakanje sredstva|рефундација|refundacija|депозит|depozit|депозит на готовина|depozit na gotovina|уплата на готовина|uplata na gotovina|дивиденда|dividenda
sl: priliv|priliv na račun|prejeto plačilo|prejeto nakazilo|plača|pokojnina|otroški dodatek|štipendija|obresti|obresti na varčevanju|pripis obresti|vračilo|vračilo kupnine|vračilo denarja|vračilo plačila|vračilo dohodnine|polog|polog gotovine|gotovinski polog|dobropis|dividenda|polnitev računa|polnitev kartice
cnr: priljev|priliv|priljev na račun|priliv na račun|uplata na račun|nova uplata|primljena uplata|odobrenje|odobrenje računa|plaća|zarada|plata|mirovina|penzija|dječji doplatak|dječiji dodatak|stipendija|naknada plaće|kamata na štednju|povrat|povrat novca|povrat sredstava|povraćaj|povraćaj novca|povraćaj sredstava|povrat poreza|refundacija|polog|polog gotovine|gotovinski polog|uplata gotovine|depozit gotovine|dividenda|keš bek
sr: priljev|приљев|priliv|прилив|priljev na račun|приљев на рачун|priliv na račun|прилив на рачун|uplata na račun|уплата на рачун|nova uplata|нова уплата|primljena uplata|примљена уплата|odobrenje|одобрење|odobrenje računa|одобрење рачуна|plaća|плаћа|zarada|зарада|plata|плата|mirovina|мировина|penzija|пензија|dječji doplatak|дјечји доплатак|dječiji dodatak|дјечији додатак|stipendija|стипендија|naknada plaće|накнада плаће|kamata na štednju|камата на штедњу|povrat|поврат|povrat novca|поврат новца|povrat sredstava|поврат средстава|povraćaj|повраћај|povraćaj novca|повраћај новца|povraćaj sredstava|повраћај средстава|povrat poreza|поврат пореза|refundacija|рефундација|polog|полог|polog gotovine|полог готовине|gotovinski polog|готовински полог|uplata gotovine|уплата готовине|depozit gotovine|депозит готовине|dividenda|дивиденда|keš bek|кеш бек
bs: priljev|priliv|priljev na račun|priliv na račun|uplata na račun|nova uplata|primljena uplata|odobrenje|odobrenje računa|plaća|zarada|plata|mirovina|penzija|dječji doplatak|dječiji dodatak|stipendija|naknada plaće|kamata na štednju|povrat|povrat novca|povrat sredstava|povraćaj|povraćaj novca|povraćaj sredstava|povrat poreza|refundacija|polog|polog gotovine|gotovinski polog|uplata gotovine|depozit gotovine|dividenda|keš bek
hr: priljev|priliv|priljev na račun|priliv na račun|uplata na račun|nova uplata|primljena uplata|odobrenje|odobrenje računa|plaća|zarada|plata|mirovina|penzija|dječji doplatak|dječiji dodatak|stipendija|naknada plaće|kamata na štednju|povrat|povrat novca|povrat sredstava|povraćaj|povraćaj novca|povraćaj sredstava|povrat poreza|refundacija|polog|polog gotovine|gotovinski polog|uplata gotovine|depozit gotovine|dividenda|keš bek
ro: încasare|salariu|salariul|pensie|pensia|indemnizație|alocație|bursă|dobândă bonificată|depunere|depunere numerar|depunere de numerar|alimentare cont|alimentare card|rambursare|restituire|returnare|intrare în cont|transfer primit|plată primită|creditare|creditare cont|suplinire cont|suplinire card|suplinirea contului|suplinirea cardului
hu: jóváírás|számlajóváírás|bejövő utalás|bejövő átutalás|bejövő jóváírás|beérkező utalás|munkabér|munkabér jóváírás|nyugdíj|családi pótlék|ösztöndíj|kamatjóváírás|havi kamat|visszatérítés|pénzvisszatérítés|készpénzbefizetés|készpénz befizetés|osztalék|számla feltöltés|számla feltöltése|kártya feltöltése|kártyafeltöltés
sk: príjem|príjem na účte|prichádzajúca platba|prijatá úhrada|prijatá platba|došlá platba|výplata|mzda|dôchodok|rodičovský príspevok|prídavok|štipendium|pripísané úroky|vrátenie peňazí|vrátenie platby|vrátenie|vratka|refundácia|preplatok|vklad|vklad hotovosti|vklad v hotovosti|hotovostný vklad|dividenda|moneyback|dobitie účtu|dobitie karty
cs: příjem|příjem na účtu|příjem na konto|příjem na konte|příchozí platba|příchozí úhrada|příchozí okamžitá platba|výplata|mzda|důchod|rodičovský příspěvek|přídavek|stipendium|připsané úroky|úroky ze spoření|vrácení peněz|vrácení platby|vratka|refundace|přeplatek|vklad|vklad hotovosti|hotovostní vklad|dividenda|dobití účtu|dobití karty
is: innborgun|innlögn|innlögn reiðufjár|reiðufjárinnlögn|laun|launin|launagreiðsla|lífeyrir|barnabætur|húsnæðisbætur|námslán|innvextir|innlánsvextir|vaxtatekjur|arður|arðgreiðsla|endurgreiðsla|inneignarnóta|bakfærsla
fi: tilillepano|palkka|palkanmaksu|palkkasi|eläke|lapsilisä|opintotuki|asumistuki|päiväraha|sairauspäiväraha|vanhempainraha|hyvitys|palautus|veronpalautus|korkotuotto|talletuskorko|korkohyvitys|säästötilin korko|osinko|osinkotuotto|käteistalletus|talletus|saapunut maksu|saapuva maksu|saapuva tilisiirto|rahaa tilille|tilin lataus|kortin lataus
da: indbetaling|kontantindbetaling|indsættelse|kontantindsættelse|løn|lønnen|lønoverførsel|lønudbetaling|folkepension|pension|su|børnepenge|børneydelse|boligstøtte|dagpenge|feriepenge|rentetilskrivning|renteindtægt|indlånsrente|udbytte|refusion|refundering|tilbagebetaling|returnering|overskydende skat|kreditering|renter|opfyldning af konto|opfyldning af kort
nb: innskudd|kontantinnskudd|innskudd i automat|lønn|lønning|lønna|lønnen|lønnsutbetaling|feriepenger|pensjon|trygd|barnetrygd|foreldrepenger|dagpenger|sykepenger|stipend|studielån|renteinntekt|innskuddsrente|sparerenter|kreditrenter|utbytte|refusjon|tilbakebetaling|kreditering|skatteoppgjør|skattepenger|penger tilbake|inngående betaling|innbetaling
sv: insättning|kontantinsättning|lön|lönen|löneutbetalning|pension|pensionsutbetalning|barnbidrag|föräldrapenning|sjukpenning|studiemedel|bostadsbidrag|sparränta|ränteutbetalning|ränteintäkt|utdelning|aktieutdelning|återbetalning|skatteåterbäring|återbäring|kreditering|påfyllning av konto|påfyllning av kort|kontopåfyllning
nl: bijschrijving|storting|cashstorting|geldstorting|contante storting|salaris|salarisbetaling|loon|wedde|kinderbijslag|groeipakket|zorgtoeslag|huurtoeslag|toeslag|pensioen|vakantiegeld|spaarrente|creditrente|dividend|teruggave|belastingteruggave|terugbetaling|terugboeking|inkomende overboeking|inkomende overschrijving|inkomende betaling|restitutie|geld terug
pap: depósito di sèn kèsh|deposito di placa cash|interes di bo kuenta|interes di bo cuenta|devolucion|devolushon|reembolso
ht: ranbousman|depo lajan kach|depo kach|enterè|lajan antre
ca: retrocessió|devolució|reemborsament|transferència rebuda|ingrés en efectiu|interessos|abonament en compte
he: זיכוי|העברה נכנסת|הפקדת משכורת|משכורת|קצבה|החזר כספי|ריבית על הפיקדון|ריבית זכות|דיבידנד|הפקדת מזומן|תשלום נכנס|דמי אבטלה|קצבת ילדים|מענק|טעינת כרטיס|טעינת חשבון|טעינת ארנק
ar: تصحيح سحب نقدي|تصحيح سحب|تصحيح شراء|تصحيح عملية|عكس عملية شراء|اضافه اموال|اضافه مبلغ|تغذيه محفظه|تغذيه المحفظه|شحن محفظه|شحن المحفظه|استلام|حواله عكسيه|تحويل عكسي|مستحقات اخري من صاحب العمل|مستحقات من صاحب العمل|تحويل لحسابك|تحويل الي حسابك|تحويل الي حسابكم|راتب شهر|منحه|مكافاه|ارباح الوديعه|ارباح شهريه|فوائد|ايداع نقدي|ايداع راتب|حواله الي حسابكم|عوائد الوديعه|عوائد حسابك|عوائد شهريه|توزيع عوائد|إضافة بقيمة|إضافة بمبلغ|إضافة مبلغ|عملية إضافة|حركة إضافة|شحن المحفظة|شحن البطاقة|تعبئة المحفظة|تغذية الحساب|تغذية المحفظة|شحن محفظة|شحن محفظتك
ru: postupleniye|postuplenie|postupleniya|поступление|пополн|popoln|пополнен|капитализация|проценты на вклад|выплата процентов|начисление процентов|входящий перевод|vhodyaschiy perevod|vkhodiashchii perevod|входящий платеж|vhodyaschiy platezh|vkhodiashchii platezh|зачисление средств|zachislenie sredstv|зачисление перевода|zachislenie perevoda|поступление средств|postuplenie sredstv|поступление денег|postuplenie deneg|возврат средств|vozvrat sredstv|возврат денег|vozvrat deneg|возврат покупки|vozvrat pokupki|возврат товара|vozvrat tovara|возврат по покупке|vozvrat po pokupke|возврат налога|vozvrat naloga|возврат на карту|vozvrat na kartu|взнос наличными|vznos nalichnymi|внесение наличных|vnesenie nalichnyh|vnesenie nalichnykh|внесение через терминал|vnesenie cherez terminal|пополнение счета наличными|popolnenie scheta nalichnymi|пополнение наличными|popolnenie nalichnymi|процентный доход|procentnyy dohod|protsentnyi dokhod|проценты|procenty|protsenty|проценты за|procenty za|protsenty za|проценты по вкладу|procenty po vkladu|protsenty po vkladu|проценты на остаток|procenty na ostatok|protsenty na ostatok|проценты по счету|procenty po schetu|protsenty po schetu|доход по вкладу|dohod po vkladu|dokhod po vkladu|выплата|vyplata|выплата зарплаты|vyplata zarplaty|дивиденды|dividendy|купонный доход|kuponnyy dohod|kuponnyi dokhod|социальная выплата|socialnaya vyplata|sotsialnaia vyplata|детское пособие|detskoe posobie|премия|premiya|premiia|отмена списания|otmena spisaniya|otmena spisaniia
en: account funding|adding money to account|adding money|money added|wallet top up|wallet topup|wallet top-up|internal income|top up to wallet|credit transfer|credit local transfer|credit internal transfer|credit transfer local|credit transfer internal|credit on|a credit of|credit of|credit alert|credit posted|credit transaction|interest earned|interest paid|interest credited|interest payment|bonus interest|interest payout|interest income|cash-in|cash in
fr: credit de|credit sur votre|versement de|virement recu|remise de cheque|dépôt direct|remise en argent|remise en argent déposée|dépôt d'argent|dépôt d'espèces|versement d'espèces|virement entrant|intérêts nets|vos intérêts|remboursement|rétrofacturation|chargement carte|chargement de votre carte|chargement de la carte|chargement de votre compte|chargement compte|rechargement de votre compte|rechargement de votre carte|alimentation de compte|approvisionnement de compte|approvisionnement de votre compte
es: abono de|abono en|abono por|ingreso de|deposito de|credito de|crédito nómina|crédito de nómina|crédito pensión|crédito por transferencia|abono pensión|abono de pensión|abono nómina|rendimientos|de rendimientos|rendimiento generado|intereses ganados|intereses generados|intereses abonados|intereses a tu favor|abono de intereses|pago de intereses|abono en cuenta|depósito en cuenta|ingreso en cuenta|reembolso|devolución|recarga de tarjeta|recarga de cuenta|carga de tarjeta|carga de cuenta
pt: credito de|deposito de|credito em|crédito de vencimento|crédito de ordenado|crédito inss|crédito do inss|crédito salário|crédito de salário|crédito benefício|crédito de benefício|crédito fgts|crédito do fgts|crédito pix|crédito ted|crédito doc|crédito de proventos|crédito pensão|crédito de pensão|crédito aposentadoria|juros do seu depósito|juros do depósito|juros do depósito a prazo|juros recebidos|rendimento da conta|rendimentos da conta|rendimento creditado|rendimento do mês|credito referente|credito ref|carregamento de conta|carregamento de cartão|recarga de cartão|carregamento do cartão|carregamento da conta
it: accredito di|accredito|interessi liquidati|interessi netti|storno|rimborso|accredito stipendio|ricarica carta|ricarica conto|ricarica della carta|ricarica del conto
de: gutschrift|gutschrift von|geldeingang|zahlungseingang|eingang|Zinsgutschrift|Zinsertrag|Zinseingang|Habenzinsen|Guthabenzinsen|Sparzinsen|Tagesgeldzinsen|Dividendengutschrift|Dividendenzahlung|Dividende|Ausschüttung|Gehaltseingang|Lohneingang|Lohnzahlung|Gehaltszahlung|Geldeingang|Zahlungseingang|Überweisungseingang|Steuererstattung|Steuerrückerstattung|Steuerrückzahlung|Kindergeld|Familienbeihilfe|Rentenzahlung|Pensionszahlung|Bareinzahlung|Bargeldeinzahlung|Einzahlung am Automaten|Stornogutschrift|Retourengutschrift|Geld zurück|kontoaufladung|kartenaufladung
zh-Hans: 收款金额|到账金额|入账金额
zh-Hant: 收款金額|入帳金額|存台幣|存外幣|存美金|存日圓|存新台幣
pl: wplyw na konto|wplyw srodkow|wplyw|wpływ|wpływ na konto|wpływ środków|uznanie|uznanie rachunku|uznanie konta|przelew przychodzący|wynagrodzenie|pensja|wypłata wynagrodzenia|wypłata pensji|emerytura|zasiłek|stypendium|świadczenie|odsetki od lokaty|odsetki z lokaty|odsetki od oszczędności|kapitalizacja odsetek|zwrot środków|zwrot pieniędzy|zwrot podatku|zwrot od|zwrot płatności|zwrot za zakupy|wpłata gotówki|wpłata gotówkowa|wpłata własna|wpłata we wpłatomacie|wpłatomat|dywidenda|moneyback
tr: maaş ödemeniz|maaş ödemesi|para girişi|gelen transfer|gelen para|gelen havale|gelen eft|gelen fast|nakit girişi|şube nakit girişi|hesaba giriş|maaş|emekli maaşı|burs|iade|para iadesi|kart iadesi|iade işlemi|faiz getirisi|vadeli hesap faizi|mevduat faizi|nakit iade|temettü|hesap yükleme|karta yükleme|kart yükleme|bakiye yükleme
`),
  refund: lines(`
it: restituzione|restituito|restituita
fr: restitution|restitué|restituée|restitués
af: terugbetaling|terugbetaal|omgekeer|is omgekeer|transaksie omgekeer|omkeer|terugskrywing|teruggeskryf|teruggegee|teruggeplaas|is terug op kaart|is terug op jou kaart|geld terug
am: ተመላሽ ገንዘብ|ተመላሽ ተደርጓል|ተመላሽ ሆኗል|መልሷል|ተመልሷል|መልሶልዎታል|ተመልሶልዎታል|የተመለሰ ገንዘብ|ገንዘብዎ ተመልሷል|እንደገና በሂሳብዎ
mg: famerenana|famerenana vola|naverina|naverin'ny|naverin'i|naverina taminao|vola naverina|nampidirina indray|remboursement
rw: gusubizwa|gusubizwa amafaranga|yagarutse|yagarutse ku ikarita yawe|isubizwa|isubizwa ry'amafaranga|mwasubijwe|twagusubije|twabasubije|yagaruwe
so: lacag celin|lacag celinta|lacag celintii|soo celin|kuu soo celiyay|kuu soo celisay|laguu soo celiyay|lagugu soo celiyay|ku soo noqday|ku soo noqotay
sw: marejesho|marejesho ya pesa|marejesho ya fedha|urejeshaji|urejeshaji wa pesa|kurudishiwa pesa|kurudishiwa fedha|imekurudishia|imekurejeshea|amekurudishia|wamekurudishia|wamekurejeshea|tumekurudishia|tumekurejeshea|umerudishiwa|umerudishiwa pesa|zimerejeshwa|zimerudishwa|kimerejeshwa|kimerudishwa|zimerudi|imerejeshwa kwenye|zimerudishwa kwenye|tumerejesha|tumerudisha|umerejesha|umerejeshea|umerudisha
my: ဝယ်ယူမှုကို ပယ်ဖျက်|ပြန်အမ်း|ပြန်အမ်းခြင်း|ငွေပြန်အမ်းခြင်း|ပြန်ထည့်|ငွေပြန်အမ်းမှု|အော်ဒါပယ်ဖျက်|ပစ္စည်းပြန်ပို့|ငွေပြန်ထည့်|ဝယ်ယူမှု ပယ်ဖျက်
km: លុបចោល|ប្រគល់ប្រាក់វិញ|ការសងប្រាក់|ការសងប្រាក់វិញ|ការបង្វិលប្រាក់|ត្រឡប់ចូលគណនី|ការលុបចោលការទិញ|បានលុបចោលការបញ្ជាទិញ|ប្រាក់សងវិញ|ប្រាក់ត្រឡប់|សងប្រាក់វិញ|យើងបានសងប្រាក់|បានសងប្រាក់អ្នកវិញ|សងប្រាក់ទៅអ្នកវិញ|សងប្រាក់អតិថិជន
lo: ຍົກເລີກລາຍການຊື້|ຍົກເລີກການຊື້|ຍົກເລີກຄຳສັ່ງຊື້|ຄືນໃຫ້ທ່ານ|ກັບຄືນສູ່ບັນຊີ|ກັບຄືນເຂົ້າບັນຊີ|ຄືນເຂົ້າບັດ|ຄືນເຂົ້າບັນຊີ|ຄືນສິນຄ້າ|ສົ່ງເງິນຄືນ|ຄືນເງິນໃຫ້ທ່ານ|ຄືນເງິນເຂົ້າບັນຊີ|ຄືນເງິນເຂົ້າບັດ
tet: reembolsu|reembolsa|fó fila|fo fila|fó fila osan|kansela kompra|kompra kansela|devolusaun|osan fila
fil: kinansela ang bili|kinanselang order|pagkansela|pagkansela ng order|pagsasauli|na-refund|refund mo|ibinalik ang bayad|isinauli|isinauli ang bayad|balik-bayad|sauli
th: ยกเลิกคำสั่งซื้อ|คืนเงินเข้าบัตร|คืนเงินเข้าบัญชี|คืนเข้าบัตร|เงินคืนจากการยกเลิก|รับเงินคืนจาก|คืนยอด|คืนวงเงิน|กลับรายการ|ปรับยอดกลับ|ยกเลิกการซื้อ|รายการคืนเงิน|คืนเงินค่าสินค้า
vi: hoàn hàng|trả hàng|hoàn tiền đơn hàng|đơn hàng hủy|hủy đơn hàng|hủy đơn|huỷ đơn|huỷ giao dịch|đảo giao dịch|hoàn trả giao dịch|hoàn giao dịch|bồi hoàn|tiền hoàn|đã trả lại|được trả lại|trả lại tiền|trả lại tài khoản
ms: pemulangan|pemulangan wang|pulangan wang|refund|pembatalan urus niaga|pembatalan transaksi|pembatalan|pembalikan|bayaran balik anda|wang dikembalikan|duit dikembalikan|dipulangkan ke kad|dikembalikan ke kad|batal pesanan|pembatalan pesanan|memulangkan|telah memulangkan|dipulangkan|telah dipulangkan|memulangkan wang|bayaran balik
id: refund berhasil|pengembalian|dana kembali|uang kembali|dikembalikan ke kartu|dikembalikan ke rekening|dikembalikan ke saldo|retur|pembatalan transaksi|uangmu dikembalikan|dana refund|refund dana|pengembalian pembayaran|pengembalian transaksi|direfund|kami telah mengembalikan|kami sudah mengembalikan|kami mengembalikan|kami kembalikan
zh-Hant: 取消交易|交易取消|退貨款|退回款項|原路退回|沖正|撤銷交易|刷退
zh-Hans: 撤销消费|退回款项|已退回原支付方式|退回原卡|原路返回|退货款|冲回
si: ප්‍රතිපූර්ණය|ප්‍රතිපූර්ණය කර ඇත|මුදල් ආපසු ලැබුණා
ta: பணத்தைத் திருப்பி|திரும்பக் கிடைத்தது|திருப்பித் தந்தது|திருப்பி அளிக்கப்பட்டது|ரீஃபண்டு|பணத்தைத் திரும்பப் பெறுதல்|பணம் திருப்பி|திருப்பிச் செலுத்தப்பட்டது
ne: फिर्ता|फिर्ता आयो|फिर्ता गरियो|फर्काइदिएको छ|फर्काइयो
mr: परत|परत केले|परत करण्यात आले|परत मिळाले|parat|परत दिले
hi: वापस|लौटा दिए गए|लौटाए गए|लौटाया गया|रिफंड मिला|रिफ़ंड|वापसी|wapas|refund mila
ur: ریفنڈ|واپسی|رقم واپس|لوٹا دیے|واپس آ گئی|wapas
fa: برگشت وجه|استرداد|استرداد وجه|عودت وجه|مسترد|برگرداند|بازگشت وجه|بازپرداخت
he: החזר|החזר כספי|ביטול עסקה|החזר על|הושב|חזרו לכרטיס|חזר לכרטיס|זוכית|העסקה הוחזרה|העסקה הוחזר|החיוב הוחזר|הקנייה הוחזרה|הרכישה הוחזרה|העסקה זוכתה
hy: վերադարձ|վերադարձրել է|վերադարձվել է|հետ է եկել
ka: დაბრუნება|dabruneba|თანხის დაბრუნება|tanxis dabruneba|tankhis dabruneba|დაგიბრუნათ|dagibrunat|დაბრუნდა|dabrunda|დაბრუნებულია|dabrunebulia|აღდგენილია|agdgenilia|aghdgenilia|უკუგატარება|ukugatareba|დააბრუნეთ|daabrunet|დააბრუნე|daabrune
tg: баргардонидан|баргардонд|баргардонида шуд
tk: gaýtarma|yzyna gaýtarma|gaýtaryldy|gaýtardy
uz: qaytarish|қайтариш|qaytarildi|қайтарилди|qaytardi|қайтарди|qayta tiklandi|қайта тикланди
ky: кайтаруу|кайтарылды|кайтарды
kk: қайтару|кайтару|қайтарым|кайтарым|қайтарылды|кайтарылды|қайтарды|кайтарды|күші жойылды|куши жойылды
tr: iade|iade edildi|iade edilmiştir|iadeniz|iaden|para iadesi|geri yüklendi|geri yüklenmiştir|geri ödeme|geri geldi|iptal işlemi sonucu|iptal iadesi
bg: възстановяване|vazstanovyavane|възстановяване на сума|vazstanovyavane na suma|възстановени|vazstanoveni|възстановихме|vazstanovihme|възстанови|vazstanovi|възстановено|vazstanoveno|върнати пари|varnati pari|върна|varna|върнахме|varnahme|рефундиране|refundirane|ви възстанови|vi vazstanovi|ви върна|vi varna
mk: поврат|povrat|поврат на средства|povrat na sredstva|поврат на пари|povrat na pari|вратено|vrateno|вратена|vratena|вратени|vrateni|вративме|vrativme|ви врати|vi vrati|врати|vrati|рефундација|refundacija
sl: vračilo|vračilo kupnine|vračilo denarja|vrnjeno|vrnili smo|vrnil|vrnila|vračilo plačila|kupnine
cnr: povrat|povrat novca|povrat sredstava|povraćaj|povraćaj novca|povraćaj sredstava|refundacija|vraćeno|vratili smo|vratio|vratila|vam vraća|vraćena|vraćen|vraćen novac
sr: povrat|поврат|povrat novca|поврат новца|povrat sredstava|поврат средстава|povraćaj|повраћај|povraćaj novca|повраћај новца|povraćaj sredstava|повраћај средстава|refundacija|рефундација|vraćeno|враћено|vratili smo|вратили смо|vratio|вратио|vratila|вратила|vam vraća|вам враћа|vraćena|враћена|vraćen|враћен|vraćen novac|враћен новац
bs: povrat|povrat novca|povrat sredstava|povraćaj|povraćaj novca|povraćaj sredstava|refundacija|vraćeno|vratili smo|vratio|vratila|vam vraća|vraćena|vraćen|vraćen novac
hr: povrat|povrat novca|povrat sredstava|povraćaj|povraćaj novca|povraćaj sredstava|refundacija|vraćeno|vratili smo|vratio|vratila|vam vraća|vraćena|vraćen|vraćen novac
ro: rambursare|restituire|returnare|retur de la|returnat|restituit|rambursat|bani înapoi|v-a întors|ți-a returnat|v-a returnat|au revenit
hu: visszatérítés|visszatérített|visszatérítettük|visszatérítve|pénzvisszatérítés|visszautaltuk|visszakaptad|visszakapta|visszakerült|visszafizettél|visszaküldtél|visszautaltál|visszatérítettél
sk: vrátenie peňazí|vrátenie platby|vrátenie|vratka|refundácia|vrátené|vrátil peniaze|vrátila peniaze|vrátil vám|vrátila vám|vám vrátil|vám vrátila|vrátená|späť na karte|vrátenie sumy|platba vrátená|vrátená platba|peniaze vrátené|refundoval|refundovala|refundovali|vrátili ste|vrátil si|vrátila si
cs: vrácení peněz|vrácení platby|vrácení|vratka|refundace|vráceno|vrátil peníze|vrátila peníze|vrátil vám|vrátila vám|vrácena|zpátky na kartě|zpět na kartě|refundoval|refundovala|refundovali|vrátil jste|vrátila jste|vrátili jste|vrátil jsi|vrátila jsi
pl: zwrot środków|zwrot pieniędzy|zwrot za|zwrot z|zwrot od|zwrot płatności|zwrócono|zwróciliśmy|zwrócił|zwróciła|zwróciło|wróciło|wróciły|ponownie dostępne|znów dostępne|oddałaś|oddałeś
is: endurgreiðsla|endurgreitt|endurgreidd|bakfærsla|bakfært|bakfærð|bakfærslu
fi: palautus|palautettu|palautettiin|palautti rahasi|hyvitys|hyvitetty|hyvitettiin|peruttu osto|olemme palauttaneet|palautimme|olemme hyvittäneet|hyvitimme|palautit|hyvitit
da: refusion|refunderet|tilbageført|tilbagebetalt|penge retur|penge tilbage|returnering|annulleret dit køb|annulleret købet|vi har betalt tilbage|vi betalte tilbage
nb: refusjon|refundert|tilbakeført|tilbakebetalt|annullert|retur|vi har betalt tilbake|vi betalte tilbake
sv: återbetalning|återbetalat|återbetalats|återförts|retur|retur från|makulerat köp|vi har betalat tillbaka|vi betalade tillbaka
nl: geld terug|teruggestort|terugbetaald|terugbetaling|teruggave|terugboeking|retour|geannuleerd door
pt: devolução de pix|voltaram para você|voltou para você|reembolsou|devolveu|devolveu-te|devolveu-lhe|estornou|devolvemos|de volta no seu cartão|restituição|restituído|restituída|devolveste|reembolsaste|estornaste|restituíste
az: qaytardı|geri qaytardı|geri qaytarıldı|qaytarıldı|geri qaytarılıb|qaytarma|qaytarılma|storno
en: merchant return|purchase return|return transaction|reverse transaction|reverse purchase|purchase reversal|transaction reversal|payment reversal|reversal of|merchandise return|transfer returned|returned with ref|returned to your|funds returned|returned the purchase|returned your purchase|returned the amount|returned the money|returned your money|is back on your|is back in your|back on your card|now back on|returned to your card|returned your|we've returned|issued a credit|credit for a return|for a return|credited back|has refunded|we've refunded|restitution|reimbursed|reimbursement
ar: تصحيح سحب|تصحيح عملية|تصحيح شراء|عكس عملية|عكس شراء|عملية عكسية|حواله عكسيه|تحويل عكسي|معادة|مرتجعة|مسترجعة|مرتجع|حوالة معادة|حوالة مرتجعة|مبلغ معاد|مبلغ مسترجع|أعدنا|أعدنا إليك|أعدنا لك|أرجعنا|أرجعنا لك|أرجعنا إليك|رجعنا لك|رجعنالك|رجعنا لحسابك|رد عملية|رد عملية شراء|رد شراء|رد مشتريات
es: ha devuelto|han devuelto|te han devuelto|devuelto|te regresamos|te devolvimos|te reembolsamos|te reintegramos|te ha devuelto|te devolvió|de vuelta en tu tarjeta|reversamos|cancelada compra|cancelación de compra|cancelación compra|anulada compra|anulación de compra|anulación compra|cancelación de la compra|anulación de la compra|restitución|restituido|restituida|devuelta|devolviste|reembolsaste|reintegraste
ko: 승인취소|결제취소|취소승인|매출취소|거래취소|반품|결제 취소|환불금|환급금|주문취소|주문 취소
el: επιστροφή χρημάτων|επιστροφή ποσού|επιστροφή|αντιλογισμός|αντιλογισμός συναλλαγής|επιστράφηκε|επιστράφηκαν|σας επέστρεψε|πίσω στην κάρτα|επιστρέψατε|επέστρεψες|αποζημιώσατε
ru: возврат средств|возврат денег|возврат покупки|vozvrat sredstv|vozvrat deneg|vozvrat pokupki|возврат товара|vozvrat tovara|вернул|vernul|вернула|vernula|вернули|vernuli|возвращено|vozvrascheno|vozvrashcheno|возвращены|vozvrascheny|vozvrashcheny|возврат налога|vozvrat naloga|отмена списания|otmena spisaniya|otmena spisaniia
uk: повернення коштів|повернення грошей|повернення покупки|povernennya koshtiv|povernennya hroshey|повернення товару|povernennya tovaru|povernennya pokupky|повернув|povernuv|повернула|povernula|повернули|povernuly|повернено|poverneno|повернуто|povernuto|скасування списання|skasuvannya spysannya
ja: ご返金|ご利用取消|お取消|お取り消し|返戻|キャンセル返金|返品返金
lv: naudas atmaksa|atmaksa|naudas atgriešana|atgriezts|atgriezta|atgriezti|atgrieza|atgriezām|atmaksāts
lt: pinigų grąžinimas|grąžinimas|grąžinta|grąžinti|grąžinome|grąžino|grąžintas|grąžinai|grąžinote
et: raha tagasi|tagastus|tagasimakse|raha tagastus|tagastati|tagastatud|tagastas|tagastasime|ostu tagastus
sq: kthim parash|rimbursim|rimbursimi|rimbursuar|kthim|kthyer|u kthye|u kthyen|ju ktheu|të ktheu|kthim fondesh
ca: abonament|retrocessió|devolució|reemborsament|t'ha tornat|us ha tornat|reintegrat|reintegrats
mn: мөнгөн буцаалт|буцаагдлаа|буцаалт|butsaalt|буцаалаа|butsaalaa|butsaagdlaa|буцаан олголт|butsaan olgolt
be: вяртанне|вяртанне сродкаў|вернута
de: zurückerstattet|rückerstattet|zurückgezahlt|zurück erstattet|Geld zurück|Retourengutschrift|zurückgebucht|Storno
`),
  salary: lines(`
de: Gehaltszahlung|Lohneingang|Gehaltsüberweisung|Lohnüberweisung|Gehaltsgutschrift|Lohngutschrift
af: salaris|jou salaris|weekloon|maandsalaris|pensioen|salarisbetaling|lone
am: ደመወዝዎ|የደመወዝ|ደሞዝዎ|የወር ደመወዝ|ወር ደመወዝዎ|ጡረታ|የጡረታ|ደመወዝ
mg: karama volana|karamanao|ny karamanao|tambin-karama|fisotroan-dronono
rw: umushahara wawe|umushahara wa|umushahara wanyu|imishahara
so: mushaharkaagii|mushaharkaaga|mushaharkii|mushaar|mushaarka|mushaarkaaga|mushaharka bisha|gunno
sw: mshahara wako|mshahara wa|mishahara|ujira|ujira wako|posho|malipo ya mshahara|pensheni|pensheni yako
my: လစာငွေ|လုပ်ခလစာ|ဘောနပ်စ်|လုပ်အားခ|ပင်စင်|ဆုကြေး|လစာဝင်|အချိန်ပိုကြေး
km: ប្រាក់បៀវត្ស|បៀវត្ស|បើកប្រាក់ខែ|ប្រាក់រង្វាន់ប្រចាំឆ្នាំ|ប្រាក់សោធន|ប្រាក់ឧបត្ថម្ភ|កម្រៃជើងសារ
lo: ເງິນເດືອນເຂົ້າ|ເງິນເດືອນອອກແລ້ວ|ເງິນເດືອນປະຈຳເດືອນ|ຄ່າແຮງ|ຄ່າຈ້າງ|ເງິນບຳນານ|ໂບນັດ|ເບ້ຍລ້ຽງ|ຄ່າລ່ວງເວລາ
tet: saláriu|salariu fulan|saláriu fulan|vensimentu|ordenadu|pagamentu saláriu|subsídiu|pensaun|loron saláriu
fil: sahod mo|suweldo mo|sweldo mo|payroll|13th month|pensyon|allowance|komisyon|bonus mo na|sahod para sa|suweldo para sa|kinsenas
th: เงินเดือนเข้า|เงินเดือนเดือน|ค่าล่วงเวลา|เงินบำนาญ|บำนาญ|เบี้ยเลี้ยง|ค่าคอมมิชชั่น|เงินเดือนประจำเดือน
vi: lương tháng|trả lương|tiền lương|thanh toán lương|lương cơ bản|lương hưu|thưởng tết|tiền thưởng tháng|trợ cấp|chi lương|tiền công|phụ cấp|lương t
ms: gaji anda|gaji bulanan|gaji bulan|upah|pencen|komisen|gaji dah masuk|gaji telah masuk|gaji sudah masuk|bayaran gaji|gaji bersih|elaun bulanan|bayaran gaji anda
id: gaji bulanan|gaji kamu|gajimu|gaji anda|gaji bulan|penggajian|honorarium|tunjangan|insentif|remunerasi|gajian|komisi|uang lembur|uang pensiun|pensiun|gaji ke-13|tunjangan hari raya|gaji masuk
ko: 급여입금|급여이체|월급날|봉급|연금|퇴직금|보너스|임금
ja: お給料|今月のお給料|今月分の給与|給与振込|給与受取|ボーナス|年金|賃金|キユウヨ|キュウヨ
zh-Hant: 月薪|薪金入賬|薪水入帳|薪資入帳|代發薪資|年終獎金|退休金|勞退|花紅|雙糧|強積金
zh-Hans: 薪水|月薪|代发工资|工资奖金|劳务费|退休金|养老金
hi: तनख्वाह|तनख़्वाह|मानदेय|tankhwah
ur: وظیفہ|اجرت|tankhwah|tankhwa
fa: حقوقت|حقوق و مزایا|معاش تان|معاش شما|عیدی|hoghoogh|hoghough
he: שכר|דמי אבטלה|פנסיה|מענק|משכורתכם
ka: ხელფასი|xelfasi|khelfasi|პენსია|pensia|სტიპენდია|stipendia
mn: цалин|tsalin|тэтгэвэр|tetgever|тэтгэмж|tetgemj
tg: музди меҳнат|музди мехнат|маош|нафақа|нафака|стипендия
tk: aýlyk hak|aýlyk hakyňyz|zähmet haky|pensiýa|aýlygyňyz
uk: заробітна|zarobitna|зарплату|zarplatu|зп|zp|зарплатня|zarplatnya|допомога|dopomoha|виплата зарплати|vyplata zarplaty|премія|premiya
lt: atlyginimas|darbo užmokestis|alga|pensija
et: palk|töötasu|pension|palgapäev
el: μισθοδοσία|μισθός|μισθού|σύνταξη
sq: pagë|paga|rroga|rrogë|pension|pensioni
cnr: plaća|plata|zarada|mirovina|penzija|poslodavac
ro: salariu|salariul|pensia|pensie|avans salarial
hu: munkabér|megjött a fizetésed|megérkezett a fizetésed|megérkezett a fizetése|béred|nyugdíj|munkabér jóváírás|fizetésed megérkezett|fizetésed megjött|fizetésed jóváírva|fizetésed jóváírtuk
pl: wynagrodzenie|pensja|wypłata wynagrodzenia|wypłata na koncie|pensja na koncie|emerytura|stypendium
fi: palkka|palkkasi|palkanmaksu
da: løn|lønnen|lønoverførsel|lønudbetaling|der er løn
nb: lønn|lønning|lønna|lønnen|lønnsutbetaling
sv: lön|lönen|löneutbetalning|lön på kontot
ar: من جهة العمل|من جهة عملك|جهة العمل|صاحب العمل|مستحقات اخري|تحويل مرتب|المرتب|مرتبات|مرتب شهر|صرف مرتب|اضافة مرتب|راتبك الشهري|اجوركم|منحه|معاشك|معاشكم|راتبكم الشهري|صرف راتبك
pt: crédito de vencimento|vencimento creditado|crédito de ordenado|transferência de vencimento|pagamento de vencimento
fr: virement de salaire|virement salaire
ru: zarabotnoy platy|zarabotnoj platy|zarabotnaya plata|zarplaty|zarplata|заработная|zarabotnaya|zarabotnaia|зарплату|zarplatu|зп|zp|заработок|zarabotok|пособие|posobie|выплата зарплаты|vyplata zarplaty|премия|premiya|premiia|отпускные|otpusknye|пенсии|pensii
hr: plaće|plaću|uplata plaće|plaća|plata|zarada|mirovina|penzija|poslodavac
sr: плате|плату|исплата зараде|uplata plate|уплата плате|plate|platu|zarade|zaradu|uplata zarade|зараде|зараду|уплата зараде|plaća|плаћа|plata|плата|zarada|зарада|mirovina|мировина|penzija|пензија|poslodavac|послодавац
bs: plate|platu|uplata plate|plaće|plaća|plata|zarada|mirovina|penzija|poslodavac
sl: plače|plačo|nakazilo plače|prejem plače|plača|pokojnina|plača je na računu
mk: исплата на плата|плати|уплата на плата|плата|plata|платата|platata|пензија|penzija
bg: работна заплата|заплата|zaplata|заплатата|zaplatata|пенсия|pensiya|трудово възнаграждение|trudovo vaznagrazhdenie|възнаграждение|vaznagrazhdenie
sk: výplatu|výplata|mzda|dôchodok|vám vyplatil
cs: výplatu|výplata|mzda|důchod
tr: maaş ödemesi|maaş ödemeniz|maaş|maaşın|maaşınız|emekli maaşı|emekli maaşın|emekli maaşınız
az: əməkhaqqı|əmək haqqı|əmək haqqınız|maaş|maaşınız|pensiya|pensiyanız|təqaüd
hy: աշխատավարձը|աշխատավարձ|կենսաթոշակ|թոշակ|նպաստ|կրթաթոշակ
kk: еңбекақы|жалақы|жалакы|жалақыңыз|жалакыныз|зейнетақы|зейнетакы|зейнетақыңыз|зейнетакыныз|жәрдемақы|жардемакы|шәкіртақы|шакиртакы
ky: айлык|пенсия|пенсияңыз|пенсияныз|айлыгыңыз|айлыгыныз|эмгек акы|жөлөкпул|жолокпул|стипендия
uz: oylik|maosh|ish haqi|иш ҳақи|ish haqingiz|иш ҳақингиз|маош|pensiya|пенсия|stipendiya|стипендия|nafaqa|нафақа
lv: darba alga|alga|algas|pensija
is: laun hafa borist|laun|launin|launagreiðsla
be: зарплата|заработная плата|аванс
`),
  available: lines(`
ja: ご利用可能枠|ご利用可能額|ご利用可能残高
is: ráðstöfunarfé|til ráðstöfunar
af: beskik|beskikbare fondse|beskikbare krediet|nog beskikbaar|beskikbare balans
my: အသုံးပြုနိုင်သောငွေ|သုံးစွဲနိုင်သောလက်ကျန်|အသုံးပြုနိုင်သည့်လက်ကျန်|သုံးစွဲနိုင်သည့် ပမာဏ
km: ទឹកប្រាក់ដែលអាចប្រើបាន|សមតុល្យអាចប្រើបាន|ឥណទាននៅសល់
lo: ວົງເງິນຄົງເຫຼືອ|ໃຊ້ໄດ້|ຍອດທີ່ໃຊ້ໄດ້|ວົງເງິນທີ່ໃຊ້ໄດ້
tet: saldu disponível|limite disponível|saldu ne'ebé bele uza
fil: available balance|magagamit|magagamit na balance|available na balance|available limit|natitirang limit|pwede pang gamitin
th: วงเงินที่ใช้ได้|ใช้ได้คงเหลือ|ยอดที่ใช้ได้|ยอดเงินที่ใช้ได้|วงเงินใช้ได้|เงินที่ใช้ได้
vi: hạn mức khả dụng|hạn mức còn|hm còn|hm khả dụng|hmkd|số dư có thể sử dụng|hạn mức sử dụng còn lại|còn được sử dụng
ms: baki boleh digunakan|had tersedia|baki kredit|baki had kredit|had kredit tersedia|baki yang tersedia|had kredit
id: sisa limit kartu|sisa limit anda|sisa limit kredit|limit tersisa|saldo aktif|saldo yang tersedia|saldo dapat digunakan|limit kredit|limit kartu kredit
he: מסגרת פנויה|יתרת מסגרת
hy: հասանելի|հասանելի մնացորդ
ka: ხელმისაწვდომი|xelmisawvdomi|khelmisatsvdomi|ხელმისაწვდომი ნაშთი|xelmisawvdomi nashti|khelmisatsvdomi nashti|ხელმისაწვდომი თანხა|xelmisawvdomi tanxa|khelmisatsvdomi tankha
mn: боломжит үлдэгдэл|bolomjit uldegdel|боломжит|bolomjit
tg: дастрас
tk: elýeterli
uz: mavjud|мавжуд|mavjud mablag'|mavjud mablag|мавжуд маблағ
ky: жеткиликтүү|жеткиликтуу
kk: қолжетімді|колжетимди|қолжетімді қалдық|колжетимди калдык|қол жетімді|кол жетимди
az: mövcud|mövcud balans|istifadə oluna bilən|əlçatan
tr: kullanılabilir bakiye|kullanılabilir limit|kalan limit|kullanılabilir|kullanılabilir bakiyeniz
uk: доступний баланс|dostupnyy balans|доступний ліміт|dostupnyy limit|можна витратити|mozhna vytratyty
lt: laisvas likutis|galimas likutis|prieinamas likutis|prieinamos lėšos
lv: pieejami|pieejamie līdzekļi|pieejamais atlikums|pieejamā summa
et: saadaval|kasutatav|vaba raha|vabad vahendid
el: διαθέσιμο υπόλοιπο|διαθέσιμα|διαθέσιμο ποσό|διαθέσιμο όριο
sq: në dispozicion|disponueshme|shuma në dispozicion|balanca e disponueshme|disponibël|gjendja e disponueshme|të disponueshme
bg: разполагаеми средства|razpolagaemi sredstva|налични средства|nalichni sredstva|разполагаема сума|razpolagaema suma|разполагаемо салдо|razpolagaemo saldo|налична сума|nalichna suma
mk: на располагање|na raspolaganje|расположлив износ|raspolozliv iznos|расположливо салдо|raspolozlivo saldo
cnr: raspoloživo stanje|raspoloživa sredstva|raspoloživi iznos|na raspolaganju|dostupno|raspoloživo na računu|dostupna sredstva
sr: raspoloživo stanje|расположиво стање|raspoloživa sredstva|расположива средства|raspoloživi iznos|расположиви износ|na raspolaganju|на располагању|dostupno|доступно|raspoloživo na računu|расположиво на рачуну|dostupna sredstva|доступна средства
bs: raspoloživo stanje|raspoloživa sredstva|raspoloživi iznos|na raspolaganju|dostupno|raspoloživo na računu|dostupna sredstva
hr: raspoloživo stanje|raspoloživa sredstva|raspoloživi iznos|na raspolaganju|dostupno|raspoloživo na računu|dostupna sredstva
sl: razpoložljivo stanje|razpoložljiva sredstva|razpoložljiv znesek
ro: sold disponibil|suma disponibilă|fonduri disponibile|disponibil în cont|disponibil pe card
hu: elkölthető|elkölthető egyenleg|rendelkezésre álló egyenleg|felhasználható egyenleg|elérhető egyenleg
sk: dostupný zostatok|dostupné prostriedky|disponibilný zostatok|voľné prostriedky
cs: dostupné|dostupný zůstatek|volné prostředky|disponibilní zůstatek|disponibilně
pl: dostępne środki|dostępne saldo|środki dostępne|do wydania|do dyspozycji|dostępna kwota
ru: dostupnaya summa|доступная сумма|dostupno|доступный баланс|dostupnyy balans|dostupnyi balans|доступные средства|dostupnye sredstva|свободные средства|svobodnye sredstva|можно потратить|mozhno potratit|доступный лимит|dostupnyy limit|dostupnyi limit
en: available funds|funds available|available to spend|avlbl|avlbl amt|avlbl bal|avbl bal
`),
  debitDone: lines(`
en: has gone out|went out|gone from|has left|left your account|taken from|collected from|used your card|card used|is debited|debited with|debited by|bought|purchased|withdrawn from|you sent|you've paid|you paid|swiped|tapped|auto-debited|auto debited|autopaid|billed to your|has been billed to|was billed to|you've sent|you have sent|has received your|have received your transfer|withdraw ksh|withdraw tsh|withdraw ugx|has been collected|was collected|collected by|you wired|you remitted|have used your debit card|have used your credit card|have used your card|card was used|card has been used|card is used|was used for|was used at|you spent|you have spent|you've spent|you bought|you just spent|you purchased|you have paid|you withdrew|you've withdrawn|you have withdrawn|you just paid|billed to card|billed on your|you were billed|you've been billed|you have been billed|we billed|has been billed|was billed|you were charged|you've been charged|you have been charged|we charged|we've charged|we have charged|was assessed|has been assessed|were assessed|assessed on|assessed to|was levied|has been levied|were levied|levied on|you took out|you've taken out|you have taken out|took out cash|taken out at|taken out of|took from your|came out of|has come out of|have come out of|came off your|has come off your|went from your|has gone from your|went off your|off your account|off your card|off your balance|recovered from|has been recovered|was recovered|realised from|realized from|has been realised|cash dispensed|has been dispensed|was dispensed|dispensed at|dispensed from|dispensed by|has transacted|you transacted|you have transacted|you've transacted|transacted at|taken to repay|taken towards|taken toward|taken to pay|used to repay|swept from|you just bought|you just sent|you've bought|you have bought|you've purchased|you have purchased|you made a purchase|you've made a purchase|you have made a purchase|you made a payment|you've made a payment|you have made a payment|you made a transaction|you donated|you've donated|you have donated|you tipped|withdrawal made|withdrawal was made|cash withdrawn|cash taken out|cash collected|has been spent|was spent|has been withdrawn|was withdrawn|has been charged|was charged|were charged|has been debited|was debited|were debited|has been deducted|was deducted|were deducted|is deducted|has been paid from|was paid from|paid from your|paid out of|has been collected by|was collected by|collected via direct debit|collected by direct debit|you topped up your phone|you filled up|you fuelled|you refuelled|you refilled|has been drawn|was drawn from|drawn from your|gone from your|has been taken from|was taken from|you've exchanged|you exchanged|you converted|you've converted|you have converted|you settled|you've settled|you have settled|you have topped up|you've topped up|you topped up|trxn was made|txn was made|trx was made|was not present for a|you have a trx on|you top-uped|you topped-up|you topuped|repaid from your|you have just made a payment|you just made a payment|made a payment of|you have successfully made a payment
es: has pagado|pagaste|reintegro en cajero|reintegro cajero|reintegro de efectivo|reintegro efectivo|hiciste|has enviado|enviaste|retiraste|has retirado|compraste|gastaste|se debito|se cargo|se cobro|se rebajo|se retiro|se descontaron|se desconto|debitamos|cobramos|cargamos|debitado|cargado|cobrado|descontado|se ha cargado|se ha realizado un cargo|te cobramos|transferiste|has transferido|has gastado|realizaste|cargado en|abonaste|hemos atendido|recibo atendido|atendido el recibo|has hecho una compra|has hecho un pago|has hecho una transferencia|has realizado una compra|has realizado un pago|usted gastó|hiciste una compra|realizaste una compra|sacaste|has sacado|se hizo un cargo|se ha hecho un cargo|se realizó un cargo|se efectuó un cargo|se aplicó un cargo|se hizo un retiro|se realizó un retiro|pagada|pagadas|pagados|cobrada|cobradas|adeudados en su cuenta|adeudado en su cuenta|adeudada en su cuenta|adeudadas en su cuenta|adeudados en tu cuenta|adeudado en tu cuenta|adeudada en tu cuenta|adeudadas en tu cuenta|hemos adeudado|se ha adeudado|se han adeudado|se adeudó|se adeudaron|le adeudamos|te adeudamos|te descontamos|le descontamos|descontamos|te hemos descontado|le hemos descontado|hemos descontado|se te descontó|se le descontó|se descontó|se te descontaron|te descontaron|le cobramos|te hemos cobrado|le hemos cobrado|se te cobró|se le cobró|se cobró|te cobraron|te cobró|te ha cobrado|te debitamos|le debitamos|se te debitó|se le debitó|se debitaron|te debitaron|te cargamos|le cargamos|te hemos cargado|le hemos cargado|se te cargó|se le cargó|se cargó|se cargaron|te cargaron|mandaste|le mandaste|les mandaste|has mandado|le enviaste|le has enviado|le transferiste|le has transferido|pasaste plata|le pasaste|giraste|le giraste|has girado|yapeaste|le yapeaste|has yapeado|plineaste|le plineaste|le pagaste|le has pagado|depositaste a|consignaste a|le depositaste|le consignaste|registra un pago de|registra una compra|registra un consumo|registra un cargo|registra un retiro|registra un giro|registra un avance|registra un débito|registró un pago|registró una compra|registró un consumo|registró un cargo|registró un retiro|registró un débito|registramos un pago|registramos una compra|registramos un consumo|registramos un cargo|registramos un retiro|registramos un débito|presenta un cargo|presenta una compra|se realizó una compra|se realizó un pago|se realizó un consumo|se efectuó una compra|se efectuó un pago|se efectuó un retiro|hiciste un pago|hiciste un retiro|hiciste una transferencia|has hecho un bizum|realizaste un pago|realizaste un consumo|realizaste un retiro|realizaste una transferencia|has realizado una transferencia|efectuaste una compra|efectuaste un pago|efectuaste un retiro|has comprado|consumiste|has consumido|adquiriste|has adquirido|recargaste tu celular|repostaste|has repostado|tanqueaste|cargaste combustible|cargaste nafta|donaste|has donado|has abonado|salieron de tu cuenta|ha salido de tu cuenta|han salido de tu cuenta|salió de tu cuenta|salieron de su cuenta|salió de su cuenta|cancelaste tu|liquidaste|has liquidado|cambiaste|has cambiado|acabas de pagar|acabas de comprar|acaba de comprar|acabas de gastar|acabas de enviar|acabas de transferir|acabas de retirar|acabas de sacar|usted acaba de pagar|usted acaba de retirar|usted acaba de transferir|hizo un pago|realizó un pago|hizo una compra|realizó una compra|hizo un retiro|realizó un retiro|pasaste|ha gastado|ha comprado con
ca: has pagat|s'ha carregat|has enviat|has retirat|carregat|has gastat|heu gastat|vas gastar|has comprat|heu comprat|heu pagat|has tret|heu enviat|has transferit|has fet|heu fet|has fet un bizum|has fet una compra|heu fet una compra|has fet un pagament|heu fet un pagament|has fet una transferència|heu fet una transferència|heu retirat|heu tret|heu transferit|has traspassat|heu traspassat|s'ha cobrat|s'han cobrat|hem cobrat|t'hem cobrat|us hem cobrat|cobrada|cobrat|s'han carregat|hem carregat|s'ha deduït|deduïda|deduït|deduïts|s'ha descomptat|s'han descomptat|descomptat|descomptada|descomptats|han sortit del teu compte|han sortit del vostre compte|ha sortit del vostre compte|ha sortit del teu compte|sortit del compte|liquidada|liquidat|ha passat un rebut|ha passat un càrrec|t'ha passat un rebut|us ha passat un rebut|ha cobrat|ha carregat|operació autoritzada|operació en línia autoritzada|pagament autoritzat|compra aprovada|pagament fet|pagament realitzat|pagament efectuat|s'ha pagat|s'han pagat|adeudat|adeudada|acabes de pagar|acabes d'enviar|acabes de comprar|acabes de gastar|t'han cobrat|us han cobrat|acaba de comprar
pt: pagaste|pagou|enviaste|voce pagou|voce enviou|voce transferiu|voce gastou|foi debitado|foi debitada|debitamos|cobramos|sacou|voce sacou|saiu da conta|saiu da sua conta|foi cobrado|descontado|gastaste|transferiste|foi levantado|levantaste|levantado|levantando|levantou|você gastou|você fez uma compra|fizeste uma compra|realizaste uma compra|você realizou uma compra|você pagou|você sacou|você retirou|você enviou|você transferiu|você fez um pix|fizeste uma transferência|você fez uma transferência|cobrança paga|paga com seu cartão|paga com o seu cartão|paga com cartão|pago com seu cartão|boleto pago|abasteceu|abasteceste|abastecimento|retirou|retiraste|retiraram|foi retirado|foram retirados|descontamos|descontou|descontaram|descontados|descontada|foi descontado|foi descontada|foram descontados|foram descontadas|foram debitados|foram debitadas|debitámos|cobrámos|foi cobrada|foram cobrados|cobrado no cartão|cobrada no cartão|quitada|quitado|quitadas|quitados|foi quitada|foi quitado|quitou|quitaste|liquidada|liquidado|foi liquidada|foi liquidado|liquidou|amortizada|amortizado|amortizou|saíram da sua conta|saíram da tua conta|saiu da tua conta|saíram da conta|saíram do seu saldo|saiu do seu saldo|acabou de mandar|acabou de enviar|acabou de transferir|acabou de pagar|acabou de comprar|acabou de gastar|acabaste de enviar|acabaste de pagar|acabaste de transferir|acabaste de mandar|você mandou|mandaste|mandou para|compraste|você comprou|sacaste|adquiriste|adquiriu|você adquiriu|recarregou o celular|carregou o telemóvel|doou|doaste|você doou|fez uma compra|fez um pagamento|fez um pix|fez uma transferência|fez um levantamento|fez um saque|fizeste um pagamento|efetuou uma compra|efetuou um pagamento|efetuou uma transferência|efetuou um levantamento|efectuou uma compra|efectuou um pagamento|efectuou uma transferência|efectuou um levantamento|realizou uma compra|realizou um pagamento|realizou uma transferência|realizou um saque|realizou um levantamento|foram levantados|foi gasto|foram gastos|foi pago|foi paga|foram pagos|acaba de comprar|você acaba de pagar|você acaba de transferir|acabou de sacar|você acaba de sacar|acabaste de comprar|debitou|retirou da sua conta|levantou da sua conta
fr: vous avez paye|tu as paye|vous avez envoye|tu as envoye|vous avez retire|vous avez depense|a ete debite|a ete debitee|a ete preleve|a ete prelevee|nous avons preleve|payes|debites|retires|tu as dépensé|tu as acheté|vous avez effectué un achat|vous avez payé|tu as payé|vous avez réglé|tu as réglé|vous avez retiré|tu as retiré|tu as viré|tu as transféré|passé au débit|passée au débit|passés au débit|porté au débit|portée au débit|portés au débit|au débit de votre compte|au débit de ton compte|porté à votre carte|portée à votre carte|portés à votre carte|porté à votre compte|portée à votre compte|portés à votre compte|imputé à votre compte|imputée à votre compte|imputés à votre compte|imputé sur votre compte|imputée sur votre compte|imputés sur votre compte|imputé sur votre carte|imputé à votre carte|imputés à votre carte|ont été imputés|perçu sur votre|perçue sur votre|perçus sur votre|a été perçu|a été perçue|ont été perçus|a quitté votre compte|ont quitté votre compte|a quitté ton compte|ont quitté ton compte|sorti de votre compte|sortis de votre compte|sortie de votre compte|sorti de ton compte|sortis de ton compte|viennent de sortir|vient de sortir|pris sur votre compte|prise sur votre compte|pris de votre compte|pris sur ton compte|retenu sur votre compte|retenue sur votre compte|retenus sur votre compte|a été retenu|ont été retenus|déduit de votre|déduite de votre|déduits de votre|déduit de ton|déduits de ton|a été déduit|a été déduite|ont été déduits|payé avec votre|payée avec votre|réglé avec votre|réglée avec votre|payé avec ta|payée avec ta|payé par carte|payée par carte|réglé par carte|acquitté|acquittée|a été acquitté|a été acquittée|a été soldé|a été soldée|encaissé par|encaissée par|encaissés par|domiciliation encaissée|domiciliation exécutée|nous avons débité|nous avons prélevé|nous vous avons débité|nous vous avons prélevé|on vous a prélevé|on vous a débité|on t'a prélevé|on t'a débité|vous a prélevé|vous a débité|t'a prélevé|t'a débité|vous avez effectué un paiement|vous avez effectué un retrait|vous avez effectué un virement|vous avez effectué une dépense|vous avez fait un achat|vous avez fait un paiement|vous avez fait un virement|vous avez fait un retrait|vous avez donné|vous avez acquitté|vous avez converti|vous avez échangé|vous avez utilisé votre carte|tu as fait un achat|tu as fait un paiement|tu as fait un virement|tu as fait un retrait|tu as effectué|tu as donné|tu as utilisé ta carte|tu as converti|tu as échangé|vous venez de payer|vous venez de régler|vous venez de retirer|vous venez de dépenser|vous venez d'acheter|vous venez d'envoyer|vous venez d'effectuer un paiement|vous venez d'effectuer un achat|vous venez d'effectuer un retrait|vous venez d'effectuer un virement|vous venez de transférer|vous venez de virer|vous venez de faire un achat|vous venez de faire un virement|tu viens de payer|tu viens de régler|tu viens de dépenser|tu viens d'acheter|tu viens d'envoyer|tu viens de retirer|tu viens de transférer|tu viens de virer|reconduit|reconduite|a été reconduit|a été renouvelé|a été renouvelée|renouvelé|renouvelée|avis de débit|vos dépenses ont été débitées|vient d'être débité|vient d'être débitée|vient d'être prélevé|vient d'être prélevée|vous avez crédité|vous venez de créditer
it: hai pagato|hai speso|hai prelevato|hai trasferito|abbiamo addebitato|e stato addebitato|scalato|scalati|prelevato|detratto|ha speso|hai acquistato|hai comprato|hai fatto un acquisto|hai effettuato un acquisto|ha pagato|ha prelevato|ha inviato|hai bonificato|hai effettuato un pagamento|hai effettuato un prelievo|hai effettuato un bonifico|hai fatto un pagamento|hai fatto un bonifico|hai fatto un prelievo|hai saldato|hai donato|hai scambiato|hai convertito|hai appena pagato|hai appena speso|hai appena inviato|hai appena acquistato|hai appena prelevato|è stato addebitato|sono stati addebitati|ti abbiamo addebitato|abbiamo prelevato|ti abbiamo prelevato|abbiamo trattenuto|trattenuto|trattenuta|trattenuti|rata incassata|incassata dal|incassato dal|incassata da|incassato da|incassati da|saldato|saldata|saldati|pagata|pagati|pagate|spesi|uscito dal tuo conto|usciti dal tuo conto|sono usciti dal|è uscito dal|usciti dal conto|uscito dal conto|dedotto|dedotta|dedotti|riscosso|riscossa|ritirato|ritirati|transazione autorizzata|pagamento autorizzato|pagamento riuscito|pagamento effettuato|pagamento eseguito|pagamento completato|acquisto autorizzato|acquisto effettuato|rinnovato|rinnovata|ti ha addebitato|ha addebitato|ha incassato|è stato inserito un bonifico|e' stato inserito un bonifico|è stato inserito il bonifico|hai inserito un bonifico|si e verificato un addebito|si e verificata una spesa|si e verificato un prelievo|si e verificato un pagamento
ro: ai platit|ai trimis|ai retras|a fost debitat|a fost retrasa|s-au retras|debitat|debitata|achitat|ati platit|ati trimis|ati retras|a fost retinut|ai cheltuit|ați cheltuit|ai cumpărat|ați cumpărat|ai făcut o cumpărătură|ați efectuat o cumpărătură|ai plătit|ați plătit|ați retras|ai transferat|ați transferat|plătit|plătită|achitată|ați achitat|ai achitat|am debitat|debitată|s-a debitat|a fost debitată|am reținut|reținut|reținută|s-au reținut|s-a reținut|am retras|s-au cheltuit|cheltuit|cheltuiți|retras|retrasă|ați trimis|trimis către|trimiși către|ați expediat|ai expediat|expediat|expediați|ați virat|ai virat|virat către|cumpărat|perceput|percepută|am perceput|s-a perceput|taxat|am taxat|scăzut|s-a scăzut|am scăzut|prelevat|prelevată|a plecat|au plecat|am efectuat plata|ați efectuat o plată|ai efectuat o plată|ați făcut o plată|ați folosit cardul|ai folosit cardul|ați rambursat|ai rambursat|ați alimentat cu
de: haben sie bezahlt|hast du bezahlt|wurde belastet|wurden abgebucht|wurde abgebucht|abgezogen|gezahlt|ausgegeben|geld gesendet|eingekauft|gekauft|abgegangen|ist abgegangen|sind abgegangen|zulasten|zu Lasten|zu Ihren Lasten|zu deinen Lasten|beglichen|ist beglichen|wurde beglichen|wurden beglichen|verrechnet|wurde verrechnet|wurden verrechnet|haben wir verrechnet|in Rechnung gestellt|abgerechnet|wurde abgerechnet|wurden abgerechnet|wurde abgezogen|wurden abgezogen|behoben|wurde behoben|wurden behoben|haben Sie behoben|hast du behoben|bezogen|wurde bezogen|haben Sie bezogen|hast bezogen|abgehoben|wurden abgehoben|hast abgehoben|haben Sie abgehoben|eingezogen|wurde eingezogen|wurden eingezogen|haben wir eingezogen|hat eingezogen|bucht ab|buchte ab|hat abgebucht|haben wir abgebucht|von Ihrem Konto abgegangen|von deinem Konto abgegangen|rausgegangen|hast ausgegeben|haben Sie ausgegeben|du zahltest|du zahlst|du hast gezahlt|Sie haben gezahlt|bezahlt|wurde bezahlt|wurden bezahlt|ist bezahlt|du hast eingekauft|getankt|du hast getankt|Sie haben getankt|eingezahlt für|weggebucht|ausgebucht|dem Konto belastet|Ihrem Konto belastet|deinem Konto belastet|Ihrer Karte belastet|deiner Karte belastet|der Karte belastet|Erlagschein eingezahlt|Zahlschein eingezahlt|Einzahlungsschein eingezahlt|QR-Rechnung eingezahlt|Rechnung eingezahlt
nl: afgeschreven|betaald|je hebt betaald|je betaalde|opgenomen|gepind|uitgegeven|overgemaakt naar|gekocht|verstuurd|u betaalde|u hebt betaald|je rekende af|je spendeerde|je gaf uit|u gaf uit|je hebt uitgegeven|je stuurde|u stuurde|je hebt gestuurd|je maakte over|u maakte over|je haalde af|je nam op|u nam op|afgerekend|zojuist afgerekend|je hebt afgerekend|u hebt afgerekend|voldaan|is voldaan|zijn voldaan|geïnd|heeft geïnd|geïncasseerd|is geïncasseerd|zijn geïncasseerd|heeft geïncasseerd|in rekening gebracht|is in rekening gebracht|zijn in rekening gebracht|aangerekend|is aangerekend|werd aangerekend|werden aangerekend|doorgerekend|is afgeschreven|zijn afgeschreven|werd afgeschreven|hebben we afgeschreven|afgehouden|ingehouden|is ingehouden|afgegaan|van je rekening gehaald|van uw rekening gehaald|van je zichtrekening gehaald|van uw zichtrekening gehaald|van je saldo gehaald|is vertrokken|zijn vertrokken|je maakte|u maakte|je pinde|je hebt gepind|je hebt opgenomen|u hebt opgenomen|u heeft opgenomen|afgehaald|u haalde af|je hebt afgehaald|u hebt afgehaald|je kocht|je besteedde|besteed|gedebiteerd|is gedebiteerd|werd gedebiteerd|getankt|je hebt getankt|je hebt overgemaakt|u hebt overgemaakt|u heeft overgemaakt|je hebt overgeschreven|u hebt overgeschreven
af: afgetrek|gedebiteer|onttrek|jy het betaal|jy het spandeer|spandeer|jy het gekoop|bestee|jy het onttrek|jy het gestuur|jy het oorgeplaas|betaal|het betaal|jy het bestee|is gedebiteer|is afgetrek|jy het pas betaal|jy het pas|pas betaal|is betaal|gekoop|aangekoop|is gekoop|oorgeplaas|oorgeplaas na|is oorgeplaas|oorgedra na|gestuur|gestuur aan|is onttrek|gehef|is gehef|verhaal|is verhaal|vereffen|is vereffen|afbetaal|uitbetaal aan|gespandeer|jy het gespandeer|verreken|deurgevoer|is deurgevoer|gereserveer vir aankoop|is gereserveer vir aankoop|van jou rekening af|van jou tjekrekening af|van jou kaart af|is van jou rekening afgetrek|is teen jou rekening verwerk|is teen rekening|dit is van jou rekening af
sv: du betalade|du har betalat|har dragits|draget|debiterats|uttaget|dragits|du har swishat|har swishat|du swishade|swishade|du har handlat för|du har handlat|du handlade för|du handlade|du har köpt|du köpte|du har spenderat|du spenderade|du har tagit ut|du tog ut|du skickade|du har överfört|du överförde|blippat|blippade|du blippade|du har blippat|har dragit|dragit|drogs|drog|dras av|har vi dragit|har debiterats|debiterades|debiterad|debiterat|belastats|har belastats|belastades|betalat|betalade|betalades|har betalats|är betald|är betalt|är betalda|handlat|handlade|köpt|köpte|swishat|skickat|skickade|du har skickat|överfört|överförde|förde över|du förde över|fört över|du har fört över|fördes över|har förts över|tagit ut|tog ut|togs ut|har tagits ut|spenderat|spenderade|tagit betalt|har tagit betalt|tagit ut en avgift|tagits från ditt konto|drogs från ditt konto|dragits från ditt konto|dragit från ditt konto|lämnat ditt konto|har lämnat ditt konto|gått iväg|har gått iväg|gick iväg|har dragit från ditt konto|det blev|har kostat|tankat|tankade|du tankade|du har tankat|parkerat|laddat
nb: du betalte|du har betalt|er trukket|belastet|trukket|tatt ut|du har vippset|har vippset|du vippset|vippset|du har handlet for|du har handlet|du handlet for|du har kjøpt|du kjøpte|du har tatt ut|du tok ut|du har overført|du overførte|tæppet|tæppa|du tæppet|du har tæppet|er belastet|ble belastet|har belastet|ble trukket|har trukket|trukket fra|trekt|betalt|betalte|er betalt|ble betalt|gjort opp|er gjort opp|gjort opp fra|handlet|handla|du handlet|kjøpt|kjøpte|sendt|sendte|du sendte|du har sendt|er sendt|ble sendt|overført|overførte|er overført|ble overført|tok ut|ble tatt ut|er tatt ut|uttatt|brukt|brukte|du brukte|du har brukt|beregnet|er beregnet|har beregnet|ble beregnet|gebyrlagt|debitert|er debitert|ble debitert|har gått ut|gikk ut|har forlatt kontoen|fylt drivstoff|fylte|du fylte
da: du betalte|du har betalt|er trukket|haevet|trukket|du har sendt|du har overført|du brugte|du har handlet for|du har handlet|du har købt|du købte|du har hævet|du hævede|du sendte|du overførte|hævet|er hævet|blev hævet|har hævet|hævede|blev trukket|har trukket|belastet|er belastet|blev belastet|er blevet belastet|er lige blevet belastet|betalt|betalte|er betalt|blev betalt|er blevet betalt|købt|købte|handlet|handlede|du handlede|sendt|sendte|er sendt|blev sendt|overført|overførte|er overført|blev overført|brugt|brugte|du har brugt|opkrævet|er opkrævet|blev opkrævet|har opkrævet|klaret|er klaret|debiteret|er debiteret|afregnet|er afregnet|tanket|du tankede|er gået ud af din konto|har forladt din konto
fi: maksoit|olet maksanut|on veloitettu|veloitettu|nostettu|lahetit|veloitimme|olet käyttänyt|olet ostanut|olet nostanut|olet siirtänyt|veloitettiin|olemme veloittaneet|veloitti|on veloittanut|maksettu|on maksettu|maksettiin|maksoimme|ostit|käytit|siirsit|siirretty|on siirretty|siirrettiin|lähetit|olet lähettänyt|lähetetty|on lähetetty|lähetettiin|nostit|on nostettu|nostettiin|otettu|otettiin|on otettu|otettiin tililtä|otettiin tililtäsi|peritty|on peritty|perittiin|perimme|vähennetty|on vähennetty|vähennettiin|lähti tililtä|lähti tililtäsi|lähtenyt tililtäsi|hoidettu|on hoidettu|hoitui|hoitui automaattisesti|hoitui tililtäsi|laskutettu|on laskutettu|laskutettiin|tankkasit|olet tankannut|on mennyt tililtäsi|meni tililtäsi
et: maksid|debiteeriti|voeti valja|tasusid|debiteeritud|kulutasid|kulutasite|ostsid|ostsite|oled kulutanud|maksite|sa maksid|te maksite|võtsid välja|võtsite välja|saatsid|saatsite|kandsid üle|kandsite üle|makstud|makstud on|tasutud|tasusite|on makstud|on tasutud|sa ostsid|debiteerisime|maha arvatud|arvestati maha|arvestasime maha|arvestatud maha|maha arvestatud|võeti maha|võtsime maha|on maha võetud|võttis kontolt|võttis teie kontolt|võttis sinu kontolt|võeti kontolt|võeti teie kontolt|läks kontolt|läks välja|läks kontolt välja|väljus kontolt|kanti välja|kanti kontolt|kandsid|kandsite|saadetud|saadetud on|kantud üle|üle kantud|võtsid automaadist|võtsite automaadist|võeti välja|on välja võetud|kulus|kulutatud|kasutasid kaarti|kasutasite kaarti|broneeriti ja võeti|tankisid|tankisite|tagasi makstud laen|debiteeris|võttis teie kaardilt|võttis sinu kaardilt|arvestas maha|arvas maha|võttis teie arvelt|võttis sinu arvelt
lv: samaksaji|debetets|iznemts|noskaitits|jus samaksajat|jūs iztērējāt|iztērējāt|tu iztērēji|iztērēji|nopirkāt|jūs nopirkāt|samaksājāt|jūs izņēmāt|izņēmāt|izņēmi|jūs nosūtījāt|nosūtījāt|nosūtīji|pārskaitījāt|pārskaitīji|jūs samaksājāt|ieturēta|ieturēts|ieturēti|ieturētas|samaksāts|samaksāta|samaksāti|samaksāji|apmaksāts|apmaksāta|apmaksāti|apmaksājāt|norakstīts|norakstīta|norakstīti|norakstījām|tika norakstīts|noņemts|noņemta|noņemti|noņēmām|ieturējām|debetēts|debetējām|izņemts|izņemta|izņemti|izņemta skaidra nauda|iztērēts|iztērēti|nosūtīts|nosūtīta|nosūtīti|pārskaitīts|pārskaitīti|pārskaitīta|aizskaitīts|aizgāja|nopirki|iegādājāties|iekasēts|iekasēta|iekasējām|samaksa veikta|maksājums veikts|izmantojāt karti|izmantota karte|uzpildījāt degvielu|atmaksājāt kredītu|ieturēja|noņēma|norakstīja|iekasēja|debetēja
lt: sumokejai|sumokejote|nurasyta|nuskaiciuota|isgryninta|debetuota|išleidote|išleidai|nusipirkote|pirkote|apsipirkote|jūs išleidote|apmokėjote|išgryninote|išsiėmėte|pervedei|išsiuntei|atsiskaityta|atsiskaitėte|atsiskaitei|atsiskaičiau|atsiskaitėt|sumokėta|sumokėjote|sumokėjai|sumokėtas|apmokėta|apmokėjai|apmokėtas|apmokėtos|nuskaityta|nuskaitėme|nuskaitytas|nuskaityti|nuskaičiuota|nuskaičiavome|nuskaičiuotas|išskaičiuota|išskaičiuotas|išskaičiavome|nurašyta|nurašėme|nurašytas|debetavome|pervedėte|pervesta|pervestas|pervesti|išsiuntėte|išsiųsta|išsiųstas|išėmėte|išėmei|išimta|išsigryninote|išgryninta|išleista|pirkai|nupirkta|panaudojote kortelę|panaudota kortelė|išėjo iš sąskaitos|paėmėte|nuimta|nuėmėme|grąžinote paskolą|pildėte degalus|persiuntėte|nuskaičiavo|nurašė|nuėmė|išskaičiavo|nuskaitė|debetavo
pl: zaplaciles|zaplacilas|wydales|wydalas|wyplaciles|pobralismy|potracono|odjeto|kupiles|wydano|wydal|wydala|przelałeś|przelałaś|zapłaciłeś|zapłaciłaś|kupiłaś|zrobiłeś zakupy|zrobiłaś zakupy|wypłaciłaś|zapłacono|zapłacił Pan|zapłaciła Pani|zapłacone|zapłacona|zapłacony|pobrano|pobraliśmy|pobrana|pobrane|pobrany|potrącono|potrąciliśmy|potrącona|potrącony|potrącone|ściągnięto|ściągnęliśmy|ściągnięta|ściągnięty|ściągnięte|obciążono|obciążyliśmy|obciążona|obciążony|wydałeś|wydałaś|wydane|wykonaliśmy przelew|wykonaliśmy płatność|wykonaliśmy Twój przelew|przelano|przelaliśmy|przekazano|przekazałeś|przekazałaś|wysłano|wysłałeś|wysłałaś|wysłaliśmy przelew|przelew wysłany|przelew wyszedł|przelew wykonany|wypłacono|wypłaciłeś|podjęto|wyszło z konta|wyszedł z konta|zeszło z konta|poszło z konta|poszedł przelew|poszło do|opłacono|opłacona|opłacony|opłacone|opłaciłeś|opłaciłaś|opłaciliśmy|uregulowano|uregulowana|uregulowany|uregulowane|spłacono|spłacona|spłacony|spłacone|spłaciłeś|spłaciłaś|kupiłeś|kupiono|zatankowałeś|zatankowałaś|odpisano|odpisaliśmy|zlecono przelew|pani zapłaciła|pan zapłacił|pani wydała|pan wydał|pani dokonała płatności|pan dokonał płatności|państwo zapłacili|państwo wydali|pobrał|pobrała|pobrało|pobrali|ściągnął|ściągnęła|ściągnęło|potrącił|potrąciła|potrąciło|obciążył|obciążyła|obciążyło
cs: zaplatili jste|zaplatil jsi|odeslali jste|strhli jsme|strzeno|odepsano|vybrali jste|odecteno|utratili jste|utratil jste|utratila jste|utratil jsi|utratila jsi|nakoupili jste|nakoupil jste|nakoupila jste|nakoupil jsi|platili jste|vybral jsi|vybrala jsi|poslali jste|poslal jsi|poslala jsi|převedli jste|zaplacených|uhrazených|bylo zaplaceno|bylo uhrazeno|stržených|vybraných|odeslaných|bylo strženo|bylo vybráno|bylo odesláno|odešla platba|odešla částka|odešlo|uhrazena|uhrazeno|uhrazen|byla uhrazena|byl uhrazen|uhrazena z účtu|zaplaceno|zaplatil jste|zaplatila jste|zaplatila jsi|zaplacena|zaplacen|zaplaceny|platil jste|platila jste|utraceno|strhla se|strhlo se|stržena|stržen|strženo|strženy|stáhli jsme|staženo|stažena|odečteno|odečtena|odečetli jsme|odepsáno|odepsána|odepsali jsme|odešla|odešel|odeslal jste|odeslala jste|odeslal jsi|odeslala jsi|odeslali jsme|odesláno|odeslána|odeslaná platba|poslal jste|poslala jste|převedeno|převedl jste|převedla jste|vybral jste|vybrala jste|vybráno|uhrazeny|uhradil jste|uhradila jste|uhradili jste|inkasováno|inkasována|inkasovali jsme|naúčtováno|naúčtovali jsme|naúčtována|účtovali jsme|zatížena|zatížen|zatíženo|zatížili jsme|koupil jste|koupila jste|natankoval jste|natankovala jste|splaceno|splacena|splacen|peníze už má|už má na účtu|peníze už dorazily|strhl|strhla|strhlo|strhli|odečetl|odečetla|odečetlo|inkasoval|inkasovala|naúčtoval|naúčtovala|naúčtovalo|naúčtovali
sk: zaplatili ste|zaplatil si|odoslali ste|stiahli sme|strhnute|odpisane|vybrali ste|odpocitane|minuli ste|minul si|minula si|utratili ste|nakúpili ste|nakúpil si|nakúpila si|kúpili ste|zaplatila si|vybral si|vybrala si|poslal si|poslala si|previedli ste|zaplatených|zaplatená|uhradených|bolo zaplatených|bolo zaplatené|bolo uhradených|stiahnutých|strhnutých|vybratých|poslaných|odoslaných|bolo stiahnutých|bolo strhnutých|bolo vybratých|odišla platba|odišla suma|odišlo|uhradená|uhradené|uhradený|uhradená z účtu|uhradené z účtu|bola uhradená|bol uhradený|zaplatené|zaplatený|platili ste|stiahol|stiahla|stiahnuté|stiahnutá|si stiahol|si stiahla|strhli sme|strhnuté|strhnutá|strhnutý|odpočítaná|odpočítané|odpočítaný|odpočítali sme|odpísané|odpísaná|odpísali sme|odišla|odišiel|odoslal si|odoslali sme|odoslané|odoslaná|odoslaná platba|poslali ste|prevedené|ste si vzali|si vzali|vybrané|uhradili ste|inkasované|inkasovaná|inkasovali sme|zaúčtovali sme poplatok|účtovali sme|zaťažená|zaťažený|zaťažené|zaťažili sme|na ťarchu|natankovali ste|splatené|splatená|splatený|peniaze už má|už má na účte|ste zaplatili|práve ste zaplatili|strhol|strhla|strhlo|strhli|stiahol z|stiahla z|stiahlo z|naúčtoval|naúčtovala|naúčtovalo|naúčtovali|zúčtoval|zúčtovala|inkasoval|inkasovala
sl: placali ste|placal si|odtegnili|dvignili|bremenili smo|poslali ste|porabili ste|zapravili ste|kupili ste|porabil si|porabila si|opravili ste nakup|dvignili ste|nakazali ste|plačala si|plačan račun|plačana položnica|plačani računi|plačano|plačali ste|plačal si|plačana|plačan|poravnano|poravnana|poravnan|poravnali ste|zaračunano|zaračunali smo|zaračunana|zaračunan|obremenjen|obremenjena|obremenili smo|bremenjen|bremenjena|trgali smo|odtegnili smo|odtegnjeno|odšteli smo|odšteto|nakazal si|nakazala si|nakazano|poslal si|poslala si|poslano|prenesli ste|preneseno|dvignil si|dvignila si|dvignjeno|porabljeno|kupil si|kupila si|kupljeno|natočili ste|odplačano|odplačan|odplačali ste|znižan za|odlilo se je|zaračunal|zaračunala|zaračunalo|zaračunali|bremenil|bremenila|bremenilo|odtegnil|odtegnila|trgal|trgala|trgalo
hr: platili ste|platio si|skinuto|podignuto|naplaceno|poslali ste|terecen|terecena|umanjen|si poslao|si poslala|poslao si|poslala si|platio si|platila si|poslao novac|uputio si|potrošili ste|potrošio si|potrošila si|kupili ste|kupio si|kupila si|obavili ste kupnju|uplatili ste|prebacili ste|plaćen račun|plaćeni računi|plaćen|plaćena|plaćeni|plaćena faktura|plaćeno|naplaćeno|naplatili smo|naplatio|naplatila|naplaćen|naplaćena|je naplatio|je naplatila|naplaćeno sa|terećeno|terećen|terećena|teretili smo|zadužen|zadužena|zaduženo|zadužili smo|skinuli smo|skinuta|skinut|skinuta je|podigli ste|podigao si|podigla si|podignut|podignuta|isplaćeno|poslano|poslato|novac poslan|novac poslat|poslan je novac|prebačeno|prebacio si|prebacila si|prebačen|prebačena|prenijeto|prenijeli ste|preneto|preneli ste|preneseno|uplatio si|uplatila si|potrošeno|kupljeno|kupljena|kupljen|povučeno|povukli smo|odbijeno sa računa|podmiren|podmirena|podmireno|izmiren|izmirena|izmireno|izmirili ste|podmirili ste|namiren|namirena|namireno|otplaćen|otplaćena|otplaćeno|otplatili ste|natočili ste|račun plaćen|obračunali smo naknadu|realizovali ste kupovinu|podmiren račun|račun podmiren|naplatili smo s vašeg računa|s vašeg računa naplatili smo|porez uplaćen|uplaćen porez|porez na nepokretnosti uplaćen|rata uplaćena|uplaćena rata|kazna uplaćena|uplaćeni doprinosi|doprinosi uplaćeni|odbijeno s računa|odbijeno s vašeg računa|odbijeno s kartice|odbijeno sa kartice
bs: platili ste|skinuto|podignuto|naplaceno|poslali ste|zaduzen|zaduzena|si poslao|si poslala|poslao si|poslala si|platio si|platila si|poslao novac|uputio si|potrošili ste|potrošio si|potrošila si|kupili ste|uplatili ste|prebacili ste|plaćen račun|plaćeni računi|plaćen|plaćena|plaćeni|plaćena faktura|plaćeno|naplaćeno|naplatili smo|naplatio|naplatila|naplaćen|naplaćena|je naplatio|je naplatila|naplaćeno sa|terećeno|terećen|terećena|teretili smo|zadužen|zadužena|zaduženo|zadužili smo|skinuli smo|skinuta|skinut|skinuta je|podigli ste|podigao si|podigla si|podignut|podignuta|isplaćeno|poslano|poslato|novac poslan|novac poslat|poslan je novac|prebačeno|prebacio si|prebacila si|prebačen|prebačena|prenijeto|prenijeli ste|preneto|preneli ste|preneseno|uplatio si|uplatila si|potrošeno|kupio si|kupila si|kupljeno|kupljena|kupljen|povučeno|povukli smo|odbijeno sa računa|podmiren|podmirena|podmireno|izmiren|izmirena|izmireno|izmirili ste|podmirili ste|namiren|namirena|namireno|otplaćen|otplaćena|otplaćeno|otplatili ste|natočili ste|račun plaćen|obračunali smo naknadu|realizovali ste kupovinu|trajnim nalogom preneto|trajnim nalogom prenijeto|skinuta je sa računa|prebačeno je|porez uplaćen|uplaćen porez|porez na nepokretnosti uplaćen|rata uplaćena|uplaćena rata|kazna uplaćena|uplaćeni doprinosi|doprinosi uplaćeni|odbijeno s računa|odbijeno s vašeg računa|odbijeno s kartice|odbijeno sa kartice
cnr: platili ste|skinuto|podignuto|naplaceno|poslali ste|zaduzen|si poslao|si poslala|poslao si|poslala si|platio si|platila si|poslao novac|uputio si|potrošili ste|kupili ste|uplatili ste|plaćen račun|plaćeni računi|plaćen|plaćena|plaćeni|plaćena faktura|plaćeno|naplaćeno|naplatili smo|naplatio|naplatila|naplaćen|naplaćena|je naplatio|je naplatila|naplaćeno sa|terećeno|terećen|terećena|teretili smo|zadužen|zadužena|zaduženo|zadužili smo|skinuli smo|skinuta|skinut|skinuta je|podigli ste|podigao si|podigla si|podignut|podignuta|isplaćeno|poslano|poslato|novac poslan|novac poslat|poslan je novac|prebacili ste|prebačeno|prebacio si|prebacila si|prebačen|prebačena|prenijeto|prenijeli ste|preneto|preneli ste|preneseno|uplatio si|uplatila si|potrošio si|potrošila si|potrošeno|kupio si|kupila si|kupljeno|kupljena|kupljen|povučeno|povukli smo|odbijeno sa računa|podmiren|podmirena|podmireno|izmiren|izmirena|izmireno|izmirili ste|podmirili ste|namiren|namirena|namireno|otplaćen|otplaćena|otplaćeno|otplatili ste|natočili ste|račun plaćen|obračunali smo naknadu|realizovali ste kupovinu|trajnim nalogom preneto|trajnim nalogom prenijeto|skinuta je sa računa|prebačeno je|porez uplaćen|uplaćen porez|porez na nepokretnosti uplaćen|rata uplaćena|uplaćena rata|kazna uplaćena|uplaćeni doprinosi|doprinosi uplaćeni|odbijeno s računa|odbijeno s vašeg računa|odbijeno s kartice|odbijeno sa kartice
sr: platili ste|skinuto|podignuto|naplaceno|poslali ste|zaduzen|zaduzena|скинуто|подигнуто|наплаћено|задужен|si poslao|si poslala|poslao si|poslala si|platio si|platila si|poslao novac|uputio si|потрошили сте|potrošili ste|потрошио си|потрошила си|купили сте|kupili ste|подигли сте|уплатили сте|uplatili ste|пребацили сте|prebacili ste|plaćen račun|plaćeni računi|plaćen|plaćena|plaćeni|плаћен рачун|плаћени рачуни|плаћен|плаћена|плаћени|plaćeno|плаћено|платили сте|платио си|платила си|naplaćeno|naplatili smo|наплатили смо|naplatio|наплатио|naplatila|наплатила|naplaćen|наплаћен|naplaćena|наплаћена|je naplatio|је наплатио|je naplatila|је наплатила|naplaćeno sa|наплаћено са|terećeno|терећено|terećen|терећен|terećena|терећена|teretili smo|теретили смо|zadužen|zadužena|задужена|zaduženo|задужено|zadužili smo|задужили смо|skinuli smo|скинули смо|skinuta|скинута|skinut|скинут|skinuta je|скинута је|podigli ste|podigao si|подигао си|podigla si|подигла си|podignut|подигнут|podignuta|подигнута|isplaćeno|исплаћено|послали сте|послао си|послала си|poslano|послано|poslato|послато|novac poslan|новац послан|novac poslat|новац послат|poslan je novac|послан је новац|prebačeno|пребачено|prebacio si|пребацио си|prebacila si|пребацила си|prebačen|пребачен|prebačena|пребачена|prenijeto|пренијето|prenijeli ste|пренијели сте|preneto|пренето|preneli ste|пренели сте|preneseno|пренесено|uplatio si|уплатио си|uplatila si|уплатила си|potrošio si|potrošila si|potrošeno|потрошено|kupio si|купио си|kupila si|купила си|kupljeno|купљено|kupljena|купљена|kupljen|купљен|povučeno|повучено|povukli smo|повукли смо|odbijeno sa računa|одбијено са рачуна|podmiren|подмирен|podmirena|подмирена|podmireno|подмирено|izmiren|измирен|izmirena|измирена|izmireno|измирено|izmirili ste|измирили сте|podmirili ste|подмирили сте|namiren|намирен|namirena|намирена|namireno|намирено|otplaćen|отплаћен|otplaćena|отплаћена|otplaćeno|отплаћено|otplatili ste|отплатили сте|natočili ste|наточили сте|račun plaćen|рачун плаћен|obračunali smo naknadu|обрачунали смо накнаду|realizovali ste kupovinu|реализовали сте куповину|trajnim nalogom preneto|трајним налогом пренето|trajnim nalogom prenijeto|трајним налогом пренијето|skinuta je sa računa|скинута је са рачуна|prebačeno je|пребачено је|porez uplaćen|порез уплаћен|uplaćen porez|уплаћен порез|porez na nepokretnosti uplaćen|порез на непокретности уплаћен|rata uplaćena|рата уплаћена|uplaćena rata|уплаћена рата|kazna uplaćena|казна уплаћена|uplaćeni doprinosi|уплаћени доприноси|doprinosi uplaćeni|доприноси уплаћени|odbijeno s računa|одбијено с рачуна|odbijeno s vašeg računa|одбијено с вашег рачуна|odbijeno s kartice|одбијено с картице|odbijeno sa kartice|одбијено са картице
mk: плативте|исплатено|задолжена|повлечени|наплатено|plativte|zadolzena|потрошивте|потроши|купивте|подигнавте|префрливте|платена сметка|платени сметки|platena smetka|платено|plateno|платена|platena|платен|platen|платени|plateni|плати|plati|naplateno|наплатена|naplatena|наплатени|naplateni|наплативме|naplativme|наплати|naplati|подмирена|podmirena|подмирено|podmireno|подмирен|podmiren|измирена|izmirena|измирено|izmireno|задолжено|zadolzeno|задолжен|zadolzen|задолживме|zadolzivme|симнато|simnato|симната|simnata|симнат|simnat|симнати|simnati|симнавме|simnavme|повлечено|povleceno|повлечена|povlecena|podignavte|подигнато|podignato|подигнати|podignati|isplateno|испративте|isprativte|испрати|isprati|испратено|isprateno|испратени|isprateni|prefrlivte|префрлено|prefrleno|префрлени|prefrleni|префрлена|prefrlena|пренесено|preneseno|уплативте|uplativte|potrosivte|потрошено|potroseno|kupivte|купено|kupeno|искористена|iskoristena|искористивте|iskoristivte|одземено|odzemeno|одземавме|odzemavme|вративте кредит|vrativte kredit|точевте гориво|tocevte gorivo
bg: платихте|изтеглихте|задължена|удържана|удържани|таксувана|платихте с|zadalzhena|platihte|похарчихте|похарчи|купихте|пазарувахте|направихте покупка|преведохте|наредихте превод|платено|plateno|платена|platena|платен|platen|платени|plateni|плати|plati|погасено|pogaseno|погасена|pogasena|погасен|pogasen|погасихте|pogasihte|таксувахме|taksuvahme|удържахме|udarzhahme|удържано|udarzhano|udarzhana|удържан|udarzhan|udarzhani|удържахме от|udarzhahme ot|събрахме|sabrahme|събрана|sabrana|събрано|sabrano|събран|sabran|izteglihte|изтеглено|iztegleno|изтеглени|iztegleni|изтеглихме|izteglihme|теглихте|teglihte|изпратихте|izpratihte|изпрати|izprati|изпратено|izprateno|изпратени|izprateni|prevedohte|преведено|prevedeno|преведени|prevedeni|наредихте|naredihte|нареден превод|nareden prevod|дебитирахме|debitirahme|дебитирана|debitirana|дебитиран|debitiran|дебитирано|debitirano|задължен|zadalzhen|задължихме|zadalzhihme|poharchihte|похарчено|poharcheno|харчихте|harchihte|kupihte|закупихте|zakupihte|използвахте картата|izpolzvahte kartata|използвахте картата си|izpolzvahte kartata si|pazaruvahte|заредихте гориво|zaredihte gorivo|олекна с|olekna s|намаля с|namalya s|внесена такса|vnesena taksa|удържа от|udarzha ot|таксува картата|taksuva kartata|таксува ви|taksuva vi|изтегли от сметката|iztegli ot smetkata|изтегли от картата|iztegli ot kartata|изтегли от вашата|iztegli ot vashata|удържа|udarzha
sq: ju paguat|keni paguar|u debitua|u terhoq|ju derguat|u zbrit|keni shpenzuar|ke shpenzuar|shpenzuat|keni blerë|ke blerë|bletë|ke paguar|keni tërhequr|ke tërhequr|tërhoqët|keni dërguar|ke dërguar|keni transferuar|transferuat|paguar|u pagua|u paguan|është paguar|paguat|pagove|shlyer|u shlye|u shlyen|është shlyer|keni shlyer|debituar|u debituan|është debituar|kemi debituar|ngarkuar|u ngarkua|është ngarkuar|mbajtur|u mbajt|u mbajtën|kemi mbajtur|zbritur|u zbritën|arkëtuar|u arkëtua|arkëtuam|tërhequr|u tërhoq|u tërhoqën|dërguar|u dërgua|u dërguan|dërguat|dërgove|transferuar|u transferua|u transferuan|ke transferuar|shpenzuar|u shpenzua|u shpenzuan|blerë|bleve|e përdorët kartën|keni përdorur kartën|u përdor karta|shpenzim me kartelë|shpenzim me kartë|pagesa u krye|pagesa me qr u krye|u tarifua|tërhoqi|debitoi|arkëtoi|ngarkoi|tarifoi|mbajti nga
el: πληρωσατε|πληρωσες|χρεωθηκε|χρεωθηκαν|στειλατε|εστειλες|αφαιρεθηκε|ξοδεψατε|εγινε χρεωση|ξόδεψες|αγοράσατε|αγόρασες|κάνατε αγορά|έκανες αγορά|κάνατε μια αγορά|κάνατε ανάληψη|έκανες ανάληψη|μετέφερες|πληρώθηκε|πληρώθηκαν|πληρώσατε|πλήρωσες|έχετε πληρώσει|εξοφλήθηκε|εξοφλήθηκαν|εξοφλήσατε|χρεώθηκε|χρεώθηκαν|χρεωθήκατε|χρεώσαμε|έχει χρεωθεί|εισπράχθηκε|εισπράχθηκαν|παρακρατήθηκε|παρακρατήθηκαν|παρακρατήσαμε|αφαιρέθηκε|αφαιρέθηκαν|αφαιρέσαμε|κρατήθηκε|απεστάλη|απεστάλησαν|στάλθηκε σε|στείλατε|έστειλες|έχετε στείλει|μεταφέρατε|μεταφέρθηκε από|μεταφέρθηκαν από|έφυγαν από|αναλήφθηκαν|αναλήφθηκε|σηκώσατε|ξοδέψατε|ξοδεύτηκαν|δαπανήσατε|πραγματοποιήσατε αγορά|καταβλήθηκε|καταβλήθηκαν|καταβάλατε|χρησιμοποιήθηκε για|χρησιμοποιηθηκε|η κάρτα σας χρησιμοποιήθηκε|χρέωσε|χρέωσαν|παρακράτησε|αφαίρεσε|τράβηξε
hu: fizettel|fizetett|levontuk|elkoltottel|leemeltuk|felvettel|utaltal|kifizettel|terheltuk|terheltunk|elküldtél|elküldött ön|átutaltál|átutalt ön|utaltál|küldtél|költöttél|ön költött|ön elköltött|vásároltál|ön vásárolt|vettél|ön fizetett|ön kifizetett|kivettél|ön felvett|ön küldött|ön átutalt|fizettél|kifizetett|kifizetted|kifizettük|kifizetve|kiegyenlítve|kiegyenlítettük|kiegyenlítetted|rendezve|befizetve|levontunk|levonva|levonásra került|levonták|megterheltük|megterhelve|megterhelésre került|terheltük|terheltünk|terhelve|beszedtük|beszedtünk|beszedve|elküldött|elküldted|elküldtük|elküldve|elutaltuk|elutalt|elutaltad|elutalva|átutaltad|átutaltuk|átutalva|kivett|felvett|felvettél|felvéve|elköltött|elköltöttél|költött|vásárolt|törlesztve|törlesztettük|átutalását végrehajtottuk|átutalásodat végrehajtottuk|végrehajtottuk átutalását|átutalását teljesítettük|teljesítettük átutalását|elhagyta a számlád|elhagyta a számláját|felszámítottunk|felszámoltunk|felszámítva|kiment a számládról|levont|levonta|megterhelte|terhelte meg|beszedte|beszedett|leemelte
ru: списали|вы оплатили|вы потратили|вы сняли|удержано|удержана|вы заплатили|потрачено|списано|snyato|vy oplatili|vy pereveli|уменьшен на|деньги отправились|отправились|вы перевели|перевели|вы отправили|вы перечислили|вы успешно отправили|вы успешно перевели|вы купили|вы совершили покупку|ты потратил|ты потратила|вы сделали перевод|оплачен|oplachen|оплачена|oplachena|оплачены|oplacheny|оплатили|oplatili|оплатил|oplatil|оплатила|oplatila|vy zaplatili|заплатили|zaplatili|заплачено|zaplacheno|уплачено|uplacheno|уплачен|uplachen|уплачена|uplachena|вы уплатили|vy uplatili|счет оплачен|schet oplachen|счет за свет оплачен|schet za svet oplachen|штраф оплачен|shtraf oplachen|налог уплачен|nalog uplachen|вы рассчитались|vy rasschitalis|расплатились|rasplatilis|вы расплатились|vy rasplatilis|vy potratili|потратили|potratili|pereveli|vy otpravili|отправили|otpravili|отправлена|otpravlena|отправлены|otpravleny|переведен|pereveden|переведена|perevedena|переведены|perevedeny|перечислено|perechisleno|перечислен|perechislen|перечислена|perechislena|перечислены|perechisleny|vy perechislili|деньги ушли|dengi ushli|ушли|ushli|ушло|ushlo|ушел|ushel|деньги отправлены|dengi otpravleny|списана|spisana|списаны|spisany|списан|spisan|spisali|мы списали|my spisali|с вас списали|s vas spisali|вычтено|vychteno|вычли|vychli|мы удержали|my uderzhali|удержали|uderzhali|удержан|uderzhan|удержаны|uderzhany|сняли|snyali|sniali|vy snyali|vy sniali|снята|snyata|sniata|сняты|snyaty|sniaty|выдано|vydano|выданы наличные|vydany nalichnye|вы взяли в банкомате|vy vzyali v bankomate|vy vziali v bankomate|дебетовано|debetovano|дебетован|debetovan|дебетована|debetovana|дебетовали|debetovali|направлено в счет погашения|napravleno v schet pogasheniya|napravleno v schet pogasheniia|направлено на погашение|napravleno na pogashenie|направлен в погашение|napravlen v pogashenie|направили в погашение|napravili v pogashenie|внесен платеж по кредиту|vnesen platezh po kreditu|внесено в погашение|vneseno v pogashenie|погашено|pogasheno|погашен|pogashen|погашена|pogashena|вы погасили|vy pogasili|погасили|pogasili|взнос закрыт|vznos zakryt|взнос за месяц закрыт|vznos za mesyac zakryt|vznos za mesiats zakryt|вы внесли платеж|vy vnesli platezh|купили|kupili|vy kupili|приобрели|priobreli|вы приобрели|vy priobreli|заправились|zapravilis|вы заправились|vy zapravilis|положили на телефон|polozhili na telefon|на телефон положили|na telefon polozhili|положили на номер|polozhili na nomer|списал|spisal|списала|spisala|списало|spisalo|снял|snyal|snial|сняла|snyala|sniala|сняло|snyalo|snialo|удержал|uderzhal|удержала|uderzhala|удержало|uderzhalo
uk: ви сплатили|ви переказали|ви зняли|списано|утримано|ви надіслали|ви відправили|ви оплатили|ви заплатили|ви витратили|витратили|витрачено|ви купили|ви придбали|сплачений|splachenyy|сплачена|splachena|сплачені|splacheni|оплачений|oplachenyy|оплачена|oplachena|оплачені|oplacheni|vy splatyly|сплатили|splatyly|оплатили|oplatyly|заплатили|zaplatyly|заплачено|zaplacheno|ви розрахувалися|vy rozrakhuvalysya|розрахувалися|rozrakhuvalysya|vy vytratyly|переказали|perekazaly|переказаний|perekazanyy|переказана|perekazana|перераховано|pererakhovano|перерахований|pererakhovanyy|перерахували|pererakhuvaly|ви перерахували|vy pererakhuvaly|надіслали|nadislaly|надіслано|nadislano|надісланий|nadislanyy|відправили|vidpravyly|відправлений|vidpravlenyy|відправлена|vidpravlena|гроші пішли|hroshi pishly|пішли|pishly|пішло|pishlo|пішов|pishov|списали|spysaly|списаний|spysanyy|списана|spysana|списані|spysani|ми списали|my spysaly|утримали|utrymaly|утриманий|utrymanyy|утримана|utrymana|відраховано|vidrakhovano|знята|znyata|зняли|znyaly|видано|vydano|дебетовано|debetovano|дебетований|debetovanyy|дебетовано на користь|debetovano na koryst|погашено|pohasheno|погашений|pohashenyy|погашена|pohashena|погасили|pohasyly|ви погасили|vy pohasyly|внесок погашено|vnesok pohasheno|черговий внесок погашено|cherhovyy vnesok pohasheno|купили|kupyly|придбали|prydbaly|заправилися|zapravylysya|поклали на телефон|poklaly na telefon|надіслано на погашення|nadislano na pohashennya|списав|spysav|списала|spysala|списало|spysalo|зняв|znyav|зняла|znyala|зняло|znyalo|утримав|utrymav|утримала|utrymala|утримало|utrymalo
kk: төледіңіз|есептен шығарылды|алынды|аудардыңыз|шешілді|жұмсадыңыз|сіз жұмсадыңыз|сатып алдыңыз|сіз төледіңіз|сіз аудардыңыз|жібердіңіз|шешіп алдыңыз|толединиз|төленді|толенди|төлем жасадыңыз|толем жасадыныз|төлем жасалды|толем жасалды|төлем өтті|толем отти|төлем сәтті өтті|толем сатти отти|төлем орындалды|толем орындалды|шегерілді|шегерилди|есептен шыгарылды|шығарылды|шыгарылды|ұсталды|усталды|ұсталынды|усталынды|дебеттелді|дебеттелди|аудардыныз|аударым жасадыңыз|аударым жасадыныз|аударым жіберілді|аударым жиберилди|аударым жасалды|аударымыңыз орындалды|аударымыныз орындалды|аударымыңыз сәтті орындалды|аударымыныз сатти орындалды|аударымыңыз жіберілді|аударымыныз жиберилди|аударымыңыз өтті|аударымыныз отти|ақша жіберілді|акша жиберилди|ақша аударылды|акша аударылды|жибердиниз|сатып алдыныз|жанармай алдыңыз|жанармай алдыныз|жумсадыныз|жұмсалды|жумсалды|шотыңыздан шегерілді|шотыныздан шегерилди|картадан шегерілді|картадан шегерилди|картаңыздан шегерілді|картаныздан шегерилди|шотыңыздан ұсталды|шотыныздан усталды|картаңыздан алынды|картаныздан алынды|шотыңыздан алынды|шотыныздан алынды|қолма-қол ақша алдыңыз|колма-кол акша алдыныз|ақша шешіп алдыңыз|акша шешип алдыныз|қолма-қол ақша берілді|колма-кол акша берилди|пайдасына аударылды|ақшаңыз жетті|акшаныз жетти|ақша жетті|акша жетти|ұстады|устады|ұстап қалды|устап калды|шешіп алды|шешип алды|есептен шығарды|есептен шыгарды|шотыңыздан шығарды|шотыныздан шыгарды
ky: төлөдүңүз|кармалды|алынды|котордуңуз|сарптадыңыз|сиз сарптадыңыз|сатып алдыңыз|сиз төлөдүңүз|жөнөттүңүз|чечип алдыңыз|толодунуз|төлөндү|толонду|төлөм жасадыңыз|толом жасадыныз|төлөм жүргүзүлдү|толом жургузулду|төлөм өттү|толом отту|чегерилди|эсептен чегерилди|чыгарылды|дебеттелди|котордунуз|которулду|которуу жасадыңыз|которуу жасадыныз|которууңуз аткарылды|которуунуз аткарылды|которууңуз ийгиликтүү аткарылды|которуунуз ийгиликтуу аткарылды|жоноттунуз|жөнөтүлдү|жонотулду|акча жөнөтүлдү|акча жонотулду|акча которулду|сатып алдыныз|эсептешүү жүргүзүлдү|эсептешуу жургузулду|сарптадыныз|жумшадыңыз|жумшадыныз|эсебиңизден кармалды|эсебинизден кармалды|эсебиңизден чегерилди|эсебинизден чегерилди|картаңыздан чегерилди|картаныздан чегерилди|картаңыздан алынды|картаныздан алынды|эсебиңизден алынды|эсебинизден алынды|эсебине которулду|эсебине өттү|эсебине отту|накталай алдыңыз|накталай алдыныз|автоматтык түрдө чыгарылды|автоматтык турдо чыгарылды|акчаңыз жетти|акчаныз жетти|акча жетти|кармап калды|чыгарып алды|эсептен чыгарды|эсебиңизден чыгарды|эсебинизден чыгарды
uz: to'ladingiz|yechildi|yechib olindi|ушлаб қолинди|тўладингиз|ечилди|o'tkazdingiz|yubordingiz|sarfladingiz|siz sarfladingiz|xarid qildingiz|siz to'ladingiz|pul o'tkazdingiz|yechib oldingiz|toladingiz|to'landi|tolandi|тўланди|to'lov qilindi|tolov qilindi|тўлов қилинди|to'lov amalga oshirildi|tolov amalga oshirildi|тўлов амалга оширилди|to'lov qildingiz|tolov qildingiz|тўлов қилдингиз|to'lov bajarildi|tolov bajarildi|тўлов бажарилди|sarflandi|сарфланди|сарфладингиз|ечиб олинди|hisobdan chiqarildi|ҳисобдан чиқарилди|hisobdan yechildi|ҳисобдан ечилди|kartangizdan yechildi|картангиздан ечилди|hisobingizdan yechildi|ҳисобингиздан ечилди|kartadan olindi|картадан олинди|kartangizdan olindi|картангиздан олинди|hisobingizdan olindi|ҳисобингиздан олинди|ushlab qolindi|ushlandi|ушланди|юбордингиз|yuborildi|юборилди|jo'natdingiz|jonatdingiz|жўнатдингиз|jo'natildi|jonatildi|жўнатилди|otkazdingiz|ўтказдингиз|o'tkazildi|otkazildi|ўтказилди|o'tkazma bajarildi|otkazma bajarildi|ўтказма бажарилди|o'tkazma amalga oshirildi|otkazma amalga oshirildi|ўтказма амалга оширилди|pul yuborildi|пул юборилди|pul o'tkazildi|pul otkazildi|пул ўтказилди|hisobiga tushirildi|ҳисобига туширилди|харид қилдингиз|sotib oldingiz|сотиб олдингиз|naqd pul oldingiz|нақд пул олдингиз|pul yechdingiz|пул ечдингиз|naqd pul yechdingiz|нақд пул ечдингиз|naqd yechildi|нақд ечилди|hisob-kitob amalga oshirildi|ҳисоб-китоб амалга оширилди|foydasiga o'tkazildi|foydasiga otkazildi|фойдасига ўтказилди|debetlandi|дебетланди|pulingiz yetib bordi|пулингиз етиб борди|pul yetib bordi|пул етиб борди|yechib oldi|ечиб олди|yechib olgan|ечиб олган|yechdi|ечди|ushlab qoldi|ушлаб қолди|ushlab qolgan|ушлаб қолган|hisobingizdan chiqardi|ҳисобингиздан чиқарди
az: odediniz|silindi|cixarildi|tutuldu|gonderdiniz|odenildi|hesabdan cixarilib|xərclədiniz|xərclədin|alış-veriş etdiniz|alış-veriş etdin|satın aldınız|satın aldın|ödədin|ödəniş etdiniz|ödəniş etdin|nağdlaşdırdınız|çıxardınız|göndərdin|köçürdünüz|köçürmə etdiniz|ödəniş edildi|ödəniş etmisiniz|ödəmisiniz|ödəniş aparıldı|xərcləmisiniz|göndərmisiniz|ödənildi|ödənilib|ödəniş edilib|ödədiniz|ödəniş icra olundu|ödəniş icra edildi|xərcləndi|xərclənib|silinib|çıxıldı|çıxılıb|çıxarıldı|çıxarılıb|tutulub|debet edildi|debet edilib|debet olundu|debetləşdirildi|göndərdiniz|göndərildi|göndərilib|köçürüldü|köçürülüb|keçirdiniz|köçürməniz icra olundu|köçürməniz icra edildi|köçürməniz uğurla icra olundu|köçürmə icra olundu|köçürmə uğurla icra olundu|köçürməniz tamamlandı|nağdlaşdırıldı|nağd çıxardınız|pul çıxardınız|alış etdiniz|hesablaşma aparıldı|hesablaşması aparıldı|hesabınızdan silindi|kartınızdan silindi|kartınızdan çıxıldı|kartdan çıxıldı|hesabınızdan çıxıldı|götürüldü|komissiya tutuldu|pul göndərildi|pul köçürüldü|avtomatik alındı|kartdan alındı|hesabdan alındı|kartınızdan alındı|hesabınızdan alındı|məxaric edildi|pulunuz çatdı|pul çatdı|tutdu|tutub|hesabınızdan çıxardı|kartınızdan çıxardı|debet etdi
tr: odediniz|gonderdiniz|harcadiniz|cektiniz|tahsil edildi|dusuldu|kesildi|cekilmistir|dusulmustur|odeme yaptiniz|odeme yapildi|alisveris yaptiniz|para gonderdiniz|satin aldiniz|harcadın|satın aldın|alışveriş yaptın|ödedin|ödeme yaptın|çektin|para çektiniz|para çektin|gönderdin|para gönderdiniz|para gönderdin|transfer ettiniz|transfer ettin|çekildi|çekilmiştir|tahsil edilmiştir|hesabınızdan kesildi|kartınızdan kesildi|hesabınızdan düşüldü|harcama yapıldı|harcama yapılmıştır|harcama yaptınız|harcama yaptın|harcama gerçekleşti|harcama gerçekleştirildi|harcama gerçekleştirilmiştir|harcama gerçekleştirdiniz|harcandı|harcadınız|alışveriş yapıldı|alışveriş yapılmıştır|alışveriş yaptınız|alışveriş gerçekleşti|alışveriş gerçekleştirildi|alışveriş gerçekleştirdiniz|alışverişiniz gerçekleşti|alışverişiniz gerçekleşmiştir|alışverişin gerçekleşti|alışveriş işlemi gerçekleşti|alışveriş işlemi gerçekleştirildi|ödendi|ödenmiştir|ödediniz|ödeme yapıldı|ödeme yapılmıştır|ödeme yaptınız|ödeme gerçekleşti|ödeme gerçekleştirildi|ödemeniz gerçekleşti|ödemeniz gerçekleşmiştir|ödemeniz gerçekleştirildi|ödemeniz yapıldı|ödemeniz yapılmıştır|ödemen gerçekleşti|ödemen yapıldı|tahsil ettik|tahsilat yapıldı|tahsilatı yapıldı|tahsilatı yapılmıştır|tahsilatı gerçekleşti|çektiniz|çekim yapıldı|para çekildi|nakit çekildi|çekim gerçekleşti|çekim işlemi gerçekleşti|kesilmiştir|kesinti yapıldı|kesinti yapılmıştır|düşüldü|düşülmüştür|borç kaydedildi|borç kaydedilmiştir|borç yazıldı|borçlandırıldı|borçlandırılmıştır|gönderdiniz|yolladın|yolladınız|havale yaptın|havale yaptınız|havale ettin|havale ettiniz|eft yaptın|eft yaptınız|fast yaptın|fast yaptınız|transfer yaptın|transfer yaptınız|aktardın|aktardınız|para aktardın|para aktardınız|para aktarıldı|paran aktarıldı|paran gönderildi|paranız gönderildi|para gönderildi|mahsup edildi|mahsup edilmiştir|hesabınızdan çıktı|hesabından çıktı|kartından çıktı|kartınızdan çıktı|bankkart'ından çıktı|çıkış yapıldı|çıkışı yapıldı|çıkışı gerçekleşti|hesabınızdan alındı|hesabından alındı|kartınızdan alındı|kartından alındı|hesabınızdan alınmıştır|kartınızdan alınmıştır|hesabınızdan çekildi|hesabından çekildi|kartınızdan çekildi|kartından çekildi|satın aldınız|satın alındı|satın alınmıştır|akaryakıt aldın|akaryakıt aldınız|yakıt aldın|yakıt aldınız|borcun kapandı|borcunuz kapandı|borcunuz kapatılmıştır|borcun ödendi|borcunuz ödendi|borcunuz tahsil edildi|provizyon alındı|provizyon alınmıştır|provizyonu alındı|transferin tamamlandı|transferiniz tamamlandı|transferin gerçekleşti|transferiniz gerçekleşti|transferiniz gerçekleşmiştir|havalen gerçekleşti|havaleniz gerçekleşti|havaleniz gerçekleşmiştir|eft'niz gerçekleşti|eft işleminiz gerçekleşti|eft işleminiz gerçekleşmiştir|fast işleminiz gerçekleşti|fast işleminiz gerçekleşmiştir|para transferin tamamlandı|para transferiniz tamamlandı|ödeme emriniz yerine getirildi|ödeme talimatınız yerine getirildi|ücretlendirildi|ödemeniz alınmıştır|ödemeniz alındı|ödemen alındı|çıktı|paran ulaştı|paranız ulaştı|paran yerine ulaştı|paranız yerine ulaştı|harcama yaptiniz|çekti|tahsil etti|kesinti yaptı|hesabınızdan kesti|kartınızdan kesti
mn: төлсөн|зарлагадлаа|хасагдлаа|zarlagadlaa|шилжүүллээ|та зарцууллаа|зарцуулсан|та худалдан авалт хийлээ|худалдан авалт хийлээ|та төллөө|та шилжүүллээ|шилжүүлсэн|бэлнээр авлаа|төллөө|төлөв|төлбөр төллөө|төлбөр хийлээ|зарцууллаа|зарцуулав|илгээлээ|илгээсэн|tulluu|tulsun|төлбөр төлөгдлөө|tulbur tulugdluu|төлөгдлөө|tulugdluu|төлөгдсөн|tulugdsun|худалдан авлаа|hudaldan avlaa|hudaldan avalt hiilee|худалдан авалт хийгдлээ|hudaldan avalt hiigdlee|зарцуулагдлаа|zartsuulagdlaa|zartsuullaa|zartsuulsan|hasagdlaa|хасагдсан|hasagdsan|хасаглаа|hasaglaa|суутгагдлаа|suutgagdlaa|суутгасан|suutgasan|суутгалаа|suutgalaa|татагдлаа|tatagdlaa|татагдсан|tatagdsan|гарлаа|garlaa|зарлага гарлаа|zarlaga garlaa|зарлагадсан|zarlagadsan|shiljuullee|shiljuulsen|шилжүүлэг хийгдлээ|shiljuuleg hiigdlee|шилжүүлэг хийлээ|shiljuuleg hiilee|шилжүүлэг амжилттай хийгдлээ|shiljuuleg amjilttai hiigdlee|илгээгдлээ|ilgeegdlee|ilgeelee|ilgeesen|мөнгө илгээгдлээ|mungu ilgeegdlee|мөнгө шилжүүллээ|mungu shiljuullee|явууллаа|yavuullaa|бэлэн мөнгө авлаа|belen mungu avlaa|мөнгө авлаа|mungu avlaa|тооцоо хийгдсэн|tootsoo hiigdsen|тооцоо хийгдлээ|tootsoo hiigdlee|дебетлэгдлээ|debetlegdlee|картаар хийгдсэн|kartaar hiigdsen|картаар хийгдлээ|kartaar hiigdlee|данснаас гарлаа|dansnaas garlaa|данснаас татагдлаа|dansnaas tatagdlaa|авлаа|avlaa|мөнгө хүрлээ|mungu hurlee|мөнгө тань хүрлээ|mungu tani hurlee|таны мөнгө хүрлээ|tany mungu hurlee|татсан|tatsan|татан авсан|tatan avsan|хассан|hassan
ar: خصم من التفويض عبر الانترنت|خصم من التفويض عبر الإنترنت|خصم من التفويض|خصم من حسابك|تم خصم|دفعت|لقد دفعت|اشتريت|سحبت|حولت|ارسلت|تم اقتطاع|اقتطاع|قمت بدفع|قمت بشراء|قمت بسحب|قمت بارسال|خصمنا|سحب من|مدين|تم خصم مبلغ|لقد أنفقت|أنفقت|لقد اشتريت|قمت بعملية شراء|لقد سحبت|لقد حولت|لقد أرسلت|تم الأداء|تم أداء|الأداء بمبلغ|قمت بأداء|خصمت|اقتطع|اقتطعت|استقطع|استقطعت|تم استقطاع|انخصم|انخصمت|اتخصم|اتخصمت|انسحب|انسحبت|اتسحب|اتسحبت|تم استيفاء|استوفينا|استوفيت|تم استحصال|استحصلت|تم تحصيل|حصلنا|احتسبت|تم احتساب|دفعتم|دفعتي|دفعتو|اندفع|اندفعت|اتدفع|اتدفعت|سددتم|سددت|سددتي|اتسدد|اتسددت|انسدد|تمت التسويه|تمت تسويه|خلصتم|خلصتو|خلصت لدي|خلصت فاتوره|صرفت|صرفتم|صرفتي|صرفتو|انفقتم|انفقتي|اشتريتم|اشتريتي|شريت|شريتو|شريتي|سحبتم|سحبتي|سحبتو|حولتم|حولتي|حولتو|ارسلتم|ارسلتي|بعت|بعتت|بعثت|بعثتم|بعثتو|صيفطت|صيفطتي|صيفطتو|سيفطت|طرشت|دزيت|رسلت|صرف لكم|صرف لك|صرفت لكم|صرفت لك|نفذ امر الدفع|نفذنا تحويلكم|نفذنا تحويلك|التحويل تم|التحويل الفوري تم|تم انجاز التحويل|انجز التحويل|استخدمت بطاقتك|استخدمت بطاقتكم|استعملت بطاقتك|استعملت بطاقتكم|تم استعمال بطاقتك|تم استعمال بطاقتكم|وصلت الفلوس الي|الفلوس وصلت|فلوسك وصلت|وصلت فلوسك|وصل تحويلك|تحويلك وصل|حوالتك وصلت|وصلت حوالتك|المبلغ وصل|وصل المبلغ الي|طلع من حسابك|طلعت من حسابك|خرج من حسابك|خرجت من حسابك|خرج من حسابكم|خرجت من حسابكم|قيد علي بطاقتك|قيد علي بطاقتكم|قيد علي حسابك|قيد علي حسابكم|قيدت علي بطاقتك|قيدت علي بطاقتكم|قيدت علي حسابك|قيدت علي حسابكم|سجل علي بطاقتك|سجل علي بطاقتكم|سجلت علي بطاقتك|سجلت علي بطاقتكم|سجل علي حسابكم|سجلت علي حسابك|تم القيد علي حسابك|تم القيد علي حسابكم|استلمت دفعتك|استلمت دفعتكم|استلم دفعتك|استلمنا دفعتك|استلمنا دفعتكم|استلمنا سدادك|تم استلام دفعتك|تم استلام سدادك|تم الآن خصم|تم الآن سحب|تم الآن شراء|تم الآن دفع|تم للتو خصم|تم للتو سحب|تم للتو دفع|تم بنجاح خصم|تم بنجاح دفع|تم بنجاح سحب
fa: برداشت شد|كسر شد|پرداخت كرديد|كسر گرديد|برداشت از|خرج كرديد|شما خرج کردید|خرید کردید|شما خرید کردید|خرید انجام دادید|شما پرداخت کردید|برداشت کردید|شما برداشت کردید|انتقال دادید|شما انتقال دادید|خرج کردی|خرج شد|خرید کردی|خریدی|خریدید|پرداخت کردی|پرداخت انجام شد|پرداختید|پرداخت شما انجام شد|برداشت کردی|از حسابت کم شد|از حسابتان کم شد|از حسابت برداشت شد|از کارتت کم شد|از کارت شما کم شد|از کارتت برداشت شد|از حسابتان برداشت شد|از حساب شما کسر شد|از حسابت کسر شد|کم شد|کم گردید|وصول گردید|وصول شد|وضع گردید|وضع شد|گرفته شد|اخذ شد|اخذ گردید|مصرف کردید|مصرف کردی|مصرف شد|روان کردید|روان کردی|روان شد|فرستادید|فرستادی|فرستاده شد|حواله کردید|حواله کردی|حواله شد|انتقال دادی|انتقال پول تکمیل شد|انتقال انجام شد|انتقال تکمیل شد|منتقل کردی|منتقل کردید|منتقل شد|کارت به کارت کردی|کارت به کارت کردید|پولت رسید|پولتان رسید|پول شما رسید|رسید دست|تصفیه شد|تسویه شد|پرداخته شد|تادیه شد|تادیه گردید
ur: کاٹ لیے|نکالے گئے|ادا کیے|ڈیبٹ|بھیجے|کٹوتی|آپ نے خرچ کیے|خرچ کیے|آپ نے خریداری کی|خریداری کی|آپ نے ادا کیے|آپ نے ادائیگی کی|آپ نے بھیجے|آپ نے نکالے|آپ نے منتقل کیے|ادا کیا|ادا کر دیے|ادائیگی کی|خرچ ہوئے|بھیج دیے|نکالے|نکلوائے|منتقل کیے|ادا کی گئی|ادا کر دی گئی|ادا کر دیے گئے|ادا ہو گئے|ادا ہو گئی|ادا کر دیا گیا|ادائیگی مکمل|بھر دیا گیا|بھر دیا|بھیج دیے گئے|بھیجے گئے|منتقل کر دیے|منتقل ہو گئی|منتقل ہو گئے|منتقل کی گئی|ٹرانسفر کر دیے|ٹرانسفر ہو گئے|ٹرانسفر کیے|خرچ ہو گئے|کاٹ لیے گئے|کٹ گئے|کاٹ لی گئی|کٹوتی ہوئی|کٹوتی کی گئی|منہا کر دی گئی|منہا کر لیے گئے|منہا ہو گئے|وصول کر لی گئی|وصول کر لیے گئے|وصول کی گئی|وصول کیے گئے|چارج ہوا|چارج ہوئے|چارج کیے گئے|چارج کیا گیا|لاگو ہوئے|لاگو ہو گئے|نکلوائی|خریدا|ڈیبٹ ہوئے|ڈیبٹ ہو گئے|ڈیبٹ کیے گئے|ڈیبٹ کر دیے گئے|پیسے پہنچ گئے|رقم پہنچ گئی|ٹرانزیکشن منظور|ادائیگی منظور|transfer kar diye|bhej diye|bheje|ada kar diya|ada kar diye|ada ho gaye|pay kar diya|kharch kiye|kharch hue|kharch ho gaye|kaat liye|nikale|nikalwaye|nikal liye|kharida|kharidari ki|کاٹے|کاٹ لئے|کاٹ لی|چارج کیے|چارج کئے
he: שילמת|חויב|חויבת|נמשך|נמשכו|שלחת|ירד מהחשבון|חוייב|העברת|משכת|הוצאת סכום|קנית ב|רכשת ב|ביצעת רכישה|ביצעת קנייה|ביצעת העברה|ביצעת תשלום|ביצעת משיכה|בוצע חיוב|חיוב בוצע|בוצע תשלום|חייבנו|חויבתם|כרטיסך חויב|חשבונך חויב|ירדו מחשבונך|ירדו מחשבונכם|ירדו מהחשבון|ירדו מהכרטיס|ירד מהכרטיס|יצא מחשבונך|יצאו מחשבונך|יצאו מהחשבון|יצאו מכרטיסך|נגבה|נגבו|נגבתה|גבינו|נוכה|נוכו|נוכתה|ניכינו|נמשכו מחשבונך|משכתם|משכנו|הועבר מחשבונך|הועברו מחשבונך|העברתם|שלחתם|שילמתם|שולמו|הכסף הגיע|הכסף נשלח|אושר תדלוק|אושרה רכישה|אושרה קנייה|אושר תשלום|אושר חיוב|נרשמה עסקה|נרשם חיוב|נקלטה עסקה|נקלט תשלום|נקלט חיוב|תשלום נקלט|התשלום נקלט|התשלום עבר|התשלום בוצע|התשלום התקבל|תשלומך התקבל|תשלומכם התקבל|התשלום שלך התקבל|קיבלנו את תשלומך|קיבלנו את התשלום|רכשתם|רכשת|קניתם|קנית|הוצאתם|הוצאת|תדלקת|תדלקתם|ביצעתם|ביצעת|ההעברה הושלמה|ההעברה עברה|ההעברה הצליחה|הגיע לנמען|הגיעו לנמען|הגיע ליעדו|עבר לנמען|פרעת|סילקת|גבה|גבתה|גבו|חייב את הכרטיס|חייב את החשבון|חייב את חשבונך|חייב את כרטיסך|חייבה את|משכה|חייב אותך|חייבה אותך|גבה ממך|גבתה ממך|חייבו אותך
hi: काटे गए|डेबिट|निकाले गए|आपने भुगतान|आपने भेजे|कट गए|डेबिट किए|खर्च|आपने खर्च किए|आपने ख़र्च किए|खर्च किए|आपने खरीदारी की|खरीदारी की|आपने भुगतान किया|भुगतान किया|आपने निकाले|आपने ट्रांसफर किए|चुकाया|चुकाए|चुकाई|चुकाया गया|चुकाए गए|चुकाई गई|भेज दिए|भेज दिया|भेजे|भेज दिए गए|वसूल किया गया|वसूल की गई|वसूल किए गए|वसूले गए|वसूली गई|वसूल हुई|काटे|काटी गई|कट गया|कट गई|कटे|कटौती की गई|कटौती हुई|काट लिया गया|काट लिए|निकाले|निकाला गया|निकासी की गई|निकाल लिए|अदा किया गया|अदा किए गए|अदा की गई|अदा कर दिया|अदा हो गया|भुगतान हो गया|भुगतान हुआ|भुगतान किया गया|भुगतान सफल|भुगतान पूरा|भुगतान कर दिया|पेमेंट हो गया|पेमेंट सफल|पेमेंट किया|पेमेंट हुआ|पेमेंट पूरा|खर्च किया|खर्च हुए|खर्च किए गए|ख़र्च|ट्रांसफर हो गए|ट्रांसफर किए गए|ट्रांसफर कर दिए|ट्रांसफर किया|ट्रांसफर हो गया|खरीदा|खरीदी|खरीदारी हुई|खरीदारी की गई|चार्ज किया गया|चार्ज किए गए|चार्ज हुआ|चार्ज हुए|प्रभारित|इस्तेमाल किया गया|इस्तेमाल हुआ|उपयोग किया गया|उपयोग हुआ|भर दिया गया|भरा गया|भर दिया|पैसे पहुंच गए|पैसे पहुँच गए|राशि पहुंच गई|bhar diya gaya|bhar diya|bhej diye|bhej diya|bheje|transfer ho gaye|transfer ho gaya|transfer kar diye|transfer kiye gaye|kharch hue|kharch kiye|kharch kiya|kharcha hua|kharch|nikal liye|nikaale gaye|nikale|pay kiya|pay kiye|pay ho gaya|paid kar diya|kat gaya|kaata gaya|kaate gaye|kaat liye|debit kiya gaya|debit kiye gaye|debit ho gaya|vasool kiye gaye|vasool kiya gaya|charge hua|charge kiya gaya|charge kiye gaye|bhugtan kiya|bhugtan ho gaya|bhugtan hua|kharida|kharidari ki|काट लिया|काट ली|चार्ज किया|चार्ज किए|वसूले|वसूला
mr: डेबिट|काढले|वजा|दिले|दिले आहेत|पाठवले|पाठवले आहेत|भरले|भरण्यात आले|भरण्यात आला|अदा केले|अदा केला|अदा करण्यात आले|अदा करण्यात आला|अदा करण्यात आली|वसूल केला|वसूल केले|वसूल केली|वसूल करण्यात आला|वसूल करण्यात आले|आकारले|आकारले आहे|आकारण्यात आले|आकारण्यात आला|कापले|कापले गेले|कापण्यात आले|कपात झाली|खर्च केले|खर्च झाले|खर्च झाला|हस्तांतरित केले|हस्तांतरित झाले|हस्तांतरित करण्यात आले|ट्रान्सफर झाले|ट्रान्सफर केले|ट्रान्सफर करण्यात आले|खरेदी केली|खरेदी झाली|डेबिट झाले|डेबिट केले|डेबिट करण्यात आले|डेबिट झाला|पेमेंट केले|पेमेंट झाले|पेमेंट यशस्वी|व्यवहार नोंदवला|व्यवहार नोंदवला गेला|व्यवहार झाला|व्यवहार यशस्वी|वापरले|वापरण्यात आले|पैसे पोहोचले|रक्कम पोहोचली|transfer zale|transfer kele|debit zale|kharch kele|kharch zale|pathavle|bharle|kapale|dile|कापून घेतले
ne: डेबिट|निकालिएको|भुक्तानी गर्नुभयो|घटाइएको|तपाईंले खर्च गर्नुभयो|खर्च गर्नुभयो|किन्नुभयो|खरिद गर्नुभयो|तपाईंले भुक्तानी गर्नुभयो|तिर्नुभयो|पठाउनुभयो|निकाल्नुभयो|तिरियो|तिरिएको छ|भुक्तान भयो|भुक्तानी गरियो|भुक्तान गरियो|चुक्ता भयो|चुक्ता गरियो|चुक्ता गरिएको छ|दाखिला भयो|दाखिला गरियो|असुल गरियो|असुल भयो|असुल गरिएको छ|कट्टा गरियो|कट्टा भयो|काटियो|काटिएको छ|खर्च भयो|खर्च गरियो|खर्च लेखिएको छ|खर्च लेखियो|चार्ज गरियो|चार्ज भयो|चार्ज गरिएको छ|झिकियो|झिक्नुभयो|निकालियो|पठाइयो|पठाउनुभएको छ|ट्रान्सफर भयो|ट्रान्सफर गरियो|रकमान्तर भयो|रकमान्तर गरियो|रकमान्तर गरिएको छ|स्थानान्तरण भयो|स्थानान्तरण गरियो|कारोबार गरियो|कारोबार भयो|कारोबार सफल|प्रयोग गरियो|प्रयोग भयो|प्रयोग गरिएको छ|पैसा पुग्यो|रकम पुग्यो|debit bhayo|debit gariyo|transfer bhayo|transfer gariyo|kharcha bhayo|katiyo|tiriyo|pathaiyo|jhikiyo|bhuktani bhayo|काट्यो|काटेको छ|काट्नुभयो
bn: কেটে নেওয়া|ডেবিট|উত্তোলন|পাঠিয়েছেন|খরচ করেছেন|পরিশোধ করেছেন|কর্তন|আপনি খরচ করেছেন|কেনাকাটা করেছেন|আপনি কেনাকাটা করেছেন|আপনি পরিশোধ করেছেন|আপনি পেমেন্ট করেছেন|আপনি পাঠিয়েছেন|আপনি উত্তোলন করেছেন|উত্তোলন করেছেন|খরচ হয়েছে|খরচ করলেন|কেনা হয়েছে|কাটা হলো|কাটা গেছে|কেটে নেওয়া হয়েছে|কেটে নেয়া হয়েছে|ডেবিট হয়েছে|ডেবিট করা হয়েছে|পরিশোধ হলো|পরিশোধ করা হলো|পরিশোধিত|থেকে গৃহীত|থেকে গৃহীত হয়েছে|সমন্বয় করা হলো|সমন্বয় করা হয়েছে|সমন্বয় হয়েছে|স্থানান্তর সম্পন্ন|স্থানান্তর হয়েছে|স্থানান্তর করা হয়েছে|স্থানান্তর সফল|পাঠানো হলো|পাঠালেন|পাঠানো সফল|ট্রান্সফার হয়েছে|ট্রান্সফার করা হয়েছে|ট্রান্সফার সফল|ট্রান্সফার সম্পন্ন|থেকে গেল|উত্তোলন করা হলো|উঠানো হয়েছে|তোলা হয়েছে|ব্যবহার করা হয়েছে|ব্যবহৃত হয়েছে|পেমেন্ট হয়েছে|পেমেন্ট সম্পন্ন|লেনদেন হয়েছে|লেনদেন সম্পন্ন|লেনদেন অনুমোদন পেয়েছে|debit hoyeche|debit kora hoyeche|debit hoyese|khoroch hoyeche|pathano hoyeche|kata hoyeche|transfer hoyeche|porishodh hoyeche|কেটেছে|কেটে নিয়েছে|চার্জ করেছে
ta: டெபிட்|எடுக்கப்பட்டது|கழிக்கப்பட்டது|செலுத்தப்பட்டது|செலவழித்தீர்கள்|நீங்கள் செலவழித்தீர்கள்|வாங்கினீர்கள்|நீங்கள் வாங்கினீர்கள்|செலுத்தினீர்கள்|நீங்கள் செலுத்தினீர்கள்|எடுத்தீர்கள்|அனுப்பினீர்கள்|நீங்கள் அனுப்பினீர்கள்|செலவு செய்யப்பட்டது|செலவிடப்பட்டது|செலவானது|செலவு செய்தீர்கள்|வாங்கப்பட்டன|வாங்கப்பட்டது|கழிக்கப்பட்டுள்ளது|கழிக்கப்பட்டன|பயன்படுத்தப்பட்டது|பயன்படுத்தப்பட்டுள்ளது|மாற்றப்பட்டது|மாற்றப்பட்டுள்ளது|வசூலிக்கப்பட்டது|வசூலிக்கப்பட்டுள்ளது|பிடித்தம் செய்யப்பட்டது|பிடிக்கப்பட்டது|எடுக்கப்பட்டுள்ளது|அனுப்பப்பட்டுள்ளது|அனுப்பியுள்ளீர்கள்|செலுத்தப்பட்டுள்ளது|செலுத்தியுள்ளீர்கள்|கட்டப்பட்டது|டெபிட் செய்யப்பட்டது|டெபிட் ஆனது|பணம் செலுத்தப்பட்டது|பணம் அனுப்பப்பட்டது|சென்றடைந்தது|சென்று சேர்ந்தது|selavu seiyappattathu|anuppappattathu|kazhikkappattathu|debit seiyappattathu|eduthukkollappattathu|seluthappattathu|வசூலித்தது|வசூலித்துள்ளது|கழித்தது|கழித்துள்ளது|பிடித்தது|பிடித்தம் செய்தது
si: අඩු කර|ගෙවා ඇත|හර කර|ආපසු ගෙන|ඔබ වියදම් කළා|ඔබ මිලදී ගත්තා|මිලදී ගන්නා ලදී|ඔබ ගෙව්වා|ඔබ යැව්වා|යවා ඇත|වියදම් කළා|වියදම් කර ඇත|වියදම් කරන ලදී|වියදම් විය|ගෙවුවා|ගෙවීම සාර්ථකයි|ගෙවන ලදී|ගෙවීම සාර්ථක විය|යැව්වා|යවන ලදී|ආපසු ගත්තා|හර කර ඇත|අඩු කරන ලදී|අඩු කර ඇත|අඩු විය|අඩු කළා|භාවිත කර ඇත|භාවිත කරන ලදී|භාවිතා කර ඇත|භාවිතා කරන ලදී|වැය කළා|වැය කර ඇත|වැය කරන ලදී|වැය විය|ගෙව්වා|ගෙවීම සිදු විය|ගෙවීම සිදු කර ඇත|අය කර ගන්නා ලදී|අය කරගත්තා|අය කළා|අය විය|මාරු කරන ලදී|මාරු කළා|මාරු කර ඇත|යැවුවා|පත් වුණා|ක්‍රියාත්මක විය|ලබා ගත්තා|gewa atha|gewana ladi|yawana ladi|yawa atha|adu karana ladi|adu kara atha|adu kala|gewuwa|gewwa|aya karana ladi|maru karana ladi|පියවන ලදී|පියවා ඇත|පියවූවා|පියවනු ලැබීය
th: หักบัญชี|ตัดบัญชี|หักเงิน|คุณโอน|คุณใช้จ่าย|ใช้จ่ายผ่าน|จ่ายแล้ว|ตัดเงิน|หักจาก|ถอนจาก|ถูกหัก|จ่ายเงินสำเร็จ|จ่ายเงินให้|จ่ายให้|คุณได้ใช้จ่าย|ท่านใช้จ่าย|คุณซื้อ|คุณได้ซื้อ|คุณชำระ|คุณได้ชำระ|คุณจ่าย|คุณได้จ่าย|คุณถอน|คุณถอนเงิน|คุณได้ถอน|คุณโอนเงิน|คุณได้โอน|ท่านโอนเงิน|ท่านชำระ|ท่านถอนเงิน|คุณส่งเงิน|คุณได้ส่งเงิน|คุณเพิ่งโอน|คุณเพิ่งจ่าย|ส่งเงินแล้ว|ส่งเงินให้|ส่งเงินสำเร็จ|ถูกตัดเงิน|ถูกตัดบัญชี|ถูกหักเงิน|ถูกหักบัญชี|ตัดเงินแล้ว|หักเงินแล้ว|หักบัญชีแล้ว|ตัดบัญชีแล้ว|เรียกเก็บจากบช|เรียกเก็บจากบัญชี|เรียกเก็บจากบัตร|ถูกเรียกเก็บ|เรียกเก็บเงินจาก|เรียกเก็บเงินแล้ว|เรียกเก็บแล้ว|ชำระเรียบร้อย|ชำระสำเร็จ|ชำระเงินแล้ว|ชำระเงินเรียบร้อย|จ่ายสำเร็จ|จ่ายเงินแล้ว|จ่ายเรียบร้อย|โอนแล้ว|โอนเงินแล้ว|โอนเรียบร้อย|โอนเงินเรียบร้อย|ท่านได้ใช้จ่าย|ท่านจ่าย|ท่านได้จ่าย|ท่านได้ชำระ|ท่านได้โอน|ท่านได้ถอน|ท่านซื้อ|ถอนเงินสำเร็จ|ถอนเงินแล้ว|ถอนสำเร็จ|ซื้อสำเร็จ|จ่ายบิลสำเร็จ|จ่ายบิลแล้ว|สแกนจ่ายสำเร็จ|เงินออกจากบัญชี|หักค่าธรรมเนียมแล้ว|ถูกถอน|ถูกโอนออก
lo: ຖອນເງິນ|ໂອນອອກ|ຈ່າຍ|ຊຳລະ|ທ່ານໄດ້ໃຊ້ຈ່າຍ|ທ່ານໃຊ້ຈ່າຍ|ທ່ານໄດ້ຊື້|ທ່ານໄດ້ຈ່າຍ|ທ່ານຈ່າຍ|ທ່ານໄດ້ໂອນ|ທ່ານໂອນ|ທ່ານໄດ້ຖອນ|ທ່ານຖອນ|ທ່ານໄດ້ຈ່າຍເງິນ|ຈ່າຍຮຽບຮ້ອຍແລ້ວ|ຈ່າຍຮຽບຮ້ອຍ|ຈ່າຍແລ້ວ|ຈ່າຍເງິນແລ້ວ|ຈ່າຍສຳເລັດ|ຈ່າຍເງິນສຳເລັດ|ຊຳລະແລ້ວ|ຊຳລະຮຽບຮ້ອຍແລ້ວ|ຊຳລະສຳເລັດ|ທ່ານໄດ້ຊຳລະ|ທ່ານຊຳລະ|ທ່ານໄດ້ສົ່ງເງິນ|ທ່ານສົ່ງເງິນ|ທ່ານໄດ້ສົ່ງ|ສົ່ງເງິນສຳເລັດ|ສົ່ງເງິນແລ້ວ|ທ່ານໄດ້ໂອນເງິນ|ໂອນສຳເລັດ|ໂອນແລ້ວ|ໂອນເງິນແລ້ວ|ໂອນເງິນສຳເລັດ|ໄດ້ໂອນເງິນ|ຖືກຫັກ|ຖືກຫັກເງິນ|ຖືກຫັກບັນຊີ|ຖືກຕັດເງິນ|ຖືກຕັດບັນຊີ|ຖືກຕັດອອກ|ຖືກຖອນ|ຖືກເກັບ|ຫັກເງິນແລ້ວ|ຫັກບັນຊີແລ້ວ|ໄດ້ຫັກເງິນ|ໄດ້ຫັກ|ຕັດເງິນແລ້ວ|ໄດ້ຕັດເງິນ|ໄດ້ເກັບຄ່າ|ໄດ້ເກັບເງິນ|ຖອນເງິນສຳເລັດ|ຖອນເງິນແລ້ວ|ທ່ານຊື້|ທ່ານໄດ້ໃຊ້|ຊື້ສຳເລັດ
km: បានដក|បានផ្ទេរ|បានទូទាត់|បានបង់|អ្នកបានចំណាយ|លោកអ្នកបានចំណាយ|អ្នកបានទិញ|អ្នកបានបង់|អ្នកបានបង់ប្រាក់|លោកអ្នកបានបង់ប្រាក់|អ្នកបានផ្ទេរ|អ្នកបានផ្ទេរប្រាក់|លោកអ្នកបានផ្ទេរប្រាក់|អ្នកបានដក|អ្នកបានដកប្រាក់|បានបង់ប្រាក់|ការទូទាត់បានជោគជ័យ|បានចំណាយ|បានផ្ញើ|អ្នកបានផ្ញើ|អ្នកបានទូទាត់|ត្រូវបានកាត់ចេញ|ត្រូវបានកាត់ចេញពី|ត្រូវបានកាត់ប្រាក់|ត្រូវបានកាត់ពី|ត្រូវបានដក|ត្រូវបានដកចេញ|ត្រូវបានឥណពន្ធ|ត្រូវបានគិតប្រាក់|ត្រូវបានបង់|ត្រូវបានទូទាត់|ត្រូវបានផ្ទេរទៅ|ត្រូវបានផ្ញើទៅ|បានដកប្រាក់|បានកាត់ប្រាក់|បានកាត់|បានគិតប្រាក់|បានគិតថ្លៃ|បានទូទាត់ប្រាក់|បានផ្ទេរប្រាក់|បានផ្ញើប្រាក់|បានវេរប្រាក់|បានទិញ|បង់ប្រាក់ជោគជ័យ|បង់ប្រាក់បានជោគជ័យ|បង់ប្រាក់រួចរាល់|ទូទាត់ប្រាក់ជោគជ័យ|ទូទាត់ជោគជ័យ|ទូទាត់រួចរាល់|ដកប្រាក់ជោគជ័យ|ដកប្រាក់បានជោគជ័យ|វេរប្រាក់ជោគជ័យ|ផ្ទេរប្រាក់បានជោគជ័យ|ផ្ញើប្រាក់បានជោគជ័យ|ការទូទាត់ប្រាក់ជោគជ័យ
my: ထုတ်ယူ|ပေးချေ|လွှဲပြောင်း|နုတ်ယူ|သုံးစွဲခဲ့သည်|ဝယ်ယူခဲ့သည်|သုံးစွဲခဲ့ပါသည်|ဝယ်ယူခဲ့ပါသည်|ပေးချေခဲ့သည်|ပေးချေခဲ့ပါသည်|ထုတ်ယူခဲ့သည်|ထုတ်ယူခဲ့ပါသည်|လွှဲခဲ့သည်|လွှဲခဲ့ပါသည်|ငွေချေခဲ့သည်|ငွေချေခဲ့ပါသည်|ငွေချေပြီးပါပြီ|ငွေချေပြီး|ငွေပေးချေပြီးပါပြီ|ငွေပေးချေခဲ့ပါသည်|ငွေပေးချေခဲ့သည်|ပေးဆောင်ပြီးပါပြီ|ပေးဆောင်ခဲ့ပါသည်|ပေးဆောင်ခဲ့သည်|ပေးသွင်းပြီးပါပြီ|ပေးသွင်းခဲ့ပါသည်|ဖြတ်တောက်ခဲ့ပါသည်|ဖြတ်တောက်ခဲ့သည်|ဖြတ်တောက်ပြီးပါပြီ|ဖြတ်တောက်ပါသည်|ဖြတ်တောက်ထားပါသည်|ဖြတ်ပြီးပါပြီ|ဖြတ်ယူပြီးပါပြီ|ဖြတ်ယူခဲ့ပါသည်|နုတ်ယူပြီးပါပြီ|နုတ်ယူခဲ့ပါသည်|နုတ်ယူခဲ့သည်|နှုတ်ယူပြီးပါပြီ|နှုတ်ယူခဲ့ပါသည်|ပေးပို့ခဲ့ပါသည်|ပေးပို့ပြီးပါပြီ|ပို့ပြီးပါပြီ|ပို့ခဲ့ပါသည်|ထွက်သွားပါသည်|ထွက်သွားပါပြီ|ငွေထွက်ပါသည်|ငွေလွှဲခဲ့ပါသည်|ငွေလွှဲခဲ့သည်|ငွေလွှဲပြီး|လွှဲပြီးပါပြီ|လွှဲပြောင်းပြီးပါပြီ|လွှဲပြောင်းခဲ့ပါသည်|ထုတ်ယူပြီးပါပြီ|ထုတ်ပြီးပါပြီ|ငွေထုတ်ခဲ့ပါသည်|ငွေထုတ်ယူခဲ့ပါသည်|ဝယ်ယူပြီးပါပြီ|ဝယ်ပြီးပါပြီ|ဝယ်ခဲ့ပါသည်|သုံးစွဲပြီးပါပြီ|ကောက်ခံပြီးပါပြီ|ကောက်ခံခဲ့ပါသည်|ပေးချေမှု အောင်မြင်ပါသည်|ပေးချေမှုအောင်မြင်ပါသည်|ပေးချေမှု အောင်မြင်|ငွေလွှဲမှု အောင်မြင်ပါသည်|ငွေလွှဲမှုအောင်မြင်ပါသည်|ဝယ်ယူမှု အောင်မြင်ပါသည်|ပေးချေပါသည်|ငွေချေပါသည်|ပေးဆောင်ပါသည်|လွှဲပါသည်|လွှဲပို့ပါသည်|လွှဲပို့ခဲ့ပါသည်|ထုတ်ယူပါသည်|ဝယ်ယူပါသည်|သုံးစွဲပါသည်
vi: ban da chuyen|ban da thanh toan|ban vua chi|bi tru|tru tien|da tru|thanh toan thanh cong|ban da rut|ghi no|bạn đã chi tiêu|bạn vừa chi tiêu|bạn đã chi|quý khách đã chi tiêu|quý khách vừa chi tiêu|bạn đã mua|bạn vừa mua|đã chi tiêu|bạn vừa thanh toán|quý khách đã thanh toán|quý khách vừa thanh toán|bạn vừa rút|quý khách đã rút|bạn vừa chuyển|quý khách đã chuyển|bạn đã gửi|đã thanh toán|đã được thu|đã được tự động thu|đã tự động thu|được tự động thu|bạn đã trả|bạn vừa trả|bạn đã trả tiền|quý khách đã trả|bạn đã nạp|bạn đã tiêu|bạn vừa tiêu|bạn đã quẹt|đã quẹt thẻ|đã trả|đã trích nợ|bị ghi nợ|đã ghi nợ|được ghi nợ|đã khấu trừ|bị khấu trừ|được khấu trừ|đã bị trừ|bị trừ tiền|được trừ|đã được trừ|bị tính phí|đã tính phí|đã bị tính phí|đã được thanh toán|được thanh toán|đã được chi|đã chi|đã mua|vừa mua|vừa chuyển|vừa thanh toán|vừa rút|đã rút|đã được rút|đã trích|bị trích|được trích|đã được trích|đã được chuyển đến|đã được chuyển tới|đã chuyển đến|đã chuyển tới|đã chuyển cho|đã gửi đến|đã gửi tới|chuyển khoản thành công|giao dịch chi tiêu thành công|rút tiền thành công|mua hàng thành công|quét mã thành công|trừ vào tài khoản|trừ vào thẻ|đã thu nợ|đã thu nợ gốc|đã thu nợ gốc và lãi
id: didebit|terpotong|dipotong|kamu telah membayar|anda telah membayar|anda telah transfer|dibelanjakan|telah didebet|kamu transfer|pembayaran berhasil|transfer berhasil|dibayarkan ke|telah dibayarkan|dibayarkan kepada|anda mengirim|anda telah mengirim|anda berhasil mengirim|anda baru saja mengirim|anda mentransfer|anda telah mentransfer|anda membayar|kamu belanja|anda berbelanja|kamu berbelanja|berbelanja|anda telah berbelanja|anda membelanjakan|kamu membelanjakan|anda bertransaksi|kamu bertransaksi|kamu membayar|anda baru saja membayar|anda menarik|anda telah menarik|kamu menarik|kamu tarik|kamu kirim|kamu telah mengirim|kamu mentransfer|telah didebit|sudah didebit|sudah didebet|sudah dipotong|telah dipotong|dibebankan ke rekening anda|dibebankan ke rekeningmu|dibebankan ke rekening kamu|dibebankan ke kartu anda|dibebankan ke kartu kamu|dibebankan ke kartumu|dibebankan ke rekening|dibebankan ke kartu|dibebankan pada|dibebankan|telah dibebankan|ditagihkan ke kartu anda|ditagihkan ke kartu kamu|ditagihkan ke kartumu|ditagihkan ke rekening anda|ditagihkan otomatis ke kartu|ditagihkan otomatis|ditagihkan ke kartu|ditagihkan ke|telah ditagihkan|sudah ditagihkan|sudah dibayar|sudah dibayarkan|sudah lunas|telah lunas|lunas|berhasil dibayar|berhasil dibayarkan|berhasil didebet|berhasil didebit|berhasil dipotong|berhasil ditarik|telah ditarik|sudah ditarik|kamu habiskan|anda habiskan|baru saja belanja|kamu baru belanja|kamu sudah bayar|kamu sudah membayar|kamu udah bayar|anda sudah membayar|udah dibayar|kami potong|kami debet|kami debit|berkurang|saldo berkurang|telah dibelanjakan|terbayar|sudah terbayar|telah terbayar|kamu baru saja transfer|kamu baru transfer|anda baru saja transfer|kamu sudah transfer|kamu udah transfer|kamu udah kirim|kamu sudah kirim|berhasil dikirim ke|berhasil ditransfer ke|telah ditransfer ke|telah dikirim ke|sudah dikirim ke|sudah ditransfer ke|kamu beli|kamu baru beli|anda membeli|anda telah membeli|kamu membeli|mendebit|mendebet|memotong saldo|memotong rekening|memotong kartu|telah memotong
ms: didebit|ditolak daripada|anda telah membayar|anda membayar|dikeluarkan|telah dibayar|telah ditolak|anda telah memindahkan|anda telah menghantar|anda menghantar|anda memindahkan|anda berbelanja|anda telah berbelanja|anda membelanjakan|anda telah membelanjakan|anda telah membeli|anda bayar|anda mengeluarkan|anda telah mengeluarkan|telah dicaj|dicaj|dicajkan|telah dicajkan|dicaj pada kad anda|dicaj ke kad anda|ditolak dari akaun|ditolak daripada akaun anda|telah ditolak daripada|ditolak secara automatik|dipotong|sudah dipotong|telah dipotong|dipotong daripada|didebitkan|sudah didebitkan|telah didebit|dikenakan|telah dikenakan|dikenakan ke atas akaun anda|dikenakan ke atas|dijelaskan|telah dijelaskan|sudah dijelaskan|sudah dibayar|berjaya dibayar|berjaya dijelaskan|telah dikeluarkan|telah dibelanjakan|dibelanjakan|anda baru bayar|anda baru sahaja membayar|anda baru sahaja berbelanja|anda sudah bayar|anda dah bayar|dah bayar|sudah bayar|telah dikurangkan|dikurangkan daripada|berjaya dipindahkan ke|telah dipindahkan ke|telah dihantar kepada|berjaya dihantar kepada|anda baru hantar|anda hantar|anda pindahkan|anda membeli|anda beli|mendebitkan|mendebit|telah mengenakan|telah mengecaj|telah memotong|memotong akaun|mengenakan caj|mengenakan bayaran
fil: nagbayad ka|nagpadala ka|ibinawas|kinaltas|nabawas|nagastos|gumastos ka|nakabili ka|bumili ka|namili ka|binayaran mo|nag-withdraw ka|nag-transfer ka|nakapagbayad ka|nabawasan|nabawasan ang|binawas|binawasan|ibinawas sa account mo|ibinawas sa iyong account|ibinawas sa card mo|ibinawas sa balance mo|kinaltas sa account mo|kinaltas sa iyong account|awtomatikong kinaltas|awtomatikong ibinawas|nakaltas|nakaltasan|kinaltasan|siningil|siningil ka|siningil sa card mo|nasingil|na-charge|na-charge ka|na-charge sa card mo|chinarge|bayad na ang|bayad na|nabayaran na|nabayaran|nabayaran na ang|binayaran|binayaran na|binayaran mo ang|binayaran mo si|na-send mo na|na-send mo|sinend mo|nagsend ka|nag-send ka|nagpadala ka kay|naipadala mo kay|naipadala mo na|napadala mo|pinadala mo|pinadalhan mo|ipinadala mo|nailipat|nailipat mo|inilipat mo|naglipat ka|na-transfer mo|natransfer mo|nagtransfer ka|na-withdraw mo|nakapag-withdraw ka|winithdraw mo|na-debit|na-debit sa account mo|dinebit|na-deduct|dineduct|nagastos mo|ginastos mo|nag-order ka|nagpakarga ka|nagpa-load ka|nag-load ka|naibayad mo|naibayad|naihulog mo|nabili mo|binili mo|nagbayad ka ng|nakapagbayad ka ng|nakabili ka ng|bumili ka ng|pumasok na sa account ni|pumasok sa account ni|dumating na kay|nakarating na kay|natanggap na ni|nasa account na ni|napunta na kay|sumingil|naningil|kinaltasan ka|nagkaltas
zh-Hans: 已扣款|已扣除|已转出|支付了|消费了|扣除|已取款|您支付|您转账|已支出|付款给|支付给|已付款给|转账给|您消费|你消费|您已消费|你已消费|您消费了|你消费了|您购买了|你支付|您已支付|你已支付|您付款|你付款|您已付款|您转出|您已转账|您取款|您提现|您支付了|你支付了|交易成功支付|已扣收|足额扣收|扣收成功|已足额扣收|转钱成功|转出成功|汇款成功|汇出成功|已汇出|已付给|付给了|已缴费|已缴纳|已缴清|已代缴|代扣成功|代缴成功|已代扣|已划扣|划扣成功|已扣缴|扣缴成功|缴纳成功|购买成功|支付完成|付款完成|已刷卡|刷卡成功|消费成功|花费了|花了|支付给了|已支取|取现成功|取款成功|已还款|还款完成|已还清|已收取|收取了|扣取|已从您的账户扣除|已从您账户扣除|已付清|已付|已购买|已购|已转给|转给了|从您账户收取|元的支出|元的消费
zh-Hant: 已扣款|已扣除|已轉出|消費了|扣帳|已支付|已繳|刷卡消費|您已轉帳|支出|扣款|提款|消費|付款給|支付給|轉賬給|轉帳給|您消費|您已消費|你消費|你已消費|您購買了|您消費了|您支付|您已支付|你已支付|您付款|您已付款|你已付款|您轉出|您轉帳|您提款|您已提款|您支付了|已付|已付給|掃碼付給|已掃碼付|轉繳完成|已轉繳|扣繳完成|已扣繳|扣繳成功|代繳完成|已代繳|繳納成功|繳款完成|已繳款|已繳清|繳費完成|已繳費|已匯出|匯款成功|匯款完成|匯出成功|支付成功|支付完成|消費成功|刷卡成功|已刷卡|已簽賬|扣賬成功|已扣賬|過數成功|已過數|轉出成功|提款成功|已提款|提款完成|還款成功|還款完成|已還款|購買成功|已購買|花費了|花了|已支取|已收取|收取了|用咗|俾咗|畀咗|付咗|使咗|碌咗|轉咗|買咗|交咗|繳咗|過咗數|已轉給|轉給了|已付清|付給了|元的支出|元的消費|的新交易
ja: 引き落とし|お支払い|支払われました|ご利用がありました|送金しました|引落|ご利用|利用しました|利用されました|ご利用されました|買い物をしました|お買い物をしました|購入しました|使いました|お支払いしました|支払いをしました|引き出しました|お支払い済み|支払い済み|支払いが完了|支払が完了|決済が完了|お会計が完了|引き落としいたしました|お引き落としいたしました|お引き落とししました|引き落としさせていただきました|お引き落としさせていただきました|お引落としいたしました|お引落しいたしました|引落しました|引落いたしました|引き落とし完了|引落完了|払込が完了|払込完了|払込みました|払い込みました|払い込みが完了|お払込が完了|納付が完了|納付しました|納付が済みました|支払いが済みました|お支払いが済みました|支払済み|支払いいたしました|お支払いいただきました|実行済み|実行しました|送金済み|振込済み|送金完了|送金が完了|送金されました|送金いたしました|振込しました|振込いたしました|お振込が完了|お振込みが完了|お振り込みが完了|出金されました|出金がありました|出金完了|お引き出しがありました|お引き出しされました|引き出されました|お引き出しいただきました|決済しました|決済されました|決済いたしました|決済を行いました|購入されました|購入が完了|ご購入いただきました|買いました|払いました|返済しました|返済が完了|ご返済いただきました|ご返済が完了|領収いたしました|領収しました|申し受けました|差し引きました|差し引かれました|お引きしました|頂戴しました|徴収しました|徴収いたしました|徴収されました|ご利用いただきました|カードをご利用になりました|ご利用になりました|使用しました|タッチ決済をしました|タッチしました|お会計が済みました|お会計ありがとうございました|お買い上げありがとうございました|ご送金を承りました|お振込を承りました
ko: 출금되었습니다|결제되었습니다|결제됐어요|이체했어요|보냈습니다|사용|결제했어요|출금됐어요|나갔어요|사용했어요|사용하셨습니다|사용했습니다|썼어요|결제하셨습니다|결제했습니다|구매했어요|구매하셨습니다|출금했어요|보냈어요|송금했습니다|이체했습니다|인출했어요|인출했습니다|납부가 완료되었습니다|납부 완료|납부완료|납부되었습니다|납부했습니다|납부했어요|납부하셨습니다|납부됐어요|납부 처리되었습니다|수납되었습니다|수납완료|수납 완료|수납됐습니다|납입되었습니다|납입완료|납입 완료|납입했습니다|납입됐습니다|정상 납입|지불했습니다|지불했어요|지불되었습니다|지불 완료|지불완료|지불하셨습니다|빠져나갔습니다|빠져나갔어요|빠졌습니다|빠졌어요|나갔습니다|상환 처리되었습니다|상환되었습니다|상환 완료|상환완료|상환했습니다|상환하셨습니다|상환됐습니다|갚았어요|구매하셨어요|구매했습니다|구매 완료|구매완료|구입했습니다|구입하셨습니다|결제하셨어요|결제됐습니다|결제되었어요|결제 처리되었습니다|결제 승인되었습니다|결제 승인|결제승인|결제가 승인되었습니다|결제되었음|결제 되었습니다|전달되었어요|전달되었습니다|전달했어요|전달됐어요|전달 완료|송금되었습니다|송금됐어요|송금 완료|송금하셨습니다|송금하셨어요|송금을 완료했어요|이체하셨습니다|이체됐습니다|이체됐어요|이체 완료|계좌이체 완료|출금 완료|출금완료|출금됐습니다|출금했습니다|출금하셨습니다|출금 처리되었습니다|출금되었어요|인출되었습니다|인출하셨습니다|인출됐어요|인출 완료|찾으셨습니다|차감되었습니다|차감됐어요|차감되었어요|차감했습니다|자동이체되었습니다|자동이체 완료|자동이체 처리되었습니다|자동결제되었습니다|자동결제 완료|사용되었습니다|사용됐습니다|사용됐어요|이용하셨습니다|이용했습니다|이용했어요|썼습니다|긁었어요|주문 결제|징수되었습니다|계좌에서 지급|자동이체되었어요|자동이체됐어요|자동이체됐습니다|자동이체 되었습니다|자동이체완료
sw: umelipa|umetuma|umetoa|imetolewa|imekatwa|limekatwa|umenunua|umetumia|zimekatwa|imelipwa|ulitumia|ulinunua|ulilipa|ulitoa|ulituma|imelipiwa|imetumwa|imehamishwa|imechukuliwa|imetozwa|imeondolewa|imepunguzwa|imetoka|imenunuliwa|ilikatwa|ililipwa|ililipiwa|ilitolewa|ilitumwa|ilihamishwa|ilichukuliwa|ilitozwa|iliondolewa|ilipunguzwa|ilitoka|ilinunuliwa|zimelipwa|zimelipiwa|zimetolewa|zimetumwa|zimehamishwa|zimechukuliwa|zimetozwa|zimeondolewa|zimepunguzwa|zimetoka|zimenunuliwa|zilikatwa|zililipwa|zililipiwa|zilitolewa|zilitumwa|zilihamishwa|zilichukuliwa|zilitozwa|ziliondolewa|zilipunguzwa|zilitoka|zilinunuliwa|umekatwa|umetolewa|umetumwa|umehamishwa|umetozwa|umeondolewa|umepunguzwa|umetoka|umenunuliwa|ulikatwa|ulitolewa|ulitumwa|ulihamishwa|ulichukuliwa|ulitozwa|uliondolewa|ulipunguzwa|ulitoka|ulinunuliwa|yamekatwa|yamelipwa|yamelipiwa|yametolewa|yametumwa|yamehamishwa|yamechukuliwa|yametozwa|yameondolewa|yamepunguzwa|yametoka|yamenunuliwa|yalikatwa|yalilipwa|yalilipiwa|yalitolewa|yalitumwa|yalihamishwa|yalichukuliwa|yalitozwa|yaliondolewa|yalipunguzwa|yalitoka|yalinunuliwa|kimekatwa|kimelipwa|kimelipiwa|kimetolewa|kimetumwa|kimehamishwa|kimechukuliwa|kimetozwa|kimeondolewa|kimepunguzwa|kimetoka|kimenunuliwa|kilikatwa|kililipwa|kililipiwa|kilitolewa|kilitumwa|kilihamishwa|kilichukuliwa|kilitozwa|kiliondolewa|kilipunguzwa|kilitoka|kilinunuliwa|limelipwa|limelipiwa|limetolewa|limetumwa|limehamishwa|limechukuliwa|limetozwa|limeondolewa|limepunguzwa|limetoka|limenunuliwa|lilikatwa|lililipwa|lililipiwa|lilitolewa|lilitumwa|lilihamishwa|lilichukuliwa|lilitozwa|liliondolewa|lilipunguzwa|lilitoka|lilinunuliwa|umelipia|umenunulia|umehamisha|umehamishia|umechangia|umemtumia|umemlipa|umewatumia|umewalipa|ulilipia|ulinunulia|ulihamisha|ulihamishia|ulichangia|ulimtumia|ulimlipa|uliwatumia|uliwalipa|mmelipa|mmelipia|mmenunua|mmenunulia|mmetoa|mmetuma|mmehamisha|mmehamishia|mmetumia|mmechangia|mmemtumia|mmemlipa|mmewatumia|mmewalipa|mmekatwa|mmetozwa|mlilipa|mlilipia|mlinunua|mlinunulia|mlitoa|mlituma|mlihamisha|mlihamishia|mlitumia|mlichangia|mlimtumia|mlimlipa|mliwatumia|mliwalipa|mlikatwa|mlitozwa|umefanya malipo|umefanya manunuzi|umefanya ununuzi|umefanya muamala|umemaliza kulipa|imelipwa kikamilifu|tumekata|tumekukata|tumetoza|tumekutoza|tumechukua|zimetoka kwenye akaunti yako|kimetoka kwenye akaunti yako|imetoka kwenye akaunti yako|imekata|ilikata|imechukua|imetoza|ilitoza|imekutoza|imekukata
am: ተቀንሷል|ወጪ ተደርጓል|ወጪ ሆኗል|ከፍለዋል|ልከዋል|አውጥተዋል|ወጪ አድርገዋል|ተቀንሶ|ተቀንሶብዎታል|ተቀናሽ ሆኗል|ተቀናሽ ተደርጓል|ተቀናሽ ሆኖብዎታል|ተነስቷል|ተቆርጧል|ተቆርጦ|ተቆርጦብዎታል|ተወስዷል|ወጥቷል|ወጥቶ|ወጪ ሆኖብዎታል|ከፍለሃል|ከፍለሻል|ገዝተዋል|ገዝተሃል|ልከሃል|አስተላልፈዋል|አዛውረዋል|አዘዋውረዋል|አዛውረሃል|ተዛውሯል|ተላልፏል|ተከፍሏል|ተፈጽሟል|ተከናውኗል|አውጥተሃል|ክፍያ ፈጽመዋል|ክፍያ ተፈጽሟል|ግዢ ፈጽመዋል|ግዢ ተፈጽሟል|ግዥ ፈጽመዋል|ገንዘብ ልከዋል|ተልኳል|ተጠቅመዋል|ከሂሳብዎ ወጪ ሆኗል|እቃ ገዝተዋል|tetekmewal|azawrewal|kefilewal|tekensual|tekenswal|wetual|wechi hunual|wechi tedergual|lekewal|gezitewal|awtitewal|tekefilual|astelalfewal|ወስዷል|ወሰደ|ቆርጧል|ቆረጠ|ከሂሳብዎ ቀንሷል|ከሂሳብዎ ቀነሰ
so: waxaad u dirtay|waxaad bixisay|waa laga jaray|ayaad ka bixisay|laga gooyay|waxaad kala baxday|waxaad ku bixisay|waxaad iibsatay|waxaad isticmaashay|waxaad dirtay|bixisay|ayaad bixisay|ku bixisay|ayaad ku bixisay|ka bixisay|waxaad ka bixisay|dirtay|ayaad dirtay|u dirtay|ayaad u dirtay|waxaad diray|ayaad diray|waxaad u diray|wareejisay|waxaad wareejisay|ayaad wareejisay|u wareejisay|waxaad u wareejisay|ayaad u wareejisay|uwareejisay|waxaad uwareejisay|ayaad uwareejisay|iibsatay|ayaad iibsatay|ka iibsatay|waxaad ka iibsatay|ayaad ka iibsatay|kaga iibsatay|waxaad kaga iibsatay|ayaad kaga iibsatay|ku iibsatay|waxaad ku iibsatay|ayaad ku iibsatay|gadatay|waxaad gadatay|ayaad gadatay|ka gadatay|waxaad ka gadatay|ayaad ka gadatay|kala baxday|ayaad kala baxday|la baxday|waxaad la baxday|ayaad la baxday|lala baxday|waxaad lala baxday|ayaad lala baxday|isticmaashay|ayaad isticmaashay|ku isticmaashay|waxaad ku isticmaashay|ayaad ku isticmaashay|xawishay|waxaad xawishay|ayaad xawishay|u xawishay|waxaad u xawishay|ayaad u xawishay|u gudbisay|waxaad u gudbisay|ayaad u gudbisay|waa laga goostay|waa laga gooyay|waa laga qaaday|waa looga qaaday|waa si toos ah looga qaaday|waa laga saaray|waa laga diray|waa laga wareejiyay|waa lagugu dallacay|waa laguugu dallacay|waa lagaa jaray|waa lagaa qaaday|waa ka baxday|waa ka baxay|waa ka baxdey|waa loo diray|waa loo gudbiyay|waa loo wareejiyay|waa loo xawilay|waa la bixiyay|waa la bixiyey|waa laga bixiyay|waa la gaarsiiyay|ayaa laga jaray|ayaa laga goostay|ayaa laga gooyay|ayaa laga qaaday|ayaa looga qaaday|ayaa si toos ah looga qaaday|ayaa laga saaray|ayaa laga diray|ayaa laga wareejiyay|ayaa lagugu dallacay|ayaa laguugu dallacay|ayaa lagaa jaray|ayaa lagaa qaaday|ayaa ka baxday|ayaa ka baxay|ayaa ka baxdey|ayaa loo diray|ayaa loo gudbiyay|ayaa loo wareejiyay|ayaa loo xawilay|ayaa la bixiyay|ayaa la bixiyey|ayaa laga bixiyay|ayaa la gaarsiiyay|waxaa laga jaray|waxaa laga goostay|waxaa laga gooyay|waxaa laga qaaday|waxaa looga qaaday|waxaa si toos ah looga qaaday|waxaa laga saaray|waxaa laga diray|waxaa laga wareejiyay|waxaa lagugu dallacay|waxaa laguugu dallacay|waxaa lagaa jaray|waxaa lagaa qaaday|waxaa ka baxday|waxaa ka baxay|waxaa ka baxdey|waxaa loo diray|waxaa loo gudbiyay|waxaa loo wareejiyay|waxaa loo xawilay|waxaa la bixiyay|waxaa la bixiyey|waxaa laga bixiyay|waxaa la gaarsiiyay|waxaa heshay|waxaa helay|laga jaray|laga goostay|laga qaaday|looga qaaday|si toos ah looga qaaday|laga saaray|laga diray|laga wareejiyay|lagugu dallacay|laguugu dallacay|lagaa jaray|lagaa qaaday|ka baxday|ka baxay|ka baxdey|loo diray|loo gudbiyay|loo wareejiyay|loo xawilay|la bixiyay|la bixiyey|laga bixiyay|la gaarsiiyay|ka jartay|ka jaray|ka goosatay|ka goostay|ka qaadatay
rw: wohereje|wishyuye|wabikuje|yavanywe|mwakoresheje|mwaguze|mwishyuye|mwohereje|mwabikuje|waguze|wakoresheje|wahashye|mwahashye|wishyujwe|mwishyujwe|wakaswe|mwakaswe|yakuwe|yakuweho|yakuwe kuri|yavanyweho|yavuye kuri konti yawe|yavuye kuri konti yanyu|yavuye kuri momo yawe|yishyuwe|yishyuriwe|yoherejwe|yakaswe|yakaswe kuri|yakatiwe|yakatweho|amaze gukatwa|amaze kwishyurwa|amaze koherezwa|amaze kuvanwa|amaze gukurwa|yahise akurwa|yahise akurwaho|yahise yishyurwa|ahise akurwa|akuwe kuri konti yawe|yashyikirijwe|washyikirijwe|yabikujwe|twafashe|twakuye|twakuyeho|twakase|twishyuje|umaze kwishyura|umaze kohereza|umaze kugura|umaze kubikuza|mumaze kwishyura|mumaze kohereza|mumaze kugura|ryishyuwe|bwishyuwe|cyishyuwe|byishyuwe|agiye kuri|yagiye kuri|yahawe|wahaye|mwahaye|woherereje|mwoherereje|yimuriwe kuri|yimuwe
mg: nandefa|nandoa|nesorina|naloanao|nalefa|nandany ianao|nividy ianao|nandoa ianao|nandefa ianao|naka ianao|nandoa vola|naloa|naloa tamin'ny|voaloa|voaefa|nandefa vola|nalefanao|nalefa ho an'i|nalefa ho an'ny|lasa ny volanao|lasa any amin'i|lasa any amin'ny|nesorina tamin'ny|nesorina tao amin'ny|nalaina|nalaina tamin'ny|nalaina ho azy|nosintonina|nosintonina tamin'ny|nanesorana|nanesoranay|nakana|nivoaka|nivoaka tamin'ny|niala|niala tamin'ny|nividy|nividy entana|nividianana|novidinao|novidina|voavidy|nandany|nandany vola|naka lelavola|naka vola|nisintona|nisintona vola|nampiasainao|natolotra an'i|natolotra an'ny|tonga any amin'i|tonga any amin'ny|tafita any amin'i|tafita any amin'ny|nafindra|nafindranao|nafindra tany amin'ny|namindra vola|namindra|notapahina|nahena|nakarina tamin'ny|noraisina tamin'ny kaontinao
ht: ou voye|ou peye|ou retire|yo retire|ou depanse|ou a pase|acha pase|acha ou a pase|ou fèk sèvi ak kat|ou sèvi ak kat|ou te sèvi ak kat|sèvi ak kat|ou fèk achte|ou fèk peye|ou fèk voye|ou fèk retire|ou fèk depanse|nou pran|nou retire|nou koupe|nou debite|koupe sou balans|koupe sou kont|pran sou kont|retire sou kont|soti sou kont|te soti sou kont|ou a regle|regle|fin peye|te peye|peman fini|acha fèt|acha a fèt|acha aprouve|tranzaksyon fèt|tranzaksyon aprouve|renouvle|ou te depanse|ou te achte|ou transfere|ou te transfere|yo koupe|yo pran|voye bay|te voye bay
pap: bo a paga|a wordo debita|bo a manda|bo a gasta|bo a kumpra|bo a saka|a wordo carga|a wòrdu kargá|a wordo carga cu|a cobra|a kobra|a wordo cobra|a wòrdu kobrá|ta pagá|ta paga|a wordo paga|a wòrdu pagá|a wòrdu transferí|a wordo transferi|a wordo kita|a wòrdu kita|a wordo retira|a wòrdu retirá|transaccion online aproba|transakshon online aprobá|compra aproba|kompra aprobá|pago aproba|pago a logra|kompra a logra|a wòrdu debitá|a sali for di bo|a kita for di bo|transferí for di bo|transferi for di bo|bo a usa bo|bo a compra|bo a hasi|bo a dona|karchi usá|tarheta usa|a manda|a wordo manda|a wòrdu mandá
ka: ჩამოიჭრა|გადახდა|ჩამოგეჭრათ|გადარიცხეთ|გადაიხადეთ|დახარჯეთ|თქვენ დახარჯეთ|დახარჯე|იყიდეთ|შეიძინეთ|თქვენ გადაიხადეთ|გადაიხადე|გაანაღდეთ|გადარიცხე|chamoichra|chamogechrat|ჩამოიწერა|chamoiwera|chamoitsera|ჩამოგეწერათ|chamogewerat|chamogetserat|ჩამოირიცხა|chamoiricxa|chamoiritskha|ჩამოგერიცხათ|chamogericxat|chamogeritskhat|gadaixadet|gadaikhadet|gadaixade|gadaikhade|გადახდილია|gadaxdilia|gadakhdilia|გადახდა შესრულდა|gadaxda shesrulda|gadakhda shesrulda|გადახდა განხორციელდა|gadaxda ganxorcielda|gadakhda gankhortsielda|გადახდა დასრულდა|gadaxda dasrulda|gadakhda dasrulda|დაფარულია|dafarulia|დაფარეთ|dafaret|daxarjet|dakharjet|daxarje|dakharje|iyidet|iqidet|sheidzinet|gadaricxet|gadaritskhet|gadaricxe|gadaritskhe|გადაირიცხა|gadairicxa|gadairitskha|გადარიცხვა შესრულდა|gadaricxva shesrulda|gadaritskhva shesrulda|გადარიცხვა შესრულებულია|gadaricxva shesrulebulia|gadaritskhva shesrulebulia|გადარიცხვა განხორციელდა|gadaricxva ganxorcielda|gadaritskhva gankhortsielda|გაგზავნეთ|gagzavnet|გაუგზავნეთ|gaugzavnet|გაგზავნე|gagzavne|გაუგზავნე|gaugzavne|გაგზავნილია|gagzavnilia|გაიგზავნა|gaigzavna|თანხა გაგზავნილია|tanxa gagzavnilia|tankha gagzavnilia|თანხა გაიგზავნა|tanxa gaigzavna|tankha gaigzavna|გავიდა|gavida|ანგარიშიდან გავიდა|angarishidan gavida|gaanagdet|gaanaghdet|განაღდდა|ganagdda|ganaghdda|თანხა გაანაღდეთ|tanxa gaanagdet|tankha gaanaghdet|გამოიტანეთ|gamoitanet|გატანილია|gatanilia|თანხა მიუვიდა|tanxa miuvida|tankha miuvida|თქვენი თანხა მიუვიდა|tqveni tanxa miuvida|tkveni tankha miuvida|თანხა მივიდა|tanxa mivida|tankha mivida|ჩამოგჭრათ|chamogchrat|ჩამოგაჭრათ|chamogachrat|ჩამოაჭრა|chamoachra|მოგჭრათ|mogchrat
hy: վճարվել է|ելքագրվել|փոխանցվել է|գանձվել|դուրս է գրվել|դուք ծախսեցիք|ծախսեցիք|գնեցիք|դուք գնեցիք|վճարեցիք|դուք վճարեցիք|կանխիկացրեցիք|փոխանցեցիք|դուք փոխանցեցիք|ուղարկեցիք|դուք ուղարկել եք|ուղարկել եք|դուք փոխանցել եք|դուք վճարել եք|ծախսել եք|կանխիկացրել եք|գնել եք|վճարված է|վճարումը կատարվել է|վճարումը կատարված է|վճարումը հաջողվեց|ծախսվել է|գանձվել է|գանձված է|ելքագրվել է|հանվել է|պահվել է|դեբետագրվել է|մարված է|մարվել է|մուծված է|մուծվել է|ուղարկվել է|փոխանցումը կատարված է|փոխանցումը կատարվել է|փոխանցումը հաջողվեց|կանխիկացվել է|գնում կատարեցիք|գումարը տեղ հասավ|տեղ հասավ|գանձեց|գանձել է|գանձել են|դուրս գրեց|դուրս է գրել
tet: ita selu|ita haruka|deskonta ona|deskonta tiha|deskonta husi|hatun ona|hasai ona|hasai tiha|hasai husi|kobra ona|kobra tiha|kobra taxa|debitadu|debita ona|debitu ona|ita sosa|ita sosa ona|ita gasta|gasta ona|sosa ona|ita foti|ita hasai|foti tiha|ita transfere|ita transfere ona|transfere ona|transfere tiha|ita haruka ona|haruka tiha|manda ona|ita manda|ita selu ona|selu tiha|selu tiha ona|selu ho susesu|pagamentu susesu|pagamentu remata|ita-boot selu|ita-boot haruka|ita-boot foti|ita-boot sosa|ita-boot transfere|ita uza
is: þú eyddir|þú hefur eytt|þú keyptir|þú hefur keypt|þú verslaðir|þú hefur greitt|þú borgaðir|þú hefur millifært|þú tókst út|gjaldfært|var gjaldfært|hefur verið gjaldfært|gjaldfærð|var gjaldfærð|gjaldfærðar|skuldfært|var skuldfært|hefur verið skuldfært|skuldfærð|var skuldfærð|skuldfærðar|greitt|þú greiddir|var greitt|hefur verið greitt|greidd|var greidd|er greidd|hefur verið greidd|greiddur|er greiddur|var greiddur|keypt|þú sendir|þú hefur sent|var sent|millifært|þú millifærðir|var millifært|tekið út|þú hefur tekið út|var tekið út|tekin út|tekin af reikningnum|var tekin af reikningnum|tekið af reikningnum|var tekið af reikningnum|teknar af reikningnum|voru teknar af reikningnum|tekin af|teknar af|tekið af|innheimt|var innheimt|innheimtar|voru innheimtar|innheimtur|eytt|þú notaðir|borgað|þú hefur borgað|var borgað|dregið af|var dregið af|dregin af|dregnar af
be: вы выдаткавалі|выдаткавана|вы патрацілі|вы купілі|вы заплацілі|вы аплацілі|вы знялі|вы адправілі|вы перавялі|аплачана|аплочана|вашай карткай аплачана|аплацілі|аплаціў|заплацілі|спісана|патрачана|знята|пералічана|спісаў|спісала|спісалі|зняў|зняла|знялі
gl: gastaches|gastou vostede|mercaches|compraches|pagaches|retiraches|sacaches|enviaches|transferiches|pagou vostede|acabas de pagar|acabas de comprar|acabas de enviar
tg: шумо харҷ кардед|харҷ кардед|харид кардед|пардохт кардед|шумо пардохт кардед|гузаронидед|фиристодед|харч кардед|харҷ шуд|харч шуд|пардохт шуд|пардохт гузашт|пардохт иҷро шуд|пардохт ичро шуд|супоридед|супорида шуд|гирифта шуд|кам карда шуд|ситонида шуд|нигоҳ дошта шуд|нигох дошта шуд|бароварда шуд|дебет шуд|дебет карда шуд|фиристода шуд|пул фиристода шуд|интиқол додед|интикол додед|интиқол дода шуд|интикол дода шуд|интиқол иҷро шуд|интикол ичро шуд|интиқоли шумо иҷро шуд|интиколи шумо ичро шуд|гузаронида шуд|ҳисоббаробар карда шуд|хисоббаробар карда шуд|ҳисоббаробар шуд|хисоббаробар шуд|харидед|аз ҳисоби шумо гирифта шуд|аз хисоби шумо гирифта шуд|аз корти шумо гирифта шуд|аз корт гирифта шуд|пули нақд гирифтед|пули накд гирифтед|нақд гирифтед|накд гирифтед|пулатон расид|пул расид|пули шумо расид|пулатон ба гиранда расид
te: ఖర్చు చేశారు|మీరు ఖర్చు చేశారు|కొనుగోలు చేశారు|మీరు కొనుగోలు చేశారు|చెల్లించారు|మీరు చెల్లించారు|పంపారు|మీరు పంపారు|విత్‌డ్రా చేశారు|ఖర్చు అయ్యాయి|డెబిట్ అయ్యాయి|డెబిట్ చేయబడింది|డెబిట్ అయింది|వసూలు చేసింది|డెబిట్ చేసింది|కట్ చేసింది
rn: mwakoresheje|mwaguze|mwarishe|mwarungitse
eu: ordaindu duzu|ordaindu dituzu|ordaindu du|kargatu da|kobratu dizugu
tk: tölediňiz|tölendi|sarp etdiňiz|töleg geçdi|töleg kabul edildi|töleg geçirildi|harçladyňyz|harçlandy|aýryldy|tutuldy|tutup alyndy|saklandy|saklanyldy|çykaryldy|iberdiňiz|iberildi|pul iberildi|ugradyldy|pul ugradyldy|ugratdyňyz|geçirdiňiz|geçirimiňiz ýerine ýetirildi|geçirim ýerine ýetirildi|pul geçirildi|hasabyna geçirildi|satyn aldyňyz|hasabyňyzdan alyndy|kartyňyzdan alyndy|kartdan aýryldy|kartyňyzdan tutuldy|hasabyňyzdan saklandy|hasaplaşyk geçdi|hasaplaşygy geçdi|nagt pul berildi|nagt pul aldyňyz|awtomatik alyndy|puluňyz ýetdi|puluňyz gowuşdy|pul ýetdi|tutdy|çykardy
mt: ħallast|tħallset|ġiet iċċarġjata|ibgħatt
gu: ખર્ચ થયા|ખર્ચ થયો|ડેબિટ થયા|ડેબિટ કરવામાં આવ્યા|ચૂકવ્યા|ચૂકવવામાં આવ્યા|ઉપાડ્યા|કાપ્યા|કાપી લીધા|વસૂલ કર્યા|ડેબિટ કર્યા
pa: ਖਰਚ ਹੋਏ|ਖਰਚ ਕੀਤੇ|ਡੈਬਿਟ ਹੋਏ|ਡੈਬਿਟ ਕੀਤੇ ਗਏ|ਕੱਢੇ ਗਏ|ਭੁਗਤਾਨ ਕੀਤਾ|ਕੱਟੇ|ਕੱਟ ਲਏ|ਵਸੂਲੇ
kn: ಖರ್ಚಾಗಿದೆ|ಖರ್ಚು ಮಾಡಲಾಗಿದೆ|ಡೆಬಿಟ್ ಆಗಿದೆ|ಡೆಬಿಟ್ ಮಾಡಲಾಗಿದೆ|ಕಡಿತಗೊಳಿಸಲಾಗಿದೆ|ಕಡಿತವಾಗಿದೆ|ಪಾವತಿಸಲಾಗಿದೆ|ವಸೂಲಿ ಮಾಡಿದೆ|ಡೆಬಿಟ್ ಮಾಡಿದೆ|ಕಡಿತಗೊಳಿಸಿದೆ
ml: ചെലവഴിച്ചു|ചെലവായി|ഡെബിറ്റ് ചെയ്തു|ഡെബിറ്റ് ചെയ്തിരിക്കുന്നു|പിൻവലിച്ചു|അടച്ചു|ഈടാക്കി
ckb: کەمکرایەوە|کەم کرایەوە|خەرج کرا|خەرجکرا|ڕاکێشرا|نێردرا|پارە درا|بڕدرا
`),
  creditDone: lines(`
tk: gelip gowuşdy|gowuşdy|düşdi|pul düşdi|kartyňyza düşdi|hasabyňyza geldi|hasabyňyza geçirildi|size geçirdi|size pul geçirdi|size iberdi|size pul iberdi|gaýtaryldy|gaýtardy|yzyna gaýtaryldy|yzyna gaýtardy|dikeldildi|goşuldy|goýduňyz|nagt goýduňyz|goýuldy|aýlyk hakyňyz geldi|aýlygyňyz geldi|pensiýaňyz geldi|göterim hasaplandy
en: has been credited|has been credit|have been credit|credited with|credited by|credited to|you received|you've received|you have received|has come in|came in|has been paid in|paid in|paid into|has sent you|sent you|just sent you|deposited into|has been deposited|money received|received from|arrived in|landed|refunded to|has refunded|topped up with|you earned|you've earned|you have earned|transfer returned|returned with ref|returned to your|was returned to|funds returned|you got a|you've got a|has landed|just landed|landed in your|has arrived|arrived in your|hit your account|has hit your account|has hit your balance|has hit your wallet|has hit your bank|has hit your pot|has hit your pocket|you got|you've got paid|gone into your|lodged to|lodged into|been lodged|lodgement of|lodgment of|added it to your|added this to your|added them to your|is back on your|is back in your|is back with you|are back on your|are back in your|back on your card|back in your account|back in your wallet|back in your balance|now back on|now back in|has been returned to|have been returned to|returned to you|we've returned|we have returned|we returned|has returned your|returned your|we've refunded|we have refunded|we refunded|have refunded|refunded you|has been refunded|was refunded|were refunded|issued a refund|has issued a refund|issued you a refund|issued a credit|has issued a credit|issued you a credit|credited back|has been credited back|was credited back|now on your credit card|now on your card|now on your debit card|now in your account|now in your balance|now in your wallet|now in your savings|now available in your|is available in your account|is in your account|are in your account|already in your account|already in your wallet|already in your balance|already on your card|has reached your account|has reached your wallet|reached your account|reached your wallet|reached you from|has landed in your|landed on your card|dropped into your|just dropped|has dropped into|popped into your|came into your|has come into your|went into your|has gone into your|paid to you|has paid you|just paid you|paid you back|has paid you back|transferred you|has transferred you|transferred to you|funded your|has funded your|have funded your|has been funded|was funded|capitalised to|capitalized to|has been capitalised|has been capitalized|interest added|interest earned|interest paid|interest credited|interest posted|interest applied|interest has been added|earned interest|you've earned interest|you deposited|you've deposited|you have deposited|you paid in|you've paid in|you have paid in|we've added|we have added|we added|we've credited|we have credited|we credited|we've paid you|we paid you|we've paid|you just received|you just got|you just got paid|you got paid|you've been sent|you have been sent|you were sent|you were paid|was deposited|is deposited|have been deposited|were deposited|was credited|were credited|have been credited|is credited|your cash is in|your money is in|the money's in|money's in|has been loaded to|has been loaded on|was loaded to|was loaded on
es: has recibido|recibiste|te envio|te ha enviado|te transfirio|te llego|se acredito|se abono|se abonaron|se deposito|te depositaron|te depositamos|te devolvimos|te devolvieron|ha recibido|recibio|acreditado|acreditada|abonado|depositado|ingresado|ha ingresado|se ha abonado|reembolsado|devuelto|te enviaron|te transfirieron|se ha recibido|cobraste|has cobrado|cobraste tu|ha cobrado su|has cobrado tu|usted recibió|te han enviado|te han transferido|te han ingresado|has recibido una transferencia|te llegaron|le llegó|le llegaron|te entraron|te entró|te cayó|te cayeron|te abonaron|te ha hecho un bizum|te hizo un bizum|te han hecho un bizum|te hicieron un bizum|te pasó plata|te pasaron plata|te pasó|te han pasado|te ha pasado dinero|te yapeó|te yapearon|te plineó|te plinearon|te mandó|te mandaron|te ha mandado|te han mandado|te giró|te giraron|te transfirió|te ha transferido|te depositó|te ha depositado|te consignó|te consignaron|te regresamos|te regresó|te regresaron|te hemos regresado|te hemos devuelto|te devolvió|te ha devuelto|te han devuelto|te reembolsamos|te hemos reembolsado|te reembolsó|te reembolsaron|te ha reembolsado|te reintegramos|te hemos reintegrado|te reintegró|te reintegraron|te abonamos|te hemos abonado|le hemos abonado|te abonó|te ha abonado|te han abonado|se te abonó|se le abonó|se abonó|se han abonado|te acreditamos|te hemos acreditado|le hemos acreditado|te acreditó|te acreditaron|se te acreditó|se le acreditó|se acreditó|se acreditaron|se ha acreditado|te ingresó|te ingresaron|te ha ingresado|te hemos ingresado|se ha ingresado|se han ingresado|se ingresó|se ingresaron|te envió|te pagó|te pagaron|te ha pagado|te han pagado|recibió|recibimos en tu cuenta|generaste|ganaste intereses|tu dinero creció|tu dinero rindió|tu plata creció|tu plata rindió|rindió|ya está en tu cuenta|ya están en tu cuenta|ya está en su cuenta|ya están en su cuenta|ya lo tienes en tu cuenta|ya los tienes en tu cuenta|ya está en tu tarjeta|ya están en tu tarjeta|de vuelta en tu cuenta|de vuelta en tu tarjeta|de regreso en tu cuenta|de regreso en tu tarjeta|llegó a tu cuenta|llegaron a tu cuenta|ha llegado a tu cuenta|han llegado a tu cuenta|te llegó|te ha llegado|te han llegado|cayó en tu cuenta|entraron a tu cuenta|entró a tu cuenta|entró en tu cuenta|entraron en tu cuenta|registra un abono|registra un depósito|registra un ingreso|registró un abono|registró un depósito|registramos un abono|registramos un depósito|registramos un ingreso|ganaste de rendimientos|ganaste|acabas de recibir|acaba de recibir|acabas de cobrar|acaba de enviarte|acaba de pagarte|acaba de transferirte|te ha plineado|te han plineado|te ha yapeado|te han yapeado|devolvimos|reversamos|te reversamos|te hizo un pago|te realizó un pago|le hizo un pago|le realizó un pago|te hizo una transferencia|te realizó una transferencia|le hizo una transferencia|le realizó una transferencia|hemos añadido|añadimos|restituido|restituida|devuelta|ingresada|ingresadas|ingresados|depositadas|depositados|acreditadas|abonados en|abonadas en|consignada en|consignado en|consignados en
ca: has rebut|s'ha ingressat|abonat|t'ha enviat|heu rebut|ingressada|ingressats|t'ha fet un bizum|us ha fet un bizum|t'ha tornat|us ha tornat|t'han tornat|t'hem tornat|us hem tornat|t'ha retornat|us ha retornat|t'ha fet arribar|us ha fet arribar|t'ha transferit|us ha transferit|t'ha ingressat|us ha ingressat|heu ingressat|has ingressat|hem abonat|t'hem abonat|us hem abonat|hem ingressat|reintegrat|reintegrats|reintegrada|ha entrat al teu compte|han entrat al teu compte|ha entrat al vostre compte|han entrat al vostre compte|ha arribat al teu compte|han arribat al teu compte|s'han ingressat|s'ha abonat|s'han abonat|retornada|bizum rebut|nòmina ingressada|nòmina rebuda|us ha enviat|t'ha pagat|us ha pagat|acabes de rebre|reemborsat|reemborsada|acaba de rebre
pt: recebeu|recebeste|voce recebeu|te enviou|enviou-te|enviou para voce|caiu na conta|foi creditado|foi creditada|entrou|creditamos|recebido|recebida|estornado|devolvemos|foi depositado|você recebeu|você recebeu um pix|crédito em conta|crédito na conta|crédito na sua conta|voltaram para você|voltou para você|voltaram para sua conta|voltou para sua conta|voltaram para a sua conta|voltou para a sua conta|voltaram ao seu saldo|voltou ao seu saldo|voltaram ao seu cartão|voltou ao seu cartão|voltaram para o seu cartão|voltou para o seu cartão|de volta na sua conta|de volta no seu cartão|de volta à sua conta|de volta ao seu cartão|reembolsou|reembolsou-te|reembolsou-lhe|reembolsamos|reembolsámos|reembolsámos-lhe|devolveu|devolveu-te|devolveu-lhe|devolvemos-lhe|devolvemos-te|devolveram|devolveram-lhe|foi devolvido|foi devolvida|foram devolvidos|foram devolvidas|foi reembolsado|foi reembolsada|foram reembolsados|estornou|estornamos|foi estornado|foi estornada|foram estornados|rendeu|renderam|seu dinheiro rendeu|o seu dinheiro rendeu|já está na conta|já está na sua conta|já está na tua conta|já estão na conta|já estão na sua conta|já estão na tua conta|já na sua conta|já na tua conta|já na conta|já estão no teu saldo|já está no teu saldo|já estão no seu saldo|já está no seu saldo|já no seu saldo|já no teu saldo|já disponível na sua conta|já disponíveis na sua conta|envia-lhe|envia-te|enviou-lhe|mandou-te|mandou-lhe|transferiu-te|transferiu-lhe|passou-te|pagou-te|pagou-lhe|depositou-lhe|depositou-te|te mandou|te transferiu|te pagou|te depositou|te fez um pix|fez um pix para você|lhe enviou|lhe transferiu|dinheiro a entrar|entrou dinheiro|entrada de dinheiro|dinheiro na conta|caiu na sua conta|caíram na conta|caíram na sua conta|pingou na conta|pingou na sua conta|entrou na sua conta|entraram na sua conta|entrou na conta|entraram na conta|chegou à sua conta|chegaram à sua conta|chegou na sua conta|chegaram na sua conta|foram creditados|foram creditadas|creditámos|creditou|recebemos o seu depósito|foram depositados|depositou|depositaste|juros creditados|juros pagos|foi abonado|acabou de receber|acaba de receber|acabou de te enviar|acabou de te transferir|adicionámos|adicionamos|acabaste de receber|restituído|restituída|depositada|depositadas|depositados|creditados|creditadas
fr: vous avez recu|tu as recu|t'a envoye|vous a envoye|a ete credite|a ete creditee|a ete verse|a ete versee|avons credite|recus|credites|verses|rembourses|vous avez reçu|tu as reçu|vous a versé|vous ont versé|t'a versé|t'ont versé|vous a viré|vous ont viré|t'a viré|vous a fait parvenir|vous ont fait parvenir|t'a fait parvenir|vous a fait un virement|t'a fait un virement|vous a envoyé|vous ont envoyé|vous a transféré|t'a transféré|vous a payé|t'a payé|vous a remboursé|vous ont remboursé|t'a remboursé|vous rend|vous a rendu|t'a rendu|te rend|vous rembourse|te rembourse|vous retrouvez|tu retrouves|vous récupérez|tu récupères|revenu sur votre|revenus sur votre|revenue sur votre|revenu sur ton|revenus sur ton|revenu sur ta|revenus sur ta|de retour sur votre|de retour sur ton|de retour sur ta|ajouté à votre compte|ajoutée à votre compte|ajoutés à votre compte|ajoutées à votre compte|ajouté à votre solde|ajoutés à votre solde|ajouté sur votre compte|ajoutés sur votre compte|ajouté à ton compte|ajoutés à ton compte|ont été ajoutés|a été ajouté|viennent d'être déposés|vient d'être déposé|viennent d'être crédités|vient d'être crédité|viennent d'être versés|vient d'être versé|viennent d'arriver sur votre|vient d'arriver sur votre|viennent d'arriver sur ton|vient d'arriver sur ton|ont été déposés|déposé sur votre compte|déposés sur votre compte|déposé au compte|déposés au compte|déposé dans votre compte|déposés dans votre compte|a déposé|ont déposé|recrédité|recréditée|recrédités|a été recrédité|a été recréditée|inscrit sur votre compte|inscrite sur votre compte|inscrits sur votre compte|inscrit au crédit|inscrits au crédit|au crédit de votre compte|au crédit de ton compte|se trouve déjà dans votre compte|se trouve dans votre compte|déjà dans votre compte|déjà sur votre compte|déjà sur ton compte|est sur votre compte|sont sur votre compte|est sur ton compte|sont sur ton compte|est tombé|est tombée|sont tombés|est arrivé sur votre|sont arrivés sur votre|est arrivée sur votre|est arrivé sur ton|sont arrivés sur ton|arrivé sur votre compte|arrivés sur votre compte|vous venez de recevoir|tu viens de recevoir|nous avons crédité|nous vous avons crédité|nous vous avons remboursé|nous avons remboursé|nous vous avons versé|nous avons versé|on vous a remboursé|on vous a versé|on t'a remboursé|on t'a versé|avis de crédit|vous avez encaissé|tu as encaissé|encaissé sur votre|émis par|intérêts crédités|intérêts versés|intérêts acquis|vous a été versé|vous ont été versés|vous a été remboursé|vous ont été remboursés|vous a été crédité|vous ont été crédités|vous ont été virés|vous a été viré|vous ont été envoyés|vous avez déposé|tu as déposé|vient de vous envoyer|vient de t'envoyer|vient de vous virer|vient de te virer|vient de vous rembourser|vient de te rembourser|vient d'être créditée|nous avons ajouté|on a ajouté|vous avez crédité votre|vous venez de créditer votre|restitué|restituée
it: hai ricevuto|ti ha inviato|ti ha mandato|e stato accreditato|abbiamo accreditato|ricevuti|accreditati|rimborsati|ti ha trasferito|ha ricevuto|ti manda|ti invia|ti ha fatto un bonifico|ti ha accreditato|ti ha versato|ti ha pagato|ti ha restituito|ti ha rimborsato|ti restituisce|ti rimborsa|ti abbiamo accreditato|ti abbiamo rimborsato|ti abbiamo restituito|ti abbiamo versato|abbiamo rimborsato|è stato accreditato|sono stati accreditati|tornato sulla tua carta|tornati sulla tua carta|tornato sul tuo conto|tornati sul tuo conto|sono tornati|è tornato|è tornata|di nuovo sul tuo conto|di nuovo sulla tua carta|restituito|restituita|restituiti|stornato|stornata|stornati|riaccreditati|riaccreditata|hai appena ricevuto|hai incassato|arrivato sul tuo conto|arrivati sul tuo conto|è arrivato sul|sono arrivati sul|è arrivato lo stipendio|sono arrivati|è arrivato|è arrivata|entrato sul tuo conto|entrati sul tuo conto|versato sul tuo conto|versati sul tuo conto|depositato|depositati|depositata|hai depositato|hai versato|interessi liquidati|interessi accreditati|interessi maturati|stipendio accreditato|stipendio arrivato|bonifico ricevuto|accredito ricevuto|già sul tuo conto|già disponibili sul tuo conto|già disponibile sul tuo conto|abbiamo aggiunto|si e verificato un accredito
ro: ai primit|ti-a trimis|a fost creditat|au intrat|a intrat|incasat|alimentat|primit|ati primit|creditat|creditata|incasare|rambursat|ați primit|ai încasat|ați încasat|primită|primiți|intrat în cont|încasat|încasată|am încasat|a fost alimentat|alimentată|alimentat cu|suplinit|a fost suplinit|suplinită|creditată|am creditat|s-a creditat|virat în contul|ți-a trimis|v-a trimis|ți-a dat|v-a dat|ți-a transferat|v-a transferat|ți-a virat|v-a virat|ți-a plătit|îți trimite|vă trimite|a ajuns în cont|au ajuns în cont|au ajuns pe card|au revenit|a revenit|revenit pe card|revenit în cont|returnat|returnată|returnați|ți-am returnat|v-am returnat|v-am restituit|restituit|restituită|restituiți|rambursată|rambursați|v-a întors|v-a returnat|ți-a returnat|ți-a întors|întors pe card|înapoi pe card|înapoi în cont|din nou în cont|din nou disponibil|din nou disponibili|disponibili din nou|depus|ați depus|ai depus|depusă|depuși|am adăugat|adăugat|adăugată|adăugați|s-a adăugat|bonificat|bonificată
de: haben sie erhalten|hast du erhalten|wurde gutgeschrieben|wurden gutgeschrieben|ist eingegangen|sind eingegangen|hat dir|hat ihnen|zuruckerstattet|erhalten von|eingelangt|ist eingelangt|eingetroffen|ist eingetroffen|hat dir geschickt|hat dir gesendet|hat dir überwiesen|hat Ihnen überwiesen|hat Ihnen gesendet|hast bekommen|du hast bekommen|Sie haben bekommen|bekommen|soeben bekommen|du bekommst|empfangen|du hast empfangen|Sie haben empfangen|sind eingelangt|sind eingetroffen|eingegangen|gutgeschrieben|haben wir gutgeschrieben|schreiben wir gut|gutgebucht|gutgeschrieben worden|zurückgebucht|wurde zurückgebucht|wurden zurückgebucht|auf Ihre Karte zurückgebucht|auf deine Karte zurückgebucht|auf Ihr Konto zurückgebucht|auf dein Konto zurückgebucht|zurückerstattet|wurde zurückerstattet|wurden zurückerstattet|erstattet|wurde erstattet|wurden erstattet|hat dir erstattet|hat Ihnen erstattet|zurückgezahlt|zurücküberwiesen|zurückbekommen|zurückerhalten|wieder auf Ihrer Karte|wieder auf deiner Karte|wieder auf Ihrem Konto|wieder auf deinem Konto|wieder verfügbar|sind wieder da|ist auf dem Konto|ist auf deinem Konto|ist auf Ihrem Konto|sind auf deinem Konto|sind auf Ihrem Konto|Cashback ausbezahlt|Cashback ausgezahlt|Zinsen ausbezahlt|Zinsen ausgezahlt|Kredit ausbezahlt|Kredit ausgezahlt|Darlehen ausgezahlt|Bonus ausgezahlt|Prämie ausgezahlt|Gehalt ausgezahlt|Lohn ausgezahlt|Dividende ausgezahlt|zugeflossen|dir überwiesen|Ihnen überwiesen|Geld erhalten|Zahlung erhalten|Überweisung erhalten|hast erhalten|haben Sie erhalten|wurde eingezahlt|wurden eingezahlt|Sie haben eingezahlt|du hast eingezahlt|bar eingezahlt|mehr auf deinem|mehr auf Ihrem|sind jetzt auf deinem|sind jetzt auf Ihrem|sind jetzt mehr|wir haben deinem konto|deinem konto hinzugefügt|ihrem konto hinzugefügt
nl: ontvangen|bijgeschreven|je hebt ontvangen|heeft je|gestort|teruggestort|heeft je betaald|binnengekomen|gekregen|u hebt ontvangen|je kreeg|u kreeg|is bijgeschreven|zijn bijgeschreven|werd bijgeschreven|toegekomen|is toegekomen|zijn toegekomen|is binnengekomen|zijn binnengekomen|is binnen|zijn binnen|je hebt gekregen|u hebt gekregen|u heeft gekregen|je ontving|u ontving|is teruggestort|zijn teruggestort|werd teruggestort|terugbetaald|is terugbetaald|werd terugbetaald|heeft terugbetaald|heeft je terugbetaald|teruggekregen|je hebt teruggekregen|teruggeboekt|is teruggeboekt|uitgekeerd|is uitgekeerd|zijn uitgekeerd|uitbetaald|is uitbetaald|zijn uitbetaald|staat op je rekening|staat op uw rekening|staan op je rekening|staan op uw rekening|staat op je betaalrekening|staat op je spaarrekening|opnieuw beschikbaar|weer beschikbaar|weer op je rekening|weer op uw rekening|terug op je rekening|terug op uw rekening|toegevoegd aan je saldo|aan je saldo toegevoegd|toegevoegd aan je spaargeld|heeft je tikkie betaald|heeft u betaald|betaalde je tikkie|gecrediteerd|is gecrediteerd|werd gecrediteerd|is gestort|zijn gestort|werd gestort|je hebt gestort|u hebt gestort|u heeft gestort|cash ingestoken|je stak in|ingelegd|vergoed|is vergoed|heeft je overgemaakt|heeft u overgemaakt|we hebben toegevoegd|toegevoegd aan je rekening
af: ontvang|gekrediteer|gestort|inbetaal|terugbetaal|jy het ontvang|jy het geld ontvang|geld ontvang|is inbetaal|inbetaling|is gekrediteer|gedeponeer|is gedeponeer|teruggeplaas|teruggestort|is terugbetaal|vir jou gestuur|aan jou gestuur|vir jou betaal|aan jou betaal|in jou rekening inbetaal|is in jou rekening|is nou in jou rekening|reeds in jou rekening|dis reeds in jou rekening|is terug op|is terug in|is bygevoeg|bygevoeg|by jou spaarrekening gevoeg|by jou rekening gevoeg|gevoeg|is nou beskikbaar|jou geld is terug|het jou betaal|het vir jou betaal
sv: du fick|du har fatt|har kommit in|insatt|mottagit|har skickat|krediterats|satts in|har swishat dig|swishade dig|swishat till dig|du har tagit emot|du mottog|du har mottagit|kommit in|kom in|har satts in|sattes in|satt in|insatta|mottogs|fått|har fått|du har fått|fick|inkommit|har inkommit|har krediterats|krediterad|krediterades|krediterat|återbetalats|har återbetalats|återbetald|återbetalat|återbetalades|återfört|återförts|har återförts|gett tillbaka|tillbaka på ditt konto|tillbaka på kortet|pengar in|är på kontot|är på ditt konto|finns på kontot|finns på ditt konto|är här|lönen är här|lönen är på kontot|utbetald|utbetalt|utbetalats|har betalats ut|betalats ut|betalades ut|skickade dig|har skickat dig|betalade dig|har betalat dig|överförde till dig|insatt på ditt konto|sattes in på ditt konto|har landat|landat på ditt konto|ditt saldo har fyllts på|saldot har fyllts på|ditt konto har fyllts på|vi har lagt till|vi lade till|vi har betalat tillbaka|vi betalade tillbaka|vi har återbetalat|vi återbetalade
nb: du har mottatt|du mottok|har sendt deg|er godskrevet|satt inn|godskrevet|innbetalt|mottatt|har vippset deg|vippset deg|vippset til deg|du fikk|mottok|fått|du har fått|fikk|kommet inn|har kommet inn|kom inn|er satt inn|ble satt inn|satte inn|du satte inn|du har satt inn|ble godskrevet|godskreven|kreditert|er kreditert|ble kreditert|refundert|er refundert|ble refundert|tilbakebetalt|er tilbakebetalt|ble tilbakebetalt|tilbakeført|er tilbakeført|ble tilbakeført|er på konto|er på kontoen|er på kontoen din|på konto|lønna er på konto|lønnen er på konto|utbetalt|er utbetalt|ble utbetalt|sendte deg|betalte deg|har betalt deg|overførte til deg|inn på konto|inn på kontoen|penger inn|tilbake på kortet|tilbake på kontoen|har landet|saldoen er fylt på|saldoen din er fylt på|kontoen er fylt på|vi har lagt til|vi la til|vi har betalt tilbake|vi betalte tilbake|vi har tilbakebetalt|vi tilbakebetalte
da: du har modtaget|du modtog|har sendt dig|er indsat|modtaget|krediteret|indbetalt|godskrevet|du har fået|du fik|modtog|fået|fik|indsat|blev indsat|er blevet indsat|du indsatte|du har indsat|sat ind|er sat ind|blev sat ind|gået ind|er gået ind|indgået|er indgået|er krediteret|blev krediteret|refunderet|er refunderet|blev refunderet|tilbagebetalt|er tilbagebetalt|blev tilbagebetalt|tilbageført|er tilbageført|blev tilbageført|penge retur|penge tilbage|tilskrevet|er tilskrevet|blev tilskrevet|renter tilskrevet|er på kontoen|er på din konto|så er der løn|der er løn|igen til rådighed|er igen til rådighed|sendte dig|betalte dig|har betalt dig|har overført til dig|overførte til dig|tilbage på din konto|tilbage på dit kort|udbetalt|er udbetalt|blev udbetalt|er landet|saldoen er fyldt op|din saldo er fyldt op|kontoen er tanket op|vi har tilføjet|vi tilføjede|vi har betalt tilbage|vi betalte tilbage|vi har tilbagebetalt|vi tilbagebetalte
fi: sait|olet saanut|on hyvitetty|saapunut|vastaanotit|hyvitetty|palautettu|talletettu|olet vastaanottanut|saapui tilille|tilillesi saapui|tilille saapui|on saapunut|saapui|saapui tilillesi|tullut|on tullut|tullut tilille|on tullut tilille|on tullut tilillesi|tuli tilille|tuli tilillesi|hyvitettiin|hyvitimme|on hyvittänyt|on palautettu|palautettiin|palautti|palautti rahasi|on palauttanut|palautunut|on palautunut|on tilillä|on tililläsi|ovat tilillä|maksettu tilillesi|maksettiin tilillesi|on talletettu|talletit|olet tallettanut|talletettiin|lisätty|on lisätty|lisättiin|lisätty saldoosi|lähetti sinulle|on lähettänyt sinulle|siirsi sinulle|maksoi sinulle|kirjattu tilillesi|on kirjattu tilillesi|kirjattiin tilillesi|takaisin tilillä|takaisin kortilla|saldosi on ladattu|tilisi on ladattu|lisäsimme|olemme palauttaneet|palautimme|olemme hyvittäneet
et: laekus|said|krediteeriti|saite|tagastati|kanti teie|sa said|te saite|sulle laekus|teile laekus|laekusid|laekunud|on laekunud|sai kontole|saadud|saabus|saabusid|saabunud|kanti teie kontole|kanti sinu kontole|kanti kontole|kandis sulle|kandis teile|saatis sulle|saatis teile|saadab sulle|saadab teile|maksis sulle|maksis teile|maksis välja|maksti välja|lisati|lisasime|lisatud|lisati sinu säästudele|lisati sinu kontole|lisati teie kontole|krediteeritud|krediteerisime|tagastasime|tagastas|tagastas sulle|tagastatud|on tagastatud|on taas sinu kontol|on taas teie kontol|taas kontol|taas saadaval|taas sinu kontol|jälle kontol|jälle sinu kontol|tagasi kontol|tagasi sinu kontol|tagasi kaardil|on kontol|on sinu kontol|on teie kontol|palk on kontol|palk laekus|panid kontole|panite kontole|tõid kontole|kandis|saatis
lv: sanemti|ieskaitits|jus sanemat|kreditets|sanemat|atmaksats|jūs saņēmāt|tu saņēmi|saņēmi|ieskaitīta|ieskaitītas|ieskaitīta kontā|ieskaitīts kontā|ienākusi|ienācis|saņēmāt|saņemts|saņemta|saņemti|saņemta nauda|ienāca|ieskaitīts|ieskaitīti|ieskaitījām|tika ieskaitīts|pienāca|pienākusi alga|alga ir kontā|alga kontā|nauda ir kontā|iemaksājāt|iemaksāts|iemaksāta|iemaksāti|atgriezts|atgriezta|atgriezti|atgriezām|atgrieza|atmaksāts|atmaksājām|atmaksāja jums|sūta jums|sūta tev|nosūtīja jums|nosūtīja tev|pārskaitīja jums|pārskaitīja tev|jums nosūtīja|jums pārskaitīja|tev nosūtīja|tev pārskaitīja|pievienots|pievienoti|pievienota|pievienojām|pievienoti jūsu krājkontam|pievienoti jūsu kontam|izmaksājām procentus|kreditēts|kreditējām|atkal jūsu kontā|atkal kontā|atkal pieejams|atkal pieejami|atkal pieejama|atpakaļ kontā|atpakaļ kartē|atpakaļ jūsu kontā|atpakaļ jūsu kartē|pārskaitīja|atsūtīja|nosūtīja
lt: gavote|gavai|iskaityta|gauta|ineste|grazinta|kredituota|jūs gavote|gautas|gauti|gautos lėšos|gauta įmoka|gautas pavedimas|įskaityta|įskaityti|įskaitytas|įskaitėme|įskaitytos|įplaukė|įkrito|įkrito alga|įkrito atlyginimas|atėjo pinigai|atėjo atlyginimas|atlyginimas sąskaitoje|alga sąskaitoje|pinigai sąskaitoje|įnešėte|įnešei|įnešta|grąžinta|grąžinti|grąžintas|grąžinome|grąžino|jums grąžino|grąžino jums|grąžintos lėšos|pervedė jums|pervedė tau|jums pervedė|tau pervedė|atsiuntė jums|atsiuntė tau|jums atsiuntė|siunčia jums|siunčia tau|perveda jums|persiuntė jums|išmokėjome|išmokėta|išmokėtos palūkanos|priskaičiavome|priskaičiuota|priskaičiuotos palūkanos|pridėta|pridėjome|vėl jūsų sąskaitoje|vėl sąskaitoje|vėl jūsų kortelėje|vėl kortelėje|vėl galite naudotis|vėl laisvi|vėl pasiekiami|atgal į sąskaitą|atgal į kortelę|atgal sąskaitoje|pervedė|persiuntė|atsiuntė
pl: przeslal ci|przeslala ci|przelal ci|przelala ci|wyslal ci|wyslala ci|przekazal ci|otrzymales|otrzymalas|dostales|dostalas|wplynelo|zasilono|zwrocilismy|przyszedl przelew|wpłynęło|wpłynął|wpłynęła|wpłynęły|otrzymałeś|otrzymałaś|otrzymano|otrzymał Pan|otrzymała Pani|dostałeś|dostałaś|przyszło|przyszedł przelew|przyszły pieniądze|przyszła wypłata|przyszła pensja|przyszła wpłata|jest już na koncie|są już na koncie|już na Twoim koncie|już na koncie|wypłata na koncie|pensja na koncie|wynagrodzenie na koncie|pieniądze na koncie|kasa na koncie|wróciło|wróciły|wrócił|wróciła|zwrócono|zwróciliśmy|zwrócił|zwróciła|zwróciło|zwrócone|zwrócona|zwrócił ci|oddaliśmy|oddano|oddał ci|oddała ci|przelał ci|przelała ci|przesłał ci|przesłała ci|wysłał ci|wysłała ci|przekazał ci|przekazała ci|przesyła ci|wysyła ci|przelewa ci|zapłacił ci|zapłaciła ci|dopisaliśmy|dopisano|dopisane|dopisaliśmy odsetki|dopisano odsetki|wypłaciliśmy odsetki|uznano|uznaliśmy|uznany|uznane|zasilony|zasiliło|zasilił|zasiliła|zasiliłeś|zasiliłaś|wpłaciłeś|wpłaciłaś|wpłacono|wpłacił|wpłaciła|zarobiły|zarobiłeś|zarobiłaś|zarobiło|zarobił|zarobiła|znów dostępne|znowu dostępne|ponownie dostępne|z powrotem na koncie|z powrotem na karcie|z powrotem na Twoim koncie|z powrotem na Twojej karcie|znów na koncie|znów na karcie|dodaliśmy
cs: prijali jste|obdrzeli jste|dorazilo|pripsali jsme|pripsano|prislo|prisly|vratili jsme|obdrzel jsi|dostali jste|dostal jsi|dostala jsi|připsaných|přijatých|bylo připsáno|bylo přijato|připsán|připsána|připsáno|připsány|byl připsán|byla připsána|připsali jsme|připsaly se|přišlo|přišla|přišel|přišly|přišly vám peníze|přišly peníze|přišla výplata|dorazila|dorazily|dorazila výplata|obdržel jste|obdržela jste|obdrželi jste|dostal jste|dostala jste|přijali jsme|přijato|přijatá platba|vloženo|vložil jste|vložila jste|vložili jste|vráceno|vrátili jsme|vrátil vám|vrátila vám|vrátil peníze|vrátila peníze|vrátilo peníze|vrátily se|vám posílá|ti posílá|vám poslal|vám poslala|ti poslal|ti poslala|vám převedl|vám převedla|posílá vám|poslal vám|poslala vám|poslal ti|poslala ti|vám vydělal|vydělal vám|vydělalo|vydělal|vydělaly|vynesl|vynesly|máte zpátky|máte zpět|je zpátky na|je zpět na|jsou zpátky na|zpátky na kartě|zpátky na účtu|zpět na kartě|zpět na účtu|zpět na vašem účtu|opět k dispozici|znovu k dispozici|zase k dispozici|znovu na účtu|zase na účtu|mzda je na účtu|výplata je na účtu|peníze jsou na účtu|peníze máte na účtu|přidali jsme
sk: prijali ste|dostali ste|pripisali sme|pripisane|prislo|prisla|vratili sme|pripisana|obdržali ste|dostal si|dostala si|pripísaných|prijatých|bolo pripísaných|bolo prijatých|pripísaný|pripísaná|pripísané|bol pripísaný|bola pripísaná|bolo pripísané|pripísali sme|prišlo|prišla|prišiel|prišli|prišli vám peniaze|prišli peniaze|dorazilo|dorazila|dorazili|prijali sme|prijaté|prijatá platba|vložené|vložili ste|vložený|vrátené|vrátili sme|vrátil vám|vrátila vám|vám vrátil|vám vrátila|vrátil peniaze|vrátila peniaze|vrátilo|sa vám vrátilo|vrátili sa|vám posiela|ti posiela|vám poslal|vám poslala|ti poslal|ti poslala|posiela vám|poslal vám|poslala vám|poslal ti|poslala ti|vám vyplatil|vám vyplatila|vám vyplatilo|vyplatil vám|vyplatila vám|zarobil|zarobilo|zarobili|vyniesol|máte späť|máte naspäť|je späť na|sú späť na|späť na karte|späť na účte|späť na vašom účte|opäť na účte|opäť na vašom účte|opäť k dispozícii|znovu k dispozícii|znova k dispozícii|znovu na účte|mzda je na účte|výplata je na účte|peniaze sú na účte|peniaze máte na účte|pridali sme
sl: prejeli ste|prejel si|nakazali|knjizeno v dobro|vrnjeno|prispelo|dobili ste|prejela si|prejeto|prejeta|prejet|prispela|prispel|prispeli|prispela plača|prišlo|prišel|prišla|dobil si|dobila si|vplačano|vplačali ste|vplačal si|položili ste|položil si|položila si|položeno|vrnili smo|vrnil|vrnila|vam je vrnil|vam je vrnila|ti je vrnil|ti je vrnila|vrnjena|vrnjen|pripisali smo|pripisali smo vam|pripisano|pripisana|pripisane|dodali smo|nakazal vam je|nakazala vam je|vam je nakazal|vam je nakazala|ti je nakazal|ti je nakazala|vam pošilja|ti pošilja|pošilja vam|pošilja ti|vam je poslal|vam je poslala|ti je poslal|ti je poslala|spet na voljo|znova na voljo|ponovno na voljo|imate spet na voljo|spet na računu|spet na vašem računu|znova na računu|nazaj na računu|nazaj na kartici|je na računu|so na računu|plača je na računu|nakazana na vaš račun|nakazano na vaš račun|nakazan na vaš račun|nakazani na vaš račun|nakazana na tvoj račun|nakazano na tvoj račun
hr: primili ste|primio si|uplaceno|vraceno|stiglo|sjelo|pristiglo|odobren|odobrena|uplatio vam|dobili ste|dobio si|dobila si|primila si|primljeno|primljen|primljena|primljena uplata|primljen priliv|stigla|stigao|stigli|stigla ti je lova|stigao vam je novac|stigla vam je uplata|stigla plaća|stigla plata|stigla zarada|stigle su pare|stigao novac|pristigla|pristigao|uplaćeno|uplaćena je plaća|uplaćena plata|uplaćena zarada|zarada je uplaćena|plata je uplaćena|plaća je uplaćena|vraćeno|vratili smo|vratili smo vam|vratio|vratila|vam je vratio|vam je vratila|ti je vratio|ti je vratila|vam vraća|ti vraća|vraća novac|vraćen|vraćena|vraćeni|sredstva su vraćena|novac je vraćen|pripisali smo|pripisano|pripisana|pripisan|pripisane|dopisali smo|dopisano|dopisana|odobreno|položili ste|položio si|položila si|položeno|položen|vam šalje|ti šalje|šalje vam|šalje ti|vam je poslao|vam je poslala|ti je poslao|ti je poslala|poslao vam je|poslala vam je|poslao ti je|poslala ti je|vam je uplatio|vam je uplatila|ti je uplatio|ti je uplatila|vam je prebacio|vam je prebacila|ti je prebacio|ti je prebacila|leglo|legla|legao|legli|legla je plata|legla plaća|legla zarada|je na računu|ponovo na računu|ponovno na računu|opet na računu|opet je na vašem računu|ponovo je na kartici|ponovo na kartici|ponovno na kartici|opet na kartici|ponovo na raspolaganju|ponovno na raspolaganju|opet na raspolaganju|ponovo dostupno|ponovno dostupno|opet dostupno|natrag na računu|natrag na kartici|nazad na računu|nazad na kartici|zaradili ste kamatu|sjela je plaća|sjela plaća|sjela je lova|dodali smo|imate uplatu|imate novu uplatu|imate priliv|imate novi priliv|imate priljev|imate novi priljev|uplaćena na vaš račun|uplaćena na tvoj račun|uplaćene na vaš račun|uplaćeni na vaš račun|uplaćen na vaš račun
bs: primili ste|uplaceno|vraceno|stiglo|pristiglo|odobren|dobili ste|dobio si|dobila si|primio si|primila si|primljeno|primljen|primljena|primljena uplata|primljen priliv|stigla|stigao|stigli|stigla ti je lova|stigao vam je novac|stigla vam je uplata|stigla plaća|stigla plata|stigla zarada|stigle su pare|stigao novac|pristigla|pristigao|uplaćeno|uplaćena je plaća|uplaćena plata|uplaćena zarada|zarada je uplaćena|plata je uplaćena|plaća je uplaćena|vraćeno|vratili smo|vratili smo vam|vratio|vratila|vam je vratio|vam je vratila|ti je vratio|ti je vratila|vam vraća|ti vraća|vraća novac|vraćen|vraćena|vraćeni|sredstva su vraćena|novac je vraćen|pripisali smo|pripisano|pripisana|pripisan|pripisane|dopisali smo|dopisano|dopisana|odobreno|odobrena|položili ste|položio si|položila si|položeno|položen|vam šalje|ti šalje|šalje vam|šalje ti|vam je poslao|vam je poslala|ti je poslao|ti je poslala|poslao vam je|poslala vam je|poslao ti je|poslala ti je|vam je uplatio|vam je uplatila|ti je uplatio|ti je uplatila|vam je prebacio|vam je prebacila|ti je prebacio|ti je prebacila|leglo|legla|legao|legli|legla je plata|legla plaća|legla zarada|je na računu|ponovo na računu|ponovno na računu|opet na računu|opet je na vašem računu|ponovo je na kartici|ponovo na kartici|ponovno na kartici|opet na kartici|ponovo na raspolaganju|ponovno na raspolaganju|opet na raspolaganju|ponovo dostupno|ponovno dostupno|opet dostupno|natrag na računu|natrag na kartici|nazad na računu|nazad na kartici|zaradili ste kamatu|dodali smo|imate uplatu|imate novu uplatu|imate priliv|imate novi priliv|imate priljev|imate novi priljev|uplaćena na vaš račun|uplaćena na tvoj račun|uplaćene na vaš račun|uplaćeni na vaš račun|uplaćen na vaš račun
cnr: primili ste|uplaceno|vraceno|stiglo|pristiglo|odobren|dobili ste|dobio si|dobila si|primio si|primila si|primljeno|primljen|primljena|primljena uplata|primljen priliv|stigla|stigao|stigli|stigla ti je lova|stigao vam je novac|stigla vam je uplata|stigla plaća|stigla plata|stigla zarada|stigle su pare|stigao novac|pristigla|pristigao|uplaćeno|uplaćena je plaća|uplaćena plata|uplaćena zarada|zarada je uplaćena|plata je uplaćena|plaća je uplaćena|vraćeno|vratili smo|vratili smo vam|vratio|vratila|vam je vratio|vam je vratila|ti je vratio|ti je vratila|vam vraća|ti vraća|vraća novac|vraćen|vraćena|vraćeni|sredstva su vraćena|novac je vraćen|pripisali smo|pripisano|pripisana|pripisan|pripisane|dopisali smo|dopisano|dopisana|odobreno|odobrena|položili ste|položio si|položila si|položeno|položen|vam šalje|ti šalje|šalje vam|šalje ti|vam je poslao|vam je poslala|ti je poslao|ti je poslala|poslao vam je|poslala vam je|poslao ti je|poslala ti je|vam je uplatio|vam je uplatila|ti je uplatio|ti je uplatila|vam je prebacio|vam je prebacila|ti je prebacio|ti je prebacila|leglo|legla|legao|legli|legla je plata|legla plaća|legla zarada|je na računu|ponovo na računu|ponovno na računu|opet na računu|opet je na vašem računu|ponovo je na kartici|ponovo na kartici|ponovno na kartici|opet na kartici|ponovo na raspolaganju|ponovno na raspolaganju|opet na raspolaganju|ponovo dostupno|ponovno dostupno|opet dostupno|natrag na računu|natrag na kartici|nazad na računu|nazad na kartici|zaradili ste kamatu
sr: primili ste|uplaceno|vraceno|stiglo|pristiglo|odobren|примили сте|уплаћено|враћено|добили сте|dobili ste|dobio si|добио си|dobila si|добила си|primio si|примио си|primila si|примила си|primljeno|примљено|primljen|примљен|primljena|примљена|primljena uplata|примљена уплата|primljen priliv|примљен прилив|стигло|stigla|стигла|stigao|стигао|stigli|стигли|stigla ti je lova|стигла ти је лова|stigao vam je novac|стигао вам је новац|stigla vam je uplata|стигла вам је уплата|stigla plaća|стигла плаћа|stigla plata|стигла плата|stigla zarada|стигла зарада|stigle su pare|стигле су паре|stigao novac|стигао новац|пристигло|pristigla|пристигла|pristigao|пристигао|uplaćeno|uplaćena je plaća|уплаћена је плаћа|uplaćena plata|уплаћена плата|uplaćena zarada|уплаћена зарада|zarada je uplaćena|зарада је уплаћена|plata je uplaćena|плата је уплаћена|plaća je uplaćena|плаћа је уплаћена|vraćeno|vratili smo|вратили смо|vratili smo vam|вратили смо вам|vratio|вратио|vratila|вратила|vam je vratio|вам је вратио|vam je vratila|вам је вратила|ti je vratio|ти је вратио|ti je vratila|ти је вратила|vam vraća|вам враћа|ti vraća|ти враћа|vraća novac|враћа новац|vraćen|враћен|vraćena|враћена|vraćeni|враћени|sredstva su vraćena|средства су враћена|novac je vraćen|новац је враћен|pripisali smo|приписали смо|pripisano|приписано|pripisana|приписана|pripisan|приписан|pripisane|приписане|dopisali smo|дописали смо|dopisano|дописано|dopisana|дописана|odobreno|одобрено|одобрен|odobrena|одобрена|položili ste|положили сте|položio si|положио си|položila si|положила си|položeno|положено|položen|положен|vam šalje|вам шаље|ti šalje|ти шаље|šalje vam|шаље вам|šalje ti|шаље ти|vam je poslao|вам је послао|vam je poslala|вам је послала|ti je poslao|ти је послао|ti je poslala|ти је послала|poslao vam je|послао вам је|poslala vam je|послала вам је|poslao ti je|послао ти је|poslala ti je|послала ти је|vam je uplatio|вам је уплатио|vam je uplatila|вам је уплатила|ti je uplatio|ти је уплатио|ti je uplatila|ти је уплатила|vam je prebacio|вам је пребацио|vam je prebacila|вам је пребацила|ti je prebacio|ти је пребацио|ti je prebacila|ти је пребацила|leglo|легло|legla|легла|legao|легао|legli|легли|legla je plata|легла је плата|legla plaća|легла плаћа|legla zarada|легла зарада|je na računu|је на рачуну|ponovo na računu|поново на рачуну|ponovno na računu|поновно на рачуну|opet na računu|опет на рачуну|opet je na vašem računu|опет је на вашем рачуну|ponovo je na kartici|поново је на картици|ponovo na kartici|поново на картици|ponovno na kartici|поновно на картици|opet na kartici|опет на картици|ponovo na raspolaganju|поново на располагању|ponovno na raspolaganju|поновно на располагању|opet na raspolaganju|опет на располагању|ponovo dostupno|поново доступно|ponovno dostupno|поновно доступно|opet dostupno|опет доступно|natrag na računu|натраг на рачуну|natrag na kartici|натраг на картици|nazad na računu|назад на рачуну|nazad na kartici|назад на картици|zaradili ste kamatu|зарадили сте камату|odobren je iznosom|одобрен је износом|odobren iznosom|одобрен износом|na kartici je ponovo|на картици је поново|leglo je|легло је|dodali smo|додали смо|imate uplatu|имате уплату|imate novu uplatu|имате нову уплату|imate priliv|имате прилив|imate novi priliv|имате нови прилив|imate priljev|имате приљев|imate novi priljev|имате нови приљев|uplaćena na vaš račun|уплаћена на ваш рачун|uplaćena na tvoj račun|уплаћена на твој рачун|уплаћена на рачун|uplaćene na vaš račun|уплаћене на ваш рачун|uplaćeni na vaš račun|уплаћени на ваш рачун|uplaćen na vaš račun|уплаћен на ваш рачун
mk: примивте|уплатени|вратени|одобрена|primivte|uplateni|odobrena|уплатена на вашата сметка|уплатени на вашата сметка|уплатено на вашата сметка|уплатена на сметка|примени се|добивте|dobivte|доби пари|dobi pari|примено|primeno|примена|primena|примени|primeni|пристигна|pristigna|пристигнаа|pristignaa|пристигнато|pristignato|уплатена е плата|uplatena e plata|уплатена плата|uplatena plata|легна платата|legna platata|ви уплати|vi uplati|ви испрати|vi isprati|ви префрли|vi prefrli|ви прати|vi prati|ви праќа|vi praka|ви испраќа|vi ispraka|ти испрати|ti isprati|ти уплати|ti uplati|ти прати|ti prati|ти праќа|ti praka|вратено|vrateno|вратена|vratena|vrateni|вративме|vrativme|ви врати|vi vrati|ти врати|ti vrati|врати пари|vrati pari|припишана|pripisana|припишано|pripisano|припишавме|pripisavme|одобрено|odobreno|одобрен|odobren|положивте|polozivte|положено|polozeno|внесовте|vnesovte|повторно на сметката|povtorno na smetkata|повторно на сметка|povtorno na smetka|повторно на картичка|povtorno na karticka|повторно на картичката|povtorno na kartickata|повторно достапни|povtorno dostapni|повторно достапно|povtorno dostapno|назад на сметка|nazad na smetka|назад на картичка|nazad na karticka|е на сметката|e na smetkata|се на сметката|se na smetkata
bg: получихте|постъпиха|постъпи|заверена|възстановена|възстановихме|poluchihte|zaverena|postapi|получи|получено|polucheno|получена|poluchena|получен|poluchen|получени|polucheni|получихме|poluchihme|postapiha|постъпили|postapili|постъпил|postapil|постъпила|postapila|пристигна|pristigna|пристигнаха|pristignaha|заверихме|zaverihme|заверен|zaveren|заверено|zavereno|зачислено|zachisleno|зачислена|zachislena|зачислени|zachisleni|начислихме|nachislihme|начислена|nachislena|начислени|nachisleni|внесохте|vnesohte|внесени|vneseni|внесено|vneseno|ви изпрати|vi izprati|ви изпраща|vi izprashta|ви праща|vi prashta|ти изпрати|ti izprati|ти изпраща|ti izprashta|ти праща|ti prashta|ви преведе|vi prevede|ти преведе|ti prevede|ви прати|vi prati|ти прати|ti prati|възстанови|vazstanovi|vazstanovihme|възстановени|vazstanoveni|възстановено|vazstanoveno|vazstanovena|ви възстанови|vi vazstanovi|върна|varna|върнахме|varnahme|върнати|varnati|върнато|varnato|ви върна|vi varna|ти върна|ti varna|отново са по сметката|otnovo sa po smetkata|отново са по сметката ви|otnovo sa po smetkata vi|отново по сметката|otnovo po smetkata|отново по картата|otnovo po kartata|отново на разположение|otnovo na razpolozhenie|отново налични|otnovo nalichni|обратно по сметката|obratno po smetkata|обратно по картата|obratno po kartata|обратно в сметката|obratno v smetkata|е по сметката|e po smetkata|са по сметката|sa po smetkata|заплатата е по сметката|zaplatata e po smetkata|добавихме|dobavihme
sq: ju morret|keni marre|u kreditua|ju dergoi|u depozitua|u kthye|ke marrë|keni pranuar|pranuat|pranuar|ke pranuar|morët|keni marrë|marrë|ju kanë ardhur para|ju kanë ardhur|të kanë ardhur|kanë ardhur|ka ardhur|erdhën|erdhi|mbërriti|mbërritën|hynë në llogari|hyri në llogari|hyri|hynë|kredituar|u kredituan|është kredituar|depozituar|keni depozituar|ke depozituar|u depozituan|derdhur|u derdh|u derdhën|keni derdhur|rimbursuar|u rimbursua|u rimbursuan|kthyer|u kthyen|ju ktheu|të ktheu|ju kthyem|janë sërish në|është sërish në|sërish në llogari|sërish në kartë|sërish në kartelën|përsëri në llogari|përsëri në kartë|përsëri të disponueshme|ju dërgoi|të dërgoi|ju dërgon|të dërgon|ju ka dërguar|të ka dërguar|ju transferoi|të transferoi|ju ka transferuar|shtuar|u shtua|u shtuan|iu shtua|iu shtuan|ju pagoi|të pagoi|paga ka hyrë|paga hyri|janë sërish në kartelën tuaj|sërish në kartelën tuaj|sërish në llogarinë tuaj
el: λαβατε|ελαβες|πιστωθηκε|πιστωθηκαν|κατατεθηκε|σας εστειλε|επιστραφηκε|εγινε πιστωση|λάβατε|έλαβες|έχετε λάβει|ελήφθη|ελήφθησαν|πιστώθηκε|πιστώθηκαν|πιστώσαμε|πιστωθήκατε|έχει πιστωθεί|κατατέθηκε|κατατέθηκαν|καταθέσατε|κατέθεσες|προστέθηκε|προστέθηκαν|προσθέσαμε|επιστράφηκε|επιστράφηκαν|επιστρέψαμε|σας επέστρεψε|σου επέστρεψε|επέστρεψε|σας έστειλε|σου έστειλε|σας στέλνει|σου στέλνει|σας μετέφερε|σου μετέφερε|σας πλήρωσε|σου πλήρωσε|μπήκαν|μπήκε|μπήκε ο μισθός|μπήκε η μισθοδοσία|ήρθαν χρήματα|ήρθε|ήρθαν|πίσω στην κάρτα|πίσω στην κάρτα σας|πίσω στον λογαριασμό|πίσω στον λογαριασμό σας|ξανά στον λογαριασμό|και πάλι διαθέσιμα|ξανά διαθέσιμα|και πάλι διαθέσιμο
hu: kaptal|kapott|erkezett|jovairtuk|jovairva|visszakaptad|jovairasra kerult|beerkezett|visszateritettuk|ön kapott|érkezett|érkezett számlájára|megérkezett a fizetésed|megérkezett a fizetése|megjött a fizetésed|megjött a fizetése|megjött a béred|beérkezett|jóváírtunk|jóváírtuk|jóváírva|jóváírásra került|kaptál|pénzt kaptál|visszatérített|visszatérítettük|visszatérítettünk|visszatérítve|visszakapta|visszakaptál|visszautaltuk|visszautalva|visszaérkezett|utalt neked|küldött neked|küld neked|utalt önnek|küldött önnek|átutalt neked|utal neked|megtakarításod nőtt|nőtt|gyarapodott|kamatozott|újra a számládon|újra a számláján|ismét a számládon|ismét a számláján|újra a kártyádon|újra a kártyáján|ismét elérhető|újra elérhető|újra felhasználható|visszakerült|visszakerült a számládra|visszakerült a kártyádra|befizettél|befizettük a számlájára|hozzáadtunk|hozzáadtuk
ru: вам перевели|вы получили|поступил|поступили|вам вернули|начислили|получено|вернули|vy poluchili|postupil|postupili|зачислили|зачислены|зачислено|зачислен|зачислена|poluchen perevod|получен перевод|увеличен на|пополнен на|пополнена на|zachislili|zachislen|zachisleny|poluchen platezh|получен платеж|polucheno|вам пришло|вам пришёл|вам поступил|вам поступило|вам перевел|vam perevel|вам перевела|vam perevela|перевел вам|perevel vam|перевела вам|perevela vam|перевели вам|pereveli vam|vam pereveli|перевел|perevel|перевела|perevela|перевел(а)|perevel(a)|перевел(а) вам|perevel(a) vam|прислал вам|prislal vam|прислала вам|prislala vam|прислали вам|prislali vam|вам прислал|vam prislal|вам прислала|vam prislala|вам прислали|vam prislali|отправил вам|otpravil vam|отправила вам|otpravila vam|вам отправил|vam otpravil|вам отправила|vam otpravila|скинул вам|skinul vam|скинула вам|skinula vam|вам скинули|vam skinuli|вам скинул|vam skinul|вам скинула|vam skinula|вам пришли|vam prishli|вам пришли деньги|vam prishli dengi|пришли деньги|prishli dengi|деньги пришли|dengi prishli|вам пришел перевод|vam prishel perevod|пришел перевод|prishel perevod|вам поступил перевод|vam postupil perevod|вам поступили деньги|vam postupili dengi|на счет поступило|na schet postupilo|на счет поступили|na schet postupili|на карту поступило|na kartu postupilo|пришла зарплата|prishla zarplata|зарплата пришла|zarplata prishla|зарплата на карте|zarplata na karte|зарплата на счете|zarplata na schete|деньги на счете|dengi na schete|деньги на карте|dengi na karte|вы внесли|vy vnesli|внесены наличные|vneseny nalichnye|приняли наличные|prinyali nalichnye|priniali nalichnye|наличные приняты|nalichnye prinyaty|nalichnye priniaty|вернул|vernul|вернула|vernula|vernuli|вернулись|vernulis|вернулось|vernulos|вернул вам|vernul vam|вернула вам|vernula vam|вернули вам|vernuli vam|vam vernuli|вам вернул|vam vernul|вам вернула|vam vernula|деньги вернулись|dengi vernulis|возвращены|vozvrascheny|vozvrashcheny|средства возвращены|sredstva vozvrascheny|sredstva vozvrashcheny|деньги возвращены|dengi vozvrascheny|dengi vozvrashcheny|возвращаем|vozvraschaem|vozvrashchaem|мы вернули|my vernuli|снова на счете|snova na schete|снова на вашем счете|snova na vashem schete|снова на карте|snova na karte|снова на вашей карте|snova na vashey karte|snova na vashei karte|снова доступны|snova dostupny|снова доступно|snova dostupno|обратно на карту|obratno na kartu|обратно на счет|obratno na schet|обратно на карте|obratno na karte|выплатили|vyplatili|выплатили проценты|vyplatili procenty|vyplatili protsenty|мы начислили|my nachislili|начислены проценты|nachisleny procenty|nachisleny protsenty|начислены|nachisleny|начислена|nachislena|начислен доход|nachislen dohod|nachislen dokhod|зачислены проценты|zachisleny procenty|zachisleny protsenty|добавили на счет|dobavili na schet|добавлено на счет|dobavleno na schet|кредитовано|kreditovano|кредитован|kreditovan|вы заработали|vy zarabotali|доход зачислен|dohod zachislen|dokhod zachislen|выплачено|vyplacheno|выплачен|vyplachen|выплачены|vyplacheny|выплачена|vyplachena|средства доступны|sredstva dostupny|деньги доступны|dengi dostupny|средства снова доступны|sredstva snova dostupny|мы добавили|my dobavili|поступила оплата|postupila oplata|поступила плата|postupila plata|поступила оплата от|postupila oplata ot|поступление оплаты|postuplenie oplaty
uk: ви отримали|надійшло|зараховано|вам переказали|повернуто|вам надіслали|надійшли|вам надійшло|вам надійшов|зарахована|зарахований|зараховані|zarakhovana|zarakhovano|zarahovano|zarahovana|вам переказав|vam perekazav|вам переказала|vam perekazala|переказав вам|perekazav vam|переказала вам|perekazala vam|переказали вам|perekazaly vam|переказав|perekazav|переказала|perekazala|переказав(ла)|perekazav(la)|надіслав вам|nadislav vam|надіслала вам|nadislala vam|надіслали вам|nadislaly vam|вам надіслав|vam nadislav|вам надіслала|vam nadislala|вам скинули|vam skynuly|вам скинув|vam skynuv|вам скинула|vam skynula|вам скинули гроші|vam skynuly hroshi|скинув вам|skynuv vam|скинула вам|skynula vam|вам прийшли гроші|vam pryyshly hroshi|прийшли гроші|pryyshly hroshi|вам прийшли|vam pryyshly|вам прийшов|vam pryyshov|вам прийшло|vam pryyshlo|гроші прийшли|hroshi pryyshly|гроші на рахунку|hroshi na rakhunku|гроші на картці|hroshi na karttsi|зарплата на картці|zarplata na karttsi|зарплата на рахунку|zarplata na rakhunku|зарплата прийшла|zarplata pryyshla|прийшла зарплата|pryyshla zarplata|на рахунок надійшло|na rakhunok nadiyshlo|на рахунок надійшли|na rakhunok nadiyshly|на картку надійшло|na kartku nadiyshlo|внесено готівку|vneseno hotivku|внесено|vneseno|ви внесли|vy vnesly|прийняли готівку|pryynyaly hotivku|готівку прийнято|hotivku pryynyato|повернув|povernuv|повернула|povernula|повернули|povernuly|повернув вам|povernuv vam|повернула вам|povernula vam|повернули вам|povernuly vam|вам повернули|vam povernuly|вам повернув|vam povernuv|вам повернула|vam povernula|повернулися|povernulysya|повернулось|povernulos|повернуті|povernuti|повернені|poverneni|кошти повернуто|koshty povernuto|кошти повернено|koshty poverneno|кошти на картці|koshty na karttsi|кошти на рахунку|koshty na rakhunku|знову на рахунку|znovu na rakhunku|знову на вашому рахунку|znovu na vashomu rakhunku|знову на картці|znovu na karttsi|знову на вашій картці|znovu na vashiy karttsi|знову доступні|znovu dostupni|назад на картку|nazad na kartku|назад на рахунок|nazad na rakhunok|нараховано|narakhovano|нараховані|narakhovani|нараховано відсотки|narakhovano vidsotky|нарахували|narakhuvaly|виплачено|vyplacheno|виплачені|vyplacheni|виплатили|vyplatyly|кредитовано|kredytovano|кредитований|kredytovanyy|ми додали|my dodaly|надійшла оплата|nadiyshla oplata|надійшла плата|nadiyshla plata|надійшов платіж|nadiyshov platizh
kk: түсті|есептелді|сізге аударды|қайтарылды|салынды|сізге жіберді|сізге түсті|тусти|келіп түсті|келип тусти|келди|сізге ақша салды|сизге акша салды|ақша салды|акша салды|сізге ақша жіберді|сизге акша жиберди|сізге ақша аударды|сизге акша аударды|сизге жиберди|сизге аударды|қайтарды|кайтарды|ақшасын қайтарды|акшасын кайтарды|ақшаңызды қайтарды|акшанызды кайтарды|қайта жазылды|кайта жазылды|шотқа қайтарылды|шотка кайтарылды|картаңызға қайтарылды|картанызга кайтарылды|шотыңызға қайтарылды|шотынызга кайтарылды|шотыңызға түсті|шотынызга тусти|картаңызға түсті|картанызга тусти|шотқа түсті|шотка тусти|картаға түсті|картага тусти|енгіздіңіз|енгиздиниз|қолма-қол енгіздіңіз|колма-кол енгиздиниз|шотқа салдыңыз|шотка салдыныз|салдыңыз|салдыныз|толыктырдыныз|қосылды|косылды|сыйақы есептелді|сыйакы есептелди|жалақыңыз түсті|жалакыныз тусти|жалақы түсті|жалакы тусти|зейнетақыңыз түсті|зейнетакыныз тусти|кредиттелді|кредиттелди|ақша алдыңыз|акша алдыныз|аударым алдыңыз|аударым алдыныз
ky: түштү|алдыңыз|чегерилди|кайтарылды|сизге которду|сизге жөнөттү|келип түштү|келип тушту|тушту|келди|капчыгыңыз толду|капчыгыныз толду|сизге жонотту|сизге акча жөнөттү|сизге акча жонотту|сизге акча которду|кайтарды|акчаңызды кайтарды|акчанызды кайтарды|кайра кошулду|кайра түштү|кайра тушту|кошулду|киргиздиңиз|киргиздиниз|накталай киргиздиңиз|накталай киргиздиниз|толуктадыныз|пенсияңыз түштү|пенсияныз тушту|айлыгыңыз түштү|айлыгыныз тушту|эсебиңизге түштү|эсебинизге тушту|картаңызга түштү|картанызга тушту|пайыз эсептелди|эсебиңиз толду|эсебиниз толду
uz: tushdi|oldingiz|sizga yubordi|hisobingizga tushdi|тушди|олдингиз|қайтарилди|qaytarildi|kelib tushdi|qabul qildingiz|sizga o'tkazdi|келиб тушди|ҳисобингизга тушди|kartangizga tushdi|картангизга тушди|kirim qilindi|кирим қилинди|сизга юборди|sizga jo'natdi|sizga jonatdi|сизга жўнатди|sizga pul yubordi|сизга пул юборди|sizga pul jo'natdi|sizga pul jonatdi|сизга пул жўнатди|sizga otkazdi|сизга ўтказди|sizga pul o'tkazdi|sizga pul otkazdi|сизга пул ўтказди|pul jo'natdi|pul jonatdi|пул жўнатди|қабул қилдингиз|qaytardi|қайтарди|qaytarib berildi|қайтариб берилди|kartangizga qaytardi|картангизга қайтарди|hisobingizga qaytarildi|ҳисобингизга қайтарилди|qayta tiklandi|қайта тикланди|tiklandi|тикланди|kiritildi|киритилди|naqd pul kiritildi|нақд пул киритилди|hisobga kiritildi|ҳисобга киритилди|keshbek hisoblandi|кешбек ҳисобланди|foiz hisoblandi|фоиз ҳисобланди|qo'shildi|qoshildi|қўшилди|ish haqingiz tushdi|иш ҳақингиз тушди|maoshingiz tushdi|маошингиз тушди|pensiyangiz tushdi|пенсиянгиз тушди
az: aldiniz|daxil oldu|yatirildi|qaytarildi|hesaba daxil olub|kocurub|pul aldınız|qəbul etdiniz|sizə göndərildi|sizə köçürüldü|hesabınıza köçürüldü|hesabınıza mədaxil edildi|mədaxil edildi|mədaxil olundu|mədaxil edilib|mədaxil olunub|mədaxil edilmişdir|mədaxil oldu|sizə qaytardı|geri qaytardı|geri qaytarıldı|qaytardı|daxil olub|daxil edildi|daxil edilib|hesabınıza daxil oldu|kartınıza daxil oldu|sizə göndərdi|sizə pul göndərdi|sizə yolladı|sizə pul yolladı|sizə köçürdü|pul yolladı|köçürmə aldınız|qaytarıldı|qaytarılıb|geri qaytarılıb|bərpa edildi|bərpa olundu|bərpa edilib|hesabınıza yazıldı|kartınıza yazıldı|hesabınıza qaytarıldı|kartınıza qaytarıldı|əlavə etdiniz|nağd əlavə etdiniz|balansınız artdı|balansınız artırıldı|balansınıza əlavə olundu|hesabınıza əlavə olundu|əmək haqqınız daxil oldu|əmək haqqınız hesabınızdadır|maaşınız daxil oldu|maaşınız yatırıldı|maaşınız köçürüldü|pensiyanız daxil oldu|kredit edildi|hesabınıza hesablandı
tr: aldiniz|size gonderdi|hesabiniza yatti|yatirildi|gelen havale|gelen eft|gelen fast|iade edildi|hesabiniza para geldi|yatmistir|gelmistir|gonderdi|para aldınız|para aldın|sana para gönderdi|size para gönderdi|hesabına para geldi|cashback kazandın|cashback kazandınız|iade kazandın|iade kazandınız|para iadesi kazandın|para iadesi kazandınız|bakiyene eklendi|bakiyenize eklendi|cüzdanına eklendi|cüzdanınıza eklendi|hesabına eklendi|hesabınıza eklendi|bakiyene yansıdı|bakiyenize yansıdı|hesabına yansıdı|hesabınıza yansıdı|kartınıza yansıdı|kartına yansıdı|hesabına geçti|hesabınıza geçti|hesabına geçmiştir|hesabınıza geçmiştir|hesabına ulaştı|hesabınıza ulaştı|hesabınıza ulaşmıştır|hesabına geldi|hesabınıza geldi|hesabınıza gelmiştir|hesabına yattı|hesabınıza yattı|hesabınıza yatmıştır|hesabına yatırıldı|hesabınıza yatırıldı|hesabınıza yatırılmıştır|hesabına düştü|hesabınıza düştü|kartına düştü|hesabına giriş yaptı|hesabınıza giriş yaptı|hesabına para girdi|hesabınıza para girdi|para girişi oldu|para girişi yapıldı|alacak kaydedildi|alacak kaydedilmiştir|alacaklandırıldı|alacaklandırılmıştır|alacak yazıldı|iade edilmiştir|iade ettik|iade etti|iade alındı|iade alınmış|iade alınmıştır|iade yapıldı|iade yapılmıştır|iadeniz yapıldı|iadeniz yapılmıştır|iadeniz gerçekleşti|iaden geldi|iaden yapıldı|iade gerçekleşti|geri yüklendi|geri yüklenmiştir|geri ödendi|geri geldi|paran geri geldi|paranız geri geldi|geri yatırıldı|geri yansıdı|hesabına geri döndü|kartına geri döndü|kartınıza geri döndü|sana gönderdi|size gönderdi|sana yolladı|size yolladı|sana para yolladı|size para yolladı|sana havale yaptı|sana aktardı|size aktardı|maaşın yattı|maaşınız yattı|maaşınız yatmıştır|maaşın hesabında|maaşınız hesabınızda|maaşınız yatırıldı|maaşınız yatırılmıştır|maaş ödemeniz yapıldı|emekli maaşın yattı|emekli maaşınız yattı|para yatırdın|para yatırdınız|nakit yatırıldı|nakit yatırdınız|nakit yatırdın|para yatırıldı|para yatırılmıştır|kazandırdı|faiz eklendi|faiz yansıdı|faiz yatırıldı|faiz işlendi|faiz ödendi|getiri eklendi|getirin eklendi|borcundan düşülmüştür|borcundan düşüldü|borcunuzdan düşüldü|borcunuzdan düşülmüştür|kartınızın borcundan düşülmüştür|kart borcundan düşüldü
mn: орлоо|орлого орлоо|хүлээн авлаа|orlogodloo|нэмэгдлээ|та хүлээн авлаа|таны дансанд орлоо|хүлээж авлаа|орж ирлээ|шилжүүлэг хүлээн авлаа|orloo|орсон|orson|orj irlee|буулаа|buulaa|буусан|buusan|цалин буулаа|tsalin buulaa|дансанд орлоо|dansand orloo|дансанд орсон|dansand orson|картад орсон|kartad orson|картад тань орсон|kartad tani orson|nemegdlee|нэмэгдсэн|nemegdsen|буцаалаа|butsaalaa|мөнгийг буцаалаа|mungiig butsaalaa|буцаагдлаа|butsaagdlaa|буцаагдсан|butsaagdsan|буцаан олгогдлоо|butsaan olgogdloo|буцаан орлоо|butsaan orloo|эргэн байршлаа|ergen bairshlaa|байршлаа|bairshlaa|тушаалаа|tushaalaa|тушаасан|tushaasan|бэлнээр тушаалаа|belneer tushaalaa|huleen avlaa|хүү нэмэгдлээ|huu nemegdlee|хүү бодогдлоо|huu bodogdloo|танд явууллаа|tand yavuullaa|танд илгээлээ|tand ilgeelee|танд шилжүүллээ|tand shiljuullee|мөнгө хүлээн авлаа|mungu huleen avlaa|shiljuuleg huleen avlaa|цалин авлаа|tsalin avlaa|цалингаа авлаа|tsalingaa avlaa
ar: استلمت|وصلك|وصلتك|تم استلام|لقد استلمت|تم اضافه|حصلت علي|تلقيت|تم ايداع|اودعنا|تم الاضافه|اضيف الي حسابك|اضفنا|ارسل لك|حول اليك|تم تحويل راتبك|تم ايداع راتبك|تم رد|دائن|لقد تلقيت|وصلك تحويل|وصلتك حوالة|وصلك مبلغ|توصلتم|توصلت|توصلتو|توصلتي|جاتك|جتك|جاتكم|جاءتك|جاءك|جاءتكم|جاءكم|جالك|جتلك|جاتلك|اجاك|اجتك|اجاكم|وصلكم|وصلتكم|وصللك|وصلتلك|نزل راتبك|نزل الراتب|نزل في حسابك|نزل لحسابك|نزل بحسابك|نزلت بحسابك|نزلت في حسابك|تم تنزيل|دخل حسابك|دخلت حسابك|دخل لحسابك|دخل في حسابك|دخلت لحسابك|دخلت محفظتك|دخل محفظتك|دخل لمحفظتك|ارتفع رصيدكم|ارتفع رصيدك|رصيدكم ارتفع|رصيدك ارتفع|زاد رصيدك|رصيدك زاد|تم ضخ|اعاد اليك|اعاد اليكم|اعاد لك|اعاد لكم|اعاد متجر|اعاد المتجر|اعاد التاجر|اعاد مبلغ|اعادت لك|اعادت اليك|ارجع لك|ارجع لكم|ارجع اليك|ارجعت لك|رجع لك|رجعت لك|رجع لكم|رجعنا لك|رجعنالك|رد لك|رد لكم|رجعتلك|رجعلك|رجعت لبطاقتك|رجع لبطاقتك|رجع لحسابك|رجعت لحسابك|رجعت الفلوس|رجعت فلوسك|فلوسك رجعت|عاد الي حسابك|عادت الي بطاقتك|عادت الي حسابك|عاد الي بطاقتك|استرجعتم|استرجعت|استرجعتي|استرجعتو|اعيد|اعيدت|اعيد قيد|تمت اعاده مبلغ|تم اعاده مبلغ|اودعت|اودعتم|اودعتي|وضعتم|وضعتي|حطيت|حطيتو|اضيفت|انضاف|انضافت|اتضاف|اتضافت|قيد لحسابك|قيد لحسابكم|قيد في حسابك|قيد في حسابكم|قيدت لحسابك|قيدت لحسابكم|قيدت في حسابك|قيدت في حسابكم|تم القيد لحسابكم|تم القيد لحسابك|حول لكم|حول اليكم|حولت اليك|حولت لك|حولك|حوللك|حولتلك|بعتلك|بعتلكم|بعثلك|بعث لك|بعث لكم|بعت لك|بعثت لك|ارسل لكم|ارسل اليك|ارسل اليكم|ارسلت لك|ارسلت اليك|رسلك|رسل لك|رسلتلك|دزلك|دزتلك|دز لك|طرش لك|طرشت لك|صيفط ليك|صيفطت ليك|صيفطلك|سيفط ليك|استلمتم|استلمتي|تسلمت|تسلمتم|قبضت|قبضتم|قبضتي|دفع لك|دفعت لك|دفعلك|دفعتلك|تم صرف راتبك|تم صرف الراتب|صرف راتبك|تم الآن إضافة|تم الآن إيداع|تم الآن استلام|تم للتو إضافة|تم للتو إيداع|تم للتو استلام|تم بنجاح إضافة|تم بنجاح إيداع|تم بنجاح استلام|أعدنا|أعدنا إليك|أعدنا لك|أرجعنا|أرجعنا لك|أرجعنا إليك|رجعنا لحسابك
fa: واريز شد|واريز به|دريافت كرديد|به حساب شما واريز|اضافه شد|عودت|برگشت داده شد|شما دریافت کردید|نشست تو حسابت|نشست به حسابت|به حسابت نشست|به حسابت اومد|اومد تو حسابت|به حسابت واریز شد|به کارتت واریز شد|به کارت شما واریز شد|منظور شد|منظور گردید|افزوده شد|افزوده گردید|اضافه گردید|برگرداند|برگرداندند|برگردانده شد|به کارتت برگشت|به حسابت برگشت|به کارت شما برگشت|به حساب شما برگشت|مسترد شد|مسترد گردید|مسترد کرد|مسترد نمود|عودت داد|عودت یافت|برات پول فرستاد|برایت پول فرستاد|برای شما پول فرستاد|برای تان پول فرستاد|برایتان پول فرستاد|برات فرستاد|برایت فرستاد|برای شما فرستاد|برای تان فرستاد|برات واریز کرد|برات کارت به کارت کرد|به شما پرداخت کرد|به شما انتقال داد|به شما روان کرد|برای شما روان کرد|برای تان روان کرد|دریافت کردی|حقوقت واریز شد|حقوقتان واریز شد|معاش شما رسید|معاش تان رسید|معاش شما جمع شد|سپرده شد
ur: موصول|جمع کر دیے|کریڈٹ|بھیجے ہیں|واپس کر دیے|آپ کو موصول ہوئے|موصول ہوئے|آپ کو ملے|وصول ہوئے|جمع ہوئے|آپ کے اکاؤنٹ میں جمع|موصول ہوئی|موصول ہو گئے|وصول ہوئی|وصول ہو گئے|وصول ہو گئی|جمع ہو گئی|جمع کر دیے گئے|جمع کرائے|جمع کروائے|شامل کر دیا گیا|شامل کر دیے گئے|شامل ہو گئے|لوٹا دیے|لوٹا دیے گئے|لوٹا دی گئی|واپس کر دیے گئے|واپس کر دی گئی|واپس آ گئی|واپس آ گئے|واپس مل گئے|واپس ملے|آپ کو بھیجے|آپ کو بھیج دیے|آپ کو مل گئے|کریڈٹ ہوئے|کریڈٹ ہو گئے|کریڈٹ کیے گئے|کریڈٹ کر دیے گئے|تنخواہ آ گئی|تنخواہ آگئی|a gaye hain|aa gaye hain|aa gaye|a gaye|mil gaye|aap ko bheje|jama huay|jama hue|wapas kar diye|wapas mil gaye|wapas a gaye|wapas aa gaye|mosool huay|wusool hue|wusool huay
he: קיבלת|זוכה|זוכית|הופקד|הופקדו|נכנס|נכנסו|הוחזר|התקבל|התקבלה|העביר לך|שלח לך|חזרו לכרטיס|חזר לכרטיס|חזרו לחשבון|חזר לחשבון|חזרו לכרטיסך|חזרו לחשבונך|חזר לחשבונך|הוחזרו|הוחזר לכרטיס|הוחזר לחשבונך|הושב|הושבו|החזיר לך|החזירה לך|החזירו לך|זיכינו|זיכתה|זיכה|חשבונך זוכה|כרטיסך זוכה|נזקף|נזקפו|נזקפה|נוספו לחשבון|נוספו לחשבונך|נוספו ליתרה|נוסף ליתרה|נוסף לחשבונך|התווספו|התווסף|קיבלתם|הגיעו לחשבונך|הגיע לחשבונך|נכנסו לחשבונך|נכנס לחשבונך|נכנסה לחשבונך|הופקדו בחשבונך|הפקדתם|המשכורת נכנסה|משכורתך הופקדה|העביר אליך|העבירה אליך|העבירו לך|שלחה לך|שלחו לך|שילם לך|שילמה לך|נתקבל|נתקבלה|נתקבלו|התקבלו|התקבלה העברה|נקלטה הפקדה|נקלט זיכוי|ההפקדה נקלטה
hi: जमा किए गए|क्रेडिट|प्राप्त हुए|आपको मिले|जमा हुए|प्राप्त|क्रेडिट किए|वापस किए|आपको प्राप्त हुए|आपके खाते में आए|मिला|मिले|मिली|मिल गए|मिल गया|आए|आया|आ गए|आ गया|आ गई|जमा हो गए|जमा हो गया|जमा कर दिए गए|जमा हुई|जोड़ा गया|जोड़े गए|जोड़ दिया गया|जोड़ दिए गए|जुड़ गए|लौटा दिए गए|लौटाए गए|लौटाया गया|लौटा दिया गया|वापस कर दिए गए|वापस आ गए|वापस किए गए|वापस मिल गए|वापस कर दिया गया|वापस मिले|वापस आए|क्रेडिट हुए|क्रेडिट हो गए|क्रेडिट किया गया|क्रेडिट किए गए|प्राप्त हुआ|प्राप्त हुई|प्राप्त किए|aa gaye|aa gaya|aaye|mile|mila|mil gaye|mil gaya|jama hue|jama hua|jama kiya gaya|jama ho gaya|wapas kar diye|wapas aa gaye|wapas mile|wapas kiye gaye|credit kiya gaya|credit kiye gaye|credit ho gaya|prapt hue|prapt hua|jod diye gaye|jode gaye|aapko mile
mr: जमा|क्रेडिट|मिळाले|वर्ग झाला|वर्ग झाले|वर्ग करण्यात आला|वर्ग करण्यात आले|जमा केली|जमा झाला|जमा करण्यात आली|जमा करण्यात आला|समाविष्ट केले|समाविष्ट झाले|आले आहेत|परत केले|परत करण्यात आले|परत मिळाले|परत आले|परत जमा|स्वीकारली|स्वीकारले|मिळाला|मिळाली|मिळाले आहेत|क्रेडिट झाले|क्रेडिट करण्यात आले|aale aahet|aale|milale|jama zale|jama kele|parat aale|parat milale|परत दिले|परत देण्यात आले
ne: क्रेडिट|जम्मा भएको|प्राप्त गर्नुभयो|प्राप्त भयो|थपिएको|तपाईंले प्राप्त गर्नुभयो|आइपुग्यो|आयो|आएको छ|हालिदिएको छ|हालियो|हालिएको छ|जम्मा गरियो|जम्मा भएको छ|थपियो|थपिएको छ|थपिदिएको छ|फिर्ता आयो|फिर्ता गरियो|फिर्ता भयो|फिर्ता गरिएको छ|फिर्ता पाउनुभयो|फर्काइदिएको छ|फर्काइयो|फर्काइएको छ|पाउनुभयो|प्राप्त|क्रेडिट भयो|क्रेडिट गरियो|क्रेडिट गरिएको छ|jamma bhayo|jamma gariyo|credit bhayo|aayo|prapta bhayo
bn: জমা হয়েছে|ক্রেডিট|পেয়েছেন|গ্রহণ|যোগ হয়েছে|ফেরত|আপনি পেয়েছেন|আপনি গ্রহণ করেছেন|জমা হলো|জমা পড়েছে|এসেছে|এলো|পেলেন|পাওয়া গেছে|গ্রহণ করা হয়েছে|যুক্ত হয়েছে|যোগ করা হয়েছে|যুক্ত করা হয়েছে|ক্রেডিট হয়েছে|ক্রেডিট করা হয়েছে|ফেরত এসেছে|ফেরত পেয়েছেন|ফেরত দেওয়া হলো|ফেরত দেয়া হয়েছে|joma hoyeche|joma kora hoyeche|credit hoyeche|credit kora hoyeche|eseche|peyechen|ferot eseche
ta: வரவு|கிரெடிட்|பெறப்பட்டது|பெற்றீர்கள்|நீங்கள் பெற்றீர்கள்|வந்துள்ளது|வந்தது|வந்து சேர்ந்தது|சேர்க்கப்பட்டது|சேர்க்கப்பட்டுள்ளது|வரவு வைக்கப்பட்டது|வரவு வைக்கப்பட்டுள்ளது|திரும்பக் கிடைத்தது|திருப்பித் தந்தது|திருப்பி அளிக்கப்பட்டது|திரும்ப வந்தது|கிடைத்தது|டெபாசிட் ஆனது|கிரெடிட் செய்யப்பட்டது|கிரெடிட் ஆனது|உங்கள் கணக்கில் உள்ளது|இப்போது உங்கள் கணக்கில்|vandhullathu|vanthullathu|varavu vaikkappattathu|credit seiyappattathu|serkkappattathu
si: බැර කර|ලැබී ඇත|ලැබුණි|බැර වී|ඔබට ලැබුණා|ලැබුණා|ලැබිණි|බැර කර ඇත|එවා ඇත|ළඟා විය|ගිණුම්ගත කර ඇත|ගිණුම්ගත විය|ගිණුම්ගත කරන ලදී|ප්‍රතිපූර්ණය කර ඇත|ප්‍රතිපූර්ණය කරන ලදී|එකතු විය|එකතු කර ඇත|එකතු කරන ලදී|තැන්පතුවක් කරන ලදී|තැන්පත් විය|ආපසු ලැබුණා|ආපසු බැර කර ඇත|bara karana ladi|bara kara atha|labuna|labi atha|ekathu karana ladi
th: เงินเข้า|ได้รับเงิน|รับเงิน|โอนเงินให้คุณ|คืนเงินเข้า|เข้าบัญชีของคุณ|รับเงินจาก|ฝากเงินสำเร็จ|คุณได้รับ|คุณได้รับเงิน|คุณรับเงิน|ท่านได้รับเงิน|คืนเงินให้คุณแล้ว|คืนเงินให้แล้ว|คืนเงินเข้าบัตรแล้ว|คืนเงินเข้าบัญชีแล้ว|คืนเงินสำเร็จ|คืนเงินเรียบร้อย|คืนเข้าบัตรแล้ว|คืนเข้าบัญชีแล้ว|ได้รับเงินคืนแล้ว|ปรับยอดกลับเข้าวงเงินแล้ว|ปรับยอดกลับเข้าบัตรแล้ว|คุณได้ดอกเบี้ย|ได้รับดอกเบี้ย|โอนมาให้คุณ|โอนให้คุณ|ส่งเงินให้คุณ|ส่งให้คุณ|โอนเข้าบัญชีคุณ|คุณได้รับโอน|ท่านได้รับ|ท่านได้รับโอน|ได้รับโอน|ได้รับเงินโอน|ได้รับโอนเงิน|เงินเข้าบัญชีคุณ|เงินเข้าแล้ว|เงินเดือนเข้าแล้ว|ฝากเงินเข้าบัญชีแล้ว|เข้าบัญชีของท่าน|เข้าบัญชีคุณ
lo: ເງິນເຂົ້າ|ໂອນເຂົ້າ|ຮັບເງິນ|ທ່ານໄດ້ຮັບ|ທ່ານໄດ້ຮັບເງິນ|ທ່ານຮັບເງິນ|ໄດ້ຮັບເງິນ|ໄດ້ຮັບເງິນໂອນ|ໄດ້ຮັບໂອນ|ໂອນມາໃຫ້ທ່ານ|ໂອນໃຫ້ທ່ານ|ໂອນເງິນໃຫ້ທ່ານ|ສົ່ງເງິນໃຫ້ທ່ານ|ສົ່ງໃຫ້ທ່ານ|ໄດ້ເພີ່ມຂຶ້ນ|ເພີ່ມຂຶ້ນແລ້ວ|ເຂົ້າບັນຊີທ່ານແລ້ວ|ເຂົ້າບັນຊີຂອງທ່ານແລ້ວ|ເຂົ້າບັນຊີແລ້ວ|ເງິນເຂົ້າແລ້ວ|ເງິນກັບຄືນສູ່ບັນຊີແລ້ວ|ກັບຄືນເຂົ້າບັນຊີແລ້ວ|ຄືນເງິນແລ້ວ|ຄືນເງິນສຳເລັດ|ໄດ້ຄືນເງິນ|ຄືນເງິນໃຫ້ທ່ານແລ້ວ|ໄດ້ດອກເບ້ຍ|ໄດ້ຮັບດອກເບ້ຍ|ຮັບເງິນໂອນສຳເລັດ|ຮັບເງິນສຳເລັດ
km: បានទទួល|ទទួលបាន|បានបញ្ចូល|អ្នកបានទទួល|អ្នកបានទទួលប្រាក់|លោកអ្នកបានទទួល|លោកអ្នកបានទទួលប្រាក់|បានទទួលប្រាក់|ត្រូវបានឥណទាន|ត្រូវបានបញ្ចូលទៅ|ត្រូវបានបញ្ចូលក្នុង|ត្រូវបានបញ្ចូល|ត្រូវបានដាក់ចូល|ត្រូវបានប្រគល់ជូនវិញ|បានសងប្រាក់|បានសងប្រាក់វិញ|បានប្រគល់ប្រាក់វិញ|បានបង្វិលប្រាក់|បានបង្វិល|បានត្រឡប់ចូលគណនី|បានត្រឡប់ចូល|បានត្រឡប់មកវិញ|អ្នកចំណេញការប្រាក់|អ្នកទទួលបានការប្រាក់|អ្នកទទួលបាន|បានផ្ញើមកអ្នក|បានផ្ទេរមកអ្នក|បានផ្ទេរប្រាក់មកអ្នក|បានផ្ញើប្រាក់មកអ្នក|បានចូលគណនី|បានចូលគណនីរបស់អ្នក|ចូលគណនីរួចរាល់|ទទួលប្រាក់បានជោគជ័យ|ទទួលបានប្រាក់
my: လက်ခံရရှိ|ဝင်ငွေ|ရရှိ|ပေးပို့ခဲ့သည်|လက်ခံရရှိခဲ့သည်|လက်ခံရရှိခဲ့ပါသည်|လက်ခံရရှိပါသည်|လက်ခံရရှိပြီ|လက်ခံရရှိထားပါသည်|ဝင်ရောက်ပါသည်|ဝင်ရောက်ခဲ့ပါသည်|ဝင်ရောက်ပြီးပါပြီ|ဝင်ရောက်လာပါသည်|ဝင်ပါပြီ|ဝင်ပြီးပါပြီ|ငွေဝင်ပါသည်|ရောက်ရှိပါပြီ|ရောက်ရှိပါသည်|ရောက်ရှိခဲ့ပါသည်|ရောက်ပါပြီ|ရရှိပါသည်|ရရှိခဲ့ပါသည်|ရရှိခဲ့သည်|ရရှိပြီးပါပြီ|ရရှိပါပြီ|ပြန်ထည့်ပေးထားပါသည်|ပြန်ထည့်ပေးပြီးပါပြီ|ပြန်လည်ထည့်သွင်းပြီးပါပြီ|ပြန်အမ်းခဲ့ပါသည်|ပြန်အမ်းပေးပြီးပါပြီ|ပြန်အမ်းထားပါသည်|ပြန်ပေးပြီးပါပြီ|ပေါင်းထည့်ပြီးပါပြီ|ပေါင်းထည့်ခဲ့ပါသည်|သင့်ထံ ပေးပို့ခဲ့ပါသည်|သင့်ထံ ငွေလွှဲခဲ့ပါသည်|သင့်ထံသို့ ငွေလွှဲခဲ့ပါသည်|သင့်ထံ ပို့ခဲ့ပါသည်
vi: ban vua nhan|ban da nhan|nhan duoc|cong tien|da cong|hoan tien|da hoan|ghi co|nhan tien|bạn đã nhận|bạn vừa nhận|bạn nhận được|bạn đã nhận được|quý khách đã nhận|quý khách vừa nhận|quý khách nhận được|bạn nhận|quý khách nhận|đã trả lại|đã trả lại tài khoản|được trả lại|đã được trả lại|đã được hoàn|được hoàn tiền|được hoàn lại|đã được hoàn lại|đã hoàn lại|đã hoàn trả|được hoàn trả|đã hoàn tiền|hoàn tiền thành công|chuyển cho bạn|đã chuyển cho bạn|vừa chuyển cho bạn|gửi cho bạn|đã gửi cho bạn|chuyển tiền cho bạn|chuyển đến bạn|đã được cộng|được cộng vào|đã cộng vào|đã được ghi có|được ghi có|đã ghi có|bạn vừa nhận được|nhận tiền thành công|vừa nhận được|đã về tài khoản|vừa về tài khoản|đã vào tài khoản|vừa vào tài khoản|tiền đã về
id: diterima|anda menerima|menerima|kamu mendapat|telah masuk|masuk ke rekening|dikreditkan|dikembalikan|uang masuk|transfer masuk|ditransfer ke kamu|kamu menerima|anda telah menerima|kamu telah menerima|kamu terima|mengirimimu|mengirimi kamu|mengirimi anda|mentransfermu|mentransfer kamu|transfer ke kamu|transfer kamu|mengirim ke kamu|mengirim kamu|kirim ke kamu|kirimin kamu|ngirim kamu|ngirimin kamu|telah mengirimi|baru kirim kamu|baru saja mengirimimu|sudah masuk ke rekening|telah masuk ke rekening|sudah masuk ke saldo|telah masuk ke saldo|berhasil masuk|telah dikreditkan|sudah dikreditkan|sudah dikredit|telah dikredit|sudah ditambahkan|telah ditambahkan|ditambahkan ke saldo|ditambahkan ke rekening|kamu baru menerima|anda baru saja menerima|anda mendapat|anda mendapatkan|kamu baru saja menerima|kamu udah terima|kamu sudah terima|sudah dikembalikan|telah dikembalikan|berhasil dikembalikan|telah kami kembalikan|sudah kami kembalikan|kami kembalikan|dikembalikan ke|telah direfund|sudah direfund|berhasil direfund|sudah cair|telah cair|cair ke rekening|udah masuk|kami telah mengembalikan|kami sudah mengembalikan|kami mengembalikan
ms: diterima|anda telah menerima|dikreditkan|dimasukkan|dipulangkan|telah diterima|bayaran diterima|anda menerima|anda terima|telah dikreditkan|sudah dikreditkan|dikreditkan ke|dimasukkan ke akaun anda|dimasukkan ke dalam akaun anda|telah dimasukkan|sudah dimasukkan|dah masuk akaun|sudah masuk ke akaun|telah masuk ke akaun|anda dapat|anda telah terima|anda baru menerima|anda baru sahaja menerima|anda dah terima|dikembalikan|sudah dikembalikan|telah dipulangkan|sudah dipulangkan|dipulangkan ke|dimasukkan semula|telah dimasukkan semula|dikreditkan semula|telah memulangkan|memulangkan|kami telah memulangkan|kami memulangkan|telah mengembalikan|diagihkan|telah diagihkan|sudah diagihkan|diterima daripada|telah diterima daripada|telah ditambah|ditambah ke|bertambah|dibayar oleh majikan|telah dibayar oleh majikan|dibayar ke akaun anda|telah dibayar ke akaun anda|dibayar masuk ke akaun anda|dibayar majikan|menghantar kepada anda|telah menghantar anda|hantar kepada anda|memindahkan kepada anda
fil: nakatanggap ka|natanggap|nadagdag|pumasok|ibinalik|na-credit|natanggap mo|tumanggap ka|pinadalhan ka|pinadalhan ka ni|pinadalhan ka ng|sinendan ka|sinendan ka ni|sinendan ka ng|nagpadala sa iyo|nagpadala sayo|nagsend sa iyo|nagsend sayo|nag-send sa iyo|nag-send sayo|ipinadala sa iyo|ipinadala sayo|pinadala sa iyo|isinauli|isinauli na|ibinalik na|ibinalik sa card mo|ibinalik sa account mo|ibinalik sa iyo|naibalik na|na-refund|na-refund na|nirefund|na-refund ka|nasa account mo na|nasa gcash mo na|nasa card mo na|nasa wallet mo na|nasa balance mo na|kumita ka|kumita ng|kumita ang|natanggap mo na|nakatanggap ka ng|tinanggap mo|nakuha mo na|ka galing kay|pumasok na sa|pumasok na sa account mo|pumasok sa account mo|na-credit na|na-credit sa account mo|na-credit sa iyong account|nadagdagan|nadagdag sa account mo|nadagdagan ang|idinagdag|naidagdag|dumating na ang|dumating na sa account mo|nailagay sa account mo|naipasok sa account mo|nakatanggap ang iyong account|binayaran ka|binayaran ka ni|nabayaran ka|nabayaran ka ni|nabayaran ka na
zh-Hans: 已到账|已入账|转入|收到|向您转账|已存入|收款|退还|向你转账|已收到|工资|您收到|你收到|您已收到|你已收到|已冲回|款项已冲回|已冲正|已退款|退款完成|退款已到账|退款到账|已退还|已返还|已返现|已发放|发放成功|已到帐|到账成功|收款到账|已收款入账|付来的|转来的|汇来的|转入成功|存入成功|存款成功|已存款|已结息|结息入账|已代发|代发成功|给你转了|给您转了|转给你|转给您|给你发来|已收入|已计入您的账户|已划入
zh-Hant: 已入帳|入帳|轉入|收到|已存入|收款|退還|退款|向您轉帳|已收到|存入|匯入|薪資|您收到|您已收到|你收到|你已收到|已退回|已刷退|刷退成功|退款成功|退款完成|已退還|已退返|退返|退咗|退番|已發放|發放完成|已撥入|撥入|已匯入|匯入成功|匯款入帳|轉入成功|已收款|已入賬|入賬成功|已存入您|存入成功|存款成功|存款完成|已入數|入咗數|收到咗|收咗|多咗|已加入你的|已加入您的|已加入閣下|加入你的戶口|已派發|派發|已返還|回饋已入|已結息|轉給你|轉給您|給你轉了|已計入您的|付來的|轉來的|匯來的
ja: ご入金|入金がありました|受け取り|返金|振込入金|から送金|チャージ|届きました|受取りました|入金されました|振込がありました|お振込がありました|お振込みがありました|振込みがありました|ご入金がありました|ご返金いたしました|返金いたしました|ご返金しました|返金が完了|返金済み|返金完了|返金処理が完了|返戻処理済み|返戻しました|返戻されました|払い戻されました|払い戻しました|払戻しました|払戻されました|戻りました|戻しました|組み入れました|元金に組み入れました|入金いたしました|入金が完了|入金完了|入金済み|ご入金いただきました|お振り込みがありました|お振込みいただきました|振込入金がありました|振り込みがありました|振込がされました|お預け入れされました|預け入れました|預入しました|お預け入れいただきました|残高に反映されました|残高に追加されました|追加されました|送ってくれました|送ってくださいました|送られてきました|くれました|もらいました|付与されました|付与しました|付与いたしました|進呈しました|進呈されました|加算されました|還元されました|振り込まれています|支給されました|口座に反映されました
ko: 입금되었습니다|입금됐어요|받았습니다|보냈습니다|환불|들어왔어요|입금완료|받았어요|보내셨어요|받으셨습니다|입금되었어요|예금하셨습니다|예금했습니다|예금되었습니다|입금하셨습니다|입금했습니다|입금됐습니다|입금 완료|입금 처리되었습니다|입금되었음|지급되었습니다|지급됐습니다|지급됐어요|지급되었어요|지급 완료|지급완료|지급했습니다|정산되었습니다|정산됐습니다|정산됐어요|정산 완료|정산완료|정산되었어요|돌려드렸어요|돌려드렸습니다|돌려받았어요|돌려받았습니다|환불해 드렸습니다|환불했습니다|환불했어요|환불됐어요|환불됐습니다|환불되었어요|환불 완료|환불 처리되었습니다|환급되었습니다|환급됐어요|환급 완료|적립되었습니다|적립됐습니다|적립됐어요|적립되었어요|적립 완료|적립완료|송금받았어요|송금받았습니다|송금해 줬어요|보내줬어요|보내주셨어요|들어왔습니다|취소 완료|취소되어 환불|승인 취소되었습니다|승인취소되었습니다|이벤트로 받은
sw: umepokea|umepata|imewekwa|imeingia|zimeingia|umewekewa|amekutumia|imerudishwa|zimewekwa|ulipokea|imepokea|umetumiwa|umelipwa|umerejeshewa|umerudishiwa|umeongezewa|umeingiziwa|umehamishiwa|umepokea pesa|ulitumiwa|ulipata|ulilipwa|ulirejeshewa|ulirudishiwa|uliwekewa|uliongezewa|uliingiziwa|ulihamishiwa|ulipokea pesa|mmepokea|mmetumiwa|mmepata|mmelipwa|mmerejeshewa|mmerudishiwa|mmewekewa|mmeongezewa|mmeingiziwa|mmehamishiwa|mmepokea pesa|mlipokea|mlitumiwa|mlipata|mlilipwa|mlirejeshewa|mlirudishiwa|mliwekewa|mliongezewa|mliingiziwa|mlihamishiwa|mlipokea pesa|amekulipa|amekurudishia|amekurejeshea|amekuhamishia|amekuwekea|amekuingizia|amekuongezea|wamekutumia|wamekulipa|wamekurudishia|wamekurejeshea|wamekuhamishia|wamekuwekea|wamekuingizia|wamekuongezea|imekutumia|imekulipa|imekurudishia|imekurejeshea|imekuhamishia|imekuwekea|imekuingizia|imekuongezea|limekutumia|limekulipa|limekurudishia|limekurejeshea|limekuhamishia|limekuwekea|limekuingizia|limekuongezea|alikutumia|alikulipa|alikurudishia|alikurejeshea|alikuhamishia|walikutumia|walikulipa|walikurudishia|walikurejeshea|walikuhamishia|ilikutumia|ilikulipa|ilikurudishia|ilikurejeshea|ilikuhamishia|imeingizwa|imepokelewa|imepokewa|imeongezwa|imerejeshwa|imerudi|iliingia|iliingizwa|ilipokelewa|ilipokewa|iliwekwa|iliongezwa|ilirejeshwa|ilirudi|zimeingizwa|zimepokelewa|zimepokewa|zimeongezwa|zimerejeshwa|zimerudi|ziliingia|ziliingizwa|zilipokelewa|zilipokewa|ziliwekwa|ziliongezwa|zilirejeshwa|zilirudi|umeingia|umeingizwa|umepokelewa|umepokewa|umewekwa|umeongezwa|umerejeshwa|uliingia|uliingizwa|ulipokelewa|ulipokewa|uliwekwa|uliongezwa|ulirejeshwa|yameingia|yameingizwa|yamepokelewa|yamepokewa|yamewekwa|yameongezwa|yamerejeshwa|yaliingia|yaliingizwa|yalipokelewa|yalipokewa|yaliwekwa|yaliongezwa|yalirejeshwa|yalirudi|kimeingia|kimeingizwa|kimepokelewa|kimepokewa|kimewekwa|kimeongezwa|kimerejeshwa|kimerudi|kiliingia|kiliingizwa|kilipokelewa|kilipokewa|kiliwekwa|kiliongezwa|kilirejeshwa|kilirudi|limeingia|limeingizwa|limepokelewa|limepokewa|limewekwa|limeongezwa|limerejeshwa|limerudi|liliingia|liliingizwa|lilipokelewa|lilipokewa|liliwekwa|liliongezwa|lilirejeshwa|lilirudi|imewekewa|imeongezewa|imeingiziwa|imerejeshewa|imehamishiwa|umewekewa pesa|umeingiziwa pesa|pesa zimeingia|fedha zimeingia|mshahara umeingia|tumekurudishia|tumekurejeshea|tumekuwekea|tumekutumia|tumekulipa|tumerejesha|tumerudisha
am: ገቢ ሆኗል|ተቀብለዋል|ገቢ ተደርጓል|ገብቷል|ተመላሽ|ተቀብለሃል|ደርሶዎታል|ደርሶሃል|ልኮልዎታል|ልካልዎታለች|ልከውልዎታል|ልኮልሃል|ተልኮልዎታል|ተልኮልሃል|ገቢ ሆኖልዎታል|ገቢ ተደርጎልዎታል|ገብቶልዎታል|ተጨምሯል|ተጨምሮልዎታል|አግኝተዋል|አግኝተሃል|መልሷል|መልሶልዎታል|ተመልሷል|ተመልሶልዎታል|ተመላሽ ተደርጓል|ተመላሽ ሆኗል|ተመላሽ ተደርጎልዎታል|አስገብተዋል|አስገብተሃል|ተቀማጭ ሆኗል|ተቀማጭ ተደርጓል|ተከፍሎዎታል|ተከፍሎልዎታል|ከፍሎዎታል|ከፍሎልዎታል|ተላልፎልዎታል|አስተላልፎልዎታል|አስተላልፋልዎታለች|ዝውውር ደርሶዎታል|ገንዘብ አግኝተዋል|ገንዘብ ደርሶዎታል|ደመወዝዎ ገብቷል|ክሬዲት ተደርጓል|ክሬዲት ሆኗል|geblual|gebtual|gebi hunual|gebi tedergual|tekebelewal|dersowotal|lekolwotal|temelash hunual|asgebtewal|በሂሳብዎ ላይ ይገኛል|እንደገና በሂሳብዎ ላይ ይገኛል
so: waxaad ka heshay|ayaad ka heshay|waxaa kuu soo diray|lagu shubay|lagu soo shubay|waxaad heshay|waxaad qaadatay|waa kuu soo diray|waa kuu soo dirtay|waa laguu soo diray|waa kuu timid|waa kuu yimid|waa kuu soo dhacday|waa kuu soo dhacay|waa ku soo dhacday|waa ku soo dhacay|waa soo gashay|waa soo galay|waa soo gelisay|waa soo geliyay|waa kuu soo wareejiyay|waa kuu soo wareejisay|waa laguu soo wareejiyay|waa lagu shubay|waa lagu soo shubay|waa laguugu shubay|waa laguugu soo shubay|waa laguu shubay|waa lagu daray|waa lagu soo daray|waa lagu dhigay|waa ku soo noqday|waa ku soo noqotay|waa kuu soo noqotay|waa kuu soo celiyay|waa kuu soo celisay|waa laguu soo celiyay|waa lagugu soo celiyay|waa lagu soo celiyay|waa kuu soo xawilay|waa laguu soo xawilay|ayaa kuu soo diray|ayaa kuu soo dirtay|ayaa laguu soo diray|ayaa kuu timid|ayaa kuu yimid|ayaa kuu soo dhacday|ayaa kuu soo dhacay|ayaa ku soo dhacday|ayaa ku soo dhacay|ayaa soo gashay|ayaa soo galay|ayaa soo gelisay|ayaa soo geliyay|ayaa kuu soo wareejiyay|ayaa kuu soo wareejisay|ayaa laguu soo wareejiyay|ayaa lagu shubay|ayaa lagu soo shubay|ayaa laguugu shubay|ayaa laguugu soo shubay|ayaa laguu shubay|ayaa lagu daray|ayaa lagu soo daray|ayaa lagu dhigay|ayaa ku soo noqday|ayaa ku soo noqotay|ayaa kuu soo noqotay|ayaa kuu soo celiyay|ayaa kuu soo celisay|ayaa laguu soo celiyay|ayaa lagugu soo celiyay|ayaa lagu soo celiyay|ayaa kuu soo xawilay|ayaa laguu soo xawilay|waxaa kuu soo dirtay|waxaa laguu soo diray|waxaa kuu timid|waxaa kuu yimid|waxaa kuu soo dhacday|waxaa kuu soo dhacay|waxaa ku soo dhacday|waxaa ku soo dhacay|waxaa soo gashay|waxaa soo galay|waxaa soo gelisay|waxaa soo geliyay|waxaa kuu soo wareejiyay|waxaa kuu soo wareejisay|waxaa laguu soo wareejiyay|waxaa lagu shubay|waxaa lagu soo shubay|waxaa laguugu shubay|waxaa laguugu soo shubay|waxaa laguu shubay|waxaa lagu daray|waxaa lagu soo daray|waxaa lagu dhigay|waxaa ku soo noqday|waxaa ku soo noqotay|waxaa kuu soo noqotay|waxaa kuu soo celiyay|waxaa kuu soo celisay|waxaa laguu soo celiyay|waxaa lagugu soo celiyay|waxaa lagu soo celiyay|waxaa kuu soo xawilay|waxaa laguu soo xawilay|kuu soo diray|kuu soo dirtay|laguu soo diray|kuu timid|kuu yimid|kuu soo dhacday|kuu soo dhacay|ku soo dhacday|ku soo dhacay|soo gashay|soo galay|soo gelisay|soo geliyay|kuu soo wareejiyay|kuu soo wareejisay|laguu soo wareejiyay|laguugu shubay|laguugu soo shubay|laguu shubay|lagu daray|lagu soo daray|lagu dhigay|ku soo noqday|ku soo noqotay|kuu soo noqotay|kuu soo celiyay|kuu soo celisay|laguu soo celiyay|lagugu soo celiyay|lagu soo celiyay|kuu soo xawilay|laguu soo xawilay|waxay kuu soo diray|waxay kuu soo dirtay|waxay laguu soo diray|waxay kuu timid|waxay kuu yimid|waxay kuu soo dhacday|waxay kuu soo dhacay|waxay ku soo dhacday|waxay ku soo dhacay|waxay soo gashay|waxay soo galay|waxay soo gelisay|waxay soo geliyay|waxay kuu soo wareejiyay|waxay kuu soo wareejisay|waxay laguu soo wareejiyay|waxay lagu shubay|waxay lagu soo shubay|waxay laguugu shubay|waxay laguugu soo shubay|waxay laguu shubay|waxay lagu daray|waxay lagu soo daray|waxay lagu dhigay|waxay ku soo noqday|waxay ku soo noqotay|waxay kuu soo noqotay|waxay kuu soo celiyay|waxay kuu soo celisay|waxay laguu soo celiyay|waxay lagugu soo celiyay|waxay lagu soo celiyay|waxay kuu soo xawilay|waxay laguu soo xawilay|wuxuu kuu soo diray|wuxuu kuu soo dirtay|wuxuu laguu soo diray|wuxuu kuu timid|wuxuu kuu yimid|wuxuu kuu soo dhacday|wuxuu kuu soo dhacay|wuxuu ku soo dhacday|wuxuu ku soo dhacay|wuxuu soo gashay|wuxuu soo galay|wuxuu soo gelisay|wuxuu soo geliyay|wuxuu kuu soo wareejiyay|wuxuu kuu soo wareejisay|wuxuu laguu soo wareejiyay|wuxuu lagu shubay|wuxuu lagu soo shubay|wuxuu laguugu shubay|wuxuu laguugu soo shubay|wuxuu laguu shubay|wuxuu lagu daray|wuxuu lagu soo daray|wuxuu lagu dhigay|wuxuu ku soo noqday|wuxuu ku soo noqotay|wuxuu kuu soo noqotay|wuxuu kuu soo celiyay|wuxuu kuu soo celisay|wuxuu laguu soo celiyay|wuxuu lagugu soo celiyay|wuxuu lagu soo celiyay|wuxuu kuu soo xawilay|wuxuu laguu soo xawilay|ayaad heshay|waxaad heshay lacag|waxaad soo heshay|waxaad dhigatay|dhigatay|waxaad hesheen|lacag baa kuu timid|lacag ayaa kuu timid|kaheshay|ka heshay|ayaad kaheshay
rw: wakiriye|yashyizwe|mwakiriye|wohererejwe|mwohererejwe|wabonye|mwabonye|wahawe|mwahawe|yakoherereje|yakohereje|yakohereje amafaranga|bakoherereje|bakohereje|yaboherereje|yakwishyuye|bakwishyuye|yinjiye|yinjiye kuri|yinjiye kuri konti yawe|yinjijwe|hinjiye|hinjijwe|yageze kuri konti yawe|wageze kuri konti|wageze kuri konti yawe|bwageze kuri konti yawe|yashyizwe kuri konti yawe|yashyizwe kuri|hashyizweho|hashyizwe|hashyizwe kuri|yongewe kuri konti|yongewe kuri konti yawe|yongewe|yongeweho|hongeweho|yagarutse|yagarutse ku ikarita yawe|yagarutse kuri konti yawe|yagaruwe|wasubijwe|mwasubijwe|yasubijwe|asubijwe|yasubijwe kuri|yasubiye kuri konti yawe|wabikije|mwabikije|yabikijwe|umaze kwakira|mumaze kwakira|umaze kubitsa|twagusubije|twabasubije
mg: nahazo|voaray|niditra|tafiditra|nahazo ianao|naharay ianao|nahazo vola|nandray|nandray vola|voarainao|niditra tao amin'ny|niditra tao amin'ny kaontinao|tafiditra tao amin'ny|tonga tao amin'ny kaontinao|tonga ao amin'ny kaontinao|nandefasan'i|nandefasan'ny|nandefa vola ho anao|nandefa anao|nalefa ho anao|nalefa taminao|nalefan'i|nalefan'ny|naverina|naverin'ny|naverin'i|naverina taminao|naverina tao amin'ny|nampidirina|nampidirina indray|nampidirina tao amin'ny|nampiana tamin'ny tahirinao|nampiana tamin'ny kaontinao|nampiana|nomena anao|efa ao amin'ny kaontinao|nametraka|nametraka vola|nametraka lelavola|napetraka|napetrakao|nandoavan'i|nandoavan'ny
ht: ou resevwa|voye ba ou|antre sou|kredite|kont ou kredite|te kredite|remèt ou|te remèt ou|ranbouse ou|te ranbouse ou|ranbousman fèt|ranbousman an fèt|ranbousman reyisi|salè w tonbe|salè ou tonbe|salè w rive|salè ou rive|lajan antre|lajan rive sou|antre sou kont|rive sou kont|ou touche|ou te touche|ou jwenn|ou fèk jwenn|depo a anrejistre|depo anrejistre|voye lajan ba ou|te voye ba ou|retounen sou kont|tounen sou kont|mete sou kont ou|te mete sou kont ou|yo mete sou kont ou|voye pou ou|fèk voye ba ou|ou fèk resevwa|antre sou kont ou|rive sou kont ou|ajoute sou balans ou
pap: bo a risibi|a wordo kredita|a manda bo|bo a risibí|a devolve|a debolbe|a debolbé|a bolbe riba bo|a bolbe na bo|a pone riba bo|a wòrdu agregá|a wordo agrega|a wordo poni|a wòrdu poné|tin placa nobo|tin sèn nobo|a drenta|a yega riba bo|a yega na bo|a wòrdu kreditá|a wordo acredita|a wordo deposita|a wòrdu depositá|bo a ricibi|bo a haña|bo a hanja|a paga bo|a transferi pa bo|a transferí pa bo|a wordo debolbi|a wòrdu debolbé|a pone|a haña|a hana|a risibi|a risibí
ka: ჩაირიცხა|მიიღეთ|ჩაგერიცხათ|დაბრუნდა|მიიღე|თქვენ მიიღეთ|chairicxa|chairitskha|chagericxat|chageritskhat|დაგერიცხათ|dagericxat|dageritskhat|დაირიცხა|dairicxa|dairitskha|miiget|miighet|miige|miighe|გადმოგირიცხათ|gadmogiricxat|gadmogiritskhat|გადმოგერიცხათ|gadmogericxat|gadmogeritskhat|გადმოირიცხა|gadmoiricxa|gadmoiritskha|შემოვიდა|shemovida|შემოგერიცხათ|shemogericxat|shemogeritskhat|შემოირიცხა|shemoiricxa|shemoiritskha|dabrunda|დაგიბრუნდათ|dagibrundat|დაგიბრუნათ|dagibrunat|დაბრუნებულია|dabrunebulia|აღდგენილია|agdgenilia|aghdgenilia|აღდგა|agdga|aghdga|დაემატა|daemata|დაგემატათ|dagematat|შეიტანეთ|sheitanet|შეიტანე|sheitane|შეტანილია|shetanilia|ხელფასი ჩაგერიცხათ|xelfasi chagericxat|khelfasi chageritskhat|პენსია დაგერიცხათ|pensia dagericxat|pensia dageritskhat
hy: մուտքագրվել|ստացել եք|փոխանցել է ձեզ|վերադարձվել|ստացաք|դուք ստացաք|մուտքագրվել է|ստացվել է|մուտք է եղել|հաշվին մուտքագրվել է|ձեզ փոխանցել է|ձեզ է փոխանցել|ձեզ գումար է փոխանցել|ձեզ ուղարկել է|վերադարձրել է|վերադարձվել է|վերադարձված է|հետ է եկել|ավելացվել է|արդեն ձեր քարտին է|արդեն ձեր հաշվին է|կրեդիտագրվել է|հաշիվը համալրվել է|հաշիվը համալրեցիք|քարտը համալրվել է|դրամապանակը համալրվել է
tet: ita simu|kreditadu|kredita ona|kredita tiha|tama iha ita-nia konta|tama ona iha|tama ba ita-nia konta|ita simu ona|simu tiha|simu tiha ona|ita-boot simu|fó fila ona|fo fila ona|fó fila tiha|fo fila tiha|fó fila osan|haruka mai ita|haruka ba ita|transfere mai ita|transfere ba ita|aumenta ona|aumenta tiha|hatama ona ba ita-nia konta|reembolsa ona|reembolsa tiha|fila ona ba|iha ona ita-nia konta|to'o ona iha ita-nia konta|manán ona juru|hetan ona juru
is: þú móttókst|hafa borist|hefur borist|hafa verið greidd|barst|bárust|hafa verið lögð inn|móttekið|þú fékkst|þú hefur fengið|lagt inn|var lagt inn|hefur verið lagt inn|lögð inn|var lögð inn|lagðar inn|voru lagðar inn|þú lagðir inn|borist|barst inn|endurgreitt|var endurgreitt|hefur verið endurgreitt|endurgreidd|var endurgreidd|endurgreiðsla móttekin|komin á reikninginn|er komin á reikninginn|komið á reikninginn|eru komin inn|er komin inn|laun komin inn|launin eru komin|færðir á|voru færðir á|færð á|var færð á|fært á|greitt inn|greidd inn|útborguð|útborgað|bætt við|var bætt við|sendi þér|borgaði þér|greiddi þér|millifærði á þig|lagði inn á þig|bakfært|var bakfært|til baka á kortið|komnar aftur á reikninginn|komnar aftur á kortið|komin aftur á reikninginn|komið aftur á reikninginn|kominn aftur á reikninginn|komnar aftur inn á reikninginn|aftur á reikninginn þinn
be: вы атрымалі|залічана|налічана|паступіла|паступілі|атрымана|вам перавялі|паступіла аплата|паступіў плацёж
gl: recibiches|acabas de recibir
tg: гирифтед|қабул кардед|ворид шуд|ворид гардид|омад|ба ҳисоби шумо ворид шуд|ба хисоби шумо ворид шуд|ба корти шумо ворид шуд|ба шумо фиристод|ба шумо пул фиристод|ба шумо равон кард|ба шумо пул равон кард|пул равон кард|ба шумо интиқол дод|ба шумо интикол дод|баргардонд|баргардонида шуд|баргашт|маблағро баргардонд|маблагро баргардонд|дубора ба ҳисоб гузашт|дубора ба хисоб гузашт|ба ҳисоб гузашт|ба хисоб гузашт|илова шуд|илова гардид|андохтед|нақд андохтед|накд андохтед|ҳамёнатон пур шуд|хамёнатон пур шуд|музди меҳнат ворид шуд|музди мехнат ворид шуд|нафақа ворид шуд|нафака ворид шуд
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
tg: кофӣ нест|кофи нест|маблағ кофӣ нест|маблаг кофи нест|нагузашт|пардохт нагузашт|рад шуд|рад карда шуд|анҷом наёфт|анчом наёфт|иҷро нашуд|ичро нашуд|бекор шуд|бекор карда шуд|баста шуд|нодуруст|муваффақ нашуд|муваффак нашуд|масдуд
en: could not|couldn't|can't be|cannot be|was not completed|was not approved|was not successful|was not processed|was not authorised|was not authorized|wasn't completed|wasn't approved|has not been processed|has not been completed|did not go through|unable to|has failed|reversed due|denied|no funds|low balance|low funds|void|voided|refused|was reverted|been reverted|payment reverted|is reverted|never received|have not received|haven't received|has not received|not been received|has not been made|have not been made|has not been paid|was not made|not been credited|not been debited|was not charged|were not charged|not been charged|no money has been|no money was|transaction error|payment error|processing error|error occurred|not honoured|not honored|invalid transaction|invalid card|reverted|not approved|not authorised|not authorized|not accepted|was not accepted|not confirmed|could not be approved|turned down|stopped a payment|stopped your payment|stop payment placed|payment expired|did not push through|didn't push through|could not push through|returned unpaid|was blocked|has been blocked|was stopped|has been stopped|was suspended|timed out|has timed out|was held for security|exceeds your limit|exceeds your daily limit|charge dropped|been dropped|was dropped|called off|rolled back|fallen off|then released|put it back|turned it down|corrected to|don't have enough money|do not have enough money|don't have enough funds|do not have enough funds|don't have enough balance|didn't have enough money|didn't have enough funds|did not have enough money|did not have enough funds|not enough money|not enough funds|not enough balance|not enough credit|not enough in your account|don't have sufficient|do not have sufficient|didn't have sufficient|did not have sufficient|refusal of|payment rejection|transaction refusal
es: rechazada|rechazado|rechazo|no se pudo|no pudimos|no fue posible|no autorizada|fallida|fallido|denegada|denegado|sin fondos|fondos insuficientes|saldo insuficiente|no procesada|no exitosa|no realizada|anulada|invalida|invalido|sin exito|suspendida|suspendido|con error|error en la|error al|error|no autorizado|no aprobado|no aprobada|no aceptado|no aceptada|no confirmada|no confirmado|no fue autorizada|no fue autorizado|no se autorizo|no ha ido bien|no fue bien|falta de fondos|falta de saldo|no salió bien|quedo sin efecto|quedo anulada|quedo anulado|detenida por seguridad|detenido por seguridad|frenada por seguridad|frenado por seguridad|paralizado|paralizada|expiro|ha expirado|ha caducado|excede tu limite|excede su limite|excede tu cupo|supera tu limite|supera su limite|bloqueada por seguridad|bloqueado por seguridad|fue bloqueada|fue bloqueado|fue detenida|fue detenido|fue suspendida|fue suspendido|suspendida por seguridad|suspendido por seguridad|ha sido bloqueada|ha sido bloqueado|ha sido suspendida|ha sido suspendido|se cayó|se anuló|quedó nula|quedó nulo|quedó anulada|quedó anulado|sin efecto|se echó para atrás|echado para atrás|echó atrás|se reversó|fue reversado|fue reversada|se canceló|no tienes saldo suficiente|no tiene saldo suficiente|no tienes suficiente saldo|no tienes suficiente dinero|no tiene suficiente saldo|tarjeta bloqueada|pin incorrecto|denegación|denegacion de|te pasaste|se pasó de|se paso de tu presupuesto|revertido|revertida|se ha revertido|fue revertido|fue revertida|se revirtio|anulado
ca: rebutjada|rebutjat|denegada|no s'ha pogut|ha caducat|ha estat bloquejada|ha estat bloquejat|ha estat aturada|ha estat aturat|bloquejada per seguretat|bloquejat per seguretat
pt: recusada|recusado|negada|negado|nao autorizada|nao foi possivel|nao aprovada|falhou|saldo insuficiente|nao concluida|rejeitada|rejeitado|nao efetuada|nao realizada|sem saldo|erro|invalida|invalido|desfeita|desfeito|contestada|contestado|suspensa|suspenso|nao processada|nao processado|nao foi concluida|nao foi concluido|nao autorizado|nao aprovado|nao confirmado|nao confirmada|nao foi autorizada|nao foi autorizado|interrompido|interrompida|falta de saldo|falta de fundos|foi bloqueada|foi bloqueado|foi suspensa|foi suspenso|bloqueada por seguranca|bloqueado por seguranca|suspensa por seguranca|suspenso por seguranca|foi retida|foi retido|foi interrompida|foi interrompido|expirou|excede o seu limite|excede seu limite|ultrapassa o seu limite|ultrapassa seu limite|voltou para a sua conta|voltou para sua conta|foi desfeito|foi desfeita|foi desfeita|cancelou|nao tem saldo suficiente|cartao bloqueado|senha incorreta|recusa de|rejeição|rejeição de|revertido|revertida|foi revertido|foi revertida|anulado
fr: refuse|refusee|rejete|rejetee|echoue|echouee|n'a pas pu|impossible|solde insuffisant|provision insuffisante|non autorise|non aboutie|annulee|annule|a ete refuse|erreur|invalide|sans succes|non autorisee|non accepte|non acceptee|n'a pas ete autorise|n'a pas ete accepte|n'a pas ete acceptee|pas autorise|pas autorisee|non valide|non validee|interrompu|interrompue|faute de provision|défaut de provision|a expire|expiree|suspendu par securite|suspendue par securite|a ete suspendu|a ete suspendue|a ete bloque|a ete bloquee|bloque par securite|bloquee par securite|a ete stoppe|a ete stoppee|a ete conteste|a ete contestee|a ete retenu|a ete retenue|a ete empeche|a ete empechee|a ete interrompu|a ete interrompue|depasse votre plafond|depasse votre limite|depasse le plafond|extourné|extournée|a été annulé|a été annulée|annulée|annulé|pas assez d'argent|carte bloquee|code incorrect|aucun montant debite|refus de|rejet de|paiement refus|non abouti
it: rifiutata|rifiutato|negata|negato|non riuscita|non riuscito|non autorizzata|fallita|fallito|fondi insufficienti|saldo insufficiente|non andato a buon fine|non eseguito|non eseguita|respinta|annullata|stornata|errore|non valida|non valido|non accettata|non accettato|non e stato effettuato|non e stata effettuata|senza esito|non autorizzato|non approvato|non approvata|non e stato autorizzato|non e stata autorizzata|credito residuo insufficiente|credito insufficiente|interrotto|interrotta|e stata bloccata|e stato bloccato|e stata sospesa|e stato sospeso|bloccata per sicurezza|bloccato per sicurezza|sospesa per sicurezza|sospeso per sicurezza|e scaduta|supera il tuo limite|supera il limite|e stata interrotta|e stato interrotto|e stata fermata|e stato fermato|non è andato a buon fine|non è andata a buon fine|non andata a buon fine|stornato|revocato|revocata|è stato annullato|è stata annullata|non hai abbastanza|carta bloccata|pin errato|rifiuto|diniego
ro: respinsa|respins|refuzata|refuzat|esuata|esuat|fonduri insuficiente|nu a fost|sold insuficient|nereusita|anulata|neautorizat|neautorizata|nu a fost aprobata|nu a fost autorizata|nu a fost aprobat|întreruptă|întrerupt|a fost blocata|a fost blocat|a fost oprita|a fost oprit|a fost suspendata|a fost suspendat|a expirat|blocata din motive de securitate|blocat din motive de securitate|nu a reusit|depaseste limita|stornată|stornat|anulată|anulat|revocată|revocat|reversată|respinsă|refuzată|eșuată|eșuat|nereușită|nereușit|nu a reușit|nu a putut|nu s-a putut|blocată|blocat|limită depășită|depășește limita|neautorizată|respingere|refuz
de: abgelehnt|fehlgeschlagen|nicht ausgefuhrt|nicht ausgefuehrt|nicht durchgefuhrt|nicht moglich|nicht genehmigt|zuruckgewiesen|storniert|unzureichende deckung|konnte nicht|konnten nicht|gescheitert|ungultig|fehlerhaft|geplatzt|erfolglos|nicht erfolgreich|nicht autorisiert|nicht freigegeben|nicht bestatigt|nicht bewilligt|nicht akzeptiert|abgebrochen|mangels deckung|nicht zustande gekommen|wurde gestoppt|wurde blockiert|wurde gesperrt|wurde ausgesetzt|wurde angehalten|wurde zuruckgehalten|wurde unterbrochen|ist abgelaufen|uberschreitet ihr limit|ubersteigt ihr limit|wurde gesperrt|wieder gutgeschrieben|irrtümlich|wieder aufgehoben|wurde aufgehoben|rückgängig gemacht|rückgängig|zurückgenommen|zurückgezogen|gestoppt|karte gesperrt|karte ist gesperrt|kein geld abgebucht|kein betrag abgebucht|nicht genug geld|nicht genugend guthaben|zu wenig guthaben|falsche pin|nicht belastet|nicht ausgeführt|nicht durchgeführt|nicht möglich|nicht eingelöst|mangels Deckung|nicht gedeckt|verweigert|zurückgewiesen|nicht geklappt|gesperrt|ablehnung|abweisung|ruckgangig gemacht|wurde ruckgangig gemacht
nl: geweigerd|mislukt|afgewezen|niet gelukt|kon niet|onvoldoende saldo|niet uitgevoerd|geannuleerd|afgekeurd|ongeldig|niet geslaagd|niet goedgekeurd|niet geautoriseerd|niet geaccepteerd|niet bevestigd|afgebroken|is geblokkeerd|werd geblokkeerd|is tegengehouden|is gestopt|is opgeschort|is verlopen|is onderbroken|overschrijdt je limiet|overschrijdt uw limiet|ingetrokken|teruggeboekt|teruggedraaid|ongedaan gemaakt|gestorneerd|geblokkeerd|te weinig saldo|niet genoeg saldo|niet genoeg geld|saldo te laag|verkeerde pincode|is mislukt|is geweigerd|werd geweigerd|konden niet|saldo ontoereikend|niet verwerkt|weigering|afwijzing
af: afgekeur|geweier|misluk|onvoldoende fondse|kon nie|is geblokkeer|is gestop|het verval|nie genoeg fondse|kon nie betaal word nie|nie deurgevoer nie|het misluk|gekanselleer|is gekanselleer|is gesluit|teruggestuur|onbetaald|is verkeerd|verkeerd|geblokkeer|nie goedgekeur nie|nie geslaag nie|onvoldoende|is geweier|is afgekeur|kon nie verwerk word nie|nie suksesvol nie|weiering|afwysing
sv: nekad|nekat|nekades|misslyckades|avvisad|avvisades|kunde inte|avbruten|medges ej|medgavs ej|tackning saknas|inte godkand|inte godkant|inte godkants|ej godkand|ej godkant|godkandes inte|godkandes ej|stoppades|har stoppats|sparrades|har sparrats|blockerades|har blockerats|har gatt ut|avbrots|ångrades|ångrat|ångrad|annullerat|annullerad|annullerats|annullerades|makulerat|makulerades|återkallad|återkallat|återförd|återfört|hävdes|misslyckats|gick inte|avbröts|spärrad|spärrat|inte genomförd|ej genomförd|inte godkänd|saknas täckning|täckning saknas|hävt|hävts|hävd|avslag på|avvisning
nb: avvist|avslatt|mislyktes|kunne ikke|ikke gjennomfort|ikke dekning|ikke godkjent|ble ikke godkjent|ble stanset|stanset|ble stoppet|ble blokkert|er utlopt|ble holdt tilbake|angret|angres|annullert|kansellert|tilbakeført|reversert|makulert|hevet kjøpet|ble avvist|er avvist|mislykket|feilet|gikk ikke|ikke gjennomført|avslått|ble avslått|sperret|blokkert|stoppet|manglende dekning|mangler dekning|avbrutt|avslag|avvisning
da: afvist|mislykkedes|kunne ikke|ikke gennemfort|ikke daekning|ikke godkendt|annulleret|blev ikke godkendt|blev stoppet|blev standset|blev blokeret|er udlobet|blev tilbageholdt|fortrudt|tilbageført|tilbagekaldt|ophævet|blev afvist|er afvist|mislykket|ikke gennemført|fejlede|spærret|er spærret|blokeret|ikke dækning|manglende dækning|stoppet|blev ikke|afvisning|nægtet
is: hafnad|mistokst|ekki naeg innistaeda|var stodvud|var stodvad|stodvud|rann ut|var lokad|hafnað|var hafnað|mistókst|tókst ekki|ekki hægt|ógild|ógilt|lokað|læst|ónóg innistæða|afturkölluð|stöðvuð|var stöðvuð|ekki næg innistæða|höfnun
fi: hylatty|epaonnistui|ei onnistunut|hylattiin|ei voitu|kate ei riita|peruutettu|ei hyvaksytty|ei hyvaksytta|pysaytetty|pysaytettiin|estetty|estettiin|keskeytetty|keskeytettiin|vanhentunut|vanhentui|peruttiin|peruttu|peruutettiin|peruuntui|perutettiin|mitätöity|mitätöitiin|hylätty|on hylätty|hylättiin|epäonnistui|epäonnistunut|ei voida|ei hyväksytty|on estetty|kate ei riitä|ei katetta|keskeytyi|torjuttu|ei mennyt läpi|suljettu|hylkäys
et: ebaonnestus|tagasi lukatud|keelduti|ei onnestunud|puuduvad vahendid|ei kinnitatud|ei ole kinnitatud|jai tegemata|peatati|on peatatud|blokeeriti|on blokeeritud|aegus|on aegunud|tühistati|tühistatud|annulleeritud|tagasi kantud|tagasi lükatud|lükati tagasi|keeldutud|ebaõnnestus|ei õnnestunud|ei õnnestu|nurjus|blokeeritud|blokeerisime|peatatud|ebapiisav jääk|ebapiisavad vahendid|ei ole piisavalt|puudub piisav|limiit ületatud|ületab limiiti|tagasilükkamine|keeldumine
lv: noraidits|noraidita|neizdevas|atteikts|nepietiek|nav apstiprinats|nav apstiprinata|netika apstiprinats|nav izdevies|nav izdevusies|tika apturets|apturets drosibas|tika bloketa|tika blokets|ir bloketa|ir blokets|atcelts|atcelta|anulēts|anulēta|atsaukts|atsaukta|noraidīts|noraidīta|atteikta|neizdevās|neveiksmīgs|neveiksmīga|bloķēts|bloķēta|bloķējām|nepietiekams atlikums|nepietiek līdzekļu|nepietiekami līdzekļi|netika izpildīts|netika veikts|pārsniegts limits|limits pārsniegts|noraidījums|atteikums
lt: atmestas|atmesta|nepavyko|nepakanka|atsaukta|nesekminga|nepatvirtinta|nepatvirtintas|neautorizuota|sustabdyta|sustabdytas|uzblokuota|uzblokuotas|baigesi galiojimas|atšauktas|atšaukta|anuliuotas|anuliuota|stornuota|stornuotas|atmestos|nepavykęs|nesėkmingas|nesėkminga|užblokuota|užblokuotas|užblokavome|nepakankamas likutis|nepakanka lėšų|nepakankamai lėšų|viršytas limitas|limitas viršytas|neįvykdyta|neatlikta|atmetimas|atsisakymas
pl: odrzucona|nie powiodla|nieudana|odmowa|nie udalo|brak srodkow|nie zostala|nie zrealizowano|nieautoryzowana|nieprawidlowa|bledna|niezatwierdzona|nie zostala zatwierdzona|nie zatwierdzona|nie zostala zaakceptowana|niezaakceptowana|nie zaakceptowano|nie doszła do skutku|nie doszedł do skutku|nie doszło do skutku|brak środków|wstrzymane|wstrzymana|wstrzymany|wstrzymano|zablokowana|zablokowano|zablokowany|wygasla|wygaslo|zatrzymana|zatrzymano|przekracza limit|przekracza twoj limit|wycofana|wycofano|wycofany|wycofane|cofnięta|cofnięto|cofnięty|anulowana|anulowano|anulowany|anulowane|stornowana|stornowano|wystornowana|wystornowano|odrzucone|odmówiono|nie powiodła się|nie powiodło się|nie powiódł się|nie udało się|nie została zrealizowana|niewystarczająca ilość środków|limit przekroczony|przekroczony limit|nie przeszła|nie przeszedł|odrzucenie|odwołana|odwołane|odwołano|odwołany
cs: zamitnuta|zamitnuto|zamitli|odmitnuta|odmitnuto|neuspesna|neuspesny|se nezdarila|nebyla|neprobehla|nedostatek|neprovedena|nezdarila|zrusena|neschvalena|nebyla schvalena|neautorizovana|neschvaleno|nepotvrzena|přerušena|přerušeno|nedostatek prostředků|pozastavena|pozastaveno|zastavena|zastaveno|zablokovana|zablokovano|vyprsela|vyprselo|prekracuje limit|prekracuje vas limit|stornována|stornován|stornováno|zrušena|zrušen|zrušeno|storno platby|zamítnut|odmítnut|neproběhl|nezdařila se|nezdařilo se|nepodařilo se|nepodařila se|selhala|selhalo|zablokovali jsme|nedostatečné prostředky|překročen limit|limit překročen|neúspěšné|zamítnutí|odmítnutí
sk: zamietnuta|zamietnute|zamietli|odmietnuta|neuspesna|nepodarilo|nepodarila|nedostatok|nebola|nevykonana|zrusena|neschvalena|nebola schvalena|neautorizovana|prerušená|nedostatok prostriedkov|pozastavena|pozastavene|zastavena|zastavene|zablokovana|zablokovane|vyprsala|vyprsalo|prekracuje limit|prekracuje vas limit|stornovaná|stornovaný|stornované|zrušená|zrušený|zrušené|zamietnutá|zamietnuté|zamietnutý|odmietnutá|odmietnuté|neprebehla|nevykonaná|neúspešná|neúspešný|nepodarilo sa|nepodarila sa|zlyhala|zlyhalo|zablokovaná|zablokovali sme|nedostatočný zostatok|limit prekročený|prekročený limit|zamietnutie|odmietnutie
sl: zavrnjena|zavrnjeno|neuspesna|neuspesno|ni uspelo|premalo sredstev|ni bila|preklicana|ni odobreno|ni odobrena|ni bilo odobreno|ni bila odobrena|neodobrena|zadrzana|zadrzano|ustavljena|ustavljeno|blokirana|blokirano|potekla|poteklo|stornirana|storniran|stornirano|preklican|preklicano|razveljavljena|razveljavljeno|zavrnjen|zavrnili smo|neuspešna|neuspešno|neuspešen|ni uspela|ni uspel|ni bila izvedena|ni bilo izvedeno|ni izvedena|ni izvedeno|nezadostna sredstva|ni dovolj sredstev|presežen limit|limit presežen|zavrnitev
hr: odbijena|odbijeno|neuspjesna|neuspjesno|nije uspjela|nije uspjelo|nedovoljno|nije provedena|nije izvrsena|nedostatna|nije odobrena|nije odobreno|nije odobren|neodobrena|nije autorizirana|zaustavljena|zaustavljeno|zaustavljen|obustavljena|obustavljeno|blokirana|blokirano|istekla|prelazi limit|stornirana|storniran|stornirano|otkazana|otkazan|otkazano|poništena|poništen|poništeno|odbijen|nije uspio|nije uspela|nije uspelo|nije uspeo|neuspješna|neuspješno|neuspješan|neuspešna|neuspešno|neuspešan|nije izvršena|nije izvršeno|nije prošla|nije prošlo|blokiran|nedovoljno sredstava|nema dovoljno sredstava|nedovoljan saldo|prekoračen limit|limit prekoračen|premašen limit|odbili smo|odbijanje
bs: odbijena|odbijeno|neuspjesna|neuspjesno|nije uspjela|nedovoljno|nije izvrsena|nije odobrena|nije odobreno|nije odobren|zaustavljena|zaustavljeno|zaustavljen|obustavljena|obustavljeno|blokirana|blokirano|istekla|stornirana|storniran|stornirano|otkazana|otkazan|otkazano|poništena|poništen|poništeno|odbijen|nije uspjelo|nije uspio|nije uspela|nije uspelo|nije uspeo|neuspješna|neuspješno|neuspješan|neuspešna|neuspešno|neuspešan|nije izvršena|nije izvršeno|nije provedena|nije prošla|nije prošlo|blokiran|nedovoljno sredstava|nema dovoljno sredstava|nedovoljan saldo|prekoračen limit|limit prekoračen|premašen limit|odbili smo|odbijanje
cnr: odbijena|odbijeno|neuspjesna|neuspjesno|nije uspjela|nedovoljno|nije izvrsena|nije odobrena|nije odobreno|nije odobren|zaustavljena|zaustavljeno|zaustavljen|obustavljena|obustavljeno|blokirana|blokirano|istekla|odbijen|nije uspjelo|nije uspio|nije uspela|nije uspelo|nije uspeo|neuspješna|neuspješno|neuspješan|neuspešna|neuspešno|neuspešan|nije izvršena|nije izvršeno|nije provedena|nije prošla|nije prošlo|otkazana|otkazano|otkazan|poništena|poništeno|poništen|stornirana|stornirano|storniran|blokiran|nedovoljno sredstava|nema dovoljno sredstava|nedovoljan saldo|prekoračen limit|limit prekoračen|premašen limit|odbili smo|odbijanje
sr: odbijena|odbijeno|neuspesna|neuspesno|nije uspela|nedovoljno|nije izvrsena|одбијена|неуспешна|недовољно|nije odobrena|nije odobreno|nije odobren|neodobrena|zaustavljena|zaustavljeno|zaustavljen|obustavljena|obustavljeno|blokirana|blokirano|istekla|заустављена|заустављено|обустављена|обустављено|блокирана|блокирано|истекла|stornirana|storniran|stornirano|otkazana|otkazan|otkazano|poništena|poništen|poništeno|сторнирана|сторниран|сторнирано|отказана|отказан|отказано|поништена|поништен|поништено|одбијено|odbijen|одбијен|nije uspjela|није успјела|nije uspjelo|није успјело|nije uspio|није успио|није успела|nije uspelo|није успело|nije uspeo|није успео|neuspješna|неуспјешна|neuspješno|неуспјешно|neuspješan|неуспјешан|neuspešna|neuspešno|неуспешно|neuspešan|неуспешан|nije izvršena|није извршена|nije izvršeno|није извршено|nije provedena|није проведена|није одобрена|nije prošla|није прошла|nije prošlo|није прошло|blokiran|блокиран|nedovoljno sredstava|недовољно средстава|nema dovoljno sredstava|нема довољно средстава|nedovoljan saldo|недовољан салдо|prekoračen limit|прекорачен лимит|limit prekoračen|лимит прекорачен|premašen limit|премашен лимит|odbili smo|одбили смо|odbijanje|одбијање
mk: одбиена|неуспешна|недоволно|не е извршена|odbiena|neuspesna|nedovolno|не е одобрена|не е одобрено|не е прифатена|запрена|запрено|запрен|блокирана|блокирано|истече|задржана|задржано|zaprena|zapreno|blokirana|blokirano|откажано|откажана|откажан|сторнирана|сторнирано|сторниран|поништена|поништено|поништен|одбиено|odbieno|одбиен|odbien|неуспешно|neuspesno|неуспешен|neuspesen|ne e izvrsena|не е извршено|ne e izvrseno|не успеа|ne uspea|не помина|ne pomina|otkazana|otkazano|ponistena|ponisteno|stornirana|stornirano|недоволно средства|nedovolno sredstva|нема доволно средства|nema dovolno sredstva|надминат лимит|nadminat limit|лимитот е надминат|limitot e nadminat|одбивање|odbivanje
bg: отказана|отказано|неуспешна|неуспешно|недостатъчна|недостатъчни|отхвърлена|otkazana|neuspeshna|nedostatachna|не е одобрена|не е одобрено|не беше одобрена|неодобрена|не е потвърдена|не е приета|спряна|спряно|спрян|блокирана|блокирано|изтече|задържана|задържано|сторнирано|сторнирана|сторниран|отменено|отменена|отменен|анулирано|анулирана|анулиран|otkazano|отказан|otkazan|othvarlena|отхвърлено|othvarleno|отхвърлен|othvarlen|neuspeshno|неуспешен|neuspeshen|не е изпълнен|ne e izpalnen|не е изпълнено|ne e izpalneno|не е извършена|ne e izvarshena|не беше|ne beshe|не бе одобрена|ne be odobrena|не успя|ne uspya|не премина|ne premina|anulirana|anulirano|anuliran|stornirana|stornirano|storniran|otmenena|otmeneno|blokirana|blokirano|недостатъчна наличност|nedostatachna nalichnost|недостатъчно средства|nedostatachno sredstva|няма достатъчно средства|nyama dostatachno sredstva|надвишен лимит|nadvishen limit|превишен лимит|previshen limit|отказ на|otkaz na|отхвърляне|othvarlyane
sq: refuzua|deshtoi|refuzuar|e pamjaftueshme|nuk u krye|i pamjaftueshem|u ndalua|u bllokua|ka skaduar|u pezullua|u refuzua|është refuzuar|dështoi|dështuar|ka dështuar|pasuksesshëm|i pasuksesshëm|e pasuksesshme|nuk u realizua|nuk u autorizua|nuk mund|anuluar|u anulua|është anuluar|stornuar|u stornua|bllokuar|fonde të pamjaftueshme|nuk ka fonde|tejkaluar limitin|limiti i tejkaluar|blerja u anulua|pagesa u anulua|refuzim
el: απορριφθηκε|απετυχε|απεριφθη|ανεπαρκες|δεν ολοκληρωθηκε|δεν εγινε|ακυρωθηκε|μη εγκεκριμενη|απορριψη|δεν εγκριθηκε|δεν επιβεβαιωθηκε|μπλοκαριστηκε|σταματησε|ανασταληκε|ανασταλθηκε|εχει λήξει|ακυρώθηκε|ακυρωμένη|ακύρωση|αντιλογίστηκε|αντιλογισμός|ανακλήθηκε|απορρίφθηκε|απορρίφθηκαν|απέτυχε|ανεπιτυχής|ακυρώθηκαν|δεν ολοκληρώθηκε|δεν πραγματοποιήθηκε|δεν εγκρίθηκε|δεν εκτελέστηκε|μπλοκαρίστηκε|ανεπαρκές υπόλοιπο|μη επαρκές υπόλοιπο|υπέρβαση ορίου
hu: elutasitva|elutasitottuk|sikertelen|nem sikerult|fedezethiany|nincs fedezet|visszautasitva|elutasitas|meghiusult|nem engedelyezett|nem engedelyeztuk|nincs jovahagyva|nem lett jovahagyva|megszakadt|nem jött létre|fedezethiány|leallitottuk|leallitasra kerult|felfuggesztettuk|felfuggesztve|letiltottuk|blokkoltuk|lejart|meghaladja a limit|visszavonták|visszavonva|visszavont|törölve|törölték|törölt|sztornózva|sztornózták|sztornó|érvénytelenítve|elutasítva|elutasítottuk|elutasított|sikertelenül|nem sikerült|nem teljesült|nem hajtottuk végre|meghiúsult|visszautasítva|visszautasítottuk|nincs elég fedezet|letiltva|sztornózott|limittúllépés|túllépi a limitet
ru: отказ|отклонен|отклонена|отклонено|неуспешно|неуспешна|не удалось|недостаточно|не выполнен|не выполнена|не прошла|не прошел|отменена|отменен|otkaz|otklonen|otklonena|nedostatochno|neuspeshno|ne vypolnen|otmena operacii|otmena operatsii|otmena pokupki|отмена операции|отмена покупки|otmenena blokirovka|отменена блокировка|ошибка|недействительна|недействителен|не одобрен|не одобрена|не одобрено|не подтвержден|не подтверждена|не принят|не принята|не авторизован|не получилось оплатить|не получилось|не удалось оплатить|приостановлен|приостановлена|приостановлено|заблокирован|заблокирована|заблокировано|остановлен|остановлена|остановлено|превышает лимит|просрочен|возвращен|возвращена|возвращено|сторнирован|сторнирована|сторнировано|аннулирован|аннулирована|аннулировано|отменено|отозван|отозвана|неверный пин|неверный пин-код|карта заблокирована|средства не списаны|не прошло|ne proshlo|отказали|otkazali|не хватает средств|ne hvataet sredstv|ne khvataet sredstv|не хватает денег|ne hvataet deneg|ne khvataet deneg|недостаточно средств|nedostatochno sredstv|недостаточно денег|nedostatochno deneg|превышен лимит|prevyshen limit|лимит превышен|limit prevyshen|отклонили|otklonili|отклонил|otklonil|не выполнено|ne vypolneno|не проведен|ne proveden|не проведена|ne provedena|не был выполнен|ne byl vypolnen|не состоялась|ne sostoyalas|ne sostoialas|не состоялся|ne sostoyalsya|ne sostoialsia|операция невозможна|operaciya nevozmozhna|operatsiia nevozmozhna|отклонение|otklonenie
uk: відмова|відхилено|відхилена|неуспішно|не вдалося|недостатньо|не виконано|скасовано|скасована|помилка|недійсна|не схвалено|не схвалена|не підтверджено|не прийнято|не вийшло оплатити|не вдалося оплатити|призупинено|призупинена|заблоковано|заблокована|зупинено|зупинена|перевищує ліміт|анульовано|анульована|анульований|скасований|скасування|сторновано|відкликано|не пройшла|ne proyshla|не пройшов|ne proyshov|не пройшло|ne proyshlo|не вистачає коштів|ne vystachaye koshtiv|недостатньо коштів|nedostatno koshtiv|перевищено ліміт|perevyshcheno limit|ліміт перевищено|limit perevyshcheno|відхилений|vidkhylenyy|відхилили|vidkhylyly|не проведено|ne provedeno|не проведена|ne provedena|операція неможлива|operatsiya nemozhlyva|не відбулася|ne vidbulasya|відхилення|vidkhylennya
kk: қабылданбады|жеткіліксіз|сәтсіз|орындалмады|бас тартылды|тоқтатылды|бұғатталды|қайтарылды|жойылды|болдырылмады|жеткиликсиз|қаражат жеткіліксіз|каражат жеткиликсиз|өтпеді|отпеди|төлем өтпеді|толем отпеди|сатсиз|кабылданбады|бугатталды|лимит асып кетті|лимит асып кетти|лимиттен асып кетті|лимиттен асып кетти|асып кетті|асып кетти|бас тарту
ky: четке кагылды|жетишсиз|аткарылган жок|ийгиликсиз|токтотулду|блоктолду|каражат жетишсиз|өткөн жок|откон жок|төлөм өткөн жок|толом откон жок|ишке ашкан жок|жокко чыгарылды|бөгөттөлдү|боготтолду|өчүрүлгөн|очурулгон|лимит ашты
uz: rad etildi|yetarli emas|amalga oshmadi|bekor qilindi|рад этилди|етарли эмас|амалга ошмади|otkaz|to'xtatildi|bloklandi|bekor boʻldi|бекор қилинди|mablag' yetarli emas|mablag yetarli emas|маблағ етарли эмас|o'tmadi|otmadi|ўтмади|to'lov o'tmadi|tolov otmadi|тўлов ўтмади|bajarilmadi|бажарилмади|muvaffaqiyatsiz|муваффақиятсиз|блокланди|muddati tugagan|муддати тугаган|limitdan oshdi|лимитдан ошди|rad etish|рад этиш
az: imtina|redd edildi|kifayet qeder|ugursuz|kifayet etmir|legv edildi|dayandirildi|bloklandi|vaxti bitdi|ləğv edildi|ləğv olundu|ləğv edilib|imtina edildi|rədd edildi|rədd olundu|uğursuz|uğursuz oldu|keçmədi|baş tutmadı|icra olunmadı|icra edilmədi|vəsait çatmır|vəsait kifayət etmir|kifayət qədər vəsait yoxdur|balans kifayət etmir|müddəti bitib|bloklanıb|limit aşılıb
tk: yetmeyar|sowsuz|ýeterlik däl|serişde ýeterlik däl|geçmedi|töleg geçmedi|başa barmady|ret edildi|ýatyryldy|şowsuz|möhleti gutardy|petiklendi|çäkden geçdi
tr: reddedildi|reddedilmistir|basarisiz|gerceklestirilemedi|yetersiz|yapilamadi|yapilamamistir|onaylanmadi|iptal edildi|iptal edilmistir|gerceklesmedi|gerceklesmemistir|tamamlanamadi|hatali|gecersiz|onaylanamadi|kabul edilmedi|alınamadı|alınamamıştır|tahsil edilemedi|zaman asimina ugradi|zaman asimi|durduruldu|bloke edildi|askiya alindi|limitinizi asiyor|iptal edilen|iptal oldu|geri döndü|geri alındı|geri çevrildi|reddedilmiştir|onaylanmadı|onaylanmamıştır|onaylanamadı|gerçekleşmedi|gerçekleşmemiştir|gerçekleştirilemedi|gerçekleştirilememiştir|yapılamadı|yapılamamıştır|ödenemedi|ödenememiştir|tahsil edilememiştir|başarısız|başarısız oldu|iptal edilmiştir|yetersiz bakiye|bakiye yetersiz|yetersiz limit|bakiyen yetersiz|bakiyeniz yetersiz|müsait değil|limitiniz aşıldığı|limit aşımı|limitinizi aştığı|alışverişine kapalı|işleme kapalı|hatalı şifre|yanlış şifre|süresi dolmuş
mn: амжилтгүй|хүрэлцэхгүй|цуцлагдлаа|amjiltgui|hureltsehgui|үлдэгдэл хүрэлцэхгүй|uldegdel hureltsehgui|төлөгдсөнгүй|tulugdsungui|хийгдсэнгүй|hiigdsengui|цуцлагдсан|tsutslagdsan|tsutslagdlaa|татгалзсан|tatgalzsan|татгалзлаа|tatgalzlaa|хаалттай|haalttai|блоклогдсон|bloklogdson|лимит хэтэрсэн|limit hetersen
ar: مرفوض|مرفوضه|تم رفض|رفض|لم تتم|لم يتم|فشل|فشلت|غير كاف|غير كافي|عدم كفايه|تعذر|غير ناجحه|ملغاه|تم الغاء|لم تنجح|رصيد غير كاف|لا يوجد رصيد كاف|لا يكفي|شيك مرتجع|تم ارجاع شيك|ارجاع الشيك|ارجاع شيك|بدون دفع|لم ينجح|لم تكتمل|لم يكتمل|لم تنفذ|لم ينفذ|غير ناجح|لم تقبل|لم يقبل|لم تعتمد|غير صالحه|غير صحيح|لم تتم الموافقة|لم يتم قبول|غير معتمدة|لم يتم اعتماد|تم ايقاف|موقوفه|تم حظر|محظوره|انتهت صلاحيه|تتجاوز الحد|يتجاوز الحد|محاوله|تمت محاوله|محاوله سحب|محاوله شراء|لم تمر|ما تمت|ما تم|ما مشت|ما مشتش|ما زبطت|ما نجحت|ما تمتش|متمتش|الرصيد مش كفايه|مش كفايه|ما يكفي|ما يكفيش|رصيدك ما يكفي|رفضت|اترفضت|انرفضت|انلغت|اتلغت|تم ابطال|الغيت|فشلت العمليه|لم تتم العمليه|تعذرت|تعذر اتمام|لم نتمكن|لم يكف|غير مصرح|غير مصرح به|غير مصرح بها|مشبوهه|مشبوه|بعد الغاء|بسبب الغاء|نتيجه الغاء|عن طلب ملغي|طلب ملغي|طلبك الملغي|الطلب الملغي|الرحله الملغاه|رحله ملغاه|الحجز الملغي|الطلبيه الملغاه
fa: ناموفق|رد شد|كافي نيست|موجودي ناكافي|لغو شد|انجام نشد|مسدود شد|متوقف شد|منقضی شد|برگشت خورد|باطل شد|موجودی کافی نبود|کافی نبود|اجرا نشد|تایید نشد|منسوخ شد|فسخ شد|اجرا نگردید|انجام نگردید|لغو گردید|غیرمجاز|غیر مجاز|مشکوک|namovafagh|بعد از لغو|لغو سفارش|سفارش لغو شده|سفر لغو شده|عدم موفقیت|عدم تایید
ur: ناکام|مسترد|ناکافی|نہیں ہو سکی|منسوخ|نہیں ہوئی|نہیں ہو سکا|مسترد کر دی گئی|ناکافی بیلنس|بیلنس ناکافی|بلاک|مشکوک|غیر مجاز|منسوخ شدہ
he: נדחתה|נדחה|סורבה|סורב|נכשלה|נכשל|אין יתרה|לא אושרה|לא בוצעה|בוטלה|יתרה לא מספיקה|לא אושר|נחסמה|נחסם|הופסקה|פג תוקף|חורגת מהמסגרת|בוטל|לא בוצע|לא עבר|לא עברה|לא הושלמה|לא הצליחה|העסקה נדחתה|נדחו|אין מספיק|אין כיסוי|לא מספיקה|חשודה|חשוד|לא מורשית|לא מוכרת|סירוב|דחייה
hi: असफल|विफल|अस्वीकृत|अपर्याप्त|नहीं हो सका|रद्द|अस्वीकार|रोक दिया गया|रोका गया|ब्लॉक किया गया|नहीं हो पाया|नहीं हो सकी|नहीं हुआ|असफल रहा|गलत पिन|ग़लत पिन|रद्द कर दिया गया|रद्द हो गया|फेल|फेल हो गया|nahi hua|nahi ho saka|asafal|radd
mr: अयशस्वी|नाकारला|अपुरी|अयशस्वी झाले|अयशस्वी झाला|रद्द|रद्द झाला|रद्द झाले|पुरेशी शिल्लक नाही|झाला नाही|झाले नाही|होऊ शकला नाही
ne: असफल|अस्वीकृत|अपर्याप्त|हुन सकेन|हुन सकेको छैन|रद्द|रद्द भयो|असफल भयो|गलत|गलत पिन|अपर्याप्त मौज्दात|भएन
bn: ব্যর্থ|প্রত্যাখ্যান|অপর্যাপ্ত|বাতিল|সফল হয়নি|অসফল|ব্যর্থ হয়েছে|সম্পন্ন হয়নি|ভুল পিন|বাতিল হয়েছে|বাতিল করা হয়েছে|প্রত্যাখ্যাত
ta: தோல்வி|நிராகரிக்கப்பட்டது|போதிய இருப்பு இல்லை|நடக்கவில்லை|தோல்வியுற்றது|ரத்து செய்யப்பட்டது|ரத்து|தவறான பின்|முடியவில்லை|செய்ய இயலவில்லை
si: අසාර්ථක|ප්‍රතික්ෂේප|ප්රතික්ෂේප|ප්‍රමාණවත් නොවේ|සිදු නොවීය|සිදු නොවුණි|අසාර්ථක විය|ප්‍රමාණවත් නැත|වැරදි|අවලංගු|අවලංගු කළ|අවලංගු විය
th: ไม่สำเร็จ|ถูกปฏิเสธ|ไม่เพียงพอ|ล้มเหลว|ไม่สามารถ|ยกเลิก|ผิดพลาด|ไม่ถูกต้อง|ไม่ได้รับอนุมัติ|ไม่ได้รับการอนุมัติ|ไม่อนุมัติ|ถูกระงับ|ถูกบล็อก|หมดเวลา|เกินวงเงิน|ไม่สามารถทำรายการ|ทำรายการไม่สำเร็จ|ยอดเงินไม่พอ|เงินไม่พอ|วงเงินไม่พอ|ถูกยกเลิก|ชำระไม่สำเร็จ|โอนไม่สำเร็จ|รายการไม่สำเร็จ|ถูกล็อก
lo: ບໍ່ສຳເລັດ|ຖືກປະຕິເສດ|ບໍ່ພຽງພໍ|ລົ້ມເຫຼວ|ຖືກຍົກເລີກ|ຜິດພາດ|ໝົດອາຍຸ|ບໍ່ສາມາດ|ເງິນບໍ່ພໍ|ຍອດເງິນບໍ່ພໍ|ຖືກລະງັບ|ບໍ່ໄດ້ຮັບການອະນຸມັດ|ບໍ່ຖືກຕ້ອງ|ຖືກບລັອກ|ບໍ່ອະນຸມັດ|ຍົກເລີກ
km: មិនជោគជ័យ|បរាជ័យ|ត្រូវបានបដិសេធ|មិនគ្រប់គ្រាន់|មិនបានជោគជ័យ|ត្រូវបានបោះបង់|បានបរាជ័យ|ត្រូវបានលុប|ផុតកំណត់|មិនអាច|សមតុល្យមិនគ្រប់គ្រាន់|ទឹកប្រាក់មិនគ្រប់គ្រាន់|ត្រូវបានទប់ស្កាត់|មិនត្រឹមត្រូវ|ត្រូវបានផ្អាក|មិនត្រូវបានអនុម័ត
my: မအောင်မြင်|ငြင်းပယ်|မလုံလောက်|မအောင်မြင်ပါ|ငြင်းပယ်ခံရ|ငြင်းပယ်ပါသည်|ပိတ်ထား|ပိတ်ဆို့|သက်တမ်းကုန်|လက်ကျန်မလုံလောက်|လက်ကျန်ငွေ မလုံလောက်|ကျရှုံး|မှားယွင်း|မရပါ|ဆောင်ရွက်၍မရ
vi: khong thanh cong|that bai|tu choi|khong du|bi huy|khong duoc chap nhan|khong thuc hien duoc|giao dich loi|loi giao dich|không được chấp thuận|không được duyệt|chưa được duyệt|bi chan|bi tam dung|bi dung|het han|vuot han muc|đã hủy|bị hủy|đã huỷ|bị huỷ|thất bại|không đủ số dư|số dư không đủ|bị từ chối|bị khóa|bị hoàn|đã bị hủy|không thành công do|chưa thành công|hết hiệu lực|không thể thực hiện|không thể xử lý|bị lỗi|gặp lỗi
id: gagal|ditolak|tidak cukup|dibatalkan|tidak berhasil|tidak dapat|tidak valid|kesalahan|tidak disetujui|belum disetujui|diblokir|dihentikan|kedaluwarsa|ditangguhkan|melebihi limit|ditarik kembali|batal|belum berhasil|tidak dapat diproses|tidak bisa diproses|saldo kurang|saldo tidak cukup|kadaluarsa|kadaluwarsa|expired|terblokir|belum dapat diproses|tidak terkirim|tidak jadi|belum terkirim|pin salah|transaksi gagal|pembayaran gagal|gagal diproses|dana tidak cukup|melebihi batas|penolakan
ms: gagal|tidak berjaya|tidak mencukupi|dibatalkan|tidak dapat|tidak diluluskan|disekat|dihentikan|tamat tempoh|ditangguhkan|melebihi had|ditarik balik|tidak dapat diproses|tidak sah|digantung|luput|telah dibatalkan|baki tidak mencukupi|pembayaran ditolak|bayaran ditolak|ditolak oleh bank|telah tamat|tidak lulus|tidak dibenarkan|bayaran gagal|pin salah|kad ditolak
fil: hindi natuloy|hindi nagtagumpay|kulang ang|na-decline|hindi pumasok|nabigo|kinansela|nakansela|binawi|na-cancel|na-void|hindi nakumpleto|hindi naproseso|hindi maproseso|hindi sapat|walang sapat|na-reject|tinanggihan|na-block|naka-block|expired|nag-expire|failed|bigo|kulang ang balance|kulang ang pondo|hindi naipadala
zh-Hans: 失败|被拒绝|余额不足|未成功|交易拒绝|已取消|不足|被拒|拒绝|入账撤销|入账取消|存入撤销|转入撤销|未获批准|未授权|未批准|未获授权|被拦截|已拦截|超时|已过期|被冻结|被阻止|超出限额|超过限额|交易失败|支付失败|付款失败|转账失败|扣款失败|未能|未扣款|未到账|已撤回|已退票|密码错误|次数超限|受限|已关闭|被取消|已取消交易|无法完成|不通过|未通过|拒付|遭拒|遭拒绝|付款遭拒|交易遭拒
zh-Hant: 失敗|被拒絕|餘額不足|未成功|交易拒絕|已取消|不足|被拒|拒絕|未獲批准|入帳撤銷|入賬撤銷|入帳取消|存入撤銷|未授權|未批准|未獲授權|被攔截|已攔截|逾時|已過期|被凍結|被阻止|超出限額|超過限額|不獲批核|不獲批|不獲批准|未能批核|不獲接納|未能完成|未能|已超出|超出每日|交易失敗|扣款失敗|轉帳失敗|付款失敗|結餘不足|密碼錯誤|無法完成|無法扣款|未入帳|退票|被取消|已撤回|未核准|不核准|核准失敗|未獲核准|未能核准|拒付|遭拒|遭拒絕|付款遭拒|交易遭拒
ja: できませんでした|失敗|承認されませんでした|残高不足|エラー|キャンセル|否認|ご利用いただけません|入金取消|入金取り消し|振込取消|承認できません|承認されません|停止されました|ブロックされました|期限切れ|限度額を超え|限度額超過|送金されていません|送金していません|振り込まれていません|引き落とされていません|引き落としされていません|支払われていません|支払いされていません|決済されていません|処理されていません|完了していません|入金されていません|利用されていません|成立していません|受け付けていません|不成立|ご利用できませんでした|決済できませんでした|引き落としできませんでした|お引き落としができませんでした|引き落としができません|振込できませんでした|送金できませんでした|お取り扱いできません|利用停止|取り消されました|暗証番号相違|残高が不足|残高不足のため|不正出金を検知|不正利用を検知|不正な取引|不正アクセス|不承認|承認不可
ko: 실패|거절|잔액부족|한도초과|승인거절|불가|거부|잔액 부족|한도 초과|정지|입금취소|입금 취소|입금이 취소|이체취소|이체 취소|송금취소|송금 취소|승인되지 않았습니다|승인 거절|차단되|차단됐|중단되|중단됐|시간 초과|시간초과|결제실패|결제 실패|이체실패|출금실패|한도를 초과|잔액이 부족|비밀번호 오류|비밀번호가 틀|처리되지 않|완료되지 않|되지 않았습니다|못했습니다|할 수 없습니다|반려|오류로|이상출금|부정사용|의심거래|이상거래
sw: haikufanikiwa|imeshindikana|imeshindwa|hakuna salio|salio halitoshi|imekataliwa|umeshindwa|hailingani|haijakamilika|haijaidhinishwa|hayakufanikiwa|hayajakamilika|umezuiwa|imezuiwa|umesimamishwa|imesimamishwa|muda umeisha|yamefutwa|imefutwa|umefutwa|imebatilishwa|yamebatilishwa|imerudishwa|yamerudishwa|haijatumwa|hazijatumwa|hazikutumwa|haikutumwa|halijafanikiwa|hayakukamilika|haikukamilika|haukukamilika|haukufanikiwa|haujafanikiwa|haujakamilika|hazijakamilika|hazitoshi|haitoshi|hazikutosha|haijasajiliwa|haikuwezekana|haiwezekani|hatukuweza|haijathibitishwa|hayajalipwa|haijalipwa|haikulipwa|hayakulipwa|haijapokelewa|huna pesa za kutosha|huna fedha za kutosha|pesa haitoshi|fedha hazitoshi|umekosea|umekosea namba ya siri|imeghairiwa|umeghairiwa|yameghairiwa|lililoghairiwa|uliyoghairi|umeghairi|yamekataliwa|umekataliwa|zimekataliwa|umebatilishwa|imekwama|yameshindikana|umeshindikana|yameshindwa|si sahihi|sio sahihi|muda umekwisha|kadi imezuiwa|imefungwa|kukataliwa
am: አልተሳካም|በቂ ሂሳብ የለም|ውድቅ|አልተፈጸመም|አልተቻለም|መላክ አልተቻለም|አልወጣም|ተሰርዟል|በመሰረዙ|በመሰረዝዎ|ተቀባይነት አላገኘም|በቂ ገንዘብ የለዎትም|በቂ ሂሳብ ስለሌለዎት|በቂ ቀሪ ሂሳብ ስለሌለዎት|የተሳሳተ|ታግዷል|ጊዜው አልፏል|አልጸደቀም|አልተጠናቀቀም|አልተከፈለም|አልተላከም|ከሽፏል|ውድቅ ሆኗል
so: ma guulaysan|kuma filna|waa la diiday|fashilmay|ma dhicin|waa fashilantay|fashilantay|ma dhammaystirmin|ma suurtagelin|suurtagal ma noqon|waa la joojiyay|la joojiyay|waa la buriyay|la buriyay|la diiday|ayaa la diiday|waa khalad|ma diiwaangashana|waa la xannibay|la xannibay|lama aqbalin|lama bixin|lama dirin|haraagaagu kuguma filna|kuma filnaan
rw: ntibyakunze|ntahagije|byanze|kwishyura byanze|ntibyagenze neza|ntiyoherejwe|ntiyakiriwe|nta giceri|nta giceri cyavuye|yaseswe|byasheshwe|yahagaritswe|yahagaritse|byahagaritswe|si wo|ntiyemewe|ntibyemewe|ntibyemejwe|ntabwo byemewe|yanzwe|nta mafaranga ufite|amafaranga ntahagije|ntuhagije|ntufite amafaranga ahagije|yarengeje igihe|ntiyishyuwe|ntabwo yoherejwe
mg: tsy nety|tsy ampy|nolavina|tsy lasa|tsy ampy ny vola|tsy tafita|tsy vita|nofoanana|foana|foana ny|diso ny kaody|tsy nekena|tsy mety|tsy voaray|tapitra ny fotoana|voasakana|tsy nandeha|tsy nahomby ny|tsy voaloa|tsy naloa|tsy nalefa
ht: echwe|pa pase|pa gen ase|refize
pap: no a logra|rechasa|insuficiente|denega
ka: უარყოფილია|წარუმატებელი|არასაკმარისი|ვერ შესრულდა|შეფერხდა|შეჩერდა|დაიბლოკა|შეჩერებულია|დაბლოკილია|გაუქმდა|გაუქმებულია|გაუქმებული|უკუგატარდა|ver shesrulda|ვერ განხორციელდა|ver ganxorcielda|ver gankhortsielda|uaryofilia|uarqofilia|უარყოფილი|uaryofili|uarqofili|საკმარისი თანხა არ არის|sakmarisi tanxa ar aris|sakmarisi tankha ar aris|არასაკმარისი თანხა|arasakmarisi tanxa|arasakmarisi tankha|gauqmda|gaukmda|gauqmebulia|gaukmebulia|ბარათი დაბლოკილია|barati dablokilia|warumatebeli|tsarumatebeli|ლიმიტი გადაჭარბებულია|limiti gadacharbebulia|უარყოფა|uaryofa|uarqofa
hy: մերժվել|մերժված|անբավարար|չհաջողվեց|ձախողվել|արգելափակվել է|կասեցվել է|դադարեցվել է|չեղարկվել է|չեղարկված|չեղարկվեց|մերժվել է|մերժված գործարք|չստացվեց|չի կատարվել|չի կատարվում|բավարար չեն|միջոցները բավարար չեն|չեղարկված է|արգելափակված է|ձախողվեց|սխալ|մերժում
tet: falla|la susesu|kansela|kansela tiha|kanseladu|la konsege|rejeita|rejeitadu|la aprova|rekuza|rekuzadu|la bele|saldu la sufisiente|la natoon|bloqueia ona|bloqueadu|falla ona|espira ona|la valida|la remata
be: прыпынена|прыпынена|заблакавана|спынена|адменена|адменены|ануляваны|скасаваны|адмова|адхілена
gu: નિષ્ફળ|નિષ્ફળ ગયો|નિષ્ફળ થયો|નિષ્ફળ રહ્યો|નકારવામાં આવ્યો|નકારાયો|રદ કરવામાં આવ્યો|રદ થયો|અસફળ|થયો નથી|થયા નથી|અપૂરતું બેલેન્સ
pa: ਅਸਫਲ|ਅਸਫ਼ਲ|ਅਸਫਲ ਰਿਹਾ|ਨਾਮਨਜ਼ੂਰ|ਰੱਦ ਕੀਤਾ|ਰੱਦ|ਫੇਲ੍ਹ|ਨਹੀਂ ਹੋਇਆ|ਨਹੀਂ ਹੋਏ
kn: ವಿಫಲ|ವಿಫಲವಾಗಿದೆ|ವಿಫಲವಾಯಿತು|ನಿರಾಕರಿಸಲಾಗಿದೆ|ತಿರಸ್ಕರಿಸಲಾಗಿದೆ|ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ|ರದ್ದು|ಆಗಿಲ್ಲ|ಯಶಸ್ವಿಯಾಗಿಲ್ಲ
ml: പരാജയപ്പെട്ടു|നിരസിച്ചു|നിരസിക്കപ്പെട്ടു|റദ്ദാക്കി|വിജയിച്ചില്ല|പൂർത്തിയായില്ല|നടന്നില്ല
te: విఫలమైంది|విఫలమయింది|విఫలం|తిరస్కరించబడింది|తిరస్కరించారు|రద్దు చేయబడింది|రద్దు|జరగలేదు|పూర్తి కాలేదు
ckb: سەرکەوتوو نەبوو|ڕەتکرایەوە|رەتکرایەوە|هەڵوەشێندرایەوە|شکستی هێنا
`),
  pending: lines(`
ne: भुक्तानी बाँकी|प्रक्रियामा
si: බලාපොරොත්තුවෙන්|පොරොත්තුවෙන්|පොරොත්තු ලේඛනයේ
ta: நிலுவையில்|நிலுவையில் உள்ளது
ur: زیر التوا|زیر التواء|التوا میں
mn: түгжигдсэн дүн|tugjigdsen dun|дүн түгжсэн|dun tugjsen|хүлээгдэж байна|huleegdej baina|хүлээгдэж буй|huleegdej bui|хүлээгдэж байгаа|huleegdej baigaa
uz: band qilindi|банд қилинди|band qilingan|банд қилинган
ky: резервдөө|резервдоо
ka: თანხის დაბლოკვა|tanxis dablokva|tankhis dablokva|დაბლოკილი თანხა|dablokili tanxa|dablokili tankha|თანხის რეზერვაცია|tanxis rezervacia|tankhis rezervatsia|თანხის დაჯავშნა|tanxis dajavshna|tankhis dajavshna
hy: արգելափակված գումար|գումարի արգելափակում|սպասման մեջ|սպասում է
be: рэзерваванне|рэзерваванне сродкаў|блакіроўка сродкаў|папярэдняя аўтарызацыя
af: in proses|in afwagting|voorlopig|wag vir bevestiging|wag vir goedkeuring|word tans verwerk
am: እየተጠበቀ|በማጣራት ላይ|በሂደት ላይ ነው|በመጠባበቅ ላይ ነው|እየተከናወነ
mg: eo am-piandrasana|eo am-pikarakarana|mbola miandry|miandry fanamafisana
rw: bitegerejwe|birategerejwe|biri gutunganywa|biracyasuzumwa|biracyategerejwe
so: waa la hubinayaa|la hubiyo|ka shaqaynaynaa|waa lagu guda jiraa|sugaya xaqiijin
my: စောင့်ဆိုင်းနေ|အတည်ပြုချက် စောင့်ဆိုင်း|စစ်ဆေးနေ|ဆောင်ရွက်နေ|ဆောင်ရွက်နေပါသည်|လုပ်ဆောင်နေ
km: កំពុងរង់ចាំ|រង់ចាំការបញ្ជាក់|កំពុងពិនិត្យ|កំពុងផ្ទៀងផ្ទាត់
lo: ກຳລັງກວດສອບ|ລໍຖ້າການຢືນຢັນ|ລໍຖ້າອະນຸມັດ|ລໍຖ້າດຳເນີນການ|ຢູ່ລະຫວ່າງດຳເນີນການ
tet: hein|hein konfirmasaun|sei prosesa hela|iha prosesu|pendente|prosesa hela
fil: hinihintay|naghihintay|pending|kasalukuyang pinoproseso|pinoproseso pa|for posting|hindi pa napo-post|nakabinbin|naghihintay pa
kk: растауды күтуде|растауды кутуде|күтуде|кутуде|өңделуде|онделуде|резервтеу|соманы резервтеу|күтілуде|кутилуде|күту үстінде|куту устинде
sq: në pritje|pret|pret miratimin|në proces|po procesohet|në përpunim|rezervuar|rezervim|paraautorizim|bllokim fondesh|bllokim shume|shuma e bllokuar
mk: на чекање|na cekanje|чека|ceka|чека одобрение|ceka odobrenie|во обработка|vo obrabotka|се обработува|se obrabotuva|резервирано|rezervirano|резервација|rezervacija|предавторизација|predavtorizacija|во тек|vo tek|блокирани средства|blokirani sredstva|резервирани средства|rezervirani sredstva
sl: v obdelavi|na čakanju|čaka|čaka na|rezervirano|rezervirana|predavtorizacija|v teku|čaka na potrditev|rezervacija sredstev|rezervacija zneska
cnr: na čekanju|čeka|čeka se|čeka se vaše odobrenje|čeka odobrenje|u obradi|obrađuje se|rezervirano|rezervisano|rezervacija|predautorizacija|u tijeku|u toku
bs: na čekanju|čeka|čeka se|čeka se vaše odobrenje|čeka odobrenje|u obradi|obrađuje se|rezervirano|rezervisano|rezervacija|predautorizacija|u tijeku|u toku|blokirana sredstva|preautorizacija|rezervacija iznosa|predautorizacije|predautorizaciju|predautoriziran|predautorizirano|predautorizovano
is: í bið|bíður|frátekið|frátekin|í vinnslu|bíður staðfestingar
en: on hold|hold of|has been held|temporary hold|authorization hold|awaiting|is processing|being processed|yet to be|not yet|will be posted|held until|to accept|to claim|claim your|accept it|accept the|to receive it|to release|funds blocked|amount blocked|pre-auth|pre auth|preauth|pre-authorization|pre-authorisation|pre authorization|pre authorisation|status: initiated|has been initiated|is initiated|was initiated|been initiated|subject to being cleared|subject to clearance|subject to clearing|subject to realisation|subject to realization|was attempted|attempted at|attempted on|deposit your money by|deposit your funds by|to deposit your money|deposit your money|deposit it by|tap to verify|to verify it|verify this payment|verify a payment|verify your payment|verify this transaction|verify the transaction|you're making|you are making|confirm this payment|approve this payment|approve this transaction|approve this purchase|waiting for your approval|needs your approval|on its way|on the way|on their way|to be approved|to be confirmed|to be authorised|to be authorized|awaiting approval|awaiting confirmation|pending approval|once approved|if approved|must be approved|needs to be approved|payment processing|processing payment|still processing|reservation of funds|to pre-authorize|to pre-authorise|to preauthorize|to preauthorise|has pre-authorised|has pre-authorized|pre-authorised|pre-authorized|preauthorised|preauthorized|placed a hold|hold was placed|a hold of|hold placed|hold has been placed|card check|card verification|account verification
es: pendiente|en proceso|en revision|retenido|retenida|en espera|por confirmar|preautorizacion|bloqueo temporal|para liberar|por acreditar|aguarde|en camino|por autorizar|por aprobar|pendiente de aprobacion|pendiente de autorizacion|pendiente de confirmar|debe ser autorizada|debe ser aprobada|bloqueo de fondos|fondos bloqueados|importe bloqueado|fondos retenidos|en garantía|en garantia|como garantía|como garantia|en calidad de garantía|el monto se libera|el monto se liberará|el importe se liberará|el monto será liberado|preautorizar|para preautorizar|pre-autorizar|pre autorizar|ha preautorizado|preautorizo|pre-autorizacion|pre autorizacion|verificación de tarjeta|verificacion de tarjeta|verificación de tu tarjeta|comprobación de tarjeta|validación de tarjeta
pt: pendente|em analise|em processamento|em processo|aguardando|agendada|agendado|bloqueio temporario|pre-autorizacao|para liberar|retido|aguarde|aguarda|em aberto|a caminho|aguardando aprovacao|aguardando confirmacao|pendente de aprovacao|a aprovar|valor bloqueado|montante cativo|em garantia|como garantia|como caução|a título de caução|o valor será liberado|pre-autorizar|preautorizar|pre autorizar|pre-autorizou|preautorizou|preautorizacao|pre-autorizado|pre-autorizada|a aguardar|agendamento via|agendamento pix|agendamento de|agendamento realizado|agendamento efetuado|agendamento confirmado|agendamento feito|verificação de cartão|verificação do cartão|validação de cartão|validação do cartão
fr: en attente|en cours de traitement|en cours|preautorisation|blocage temporaire|a confirmer|en suspens|veuillez patienter|en route|en chemin|a valider|en attente de validation|doit etre valide|doit etre validee|doit etre confirme|doit etre confirmee|attend votre validation|attend votre confirmation|attend votre accord|a ete signalee comme suspecte|a ete signale comme suspect|signalee comme suspecte|pré-autorisation|montant réservé|pre-autorise|preautorise|pre-autoriser|preautoriser|a pre-autorise|a preautorise|une pre-autorisation|une preautorisation|vérification de carte|vérification de votre carte|vérification de la carte|contrôle de carte
it: in attesa|in elaborazione|in corso|in sospeso|prenotata|preautorizzazione|da confermare|in lavorazione|attendere|attendi|da autorizzare|in attesa di approvazione|in attesa di autorizzazione|deve essere autorizzata|deve essere confermata|importo bloccato|blocco importo|importo prenotato|è stato inserito|e' stato inserito|è stata inserita|e' stata inserita|preautorizzato|pre-autorizzato|preautorizzare|pre-autorizzare|ha preautorizzato|preautorizzata|verifica carta|verifica della carta|controllo carta
ro: in asteptare|in curs|blocata|blocat|preautorizare|in procesare|in curs de procesare|in asteptarea aprobarii|trebuie aprobata|trebuie confirmata|în așteptare|în curs|în procesare|se procesează|rezervat|așteaptă|blocare suma|blocare sumă|rezervare suma|rezervare sumă|suma rezervata|preautorizat|preautorizarea|a preautorizat|pre-autorizare
de: ausstehend|vorgemerkt|in bearbeitung|reserviert|reservierung|wartet auf|vorlaufig|geblockt|bitte warten|auf dem weg|unterwegs|genehmigt werden|freigegeben werden|bestatigt werden|autorisiert werden|bestaetigt werden|wartet auf freigabe|wartet auf bestatigung|kartenzahlung angefragt|kartenumsatz angefragt|umsatz angefragt|Reservierung|in Bearbeitung|wird bearbeitet|wird geprüft|noch nicht gebucht|zur Freigabe|vorreservierung|reservierter betrag|vorautorisiert|vorzuautorisieren|hat vorautorisiert|vorab autorisiert|vorautorisierungen|kartenprüfung|kartenverifizierung|kartenüberprüfung|kartencheck
nl: in behandeling|gereserveerd|wacht op|in afwachting|reservering|nog niet|onderweg|goedgekeurd worden|worden goedgekeurd|bevestigd worden|worden bevestigd|wacht op goedkeuring|wacht op bevestiging|wordt verwerkt|nog niet verwerkt|voorautorisatie|gereserveerd bedrag|heeft gereserveerd|voorlopig gereserveerd|vooraf geautoriseerd|reservering op je pas|kaartcontrole|kaartverificatie|controle van je kaart
sv: reserverat|reserverad|vantar|behandlas|under behandling|preliminar|reserverats|väntar|väntande|preliminär|preliminärt|väntar på godkännande|förhandsreservation|reserverat belopp|har reserverat|forauktorisering|forhandsgodkannande|kortkontroll|kortverifiering
nb: reservert|venter|under behandling|avventer|er reservert|til godkjenning|venter på godkjenning|forhåndsreservasjon|reservert beløp|har reservert|forhandsautorisasjon|forhandsautorisert|forhandsreservasjon|kortkontroll|kortverifisering
da: reserveret|afventer|under behandling|er reserveret|venter på|er på vej|behandles|forhåndsreservation|reserveret beløb|har reserveret|forhandsgodkendelse|forhandsreservation|forhandsautorisation|kortkontrol|kortverificering|korttjek
fi: varattu|katevaraus|odottaa|kasittelyssa|varaus|käsittelyssä|käsitellään|vahvistamatta|odottaa vahvistusta|ennakkovaraus|varattu summa|katevarauksen|katevarauksesta|ennakkovarauksen|varasi kortiltasi|kortin tarkistus|kortin vahvistus
et: broneeritud|ootel|menetluses|ootab|ootab kinnitust|ootab kinnitamist|töötlemisel|broneering|broneeriti|reserveeritud|eelautoriseerimine|broneeritud summa
lv: rezervets|gaida|apstrade|gaida apstiprinājumu|gaida apstiprināšanu|tiek apstrādāts|apstrādē|rezervēts|rezervēta|rezervācija|bloķēta summa|rezervēta summa|summas rezervēšana
lt: rezervuota|laukia|vykdoma|apdorojama|laukiama|laukia patvirtinimo|apdorojamas|rezervavome|rezervacija|vykdomas|lėšų rezervavimas|rezervuota suma|sumos rezervavimas
pl: oczekuje|w trakcie|zablokowane|rezerwacja|w realizacji|w drodze|do zatwierdzenia|do potwierdzenia|oczekuje na zatwierdzenie|oczekuje na potwierdzenie|musi zostac zatwierdzona|oczekująca|oczekujący|w trakcie realizacji|przetwarzana|przetwarzany|przetwarzamy|blokada środków|rezerwacja środków|autoryzacja wstępna|czeka na|w toku|zarezerwowano|zarezerwowaliśmy|preautoryzacja|preautoryzacji|preautoryzacje|preautoryzowal|preautoryzowano|weryfikacja karty|sprawdzenie karty
cs: blokace|blokovano|ceka na|zpracovava se|rezervace|nezauctovan|ceka na schvaleni|ceka na potvrzeni|ke schvaleni|k potvrzeni|čekající|zpracováváme|blokovali jsme|rezervovali jsme|předautorizace|v řešení|čeká na schválení|čeká na potvrzení|predautorizace|predautorizaci|predautorizovano|predautorizoval|čeká na zpracování|čeká na provedení|čeká|ověření karty|kontrola karty
sk: blokacia|blokovane|caka na|spracovava sa|rezervacia|čaká na|čakajúca|spracováva sa|spracúva sa|blokácia|blokovali sme|rezervácia|rezervovali sme|predautorizácia|čaká na schválenie|predautorizacia|predautorizaciu|predautorizacie|predautorizoval|čaká na spracovanie|čaká na potvrdenie|čaká|overenie karty|kontrola karty
hu: zarolas|zarolva|zaroltunk|fuggoben|feldolgozas alatt|foglalas|varakozik|zárolás|zárolva|zároltunk|zároltuk|foglalás|függőben|folyamatban|feldolgozás alatt|jóváhagyásra vár|várakozik|előengedélyezés|zárolt összeg|összeg zárolása|eloengedelyezes|eloengedelyezest|eloengedelyezett|eloengedelyezesi
el: σε εκκρεμοτητα|δεσμευση|δεσμευτηκε|υπο επεξεργασια|εκκρεμει|σε εκκρεμότητα|εκκρεμεί|σε επεξεργασία|υπό επεξεργασία|δέσμευση|δεσμεύτηκε|δεσμεύτηκαν|προέγκριση|αναμένεται|προεγκριση|προεξουσιοδοτηση|προδεσμευση
bg: блокирана|блокирани|в изчакване|обработва се|резервирана|blokirana|v izchakvane|изчаква|izchakva|чака одобрение|chaka odobrenie|чака потвърждение|chaka potvarzhdenie|obrabotva se|в процес на|v protses na|блокирана сума|blokirana suma|блокирахме|blokirahme|резервирахме|rezervirahme|резервация|rezervatsiya|преавторизация|preavtorizatsiya|резервиране|rezervirane|резервирана сума|rezervirana suma|предварителна оторизация|predvaritelna otorizatsiya
hr: rezervirano|rezervacija|u obradi|na cekanju|blokirano|na čekanju|čeka|čeka se|čeka se vaše odobrenje|čeka odobrenje|obrađuje se|rezervisano|predautorizacija|u tijeku|u toku|blokirana sredstva|preautorizacija|rezervacija iznosa|predautorizacije|predautorizaciju|predautoriziran|predautorizirano|predautorizovano
sr: rezervisano|rezervacija|u obradi|na cekanju|blokirano|резервисано|у обради|na čekanju|на чекању|čeka|чека|čeka se|чека се|čeka se vaše odobrenje|чека се ваше одобрење|čeka odobrenje|чека одобрење|obrađuje se|обрађује се|rezervirano|резервирано|резервација|predautorizacija|предауторизација|u tijeku|у тијеку|u toku|у току|blokirana sredstva|блокирана средства|preautorizacija|преауторизација|rezervacija iznosa|резервација износа|predautorizacije|предауторизације|predautorizaciju|предауторизацију|predautoriziran|предауторизиран|predautorizirano|предауторизирано|predautorizovano|предауторизовано
ru: в обработке|ожидает|заморожено|заблокировано|холд|резерв|обрабатывается|предавторизация|v obrabotke|ожидает подтверждения|ожидает одобрения|требует подтверждения|должен быть подтвержден|ozhidaet podtverzhdeniya|ozhidaet podtverzhdeniia|на проверке|na proverke|зарезервировано|zarezervirovano|зарезервирована|zarezervirovana|зарезервировали|zarezervirovali|бронь|bron|удержание средств|uderzhanie sredstv|удерживается|uderzhivaetsya|uderzhivaetsia|на рассмотрении|na rassmotrenii|резервирование|rezervirovanie|резервирование средств|rezervirovanie sredstv|холдирование|holdirovanie|kholdirovanie|холдирование средств|holdirovanie sredstv|kholdirovanie sredstv|блокировка суммы|blokirovka summy|блокировка средств|blokirovka sredstv|предварительная авторизация|predvaritelnaya avtorizaciya|predvaritelnaia avtorizatsiia|predavtorizaciya|predavtorizatsiia|предавторизации|predavtorizacii|predavtorizatsii|предавторизацию|predavtorizaciyu|predavtorizatsiiu|преавторизация|preavtorizaciya|preavtorizatsiia|преавторизацию|preavtorizaciyu|preavtorizatsiiu|проверка карты|proverka karty|верификация карты|verifikaciya karty|verifikatsiia karty
uk: в обробці|очікує|заблоковано|резерв|обробляється|очікує підтвердження|ochikuye pidtverdzhennya|на перевірці|na perevirtsi|зарезервовано|zarezervovano|зарезервована|zarezervovana|утримання коштів|utrymannya koshtiv|резервування|rezervuvannya|резервування коштів|rezervuvannya koshtiv|блокування коштів|blokuvannya koshtiv|блокування суми|blokuvannya sumy|попередня авторизація|poperednya avtoryzatsiya|попередню авторизацію|poperednyu avtoryzatsiyu|преавторизація|preavtoryzatsiya|перевірка картки|perevirka kartky|верифікація картки|veryfikatsiya kartky
tr: beklemede|provizyon|bekleniyor|isleme alindi|bloke|onay bekliyor|islemde|onayinizi bekliyor|onaylanmasi gerekiyor|onaylanmayi bekliyor|onayını bekliyor|onayınızı bekliyor|bekliyor|işlemde|işleniyor|inceleniyor|provizyonda|blokaj|bloke tutar|on otorizasyon|on provizyon|on otorizasyonu|on provizyonu|kart doğrulama|kart kontrolü
az: gozlemede|bloklan|icradadir|təsdiq gözləyir|gözləyir|gözləmədə|emalda|bloklanma|məbləğ bloklanıb
ar: قيد المعالجه|معلق|معلقه|قيد التنفيذ|محجوز|حجز مبلغ|قيد الانتظار|بانتظار|قيد المراجعه|تفويض عبر الانترنت|تفويض شراء|تفويض مسبق|خاضعه لعمليه تدقيق|خاضع للتحصيل|خاضعه للتحصيل|برسم التحصيل|مؤقتا|بشكل مؤقت|بصوره مؤقته|مبلغ محجوز|التحقق من البطاقة|فحص البطاقة
fa: در انتظار|در حال پردازش|مسدود|رزرو|مبلغ مسدود|مسدودی|بلوکه شد|در حال بررسی|بررسی درخواست
he: בהמתנה|ממתין|ממתינה|בטיפול|בהקפאה|שריון מסגרת|סכום משוריין|הקפאת סכום
hi: लंबित|प्रक्रिया में|रोक
bn: অপেক্ষমান|প্রক্রিয়াধীন
th: รอดำเนินการ|กำลังดำเนินการ|รอการยืนยัน|กันวงเงิน|กำลังตรวจสอบ|กำลังรอ|รอผล|รออนุมัติ|อยู่ระหว่างตรวจสอบ
vi: dang xu ly|cho xu ly|tam giu|phong toa|cho xac nhan|chờ duyệt|đang chờ|đang chờ xử lý|đang được xử lý|chờ thanh toán|đang chờ xác nhận|đang tạm giữ|tạm khóa|đang kiểm tra|uy quyen truoc
id: menunggu|sedang diproses|tertunda|diblokir|dalam proses|masih diproses|menunggu konfirmasi|menunggu verifikasi|sedang dikirim|sedang dalam proses|sedang kami proses|dalam antrian|sedang menunggu|hold dana|pra-otorisasi|praotorisasi|pra otorisasi
ms: sedang diproses|menunggu|tertangguh|ditahan|belum selesai|menunggu kelulusan|menunggu pengesahan|masih diproses|dalam semakan|sedang disemak|prakebenaran|pra-kebenaran|pra kebenaran
zh-Hans: 处理中|待确认|冻结|预授权|待入账|待领取|审核中
zh-Hant: 處理中|待確認|凍結|預授權|待入帳|待領取|審核中|預先授權
ja: 処理中|保留|承認待ち|確認中|仮売上|事前承認|仮オーソリ|オーソリ
ko: 처리중|대기|보류|가승인|처리 중|접수|선승인
sw: inasubiri|inashughulikiwa|inachakatwa|yanasubiri|zinasubiri|yanachakatwa|unachakatwa|zinachakatwa|yanashughulikiwa|unashughulikiwa|zinashughulikiwa|inaendelea kushughulikiwa|inasubiri uthibitisho
gu: બાકી છે|પ્રક્રિયામાં|પેન્ડિંગ
pa: ਬਕਾਇਆ ਹੈ|ਪੈਂਡਿੰਗ|ਪ੍ਰਕਿਰਿਆ ਵਿੱਚ
kn: ಬಾಕಿ ಇದೆ|ಪ್ರಕ್ರಿಯೆಯಲ್ಲಿದೆ|ಪೆಂಡಿಂಗ್
ml: തീർപ്പുകൽപ്പിച്ചിട്ടില്ല|പ്രോസസ്സിംഗ്|പെൻഡിംഗ്
te: పెండింగ్|ప్రాసెస్ అవుతోంది|పెండింగ్‌లో ఉంది
ckb: چاوەڕوانە|لە چاوەڕوانیدایە
`),
  future: lines(`
ca: pagament programat
be: будучы плацёж|наступны плацёж|плацёж запланаваны|запланаваны плацёж
af: sal betaal word|sal gehef word|sal terugbetaal word|sal teruggeplaas word|sal ons|môre gaan|gaan af|gaan van jou rekening af|sodra die|word môre|word binnekort|word vandag afgetrek|sal van jou rekening|komende betaling|aanstaande betaling|volgende betaling|komende|geskeduleerde betaling|betaling geskeduleer
am: ይቆረጣል|ይቀነሳል|ይቀነሳሉ|ነገ|እንመልሳለን|ይመለሳል|ይላካል|ይከፈላል|ይጨመራል|ይደርስዎታል|እንደተጠናቀቀ|ይቆረጥብዎታል|መጪ ክፍያ|መጪ|ቀጣይ ክፍያ|ይታደሳል|ክፍያ ታቅዷል|የታቀደ ክፍያ
mg: rahampitso|hesorina|halaina|haverina|haverinay|haverina aminao|hosintonina|halefa|hampidirina|haloa|ho voaloa|raha vao
rw: azakurwa|azakatwa|tuzakura|tuzakata|azasubizwa|azoherezwa|azishyurwa|uzishyura|muzishyura|uzakatwa|ejo tuzakura|azongerwa|uzasubizwa|azagera|nikimara kugenzurwa
so: laga jari doonaa|laga qaadi doonaa|la jari doonaa|kuu soo celin doonnaa|kuu soo celin doonaa|la soo celin doonaa|lagu shubi doonaa|la bixin doonaa|la diri doonaa|laguu soo celin doonaa|berri|waxaad bixin doontaa|waad heli doontaa|lacag bixinta soo socota|bixinta xigta
my: ပါမည်|ဖြတ်တောက်မည်|ပြန်အမ်းပါမည်|ပေးပါမည်|လွှဲပါမည်|ဝင်ပါမည်|နက်ဖြန်|မနက်ဖြန်|လာမည့်လ|လာမည့်|ရုံးဖွင့်ရက်|အတွင်း ပြန်|ရရှိပါမည်|လိမ့်မည်|လာမည့် ငွေပေးချေမှု|လာမယ့်
km: នឹងសង|យើងនឹង|នឹងត្រូវ|ក្នុងរយៈពេល|នឹងបង់|នឹងផ្ទេរ|នឹងទទួលបាន|នឹងចូលគណនី|នឹងដក|ថ្ងៃស្អែក|ខែក្រោយ|សប្តាហ៍ក្រោយ|ថ្ងៃធ្វើការ|នឹងបន្ត|នឹងប្រគល់|នឹងបញ្ចូល|ការទូទាត់ខាងមុខ|ខាងមុខ
lo: ພວກເຮົາຈະ|ຈະສົ່ງເງິນ|ຈະຄືນ|ຈະຫັກ|ຈະໄດ້ຮັບ|ຈະໂອນ|ຈະຖືກຫັກ|ຈະຊຳລະ|ມື້ອື່ນ|ເດືອນໜ້າ|ອາທິດໜ້າ|ພາຍໃນ 7 ວັນ|ວັນເຮັດວຽກ|ຈະຕໍ່ອາຍຸ|ຈະເຂົ້າບັນຊີ|ຈະຄືນເງິນ|ທີ່ຈະມາເຖິງ
tet: sei|aban|sei hasai|sei kobra|sei deskonta|sei fó fila|sei simu|sei haruka|sei fo fila|semana oin|fulan oin|loron servisu|iha loron 7 nia laran|sei renova
si: කරනු ඇත|බැර කරනු ඇත|කරනු ලැබේ|හෙට|ආපසු බැර කරනු ඇත|වනු ඇත|ඉදිරි ගෙවීම|ඉදිරි ගෙවීම්|ඊළඟ ගෙවීම|අලුත් වේ|ගෙවීම සැලසුම් කළා|ගෙවීම සැලසුම් කර ඇත|සැලසුම් කළ ගෙවීම
ta: செய்யப்படும்|பிடிக்கப்படும்|அனுப்பப்படும்|வரவு வைக்கப்படும்|திருப்பி அளிக்கப்படும்|நாளை|சேர்க்கப்படும்|வரவிருக்கும் கட்டணம்|வரவிருக்கும்|அடுத்த கட்டணம்|புதுப்பிக்கப்படும்|திட்டமிடப்பட்ட கட்டணம்|கட்டணம் திட்டமிடப்பட்டது
ne: हुनेछ|गरिनेछ|भोलि|जम्मा हुनेछ|फिर्ता हुनेछ|फिर्ता गरिनेछ|आगामी भुक्तानी|आगामी|अर्को भुक्तानी|नवीकरण हुनेछ|भुक्तानी तालिकाबद्ध|तालिकाबद्ध भुक्तानी|भुक्तानी निर्धारित
mr: केले जाईल|केली जाईल|होईल|होतील|जाईल|जातील|उद्या|परत केले जातील|आगामी पेमेंट|आगामी|पुढील पेमेंट|पेमेंट नियोजित|नियोजित पेमेंट
hy: կգանձվի|վաղը|կփոխանցենք|կվերադարձվի|կփոխանցվի|կհանվի|կմուտքագրվի|սպասվող վճարում|առաջիկա վճարում|հաջորդ վճարում|սպասվող|առաջիկա|վճարումը պլանավորված է|պլանավորված վճարում|նախատեսված վճարում
ka: ჩამოგეჭრებათ|chamogechrebat|ჩამოიჭრება|chamoichreba|ჩაირიცხება|chairicxeba|chairitskheba|დაბრუნდება|dabrundeba|ხვალ|xval|khval|მალე|male|გადაირიცხება|gadairicxeba|gadairitskheba|ჩამოგერიცხებათ|chamogericxebat|chamogeritskhebat|ირიცხება|iricxeba|iritskheba|მომავალი გადახდა|momavali gadaxda|momavali gadakhda|მომავალი ჩამოჭრა|momavali chamochra|მოახლოებული გადახდა|moaxloebuli gadaxda|moakhloebuli gadakhda|შემდეგი გადახდა|shemdegi gadaxda|shemdegi gadakhda|მომავალი|momavali|მოახლოებული|moaxloebuli|moakhloebuli|გადახდა დაგეგმილია|gadaxda dagegmilia|gadakhda dagegmilia|დაგეგმილი გადახდა|dagegmili gadaxda|dagegmili gadakhda|დაგეგმილი გადარიცხვა|dagegmili gadaricxva|dagegmili gadaritskhva
mn: суутгагдана|suutgagdana|татагдана|tatagdana|орно|orno|маргааш|margaash|төлөгдөнө|tulugdunu|шилжинэ|shiljine|буцаагдана|butsaagdana|татагдах|tatagdah|удахгүй хийгдэх|udahgui hiigdeh|дараагийн төлбөр|daraagiin tulbur|ирэх төлбөр|ireh tulbur|төлбөр товлогдсон|tulbur tovlogdson|товлосон төлбөр|tovloson tulbur
tg: гирифта мешавад|меояд|ворид мешавад|фардо|баргардонида мешавад|ситонида мешавад|ба наздикӣ|ба наздики|пардохти оянда|пардохти навбатӣ|пардохти навбати
tk: alnar|geçer|geler|ertir|gaýtarylar|tutular|ýakynda|geljek töleg|indiki töleg|garaşylýan töleg
ky: алынат|түшөт|тушот|эртең|эртен|чегерилет|которулат|кайтарылат|жакында|алдыдагы төлөм|алдыдагы толом|кийинки төлөм|кийинки толом|алдыдагы|төлөм пландаштырылды|толом пландаштырылды|пландаштырылган төлөм|пландаштырылган толом
is: verður skuldfært|verður gjaldfært|verður innheimt|verður greitt|verður tekið|verða skuldfærðar|verður skuldfærð|á gjalddaga|næsta greiðsla|á morgun|áætluð|fyrirhuguð|verður millifært|verða greidd|greiðsla á dagskrá|áætluð greiðsla|tímasett greiðsla
ht: n ap remèt|n ap voye|n ap retire|n ap pran|n ap kredite|n ap debite|ap pran|ap retire|ap debite|ap fèt|pral|pral retire|pral pran|pral voye|demen|peman k ap vini|pwochen peman
en: will cost|will increase|will change|will go out|will leave|will be paid|is due to|due to be taken|is coming up|coming up|will renew|renews on|renewing|next bill|will expire|tomorrow|is scheduled|has been scheduled|will be credited|will receive|we'll take|we will take|we'll charge|will be sent|to be paid|going out on|will soon be|will be made|will be transferred|will take place|is expected|expected on|expected by|will be deposited|will be applied|will be withdrawn|is planned|will come out|is set to|will charge|will take|will collect|will debit|will deduct|will bill|we'll collect|we will charge|we will collect|is going to be|leaves your account on|will leave your account|leaves account|payment scheduled|payment is scheduled|transfer scheduled|scheduled payment|scheduled transfer|about to pay|about to be charged|about to spend|about to make a payment|about to make a purchase|about to authorise|about to authorize
es: se cargara|se cobrara|se debitara|sera cargado|sera cobrado|sera debitado|programado|programada|proximo cobro|proximo pago|se renovara|vence|vencera|recuerda|recordatorio|te cobraremos|manana|se realizara|se descontara|proximamente|previsto|prevista|previstos|previstas|se espera|se hará el|se cobrará el|se realizará el|recibirá|recibirás|será abonado|será abonada|será acreditado|será acreditada|vas a recibir|va a recibir|se enviara|se enviaran|se ejecutara|se ejecutaran|se transferira|se transferiran|se abonara|se abonaran|se pagara|se pagaran|se emitira|se retirara|se retiraran|se tomara|se depositara|se acreditara|se facturara|se liquidara|se efectuara|se efectuaran|se aplicara|se contabilizara|se reflejara|se vera reflejado|se vera reflejada|saldra de tu cuenta|saldra de su cuenta|sera enviado|sera enviada|sera ejecutado|sera ejecutada|sera transferido|sera procesado|sera procesada|pago programado|transferencia programada|pago agendado
pt: sera debitado|sera cobrado|sera debitada|sera cobrada|sera descontado|programado|programada|agendamento|proximo pagamento|vence|vencera|lembrete|amanha|sera realizado|sera efetuado|sera creditado|previsto|prevista|previstos|previstas|receberá|vai receber|será creditada|irá receber|vai entrar na proxima fatura|entrara na proxima fatura|vai entrar na sua proxima fatura|vai sair da sua conta|saira da sua conta|sera enviado|sera enviada|sera executado|sera executada|sera lancado|sera lancada|sera descontada|sera processado|sera processada|sera transferido|vai ser cobrado|vai ser debitado|pagamento agendado|pagamento programado|transferência agendada|pix agendado
fr: sera preleve|sera prelevee|seront preleves|sera debite|sera debitee|seront debites|sera credite|sera effectue|programme|prochain prelevement|prochaine echeance|a venir|rappel|demain|sera renouvele|sera verse|echeance le|prevu|prevue|prevus|prevues|va etre|vont etre|sera transféré|seront transférés|sera viré|seront virés|sera versé|seront versés|sera envoyé|vous recevrez|recevra|va recevoir|allez recevoir|sera créditée|sera envoye|sera envoyee|sera execute|sera executee|sera presente|sera presentee|sera traite|sera traitee|quittera votre compte|partira de votre compte|paiement programmé|paiement est programmé|virement programmé|paiement planifié|paiement prévu
it: verra addebitato|verra addebitata|sara addebitato|sara addebitata|verra effettuato|programmato|prossimo addebito|prossimo pagamento|scade|in scadenza|promemoria|domani|sara accreditato|si rinnovera|previsto|prevista|previsti|previste|verra|verranno|riceverà|riceverai|verrà accreditata|sarà accreditata|verra inviato|verra inviata|sara inviato|sara inviata|verra eseguito|sara eseguito|sara eseguita|verra eseguita|uscira dal tuo conto|uscira dal conto|verra prelevato|sara prelevato|pagamento programmato|bonifico programmato|pagamento pianificato
ro: va fi debitat|va fi debitata|va fi retinut|programat|programata|urmatoarea plata|scadenta|reamintim|maine|se va debita|se va retrage|va fi incasat|planificat|planificata|va fi efectuat|va fi efectuata|va fi reținută|va fi retrasă|va fi retras|vom debita|vom reține|vom retrage|mâine|programată|următoarea rată|următoarea plată|asigurați-vă|asigură-te|urmează să|veți primi|va fi creditat|va fi creditată|vei primi|plată viitoare|plata viitoare|plăți viitoare|viitoarea plată|se reînnoiește|plată programată|plata programată|transfer programat|plată planificată
de: wird abgebucht|werden abgebucht|wird eingezogen|wird belastet|wird am|werden am|geplant|vorgesehen|nachste abbuchung|nachste zahlung|erinnerung|morgen|fallig am|demnachst|wird gutgeschrieben|wird verlangert|erwartet|voraussichtlich|angekundigt|wird|werden|erfolgt am|Einzug erfolgt|Abbuchung erfolgt|Belastung erfolgt|werden eingezogen|werden belastet|wird überwiesen|buchen wir ab|ziehen wir ein|nächste Abbuchung|nächste Zahlung|nächste Rate|demnächst|terminiert|werden gutgeschrieben|wird ausgezahlt|wird ausbezahlt|wird fällig|wird verrechnet|werden verrechnet|in Kürze|in den nächsten Tagen|wirst du erhalten|erhalten sie am|anstehende zahlung|anstehende zahlungen|bevorstehende zahlung|anstehende abbuchung|bevorstehende abbuchung|anstehend|bevorstehend|kommende zahlung|nächste zahlung|nächste abbuchung|zahlung geplant|zahlung vorgemerkt|überweisung geplant|überweisung vorgemerkt|geplante zahlung|geplante überweisung
nl: wordt afgeschreven|wordt binnenkort|zal worden|gepland|volgende betaling|herinnering|morgen|wordt geincasseerd|wordt verlengd|verloopt|verwacht|aangekondigd|wordt|worden|zal|zullen|worden afgeschreven|zal worden afgeschreven|wordt geïncasseerd|worden geïncasseerd|wordt overgemaakt|wordt aangerekend|wordt bijgeschreven|wordt teruggestort|wordt uitbetaald|schrijven we af|schrijven wij af|incasseren we|incasseren wij|binnenkort|ingepland|is gepland|volgende afschrijving|volgende incasso|volgende aflossing|staat gepland|verwacht op|over enkele dagen|ontvangt u op|je ontvangt op|aankomende betaling|aankomende betalingen|komende betaling|aankomende afschrijving|aankomend|betaling gepland|geplande betaling|overboeking gepland|geplande overboeking
sv: kommer att|dras den|planerad|paminnelse|imorgon|nasta betalning|forfaller|forvantas|beraknas|kommer att dras|kommer dras|kommer att debiteras|dras på|dras imorgon|förfaller|kommande|planerat|schemalagd|nästa dragning|nästa betalning|ska betalas|ska dras|betalas den|betalas ut den|kommer att betalas|kommer att överföras|inom kort|betalning planerad|planerad betalning|överföring planerad|planerad överföring
nb: vil bli|trekkes den|planlagt|paminnelse|i morgen|neste betaling|forfaller|forventes|forventet|trekkes|vil bli trukket|blir trukket|vil bli belastet|skal betales|betales den|blir betalt|neste trekk|kommende|vil bli overført|utbetales den|kommer på konto|du vil motta|betaling planlagt|planlagt betaling|overføring planlagt|planlagt overføring
da: vil blive|traekkes den|planlagt|pamindelse|i morgen|naeste betaling|forfalder|forventes|forventet|trækkes|trækkes den|hæves|hæves den|vil blive trukket|vil blive hævet|bliver trukket|bliver hævet|betales|betales den|næste betaling|næste træk|kommende|vil blive overført|udbetales den|bliver sat ind|indsættes den|betaling planlagt|planlagt betaling|overførsel planlagt|planlagt overførsel
fi: veloitetaan|tullaan|eraantyy|muistutus|huomenna|seuraava maksu|odotetaan|veloitamme|maksetaan|peritään|erääntyy|tulossa|ajastettu|seuraava veloitus|seuraava erä|lähdössä|siirretään|hyvitetään|nostetaan|tullaan veloittamaan|tulet saamaan|maksu ajastettu|ajastettu maksu|maksu on ajastettu|tilisiirto ajastettu|ajastettu tilisiirto
et: voetakse maha|meeldetuletus|homme|jargmine makse|debiteeritakse|võetakse|võetakse maha|broneeritakse|homme võetakse|peagi|tulekul|tulemas|planeeritud|kavandatud|hoolitse|veendu|veenduge|järgmine makse toimub|arvatakse maha|eelseisev makse|eelseisev|tulevane makse|järgmine makse|uueneb|makse ajastatud|ajastatud makse|makse on ajastatud|plaanitud makse
lv: tiks|atgadinajums|rit|nakamais maksajums|tiks norakstīts|tiks norakstīta|tiks ieturēts|tiks ieturēta|tiks noņemts|norakstīsim|ieturēsim|rīt|rīt tiks|drīz|gaidāms|gaidāma|plānots|plānota|ieplānots|nodrošiniet|pārliecinieties|nākamais maksājums tiks|maksājums ieplānots|ieplānots maksājums|plānotais maksājums
lt: bus nurasyta|primename|rytoj|kitas mokejimas|bus nuskaiciuota|bus nuskaityta|bus nuskaičiuota|bus nurašyta|bus išskaičiuota|bus nuskaitytas|nuskaitysime|nurašysime|rytoj bus|netrukus|artėja|artėjantis|numatytas|numatyta|suplanuotas|suplanuota|pasirūpinkite|įsitikinkite|gausite|bus įskaityta|bus pervesta|būsimas mokėjimas|būsimi mokėjimai|būsimas|artėjantis mokėjimas|kitas mokėjimas|mokėjimas suplanuotas|suplanuotas mokėjimas|planuojamas mokėjimas
pl: zostanie|zostana|pobierzemy|jutro|termin platnosci|przypominamy o|planowana|planowany|nadchodzi|przewidywana|przewidywany|przewidywane|zostanie pobrana|zostanie pobrany|zostanie pobrane|zostaną pobrane|obciążymy|ściągniemy|potrącimy|będzie pobrana|będzie pobrany|jutro pobierzemy|wkrótce|nadchodząca|nadchodzący|nadchodzące|zbliża się|planowane|zaplanowana|zaplanowano|zaplanowaliśmy|zadbaj o środki|zapewnij środki|upewnij się|otrzymasz|wpłynie|płatność zaplanowana|zaplanowana płatność|przelew zaplanowany|zaplanowany przelew
cs: bude|budou|zitra|pripominame|splatnost|naplanovan|strhneme|nadchazejici|ocekavana|ocekavany|predpokladane|bude stržena|bude stržen|bude strženo|budou strženy|stáhneme|odečteme|zítra strhneme|blíží se|nadcházející|naplánován|naplánována|naplánováno|naplánovaná|zajistěte dostatek|nezapomeňte|brzy|obdržíte|přijde vám|platba naplánována|naplánovaná platba|plánovaná platba
sk: bude|budu|zajtra|pripominame|splatnost|naplanovan|strhneme|bude strhnutá|bude strhnuté|bude stiahnutá|bude stiahnuté|budú strhnuté|stiahneme|odpočítame|zajtra strhneme|blíži sa|nadchádzajúca|naplánovaný|naplánovaná|naplánované|nezabudnite|čoskoro|bude odpočítaná|bude zaúčtovaná|dostanete|obdržíte|platba naplánovaná|naplánovaná platba|plánovaná platba
sl: bo|bodo|jutri|opomnik|zapade|nacrtovan|bo zaračunano|bo zaračunana|bo bremenjen|bo trgano|bomo trgali|bomo zaračunali|bomo odtegnili|jutri bomo|kmalu|prihajajoče|prihajajoča|predvidoma|načrtovano|načrtovana|zagotovite|opominjamo|plačilo načrtovano|načrtovano plačilo|načrtovan prenos
hr: bit ce|ce biti|sutra|podsjetnik|dospijeva|zakazan|teretit cemo|bit će naplaćeno|bit će naplaćen|bit će terećen|biće naplaćeno|biće naplaćena|biće skinuto|biće skinuta|će biti naplaćeno|će biti naplaćena|će biti skinuto|će biti terećen|naplatit ćemo|naplatićemo|skinut ćemo|skinućemo|sjutra|sutra će|sjutra će|uskoro|nadolazeća|nadolazeće|predstojeća|predstojeće|planirana|planirano|zakazano|zakazana|osigurajte|obezbijedite|obezbedite|podsjećamo|podsećamo|primit ćete|dobit ćete|plaćanje zakazano|zakazano plaćanje|planirano plaćanje|zakazani prijenos|zakazan prenos
bs: bit ce|ce biti|sutra|podsjetnik|dospijeva|zakazan|bit će naplaćeno|bit će naplaćen|bit će terećen|biće naplaćeno|biće naplaćena|biće skinuto|biće skinuta|će biti naplaćeno|će biti naplaćena|će biti skinuto|će biti terećen|naplatit ćemo|naplatićemo|skinut ćemo|skinućemo|sjutra|sutra će|sjutra će|uskoro|nadolazeća|nadolazeće|predstojeća|predstojeće|planirana|planirano|zakazano|zakazana|osigurajte|obezbijedite|obezbedite|podsjećamo|podsećamo|primićete|dobićete|plaćanje zakazano|zakazano plaćanje|planirano plaćanje|zakazani prijenos|zakazan prenos
cnr: bice|ce biti|sutra|podsjetnik|dospijeva|zakazan|bit će naplaćeno|bit će naplaćen|bit će terećen|biće naplaćeno|biće naplaćena|biće skinuto|biće skinuta|će biti naplaćeno|će biti naplaćena|će biti skinuto|će biti terećen|naplatit ćemo|naplatićemo|skinut ćemo|skinućemo|sjutra|sutra će|sjutra će|uskoro|nadolazeća|nadolazeće|predstojeća|predstojeće|planirana|planirano|zakazano|zakazana|osigurajte|obezbijedite|obezbedite|podsjećamo|podsećamo|plaćanje zakazano|zakazano plaćanje|planirano plaćanje|zakazani prijenos|zakazan prenos
sr: bice|ce biti|sutra|podsetnik|dospeva|zakazan|биће|сутра|подсетник|bit će naplaćeno|бит ће наплаћено|bit će naplaćen|бит ће наплаћен|bit će terećen|бит ће терећен|biće naplaćeno|биће наплаћено|biće naplaćena|биће наплаћена|biće skinuto|биће скинуто|biće skinuta|биће скинута|će biti naplaćeno|ће бити наплаћено|će biti naplaćena|ће бити наплаћена|će biti skinuto|ће бити скинуто|će biti terećen|ће бити терећен|naplatit ćemo|наплатит ћемо|naplatićemo|наплатићемо|skinut ćemo|скинут ћемо|skinućemo|скинућемо|sjutra|сјутра|sutra će|сутра ће|sjutra će|сјутра ће|uskoro|ускоро|nadolazeća|надолазећа|nadolazeće|надолазеће|predstojeća|предстојећа|predstojeće|предстојеће|planirana|планирана|planirano|планирано|zakazano|заказано|zakazana|заказана|osigurajte|осигурајте|obezbijedite|обезбиједите|obezbedite|обезбедите|podsjećamo|подсјећамо|podsećamo|подсећамо|primićete|примићете|dobićete|добићете|plaćanje zakazano|плаћање заказано|zakazano plaćanje|заказано плаћање|planirano plaćanje|планирано плаћање|zakazani prijenos|заказани пријенос|zakazan prenos|заказан пренос
bg: ще бъде|ще бъдат|утре|напомняме|падеж|предстои|shte bade|ще бъде удържана|shte bade udarzhana|ще бъде удържан|shte bade udarzhan|ще бъде удържано|shte bade udarzhano|ще бъде удържана сума|shte bade udarzhana suma|ще удържим|shte udarzhim|ще изтеглим|shte izteglim|ще таксуваме|shte taksuvame|ще съберем|shte saberem|ще бъде изтеглена|shte bade izteglena|utre|утре ще|utre shte|скоро|skoro|предстояща|predstoyashta|предстоящо|predstoyashto|predstoi|планирано|planirano|планирана|planirana|насрочено|nasrocheno|осигурете|osigurete|уверете се|uverete se|napomnyame|ще получите|shte poluchite|ще постъпи|shte postapi|предстоящо плащане|predstoyashto plashtane|следващо плащане|sledvashto plashtane|планирано плащане|planirano plashtane|плащането е планирано|plashtaneto e planirano|планиран превод|planiran prevod|насрочено плащане|nasrocheno plashtane
mk: ќе биде|ќе бидат|утре|потсетуваме|достасува|ќе биде наплатено|ke bide naplateno|ќе биде наплатена|ke bide naplatena|ќе биде задолжена|ke bide zadolzena|ќе биде симнато|ke bide simnato|ќе бидат симнати|ke bidat simnati|ќе наплатиме|ke naplatime|ќе симнеме|ke simneme|utre|утре ќе|utre ke|наскоро|naskoro|претстојна|pretstojna|претстојно|pretstojno|планирана|planirana|закажано|zakazano|обезбедете|obezbedete|potsetuvame|претстојно плаќање|pretstojno plakanje|следно плаќање|sledno plakanje|закажано плаќање|zakazano plakanje|плаќањето е закажано|plakanjeto e zakazano|планирано плаќање|planirano plakanje
sq: do te|neser|kujtese|afati|do të tërhiqet|do të tërhiqen|do të debitohet|do të mbahet|do të mbahen|do të zbritet|do të ngarkohet|do të paguhet|nesër|së shpejti|i planifikuar|e planifikuar|planifikuar|i ardhshëm|e ardhshme|sigurohuni|pagesa e ardhshme|pagesa tjetër|pagesë e ardhshme|pagesë e planifikuar|pagesa e planifikuar|pagesa u planifikua
el: θα χρεωθει|θα γινει|θα πιστωθει|αυριο|υπενθυμιση|προγραμματισμενη|προσεχης|αναμενεται|θα χρεωθεί|θα χρεωθούν|θα αφαιρεθεί|θα αφαιρεθούν|θα παρακρατηθεί|θα χρεώσουμε|αύριο|αύριο θα|σύντομα|επερχόμενη|επερχόμενο|προγραμματισμένη|προγραμματισμένο|προγραμματίστηκε|φροντίστε|βεβαιωθείτε|λήγει στις|λήγει αύριο|λήγει σήμερα|θα λάβετε|προγραμματισμένη πληρωμή|προγραμματισμένη μεταφορά|η πληρωμή προγραμματίστηκε
hu: fogjuk|kerul levonasra|holnap|emlekezteto|esedekes|hamarosan|utemezett|levonasra kerul|várható|várhatóan|levonjuk|le fogjuk vonni|levonásra kerül|terheljük|terhelni fogjuk|megterheljük|holnap levonjuk|közelgő|ütemezett|tervezett|beszedjük|be fogjuk szedni|fog kapni|jóváírásra kerül|fizetés ütemezve|ütemezett fizetés|átutalás ütemezve|ütemezett átutalás
ru: будет|будут|спишем|завтра|напоминаем|напоминание|следующий платеж|предстоящий|запланирован|скоро|spishem|budet|napominaem|ожидается|планируется|предстоит|спишется|spishetsya|spishetsia|будет списана|budet spisana|будут списаны|budut spisany|спишем завтра|spishem zavtra|спишут|spishut|завтра спишем|zavtra spishem|будет удержано|budet uderzhano|будет удержана|budet uderzhana|запланированный платеж|zaplanirovannyy platezh|zaplanirovannyi platezh|запланировано|zaplanirovano|предстоящее списание|predstoyaschee spisanie|predstoiashchee spisanie|скоро спишем|skoro spishem|пополните счет до|popolnite schet do|обеспечьте|obespechte|следующий срок|sleduyuschiy srok|sleduiushchii srok|следующий взнос|sleduyuschiy vznos|sleduiushchii vznos|следующее погашение|sleduyuschee pogashenie|sleduiushchee pogashenie|в ближайшее время|v blizhayshee vremya|v blizhaishee vremia|через 3 дня|cherez 3 dnya|cherez 3 dnia|через день|cherez den|вы получите|vy poluchite|поступит|postupit|предстоящий платёж|predstoyaschiy platezh|predstoiashchii platezh|предстоящий платеж|следующий платёж|sleduyuschiy platezh|sleduiushchii platezh|следующее списание|sleduyuschee spisanie|sleduiushchee spisanie|платёж запланирован|platezh zaplanirovan|запланированный платёж|перевод запланирован|perevod zaplanirovan|запланированный перевод|zaplanirovannyy perevod|zaplanirovannyi perevod|платеж запланирован
uk: буде|будуть|спишемо|завтра|нагадуємо|наступний платіж|заплановано|очікується|планується|буде списана|bude spysana|будуть списані|budut spysani|спишемо завтра|spyshemo zavtra|завтра спишемо|zavtra spyshemo|буде утримано|bude utrymano|найближчий платіж|nayblyzhchyy platizh|наступне списання|nastupne spysannya|наступний внесок|nastupnyy vnesok|незабаром|nezabarom|скоро|skoro|забезпечте|zabezpechte|через 3 дні|cherez 3 dni|ви отримаєте|vy otrymayete|надійде|nadiyde|майбутній платіж|maybutniy platizh|майбутня оплата|maybutnya oplata|майбутні платежі|maybutni platezhi|майбутнє списання|maybutnye spysannya|nastupnyy platizh|платіж заплановано|platizh zaplanovano|запланований платіж|zaplanovanyy platizh|переказ заплановано|perekaz zaplanovano|запланований переказ|zaplanovanyy perekaz
kk: болады|ертең|ескертеміз|келесі төлем|шегеріледі|алынады|шегериледи|түседі|туседи|аударылады|қайтарылады|кайтарылады|ертен|жақында|жакында|төленеді|толенеди|салынады|ұсталады|усталады|алдағы төлем|алдагы толем|алдағы төлемдер|алдагы толемдер|келеси толем|алдағы|алдагы|төлем жоспарланды|толем жоспарланды|жоспарланған төлем|жоспарланган толем|аударым жоспарланды
uz: bo'ladi|ertaga|eslatamiz|keyingi to'lov|бўлади|эртага|yechiladi|ечилади|tushadi|тушади|o'tkaziladi|otkaziladi|ўтказилади|qaytariladi|қайтарилади|tez orada|тез орада|olinadi|олинади|to'lanadi|tolanadi|тўланади|kutilayotgan to'lov|kutilayotgan tolov|кутилаётган тўлов|yaqinlashayotgan to'lov|yaqinlashayotgan tolov|яқинлашаётган тўлов|keyingi tolov|кейинги тўлов|kutilayotgan|кутилаётган|bo'lajak to'lov|bolajak tolov|бўлажак тўлов|to'lov rejalashtirildi|tolov rejalashtirildi|тўлов режалаштирилди|rejalashtirilgan to'lov|rejalashtirilgan tolov|режалаштирилган тўлов
az: olacaq|sabah|xatirladiriq|novbeti odenis|silinecek|çıxılacaq|silinəcək|tutulacaq|ödəniləcək|qayıdacaq|qaytarılacaq|yenilənəcək|köçürüləcək|daxil olacaq|alınacaq|qarşıdan gələn ödəniş|qarşıdan gələn|növbəti ödəniş|yaxınlaşan ödəniş|yaxınlaşan|ödəniş planlaşdırılıb|planlaşdırılmış ödəniş|köçürmə planlaşdırılıb
tr: cekilecek|cekilecektir|tahsil edilecektir|tahsil edilecek|yarin|hatirlatma|odenecek|odenecektir|yapilacaktir|yatirilacaktir|son odeme|yenilenecek|sonraki odeme|beklenmektedir|planlanan|yapilacak|çekilecek|çekilecektir|yansıtılacak|yansıtılacaktır|yatırılacak|yatırılacaktır|alınacak|alınacaktır|kesilecek|kesilecektir|ödenecek|yenilenecektir|yenileniyor|yarın|yarın yenileniyor|çekilmek üzere|yapılacak|yapılacaktır|iade edilecek|iade edilecektir|gerçekleşecek|gerçekleşecektir|gönderilecek|vadesi geliyor|vadesi doluyor|vadesi dolacak|vadesi yaklaşıyor|alacaksınız|yatacak|ödeme planlandı|planlanan ödeme|ödemeniz planlandı|transfer planlandı|planlı ödeme
ar: سيتم|سوف يتم|سوف|غدا|تذكير|نذكركم|نذكرك|القسط القادم|الدفعه القادمه|مجدول|سيخصم|يستحق|يتم تحويل|يتم خصم|يتم سحب|يتم ايداع|يتم اضافه|يتم سداد|يتم شحن|يتم الخصم|يتم التحويل|يتم السحب|جاري تحويل|جاري خصم|جاري تنفيذ|جاري معالجه|جار تحويل|جار تنفيذ|جار معالجه|من المتوقع|متوقع|بنخصم|بينخصم|بيتخصم|بيتم خصم|هنخصم|حنخصم|هيتخصم|حيتخصم|هيتم خصم|حيتم خصم|راح نخصم|راح ينخصم|راح يتخصم|راح يتم|رح نخصم|رح ينخصم|رح يتم|سنخصم|سنقوم بخصم|دفعتك القادمة|قسطك القادم|دفعتك الجاية|قسطك الجاي|القسط الجاي|الدفعة الجاية|موعد دفعتك|موعد قسطك|غادي|باش يتم|سيقتطع|سيتم اقتطاع|سنقتطع|ستقتطع|غدوه|بكره|بكرا|الشهر القادم|الاسبوع القادم|سيعاد|ستعاد|سيتم ارجاع|سيتم رد|سيقع|سيقع خصم|سيقع اقتطاع|سنقوم|سوف نخصم|غادي يتم|غادي نقتطعو|باش نخصمو|ستستلم|سيصلك|سيصبح|ستصبح|سيكون|ستكون|سيبلغ|ستبلغ|سيكلف|ستكلف|دفعة قادمة|الدفعة القادمة|دفعات قادمة|الدفعات القادمة|دفعة مقبلة|الدفعة المقبلة|خصم قادم|الخصم القادم|خصم مقبل|قسط قادم|دفعة جاية|دفعة مجدولة|الدفعة التالية|دفعة قريبة|سيتجدد|ستتجدد|هيتجدد|تمت جدولة الدفعة|دفع مجدول|تحويل مجدول|عملية مجدولة|تمت جدولة الدفع|تمت جدولة التحويل
fa: خواهد شد|فردا|يادآوري|سررسيد|قسط بعدي|کسر می شود|برداشت می شود|واریز می شود|کم می شود|پرداخت می شود|به زودی|خواهد گردید|موعد|دریافت خواهید کرد|پرداخت پیش رو|پرداخت بعدی|پرداخت آینده|برداشت بعدی|برداشت آینده|پیش رو|پرداخت زمان‌بندی شده|پرداخت زمان بندی شده|پرداخت برنامه‌ریزی شده|انتقال زمان‌بندی شده
ur: ہوگا|جائے گا|کل|یاد دہانی|آئندہ|جائیں گے|جائے گی|جائیں گی|ہو جائے گا|اگلی قسط|جیسے ہی|آنے والی ادائیگی|آنے والی ادائیگیاں|اگلی ادائیگی|آئندہ ادائیگی|آنے والی|آئندہ کٹوتی|اگلی کٹوتی|تجدید ہوگی|تجدید ہو گی|تجدید ہوگا|تجدید ہو جائے گی|ادائیگی شیڈول|شیڈول ادائیگی|طے شدہ ادائیگی
he: יחויב|תחויב|ייגבה|מחר|תזכורת|מתוכנן|עתידי|יתבצע|ייגבו|יירד|יירדו|יועבר|יועברו|יזוכה|תזוכה|יוחזר|יוחזרו|ייכנס|תיכנס|בקרוב|צפוי|צפויה|החיוב הבא|תקבלו ב|תשלום קרוב|תשלומים קרובים|תשלום עתידי|חיוב קרוב|חיוב עתידי|התשלום הבא|יתחדש|תתחדש|יחודש|תחודש|מתחדש|עומד להתחדש|תשלום מתוכנן|התשלום מתוכנן|העברה מתוכננת
hi: किया जाएगा|होगी|कल|याद दिलाना|देय|अगली किस्त|काटा जाएगा|किए जाएंगे|की जाएगी|होगा|होंगे|जाएंगे|जाएगा|जाएगी|होने वाला|लौटाए जाएंगे|जमा होंगे|jayega|jayegi|jayenge|hoga|honge|आगामी भुगतान|आगामी|अगला भुगतान|आने वाला भुगतान|रिन्यू होगा|रिन्यू होगी|नवीनीकृत होगा|नवीनीकृत होगी|काट ली जाएगी|काट लिए जाएंगे|भुगतान निर्धारित|निर्धारित भुगतान|भुगतान शेड्यूल
bn: করা হবে|হবে|আগামীকাল|মনে করিয়ে|পরবর্তী কিস্তি|জমা হবে|ফেরত দেওয়া হবে|ফেরত পাবেন|যাবে|পাবেন|আসন্ন পেমেন্ট|আসন্ন|পরবর্তী পেমেন্ট|নবায়ন হবে|পেমেন্ট নির্ধারিত|নির্ধারিত পেমেন্ট|পেমেন্ট শিডিউল
th: จะถูกหัก|จะหัก|พรุ่งนี้|แจ้งเตือนชำระ|ครบกำหนด|จะตัด|กำหนดชำระ|ตั้งเวลา|รายการล่วงหน้า|จะคืนเงิน|เราจะคืน|จะได้รับ|จะโอน|จะเรียกเก็บ|จะชำระ|จะเข้าบัญชี|จะต่ออายุ|จะปรับ|วันทำการ|ภายใน 7 วัน|เดือนหน้า|สัปดาห์หน้า|จะตัดบัญชี|จะถูกตัด|จะถูกเรียกเก็บ|จะถูกชำระ|จะถูกหักบัญชี|การชำระเงินที่กำลังจะมาถึง|กำลังจะมาถึง|ที่จะถึง|การชำระเงินครั้งถัดไป|ตั้งเวลาชำระเงิน|ตั้งเวลาโอน|ชำระเงินล่วงหน้า
vi: se bi|se duoc|ngay mai|nhac|den han|sap den|se tu dong|se trich|sẽ hoàn|chúng tôi sẽ|ngày làm việc|sẽ được hoàn|sẽ được cộng|sẽ được trừ|sẽ được gia hạn|sẽ trừ|sẽ chuyển|sẽ nhận|sẽ được chuyển|tuần sau|tháng sau|trong vòng|sắp tới|hẹn giờ|lên lịch|sẽ thu|sẽ được thanh toán|đã lên lịch thanh toán|thanh toán đã lên lịch|đã lên lịch chuyển tiền|đã đặt lịch thanh toán|đã đặt lịch chuyển
id: akan|besok|pengingat|jatuh tempo|terjadwal|dijadwalkan|akan ditagih|akan kami|akan dikembalikan|akan masuk|akan diterima|akan dikirim|akan kami kembalikan|akan diproses|akan diperpanjang|hari kerja|dalam 1x24 jam|maksimal 3 hari|mulai besok|bulan depan|minggu depan|lusa|akan terdebet|akan terpotong|pembayaran mendatang|pembayaran berikutnya|tagihan mendatang|tagihan berikutnya|mendatang|pembayaran dijadwalkan|pembayaran terjadwal|transfer dijadwalkan|transfer terjadwal
ms: akan|esok|peringatan|dijadualkan|perlu dibayar|akan ditolak|akan didebitkan|akan dicaj|akan dikembalikan|akan dikreditkan|akan dimasukkan|akan dihantar|akan dipulangkan|dalam tempoh|hari bekerja|minggu depan|bulan depan|lusa|akan diproses|akan kami|bayaran akan datang|bayaran seterusnya|akan datang|akan diperbaharui|pembayaran dijadualkan|bayaran dijadualkan|pemindahan dijadualkan
fil: ipapasa|bukas|paalala|naka-schedule|ibabalik|ire-refund|matatanggap|matatanggap mo|awtomatikong ibabawas|kakaltasin|babayaran sa|mare-renew|magre-renew|ipapadala|ilalipat|sa susunod na|sa loob ng|business days|araw ng trabaho|mada-debit|icha-charge|papasok sa|papasok bukas|ikakaltas|paparating na bayad|paparating na bayarin|paparating|susunod na bayad|naka-iskedyul na bayad|naka-schedule na bayad|naka-iskedyul ang bayad|naka-schedule ang bayad
zh-Hans: 将于|将从|将在|明天|即将|到期|预计|我们会|我们将|将会|工作日内|个工作日|天内到账|次日|后天|届时|将原路|将退回|将退还|即将扣款|下次扣款|下期|付款已预约|预约付款|预约转账|转账已预约
zh-Hant: 將於|將從|將在|明天|即將|到期|預計|我們會|我們將|將會|個工作天|工作天內|工作日內|個工作日|將退還|將退回|次日|後天|屆時|下次扣款|下期|會於|將以|付款已預約|預約付款|預約轉帳|轉帳已預約
ja: 予定|明日|引き落とし予定|次回|間もなく|引き落とします|引落します|引落予定|振替予定|お支払い予定|します予定|返金予定|返金いたします|返金します|お引き落としいたします|引き落としいたします|振り込みます|入金予定|お支払いいただきます|営業日以内|次回のお支払い|次回お支払い|お届け予定|引き落とされます|引落されます|引き落としされます|お引き落としとなります|お引き落としになります|請求されます|ご請求となります|ご請求いたします|送金されます|振り込まれます|お振込みいたします|支払予定|振込予約
ko: 예정|내일|출금예정|결제예정|납부예정|될 예정|예정입니다|출금됩니다|결제됩니다|납부됩니다|이체됩니다|환불됩니다|입금됩니다|환불될|입금될|영업일 이내|영업일 내|다음 달|다음달|모레|내일 출금|드릴게요|드리겠습니다|예정이에요|자동이체됩니다|다가오는 결제|다가오는|예정된 결제|다음 결제|결제 예정|출금 예정|이체 예정|예약 이체|예약이체
sw: itakatwa|kesho|kumbusho|itatozwa|utalipa|zitakatwa|yatakatwa|zitatozwa|utatozwa|itatumwa|zitatumwa|zitarejeshwa|zitarudishwa|itarejeshwa|itarudishwa|utarejeshewa|utarudishiwa|utapokea|itaingizwa|zitaingia|zitaingizwa|italipwa|zitalipwa|yatalipwa|itachukuliwa|zitachukuliwa|tutakata|tutakukata|tutarejesha|tutakurudishia|utatumiwa|ijayo|mara tu|itawekwa|malipo yajayo|malipo yanayokuja|malipo yanayofuata|yajayo|malipo yamepangwa|malipo yaliyopangwa|uhamisho umepangwa
gu: થશે|કરવામાં આવશે|કાપવામાં આવશે
pa: ਕੀਤਾ ਜਾਵੇਗਾ|ਕੱਟੇ ਜਾਣਗੇ|ਹੋਵੇਗਾ
kn: ಮಾಡಲಾಗುವುದು|ಆಗಲಿದೆ|ಕಡಿತವಾಗಲಿದೆ
ml: ചെയ്യും|ഈടാക്കും|ഡെബിറ്റ് ചെയ്യും
te: చేయబడుతుంది|అవుతుంది|డెబిట్ అవుతుంది|కట్ అవుతుంది
`),
  request: lines(`
af: betaal of wys af|aanvaar of wys af|keur jy dit goed|goedkeuring nodig|bevestig betaling|keur die betaling goed|keur betaling goed|geldversoek|versoek geld|maak die toep oop om goed te keur|vra jou om te betaal
am: ጠይቆዎታል|ጠይቀዎታል|ጠይቃዎታለች|ይከፈል|ይክፈሉ ወይም|ለማጽደቅ|ያጽድቁ|ጥያቄ አቅርቧል|ክፍያ ጠይቋል|ውድቅ ያድርጉ|እንዲከፍሉ|ክፍያውን ያረጋግጡ|ጥያቄውን ያጽድቁ
mg: mangataka|no mangataka|ekenao ve|ampidiro ny kaody|ampidiro ny kaody miafina|alefaso na lavo|ekeo na lavo|fangatahana vola|aloavy izao|hamarino ny fandoavana|ekeo ny fandoavana
rw: aragusaba|arakwaka|aragusaba kwishyura|irabusaba|iragusaba|emeza ubwishyu|andika umubare w'ibanga|emera cyangwa uhakane|emera cyangwa wange|cyangwa ubyange|urasabwa kwemeza
so: kaa codsaday|ayaa kaa codsaday|wuxuu kaa codsaday|waxay kaa codsatay|kaa codsatay|bixi ama diid|ma oggoshahay|ma ogolaatay|xaqiiji bixinta|aqbal ama diid|soo dir lacag
my: ငွေလွှဲပေးပါ|ငွေတောင်း|တောင်းခံ|တောင်းဆို|ယခု ပေးချေ|ငွေချေးပေးပါ|ငွေတောင်းခံထားပါသည်|ပေးချေပါ။|ငွေချေပါ။|ပေးဆောင်ပါ။|ပို့ပေးပါ။|လွှဲပေးပါ။|ပေးချေပေးပါ|ငွေချေပေးပါ|လွှဲပေးပါရန်
km: សូមផ្ទេរ|សូមបង់|សូមផ្ញើ|សុំលុយ|ស្នើឲ្យអ្នកបង់|ស្នើសុំ|សំណើសុំ|ជួយផ្ទេរ|សុំខ្ចី|សូមទូទាត់|ខ្ចីលុយ|បង់ឥឡូវ
lo: ກະລຸນາໂອນ|ກະລຸນາຊຳລະ|ກະລຸນາຈ່າຍ|ຂໍເງິນ|ຂໍໃຫ້ໂອນ|ຂໍໃຫ້ທ່ານຈ່າຍ|ຊ່ວຍໂອນ|ຄຳຂໍຊຳລະ|ຄຳຂໍເງິນ|ຂໍຢືມເງິນ
tet: husu|husu ita selu|favor selu|favór selu|husu selu|favor transfere|favór transfere|selu agora|husu osan|ajuda haruka|husu atu selu
si: ඉල්ලා ඇත|ඉල්ලා සිටී|අනුමත කරන්න|ගෙවීම් ඉල්ලීම
ta: கேட்டுள்ளார்|கேட்கிறார்|அனுமதிக்கவும்|ஒப்புதல் அளிக்கவும்
ne: अनुरोध|माग्नुभएको छ|माग्नुभयो|स्वीकृत गर्नुहोस्
mr: मागितले|मागितले आहेत|विनंती|मंजूर करा|मंजुरी द्या
ur: درخواست|مانگے ہیں|مانگ رہے|طلب کیے|تصدیق کریں|منظوری دیں
ka: ითხოვს|itxovs|itkhovs|თანხას ითხოვს|tanxas itxovs|tankhas itkhovs|მოითხოვა|moitxova|moitkhova|დაადასტურეთ|daadasturet|დაადასტურეთ გადახდა|daadasturet gadaxda|daadasturet gadakhda|გადახდის მოთხოვნა|gadaxdis motxovna|gadakhdis motkhovna
mn: хүсэж байна|husej baina|нэхэмжилж байна|nehemjilj baina|баталгаажуулна уу|batalgaajuulna uu|төлбөрөө баталгаажуулна уу|tulburuu batalgaajuulna uu
tg: мепурсад|пурсид|дархост|дархости пардохт|тасдиқ кунед|тасдик кунед|пардохтро тасдиқ кунед|пардохтро тасдик кунед|дар барнома тасдиқ кунед|дар барнома тасдик кунед
tk: soraýar|sorady|pul soraýar|tassyklaň|tölegi tassyklaň|programmada tassyklaň
uz: so'rayapti|sorayapti|сўраяпти|so'radi|soradi|сўради|so'ramoqda|soramoqda|сўрамоқда|pul so'radi|pul soradi|пул сўради|tasdiqlang|тасдиқланг|xaridni tasdiqlang|харидни тасдиқланг|to'lovni tasdiqlang|tolovni tasdiqlang|тўловни тасдиқланг
ky: сурады|сурап жатат|сурайт|акча сурады|ырастаңыз|ырастаныз|төлөмдү ырастаңыз|толомду ырастаныз|тиркемеде ырастаңыз|тиркемеде ырастаныз
kk: сұрап жатыр|сурап жатыр|сұрады|сурады|сұрайды|сурайды|ақша сұрады|акша сурады|төлем сұрауы|толем сурауы|растаңыз|растаныз|төлемді растаңыз|толемди растаныз|қосымшада растаңыз|косымшада растаныз
az: istəyir|tələb edir|pul istəyir|ödəniş tələbi|sorğu|xahiş edir|sizdən istəyir|təsdiqləyin|əməliyyatı təsdiqləyin|ödənişi təsdiqləyin
lt: prašo|prašo jūsų|paprašė|mokėjimo prašymas|pinigų prašymas|prašymas sumokėti|atsiuntė prašymą
lv: lūdz|lūdz jums|pieprasa|pieprasīja|maksājuma pieprasījums|naudas pieprasījums|nosūtīja pieprasījumu
et: küsib|küsib sinult|küsib teilt|palub|palub sinult|küsis|maksetaotlus|rahataotlus|saatis maksetaotluse|soovib saada
el: ζητά|σας ζητά|σου ζητά|ζήτησε|σας ζήτησε|σου ζήτησε|αίτημα πληρωμής|αίτημα για χρήματα|αίτημα χρημάτων
sq: kërkon|ju kërkon|të kërkon|kërkoi|ka kërkuar|kërkesë për pagesë|kërkesë për para|dërgoi një kërkesë
bg: иска от вас|iska ot vas|ви иска|vi iska|поиска|poiska|поиска от вас|poiska ot vas|искане за плащане|iskane za plashtane|заявка за плащане|zayavka za plashtane|заявка за пари|zayavka za pari|изпрати искане|izprati iskane|изпрати заявка|izprati zayavka|моли ви за|moli vi za
mk: бара|bara|бара од вас|bara od vas|ви бара|vi bara|побара|pobara|побара од вас|pobara od vas|барање за плаќање|baranje za plakanje|барање за пари|baranje za pari|испрати барање|isprati baranje
sl: zahteva|zahteva od vas|prosi za|prosi te za|vas prosi za|zahtevek za plačilo|zahtevek za denar|zahteva plačilo|poslal zahtevek|poslala zahtevek
cnr: traži|traži od vas|traži od tebe|vam traži|od vas traži|zatražio|zatražila|zahtjev za plaćanje|zahtjev za novac|zahtev za plaćanje|zahtev za novac|zahtjev za uplatu|zahtev za uplatu|poslao zahtjev|poslala zahtjev|poslao zahtev|poslala zahtev
sr: traži|тражи|traži od vas|тражи од вас|traži od tebe|тражи од тебе|vam traži|вам тражи|od vas traži|од вас тражи|zatražio|затражио|zatražila|затражила|zahtjev za plaćanje|захтјев за плаћање|zahtjev za novac|захтјев за новац|zahtev za plaćanje|захтев за плаћање|zahtev za novac|захтев за новац|zahtjev za uplatu|захтјев за уплату|zahtev za uplatu|захтев за уплату|poslao zahtjev|послао захтјев|poslala zahtjev|послала захтјев|poslao zahtev|послао захтев|poslala zahtev|послала захтев
bs: traži|traži od vas|traži od tebe|vam traži|od vas traži|zatražio|zatražila|zahtjev za plaćanje|zahtjev za novac|zahtev za plaćanje|zahtev za novac|zahtjev za uplatu|zahtev za uplatu|poslao zahtjev|poslala zahtjev|poslao zahtev|poslala zahtev
hr: traži|traži od vas|traži od tebe|vam traži|od vas traži|zatražio|zatražila|zahtjev za plaćanje|zahtjev za novac|zahtev za plaćanje|zahtev za novac|zahtjev za uplatu|zahtev za uplatu|poslao zahtjev|poslala zahtjev|poslao zahtev|poslala zahtev
is: biður um|óskar eftir|rukkar þig|rukkun|greiðslubeiðni|hefur rukkað þig|hefur óskað eftir
en: is asking|asked you|requesting|has requested|wants you to|pay request|payment link|please send|please transfer|asks for|asks you to|sent a request|you sent a request|request sent|a request for|kindly pay|please deposit|kindly transfer|kindly deposit|please make a payment|please settle|please remit|i sent you|i have sent you|i just sent|i mistakenly sent|i accidentally sent|send it back|send back the|return the money|return my money|kindly return|please return|please refund|refund me
es: te solicita|solicita|solicitud de|te esta pidiendo|te pidio|te pide|pide que|quiere que|solicito|cobro pendiente|enlace de pago|confirma tu compra|confirma la compra|confirma el pago|confirma tu pago|autoriza la compra|autoriza tu compra|autoriza el pago|autoriza tu pago|confirme su compra|confirme la compra|confirme el pago|solicitado|solicitada|por favor pague|favor pagar|favor de pagar|realice el pago|realiza el pago|realice su pago|debes pagar|debe pagar|tienes que pagar|efectue el pago|te envie|le envie|te transferi|te deposite|te mande|devuelveme|devuelvemelo|devuelvalo|me lo devuelves|me puedes devolver|me puede devolver
pt: solicitou|solicita|pediu|pedido de|esta pedindo|cobranca|esta cobrando|link de pagamento|solicitado|solicitada|efetue o pagamento|realize o pagamento|faca o pagamento|favor pagar|pague agora|pague ate|te enviei|te mandei|lhe enviei|enviei por engano|transferi por engano|pode devolver|me devolve|mandei errado
fr: vous demande|te demande|demande de|a demande|souhaite recevoir|lien de paiement|veuillez payer|veuillez regler|merci de regler|merci de payer|veuillez verser|veuillez effectuer|je t'ai envoye|je vous ai envoye|me rendre|me rembourser|renvoyez-moi|renvoie-moi
it: ti chiede|ha richiesto|richiesta di|ti ha chiesto|chiede|richiesto|effettua il pagamento|si prega di pagare|la preghiamo di pagare|paga ora|ti ho mandato|ti ho inviato|le ho inviato|puoi restituirmi|puo restituirmi|mi restituisca
ro: iti cere|solicita|cerere de|a solicitat|îți cere|vă cere|ți-a cerut|v-a cerut|solicită|cerere de plată|cerere de bani|solicitare de plată
de: fordert|anfrage|bittet|mochte von dir|zahlungsaufforderung|geldanforderung|bitte uberweisen|bitte zahlen|bitte begleichen|bitte bezahlen|ich habe dir|ich habe ihnen|zuruckuberweisen|bitte zuruck|zahlung angefragt|uberweisung angefragt|geld angefragt|betrag angefragt|kauf angefragt|fordert von dir|hat angefordert|bittet dich|bittet um|bittet dich um|möchte von dir|Geldanforderung|Zahlungsanforderung|Zahlungsanfrage|Geldanfrage|wartet auf deine Zahlung|angefragt|angefordert|hat angefragt
nl: betaalverzoek|vraagt|verzoek|wil dat je|aangevraagd|gelieve te betalen|betaal via|betaal nu|ik heb je|ik heb u|terugstorten|per ongeluk gestuurd|vraagt je|vraagt u|vraagt je om|verzoek om|heeft je een betaalverzoek gestuurd|stuurt je een tikkie|heeft je een tikkie gestuurd|geldverzoek|wil graag
sv: begar|begaran|vill ha|ber dig|betalningsforfragan|begär|har begärt|ber om|betalningsförfrågan|betalningsbegäran|swishförfrågan|har skickat en förfrågan
nb: ber om|betalingsforesporsel|krever|ber deg|har bedt om|betalingsforespørsel|forespørsel om|vil ha|vipps-krav|har sendt deg et krav
da: anmoder|anmodning|beder|opkraever|anmoder om|har anmodet|beder om|beder dig|betalingsanmodning|vil gerne have|opkræver dig|har sendt dig en anmodning
fi: pyytaa|maksupyynto|pyynto|pyytää|pyysi|pyytää sinulta|maksupyyntö|rahapyyntö
pl: prosi|prosba o|wezwanie do|prosimy o wplate|prosimy o zaplate|prosimy zaplacic|ureguluj|wyslalem|wyslalam|przelalem|przelalam|prosze o zwrot|prosi o|prosi cię o|prośba o płatność|prośba o przelew|prośba o pieniądze|poprosił o|poprosił cię o|poprosiła o|poprosiła cię o|wysłał prośbę|wysłała prośbę|wysłał ci prośbę|wysłała ci prośbę|czeka na Twoją płatność
cs: zada|zadost o|chce po vas|žádá vás o|žádá tě o|vás žádá|požádal o|požádala o|požádal vás o|požádala vás o|žádost o platbu|žádost o peníze|poslal žádost|poslala žádost
sk: ziada|ziadost o|žiada o|žiada vás o|vás žiada|požiadal o|požiadala o|požiadal vás o|požiadala vás o|žiadosť o platbu|žiadosť o peniaze|výzva na úhradu|poslal žiadosť|poslala žiadosť
hu: ker|fizetesi kerelem|kerese|kerelem|kér tőled|pénzt kér|kérést küldött|fizetési kérelem|fizetési kérelmet|fizetési kérelme|kért tőled|fizetési kérést küldött
ru: запрос|запросил|просит|запрашивает|zapros|оплатите|внесите|переведите|пополните|погасите|просим оплатить|необходимо оплатить|нужно оплатить|необходимо внести|oplatite|vnesite|popolnite|я отправил|я отправила|я перевел|я перевела|верните пожалуйста|верните деньги|ошибся номером|ошиблась номером|просит перевести|prosit perevesti|просит вас|prosit vas|просит у вас|prosit u vas|запрашивает у вас|zaprashivaet u vas|запрос денег|zapros deneg|запрос на перевод|zapros na perevod|запросила|zaprosila|скиньте|skinte|пришлите|prishlite
uk: запит|просить|запитує|сплатіть|оплатіть|внесіть|переведіть|поповніть|погасіть|я надіслав|я надіслала|я переказав|поверніть будь ласка|просить переказати|prosyt perekazaty|просить вас|prosyt vas|запит грошей|zapyt hroshey|запитала|zapytala|запитав|zapytav|скиньте|skynte|надішліть|nadishlit
tr: istiyor|talep|para istegi|odeme talebi|talep etti|lutfen odeyin|lutfen odeyiniz|odeyiniz|yatiriniz|lutfen yatirin|odemenizi yapin|odeme yapiniz|gonderdim|yolladim|attim|yatirdim|havale ettim|iade eder misin|iade eder misiniz|geri gonderir misin|geri gonderir misiniz|geri gonderin|geri yollar misin|iade edin|istedi|para istiyor|senden istiyor|sizden istiyor|ödeme isteği|ödeme talebi|para isteği|talep ediyor|onaylayın|uygulamadan onayla|uygulamadan onaylayın
ar: يطلب|طلب تحويل|طلب دفع|طلب منك|يرجي الدفع|طلب مبلغ|يرجي السداد|يرجي تحويل|يرجي ايداع|الرجاء السداد|الرجاء الدفع|الرجاء تحويل|الرجاء ايداع|قم بالدفع|قم بتحويل|قم بسداد|مطلوب دفع|بادر بالسداد|رجع المبلغ|رجع الفلوس|بالغلط|رجعه لي|رجعها لي|كيطلب منك|كتطلب منك|يبي منك|تبي منك|يبغي منك|تبغي منك|عايز منك|عاوز منك|بيطلب منك|بتطلب منك|طلبت منك|طلب منكم|يطلب منك|يطلب منكم|بده منك|بدها منك|يريد منك|تريد منك|طلب فلوس|طلب اموال|وافق علي الدفع|اكد الدفع|اكد العمليه|اكدوا العمليه|يرجي تاكيد|يرجي الموافقه|وافق من التطبيق|الرجاء الموافقه|رجاء سداد|الرجاء سداد|يرجى سداد|نرجو سداد|برجاء سداد|رجاء دفع|يرجى دفع|الرجاء دفع|نرجو دفع
he: מבקש|בקשת תשלום|ביקש|מבקשת|מבקש ממך|מבקשת ממך|ביקש ממך|ביקשה ממך|בקשה להעברה|יש לאשר|נא לאשר|אשרו|אשר את העסקה|אשר באפליקציה
hi: अनुरोध|मांग रहे|कृपया भुगतान करें|भुगतान करें|जमा करें|मांगे हैं|माँगे हैं|माँग रहे|पैसे मांगे|स्वीकृत करें|अनुमति दें|मंज़ूर करें|mange hain|maange hain|approve karein|approve karen
bn: অনুরোধ|চেয়েছেন|টাকা চেয়েছেন|অনুমোদন করুন|অনুমোদন দিন
th: ขอเงิน|ขอให้คุณจ่าย|คำขอ|กรุณาชำระ|โปรดชำระ|กรุณาโอน|โปรดโอน|กรุณาฝาก|กรุณาจ่าย|โปรดจ่าย|ขอเงินคุณ|ขอเรียกเก็บเงิน|เรียกเก็บเงินจากคุณ|ขอให้โอน|ช่วยโอน|โอนให้หน่อย|รบกวนโอน|ยืมเงิน|ชำระเงินทันที|รอการชำระเงิน|ขอให้ชำระ|คำขอเรียกเก็บเงิน|ขอเรียกเก็บ|เรียกเก็บเงินคุณ|คำขอเรียกเก็บ|ขอเก็บเงิน|ขอเก็บค่า|เก็บเงินคุณ
vi: yeu cau|de nghi|nhac no|vui long thanh toan|vui long chuyen|vui long nop|vui long dong|hay thanh toan|hay chuyen|chuyen nham|gui lai giup|tra lai giup|nhờ chuyển|nhờ bạn|nhắc trả tiền|yêu cầu thanh toán|yêu cầu chuyển tiền|xin chuyển khoản|chuyển giúp|chuyển hộ|trả giúp|đòi tiền|thanh toán ngay|chuyển ngay|ck giúp|đã yêu cầu bạn|đang yêu cầu
id: meminta|permintaan|tagihan dari|minta uang|silakan bayar|silakan transfer|silahkan transfer|silahkan bayar|segera bayar|mohon bayar|harap bayar|mohon transfer|harap transfer|segera transfer|segera lakukan pembayaran|lakukan pembayaran|saya kirim|saya transfer|salah transfer|tolong kembalikan|mohon dikembalikan|minta transfer|minta tolong transfer|permintaan dana|permintaan pembayaran|permintaan transfer|tolong transfer|transfer ke rekening berikut|bayar sekarang|selesaikan pembayaran|segera selesaikan|menagih|tagih|ayo bayar|menunggu dibayar|minta dibayar|minta dibayarin|bayar yuk|minta kamu bayar|patungan
ms: meminta|permintaan|sila bayar|sila pindahkan|sila buat bayaran|saya hantar|tersilap hantar|tolong pulangkan|minta|minta bayaran|permintaan bayaran|permintaan duitnow|minta duit|tuntutan bayaran|tolong bayar|bayar sekarang|sila hantar|minta anda bayar|tolong pindahkan|menuntut
fil: humihingi|request|nagsend ako|pinadala ko|nagkamali ako|pakibalik|paki balik|ibalik mo|pakibayaran|paki bayaran|pakisend|paki send|pa-send|pasend|pahiram|magpadala ka|hinihingi ni|humihingi ng bayad|humihingi ng pera|bayaran mo|bayaran na|paki-gcash|singilin|naniningil|pautangin mo|hiling na bayad|hiling sa pagbabayad|hiling ng bayad
zh-Hans: 向您收款|请求|催款|待支付|向你发起|请支付|请付款|请缴纳|请缴费|请转账|请汇款|请充值|请存入|请还款|请完成支付|请使用快捷支付|请使用云闪付|转错了|请退还|请转回|麻烦转回|发起了群收款|群收款|发起收款|aa收款|向你收钱|请以|请核准|请批准|请授权|请确认付款|请在app|请尽快|申请退款|收款请求|付款请求|借钱|请验证|以验证您的|以验证你的
zh-Hant: 向您收款|請求|催款|待支付|請支付|請付款|請繳納|請繳費|請繳交|請轉帳|請轉賬|請匯款|請存入|請還款|轉錯了|請退還|請轉回|請以|請核准|請批准|請授權|請確認付款|請盡快|請儘速|收款請求|付款請求|分帳|夾錢|還錢|借錢|發起收款|aa收款|要求你付款|要求您付款|請驗證|以驗證你的|以驗證您的
ja: 請求|リクエスト|支払い依頼|送金依頼|お支払いください|お支払い下さい|お振込みください|お振込ください|お振り込みください|ご入金ください|振り込んでください|送金してください|入金してください|お支払いをお願い|ご入金をお願い|間違えて送金|返金してください|お支払いの依頼|支払いをお願い|送ってください|リクエストが届きました|割り勘|集金|承認してください|承認をお願い|至急|本人確認をお願い|お手続きください
ko: 요청|청구|송금 요청|결제 요청|입금하세요|입금하십시오|입금해 주세요|입금해주세요|입금해 주시기|입금바랍니다|입금 바랍니다|송금하세요|송금해 주세요|송금해주세요|송금 바랍니다|이체하세요|이체해 주세요|이체해주세요|이체 바랍니다|이체바랍니다|납부하세요|납부해 주세요|납부해주세요|납부 바랍니다|납부바랍니다|결제하세요|결제해 주세요|결제해주세요|결제 바랍니다|보내주세요|보내 주세요|잘못 보냈|잘못 송금|돌려주세요|보내달라고|송금요청|정산 요청|정산요청|더치페이|돈을 요청|결제요청|승인해 주세요|승인해주세요|확인해 주세요|즉시 차단|갚아주세요|입금 요청
sw: anaomba|ombi la|tafadhali lipa|lipa sasa|nimekutumia|kimakosa|naomba unirudishie|rudisha hela|rudisha pesa|anakuomba|anakuomba pesa|anakuomba utume|anakuomba umtumie|kubali au kataa|ungependa kulipa|unataka kulipa|idhinisha malipo|thibitisha malipo|weka pin yako kuidhinisha|weka pin kuidhinisha|weka pin yako kulipa|weka pin kulipa|weka pin yako kukamilisha|ombi la malipo|ombi la pesa|nitumie
fa: اشتباهي واريز|واريز كردم|برگردانيد|از شما خواست|درخواست کرد|درخواست کرده|می‌خواهد|تایید کنید|تأیید کنید|تصدیق کنید
hy: վճարման հայտ|վճարման հարցում|հայտ է ուղարկել|խնդրում է|խնդրել է|հաստատեք|հաստատեք վճարումը|գումարի հարցում
gu: વિનંતી|માંગણી|ચૂકવો
pa: ਬੇਨਤੀ|ਮੰਗੇ ਹਨ|ਭੁਗਤਾਨ ਕਰੋ
kn: ವಿನಂತಿ|ಕೋರಿದ್ದಾರೆ|ಪಾವತಿಸಿ
ml: അഭ്യർത്ഥന|അഭ്യർത്ഥിച്ചു|അടയ്ക്കുക
te: అభ్యర్థన|అభ్యర్థించారు|చెల్లించండి
`),
  otp: lines(`
af: moenie dit met|moenie dit deel nie|moenie hierdie kode|bevestigingskode|verifiëringskode|jou eenmalige pin|jou eenmalige wagwoord
am: የማረጋገጫ ኮድዎ|ለማንም አይስጡ|ለማንም አያጋሩ|የይለፍ ቃልዎ|የአንድ ጊዜ ኮድ
mg: kaody fanamarinana|aza omena|aza omena na iza na iza|aza zaraina|kaody ampiasaina indray mandeha
rw: kode yawe yo kwemeza|kode yawe yo kwinjira|ntuyisangize|ntuyisangize undi|ntukayisangize|umubare wo kwemeza
so: koodka xaqiijinta|koodka xaqiijinta waa|koodkaaga xaqiijinta|cidna ha siin|cidna ha la wadaagin|ha la wadaagin
my: မပြောပါနှင့်|မျှဝေခြင်းမပြု|မည်သူ့ကိုမျှ|စကားဝှက်|လျှို့ဝှက်နံပါတ်|မပေးပါနှင့်|pin နံပါတ်
km: កុំប្រាប់|កុំចែករំលែក|លេខសម្ងាត់|ហាមប្រាប់|កុំផ្តល់
lo: ຫ້າມບອກ|ຢ່າບອກ|ລະຫັດລັບ|ລະຫັດຜ່ານ|ລະຫັດ otp|ຢ່າເປີດເຜີຍ|ຫ້າມເປີດເຜີຍ
tet: kódigu|kódigu seguransa|labele fó|labele fo|keta fó|senha|palavra-pase|labele fahe|hatama kódigu
si: කිසිවෙකුට ලබා නොදෙන්න|බෙදා නොගන්න|රහස් අංකය
ta: யாரிடமும் பகிர வேண்டாம்|பகிர வேண்டாம்|யாரிடமும் சொல்ல வேண்டாம்
ne: कसैलाई नदिनुहोस्|सेयर नगर्नुहोस्
mr: कोणालाही सांगू नका|शेअर करू नका
ur: کوڈ|پن کوڈ|کسی کو نہ بتائیں|کسی سے شیئر نہ کریں|شیئر نہ کریں
hy: կոդ|մեկանգամյա կոդ|հաստատման կոդ|ոչ մեկին մի հայտնեք|գաղտնաբառ
ka: კოდი|kodi|ერთჯერადი კოდი|ertjeradi kodi|დადასტურების კოდი|dadasturebis kodi|არ გაუზიაროთ|ar gauziarot|არავის გაუზიაროთ|aravis gauziarot
mn: код|kod|нэг удаагийн код|neg udaagiin kod|баталгаажуулах код|batalgaajuulah kod|нууц үг|nuuts ug|хэнд ч бүү хэлээрэй|hend ch buu heleerei|нууц код|nuuts kod
tg: рамз|рамзи яккарата|рамзи тасдиқ|рамзи тасдик|рамзи смс|ба ҳеч кас нагӯед|ба хеч кас нагуед|код
tk: bir gezeklik kod|kod|hiç kime aýtmaň|gizlin belgi|tassyklama kody
uz: kod|код|sms-kod|смс-код|kodni hech kimga aytmang|кодни ҳеч кимга айтманг|hech kimga aytmang|ҳеч кимга айтманг|tasdiqlash kodi|тасдиқлаш коди|parol|парол
ky: тастыктоо коду|код|кодду эч кимге айтпаңыз|кодду эч кимге айтпаныз|эч кимге айтпаңыз|эч кимге айтпаныз|сырсөз|сырсоз
kk: код|смс-код|кодты ешкімге айтпаңыз|кодты ешкимге айтпаныз|растау коды|құпиясөз|купиясоз|ешкімге айтпаңыз|ешкимге айтпаныз
az: kod|kodu|təsdiq kodu|3d secure|birdəfəlik şifrə|şifrə|heç kimə deməyin|heç kəsə deməyin|paylaşmayın
lt: kodas|kodą|patvirtinimo kodas|saugos kodas|vienkartinis kodas|vienkartinis slaptažodis|slaptažodis|SMS kodas|niekam neatskleiskite|neatskleiskite|nesidalinkite
lv: kods|kodu|drošības kods|apstiprinājuma kods|vienreizējs kods|vienreizēja parole|parole|SMS kods|nevienam neizpaudiet|neizpaudiet|nedalieties|neizsniedziet
et: kood|koodi|kinnituskood|turvakood|ühekordne kood|ühekordne parool|parool|salasõna|SMS-kood|ära jaga|ärge jagage|ära avalda|ärge avaldage|PIN
sq: kodi|kod|kodi i sigurisë|kodi i verifikimit|kodi i konfirmimit|kod një përdorimsh|fjalëkalim|fjalëkalimi|mos e ndani|mos e jepni|mos ia tregoni|askujt
mk: код|kod|кодот|kodot|безбедносен код|bezbednosen kod|код за потврда|kod za potvrda|верификациски код|verifikaciski kod|еднократен код|ednokraten kod|еднократна лозинка|ednokratna lozinka|лозинка|lozinka|СМС код|sms kod|не споделувајте|ne spodeluvajte|никому не|nikomu ne|не го споделувајте|ne go spodeluvajte
sl: koda|kodo|varnostna koda|potrditvena koda|enkratna koda|enkratno geslo|geslo|SMS koda|ne delite|nikomur ne|ne razkrijte|ne posredujte
cnr: kod|sigurnosni kod|kod za potvrdu|verifikacijski kod|verifikacioni kod|autorizacijski kod|jednokratni kod|jednokratna lozinka|lozinka|SMS kod|šifra|nemojte dijeliti|nemojte deliti|ne dijelite|ne delite|ne otkrivajte|nikome ne|nikom ne govorite
bs: kod|sigurnosni kod|kod za potvrdu|verifikacijski kod|verifikacioni kod|autorizacijski kod|jednokratni kod|jednokratna lozinka|lozinka|SMS kod|šifra|nemojte dijeliti|nemojte deliti|ne dijelite|ne delite|ne otkrivajte|nikome ne|nikom ne govorite
is: öryggiskóði|staðfestingarkóði|einnota kóði|kóðinn þinn|kóðinn er
en: verification code|security code|authentication code|login code|your code|code is|code to|code for|use code|confirm this payment|confirm this purchase|to confirm this|to approve this|to verify this|enter this|enter the code|do not disclose|don't give|expires in|will expire in|use the code|using the code|with the code|to confirm the payment|to confirm the purchase|to confirm your payment|to confirm your purchase|to authorise the|to authorize the|to approve the payment|to approve the purchase
es: clave|contrasena|para confirmar|para autorizar|para validar|no lo compartas|no la compartas|no comparta|codigo de verificacion|codigo de seguridad|codigo de confirmacion|codigo de validacion|tu codigo|su codigo|codigo es|token|expira en|es tu clave|clave dinamica
pt: senha|token|codigo de verificacao|codigo de seguranca|codigo de confirmacao|seu codigo|o codigo|codigo e|codigo para|nao compartilhe|nao partilhe|nao informe|para confirmar|para autorizar|para validar|valido por
fr: mot de passe|ne communiquez|ne partagez|pour valider|pour confirmer|a usage unique|ne le communiquez|ne jamais|code de verification|code de confirmation|votre code|code est|code confidentiel
it: codice di sicurezza|codice di verifica|codice otp|il codice|codice per|codice e|tuo codice|non condividere|non comunicare|per confermare|per autorizzare|password|valido per|usa e getta
ro: parola|nu comunica|nu divulga|pentru confirmare|pentru autorizare|valabil|codul|cod de verificare|cod de autorizare|cod SMS|parolă|parolă unică|nu divulgați|nu comunicați|nu dezvăluiți|nu îl comunicați
de: niemals weiter|nicht weitergeben|zur bestatigung|zur freigabe|gultig|passwort|freigabe|sicherheitscode|einmalpasswort|Freigabecode|Sicherheitscode|Bestätigungscode|Einmalcode|Einmalpasswort|Verifizierungscode|mTAN|smsTAN|pushTAN|TAN lautet|Ihre TAN
nl: deel deze|deel nooit|om te bevestigen|bevestigingscode|geldig|wachtwoord|beveiligingscode|verificatiecode|eenmalige code|inlogcode|toegangscode|signeercode
sv: engangskod|dela aldrig|lamna aldrig|losenord|for att godkanna|engångskod|säkerhetskod|verifieringskod|bekräftelsekod|inloggningskod|din kod är
nb: engangskode|del aldri|passord|for a godkjenne|bankid|sikkerhetskode|bekreftelseskode|din kode er|bruk koden
da: engangskode|del aldrig|adgangskode|for at godkende|mitid|sikkerhedskode|bekræftelseskode|din kode er|brug koden
fi: tunnusluku|kertakayttoinen|vahvistuskoodi|ala jaa|salasana|kertakäyttökoodi|turvakoodi|avainluku|koodisi on
pl: kod autoryzacji|haslo|nikomu nie|do potwierdzenia|wazny|kod weryfikacyjny|hasło SMS|jednorazowe hasło|nikomu nie podawaj|nie przekazuj|potwierdź kodem|nie podawaj nikomu
cs: overovaci|heslo|nikomu nesdelujte|k potvrzeni|autorizacni kod|platny|ověřovací kód|autorizační kód|potvrzovací kód|jednorázové heslo|nikomu nesdělujte kód|nikdy nesdělujte|nesdělujte|nepřeposílejte|pro potvrzení zadejte
sk: overovaci|heslo|nikomu|na potvrdenie|autorizacny kod|kód|SMS kód|overovací kód|autorizačný kód|potvrdzovací kód|jednorazové heslo|nikomu neposkytujte|nikomu neprezrádzajte|nikdy neposkytujte|nezdieľajte|nikomu ho nehovorte
hu: jelszo|ellenorzo kod|ne adja|megerositeshez|ervenyes|jovahagyashoz|kódja|SMS kód|egyszer használatos|megerősítő kód|hitelesítő kód|belépési kód|jóváhagyó kód|ne adja meg|ne add meg|ne ossza meg|senkinek ne adja|senkinek se add
el: κωδικος|μην|μιας χρησης|για επιβεβαιωση|ισχυει|κωδικός|κωδικό|κωδικός επιβεβαίωσης|κωδικός επαλήθευσης|κωδικός μίας χρήσης|κωδικός ασφαλείας|μην κοινοποιήσετε|μην τον κοινοποιείτε|μην αποκαλύψετε|μη μοιραστείτε|μην τον δώσετε
bg: код за|парола|не споделяйте|потвърждение|код|kod|кодът|kodat|код за потвърждение|kod za potvarzhdenie|код за сигурност|kod za sigurnost|еднократен код|ednokraten kod|еднократна парола|ednokratna parola|parola|СМС код|sms kod|ne spodelyayte|не го споделяйте|ne go spodelyayte|не предоставяйте|ne predostavyayte|никога не|nikoga ne
hr: lozinka|ne dijelite|za potvrdu|jednokratna|vrijedi|kod|sigurnosni kod|kod za potvrdu|verifikacijski kod|verifikacioni kod|autorizacijski kod|jednokratni kod|jednokratna lozinka|SMS kod|šifra|nemojte dijeliti|nemojte deliti|ne delite|ne otkrivajte|nikome ne|nikom ne govorite
sr: lozinka|ne delite|za potvrdu|jednokratna|vazi|лозинка|kod|код|sigurnosni kod|сигурносни код|kod za potvrdu|код за потврду|verifikacijski kod|верификацијски код|verifikacioni kod|верификациони код|autorizacijski kod|ауторизацијски код|jednokratni kod|једнократни код|jednokratna lozinka|једнократна лозинка|SMS kod|смс код|šifra|шифра|nemojte dijeliti|немојте дијелити|nemojte deliti|немојте делити|ne dijelite|не дијелите|не делите|ne otkrivajte|не откривајте|nikome ne|никоме не|nikom ne govorite|ником не говорите
ru: пароль|никому не|для подтверждения|код подтверждения|не сообщайте|parol|kod podtverzhdeniya|nikomu|код для входа|kod dlya vhoda|kod dlia vkhoda|код для подтверждения|kod dlya podtverzhdeniya|kod dlia podtverzhdeniia|код из смс|kod iz sms|смс-код|sms-kod|проверочный код|proverochnyy kod|proverochnyi kod|никому не говорите|nikomu ne govorite|никому не сообщайте код|nikomu ne soobschayte kod|nikomu ne soobshchaite kod|одноразовый пароль|odnorazovyy parol|odnorazovyi parol|пин-код|pin-kod|cvc|cvv
uk: пароль|нікому не|для підтвердження|код підтвердження|не повідомляйте|код для входу|kod dlya vkhodu|код з смс|kod z sms|смс-код|sms-kod|одноразовий пароль|odnorazovyy parol|одноразовий код|odnorazovyy kod|пін-код|pin-kod|нікому не повідомляйте|nikomu ne povidomlyayte
tr: sifre|dogrulama kodu|onay kodu|paylasmayiniz|paylasmayin|kimseyle|sifreniz|gecerli|şifresi|şifre|şifreniz|doğrulama kodu|güvenlik kodu|3d secure|3d güvenli|ödeme kodu|tek kullanımlık şifre|kodu kimseye vermeyiniz|kodu kimseyle paylaşmayın|kimseyle paylaşmayın|kimseyle paylaşmayınız
ar: رمز التحقق|رمز|كلمه المرور|لا تشارك|الرقم السري|صالح لمده|لتاكيد|رمز التفعيل|لا تفصح|لمره واحده|رمز الدخول|لا تشاركه|لا تشاركوه|لا تعطيه|لا تعطيه لحدا|لا تعطي|ما تعطيه|ما تعطيش|الكود ديال|رقم التعريف الشخصي|رمز الامان|لا تعطه|لا تفصحوا|ما تشاركه|ما تشاركوش|لا تطلع احدا
fa: رمز پويا|رمز|رمز يكبار مصرف|كد تاييد|رمزدوم|رمز دوم|به کسی ندهید|در اختیار کسی|به هیچ کس|با کسی شریک نسازید
he: קוד|סיסמה|אל תמסור|לאישור|חד פעמי|אימות|קוד אימות|קוד חד פעמי|אל תמסרו|אל תשתף|אל תשתפו|לא לשתף
hi: ओटीपी|साझा न करें|पासवर्ड|वैध|किसी से साझा न करें|किसी को न बताएं|किसी को न बताएँ|kisi ko na batayein|kisi se share na karein
bn: ওটিপি|পাসওয়ার্ড|শেয়ার করবেন না|পিন|কাউকে দেবেন না|কাউকে বলবেন না|কাউকে জানাবেন না
th: รหัส|ห้าม|อย่าบอก|ยืนยันตัวตน|หมดอายุ|ห้ามบอก|อย่าเปิดเผย|ห้ามเปิดเผย|ห้ามให้|รหัสผ่าน|รหัสยืนยัน|รหัส otp|รหัสลับ
vi: ma xac thuc|ma otp|mat khau|khong cung cap|hieu luc|khong chia se|tuyệt đối không|không cung cấp cho|không tiết lộ|mã pin|mã bảo mật|không chia sẻ mã|mã xác nhận
id: kode verifikasi|kode otp|kode rahasia|kode anda|kode keamanan|jangan berikan|jangan bagikan|rahasia|kata sandi|berlaku hingga|jangan berikan kepada siapapun|jangan berikan kode|jangan sebarkan|rahasiakan|kode otp anda|masukkan kode|jangan beritahu|kode login|pin anda
ms: kod|jangan kongsi|jangan dedahkan|kata laluan|sah|kod keselamatan|kod tac|kod otp|jangan berikan|masukkan kod|jangan beri|no. pengesahan
fil: huwag ibahagi|code|huwag ibigay|huwag sabihin|wag ibigay|wag i-share|wag ishare|password|mpin|pin mo|one-time|verification code|ilagay ang code
zh-Hans: 验证码|动态密码|校验码|切勿|请勿泄露|有效|勿告知
zh-Hant: 驗證碼|動態密碼|一次性密碼|切勿|請勿洩漏|有效|密碼
ja: 認証コード|ワンタイムパスワード|確認コード|暗証番号|教えないで|パスワード
ko: 인증번호|비밀번호|타인에게|유효시간|인증코드|노출
sw: nywila|namba ya siri|usimpe|msimbo|nambari ya uthibitisho|nambari yako ya uthibitisho|msimbo wako|msimbo wa uthibitisho|usimwambie mtu|usishiriki|usimpe mtu|otp yako
gu: ઓટીપી|કોડ
pa: ਓਟੀਪੀ|ਕੋਡ
kn: ಒಟಿಪಿ|ಕೋಡ್
ml: ഒടിപി|കോഡ്
te: ఓటీపీ|కోడ్
ckb: کۆدی|کۆد
`),
  promo: lines(`
af: kwalifiseer|doen nou aansoek|doen aansoek|jy het gewen|baie geluk|geluk|spaar tot|spesiale aanbod|afslag|lening tot|wen|koop vir|kry 10% kontant terug|staan 'n kans
mg: nahazo loka|arahabaina|mila vola|mindrama|mindrama hatramin'ny|tsy mila antoka|dia mahazo|tolotra|tolotra manokana|fihenam-bidy|tombola|mandraisa anjara|mba handraisana|mahazoa
rw: watsindiye|tombola|iguha inguzanyo|ukeneye amafaranga|usubizwe|gutsindira|kugabanyirizwa|promosiyo|amahirwe yo gutsindira|uyahabwe
my: လျှော့ဈေး|ပရိုမိုးရှင်|အခမဲ့|လက်ဆောင်|ကံထူး|အထူးအခွင့်အရေး|လျှောက်ထားနိုင်|လျှောက်ထား|အတိုးနှုန်း|အထိ ပြန်ရ|ဘောက်ချာ|ဆုမဲ|စာရင်းသွင်းပါ|အခွင့်အရေး|အထိ လျှော့|အထိလျှော့
km: ប្រូម៉ូសិន|ការផ្តល់ជូន|ឥតគិតថ្លៃ|រង្វាន់|ឈ្នះ|ចុះឈ្មោះឥឡូវ|ដាក់ពាក្យ|ការប្រាក់ទាប|អត្រាការប្រាក់|ការប្រាក់ចាប់ពី|ទទួលបានរហូតដល់|បញ្ចុះរហូតដល់|គូប៉ុង|អបអរសាទរ|ឱកាស|សងប្រាក់រហូត
lo: ໂປຣໂມຊັນ|ໂປໂມຊັນ|ຮັບເງິນຄືນ 10%|ຮັບເງິນຄືນສູງສຸດ|ຮັບສ່ວນຫຼຸດ|ຟຣີ|ຂອງຂວັນ|ຂອງລາງວັນ|ໂຊກດີ|ຊິງໂຊກ|ສະໝັກດຽວນີ້|ລົງທະບຽນ|ດອກເບ້ຍຕ່ຳ|ດອກເບ້ຍພິເສດ|ດອກເບ້ຍເລີ່ມຕົ້ນ|ອັດຕາດອກເບ້ຍ|ຂໍ້ສະເໜີ|ກູ້ໄດ້|ສ່ວນຫລຸດ
tet: promosaun|deskontu to'o|manan prémiu|manán|gratis|gratuitu|hetan to'o|aproveita|kampaña|oferta|aplika agora|deskontu|sorteiu|juru kiik|hetan bónus|bele hetan
si: දිනන්න|ලබාගන්න|ක්ෂණික ණය|ණය යෝජනාව|නව වවුචරය|රක්ෂණ යෝජනාව|ප්‍රසාද දීමනා
ta: வெல்லுங்கள்|பெறுங்கள்|உடனடி கடன்|வரை கடன்
ne: पाउनुस्|जित्नुस्|तुरुन्त ऋण|ऋण प्रस्ताव|नयाँ भाउचर|बीमा प्रस्ताव|बोनस अफर
mr: मिळवा|जिंका|त्वरित कर्ज|पर्यंत कर्ज
ur: انعام|مفت|قرض حاصل کریں|درخواست دیں|ڈسکاؤنٹ|تک کا قرض|قرض کی پیشکش|نیا واؤچر|انشورنس کی پیشکش|بونس کی پیشکش
mn: хямдрал|hyamdral|азтан|aztan|барьцаагүй|baritsaagui|зээл аваарай|zeel avaarai|хүртэл цахим зээл|hurtel tsahim zeel
tg: тахфиф|аксия|хадя|бе гарав|қарз гиред|карз гиред
tk: arzanladyş|aksiýa|gazanyň|baýrak|ýüz tutuň|karz alyň
uz: chegirma|чегирма|aksiya|аксия|yutib oling|ютиб олинг|sovga|совға|taklif|таклиф|garovsiz|гаровсиз|mikroqarz|микроқарз|kredit oling|кредит олинг
ky: арзандатуу|акция|утуп алыңыз|утуп алыныз|күрөөсүз|куроосуз|насыя алыңыз|насыя алыныз|чейин насыя
kk: жеңілдік|женилдик|акция|ұтып алыңыз|утып алыныз|сыйлық|сыйлык|ұсыныс|усыныс|несие мақұлданды|несие макулданды|дейін несие|дейин несие|рәсімдеңіз|расимдениз|жаңа купон|жана купон|сақтандыру ұсынысы|сактандыру усынысы|бонус ұсынысы|бонус усынысы
lt: nuolaida|nuolaidos|nuolaidą|pasiūlymas|pasiūlymą|akcija|laimėkite|laimėk|loterija|prizas|nemokamai|nemokama|premija|paskola iki|kreditas iki|tik šiandien|kuponas|sutaupykite|kreipkitės|dovana tau|dovana jums|dovanų|naujas kuponas|draudimo pasiūlymas|premijos pasiūlymas
lv: atlaide|atlaides|atlaidi|piedāvājums|piedāvājumu|akcija|laimējiet|laimē|izloze|balva|bezmaksas|bonuss|aizdevums līdz|kredīts līdz|tikai šodien|kupons|ietaupiet|piesakies|piesakieties|dāvana tev|dāvana jums|dāvanā|jauns kupons|apdrošināšanas piedāvājums|bonusa piedāvājums
et: allahindlus|soodustus|soodushind|pakkumine|pakkumise|võida|võitke|loosimine|auhind|tasuta|boonus|laen kuni|laenu kuni|ainult täna|kupong|vautšer|säästa|taotle|kingitus sulle|kingituseks|laenupakkumine|krediidipakkumine|uus kupong|kindlustuspakkumine|boonuspakkumine
sq: zbritje|ulje|ofertë|oferta|promocion|fitoni|fito|shpërblim|dhuratë|falas|bonus|kredi deri|hua deri|vetëm sot|kupon|kurseni|përfitoni|apliko|aplikoni|kupon i ri|ofertë sigurimi|ofertë bonusi
mk: попуст|popust|попусти|popusti|акција|akcija|понуда|ponuda|искористете|iskoristete|освојте|osvojte|освои|osvoi|наградна игра|nagradna igra|награда|nagrada|бесплатно|besplatno|бонус|bonus|гратис|gratis|кредит до|kredit do|само денес|samo denes|ваучер|vaucer|купон|kupon|заштедете|zastedete|подарок за|podarok za|на подарок|na podarok
sl: popust|popusta|akcija|ponudba|ponudbo|izkoristite|osvojite|osvoji|nagradna igra|nagrada|nagrado|brezplačno|zastonj|bonus|kredit do|posojilo do|samo danes|kupon|vavčer|prihranite|najemite|darilo za|v dar|nov kupon|ponudba zavarovanja|bonus ponudba
cnr: popust|popusta|popuste|sniženje|akcija|akciji|ponuda|ponudu|iskoristite|osvojite|osvoji|nagradna igra|nagrada|nagradu|besplatno|bonus|gratis|kredit do|kredit od|gotovinski kredit do|samo danas|vaučer|kupon|uštedite|uštedi|do kraja mjeseca|ugovorite|zatražite kredit|poklon za|na poklon|kao poklon|novi kupon|ponuda osiguranja|bonus ponuda
bs: popust|popusta|popuste|sniženje|akcija|akciji|ponuda|ponudu|iskoristite|osvojite|osvoji|nagradna igra|nagrada|nagradu|besplatno|bonus|gratis|kredit do|kredit od|gotovinski kredit do|samo danas|vaučer|kupon|uštedite|uštedi|do kraja mjeseca|ugovorite|zatražite kredit|poklon za|na poklon|kao poklon|novi kupon|ponuda osiguranja|bonus ponuda
is: afsláttur|afslátt|tilboð|fáðu|allt að|vinndu|ókeypis|aðeins í dag|verslaðu fyrir|gjafabréf|sæktu um|lánstilboð|nýr afsláttarmiði|tryggingatilboð|bónustilboð
en: win a|won|get up to|earn up to|cash loan|instant loan|loan offer|limited offer|only today|% off|flat|hurry|free|no cost emi|interest free|zero interest|bonus|lucky|draw|prize|congrats|claim|eligible|book now|shop now|deal|winnings|you have been blocked|reactivate your account|has been blocked call|avail now|avail this|avail of|to avail|avail your|avail loan|avail instant|avail up to|avail exclusive|off your next|off your first|off your order|off on your next|for every|to opt in|opt in to|approved for|you're approved|you are approved|you've been approved|you have been approved|get approved|can be used for|can be used at|can be used to|to get loan|to get a loan|get a loan|get loan|quick loan|instant loans|loans up to|borrow up to|access loans|for a loan of up to|a gift of|received a gift|free gift|welcome gift|gift for you|gift voucher|gift waiting|claim your gift|new voucher|insurance offer|bonus offer
es: gana|aprovecha|obten|promocion|oferta|sorteo|premio|gratis|sin intereses|descuento|bono|felicidades|ganaste|participa|preaprobado|preaprobada|solicita ya|te prestamos|disponible para ti|hasta el|ganaste un|ganaste una|ganaste hasta|ganaste el|has ganado un|has ganado una|para tu próxima compra|en tu próxima compra|para tu próximo pedido|en tu próximo pedido|recibido un regalo|tienes un regalo|regalo de bienvenida|regalo para ti|te regalamos|de regalo|un regalo de|regalo seguro|préstamo preconcedido|préstamo preaprobado|crédito preaprobado|crédito preconcedido|nuevo cupón|oferta de seguro|oferta de bonificación|bono disponible
pt: ganhe|aproveite|oferta|promocao|sorteio|premio|gratis|sem juros|desconto|bonus|parabens|ganhou|pre-aprovado|contrate|participe|emprestimo de ate|crédito pré-aprovado|empréstimo pré-aprovado|novo cupom|novo vale|oferta de seguro|oferta de bónus|bônus disponível|bónus disponível
fr: gagnez|profitez|offre|promotion|tirage|prix|gratuit|sans frais|remise|bonus|felicitations|gagne|pre-approuve|beneficiez|tentez|un cadeau|cadeau de bienvenue|cadeau pour vous|cadeau pour toi|en cadeau|cadeau offert|pour plus de facilité|plus de facilité|pour plus de facilite|plus de facilite|prêt préapprouvé|crédit préapprouvé|offre de prêt|offre de crédit|nouveau bon d'achat|offre d'assurance|offre bonus|assurance à partir de
it: vinci|approfitta|offerta|promozione|estrazione|premio|gratis|sconto|bonus|congratulazioni|hai vinto|preapprovato|richiedi ora|prestito fino|un regalo|in regalo|regalo di benvenuto|regalo per te|prestito preapprovato|offerta di prestito|nuovo buono|offerta assicurativa|offerta bonus
ro: castiga|profita|oferta|promotie|cadou|tragere|premiu|gratuit|reducere|bonus|felicitari|ai castigat|preaprobat|reduceri|ofertă|oferte|promoție|promoții|câștigă|câștigați|premii|gratis|credit de până la|împrumut de până la|profită|doar azi|doar astăzi|voucher|cupon|economisește|voucher nou|ofertă de asigurare|ofertă bonus
de: gewinnen|gewinne|sichern sie|sichere dir|angebot|aktion|verlosung|preis|kostenlos|rabatt|bonus|gluckwunsch|gewonnen|vorab genehmigt|jetzt beantragen|sichern Sie sich|sparen Sie|spare bis|bis zu|Gutschein|Gutscheincode|Rabatt|Rabattaktion|Gewinnspiel|gewinnen Sie|nur heute|nur für kurze Zeit|jetzt abschließen|Neukunden|Neukundenbonus|Werbeaktion|kostenlos testen|ein geschenk|geschenk für dich|geschenk für sie|als geschenk|willkommensgeschenk|geschenk sichern|kreditangebot|sofortkredit|neuer gutschein|versicherungsangebot|bonusangebot
nl: win|profiteer|aanbieding|actie|gratis|korting|bonus|gefeliciteerd|gewonnen|krijg|krijg tot|maak kans|bespaar|tot wel|alleen vandaag|actiecode|waardebon|leen tot|vraag aan|een cadeau|cadeau voor jou|welkomstcadeau|gratis cadeau|leningaanbod|leningsaanbod|kredietaanbod|nieuwe voucher|verzekeringsaanbod|bonusaanbieding
sv: vinn|erbjudande|rabatt|gratis|bonus|grattis|vunnit|kampanj|upp till|bara idag|värdebevis|bonuscheck|få upp till|ansök nu|ansök idag|låna upp till|låneerbjudande|krediterbjudande|ny rabattkod|försäkringserbjudande|bonuserbjudande
nb: vinn|tilbud|rabatt|gratis|bonus|gratulerer|vunnet|kampanje|få inntil|opptil|bare i dag|medlemspris|søk nå|lån inntil|lånetilbud|kredittilbud|ny rabattkode|forsikringstilbud|bonustilbud
da: vind|tilbud|rabat|gratis|bonus|tillykke|vundet|kampagne|få op til|op til|kun i dag|medlemsfordel|ansøg nu|lån op til|spar op til|lånetilbud|kredittilbud|ny værdikupon|forsikringstilbud|bonustilbud
fi: voita|tarjous|alennus|ilmainen|bonus|onnittelut|voitit|etu|alennusta|saat jopa|jopa|ilmaiseksi|vain tänään|kampanja|hae nyt|lainaa jopa|etukoodi|lainatarjous|luottotarjous|uusi etukuponki|vakuutustarjous|bonustarjous
pl: wygraj|skorzystaj|promocja|losowanie|nagroda|gratis|bez oprocentowania|rabat|bonus|gratulacje|wygrales|zlap|rabatu|zniżka|zniżki|promocji|okazja|kup teraz|tylko dziś|zgarnij|kredyt od|pożyczka od|weź kredyt|weź pożyczkę|sprawdź ofertę|voucher|kod rabatowy|oszczędź|nawet do|prezent dla|w prezencie|prezent powitalny|nowy kupon|oferta ubezpieczenia|oferta bonusowa
cs: vyhrajte|ziskejte|nabidka|akce|losovani|zdarma|sleva|bonus|gratulujeme|predschvalen|pujcka az|slevu|slevy|slevou|nabídku|výhodná|získej|vyhraj|soutěž|soutěžte|odměnu|půjčte si|jen dnes|pouze dnes|využijte|ušetřete|ušetříte|kupón|poukaz|voucher|sjednejte|dárek pro|jako dárek|dárek k|dárek zdarma|nový kupón|nabídka pojištění|bonusová nabídka
sk: vyhrajte|ziskajte|ponuka|akcia|zdarma|zlava|bonus|gratulujeme|predschvalen|zľava|zľavu|zľavy|ponuku|výhodná|získajte|získaj|vyhraj|súťaž|súťažte|zadarmo|odmena|odmenu|požičajte si|len dnes|iba dnes|využite|ušetrite|kupón|poukážka|voucher|pôžička až|úver až|darček pre|ako darček|darček k|nový kupón|ponuka poistenia|bonusová ponuka
hu: nyerjen|nyerj|ajanlat|akcio|ingyen|kedvezmeny|bonusz|gratulalunk|elobiralt|hitel akar|kedvezmény|kedvezménnyel|akció|akciós|ajánlat|ajánlatunk|nyeremény|sorsolás|ingyenes|igényelj|igényeljen|személyi kölcsön akár|akár|csak ma|kupon|utalvány|bónusz|spórolj|ajándékba|ajándék utalvány|ajándékot kap|hitelajánlat|kölcsönajánlat|új kupon|biztosítási ajánlat|bónusz ajánlat
el: κερδιστε|κερδισε|προσφορα|δωρο|κληρωση|δωρεαν|εκπτωση|συγχαρητηρια|προεγκεκριμενο|έκπτωση|εκπτώσεις|προσφορά|προσφορές|κερδίστε|κέρδισε|κλήρωση|διαγωνισμός|δώρο|δωρεάν|μπόνους|δάνειο έως|δάνειο μέχρι|μόνο σήμερα|κουπόνι|εξοικονομήστε|επωφεληθείτε|αποκτήστε|νέο κουπόνι|προσφορά ασφάλισης|προσφορά μπόνους
bg: спечелете|спечели|оферта|промоция|безплатно|отстъпка|бонус|поздравления|одобрен кредит|otstapka|отстъпки|otstapki|promotsiya|промоции|promotsii|oferta|spechelete|specheli|печелете|pechelete|томбола|tombola|награда|nagrada|награди|nagradi|bezplatno|bonus|кредит до|kredit do|заем до|zaem do|вземете до|vzemete do|само днес|samo dnes|ваучер за|vaucher za|купон|kupon|спестете|spestete|кандидатствайте|kandidatstvayte|подарък за|podarak za|като подарък|kato podarak|получете подарък|poluchete podarak|нов ваучер|nov vaucher|оферта за застраховка|oferta za zastrahovka|бонус оферта|bonus oferta
hr: osvojite|ponuda|akcija|besplatno|popust|bonus|cestitamo|preodobren|popusta|popuste|sniženje|akciji|ponudu|iskoristite|osvoji|nagradna igra|nagrada|nagradu|gratis|kredit do|kredit od|gotovinski kredit do|samo danas|vaučer|kupon|uštedite|uštedi|do kraja mjeseca|ugovorite|zatražite kredit|poklon za|na poklon|kao poklon|novi kupon|ponuda osiguranja|bonus ponuda
sr: osvojite|ponuda|akcija|besplatno|popust|bonus|cestitamo|освојите|понуда|попуст|popusta|попуста|popuste|попусте|sniženje|снижење|акција|akciji|акцији|ponudu|понуду|iskoristite|искористите|osvoji|освоји|nagradna igra|наградна игра|nagrada|награда|nagradu|награду|бесплатно|бонус|gratis|гратис|kredit do|кредит до|kredit od|кредит од|gotovinski kredit do|готовински кредит до|samo danas|само данас|vaučer|ваучер|kupon|купон|uštedite|уштедите|uštedi|уштеди|do kraja mjeseca|до краја мјесеца|ugovorite|уговорите|zatražite kredit|затражите кредит|poklon za|поклон за|na poklon|на поклон|kao poklon|као поклон|novi kupon|нови купон|ponuda osiguranja|понуда осигурања|bonus ponuda|бонус понуда
ru: выиграйте|получите|предложение|акция|розыгрыш|бесплатно|скидка|бонус|поздравляем|одобрен кредит|одобрена|кредит до|кешбэк до|оформите|успейте|подарок для|podarok dlya|podarok dlia|в подарок|v podarok|дарим|darim|получите подарок|poluchite podarok|новый купон|novyy kupon|novyi kupon|предложение страховки|predlozhenie strahovki|predlozhenie strakhovki|бонусное предложение|bonusnoe predlozhenie
uk: вигравайте|отримайте|пропозиція|акція|безкоштовно|знижка|бонус|вітаємо|кредит до|оформіть|подарунок для|podarunok dlya|у подарунок|u podarunok|даруємо|daruyemo|отримайте подарунок|otrymayte podarunok|новий купон|novyy kupon|пропозиція страхування|propozytsiya strakhuvannya|бонусна пропозиція|bonusna propozytsiya
tr: kazan|kazanin|firsat|kampanya|cekilis|indirim|tebrikler|kazandiniz|faizsiz|onayli kredi|basvur|fırsat|kazanın|çekiliş|başvur|başvurun|hemen başvur|hemen başvurun|varan|faizle|faiz oranıyla|size özel|yeni kupon|sigorta teklifi|bonus teklifi
az: qazan|kampaniya|hediyye|endirim|pulsuz|bonus|tebrik|uduş|qazanın|faizsiz|arayışsız|sərfəli|təklif|müraciət edin|kredit alın|yuxarı alış-verişə|yeni kupon|sığorta təklifi|bonus təklifi
ar: اربح|اغتنم|عرض|هديه|سحب علي|جائزه|مجانا|بدون فوائد|خصم يصل|خصم حتي|مبروك|ربحت|تهانينا|قدم الان|تمويل يصل|احصل علي|فرصه|عروض|شارك|خصومات|تخفيض|تخفيضات|لا تفوت|تمتع|احصلوا|استفيدوا|استفد|استفيدي|بادر|بادروا|اشترك في|هتكسب|اكسب|عرض قرض|عرض تمويل|قسيمة جديدة|عرض تأمين|عرض مكافأة
fa: برنده|جايزه|تخفيف|هديه|رايگان|جشنواره|قرعه كشي|تبريك|پیشنهاد|وام فوری|بدون ضامن|تا سقف|ثبت نام کنید|پیشنهاد وام|کوپن جدید|پیشنهاد بیمه|پیشنهاد پاداش
he: זכה|זכית|מבצע|הטבה|הנחה|חינם|הגרלה|ברכות|הלוואה עד|הנחות|קופון|הלוואה של עד|זכאי|זכאית|בלעדי|הירשמו|מתנה ממנו|קבלו מתנה|מתנת הצטרפות|במתנה|מתנה לחג|פרסומת|תקנון|למצטרפים|מצטרפים עכשיו|להסרה|רשימת התפוצה|רשימת תפוצה|הצעת הלוואה|הלוואה מאושרת מראש|קופון חדש|הצעת ביטוח|הצעת בונוס
hi: जीतें|ऑफर|इनाम|मुफ्त|छूट|बोनस|बधाई|लोन पाएं|पाएँ|जल्दी करें|तक का लोन|तुरंत लोन|लूट|जीतिए|paayein|jeetein|ऋण प्रस्ताव|लोन ऑफर|ऋण ऑफर|नया वाउचर|बीमा प्रस्ताव|बोनस ऑफर
bn: জিতুন|অফার|পুরস্কার|ফ্রি|ছাড়|বোনাস|অভিনন্দন|লোন নিন|ঋণ নিন|পর্যন্ত ঋণ|ঋণের প্রস্তাব|লোন অফার|নতুন ভাউচার|বীমার প্রস্তাব|বোনাস অফার
th: ลุ้น|โปร|ฟรี|ส่วนลด|รับเลย|ยินดีด้วย|สมัครเลย|พิเศษ|ดอกเบี้ยเริ่มต้น|ดอกเบี้ยพิเศษ|ดอกเบี้ยต่ำ|อัตราดอกเบี้ย|ดอกเบี้ยเพียง|ดอกเบี้ย 0%|ดอกเบี้ยถูก|รับส่วนลด|รับเครดิตเงินคืน|เครดิตเงินคืน 10%|เงินคืนสูงสุด|ลดสูงสุด|ผ่อน 0%|วงเงินสูงสุด|กู้ง่าย|กู้ได้|คลิกเลย|สมัครวันนี้|แลกรับ|ลุ้นรับ|รับฟรี|ข้อเสนอ|เงื่อนไขเป็นไปตาม|ข้อเสนอสินเชื่อ|คูปองใหม่|ข้อเสนอประกัน|ข้อเสนอโบนัส
vi: trung thuong|uu dai|khuyen mai|qua tang|mien phi|giam gia|chuc mung|co hoi|hoan den|vay den|tang ngay|hoàn tới|hoàn tiền đến|hoàn tiền tới|giảm đến|giảm tới|giảm ngay|ưu đãi đến|nhận ngay|tặng bạn|voucher|mã giảm giá|đăng ký ngay|mở thẻ ngay|lãi suất chỉ từ|lãi suất ưu đãi|vay nhanh|hạn mức đến|quay số|rút thăm|điều kiện áp dụng|khi chi tiêu|khi thanh toán|tặng ngay|săn sale|săn ưu đãi|phiếu mua hàng mới|ưu đãi bảo hiểm|ưu đãi thưởng
id: menangkan|promo|hadiah|gratis|diskon|bonus|selamat anda|undian|pinjaman hingga|cashback hingga|klaim|dapatkan|cashback s/d|cashback sampai|dapatkan cashback|syarat dan ketentuan|s&k|kesempatan|potongan harga|ajukan sekarang|ajukan|bunga mulai|bunga ringan|bunga rendah|kode promo|gratis ongkir|harga spesial|penawaran|buruan|menang|berhadiah|limit hingga|daftar sekarang|diskon hingga|raih|nikmati promo|voucher baru|penawaran asuransi|penawaran bonus|penawaran perlindungan
ms: menangi|promosi|hadiah|diskaun|bonus|tahniah|cabutan|dapatkan|pinjaman|pulangan tunai sehingga|rebat sehingga|terma dan syarat|t&c|tertakluk|tebus|layak|cabutan bertuah|peluang|pinjaman sehingga|serendah|potongan harga|kod promo|menang|hadiah percuma|diskaun sehingga|dapatkan rebat|mohon sekarang|baucar baharu|tawaran insurans|tawaran bonus|tawaran takaful
fil: manalo|promo|regalo|libre|diskwento|bonus|pagbati|i-claim|makakuha|kumuha ng|mag-loan na|umutang|promo code|voucher|manalo ng|premyo|raffle|sumali|mag-register|mag-avail|bawas-presyo|tipid|ka na sa loan|aprubado ka na|libreng|alok na pautang|bagong voucher|alok na insurance|alok na bonus
zh-Hans: 赢取|优惠|礼品|抽奖|免费|折扣|恭喜|立即申请|可享|领取红包|免费领|贷款额度|额度高达|满减|退订|参与活动|参加活动|优惠券|低息贷款|贷款优惠|立即领取|点击领取|免息券|满减券|抢购|秒杀|推荐好友|赚取|高额返现|限时抢|秒批|额度已批|可提现额度|即享|推广期|活动期|须登记|先登记|送你|最高返|贷款邀约|新的优惠券|保险推荐|奖励活动
zh-Hant: 贏取|優惠|禮品|抽獎|免費|折扣|恭喜|立即申請|可享|免費領|迎新|回贈高達|參與活動|參加活動|優惠券|申請貸款|低息貸款|貸款優惠|貸款額度|即批貸款|最高可貸|可借|信貸額度|推薦朋友|點擊領取|立即領取|折價券|加碼回饋|滿額|登錄送|刷滿|簽滿|即享|可獲|推廣期|須先登記|先登記|登記即|高達|優惠期|即賞|送你|貸款邀約|新的優惠券|保險推薦|獎勵活動
ja: キャンペーン|プレゼント|抽選|無料|割引|当選|おめでとう|お得|限定|最大|今なら|もれなく|貯まる|キャンペーン中|還元中|抽選で|プレゼント中|融資のご案内|ご融資可能|増額可能|今すぐ申込|今すぐお申し込み|以上のご利用で|エントリーで|エントリー必須|ローンのご案内|新しいクーポン|クーポンのお知らせ|保険のご案内|ボーナス特典|特典のご案内
ko: 이벤트|혜택|경품|무료|할인|당첨|축하|대출한도|최대|수신거부|광고|받아가세요|받으세요|지금 신청|신청하세요|최저금리|대출 가능|한도조회|추첨|증정|캐시백 이벤트|선착순|사은품|최대 한도|이상 결제 시|이상 이용 시|응모|대출 안내|대출 상품 안내|새 쿠폰|보험 안내|보너스 혜택
sw: shinda|ofa|zawadi|bure|punguzo|bonasi|hongera|mkopo hadi|jishindie|kopa|kopa hadi|kopa sasa|umeshinda|bahati nasibu|jisajili|ofa ya|ofa maalum|pata mkopo|promosheni|jipatie|punguzo la|zawadi ya|bila dhamana|upate|upokee zawadi|nunua sasa|vocha mpya|ofa ya bima|ofa ya bonasi
am: ያሸንፉ|ሽልማት|ነፃ|ቅናሽ|እንኳን ደስ|ይፈልጋሉ|ያገኛሉ|እንኳን ደስ አለዎት|ሎተሪ|አሸንፈዋል|ዕድለኛ|ይወዳደሩ|በነጻ|ሲገበያዩ|ብድር ይፈልጋሉ|ቅናሽ ያግኙ|enkuan des alewot|ashenfewal|አዲስ ቫውቸር|የመድን ቅናሽ|የጉርሻ ቅናሽ
so: guulayso|abaalmarin|bilaash|qiimo dhimis|hambalyo|ku guulaysatay|waxaad ku guulaysatay|ka hel|dammaanad la'aan|iibso|dhimis|bakhtiyaanasiib|loteri|ma u baahan tahay|codso hadda|kasbo
ka: მოიგეთ|აქცია|უფასო|ფასდაკლება|ბონუსი|გილოცავთ|fasdakleba|aqcia|aktsia|moiget|sachuqari|sachukari|გააფორმეთ|gaaformet|დამტკიცებულია სესხი|damtkicebulia sesxi|damtkitsebulia seskhi|თქვენთვის დამტკიცებულია|tqventvis damtkicebulia|tkventvis damtkitsebulia|ახალი ვაუჩერი|axali vaucheri|akhali vaucheri|დაზღვევის შეთავაზება|dazgvevis shetavazeba|dazghvevis shetavazeba|ბონუსის შეთავაზება|bonusis shetavazeba
hy: շահեք|ակցիա|զեղչ|բոնուս|շնորհավորում|առցանց վարկ|նոր վաուչեր|ապահովագրության առաջարկ|բոնուսային առաջարկ
gu: ઓફર|છૂટ|કેશબેક મેળવો|લોન
pa: ਪੇਸ਼ਕਸ਼|ਛੋਟ|ਲੋਨ
kn: ಆಫರ್|ರಿಯಾಯಿತಿ|ಸಾಲ
ml: ഓഫർ|കിഴിവ്|വായ്പ
te: ఆఫర్|తగ్గింపు|రుణం
ckb: داشکاندن|ئۆفەر
`),
  dueOrStatement: lines(`
be: пратэрмінаваны плацёж|мінімальны плацёж|напамін пра аплату|напамін пра плацёж
af: uitstaande saldo|uitstaande|betaalbaar|betaalbaar voor|kredietkaartstaat|verskuldig|is verskuldig|vervaldatum|betaaldatum|betaal voor|minimum bedrag
am: ድረስ ይክፈሉ|ይክፈሉ|ዕዳ|መከፈል ያለበት|የመጨረሻ ቀን|ያልተከፈለ|ዝቅተኛ ክፍያ|እባክዎ ይክፈሉ|ቢል|ቢልዎ|የክፍያ ደረሰኝ|ደረሰኝዎ|ያለፈበት ክፍያ|ጊዜው ያለፈበት|አነስተኛ ክፍያ|መግለጫዎ ተዘጋጅቷል|ሂሳብዎ ተዘጋጅቷል|የክፍያ ማስታወሻ|የክፍያ አስታዋሽ
mg: tokony haloa|haloa alohan'ny|alohan'ny|fetra farany|releve karatra|relevé karatra|tokony aloa|mbola tsy voaloa|aloavy alohan'ny|faktiora|faktioranao
rw: yishyure bitarenze|ishyura bitarenze|ishyura mbere ya|bitarenze tariki|bitarenze itariki|agomba kwishyurwa|urasabwa kwishyura|fagitire|inyemezabuguzi
so: bixi ka hor|lagaa rabaa|lagaaga baahan yahay|ugu yaraan bixi|fadlan bixi|waqtigii bixinta|biil|biilka|biilkaaga|biilasha|biilkii
my: ပေးချေရမည့်|ပေးချေရန်|ပေးဆောင်ရန်|ပေးဆောင်ရမည့်|ကျန်ငွေ ပေးချေရန်|နောက်ဆုံးထား|နောက်ဆုံးရက်|အနည်းဆုံးပေးချေ|သတ်မှတ်ရက်|ရက်လွန်|မပေးချေရသေး|ဘေလ်ကျသင့်ငွေ|ငွေစာရင်းရှင်းတမ်း|ရှင်းတမ်း|မတိုင်မီ
km: ត្រូវបង់|ត្រូវបង់មុន|សូមបង់ប្រាក់មុន|ទឹកប្រាក់ត្រូវបង់|បង់អប្បបរមា|អប្បបរមា|ហួសកំណត់|ថ្ងៃផុតកំណត់|មិនទាន់បង់|វិក្កយបត្រថ្មី|ត្រូវទូទាត់|មុនថ្ងៃទី|ជំពាក់
lo: ຕ້ອງຊຳລະ|ກະລຸນາຊຳລະກ່ອນ|ກຳນົດຊຳລະ|ຍອດທີ່ຕ້ອງຊຳລະ|ຊຳລະຂັ້ນຕ່ຳ|ຂັ້ນຕ່ຳ|ໃບແຈ້ງຍອດ|ຄົບກຳນົດ|ເກີນກຳນົດ|ຄ້າງຊຳລະ|ຍັງບໍ່ໄດ້ຊຳລະ|ໃບແຈ້ງໜີ້|ຊຳລະກ່ອນວັນທີ
tet: tenke selu|tenki selu|estratu|estratu kartaun|mínimu|selu molok|data limite|prazu|seidauk selu|total atu selu|valór atu selu|dívida ne'ebé tenke selu|molok loron|fatura foun|selu to'o
si: නව බිල්පත|ගෙවන්න|අවසන් දිනය|අවම ගෙවීම|අවම ගෙවීම්|මුළු හිඟ මුදල|මුළු හිඟ|ප්‍රමාද වූ ගෙවීම|හිඟ මුදල|ප්‍රකාශය සූදානම්|බිල්පත සූදානම්|ගෙවීම් සිහිකැඳවීම
ta: பில் தயார்|புதிய பில்|செலுத்தவும்|கடைசி நாள்|குறைந்தபட்ச தொகை|மொத்த நிலுவை|குறைந்தபட்சம் செலுத்த|நிலுவைத் தொகை|குறைந்தபட்ச கட்டணம்|அறிக்கை தயார்|கட்டண நினைவூட்டல்
ne: तिर्नुहोस्|बिल तयार|नयाँ बिल|म्याद|बुझाउनुपर्ने|न्यूनतम भुक्तानी|कुल बक्यौता|विवरण तयार|भुक्तानी बाँकी|स्टेटमेन्ट तयार छ|बिल तयार छ|बक्यौता|भुक्तानी सम्झना
mr: देय|भरावे|बिल तयार|शेवटची तारीख|मुदत|किमान देय|एकूण देय|एकूण थकबाकी|विवरणपत्र|थकीत रक्कम|स्टेटमेंट तयार आहे|बिल तयार आहे
ur: بل جاری|نیا بل|جمع کروائیں|ادا کریں|کم از کم ادائیگی|واجب الادا رقم|واجب الادا|اسٹیٹمنٹ تیار ہے|بل تیار ہے|تاخیر شدہ ادائیگی|ادائیگی کی یاددہانی
hy: անհրաժեշտ է մարել|քաղվածք|քաղվածքը|նվազագույն վճար|պարտք|վճարման ժամկետ|ժամկետանց վճարում|ժամկետանց|քաղվածքը պատրաստ է|հաշիվը պատրաստ է|վճարման հիշեցում
ka: გადასახდელია|gadasaxdelia|gadasakhdelia|გადასახდელი|gadasaxdeli|gadasakhdeli|ამონაწერი|amonaweri|amonatseri|ამონაწერი მზადაა|amonaweri mzadaa|amonatseri mzadaa|დავალიანება|davalianeba|მინიმალური გადასახდელი|minimaluri gadasaxdeli|minimaluri gadasakhdeli|ვადაგადაცილებული გადახდა|vadagadacilebuli gadaxda|vadagadatsilebuli gadakhda|ვადაგადაცილებული|vadagadacilebuli|vadagadatsilebuli|მინიმალური გადასახადი|minimaluri gadasaxadi|minimaluri gadasakhadi|მინიმალური გადახდა|minimaluri gadaxda|minimaluri gadakhda|ინვოისი მზადაა|invoisi mzadaa|გადახდის შეხსენება|gadaxdis shexseneba|gadakhdis shekhseneba
mn: төлнө үү|tulnu uu|дотор төлнө үү|dotor tulnu uu|төлөх хугацаа|tuluh hugatsaa|нэхэмжлэх|nehemjleh|хуулга|huulga|доод төлбөр|dood tulbur|дараагийн төлөлт|daraagiin tulult|төлбөрийн сануулга|tulburiin sanuulga
tg: пардохт намоед|пардохт кунед|бояд пардохт кунед|муҳлати пардохт|мухлати пардохт|ҳадди ақали пардохт|хадди акали пардохт
tk: bergiňiz|töläň|çenli töläň|tölemeli|töleg möhleti|iň az töleg
uz: qarzingiz|қарзингиз|to'lang|tolang|тўланг|to'lash kerak|tolash kerak|тўлаш керак|to'lov muddati|tolov muddati|тўлов муддати|minimal to'lov|minimal tolov|минимал тўлов|gacha to'lang|gacha tolang|гача тўланг|muddati o'tgan to'lov|muddati otgan tolov|муддати ўтган тўлов|muddati o'tgan|muddati otgan|муддати ўтган|eng kam to'lov|eng kam tolov|энг кам тўлов|ko'chirma tayyor|kochirma tayyor|кўчирма тайёр|to'lov eslatmasi|tolov eslatmasi|тўлов эслатмаси|to'lov haqida eslatma|tolov haqida eslatma|тўлов ҳақида эслатма
ky: төлөңүз|толонуз|чейин төлөңүз|чейин толонуз|карызыңыз|карызыныз|төлөө мөөнөтү|толоо мооноту|минималдуу төлөм|минималдуу толом|мөөнөтү өткөн төлөм|мооноту откон толом|эң аз төлөм|эн аз толом
kk: төлеңіз|толениз|төлеу керек|толеу керек|төлеу мерзімі|толеу мерзими|жаңа шот|жана шот|берешек|берешегіңіз|берешегиниз|қарызыңыз|карызыныз|ең төменгі төлем|ен томенги толем|дейін төлеңіз|дейин толениз|мерзімі өткен төлем|мерзими откен толем|мерзімі өткен|мерзими откен|минималды төлем|минималды толем|үзінді көшірме дайын|узинди коширме дайын|төлем туралы еске салу|толем туралы еске салу|төлем еске салғышы|толем еске салгышы
sq: për t'u paguar|për të paguar|afati i pagesës|afati|deri më|paguani deri|skadon|faturë e re|u lëshua fatura|pasqyra|pasqyra e llogarisë|ekstrakt|shuma minimale|pagesa minimale|borxh|borxhi|i papaguar|e papaguar|e prapambetur|kujtesë|pagesë e vonuar|pasqyra juaj është gati|fatura juaj është gati|vonesë në pagesë|kujtesë pagese|kujtesë për pagesë
mk: за наплата|za naplata|доспева|dospeva|доспевање|dospevanje|рок за плаќање|rok za plakanje|рок на плаќање|rok na plakanje|платете до|platete do|нова сметка|nova smetka|издадена е сметка|izdadena e smetka|извод|izvod|изводот|izvodot|минимален износ|minimalen iznos|минимална уплата|minimalna uplata|долг|dolg|долгувате|dolguvate|неплатено|neplateno|неплатена|neplatena|опомена|opomena|потсетник|potsetnik|износ за плаќање|iznos za plakanje|вкупно за плаќање|vkupno za plakanje|сметка за плаќање|smetka za plakanje|за плаќање до|za plakanje do|задоцнето плаќање|zadocneto plakanje|изводот е подготвен|izvodot e podgotven|потсетник за плаќање|potsetnik za plakanje
sl: za plačati|rok plačila|zapade v plačilo|zapadlost|plačajte do|plačati do|nov račun|izdan račun|izpisek|najmanjši znesek|minimalni znesek|dolg|dolgujete|neplačano|neplačan|neplačana|opomin|zapadlo|znesek za plačilo|skupaj za plačilo|račun za plačilo|za plačilo do|zapadlo plačilo|najmanjše plačilo|minimalno plačilo|izpisek je pripravljen|zamuda plačila|opomnik za plačilo
cnr: za platiti|dospijeva|dospeva|dospijeće|dospeće|rok plaćanja|rok za plaćanje|rok uplate|platite do|platiti do|novi račun|račun je izdan|račun je izdat|izvadak|izvod|izvod računa|minimalni iznos|minimalna uplata|minimalna rata|dugovanje|dug|dospjelo|dospelo|neplaćeno|neplaćen|neplaćena|opomena|podsjetnik|podsetnik|iznos za plaćanje|ukupno za plaćanje|račun za plaćanje|za plaćanje do|za platiti do|dospjelo plaćanje|dospelo plaćanje|zakašnjelo plaćanje|zakasnelo plaćanje|izvadak je spreman|izvod je spreman|podsjetnik za plaćanje|podsetnik za plaćanje
bs: za platiti|dospijeva|dospeva|dospijeće|dospeće|rok plaćanja|rok za plaćanje|rok uplate|platite do|platiti do|novi račun|račun je izdan|račun je izdat|izvadak|izvod|izvod računa|minimalni iznos|minimalna uplata|minimalna rata|dugovanje|dug|dospjelo|dospelo|neplaćeno|neplaćen|neplaćena|opomena|podsjetnik|podsetnik|iznos za plaćanje|ukupno za plaćanje|račun za plaćanje|za plaćanje do|za platiti do|dospjelo plaćanje|dospelo plaćanje|zakašnjelo plaćanje|zakasnelo plaćanje|izvadak je spreman|izvod je spreman|podsjetnik za plaćanje|podsetnik za plaćanje
en: bill of|bill for|is payable|outstanding|total bill|bill amount|amount payable|please pay|pay before|balance due|payment is due|to avoid|arrears|minimum amount|new statement|your bill|payment reminder|reminder to pay
es: vence el|fecha limite|pago minimo|total a pagar|estado de cuenta|monto a pagar|importe a pagar|su factura|tu factura|deuda|saldo vencido|cuota vence|resumen de cuenta|minimo a pagar|pagar antes|pago mensual|pago mensual de|mensualidad de|mensualidades de|pago vencido|pago atrasado|cuota vencida|cuota impaga|pago mínimo|extracto está listo|estado de cuenta está listo|recibo pendiente|recordatorio de pago
pt: vence em|vencimento|pagamento minimo|total a pagar|extrato|fatura de|fatura fechada|valor a pagar|em atraso|fatura no valor|pague ate|divida|falta pagar|faltam pagar|por pagar|em dívida|ordem de débito|tem uma ordem de débito|tem um débito direto|tem um débito directo|pagamento em atraso|fatura vencida|fatura atrasada|fatura em atraso|pagamento mínimo|fatura fechou|extrato está disponível|prestação em atraso|lembrete de pagamento
fr: a payer|a regler|date limite|montant minimum|releve|facture de|votre facture|impaye|montant du|echeance|avant le|solde du|paiement en retard|échéance impayée|impayé|paiement minimum|montant minimum dû|facture disponible|mensualité impayée|rappel de paiement
it: da pagare|scadenza|estratto conto|importo minimo|fattura|bolletta di|bolletta|insoluto|entro il|saldo dovuto|pagamento scaduto|rata scaduta|pagamento in ritardo|rata minima|estratto conto è pronto|rata non pagata|bolletta scaduta|promemoria di pagamento|promemoria pagamento
ro: de plata|scadenta|extras de cont|suma minima|factura|restanta|pana la data|total de plata|de plată|de achitat|scadent|scadență|scadența|scadentă|termen limită|factură nouă|factura a fost emisă|factură emisă|suma minimă|plata minimă|plată minimă|restant|restanță|restanțe|neachitată|achitați până|plătește până|plată restantă|rată restantă|plată întârziată|extrasul tău este gata|factura este disponibilă|reamintire de plată|memento de plată
de: fallig|faellig|zu zahlen|rechnung uber|kontoauszug|mindestbetrag|offener betrag|abrechnung|zahlbar bis|offen|Kreditkartenabrechnung|Kartenabrechnung|Monatsabrechnung|Abrechnung ist online|Abrechnung verfügbar|Abrechnung ist verfügbar|Abrechnung liegt bereit|neue Abrechnung|neue Rechnung|Rechnung liegt bereit|Rechnung ist verfügbar|Rechnung verfügbar|offene Rechnung|offener Betrag|offener Saldo|ausstehender Betrag|zu zahlen bis|bitte zahlen|bitte überweisen|bitte begleichen|fällig am|ist fällig|Zahlungserinnerung|Mahnung|Mindestbetrag|Fälligkeit|Fälligkeitsdatum|Kontoauszug|Kartenauszug|überfällig|überfällige zahlung|abrechnung ist da|rechnung ist da|abrechnung verfügbar|abrechnung steht bereit|zahlung im rückstand|zahlungsrückstand|zahlungsverzug|zahlungserinnerung
nl: te betalen|vervaldatum|rekeningoverzicht|factuur|openstaand|afschrift|minimaal te betalen|uiterlijk|staat klaar|factuur staat klaar|rekening staat klaar|openstaande|openstaand bedrag|nog te betalen|betaal voor|betaal vóór|gelieve te betalen|vervaldag|uiterste betaaldatum|betalingsherinnering|herinnering|aanmaning|uitgavenstaat|kaartoverzicht|maandoverzicht|rekeninguittreksel|minimumbedrag|betaling te laat|te late betaling|achterstallige betaling|betalingsachterstand|overzicht staat klaar|betaalherinnering
sv: att betala|forfallodag|faktura|kontoutdrag|minsta belopp|senast|förfallodag|förfallodatum|sista betaldag|förfaller den|saldo att betala|ny faktura|ny räkning|faktura tillgänglig|månadsbesked|kortfaktura|påminnelse|obetald|obetalt|lägsta belopp att betala|betalning försenad|försenad betalning|faktura är klar|fakturan är klar|minimibelopp|betalningspåminnelse
nb: a betale|forfallsdato|faktura|kontoutskrift|minimumsbelop|senest|forfall|å betale|til betaling|ubetalt|purring|påminnelse|ny faktura|ny regning|kredittkortfaktura|minstebeløp|utestående|betal innen|må betales|betaling forfalt|forfalt betaling|fakturaen din er klar|faktura er klar|fakturaen er klar|minimum å betale|forsinket betaling|betalingspåminnelse
da: at betale|forfaldsdato|faktura|kontoudtog|senest|regning|forfald|forfalder den|sidste rettidige betalingsdag|til betaling|ubetalt|rykker|påmindelse|ny regning|ny faktura|kortopgørelse|skyldigt beløb|betal senest|skal betales|minimumsbeløb|betaling forfalden|forfalden betaling|forsinket betaling|opgørelse er klar|kontoudtog er klar|regning er klar|faktura er klar|mindste beløb|betalingspåmindelse
fi: maksettava|erapaiva|lasku|tiliote|vahimmaismaksu|viimeistaan|eräpäivä|erääntyvä|maksettavaa|maksettavaksi|maksamatta|avoin lasku|uusi lasku|lasku saapunut|muistutus|maksumuistutus|korttilasku|vähimmäislyhennys|viimeistään|maksa viimeistään|maksu myöhässä|myöhässä oleva maksu|erääntynyt maksu|lasku on valmis|laskusi on valmis|laskusi on saapunut|vähimmäismaksu|minimimaksu
et: maksta|tahtaeg|arve|valjavote|tasumisele kuulub|tasuda|tasumise tähtaeg|maksetähtaeg|maksetähtpäev|tähtaeg|uus arve|arve esitatud|kontoväljavõte|väljavõte|miinimummakse|miinimumsumma|võlgnevus|võlg|tasumata|tähtaja ületanud|meeldetuletus|maksta hiljemalt|makse on hilinenud|hilinenud makse|minimaalne makse|väljavõte on valmis|arve on valmis|makse meeldetuletus|maksemeeldetuletus
lv: jamaksa|termins|rekins|izraksts|apmaksai|jāsamaksā|jāapmaksā|apmaksas termiņš|termiņš|samaksāt līdz|apmaksāt līdz|jauns rēķins|izrakstīts rēķins|konta izraksts|minimālais maksājums|minimālā summa|parāds|parāda|neapmaksāts|neapmaksāta|kavēts|atgādinājums|nokavēts maksājums|kavēts maksājums|izraksts ir gatavs|rēķins ir gatavs|maksājuma atgādinājums|atgādinājums par maksājumu
lt: moketi|terminas|saskaita uz|israsas|mokėtina|mokėtina suma|apmokėti iki|sumokėti iki|sumokėkite iki|mokėjimo terminas|nauja sąskaita|išrašyta sąskaita|sąskaitos išrašas|išrašas|minimali įmoka|minimali suma|skola|įsiskolinimas|neapmokėta|nesumokėta|vėluojama|priminimas|vėluojantis mokėjimas|pavėluotas mokėjimas|mažiausia įmoka|minimalus mokėjimas|išrašas paruoštas|sąskaita paruošta|pradelstas mokėjimas|mokėjimo priminimas|priminimas apie mokėjimą
pl: do zaplaty|termin|faktura na|wyciag|kwota do|zaleglosc|platne do|do zapłaty|termin płatności|termin zapłaty|termin spłaty|płatne do|zapłać do|kwota do zapłaty|minimalna kwota|kwota minimalna|nowa faktura|nowy rachunek|wystawiono fakturę|faktura dostępna|wyciąg|zestawienie|wyciąg dostępny|przypomnienie o płatności|zaległa|zaległość|zaległości|nieopłacona|niezapłacona|saldo zadłużenia|płatność zaległa|zaległa płatność|minimalna spłata|wyciąg jest gotowy|nowy wyciąg|przypomnienie o spłacie
cs: k uhrade|splatnost|vypis|faktura|minimalni splatka|do data|dluzite|nedoplatek|k zaplacení|splatná|splatné|datum splatnosti|uhraďte|uhraďte do|zaplaťte do|nová faktura|vystavena faktura|výpis z účtu|výpis z karty|po splatnosti|dlužná|nezaplaceno|upomínka|platba po splatnosti|minimální splátka|výpis je připraven|nový výpis|dlužná splátka|připomenutí platby|připomínka platby
sk: na uhradu|splatnost|vypis|faktura|minimalna splatka|nedoplatok|na úhradu|na zaplatenie|splatnosť|splatná|splatné|dátum splatnosti|uhraďte|uhraďte do|zaplaťte do|nová faktúra|vystavená faktúra|výpis|výpis z účtu|výpis z karty|minimálna splátka|po splatnosti|dlžná|nezaplatené|upomienka|platba po splatnosti|výpis je pripravený|nový výpis|pripomienka platby|pripomenutie platby
hu: fizetendo|hatarido|szamlakivonat|minimum fizetendo|tartozas|esedekes|szamla osszege|dijbekero|fizetendő|fizetési határidő|befizetési határidő|esedékes|esedékesség|fizesse be|fizesd be|új számla|új számlája érkezett|számlája elkészült|számlakivonat|kivonat|minimum fizetendő|minimálisan fizetendő|hátralék|tartozás|tartozása|elmaradás|lejárt|lejárt fizetés|lejárt tartozás|késedelmes fizetés|elkészült a kivonata|elkészült a számlakivonat|fizetési emlékeztető
el: πληρωτεο|οφειλη|ληξη|λογαριασμος ποσου|ελαχιστη|αντιγραφο|εξοφληση εως|ποσο πληρωμης|προς πληρωμή|πληρωτέο|πληρωτέο ποσό|λήξη|προθεσμία|εξοφλήστε έως|πληρώστε έως|εκδόθηκε λογαριασμός|νέος λογαριασμός|εκδόθηκε|αντίγραφο λογαριασμού|αντίγραφο κίνησης|ελάχιστη καταβολή|ελάχιστη πληρωμή|οφειλή|οφείλετε|ληξιπρόθεσμη|ληξιπρόθεσμο|απλήρωτος|υπενθύμιση|εκπρόθεσμη πληρωμή|εκπρόθεσμη|ληξιπρόθεσμη οφειλή|καθυστερημένη πληρωμή|ο λογαριασμός σας είναι έτοιμος|υπενθύμιση πληρωμής
bg: дължима|дължимо|падеж|извлечение|минимална|фактура|задължение|срок|дължима сума|dalzhima suma|дължите|dalzhite|dalzhimo|padezh|падежа|padezha|краен срок|kraen srok|срок за плащане|srok za plashtane|платете до|platete do|нова фактура|nova faktura|издадена фактура|izdadena faktura|издадена е фактура|izdadena e faktura|izvlechenie|извлечението|izvlechenieto|минимална вноска|minimalna vnoska|минимално плащане|minimalno plashtane|задължение към|zadalzhenie kam|неплатена|neplatena|неплатено|neplateno|просрочено|prosrocheno|просрочена|prosrochena|просрочие|prosrochie|напомняне|napomnyane|сума за плащане|suma za plashtane|общо за плащане|obshto za plashtane|за плащане до|za plashtane do|фактура за плащане|faktura za plashtane|просрочено плащане|prosrocheno plashtane|просрочена вноска|prosrochena vnoska|извлечението ви е готово|izvlechenieto vi e gotovo|извлечението е готово|izvlechenieto e gotovo|напомняне за плащане|napomnyane za plashtane
hr: za platiti|dospijece|izvod|racun za|minimalni iznos|rok placanja|dugovanje|dospijeva|dospeva|dospijeće|dospeće|rok plaćanja|rok za plaćanje|rok uplate|platite do|platiti do|novi račun|račun je izdan|račun je izdat|izvadak|izvod računa|minimalna uplata|minimalna rata|dug|dospjelo|dospelo|neplaćeno|neplaćen|neplaćena|opomena|podsjetnik|podsetnik|iznos za plaćanje|ukupno za plaćanje|račun za plaćanje|za plaćanje do|za platiti do|dospjelo plaćanje|dospelo plaćanje|zakašnjelo plaćanje|zakasnelo plaćanje|izvadak je spreman|izvod je spreman|podsjetnik za plaćanje|podsetnik za plaćanje
sr: za uplatu|dospece|izvod|racun za|minimalni iznos|rok placanja|dugovanje|за уплату|доспеће|za platiti|за платити|dospijeva|доспијева|dospeva|доспева|dospijeće|доспијеће|dospeće|rok plaćanja|рок плаћања|rok za plaćanje|рок за плаћање|rok uplate|рок уплате|platite do|платите до|platiti do|платити до|novi račun|нови рачун|račun je izdan|рачун је издан|račun je izdat|рачун је издат|izvadak|извадак|извод|izvod računa|извод рачуна|минимални износ|minimalna uplata|минимална уплата|minimalna rata|минимална рата|дуговање|dug|дуг|dospjelo|доспјело|dospelo|доспело|neplaćeno|неплаћено|neplaćen|неплаћен|neplaćena|неплаћена|opomena|опомена|podsjetnik|подсјетник|podsetnik|подсетник|iznos za plaćanje|износ за плаћање|ukupno za plaćanje|укупно за плаћање|račun za plaćanje|рачун за плаћање|za plaćanje do|за плаћање до|za platiti do|за платити до|dospjelo plaćanje|доспјело плаћање|dospelo plaćanje|доспело плаћање|zakašnjelo plaćanje|закашњело плаћање|zakasnelo plaćanje|закаснело плаћање|izvadak je spreman|извадак је спреман|izvod je spreman|извод је спреман|podsjetnik za plaćanje|подсјетник за плаћање|podsetnik za plaćanje|подсетник за плаћање
ru: к оплате|задолженность|минимальный платеж|выписка|оплатите до|счет на сумму|срок оплаты|внесите|k oplate|zadolzhennost|начислен налог|начислены налоги|начислен штраф|начислен платеж|начислена пеня|начислены пени|сумма к оплате|summa k oplate|итого к оплате|itogo k oplate|новый счет|novyy schet|novyi schet|вам выставлен счет|vam vystavlen schet|выставлен счет|vystavlen schet|выставили счет|vystavili schet|счет выставлен|schet vystavlen|счет за услуги выставлен|schet za uslugi vystavlen|нужно внести|nuzhno vnesti|пора оплатить|pora oplatit|пора внести|pora vnesti|не оплачен|ne oplachen|не оплачена|ne oplachena|не оплачено|ne oplacheno|просрочка|prosrochka|просрочена|prosrochena|просроченная задолженность|prosrochennaya zadolzhennost|prosrochennaia zadolzhennost|долг|dolg|сформирована выписка|sformirovana vypiska|выписка готова|vypiska gotova|минимальный взнос|minimalnyy vznos|minimalnyi vznos|необходимо внести|neobhodimo vnesti|neobkhodimo vnesti|для погашения задолженности|dlya pogasheniya zadolzhennosti|dlia pogasheniia zadolzhennosti|сумма для погашения|summa dlya pogasheniya|summa dlia pogasheniia|следует внести|sleduet vnesti|внесите не позднее|vnesite ne pozdnee|внести не позднее|vnesti ne pozdnee|к внесению|k vneseniyu|k vneseniiu|внести до|vnesti do|просроченный платёж|prosrochennyy platezh|prosrochennyi platezh|просрочен платёж|prosrochen platezh|минимальный платёж|minimalnyy platezh|minimalnyi platezh|счёт готов|schet gotov|напоминание об оплате|napominanie ob oplate|напоминание о платеже|napominanie o platezhe
uk: до сплати|заборгованість|мінімальний платіж|виписка|рахунок на|термін сплати|сплатіть до|сума до сплати|suma do splaty|разом до сплати|razom do splaty|новий рахунок|novyy rakhunok|виставлено рахунок|vystavleno rakhunok|рахунок виставлено|rakhunok vystavleno|вам виставлено рахунок|vam vystavleno rakhunok|потрібно внести|potribno vnesty|не сплачено|ne splacheno|не оплачено|ne oplacheno|прострочено|prostrocheno|прострочена заборгованість|prostrochena zaborhovanist|борг|borh|сформовано виписку|sformovano vypysku|виписка готова|vypyska hotova|мінімальний внесок|minimalnyy vnesok|прострочений платіж|prostrochenyy platizh|minimalnyy platizh|рахунок готовий|rakhunok hotovyy|нагадування про оплату|nahaduvannya pro oplatu|нагадування про платіж|nahaduvannya pro platizh
tr: son odeme tarihi|asgari|ekstre|borcunuz|toplam borc|fatura tutari|odenecek tutar|faturaniz|donem borcu|ödeme günü geldi|son ödeme günü|ödeme zamanı geldi|ödeme vakti geldi|son ödeme tarihi|son ödeme|son gün|dönem borcu|asgari ödeme|asgari tutar|ekstreniz kesildi|ekstren kesildi|hesap özeti|ödenecek tutar|borcunuz bulunmaktadır|borcunuz vardır|ödemeniz gecikti|gecikmiş|gecikmede|faturan geldi|faturanız geldi|fatura tutarı|fatura kesildi|faturanız kesildi|yeni fatura|ödemeyi unutma|ödemeyi unutmayın|vadesi geldi|vadesi doldu|vadesi geçti|faturanız çıktı|faturan çıktı|ekstreniz çıktı|ekstren çıktı|gecikmiş ödeme|geciken ödeme|ekstreniz hazır|faturanız hazır|gecikmiş borç|ödeme hatırlatması|ödeme hatırlatma
az: borc|odenilmelidir|son tarix|minimal odenis|cixaris|borcunuz|ödəniş tarixi|son ödəniş tarixi|minimum ödəniş|ödəyin|ödəməlisiniz|gecikmiş|ödəniləcək məbləğ|gecikmiş ödəniş|gecikən ödəniş|minimal ödəniş|çıxarışınız hazırdır|hesab-faktura hazırdır|ödəniş xatırlatması
ar: المبلغ المستحق|مستحق|مستحقه|الحد الادني|كشف حساب|فاتوره|تاريخ الاستحقاق|يرجي السداد|واجب الدفع|متاخر|متاخرات|فاتورتكم|فاتورتك|فاتوره جديده|فاتورتك جاهزه|فاتورتكم جاهزه|اخر اجل للخلاص|اخر اجل للدفع|اجل الدفع|صدرت فاتورتك|صدرت فاتورتكم|الحد الادني للسداد|يرجي الدفع قبل|الرجاء الدفع قبل|كحد ادنى|كحد أدنى|كحد ادني|كحد أدني|دفعة متأخرة|قسط متأخر|مبلغ متأخر|الحد الأدنى للسداد|الحد الأدنى للدفع|كشف حسابك جاهز|كشف الحساب جاهز|فاتورتك جاهزة|متأخرات|تذكير بالدفع|تذكير بالسداد|تذكير بموعد السداد
fa: بدهي|سررسيد|صورتحساب|حداقل پرداخت|مهلت پرداخت|قبض شما|مهلت|قبض جدید|بل جدید|باید پرداخت|پرداخت کنید|بپردازید|تادیه کنید|موعد پرداخت|آخرین مهلت|sarresid|پرداخت معوق|قسط معوق|صورتحساب شما آماده است|صورتحساب آماده است|یادآوری پرداخت
he: לתשלום|מועד אחרון|דף חשבון|חוב|יתרת חוב|פירוט חיובים|לתשלום עד|מועד תשלום|סך חיובים|יתרה לתשלום|חשבונית חדשה|החשבון שלך מוכן|חשבון חדש|תשלום באיחור|תשלום שלא שולם|פיגור בתשלום|תשלום מינימלי|סכום מינימלי לתשלום|הדוח שלך מוכן|דוח חיובים מוכן|החשבונית מוכנה|דף החשבון מוכן|תזכורת תשלום|תזכורת לתשלום
hi: देय|बकाया|न्यूनतम|बिल|अंतिम तिथि|विवरण|बिल तैयार|भुगतान की अंतिम तिथि|जमा करने की अंतिम|नया बिल|बिल बन गया|bill generate|due date|न्यूनतम देय|कुल देय|कुल बकाया|भुगतान बकाया|बकाया भुगतान|बकाया राशि|न्यूनतम देय राशि|न्यूनतम भुगतान|स्टेटमेंट तैयार है|बिल तैयार है|भुगतान अनुस्मारक|भुगतान रिमाइंडर
bn: বকেয়া|বিল|সর্বনিম্ন পরিশোধ|শেষ তারিখ|বিবরণী|পরিশোধ করুন|বিল তৈরি|নতুন বিল|শেষ সময়|পরিশোধের শেষ তারিখ|মোট বকেয়া|সর্বনিম্ন দেয়|ন্যূনতম বকেয়া|স্টেটমেন্ট|বকেয়া পেমেন্ট|সর্বনিম্ন পেমেন্ট|স্টেটমেন্ট প্রস্তুত|বিল প্রস্তুত|পেমেন্ট রিমাইন্ডার|পেমেন্টের রিমাইন্ডার
th: ยอดชำระ|ครบกำหนด|ใบแจ้ง|ยอดค้าง|ชำระภายใน|ค่างวดที่ต้องชำระ|ยอดเรียกเก็บ|ยอดค้างชำระ|ยอดที่เรียกเก็บ|ค้างชำระ|ยังไม่ได้ชำระ|เกินกำหนด|ครบกำหนดชำระ|วันครบกำหนด|ชำระขั้นต่ำ|ยอดชำระขั้นต่ำ|ใบแจ้งยอด|ใบแจ้งหนี้|ใบแจ้งค่าไฟ|กรุณาชำระภายใน|ต้องชำระ|โปรดชำระภายใน|รอบบิล|เกินกำหนดชำระ|ใบแจ้งยอดพร้อม|ใบแจ้งหนี้พร้อม|เตือนชำระเงิน|แจ้งเตือนชำระเงิน|เตือนการชำระเงิน
vi: han thanh toan|du no|sao ke|toi thieu|tien no|can thanh toan|hoa don|den han|đến hạn thanh toán|hạn chót|hạn trả|ngày đến hạn|dư nợ sao kê|dư nợ thẻ|kỳ sao kê|số tiền tối thiểu|thanh toán tối thiểu|cần trả|phải trả|cần nộp|chưa thanh toán|hóa đơn mới|thông báo cước|thông báo nợ|nợ quá hạn|số tiền cần thanh toán|hạn nộp|thanh toán quá hạn|quá hạn thanh toán|sao kê của bạn đã sẵn sàng|sao kê đã sẵn sàng|nhắc thanh toán|nhắc nhở thanh toán
id: jatuh tempo|tagihan|minimum pembayaran|total tagihan|tunggakan|bayar sebelum|lembar tagihan|batas akhir|segera bayar|belum dibayar|belum lunas|belum terbayar|harus dibayar|yang harus dibayar|tagihan kartu kredit|tagihan anda sebesar|tagihan bulan ini|tagihanmu sebesar|menunggak|bayar sebelum tanggal|paling lambat|telah terbit|sudah terbit|tagihan baru|tenggat|jatuh tempo pada|wajib bayar|kewajiban pembayaran|min. bayar|minimal pembayaran|lewat jatuh tempo|pembayaran jatuh tempo|pembayaran terlambat|pembayaran minimum|tagihan anda sudah terbit|tagihan sudah terbit|pengingat pembayaran
ms: tarikh akhir|bil anda|bayaran minimum|tertunggak|penyata|baki tertunggak|perlu dibayar|sila bayar|sila jelaskan|bayar sebelum|jelaskan sebelum|sebelum tarikh|tunggakan|jumlah perlu dibayar|jumlah tertunggak|bil terkini|belum dibayar|belum dijelaskan|bil bulan ini|penyata kad|penyata akaun|tarikh akhir bayaran|perlu dijelaskan|jumlah minimum|bayaran tertunggak|bayaran lewat|penyata anda sudah sedia|penyata sudah sedia|bil anda sudah sedia|peringatan bayaran|peringatan pembayaran
fil: babayaran|takdang|due sa|due date|bayaran bago|hindi pa bayad|minimum na bayad|kabuuang dapat bayaran|dapat bayaran|statement|soa|bill mo para sa|bill mo ngayong|overdue|lampas na sa due|ang due|babayaran bago|huling araw ng bayad|bayaran na bago|lampas na sa due date|handa na ang statement|handa na ang bill|paalala sa bayad|paalala sa pagbabayad
zh-Hans: 账单|应还|最低还款|还款日|到期还款|欠费|待还|应还款额|还款提醒|最后还款日|缴费通知|待缴|应缴|本期账单|电子账单|账单已出|账单已生成|本期应还|最低应还|到期应还|缴费截止|逾期提醒|已逾期|逾期|最低还款额|付款提醒|缴费提醒
zh-Hant: 帳單|應繳|最低應繳|繳款截止|到期|欠款|結欠|賬單|繳款通知|帳單已出|電子帳單|本期應繳|應繳總額|繳費期限|到期日|月結單已備妥|最低還款額|繳費通知|待繳|逾期通知|已逾期|逾期|最低應繳金額|付款提醒|繳費提醒|繳款提醒|還款提醒
ja: ご請求|請求額|お支払い期限|支払期日|ご利用明細|請求金額|請求確定|確定金額|確定額|金額確定|額確定|額が確定|分が確定|明細が確定|利用確定金額|利用確定額|ご利用確定金額|ご利用確定額|お支払い日|お引き落とし予定|お支払期限|支払期限|納付期限|納期限|ご請求額|ご請求金額|次回お支払い金額|請求書が届きました|ご利用明細書|お支払金額のお知らせ|最低お支払い額|お支払い期限超過|お支払期限超過|延滞|最低お支払額|ご利用明細ができました|明細が確定しました|お支払いのリマインダー|お支払いリマインダー|お支払期日のお知らせ
ko: 청구금액|카드값|카드 값|결제금액이 확정|결제금액 확정|이용대금이 확정|이용대금 확정|이용금액이 확정|이용금액 확정|명세서|결제일|미납|연체|청구서|납부기한|납기일|결제예정|출금예정|결제 예정|납부할 금액|고지서|청구 금액|최소결제금액|이번 달 결제|카드대금 안내|납부 안내|납부금액|납부 금액|납부액|연체 안내|연체 중|연체 금액|최소 결제 금액|명세서가 발행|명세서 발행|청구서가 발행|청구서 도착
sw: deni|unadaiwa|lipa kabla|ankara|bili|tarehe ya mwisho|unatakiwa kulipa|tafadhali lipa kabla|lipa kabla ya|tarehe ya mwisho ya malipo|kiasi unachodaiwa|kiasi cha chini cha malipo|ankara yako ya|malipo yamechelewa|malipo yaliyochelewa|malipo ya chini|taarifa yako iko tayari|bili yako iko tayari|kikumbusho cha malipo|kikumbusho cha kulipa
gu: બાકી ચૂકવણી|છેલ્લી તારીખ|બિલ બાકી
pa: ਬਕਾਇਆ ਰਕਮ|ਆਖਰੀ ਮਿਤੀ
kn: ಪಾವತಿಸಬೇಕಾದ|ಕೊನೆಯ ದಿನಾಂಕ|ಬಾಕಿ ಮೊತ್ತ
ml: അടയ്‌ക്കേണ്ട|അവസാന തീയതി|കുടിശ്ശിക
te: చెల్లించవలసిన|చివరి తేదీ|బకాయి
is: eindaga|gjalddaga|gjalddagi|eindagi|ógreidd|ógreitt|ógreiddur|til greiðslu|áminning|ný krafa|nýr reikningur|kortareikningur|yfirlit|reikningsyfirlit|kortayfirlit|lágmarksgreiðsla|greiðist fyrir|á eindaga|er á eindaga|greiðsla gjaldfallin|gjaldfallin|yfirlitið þitt er tilbúið|reikningurinn er tilbúinn|vanskil|greiðsluáminning|áminning um greiðslu
`),
  balance: lines(`
af: nuwe saldo|huidige saldo|oorblywende saldo|jou saldo|balans|rekeningsaldo|saldo is nou
mr: नवीन शिल्लक|shillak
tg: бақия|бакия|бақияи ҳисоб|бакияи хисоб
en: bal|new bal|balance|a/c bal|clear bal|ledger bal|remaining|closing bal|you now have|now have
es: saldo|saldo actual|nuevo saldo|disponible|te queda|te quedan|le queda
pt: saldo|saldo atual|novo saldo|saldo apos|restam
fr: solde|nouveau solde|solde restant|il vous reste
it: saldo|disponibilita|nuovo saldo|saldo contabile|residuo
ro: sold|sold disponibil|sold curent|sold nou|soldul contului|sold cont|sold scăzut|sold redus
de: kontostand|saldo|neuer saldo|guthaben|restguthaben
nl: saldo|nieuw saldo|tegoed|resterend
sv: saldo|disponibelt|kvar pa
nb: saldo|disponibelt|gjenstar
da: saldo|disponibelt|restbelob
fi: saldo|kaytettavissa|jaljella
et: jaak|saldo|kontojaak|konto jääk|uus jääk|jääk kontol
lv: atlikums|bilance|konta atlikums|jaunais atlikums|atlikums kontā
lt: likutis|likuciai|balansas|sąskaitos likutis|likutis sąskaitoje|naujas likutis
pl: saldo|stan konta|zostalo|pozostalo|saldo po operacji|saldo po transakcji|stan środków|na koncie zostało|zostało ci|saldo rachunku|pozostało|nowe saldo|bieżące saldo
cs: zustatek|zbyva|zustatek na uctu|zůstatek na účtu|nový zůstatek|aktuální zůstatek|stav účtu|zbývá vám|vlastní prostředky|vlastních prostředků
sk: zostatok|zostava|disponibilny zostatok|nový zostatok|aktuálny zostatok|stav účtu|zostáva vám|vlastné prostriedky|vlastných prostriedkov
sl: stanje|razpolozljivo|saldo|novo stanje|stanje na računu|stanje računa|preostalo
hr: stanje|raspolozivo|saldo|preostalo|novo stanje|stanje računa|stanje na računu|preostaje
bs: stanje|raspolozivo|saldo|novo stanje|stanje računa|stanje na računu|preostalo|preostaje
cnr: stanje|raspolozivo|saldo|novo stanje|stanje računa|stanje na računu|preostalo|preostaje
sr: stanje|raspolozivo|saldo|стање|расположиво|novo stanje|ново стање|stanje računa|стање рачуна|stanje na računu|стање на рачуну|preostalo|преостало|preostaje|преостаје
mk: состојба|салдо|расположливо|sostojba|saldo|ново салдо|novo saldo|состојба на сметка|sostojba na smetka|преостанато|preostanato|салдото|saldoto
bg: салдо|наличност|разполагаема|баланс|nalichnost|saldo|razpolagaema|ново салдо|novo saldo|текущо салдо|tekushto saldo|остатък|ostatak|салдо по сметка|saldo po smetka
sq: gjendja|balanca|bilanci|teprica|gjendja e llogarisë|balanca e re|gjendja e re|gjendja e llogarise
el: υπολοιπο|διαθεσιμο|νεο υπολοιπο|υπ.|νέο υπόλοιπο|τρέχον υπόλοιπο|λογιστικό υπόλοιπο|υπόλοιπο λογαριασμού
hu: egyenleg|uj egyenleg|elerheto|rendelkezesre allo|új egyenleg|aktuális egyenleg|számlaegyenleg|számlaegyenlege|egyenleged
ru: баланс|остаток|доступно|осталось|дост.|дост|balans|ostatok|dostupno|dost.|ost.|в запасе|bal|остаток на счете|ostatok na schete|остаток на карте|ostatok na karte|остаток средств|ostatok sredstv|баланс карты|balans karty|баланс счета|balans scheta|новый баланс|novyy balans|novyi balans|ваш баланс|vash balans|текущий баланс|tekuschiy balans|tekushchii balans|баланс составляет|balans sostavlyaet|balans sostavliaet
uk: баланс|залишок|доступно|зал.|bal|zalyshok|залишок на рахунку|zalyshok na rakhunku|залишок на картці|zalyshok na karttsi|новий баланс|novyy balans|баланс картки|balans kartky|баланс рахунку|balans rakhunku|залишок коштів|zalyshok koshtiv
kk: қалдық|баланс|қолжетімді|калдык|қалдығы|калдыгы|шоттағы қалдық|шоттагы калдык|ағымдағы теңгерім|агымдагы тенгерим|теңгерім|тенгерим|теңгерім төмен|тенгерим томен|ағымдағы қалдық|агымдагы калдык
ky: калдык|баланс|калдыгы
uz: qoldiq|balans|қолдиқ|баланс|ostatok|dostupno|yangi balans|янги баланс|qolgan qarz|қолган қарз|qolgan mablag'|qolgan mablag|қолган маблағ
az: qaliq|balans|mobil qaliq|qalıq|qalıq məbləğ|cari balans|yeni balans|qalan məbləğ|qalan borc|balansınız
tk: galyndy|balans|galan
tr: bakiye|kalan bakiye|bakiyeniz|kullanilabilir bakiye|guncel bakiye|bakiyen|yeni bakiye|yeni bakiyen|yeni bakiyeniz|güncel bakiye|güncel bakiyeniz|güncel tutar|son bakiye|kullanılabilir bakiye|kalan tutar|kalan anapara|kalan borç|hesap bakiyesi
mn: үлдэгдэл|uldegdel|uldegdl|боломжит|дансны үлдэгдэл|dansny uldegdel|боломжит үлдэгдэл|bolomjit uldegdel
ar: رصيد|الرصيد|رصيدك|المتبقي|الرصيد المتاح|رصيدكم|الرصيد الحالي
fa: مانده|موجودي|باقی مانده|باقیمانده|موجودی حساب|مانده حساب|mande|mandeh|mojoudi|mojodi
ur: بقایا|بیلنس|موجودہ بیلنس
he: יתרה|יתרתך|היתרה|יתרה נוכחית|יתרה חדשה|יתרת החשבון
hi: शेष|बैलेंस|उपलब्ध शेष|शेष राशि|बाकी|बचा शेष|baki|bacha balance
bn: ব্যালেন্স|স্থিতি|অবশিষ্ট
ta: இருப்பு|மீதி|மீதம்|iruppu
si: ශේෂය|ඉතිරි|ශේෂ
th: คงเหลือ|ยอดคงเหลือ|เหลือ|ยอดเงินคงเหลือ|เงินคงเหลือ|ยอดเงินในบัญชี|ยอดบัญชี|เงินในบัญชี|ยอดล่าสุด|ยอดหนี้คงเหลือ|ยอดคงค้าง|เงินต้นคงเหลือ
lo: ຍອດເຫຼືອ|ເຫຼືອ|ຍອດເງິນ|ຍອດເງິນຄົງເຫຼືອ|ຍອດຄົງເຫຼືອ|ຄົງເຫຼືອ|ເງິນຄົງເຫຼືອ|ຍອດເງິນເຫຼືອ|ຍອດເງິນໃນບັນຊີ|ຍອດເຫລືອ|ຍອດຄົງເຫລືອ|ຄົງເຫລືອ|ເຫລືອ
km: សមតុល្យ|នៅសល់|សមតុល្យនៅសល់|សមតុល្យថ្មី|សមតុល្យគណនី|សមតុល្យបច្ចុប្បន្ន|ទឹកប្រាក់នៅសល់|សមតុល្យចុងក្រោយ
my: လက်ကျန်|လက်ကျန်ငွေ|စာရင်းလက်ကျန်|လက်ရှိလက်ကျန်|ကျန်ငွေ|လက်ကျန်ငွေစာရင်း|ကျန်ရှိငွေ
vi: so du|sdc|sd:|so du hien tai|sdkd|số dư hiện tại|số dư mới|số dư cuối|số dư tài khoản|số dư tk|số dư ví|dư tk|sdc tk|số dư còn lại|còn lại|sd cuối|sd hiện tại|sd mới|dư nợ còn lại|nợ còn lại
id: saldo|sisa saldo|saldo akhir|saldo anda|saldo kamu|saldomu|saldo sekarang|saldo saat ini|saldo rekening|saldo terkini|sisa saldomu|sld|saldo akhir anda|saldo terakhir|sisa saldo anda|sisa tagihan|sisa hutang|sisa utang|sisa pinjaman|sisa cicilan
ms: baki|baki semasa|baki akaun|baki tersedia|baki terkini|baki anda|baki akhir|baki terakhir|baki baharu|baki baru|baki dompet|baki e-dompet|baki hutang|baki pinjaman|baki tertunggak|baki pembiayaan
fil: balanse|natitirang|balance|natitirang balance|bagong balanse|bagong balance|balanse mo|balance mo|kasalukuyang balanse|bal|avail bal|kabuuang balanse|natitira|natitirang utang|natitirang bayarin
zh-Hans: 余额|可用余额|账户余额|剩余
zh-Hant: 餘額|結餘|可用餘額|剩餘
ja: 残高|口座残高|ご利用可能残高|お預り残高|お預かり残高|取引後残高|お取引後残高|ご利用後残高|利用後残高|差引残高|支払後残高
ko: 잔액|잔고|남은 금액|거래후잔액|거래 후 잔액|출금후잔액|현재잔액|현재 잔액|계좌잔액|남은 잔액|잔여금액|통장 잔액
sw: salio|salio lako|baki|salio jipya|salio lako jipya|salio lako ni|salio lako la m-pesa|salio la akaunti|salio la sasa|salio lililobaki|baki yako|deni lililobaki|deni linalobaki|deni lililosalia|mkopo uliobaki|kiasi kilichobaki
am: ቀሪ|ቀሪ ሂሳብ|ሂሳብዎ|ቀሪ ሂሳብዎ|ያለዎት ሂሳብ|ቀሪ ዕዳ|ቀሪ ብድር|የአሁኑ ቀሪ ሂሳብ|አሁን ያለዎት|ቀሪ ገንዘብ|ቀሪ ሂሳብዎ ብር|አሁን ያለዎት ሂሳብ|ቀሪ ባላንስ|ባላንስ|keri hisab|keri hisabwo|kerihisab
so: haraaga|hadhaaga|baaqiga|haraagaagu|haraaga xisaabtaada|haraagaaga cusub|haraaga cusub|haraaga hadda|haraagaagii|hadhaagaagu|hadhaagaaga|inta hartay|inta kuu hartay|lacagta kuu hartay|lacagta hartay
rw: asigaye|usigaranye|amafaranga asigaye|asigaye kuri konti|mwasigaranye|musigaranye|hasigaye|amafaranga usigaranye|amafaranga usigaranye kuri konti|umubare usigaye|balansi|usigaranye kuri konti
mg: solde|sisa|vola sisa|sisa vola|ny ambiny|sisa tavela|mbola misy|solde vaovao|sisa aminao|ny sisa|ny volanao sisa
ka: ნაშთი|ბალანსი|დარჩენილი|nashti|balansi|დარჩენილი თანხა|darchenili tanxa|darchenili tankha|ხელმისაწვდომი ნაშთი|xelmisawvdomi nashti|khelmisatsvdomi nashti|დარჩენილი გადასახადი|darchenili gadasaxadi|darchenili gadasakhadi|დარჩენილი მიმდინარე გადასახადი|darchenili mimdinare gadasaxadi|darchenili mimdinare gadasakhadi|დარჩენილი დავალიანება|darchenili davalianeba|დარჩენილი სესხი|darchenili sesxi|darchenili seskhi|თანხა ანგარიშზე|tanxa angarishze|tankha angarishze
hy: մնացորդ|հաշվեկշիռ|հաշվի մնացորդ
tet: saldu|saldu foun|saldu atuál|saldu atual|ita-nia saldu|saldu ikus|saldu hela|saldu konta
eu: saldoa|saldo erabilgarria
gu: બેલેન્સ|બાકી રકમ
pa: ਬੈਲੇਂਸ|ਬਕਾਇਆ
kn: ಬ್ಯಾಲೆನ್ಸ್|ಶಿಲ್ಕು
ml: ബാലൻസ്|ബാക്കി
te: బ్యాలెన్స్|నిల్వ
ckb: باڵانس|ماوەی هەژمار|باڵانسی ماوە
`),
  card: lines(`
sl: kartična|kartično|kartični|kartičnega
bs: kartična|kartično|kartične|kartični
mk: картична|karticna|картично|karticno|картичен|karticen
be: картцы|картай|карткай|картку|картка|карткі
uz: karta orqali|карта орқали|kartangiz orqali|картангиз орқали|karta bilan|карта билан
ky: карта менен|картаңыз менен|картаныз менен
kk: картамен|картаңызбен|картанызбен|карта арқылы|карта аркылы
az: kartla|kartınızla|kartınız ilə|kart ilə
hy: քարտային
ka: საბარათე|sabarate
et: kaarditehing
af: kredietkaart|debietkaart|tjekkaart|visa-kaart|jou kaart|kaart nr|kaartnommer|kaart wat eindig|jou visa-kaart|jou kredietkaart|jou debietkaart|bankkaart|kaarttransaksie
am: ካርድዎ|በካርድ|የካርድ ቁጥር|የባንክ ካርድ|ክሬዲት ካርድ|ዴቢት ካርድ|ቪዛ ካርድ|ካርድ ቁጥር|የካርድ|ካርዱ
mg: karatrao|karatra visa|karatrao visa|karatra mastercard|karatrao mastercard|karatra laharana|karatra banky
rw: ikarita ya|ikarita yawe ya|ikarita yawe ya visa|ikarita ya banki|ikarita yanyu
so: kaarkaaga visa|kaarkaaga mastercard|kaarka bangiga|kaarkaaga bangiga|kaadhka|kaadhkaaga|kaarka deynta
sw: kadi ya|kadi namba|kadi ya benki|kadi ya mkopo|kadi yako ya|kadi yako ya mkopo|kadi ya nmb
my: သင့်ကတ်|သင့်ကဒ်|ကတ်နံပါတ်|ကဒ်နံပါတ်|ခရက်ဒစ်ကတ်|ဒက်ဘစ်ကတ်|ခရက်ဒစ်ကဒ်|ဒက်ဘစ်ကဒ်
km: កាតរបស់អ្នក|កាតរបស់លោកអ្នក|លេខកាត|កាតលេខ
lo: ບັດຂອງທ່ານ|ບັດທ່ານ|ເລກບັດ|ເລກທີບັດ|ບັດເລກທີ
tet: kartaun ita-nian|ita-nia kartaun|kartaun débitu|kartaun kréditu|kartaun debitu|kartaun kreditu|kartaun númeru
fil: card mo|iyong card|card na nagtatapos|credit card|debit card|card ending
si: ණය කාඩ්පත|ණය කාඩ්පත්|හර කාඩ්පත|කාඩ්පතෙන්
ta: கார்டில்|கார்டு மூலம்|டெபிட் கார்டில்|கிரெடிட் கார்டில்|அட்டையில்
ne: कार्ड नं.|कार्ड नं|कार्डमा|कार्डबाट|fonepay qr
mr: कार्ड क्र.|कार्ड क्र|क्रेडिट कार्डावर|रुपे कार्ड
en: credit card|debit card|charge card|prepaid card|credit cards|virtual card|pay later|paylater|postpaid card|apple pay|google pay|samsung pay|garmin pay|huawei pay|cr crd|cr card|crcard|dr crd|dr card|crdt card|credit crd|cr crd no
es: tarjeta de credito|tarjeta de debito|tarjeta credito|tarjeta debito|tarj. cred|tarj. deb
pt: cartao de credito|cartao de debito|cartao credito|cartao debito
fr: carte de credit|carte de debit|carte bancaire|carte bleue|carte de débit|carte débit|carte bancaire de débit
it: carta di credito|carta di debito
ro: card de credit|card de debit|cardul de credit|cardul de debit
de: kreditkarte|debitkarte|visa debit|debit mastercard|Kartentransaktion|Kartenbuchung|Kartenverfügung|Kartenumsatz|Kreditkartenumsatz|Kreditkartentransaktion|Kreditkartenbuchung
nl: creditcard|debitcard|betaalpas
sv: kreditkort|bankkort|betalkort|betalkort|debetkort|korttransaktion
nb: kredittkort|bankkort|debetkort|korttransaksjon
da: kreditkort|dankort|betalingskort|debetkort|korttransaktion
fi: luottokortti|pankkikortti|debit-kortti|credit-kortti|maksukortti
is: kreditkort|debetkort|kreditkorti|debetkorti|kortafærsla
pl: karta kredytowa|karty kredytowej|karta kredytowa|karta debetowa|karty debetowej|karte kredytowa|kartowa|kartowe|kartowy
cs: kreditni karta|kreditni kartou|kreditni karty|debetni karta|debetni kartou|debetni karty|platebni karta|platebni kartou|platebni karty|kartová|kartový|kartové|karetní
sk: kreditna karta|kreditnou kartou|kreditnej karty|debetna karta|debetnou kartou|debetnej karty|platobna karta|platobnou kartou|platobnej karty|kartová|kartový|kartové
hu: hitelkartya|bankkartya|betetkartya|hitelkartyas|kártyaművelet
hr: kreditna kartica|debitna kartica|kreditne kartice|debitne kartice|kreditnom karticom|debitnom karticom|kartična|kartično|kartične|kartični|kartičnog
sr: kreditna kartica|debitna kartica|platna kartica|kreditne kartice|debitne kartice|кредитна картица|дебитна картица|платна картица|картична|картично|картични|картичне
bg: кредитна карта|дебитна карта|kreditna karta|debitna karta|картова|kartova|картово|kartovo|картов|kartov
el: πιστωτικη καρτα|χρεωστικη καρτα|πιστωτικης καρτας|χρεωστικης καρτας|πιστωτικη|πιστωτικης
ru: кредитная карта|кредитной карты|кредитной картой|кредитную карту|кредитной карте|дебетовая карта|дебетовой карты|дебетовой картой|дебетовой карте|кредитка|карточная|kartochnaya|kartochnaia|карточный|kartochnyy|kartochnyi|карточное|kartochnoe|карточной|kartochnoy|kartochnoi|карточную|kartochnuyu|kartochnuiu
uk: кредитна картка|кредитної картки|кредитною карткою|кредитну картку|дебетова картка|дебетової картки|картка|картки|карткою|картку|карткова|kartkova|картковий|kartkovyy|карткове|kartkove|карткової|kartkovoyi|карткову|kartkovu
tr: kredi karti|banka karti|kredi kartiniz|kredi kartinizdan|kredi kartinizla|banka kartinizla|bonus kartınızdan|bonus kartınızla|bonus kartınız|bonus kartın|bonus kartından|bonus kartınla|bonus •|bonus *|kartın|kartından|kartınla|kartı ile|bankkart'ından|bankkart'ınızla|sanal kartınız|sanal kartın|banka kartın|banka kartından|kredi kartın|kredi kartından|kartla|kartınızla|kart ile
id: kartu kredit|kartu debit|kartu debet|kartu|nomor kartu|no kartu|kartu anda|kartu kamu|kartumu|kartu utama|kartu tambahan|kartu atm
ms: kad kredit|kad debit|kad|no kad|no. kad|nombor kad|kad anda|kad bank|kad atm|kad prabayar
vi: the tin dung|the ghi no|the td|the|thẻ của bạn|thẻ của quý khách|số thẻ|thẻ đuôi|thẻ có đuôi|thẻ visa|thẻ mastercard|thẻ jcb|thẻ napas|thẻ ngân hàng|thẻ atm|thẻ số|trên thẻ của bạn|trên thẻ của quý khách|trên thẻ
th: บัตรเครดิต|บัตรเดบิต|บัตร|บัตรของคุณ|บัตรของท่าน|หมายเลขบัตร|บัตรหมายเลข|บัตรกดเงินสด|บัตรลงท้าย
zh-Hans: 信用卡|借记卡|储蓄卡|贷记卡|银行卡|卡片
zh-Hant: 信用卡|金融卡|簽帳卡|扣賬卡|簽賬卡|提款卡|卡尾|貸記卡|銀行卡|八達通卡|卡片
ja: クレジットカード|デビットカード|カード|デビット|vデビット|jデビット|プリペイドカード|カード末尾|カード下4桁|クレジット
ko: 신용카드|체크카드|카드|체크카드로|신용카드로|카드로|하나카드|국민카드|삼성카드|현대카드|롯데카드|우리카드|비씨카드|농협카드
ar: بطاقه ائتمان|بطاقه الائتمان|بطاقتك الائتمانيه|البطاقه الائتمانيه|بطاقه ائتمانيه|بطاقه الخصم|بطاقه صراف|بطاقه مدي|بطاقه الصراف|البطاقه البنكيه|بطاقتكم البنكيه|بطاقه بنكيه|البطاقه عدد|بطاقه كي نت|الفيزا|بطاقه الدفع|بطاقتك البنكيه|بطاقتكم رقم|كارت|الكارت|كارتك|كارتكم
fa: كارت اعتباري|كارت
he: כרטיס אשראי|כרטיס חיוב|כרטיס|כרטיסך|כרטיסכם|כרטיס המסתיים
hi: क्रेडिट कार्ड|डेबिट कार्ड|कार्ड|रुपे कार्ड|रुपे क्रेडिट कार्ड|वीज़ा कार्ड|वीज़ा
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
af: verwysingsnommer|verw nr|transaksie-id|kwitansie|kwitansie nr|verw.
am: የግብይት መለያ|ማጣቀሻ|ማጣቀሻ ቁጥር|ደረሰኝ ቁጥር|የክፍያ ቁጥር
mg: laharana famantarana|laharan'ny fifanakalozana|laharan-kevitra|référence|laharan'ny tapakila
rw: nimero y'ubwishyu|inyemezabwishyu|inyemezabwishyu no|nomero y'igikorwa|nimero ya transaction
so: tixraaca|lambarka tixraaca|rasiidka|lambarka rasiidka|lambarka macaamilka|xigasho
sw: kumb na|kumbukumbu namba|kumbukumbu na|nambari ya muamala|namba ya muamala|msimbo wa muamala|risiti|risiti namba|stakabadhi|kumb no
my: လုပ်ငန်းစဉ်အမှတ်|ကိုးကားအမှတ်|မှတ်ချက်|ref|အကြောင်းအရာ|လုပ်ငန်းအမှတ်|ငွေလဲနှုန်း|အော်ဒါနံပါတ်|ပြေစာအမှတ်|မှတ်ချက်:
km: លេខយោងប្រតិបត្តិការ|កំណត់សម្គាល់|សម្គាល់|ពិពណ៌នា|លេខសម្គាល់|លេខកូដប្រតិបត្តិការ|អត្រាប្តូរប្រាក់|លេខបញ្ជាទិញ
lo: ເລກອ້າງອີງ|ໝາຍເຫດ|ເນື້ອໃນ|ລາຍລະອຽດ|ເລກທີອ້າງອີງ|ລະຫັດລາຍການ|ເລກທີລາຍການ|ອັດຕາແລກປ່ຽນ
tet: referénsia|referensia|númeru referénsia|deskrisaun|nota|mensajen|númeru transasaun|id transasaun|kódigu transasaun
fil: ref no|ref no.|reference|reference no|numero ng transaksyon|mensahe|note|transaction id|trace no|order no|remarks
si: යොමු අංකය|රිසිට් අංකය
ta: ரசீது எண்|குறிப்பு
bn: রেফ|রসিদ নং|চালান নং|ট্রানজেকশন নং|লেনদেন নং|slip no
ne: सन्दर्भ|रसिद नं.|रसिद नं|चलानी नं.
mr: संदर्भ|यूपीआय संदर्भ|पावती क्र.|पावती क्र
hi: संदर्भ|रेफ|रेफरेंस|संदर्भ संख्या|रसीद सं.|ref no
hy: նպատակ
ka: დანიშნულება|danishnuleba|ტრანზაქციის ნომერი|tranzaqciis nomeri|tranzaktsiis nomeri|აბონენტი|abonenti
mn: утга|utga|гүйлгээний утга|guilgeenii utga|лавлах дугаар|lavlah dugaar
tg: таъинот
tk: maksady
ky: максаты
kk: мақсаты|максаты|операция нөмірі|операция номири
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
tr: islem kodu|referans kodu|provizyon kodu|kur|doviz kuru|kuru|açıklama|dekont no
ar: سعر الصرف|سعر صرف|سعر التحويل
fa: نرخ ارز|نرخ
he: שער|שער המרה
th: อัตราแลกเปลี่ยน|เลขอ้างอิง|หมายเลขอ้างอิง|รหัสรายการ|หมายเหตุ|บันทึกช่วยจำ|เลขคำสั่งซื้อ|รายละเอียด|เลขที่สัญญา|หมายเลขคำสั่งซื้อ|รหัสลูกค้า
vi: ty gia|nội dung|nội dung ck|mã đơn|mã đơn hàng|số tham chiếu|mã gd|lời nhắn|ghi chú|mã khách hàng|mã kh|số hóa đơn|mã chuẩn chi|mã giao dịch|diễn giải
id: kode transaksi|kode referensi|kode bank|kode unik|kurs|nilai tukar|no ref|noref|nomor referensi|keterangan|catatan|id transaksi|no resi|nomor transaksi|trace|stan|no urut|deskripsi|pesan|id pelanggan|idpel|kode booking|no pesanan
ms: kadar tukaran|kadar pertukaran|no rujukan|no. rujukan|nombor rujukan|id transaksi|catatan|keterangan|butiran|perkara|kod transaksi|resit|no resit|no. resit
zh-Hans: 汇率|交易流水号|业务编号|支付单号|转账单号|授权码
zh-Hant: 匯率|參考號碼|授權碼|交易編號|流水號|銀行參考編號|收據編號
ja: 為替レート|換算レート|レート|照会番号|お問い合わせ番号|注文番号|整理番号|取引id|決済id
ko: 환율|적용환율|접수번호|고유번호|이체번호|관리번호
`),
  merchantBefore: lines(`
it: all|dall|nell
af: handelaar|winkel|gekoop by|by|betaal by|aankoop by|transaksie by
am: ነጋዴ|የነጋዴ ስም|ሱቅ|ላይ|ድርጅት|ከ|lay
mg: mpivarotra|tao amin'ny|tamin'ny|any amin'ny|tany amin'ny|tamin'i|toerana
rw: umucuruzi|kwa|iduka|mu iduka|muri
so: ganacsiga|ganacsade|iibiyaha|dukaanka|lagu isticmaalay|goobta
my: ဆိုင်အမည်|နေရာ|ကုန်သည်
km: ហាង|ឈ្មោះហាង|នៅហាង|អាជីវករ|ទីកន្លែង|ទីតាំង|នៅឯ
lo: ຮ້ານຄ້າ|ຢູ່|ຮ້ານ|ຊື່ຮ້ານ|ສະຖານທີ່|ຢູ່ຮ້ານ|ທີ່ຮ້ານ
tet: iha loja|loja|merkadu|komersiante|iha
fil: tindahan|merchant|store|sa may
th: ร้านค้า|ที่ร้าน|ชื่อร้าน|ร้านค้าชื่อ|สถานที่
vi: đvcnt|đơn vị chấp nhận thẻ|cửa hàng|điểm bán|merchant|người bán|địa điểm|đơn vị
ms: peniaga|pedagang|kedai|nama peniaga|merchant|lokasi|tempat|nama kedai|penjual
id: pada merchant|di merchant|di toko|merchant|toko|nama merchant|nama toko|lokasi|tempat|pedagang|penjual
ta: வணிகர்|கடை
bn: মার্চেন্ট|দোকান
ne: पसल|व्यापारी
mr: दुकान|मर्चंट
hi: दुकान|मर्चेंट|व्यापारी
ur: مرچنٹ|دکان
fa: فروشنده|نام پذیرنده|پذیرنده
he: בית עסק|בית העסק|שם בית העסק|שם העסק|בתחנת
ar: اسم التاجر|اسم المتجر|لدي متجر|لدي محل|عند محل
hy: վաճառակետ|խանութ
ka: ობიექტი|obieqti|obiekti|მაღაზია|magazia|maghazia|სავაჭრო ობიექტი|savachro obieqti|savachro obiekti
mn: худалдаачин|hudaldaachin|дэлгүүр|delguur
tg: фурӯшанда|фурушанда|мағоза|магоза|нуқтаи савдо|нуктаи савдо
tk: söwda nokady|satyjy|dükan
uz: joyi|жойи|do'kon|dokon|дўкон|savdo nuqtasi|савдо нуқтаси|sotuvchi|сотувчи
ky: соода түйүнү|соода туйуну|сатуучу|дүкөн|дукон
kk: сауда нүктесі|сауда нуктеси|сатушы|дүкен|дукен
tr: işyeri|işyerinden|işyerinde|üye işyeri|mağaza|mağazasında|mağazasından|firmasından
sq: tregtari|tregtar|dyqani|dyqan|vendi|pika e shitjes
bg: търговец|targovets|търговски обект|targovski obekt|обект|obekt|магазин|magazin|място|myasto
mk: трговец|trgovec|продажно место|prodazno mesto|место|mesto|локација|lokacija|продавница|prodavnica
cnr: trgovac|prodajno mjesto|prodajno mesto|mjesto|mesto|lokacija|prodavnica|trgovina
sr: trgovac|трговац|prodajno mjesto|продајно мјесто|prodajno mesto|продајно место|mjesto|мјесто|mesto|место|lokacija|локација|prodavnica|продавница|trgovina|трговина
bs: trgovac|prodajno mjesto|prodajno mesto|mjesto|mesto|lokacija|prodavnica|trgovina
hr: trgovac|prodajno mjesto|prodajno mesto|mjesto|mesto|lokacija|prodavnica|trgovina
ro: comerciant|comerciantul|magazin|locație
sk: obchod|obchodník|miesto|prevádzka|u obchodníka
cs: obchod|obchodník|místo|provozovna|u obchodníka|v obchodě
en: at|in|merchant|via|with|on
de: bei|an|handler
sv: hos|pa
nb: hos|pa|i
da: hos|i
is: hja
fi: kohteessa|yritykselle|kauppiaalle
et: kaupmees|kohas|poes|juures|kauplus|müüja|koht|pood|müügikoht
hu: helye|kereskedo|kereskedő|elfogadóhely|elfogadó|üzlet|bolt|helyszín
sl: na|trgovec|prodajno mesto|lokacija|trgovina|kraj
pl: w|we|u|miejsce|sklep|punkt|sprzedawca|akceptant|w sklepie
ru: в|место|магазин|торговая точка|torgovaya tochka|torgovaia tochka|торговец|torgovec|torgovets|продавец|prodavec|prodavets|точка продаж|tochka prodazh|азс|azs|тсп|tsp|мерчант|merchant
uk: в|у|торговець|torhovets|торгова точка|torhova tochka|місце|mistse|азс|azs|точка продажу|tochka prodazhu|адреса|adresa
ko: 가맹점|가맹점명|상호명|상호|사용처명|결제처|이용가맹점|사용가맹점|구매처|매장|상점|판매자
ja: 加盟店|利用先|ご利用先|で|店舗名|店名|利用店舗|利用店|支払先|加盟店名|収納機関|ご利用店舗|ご利用場所|ご利用加盟店|にて|お支払先|ご利用店名|利用店名
zh-Hant: 喺|於|商店名稱|商戶名稱|特店名稱|商家名稱|特店|特約商店|消費店家|店家|消費地點|交易地點|收費單位|收款單位
lt: pas|prekybininkas|pardavėjas|vieta|parduotuvė|prekybos vieta
si: හිදී|වෙළෙන්දා|වෙළඳසැල
sw: katika|huko|dukani|mfanyabiashara|muuzaji|duka la|kwenye duka la|katika duka la|dukani kwa|kwenye
be: у|на
lv: izmantota|tirgotājs|vieta|veikals|tirdzniecības vieta
az: ticarət nöqtəsi|obyekt|satıcı|mağaza
zh-Hans: 商户名称|商户名|交易商户|商家名称|商家|收款商家|特约商户|交易地点|消费地点|商户|收费单位|收款单位|收费机构|缴费单位
gl: en|na|no
mt: għand|lil|fi
el: σε|έμπορος|κατάστημα|επιχείρηση|τοποθεσία|στο κατάστημα
`),
};

/** Words the sheets list that would misread ordinary text. */
exports.remove = {
  ru: { topup: ['автоплатеж', 'автоплатёж'] },
  ko: { purchase: ['일시불'] },
  el: { cardPayment: ['πληρωμή σας'] },
  en: { debitDone: ['your payment of', 'payment of', 'purchase', 'withdraw', 'transaction of', 'transaction with', 'dr', 'was completed', 'was processed', 'has been processed', 'processed on', 'is successful'], failed: ['blocked', 'over limit', 'was not', "wasn't", 'not been'], promo: ['p.a.', 'avail'], available: ['funds'], purchase: ['till', 'toll', 'charge'],
    request: ['approve payment', 'authorise payment', 'authorize payment'], dueOrStatement: ['reminder', 'closing balance'], bill: ['token', 'prepaid', 'giro'], topup: ['load', 'prepaid'],
    transfer: ['sent', 'fast', 'transferred', 'send money'], loan: ['pay in 3', 'pay in 4'], cardPayment: ['payment received', 'to your credit card', 'autopay', 'auto pay', 'payment on your card'], pending: ['blocked'], otp: ['approve', 'valid for', 'code', 'anyone', 'secret', 'verification', 'expires', 'confirm this', 'to approve', 'to confirm', 'to verify', 'to authorise'],
    card: ['ending', 'ending in', 'ending with'] },
  es: { promo: ['ganaste'], cashback: ['reintegro'], cash: ['reintegro'], card: ['terminacion', 'terminada en', 'terminado en', 'term', 'term.'], otp: ['codigo'] },
  pt: { card: ['final'], otp: ['codigo'] },
  is: { cashback: ['bonus'], promo: ['bonus'] },
  fr: { cardPayment: ['votre paiement de', 'votre paiement', 'encours carte'], purchase: ['marchand'], cash: ['versement'], balance: ['reste'], card: ['se terminant par'], otp: ['code', 'valable'] },
  it: { otp: ['codice'], creditDone: ['ricaricato', 'ricaricata'] },
  tr: { card: ['ile biten'], otp: ['gecerli'], promo: ['ucretsiz', 'hediye', 'hemen', 'bonus'], creditDone: ['ödemeniz alınmıştır', 'havale gönderilmiştir', 'havale gonderilmistir'] },
  kk: { creditDone: ['алдыңыз', 'толықтырылды'] },
  da: { salary: ['su'] },
  de: { debitDone: ['du hast'] },
  ar: { creditDone: ['تم قيد'] },
  he: { refund: ['זיכוי'], future: ['ירד מחשבונך'], failed: ['הוחזר', 'הוחזרה'] },
  fa: { failed: ['برگشت داده شد'] },
  ur: { fee: ['کٹوتی'], creditDone: ['وصول', 'منتقل كر ديے گئے', 'منتقل کر دیے گئے'] },
  lt: { dueOrStatement: ['iki'] },
  lv: { promo: ['dāvana', 'davana'] },
  id: { otp: ['kode', 'berlaku'], debitDone: ['BERHASIL'] },
  ms: { debitDone: ['berjaya'], cardPayment: ['bayaran kad'] },
  my: { creditDone: ['ငွေဖြည့်ပြီးပါပြီ'] },
  th: { fromPerson: ['รับโอนจาก'] },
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
exports.written = Object.fromEntries(`AL: L L. lekësh lekëve lekeve
TM: manady manadyň manadyny manatlyk manatlyga manada
AZ: manatı manatın manatlıq manatlıg manata
AM: դրամը դրամի դրամով dram
MN: төгрөгийн төгрөгийг төгрөгөөр төгрөгний togrog tugrik
MK: МКД денар денара denar denara
RS: dinara dinar dinari динара динар динари Din Din.
BA: maraka marka marke марака марка
HR: eura euro
ME: euro еура
SI: evrov evra evre evri euro
SK: eura euro eurá eurách
PL: złotych złote złoty zlotych zlote zloty
CZ: korun koruny koruna korunu
UA: гривні гривня гривню гривен гривны hryven hryvnias
RU: p p. r r. рубль рубля
BY: p p. r рублей рубль рубля руб.бел.
MD: лея лей. leu
LV: euro eur Eur
LT: euro eurai eurus eur
EE: euro
KZ: tenge тнг тг. теңгені теңгеге теңгенің теңгелік
KG: сома сомов сомду сомго сомдук сомдун
UZ: so'm. so´m so\`m soum сумов so'mga so'mni so'mlik soʻmga so‘mga сўмга сўмни сўмлик
TJ: сомон сомона сомониро сомонии сомонирро
TR: lira lirası lirayı liralık liranız TL'yi TL'lik TL'lık
GE: ლარის ლარით ლარს ლარიდან ლარამდე
CH: Franken francs franchi Fr SFr
LI: Franken Fr
SE: krona Kr KR kr.
NO: krone Kr KR
DK: krone Kr. KR
IS: króna krónum Kr. KR
PE: S/ s/
BO: BS BS. bs bs.
VE: BS BS. bs bs.
HN: LPS
PY: GS GS.
HT: gourde GDES
CW: gulden florin guilders guilder
AW: florin florins Florin
CN: 块 元整
HK: 元 圓 蚊
TW: 圓 塊 元整
MO: 元 圓 蚊
JP: 圓 yen
TH: baht บาท.
LA: kip
KH: riels
MM: ကျပ်ငွေ Ks.
VN: vnđ vnd VNĐ.
ID: rupiah
MY: ringgit RM.
PH: pesos Php.
IN: rupees rupee रूपये रुपए रू रू. రూపాయలు ரூபாய் രൂപ രൂ രൂ. ರೂ ರೂ. ರೂಪಾಯಿ રૂ રૂ. રૂપિયા ਰੁਪਏ ਰੁ. ଟଙ୍କା
BD: taka টাকার টাকায়
LK: රුපියල් ரூபா ரூ ரூ. rupees
NP: रुपैयाँ रुपैयां रू रू. rupees
PK: rupee روپیہ روپیے روپئے
AF: افغاني Afs.
KE: shillings shilingi KSHS KSHS. ksh ksh. kshs
TZ: shilingi shillings Sh Sh. Shs Shs. TSHS TSHS. Tsh. Tshs.
UG: shillings SHS shs USHS Ushs Shs.
RW: amafaranga francs FRw frw
BI: amafaranga francs
NG: naira
GH: cedis cedi Ghs GHs ghs
ZA: rand rands
ZM: kwacha
MW: kwacha MK.
MZ: meticais metical MTs Mts MT.
AO: kwanzas kwanza AKz kz Kzs KZs
MG: ariary Ar. AR
MU: rupees
SC: rupees
ET: birr የብር ለብር በብር ከብር ብርን
SO: doolar
MA: dirhams dirham DHs dhs درهما دراهم
DZ: dinars dinar DA. دنانير دينارا
TN: dinars dinar DT. دنانير دينارا
LY: دنانير دينارا
AE: دإ درهما دراهم dirhams dirham
SA: رس ر_س ريالا ريالات riyals riyal
KW: دك دنانير دينارا dinars dinar KD.
BH: دب دنانير دينارا dinars dinar BD.
QA: رق ريالا ريالات riyals riyal QR.
OM: رع ريالا ريالات riyals rials
JO: دنانير دينارا dinars dinar JDs JD.
IQ: دنانير دينارا dinars dinar
YE: ريالا ريالات riyals
EG: جم جنيها جنيهات جنية الجنيه pounds LE.
SD: جنيها جنيهات pounds
SY: ليرات
LB: ليرات
IR: ریالی تومن toman tomans rials rial
IL: shekels shekel שקל_חדש שקלים_חדשים`.split('\n').map((row) => { const [code, words] = row.split(': '); return [code, words.split(' ').map((word) => word.replace(/_/g, ' '))]; }));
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
