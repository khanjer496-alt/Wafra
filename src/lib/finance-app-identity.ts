/**
 * Whether an installed app is the person's bank, card or wallet, judged from
 * the name Android itself shows for it. The notification's own words are never
 * asked: any app can write "your account was debited".
 *
 * A match lets a finished payment that the parser read with confidence be added
 * without asking first. Every other app's alerts wait in Review until the
 * person confirms one, so an app missing here costs one tap, never a payment.
 */
import { hasUniversalInstitutionSender } from '@/lib/alert-institution-grammars';
import { getActiveCountry } from '@/lib/country';
import { APPS_AT_HOME } from '@/lib/finance-apps-at-home';
import { detectLaunchMarketFromSender } from '@/lib/markets';
import { namesAPerson } from '@/lib/person-name';
import { AT_HOME } from '@/lib/text-sender-at-home';

/**
 * Phone wallets whose payment alert reports a tap that went through, by exact
 * package: the label is in the phone's language, the name here is not.
 */
export const WALLET_TAP_APPS: ReadonlyMap<string, string> = new Map([
  ['com.google.android.apps.walletnfcrel', 'Google Wallet'],
  ['com.samsung.android.spay', 'Samsung Wallet'],
]);

/** "Bank" in the languages of the world, alone or inside a name ("VeloBank", "三菱UFJ銀行", "Halkbank"). */
const BANK_IN_NAME = /bank|banque|sparkasse|spo[rř]itel|hranilnic|[sš]tedionic|штедионица|штедилница|спестовна|cooperativa\s(?:de\s)?(?:ahorro|cr[eé]dito)|caja\s(?:de\sahorros?|municipal|rural)|caixa\s(?:econ[oô]mica|geral|rural)|cassa\s(?:di\srisparmio|rurale|centrale)|building\ssociety|micro\s?finan|(?<!\p{L})sacco(?!\p{L})|takar[eé]k|caisse|fcu(?!\p{L})|\scu$|(?:^|[^\p{L}])banc[oa]|pankki|(?:^|[^\p{L}])pank(?!\p{L})|банк|бонк|银行|銀行|은행|뱅크|뱅킹|ธนาคาร|ngân hàng|بنك|مصرف|بانک|बैंक|ব্যাংক|வங்கி|බැංකු|בנק|τράπεζα|ბანკ|բանկ|ባንክ/iu;
const MONEY_IN_NAME = /(?:^|[^\p{L}])(?:finance|financial|finans|cr[eé]dit[oi]?|cards?)(?!\p{L})|(?:pay|money|cash)(?!\p{L})|\bpay(?:pal|lah)|credit\s?union|mobile\s?money|wallet|c[üu]zdan|carteira|billetera|monedero|portfel|pen[ěe]?[žz]enka|pe[ňn]a[žz]enka|portafoglio|pl[åa]nbok|lommebok|dompet|гаманець|кошел[её]к|финанс|支付|錢包|钱包|信用卡|カード|ペイ|ウォレット|카드|페이|월렛|محفظ[ةهت]|ناس والت|يمن والت|كاش|کیف پول|пэй(?!\p{L})/iu;
/**
 * Names that carry one of those words and hold no money of their own: games, places, shops, and apps that repeat
 * what other banks report (Rocket Money, Money Lover), whose alert would be the same payment a second time. A place
 * or a pastime spoils the name only where no bank stands in it: "Park National Bank", "Bridgewater Bank".
 */
const OTHER_BUSINESS = /(?<!\p{L})boost\s*mobile|(?<!\p{L})discover\s+(?!(?:card|bank|mobile|financial|it)(?!\p{L}))|(?:river|bur|south|mill|snow|fair|fruit)bank|bank(?:stown|sy|rate)(?!\p{L})|(?:rocket|monarch|copilot|lunch)\s*money|credit\s*(?:karma|sesame|wise|score|scan|strong|report)|clear\s?score|experian|money\s*(?:forward|tree|view|control|dashboard|lover|patrol)|マネーフォワード|マネーツリー|(?<!\p{L})bankin(?!\p{L})|linxo|finanz(?:guru|blick)|(?<!\p{L})outbank(?!\p{L})|star\s?money|banking\s?4|뱅크샐러드|(?:power|blood|food|question|test|memory|piggy|word|image|seed|phone)\s*bank|bank\s*(?:exam|quiz|questions?|dictionary|calculator|monitor|manager|wallpaper|job|holiday)|nerd\s?wallet|andro\s?money|(?<!\p{L})1\s?money|(?<!\p{L})money\s?(?:pro|ok|keeper|mate|mgr|wiz|wise|flow|plus|coach|hub|note|book|log|map|plan|save[rd]?|goals?|fox|minder|sense|brilliant|watch|mentor|guard)(?!\p{L})|(?<!\p{L})money\s?\+|(?<!\p{L})(?:we|et|my|spend|smart\s?spend|daily|pocket|track|good|simple|easy|home|family)\s?money(?!\p{L})|money\s?money|cash\s?(?:book|counter|flow|track\p{L}*|count|droid|organi[sz]er|calculator)(?!\p{L})|(?<!\p{L})cashew(?!\p{L})|(?<!\p{L})toshl(?!\p{L})|(?<!\p{L})spendee(?!\p{L})|(?<!\p{L})ynab(?!\p{L})|(?<!\p{L})simplifi(?!\p{L})|empower\s?personal|(?<!\p{L})personal\s?(?:finance|capital)(?!\p{L})|(?<!\p{L})(?:manager|tracker|budget|expenses?|planner|calculator|converter|news|games?|slots?|casino|poker|solitaire|bet|betting|recipes?|scanner|maker|greeting|birthday|business\s*cards?|loyalty|playing|sim|authenticator|keyboard|launcher|wallpapers?|tycoon|simulator|robber(?:y|s)?|heist|clicker|idle|wars?|crush|panic|giraffe|lover|gift\s?cards?|passes)(?!\p{L})|^(?!.*(?:bank|banc[oa]|credit\s?union)).*(?<!\p{L})(?:calendar|earn|earning|rewards?|win|parking|park\s?pay|park|fuel|toll|taxi|flash(?!\s?money)|rush|party|score|3d|hotels?|caf[eé]s?|restaurants?|water|sports?|museum|theat(?:re|er))(?!\p{L})/iu;
/**
 * Banks, cards and wallets whose own name says none of those words. Compared
 * without spaces, case or punctuation; a country or "Mobile" may follow. Names
 * that are also everyday words ("Click", "Trust") must be the whole label.
 */
