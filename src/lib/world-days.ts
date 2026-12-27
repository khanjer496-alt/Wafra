/**
 * The days a bank prints beside a payment: month and weekday names in every language with capitals, and the shapes a day
 * or a time of day takes. Which day a message means is decided in world-alert-event.ts.
 */
import { foldText } from '@/lib/world-fold';

/** The months as calendars print them, full and short, in every language with capitals; Arabic ones by how they start. */
const MONTHS: readonly string[] = [
  `ean eanair ene enero gen gener gennaio ian ianuarie ionawr jaan jaanuar jan janaayo janar janeiro jannaayo janner jannewaris janoary januar januara januari januarie january janv janvaris janvier led leden ledna mut mutarama oca ocak sausio sausis sij sijecanj sijecnja sty styczen stycznia tammi tammikuu tammikuuta urt urtarrila xan xaneiro yan yanvar yanwar ιαν ιανουαριος ιανουαριου сту студ студзень студзеня січ січень січня янв январ январь января януари јан јанвар јануар јануари қаң қаңтар janvye`,
  `chw chwef chwefror feabh feabhra feb febbraio febr febraayo febreiro febrer febrero febrewaris febroary februar februara februari februarie februaris february fev fevereiro fevr fevral fevrier few fewral gashyantare helmi helmikuu helmikuuta lut lutego luty ots otsaila peb pebrero shk shkurt sub subat uno unor unora vasario vasaris veeb veebr veebruar velj veljaca veljace φεβ φεβρουαριος φεβρουαριου ақп ақпан лют лютага лютии лютого люты феб фебруар фев февр феврал февраль февраля февруари fevriye`,
  `bre brezen brezna kovas kovo maa maalis maaliskuu maaliskuuta maarso maart mac machi mae maerz mar marc marca march marcius marco marec maret mars marso mart marta martie marts martsa martxoa marz marzec marzo maw mawrth mrt ozu ozujak ozujka werurwe μαρ μαρτιος μαρτιου бер березень березня мар март марта нау наурыз сак сакавік сакавіка`,
  `abr abrell abriil abril aib aibrean api apirila apr aprel april aprila aprile aprili aprilie aprilis aprill aprily avr avril balandis balandzio dub duben dubna d’abr d’abril ebr ebrill huhti huhtikuu huhtikuuta kwi kwiecien kwietnia nis nisan prill tra travanj travnja απρ απριλιος απριλιου апр апрел апрель апреля април квіт квітень квітня кра красавік красавіка сәу сәуір`,
  `beal bealtaine geguze geguzes gic gicurasi kve kveten kvetna maaie maayo mag maggio mai maiatza maig maijs maio maj maja majus may mayo mayıs mee mei mey svi svibanj svibnja touko toukokuu toukokuuta μαι μαιος μαιου маи май мам мамыр мая мај трав травень травня`,
  `birzelio birzelis cer cerven cervna cvn cze czerwca czerwiec ekaina giu giugno haz haziran hun hunyo iun iunie iyn iyun jon jona juin jun juna june junho juni junie junij junijs junio junius juny juun juuni kamena kesa kesakuu kesakuuta lip lipanj lipnja meh mehefin meith meitheamh qer qershor xuno ιουν ιουνιος ιουνιου июн июнь июня ијн ијун мау маусым чер черв червень червня чэр чэрвень чэрвеня юни јун јуни`,
  `cervence cervenec cvc gor gorff gorffennaf heina heinakuu heinakuuta hul hulyo iuil iul iulie iyl iyul jol jolay juil juill juillet jul jula julai julho juli julie julij julijs julio juliol julius july juuli korr korrik liepa liepos lip lipca lipiec lug luglio lul luulyo nya nyakanga srp srpanj srpnja tem temmuz uzt uztaila xul xullo ιουλ ιουλιος ιουλιου июл июль июля ијл ијул лип липень липня ліп ліпень ліпеня шіл шілде юли јул јули jiye`,
  `abu abuztua ago agost agosti agosto agu agust agustos agustus aog aogositra aou aout aug august augusta augusti augusts augustus augusztus avg avgust avq avqust awg awgust awst d’ag d’agost elo elokuu elokuuta gush gusht kanama kol kolovoz kolovoza lun lunasa ogo ogos ogosto ogs rugpjucio rugpjutis sie sierpien sierpnia srp srpen srpna αυγ αυγουστος αυγουστου авг август августа ауг аугуст жні жнівень жніуня серп серпень серпня там тамыз`,
  `eyl eylul ira iraila mfomh nze nzeri rugsejis rugsejo ruj rujan rujna seb sebteembar sebtembar sen sentabr sentyabr sep sept septambra septemba septembar september septembra septembre septembrie septembris septiembre septimber set setembre setembro settembre setyembre sht shtator syys syyskuu syyskuuta szep szept szeptember wrz wrzesien wrzesnia zar zari σεπ σεπτεμβριος σεπτεμβριου вер верасень верасня вересень вересня сен сент сентябр сентябрь сентября сентјабр сеп септембар септември қыр қыркүиек septanm`,
  `dfomh d’oct d’octubre eki ekim hyd hydref lis listopad listopada lok loka lokakuu lokakuuta oct october octobre octombrie octubre okt oktabr oktoba oktobar oktober oktobra oktobris oktoobar oktoober oktubre oktyabr ott ottobre out outubro paz pazdziernik pazdziernika rij rijen rijna spalio spalis tet tetor ukw ukwakira urr urria οκτ οκτωβριος οκτωβριου жовт жовтень жовтня кас кастрычнік кастрычніка окт октобар октомври октябр октябрь октября октјабр қаз қазан oktob`,
  `aza azaroa kas kasım lapkricio lapkritis lis listopad listopada listopadu marras marraskuu marraskuuta nen nentor nob nobyembre nof noiembrie noofeembar nov novambra novemba novembar november novembra novembre novembris novembro noviembre novimber noy noyabr samh samhain stu studeni studenoga tach tachwedd ugu ugushyingo νοε νοεμβριος νοεμβριου лист листопад листопада ліс лістапад лістапада нов новембар ное ноември ноя нояб ноябр ноябрь ноября ној нојабр қар қараша novanm`,
  `abe abendua ara aralık dec decembar december decembra decembre decembrie decembris decembro dek dekabr des desambra desemba desember desembre desimber dets detsember dez dezember dezembro dhj dhjetor dic dicembre diciembre dis diseembar disember disyembre gru grudnia grudzien gruodis gruodzio joul joulu joulukuu joulukuuta noll nollaig pro prosinac prosinca prosince prosinec rhag rhagfyr uku ukuboza δεκ δεκεμβριος δεκεμβριου груд грудень грудня дек декабр декабрь декабря декември дец децембар жел желтоқсан сне снежань снежня desanm`,
];
const ARABIC_MONTHS: readonly string[] = ['ينا|كانون الثاني|جانف', 'فبر|شباط|فيفر', 'مارس|اذار', 'ابر|نيسان|افري', 'ماي|ايار', 'يون|حزيران|جوان', 'يول|تموز|جويلي', 'اغس|اب|اوت', 'سبت|ايلول', 'اكت|تشرين الاول', 'نوف|تشرين الثاني', 'ديس|كانون الاول'];
let calendar: Map<string, number[]> | null = null;
/** Which months a word names. "MARJANE", "SEPHORA" and "DECATHLON" only start like one. */
export const monthsNamed = (word: string): number[] => {
  const folded = foldText(word).replace(/[أإآ]/g, 'ا');
  if (/[\u0600-\u06ff]/.test(folded)) return ARABIC_MONTHS.flatMap((names, at) => (names.split('|').some((name) => folded === name || (name.length > 2 && folded.startsWith(name))) ? [at + 1] : []));
  if (!calendar) {
    calendar = new Map();
    for (const [at, names] of MONTHS.entries()) for (const name of foldText(names).split(' ')) calendar.set(name, [...(calendar.get(name) ?? []), at + 1]);
  }
  return calendar.get(folded) ?? [];
};
const DAY_OR_CLOCK = /(?<![\p{L}\d]|\d,)(?:\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}|\d{1,2}[/.-]\d{1,2}|\d{1,2}(?:st|nd|rd|th|\.)?[\s-]?(?:de\s|of\s)?(\p{L}{3,12})\.?(?:[\s,-]{0,2}(?:20)?\d{2}(?![\d:]))?|(\p{L}{3,12})\.?\s{1,2}\d{1,2}(?:st|nd|rd|th)?(?:,?\s20\d{2})?|(?:[01]?\d|2[0-3])[:.h][0-5]\d(?::[0-5]\d)?\s?(?:[ap]\.?m\.?)?(?:\s(?:IST|GST|PKT|WI[BT]|WITA|HKT|SGT|[KJ]ST|C?E[SD]T|CET|[CP][SD]T|[EP]T|UTC|GMT|BST|AST|[EWC]AT|SAST|MSK)(?![\p{L}\d]))?|\d+月\d+日)(?![\p{L}\d])/giu;
/** The days and times of day in a text: "12/10", "12 Oct", "19:22". */
export const daysIn = (text: string): { start: number; end: number }[] => {
  const found: { start: number; end: number }[] = [];
  DAY_OR_CLOCK.lastIndex = 0;
  for (let match = DAY_OR_CLOCK.exec(text); match; match = DAY_OR_CLOCK.exec(text)) {
    const word = match[1] ?? match[2];
    // "MARJANE 12/10": no month. What stands behind the word is looked at again.
    if (word && !monthsNamed(word).length) { DAY_OR_CLOCK.lastIndex = match.index + (match[1] ? match[0].indexOf(word) : word.length); continue; }
    found.push({ start: match.index, end: match.index + match[0].length });
  }
  return found;
};
export const withoutDays = (text: string): string => daysIn(text).reduceRight((rest, { start, end }) => rest.slice(0, start) + rest.slice(end), text);

