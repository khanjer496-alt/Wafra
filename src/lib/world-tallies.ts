/**
 * Sentences with a sum in them that tell of no payment: what was spent today, on groceries or on average, a savings goal that was
 * reached, a bill that has to be paid, money back on the next purchase. Banks and budget apps send them beside the payments
 * themselves, in the same words ("You've spent £12.40 …"), so each would count the same money once more.
 *
 * Every rule reads one sentence with ¤ in the place of its sum. What a shop, a card or a time of day beside it changes is
 * decided by the reader (world-alert-reader.ts).
 */

import { monthAlone } from '@/lib/world-days';

const word = (parts: string): string => String.raw`(?<!\p{L})(?:${parts})(?!\p{L})`;
const any = (...parts: string[]): RegExp => new RegExp(parts.join('|'), 'iu');

/** "You spend ¤ on average at Harbour Gym", "متوسط إنفاقك في الشهر ¤", "平均¤". */
const AVERAGE = any(
  word(String.raw`(?:average|avg\.?|typical|usual)\s+(?:(?:daily|weekly|monthly|card)\s+)?(?:spend(?:ing)?|purchases?|transactions?|bills?|costs?|basket|payments?|amount)|on\s+average|average\s+of`),
  word(String.raw`durchschnittlich\p{L}*|im\s+(?:schnitt|durchschnitt)|en\s+moyenne|moyenne\s+(?:de|mensuelle)|(?:d[ée]pense|panier|montant)s?\s+moyen(?:ne)?s?|(?:en|un)\s+promedio|promedio\s+de|gastos?\s+(?:medio|promedio)|gastos?\s+m[ée]dios?|m[ée]dia\s+(?:de\s+gastos?|mensal)|spesa\s+media|media\s+mensile`),
  // "de media", "em média", "in media" beside the sum; before a name they are MEDIA MARKT and MEDIA WORLD.
  word(String.raw`(?:de|em|in)\s+m[ée]dia(?=\s*(?:¤|[.,:;]|$)|\s+(?:al|por|cada|ao|à|al\s+mese|ogni|mensil\p{L}*|spendi|spende|gastas?|hai|has|voc[êe])(?!\p{L}))`),
  word(String.raw`gemiddeld\p{L}*|[śs]redni(?:o|a|e|ch|ego|ej)?|i\s+(?:genomsnitt|gjennomsnitt|gennemsnit)|gen(?:omsnittlig|nemsnitlig)\p{L}*|gjennomsnittlig\p{L}*|keskim[äa][äa]r\p{L}*|(?:v|ve)\s+(?:pr[ůu]m[ěe]ru|priemere)|pr[ůu]m[ěe]rn\p{L}*|priemern\p{L}*|[áa]tlag(?:os|ban|osan)\p{L}*|[îi]n\s+medie|medi[ae]\s+lunar[ăa]`),
  word(String.raw`в\s+средн(?:ем|ьому)|у\s+середньому|средн(?:ий|яя|ие|ее|о)|середн(?:ій|я|і|є)|просечн\p{L}*|prose[čc]n\p{L}*|prosje[čc]n\p{L}*|povpre[čc]n\p{L}*|ortalama\p{L}*|orta\s+hesabla|κατά\s+μέσο\s+όρο|μέσ(?:η|ος|ο)\s+(?:δαπάνη|όρος|ποσό)|rata-rata|purata|trung\s+b[ìi]nh|kwa\s+wastani`),
  // "البحر المتوسط" is the sea, and many a restaurant's name.
  String.raw`(?<!\p{L})ب?متوسط\s+(?:ال)?(?:مشتري|[إا]نفاق|صرف|مصروف|مصاريف|قيمة|عملي|معامل|فاتورة|سلة)\p{L}*|(?<!\p{L})ب?ממוצע|میانگین|औसत|सरासरी|গড়ে|เฉลี่ย|平均|평균`,
);
export const tellsAnAverage = (told: string): boolean => AVERAGE.test(told);

/** "You've spent ¤ on transport", "Você gastou ¤ com transporte": a kind of thing, and no shop. Shops of these names go on behind the word. */
const KINDS = [
  String.raw`(?:your\s+)?(?:groceries|eating\s+out|dining(?:\s+out)?|shopping|transport(?:ation)?|travel|bills(?:\s+(?:and|&)\s+utilities)?|utilities|entertainment|subscriptions?|take-?\s?aways?|restaurants?|coffee|fuel|petrol|gas|health(?:care)?|home|household|personal\s+care|gifts?|clothes|clothing|food(?:\s+(?:and|&)\s+drinks?)?|general|cash|holidays?|family|pets?|charity|education|fitness|rent)`,
  String.raw`(?:lebensmitteln?|einkaufen|eink[äa]ufe|essen(?:\s+gehen)?|restaurants?|reisen|mobilit[äa]t|freizeit|haushalt|shopping|transport|abos)`,
  String.raw`(?:(?:les\s+|vos\s+|tes\s+)?(?:courses|restaurants?|loisirs|transports?|alimentation|shopping|voyages?|abonnements?|sorties|sant[ée]|logement))`,
  String.raw`(?:(?:el\s+|la\s+)?(?:supermercados?|restaurantes?|comida|alimentaci[óo]n|transportes?|ocio|compras|viajes?|suscripciones|hogar|salud))`,
  String.raw`(?:alimenta[çc][ãa]o|mercado|supermercados?|restaurantes?|transportes?|lazer|compras|viagens?|assinaturas?|casa|sa[úu]de)`,
  String.raw`(?:(?:la\s+)?spesa|ristoranti|trasporti|svago|shopping|viaggi|abbonamenti|casa|salute|alimentari)`,
  String.raw`(?:boodschappen|uit\s+eten|horeca|vervoer|reizen|vrije\s+tijd|winkelen|abonnementen|wonen|jedzenie|zakupy|restauracje|transport|rozrywk[ęi]|podr[óo][żz]e|rachunki)`,
  String.raw`(?:mat(?:varor)?|restauranger|resor|n[öo]jen|transport|dagligvarer|mat\s+og\s+drikke|restauranter|reise|dagligvarer|restaurantbes[øo]g|ruoka(?:an)?|ruokaostoksiin|ravintoloihin|liikenteeseen)`,
  String.raw`(?:potraviny|j[íi]dlo|jedlo|restaurace|dopravu|z[áa]bavu|cestov[áa]n[íi]|[ée]lelmiszerre|[ée]tteremre|k[öo]zleked[ée]sre|cump[ăa]r[ăa]turi|m[âa]ncare|restaurante|transport)`,
  String.raw`(?:продукт\p{L}*|супермаркет\p{L}*|ресторан\p{L}*|кафе|транспорт|развлечен\p{L}*|розваг\p{L}*|покупк\p{L}*|їжу|еду|market|yeme-?i[çc]meye?|ula[şs][ıi]ma?|e[ğg]lenceye?|al[ıi][şs]veri[şs]e?)`,
  String.raw`(?:makanan(?:\s+(?:dan|&)\s+minuman)?|belanja|transportasi|hiburan|perjalanan|[ăa]n\s+u[ốo]ng|mua\s+s[ắa]m|di\s+chuy[ểe]n|[đd]i\s+l[ạa]i|gi[ảa]i\s+tr[íi]|h[óo]a\s+[đd][ơo]n)`,
].join('|');
const ON_A_KIND = new RegExp(String.raw`¤\s+(?:(?:so\s+far|already|bisher|bereits|today|this\s+(?:week|month|year))\s+)?(?:on|f[üu]r|im|beim|en|pour|dans|em|com|no|na|in|per|su|al|aan|op|voor|på|p[åa]|til|till|na|za|pe|pentru|на|в|за|для|untuk|bagi|cho|v[àa]o)\s+(?:${KINDS})\s*(?:(?:so\s+far\s+)?(?:this|last)\s+(?:week|month|year)|today|so\s+far|(?:diese[nr]?|letzte[nr]?)\s+(?:woche|monat)|ausgegeben|uitgegeven|wydane)?[\s.!]*$`, 'iu');
export const spentOnAKind = (told: string): boolean => ON_A_KIND.test(told);

/** "You've spent ¤ of ¤ on transport", "¤ of ¤ on the way to your bonus": told against a budget or a goal. */
const OUT_OF_A_SUM = new RegExp(String.raw`¤\s+(?:out\s+of|of|von|sur|de|di|van|z|av|af|из|з|od|din|dari|daripada)\s+(?:(?:the|your|deinen?|ihren?|vos|tes|tus|sus|los|seus|os|tuoi|i|je|uw|twoich|dine|dina|din)\s+)?¤`, 'iu');
export const outOfASum = (told: string): boolean => OUT_OF_A_SUM.test(told);