const KNOWN_NAMES = `
cashapp jazzcash zaincash orangemoney orangecash fairmoney dmoney corismoney truemoney suncash cashmobile onecash юmoney yoomoney юмани airtelmoney moovmoney tmoney
unicredit bankacreditas skrill neteller payoneer airwallex worldremit sendwave riamoneytransfer taptapsend lemfi transfergo wirex! finom! wallester paysafecard ticketrestaurant pleo! soldo! payhawk spendesk vividmoney permanenttsb kast! hebdebit
momokash kcbmpesa qwikloan ezypesa tigomoney tigocash vodafonecash telecelcash etisalatcash onemoney telecash afrimoney africellmoney qmoney wavemoney mmoney umoney smartmoney emoney mobicash mcash
surecash inwimoney virginmoney sainsburysmoney johnlewismoney moneybox! moneyfarm applecash unitelmoney maroctelecomcash mtcash baridcash myzaincash cihmoney
postofficemoney asdamoney aamoney expressomoney freemoney wizallmoney mytmoney mauritiusmytmoney flashmoney cellcmoney shopritemoneymarket moneymarket! goldmansachs
caymannational butterfield clarien banknordik betri! lgt! llb! llbmobile socredo bankguam coast360 nepalsbi fcib cibccaribbean cepac! marara
kuda moniepoint palmpay opay carbon! kcb ncbanow absa simbanking nmbmkononi bkapp dashensuperapp telebirr waafi capitec investec fnb standardbank payflex zanaco innbucks ecocash mo626
moncash natcash lajancash creand morabanc vallbanc hapoalim garantibbva smartizi multicaixaexpress baidirecto mcbjuice illicocash wavemobilemoney wave! djamo bankily masrvi mpesa halopesa tigopesa mixxbyyas mtnmomo momo
八達通 octopus! mox! livi! richart 토스 toss! kb스타알림 하나원큐 디지로카 신한sol! 신한솔! 우리won! 楽天edy モバイルsuica ゆうちょ通帳アプリ myjcb kplus scbeasy krungthainext livinbymandiri brimo jago jenius ovo! dana! bcamobile mybca maebymaybank2u maybank2u dbsdigibank trust! uobtmrw ocbc gcash bpi maya! abamobile bakong acledamobile bcelone baiduri
capitalone barclaycard chaseuk amex americanexpress pnc ally! chime! sofi varo citimobile wellsfargo chase! usaa navyfederal discover! venmo zelle tdmyspend td! cibc tangerine! simplii neo! wealthsimple koho desjardins rbc bmo eqbank
revolut wise! monzo starling! kroo! mettle! pockit! thinkmoney! suitsme! annamoney! chippercash! fimoney! kard! vybe! barclays halifax lloyds natwest santander nationwide! tsb firstdirect curve! aib ptsb ing up! macquarie westpac nab anz asb bnz afterpay klarna clearpay zip!
iko! pkobp ca24 ca24mobile mojeing gomobile george! myair raiffeisen myraiffeisen indo! jccsmart mytu fibank dsksmart nlbklik nlbklikin klikin! nlbmklik bktsmart maib piraeus mypiraeus myalpha lhv seb citadele luminor monobank privat24 пумб insync dkb comdirect traderepublic n26 meinelba twint postfinance mescomptes creditmutuel fortuneo lydia! wero sumeria kbc belfius argenta payconiq bunq sns asn tikkie ics imagin! caixadirecta mbway moey hype! satispay postepay swish! swishbetalningar! nordea lansforsakringar vipps dnb lunar! opmobiili smobiili landsbankinn aur! arion!
posteitaliane postepay! vivacom! vivawallet c24! dsk! dsksmart opmobile opmobiili op!
cibus סיבוס 10bis תןביס dhdenarnik 小米智能卡 华为智能卡
viettelmoney vnptmoney mobifonemoney ooredoomoney omantelmoney telenormoney hellocash mbirr gomoney mpitesan mycash! mayarewards
itau inter! mercadopago nubank nu! picpay bradesco caixatem bbva banorte galicia uala naranjax modo! cuentadni lemon! belo! mach! tenpo deuna unimovilplus appbrou prex! bcrmovil yappy! bienlinea zigi apppopular banreservas athmovil lynk mope nequi daviplata yape plin!
aani tabby! tamara! تمارا الانماء alinma barq! urpay cihmobile attijarimobile stcpay fib myfawry baridimob d17 flouci جيب papara enpara iscep yapikredi garanti ziraat max! cal! bit!
bci! bml paybox!
tinkoff тинькофф sber! сбер!
cred! onecard jupiter! paytm phonepe bhim easypaisa bkash nagad cellfin frimi genie! esewa khalti mbob faisamobile bog tbc myameria idram m10 kaspi halyk freedomsuperapp payme click! uzum alifmobi dcnext
truist current! dave! moneylion robinhood fidelity! schwab fifththird regions! huntington! m&tmobile affirm! albert! acorns! step! greenlight! netspend bluebird! greendot aspiration! becu schoolsfirst alliant! penfed marcus! mercury! brex ramp! novo! found! relay! remitly westernunion moneygram xoom cleo! earnin! brigit! interac meridian! atbpersonal coastcapital servus! vancity laurentian
rbs danskeuk danske! zopa tide! plum! chip! zilch! zempler monese cahoot! coventrybs skipton! yorkshirebs bendigo suncorp stgeorge 86400! boq myboq mego! greatsouthern peoplefirst! peopleschoice newcastlepermanent teachersmutual p&n! qudos judo! humm! latitude! 28degrees colesmastercard beem! mystate hume! heartland! dosh! emerge! sharesies gem! gemvisa laybuy akahu
1822direkt trading212 freetrade! scalable! vivid! tomorrow! advanzia awa7 elba! bawag hypo! ubs zkb neon! yuh! zak! bcv! bcge cembra swisscard visecaone cornercard bekb lukb sgkb caissedepargne lcl lapplisg societegenerale cic! boursorama monabanq nickel! paylib qonto shine! ccf! cofidis cetelem floa oney bnpparibas crelan keytrade cbcmobile knab triodos vanlanschot bceesnet spuerkeess bilnet bgl!
sabadell unicaja abanca ibercaja bizum cajamar laboralkutxa eurocajarural ruralvia wizink myinvestor millennium! simple! millenniumbcp novobanco montepio eurobic universo! bnl fineco bper youapp! widiba illimity mediolanum mps! credem chebanca tinaba mooney! sella! findomestic cartabcc
skandia sbab avanza ikano! marginalen collector! northmill rocker! klp! bulder storebrand eika! nykredit sparnord saxo! aktia pivo! holvi kvika kass! netgiro audur! industra rietumu mobilly! signet! artea! paysera moq! urbo!
pekao alior ca24mobile citihandlowy blik! inteligo getin csob kb+! moneta! fio! equa! creditas! twisto vub! slsp otpsmart otp! k&h! erste! mbh! granit! btgo bcr! brd! youbrd cecapp ubb! ubbmobile обб! цкб! бдск! icard! tbi! nbgmobile attica! optima! bov! bovmobile medirect pbz! zaba! mzaba rba! hpb! addiko podravska! karlovacka! skb! novakbm delavska! dhmobilni flik! gorenjska! intesa! intesamobi aik! komercijalna procredit credins nlb! bbi! atos! нлб! шпаркасе прокредит силкроуд!
приват24 ощад райффайзен sense! sensesuperapp ukrsib кредіагріколь тас2u vlasnyirakhunok insnc moby! оплати! дабрабыт бнб! vb24 micb mobiasbanca mia! paynet втб открытие! псб! псбмобайл мкб! мкбонлайн мтсденьги халва! qiwi яндекспэй акбарс уралсиб русскийстандарт сбп! ренессанс! убрир синара! точка! домрф абсолют!
jusan forte! bcckz bereke! береке! altyn! altyni senim! simply! apelsin! milliy! ipakyoli zoomrad hamkor! sqb! uzcard kapital24 odengi! одеңги! оденьги! elcart! элкарт! кортимилли халык! халық! sqbmobile kapital! humans! davr! beepul oson! ziyo! joyda! alif! алиф! humo! humoonline optima24 о!деньги o!деньги элсом! eldik! balancekg демир! bakai! bakai24 kicb companion! rsk24 aiyl! душанбесити эсхата eskhata спитамен! амонат! imon! rysgal! senagat! tddyib tolegler თიბისი თბს! liberty! credo! space! ameria! acba! acbadigital evoca evocatouch inecomobile ardshin! telcell fastshift vtb! abbmobile rabitə milliön yelo! bir! tamkart!
teb! cepteteb kuveytturk qnbmobil mobildeniz bkmexpress tosla! paycell ininal! param! maximum! bonus! axess! juzdan nays! moka! albaraka vakifkatilim misyon! colendi! לאומי הפועלים דיסקונט! מזרחיטפחות pagi! יהב! onezero ישראכרט isracard כאל! מקס! ביט! pepper! הבינלאומי מרכנתיל אמריקןאקספרס
arabislamic القدس! quds! cairoamman reflect! tnb! maalchat iskan! iskanmobile jordanislamic dinarak cliq! cab! blink! safwa! blom! eblom byblos! blf! whish omt! sgbl mymonty suyool ibl! purpl juice! البركة! بيمو! الهرم! آسياحوالة qi! superqi rafidain الرافدين الرشيد! nbi! ashur!
بلو! آپ! بام! ایوا! سکه! تاپ! جیرینگ هفهشتاد آیدیپی رسالت! سپه! سپهر! رفاه! پاسارگاد سامان! سامانت اقتصادنوین دیجیپی ازکیوام فام! جیبیت ویپاد مهربانی! پارسیان! کارآفرین! زرینپال
الراجحي الاهلينت الاهليموبايل ساب! الفرنسي! تابي enjaz! انجاز! meem! gib! loop! neoleap emkanfinance امكان! tweeq! ميم! حالا! مدى! mada! jeel! zand! alhilal uab! citiuae scmobile payit ruya! almaryah nymcard edenred alansari cashew! burgan abk! kib! warba! cbk! weyay nomo! deema! بيتك بوبيان وربة! برقان! wamd! ومض! knet! taly! dukhan! qiib masrafalrayan alrayan! fawran! himyan بنفت nbb! nbbdigital bbk! bbkplus ahliunited ila! bisb! alsalam! ithmaar fawri eazy! tarabut nbo! sohar! oab! thawani meethaq alizz! ميثاق! muzn! omannet dhofar!
kuraimi الكريمي كريميجوال mfloos امفلوس jawali جوالي! floosak فلوسك jaib! mahfathati انستاباي cib! cibmobile bmonline fawry valu! telda! khazna! mnthalan halan! sympl! klivvr aaib fabmisr meeza! ميزة! thndr! moneyfellows souhoola bokra! blnk! كريديأجريكول sadad! سداد! ادفعلي ادفعلی الوحدة! yousr! wahda! tyoor biat! biatnet mybiat stb! bna! attijari uib! ubci! amen! amenfirst zitouna! atb! atbmobile sobflous konnect kashy btk! بريديموب ccp! badr! bdl! cnep agb! bnatic edahabia myccp attijariwafa bmce cih! chaabi! cdm! creditdumaroc sgmb bmci! damane! umnia! albarid! saham! binga sedad! amaniapp gimtel ghaza! فوري! mbook! cashi! mycashi sahil!
yono kotak imobile! axismobile indusmobile vyom! indoasis centmobile boimobile bobworld pnbone canaraai1 fedmobile rbl! rblmycard au0101 mbandhan idbi citiindia slice! fi! niyo mobikwik freecharge navi! scapia simpl! groww! popupi kblmobile tmb! dcb! equitas ujjivan esaf suryoday! jana! ippb famapp bajajfinserv tataneu hbl! hblmobile ubl! ubldigital mcb! mcblive meezan alfa! myabl abl! askari! askarimobile bahl! alhabib zindigi habibmetro hmb! nbp! nbpdigital soneri raast! keenu upaisa raqami! bop! digibop standardchartered bsecure
rocket! dbbl citytouch astha! ebl! mtbneo tap! ific! myprime ucb! unet! bocsmart sampathvishwa hnb! hnbsolo peopleswave nsb! ndb! ndbneos neos! dfcc seylan lolc ntb! connectips nicasia nabil! globalime globalsmartplus nmb! siddhartha! ebltouch24 laxmi! laxmisunrise sanima kumari! kumarismart machhapuchchhre rastriyabanijya rbb! moru! mib! mfaisaa favara bnb! drukpnb bdbl! gobob
yoma! mab! okdollar scb! เป๋าตัง paotang kma! krungsri uchoose ttb! ttbtouch tmrw! mymo linebk kept! cimb kkp! kkpmobile dime! aeonthai ktc! ktcmobile cardx baacmobile citith dolfin finnix bidv acb! acbone vib! myvib shb! shbsaha ocb! ocbomni msb! seamobile edigi lienviet24h cake! timo! moca! payoo shinhansol woori! digimi pvconnect abditizen
livin! bri! wondr byond! bsimobile btnmobile balebybtn octomobile octoclicks permata danamon m2u blu! blubybca krom! linkaja flip! doku! sakuku kredivo akulaku isaku muamalat bjb! digibjb jconnect jakone megasyariah panin mobilepanin btpn sinarmas simobiplus mae! mypb pbengage pbe! rhb hongleongconnect hlb! hlbconnect amonline bimb beu! bsn! mybsn affin allianceonline touchngo tng! setel rize! imuamalat irakyat agronet mbsb mjourney
gxs! citisg youtrip instarem amaze! nets! netsapp fave! singteldash dash! atome! bocsg icbc bdo rcbc diskartech eastwest! eastwesteasyway aub! tonik gotyme komo! coinsph palawan! cebuana ecebuana mlhuillier billease tala! salmon! citiph aba! acleda wing! canadia sathapana jtrustroyal chipmong vattanac ppcb! hattha! amk! kbprasac ldb! ldbtrust jdb! jdbyes lapnet apb! bibd taib! bnctl mosan!
云闪付 掌上生活 买单吧 平安口袋 动卡空间 发现精彩 京东金融 数字人民币 拉卡拉 和包! 京彩生活 缤纷生活 浦大喜奔 阳光惠生活 好享贷 全民生活 hangseng 恒生 中銀 bochk 渣打 beamobile airstar! welab! citihk earnmore wewa! dahsing tap&go! 拍住賞 aeonhk 建行 bocmacau 澳門通 taifung 工銀 bnuapp 豐付寶 極易付 廣發
國泰世華 cube! 台新 玉山 中國信託 富邦! 台北富邦 fubon 街口 一卡通 ipassmoney icashpay jkopay jkos! pluspay! 全支付 全盈 橘子支付 悠遊付 永豐 大戶 dawho dacard 大咖! ileo 第e行動 華南! sny! 兆豐 合作金庫 中華郵政 郵保鑣 郵局! e動郵局 新光! 凱基 kgi! 遠銀 滙豐 匯豐! 星展 元大 上海商銀 美國運通
vpass smbc mufg みずほ ゆうちょ りそな d払い suica モバイルpasmo pasmo icoca nanaco waon jcb! エポス! セゾン オリコ orico アプラス ジャックス! セディナ アメックス ダイナース kyash b/43! 쏠! 농협 모니모 monimo payco 새마을금고 신협 우체국! 수협 웰뱅 핀다 티머니 모바일티머니 캐시비 씨티모바일 한국투자 키움 golomt lendmn pocketmn toki! tdbonline capitron! chinggiskhaan
mpaisa bsp! bspmobile hfc! kina! kinakonnect cellmoni moniplus nbv! bred! myvatu mtala
gtworld accessmore firstmobile uba! fidelityonline sterling! stanbic fcmb wema! alat! polaris! vulte keystone! keymobile providus jaiz chipper! vfd! sparkle! rubies! eyowo piggyvest cowrywise paga! quickteller firstmonie cleva! grey! raenest nomba 9psb hopepsb parallex premiumtrust suntrust titantrust gcb! gcbmobile umb! umbspeedapp adbapp firstatlantic hubtel affinityafrica
mysafaricom equity! equitel! equitymobile ncba timiza stanchart dtb! dtbmobile dtbastra i&monthego i&mrwanda pesapap tkash branch! zenka! okash hf! hfcwhizz hfwhizz sidian vooma kwft natmobile gulfafrican fuliza mshwari pesapal pochi! stawi! stimasacco mwalimu faulu mixx! tpesa ttclpesa crdb nbckiganjani azania! tcb! tcbpopote popote! amana! selcom nala! azampesa mkombozi letshego centenary! cente! centemobile dfcu quickapp! wendi! pridemobile xente chapchap eversend bk! bkmobile bpr! bprmobile mokash spenn bancobu enoti ihela!
cbe! cbebirr awash! awashbirr dashen! amole! abyssinia! boa! boamobile wegagen hibret zemen! bunna! berhan! enat! abay! tsehay! siinqee zamzam! kacha! ebirr chapa! evcplus zaad! sahal! edahab dahabshiil dahabshil salaam! bcimr exim! rmb! bidvest oldmutual sasfin snapscan zapper! ozow payjustnow mukuru capfin finchoice finbond mobicred luno! bwmobile paypulse maris! mtcmaris postfin paytoday myzaka smega omari! cbz! cbztouch steward! zb! fbc! fbcmobile cabsmobile nmbconnect zipit! xapit indozambia atlasmara natsave zicb izwe lupiya kazang! konsekonse zoona cgrate! fabz! nbm! mpamba tnmmpamba 247online fdh! fdhufulu ufulu nbseazymobile mybucks
emola mkesh daki! bcidaki millenniumbim bim! izi! quiq! moza! mozabanco ponto24 socremo multicaixa bai! bfa! bpc! atlantico! millenniumatlantico keve! caixaangola ekwanza! kwik! vinti4 bca! bcadireto cecv bistp afriland dobra24 wizall maxit orangemaxit cbao! sgsn! bicis! nsia sgci bicici bdm! bdmsa bnda! celtiis bgfi biic! flooz utb! nita! mynita amanata! paycard bicigui rokel simkorpor slcb lbdi! yonna! yonnaforex expressunion eumobile nkwa! bicec bicecmobile campost wecashup ugb! ugbmobile bicig mucodec chardenfarell equitybcdc pepele bange! bangemovil munidinero mvola bfv! bmoi! baobab! accesmobile sbm! sbmmobile mybom nouvobanq simbc! khetsi! emali! unayo mgurush himbol!
banamex citibanamex azteca! inbursa banregio klar! stori! albo! fondeadora spin! spinbyoxxo spinplus vexi! kueski aplazo! invex! afirme! banbajio mifel multiva broxel dolarapp bnext codi! banrural gyt! g&tcontinental bac! baccredomatic bam! bamapp bantrab promerica akisi neolink ficohsa interbanco chn! vivibanco kash! atlantida! atlantidamovil atlantidaonline banpais tengo! dilo! lafise banhprovi n1co ficensa chivo! cuscatlan! transfer365 fedecredito fedemovil credisiman puntoexpress banpro bdf! avanz! zumma! sinpe bnmovil bnmobile bncr coopeservidores coopenae coopealianza tasacero! wink! improsa monibyte coocique mucap
bgeneral banistmo banesco cajadeahorros credicorp zinli kuara paycaddy transfermovil enzona bandec! mitransfer tubanco tpago bhd! bhdleon mio! apap! asociacionpopular asociacioncibao vimenca qik! alaver ademi! banfondesa athbusiness jn! jnlive sagicor! jmmb gkone jamdex quisk! vmbs! republiconline republicmobile firstcitizens paywise unittrust firstcaribbean sanddollar kanoo! moneymaxx mmg! gbti! uni5! ekyash sogemobile sogexpress
avvillas cajasocial colpatria movii dale! lulo! tpaga bold! addi! agrario! gnbsudameris coopcentral global66 littio transfiya breb! powwi supergiros efecty finandina plenti! coink bimovil bdv! bdvenlinea bdvapp pagomovilbdv mercantil! mercantilmovil provincial! dinerorapido bnc! bncmovil banplus bfc! fondocomun sofitasa ubii cashea pagomovil bancrecer pichincha peigo produbanco bolivariano! avanz24 24movil jep! jepmovil jardinazuayo 29deoctubre cooprogreso diners! dinersclub ahorita! bimo! payphone kushki oscus!
banbif multired mibanco cajaarequipa cajahuancayo cajapiura cajacusco cajatrujillo agora! tunki ligo! prexpe niubiz financieraoh lukita luquea kontigo! bnbmovil bmsc! bcpbolivia fie! fiemovil altoke ganamovil bisa! bisaneo ecofuturo prodem! yolopago cuentarut mipago! mipass! cmr! cmrfalabella bice! coopeuch losheroes! tapp! liderbci tarjetalider khipu! chek! mipagos! fintual macro! bipmovil bip! buepp credicoop supervielle comafi cocos! cocoscapital iol! balanz! fiwind ripio! buenbit letsbit reba! tarjetanaranja cabal! ank! takenos brou! ebrou midinero oca! ocablue creditel passcard paganza sudameris ueno! basa! bnf! interfisa zimple eko!
iti! caixa! bb! fgts! c6! pagseguro digio btg! btgpactual xp! rico! sicredi sicoob banrisul brb! banestes safra! bmg! daycoval sofisa ame! amedigital ton! stone! sumup cartaoporto portoseguro meliuz trigg! credicard hipercard itaucard ourocard elo! alelo vr! vreva sodexo! pluxee caju! swile nomad! bitz agi! bv! losango portocred tribanco pefisa banqi ailos unicred cresol! viacredi banpara banese!
marcusbygs bglbnpparibas moamalat kotak811 jiofinance boc! byondbybsi permatamobile msmile! tmrwid affinalways ryt! dbp! coins! bnutimor telemormosan bea! kmakrungsri ghball
中銀香港 中銀澳門 渣打香港 工銀澳門 廣發澳門 大戶dawho りそなグループアプリ セゾンportal
zenith! unionmobile alatbywema adb! hibir! darasalam! gargaara jeeb! hbz! nampost! zamtelkwacha vinti4net coris! celpaid julaya bms! bsic! sbif! bicia! sgb! ccei! bia! alizza! kulu! vistagui sgg! rcbsimkorpor vult! agib! cca! bgfimobile lcb! bsca! cbca! bpmc! cbt! afrasia mcbseychelles standardlesotho hcb! cber!
rappicard mexpago yastas! kinal! banpromovil stgeorges lanacional! pagorural firstglobal victoriamutual bpwccul cityofbridgetown cbonline fidelitybahamas dsbmobile spsb! godo! buh! sistecredito caroni! r4! alianzadelvalle mushucruna chapacuenta dalecoopeuch satoshitango resimple ocaplus mioca tuapp! continentalmobile
georgeslovensko georgecesko georgemagyarorszag georgeromania georgehrvatska georgesrbija georgeosterreich slovenskasporitelna уникредит дск! цкбмобайл mypos neobt brdyou cec! libra! mhpb rbanet mklik ckb! ckbgo hbmobile lovcen! bkt! stopanska sb! cgd appcaixadirecta m24! grupocajamar rebellion! cajadeingenieros verse! banxo helios! greengot nexi flowe! mediobancapremier sparda! spardaapp fidor csx! swissquote valiant! alpian radicant certo!
mysynchrony marcusbygoldmansachs golden1 comerica upgrade! petal! gohenry walmartmoneycard sezzle biltrewards mbna supermovil numexico didifinanzas bineo liverpoolpocket cuenca! daviviendamovil daviviendacostarica patagoniamovil patagonia24 oh! io! jepfaster xpinvestimentos cartaoluiza ifoodpago meucartao! popularenlinea appbanreservas bancentro unimovil banescomovil mibanesco
payzapp indie! bandhanmbandhan airtelthanks niyox fincare! kvbdlite tmbmconnect mcbislamic abdirect pubalipi nationsdirect tmrwbyuob indodana bjbdigi bimamobile megamobile bsneasy allianceonline boost! merchantrade ezlink pnbdigital paymaya bayad! tnex wooricambodia paob! alipayhk ccbhkmacau cncbi chonghing bnu! 兴业生活 华彩生活 度小满 台新richart 中信行動達人 遠東商銀 悠遊卡 滙豐台灣 sb톡톡 t머니 vpassアプリ myjcbアプリ ucポータル nicos! viewsnet! idare! はまぎん gmoあおぞら
ziina yap! saib! برق! tiqmo بيتالتمويلالكويتي karty! bfcpayments flooss صحارالدولي alizzislamic maisarah emushrif arabimobile عربيموبايل ahlimobile linc! jkb! jib! ajib! cibbusiness qicard سوبركي asiahawala altaif! bonusflas worldmobil parafmobil vakifkart cardfinans emlakkatilim ondijital pokus! getirfinans maximobil dunyakatilim fups! nkolay passolig פועלים! leumi פפר! פייבוקס mizrahitefahot fibi! וואןזירו מסד! אוצרהחייל דיינרס rewire! آسانپرداخت مهرایران موبايلموني البركةسورية bemo! sgmaroc cashplus jibi! m2t! algerieposte eccp cpamobile natixis lapostetunisienne edinar masrafy edfali yusr! يسرباي ليباي mbok
accessmobile newfcmbmobile wemaalat polarisvulte keystonekeymobile jaizmobile mkobo palmcredit pocketapp fidelityghana cbg! omnibsic eazzy coopkwajirani loopdfs dtbweza i&m! pesalink hustlerfund stawika unaitas imarisha nbctanzania selcompesa pridemicrofinance finca! urwego zigama nibinternational ቴሌብር darasalaam bcimerrouge shyft payshap hellopaisa accesszambia union54 millenniumizi quiqmola baipaga bfanet bicnet atlanticodirecto bpcnet bcga bniangola bcacaboverde caixaeconomica moovafrica jonijoni bni! bhs! sgc! telmamvola bfvsg bredmadagasikara sbmtag blinkbyemtel eximcomores biccomores lonestarmomo ibliberia kfh! qnb! posb! السداد! nitatransfert mgurush
`.trim().split(/\s+/);
/** "CIB Egypt", "UBA Cameroun": a bank in several countries writes the country behind its name. */
const COUNTRY_BEHIND = 'uae|ksa|saudi|kuwait|bahrain|qatar|oman|egypt|jordan|lebanon|liban|iraq|syria|yemen|turkey|türkiye|tunisia|tunisie|maroc|morocco|alg[eé]rie|algeria|libya|sudan|pakistan|india|bangladesh|nepal|lanka|maldives|indonesia|malaysia|singapore|thailand|philippines|vietnam|cambodia|laos|myanmar|hk|macau|china|taiwan|korea|japan|kenya|uganda|tanzania|rwanda|burundi|ethiopia|zambia|zimbabwe|malawi|botswana|namibia|lesotho|eswatini|mo[cç]ambique|mozambique|angola|nigeria|ghana|gambia|liberia|s[eé]n[eé]gal|c[oô]te|ci|mali|niger|burkina|b[eé]nin|togo|cameroun|cameroon|gabon|congo|drc|rdc|tchad|guin[eé]e|madagascar|mauritius|seychelles|comores|m[eé]xico|colombia|per[uú]|chile|argentina|uruguay|paraguay|ecuador|bolivia|brasil|panam[aá]|guatemala|honduras|nicaragua|salvador|jamaica|usa|us|canada|uk|ireland|australia|nz|france|italia|espa[nñ]a|portugal|deutschland|polska|slovensko|slovenija|magyarorsz[aá]g|rom[aâ]nia|srbija|hrvatska|kosova|shqip[eë]ri|україна|казахстан|kazakhstan|uzbekistan|georgia|armenia|azerbaijan';
const FOLLOWS_A_NAME = new RegExp(`^(?:app|mobile|mobil|m[oó]vil|m[oó]vel|banking|online|digital|personal|business|international|${COUNTRY_BEHIND})$`, 'iu');
/** Phone companies that write their wallet's texts under their own name: their app tells of data and minutes above all. */
const LINES_AT_HOME = new Set(['yas', 'hormuud', 'golis', 'telesom', 'anpost', 'laposte', 'algeriepost', 'postedz', 'egyptpost']);
/** What a country's own banks and wallets are called there: words, towns and letters that say nothing anywhere else. */
const namesAtHome = (country: string): string[] => [...(APPS_AT_HOME[country] ?? '').split(' '), ...(AT_HOME[country] ?? '').split(' ').filter((name) => !LINES_AT_HOME.has(name))].filter(Boolean);
/** The same words and names for the Android phone filter: scripts/generate-android-capture-names.cjs writes them to Kotlin. */
export const FINANCE_APP_NAME_RULES = { bank: BANK_IN_NAME, money: MONEY_IN_NAME, otherBusiness: OTHER_BUSINESS, followsAName: FOLLOWS_A_NAME, knownNames: KNOWN_NAMES, countries: { ...AT_HOME, ...APPS_AT_HOME }, namesAtHome } as const;
const plain = (text: string): string => text.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[إأآ]/g, 'ا').replace(/ı/g, 'i').replace(/[^\p{L}\p{N}]+/gu, '');
let known: Map<string, boolean> | null = null;
const knownNames = (): Map<string, boolean> => (known ??= new Map(KNOWN_NAMES.map((name) => [plain(name), name.endsWith('!')])));
const wordsOf = (label: string): string[] => label.split(/[\s.,:|·–—()-]+/u).filter(Boolean);
/** "ゆうちょ通帳アプリ", "신한카드", "招商银行信用卡": scripts that write a name and the word behind it without a space. */
const UNSPACED_TAIL = /^(?:アプリ|通帳|銀行|カード|ダイレクト|バンク|口座|ネットバンキング|スマート|데빗|뱅킹|뱅크|카드|페이|은행|스마트|앱|银行|銀行|手机银行|手機銀行|信用卡|钱包|錢包|卡|支付|行動銀行|行動)+$/u;
/** The name alone, or with nothing behind it but "Mobile", "App" or a country: "Revolut", "UniCredit Mobil", never "Revolut payment". */
const isWhole = (label: string, listed: (name: string) => boolean): boolean => {
  const words = wordsOf(label);
  for (let take = Math.min(words.length, 6); take > 0; take -= 1) if (words.slice(take).every((word) => FOLLOWS_A_NAME.test(word)) && listed(plain(words.slice(0, take).join('')))) return true;
  return false;
};
const isKnownName = (label: string): boolean => {
  const words = wordsOf(label);
  const glued = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]{2}/u.test(words[0] ?? '') ? plain(words[0]) : '';
  for (let take = glued.length - 1; take > 1; take -= 1) if (knownNames().has(glued.slice(0, take)) && UNSPACED_TAIL.test(glued.slice(take).normalize('NFC'))) return true;
  for (let take = Math.min(words.length, 4); take > 0; take -= 1) {
    const alone = knownNames().get(plain(words.slice(0, take).join('')));
    if (alone !== undefined && (take === words.length || !alone || FOLLOWS_A_NAME.test(words[take]))) return true;
  }
  return false;
};

