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
import { FINANCE_APP_NAME_RULES, financeName, isFinanceAppName } from '@/lib/finance-app-identity';
import { namesAPerson } from '@/lib/person-name';
import { isPrivateNumber } from '@/lib/world-alert-doubt';
import { worldCountry, worldNamesOwnAccount, worldNamesWholeAccount, worldTellsReader } from '@/lib/world-alert-event';
import { getActiveCountry } from '@/lib/country';
import { pinnedLedgerCurrencyCode } from '@/lib/markets';
import { AT_HOME } from '@/lib/text-sender-at-home';

const lettersOf = (name: string): string => name.normalize('NFKD').replace(/\p{M}+/gu, '').normalize('NFC').toLowerCase().replace(/ı/g, 'i').replace(/[^\p{L}\p{N}]+/gu, '');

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
abay adib aman enat faisal garima mega mehr noor prabhu pride prince rasheed sina
алиф алтын демир бакай تمارا سپهر سامان سینا مهربانی الرشيد الكريمي ميثاق مدى زين بدر أمانة رؤيا ديمة مزن みずほ
`.trim().split(/\s+/).map((name) => lettersOf(name)));
/** What people call a contact, and no bank's name. */
const NO_BANKS_NAME = /^(?:(?:my|the|our)\s+)?(?:banks?|cash|cards?|money|pay(?:ments?)?|finance|credit|wallet)$|^(?:(?:mi|mio|meu|minha|ma|mon|la|le|il|el|mein|meine|die|moj|mój|moja|můj|můj|banka|benim|мой|мій|моя|наш|менің|миний|من|私の|我的|내)\s?)?(?:banc[oa]|banque|bankam|bank|banka|banku|банк|البنك|بنك|بنكي|مصرف|مصرفي|بانک|بانکم|بانک\s?من|銀行|银行|은행|ธนาคาร|ngân\s?hàng|ባንክ|ბანკი|բանկ|tarjeta|cuenta|carte|karte|konto|карта|карточка|بطاقة|حسابي)$/iu;
/** A word for what a text is, which says nothing of who wrote it. */
const NO_NAME_AT_ALL = /^(?:(?:my|the|our|cash|new)\s+)?(?:alerts?|notif\p{L}*|info|infos|sms|messages?|service|online|mobile|update|updates|news|admin|support|system)$/iu;
/** The word that makes "Equity Bank" a bank's name, and does not make one of "Anna Bank". */
const BANK_WORD = /(?<!\p{L})(?:bank\p{L}{0,2}|banc[oa]|banque|pankki|pank|pay|money|cash|cards?|credit|finance|financial|wallet|банк|بنك|مصرف|בנק)(?!\p{L})/giu;
/** What people add when they save the number a bank writes from: "Chase Alerts", "BOC Messages", "TBC SMS". Nobody calls a friend so. */
const ITS_ALERTS = /(?:[\s_]+(?:credit|debit|text|sms|account|cards?|mobile|bank(?:ing)?))*[\s_]+(?:alerts?|alertas?|alertes?|avisos?|notifications?|notificaciones|fraud|messages?|msgs?|sms|info)$/iu;
/** "HSBC UK", "BBVA México": one bank in one of its countries. */
const ITS_COUNTRY = /\s+(?:uk|usa?|uae|ksa|ireland|canada|australia|india|pakistan|singapore|malaysia|indonesia|thailand|vietnam|philippines|pak|kenya|uganda|tanzania|rwanda|ghana|nigeria|zambia|botswana|namibia|south africa|egypt|jordan|kuwait|bahrain|qatar|oman|m[eé]xico|colombia|per[uú]|chile|brasil|argentina|uruguay|panam[aá]|españa|portugal|france|italia|deutschland|österreich|polska|rom[aâ]nia|bulgaria|srbija|hrvatska|türkiye)$/iu;
/** One of hundreds of the same name: "Sparkasse KölnBonn", "Volksbank Mittelhessen", "SpareBank 1 Nord-Norge". */
const LOCAL_BANK = /^(?:(?:kreis|stadt)?sparkasse|volksbank|vr[- ]?bank|raiffeisen(?:bank|kasse|landesbank)|sparda[- ]?bank|psd[- ]?bank|sparebank(?:\s?1)?|sparekassen?|caisse d[’']?[eé]pargne)\s+\S/iu;
/** India registers every sender: route, name, and the kind of message. "-P" is advertising. */
const INDIAN_HEADER = /^[A-Z]{2}-[A-Z0-9]{3,9}(?:-[A-OQ-Z])?$/;
const INDIAN_ADVERT = /^[A-Z]{2}-[A-Z0-9]{3,9}-P$/;

/**
 * Names banks, and the phone companies whose wallets hold money, write their
 * texts under where no app is called so (finance-app-identity.ts has those).
 * The last lines are full names, as people save the number of their bank. A
 * name that people have too stands with "bank" behind it, or not at all.
 */
const TEXT_HEADERS: ReadonlySet<string> = new Set(`
meembah mtn mtnmomo mobilemoney airtel airtelmoney vodafone vodafonecash vfcash vodacom safaricom orange orangemoney zain zaincash digicel moncash ooredoo etisalat tigopesa tigo mixxbyyas halopesa telecel tcash globe telkomsel moov moovmoney unitel natcash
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
hapoalim bankhapoalim leumi bankleumi discountbank mizrahi mizrahitefahot fibi cac cacbank ykb bankofbeirut sgbl lgbbank whishmoney tadhamon kuraimibank rafidain rasheedbank asiahawala tbibank qicard firstiraqi jordanbank bankofjordan hbtf arabbank safwabank etihadbank jcbank invbank iiab blombank bankaudi byblosbank fransabank bbac creditlibanais whish omt
nbkkw nbkkuwait gulfbank burganbank abkkw kibkw warbabank cbkkw dohabank cbqqa qibqa qiib masrafalrayan alrayanbank dukhan ahliqatar bisb ithmaar bbkbh nbbbh ilabank khcb nbo nbooman bankdhofar bankmuscat nizwabank oab
banquemisr bmisr nbegypt alexbank aaib qnbalahli qnbaa adibegypt creditagricole caegypt hdbankeg egbank saibbank faisalbank instapay
cpa bnadz beadz bdldz badrbank cnep agbdz bnpdz sgalgerie albarakadz attijari awb attijariwafabank chaabi bmceboa boa cihbank creditdumaroc cfgbank sgmaroc biat stbtn bhbank uibtn atbtn amenbank zitounabank
kcbbank kcbke coopbank equitybankke ncbabank absake stanchart stanbicke familybank sidianbank hfcke gulfafrican creditbank primebankke dtbke imbank nmbtz nmbbank crdbbank nbctz centenarybank dfcu postbankug bkrwanda ikimina cogebanque awashbank dashenbank abyssinia wegagen zemen hibretbank amharabank cbebank coopbankoromia nibbank
gcbbank calbank adbghana cbghana ecobankgh fidelitygh republicgh sgbs sgci bicici bicis ecobankci coris boabenin uibtg afgbank cbao bhs sgbf nsiabanque
fnbb fnbnamibia fnbsa stdbank absasa capitecbk bidvestbank africanbank investecbank fbc cabs zbbank stanbiczm zanaco fnbzm natbank nbmalawi standardbankmw mauritiusbank mcbmu sbmbank bfvsg bnimadagascar bai bfa bicao millenniumbim standardbankmz
ubrr psb zkb pko pkobp pekaosa santanderpl alior aliorbank bnpparibaspl credagricole velobank nestbank otpbank otphu khbank ersteb raiffeisenbank rbhu mbhbank unicreditbg dskbank ubbbg fibankbg postbankbg bcrro bancatransilvania ingro brdro cecbank raiffro nlbkb nlbbanka intesars aikbanka otpsrbija pbzhr zabahr erstehr otphr rbahr nkbm skbbanka
intesasp intesasanpaolo posteinfo poste posteitaliane bperbanca bancobpm mpsbank credem bnlbnp findomestic nexipay cartasi socgen sgfrance bnpp bnpparibas lcl lbp banquepostale caissedepargne banquepopulaire creditmutuel boursobank ccfbank
labanquepostale kutxa laboralkutxa unicajabanco cajamar ibercajabanco caixabanknow cgdpt novobanco bpiportugal santandertotta creditoagricola
boi bankofireland ptsbie aibie natwestbank rbsbank lloydsbank nationwide tsbbank coopbankuk firstdirect virginmoney
arubabank bankofmaharashtra azizibank xalqbanki paypay kbzpay поштанскаштедионица postanskastedionica kaspikz beyonmoney bankrossiya bankrossia crediteuropebank crediteurope khantymansiyskbank khmb alfabankbelarus alfabankby kb국민은행 신한은행 우리은행 하나은행 카카오뱅크 토스뱅크 케이뱅크 ibk기업은행 새마을금고 우체국 신협
oschad oschadbank ukrsibbank ukreximbank otpua raiffua pumbua sensebank abankua privat24
sberbank tinkoffbank tbank vtbbank gazprombank rosbank sovcombank mtsbank otpbankru pochtabank belarusbank belinvest belapb priorbank mtbankby maib micbmd victoriabank ameriabank ardshinbank acbabank inecobank evocabank tbcbank bankofgeorgia libertybank credobank basisbank kapitalbank birbank pashabank unibankaz rabitabank halykbank kaspibank jusanbank fortebank bccbank bakaibank demirbank optimabank rskbank aiylbank kicb ipotekabank asakabank hamkorbank anorbank alifbank eskhata amonatbonk
popular banreservas bhdleon scotiabankdo banpro lafise ficohsa banpais bancatlan bancoagricola cuscatlan banrural bancoindustrial gytcontinental promerica bcrcr bncr bancogeneral banistmopa banesconacional
bancolombia davivienda bancodebogota bancodeoccidente colpatriacol bancopichincha produbanco bancoguayaquil bancopacifico bcpperu interbankpe scotiabankpe bancounion bnbbolivia bisabolivia itaupy itaucl continentalpy visionbanco brou bancoestado bcichile santandercl bancodechile bancogalicia bancomacro banconacion bbvaar bancoprovincia bradescobr caixaeconomica bancodobrasil santanderbr
ncb ncbja jnbank sagicorbank firstcaribbean cibcfcib republicbank republic firstcitizens jmmbbank rbtt atlanticbank belizebank sogebank unibankhaiti bnchaiti capitalbank
discvr capone usbank bofa wfargo citibk amexus navyfed paypal venmo cashapp zelle americanexp americanexpress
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

