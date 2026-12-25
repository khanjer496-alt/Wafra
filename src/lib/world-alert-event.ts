/**
 * Turns one worldwide reading (world-alert-reader.ts) into the event every
 * other step of the app already judges: the shop, the day, the card's last
 * digits, and the money, each with its place in the text.
 */
import { isBrandName } from '@/lib/brand-categories';
import { financeName } from '@/lib/finance-app-identity';
import { tradesOf } from '@/lib/trade-words';
import { daysIn, monthsNamed, THAI_DAY, thaiMonth, withoutDays } from '@/lib/world-days';
import { asciiDigits } from '@/lib/world-fold';
import { isSmallTalk, namesTwoCards, readWorldAlert, SHOP_KIND, type WorldFamily, type WorldMark, type WorldReadContext, type WorldReading, type WorldStatus } from '@/lib/world-alert-reader';
import { WORLD_COUNTRIES } from '@/lib/world-alert-data.generated';
import { storiesOf, titleUndoes } from '@/lib/world-alert-doubt';
import { isSharedSign, type WorldFigure } from '@/lib/world-money';
import { cardSort, landsOn, worldOwnDigits, YOURS } from '@/lib/world-own-digits';
import { missingUniversalField, type UniversalBankEvent, type UniversalField, type UniversalMoney, type UniversalMoneyObservation, type UniversalMoneyRole } from '@/lib/universal-types';

/* ── who was paid ───────────────────────────────────────────────────────── */