/**
 * "Money" and "cash" alone promise little: spending trackers are called that too, and repeat what the bank has said.
 * Such an app's alerts wait in Review until the person confirms one.
 */
const VAGUE = /(?<!mobile\s?)(?:money|cash)(?!\p{L})/giu;

const homeNames = new Map<string, ReadonlySet<string>>();
/** As written, for the few names that are a letter or two without their sign: "K+", "OK$". */
const written = (label: string): string => label.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
/**
 * A bank's or a wallet's own app under a name that says nothing anywhere else: "Next" in Greece, "Alpha", "VCB", "K+". It counts
 * only for a reader who lives there, and only as the whole label, but for "Mobile" or the country behind it.
 */
const isAtHome = (label: string): boolean => {
  const country = getActiveCountry(); if (!country) return false;
  let names = homeNames.get(country);
  if (!names) homeNames.set(country, names = new Set(namesAtHome(country)));
  if (names.has(written(label))) return true;
  return isWhole(label, (name) => names.has(name));
};

/** The sender name to read the app's alerts under, or null when its label does not say it holds money. */
export const financeAppSender = (appLabel: string): string | null => judged(appLabel, true) ?? (isAtHome(appLabel.normalize('NFKC').trim()) ? appLabel.normalize('NFKC').replace(/\s+/g, ' ').trim() : null);
/** The same for a sender or a payee, whose name is only read and trusted with nothing: "Money" and "cash" count too. */
export const financeName = (name: string): string | null => judged(name, false);