/** Names a bank or wallet shares with a town, a shop or a word: enough only beside the reader's own card, account or balance. */
const SHARED_NAMES: ReadonlySet<string> = new Set(`
abanka abitab absa absolut abudhabi accordbank activobank addi ademi agibank agos agram agrario agricole agromercantil ahli ahly aircash akbars aktifbank alahli alandsbanken alkuraimi allianz alrasheed alsaray altel alternatifbank
amana anadolubank anz araratbank aresbank arquia arvand asaka assaraya astrobank atlantida atlas avangard avanz axa azercell baccredomatic bacsv baghdad bakcell banca5 bancaamiga bancamiga bancard bancaribe bancoestado bancoldex
bancontact bancoposta bandec banesco bangkok bank99 bankak bankbob bankmed bankpay banksouthpacific banmet banreservas banrisul baridbank baroda basis bayport bbva bcc bci bcp bdc bdv beeline beinleumi belagroprombank
belgazprombank belinvestbank belveb beobank bforbank bharat bhim bhutan bhutannational bisa bison bmg bmobile bnc bobfinance bogota bolivariano bpa bps bradesco branch breadfast brou brubank bsp bspb btgpactual buddybank bulbank
c6bank caixa canara capitec carbon cargills cariparma carrefour cartu cedrus cellulant cencosud centercredit cfg chelinvest chelyabinvest chelyabinvestbank chipper cihan citialert citialerts ciudad cofinoga colpatria comafi
commercial compass continental converse coop corti cosmos coverflex cowrywise credicoop creditel credomatic cuscatlan dabrabyt dale dalnevostochny daret daviplata davivienda dcb desio devoncredit dhanlaxmi dhiraagu digicel digio
dina discount ditto djezzy dopay dpost drukpnb easybank easypaisa easypay ebe ecocash economico edahab elsom emanat emoney entercard enzona epay equitas esaf eswatini ethniki etihad eurasian eurocard evcplus evo evoucher express
expresso exterior fairmoney falabella familiar fampay fassil fastpay ficensa finbond finom fintro fiobanka flooz fortis franfinance freecharge freemoney frimi galicia ganadero genie globalpay globus gnb golis guayaquil gytbank
halk halva hanseatic hatton hellenic hipotecario homecredit hormuud housing hranilnica indianrailways industrial ineco infinbank innbucks inter interbank interfisa investbank investec inwi ipak ipko ipoteka ips irctc ishtar islami
isybank itau itauchile itauuy izibank jana jawwal jazzcash jep jerusalem jumbe jumhouria jupiter kasikorn kasikornbank kcell keenu kekspay kentbank khartoum kina komercka kompanion komplett kontist korti krungsri kubankredit kuda
kuwait kykyryza laboral lafise landesbank lazypay leobank lesotho letshego leumicard lgb libyan ligo lolc lulobank mach macro magnet maharashtra maldives mashreqpk massad mbme meembah megafon megapay memobank mercadopago mercantil
mercantile mercantilve metallinvest mib mibank midbank midinero migros misr mnt mobi mobikwik mobilepay mobilis modulbank moniepoint movii mpaisa mpay mpesa mtncash mts mukuru mvatu mvola mycash myfin myvatu naranjax nass navi
nayapay nedbank neon nequi nest next niyo nmb nordnet novikom nubank nurbank oberbank oca occidente ohridska okash omdurman omoney onecard oneload onemoney ooredoo opay oplati original osuuspankki otkritie otsar otzar ozon
pacifico pagbank pagomovil pagoxmovil palmpay palpay pan pancreta paribas paritetbank pasha passo patagonia patria paysky penta phonepe pibank pichincha picpay piggyvest pivdenny pixpay plin plusbank pocztowy popso popularenlinea
postanska postova premium prex primsocbank produbanco promerica promsvyazbank provincial pumb rabita rail rappipay raqami rbk redpagos regiobank rencredit renessans respublika resurs ripley rocketbank rosselkhozbank rrb rshb rural
rwallet sadapay safra sahara sahay samoborska santander saraswat sbanken scotia seylan sga shamcash siamcommercial sicoob sicredi silkroad simpl sinhalese sisalpay slice slovenska smp sofinco somtel spankki spitamen sporitelna
sportbank standardlesotho stanlib statusbank steward sudameris suezcanal supervielle svoybank swazi switch syber syriatel tadawul takarek tala tascombank tbank technobank tejari tele2 telecard telecash telesom tenpo terabank
tesoro thaimilitary tigo tigomoney tijara tijari tirana tmoney tochka tojiksodirot toyota transfermovil transilvania trastbank treezor trinity ttk tunki turan turkiyefinans turonbank tutunska tuya tymebank uala ubrir ueno ujjivan
ukrgasbank umniah upaisa uralsib uwallet vbrr venezuela viamobile vision vodafonefiji volkskreditbank vostok vozrozhdenie wafacash wahabank wantok wave westpac wifak wildberries willbank wizall xalq yahav yandex yandexmoney yape
yettel younited zaad zameen zen zenit zepter zimple zindigi zipit zuno
`.trim().split(/\s+/));
/** What people are saved under, in capitals too ("MUM", "MIGUEL", "OLGA"): never taken for a header nobody has listed. */
const PEOPLE: ReadonlySet<string> = new Set(`
aaron abang abba abbu abena abi abla abuela abuelo achieng ada adam ade adik adrian agent agus ajji akira akka akua alan albert alejandra alejandro alessandro alessia alex alexander alexandra alexis alfred alice alicia alina alisa
alison allan ama amanda amber amca amelia amina amma ammi ammo amy ana anastasia anders andre andrea andreas andrei andres andrew andrzej andy angel angela angelo anh anita anja anna anne annie anthony antoine anton antonio anya
appa april arjun arnel arnold arthur artur ashley astrid ate audrey aurora austin axel ayah ayu azizam baba babbo babe baby bae bambang bapak baraka barbara bart beata beatrice beatriz ben benjamin bernard bernd beta beth beti
bettina bhabhi bhai bhaiya bianca bill billy bjorn bogdan bola bongani boris boss brandon brenda brian bridget bro broker bruce bruno bryan bu bua buddy budi caleb camila camille carl carla carlos carmen carol carolina caroline
catherine cathy cecilia cedric celine cesar chacha chachi charles charlie charlotte chechi chef chen chetta chidi chief chioma chloe chris christian christina christine christoph christopher church cik cindy claire clara claude
claudia cleaner coach colin connor cook cristian cristina curtis cynthia dad dadi damian daniel daniela danny darling darren david dawn dayi debbie deborah dede denis denise dennis derek dewi dian diana diane didi diego dieter
dimitri dirk dmitri dmitry doctor dominic dominik don donald donna dora doris dorothy doug douglas dr driver duc duncan dung dylan ed eddie edgar edith eduardo edward eileen elaine eleanor electrician elena elias elisa elisabeth
elizabeth ella ellen elsa elvira emeka emil emilia emily emma eric erica erik erika erin ernest ernesto esther eugene eva evan eve evelyn evgeny fabian fabio farai federico felipe felix femi ferdinand fernanda fernando fiona flora
florence florian frances francesca francesco francis francisco franck francois frank frankie franz fred frederic frederick frida friedrich friend fritz fufa gabriel gabriela gao gareth gary gavin gemma geoff george gerald gerard
gerhard gianni gilbert gina giorgio giovanni giulia giuseppe gloria gordon grace graham greg gregor gregory grzegorz guido guillaume guo gustav gustavo gym habibi habibti hai hala hannah hans hao harald harold harriet harry haruto
harvey he hector heidi heike heinz helen helena helga henri henrik henry herbert hilda hiroshi hoa holger holly home honey horst house howard hu huang hubert hugh hugo hui hung huong ian ibu igor ilona ilya ines ingrid irena irene
irina iris isaac isabel isabella ivan ivana ivy jaan jack jackie jacob jacqueline jacques jaime jake jakob james jamie jan jane janet janice jason javier jay jean jeff jeffrey jenna jennifer jenny jens jeremy jerome jerry jesse
jessica jesus jhoy jhun jill jim jimmy jing joan joanna joao joaquin joe joel joerg johan johanna john johnny joko jon jonas jonathan jordan jorge jose josef joseph josh joshua joy joyce juan juana judith judy julia julian juliana
julie julien juliet julio juma jun jurgen justin justyna kai kakak kamau karen karin karina kariuki karl karla karol karolina katarina katarzyna kate katerina kathleen kathryn kathy katia katie katja katrin katy kay kazuo keiko
keith kelly kemi ken kenji kenneth kenny kerry kevin khala khalo kim kirsten klaus knut kofi kojo konstantin kristian kristin kristina krzysztof kurt kuya kwame kyle lan landlord lara larry lars laura lauren laurent lawyer lea
leah lee lei lena leo leon leona leonardo lerato leslie lewis li liam lidia lilian lily lin linda lindiwe linh lisa liu liz liza lola lolo long lorenzo louis louise lourdes love luca lucas lucia lucie lucy luis luisa luiz lukas
lukasz luke luo lynn ma maciej maggie magnus mai maid maja makcik malcolm mama maman mami mamma mamu mandy manfred manuel manuela marc marcel marcela marcelo marcia marcin marco marcos marcus margaret margarita maria mariam
mariana maricel marie marilyn marina mario marion marisa marites mark markus marta martha martin martina mary mas mate mateo mateusz mathias mathieu mathilde matt matteo matthew matthias maureen maurice mauricio mauro max maxim
maxime mbak megan mei melanie melissa mia michael michaela michal michel michele michelle miguel mihai mike mikhail mila milan milena miles milos min ming minh mira miriam mitchell mohan moises mom monica monika morgan moritz
morten mum mutti mwangi mylove myriam nadia nadine nam nanay nancy nani nanny naoko naomi natalia natalie natasha nathalie nathan neema neighbor neighbour neil nelson nestor ngozi nick nicola nicolas nicole nigel nikita niklas
nikolai nikos nina nine njeri noah noel nomsa nonna nonno nora norbert norma norman nur nurse obi office oksana ola olaf ole oleg olena olga oliver olivia olivier oma omar omi opa opi oscar otieno otto owen paati pablo pak pakcik
pamela paola paolo papa papi pascal pat patricia patricio patrick patrik paul paula paulina pauline paulo pavel pawel pedro peggy penny per pete peter petr petra phil philip philipp philippe phillip phuong pierre pietro ping piotr
plumber polina putri qiang rachel rafael rafal rainer ralf ralph ramon randy raquel raul ray raymond rebecca regina reinhard renata renate rene ricardo richard rick rina rita rizky rob robert roberto robin rodel rodrigo roger
roland rolf roman ronald ronnie rosa rosario rose rosemary ross rowena roy ruben rudolf rui russell rutendo ruth ryan sabine sabrina sakura sally salvador salvatore sam samantha samuel sandra sandy sara sarah sasha satoshi school
scott sean sebastian segun serena serge sergei sergey sergio seth shane shannon sharon shaun sheila shirley silke silvia simon simona simone sipho sis siti sofia sofie sola somchai somsak son sonia sonja sophia sophie sri stacy
stan stanislav stefan stefania stefano steffen stella stephan stephane stephanie stephen steve steven stuart sue sun sunshine susan susana susanne suzanne sven svetlana sweetheart sylvia sylvie takashi tamara tania tanja tanya
tara tata tatay tatenda tati tatiana tatta teacher ted tenant tendai teresa terry teyze thabo thanh thao thatha thea themba theo theodor theresa thierry thomas thorsten tim timothy tina tita tito tobias todd tom tomas tomasz tommy
toni tony torsten tracy trang travis trevor tristan troy tuan tunde tyler ulrich ulrike umma ummi ursula uwe valentin valentina valeria valerie vanessa vasile vasily vati vera vernon veronica veronika vicky victor victoria viktor
viktoria vincent vincenzo viola violeta virginia vitor vivian vlad vladimir volker walter wambui wanda wang wanjiru warren wati wayne wei wendy werner wilhelm will william willy winston wolfgang work wu xavier xin xu yaba yan yana
yang yann yannick yaw yemi ying yoko yolanda yong yu yuki yulia yumma yuri yves yvonne zanele zawadi zhang zhao zhou zhu zoe zofia zoltan zuzana
`.trim().split(/\s+/));