/** "Merchant: X", "At: X", "لدى: X", "加盟店：X": the field that names the shop. */
const SHOP_FIELD = /(?<!\p{L})(?:merchant(?: name)?|merch|receiver(?: name)?|sender(?: name)?|service|مفوتر|الجهة|الجهه|الخدمة|مكان السحب|الصراف|موقع|البائع|مرسل|المرسل|مستفيد|shop|store|payee|beneficiary|vendor|biller|at|التاجر|اسم التاجر|المتجر|المستفيد|لدى|магазин|торговая точка|torgovaya tochka|получатель|comercio|establecimiento|estabelecimento|loja|commer[cç]ant|h[aä]ndler|empf[aä]nger|esercente|i[sş]yeri|mesto|место|inf|term(?:inal)?|получатель платежа|lieu|lugar|ort|luogo|miejsce|hely|paikka|sted|lokacija|tempat|place|location|商户|商戶|商家|商店|商店名稱|商户名称|特店|交易对象|交易對象|交易商户|交易商戶|收款方|收款商户|加盟店|ご利用先|利用先|利用店舗|お支払い?先|支払先|가맹점|사용처|거래처|ร้านค้า|merchant\/toko)\s?[:：]\s*$|(?:^|\n)\s*(?:مفوتر|الجهة|الجهه|الخدمة|مكان السحب|الصراف|موقع|من البائع|مرسل|المرسل|مستفيد|المستفيد)\s+$/iu;
/** What a name may be joined by: "Bank of Baroda", "Café de Flore", "H & M". */
const JOINS = /^(?:de|del|della|dello|delle|dei|degli|di|da|do|dos|das|du|des|la|las|le|les|los|el|al|alla|aux|of|and|und|the|y|e|et|og|och|van|von|der|den|zum|zur|&|n|by|s\/a)$/u;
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
const BANK_WORD = /^(?:\p{L}*bank\p{L}*|banco|banque|banca|caixa|(?:mir|мир|ecmc|сч[её]т|карта)[-*]?\d{4}|visa|master ?card|maestro|amex|electron|rupay|mada|troy|jcb|union ?pay|debit|credit|d[eé]bito|cr[eé]dito|cr[eé]dit|kredit|debet|cards?|tarjeta|cart[aãe]o?|karte|a\/c|acc(?:oun)?ts?|acct|upi|imps|neft|rtgs|fastag|zelle|sepa|prlv|ach|rrn|utr|otp|trx|txn|ref|dr|cr|e-?card|alert|alerta|notification|valor|importe|monto|betrag|montant|importo|bedrag|iznos|suma|summa|kwot[aeę]|c[aá]stka|belopp|bel[oø][bp]|[oö]sszeg|tutar|jumlah|fecha|data|datum|hora|heure|uhrzeit|wallet|failed|reversal|rvsl|external|settlement|ерип|erip|сбп|sbp|blik|payid|paynow|promptpay|raast|bizum|mobilepay|instapay|pesonet|fps|interac|zoin|wamd|m\.?n\.?|pos|web|ecom|atm|gab|qr|moto|contactless|alerts|ist|sgt|gmt|utc|msk|est|pst|hrs|sum|itogo|stan|kom|total|ivr|ft|bill ?pay|channel|mode|method|medium)$/iu;
/** Ordinary words that open a sentence with a capital. In capitals they may be part of a name ("ABOUT YOU"). */
const COMMON_WORD = /^(?:not|if|af|bij|dear|hello|hi|hey|call|dial|tel|help|enq|dudas|avl|avail|bal|balance|limit|available|total|amount|amt|fee|vat|date|time|type|desc|info|memo|note|successful|approved|confirmed|thank|thanks|you|you['’]?(?:ve|ll|re)|your|we|we['’]?(?:ve|ll|re)|it['’]?s|from|to|on|at|this|estimad[oa]|cliente|client|customer|kundin|kunde|gentile|cher|ch[eè]re|bonjour|hola|ol[aá]|say[iı]n|уважаем(?:ый|ая)|du|sie|ihre?|deine?|je|vous|votre|tu|su|sua|seu|si|se|un|una|o|os|as|voc[eê]|ты|вы|ваш[аеу]?|spent|sent|paid|money|payment|transaction|purchase|transfer|cash|new|nyt|neue?r?|nouvel(?:le)?|nuev[ao]|nov[ao]|has|have|had|hai|hat|hast|hemos|ha|confirmed\.you|use|see|for|reply|manage|please|tap|click|learn|visit|view|if|bei|fragen|kontakt|questions?|large|online|internal|incoming|outgoing|app|been|is|was|international|domestic|authori[sz]ed|current|savings?|card|eur|usd|gbp|aed|sar|inr|cad|aud|nzd|chf)$/iu;
/** "အောင်မြင်ပါသည်", "가 완료되었습니다": the polite end of a finished verb says nothing of its own. */
const POLITE_END = /^(?:ပါသည်|ပါပြီ|သည်|되었습니다|했습니다|습니다|しました|されました|ました|です|กับ|แก่)(?=[\s။.。]|$)/u;
/** Well-known names with a single letter: a supermarket chain, petrol stations, phone companies. */
const SHORT_BRAND = /^(?:A\s?101|Q8|C1000|O2|M1|3M|E1|K2|T2|X5)$/iu;
/** Whom a message speaks to, in the languages that put it first: "Jūs", "Сіз", "Siz", "آپ نے", "شما". Never a shop; a short one only where a sentence opens ("paid to Vi" is a phone company). */
const YOU = new Set(`het hebt heb hast habe haben habt avez as ați ati aveți aveti olet olette är you your jūs jūsų jums tu tavo tau jūsu tavs tava sa sina teie sinu teile sulle pan pani panu ty tobie ci twój twoja twoje twojej państwa vy vám vás váš vaše vaša vašou tvoje ön önnek te neked
dvs dvs. dumneavoastră dumneavoastra vi vam vaš vašem vaši vašo ti tvoj tvoja ju juaj juve jush keni siz sizin sizə size sen senin sana sən sənin sənə sizga sizning sizdan siziň du dich dir dig din ditt dine deg ni er ert dere deres
jy jou julle u uw jij jouw jullie þú þér þinn þín þitt þig sinä sinun sinulle te teidän teille votre vos vous ton usted ustedes vostè heu anda kamu kau bạn quý waxaad adiga ianao inti intom zuk vostede vossa você vocês
вы ты вам тебе вас ваш ваша ваше ваши вашу вашей вашай вашым ви ти тобі ваші вашої вашата вашия вашиот сіз сізге сіздің сізден сиз сизге сиздин сизден шумо та танд таны танаас εσείς εσύ σας σου դուք դու ձեզ ձեր քեզ քո
თქვენ თქვენი თქვენს თქვენმა შენ თანხა თანხის آپ نے کو کا کے کی تم شما تو برای أنت لك لكم لقد قد تم تاسو ئێوە تۆ את אתה לך שלך אתם आप आपने आपको आपका आपके आपकी ने तपाईं तपाईंले तपाईंको तपाईंलाई तपाईको तुम्ही तुम्हाला तुमच्या आपण
আপনি আপনার আপনাকে தங்கள் நீங்கள் உங்கள் உங்களுக்கு మీరు మీ మీకు ඔබ ඔබේ ඔබට ඔබගේ તમે તમારા તમને ನೀವು ನಿಮ್ಮ നിങ്ങൾ നിങ്ങളുടെ ਤੁਸੀਂ ਤੁਹਾਡੇ ਤੁਹਾਨੂੰ คุณ ท่าน ທ່ານ ເຈົ້າ អ្នក អ្នកបាន លោកអ្នក សូម သင် သင်၏ မိတ်ဆွေ እርስዎ የእርስዎ አንተ`.split(/\s+/));
const CURRENCY_CODES = new Set([...Object.values(WORLD_COUNTRIES).map((row) => row.split('~')[0]), 'MN', 'RUR', 'BGN', 'HRK']);
/** Apps that open the alert with their own name. */
const APP_NAME = /^(?:cash app|paypal|venmo|zelle|apple card|google pay|google wallet|samsung pay|amazon pay|alipay|wechat pay)\s+(?=\p{L})/iu;
/** … unless the app's company is who was paid: "PayPal Europe S.a.r.l. et Cie", "PAYPAL INST XFER", "VENMO PAYMENT". */
const APP_ITSELF = /^(paypal|venmo|klarna)\s+(?=\(?(?:europe|inst|payments?|transfer|bank|australia|pte|pty|inc|ltd|limited|llc|ab|gmbh)(?!\p{L}))/iu;
/** Wallets that pay at somebody else's shop. */
const WALLET_NAME = /^(?:(?:apple|google|samsung|grab|go|shopee|line|kakao|naver|we ?chat|ali|amazon|garmin|huawei|fit(?:bit)?|bharat|phone|jazz)[\s-]?pa?y(?:pay)?|phonepe|paytm|ovo|dana|linkaja|gcash|maya|momo|zalopay|truemoney(?: wallet)?|boost|paylah!?|paynow|alipay|touch ['’]?n go(?: ewallet)?|tng(?: ewallet)?|paypal|venmo|cash app|jazzcash|easypaisa|bkash|nagad)$/iu;
const GREETED = /(?<!\p{L})(?:dear|hello|hi|hey|estimad[oa](?: cliente)?|cher|ch[eè]re|gentile|hola|ol[aá]|say[iı]n|уважаем(?:ый|ая)|sehr geehrte[rs]?(?: herr| frau)?|hallo|sevgili|yth\.?|ndugu|عزيزي|عزيزتي|ውድ)\s+$|^[^\p{L}]*kepada\s+$/iu;
/** What stands before "card" and names the card: "GOLD card *1234", "Platinum Karte". */
const CARD_NAME = /card|kart|carte|giro|credit|debit|prepaid|virtual|gold|platin|classic|infinite|signature|business|premium|world|standard|bank/iu;
/** Words between a name and the card, in scripts that have no capitals. */
const UNCASED_STOP = /(?<=[\p{L}\p{N}ー])(?:で|にて)(?:の)?(?:ご|お)?(?:利用|決済|支払|購入|買い?物)|ال[أإا]لكتروني[ةه]?|ال[إا]نترنت|المبلغ|مبلغ|القيمة|مفوتر|المستفيد|مستفيد|مكان السحب|مكان|حد الصرف|رقم|رسوم|使用|以|透過|通过|(?<![\p{L}\p{M}])ยอด(?![\p{L}\p{M}])|(?<=ให้)กับ|باستخدام|بواسطة|عبر|بمبلغ|بقيمة|بتاريخ|عزيزي|عزيزتي|عميلنا|العميل|الزبون|באמצעות|ด้วย|เรียบร้อยแล้ว|您|你|閣下|阁下|尊敬|客户|客戶|[点點](?:击|擊|此)|[领領]取|支付[宝寶]|[积積]分(?!商城|商店)|名[称稱]|特店|特[约約]商[店户戶]|お客様|様|고객님?|web발신|web发信|일시불|개월|के माध्यम|को |ውድ|通知|の?お知らせ|เงิน|ប្រាក់ចំនួន|ចំនួន|ប្រាក់|आहेत|आहे|ပါသည်|ပါပြီ|သည်။|တွင်/giu;

const UNCASED = /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Tamil}\p{Script=Sinhala}\p{Script=Telugu}\p{Script=Gujarati}\p{Script=Georgian}\p{Script=Ethiopic}]/u;
const DOMAIN = /^[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.(?:com|net|org|io|co|me|app|shop|ru|ua|de|fr|es|it|nl|pl|cz|br|mx|in|uk|ca|au|tr|hu|ro|bg|gr|ae|sa)(?![\p{L}\d])/iu;
/** Particles written after the name: "ファミリーマートで", "이마트에서", "MIGROS isyerinden", "KFC'de", "SWIGGY को". */
const AFTER_NAME = /^\s?(?:で(?!す)|にて|に(?=[\d¥])|での|の(?=(?:ご利用|お支払|電気|ガス))|에서|에\s|['’]?(?:de|da|den|dan|te|ta|ten|tan)(?!\p{L})(?=[\s]*(?:[₺\d]|\p{L}))|i[sş]yerin(?:de|den)|firmas[ıi]n(?:da|dan)|को(?!\p{L})|पर(?!\p{L})|-?(?:এ|তে|কে)(?!\p{L})|消费|消費|支付|的|\s(?:i[şs]lemi|i[şs]yeri|al[ıi][şs]veri[şs]i|(?:ma[ğg]azas[ıi]|market[iı]|restoran[ıi]|aptek[iı]|kafes[iı])(?:n[dt][aəe]n?)?)(?!\p{L})|\s?使用(?=\s?(?:visa|master))|\s?(?:मा|येथे|मध्ये|में|లో|లోని|పర్|ನಲ್ಲಿ|ಅಲ್ಲಿ|ൽ|യിൽ|માં|પર|ਤੇ|ਵਿੱਚ|ਵਿਖੇ|හි|හිදී|இல்|ல்|میں|پر)(?![\p{L}\p{M}]))/iu;
const REFUNDED_BY = /(?:^|\s)(?:z|ze|od|iz|sa?|из|от|з|із|від|fra|från|dal|dalla|von|bei|chez|at|presso|em|en|hos|w|u|v|de|van|bij|tól|la)\s$/iu;
const FOR_WORDS = /(?:^|[\s,;.])(?:for|towards?|with|para|por|pour|f[uü]r|za|untuk|per|aan|till|til|za płatność|за|για|bij|op)\s+(?:your\s+|the\s+|a\s+|o\s+|la\s+|el\s+)?$/iu;

const NOT_ITS_NAME = /(?:(?<=\d)[元圓圆]整?|[-–—·•:：/]+|於(?=\p{L}{2}))+/uy;
/** Japanese joins its particles to the name: "1234でファミリーマートに550円" is about ファミリーマート, and "いただきました" about nobody. */
const LED_BY_PARTICLE = /^(?:にて|から|より|[でにはがをのへと])(?=[\p{Script=Katakana}\p{Script=Han}\p{Lu}])/u;
const ENDS_IN_PARTICLE = /(?<=[\p{Script=Katakana}ー\p{Script=Han}\p{Script=Latin}\d])(?:にて|から|より|での|[でにはがをのへ])$/u;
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
const hungEnding = (text: string, source = ''): number => {
  const cased = TURKIC_ENDING.exec(text)?.[0];
  if (cased && text.length - cased.length > 1 && TURKIC.test(source)) return cased.length;
  // "CU에서 4,800원", "이마트24에서": "at", written into the name.
  if (/[\p{Script=Hangul}\p{Script=Latin}\d)]에서$/u.test(text)) return 2;
  const ending = HUNG_ENDING.exec(text)?.[0];
  const name = ending ? text.slice(0, -ending.length) : '';
  if (!ending || (name.match(/\p{L}/gu) ?? []).length < 2) return 0;
  const last = /(\p{L})\p{M}*$/u.exec(name)?.[1];
  if (last && scriptOf(last) !== scriptOf(ending[1])) return ending.length;
  return ending.length <= 4 && /^\p{Ll}+$/u.test(ending.slice(1)) && name === name.toUpperCase() && name !== name.toLowerCase() ? ending.length : 0;
};

/** "3x", "3 taksitle", "en 6 cuotas", "3개월 할부", "分割3回": in how many parts, never a piece of the shop's name. */
const PARTS_COUNT = /(?<![\p{L}\d.,/*•-])(?:(?:em|en|in|na|ve|za|по)\s)?\d{1,2}\s?(?:x(?![\p{L}\d*•])|(?:vezes|taksi[td]\p{L}*|(?:ay|ayl[ıi][kqğ])\s+taksi[td]\p{L}*|cuotas?|parcelas?|plazos|fois|rate|raty?|instal?ments?|emis?|ansuran|част\p{L}*|meses\s(?:sin\sintereses|sem\sjuros))(?!\p{L}))|\d{1,2}\s?개월\s?(?:할부)?|分割\s?\d{1,2}\s?回|\d{1,2}\s?回払い?|分\s?\d{1,2}\s?期/giu;

interface Name { start: number; end: number; shouted: boolean; cased: boolean; words: number }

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
  const words: { start: number; end: number; ok: boolean; join: boolean; shouted: boolean; cased: boolean; tail?: boolean; small?: boolean }[] = [];
  const calm = WRITES_THEM_SMALL.test(source);
  for (const match of source.matchAll(/[\p{L}\p{M}\d&][\p{L}\p{M}\d&'’´`.*+/@!-]*/gu)) {
    const till = /^\d{5,}-(?=\p{L})/u.exec(match[0])?.[0].length ?? 0;
    // "MICROSOFT*365", "BOOKING.COM*1234": the shop's own number behind its name, and no masked card.
    const start = match.index! + till; const end = match.index! + match[0].replace(/[.'’!*/-]+$/u, '').replace(/(?<=\p{L}{4}[^*]*)\*\d{3,}$/u, '').length;
    if (end <= start) continue;
    const word = source.slice(start, end);
    if (reading.shops.some((shop) => start >= shop.start && end <= shop.end)) { words.push({ start, end, ok: true, join: false, shouted: word === word.toUpperCase() && word !== word.toLowerCase(), cased: /\p{L}/u.test(word) && word.toLowerCase() !== word.toUpperCase() }); continue; }
    const uncased = UNCASED.test(word);
    if ((busy[start] && !uncased) || /^[AP]M\p{Lu}\p{Ll}|[*#]\d{3,}$/u.test(word)) continue;
    const script = uncased ? /^[\p{Script=Arabic}\u0640]+(?=[A-Za-z])/u.exec(word)?.[0].length ?? 0 : 0;
    if (script) { words.push({ start: start + script, end, ok: true, join: false, shouted: word.slice(script) === word.slice(script).toUpperCase(), cased: true }); continue; }
    if (uncased) {
      // Scripts without capitals: a known word splits the run where it stands.
      let from = start;
      const inside: { start: number; end: number }[] = reading.marks.filter((mark) => mark.start < end && mark.end > start);
      for (const stop of word.matchAll(UNCASED_STOP)) inside.push({ start: start + stop.index!, end: start + stop.index! + stop[0].length });
      for (let i = start, open = -1; i <= end; i += 1) { if (i < end && busy[i]) { if (open < 0) open = i; } else if (open >= 0) { inside.push({ start: open, end: i }); open = -1; } }
      inside.sort((a, b) => a.start - b.start);
      // "4,900원이 신한카드로": the particle of the amount begins no name.
      // "NT$249元 星巴克", "支付宝-美团", "於星巴克": the unit behind the figure, a dash and "at" are no part of the name either.
      const piece = (from: number, last: number): void => { NOT_ITS_NAME.lastIndex = from; const first = from + (NOT_ITS_NAME.exec(source)?.[0].length ?? 0); if (first >= last || (busy[first - 1] === 1 && /^(?:이|가|을|를|은|는|의|에|로|으로)$/u.test(source.slice(first, last)))) return; const kept = withoutParticles(source, first, last); if (!kept) return; const { start: a, end: b } = kept; const part = source.slice(a, b); if (YOU.has(part)) return; const latin = !UNCASED.test(part) && /[A-Za-z]/.test(part); words.push({ start: a, end: b, ok: true, join: false, shouted: latin && part === part.toUpperCase(), cased: latin }); };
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
    const known = reading.marks.some((mark) => mark.start <= start && mark.end >= end - 1 && !(shouted && 'bTCP'.includes(mark.meaning) && mark.start >= start && mark.end <= end + 1));
    const named = /^\p{Lu}/u.test(word) || (/^\d/.test(word) && /\p{Lu}/u.test(word)) || DOMAIN.test(word) || /^\p{Ll}{1,3}\p{Lu}/u.test(word);
    // "PLN Prabayar", "ALL SAINTS": three letters that also stand for a currency, with no figure beside them.
    const coded = CURRENCY_CODES.has(word) && !(/^\s\p{Lu}[\p{L}]{2,}/u.test(source.slice(end, end + 6)) && !/\d[^\p{L}\d\n]{0,3}$/u.test(source.slice(Math.max(0, start - 5), start)) && !CURRENCY_CODES.has(/^\s(\p{L}+)/u.exec(source.slice(end))?.[1] ?? ''));
    words.push({ start, end, ok: !known && (counterparty || !BANK_WORD.test(word)) && !coded && ((shouted && mixed) || (!COMMON_WORD.test(word) && !(YOU.has(word.toLowerCase()) && (word.length > 3 || /(?:^|[.!?:;\n])\s*$/u.test(source.slice(Math.max(0, start - 4), start)))))) && (named || /^\d{1,4}$/.test(word)), join: JOINS.test(shouted ? word.toLowerCase() : word), shouted, cased: letters.length > 0, ...(ELIDED.test(word) && !known ? { tail: true } : {}),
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
      const pointed = /^\.\s?$/.test(between) && /^(?:dr|st|mrs?|ms|sra?|sta|ste|sto|prof|dott)$/iu.test(source.slice(words[j - 1].start, words[j - 1].end));
      // "SumUp  *Cafe Luna", "ZETTLE_*CAFE LUNA": the star of a card line, however it is spaced.
      if (!/^[ \u00a0]{0,2}$/.test(between) && !/^(?:\s?[-*&/]\s?|[ \u00a0_]*\*[ \u00a0]*)$/.test(between) && !pointed) break;
      // "7 Seas Fish Market": the first word with letters says which script the name is in.
      const lead = words.slice(i, j).find((word) => /\p{L}/u.test(source.slice(word.start, word.end)));
      if (words[j].ok && (!lead || words[j].cased === lead.cased || !/\p{L}/u.test(source.slice(words[j].start, words[j].end)))) { last = j; continue; }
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
    // "ALASIA HOTEL Country: CYPRUS": the word before a colon is the next label.
    if (last > i && words[i].cased && /^\s?[:：]/.test(source.slice(words[last].end))) last -= 1;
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
  // "3841 ile biten kartinizla … 19:08'de MIGROS TICARET A.S. isyerinden 742,35 TL'lik alisveris"
  /(?<![\p{L}\d.,'’])(\p{Lu}[\p{L}\d&.'’*/-]{1,40}(?:\s[\p{Lu}\d&][\p{L}\d&.'’*/-]{0,40}){0,6})\s+(?:adl[ıi]\s+)?(?:[üu]ye\s+)?i[sş]\s?yeri(?:nde|nden|ne)?(?!\p{L})/gu,
  // "ドトールコーヒーシヨツプ（買物） 420円"
  /(?:^|[\s\n])([^\s（()）]{2,40})\s?[（(](?:お?買い?物|ショッピング|ご利用)[）)]\s?[\d,]+\s?円/gu,
  // "消费人民币86.50元（盒马鲜生）"
  /(?:消费|消費|支出|支付|付款|扣款|交易)(?:金额|金額)?(?:人民币|人民幣|RMB|CNY|¥|￥)?\s?[\d,]+(?:\.\d{1,2})?\s?元?\s?[（(]([^）)\d：:，,]{2,30})[）)]/gu,
  // "تم دفع 150 جنيه لفوري من محفظة فودافون كاش", "تم سداد 450 جم لشركة الكهرباء"
  /(?:دفع|سداد)\s+(?:مبلغ\s+)?[\d.,]+\s*(?:جنيه(?:ا|\sمصري)?|ج\.?\s?م\.?|[A-Z]{3}|ريال(?:\s\p{L}+ي)?|درهم|دينار(?:\s\p{L}+ي)?|د\.\s?[كبأات]|ر\.\s?[سقع]\.?)\s+ل(?!دى|دي|ل)([\p{Script=Arabic}\p{M}]{3,}(?:\s(?!(?:من|في|عبر|على|بتاريخ|يوم|رقم)(?!\p{L}))[\p{Script=Arabic}\p{M}]{2,}){0,3})/gu,
  // "对方户名:上海拉扎斯信息科技有限公司[兴业银行]"
  /(?:对方|對方)(?:户名|戶名|名称|名稱|账户名称)\s?[:：]\s?([^\s\[\]【】（()），,。；;：:]{2,40})/gu,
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
  // "REWE hat 45,60 € abgebucht", "NETFLIX ha cobrado 10,99 €", "Netflix charged you £10.99"
  /(?:^|[\n\]])\s*(\p{Lu}[\p{L}\p{M}\d&'’.*-]{1,30}(?:\s\p{Lu}[\p{L}\p{M}\d&'’.*-]{0,30}){0,3})\s(?:(?:hat|heeft|a|ha|har|has|te ha)\s(?:[^\n.]|\.\d){0,30}?(?:abgebucht|eingezogen|belastet|afgeschreven|ge[iï]ncasseerd|pr[ée]lev[ée]|d[ée]bit[ée]|cobrado|cargado|addebitato|prelevato|trukket|dragit|collected|taken|charged)|(?:charged|billed|debited)\syou|cobrou|cobr[óo]|belastete|buchte)(?!\p{L})/gu,
  // "您已向星巴克付款45.60元"
  /(?:向|给|給)\s?([^\s\d，,。；;：:（(]{2,30}?)\s?(?:付款|支付)/gu,
  // "רכישה בשופרסל בסך 45.60 ₪": before the amount, "at" is still the first letter of the name
  /(?:רכישה|עסקה|קנייה|קניה|חיוב|תשלום|שימש|שימוש)\s+ב-?(?!כרטיס|חשבו|תאריך|שעה|אמצעות|סך|סכום|תשלו|הצלחה|יתרת|אתר|מסגרת)([\u05d0-\u05ea][\u05d0-\u05ea"״'׳.-]{1,19}[\u05d0-\u05ea"״'׳](?:(?<!\.)\s(?!ב(?:סך|סכום|כרטיס|תאריך)|על\s|בסך|בסכום)[\u05d0-\u05ea][\u05d0-\u05ea"״'׳.-]{0,19}[\u05d0-\u05ea"״'׳]){0,2})(?=\s+(?:בסך|בסכום|על\sסך|ע"ס|סך))/gu,
  // "於百佳簽賬", "在全家便利店消费"
  /[於于在]\s?(?!境外|海外|[网網][上络絡]|[线線]上|本地|[国國]外|本港|[该該此]|商[户戶]|特[约約]|柜台|櫃台)([^\s\d，,。；;：:（(]{2,30}?)\s?(?:[签簽][账賬帳]|消[费費]|刷卡|付款|支付|交易|[购購]物)/gu,
  // "עסקה בסך 120.00 ₪ בשופרסל בכרטיס", "בכרטיס 1234 בשופרסל", "אושרה בארומה": the word for "at" is the first letter of the name
  /(?:₪|ש["״]?ח|ILS|כרטיס(?:ך|כם)?\s+(?:\p{L}+\s+){0,2}(?:ב-?\s?)?\*{0,4}\d{3,4}|(?<!\p{L})(?:אושרה|אושר|בוצעה|בוצע|חויבה|חויב))\s+ב-?(?!כרטיס|חשבו|תאריך|שעה|אמצעות|סך|סכום|תשלו|הצלחה|יתרת|קנייה|עסקה|בית\s?העסק|גין|אתר|מסגרת|חו["״]?ל|ארץ|ישראל)([\u05d0-\u05ea][\u05d0-\u05ea"״'׳.-]{1,19}[\u05d0-\u05ea"״'׳](?:(?<!\.)\s(?!ב(?:כרטיס|תאריך|אמצעות|שעה|חשבו))[\u05d0-\u05ea][\u05d0-\u05ea"״'׳.-]{0,19}[\u05d0-\u05ea"״'׳]){0,2})/gu,
];

export interface WorldName { text: string; start: number; end: number }
export const readWorldMerchant = (message: string, reading: WorldReading, explain?: (text: string, score: number) => void): WorldName | null => {
  const source = ' '.repeat(reading.ownEnd) + message.slice(reading.ownEnd).replace(PARTS_COUNT, (count) => ' '.repeat(count.length));
  const { marks, principal } = reading;
  if (!principal) return null;
  const letters = (text: string): number => (text.match(/\p{L}/gu) ?? []).length;
  const empty = (from: number, to: number): boolean => !/[\p{L}\d]/u.test(source.slice(from, to).replace(/(?<!\p{L})[A-Z]{3}(?!\p{L})/gu, (code) => (CURRENCY_CODES.has(code) ? '' : code)));
  const { names, busy } = namesIn(source, reading);
  const credit = reading.direction === 'credit';
  const money = reading.figures.filter(({ figure, role }) => figure === principal || (figure.unit !== null && (role === 'm' || role === ''))).map(({ figure }) => figure);
  // "Highlands Coffee 55.000 ₫ bằng Visa •••• 3064": wallets and app banks title the alert with the shop.
  const opening = source.slice(0, principal.start).replace(/[\s\p{Extended_Pictographic}\u200d\ufe0f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069·:#–—-]+$/u, '');
  let openFrom = /^[\s\p{Extended_Pictographic}\u200d\ufe0f‏‎]*/u.exec(opening)![0].length;
  // "আপনি SHWAPNO-এ ৳4,560", "Siz BRAVO mağazasında 45.60 AZN": the word for "you" opens the line, the shop follows it.
  const opened = openFrom;
  for (let word = /^\S+\s*/u.exec(opening.slice(openFrom)); word && YOU.has(word[0].trim().toLowerCase()) && !(/\p{Lu}/u.test(word[0]) && word[0] === word[0].toUpperCase()); word = /^\S+\s*/u.exec(opening.slice(openFrom))) openFrom += word[0].length;
  const title = opening.slice(openFrom).replace(/\s#?\d{1,5}$/, ''); const ended = /[:：\])]/.test(source.slice(openFrom + title.length, principal.start));
  // "Your Takaful contribution of AED 450.00": what leads on to the amount is a sentence, not a name.
  const leadsOn = /\s(\S+)\s*$/u.exec(title)?.[1] ?? '';
  // "12 Oct 2026 £12.30 TESCO card 5678": a day opens the line; "Bompenger 45,00 kr FREMTIND BOM kort *1234": the shop is named behind the amount.
  const dayOnly = !/\p{L}/u.test(withoutDays(title));
  const behind = /^[\s,;:–-]*(?:\p{Lu}[\p{Lu}\p{M}\d&'’.*/-]*[ \u00a0]+){1,5}(?=\p{L}{3,12}\.?\s?[*•●xX.#]{1,6}\s?\d{4}(?!\d))/u.exec(source.slice(principal.end, principal.end + 90));
  const named = !!behind && title !== title.toUpperCase() && marks.some((mark) => 'CN'.includes(mark.meaning) && mark.start === principal.end + behind[0].length);
  // "您有一笔35.80元的支出": told to the reader, and no shop.
  if (!ended && !dayOnly && !named && letters(title) >= 2 && !/^[您你](?:有|的|于|於|在|刚|剛|已|尾)/u.test(title) && !(JOINS.test(leadsOn) && leadsOn !== 's/a') && !(openFrom > opened && /^(?!\p{Script=Georgian})\p{Ll}/u.test(title)) && title.split(/\s+/).length <= 6 && !/[\n:;|,.!?](?:\s|$)|[*•[\]()]/.test(title) && !title.split(/\s+/).some((word) => BANK_WORD.test(word)) && !(reading.tail && reading.tail.end <= principal.start) &&
    !marks.some((mark) => mark.start < openFrom + title.length && mark.end > openFrom && !'mgoe'.includes(mark.meaning)) && !title.split(/\s+/).some((word, at, all) => COMMON_WORD.test(word) && word !== word.toUpperCase() && !/^(?:os|as|on|at)$/i.test(word) &&
      // "Transport for London": a small word between two names.
      !(at > 0 && at < all.length - 1 && /^(?:for|to|from|the|my|your|it)$/.test(word) && /^\p{Lu}/u.test(all[at - 1]) && /^\p{Lu}/u.test(all[at + 1])))) {
    const kept = withoutParticles(source, openFrom, openFrom + title.length);
    if (kept) { kept.end -= hungEnding(source.slice(kept.start, kept.end), source); return { text: source.slice(kept.start, kept.end), ...kept }; }
  }
  let best: { start: number; end: number; score: number } | null = null;
  const offer = (start: number, until: number, score: number): void => {
    // "لدى لولو هايبرماركت في 11-10-2026": the word that leads on to the day is no part of the name.
    const end = until - (/\s+(?:في|من|على|عن|[اإ]لى|يوم|بتاريخ)$/u.exec(source.slice(start, until))?.[0].length ?? 0);
    explain?.(source.slice(start, end), score); if (score >= 5 && (!best || score > best.score)) best = { start, end, score }; };
  for (const match of source.matchAll(PAYMENT_ADDRESS)) { const from = match.index!; if (!/^\d+$/.test(match[1]) && !/\b(?:your|own)\s(?:vpa|upi id)\s$/i.test(source.slice(0, from))) offer(from, from + match[1].length, 9); }
  for (const match of source.matchAll(/(?<![\p{L}\d.@])@([a-z][a-z\d_.-]{2,40})(?!\p{L})/giu)) if (!/^upi_/i.test(match[1])) offer(match.index! + 1, match.index! + match[0].length, 8);
  if (!credit || reading.family === 'refund') for (const shape of PAID_SHAPES) for (const match of source.matchAll(shape)) {
    let from = match.index! + match[0].indexOf(match[1]); const till = from + match[1].length;
    // "Kartınız MİGROS işyerinde": the card is not a part of the shop's name.
    for (let word = /^\p{Lu}\p{Ll}[\p{L}\p{M}'’]*\s+/u.exec(source.slice(from, till)); word && marks.some((mark) => 'CNdcnzZp'.includes(mark.meaning) && mark.start <= from && mark.end >= from + word![0].trimEnd().length); word = /^\p{Lu}\p{Ll}[\p{L}\p{M}'’]*\s+/u.exec(source.slice(from, till))) from += word[0].length;
    const kept = withoutParticles(source, from, till);
    // "debited by Rs 236.00" names no one.
    if (kept && !reading.figures.some(({ figure }) => figure.start < kept.end && figure.end > kept.start)) offer(kept.start, kept.end, 13); }
  names.forEach((name, at) => {
    const text = source.slice(name.start, name.end);
    // "5 000 Ft-ot": the amount with a Hungarian ending is not a shop.
    if (name.start <= principal.from && name.end >= principal.to) return;
    // A masked customer: "김*수", "J*** D***".
    const brand = isKnownShop(reading, name);
    if (!brand && (/(?<!\p{L})(?:otp|cvv|pin|password)\d*(?!\p{L})/iu.test(text) || (letters(text) > 2 && new Set(text.toLowerCase().replace(/[^\p{L}]/gu, '')).size < 2))) return;
    if (!brand && (/^\p{L}\*+\p{L}{1,3}$/u.test(text) || /\*{2,}/.test(text) || /\*\d{3,}/.test(text) || /^(?=(?:.*\d){2})(?=.*\p{Lu})[\p{Lu}\d.]{8,}$/u.test(text) || /^[\p{Lu}\d.]*\d{4,}[\p{Lu}\d.]*$/u.test(text))) return;
    // "WALGREENS, Jersey City, NJ": only the first of a list is the shop.
    const chained = (first: Name | undefined, second: Name | undefined): boolean => !!first && !!second && /^\s?,\s?$/.test(source.slice(first.end, second.start));
    if (chained(names[at - 1], name) && !(names[at - 1].shouted && name.shouted && /(?:external|settlement|debit|credit)/i.test(source.slice(names[at - 1].start, names[at - 1].end)))) return;
    let reach = at; while (chained(names[reach], names[reach + 1])) reach += 1;
    const until = names[reach].end;
    const left = source.slice(0, name.start); const right = source.slice(name.end);
    if (GREETED.test(left)) return;
    // "paid S$7.50 to Ya Kun Kaya Toast with GrabPay": what it was paid with. "Thank you for banking with CBE!", "من محفظة فودافون كاش".
    if (WALLET_NAME.test(text) && /(?<!\p{L})(?:with|via|using|by|through|pakai|dengan|guna|menggunakan|melalui|con|mit|avec|com|qua|bằng|gamit ang)\s$/iu.test(left)) return;
    if (/(?<!\p{L})bank(?:ing|ed)?\swith\s$/iu.test(left) || /^محفظ[ةه](?!\p{L})/u.test(text)) return;
    // "تابع كل مصروفاتك … على أبلكيشن أنا فودافون http://…": a later sentence that leads to a link.
    if (name.start > principal.end && /[.!?؟]\s/.test(source.slice(principal.end, name.start)) && /^[^\n]{0,60}?(?:https?:\/\/|www\.)/i.test(right)) return;
    // "Si no la reconoce, bloqueela en CaixaBankNow": what to do about it, in a later sentence.
    const sentence = name.start > principal.end ? Math.max(...[...source.slice(principal.end, name.start).matchAll(/[.!?]\s+/g)].map((stop) => principal.end + stop.index + stop[0].length), 0) : 0;
    if (sentence && marks.some((mark) => mark.meaning === 'I' && mark.start >= sentence && mark.start <= sentence + 2 && mark.end <= name.start)) return;
    // "رصيد حسابك في فودافون كاش الحالي 2236": the wallet the balance stands in, not who was paid.
    if (marks.some((mark) => 'BA'.includes(mark.meaning) && mark.start >= principal.end && mark.end <= name.start && !/[\d\n;.]/.test(source.slice(mark.end, name.start)))) return;
    const lineFrom = source.lastIndexOf('\n', name.start - 1) + 1; const lineTo = source.indexOf('\n', name.end); const lineEnd = lineTo < 0 ? source.length : lineTo;
    let score = 0;
    // "… made at TARGET on card 4321. View details at citi.com": a later sentence's address is the bank's own page.
    const straight = name.start >= principal.end && !/[\p{L}\d]/u.test(source.slice(principal.end, name.start).replace(/^[元圓圆]整?/u, ''));
    if (DOMAIN.test(text) && name.start > principal.end && !straight && /[.!?]\s(?!\p{Ll})/u.test(source.slice(principal.end, name.start))) score -= 9;
    // "You spent €54.20 in SuperValu"
    if (!credit && /^\s+in\s+$/.test(source.slice(principal.end, name.start))) score += 6;
    // "704412 - Kaldis", "255762***118 - HAMISI": the number before a name is its till or telephone.
    let from = name.start;
    const till = /(?:(?<![\p{L}\d*•●·xX#.])|(?<=\p{L})(?=[*•●·#]))(?:[*•●·xX#.\d]*\d[*•●·xX#.\d]*\d)[\s,:–-]{1,3}$/u.exec(left);
    if (till && !money.some((figure) => figure.end > till.index && figure.start < name.start)) from = till.index;
    // "para a EDM", "de la GRANJA": one small article may stand between.
    const article = /(?:^|\s)(?:the|a|o|as|os|la|le|el|los|las|les|il|lo|de|den|der|dem|das|al|no\([ao]\)|na?\([ao]\)|\([ao]\))\s$/iu.exec(source.slice(0, from));
    const cueAt = (to: number): WorldMark[] => { const near = marks.filter((mark) => mark.end <= to + 1 && mark.end > to - 26 && empty(mark.end + (POLITE_END.exec(source.slice(mark.end, to))?.[0].length ?? 0), to)); const last = Math.max(0, ...near.map((mark) => mark.end)); return near.filter((mark) => mark.end === last); };
    let cue = cueAt(from); if (!cue.length && article) cue = cueAt(article.index + 1);
    const has = (list: readonly WorldMark[], meanings: string): boolean => list.some((mark) => meanings.includes(mark.meaning));
    const label = source.slice(0, from);
    // "Automatische incasso van JUMBO", "Prélèvement de 45,60 € de CARREFOUR": who collects stands behind "from".
    const collects = !credit && (reading.family === 'utility' || reading.family === 'recurring-payment') && has(cue, 'g') && !has(cue, 'mo');
    const direct = collects || has(cue, credit ? 'mg' : 'mo'); const towards = has(cue, 'o') || (has(cue, 'm') && !has(cue, 'g'));
    // "SD 2,310,000VND. Ref HIGHLANDS COFFEE": words where a number would stand.
    const cited = has(cue, 'R') && !credit && name.shouted && name.words > 1 && !/\d/.test(text);
    // "See it at discover.com/activity": a page of the bank's, not a shop.
    if (DOMAIN.test(text) && (/^\//.test(right) || /^[\p{Ll}\d.-]+\.\p{Ll}{2,}\//u.test(text))) return;
    if (!direct && text.split(/[\/\s-]+/).every((word) => BANK_WORD.test(word))) return;
    // "Новая покупка", "Yeni harcama": no shop is called "New" unless a word leads to it.
    if (!direct && !name.shouted && text.split(/\s+/).every(isSmallTalk)) return;
    if (letters(text) < (/^[\p{Script=Han}\p{Script=Hangul}]+$/u.test(text) ? 2 : 3) && !brand && !/[&\d]/.test(text) && !direct && !SHOP_FIELD.test(label)) return;
    const nearby = marks.filter((mark) => mark.start >= until && mark.start < until + 14 && /^[^\p{L}\d]*(?:\p{L}{1,4}\s){0,2}$/u.test(source.slice(until, mark.start))).sort((a, b) => a.start - b.start);
    const next = nearby.find((mark) => 'dcjitrnhZzpvbk'.includes(mark.meaning) && !LEADS_IN.test(source.slice(mark.start, mark.end))) ?? nearby.find((mark) => !'ji'.includes(mark.meaning));
    if (SHOP_FIELD.test(label)) score += 14;
    // "Zwrot 145,60 zł z ALLEGRO": whoever a refund comes from is the shop.
    else if (credit && reading.family === 'refund' && name.start >= principal.end && REFUNDED_BY.test(label)) score += 8;
    // "318.60UAH Продукти: АТБ, Дніпро"
    else if (name.start > principal.end && !/[\p{L}\d]/u.test(source.slice(0, principal.start)) && SHOP_KIND.exec(source.slice(principal.end))?.[0].length === name.start - principal.end) score += 10;
    // "CB DARTY 12/10 45,60 €": the day may stand between the shop and the amount.
    const before = until <= principal.start && /^(?:[^\p{L}\d]|#?\d{1,5}(?=\s))*(?:(?:valor|por|for|de|importe|suma|summa|sum|na summu|на сумму|v sume|w kwocie|iznos)\s)?$/iu.test(withoutDays(source.slice(until, principal.start)));
    if (/(?:^|\s)لـ$/u.test(label)) score += 8;
    if (has(cue, 'm')) score += (credit ? 6 : 10) - (/\bin\s*$/i.test(label) ? 6 : 0);
    else if (collects || has(cue, credit ? 'g' : 'o')) score += 8;
    else if (has(cue, credit ? 'o' : 'g')) score += credit ? -4 : 3;
    else if (cited) score += 5;
    else if (has(cue, 'CN') && from < name.start) score += 4;
    // "Kartınız MİGROS işyerinde": the word behind the name says that it is a shop.
    else if (has(cue, 'CN')) score -= /[:\n,;.(]/.test(source.slice(cue[0].end, name.start)) || before || /^\s(?:i[sş]yerin|ma[gğ]azas)/iu.test(right) || (next && 'dcrt'.includes(next.meaning)) ? 0 : 5;
    else if (has(cue, 'dcnhpbvutrsjikqzZ')) score += /^\s?[!.:]/.test(right) && !name.shouted && until < principal.start ? 1 : 5;
    // Arabic and Hebrew have no capitals: only a word that points at a name, or a line of its own, makes one.
    const pointed = name.cased || AFTER_NAME.test(right) || SHOP_FIELD.test(label) || nearby.some((mark) => mark.meaning === 'b') || !/[\u0590-\u06ff\u0900-\u0dff\u1200-\u139f]/.test(text) || has(cue, 'mogbv') || (lineFrom > 0 && empty(lineFrom, name.start)) ||
      // "₪12.50 שופרסל כרטיס *5678"
      (straight && marks.some((mark) => 'CN'.includes(mark.meaning) && mark.start >= name.end && /^[ \u00a0]?$/.test(source.slice(name.end, mark.start)) && /^\s?[*•●·xX#.…-]{0,8}\s?\d{3,6}(?!\d)/u.test(source.slice(mark.end))));
    if (!pointed) return;
    // "debited £15.99 for Netflix": a word written like any other needs to be a shop we know.
    if (FOR_WORDS.test(label.slice(-24))) score += name.cased && isBrandName(text) ? 5.5 : 4;
    if (AFTER_NAME.test(right) || /['’](?:de|da|den|dan|te|ta|ten|tan|d[əa]n?|t[əa]n?)$/iu.test(text)) score += 7;
    if (/^\s@\s/.test(right)) score += 8;
    // "on your SUPERBALIST order", "Votre facture REDAL".
    if (/^\s(?:order|subscription|bill|membership|purchase|abonnement|account top-?up)(?!\p{L})/iu.test(right) && /\b(?:your|the)\s$/i.test(left)) score += 6;
    if (money.some((figure) => name.start >= figure.end && !/[\p{L}\d]/u.test(source.slice(figure.end, name.start).replace(/\([^)]{3,24}\)/, '')))) score += direct ? 1 : 6;
    else if (before || money.some((figure) => until <= figure.start && /^(?:[^\p{L}\d]|#?\d{1,5}(?=\s))*$/u.test(source.slice(until, figure.start)))) score += direct || (!name.cased && !cue.length && !empty(lineFrom, name.start)) ? 1 : 5 + (empty(0, name.start) ? 1 : 0);
    if (next) {
      if ('dcjitrnhZzp'.includes(next.meaning)) score += name.cased ? 4 + (empty(0, name.start) ? 1 : 0) : 0;
      if ('dcjitrnZzpvbk'.includes(next.meaning) && money.some((figure) => figure.start >= next.end && /^[^\p{L}\d]*(?:\p{Ll}{1,8}[^\p{L}\d]*)?$/u.test(source.slice(next.end, figure.start)))) score += 'vbk'.includes(next.meaning) ? 5 : 3;
      if ('SB'.includes(next.meaning) && !name.cased) score += 2;
    }
    // An Armenian sentence ends in what looks like a colon: "… SAS-ում: Քարտ *1234".
    const labelled = /^\s?[:：]/.test(right) && !(/\p{Script=Armenian}/u.test(source) && /^:\s+\p{Lu}/u.test(right));
    if (lineFrom > 0 && empty(lineFrom, name.start) && !labelled) score += empty(until, lineEnd) ? 5 : 2;
    const day = /[\s;,|/)"'“«-]*$/u.exec(left)!.index; if (day > 0 && busy[day - 1] === 2) score += !name.cased && empty(until, source.length) ? 6 : 4;
    if (name.shouted) score += 1.5; if (name.words > 1) score += 0.5; if (DOMAIN.test(text)) score += 2;
    // "mBank: …", "BNZ: SALARY …": who sent the alert. "Summa: 639,00": a label.
    if (labelled && /^[^\p{L}\d]*(?:(?:from|de|von|van|da)\s)?$/iu.test(left)) return;
    if (labelled && empty(0, name.start)) score -= 14; else if (labelled && !direct && !(has(cue, 'bvprtdzZMx') && /^\s?$/.test(source.slice(cue[0].end, name.start)))) return;
    // "مبلغ 1500 SAR": a word that opens a line and carries its figure is a label.
    if (!name.cased && lineFrom > 0 && empty(lineFrom, name.start) && !empty(until, lineEnd) && !cue.length) return;
    else if (empty(0, name.start) && /^\s?[-–.\]】]/u.test(right) && name.start < principal.start) score -= 6;
    // "Paid ₹250 to Big Bazaar from HDFC Bank": the reader's own bank.
    if (!credit && has(cue, 'g') && reading.family !== 'cash-withdrawal' && /bank(?!\p{L})/iu.test(text) && names.some((other) => other !== name && marks.some((mark) => mark.meaning === 'o' && mark.end <= other.start && empty(mark.end, other.start)))) score -= 9;
    // "with FNB Visa", "from HDFC Bank A/C": the bank that issued the card.
    const issued = !name.cased ? undefined : marks.find((mark) => 'CN'.includes(mark.meaning) && mark.start >= name.end && /^[ \u00a0]?$/.test(source.slice(name.end, mark.start)) && !LEADS_IN.test(source.slice(mark.start, mark.end)));
    const byCard = issued && !/^(?:card|visa|master|debit|credit|bank|carte|tarjeta|cart|kreditkarte)/i.test(source.slice(issued.start, issued.end));
    // "MONOPRIX Carte 1234": in these languages the bank's name follows the word for card.
    const cardFirst = issued && /^(?:carte|carta|tarjeta|cart[aã]o|cardul|kart[aąyou])(?!\p{L})/iu.test(source.slice(issued.start, issued.end)) && !(has(cue, 'g') || /(?:^|\s)(?:avec|con|com|z|s|cu)\s(?:\p{L}{2,5}\s)?$/iu.test(label));
    // "purchase at SPINNEYS card 1234": "at" leads to a shop, never to the bank.
    // So does "for", to a shop we know: "debited for COLES 4321 card 1234".
    const atShop = /(?:^|\s)(?:at|@|chez|presso|bei|hos)\s$/iu.test(label) || (/(?:^|\s)(?:for|por|para|pour|f[uü]r|за)\s$/iu.test(label) && name.cased && isBrandName(text.replace(/\s\d+$/, '')) && financeName(text) === null);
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
  const channel = isKnownShop(reading, { start, end }) ? null : /^(?:\d{3,}-(?=\p{L})|(?:pos|web|ecom|visa|nip|mob|trf|transfer|purchase|payment|ftx?|upi|eftpos|cb|tpe)[\s*:-]+(?=\p{L}{2}))+/iu.exec(source.slice(start, end));
  if (channel) start += channel[0].length;
  const itself = APP_ITSELF.exec(source.slice(start, end)); if (itself) end = start + itself[1].length;
  const app = APP_NAME.exec(source.slice(start, end)); if (app) start += app[0].length;
  end -= hungEnding(source.slice(start, end), source);
  const text = source.slice(start, end).replace(/['’](?:de|da|den|dan|te|ta|ten|tan|e|a|ye|ya|nin|n[ıi]n|in|[ıi]n)$/u, '').trim();
  return letters(text) < 2 && !SHORT_BRAND.test(text) && !isKnownShop(reading, { start, end: start + text.length }) ? null : { text, start, end: start + text.length };
};

/** The words of a notification's title that say what happened, not where: "Card used", "Paiement effectué". */
const PLAIN_TITLE = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} &'’´`.+/@()-]*$/u;
/**
 * The shop in a notification's own title: "Sainsbury's" over "Paid £12.34", "50嵐" over "使用 Visa •••• 5508 支付 NT$65.00".
 * Only the phone knows where the title ends, and only a plain name is one: no figure, no known word, no bank.
 */
const titleName = (source: string, title: string | undefined, brand?: (name: string) => boolean): WorldName | null => {
  const text = (title ?? '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.)]+$/gu, '');
  const start = text ? source.indexOf(text) : -1; const words = text.split(/\s+/);
  if (start < 0 || start > 8 || !/\p{L}/u.test(text) || text.length < 2 || text.length > 60 || words.length > 7 || !PLAIN_TITLE.test(text) || /[!?]\s*$/.test(title ?? '')) return null;
  // "New Balance", "Card Factory": plain words, and a shop everybody knows.
  // "Payment returned", "Transfer Reversed": what happened to the payment, and nobody's name.
  if ((words.some((word) => BANK_WORD.test(word) || CURRENCY_CODES.has(word)) || words.every((word) => COMMON_WORD.test(word)) || titleUndoes(text)) && !brand?.(text)) return null;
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
/** The name to show for a payment: the one its words point at, else the notification's title. */
const shopIn = (source: string, reading: WorldReading, title?: string, wallet = false): WorldName | null => {
  const titled = (): WorldName | null => (reading.direction === 'credit' && reading.family !== 'refund' ? null : titledShop(source, reading, title, wallet));
  if (wallet) return titled() ?? readWorldMerchant(source, reading);
  const read = readWorldMerchant(source, reading);
  // "Tre 3" over "499,00 kr betalat": the number is the shop's, too.
  const whole = read && /^\s\d{1,4}$/.test((title ?? '').slice(read.end)) && read.start === 0 ? titled() : null;
  return whole ?? read ?? titled();
};

/* ── which day ──────────────────────────────────────────────────────────── */

/** Two of the same mark between three groups: "12/10/2026", "2026-10-12". */
const DIGIT_DAY = /(?<![\d]|\d[./-])(\d{1,4})([/.-])(\d{1,2})\2(\d{1,4})(?![\d]|[/.-]\d(?!\d?:\d))/g;
const CJK_DAY = /(?:(\d{2,4})年\s?)?(\d{1,2})[月월]\s?(\d{1,2})[日일]/g;
const DAY_MONTH = /(?<![\p{L}\d.,/])(\d{1,2})(?:st|nd|rd|th|\.|er|º)?[\s/-]?(?:de\s|of\s)?(\p{L}{3,12})\.?(?:[\s,/-]{0,2}(?:de\s|del\s)?(20\d{2}(?![\d:]|[.,]\d)|\d{2}(?![\d:.,])))?(?!\p{L})/giu;
const MONTH_DAY = /(?<!\p{L})(\p{L}{3,12})\.?\s(\d{1,2})(?:st|nd|rd|th)?(?![\d:.,/]\d|\d)(?:,?\s(20\d{2}))?/giu;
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

/** "Tomorrow", "in 3 days". Not the Hindi and Urdu word that is yesterday as well. */
const NEXT_DAYS = new RegExp(String.raw`(?<!\p{L})(?:tomorrow|morgen|i\s?morgon|demain|mañana|domani|amanhã|jutro|zítra|zajtra|holnap|mâine|yarın|huomenna|завтра|утре|сутра|sutra|jutri|rytoj|rītdien|rīt|αύριο|غد[اًا]{1,2}|فردا|מחר|besok|esok|ngày\smai|พรุ่งนี้|明天|明日|내일|ertaga|ертең|ხვალ|վաղը|kesho|bukas|môre|আগামীকাল|(?:in|dans|en|tra|fra|em|za|om|over|через|peste)\s\d{1,2}\s(?:days?|Tagen?|jours?|días?|giorni|dias?|dni|dní|dagen|dager|dagar|дн[яей]{1,2}|zile))(?!\p{L})`, 'iu');

/**
 * "was charged … on 2026-12-30", read in September: every reading of the day printed beside the money is still to come.
 * A finished payment may carry the day of the bank's own time zone. A payment that is only `announced` does not, and it
 * prints the day in the order of the reader's country ("le 05/12/2026").
 */
export const dayStillToCome = (source: string, reading: WorldReading, referenceDay: string | undefined, announced?: { order: string | null }): boolean => {
  if (!referenceDay || !reading.clause) return false;
  // "Dana 05.12.2026. s racuna …": an ordinal's full stop may part the announced day from the money.
  const clause = announced ? asciiDigits(source) : asciiDigits(source).slice(reading.clause.start, reading.clause.end);
  if (announced && NEXT_DAYS.test(clause)) return true;
  const within = announced ? 0 : 1;
  const inOrder = (dayFirst: string | null, monthFirst: string | null): (string | null)[] => (
    announced?.order === 'DMY' ? [dayFirst ?? monthFirst] : announced?.order === 'MDY' ? [monthFirst ?? dayFirst] : [dayFirst, monthFirst]);
  const later = (days: (string | null)[]): boolean => {
    const real = days.filter((day): day is string => day !== null);
    return real.length > 0 && real.every((day) => { const ahead = daysApart(day, referenceDay); return ahead > within && ahead < 800; });
  };
  for (const match of clause.matchAll(DIGIT_DAY)) {
    const [first, middle, last] = [Number(match[1]), Number(match[3]), Number(match[4])];
    // Thailand prints the Buddhist year: 15/10/2569.
    const year = match[4].length === 4 ? (last > 2400 && last < 2700 ? last - 543 : last) : announced?.order === 'DMY' || announced?.order === 'MDY' ? 2000 + last : null;
    if (match[1].length === 4 ? later([isoDay(first, middle, last)]) : year !== null && later(inOrder(isoDay(year, middle, first), isoDay(year, first, middle)))) return true;
  }
  for (const [pattern, dayAt, monthAt] of [[DAY_MONTH, 1, 2], [MONTH_DAY, 2, 1]] as const) for (const match of clause.matchAll(pattern)) {
    if (match[3]?.length === 4 && later(monthsNamed(match[monthAt]).map((month) => isoDay(Number(match[3]), month, Number(match[dayAt]))))) return true;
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
    if (IN_PARTS.test(clause.slice(Math.max(0, match.index! - 14), match.index!)) || /\b(?:exp(?:iry|ires?)?|valid(?:a|o|ade)?|venc\p{L}*|val|thru)[\s.:]*$/iu.test(clause.slice(0, match.index!))) continue;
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
}

/** Bank and wallet alerts are short; a longer text is a letter or a web page. */
const LONGEST_ALERT = 2400;
/** The policy, Review and the possible-payment step ask about one message in turn. */
const KEPT_READINGS = 8;
const readings = new Map<string, WorldReading | null>();

export const worldReading = (source: string, { country, ledgerCurrency, wallet, app, title, own }: WorldEventContext): WorldReading | null => {
  if (source.length > LONGEST_ALERT) return null;
  const brand = (name: string): boolean => isBrandName(name, country);
  const lead = (app || wallet) && title && source.startsWith(title) && titleName(source, title, brand) ? title.length : 0;
  const ownEnd = !title && own && source.startsWith(`${own} `) ? own.length : 0;
  const titleEnd = ownEnd || (title && source.startsWith(`${title} `) ? title.length : 0);
  const key = `${country ?? ''}|${ledgerCurrency ?? ''}|${wallet ? 'w' : app ? 'a' : ''}${lead}|${titleEnd}|${ownEnd}|${source}`;
  const kept = readings.get(key);
  if (kept !== undefined) return kept;
  const reading = readWorldAlert(source, { country, ledgerCurrency, wallet, app, lead, titleEnd, brand });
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
const OWN_ACROSS = /\bfrom\s+your\s+(?:[\p{L}&-]+\s+){0,3}?(?:a\/?c|acc(?:oun)?t)\b[^\n]{0,70}?\b(?:to|into)\s+your\s+(?:[\p{L}&-]+\s+){0,3}?(?:a\/?c|acc(?:oun)?t)\b|\b(?:to|into)\s+(?:(?:your|my)\s+)?own\s+(?:a\/?c|acc(?:oun)?t)\b/iu;
const OWN_BOTH = new RegExp([
  String.raw`\b${POCKET}\s+(?:has\s+|have\s+)?received\s+(?:your|a|the)\b`,
  String.raw`\b(?:between\s+(?:your|own|my)\s+(?:own\s+)?accounts|(?:own|self)\s+(?:account\s+)?transfer)\b`,
  String.raw`(?<!\p{L})(?:umbuchung|zwischen\s+ihren\s+konten|giroconto|virement\s+(?:interne|entre\s+vos\s+comptes)|vers\s+votre\s+(?:livret|compte\s+[ée]pargne)|tussen\s+(?:eigen|uw)\s+rekeningen|naar\s+(?:uw|je)\s+spaarrekening)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:entre\s+(?:tus|sus|suas|as\s+suas)\s+(?:propias\s+)?(?:cuentas|contas)|(?:a|en)\s+tu\s+(?:apartado|alcanc[ií]a|cajita|colch[óo]n|bolsillo|meta)|(?:na|para\s+a)\s+(?:sua\s+)?(?:caixinha|poupan[çc]a))(?!\p{L})`,
  String.raw`(?<!\p{L})(?:между\s+(?:своими|вашими)\s+сч[её]тами|сч[её]т-карта|карта-сч[её]т|s?chet-karta|karta-s?chet|mi[ęe]dzy\s+(?:w[łl]asnymi|twoimi)\s+(?:kontami|rachunkami)|hesaplar[ıi]n[ıi]z\s+aras[ıi]nda)(?!\p{L})|بين\s+حسابات(?:ك|كم)|(?:[إا]?لى|ل)\s?حسابك\s+(?:ال)?(?:استثماري|ادخاري|إدخاري|توفير)`,
].join('|'), 'iu');
/**
 * Money put aside in a pot of the reader's own, or taken back out of it: [finished words, into the pot, out of the pot].
 * App banks have one in nearly every country: Monzo pots, N26 Spaces, Nubank's Caixinha, Nequi's bolsillo, Bank Jago's
 * Kantong, Kakao's 세이프박스, D360's حصالة. Nobody was paid, so it is neither spending nor income.
 */
const POT = String.raw`(?:[Pp]ot|[Vv]ault|[Ss]pace|[Gg]oal|[Pp]ocket|[Jj]ar|[Pp]iggy\s?[Bb]ank|[Ss]tash|[Ss]aver|[Gg]oal\s?[Ss]ave|[Gg]o\s?[Ss]ave|[Ss]mart\s+[Dd]eposit|[Ss]pend\s?\+\s?[Ss]ave|[Mm]aximi[sz]er)`;
const SPARE = String.raw`(?:(?:[Yy]our|[Mm]y)\s+(?:[\p{L}'’&+-]+\s+){0,3}?(?:${POT}|[Ss]avings?(?!\s+(?:[Bb]ank\s+)?(?:[Aa]\/?[Cc]|[Aa]cc)))|(?:\p{Lu}[\p{L}'’&+-]*\s+){1,3}(?:Pot|Vault|Saver|Maximi[sz]er)|Savings(?!\s+(?:Bank\s+)?(?:A\/?C|a\/?c|Acc|acc)))(?!\p{L})`;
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
const putAside = (source: string): 'debit' | 'credit' | null => {
  if (EARNED.test(source) || FRIEND.test(source) || ONLY_IF.test(source)) return null;
  for (const [done, into, outOf] of PUT_ASIDE) if (done.test(source)) { if (into.test(source)) return 'debit'; if (outOf.test(source)) return 'credit'; }
  return null;
};
/** null when the money left or reached somebody else; otherwise the side the reader's everyday account saw. */
const ownMove = (source: string, reading: WorldReading): UniversalBankEvent['direction'] | null => {
  if (!['transfer', 'unknown', 'purchase', 'topup', 'cash-withdrawal'].includes(reading.family)) return null;
  const aside = reading.marks.some(({ meaning }) => meaning === 'p' || meaning === 'b') ? null : putAside(source);
  if (aside) return aside;
  if (reading.family === 'cash-withdrawal' || EARNED.test(source)) return null;
  if (OWN_FROM.test(source)) return 'credit';
  if (OWN_TO.test(source) || OWN_ACROSS.test(source)) return 'debit';
  return OWN_BOTH.test(source) ? reading.direction : null;
};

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

const eventOf = (source: string, reading: WorldReading, context: WorldEventContext): UniversalBankEvent => {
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
  const merchant = own ? null : shopIn(source, reading, context.title, context.wallet);
  const day = readWorldDay(source, context.referenceDay);
  const limit = observations.find(({ role }) => role === 'credit-limit')?.field;
  const bare = own === null && bareShop(source, reading, context);
  // "Paid into your account ending 4821 and debited from your account" names one account twice; a move between two is `own`.
  const tangled = own === null && reading.why.includes('both-ways');
  const direction = own ?? (bare ? 'debit' : tangled ? 'unknown' : reading.direction);
  const debit = direction !== 'credit';
  const airtime = reading.family === 'topup' && debit && PHONE_CREDIT.test(source);
  const said = reading.family === 'card-payment' ? reading.tail : worldOwnDigits(source, { ...reading, direction }).own;
  const last4 = said?.digits.length === 4 ? said : null;
  const twoCards = namesTwoCards(source, reading);
  // "£50.00 moved to your Holiday Pot" says itself that it happened, whatever else is unknown in it.
  const aside = own !== null && setAside(source, reading);
  const stillToCome = day === null && dayStillToCome(source, reading, context.referenceDay);
  const moved = (reading.status === 'posted' || aside || bare) && !twoCards && !tangled && !stillToCome;
  // "Your salary of £2,000.00 has not arrived yet": no bank, however well known, may have it added first and checked after.
  const doubt = reading.why.some((reason) => DOUBTS.has(reason)) || stillToCome || holdsUnknownWord(source, reading, merchant);
  return {
    version: 1, decision: 'review', family: own ? 'transfer' : bare ? 'purchase' : airtime ? 'utility' : EVENT_FAMILY[reading.family][debit ? 0 : 1], status: moved ? 'posted' : 'unknown', direction, amount,
    statementTotal: missingUniversalField(), minimumDue: missingUniversalField(),
    balance: reading.balance ? moneyField(reading.balance, nativeLedger, open) : missingUniversalField(), creditLimit: limit ?? missingUniversalField(),
    merchant: merchant ? { value: merchant.text.slice(0, 96), evidence: 'explicit', spans: [{ start: merchant.start, end: merchant.end }], alternatives: [], issues: [] } : missingUniversalField('merchant-unresolved'),
    transactionDate: day ? { value: day.value, evidence: 'explicit', spans: [{ start: day.start, end: day.end }], alternatives: [], issues: [] } : missingUniversalField('transaction-date-unresolved'),
    dueDate: missingUniversalField(), statementDate: missingUniversalField(),
    instrument: last4 ? { value: { kind: last4.kind, last4: last4.digits }, evidence: 'explicit', spans: [{ start: last4.start, end: last4.end }], alternatives: [], issues: [] } : missingUniversalField(),
    observations: observations.slice(0, 32),
    issues: ['world-lexicon', ...(moved ? [] : ['posting-status-unresolved']), ...((reading.unread && !aside && !bare) || doubt ? ['unread-wording'] : []), ...(direction === 'unknown' ? ['direction-unresolved'] : []), ...(own ? ['own-accounts'] : []), ...(twoCards ? ['conflicting-field-values'] : []),
      ...(merchant ? [] : ['merchant-unresolved']), ...(day ? [] : ['transaction-date-unresolved']),
      ...(reading.family === 'salary' ? ['world-salary'] : reading.family === 'loan' && debit ? ['world-loan'] : airtime ? ['world-airtime'] : [])],
  };
};

/**
 * "Tesco £2.80", "REWE −2,80 €" over nothing else: a bank's own app that shows a business and an amount shows a
 * purchase. A person's name, a word more or a plus sign and it is asked about.
 */
const bareShop = (source: string, reading: WorldReading, context: WorldEventContext): boolean => {
  if (!context.app || !context.known || reading.status !== 'unknown' || reading.direction === 'credit' || !reading.principal || reading.principal.unit === null || reading.marks.length) return false;
  const shop = readWorldMerchant(source, reading);
  if (!shop || /\+\s?$/.test(source.slice(0, reading.principal.start))) return false;
  const [first, second] = [shop, reading.principal].sort((a, b) => a.start - b.start);
  return !/[\p{L}\d]/u.test(source.slice(0, first.start) + source.slice(first.end, second.start) + source.slice(second.end)) && context.known(shop.text);
};

/** What the words themselves say against the payment: it did not happen, it was an earlier one, it is asked, it was taken back. */
const DOUBTS: ReadonlySet<string> = new Set(['denied', 'earlier', 'came-back', 'paperwork', 'asked', 'taken-back', 'undecided', 'alarm', 'nearly', 'doubted', 'two-payments', 'another-spent', 'recalled', 'put-right', 'from-name']);
/**
 * A card, an amount, a shop and no verb the lists know. Where a script has no capitals nothing shows that a word is unknown,
 * and it may say that the payment failed: "વ્યવહાર નિષ્ફળ ગયો".
 */
const AMOUNT_OR_DAY = /ยอด(?:เงิน)?|จำนวน(?:เงิน)?|วันที่|เวลา|เมื่อ|ผ่าน|บาท|ຈຳນວນ(?:ເງິນ)?|ວັນທີ|จาก|(?:ال)?(?:مبلغ|قيمة|قيمه|تاريخ|ساعة|ساعه|وقت)|ב?(?:סכום|סך|תאריך|שעה)|राशि|रुपये|रुपए|दिनांक|रु|টাকা|তারিখ|পরিমাণ|金[额額]|日期|时间|時間|日時|交易|일시|금액|თანხა|გამოყენებით|ব্যবহার/gu;
const holdsUnknownWord = (source: string, reading: WorldReading, merchant: WorldName | null): boolean => {
  if (!reading.why.includes('line') || !reading.clause || !reading.principal) return false;
  const { start } = reading.clause; const paid = reading.principal.end;
  // What is left on the card, and what to do "if this was not you", is another matter.
  const end = Math.min(reading.clause.end, ...reading.marks.filter((mark) => 'IBA'.includes(mark.meaning) && mark.start >= paid).map((mark) => mark.start));
  const plain = source.slice(start, end);
  const known = [...reading.marks, ...reading.figures.map(({ figure }) => figure), ...reading.shops, ...(merchant ? [merchant] : []),
    ...[...plain.matchAll(AMOUNT_OR_DAY)].map((word) => ({ start: start + word.index, end: start + word.index + word[0].length }))];
  return [...plain.matchAll(/[\p{Lo}\p{Script=Georgian}][\p{L}\p{M}]*/gu)].some((word) => !YOU.has(word[0]) &&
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
  return reading && (reading.principal || reading.candidates.length) && (MOVED.has(reading.status) || setAside(source, reading) || bareShop(source, reading, context)) ? eventOf(source, reading, context) : null;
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

/** More than a heading: what is left on the account is printed, a finished verb stands beside the reader's own card or account, or the bank's own app says it. */
export const worldShowsBooking = (source: string, context: WorldReadContext): boolean => {
  const reading = worldReading(source, context);
  return !!reading && ((!!context.app && reading.status === 'posted') || reading.balance !== null || (reading.tail !== null && reading.marks.some(({ meaning }) => 'dcZM'.includes(meaning))));
};

/** "Autorisierung 45,60 € REWE": the noun, and not the "Autorización: 482913" that numbers a finished payment. */
const AUTHORISATION = /速報|(?<!\p{L})(?:authori[sz]ation|autoris(?:ation|ierung|asjon|ering|atie)|autori[sz]aci[óo]n|autoriza[çc][ãa]o|autorizzazione|autoryzacj[aię]|autorizác(?:ia|ie)|autorizac[eií]|autorizare|авторизац(?:ия|ии|ию|ія|ії|ію)|оторизаци[яи])(?!\p{L})(?!\s*(?:code|n[ouº°]|nr|num)(?!\p{L}))(?!\s*[:#]?\s*[A-Z]*\d{4,}(?![\d.,]))/iu;
/**
 * Whether the bank only says that it authorised the payment: "authorised", "autorisé", "genehmigt", and nowhere "posted".
 * Many banks write once more when they book it (booked-payments.ts). "TJK4AB12CD Confirmed. Ksh450.00 paid to NAIVAS" has
 * a word of its own for the money that left, so nothing more will come.
 */
export const worldAuthorised = (source: string, context: WorldReadContext): boolean => {
  const reading = worldReading(source, context);
  const approved = reading?.marks.filter(({ meaning }) => meaning === 'G') ?? [];
  return reading?.direction === 'debit' && !reading.marks.some(({ meaning, start, end }) =>
    meaning === 'K' || (meaning === 'd' && approved.length > 0 && !approved.some((word) => word.start < end && word.end > start))) &&
    (approved.length > 0 || AUTHORISATION.test(source));
};

/**
 * What another reader's plain "purchase" really was, when the message's own words say so and none of them speaks of a
 * purchase: money "sent" to somebody, or cash taken from a machine.
 */
export const worldKind = (source: string, context: WorldReadContext): 'transfer' | 'cash-withdrawal' | null => {
  const reading = worldReading(source, context);
  // "Transaction cost, Ksh7.00" is a fee and says nothing about a purchase.
  const bought = reading?.marks.some((mark) => mark.meaning === 'p' && !reading.marks.some((fee) => fee.meaning === 'f' && fee.start <= mark.start && fee.end >= mark.end));
  if (reading?.status !== 'posted' || reading.direction !== 'debit' || bought) return null;
  if (reading.family === 'cash-withdrawal') return 'cash-withdrawal';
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
  return ['transfer', 'purchase', 'unknown', 'recurring-payment', 'utility', 'topup'].includes(reading.family) ? readWorldMerchant(source, reading) : null;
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
  if (nobody && !reading.balance && !reading.dated && !reading.marks.some(({ meaning, start, end }) => 'wCN'.includes(meaning) && YOURS.test(source.slice(Math.max(0, start - 12), end)))) return false;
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
  if (direction === 'debit' && put?.direction === 'credit' && put.why.includes('put-right')) return true;
  if (!worldTellsOtherSide(source, direction, context)) return false;
  const { marks, principal } = worldReading(source, context)!;
  // A heading above the amount is about it; a sentence or line after it is another story.
  const apart = (mark: WorldMark): boolean => !!principal && (mark.start >= principal.end ? /[.!?؟۔](?:\s|$)|\n/u.test(source.slice(principal.end, mark.start))
    : /[.!?؟۔]\s/u.test(source.slice(mark.end, principal.start)));
  return !(marks.some((mark) => mark.meaning === 'd') && marks.some((mark) => mark.meaning === 'c')) && !marks.some((mark) => mark.meaning === 'r' && apart(mark));
};
/** A second opinion on an alert the other readers would add: it did not happen, it went the other way, or it paid off a card. */
const NOT_MOVED: ReadonlySet<WorldStatus> = new Set(['failed', 'pending', 'future', 'request', 'code', 'promo']);
/** "Retiraste $500 de tu Cajita" is no cash machine: money that went into or came out of the reader's own pot. */
export const worldPutsAside = (source: string, context: WorldReadContext): boolean => { const reading = worldReading(source, context); return !!reading && setAside(source, reading); };
export const worldContradicts = (source: string, event: Pick<UniversalBankEvent, 'direction' | 'family'>, context: WorldEventContext): boolean => {
  const reading = worldReading(source, context);
  if (!reading) return false;
  // "Is this you? £45.60 at Amazon", "Prélèvement EDF de 85,00 € débité le 15/10" read on the 12th.
  if (NOT_MOVED.has(reading.status) || ['notice', 'tally', 'denied', 'earlier', 'came-back', 'paperwork', 'asked', 'theirs', 'another-spent', 'two-payments', 'recalled', 'put-right'].some((reason) => reading.why.includes(reason)) || comesLater(source, reading, context)) return true;
  if (event.family === 'card-payment') return false;
  // "Your card 1234 has a new purchase limit of $500.00 at gas stations". An "overdraft fee" is no limit.
  if (reading.why.includes('only:L') && event.family !== 'fee') return true;
  // "Rate your purchase of $45.00 at Nike": the older reader takes the noun for a payment made.
  if (reading.unread && reading.status === 'likely') return true;
  return (reading.status === 'posted' && reading.family === 'card-payment' && event.family !== 'transfer') || worldTellsOtherSide(source, event.direction, context);
};