/** The days of the week, four letters and longer, as calendars print them; folded. */
const WEEKDAYS = new Set(`ahad alah alahady alak alakamisy alar alarobia alats alatsinainy alhamisi anna antradienis aoine arbaco arbc asab asabotsy asteartea asteazkena astelehena axad axsami bazar biyernes carsamba carsenbe cead ceadaoin
cersenbe cetrtek ceturtd ceturtdiena cetvrtak chor chorshanba csutortok ctvrtek cuma cumartesi cume cyumweru czwartek dear deardaoin denschdeg diel dienstag dijous dilluns dimanche dimarts dimecres dinsdag dissabte
diumenge divendres domenica domh domhnaigh domingo donderdag donnerstag donneschdeg duminica dusenbe dush dushanba dydd enjte ertesi esmaspaev feira fimmtudagur fostudagur fredag freed freideg freitag friday
gatandatu gatanu gatatu giovedi gwener haoine hene hetfo huwebes igandea ijumaa isniin isnin jeudi jimco jueves juma jumaat jumamosi jumanne jumapili jumat jumatano jumatatu kabiri kamis kane kedd keskiviikko
ketvirtadienis khamiis khamis khms kolmapaev kuwa larunbata lauantai laugardagur laupaev laurdag linggo llun lordag luain luan lundi lunedi lunes luni luns maanantai maandag mairt mandag manudagur mardi marte martedi
martes marti mawrth mbere meindeg mercher mercoledi mercores mercredi merkure mettwoch midvikudagur miercoles miercuri minggu mittwoch miyerkules moandei monday montag nedela nedele nedelja nedjelja neljapaev nhat
niedz niedziela onsdag osteguna ostirala otrd otrdiena patek payshanba pazar pazartesi penktadienis pensenbe pentek perjantai persembe petak petek piatek piatok piektd piektdiena pirmadienis pirmd pirmdiena pondeli
pondelok ponedeljak ponedeljek ponedjeljak poniedzialek premte puhapaev quarta quinta rabu reede sabado sabato sabti sabtu sadwrn sali sambata samedi samschdeg samstag saterdag sath sathairn saturday sbti segunda
sekmadienis selasa senbe senin sesh seshanba sestadienis sestd sestdiena sexta shan shanba shtune sisenbe snein sneon sobota sondag sonndeg sonntag sreda srijeda sroda streda stvrtok subota sunday sunnudagur
sunnuntai svetd svetdiena szerda szombat talaado talata teisipaev terca thri thridjudagur thursday tiisdei tiistai tirs tirsdag tisdag tldo tongersdei torek tors torsdag torstai treciadienis tresd tresdiena tuesday
tysdag utery utorak utorok vasarnap vendredi venerdi venres viernes vineri vrijdag vrydag wednesday woansdei woensdag wtorek xoves yakshanba yeksenbe zaterdag zoma zondag δευτερα κυριακη παρασκευη πεμπτη σαββατο
τεταρτη τριτη ахшамы аўторак баасан базар бейсенбі бейш бейшемби бямба воскресенье вторник вівторок даваа душанба душанбе дүйсенбі дүйшөмбү ертәси жексенбі жекшемби жума жұма ишемби лхагва мягмар недела неделя недеља
неділя недјеља нядзеля п'ятниця пайшанба панядзелак панҷшанбе петак петок петък понеделник понедельник понедељак понеділок понедјељак пятница пятніца пүрэв сабота сейсенбі сенбі серада середа сешанба сешанбе среда
сриједа сряда суббота субота събота сәрсенбі уторак чацвер четвер четверг четвртак четврток четвъртък чоршанба чоршанбе чәршәнбә шанба шанбе шарш шаршемби шейш шейшемби шәнбә якшанба якшанбе ҷумъа ҹүмә`.split(/\s+/));
/** "octobre", "mardi": a word that only says when. "may" is a word of its own in English. */
export const namesDay = (word: string): boolean => {
  const folded = foldText(word);
  return folded !== 'may' && (WEEKDAYS.has(folded) || monthsNamed(folded).length > 0);
};