/**
 * "BancaSella", "BankMed", "PrimaBanka", "BANKNIZWA", "AB Bank", "بنك مصر", "Голомт банк", "PayPay銀行": the word for a bank is a
 * part of the name, and nobody is saved so. "My bank" in any language, "Bankole" and "Anna Bank" are none of these.
 */
const HOLDS_THE_WORD = [
  /^(?:Banc[oa]|Bank[ao]?|Banque|Pank)(?:of|Of|de|De|di)?(\p{Lu}[\p{L}\p{N}]+)$/u, /^(?:BANC[OA]|BANKA?|BANQUE)(\p{Lu}{2,})$/u,
  /^(?=.*\p{Ll})(\p{Lu}[\p{L}\p{N}]+)(?:Bank[ao]?|Banc[oa]|Banque|Pank|Pankki)$/u, /^(\p{Lu}{2,})(?:BANKA|PANK)$/u, /^([\p{Lu}\p{N}&]{2,4})\s(?:Bank|BANK|Banka|BANKA|Pank|Pankki)$/u,
  /^(?:بنك|مصرف|بانک|بانك)\s+(\p{L}[\p{L}\p{M}\s]+)$/u, /^([\p{L}\p{M}]+)(?:\s|-)?(?:банк|Банк|БАНК)$/u, /^(?:Банк|БАНК)\s+(\p{L}+)$/u, /^([\p{L}\p{N}]{1,10}?)(?:銀行|银行|은행|뱅크|カード|카드)$/u,
];
/** "My bank", "Food bank", "Power bank": what somebody calls theirs, and no bank at all. */
const NO_BANK = /^(?:my|our|the|new|old|mi|mio|meu|ma|mon|mein|moj|moja|мой|наш|моя|мій|мая|миний|манай|менің|حسابي|بطاقتي|من|ما|我的|私の|내|우리집|food|blood|power|piggy|data|job|memory|eye|milk|seed|sperm|toy|river|west|time|ole|im|er|s|ing)$/iu;
const isCalledABank = (name: string): boolean => HOLDS_THE_WORD.some((shape) => {
  const rest = shape.exec(name)?.[1].trim();
  return !!rest && !NO_BANK.test(rest) && !PEOPLE.has(rest.toLowerCase()) && !namesAPerson(rest);
});

