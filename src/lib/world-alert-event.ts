/**
 * Turns one worldwide reading (world-alert-reader.ts) into the event every
 * other step of the app already judges: the shop, the day, the card's last
 * digits, and the money, each with its place in the text.
 */
import { isBrandName } from '@/lib/brand-categories';
import type { ConfirmedLayoutMatch, LayoutView } from '@/lib/confirmed-layout';
import { financeName } from '@/lib/finance-app-identity';
import { namesAPerson } from '@/lib/person-name';
import { tradesOf } from '@/lib/trade-words';
import { daysIn, monthsNamed, THAI_DAY, thaiMonth, withoutDays } from '@/lib/world-days';
import { asciiDigits, foldText } from '@/lib/world-fold';
import { AMOUNT_LABEL, AN_ACCOUNTS_NAME, CONFIRMATION, isSmallTalk, LEFT_BEHIND, namesTwoCards, NO_BANK_CARD, plainWordIn, PURSE_USED, readWorldAlert, SHOP_KIND, WHO_WRITES, type WorldFamily, type WorldMark, type WorldReadContext, type WorldReading, type WorldStatus } from '@/lib/world-alert-reader';
import { WORLD_COUNTRIES } from '@/lib/world-alert-data.generated';
import { asksWhetherYou, notsIn, storiesOf, tapsToApprove, titleUndoes, sentenceAround } from '@/lib/world-alert-doubt';
import { isSharedSign, type WorldFigure } from '@/lib/world-money';
import { cardSort, landsOn, worldOwnDigits, YOURS } from '@/lib/world-own-digits';
import { missingUniversalField, type UniversalBankEvent, type UniversalField, type UniversalMoney, type UniversalMoneyObservation, type UniversalMoneyRole } from '@/lib/universal-types';

/* ── who was paid ───────────────────────────────────────────────────────── */

/** "Merchant: X", "At: X", "لدى: X", "加盟店：X": the field that names the shop. */
const SHOP_FIELD = /(?<!\p{L})(?:gde|где|де|kde|where|wo|où|d[óo]nde|onde|dove|hvor|var|kus|kur|hol|unde|di\s?mana|comer[çc]|merchant(?: name)?|merch|receiver(?: name)?|sender(?: name)?|service|مفوتر|الجهة|الجهه|الخدمة|مكان السحب|الصراف|موقع|البائع|مرسل|المرسل|مستفيد|shop|store|payee|beneficiary|vendor|biller|at|التاجر|اسم التاجر|المتجر|المستفيد|لدى|магазин|торговая точка|torgovaya tochka|получатель|comercio|establecimiento|estabelecimento|loja|commer[cç]ant|h[aä]ndler|empf[aä]nger|esercente|i[sş]yeri|mesto|место|inf|term(?:inal)?|получатель платежа|lieu|lugar|ort|luogo|miejsce|hely|paikka|sted|lokacija|tempat|place|location|商户|商戶|商家|商店|商店名稱|商户名称|特店|交易对象|交易對象|交易商户|交易商戶|收款方|收款商户|加盟店|ご利用先|利用先|利用店舗|お支払い?先|支払先|収納機関|[收缴繳](?:[费費]|款)(?:[单單]位|[机機][构構])|납부처|가맹점|사용처|거래처|ร้านค้า|ร้าน|ชื่อร้าน(?:ค้า)?|ຮ້ານຄ້າ|ຮ້ານ|ຊື່ຮ້ານ|ហាង|ឈ្មោះហាង|អាជីវករ|ဆိုင်|ဆိုင်အမည်|ကုန်သည်|tindahan|peniaga|kedai|toko|pedagang|penjual|đvcnt|dvcnt|đơn vị chấp nhận thẻ|cửa hàng|điểm bán|merchant\/toko|comer[çc]|machann?|negoshi|handelaar|winkel|butik|brukersted|forretning|kauppa|myyj[äa]|s[öo]lua[ðd]ili|verslun|obchod(?:n[íi]k)?|sklep|akceptant|odbiorca|p[řr][íi]jemce|pr[íi]jemca|c[íi]mzett|kedvezm[ée]nyezett|keresked[őo]|elfogad[óo]hely|comerciant|beneficiar|trgovina|trgovac|trgovec|prodajno\smj?esto|prejemnik|primalac|primatelj|продавница|трговец|примач|търговец|получател|[έε]μπορος|επιχε[ίι]ρηση|κατ[άα]στημα|δικαιο[ύυ]χος|kaupmees|saaja|tirgot[āa]js|sa[ņn][ēe]m[ēe]js|prekybininkas|pardav[ėe]jas|gav[ėe]jas|торговець|отримувач|продавец|(?:betalings)?mottaker|mottagare|modtager|viðtakandi|ontvanger|al[ıi]c[ıi]|sat[ıi]c[ıi]|obyekt|сатушы|алушы|сатуучу|алуучу|sotuvchi|savdo\snuqtasi|qabul\sqiluvchi|satyjy|фурӯшанда|гиранда|дэлгүүр|худалдаачин|վաճառակետ|վաճառող|խանութ|ստացող|სავაჭრო\s?(?:ობიექტი|წერტილი)|მიმღები|მაღაზია|(?:שם\s)?בית\sה?עסק|فروشگاه|پذیرنده|گیرنده|دکان(?:دار)?|تاجر|مرچنٹ|व्यापारी|मर्चेंट|दुकान|বিক্রেতা|মার্চেন্ট|দোকান|வணிகர்|கடை|වෙළෙන්දා|වෙළඳසැල|shit[ëe]si?|tregtari|dyqani|p[ëe]rfituesi|duka|mfanyabiashara|mpokeaji|umucuruzi|mpivarotra|ganacsade)\s?[:：៖՝፦]\s*$|(?:^|\n)\s*(?:مفوتر|الجهة|الجهه|الخدمة|مكان السحب|الصراف|موقع|من البائع|مرسل|المرسل|مستفيد|المستفيد)\s+$|(?:^|\n)\s*(?:لدى|لدي|عند)$/iu;
/** What a name may be joined by: "Bank of Baroda", "Café de Flore", "H & M". */
const JOINS = /^(?:i|и|й|ja|és|și|dhe|ve|və|de|del|della|dello|delle|dei|degli|di|da|do|dos|das|du|des|la|las|le|les|los|el|al|alla|aux|of|and|und|the|y|e|et|og|och|van|von|der|den|zum|zur|ee|&|n|by|s\/a)$/u;
/**
 * The small words of a sentence. With a capital, in an alert that writes its own small, they are a name's: "Bar El Pozo",
 * "Pizzeria Da Mario", "Cafe On The Hill".
 */
const SMALL = 'el|la|las|lo|los|le|les|il|i|gli|al|alla|dal|dalla|da|de|del|della|dello|dei|degli|delle|di|do|dos|das|du|des|au|aux|a|e|y|et|und|og|och|en|em|no|na|con|com|chez|sur|sous|' +
  'der|die|dem|den|zum|zur|zu|am|im|an|auf|bei|beim|vom|von|van|het|te|ter|ten|op|aan|bij|in|on|of|the|and|or|at|by|for|to|up|out|off|over|under|us|my|our|all|one|por|para|sin|un|una|une|ein|eine|till|til|p\u00e5|av';