/**
 * Shops and ride apps that keep a wallet under their own name. They tell of orders and offers too, so a notice counts as the
 * wallet's only where it names the wallet: "S$13.20 paid to … with GrabPay Wallet", "It's now in your Careem Pay balance".
 */
const WALLET_INSIDE: readonly (readonly [app: RegExp, wallet: string, named: RegExp])[] = [
  [/^grab(?!\p{L})/iu, 'GrabPay', /grab\s?pay/iu], [/^shopee(?!\p{L})/iu, 'ShopeePay', /shopee\s?pay/iu], [/^careem(?!\p{L})/iu, 'Careem Pay', /careem\s?pay/iu],
  [/^amazon(?!\p{L})/iu, 'Amazon Pay', /amazon\s?pay/iu], [/^(?:gojek|tokopedia)(?!\p{L})/iu, 'GoPay', /(?<!\p{L})(?:go-?pay|(?:top\s?-?up|isi)\s+saldo)(?!\p{L})/iu], [/^lazada(?!\p{L})/iu, 'Lazada Wallet', /lazada\s+wallet/iu],
  [/^jumia(?!\p{L})/iu, 'JumiaPay', /jumia\s?pay/iu], [/^rappi(?!\p{L})/iu, 'RappiPay', /rappi\s?(?:pay|card|cuenta)/iu], [/^noon(?!\p{L})/iu, 'noon pay', /noon\s?pay/iu],
  [/^talabat(?!\p{L})/iu, 'talabat pay', /talabat\s?pay/iu], [/^mercado\s?li[bv]re/iu, 'Mercado Pago', /mercado\s?pago/iu], [/^magalu/iu, 'MagaluPay', /magalu\s?pay/iu],
  [/^(?:ana|my)\s?vodafone/iu, 'Vodafone Cash', /vodafone\s?cash/iu], [/^(?:my\s?orange|orange\s?et\s?moi|max\s?it)/iu, 'Orange Money', /orange\s?money/iu],
  [/^my\s?mtn/iu, 'MTN MoMo', /(?<!\p{L})momo(?!\p{L})/iu], [/^my\s?airtel|^airtel\s?(?:thanks|app)/iu, 'Airtel Money', /airtel\s?(?:money|payments\s?bank)/iu], [/^my\s?safaricom/iu, 'M-PESA', /m-?pesa/iu],
  [/^ozon(?!\p{L})/iu, 'Ozon Банк', /ozon\s?(?:банк|bank|карт)/iu], [/^wildberries/iu, 'WB Кошелёк', /(?<!\p{L})wb\s?(?:кошел|банк|bank)/iu], [/^(?:яндекс|yandex)\s?go/iu, 'Яндекс Пэй', /яндекс\s?(?:пэй|банк|карт)|yandex\s?(?:pay|bank)/iu],
  [/^trendyol/iu, 'Trendyol Cüzdan', /trendyol\s?(?:c[üu]zdan|pay)/iu], [/^hepsiburada/iu, 'Hepsipay', /hepsi\s?pay/iu], [/^getir/iu, 'GetirFinans', /getir\s?finans/iu],
  [/^(?:coupang|쿠팡)/iu, '쿠팡페이', /쿠페이|쿠팡\s?페이|coupay/iu], [/^(?:naver|네이버)/iu, '네이버페이', /네이버\s?페이|naver\s?pay/iu], [/^(?:mercari|メルカリ)/iu, 'メルペイ', /メルペイ|merpay/iu],
  // A coin exchange that keeps a card: what was bought with it, never a coin bought.
  [/^crypto\.com/iu, 'Crypto.com Card', /(?<!\p{L})(?:spent|paid|purchase)\s+(?:at|to)(?!\p{L})|(?<!\p{L})(?:visa|card)(?!\p{L})/iu], [/^(?:binance|bybit|nexo|coinbase|bitpanda|okx)(?!\p{L})/iu, 'Card', /(?<!\p{L})(?:binance|bybit|nexo|coinbase|bitpanda|okx|visa|mastercard|debit)\s+card(?!\p{L})/iu],
  [/^(?:美团|美團)/u, '美团支付', /美[团團]支付/u], [/^(?:滴滴)/u, '滴滴支付', /滴滴支付/u], [/^(?:京东|京東)(?!金融)/u, '京东支付', /京[东東]支付/u],
];
/** The wallet a shop's or a ride app's notice names as its own, or null. */
export const walletInside = (appLabel: string, text: string): string | null =>
  WALLET_INSIDE.find(([app, , named]) => app.test(appLabel.trim()) && named.test(text))?.[1] ?? null;

