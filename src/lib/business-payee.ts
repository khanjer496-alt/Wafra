import { matchBrandCategory } from '@/lib/brand-categories';
import { financeName } from '@/lib/finance-app-identity';
import { namesAPerson } from '@/lib/person-name';
import { displayMerchant, normalizeServiceName } from '@/lib/sms-parser';
import { tradesOf } from '@/lib/trade-words';
import { categorizeMerchant, type CategorizationInput, type CategorySuggestion } from '@/lib/universal-categorization';

/**
 * Whether the other side of a transfer can only be a business.
 *
 * In much of the world shops and bills are paid by transfer (UPI, Pix, M-PESA, PromptPay, Zelle), and the payee's name
 * is the only sign that the money was spent. A person's name must never turn a transfer into spending, so this answers
 * yes only for what no person is called: a legal form, a trade, or a brand that is nobody's name. Everything else stays
 * a transfer the reader is asked about.
 */

const list = (words: string): string => words.trim().split(/\s*\|\s*/).map((word) => word.replace(/[.*+?^${}()[\]\\/]/g, '\\$&').replace(/ /g, '\\s+')).join('|');
/** Words that stand on their own: "PADARIA SOL LTDA", never a part of another word. */
const whole = (words: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list(words)})(?![\\p{L}\\p{N}])`, 'iu');

/**
 * What only a company carries. The two-letter ones are also initials and surnames ("Maria SA"), so they count with
 * their points or slash ("S.A.", "A/S"), or in the pair banks print ("& CO", "SA DE CV").
 */
const LEGAL_WORDS = `ltda|ltd|limited|llc|l.l.c|l.l.c.|inc|incorporated|corp|corporation|plc|llp|company|& co|and co|gmbh|mbh|gbr|ohg|e.v.|e.k.|sarl|s.a.r.l|s.a.r.l.|eurl|
sas|s.a.s|s.a.s.|s.p.a|s.p.a.|s.r.l|s.r.l.|srl|srls|snc|s.n.c.|s.a|s.a.|s/a|s.l|s.l.|s.l.u|s.l.u.|slu|s.c.a.|sa de cv|s.a. de c.v.|s de rl|s. de r.l.|s.a.c|s.a.c.|sac|eirl|e.i.r.l.|
lda|eireli|epp|b.v|b.v.|n.v|n.v.|vof|bvba|a/s|aps|a.s|a.s.|o.y.|oyj|kft|zrt|nyrt|s.r.o|s.r.o.|spol|sp. z o.o|sp. z o.o.|sp z oo|sp z o.o|sp. z o. o.|sp.z o.o|sp.z o.o.|spolka|d.o.o|d.o.o.|doo|j.d.o.o.|d.d.|
eood|ood|uab|oü|αε|α.ε.|επε|ικε|ο.ε.|ооо|оао|зао|пао|ип|тоо|тов|фоп|еоод|оод|şti|şti.|ltd şti|a.ş|a.ş.|aş|tic|san tic|pvt|private limited|pte|pty|sdn bhd|sdn. bhd.|sdn|bhd|tbk`;
const LEGAL_FORM = whole(LEGAL_WORDS);
const LEGAL_TAIL = new RegExp(`(?:[\\s,]+\\(?(?:${list(LEGAL_WORDS)})\\)?)+\\s*$`, 'iu');
/** "PADARIA SOL LTDA" is "PADARIA SOL" to everybody who shops there. */
const withoutLegalForm = (name: string, market: string | undefined): string => {
  const short = name.replace(LEGAL_TAIL, '').replace(market === 'IT' || market === 'CL' ? /\s+spa\s*$/i : /$^/, '').trim();
  return /\p{L}{2}/u.test(short) ? short : name.trim();
};
/** The payee as a title: a brand's own spelling ("iFood", "bol.com") stays, capitals are eased, and initials stay initials ("EDF", "DSTV", "ICA Kvantum"). */
const shownName = (name: string, known: (merchant: string) => boolean): string => {
  // Scripts without capitals: "美心MX", "โลตัส Go Fresh".
  if (/\p{Lo}/u.test(name)) return name;
  const service = normalizeServiceName(name);
  // "swiggy" out of "swiggy.stores@axb" is an address, not a spelling.
  if (service || (/\p{Ll}/u.test(name) && !/^[a-z]+$/.test(name))) return service ?? name;
  const words = displayMerchant(name).split(' ');
  return words.map((word) => (/^[a-z]{1,4}&[a-z]{1,3}$/i.test(word) || /^[a-z&]{2,5}$/i.test(word) && (!/[aeiouy]/i.test(word) || (word.length <= 3 && (words.length === 1 || known(word)))) ? word.toUpperCase() : word)).join(' ');
};

/** "THE CORNER MART", "ANAND STUDIO": last, because Mart, Bell and Page are also names. In Estonia Mart is one even last. */
const TRADE_LAST = /\s(?:mart|motors|kitchen|labs?|media|tech|digital|gym|spa)\s*(?:\d{1,6})?$/iu;
/** "TOKO BARU"; "PT MAJU JAYA", "CV ABADI", "UD SUMBER" in Indonesia and "CTY ABC" in Vietnam. In India CV, PT and TK are somebody's initials. */
const TRADE_FIRST = /^(?:toko|warung)\s+\p{L}/iu;
const COMPANY_FIRST: Readonly<Record<string, RegExp>> = { ID: /^(?:pt|cv|ud|rm|tk)\.?\s+\p{L}/iu, VN: /^cty\.?\s+\p{L}/iu };
/** Shops' QR codes on India's UPI: "paytmqr2810…@paytm", "bharatpe.90…@fbpe", "Q12345678@ybl", "swiggy@razorpay". */
const SHOP_HANDLE = /^(?:paytmqr|paytm-?\d|bharatpe|gpay-?\d|q\d{6,}@|vyapar|merchant)|(?:okbiz|bizaxis|razorpay|\.rzp|payu|cashfree|pinelabs|juspay|billdesk)/iu;

/** Brands that are also a first name: a person even alone ("You sent £20 to Paul"). */
const FIRST_NAME = whole(`paul|martin|zara|max|claude|noon|tim|penny|norma|obi|bart|pandora|gala|lulu|ola|hubert|joubert|sekar|novo|
douglas|helen|conrad|tommy|eva|leo|paz|ewa|ana|sri|toby|felix|hugo|carol|ole|panos|dirk|bruna|pia|pam|rex|stan|ram|albert|subra|santa|egon|elvia|ingo|irma|matas|silvan|nelly|jula|dona|alexandra|
lilly|zora|thalia|ina|jasmin|barbora|camelia|elvi|marwin|felicia|franca|melita|golda|zain|ramez|fahed|hamada|umniah|aziza|hayat|azam|yas|sana|lefa|robi|titas|roshan|salaam|nomin|louisa|momo|tia|pio|pola|
elektra|sibylla|oda|nille|elisa|hebe|dino|tedi|ugo|martinus|nova|tata|rema|moya|kika|magnai|simba|jarir|paris|sanna|vivi|golis|зора|лили|мила|єва|аврора|номин|γρηγόρης|γρηγορης|ηρων|ήρων|
زين|رامز|عزيزة|عزيزه|حمادة|حماده|فهد|امنية|أمنية|جرير|גולדה|פז|রবি|
marta|ross|cora|aldo|nicolas|leon|ada|jules|elan|alex|otto|leroy|saba|sita|tiffany|sacha|ben|nelson|boon|fletcher|ava|poppy|elia|gaia|bep|ami|bertrand|luca|katia|sevil|remzi|nezih|mac|ted|
melissa|andrea|angeles|dian|eden|romario|bharti|nandini|raymond|serena|nishat|imtiaz|naheed|nabila|dawn|kai|lia|tri|hartono|ramayana|suharti|mercy|duke|mara|scarlett|pedro|coco|connor|evie|
fergus|genesis|nikos|lewis|azman|mika|nuria|livia|mathai|seif|nour|marwa|raja|enea|princess|ade|cem|efe|tuti|aya|sanaa|hema|natasha|sandro|brice|vasanth|poorvika|kaya|habib|gandhi|marisa|
eudora|yenny|venancio|zul|leonidas|valentino`);
/** Brands that are also a family name: a person beside any word that names no trade ("James Cooper", "Costa Maria"). */
const FAMILY_NAME = whole(`cooper|watson|bishop|burger|costa|nando|bolt|hertz|hyatt|hilton|marriott|disney|hardee|shell|easter|domino|kitchen|
rogers|bell|sears|boulanger|castro|fox|bravo|bata|singer|robinson|power|wong|chavez|ochoa|paiz|siman|freund|prado|monge|conway|stevens|fontana|cuesta|bellon|corona|ripley|devoto|mosca|divino|galeno|batres|
fischel|larach|vidri|cochez|novey|arrocha|musmanni|corripio|romero|ahumada|pichara|massy|hofer|leiner|anker|mueller|müller|muller|deichmann|rossmann|hornbach|stockmann|finlayson|grossi|kastrati|stephanis|
papantoniou|masoutis|kritikos|sklavenitis|kotsovolos|alghanim|yousifi|manaseer|brandt|asiri|barbar|lama|κρητικός|κρητικος|μασούτης|μασουτης|σκλαβενίτης|σκλαβενιτης|κωτσόβολος|κωτσοβολος|χόντος|χοντος|
المناصير|קסטרו|פוקס|יוחננוף|עזריאלי|
perkins|norton|sinclair|pearson|cardenas|kaplan|wilkinson|fenwick|lawson|schmidt|picard|minelli|ucar|hofmann|suarez|bennet|goossens|maes|pfister|wells|guerin|marti|colombo|araujo|pacheco|
velez|lerner|viana|benavides|simmons|giordano|segal|basualdo|santis|messina|crawford|hirsch|ragab|fathalla|shaw|collins|jung|cannon|ramsey|narayana|witt|mathers|reece|gorman|markham|korkmaz|
karaca|koko|habib|gandhi|apollo|aldi`);
/** What very many people are called and no brand is: behind a one-word brand it makes a person of it ("Dell Curry", "Natura Silva", "Mavi Yılmaz"). */
const SURNAME = whole(`silva|santos|souza|sousa|oliveira|pereira|ferreira|alves|lima|gomes|ribeiro|carvalho|almeida|martins|rocha|garcia|garcía|gonzalez|gonzález|rodriguez|rodríguez|fernandez|fernández|
lopez|lópez|martinez|martínez|sanchez|sánchez|perez|pérez|hernandez|hernández|torres|ramirez|ramírez|flores|rivera|gomez|gómez|diaz|díaz|morales|reyes|gutierrez|gutiérrez|vargas|smith|johnson|williams|brown|jones|davis|
wilson|anderson|taylor|moore|jackson|martin|thompson|harris|clark|walker|allen|wright|scott|adams|campbell|mitchell|roberts|phillips|evans|turner|edwards|murphy|curry|yılmaz|yilmaz|demir|çelik|celik|şahin|sahin|yıldız|
yildiz|öztürk|ozturk|aydın|aydin|arslan|doğan|dogan|kılıç|kilic|nguyen|tran|pham|huynh|hoang|singh|sharma|verma|gupta|patel|reddy|khan|ahmed|ahmad|hassan|hussain|hussein|mohamed|mohammed|ibrahim|abdullah|putri|putra|sari|dewi|
wijaya|santoso|setiawan|hidayat|kusuma|cruz|bautista|ramos|mendoza|aquino|villanueva|okafor|adeyemi|mwangi|otieno|kamau|wanjiru|dlamini|nkosi|mokoena|ivanov|petrov|smirnov|kowalski|nowak|novák|novak|horvat|popescu|ionescu|
rossi|russo|bianchi|esposito|dubois|durand|bernard|lefebvre|andersen|hansen|jensen|nielsen|johansson|andersson|karlsson|nilsson|иванов|иванова|петров|петрова|смирнов|смирнова|кузнецов|кузнецова|попов|попова`);
/** Shops called what many people are called: the shop only when the alert says "paid" and nothing follows the name. */
const FULL_NAME = whole(`john lewis|john harris|david jones|david lloyd|paul smith|brown thomas|harvey norman|fred meyer|robert dyas|hans anders|jan linders|juan valdez|vinod patel|nguyen kim|
gonzalez gimenez|long chau|william hill|thomas cook|karen millen|dorothy perkins|paddy power|oliver bonas|peter alexander|michael hill|thomas sabo|jo malone|calvin klein|tommy hilfiger|ralph lauren|michael kors|fred perry|hugo boss|kate spade|tom ford|ann taylor|laura ashley|john deere|jimmy choo|jack wills|ben sherman|mary kay|elizabeth arden|jean louis david|les mills|noel leeming|ted baker|jack jones|santa maria|santa isabel|santa lucia`);
/** "WENDY'S", "Joe's": somebody's shop, never somebody. */
const POSSESSIVE = /\p{L}['’]s(?![\p{L}\p{N}])/iu;
/** Words that say how the money moved as often as what a shop sells: alone they name nobody. */
const CHANNEL = /^(?:online|internet|prepaid|postpaid|wifi|services|media|digital|systems|transport|market|company|business|government|authority|stadt|comercial|comercio|elektrik|energy|gas|water)$/iu;
const SIGNS = [LEGAL_FORM, TRADE_LAST, TRADE_FIRST, POSSESSIVE];

/** A payment address, not an e-mail address: "swiggy.stores@axb", "9876543210@ybl", "bharatpe.90065432@fbpe". */
const UPI_ADDRESS = /(?<![\p{L}\d.@])(?!(?:x{2,}|\*))([a-z\d][a-z\d._-]{1,60})@[a-z]{2,15}(?![\p{L}\d]|\.(?:com|in|co|org|net|gov|bank|edu|io)\b)/iu;
/** "UPI/P2M/628412345678/ZOMATO" (to a merchant), "UPI/P2A/…/RAMESH" (to an account), "UPI-SHARMA TEA STALL-paytmqr…@paytm". */
const UPI_RAIL = /\bUPI\/(P2M|P2A|DR)\/\d{6,}\/([^/\n]{2,40})/iu;
const UPI_INFO = /\bUPI-([^-\n@]{2,40})-(?=[a-z\d._-]{2,60}@[a-z])/iu;

/** Who a line on India's UPI pays: the names it may go by, and whether a shop's QR code took the money (`null`: it does not say). */
export function upiPayee(source: string): { names: string[]; address: string | null; shop: boolean | null } | null {
  const rail = UPI_RAIL.exec(source);
  const info = UPI_INFO.exec(source);
  const address = UPI_ADDRESS.exec(info ? source.slice(info.index + info[0].length) : source);
  if (!rail && !address) return null;
  const printed = (rail?.[2] ?? info?.[1])?.trim();
  const shop = rail && /p2/i.test(rail[1]) ? /p2m/i.test(rail[1]) : address ? SHOP_HANDLE.test(address[0]) : null;
  // "swiggy.stores@axb", "zomato-order@hdfcbank": the brand is the first part.
  const brand = address && !shop ? /^[a-z]{3,}/i.exec(address[1])?.[0] : undefined;
  return { names: [printed, brand].filter((name): name is string => !!name && /\p{L}{2}/u.test(name)), address: address?.[1] ?? null, shop };
}

/**
 * What a payment to this payee is filed under when only a business can have the name, or null when it may be a person.
 * `paid` when the alert says "paid", not "sent": then "Zara" alone is the shop.
 */
export function businessPayee(name: string, options: Pick<CategorizationInput, 'overrides' | 'market'>, paid = false): CategorySuggestion | null {
  const read = (merchant: string): CategorySuggestion => categorizeMerchant({ ...options, merchant, type: 'expense' });
  const known = (merchant: string): boolean => read(merchant).source === 'merchant-vocabulary';
  const short = withoutLegalForm(name, options.market);
  const words = short.split(/\s+/);
  const found = read(short);
  const suggestion = { ...found, merchant: shownName(short, known) };
  // The reader has said before what money paid to this name is.
  if (suggestion.source === 'merchant-rule') return suggestion;
  // Money sent to one's own Revolut, wallet or broker is still one's own.
  if (financeName(name) !== null || suggestion.category === 'investing' || CHANNEL.test(name.trim())) return null;
  if (SIGNS.some((sign) => sign.test(name) && !(sign === TRADE_LAST && options.market === 'EE' && /\smart$/iu.test(name))) || COMPANY_FIRST[options.market ?? '']?.test(name) || tradesOf(name).length) return suggestion;
  if (suggestion.source !== 'merchant-vocabulary') return null;
  const opens = (count: number): string | null => (count > 1 ? matchBrandCategory(words.slice(0, count).join(' '), options.market)?.pattern ?? null : null);
  const brand = matchBrandCategory(short, options.market)?.pattern ?? '';
  // Some brands are several words ("BELL CANADA", "TATA POWER"). They open the name: "JOSE SANTA MARIA" is somebody.
  // "PENNY (MARKT)" is one word that a second may follow, and Penny is somebody too.
  const length = brand.replace(/ ?\(\?:[^)]*\)\?/g, '').split(/ (?!\?)/).length;
  if (length > 1 && opens(length) === brand && (!FULL_NAME.test(short) || (paid && words.length === length))) return suggestion;
  // "Martín Quiroga" is as much a person as "Martin Quiroga".
  if (([name, name.normalize('NFD').replace(/\p{M}/gu, '')].some((spelt) => FIRST_NAME.test(spelt)) && !(paid && words.length === 1)) || FULL_NAME.test(short) || namesAPerson(name) || (words.length === 2 && SURNAME.test(words[1]))) return null;
  // A brand opens a shop's name ("SWIGGY INSTAMART") and closes a person's ("Paris Hilton").
  return words.length === 1 || (!FAMILY_NAME.test(name) && (known(words[0]) || !known(words[words.length - 1]))) ? suggestion : null;
}