const SMALL_WORD = new RegExp(`^(?:${SMALL})$`, 'u');
const WRITES_THEM_SMALL = new RegExp(`(?<![\\p{L}\\p{M}\\d'\u2019.@-])(?:${SMALL})(?![\\p{L}\\p{M}\\d'\u2019.@-])`, 'u');
/** Where a shop lies, inside its name: "Cafe on the Hill", "Apotheke am Bahnhof", "Eetcafé aan de Haven". "In London" says where the reader was. */
const LIES = /^ (?:(?:on|in|by|under|over|behind) the|(?:an|in|auf|unter|vor|hinter|neben) (?:der|dem|den)|(?:aan|in|op|bij|onder|achter) (?:de|het|den)|(?:sur|sous|dans) (?:le|la|les)|à la|(?:a|en|sobre|bajo) (?:la|el|las|los)|am|im|beim|vom|au|aux|chez|alla|allo|nel|nella|sul|sulla|på|vid) (?=\p{Lu}\p{Ll})/u;
/** … and what follows such words when they are the sentence's: "im Wert von", "in the UK", "en la App". */
const LIES_NOT = /^(?:Wert|Betrag|Preis|Ausland|Inland|Internet|Netz|Web\p{L}*|App|Online\p{L}*|Rahmen|Laufe|Namen|Auftrag|Monat|Jahr|Tag|Moment|Urlaub|Terminal|Kasse|Schalter|\p{L}*[Aa]utomaten?|Value|Amount|Rate|Same|Next|Following|Last|First|Day|Week|Month|Year|Account|Card|Statement|Bank|Phone|Counter|Till|Way|Netherlands|Philippines|United|Comercio|Tienda|Cajero|Extranjero|Página|Sitio|Montant|Compte|Distributeur|Guichet|Commerce|Magasin|Titre|Total|Importe|Valor|Cuenta)$/u;
/** "on the Barclays card", "From Axis Bank A/c": whose money it was. */
const THEIR_BANK = /^\p{L}+\s(?:bank|card|account|acct|a\/c|app|debit|credit|konto|karte|kreditkarte|cuenta|tarjeta|carte|compte|carta|conto|rekening|betaalpas|kort|cart[ãa]o)(?!\p{L})/iu;
/** "l'Europe", "d'Or": goes on with a name and begins none. */
const ELIDED = /^(?:l|d|dell|all|nell|sull)['’´`]\p{Lu}\p{L}/u;
/** Words of the bank and its machines: they end a name wherever they stand. */
const BANK_WORD = /^(?:\p{L}*bank\p{L}*|as[iy]?stent\p{L}{0,3}|assistent\p{L}{0,2}|assistant[ea]?|banco|banque|banca|caixa|(?:mir|мир|ecmc|сч[её]т|карта)[-*]?\d{4}|visa|master ?card|maestro|amex|electron|rupay|mada|troy|jcb|union ?pay|debit|credit|d[eé]bito|cr[eé]dito|cr[eé]dit|kredit|debet|cards?|tarjeta|cart[aãe]o?|karte|a\/c|acc(?:oun)?ts?|acct|upi|imps|neft|rtgs|fastag|zelle|sepa|prlv|ach|rrn|utr|otp|trx|txn|ref|dr|cr|e-?card|alert|alerta|notification|valor|importe|monto|betrag|montant|importo|bedrag|iznos|suma|summa|kwot[aeę]|c[aá]stka|belopp|bel[oø][bp]|[oö]sszeg|tutar|jumlah|fecha|data|datum|hora|heure|uhrzeit|wallet|failed|reversal|rvsl|external|settlement|ерип|erip|сбп|sbp|blik|payid|paynow|promptpay|raast|bizum|mobilepay|instapay|pesonet|fps|interac|zoin|wamd|bpay|osko|ideal|qvik|sdd|fpx|duitnow|qris|napas|cliq|knet|m\.?n\.?|pos|web|ecom|atm|gab|qr|moto|contactless|alerts|ist|sgt|gmt|utc|msk|est|pst|hrs|sum|itogo|stan|kom|total|ivr|ft|bill ?pay|channel|mode|method|medium|c2c|p2p|a2a|a2c|me2me|card2card|خصم|إيداع|ايداع|سحب|مدين|دائن)$/iu;
/** Ordinary words that open a sentence with a capital. In capitals they may be part of a name ("ABOUT YOU"). */
const COMMON_WORD = /^(?:there|here|kvar|not|non|nicht|nie|não|με|το|των|του|της|στο|στη[νς]?|ποσ[οό]|if|af|bij|dear|hello|hi|hey|call|dial|tel|help|enq|dudas|avl|avail|bal|balance|limit|available|total|amount|amt|fee|vat|date|time|type|desc|info|memo|note|successful|approved|confirmed|thank|thanks|you|you['’]?(?:ve|ll|re)|your|we|we['’]?(?:ve|ll|re)|it['’]?s|from|to|on|at|this|estimad[oa]|cliente|client|customer|kundin|kunde|gentile|cher|ch[eè]re|bonjour|hola|ol[aá]|say[iı]n|уважаем(?:ый|ая)|du|sie|ihre?|deine?|je|vous|votre|tu|su|sua|seu|si|se|un|una|o|os|as|voc[eê]|ты|вы|ваш[аеу]?|spent|spending|sent|paid|money|payment|transaction|purchase|transfer|cash|new|nyt|neue?r?|nouvel(?:le)?|nuev[ao]|nov[ao]|has|have|had|hai|hat|hast|hemos|ha|confirmed\.you|use|see|for|reply|manage|please|tap|click|learn|visit|view|if|bei|fragen|kontakt|questions?|large|online|internal|incoming|outgoing|app|been|is|was|international|domestic|authori[sz]ed|current|savings?|card|eur|usd|gbp|aed|sar|inr|cad|aud|nzd|chf|сумма|сума|подробнее|детали|reimbursement|reembolso|remboursement|erstattung|salamat|awtomatik\p{L}*|simpan|terima|kasih|obrigad[ua]|duit|bayad|gumastos|bumili|c[ảa]m|the|an|posting|bank(?:ing)?|betalningen|k[øö]bet|kj[øö]pet|k[öo]pet|greiðslan|reikningurinn|laskusi|laskunne|ostoksesi|ostoksenne|maksusi|tilauksesi|квитанці\p{L}|квитанци\p{L}|elektronska|k[üu]lf[öo]ldi|pr[áa]ve|telefonla|telefon|buyurtma\p{L}*|d[æa]elt|dælt|das|geld|internetk[ai]|biilk[ai]|iibk[ai]i?|ποσ[όο]\p{L}*|transa[kcç]\p{L}*|tranza[kc]\p{L}*|opera(?:tion|ci|zion|[cç])\p{L}*|операц\p{L}*|транзак\p{L}*|трансакц\p{L}*|оплат\p{L}*|плат[іеё]ж\p{L}*|амалиёт\p{L}*|амал|гүйлгээ\p{L}*|рассчитал\p{L}*|əməliyyat\p{L}*|առցանց|ონლაინ|утсаараа|онлайнаар|onla[iy]n|онлайн|заказ\p{L}*|замовлен\p{L}*|замов\p{L}{1,3}|поръчк\p{L}*|нарачк\p{L}*|наруџб\p{L}*|поруџб\p{L}*|тапсырыс\p{L}*|буюртма\p{L}*|захиалг\p{L}*|narud[žz]b\p{L}*|porud[žz]b\p{L}*|zam[óo]wieni\p{L}*|objedn[áa]vk\p{L}*|naro[čc]il\p{L}*|pedidos?|[óo]rden(?:es)?|ordin[ei]|commandes?|bestelling(?:en)?|bestellung(?:en)?|best[äi]lling(?:en|ar)?|tilau(?:s|ksen)|tellimus\p{L}*|pas[ūu]t[īi]jum\p{L}*|u[žz]sakym\p{L}*|rendel[ée]s\p{L}*|comand[ăa]|sipari[şs]\p{L}*|sifari[şs]\p{L}*|pesanan|ph[íi]|c[ưu][ớơo]c|ti[ềêe]n|հեռախոսով|գումար\p{L}*|գործարք\p{L}*)$/iu;
/** "အောင်မြင်ပါသည်", "가 완료되었습니다": the polite end of a finished verb says nothing of its own. */
const POLITE_END = /^(?:ပါသည်|ပါပြီ|သည်|되었습니다|했습니다|습니다|しました|されました|ました|です|กับ|แก่)(?=[\s။.。]|$)/u;
/** Well-known names with a single letter: a supermarket chain, petrol stations, phone companies. */
const SHORT_BRAND = /^(?:A\s?101|Q8|C1000|O2|M1|3M|E1|K2|T2|X5)$/iu;
/** Whom a message speaks to, in the languages that put it first: "Jūs", "Сіз", "Siz", "آپ نے", "شما". Never a shop; a short one only where a sentence opens ("paid to Vi" is a phone company). */
const YOU = new Set(`het hebt heb hast habe haben habt avez as ați ati aveți aveti olet olette är you your jūs jūsų jums tu tavo tau jūsu tavs tava sa sina teie sinu teile sulle pan pani panu ty tobie ci twój twoja twoje twojej państwa vy vám vás váš vaše vaša vašou tvoje ön önnek te neked
dvs dvs. dumneavoastră dumneavoastra vi vam vaš vašem vaši vašo ti tvoj tvoja ju juaj juve jush keni siz sizin sizə size sen senin sana sən sənin sənə sizga sizning sizdan siziň du dich dir dig din ditt dine deg ni er ert dere deres
ihnen ihre ihrem ihren ihrer euch jy jou julle u uw jij jouw jullie þú þér þinn þín þitt þig sinä sinun sinulle te teidän teille votre vos vous ton usted ustedes vostè heu anda kamu kau bạn quý waxaad adiga ianao inti intom zuk vostede vossa você vocês
вы ты вам тебе вас ваш ваша ваше ваши вашу вашей вашай вашым ви ти тобі ваші вашої вашата вашия вашиот сіз сізге сіздің сізден сиз сизге сиздин сизден шумо та танд таны танаас εσείς εσύ σας σου դուք դու ձեզ ձեր քեզ քո
თქვენ თქვენი თქვენს თქვენმა შენ თანხა თანხის آپ نے کو کا کے کی تم شما تو برای أنت لك لكم لقد قد تم تاسو ئێوە تۆ את אתה לך שלך אתם आप आपने आपको आपका आपके आपकी ने तपाईं तपाईंले तपाईंको तपाईंलाई तपाईको तुम्ही तुम्हाला तुमच्या आपण
আপনি আপনার আপনাকে தங்கள் நீங்கள் உங்கள் உங்களுக்கு మీరు మీ మీకు ඔබ ඔබේ ඔබට ඔබගේ તમે તમારા તમને ನೀವು ನಿಮ್ಮ നിങ്ങൾ നിങ്ങളുടെ ਤੁਸੀਂ ਤੁਹਾਡੇ ਤੁਹਾਨੂੰ लिए யில் கடையில் คุณ ท่าน ທ່ານ ເຈົ້າ អ្នក អ្នកបាន លោកអ្នក សូម သင် သင်၏ မိတ်ဆွေ እርስዎ የእርስዎ አንተ`.split(/\s+/));
const CURRENCY_CODES = new Set([...Object.values(WORLD_COUNTRIES).map((row) => row.split('~')[0]), 'MN', 'RUR', 'BGN', 'HRK']);
/** Apps that open the alert with their own name. */
const APP_NAME = /^(?:cash app|paypal|venmo|zelle|apple card|google pay|google wallet|samsung pay|amazon pay|alipay|wechat pay)\s+(?=\p{L})/iu;
/** … unless the app's company is who was paid: "PayPal Europe S.a.r.l. et Cie", "PAYPAL INST XFER", "VENMO PAYMENT". */
const APP_ITSELF = /^(paypal|venmo|klarna)\s+(?=\(?(?:europe|inst|payments?|transfer|bank|australia|pte|pty|inc|ltd|limited|llc|ab|gmbh)(?!\p{L}))/iu;
/** Wallets that pay at somebody else's shop. */
const WALLET_NAME = /^(?:(?:apple|google|samsung|grab|go|shopee|line|kakao|naver|we ?chat|ali|amazon|garmin|huawei|fit(?:bit)?|bharat|phone|jazz)[\s-]?pa?y(?:pay)?|phonepe|paytm|ovo|dana|linkaja|gcash|maya|momo|zalopay|truemoney(?: wallet)?|boost|paylah!?|paynow|nupay|alipay|touch ['’]?n go(?: ewallet)?|tng(?: ewallet)?|paypal|venmo|cash app|jazzcash|easypaisa|bkash|nagad)$/iu;
/** The phone's own wallet, whatever ending a language hangs on it: "Maksoit Apple Paylla", "Google Pay-jel". It is nobody's shop. */
const PHONE_WALLET = /^(?:apple|google|samsung|garmin|huawei|fitbit)\s?pay(?:['’-]?\p{Ll}{1,7})?$/iu;
const GREETED = /(?<!\p{L})(?:dear|hello|hi|hey|estimad[oa](?: cliente)?|cher|ch[eè]re|gentile|hola|ol[aá]|say[iı]n|уважаем(?:ый|ая)|sehr geehrte[rs]?(?: herr| frau)?|hallo|sevgili|yth\.?|ndugu|عزيزي|عزيزتي|ውድ)\s+$|^[^\p{L}]*kepada\s+$/iu;
/** What stands before "card" and names the card: "GOLD card *1234", "Platinum Karte". */
const CARD_NAME = /card|kart|carte|giro|credit|debit|prepaid|virtual|gold|platin|classic|infinite|signature|business|premium|world|standard|bank/iu;
/** Words between a name and the card, in scripts that have no capitals. */
const UNCASED_STOP = /[该該此这這本][笔筆]|(?<=サブスク)リプション|ምዝገባ|(?<=[\p{L}\p{N}ー])(?:で|にて)(?:の)?(?:ご|お)?(?:利用|決済|支払|購入|買い?物)|折合(?:人民[币幣])?|[约約]合|金[额額]|(?<!日)本[季月期周週](?!\p{Script=Hiragana})|[当當]前|已[被由]|有一[项項笔筆]|之?定期(?=收|付|扣)|自[动動](?=扣|续|續)|として|により|税引後|速報|結果|月額|(?:タッチ|カード|コード|スマホ)(?=決済)|금액|\d{1,3}\s?회차|提醒|提示|(?<=[가-힣]{2})님(?:에게서?|께)|QR(?:코드)?로|결제\s?수단|(?<![\p{L}\p{M}])수단(?![\p{L}\p{M}])|부분(?=\s?취소)|(?:되었|됐|하였|했)(?:어요|습니다|음)|ชำระ|ช\u0e4d\u0e32ระ|현금(?=\s?\d)|[缴繳][纳納交]|이용료|구독료|통신요금|ال[أإا]لكتروني[ةه]?|ال[إا]نترنت|المبلغ|مبلغ|القيمة|مفوتر|(?<![\p{L}\p{M}])(?:الجه[ةه]|البائع|خلال|منذ|مقارن[ةه])(?![\p{L}\p{M}])|المستفيد|مستفيد|مكان السحب|مكان|حد الصرف|رقم|رسوم|使用|以|透過|通过|(?<![\p{L}\p{M}])ยอด(?![\p{L}\p{M}])|(?<=ให้)กับ|(?<=ไป)(?:ยัง|ที่)|(?<=ໄປ)(?:ຍັງ|ຫາ)|(?<=ទៅ)កាន់|باستخدام|باستعمال|بواسطة|عبر|عن\s+طريق|بمبلغ|بقيمة|بتاريخ|عزيزي|عزيزتي|عميلنا|العميل|الزبون|באמצעות|ด้วย|เรียบร้อยแล้ว|您|你|閣下|阁下|尊敬|客户|客戶|[点點](?:击|擊|此)|[领領]取|支付[宝寶]|[积積]分(?!商城|商店)|名[称稱]|特店|特[约約]商[店户戶]|お客様|様|고객님?|web발신|web发信|일시불|개월|के माध्यम|को |ውድ|(?<![\p{L}\p{M}])(?:ოპერაცია\p{L}*|ტრანზაქცია\p{L}*|ავტომატურად|თანხა\p{L}*|के\sलिए|पूर्ण|बाबत|বাবদ|பரிவர்த்தனை|புதுப்பிக்கப்பட்டது)(?![\p{L}\p{M}])|(?<![\p{L}\p{M}])(?:በኦንላይን|በኢንተርኔት|በሞባይል|በስልክ|ደረሰኝ|(?:[በከ])?ውጭ\s(?:አገር|ሀገር))|通知|の?お知らせ|เงิน|ប្រាក់ចំនួន|ចំនួន|ប្រាក់|आहेत|आहे|ပါသည်|ပါပြီ|သည်။|တွင်|ต่างประเทศ|มูลค่า|จำนวนเงิน|จำนวน|ต่างประเท|ຕ່າງປະເທດ|ມູນຄ່າ|ຈຳນວນ|ຈໍານວນ|ເຕີມ|ក្រៅប្រទេស|បរទេស|ប្រតិបត្តិការ|ပြည်ပ|နိုင်ငံခြား|海外(?=で|消费|消費|交易|利用|使用)|境外|국외|해외(?=에서|\s?결제|\s?사용|\s?이용)|ក្នុង/giu;

const UNCASED = /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Tamil}\p{Script=Sinhala}\p{Script=Telugu}\p{Script=Gujarati}\p{Script=Georgian}\p{Script=Ethiopic}]/u;
const DOMAIN = /^[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.(?:com|net|org|io|co|me|app|shop|ru|ua|de|fr|es|it|nl|pl|cz|br|mx|in|uk|ca|au|tr|hu|ro|bg|gr|ae|sa|ba|si|al|ge|kz|tj|mn|lk|rs|mk|hr|sk|lt|lv|ee|fi|se|dk|az|uz|tm|kg|md|ch|pt|ie|lu|cy|mt|il|ir|pk|bd|np|ph|sg|th|vn|la|kh|mm|hk|tw|jp|kr|cn|nz|za|ng|gh|ke|tz|ug|rw|et|sn|ci|cm|ma|tn|dz|ly|eg|jo|lb|iq|kw|bh|qa|om)(?![\p{L}\d])|^[\p{Lu}\d-]{3,}\.\p{Lu}{2}(?![\p{L}\d])/iu;
/** Particles written after the name: "ファミリーマートで", "이마트에서", "MIGROS isyerinden", "KFC'de", "SWIGGY को". */
const AFTER_NAME = /^\s?(?:で(?!す)|にて|に(?=[\d¥])|での|の(?=(?:ご利用|お支払|電気|ガス))|에서|에\s|['’]?(?:de|da|den|dan|te|ta|ten|tan)(?!\p{L})(?=[\s]*(?:[₺\d]|\p{L}))|i[sş]yerin(?:de|den)|firmas[ıi]n(?:da|dan)|को(?!\p{L})|पर(?!\p{L})|-?(?:এ|তে|কে)(?!\p{L})|消费|消費|支付|的|\s(?:i[şs]lemi|i[şs]yeri|al[ıi][şs]veri[şs]i|(?:ma[ğg]azas[ıi]|market[iı]|restoran[ıi]|aptek[iı]|kafes[iı])(?:n[dt][aəe]n?)?)(?!\p{L})|\s?使用(?=\s?(?:visa|master))|\s?(?:मा|येथे|मध्ये|में|లో|లోని|పర్|ನಲ್ಲಿ|ಅಲ್ಲಿ|ൽ|യിൽ|માં|પર|ਤੇ|ਵਿੱਚ|ਵਿਖੇ|හි|හිදී|இல்|ல்|میں|پر)(?![\p{L}\p{M}]))/iu;
const REFUNDED_BY = /(?:^|\s)(?:z|ze|od|iz|sa?|из|от|з|із|від|fra|från|dal|dalla|von|bei|chez|at|presso|em|en|hos|w|u|v|de|van|bij|tól|la)\s$/iu;
const FOR_WORDS = /(?:^|[\s,;.])(?:for|towards?|with|para|por|pour|f[uü]r|za|untuk|per|aan|till|til|za płatność|за|για|bij|op)\s+(?:your\s+|the\s+|a\s+|o\s+|la\s+|el\s+)?$/iu;

/** Between the word for money that was taken and the name of who took it. */
const TAKEN_BY = /^\s(?:by|door|von|vom|durch|par|por|pel[oa]|da|dal|dalla|av|af|przez|od\sstrane|spole[čc]nost[íi]|spolo[čc]nos[ťt]ou|de\sc[ăa]tre|από(?:\sτ(?:ην?|ον?))?|от|від|компани(?:ей|ею|єю)|oleh|bởi|tomonidan|тарапынан|tərəfindən|taraf[ıi]ndan|من\sقبل|بواسطة)\s$/iu;
/** A word for buying, folded: what follows its "from" is the shop. "Payment from" is no such word. */
const BOUGHT = /purchas|bought|compr(?:a|o)|achat|achet|kauf|شراء|اشتر|خريد|αγορ|ostos|ostit|kjop|kob|kop(?:t|et|te)?$|zakup|kupi|nakup|kupn|kupov|куп|покуп|satin al|alisveris|beli|belanja|pirk|ostu|vasarl|cumpar|blerj|acquist|aankoop|inkop|mua |קני|खरीद|কেনা|গ্রহণ|ซื้อ/u;
/** "Gesamt: −12,40 €", "Toplam: −249,00 TL": what the sum is called. "Total" and "Suma" stand in the lists above. */
const A_LABEL = /^(?:status|value|gesamt|gesamtbetrag|wert|somme|somma|totale|valore|montante|totaal|rekening|kaart|totalt|v[äa]rde|yhteens[äa]|p[äa]iv[äa]|veloitus|arvo|razem|warto[śs][ćc]|celkem|hodnota|[čc]iastka|spolu|[öo]sszesen|[ée]rt[ée]k|valoare|ukupno|vrednost|skupaj|общо|стойност|итого|разом|всего|усього|вартість|стоимость|барлығы|жалпы|jami|jəmi|c[əe]mi|m[əe]bl[əe][ğg]|toplam|miktar|σ[υύ]νολο|αξ[ίι]α|totali|vlera|kokku|kop[āa]|v[ēe]rt[īi]ba|viso|vert[ėe]|samtals|raqam|t[ổo]ng(?:\s+c[ộo]ng)?|gi[áa]\s+tr[ịi]|amaun|kabuuan|jumla|ընդամենը|գումար|нийт|дүн|ჯამი|თანხა|სულ|ukupan\s+iznos|общая\s+сумма|загальна\s+сума)$/iu;
/** "سداد فاتورة الكهرباء", "বিদ্যুৎ বিল পেমেন্ট", "Даатгалын төлбөр": in a heading, what was paid for. */
const ON_A_BILL = /^(?:[وف]?(?:ال|لل)?(?:كهرباء|كهربا|مياه|ماء|غاز|[إا]يجار|ت[أا]مين|هاتف|[إا]نترنت|اتصالات|ضرائب|رسوم)|(?:בגין\s+)?ה?(?:חשמל|מים|גז|ביטוח|שכירות|ארנונה|טלפון|אינטרנט)|برق|گاز|آب|بیمه|اجاره|تلفن|بجلی|گیس|پانی|کرایہ|انشورنس|बिजली|पानी|गैस|किराया|किराए|बीमा|वीज|বিদ্যুৎ|গ্যাস|পানি|ভাড়া|বীমা|વીજળી|பின்சார|மின்சார|மின்|காப்பீட்டு|విద్యుత్|కరెంట్|ವಿದ್ಯುತ್|വൈദ്യുതി|විදුලි|ජල|ค่าไฟ(?:ฟ้า)?|ค่าน้ำ|ค่าเช่า|ประกัน|ໄຟຟ້າ|អគ្គិសនី|မီတာ|လျှပ်စစ်|የመብራት|የኢንሹራንስ|የውሃ|የኪራይ|დენის|ელექტროენერგიის|გაზის|წყლის|დაზღვევის|ქირის|электр|цахилгааны?|даатгалын?|усны|дулааны|түрээсийн?|жарық|сақтандыру|жалдау)$/iu;
/** "Lietuvos draudimas", "Dunav osiguranje": the trade in small letters that ends a company's name. */
const endsAFirm = (word: string): boolean => /^\p{L}\p{Ll}{4,}$/u.test(word) && tradesOf(word).some((trade) => trade !== 'rent' && trade !== 'dining' && trade !== 'groceries');
const NOT_ITS_NAME = /(?:(?<=\d)[元圓圆]整?|[-–—·•:：/]+|[於予在喺](?=\p{L}{2})|(?<=[\d日分时時]\s?)于(?=\p{L}{2})|(?<=[\d元圓圆]\s?)[給给畀俾](?=\p{L}{2}))+/uy;
/** Japanese joins its particles to the name: "1234でファミリーマートに550円" is about ファミリーマート, and "いただきました" about nobody. */
const LED_BY_PARTICLE = /^(?:にて|から|より|[でにはがをのへと])(?=[\p{Script=Katakana}\p{Script=Han}\p{Lu}])/u;
const ENDS_IN_PARTICLE = /(?<=[\p{Script=Katakana}ー\p{Script=Han}\p{Script=Latin}\d])(?:にて|から|より|での|への|[でにはがをのへ])$/u;
const POLITE_ENDING = /^\p{Script=Hiragana}*(?:ました|ます|ません|です|でした|ください|下さい|ございます)$/u;
const withoutParticles = (source: string, start: number, end: number): { start: number; end: number } | null => {
  const text = source.slice(start, end);
  if (!/\p{Script=Hiragana}/u.test(text)) return { start, end };
  if (POLITE_ENDING.test(text)) return null;
  const from = start + (LED_BY_PARTICLE.exec(text)?.[0].length ?? 0);
  return { start: from, end: end - (ENDS_IN_PARTICLE.exec(source.slice(from, end))?.[0].length ?? 0) };
};

/**
 * The ending a language hangs on a name: "SHWAPNO-এ", "MAGNUM-да", "SAS-ում" in another script, "KORZINKA-da" and
 * "SPAR-ban" behind a name in capitals. "K-market" and "Coca-Cola" keep every letter.
 */
const HUNG_ENDING = /[-–:](?:\p{L}|\p{M}){1,9}$/u;
const scriptOf = (letter: string): string => (/\p{Script=Latin}/u.test(letter) ? 'latin' : /\p{Script=Cyrillic}/u.test(letter) ? 'cyrillic' : /\p{Script=Greek}/u.test(letter) ? 'greek' : 'other');
/** The case ending Turkish and Azeri write behind an apostrophe: "MIGROS'a", "A101'de", "McDonald's'ta", "Bravo'dan". */
const TURKIC_ENDING = /['’](?:[yn]?[ae]|n?[dt][ae]n?|y?l[ae]|[ysn]?[ıiuü]n?)$/u;
const TURKIC = /[₺₼ğıİ]|(?<!\p{L})(?:TL|TRY|AZN)(?!\p{L})/u;
const TURKIC_MONEY = /[₺₼₸]|(?<!\p{L})(?:TL|TRY|AZN|KZT|KGS|UZS|TMT|so['’‘ʻ`]m|сўм|сом|сум|тг|теңге|manat)(?!\p{L})/iu;
const hungEnding = (text: string, source = ''): number => {
  const cased = TURKIC_ENDING.exec(text)?.[0];
  if (cased && text.length - cased.length > 1 && TURKIC.test(source)) return cased.length;
  // "CU에서 4,800원", "이마트24에서": "at", written into the name.
  if (/[\p{Script=Hangul}\p{Script=Latin}\d)]에서$/u.test(text)) return 2;
  if (/\p{Script=Hangul}{3,}에$/u.test(text)) return 1;
  // "天猫超市的159.00元": the "of" that leads on to the money.
  if (/\p{Script=Han}{2,}的$/u.test(text)) return 1;
  // "Петровис ШТС 45-д": "at" behind the number of the branch.
  const counted = /(?<=\d)[-–](?:д|т|аас|оос|ээс|өөс|да|де|та|те|dan|den|da|de|ში|ում)$/u.exec(text)?.[0]; if (counted) return counted.length;
  // "Trendyol-da 89,99 ₼": the same behind a name in small letters, in the languages that write it so.
  const turkic = /(?<=\p{L}{3})[-–](?:n?d[aəe]n?|t[aəe]n?|[gqk][aə]|н?д[ае]н?|т[ае]н?|[гғқк][ае])$/u.exec(text)?.[0]; if (turkic && TURKIC_MONEY.test(source)) return turkic.length;
  const ending = HUNG_ENDING.exec(text)?.[0];
  const name = ending ? text.slice(0, -ending.length) : '';
  if (!ending || (name.match(/\p{L}/gu) ?? []).length < 2) return 0;
  const last = /(\p{L})\p{M}*$/u.exec(name)?.[1];
  if (last && scriptOf(last) !== scriptOf(ending[1])) return ending.length;
  return ending.length <= 4 && /^\p{Ll}+$/u.test(ending.slice(1)) && name === name.toUpperCase() && name !== name.toLowerCase() ? ending.length : 0;
};

/** What Korean hangs on the word before it: "at", "to", "was". Alone it names nobody. */
const KOREAN_PARTICLE = /^(?:이|가|을|를|은|는|의|에|로|으로|에서|와|과|도|만|까지|부터|이며|이고|(?:되었|됐|하셨|했)습니다)$/u;
/** What a company that sells light, water or talk time writes into its own name: "東京ガス", "中華電力", "한국전력". */
const TRADE_IN_NAME = /^(?:電力|电力|ガス|水道局|電気|燃气|燃氣|自[来來]水|[电電]信|移[动動]|[联聯]通|전력|가스)$/u;
/** The last word of a business in a script without capitals: a branch, a market, a utility, a company. */
const A_BUSINESS = /(?:電力|电力|ガス|水道局|電気|燃气|燃氣|自[来來]水|[电電]信|移[动動]|[联聯]通|전력|가스|店|점|マート|スーパー|마트|超市|商城|株式会社|有限公司|주식회사)$/u;
const A_BRANCH = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}ー々]{2,20}(?:店|점|SS|館|馆)(?:에서?|으?로)?$/u;
/** Two letters of a name before it, and not "8月分" or "本期". */
const NAME_BEFORE = /(?<![月年本今])[\p{Script=Han}\p{Script=Katakana}\p{Script=Hangul}A-Za-z]{2}(?<![月份分度期の])$/u;
const isPartOfName = (source: string, mark: WorldMark, marks: readonly WorldMark[]): boolean => {
  if (!'bpn'.includes(mark.meaning)) return false;
  const text = source.slice(mark.start, mark.end); const before = source.slice(0, mark.start);
  if (TRADE_IN_NAME.test(text)) return NAME_BEFORE.test(before) && !marks.some((other) => other.end === mark.start);
  // "momo購物網", "朝陽購物中心", "Yahoo!ショッピング": a kind of shop, not the act of buying.
  return /^(?:[购購]物|ショッピング)$/u.test(text) && (/^(?:[网網]|中心|[广廣][场場]|城|[节節]|街|公[园園])/u.test(source.slice(mark.end)) || /[!A-Za-z]$/.test(before));
};

/** "3x", "3 taksitle", "en 6 cuotas", "3개월 할부", "分割3回": in how many parts, never a piece of the shop's name. */
const PARTS_COUNT = /(?<![\p{L}\d.,/*•-])(?:(?:em|en|in|na|ve|za|по)\s)?\d{1,2}\s?(?:x(?![\p{L}\d*•])|(?:vezes|taksi[td]\p{L}*|(?:ay|ayl[ıi][kqğ])\s+taksi[td]\p{L}*|cuotas?|parcelas?|plazos|fois|rate|raty?|instal?ments?|emis?|ansuran|част\p{L}*|meses\s(?:sin\sintereses|sem\sjuros))(?!\p{L}))|\d{1,2}\s?개월\s?(?:할부)?|分割\s?\d{1,2}\s?回|\d{1,2}\s?回払い?|分\s?\d{1,2}\s?期/giu;

interface Name { start: number; end: number; shouted: boolean; cased: boolean; words: number }
const FOREIGN_ENDING = /^([A-Za-z\d][A-Za-z\d&'’.*+/]+)[-–](?:\p{Script=Georgian}|\p{Script=Armenian}|\p{Script=Hebrew}|\p{Script=Arabic}|\p{Script=Devanagari}|\p{Script=Bengali}|\p{Script=Tamil}|\p{Script=Sinhala}|\p{Script=Ethiopic}|\p{M}){1,8}$/u;
/** "monthly", between a name and the word for its subscription. */
const MONTHLY = String.raw`ամսական|ყოველთვიური|мес[яе][чц]н\p{L}*|щомісячн\p{L}*|aylık|aylıq|айлык|ай\sсайынғы|oylik|ойлик|aýlyk|сарын|моҳона|मासिक|মাসিক|மாதாந்திர|මාසික|شهري\p{L}*|ماهانه|ماہانہ|חודשי\p{L}*|mensuel\p{L}*|mensual|mensile|mensal|monatlich\p{L}*|maandelijks\p{L}*|miesięczn\p{L}*|m[ěe]s[íi][čc]n\p{L}*|mesa[čc]n\p{L}*|havi|lunar\p{L}*|m[åa]nad\p{L}*|m[åa]ned\p{L}*|bulanan|mensil|monthly`;
const NEAR_NEXT = new RegExp(String.raw`^[^\p{L}\d]*(?:(?:\p{L}{1,4}|${MONTHLY})\s){0,2}$`, 'iu');

const GERMAN = /(?<!\p{L})(?:für|wurden?|Ihre?[mnrs]?|deine?[mnrs]?|der|die|das|und|von|vun|den|dem)(?!\p{L})/u;
/** "F45", "W3", "AUTOSCOUT24": a business the app knows, however much its name looks like a code. */
const isKnownShop = (reading: WorldReading, { start, end }: { start: number; end: number }): boolean => reading.shops.some((shop) => shop.start <= start && shop.end >= end);
/** Every run of words that nothing else in the alert explains: not money, not a day, not a known word. */
const namesIn = (source: string, reading: WorldReading): { names: Name[]; busy: Uint8Array } => {
  const busy = new Uint8Array(source.length);
  const text = asciiDigits(source);
  // "5 000 Ft-ot" is one word with its ending; in "550円ご利用" the next word simply follows.
  for (const { figure } of reading.figures) if ((figure.unit !== null || figure === reading.principal) && (!/^-?\p{L}/u.test(source.slice(figure.end, figure.end + 2)) || UNCASED.test(source.slice(figure.end, figure.end + 1)))) busy.fill(1, figure.start, figure.end);
  for (const { start, end } of daysIn(text)) busy.fill(2, start, end);
  for (const match of text.matchAll(/\d{1,4}[年月]\d{1,2}[月日](?:\d{1,2}日)?(?:\s?\d{1,2}[:：時时点]\d{2}分?)?/gu)) busy.fill(2, match.index!, match.index! + match[0].length);
  for (const match of text.matchAll(/(?:[*•●·∗＊#…xX.]{2,}|[*•])[\s-]?\d+|\d+[*•#xX]{2,}\d*|(?<![\p{L}\d])\d{5,}(?!\p{L})|(?:https?:\/\/|www\.)\S+/gu)) busy.fill(2, match.index!, match.index! + match[0].length);
  if (reading.tail) busy.fill(2, reading.tail.start, reading.tail.end);
  // An alert written wholly in capitals says nothing with them.
  const mixed = (source.match(/\p{Ll}/gu) ?? []).length >= 8;
  // "Card used for Meal and Culture" over the shop: which purse of the card paid.
  if (reading.titleEnd) busy.fill(2, 0, Math.min(reading.titleEnd, PURSE_USED.exec(source)?.[0].length ?? 0));
  busy.fill(2, 0, WHO_WRITES.exec(reading.titleEnd ? `${source.slice(0, reading.titleEnd)}\n` : source)?.[0].length ?? 0);
  const words: { start: number; end: number; ok: boolean; join: boolean; shouted: boolean; cased: boolean; tail?: boolean; small?: boolean }[] = [];
  const calm = WRITES_THEM_SMALL.test(source);
  for (const match of source.matchAll(/[\p{L}\p{M}\d&][\p{L}\p{M}\d&'’´`.*+/@!-]*/gu)) {
    const till = /^\d{5,}-(?=\p{L})/u.exec(match[0])?.[0].length ?? 0;
    // "MICROSOFT*365", "BOOKING.COM*1234": the shop's own number behind its name, and no masked card.
    const start = match.index! + till; const end = match.index! + match[0].replace(/[.'’!*/-]+$/u, '').replace(/(?<=\p{L}{4}[^*]*)\*\d{3,}$/u, '').length;
    if (end <= start) continue;
    const word = source.slice(start, end);
    if (reading.shops.some((shop) => start >= shop.start && end <= shop.end)) { words.push({ start, end, ok: true, join: false, shouted: word === word.toUpperCase() && word !== word.toLowerCase(), cased: /\p{L}/u.test(word) && word.toLowerCase() !== word.toUpperCase() }); continue; }
    // "Netflix-ის გამოწერა", "Netflix-ի ամսական": a Latin name with an ending in the letters of the sentence.
    const plainName = FOREIGN_ENDING.exec(word)?.[1];
    if (plainName && !busy[start]) { words.push({ start, end: start + plainName.length, ok: !BANK_WORD.test(plainName) && !COMMON_WORD.test(plainName), join: false, shouted: plainName.length > 1 && plainName === plainName.toUpperCase(), cased: true }); continue; }
    const uncased = UNCASED.test(word);
    if ((busy[start] && !uncased) || /^[AP]M\p{Lu}\p{Ll}|[*#]\d{3,}$/u.test(word)) continue;
    // "بـCARREFOUR", "የDSTV", "ከABAY TRADING": the small word glued to a name in other letters.
    // …and "予Northshop": "to", right behind the sum.
    const script = uncased ? /^(?:[\p{Script=Arabic}\u0640]+|\p{Script=Ethiopic}{1,3}|[予給给至畀俾])(?=[A-Za-z])/u.exec(word)?.[0].length ?? 0 : 0;
    if (script) { words.push({ start: start + script, end, ok: true, join: false, shouted: word.slice(script) === word.slice(script).toUpperCase(), cased: true }); continue; }
    if (uncased) {
      // "متجر الشمال عن طريق بطاقتك": two words for "by way of", and no name goes on through them.
      if ((word === 'عن' && /^\s+طريق(?!\p{L})/u.test(source.slice(end, end + 12))) || (word === 'طريق' && /(?<!\p{L})عن\s+$/u.test(source.slice(Math.max(0, start - 6), start)))) continue;
      // Scripts without capitals: a known word splits the run where it stands.
      let from = start;
      const inside: { start: number; end: number }[] = reading.marks.filter((mark) => mark.start < end && mark.end > start && !isPartOfName(source, mark, reading.marks));
      for (const stop of word.matchAll(UNCASED_STOP)) inside.push({ start: start + stop.index!, end: start + stop.index! + stop[0].length });
      for (let i = start, open = -1; i <= end; i += 1) { if (i < end && busy[i]) { if (open < 0) open = i; } else if (open >= 0) { inside.push({ start: open, end: i }); open = -1; } }
      inside.sort((a, b) => a.start - b.start);
      // "4,900원이 신한카드로": the particle of the amount begins no name.
      // "NT$249元 星巴克", "支付宝-美团", "於星巴克": the unit behind the figure, a dash and "at" are no part of the name either.
      const piece = (from: number, last: number): void => { NOT_ITS_NAME.lastIndex = from; const first = from + (NOT_ITS_NAME.exec(source)?.[0].length ?? 0); if (first >= last || ((busy[first - 1] === 1 || first > start) && KOREAN_PARTICLE.test(source.slice(first, last)))) return; const kept = withoutParticles(source, first, last); if (!kept) return; const { start: a, end: b } = kept; const part = source.slice(a, b); if (YOU.has(part)) return; const latin = !UNCASED.test(part) && /[A-Za-z]/.test(part); words.push({ start: a, end: b, ok: true, join: false, shouted: latin && part === part.toUpperCase(), cased: latin }); };
      // "لدى مرجان بالبطاقة": the one letter that is glued to a known word is "by", "to" or "and".
      for (const mark of inside) { if (mark.start > from && !/^[بلوكف]$/u.test(source.slice(from, mark.start))) piece(from, mark.start); from = Math.max(from, mark.end); }
      if (from < end) piece(from, end);
      continue;
    }
    const letters = word.replace(/[^\p{L}]/gu, '');
    if (/^(?:account|acct|card|a\/c)\d+/iu.test(word)) continue;
    const shouted = letters.length > 1 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
    // Billers the vocabulary knows by name ("TNB", "EDM") and short words shouted inside a name ("IKI VILNIUS") stay names.
    // "received from MARIBANK": a bank can be who paid; "from HDFC Bank card" is judged by what follows it.
    const counterparty = /bank/i.test(word) && reading.marks.some((mark) => 'mog'.includes(mark.meaning) && mark.end <= start && /^\s(?:\p{Lu}+\s)?$/u.test(source.slice(mark.end, start)));
    // "CONTINENTE BOM DIA com o cartão", "LÉKÁRNA U LVA": among words in capitals, in a text that writes small, a small word is the name's.
    const amid = mixed && word === word.toUpperCase() && letters.length > 0 && !!words.length && words[words.length - 1].shouted && words[words.length - 1].ok && /^[ \u00a0]$/.test(source.slice(words[words.length - 1].end, start));
    const leads = amid && reading.marks.some((mark) => 'mog'.includes(mark.meaning) && mark.start <= start && mark.end >= end - 1);
    const known = reading.marks.some((mark) => mark.start <= start && mark.end >= end - 1 && !(amid && 'Jmeogw'.includes(mark.meaning) && (letters.length === 1 || !leads)) && !(shouted && ('bTCP'.includes(mark.meaning) || (mark.meaning === 'm' && letters.length > 2 && mixed)) && mark.start >= start && mark.end <= end + 1) &&
      // "Adquiriste Credelec de 1.500,00MT": who sends the bill, by name. German gives every noun its capital.
      !(mark.meaning === 'b' && mark.start === start && mark.end === end && /^\p{Lu}\p{Ll}{3,}$/u.test(word) && /\p{Ll}\s$/u.test(source.slice(0, start)) && !GERMAN.test(source)));
    const named = (/^\p{Ll}{3,}$/u.test(word) && reading.marks.some((mark) => mark.meaning === 'm' && mark.end === start - 1) && (isBrandName(word) || word === 'bol')) || /^\p{Lu}/u.test(word) || (/^\d/.test(word) && /\p{Lu}/u.test(word)) || DOMAIN.test(word) || /^\p{Ll}{1,3}\p{Lu}/u.test(word);
    // "PLN Prabayar", "ALL SAINTS": three letters that also stand for a currency, with no figure beside them.
    // …and PLN is who sells electricity in Indonesia.
    const coded = CURRENCY_CODES.has(word) && !(word === 'PLN' && /(?<!\p{L})(?:Rp|IDR)/u.test(source)) && !(/^\s\p{Lu}[\p{L}]{2,}/u.test(source.slice(end, end + 6)) && !/\d[^\p{L}\d\n]{0,3}$/u.test(source.slice(Math.max(0, start - 5), start)) && !CURRENCY_CODES.has(/^\s(\p{L}+)/u.exec(source.slice(end))?.[1] ?? ''));
    words.push({ start, end, ok: !known && (counterparty || !BANK_WORD.test(word) || (amid && word === 'SUM')) && !coded && ((shouted && mixed) || ((counterparty || !COMMON_WORD.test(word)) && !(YOU.has(word.toLowerCase()) && (word.length > 3 || /(?:^|[.!?:;\n])\s*$/u.test(source.slice(Math.max(0, start - 4), start)))))) && (named || /^\d{1,4}$/.test(word)), join: JOINS.test(shouted ? word.toLowerCase() : word), shouted, cased: letters.length > 0, ...((ELIDED.test(word) && !known) || (endsAFirm(word) && start > (reading.titleEnd ?? 0) && !!words.length && (words[words.length - 1].ok || words[words.length - 1].tail) && words[words.length - 1].cased && !words[words.length - 1].shouted && source.slice(words[words.length - 1].end, start) === ' ' &&
        /^\s*(?:[,:]?\s*(?:[-−+]\s?)?(?:\p{Sc}\s?)?\d|\p{Lu}{3}\s?\d|[\n,]|$)/u.test(source.slice(end + (endsAFirm(/^\s(\p{Ll}+)/u.exec(source.slice(end))?.[1] ?? '') ? /^\s\p{Ll}+/u.exec(source.slice(end))![0].length : 0))) && !isBrandName(source.slice(words[words.length - 1].start, words[words.length - 1].end))) ? { tail: true } : {}),
      ...(calm && /^\p{Lu}\p{Ll}*$/u.test(word) && SMALL_WORD.test(word.toLowerCase()) ? { small: true } : {}) });
  }
  const names: Name[] = [];
  for (let i = 0; i < words.length; i += 1) {
    if (!words[i].ok || (!words[i].shouted && !/\p{L}/u.test(source.slice(words[i].start, words[i].end)) && !words[i + 1]?.ok)) continue;
    let last = i; const goesOn = (at: number): boolean => !!words[at]?.ok || !!words[at]?.tail;
    // "Paid ₹180 to Haldiram's" over "From HDFC Bank A/c": the text beneath a heading begins with a capital, too.
    const near = (at: number): boolean => !!words[at] && !!words[at - 1] && words[at - 1].end !== reading.titleEnd && /^[ \u00a0]$/.test(source.slice(words[at - 1].end, words[at].start));
    const continues = (at: number): boolean => near(at) && goesOn(at) && !words[at].shouted && !THEIR_BANK.test(source.slice(words[at].start));
    // "en El Rincón de Pepe", "chez Au Bon Coin": it stands straight behind the word that leads to the shop.
    const from = !words[i].shouted && words[i - 1]?.small && !words[i - 1].ok && near(i) &&
      reading.marks.some((mark) => 'mog'.includes(mark.meaning) && mark.end === words[i - 1].start - 1 && /^\p{Ll}/u.test(source.slice(mark.start, mark.end))) ? i - 1 : i;
    for (let j = i + 1; j < words.length; j += 1) {
      const gap = source.slice(words[last].end, words[j].start);
      const between = source.slice(words[j - 1].end, words[j].start);
      // "v Dr. Max lékárna", "ST. PANCRAS": the point belongs to the name.
      // …and so do the points of "T.J. MAXX" and "P.F. CHANG'S".
      const pointed = /^\.\s?$/.test(between) && /^(?:dr|st|mrs?|ms|sra?|sta|ste|sto|prof|dott|\p{Lu}(?:\.\p{Lu})+)$/iu.test(source.slice(words[j - 1].start, words[j - 1].end)) ||
        // "Rosa M. Huamán", "ФОП Гончар Л. В."
        (between === '. ' && words[j].ok && /^\p{Lu}$/u.test(source.slice(words[j - 1].start, words[j - 1].end)) && /^\p{Lu}/u.test(source.slice(words[j].start, words[j].end)) && !/^\s\p{Ll}/u.test(source.slice(words[j].end)));
      // "£4.50 at Blank Street" over "Eating out": no name runs from the title into the text.
      if (reading.titleEnd && words[j - 1].end <= reading.titleEnd && words[j].start > reading.titleEnd) break;
      // "SumUp  *Cafe Luna", "ZETTLE_*CAFE LUNA": the star of a card line, however it is spaced.
      if (!/^[ \u00a0]{0,2}$/.test(between) && !/^(?:\s?[-*&/]\s?|[ \u00a0_]*\*[ \u00a0]*)$/.test(between) && !pointed) break;
      // "7 Seas Fish Market": the first word with letters says which script the name is in.
      const lead = words.slice(i, j).find((word) => /\p{L}/u.test(source.slice(word.start, word.end)));
      // "GS25 달무리언덕점", "ENEOS 風見通りSS": the brand in Latin letters, and which of its branches.
      if (words[j].ok && (!lead || words[j].cased === lead.cased || !/\p{L}/u.test(source.slice(words[j].start, words[j].end)) || (lead.cased && between === ' ' && A_BRANCH.test(source.slice(words[j].start, words[j].end))))) { last = j; continue; }
      if (words[j].tail) { last = j; continue; }
      const lies = words[i].shouted || last !== j - 1 || isKnownShop(reading, { start: words[from].start, end: words[last].end }) ? null : LIES.exec(source.slice(words[last].end, words[last].end + 24));
      const place = lies ? words.findIndex((word) => word.start === words[last].end + lies[0].length) : -1;
      if (place > j && words[place].ok && !words[place].shouted && !LIES_NOT.test(source.slice(words[place].start, words[place].end)) && !THEIR_BANK.test(source.slice(words[place].start))) { j = place; last = place; continue; }
      if (words[j].small && !words[i].shouted && near(j) && (continues(j + 1) || (near(j + 1) && words[j + 1].small && continues(j + 2)))) continue;
      if (words[j].join && gap.length <= 2 && goesOn(j + 1)) continue;
      // "Café de la Paix", "Bakkerij van der Berg", "Lord of the Fries": two small words in a row.
      if (words[j].join && ((gap.length <= 2 && words[j + 1]?.join && goesOn(j + 2)) || (j === last + 2 && words[j - 1].join && goesOn(j + 1)))) continue;
      break;
    }
    // "HARBOUR HOTEL Country: CYPRUS": the word before a colon is the next label. "Payment to Blue Door Books: £12.40" goes on with the sum, and
    // only a word such as "Amount" is a label there.
    const sum = reading.figures.find(({ figure }) => figure.start >= words[last].end && !/[\p{L}\d]/u.test(source.slice(words[last].end, figure.start)))?.figure;
    if (last > i && words[i].cased && /^\s?[:：]/.test(source.slice(words[last].end)) && !(sum && !AMOUNT_LABEL.test(source.slice(words[last].start, sum.start)))) last -= 1;
    const name = { start: words[from].start, end: words[last].end, shouted: words.slice(i, last + 1).some((word) => word.shouted), cased: words[i].cased || words[last].cased, words: last - i + 1 };
    if ((source.slice(name.start, name.end).replace(/\u0640/g, '').match(/\p{L}/gu) ?? []).length >= 2 || SHORT_BRAND.test(source.slice(name.start, name.end)) || isKnownShop(reading, name)) names.push(name);
    i = last;
  }
  return { names, busy };
};

/** "with", "from", "avec la": the words that lead into the card, not a card's own name. */
const LEADS_IN = /^(?:with|from|using|on|via|by|to|in|your|avec|con|com|mit|met|med|s|z|iz|sa|cu|par|per|do|na|od|dari|dengan|pakai)(?!\p{L})/iu;
/** Name parts of a UPI address: "zepto@ptybl", "apollopharmacy@ybl". */
const PAYMENT_ADDRESS = /(?<![\p{L}\d.])([a-z][a-z\d.-]{2,40})@[a-z]{2,12}(?![\p{L}\d]|\.\p{L})/giu;

/** Sentences whose grammar, not a word in front, says who was paid. */
const PAID_SHAPES: readonly RegExp[] = [
  // "usata all’Emporio del Porto", "Achat à l’Atelier": the article lost its vowel, and the name begins behind it.
  /(?<!\p{L})(?:all|dall|nell|(?:presso|chez|à|a)\s+l)['’](?!(?:ATM|IBAN|Estero|estero|App|Online|Utente|Ordine|Etranger|Étranger|Ufficio|Assegno)(?!\p{L}))(\p{Lu}[\p{L}\p{M}\d&'’.*-]*(?:\s[\p{Lu}\d][\p{L}\p{M}\d&'’.*-]*){0,4})/gu,
  // "【好鄰居商店】付款成功27元": the shop in the bank's brackets, and not the bank.
  /(?:^|\n)\s*【(?![^】\n]*(?:银行|銀行|信用卡|支付|[钱錢]包|卡中心|Pay))([^】\n]{2,20})】\s?(?:已)?(?:付款|支付|消[费費]|扣款|刷卡)成功/gu,
  // "سداد فاتورة خاصة بشركة المياه و خصم مبلغ": the bill that belongs to.
  /(?<!\p{L})(?:ال)?خاص[ةه]\s+ب(?:ال)?(?:شركة|شركه|ـ)?\s*([\p{Script=Arabic}\p{M}]{3,}(?:\s(?!(?:و|من|في|تم|بمبلغ|بقيمة|بتاريخ)(?!\p{L}))[\p{Script=Arabic}\p{M}]{2,}){0,4})/gu,
  // "Your transfer of 8 MYR is now in KEDAI RAYA 66 ENTERPRISE's account."
  /(?<=\s(?:in|into|to)\s)(\p{Lu}[\p{L}\p{M}\d&'’.*-]{1,40}(?:\s[\p{Lu}\d][\p{L}\p{M}\d&.*-]{0,30}){0,5})['’]s\s+(?:account|wallet|card|a\/c)(?!\p{L})/gu,
  // "3841 ile biten kartinizla … 19:08'de MIGROS TICARET A.S. isyerinden 742,35 TL'lik alisveris"
  /(?<![\p{L}\d.,'’])(\p{Lu}[\p{L}\d&.'’*/-]{1,40}(?:\s[\p{Lu}\d&][\p{L}\d&.'’*/-]{0,40}){0,6})\s+(?:adl[ıi]\s+)?(?:[üu]ye\s+)?i[sş]\s?yeri(?:nde|nden|ne)?(?!\p{L})/gu,
  // "သင်၏ကတ် *4417 ဖြင့် Ocean Supercenter ပန်းခြံသစ် တွင် 68,000", "Max Energy ကြယ်ဖြူ ဆီဆိုင်၌", "… မုန့်ဟင်းခါး ဆိုင်သို့": Burmese writes "at" behind the shop.
  /(?:^|[။。,¦\n]\s?|ဖြင့်\s?|နဲ့\s?|:\s)((?:\p{Script=Myanmar}|[A-Za-z])[^\n။。,:|¦]{2,50}?)\s?(?:ဆီဆိုင်|ဆိုင်)?\s?(?:တွင်|၌|မှာ|သို့)(?=[\s\d၀-၉])/gu,
  // "នៅ ស្ថានីយ៍ Tela ភូមិផ្កាយ", "ປ້ຳ PTT ສວນດອກຈຳປາ": a filling station and which.
  /((?:ស្ថានីយ៍|ປ້ຳ|ປໍ້າ|ปั๊ม)\s?[^\n\d:|,។]{2,40}?)(?=\s(?:ត្រូវ|បាន|ໄດ້|ได้|ថ្ងៃ|ວັນ|วัน|[\d๐-๙]|LAK|KHR|THB)|\s?[\n,។|]|\s?$)/gu,
  // "ከሸዋ ሱፐርማርኬት ጽጌረዳ የብር 1,250.00", "ለገቢዎች ሚኒስቴር፣": Amharic glues "from" and "to" to the first word of the name.
  /(?<![\p{L}\p{M}])[ከለ](?!(?:ሂሳብ|ሒሳብ|ካርድ|እርስ|ውድ|አገልግሎት|ግዢ|ግዥ|ክፍያ|መብራት|ውሃ|ኢንተርኔት|ቤት|ትምህርት|ወር|ቀን|ጠዋት|ሰዓት|አጭር|ቁጠባ|ብድር|ደንበኛ|የ|ገዙ|ከፈሉ))((?:\p{Script=Ethiopic}|[A-Z])[^\n።፣,:፦\d]{1,40}?)(?=\s(?:[የበ]?ብር|ETB|Birr|\d|ላይ|ዘንድ)|\s?[።፣,(]|\s?$)/gu,
  // "ETHIOPIAN AIRLINES ላይ", "ZARA DUBAI lay be Visa kardwo": and writes "at" behind it.
  /(?:^|[።፣,¦\n]\s?)((?:\p{Script=Ethiopic}|[A-Z])[^\n።፣,:፦\d]{1,40}?)\s(?:ላይ|ዘንድ|lay(?=\s(?:be|ke|ye)\s))(?=\s)/gu,
  // "ወርሃዊ የDSTV ክፍያ", "የRIDE ጉዞዎ"
  /(?<![\p{L}\p{M}])[የከለበ]([A-Z][A-Za-z\d&.'-]*(?:\s[A-Z][A-Za-z\d&.'-]*){0,4})(?![A-Za-z])/gu,
  // "CARREFOUR NAIROBI waxaad kaga iibsatay": Somali names the shop first.
  /(?<![\p{L}\d])(\p{Lu}[\p{L}\d&'’.*-]*(?:\s\p{Lu}[\p{L}\d&'’.*-]*){0,4})\s(?:waxaad|ayaad)\s(?:kaga|ka|ku|kala)\s/gu,
  // "Kifurushi cha AZAM TV kimehuishwa"
  /(?<!\p{L})(?:[Kk]ifurushi|[Uu]sajili|[Bb]ima|[Aa]nkara|[Bb]ili|[Hh]uduma|[Ii]fatabuguzi)\s(?:cha|wa|ya|za|rya)\s(\p{Lu}[\p{L}\d&'’.*-]*(?:\s\p{Lu}[\p{L}\d&'’.*-]*){0,4})/gu,
  // "Wissol საბურთალო: საწვავი 80.00 ლარი"
  /(?:^|\n\s*)(\p{Lu}[^\n:,.\d]{2,40}?)\s?[:：]\s?(?=საწვავი|վառելիք|топливо|пальне|gorivo|yanacaq|yoqilg|жанармай|шатахуун)/gu,
  // "u korist Državni proračun RH.", "protiúčet Finanční úřad pro Zlínský kraj, VS"
  /(?<!\p{L})(?:[uу]\s(?:korist|корист)|в\s(?:полза|користь|пользу)\s?(?:на)?|на\sкористь|proti[úu][čc]et|[uU]platnica\sza|[Нн]алог\sза|zugunsten(?:\svon)?|ten\sgunste\svan|en\sfaveur\sde|a\sfavor\sde|a\sfavore\sdi|[îi]n\sfavoarea|n[ëe]\sfavor\st[ëe]|javára)\s(\p{Lu}[^\n,;:.*\d]{2,50}?)(?=\s?[,;.(]|\s(?:na|на|od|од|от|в|w|v|de|von|per)\s\d|\s?\d|\s?$)/gu,
  // "creditore FASTWEB, conto", "saņēmējs Valsts ieņēmumu dienests, ir izpildīts": who is paid, named by the word before it.
  /(?<!\p{L})(?:creditore|cr[ée]ancier|acreedor|credor|[Gg]l[äa]ubiger|incassant|sa[ņn][ēe]m[ēe]js|gav[ėe]jas|saaja|odbiorca|p[řr][íi]jemce|pr[íi]jemca|kedvezm[ée]nyezett|beneficiar|приймач|получател|примател|отримувач|получатель|(?:betalings)?mottaker|mottagare|modtager|viðtakandi|ontvanger|b[ée]n[ée]ficiaire|beneficiari[oa]?|benefici[áa]rio|al[ıi]c[ıi])\s(?!IBAN|Konto|konto|conto|cuenta|conta)(\p{Lu}[^\n,;:.*\d]{2,50}?)(?=\s?[,;.(]|\s?\d|\s?$)/gu,
  // "Info: UPI-SRI LAKSHMI STORES. Avl bal": the payment system, and who was paid with it.
  /(?<![\p{L}\d])UPI\s?[-/]\s?(?:P2[AM]\s?[-/]\s?)?(?:\d{6,}\s?[-/]\s?)?(\p{Lu}[\p{L}\p{M}&'’.]*(?:\s\p{Lu}[\p{L}\p{M}&'’.]*){0,4})(?=\s?[-/.,;\n]|\s?$)/gu,
  // "EUR 18.40 requested by Bluebird Books on your Credit Card was authorised"
  /\b(?:requested|initiated)\sby\s(?!(?:you|us|the|your)\b)(\p{L}[\p{L}\p{M}\d&'’.*-]{1,30}(?:\s[\p{Lu}\d][\p{L}\p{M}\d&'’.*-]{0,30}){0,4})\s(?:on|with|using|from)\s(?:your|my|ur)\s/gu,
  // "Your card has been authorized by Blue Lantern in the amount of $24.00."
  /\bauthori[sz]ed\s(?:online\s)?(?:by|at)\s(?!(?:you|us|the|your|my)\b)(\p{Lu}[\p{L}\p{M}\d&'’.*#-]{1,30}(?:\s[\p{Lu}\d&#][\p{L}\p{M}\d&'’.*#-]{0,30}){0,5}?)\s(?:in\sthe\samount\sof|for|on|with|using)\s/gu,
  // "Your $80.00 bill to Dr. Miller Dental has been completed."
  /\b(?:[Bb]ill|[Ii]nvoice)\s(?:to|with|from)\s(?!(?:you|us|the|your|my)\b)(\p{Lu}[\p{L}\p{M}\d&'’.*-]{1,30}(?:\s[\p{Lu}\d&][\p{L}\p{M}\d&'’.*-]{0,30}){0,5}?)\s(?:has|have|was|were|is)\s/gu,
  // "Visa Debit Card 1234 Northshop #2140 SPRINGFIELD US $12.40": the shop, which of its branches, and the town.
  /\b[Cc]ard\s[*xX]{0,4}\d{4}\s(\p{Lu}[\p{L}\p{M}\d&'’.*-]*(?:\s\p{Lu}[\p{L}\p{M}\d&'’.*-]*){0,4}\s#\d{1,6})(?=\s\p{Lu}|\s?\p{Sc}|\s?$)/gu,
  // "INTL CARD T1234567    NORTHSHOP CAFE/AB12    TORONTO       ON CA": the columns of a card line.
  /\bCARD\s[A-Z]?\d{4,}\s{2,}(\p{Lu}[^|/\n]{2,40}?)(?:\/[^\s|]*)?\s{2,}/gu,
  // "Retiro/Compra Northshop CENTRO CMXMX Tarjeta": the town, the country and the card behind it.
  /\b[Rr]etiro\/[Cc]ompra\s(\p{L}[^\n]{2,40}?)\s(?:\p{Lu}{2,12}\s)?\p{Lu}{1,4}MX\s[Tt]arjeta\s/gu,
  // "Avl Bal LKR 8,120.00. @ Northshop Pharmacy. ATM POS Transaction."
  /(?:^|[.\n]\s?)@\s(\p{Lu}[^\n.@]{2,50}?)(?=\.\s|\.?\s*$|\n)/gu,
  // "Siningil ka ng Northshop ng ₱249.00", "Naningil ang Northshop ng ₱249.00"
  /(?<!\p{L})(?:(?:[Ss]iningil|[Kk]inaltasan)\s(?:ka|kayo)\s(?:ng|ni)|(?:[Ss]umingil|[Nn]aningil|[Nn]agkaltas)\s(?:sa\s(?:iyo|inyo)\s)?(?:ang|si))\s(\p{Lu}[\p{L}\p{M}\d&'’.-]*(?:\s[\p{Lu}\d][\p{L}\p{M}\d&'’.-]*){0,4})(?=\s(?:ng|sa)\s|\s?[.,]|\s?$)/gu,
  // "Blue Door Books het R249.00 afgetrek"
  /(?:^|\n)\s*(\p{Lu}[\p{L}\p{M}\d&'’.-]*(?:\s[\p{Lu}\d][\p{L}\p{M}\d&'’.-]*){0,5})\shet\s(?=[^\p{Ll}\n]{0,4}\d[^\n]{0,60}?(?:afgetrek|gedebiteer|gehef|geneem)(?!\p{L}))/gu,
  // "$12.40 / from Pocket / for Northshop / (Balance: $50.00)"
  /\n\s*for\s(\p{Lu}[^\n]{1,40}?)\s*\n\s*\(?(?:[Bb]al|[Aa]vail)/gu,
  // "Northtel Weekly Bundle for Prepaid number 0300…": who sold the minutes.
  /(?:^|\n)\s*(?!(?:Your|The|A|Weekly|Monthly|Daily|Data|Voice|Internet|Super|Mobile|New|SMS)\s)(\p{Lu}[\p{L}&.'’-]{1,20}(?:\s\p{Lu}[\p{L}&.'’-]{1,20}){0,2}?)\s(?:[\p{L}\d]+\s){0,2}?(?:[Bb]undle|[Pp]ackage|[Oo]ffer)\s(?:for|of)\s/gu,
  // "deducted from your a/c ending 208 by Singtel on 07 Dec."
  /\b(?:taken|collected|claimed|charged|billed|debited|deducted)\s(?:from|to)\s(?:your|my|ur)\s[^.\n]{2,40}?\sby\s(\p{Lu}[\p{L}\p{M}\d&'’.*-]{1,30}(?:\s\p{Lu}[\p{L}\p{M}\d&'’.*-]{0,30}){0,3})/gu,
  // "Entidade 20887 (EDP COMERCIAL)"
  /(?:[Ee]nti(?:dade|ty|dad)|[Bb]iller|[Cc][óo]digo|[Cc]ode)\s\d{2,8}\s?\((\p{Lu}[^()\n]{2,40})\)/gu,
  // "MPT Fiber လစဉ်ကြေး 25,000 ကျပ်": the monthly fee of.
  /(?:^|[။。,¦\n]\s?)((?:\p{Script=Myanmar}|[A-Za-z])[^\n။。,:|¦\d]{2,40}?)\s?(?:လစဉ်ကြေး|ဘေလ်|ဘီလ်)/gu,
  // "รายการเติมน้ำมัน ปตท. บ้านสวนริมโขง 1,000 บาท": the filling station between the fuel and the sum.
  /(?:เติมน้ำมัน|เติมน้ํามัน|ເຕີມນ້ຳມັນ|ເຕີມນໍ້າມັນ|ເຕີມນ້ໍາມັນ|ចាក់សាំង)\s+(?:ที่\s?|ທີ່\s?|នៅ\s?)?([^\n\d:|]{3,50}?)\s+(?=[\d๐-๙])/gu,
  // "… na buwanang singil ng Netflix", "Bayad na ang Meralco bill mo".
  /(?<!\p{L})(?:singil|bayad|subscription|bill)\s+(?:ng|sa|para\s+sa)\s+(\p{Lu}[\p{L}\p{M}\d&'’.-]*(?:\s\p{Lu}[\p{L}\p{M}\d&'’.-]*){0,4})/gu,
  /(?<!\p{L})ang\s+(\p{Lu}[\p{L}\p{M}\d&'’.-]*(?:\s\p{Lu}[\p{L}\p{M}\d&'’.-]*){0,3})\s+(?:bill|subscription|installment|loan)\s+mo(?!\p{L})/gu,
  // "para sa Karinderya ni Mang Berto": the shop of somebody.
  /(?<!\p{L})(?:sa|kay|ng)\s+(\p{Lu}[\p{L}\p{M}'’-]+\s(?:ni|nina)\s\p{Lu}[\p{L}\p{M}'’-]+(?:\s\p{Lu}[\p{L}\p{M}'’-]+){0,3})/gu,
  // "cho Bún chả Cô Hoa": a dish in small letters inside the name.
  /(?<!\p{L})(?:cho|t[ạa]i)\s+(\p{Lu}[\p{Ll}\p{M}]+\s[\p{Ll}\p{M}]{2,8}\s\p{Lu}[\p{L}\p{M}]+(?:\s\p{Lu}[\p{L}\p{M}]+){0,3})/gu,
  // "ドトールコーヒーシヨツプ（買物） 420円"
  /(?:^|[\s\n])([^\s（()）]{2,40})\s?[（(](?:お?買い?物|ショッピング|ご利用)[）)]\s?[\d,]+\s?円/gu,
  // "消费人民币86.50元（盒马鲜生）"
  /(?:消费|消費|支出|支付|付款|扣款|交易)(?:金额|金額)?(?:人民币|人民幣|RMB|CNY|¥|￥)?\s?[\d,]+(?:\.\d{1,2})?\s?元?\s?[（(]([^）)\d：:，,]{2,30})[）)]/gu,
  // "تم دفع 150 جنيه لفوري من محفظة فودافون كاش", "تم سداد 450 جم لشركة الكهرباء"
  /(?:دفع|سداد)\s+(?:مبلغ\s+)?[\d.,]+\s*(?:جنيه(?:ا|\sمصري)?|ج\.?\s?م\.?|[A-Z]{3}|ريال(?:\s\p{L}+ي)?|درهم|دينار(?:\s\p{L}+ي)?|د\.\s?[كبأات]|ر\.\s?[سقع]\.?)\s+ل(?!دى|دي|ل)([\p{Script=Arabic}\p{M}]{3,}(?:\s(?!(?:من|في|عبر|على|بتاريخ|يوم|رقم)(?!\p{L}))[\p{Script=Arabic}\p{M}]{2,}){0,3})/gu,
  // "对方户名:上海拉扎斯信息科技有限公司[兴业银行]"
  /(?:对方|對方)(?:户名|戶名|名称|名稱|账户名称)\s?[:：]\s?([^\s\[\]【】（()），,。；;：:]{2,40})/gu,
  // "[KB]12/05 14:22 448***52 스타벅스 가람역점 체크카드출금 5,600", "우리체크카드(7719) GS칼텍스 햇무리주유소 72,000원 정상 승인되었습니다"
  /\d[\d*-]{5,}\s([^\n\d][^\n]{1,29}?)\s(?:체크카드|신용카드|자동이체)출금\s?[\d,]{3,}/gu,
  /카드\s?\(\d{4}\)\s([^\n\d][^\n]{1,29}?)\s[\d,]+원\s?(?:정상\s?)?승인/gu,
  // "Spotifyの月額料金980円", "Netflix 12月訂閱費390元", "LG유플러스 통신요금 32,500원"
  /(?:^|[\s\]】:：，,。])((?!\d{1,2}\s?[月월])(?![您你貴贵本我ご今先当當毎每上年])(?!이번|이달|당월|지난|매월)[\p{L}\d][\p{L}\d&'’+!.-]{1,24}?)\s?(?:\d{1,2}\s?月(?:份)?|\d{1,2}월\s)?[の之的]?\s?(?:月額|月[费費]|定期[收扣][费費款]|[订訂][阅閱][费費]|[会會][员員][费費]|이용료|구독료|통신요금)/gu,
  // "농협 출금31,400원 / 10/12 08:57 352-****-9046-13 이마트24 잔액207,118원"
  /출금[^\n]{0,40}\n?[^\n]{0,24}?\d[\d*-]{6,}\s([^\s\d][^\s]{1,30})\s?잔액/gu,
  // "(PRLV SEPA FREE MOBILE)", "(FPQR-BHATBHATENI SUPERMARKET)": what the bank's statement line says
  /\((?:PRLV|PRELEVEMENT|PAIEMENT|CB|FPQR|FONEPAY|QR|POS|ECOM|UPI)(?:\s(?:SEPA|CB|CARTE))?[\s:/-]{1,3}(\p{L}[^()\n]{2,40})\)/gu,
  // "شراء نقاط بيع: أسواق المهاري"
  /(?:شراء|مشتريات)\s+(?:عبر\s+|من\s+)?(?:نقاط|نقط[ةه])\s+(?:ال)?بيع\s?[:：]\s?(\p{L}[^\n:：،,]{1,40})/gu,
  // "Azercell nömrəsinə 5.00 ₼ yükləndi"
  /(?:^|[\s\n])(\p{Lu}[\p{L}\d&.'’-]{1,30})\s+nömr[əe]sin[əe](?!\p{L})/gu,
  // "₹299 recharge for Jio 98******12 is done"
  /\b(?:recharged?|top-?up|bill\s+payment)\b[^.\n]{0,24}?\bfor\s+(?:your\s+)?(\p{Lu}[\p{L}&.'’-]{1,20}(?:\s\p{Lu}[\p{L}&.'’-]{1,20}){0,2})\s+(?:(?:prepaid|postpaid|mobile|number|no\.?)\s+){0,2}[+*xX\d]{4,}/gu,
  // "Achat Woyofal de 5 000 FCFA"
  /(?<!\p{L})[Aa]chat\s+(\p{Lu}[\p{L}\d&.'’-]{2,30}(?:\s\p{Lu}[\p{L}\d&.'’-]{1,20}){0,2})\s+(?:de|d['’]un\smontant\sde|pour)\s+\d/gu,
  // "ACB DEBIT:EXTERNAL, SETTLEMENT, DISCLIFE   4471820771"
  /\bDEBIT:\s?(?:EXTERNAL|INTERNAL)\s?,\s?SETTLEMENT\s?,\s?(\p{Lu}[^\d,\n]{2,40}?)\s+\d/gu,
  // "你在天猫超市的订单退款129.00元"
  /[你您]在([^\s，,。]{2,20}?)的(?:订单|訂單|消费|消費|交易|购物|購物)/gu,
  // "Oplata mts 297714402 summa 20.00 BYN"
  /(?:^|[\s.])[OО]plata\s+(\p{L}[\p{L}\d&.-]{1,20})\s+\+?\d{6,}/gu,
  // "You paid foodpanda" over "Rs. 1,495.00 from your Visa card": a brand may spell itself small
  /(?:^|[\n.!]\s?)You\s+paid\s+(?!(?:a|an|the|your|my|for|back|off|by|with|using|from|to|in|on|at|it|is|was|and|bill|bills|rent|cash|via)\s)(\p{Ll}[\p{Ll}\d.&-]{2,30})(?=\s*(?:$|[\n.!]|\p{Lu}{2,3}|\p{Sc}|\p{Lu}\p{Ll}{0,2}\.?\s?\d))/gu,
  // "ファミリーマートに432円支払いました", "東京電力エナジーパートナー 8,964円を普通預金(***7025)から引き落としました"
  /([^\s\d\]】:：、。,，]{2,40})に\s?[\d,]+\s?円\s?(?:[をの]\s?)?(?:お?支払|決済)/gu,
  /([^\s\d\]】:：、。,，]{2,40})[ \u3000][\d,]+\s?円を[^\n。]{0,30}引き?落/gu,
  // "จ่ายบิล กฟน. 1,842.50 บ."
  /(?:จ่ายบิล|ชำระบิล)\s+([\p{L}\p{M}.]{2,40}(?:\s[\p{L}\p{M}.]{2,30})?)\s+[\d,]+\.\d{2}/gu,
  // "আপনি স্বপ্ন-এ ৳৮৭৫.০০ পেমেন্ট করেছেন"
  /(?:^|[\s\]])(?:আপনি\s+)?([\p{Script=Bengali}\p{M}.]{2,24}(?:\s[\p{Script=Bengali}\p{M}.]{2,24})?)-(?:এ|তে)\s+৳/gu,
  // "İGDAŞ doğalgaz faturanız için 612,40 TL"
  /(?:^|[\s\]])(\p{Lu}[\p{L}&.]{1,20}(?:\s\p{Lu}[\p{L}&.]{1,20}){0,2})\s+(?:do[ğg]al\s?gaz|elektrik|su|telefon|internet|gsm|mobil)\s+fatura/gu,
  // "PAIEMENT CB 1010 NANTES E.LECLERC CARTE 5201"
  /\bPAIEMENT\s+(?:CB|PSC|CARTE)\s+\d{4}\s+(\p{Lu}[^\n]{2,40}?)\s+CARTE\s+\d{4}/gu,
  // "Acct XX123 debited for Rs 499.00 on 11-Oct-26; NETFLIX credited"
  /\bdebited\b[^\n;]{0,90};\s?([\p{L}\d][\p{L}\p{M}\d&'’.*@-]{1,30}(?:\s[\p{L}\d][\p{L}\p{M}\d&'’.*@-]{0,30}){0,4})\scredited\b/gu,
  // "1234 numarali hesabinizdan TURK TELEKOM A.S. hesabina 250,00 TL"
  /\bhesab[ıi]n[ıi]zdan\s(\p{Lu}[\p{L}\d&.'’-]{1,30}(?:\s\p{Lu}[\p{L}\d&.'’-]{0,30}){0,5})\shesab[ıi]na\b/gu,
  // "Prélèvement de 45,60 € par EDF", "£10.99 was taken by Netflix"
  /(?:[Pp]r[ée]l[èe](?:vement|v[ée])[^\n]{0,60}?\spar|(?:[Ii]ncasso|[Dd]omicili[ëe]ring)[^\n]{0,60}?\sdoor|\b(?:taken|collected|claimed|charged|billed|debited)\s+(?:\S{1,14}\s+)?by)\s(\p{Lu}[\p{L}\p{M}\d&'’.*-]{1,30}(?:\s\p{Lu}[\p{L}\p{M}\d&'’.*-]{0,30}){0,3})/gu,
  // "Se ha cargado en tu cuenta 1093 un adeudo de SEGUROS DEL SUR S A... de 430,22 EUR"
  /(?<!\p{L})(?:adeudo|recibo|domiciliaci[oó]n)\s+(?:domiciliado\s+)?(?:de|a\sfavor\sde)\s+(\p{Lu}[\p{L}\p{M}\d&'’.*-]{1,30}(?:\s[\p{L}\d][\p{L}\p{M}\d&'’*-]{0,30}){0,6}?)\.{0,3}\s+(?:de|por)\s+(?:importe\s+(?:de\s+)?)?\d/gu,
  // "عملية انترنت / بـ: 5.5 SAR / من:barq", "شراء إنترنت … ب:Cloud"
  /^\s*(?:شراء|مشتريات|عملية)(?!\p{L})[^\n]*\n(?:[^\n]*\n){0,5}?\s*(?:من|ب)\s?[:：]\s?([A-Za-z][A-Za-z\d&'’.* -]{1,40}?)\s*(?=\n|$)/gu,
  // "مدفوعات سوا" over "مبلغ:SAR 83"
  /^\s*مدفوعات\s+(?!(?:مبلغ|من|إلى|الى|فاتور\p{L}*|بطاق\p{L}*|عبر|نقاط|وزارة\s+الداخلي[ةه]\s*(?=\n))(?!\p{L}))(?:وزارة\s+الداخلي[ةه]\s*-\s*)?([\p{Script=Arabic}\p{M}][\p{Script=Arabic}\p{M} ]{1,40}?)\s*(?=\n)/gu,
  // "REWE hat 45,60 € abgebucht", "NETFLIX ha cobrado 10,99 €", "Netflix charged you £10.99"
  /(?:^|[\n\]])\s*(\p{Lu}[\p{L}\p{M}\d&'’.*-]{1,30}(?:\s\p{Lu}[\p{L}\p{M}\d&'’.*-]{0,30}){0,3})\s(?:(?:hat|heeft|a|ha|har|has|te ha)\s(?:[^\n.]|\.\d){0,30}?(?:abgebucht|eingezogen|belastet|afgeschreven|ge[iï]ncasseerd|pr[ée]lev[ée]|d[ée]bit[ée]|cobrado|cargado|addebitato|prelevato|trukket|dragit|collected|taken|charged)|(?:charged|billed|debited)\syou|cobrou|cobr[óo]|belastete|buchte)(?!\p{L})/gu,
  // "您已向星巴克付款45.60元"
  /(?:向|给|給)\s?([^\s\d，,。；;：:（(]{2,30}?)\s?(?:付款|支付)/gu,
  // "רכישה בשופרסל בסך 45.60 ₪": before the amount, "at" is still the first letter of the name
  /(?:רכישה|עסקה|קנייה|קניה|חיוב|תשלום|שימש|שימוש)\s+ב-?(?!כרטיס|חשבו|תאריך|שעה|אמצעות|סך|סכום|תשלו|הצלחה|יתרת|אתר|מסגרת)([\u05d0-\u05ea][\u05d0-\u05ea"״'׳.-]{1,19}[\u05d0-\u05ea"״'׳](?:(?<!\.)\s(?!ב(?:סך|סכום|כרטיס|תאריך)|על\s|בסך|בסכום)[\u05d0-\u05ea][\u05d0-\u05ea"״'׳.-]{0,19}[\u05d0-\u05ea"״'׳]){0,2})(?=\s+(?:בסך|בסכום|על\sסך|ע"ס|סך))/gu,
  // "於百佳簽賬", "在全家便利店消费"
  /[於于在喺]\s?(?!境外|海外|[网網][上络絡]|[线線]上|本地|[国國]外|本港|[该該此]|商[户戶]|特[约約]|柜台|櫃台)([^\s\d，,。；;：:（(]{2,30}?(?:[（(][^()（）\n]{1,20}[)）])?)\s?(?:快捷|[扫掃][码碼]|[线線网網]上)?(?:[签簽][账賬帳]|消[费費]|刷卡|付款|支付|交易|[购購](?:物|[买買])|(?:加|入)油(?!站)|用餐|碌卡|拍卡|(?:用|使|俾|畀|買)咗)/gu,
  // "עסקה בסך 120.00 ₪ בשופרסל בכרטיס", "בכרטיס 1234 בשופרסל", "אושרה בארומה": the word for "at" is the first letter of the name
  /(?:₪|ש["״]?ח|ILS|כרטיס(?:ך|כם)?\s+(?:\p{L}+\s+){0,2}(?:ב-?\s?)?\*{0,4}\d{3,4}|(?<!\p{L})(?:אושרה|אושר|בוצעה|בוצע|חויבה|חויב))\s+ב-?(?!כרטיס|חשבו|תאריך|שעה|אמצעות|סך|סכום|תשלו|הצלחה|יתרת|קנייה|עסקה|בית\s?העסק|גין|אתר|מסגרת|חו["״]?ל|ארץ|ישראל)([\u05d0-\u05ea][\u05d0-\u05ea"״'׳.-]{1,19}[\u05d0-\u05ea"״'׳](?:(?<!\.)\s(?!ב(?:כרטיס|תאריך|אמצעות|שעה|חשבו))[\u05d0-\u05ea][\u05d0-\u05ea"״'׳.-]{0,19}[\u05d0-\u05ea"״'׳]){0,2})/gu,
];

/** Who gave money back, where the name opens the sentence and nothing leads to it. */
/** "ร้านค้า: 7-Eleven ตลาดนกเอี้ยงทอง เวลา: 08:12": all that stands between the shop's label and the next one, where letters know no capitals. */
const SHOPS_FIELD = /(?:ร้านค้า|ชื่อร้าน(?:ค้า)?|ร้าน|ຮ້ານຄ້າ|ຊື່ຮ້ານ|ຮ້ານ|ហាង|ឈ្មោះហាង|អាជីវករ|ဆိုင်(?:အမည်)?|ကုန်သည်|(?<![\p{L}\p{M}])(?:የነጋዴ\s?ስም|ነጋዴ|ሱቅ|ድርጅት|مرچنٹ|دکان(?:دار)?|پذیرنده|मर्चेंट|व्यापारी|दुकान|মার্চেন্ট|বিক্রেতা|দোকান|வணிகர்|கடை|වෙළෙන්දා|වෙළඳසැල|მერჩანტი|მაღაზია|სავაჭრო\s?(?:ობიექტი|წერტილი)|(?:שם\s)?בית\sה?עסק))\s?[:：៖፦፡]\s?([^\n;|:：៖፦፡።]{2,60}?)(?=\s+[^\s:：៖፦፡\d]{2,24}\s?[:：៖፦፡]|\s*[\n;|]|\s*$)/gu;
const GAVE_BACK_SHAPES: readonly RegExp[] = [
  // "Geannuleerd door AS ADVENTURE: 74,95 EUR", "Achat annulé par IKEA ZAVENTEM"
  /(?<!\p{L})(?:[Gg]eannuleerd|[Aa]nnul[ée]e?|[Cc]ancell?ed|[Ss]torniert|anulad[oa]|annullat[oa]|cancelad[oa]|anulowan\p{L}*|zru[šs]en\p{L}*|annulleret|avbrutt|inst[äa]llt|avbokat|peruttu|anulat[ăa]?)\s(?:door|par|by|durch|von|por|da|przez|af|av|de)\s(\p{Lu}(?:[\p{L}\p{M}\d&'’*-]|\.(?=\S))*(?:\s[\p{Lu}\d](?:[\p{L}\p{M}\d&'’*-]|\.(?=\S))*){0,4})/gu,
  // "MULTIKINO anulowało sprzedaż"
  /(?<![\p{L}\d])(\p{Lu}[\p{L}\p{M}\d&'’.*-]*(?:\s\p{Lu}[\p{L}\p{M}\d&'’.*-]*){0,4})\s(?:anulowa\p{L}*|cancell?ed|(?:hat|heeft|ha|a|har)\s[^\d.\n]{0,24}?(?:storniert|geannuleerd|annul[ée]|annullato|cancelado|annulleret|avbrutt|inst[äa]llt)|cancelou|отмен\p{L}*|скасу\p{L}*|отказа\p{L}*|отказа|otkaza\p{L}*|zru[šs]il\p{L}*)(?!\p{L})/gu,
  // "for the cancelled Shopee order"
  /(?<!\p{L})(?:cancell?ed|returned|undelivered)\s(\p{Lu}[\p{L}\p{M}\d&'’.*-]*(?:\s\p{Lu}[\p{L}\p{M}\d&'’.*-]*){0,3})\s(?:order|booking|trip|ticket|ride|purchase)(?!\p{L})/gu,
  // "Gulivery waxay kuu soo celisay $9.90", "Itike ya VOLCANO EXPRESS yaseswe"
  /(?<![\p{L}\d])(\p{Lu}[\p{L}\d&'’.*-]*(?:\s\p{Lu}[\p{L}\d&'’.*-]*){0,4})\s(?:waxay|waxa|wuxuu|ayaa)\s(?:lacag\s)?ku[ug]u?\s(?:soo\s)?(?:lacag\s)?celi/gu,
  /(?<!\p{L})(?:[Ii]tike|[Kk]omande|[Tt]iketi|[Aa]gizo|[Mm]uamala|[Mm]anunuzi|[Uu]nunuzi|[Tt]apakila)\s(?:(?:ya|wa|la|za)\s)?(\p{Lu}[\p{L}\d&'’.*-]*(?:\s\p{Lu}[\p{L}\d&'’.*-]*){0,4})(?=\s(?:ya|u|li|i)me|\sya|\s?,)/gu,
  // "momo購物網刷退3,990元", "大家樂柏樺街分店已退返HK$52.00畀你"
  /(?:^|[\s，,。；;：:】\]])(?![您你我本已])((?:\p{Lu}[A-Za-z\d&'’.-]*\s){0,4}[^\s\d，,。；;：:（(【\[]{2,30}?(?:[（(][^()（）\n]{1,20}[)）])?)\s?已?(?:退款|刷退|退返|退[还還]|退回)\s?(?:人民[币幣]|[A-Z]{3}|(?:HK|NT)?[$＄]|[¥￥]|港[币幣])?\s?\d/gu,
  // "成城石井 若葉坂店の1,480円をご返金いたしました", "Yahoo!ショッピングの5,980円がPayPay残高に戻りました"
  /(?:^|[\s、。：:】\]])([^\s、。：:【\[]{2,30}(?:\s[^\s、。：:【\[]{1,20})?)の\s?[\d,]+\s?円[をが][^。\n]{0,30}(?:返金|戻り|戻し|返戻|払い?戻)/gu,
  // "이마트 은하점 38,900원이 계좌로 환불되었습니다", "무신사 반품 금액 46,700원을 돌려드렸어요"
  /(?:^|[\s\]])(?!\S*(?:로|에|의|에서|님|은|는|이|가)\s)([^\s\d\[\]][^\s\[\]]{1,20}(?:\s[^\s\d\[\]]{1,14})??)\s(?:반품\s?|환불\s?|취소\s?)?(?:금액\s?)?[\d,]+원[이을]?\s[^\n.]{0,30}(?:환불|돌려|반환)/gu,
];

/** A name in letters that know no capitals: up to six words of it. */
const WORDS = String.raw`(?:[\p{L}\p{M}][\p{L}\p{M}\p{Nd}\u200c.&'’-]*)(?:[ \u00a0][\p{L}\p{M}\p{Nd}][\p{L}\p{M}\p{Nd}\u200c.&'’-]*){0,5}?`;
/** Where a name may begin: a line, a sentence, behind a comma. */
const BEGINS = String.raw`(?:^|\n\s*|[।۔.:]\s|[,،]\s)`;
/**
 * Who was paid, where the small word that says so stands behind the name, or none does. Each group is tried only on texts in
 * its letters. What is caught is offered as a name only when no word of banks stands in it.
 */
const SHAPES_BY_LETTERS: readonly (readonly [RegExp, readonly RegExp[]])[] = [
  // "在【支付宝-消费-北京小馆】", "在【财付通-微信支付-美团】": by which wallet, for what, and the shop last.
  [/[【\[](?:支付[宝寶]|[财財]付通|微信|云闪付|京东支付)/u, [/[【\[](?:支付[宝寶]|[财財]付通|微信|云闪付|京东支付)[^】\]\n]{0,24}?-([^-】\]\n]{2,30})[】\]]/gu]],
  [/[가-힣]/u, [
    // "푸른(상)휴게소에서 4,500원 결제되었습니다", "12,400원 10/11" over "푸른통신-자동납부", "푸른상점 09/30 이용건 부분취소"
    /(?:^|\n)[\s\u200e\u200f]*([^\s\d\[\]:][^\n\[\]:]{1,30}?)에서\s[\d,]+원\s?[이을]?\s?(?:결제|승인|출금|사용|이용)/gu,
    /[\d,]+원\s(?:일시불\s|\d{1,2}개월\s)?\d{1,2}\/\d{1,2}(?:\s\d{1,2}:\d{2})?\s*\n\s*(?!누적|잔액|잔여|한도|승인|취소)([^\s\d][^\n]{1,30}?)(?:-자동납부)?\s*(?=\n|$)/gu,
    /님\s([^\s\d][^\n]{1,30}?)\s\d{1,2}\/\d{1,2}\s이용건/gu,
  ]],
  // "Blue Door Books مبلغ ۲۴۹٬۰۰۰ ریال برداشت کرد"
  [/مبلغ/u, [/(?:^|\n)[\s\u200e\u200f]*((?!مبلغ)[^\n\d:،,]{2,40}?)\sمبلغ\s[^\n]{2,40}?(?:برداشت|کسر|كسر)\s(?:کرد|كرد|نمود)/gu]],
  // "บัตร x-1234@NORTHSHOP SILOM (NORTH) 09:15น"
  [/[\u0e00-\u0e7f]/u, [/[xX*]-?\d{3,4}\s?@\s?(\p{L}[^\n]{1,40}?)\s(?=\d{1,2}[:.]\d{2}(?!\d))/gu]],
  [/[\u0900-\u0dff]/u, [
    // "आपल्या डेबिट कार्ड XX4821 द्वारे डी मार्ट आमराई चौक येथे रु. १,३४०", "शर्मा टी स्टॉल को UPI से", "SonyLIV साठी ₹299"
    new RegExp(String.raw`(?:${BEGINS}|(?<![\p{L}\p{M}])(?:से|द्वारे|द्वारा|बाट|मार्फत|वरून|माध्यमातून|થી|ਤੋਂ|నుండి|ಇಂದ)\s)(${WORDS})\s(?:पर|में|को|येथे|मध्ये|यांना|साठी|मा|लाई|પર|માં|ને|ખાતે|ਤੇ|ਵਿਖੇ|ਵਿੱਚ|ਨੂੰ|లో|కు|వద్ద|ನಲ್ಲಿ|ಗೆ|ൽ|ക്ക്)\s(?=₹|रु|રૂ|ਰੁ|రూ|ರೂ|രൂ|Rs|INR|NPR|UPI|QR|\p{Nd})`, 'gu'),
    // "JioHotstar की मासिक सदस्यता के लिए ₹199", "महावितरणचे वीज बिल भरले"
    new RegExp(String.raw`${BEGINS}(${WORDS})(?:\s(?:का|की|के|को)|\s?(?:चे|ची|च्या))\s(?=(?:[\p{L}\p{M}]+\s){0,3}?(?:सदस्यता|सब्सक्रिप्शन|सदस्यत्व|वर्गणी|बिल|बिजली|टैक्स|कर|किस्त|प्रीमियम|फीस|शुल्क|हप्ता)(?![\p{L}\p{M}]))`, 'gu'),
    // "স্বপ্ন শিউলি রোড ১০ আউটলেটে ১,৪৫০.০০ টাকার", "ডেসকো বিল পরিশোধ হয়েছে"
    new RegExp(String.raw`(?:${BEGINS}|(?<![\p{L}\p{M}])(?:দিয়ে|দিয়ে|থেকে|মাধ্যমে)\s)(${WORDS})\s(?:আউটলেটে|দোকানে|শাখায়|শাখায়|স্টোরে|মার্চেন্টে|পাম্পে|রেস্টুরেন্টে|স্টেশনে)\s(?=৳|\p{Nd}|টাকা|BDT|Tk)`, 'gu'),
    new RegExp(String.raw`${BEGINS}(${WORDS})\s(?=(?:(?:বিদ্যুৎ|গ্যাস|পানির?|ইন্টারনেট|মাসিক)\s)?(?:বিল|সাবস্ক্রিপশন)\s(?:পরিশোধ|পেমেন্ট|দেওয়া|দেওয়া|নবায়ন))`, 'gu'),
    // "சரவணா ஸ்டோர்ஸ் மு.வ.நகர் கடையில் ரூ.1,385.00க்கு", "சென்னை மாநகராட்சிக்கு சொத்து வரியாக ரூ.6,800.00"
    new RegExp(String.raw`(?:${BEGINS}|(?<![\p{L}\p{M}])(?:மூலம்|இருந்து|வழியாக)\s)(${WORDS})\s(?:கடையில்|கடைக்கு|நிலையத்தில்|விற்பனையகத்தில்|நிறுவனத்திற்கு|மையத்தில்|உணவகத்தில்)\s`, 'gu'),
    new RegExp(String.raw`${BEGINS}(?!உங்கள)(${WORDS})க்கு\s(?=[^\n]{0,40}?(?:ரூ|₹|\p{Nd}))`, 'gu'),
    // "DARAZ.LK මාර්ගගත ඇණවුම සඳහා", "කොළඹ මහ නගර සභාව වෙත වරිපනම් බදු රු. 6,200.00"
    new RegExp(String.raw`(?:${BEGINS}|(?<![\p{L}\p{M}])(?:මගින්|මඟින්|හරහා|භාවිතයෙන්)\s)(${WORDS})\s(?:වෙත|හි|හිදී|හට|මාර්ගගත|වෙනුවෙන්|සඳහා)\s`, 'gu'),
  ]],
  [/(?<!\p{L})(?:wetha|weta|hidi)(?!\p{L})/u, [
    // "Rs. 1,200.00 k Kasun Fernando wetha yawana ladi"
    /(?<![\p{L}\d])(\p{Lu}[\p{L}\d&.'’-]*(?:\s\p{Lu}[\p{L}\d&.'’-]*){0,4})\s(?:wetha|weta|hidi)(?!\p{L})/gu,
  ]],
  [/[\u0600-\u06ff]/u, [
    // "سے امتیاز سپر مارکیٹ پر 2,350.00 روپے کی خریداری", "ایکسائز پنجاب کا گاڑی ٹوکن ٹیکس 2,500 روپے"
    new RegExp(String.raw`(?:${BEGINS}|(?<!\p{L})(?:سے|ذریعے)\s)(${WORDS})\s(?:پر|میں|کو)\s(?=Rs|PKR|₨|روپ|\p{Nd})`, 'gu'),
    new RegExp(String.raw`${BEGINS}(${WORDS})\s(?:کا|کی|کے)\s(?=[^\n\p{Nd}]{0,30}?(?:ٹیکس|بل|فیس|پریمیم|سبسکرپشن|رکنیت)\s)`, 'gu'),
    // "بابت تراکنش پایانه فروش رستوران نایب از حساب شما", "برداشت شد، جایگاه سوخت همت"
    new RegExp(String.raw`(?<!\p{L})تراکنش\s(?:(?:پایانه|فروش|خرید|اینترنتی|کارتخوان)\s)+(${WORDS})\s(?=از\s(?:حساب|کارت)|به\sمبلغ|مبلغ)`, 'gu'),
    new RegExp(String.raw`(?:برداشت|کسر|پرداخت|خرید)\s(?:شد|گردید|انجام\sشد)،\s(${WORDS})(?=\s*(?:$|[\n،.]))`, 'gu'),
    // "عملية كي نت 8.750 د.ك، سلطان سنتر السالمية، بطاقة 3365": the amount, the shop, the card.
    new RegExp(String.raw`\p{Nd}\s?(?:\p{L}\.\s?\p{L}{1,3}\.?|\p{L}{3,6}|[A-Z]{3})\s?،\s(${WORDS})\s?،\s(?:ال)?(?:بطاقة|كارت)`, 'gu'),
    // "فاتورة الستاغ خالصة", "وزارة الكهرباء والماء استلمت دفعتك"
    new RegExp(String.raw`(?<!\p{L})فاتورة\s(${WORDS})\s(?=خالصة|مدفوعة|مسددة|سُ?ددت|دُ?فعت|تم\s)`, 'gu'),
    new RegExp(String.raw`${BEGINS}(${WORDS})\s(?=(?:استلمت?|تسلمت?|حصلت?)\s(?:على\s)?(?:دفعت|سداد|مبلغ|المبلغ))`, 'gu'),
  ]],
  [/[\u05d0-\u05ea]/u, [
    // "312.40 ש"ח בשופרסל דיל רמת גן": to the end of the line, however many words it has.
    /(?:₪|ש["״]?ח|ILS)\s+ב-?(?!כרטיס|חשבו|תאריך|שעה|אמצעות|סך|סכום|תשלו|הצלחה|יתרת|קנייה|עסקה|בית\s?העסק|גין|אתר|מסגרת|חו["״]?ל|ארץ|ישראל)([\u05d0-\u05ea][\u05d0-\u05ea"״'׳.-]*(?:\s(?!ב(?:כרטיס|תאריך|אמצעות|שעה|חשבו)|מ(?:כרטיס|חשבו)|ע(?:"י|ל)(?!\p{L}))[\u05d0-\u05ea][\u05d0-\u05ea"״'׳.-]*){1,5})(?=\s*(?:$|[\n,.]))/gu,
    // "תשלום ארנונה לעיריית חיפה נקלט", "הוראת קבע: ספוטיפיי גבתה 32.90 ₪"
    /תשלום\s(?:[\u05d0-\u05ea]+\s){0,2}ל([\u05d0-\u05ea][\u05d0-\u05ea"״'׳.-]*(?:\s[\u05d0-\u05ea][\u05d0-\u05ea"״'׳.-]*){0,3}?)\s(?=נקלט|בוצע|התקבל|שולם|אושר|הושלם)/gu,
    /(?:^|\n\s*|:\s)([\u05d0-\u05eaA-Z][\p{L}\p{Nd}"״'׳.&-]*(?:\s[\p{L}\p{Nd}][\p{L}\p{Nd}"״'׳.&-]*){0,3}?)\s(?=(?:גבתה|גבה|חייבה|חייב)\s)/gu,
  ]],
  // "QR oxudaraq Nizami Dönər Evi hesabına 18 AZN", "ЖК Сапар сатушысына 3 600 ₸", "Red Petroleum 14 май куюучу жайында 2 000 сомдук"
  [/hesab[ıi]na|hisobiga|ҳисобига|эсебине|шотына|hasabyna|сатушы|сатуучу|sotuvchi|satyjy|бекет|шохобча|shoxobcha|beket|куюучу|məntəqə/iu, [
    /(?:^|\n\s*|:\s|(?<!\p{L})(?:oxudaraq|ilə|arkaly|аркылуу|арқылы|orqali|орқали|so['’‘ʻ`]m|сўм|сум|тг|теңге|сом|manat|AZN|KZT|KGS|UZS|TMT|₼|₸)\s)(\p{Lu}[^\n:,.¦]{1,50}?)\s(?:satyjysynyň\s|сатушысының\s|сатуучунун\s)?(?:hesabına|hisobiga|ҳисобига|эсебине|шотына|hasabyna|сатушысына|сатуучусуна|sotuvchisiga|сотувчисига|satyjysyna)(?!\p{L})/gu,
    /(?:^|\n\s*|:\s)(\p{Lu}[^\n:,.¦]{1,50}?)\s(?:май\sкуюучу\s(?:жайында|жайынан)|бекеті?нен|бекетінде|шохобчасида|шохобчасидан|shoxobchasida|shoxobchasidan|beketinde|beketinden|yanacaqdoldurma\sməntəqəsində|məntəqəsində)(?!\p{L})/gu,
  ]],
];

/** The same for who gave money back. */
const GAVE_BACK_BY_LETTERS: readonly (readonly [RegExp, readonly RegExp[]])[] = [
  [/[\u0900-\u0dff]/u, [
    // "रद्द झालेल्या MSRTC तिकिटाचे", "ரத்து செய்த IRCTC டிக்கெட்டுக்கான", "අවලංගු කළ PickMe ගමන"
    new RegExp(String.raw`(?:रद्द\s(?:झालेल्या|केलेल्या|किए\sगए|की\sगई|हुए|हुई|भएको|गरिएको)|বাতিল\s(?:করা|হওয়া|হওয়া)|ரத்து\sசெய்த|ரத்தான|අවලංගු\s(?:කළ|වූ))\s(${WORDS})\s(?:तिकिट|टिकट|टिकिट|ऑर्डर|अर्डर|बुकिंग|यात्रा|राइड|টিকিট|অর্ডার|রাইড|டிக்கெட்|ஆர்டர்|பயண|ටිකට්|ඇණවුම|ගමන)`, 'gu'),
    // "बुद्ध एयरले रद्द टिकटको", "Myntra ने … लौटाए", "বাংলাদেশ রেলওয়ে বাতিল টিকিটের … ফেরত দিয়েছে"
    new RegExp(String.raw`${BEGINS}(${WORDS})ले\s(?=(?:रद्द|फिर्ता))`, 'gu'),
    new RegExp(String.raw`${BEGINS}(${WORDS})(?:\sने|\s?এর)?\s(?=(?:रद्द|बातिल|বাতিল|परत|वापस|ফেরত|फिर्ता|लौटा))`, 'gu'),
  ]],
  [/[\u0600-\u06ff]/u, [
    // "عُكست عملية إكس سايت وأُعيد قيد", "أعاد متجر MISWAG مبلغ 67,250 د.ع"
    new RegExp(String.raw`(?:ع\u064f?كست|عكس|إلغاء|أ\u064f?لغيت)\s(?:عملية|معاملة|حركة|طلب)\s(${WORDS})\s(?=و|بمبلغ|بقيمة)`, 'gu'),
    new RegExp(String.raw`(?:أعادت?|أرجعت?|ردت)\s(?:(?:إليك|إليكم|لك|لكم)\s)?(?:(?:متجر|شركة|مطعم|موقع)\s)?(${WORDS})\s(?=مبلغ|\p{Nd})`, 'gu'),
    // "تراکنش اسنپ‌فود برگشت خورد", "KABUL ELECTRONICS پول جنس را مسترد کرد", "دیجی‌کالا مبلغ 12,900,000 ریال را … برگرداند"
    new RegExp(String.raw`(?<!\p{L})تراکنش\s(${WORDS})\s(?=برگشت|لغو)`, 'gu'),
    new RegExp(String.raw`${BEGINS}(${WORDS})\s(?=(?:پول|مبلغ|وجه|هزینه)\s[^\n]{0,60}?(?:برگردان|مسترد|عودت|برگشت))`, 'gu'),
    // "Careem نے منسوخ شدہ رائیڈ کے 640 روپے"
    new RegExp(String.raw`${BEGINS}(${WORDS})\sنے\s(?=[^\n]{0,80}?(?:لوٹا|واپس))`, 'gu'),
  ]],
  // "סופר-פארם ביטלה את העסקה"
  [/[\u05d0-\u05ea]/u, [/(?:^|\n\s*|:\s)([\p{L}][\p{L}\p{Nd}"״'׳.&-]*(?:\s[\p{L}\p{Nd}][\p{L}\p{Nd}"״'׳.&-]*){0,3}?)\s(?=(?:ביטלה|ביטל|ביטלו|זיכתה|זיכה|החזירה|החזיר)\s)/gu]],
  // "Trendyol sifarişi ləğv etdi", "Wildberries акчаңызды кайтарды", "Shoppy.mn захиалгын мөнгийг буцаалаа"
  [/qaytar|қайтар|кайтар|ga[ýy]tar|баргард|буцаа|ləğv|iptal|bekor|бекор|iade|վերադար|დაბრუნ/iu, [
    /(?:^|\n\s*|[.:]\s)(\p{Lu}[\p{L}\p{M}\d&'’.*-]*(?:\s[\p{Lu}\d][\p{L}\p{M}\d&'’.*-]*){0,4})\s(?=[^\n.]{0,40}?(?:qaytar[dıi]|қайтар[дғ]|кайтар[дг]|ga[ýy]tar[dyý]|баргардон|буцаа[лсв]|ləğv\setdi|iptal\setti|bekor\sqildi|бекор\sқилди|iade\setti|վերադարձր|დააბრუნ|დაგიბრუნ))/gu,
  ]],
];

/** "مبلغ", "به مبلغ", "रकम", "金額": the word that leads to the figure, last before it. */
const ENDS_IN_SUM = /(?:^|[\s\u200c])(?:(?:ب|ال|لل)?(?:مبلغ|قيمة|قيمه|رقم|رقوم)|राशि|रकम|रक्कम|রাশি|পরিমাণ|টাকা|தொகை|මුදල|මුදලක්|ב?(?:סכום|סך)|თანხა|თანხით|գումար\p{L}*|金[额額]|금액|จำนวน(?:เงิน)?|ยอด(?:เงิน)?|ຈຳນວນ(?:ເງິນ)?|ចំនួន|ပမာဏ|መጠን)\s*$/u;
/** "पैसा फिर्ता आयो": the money came back, and nobody is called that. */
const MONEY_ITSELF = /^(?:पैसा|पैसे|रकम|रक्कम|राशि|টাকা|অর্থ|பணம்|தொகை|මුදල්|මුදල|رقم|رقوم|پیسے|پول|وجه|مبلغ|כסף|הכסף)$/u;
/** "QR oxudaraq Nizami Dönər Evi", "MMQR ဖြင့် ဒေါ်အေး": by what, and then the name. */
const LED_TO = /^[^\n]*(?:(?<!\p{L})(?:oxudaraq|ilə|arkaly|аркылуу|арқылы|orqali|орқали)\s|(?:ဖြင့်|နဲ့)\s?|(?<![\p{L}\p{M}])(?:से|द्वारे|द्वारा|बाट|मार्फत|দিয়ে|দিয়ে|மூலம்|மூலமாக|මගින්|හරහා)\s|(?<!\p{L})(?:سے|ذریعے)\s)/u;
/** What a language writes behind a name and no part of it: "TRENDYOL.COM işyerinden", "TurkNet internet", "متجر الشمال عن طريق". */
const TRAILING = /(?:\s(?:عن\s+طريق|i[sş]\s?yeri(?:nden|nde|ne)?|бекеті?нен|бекетінде|шохобчасида|шохобчасидан|shoxobchasida|beketinde|beketinden|hidi|wetha|weta|यांना|पर|में|को|से|का|की|के|येथे|मध्ये|मा|এ|তে|কে|වෙත|හි|හිදී|پر|میں|کو|سے|نے|ने|ਨੇ|ले|در|از|به)|\s?(?:တွင်|၌|မှာ|သို့)|(?<=\p{L})\s(?:internet|fiber|telefon|elektrik|elektr|doğalgaz)|(?<=\p{L}{2})\s(?:[Rr]eceived|RECEIVED|[Rr]eçu|REÇU|[Ss]uccess(?:ful)?|SUCCESS(?:FUL)?|[Cc]ompleted|COMPLETED|[Aa]pproved|APPROVED))$/u;
const FUEL = /^\s?[:：]\s?(?:საწვავი|վառելիք|fuel|petrol|diesel|gasolina|combustible|combust[íi]vel|carburant|carburante|kraftstoff|tanken|paliwo|benzin|yakıt|yanacaq|yoqilg|жанармай|күйүүчү|топливо|пальне|бензин|gorivo|goriva|motorin|br[æa]ndstof|bensin|drivstoff|polttoaine|bensiini|k[üu]tus|degviela|degalai|üzemanyag|βενζίνη|καύσιμα|وقود|بنزين|بنزین|سوخت|דלק|تیل|шатахуун)\p{L}*[^\p{L}\d]{0,4}(?:\p{L}{1,4}[ \u00a0]?)?\d/iu;
/** "Outside Rwanda", "nje ya Tanzania": the country a card was not used in. */
const OUTSIDE = /(?<!\p{L})(?:hanze y['’]u|nje ya|outside(?: of)?|buite|buiten|hors d[eu]|fuera de|fora d[eo]|au[sß]+erhalb|poza|mimo|izvan|dibadda)\s$/iu;
/** "for October", "aus dem Monat März". */
const OF_A_MONTH = /(?<!\p{L})(?:for|from|of|in|month|f[üu]r|aus|vom|im|monat|de|du|d['’]|do|da|del|pour|pro|per|di|mese|mes|m[êe]s|mois|za|o|od|dari|untuk|bulan|voor|van|maand|f[öo]r|fr[åa]n|til|fra|m[åa]ned|m[åa]nad|за|от|від|із|из|с|pentru|pe|din|ay[ıi]|ile)\s$/iu;
/** "charged … by Northshop. Your next payment": the name ends with its sentence, unless the point belongs to a short form ("A.S.", "St. Regis"). */
const SENTENCE_ENDS = /(?<=[\p{L}\p{M}\d]{4})(?<!(?<!\p{L})(?:prof|dott|sres|corp|dept|bros|assn))[.!](?=\s|$)/iu;
export interface WorldName { text: string; start: number; end: number }
/** A whole day, with its year, and the time of day behind it. "7/11" is a shop. */
const OPENS_WITH_A_DAY = /^(?:\d{1,2}([./-])\d{1,2}\1(?:20)?\d{2}|20\d{2}([./-])\d{1,2}\2\d{1,2})(?:,?\s+\d{1,2}:\d{2}(?::\d{2})?)?(?:\s+(?:tarihinde|saat|um|at|à|alle|kl\.?|uhr))?[\s,;–-]+(?=\p{L})/iu;
/** "သင်မဟုတ်ပါက ဘဏ်သို့", "ወደ 951 ይደውሉ": "if it was not you, to the bank" and "call 951" stand where Burmese and Amharic put a name. */
const ADVICE_AND_NO_NAME = /ပါက|လျှင်|ဆက်သွယ်|ခေါ်ဆို|အကြောင်းကြား|ይደውሉ|ያግኙ|ያነጋግሩ|ያሳውቁ/u;
const shopNamedIn = (message: string, reading: WorldReading, explain?: (text: string, score: number) => void): WorldName | null => {
  const source = ' '.repeat(reading.ownEnd) + message.slice(reading.ownEnd).replace(PARTS_COUNT, (count) => ' '.repeat(count.length));
  const { marks, principal } = reading;
  if (!principal) return null;
  const letters = (text: string): number => (text.match(/\p{L}/gu) ?? []).length;
  const empty = (from: number, to: number): boolean => !/[\p{L}\d]/u.test(source.slice(from, to).replace(/(?<!\p{L})[A-Z]{3}(?!\p{L})/gu, (code) => (CURRENCY_CODES.has(code) ? '' : code)));
  const { names: all, busy } = namesIn(source, reading);
  // "hanze y'u Rwanda, CARREFOUR NAIROBI": where the reader was not, and then the shop.
  // "Your bill from September", "Miete für Oktober": a month, and nobody who was paid.
  const names = all.filter((name) => !OUTSIDE.test(source.slice(0, name.start)) && !(name.words === 1 && monthsNamed(source.slice(name.start, name.end)).length && OF_A_MONTH.test(source.slice(0, name.start))));
  const credit = reading.direction === 'credit';
  const money = reading.figures.filter(({ figure, role }) => figure === principal || (figure.unit !== null && (role === 'm' || role === ''))).map(({ figure }) => figure);
  // "Highlands Coffee 55.000 ₫ bằng Visa •••• 3064": wallets and app banks title the alert with the shop.
  const opening = source.slice(0, principal.start).replace(/[\s\p{Extended_Pictographic}\u200d\ufe0f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069·:#–—-]+$/u, '');
  let openFrom = /^[\s\p{Extended_Pictographic}\u200d\ufe0f‏‎]*/u.exec(opening)![0].length;
  // "12.10.2026 14:35 MIGROS'ta ¤": the day opens the line, and the shop follows it.
  openFrom += OPENS_WITH_A_DAY.exec(opening.slice(openFrom))?.[0].length ?? 0;
  // "আপনি SHWAPNO-এ ৳4,560", "Siz BRAVO mağazasında 45.60 AZN": the word for "you" opens the line, the shop follows it.
  const opened = openFrom;
  for (let word = /^\S+\s*/u.exec(opening.slice(openFrom)); word && YOU.has(word[0].trim().toLowerCase()) && !(/\p{Lu}/u.test(word[0]) && word[0] === word[0].toUpperCase()); word = /^\S+\s*/u.exec(opening.slice(openFrom))) openFrom += word[0].length;
  const whole = opening.slice(openFrom).replace(/\s#?\d{1,5}$/, '')
    // "달맞이분식에 QR로 9,000원", "넷플릭스 이용료 17,000원": how, and for what, behind the name.
    .replace(/(?<=\p{Script=Hangul}{2})에서?\s\S{1,8}$|(?<=\S{2})\s(?:이용료|구독료|요금|통신요금|사용료|반품|환불|취소)(?:\s금액)?$/u, '');
  // "Chaayos टैप करके आपने ₹95": the shop in Latin letters, and then a sentence in letters that know no capitals.
  const latin = /^[^\u0900-\u0dff]*?\p{Script=Latin}[^\u0900-\u0dff]*?(?=\s+[\u0900-\u0dff])/u.exec(whole)?.[0] ?? '';
  const title = letters(latin) >= 3 && !WALLET_NAME.test(latin) && !latin.split(/\s+/).every((word) => BANK_WORD.test(word)) && !marks.some((mark) => 'CNBAjwog'.includes(mark.meaning) && mark.start < openFrom + whole.length && mark.end > openFrom) ? latin : whole;
  const ended = /[:：\])]/.test(source.slice(openFrom + title.length, principal.start));
  // "Your Takaful contribution of AED 450.00": what leads on to the amount is a sentence, not a name.
  const leadsOn = /\s(\S+)\s*$/u.exec(title)?.[1] ?? '';
  // "12 Oct 2026 £12.30 TESCO card 5678": a day opens the line; "Bompenger 45,00 kr FREMTIND BOM kort *1234": the shop is named behind the amount.
  const dayOnly = !/\p{L}/u.test(withoutDays(title));
  const behind = /^[\s,;:–-]*(?:\p{Lu}[\p{Lu}\p{M}\d&'’.*/-]*[ \u00a0]+){1,5}(?=\p{L}{3,12}\.?\s?[*•●xX.#]{1,6}\s?\d{4}(?!\d))/u.exec(source.slice(principal.end, principal.end + 90));
  const named = !!behind && title !== title.toUpperCase() && marks.some((mark) => 'CN'.includes(mark.meaning) && mark.start === principal.end + behind[0].length);
  // "您有一笔35.80元的支出": told to the reader, and no shop.
  // "Ubean Coffee ¦ Утсаараа 9,500₮ төллөө": the heading is one thing, and what runs on to the amount another. "هزینه سوخت به مبلغ 300,000".
  const across = !!reading.titleEnd && reading.titleEnd > openFrom && letters(source.slice(reading.titleEnd, Math.max(reading.titleEnd, openFrom + title.length))) >= 2;
  const namesSum = UNCASED.test(title) && ENDS_IN_SUM.test(title);
  // "Ka-ching! ¦ $12.40 spent at BLUE LANTERN": the text says where, and the heading only makes a noise.
  const saysWhere = !!reading.titleEnd && !isKnownShop(reading, { start: openFrom, end: openFrom + title.length }) && marks.some((mark) => mark.meaning === 'm' && mark.start >= principal.end && mark.start - principal.end <= 12 && /(?:^|\s)(?:at|chez|bei|presso|bij|hos)$/iu.test(source.slice(mark.start, mark.end)) && /^\s\p{Lu}[\p{L}\p{M}\d'’&*.-]{2,}/u.test(source.slice(mark.end)));
  // "Message from Citi": who writes, and no shop.
  const writer = !!reading.titleEnd && WHO_WRITES.test(`${source.slice(0, reading.titleEnd)}\n`);
  if (!ended && !dayOnly && !named && !across && !namesSum && !saysWhere && !writer && letters(title) >= 2 && !/^[您你](?:有|的|于|於|在|刚|剛|已|尾)/u.test(title) && !(JOINS.test(leadsOn) && leadsOn !== 's/a') && !(openFrom > opened && /^(?!\p{Script=Georgian})\p{Ll}/u.test(title)) && title.split(/\s+/).length <= 6 && !/[\n:;|,.!?](?:\s|$)|[*•[\]()]/.test(title) && !title.split(/\s+/).some((word) => BANK_WORD.test(word)) && !(reading.tail && reading.tail.end <= principal.start) &&
    !marks.some((mark) => mark.start < openFrom + title.length && mark.end > openFrom && !'mgoe'.includes(mark.meaning)) && !title.split(/\s+/).some((word, at, all) => ((YOU.has(word) && at > 0 && /^\p{Ll}/u.test(word)) || COMMON_WORD.test(word)) && word !== word.toUpperCase() && !/^(?:os|as|on|at)$/i.test(word) &&
      // "Transport for London": a small word between two names.
      !(at > 0 && at < all.length - 1 && /^(?:for|to|from|the|my|your|it)$/.test(word) && /^\p{Lu}/u.test(all[at - 1]) && /^\p{Lu}/u.test(all[at + 1])))) {
    const kept = withoutParticles(source, openFrom, openFrom + title.length);
    if (kept) {
      kept.end -= hungEnding(source.slice(kept.start, kept.end), source);
      // "Airtel ka Rs 799", "LULU DUBAI hidi Rs. 24,300": the small word behind the name is the sentence's.
      const small = /^(.*\p{Lu}.*?)\s\p{Ll}{2,5}$/u.exec(source.slice(kept.start, kept.end)); if (small && !isKnownShop(reading, kept) && !isBrandName(source.slice(kept.start, kept.end))) kept.end = kept.start + small[1].length;
      // "Η Blue Door Books χρέωσε 12,40 €": the article stands apart from the name.
      kept.start += /^(?:Η|Ο|Το|ΤΟ|Τα|ΤΑ|Οι|ΟΙ)\s+(?=\p{Lu})/u.exec(source.slice(kept.start, kept.end))?.[0].length ?? 0;
      // "Blue Door Books дүкенінде": "in the shop", behind its name.
      const place = /\s\p{Ll}[\p{L}\p{M}'’ʻʼ‘]*$/u.exec(source.slice(kept.start, kept.end)); if (place && marks.some((mark) => mark.meaning === 'm' && mark.start === kept.start + place.index + 1)) kept.end = kept.start + place.index;
      kept.end -= TRAILING.exec(source.slice(kept.start, kept.end))?.[0].length ?? 0;
      return { text: source.slice(kept.start, kept.end), ...kept };
    }
  }
  let best: { start: number; end: number; score: number } | null = null;
  const offer = (from: number, until: number, score: number): void => {
    // "Η Blue Door Books χρέωσε": the article stands in front of the name.
    const start = from + (/^(?:Η|Ο|Το|ΤΟ|Τα|ΤΑ|Οι|ΟΙ)\s+(?=\p{Lu})/u.exec(source.slice(from, until))?.[0].length ?? 0);
    // "لدى لولو هايبرماركت في 11-10-2026": the word that leads on to the day is no part of the name.
    const end = until - (/\s+(?:في|من|على|عن|[اإ]لى|يوم|بتاريخ)$/u.exec(source.slice(start, until))?.[0].length ?? 0);
    if (/^(?:bank|banco|banque|banka|banca|sms|qr)$/iu.test(source.slice(start, end).trim()) || ADVICE_AND_NO_NAME.test(source.slice(start, end)) || A_LABEL.test(source.slice(start, end).trim().normalize('NFC'))) return;
    if (ON_A_BILL.test(source.slice(start, end).trim().normalize('NFC')) && ((reading.titleEnd && end <= reading.titleEnd) || marks.some((mark) => 'nbz'.includes(mark.meaning) && mark.start <= start && mark.end > end))) return;
    explain?.(source.slice(start, end), score); if (score >= 5 && (!best || score > best.score)) best = { start, end, score }; };
  // "سداد فاتورة الكهرباء" over "الشركة السعودية للكهرباء 82.40 ريال", "תשלום ביטוח" over "הראל ₪82.40": beneath a heading that names the payment
  // stand a name and the sum, in letters that have no capitals.
  const under = !credit && reading.titleEnd && principal.start > reading.titleEnd && marks.some((mark) => mark.end <= reading.titleEnd! && 'nbdpyv'.includes(mark.meaning)) ? /^[\s"«“]*(\p{Lo}[\p{L}\p{M}'’&. -]{1,42}[\p{L}\p{M}])["»”]?[\s:,،|·-]*(?:\p{Sc}\s?)?$/u.exec(source.slice(reading.titleEnd, principal.start)) : null;
  if (under && under[1].split(/\s+/).length <= 6 && under[1].search(UNCASED_STOP) < 0 && !YOU.has(under[1]) && !POLITE_ENDING.test(under[1]) && !under[1].split(/\s+/).every((word) => COMMON_WORD.test(word) || BANK_WORD.test(word)) && letters(under[1]) >= 3) {
    const from = reading.titleEnd! + source.slice(reading.titleEnd!).indexOf(under[1]);
    if (!marks.some((mark) => mark.start < from + under[1].length && mark.end > from && !'bfulmoe'.includes(mark.meaning))) offer(from, from + under[1].length, 5.1);
  }
  for (const match of source.matchAll(PAYMENT_ADDRESS)) { const from = match.index!; if (!/^\d+$/.test(match[1]) && !/\b(?:your|own)\s(?:vpa|upi id)\s$/i.test(source.slice(0, from))) offer(from, from + match[1].length, 9); }
  for (const match of source.matchAll(/(?<![\p{L}\d.@])@([a-z][a-z\d_.-]{2,40})(?!\p{L})/giu)) if (!/^upi_/i.test(match[1])) offer(match.index! + 1, match.index! + match[0].length, 8);
  if (!credit || reading.family === 'refund') for (const shape of reading.family === 'refund' ? [...PAID_SHAPES, ...GAVE_BACK_SHAPES] : PAID_SHAPES) for (const match of source.matchAll(shape)) {
    let from = match.index! + match[0].indexOf(match[1]); const till = from + (SENTENCE_ENDS.exec(match[1])?.index ?? match[1].length);
    // "Kartınız MİGROS işyerinde": the card is not a part of the shop's name.
    for (let word = /^\p{Lu}\p{Ll}[\p{L}\p{M}'’]*\s+/u.exec(source.slice(from, till)); word && marks.some((mark) => 'CNdcnzZp'.includes(mark.meaning) && mark.start <= from && mark.end >= from + word![0].trimEnd().length); word = /^\p{Lu}\p{Ll}[\p{L}\p{M}'’]*\s+/u.exec(source.slice(from, till))) from += word[0].length;
    from += LED_TO.exec(source.slice(from, till))?.[0].length ?? 0;
    const kept = withoutParticles(source, from, till);
    // "ከፍለዋል": "you paid" begins with the letter that means "from".
    if (/\p{Script=Ethiopic}/u.test(match[1]) && marks.some((mark) => mark.start < till && mark.end > match.index! && !'bpmz'.includes(mark.meaning) && !(mark.meaning === 'n' && mark.start > from))) continue;
    // "debited by Rs 236.00" names no one, and neither does "Se ha cargado", nor "your bill from September".
    if (kept && !monthsNamed(source.slice(kept.start, kept.end)).length && !COMMON_WORD.test(source.slice(kept.start, kept.end)) && !reading.figures.some(({ figure }) => figure.start < kept.end && figure.end > kept.start)) offer(kept.start, kept.end, 13); }
  // The heading is a line of its own.
  const lined = reading.titleEnd && source[reading.titleEnd] === ' ' ? `${source.slice(0, reading.titleEnd)}\n${source.slice(reading.titleEnd + 1)}` : source;
  if (!credit || reading.family === 'refund') for (const [script, shapes] of reading.family === 'refund' ? [...SHAPES_BY_LETTERS, ...GAVE_BACK_BY_LETTERS] : SHAPES_BY_LETTERS) if (script.test(source)) for (const shape of shapes) for (const match of lined.matchAll(shape)) {
    let from = match.index! + match[0].lastIndexOf(match[1]); const till = from + match[1].trimEnd().length;
    from += LED_TO.exec(source.slice(from, till))?.[0].length ?? 0;
    for (let word = /^\S+\s+/u.exec(source.slice(from, till)); word && YOU.has(word[0].trim().toLowerCase()); word = /^\S+\s+/u.exec(source.slice(from, till))) from += word[0].length;
    const text = source.slice(from, till);
    if (letters(text) < 2 || YOU.has(text.toLowerCase()) || text.split(/\s+/).every((word) => COMMON_WORD.test(word) || BANK_WORD.test(word)) || reading.figures.some(({ figure }) => (figure.unit !== null || figure === principal) && figure.start < till && figure.end > from) ||
      (reading.tail && reading.tail.start < till && reading.tail.end > from) || marks.some((mark) => mark.start < till && mark.end > from && !'bpmoegtznkvr'.includes(mark.meaning))) continue;
    if (MONEY_ITSELF.test(text) || text.replace(/[^\p{L}]/gu, '').length < 2) continue;
    // "بجلی کا بل", "बिजली का बिल": what the bill is for, and no company.
    if (/^\s(?:का|की|के|को|کا|کی|کے)\s/u.test(source.slice(till, till + 5)) && marks.some((mark) => 'bv'.includes(mark.meaning) && mark.start <= from && mark.end >= till)) continue;
    offer(from, till, 13.5);
  }
  // "ክፍያዎ ተሳክቷል ¦ ቶሞካ ቡና፣ ብር 85.00": beneath the title the shop, a comma and what it cost, in letters that know no capitals.
  // "Online transakcija odobrena ¦ domod.ba, 259,00 KM", "Račun plaćen: Infostan, 8.186,35 RSD", "Оплату скасовано ¦ Сільпо: 418 ₴" too.
  const beneath = reading.titleEnd ?? 0; const label = Math.max(beneath, source.lastIndexOf('\n', principal.start - 1) + 1, source.slice(0, principal.start).replace(/[:：]\s*$/u, ' ').search(/[:：][^:：]*$/u) + 1, ...[...source.slice(0, principal.start).matchAll(/(?<=\p{L}{4}|\d|\p{L}\))[.!?]\s+(?=[\p{L}\d])/gu)].map((stop) => stop.index + stop[0].length));
  const nameAlone = (from: number, text: string): boolean => { const words = text.split(/\s+/); return letters(text) >= 3 && words.length <= 7 && (UNCASED.test(text) || /^(?:\p{Lu}|\d)/u.test(text) || DOMAIN.test(text)) && !words.every((word) => BANK_WORD.test(word) || COMMON_WORD.test(word) || YOU.has(word.toLowerCase()) || isSmallTalk(word)) && !AMOUNT_LABEL.test(`${text.normalize('NFKC')}: `) &&
    !reading.figures.some(({ figure }) => figure.unit !== null && figure.start < from + text.length && figure.end > from) && !(reading.tail && reading.tail.start < from + text.length && reading.tail.end > from) && !/[*•]{2,}/.test(text) &&
    !marks.some((mark) => mark.start < from + text.length && mark.end > from && !'bpmoegtzn'.includes(mark.meaning) && !isKnownShop(reading, { start: from, end: from + text.length })) &&
    // "Dépense sans contact": a sentence that begins with the word for paying.
    !marks.some((mark) => 'ptzn'.includes(mark.meaning) && mark.start === from && (/^\s\p{Ll}/u.test(source.slice(mark.end)) || (UNCASED.test(text) && /^\s/.test(source.slice(mark.end))))) &&
    marks.filter((mark) => 'bptzn'.includes(mark.meaning) && mark.start >= from && mark.end <= from + text.length && !(mark.meaning === 'b' && mark.start === from && mark.end === from + text.length && /^\p{Lu}\p{Ll}/u.test(text))).reduce((rest, mark) => rest.slice(0, mark.start - from) + ' '.repeat(mark.end - mark.start) + rest.slice(mark.end - from), text).replace(/[^\p{L}]/gu, '').length >= 2; };
  if (!credit || reading.family === 'refund') {
    const listed = label > 0 ? /^\s*([^\n,،、፣:;|]{2,60}?)\s?(?:[,،、፣]|(?<=\p{L}{2}\s?):)\s*$/u.exec(source.slice(label, principal.start)) : null;
    if (listed) {
      const from = label + listed[0].indexOf(listed[1]);
      // "Meralco bill, ₱2,186.43": what is paid for, behind the name.
      const trailing = marks.filter((mark) => 'bv'.includes(mark.meaning) && mark.start > from + 2 && mark.end === from + listed[1].length && /\s$/u.test(source.slice(0, mark.start))).map((mark) => mark.start);
      const text = source.slice(from, Math.min(from + listed[1].length, ...trailing)).trimEnd(); if (nameAlone(from, text)) offer(from, from + text.length, 12);
    }
    // "Tankkasit 72,35 eurolla ¦ NESTE VANTAA, kortti *1674": the sum in the title, and beneath it the shop and the card.
    const under = beneath && principal.end <= beneath ? /^\s*([^\n,،、፣:;|]{2,60}?)\s?[,،、፣]\s*/u.exec(source.slice(beneath)) : null;
    if (under && (marks.some((mark) => 'CN'.includes(mark.meaning) && mark.start === beneath + under[0].length) || /^(?:UPI|QR|NFC|(?:apple|google|samsung)\s?pay|\d{1,2}[:.]\d{2}(?!\d))/iu.test(source.slice(beneath + under[0].length)))) {
      const from = beneath + under[0].indexOf(under[1]); if (nameAlone(from, under[1])) offer(from, from + under[1].length, 12);
    }
  }
  for (const field of source.matchAll(SHOPS_FIELD)) { const from = field.index! + field[0].lastIndexOf(field[1]); if (/\p{L}/u.test(field[1])) offer(from, from + field[1].trimEnd().length, 40); }
  names.forEach((name, at) => {
    const text = source.slice(name.start, name.end);
    // "5 000 Ft-ot": the amount with a Hungarian ending is not a shop.
    if (name.start <= principal.from && name.end >= principal.to) return;
    // A masked customer: "김*수", "J*** D***".
    const brand = isKnownShop(reading, name);
    // "(CB Bank)", "Simpan SMS", "ke KK **4417": the bank by itself, the message and the card are no shops.
    if ((reading.marks.some((mark) => mark.meaning === 'C' && mark.start === name.start && mark.end === name.end) && /^\s?[*•xX.#…]+\s?\d{3,4}/.test(source.slice(name.end)))) return;
    if (!brand && (/(?<!\p{L})(?:otp|cvv|pin|password)\d*(?!\p{L})/iu.test(text) || (letters(text) > 2 && new Set(text.toLowerCase().replace(/[^\p{L}]/gu, '')).size < 2))) return;
    if (!brand && !DOMAIN.test(text) && (/^\p{L}\*+\p{L}{1,3}$/u.test(text) || /\*{2,}/.test(text) || /\*\d{3,}/.test(text) || /^(?=(?:.*\d){2})(?=.*\p{Lu})[\p{Lu}\d.]{8,}$/u.test(text) || /^[\p{Lu}\d.]*\d{4,}[\p{Lu}\d.]*$/u.test(text))) return;
    // "debited from HDFC Bank XX2211": whose account it is, not who was paid.
    if (!brand && reading.tail && name.end <= reading.tail.start && /^\s?[*xX•.·-]{0,12}$/.test(source.slice(name.end, reading.tail.start)) && text.split(/[\s-]+/).some((word) => BANK_WORD.test(word))) return;
    // "Gold MC World (***1234)" over "Northshop": the card has a line of its own, and the shop the next one.
    if (!brand && /^(?:\s[\p{L}\p{M}\d]+){0,3}\s?[(（]\s?[*•xX]{2,}\s?\d{3,4}\s?[)）]\s*\n\s*\p{L}[^\n:]{1,40}\n/u.test(source.slice(name.end))) return;
    // "WALGREENS, Jersey City, NJ": only the first of a list is the shop.
    const chained = (first: Name | undefined, second: Name | undefined): boolean => !!first && !!second && /^\s?,\s?$/.test(source.slice(first.end, second.start));
    if (chained(names[at - 1], name) && !(names[at - 1].shouted && name.shouted && /(?:external|settlement|debit|credit)/i.test(source.slice(names[at - 1].start, names[at - 1].end)))) return;
    let reach = at; while (chained(names[reach], names[reach + 1])) reach += 1;
    const until = names[reach].end;
    const left = source.slice(0, name.start); const right = source.slice(name.end);
    // "MAGAZIN 5449>SAMARA RU": the town behind the shop. "at Shop in 000-00000000 USA for $9.00", too.
    if (names[at - 1] && /^\s?>\s?$/.test(source.slice(names[at - 1].end, name.start))) return;
    if (!credit && /(?<!\p{L})at\s[^\n,.;]{2,40}?\sin\s(?:[\d-]+\s)?$/iu.test(left)) return;
    if (GREETED.test(left)) return;
    // "Dana sebesar Rp84.900 telah dikembalikan": Indonesian for "funds", not the wallet of that name.
    if (/^dana$/iu.test(text) && /^\s(?:sebesar|sejumlah|senilai)(?!\p{L})/iu.test(right)) return;
    if (PHONE_WALLET.test(text)) return;
    // "settled via ComBank Digital": the bank's own app.
    if (/bank/iu.test(text) && /(?<!\p{L})(?:via|through|using|melalui|mediante|durch|über|door|przez|prin|através d[eo])\s$/iu.test(left)) return;
    // "paid S$7.50 to Ya Kun Kaya Toast with GrabPay": what it was paid with. "Thank you for banking with CBE!", "من محفظة فودافون كاش".
    if (WALLET_NAME.test(text) && /(?<!\p{L})(?:with|via|using|by|through|pakai|dengan|guna|menggunakan|melalui|con|mit|avec|com|qua|bằng|gamit ang)\s$/iu.test(left)) return;
    if (/(?<!\p{L})bank(?:ing|ed)?\swith\s$/iu.test(left) || /^محفظ[ةه](?!\p{L})/u.test(text)) return;
    // "تابع كل مصروفاتك … على أبلكيشن أنا فودافون http://…": a later sentence that leads to a link.
    if (name.start > principal.end && /[.!?؟]\s/.test(source.slice(principal.end, name.start)) && (/^[^\n]{0,60}?(?:https?:\/\/|www\.)/i.test(right) ||
      // The same with the link on the next line, in letters that know no capitals: four words and more are a sentence.
      (!name.cased && text.trim().split(/\s+/).length > 3 && /^[^\n\p{L}]{0,6}\n\s*(?:https?:\/\/|www\.)/iu.test(right)))) return;
    // "Si no la reconoce, bloqueela en CaixaBankNow": what to do about it, in a later sentence.
    const sentence = name.start > principal.end ? Math.max(...[...source.slice(principal.end, name.start).matchAll(/[.!?]\s+/g)].map((stop) => principal.end + stop.index + stop[0].length), 0) : 0;
    if (sentence && marks.some((mark) => mark.meaning === 'I' && mark.start >= sentence && mark.start <= sentence + 2 && mark.end <= name.start)) return;
    // "رصيد حسابك في فودافون كاش الحالي 2236": the wallet the balance stands in, not who was paid.
    if (marks.some((mark) => 'BA'.includes(mark.meaning) && mark.start >= principal.end && mark.end <= name.start && !/[\d\n;.]/.test(source.slice(mark.end, name.start)))) return;
    const lineFrom = source.lastIndexOf('\n', name.start - 1) + 1; const lineTo = source.indexOf('\n', name.end); const lineEnd = lineTo < 0 ? source.length : lineTo;
    let score = 0;
    // "ENEO accuse réception de votre règlement de 9 870 FCFA par MTN MoMo": who says that it was paid.
    if (!credit && reading.receipt && marks.some((mark) => mark.meaning === 'Y' && mark.start >= name.end && HAS_ONLY.test(source.slice(name.end, mark.start)))) score += 14;
    // "… made at TARGET on card 4321. View details at citi.com": a later sentence's address is the bank's own page.
    const straight = name.start >= principal.end && !/[\p{L}\d]/u.test(source.slice(principal.end, name.start).replace(/^[元圓圆]整?/u, ''));
    if (DOMAIN.test(text) && name.start > principal.end && !straight && /(?<!(?<!\p{L})(?:[Nn][oOrR]|[Nn]um|NUM|[Aa]\/?[Cc]))[.!?]\s(?!\p{Ll})/u.test(source.slice(principal.end, name.start))) score -= 9;
    // "You spent €54.20 in SuperValu"
    if (!credit && /^\s+in\s+$/.test(source.slice(principal.end, name.start))) score += 6;
    // "704412 - Kaldis", "255762***118 - HAMISI": the number before a name is its till or telephone.
    let from = name.start;
    const till = /(?:(?<![\p{L}\d*•●·xX#.])|(?<=\p{L})(?=[*•●·#]))(?:[*•●·xX#.\d]*\d[*•●·xX#.\d]*\d)[\s,:–-]{1,3}$/u.exec(left);
    if (till && !money.some((figure) => figure.end > till.index && figure.start < name.start)) from = till.index;
    // "para a EDM", "de la GRANJA": one small article may stand between.
    const article = /(?:^|\s)(?:the|a|o|as|os|la|le|el|los|las|les|il|lo|de|den|der|dem|das|al|no\([ao]\)|na?\([ao]\)|\([ao]\))\s$/iu.exec(source.slice(0, from));
    const cueAt = (to: number): WorldMark[] => { const near = marks.filter((mark) => mark.end <= to + 1 && mark.end > to - 26 && empty(mark.end + (POLITE_END.exec(source.slice(mark.end, to))?.[0].length ?? 0), to)); const last = Math.max(0, ...near.map((mark) => mark.end)); return near.filter((mark) => mark.end === last && !('CN'.includes(mark.meaning) && near.some((other) => other.end === last && other.start < mark.start && 'pdn'.includes(other.meaning)))); };
    let cue = cueAt(from); if (!cue.length && article) cue = cueAt(article.index + 1);
    const has = (list: readonly WorldMark[], meanings: string): boolean => list.some((mark) => meanings.includes(mark.meaning));
    // "ከ Commercial Bank of Ethiopia ወደ ቴሌብር አካውንትዎ 0911000000 - ABEBE KEBEDE": the reader's own account, telephone and name.
    if (credit && till && from < name.start && has(cue, 'N') && !has(cue, 'mgo') && /[-–]\s?$/.test(source.slice(from, name.start)) && names.some((other) => other !== name && other.end <= from)) return;
    const label = source.slice(0, from);
    // "Automatische incasso van JUMBO", "Prélèvement de 45,60 € de CARREFOUR": who collects stands behind "from".
    const collects = !credit && (reading.family === 'utility' || reading.family === 'recurring-payment') && has(cue, 'g') && !has(cue, 'mo');
    // "Αγορά 12,40 € από Καφέ Αθήνα", "Zakup od ALLEGRO": bought from it.
    const boughtThere = !credit && reading.family === 'purchase' && has(cue, 'g') && !has(cue, 'mo') && marks.some((mark) => mark.meaning === 'p' && BOUGHT.test(foldText(source.slice(mark.start, mark.end))));
    const direct = collects || boughtThere || has(cue, credit ? 'mg' : 'mo'); const towards = has(cue, 'o') || (has(cue, 'm') && !has(cue, 'g'));
    // "SD 2,310,000VND. Ref HIGHLANDS COFFEE": words where a number would stand.
    const cited = has(cue, 'R') && !credit && name.shouted && name.words > 1 && !/\d/.test(text);
    // "See it at discover.com/activity": a page of the bank's, not a shop.
    if (DOMAIN.test(text) && (/^\//.test(right) || /^[\p{Ll}\d.-]+\.\p{Ll}{2,}\//u.test(text))) return;
    if (!direct && text.split(/[\/\s-]+/).every((word) => BANK_WORD.test(word))) return;
    // "Новая покупка", "Yeni harcama": no shop is called "New" unless a word leads to it.
    if (!direct && !name.shouted && text.split(/\s+/).every(isSmallTalk)) return;
    if (letters(text) < (/^[\p{Script=Han}\p{Script=Hangul}]+$/u.test(text) ? 2 : 3) && !brand && !/[&\d]/.test(text) && !direct && !SHOP_FIELD.test(label)) return;
    const nearby = marks.filter((mark) => mark.start >= until && mark.start < until + 24 && NEAR_NEXT.test(source.slice(until, mark.start))).sort((a, b) => a.start - b.start);
    const next = nearby.find((mark) => 'dcjitrnhZzpvbk'.includes(mark.meaning) && !LEADS_IN.test(source.slice(mark.start, mark.end))) ?? nearby.find((mark) => !'ji'.includes(mark.meaning));
    if (SHOP_FIELD.test(label)) score += 14;
    // "Zwrot 145,60 zł z ALLEGRO": whoever a refund comes from is the shop.
    else if (credit && reading.family === 'refund' && name.start >= principal.end && REFUNDED_BY.test(label)) score += 8;
    // "318.60UAH Продукти: АТБ, Дніпро"
    else if (name.start > principal.end && !/[\p{L}\d]/u.test(source.slice(0, principal.start)) && SHOP_KIND.exec(source.slice(principal.end))?.[0].length === name.start - principal.end) score += 10;
    // "CB DARTY 12/10 45,60 €": the day may stand between the shop and the amount.
    const before = until <= principal.start && /^(?:[^\p{L}\d]|#?\d{1,5}(?=\s))*(?:(?:valor|por|for|de|importe|suma|summa|sum|na summu|на сумму|v sume|w kwocie|iznos)\s)?$/iu.test(withoutDays(source.slice(until, principal.start)));
    if (/(?:^|\s)لـ$/u.test(label) || (!credit && /[\d元圓圆]\s?[予給给畀俾]\s?$/u.test(label))) score += 8;
    // "A refund of 40,00 EUR for your payment in TREN DEL SUR".
    if (credit && reading.family === 'refund' && /(?<!\p{L})(?:your|tu|votre|ihre?|deine?|il tuo|sua)\s(?:payment|purchase|order|compra|pago|achat|paiement|zahlung|einkauf|acquisto)\s(?:in|at|en|em|chez|bei|da|a)\s$/iu.test(label)) score += 6;
    if (has(cue, 'm')) score += (credit ? 6 : 10) - (/\bin\s*$/i.test(label) ? 6 : 0);
    else if (collects || boughtThere || has(cue, credit ? 'g' : 'o')) score += 8;
    else if (has(cue, credit ? 'o' : 'g')) score += credit ? -4 : DOMAIN.test(text) && /(?:purchase|bought|compra|achat|gekauft|einkauf|شراء)/iu.test(source) ? 6 : 3;
    else if (cited) score += 5;
    else if (has(cue, 'CN') && from < name.start) score += 4;
    // "Kartınız MİGROS işyerinde": the word behind the name says that it is a shop.
    else if (has(cue, 'CN')) score -= /[:\n,;.(]/.test(source.slice(cue[0].end, name.start)) || before || /^\s(?:i[sş]yerin|ma[gğ]azas)/iu.test(right) || (next && 'dcrt'.includes(next.meaning)) ? 0 : 5;
    else if (has(cue, 'dcnhpbvutrsjikqzZ')) score += /^\s?[!.:]/.test(right) && !name.shouted && until < principal.start && !(empty(until, lineEnd) && lineFrom > 0 && empty(lineFrom, Math.min(...cue.map((mark) => mark.start)))) ? 1 : 5;
    // Arabic and Hebrew have no capitals: only a word that points at a name, or a line of its own, makes one.
    const pointed = name.cased || AFTER_NAME.test(right) || SHOP_FIELD.test(label) || nearby.some((mark) => mark.meaning === 'b') || !/[\u0590-\u06ff\u0900-\u0dff\u1200-\u139f]/.test(text) || has(cue, 'mogbv') || (lineFrom > 0 && empty(lineFrom, name.start)) ||
      // "₪12.50 שופרסל כרטיס *5678"
      (straight && marks.some((mark) => 'CN'.includes(mark.meaning) && mark.start >= name.end && /^[ \u00a0]?$/.test(source.slice(name.end, mark.start)) && /^\s?[*•●·xX#.…-]{0,8}\s?\d{3,6}(?!\d)/u.test(source.slice(mark.end))));
    if (!pointed) return;
    // "debited £15.99 for Netflix": a word written like any other needs to be a shop we know.
    if (FOR_WORDS.test(label.slice(-24))) score += name.cased && (isBrandName(text) || tradesOf(text).length > 0) ? 5.5 : 4;
    // "afgeschreven door Vattenfall", "prélevé par Orange Bank", "abgebucht von Klarna": who took the money.
    if (!credit && name.cased && marks.some((mark) => mark.meaning === 'd' && mark.end < name.start && TAKEN_BY.test(source.slice(mark.end, name.start)))) score += 8;
    if (AFTER_NAME.test(right) || /['’](?:de|da|den|dan|te|ta|ten|tan|d[əa]n?|t[əa]n?)$/iu.test(text)) score += 7;
    if (/^\s@\s/.test(right)) score += 8;
    // "on your SUPERBALIST order", "Votre facture REDAL".
    if (/^\s(?:order|subscription|bill|membership|purchase|abonnement|account top-?up)(?!\p{L})/iu.test(right) && /\b(?:your|the)\s$/i.test(left)) score += 6;
    if (money.some((figure) => name.start >= figure.end && !/[\p{L}\d]/u.test(source.slice(figure.end, name.start).replace(/\([^)]{3,24}\)/, '')))) score += direct ? 1 : 6;
    else if (before || money.some((figure) => until <= figure.start && /^(?:[^\p{L}\d]|#?\d{1,5}(?=\s))*$/u.test(source.slice(until, figure.start)))) score += direct || (!name.cased && !cue.length && !empty(lineFrom, name.start)) ? 1 : 5 + (empty(0, name.start) ? 1 : 0);
    // "東京ガス 8,914円 振替済", "横浜市水道局への3,420円": its own last word says that it is a business.
    const trading = !name.cased && A_BUSINESS.test(text);
    if (trading && money.some((figure) => figure.start >= until && /^[^\p{L}\d]*(?:への|に|で|の)?[^\p{L}\d]*$/u.test(source.slice(until, figure.start)))) score += 5;
    if (next) {
      if ('dcjitrnhZzp'.includes(next.meaning)) score += name.cased ? 4 + (empty(0, name.start) ? 1 : 0) : 0;
      if ('dcjitrnZzpvbk'.includes(next.meaning) && money.some((figure) => figure.start >= next.end && /^[^\p{L}\d]*(?:\p{Ll}{1,8}[^\p{L}\d]*)?$/u.test(source.slice(next.end, figure.start)))) score += 'vbk'.includes(next.meaning) ? 5 : 3;
      if ('SB'.includes(next.meaning) && !name.cased) score += 2;
      // "Netflix abunəliyi yeniləndi", "MVM Next számla kiegyenlítve": whose subscription, whose bill.
      if ('vb'.includes(next.meaning) && !credit && name.cased && (empty(0, name.start) || (!!reading.titleEnd && name.start >= reading.titleEnd && empty(reading.titleEnd, name.start)))) score += 5;
    }
    // An Armenian sentence ends in what looks like a colon: "… SAS-ում: Քարտ *1234".
    const labelled = /^\s?[:：]/.test(right) && !(/\p{Script=Armenian}/u.test(source) && /^:\s+\p{Lu}/u.test(right));
    if (lineFrom > 0 && empty(lineFrom, name.start) && !labelled) score += empty(until, lineEnd) ? 5 : 2;
    const day = /[\s;,|/)"'“«-]*$/u.exec(left)!.index; if (day > 0 && busy[day - 1] === 2) score += !name.cased && empty(until, source.length) ? 6 : 4;
    if (name.shouted) score += 1.5; if (name.words > 1) score += 0.5; if (DOMAIN.test(text)) score += name.start > principal.end && /^\s\p{L}{1,5}\s$/u.test(source.slice(principal.end, name.start)) ? 5 : 2;
    // "35.000 XAF TRADEX BEL-AIR 02/04/26 14:09 CARTE 4821 SG CAMEROUN": last of all, behind the card, the bank signs.
    if (!credit && reading.tail && name.start > reading.tail.end && empty(reading.tail.end, name.start) && empty(until, source.length) && names.some((other) => other !== name && money.some((figure) => other.start >= figure.end && empty(figure.end, other.start)))) score -= 6;
    // "mBank: …", "BNZ: SALARY …": who sent the alert. "Summa: 639,00": a label.
    // "Blue Door Books: $12.40 on card ending 1234": a business opens the line, and its sum follows.
    // "Northshop: -£12.40": a sign in front of the sum, and a name in front of the sign.
    const opensItsLine = labelled && empty(0, name.start) && empty(until, principal.start) && (!!reading.tail || reading.family === 'purchase' || principal.sign !== 0) && financeName(text) === null &&
      (brand || isBrandName(text) || name.words > 1 || tradesOf(text).length > 0 || (principal.sign !== 0 && name.cased && letters(text) >= 4 && !isSmallTalk(text) && !AMOUNT_LABEL.test(`${text}: `)));
    if (labelled && !opensItsLine && /^[^\p{L}\d]*(?:(?:from|de|von|van|da)\s)?$/iu.test(left)) return;
    // "Wissol საბურთალო: საწვავი 80.00 ლარი": what a filling station sells, behind its name.
    if (labelled && FUEL.test(right)) score += 12;
    else if (opensItsLine) score += 5;
    else if (labelled && empty(0, name.start)) score -= 14; else if (labelled && !direct && !(has(cue, credit && reading.family === 'refund' ? 'rhzZMx' : 'bvprtdnzZMx') && /^\s?$/.test(source.slice(cue[0].end, name.start)))) return;
    // "مبلغ 1500 SAR": a word that opens a line and carries its figure is a label.
    if (!trading && !name.cased && lineFrom > 0 && empty(lineFrom, name.start) && !empty(until, lineEnd) && !cue.length) return;
    else if (empty(0, name.start) && /^\s?[-–.\]】]/u.test(right) && !/^[-–](?!\p{Script=Latin})\p{L}/u.test(right) && name.start < principal.start) score -= 6;
    // "Paid ₹250 to Big Bazaar from HDFC Bank": the reader's own bank.
    if (!credit && has(cue, 'g') && reading.family !== 'cash-withdrawal' && /bank(?!\p{L})/iu.test(text) && names.some((other) => other !== name && marks.some((mark) => mark.meaning === 'o' && mark.end <= other.start && empty(mark.end, other.start)))) score -= 9;
    // "with FNB Visa", "from HDFC Bank A/C": the bank that issued the card.
    const issued = !name.cased ? undefined : marks.find((mark) => 'CN'.includes(mark.meaning) && !marks.some((other) => 'bv'.includes(other.meaning) && other.start === mark.start && other.end >= mark.end) && mark.start >= name.end && /^[ \u00a0]?$/.test(source.slice(name.end, mark.start)) && !LEADS_IN.test(source.slice(mark.start, mark.end)));
    const byCard = issued && !/^(?:card|visa|master|debit|credit|bank|carte|tarjeta|cart|kreditkarte)/i.test(source.slice(issued.start, issued.end));
    // "MONOPRIX Carte 1234": in these languages the bank's name follows the word for card.
    const cardFirst = issued && /^(?:carte|carta|tarjeta|cart[aã]o|cardul|kart[aąyou])(?!\p{L})/iu.test(source.slice(issued.start, issued.end)) && !(has(cue, 'g') || /(?:^|\s)(?:avec|con|com|z|s|cu)\s(?:\p{L}{2,5}\s)?$/iu.test(label));
    // "purchase at SPINNEYS card 1234": "at" leads to a shop, never to the bank.
    // So does "for", to a shop we know: "debited for COLES 4321 card 1234".
    const atShop = /(?:^|\s)(?:at|@|chez|presso|bei|hos|لدى|لدي|عند)\s$/iu.test(label) || (/(?:^|\s)من\s$/u.test(label) && /^[\p{Script=Latin}]/u.test(text) && !CARD_NAME.test(text) && financeName(text) === null) || (/(?:^|\s)(?:for|por|para|pour|f[uü]r|за)\s$/iu.test(label) && name.cased && isBrandName(text.replace(/\s\d+$/, '')) && financeName(text) === null);
    // "45.00 AZN BRAVO SUPERMARKET kart *1234": straight behind the amount, and a shop by its own words.
    const trades = !!issued && money.some((figure) => name.start >= figure.end && !/[\p{L}\d]/u.test(source.slice(figure.end, name.start))) && tradesOf(text).length > 0;
    // "Kartenzahlung 45,60 € EURONICS Karte *1234", "12.10.2026 € 12,30 BILLA Karte *5678": between the amount and the card's own digits stands the shop.
    const between = !!issued && /^\s?(?:n[ro°º]?\.?\s?)?(?:ending\s(?:in\s)?)?[*•●·xX#.…-]*\s?\d{3,6}(?!\d)/iu.test(source.slice(issued.end)) && !CARD_NAME.test(text) &&
      // …"K45.60 purchase SVS WAIGANI card *1234", too.
      money.some((figure) => name.start >= figure.end && (!/[\p{L}\d]/u.test(withoutDays(source.slice(figure.end, name.start))) || (has(cue, 'pn') && !/[\p{L}\d]/u.test(source.slice(figure.end, Math.min(...cue.map((mark) => mark.start))))))) &&
      (reading.shops.some((shop) => shop.start <= name.start && shop.end >= name.end) || /^bónus$/iu.test(text) || financeName(text) === null);
    if ((issued && !cardFirst && !atShop && !trades && !between && !(direct && towards && (issued.meaning === 'N' || byCard))) || /^[ \u00a0]?(?:bank|banka|visa|mastercard|debit|credit|wallet)\b/i.test(right)) score -= 9;
    // What follows the balance or a telephone line is the bank talking about itself.
    if (reading.balance && name.start > reading.balance.end) {
      const since = source.slice(reading.balance.end, name.start);
      if (/[.!?]\s/.test(since)) score -= cited || straight ? 0 : 5; else if (!/[\p{L}\d]/u.test(since)) score += 4;
    }
    if (/(?<!\p{L})(?:call|sms|dial|tel(?:e(?:f|ph)\p{L}*)?|(?<!sans\s)contact(?!l|o(?!\p{L}))\p{L}*|visit|reply|info\p{L}*|hotline|ligue|llame|appelez)(?!\p{L})[\s.:]*(?:\S+\s){0,3}$/iu.test(left.slice(-40))) score -= 6;
    score -= Math.min(2, Math.max(0, name.start - principal.end - 40) / 80);
    offer(name.start, name.end, score);
  });
  // "… autorizacija od 50,00 EUR na pumpi JUGOPETROL BAR, kartica *8094.": the only words in capitals, in a sentence that writes its own small.
  // Cash, fees and phone credit have a title of their own, and no shop.
  if (!best && (!credit || reading.family === 'refund') && ['purchase', 'unknown', 'utility', 'recurring-payment', 'refund'].includes(reading.family) && !marks.some((mark) => 'af'.includes(mark.meaning)) && (source.match(/\p{Ll}/gu) ?? []).length >= 16) {
    const loud = names.filter((name) => { const text = source.slice(name.start, name.end); return name.shouted && text === text.toUpperCase() && (name.words > 1 || letters(text) >= 6) && !/bank|card|karta|\bBRANCH$|x{3,}|^SMS\b/iu.test(text) && !text.split(/[\s/-]+/).some((word) => BANK_WORD.test(word)) && !DOMAIN.test(text) &&
      // "AB1CD2EF3G confirmed.", "SMS BLOCK 123", "A/C xxxxxx2211 of HARBOUR ROAD KHI", "in CHISINAU": a reference, an order, the reader's branch, a town.
      !text.split(/\s+/).some((word) => /\p{L}/u.test(word) && /\d/.test(word) && word.length >= 8) && !/(?<!\p{L})(?:sms|text|send|reply|call|in|в|v|w|en|em|à|a|of)\s$/iu.test(source.slice(0, name.start)) &&
      !marks.some((mark) => 'CN'.includes(mark.meaning) && mark.start >= name.end && /^[ \u00a0]?$/.test(source.slice(name.end, mark.start))) && !/^\s?[:：]/.test(source.slice(name.end)) && !/^\s(?:bank|card|visa)(?!\p{L})/iu.test(source.slice(name.end)) && !GREETED.test(source.slice(0, name.start)); });
    if (loud.length === 1 && loud[0].start < principal.end + 80) offer(loud[0].start, loud[0].end, 5);
  }
  // "Desc: POS/WEB PURCHASE TRANSACTION -SHOPRITE IKEJA": what the channel words leave.
  const remark = /(?<!\p{L})(?:desc(?:ription)?|des|narration|narrative|narr|details|remarks?|nd|n[oộ]i dung|الوصف|البيان|descripci[oó]n|detalle|libell[ée]|keterangan|berita|a[çc][ıi]klama|motif)\s?[:：]\s*([^\n;]{3,80})/iu.exec(source);
  if (remark) {
    const from = remark.index + remark[0].length - remark[1].length; const inside = names.filter((name) => name.start >= from && name.end <= from + remark[1].length && !/^\p{L}{1,4}$/u.test(source.slice(name.start, name.end)));
    const last = inside.filter((name) => letters(source.slice(name.start, name.end)) >= 4 && !/^(?:failed|web|transaction|reversal|payment|transfer|external|settlement)$/i.test(source.slice(name.start, name.end)))[0];
    if (last) offer(last.start, last.end, 7);
  }
  const found = best as { start: number; end: number; score: number } | null;
  if (!found) return null;
  let { start, end } = found;
  // "RU/MOSCOW/VKUSVILL", "NIP/OPY/BLESSING EFFIONG/Rent bal", "105100000731904-GRATIS": the name inside a path. "NETTO A/S" and "M/S KUMAR" are none.
  const parts = source.slice(start, end).split(/(?<!(?<!\p{L})\p{L})\/|\/(?!\p{L}(?!\p{L}))/u);
  if (parts.length > 1) {
    // "CVS/PHARMACY #02301", "EXXON/MOBIL": the part everybody knows.
    let from = start; const known = parts.findIndex((part) => { const at = from; from += part.length + 1; return isKnownShop(reading, { start: at, end: at + part.length }); });
    const kept = known >= 0 ? known : parts.length === 3 && /^\p{Lu}{2,3}$/u.test(parts[0]) && !/^(?:POS|NIP|UPI|MOB|WEB)$/.test(parts[1]) && /^\p{Lu}{4,}$/u.test(parts[1]) ? 2 : parts.findIndex((part) => letters(part) >= 4 || /\s/.test(part));
    if (kept > 0) { start += parts.slice(0, kept).join('/').length + 1; end = start + parts[kept].length; } else if (kept === 0) end = start + parts[0].length;
  }
  const place = source.slice(start, end).indexOf('>'); if (place > 3) end = start + place;
  // "POS PURCHASE SHOPRITE", but "POS MALAYSIA" and "WEB DE" are the shops.
  const channel = isKnownShop(reading, { start, end }) ? null : /^(?:\d{3,}-(?=\p{L})|(?:pos|web|ecom|visa|nip|mob|trf|pmt|transfer|purchase|payment|ftx?|upi|eftpos|cb|tpe)[\s*:-]+(?=\p{L}{2}))+/iu.exec(source.slice(start, end));
  if (channel) start += channel[0].length;
  const itself = APP_ITSELF.exec(source.slice(start, end)); if (itself) end = start + itself[1].length;
  const app = APP_NAME.exec(source.slice(start, end)); if (app) start += app[0].length;
  // "مفوتر: 413 ايجار", "Biller: 004 STC": the biller's number in the bill system.
  const code = /(?:مفوتر|biller)\s?[:：]?\s*$/iu.test(source.slice(0, start)) ? /^\d{2,4}\s?[-–]?\s?(?=\p{L}{2})/u.exec(source.slice(start, end)) : null; if (code) start += code[0].length;
  end -= hungEnding(source.slice(start, end), source);
  end -= TRAILING.exec(source.slice(start, end))?.[0].length ?? 0;
  // "Turkcell 0532 *** ** 19", "Viva 094 ***-*17": the phone company, and the telephone.
  if (/^[ \u00a0]?(?:[*•xX]{2,}|[\d-]*\d[\d-]*[*•xX]|\d{3,}(?:-\d+)?(?!\d|[.,:]\d))/.test(source.slice(end))) end -= /(?<=\p{L}{2})\s\+?\d{2,5}$/u.exec(source.slice(start, end))?.[0].length ?? 0;
  const text = source.slice(start, end).replace(/['’](?:de|da|den|dan|te|ta|ten|tan|e|a|ye|ya|nin|n[ıi]n|in|[ıi]n)$/u, '').trim();
  return letters(text) < 2 && !SHORT_BRAND.test(text) && !isKnownShop(reading, { start, end: start + text.length }) ? null : { text, start, end: start + text.length };
};
/** Several rules ask the same of one message. The answer is worked out once and lives as long as the message's reading does. */
const oncePerReading = <T,>(answer: (source: string, reading: WorldReading) => T): ((source: string, reading: WorldReading) => T) => {
  const known = new WeakMap<WorldReading, { source: string; answer: T }>();
  return (source, reading) => {
    const kept = known.get(reading);
    if (kept?.source === source) return kept.answer;
    const found = answer(source, reading);
    known.set(reading, { source, answer: found });
    return found;
  };
};
const shopNamed = oncePerReading((source, reading) => shopNamedIn(source, reading));
export const readWorldMerchant = (message: string, reading: WorldReading, explain?: (text: string, score: number) => void): WorldName | null =>
  (explain ? shopNamedIn(message, reading, explain) : shopNamed(message, reading));

/** "Joint · YouTube" over "€81.55 spent", "Joint · Sol Supermercados" over "Anna spent 43,19 €": which account, then the shop. */
const WHICH_ACCOUNT = /^(?:joint|shared|gemeinsam\p{L}*|commun\p{L}*|conjunt[oa]|cointestat[oa]|congiunt[oa]|gezamenlijk\p{L}*|wsp[óo]ln\p{L}*|comun\p{L}*|business|personal|pro)\s?[·•]\s?(?=[\p{L}\d])/iu;
/** The words of a notification's title that say what happened, not where: "Card used", "Paiement effectué". */
const PLAIN_TITLE = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} &'’´`.+/@()-]*$/u;
/**
 * The shop in a notification's own title: "Sainsbury's" over "Paid £12.34", "50嵐" over "使用 Visa •••• 5508 支付 NT$65.00".
 * Only the phone knows where the title ends, and only a plain name is one: no figure, no known word, no bank.
 */
const titleName = (source: string, title: string | undefined, brand?: (name: string) => boolean): WorldName | null => {
  const text = (title ?? '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.)]+$/gu, '');
  const start = text ? source.indexOf(text) : -1; const words = text.split(/\s+/);
  if (start < 0 || start > 8 || !/\p{L}/u.test(text) || text.length < 2 || text.length > 60 || words.length > 7 || !PLAIN_TITLE.test(text) || /[!?]\s*$/.test(title ?? '') || WHO_WRITES.test(`${text}\n`)) return null;
  // "New Balance", "Card Factory": plain words, and a shop everybody knows.
  // "Payment returned", "Transfer Reversed": what happened to the payment, and nobody's name.
  // "That was fast": a sentence, with its verb in small letters. "The Cat Is Fat" is a name.
  if ((words.some((word) => BANK_WORD.test(word) || CURRENCY_CODES.has(word)) || words.every((word) => COMMON_WORD.test(word)) || titleUndoes(text) || /\s(?:is|was|are|were|has|have)\s/.test(text)) && !brand?.(text)) return null;
  return { text, start, end: start + text.length };
};
const titledShop = (source: string, reading: WorldReading, title: string | undefined, wallet = false): WorldName | null => {
  const found = titleName(source, title, (name) => reading.shops.some(({ start, end }) => source.slice(start, end).includes(name)));
  if (!found || !reading.principal || reading.figures.some(({ figure }) => figure.start < found.end && figure.unit !== null)) return null;
  const { text, start, end } = found;
  if (text.split(/\s+/).every((word) => YOU.has(word.toLowerCase()) || JOINS.test(word) || isSmallTalk(word))) return null;
  const said = reading.marks.filter((mark) => mark.start < end && mark.end > start && !'mgoe'.includes(mark.meaning));
  // "TfL Travel Charge" over "£2.80 with Visa •••• 0417": the phone's own wallet always titles a tap with the shop, so one
  // word of its own is enough there.
  const ownWord = wallet && [...text.matchAll(/[\p{L}\p{M}\d&'’.-]+/gu)].some((word) => letterCount(word[0]) > 1 && !COMMON_WORD.test(word[0]) && !isSmallTalk(word[0]) &&
    !said.some((mark) => mark.start < start + word.index + word[0].length && mark.end > start + word.index));
  return said.length && !ownWord ? null : { text, start, end };
};
/** Whether a notice's title is a plain name, "Tesco", "Sam", "Daily Mail": no figure, no bank and no word of payments. */
export const worldTitleIsName = (source: string, title: string, context: WorldEventContext): boolean => {
  const reading = worldReading(source, context);
  return !!reading && titledShop(source, reading, title) !== null;
};
/** Whether a notice, read with its heading, is one to ask about: "Refund posted" over "Your card was charged $24.86 at …". */
export const worldDoubtsNotice = (source: string, context: WorldEventContext): boolean =>
  worldReading(source, context)?.why.some((reason) => DOUBTS.has(reason)) ?? false;
/**
 * "Blue Lantern Cafe" over "You paid £24.99 in London", "Carrefour" over "Paiement de 24,99 € à Lyon": the heading is a shop, and
 * what the text names behind "in" is none. The text without that place, or null.
 */
export const withoutTownBehind = (title: string, text: string, name: string, country: string): string | null => {
  const shop = (words: string): boolean => isBrandName(words, country) || tradesOf(words).length > 0;
  const at = text.toLowerCase().indexOf(name.toLowerCase());
  if (at < 0 || !shop(title) || shop(name)) return null;
  const lead = /(?<!\p{L})(?:in|à|a|em|en|i|w|we|v|ve|på|na|в|во|у)\s+$/iu.exec(text.slice(0, at));
  return lead && !/^\p{L}/u.test(text.slice(at + name.length)) ? `${text.slice(0, lead.index).trimEnd()}${text.slice(at + name.length)}` : null;
};
const letterCount = (text: string): number => (text.match(/\p{L}/gu) ?? []).length;
/** Names of cards that hold no bank's name: "Sapphire Preferred", "Visa Classic", "Tarjeta Oro". */
const CARD_PRODUCT = /(?<!\p{L})(?:visa|master\s?card|maestro|amex|american\s+express|discover|cards?|kart[aeıi]?|carte|carta|tarjeta|cart[ãa]o|kort|karty|kártya|карта|debit|credit|platinum|sapphire|freedom|quicksilver|venture|savor(?:one)?|(?:double|custom|active|blue)\s+cash|cash\s+rewards|bilt)(?!\p{L})/iu;
/** Whether a name is a card's own: "Sapphire Preferred", "Tarjeta Oro". */
export const namesACard = (name: string): boolean => CARD_PRODUCT.test(name);
/**
 * Apple Wallet's notice: the card or its bank in the title, below it the shop, and on the last line the sum. "BBVA" over "Ns*northshop / MXN 80.00",
 * "PKO Bank Polski" over "Glovo / 45,10 PLN". The phone was held to a till, and no word says so. A person's name there may be who sent it.
 */
const TAP_LINES = /^\s*([^\n]{2,60}?)\s*\n\s*[^\n]{2,40}?\s*$/u;
/** Curve's: "8.40€ - www.northshop.test" over "💳 My Card". */
const PAID_WITH = /^\s*[^\n]{1,24}?\s[-–—]\s([^\n]{2,90}?)\s*\n?\s*💳\s*[^\n]{1,40}\s*$/u;
const tapLine = (source: string, reading: WorldReading, { app, wallet, title, own, bank }: WorldEventContext): WorldName | null => {
  const above = title ?? own; const amount = reading.principal;
  const alone = PAID_WITH.exec(source);
  if (!(app || wallet) || !(above || alone) || !amount || amount.unit === null || amount.sign === 1 || reading.direction === 'credit' || !(reading.status === 'unknown' || MOVED.has(reading.status))) return null;
  // "Forthcoming card payment" names no card, though it holds the word.
  if (!alone && (!above || NO_BANK_CARD.test(above) || CONFIRMATION.test(above) || reading.why.some((reason) => reason === 'odd-heading' || reason === 'no-payment') || (!bank?.(above) && !CARD_PRODUCT.test(above)))) return null;
  const from = !alone && above && source.startsWith(above) ? above.length : 0; const paidWith = alone ?? PAID_WITH.exec(source.slice(from)); const lines = paidWith ?? TAP_LINES.exec(source.slice(from));
  if (!lines) return null;
  // "www.testshop.example     springfield     grc": the shop, and in columns behind it where it stands.
  const text = paidWith ? lines[1].split(/\s{2,}/)[0] : lines[1]; const start = from + lines[0].indexOf(lines[1]); const end = start + text.length;
  if (paidWith ? amount.end > start || /[\p{L}\d]/u.test(source.slice(from, amount.start) + source.slice(amount.end, start)) :
    amount.start < end || /[\p{L}\d]/u.test(source.slice(end, amount.start)) || /[\p{L}\d]/u.test(source.slice(amount.end))) return null;
  // "Transferencia", "Retiro de cajero", "Saldo": a line of the bank's own words is no shop.
  const said = [...text].filter((letter, at) => /\p{L}/u.test(letter) && reading.marks.some((mark) => mark.start <= start + at && mark.end > start + at)).length;
  return letterCount(text) < 2 || said * 2 >= letterCount(text) ||
    // "Cash Rewards Visa" is what the card is called, and no offer.
    reading.marks.some((mark) => 'XHFQDO'.includes(mark.meaning) || (mark.meaning === 'P' && mark.start >= from) || ('dchirskwTWYSVq'.includes(mark.meaning) && mark.end > start && mark.start < end)) || (namesAPerson(text) && !DOMAIN.test(text)) ? null : { text, start, end };
};
/** "0530 000 00 00 numaralı hatta", "เบอร์": the telephone that got the talk time sold nothing, and a number is no shop. */
const soldNothing = (text: string, airtime: boolean): boolean => /^\+?\p{Nd}[\p{Nd}\s()-]{7,}(?:\s\p{L}{2,12}){0,2}$/u.test(text) ||
  (/^\+?\p{Nd}[\p{Nd}\s()-]{7,}\s?\p{L}+[\p{M}\p{L}]*$/u.test(text) && !/\p{Script=Latin}|\p{Script=Cyrillic}|\p{Script=Greek}/u.test(text)) ||
  (airtime && (/\p{Nd}(?:[\s()-]{0,2}\p{Nd}){6,}/u.test(text) || /^(?:เบอร์|หมายเลข|ເບີ|លេខ|手机|手機|号码|號碼|電話番号|رقم|شماره)$/u.test(text)));
/** The name to show for a payment: the one its words point at, else the notification's title. */
const shopAt = (source: string, reading: WorldReading, title?: string, wallet = false): WorldName | null => {
  const titled = (): WorldName | null => (reading.direction === 'credit' && reading.family !== 'refund' ? null : titledShop(source, reading, title, wallet));
  if (wallet) return titled() ?? readWorldMerchant(source, reading);
  const account = title && reading.direction !== 'credit' ? WHICH_ACCOUNT.exec(title)?.[0].length ?? 0 : 0;
  if (title && account && source.startsWith(title)) return { text: title.slice(account).trim(), start: account, end: title.trimEnd().length };
  const read = readWorldMerchant(source, reading);
  // "Coffee Moffie" over "Telefonla ödədiniz: 4.60 AZN": the word that opens the sentence owes its capital to that.
  const opens = !!read && !!reading.titleEnd && read.start >= reading.titleEnd && !/[\p{L}\d]/u.test(source.slice(reading.titleEnd, read.start)) && /^\p{Lu}[\p{Ll}\p{M}’'-]+$/u.test(read.text) && /^\s\p{Ll}/u.test(source.slice(read.end)) && !isKnownShop(reading, read);
  const titleInstead = opens ? titled() : null; if (titleInstead) return titleInstead;
  // "Tre 3" over "499,00 kr betalat": the number is the shop's, too.
  const whole = read && /^\s\d{1,4}$/.test((title ?? '').slice(read.end)) && read.start === 0 ? titled() : null;
  return whole ?? read ?? titled();
};
const shopIn = (source: string, reading: WorldReading, title?: string, wallet = false): WorldName | null => {
  const name = shopAt(source, reading, title, wallet);
  return name && soldNothing(name.text, reading.why.includes('airtime')) ? null : name;
};

/* ── which day ──────────────────────────────────────────────────────────── */

/** Two of the same mark between three groups: "12/10/2026", "2026-10-12". */
const DIGIT_DAY = /(?<![\d]|\d[./-])(\d{1,4})([/.-])(\d{1,2})\2(\d{1,4})(?![\d]|[/.-]\d(?!\d?:\d))/g;
const CJK_DAY = /(?:(\d{2,4})年\s?)?(\d{1,2})[月월]\s?(\d{1,2})[日일]/g;
const DAY_MONTH = /(?<![\p{L}\d.,/])(\d{1,2})(?:st|nd|rd|th|\.|er|º)?[\s/-]?(?:de\s|of\s)?(\p{L}{3,12})\.?(?:[\s,/-]{0,2}(?:de\s|del\s)?(20\d{2}(?![\d:]|[.,]\d)|\d{2}(?![\d:.,])))?(?!\p{L})/giu;
const MONTH_DAY = /(?<!\p{L})(\p{L}{3,12})\.?\s{1,2}(\d{1,2})(?:st|nd|rd|th)?(?![\d:.,/]\d|\d)(?:,?\s(20\d{2}))?/giu;
/** "10/11 19:22", "le 12/10": two two-digit parts and no year. */
const SHORT_DAY = /(?<![A-Za-z\p{Sc}\d/]|\d[.,-]|\p{Sc}\s)(\d{2})(?:[/-](\d{2})(?![\d]|[/.-]\d|,\d{3}(?!\d)|\s?%)|\.(\d{2})(?=\.(?!\d)|\s\d{1,2}:\d{2}))/gu;
/** "med kort *1234 den 10.10", "am 12.10. bei REWE": a point between day and month, after a word that only leads to a day. */
const POINT_DAY = /(?<=(?<!\p{L})(?:den|d\.|am|vom|dne|dňa|dnia|dana|dan|kl\.|în data de|data|от|від)\s)(\d{1,2})\.(\d{1,2})(?![\d,]|\.\d|\s?[%\p{Sc}])/giu;
const IN_PARTS = /(?:cuota|parcela|taksit|inst(?:al)?l?ments?|emi|rat[aey]|payment|part|x)\s?[:#-]?\s?$/iu;
const isoDay = (year: number, month: number, day: number): string | null => {
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};
const daysApart = (a: string, b: string): number => (Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;
/** The years a printed year can mean: 26, 2026, Thai 2569 and 69, Taiwan's 115. */
const yearsOf = (printed: number): number[] => (printed >= 2400 && printed < 2700 ? [printed - 543] : printed >= 100 && printed < 200 ? [printed + 1911] : printed < 100 ? [2000 + printed, 1957 + printed] : [printed]);

/** The years of the 33-year cycle that have a day more. */
const SOLAR_LEAP = new Set([1, 5, 9, 13, 17, 22, 26, 30]);
/** A day of the solar calendar Iran and Afghanistan write: 1405/07/19 is 11 October 2026. Counted from the first of 1405. */
const solarDay = (year: number, month: number, day: number): string | null => {
  if (year < 1390 || year > 1450 || month < 1 || month > 12 || day < 1 || day > (month < 7 ? 31 : 30)) return null;
  let days = (month < 7 ? (month - 1) * 31 : 186 + (month - 7) * 30) + day - 1;
  for (let past = 1405; past < year; past += 1) days += SOLAR_LEAP.has(past % 33) ? 366 : 365;
  for (let past = year; past < 1405; past += 1) days -= SOLAR_LEAP.has(past % 33) ? 366 : 365;
  return new Date(Date.UTC(2026, 2, 21) + days * 86_400_000).toISOString().slice(0, 10);
};
/** Words only a Persian alert has: balance, withdrawal, deposit, purchase. */
const PERSIAN = /مانده|موجود[یي]|برداشت|وار[یي]ز|خر[یي]د/u;
/** "Date:", "Fecha:", "التاريخ:"; not "Due date:", "Value date:" or "Valid till date:". */
const DAY_LABEL = /(?<!\p{L}|(?<!\p{L})(?:due|expiry|value|valid|statement|birth|booking|settlement|start|end|first|next)\s)(?:date(?:\/time)?|dt|datum|fecha|tarih|tanggal|tgl|التاريخ|تاريخ|日期|日時|날짜|дата)\s?[:：]\s?/giu;
/**
 * The day the alert prints, read only when it lands close to the day the message arrived: at most two
 * months before it, one day after. "10/12/26" read two ways takes the reading nearest to that day.
 * Anything else is left to the message's own time.
 */
export const readWorldDay = (source: string, referenceDay: string | undefined): { value: string; start: number; end: number } | null => {
  if (!referenceDay) return null;
  // "Desc: RVSL FAILED POS TXN 08OCT … Date: 10-Oct-26": the day the bank labels goes before one inside a description.
  for (const label of source.matchAll(DAY_LABEL)) {
    const from = label.index + label[0].length; const labelled = readWorldDay(source.slice(from, from + 24), referenceDay);
    if (labelled && labelled.start < 2) return { value: labelled.value, start: from + labelled.start, end: from + labelled.end };
  }
  const text = asciiDigits(source); const around = [Number(referenceDay.slice(0, 4)), Number(referenceDay.slice(0, 4)) - 1];
  const choose = (match: RegExpMatchArray, days: (string | null)[]): { value: string; start: number; end: number } | null => {
    const near = days.filter((day): day is string => !!day && daysApart(day, referenceDay) <= 1 && daysApart(day, referenceDay) >= -62)
      .sort((a, b) => Math.abs(daysApart(a, referenceDay)) - Math.abs(daysApart(b, referenceDay)))[0];
    return near ? { value: near, start: match.index!, end: match.index! + match[0].length } : null;
  };
  for (const match of text.matchAll(/(?<!\d)(1[34]\d{2})([/.-])(\d{1,2})\2(\d{1,2})(?!\d)/g)) { const found = choose(match, [solarDay(Number(match[1]), Number(match[3]), Number(match[4]))]); if (found) return found; }
  // "0719-19:36", "07/19 18:05", "07/18_21:07": the month before the day, and never a Western month.
  if (PERSIAN.test(source)) {
    for (const match of text.matchAll(/(?<![\d/.])(\d{2})\/?(\d{2})(?=[\s_-]{1,2}\d{2}:\d{2})/g)) { const found = choose(match, around.map((year) => solarDay(year - 621, Number(match[1]), Number(match[2])))); if (found) return found; }
    if (!/(?<!\d)20\d{2}[/.-]/.test(text)) return null;
  }
  for (const match of text.matchAll(DIGIT_DAY)) {
    const [first, middle, last] = [Number(match[1]), Number(match[3]), Number(match[4])];
    if (match[1].length === 4 && first < 1900 || (match[1].length < 3 && match[4].length === 3)) continue;
    const found = choose(match, match[1].length >= 3 ? yearsOf(first).map((year) => isoDay(year, middle, last))
      : [...yearsOf(last).flatMap((year) => [isoDay(year, middle, first), isoDay(year, first, middle)]), ...(match[4].length <= 2 ? yearsOf(first).map((year) => isoDay(year, middle, last)) : [])]);
    if (found) return found;
  }
  for (const match of text.matchAll(CJK_DAY)) { const found = choose(match, (match[1] ? yearsOf(Number(match[1])) : around).map((year) => isoDay(year, Number(match[2]), Number(match[3])))); if (found) return found; }
  for (const [pattern, dayAt, monthAt] of [[DAY_MONTH, 1, 2], [MONTH_DAY, 2, 1]] as const) for (const match of text.matchAll(pattern)) {
    const months = monthsNamed(match[monthAt]); if (!months.length) continue;
    const found = choose(match, (match[3] ? yearsOf(Number(match[3])) : around).flatMap((year) => months.map((month) => isoDay(year, month, Number(match[dayAt])))));
    if (found) return found;
  }
  for (const match of text.matchAll(THAI_DAY)) {
    const month = thaiMonth(match[2]);
    const found = month && choose(match, (match[3] ? yearsOf(Number(match[3])) : around).map((year) => isoDay(year, month, Number(match[1])))); if (found) return found;
  }
  for (const match of text.matchAll(POINT_DAY)) { const found = choose(match, around.map((year) => isoDay(year, Number(match[2]), Number(match[1])))); if (found) return found; }
  for (const match of text.matchAll(SHORT_DAY)) {
    if (IN_PARTS.test(text.slice(Math.max(0, match.index! - 14), match.index!))) continue;
    const [a, b] = [Number(match[1]), Number(match[2] ?? match[3])];
    const found = choose(match, around.flatMap((year) => [isoDay(year, b, a), isoDay(year, a, b)])); if (found) return found;
  }
  // "11102026  19:41:08", "2026:10:11 13:05:48"
  for (const match of text.matchAll(/(?<!\d)(\d{2})(\d{2})(20\d{2})(?=\s{1,2}\d{1,2}:\d{2})/g)) { const found = choose(match, [isoDay(Number(match[3]), Number(match[2]), Number(match[1])), isoDay(Number(match[3]), Number(match[1]), Number(match[2]))]); if (found) return found; }
  for (const match of text.matchAll(/(?<!\d)(20\d{2}):(\d{2}):(\d{2})(?=\s\d{1,2}:\d{2})/g)) { const found = choose(match, [isoDay(Number(match[1]), Number(match[2]), Number(match[3]))]); if (found) return found; }
  // "261011 18:22": the Hungarian order, with its clock.
  for (const match of text.matchAll(/(?<![\p{L}\d])(\d{2})(\d{2})(\d{2})(?=\s\d{2}:\d{2})/gu)) { const found = choose(match, [isoDay(2000 + Number(match[1]), Number(match[2]), Number(match[3])), isoDay(2000 + Number(match[3]), Number(match[2]), Number(match[1]))]); if (found) return found; }
  return null;
};

const LABELLED = new RegExp(`${DAY_LABEL.source}$`, 'iu');
/** The day in the payment's own clause goes before another one: "Your card … was issued on 2026-09-01. Payment of ¤ … received on 02-10-2026." One the bank labels as the date stays first. */
const paymentDay = (source: string, reading: WorldReading, referenceDay: string | undefined): ReturnType<typeof readWorldDay> => {
  const any = readWorldDay(source, referenceDay); const clause = reading.clause;
  if (!any || !clause || (any.start >= clause.start && any.end <= clause.end) || LABELLED.test(source.slice(0, any.start))) return any;
  const own = readWorldDay(source.slice(clause.start, clause.end), referenceDay);
  return own ? { value: own.value, start: own.start + clause.start, end: own.end + clause.start } : any;
};

/** "Your debit card ending 1234. Your payment of ¤ towards your credit card has been received": digits of a card that no bill is paid for. */
const ANOTHER_CARD = /(?<!\p{L})(?:debit|pre-?paid|gift|travel|mada|girocard|ec-karte|betaalpas|pinpas|d[ée]bito?|debet\p{L}*|debit\p{L}*|pr[ée]pay[ée]e?|prepago|prepagata|pr[ée]-?pag[oa]|дебет\p{L}*|дебит\p{L}*|дебіт\p{L}*|предоплач\p{L}*|مدى|مدي|الخصم\s+المباشر|مسبقة\s+الدفع|デビット|プリペイド|체크|선불|借记|借記|扣帳|扣账|储蓄|儲蓄|डेबिट|ডেবিট|เดบิต|ghi\s+nợ)(?![\p{L}])[^.!?\n\d]{0,40}$/iu;
const isAnotherCard = (source: string, { tail, principal }: WorldReading, day: ReturnType<typeof readWorldDay>, referenceDay: string | undefined): boolean => {
  if (!tail) return true;
  if ([...source.matchAll(new RegExp(`(?<!\\d)${tail.digits}(?!\\d)`, 'g'))].some((place) => ANOTHER_CARD.test(source.slice(0, place.index).replace(/[\s*•●·xX#.]+$/u, '')))) return true;
  // "Your credit card ending 5678 was issued on 2026-09-01. Payment of ¤ … received on 02-10-2026": a sentence with another day tells of something else.
  const { from, to } = sentenceAround(source, tail.start);
  const told = principal && principal.start >= from && principal.start < to ? null : readWorldDay(source.slice(from, to), referenceDay);
  return !!told && !!day && told.value !== day.value;
};

/** "Tomorrow", "in 3 days". Not the Hindi and Urdu word that is yesterday as well. */
const NEXT_DAYS = new RegExp(String.raw`(?<!\p{L})(?:tomorrow|morgen|i\s?morgon|demain|mañana|domani|amanhã|jutro|zítra|zajtra|holnap|mâine|yarın|huomenna|завтра|утре|сутра|sutra|jutri|rytoj|rītdien|rīt|αύριο|غد[اًا]{1,2}|فردا|מחר|besok|esok|ngày\smai|พรุ่งนี้|明天|明日|내일|ertaga|ертең|ხვალ|վաղը|kesho|bukas|môre|আগামীকাল|(?:in|dans|en|tra|fra|em|za|om|over|через|peste)\s\d{1,2}\s(?:days?|Tagen?|jours?|días?|giorni|dias?|dni|dní|dagen|dager|dagar|дн[яей]{1,2}|zile))(?!\p{L})`, 'iu');

/** "… татагдлаа, дараагийн төлөлт 01/15", "1 of 4 paid, next payment on 15/01": the day of another payment. */
const NEXT_ONES_DAY = new RegExp(String.raw`(?<!\p{L})(?:next|n[äa]chste[rnms]?|volgende|prochain\p{L}*|pr[óo]xim\p{L}*|prossim\p{L}*|nast[ęe]pn\p{L}*|dal[šs][íi]|p[řr][íi][šs]t[íi]|[ďd]al[šs]\p{L}*|naredn\p{L}*|sljede[ćc]\p{L}*|slede[ćc]\p{L}*|naslednj\p{L}*|следующ\p{L}*|наступн\p{L}*|следващ\p{L}*|næste|neste|n[äa]sta|seuraava\p{L}*|j[äa]rgmi\p{L}*|n[āa]kam\p{L}*|kit[aąi]\p{L}*|urm[ăa]to\p{L}*|k[öo]vetkez[őo]\p{L}*|επόμεν\p{L}*|sonraki|növbəti|келесі|кийинки|keyingi|кейинги|indiki|навбатӣ|дараагийн|daraagiin|შემდეგი|հաջորդ|berikutnya|seterusnya|ti[ếe]p\s+theo|k[ếe]\s+ti[ếe]p|susunod|ijayo|القادم\p{L}*|التالي\p{L}*|بعدی|הבא\p{L}*|अगल\p{L}*|পরবর্তী|அடுத்த)(?!\p{L})[^.!?\n\d]{0,40}$|(?:下次|下一[次期]|下期|次回|다음|ครั้งต่อไป|งวดถัดไป|งวดต่อไป)[^。.!?\n\d]{0,20}$`, 'iu');

/** A day of the bank's books, or of the card's bill: "Valuta 14.10.", "value date 14 Oct", "Abrechnung am 20. Oktober". */
const BOOKED_ON = /(?<!\p{L})(?:value(?:\s+date)?|valuta\p{L}*|wert\p{L}*|val|(?:f(?:echa)?|data)\.?\s*(?:de\s+)?val(?:or|uta)|date\s+(?:de\s+)?valeur|valeur|billed|bill(?:ing)?|statement|settle[sd]?|abrechnung|extracto|liquidaci[óo]n|fatura|relev[ée]|estratto)[\s:.]*(?:date|datum|on|am|vom|del?|du|il|el|le)?[\s:]*$/iu;
/** "Your payment of", "Votre virement": a noun with its owner in front, and not yet a word that it was made. */
const ONLY_NAMED = /^(?:your|ihre?|deine?|votre|ton|tu|su|sua|seu|(?:la|il)\s+(?:tua|tuo)|je|uw)\s/iu;
/** Whether a word in the sentence with the sum says that the payment was made. "Approved" is said of a standing order as well. */
const saysItWasMade = (source: string, reading: WorldReading): boolean => reading.marks.some((mark) => 'dcZKYMpa'.includes(mark.meaning) && mark.start < reading.clause!.end && mark.end > reading.clause!.start &&
  !(mark.meaning === 'Z' && ONLY_NAMED.test(source.slice(mark.start, mark.end))) &&
  // "Payment to" names whom it is for, and is the word of a purchase as well.
  !(mark.meaning === 'p' && reading.marks.some((other) => other.meaning === 'j' && other.start === mark.start && other.end === mark.end)) && !reading.marks.some((other) => 'GF'.includes(other.meaning) && other.start < mark.end && other.end > mark.start));
/**
 * "was charged … on 2026-12-30", read in September: every reading of the day printed beside the money is still to come.
 * A finished payment may carry the day of the bank's own time zone. A payment that is only `announced` does not, and it
 * prints the day in the order of the reader's country ("le 05/12/2026").
 */
export const dayStillToCome = (source: string, reading: WorldReading, referenceDay: string | undefined, announced?: { order: string | null }): boolean => {
  if (!referenceDay || !reading.clause) return false;
  // "Dana 05.12.2026. s racuna …": an ordinal's full stop may part the announced day from the money.
  // …and "am 20. Oktober" ends the money's own sentence at the 20.
  const whole = asciiDigits(source); const { start: opens, end: closes } = reading.clause;
  const behind = /(?<!\d)\d{1,2}\.\s*$/u.test(whole.slice(opens, closes)) ? /^\s*\p{L}{3,}\.?(?:\s+(?:20)?\d{2}(?!\d))?/u.exec(whole.slice(closes))?.[0].length ?? 0 : 0;
  const clause = announced ? whole : whole.slice(opens, closes + behind);
  // "£12.40 to Harbour Gym on 20 October", "Dauerauftrag ¦ 12,40 EUR an Ana Reed am 20. Oktober": no word says that it was paid, and the day has not come.
  // Such a day may be written without a year, or with the last two digits of one. A purchase is never told ahead.
  const unsaid = !announced && !saysItWasMade(source, reading);
  if ((announced || unsaid) && NEXT_DAYS.test(clause)) return true;
  const within = announced ? 0 : 1;
  const soon = (days: (string | null)[], most = 62): boolean => {
    const ahead = days.filter((day): day is string => day !== null).map((day) => daysApart(day, referenceDay)).filter((far) => far >= -62 && far <= most);
    return ahead.length > 0 && ahead.every((far) => far > within);
  };
  const inOrder = (dayFirst: string | null, monthFirst: string | null): (string | null)[] => (
    announced?.order === 'DMY' ? [dayFirst ?? monthFirst] : announced?.order === 'MDY' ? [monthFirst ?? dayFirst] : [dayFirst, monthFirst]);
  const later = (days: (string | null)[]): boolean => {
    const real = days.filter((day): day is string => day !== null);
    return real.length > 0 && real.every((day) => { const ahead = daysApart(day, referenceDay); return ahead > within && ahead < 800; });
  };
  const anothers = (match: RegExpMatchArray): boolean => !announced && NEXT_ONES_DAY.test(clause.slice(Math.max(0, match.index! - 60), match.index!));
  for (const match of clause.matchAll(DIGIT_DAY)) {
    if (anothers(match)) continue;
    const [first, middle, last] = [Number(match[1]), Number(match[3]), Number(match[4])];
    // Thailand prints the Buddhist year: 15/10/2569.
    const year = match[4].length === 4 ? (last > 2400 && last < 2700 ? last - 543 : last) : announced?.order === 'DMY' || announced?.order === 'MDY' ? 2000 + last : null;
    if (match[1].length === 4 ? later([isoDay(first, middle, last)]) : year !== null && later(inOrder(isoDay(year, middle, first), isoDay(year, first, middle)))) return true;
    if (unsaid && match[1].length <= 2 && match[4].length === 2 && !BOOKED_ON.test(clause.slice(0, match.index)) && soon([isoDay(2000 + last, middle, first), isoDay(2000 + last, first, middle), isoDay(2000 + first, middle, last)], 400)) return true;
  }
  for (const [pattern, dayAt, monthAt] of [[DAY_MONTH, 1, 2], [MONTH_DAY, 2, 1]] as const) for (const match of clause.matchAll(pattern)) {
    if (match[3]?.length === 4 && !anothers(match) && later(monthsNamed(match[monthAt]).map((month) => isoDay(Number(match[3]), month, Number(match[dayAt]))))) return true;
    if (unsaid && match[3]?.length !== 4 && !anothers(match) && !BOOKED_ON.test(clause.slice(0, match.index)) && soon(monthsNamed(match[monthAt]).flatMap((month) => (
      match[3] ? [2000 + Number(match[3])] : [-1, 0, 1].map((step) => Number(referenceDay.slice(0, 4)) + step)).map((each) => isoDay(each, month, Number(match[dayAt])))), match[3] ? 400 : 62)) return true;
  }
  // "previsto … el 15/10", read on the 12th: no year, so only a day a few weeks ahead that no recent day can be.
  const year = Number(referenceDay.slice(0, 4));
  for (const match of clause.matchAll(THAI_DAY)) if (match[3] && later([isoDay(yearsOf(Number(match[3]))[match[3].length === 4 ? 0 : 1], thaiMonth(match[2]), Number(match[1]))])) return true;
  // "10月27日に…引き落とします": the month and the day are never in doubt. A year of its own says it all: "2026年12月25日".
  for (const match of clause.matchAll(/(?:(?<!\d)(\d{2,4})\s?[年년]\s?)?(?<!\d)(\d{1,2})(?:月|월\s?)(\d{1,2})(?:日|號|号|일)/g)) {
    const day = isoDay(match[1] ? yearsOf(Number(match[1]))[0] : year, Number(match[2]), Number(match[3])); const ahead = day ? daysApart(day, referenceDay) : 0;
    if (ahead > within && ahead < (match[1] ? 800 : 60)) return true;
  }
  for (const match of clause.matchAll(SHORT_DAY)) {
    if (anothers(match) || IN_PARTS.test(clause.slice(Math.max(0, match.index! - 14), match.index!)) || /\b(?:exp(?:iry|ires?)?|valid(?:a|o|ade)?|venc\p{L}*|val|thru)[\s.:]*$/iu.test(clause.slice(0, match.index!))) continue;
    const [a, b] = [Number(match[1]), Number(match[2] ?? match[3])];
    const ahead = [year - 1, year, year + 1].flatMap((each) => inOrder(isoDay(each, b, a), isoDay(each, a, b))).filter((day): day is string => day !== null).map((day) => daysApart(day, referenceDay)).filter((days) => days >= -62 && days <= 62);
    if (ahead.length > 0 && ahead.every((days) => days > within)) return true;
  }
  return false;
};

/* ── the event ──────────────────────────────────────────────────────────── */

export interface WorldEventContext extends WorldReadContext {
  /** The local day the message arrived (YYYY-MM-DD). */
  referenceDay?: string;
  /** A notification's title, when it is not the app's own name. */
  title?: string;
  /** …and when it is: it stands before the amount and names no shop. */
  own?: string;
  /** Whether a name is a known business (business-payee.ts); given only where a bank's own app speaks. */
  known?: (name: string) => boolean;
  /**
   * Nobody can say whose money a sign several countries share is ("$", "kr", "دينار"): where the reader lives is unknown, or
   * a bank of other countries wrote and names no currency (alert-market-detection.ts).
   */
  openSign?: boolean;
  /** Whether a bank or a card company wrote the text: by its sender or app, or by the name the text opens with. */
  issuer?: (source: string) => boolean;
  /** Whether a name is a bank's, a card's or a wallet's. */
  bank?: (name: string) => boolean;
  /** The sender's name or the app's: "Bank Audi" over a text that opens with "Audi:". */
  writer?: string;
}

/** Bank and wallet alerts are short; a longer text is a letter or a web page. */
const LONGEST_ALERT = 2400;
/** The policy, Review and the possible-payment step ask about one message in turn. */
const KEPT_READINGS = 8;
const readings = new Map<string, WorldReading | null>();

const A_SUM = /\p{Sc}\s?\d|\d\s?\p{Sc}|(?<!\p{L})[A-Z]{3}\s?\d|\d\s?[A-Z]{3}(?!\p{L})/u;
/** "Banco del Puerto: Compra por …": the name before the colon. */
const SIGNED = /^\s*([\p{L}][^\n:]{2,27}?):\s/u;
const signedByABank = (source: string): boolean => { const name = SIGNED.exec(source)?.[1]; return !!name && financeName(name) !== null; };
const lettersOf = (name: string): string => foldText(name).replace(/[^\p{L}\p{N}]+/gu, '');
/** Words many banks bear, which tell none of them from another. */
const ANY_BANKS_WORD = /^(?:bank|banque|banco|banca|national|commercial|first|united|state|islamic|emirates|trust|savings?|checking|current|account|mobile|money|wallet|the|and)$/u;
/**
 * Whether the bank a text names is the one that wrote it: "HDFC Bank" from VM-HDFCBK, "State Bank of India" from SBIINB, "Emirates NBD" from ENBD.
 * null: nobody says who wrote, or the sender's short form only begins as the bank's name does. Another bank's may begin so too.
 */
const isTheWriters = (name: string, writer: string | undefined): boolean | null => {
  const sender = lettersOf(writer ?? '');
  if (sender.length < 3) return null;
  const words = name.split(/[\s.&-]+/u).map(lettersOf).filter(Boolean); const short = (of: string[]): string => of.map((word) => word[0]).join('');
  const whole = words.join(''); const itself = lettersOf((writer ?? '').replace(/^[A-Za-z]{2}-/u, ''));
  if (words.some((word) => word.length >= 3 && !ANY_BANKS_WORD.test(word) && sender.includes(word)) || whole === itself || (sender.length >= 8 && whole.startsWith(sender)) ||
    [short(words), short(words.filter((word) => !/^(?:of|the|and|for)$/u.test(word))), /^first\s+abu\s+dhabi/iu.test(name) ? 'fab' : ''].some((letters) => letters.length >= 3 && sender.includes(letters))) return true;
  const ownPart = itself.replace(/^(?:bank|banco)(?=.)/u, '');
  // "Bank Alfalah" writes as "BAFL": the B is the bank's.
  return words.some((word, at) => ((at === 0 && words.length === 2) || !/^(?:bank|banque|banco|banca|of|the|and|for)$/u.test(word)) && word[0] === ownPart[0]) ? null : false;
};
/** Where the writer's name ends in a text that opens with it: a bank's, or the sender's own ("BankAudi" over "Audi: …", "MillenniumB" over "Millennium bcp: …"). */
const signatureOf = (source: string, writer: string | undefined, from: number): number => {
  // "Kaspi Gold" is the title and "Пополнение: 64 000 ₸" the text: no name before that colon.
  const signed = SIGNED.exec(source.slice(from));
  if (!signed) return 0;
  const [name, sender] = [lettersOf(signed[1]), lettersOf(writer ?? '')];
  const same = name.length >= 3 && sender.length >= 3 && (sender.includes(name) || name.includes(sender) || (name.length >= 6 && sender.length >= 6 && name.slice(0, 6) === sender.slice(0, 6)));
  return same || financeName(signed[1]) !== null ? from + signed[0].length : 0;
};
/** Whether every word of a heading is one the reader knows: of payments, or small. */
const saysOnlyWhatHappened = (title: string, reading: WorldReading, country: string | null): boolean => {
  const said = reading.marks.filter((mark) => mark.start < title.length && !'mgoe'.includes(mark.meaning)); const plain = plainWordIn(country);
  return said.length > 0 && !isBrandName(title.trim(), country) && [...title.matchAll(/\p{L}[\p{L}\p{M}'’-]*/gu)].every((word) => said.some((mark) => mark.start < word.index + word[0].length && mark.end > word.index) || plain(word[0]));
};
export const worldReading = (source: string, { country, ledgerCurrency, wallet, app, title, own, writer }: WorldEventContext): WorldReading | null => {
  if (source.length > LONGEST_ALERT) return null;
  const brand = (name: string): boolean => isBrandName(name, country);
  const lead = (app || wallet) && title && source.startsWith(title) && titleName(source, title, brand) ? title.length : 0;
  // The phone does not say which app wrote, and the line above is a bank's name that the text was given without.
  const over = app && own && !writer && !source.startsWith(own) ? own : undefined;
  const ownEnd = !title && own && source.startsWith(`${own} `) ? own.length : 0;
  const titleEnd = ownEnd || (title && source.startsWith(`${title} `) ? title.length : 0);
  const signatureEnd = signatureOf(source, writer, titleEnd);
  const key = `${writer ?? ''}|${over ?? ''}|${country ?? ''}|${ledgerCurrency ?? ''}|${wallet ? 'w' : app ? 'a' : ''}${lead}|${titleEnd}|${ownEnd}|${signatureEnd}|${source}`;
  const kept = readings.get(key);
  if (kept !== undefined) return kept;
  // "£47.43 at Bookery" over "You've spent £72.79 on your card today": two figures, and the title does not run into the text.
  const apart = titleEnd > 0 && source[titleEnd] === ' ' && A_SUM.test(source.slice(0, titleEnd)) && A_SUM.test(source.slice(titleEnd));
  const told = apart ? `${source.slice(0, titleEnd)}\n${source.slice(titleEnd + 1)}` : source;
  const read = (from: number): WorldReading | null => readWorldAlert(told, { country, ledgerCurrency, wallet, app, lead: from, titleEnd, ownEnd, signatureEnd, over, brand, person: namesAPerson, bank: (name) => financeName(name) !== null, writers: (name) => isTheWriters(name, writer), signed: () => signedByABank(source.slice(titleEnd)) });
  let reading = read(lead);
  // "تعبئة الهاتف", "Kortbetaling": a heading of nothing but the words of payments is no shop's name.
  if (reading && lead && !wallet && saysOnlyWhatHappened(title!, reading, country)) reading = read(0);
  if (reading) { reading.ownEnd = ownEnd; reading.titleEnd = titleEnd; }
  if (readings.size >= KEPT_READINGS) readings.delete(readings.keys().next().value!);
  readings.set(key, reading);
  return reading;
};

const MOVED: ReadonlySet<WorldStatus> = new Set(['posted', 'likely']);
/** [money out, money in], in the words of the shared event. */
const EVENT_FAMILY: Readonly<Record<WorldFamily, readonly [UniversalBankEvent['family'], UniversalBankEvent['family']]>> = {
  purchase: ['purchase', 'transfer'], transfer: ['transfer', 'transfer'], 'cash-withdrawal': ['cash-withdrawal', 'transfer'], refund: ['transfer', 'refund'],
  fee: ['fee', 'refund'], utility: ['utility', 'transfer'], 'recurring-payment': ['recurring-payment', 'transfer'], 'card-payment': ['card-payment', 'card-payment'],
  salary: ['transfer', 'transfer'], topup: ['transfer', 'transfer'], loan: ['utility', 'transfer'], cashback: ['purchase', 'refund'], unknown: ['purchase', 'transfer'],
};
const EVENT_ROLE: Readonly<Record<string, UniversalMoneyRole>> = { B: 'balance', A: 'balance', L: 'credit-limit', f: 'fee', D: 'bill-due' };
/** Phone credit, as opposed to money moved into the reader's own wallet. */
const PHONE_CREDIT = /air\s?time|data (?:bundle|purchase)|\bvtu\b|mobile load|easyload|\bpulsa\b|tiempo aire|celular|m[óo]vil|telemóvel|telefon|t[ée]l[ée]phon|mobil|điện thoại|dien thoai|beltegoed|kontör|kontor|kontantkort|taletid|vocha|maongezi|телефон|мобильн|мобільн|شحن رصيد|شحن الرصيد|شارژ|மொபைல்|रिचार्ज|রিচার্জ|มือถือ|话费/iu;

/**
 * Money that only changes pocket: "transferred to M-Shwari account", "debited
 * from your A/C *0038 and credited to your A/C *0022", "moved to your Holiday
 * pot". The app books it as "Own account transfer", outside spending and income.
 */
const POCKET = String.raw`(?:m-?\s?shwari|mokash|kcb\s?-?\s?m-?pesa|ziidi|lock\s+savings|(?:your|my)\s+(?:[\p{L}'’&-]+\s+){0,3}?(?:pot|vault|space|goal|pocket|jar|piggy\s?bank|savings?(?!\s+(?:bank\s+)?(?:a\/?c|acc))))`;
const OWN_FROM = new RegExp(String.raw`\b(?:from|out\s+of)\s+(?:your\s+)?${POCKET}(?!\p{L})`, 'iu');
const OWN_TO = new RegExp(String.raw`\b(?:moved|transferred|sent|added|saved|paid|payment|put|topped)\b[^\n]{0,70}?\b(?:to|into|in)\s+(?:your\s+)?${POCKET}(?!\p{L})`, 'iu');
/** "from your A/C 002 to your A/C 004": told from the account it left. */
const OWN_ACROSS = /\bfrom\s+your\s+(?:[\p{L}&-]+\s+){0,3}?(?:a\/?c|acc(?:oun)?t)\b[^\n]{0,70}?\b(?:to|into)\s+your\s+(?:[\p{L}&-]+\s+){0,3}?(?:a\/?c|acc(?:oun)?t)\b|\b(?:to|into)\s+(?:(?:your|my)\s+)?own\s+(?:a\/?c|acc(?:oun)?t)\b|\b(?:to|into|between)\s+(?:(?:another|one|two)\s+of\s+(?:your|my)|(?:your|my)\s+other)\s+(?:own\s+)?(?:a\/?c|acc(?:oun)?t)s?\b/iu;
/** "Your transfer of $500.00 to your Harbor savings account is complete": the one who sent it has it. */
const OWN_SENT = /\b(?:your|you)(?:['’]ve|\s+have)?\s+(?:[\p{L}-]+\s+){0,2}?(?:transfer(?:red)?|moved)\s+(?:(?:of|for)\s+)?[^\n]{1,40}?\s(?:to|into)\s+your\s+(?:[\p{L}&'’.-]+\s+){0,4}?(?:a\/?c|acc(?:oun)?t)\b/iu;
const FROM_ANOTHER = /(?<!\p{L})from\s+(?!(?:your|my|the|our)(?!\p{L}))(?:an?\s+)?\p{Lu}/u;
/** "… *0221 إلى حساب ": the way from one account to the other. */
const TO_ACCOUNT_AR = String.raw`[\s\d*]{1,14}(?:[إا]لى\s+|ل)(?:ال)?حساب\s+(?:ال)?`;
/** Behind the second account neither a payee ("باسم خالد عمر", "المستفيد …") nor a bare name: "… *7788 عبر التطبيق", "في 12/10" and "الرصيد …" name nobody. */
const NOBODY_NAMED_AR = String.raw`(?![^]{0,60}(?:باسم|الاسم|مستفيد|لصالح))(?!\s*[*\d]{1,14}\s+(?!عبر|عن\s+طريق|بواسط|بتاريخ|تاريخ|في|يوم|(?:ال)?رصيد|(?:ال)?مبلغ|بنجاح|رسوم|(?:ال)?ساع|خلال|من|وقت)\p{L})`;
const OWN_BOTH = new RegExp([
  String.raw`\b${POCKET}\s+(?:has\s+|have\s+)?received\s+(?:your|a|the)\b`,
  String.raw`\b(?:between\s+(?:your|own|my)\s+(?:own\s+)?accounts|(?:own|self)\s+(?:account\s+)?transfer)\b`,
  String.raw`საკუთარ\s+ანგარიშ|(?<!\p{L})(?:на\s+сво[йиюё]\p{L}*\s+(?:сч[её]т|карт)|на\s+власн\p{L}+\s+(?:рахун|карт)|на\s+собствен\p{L}*\s+сметка|na\s+(?:w[łl]asn\p{L}+|vlastn\p{L}+|vlastit\p{L}+|sopstven\p{L}+|lastn\p{L}+)\s+(?:konto|rachunek|rachunki|[úu][čc]et|ra[čc]un))|սեփական\s+հաշ`,
  String.raw`(?<!\p{L})(?:umbuchung|zwischen\s+ihren\s+konten|giroconto|virement\s+(?:interne|entre\s+vos\s+comptes)|vers\s+votre\s+(?:livret|compte\s+[ée]pargne)|tussen\s+(?:eigen|uw)\s+rekeningen|naar\s+(?:uw|je)\s+spaarrekening)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:entre\s+(?:tus|sus|suas|as\s+suas)\s+(?:propias\s+)?(?:cuentas|contas)|(?:a|en)\s+tu\s+(?:apartado|alcanc[ií]a|cajita|colch[óo]n|bolsillo|meta)|(?:na|para\s+a)\s+(?:sua\s+)?(?:caixinha|poupan[çc]a))(?!\p{L})`,
  String.raw`(?<!\p{L})(?:между\s+(?:своими|вашими)\s+сч[её]тами|me(?:zh|j)du\s+(?:svoimi|vashimi)\s+s(?:ch|c|tch)[eo]tami|сч[её]т-карта|карта-сч[её]т|s?chet-karta|karta-s?chet|mi[ęe]dzy\s+(?:w[łl]asnymi|twoimi)\s+(?:kontami|rachunkami)|hesaplar[ıi]n[ıi]z\s+aras[ıi]nda|hesab[ıi]n[ıi]zdan\s+(?:\p{L}+\s+){0,3}?hesab[ıi]n[ıi]za|hesab[ıi]n[ıi]za\s+(?:\p{L}+\s+){0,3}?hesab[ıi]n[ıi]zdan)(?!\p{L})|بين\s+حسابات(?:ك|كم)|(?<!\p{L})من\s+حساب(?:ك|كم)\s+(?:\p{L}+\s+){0,2}?(?:[إا]لى\s+|ل)حساب(?:(?:ك|كم)(?!\p{L})|\s+(?:\p{L}+\s+){1,2}?الخاص\p{L}?\s+ب(?:ك|كم)(?!\p{L}))|(?:[إا]?لى|ل)\s?حسابك\s+(?:ال)?(?:استثماري|ادخاري|إدخاري|توفير)|(?<!\p{L})من\s+(?:ال)?حساب\s+(?:ال)?(?:راتب${TO_ACCOUNT_AR}(?!راتب)|جاري${TO_ACCOUNT_AR}(?!جاري)|(?:توفير|[إا]دخار)${TO_ACCOUNT_AR}(?!توفير|[إا]دخار))(?:توفير|جاري|راتب|[إا]دخار|[إا]ستثمار)\p{L}?${NOBODY_NAMED_AR}`,
].join('|'), 'iu');
/**
 * Money put aside in a pot of the reader's own, or taken back out of it: [finished words, into the pot, out of the pot].
 * App banks have one in nearly every country: Monzo pots, N26 Spaces, Nubank's Caixinha, Nequi's bolsillo, Bank Jago's
 * Kantong, Kakao's 세이프박스, D360's حصالة. Nobody was paid, so it is neither spending nor income.
 */
const POT = String.raw`(?:[Pp]ot|[Vv]ault|[Ss]pace|[Gg]oal|[Pp]ocket|[Jj]ar|[Pp]iggy\s?[Bb]ank|[Ss]tash|[Ss]aver|[Gg]oal\s?[Ss]ave|[Gg]o\s?[Ss]ave|[Ss]mart\s+[Dd]eposit|[Ss]pend\s?\+\s?[Ss]ave|[Mm]aximi[sz]er)`;
const SPARE = String.raw`(?:(?:[Yy]our|[Mm]y)\s+(?:[\p{L}'’&+-]+\s+){0,3}?(?:${POT}|[Ss]avings?(?!\s+(?:[Bb]ank\s+)?(?:[Aa]\/?[Cc]|[Aa]cc)))|(?:\p{Lu}[\p{L}'’&+-]*\s+){1,3}(?:Pot|Vault|Saver|Maximi[sz]er)|Savings(?!\s+(?:Bank\s+)?(?:A\/?C|a\/?c|Acc|acc)))(?!\p{L})`;
const A_POT = new RegExp(SPARE, 'gu');
const PUT_ASIDE: readonly (readonly [done: RegExp, into: RegExp, outOf: RegExp])[] = ([
  [String.raw`\b(?:moved|transferred|added|saved|put|stashed|set\s+aside|topped\s+up|withdrawn|withdrew|taken|round(?:ed)?-?\s?ups?)\b`,
    String.raw`\b(?:[Tt]o|[Ii]nto|[Ii]n)\s+${SPARE}|(?:\bmoved\b|[Rr]ound-?\s?[Uu]ps?\b)[^\n]{0,60}\bto\s+your\s+(?:[\p{L}&-]+\s+){0,2}?[Ss]avings?\s+[Aa]cc|^\W*(?:[Yy]our\s+)?(?:[\p{L}'’&+-]+\s+){0,3}?${POT}\s+(?:was|has\s+been)\s+topped`,
    String.raw`\b(?:[Ff]rom|[Oo]ut\s+of)\s+${SPARE}|\bmoved\b[^\n]{0,60}\bfrom\s+your\s+(?:[\p{L}&-]+\s+){0,2}?[Ss]avings?\s+[Aa]cc`],
  [String.raw`(?<!\p{L})(?:verschoben|umgebucht|gespart|zur[üu]ckgelegt|[üu]berwiesen|[üu]bertragen|eingezahlt|entnommen|abgehoben|transferiert)(?!\p{L})`, String.raw`(?<!\p{L})(?:in|auf)\s+(?:dein\p{L}*|ihr\p{L}*)\s+(?:[\p{L}'-]+\s+){0,2}?(?:space|unterkonto|spar\p{L}*|tagesgeld\p{L}*)`, String.raw`(?<!\p{L})(?:aus|von|vom)\s+(?:dein\p{L}*|ihr\p{L}*)\s+(?:[\p{L}'-]+\s+){0,2}?(?:space|unterkonto|spar\p{L}*|tagesgeld\p{L}*)`],
  [String.raw`(?<!\p{L})(?:transf[ée]r[ée]e?s?|d[ée]plac[ée]e?s?|mis\s+de\s+c[ôo]t[ée]|[ée]pargn[ée]e?s?|vir[ée]e?s?|virement|vers[ée]e?s?|ajout[ée]e?s?|retir[ée]e?s?)(?!\p{L})`, String.raw`(?<!\p{L})(?:vers|dans|sur|à)\s+(?:votre|ton)\s+(?:espace|cagnotte|coffre|tirelire|livret|[ée]pargne|compte\s+(?:d['’])?[ée]pargne)`, String.raw`(?<!\p{L})(?:de|depuis)\s+(?:votre|ton)\s+(?:espace|cagnotte|coffre|tirelire|livret|[ée]pargne|compte\s+(?:d['’])?[ée]pargne)`],
  [String.raw`(?<!\p{L})(?:movi(?:do|ste)|(?:traspas|apart|guard|ahorr|pas|reserv|agreg|deposit|sac|retir)(?:ado|aste)|met(?:ido|iste)|transfer(?:ido|iste|encia))(?!\p{L})`, String.raw`(?<!\p{L})(?:a|en)\s+(?:tu|su)\s+(?:espacio|hucha|apartado|cajita|bolsillo|colch[óo]n|meta|alcanc[ií]a|reserva|ahorros?|guardadito)`, String.raw`(?<!\p{L})(?:de|desde)\s+(?:tu|su)\s+(?:espacio|hucha|apartado|cajita|bolsillo|colch[óo]n|meta|alcanc[ií]a|reserva|ahorros?|guardadito)`],
  [String.raw`(?<!\p{L})(?:spostat|accantonat|risparmiat|trasferit|aggiunt|versat|prelevat)[oi](?!\p{L})`, String.raw`(?<!\p{L})(?:ne|a|su)l(?:l[oa])?\s+tu[oa]\s+(?:spazio|salvadanaio|obiettivo|conto\s+deposito)`, String.raw`(?<!\p{L})dal(?:l[oa])?\s+tu[oa]\s+(?:spazio|salvadanaio|obiettivo|conto\s+deposito)`],
  [String.raw`(?<!\p{L})(?:verplaatst|overgeboekt|gespaard|gezet|toegevoegd|overgemaakt|opgenomen)(?!\p{L})`, String.raw`(?<!\p{L})(?:naar|op|in|aan)\s+(?:je|jouw|uw)\s+(?:[\p{L}-]+\s+){0,2}?(?:\p{L}*spaar\p{L}*|potje)`, String.raw`(?<!\p{L})(?:van|uit)\s+(?:je|jouw|uw)\s+(?:[\p{L}-]+\s+){0,2}?(?:\p{L}*spaar\p{L}*|potje)`],
  [String.raw`(?<!\p{L})(?:przeniesi\p{L}+|przelan\p{L}|przela[łl]\p{L}+|od[łl]o[żz]\p{L}+|dodan\p{L}|doda[łl]\p{L}+|zaoszcz\p{L}+|(?:wy|w)p[łl]acon\p{L}|(?:wy|w)p[łl]aci[łl]\p{L}+)(?!\p{L})`, String.raw`(?<!\p{L})(?:na|do)\s+(?:(?:tw[óo]j|sw[óo]j)\p{L}*\s+)?(?:skarbonk\p{L}*|cel\p{L}*\s+oszcz\p{L}*|kont\p{L}+\s+oszcz\p{L}*|oszcz[ęe]dno[śs]ci\p{L}*)`, String.raw`(?<!\p{L})ze?\s+(?:(?:tw[óo]j|sw[óo]j)\p{L}*\s+)?(?:skarbonk\p{L}*|cel\p{L}*\s+oszcz\p{L}*|kont\p{L}+\s+oszcz\p{L}*|oszcz[ęe]dno[śs]ci\p{L}*)`],
  [String.raw`(?<!\p{L})(?:guardou|guardado|reservou|poupou|moveu|transferiu|transferido|adicionou|depositou|resgatou|retirou|resgate)(?!\p{L})`, String.raw`(?<!\p{L})(?:na|no|para\s+[ao])\s+(?:(?:sua|seu|tua|teu)\s+)?(?:caixinha|cofrinho|poupan[çc]a|cofre)`, String.raw`(?<!\p{L})d[ao]\s+(?:(?:sua|seu|tua|teu)\s+)?(?:caixinha|cofrinho|poupan[çc]a|cofre)`],
  [String.raw`(?<!\p{L})(?:flytta(?:ts?|de)|flyttet|overf[øo]rt|[öo]verf[öo]rts?|sparat|spart|sparet|indsat|satt\s+inn|hevet)(?!\p{L})`, String.raw`(?<!\p{L})(?:till?|på)\s+(?:di(?:tt|n|t)\s+)?(?:spar\p{L}*|opsparing\p{L}*|buffert\p{L}*)`, String.raw`(?<!\p{L})fr[åa]n?\s+(?:di(?:tt|n|t)\s+)?(?:spar\p{L}*|opsparing\p{L}*|buffert\p{L}*)`],
  [String.raw`(?<!\p{L})(?:siirsit|siirretty|siirrettiin|s[äa][äa]stit|s[äa][äa]stetty|talletit|talletettu|nostit)(?!\p{L})`, String.raw`(?<!\p{L})s[äa][äa]st[öo]\p{L}*(?:lle|llesi|seen|seesi)(?!\p{L})`, String.raw`(?<!\p{L})s[äa][äa]st[öo]\p{L}*(?:lta|ltasi|sta|stasi)(?!\p{L})`],
  [String.raw`(?<!\p{L})(?:aktar[ıi]l\p{L}+|aktard[ıi]\p{L}*|ekledi\p{L}*|eklendi|biriktirdi\p{L}*|yat[ıi]r[ıi]ld[ıi]|[çc]ekildi|[çc]ekti\p{L}*)(?!\p{L})`, String.raw`(?<!\p{L})(?:birikim\s+hesab[ıi]n[ıi]?z?a|kumbara(?:n[ıi]?z?)?a)(?!\p{L})`, String.raw`(?<!\p{L})(?:birikim\s+hesab[ıi]n[ıi]?z?dan|kumbara\p{L}*dan)(?!\p{L})`],
  [String.raw`(?<!\p{L})(?:перев(?:ели|[её]л|ела|едено|ед[её]н[аоы]?|од)|пополн(?:ение|ен[аоы]?|или?|ила)|перемещ[её]?н[аоы]?|отлож(?:ен[аоы]?|или)|снял[аи]?|снят[оаы]?|зачислен[аоы]?|поповнен(?:ня|о)|переказ(?:ано)?|переміщено|відкла(?:дено|ли)|знят[оа])(?!\p{L})`, String.raw`(?<!\p{L})(?:на|в|во|у|до)\s+(?:(?:ваш|сво)\p{L}*\s+)?(?:kaspi\s+)?(?:копилк\p{L}*|накопительн\p{L}*\s+сч[её]т\p{L}*|вклад\p{L}*|депозит\p{L}*|скарбничк\p{L}*|банк[уи]\s+[«"])|(?:пополнение|поповнення)\s+(?:вклада|копилки|накопительного\s+сч[её]та|скарбнички|банки\s+[«"])`, String.raw`(?<!\p{L})(?:с|со|из|з|зі|із)\s+(?:(?:ваш|сво)\p{L}*\s+)?(?:kaspi\s+)?(?:копилк\p{L}*|накопительн\p{L}*\s+сч[её]т\p{L}*|вклад\p{L}*|депозит\p{L}*|скарбничк\p{L}*|банк[иі]\s+[«"])`],
  [String.raw`(?<!\p{L})(?:dipindahkan|pindahkan|menabung|ditabung|ditambah(?:kan)?|ditarik)(?!\p{L})`, String.raw`(?<!\p{L})ke\s+(?:dalam\s+)?(?:kantong|tabungan|celengan|tabung|poket|blu\s?saving)`, String.raw`(?<!\p{L})dari(?:pada)?\s+(?:kantong|tabungan|celengan|tabung|poket|blu\s?saving)`],
  [String.raw`(?:ย้ายเงิน|โอนเงิน|ออมเงิน|เก็บเงิน|ถอนเงิน)`, String.raw`(?:ไปที่|เข้า|ไปยัง|ไป)\s?(?:กระเป๋า|บัญชีออม|บัญชีเงินเก็บ)`, String.raw`จาก\s?(?:กระเป๋า|บัญชีออม|บัญชีเงินเก็บ)`],
  [String.raw`(?<!\p{L})đã\s+(?:chuyển|nạp|gửi|rút)(?!\p{L})`, String.raw`(?<!\p{L})(?:vào|sang|đến)\s+(?:quỹ|hũ|heo\s+đất|(?:tài\s+khoản\s+)?tiết\s+kiệm)(?!\p{L})`, String.raw`(?<!\p{L})(?:từ|khỏi)\s+(?:quỹ|hũ|heo\s+đất|(?:tài\s+khoản\s+)?tiết\s+kiệm)(?!\p{L})`],
  [String.raw`(?:이동|옮[겼겨기]|저축했|모았|넣었|꺼냈)`, String.raw`(?:세이프박스|저금통|저축\s?(?:통장|계좌)|금고)(?:으?로|에(?!서))`, String.raw`(?:세이프박스|저금통|저축\s?(?:통장|계좌)|금고)에서`],
  [String.raw`(?:移動|振替|振り替え|貯金|預け入れ|引き出し)(?:しました|されました|完了|が完了)`, String.raw`(?:ボックス|貯金|目的別口座|つかいわけ口座|貯蓄預金)(?:「[^」]{1,20}」)?[にへ]`, String.raw`(?:ボックス|貯金|目的別口座|つかいわけ口座|貯蓄預金)(?:「[^」]{1,20}」)?から`],
  [String.raw`(?:已|成功)`, String.raw`(?:轉入|转入|存入|轉到|转到|移至|轉至|转至)\s?(?:您的?|你的?)?(?:口袋|存錢筒|存钱罐|余额宝|零钱通|子帳戶|子账户)`, String.raw`(?:从|從|由)(?:您的?|你的?)?(?:口袋|存錢筒|存钱罐|余额宝|零钱通|子帳戶|子账户)`],
  [String.raw`(?:تم\s+(?:تحويل|نقل|[إا]ضافة|[إا]يداع|سحب)|حولت|نقلت|[أا]ضفت|ادخرت)`, String.raw`(?:[إا]لى|في)\s+(?:ال)?حصال(?:ة|ه|ت[كي])(?!\p{L})`, String.raw`من\s+(?:ال)?حصال(?:ة|ه|ت[كي])(?!\p{L})`],
  [String.raw`(?:העברת|הועבר\p{L}*|הופקד\p{L}*|חסכת|הפקדת|הוספת|משכת)`, String.raw`(?<!\p{L})ל(?:חיסכון|קופת\s+החיסכון)(?!\p{L})`, String.raw`(?<!\p{L})מה?(?:חיסכון|קופת\s+החיסכון)(?!\p{L})`],
] as const).map(([done, into, outOf]) => [new RegExp(done, 'iu'), new RegExp(into, 'u'.concat(done.includes('moved') ? '' : 'i')), new RegExp(outOf, 'u'.concat(done.includes('moved') ? '' : 'i'))] as const);
/** Interest, cashback and prizes land in the same pots, and that is income; so is what a friend adds to a shared one. */
const EARNED = /(?<!\p{L})(?:interest|zinsen?|int[ée]r[êe]ts|intereses|interessi|rente|odset\p{L}*|juros|rendimentos?|r[äa]nta\p{L}*|kork\p{L}*|faiz\p{L}*|процент\p{L}*|відсотк\p{L}*|bunga|lãi|cash\s?-?back|bonus|reward\p{L}*|dividend\p{L}*)(?!\p{L})|ดอกเบี้ย|이자|利息|فوائد|فائدة|أرباح|ריבית/iu;
const FRIEND = /(?<!\p{L})(?!(?:You|We|I|It|Has|Have|Been|Was|Were|Just|Auto|Successfully|Round|Ups?)\b)\p{Lu}[\p{Ll}'’-]+(?:\s\p{Lu}[\p{L}'’-]+)?\s(?:has\s|just\s)?(?:added|moved|sent|paid|put|transferred)(?!\p{L})|(?<!\p{L})\p{Lu}\p{Ll}+\shat\s\d/u;
/** "You could have saved £5.00 in your pot", "Move £5 to your pot": nothing moved. */
const ONLY_IF = /\b(?:could|would|can|will|may|might|should|if|want|when(?:ever)?|every\s+time)\b/iu;
/** "You paid £120.00 into your savings account ending 6634", "You've moved £50.00 into your ISA". */
const INTO_SAVINGS = /(?<!\p{L})you(?:['’]ve|\s+have)?\s+(?:just\s+)?(?:paid|put|moved|transferred|added|saved)\s[^\n]{0,24}?\s(?:in)?to\s+your\s+(?:[\p{L}'’&-]+\s+){0,3}?(?:savings?(?:\s+account)?|l?isa)(?!\p{L})/iu;
const putAside = (source: string): 'debit' | 'credit' | null => {
  if (EARNED.test(source) || FRIEND.test(source) || ONLY_IF.test(source)) return null;
  if (INTO_SAVINGS.test(source)) return 'debit';
  for (const [done, into, outOf] of PUT_ASIDE) if (done.test(source)) { if (into.test(source)) return 'debit'; if (outOf.test(source)) return 'credit'; }
  return null;
};
/** "used to clear what you owed on Fuliza": what came in cleared an overdraft, and the payments it covered were told when they were made. */
const OVERDRAFT_CLEARED = /\bused\s+to\s+(?:(?:fully|partially|partly)\s+)?(?:re)?pay\s+your\s+(?:outstanding\s+)?(?:fuliza|overdraft)\b/iu;
/** "… Transfer between your accounts in the app.": what a bank offers behind the payment it tells of. */
const OFFERS_A_MOVE = /(?<=[.!]\s)(?:transfer|move|send|switch)\s+(?:money\s+)?(?:between|to|from|across)\s+your\s+[^.!?\n\d]{0,60}\b(?:app|online|any\s?time|instantly|easily|free|now|today)\b[^.!?\n]*/giu;
/**
 * "Rs. 1,200.00 has been credited from your Credit Card ending 1234 to your A/c ending 5678", "Your credit balance refund of $18 was sent to
 * your account": the card gives back what was paid too much, from one of the reader's own to another.
 */
const CARD_GIVES_BACK = new RegExp([
  String.raw`\bfrom\s+your\s+(?:[\p{L}&.'’-]+\s+){0,4}?credit\s+card\b[^\n]{0,60}?\b(?:to|into)\s+your\s+(?:[\p{L}&.'’-]+\s+){0,4}?(?:a\/?c|acc(?:oun)?t)\b`,
  String.raw`\bcredit\s+balance\b[^\n]{0,90}?\b(?:to|into)\s+your\s+(?:[\p{L}&.'’-]+\s+){0,4}?(?:a\/?c|acc(?:oun)?t)\b`,
].join('|'), 'iu');
/** "… naar M. de Boer", "… с накопительного счёта МАРИЯ К.", "저축통장에서 김민수님에게", "从您的余额宝转账500.00元给张三", "จากบัญชีออมทรัพย์ ไปยัง MARIA CRUZ": a name where the script or the bank shows that it is one. */
const NAMES_WHO_GOT_IT = /ไป(?:ยัง|ที่)?\s?(?:(?:นาย|นางสาว|นาง|น\.\s?ส\.|คุณ)\s?[\u0e00-\u0e7f]{2}|(?![^\n]{0,30}(?:[Ss]aving|SAVING|[Cc]urrent|CURRENT|[Aa]ccount|ACCOUNT|[Pp]ocket|POCKET))\p{Lu}[\p{L}'’-]+\s\p{Lu}[\p{L}'’.-]*)|(?<!\p{L})\p{Lu}[\p{L}'’-]+\s\p{Lu}\.(?!\p{L})|\p{Script=Hangul}{2,4}\s?님(?:에게|께)(?!서)|[给給]\s?(?![您你我账帳余餘钱錢])\p{Script=Han}{2,4}(?!\p{Script=Han})|(?<!\p{L})(?:to|naar|aan|an|til|till|para|[àa])\s\p{Lu}\.\s?(?:(?:de|van|von|der|den|ter|ten)\s){0,2}\p{Lu}\p{Ll}[\p{L}'’-]*|(?<!\p{L})אל\s+(?!ה?(?:חשבו|חיסכו|יתרה|עו["״]ש))\p{L}{2,}\s\p{L}{2,}/u;
/** What people call their own pots and accounts. */
const A_POTS_NAME = /(?<!\p{L})(?:funds?|days?|holidays?|vacations?|trips?|travels?|house|home|car|emergency|rainy|wedding|christmas|xmas|gifts?|rent|tax(?:es)?|food|fun|money|deposits?|future|education|school|bab(?:y|ies)|kids?|family|personal|cash|shared|space|pocket|jar|vault|urlaub|reisen?|auto|haus|hochzeit|notgroschen|haushalt|haupt\p{L}*|vacances|voyages?|maison|voiture|courant|principal\p{L}*|vacaciones|viajes?|casa|coche|gastos?|f[ée]rias|viagem|corrente|corriente|vacanz[ea]|viaggi?o?|vakantie|reis|huis|auto|betaal\p{L}*|wakacje|samoch[óo]d|dom|semester|resa|hus|bil|ferie|rejse|l[øo]n\p{L}*|loma|matka|k[äa]ytt[öo]\p{L}*|tatil|araba|ev|liburan|rumah|mobil|utama)(?!\p{L})/iu;
/** "£50.00 sent from your Bills Pot to MARTA BERG": out of a pot of the reader's own, and to somebody else. "… to Main Balance", "… to Holiday Fund" stay the reader's. */
const outToSomebody = (source: string, reading: WorldReading): boolean => {
  if (reading.direction === 'credit') return false;
  if (NAMES_WHO_GOT_IT.test(source)) return true;
  const paid = readWorldMerchant(source, reading);
  if (!paid) return false;
  const name = paid.text.replace(/\s*[*•xX#]*\d+$/u, '').trim();
  if (!name || LEFT_BEHIND.test(name) || AN_ACCOUNTS_NAME.test(name) || A_POTS_NAME.test(name)) return false;
  const toThem = reading.marks.some(({ meaning, start, end }) => meaning === 'o' &&
    ((end <= paid.start && /^\s*(?:ยัง|ที่|ຍັງ|ຫາ|កាន់)?\s*$/.test(source.slice(end, paid.start))) || (start >= paid.end && /^\s*(?:[*•xX#]*\d+\s*)?$/.test(source.slice(paid.end, start)))));
  // "moved from your savings to New Roof" is said of the reader's own pots, whatever their names; "sent from your Rent Pot to Anna" of people.
  return toThem && (namesAPerson(name) || (!/(?<!\p{L})moved(?!\p{L})/iu.test(source) && /^\p{Lu}[\p{L}'’.-]*(?:\s(?:\p{Lu}[\p{L}'’.-]*|de|da|dos|van|von|der|den|el|al|bin)){1,3}$/u.test(name)) ||
    (/(?<!\p{L})sent(?!\p{L})/iu.test(source) && /^\p{Lu}\p{Ll}{2,}$/u.test(name)));
};
/** null when the money left or reached somebody else; otherwise the side the reader's everyday account saw. */
const ownMove = oncePerReading((told, reading): UniversalBankEvent['direction'] | null => {
  const source = told.replace(OFFERS_A_MOVE, (offer) => ' '.repeat(offer.length));
  if (OVERDRAFT_CLEARED.test(source)) return 'debit';
  if (CARD_GIVES_BACK.test(source)) return 'credit';
  if (!['transfer', 'unknown', 'purchase', 'topup', 'cash-withdrawal'].includes(reading.family)) return null;
  // "moved to your Bills pot", "to your Spend+Save": the words in the pot's own name tell of no purchase.
  const pots = [...source.matchAll(A_POT)].map((pot) => ({ start: pot.index, end: pot.index + pot[0].length }));
  const aside = reading.marks.some(({ meaning, start, end }) => (meaning === 'p' || meaning === 'b') && !pots.some((pot) => pot.start <= start && pot.end >= end)) ? null : putAside(source);
  if (aside) return aside === 'credit' && outToSomebody(source, reading) ? null : aside;
  if (reading.family === 'cash-withdrawal' || EARNED.test(source)) return null;
  if (OWN_FROM.test(source)) return outToSomebody(source, reading) ? null : 'credit';
  if (OWN_TO.test(source) || OWN_ACROSS.test(source) || (OWN_SENT.test(source) && !FROM_ANOTHER.test(source))) return 'debit';
  return OWN_BOTH.test(source) ? reading.direction : null;
});

/** Payment rails that exist in some countries only: a bare number beside one is that country's money, never the ledger's elsewhere. */
const RAILS: readonly (readonly [countries: string, name: RegExp])[] = [
  ['IN', /\b(?:upi|imps|vpa)\b/iu], ['BR', /\bpix\b/iu], ['MX', /\b(?:spei|codi)\b/iu], ['PE', /\b(?:yape|plin)\b/iu], ['CO', /\b(?:nequi|daviplata|bre-?b)\b/iu], ['ES', /\bbizum\b/iu],
  ['PL', /\bblik\b/iu], ['SE', /\bswish\b/iu], ['CH', /\btwint\b/iu], ['CA', /\binterac\b/iu], ['US', /\bzelle\b/iu], ['PK', /\b(?:raast|jazzcash|easypaisa)\b/iu], ['BD', /\b(?:bkash|nagad)\b/iu],
  ['NP', /\b(?:esewa|khalti)\b/iu], ['TH', /\bpromptpay\b|พร้อมเพย์/iu], ['MY', /\bduitnow\b/iu], ['SG', /\bpaynow\b/iu], ['PH', /\b(?:gcash|pesonet)\b/iu], ['AU', /\b(?:payid|osko|bpay)\b/iu],
];
const railElsewhere = (source: string, country: string): boolean => RAILS.some(([home, name]) => home !== country && name.test(source));

const sameMoney = (a: UniversalMoney | undefined, b: UniversalMoney | undefined): boolean => !!a && !!b && a.currency === b.currency && a.minorUnits === b.minorUnits;

/**
 * A figure nobody can name the money of (WorldEventContext.openSign). "$61.000" is grouped in thousands, as no US, Canadian or
 * Australian dollar is: beside a peso ledger it is that peso.
 */
const isOpenFigure = (source: string, { unit, value, from, to }: WorldFigure, { openSign, ledgerCurrency }: WorldEventContext): boolean =>
  !!openSign && unit !== null && isSharedSign(unit) &&
  !(unit === '$' && value !== null && value.currency === ledgerCurrency && /^\d{1,3}(?:\.\d{3})+$/.test(source.slice(from, to)));

/** "Compraste $61.00" in Colombia is 61 pesos, a cent and a half, or 61 dollars: two kinds of money. */
const moneyKinds = ({ readings: all }: WorldFigure): number => new Set(all.map(({ currency }) => currency)).size;

/**
 * A figure as the shared event carries it. One printed two ways stays a
 * question, and so does a bare number in a ledger that is not kept in the
 * country's own money ("debited 450.0" for a person in India with a dollar ledger).
 */
const moneyField = (figure: WorldFigure, nativeLedger: boolean, open: (figure: WorldFigure) => boolean, issue?: string): UniversalField<UniversalMoney> => {
  const spans = [{ start: figure.start, end: figure.end }];
  const issues = issue ? [issue] : [];
  const kinds = moneyKinds(figure);
  if (figure.readings.length !== 1 && kinds < 2) return { value: null, evidence: 'ambiguous', spans, alternatives: figure.readings, issues: ['decimal-or-grouping', ...issues] };
  if ((figure.unit === null && !nativeLedger) || open(figure) || kinds > 1) return { value: null, evidence: 'ambiguous', spans, alternatives: figure.readings, issues: ['currency-unstated', ...issues] };
  return { value: figure.readings[0], evidence: 'explicit', spans, alternatives: [], issues };
};

/** What else people pay a bank, a wallet or an insurer for: money spent, and not the bill of a card it issued. */
const OTHER_DUES = /\b(?:insurance|premium|policy|loans?|mortgage|emi|instal?lments?|rent|tuition|fees?|tax(?:es)?|membership|subscription|donation|bills?|invoice|order|booking|tickets?|purchase|recharge|meter|kwh|units|tokens?|prepaid|postpaid|airtime|bundle|electric\p{L}*|energy|water|gas|internet|phone|mobile)\b|(?<!\p{L})(?:seguro|pr[ée]stamo|cr[ée]dito\s+(?:hipotecario|personal)|hipoteca|pr[êe]t|assurance|kredit(?!kart|kort)\p{L}*|versicherung|empr[ée]stimo|pedido|factura|facture|rechnung|fatura|rat[aey]|po[żz]yczk\p{L}*|spl[áa]tk\p{L}*|[úu]v[ěe]r\p{L}*|hitel(?!k[áa]rty)\p{L}*|t[öo]rleszt\p{L}*|mutuo|rat[ăe]|кредит(?!н\p{L}*\s+карт)\p{L}*|займ\p{L}*|рассрочк\p{L}*|kredi(?!\s?kart)\p{L}*|taksit\p{L}*|pinjaman|cicilan|angsuran|lening|l[åa]n|laina\p{L}*|vay)(?!\p{L})|\bfor\s+(?:your|ur|the)\s+(?!(?:[\p{L}&'-]+\s+){0,3}?(?:cards?|cc|account|acct|a\/c|credit)\b)|قرض|تمويل|قسط|הלוואה|ローン|대출|贷款|貸款|สินเชื่อ/iu;
/** Between a name and "has received your payment". */
const HAS_ONLY = /^\s*(?:(?:has|have|hat|haben|ha|han|a|ont|heeft|hebben|har|on|je|ima)\s+)?(?:(?:now|just|already|successfully|bien|d[ée]j[àa]|ya|j[áa]|gi[àa]|correctamente|corretamente)\s+){0,2}$/iu;
/** The name right before the word for "received your payment": "Librairie du Port a bien reçu votre paiement", "ENEO accuse réception de votre règlement". */
const receiverOf = (source: string, reading: WorldReading): string | null => {
  const word = reading.receipt ? reading.marks.find(({ meaning }) => meaning === 'Y') : undefined;
  if (!word) return null;
  const line = source.slice(Math.max(0, word.start > (reading.titleEnd ?? 0) ? reading.titleEnd ?? 0 : 0, ...[...source.slice(0, word.start).matchAll(/[\n!:•|]|\.\s/g)].map((stop) => stop.index + stop[0].length)), word.start);
  const name = /((?:\p{Lu}|\p{Lo}|\d)[\p{L}\p{M}\d&'’.*-]*(?:\s+(?:\p{Lu}|\p{Lo}|\d|&)[\p{L}\p{M}\d&'’.*-]*){0,4})(?=(\s*(?:\p{L}+\s+){0,3})$)/u.exec(line);
  // "Спасибо за оплату" over "Алматыэнергосбыт: 6 870 ₸ за ноябрь": the name stands behind the thanks, in front of the sum.
  const behind = !name && reading.principal && reading.principal.start > word.end ? /^[\s!.:]*((?:\p{Lu}|\p{Lo})[\p{L}\p{M}\d&'’.-]*(?:\s+[\p{L}\p{M}\d&'’.-]+){0,4})\s*[:：]\s?$/u.exec(source.slice(word.end, reading.principal.start)) : null;
  if (behind && !AMOUNT_LABEL.test(source.slice(word.end, reading.principal!.start))) return behind[1];
  return name && HAS_ONLY.test(name[2]) && !/^(?:we|nous|wir|noi|nos|wij|vi|my|мы|ми|biz|kami)$/iu.test(name[1]) ? name[1] : null;
};
/** Another than the writer was paid: nobody's card bill, but the shop's or the biller's. */
const anotherReceived = (source: string, reading: WorldReading, bank: WorldEventContext['bank']): boolean => {
  const receiver = receiverOf(source, reading);
  return receiver !== null && !bank?.(receiver);
};
/** "We received a payment for your account ending in X2211": told by the bank that was paid, it is the bill of the card it issued. */
const paidIssuer = (source: string, reading: WorldReading, { issuer, bank }: WorldEventContext): boolean =>
  !!reading.receipt && reading.family === 'utility' && !!issuer?.(source) && !OTHER_DUES.test(source) && !anotherReceived(source, reading, bank);

/**
 * "مفوتر: 123 مدفوعات بنك الخليج", "Biller: Gulf Bank Credit Card": what a bank collects through a bill service is a card's
 * bill or a loan. Whose it is only the reader knows, so it is money sent on and not a purchase.
 */
const BANK_AS_BILLER = /(?:\b(?:biller|payee|service\s+provider)\b|(?<!\p{L})(?:(?:ال)?مفوتر|(?:ال)?جهة))\s*:[^\S\n]*([^\n]{0,40}?(?:\bbank\b|(?<!\p{L})(?:ال)?(?:بنك|مصرف)(?!\p{L}))[^\n]{0,40})|(?<!\p{L})[اإ]لى\s+((?:ال)?(?:بنك|مصرف)(?!\p{L})[^\n]{0,40})/iu;
const billerIsABank = (source: string, reading: WorldReading): 'transfer' | 'card-payment' | null => {
  const biller = reading.family === 'utility' && reading.direction === 'debit' ? BANK_AS_BILLER.exec(source) : null;
  return biller ? (/\bcards?\b|(?<!\p{L})(?:ال)?بطاق/iu.test(biller[1] ?? biller[2]) ? 'card-payment' : 'transfer') : null;
};

const paidToIssuer = oncePerReading((_, read): WorldReading => ({ ...read, family: 'card-payment', direction: 'credit' }));
const paidToAnybody = oncePerReading((source, read): WorldReading => ({ ...read, family: billerIsABank(source, read) ?? read.family }));
/** "Interest of ¤ was added to your account": a card company's own app tells what the card costs, and a bank what the savings bring. */
/** "£11.80 interest was added to your Barclaycard": what a card charges for its debt, however it is worded. */
const INTEREST_OF_A_CARD = /(?<!\p{L})(?:to|on)\s+your\s+(?:[\p{L}&.'’-]+\s+){0,3}?(?:credit\s*card|barclaycard|master\s?card|visa|amex|card\s+balance)(?!\p{L})/iu;
const INTEREST = /(?<!\p{L})(?:interest|zinsen|int[ée]r[êe]ts|intereses|juros|interessi|rente|odsetki|r[äa]nta|korko)(?!\p{L})/iu;
const eventOf = (source: string, read: WorldReading, context: WorldEventContext): UniversalBankEvent => {
  const reading = (paidIssuer(source, read, context) ? paidToIssuer : paidToAnybody)(source, read);
  const open = (figure: WorldFigure): boolean => isOpenFigure(source, figure, context);
  const nativeLedger = !!context.country && !!context.ledgerCurrency && WORLD_COUNTRIES[context.country]?.split('~')[0] === context.ledgerCurrency && !railElsewhere(source, context.country);
  // "USD 29.99 (THB 987.42)": the shop's own figure is the payment and the ledger's figure what the bank
  // says it charged, so the same dated-rate check every foreign payment passes compares the two.
  const principal = reading.foreign ?? reading.principal;
  const charged = reading.foreign ? reading.principal : null;
  const observations: UniversalMoneyObservation[] = [];
  for (const { figure, role } of reading.figures) {
    if (!figure.readings.length || role === 'R') continue;
    if (figure === principal) { observations.push({ role: 'transaction', field: moneyField(figure, nativeLedger, open) }); continue; }
    if (figure === charged) { observations.push({ role: 'unknown', field: moneyField(figure, nativeLedger, open) }); continue; }
    if (principal && (sameMoney(figure.readings[0], principal.readings[0]) || sameMoney(figure.readings[0], charged?.readings[0]))) continue;
    const known = EVENT_ROLE[role];
    if (known) { observations.push({ role: known, field: moneyField(figure, nativeLedger, open) }); continue; }
    // A total for the day, a condition or a reward is explained; a second possible payment is not.
    const explained = role !== '' && role !== 'm' ? true : !reading.candidates.includes(figure);
    if (explained && figure.unit === null) continue;
    observations.push({ role: 'unknown', field: moneyField(figure, nativeLedger, open, explained ? 'aggregate-money-field' : undefined) });
  }
  const amount = principal ? moneyField(principal, nativeLedger, open)
    : reading.candidates.length ? { value: null, evidence: 'ambiguous' as const, spans: reading.candidates.map(({ start, end }) => ({ start, end })), alternatives: reading.candidates.flatMap(({ readings: all }) => all).slice(0, 8), issues: ['amount-role-unresolved'] }
      : missingUniversalField<UniversalMoney>();
  const own = ownMove(source, reading);
  const tap = own ? null : tapLine(source, reading, context);
  // What a bank keeps for itself was paid to nobody else: "Une commission de …", "SMS Banking fee".
  const collected = own === null && reading.family === 'fee' ? collectedBy(source, reading, context) : null;
  const merchant = own ? null : tap && !soldNothing(tap.text, reading.why.includes('airtime')) ? tap : (reading.family === 'fee' ? collected : shopIn(source, reading, context.title, context.wallet));
  const day = paymentDay(source, reading, context.referenceDay);
  const limit = observations.find(({ role }) => role === 'credit-limit')?.field;
  const bare = own === null && (tap !== null || bareShop(source, reading, context));
  // "Paid into your account ending 4821 and debited from your account" names one account twice; a move between two is `own`.
  const tangled = own === null && reading.why.includes('both-ways');
  // "Payment of $1,286.58 posted for credit card 1950": the card's side of it, unless the account's is told.
  const direction = own ?? (bare ? 'debit' : tangled ? 'unknown' : reading.family === 'card-payment' && reading.direction === 'unknown' ? 'credit' : reading.direction);
  const debit = direction !== 'credit';
  const airtime = reading.family === 'topup' && debit && (PHONE_CREDIT.test(source) || reading.why.includes('airtime'));
  const said = reading.family === 'card-payment' ? (isAnotherCard(source, reading, day, context.referenceDay) ? null : reading.tail) : worldOwnDigits(source, { ...reading, direction }).own;
  const last4 = said?.digits.length === 4 ? said : null;
  const twoCards = namesTwoCards(source, reading);
  // "£50.00 moved to your Holiday Pot" says itself that it happened, whatever else is unknown in it.
  const aside = own !== null && setAside(source, reading);
  const stillToCome = day === null && dayStillToCome(source, reading, context.referenceDay);
  const moved = (reading.status === 'posted' || aside || bare) && !twoCards && !tangled && !stillToCome;
  // "Your salary of £2,000.00 has not arrived yet": no bank, however well known, may have it added first and checked after.
  const doubt = reading.why.some((reason) => DOUBTS.has(reason)) || stillToCome || (direction === 'credit' && INTEREST.test(source) && (/card(?!\p{L})/iu.test(context.writer ?? '') || INTEREST_OF_A_CARD.test(source))) || holdsUnknownWord(source, reading, merchant, context);
  return {
    version: 1, decision: 'review', family: own ? 'transfer' : bare ? 'purchase' : airtime ? 'utility' : collected ? (reading.marks.some(({ meaning }) => meaning === 'v') ? 'recurring-payment' : 'purchase') : EVENT_FAMILY[reading.family][debit ? 0 : 1], status: moved ? 'posted' : 'unknown', direction, amount,
    statementTotal: missingUniversalField(), minimumDue: missingUniversalField(),
    balance: reading.balance ? moneyField(reading.balance, nativeLedger, open) : missingUniversalField(), creditLimit: limit ?? missingUniversalField(),
    merchant: merchant ? { value: merchant.text.slice(0, 96), evidence: 'explicit', spans: [{ start: merchant.start, end: merchant.end }], alternatives: [], issues: [] } : missingUniversalField('merchant-unresolved'),
    transactionDate: day ? { value: day.value, evidence: 'explicit', spans: [{ start: day.start, end: day.end }], alternatives: [], issues: [] } : missingUniversalField('transaction-date-unresolved'),
    dueDate: missingUniversalField(), statementDate: missingUniversalField(),
    instrument: last4 ? { value: { kind: last4.kind, last4: last4.digits }, evidence: 'explicit', spans: [{ start: last4.start, end: last4.end }], alternatives: [], issues: [] } : missingUniversalField(),
    observations: observations.slice(0, 32),
    issues: ['world-lexicon', ...(moved ? [] : ['posting-status-unresolved']), ...((reading.unread && !aside && !bare) || doubt ? ['unread-wording'] : []), ...(direction === 'unknown' ? ['direction-unresolved'] : []), ...(own ? ['own-accounts'] : []), ...(twoCards ? ['conflicting-field-values'] : []),
      ...(merchant ? [] : ['merchant-unresolved']), ...(day ? [] : ['transaction-date-unresolved']),
      ...(reading.family === 'salary' ? ['world-salary'] : reading.family === 'loan' && debit ? ['world-loan'] : airtime ? ['world-airtime'] : reading.family === 'cashback' && !debit ? ['world-cashback'] : [])],
  };
};

/**
 * "Tesco £2.80", "REWE −2,80 €" over nothing else: a bank's own app that shows a business and an amount shows a
 * purchase. A person's name, a word more or a plus sign and it is asked about.
 */
const bareShop = (source: string, reading: WorldReading, context: WorldEventContext): boolean => {
  // An app that is not named may be a broker's, and one that is, is known for it: "APPLE INC 187,50 €" is a price there.
  if (!context.app || (!context.known && context.writer) || reading.status !== 'unknown' || reading.direction === 'credit' || !reading.principal || reading.principal.unit === null || reading.marks.length) return false;
  const shop = readWorldMerchant(source, reading);
  if (!shop || /\+\s?$/.test(source.slice(0, reading.principal.start))) return false;
  const [first, second] = [shop, reading.principal].sort((a, b) => a.start - b.start);
  if (/[\p{L}\d]/u.test(source.slice(0, first.start) + source.slice(first.end, second.start).replace(/^,\s?\p{Lu}[\p{Lu}\p{M}' -]{1,30}(?=\s)/u, '') + source.slice(second.end))) return false;
  // "ALBERGO MIRAMARE 12,50 €", "OSTERIA DEL SOLE, BOLOGNA 32,00 €": printed the way a card's own list prints it, and a business by its own word.
  return !!context.known?.(shop.text) || (/\p{Lu}/u.test(shop.text) && shop.text === shop.text.toUpperCase() && letterCount(shop.text) >= 4 && /[.,]\d{2}(?!\d)/.test(source.slice(reading.principal.from, reading.principal.to)) && tradesOf(shop.text).length > 0 && !namesAPerson(shop.text));
};

/** What the words themselves say against the payment: it did not happen, it was an earlier one, it is asked, it was taken back. */
const DOUBTS: ReadonlySet<string> = new Set(['bundle', 'to-sender', 'refund-out', 'denied', 'earlier', 'came-back', 'paperwork', 'asked', 'taken-back', 'undecided', 'alarm', 'nearly', 'doubted', 'two-payments', 'another-spent', 'recalled', 'put-right', 'from-name']);
/**
 * A card, an amount, a shop and no verb the lists know. Where a script has no capitals nothing shows that a word is unknown,
 * and it may say that the payment failed: "વ્યવહાર નિષ્ફળ ગયો".
 */
const AMOUNT_OR_DAY = /ใหม่|ໃໝ່|ថ្មី|အသစ်|ยอด(?:เงิน)?|จำนวน(?:เงิน)?|วันที่|เวลา|เมื่อ|ผ่าน|บาท|ท่าน|ของคุณ|ธนาคาร|ຈ(?:ຳ|ໍາ)ນວນ(?:ເງິນ)?|ວັນທີ|ມູນຄ່າ|ກີບ|(?:ຂອງ)?ທ່ານ|ຜ່ານ|ທະນາຄານ|ເວລາ|ຈາກ|ចំនួន(?:ទឹក)?(?:ប្រាក់)?|ទឹកប្រាក់|របស់(?:លោក)?អ្នក|រៀល|ម៉ោង|ថ្ងៃទី|ធនាគារ|កាលបរិច្ឆេទ|(?:ငွေ)?ပမာဏ|ကျပ်|အချိန်|(?:ရက်|နေ့)စွဲ|သင့်|သင်၏|ဘဏ်|จาก|(?:ال)?(?:مبلغ|قيمة|قيمه|تاريخ|ساعة|ساعه|وقت)|ב?(?:סכום|סך|תאריך|שעה)|राशि|रुपये|रुपए|दिनांक|रु|টাকা|তারিখ|পরিমাণ|金[额額]|日期|时间|時間|日時|交易|お客様の|新しい|がありました|일시|금액|თანხა|გამოყენებით|ব্যবহার|[\p{L}\p{M}]*(?:बैंक|बँक|ব্যাংক|ব্যাঙ্ক|வங்கி|බැංකු|బ్యాంక్|ಬ್ಯಾಂಕ್|ബാങ്ക്|બેંક|ਬੈਂਕ|بانک|بینک|בנק|ბანკ)[\p{L}\p{M}]*/gu;
const holdsUnknownWord = (source: string, reading: WorldReading, merchant: WorldName | null, context: WorldEventContext): boolean => {
  if (!reading.why.includes('line') || !reading.clause || !reading.principal) return false;
  const { start } = reading.clause; const paid = reading.principal.end;
  // What is left on the card, and what to do "if this was not you", is another matter.
  const end = Math.min(reading.clause.end, ...reading.marks.filter((mark) => 'IBA'.includes(mark.meaning) && mark.start >= paid).map((mark) => mark.start));
  const plain = source.slice(start, end);
  const known = [...reading.marks, ...reading.figures.map(({ figure }) => figure), ...reading.shops, ...(merchant ? [merchant] : []),
    ...[...plain.matchAll(AMOUNT_OR_DAY)].map((word) => ({ start: start + word.index, end: start + word.index + word[0].length }))];
  const saysNothing = plainWordIn(context.country);
  return [...plain.matchAll(/[\p{Lo}\p{Script=Georgian}][\p{L}\p{M}]*/gu)].some((word) => !YOU.has(word[0]) && !saysNothing(word[0]) &&
    [...word[0].matchAll(/\p{L}/gu)].filter((letter) => { const at = start + word.index + letter.index; return !known.some((item) => item.start <= at && item.end > at); }).length >= 3);
};
/** The only day beside the money is still to come. */
const comesLater = (source: string, reading: WorldReading, context: WorldEventContext): boolean =>
  dayStillToCome(source, reading, context.referenceDay) && readWorldDay(source, context.referenceDay) === null;

/** Failed, waiting, still to come, asked for, offered: what a sentence says of a payment that was not made. */
const NOT_MADE = 'XHFQPDO';
/** Words that name what such a sentence is about: another payment, a bill, a loan, a refund. */
const OWN_SUBJECT = 'zpntVblvufrkay';
/**
 * "You spent £12.40 at Tesco. Your pot transfer failed, tap to fix it.", "A $35.00 overdraft fee was charged because a payment was
 * returned unpaid.": one sentence tells a payment that was made, another something else that was not. The message without those
 * others, for Review to ask about, or null when there is one story.
 */
export const worldWithoutTheOthers = (source: string, context: WorldEventContext): string | null => {
  const reading = worldReading(source, context);
  const amount = reading?.principal;
  if (!reading || !amount || (['unknown', 'code', 'informational'].includes(reading.status) && !reading.why.includes('only:L')) || reading.why.some((reason) => DOUBTS.has(reason) || reason === 'tally')) return null;
  const pieces = storiesOf(source);
  const own = pieces.find(({ from, to }) => amount.start >= from && amount.start < to);
  if (!own) return null;
  const within = (piece: { from: number; to: number }, meanings: string): boolean => reading.marks.some((mark) => meanings.includes(mark.meaning) && mark.start >= piece.from && mark.end <= piece.to);
  // "你在星巴克付款45.60元" has no word for "done", and needs none.
  const told = within(own, 'dZYcM') || /在\S{1,24}(?:付款|支付|消[费費])/u.test(source.slice(own.from, own.to));
  // "You received SGD 500.00. To release funds verify at …", "… Accept it by 20 Oct": behind money that came in, a sentence with
  // no subject of its own is about that money.
  const cameIn = within(own, 'cwi') || reading.direction === 'credit';
  // "Transaction reverted.", "Pago rechazado.", "It was reversed.": failing words about nothing else are the verdict on this payment.
  const verdict = (piece: { from: number; to: number }): boolean => {
    if (piece === own || !within(piece, 'X')) return false;
    const inside = reading.marks.filter((mark) => mark.start >= piece.from && mark.end <= piece.to);
    if (inside.some(({ meaning }) => OWN_SUBJECT.includes(meaning) && !'zp'.includes(meaning) && !within(own, meaning === 'n' ? 'nd' : meaning))) return false;
    const rest = inside.reduce((text, { start, end }) => text.slice(0, start) + ' '.repeat(end - start) + text.slice(end), source).slice(piece.from, piece.to);
    const words = rest.match(/[\p{L}\p{M}\p{Nd}]+/gu) ?? [];
    return words.length <= 3 && words.every((word) => word.length <= 4 && !/^(?:your|tu|tus|su|sua|seu|teu|tua|ton|ta|votr|dein|ihre|ihr|din|ditt|je|jouw|uw|twoj|ваш|ваша|твой)$/iu.test(word));
  };
  if (pieces.some(verdict)) return null;
  const others = pieces.filter((piece) => piece !== own && ![reading.tail, reading.balance].some((span) => span && span.start >= piece.from && span.end <= piece.to) &&
    (within(piece, NOT_MADE) || /[?？؟]\s*$/.test(source.slice(piece.from, piece.to))) && ((told && !cameIn) || within(piece, OWN_SUBJECT)));
  if (!others.length || (!told && !within(own, 'm'))) return null;
  const text = others.reduce((rest, { from, to }) => rest.slice(0, from) + ' '.repeat(to - from) + rest.slice(to), source);
  const alone = worldReading(text, context);
  return alone?.principal?.start === amount.start && MOVED.has(alone.status) && !alone.why.some((reason) => DOUBTS.has(reason)) ? text : null;
};

/** Money put in a pot of the reader's own is told by its own words, unless the message says it did not happen. */
const setAside = (source: string, reading: WorldReading): boolean => (MOVED.has(reading.status) || reading.status === 'unknown' || reading.status === 'informational') && !reading.why.some((reason) => DOUBTS.has(reason)) &&
  ownMove(source, reading) !== null && putAside(source) !== null;

/** The payment this message reports, or null when it reports none (or nothing readable). */
export const worldMovement = (source: string, context: WorldEventContext): UniversalBankEvent | null => {
  const reading = worldReading(source, context);
  return reading && (reading.principal || reading.candidates.length) && (MOVED.has(reading.status) || setAside(source, reading) || bareShop(source, reading, context) || tapLine(source, reading, context) !== null) ? eventOf(source, reading, context) : null;
};

/** Not a payment that was made: no answer to such a message says anything of the next one. */
const NOT_A_PAYMENT: ReadonlySet<WorldStatus> = new Set(['failed', 'future', 'pending', 'request', 'code', 'promo', 'due']);
/** Words that tell what happened to money; and those that only name a payment, which are no shop's name either. */
const TELLS_WHAT = 'dcnhijzZKGVXHFQDIrPUwOTWS';
const NAMES_A_PAYMENT = 'pafsbvkuqylt';
/** What the reader knows of a message whose layout is kept with a question or compared with a confirmed one (confirmed-layout.ts). */
export const worldLayoutView = (source: string, context: WorldEventContext): Omit<LayoutView, 'money'> | null => {
  const reading = worldReading(source, context);
  if (!reading) return null;
  const event = eventOf(source, reading, context);
  let nots: { start: number; end: number }[] | null = null;
  return {
    name: event.merchant.spans[0] ?? null,
    read: event.issues.includes('own-accounts') ? 'own' : event.direction === 'debit' || event.direction === 'credit' ? event.direction : null,
    open: !NOT_A_PAYMENT.has(reading.status),
    tells: (start, end, where) => reading.marks.some((mark) => mark.start < end && mark.end > start && (TELLS_WHAT.includes(mark.meaning) || (where === 'name' && NAMES_A_PAYMENT.includes(mark.meaning)))) ||
      (where === 'gap' && (nots ??= notsIn(source)).some((word) => word.start < end && word.end > start)),
  };
};
/**
 * The payment a message with a confirmed layout tells of. The sum, the side and the name stand where the person confirmed them;
 * the day, the card, what is left and the kind of payment are the reader's own.
 */
export const worldConfirmed = (source: string, context: WorldEventContext, { money, direction, own, sum, name }: ConfirmedLayoutMatch): UniversalBankEvent | null => {
  const reading = worldReading(source, context);
  if (!reading) return null;
  const figure = reading.figures.find(({ figure: { start, end } }) => start < sum.end && end > sum.start)?.figure ?? null;
  const event = eventOf(source, { ...reading, status: 'posted', direction, principal: figure, foreign: null, candidates: [], why: [], unread: false, balance: reading.balance === figure ? null : reading.balance }, context);
  const amount: UniversalField<UniversalMoney> = { value: money, evidence: 'explicit', spans: [sum], alternatives: [], issues: [] };
  const merchant = event.merchant.spans[0];
  // "REWE Markt GmbH" is what the reader makes of "REWE Markt GmbH 1234": its own name, while it stands in the same place.
  const named = !own && name && !(merchant && merchant.start >= name.start && merchant.end <= name.end) ? source.slice(name.start, name.end).replace(/\s+/gu, ' ').slice(0, 96) : null;
  return {
    ...event, direction, status: 'posted', amount,
    family: own ? 'transfer' : event.issues.includes('own-accounts') || event.direction !== direction ? EVENT_FAMILY[reading.family][direction === 'credit' ? 1 : 0] : event.family,
    merchant: own ? missingUniversalField('merchant-unresolved') : named ? { value: named, evidence: 'explicit', spans: [name!], alternatives: [], issues: [] } : event.merchant,
    observations: [{ role: 'transaction', field: amount }, ...event.observations.filter(({ role }) => role !== 'transaction')],
    issues: ['world-lexicon', ...event.issues.filter((issue) => /^world-(?!lexicon)/.test(issue)), ...(own ? ['own-accounts'] : [])],
  };
};

/** Why the message is not a payment that happened (declined, a code, an offer, a bill still to pay), or null. */
export const worldRefusal = (source: string, context: WorldReadContext): WorldStatus | null => {
  const status = worldReading(source, context)?.status ?? null;
  return status && status !== 'unknown' && !MOVED.has(status) ? status : null;
};

/** The country whose money and words to read in: the bank's own, the person's, or the only one that uses the ledger's currency. */
const ONLY_HOME = new Map<string, string | null>();
export const worldCountry = (country: string | null | undefined, ledgerCurrency: string | null): string | null => {
  if (country && WORLD_COUNTRIES[country]) return country;
  if (!ledgerCurrency) return null;
  if (!ONLY_HOME.size) for (const [code, row] of Object.entries(WORLD_COUNTRIES)) { const currency = row.split('~')[0]; ONLY_HOME.set(currency, ONLY_HOME.has(currency) ? null : code); }
  return ledgerCurrency === 'USD' ? 'US' : ONLY_HOME.get(ledgerCurrency) ?? null;
};

/** Where the person lives, and the ledger's money when it is another country's: they may still bank there (alert-market-detection.ts). */
export const homeBanking = (country: string | null | undefined, ledgerCurrency: string | null): { homeCountry: string | null; homeMoney: string[]; foreignLedger: string | null } => {
  const [main, written] = (country && WORLD_COUNTRIES[country]?.split('~')) || ['', ''];
  const homeMoney = [main, ...written.split('|')].filter((code) => /^[A-Z]{3}$/.test(code)); // Panama's are the balboa and the dollar
  return { homeCountry: country ?? null, homeMoney, foreignLedger: homeMoney.includes(ledgerCurrency ?? '') ? null : ledgerCurrency };
};

/**
 * Whether the text itself shows it comes from the reader's bank or wallet: a
 * card's or account's last digits, a balance, or its words. A shop's own
 * receipt ("You have paid parking fee of KES 200") has none and repeats a
 * payment the bank reports too, so from a text message it waits in Review.
 */
const IN_YOUR_WALLET = /\b(?:in|to|into)\s+your\s+(?:[\p{L}&'’-]+\s+){0,3}?(?:balance|wallet)\b/iu;
export const worldNamesBank = (source: string, context: WorldReadContext): boolean => {
  const reading = worldReading(source, context);
  return !!reading && !reading.receipt && (reading.tail !== null || reading.balance !== null || reading.marks.some(({ meaning }) => meaning === 'C' || meaning === 'N') || IN_YOUR_WALLET.test(source));
};

/** The last digits of the reader's own card or account, or what is left on it. A friend who tells of a payment has neither. */
export const worldNamesOwnAccount = (source: string, context: WorldReadContext): boolean => {
  const reading = worldReading(source, context);
  return !!reading && !reading.receipt && (reading.tail !== null || reading.balance !== null);
};

/**
 * "Ai primit 300,00 MDL de la Elena C.", "PHP 5,000.00 has been credited to your GCash wallet": who paid, or the reader's own
 * account, told by the app. "Boy received £5,000 from Tesco" has somebody in front, and "Sent £20 to your account" is a friend's.
 */
export const worldTellsReader = (source: string, context: WorldReadContext, title: string): boolean => {
  const reading = worldReading(source, context);
  if (reading?.direction !== 'credit' || !reading.marks.some(({ meaning }) => meaning === 'c')) return false;
  if (reading.marks.some(({ meaning }) => meaning === 'w') || IN_YOUR_WALLET.test(source)) return true;
  const name = readWorldMerchant(source, reading);
  return !!name && name.text.toLowerCase() !== title.toLowerCase() && reading.marks.some(({ meaning, end }) => meaning === 'g' && end <= name.start && name.start - end <= 3);
};

/** The hour or the day of the payment stands in the text. */
export const worldTellsWhen = (source: string, context: WorldReadContext): boolean => worldReading(source, context)?.dated === true;

/** Both of them: the ledger line of a bank, "… card ***6620, 11/10/2026 17:48. Sold disponibil: 2,310.97 RON". */
export const worldNamesWholeAccount = (source: string, context: WorldReadContext): boolean => {
  const reading = worldReading(source, context);
  return !!reading && !reading.receipt && reading.tail !== null && reading.balance !== null;
};

/** More than a heading: what is left on the account or of the card's limit is printed, a finished verb stands beside the reader's own card or account, or the bank's own app or sender name says it. */
export const worldShowsBooking = (source: string, context: WorldReadContext, fromBank = false): boolean => {
  const reading = worldReading(source, context);
  return !!reading && (((!!context.app || fromBank) && reading.status === 'posted') || reading.balance !== null || (reading.tail !== null && reading.marks.some(({ meaning }) => 'dcZMAL'.includes(meaning))));
};

/** "Autorisierung 45,60 € REWE": the noun, and not the "Autorización: 482913" that numbers a finished payment. */
const AUTHORISATION = /速報|(?<!\p{L})(?:provizyon|authori[sz]ation|autoris(?:ation|ierung|asjon|ering|atie)|autori[sz]aci[óo]n|autoriza[çc][ãa]o|autorizzazione|autoryzacj[aię]|autorizác(?:ia|ie)|autorizac[eií]|autorizare|авторизац(?:ия|ии|ию|ія|ії|ію)|оторизаци[яи])(?!\p{L})(?!\s*(?:code|n[ouº°]|nr|num)(?!\p{L}))(?!\s*[:#]?\s*[A-Z]*\d{4,}(?![\d.,]))/iu;
/**
 * Whether the bank only says that it authorised the payment: "authorised", "autorisé", "genehmigt", and nowhere "posted".
 * Many banks write once more when they book it (booked-payments.ts). "TJK4AB12CD Confirmed. Ksh450.00 paid to NAIVAS" has
 * a word of its own for the money that left, so nothing more will come.
 */
export const worldAuthorised = (source: string, context: WorldReadContext): boolean => {
  const reading = worldReading(source, context);
  if (reading?.direction !== 'debit') return false;
  const approved = reading.marks.filter(({ meaning }) => meaning === 'G');
  const noun = AUTHORISATION.exec(source);
  if (!approved.length && !noun) return false;
  // "godkänt" also tells that a payment is finished, and "provizyon alındı" is finished and an authorisation. Neither books it.
  const said = [...approved, ...(noun ? reading.marks.filter(({ meaning, start, end }) => meaning === 'd' && start < noun.index + noun[0].length && end > noun.index) : [])];
  return !reading.marks.some(({ meaning, start, end }) => (meaning === 'K' || (meaning === 'd' && approved.length > 0)) && !said.some((word) => word.start < end && word.end > start));
};

/** "Ana received your £20", "Your transfer … was credited to their account": what the reader sent is where it was sent to. */
export const worldReachedPayee = (source: string, context: WorldReadContext): boolean => {
  const reading = worldReading(source, context);
  return reading?.direction === 'debit' && ['reached', 'passed-on', 'arrived'].some((reason) => reading.why.includes(reason));
};

/** The short names of services and taxes in a bank's own charge: "SMS", "GST", "FED". */
const OF_THE_BANK = /^(?:sms|atm|gst|vat|fed|iva|iof|tva|igv|pos|kdv|bsmv|meps|ibft|neft|imps|rtgs|upi|swift|iban|visa|mastercard|dcc|bi-?fast|bsnl)(?![\p{L}\d])/iu;
/**
 * Who a charge was paid to, when that is somebody else than the bank: "buwanang singil ng Netflix", "Ignitis" in the title over
 * "mokestis sumokėtas", a package that is renewed. Anything else that looks like a name beside a bank's own fee is a word nobody knows.
 */
const collectedBy = (source: string, reading: WorldReading, context: WorldEventContext): WorldName | null => {
  const name = shopIn(source, reading, context.title, context.wallet);
  if (!name || letterCount(name.text) < 3 || OF_THE_BANK.test(name.text) || name.text.split(/[\s-]+/).some((word) => BANK_WORD.test(word))) return null;
  const titled = !!context.title && source.startsWith(context.title) && name.start < context.title.length;
  return titled || isBrandName(name.text) || reading.marks.some(({ meaning }) => meaning === 'v' || meaning === 'b') ? name : null;
};
/**
 * What another reader's plain "purchase" really was, when the message's own words say so and none of them speaks of a
 * purchase: money "sent" to somebody, or cash taken from a machine.
 */
export const worldKind = (source: string, context: WorldEventContext): 'transfer' | 'cash-withdrawal' | 'fee' | null => {
  const reading = worldReading(source, context);
  // "Transaction cost, Ksh7.00" is a fee and says nothing about a purchase.
  const bought = reading?.marks.some((mark) => mark.meaning === 'p' && !reading.marks.some((fee) => fee.meaning === 'f' && fee.start <= mark.start && fee.end >= mark.end));
  if (reading?.status !== 'posted' || reading.direction !== 'debit' || bought) return null;
  if (reading.family === 'cash-withdrawal') return 'cash-withdrawal';
  if (reading.family === 'fee') return collectedBy(source, reading, context) ? null : 'fee';
  return reading.family === 'transfer' && reading.marks.some(({ meaning }) => meaning === 'V') ? 'transfer' : null;
};

/** A reference or transaction number of the bank's own: "Ref: 004182937615", "Comprobante 2026…". */
export const worldQuotesReference = (source: string, context: WorldReadContext): boolean =>
  !!worldReading(source, context)?.marks.some(({ meaning, end }) => meaning === 'R' && /^[\s:#.º°no-]{0,6}[A-Z\d-]*\d{4,}/i.test(source.slice(end, end + 32)));

/**
 * The reader's own card or account in a row another reader produced: its digits where that reader found none, and none
 * where it took the payee's ("sent to KARMA WANGMO, BoB A/C ****8834"). `undefined` leaves the row as it is.
 */
export const worldOwnCard = (
  source: string, taken: string | null, direction: UniversalBankEvent['direction'], context: WorldReadContext,
): { last4: string; kind: 'account' | 'unknown'; sort: 'credit' | 'debit' | 'unknown' } | null | undefined => {
  const reading = worldReading(source, context);
  if (!reading || reading.family === 'card-payment' || direction === 'unknown') return undefined;
  const { own, theirs } = worldOwnDigits(source, { ...reading, direction });
  if (taken !== null && (own?.digits === taken || !theirs.includes(taken))) return undefined;
  return own && own.digits.length > 2 ? { last4: own.digits, kind: own.kind === 'account' ? 'account' : 'unknown', sort: cardSort(source, own.start, own.end) } : taken === null ? undefined : null;
};

type Moneys = readonly { currency: string | null | undefined; minorUnits: string | number | undefined }[];
/** Both readers must be looking at the same payment. */
const samePayment = (reading: WorldReading, moneys: Moneys): boolean => [...(reading.principal?.readings ?? []), ...(reading.foreign?.readings ?? [])].some((seen) =>
  moneys.some((money) => seen.currency === money.currency && String(seen.minorUnits) === String(money.minorUnits)));

/** "EQUITY PAYBILL ACCOUNT", "CO-OPERATIVE BANK MONEY TRANSFER": a bank's own number takes money into an account, often the reader's. */
const BANK_PAYBILL = /\b(?:bank|paybill|money transfer)\b/i;
const PAYBILL = /\b(?:sent|paid)\s+to\s+(\p{Lu}[^\n\d]{2,40}?)\s+for\s+account\s+[A-Z\d]/u;
/**
 * The shop an alert names, for a purchase or a bill another reader built without one. Never the other side of a
 * transfer: a person's name must not turn a transfer into spending.
 */
export const worldShop = (source: string, moneys: Moneys, context: WorldEventContext): WorldName | null => {
  const reading = worldReading(source, context);
  // "Ksh2,350.00 sent to NAIROBI WATER for account 2204471": only a company is paid under a customer's number.
  const paybill = PAYBILL.exec(source);
  if (!reading?.principal || (paybill && BANK_PAYBILL.test(paybill[1])) || (!paybill && ['transfer', 'cash-withdrawal', 'card-payment', 'fee', 'salary', 'loan'].includes(reading.family)) || ownMove(source, reading)) return null;
  const same = samePayment(reading, moneys);
  if (same && paybill) { const start = paybill.index + paybill[0].indexOf(paybill[1]); return { text: paybill[1], start, end: start + paybill[1].length }; }
  return same ? shopIn(source, reading, context.title, context.wallet) : null;
};

/** Who a transfer went to: "Sent Rs.250.00 … To SWIGGY", "Pix … para PADARIA SOL LTDA". Whether that is a shop or a person is the caller's question. */
export const worldPayee = (source: string, moneys: Moneys, context: WorldEventContext): WorldName | null => {
  const reading = worldReading(source, context);
  if (reading?.direction !== 'debit' || ownMove(source, reading) || !samePayment(reading, moneys)) return null;
  const paybill = PAYBILL.exec(source);
  if (paybill && BANK_PAYBILL.test(paybill[1])) return { text: paybill[1], start: paybill.index, end: paybill.index + paybill[0].length };
  // "You paid Rs 456.00 to ZOMATO" may be read as either, and a subscription or a phone credit is paid to a company:
  // "Abo-Zahlung … an Spotify AB", "₹299 recharge for Jio 98******12", "Hai inviato un pagamento … a Esselunga".
  const payee = ['transfer', 'purchase', 'unknown', 'recurring-payment', 'utility', 'topup'].includes(reading.family) ? readWorldMerchant(source, reading) : null;
  return payee && soldNothing(payee.text, reading.why.includes('airtime')) ? null : payee;
};

/**
 * Whether the card or account beside an incoming payment is the reader's own:
 * a card or account word stands next to its digits, and nothing before them
 * names the payer ("from A/C 1234", "de OUEDRAOGO ISSA 07***220").
 */
export const worldNamesOwnTail = (source: string, context: WorldReadContext, nobody = false): boolean => {
  const reading = worldReading(source, context);
  if (!reading) return false;
  // "R500.00 credited to acc ...1234", and no word of who sent the text: four digits alone prove nothing. A bank also says
  // "your", when it was, or what is left.
  if (nobody && !reading.balance && !reading.dated && !reading.marks.some(({ meaning, start, end }) => 'wCN'.includes(meaning) &&
    // "στον λογαριασμό σας ***4471", "на Вашата сметка", "kontoen din": the word may stand behind the account.
    YOURS.test(source.slice(Math.max(0, start - 12), end) + (/^\s\p{L}{2,14}(?!\p{L})/u.exec(source.slice(end))?.[0] ?? '')))) return false;
  // "received … in your Meezan Bank A/C ***0283", "您帳號後5碼20571"; and "*260174 / 입금 1,200,000원 / 잔액 …": what is left is told to the owner of the digits.
  // On a UAE or Saudi ledger such a receipt stays a question, on the iPhone as on Android.
  const mine = reading.direction === 'credit' && !/^(?:AED|SAR)$/.test(context.ledgerCurrency ?? '') ? worldOwnDigits(source, { ...reading, direction: 'credit' }) : null;
  if (mine?.own && (mine.sure >= 4 || (reading.balance !== null && reading.dated && !reading.marks.some(({ meaning }) => meaning === 'g')))) return true;
  const tail = reading.tail;
  if (!tail) return false;
  const sentence = Math.max(source.lastIndexOf('\n', tail.start), source.lastIndexOf('. ', tail.start)) + 1;
  const beside = reading.marks.some(({ meaning, start, end }) => (meaning === 'C' || meaning === 'N' || meaning === 'w') &&
    (end <= tail.start ? tail.start - end <= 24 : start - tail.end <= 24));
  // "from JOHN to your account *1234", "de PAIE de 1 245 $ (HYDRO) au compte … 4471": the later "to" owns the digits.
  const into = Math.max(0, ...reading.marks.filter((mark) => 'ow'.includes(mark.meaning) && mark.end <= tail.start && !reading.marks.some((other) => other.meaning === 'g' && other.start < mark.end && other.end > mark.start)).map(({ end }) => end));
  // "od obchodnika NOTINO.CZ byla pripsana na kartu *6618", "de RAPPI PERU en tu tarjeta *7764": the verb, the figure or "on your card" ends the payer's name.
  const word = Math.max(-1, ...reading.marks.filter(({ meaning, end }) => 'CN'.includes(meaning) && end <= tail.start && tail.start - end <= 24).map(({ start }) => start));
  const landed = word >= 0 && (landsOn(source.slice(0, word)) || YOURS.test(source.slice(word, tail.start)));
  const payer = !landed && reading.marks.some(({ meaning, start, end }) => meaning === 'g' && start >= sentence && end <= tail.start && tail.start - end <= 48 && end > into &&
    !reading.marks.some((other) => 'dcZ'.includes(other.meaning) && other.start >= end && other.end <= tail.start) && !reading.figures.some(({ figure }) => figure.start >= end && figure.end <= tail.start));
  return beside && !payer;
};

/**
 * Whether this reading, sure of itself, says the money went the other way. A card bill's payment is seen from either side,
 * and so is "from your account *1111 to your account *2222".
 */
export const worldTellsOtherSide = (source: string, direction: UniversalBankEvent['direction'], context: WorldReadContext): boolean => {
  const reading = worldReading(source, context);
  return !!reading && reading.status === 'posted' && reading.family !== 'card-payment' && !(OWN_BOTH.test(source) && !OWN_FROM.test(source) && !OWN_TO.test(source)) &&
    ((reading.direction === 'debit' && direction === 'credit') || (reading.direction === 'credit' && direction === 'debit'));
};
/** Both readers found the payment but not the same money: "NT$1,280元" is Taiwan's dollar, not yuan; "N17,025.80 … (USD 11.99)" left the account in naira. */
export const worldReadsOtherMoney = (source: string, event: Pick<UniversalBankEvent, 'amount'> & Partial<Pick<UniversalBankEvent, 'observations'>>, context: WorldReadContext, booked: UniversalMoney | null = null): boolean => {
  const reading = worldReading(source, context); const theirs = event.amount.value; const mine = reading?.principal;
  if (mine && (theirs || booked) && (mine.doubt || moneyKinds(mine) > 1)) return true;
  // The older reader saw a bare "$", and the reader's own dollars are about to be booked. "$45.60 US Dollars" are not those.
  if (!theirs && booked && mine && reading.status === 'posted') return [mine, reading.foreign].some((figure) => figure?.unit != null && figure.readings.length === 1 && figure.readings[0].currency !== booked.currency &&
    Number(figure.readings[0].minorUnits) / 10 ** figure.readings[0].exponent === Number(booked.minorUnits) / 10 ** booked.exponent);
  // "NAIVAS 1234 KES 450": the older reader took a number that may be the branch's.
  if (theirs && reading?.figures.some(({ figure }) => figure.garbled && event.amount.spans?.some(({ start, end }) => start < figure.end && end > figure.start))) return true;
  if (reading?.status !== 'posted' || !theirs || !mine || mine.unit === null || mine.readings.length !== 1) return false;
  // "USD 12.00 (INR 1,003.50)": the shop's figure with the charged one beside it is the same payment, already whole.
  if (reading.foreign && sameMoney(reading.foreign.readings[0], theirs) && event.observations?.some(({ role, field }) => role === 'unknown' && sameMoney(field.value ?? undefined, mine.readings[0]))) return false;
  return reading.foreign !== null || !sameMoney(mine.readings[0], theirs);
};
/** Both readers found the same money going the same way. */
export const worldAgrees = (source: string, event: Pick<UniversalBankEvent, 'amount' | 'direction'>, context: WorldReadContext): boolean => {
  const reading = worldReading(source, context); const mine = reading?.principal;
  return reading?.status === 'posted' && reading.direction === event.direction && !reading.foreign && mine?.readings.length === 1 && sameMoney(mine.readings[0], event.amount.value ?? undefined);
};
/** The same, strict enough to overrule a layout that is proven: one story only, told beside the amount. */
export const worldOverrules = (source: string, direction: UniversalBankEvent['direction'], context: WorldReadContext): boolean => {
  // "AED 250.00 has been processed to your card in error" is put right, not spent, though how far it got is open.
  const put = worldReading(source, context);
  // "AED 870.00 transferred to ADAM NOUR A/C XXX1111 from HANA YUSUF": the digits the bank prints are its own customer's as likely as not.
  // …and so is "Purchase of 45.90 cancelled": what was taken is there again.
  if (direction === 'debit' && put?.why.includes('own-digits')) return true;
  if (direction === 'debit' && put?.direction === 'credit' && (put.why.includes('put-right') || (put.status === 'posted' && put.why.includes('paid-back')))) return true;
  // "Payment sent: your e-Transfer of $310.00 to NORTHSHOP was deposited": it reached the one it was sent to.
  if (direction === 'credit' && put?.status === 'posted' && put.direction === 'debit' && put.why.includes('passed-on')) return true;
  if (!worldTellsOtherSide(source, direction, context)) return false;
  const { marks, principal } = worldReading(source, context)!;
  // "Payment received / A PATEL has paid £120.00 into your FlexDirect account ending 6634": whoever paid, it went into the reader's.
  if (direction === 'debit' && principal && marks.some((mark) => mark.meaning === 'd' && mark.end <= principal.start) &&
    marks.some((mark) => mark.meaning === 'w' && mark.start >= principal.end && mark.start - principal.end <= 3) &&
    !/^\s*in?to\s+your\s+\p{L}+['’]s?(?!\p{L})/iu.test(source.slice(principal.end))) return true;
  // A heading above the amount is about it; a sentence or line after it is another story.
  const apart = (mark: WorldMark): boolean => !!principal && (mark.start >= principal.end ? /[.!?؟۔](?:\s|$)|\n/u.test(source.slice(principal.end, mark.start))
    : /[.!?؟۔]\s/u.test(source.slice(mark.end, principal.start)));
  return !(marks.some((mark) => mark.meaning === 'd') && marks.some((mark) => mark.meaning === 'c')) && !marks.some((mark) => mark.meaning === 'r' && apart(mark));
};
/** A second opinion on an alert the other readers would add: it did not happen, it went the other way, or it paid off a card. */
const NOT_MOVED: ReadonlySet<WorldStatus> = new Set(['failed', 'pending', 'future', 'due', 'request', 'code', 'promo']);
/** "Upcoming payment" over "Netflix subscription AED 39.00", "Card payment pending" over the shop and the sum: the heading of the notice says that nothing has moved yet. */
export const worldHeadingHoldsBack = (source: string, title: string, context: WorldReadContext): boolean => {
  const reading = worldReading(source, context);
  const holds = (letters: string): boolean => reading!.marks.some((mark) => mark.end <= title.length && letters.includes(mark.meaning));
  return !!reading && source.startsWith(title) && (reading.why.includes('no-payment') || (['future', 'pending', 'failed', 'request'].includes(reading.status) && holds('FHXQ')) || (['due', 'informational', 'request'].includes(reading.status) && holds('DW')) ||
    // "Exchange rate alert" over the figure and a card: the heading is the figure's own name.
    reading.why.some((why) => /^only:[RLBAS]$/.test(why) && holds(why.slice(-1))));
};
/**
 * What stops a row of the UAE and Saudi grammar, which was made for the alerts of its own banks and takes "رمز مؤقت 4321 لإتمام شراء بمبلغ …"
 * for the purchase: a code, an offer ("قسّط ما اشتريته بمبلغ …"), a payment that failed, waits or comes later, a total ("مجموع ما أنفقته هذا الشهر …").
 */
const SAYS_NO_PAYMENT: ReadonlySet<WorldStatus> = new Set(['failed', 'pending', 'future', 'request', 'code', 'promo', 'informational']);
/**
 * The lines in which those banks tell a payment: "AED 64.00 spent at …", "Purchase of AED 64.00 with Credit Card ending 2211 at …", "Credit Card Purchase / Card No XXXX2211 / …",
 * "شراء انترنت / بطاقة:2211;مدى / مبلغ:SAR 64". What another sentence adds (points that do not suffice, the next fee, a refund that was asked for) takes nothing back.
 */
const TOLD_BY_ITS_BANK = new RegExp([
  String.raw`^\P{L}*(?:note:\s*)?(?:AED|SAR|Dhs?\.?|SR)\s?[\d,.]+\s+(?:has\s+(?:now\s+)?been\s+|was\s+)?(?:spent|charged|debited|deducted|withdrawn|purchase)(?!\p{L})`,
  String.raw`^\P{L}*purchase\s+of\s+[A-Z]{2,3}\s?[\d,.]+\s+(?:with|on|using)\s+(?:your\s+)?(?:(?:credit|debit|prepaid)\s+)?card(?!\p{L})`,
  String.raw`^\P{L}*(?:[^,.:;|\n]{1,30}(?:[,:|]|\s[-–—])\s*){0,2}(?:an?\s+)?(?:purchase|payment|transaction)\s+of\s+[A-Z]{2,3}\s?[\d,.]+\s+(?:(?:[^,.;\n]|\.(?=\S)){1,90}?\s+)?(?:was|has\s+been)\s+(?:made|done|completed|charged)(?!\p{L})`,
  String.raw`^\P{L}*(?:(?:credit|debit|prepaid)\s+card\s+purchase|transaction\s+alert)(?!\p{L})`,
  String.raw`(?:AED|SAR)\s?[\d,.]+\s+has\s+been\s+processed\s+from\s+(?:your\s+)?(?:account|a\/c|card)(?!\p{L})`,
  String.raw`(?<!\p{L})card\s[^.\n]{0,30}\b(?:was|has\s+been)\s+(?:charged|debited)\s+(?:with\s+|for\s+)?(?:AED|SAR)\s?\d`,
  // "خصم 50 ريال عند الشراء من … أو أكثر" is a discount.
  // "خصم مبلغ 50 ريال عند الشراء من … ببطاقة *1234" was taken from that card, and so it was where the balance stands behind the card.
  String.raw`^\P{L}*(?:(?:عملية\s+)?شراء[^\n]{0,30}\n|(?:تم\s+)?(?:ال)?خصم(?!\p{L})(?![^\n]{0,80}\s[أا]و\s+[أا]كثر)(?:(?![^.\n]{0,40}\sعند\s+(?:ال)?(?:شراء|تسوق|[إا]نفاق|دفع|طلب|استخدام))|(?=\s+مبلغ\s[^\n]{0,90}(?<!\p{L})(?:ب|ل|من\s)?(?:ال)?(?:بطاق|مدى|فيزا|ماستر)[^\n\d]{0,24}[*•xX#]\s?\d{4}(?!\d))|(?=[^\n]{0,110}(?:بطاق|مدى|فيزا|ماستر)[^\n\d]{0,24}[*•xX#]\s?\d{4}(?!\d)[^\n]{0,20}رصيد)))`,
].join('|'), 'iu');
/** "Purchase AED 200 at …, get AED 30 back": the first sum is what has to be spent for the second. */
const GETS_FOR_IT = /^\P{L}*(?:purchase|spend|pay|shop|buy)\s+(?:for\s+)?(?:AED|SAR|Dhs?\.?|SR)\s?\d[\d,.]*\s[^.\n]{0,60}?(?<!\p{L})(?:get|earn|win|receive|enjoy)\s+(?:(?:up\s+to|flat|extra|an?)\s+)?(?:AED|SAR|Dhs?\.?|SR)\s?\d/iu;
/** "خصم 12 ريال عند الدفع ببطاقة …", "خصم 12 ريال على أول طلب": what comes off when the reader pays there. "تم خصم …" and "خصم 12 ريال من بطاقتك …" took it. */
const OFF_WHEN_YOU_PAY = /^\P{L}*(?:(?:[إا]حصل|استمتع|وف\u0651?ر|لك)\s+(?:على\s+)?)?(?:ب?(?:ال)?)خصم\s+(?:فوري\s+)?(?:بقيمة\s+)?(?:(?:AED|SAR)\s?[\d٠-٩][\d٠-٩.,]*|[\d٠-٩][\d٠-٩.,]*\s?(?:ريال|درهم|ر\.\s?س\.?|د\.\s?[إا]\.?|SAR|AED))\s+(?:عند\s+(?:ال)?(?:استخدام|استعمال|دفع|شراء|طلب|تسوق|[إا]نفاق|تحويل|شحن|تسجيل|اشتراك|سداد|حجز|تجديد|ترقي[ةه])(?!\p{L}{3})|(?:لما|عندما|[إا]ذا)\s+(?:تدفع|تشتري|تطلب|تستخدم|دفعت|[اأ]شتريت|طلبت|[اأ]ستخدمت)(?!\p{L})|على\s+(?:[أا]ول|(?:جميع|كل|كاف[ةه])|(?:طلب|مشوار|رحلت|حجز|زيارت)ك?\s+(?:ال)?(?:قادم|تالي|جاي|[أا]ول)\p{L}*|طلبك(?!\s+(?:رقم|\d|#))|مشتريات\p{L}*)(?!\p{L})|على\s[^\n\d]{2,60}?\s(?:حتى|لغاي[ةه]|لفتر[ةه]|باستخدام\s+(?:ال)?(?:كود|رمز)|بالكود)(?!\p{L}))/u;
/** "خصم 9 ريال إذا اشتريت ببطاقتك *1234": an "if" needs no more, though a card is named. */
const OFF_IF_YOU_PAY = /^\P{L}*(?:ب?(?:ال)?)خصم\s+(?:فوري\s+)?(?:بقيمة\s+)?(?:(?:AED|SAR)\s?[\d٠-٩][\d٠-٩.,]*|[\d٠-٩][\d٠-٩.,]*\s?(?:ريال|درهم|ر\.\s?س\.?|د\.\s?[إا]\.?|SAR|AED))\s+(?:لما|عندما|[إا]ذا)\s+(?:تدفع|تشتري|تطلب|تستخدم|دفعت|[اأ]شتريت|طلبت|[اأ]ستخدمت)(?!\p{L})/u;
/** "Purchase AED 100 at NOON, احصل على استرداد نقدي 5%": the purchase, its sum and the shop come first, and an offer is printed behind a comma or a full stop. */
const OPENS_WITH_THE_PURCHASE = /^\P{L}*(?:purchase|شراء)\s+(?:(?:of|بمبلغ|بقيمة)\s+)?(?:(?:AED|SAR|Dhs?\.?|SR)\s?[\d٠-٩][\d٠-٩,.]*|[\d٠-٩][\d٠-٩,.]*\s?(?:AED|SAR|درهم|ريال))\s+(?:at|from|من|لدى|في|عند)\s+[^,،.\n]{2,40}[,،.]/iu;
/** "Refund of AED 40.00 has been initiated and credited to your card": the first word was true once, and the second is. */
const THEN_CREDITED = /(?<!\p{L})(?:and|but)\s+(?:(?:was|has\s+been|is\s+now)\s+)?credited\s+to\s+(?:your|the)\s+(?:\p{L}+\s+)?(?:card|account|a\/c|acct)(?!\p{L})(?![^.!?\n]*(?<!\p{L})(?:within|once|after|when|soon|shortly)(?!\p{L}))/iu;
/** "Do not share your OTP with anyone": the advice names a code and gives none. */
const NEVER_SHARE = /(?:please\s+)?(?:do\s+not|don['’]t|never)\s+(?:share|disclose|reveal|give|tell)(?!\p{L})[^\n.]*\.?/giu;
const A_CODE_STANDS = /(?<![\p{L}\d])(?:OTP|PIN|CVV|one[- ]?time|passcode|password|code|رمز\p{L}{0,2}|الرمز|(?:ال)?كود|(?:ال)?رقم\p{L}?\s+(?:ال)?(?:سري|مؤقت|تفعيل|تحقق)|كلمة\s+(?:ال)?مرور)(?![\p{L}\d])|^\P{L}*\d{4,8}\s+(?:is|for|هو)(?!\p{L})|(?<!\p{L})(?:use|enter)\s+\d{4,8}(?!\d)/iu;
const toldByItsBank = (source: string, reading: WorldReading): boolean => {
  if (reading.status === 'promo' && !reading.why.includes('tally') && OPENS_WITH_THE_PURCHASE.test(source)) return true;
  if ((reading.status === 'pending' || reading.status === 'future') && reading.direction === 'credit' && THEN_CREDITED.test(source)) return true;
  if (reading.why.includes('tally') || reading.why.includes('asked') || (reading.status === 'code' && A_CODE_STANDS.test(source.replace(NEVER_SHARE, ' ')))) return false;
  const { clause } = reading;
  return TOLD_BY_ITS_BANK.test(source) || (!!clause && reading.marks.some((mark) => mark.meaning === 'd' && mark.start >= clause.start && mark.end <= clause.end));
};
/**
 * "Purchase of AED 64.00 with Debit Card ending 2211 at …. Was this you?": those banks print the question under a payment that was made. Where they wait
 * for an answer they ask for one behind it ("Reply YES or NO"), and a question that comes first is none about the past.
 */
const ASKED_AFTERWARDS = /(?<!\p{L})(?:was|is)\s+(?:this|that|it)\s+you\s*\?\s*$/iu;
export const worldSaysNoPayment = (source: string, context: WorldEventContext): boolean => {
  const reading = worldReading(source, context);
  // "ATM withdrawal mada 1500 SAR 2.50 fee …": this reader cannot tell which sum moved, and that is no word against the payment.
  if (!reading || (reading.status === 'informational' && !reading.principal && reading.why.includes('only:m'))) return false;
  if (OFF_IF_YOU_PAY.test(source) || (!reading.tail && (GETS_FOR_IT.test(source) || OFF_WHEN_YOU_PAY.test(source)))) return true;
  const figure = reading.principal ?? { start: 0, end: 0 };
  // "حان وقت دفع الإيجار": it has to be paid. "هل قمت بهذا الشراء؟", "للموافقة افتح التطبيق": the bank wants to know first.
  return (SAYS_NO_PAYMENT.has(reading.status) && !toldByItsBank(source, reading)) || reading.why.includes('must-pay') ||
    (reading.why.includes('asked') && reading.status !== 'posted' && (asksWhetherYou(TOLD_BY_ITS_BANK.test(source) || reading.tail ? source.replace(ASKED_AFTERWARDS, '') : source, figure) || tapsToApprove(source.slice(figure.end))));
};
/** "You refunded AED 64.00 to Ana Reed": that grammar knows the word as money that comes in, and here the reader gave it. */
export const worldGaveBack = (source: string, context: WorldEventContext): boolean => {
  const reading = worldReading(source, context);
  return !!reading && (reading.why.includes('gave-back') || reading.why.includes('refund-out') || reading.why.includes('taken-back'));
};
/**
 * "تحويل راتب سائق … إلى: ANIL KUMAR / من: *1234": wages, told to the one who pays them. "AED 750.00 credited to the account of OMAR SALEM": money for
 * somebody else, and whether the reader sent it is not said. That grammar takes both for money that came in.
 */
export const worldPaidSomebody = (source: string, context: WorldEventContext): 'wages' | 'somebody' | null => {
  const reading = worldReading(source, context);
  if (!reading) return null;
  if (reading.direction === 'debit' && reading.why.includes('pays-wages')) return 'wages';
  return (reading.direction === 'unknown' && (reading.why.includes('somebodys-account') || reading.why.includes('earner'))) || (reading.direction === 'debit' && reading.why.includes('passed-on')) ? 'somebody' : null;
};
/** "إشعار من مصرف الراجحي" above the text, on its own line or as the notice's title: a name in it is the writer's, and no shop's. */
export const namesTheWriter = (source: string, name: string, title?: string): boolean => WHO_WRITES.exec(title ? `${title}\n` : source)?.[0].includes(name) === true;
/** "AED 2,000.00 transferred from A/C … to NORTH BANK Credit Card …": the bill of a card at another bank, which that grammar books as if it were a shop's. */
export const worldPaysAnothersCard = (source: string, context: WorldEventContext, asTransfer: boolean): boolean => {
  const reading = worldReading(source, context);
  return !!reading && reading.family === 'card-payment' && reading.direction === 'debit' && reading.status === 'posted' && (asTransfer || reading.why.includes('anothers-card'));
};
/** "Credit Card payment of AED 77.00 at NORTH MARKET approved": paid with the card, where that grammar sees the card's bill. */
export const worldBoughtWithCard = (source: string, context: WorldEventContext): boolean => worldReading(source, context)?.why.includes('bought-there') === true;
/** "38 ريال قطري" in Riyadh: that grammar takes every riyal for the Saudi one, and the word behind it says whose it is. */
export const worldNamesOtherMoney = (source: string, currency: string, context: WorldEventContext): boolean => {
  const figure = worldReading(source, context)?.principal;
  return figure?.readings.length === 1 && figure.readings[0].currency !== currency && /\p{Script=Arabic}{4,}\s+\p{Script=Arabic}{4,}/u.test(source.slice(figure.start, figure.end));
};
/** "Overdue: AED 180.00 for your home internet": the text tells what is owed, and nothing in it says that it was paid. */
export const worldOnlyOwes = (source: string, context: WorldEventContext): boolean => {
  const reading = worldReading(source, context);
  return !!reading && reading.status === 'due' && reading.why.includes('only:D');
};
/**
 * "We have your application for a car loan of AED 50,000", "وصلنا طلبك لإعادة مبلغ …": an application, a request or an objection arrived, and
 * no money. "خصم 75.00 درهم …", with a later sentence about the request for it, opens with the sum that was taken.
 */
export const worldOnlyPaper = (source: string, context: WorldEventContext): boolean => {
  const reading = worldReading(source, context);
  return !!reading && !/^\P{L}*(?:تم\s+)?(?:ال)?خصم(?!\p{L})/u.test(source) && (reading.why.includes('paper') || reading.why.includes('paperwork') || (reading.status === 'informational' && reading.why.includes('notice'))) && !reading.marks.some((mark) => mark.meaning === 'd') && !TOLD_BY_ITS_BANK.test(source);
};
/** "Retiraste $500 de tu Cajita" is no cash machine: money that went into or came out of the reader's own pot. */
export const worldPutsAside = (source: string, context: WorldReadContext): boolean => { const reading = worldReading(source, context); return !!reading && setAside(source, reading); };
export const worldContradicts = (source: string, event: Pick<UniversalBankEvent, 'direction' | 'family'>, context: WorldEventContext): boolean => {
  const reading = worldReading(source, context);
  if (!reading) return false;
  // "Is this you? £45.60 at Amazon", "Prélèvement EDF de 85,00 € débité le 15/10" read on the 12th.
  if (NOT_MOVED.has(reading.status) || ['notice', 'tally', 'denied', 'earlier', 'came-back', 'paperwork', 'asked', 'another-spent', 'two-payments', 'recalled', 'put-right', 'to-fetch', 'refund-out', 'bundle', 'to-sender', 'somebodys-account'].some((reason) => reading.why.includes(reason)) || comesLater(source, reading, context)) return true;
  // "Zahlung überfällig" over the card and the sum: the heading says that it is owed.
  if (context.title && worldHeadingHoldsBack(source, context.title, context)) return true;
  if (event.family === 'card-payment') return false;
  // "Your card 1234 has a new purchase limit of $500.00 at gas stations". An "overdraft fee" is no limit.
  if (reading.why.includes('only:L') && event.family !== 'fee') return true;
  // "Rate your purchase of $45.00 at Nike": the older reader takes the noun for a payment made.
  if (reading.unread && reading.status === 'likely') return true;
  return (reading.status === 'posted' && reading.family === 'card-payment' && event.family !== 'transfer') || worldTellsOtherSide(source, event.direction, context);
};