/** What happened, or to what: "Bank transfer", "Card declined", "Account alert" are headings and nobody's name. */
const TELLS = new RegExp(String.raw`l[íi]mit\p{L}*|plafond|pr[ée]\p{L}?-?(?:appro|aprob|aprov|conced)\p{L}*|cards?(?!\p{L})|credit|debit|pay(?:ment|ing|s)(?!\p{L})|(?<!\p{L})pay(?!\p{L}|$)|paid|transfer|(?<!\p{L})(?:fees?|sent|spent)(?!\p{L})|charge|deposit|withdraw|refund|alert|notice|notif|statement|balance|declin|reject|receiv|purchase|account|` +
  String.raw`выдача|снятие|пополнение|зачисление|списание|возврат|видача|зняття|поповнення|зарахування|списання|повернення|abhebung|retrait|retiro|prelievo|saque|wyp[łl]ata|v[ýy]b[ěe]r|karte|zahlung|[üu]berweisung|gutschrift|umsatz|konto|carte(?!r)|paiement|virement|compte|tarjeta|pagos?(?!\p{L})|transferencia|cuenta|compra|cart[ãa]o|pagamento|(?<!\p{L})cont[ao](?!\p{L})|bonifico|carta(?!\p{L})|betaling|rekening|przelew|p[łl]atno|плат[её]ж|оплата|перевод|сч[её]т|карт(?:а|у|ы|е|ой|ам|ами|ах|очн\p{L}*)?(?!\p{L})|[öo]deme|havale|hesap|حساب|بطاقة|عملية|تحويل|转账|轉帳|付款|入金|出金|振込|利用|決済|支払|引落|交易|消[费費]|扣款|支出|收入|결제|승인|입금|출금|이체|사용`, 'iu');
