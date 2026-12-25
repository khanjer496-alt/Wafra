/**
 * Who sent a text: a bank, or somebody.
 *
 * Android names a business by the header it sends under, and nobody's own phone
 * can use one. An iPhone hands Wafra every message, iMessages too, and names
 * the sender the way the person saved it: "Mom", "John Smith", "+44 7700
 * 900123". So there the name itself has to be a bank's or a wallet's, or the
 * text has to give the same name as its own. Whatever else asks for money or
 * tells of it waits in Review (local-message-record.ts).
 */
import { hasUniversalInstitutionSender } from '@/lib/alert-institution-grammars';
import { FINANCE_APP_NAME_RULES, financeName } from '@/lib/finance-app-identity';
import { isPrivateNumber } from '@/lib/world-alert-doubt';
import { worldCountry, worldNamesOwnAccount } from '@/lib/world-alert-event';
import { getActiveCountry } from '@/lib/country';
import { pinnedLedgerCurrencyCode } from '@/lib/markets';

const lettersOf = (name: string): string => name.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/ı/g, 'i').replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * Banks and wallets that share their name with people, or with what people call each other: a contact called Dave is not
 * the bank Dave. In letters only, so "Zak ❤️" is Zak.
 */
const ALSO_A_PERSON: ReadonlySet<string> = new Set(`
aba abay addi ademi agi alba albert albo alfa alhabib alif ally altyn amana ame ameria amen arion artea ashur askari astha audur azania
badr bahl bai bakai bea belo berhan bice bimo blom blu boa bri brigit cabal cal chaabi chase chip cleo codi coris dale dana dash dave deema demir
eko elba elo emali enat faysal fibi fie fio flip forte gem genie george gib granit grey hibret hume iko ila imon iskan jago jaiz jana jep jibi jupiter
kanoo kash kass keve kina kotak kuda kumari laxmi lemon liberty linc liv livi luno lydia mada mae maisarah marcus maris max maya melli mercury mia mio mizrahi mizuho moby
modo moka momo moneta mooney moza mukuru muzn mwalimu nabil nala navi neo nicos nita nova nu omari param peigo pepper permata petal qi quds reba rico ripio ruya
saba saf safra safwa saham sahal sahil salaam salmon saman sampath sanima seb sedad sella shine siddhartha sofi sofia soneri sterling stone suri
tabby tala taly tamara timo toki ton tsehay ueno ukwa umnia vyom warba wendi wing yoma yonna yousr zaba zain zak zand zemen zigi ziyo
алиф алтын демир бакай تمارا سپهر سامان مهربانی الرشيد الكريمي ميثاق مدى زين بدر أمانة رؤيا ديمة مزن みずほ
`.trim().split(/\s+/).map((name) => lettersOf(name)));
/** What people call a contact, and no bank's name. */
const NO_BANKS_NAME = /^(?:(?:my|the|our)\s+)?(?:banks?|cash|cards?|money|pay(?:ments?)?|finance|credit|wallet)$/iu;
/** The word that makes "Equity Bank" a bank's name, and does not make one of "Anna Bank". */
const BANK_WORD = /(?<!\p{L})(?:bank\p{L}{0,2}|banc[oa]|banque|pankki|pank|pay|money|cash|cards?|credit|finance|financial|wallet|банк|بنك|مصرف|בנק)(?!\p{L})/giu;
/** What people add when they save the number a bank writes from: "Chase Alerts". Nobody calls a friend so. */
const ITS_ALERTS = /(?:\s+(?:credit|debit|text|sms|account|cards?|mobile|bank(?:ing)?))*\s+(?:alerts?|alertas?|alertes?|avisos?|notifications?|notificaciones|fraud)$/iu;
/** "HSBC UK", "BBVA México": one bank in one of its countries. */
const ITS_COUNTRY = /\s+(?:uk|usa?|uae|ksa|ireland|canada|australia|india|pakistan|singapore|malaysia|indonesia|thailand|vietnam|philippines|kenya|uganda|tanzania|rwanda|ghana|nigeria|zambia|botswana|namibia|south africa|egypt|jordan|kuwait|bahrain|qatar|oman|m[eé]xico|colombia|per[uú]|chile|brasil|argentina|uruguay|panam[aá]|españa|portugal|france|italia|deutschland|österreich|polska|rom[aâ]nia|bulgaria|srbija|hrvatska|türkiye)$/iu;
/** One of hundreds of the same name: "Sparkasse KölnBonn", "Volksbank Mittelhessen", "SpareBank 1 Nord-Norge". */
const LOCAL_BANK = /^(?:(?:kreis|stadt)?sparkasse|volksbank|vr[- ]?bank|raiffeisen(?:bank|kasse|landesbank)|sparda[- ]?bank|psd[- ]?bank|sparebank(?:\s?1)?|sparekassen?|caisse d[’']?[eé]pargne)\s+\S/iu;
/** India registers every sender: route, name, and the kind of message. "-P" is advertising. */
const INDIAN_HEADER = /^[A-Z]{2}-[A-Z0-9]{3,9}(?:-[A-OQ-Z])?$/;

/**
 * Names banks, and the phone companies whose wallets hold money, write their
 * texts under where no app is called so (finance-app-identity.ts has those).
 * The last lines are full names, as people save the number of their bank. A
 * name that people have too stands with "bank" behind it, or not at all.
 */
const TEXT_HEADERS: ReadonlySet<string> = new Set(`
mtn mtnmomo mobilemoney airtel airtelmoney vodafone vodafonecash vfcash vodacom safaricom orange orangemoney zain zaincash digicel moncash ooredoo etisalat tigopesa tigo mixxbyyas halopesa telecel tcash globe telkomsel moov moovmoney unitel natcash
accessbnk access accessbankng firstbankng fidelitybnk unionbnk unionbankng keystonebk polarisbk heritagebk suntrust providusbk unitybank stanbicibtc stanbicbank zenithbnk lotusbank tajbank premiumtrust globusbank parallexbank
sampath sampathbank combank hnbank peoplesbnk nationssl nibl nicasiabank nimb nimbbank gbime globalimebank siddharthabank everestbank himalayanbank sanimabank prabhubank kumaribank laxmibank machbank citizensbnk rbb nbl adbl nepalbank
brac bracbank dutchbangla easternbank mutualtrust islamibank ibbl primebank dhakabank bankasia abbl ificbank siblbd eximbd onebank citybankbd standardchart premierbank jamunabank
nbp nbppk alfalah bankalfalah bafl askari akbl habibmetro hmbpk soneri jsbl silkbank bopunjab alliedbank ablpk faysal dibpk bankislami albarakapk sindhbank
canbnk canarabank indbnk sbiupi sbicrd sbiinb sbipsg icicit icicib hdfcbk axisbk kotakb pnbsms bobtxn boiind unionb iobchn idfcfb indusb yesbnk rblbnk fedbnk aubank bandhn cboind ucobnk kvbank sibsms cityub paytmb jiobank airbnk
bca mandiri bankmandiri bri bni bni46 btn danamonid permatabank maybankid paninbank bankmega bsi ocbcnisp cimbniaga bankjago
vietcombank vietinbank agribank vcb vtb techcombank mbbank vpbank sacombank tpbank hdbank seabank lpbank ocbvn eximbank zalopay viettelmoney
kbankth krungthai krungsribank bangkokbank bblth ttbbank gsbth ktbth uobth truemoney
bcel bcelone ldb ldblaos jdb jdbbank lvb acledabank ababank wingbank canadia sathapana khanbank golomt tdbm xacbank statebankmn capitron
maybank2u publicbank pbbank rhbbank hongleong hlbank ambankgroup bankislam bsnmy agrobank bankrakyat metrobankcard unionbankph landbank securitybank chinabankph pnbph eastwestbk
smcc smbccard kb국민 hangseng bochk boc bea dahsing chbank ncbhk icbcasia ctbc ctbcbank esun esunbank sinopac cathaybk taishin fubon firstbanktw
garanti garantibbva akbank isbank isbankasi yapikredi ziraat ziraatbank vakifbank halkbank finansbank qnbfinans denizbank tebbank enpara kuveytturk odeabank sekerbank fibabanka
mellat bmellat bankmellat melli bankmelli saderat banksaderat tejarat sepah pasargad parsian eghtesad refah keshavarzi maskan ayandeh samanbank
hapoalim bankhapoalim leumi bankleumi discountbank mizrahi mizrahitefahot fibi cac cacbank ykb tadhamon kuraimibank rafidain rasheedbank asiahawala tbibank qicard firstiraqi jordanbank bankofjordan hbtf arabbank safwabank etihadbank jcbank invbank iiab blombank bankaudi byblosbank fransabank bbac creditlibanais whish omt
nbkkw nbkkuwait gulfbank burganbank abkkw kibkw warbabank cbkkw dohabank cbqqa qibqa qiib masrafalrayan alrayanbank dukhan ahliqatar bisb ithmaar bbkbh nbbbh ilabank khcb nbo nbooman bankdhofar bankmuscat nizwabank oab
banquemisr bmisr nbegypt alexbank aaib qnbalahli qnbaa adibegypt creditagricole caegypt hdbankeg egbank saibbank faisalbank instapay
cpa bnadz beadz bdldz badrbank cnep agbdz bnpdz sgalgerie albarakadz attijari awb attijariwafabank chaabi bmceboa boa cihbank creditdumaroc cfgbank sgmaroc biat stbtn bhbank uibtn atbtn amenbank zitounabank
kcbbank kcbke coopbank equitybankke ncbabank absake stanchart stanbicke familybank sidianbank hfcke gulfafrican creditbank primebankke dtbke imbank nmbtz nmbbank crdbbank nbctz centenarybank dfcu postbankug bkrwanda ikimina cogebanque awashbank dashenbank abyssinia wegagen zemen hibretbank amharabank cbebank coopbankoromia nibbank
gcbbank calbank adbghana cbghana ecobankgh fidelitygh republicgh sgbs sgci bicici bicis ecobankci coris boabenin uibtg afgbank cbao bhs sgbf nsiabanque
fnbb fnbnamibia fnbsa stdbank absasa capitecbk bidvestbank africanbank investecbank fbc cabs zbbank stanbiczm zanaco fnbzm natbank nbmalawi standardbankmw mauritiusbank mcbmu sbmbank bfvsg bnimadagascar bai bfa bicao millenniumbim standardbankmz
pko pkobp pekaosa santanderpl alior aliorbank bnpparibaspl credagricole velobank nestbank otpbank otphu khbank ersteb raiffeisenbank rbhu mbhbank unicreditbg dskbank ubbbg fibankbg postbankbg bcrro bancatransilvania ingro brdro cecbank raiffro nlbkb nlbbanka intesars aikbanka otpsrbija pbzhr zabahr erstehr otphr rbahr nkbm skbbanka
intesasp intesasanpaolo posteinfo poste posteitaliane bperbanca bancobpm mpsbank credem bnlbnp findomestic nexipay cartasi socgen sgfrance bnpp bnpparibas lcl lbp banquepostale caissedepargne banquepopulaire creditmutuel boursobank ccfbank
labanquepostale kutxa laboralkutxa unicajabanco cajamar ibercajabanco caixabanknow cgdpt novobanco bpiportugal santandertotta creditoagricola
boi bankofireland ptsbie aibie natwestbank rbsbank lloydsbank nationwide tsbbank coopbankuk firstdirect virginmoney
oschad oschadbank ukrsibbank ukreximbank otpua raiffua pumbua sensebank abankua privat24
sberbank tinkoffbank tbank vtbbank gazprombank rosbank sovcombank mtsbank otpbankru pochtabank belarusbank belinvest belapb priorbank mtbankby maib micbmd victoriabank ameriabank ardshinbank acbabank inecobank evocabank tbcbank bankofgeorgia libertybank credobank basisbank kapitalbank birbank pashabank unibankaz rabitabank halykbank kaspibank jusanbank fortebank bccbank bakaibank demirbank optimabank rskbank aiylbank kicb ipotekabank asakabank hamkorbank anorbank alifbank eskhata amonatbonk
popular banreservas bhdleon scotiabankdo banpro lafise ficohsa banpais bancatlan bancoagricola cuscatlan banrural bancoindustrial gytcontinental promerica bcrcr bncr bancogeneral banistmopa banesconacional
bancolombia davivienda bancodebogota bancodeoccidente colpatriacol bancopichincha produbanco bancoguayaquil bancopacifico bcpperu interbankpe scotiabankpe bancounion bnbbolivia bisabolivia itaupy itaucl continentalpy visionbanco brou bancoestado bcichile santandercl bancodechile bancogalicia bancomacro banconacion bbvaar bancoprovincia bradescobr caixaeconomica bancodobrasil santanderbr
ncb ncbja jnbank sagicorbank firstcaribbean cibcfcib republicbank republic firstcitizens jmmbbank rbtt atlanticbank belizebank sogebank unibankhaiti bnchaiti capitalbank
discvr capone usbank bofa wfargo citibk amexus navyfed
scotiabank psdbank commonwealthbank citizensbank mtbank allybank charlesschwab synchronybank applecard statebankofindia bankofbaroda punjabnationalbank kotakmahindrabank indusindbank yesbank idfcfirstbank unionbankofindia indianbank bankofindia federalbank southindianbank ucobank bandhanbank karnatakabank cityunionbank
berlinersparkasse hamburgersparkasse haspa berlinervolksbank glsbank bankaustria hellobank emiratesnbd abudhabicommercialbank firstabudhabibank dubaiislamicbank mashreqbank emiratesislamic commercialbankofdubai alrajhibank riyadbank saudinationalbank bankalbilad banquesaudifransi arabnationalbank bankaljazira nationalbankofegypt banqueducaire kuwaitfinancehouse nationalbankofkuwait ahlibank
bankofafrica cooperativebank firstbank unitedbankforafrica guarantytrustbank unionbank sterlingbank commercialbankofethiopia bankofabyssinia bankofkigali firstnationalbank discoverybank permanenttsb royalbankofscotland metrobank tescobank msbank royalbank royalbankofcanada nationalbank bankofmelbourne bankofqueensland bankofnewzealand
siamcommercialbank gsb chinabank mayabank banksyariahindonesia bankofchina chinaconstructionbank ccb agriculturalbankofchina chinamerchantsbank cmb nh농협 mizuho bankdiscount
ziraatbankasi turkiyeisbankasi qnbfinansbank jyskebank siauliubankas sparebank1 icabanken pkobankpolski ingbankslaski santanderbankpolska bnpparibasbankpolska creditagricolebankpolska ceskasporitelna komercnibanka airbank tatrabanka mkb btpay банкадск nbg alphabank εθνικητραπεζα τραπεζαπειραιως bankofcyprus hellenicbank zagrebackabanka
montedeipaschi mediobanca bnpparibasfortis creditsuisse zurcherkantonalbank viseca caixageraldedepositos evobanco საქართველოსბანკი abb habibbank unitedbank citybank commercialbank hattonnationalbank bankofceylon peoplesbank kbzbank ayabank cbbank tdb
volksbank swedbank maybank handelsbanken arionbank islandsbanki sparebank sparebanken sydbank danskebank postbank targobank norisbank hypovereinsbank consorsbank openbank kutxabank liberbank bankinter bankia bancomer bancoppel unibanco
inbank webank neobank alfabank privatbank kredobank erstebank mbank eurobank attikabank jysanbank bankofbaku unibank xalqbank yelobank getinbank aloqabank psbank eastwestbank canadiabank hongleongbank affinbank ambank jagobank blubank
megabank taishinbank fubonbank wooribank shinhanbank kakaobank tossbank kbank hanabank rakutenbank sonybank yuchobank resonabank dutchbanglabank hblbank ublbank meezanbank alfalahbank faysalbank askaribank soneribank idfcbank bankwest
suncorpbank macquariebank ubank bendigobank kiwibank bmobank tdbank pncbank keybank fifththirdbank huntingtonbank regionsbank tymebank capitecbank absabank nedbank fnbbank zenithbank accessbank fidelitybank fcmbbank wemabank keystonebank
polarisbank gtbank ecobank equitybank dtbbank bmcebank cibbank qnbbank alinmabank albiladbank aljazirabank anbbank kfhbank soharbank cairoammanbank mizrahibank
`.trim().split(/\s+/));

const spokenWords = (text: string): string => ` ${text.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).join(' ')} `;

let appNames: ReadonlySet<string> | null = null;
/** Whether the name is on one of the lists, and not only made of a word like "bank". */
const isListed = (name: string): boolean => {
  appNames ??= new Set(FINANCE_APP_NAME_RULES.knownNames.map(lettersOf));
  const letters = lettersOf(name);
  return TEXT_HEADERS.has(letters) || appNames.has(letters);
};

const isAlsoAPerson = (name: string): boolean => ALSO_A_PERSON.has(lettersOf(name));
/** "Dave: you spent …", "[Chase] …". */
const opensWith = (name: string, text: string): boolean => {
  const told = text.trim().toUpperCase(), header = name.toUpperCase();
  return [`${header}:`, `[${header}]`, `【${header}】`].some((opening) => told.startsWith(opening));
};
/** "Your Chase card", "using your Maya wallet": what a bank gave the reader carries its name. */
const givesItsName = (name: string, text: string): boolean =>
  new RegExp(String.raw`(?<!\p{L})your\s+${name.replace(/[.*+?^$()[\]{}|\\/]/g, '\\$&')}\s+(?:\p{L}+\s+){0,2}?(?:cards?|account|wallet|balance|debit|credit|savings|checking|app)(?!\p{L})`, 'iu').test(text);

/** "On my Visa card ending 4821": whoever writes so tells of a card of their own. A bank says "your". */
const A_WRITERS_OWN = new RegExp(String.raw`(?<![\p{L}\p{M}])(?:my\s+(?:\p{L}+\s+){0,2}?(?:cards?|accounts?|wallet|bank|visa|mastercard|balance)|mein(?:e[rmn]?)?\s+(?:\p{L}+\s+)?\p{L}*(?:karte|konto)|m(?:a\s+carte|on\s+compte)|mi\s+(?:tarjeta|cuenta|billetera)|(?:mia\s+carta|mio\s+conto)|meu\s+cart[ãa]o|minha\s+(?:conta|carteira)|mijn\s+(?:kaart|pas|rekening)|moj(?:a|ej|ą)\s+kart\p{L}*|moj(?:e|ego)\s+kont\p{L}*|мо(?:я|ей|ю)\s+карт\p{L}*|kart[ıi]mdan|hesab[ıi]mdan|(?:kartu|rekening)\s+(?:saya|aku|gue)|بطاقتي|حسابي|محفظتي)(?!\p{L})`, 'iu');
/** The reader's own card, account or balance: friends tell of payments too, and sign with their name, but not with these. */
const tellsOwnAccount = (text: string): boolean => !A_WRITERS_OWN.test(text) &&
  worldNamesOwnAccount(text, { country: worldCountry(getActiveCountry(), pinnedLedgerCurrencyCode()), ledgerCurrency: pinnedLedgerCurrencyCode() });
const provesItsName = (name: string, text: string): boolean => {
  const spoken = name.replace(/[^\p{L}\p{M}\p{N}&'’._ -]+/gu, '').trim();
  return spoken !== '' && (opensWith(spoken, text) || givesItsName(spoken, text) || (spokenWords(text).includes(spokenWords(spoken)) && tellsOwnAccount(text)));
};
/** For a name that people have too: "Maya: I paid £12.50 with my Visa card" opens with the name, and no bank wrote it. */
const banksOwnWords = (name: string, text: string): boolean => !A_WRITERS_OWN.test(text) && provesItsName(name, text);
/** "Ruya" and "Zand" are banks, and people: a text of theirs that shows neither an account of the reader's nor the bank's name. */
export const couldBeAPerson = (sender: string, text: string): boolean => isAlsoAPerson(sender) && !tellsOwnAccount(text) && !banksOwnWords(sender, text);

export function isFinanceTextSender(sender: string, text: string): boolean {
  // Hong Kong's banks register theirs with a "#": "#HSBC".
  const name = sender.trim().replace(/^#/, '');
  if (isAlsoAPerson(name)) return banksOwnWords(name, text);
  if (hasUniversalInstitutionSender(name) || INDIAN_HEADER.test(name)) return true;
  const digits = name.replace(/\D/g, '');
  // A short code, or a number only a company can have: 1-800, 1588-0000, 106….
  if (/^\+?[\d\s().-]+$/.test(name)) return /^\d{3,6}$/.test(name) || (digits.length > 8 ? !isPrivateNumber(name) : /^1[5-9]\d{6}$/.test(digits));
  if (!/\p{L}/u.test(name) || name.includes('@') || NO_BANKS_NAME.test(name)) return false;
  if (isListed(name) || LOCAL_BANK.test(name)) return true;
  const [alerting, atHome] = [name.replace(ITS_ALERTS, ''), name.replace(ITS_COUNTRY, '')];
  if ([alerting, isAlsoAPerson(atHome) ? name : atHome].some((bank) => bank !== name && (isListed(bank) || hasUniversalInstitutionSender(bank)))) return true;
  if (financeName(name) !== null) {
    if (/\s/.test(name)) {
      const bare = name.replace(BANK_WORD, ' ').trim();
      return (bare.length > 1 && !isAlsoAPerson(bare) && (isListed(bare) || hasUniversalInstitutionSender(bare))) || provesItsName(name, text);
    }
    // "KCBBANK" and "Hillbank" may be banks, "Bankole" is a person. Scripts without capitals have no such names for people.
    return name.toUpperCase() === name.toLowerCase() || (/\p{Lu}.*\p{Lu}|bank$/u.test(name) && tellsOwnAccount(text)) || provesItsName(name, text);
  }
  // A header no list here has: "BNKX: Card payment …", "… -BNKX". People are saved in capitals too: "MUM", "JB".
  if (!/^(?=(?:.*\p{Lu}){2})[\p{L}\d._-]{2,11}$/u.test(name)) return false;
  const told = text.trim().toUpperCase(), header = name.toUpperCase();
  return (opensWith(name, text) || told.endsWith(`-${header}`) || told.endsWith(`- ${header}`)) && tellsOwnAccount(text);
}