/** "kasikornbank", and "Kasikornban", the eleven letters a header holds: no town, shop or word is called a bank. */
const CALLED_BANKS: ReadonlySet<string> = new Set([...SHARED_NAMES].filter((name) => /\p{L}{3}ban[ck]/u.test(name)));

const spokenWords = (text: string): string => ` ${text.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).join(' ')} `;

let appNames: ReadonlySet<string> | null = null;
/** Whether the name is on one of the lists, and not only made of a word like "bank". */
const isListed = (name: string): boolean => {
  appNames ??= new Set(FINANCE_APP_NAME_RULES.knownNames.map(lettersOf));
  const letters = lettersOf(name);
  return TEXT_HEADERS.has(letters) || appNames.has(letters) || CALLED_BANKS.has(letters) || (letters.length === 11 && [...CALLED_BANKS].some((bank) => bank.startsWith(letters)));
};

const isAlsoAPerson = (name: string): boolean => ALSO_A_PERSON.has(lettersOf(name));
/** "Dave: you spent …", "[Chase] …". */
const opensWith = (name: string, text: string): boolean => {
  const told = text.trim().toUpperCase(), header = name.toUpperCase();
  // "BGL BNP" over "BGL BNP PARIBAS: Bargeldabhebung …": the rest of its name.
  return [`${header}:`, `[${header}]`, `【${header}】`].some((opening) => told.startsWith(opening)) ||
    (name === header && /\s/.test(header) && told.startsWith(`${header} `) && /^[\p{Lu}\p{N}&.'’ -]{2,24}:/u.test(text.trim().slice(header.length)));
};
/** "Your Chase card", "using your Maya wallet", "Your JumbeID": what a bank gave the reader carries its name. */
const givesItsName = (name: string, text: string): boolean =>
  new RegExp(String.raw`(?<!\p{L})your\s+${name.replace(/[.*+?^$()[\]{}|\\/]/g, '\\$&')}(?:\s?ID|\s+(?:\p{L}+\s+){0,2}?(?:cards?|account|wallet|balance|debit|credit|savings|checking|app))(?!\p{L})`, 'iu').test(text);

/** "On my Visa card ending 4821": whoever writes so tells of a card of their own. A bank says "your". */
const A_WRITERS_OWN = new RegExp(String.raw`(?<![\p{L}\p{M}])(?:my\s+(?:\p{L}+\s+){0,2}?(?:cards?|accounts?|wallet|bank|visa|mastercard|balance)|mein(?:e[rmn]?)?\s+(?:\p{L}+\s+)?\p{L}*(?:karte|konto)|m(?:a\s+carte|on\s+compte)|mi\s+(?:tarjeta|cuenta|billetera)|(?:mia\s+carta|mio\s+conto)|meu\s+cart[ãa]o|minha\s+(?:conta|carteira)|mijn\s+(?:kaart|pas|rekening)|moj(?:a|ej|ą)\s+kart\p{L}*|moj(?:e|ego)\s+kont\p{L}*|мо(?:я|ей|ю)\s+карт\p{L}*|kart[ıi]mdan|hesab[ıi]mdan|(?:kartu|rekening)\s+(?:saya|aku|gue)|بطاقتي|حسابي|محفظتي)(?!\p{L})`, 'iu');
const readHere = () => ({ country: worldCountry(getActiveCountry(), pinnedLedgerCurrencyCode()), ledgerCurrency: pinnedLedgerCurrencyCode() });
/** "From account 22110AB": digits that end in letters are no card's, and an account's all the same. */
const ACCOUNT_IN_LETTERS = /(?<!\p{L})(?:from|to|your)\s+account\s+\d{4,}[A-Z]{1,3}(?![\p{L}\p{N}])/u;
/** The reader's own card, account or balance: friends tell of payments too, and sign with their name, but not with these. */
export const tellsOwnAccount = (text: string): boolean => !A_WRITERS_OWN.test(text) && (worldNamesOwnAccount(text, readHere()) || ACCOUNT_IN_LETTERS.test(text));
/** A notice that tells its reader who paid, or that it reached the reader's own account, under a title that is no person's name. */
export const tellsReaderOfMoney = (text: string, title: string): boolean => !A_WRITERS_OWN.test(text) && !namesAPerson(title) && !spokenWords(title).split(' ').some((word) => PEOPLE.has(word)) && worldTellsReader(text, readHere(), title);
const provesItsName = (name: string, text: string): boolean => {
  const spoken = name.replace(/[^\p{L}\p{M}\p{N}&'’._ -]+/gu, '').trim();
  return spoken !== '' && (opensWith(spoken, text) || givesItsName(spoken, text) || (spokenWords(text).includes(spokenWords(spoken)) && tellsOwnAccount(text)));
};
/** For a name that people have too: "Maya: I paid £12.50 with my Visa card" opens with the name, and no bank wrote it. */
const banksOwnWords = (name: string, text: string): boolean => !A_WRITERS_OWN.test(text) && (provesItsName(name, text) ||
  // "… sent you TSh20,000 to your M-Pesa wallet using NALA": the service tells of itself.
  (name === name.toUpperCase() && new RegExp(String.raw`(?<!\p{L})(?:using|via|with|through|by)\s+${name.replace(/[.*+?^$()[\]{}|\\/]/g, '\\$&')}(?!\p{L})`, 'u').test(text) && /(?<!\p{L})your(?!\p{L})/iu.test(text)));
/** "Ruya" and "Zand" are banks, and people: a text of theirs that shows neither an account of the reader's nor the bank's name. */
export const couldBeAPerson = (sender: string, text: string): boolean => isAlsoAPerson(sender) && !tellsOwnAccount(text) && !banksOwnWords(sender, text);

/** "Banco de Bogota: Retiro por …", "[Chase] …", "بلو" on a line of its own: the bank's name the text opens with. */
const OPENING = /^\s*[【[(（]?\s*([^\n:：\]】)）]{2,40}?)\s*(?:[:：\]】)）]|\n|\s-\s)/u;
/** "[Web발신]" is the Korean network's own mark on a business text, and "삼성5590승인취소", "[KB]10/12" the card company behind it. */
const KOREAN_OPENING = /^\s*(?:\[Web발신\]\s*)?[[(【]?\s?(?:삼성|신한|현대|롯데|하나|우리|국민|KB|농협|NH|비씨|BC|씨티|카카오|토스|케이|기업|IBK|수협|광주|전북|제주|신협|우체국|새마을|SC제일)(?:국민|농협)?(?:카드|체크|신용|은행|뱅크|페이)?(?:\s?[)\]】]|\s?[([]?\d{4}|\s)/u;
/** "Audi" for Bank Audi, "Kotak" for Kotak Bank: a bank's own name with the word left out. */
const isBanksName = (name: string): boolean => {
  const letters = lettersOf(name);
  return letters.length > 2 && (isListed(name) || CALLED_BANKS.has(`bank${letters}`) || CALLED_BANKS.has(`${letters}bank`));
};
/** "UBA Alert:", "Chase acct 6226:", "Discover Card:", "Davivienda informa:": what stands behind the name in front of the text. */
const BEHIND_ITS_NAME = /\s+(?:alerts?|credit\s+card|debit\s+card|cards?|sms|info|notification|notice|message|msg|(?:acct|account|a\/c|card)\s*[*xX.]*\d{3,6}|(?:(?:le|te|les|ti|vi|vous|lhe|v[áa]s|you|sie)\s+)?(?:informa|informe|avisa|comunica|notifica|informs?(?:\s+you)?|notifies(?:\s+you)?|informiert(?:\s+sie)?|meldet|informuje|informeaz[ăa]|informeert|informerer|informerar|tiedottaa|informon|bildirir|bilgilendirir|информирует|сообщает|уведомляет|інформує|повідомляє|обавештава|обавестува))\s*$/iu;
/** "La billetera Devolvimos $460.45 …", "Nequi Recibiste …": the name, and at once the sentence. */
const BARE_OPENING = /^\s*(\p{Lu}[\p{L}\p{M}\d&]{2,20}(?:\s\p{Lu}[\p{L}\p{M}\d&]{1,20}){0,2}?)\s+(?=\p{Lu}[\p{Ll}\p{M}])/u;
export const opensWithABank = (text: string): boolean => {
  const name = OPENING.exec(text)?.[1];
  if (!name) { const bare = BARE_OPENING.exec(text)?.[1]; return (!!bare && isFinanceAppName(bare)) || KOREAN_OPENING.test(text); }
  const bare = name.replace(BEHIND_ITS_NAME, '');
  // "Airtime recharge credit" above a figure is a heading; "Faysal Bank" is a name.
  return isFinanceAppName(name) || hasUniversalInstitutionSender(name) || isBanksName(name) || (bare !== name && isBanksName(bare)) || KOREAN_OPENING.test(text);
};
/** "Thank you for banking with Faysal Bank", "Merci d'utiliser MTN MoMo", "… -KVB", 'ПАО "Почта Банк"': the bank signs at the end. */
const THANKS = /(?:thank(?:s|\s+you)\s+for\s+(?:banking|using|choosing|being)\s*(?:with|at)?|merci\s+(?:d['’]utiliser|d['’]avoir\s+choisi)|gracias\s+por\s+(?:usar|utilizar|preferir|elegir)|obrigad[oa]\s+por\s+(?:usar|utilizar|escolher)|terima\s+kasih\s+(?:telah\s+)?menggunakan|asante\s+kwa\s+kutumia|شكرا\s+(?:لاستخدامكم?|لاختياركم?))\s+(?:the\s+)?([\p{L}\p{M}&.'’ -]{2,32})/iu;
const SIGNED_BELOW = /(?:[-–—~|\n]\s?|["«„“]\s?|[.!]\s+)([\p{L}][\p{L}\p{M}\d&.'’ -]{1,28}?)["»”“]?\s*[.!]?\s*$/u;
/** "AB1CD2EF3G Confirmed.": the wallet's own number of the payment, in front of the text. */
const WALLET_CODE = /^\s*(?=[A-Z\d]*\d)(?=[A-Z\d]*[A-Z])[A-Z\d]{8,17}[\s.:,-]{0,3}(?:[Cc]onfirmed|CONFIRMED|[Cc]ompleted|[Ii]methibitishwa|[Cc]onfirmado|[Cc]onfirm[ée])(?!\p{L})/u;
/** A payment system by its name, which a friend may write too, beside the number a payment was booked under. */
const RAIL = /(?<!\p{L})(?:upi|imps|neft|rtgs|nach|instapay|pesonet|pesalink|zelle|interac|pix|spei|bizum|swish|vipps|mobilepay|twint|blik|paynow|promptpay|duitnow|qris|bi-?fast|napas|cliq|aani|fawri\+?|sarie|ipn|fps|bkash|nagad|m-?pesa|momo|mobile\s?money|airtel\s+money|orange\s+money|сбп|sinpe|transfiya|nequi|daviplata|yape|plin|pago\s?m[oó]vil\p{L}*|sepa)(?!\p{L})/iu;
const BOOKED_UNDER = /(?<!\p{L})(?:ref(?:erence)?|txn|trx|trans(?:action)?|tid|utr|rrn)(?:\s?(?:no|num(?:ber)?|id))?\.?\s?[:#.]?\s?(?=[A-Z\d-]*\d)[A-Z\d-]{5,}/iu;
/** "تاريخ العملية 11-10-26 21:47، رقم العملية 000000123456": the day and the number under which a wallet itself booked the payment. */
const BOOKED_ON = /تاريخ\s+العملي[ةه](?!\p{L})/u;
const BOOKED_AS = /رقم\s+العملي[ةه](?!\p{L})[\s.:#]*\d{8,}/u;
/** "KCB Quick Loan": the bank's name, and which of its services writes. */
const ITS_SERVICE = /\s+(?:(?:fast|quick|easy|instant|personal)\s+)?(?:loans?|cards?|mobile|app|pay|wallet|alerts?|team|support|services?|banking)$/iu;
/** "Thank you for banking with us": whoever says so is a bank. */
const BANKED_WITH_US = /(?<!\p{L})(?:thank(?:s|\s+you)\s+for|we\s+appreciate\s+(?:you|your))\s+banking\s+with\s+us(?!\p{L})/iu;
/** "Dated value", "your account with us", "never share your OTP": the words of a bank to its customer. */
const BANKS_WORDS = /\bvalue\s+date\b|\baccount\s+with\s+us\b|حساب(?:ك|كم)\s+لدينا|\b(?:do\s+not|don['’]?t|never)\s+share\s+(?:your\s+)?(?:otp|pin|password|cvv)\b/iu;
/** Someone who wants to be rung up: no bank asks for it beside money that has arrived. */
const RING_US = /\b(?:call|dial|contact|whats?app|text|reply)\b[^.\n]{0,30}?\+?\d[\d\s().-]{8,}\d/iu;
/**
 * An old iPhone message never says who sent it, and the tray for questions holds fifty. What only a bank or a wallet
 * writes stands in for the sender: its name in front or below, the wallet's own number of the payment in front, a payment system
 * beside the number a payment was booked under. A shop's receipt, a friend and most lures have none of these.
 */
export const speaksForItsBank = (text: string): boolean => {
  if (A_WRITERS_OWN.test(text)) return false;
  if (opensWithABank(text) || WALLET_CODE.test(text)) return true;
  // "service@zkb.ch Your card was credited": the bank's own mail address, and "your BAHL A/C", its name on the account.
  const mail = /^\s*[\w.-]+@(?:[\w-]+\.)*([\w-]{3,})\.[a-z]{2,}\s/iu.exec(text)?.[1];
  if (mail && isBanksName(mail)) return true;
  const given = /(?<!\p{L})your\s+((?:[\p{Lu}\d][\p{L}\d&.'’-]*\s+){1,3})(?:a\/c|account|acct|card|credit|debit|savings|current|wallet)(?!\p{L})/u.exec(text)?.[1];
  if (given && isBanksName(given)) return true;
  const thanked = THANKS.exec(text)?.[1].split(/\s+/).slice(0, 4) ?? [];
  if (thanked.some((_, at) => isBanksName(thanked.slice(0, at + 1).join(' ')))) return true;
  const below = SIGNED_BELOW.exec(text)?.[1];
  if (below && (isBanksName(below) || isFinanceAppName(below) || (ITS_SERVICE.test(below) && isBanksName(below.replace(ITS_SERVICE, ''))))) return true;
  if ((BOOKED_ON.test(text) && BOOKED_AS.test(text)) || BANKED_WITH_US.test(text)) return true;
  return RAIL.test(text) && BOOKED_UNDER.test(text);
};
/** The same for money that came in, which the row asks about: a bank's words to its customer or a reference are enough, a number to ring is not. */
export const bankTellsOfMoney = (text: string): boolean => !RING_US.test(text) && !A_WRITERS_OWN.test(text) && (speaksForItsBank(text) || BANKS_WORDS.test(text) || RAIL.test(text) || BOOKED_UNDER.test(text));
/** "autorización de consumo en el establecimiento …", "Compra aprovada no MEUCARTAO …": how the one who issued the card tells of it. A shop says "your order". */
const ISSUERS_WORDS = /(?<!\p{L})(?:(?:[Cc]onsumo|[Cc]ompra)\s+(?:(?:realizad|efectuad|aprobad)[oa]\s+)?en\s+el\s+(?:establecimiento|comercio)|[Cc]ompra\s+aprovada\s+n[oa]\s+(?:seu\s+|sua\s+)?(?:cart[ãa]o\s+)?\p{Lu}{4,})(?!\p{Ll})/u;
const SAYS_THANKS = /(?<!\p{L})(?:gracias|obrigad[oa]|thanks?|merci|danke|grazie|terima\s+kasih)(?!\p{L})/iu;
const ANY_ADDRESS = /https?:\/\/|(?<!\p{L})www\.|(?<![\p{L}\p{N}@.])(?:[\p{L}\p{N}-]+\.)+[a-z]{2,10}\/\S/iu;
/** "… por valor de $ 40.000 Banco de Occidente": a bank's name in the middle of the text. */
const namesABankInside = (text: string): boolean => [...text.matchAll(/(?<![\p{L}\p{N}])\p{Lu}[\p{L}\p{M}&'’.-]+(?:\s+(?:(?:de|del|do|da|of)\s+)?\p{Lu}[\p{L}\p{M}&'’.-]+){0,3}/gu)].some(([words]) => {
  const parts = words.split(/\s+/);
  return parts.some((_, from) => parts.slice(from).some((_word, more) => { const name = parts.slice(from, from + more + 1).join(' ').replace(/[.,]+$/, ''); return lettersOf(name).length > 3 && !isAlsoAPerson(name) && isBanksName(name); }));
});
/**
 * A payment told from a short code that gives no name of its own: the text has the bank's, or the words only an issuer uses. It asks for no call,
 * sends to no address and thanks for nothing, so neither a lure nor a shop's own receipt is taken for it.
 */
export const codeTellsOfACard = (text: string): boolean => !A_WRITERS_OWN.test(text) && !RING_US.test(text) && !ANY_ADDRESS.test(text) && !SAYS_THANKS.test(text) && (ISSUERS_WORDS.test(text) || namesABankInside(text));
/** "www.emiratesislamic.ae", "my.pochtabank.ru": an address under a bank's own name. */
export const isBanksHostName = (name: string): boolean => name.length > 3 && isBanksName(name);
/** What a header says of itself, and no person's name does: "TBC SMS", "NABIL_ALERT", "Ak Bars Bank". */
const SAYS_WHAT_IT_IS = /(?:^|[^\p{L}])(?:sms|alerts?|info|notif\p{L}*|online|mobile|service|bank\p{L}{0,2}|bnk|banc[oa]|banque|pankki|pank|pay|money|cash|cards?|credit|finance|wallet|банк|بنك|مصرف|بانک|كاش|باي|محفظ[ةه]|בנק)(?!\p{L})/iu;
/** "OnePay", "KBZPay", "AirtelMoney": run together with what it is, and nobody is saved like that. */
const RUN_TOGETHER = /^(?=(?:.*\p{Lu}){2})([\p{L}\p{N}]{2,})(?:Pay|PAY|Bank|BANK|Money|MONEY|Cash|CASH|Wallet|WALLET)$/u;
/** "McDonald", "DeShawn", "JoAnn", "AlSaid": two capitals, and a person all the same. */
const PEOPLES_CAPITALS = /^(?:Mc|Mac|De|Di|Du|Da|La|Le|Van|Von|O['’]?|Jo|Mary|Ann?a?|Jean|Abd(?:ul|el)?|Al|El|Bin)\p{Lu}\p{Ll}+$/u;
/**
 * A sender on no list, under a name no person is saved by: capitals ("BOSL", "VTB24"), two words run together
 * ("BcoBogota", "CrediMax"), or a word for what it is.
 */
const looksLikeAHeader = (full: string): boolean => {
  // "BelVEB24.BY": with the address of its site.
  const name = full.replace(/(?<=[\p{L}\p{N}]{3})\.\p{L}{2,3}$/u, '');
  if (namesAPerson(name) || name.toLowerCase().split(/[^\p{L}\p{M}]+/u).some((word) => PEOPLE.has(word))) return false;
  if (SAYS_WHAT_IT_IS.test(name)) return true;
  if (!/^[\p{L}\p{N}._&+-]{2,15}$/u.test(name)) return false;
  return /^\p{Lu}[\p{Lu}\p{N}._&+-]+$/u.test(name) || (!PEOPLES_CAPITALS.test(name) && /\p{Ll}\p{Lu}|\p{Lu}{2}\p{Ll}|\p{L}_\p{L}/u.test(name));
};
/**
 * The last question, for a sender nobody has listed: the text shows the reader's own card, account or balance, and the name
 * is one a bank could write under. Everyone else a phone hears from is asked about.
 */
const writesAsABank = (name: string, text: string): boolean => {
  if (!tellsOwnAccount(text)) return false;
  const letters = lettersOf(name), told = text.trim().toUpperCase(), header = name.toUpperCase();
  // "Raiffeisenb", "Promsvyazba": a header holds eleven letters.
  const cut = letters.length >= 9 && [...TEXT_HEADERS, ...SHARED_NAMES].some((listed) => listed.length > letters.length && listed.length <= letters.length + 8 && listed.startsWith(letters));
  if (SHARED_NAMES.has(letters) || cut || isListed(name.replace(/^(?:b|bk|bank|bco|banco)[. _-]+/i, ''))) return true;
  // "Home Credit Bank": the name on the list, with the word behind it.
  if (/\s/.test(name) && (SHARED_NAMES.has(lettersOf(name.replace(BANK_WORD, ' '))) || SHARED_NAMES.has(letters.replace(/bank$/, '')) || (name === header && opensWith(name, text)))) return true;
  // "Bank", "My Bank", "Raj Bank", "Bank Manager": a contact's name, until the text shows an account and what is left on it.
  const saved = NO_BANKS_NAME.test(name) || (/\s/.test(name) && name !== header && SAYS_WHAT_IT_IS.test(name));
  if (saved && !worldNamesWholeAccount(text, readHere()) && !opensWithABank(text)) return false;
  if (NO_BANKS_NAME.test(name)) return true;
  if (!looksLikeAHeader(name)) return false;
  // Two letters are somebody's initials as well.
  return letters.length > 2 || opensWithABank(text) || worldNamesWholeAccount(text, readHere()) || opensWith(name, text) || told.endsWith(`-${header}`) || told.endsWith(`- ${header}`);
};

const homeNames = new Map<string, ReadonlySet<string>>();
const CALLED_BANK = /(?<!\p{L})(?:bank\p{L}{0,2}|banc[oa]|banque|банк\p{L}?|بنك|مصرف|בנק)(?!\p{L})/giu;
const isAtHome = (name: string): boolean => {
  const country = getActiveCountry() ?? '';
  if (!homeNames.has(country)) homeNames.set(country, new Set((AT_HOME[country] ?? '').split(' ').filter(Boolean)));
  const names = homeNames.get(country)!; const whole = lettersOf(name);
  // "Alta banka", "Berhan_Bank": the list has the name alone.
  const bare = lettersOf(name.replace(CALLED_BANK, ' '));
  return names.has(whole) || (bare !== whole && bare.length > 1 && names.has(bare));
};
/** "Equity Ug", "BSPFiji", "ABSA_KENYA", "UOBSG": a bank's name with the reader's country behind it. */
const COUNTRY_ENDINGS: Readonly<Record<string, string>> = {
  KE: 'kenya', UG: 'uganda', TZ: 'tanzania', RW: 'rwanda', BI: 'burundi', GH: 'ghana', NG: 'nigeria', ZM: 'zambia', ZW: 'zimbabwe|zim', MW: 'malawi', BW: 'botswana', NA: 'namibia',
  MZ: 'moz|mocambique', AO: 'angola', SN: 'senegal', ML: 'mali', CI: 'civ', BJ: 'benin', TG: 'togo', NE: 'niger', BF: 'burkina', GN: 'guinee', CM: 'cameroun|cam', GA: 'gabon', CG: 'congo', CD: 'rdc|drc',
  MG: 'madagascar', MU: 'mauritius', SC: 'seychelles', EG: 'egypt|eg', JO: 'jordan', LB: 'lebanon', IQ: 'iraq', LY: 'libya', TN: 'tunisie', DZ: 'algerie', MA: 'maroc', QA: 'qatar', KW: 'kuwait', BH: 'bahrain', OM: 'oman',
  FJ: 'fiji', PG: 'png', WS: 'samoa', TO: 'tonga', VU: 'vanuatu', MT: 'malta', AL: 'albania', CY: 'cyprus', GB: 'uk', IE: 'ireland', MY: 'malaysia', TH: 'thai|thailand', PK: 'pakistan', LK: 'lanka', NP: 'nepal', JM: 'jamaica',
};
const withoutItsCountry = (name: string): string | null => {
  const country = getActiveCountry(); if (!country) return null;
  const rest = new RegExp(String.raw`^(.{2,}?)[\s_-]?(?:${country}${COUNTRY_ENDINGS[country] ? `|${COUNTRY_ENDINGS[country]}` : ''})$`, 'iu').exec(name)?.[1];
  return rest && lettersOf(rest).length > 1 ? rest : null;
};
/** How a bank speaks to its customer, "You have sent …", "your wallet", "nasabah Yth.": a friend says "I" and "you" the other way round. */
const TO_THE_READER = /(?<![\p{L}\p{M}])(?:your|dear|customer|ihre?[rmns]?|votre|usted|anda|nasabah|yth|pelanggan|quý khách|iyong|আপনার|आपका|आपके|आपकी|तपाईंको|חשבונך|حسابك|حسابكم|محفظتك|محفظتكم|عميلنا|عزيزي|حساب شما|ваш\p{L}*|сіздің|сиздин|sizning|sizin|yako|wako)(?![\p{L}\p{M}])|(?:^|[.!\n])\s*you(?:['’]?ve|\s+have)?\s+(?:just\s+)?\p{L}{3,}/iu;
/** "I sent you", "aku transfer", "ich hab", "ko na": the writer tells of themselves. */
const TELLS_OF_THEMSELVES = /(?<![\p{L}\p{M}'’])(?:i|i['’](?:ve|m|ll|d)|me|my|we|ich|hab|mir|mein\p{L}*|je|j['’]ai|moi|mon|ma|yo|he|eu|io|ho|aku|saya|gue|gw|udah|ako|ko|mình|em|anh|chị|я|мне|мен|men|ben|bana|انا|أنا|من|মই|আমি|मैंने|मैले|אני|mimi|nime\p{L}*|nili\p{L}*)(?![\p{L}\p{M}])/iu;
/** A bank under its own name in its own country. A name people have too ("Maya", "Jago") needs more than a payment told. */
const writesAtHome = (name: string, text: string): boolean => {
  if (!isAtHome(name) || A_WRITERS_OWN.test(text)) return false;
  const person = isAlsoAPerson(name) || PEOPLE.has(lettersOf(name)) || namesAPerson(name);
  return !person || tellsOwnAccount(text) || opensWithABank(text) || (!TELLS_OF_THEMSELVES.test(text) && (BOOKED_UNDER.test(text) || TO_THE_READER.test(text)));
};

export function isFinanceTextSender(sender: string, text: string): boolean {
  // Hong Kong's banks register theirs with a "#": "#HSBC".
  const name = sender.trim().replace(/^#/, '');
  if (writesAtHome(name.replace(ITS_ALERTS, ''), text)) return true;
  // "STERLING" over "Acct: 007****913 … Avail Bal: NGN91,402.36": a header, with the digits and the balance no friend knows.
  if (isAlsoAPerson(name)) return banksOwnWords(name, text) || (!A_WRITERS_OWN.test(text) && (opensWithABank(text) || (/^\p{Lu}[\p{Lu}\p{N}]+$/u.test(name) && worldNamesWholeAccount(text, readHere()))));
  if (INDIAN_ADVERT.test(name) || NO_NAME_AT_ALL.test(name)) return false;
  if (hasUniversalInstitutionSender(name) || INDIAN_HEADER.test(name)) return true;
  const digits = name.replace(/\D/g, '');
  // A short code, or a number only a company can have: 1-800, 1588-0000, 106….
  // "1801801" is a bank's in Kuwait: seven or eight digits with no "+" need the reader's own account beside them.
  // "+263164" is EcoCash: no telephone number is that short, with its country in front.
  if (/^\+?[\d\s().-]+$/.test(name)) return /^\+?\d{3,6}$/.test(name) || (digits.length > 8 ? !isPrivateNumber(name) : /^1[5-9]\d{6}$/.test(digits) || (/^\d{7,8}$/.test(name) && tellsOwnAccount(text)));
  if (!/\p{L}/u.test(name) || name.includes('@')) return false;
  if (NO_BANKS_NAME.test(name)) return writesAsABank(name, text);
  if (isListed(name) || LOCAL_BANK.test(name) || isCalledABank(name) || (SHARED_NAMES.has(lettersOf(name)) && givesItsName(name, text))) return true;
  const [alerting, atHome] = [name.replace(ITS_ALERTS, ''), name.replace(ITS_COUNTRY, '')];
  if ([alerting, isAlsoAPerson(atHome) ? name : atHome].some((bank) => bank !== name && (isListed(bank) || hasUniversalInstitutionSender(bank)))) return true;
  const bare = withoutItsCountry(name);
  if (bare && !isAlsoAPerson(bare) && (isListed(bare) || SHARED_NAMES.has(lettersOf(bare)) || hasUniversalInstitutionSender(bare))) return true;
  if (financeName(name) !== null) {
    if (/\s/.test(name)) {
      const bare = name.replace(BANK_WORD, ' ').trim();
      return (bare.length > 1 && !isAlsoAPerson(bare) && (isListed(bare) || hasUniversalInstitutionSender(bare))) || provesItsName(name, text) || opensWith(bare, text) || writesAsABank(name, text);
    }
    // "KCBBANK" and "Hillbank" may be banks, "Bankole" is a person. Scripts without capitals have no such names for people.
    return name.toUpperCase() === name.toLowerCase() || (RUN_TOGETHER.test(name) && !PEOPLE.has(RUN_TOGETHER.exec(name)![1].toLowerCase()) && !NO_BANK.test(RUN_TOGETHER.exec(name)![1])) || (/\p{Lu}.*\p{Lu}|(?:bank|pay|money|cash|wallet)\W?$/u.test(name) && tellsOwnAccount(text)) || provesItsName(name, text) || writesAsABank(name, text);
  }
  if (writesAsABank(name, text)) return true;
  // "KB Skopje" over "Komercijalna banka: … karticka *8630 … Raspolozlivo 18.734,00 MKD": it signs as a bank and shows the reader's own card.
  if (opensWithABank(text) && worldNamesWholeAccount(text, readHere()) && !A_WRITERS_OWN.test(text) && !namesAPerson(name) && !name.toLowerCase().split(/[^\p{L}\p{M}]+/u).some((word) => PEOPLE.has(word))) return true;
  // "BNKX: Card payment …", "… -BNKX": the text gives the same name as its own. People are saved in capitals too: "MUM", "JB".
  if (!/^(?=(?:.*\p{Lu}){2})[\p{L}\d._-]{2,11}$/u.test(name)) return false;
  // "Payment of PKR 6,400.00 is received for your FBL Card".
  if (givesItsName(name, text)) return true;
  const told = text.trim().toUpperCase(), header = name.toUpperCase();
  return (opensWith(name, text) || told.endsWith(`-${header}`) || told.endsWith(`- ${header}`)) && tellsOwnAccount(text);
}