/** The months in scripts without capitals, and "the ninth month" where months are counted. */
const UNCASED_MONTHS = new RegExp([
  'जनवरी|फ़?रवरी|मार्च|अप्रैल|एप्रिल|जून|जुलाई|जुलै|अगस्त|ऑगस्ट|सितंबर|सितम्बर|सप्टेंबर|अक्टूबर|अक्तूबर|ऑक्टोबर|नवंबर|नवम्बर|नोव्हेंबर|दिसंबर|दिसम्बर|डिसेंबर|जानेवारी|फेब्रुवारी|वैशाख|जेठ|असार|साउन|भदौ|असोज|कात्तिक|कार्तिक|मंसिर|पुस|माघ|फागुन|चैत',
  'জানুয়ারি|ফেব্রুয়ারি|মার্চ|এপ্রিল|জুন|জুলাই|আগস্ট|সেপ্টেম্বর|অক্টোবর|নভেম্বর|ডিসেম্বর|ஜனவரி|பிப்ரவரி|மார்ச்|ஏப்ரல்|ஜூன்|ஜூலை|ஆகஸ்ட்|செப்டம்பர்|அக்டோபர்|நவம்பர்|டிசம்பர்|ජනවාරි|පෙබරවාරි|මාර්තු|අප්‍රේල්|මැයි|ජූනි|ජූලි|අගෝස්තු|සැප්තැම්බර්|ඔක්තෝබර්|නොවැම්බර්|දෙසැම්බර්',
  'มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม|ມັງກອນ|ກຸມພາ|ມີນາ|ເມສາ|ພຶດສະພາ|ມິຖຸນາ|ກໍລະກົດ|ສິງຫາ|ກັນຍາ|ຕຸລາ|ພະຈິກ|ທັນວາ|ខែ(?:មករា|កុម្ភៈ|មីនា|មេសា|ឧសភា|មិថុនា|កក្កដា|សីហា|កញ្ញា|តុលា|វិច្ឆិកា|ធ្នូ)',
  'ဇန်နဝါရီ|ဖေဖော်ဝါရီ|မတ်လ|ဧပြီ|ဇွန်လ|ဇူလိုင်|[ဩသ]ြ?ဂုတ်|စက်တင်ဘာ|အောက်တိုဘာ|နိုဝင်ဘာ|ဒီဇင်ဘာ|იანვ[აა]რ|თებერვ[აა]?ლ|მარტ|აპრილ|მაის|ივნის|ივლის|აგვისტო|სექტემბერ|ოქტომბერ|ნოემბერ|დეკემბერ|հունվար|փետրվար|մարտ|ապրիլ|մայիս|հունիս|հուլիս|օգոստոս|սեպտեմբեր|հոկտեմբեր|նոյեմբեր|դեկտեմբեր',
  'ינואר|פברואר|אפריל|יוני|יולי|אוגוסט|ספטמבר|אוקטובר|נובמבר|דצמבר|መስከረም|ጥቅምት|[ኅህ]ዳር|ታ[ኅህ]ሣሥ|የካቲት|መጋቢት|ሚያዝያ|ግንቦት|ሐምሌ|ነሐሴ|جنوری|فروری|مارچ|اپریل|مئی|جولائی|اگست|ستمبر|اکتوبر|نومبر|دسمبر|فروردین|اردیبهشت|خرداد|مرداد|شهریور|آبان|بهمن|اسفند|شتنبر|غشت|دجنبر|نونبر|يوليوز',
  '(?<![\\p{L}\\p{Nd}])tháng\\s?\\p{Nd}{1,2}(?!\\p{Nd}|[/.-]\\p{Nd})|(?:қаңтар|ақпан|наурыз|сәуір|мамыр|маусым|шілде|тамыз|қыркүйек|қазан|қараша|желтоқсан)|\\p{L}+(?:дугаар|дүгээр)\\s+сар|(?<!\\p{Nd})\\p{Nd}{1,2}[月월](?!\\s?\\p{Nd}{1,2}\\s?[日일号號])(?!\\p{Nd})',
].join('|'), 'giu');
/** "Septembrī", "rugsėjį", "sentabrda", "szeptemberben": how other languages bend the long names. */
const bendsAMonth = (word: string): boolean => {
  const folded = foldText(word);
  if (monthsNamed(folded).length) return folded.length > 4 || /^(?:juni?|juli?|iyun|iyul)$/.test(folded);
  for (let length = folded.length - 1; length >= Math.max(5, folded.length - 5); length -= 1) {
    const stem = folded.slice(0, length);
    if (monthsNamed(stem).length || monthsNamed(`${stem}s`).length || monthsNamed(`${stem}is`).length || monthsNamed(`${stem}io`).length || monthsNamed(`${stem}o`).length || monthsNamed(`${stem}a`).length) return true;
  }
  return false;
};
const DAY_BEFORE = /(?<!\p{Nd}|\p{Nd}[.,٫٬])\p{Nd}{1,2}\s?(?:\.|st|nd|rd|th|er|º|ª|\.º)?[\s-]?(?:de\s|of\s)?$/u;
/** "September 12", never "September 1.240,00 €". */
const DAY_BEHIND = /^\.?,?[\s-]{1,2}(?:[0٠०০]?\p{Nd}|[12١٢१२১২]\p{Nd}|[3٣३৩][01٠١०१০১])(?!\p{Nd}|[.,٫٬]\p{Nd}|[\s\u00a0\u202f]\p{Nd}{3}(?!\p{Nd}))/u;
/** "Sep-26", "Oct'26", "Sep 2026": a month and its year. Behind a number it is a day. */
const MONTH_OF_A_YEAR = /(?<![\p{L}\p{Nd}])(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)(?:[-'’]\d{2}|[\s-]20\d{2})(?!\d)/giu;
/** Where a text names a month with no day beside it: "in September", "9月". */
export const monthAlone = (text: string): { start: number; end: number } | null => {
  const alone = (start: number, end: number): boolean => !DAY_BEFORE.test(text.slice(0, start)) && !DAY_BEHIND.test(text.slice(end));
  for (const match of text.matchAll(UNCASED_MONTHS)) if (alone(match.index, match.index + match[0].length)) return { start: match.index, end: match.index + match[0].length };
  for (const match of text.matchAll(MONTH_OF_A_YEAR)) if (!/\p{Nd}[\s-]?$/u.test(text.slice(0, match.index))) return { start: match.index, end: match.index + match[0].length };
  for (const match of text.matchAll(/[\p{L}\p{M}'’]{4,}/gu)) if (bendsAMonth(match[0]) && alone(match.index, match.index + match[0].length)) return { start: match.index, end: match.index + match[0].length };
  return null;
};

/** Thailand's months, full and short: "11 ต.ค. 2569", "11 ตุลาคม 69". */
const THAI_MONTHS: readonly string[] = ['มกราคม|มค', 'กุมภาพันธ์|กพ', 'มีนาคม|มีค', 'เมษายน|เมย', 'พฤษภาคม|พค', 'มิถุนายน|มิย', 'กรกฎาคม|กค', 'สิงหาคม|สค', 'กันยายน|กย', 'ตุลาคม|ตค', 'พฤศจิกายน|พย', 'ธันวาคม|ธค'];
export const THAI_DAY = /(?<!\d)(\d{1,2})\s?((?:มกรา|มีนา|พฤษภา|กรกฎา|สิงหา|ตุลา|ธันวา)คม|กุมภาพันธ์|(?:เมษา|มิถุนา|กันยา|พฤศจิกา)ยน|(?:ม|มี|พ|ก|ส|ต|ธ)\.?ค\.?|ก\.?พ\.?|(?:เม|มิ|ก|พ)\.?ย\.?)\s?(25\d{2}|\d{2})?(?![\d:])/gu;
export const thaiMonth = (word: string): number => THAI_MONTHS.findIndex((names) => names.split('|').includes(word.replace(/\./g, ''))) + 1;