/** "Last month you paid ¤ to Harbour Gym": the time over which it was added up opens the sentence. */
const OVER_A_PERIOD = any(
  String.raw`^\P{L}*(?:(?:last|this)\s+(?:week|month|quarter|year)|(?:letzte[nr]?|diese[nrs]?|vergangene[nr]?)\s+(?:woche|monat|jahr)|(?:im\s+)?(?:letzten|vergangenen|diesen)\s+(?:monat|jahr)|in\s+der\s+letzten\s+woche|le\s+mois\s+dernier|la\s+semaine\s+derni[èe]re|ce\s+mois(?:-ci)?|cette\s+semaine|(?:el\s+mes|la\s+semana|el\s+a[ñn]o)\s+pasad[oa]|este\s+mes|esta\s+semana)(?!\p{L})`,
  String.raw`^\P{L}*(?:(?:no\s+m[êe]s|na\s+semana|no\s+ano)\s+passad[oa]|(?:neste|nesta|este|esta)\s+(?:m[êe]s|semana)|(?:il\s+mese|la\s+settimana|l['’]anno)\s+scors[oa]|quest[oa]\s+(?:mese|settimana)|(?:vorige|afgelopen|deze)\s+(?:week|maand|jaar)|w\s+(?:zesz[łl]ym|tym|ubieg[łl]ym)\s+(?:miesi[ąa]cu|tygodniu)|(?:f[öo]rra|den\s+h[äa]r)\s+(?:m[åa]naden|veckan)|(?:forrige|sidste|denne)\s+(?:m[åa]ned|uge|uke)|viime\s+(?:kuussa|viikolla)|t[äa]ss[äa]\s+kuussa)(?!\p{L})`,
  String.raw`^\P{L}*(?:(?:minul[ýy]|tento)\s+(?:m[ěe]s[íi]c|t[ýy]den|mesiac|t[ýy][žz]de[ňn])|(?:m[úu]lt|ebben\s+a|a\s+m[úu]lt)\s+(?:h[óo]napban|h[ée]ten)|luna\s+(?:trecut[ăa]|aceasta)|(?:в\s+)?(?:прошлом|этом)\s+месяце|(?:на\s+)?(?:прошлой|этой)\s+неделе|(?:минулого|цього)\s+(?:місяця|тижня)|ge[çc]en\s+(?:ay|hafta)|bu\s+(?:ay|hafta)|bulan\s+(?:lalu|ini)|minggu\s+(?:lalu|ini)|th[áa]ng\s+(?:tr[ướu]+c|n[àa]y))(?!\p{L})`,
  String.raw`^\P{L}*(?:(?:في\s+|خلال\s+)?(?:الشهر|الأسبوع|الاسبوع)\s+(?:الماضي|السابق|الحالي)|(?:هذا\s+)(?:الشهر|الأسبوع)|ב?(?:חודש|שבוע)\s+שעבר|पिछले\s+(?:महीने|हफ्ते)|इस\s+(?:महीने|हफ्ते)|গত\s+মাসে|เดือน(?:ที่แล้ว|นี้)|先月|今月|先週|今週|上(?:个)?月|本月|這個月|지난\s?달|이번\s?달|지난\s?주)`,
  // "You've paid ¤ since you got paid", "Du har betalt ¤ siden du fik løn".
  word(String.raw`since\s+(?:you\s+(?:last\s+)?(?:got|were)\s+paid|(?:your\s+)?(?:last\s+)?(?:pay\s?day|pay\s?che(?:ck|que)|salary|wages?))|(?:siden|sedan)\s+(?:du|de|ni|dere)\s+(?:sidst\s+|sist\s+|senast\s+)?(?:fik|fikk|fick)\s+(?:l[øo]n\p{L}*|l[öo]n\p{L}*|betalt)|sinds\s+(?:je|uw?)\s+(?:laatste\s+)?(?:salaris|loon)|seit\s+(?:de(?:m|inem)\s+|ihrem\s+)?(?:letzten\s+)?(?:gehalt|lohn|zahltag)\p{L}*|depuis\s+(?:votre|ton)\s+(?:dernier\s+)?salaire|desde\s+(?:tu|su)\s+([úu]ltima\s+)?n[óo]mina`),
);
const YOU_PAID = any(
  word(String.raw`you(?:['’]ve|\s+have)?\s+(?:paid|spent|sent|bought|used|received|earned|saved|paid\s+in)|(?:hast\s+du|haben\s+sie|du\s+hast|sie\s+haben)|(?:vous\s+avez|tu\s+as)|(?:has|ha)\s+(?:gastado|pagado|recibido|enviado)|gast(?:aste|ou)|pag(?:aste|ou)|(?:voc[êe])|hai\s+(?:speso|pagato|ricevuto|inviato)|(?:heb\s+je|heeft\s+u|je\s+hebt)|wyda[łl]e[śs]|wyda[łl]a[śs]|zap[łl]aci[łl][ea][śs]|(?:har\s+du|du\s+har|du\s+(?:betalade|betalte|brukte|brugte))|k[äa]ytit|maksoit`),
  word(String.raw`(?:utratil|zaplatil|minul)[aiy]?\s+(?:j?ste|jsi|si)|k[öo]lt[öo]tt\p{L}*|fizett[ée]l|(?:ai|a[țt]i)\s+(?:cheltuit|pl[ăa]tit)|вы\s+\p{L}+(?:или|али)|ви\s+\p{L}+(?:или|али)|harcad[ıi]n(?:[ıi]z)?|[öo]dedin(?:iz)?|anda|kamu|b[ạa]n`),
  String.raw`(?:أنفقت|انفقت|صرفت|دفعت|مشترياتك|مصروفاتك)|(?:הוצאת|שילמת)|आपने|আপনি|คุณ|您|你|ご利用|お?支払|썼|쓰셨|결제`,
);
/** What stands before a month that is a stretch of time: "in", "im", "en", "в". Never "for", "to" or "at": rent is paid for September, and Julio and April are names too. */
const IN_A = String.raw`(?:in|during|im|w[äa]hrend|en|pendant|durante|em|no|nel|nell['’]|w|we|v|ve|vo|в|во|у|i|u|[îi]n|τον|σε|през|noong|pada|(?:di|pada)?\s?bulan|mwezi\s+wa|في|خلال)`;
const A_MONTH = String.raw`(?:(?:the|des|der|del|el|o|la|le|di)\s+)?(?:month|monats?|mes|m[êe]s|mois|mese|maand|m[åa]nad\p{L}*|m[åa]ned\p{L}*|miesi[ąa]c\p{L}*|m[ěe]s[íi]c\p{L}*|mesiac\p{L}*|месяц\p{L}*|місяц\p{L}*|شهر)\s+(?:(?:of|d[ei])\s+)?`;
const IN_THE_MONTH = new RegExp(String.raw`(?<!\p{L})${IN_A}\s+(?:${A_MONTH})?$`, 'iu');
const OPENS_IN_IT = new RegExp(String.raw`^\P{L}*${IN_A}\s+(?:${A_MONTH})?$`, 'iu');
/** "szeptemberben", "syyskuussa", "Eylül ayında", "tháng 9", "9月に": the month says "in" by itself. */
const IN_ITSELF = /(?:b[ea]n|kuussa)$|^th[áa]ng\s/iu;
/** "9月に", "9月您…", "9월에는": what makes a month at the head of the sentence the time of it. "09월 결제대금 ¤" is the bill of that month. */
const AS_ITS_TIME = /^\s?(?:에는?|중에?|동안|한\s?달|に|は|中|の間|份|里|内|裡|裏|您|你|共|累计|累計|में|महीने|মাসে|তে|คุณ|,|，|、)/u;
/** "In September you paid ¤ to Harbour Gym", "You paid Harbour Gym ¤ in September": a month and no day of it. A bank that tells of one payment names the day or none. */
const paidInAMonth = (told: string): boolean => {
  const month = monthAlone(told);
  if (!month) return false;
  const [before, name, behind] = [told.slice(0, month.start), told.slice(month.start, month.end), told.slice(month.end)];
  const opens = OPENS_IN_IT.test(before) || (/^\P{L}*(?:a\s+)?$/iu.test(before) && (/^\p{Ll}/u.test(name) && /a\s+$/iu.test(before) || IN_ITSELF.test(name) || (!/[\p{Lu}\p{Ll}]/u.test(name) && AS_ITS_TIME.test(behind)) || /^\s+ay[ıi]nda(?!\p{L})/iu.test(behind)));
  return opens || (IN_THE_MONTH.test(before) && /^(?:\s+(?:de\s+)?20\d{2})?(?:\s+¤|[\s.!]*$)/iu.test(behind));
};
export const addsUpAPeriod = (told: string): boolean => YOU_PAID.test(told) && (OVER_A_PERIOD.test(told) || paidInAMonth(told));
/** "You have spent ¤ on card 1234 since 3 October", "… so far this quarter", "… from 02-Oct to 12-Oct", "منذ بداية الشهر": payments added up, though the card is named. */
const OVER_A_TIME = any(
  word(String.raw`since|so\s+far|(?:this|last|current|your)\s+(?:quarter|(?:billing|statement|card)\s+(?:cycle|period|month))|(?:year|month|quarter)\s+to\s+date|(?:from|between)\s+(?:\d{1,2}[\p{L}\d/. -]{1,14}?|(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)\p{L}{0,6}\.?\s+\d{1,2})\s+(?:to|and|till|until)\s+(?:\d{1,2}(?![\d:])|(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)\p{L}{0,6}\.?\s+\d{1,2})`),
  word(String.raw`depuis\s+(?:que|qu['’]\p{L}+)|depuis\s+(?:(?:le|la|votre|ton|ta|mon|ma)\s+)?(?:\d|d[ée]but|derni(?:er|[èe]re)|mois|semaine|hier|paie|salaire|no[ëe]l|nouvel\s+an|jour\s+de\s+(?:paie|l['’]an)|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre)[\p{L}\d]*|du\s+\d{1,2}[\p{L}\d/. -]{0,14}?\s+au\s+\d{1,2}|seit(?!\s+(?:heute|sofort))|vom\s+\d{1,2}[\p{L}\d/. -]{1,14}?\s+bis\s+(?:zum\s+)?\d{1,2}`),
  word(String.raw`desde\s+que|desde\s+(?:(?:el|la|o|a|tu|su|mi|teu|seu|tua|sua)\s+)?(?:d[íi]a\s+)?(?:\d{1,2}(?=\s+de\s|[/.-]\d)|inicios?|principios?|comienzos?|in[íi]cio|come[çc]o|[úu]ltim[oa]|de\s+(?:pago|cobro|pagamento)|n[óo]mina|sueldo|sal[áa]rio|quincena|navidad|natal|a[ñn]o\s+nuevo|ano\s+novo|ayer|ontem|lunes|martes|mi[ée]rcoles|jueves|viernes|s[áa]bado|domingo|(?:segunda|ter[çc]a|quarta|quinta|sexta)(?:-feira)?|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|janeiro|fevereiro|mar[çc]o|maio|junho|julho|setembro|outubro|novembro|dezembro)|en\s+lo\s+que\s+va\s+de[l]?|del\s+\d{1,2}[\p{L}\d/. -]{0,18}?\s+al\s+\d{1,2}|de\s+\d{1,2}[\p{L}\d/. -]{0,18}?\s+(?:at[ée]|a)\s+\d{1,2}(?=\s+de\s|[/.-]\d)`),
  word(String.raw`dal(?:l['’]|la\s+|\s+)\s?(?:tu[oa]\s+)?(?:\d{1,2}(?=\s+\p{L}|[/.-]\d)|inizio|ultim[oa]|giorno\s+(?:di\s+paga|dello\s+stipendio)|mese\s+scorso)|da\s+(?:quando|inizio|ieri|(?:luned|marted|mercoled|gioved|venerd)[ìi])|sinds|van\s+\d{1,2}[\p{L}\d/. -]{0,14}?\s+tot(?:\s+en\s+met)?\s+\d{1,2}|od\s+(?:pocz[ąa]tku|za[čc][áa]tku|po[čc]etka|\d{1,2}(?:\.(?:\s?\d{1,2})?|\s+\p{L}+)|(?:ostatni|posledn|pos?lj?edn|zadnj|pro[šs]l|minul|zesz[łl]|poprzedni)\p{L}+|wyp[łl]at\p{L}*|v[ýy]plat\p{L}*|pla[ćc][ei]|wczoraj|v[čc]er[aj]\p{L}*|poniedzia[łl]ku|wtorku|[śs]rody|czwartku|pi[ąa]tku|soboty|niedzieli|pond[ěe]l[íi]|pondelka|ponedj?elj?ka)`),
  // "siden nytår", "sedan löningen": whatever stands behind it. "for 2 minutter siden", "för en stund sedan" is when it happened, and "på siden vår" is a page.
  word(String.raw`(?<!(?:(?:sekund|minut|tim|dag|uge|uke|veck|[øo]jeblik|[øo]yeblikk|[öo]gonblick|stund|tid|l[æeä]nge)\p{L}*|p[åa]|ved|denne|til|se)\s)(?:sedan|siden)(?=\s+[\p{L}\d])(?!\s+a[fv](?!\p{L}))|(?:alkaen|alusta|l[äa]htien)|(?:beri|itibaren(?!\s+(?:\p{L}+\s+){0,3}?(?:ekstre|hesap\s+[öo]zet|g[öo]r[üu]n|kullan|ge[çc]erli|yans)\p{L}*)|bu\s+yana)|(?:с|со|з|із|від|от)\s+(?:начала|початку|началото|\d{1,2}(?:\.\d+|\s+\p{L}+)|последн(?:ей|его)|прошл(?:ой|ого)|останн(?:ьої|ього)|минул(?:ої|ого)|понедельника|вторника|среды|четверга|пятницы|субботы|воскресенья|понеділка|вівторка|середи|п['’ʼ]ятниці|суботи|неділі|нового\s+(?:года|року))|από\s+(?:τη[ν]?\s+(?:αρχή|Δευτέρα|Τρίτη|Τετάρτη|Πέμπτη|Παρασκευή|Κυριακή|τελευταία|προηγούμενη)|το\s+(?:Σάββατο|τελευταίο)|τον\s+(?:τελευταίο|προηγούμενο)|τις\s+\d{1,2}|\d{1,2}[/.])|(?:din|de\s+la)\s+(?:[îi]nceputul|\d{1,2}\s+\p{L}+|ultim\p{L}+|salari\p{L}+)|de\s+(?:luni|mar[țţt]i|miercuri|joi|vineri|s[âa]mb[ăa]t[ăa]|duminic[ăa]|ieri)|óta|(?:\d{1,2}\.?|\p{L}+(?:u[áa]r|cius|rilis|jus|nius|lius|ztus|ber|j[ée]n|je|eje|dete))\s+ota`),
  word(String.raw`sejak|k[ểe]\s+t[ừu]|t[ừu]\s+(?:[đd][ầa]u|ng[àa]y)|tangu|mula\s+(?:noong|sa\s+(?:araw\s+ng\s+(?:sahod|su?weldo)|huling\s+(?:sahod|su?weldo|araw|linggo|buwan|taon|cut-?\s?off|payday|bill|statement)|(?:ika-?\s?)?\d{1,2}(?=\s+(?:ng\s|hanggang)|\/\d)|simula|umpisa|unang|nakaraang|enero|pebrero|marso|abril|mayo|hunyo|hulyo|agosto|setyembre|oktubre|nobyembre|disyembre))`),
  // "منذ دقيقة", "منذ قليل" is when it happened, "截至今日可用额度" what is left, and "9時から17時まで" when somebody answers the telephone.
  String.raw`(?<!\p{L})(?:منذ(?!\s+(?:قليل|لحظ\p{L}*|وقت\s+قصير|برهة|(?:[\d٠-٩]+\s+)?(?:دقيق|دقائق|ثوان|ثاني|ساع)\p{L}*))|خلال\s+الفترة|من\s+[\d٠-٩]{1,2}[^\n.]{0,14}?\s+(?:إلى|الى|حتى)\s+[\d٠-٩])|מאז|מתחילת|अब\s+तक|تاکنون|از\s+(?:ابتدای|اول)|ตั้งแต่|自[^。\n]{1,12}(?:起|以来|以來)|(?<!截)至今|截至(?![^，。,；;\n]{0,14}(?:可用|剩余|剩餘|余额|餘額|额度|額度))|迄今|以降|現在まで|(?<![時分]|\d:\d{2})から[^。\n]{0,12}まで|(?<![시분]|\d:\d{2})부터`,
);
export const countsOverATime = (told: string): boolean => OVER_A_TIME.test(told);
/** "Total purchases at Harbour Gym ¤", "مجموع مشترياتك من … ¤", "Your October recap: you spent ¤ at …": the sentence is headed as a sum of payments. The total of one purchase is written without the many. */
const HEADED_AS_A_SUM = any(
  String.raw`^\P{L}*(?:your\s+)?total\s+(?:card\s+|monthly\s+|weekly\s+)?(?:purchases|spend(?:ing|s)?|expenses)(?!\p{L})`,
  String.raw`^\P{L}*(?:your\s+)?(?:\p{L}+\s+){0,2}(?:recap|in\s+review|spending\s+(?:summary|report|insights?|overview))\s*[:–—-]`,
  String.raw`^\P{L}*(?:و)?(?:مجموع|[إا]جمالي)\s+(?:مشتريات(?:ك|كم)|مصروفات(?:ك|كم)|مصاريف(?:ك|كم)|[إا]نفاق(?:ك|كم)|ما\s+(?:[أا]نفقت|صرفت|دفعت))`,
);
export const headedAsASum = (told: string): boolean => HEADED_AS_A_SUM.test(told);
/** "You've put aside ¤ this week": what came in or was put aside, counted. Only a week, a month or a year beside it tells the two apart. */
export const youCounted = (told: string): boolean => /(?<!\p{L})you(?:['’]ve|\s+have)?\s+(?:paid\s+in|saved|earned|invested|put\s+(?:away|aside)|made|received)\s+¤(?!\s+from(?!\p{L}))/iu.test(told);

/** "You hit your goal of ¤", "حققت هدفك البالغ ¤", "Has logrado tu meta de ¤". */
const GOAL_REACHED = any(
  word(String.raw`(?:reach(?:ed)?|hit|achieved?|met|completed?)\s+(?:(?:your|the|a|its|our)\s+)?(?:¤\s+(?:\p{L}+\s+){0,4}?(?:goal|target|milestone)s?|(?:\p{L}+\s+){0,4}?(?:goal|target|milestone)s?(?:\s+(?:of|for|to\s+save))?[\s:]+¤|¤\s+in\s+your\s+(?:\p{L}+\s+){1,4}?(?:pot|space|vault|goal|jar|savings?))`),
  word(String.raw`(?:goal|target|pot|space|vault|jar|savings)\s+(?:has\s+|have\s+|just\s+|is\s+)?(?:now\s+)?(?:reached|hit|passed|complete[d]?)[\s:]+¤`),
  word(String.raw`(?:sparziel|ziel)\p{L}*\s+(?:von\s+)?¤\s+(?:\p{L}+\s+){0,2}?erreicht|¤\s+(?:\p{L}+\s+){0,3}?(?:sparziel|ziel)\p{L}*\s+(?:\p{L}+\s+){0,2}?erreicht|(?:atteint|atteignez)\s+(?:\p{L}+['’\s]\s?){0,2}(?:objectif|but)\s?(?:\p{L}+['’]?\s?){0,3}¤|(?:alcanzado|alcanzaste|logrado|lograste|cumplido)\s+(?:\p{L}+\s+){0,2}(?:objetivo|meta)\s+(?:\p{L}+\s+){0,3}¤`),
  word(String.raw`(?:atingiu|alcan[çc]ou|bateu|atingiste|alcan[çc]aste)\s+(?:\p{L}+\s+){0,2}(?:objetivo|meta)\s+(?:\p{L}+\s+){0,3}¤|(?:raggiunto|completato)\s+(?:\p{L}+\s+){0,2}(?:obiettivo|traguardo)\s+(?:\p{L}+\s+){0,3}¤|(?:spaar)?doel\s+(?:van\s+)?¤\s+(?:\p{L}+\s+){0,2}?(?:bereikt|gehaald)|cel\p{L}*\s+(?:oszcz[ęe]dno[śs]ciow\p{L}*\s+)?¤\s+(?:\p{L}+\s+){0,2}?osi[ąa]gni[ęe]t\p{L}*|osi[ąa]gn\p{L}+\s+(?:\p{L}+\s+){0,2}?cel\p{L}*\s+(?:\p{L}+\s+){0,2}?¤`),
  word(String.raw`(?:n[åa]tt|n[åa]dd|n[åa]et|n[åa]dde)\s+(?:\p{L}+\s+){0,2}?(?:spar(?:e)?m[åa]l\p{L}*|opsparingsm[åa]l\p{L}*|m[åa]l\p{L}*)\s+(?:p[åa]\s+)?¤|s[äa][äa]st[öo]tavoit\p{L}*\s+(?:\p{L}+\s+)?¤|¤\s+(?:\p{L}+\s+){0,2}?(?:hedef|h[əe]d[əe]f)\p{L}*\s+ula[şs]t\p{L}*|(?:достигли|досягли)\s+(?:\p{L}+\s+){0,2}?(?:цел|ціл|мет)\p{L}*\s+(?:\p{L}+\s+){0,2}?¤`),
  word(String.raw`(?:mencapai|capai)\s+(?:target|sasaran|matlamat)\s+(?:\p{L}+\s+){0,3}?¤|[đd][ạa]t\s+(?:[đd][ưu][ợo]c\s+)?m[ụu]c\s+ti[êe]u\s+(?:\p{L}+\s+){0,3}?¤`),
  String.raw`(?<!\p{L})(?:وصلت|بلغت|حققت|حقّقت|أكملت)\s+(?:إلى\s+|الى\s+)?(?:هدف|هدفك)\s?(?:\p{L}+\s+){0,2}?(?:(?:البالغ|بقيمة|بمبلغ|وهو)\s+)?¤|(?:הגעת|השגת)\s+ל?(?:יעד|מטרת)\s+(?:\p{L}+\s+){0,2}?¤|目標\s?(?:金額|額)?\s?(?:の)?¤\s?(?:を|に)?\s?(?:達成|到達)|(?:达成|達成|完成)\s?(?:了)?(?:\p{L}{0,4})?(?:储蓄|儲蓄)?(?:目标|目標)\s?¤|¤\s?(?:의\s?)?(?:저축\s?)?목표(?:를|을)?\s?달성`,
);
export const reachedAGoal = (told: string): boolean => GOAL_REACHED.test(told);

/** "The rent of ¤ has to be paid by …", "Le loyer de ¤ doit être réglé pour le …", "حان وقت دفع الإيجار ¤". */
const MUST_BE_PAID = any(
  word(String.raw`(?:must|has\s+to|have\s+to|needs?\s+to|should)\s+be\s+(?:paid|settled|cleared)|(?:doit|doivent)\s+[êe]tre\s+(?:pay[ée]e?s?|r[ée]gl[ée]e?s?)|[àa]\s+(?:payer|r[ée]gler)\s+(?:avant|au\s+plus\s+tard)|(?:deve|devono)\s+essere\s+(?:pagat|saldat)[oaie]|va(?:nno)?\s+(?:pagat|saldat)[oaie]\s+entro|da\s+pagare\s+entro`),
  word(String.raw`(?:muss|m[üu]ssen)(?!\p{L})[^.!?\n]{0,60}(?:bezahlt|beglichen|gezahlt|[üu]berwiesen)\s+(?:werden|sein)|(?:moet|moeten|dient)(?!\p{L})[^.!?\n]{0,60}(?:betaald|voldaan)(?:\s+(?:te\s+)?(?:zijn|worden))?|(?:debe|deber[áa]|deben)\s+(?:ser\s+)?(?:pagad[oa]s?|pagarse|abonarse)|tiene\s+que\s+pagarse|deve(?:m|r[áa])?\s+ser\s+pag[oa]s?|(?:tem|precisa)\s+(?:que|de)\s+ser\s+pag[oa]`),
  word(String.raw`(?:musi|musz[ąa]|powin\p{L}+)\s+(?:by[ćc]|zosta[ćc])\s+(?:op[łl]acon|zap[łl]acon)\p{L}*|(?:m[åa]ste|ska|skall|b[öo]r|skal|m[åa])\s+(?:v[æa]re\s+)?(?:betal(?:as|es|t))|(?:on|tulee)\s+maksettava|mus[íi]\s+b[ýy][ťt]\s+(?:za|u)?(?:placen|platen|hrazen)\p{L}*|(?:kell|sz[üu]ks[ée]ges)\s+(?:be|ki)?fizetni|(?:be|ki)?fizetend[őo]|trebuie\s+(?:s[ăa]\s+fie\s+)?(?:pl[ăa]tit|achitat)[ăae]?`),
  word(String.raw`(?:долж\p{L}+|необходимо|нужно|следует)\s+(?:быть\s+)?(?:оплат\p{L}+|оплачен\p{L}*|погасить)|(?:потрібно|необхідно|треба|має\s+бути)\s+(?:оплат\p{L}+|сплат\p{L}+|сплачен\p{L}*|погасити)|трябва\s+да\s+(?:бъде\s+)?плат\p{L}+|(?:mora|treba)\s+(?:biti\s+)?(?:pla[ćc]en\p{L}*|platiti)|[öo]denme(?:lidir|si\s+gerek\p{L}*)|[öo]d[əe]nilm[əe]lidir|πρέπει\s+να\s+(?:πληρωθεί|εξοφληθεί|πληρώσετε)`),
  word(String.raw`(?:harus|perlu|wajib|mesti)\s+(?:dibayar|dilunasi|dijelaskan)|ph[ảa]i\s+(?:[đd][ưu][ợo]c\s+)?thanh\s+to[áa]n|c[ầa]n\s+thanh\s+to[áa]n|dapat\s+(?:nang\s+)?bayaran|(?:lazima|inapaswa)\s+(?:ku)?lipwe?`),
  String.raw`(?<!\p{L})(?:يجب|يتوجب|ينبغي)\s+(?:عليك\s+)?(?:سداد|دفع|تسديد)|(?<!\p{L})(?:حان|اقترب|يحين)\s+(?:موعد|وقت|تاريخ)\s+(?:سداد|دفع|استحقاق)|(?:יש|נדרש)\s+לשלם|باید\s+(?:پرداخت|تسویه)|भुगतान\s+(?:करना|किया\s+जाना)\s+(?:होगा|है|चाहिए|आवश्यक)|পরিশোধ\s+করতে\s+হবে|ต้อง(?:ชำระ|จ่าย)|(?:お?支払い?|支払)(?:う)?(?:が)?必要|(?:납부|결제|지불)(?:해야|하셔야)|(?:需要?|必须|必須|应|應)(?:于[^¤。]{0,16}前)?(?:支付|缴纳|繳納|付款|还款|還款)`,
);
/** A bill, and what it is when it can be looked at. */
const BILL = String.raw`(?:bills?|invoices?|\p{L}*faktur\p{L}*|\p{L}*r[äa]kning\p{L}*|\p{L}*regning\p{L}*|\p{L}*fact(?:uur|uren)|\p{L}*rekening(?:overzicht)?|\p{L}*rechnung(?:en)?|factures?|facturas?|factur[ăa]|fattur[ae]|bollett[ae]|faturas?|fatura(?:n[ıi]z|n)?|\p{L}*lasku\p{L}*|rachunek|vy[úu][čc]tov[áa]n[íi]|sz[áa]ml[áa]\p{L}*|ra[čc]un|рахунок|сч[её]т|квитанци[яї]|сметка(?:та)?|фактура(?:та)?|τιμολόγιο|λογαριασμός|tagihan|invois|(?:e-)?bil|h[óo]a\s+[đd][ơo]n)`;
const TO_BE_SEEN = String.raw`(?:ready|available(?!\s+(?:bal|limit|credit|funds))|klar[ta]?|klare|valmis|valmiina|klaar|beschikbaar|fertig|bereit|verf[üu]gbar|pr[êe]te?|disponible|list[oa]|pront[oa]|dispon[íi]vel|disponibile|gotow[aey]|dost[ęe]pn[aey]|p[řr]ipraven[aoáé]?|elk[ée]sz[üu]lt|disponibil[ăa]?|gata|spremn?[ao]?|spreman|dostup[ae]?n[ao]?|готов[аоы]?|наличн[ао]|έτοιμ\p{L}+|διαθέσιμ\p{L}+|tilb[úu]in\p{L}*|haz[ıi]r|siap|tersedia|sedia|terbit|s[ẵa]n\s+s[àa]ng)`;
/**
 * "Din faktura för oktober är klar: ¤", "Your October bill of ¤ is ready", "Je rekening van oktober staat klaar": a bill that can be looked at,
 * and nobody paid it. "Betalningen av fakturan är klar" was paid.
 */
const NO_PAYING = String.raw`(?!\p{L}*(?:betal|paid|payment|zahl|pai?ement|pag[aoáó]|p[łl]atno|op[łl]ac|zap[łl]ac|maks[ue]|plat[beaăií]|pla[ćcčt]|оплат|плат[её]ж|плат[іи]|плащан|πληρω|[öo]de[mn]|bayar|thanh|fizet)\p{L}*)`;
const BILL_IS_READY = new RegExp(String.raw`^\P{L}*(?:${NO_PAYING}\p{L}[\p{L}'’]*\s+){0,2}${BILL}(?:\s+(?:${NO_PAYING}\p{L}+|\d{1,4}|¤)){0,5}(?:\s+(?:is|are|är|er|on|ist|sind|staat|staan|est|sont|est[áa]n?|[èe]['’]?|sono|jest|s[ąa]|je|su|este|sunt|е|са|είναι|sudah|telah|[đd][ãa]))?(?:\s+(?:now|nu|jetzt|maintenant|ya|gi[àa]|j[áa]|ju[żz]|ve[ćc]|už|nyt|n[åa]|вже|уже|тепер|πλέον))?\s+${TO_BE_SEEN}(?!\p{L})`, 'iu');
export const mustBePaid = (told: string): boolean => MUST_BE_PAID.test(told) || BILL_IS_READY.test(told);

/** "Purchase of ¤ at TARGET exceeds your credit limit", "… supera tu límite de crédito", "… übersteigt Ihr Kartenlimit": why the bank did not let it through. "Exceeds the ¤ you set" is the alert the reader asked for. */
const OVER_THE_LIMIT = any(
  word(String.raw`(?:exceed(?:s|ed|ing)?|(?:is|was|goes|went|would\s+(?:go|be|take\s+you))\s+(?:over|above))\s+(?:your|the|its)\s+(?:(?:remaining|current|approved|total)\s+)?(?:(?:credit|daily|card|cash|overdraft)\s+(?:(?:card|spending|purchase|withdrawal|transaction|atm|cash|transfer)\s+)*(?:limit|line)|available\s+(?:credit|balance|funds|limit))(?!\s*(?:alert|\(?¤|of\s+¤|you\s+set))`),
  word(String.raw`(?:excede|supera|sobrepasa|rebasa|excedi[óo]|super[óo]|sobrepas[óo]|rebas[óo])\s+(?:(?:el|la|tu|su)\s+)+(?:l[íi]mite|cupo|saldo|cr[ée]dito)(?!\s*(?:de\s+)?¤)|(?:excede|ultrapassa|supera|excedeu|ultrapassou|superou)\s+(?:o\s+)?(?:(?:seu|teu)\s+)?(?:limite|saldo)(?!\s*(?:de\s+)?¤)|d[ée]passe\s+(?:votre|ton|le|la)\s+(?:plafond|limite|solde|d[ée]couvert)(?!\s*(?:de\s+)?¤)`),
  word(String.raw`(?:[üu]bersteigt|[üu]berschreitet|[üu]berschritt)\s+(?:(?:ihr|dein|das|den|ihren|deinen)\s+)\p{L}*(?:limit|rahmen|guthaben)|(?:supera|eccede|oltrepassa|superato)\s+(?:il\s+)?(?:(?:tuo|suo)\s+)?(?:limite|plafond|saldo|fido|massimale)(?!\s*(?:di\s+)?¤)|(?:overschrijdt|overschreed)\s+(?:je|uw|de)\s+(?:\p{L}*limiet|saldo|bestedingsruimte)`),
  word(String.raw`przekracza\s+(?:(?:tw[óo]j|dzienny|dost[ęe]pny|pa[ńn]stwa)\s+)*(?:limit|saldo|[śs]rodki)|(?:[öo]verskrider|[öo]verstiger)\s+(?:(?:din|ditt|dit|kortets)\s+)?\p{L}*(?:gr[äa]ns|grense|gr[æa]nse|limit|kredit|saldo)\p{L}*|ylitt[äa][äa]\s+(?:\p{L}+\s+)?\p{L}*(?:raja|limiit|saldo)\p{L}*|(?:p[řr]esahuje|p[řr]ekra[čc]uje|prekra[čc]uje)\s+(?:(?:v[áa][šs]|tv[ůo]j|denn[íi]|va[šs]i)\s+)*(?:limit|z[ůu]stat\p{L}+)`),
  word(String.raw`dep[ăa][șs]e[șs]te\s+(?:limita|plafonul|soldul)|meghaladja\s+(?:a\s+|az\s+)?(?:\p{L}+\s+)?(?:limit|keret|egyenleg)\p{L}*|превышает\s+(?:\p{L}+\s+){0,2}(?:лимит|остаток|баланс)|перевищує\s+(?:\p{L}+\s+){0,2}(?:ліміт|залишок)|надвишава\s+(?:\p{L}+\s+)?лимит\p{L}*|prema[šs]uje\s+(?:\p{L}+\s+)?(?:limit|stanje)|υπερβαίνει\s+(?:το|τον)\s+(?:\p{L}+\s+)?(?:όριο|υπόλοιπο)`),
  word(String.raw`(?:limit|bakiye)\p{L}*\s+a[şs](?:[ıi]yor|maktad[ıi]r|t[ıi])|melebihi\s+(?:batas|limit|had|saldo|baki)|v[ưu][ợo]t\s+(?:qu[áa]\s+)?h[ạa]n\s+m[ứu]c`),
  String.raw`(?:[يت]تجاوز|تجاوزت?|تخط[ىت])\s+(?:(?:ال)?حد(?:ك)?|(?:ال)?رصيد(?:ك)?|سقف)(?!\p{L}|\s*¤)|חורג\p{L}*\s+מ(?:ה)?(?:מסגרת|יתרה|תקרה)|เกิน(?:วงเงิน|ยอดเงิน)|超(?:出|过|過)(?:了)?(?:您的)?(?:信用|可用|每日|单日|單日)?(?:额度|額度|限额|限額|余额|餘額)|(?:可能額|限度額)を超え|한도(?:를)?\s?초과|सीमा\s+से\s+अधिक`,
);
export const goesOverTheLimit = (told: string): boolean => OVER_THE_LIMIT.test(told);

/** "£3 back on your next order over £15", "3 € offerts dès 15 € de courses", "عند شرائك القادم": what may be had, told with the terms of it. */
const TERMS = any(
  word(String.raw`on\s+(?:(?:your|the)\s+)?(?:first|next|every|each|any)\s+(?:¤\s+)?(?:\p{L}+\s+){0,2}?(?:purchases?|orders?|spend|shop(?:ping)?|transactions?|bookings?|rides?|trips?|bills?|recharges?|payments?|top-?ups?)|for\s+(?:all\s+)?new\s+(?:customers?|users?|members?)|(?:activate|claim|redeem|scratch|opt\s+in)\s+(?:it\s+)?now|scratch\s+(?:the\s+card|to\s+(?:reveal|win|see))|(?:t\s?&\s?cs?|terms(?:\s+(?:and|&)\s+conditions)?)\s+apply|ready\s+to\s+(?:use|spend|redeem)|(?:recharge|renew|top\s?-?up|subscribe|upgrade)\s+now\s+(?:with|for|at|@)\s+¤`),
  word(String.raw`¤\s+(?:and|or|&)\s+(?:above|more|over|higher|up)|¤\s+(?:o|ou|et)\s+(?:m[áa]s|mais|plus|superior(?:es)?)|¤\s+(?:oder|of|eller|lub|или|або|veya|és)\s+(?:mehr|meer|mer|mere|wi[ęe]cej|более|більше|[üu]zeri|t[öo]bb)|¤\s+(?:o\s+)?(?:pi[ùu]|superiori)|¤\s+ve\s+[üu]zeri`),
  word(String.raw`d[èe]s\s+¤|pour\s+tout\s+achat|sur\s+(?:votre|ton)\s+prochain\p{L}*|sur\s+chaque|[àa]\s+(?:utiliser|valoir)|auf\s+(?:deinen|ihren|den)\s+(?:n[äa]chsten|ersten)|ab\s+¤|einl[öo]sbar|op\s+(?:je|uw)\s+(?:volgende|eerste)|vanaf\s+¤|te\s+gebruiken`),
  word(String.raw`en\s+(?:tu|su)\s+(?:pr[óo]xim|primer)[oa]?|a\s+partir\s+de\s+¤|(?:por|en)\s+compras\s+(?:desde|superiores|mayores|de\s+m[áa]s)|para\s+(?:usar|gastar)|n[oa]\s+(?:sua|seu|tua|teu)\s+(?:pr[óo]xim|primeir)[oa]|(?:sul|sulla|al)\s+(?:(?:tuo|tua)\s+)?prossim[oa]|a\s+partire\s+da\s+¤|da\s+(?:usare|spendere)`),
  word(String.raw`(?:na|przy)\s+(?:nast[ęe]pn|kolejn|pierwsz)\p{L}+|przy\s+zakupach\s+(?:za|od|powy[żz]ej)\s+¤|do\s+wykorzystania|(?:p[åa]|vid)\s+(?:n[äa]sta|ditt\s+n[äa]sta|neste|din\s+neste|n[æa]ste|dit\s+n[æa]ste)|seuraav\p{L}+\s+osto\p{L}*|(?:p[řr]i|na)\s+(?:dal[šs][íi]m|pr[ůu]vním|[ďd]al[šs]om)|k[öo]vetkez[őo]\s+v[áa]s[áa]rl\p{L}*|la\s+(?:urm[ăa]toarea|prima)\s+(?:comand|cump[ăa]r|achizi)\p{L}*|(?:на|при)\s+(?:следующ|наступн|перв|перш|следващ)\p{L}+\s+(?:покуп|заказ|замовл)\p{L}*|(?:bir\s+sonraki|ilk)\s+(?:al[ıi][şs]veri[şs]|harcama|sipari[şs])\p{L}*|(?:pembelian|transaksi|belanja|belian)\s+(?:berikutnya|pertama|seterusnya)|(?:[đd][ơo]n|giao\s+d[ịi]ch)\s+(?:h[àa]ng\s+)?(?:ti[ếe]p\s+theo|[đd][ầa]u\s+ti[êe]n)`),
  String.raw`(?:مشتريات\p{L}*|عملي\p{L}+|طلب\p{L}*|دفع\p{L}*)\s+(?:(?:ال)?(?:قادم|تالي|أولى|اولى|مقبل)\p{L}*)|جاهز\p{L}*\s+للاستخدام|عند\s+(?:[إا]نفاق\p{L}*|شرائك|الشراء)|¤\s+(?:ف[أا]كثر|[أا]و\s+[أا]كثر|وما\s+فوق|فما\s+فوق)|תשלום\s+הבא|הרכישה\s+הבאה|अगली\s+(?:खरीद|शॉपिंग)|次回(?:の)?(?:お買い物|ご?利用)|下次(?:消费|消費|购物|購物)|다음\s?(?:구매|주문)`,
);
/** "$ 2.400 de vuelta en Librería del Puerto los jueves": an offer of certain days. The days of the week are written small there, and a shop's name is not. */
const ON_DAYS = /(?<!\p{L})(?:(?:[Ee]very\s+(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day|[Oo]n\s+(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)days)|(?:todos\s+)?los\s+(?:lunes|martes|mi[ée]rcoles|jueves|viernes|s[áa]bados|domingos)|(?:toda|todas\s+as|às)\s+(?:segundas?|ter[çc]as?|quartas?|quintas?|sextas?)|(?:tous|chaque)\s+(?:les\s+)?(?:lundis?|mardis?|mercredis?|jeudis?|vendredis?|samedis?|dimanches?)|jeden\s+(?:Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag)|ogni\s+(?:luned[ìi]|marted[ìi]|mercoled[ìi]|gioved[ìi]|venerd[ìi]|sabato|domenica)|elke\s+(?:maandag|dinsdag|woensdag|donderdag|vrijdag|zaterdag|zondag))(?!\p{L})/u;
/** "Telia Sverige AB −649,00 kr": the short form behind a company's name, and not German for "from". */
const SWEDISH_COMPANY = /(?<=\p{L}\s)AB(?=\s+¤)/gu;
/** "Standing order: ¤ paid to NORTH GYM, every Monday": a payment that comes back each week. */
const COMES_BACK = /(?<!\p{L})(?:standing\s+orders?|(?:paid|sent|transferred)\s+(?:¤\s+)?to|(?:payment|transfer)\s+(?:of\s+)?¤\s+to|dauerauftr[äa]ge?|virement\s+permanent|orden\s+permanente|ordine\s+permanente)(?!\p{L})/iu;
export const tellsTerms = (told: string): boolean => TERMS.test(told.replace(SWEDISH_COMPANY, '')) || (ON_DAYS.test(told) && !COMES_BACK.test(told));

/**
 * "Use code 424679 to get 10% off your next order.", "Mit dem Code NORD10 erhalten Sie 10 % Rabatt": behind a payment that was told, a shop's
 * code, which opens nothing. "Use code 424679 to complete your purchase and earn 5% cashback" gives a real one.
 */
const A_CODE = String.raw`\s*:?\s*["'“”‘’«]?[\p{L}\d]{3,15}["'“”‘’»]?(?![\p{L}\d])`;
const SHOPS_CODE = new RegExp([
  String.raw`(?<!\p{L})(?:use|enter|apply|quote|add|with|using)\s+(?:(?:the|our|your|this|promo(?:tion(?:al)?)?|discount|coupon|voucher|offer|gift)\s+)*(?:(?:code|coupon|voucher)${A_CODE}|\d{4,8}(?!\d))[^.!?\n]{0,60}?(?:\d\s?%|(?<!\p{L})(?:off|discount|cash\s?back|free|save)(?!\p{L}))[^.!?\n]*`,
  String.raw`(?:\d\s?%|(?<!\p{L})(?:off|discount|free|save)(?!\p{L}))[^.!?\n]{0,60}?(?<!\p{L})(?:with|using|use|enter|apply)\s+(?:(?:the|our|your|promo|discount|coupon|voucher)\s+)*code${A_CODE}`,
  String.raw`(?<!\p{L})(?:us[ae]|utili[zc][ae]|utilize|ingres[ae]|introdu(?:ce|zca)|insira|aplic[ae]|aplique|canje[ae]|con|com)\s+(?:(?:el|tu|su|o|seu)\s+)?(?:c[óo]digo|cup[óo]n|cupom|cup[ãa]o)${A_CODE}[^.!?\n]{0,60}?(?:\d\s?%|(?<!\p{L})(?:descuento|desconto|gratis|gr[áa]tis|ahorra))[^.!?\n]*`,
  String.raw`(?<!\p{L})(?:utilisez|saisissez|entrez|appliquez|avec|via)\s+(?:(?:le|votre)\s+)?code(?:\s+promo)?${A_CODE}[^.!?\n]{0,60}?(?:\d\s?%|(?<!\p{L})(?:r[ée]duction|remise|offert|gratuit))[^.!?\n]*`,
  String.raw`(?<!\p{L})(?:nutze(?:n\s+sie)?|verwende(?:n\s+sie)?|mit|gebruik|met)\s+(?:(?:dem|den|unserem|de)\s+)?\p{L}*code${A_CODE}[^.!?\n]{0,60}?(?:\d\s?%|(?<!\p{L})(?:rabatt|gratis|sparen|g[üu]nstiger|korting))[^.!?\n]*`,
  String.raw`(?<!\p{L})(?:usa|utilizza|inserisci|applica|con)\s+(?:il\s+)?(?:codice|coupon)${A_CODE}[^.!?\n]{0,60}?(?:\d\s?%|(?<!\p{L})(?:sconto|gratis))[^.!?\n]*`,
  String.raw`(?<![\p{L}\d])[\p{L}\d]{3,15}\s+kod(?:u|unu|uyla)(?!\p{L})[^.!?\n]{0,60}?(?:%\s?\d|\d\s?%|indirim|bedava)[^.!?\n]*`,
  String.raw`(?:استخدم|استعمل|[أا]دخل|مع)\s+(?:ال)?(?:كود|رمز|كوبون|قسيمة)(?:\s+(?:ال)?خصم)?${A_CODE}[^.!?؟\n]{0,60}?(?:\d\s?[%٪]|[%٪]\s?\d|خصم|مجان|استرداد\s+نقدي)[^.!?؟\n]*`,
].join('|'), 'iu');
const OPENS_SOMETHING = /complet|confirm|proceed|authori[sz]|approv|verif|log\s?in|sign\s?in|finish|process|aprob|aprov|autori[zs]|valid[ae]|best[äa]tig|freigeb|bevestig|onay|do[ğg]rula|ت[أا]كيد|تفعيل|تحقق|[إا]تمام/iu;
/** Where such a sentence stands, or null. */
export const shopsCode = (source: string): { start: number; end: number } | null => {
  const found = SHOPS_CODE.exec(source);
  return found && !OPENS_SOMETHING.test(found[0]) ? { start: found.index, end: found.index + found[0].length } : null;
};

/** "3 € de vuelta en Librería del Puerto con tu tarjeta", "12 zł zwrotu za zakupy w Księgarni Portowej": behind money that comes back, and with no word that it came, the terms of an offer. */
const TO_BE_HAD = any(
  word(String.raw`with\s+(?:your|the)\s+(?:\p{L}+\s+){0,2}?card|(?:for|on)\s+(?:your\s+)?purchases|con\s+(?:tu|su)\s+tarjeta|(?:por|en)\s+(?:tus\s+)?compras|com\s+(?:o\s+)?(?:seu|teu)\s+cart[ãa]o|(?:em|nas)\s+compras|avec\s+(?:votre|ta)\s+carte|(?:sur|pour)\s+(?:vos|tes)\s+achats|mit\s+(?:deiner|ihrer)\s+(?:\p{L}+\s+)?karte|(?:bei|f[üu]r)\s+eink[äa]ufen?|con\s+(?:la\s+)?tua\s+carta|sugli\s+acquisti|met\s+(?:je|uw)\s+(?:kaart|pas)|(?:za|przy)\s+zakup(?:y|ach)`),
  word(String.raw`med\s+(?:ditt|dit)\s+kort|kortillasi|(?:se\s+)?sv(?:ou|ojou)\s+kart(?:ou)?|za\s+n[áa]kup(?:y|ov)?|k[áa]rty[áa]ddal|cu\s+cardul\s+t[ăa]u|με\s+την\s+κάρτα|(?:за|при)\s+покупк[иах]{1,2}|(?:своей|вашей|вашою)\s+карт(?:ой|кою)|kart[ıi]n(?:[ıi]z)?la|dengan\s+kartu\s+anda|b[ằa]ng\s+th[ẻe]\s+c[ủu]a\s+b[ạa]n`),
  String.raw`(?<!\p{L})(?:ببطاقتك|على\s+مشترياتك|عند\s+الشراء)(?!\p{L})|בכרטיס\s+שלך`,
);
export const mayBeHad = (told: string): boolean => TO_BE_HAD.test(told);

/** "Spend ¤ more to earn your bonus", "Noch ¤ ausgeben, um …", "متبقي لك ¤ من الإنفاق": what the reader has yet to spend before a reward, though the card is named. */
const LEFT_TO_SPEND = any(
  word(String.raw`¤\s+(?:left|remaining|more|to\s+go)\s+(?:to\s+(?:spend|qualify|earn|reach|unlock|get)|until|before|for\s+(?:your|a|the))|(?:spend|use)\s+(?:just\s+|only\s+|another\s+)?¤\s+(?:more|extra|to\s+(?:get|earn|unlock|qualify|receive))|¤\s+(?:away\s+from|short\s+of)`),
  word(String.raw`noch\s+¤[^.!?\n]{0,60}aus(?:zu)?geben|(?:es\s+)?fehlen\s+(?:dir|ihnen|nur|noch)\s+(?:(?:noch|nur)\s+)*¤|nog\s+¤[^.!?\n]{0,60}(?:uit\s+te\s+geven|te\s+besteden|besteden|uitgeven)|besteed\s+(?:nog\s+)?¤`),
  word(String.raw`(?:il\s+(?:vous|te)\s+reste|encore|plus\s+que)\s+¤[^.!?\n]{0,40}[àa]\s+d[ée]penser|d[ée]pense[zr]?\s+(?:encore\s+)?¤|(?:te|le)\s+faltan?\s+(?:s[óo]lo\s+)?¤|gast[ae]\s+(?:otros\s+|mais\s+)?¤|(?:ti|le|vi)\s+manca(?:no)?\s+(?:(?:solo|ancora)\s+)*¤|spendi\s+(?:(?:altri|ancora)\s+)?¤|(?:faltam?|restam?)\s+(?:(?:apenas|s[óo])\s+)?¤`),
  word(String.raw`(?:zosta[łl]o|brakuje)\s+(?:(?:ci|jeszcze|tylko)\s+)*¤|wydaj\s+(?:jeszcze\s+)?¤|¤\s+(?:kvar|igjen|tilbage)\s+(?:att|[åa])\s+(?:handla|spendera|anv[äa]nda|handle|bruke|bruge)|(?:zb[ýy]v[áa]|chyb[íi])\s+(?:(?:v[áa]m|ti|je[šs]t[ěe])\s+)*¤|m[ée]g\s+¤[^.!?\n]{0,30}(?:k[öo]lts|v[áa]s[áa]rolj)\p{L}*|mai\s+(?:ai|r[ăa]m[âa]n)\s+¤\s+de\s+cheltuit`),
  word(String.raw`(?:осталось|нужно|надо)\s+(?:\p{L}+\s+)?потратить(?:\s+\p{L}+)?\s+¤|потратьте\s+(?:ещ[её]\s+)?¤|(?:залишилось|залишилося|лишилось|лишилося)\s+витратити\s+¤|витратьте\s+(?:ще\s+)?¤|(?:απομένουν|λείπουν)\s+¤|¤\s+daha\s+(?:harca|al[ıi][şs]veri[şs]|kullan)\p{L}*|belanja\s+¤\s+lagi|(?:kurang|tinggal)\s+¤\s+lagi|(?:chi\s+ti[êe]u|mua)\s+th[êe]m\s+¤`),
  String.raw`(?<!\p{L})(?:[يم]?تبق[ىي]|باق[ىي])\s+(?:لك|لديك|عليك)\s+¤|(?<!\p{L})[أا]نفق\s+¤|(?:נותרו|נשארו)\s+(?:לך\s+)?¤\s+(?:להוציא|לבזבז)|¤\s+और\s+खर्च\s+कर|あと\s?¤(?:の)?(?:ご?利用|お買い物)|(?:再|还需|還需|只差|还差|還差)(?:消费|消費|刷卡|购物|購物)?\s?(?:满|滿)?¤|¤\s?(?:만\s?)?더\s?(?:쓰|사용|결제|이용)|(?:ใช้จ่าย|ช้อป)(?:เพิ่ม)?(?:อีก)\s?¤`,
);
export const leftToSpend = (told: string): boolean => LEFT_TO_SPEND.test(told);

/** "You Can Earn ¤ Cashback On Your Card", "Sie können ¤ Cashback erhalten", "يمكنك الحصول على ¤": what somebody could have. Printed in capitals, the helping verb passes for a name. */
const COULD_HAVE = any(
  word(String.raw`(?:you|u|customers?|members?)(?:\s+(?:can|could|may|might|will|would|shall)|['’](?:ll|d))\s+(?:(?:now|also|still|even|soon|be\s+able\s+to)\s+){0,2}(?:earn|get|receive|win|have|enjoy|claim|collect|pocket|score|save)\s+(?:(?:up\s+to|an?|another|extra|additional|at\s+least|as\s+much\s+as|over|around|about)\s+){0,2}¤`),
  word(String.raw`(?:pued(?:e|es|en)|podr[íi]as?|podr[áa]s?|pod[ée]s)\s+(?:ganar|obtener|recibir|conseguir|llevarte|tener|acumular|ahorrar)\s+(?:(?:hasta|unos?|otros)\s+)?¤|pode(?:s|r[áa]s?|ria)?\s+(?:ganhar|obter|receber|conseguir|ter|levar|economizar|poupar)\s+(?:at[ée]\s+)?¤|(?:pouvez|peux|pourrez|pourriez|pourras|pourrais)\s+(?:gagner|obtenir|recevoir|b[ée]n[ée]ficier\s+de|cumuler|toucher|[ée]conomiser)\s+(?:jusqu['’]\s?[àa]\s+)?¤`),
  word(String.raw`(?:puoi|pu[òo]|potrai|potresti|potete)\s+(?:guadagnare|ottenere|ricevere|avere|vincere|accumulare|risparmiare)\s+(?:fino\s+a\s+)?¤|(?:po[țt]i|pute[țt]i)\s+(?:c[âa][șs]tiga|primi|ob[țt]ine|economisi|recupera)\s+(?:p[âa]n[ăa]\s+la\s+)?¤|(?:du|ni)\s+kan\s+(?:nu\s+|n[åa]\s+)?(?:f[åa]|tj[äa]na|tjene|vinna|vinne|vinde|spara|spare|opptjene|optjene|motta|modtage)\s+(?:(?:upp|opp|op)\s+(?:till|til)\s+)?¤|voit\s+(?:saada|ansaita|voittaa|ker[äa]t[äa]|s[äa][äa]st[äa][äa])\s+(?:jopa\s+)?¤`),
  word(String.raw`(?:k[öo]nn(?:en|ten)\s+(?:sie|ihr)|(?:sie|ihr)\s+k[öo]nn(?:en|t|ten)|kannst\s+du|du\s+kannst)\s[^.,;!?\n]{0,40}¤[^.,;!?\n]{0,60}(?:erhalten|verdienen|bekommen|sichern|sammeln|gewinnen|sparen)|(?:(?:je|u|jij)\s+(?:kunt|kan)|(?:kunt|kan|kun)\s+(?:je|u))\s[^.,;!?\n]{0,30}¤[^.,;!?\n]{0,60}(?:krijgen|verdienen|ontvangen|winnen|sparen|terugkrijgen)`),
  word(String.raw`mo[żz](?:esz|ecie|na)\s+(?:zyska[ćc]|otrzyma[ćc]|dosta[ćc]|zarobi[ćc]|odebra[ćc]|wygra[ćc]|odzyska[ćc])\s+(?:(?:do|nawet)\s+)?¤|m[ůu][žz]e(?:te|[šs])\s+(?:z[íi]ska[tť]|dosta[tť]|vyhr[áa][tť]|vyd[ěe]lat|obdr[žz]et|u[šs]et[řr]i[tť])\s+(?:a[žz]\s+)?¤|¤[^.,;!?\n]{0,30}(?:kaphat|szerezhet|nyerhet|visszakaphat|megtakar[íi]that)\p{L}*|mo[žz]ete\s+(?:dobiti|zaraditi|osvojiti|ostvariti|u[šs]tedjeti)\s+(?:do\s+)?¤|lahko\s+(?:pridobite|prejmete|zaslu[žz]ite|dobite)\s+(?:do\s+)?¤|(?:μπορείτε|μπορείς)\s+να\s+(?:κερδίσ|λάβ|πάρ|αποκτήσ|εξοικονομήσ)\p{L}+\s+(?:έως\s+)?¤`),
  word(String.raw`(?:сможе|може)(?:те|шь|ш)\s+(?:да\s+)?(?:получ|заработ|верн|выигр|сэконом|накоп|отрима|заробит|поверн|вигра|заощад|спечел|вземе|спест|зарад|добиј|освој)\p{L}*\s+(?:до\s+)?¤|¤[^.,;!?\n]{0,40}?(?<!\p{L})(?:kazan|al|elde\s+ed|edin|topla|qazan|[əe]ld[əe]\s+ed)(?:abilir|ebilir|a\s+bil[əe]r|[əe]\s+bil[əe]r)\p{L}*|(?:v[õo]ite|saate|v[õo]id)\s+(?:teenida|saada|v[õo]ita)\s+(?:kuni\s+)?¤|varat\s+(?:nopeln[īi]t|sa[ņn]emt|ieg[ūu]t|laim[ēe]t)\s+(?:l[īi]dz\s+)?¤|gal(?:ite|i)\s+(?:gauti|u[žz]dirbti|laim[ėe]ti|susigr[ąa][žz]inti)\s+(?:iki\s+)?¤`),
  word(String.raw`(?:bisa|dapat|boleh|berpeluang)\s+(?:mendapat(?:kan)?|memperoleh|meraih|dapat(?:kan)?|menerima|menikmati|menang(?:i)?)\s+(?:\p{L}+\s+){0,2}¤|c[óo]\s+th[ểe]\s+(?:nh[ậa]n|ki[ếe]m|h[ưu][ởo]ng|[đd][ưu][ợo]c|t[íi]ch)\s+(?:\p{L}+\s+){0,4}¤|(?:maaari|p(?:w|u)ede)(?:ng)?\s+(?:kang?|kayong|mong|ninyong)\s+(?:makakuha|kumita|manalo|makatanggap)\s+(?:ng\s+)?¤|(?:unaweza|waweza)\s+(?:kupata|kushinda|kujipatia|kuokoa)\s+(?:\p{L}+\s+){0,2}¤|mund\s+t[ëe]\s+(?:fitoni|merrni|p[ëe]rfitoni)\s+(?:\p{L}+\s+){0,2}¤`),
  String.raw`(?<!\p{L})(?:يمكنك|يمكنكم|ب[إا]مكانك|تستطيع|قد)\s+(?:(?:[أا]ن\s+)?تحصل\s+على|الحصول\s+على|كسب|ربح|الفوز\s+ب|استرداد|استرجاع|توفير)\s*(?:\p{L}+\s+){0,3}¤|(?:אפשר|ניתן|תוכלו?י?)\s+(?:לקבל|להרוויח|לזכות|לחסוך)\s?(?:\p{L}+\s+){0,2}¤|می[\s\u200c]?توانید\s[^.،\n]{0,20}¤|¤[^।.,\n]{0,40}(?:पा|कमा|प्राप्त\s+कर|जीत|बचा)\s+सकते|¤[^।.,\n]{0,40}(?:পেতে|জিততে|আয়\s+করতে)\s+পারেন`,
  String.raw`สามารถ(?:ได้)?รับ[^\n]{0,20}¤|¤[^。、\n]{0,30}(?:受け取れ|もらえ|獲得でき|受け取ることができ)(?:ます|る)|¤[^.,\n]{0,30}(?:받을|받으실|모을)\s?수\s?있|(?:可|可以|能|能够|能夠)(?:获得|獲得|获|獲|赚取|賺取|享受|享|领取|領取|得到|得|赚|賺)(?:最高|高达|高達)?\s?¤|შეგიძლიათ\s+(?:მიიღოთ|მოიგოთ|დააბრუნოთ)\s+¤|կարող\s+եք\s+(?:ստանալ|վաստակել|շահել)\s+¤`,
);
export const couldHave = (told: string): boolean => COULD_HAVE.test(told);

/** "You got 200MB for ¤", "2GB data at ¤ added": a bundle was bought with talk time that was paid before. */
export const soldABundle = (told: string): boolean => /(?<![\p{L}\d])\d+(?:[.,]\d+)?\s?(?:[MGK](?:B|o|io)|SMS(?:es)?|min(?:ute)?s?)\s+(?:(?:data|bundle|internet|of|voice|d['’]internet|de\s+data)\s+){0,2}(?:for|at|@|worth|pour|[àa]|contre|por|per)\s+¤/iu.test(told);
/** "The ¤ you paid at Blue Door Books qualifies for instalments", "شراؤك بمبلغ ¤ قابل للتقسيط": a payment that was told before, and an offer about it. */
export const mayBeSplit = (told: string): boolean => /(?<!\p{L})(?:convert|split|spread)(?:\s+\p{L}+){0,4}\s+¤[^.!?\n]{0,90}?\s(?:in)?to\s+(?:(?:an?|easy|\d{1,2}|low[- ]cost|no[- ]cost|monthly|flexible)\s+){0,3}(?:e\s?mis?|instal\p{L}*)(?!\p{L})|(?<!\p{L})(?:eligible|qualif(?:y|ies)|available)\s+(?:for|to)\s+(?:be\s+)?(?:an?\s+|the\s+|our\s+|your\s+)?(?:\d+\s?%\s+)?(?:\p{L}+\s+){0,3}?(?:emi|instal\p{L}*|split\p{L}*|pay\s+later)(?!\p{L})|(?<!\p{L})(?:مؤهل|قابل)\p{L}*\s+(?:ل|لل|إلى\s+)?(?:ال)?تقسيط|(?<!\p{L})و?(?:حو\u0651?ل(?:ي|وا)?|قس\u0651?ط(?:ي|وا)?|تحويل|تقسيط)\s+(?:ال)?(?:مشتريات|شراء|عملي|مبلغ)\p{L}{0,3}\s+(?:\p{L}+\s+){0,3}?(?:ب\p{L}{3,5}\s+)?¤[^.!؟\n]{0,90}?\s(?:إلى|الى|على)\s+(?:[\d٠-٩]{1,2}\s+)?(?:قسط|[أا]قساط|دفعات)/iu.test(told);
/** "Cheque 000123 of ¤ is with the clearing house": the bank has the paper, and has not paid it yet. */
export const awaitsClearing = (told: string): boolean => /(?<!\p{L})(?:presented|sent|submitted|received)\s+(?:for|in)\s+(?:clearing|collection)(?!\p{L})/iu.test(told);
/** "We have started your refund of ¤", "¤ back in 5 days": it was promised, and nothing has come. */
const NOT_BACK_YET = any(
  word(String.raw`(?:refund|reversal|reimbursement|chargeback)\s+(?:(?:of|for)\s+¤\s+)?(?:has\s+been\s+|was\s+|is\s+)?(?:now\s+)?(?:started|initiated|raised|in\s+progress|under\s+way|on\s+(?:its|the)\s+way|being\s+processed)`),
  word(String.raw`(?:refunded|credited|returned|reversed|reimbursed)\s+(?:(?:to|into)\s+(?:\p{L}+\s+){1,4})?(?:in|within)\s+(?:\d{1,2}|a\s+few|several)(?:\s*(?:-|–|to)\s*\d{1,2})?\s+(?:(?:business|working|bank(?:ing)?)\s+)?(?:days?|hours?|hrs|weeks?)|(?:refunded|credited|returned)\s+(?:soon|shortly)|to\s+be\s+(?:refunded|credited|reimbursed|reversed)`),
  // "Reembolso de ¤ iniciado", "Remboursement de ¤ en cours": the sum in between.
  word(String.raw`(?:reembolso|devoluci[óo]n|devolu[çc][ãa]o|estorno|rimborso|remboursement|(?:r[üu]ck)?erstattung|terugbetaling|restitutie|zwrot)\s+(?:(?:\p{L}{1,8}\s+){0,4}?¤\s+)(?:(?:foi|fue|ha\s+sido|[èe]\s+stat[oa]|a\s+[ée]t[ée]|wurde|is|zosta[łl])\s+)?(?:iniciad[oa]|en\s+(?:curso|proceso|camino|cours)|em\s+(?:andamento|curso|processamento)|in\s+(?:corso|behandeling|bearbeitung)|avviat[oa]|lanc[ée]e?|initi[ée]e?|eingeleitet|gestartet|veranlasst|gestart|onderweg|w\s+(?:toku|drodze)|rozpocz[ęe]ty)`),
  String.raw`(?<!\p{L})(?:تم\s+بدء|بد[أا]نا?|بد[أا]ت|جار[يٍ]?|(?<!تمت?\s)قيد)\s+(?:(?:عملية|معالجة|[إا]جراءات|في)\s+)?(?:ال)?(?:[إا]سترداد|[إا]سترجاع|[إا]رجاع|رد)(?!\p{L})`,
  word(String.raw`rembours[ée]e?s?\s+(?:sous|dans|d['’]ici)\s+\d{1,2}|remboursement\s+(?:en\s+cours|lanc[ée]|initi[ée])|erstattung\s+(?:eingeleitet|gestartet|l[äa]uft|veranlasst)|(?:reembolso|devoluci[óo]n)\s+(?:en\s+(?:curso|proceso|camino)|iniciad[oa])|(?:reembolsad|devuelt)[oa]s?\s+en\s+\d{1,2}|(?:reembolso|estorno|devolu[çc][ãa]o)\s+(?:em\s+(?:andamento|curso|processamento)|iniciad[oa])|rimborso\s+(?:in\s+corso|avviato)|(?:terugbetaling|restitutie)\s+(?:gestart|onderweg|in\s+behandeling)|zwrot\s+(?:w\s+(?:toku|drodze)|rozpocz[ęe]ty)`),
  word(String.raw`[iİ]ade\p{L}*\s+(?:\p{L}+\s+){0,2}?(?:ba[şs]lat[ıi]l(?:d[ıi]|m[ıi][şs]t[ıi]r)|i[şs]leme\s+al[ıi]nd[ıi]|ba[şs]lad[ıi])|возврат\p{L}*\s+(?:\p{L}+\s+){0,2}?(?:начат|запущен|инициирован|оформлен|в\s+обработке)|повернення\s+(?:\p{L}+\s+){0,2}?(?:розпочато|ініційовано)|(?:[åa]terbetalning|refusjon|tilbagebetaling|refundering)\p{L}*\s+(?:\p{L}+\s+){0,2}?(?:p[åa]b[öo]rja[dt]|startet|p[åa]begyndt|initiera[dt])|(?:pengembalian|refund)\s+(?:dana\s+)?(?:\p{L}+\s+){0,2}?(?:sedang\s+)?(?:diproses|dimulai)`),
);
export const notBackYet = (told: string): boolean => NOT_BACK_YET.test(told);
/** "¤ went back to the sender", "¤ zwrócono do nadawcy": somebody has it back, and whose it was the notice does not say. */
const TO_SENDER = new RegExp([
  String.raw`(?<!\p{L})(?:returned|refunded|sent\s+back)\s+to\s+(?:the\s+)?(?:sender|payer|remitter)`,
  // The person's own dative or preposition, never the bare noun: "Expéditeur: …" and "付款人 …" are a field with the name of who paid.
  String.raw`(?<!\p{L})(?:(?:den|zum|an\s+den)\s+absender|[àa]\s+(?:l['’]\s?)?exp[ée]diteur|al\s+(?:remitente|mittente)|ao\s+remetente|till\s+avs[äa]ndaren|til\s+(?:avsenderen|afsenderen)|(?:aan|naar)\s+(?:de\s+)?afzender|odes[íi]lateli|odosielate[ľl]ovi|felad[óo]nak|g[öo]nderene|отправителю|відправнику|(?:cho|về|lại)\s+ng[ưu][ờo]i\s+g[ửu]i|(?:ke|kepada)\s+pengirim)`,
  String.raw`(?<!\p{L})(?:zwr[óo]\p{L}*|odes[łl]\p{L}*)\s[^.\n]{0,24}(?<!\p{L})nadawcy|(?<!\p{L})(?:return|restitui|[îi]napoi)\p{L}*\s[^.\n]{0,24}(?<!\p{L})expeditorului`,
  String.raw`(?:إلى|الى|لل)\s?(?:ال)?مرسل|לשולח`,
].map((one) => `(?:${one})(?!\\p{L})`).concat(String.raw`送金元に\s?(?:返|戻)|보낸\s?(?:분|사람)에게|(?:退|返)[^，。,.\n]{0,12}(?:付款|发送|發送|汇款|匯款)(?:方|人)|คืน[^.\n]{0,24}ผู้ส่ง`).map((one) => `(?:${one})(?!\\s*[:：])`).join('|'), 'iu');
export const backToSender = (told: string): boolean => TO_SENDER.test(told);