/** A line that speaks of a payment, in whatever language: "Transakcja kartą", "簽賬通知", "عملية شراء". Nobody is called that. */
export const tellsOfPayment = (line: string): boolean => TELLS.test(line) || /[簽签][賬账]|刷卡|دفع|شراء|سحب(?![ء-ي])|пла[тщ]а|покупк|транзак|операц|transak|transac|transaksi|zakup|n[áa]kup|platb|betal|k[øö][bp](?!\p{L})|pl[ăa][țţt]i(?!\p{L})|salary|wages(?!\p{L})|pay\s?day(?!\p{L})|gehalt(?!\p{L})|salaire|cash\s?(?:back|in|out)(?!\p{L})|top[ -]?up|(?<!\p{L})loan\s+(?:released|disburs|approved|credited|repaid|payout)|\p{L}loan\s+(?:released|disburs|approved|credited|repaid)|acquisto|achat|einkauf|harcama|thanh\s+to[áa]n|giao\s+d[ịi]ch|ชำระ|จ่าย/iu.test(line);
/** "Перевод ушёл в Альфа-Банк", "You sent money to Chase": a bank's name within a sentence that says what became of the money. */
const MOVES = /(?<!\p{L})(?:sent|received|arrived|enviad[oa]|enviaste|recibid[oa]|recibiste|recebid[oa]|recebeu|gesendet|erhalten|eingegangen|envoy[ée]e?|re[çc]ue?|inviat[oa]|ricevut[oa]|verzonden|ontvangen|skickat|mottagit|sendt|modtaget|mottatt|wys[łl]an[oye]|otrzyma\p{L}+|poslal\p{L}*|poslán\p{L}*|g[öo]nder(?:il)?di\p{L}*|отправ\p{L}+|получ\p{L}+|зачисл\p{L}+|списан\p{L}*|поступ\p{L}+|надійш\p{L}+|надіслан\p{L}*)(?!\p{L})/iu;
/** "支付宝到账260.00元", "카카오페이 입금": the same where no space stands before the word, or with the money itself in it. */
const TELLS_OF_MONEY = /[到入][账賬帳]|收到|收款|转账|轉[帳賬]|付款(?![码碼])|入金|振込|입금|출금|송금|\d[\d,.]*\s?(?:[元円원]|\p{Sc})|\p{Sc}\s?\d|\d[.,]\d{2}(?!\d)/u;
/** A shop a bank's or a wallet's company keeps under its own name: "Uzum Market" is no more the bank than any other shop. */
export const isTheirShop = (name: string): boolean => !knownNames().has(plain(name)) && /\s(?:market(?:place)?|store|shop|mart|маркет|магазин|дүкен)$/iu.test(name.trim());
/** "Godkänn med BankID", "Approve in the app": what the reader is asked to do, or what it was done with, and nobody's name. */
const DONE_WITH = /^(?:approve|confirm|authori[sz]e|verify|sign|godk[äa]nn|bekr[äa]fta|godkend|bekr[æa]ft|godkjenn|bekreft|hyv[äa]ksy|vahvista|best[äa]tigen|freigeben|confirmer|confirmez|valide[rz]|approuve[rz]|confirm[ae]|aprueb[ae]|autoric[ae]|autoriz[ae]|aprove|conferma|approva|autorizza|bevestig|goedkeuren|potwierd[źz]|zatwierd[źz]|potvr[ďd]te|schvalte|подтверд\p{L}+|підтверд\p{L}+|onayla\p{L}*)(?!\p{L})|\s(?:with|via|using|mit|avec|met|med|með)\s/iu;
/** "Contactless via Apple Pay", "Sans contact avec Google Pay": the phone's wallet, named within what was done with it. */
const PHONES_WALLET = /(?<!\p{L})(?:apple|google|samsung|garmin|huawei|fitbit)\s?(?:pay|wallet)(?!\p{L})/iu;
/** A bank's or a wallet's bare name and nothing else: "DKB", "HSBC UK", "Cash App", never "Card declined" or "Revolut payment". */
export const isFinanceAppName = (label: string): boolean => isBareName(label, true);
/** The same for a title Android shows apart, where a name that counts only at home ("Victoria", "Central") is a shop's or somebody's. */
export const isFinanceTitle = (title: string): boolean => isBareName(title, false);
/** "支付", "Siirto", "Bayad": the plain word for a payment or a transfer there, though a wallet is called so as well. */
const PLAIN_WORD = /^(?:支付|付款|銀行卡|银行卡|siirto|bayad|amana)$/iu;
const isBareName = (label: string, home: boolean): boolean => {
  const name = label.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (PLAIN_WORD.test(name)) return false;
  if (!name || name.length > 40 || MOVES.test(name) || TELLS_OF_MONEY.test(name)) return false;
  if (DONE_WITH.test(name)) return false;
  if (PHONES_WALLET.test(name) && wordsOf(name.replace(PHONES_WALLET, ' ')).some((word) => !FOLLOWS_A_NAME.test(word))) return false;
  // Over a notice "Alex" or "Victoria" is somebody, whatever bank is called so there.
  if (judged(name, true) === null) return home && isAtHome(name) && !namesAPerson(name);
  // "Uzum Market", "Kaspi Магазин": the same company's shop.
  if (isTheirShop(name)) return false;
  return hasUniversalInstitutionSender(name) || knownNames().has(plain(name)) || isWhole(name, (listed) => knownNames().has(listed)) || (home && isAtHome(name)) || !TELLS.test(name);
};

function judged(appLabel: string, sure: boolean): string | null {
  const label = appLabel.normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!label) return null;
  const registered = [
    label,
    label.replace(/\b(?:mobile|personal|digital|online)\s+(?:banking|bank)\b/giu, '').trim(),
    label.replace(/\b(?:mobile|banking|bank|app)\b/giu, '').trim(),
  ].find((name) => name.length >= 2 && (detectLaunchMarketFromSender(name) !== null || hasUniversalInstitutionSender(name)));
  if (registered) return registered;
  if (OTHER_BUSINESS.test(label)) return null;
  return BANK_IN_NAME.test(label) || isKnownName(label) || MONEY_IN_NAME.test(sure ? label.replace(VAGUE, ' ') : label) ? label : null;
}
